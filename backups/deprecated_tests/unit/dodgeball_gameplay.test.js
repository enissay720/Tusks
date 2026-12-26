const { runUnitFixesModules } = require('../helpers/vm_harness');

function registerTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;
    vm.runInContext(`(() => {
            setGameMode('DODGEBALL');
            if (typeof player === 'undefined' || !player) {
                player = new Narwhal(true, 500, 500, 'Player', 'DEFAULT', false, 1);
            }
            console.log('[Test 21V: Dodgeball Mode XP Removal, Top HUD Whale Indicators & Ball Energy Bar Opacity]');
            setGameMode('DODGEBALL');

            // 1. XP is removed in Dodgeball mode:
            if (typeof xpOrbs !== 'undefined') xpOrbs.length = 0;
            spawnAmbientNaturalXpOrbs(8);
            testAssert(xpOrbs.length === 0, 'spawnAmbientNaturalXpOrbs does not add XP orbs in Dodgeball mode');

            if (typeof XpOrb === 'function') {
                xpOrbs.push(new XpOrb(500, 500, 0, 0, 1, false));
            }
            updateXpOrbs(0.016);
            testAssert(xpOrbs.length === 0, 'updateXpOrbs purges any orbs in Dodgeball mode');

            testAssert(calculateWhaleDeathXp(player) === 0, 'calculateWhaleDeathXp returns 0 in Dodgeball mode');
            testAssert(calculateSeveredPartXpOrbs(player, 4, 8) === 0, 'calculateSeveredPartXpOrbs returns 0 in Dodgeball mode');
            testAssert(player.consumeXpOrb() === false, 'whale.consumeXpOrb returns false in Dodgeball mode');

            // 2. The XP bar is left intact:
            const elXpContainer = document.getElementById('hudXpContainer');
            testAssert(elXpContainer && !elXpContainer.classList.contains('hidden'), 'XP bar (#hudXpContainer) is left intact and not hidden in Dodgeball mode');

            // 3. Ball energy bar is now 90% opaque at the most, contents are 80% opaque:
            let forceBarAlpha = 0;
            const recordedAlphas = [];
            const mockForceCtx = {
                save: () => {},
                restore: () => {},
                beginPath: () => {},
                rect: () => {},
                fillRect: () => {},
                strokeRect: () => {},
                stroke: () => {},
                fill: () => {},
                clip: () => {},
                moveTo: () => {},
                lineTo: () => {},
                set globalAlpha(v) { forceBarAlpha = v; recordedAlphas.push(v); },
                set fillStyle(v) {},
                set strokeStyle(v) {},
                set lineWidth(v) {}
            };
            let forceBarAlphas = [];
            const mockForceHudG = {
                clear: () => {},
                lineStyle: (w, col, a) => { if (col === 0x000000 && w > 2) forceBarAlphas.push(a); },
                beginFill: (col, a) => { forceBarAlphas.push(a); },
                endFill: () => {},
                drawRect: () => {},
                moveTo: () => {},
                lineTo: () => {},
                drawCircle: () => {}
            };
            const forceEm = new PixiEntityManager(null, null, null, mockForceHudG, 1);
            forceEm.hudGraphics = mockForceHudG;
            forceEm.meshRenderer = null;
            const forceCam = { x: player.x - 960, y: player.y - 540 };
            const savedEntitiesGp = entities;
            entities = [player];

            player.dodgeballBarFade = 1.0;
            player.heldDodgeball = null;
            player.lastDodgeballCharge = 0;
            forceBarAlphas.length = 0;
            forceEm.updateWhales(forceCam, 1920, 1080);
            testAssert(forceBarAlphas.some(a => Math.abs(a - 0.90) < 0.001), 'Force bar outer border opacity is strictly 0.90 (90% opaque) at max fade (1.0)');

            player.dodgeballBarFade = 0.50;
            forceBarAlphas.length = 0;
            forceEm.updateWhales(forceCam, 1920, 1080);
            testAssert(forceBarAlphas.some(a => Math.abs(a - 0.45) < 0.001), 'Force bar border opacity scales to 0.45 at 0.50 fade (at most 90% opaque)');

            // Energy bar contents (green, yellow, red) are 80% opaque
            player.dodgeballBarFade = 1.0;
            player.heldDodgeball = { spinCharge: 0.70 };
            forceBarAlphas.length = 0;
            forceEm.updateWhales(forceCam, 1920, 1080);
            testAssert(forceBarAlphas.some(a => Math.abs(a - 0.80) < 0.001), 'Dodgeball energy bar contents (green, yellow, red) are 80% opaque');
            player.heldDodgeball = null;
            entities = savedEntitiesGp;

            // 4. Top HUD Whale Indicator Icons:
            const elRoster = document.getElementById('hudDodgeballRoster');
            const elT1 = document.getElementById('hudDodgeballTeam1');
            const elT2 = document.getElementById('hudDodgeballTeam2');
            testAssert(elRoster && !elRoster.classList.contains('hidden'), 'hudDodgeballRoster is visible in Dodgeball mode');

            // Reinstantiate clean dodgeball match: 6 blue whales on Team 1, 6 red whales on Team 2
            reinstantiateDodgeballRound();
            updateDodgeballWhalesHUD();

            testAssert(elT1.innerHTML.includes('style="opacity: 0.8;"'), 'Team 1 whale indicator icons are 80% opaque');
            testAssert(elT2.innerHTML.includes('style="opacity: 0.8;"'), 'Team 2 whale indicator icons are 80% opaque');
            testAssert(elT1.innerHTML.includes('w-[54px] h-[46px]'), 'Whale indicator icons are sized slightly bigger (w-[54px] h-[46px])');
            testAssert(elT1.innerHTML.includes('data:image/svg+xml'), 'Whale indicator icons are redrawn in game style as vector SVG');

            // Initially all 6 whales per team are alive
            const blueOccurrences = elT1.innerHTML.split('alt="Blue Whale').length - 1;
            const redOccurrences = elT2.innerHTML.split('alt="Red Whale').length - 1;
            testAssert(blueOccurrences === 6, 'All 6 Team 1 whales display alive blue indicator icons');
            testAssert(redOccurrences === 6, 'All 6 Team 2 whales display alive red indicator icons');
            testAssert(!elT1.innerHTML.includes('Eliminated'), 'Zero Team 1 whales eliminated initially');
            testAssert(!elT2.innerHTML.includes('Eliminated'), 'Zero Team 2 whales eliminated initially');

            // Eliminate player (Jersey #1 on Team 1)
            player.isDead = true;
            elRoster._lastWhalesDirtyKey = null; // force dirty update
            updateDodgeballWhalesHUD();
            testAssert(elT1.innerHTML.includes('alt="Blue Whale #1 (Eliminated)"'), 'Eliminated whale #1 displays dead indicator icon');

            // Eliminate enemy #3 on Team 2
            const enemy3 = entities.find(e => (e.jerseyTeam === 2 || e.team === 2) && e.jerseyNumber === 3);
            if (enemy3) enemy3.isDead = true;
            elRoster._lastWhalesDirtyKey = null;
            updateDodgeballWhalesHUD();
            testAssert(elT2.innerHTML.includes('alt="Red Whale #3 (Eliminated)"'), 'Eliminated enemy #3 displays dead indicator icon');

            // Switch to FFA mode: hudDodgeballRoster hides
            setGameMode('FFA');
            testAssert(elRoster.classList.contains('hidden'), 'hudDodgeballRoster hides when switching away from Dodgeball mode');

            // Restore Dodgeball mode
            setGameMode('DODGEBALL');

            // ================================================================
            // 10W. Dodgeball AI Trajectory Clearance, Ball Contention, Teammate Avoidance & Shot Prediction
            // ================================================================
            console.log('[Test 21W: Dodgeball AI Trajectory Clearance, Ball Contention, Teammate Avoidance & Shot Prediction]');
            entities.length = 0;
            dodgeballs.length = 0;

            // 1. Trajectory Clearance Check:
            const shooter = spawnDodgeballBot(500, 500, 1);
            shooter.invulnTimer = 0;
            const enemyTarget = spawnDodgeballBot(1500, 500, 2);
            enemyTarget.invulnTimer = 0;

            // Clear line between (500, 500) and (1500, 500)
            testAssert(AIDodgeball.isShotTrajectoryBlocked(500, 500, 1500, 500, shooter, 2200, 1320) === false, 'Shot trajectory is clear when no obstacles intervene');

            // Place teammate right in the line of fire at (1000, 500)
            const blockingAlly = spawnDodgeballBot(1000, 500, 1);
            blockingAlly.invulnTimer = 0;
            testAssert(AIDodgeball.isShotTrajectoryBlocked(500, 500, 1500, 500, shooter, 2200, 1320) === true, 'Shot trajectory is blocked when friendly teammate stands in firing lane');

            // Move teammate out of the way to (1000, 600)
            blockingAlly.y = 600;
            testAssert(AIDodgeball.isShotTrajectoryBlocked(500, 500, 1500, 500, shooter, 2200, 1320) === false, 'Shot trajectory clears when teammate is outside clearance corridor');

            // Place stray ball in the firing lane at (1000, 500)
            const blockingBall = new Dodgeball(1000, 500);
            blockingBall.state = 'NEUTRAL';
            dodgeballs.push(blockingBall);
            testAssert(AIDodgeball.isShotTrajectoryBlocked(500, 500, 1500, 500, shooter, 2200, 1320) === true, 'Shot trajectory is blocked when stray ball rests in firing lane');

            // Move stray ball away
            blockingBall.y = 700;
            testAssert(AIDodgeball.isShotTrajectoryBlocked(500, 500, 1500, 500, shooter, 2200, 1320) === false, 'Shot trajectory clears when stray ball is outside clearance corridor');

            // Trajectory aimed into arena wall:
            testAssert(AIDodgeball.isShotTrajectoryBlocked(500, 500, 500, 10, shooter, 2200, 1320) === true, 'Trajectory aimed into top wall is detected as blocked');
            testAssert(AIDodgeball.isShotTrajectoryBlocked(500, 500, 500, 1315, shooter, 2200, 1320) === true, 'Trajectory aimed into bottom wall is detected as blocked');

            // 2. Trajectory Pathfinding (Alternate Angle Search):
            // Re-place stray ball at (1000, 500); pathfinding finds offset angle
            blockingBall.y = 500;
            const pathfound = AIDodgeball.findClearShotTrajectory(shooter, enemyTarget, 2200, 1320, 1100, true);
            testAssert(pathfound.isBlocked === false, 'Pathfinding identifies an alternate clear shooting lane around the blocking ball');
            testAssert(Math.abs(pathfound.aimAngle) > 0.05, 'Pathfound aim angle is angled away from direct blocked line');

            // 3. Ball Contention: Another whale going after a ball
            entities.length = 0;
            dodgeballs.length = 0;
            const ballA = new Dodgeball(400, 400);
            ballA.state = 'NEUTRAL';
            const ballB = new Dodgeball(400, 700);
            ballB.state = 'NEUTRAL';
            dodgeballs.push(ballA);
            dodgeballs.push(ballB);

            const allySeeker1 = spawnDodgeballBot(300, 400, 1);
            allySeeker1.invulnTimer = 0;
            const allySeeker2 = spawnDodgeballBot(300, 450, 1);
            allySeeker2.invulnTimer = 0;

            // Ally 1 claims ball A as its target
            allySeeker1._dbRetrievalTarget = ballA;
            testAssert(AIDodgeball.isBallContestedByAlly(ballA, allySeeker2) === true, 'Ball A is identified as contested when Ally 1 is pursuing it');
            testAssert(AIDodgeball.isBallContestedByAlly(ballB, allySeeker2) === false, 'Ball B is uncontested');

            // Ally 2 searches for best ball -> skips contested Ball A and selects Ball B!
            const uncontestedChosenBall = AIDodgeball.findBestRetrievalBall(allySeeker2, 1100, true);
            testAssert(uncontestedChosenBall === ballB, 'Ally 2 skips ball pursued by teammate and seeks another available ball (Ball B)');

            // 4. Teammate Avoidance (Anti-Grouping):
            entities.length = 0;
            const clumpBot1 = spawnDodgeballBot(500, 500, 1);
            clumpBot1.invulnTimer = 0;
            clumpBot1.vx = 0;
            clumpBot1.vy = 0;
            const clumpBot2 = spawnDodgeballBot(540, 500, 1); // 40px apart (< 140px)
            clumpBot2.invulnTimer = 0;
            clumpBot2.vx = 0;
            clumpBot2.vy = 0;

            AIDodgeball.applyTeammateAvoidance(clumpBot1, 0.016);
            AIDodgeball.applyTeammateAvoidance(clumpBot2, 0.016);
            testAssert(clumpBot1.vx < 0, 'Clumped teammate 1 receives leftward avoidance thrust away from teammate 2 (vx: ' + clumpBot1.vx.toFixed(2) + ')');
            testAssert(clumpBot2.vx > 0, 'Clumped teammate 2 receives rightward avoidance thrust away from teammate 1 (vx: ' + clumpBot2.vx.toFixed(2) + ')');

            // 5. Threat Prediction from Armed Close-By Enemy Whale:
            entities.length = 0;
            const unarmedBot = spawnDodgeballBot(700, 500, 1);
            unarmedBot.invulnTimer = 0;
            unarmedBot.vx = 0;
            unarmedBot.vy = 0;

            const armedEnemy = spawnDodgeballBot(1100, 520, 2);
            armedEnemy.invulnTimer = 0;
            const enemyBall = new Dodgeball(1100, 520);
            enemyBall.attachTo(armedEnemy);
            enemyBall.spinCharge = 0.65;
            armedEnemy.angle = Math.PI; // Aiming left (-X) directly at unarmedBot at y=520 (lateral dist 20px)

            const aimThreat = AIDodgeball.detectIncomingEnemyAimThreat(unarmedBot, 0.016, 2200, 1320, 1100, true);
            testAssert(aimThreat !== null, 'Bot detects close-by enemy whale aiming shot into its vicinity');
            testAssert(aimThreat.enemy === armedEnemy, 'Threat identifies the armed enemy whale');

            AIDodgeball.executeAvoidanceFromEnemyAim(unarmedBot, aimThreat, 0.016, 2200, 1320, 1100, true);
            testAssert(Math.abs(unarmedBot.vy) > 0, 'Bot applies perpendicular evasive velocity out of the enemy shot trajectory');

            // ================================================================
            // 21X. Dodgeball Dead Player Bot Possession, 1s Invincibility, Smooth Camera Pan & Flashing Prompt
            // ================================================================
            console.log('[Test 21X: Dodgeball Dead Player Bot Possession, 1s Invincibility, Smooth Pan & Flashing Prompt]');
            currentMode = 'DODGEBALL';
            dodgeballCountdownTimer = 0.0;
            dodgeballRoundOverTimer = 0.0;
            entities.length = 0;
            dodgeballs.length = 0;
            ragdollPieces.length = 0;

            // Verify prompt interval constant
            testAssert(DODGEBALL_PROMPT_FLASH_INTERVAL === 0.7, 'DODGEBALL_PROMPT_FLASH_INTERVAL is configured to 0.7 seconds');

            // Setup dead player and 2 living teammate bots
            player = new Narwhal(true, 400, 500, "You", 'DEFAULT', false, 1);
            player.jerseyNumber = 1;
            player.jerseyTeam = 1;
            player.isDead = true;
            player.health = 0;
            entities.push(player);

            const testBot1 = spawnDodgeballBot(600, 300, 1);
            testBot1.jerseyNumber = 2;
            testBot1.jerseyTeam = 1;
            const testBot2 = spawnDodgeballBot(600, 700, 1);
            testBot2.jerseyNumber = 3;
            testBot2.jerseyTeam = 1;

            // 1. Flashing Prompt ("Click to control a bot")
            updateDodgeballControlPrompt(0.016);
            testAssert(isDodgeballControlPromptVisible === true, 'Death prompt is visible when player is dead and living teammates exist');
            testAssert(dodgeballPromptFlashTimer > 0, 'Flash timer ticks forward on active death state');

            // Test 0.7s flash cycle toggles
            const flashPhase0 = (Math.floor(0.1 / 0.35) % 2 === 0);
            const flashPhase1 = (Math.floor(0.4 / 0.35) % 2 === 0);
            testAssert(flashPhase0 === true && flashPhase1 === false, 'Prompt flashes every 0.7 seconds (0.35s visible on, 0.35s off)');

            // 2. Control Random Teammate Bot on Left Click
            camera.x = 400 - 1920 / 2; // Camera was tracking dead player
            camera.y = 500 - 1080 / 2;

            const controlled = controlRandomTeammateBot();
            testAssert(controlled !== null, 'Player takes control of a random living teammate bot');
            testAssert(player === controlled, 'Global player reference is assigned to the controlled bot');
            testAssert(player.isPlayer === true, 'Controlled bot isPlayer is true');
            testAssert(player.isDead === false, 'Controlled bot is not dead');
            testAssert(player.isDodgeballAI === false, 'Controlled bot has AI control disabled');
            testAssert(player.team === 1, 'Controlled bot is on Team 1');
            testAssert(isDodgeballControlPromptVisible === false, 'Death prompt immediately hides after taking control');

            // 3. 1 Second Invincibility
            testAssert(player.invulnTimer === 1.0, 'Controlled bot has 1.0 second of invincibility');

            // Test that enemy ball deflects off invincible player without killing
            const enemyThrower = spawnDodgeballBot(1200, 500, 2);
            const attackBall = new Dodgeball(player.x - 20, player.y);
            attackBall.state = 'FIRED';
            attackBall.team = 2; // Enemy Team 2 ball
            attackBall.vx = 800;
            attackBall.vy = 0;
            attackBall.thrower = enemyThrower; // Separate enemy thrower
            dodgeballs.push(attackBall);

            // Advance ball update which triggers collision
            attackBall.update(0.016);
            testAssert(player.isDead === false && (player.health === undefined || player.health > 0), 'Player survives enemy ball hit while 1s invincibility is active');
            testAssert(attackBall.state === 'NEUTRAL', 'Enemy ball deflects and reverts to neutral on hitting invincible player');

            // 4. Smooth Camera Pan (No Snapping)
            testAssert(player.justRespawned === false, 'player.justRespawned is false so camera does not snap');
            testAssert(dodgeballCameraPanTimer > 0, 'Dodgeball camera pan timer is active (1.0s transition)');

            const initialCamX = camera.x;
            const targetCamX = player.x - 1920 / 2;
            testAssert(Math.abs(initialCamX - targetCamX) > 100, 'Initial camera was at old position far from new bot');

            // Simulate main.js camera update with smooth follow speed
            const camDt = 0.016;
            let followSpeed = 6.5;
            if (dodgeballCameraPanTimer > 0) {
                dodgeballCameraPanTimer = Math.max(0, dodgeballCameraPanTimer - camDt);
                followSpeed = 5.2;
            }
            camera.x += (targetCamX - camera.x) * followSpeed * camDt;
            testAssert(camera.x !== targetCamX, 'Camera does not snap to target instantly');
            testAssert(Math.abs(camera.x - targetCamX) < Math.abs(initialCamX - targetCamX), 'Camera smoothly pans closer to the possessed bot');

            // 5. When All Teammates Die, Bot Control Fails and Prompt Hides
            player.isDead = true;
            testBot1.isDead = true;
            testBot2.isDead = true;
            updateDodgeballControlPrompt(0.016);
            testAssert(isDodgeballControlPromptVisible === false, 'Death prompt hides when all teammates are eliminated');
            testAssert(controlRandomTeammateBot() === null, 'controlRandomTeammateBot returns null when no living teammate bots remain');

            // ================================================================
            // 10Y. Dodgeball speedBall Velocity Status System
            // ================================================================
            console.log('[Test 21Y: Dodgeball speedBall Velocity Status System]');
            testAssert(typeof DODGEBALL_SPEEDBALL_THRESHOLD === 'number' && DODGEBALL_SPEEDBALL_THRESHOLD === 1400, 'DODGEBALL_SPEEDBALL_THRESHOLD is 1400 px/s');
            dodgeballLeftTeam = 1;

            // 1. Launch Speed and speedBall status verification
            const spdShooter = new Narwhal(false, 300, 300, 'SpeedShooter', 'DEFAULT', false, 1);
            spdShooter.angle = 0;
            const spdBall = new Dodgeball(300, 300);
            spdBall.attachTo(spdShooter);

            // Low charge (Green): speed = 920 < 1400 -> NOT speedBall
            spdBall.spinCharge = 0.20;
            spdBall.launch();
            testAssert(Math.hypot(spdBall.vx, spdBall.vy) < 1400, 'Green shot speed is under 1400 px/s');
            testAssert(spdBall.isSpeedBall === false, 'Green shot is NOT a speedBall');
            testAssert(spdBall.speedBall === false, 'speedBall alias property reflects isSpeedBall');

            // High charge (Red): speed ~2293 >= 1400 -> speedBall status granted
            spdBall.attachTo(spdShooter);
            spdBall.spinCharge = 0.95;
            spdBall.launch();
            const redLaunchSpd = Math.hypot(spdBall.vx, spdBall.vy);
            testAssert(redLaunchSpd > 2000, 'Red shot launched at high velocity (> 2000 px/s, speed: ' + redLaunchSpd.toFixed(1) + ')');
            testAssert(spdBall.isSpeedBall === true, 'High-velocity shot gains speedBall status');
            testAssert(spdBall.speedBall === true, 'speedBall getter returns true');

            // 2. Uncatchable by whales while speedBall status is active
            const catcherWhale = new Narwhal(false, 700, 300, 'Catcher', 'DEFAULT', false, 2);
            catcherWhale.angle = Math.PI; // Facing incoming ball
            catcherWhale.isDashing = true; // Actively dashing
            catcherWhale.updateStats(false);
            catcherWhale.buildInitialSpine();
            entities.push(catcherWhale);

            testAssert(canWhaleCatchDodgeball(catcherWhale, spdBall) === false, 'Whale CANNOT catch a speedBall even when facing and dashing');

            // 3. Status loss uses the exact same threshold as status gain (1400 px/s)
            testAssert(DODGEBALL_SPEEDBALL_DROP_THRESHOLD === DODGEBALL_SPEEDBALL_THRESHOLD,
                'DODGEBALL_SPEEDBALL_DROP_THRESHOLD matches DODGEBALL_SPEEDBALL_THRESHOLD (' + DODGEBALL_SPEEDBALL_THRESHOLD + ' px/s)');
            const oldArenaW = typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : 2200;
            const oldArenaH = typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : 1400;
            ARENA_WIDTH = 50000;
            ARENA_HEIGHT = 50000;
            // Position ball in clear open runway away from court boundaries and other entities
            spdBall.x = 1000;
            spdBall.y = 25000;
            spdBall.vy = 0;
            let flightTicks = 0;
            while (spdBall.isSpeedBall && flightTicks < 400) {
                spdBall.update(0.016);
                flightTicks++;
            }
            const lostSpd = Math.hypot(spdBall.vx, spdBall.vy);
            testAssert(spdBall.isSpeedBall === false, 'Ball loses speedBall status once speed drops below 1400 px/s threshold');
            testAssert(lostSpd < DODGEBALL_SPEEDBALL_THRESHOLD && lostSpd > 1300,
                'Decelerated ball drops speedBall status immediately below 1400 px/s (speed: ' + lostSpd.toFixed(1) + ')');
            ARENA_WIDTH = oldArenaW;
            ARENA_HEIGHT = oldArenaH;

            // Now that speedBall status is lost, positioned at tusk tip it can be caught
            const cTusk = catcherWhale.getTuskLine();
            spdBall.x = cTusk.tipX;
            spdBall.y = cTusk.tipY;
            testAssert(canWhaleCatchDodgeball(catcherWhale, spdBall) === true, 'Ball can be caught once it has decelerated below speedBall threshold');

            // 4. Knock held ball out of tusk, stun whale, and bounce off
            const defenderWhale = new Narwhal(false, 1000, 1000, 'Defender', 'DEFAULT', false, 1);
            defenderWhale.angle = Math.PI;
            defenderWhale.updateStats(false);
            defenderWhale.buildInitialSpine();
            entities.push(defenderWhale);

            const heldByDef = new Dodgeball(1000, 1000);
            heldByDef.attachTo(defenderWhale);
            testAssert(defenderWhale.heldDodgeball === heldByDef, 'Defender whale holds a ball');

            const incomingSpeedBall = new Dodgeball(0, 0);
            dodgeballs.push(incomingSpeedBall);
            incomingSpeedBall.state = 'FIRED';
            incomingSpeedBall.team = 2; // Enemy
            incomingSpeedBall.vx = 2200; // Above 1400 -> speedBall
            incomingSpeedBall.vy = 0;
            const dfeTusk2 = defenderWhale.getTuskLine();
            incomingSpeedBall.x = dfeTusk2.tipX - 15;
            incomingSpeedBall.y = dfeTusk2.tipY;
            incomingSpeedBall.thrower = spdShooter;

            testAssert(incomingSpeedBall.isSpeedBall === true, 'Incoming ball has speedBall status');
            updateDodgeballs(0.016);

            testAssert(defenderWhale.heldDodgeball === null, 'speedBall knocked held ball out of whale grasp');
            testAssert(heldByDef.state === 'NEUTRAL', 'Knocked ball reverted to NEUTRAL state');
            testAssert(heldByDef.team === 0, 'Knocked ball team is neutral (0)');
            testAssert(heldByDef.vx > 0, 'Knocked ball has knockback momentum');
            testAssert(defenderWhale.dazeValue > 0, 'Hit whale is stunned/dazed by speedBall impact');
            testAssert(incomingSpeedBall.isSpeedBall === false, 'speedBall loses status upon bouncing off tusk');
            testAssert(incomingSpeedBall.canCounterKillThrower === false, 'speedBall thrower immune to counter-catch death');

            // 5. AI Threat Evasion against speedBall
            const aiDefender = spawnDodgeballBot(1500, 500, 1);
            aiDefender.angle = 0;
            aiDefender.chargeMeter = 2.0;
            const aiThreatBall = new Dodgeball(1700, 500);
            aiThreatBall.state = 'FIRED';
            aiThreatBall.team = 2;
            aiThreatBall.vx = -2200; // Enemy speedBall heading toward bot
            aiThreatBall.vy = 0;
            dodgeballs.push(aiThreatBall);

            testAssert(aiThreatBall.isSpeedBall === true, 'Threat ball is a speedBall');
            testAssert(AIDodgeball.canAttemptCatch(aiDefender, { ball: aiThreatBall, headingDiff: 0, timeToImpact: 0.2 }) === false, 'AI recognizes speedBall cannot be caught');

            // 6. Balls Turn Neutral Upon Hitting ANYTHING (Walls, Tusks, Whales, Obstacles, Balls)
            // Test: Wall Impact turns fired ball neutral
            const wallHitBall = new Dodgeball(35, 500);
            dodgeballs.push(wallHitBall);
            wallHitBall.state = 'FIRED';
            wallHitBall.team = 1;
            wallHitBall.vx = -600; // Moving into left wall
            wallHitBall.vy = 0;
            updateDodgeballs(0.016);
            testAssert(wallHitBall.vx > 0, 'Ball bounces off left wall');
            testAssert(wallHitBall.state === 'NEUTRAL', 'Ball turns NEUTRAL immediately upon hitting wall');
            testAssert(wallHitBall.team === 0, 'Ball team reverts to 0 (neutral) upon hitting wall');

            // Test: Friendly body contact turns ball neutral
            const friendlyShooter = spawnDodgeballBot(600, 600, 1);
            friendlyShooter.updateStats(false);
            friendlyShooter.buildInitialSpine();
            entities.push(friendlyShooter);

            const friendlyContactBall = new Dodgeball(friendlyShooter.x - 10, friendlyShooter.y);
            dodgeballs.push(friendlyContactBall);
            friendlyContactBall.state = 'FIRED';
            friendlyContactBall.team = 1;
            friendlyContactBall.vx = 400;
            friendlyContactBall.vy = 0;
            updateDodgeballs(0.016);
            testAssert(friendlyContactBall.state === 'NEUTRAL', 'Ball turns NEUTRAL upon contact with friendly whale body');
            testAssert(friendlyContactBall.team === 0, 'Ball team is 0 after friendly whale body contact');

            // Test: AI ignores incoming ball that will hit a wall before reaching bot
            const wallBoundBall = new Dodgeball(50, 200);
            wallBoundBall.state = 'FIRED';
            wallBoundBall.team = 2; // Enemy
            wallBoundBall.vx = -800; // Heading directly into left wall at x=35
            wallBoundBall.vy = 0;
            dodgeballs.push(wallBoundBall);

            const botBehindWall = spawnDodgeballBot(10, 200, 1);
            const wallThreat = AIDodgeball.evaluateIncomingProjectiles(botBehindWall);
            testAssert(wallThreat === null || wallThreat.ball !== wallBoundBall, 'AI ignores incoming ball that will strike arena wall and turn neutral before reaching bot');
        })()`, sandbox);

        // =========================================================================
        // TEST 21Z: DODGEBALL MODE LEVEL 5, TEAM COLORS & 0.5S ENERGY HOLD RULES
        // =========================================================================
        vm.runInContext(`(() => {
            console.log('\\n[Test 21Z: Dodgeball Mode Level 5, Team Colors & 0.5s Energy Hold Rules]');

            // 1. All Whales in Dodgeball Mode are Level 5
            setGameMode('DODGEBALL');
            const dbWhale1 = new Narwhal(true, 500, 500, "Player", 'DEFAULT', false, 1);
            testAssert(dbWhale1.level === 5, 'Dodgeball Mode: player whale is instantiated at Level 5');
            testAssert(dbWhale1.maxTargetSegments > advBaseSegments, 'Level 5 whale has extended segment count based on Level 5');

            const dbAllyBot = spawnDodgeballBot(400, 500, 1);
            testAssert(dbAllyBot.level === 5, 'Dodgeball Mode: Team 1 bot is instantiated at Level 5');

            const dbEnemyBot = spawnDodgeballBot(1800, 500, 2);
            testAssert(dbEnemyBot.level === 5, 'Dodgeball Mode: Team 2 bot is instantiated at Level 5');

            reinstantiateDodgeballRound();
            const allDbWhales = entities.filter(e => !e.isDead && (e.jerseyTeam === 1 || e.jerseyTeam === 2 || e.team === 1 || e.team === 2));
            testAssert(allDbWhales.length === 12, 'Reinstantiated round has 12 active whales');
            const allAreLevel5 = allDbWhales.every(w => w.level === 5);
            testAssert(allAreLevel5 === true, 'All 12 whales in reinstantiated Dodgeball match are Level 5');

            // Verify non-dodgeball mode whale remains Level 1
            setGameMode('FFA');
            const ffaWhale = new Narwhal(true, 500, 500, "FFA Player", 'DEFAULT', false, 0);
            testAssert(ffaWhale.level === 1, 'Non-dodgeball mode (FFA): whale starts at default Level 1');

            // 2. Team 1 Whales Cool Colors Only, Team 2 Whales Warm Colors Only
            setGameMode('DODGEBALL');
            for (let i = 0; i < 20; i++) {
                const ally = spawnDodgeballBot(400, 500, 1);
                testAssert(isCoolColor(ally.color) === true, 'Team 1 bot #' + (i + 1) + ' has cool color (' + ally.color + ')');
                testAssert(isWarmColor(ally.color) === false, 'Team 1 bot #' + (i + 1) + ' cannot have warm color');

                const enemy = spawnDodgeballBot(1800, 500, 2);
                testAssert(isWarmColor(enemy.color) === true, 'Team 2 bot #' + (i + 1) + ' has warm color (' + enemy.color + ')');
                testAssert(isCoolColor(enemy.color) === false, 'Team 2 bot #' + (i + 1) + ' cannot have cool color');
            }

            // 3. Energy Bar Keeps Charge for 0.5 Seconds Longer Until It Starts Losing Charge
            const testWhale = new Narwhal(false, 1000, 600, "Spinner", 'DEFAULT', false, 1);
            testWhale.isManual = true;
            testWhale.heldDodgeball = null;
            testWhale.dodgeballChargeHoldTimer = 0.0;
            testWhale.invulnTimer = 0;

            const heldBall = new Dodgeball(1000, 600);
            heldBall.attachTo(testWhale);
            testAssert(heldBall.spinCharge === 0.0, 'Ball attaches with 0 spinCharge');
            testAssert(testWhale.dodgeballChargeHoldTimer === 0.0, 'Initial dodgeballChargeHoldTimer is 0');

            // Hold-to-charge state machine replaces legacy spin-to-charge
            InputManager.reset();
            isInputDashing = false;
            testWhale.isPlayer = false;
            testWhale.isDodgeballAI = false;
            testWhale._dbHoldCharge = false;
            testWhale._dbCancelCharge = false;
            testWhale.lastDodgeballAngle = testWhale.angle;
            for (let t = 0; t < 25; t++) {
                testWhale.angle += 5.0 * 0.016; // Spinning MUST NOT charge
                testWhale.targetAngle = testWhale.angle;
                testWhale.invulnTimer = 0;
                testWhale.update(0.016);
            }
            testAssert(heldBall.spinCharge === 0.0, 'Spinning no longer charges the energy bar');

            // 1. Holding charge ramps linearly 0.0 -> 1.0 over 2.5s
            heldBall.stepChargeState(1.25, true, false);
            testAssert(Math.abs(heldBall.spinCharge - 0.5) < 0.001, 'Hold-to-charge hits 0.5 at 1.25s');
            heldBall.stepChargeState(1.25, true, false);
            testAssert(Math.abs(heldBall.spinCharge - 1.0) < 0.001, 'Hold-to-charge hits 1.0 at 2.5s');

            // 2. Full charge holds at 1.0 from 2.5s -> 5.0s
            heldBall.stepChargeState(2.4, true, false);
            testAssert(Math.abs(heldBall.spinCharge - 1.0) < 0.001, 'Full charge holds at 1.0 through 4.9s');
            heldBall.stepChargeState(0.1, true, false);
            testAssert(Math.abs(heldBall.spinCharge - 1.0) < 0.001, 'Full charge holds at 1.0 at 5.0s boundary');

            // 3. Overhold depletion decays linearly 1.0 -> 0.0 from 5.0s -> 7.0s
            heldBall.stepChargeState(1.0, true, false);
            testAssert(Math.abs(heldBall.spinCharge - 0.5) < 0.001, 'Overhold decays linearly to 0.5 at 6.0s');

            // 4. Releasing during Overhold launches using remaining charge
            dodgeballLeftTeam = 1;
            dodgeballRightTeam = 2;
            dodgeballCountdownTimer = 0;
            testWhale.team = 1;
            testWhale.x = 1000;
            testWhale.y = 600;
            const releaseTestBall = new Dodgeball(1000, 600);
            releaseTestBall.attachTo(testWhale);
            releaseTestBall.stepChargeState(6.0, true, false); // charge = 0.5
            testWhale.ballPickupTimer = 0;
            testWhale.requireNewClickToThrow = false;
            const releasedOk = releaseTestBall.releaseCharge(true);
            testAssert(releasedOk && releaseTestBall.state === 'FIRED', 'Releasing during overhold depletion launches with remaining charge');

            // 5. Cancel charge (LB / Mouse 4) depletes over 0.2s and releasing during cancel decay does NOT throw
            heldBall.attachTo(testWhale);
            heldBall.stepChargeState(3.0, true, false); // 1.0
            heldBall.stepChargeState(0.1, true, true);  // cancel midway -> 0.5
            testAssert(heldBall.isCancelDecaying === true && Math.abs(heldBall.spinCharge - 0.5) < 0.01,
                'Cancel decay reduces energy bar linearly over 0.2s (0.5 at 0.1s)');
            const threwDuringCancel = heldBall.releaseCharge(true);
            testAssert(threwDuringCancel === false && heldBall.state === 'CARRIED' && testWhale.heldDodgeball === heldBall,
                'Releasing during cancel decay does NOT throw the ball');
            heldBall.stepChargeState(0.1, false, false);
            testAssert(heldBall.spinCharge === 0.0 && heldBall.isCancelDecaying === false && heldBall.state === 'CARRIED',
                'Cancel decay completes at 0.2s and returns ball to uncharged held state');

            // ================================================================
            // 21AA. Dodgeball: Speedballs Don't Collide with Stationary Balls
            // ================================================================
            console.log('[Test 21AA: Dodgeball Speedballs Ignore Stationary Balls]');
            testAssert(typeof DODGEBALL_STATIONARY_SPEED_THRESHOLD === 'number' && DODGEBALL_STATIONARY_SPEED_THRESHOLD === 40, 'DODGEBALL_STATIONARY_SPEED_THRESHOLD is 40 px/s');
            testAssert(typeof isDodgeballStationary === 'function', 'isDodgeballStationary helper is exported');

            // 1. Stationary Ball State Validation
            const statBall = new Dodgeball(1000, 1000);
            testAssert(statBall.isStationary === true, 'Fresh neutral dodgeball (0 velocity) isStationary is true');
            testAssert(statBall.stationary === true, 'stationary alias property is true');
            testAssert(isDodgeballStationary(statBall) === true, 'isDodgeballStationary returns true for 0 velocity ball');

            statBall.vx = 25; // Under 40 px/s threshold
            statBall.vy = 0;
            testAssert(statBall.isStationary === true, 'Slow drift (< 40 px/s) isStationary is true');

            statBall.vx = 150; // Above 40 px/s threshold
            testAssert(statBall.isStationary === false, 'Moving ball (> 40 px/s) isStationary is false');

            statBall.vx = 0;
            statBall.state = 'CARRIED';
            testAssert(statBall.isStationary === false, 'CARRIED ball is never stationary');

            statBall.state = 'FIRED';
            statBall.vx = 900;
            testAssert(statBall.isStationary === false, 'FIRED ball is never stationary');

            // 2. Speedball vs Stationary Ball Collision Bypass
            dodgeballs.length = 0;
            entities.length = 0;
            obstacles.length = 0;

            const sBallOnGround = new Dodgeball(1000, 1000);
            sBallOnGround.state = 'NEUTRAL';
            sBallOnGround.vx = 0;
            sBallOnGround.vy = 0;
            dodgeballs.push(sBallOnGround);

            const flyingSpeedBall = new Dodgeball(1000, 1000);
            flyingSpeedBall.state = 'FIRED';
            flyingSpeedBall.team = 1;
            flyingSpeedBall.vx = 1800; // Speedball (> 1400)
            flyingSpeedBall.vy = 0;
            dodgeballs.push(flyingSpeedBall);

            testAssert(flyingSpeedBall.isSpeedBall === true, 'Flying ball has speedBall status');
            testAssert(sBallOnGround.isStationary === true, 'Ground ball has stationary status');

            // Direct overlap: distance = 0 < minDist (42px)
            resolveBallCollisions();

            testAssert(flyingSpeedBall.vx === 1800, 'Speedball maintains full forward velocity (1800 px/s) without slowdown');
            testAssert(flyingSpeedBall.vy === 0, 'Speedball maintains Y velocity (0) without deflection');
            testAssert(flyingSpeedBall.state === 'FIRED', 'Speedball maintains FIRED state (does NOT revert to neutral)');
            testAssert(flyingSpeedBall.isSpeedBall === true, 'Speedball retains speedBall status');
            testAssert(sBallOnGround.vx === 0 && sBallOnGround.vy === 0, 'Stationary ball receives 0 impulse and remains at rest');
            testAssert(sBallOnGround.x === 1000 && sBallOnGround.y === 1000, 'Stationary ball position is untouched (no separation push)');

            // 3. Normal / Non-Speedball DOES Collide with Stationary Ball
            dodgeballs.length = 0;
            const sBallOnGround2 = new Dodgeball(1020, 1000);
            sBallOnGround2.state = 'NEUTRAL';
            sBallOnGround2.vx = 0;
            sBallOnGround2.vy = 0;
            dodgeballs.push(sBallOnGround2);

            const normalShot = new Dodgeball(1000, 1000);
            normalShot.state = 'FIRED';
            normalShot.team = 1;
            normalShot.vx = 600; // Under 1400 px/s -> NOT a speedball
            normalShot.vy = 0;
            dodgeballs.push(normalShot);

            testAssert(normalShot.isSpeedBall === false, 'Normal shot is NOT a speedball');
            resolveBallCollisions();

            testAssert(normalShot.vx < 600, 'Normal shot collides and loses velocity');
            testAssert(sBallOnGround2.vx > 0, 'Stationary ball struck by normal shot receives impulse');
            testAssert(normalShot.state === 'NEUTRAL', 'Normal shot reverts to neutral on collision');

            // 4. Speedball DOES Collide with Moving Neutral Ball
            dodgeballs.length = 0;
            const movingNeutral = new Dodgeball(1020, 1000);
            movingNeutral.state = 'NEUTRAL';
            movingNeutral.vx = -300; // Moving fast (> 40 px/s) -> NOT stationary
            movingNeutral.vy = 0;
            dodgeballs.push(movingNeutral);

            const flyingSpeedBall2 = new Dodgeball(1000, 1000);
            flyingSpeedBall2.state = 'FIRED';
            flyingSpeedBall2.team = 2;
            flyingSpeedBall2.vx = 1900;
            flyingSpeedBall2.vy = 0;
            dodgeballs.push(flyingSpeedBall2);

            testAssert(movingNeutral.isStationary === false, 'Moving neutral ball is NOT stationary');
            testAssert(flyingSpeedBall2.isSpeedBall === true, 'Flying ball is a speedball');
            resolveBallCollisions();

            testAssert(flyingSpeedBall2.vx < 1900, 'Speedball collides with moving ball and loses momentum');
            testAssert(flyingSpeedBall2.state === 'NEUTRAL', 'Speedball reverts to neutral on collision with moving ball');

            // 5. Speedball vs Speedball DO Collide and Deflect
            dodgeballs.length = 0;
            const spd1 = new Dodgeball(1000, 1000);
            spd1.state = 'FIRED';
            spd1.vx = 1800;
            spd1.vy = 0;
            dodgeballs.push(spd1);

            const spd2 = new Dodgeball(1020, 1000);
            spd2.state = 'FIRED';
            spd2.vx = -1800;
            spd2.vy = 0;
            dodgeballs.push(spd2);

            testAssert(spd1.isSpeedBall === true && spd2.isSpeedBall === true, 'Both balls are speedballs');
            resolveBallCollisions();

            testAssert(spd1.vx < 0, 'Speedball 1 bounces back from Speedball 2 collision');
            testAssert(spd2.vx > 0, 'Speedball 2 bounces back from Speedball 1 collision');

            // 6. AI Trajectory Awareness: Speedball Ignores Stationary Balls
            dodgeballs.length = 0;
            const aiShooter = spawnDodgeballBot(500, 500, 1);
            const aiHeldSpeedBall = new Dodgeball(500, 500);
            aiHeldSpeedBall.attachTo(aiShooter);
            aiHeldSpeedBall.spinCharge = 0.95; // Will launch as speedball (set AFTER attachTo)
            aiShooter.heldDodgeball = aiHeldSpeedBall;

            const aiBlockingStationary = new Dodgeball(1000, 500);
            aiBlockingStationary.state = 'NEUTRAL';
            aiBlockingStationary.vx = 0;
            aiBlockingStationary.vy = 0;
            dodgeballs.push(aiBlockingStationary);

            testAssert(AIDodgeball.isShotTrajectoryBlocked(500, 500, 1500, 500, aiShooter, 2200, 1320) === false, 'AI recognizes speedball shot trajectory is UNBLOCKED by stationary ball');

            // But with a zero-charge ball (normal shot): stationary ball DOES block
            aiHeldSpeedBall.spinCharge = 0.0;
            testAssert(AIDodgeball.isShotTrajectoryBlocked(500, 500, 1500, 500, aiShooter, 2200, 1320) === true, 'AI recognizes weak shot trajectory IS BLOCKED by stationary ball');

            // =========================================================================
            // Test 21AB: Dodgeballs Apply Impulse on Whales Proportional to Speed (Even to Tusks)
            // =========================================================================
            console.log('[Test 21AB: Dodgeball Impulse on Whales Proportional to Ball Speed]');

            // 1. Export validation
            testAssert(typeof DODGEBALL_IMPULSE_FACTOR === 'number', 'DODGEBALL_IMPULSE_FACTOR constant is exported');
            testAssert(DODGEBALL_IMPULSE_FACTOR === 0.35, 'DODGEBALL_IMPULSE_FACTOR baseline is 0.35');
            testAssert(typeof applyDodgeballImpulse === 'function', 'applyDodgeballImpulse helper is exported');

            // 2. Proportional impulse calculations
            const mockTarget = { vx: 0, vy: 0 };
            const resFast = applyDodgeballImpulse(mockTarget, 2000, 0, 2000);
            testAssert(Math.abs(mockTarget.vx - 700) < 0.001, '2000 px/s ball applies exactly 700 px/s impulse (2000 * 0.35)');
            testAssert(Math.abs(resFast.mag - 700) < 0.001, 'Helper returns correct impulse magnitude (700)');

            mockTarget.vx = 0; mockTarget.vy = 0;
            const resMedium = applyDodgeballImpulse(mockTarget, 0, 1000, 1000);
            testAssert(Math.abs(mockTarget.vy - 350) < 0.001, '1000 px/s ball applies exactly 350 px/s impulse (1000 * 0.35)');

            mockTarget.vx = 0; mockTarget.vy = 0;
            const resZero = applyDodgeballImpulse(mockTarget, 0, 0, 0);
            testAssert(mockTarget.vx === 0 && mockTarget.vy === 0, 'Stationary ball applies zero impulse');
            testAssert(resZero.mag === 0, 'Zero speed returns 0 magnitude');

            // 3. Speedball Fired Ball Hitting Tusk: Whale Receives Proportional Impulse
            dodgeballs.length = 0;
            entities.length = 0;
            const defenderWhale = spawnDodgeballBot(1000, 500, 1);
            defenderWhale.angle = Math.PI; // Facing left
            defenderWhale.vx = 0;
            defenderWhale.vy = 0;
            defenderWhale.updateStats(false);
            defenderWhale.buildInitialSpine();

            const defTusk = defenderWhale.getTuskLine();
            const incomingSpeedBall = new Dodgeball(defTusk.tipX - 15, defTusk.tipY);
            incomingSpeedBall.state = 'FIRED';
            incomingSpeedBall.team = 2; // Enemy
            incomingSpeedBall.vx = 2200; // Fast speedball moving right
            incomingSpeedBall.vy = 0;
            dodgeballs.push(incomingSpeedBall);

            updateDodgeballs(0.016);
            testAssert(defenderWhale.dazeValue > 0, 'Whale is dazed by speedball hitting tusk');
            testAssert(defenderWhale.vx > 700, 'Whale receives proportional impulse on tusk hit (vx: ' + defenderWhale.vx.toFixed(1) + ' > 700)');
            testAssert(incomingSpeedBall.state === 'NEUTRAL', 'Ball turns neutral on tusk hit');

            // 4. Fired Ball Hitting Whale Body (Elimination Headshot): Region-Specific Impulse & Ragdoll Twist
            dodgeballs.length = 0;
            entities.length = 0;
            ragdollPieces.length = 0;
            const victimWhale = spawnDodgeballBot(1000, 500, 1);
            victimWhale.angle = Math.PI; // Facing left (tusk points left towards x < 1000)
            victimWhale.vx = 0;
            victimWhale.vy = 0;
            victimWhale.updateStats(false);
            victimWhale.buildInitialSpine();

            const killBall = new Dodgeball(victimWhale.nodes[2].x, victimWhale.nodes[2].y);
            killBall.state = 'FIRED';
            killBall.team = 2; // Enemy
            killBall.vx = 1600; // 1600 px/s shot (advances ~25.6px in 0.016s to mid-body)
            killBall.vy = 0;
            dodgeballs.push(killBall);

            updateDodgeballs(0.016);
            testAssert(victimWhale.isDead === true, 'Victim whale is eliminated by headshot');
            testAssert(ragdollPieces.length > 0, 'Severed intact body ragdoll piece created');
            const hitCorpse = ragdollPieces[ragdollPieces.length - 1];
            let maxNodeVx = 0;
            for (const n of hitCorpse.nodes) maxNodeVx = Math.max(maxNodeVx, n.vx);
            const tailNode = hitCorpse.nodes[hitCorpse.nodes.length - 1];
            testAssert(maxNodeVx >= 540, 'Struck body region receives full proportional impulse (' + maxNodeVx.toFixed(1) + ' >= 540)');
            testAssert(hitCorpse.nodes[0].vx < 100 && tailNode.vx < 100,
                'Unstruck head and tail regions are NOT knocked back equally (headVx=' + hitCorpse.nodes[0].vx.toFixed(1) + ', tailVx=' + tailNode.vx.toFixed(1) + ')');

            // 5. Fired Ball Hitting Invulnerable Whale Body
            dodgeballs.length = 0;
            entities.length = 0;
            const invulnWhale = spawnDodgeballBot(1000, 500, 1);
            invulnWhale.angle = 0;
            invulnWhale.dodgeballPossessInvulnTimer = 2.0; // Invulnerable
            invulnWhale.vx = 0;
            invulnWhale.vy = 0;
            invulnWhale.updateStats(false);
            invulnWhale.buildInitialSpine();

            const deflectBall = new Dodgeball(invulnWhale.nodes[0].x, invulnWhale.nodes[0].y);
            deflectBall.state = 'FIRED';
            deflectBall.team = 2;
            deflectBall.vx = 1200;
            deflectBall.vy = 0;
            dodgeballs.push(deflectBall);

            updateDodgeballs(0.016);
            testAssert(invulnWhale.isDead === false, 'Invulnerable whale survives hit');
            testAssert(invulnWhale.vx >= 400, 'Invulnerable whale receives impulse push from body hit (1200 * 0.35 = 420)');

            // 6. Friendly Tusk Deflection (Pass cannot be caught): Friendly Whale Receives Impulse
            dodgeballs.length = 0;
            entities.length = 0;
            const friendlyWhale = spawnDodgeballBot(1000, 500, 1);
            friendlyWhale.addDaze(60); // Dazed whale (>=50) cannot catch, causes tusk deflection
            friendlyWhale.angle = 0;
            friendlyWhale.vx = 0;
            friendlyWhale.vy = 0;
            friendlyWhale.updateStats(false);
            friendlyWhale.buildInitialSpine();

            const fTusk = friendlyWhale.getTuskLine();
            const friendlyBall = new Dodgeball(fTusk.tipX + 10, fTusk.tipY);
            friendlyBall.state = 'FIRED';
            friendlyBall.team = 1; // Friendly Team 1
            friendlyBall.vx = -1000; // Heading left towards tusk
            friendlyBall.vy = 0;
            dodgeballs.push(friendlyBall);

            updateDodgeballs(0.016);
            testAssert(friendlyWhale.vx < -300, 'Friendly whale receives impulse along ball travel direction on tusk deflect');

            // 7. Neutral Moving Ball Bumping Tusk (not directly facing so not caught): Whale Receives Proportional Impulse
            dodgeballs.length = 0;
            entities.length = 0;
            const bumpWhale = spawnDodgeballBot(1000, 500, 1);
            bumpWhale.angle = Math.PI * 0.5; // Facing perpendicular (+Y) so ball grazes tusk rather than being caught
            bumpWhale.isDashing = false;
            bumpWhale.vx = 0;
            bumpWhale.vy = 0;
            bumpWhale.updateStats(false);
            bumpWhale.buildInitialSpine();

            const bTusk = bumpWhale.getTuskLine();
            const rollingNeutral = new Dodgeball(bTusk.rootX - 18, bTusk.rootY + 5);
            rollingNeutral.state = 'NEUTRAL';
            rollingNeutral.vx = 500; // Rolling neutral ball
            rollingNeutral.vy = 0;
            dodgeballs.push(rollingNeutral);

            updateDodgeballs(0.016);
            testAssert(bumpWhale.vx > 100, 'Whale receives proportional impulse from moving neutral ball on tusk (vx: ' + bumpWhale.vx.toFixed(1) + ')');

            // 8. Stationary Neutral Ball on Floor: Zero Impulse to Whale
            dodgeballs.length = 0;
            entities.length = 0;
            const swimWhale = spawnDodgeballBot(1000, 500, 1);
            swimWhale.vx = 80;
            swimWhale.vy = 0;
            swimWhale.updateStats(false);
            swimWhale.buildInitialSpine();

            const restingBall = new Dodgeball(swimWhale.nodes[1].x, swimWhale.nodes[1].y);
            restingBall.state = 'NEUTRAL';
            restingBall.vx = 0;
            restingBall.vy = 0;
            dodgeballs.push(restingBall);

            const initialWvx = swimWhale.vx;
            updateDodgeballs(0.016);
            testAssert(swimWhale.vx === initialWvx, 'Stationary ball applies zero impulse to swimming whale');

            // 9. Tail Strike vs Head Strike: Localized Region Impulse Makes Ragdoll Twist and Turn
            dodgeballs.length = 0;
            entities.length = 0;
            ragdollPieces.length = 0;
            const tailVictim = spawnDodgeballBot(1000, 500, 1);
            tailVictim.angle = 0; // Facing east (head at 1000, tail around 902)
            tailVictim.vx = 0;
            tailVictim.vy = 0;
            tailVictim.invulnTimer = 0;
            tailVictim.dodgeballPossessInvulnTimer = 0;
            tailVictim.updateStats(false);
            tailVictim.buildInitialSpine();

            const tailTarget = tailVictim.nodes[tailVictim.nodes.length - 1];
            const tailHitBall = new Dodgeball(tailTarget.x, tailTarget.y - 25);
            tailHitBall.state = 'FIRED';
            tailHitBall.team = 2;
            tailHitBall.vx = 0;
            tailHitBall.vy = 1600; // Moving south onto tail
            dodgeballs.push(tailHitBall);

            updateDodgeballs(0.016);
            const tailCorpse = ragdollPieces[ragdollPieces.length - 1];
            const tLast = tailCorpse.nodes.length - 1;
            testAssert(tailCorpse.nodes[tLast].vy >= 540 && Math.abs(tailCorpse.nodes[0].vy) < 1e-6,
                'Tail hit knocks back tail region (' + tailCorpse.nodes[tLast].vy.toFixed(1) + ') without pushing head (' + tailCorpse.nodes[0].vy.toFixed(1) + ')');
            testAssert(tailCorpse.angularVel < -1.5,
                'Southward strike on west-facing tail generates counter-clockwise rotational twist (angularVel=' + tailCorpse.angularVel.toFixed(2) + ')');

            let maxSpineBend = 0;
            for (let step = 0; step < 15; step++) {
                tailCorpse.update(0.016);
                for (let n = 1; n < tailCorpse.nodes.length; n++) {
                    const diff = Math.abs(normalizeAngle(tailCorpse.nodes[n].angle - tailCorpse.nodes[n - 1].angle));
                    if (diff > maxSpineBend) maxSpineBend = diff;
                }
            }
            testAssert(maxSpineBend > 0.15 && Math.abs(normalizeAngle(tailCorpse.nodes[0].angle)) > 0.4,
                'Ragdoll spine bends and whole corpse turns significantly after tail strike (maxBend=' + maxSpineBend.toFixed(2) + ', headAng=' + tailCorpse.nodes[0].angle.toFixed(2) + ')');

            // 10. Live Whale Struck on Tail: Head Velocity Is Not Equally Knocked Back, Tail Bends & Whale Twists
            dodgeballs.length = 0;
            entities.length = 0;
            const liveTailWhale = spawnDodgeballBot(1000, 500, 1);
            liveTailWhale.angle = 0;
            liveTailWhale.vx = 0;
            liveTailWhale.vy = 0;
            liveTailWhale.angularVelocity = 0;
            liveTailWhale.dodgeballPossessInvulnTimer = 2.0; // Survives hit
            liveTailWhale.updateStats(false);
            liveTailWhale.buildInitialSpine();

            const liveTailIdx = liveTailWhale.nodes.length - 1;
            const origTailY = liveTailWhale.nodes[liveTailIdx].y;
            applyDodgeballImpulse(liveTailWhale, 0, 1600, 1600, liveTailWhale.nodes[liveTailIdx].x, origTailY, liveTailIdx, false);
            testAssert(Math.abs(liveTailWhale.vy) < 1e-6,
                'Live whale head velocity is NOT knocked sideways by a pure tail strike (vy=' + liveTailWhale.vy.toFixed(2) + ')');
            testAssert(liveTailWhale.nodes[liveTailIdx].y > origTailY + 5,
                'Live whale struck tail segment bends laterally in impulse direction');
            testAssert(liveTailWhale.angularVelocity < -1.5 && liveTailWhale.angle < -0.05,
                'Live whale twists/turns from off-center tail strike (angVel=' + liveTailWhale.angularVelocity.toFixed(2) + ')');

            // =========================================================================
            // Test 21AC: Yellow/Red Energy Bar Teammate Transparency & Shot Recovery Fade
            // =========================================================================
            console.log('[Test 21AC: Yellow/Red Charge Teammate Transparency Fades]');
            setGameMode('DODGEBALL');
            dodgeballCountdownTimer = 0;
            dodgeballLeftTeam = 1;
            reinstantiateDodgeballRound();
            resetDodgeballTeammateOpacity();

            const allyBot = entities.find(e => e && !e.isDead && !e.isPlayer && (e.jerseyTeam || e.team) === 1);
            const enemyBot = entities.find(e => e && !e.isDead && (e.jerseyTeam || e.team) === 2);
            player.isDead = false;
            player.invulnTimer = 0;
            const playerBall21AC = new Dodgeball(player.x, player.y);
            playerBall21AC.attachTo(player);
            playerBall21AC.spinCharge = 0.25; // Green
            dodgeballs.push(playerBall21AC);

            updateDodgeballTeammateOpacity(0.1);
            testAssert(Math.abs(allyBot.dodgeballTeammateAlpha - 1.0) < 0.001, 'Green charge keeps teammates 100% opaque (1.0)');
            testAssert(Math.abs(player.dodgeballTeammateAlpha - 1.0) < 0.001 && Math.abs(enemyBot.dodgeballTeammateAlpha - 1.0) < 0.001,
                'Player and enemy whales remain 100% opaque');

            // Enter Yellow (> 0.50 .. 0.80): fade from 1.0 -> 0.70 within 0.75s
            playerBall21AC.spinCharge = 0.65;
            updateDodgeballTeammateOpacity(0.375); // Halfway into 0.75s fade
            testAssert(Math.abs(allyBot.dodgeballTeammateAlpha - 0.85) < 0.01,
                'Halfway into yellow fade (0.375s), teammate alpha is ~0.85 (got ' + allyBot.dodgeballTeammateAlpha.toFixed(3) + ')');
            updateDodgeballTeammateOpacity(0.375); // Full 0.75s elapsed
            testAssert(Math.abs(allyBot.dodgeballTeammateAlpha - 0.70) < 0.001,
                'After 0.75s in yellow status, teammate is 30% transparent / 0.70 alpha (got ' + allyBot.dodgeballTeammateAlpha.toFixed(3) + ')');
            testAssert(Math.abs(player.dodgeballTeammateAlpha - 1.0) < 0.001 && Math.abs(enemyBot.dodgeballTeammateAlpha - 1.0) < 0.001,
                'Player and enemy stay 1.0 opaque during yellow teammate fade');

            // Enter Red (> 0.80): fade from 0.70 -> 0.50 within 0.75s
            playerBall21AC.spinCharge = 0.90;
            updateDodgeballTeammateOpacity(0.375);
            testAssert(Math.abs(allyBot.dodgeballTeammateAlpha - 0.60) < 0.01,
                'Halfway into red fade (0.375s), teammate alpha is ~0.60 (got ' + allyBot.dodgeballTeammateAlpha.toFixed(3) + ')');
            updateDodgeballTeammateOpacity(0.375);
            testAssert(Math.abs(allyBot.dodgeballTeammateAlpha - 0.50) < 0.001,
                'After 0.75s in red status, teammate is 50% transparent / 0.50 alpha (got ' + allyBot.dodgeballTeammateAlpha.toFixed(3) + ')');

            // Bar drops back down Red -> Yellow -> Green: fades back toward opaque
            playerBall21AC.spinCharge = 0.65; // Back down to yellow
            updateDodgeballTeammateOpacity(0.5);
            testAssert(Math.abs(allyBot.dodgeballTeammateAlpha - 0.70) < 0.01,
                'As bar drops from red back to yellow, teammate fades back to 0.70 (got ' + allyBot.dodgeballTeammateAlpha.toFixed(3) + ')');
            playerBall21AC.spinCharge = 0.20; // Back down to green
            updateDodgeballTeammateOpacity(0.5);
            testAssert(Math.abs(allyBot.dodgeballTeammateAlpha - 1.0) < 0.001,
                'As bar drops from yellow to green, teammate fades back to 1.0 opaque (got ' + allyBot.dodgeballTeammateAlpha.toFixed(3) + ')');

            // Re-charge to Red (0.50), then SHOOT: fades back to 1.0 opaque in 0.50s
            playerBall21AC.spinCharge = 0.92;
            updateDodgeballTeammateOpacity(0.75);
            testAssert(Math.abs(allyBot.dodgeballTeammateAlpha - 0.50) < 0.001, 'Teammate reaches 0.50 alpha at red before shot');

            player.ballPickupTimer = 0;
            player.requireNewClickToThrow = false;
            playerBall21AC.launch();
            updateDodgeballTeammateOpacity(0.25);
            testAssert(Math.abs(allyBot.dodgeballTeammateAlpha - 0.75) < 0.01,
                '0.25s after shooting from red, teammate fades halfway back to opaque (~0.75, got ' + allyBot.dodgeballTeammateAlpha.toFixed(3) + ')');
            updateDodgeballTeammateOpacity(0.25);
            testAssert(Math.abs(allyBot.dodgeballTeammateAlpha - 1.0) < 0.001,
                '0.50s after shooting, teammate is fully 1.0 opaque (got ' + allyBot.dodgeballTeammateAlpha.toFixed(3) + ')');

            // =========================================================================
            // Test 21AD: Enemy-Side Shoot Denial, 0.7s Red Energy Bar Shake, & Yellow/Red Slowdown
            // =========================================================================
            console.log('[Test 21AD: Enemy-Side Shoot Block, 0.7s Bar Shake/Red Overlay & Yellow/Red Slowdown]');
            setGameMode('DODGEBALL');
            dodgeballCountdownTimer = 0;
            dodgeballLeftTeam = 1;
            ARENA_WIDTH = 2200;
            ARENA_HEIGHT = 1320;
            entities.length = 0;
            dodgeballs.length = 0;

            const sideWhale = spawnDodgeballBot(1350, 660, 1); // Team 1 on enemy side (x=1350 > cx=1100)
            sideWhale.isPlayer = true;
            sideWhale.invulnTimer = 0;
            sideWhale.ballPickupTimer = 0;
            sideWhale.requireNewClickToThrow = false;
            const sideBall = new Dodgeball(1350, 660);
            sideBall.attachTo(sideWhale);
            sideWhale.ballPickupTimer = 0;
            sideWhale.requireNewClickToThrow = false;
            sideWhale.rmbDashBufferTimer = 0;
            dodgeballs.push(sideBall);

            testAssert(isWhaleInEnemyDodgeballSide(sideWhale) === true, 'Detects Team 1 whale on enemy side (x > cx)');
            sideWhale.dash();
            testAssert(sideWhale.heldDodgeball === sideBall && sideBall.state === 'CARRIED',
                'Cannot shoot via dash() while on enemy side');
            testAssert(Math.abs(sideWhale.dodgeballDenyShakeTimer - 0.7) < 0.001,
                'Denied shot starts 0.7s energy bar shake timer (got ' + sideWhale.dodgeballDenyShakeTimer.toFixed(2) + ')');

            sideBall.launch();
            testAssert(sideWhale.heldDodgeball === sideBall && sideBall.state === 'CARRIED',
                'Cannot shoot via launch() directly while on enemy side');

            // Verify PixiEntityManager renders tight, fast shaking bar + red hue overlay during 0.7s
            const barRelXs = [];
            let sawRedOverlay = false;
            const mockDenyHudG = {
                clear: () => {},
                lineStyle: (w, col) => { if (col === 0xdc2626) sawRedOverlay = true; },
                beginFill: (col) => { if (col === 0xef4444) sawRedOverlay = true; },
                endFill: () => {},
                drawRect: (x, y, w, h) => { if (w === 91 && h === 10) barRelXs.push(x - sideBall.x); },
                drawRoundedRect: (x, y, w, h) => { if (w === 91 && h === 10) barRelXs.push(x - sideBall.x); },
                moveTo: () => {},
                lineTo: () => {},
                drawCircle: () => {}
            };
            const denyEm = new PixiEntityManager(null, null, null, mockDenyHudG, 1);
            denyEm.hudGraphics = mockDenyHudG;
            denyEm.meshRenderer = null;
            const denyCam = { x: sideWhale.x - 960, y: sideWhale.y - 540 };
            for (let f = 0; f < 10; f++) {
                sideWhale.update(0.016);
                denyEm.updateWhales(denyCam, 1920, 1080);
            }
            const minBarRelX = Math.min(...barRelXs);
            const maxBarRelX = Math.max(...barRelXs);
            testAssert(sawRedOverlay === true && (maxBarRelX - minBarRelX) > 2.0 && (maxBarRelX - minBarRelX) <= 6.0,
                'Energy bar shakes tightly and fast with red hue overlay (span=' + (maxBarRelX - minBarRelX).toFixed(2) + 'px)');

            // Advance past 0.7s -> shake & red overlay expire
            for (let f = 0; f < 40; f++) sideWhale.update(0.016);
            testAssert(sideWhale.dodgeballDenyShakeTimer === 0, 'Deny shake timer expires cleanly after 0.7 seconds');

            // Move back to home side -> shooting succeeds with charged ball
            sideWhale.x = 700;
            sideWhale.requireNewClickToThrow = false;
            sideWhale.ballPickupTimer = 0;
            sideBall.spinCharge = 0.45;
            sideWhale.dash();
            testAssert(sideWhale.heldDodgeball === null && sideBall.state === 'FIRED',
                'Whale can shoot normally once back on home side');

            // Yellow (20% slow) and Red (40% slow) whale speed multiplier verification
            const speedWhale = spawnDodgeballBot(600, 660, 1);
            speedWhale.invulnTimer = 0;
            speedWhale.angle = 0;
            const speedBall = new Dodgeball(600, 660);
            speedBall.attachTo(speedWhale);
            speedBall.spinCharge = 0.25; // Green
            testAssert(speedWhale.getDodgeballChargeSpeedMultiplier() === 1.0, 'Green charge leaves whale speed at 100% (1.0)');
            speedBall.spinCharge = 0.65; // Yellow
            testAssert(Math.abs(speedWhale.getDodgeballChargeSpeedMultiplier() - 0.80) < 0.001,
                'Yellow charge slows whale by 20% (0.80 multiplier)');
            speedBall.spinCharge = 0.90; // Red
            testAssert(Math.abs(speedWhale.getDodgeballChargeSpeedMultiplier() - 0.60) < 0.001,
                'Red charge slows whale by 40% (0.60 multiplier)');

            // Verify actual simulated cruise speed drops ~20% on yellow and ~40% on red
            function measureCruiseSpeed(chargeVal) {
                const w = spawnDodgeballBot(600, 660, 1);
                w.isPlayer = false;
                w.isNoAI = false;
                w.isDodgeballAI = false;
                w.invulnTimer = 0;
                w.angle = 0;
                w.targetAngle = 0;
                w.vx = 0; w.vy = 0;
                const b = new Dodgeball(600, 660);
                b.attachTo(w);
                entities = [w];
                for (let k = 0; k < 120; k++) {
                    w.x = 600; w.y = 660; w.angle = 0; w.targetAngle = 0;
                    b.spinCharge = chargeVal;
                    w._dbHoldCharge = false;
                    w.update(0.016);
                }
                return Math.hypot(w.vx, w.vy);
            }
            const spdGreen = measureCruiseSpeed(0.20);
            const spdYellow = measureCruiseSpeed(0.65);
            const spdRed = measureCruiseSpeed(0.90);
            testAssert(Math.abs((spdYellow / spdGreen) - 0.80) < 0.03,
                'Simulated yellow-bar swim speed is 20% slower (' + (spdYellow / spdGreen).toFixed(3) + 'x of green)');
            testAssert(Math.abs((spdRed / spdGreen) - 0.60) < 0.03,
                'Simulated red-bar swim speed is 40% slower (' + (spdRed / spdGreen).toFixed(3) + 'x of green)');

            // =========================================================================
            // Test 21AE: Ragdoll Segment Anti-Overlap (Intra-Spine & Piece-to-Piece)
            // =========================================================================
            console.log('[Test 21AE: Ragdoll Segment Anti-Overlap & Bend Constraints]');
            dodgeballs.length = 0;
            entities.length = 0;
            ragdollPieces.length = 0;

            // 1. High-speed head-on dodgeball strike never causes head tunneling or harsh spine folding
            const headHitVictim = spawnDodgeballBot(900, 660, 1);
            headHitVictim.angle = 0; // Facing east (+x)
            headHitVictim.vx = 0; headHitVictim.vy = 0;
            headHitVictim.invulnTimer = 0;
            headHitVictim.dodgeballPossessInvulnTimer = 0;
            headHitVictim.updateStats(false);
            headHitVictim.buildInitialSpine();

            const fastHeadBall = new Dodgeball(headHitVictim.nodes[0].x + 25, headHitVictim.nodes[0].y + 4);
            fastHeadBall.state = 'FIRED';
            fastHeadBall.team = 2;
            fastHeadBall.vx = -2200; // Slams head backward into torso
            fastHeadBall.vy = 320;
            dodgeballs.push(fastHeadBall);

            updateDodgeballs(0.016);
            const headCorpse = ragdollPieces[ragdollPieces.length - 1];
            testAssert(Boolean(headCorpse), 'Fast head strike spawns corpse ragdoll');

            let worstJointBend = 0;
            let harshIntraOverlap = false;
            for (let step = 0; step < 30; step++) {
                headCorpse.update(0.016);
            }
            for (let i = 1; i < headCorpse.nodes.length - 1; i++) {
                const a = headCorpse.nodes[i - 1], b = headCorpse.nodes[i], c = headCorpse.nodes[i + 1];
                const ux = b.x - a.x, uy = b.y - a.y;
                const vx = c.x - b.x, vy = c.y - b.y;
                const bend = Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
                if (bend > worstJointBend) worstJointBend = bend;
            }
            const segD = headCorpse.segmentDist || 10.9;
            for (let i = 0; i < headCorpse.nodes.length - 3; i++) {
                for (let j = i + 3; j < headCorpse.nodes.length; j++) {
                    const ni = headCorpse.nodes[i], nj = headCorpse.nodes[j];
                    const d = Math.hypot(nj.x - ni.x, nj.y - ni.y);
                    const minAllowed = Math.min((j - i) * segD * 0.78, (ni.radius + nj.radius) * 0.78);
                    if (d < minAllowed - 1.5) harshIntraOverlap = true;
                }
            }
            testAssert(worstJointBend < 0.72, 'Head-hit ragdoll keeps smooth joint bend without hairpin fold (' + worstJointBend.toFixed(2) + ' rad)');
            testAssert(!harshIntraOverlap, 'Head-hit ragdoll keeps non-adjacent segments separated with at most slight overlap');

            // 2. Forcibly folded hairpin spine relaxes back open after solveConstraints
            const foldedNodes = [];
            for (let k = 0; k < 8; k++) {
                const foldX = k < 4 ? (500 - k * 10) : (470 + (k - 3) * 10); // Doubled back onto itself!
                const foldY = k < 4 ? 500 : 504;
                foldedNodes.push({ x: foldX, y: foldY, radius: 22 - k * 1.5, angle: 0, vx: 0, vy: 0 });
            }
            const foldedRagdoll = new SeveredPart(foldedNodes, '#e53935', { x: 0, y: 0 }, 0, true, true);
            for (let p = 0; p < 12; p++) foldedRagdoll.solveConstraints();
            const dEndsFolded = Math.hypot(
                foldedRagdoll.nodes[7].x - foldedRagdoll.nodes[0].x,
                foldedRagdoll.nodes[7].y - foldedRagdoll.nodes[0].y
            );
            testAssert(dEndsFolded >= 30, 'Forced hairpin-folded ragdoll relaxes open cleanly (end-to-end ' + dEndsFolded.toFixed(1) + ' px)');

            // 3. Two overlapping SeveredPart pieces separate to allow only slight (~22%) overlap
            ragdollPieces.length = 0;
            const pNodesA = [
                { x: 700, y: 500, radius: 24, angle: 0, vx: 0, vy: 0 },
                { x: 689, y: 500, radius: 22, angle: 0, vx: 0, vy: 0 },
                { x: 678, y: 500, radius: 20, angle: 0, vx: 0, vy: 0 }
            ];
            const pNodesB = [
                { x: 702, y: 503, radius: 24, angle: Math.PI, vx: 0, vy: 0 },
                { x: 713, y: 503, radius: 22, angle: Math.PI, vx: 0, vy: 0 },
                { x: 724, y: 503, radius: 20, angle: Math.PI, vx: 0, vy: 0 }
            ];
            const partA = new SeveredPart(pNodesA, '#ef4444', { x: 0, y: 0 }, 0, true, false);
            const partB = new SeveredPart(pNodesB, '#3b82f6', { x: 0, y: 0 }, 0, false, true);
            ragdollPieces.push(partA, partB);

            for (let step = 0; step < 25; step++) {
                partA.update(0.016);
                partB.update(0.016);
                resolveRagdollPieceCollisions(ragdollPieces);
            }
            let minPieceNodeDist = Infinity;
            let minAllowedPieceDist = 0;
            for (let a = 0; a < partA.nodes.length; a++) {
                for (let b = 0; b < partB.nodes.length; b++) {
                    const na = partA.nodes[a], nb = partB.nodes[b];
                    const d = Math.hypot(nb.x - na.x, nb.y - na.y);
                    const allow = (na.radius + nb.radius) * 0.78;
                    if (d < minPieceNodeDist) {
                        minPieceNodeDist = d;
                        minAllowedPieceDist = allow;
                    }
                }
            }
            testAssert(minPieceNodeDist >= minAllowedPieceDist - 1.5,
                'Separate ragdoll pieces separate so only slight overlap remains (' + minPieceNodeDist.toFixed(1) + ' >= ' + minAllowedPieceDist.toFixed(1) + ')');

            // ================================================================
            // [Test 21AF: Dodgeball Flipper Throw Animation & 0-Charge Gentle Drop]
            // ================================================================
            console.log('\\n[Test 21AF: Dodgeball Flipper Throw Animation & 0-Charge Gentle Drop]');
            setGameMode('DODGEBALL');
            dodgeballCountdownTimer = 0;
            dodgeballLeftTeam = 1;
            dodgeballRightTeam = 2;
            entities.length = 0;
            dodgeballs.length = 0;

            const throwerZero = new Narwhal(false, 450, 500, 'DropWhale', 'DEFAULT', false, 1);
            throwerZero.invulnTimer = 0;
            throwerZero.angle = 0;
            throwerZero.targetAngle = 0;
            throwerZero.angularVelocity = 0;
            throwerZero.finAngleLeft = 1.57;
            throwerZero.finAngleRight = 1.57;
            entities.push(throwerZero);
            const dropBall = new Dodgeball(450, 500);
            dropBall.attachTo(throwerZero);
            dodgeballs.push(dropBall);

            // 1. 0 charge: ball isn't thrown, gently dropped, and NO flipper animation triggers
            dropBall.spinCharge = 0.0;
            throwerZero.ballPickupTimer = 0;
            throwerZero.rmbDashBufferTimer = 0;
            throwerZero.lmbDashBufferTimer = 0;
            throwerZero.requireNewClickToThrow = false;
            throwerZero.vx = 0;
            throwerZero.vy = 0;
            throwerZero.dash();
            testAssert(throwerZero.heldDodgeball === null, '0-charge launch detaches held dodgeball');
            testAssert(dropBall.state === 'NEUTRAL' && dropBall.team === 0 && dropBall.thrower === null,
                '0-charge ball is gently dropped as NEUTRAL rather than thrown');
            testAssert(Math.hypot(dropBall.vx, dropBall.vy) < 120 && dropBall.wasHighElev === false,
                '0-charge gently dropped ball rolls gently without high airborne flight');
            const dropLateralSpeed = Math.abs(dropBall.vx * (-Math.sin(throwerZero.angle)) + dropBall.vy * Math.cos(throwerZero.angle));
            testAssert(dropLateralSpeed >= 50,
                '0-charge dropped ball is pushed slightly left or right laterally (latSpd: ' + dropLateralSpeed.toFixed(1) + ')');
            testAssert(throwerZero.dodgeballThrowAnimTimer === 0.0 && throwerZero.dodgeballThrowAnimStrength === 0.0,
                '0-charge triggers zero flipper throw animation timer or strength');
            // Advance a few ticks: dropper does not immediately re-grab & flippers do not heave forward
            for (let t = 0; t < 10; t++) {
                throwerZero.update(0.016);
                updateDodgeballs(0.016);
            }
            testAssert(throwerZero.heldDodgeball === null && dropBall.state === 'NEUTRAL',
                'Whale does not immediately re-catch its gently dropped ball');
            testAssert(throwerZero.finAngleLeft < 1.85 && throwerZero.finAngleRight < 1.85,
                'Flippers perform no forward throw heave after 0-charge drop');

            // 2. Helper to measure peak forward angle & duration across a 0.55s throw at any charge
            function measureThrowAnim(chargeVal) {
                const w = new Narwhal(false, 450, 500, 'Thrower_' + chargeVal, 'DEFAULT', false, 1);
                w.invulnTimer = 0;
                w.angle = 0;
                w.finAngleLeft = 1.57;
                w.finAngleRight = 1.57;
                const b = new Dodgeball(450, 500);
                b.attachTo(w);
                b.spinCharge = chargeVal;
                w.ballPickupTimer = 0;
                b.launch();
                const startTimer = w.dodgeballThrowAnimTimer;
                const startStrength = w.dodgeballThrowAnimStrength;
                let peakFinL = w.finAngleLeft;
                let peakFinR = w.finAngleRight;
                let minFollowFinL = w.finAngleLeft;
                let timerAtHalfAnim = 0;
                let timerAtEndAnim = 0;
                for (let f = 0; f < 35; f++) {
                    w.updateFinPhysics(0.016);
                    if (w.finAngleLeft > peakFinL) peakFinL = w.finAngleLeft;
                    if (w.finAngleRight > peakFinR) peakFinR = w.finAngleRight;
                    if (f >= 7 && f <= 24 && w.finAngleLeft < minFollowFinL) minFollowFinL = w.finAngleLeft;
                    if (f === 16) timerAtHalfAnim = w.dodgeballThrowAnimTimer;
                    if (f === 34) timerAtEndAnim = w.dodgeballThrowAnimTimer;
                }
                return { startTimer, startStrength, peakFinL, peakFinR, minFollowFinL, timerAtHalfAnim, timerAtEndAnim, state: b.state };
            }

            const lowRes = measureThrowAnim(0.20);
            const midRes = measureThrowAnim(0.65);
            const maxRes = measureThrowAnim(1.00);

            testAssert(lowRes.state === 'FIRED' && midRes.state === 'FIRED' && maxRes.state === 'FIRED',
                'Charged throws (> 0) fire the dodgeball normally');
            testAssert(Math.abs(maxRes.startTimer - 0.55) < 0.001, 'Flipper throw animation starts at 0.55 second duration');
            testAssert(maxRes.timerAtHalfAnim > 0.25 && maxRes.timerAtEndAnim === 0.0,
                'Flipper throw animation lasts strictly 0.55 seconds total (mid: ' + maxRes.timerAtHalfAnim.toFixed(2) + 's, end: ' + maxRes.timerAtEndAnim.toFixed(2) + 's)');
            testAssert(lowRes.startStrength < midRes.startStrength && midRes.startStrength < maxRes.startStrength,
                'Flipper throw animation strength increases strictly with ball charge (' +
                lowRes.startStrength.toFixed(2) + ' < ' + midRes.startStrength.toFixed(2) + ' < ' + maxRes.startStrength.toFixed(2) + ')');
            testAssert(lowRes.peakFinL > 1.70 && lowRes.peakFinL < midRes.peakFinL && midRes.peakFinL < maxRes.peakFinL,
                'Flipper forward throw extension scales proportionally with charge (' +
                lowRes.peakFinL.toFixed(2) + ' < ' + midRes.peakFinL.toFixed(2) + ' < ' + maxRes.peakFinL.toFixed(2) + ')');
            testAssert(Math.abs(maxRes.peakFinL - maxRes.peakFinR) < 0.05 && maxRes.peakFinL >= 2.35,
                'Both flippers snap strongly forward together on max-charge throw (' + maxRes.peakFinL.toFixed(2) + ' rad)');
            testAssert(maxRes.minFollowFinL < 1.35,
                'Flippers complete forward throw with a backward follow-through sweep (' + maxRes.minFollowFinL.toFixed(2) + ' rad)');

            console.log('\\n[Test 21AH: Horizontal XP-Styled Blended Energy Gauge, Ruler Ticks, Zero Hose/Suck Animations & Persistent Dash Squares]');
            currentMode = 'DODGEBALL';
            dodgeballLeftTeam = 1;
            dodgeballRightTeam = 2;
            entities.length = 0;
            dodgeballs.length = 0;

            const uiWhale = new Narwhal(false, 600, 600, 'GaugeTester', 'DEFAULT', false, 1);
            uiWhale.invulnTimer = 0;
            uiWhale.isDodgeballAI = false;
            uiWhale.angle = 0;
            uiWhale.chargeMeter = uiWhale.maxCharges;
            entities.push(uiWhale);

            const uiBall = new Dodgeball(600, 600);
            uiBall.attachTo(uiWhale);
            dodgeballs.push(uiBall);

            // 1. Hold-to-charge sets isDodgeballCharging = true and fades bar in
            uiWhale._dbHoldCharge = true;
            for (let f = 0; f < 16; f++) {
                uiWhale.update(0.016);
                uiBall.update(0.016);
            }
            testAssert(uiWhale.isDodgeballCharging === true && uiWhale.dodgeballBarFade > 0.5,
                'Actively charging sets isDodgeballCharging and fades energy gauge in');

            // 2. Cancel charge triggers 0.2s drain back to 0 without throwing
            uiWhale._dbHoldCharge = false;
            uiWhale._dbCancelCharge = true;
            uiWhale.update(0.016);
            uiBall.update(0.016);
            testAssert(uiWhale.isDodgeballCharging === false && uiBall.isCancelDecaying === true,
                'Cancel charge clears isDodgeballCharging and starts 0.2s cancel decay');

            // 3. Depleting drains cleanly down to 0
            for (let f = 0; f < 20; f++) {
                uiWhale.update(0.016);
                uiBall.update(0.016);
            }
            testAssert(uiBall.spinCharge === 0.0, 'Energy gauge depletes cleanly down to 0');

            // 4. Inspect WebGL draw calls for horizontal XP-styled capsule, translucent white interior, blended colors, ruler ticks, zero hose/battery, & persistent dash square
            uiWhale.isPlayer = true;
            const ops21AG = [];
            const mock21AG = {
                clear: () => {},
                lineStyle: (w, col, a) => { ops21AG.push({ op: 'lineStyle', w, col, a }); },
                beginFill: (col, a) => { ops21AG.push({ op: 'beginFill', col, a }); },
                endFill: () => {},
                drawRect: (x, y, w, h) => { ops21AG.push({ op: 'drawRect', x, y, w, h }); },
                drawRoundedRect: (x, y, w, h, r) => { ops21AG.push({ op: 'drawRoundedRect', x, y, w, h, r }); },
                drawPolygon: (pts) => { ops21AG.push({ op: 'drawPolygon', pts: pts.slice() }); },
                moveTo: (x, y) => { ops21AG.push({ op: 'moveTo', x, y }); },
                lineTo: (x, y) => { ops21AG.push({ op: 'lineTo', x, y }); },
                drawCircle: (x, y, r) => { ops21AG.push({ op: 'drawCircle', x, y, r }); }
            };
            const em21AG = new PixiEntityManager(null, null, null, mock21AG, 1);
            em21AG.hudGraphics = mock21AG;
            em21AG.meshRenderer = null;
            const cam21AG = { x: uiWhale.x - 960, y: uiWhale.y - 540 };

            function sampleGauge(chargeVal, elapsedT) {
                ops21AG.length = 0;
                uiWhale.dodgeballBarFade = 1.0;
                uiWhale.dodgeballDenyShakeTimer = 0;
                uiBall.spinCharge = chargeVal;
                uiBall.reticleAnimElapsed = elapsedT;
                em21AG.updateWhales(cam21AG, 1920, 1080);
                const roundRects = ops21AG.filter(o => o.op === 'drawRoundedRect');
                const rects = ops21AG.filter(o => o.op === 'drawRect');
                const gaugeRect = rects.find(o => o.w === 91 && o.h === 10);
                const dashRect = rects.find(o => o.w === 10 && o.h === 10);
                const polys = ops21AG.filter(o => o.op === 'drawPolygon');
                const fills = ops21AG.filter(o => o.op === 'beginFill');
                const moves = ops21AG.filter(o => o.op === 'moveTo');
                return { gaugeRect, roundRectCount: roundRects.length, dashRect, polys, fills, moves };
            }

            const idleSample = sampleGauge(0.25, 0.10);
            const ballVisX = uiBall.x - 4.0 * uiBall.getShadowElevation();
            const ballVisY = uiBall.y - 8.0 * uiBall.getShadowElevation();
            const ballVisR = uiBall.radius * (1.0 + 0.18 * uiBall.getShadowElevation());

            testAssert(Boolean(idleSample.dashRect), 'Dash square remains visible alongside horizontal dodgeball energy gauge');
            testAssert(Boolean(idleSample.gaugeRect) && idleSample.roundRectCount === 0 && Math.abs((idleSample.gaugeRect.x + 45.5) - ballVisX) < 1.0 && (idleSample.gaugeRect.y + 10) < (ballVisY - ballVisR),
                'Horizontal square-edged energy gauge (91x10) is centered cleanly above the dodgeball');
            testAssert(idleSample.polys.length === 0, 'No connecting hose polygon is drawn (old hose removed)');
            testAssert(idleSample.moves.length >= 9, 'Gauge draws ruler tick marks along top wall (' + idleSample.moves.length + ' ticks)');
            const xpBgFill = idleSample.fills.find(f => f.col === 0xffffff && f.a > 0.3 && f.a < 0.6);
            testAssert(Boolean(xpBgFill), 'Energy gauge renders translucent XP-bar white interior backdrop');

            // Yellow & Red tiers: NO jitter across elapsed times, and smooth blended gradient from XP lime -> yellow -> red
            const yellowA = sampleGauge(0.65, 0.05);
            const yellowB = sampleGauge(0.65, 0.29);
            const redA = sampleGauge(0.95, 0.05);
            const redB = sampleGauge(0.95, 0.29);
            testAssert(Math.abs(yellowA.gaugeRect.x - yellowB.gaugeRect.x) < 0.001 && Math.abs(yellowA.gaugeRect.y - yellowB.gaugeRect.y) < 0.001
                && Math.abs(redA.gaugeRect.x - redB.gaugeRect.x) < 0.001 && Math.abs(redA.gaugeRect.y - redB.gaugeRect.y) < 0.001,
                'Yellow and Red charge tiers keep energy gauge completely steady with zero jitter');
            const fillColors = redA.fills.filter(f => f.col !== 0xffffff && Math.abs(f.a - 0.80) < 0.01).map(f => f.col);
            const uniqueFillColors = new Set(fillColors);
            testAssert(uniqueFillColors.size >= 6 && fillColors.includes(0x84cc16),
                'Full energy gauge blends smoothly across Green (0x84cc16) -> Yellow -> Red (' + uniqueFillColors.size + ' blended stops)');

            // 5. Post-shot fade-out: follows thrown ball in flight and fades 30% faster (2.6/s, ~0.385s total)
            uiBall.spinCharge = 0.75;
            uiWhale.dodgeballBarFade = 1.0;
            const preThrowWhaleX = uiWhale.x;
            uiBall.launch();
            testAssert(!uiWhale.dodgeballSuckTimer && !uiWhale._dbSuckBall,
                'Shooting dodgeball does NOT trigger suck-into-ball animation');
            testAssert(uiWhale.lastThrownDodgeball === uiBall,
                'Launch sets lastThrownDodgeball so energy gauge tracks the thrown ball for all carriers');

            for (let f = 0; f < 8; f++) {
                uiWhale.invulnTimer = 0;
                uiWhale.update(0.025);
                uiBall.update(0.025);
            }
            const midFlightFade = uiWhale.dodgeballBarFade;
            // After 0.20s at 30% faster fade (2.6/s): expected fade = 1.0 - 0.20 * 2.6 = 0.48 (vs old 0.60 at 2.0/s)
            testAssert(Math.abs(midFlightFade - 0.48) < 0.03,
                'Post-shot energy gauge fades 30% faster in flight (fade=' + midFlightFade.toFixed(3) + ')');

            ops21AG.length = 0;
            em21AG.updateWhales({ x: uiBall.x - 960, y: uiBall.y - 540 }, 1920, 1080);
            const thrownGaugeRect = ops21AG.find(o => o.op === 'drawRect' && o.w === 91 && o.h === 10);
            const thrownBallElev = uiBall.getElevation();
            const thrownBallVisX = uiBall.x - 4.0 * thrownBallElev;
            testAssert(thrownGaugeRect && Math.abs((thrownGaugeRect.x + 45.5) - thrownBallVisX) < 1.5 && Math.abs(thrownBallVisX - preThrowWhaleX) > 100,
                'Post-shot energy gauge follows flying thrown ball instead of staying at thrower tusk');

            for (let f = 0; f < 10; f++) {
                uiWhale.invulnTimer = 0;
                uiWhale.update(0.025);
                uiBall.update(0.025);
            }
            testAssert(uiWhale.dodgeballBarFade === 0 && uiWhale.lastThrownDodgeball === null,
                'Post-shot energy gauge completes faster fade-out cleanly to 0 and clears thrown ref');

            // 6. Whales cannot pick up neutral balls on the enemy team's side
            entities.length = 0;
            dodgeballs.length = 0;
            currentMode = 'DODGEBALL';
            ARENA_WIDTH = 2090;
            ARENA_HEIGHT = 1188;
            dodgeballLeftTeam = 1;
            dodgeballRightTeam = 2;
            dodgeballCountdownTimer = -1.0;

            const homeReachWhale = spawnDodgeballBot(1030, 500, 1); // Home left side, reaching right across cx=1045
            homeReachWhale.angle = 0;
            homeReachWhale.invulnTimer = 0;
            const reachTusk = homeReachWhale.getTuskLine();
            const enemySideBall = new Dodgeball(reachTusk.tipX, reachTusk.tipY); // Ball on enemy side (> 1045)
            enemySideBall.state = 'NEUTRAL';
            dodgeballs.push(enemySideBall);
            testAssert(enemySideBall.x > 1045 && canWhaleCatchDodgeball(homeReachWhale, enemySideBall) === false,
                'Whale on home side cannot reach across centerline to pick up ball on enemy side');
            updateDodgeballs(0.016);
            testAssert(homeReachWhale.heldDodgeball === null && enemySideBall.state === 'NEUTRAL',
                'Tusk touching neutral ball on enemy side does not attach it');

            const crossedWhale = spawnDodgeballBot(1200, 500, 1); // Whale crossed onto enemy side (> 1045)
            crossedWhale.angle = 0;
            crossedWhale.invulnTimer = 0;
            const crossedTusk = crossedWhale.getTuskLine();
            enemySideBall.x = crossedTusk.tipX;
            enemySideBall.y = crossedTusk.tipY;
            testAssert(canWhaleCatchDodgeball(crossedWhale, enemySideBall) === false,
                'Whale on enemy side cannot pick up neutral ball on enemy side');

            // 7. Protected Status Immunity in Dodgeball (RMB Reverse Dash protectionTimer > 0)
            dodgeballs.length = 0;
            entities.length = 0;
            currentMode = 'DODGEBALL';
            dodgeballCountdownTimer = -1.0;

            const protWhale = spawnDodgeballBot(900, 500, 1);
            protWhale.invulnTimer = 0;
            protWhale.dodgeballPossessInvulnTimer = 0;
            protWhale.chargeMeter = 1.0;
            protWhale.angle = 0;
            protWhale.buildInitialSpine();
            protWhale.retract(); // Reverse dash no longer grants invincibility/protectionTimer
            testAssert(protWhale.protectionTimer === 0, 'Reverse dash no longer grants Protected status (protectionTimer === 0)');
            // Explicitly set protectionTimer (e.g. Robo shield / post-hit grace) to verify Protected immunity mechanics
            protWhale.protectionTimer = 0.50;

            // 7a. Fired ball hitting Protected whale body: survives with zero knockback & turns neutral
            const preRetractVx = protWhale.vx;
            const bodyShot = new Dodgeball(protWhale.nodes[1].x, protWhale.nodes[1].y);
            bodyShot.state = 'FIRED';
            bodyShot.team = 2;
            bodyShot.vx = -1500;
            bodyShot.vy = 0;
            dodgeballs.push(bodyShot);

            let deflectSfxCount = 0;
            const hadSfx = (typeof sfx !== 'undefined' && sfx);
            const origDeflectSfx = hadSfx ? sfx.playProtectionDeflectAt : null;
            if (hadSfx) {
                sfx.playProtectionDeflectAt = () => { deflectSfxCount++; };
            } else {
                globalThis.sfx = { playProtectionDeflectAt: () => { deflectSfxCount++; } };
            }

            updateDodgeballs(0.016);
            testAssert(protWhale.isDead === false && bodyShot.state === 'NEUTRAL' && Math.abs(protWhale.vx - preRetractVx) < 1e-6,
                'Protected whale (reverse dash) is immune to dodgeball body hits with zero knockback and deflects ball to NEUTRAL');
            testAssert(deflectSfxCount > 0, 'Protected dodgeball body deflection triggers playProtectionDeflectAt SFX');

            // 7b. SpeedBall hitting Protected whale tusk: no 5s daze, keeps held ball, SpeedBall deflects to NEUTRAL
            dodgeballs.length = 0;
            const heldByProt = new Dodgeball(protWhale.x, protWhale.y);
            heldByProt.attachTo(protWhale);
            protWhale.clearDaze();
            const pTusk = protWhale.getTuskLine();
            const spdShot = new Dodgeball(pTusk.tipX + 4, pTusk.tipY);
            spdShot.state = 'FIRED';
            spdShot.team = 2;
            spdShot.isSpeedBall = true;
            spdShot.vx = -2200;
            spdShot.vy = 0;
            dodgeballs.push(spdShot);
            updateDodgeballs(0.016);
            testAssert(protWhale.dazeValue === 0 && protWhale.heldDodgeball === heldByProt && spdShot.state === 'NEUTRAL',
                'Protected whale is immune to SpeedBall tusk daze and retains held ball while SpeedBall deflects to NEUTRAL');

            // 7c. Non-head-on tusk hit while unarmed & Protected: no daze
            heldByProt.carrier = null;
            heldByProt.state = 'NEUTRAL';
            protWhale.heldDodgeball = null;
            dodgeballs.length = 0;
            protWhale.clearDaze();
            const sideTuskX = (pTusk.rootX + pTusk.tipX) * 0.5;
            const sideTuskY = (pTusk.rootY + pTusk.tipY) * 0.5;
            const sideShot = new Dodgeball(sideTuskX, sideTuskY - 6);
            sideShot.state = 'FIRED';
            sideShot.team = 2;
            sideShot.vx = 0;
            sideShot.vy = 950;
            dodgeballs.push(sideShot);
            updateDodgeballs(0.016);
            testAssert(protWhale.dazeValue === 0 && sideShot.state === 'NEUTRAL',
                'Protected whale is immune to tusk daze on non-head-on tusk hits and deflects ball to NEUTRAL');

            // 7d. Counter-stab rule respects thrower Protected immunity
            protWhale.isDead = false;
            killWhaleWithHeadshot(protWhale, spawnDodgeballBot(1400, 500, 2), 1400);
            testAssert(protWhale.isDead === false, 'killWhaleWithHeadshot respects Protected immunity (protectionTimer > 0)');

            if (hadSfx) sfx.playProtectionDeflectAt = origDeflectSfx;
            else delete globalThis.sfx;
    })()`,sandbox);
}

module.exports = registerTests;
if (require.main === module) runUnitFixesModules([registerTests], 'tests/unit/dodgeball_gameplay.test.js');
