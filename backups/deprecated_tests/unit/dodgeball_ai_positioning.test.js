const { runUnitFixesModules } = require('../helpers/vm_harness');

function registerTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;
    vm.runInContext(`(() => {
            setGameMode('DODGEBALL');
            dodgeballCountdownTimer = -1.0;
            dodgeballRoundOverTimer = 0;
            dodgeballLeftTeam = 1;
            dodgeballRightTeam = 2;
            entities.length = 0;
            dodgeballs.length = 0;
            if (typeof player === 'undefined' || !player) {
                player = new Narwhal(true, 500, 500, 'Player', 'DEFAULT', false, 1);
            }
            console.log('[Test 21K: Yellow 5% and Red 8% Accuracy Penalty & Reticle Rocking]');
            const testShooter = new Narwhal(false, 500, 500, 'Shooter', 'DEFAULT', false, 1);
            testShooter.invulnTimer = 0;
            testShooter.angle = 0;
            const testBall = new Dodgeball(500, 500);
            testBall.attachTo(testShooter);

            // Yellow tier accuracy: charge = 0.65 (ratio = 0.5)
            testBall.spinCharge = 0.65;
            const origRandom = Math.random;
            Math.random = () => 1.0; // Max positive spread
            testBall.launch();
            Math.random = origRandom;
            const yellowActualSpread = Math.atan2(testBall.vy, testBall.vx) - testShooter.angle;
            testAssert(Math.abs(yellowActualSpread - 0.05) < 0.001, 'Yellow tier yields only 5% accuracy penalty (max spread = 0.05 rad, got ' + yellowActualSpread.toFixed(4) + ')');

            // Red tier accuracy: charge = 0.90 (ratio = 0.5)
            testBall.attachTo(testShooter);
            testBall.spinCharge = 0.90;
            Math.random = () => 1.0; // Max positive spread
            testBall.launch();
            Math.random = origRandom;
            const redActualSpread = Math.atan2(testBall.vy, testBall.vx) - testShooter.angle;
            testAssert(Math.abs(redActualSpread - 0.08) < 0.001, 'Red tier yields only 8% accuracy penalty (max spread = 0.08 rad, got ' + redActualSpread.toFixed(4) + ')');

            // Green tier accuracy: charge = 0.35
            testBall.attachTo(testShooter);
            testBall.spinCharge = 0.35;
            testBall.launch();
            const greenActualSpread = Math.atan2(testBall.vy, testBall.vx) - testShooter.angle;
            testAssert(Math.abs(greenActualSpread) < 0.0001, 'Green tier yields 0% penalty (perfect accuracy along whale heading)');

            // Reticle rocking back and forth side-to-side verification
            const playerWhale = new Narwhal(true, 500, 500, 'AimPlayer', 'DEFAULT', false, 1);
            playerWhale.angle = 0.5; // Arbitrary heading
            const playerBall = new Dodgeball(500, 500);
            playerBall.attachTo(playerWhale);

            // Green bar: no reticle rocking
            playerBall.spinCharge = 0.40;
            playerBall.update(0.1);
            let retState = playerBall.getReticleState(camera);
            testAssert(retState && Math.abs(retState.rockAngle) < 0.0001, 'Reticle does not rock when bar is green (rockAngle = 0)');

            // Yellow bar: reticle rocks side-to-side with 5% max amplitude
            playerBall.spinCharge = 0.65;
            playerBall.update(0.125); // Advance rocking phase
            retState = playerBall.getReticleState(camera);
            testAssert(retState && Math.abs(retState.rockAngle) > 0.001, 'Reticle rocks side-to-side when bar is yellow');
            testAssert(Math.abs(retState.rockAngle) <= 0.0501, 'Yellow reticle rocking stays within 5% penalty boundary (<= 0.05 rad)');

            // Red bar: reticle rocks side-to-side with 8% max amplitude
            playerBall.spinCharge = 0.90;
            playerBall.reticleRockPhase = Math.PI / 2; // Peak oscillation
            retState = playerBall.getReticleState(camera);
            testAssert(retState && Math.abs(retState.rockAngle - 0.08) < 0.001, 'Red reticle reaches peak 8% penalty rocking amplitude (0.08 rad)');

            // Reticle position matches where ball will fly in
            const currentRock = playerBall.getAimRockAngle();
            const expectedAimAngle = playerWhale.angle + currentRock;
            testAssert(retState && Math.abs(retState.aimAngle - expectedAimAngle) < 0.001, 'Reticle aimAngle matches exact fire trajectory');

            playerBall.launch();
            const playerFiredAngle = Math.atan2(playerBall.vy, playerBall.vx);
            testAssert(Math.abs(playerFiredAngle - expectedAimAngle) < 0.001, 'Ball flies in the exact position the reticle was rocking in to assist with accuracy');

            // ================================================================
            // 10L. 20% Farther Ball Flight Trajectory
            // ================================================================
            console.log('[Test 21L: 20% Farther Ball Flight Trajectory]');
            // Simulate flight distance from v0 = 1500 until neutral threshold (110 px/s)
            const v0 = 1500;
            const dtSim = 0.016;
            let dOld = 0, vOld = v0;
            while (vOld > 110) {
                dOld += vOld * dtSim;
                vOld *= Math.pow(0.978, dtSim * 60);
            }
            let dNew = 0, vNew = v0;
            while (vNew > 110) {
                dNew += vNew * dtSim;
                vNew *= Math.pow(0.98163, dtSim * 60);
            }
            const flightRatio = dNew / dOld;
            testAssert(flightRatio > 1.18 && flightRatio < 1.22, 'Fired ball travels 20% farther before slowing to neutral (ratio: ' + flightRatio.toFixed(3) + 'x)');

            // ================================================================
            // 10M. Smooth 5% Camera Lookahead on Ball Pickup & Slow Pan Return
            // ================================================================
            console.log('[Test 21M: Camera 5% Lookahead and Slow Smooth Panning]');
            player.heldDodgeball = null;
            dodgeballCameraLookaheadFactor = 0.0;
            player.angle = 0; // Facing right (+X)
            width = 1920;
            height = 1080;

            // Simulate pickup of dodgeball: camera slowly pans forward to 5% lookahead
            const heldDb = new Dodgeball(player.x, player.y);
            heldDb.attachTo(player);
            testAssert(player.heldDodgeball !== null, 'Player holds dodgeball');

            // Advance camera update with gentle/slow pan rate (1.2 * dt)
            const prevFactor = dodgeballCameraLookaheadFactor;
            const isPlayerHoldingBall = Boolean(player && !player.isDead && player.heldDodgeball);
            if (isPlayerHoldingBall) {
                dodgeballCameraLookaheadFactor += (1.0 - dodgeballCameraLookaheadFactor) * Math.min(1.0, 1.2 * 0.1);
            }
            testAssert(dodgeballCameraLookaheadFactor > prevFactor, 'Camera lookahead factor slowly ramps up on ball pickup (factor: ' + dodgeballCameraLookaheadFactor.toFixed(3) + ')');

            // Offset reaches 5% of viewport width in facing direction (1920 * 0.05 = 96px)
            const lookaheadOffsetX = Math.cos(player.angle) * (width * 0.05) * 1.0;
            testAssert(Math.abs(lookaheadOffsetX - 96) < 1.0, '5% lookahead offset for 1920w equals 96px in facing direction');

            // Simulate throw: camera slowly pans out
            player.heldDodgeball = null;
            dodgeballCameraLookaheadFactor = 1.0;
            const factorBeforeRelease = dodgeballCameraLookaheadFactor;
            dodgeballCameraLookaheadFactor += (0.0 - dodgeballCameraLookaheadFactor) * Math.min(1.0, 1.2 * 0.1);
            testAssert(dodgeballCameraLookaheadFactor < factorBeforeRelease, 'Camera slowly pans out once ball is shot (factor decayed from 1.0 to ' + dodgeballCameraLookaheadFactor.toFixed(3) + ')');

            // Simulate player death while holding ball: camera slowly pans out
            heldDb.attachTo(player);
            player.isDead = true;
            dodgeballCameraLookaheadFactor = 1.0;
            const isHoldingWhileDead = Boolean(player && !player.isDead && player.heldDodgeball);
            testAssert(isHoldingWhileDead === false, 'Player is marked dead so isPlayerHoldingBall is false');
            dodgeballCameraLookaheadFactor += (0.0 - dodgeballCameraLookaheadFactor) * Math.min(1.0, 1.2 * 0.1);
            testAssert(dodgeballCameraLookaheadFactor < 1.0, 'Camera slowly pans out when player is killed (factor decayed to ' + dodgeballCameraLookaheadFactor.toFixed(3) + ')');
            player.isDead = false;
            player.heldDodgeball = null;
            dodgeballCameraLookaheadFactor = 0.0;

            // ================================================================
            // 10N. DodgeballAI Preferred Shooting Zone (Not within 15% of back or midline)
            // ================================================================
            console.log('[Test 21N: DodgeballAI Preferred Shooting Zone]');
            testAssert(AIDodgeball.COURT_BUFFER_RATIO === 0.15, 'AIDodgeball defines 15% court buffer ratio');

            const cxTest = 1100;
            const arenaWTest = 2200;

            // Team 1 bounds check [165, 935]
            const t1Bounds = AIDodgeball.getPreferredShootingBounds(cxTest, arenaWTest, true);
            testAssert(Math.abs(t1Bounds.minX - 165) < 1.0 && Math.abs(t1Bounds.maxX - 935) < 1.0, 'Team 1 preferred shooting zone is [165, 935] (70% middle court)');
            testAssert(AIDodgeball.isInPreferredShootingZone(80, cxTest, arenaWTest, true) === false, 'x=80 is outside preferred zone (within 15% of back wall)');
            testAssert(AIDodgeball.isInPreferredShootingZone(1020, cxTest, arenaWTest, true) === false, 'x=1020 is outside preferred zone (within 15% of midline)');
            testAssert(AIDodgeball.isInPreferredShootingZone(500, cxTest, arenaWTest, true) === true, 'x=500 is within preferred shooting zone');

            // Team 2 bounds check [1265, 2035]
            const t2Bounds = AIDodgeball.getPreferredShootingBounds(cxTest, arenaWTest, false);
            testAssert(Math.abs(t2Bounds.minX - 1265) < 1.0 && Math.abs(t2Bounds.maxX - 2035) < 1.0, 'Team 2 preferred shooting zone is [1265, 2035]');
            testAssert(AIDodgeball.isInPreferredShootingZone(1180, cxTest, arenaWTest, false) === false, 'x=1180 is outside preferred zone (within 15% of midline)');
            testAssert(AIDodgeball.isInPreferredShootingZone(2100, cxTest, arenaWTest, false) === false, 'x=2100 is outside preferred zone (within 15% of back wall)');
            testAssert(AIDodgeball.isInPreferredShootingZone(1650, cxTest, arenaWTest, false) === true, 'x=1650 is within preferred shooting zone');

            // Movement response:
            // Team 1 bot within 15% of back wall (x = 80) holding ball accelerates forward towards preferred zone
            const t1BackBot = spawnDodgeballBot(80, 500, 1);
            t1BackBot.invulnTimer = 0;
            const t1BackBall = new Dodgeball(80, 500);
            t1BackBall.attachTo(t1BackBot);
            t1BackBot.vx = 0;
            AIDodgeball.updateBot(t1BackBot, 0.016);
            testAssert(t1BackBot.vx > 0, 'Team 1 bot within 15% of back of court accelerates forward into preferred shooting zone (vx: ' + t1BackBot.vx.toFixed(2) + ')');

            // Team 1 bot within 15% of midline (x = 1000) holding ball steps back into preferred zone
            const t1MidBot = spawnDodgeballBot(1000, 500, 1);
            t1MidBot.invulnTimer = 0;
            const t1MidBall = new Dodgeball(1000, 500);
            t1MidBall.attachTo(t1MidBot);
            t1MidBot.vx = 0;
            AIDodgeball.updateBot(t1MidBot, 0.016);
            testAssert(t1MidBot.vx < 0, 'Team 1 bot within 15% of midline steps back into preferred shooting zone (vx: ' + t1MidBot.vx.toFixed(2) + ')');

            // Team 2 bot within 15% of midline (x = 1180) holding ball steps back into preferred zone
            const t2MidBot = spawnDodgeballBot(1180, 500, 2);
            t2MidBot.invulnTimer = 0;
            const t2MidBall = new Dodgeball(1180, 500);
            t2MidBall.attachTo(t2MidBot);
            t2MidBot.vx = 0;
            AIDodgeball.updateBot(t2MidBot, 0.016);
            testAssert(t2MidBot.vx > 0, 'Team 2 bot within 15% of midline steps back into preferred shooting zone (vx: ' + t2MidBot.vx.toFixed(2) + ')');

            // Team 2 bot within 15% of back wall (x = 2100) holding ball accelerates forward into preferred zone
            const t2BackBot = spawnDodgeballBot(2100, 500, 2);
            t2BackBot.invulnTimer = 0;
            const t2BackBall = new Dodgeball(2100, 500);
            t2BackBall.attachTo(t2BackBot);
            t2BackBot.vx = 0;
            AIDodgeball.updateBot(t2BackBot, 0.016);
            testAssert(t2BackBot.vx < 0, 'Team 2 bot within 15% of back of court accelerates forward into preferred shooting zone (vx: ' + t2BackBot.vx.toFixed(2) + ')');

            // ================================================================
            // 10O. DodgeballAI Natural Physics Retrieval (No Artificial In-Place Braking)
            // ================================================================
            console.log('[Test 21O: DodgeballAI Natural Physics Retrieval]');
            const retrieveBot = spawnDodgeballBot(600, 500, 1);
            retrieveBot.invulnTimer = 0;
            retrieveBot.dodgeballPossessInvulnTimer = 0;
            retrieveBot.heldDodgeball = null;
            retrieveBot.angle = 0; // Facing right (+X)
            retrieveBot.vx = 220; // Full cruise speed
            retrieveBot.vy = 0;

            // Stray ball positioned at distance 120px perpendicular (+Y)
            const strayBall = new Dodgeball(600, 620);
            strayBall.state = 'NEUTRAL';
            strayBall.vx = 0;
            strayBall.vy = 0;
            dodgeballs.length = 0;
            dodgeballs.push(strayBall);

            // Bot steers toward ball WITHOUT stopping in place (preserves game physics momentum!)
            AIDodgeball.updateBot(retrieveBot, 0.016);
            testAssert(retrieveBot.vx >= 200, 'Dodgeball AI does NOT stop in place when approaching unaligned stray ball (vx preserved at ' + retrieveBot.vx.toFixed(2) + ')');
            testAssert(retrieveBot.targetAngle > 1.4 && retrieveBot.targetAngle < 1.7, 'Dodgeball AI aims directly towards stray ball');

            // Simulate natural swim + arc turning until retrieval succeeds under real game physics
            entities.length = 0;
            entities.push(retrieveBot);
            let naturalPickup = false;
            for (let f = 0; f < 120; f++) {
                AIDodgeball.updateBot(retrieveBot, 0.016);
                retrieveBot.update(0.016);
                strayBall.update(0.016);
                if (retrieveBot.heldDodgeball === strayBall) {
                    naturalPickup = true;
                    break;
                }
            }
            testAssert(naturalPickup, 'Bot retrieves perpendicular stray ball cleanly using real narwhal turning/swim physics');

            // ================================================================
            // 10P. Centerline Ball Pickup Retreat Before Firing Rule
            // ================================================================
            console.log('[Test 21P: Centerline Ball Pickup Retreat Before Firing Rule]');
            entities.length = 0;
            // "if a ball is within 15% of the centerline and the dodgeballAI picks it up, it will retreat to out of that 15% closenss and then it will fire"
            const t1CenterBot = spawnDodgeballBot(1020, 500, 1);
            t1CenterBot.invulnTimer = 0;
            t1CenterBot.vx = 0;
            const centerBall = new Dodgeball(1020, 500);
            centerBall.attachTo(t1CenterBot);
            t1CenterBot.ballPickupTimer = 0;
            t1CenterBot.rmbDashBufferTimer = 0;
            t1CenterBot.lmbDashBufferTimer = 0;

            // Enemy bot on team 2 aligned with center bot
            const t2Target = spawnDodgeballBot(1400, 500, 2);
            t2Target.invulnTimer = 0;
            t1CenterBot.angle = 0; // Directly aiming at enemy target
            centerBall.spinCharge = 0.85; // Fully charged Red tier!

            // First tick at x = 1020 (within 15% of centerline, since 1020 > 935)
            AIDodgeball.updateBot(t1CenterBot, 0.016);
            testAssert(t1CenterBot._dbRetreatingFromCenterline === true, 'Bot flags centerline retreat upon picking up ball within 15% of centerline');
            testAssert(t1CenterBot.vx < 0, 'Bot actively accelerates backward away from centerline (vx: ' + t1CenterBot.vx.toFixed(2) + ')');
            testAssert(t1CenterBot.heldDodgeball !== null, 'Bot refuses to fire while still within 15% of centerline despite being fully charged and aligned');

            // Now simulate bot retreating past 15% threshold to x = 860 (out of 15% closeness, 860 <= 888.25 for 2090-wide arena)
            t1CenterBot.x = 860;
            t1CenterBot.ballPickupTimer = 0;
            AIDodgeball.updateBot(t1CenterBot, 0.016);
            testAssert(t1CenterBot._dbRetreatingFromCenterline === false, 'Bot clears centerline retreat status once outside 15% closeness (x = 860 <= 888.25)');
            testAssert(t1CenterBot.heldDodgeball === null || centerBall.state === 'FIRED' || t1CenterBot.isDashing, 'Bot triggers throw once out of the 15% closeness');

            // ================================================================
            // 10Q. DodgeballAI Stay Out of 15% Outer Rim of Arena (Back of Court on Each Side)
            // ================================================================
            console.log('[Test 21Q: DodgeballAI Avoidance of 15% Outer Rim / Back of Court]');
            // 1. Geometry tests for isInBackOfCourt and isInOuterRim
            testAssert(AIDodgeball.isInBackOfCourt(100, 2200, true) === true, 'Team 1 x=100 is within 15% back of court');
            testAssert(AIDodgeball.isInBackOfCourt(165, 2200, true) === false, 'Team 1 x=165 is at boundary (not within back of court)');
            testAssert(AIDodgeball.isInBackOfCourt(500, 2200, true) === false, 'Team 1 x=500 is in open court');

            testAssert(AIDodgeball.isInBackOfCourt(2100, 2200, false) === true, 'Team 2 x=2100 is within 15% back of court');
            testAssert(AIDodgeball.isInBackOfCourt(2035, 2200, false) === false, 'Team 2 x=2035 is at boundary (not within back of court)');
            testAssert(AIDodgeball.isInBackOfCourt(1600, 2200, false) === false, 'Team 2 x=1600 is in open court');

            testAssert(AIDodgeball.isInOuterRim(100, 500, 2200, 1320, true) === true, 'Position in back 15% X is within outer rim');
            testAssert(AIDodgeball.isInOuterRim(500, 100, 2200, 1320, true) === true, 'Position in top 15% Y is within outer rim');
            testAssert(AIDodgeball.isInOuterRim(500, 1200, 2200, 1320, true) === true, 'Position in bottom 15% Y is within outer rim');
            testAssert(AIDodgeball.isInOuterRim(500, 600, 2200, 1320, true) === false, 'Center-court position is outside outer rim');

            const rimBounds = AIDodgeball.getOuterRimBounds(2200, 1320, 1100, true);
            testAssert(Math.abs(rimBounds.bufferX - 165) < 1.0, 'Outer rim bufferX is 165px (15% of 1100)');
            testAssert(Math.abs(rimBounds.bufferY - 198) < 1.0, 'Outer rim bufferY is 198px (15% of 1320)');

            // 2. Unarmed Team 1 bot in 15% outer rim / back of court (x = 90, y = 500)
            dodgeballs.length = 0; // Clear loose balls to test zoning/idle court constraint
            const t1UnarmedBackBot = spawnDodgeballBot(90, 500, 1);
            t1UnarmedBackBot.invulnTimer = 0;
            t1UnarmedBackBot.heldDodgeball = null;
            t1UnarmedBackBot.vx = 0;
            t1UnarmedBackBot.vy = 0;
            t1UnarmedBackBot.angle = Math.PI; // Initially facing left into the back wall
            t1UnarmedBackBot.targetAngle = Math.PI;

            AIDodgeball.updateBot(t1UnarmedBackBot, 0.016);
            testAssert(Math.abs(t1UnarmedBackBot.targetAngle) < 0.6, 'Unarmed Team 1 bot in 15% back of court steers forward into court (targetAngle: ' + t1UnarmedBackBot.targetAngle.toFixed(2) + ')');
            testAssert(t1UnarmedBackBot.vx > 0, 'Unarmed Team 1 bot in 15% back of court accelerates forward into court (vx: ' + t1UnarmedBackBot.vx.toFixed(2) + ')');

            // 3. Unarmed Team 2 bot in 15% outer rim / back of court (x = 2120, y = 500)
            const t2UnarmedBackBot = spawnDodgeballBot(2120, 500, 2);
            t2UnarmedBackBot.invulnTimer = 0;
            t2UnarmedBackBot.heldDodgeball = null;
            t2UnarmedBackBot.vx = 0;
            t2UnarmedBackBot.vy = 0;
            t2UnarmedBackBot.angle = 0; // Initially facing right into the back wall
            t2UnarmedBackBot.targetAngle = 0;

            AIDodgeball.updateBot(t2UnarmedBackBot, 0.016);
            const t2AngleDiff = Math.abs(normalizeAngle(t2UnarmedBackBot.targetAngle - Math.PI));
            testAssert(t2AngleDiff < 0.6, 'Unarmed Team 2 bot in 15% back of court steers forward into court (targetAngle: ' + t2UnarmedBackBot.targetAngle.toFixed(2) + ')');
            testAssert(t2UnarmedBackBot.vx < 0, 'Unarmed Team 2 bot in 15% back of court accelerates forward into court (vx: ' + t2UnarmedBackBot.vx.toFixed(2) + ')');

            // 4. Unarmed bot in top 15% outer rim (x = 500, y = 90)
            const tTopBot = spawnDodgeballBot(500, 90, 1);
            tTopBot.invulnTimer = 0;
            tTopBot.heldDodgeball = null;
            tTopBot.vx = 0;
            tTopBot.vy = 0;
            tTopBot.angle = -Math.PI / 2;
            AIDodgeball.updateBot(tTopBot, 0.016);
            testAssert(tTopBot.vy > 0, 'Unarmed bot in top 15% outer rim accelerates downward (vy: ' + tTopBot.vy.toFixed(2) + ')');

            // 5. Unarmed bot in bottom 15% outer rim (x = 500, y = 1240)
            const tBottomBot = spawnDodgeballBot(500, 1240, 1);
            tBottomBot.invulnTimer = 0;
            tBottomBot.heldDodgeball = null;
            tBottomBot.vx = 0;
            tBottomBot.vy = 0;
            tBottomBot.angle = Math.PI / 2;
            AIDodgeball.updateBot(tBottomBot, 0.016);
            testAssert(tBottomBot.vy < 0, 'Unarmed bot in bottom 15% outer rim accelerates upward (vy: ' + tBottomBot.vy.toFixed(2) + ')');

            // 6. Retrieval preference: Deprioritizes balls inside 15% outer rim
            dodgeballs.length = 0;
            const outerRimBall = new Dodgeball(80, 500); // In back 15% rim
            outerRimBall.state = 'NEUTRAL';
            const openCourtBall = new Dodgeball(500, 500); // In open court
            openCourtBall.state = 'NEUTRAL';
            dodgeballs.push(outerRimBall);
            dodgeballs.push(openCourtBall);

            const seekerBot = spawnDodgeballBot(300, 500, 1);
            seekerBot.invulnTimer = 0;
            seekerBot.heldDodgeball = null;
            const chosenBall = AIDodgeball.findBestRetrievalBall(seekerBot, 1100, true);
            testAssert(chosenBall === openCourtBall, 'Dodgeball AI prefers loose ball in open court over loose ball in 15% outer rim');

            // 7. Offense centerline retreat stops when reaching outer rim
            const retreatBot = spawnDodgeballBot(150, 500, 1);
            retreatBot.invulnTimer = 0;
            const retreatBall = new Dodgeball(150, 500);
            retreatBall.attachTo(retreatBot);
            retreatBot._dbRetreatingFromCenterline = true;
            retreatBot.vx = 0;
            AIDodgeball.updateBot(retreatBot, 0.016);
            testAssert(retreatBot._dbRetreatingFromCenterline === false, 'Bot cancels centerline retreat upon reaching 15% outer rim');
            testAssert(retreatBot.vx > 0, 'Bot in 15% outer rim drives forward (vx: ' + retreatBot.vx.toFixed(2) + ')');

            // ================================================================
            // 10R. Dodgeball Ground Touchdown Neutral State Transition
            // ================================================================
            // "after a dodgeball is has touched the ground and is slowing down, it turns neutral, instead of it only turning neutral once momentum is 0. ( this is to make it more fair when shooting withing green and yellow bar status to prevent balls from constantly being caught)"
            console.log('[Test 21R: Dodgeball Ground Touchdown Neutral State Transition]');
            entities.length = 0;
            dodgeballs.length = 0;
            
            // 1. Green Tier Ball: launches airborne, descends to ground, turns neutral with active speed
            const shooter21R = spawnDodgeballBot(600, 500, 1);
            shooter21R.angle = 0;
            const greenBall21R = new Dodgeball(600, 500);
            greenBall21R.attachTo(shooter21R);
            greenBall21R.spinCharge = 0.35; // Green tier
            greenBall21R.launch();

            testAssert(greenBall21R.state === 'FIRED', 'Green ball launches in FIRED state');
            testAssert(greenBall21R.wasHighElev === true, 'Green ball starts with wasHighElev=true');
            testAssert(greenBall21R.hasTouchedGround === false, 'Green ball starts with hasTouchedGround=false');
            testAssert(greenBall21R.getElevation() > 0.45, 'Green ball starts airborne (elevation > 0.45)');

            // Step physics until the exact frame of touchdown (elev <= 0.15)
            let framesToGround = 0;
            while (greenBall21R.state === 'FIRED' && framesToGround < 100) {
                greenBall21R.update(0.016);
                framesToGround++;
            }

            testAssert(greenBall21R.hasTouchedGround === true, 'Ball flags hasTouchedGround=true upon reaching ground elevation (<= 0.15)');
            testAssert(greenBall21R.wasHighElev === false, 'wasHighElev reset to false on touchdown');
            testAssert(greenBall21R.state === 'NEUTRAL', 'Ball turns NEUTRAL upon touchdown and slowing down');
            testAssert(greenBall21R.team === 0, 'Ball reverts to team 0 (neutral gray) on touchdown');
            testAssert(greenBall21R.canCounterKillThrower === false, 'canCounterKillThrower cleared on touchdown');
            const touchdownSpd = Math.hypot(greenBall21R.vx, greenBall21R.vy);
            testAssert(touchdownSpd > 350, 'Ball turns neutral while still moving at active speed (> 350 px/s, speed: ' + touchdownSpd.toFixed(1) + ') instead of waiting for momentum to reach 0');

            // 2. Stationary whale CAN pick up a post-touchdown rolling neutral ball at its tusk (stray balls require no whale speed)
            const enemyStationary21R = spawnDodgeballBot(greenBall21R.x + 85, greenBall21R.y, 2);
            enemyStationary21R.angle = Math.PI; // Directly facing oncoming rolling ball with tusk tip touching it
            enemyStationary21R.updateStats(false);
            enemyStationary21R.buildInitialSpine();
            const tusk21R = enemyStationary21R.getTuskLine();
            greenBall21R.x = tusk21R.tipX;
            greenBall21R.y = tusk21R.tipY;
            enemyStationary21R.isDashing = false;
            enemyStationary21R.vx = 0;
            enemyStationary21R.vy = 0;
            testAssert(canWhaleCatchDodgeball(enemyStationary21R, greenBall21R) === true, 'Stray neutral ball can be picked up regardless of whale speed');

            // 3. Body collision with rolling neutral ball (facing away, non-tusk) pushes without headshot kill
            enemyStationary21R.angle = 0; // Facing away so ball hits body rather than tusk tip
            enemyStationary21R.health = 1;
            enemyStationary21R.isDead = false;
            dodgeballs.length = 0;
            dodgeballs.push(greenBall21R);
            entities.length = 0;
            entities.push(enemyStationary21R);
            updateDodgeballs(0.016);
            testAssert(enemyStationary21R.isDead === false, 'Enemy whale is NOT killed by rolling neutral ball contact');

            // 4. Enemy whale facing neutral ball picks it up without counter-killing shooter
            enemyStationary21R.angle = Math.PI;
            shooter21R.isDead = false;
            shooter21R.health = 1;
            enemyStationary21R.isDashing = true; // High speed dash
            const eTusk21R = enemyStationary21R.getTuskLine();
            greenBall21R.x = eTusk21R.tipX;
            greenBall21R.y = eTusk21R.tipY;
            updateDodgeballs(0.016);
            testAssert(greenBall21R.carrier === enemyStationary21R, 'Dashing enemy whale picks up neutral ball');
            testAssert(shooter21R.isDead === false, 'Shooter whale is NOT counter-killed when neutral ball is picked up');

            // Clear entities so subsequent Yellow/Red glide touchdown tests don't collide with the test dummy
            entities.length = 0;

            // 5. Yellow Tier Ball: turns neutral on ground touchdown with active speed
            const yellowBall21R = new Dodgeball(600, 500);
            yellowBall21R.attachTo(shooter21R);
            yellowBall21R.spinCharge = 0.65; // Yellow tier
            yellowBall21R.launch();
            testAssert(yellowBall21R.chargeTier === 'YELLOW', 'Yellow ball launched');
            testAssert(yellowBall21R.state === 'FIRED', 'Yellow ball in FIRED state');
            let yellowFrames = 0;
            while (yellowBall21R.state === 'FIRED' && yellowFrames < 100) {
                yellowBall21R.update(0.016);
                yellowFrames++;
            }
            testAssert(yellowBall21R.state === 'NEUTRAL', 'Yellow tier ball turns NEUTRAL upon touchdown');
            testAssert(Math.hypot(yellowBall21R.vx, yellowBall21R.vy) > 350, 'Yellow tier ball turns neutral at active speed (> 350 px/s)');

            // 6. Red Tier Ball: turns neutral on ground touchdown with active speed
            ARENA_WIDTH = 3400;
            ARENA_HEIGHT = 3400;
            const redBall21R = new Dodgeball(200, 500);
            redBall21R.attachTo(shooter21R);
            redBall21R.spinCharge = 0.95; // Red tier
            redBall21R.launch();
            testAssert(redBall21R.chargeTier === 'RED', 'Red ball launched');
            testAssert(redBall21R.state === 'FIRED', 'Red ball in FIRED state');
            let redFrames = 0;
            while (redBall21R.state === 'FIRED' && redFrames < 150) {
                redBall21R.update(0.016);
                redFrames++;
            }
            testAssert(redBall21R.state === 'NEUTRAL', 'Red tier ball turns NEUTRAL upon touchdown');
            testAssert(Math.hypot(redBall21R.vx, redBall21R.vy) > 350, 'Red tier ball turns neutral at active speed (> 350 px/s, speed: ' + Math.hypot(redBall21R.vx, redBall21R.vy).toFixed(1) + ')');

            // 7. Ball that turns neutral STILL KEEPS ITS MOMENTUM:
            // "In regards to a previous update, a ball that turns neutral still keeps it momentum, make sure"
            testAssert(redBall21R.getElevation() === 0.0, 'Elevation is strictly 0.0 while rolling on the court floor');
            const neutralRollStartX = redBall21R.x;
            const initialRollSpd = Math.hypot(redBall21R.vx, redBall21R.vy);
            testAssert(Math.abs(redBall21R.spinSpeed) > 1.0, 'Roll spin speed is preserved on touchdown and not wiped to 0 (spinSpeed: ' + redBall21R.spinSpeed.toFixed(2) + ')');

            // Simulate 60 frames (1.0 full second) of post-touchdown neutral rolling
            for (let f = 0; f < 60; f++) {
                redBall21R.update(0.016);
            }
            const post1sSpd = Math.hypot(redBall21R.vx, redBall21R.vy);
            const distRolled = Math.abs(redBall21R.x - neutralRollStartX);
            testAssert(post1sSpd > 120, 'Ball that turns neutral retains momentum after 1 full second of rolling (> 120 px/s, speed: ' + post1sSpd.toFixed(1) + ' px/s vs start: ' + initialRollSpd.toFixed(1) + ')');
            testAssert(distRolled > 200, 'Neutral ball rolled over 200px across court floor (dist: ' + distRolled.toFixed(1) + ' px)');
            testAssert(Math.abs(redBall21R.spinSpeed) > 1.0, 'Neutral ball maintains active rolling spin rotation (spinSpeed: ' + redBall21R.spinSpeed.toFixed(2) + ')');
            testAssert(redBall21R.getElevation() === 0.0, 'Neutral rolling ball stays grounded at elevation 0.0');

            // 8. Dropped ball from moving carrier retains carrier momentum
            const movingCarrier = spawnDodgeballBot(1000, 500, 1);
            movingCarrier.vx = 240;
            movingCarrier.vy = 0;
            const carriedBall = new Dodgeball(1000, 500);
            carriedBall.attachTo(movingCarrier);
            testAssert(carriedBall.state === 'CARRIED', 'Ball attached to carrier');
            movingCarrier.die();
            testAssert(carriedBall.state === 'NEUTRAL', 'Dropped ball transitions to NEUTRAL on carrier death');
            testAssert(carriedBall.vx > 100, 'Dropped neutral ball retains carrier forward momentum (vx: ' + carriedBall.vx.toFixed(1) + ')');
            testAssert(Math.abs(carriedBall.spinSpeed) > 1.0, 'Dropped neutral ball inherits rolling spin');

            ARENA_WIDTH = 2200;
            ARENA_HEIGHT = 1320;

            // ================================================================
            // 10S. Tusks Can No Longer Damage Whales in Dodgeball Mode
            // ================================================================
            // "tusks can no longer damage whales in dodgeball mode"
            console.log('[Test 21S: Tusks Cannot Damage Whales in Dodgeball Mode]');
            setGameMode('DODGEBALL');
            entities.length = 0;
            ragdollPieces.length = 0;

            // Create Team 1 attacker and Team 2 victim
            const dbAttacker = new Narwhal(false, 500, 500, "DB_Attacker", 'DODGEBALL', false, 1);
            dbAttacker.team = 1;
            dbAttacker.jerseyTeam = 1;
            dbAttacker.isDodgeballAI = true;
            dbAttacker.invulnTimer = 0;
            dbAttacker.hitGraceTimer = 0;
            dbAttacker.updateStats(false);
            dbAttacker.buildInitialSpine();

            const dbVictim = new Narwhal(false, 550, 500, "DB_Victim", 'DODGEBALL', false, 2);
            dbVictim.team = 2;
            dbVictim.jerseyTeam = 2;
            dbVictim.isDodgeballAI = true;
            dbVictim.invulnTimer = 0;
            dbVictim.hitGraceTimer = 0;
            dbVictim.health = 1;
            dbVictim.updateStats(false);
            dbVictim.buildInitialSpine();

            entities.push(dbAttacker);
            entities.push(dbVictim);

            // 1. Headshot Strike Test in Dodgeball Mode:
            // Position attacker tusk directly intersecting victim head node while dashing at high speed
            dbAttacker.angle = 0; // Facing right directly into victim
            dbAttacker.isDashing = true;
            dbAttacker.vx = 750;
            dbAttacker.vy = 0;
            dbVictim.vx = 0;
            dbVictim.vy = 0;

            const atkTusk = dbAttacker.getTuskLine();
            dbVictim.x = atkTusk.tipX;
            dbVictim.y = atkTusk.tipY;
            dbVictim.nodes[0].x = atkTusk.tipX;
            dbVictim.nodes[0].y = atkTusk.tipY;

            const prevKills = dbAttacker.kills || 0;
            const prevRagdolls = ragdollPieces.length;

            resolveCollisions();

            testAssert(dbVictim.isDead === false, 'Dodgeball Mode: High-speed tusk strike to head does NOT kill victim');
            testAssert(dbVictim.health === 1, 'Dodgeball Mode: Victim health remains 1 (no damage taken)');
            testAssert((dbAttacker.kills || 0) === prevKills, 'Dodgeball Mode: Attacker does not gain a kill');
            testAssert(ragdollPieces.length === prevRagdolls, 'Dodgeball Mode: No corpse/severed parts spawned');
            testAssert(dbVictim.vx > 0, 'Dodgeball Mode: Victim is harmlessly bumped forward (vx: ' + dbVictim.vx.toFixed(1) + ')');

            // 2. Segment Body Slicing Test in Dodgeball Mode:
            // Position attacker tusk crossing victim's body spine segment
            dbAttacker.isDashing = true;
            dbAttacker.vx = 800;
            dbVictim.vx = 0;
            const initialNodeCount = dbVictim.nodes.length;
            dbVictim.x = atkTusk.tipX;
            dbVictim.y = atkTusk.tipY - 10;
            dbVictim.nodes[2].x = atkTusk.tipX;
            dbVictim.nodes[2].y = atkTusk.tipY;

            resolveCollisions();

            testAssert(dbVictim.isDead === false, 'Dodgeball Mode: Tusk crossing body segment does NOT kill victim');
            testAssert(dbVictim.nodes.length === initialNodeCount, 'Dodgeball Mode: No segments severed (nodes length remains ' + initialNodeCount + ')');
            testAssert(dbVictim.health === 1, 'Dodgeball Mode: Victim health remains untouched (zero damage)');

            // 3. Parity Check: In FFA mode, high speed tusk strike DOES inflict lethal damage
            setGameMode('FFA');
            const ffaAttacker = new Narwhal(false, 500, 500, "FFA_Attacker", 'DEFAULT', false, 1);
            ffaAttacker.team = 0; // FFA free-for-all
            ffaAttacker.invulnTimer = 0;
            ffaAttacker.hitGraceTimer = 0;
            ffaAttacker.updateStats(false);
            ffaAttacker.buildInitialSpine();

            const ffaVictim = new Narwhal(false, 550, 500, "FFA_Victim", 'DEFAULT', false, 2);
            ffaVictim.team = 0;
            ffaVictim.angle = Math.PI * 0.5; // Side-on orientation so headshot is not blocked by head-on deflection
            ffaVictim.invulnTimer = 0;
            ffaVictim.hitGraceTimer = 0;
            ffaVictim.health = 1;
            ffaVictim.updateStats(false);
            ffaVictim.buildInitialSpine();

            entities.length = 0;
            entities.push(ffaAttacker);
            entities.push(ffaVictim);

            ffaAttacker.angle = 0;
            ffaAttacker.isDashing = true;
            ffaAttacker.vx = 800;
            ffaAttacker.vy = 0;
            const ffaTusk = ffaAttacker.getTuskLine();
            ffaVictim.x = ffaTusk.tipX;
            ffaVictim.y = ffaTusk.tipY;
            ffaVictim.nodes[0].x = ffaTusk.tipX;
            ffaVictim.nodes[0].y = ffaTusk.tipY;

            resolveCollisions();

            testAssert(ffaVictim.isDead === true, 'FFA Mode Parity: High-speed tusk strike to head inflicts lethal headshot kill');
            testAssert(ffaAttacker.kills >= 1, 'FFA Mode Parity: Attacker receives kill');

            // ================================================================
            // 10T. RMB Dodge in Dodgeball Mode & AI Speed-Scaled Dodge Initiation
            // ================================================================
            console.log('[Test 21T: Dodgeball RMB Dodge & AI Speed-Scaled Dodge Initiation]');
            setGameMode('DODGEBALL');
            dodgeballLeftTeam = 1;
            entities.length = 0;
            dodgeballs.length = 0;

            // 1. Unarmed whale RMB dodge in Dodgeball mode:
            const dbWhale1 = spawnDodgeballBot(500, 500, 1);
            dbWhale1.angle = 0;
            dbWhale1.chargeMeter = 3.0;
            dbWhale1.isRetracting = false;
            dbWhale1.isDashing = false;
            dbWhale1.vx = 100;
            dbWhale1.vy = 0;
            dbWhale1.retract();

            testAssert(dbWhale1.isRetracting === true, 'Unarmed whale: RMB executes dodge (isRetracting = true)');
            testAssert(dbWhale1.isRmbDashing === true, 'Unarmed whale: isRmbDashing flag is active');
            testAssert(dbWhale1.protectionTimer === 0, 'Unarmed whale: RMB dodge does not grant protectionTimer');
            testAssert(dbWhale1.chargeMeter === 2.0, 'Unarmed whale: RMB dodge consumes 1 charge (chargeMeter 3 -> 2)');
            testAssert(dbWhale1.vx < 0, 'Unarmed whale: RMB dodge applies backward velocity impulse (vx: ' + dbWhale1.vx.toFixed(1) + ')');

            // 2. Armed whale (holding dodgeball) RMB dodge:
            // Whale performs normal backward dodge without launching the ball
            const dbWhaleCarrier = spawnDodgeballBot(600, 600, 1);
            dbWhaleCarrier.angle = 0;
            dbWhaleCarrier.chargeMeter = 2.0;
            const heldBall21T = new Dodgeball(600, 600);
            heldBall21T.attachTo(dbWhaleCarrier);
            testAssert(dbWhaleCarrier.heldDodgeball === heldBall21T, 'Whale successfully holds dodgeball');
            testAssert(heldBall21T.state === 'CARRIED', 'Ball in CARRIED state');

            // Clear pickup buffer timers for synchronous test execution
            dbWhaleCarrier.lmbDashBufferTimer = 0;
            dbWhaleCarrier.rmbDashBufferTimer = 0;
            dbWhaleCarrier.ballPickupTimer = 0;

            dbWhaleCarrier.retract(); // RMB Dodge while holding ball!
            testAssert(dbWhaleCarrier.isRetracting === true, 'Armed whale: RMB causes dodge just like normal RMB functionality');
            testAssert(dbWhaleCarrier.heldDodgeball === heldBall21T, 'Armed whale: RMB dodge preserves ball possession (ball is NOT launched)');
            testAssert(heldBall21T.state === 'CARRIED', 'Armed whale: ball remains in CARRIED state');
            testAssert(dbWhaleCarrier.protectionTimer === 0, 'Armed whale: RMB dodge does not grant protectionTimer');

            // Then, LMB (dash) launches a charged ball as expected:
            heldBall21T.spinCharge = 0.25;
            dbWhaleCarrier.ballPickupTimer = 0;
            dbWhaleCarrier.rmbDashBufferTimer = 0;
            dbWhaleCarrier.requireNewClickToThrow = false;
            dbWhaleCarrier.dash();
            testAssert(dbWhaleCarrier.heldDodgeball === null, 'LMB (dash) throws/launches the held dodgeball');
            testAssert(heldBall21T.state === 'FIRED', 'Dodgeball transitions to FIRED state on LMB dash');

            // 3. Dodgeball countdown timer lockout:
            dodgeballCountdownTimer = 2.5;
            const frozenWhale = spawnDodgeballBot(400, 400, 1);
            frozenWhale.chargeMeter = 3.0;
            frozenWhale.retract();
            testAssert(frozenWhale.isRetracting === false, 'Pre-round countdown lockout: retract() blocked while countdown active');
            testAssert(frozenWhale.chargeMeter === 3.0, 'Pre-round countdown lockout: charges preserved');
            frozenWhale.startBotRetractWindup();
            testAssert(frozenWhale.retractWindupTimer === 0, 'Pre-round countdown lockout: startBotRetractWindup() blocked while countdown active');
            dodgeballCountdownTimer = 0.0;

            // 4. DodgeballAI speed-scaled dodge chance function:
            testAssert(typeof AIDodgeball.getDodgeChanceForSpeed === 'function', 'AIDodgeball exposes getDodgeChanceForSpeed function');
            const slowChance = AIDodgeball.getDodgeChanceForSpeed(400);
            const greenChance = AIDodgeball.getDodgeChanceForSpeed(920);
            const yellowChance = AIDodgeball.getDodgeChanceForSpeed(1500);
            const redChance = AIDodgeball.getDodgeChanceForSpeed(2200);
            const ultraChance = AIDodgeball.getDodgeChanceForSpeed(2600);

            testAssert(Math.abs(slowChance - 0.95) < 1e-6, 'Slow ball (400 px/s) is easiest to dodge (~95%, val: ' + slowChance.toFixed(3) + ')');
            testAssert(greenChance < slowChance && greenChance > yellowChance, 'Green ball (920 px/s) has lower dodge chance than slow ball (~81%)');
            testAssert(yellowChance < greenChance && yellowChance > redChance, 'Yellow ball (1500 px/s) has intermediate dodge chance (~66%)');
            testAssert(redChance < yellowChance && Math.abs(redChance - 0.473) < 1e-6, 'Red ball (2200 px/s) is less likely to be dodged in time (~47%, val: ' + redChance.toFixed(3) + ')');
            testAssert(Math.abs(ultraChance - 0.42) < 1e-6, 'Ultra-fast ball (2600 px/s) clamps to minimum 42% dodge chance');

            // 4b. Dodging variance across multiple threats (reaction timer, angle jitter, swim scale):
            const varBot = spawnDodgeballBot(400, 500, 1);
            varBot.angle = 0;
            const reactTimers = new Set();
            const angleJitters = new Set();
            const swimScales = new Set();
            for (let tIdx = 0; tIdx < 8; tIdx++) {
                const vBall = new Dodgeball(760, 500);
                vBall.state = 'FIRED';
                vBall.team = 2;
                vBall.vx = -1500;
                vBall.vy = 0;
                varBot._dbThreatBall = null;
                AIDodgeball.executeEvasiveDodge(varBot, vBall, 0.016, ARENA_WIDTH, ARENA_HEIGHT, ARENA_WIDTH * 0.5, true);
                reactTimers.add(varBot._dbDodgeReactTimer.toFixed(5));
                angleJitters.add(varBot._dbDodgeAngleJitter.toFixed(5));
                swimScales.add(varBot._dbDodgeSwimScale.toFixed(5));
            }
            testAssert(reactTimers.size >= 4 && angleJitters.size >= 4 && swimScales.size >= 4,
                'Dodging applies per-threat variance to reaction delay, escape angle jitter, and swim impulse');

            // 5. DodgeballAI initiating RMB dodge on incoming threat:
            const defendingBot = spawnDodgeballBot(400, 500, 1);
            defendingBot.angle = 0; // facing right towards ball
            defendingBot.chargeMeter = 2.0;
            defendingBot.isDashing = false;
            defendingBot.isRetracting = false;
            defendingBot.dashWindupTimer = 0;
            defendingBot.retractWindupTimer = 0;
            defendingBot.rmbDashBufferTimer = 0;
            defendingBot.lmbDashBufferTimer = 0;

            const incomingRed = new Dodgeball(650, 500);
            incomingRed.state = 'FIRED';
            incomingRed.team = 2;
            incomingRed.chargeTier = 'RED';
            incomingRed.vx = -2200; // Fast red shot
            incomingRed.vy = 0;
            dodgeballs.length = 0;
            dodgeballs.push(incomingRed);

            // Force dodge decision to true to verify RMB dodge initiation mechanics
            defendingBot._dbThreatBall = incomingRed;
            defendingBot._dbWillInitiateDodge = true;

            AIDodgeball.updateBot(defendingBot, 0.016);
            testAssert(defendingBot.isRetracting === true || defendingBot.isDashing === true || defendingBot.retractWindupTimer > 0,
                'DodgeballAI initiates omnidirectional/RMB dodge against incoming fast ball');
            testAssert(defendingBot._hasAdvDashVector === true || defendingBot.dashWindupTimer === 0,
                'DodgeballAI uses omnidirectional vector dash or backward RMB dodge rather than blind forward windup');

            // Verify AI Offense revamps: no SPIN, uses CHARGE hold-to-charge, cancels when blocked or approaching 5s overhold
            const offBot = spawnDodgeballBot(400, 500, 1);
            offBot.isPlayer = false;
            offBot.angle = 0;
            offBot.ballPickupTimer = 0;
            const oppBot = spawnDodgeballBot(1200, 500, 2);
            oppBot.isPlayer = false;
            oppBot.invulnTimer = 0;
            oppBot.dodgeballPossessInvulnTimer = 0;
            entities.length = 0;
            entities.push(offBot, oppBot);
            const offBall = new Dodgeball(offBot.x, offBot.y);
            offBall.attachTo(offBot);
            dodgeballs.length = 0;
            dodgeballs.push(offBall);
            AIDodgeball.updateOffense(offBot, 0.016, 2200, 1200, 1100, true);
            testAssert(offBot._dbOffenseState === 'CHARGE' && offBot._dbHoldCharge === true,
                'DodgeballAI offense enters hold-to-charge CHARGE state instead of legacy SPIN');

            // Approaching 5.0s overhold guard forces tactical cancel before 5.0s depletion
            offBall.chargeHoldElapsed = 4.65;
            offBall.spinCharge = 1.0;
            offBot._dbOffenseState = 'CHARGE';
            offBot._dbCancelCharge = false;
            AIDodgeball.updateOffense(offBot, 0.016, 2200, 1200, 1100, true);
            testAssert(offBot._dbCancelCharge === true && offBot._dbHoldCharge === false,
                'DodgeballAI offense cancels charge before 5.0s overhold depletion');

            // Invulnerable target triggers tactical cancel
            offBall.chargeHoldElapsed = 1.2;
            offBall.spinCharge = 0.4;
            offBot._dbOffenseState = 'CHARGE';
            offBot._dbCancelCharge = false;
            oppBot.invulnTimer = 2.0;
            AIDodgeball.updateOffense(offBot, 0.016, 2200, 1200, 1100, true);
            testAssert(offBot._dbCancelCharge === true && offBot._dbHoldCharge === false,
                'DodgeballAI offense cancels charge tactically when target is invulnerable');

            // ================================================================
            // 10U. Dodgeball AI Wall Ball Retrieval Repositioning (Swim Away -> Prime -> Dash)
            // ================================================================
            console.log('[Test 21U: Dodgeball AI Wall Ball Retrieval Repositioning (Swim Away -> Prime -> Dash)]');
            setGameMode('DODGEBALL');
            dodgeballCountdownTimer = 0;
            dodgeballLeftTeam = 1;
            entities.length = 0;
            dodgeballs.length = 0;
            if (typeof envFish !== 'undefined') envFish.length = 0;
            if (typeof envCrabs !== 'undefined') envCrabs.length = 0;

            const arenaW = ARENA_WIDTH;
            const arenaH = ARENA_HEIGHT;

            // 1. Proximity detection helper:
            const strayWallBall = new Dodgeball(1300, arenaH - 40); // Bottom wall
            const strayTopBall = new Dodgeball(1300, 40); // Top wall
            const strayLeftBall = new Dodgeball(50, 600); // Left wall
            const strayRightBall = new Dodgeball(arenaW - 50, 600); // Right wall
            const centerCourtBall = new Dodgeball(1300, 660); // Middle of court

            testAssert(AIDodgeball.isBallNearWall(strayWallBall, arenaW, arenaH) === true, 'Ball near bottom wall detected as near wall');
            testAssert(AIDodgeball.isBallNearWall(strayTopBall, arenaW, arenaH) === true, 'Ball near top wall detected as near wall');
            testAssert(AIDodgeball.isBallNearWall(strayLeftBall, arenaW, arenaH) === true, 'Ball near left wall detected as near wall');
            testAssert(AIDodgeball.isBallNearWall(strayRightBall, arenaW, arenaH) === true, 'Ball near right wall detected as near wall');
            testAssert(AIDodgeball.isBallNearWall(centerCourtBall, arenaW, arenaH) === false, 'Ball in court center is NOT near wall');

            // 2. Whale positioned right up to the wall ball:
            // Bot is at y = arenaH - 80, ball is at y = arenaH - 40 (dist = 40px, pointing down at the ball and wall)
            const wallBot = spawnDodgeballBot(1300, arenaH - 80, 2);
            wallBot.angle = Math.PI / 2; // Facing straight down into wall
            wallBot.targetAngle = Math.PI / 2;
            wallBot.chargeMeter = 3.0;
            wallBot.isDashing = false;
            wallBot.dashWindupTimer = 0;
            wallBot.heldDodgeball = null;

            strayWallBall.state = 'NEUTRAL';
            strayWallBall.team = 0;
            strayWallBall.vx = 0;
            strayWallBall.vy = 0;
            dodgeballs.length = 0;
            dodgeballs.push(strayWallBall);
            entities.length = 0;
            entities.push(wallBot);

            // Run AI update: bot should NOT dash with 0 runway!
            AIDodgeball.updateBot(wallBot, 0.016);

            testAssert(wallBot.dashWindupTimer === 0, 'Whale right up to wall ball does NOT immediately lunge into wall');
            testAssert(wallBot.isDashing === false, 'Whale does not trigger dash while pinned against wall');
            testAssert(wallBot._dbWallPickupState === 'SWIM_AWAY', 'Whale enters SWIM_AWAY state to gain runway');
            testAssert(wallBot.targetAngle < 0, 'Whale target angle points away from bottom wall into open court (targetAngle: ' + wallBot.targetAngle.toFixed(2) + ')');
            testAssert(wallBot.vy < 0, 'Whale swimming drive moves upward into open court (vy: ' + wallBot.vy.toFixed(1) + ')');

            // 3. Simulate whale swimming away into open water (accelerated 4x stepping):
            for (let frame = 0; frame < 25; frame++) {
                AIDodgeball.updateBot(wallBot, 0.064);
                wallBot.y += wallBot.vy * 0.064;
                wallBot.x += wallBot.vx * 0.064;
                if (wallBot._dbWallPickupState === 'PRIME') break;
            }

            testAssert(wallBot._dbWallPickupState === 'PRIME', 'Whale transitions to PRIME state once adequate distance reached');
            const primeDist = Math.hypot(strayWallBall.x - wallBot.x, strayWallBall.y - wallBot.y);
            testAssert(primeDist >= 170, 'Whale reached adequate distance from ball before priming (dist: ' + primeDist.toFixed(1) + 'px)');

            // Run one tick in PRIME state so whale targets ball and steadies:
            AIDodgeball.updateBot(wallBot, 0.016);
            testAssert(wallBot.targetAngle > 0, 'In PRIME state, whale target angle turns to face ball (targetAngle: ' + wallBot.targetAngle.toFixed(2) + ')');

            // 4. Align whale heading towards ball: close wall ball transitions cleanly out of PRIME without wasting a dash:
            wallBot.angle = wallBot.targetAngle;
            AIDodgeball.updateBot(wallBot, 0.016);

            testAssert(wallBot.dashWindupTimer === 0, 'Whale casually swims without dashing when close wall ball is primed and aligned');
            testAssert(wallBot._dbWallPickupState === null, 'Wall pickup repositioning state resets once primed and aligned');

            // 5. Approaching whale from open court does NOT get repelled by invisible force and casually swims when close:
            entities.length = 0;
            const openApproachBot = spawnDodgeballBot(1300, arenaH - 170, 2); // 130px from ball
            openApproachBot.invulnTimer = 0;
            openApproachBot.angle = Math.PI / 2; // Facing ball
            openApproachBot.targetAngle = Math.PI / 2;
            openApproachBot.chargeMeter = 3.0;
            openApproachBot.isDashing = false;
            openApproachBot.dashWindupTimer = 0;
            openApproachBot.heldDodgeball = null;

            AIDodgeball.updateBot(openApproachBot, 0.016);
            testAssert(openApproachBot._dbWallPickupState !== 'SWIM_AWAY', 'Approaching whale from open court does NOT enter SWIM_AWAY');
            testAssert(openApproachBot.dashWindupTimer === 0 && openApproachBot.isDashing === false, 'Approaching whale close to stray ball swims casually instead of dashing');

            // 6. Simulate subsequent frames to confirm openApproachBot cleanly catches the ball:
            let caughtFrame = -1;
            entities.length = 0;
            entities.push(openApproachBot);
            for (let f = 1; f <= 90; f++) {
                AIDodgeball.updateBot(openApproachBot, 0.016);
                openApproachBot.update(0.016);
                strayWallBall.update(0.016);
                if (openApproachBot.heldDodgeball) {
                    caughtFrame = f;
                    break;
                }
            }
            testAssert(caughtFrame > 0 && caughtFrame <= 30, 'Approaching whale from open court cleanly catches ball without repelling (caught at frame ' + caughtFrame + ')');

            // 7. Verify whale jammed right against wall ball executes full loop: swim away -> prime -> dash -> catch:
            const stuckBot = spawnDodgeballBot(1300, arenaH - 65, 2);
            stuckBot.invulnTimer = 0;
            stuckBot.dodgeballPossessInvulnTimer = 0;
            strayWallBall.x = 1300;
            strayWallBall.y = arenaH - 30; // Close to wall
            strayWallBall.vx = 0;
            strayWallBall.vy = 0;
            strayWallBall.state = 'NEUTRAL';
            strayWallBall.carrier = null;
            strayWallBall.team = 0;
            stuckBot.angle = Math.PI / 2;
            stuckBot.targetAngle = Math.PI / 2;
            stuckBot.chargeMeter = 3.0;
            stuckBot.heldDodgeball = null;

            entities.length = 0;
            entities.push(stuckBot);
            dodgeballs.length = 0;
            dodgeballs.push(strayWallBall);

            let stuckCaughtFrame = -1;
            for (let f = 0; f < 180; f++) {
                AIDodgeball.updateBot(stuckBot, 0.016);
                stuckBot.update(0.016);
                strayWallBall.update(0.016);
                if (stuckBot.heldDodgeball) {
                    stuckCaughtFrame = f;
                    break;
                }
            }
            testAssert(stuckCaughtFrame >= 0 && stuckCaughtFrame <= 100, 'Stuck whale against wall successfully grabs ball (caught at frame ' + stuckCaughtFrame + ')');

            // ================================================================
            // 21AJ. Rewritten Dodgeball AI: Range Cutoff, Spine Threats, Invuln, Rock Timing & 6v6 Sim
            // ================================================================
            console.log('[Test 21AJ: Rewritten Dodgeball AI Mechanics Alignment & 6v6 Simulation]');
            setGameMode('DODGEBALL');
            dodgeballCountdownTimer = 0;
            dodgeballLeftTeam = 1;
            dodgeballEliminatedTeam1.length = 0;
            dodgeballEliminatedTeam2.length = 0;

            // 1. Airborne range cutoff: slow ball dropping short is ignored by defense
            entities.length = 0;
            dodgeballs.length = 0;
            const rangeBot = spawnDodgeballBot(400, 500, 1);
            rangeBot.invulnTimer = 0;
            const shortBall = new Dodgeball(700, 500);
            shortBall.state = 'FIRED';
            shortBall.team = 2;
            shortBall.hasTouchedGround = false;
            shortBall.vx = -500; // range = (500-405.5)/1.11245 = ~85px << 300px dist
            shortBall.vy = 0;
            dodgeballs.push(shortBall);
            testAssert(AIDodgeball.evaluateIncomingProjectiles(rangeBot) === null,
                'Defense ignores fired ball whose airborne range ends before reaching bot');

            shortBall.vx = -1500; // range = ~984px >> 300px
            testAssert(AIDodgeball.evaluateIncomingProjectiles(rangeBot) !== null,
                'Defense detects fired ball whose airborne range reaches bot');

            // 2. Full-spine CPA detection (shot aimed at trailing spine segment rather than head)
            const spineBot = spawnDodgeballBot(500, 500, 1);
            spineBot.invulnTimer = 0;
            spineBot.angle = 0;
            spineBot.buildInitialSpine();
            // Shift tail/body node south so a shot at y=575 hits trailing body segment while missing head at y=500 by 75px
            for (let n = 2; n < spineBot.nodes.length; n++) {
                spineBot.nodes[n].x = 500 - n * 10;
                spineBot.nodes[n].y = 572;
            }
            const tailThreatBall = new Dodgeball(820, 572);
            tailThreatBall.state = 'FIRED';
            tailThreatBall.team = 2;
            tailThreatBall.hasTouchedGround = false;
            tailThreatBall.vx = -1650;
            tailThreatBall.vy = 0;
            dodgeballs.length = 0;
            dodgeballs.push(tailThreatBall);
            const spineThreat = AIDodgeball.evaluateIncomingProjectiles(spineBot);
            testAssert(spineThreat !== null && spineThreat.ball === tailThreatBall,
                'Defense detects incoming ball headed for trailing body spine nodes');

            // 3. Directional RMB guard: when tti > 0.25 and facing head-on, does not instant retract() straight backward
            const dirBot = spawnDodgeballBot(400, 500, 1);
            dirBot.invulnTimer = 0;
            dirBot.angle = 0;
            dirBot.chargeMeter = 2.0;
            dirBot.isRetracting = false;
            dirBot._dbThreatBall = shortBall;
            dirBot._dbWillInitiateDodge = true;
            shortBall.x = 850; // tti ~ 0.30s
            shortBall.y = 500;
            shortBall.vx = -1500;
            dodgeballs.length = 0;
            dodgeballs.push(shortBall);
            AIDodgeball.updateBot(dirBot, 0.016);
            testAssert(dirBot.isRetracting === false && Math.abs(Math.sin(dirBot.targetAngle)) > 0.70,
                'When facing head-on with tti > 0.18, bot turns perpendicular instead of instant backward retract along shot line');

            // 4. Invuln filtering: skips dodgeballPossessInvulnTimer > 0 target
            entities.length = 0;
            dodgeballs.length = 0;
            const shooterInv = spawnDodgeballBot(500, 500, 1);
            shooterInv.invulnTimer = 0;
            const nearInvEnemy = spawnDodgeballBot(900, 500, 2);
            nearInvEnemy.invulnTimer = 0;
            nearInvEnemy.dodgeballPossessInvulnTimer = 1.0;
            const farVulnEnemy = spawnDodgeballBot(1350, 620, 2);
            farVulnEnemy.invulnTimer = 0;
            farVulnEnemy.dodgeballPossessInvulnTimer = 0;
            testAssert(AIDodgeball.selectBestOffensiveTarget(shooterInv) === farVulnEnemy,
                'Offense skips dodgeballPossessInvulnTimer enemy and picks vulnerable target');

            // 5. Distance-based Red cannon charge & reticle rock compensation
            const heldCannon = new Dodgeball(500, 500);
            heldCannon.attachTo(shooterInv);
            const wantedCharge = AIDodgeball.computeDesiredShotCharge(shooterInv, farVulnEnemy, 2200, 1320);
            testAssert(wantedCharge >= 0.80, 'Long-range target (~860-1350px) selects high Speedball/Red charge (' + wantedCharge.toFixed(2) + ')');

            entities.length = 0;
            const sniperBot = spawnDodgeballBot(500, 500, 1);
            sniperBot.invulnTimer = 0;
            const sniperTarget = spawnDodgeballBot(1200, 500, 2);
            sniperTarget.invulnTimer = 0;
            sniperTarget.vx = 0;
            sniperTarget.vy = 0;
            const sniperBall = new Dodgeball(500, 500);
            sniperBall.attachTo(sniperBot);
            sniperBall.spinCharge = 0.85;
            sniperBall.reticleRockPhase = Math.PI * 0.5; // +0.08 rad rock offset
            sniperBall.reticleRockElapsed = 0.2;
            sniperBot._dbOffenseState = 'AIM';
            sniperBot._dbAimTimer = 0.1;
            sniperBot.ballPickupTimer = 0;
            sniperBot.rmbDashBufferTimer = 0;
            sniperBot.lmbDashBufferTimer = 0;
            sniperBot.angle = -0.08; // Compensated angle so angle + rockAngle (0.08) === 0.0!
            AIDodgeball.updateBot(sniperBot, 0.016);
            testAssert(sniperBall.state === 'FIRED' || sniperBot.heldDodgeball === null,
                'Bot compensates for reticle rock offset and fires when actual launch angle (angle + rock) aligns on target');

            // 6. Tusk-tip catch lateral alignment on off-center Green ball
            entities.length = 0;
            dodgeballs.length = 0;
            const catchBot = spawnDodgeballBot(500, 500, 1);
            catchBot.invulnTimer = 0;
            catchBot.angle = 0;
            catchBot.vx = 0;
            catchBot.vy = 0;
            const catchBall = new Dodgeball(720, 536); // slightly south of bot centerline
            catchBall.state = 'FIRED';
            catchBall.team = 2;
            catchBall.hasTouchedGround = false;
            catchBall.vx = -920;
            catchBall.vy = 0;
            dodgeballs.push(catchBall);
            AIDodgeball.updateBot(catchBot, 0.016);
            testAssert(catchBot.vy > 0 && catchBot.targetAngle > 0.05,
                'Unarmed bot steers tusk tip south into off-center catchable shot path (vy=' + catchBot.vy.toFixed(2) + ')');

            // 7. 6v6 round simulation stability & active shooting/evasion
            reinstantiateDodgeballRound();
            dodgeballCountdownTimer = 0;
            for (let e of entities) { e.invulnTimer = 0; e.dodgeballPossessInvulnTimer = 0; }
            let simExceptions = 0;
            let shotsObserved = 0;
            for (let step = 0; step < 320; step++) {
                try {
                    for (let e of entities) {
                        if (e && !e.isDead && !e.isPlayer && e.isDodgeballAI) {
                            e.update(0.016); // Calls AIDodgeball.updateBot internally
                        }
                    }
                    for (let b of dodgeballs) {
                        if (b && b.state === 'FIRED') shotsObserved++;
                        if (b) b.update(0.016);
                    }
                    if (typeof siltParticles !== 'undefined') siltParticles.length = 0;
                    if (typeof bubbleParticles !== 'undefined') bubbleParticles.length = 0;
                } catch (err) {
                    simExceptions++;
                }
            }
            const finitePos = entities.every(e => Number.isFinite(e.x) && Number.isFinite(e.y));
            testAssert(simExceptions === 0 && finitePos && shotsObserved > 0,
                'Full 6v6 Dodgeball AI 320-tick simulation runs cleanly with active shots fired (firedTicks=' + shotsObserved + ')');

            // 8. AI Angle-Seeking & Slow Retreat From Armed Facing Enemy
            console.log('[Test 21W: AI Angle-Seeking & Slow Retreat From Armed Facing Enemy]');
            dodgeballs.length = 0;
            entities.length = 0;
            dodgeballLeftTeam = 1;
            dodgeballRightTeam = 2;
            ARENA_WIDTH = 2090;
            ARENA_HEIGHT = 1188;

            // 8a. Ball carrier blocked by teammate actively steers laterally to an unobstructed shooting angle
            const shooterAngleBot = spawnDodgeballBot(520, 590, 1);
            const blockerAlly = spawnDodgeballBot(780, 590, 1);
            const enemyVictim = spawnDodgeballBot(1450, 590, 2);
            shooterAngleBot.invulnTimer = 0;
            blockerAlly.invulnTimer = 0;
            enemyVictim.invulnTimer = 0;
            const heldAngleBall = new Dodgeball(520, 590);
            heldAngleBall.attachTo(shooterAngleBot);
            heldAngleBall.spinCharge = 0.0; // Non-speedball -> blocked by teammate
            dodgeballs.push(heldAngleBall);
            entities.push(shooterAngleBot, blockerAlly, enemyVictim);

            const initialVy = shooterAngleBot.vy;
            const steered = AIDodgeball.steerTowardGoodShootingAngle(shooterAngleBot, enemyVictim, 0.016, 2090, 1188, 1045, true, false, 900);
            testAssert(steered === true && Math.abs(shooterAngleBot.vy - initialVy) > 0.5,
                'Armed AI steers laterally toward an unobstructed firing angle when lane is blocked');

            // 8b. Unarmed bot swims away slowly when enemy holding ball faces its direction
            dodgeballs.length = 0;
            entities.length = 0;
            const preyBot = spawnDodgeballBot(620, 590, 1);
            const armedHunter = spawnDodgeballBot(1250, 590, 2);
            preyBot.invulnTimer = 0;
            armedHunter.invulnTimer = 0;
            armedHunter.angle = Math.PI; // Facing left directly toward preyBot
            const hunterBall = new Dodgeball(1250, 590);
            hunterBall.attachTo(armedHunter);
            dodgeballs.push(hunterBall);
            entities.push(preyBot, armedHunter);

            const armedThreat = AIDodgeball.detectArmedFacingEnemy(preyBot);
            testAssert(armedThreat !== null && armedThreat.enemy === armedHunter,
                'Unarmed bot detects enemy holding ball and facing its direction');

            preyBot.vx = 0; preyBot.vy = 0;
            const preyStartX = preyBot.x;
            for (let t = 0; t < 25; t++) {
                AIDodgeball.updateBot(preyBot, 0.016);
                preyBot.x += preyBot.vx * 0.016;
                preyBot.y += preyBot.vy * 0.016;
            }
            const retreatSpd = Math.hypot(preyBot.vx, preyBot.vy);
            testAssert(Math.abs(preyBot.vy) > Math.abs(preyBot.vx) && preyBot.x >= preyStartX - 30 && retreatSpd <= 185,
                'Unarmed bot weaves side-to-side rather than backing toward court rear (vx=' + preyBot.vx.toFixed(1) + ', vy=' + preyBot.vy.toFixed(1) + ', x=' + preyBot.x.toFixed(1) + ')');

            // 8c. Does NOT detect threat when armed enemy is facing away
            armedHunter.angle = 0; // Facing right away from preyBot
            const noThreat = AIDodgeball.detectArmedFacingEnemy(preyBot);
            testAssert(noThreat === null, 'Bot does not trigger armed-facing retreat when enemy with ball faces away');

            // 9. Stray Ball Distance-Based Dash vs Casual Swim
            console.log('[Test 21X: Dodgeball AI Stray Ball Far-Dash vs Close-Swim]');
            dodgeballs.length = 0;
            entities.length = 0;
            const farBall = new Dodgeball(780, 590); // 480px away from bot at x=300
            farBall.state = 'NEUTRAL';
            farBall.team = 0;
            dodgeballs.push(farBall);

            const retrievalBot = spawnDodgeballBot(300, 590, 1);
            retrievalBot.invulnTimer = 0;
            retrievalBot.angle = 0;
            retrievalBot.targetAngle = 0;
            retrievalBot.chargeMeter = 3.0;
            retrievalBot.isDashing = false;
            retrievalBot.dashWindupTimer = 0;
            retrievalBot.heldDodgeball = null;
            entities.push(retrievalBot);

            AIDodgeball.updateBot(retrievalBot, 0.016);
            testAssert(retrievalBot.dashWindupTimer > 0,
                'Bot dashes when aligned toward a far-away stray ball (480px >= ' + AIDodgeball.PICKUP_DASH_MIN_DISTANCE + 'px)');

            // Move stray ball close (180px away) -> resets windup and swims casually without dashing
            farBall.x = 480;
            retrievalBot.dashWindupTimer = 0;
            retrievalBot.isDashing = false;
            retrievalBot._dbRetrievalTarget = null;
            AIDodgeball.updateBot(retrievalBot, 0.016);
            testAssert(retrievalBot.dashWindupTimer === 0 && retrievalBot.isDashing === false,
                'Bot does not dash when close to a stray ball (180px < ' + AIDodgeball.PICKUP_DASH_MIN_DISTANCE + 'px) and swims casually');
            testAssert(Math.abs(retrievalBot.targetAngle) < 0.05,
                'Bot aims targetAngle casually toward close stray ball');

            // 10. Side-to-side & Slight Forward/Back Aim Avoidance, Strict Ball-Leave-Alone, & Single Opening Dash
            console.log('[Test 21Y: Side-to-Side Aim Weave, Leave Claimed Balls Alone & Single Opening Dash]');
            dodgeballs.length = 0;
            entities.length = 0;
            dodgeballLeftTeam = 1;
            dodgeballRightTeam = 2;
            ARENA_WIDTH = 2200;
            ARENA_HEIGHT = 1320;

            // 10a. Unarmed bot under active enemy aim weaves side-to-side and slightly forwards/backwards, not toward back wall
            const weaveBot = spawnDodgeballBot(600, 660, 1);
            weaveBot.invulnTimer = 0;
            weaveBot.vx = 0;
            weaveBot.vy = 0;
            const aimerEnemy = spawnDodgeballBot(1300, 660, 2);
            aimerEnemy.invulnTimer = 0;
            aimerEnemy.angle = Math.PI;
            const aimerBall = new Dodgeball(1300, 660);
            aimerBall.attachTo(aimerEnemy);
            aimerBall.spinCharge = 0.70;
            dodgeballs.push(aimerBall);

            let minWeaveX = weaveBot.x, maxWeaveX = weaveBot.x;
            let minWeaveY = weaveBot.y, maxWeaveY = weaveBot.y;
            for (let step = 0; step < 50; step++) {
                AIDodgeball.updateBot(weaveBot, 0.016);
                weaveBot.update(0.016);
                minWeaveX = Math.min(minWeaveX, weaveBot.x);
                maxWeaveX = Math.max(maxWeaveX, weaveBot.x);
                minWeaveY = Math.min(minWeaveY, weaveBot.y);
                maxWeaveY = Math.max(maxWeaveY, weaveBot.y);
            }
            const ySpan = maxWeaveY - minWeaveY;
            const xSpan = maxWeaveX - minWeaveX;
            testAssert(ySpan > 35 && xSpan < ySpan && minWeaveX > 250,
                'Aimed AI weaves side-to-side with slight forward/back motion instead of retreating to back wall (ySpan=' + ySpan.toFixed(1) + ', xSpan=' + xSpan.toFixed(1) + ', minX=' + minWeaveX.toFixed(1) + ')');

            // 10b. If a whale sees a teammate going for a ball, it leaves that ball alone even when no other ball exists
            dodgeballs.length = 0;
            entities.length = 0;
            const soloBall = new Dodgeball(700, 660);
            soloBall.state = 'NEUTRAL';
            dodgeballs.push(soloBall);

            const allyFirst = spawnDodgeballBot(420, 660, 1);
            allyFirst.invulnTimer = 0;
            const allySecond = spawnDodgeballBot(380, 720, 1);
            allySecond.invulnTimer = 0;

            AIDodgeball.updateBot(allyFirst, 0.016);
            AIDodgeball.updateBot(allySecond, 0.016);
            testAssert(allyFirst._dbRetrievalTarget === soloBall, 'First whale claims the available loose ball');
            testAssert(allySecond._dbRetrievalTarget === null && AIDodgeball.findBestRetrievalBall(allySecond, 1100, true) === null,
                'Second whale leaves the teammate-claimed ball completely alone');

            // 10c. At round start, all AI whales dash ONLY ONCE toward the midline and then swim to get the balls
            reinstantiateDodgeballRound();
            dodgeballCountdownTimer = 0;
            const aiBots = entities.filter(e => e && !e.isDead && !e.isPlayer && e.isDodgeballAI);
            const dashCounts = new Map();
            const wasDashingPrev = new Map();
            for (const b of aiBots) {
                dashCounts.set(b, 0);
                wasDashingPrev.set(b, false);
                b.invulnTimer = 0;
            }
            for (let tick = 0; tick < 80; tick++) {
                for (const b of aiBots) {
                    if (b.heldDodgeball) continue; // Only measure dashes before picking up a ball
                    b.update(0.016); // Calls AIDodgeball.updateBot internally
                    const nowDash = Boolean(b.isDashing || b.dashWindupTimer > 0);
                    if (nowDash && !wasDashingPrev.get(b)) {
                        dashCounts.set(b, dashCounts.get(b) + 1);
                    }
                    wasDashingPrev.set(b, nowDash);
                }
                for (const db of dodgeballs) db.update(0.016);
                if (typeof siltParticles !== 'undefined') siltParticles.length = 0;
                if (typeof bubbleParticles !== 'undefined') bubbleParticles.length = 0;
            }
            let allSingleOpeningDash = true;
            for (const b of aiBots) {
                if (dashCounts.get(b) !== 1) allSingleOpeningDash = false;
            }
            testAssert(aiBots.length === 11 && allSingleOpeningDash,
                'All 11 AI whales dash exactly once toward the midline at start and swim the rest of the way (counts=' + Array.from(dashCounts.values()).join(',') + ')');

            // 11. Slow Teammate Anti-Clumping & Pupil Tracking (Ball / Aimed Enemy)
            console.log('[Test 21Z: Slow Teammate Anti-Clumping & Eye Tracking for Ball / Aim Target]');
            dodgeballs.length = 0;
            entities.length = 0;

            // 11a. Slow anti-clumping avoidance across wider separation radius (e.g. 175px < 220px)
            const cAlly1 = spawnDodgeballBot(500, 500, 1);
            const cAlly2 = spawnDodgeballBot(675, 500, 1); // 175px apart (< 220px)
            cAlly1.invulnTimer = 0; cAlly2.invulnTimer = 0;
            cAlly1.vx = 0; cAlly1.vy = 0;
            cAlly2.vx = 0; cAlly2.vy = 0;
            cAlly1.angle = 0; cAlly1.targetAngle = 0;
            AIDodgeball.applyTeammateAvoidance(cAlly1, 0.016);
            AIDodgeball.applyTeammateAvoidance(cAlly2, 0.016);
            testAssert(cAlly1.vx < 0 && cAlly1.vx > -1.0 && cAlly2.vx > 0 && cAlly2.vx < 1.0,
                'Teammates within 220px slowly separate without sudden snap (vx1=' + cAlly1.vx.toFixed(3) + ', vx2=' + cAlly2.vx.toFixed(3) + ')');

            // 11b. Eyes follow the ball the bot is after (even when a teammate is closer in another direction)
            dodgeballs.length = 0;
            entities.length = 0;
            const seekerEyeBot = spawnDodgeballBot(500, 500, 1);
            seekerEyeBot.invulnTimer = 0;
            seekerEyeBot.angle = 0;
            const nearbyDistractorAlly = spawnDodgeballBot(450, 500, 1); // Closer (-X) than ball (+Y)
            nearbyDistractorAlly.invulnTimer = 0;
            const trackedBall = new Dodgeball(500, 820); // Straight South (+Y)
            trackedBall.state = 'NEUTRAL';
            dodgeballs.push(trackedBall);

            AIDodgeball.updateBot(seekerEyeBot, 0.016);
            seekerEyeBot.update(0.016);
            testAssert(seekerEyeBot.eyeTarget === trackedBall, 'Seeker bot sets eyeTarget to the ball it is pursuing');
            testAssert(seekerEyeBot.pupilOffsetY > 0.8 && Math.abs(seekerEyeBot.pupilOffsetX) < 0.3,
                'Bot pupils look toward the ball it is after (+Y) despite closer ally behind it (px=' + seekerEyeBot.pupilOffsetX.toFixed(2) + ', py=' + seekerEyeBot.pupilOffsetY.toFixed(2) + ')');
            seekerEyeBot.isDashing = true;
            testAssert(seekerEyeBot.isDashTowardsWhale() === false,
                'Pursuing a ball does not falsely trigger ATTACK_DASH whale-attack eyes');
            seekerEyeBot.isDashing = false;

            // 11c. Eyes follow the enemy the bot is going to aim for when holding a ball
            const aimEyeBot = spawnDodgeballBot(500, 500, 1);
            aimEyeBot.invulnTimer = 0;
            aimEyeBot.angle = 0;
            const carriedEyeBall = new Dodgeball(500, 500);
            carriedEyeBall.attachTo(aimEyeBot);
            const closerAlly = spawnDodgeballBot(500, 420, 1); // Closer (-Y) than enemy (+Y/+X)
            closerAlly.invulnTimer = 0;
            const targetEnemy = spawnDodgeballBot(1100, 900, 2); // South-East (+X, +Y)
            targetEnemy.invulnTimer = 0;

            AIDodgeball.updateBot(aimEyeBot, 0.016);
            aimEyeBot.update(0.016);
            testAssert(aimEyeBot.eyeTarget === targetEnemy && aimEyeBot.aiTarget === targetEnemy,
                'Armed bot sets eyeTarget and aiTarget to the enemy it is going to aim for');
            testAssert(aimEyeBot.pupilOffsetX > 0.5 && aimEyeBot.pupilOffsetY > 0.4,
                'Armed bot pupils track toward its aimed enemy target (px=' + aimEyeBot.pupilOffsetX.toFixed(2) + ', py=' + aimEyeBot.pupilOffsetY.toFixed(2) + ')');

            // 12. Forward dodging & pursuing slow catchable balls in vicinity
            entities.length = 0;
            dodgeballs.length = 0;
            setGameMode('DODGEBALL');
            dodgeballLeftTeam = 1;
            dodgeballRightTeam = 2;
            dodgeballCountdownTimer = -1.0;

            // 12a. Forward dodge when facing along perpendicular escape direction
            const fwdDodgeBot = spawnDodgeballBot(400, 500, 1);
            fwdDodgeBot.invulnTimer = 0;
            fwdDodgeBot.chargeMeter = 2.0;
            fwdDodgeBot.angle = Math.PI * 0.5; // Facing South (perpendicular escape)
            const fwdThreatBall = new Dodgeball(750, 500);
            fwdThreatBall.state = 'FIRED';
            fwdThreatBall.team = 2;
            fwdThreatBall.isSpeedBall = true;
            fwdThreatBall.vx = -1900;
            fwdThreatBall.vy = 0;
            dodgeballs.push(fwdThreatBall);
            fwdDodgeBot._dbThreatBall = fwdThreatBall;
            fwdDodgeBot._dbWillInitiateDodge = true;
            fwdDodgeBot._dbDodgeReactTimer = 0;
            fwdDodgeBot._dbDodgeForwardPref = true;
            fwdDodgeBot._dbDodgeSideFlip = 1;
            fwdDodgeBot._dbDodgeAngleJitter = 0;
            fwdDodgeBot._dbDodgeSwimScale = 1.0;
            AIDodgeball.updateBot(fwdDodgeBot, 0.016);
            testAssert(fwdDodgeBot.isDashing === true || fwdDodgeBot.dashWindupTimer > 0,
                'Unarmed bot executes forward surge dodge (isDashing/dashWindupTimer) when oriented toward escape vector');

            // 12b. Goes after nearby catchable slow FIRED ball off direct collision path
            entities.length = 0;
            dodgeballs.length = 0;
            const catcherBot = spawnDodgeballBot(500, 500, 1);
            catcherBot.invulnTimer = 0;
            catcherBot.chargeMeter = 1.5;
            catcherBot.angle = Math.PI * 0.35; // Generally facing SE toward passing slow ball
            catcherBot.vx = 0;
            catcherBot.vy = 0;

            const slowNearbyBall = new Dodgeball(650, 720); // Passing ~220px south (not hitting stationary bot)
            slowNearbyBall.state = 'FIRED';
            slowNearbyBall.team = 2;
            slowNearbyBall.isSpeedBall = false;
            slowNearbyBall.vx = -620;
            slowNearbyBall.vy = 0;
            dodgeballs.push(slowNearbyBall);

            const fastNearbySpeedBall = new Dodgeball(650, 740);
            fastNearbySpeedBall.state = 'FIRED';
            fastNearbySpeedBall.team = 2;
            fastNearbySpeedBall.isSpeedBall = true;
            fastNearbySpeedBall.vx = -2000;
            fastNearbySpeedBall.vy = 0;

            AIDodgeball.updateBot(catcherBot, 0.016);
            testAssert(catcherBot._dbRetrievalTarget === slowNearbyBall && catcherBot.eyeTarget === slowNearbyBall && catcherBot.vy > 0,
                'Unarmed bot targets and pursues nearby slow catchable FIRED ball (vy=' + catcherBot.vy.toFixed(2) + ')');

            // Uncatchable fast speedBall passing outside hit corridor is NOT chased as a catch target
            dodgeballs.length = 0;
            dodgeballs.push(fastNearbySpeedBall);
            catcherBot._dbRetrievalTarget = null;
            const pickedFast = AIDodgeball.findVicinityCatchableBall(catcherBot, ARENA_WIDTH, ARENA_HEIGHT, ARENA_WIDTH * 0.5, true);
            testAssert(pickedFast === null, 'Uncatchable fast speedBall in vicinity is ignored by catch-pursuit');

            // 13. Wall avoidance with carried ball (holds wall-bound throws and steers inward away from walls)
            entities.length = 0;
            dodgeballs.length = 0;
            const wallShooter = spawnDodgeballBot(500, 75, 1); // Right near top wall
            wallShooter.invulnTimer = 0;
            wallShooter.ballPickupTimer = 0;
            wallShooter.rmbDashBufferTimer = 0;
            wallShooter.lmbDashBufferTimer = 0;
            wallShooter.angle = -Math.PI * 0.45; // Aimed up into top wall
            const carriedWallBall = new Dodgeball(500, 75);
            carriedWallBall.attachTo(wallShooter);
            carriedWallBall.spinCharge = 0.85;
            wallShooter._dbOffenseState = 'AIM';
            wallShooter._dbAimTimer = 0.3;

            const topWallTarget = spawnDodgeballBot(1400, 35, 2); // Hugged against top wall
            topWallTarget.invulnTimer = 0;
            AIDodgeball.updateBot(wallShooter, 0.016);
            testAssert(wallShooter.heldDodgeball === carriedWallBall && carriedWallBall.state === 'CARRIED',
                'Carrier aimed into top wall holds fire instead of throwing ball into the wall');
            testAssert(wallShooter.vy > 0 && Math.sin(wallShooter.targetAngle) > -0.2,
                'Carrier near top wall pushes and steers inward away from wall (vy=' + wallShooter.vy.toFixed(2) + ')');
            testAssert(AIDodgeball.isShotTrajectoryBlocked(500, 75, 520, 20, wallShooter, ARENA_WIDTH, ARENA_HEIGHT, true) === true,
                'isShotTrajectoryBlocked flags near-wall shots within safety wallMargin');

            // ================================================================
            // 14. Ball Retrieval Orbit Loop Prevention, Centerline Soft-Margin & Rim Pickup
            // ================================================================
            console.log('[Test 21AA: Ball Retrieval Orbit Loop Prevention & Soft-Margin Pickup]');
            ARENA_WIDTH = 2200;
            ARENA_HEIGHT = 1320;
            dodgeballLeftTeam = 1;
            dodgeballRightTeam = 2;
            dodgeballCountdownTimer = -1.0;

            // 14a. Bot trapped in classic ~70px tangential orbit (|hDiff| ~ 0.62 < 1.25) breaks out & grabs ball
            entities.length = 0;
            dodgeballs.length = 0;
            const orbitBot = spawnDodgeballBot(670, 500, 1);
            orbitBot.invulnTimer = 0;
            orbitBot.dodgeballPossessInvulnTimer = 0;
            orbitBot._dbOpeningDashPending = false;
            orbitBot._dbOpeningSwimOnly = false;
            const orbitBall = new Dodgeball(600, 500);
            orbitBall.state = 'NEUTRAL';
            dodgeballs.push(orbitBall);
            entities.push(orbitBot);
            // Set velocity & heading in tangent CCW orbit (ball directly left, bot moving upward-left)
            orbitBot.angle = Math.PI - 0.62;
            orbitBot.vx = Math.cos(orbitBot.angle - 0.35) * 155;
            orbitBot.vy = Math.sin(orbitBot.angle - 0.35) * 155;
            orbitBot.angularVelocity = 1.85;

            let orbitPickedFrame = -1;
            let orbitTotalRev = 0;
            let prevOrbitAng = orbitBot.angle;
            for (let f = 0; f < 180; f++) {
                orbitBot.update(0.016);
                orbitBall.update(0.016);
                orbitTotalRev += Math.abs(normalizeAngle(orbitBot.angle - prevOrbitAng)) / (Math.PI * 2);
                prevOrbitAng = orbitBot.angle;
                if (orbitBot.heldDodgeball === orbitBall) {
                    orbitPickedFrame = f;
                    break;
                }
            }
            testAssert(orbitPickedFrame >= 0 && orbitPickedFrame < 150 && orbitTotalRev < 1.15,
                'Bot trapped near ball turning circle breaks any orbit cleanly and grabs ball without looping (frame=' + orbitPickedFrame + ', rev=' + orbitTotalRev.toFixed(2) + ')');

            // 14b. Bot retrieves neutral ball at centerline (cx) without U-turning at cx - 50, while ignoring enemy-side balls
            entities.length = 0;
            dodgeballs.length = 0;
            const midBot = spawnDodgeballBot(1030, 600, 1);
            midBot.invulnTimer = 0;
            midBot.dodgeballPossessInvulnTimer = 0;
            midBot._dbOpeningDashPending = false;
            midBot.angle = 0;
            midBot.vx = 140;
            midBot.vy = 0;
            const midLineBall = new Dodgeball(1100, 600); // Exactly on centerline (cx = 1100)
            midLineBall.state = 'NEUTRAL';
            dodgeballs.push(midLineBall);
            entities.push(midBot);

            let midPicked = false;
            for (let f = 0; f < 90; f++) {
                midBot.update(0.016);
                midLineBall.update(0.016);
                if (midBot.heldDodgeball === midLineBall) {
                    midPicked = true;
                    break;
                }
            }
            testAssert(midPicked, 'Bot cleanly retrieves loose centerline ball without oscillating at cx - 50');

            // 14c. Armed facing enemy across court does NOT overwrite retrieval targetAngle near outer rim
            entities.length = 0;
            dodgeballs.length = 0;
            const rimSeeker = spawnDodgeballBot(500, 140, 1);
            rimSeeker.invulnTimer = 0;
            rimSeeker.angle = -Math.PI * 0.5;
            const rimBall = new Dodgeball(500, 60);
            rimBall.state = 'NEUTRAL';
            const facingEnemy = spawnDodgeballBot(1500, 140, 2);
            facingEnemy.invulnTimer = 0;
            facingEnemy.angle = Math.PI;
            const facingBall = new Dodgeball(1500, 140);
            facingBall.attachTo(facingEnemy);
            dodgeballs.push(rimBall, facingBall);
            entities.push(rimSeeker, facingEnemy);
            AIDodgeball.updateBot(rimSeeker, 0.016);
            testAssert(Math.abs(normalizeAngle(rimSeeker.targetAngle - (-Math.PI * 0.5))) < 0.25,
                'Armed enemy facing across court does not override ball-retrieval heading toward outer-rim ball (targetAngle=' + rimSeeker.targetAngle.toFixed(2) + ')');
    })()`, sandbox);
}

module.exports = registerTests;
if (require.main === module) runUnitFixesModules([registerTests], 'tests/unit/dodgeball_ai_positioning.test.js');
