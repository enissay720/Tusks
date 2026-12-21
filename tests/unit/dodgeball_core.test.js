const { runUnitFixesModules } = require('../helpers/vm_harness');

function registerTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;
    vm.runInContext(`(() => {
            console.log('[Test 21: Dodgeball Gamemode, Gymnasium Arena & UI Integration]');

            // 21A. Menu Option & Button Verification
            const btnDodgeball = document.getElementById('btnModeDodgeball');
            testAssert(btnDodgeball !== null, 'btnModeDodgeball button element exists in main menu');

            // Select Dodgeball mode
            setGameMode('DODGEBALL');
            testAssert(currentMode === 'DODGEBALL', 'Selecting Dodgeball sets currentMode to DODGEBALL');
            testAssert(btnDodgeball.className.includes('is-active'), 'Dodgeball button reflects active highlighted styling');

            // 21B. Map Dimensions Under the Hood (2090x1188: 5% less wide, 10% shorter than 2200x1320)
            testAssert(ARENA_WIDTH === 2090, 'Dodgeball map width is 5% less wide (2200 * 0.95 = 2090)');
            testAssert(ARENA_HEIGHT === 1188, 'Dodgeball map height is 10% shorter (1320 * 0.90 = 1188)');

            // 21C. UI Disabling & Greying Out Verification
            const selObs = document.getElementById('selObstacles');
            testAssert(selObs.disabled === true, 'Deep Sea Obstacles dropdown is disabled in Dodgeball mode');
            testAssert(obstacleSetting === 'off', 'Obstacle setting is set to off in Dodgeball mode');
            testAssert(obstacles.length === 0, 'Obstacles array is cleared (empty) in Dodgeball mode');

            const cbFauna = document.getElementById('cbThemeFauna');
            testAssert(cbFauna.disabled === true, 'Fauna toggle is disabled in Dodgeball mode');
            testAssert(faunaEnabled === false, 'faunaEnabled is set to false in Dodgeball mode');

            const cbFoliage = document.getElementById('cbThemeFoliage');
            testAssert(cbFoliage.disabled === true, 'Foliage toggle is disabled in Dodgeball mode');
            testAssert(foliageEnabled === false, 'foliageEnabled is set to false in Dodgeball mode');

            const btnSmall = document.getElementById('btnMapSmall');
            const btnMed = document.getElementById('btnMapMedium');
            const btnLrg = document.getElementById('btnMapLarge');
            testAssert(btnSmall.disabled === true && btnMed.disabled === true && btnLrg.disabled === true, 'Map size buttons are disabled in Dodgeball mode');
            testAssert(btnSmall.className.includes('opacity-40') && btnSmall.className.includes('cursor-not-allowed'), 'Map size buttons are greyed out (opacity-40 cursor-not-allowed)');

            const mapNotice = document.getElementById('mapLockNotice');
            testAssert(mapNotice !== null && !mapNotice.classList.contains('hidden'), 'Map lock notice is shown in Dodgeball mode');
            testAssert(mapNotice.innerText.includes('2090x1188'), 'Map lock notice announces 2090x1188 dimensions');

            // 21D. 50/50 Chance for Team Side Assignment
            let leftTeam1Count = 0;
            let leftTeam2Count = 0;
            for (let trial = 0; trial < 100; trial++) {
                setGameMode('DODGEBALL');
                if (dodgeballLeftTeam === 1) {
                    leftTeam1Count++;
                    testAssert(dodgeballRightTeam === 2, 'When left side is Team 1, right side is Team 2');
                } else if (dodgeballLeftTeam === 2) {
                    leftTeam2Count++;
                    testAssert(dodgeballRightTeam === 1, 'When left side is Team 2, right side is Team 1');
                }
            }
            testAssert(leftTeam1Count > 15 && leftTeam2Count > 15, '50/50 random flip yields both team side permutations (' + leftTeam1Count + ' / ' + leftTeam2Count + ')');

            // 21E. Pure WebGL Gymnasium Markings Drawing Routine Execution & Presets
            const dodgeballMockG = {
                _fills: [],
                _strokes: [],
                _arcs: [],
                _curFillCol: 0,
                _curFillAlpha: 1,
                _curLineCol: 0,
                _curLineW: 0,
                lineStyle(w, col, a) {
                    this._curLineW = w || 0;
                    this._curLineCol = col || 0;
                    if (w > 0) this._strokes.push({ col: col || 0, w, a: a !== undefined ? a : 1 });
                },
                beginFill(col, a) {
                    this._curFillCol = col || 0;
                    this._curFillAlpha = a !== undefined ? a : 1;
                    this._fills.push({ col: this._curFillCol, a: this._curFillAlpha });
                },
                endFill() {},
                drawRect(x, y, w, h) {},
                drawCircle(x, y, r) { this._arcs.push({ cmd: 'C', x, y, r }); },
                moveTo(x, y) {},
                lineTo(x, y) {},
                arc(x, y, r, sa, ea, acw) { this._arcs.push({ cmd: 'A', x, y, r, sa, ea, acw: Boolean(acw) }); },
                closePath() {}
            };

            const floorMgrTest = new PixiFloorManager(null, null, null, 1);
            floorMgrTest._buildFloorVectorWorld(dodgeballMockG, 2090, 1188, 'sand_light', 'DODGEBALL', 1, 2);
            testAssert(dodgeballMockG._fills.length > 20, 'Dodgeball gymnasium floor executes WebGL fills for hardwood slats, keys, and center circle');
            testAssert(dodgeballMockG._strokes.length > 20, 'Dodgeball gymnasium floor executes WebGL strokes for boundaries, 3-point arcs, and circles');

            // Verify split center circle has blue on Team 1 side and red on Team 2 side
            const blueCenterHalf = dodgeballMockG._fills.some(f => f.col === 0x2563eb && Math.abs(f.a - 0.55) < 0.01);
            const redCenterHalf = dodgeballMockG._fills.some(f => f.col === 0xdc2626 && Math.abs(f.a - 0.55) < 0.01);
            testAssert(blueCenterHalf === true, 'Center circle half on Team 1 (Blue) side is filled with Blue');
            testAssert(redCenterHalf === true, 'Center circle half on Team 2 (Red) side is filled with Red');

            // Render dark sand preset gym floor
            dodgeballMockG._fills.length = 0;
            dodgeballMockG._strokes.length = 0;
            dodgeballMockG._arcs.length = 0;
            floorMgrTest._buildFloorVectorWorld(dodgeballMockG, 2090, 1188, 'sand_dark', 'DODGEBALL', 2, 1);
            testAssert(dodgeballMockG._fills.length > 20, 'Dark Sand preset gym floor executes WebGL fills with dark sand palette');
            testAssert(dodgeballMockG._strokes.length > 20, 'Dark Sand preset gym floor executes WebGL strokes for court geometry');

            // Verify Left vs Right Court Markings Design Symmetry
            const arcs = dodgeballMockG._arcs.filter(a => a.cmd === 'A');
            // Left 3pt arc (x=170) vs Right 3pt arc (x=1920)
            const left3Pt = arcs.find(a => Math.round(a.x) === 170 && Math.round(a.r) === 580);
            const right3Pt = arcs.find(a => Math.round(a.x) === 1920 && Math.round(a.r) === 580);
            testAssert(left3Pt && right3Pt, 'Both left and right 3-point arcs exist with 580px radius');
            testAssert(left3Pt.acw === false && right3Pt.acw === true, 'Left 3pt arc curves clockwise towards center, Right 3pt arc curves counter-clockwise towards center');

            // Left FT solid arc (x=510) vs Right FT solid arc (x=1580)
            const leftFTSolid = arcs.find(a => Math.round(a.x) === 510 && Math.round(a.r) === 140 && a.acw === false);
            const rightFTSolid = arcs.find(a => Math.round(a.x) === 1580 && Math.round(a.r) === 140 && a.acw === true);
            testAssert(leftFTSolid && rightFTSolid, 'Both left and right free-throw circles have solid semicircles facing center court');

            // Left Restricted Arc (x=170) vs Right Restricted Arc (x=1920)
            const leftRestricted = arcs.find(a => Math.round(a.x) === 170 && Math.round(a.r) === 75 && a.acw === false);
            const rightRestricted = arcs.find(a => Math.round(a.x) === 1920 && Math.round(a.r) === 75 && a.acw === true);
            testAssert(leftRestricted && rightRestricted, 'Both left and right restricted area arcs face center court');

            // 21F. Mode Switching Restoration Verification
            setGameMode('FFA');
            testAssert(currentMode === 'FFA', 'Switching to FFA sets currentMode to FFA');
            testAssert(ARENA_WIDTH === ARENA_SIZE && ARENA_HEIGHT === ARENA_SIZE, 'Switching away from Dodgeball restores ARENA_WIDTH and ARENA_HEIGHT to ARENA_SIZE');
            testAssert(btnSmall.disabled === false && btnMed.disabled === false && btnLrg.disabled === false, 'Map size buttons are re-enabled after leaving Dodgeball');
            testAssert(!btnSmall.className.includes('opacity-40'), 'Map size buttons remove opacity-40 greying out');
            testAssert(selObs.disabled === false, 'Obstacles dropdown is re-enabled after leaving Dodgeball');
            testAssert(cbFauna.disabled === false, 'Fauna toggle is re-enabled after leaving Dodgeball');
            testAssert(cbFoliage.disabled === false, 'Foliage toggle is re-enabled after leaving Dodgeball');

            // ================================================================
            // TEST 22: FAUNA & FOLIAGE TOGGLE INVISIBILITY & GHOST ENTITY PREVENTION
            // ================================================================
            console.log('--- Test 23: Dodgeball Entity Lifecycle, Tusk Attachment, Spin Charging, HUD Telemetry & Combat Elimination ---');
            dodgeballs.length = 0;
            entities.length = 0;
            ragdollPieces.length = 0;

            // 1. Spawning
            const ball = spawnDodgeball(1000, 1000);
            testAssert(dodgeballs.length === 1 && dodgeballs[0] === ball, 'spawnDodgeball creates ball in dodgeballs array');
            testAssert(ball.state === 'NEUTRAL', 'Spawned ball initial state is NEUTRAL');
            testAssert(ball.team === 0, 'Spawned ball initial team is 0 (neutral)');
            testAssert(ball.getColor() === '#9ca3af', 'Neutral ball color is gray (#9ca3af)');
            testAssert(Math.abs(ball.radius - 21.0) < 0.5, 'Ball radius is ~21px (~0.75x Level 1 whale head)');

            // 2. Neutral Ball Pickup & Tusk Attachment: Stray balls can be picked up regardless of whale speed
            const wBlue = new Narwhal(false, 920, 1000, "BlueWhale", 'FLANKER', false, 1);
            wBlue.angle = 0; // Facing right directly towards ball at (1000, 1000)
            wBlue.updateStats(false);
            wBlue.buildInitialSpine();
            entities.push(wBlue);

            // Position whale so tusk tip touches ball while whale is slow (vx=60, vy=0, not dashing)
            const tuskLine = wBlue.getTuskLine();
            ball.x = tuskLine.tipX;
            ball.y = tuskLine.tipY;
            wBlue.vx = 60;
            wBlue.vy = 0;
            wBlue.isDashing = false;

            updateDodgeballs(0.016);
            testAssert(ball.state === 'CARRIED', 'Slow whale touching stray neutral ball picks it up regardless of speed');
            testAssert(ball.carrier === wBlue, 'Slow whale becomes ball carrier');
            testAssert(wBlue.heldDodgeball === ball, 'Whale heldDodgeball is set to ball');
            testAssert(ball.team === 1, 'Ball team matches carrier team (Team 1)');
            testAssert(ball.getColor() === '#2563eb', 'Possessed ball by Team 1 is Blue (#2563eb)');
            wBlue.isDashing = false;

            // 3. Angular Spin Charging & HUD Telemetry
            wBlue.invulnTimer = 0;
            testAssert(ball.spinCharge === 0.0, 'Initial spinCharge is 0.0');
            testAssert(wBlue.dodgeballBarFade === 0.0, 'Initial dodgeballBarFade is 0.0');

            // Simulate tight rapid spinning: MUST NOT charge ball (legacy spin-to-charge removed)
            wBlue.lastDodgeballAngle = 0;
            for (let f = 0; f < 15; f++) {
                wBlue.angle += 5.0 * 0.016;
                wBlue.targetAngle = wBlue.angle;
                wBlue.invulnTimer = 0;
                wBlue.update(0.016);
            }
            testAssert(ball.spinCharge === 0.0, 'Spinning no longer accumulates dodgeball spinCharge');

            // Explicit Hold-to-Charge state machine (0 -> 1 in 2.5s, hold until 5.0s, overhold decay 5->7s, cancel decay 0.2s)
            ball.stepChargeState(1.25, true, false);
            testAssert(Math.abs(ball.spinCharge - 0.5) < 0.001, 'Hold-to-charge reaches 0.5 at 1.25s');
            ball.stepChargeState(1.25, true, false);
            testAssert(Math.abs(ball.spinCharge - 1.0) < 0.001, 'Hold-to-charge reaches 1.0 at 2.5s');
            wBlue.dodgeballBarFade = 1.0;
            testAssert(wBlue.dodgeballBarFade > 0.1, 'HUD force bar fades in during hold-to-charge');
            ball.stepChargeState(2.5, true, false);
            testAssert(Math.abs(ball.spinCharge - 1.0) < 0.001, 'Full charge holds at 1.0 through 5.0s total hold');
            ball.stepChargeState(1.0, true, false);
            testAssert(Math.abs(ball.spinCharge - 0.5) < 0.001, 'Overhold decays charge linearly (0.5 at 6.0s)');
            ball.stepChargeState(1.0, true, false);
            testAssert(ball.spinCharge === 0.0 && ball.chargeDepleted === true && ball._suppressReleaseThrow === true,
                'Overhold fully depletes charge at 7.0s and suppresses release throw');
            testAssert(ball.releaseCharge(true) === false && ball.state === 'CARRIED',
                'Releasing after overhold depletion does NOT shoot the ball');
            ball.stepChargeState(0.016, false, false); // Release resets depleted latch
            // Cancel decay (LB / Mouse 4): 0.2s linear drain back to uncharged held state
            ball.stepChargeState(2.5, true, false);
            testAssert(ball.spinCharge === 1.0, 'Re-charging after release builds to 1.0 in 2.5s');
            ball.stepChargeState(0.1, true, true);
            testAssert(ball.isCancelDecaying === true && ball._suppressReleaseThrow === true && Math.abs(ball.spinCharge - 0.5) < 0.01,
                'Cancel drains charge halfway in 0.1s and suppresses release throw');
            testAssert(ball.releaseCharge(true) === false && ball.state === 'CARRIED',
                'Releasing during cancel decay does NOT shoot the ball');
            ball.stepChargeState(0.1, true, false);
            testAssert(ball.spinCharge === 0.0 && ball.isCancelDecaying === false && ball.state === 'CARRIED',
                'Cancel finishes draining in 0.2s and stays held');
            ball.stepChargeState(0.016, false, false);
            ball.spinCharge = 0.35; // Restore green charge for HUD draw test below

            // 4. Force Bar & Hollow Conduit render alongside Dash Squares HUD in PixiEntityManager
            const hudOps = [];
            const mockHudG = {
                clear: () => {},
                lineStyle: (w, col, a) => { hudOps.push({ type: 'lineStyle', w, col, a }); },
                beginFill: (col, a) => { hudOps.push({ type: 'beginFill', col, a }); },
                endFill: () => {},
                drawRect: (x, y, w, h) => { hudOps.push({ type: 'drawRect', x, y, w, h }); },
                moveTo: () => {},
                lineTo: () => {},
                drawCircle: () => {}
            };
            const emTest = new PixiEntityManager(null, null, null, mockHudG, 1);
            emTest.hudGraphics = mockHudG;
            emTest.meshRenderer = null;
            wBlue.dodgeballBarFade = 1.0;
            ball.spinCharge = 0.45; // Green tier
            const savedEntities23 = entities;
            entities = [wBlue];
            emTest.updateWhales({ x: wBlue.x - 960, y: wBlue.y - 540 }, 1920, 1080);
            entities = savedEntities23;
            testAssert(hudOps.some(c => c.type === 'drawRect' && c.w === 10 && c.h === 10), 'Dash squares remain visible when dodgeball force bar is active');
            testAssert(hudOps.some(c => c.type === 'beginFill' && c.col === 0x84cc16), 'Force bar HUD renders XP-lime green tier via WebGL');
            testAssert(hudOps.some(c => c.type === 'beginFill' && c.col === 0xffffff && c.a < 0.6), 'Force bar HUD renders translucent XP-bar interior backdrop');
            testAssert(hudOps.some(c => c.type === 'lineStyle' && c.col === 0x000000 && c.w > 2), 'Force bar HUD renders solid outer border via WebGL');

            // 5. Launching - Correlated Dash based on energy bar charge
            // At max (charge = 1.0), whale dashes at 0.75 strength.
            // At charge 0.35 (Green tier), dash strength is (0.35 / 0.50) * 0.25 = 0.175.
            wBlue.angle = 0.5; // heading 0.5 rad
            wBlue.vx = 0;
            wBlue.vy = 0;
            ball.spinCharge = 0.35; // Green tier
            wBlue.isDashing = false;
            wBlue.ballPickupTimer = 0;
            wBlue.rmbDashBufferTimer = 0;
            wBlue.lmbDashBufferTimer = 0;
            wBlue.requireNewClickToThrow = false;
            wBlue.dash(); // Triggers dodgeball launch with correlated dash
            testAssert(ball.state === 'FIRED', 'Dashing while holding ball fires it into FIRED state');
            testAssert(wBlue.isDashing === true, 'Whale dashes correlated to charge when firing the ball');
            testAssert(wBlue.dashTimer > 0, 'Whale dashTimer is active when firing charged ball');
            testAssert(wBlue.heldDodgeball === null, 'Carrier heldDodgeball is cleared upon firing');
            testAssert(ball.chargeTier === 'GREEN', 'Ball fired with charge <= 0.5 is GREEN tier');
            const firedAngle = Math.atan2(ball.vy, ball.vx);
            testAssert(Math.abs(normalizeAngle(firedAngle - 0.5)) < 0.0001, 'GREEN tier ball launches with perfect accuracy along whale heading');
            const firedSpeed = Math.hypot(ball.vx, ball.vy);
            testAssert(Math.abs(firedSpeed - 920) < 10, 'GREEN tier ball launches at baseline speed (~920 px/s)');

            // Test Max Charge Dash: exactly 0.75 dash strength at charge = 1.0
            ball.state = 'CARRIED';
            ball.carrier = wBlue;
            wBlue.heldDodgeball = ball;
            ball.spinCharge = 1.0;
            wBlue.angle = 0;
            wBlue.vx = 0;
            wBlue.vy = 0;
            wBlue.ballPickupTimer = 0;
            wBlue.requireNewClickToThrow = false;
            wBlue.dash();
            testAssert(wBlue.isDashing === true, 'Full energy bar (charge 1.0) executes active dash');
            const expectedMaxImpulse = (typeof advDashImpulse !== 'undefined' ? advDashImpulse : 440) * 0.75; // 330 px/s
            testAssert(Math.abs(wBlue.vx - expectedMaxImpulse) < 15, 'Full energy bar imparts exactly 0.75 strength dash impulse (vx: ' + wBlue.vx.toFixed(1) + ' vs ' + expectedMaxImpulse + ')');

            // Test Zero Charge: gently drops ball with 0 dash strength & no flipper animation
            ball.state = 'CARRIED';
            ball.carrier = wBlue;
            wBlue.heldDodgeball = ball;
            ball.spinCharge = 0.0;
            wBlue.vx = 0;
            wBlue.vy = 0;
            wBlue.ballPickupTimer = 0;
            wBlue.requireNewClickToThrow = false;
            wBlue.dodgeballThrowAnimTimer = 0.0;
            wBlue.dodgeballThrowAnimStrength = 0.0;
            wBlue.dash();
            testAssert(wBlue.isDashing === false, 'Zero charge imparts 0 dash (whale does not dash at 0 charge)');
            testAssert(wBlue.vx === 0, 'Zero charge imparts 0 impulse');
            testAssert(ball.state === 'NEUTRAL' && ball.team === 0, 'Zero charge gently drops ball as NEUTRAL instead of throwing');
            testAssert(Math.hypot(ball.vx, ball.vy) < 120, 'Gently dropped ball drifts slowly without launch velocity');
            testAssert(wBlue.dodgeballThrowAnimTimer === 0.0 && wBlue.dodgeballThrowAnimStrength === 0.0, 'Zero charge triggers no flipper throw animation');

            // 5b. Close-Dash Pickup Instant-Throw Bug Fix
            wBlue.isPlayer = true;
            ball.state = 'NEUTRAL';
            ball.carrier = null;
            ball._dropper = null;
            ball._dropperGraceTimer = 0.0;
            ball.vx = 0;
            ball.vy = 0;
            wBlue.heldDodgeball = null;
            wBlue.x = 960;
            wBlue.y = 1000;
            wBlue.angle = 0;
            const closeTip = wBlue.getTuskLine();
            ball.x = closeTip.tipX;
            ball.y = closeTip.tipY;
            wBlue.isDashing = true;
            isInputDashing = true;
            updateDodgeballs(0.016); // Whale tusk picks up ball
            testAssert(ball.state === 'CARRIED', 'Whale close dash picks up dodgeball');
            testAssert(wBlue.ballPickupTimer > 0, 'Pickup sets ballPickupTimer > 0');
            testAssert(wBlue.requireNewClickToThrow === true, 'Pickup sets requireNewClickToThrow = true');
            testAssert(isInputDashing === false, 'Pickup clears isInputDashing');

            // Next frame while mouse is held or buffered:
            isInputDashing = true;
            wBlue.dash();
            testAssert(ball.state === 'CARRIED', 'Bug Fix: Dashing close to ball does NOT instantly throw it on subsequent ticks');
            testAssert(wBlue.heldDodgeball === ball, 'Whale remains carrier without throwing');

            // Once player releases mouse and timer expires, new click can throw when charged
            isInputDashing = false;
            wBlue.invulnTimer = 0;
            wBlue.update(0.35); // Advance past pickup timer & clear requireNewClickToThrow
            testAssert(wBlue.ballPickupTimer === 0, 'ballPickupTimer expires');
            testAssert(wBlue.requireNewClickToThrow === false, 'requireNewClickToThrow cleared after mouse release');
            ball.spinCharge = 0.35;
            isInputDashing = true;
            wBlue.dash();
            testAssert(ball.state === 'FIRED', 'Intentional click after release launches dodgeball');

            // 5c. Elevation & 3D Shadow Illusion
            ball.state = 'NEUTRAL';
            ball.carrier = null;
            ball.hasTouchedGround = false;
            ball.vx = 0;
            ball.vy = 0;
            testAssert(ball.getElevation() === 0.0, 'Motionless dodgeball has 0.0 elevation (touches ground)');
            ball.vx = 1800;
            ball.vy = 0;
            testAssert(ball.getElevation() > 0.80, 'High-speed dodgeball has > 0.80 elevation (high in water)');

            // 5d. Silt FX when low on ground
            siltDisturbanceEnabled = true;
            ball.vx = 120; // slow roll on seabed
            ball.vy = 0;
            siltParticles.length = 0;
            for (let f = 0; f < 10; f++) {
                ball.update(0.016);
            }
            testAssert(siltParticles.length > 0, 'Dodgeball low on ground kicking up seabed silt FX (silt count: ' + siltParticles.length + ')');

            // 5e. Dodgeball-to-Dodgeball Collision
            ball.state = 'NEUTRAL';
            ball.carrier = null;
            wBlue.heldDodgeball = null;
            wBlue.x = -5000;
            wBlue.buildInitialSpine();
            const ball2 = spawnDodgeball(1100, 1000);
            ball2.state = 'NEUTRAL';
            ball2.carrier = null;
            ball.x = 1000;
            ball.y = 1000;
            ball.vx = 300;
            ball.vy = 0;
            ball2.x = 1030; // Within 42px overlap
            ball2.y = 1000;
            ball2.vx = -300;
            ball2.vy = 0;
            updateDodgeballs(0.016);
            testAssert(ball.vx < 0, 'Dodgeball 1 bounces back from Dodgeball 2 collision (vx < 0)');
            testAssert(ball2.vx > 0, 'Dodgeball 2 bounces back from Dodgeball 1 collision (vx > 0)');
            testAssert(ball2.x > ball.x, 'Dodgeballs separate out of overlap');

            // 5f. Neutral Dodgeball Collision with Whale Body
            const wNeutralTester = new Narwhal(false, 1000, 1000, "NeutralWhale", 'FLANKER', false, 1);
            wNeutralTester.updateStats(false);
            wNeutralTester.buildInitialSpine();
            entities.push(wNeutralTester);
            ball.state = 'NEUTRAL';
            ball.carrier = null;
            ball.x = wNeutralTester.nodes[2].x;
            ball.y = wNeutralTester.nodes[2].y;
            ball.vx = 0;
            ball.vy = 0;
            wNeutralTester.vx = 80;
            wNeutralTester.vy = 0;
            updateDodgeballs(0.016);
            testAssert(ball.state === 'NEUTRAL', 'Neutral ball colliding with whale body remains NEUTRAL (does not attach)');
            testAssert(Math.hypot(ball.x - wNeutralTester.nodes[2].x, ball.y - wNeutralTester.nodes[2].y) >= ball.radius + (wNeutralTester.nodes[2].radius || 20) - 1, 'Neutral ball pushed out of whale body node');

            // After launch, force bar fades away
            wBlue.heldDodgeball = null;
            wBlue.dodgeballBarFade = 0.5;
            for (let f = 0; f < 35; f++) {
                wBlue.invulnTimer = 0;
                wBlue.update(0.016);
            }
            testAssert(wBlue.dodgeballBarFade === 0, 'After launch, dodgeballBarFade completely fades away to 0');

            // Yellow and Red tier tests
            ball.state = 'CARRIED';
            ball.carrier = wBlue;
            wBlue.heldDodgeball = ball;
            ball.spinCharge = 0.65; // Yellow
            ball.launch();
            testAssert(ball.chargeTier === 'YELLOW', 'Charge 0.65 launches in YELLOW tier');
            testAssert(Math.hypot(ball.vx, ball.vy) > 1100, 'YELLOW tier speed is faster than GREEN');

            ball.state = 'CARRIED';
            ball.carrier = wBlue;
            wBlue.heldDodgeball = ball;
            ball.spinCharge = 0.95; // Red
            ball.launch();
            testAssert(ball.chargeTier === 'RED', 'Charge 0.95 launches in RED tier');
            testAssert(Math.hypot(ball.vx, ball.vy) > 1800, 'RED tier speed is very fast (> 1800 px/s)');

            // 6. Combat: Fired Ball Headshot Kill on Opposing Team
            const wRed = new Narwhal(false, 1500, 1000, "RedVictim", 'FLANKER', false, 2);
            wRed.health = 1;
            wRed.updateStats(false);
            wRed.buildInitialSpine();
            entities.push(wRed);

            // Position fired ball directly on Red whale's body node
            ball.state = 'FIRED';
            ball.team = 1;
            ball.thrower = wBlue;
            ball.throwerGraceTimer = 0;
            ball.x = wRed.nodes[2].x;
            ball.y = wRed.nodes[2].y;
            ball.vx = 800;
            ball.vy = 0;

            updateDodgeballs(0.016);
            testAssert(wRed.isDead === true, 'Fired ball hitting enemy body kills victim');
            testAssert(wRed.health === 0, 'Victim health reduced to 0');
            testAssert(ragdollPieces.length > 0 && ragdollPieces[ragdollPieces.length - 1].isHeadshot === true, 'Headshot kill creates intact ragdoll corpse with isHeadshot=true');
            testAssert(ball.state === 'NEUTRAL', 'Ball reverts to NEUTRAL after hitting enemy');
            testAssert(ball.team === 0, 'Ball team reverts to 0 (gray neutral) after hitting enemy');

            // 7. Combat: Ball Hitting Enemy Tusk (Non-Stabbing) -> Deflection & Daze
            const wRedTuskWhale = new Narwhal(false, 1650, 1000, "RedTusk", 'FLANKER', false, 2);
            wRedTuskWhale.angle = Math.PI * 0.5; // Facing down (tusk perpendicular to ball path)
            wRedTuskWhale.isDashing = false;
            wRedTuskWhale.updateStats(false);
            wRedTuskWhale.buildInitialSpine();
            entities.push(wRedTuskWhale);

            const rTusk = wRedTuskWhale.getTuskLine();
            ball.state = 'FIRED';
            ball.team = 1;
            ball.chargeTier = 'GREEN';
            ball.thrower = wBlue;
            ball.throwerGraceTimer = 0;
            ball.x = (rTusk.rootX + rTusk.tipX) * 0.5;
            ball.y = (rTusk.rootY + rTusk.tipY) * 0.5;
            ball.vx = 800;
            ball.vy = 0;

            updateDodgeballs(0.016);
            testAssert(wRedTuskWhale.disorientTimer > 0, 'Ball hitting enemy tusk dazes the enemy whale (disorientTimer > 0)');
            testAssert(ball.team === 0, 'Ball turns NEUTRAL (team 0) after hitting tusk');
            testAssert(ball.state === 'NEUTRAL', 'Ball turns NEUTRAL after hitting tusk');

            // 8. Combat: Counter-Stab Rule (Enemy whale stabs fired ball -> thrower dies!)
            const wRedStabber = new Narwhal(false, 1950, 1000, "RedStabber", 'FLANKER', false, 2);
            wRedStabber.angle = Math.PI; // Facing left directly towards incoming ball
            wRedStabber.isDashing = true; // Actively stabbing forward!
            wRedStabber.updateStats(false);
            wRedStabber.buildInitialSpine();
            entities.push(wRedStabber);

            wBlue.isDead = false; // Revive blue thrower for counter-stab test
            wBlue.health = 1;
            ball.state = 'FIRED';
            ball.team = 1;
            ball.chargeTier = 'GREEN';
            ball.thrower = wBlue;
            ball.throwerGraceTimer = 0;
            const sTusk = wRedStabber.getTuskLine();
            ball.x = sTusk.tipX;
            ball.y = sTusk.tipY;
            ball.vx = 800;
            ball.vy = 0;

            updateDodgeballs(0.016);
            testAssert(wBlue.isDead === true, 'Counter-Stab Rule: When enemy stabs fired ball, original thrower dies!');
            testAssert(ball.state === 'CARRIED', 'Counter-Stab Rule: Ball attaches to stabbing enemy whale');
            testAssert(ball.carrier === wRedStabber, 'Counter-Stab Rule: Carrier is now enemy stabber');
            testAssert(ball.team === 2, 'Counter-Stab Rule: Ball possessed by enemy team (Team 2)');

            // 8b. Speed Rule Circumvention: Stationary whale catches moving possessed ball
            wRedStabber.heldDodgeball = null;
            ball.carrier = null;
            const wRedStationary = new Narwhal(false, 1850, 800, "RedStationary", 'FLANKER', false, 2);
            wRedStationary.angle = Math.PI; // Facing left towards incoming ball
            wRedStationary.isDashing = false; // 0 speed - standing still!
            wRedStationary.vx = 0;
            wRedStationary.vy = 0;
            wRedStationary.updateStats(false);
            wRedStationary.buildInitialSpine();
            entities.push(wRedStationary);

            wBlue.isDead = false; // Revive blue thrower again
            wBlue.health = 1;
            ball.state = 'FIRED';
            ball.team = 1;
            ball.chargeTier = 'GREEN';
            ball.thrower = wBlue;
            ball.throwerGraceTimer = 0;
            const statTusk = wRedStationary.getTuskLine();
            ball.x = statTusk.tipX;
            ball.y = statTusk.tipY;
            ball.vx = 850;
            ball.vy = 0;

            testAssert(canWhaleCatchDodgeball(wRedStationary, ball) === true, 'Speed rule circumvented: Stationary whale can catch moving possessed ball');
            updateDodgeballs(0.016);
            testAssert(wBlue.isDead === true, 'Speed rule circumvented: Stationary enemy catching incoming ball kills thrower');
            testAssert(ball.state === 'CARRIED', 'Speed rule circumvented: Ball attaches to stationary enemy');
            testAssert(ball.carrier === wRedStationary, 'Speed rule circumvented: Stationary whale is now carrier');
            testAssert(ball.team === 2, 'Speed rule circumvented: Ball is now possessed by Team 2');

            // 8c. Stray neutral ball CAN be picked up regardless of whale speed
            wRedStationary.heldDodgeball = null;
            ball.carrier = null;
            ball.state = 'NEUTRAL';
            ball.team = 0;
            ball.vx = 0;
            ball.vy = 0;
            ball.x = statTusk.tipX;
            ball.y = statTusk.tipY;
            testAssert(canWhaleCatchDodgeball(wRedStationary, ball) === true, 'Stray neutral ball: Stationary whale can pick up stray ball regardless of speed');
            updateDodgeballs(0.016);
            testAssert(ball.state === 'CARRIED', 'Stray neutral ball: Ball attaches to stationary whale on pickup');
            testAssert(ball.carrier === wRedStationary, 'Stray neutral ball: Stationary whale becomes carrier');
            wRedStationary.heldDodgeball = null;
            ball.carrier = null;
            ball.state = 'NEUTRAL';
            ball.team = 0;

            // 8d. Friendly Pass: Stationary teammate catches incoming pass
            const wBlueTeammate = new Narwhal(false, 500, 800, "BlueTeammate", 'FLANKER', false, 1);
            wBlueTeammate.angle = Math.PI; // Facing left towards incoming pass
            wBlueTeammate.isDashing = false; // Stationary
            wBlueTeammate.vx = 0;
            wBlueTeammate.vy = 0;
            wBlueTeammate.updateStats(false);
            wBlueTeammate.buildInitialSpine();
            entities.push(wBlueTeammate);

            ball.state = 'FIRED';
            ball.team = 1; // Team 1 Blue (Friendly)
            ball.chargeTier = 'GREEN';
            ball.thrower = wBlue;
            ball.throwerGraceTimer = 0;
            const bTusk = wBlueTeammate.getTuskLine();
            ball.x = bTusk.tipX;
            ball.y = bTusk.tipY;
            ball.vx = 700;
            ball.vy = 0;
            testAssert(canWhaleCatchDodgeball(wBlueTeammate, ball) === true, 'Friendly pass: Stationary teammate can catch moving possessed pass');
            updateDodgeballs(0.016);
            testAssert(ball.state === 'CARRIED', 'Friendly pass: Ball attaches to stationary teammate');
            testAssert(ball.carrier === wBlueTeammate, 'Friendly pass: Carrier is now friendly teammate');
            testAssert(ball.team === 1, 'Friendly pass: Ball remains possessed by Team 1');
            wBlueTeammate.heldDodgeball = null;
            ball.carrier = null;

            // 8e. Head-On Bounce While Holding a Ball:
            // "If an enemy ball hits you head on while you're holding a ball, the enemies ball is bounced back at 90% of its original velocity, but is still on their team."
            const ballHeld = new Dodgeball(0, 0);
            dodgeballs.push(ballHeld);
            const wBlueHolder = new Narwhal(false, 700, 500, "BlueHolder", 'FLANKER', false, 1);
            wBlueHolder.angle = Math.PI; // Facing left
            wBlueHolder.isDashing = false;
            wBlueHolder.updateStats(false);
            wBlueHolder.buildInitialSpine();
            entities.push(wBlueHolder);
            ballHeld.attachTo(wBlueHolder);

            const ballEnemyIncoming = new Dodgeball(0, 0);
            dodgeballs.push(ballEnemyIncoming);
            ballEnemyIncoming.state = 'FIRED';
            ballEnemyIncoming.team = 2; // Enemy Team 2
            ballEnemyIncoming.chargeTier = 'GREEN';
            ballEnemyIncoming.thrower = wRedStationary;
            ballEnemyIncoming.throwerGraceTimer = 0;
            const hTusk = wBlueHolder.getTuskLine();
            ballEnemyIncoming.x = hTusk.tipX - 25; // Directly in front head-on
            ballEnemyIncoming.y = hTusk.tipY;
            ballEnemyIncoming.vx = 800; // Moving right head-on towards blue holder
            ballEnemyIncoming.vy = 0;

            testAssert(canWhaleCatchDodgeball(wBlueHolder, ballEnemyIncoming) === false, 'Whale holding ball cannot catch a second incoming ball');
            updateDodgeballs(0.016);
            testAssert(ballEnemyIncoming.vx < -680 && ballEnemyIncoming.vx > -740, 'Head-on bounce while holding: Enemy ball bounced back at 90% velocity');
            testAssert(ballEnemyIncoming.team === 0, 'Head-on bounce while holding: Bounced ball turns NEUTRAL (Team 0)');
            testAssert(ballEnemyIncoming.state === 'NEUTRAL', 'Head-on bounce while holding: Bounced ball becomes NEUTRAL');
            testAssert(wBlueHolder.heldDodgeball === ballHeld, 'Head-on bounce while holding: Holder still retains their held ball');
            testAssert(wBlueHolder.disorientTimer === 0, 'Head-on bounce while holding: Holder is NOT dazed on normal head-on bounce');
            testAssert(wBlueHolder.isDead === false, 'Head-on bounce while holding: Holder is not killed');

            // 8f. Red Tier Fired Ball Smacks Held Ball Out to Neutral and Dazes Whale:
            // "However if a fired ball is fast enough(fired when the bar was red) and hits a whale in the tusk who is holding a ball, the ball they are holding will actually get smacked out of their grasp and instantly go back to neutral state and the hit whale will be inflicted with daze"
            const ballRedIncoming = new Dodgeball(0, 0);
            dodgeballs.push(ballRedIncoming);
            ballRedIncoming.state = 'FIRED';
            ballRedIncoming.team = 2; // Enemy Team 2
            ballRedIncoming.chargeTier = 'RED'; // RED tier power shot!
            ballRedIncoming.thrower = wRedStationary;
            ballRedIncoming.throwerGraceTimer = 0;
            ballRedIncoming.x = hTusk.tipX - 25;
            ballRedIncoming.y = hTusk.tipY;
            ballRedIncoming.vx = 2000;
            ballRedIncoming.vy = 0;

            updateDodgeballs(0.016);
            testAssert(wBlueHolder.heldDodgeball === null, 'Red tier hit holding ball: Held ball smacked out of grasp');
            testAssert(ballHeld.carrier === null, 'Red tier hit holding ball: Smacked ball has no carrier');
            testAssert(ballHeld.state === 'NEUTRAL', 'Red tier hit holding ball: Smacked ball instantly goes back to NEUTRAL state');
            testAssert(ballHeld.team === 0, 'Red tier hit holding ball: Smacked ball team reverts to 0 (neutral)');
            testAssert(ballHeld.vx > 0, 'Red tier hit holding ball: Smacked ball imparted knockback momentum from impact');
            testAssert(wBlueHolder.disorientTimer > 0, 'Red tier hit holding ball: Hit whale is inflicted with daze (disorientTimer > 0)');
            testAssert(ballRedIncoming.team === 0, 'Red tier hit holding ball: Incoming red ball turns NEUTRAL (team 0)');
            testAssert(ballRedIncoming.state === 'NEUTRAL', 'Red tier hit holding ball: Incoming red ball becomes NEUTRAL');

            // 8g. Red Tier Fired Ball Cannot Be Caught & Dazes Tusk:
            // "If a ball was fired when the bar was red, then whales cannot catch that ball and they will be dazed by that ball if it hits their tusk"
            const wBlueDefender = new Narwhal(false, 300, 300, "BlueDefender", 'FLANKER', false, 1);
            wBlueDefender.angle = Math.PI; // Facing left directly towards incoming ball
            wBlueDefender.isDashing = true; // Actively dashing forward!
            wBlueDefender.updateStats(false);
            wBlueDefender.buildInitialSpine();
            entities.push(wBlueDefender);

            const ballRedShot = new Dodgeball(0, 0);
            dodgeballs.push(ballRedShot);
            ballRedShot.state = 'FIRED';
            ballRedShot.team = 2; // Enemy
            ballRedShot.chargeTier = 'RED';
            ballRedShot.thrower = wRedStationary;
            ballRedShot.throwerGraceTimer = 0;
            const dfeTusk = wBlueDefender.getTuskLine();
            ballRedShot.x = dfeTusk.tipX;
            ballRedShot.y = dfeTusk.tipY;
            ballRedShot.vx = 1900;
            ballRedShot.vy = 0;

            testAssert(canWhaleCatchDodgeball(wBlueDefender, ballRedShot) === false, 'Red tier shot: Whales cannot catch red tier fired ball even if dashing');
            updateDodgeballs(0.016);
            testAssert(wBlueDefender.isDead === false, 'Red tier shot: Tusk hit blocks fatal headshot kill');
            testAssert(wBlueDefender.disorientTimer > 0, 'Red tier shot: Whale is dazed by red tier ball hitting tusk');
            testAssert(wBlueDefender.heldDodgeball === null, 'Red tier shot: Whale did not catch red tier ball');
            testAssert(ballRedShot.state === 'NEUTRAL', 'Red tier shot: Red ball turns NEUTRAL after dazing tusk');
            testAssert(ballRedShot.team === 0, 'Red tier shot: Red ball team reverts to 0 (neutral)');

            // 9. Boundary Bounce
            ball.state = 'FIRED';
            ball.carrier = null;
            wRedStabber.heldDodgeball = null;
            ball.x = 20; // Near left arena wall
            ball.y = 500;
            ball.vx = -500;
            ball.vy = 0;
            updateDodgeballs(0.016);
            testAssert(ball.vx > 0, 'Ball bounces off arena boundary wall (vx reflected)');

            // 8j. Deflection / Wall / Whale / Tusk Hit Sparing Thrower Rule:
            // "now if a possessed ball has hit the border or any whale or tusk, it will not kill the thrower if it is picked up"
            // Test 1: Border hit spares thrower
            wBlue.isDead = false;
            wBlue.health = 1;
            ball.state = 'FIRED';
            ball.team = 1;
            ball.thrower = wBlue;
            const arenaMinX = ball.radius + 8;
            ball.x = arenaMinX - 5;
            ball.vx = -400;
            ball.vy = 0;
            updateDodgeballs(0.016); // Bounces off border -> canCounterKillThrower becomes false
            testAssert(ball.canCounterKillThrower === false, 'Border hit: canCounterKillThrower becomes false');

            // Now enemy catches the ball cleanly with tusk tip while facing directly
            wRedStabber.heldDodgeball = null;
            ball.carrier = null;
            const sTusk2 = wRedStabber.getTuskLine();
            ball.x = sTusk2.tipX;
            ball.y = sTusk2.tipY;
            wRedStabber.angle = Math.PI; // Directly facing
            wRedStabber.isDashing = true; // Fast enough to damage
            updateDodgeballs(0.016);
            testAssert(ball.carrier === wRedStabber, 'Border-bounced ball is caught by enemy');
            testAssert(wBlue.isDead === false, 'Border hit: Picking up ball does NOT kill the thrower');

            // Test 2: Tusk hit spares thrower
            wBlue.isDead = false;
            wBlue.health = 1;
            wRedStabber.heldDodgeball = null;
            ball.carrier = null;
            ball.state = 'FIRED';
            ball.team = 1;
            ball.thrower = wBlue;
            // Hit tusk of another whale (deflection)
            wRedTuskWhale.heldDodgeball = null;
            const t3 = wRedTuskWhale.getTuskLine();
            ball.x = (t3.rootX + t3.tipX) * 0.5; // hits shaft
            ball.y = (t3.rootY + t3.tipY) * 0.5;
            ball.vx = 500;
            updateDodgeballs(0.016);
            testAssert(ball.canCounterKillThrower === false, 'Tusk hit: canCounterKillThrower becomes false');

            // Now enemy catches the ball cleanly
            ball.x = sTusk2.tipX;
            ball.y = sTusk2.tipY;
            updateDodgeballs(0.016);
            testAssert(ball.carrier === wRedStabber, 'Tusk-deflected ball is caught by enemy');
            testAssert(wBlue.isDead === false, 'Tusk hit: Picking up ball does NOT kill the thrower');

            // 8k. Catching Constraint: Directly facing ball AND hitting tusk tip
            // "now A whale can only catch a ball if it is directly facing the ball and the ball hits the tip of the tusk"
            wRedStabber.heldDodgeball = null;
            ball.carrier = null;
            ball.state = 'NEUTRAL';
            ball.team = 0;
            ball.vx = 0;
            ball.vy = 0;

            // Condition 1 Failure: Whale facing away from ball (angle = 0 while ball is on left at tip)
            wRedStabber.angle = 0; // Facing RIGHT away from ball
            ball.x = sTusk2.tipX;
            ball.y = sTusk2.tipY;
            testAssert(canWhaleCatchDodgeball(wRedStabber, ball) === false, 'Cannot catch when not directly facing ball');

            // Condition 2 Failure: Whale directly facing, but ball is at tusk SHAFT, not tip
            wRedStabber.angle = Math.PI; // Directly facing
            ball.x = (sTusk2.rootX + sTusk2.tipX) * 0.5; // Shaft
            ball.y = (sTusk2.rootY + sTusk2.tipY) * 0.5;
            testAssert(canWhaleCatchDodgeball(wRedStabber, ball) === false, 'Cannot catch when ball hits tusk shaft instead of tip');

            // Success: Whale directly facing AND ball hits tusk tip (with damage speed)
            ball.x = sTusk2.tipX;
            ball.y = sTusk2.tipY;
            testAssert(canWhaleCatchDodgeball(wRedStabber, ball) === true, 'Can catch when directly facing ball and ball hits tusk tip');
    })()`, sandbox);
}

module.exports = registerTests;
if (require.main === module) runUnitFixesModules([registerTests], 'tests/unit/dodgeball_core.test.js');
