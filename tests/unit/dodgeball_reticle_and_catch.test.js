const { runUnitFixesModules } = require('../helpers/vm_harness');

function registerTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;
    vm.runInContext(`(() => {
            console.log('[Test 21AC: Dodgeball Rotating Cursor Reticle & Deflecting Dashed Trajectory]');
            setGameMode('DODGEBALL');
            dodgeballLeftTeam = 1;
            dodgeballRightTeam = 2;
            dodgeballCountdownTimer = 0;
            isGameOver = false;
            isPlacementMode = false;
            if (typeof settingsWindow !== 'undefined' && settingsWindow.classList) {
                settingsWindow.classList.add('hidden');
            }
            entities.length = 0;
            dodgeballs.length = 0;
            if (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) obstacles.length = 0;

            const dbReticleWhale = spawnDodgeballBot(500, 500, 1);
            dbReticleWhale.isPlayer = true;
            dbReticleWhale.angle = 0;
            player = dbReticleWhale;
            entities.push(dbReticleWhale);

            const dbHeldBall = new Dodgeball(500, 500);
            dodgeballs.push(dbHeldBall);
            dbHeldBall.catch(dbReticleWhale);

            mouse.x = 900;
            mouse.y = 500;
            camera.x = 0;
            camera.y = 0;
            camera.zoom = 1.0;
            if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
                try { window.dispatchEvent({ type: 'mousemove', clientX: 900, clientY: 500 }); } catch (e) {}
            }
            if (typeof InputManager !== 'undefined' && InputManager && typeof InputManager.reset === 'function') {
                // Ensure mouse aim is active for headless reticle tests in Advanced Mode
                if (typeof globalThis._mockMouseMoveForReticle === 'function') {
                    globalThis._mockMouseMoveForReticle(900, 500);
                }
            }

            // 21AC-1. Initial Baseline Held Reticle (Gray, No Jiggle, System Cursor Hidden, Straight Dashed Line)
            const initDbReticle = getDodgeballReticleState(camera, dbHeldBall);
            testAssert(initDbReticle !== null, 'Reticle state is active when holding a dodgeball');
            testAssert(dbHeldBall.getReticleState(camera) !== null, 'Dodgeball.getReticleState matches global helper');
            testAssert(initDbReticle && initDbReticle.isHeld === true, 'Reticle marks active held ball');
            testAssert(initDbReticle && initDbReticle.hideSystemCursor === true, 'System cursor is hidden while holding ball');
            testAssert(initDbReticle && initDbReticle.opacity === 0.90, 'Dodgeball reticle is 90% opaque while held');
            testAssert(initDbReticle && initDbReticle.colorHex === 0x9ca3af && initDbReticle.colorCss === '#9ca3af', 'Initial baseline reticle & trajectory are gray (#9ca3af)');
            testAssert(initDbReticle && initDbReticle.jiggleAmplitude === 0, 'Gray charge has zero reticle jiggle');
            testAssert(initDbReticle && Math.abs(initDbReticle.cx - mouse.x) < 0.5 && Math.abs(initDbReticle.cy - mouse.y) < 0.5, 'Rotating reticle tracks cursor position directly');
            testAssert(initDbReticle && initDbReticle.dashCount > 5, 'Accompanying dashed trajectory generates dash segments');
            testAssert(Math.abs(initDbReticle.dashY2[initDbReticle.dashCount - 1] - initDbReticle.dashY1[0]) < 0.5, 'Unobstructed straight trajectory does not curve or bend');

            // 21AC-2. 360 Spin + Charge Bar Yellow & Red Colors + 20% Stronger Red Jiggle
            const initialSpin = initDbReticle.spinAngle;
            dbHeldBall.spinCharge = 0.65; // Yellow zone (0.50 -> 0.80)
            updateDodgeballs(0.25);
            dbHeldBall.spinCharge = 0.65;
            const yellowDbReticle = getDodgeballReticleState(camera, dbHeldBall);
            testAssert(yellowDbReticle.spinAngle > initialSpin, 'Reticle revolves smoothly over time');
            testAssert(yellowDbReticle.colorHex === 0xfacc15 && yellowDbReticle.colorCss === '#facc15', 'Yellow charge turns reticle & trajectory yellow (#facc15)');
            testAssert(yellowDbReticle.jiggleAmplitude > 0, 'Yellow charge induces slight cursor jiggle');

            dbHeldBall.spinCharge = 0.90; // Red zone (> 0.80)
            const redDbReticle = getDodgeballReticleState(camera, dbHeldBall);
            testAssert(redDbReticle.colorHex === 0xef4444 && redDbReticle.colorCss === '#ef4444', 'Red charge turns reticle & trajectory red (#ef4444)');
            testAssert(Math.abs(redDbReticle.jiggleAmplitude - yellowDbReticle.jiggleAmplitude * 1.20) < 0.001,
                'Red charge jiggle is strictly 20% stronger than yellow (' + redDbReticle.jiggleAmplitude.toFixed(3) + ' vs ' + (yellowDbReticle.jiggleAmplitude * 1.20).toFixed(3) + ')');

            // 21AC-3. Trajectory Lag, Cursor Distance Clamping, Ground Touchdown Cap & Non-Bouncing Wall/Obstacle Stop
            dbHeldBall.spinCharge = 0.0;
            dbReticleWhale.angle = 0; // Facing East
            mouse.x = 500;
            mouse.y = 850; // Cursor due South -> trajectory lags along East
            const laggedDbReticle = getDodgeballReticleState(camera, dbHeldBall);
            const tuskLine = dbReticleWhale.getTuskLine();
            testAssert(Math.abs(laggedDbReticle.cx - 500) < 0.5 && Math.abs(laggedDbReticle.cy - 850) < 0.5, 'Reticle itself tracks cursor even while trajectory lags');
            testAssert(laggedDbReticle.trajectoryOpacity === 0.80, 'Trajectory dashed line opacity is strictly 80% (0.80)');
            testAssert(laggedDbReticle.dashX1[0] > tuskLine.tipX && Math.abs(laggedDbReticle.dashY1[0] - tuskLine.tipY) < 1.0,
                'Dashed trajectory leaves tusk along whale facing direction (lagged behind cursor)');

            // Trajectory only shortens when touching the reticle, NOT clipped to radial cursor distance when off-axis
            mouse.x = 620;
            mouse.y = 700; // Radial distance ~207px (< 462px ground range), but off-axis so trajectory along East does not touch reticle
            const offAxisReticle = getDodgeballReticleState(camera, dbHeldBall);
            const expectedGroundDist = (920 - 405.5) / 1.11245;
            testAssert(Math.abs((offAxisReticle.endWorldX - tuskLine.tipX) - expectedGroundDist) < 2.0,
                'Off-axis reticle does NOT clip trajectory length; bar extends to full ground touchdown range (len: ' + Math.round(offAxisReticle.endWorldX - tuskLine.tipX) + ')');

            // Shortening when the trajectory ray actually touches the reticle circle
            mouse.x = 760;
            mouse.y = 500;
            const cursorClampedReticle = getDodgeballReticleState(camera, dbHeldBall);
            testAssert(cursorClampedReticle.bounceCount === 0, 'Trajectory does not bounce');
            testAssert(Math.abs(cursorClampedReticle.endWorldX - (760 - 16.5)) < 2.0,
                'Trajectory shortens to reticle rim when touching reticle (endX: ' + cursorClampedReticle.endWorldX.toFixed(1) + ')');

            // Clamping at ball ground touchdown distance when reticle is farther away
            mouse.x = 1800;
            mouse.y = 500;
            const groundClampedReticle = getDodgeballReticleState(camera, dbHeldBall);
            testAssert(Math.abs((groundClampedReticle.endWorldX - tuskLine.tipX) - expectedGroundDist) < 2.0,
                'Trajectory stops at ground touchdown range when reticle is farther away');
            testAssert(groundClampedReticle.dashCount <= 9 && groundClampedReticle.dashCount >= 6,
                'Halved dash line density preserves 15px segment size (' + groundClampedReticle.dashCount + ' dashes over ~462px)');

            // Wall collision stops directly at wall surface without bouncing
            dbReticleWhale.x = 700;
            dbReticleWhale.y = 180;
            dbReticleWhale.buildInitialSpine();
            dbReticleWhale.angle = -Math.PI * 0.75; // Up-Left into top wall
            mouse.x = 550;
            mouse.y = -400; // Reticle past wall boundary
            dbHeldBall.spinCharge = 0.0;
            const wallStopReticle = getDodgeballReticleState(camera, dbHeldBall);
            testAssert(wallStopReticle.collided === true && wallStopReticle.bounceCount === 0,
                'Trajectory stops on top wall without bouncing (bounces: ' + wallStopReticle.bounceCount + ')');
            testAssert(wallStopReticle.endWorldY <= 40.0 && wallStopReticle.endWorldY >= 20.0,
                'Trajectory terminates directly on wall contact surface (endY: ' + Math.round(wallStopReticle.endWorldY) + ')');
            testAssert(wallStopReticle.cy < -350, 'Reticle itself does NOT collide with arena wall');

            // Obstacle collision stops directly at obstacle surface without bouncing
            if (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) {
                dbReticleWhale.x = 500;
                dbReticleWhale.y = 500;
                dbReticleWhale.buildInitialSpine();
                dbReticleWhale.angle = 0; // Facing East
                mouse.x = 1200;
                mouse.y = 500;
                obstacles.push({ x: 800, y: 500, radius: 60, type: 'boulder' });
                const obsStopReticle = getDodgeballReticleState(camera, dbHeldBall);
                testAssert(obsStopReticle.collided === true && obsStopReticle.bounceCount === 0,
                    'Trajectory detects obstacle hit and stops without bouncing');
                testAssert(obsStopReticle.endWorldX < 760 && Math.abs(obsStopReticle.endWorldY - 500) < 1.0,
                    'Trajectory terminates straight on obstacle surface');
                obstacles.length = 0;
            }

            // 21AC-4. Speedball Collision Differentiation (Ignores Stray Balls & Teammates)
            dbReticleWhale.x = 500;
            dbReticleWhale.y = 500;
            dbReticleWhale.buildInitialSpine();
            dbReticleWhale.angle = 0;
            mouse.x = 1200;
            mouse.y = 500;
            const strayBall = new Dodgeball(750, 500);
            strayBall.state = 'NEUTRAL';
            dodgeballs.push(strayBall);
            const teammateBot = spawnDodgeballBot(850, 500, 1);
            entities.push(teammateBot);

            // Non-speedball (Green/Gray, v0 = 920 < 1400): collides with stray ball
            dbHeldBall.spinCharge = 0.0;
            const nonSpeedStrayRet = getDodgeballReticleState(camera, dbHeldBall);
            testAssert(nonSpeedStrayRet.isSpeedBall === false, 'Uncharged ball is not speedBall');
            testAssert(nonSpeedStrayRet.collided === true && nonSpeedStrayRet.firstImpactWorldX < 760,
                'Non-speedball trajectory collides with stray ball in path (impactX: ' + Math.round(nonSpeedStrayRet.firstImpactWorldX) + ')');

            // Move stray ball out of the way, keep teammate in path: non-speedball collides with teammate
            strayBall.x = 100; strayBall.y = 100;
            const nonSpeedMateRet = getDodgeballReticleState(camera, dbHeldBall);
            testAssert(nonSpeedMateRet.collided === true && nonSpeedMateRet.firstImpactWorldX < 920,
                'Non-speedball trajectory collides with teammate in path (impactX: ' + Math.round(nonSpeedMateRet.firstImpactWorldX) + ')');

            // Speedball status (charge = 0.90 -> 2079 px/s >= 1400): ignores BOTH stray ball and teammate
            strayBall.x = 750; strayBall.y = 500;
            dbHeldBall.spinCharge = 0.90;
            const speedBallRet = getDodgeballReticleState(camera, dbHeldBall);
            testAssert(speedBallRet.isSpeedBall === true, 'High-charge trajectory enters speedBall status');
            testAssert(speedBallRet.firstImpactWorldX > 950,
                'Speedball trajectory ignores stray balls and teammates in collision (impactX: ' + Math.round(speedBallRet.firstImpactWorldX) + ')');

            // 21AC-5. Firing Immediately Removes Reticle & Trajectory and Restores System Cursor (No Freeze)
            strayBall.x = 100; strayBall.y = 100;
            teammateBot.isDead = true;
            dbHeldBall.launch();
            testAssert(dbReticleWhale.heldDodgeball === null, 'Ball detaches on launch');
            testAssert(getDodgeballReticleState(camera, dbHeldBall) === null, 'Reticle and dashed trajectory disappear immediately upon shooting (no frozen effect)');

            // 21AC-6. Catching another ball restores reticle; Suppression Guards work
            dbHeldBall.isDead = true;
            camera.x = 0; camera.y = 0;
            mouse.x = 900; mouse.y = 500;
            const nextBall = new Dodgeball(500, 500);
            dodgeballs.push(nextBall);
            nextBall.catch(dbReticleWhale);
            const caughtAgainReticle = getDodgeballReticleState(camera, nextBall);
            testAssert(caughtAgainReticle && caughtAgainReticle.isHeld === true && caughtAgainReticle.colorHex === 0x9ca3af,
                'Catching another dodgeball restores live gray rotating reticle');

            dodgeballReticleEnabled = false;
            testAssert(getDodgeballReticleState(camera, nextBall) === null, 'dodgeballReticleEnabled = false suppresses reticle');
            dodgeballReticleEnabled = true;

            dbReticleWhale.isDead = true;
            testAssert(getDodgeballReticleState(camera, nextBall) === null, 'Dead whale suppresses reticle');
            dbReticleWhale.isDead = false;

            dbReticleWhale.heldDodgeball = null;
            testAssert(getDodgeballReticleState(camera) === null, 'Whale not holding a dodgeball suppresses reticle');
            nextBall.catch(dbReticleWhale);

            mouse.x = 1200;
            mouse.y = 500;
            // 21AC-7. PixiJS WebGL Rendering Verification (Outlined Dashed Lines + 2 Curved Arcs + 2 Arrowheads)
            let dbPixiLineTos = 0;
            let dbPixiArcs = 0;
            let dbPixiPolys = 0;
            const dbPixiPolyArrays = [];
            const mockDbPixiG = {
                lineStyle: () => {},
                beginFill: () => {},
                endFill: () => {},
                moveTo: () => {},
                lineTo: () => { dbPixiLineTos++; },
                arc: () => { dbPixiArcs++; },
                drawPolygon: (pts) => {
                    dbPixiPolys++;
                    dbPixiPolyArrays.push(pts);
                }
            };
            renderPixiDodgeballReticle(mockDbPixiG, camera);
            testAssert(dbPixiLineTos >= 10, 'Pixi WebGL draws outlined dashed trajectory lines via moveTo/lineTo (' + dbPixiLineTos + ' lineTos)');
            testAssert(dbPixiArcs === 4, 'Pixi WebGL renders 2 outlined curved arcs (2 black outline + 2 colored interior = 4 arcs)');
            testAssert(dbPixiPolys === 4, 'Pixi WebGL renders 2 outlined cursor arrowhead polygons (4 triangles)');
            testAssert(dbPixiPolyArrays.length === 4 && dbPixiPolyArrays[0] !== dbPixiPolyArrays[1] && dbPixiPolyArrays[2] !== dbPixiPolyArrays[3],
                'Pixi WebGL uses distinct pre-allocated scratch buffers so polygon references never overwrite each other');

            let pmPixiLineTos = 0, pmPixiArcs = 0, pmPixiPolys = 0;
            const mockPmPixiG = {
                lineStyle: () => {},
                beginFill: () => {},
                endFill: () => {},
                moveTo: () => {},
                lineTo: () => { pmPixiLineTos++; },
                arc: () => { pmPixiArcs++; },
                drawPolygon: () => { pmPixiPolys++; }
            };
            projectileManager.renderPixiReticle(mockPmPixiG, camera, 1920, 1080);
            testAssert(pmPixiLineTos >= 10 && pmPixiArcs === 4 && pmPixiPolys === 4,
                'projectileManager.renderPixiReticle delegates to Dodgeball rotating reticle & clamped dashed line');
        })()`, sandbox);

        // ================================================================
        // [Test 21AD: Catching a Possessed Ball Reinstates Last Eliminated Teammate]
        // ================================================================
        console.log('\n[Test 21AD: Catching a Possessed Ball Reinstates Last Eliminated Teammate]');
        vm.runInContext(`
        (() => {
            setGameMode('DODGEBALL');
            dodgeballLeftTeam = 1;
            dodgeballRightTeam = 2;
            dodgeballCountdownTimer = 0;
            dodgeballRoundOverTimer = 0;
            entities.length = 0;
            dodgeballs.length = 0;
            dodgeballEliminatedTeam1.length = 0;
            dodgeballEliminatedTeam2.length = 0;

            // 1. Initial State: Player (#1) + 5 Bots (#2..#6) on Team 1, 6 Bots (#1..#6) on Team 2
            reinstantiateDodgeballRound();
            dodgeballCountdownTimer = 0; // Skip countdown freeze

            const t1Members = entities.filter(e => !e.isDead && (e.jerseyTeam === 1 || e.team === 1));
            const t2Members = entities.filter(e => !e.isDead && (e.jerseyTeam === 2 || e.team === 2));
            testAssert(t1Members.length === 6, 'Team 1 starts with 6 members');
            testAssert(t2Members.length === 6, 'Team 2 starts with 6 members');
            testAssert(dodgeballEliminatedTeam1.length === 0, 'Team 1 eliminated stack is initially empty');
            testAssert(dodgeballEliminatedTeam2.length === 0, 'Team 2 eliminated stack is initially empty');

            const bot2 = t1Members.find(e => e.jerseyNumber === 2);
            const bot3 = t1Members.find(e => e.jerseyNumber === 3);
            const bot4 = t1Members.find(e => e.jerseyNumber === 4);
            const enemy1 = t2Members.find(e => e.jerseyNumber === 1);

            // 2. Eliminate Bot #3 first, then Bot #4 second
            killWhaleWithHeadshot(bot3, enemy1);
            testAssert(bot3.isDead === true, 'Bot #3 is eliminated');
            testAssert(dodgeballEliminatedTeam1.length === 1, 'Team 1 eliminated stack has 1 entry after bot3 death');
            testAssert(dodgeballEliminatedTeam1[0] === bot3, 'Bot #3 is first in eliminated stack');

            killWhaleWithHeadshot(bot4, enemy1);
            testAssert(bot4.isDead === true, 'Bot #4 is eliminated');
            testAssert(dodgeballEliminatedTeam1.length === 2, 'Team 1 eliminated stack has 2 entries after bot4 death');
            testAssert(dodgeballEliminatedTeam1[1] === bot4, 'Bot #4 is at top of stack (most recently eliminated)');

            const t1AliveBeforeCatch = entities.filter(e => !e.isDead && (e.jerseyTeam === 1 || e.team === 1));
            testAssert(t1AliveBeforeCatch.length === 4, 'Team 1 has 4 living members before catch');

            // 3. Catching a Possessed Ball from Enemy: Reinstates LAST eliminated teammate (Bot #4)
            // Spawn an incoming enemy possessed ball
            const enemyBall1 = new Dodgeball(player.x + 80, player.y);
            enemyBall1.state = 'FIRED';
            enemyBall1.team = 2; // Possessed by Team 2
            enemyBall1.thrower = enemy1;
            enemyBall1.vx = -400;
            enemyBall1.vy = 0;
            enemyBall1.spinCharge = 0.5;
            enemyBall1.chargeTier = 'GREEN';
            enemyBall1.canCounterKillThrower = true;
            dodgeballs.push(enemyBall1);

            // Player faces the incoming ball to catch it
            player.angle = 0; // Facing East towards enemyBall1
            player.vx = 200; // Moving fast enough to catch

            updateDodgeballs(0.016);

            testAssert(player.heldDodgeball === enemyBall1, 'Player caught the incoming enemy possessed ball');
            testAssert(bot4.isDead === false, 'Bot #4 (last eliminated teammate) is reinstated on catch');
            testAssert(bot4.health > 0, 'Reinstated Bot #4 has restored health');
            testAssert(bot4.invulnTimer > 0, 'Reinstated Bot #4 has spawn invulnerability');
            testAssert(entities.includes(bot4), 'Reinstated Bot #4 is in active entities array');
            testAssert(bot3.isDead === true, 'Bot #3 remains eliminated (was eliminated earlier, not last)');
            testAssert(dodgeballEliminatedTeam1.length === 1, 'Team 1 eliminated stack now has 1 remaining entry');

            const t1AliveAfterCatch1 = entities.filter(e => !e.isDead && (e.jerseyTeam === 1 || e.team === 1));
            testAssert(t1AliveAfterCatch1.length === 5, 'Team 1 has 5 living members after first catch');

            // 4. Catching a Second Possessed Ball: Reinstates next eliminated teammate (Bot #3)
            player.heldDodgeball = null; // Free player's tusk
            const enemyBall2 = new Dodgeball(player.x + 80, player.y);
            enemyBall2.state = 'FIRED';
            enemyBall2.team = 2; // Possessed by Team 2
            enemyBall2.thrower = enemy1;
            enemyBall2.vx = -400;
            enemyBall2.vy = 0;
            enemyBall2.spinCharge = 0.5;
            enemyBall2.chargeTier = 'GREEN';
            dodgeballs.push(enemyBall2);

            updateDodgeballs(0.016);

            testAssert(player.heldDodgeball === enemyBall2, 'Player caught second enemy possessed ball');
            testAssert(bot3.isDead === false, 'Bot #3 (next eliminated teammate) is reinstated on second catch');
            testAssert(entities.includes(bot3), 'Reinstated Bot #3 is in active entities array');
            testAssert(dodgeballEliminatedTeam1.length === 0, 'Team 1 eliminated stack is now empty');

            const t1AliveAfterCatch2 = entities.filter(e => !e.isDead && (e.jerseyTeam === 1 || e.team === 1));
            testAssert(t1AliveAfterCatch2.length === 6, 'All 6 members of Team 1 are now alive');

            // 5. Catching when all teammates are alive: No teammate reinstated (returns null)
            player.heldDodgeball = null;
            const enemyBall3 = new Dodgeball(player.x + 80, player.y);
            enemyBall3.state = 'FIRED';
            enemyBall3.team = 2;
            enemyBall3.thrower = enemy1;
            enemyBall3.vx = -400;
            enemyBall3.vy = 0;
            dodgeballs.push(enemyBall3);

            const reinstatedNone = reinstateLastEliminatedTeammate(player);
            testAssert(reinstatedNone === null, 'reinstateLastEliminatedTeammate returns null when all teammates alive');

            // 6. Neutral Ball Pick Up: DOES NOT reinstate eliminated teammate
            bot3.invulnTimer = 0;
            bot3.dodgeballPossessInvulnTimer = 0;
            killWhaleWithHeadshot(bot3, enemy1);
            testAssert(bot3.isDead === true, 'Bot #3 eliminated again');
            testAssert(dodgeballEliminatedTeam1.length === 1, 'Eliminated stack has 1 entry');

            player.angle = 0;
            player.isDashing = true;
            player.vx = 350;
            player.heldDodgeball = null;
            const pTusk = player.getTuskLine();
            const neutralBall = new Dodgeball(pTusk.tipX + 8, pTusk.tipY);
            neutralBall.state = 'NEUTRAL';
            neutralBall.team = 0;
            neutralBall.vx = 0;
            neutralBall.vy = 0;
            dodgeballs.push(neutralBall);

            updateDodgeballs(0.016);

            testAssert(player.heldDodgeball === neutralBall, 'Player picked up neutral ball');
            testAssert(bot3.isDead === true, 'Bot #3 is NOT reinstated when catching/picking up a neutral ball');
            testAssert(dodgeballEliminatedTeam1.length === 1, 'Eliminated stack remains intact after neutral ball pickup');

            // 7. Friendly Pass Catch: DOES NOT reinstate eliminated teammate
            player.heldDodgeball = null;
            player.angle = 0;
            player.isDashing = true;
            player.vx = 350;
            const pTusk2 = player.getTuskLine();
            const friendlyBall = new Dodgeball(pTusk2.tipX + 10, pTusk2.tipY);
            friendlyBall.state = 'FIRED';
            friendlyBall.team = 1; // Team 1 friendly ball
            friendlyBall.thrower = bot2;
            friendlyBall.vx = -300;
            friendlyBall.vy = 0;
            dodgeballs.push(friendlyBall);

            updateDodgeballs(0.016);
            testAssert(player.heldDodgeball === friendlyBall, 'Player caught friendly pass');
            testAssert(bot3.isDead === true, 'Bot #3 is NOT reinstated on friendly pass catch');
            testAssert(dodgeballEliminatedTeam1.length === 1, 'Eliminated stack remains intact after friendly pass catch');

            // 8. Player Reinstatement: When Player was eliminated and teammate bot catches enemy ball
            player.isDead = true; // Player eliminated
            recordDodgeballElimination(player);
            testAssert(dodgeballEliminatedTeam1[dodgeballEliminatedTeam1.length - 1] === player, 'Player is at top of eliminated stack');

            bot2.angle = 0;
            bot2.isDashing = true;
            bot2.vx = 350;
            bot2.heldDodgeball = null;
            const bTusk = bot2.getTuskLine();
            const enemyBall4 = new Dodgeball(bTusk.tipX + 10, bTusk.tipY);
            enemyBall4.state = 'FIRED';
            enemyBall4.team = 2;
            enemyBall4.thrower = enemy1;
            enemyBall4.vx = -400;
            enemyBall4.vy = 0;
            dodgeballs.push(enemyBall4);

            updateDodgeballs(0.016);
            testAssert(bot2.heldDodgeball === enemyBall4, 'Bot #2 caught enemy possessed ball');
            testAssert(player.isDead === false, 'Player is reinstated when teammate bot catches enemy possessed ball');
            testAssert(player.health > 0, 'Reinstated player health restored');
            testAssert(entities.includes(player), 'Reinstated player is in entities');

            // 9. Enemy Team (Team 2) Reinstatement Parity
            const enemy2 = t2Members.find(e => e.jerseyNumber === 2);
            const enemy3 = t2Members.find(e => e.jerseyNumber === 3);
            const enemy4 = t2Members.find(e => e.jerseyNumber === 4);
            enemy2.invulnTimer = 0;
            enemy2.dodgeballPossessInvulnTimer = 0;
            enemy3.invulnTimer = 0;
            enemy3.dodgeballPossessInvulnTimer = 0;
            killWhaleWithHeadshot(enemy2, player);
            killWhaleWithHeadshot(enemy3, player);
            testAssert(dodgeballEliminatedTeam2.length === 3, 'Team 2 has 3 eliminated members (enemy1 from counter-kill, enemy2, enemy3)');
            testAssert(dodgeballEliminatedTeam2[dodgeballEliminatedTeam2.length - 1] === enemy3, 'Enemy #3 was last eliminated');

            enemy4.angle = Math.PI; // Facing West towards incoming ball
            enemy4.isDashing = true;
            enemy4.vx = -350;
            enemy4.invulnTimer = 0;
            enemy4.dodgeballPossessInvulnTimer = 0;
            enemy4.heldDodgeball = null;
            const eTusk = enemy4.getTuskLine();
            const team1Ball = new Dodgeball(eTusk.tipX - 10, eTusk.tipY);
            team1Ball.state = 'FIRED';
            team1Ball.team = 1; // Team 1 ball
            team1Ball.thrower = player;
            team1Ball.vx = 400;
            team1Ball.vy = 0;
            dodgeballs.push(team1Ball);

            updateDodgeballs(0.016);
            testAssert(enemy4.heldDodgeball === team1Ball, 'Enemy #4 caught Team 1 possessed ball');
            testAssert(enemy3.isDead === false, 'Enemy #3 (last eliminated on Team 2) is reinstated');
            testAssert(enemy2.isDead === true, 'Enemy #2 remains eliminated');
            testAssert(dodgeballEliminatedTeam2.length === 2, 'Team 2 eliminated stack reduced by 1');
        })();
        `, sandbox);

        // ================================================================
        // [Test 21AE: Hitting Idle Ball While Holding Ball Knocks Idle Ball Without Launching Whale]
        // ================================================================
        console.log('\n[Test 21AE: Hitting Idle Ball While Holding Ball Knocks Idle Ball Without Launching Whale]');
        vm.runInContext(`
        (() => {
            setGameMode('DODGEBALL');
            dodgeballs.length = 0;
            entities.length = 0;

            mouse = { x: 1000, y: 500 };
            camera = { x: 0, y: 0 };

            const testWhale = spawnDodgeballBot(500, 500, 1);
            testWhale.isPlayer = true;
            testWhale.isDodgeballAI = false;
            testWhale.angle = 0;
            testWhale.targetAngle = 0;
            testWhale.vx = 250;
            testWhale.vy = 0;
            testWhale.updateStats(false);
            testWhale.buildInitialSpine();

            const tLine = testWhale.getTuskLine();
            const held = new Dodgeball(tLine.tipX, tLine.tipY);
            held.attachTo(testWhale);

            const idle = new Dodgeball(tLine.tipX + 15, tLine.tipY);
            idle.state = 'NEUTRAL';
            idle.vx = 0;
            idle.vy = 0;

            dodgeballs.push(held);
            dodgeballs.push(idle);
            entities.push(testWhale);

            testAssert(testWhale.heldDodgeball === held, 'Whale successfully holds ball');
            testAssert(held.state === 'CARRIED', 'Held ball is CARRIED');
            testAssert(idle.state === 'NEUTRAL', 'Target ball is NEUTRAL');
            testAssert(idle.vx === 0 && idle.vy === 0, 'Target ball starts idle');

            // Frame 1: Whale hits idle ball
            updateDodgeballs(0.016);
            testWhale.update(0.016);

            testAssert(idle.vx >= 500, 'Idle ball is knocked forward with high velocity (vx: ' + idle.vx.toFixed(1) + ' >= 500)');
            testAssert(idle.x > tLine.tipX + held.radius, 'Idle ball separated in front of held ball');
            testAssert(held.state === 'CARRIED', 'Held ball remains CARRIED');
            testAssert(testWhale.heldDodgeball === held, 'Whale retains held dodgeball');
            testAssert(testWhale.isDashing === false, 'Whale did not trigger dash launch');
            testAssert(testWhale.vx < 350, 'Whale was not launched forwards (vx: ' + testWhale.vx.toFixed(1) + ' < 350)');

            // Multi-frame verification: whale continues swimming normally without catapult glitch
            for (let f = 2; f <= 15; f++) {
                updateDodgeballs(0.016);
                testWhale.update(0.016);
                testAssert(testWhale.isDashing === false, 'Whale remains non-dashing across frames');
                testAssert(testWhale.vx < 350, 'Whale vx remains in normal swimming range (frame ' + f + ': ' + testWhale.vx.toFixed(1) + ' < 350)');
            }
            testAssert(idle.x > testWhale.x + 120, 'Idle ball glided cleanly away from whale');

            // Test resolveBallCollisions carried vs neutral collision direct parity
            dodgeballs.length = 0;
            const carrierBot = spawnDodgeballBot(700, 500, 1);
            carrierBot.angle = 0;
            carrierBot.vx = 200;
            carrierBot.vy = 0;
            carrierBot.updateStats(false);
            carrierBot.buildInitialSpine();

            const cTusk = carrierBot.getTuskLine();
            const carriedBall = new Dodgeball(cTusk.tipX, cTusk.tipY);
            carriedBall.attachTo(carrierBot);

            const stationaryBall = new Dodgeball(cTusk.tipX + 20, cTusk.tipY);
            stationaryBall.state = 'NEUTRAL';
            stationaryBall.vx = 0;
            stationaryBall.vy = 0;

            dodgeballs.push(carriedBall);
            dodgeballs.push(stationaryBall);

            resolveBallCollisions();
            testAssert(stationaryBall.vx >= 500, 'resolveBallCollisions knocks idle ball when hit by carried ball (vx: ' + stationaryBall.vx.toFixed(1) + ' >= 500)');
            testAssert(carriedBall.state === 'CARRIED', 'Carried ball stays carried after ball-to-ball collision');
        })();
        `, sandbox);

        // ================================================================
        // [Test 21AF: Dodgeball Speedballs Do Not Collide With Teammates]
        // ================================================================
        console.log('\n[Test 21AF: Dodgeball Speedballs Do Not Collide With Teammates]');
        vm.runInContext(`
        (() => {
            setGameMode('DODGEBALL');
            dodgeballs.length = 0;
            entities.length = 0;

            // 1. Speedball passes cleanly through teammate body without colliding or applying impulse
            const allyBody = spawnDodgeballBot(800, 500, 1);
            allyBody.angle = 0;
            allyBody.vx = 0;
            allyBody.vy = 0;
            allyBody.invulnTimer = 0;
            allyBody.dodgeballPossessInvulnTimer = 0;
            allyBody.disorientTimer = 0;
            allyBody.updateStats(false);
            allyBody.buildInitialSpine();

            const shooter = spawnDodgeballBot(400, 500, 1);

            const sbBody = new Dodgeball(allyBody.x - 10, allyBody.y);
            sbBody.state = 'FIRED';
            sbBody.team = 1;
            sbBody.thrower = shooter;
            sbBody.throwerGraceTimer = 0;
            sbBody.vx = 1800; // >= 1400 -> speedBall
            sbBody.vy = 0;
            dodgeballs.push(sbBody);

            testAssert(sbBody.isSpeedBall === true, 'Fired ball has speedBall status');
            sbBody.update(0.016);

            testAssert(sbBody.state === 'FIRED', 'Speedball maintains FIRED state after overlapping teammate body');
            testAssert(sbBody.team === 1, 'Speedball keeps Team 1 ownership');
            testAssert(sbBody.isSpeedBall === true, 'Speedball keeps speedBall status');
            testAssert(sbBody.vx > 1700 && sbBody.vy === 0, 'Speedball keeps forward velocity without deflecting off teammate');
            testAssert(allyBody.isDead === false, 'Teammate is unharmed by friendly speedball');
            testAssert(allyBody.vx === 0 && allyBody.vy === 0, 'Teammate receives zero knockback impulse from friendly speedball');

            // 2. Speedball passes cleanly through teammate tusk & held ball without dazing or knocking held ball
            dodgeballs.length = 0;
            const allyTusk = spawnDodgeballBot(800, 700, 1);
            allyTusk.angle = Math.PI; // Facing incoming speedball
            allyTusk.vx = 0;
            allyTusk.vy = 0;
            allyTusk.invulnTimer = 0;
            allyTusk.dodgeballPossessInvulnTimer = 0;
            allyTusk.disorientTimer = 0;
            allyTusk.updateStats(false);
            allyTusk.buildInitialSpine();

            const allyHeld = new Dodgeball(allyTusk.x, allyTusk.y);
            allyHeld.attachTo(allyTusk);
            dodgeballs.push(allyHeld);

            const aTusk = allyTusk.getTuskLine();
            const sbTusk = new Dodgeball(aTusk.tipX - 10, aTusk.tipY);
            sbTusk.state = 'FIRED';
            sbTusk.team = 1;
            sbTusk.thrower = shooter;
            sbTusk.throwerGraceTimer = 0;
            sbTusk.vx = 2000;
            sbTusk.vy = 0;
            dodgeballs.push(sbTusk);

            updateDodgeballs(0.016);

            testAssert(sbTusk.state === 'FIRED', 'Speedball stays FIRED when overlapping teammate tusk and held ball');
            testAssert(sbTusk.isSpeedBall === true, 'Speedball keeps speedBall status after passing teammate tusk');
            testAssert(sbTusk.vx > 1900, 'Speedball velocity unaffected by teammate tusk/held ball');
            testAssert(allyTusk.disorientTimer === 0, 'Teammate is NOT dazed by friendly speedball');
            testAssert(allyTusk.heldDodgeball === allyHeld && allyHeld.state === 'CARRIED', 'Teammate keeps held dodgeball intact');
            testAssert(allyTusk.vx === 0 && allyTusk.vy === 0, 'Teammate receives zero tusk impulse from friendly speedball');

            // 3. Non-speedball fired shot STILL collides with teammate body and turns neutral
            dodgeballs.length = 0;
            const normalBall = new Dodgeball(allyBody.x - 10, allyBody.y);
            normalBall.state = 'FIRED';
            normalBall.team = 1;
            normalBall.thrower = shooter;
            normalBall.throwerGraceTimer = 0;
            normalBall.vx = 600; // < 1400 -> NOT speedBall
            normalBall.vy = 0;
            dodgeballs.push(normalBall);

            testAssert(normalBall.isSpeedBall === false, 'Slow fired ball is NOT a speedBall');
            normalBall.update(0.016);
            testAssert(normalBall.state === 'NEUTRAL', 'Non-speedball STILL collides with teammate and turns NEUTRAL');
            testAssert(normalBall.team === 0, 'Non-speedball team resets to 0 on teammate collision');

            // 4. Speedball STILL collides with ENEMY (Team 2) body and tusk
            dodgeballs.length = 0;
            const enemyWhale = spawnDodgeballBot(1200, 500, 2);
            enemyWhale.angle = Math.PI;
            enemyWhale.vx = 0;
            enemyWhale.vy = 0;
            enemyWhale.invulnTimer = 0;
            enemyWhale.dodgeballPossessInvulnTimer = 0;
            enemyWhale.updateStats(false);
            enemyWhale.buildInitialSpine();

            const enemySpeedBall = new Dodgeball(enemyWhale.nodes[1].x - 10, enemyWhale.nodes[1].y);
            enemySpeedBall.state = 'FIRED';
            enemySpeedBall.team = 1;
            enemySpeedBall.thrower = shooter;
            enemySpeedBall.vx = 1800;
            enemySpeedBall.vy = 0;
            dodgeballs.push(enemySpeedBall);

            enemySpeedBall.update(0.016);
            testAssert(enemyWhale.isDead === true, 'Speedball STILL eliminates enemy whale on contact');
            testAssert(enemySpeedBall.state === 'NEUTRAL', 'Speedball turns NEUTRAL after hitting enemy whale');

            // 5. AI trajectory check ignores teammates when shooter holds a speedball charge
            entities.length = 0;
            dodgeballs.length = 0;
            const aiShooter = spawnDodgeballBot(500, 500, 1);
            aiShooter.invulnTimer = 0;
            const aiAlly = spawnDodgeballBot(900, 500, 1);
            aiAlly.invulnTimer = 0;
            const aiEnemy = spawnDodgeballBot(1500, 500, 2);
            aiEnemy.invulnTimer = 0;

            testAssert(AIDodgeball.isShotTrajectoryBlocked(500, 500, 1500, 500, aiShooter, 2200, 1320) === true, 'Without charged speedBall, teammate blocks AI shot trajectory');

            const chargedBall = new Dodgeball(500, 500);
            chargedBall.attachTo(aiShooter);
            chargedBall.spinCharge = 0.90; // >= 0.75 / launch speed >= 1400 -> speedBall
            dodgeballs.push(chargedBall);
            testAssert(AIDodgeball.isShotTrajectoryBlocked(500, 500, 1500, 500, aiShooter, 2200, 1320) === false, 'With charged speedBall, teammate does NOT block AI shot trajectory');
        })();
        `, sandbox);

        // ================================================================
        // [Test 21AG: Dodgeball Speedball Afterimage & Gray Brush/Scrape Collision FX]
        // ================================================================

        // ================================================================
        // [Test 21AH: Controller Dodgeball Reticle Viewport Screen Clamping]
        // ================================================================
        vm.runInContext(`
        (() => {
            const prevControlMode = controlMode;
            const prevPlayer = player;
            const prevEntities = entities;
            const prevNavDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
            const viewW = 1280;
            const viewH = 720;
            const margin = 16.5;
            try {
                controlMode = 'advanced';
                const p = new Narwhal(true, 0, 0, 'ClampTest', 'DEFAULT', false, 1);
                p.isPlayer = true;
                p.isDead = false;
                player = p;
                entities = [p];
                const b = new Dodgeball(p.x, p.y);
                b.attachTo(p);
                b.spinCharge = 0.90; // Include Red-tier jiggle to confirm even jiggle stays clamped
                b.reticleAnimElapsed = 0.35;

                const cam = { x: 0, y: 0, zoom: 1.0, width: viewW, height: viewH };
                const cases = [
                    { label: 'left',   px: 15,        py: viewH * 0.5, ax: -1, ay: 0 },
                    { label: 'right',  px: viewW - 15, py: viewH * 0.5, ax:  1, ay: 0 },
                    { label: 'top',    px: viewW * 0.5, py: 15,        ax:  0, ay: -1 },
                    { label: 'bottom', px: viewW * 0.5, py: viewH - 15, ax:  0, ay:  1 }
                ];

                for (let i = 0; i < cases.length; i++) {
                    const c = cases[i];
                    p.x = c.px;
                    p.y = c.py;
                    p.angle = Math.atan2(c.ay, c.ax);
                    Object.defineProperty(globalThis, 'navigator', {
                        value: { getGamepads: () => [{ index: 0, connected: true, axes: [0, 0, c.ax, c.ay], buttons: [] }] },
                        configurable: true
                    });
                    InputManager.poll(0.016);
                    const ret = getDodgeballReticleState(cam, b, viewW, viewH);
                    testAssert(
                        ret !== null
                        && ret.rawMouseX >= margin && ret.rawMouseX <= viewW - margin
                        && ret.rawMouseY >= margin && ret.rawMouseY <= viewH - margin,
                        'Controller reticle anchor clamped within viewport bounds near ' + c.label + ' edge'
                    );
                    testAssert(
                        ret !== null
                        && ret.cx >= margin && ret.cx <= viewW - margin
                        && ret.cy >= margin && ret.cy <= viewH - margin,
                        'Controller reticle final rendered (cx, cy) clamped within viewport bounds near ' + c.label + ' edge (even with jiggle)'
                    );
                }
            } finally {
                InputManager.reset();
                controlMode = prevControlMode;
                player = prevPlayer;
                entities = prevEntities;
                if (prevNavDesc) Object.defineProperty(globalThis, 'navigator', prevNavDesc);
            }
        })();
        `, sandbox);

        // ================================================================
        // [Test 21AI: Game Cursor Hue Sync with Direction Arrow]
        // ================================================================
        if (typeof sandbox.PixiOverlayManager === 'undefined') {
            vm.runInContext(fs.readFileSync(path.join(rootDir, 'js/pixi/pixi_overlay_manager.js'), 'utf8'), sandbox, { filename: 'js/pixi/pixi_overlay_manager.js' });
        }
        vm.runInContext(`
        (() => {
            const prevPlayer = player;
            const prevEntities = entities;
            const prevRenderer = typeof rendererPixi !== 'undefined' ? rendererPixi : undefined;
            const prevNav21AI = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
            try {
                Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [] }, configurable: true });
                InputManager.reset();
                InputManager.poll(0.016);
                const om = new PixiOverlayManager();
                const p = new Narwhal(true, 400, 400, 'HueSync', 'DEFAULT', false, 1);
                p.isPlayer = true;
                p.isDead = false;
                p.color = '#e53935';
                player = p;
                entities = [p];
                rendererPixi = { overlayManager: om };
                const b = new Dodgeball(p.x, p.y);
                b.attachTo(p);
                b.spinCharge = 0.70;
                const cam = { x: 0, y: 0, zoom: 1.0, width: 1280, height: 720 };
                mouse.x = 800; mouse.y = 400;
                const expectedRed = om._resolveWhaleArrowColorHex(p);
                const retRed = getDodgeballReticleState(cam, b, 1280, 720);
                testAssert(retRed && retRed.cursorColorHex === expectedRed,
                    'Dodgeball cursor hue matches _resolveWhaleArrowColorHex(player) for #e53935');

                // Change team/skin color -> cursor hue updates automatically from single source of truth
                p.color = '#00acc1';
                const expectedCyan = om._resolveWhaleArrowColorHex(p);
                const retCyan = getDodgeballReticleState(cam, b, 1280, 720);
                testAssert(retCyan && retCyan.cursorColorHex === expectedCyan && expectedCyan !== expectedRed,
                    'Dodgeball cursor hue updates dynamically when player color changes');

                // Verify Pixi vector fallback tints cursor arcs & arrowheads with cursorColorHex
                const fillCols = [];
                const mockG = {
                    lineStyle: () => {},
                    beginFill: (col) => { fillCols.push(col); },
                    endFill: () => {},
                    moveTo: () => {},
                    lineTo: () => {},
                    arc: () => {},
                    drawPolygon: () => {}
                };
                renderPixiDodgeballReticle(mockG, cam, 1280, 720);
                testAssert(fillCols.includes(expectedCyan) && fillCols.includes(0x000000),
                    'renderPixiDodgeballReticle fills cursor arrow/arcs with arrow hue and preserves black outline');
            } finally {
                player = prevPlayer;
                entities = prevEntities;
                rendererPixi = prevRenderer;
                if (prevNav21AI) Object.defineProperty(globalThis, 'navigator', prevNav21AI);
            }
        })();
        `, sandbox);
}

module.exports = registerTests;
if (require.main === module) runUnitFixesModules([registerTests], 'tests/unit/dodgeball_reticle_and_catch.test.js');
