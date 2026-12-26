const { runUnitFixesModules } = require('../helpers/vm_harness');

function registerTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;
    console.log('\n[Test: Advanced Movement System (Twin-Stick, Gamepad, Alignment, FX, AI Isolation)]');

    // Helper: install mocked navigator.getGamepads inside sandbox safely (Node 21+ safe)
    vm.runInContext(`
    (() => {
        testAssert(typeof InputManager === 'object' && typeof InputManager.poll === 'function', 'InputManager UMD module loaded');
        testAssert(typeof InputState === 'object' && InputState === InputManager.state, 'InputState references InputManager.state singleton');
        testAssert(typeof MovementSystem === 'object' && typeof MovementSystem.resolvePlayerMovementIntent === 'function', 'MovementSystem UMD module loaded');

        // Save globals to restore cleanly after test
        const prevControlMode = typeof controlMode !== 'undefined' ? controlMode : 'simple';
        const prevEntities = entities;
        const prevPlayer = player;
        const prevMode = currentMode;
        const prevDashInput = isInputDashing;
        const prevRetractInput = isInputRetracting;
        const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

        const setMockGamepad = (pad) => {
            Object.defineProperty(globalThis, 'navigator', {
                value: {
                    getGamepads: () => (pad ? [pad] : [])
                },
                configurable: true,
                writable: true
            });
        };

        const makePad = (axes, pressedIndices = []) => {
            const buttons = [];
            for (let i = 0; i < 16; i++) {
                const isDown = pressedIndices.includes(i);
                buttons.push({ pressed: isDown, value: isDown ? 1.0 : 0.0 });
            }
            return { index: 0, connected: true, axes, buttons };
        };

        try {
            // 1. Deadzone & zero-allocation InputState contract
            const refState = InputManager.state;
            setMockGamepad(makePad([0.05, 0.08, 0.04, -0.05], []));
            InputManager.reset();
            const polledZero = InputManager.poll();
            testAssert(polledZero === refState, 'InputManager.poll returns identical pre-allocated InputState object');
            testAssert(polledZero.connected === true, 'Gamepad detected as connected');
            testAssert(polledZero.moveMag === 0 && polledZero.moveX === 0 && polledZero.moveY === 0, 'Left stick radial deadzone suppresses micro-drift');
            testAssert(polledZero.aimMag === 0 && polledZero.aimX === 0 && polledZero.aimY === 0, 'Right stick radial deadzone suppresses micro-drift');

            // Active twin-stick values with remapping
            setMockGamepad(makePad([1.0, 0.0, 0.0, 1.0], [0]));
            const polledActive = InputManager.poll();
            testAssert(polledActive === refState, 'InputState object identity preserved across polls');
            testAssert(polledActive.activeDevice === 'gamepad', 'activeDevice switches to gamepad on stick/button activity');
            testAssert(Math.abs(polledActive.moveX - 1.0) < 1e-4 && Math.abs(polledActive.moveMag - 1.0) < 1e-4, 'Full right left-stick normalizes to moveX=1, moveMag=1');
            testAssert(Math.abs(polledActive.aimAngle - Math.PI / 2) < 1e-4 && Math.abs(polledActive.aimMag - 1.0) < 1e-4, 'Full down right-stick maps to aimAngle=PI/2');
            testAssert(polledActive.dashPressed === true && polledActive.dashJustPressed === true, 'dashJustPressed fires on rising edge');
            InputManager.poll();
            testAssert(polledActive.dashPressed === true && polledActive.dashJustPressed === false, 'dashJustPressed clears on held frame');

            // Disconnected gamepad fallback
            setMockGamepad(null);
            InputManager.poll();
            testAssert(InputState.connected === false && InputState.activeDevice === 'kbm', 'Disconnected gamepad switches activeDevice to kbm');

            // 2. Alignment dot product & continuous scaling multipliers
            testAssert(Math.abs(MovementSystem.computeAlignmentDot(1, 0, 0) - 1.0) < 1e-5, 'Forward alignment dot is +1.0');
            testAssert(Math.abs(MovementSystem.computeAlignmentDot(0, 1, 0)) < 1e-5, 'Perpendicular strafe alignment dot is 0.0');
            testAssert(Math.abs(MovementSystem.computeAlignmentDot(-1, 0, 0) - (-1.0)) < 1e-5, 'Opposite backtrack alignment dot is -1.0');

            testAssert(Math.abs(MovementSystem.getSwimSpeedMultiplier(1.0) - 1.0) < 1e-5, 'Forward swim multiplier is 1.0x');
            testAssert(Math.abs(MovementSystem.getSwimSpeedMultiplier(0.0) - advSwimStrafeMulti) < 1e-5, 'Strafe swim multiplier matches advSwimStrafeMulti');
            testAssert(Math.abs(MovementSystem.getSwimSpeedMultiplier(-1.0) - advSwimBacktrackMulti) < 1e-5, 'Backtrack swim multiplier matches advSwimBacktrackMulti');

            testAssert(Math.abs(MovementSystem.getDashMultiplier(1.0) - 1.0) < 1e-5, 'Forward dash multiplier is 1.0x');
            testAssert(Math.abs(MovementSystem.getDashMultiplier(0.0) - advDashStrafeMulti) < 1e-5, 'Strafe dash multiplier matches advDashStrafeMulti');
            testAssert(Math.abs(MovementSystem.getDashMultiplier(-1.0) - advDashBacktrackMulti) < 1e-5, 'Reverse dash multiplier matches advDashBacktrackMulti');

            // 3. Player-only twin-stick physics matrix
            currentMode = 'FFA';
            controlMode = 'advanced';
            isInputDashing = false;
            isInputRetracting = false;

            const p = new Narwhal(true, 1000, 1000, 'PlayerTest', 'DEFAULT', false, 0);
            p.angle = 0;
            p.vx = 180;
            p.vy = 0;
            entities = [p];
            player = p;

            // Neutral/neutral -> decelerates smoothly to idle drift (no continuous thrust)
            setMockGamepad(makePad([0, 0, 0, 0], []));
            InputManager.reset();
            InputManager.poll();
            p.update(0.016);
            testAssert(p._advMoveActive === true, 'Player activates advanced movement when controlMode === advanced');
            testAssert(Math.hypot(p.vx, p.vy) < 180, 'Neutral stick decelerates whale instead of perpetual forward swim');

            // Neutral left stick + right stick held -> rotates body in place + opposite-phase flipper pivot
            p.vx = 0; p.vy = 0; p.angle = 0;
            setMockGamepad(makePad([0, 0, 0, 1], []));
            InputManager.poll();
            for (let i = 0; i < 6; i++) p.update(0.016);
            testAssert(p._advIsPivoting === true, 'Right-stick-only sets _advIsPivoting flag');
            testAssert(p.angle > 0.1, 'Whale rotates whole body smoothly toward Right Stick aimAngle in place');
            testAssert(Math.hypot(p.vx, p.vy) < 1.0, 'In-place pivot adds zero linear propulsion velocity');

            // Left stick held + Right stick released -> classic forward steering (zero strafing/backtracking)
            p.angle = 0; p.vx = 0; p.vy = 0; p.chargeMeter = 2.0; p.isDashing = false; p.isRetracting = false; p.rmbDashBufferTimer = 0; p.lmbDashBufferTimer = 0;
            setMockGamepad(makePad([0, -1, 0, 0], [])); // Left Stick UP while facing East, no Right Stick
            InputManager.poll();
            p.update(0.016);
            testAssert(Math.abs(p.targetAngle - (-Math.PI / 2)) < 1e-4, 'Released right stick realigns targetAngle smoothly to Left Stick moveAngle');
            testAssert(p._advIsClassicSteer === true && p._advIsStrafing === false && p._advIsBacktracking === false, 'Left Stick only disables strafing/backtracking flags (classic steer)');
            testAssert(p._advSwimAlignMulti === 1.0 && p._advDashAlignMulti === 1.0, 'Left Stick only keeps full 1.0x swim and dash multipliers');
            testAssert(p.vx > 0 && p.vy < 0, 'Left Stick only drives classic forward propulsion along turning heading');

            // Left Stick only + Dash (even while still reorienting after releasing Right Stick) -> full 1.0x forward dash along Left Stick
            p.angle = 0; p.vx = 0; p.vy = 0; p.chargeMeter = 2.0; p.isDashing = false; p.isRetracting = false; p.rmbDashBufferTimer = 0;
            setMockGamepad(makePad([-1, 0, 1, 0], [])); // Hold both L-stick West and R-stick East
            InputManager.poll();
            p.update(0.016);
            setMockGamepad(makePad([-1, 0, 0, 0], [0])); // Release R-stick while keeping L-stick West and immediately dash
            InputManager.poll();
            p.dash();
            testAssert(p.isDashing === true && p.isRetracting === false, 'Left Stick only dash stays forward (no auto-reverse or strafe dash)');
            testAssert(p._dashAlignMulti === 1.0 && p.vx < 0 && Math.abs(p.vy) < 1e-3, 'Left Stick only dash applies full 1.0x impulse strictly along Left Stick direction while reorienting');
            const classicDashVxBeforeTick = p.vx;
            const classicDashAngleBeforeTick = p.angle;
            p.update(0.016);
            testAssert(p.vx < classicDashVxBeforeTick, 'Active Left Stick only dash sustains thrust along Left Stick direction instead of stale facing angle');
            testAssert(Math.abs(p.angle - classicDashAngleBeforeTick) > 0.01, 'Left Stick only dash reorients whale heading immediately instead of staying turn-locked backwards');

            // Reverse dash trigger: facing right (0), gliding right (+220), moving left (-1, 0), single dash button
            p.angle = 0; p.vx = 220; p.vy = 0; p.chargeMeter = 2.0; p.isDashing = false; p.isRetracting = false; p.rmbDashBufferTimer = 0; p.lmbDashBufferTimer = 0; p.protectionTimer = 0;
            setMockGamepad(makePad([-1, 0, 1, 0], [0]));
            InputManager.poll();
            p.dash();
            const revSpeed = Math.hypot(p.vx, p.vy);
            testAssert(p.vx < -150, 'Reverse dash cancels opposing forward glide and fires backward along Left Stick');
            testAssert(p.isRetracting === true && p.isRmbDashing === true && p.isDashing === false, 'Reverse dash enters isRetracting/isRmbDashing defensive state');
            testAssert(p.protectionTimer === 0, 'Reverse dash no longer grants invincibility/protectionTimer');
            testAssert(Math.abs(p._dashAlignMulti - 1.0) < 1e-5, 'Reverse dash has no mobility penalty (1.0x multiplier)');
            // Holding dash button during active reverse dash must not burn a second charge
            p.dash();
            testAssert(p.chargeMeter >= 1.0, 'Holding dash during active reverse dash does not burn extra charge');

            // Sustained reverse dash thrust during update() keeps reverse burst active
            const revVxBeforeTick = p.vx;
            p.update(0.016);
            testAssert(p.vx < revVxBeforeTick, 'Active reverse dash sustains thrust along dash vector during update()');

            // Explicit RMB/Shift retract() works in Advanced Mode too
            const pRmb = new Narwhal(true, 1000, 1000, 'PlayerRmb', 'DEFAULT', false, 0);
            pRmb.angle = 0; pRmb.vx = 0; pRmb.vy = 0; pRmb.chargeMeter = 2.0; pRmb.lmbDashBufferTimer = 0; pRmb.rmbDashBufferTimer = 0;
            setMockGamepad(makePad([0, 0, 0, 0], [1])); // B/secondary pressed
            InputManager.poll();
            pRmb.update(0.016);
            testAssert(pRmb.isRetracting === true && pRmb.vx < 0, 'Explicit secondary/RMB reverse dash triggers retract() in Advanced Mode');

            // Forward dash comparison
            const pFwd = new Narwhal(true, 1000, 1000, 'PlayerFwd', 'DEFAULT', false, 0);
            pFwd.angle = 0; pFwd.vx = 0; pFwd.vy = 0; pFwd.chargeMeter = 2.0;
            setMockGamepad(makePad([1, 0, 1, 0], [0]));
            InputManager.poll();
            pFwd.dash();
            const fwdSpeed = Math.hypot(pFwd.vx, pFwd.vy);
            testAssert(Math.abs(fwdSpeed - revSpeed) < 1.0, 'Reverse dash burst matches forward dash burst strength with no penalty');

            // Neutral left stick + dash defaults to forward along facingAngle
            const pNeutDash = new Narwhal(true, 1000, 1000, 'PlayerNeut', 'DEFAULT', false, 0);
            pNeutDash.angle = Math.PI / 4; pNeutDash.vx = 0; pNeutDash.vy = 0; pNeutDash.chargeMeter = 2.0;
            setMockGamepad(makePad([0, 0, 0, 0], [0]));
            InputManager.poll();
            pNeutDash.dash();
            testAssert(pNeutDash.vx > 0 && pNeutDash.vy > 0 && Math.abs(pNeutDash.vx - pNeutDash.vy) < 1e-3, 'Neutral left stick + dash defaults along facingAngle');

            // 4. Spine backtracking phase inversion check
            p.angle = 0; p.vx = -150; p.vy = 0; p.swimPhase = 10.0;
            setMockGamepad(makePad([-1, 0, 1, 0], []));
            InputManager.poll();
            p.update(0.016);
            testAssert(p.swimPhase < 10.0, 'Backtracking reverses swimPhase propagation for pull/brake spine animation');

            // 5. Weapon & Creature integration (Dodgeball reticle, Harpoon fire, Squid aim/idle)
            if (typeof getDodgeballReticleState === 'function' && typeof Dodgeball === 'function') {
                p.angle = 0;
                p.x = 500;
                p.y = 500;
                const ball = new Dodgeball(p.x, p.y);
                ball.state = 'CARRIED';
                ball.carrier = p;
                ball.spinCharge = 0.90; // Red tier (would otherwise rock/jiggle!)
                ball._rockAngleOverride = 0.08;
                ball.reticleAnimElapsed = 0.0;
                p.heldDodgeball = ball;
                setMockGamepad(makePad([0, 0, 0, 1], [])); // Right Stick down (+PI/2)
                InputManager.poll();
                const ret = getDodgeballReticleState({ x: 0, y: 0, zoom: 1.0 }, ball);
                testAssert(Boolean(ret) && Math.abs(ret.trajectoryAngle - (p.angle + ball._rockAngleOverride)) < 1e-4, 'Dodgeball trajectory angle wobbles with live rockAngle (matches actual launch angle)');
                testAssert(Boolean(ret) && Math.abs(ret.stickAimAngle - Math.PI / 2) < 1e-3, 'Dodgeball reticle position tracks Right Stick aimAngle in Advanced Mode');
                const dashAng = (ret && ret.dashCount > 0)
                    ? Math.atan2(ret.dashY2[ret.dashCount - 1] - ret.dashY1[0], ret.dashX2[ret.dashCount - 1] - ret.dashX1[0])
                    : NaN;
                testAssert(Boolean(ret) && ret.dashCount > 0 && Math.abs(dashAng - ret.trajectoryAngle) < 1e-3, 'Dodgeball trajectory dashes follow the wobbling trajectoryAngle');
                const heldDist = Math.hypot(ret.rawMouseX - p.x, ret.rawMouseY - p.y);

                // Release Right Stick -> reticle snaps back toward player and fades to 0 (never parks at mouse!)
                const prevMouseX = mouse.x;
                const prevMouseY = mouse.y;
                mouse.x = 1200;
                mouse.y = 200;
                setMockGamepad(makePad([0, 0, 0, 0], []));
                InputManager.poll();
                ball.reticleAnimElapsed = 0.09; // Mid-fade (~50%)
                const midRet = getDodgeballReticleState({ x: 0, y: 0, zoom: 1.0 }, ball);
                const midDist = Math.hypot(midRet.rawMouseX - p.x, midRet.rawMouseY - p.y);
                testAssert(midRet.opacity > 0.0 && midRet.opacity < 0.90, 'Releasing Right Stick fades dodgeball reticle opacity down smoothly');
                testAssert(midDist < heldDist, 'Releasing Right Stick snaps dodgeball reticle back toward player');
                ball.reticleAnimElapsed = 0.30; // Past 0.18s fade duration
                const fadedRet = getDodgeballReticleState({ x: 0, y: 0, zoom: 1.0 }, ball);
                testAssert(fadedRet.opacity === 0.0 && Math.hypot(fadedRet.rawMouseX - p.x, fadedRet.rawMouseY - p.y) < 1.0, 'Dodgeball reticle settles at player and fully fades out on stick release');
                mouse.x = prevMouseX;
                mouse.y = prevMouseY;
                p.heldDodgeball = null;
            }

            if (typeof HarpoonProjectile === 'function') {
                p.isHarpoonWhale = true;
                p.angle = 0;
                const hp = new HarpoonProjectile(p);
                hp.isDocked = true;
                setMockGamepad(makePad([0, 0, 0, -1], [])); // Aim straight up (-PI/2)
                InputManager.poll();
                hp.fire();
                testAssert(Math.abs(hp.angle - (-Math.PI / 2)) < 1e-3 && hp.vy < 0, 'HarpoonProjectile.fire() launches along InputState.aimAngle in Advanced Mode');
            }

            if (typeof Squid === 'function') {
                const sq = new Squid(1200, 1200, { isPlayer: true });
                sq.angle = 0;
                sq.vx = 100;
                sq.vy = 0;
                setMockGamepad(makePad([0, 0, 0, 0], []));
                InputManager.poll();
                sq.update(0.016);
                testAssert(Math.hypot(sq.vx, sq.vy) < 100, 'Player Squid decelerates smoothly to idle drift when Left Stick neutral in Advanced Mode');
                setMockGamepad(makePad([0, 0, 0, 1], [])); // Aim down (+PI/2)
                InputManager.poll();
                const inkPuff = sq.shootInk();
                testAssert(Boolean(inkPuff) && inkPuff.vy > 0, 'Player Squid shootInk() fires along InputState.aimAngle in Advanced Mode');
            } else {
                testAssert(false, 'Squid class should be loaded for integration check');
            }

            // 6. Trigger Separation: LT = Boost/Dash, RT = Use/Shoot/Ink
            setMockGamepad(makePad([0, 0, 0, 0], [6])); // LT only
            InputManager.poll();
            testAssert(InputState.dashPressed === true && InputState.primaryPressed === false, 'LT sets dashPressed only (not primaryPressed)');
            setMockGamepad(makePad([0, 0, 0, 0], [7])); // RT only
            InputManager.poll();
            testAssert(InputState.primaryPressed === true && InputState.dashPressed === false, 'RT sets primaryPressed only (not dashPressed)');

            // Dodgeball: LT boosts without throwing, RT shoots
            if (typeof Dodgeball === 'function') {
                const pdb = new Narwhal(true, 900, 900, 'BallPlayer', 'DEFAULT', false, 1);
                pdb.angle = 0; pdb.vx = 0; pdb.vy = 0; pdb.chargeMeter = 2.0;
                pdb.ballPickupTimer = 0; pdb.rmbDashBufferTimer = 0; pdb.lmbDashBufferTimer = 0;
                pdb._prevRtDown = false;
                const b = new Dodgeball(pdb.x, pdb.y);
                b.attachTo(pdb);
                pdb.ballPickupTimer = 0;
                pdb.requireNewClickToThrow = false;
                pdb.rmbDashBufferTimer = 0;
                pdb.lmbDashBufferTimer = 0;
                pdb.chargeMeter = 2.0;
                b.spinCharge = 0.35;
                entities = [pdb];
                player = pdb;
                setMockGamepad(makePad([1, 0, 0, 0], [6])); // LT boost while holding ball
                InputManager.poll();
                pdb.update(0.016);
                testAssert(pdb.heldDodgeball === b && pdb.isDashing === true, 'Dodgeball: LT boosts/dashes without throwing held ball');
                setMockGamepad(makePad([0, 0, 0, 0], [7])); // Hold RT to charge
                InputManager.poll(0.016);
                pdb.update(0.016);
                testAssert(pdb.heldDodgeball === b && b.isChargingHeld === true, 'Dodgeball: holding RT starts hold-to-charge');
                setMockGamepad(makePad([0, 0, 0, 0], [])); // Release RT to throw
                InputManager.poll(0.016);
                pdb.update(0.016);
                testAssert(pdb.heldDodgeball === null && b.state === 'FIRED', 'Dodgeball: releasing RT throws held ball');

                // Hold-to-charge (RT) + Cancel (LB) + world-space trail FX (spin must NOT charge)
                const pSpin = new Narwhal(true, 900, 900, 'SpinPlayer', 'DEFAULT', false, 1);
                const bSpin = new Dodgeball(pSpin.x, pSpin.y);
                bSpin.attachTo(pSpin);
                bSpin.spinCharge = 0.0;
                pSpin.ballPickupTimer = 0;
                pSpin.requireNewClickToThrow = false;
                pSpin._prevRtDown = false;
                pSpin.lastDodgeballAngle = 0;
                pSpin.angle = 0;
                entities = [pSpin]; player = pSpin;
                // Left Stick only turning fast -> MUST NOT charge
                setMockGamepad(makePad([0, -1, 0, 0], []));
                InputManager.poll(0.016);
                for (let s = 0; s < 5; s++) {
                    pSpin.angle += 5.0 * 0.016;
                    pSpin.update(0.016);
                }
                testAssert(bSpin.spinCharge === 0 && pSpin.isDodgeballCharging === false, 'Advanced Dodgeball: Left Stick turning does NOT charge held ball');
                // Right Stick turning without holding RT -> MUST NOT charge either
                setMockGamepad(makePad([0, 0, 1, 0], []));
                InputManager.poll(0.016);
                for (let s = 0; s < 6; s++) {
                    pSpin.angle += 5.0 * 0.016;
                    pSpin.update(0.016);
                    bSpin.update(0.016);
                }
                testAssert(bSpin.spinCharge === 0, 'Advanced Dodgeball: Right Stick spin alone does NOT charge held ball');
                // Hold RT to charge past yellow threshold (> 0.50) and record world-space curved trail
                bSpin.spinCharge = 0.65;
                setMockGamepad(makePad([0, 0, 1, 0], [7]));
                InputManager.poll(0.016);
                for (let s = 0; s < 6; s++) {
                    pSpin.angle += 5.0 * 0.016;
                    pSpin.update(0.016);
                    bSpin.update(0.016);
                }
                testAssert(bSpin.spinCharge > 0.50 && pSpin.isDodgeballCharging === true, 'Advanced Dodgeball: holding RT charges held ball past yellow threshold');
                testAssert(bSpin._heldTrailEmitting === true && bSpin._heldTrailActive === true && bSpin._heldTrailCount >= 3, 'Global Dodgeball: yellow+ held ball records curved world-space trail samples while charging');
                const savedSlotIdx = bSpin._heldTrailHead;
                const savedSlotX = bSpin._heldTrailX[savedSlotIdx];
                const savedSlotY = bSpin._heldTrailY[savedSlotIdx];
                // Press LB to cancel charge cleanly without throwing or dashing
                setMockGamepad(makePad([0, 0, 1, 0], [4, 7]));
                InputManager.poll(0.016);
                pSpin.update(0.05);
                testAssert(bSpin.isCancelDecaying === true && pSpin.heldDodgeball === bSpin, 'Dodgeball: LB cancels active charge without throwing');
                pSpin.update(0.2);
                testAssert(bSpin.spinCharge === 0.0 && bSpin.isCancelDecaying === false && pSpin.heldDodgeball === bSpin, 'Dodgeball: LB cancel completes drain in 0.2s back to held state');
                setMockGamepad(makePad([0, 0, 1, 0], []));
                InputManager.poll(0.016);
                pSpin.update(0.016);
                testAssert(pSpin.heldDodgeball === bSpin && bSpin.state === 'CARRIED', 'Dodgeball: releasing RT after cancel does not throw');

                // Reverse spin direction -> previously recorded world-space sample stays anchored (no instant snap/swap!)
                pSpin.angle -= 5.0 * 0.016;
                pSpin.update(0.016);
                bSpin.update(0.016);
                testAssert(bSpin._heldTrailX[savedSlotIdx] === savedSlotX && bSpin._heldTrailY[savedSlotIdx] === savedSlotY, 'Global Dodgeball: reversing spin keeps prior world-space trail samples anchored without snapping');

                // Stop spinning -> emission stops immediately and buffered trail smoothly fades out over 0.22s
                pSpin.lastDodgeballAngle = pSpin.angle;
                pSpin.targetAngle = pSpin.angle;
                setMockGamepad(makePad([0, 0, 0, 0], []));
                InputManager.poll();
                pSpin.update(0.016);
                bSpin.update(0.016);
                testAssert(bSpin._heldTrailEmitting === false, 'Global Dodgeball: trail stops emitting immediately when whale stops spinning');
                for (let s = 0; s < 20; s++) bSpin.update(0.016);
                testAssert(bSpin._heldTrailActive === false && bSpin._heldTrailCount === 0, 'Global Dodgeball: buffered held trail ages out cleanly to zero');
            }

            // Harpoon: LT boosts, RT fires without toggling modes
            if (typeof HarpoonProjectile === 'function') {
                const ph = new Narwhal(true, 950, 950, 'HarpoonPlayer', 'ROBO', true, 1);
                ph.isHarpoonWhale = true; ph.harpoonMode = 'BOOST'; ph.angle = 0; ph.fuel = 70; ph.maxFuel = 70;
                ph.rmbDashBufferTimer = 0; ph._prevRtDown = false;
                const hp2 = new HarpoonProjectile(ph);
                hp2.isDocked = true;
                ph.harpoon = hp2;
                entities = [ph];
                player = ph;
                setMockGamepad(makePad([0, 0, 0, 0], [6])); // LT boost
                InputManager.poll();
                ph.update(0.016);
                testAssert(ph.isBoosting === true && hp2.isDocked === true, 'Harpoon: LT boosts without firing harpoon');
                setMockGamepad(makePad([0, 0, 0, 0], [7])); // RT shoot
                InputManager.poll();
                ph.update(0.016);
                testAssert(hp2.isDocked === false, 'Harpoon: RT fires harpoon immediately even while in BOOST mode');
            }

            // Squid: RT shoots ink (not boost), LT boosts (not ink)
            if (typeof Squid === 'function') {
                const sq2 = new Squid(1200, 1200, { isPlayer: true });
                sq2.angle = 0; sq2.fuel = sq2.maxFuel; sq2.ink = sq2.maxInk; sq2.inkSacIntact = true;
                sq2.isBoostLocked = false; sq2.rmbDashBufferTimer = 0;
                setMockGamepad(makePad([0, 0, 0, 0], [7])); // RT -> ink
                InputManager.poll();
                sq2.update(0.016);
                testAssert(sq2.isBoosting === false && (sq2.inkState === 'PRIMING' || sq2.inkState === 'SPRAYING'), 'Squid: RT initiates ink shooting without triggering mantle boost');
                setMockGamepad(makePad([0, 0, 0, 0], [6])); // LT -> boost
                InputManager.poll();
                sq2.update(0.016);
                testAssert(sq2.isBoosting === true && sq2.inkState === 'IDLE', 'Squid: LT triggers mantle boost and stops ink shooting');
            }

            // 7. AI Isolation: AI bot ignores Advanced Mode and stays on legacy steering
            const bot = new Narwhal(false, 1500, 1500, 'LegacyBot', 'DEFAULT', false, 0);
            bot.invulnTimer = 0;
            bot.angle = 0;
            bot.vx = 0;
            bot.vy = 0;
            entities = [p, bot];
            setMockGamepad(makePad([0, 0, 0, 0], [])); // Player stick neutral
            InputManager.poll();
            bot.update(0.016);
            testAssert(bot._advMoveActive === false, 'AI bot ignores controlMode === advanced (_advMoveActive === false)');
            testAssert(Math.hypot(bot.vx, bot.vy) > 0.1, 'AI bot continues legacy perpetual swimming propulsion regardless of player controlMode');
        } finally {
            controlMode = prevControlMode;
            entities = prevEntities;
            player = prevPlayer;
            currentMode = prevMode;
            isInputDashing = prevDashInput;
            isInputRetracting = prevRetractInput;
            InputManager.reset();
            if (prevNavDesc) {
                Object.defineProperty(globalThis, 'navigator', prevNavDesc);
            } else {
                try { delete globalThis.navigator; } catch (e) {}
            }
        }
    })();
    `, sandbox);

    // 7. Settings UI, default_config.json & Bootup Wizard markup verification
    const settingsHtml = typeof sandbox.renderSettingsTabsHtml === 'function' ? sandbox.renderSettingsTabsHtml() : '';
    testAssert(settingsHtml.includes('id="selControlMode"'), 'Settings UI renders #selControlMode control mode selector');
    testAssert(settingsHtml.includes('id="slAdvSwimStrafe"') && settingsHtml.includes('id="slAdvSwimBacktrack"'), 'Settings UI renders swim alignment sliders');
    testAssert(settingsHtml.includes('id="slAdvDashStrafe"') && settingsHtml.includes('id="slAdvDashBacktrack"'), 'Settings UI renders dash alignment sliders');

    const defaultCfg = JSON.parse(fs.readFileSync(path.join(rootDir, 'default_config.json'), 'utf8'));
    testAssert(defaultCfg.variables.controlMode === 'advanced', 'default_config.json defaults controlMode to advanced (Classic deprecated)');
    testAssert(defaultCfg.variables.advSwimStrafeMulti === 0.72 && defaultCfg.variables.advSwimBacktrackMulti === 0.48, 'default_config.json includes swim alignment defaults');
    testAssert(defaultCfg.variables.advDashStrafeMulti === 1.0 && defaultCfg.variables.advDashBacktrackMulti === 1.0, 'default_config.json includes universal 1.0x dash defaults');

    const rawIndexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
    testAssert(!rawIndexHtml.includes('id="bootupStepControls"') && !rawIndexHtml.includes('id="optControlSimple"'), 'index.html Bootup Wizard removes deprecated Classic/Advanced movement-mode picker');

    // 8. Terraria-style melee controller cursor & Left Stick direction arrow checks
    testAssert(settingsHtml.includes('id="cbControllerCursor"') && settingsHtml.includes('id="cbLeftStickArrow"'), 'Settings UI renders controller cursor and left-stick arrow toggles');
    testAssert(defaultCfg.variables.controllerCursorEnabled === true && defaultCfg.variables.leftStickArrowEnabled === true, 'default_config.json defaults both controller cursor and left-stick arrow to true');

    // Load PixiOverlayManager into sandbox cleanly if not already present
    if (typeof sandbox.PixiOverlayManager === 'undefined') {
        vm.runInContext(fs.readFileSync(path.join(rootDir, 'js/pixi/pixi_overlay_manager.js'), 'utf8'), sandbox, { filename: 'js/pixi/pixi_overlay_manager.js' });
    }
    vm.runInContext(`
    (() => {
        const prevControlMode = controlMode;
        const prevPlayer = player;
        const prevCursorEn = typeof controllerCursorEnabled !== 'undefined' ? controllerCursorEnabled : true;
        const prevArrowEn = typeof leftStickArrowEnabled !== 'undefined' ? leftStickArrowEnabled : true;
        const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
        const setPad = (axes, btns = []) => Object.defineProperty(globalThis, 'navigator', {
            value: { getGamepads: () => [{ index: 0, connected: true, axes, buttons: Array.from({length:16}, (_,i)=>({pressed:btns.includes(i),value:btns.includes(i)?1:0})) }] },
            configurable: true, writable: true
        });
        const prevSettingsOpenFn = (typeof isSettingsOpen === 'function') ? isSettingsOpen : null;
        try {
            controlMode = 'advanced';
            controllerCursorEnabled = true;
            leftStickArrowEnabled = true;
            isSettingsOpen = () => false;
            const om = new PixiOverlayManager();
            const melee = new Narwhal(true, 500, 500, 'MeleeP', 'DEFAULT', false, 1);
            melee.color = '#ef4444';
            melee.heldDodgeball = null; melee.isHarpoonWhale = false; melee.isSquid = false;
            player = melee;

            // Both sticks held -> cursor & arrow both visible at expected angles after fade-in
            setPad([0, -1, 1, 0]);
            InputManager.poll();
            let st = null;
            for (let t = 0; t < 6; t++) st = om.computeControllerIndicatorState({ x: 0, y: 0, zoom: 1 }, 1920, 1080);
            testAssert(st.cursorVisible === true && st.cursorX > 650 && Math.abs(st.cursorY - 500) < 1e-2 && st.cursorAlpha > 0.8 && st.cursorTint === 0xd4d4d4, 'Melee hollow-ring controller cursor appears light gray along Right Stick');
            testAssert(st.arrowVisible === true && st.arrowY < 500 && Math.abs(st.arrowAngle - (-Math.PI / 2)) < 1e-3 && st.arrowColorHex === 0xef4444, 'Left Stick classic arrow points along moveAngle tinted to player whale color');

            // Pressing RT darkens the hollow-ring cursor for 0.25s then restores light gray
            setPad([0, -1, 1, 0], [7]);
            InputManager.poll();
            st = om.computeControllerIndicatorState({ x: 0, y: 0, zoom: 1 }, 1920, 1080);
            testAssert(st.cursorDarkened === true && st.cursorTint === 0x525252, 'RT press darkens melee controller cursor');
            setPad([0, -1, 1, 0], []);
            InputManager.poll();
            for (let t = 0; t < 16; t++) st = om.computeControllerIndicatorState({ x: 0, y: 0, zoom: 1 }, 1920, 1080);
            testAssert(st.cursorDarkened === false && st.cursorTint === 0xd4d4d4, 'Melee controller cursor restores light gray after 0.25s');

            // Holding dodgeball hides melee controller cursor
            melee.heldDodgeball = { id: 'mock' };
            om._ctrlCursorAlpha = 0;
            st = om.computeControllerIndicatorState({ x: 0, y: 0, zoom: 1 }, 1920, 1080);
            testAssert(st.cursorVisible === false, 'Melee controller cursor hides when holding a dodgeball');
            melee.heldDodgeball = null;

            // Harpoon whale hides melee controller cursor
            melee.isHarpoonWhale = true;
            st = om.computeControllerIndicatorState({ x: 0, y: 0, zoom: 1 }, 1920, 1080);
            testAssert(st.cursorVisible === false, 'Melee controller cursor hides for Harpoon whales');
            melee.isHarpoonWhale = false;

            // Toggles cleanly disable both indicators
            controllerCursorEnabled = false;
            leftStickArrowEnabled = false;
            st = om.computeControllerIndicatorState({ x: 0, y: 0, zoom: 1 }, 1920, 1080);
            testAssert(st.cursorVisible === false && st.arrowVisible === false, 'Toggle flags cleanly hide controller cursor and Left Stick arrow');

            // Regression: baked indicator textures must draw centered at local (0, 0) so bakeGraphicsTexture(ox=half, oy=half) does not double-translate into the bottom-right corner
            const prevGetRenderer = PixiUtils.getRenderer;
            const prevBake = PixiUtils.bakeGraphicsTexture;
            const prevTexPack = om._ctrlIndTexPack;
            const prevPIXI = globalThis.PIXI;
            const bakeCalls = [];
            try {
                om._ctrlIndTexPack = null;
                PixiUtils.getRenderer = () => ({});
                PixiUtils.bakeGraphicsTexture = (gfx, w, h, ox, oy, sx, sy) => {
                    bakeCalls.push({ gfx, w, h, ox, oy, sx, sy });
                    return { __mockTex: true };
                };
                function MockGfx() { this.calls = []; }
                MockGfx.prototype.lineStyle = function() {};
                MockGfx.prototype.beginFill = function() {};
                MockGfx.prototype.endFill = function() {};
                MockGfx.prototype.drawCircle = function(cx, cy, r) { this.calls.push({ op: 'circle', cx, cy, r }); };
                MockGfx.prototype.drawPolygon = function(poly) { this.calls.push({ op: 'poly', poly: poly.slice() }); };
                globalThis.PIXI = Object.assign({}, prevPIXI || {}, {
                    Graphics: MockGfx,
                    SCALE_MODES: (prevPIXI && prevPIXI.SCALE_MODES) ? prevPIXI.SCALE_MODES : { LINEAR: 1 }
                });
                om._ensureControllerIndicatorTextures();
                testAssert(bakeCalls.length === 6, 'Controller indicator texture pack bakes cursor, cursorOutline, arrowFill, arrowOutline, mouseCursorFill, and mouseCursorOutline');
                const ptrFillCall = bakeCalls[4];
                const ptrPoly = ptrFillCall && ptrFillCall.gfx.calls.find(c => c.op === 'poly');
                let pMinY = Infinity, pMaxY = -Infinity;
                if (ptrPoly) {
                    for (let i = 1; i < ptrPoly.poly.length; i += 2) {
                        if (ptrPoly.poly[i] < pMinY) pMinY = ptrPoly.poly[i];
                        if (ptrPoly.poly[i] > pMaxY) pMaxY = ptrPoly.poly[i];
                    }
                }
                testAssert(Boolean(ptrPoly) && ptrPoly.poly[0] === 0 && ptrPoly.poly[1] === 0 && (pMaxY - pMinY) >= 18 && (pMaxY - pMinY) <= 22, 'Custom mouse cursor bakes hotspot at (0,0) with Windows cursor height (18-22px)');
                const curCall = bakeCalls[0];
                const curCircle = curCall && curCall.gfx.calls.find(c => c.op === 'circle');
                testAssert(Boolean(curCircle) && curCircle.cx === 0 && curCircle.cy === 0 && curCall.ox === curCall.w * 0.5 && curCall.oy === curCall.h * 0.5, 'Cursor ring draws centered at (0,0) with half-size bake offset (no quadrant clipping)');
                const curOutCall = bakeCalls[1];
                const curOutCircles = curOutCall ? curOutCall.gfx.calls.filter(c => c.op === 'circle') : [];
                testAssert(curOutCircles.length === 2 && curOutCircles[0].cx === 0 && curOutCircles[0].cy === 0 && curOutCircles[1].cx === 0 && curOutCircles[1].cy === 0 && curOutCall.ox === curOutCall.w * 0.5 && curOutCall.oy === curOutCall.h * 0.5, 'Cursor thin black outline bakes outer and inner rings centered at (0,0)');
                const fillCall = bakeCalls[2];
                const fillPoly = fillCall && fillCall.gfx.calls.find(c => c.op === 'poly');
                let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                if (fillPoly) {
                    for (let i = 0; i < fillPoly.poly.length; i += 2) {
                        const px = fillPoly.poly[i], py = fillPoly.poly[i + 1];
                        if (px < minX) minX = px; if (px > maxX) maxX = px;
                        if (py < minY) minY = py; if (py > maxY) maxY = py;
                    }
                }
                const fillCx = (minX + maxX) * 0.5;
                const fillCy = (minY + maxY) * 0.5;
                testAssert(Boolean(fillPoly) && Math.abs(fillCx) < 1.0 && Math.abs(fillCy) < 1e-6 && fillCall.ox === fillCall.w * 0.5 && fillCall.oy === fillCall.h * 0.5, 'Left Stick arrow draws centered around (0,0) with half-size bake offset (no quadrant clipping)');
                const outCall = bakeCalls[3];
                const outPoly = outCall && outCall.gfx.calls.find(c => c.op === 'poly');
                testAssert(Boolean(outPoly) && outCall.ox === outCall.w * 0.5 && outCall.oy === outCall.h * 0.5, 'Left Stick arrow outline bakes centered with half-size offset');
            } finally {
                om._ctrlIndTexPack = prevTexPack;
                PixiUtils.getRenderer = prevGetRenderer;
                PixiUtils.bakeGraphicsTexture = prevBake;
                globalThis.PIXI = prevPIXI;
            }

            // 9. "Controller detected!" popup lifecycle, timing (0.75s in / 3s hold / 0.75s out), and player tracking
            om._ctrlPopupPrevConnected = false;
            om._ctrlPopupActive = false;
            om._ctrlPopupElapsed = 0;
            om._menuScreenEl = null;
            om._bootModalEl = null;
            om._ctrlPopupEl = { style: { display: 'none', opacity: '0', transform: '' } };
            melee.x = 500; melee.y = 400;
            setPad({ buttons: [], axes: [0, 0, 0, 0] });
            InputManager.poll();
            let pop = om.updateControllerDetectedPopup({ x: 0, y: 0, zoom: 1 }, 1920, 1080, 0.05);
            testAssert(pop.visible === true && pop.phase === 'fade_in' && pop.alpha > 0 && pop.alpha < 1, 'Controller detected popup fades in on controller connection while playing');
            const initialX = pop.x;
            melee.x = 620;
            pop = om.updateControllerDetectedPopup({ x: 0, y: 0, zoom: 1 }, 1920, 1080, 0.70);
            testAssert(pop.visible === true && pop.phase === 'hold' && pop.alpha === 1.0 && Math.abs((pop.x - initialX) - 120) < 0.5, 'Controller detected popup reaches full opacity after 0.75s and follows player whale');
            pop = om.updateControllerDetectedPopup({ x: 0, y: 0, zoom: 1 }, 1920, 1080, 2.90);
            testAssert(pop.visible === true && pop.phase === 'hold' && pop.alpha === 1.0, 'Controller detected popup stays at full opacity during 3s hold');
            pop = om.updateControllerDetectedPopup({ x: 0, y: 0, zoom: 1 }, 1920, 1080, 0.40);
            testAssert(pop.visible === true && pop.phase === 'fade_out' && pop.alpha > 0 && pop.alpha < 1, 'Controller detected popup fades out after 3.75s');
            pop = om.updateControllerDetectedPopup({ x: 0, y: 0, zoom: 1 }, 1920, 1080, 0.60);
            testAssert(pop.visible === false && om._ctrlPopupEl.style.display === 'none', 'Controller detected popup hides cleanly after 4.5s total');
            pop = om.updateControllerDetectedPopup({ x: 0, y: 0, zoom: 1 }, 1920, 1080, 0.1);
            testAssert(pop.visible === false, 'Controller detected popup does not re-trigger while controller stays connected');
            // Disconnect then reconnect -> re-triggers
            Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [] }, configurable: true });
            InputManager.poll();
            om.updateControllerDetectedPopup({ x: 0, y: 0, zoom: 1 }, 1920, 1080, 0.05);
            setPad({ buttons: [], axes: [0, 0, 0, 0] });
            InputManager.poll();
            pop = om.updateControllerDetectedPopup({ x: 0, y: 0, zoom: 1 }, 1920, 1080, 0.05);
            testAssert(pop.visible === true && pop.phase === 'fade_in', 'Controller detected popup re-triggers after disconnect and reconnect');
            // Verify DOM template contains exact copy, controller SVG silhouette, and dark navy semi-transparent fill
            const prevLabelsEl = om._worldLabelsEl;
            const prevCreateEl = (typeof document !== 'undefined') ? document.createElement : null;
            const prevPopupEl = om._ctrlPopupEl;
            let capturedHtml = '';
            try {
                om._ctrlPopupEl = null;
                om._worldLabelsEl = { appendChild: (node) => { capturedHtml = node.innerHTML || ''; } };
                if (typeof document !== 'undefined') {
                    document.createElement = () => ({ id: '', style: { cssText: '' }, innerHTML: '' });
                }
                om._ensureControllerDetectedPopupEl();
                testAssert(capturedHtml.includes('Controller') && capturedHtml.includes('detected!') && capturedHtml.includes('width="108" height="58"') && capturedHtml.includes('rgba(18, 28, 44,') && capturedHtml.includes('ctrlPopStone') && capturedHtml.includes('ctrlPopMoss'), 'Controller detected popup uses compact 108x58 mossy-stone & dark navy SVG theme with controller silhouette and text');
            } finally {
                om._worldLabelsEl = prevLabelsEl;
                om._ctrlPopupEl = prevPopupEl;
                if (typeof document !== 'undefined' && prevCreateEl) document.createElement = prevCreateEl;
            }
        } finally {
            if (prevSettingsOpenFn) isSettingsOpen = prevSettingsOpenFn;
            const omDash = new PixiOverlayManager();
            omDash.dashThrustDistancePx = 22;
            const prevDashPlayer = player;
            const prevDashGameOver = isGameOver;
            const prevDashPlacement = isPlacementMode;
            const prevSettingsFnDash = (typeof isSettingsOpen === 'function') ? isSettingsOpen : null;
            const prevArrowEnDash = (typeof leftStickArrowEnabled !== 'undefined') ? leftStickArrowEnabled : true;
            try {
                isGameOver = false;
                isPlacementMode = false;
                leftStickArrowEnabled = true;
                if (typeof isSettingsOpen === 'function') isSettingsOpen = () => false;
                const dp = new Narwhal(true, 400, 400, 'DashArrow', 'DEFAULT', false, 1);
                dp.isPlayer = true;
                dp.isDead = false;
                dp.angle = 0;
                dp.isDashing = false;
                player = dp;
                InputManager.reset();
                Object.defineProperty(globalThis, 'navigator', {
                    value: { getGamepads: () => [{ index: 0, connected: true, axes: [1, 0, 0, 0], buttons: [] }] },
                    configurable: true
                });
                InputManager.poll(0.016);
                const camDash = { x: 0, y: 0, zoom: 1.0 };
                const baseSt = omDash.computeControllerIndicatorState(camDash, 1280, 720, null, 0.016);
                const baseX = baseSt.arrowX;
                dp.isDashing = true;
                const startSt = omDash.computeControllerIndicatorState(camDash, 1280, 720, null, 0.25); // triggers at t=0, advances to 0.25
                const startOff = startSt.arrowDashThrustOffset;
                const peakSt = omDash.computeControllerIndicatorState(camDash, 1280, 720, null, 0.25);  // samples at t=0.25 (peak thrust), advances to 0.5
                const peakOff = peakSt.arrowDashThrustOffset;
                const peakX = peakSt.arrowX;
                dp.isDashing = false;
                const endSt = omDash.computeControllerIndicatorState(camDash, 1280, 720, null, 0.05);  // samples at t=0.5 (returned to baseline)
                const endOff = endSt.arrowDashThrustOffset;
                const endX = endSt.arrowX;
                testAssert(startOff === 0, 'Arrow dash animation begins at 0 thrust offset (t=0.0s)');
                testAssert(Math.abs(peakOff - 22) < 0.01 && Math.abs((peakX - baseX) - 22) < 0.5,
                    'Arrow dash animation thrusts forward 22px at peak (t=0.25s)');
                testAssert(Math.abs(endOff) < 0.01 && Math.abs(endX - baseX) < 0.5,
                    'Arrow dash animation returns smoothly to baseline at t=0.5s');

                // Verify arrow stays fixed strictly relative to rendered player screen position under dynamic zoom (0.97x) & shake
                const zoomCam = { x: -240, y: 40, zoom: 0.97 };
                const wcScale = 0.97;
                const shakeX = 12, shakeY = -8;
                const renderedPx = dp.x * wcScale + (-(zoomCam.x - shakeX) * wcScale + 640 * (1 - wcScale));
                const renderedPy = dp.y * wcScale + (-(zoomCam.y - shakeY) * wcScale + 360 * (1 - wcScale));
                const relSt = omDash.computeControllerIndicatorState(zoomCam, 1280, 720, null, 0.016, renderedPx, renderedPy, wcScale);
                const expectedOrbit = ((dp.baseWidth || 28) * 1.45 + 20) * wcScale;
                testAssert(
                    Math.abs((relSt.arrowX - renderedPx) - Math.cos(relSt.arrowAngle) * expectedOrbit) < 0.01 &&
                    Math.abs((relSt.arrowY - renderedPy) - Math.sin(relSt.arrowAngle) * expectedOrbit) < 0.01,
                    'Navigation arrow stays fixed relative to rendered player position under dynamic dash zoom and shake'
                );
            } finally {
                player = prevDashPlayer;
                isGameOver = prevDashGameOver;
                isPlacementMode = prevDashPlacement;
                leftStickArrowEnabled = prevArrowEnDash;
                if (prevSettingsFnDash) isSettingsOpen = prevSettingsFnDash;
            }
            controlMode = prevControlMode;
            player = prevPlayer;
            controllerCursorEnabled = prevCursorEn;
            leftStickArrowEnabled = prevArrowEn;
            if (prevNavDesc) Object.defineProperty(globalThis, 'navigator', prevNavDesc);
        }
    })();
    `, sandbox);

    // 10. Dodgeball animated 'A' button prompts & controller 'A' press parity
    const styleCssText = fs.readFileSync(path.join(rootDir, 'css/style.css'), 'utf8');
    testAssert(
        styleCssText.includes('@keyframes dodgeball-pad-a-press')
        && styleCssText.includes('48%, 98%')
        && styleCssText.includes('dodgeball-pad-a-press 1.0s'),
        'CSS defines 1.0s dodgeball-pad-a-press animation held pressed for 0.5s (48%-98%)'
    );
    testAssert(
        /\.dodgeball-control-prompt-pad\.hidden\s*\{\s*display:\s*none\s*;?\s*\}/.test(styleCssText),
        'CSS hides .dodgeball-control-prompt-pad when .hidden class is applied (prevents inline-flex override)'
    );

    vm.runInContext(`
    (() => {
        const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
        const prevSettingsOpenFn = typeof isSettingsOpen === 'function' ? isSettingsOpen : null;
        const prevMode = currentMode;
        const prevControlMode = controlMode;
        const prevGameOver = isGameOver;
        const prevPlayer = player;
        const prevEntities = entities;
        const prevRoundOver = (typeof dodgeballRoundOverTimer !== 'undefined') ? dodgeballRoundOverTimer : 0;
        const prevRoundReady = (typeof isDodgeballNewRoundReady !== 'undefined') ? isDodgeballNewRoundReady : false;
        const prevCountdown = (typeof dodgeballCountdownTimer !== 'undefined') ? dodgeballCountdownTimer : 0;
        const prevDocGetById = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById : null;

        const mockMakeEl = () => ({
            innerText: '',
            innerHTML: '',
            className: '',
            _dbPromptMode: undefined,
            _classes: new Set(['hidden']),
            classList: {
                add(c) { this._p._classes.add(c); },
                remove(c) { this._p._classes.delete(c); },
                contains(c) { return this._p._classes.has(c); }
            }
        });
        const makeEl = () => { const e = mockMakeEl(); e.classList._p = e; return e; };

        const mockEls = {
            hudDodgeballCountdownBox: makeEl(),
            hudDodgeballCountdownText: makeEl(),
            hudDodgeballCountdownSubtext: makeEl(),
            hudDodgeballNewRoundPrompt: makeEl(),
            hudDodgeballControlPrompt: makeEl(),
            hudDodgeballControlPromptText: makeEl()
        };

        const setPad = (buttons) => {
            Object.defineProperty(globalThis, 'navigator', {
                value: {
                    getGamepads: () => [{
                        connected: true,
                        index: 0,
                        axes: [0, 0, 0, 0],
                        buttons: buttons.map(v => ({ pressed: v > 0.5, value: v }))
                    }]
                },
                configurable: true
            });
        };

        try {
            isSettingsOpen = () => false;
            currentMode = 'DODGEBALL';
            isGameOver = false;
            dodgeballCountdownTimer = -1.0;
            if (typeof document !== 'undefined') {
                document.getElementById = (id) => mockEls[id] || (prevDocGetById ? prevDocGetById.call(document, id) : null);
            }

            // A button rising edge separate from LT/LB
            InputManager.reset();
            setPad([0, 0, 0, 0, 0, 0, 1, 0]); // LT only (no A)
            InputManager.poll();
            testAssert(InputManager.state.aPressed === false && InputManager.state.aJustPressed === false && InputManager.state.dashPressed === true, 'LT triggers dashPressed without setting aPressed');
            setPad([1, 0, 0, 0, 0, 0, 0, 0]); // A pressed
            InputManager.poll();
            testAssert(InputManager.state.aPressed === true && InputManager.state.aJustPressed === true, 'A button rising edge sets aPressed and aJustPressed');
            InputManager.poll();
            testAssert(InputManager.state.aPressed === true && InputManager.state.aJustPressed === false, 'Holding A button clears aJustPressed on subsequent polls');

            // Disconnected -> KB/M "Click to ..." text
            Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [] }, configurable: true });
            InputManager.poll();
            dodgeballRoundOverTimer = 1.0;
            isDodgeballNewRoundReady = true;
            updateDodgeballCountdownHUD();
            testAssert(mockEls.hudDodgeballNewRoundPrompt.innerText === 'Click to start a new round', 'Disconnected controller keeps "Click to start a new round" text');

            // Connected -> Animated game-styled 'A' button graphic replaces "Click"
            setPad([0]);
            InputManager.poll();
            updateDodgeballCountdownHUD();
            testAssert(
                mockEls.hudDodgeballNewRoundPrompt.innerHTML.includes('dodgeball-pad-a-btn')
                && mockEls.hudDodgeballNewRoundPrompt.innerHTML.includes('to start a new round')
                && mockEls.hudDodgeballNewRoundPrompt.innerHTML.includes('dbPadAFaceNew')
                && !mockEls.hudDodgeballNewRoundPrompt.innerHTML.includes('Click'),
                'Connected controller replaces "Click" with animated A button graphic on new round prompt'
            );

            // Pressing A during new-round-ready starts a new round
            let newRoundTriggered = 0;
            const prevNewRoundFn = handleDodgeballNewRoundClick;
            handleDodgeballNewRoundClick = () => { newRoundTriggered++; return true; };
            try {
                setPad([0]); InputManager.poll();
                testAssert(_tryHandleDodgeballGamepadA() === false && newRoundTriggered === 0, 'Unpressed A does not start new round');
                setPad([1]); InputManager.poll();
                testAssert(_tryHandleDodgeballGamepadA() === true && newRoundTriggered === 1, 'Pressing A starts a new round identically to click');
            } finally {
                handleDodgeballNewRoundClick = prevNewRoundFn;
            }

            // Dead in active Dodgeball round -> A button prompt + A takeover with brief dash lockout
            dodgeballRoundOverTimer = 0;
            isDodgeballNewRoundReady = false;
            dodgeballCountdownTimer = -1.0;
            const deadP = { isPlayer: true, isDead: true, jerseyTeam: 1, team: 1 };
            const mate = { isPlayer: false, isDead: false, jerseyTeam: 1, team: 1, rmbDashBufferTimer: 0 };
            player = deadP;
            entities = [deadP, mate];
            setPad([0]); InputManager.poll();
            updateDodgeballControlPrompt(0.016);
            testAssert(
                !mockEls.hudDodgeballControlPrompt.classList.contains('hidden')
                && mockEls.hudDodgeballControlPromptText.innerHTML.includes('dodgeball-pad-a-btn')
                && mockEls.hudDodgeballControlPromptText.innerHTML.includes('to control a bot')
                && mockEls.hudDodgeballControlPromptText.innerHTML.includes('dbPadAFaceCtrl'),
                'Connected controller replaces "Click" with animated A button graphic on control-bot prompt'
            );

            setPad([1]); InputManager.poll();
            const tookOver = _tryHandleDodgeballGamepadA();
            testAssert(tookOver === true && player === mate && mate.isPlayer === true && mate.rmbDashBufferTimer >= 0.25, 'Pressing A takes control of a teammate bot with brief dash lockout');

            // 6. Whale pupil tracking in Advanced Gamepad Mode: LS fallback, RS override, neutral straight ahead
            controlMode = 'advanced';
            const pupilWhale = new Narwhal(500, 500, true, 0, 1);
            pupilWhale.angle = 0;
            pupilWhale.isRobo = false;
            pupilWhale.isZombie = false;
            const prevMouseX = mouse.x;
            const prevMouseY = mouse.y;
            mouse.x = 500;
            mouse.y = 1200; // Downward mouse cursor should be ignored on gamepad
            camera.x = 0;
            camera.y = 0;
            try {
                // Left stick UP (0, -1), Right stick neutral -> pupil tracks UP
                Object.defineProperty(globalThis, 'navigator', {
                    value: { getGamepads: () => [{ index: 0, connected: true, axes: [0, -1, 0, 0], buttons: [] }] },
                    configurable: true
                });
                InputManager.poll();
                pupilWhale.update(0.016);
                testAssert(pupilWhale.pupilOffsetY < -1.0 && Math.abs(pupilWhale.pupilOffsetX) < 0.25, 'Advanced gamepad whale pupil follows Left Stick when Right Stick is neutral');

                // Left stick UP (0, -1), Right stick RIGHT (1, 0) -> Right Stick overrides pupil to RIGHT
                Object.defineProperty(globalThis, 'navigator', {
                    value: { getGamepads: () => [{ index: 0, connected: true, axes: [0, -1, 1, 0], buttons: [] }] },
                    configurable: true
                });
                InputManager.poll();
                pupilWhale.update(0.016);
                testAssert(pupilWhale.pupilOffsetX > 1.0 && Math.abs(pupilWhale.pupilOffsetY) < 0.25, 'Advanced gamepad whale pupil switches to follow Right Stick when used');

                // Right stick released, Left stick LEFT (-1, 0) -> returns to Left Stick LEFT
                Object.defineProperty(globalThis, 'navigator', {
                    value: { getGamepads: () => [{ index: 0, connected: true, axes: [-1, 0, 0, 0], buttons: [] }] },
                    configurable: true
                });
                InputManager.poll();
                pupilWhale.update(0.016);
                testAssert(pupilWhale.pupilOffsetX < -1.0 && Math.abs(pupilWhale.pupilOffsetY) < 0.25, 'Advanced gamepad whale pupil returns to Left Stick when Right Stick is released');

                // Both sticks neutral -> pupil looks straight ahead along whale angle
                pupilWhale.angle = 0;
                Object.defineProperty(globalThis, 'navigator', {
                    value: { getGamepads: () => [{ index: 0, connected: true, axes: [0, 0, 0, 0], buttons: [] }] },
                    configurable: true
                });
                InputManager.poll();
                pupilWhale.update(0.016);
                testAssert(pupilWhale.pupilOffsetX > 1.0 && Math.abs(pupilWhale.pupilOffsetY) < 0.25, 'Advanced gamepad whale pupil looks straight ahead along heading when both sticks are neutral');
            } finally {
                mouse.x = prevMouseX;
                mouse.y = prevMouseY;
                InputManager.reset();
            }
        } finally {
            if (prevSettingsOpenFn) isSettingsOpen = prevSettingsOpenFn;
            currentMode = prevMode;
            controlMode = prevControlMode;
            isGameOver = prevGameOver;
            player = prevPlayer;
            entities = prevEntities;
            dodgeballRoundOverTimer = prevRoundOver;
            isDodgeballNewRoundReady = prevRoundReady;
            dodgeballCountdownTimer = prevCountdown;
            if (typeof document !== 'undefined' && prevDocGetById) document.getElementById = prevDocGetById;
            if (prevNavDesc) Object.defineProperty(globalThis, 'navigator', prevNavDesc);
        }
    })();

    // =========================================================================
    // [Spec Test: Custom KB/Mouse Cursor Fade, Click Darken, Fallback & WASD Smoothing]
    // =========================================================================
    (() => {
        const prevMode = controlMode;
        const prevGameMode = currentMode;
        const prevDbCountdown = (typeof dodgeballCountdownTimer !== 'undefined') ? dodgeballCountdownTimer : 0;
        const prevPlayer = player;
        const prevSettingsOpenFn = (typeof isSettingsOpen === 'function') ? isSettingsOpen : null;
        const prevGameOver = isGameOver;
        const prevPlacement = (typeof isPlacementMode !== 'undefined') ? isPlacementMode : false;
        const prevMouseX = mouse.x;
        const prevMouseY = mouse.y;
        const prevAdd = window.addEventListener;
        const prevRem = window.removeEventListener;
        const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
        const prevDocGetById = (typeof document !== 'undefined') ? document.getElementById : null;
        const listeners = {};
        const emit = (type, evt) => {
            const list = listeners[type];
            if (!list) return;
            for (let i = 0; i < list.length; i++) list[i](evt);
        };

        try {
            Object.defineProperty(globalThis, 'navigator', {
                value: { getGamepads: () => [] },
                configurable: true
            });
            window.addEventListener = (type, fn) => {
                if (!listeners[type]) listeners[type] = [];
                listeners[type].push(fn);
            };
            window.removeEventListener = (type, fn) => {
                if (!listeners[type]) return;
                listeners[type] = listeners[type].filter((f) => f !== fn);
            };
            InputManager.detachEvents();
            InputManager.attachEvents();
            InputManager.reset();
            controlMode = 'advanced';
            currentMode = 'FFA';
            dodgeballCountdownTimer = 0;
            player = null;
            isGameOver = false;
            isPlacementMode = false;
            isSettingsOpen = () => false;

            // 1. Mouse Idle Auto-Fade Timing
            emit('mousemove', { clientX: 600, clientY: 300 });
            InputManager.poll(0.016);
            testAssert(InputManager.isMouseAimActive() === true && InputManager.state.cursorAlpha === 1.0, 'Mouse move activates mouse aim with cursorAlpha = 1.0');

            // Hold W with no mouse movement: whale ignores mouse after default 0.355s while cursor stays opaque until 0.5s
            emit('keydown', { code: 'KeyW' });
            for (let i = 0; i < 35; i++) InputManager.poll(0.01);
            testAssert(InputManager.isMouseAimActive() === true && InputManager.state.cursorAlpha === 1.0, 'Mouse aim remains active at 0.35s idle (before 0.355s default)');
            InputManager.poll(0.005);
            testAssert(InputManager.isMouseAimActive() === false && InputManager.state.cursorAlpha === 1.0, 'Whale ignores mouse after 0.355s default idle while cursor stays opaque (1.0)');
            InputManager.poll(0.005);
            for (let i = 0; i < 13; i++) InputManager.poll(0.01);
            testAssert(InputManager.state.cursorAlpha === 1.0, 'Cursor remains fully opaque (1.0) after 0.49s of W with idle mouse');

            // Advance to 0.75s total -> cursorAlpha ~= 0.5
            for (let i = 0; i < 26; i++) InputManager.poll(0.01);
            testAssert(Math.abs(InputManager.state.cursorAlpha - 0.5) < 0.03, 'Cursor fades to ~0.5 alpha at 0.75s idle during WASD');

            // Advance to 1.0s total -> cursorAlpha === 0.0 and mouse aim inactive
            for (let i = 0; i < 25; i++) InputManager.poll(0.01);
            testAssert(InputManager.state.cursorAlpha === 0.0, 'Cursor reaches 0.0 alpha at 1.0s idle during WASD');
            testAssert(InputManager.isMouseAimActive() === false, 'isMouseAimActive() returns false once cursorAlpha reaches 0.0');

            // 2. Mouse-Absent Fallback in resolvePlayerMovementIntent() and getDashVector()
            const p = new Narwhal(500, 500, true, 0, 1);
            p.angle = Math.PI * 0.5; // Facing DOWN (+Y)
            p.isRobo = false;
            p.isZombie = false;
            player = p;
            mouse.x = 500;
            mouse.y = 1200; // Opposite direction from W (-Y)
            camera.x = 0;
            camera.y = 0;
            const intentAbsent = MovementSystem.resolvePlayerMovementIntent(p, InputManager.state, {});
            testAssert(intentAbsent.isClassicSteer === true && intentAbsent.shouldRealignToMove === true && intentAbsent.swimAlignMulti === 1.0 && intentAbsent.dashAlignMulti === 1.0, 'Faded-out mouse matches left-stick-only classic steer intent');
            const dashAbsent = MovementSystem.getDashVector(p, InputManager.state, {});
            testAssert(dashAbsent.multi === 1.0 && dashAbsent.dirY < -0.95, 'Faded-out mouse dash fires full 1.0x along WASD vector');

            // Pupil fallback when mouse is faded out
            p.update(0.016);
            testAssert(p.pupilOffsetY < -0.5, 'Advanced KBM whale pupils fall back to WASD direction when mouse is faded out');

            // Emit mouse move -> fade back in over 0.1s
            emit('mousemove', { clientX: 700, clientY: 320 });
            InputManager.poll(0.05);
            testAssert(Math.abs(InputManager.state.cursorAlpha - 0.5) < 0.03, 'Cursor fades back in to ~0.5 after 0.05s of mouse movement');
            InputManager.poll(0.05);
            testAssert(InputManager.state.cursorAlpha === 1.0 && InputManager.isMouseAimActive() === true, 'Cursor fully restored to 1.0 and mouse aim active after 0.1s');

            // Releasing WASD mid-fade holds current alpha
            emit('mousemove', { clientX: 705, clientY: 320 });
            InputManager.poll(0.01);
            for (let i = 0; i < 75; i++) InputManager.poll(0.01);
            const midFadeAlpha = InputManager.state.cursorAlpha;
            emit('keyup', { code: 'KeyW' });
            for (let i = 0; i < 30; i++) InputManager.poll(0.01);
            testAssert(Math.abs(InputManager.state.cursorAlpha - midFadeAlpha) < 0.01, 'Releasing WASD mid-fade pauses cursor fade instead of finishing');

            // 3. Click Darken State (mousedown / mouseup / blur) + PixiOverlayManager render state
            emit('mousedown', { button: 0, buttons: 1 });
            testAssert(InputManager.state.mouseDown === true, 'mouseDown becomes true on mousedown');

            if (typeof document !== 'undefined') {
                const hiddenEl = { classList: { contains: (c) => c === 'hidden' } };
                document.getElementById = () => hiddenEl;
            }
            const om = new PixiOverlayManager();
            p.color = '#1e88e5';
            const stDown = om.computeControllerIndicatorState({ x: 0, y: 0, zoom: 1.0 }, 1280, 720);
            testAssert(stDown.mouseCursorVisible === true && stDown.mouseCursorHideSystem === true, 'Custom mouse cursor visible and OS cursor hidden during active Advanced gameplay');
            testAssert(stDown.mouseCursorDarkened === true && stDown.mouseCursorTint < stDown.mouseCursorBaseColorHex, 'Custom mouse cursor tint darkens while mouseDown is true');

            emit('mouseup', { button: 0, buttons: 0 });
            testAssert(InputManager.state.mouseDown === false, 'mouseDown becomes false on mouseup');
            const stUp = om.computeControllerIndicatorState({ x: 0, y: 0, zoom: 1.0 }, 1280, 720);
            testAssert(stUp.mouseCursorDarkened === false && stUp.mouseCursorTint === stUp.mouseCursorBaseColorHex, 'Custom mouse cursor tint restores immediately on mouseup');

            emit('mousedown', { button: 2, buttons: 2 });
            testAssert(InputManager.state.mouseDown === true, 'mouseDown becomes true on secondary mousedown');
            emit('blur', {});
            testAssert(InputManager.state.mouseDown === false, 'mouseDown resets to false on window blur');

            // Settings open restores OS cursor and hides custom cursor
            isSettingsOpen = () => true;
            const stMenu = om.computeControllerIndicatorState({ x: 0, y: 0, zoom: 1.0 }, 1280, 720);
            testAssert(stMenu.mouseCursorVisible === false && stMenu.mouseCursorHideSystem === false, 'Opening settings restores OS cursor and hides custom cursor');
            isSettingsOpen = () => false;

            // 3b. Advanced mouse fades out when dodgeball or harpoon reticle is displayed, fades back in when cleared
            emit('mousemove', { clientX: 650, clientY: 340 });
            InputManager.poll(0.05);
            InputManager.poll(0.05);
            for (let i = 0; i < 12; i++) om.computeControllerIndicatorState({ x: 0, y: 0, zoom: 1.0 }, 1280, 720);
            const prevDbRetEn = typeof dodgeballReticleEnabled !== 'undefined' ? dodgeballReticleEnabled : true;
            const prevHpRetEn = typeof harpoonReticleEnabled !== 'undefined' ? harpoonReticleEnabled : true;
            try {
                dodgeballReticleEnabled = true;
                harpoonReticleEnabled = true;
                p.heldDodgeball = { id: 'mockBall', spinCharge: 0 };
                p.isHarpoonWhale = false;
                let stDb = om.computeControllerIndicatorState({ x: 0, y: 0, zoom: 1.0 }, 1280, 720);
                testAssert(stDb.mouseCursorAlpha < 1.0 && stDb.mouseCursorHideSystem === true, 'Advanced mouse begins fading out when dodgeball reticle is displayed (OS cursor stays hidden)');
                for (let i = 0; i < 12; i++) stDb = om.computeControllerIndicatorState({ x: 0, y: 0, zoom: 1.0 }, 1280, 720);
                testAssert(stDb.mouseCursorVisible === false && stDb.mouseCursorAlpha === 0, 'Advanced mouse fully fades out while holding a dodgeball with reticle enabled');

                // Clear dodgeball -> mouse fades back in
                p.heldDodgeball = null;
                for (let i = 0; i < 12; i++) stDb = om.computeControllerIndicatorState({ x: 0, y: 0, zoom: 1.0 }, 1280, 720);
                testAssert(stDb.mouseCursorVisible === true && stDb.mouseCursorAlpha > 0.99, 'Advanced mouse fades back in after dodgeball is released');

                // Harpoon reticle also fades out advanced mouse
                p.isHarpoonWhale = true;
                p.harpoon = { isDocked: true };
                let stHp = null;
                for (let i = 0; i < 12; i++) stHp = om.computeControllerIndicatorState({ x: 0, y: 0, zoom: 1.0 }, 1280, 720);
                testAssert(stHp.mouseCursorVisible === false && stHp.mouseCursorAlpha === 0 && stHp.mouseCursorHideSystem === true, 'Advanced mouse fully fades out when harpoon reticle is displayed');
                harpoonReticleEnabled = false;
                for (let i = 0; i < 12; i++) stHp = om.computeControllerIndicatorState({ x: 0, y: 0, zoom: 1.0 }, 1280, 720);
                testAssert(stHp.mouseCursorVisible === true && stHp.mouseCursorAlpha > 0.99, 'Advanced mouse stays visible when harpoon reticle is disabled');
                p.isHarpoonWhale = false;
                p.harpoon = null;
            } finally {
                dodgeballReticleEnabled = prevDbRetEn;
                harpoonReticleEnabled = prevHpRetEn;
                p.heldDodgeball = null;
                p.isHarpoonWhale = false;
                p.harpoon = null;
            }

            // 3c. Advanced mouse movement charges held dodgeball (while idle/WASD-only mouse does not)
            const prevDbBalls = (typeof dodgeballs !== 'undefined' && Array.isArray(dodgeballs)) ? dodgeballs : null;
            try {
                const dbWhale = new Narwhal(500, 500, true, 0, 1);
                dbWhale.isPlayer = true;
                dbWhale.isDead = false;
                dbWhale.angle = 0;
                dbWhale.lastDodgeballAngle = 0;
                const chargeBall = new Dodgeball(500, 500);
                chargeBall.attachTo(dbWhale);
                chargeBall.spinCharge = 0;
                player = dbWhale;
                camera.x = 0;
                camera.y = 0;

                // Hold LMB to charge ball; Mouse 4 cancels charge cleanly
                InputManager.reset();
                for (let i = 0; i < 20; i++) {
                    const ang = i * 0.45;
                    mouse.x = 500 + Math.cos(ang) * 260;
                    mouse.y = 500 + Math.sin(ang) * 260;
                    emit('mousemove', { clientX: mouse.x, clientY: mouse.y });
                    InputManager.poll(0.016);
                    dbWhale.angle = ang;
                    dbWhale.update(0.016);
                }
                testAssert(chargeBall.spinCharge === 0, 'Mouse spinning alone does NOT charge held dodgeball');
                emit('mousedown', { button: 0, buttons: 1 });
                InputManager.poll(0.016);
                for (let i = 0; i < 10; i++) dbWhale.update(0.05);
                testAssert(chargeBall.spinCharge > 0.1, 'Holding LMB charges held dodgeball (charge=' + chargeBall.spinCharge.toFixed(3) + ')');
                emit('mousedown', { button: 3, buttons: 9 });
                InputManager.poll(0.016);
                testAssert(InputManager.state.mouse4Pressed === true && InputManager.state.cancelChargeJustPressed === true, 'Mouse 4 press tracked in InputManager');
                dbWhale.update(0.05);
                emit('mouseup', { button: 3, buttons: 1 });
                InputManager.poll(0.016);
                testAssert(chargeBall.isCancelDecaying === true, 'Mouse 4 triggers cancel decay on held dodgeball');
                // Release LMB right after Mouse 4 cancel -> MUST NOT shoot ball!
                emit('mouseup', { button: 0, buttons: 0 });
                InputManager.poll(0.016);
                dbWhale.update(0.05);
                testAssert(dbWhale.heldDodgeball === chargeBall && chargeBall.state === 'CARRIED',
                    'Releasing LMB after Mouse 4 cancel does NOT shoot the ball');
                // Finish cancel decay and verify overhold depletion release also does NOT shoot ball
                dbWhale.update(0.25);
                emit('mousedown', { button: 0, buttons: 1 });
                InputManager.poll(0.016);
                dbWhale.update(2.5);
                testAssert(Math.abs(chargeBall.spinCharge - 1.0) < 0.001, 'Holding LMB reaches full 1.0 charge in 2.5s');
                dbWhale.update(4.6); // total 7.1s -> fully depleted
                testAssert(chargeBall.spinCharge === 0.0 && chargeBall.chargeDepleted === true,
                    'Holding LMB past 7.0s fully depletes energy bar');
                emit('mouseup', { button: 0, buttons: 0 });
                InputManager.poll(0.016);
                dbWhale.update(0.016);
                testAssert(dbWhale.heldDodgeball === chargeBall && chargeBall.state === 'CARRIED',
                    'Releasing LMB after overhold depletion does NOT shoot the ball');
                emit('blur', {});
                testAssert(InputManager.state.lmbPressed === false && InputManager.state.mouse4Pressed === false, 'Window blur clears LMB and Mouse 4 states');

                // Unarmed player pressing LMB MUST still dash normally
                const unarmedDashWhale = new Narwhal(true, 500, 500, 'UnarmedLmb', 'DEFAULT', false, 1);
                unarmedDashWhale.isPlayer = true;
                unarmedDashWhale.isDead = false;
                unarmedDashWhale.heldDodgeball = null;
                unarmedDashWhale._dbThrowDashLock = false;
                unarmedDashWhale.chargeMeter = 2.0;
                unarmedDashWhale.rmbDashBufferTimer = 0;
                unarmedDashWhale.lmbDashBufferTimer = 0;
                player = unarmedDashWhale;
                emit('mousedown', { button: 0, buttons: 1 });
                isInputDashing = true;
                InputManager.poll(0.016);
                unarmedDashWhale.update(0.016);
                isInputDashing = false;
                emit('mouseup', { button: 0, buttons: 0 });
                testAssert(unarmedDashWhale.isDashing === true && unarmedDashWhale.chargeMeter === 1.0,
                    'Unarmed KB/M player can still dash normally with LMB');
                player = dbWhale;

                // Let mouse go idle >= 0.1s while spinning angle via WASD-only -> does NOT charge
                // While holding a dodgeball, mouse stays active up to 2.0s idle before being ignored
                const ball2 = new Dodgeball(500, 500);
                ball2.attachTo(dbWhale);
                ball2.spinCharge = 0;
                dbWhale.dodgeballChargeHoldTimer = 0;
                dbWhale.lastDodgeballAngle = dbWhale.angle;
                emit('mousemove', { clientX: 700, clientY: 500 });
                InputManager.poll(0);
                emit('keydown', { code: 'KeyW' });
                for (let i = 0; i < 150; i++) InputManager.poll(0.01); // 1.50s idle -> still active while holding dodgeball
                testAssert(InputManager.isMouseAimActive() === true, 'Holding dodgeball keeps mouse aim active at 1.5s idle (even with WASD held)');
                for (let i = 0; i < 49; i++) InputManager.poll(0.01); // 1.99s idle -> still active
                testAssert(InputManager.isMouseAimActive() === true, 'Holding dodgeball keeps mouse aim active at 1.99s idle');
                InputManager.poll(0.01); // 2.00s idle -> mouse ignored
                testAssert(InputManager.isMouseAimActive() === false, 'Holding dodgeball ignores mouse after 2.0s idle');
                for (let i = 0; i < 10; i++) {
                    InputManager.poll(0.016);
                    dbWhale.angle += 0.15;
                    dbWhale.update(0.016);
                }
                emit('keyup', { code: 'KeyW' });
                testAssert(ball2.spinCharge === 0, 'Turning with ignored/idle mouse does not charge held dodgeball');

                // 3d. Advanced KB/M RMB while holding dodgeball performs normal directional dash (forward or reverse), not fixed backwards dash
                const rmbWhale = new Narwhal(500, 500, true, 0, 1);
                rmbWhale.isPlayer = true;
                rmbWhale.isDead = false;
                rmbWhale.angle = 0; // Facing right (+X)
                rmbWhale.vx = 0;
                rmbWhale.vy = 0;
                rmbWhale.chargeMeter = 2.0;
                rmbWhale.lmbDashBufferTimer = 0;
                rmbWhale.rmbDashBufferTimer = 0;
                const rmbBall = new Dodgeball(500, 500);
                rmbBall.attachTo(rmbWhale);
                rmbWhale.lmbDashBufferTimer = 0;
                rmbWhale.rmbDashBufferTimer = 0;
                player = rmbWhale;
                camera.x = 0;
                camera.y = 0;

                // Forward / neutral RMB dash while holding dodgeball -> normal forward dash, keeps ball
                InputManager.reset();
                mouse.x = 900;
                mouse.y = 500;
                emit('mousemove', { clientX: 900, clientY: 500 });
                InputManager.poll(0.016);
                isInputRetracting = true;
                isInputDashing = false;
                rmbWhale.update(0.016);
                testAssert(rmbWhale.heldDodgeball === rmbBall && rmbWhale.isDashing === true && rmbWhale.isRetracting === false && rmbWhale.vx > 0, 'Advanced KB/M RMB while holding dodgeball dashes forward normally without throwing ball');
                isInputRetracting = false;

                // Opposite WASD (A) + mouse aiming right (+X) + RMB -> converts into backwards dash, keeps ball
                rmbWhale.isDashing = false;
                rmbWhale.isRetracting = false;
                rmbWhale.isRmbDashing = false;
                rmbWhale.dashTimer = 0;
                rmbWhale.retractTimer = 0;
                rmbWhale.lmbDashBufferTimer = 0;
                rmbWhale.rmbDashBufferTimer = 0;
                rmbWhale.chargeMeter = 2.0;
                rmbWhale.angle = 0;
                rmbWhale.vx = 0;
                rmbWhale.vy = 0;
                InputManager.reset();
                mouse.x = 900;
                mouse.y = 500;
                emit('mousemove', { clientX: 900, clientY: 500 });
                emit('keydown', { code: 'KeyA' });
                InputManager.poll(0.016);
                isInputRetracting = true;
                isInputDashing = false;
                rmbWhale.update(0.016);
                emit('keyup', { code: 'KeyA' });
                isInputRetracting = false;
                testAssert(rmbWhale.heldDodgeball === rmbBall && rmbWhale.isRetracting === true && rmbWhale.isRmbDashing === true && rmbWhale.vx < 0, 'Advanced KB/M RMB while holding dodgeball becomes a backwards dash when pressing opposite aim');

                // 3e. Advanced KB/M LMB while holding dodgeball: uncharged drop does NOT dash, charged throw DOES dash
                const lmbWhale = new Narwhal(true, 500, 500, 'LmbTest', 'DEFAULT', false, 1);
                lmbWhale.isPlayer = true;
                lmbWhale.isDead = false;
                lmbWhale.angle = 0;
                lmbWhale.lastDodgeballAngle = 0;
                lmbWhale.vx = 0;
                lmbWhale.vy = 0;
                lmbWhale.chargeMeter = 2.0;
                const lmbBall = new Dodgeball(500, 500);
                lmbBall.attachTo(lmbWhale);
                lmbBall.spinCharge = 0.0; // Uncharged gentle drop
                lmbWhale.ballPickupTimer = 0;
                lmbWhale.requireNewClickToThrow = false;
                lmbWhale.lmbDashBufferTimer = 0;
                lmbWhale.rmbDashBufferTimer = 0;
                lmbWhale._prevRtDown = false;
                lmbWhale._dbThrowDashLock = false;
                player = lmbWhale;
                InputManager.reset();
                mouse.x = 900;
                mouse.y = 500;
                emit('mousemove', { clientX: 900, clientY: 500 });
                emit('mousedown', { button: 0, buttons: 1 });
                InputManager.poll(0.016);
                lmbWhale.update(0.016);
                emit('mouseup', { button: 0, buttons: 0 });
                InputManager.poll(0.016);
                lmbWhale.update(0.016);
                testAssert(
                    lmbWhale.heldDodgeball === null && lmbWhale.isDashing === false && lmbWhale.isRetracting === false && lmbWhale.chargeMeter === 2.0,
                    'Advanced KB/M LMB release with uncharged dodgeball drops ball without dashing or consuming charge'
                );
                // Keep Space/LMB held on the next frame -> still must NOT dash
                emit('keydown', { code: 'Space' });
                InputManager.poll(0.016);
                lmbWhale.update(0.016);
                testAssert(
                    lmbWhale.isDashing === false && lmbWhale.chargeMeter === 2.0,
                    'Keeping dash input held right after uncharged dodgeball drop does not trigger an erroneous dash'
                );
                // Release, attach a CHARGED ball, press & release LMB -> throws AND dashes!
                emit('keyup', { code: 'Space' });
                isInputDashing = false;
                InputManager.poll(0.016);
                lmbWhale.update(0.016);
                const chargedLmbBall = new Dodgeball(500, 500);
                chargedLmbBall.attachTo(lmbWhale);
                chargedLmbBall.spinCharge = 0.45; // Charged throw
                lmbWhale.ballPickupTimer = 0;
                lmbWhale.requireNewClickToThrow = false;
                lmbWhale.lmbDashBufferTimer = 0;
                lmbWhale.rmbDashBufferTimer = 0;
                lmbWhale._prevRtDown = false;
                lmbWhale._dbThrowDashLock = false;
                emit('mousedown', { button: 0, buttons: 1 });
                InputManager.poll(0.016);
                lmbWhale.update(0.016);
                emit('mouseup', { button: 0, buttons: 0 });
                InputManager.poll(0.016);
                lmbWhale.update(0.016);
                isInputDashing = false;
                testAssert(
                    lmbWhale.heldDodgeball === null && lmbWhale.isDashing === true && lmbWhale.vx > 0 && lmbWhale.chargeMeter === 2.0,
                    'Advanced KB/M LMB release with charged dodgeball throws ball and performs ball.launch() charge-correlated dash without double-dashing or burning a charge'
                );

                // 3f. Throw dash ignores Advanced Mode facing/direction alignment penalties (even after a prior strafe dash or holding opposite WASD)
                const refWhale = new Narwhal(true, 500, 500, 'ThrowRef', 'DEFAULT', false, 1);
                refWhale.isPlayer = true; refWhale.isDead = false; refWhale.angle = 0; refWhale.lastDodgeballAngle = 0;
                refWhale.vx = 0; refWhale.vy = 0; refWhale.chargeMeter = 2.0; refWhale.ballPickupTimer = 0;
                refWhale.lmbDashBufferTimer = 0; refWhale.rmbDashBufferTimer = 0;
                refWhale._hasAdvDashVector = false; refWhale._dashAlignMulti = 1.0;
                const refBall = new Dodgeball(500, 500);
                refBall.attachTo(refWhale); refBall.spinCharge = 0.65;
                refWhale.ballPickupTimer = 0; refWhale.requireNewClickToThrow = false;
                refWhale.lmbDashBufferTimer = 0; refWhale.rmbDashBufferTimer = 0;
                refWhale._prevRtDown = false; refWhale._dbThrowDashLock = false;
                player = refWhale;
                InputManager.reset();
                mouse.x = 900; mouse.y = 500;
                emit('mousemove', { clientX: 900, clientY: 500 });
                emit('mousedown', { button: 0, buttons: 1 });
                InputManager.poll(0.016);
                refWhale.update(0.016);
                emit('mouseup', { button: 0, buttons: 0 });
                InputManager.poll(0.016);
                refWhale.update(0.016);
                const refVx = refWhale.vx;

                const misWhale = new Narwhal(true, 500, 500, 'ThrowMis', 'DEFAULT', false, 1);
                misWhale.isPlayer = true; misWhale.isDead = false; misWhale.angle = 0; misWhale.lastDodgeballAngle = 0;
                misWhale.vx = 0; misWhale.vy = 0; misWhale.chargeMeter = 2.0; misWhale.ballPickupTimer = 0;
                misWhale.lmbDashBufferTimer = 0; misWhale.rmbDashBufferTimer = 0;
                // Simulate stale penalized strafe dash state before throwing while strafing/holding S
                misWhale._hasAdvDashVector = true; misWhale._dashAlignMulti = 0.50; misWhale._dashDirX = 0; misWhale._dashDirY = 1;
                const misBall = new Dodgeball(500, 500);
                misBall.attachTo(misWhale); misBall.spinCharge = 0.65;
                misWhale.ballPickupTimer = 0; misWhale.requireNewClickToThrow = false;
                misWhale.lmbDashBufferTimer = 0; misWhale.rmbDashBufferTimer = 0;
                misWhale._prevRtDown = false; misWhale._dbThrowDashLock = false;
                player = misWhale;
                InputManager.reset();
                mouse.x = 900; mouse.y = 500;
                emit('mousemove', { clientX: 900, clientY: 500 });
                emit('keydown', { code: 'KeyS' });
                emit('mousedown', { button: 0, buttons: 1 });
                InputManager.poll(0.016);
                misWhale.update(0.016);
                misWhale.vx = 0;
                misWhale.vy = 0;
                emit('mouseup', { button: 0, buttons: 0 });
                InputManager.poll(0.016);
                misWhale.update(0.016);
                emit('keyup', { code: 'KeyS' });
                testAssert(
                    misWhale._hasAdvDashVector === false
                    && misWhale._dashAlignMulti === 1.0
                    && Math.abs(misWhale.vx - refVx) < 2.0
                    && Math.abs(misWhale.vy) < 4.0,
                    'Dodgeball throw dash ignores movement alignment penalties and stale strafe dash vectors'
                );
            } finally {
                if (prevDbBalls) dodgeballs = prevDbBalls;
            }

            // 4. Fast WASD Directional Smoothing (D 0° -> W -90°)
            InputManager.reset();
            emit('keydown', { code: 'KeyD' });
            InputManager.poll(0.016);
            testAssert(Math.abs(InputManager.state.moveAngle - 0) < 0.01 && InputManager.state.moveMag === 1.0, 'Pressing D from rest starts cleanly at 0°');

            emit('keyup', { code: 'KeyD' });
            emit('keydown', { code: 'KeyW' });
            InputManager.poll(0.016);
            const midAng = InputManager.state.moveAngle;
            testAssert(midAng < -0.05 && midAng > -Math.PI * 0.5 + 0.05, 'Transitioning D->W produces intermediate angle strictly between 0° and -90°');

            for (let i = 0; i < 10; i++) InputManager.poll(0.016); // +0.16s total -> ~96% settled
            testAssert(Math.abs(InputManager.state.moveAngle - (-Math.PI * 0.5)) < 0.12, 'WASD directional smoothing converges close to -90° within ~0.16s');

            // Release all keys -> snaps cleanly to 0 below epsilon
            emit('keyup', { code: 'KeyW' });
            for (let i = 0; i < 25; i++) InputManager.poll(0.016);
            testAssert(InputManager.state.moveMag === 0 && InputManager.state.moveX === 0 && InputManager.state.moveY === 0, 'Releasing WASD snaps smoothed magnitude cleanly to 0');

            // 5. Movement tab UI & dynamic config integration
            const htmlTabs = (typeof renderSettingsTabsHtml === 'function') ? renderSettingsTabsHtml() : '';
            testAssert(
                Array.isArray(allTabIds) && allTabIds.includes('Movement')
                && htmlTabs.includes('id="tabContentMovement"')
                && htmlTabs.includes('id="slMouseAimIdleTimeout"')
                && htmlTabs.includes('value="0.355"')
                && htmlTabs.includes('id="slMouseAimIdleTimeoutDb"')
                && htmlTabs.includes('id="cbCustomMouseCursor"')
                && htmlTabs.includes('id="slMouseIdleDelay"')
                && htmlTabs.includes('id="slMouseFadeOut"')
                && htmlTabs.includes('id="slMouseFadeIn"')
                && htmlTabs.includes('id="slMouseClickDarken"')
                && htmlTabs.includes('id="slWasdSmoothRate"')
                && htmlTabs.includes('id="slGamepadMoveDz"')
                && htmlTabs.includes('id="slGamepadAimDz"'),
                'Movement tab registers all Advanced Movement configurable controls with 0.355s default mouse ignore timeout'
            );
            const prevTimeout = mouseAimIdleTimeout;
            player = null;
            mouseAimIdleTimeout = 0.12;
            emit('mousemove', { clientX: 610, clientY: 305 });
            InputManager.poll(0.01);
            for (let i = 0; i < 11; i++) InputManager.poll(0.01);
            testAssert(InputManager.isMouseAimActive() === true, 'Configured mouseAimIdleTimeout keeps aim active before threshold');
            InputManager.poll(0.01);
            testAssert(InputManager.isMouseAimActive() === false, 'Configured mouseAimIdleTimeout ignores mouse immediately at threshold');
            mouseAimIdleTimeout = prevTimeout;
        } finally {
            window.addEventListener = prevAdd;
            window.removeEventListener = prevRem;
            InputManager.detachEvents();
            InputManager.attachEvents();
            InputManager.reset();
            controlMode = prevMode;
            currentMode = prevGameMode;
            dodgeballCountdownTimer = prevDbCountdown;
            player = prevPlayer;
            isGameOver = prevGameOver;
            isPlacementMode = prevPlacement;
            mouse.x = prevMouseX;
            mouse.y = prevMouseY;
            if (prevSettingsOpenFn) isSettingsOpen = prevSettingsOpenFn;
            if (typeof document !== 'undefined' && prevDocGetById) document.getElementById = prevDocGetById;
            if (prevNavDesc) Object.defineProperty(globalThis, 'navigator', prevNavDesc);
            if (typeof globalThis !== 'undefined') globalThis._advCustomCursorActive = false;
        }
    })();
    `, sandbox);
}

module.exports = registerTests;
if (require.main === module) runUnitFixesModules([registerTests], 'tests/unit/advanced_movement_system.test.js');
