const { runUnitFixesModules } = require('../helpers/vm_harness');

function registerTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;
        console.log('\n[Test 21AG: Dodgeball Speedball Afterimage & Gray Brush/Scrape Collision FX]');
        vm.runInContext(`
        (() => {
            setGameMode('DODGEBALL');
            dodgeballCountdownTimer = 0;
            entities.length = 0;
            dodgeballs.length = 0;
            particles.length = 0;

            // 1. SpeedBall Trailing Afterimage Verification (PixiJS WebGL & Canvas 2D)
            const normalBallDraw = new Dodgeball(500, 500);
            normalBallDraw.state = 'FIRED';
            normalBallDraw.team = 1;
            normalBallDraw.vx = 600;
            normalBallDraw.vy = 0;
            dodgeballs.push(normalBallDraw);

            let normalCircles = 0;
            const mockPixiG = {
                lineStyle: () => {},
                beginFill: () => {},
                endFill: () => {},
                drawCircle: () => { normalCircles++; },
                moveTo: () => {},
                quadraticCurveTo: () => {},
                lineTo: () => {}
            };
            camera.x = 0; camera.y = 0;
            renderPixiDodgeballs(mockPixiG, camera, 1920, 1080);
            testAssert(normalCircles === 2, 'Non-speedball renders base sphere + specular highlight only (2 circles, no afterimages)');

            const speedBallDraw = new Dodgeball(500, 500);
            speedBallDraw.state = 'FIRED';
            speedBallDraw.team = 2;
            speedBallDraw.vx = 1900;
            speedBallDraw.vy = 0;
            dodgeballs[0] = speedBallDraw;
            testAssert(speedBallDraw.isSpeedBall === true, 'High-velocity ball enters speedBall state');

            let speedCircles = 0;
            const speedCircleXs = [];
            const mockSpeedPixiG = {
                lineStyle: () => {},
                beginFill: () => {},
                endFill: () => {},
                drawCircle: (x) => { speedCircles++; speedCircleXs.push(x); },
                moveTo: () => {},
                quadraticCurveTo: () => {},
                lineTo: () => {}
            };
            renderPixiDodgeballs(mockSpeedPixiG, camera, 1920, 1080);
            testAssert(speedCircles === 6, 'Speedball renders 4 trailing afterimage ghosts + base + highlight (6 circles)');
            testAssert(speedCircleXs[0] < speedCircleXs[3] && speedCircleXs[3] < speedCircleXs[4],
                'Afterimage ghosts trail behind speedball flight vector along -vx direction');

            // 2. Wall Collision Emits Fast-Fading Gray Brush/Scrape FX
            particles.length = 0;
            dodgeballs.length = 0;
            const wallBall = new Dodgeball(10, 500);
            wallBall.state = 'FIRED';
            wallBall.team = 1;
            wallBall.vx = -1500;
            wallBall.vy = 100;
            dodgeballs.push(wallBall);
            wallBall.update(0.016);

            const wallFx = particles.find(p => p.isDodgeballScrape);
            testAssert(wallFx !== undefined, 'Wall collision spawns Dodgeball gray brush/scrape FX');
            testAssert(wallFx && wallFx.maxLife <= 0.25, 'Dodgeball collision scrape FX fades fast (maxLife: ' + (wallFx ? wallFx.maxLife : 'none') + 's)');
            testAssert(wallFx && wallFx.color === '#6b7280', 'Dodgeball collision scrape FX uses gray coloration');
            testAssert(wallFx && wallFx.bits && wallFx.bits[0] && Array.isArray(wallFx.bits[0].polyScratch),
                'Brush/scrape shards use pre-allocated polyScratch arrays for zero-alloc Pixi rendering');

            // 3. Speed-Proportional Ball-to-Ball Collision FX
            particles.length = 0;
            dodgeballs.length = 0;
            const slowB1 = new Dodgeball(600, 500);
            slowB1.state = 'NEUTRAL'; slowB1.vx = 200;
            const slowB2 = new Dodgeball(630, 500);
            slowB2.state = 'NEUTRAL'; slowB2.vx = -50;
            dodgeballs.push(slowB1, slowB2);
            resolveBallCollisions();
            const slowBallFx = particles.find(p => p.isDodgeballScrape);
            testAssert(slowBallFx !== undefined, 'Ball-to-ball collision spawns Dodgeball gray brush/scrape FX');
            let slowMaxBitSpd = 0;
            if (slowBallFx && slowBallFx.bits) {
                for (const bit of slowBallFx.bits) slowMaxBitSpd = Math.max(slowMaxBitSpd, Math.hypot(bit.vx, bit.vy));
            }

            particles.length = 0;
            dodgeballs.length = 0;
            const fastB1 = new Dodgeball(600, 500);
            fastB1.state = 'FIRED'; fastB1.team = 1; fastB1.vx = 1800;
            const fastB2 = new Dodgeball(630, 500);
            fastB2.state = 'FIRED'; fastB2.team = 2; fastB2.vx = -400;
            dodgeballs.push(fastB1, fastB2);
            resolveBallCollisions();
            const fastBallFx = particles.find(p => p.isDodgeballScrape);
            testAssert(fastBallFx !== undefined, 'High-speed ball-to-ball collision spawns scrape FX');
            let fastMaxBitSpd = 0;
            if (fastBallFx && fastBallFx.bits) {
                for (const bit of fastBallFx.bits) fastMaxBitSpd = Math.max(fastMaxBitSpd, Math.hypot(bit.vx, bit.vy));
            }
            testAssert(fastMaxBitSpd > slowMaxBitSpd * 3.0,
                'Scrape brush FX fly out much faster on high-speed ball impacts (' + Math.round(fastMaxBitSpd) + ' vs ' + Math.round(slowMaxBitSpd) + ')');

            // 4. Tusk Collision Emits Scrape FX & Fades Fast
            particles.length = 0;
            dodgeballs.length = 0;
            const tuskTarget = spawnDodgeballBot(900, 500, 2);
            tuskTarget.angle = Math.PI;
            tuskTarget.invulnTimer = 0;
            tuskTarget.dodgeballPossessInvulnTimer = 0;
            tuskTarget.buildInitialSpine();
            entities.push(tuskTarget);

            const tuskInfo = tuskTarget.getTuskLine();
            const tuskBall = new Dodgeball(tuskInfo.tipX - 5, tuskInfo.tipY);
            tuskBall.state = 'FIRED';
            tuskBall.team = 1;
            tuskBall.vx = 1750;
            tuskBall.vy = 0;
            dodgeballs.push(tuskBall);
            tuskBall.update(0.016);

            const tuskFx = particles.find(p => p.isDodgeballScrape);
            testAssert(tuskFx !== undefined, 'Tusk collision emits Dodgeball gray brush/scrape FX');
            if (tuskFx) {
                tuskFx.update(0.26);
                testAssert(tuskFx.life <= 0, 'Scrape FX finishes fading fast within ~0.25s');
            }
        })();
        `, sandbox);

        // ================================================================
        // [Test 21AH: Dodgeball Hit Star Burst FX, Corpse Permanent Daze & Swim Exit, and SpeedBall Shadow Afterimage]
        // ================================================================
        console.log('\n[Test 21AH: Dodgeball Hit Star Burst FX, Corpse Permanent Daze & Swim Exit, and SpeedBall Shadow Afterimage]');
        vm.runInContext(`
        (() => {
            currentMode = 'DODGEBALL';
            dodgeballLeftTeam = 1;
            dodgeballRightTeam = 2;
            reinstantiateDodgeballRound();

            // 1. SpeedBall Shadow Afterimages (Pixi & Canvas 2D)
            dodgeballs.length = 0;
            const speedBall = new Dodgeball(900, 600);
            speedBall.state = 'FIRED';
            speedBall.team = 1;
            speedBall.vx = 1800;
            speedBall.vy = 0;
            speedBall.isSpeedBall = true;
            dodgeballs.push(speedBall);

            let pixiShadowEllipses = 0;
            const mockShadowG = {
                clear() {},
                lineStyle() {},
                beginFill() {},
                endFill() {},
                drawEllipse() { pixiShadowEllipses++; },
                drawCircle() { pixiShadowEllipses++; }
            };
            renderPixiDodgeballShadows(mockShadowG, { x: 0, y: 0 }, 2200, 1320);
            testAssert(pixiShadowEllipses === 5,
                'Pixi SpeedBall shadow renders 4 trailing ghosts + 1 primary shadow (got ' + pixiShadowEllipses + ')');

            speedBall.isSpeedBall = false;
            pixiShadowEllipses = 0;
            renderPixiDodgeballShadows(mockShadowG, { x: 0, y: 0 }, 2200, 1320);
            testAssert(pixiShadowEllipses === 1, 'Normal dodgeball renders only 1 shadow ellipse (no afterimage)');

            // 2. Hit-Whale Star Burst FX (Replaces Slash & Blood)
            particles.length = 0;
            bloodDroplets.length = 0;
            ragdollPieces.length = 0;

            const targetT2 = entities.find(e => !e.isDead && e.team === 2);
            const shooterT1 = entities.find(e => !e.isDead && e.team === 1) || player;
            targetT2.x = 1500;
            targetT2.y = 660;
            targetT2.invulnTimer = 0;
            targetT2.dodgeballPossessInvulnTimer = 0;
            targetT2.buildInitialSpine();

            killWhaleWithHeadshot(targetT2, shooterT1);

            const sliceCount = particles.filter(p => p && p.trail).length;
            const bloodCount = bloodDroplets.length + particles.filter(p => p && p.constructor && p.constructor.name === 'BloodDroplet').length;
            const stars = particles.filter(p => p && p.isDodgeballHitStar);

            testAssert(sliceCount === 0, 'Headshot in dodgeball no longer emits slash swoop FX');
            testAssert(bloodCount === 0, 'Headshot in dodgeball no longer emits blood droplets');
            testAssert(stars.length >= 3 && stars.length <= 5,
                'Headshot emits 3 to 5 stars (emitted ' + stars.length + ')');

            let sizeOk = true;
            let lifeOk = true;
            const maxLives = [];
            for (const st of stars) {
                if (!(st.outerR >= 7 && st.outerR <= 14)) sizeOk = false; // ~half of DODGEBALL_BASE_RADIUS=21
                if (!(st.maxLife >= 1.0 && st.maxLife <= 2.0)) lifeOk = false;
                maxLives.push(st.maxLife);
            }
            testAssert(sizeOk, 'Stars are smaller, ~half the size of a dodgeball');
            testAssert(lifeOk, 'All stars have staggered fade lifetimes within 1.0s to 2.0s');
            const distinctLives = new Set(maxLives.map(v => Math.round(v * 100))).size;
            testAssert(distinctLives === stars.length, 'Stars fade out in staggered distinct orders');

            const corpse = ragdollPieces[ragdollPieces.length - 1];
            testAssert(corpse && corpse.isDodgeballCorpse === true, 'Corpse flagged as Dodgeball corpse');
            testAssert(corpse && corpse.hasPermanentDaze === true, 'Corpse has permanent daze effect');
            testAssert(corpse && corpse.bleedTimer === 0, 'Corpse does not drip blood droplets');

            // Verify PixiRagdollManager renders the 3 flying daze orbs around the Dodgeball corpse
            let dazeOrbCircles = 0;
            let dazeOrbRadius = 0;
            const mockRagdollMgr = new PixiRagdollManager(null, null, 1);
            mockRagdollMgr.dazeGraphics = {
                clear() {},
                lineStyle() {},
                beginFill() {},
                endFill() {},
                drawCircle(x, y, rad) { dazeOrbCircles++; dazeOrbRadius = rad; }
            };
            mockRagdollMgr.updateRagdolls({ x: corpse.x - 400, y: corpse.y - 400 }, 800, 800, ragdollPieces);
            testAssert(dazeOrbCircles === 3 && dazeOrbRadius === 3.5,
                'Dodgeball corpse renders 3 flying daze orbs matching live dazed whales (count=' + dazeOrbCircles + ', r=' + dazeOrbRadius + ')');

            // Verify stars stay near emission anchor while slowly following corpse, behave erratically, & shrink as they fade
            const sampleStar = stars[0];
            const initAnchorX = sampleStar.anchorX;
            const origCorpseX = corpse.x;
            corpse.x = origCorpseX + 200; // shift corpse right
            let prevRelX = sampleStar.relX;
            let headingChanges = 0;
            let lastRelDx = 0;
            let shrunkWhenFading = false;
            for (let step = 0; step < 95; step++) {
                sampleStar.update(0.02);
                if (sampleStar.life <= 0) break;
                const curRelDx = sampleStar.relX - prevRelX;
                if (step > 2 && lastRelDx * curRelDx < 0) headingChanges++;
                lastRelDx = curRelDx;
                prevRelX = sampleStar.relX;
                if (sampleStar.alpha < 0.75 && sampleStar.scale < 0.85) shrunkWhenFading = true;
            }
            testAssert(sampleStar.anchorX > initAnchorX && sampleStar.anchorX < corpse.x,
                'Star emission anchor slowly follows the whale body (' + Math.round(sampleStar.anchorX) + ' between ' + Math.round(initAnchorX) + ' and ' + Math.round(corpse.x) + ')');
            testAssert(headingChanges >= 1, 'Stars fly around erratically in their vicinity (heading reversals=' + headingChanges + ')');
            testAssert(shrunkWhenFading, 'Stars shrink smoothly as they fade out');

            // 3. Corpse Swim-to-End-of-Court & Fade OVER 1.0s AFTER Tusk Reaches Stadium Back Wall (without crossing borders)
            corpse.x = 1600;
            corpse.y = 480;
            corpse.nodes[0].angle = Math.PI; // Start facing AWAY (left) to verify front-facing turn toward right wall (0)
            corpse.angle = Math.PI;
            let swimStartY = null;
            let maxHeadX = corpse.nodes[0].x;
            let maxTuskTipX = corpse.getTuskLine().tipX;
            let maxYDrift = 0;
            let swimFinalAngle = corpse.angle;
            let sawSwimExit = false;
            let sawGetUpBeforeSwim = false;
            let movedDuringGetUp = false;
            let getUpPrevElev = -1;
            let getUpMonotonic = true;
            let getUpStartX = null;
            let elevWhenSwimBegan = null;
            let fadedEarlyBeforeWall = false;
            let wallReachedTime = null;
            let simElapsed = 0;
            let alphaAtHalfSecFade = null;
            let enteredXpDissolve = false;
            let dazeMaintainedDuringSwim = true;
            let wentPastBorder = false;

            const rightWallX = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : 2200);
            const wallH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : 1320);

            for (let t = 0; t < 400; t++) {
                corpse.update(0.025);
                simElapsed += 0.025;
                if (corpse.isSwimmingToWall) {
                    sawSwimExit = true;
                    if (corpse.isGettingUp) {
                        sawGetUpBeforeSwim = true;
                        if (getUpStartX === null && corpse.nodes && corpse.nodes[0]) {
                            getUpStartX = corpse.nodes[0].x;
                        } else if (getUpStartX !== null && corpse.nodes && corpse.nodes[0] && Math.abs(corpse.nodes[0].x - getUpStartX) > 0.01) {
                            movedDuringGetUp = true;
                        }
                        if (corpse.sinkElevation + 1e-6 < getUpPrevElev) {
                            getUpMonotonic = false;
                        }
                        getUpPrevElev = corpse.sinkElevation;
                    } else if (elevWhenSwimBegan === null) {
                        elevWhenSwimBegan = corpse.sinkElevation;
                    }
                    if (!corpse.hasPermanentDaze) dazeMaintainedDuringSwim = false;
                    if (!corpse.hasReachedBackWall && (corpse.corpseAlpha < 0.895 || corpse.corpseAlpha > 0.905)) {
                        fadedEarlyBeforeWall = true;
                    }
                    if (corpse.hasReachedBackWall && wallReachedTime === null) {
                        wallReachedTime = simElapsed;
                    }
                    if (wallReachedTime !== null && alphaAtHalfSecFade === null && (simElapsed - wallReachedTime) >= 0.48) {
                        alphaAtHalfSecFade = corpse.corpseAlpha;
                    }
                    if (corpse.nodes && corpse.nodes[0]) {
                        if (swimStartY === null) swimStartY = corpse.nodes[0].y;
                        maxYDrift = Math.max(maxYDrift, Math.abs(corpse.nodes[0].y - swimStartY));
                        swimFinalAngle = corpse.nodes[0].angle;
                        maxHeadX = Math.max(maxHeadX, corpse.nodes[0].x);
                    }
                    maxTuskTipX = Math.max(maxTuskTipX, corpse.getTuskLine().tipX);
                }
                if (corpse.isDematerializing) enteredXpDissolve = true;
                for (const n of corpse.nodes) {
                    if (n.x < 0 || n.x > rightWallX || n.y < 0 || n.y > wallH) wentPastBorder = true;
                }
                const tLine = corpse.getTuskLine();
                if (tLine.tipX < -0.5 || tLine.tipX > rightWallX + 0.5 || tLine.tipY < -0.5 || tLine.tipY > wallH + 0.5) {
                    wentPastBorder = true;
                }
                if (corpse.hasBurstIntoOrbs) break;
            }
            const totalWallFadeDur = (wallReachedTime !== null) ? (simElapsed - wallReachedTime) : 0;

            testAssert(sawSwimExit === true, 'Corpse enters swim-to-wall exit phase');
            testAssert(sawGetUpBeforeSwim === true && getUpMonotonic === true && movedDuringGetUp === false && Math.abs((elevWhenSwimBegan || 0) - 1.0) < 1e-6,
                'Corpse smoothly reverses sink/shrink elevation back to 1.0 in place right before swimming back (swimStartElev=' + (elevWhenSwimBegan !== null ? elevWhenSwimBegan.toFixed(2) : 'n/a') + ')');
            testAssert(enteredXpDissolve === false, 'Dodgeball corpse does not enter XP-orb dematerialization');
            testAssert(dazeMaintainedDuringSwim === true, 'Corpse maintains permanent daze effect while swimming back to court end');
            testAssert(maxYDrift < 2.0, 'Corpse stays in its Y lane while swimming straight to end of court (maxYDrift=' + maxYDrift.toFixed(1) + ')');
            testAssert(Math.abs(swimFinalAngle) < 0.08, 'Team 2 corpse faces straight FRONT (angle ~ 0) toward right back wall (got ' + swimFinalAngle.toFixed(3) + ')');
            testAssert(fadedEarlyBeforeWall === false, 'Swimming corpse stays 90% opaque (0.90) until tusk reaches the back of the stadium');
            testAssert(Math.abs(maxTuskTipX - rightWallX) <= 3.0,
                'Tusk tip reaches the right stadium back wall cleanly (tipX=' + maxTuskTipX.toFixed(1) + ', wall=' + rightWallX + ')');
            testAssert(alphaAtHalfSecFade !== null && alphaAtHalfSecFade > 0.35 && alphaAtHalfSecFade < 0.65 && Math.abs(totalWallFadeDur - 1.0) < 0.08,
                'After tusk reaches wall, corpse fades in 1.0 second (midAlpha=' + (alphaAtHalfSecFade !== null ? alphaAtHalfSecFade.toFixed(2) : 'n/a') + ', dur=' + totalWallFadeDur.toFixed(2) + 's)');
            testAssert(corpse.hasBurstIntoOrbs === true && corpse.corpseAlpha === 0, 'Corpse finishes fading completely');
            testAssert(wentPastBorder === false, 'Corpse body and tusk never cross any stadium borders');

            // Verify Team 1 corpse approaching Left back wall (x = 0) reaches left wall & fades in 1.0s inside borders
            ragdollPieces.length = 0;
            const targetT1 = entities.find(e => !e.isDead && e.team === 1 && !e.isPlayer) || player;
            targetT1.invulnTimer = 0;
            targetT1.dodgeballPossessInvulnTimer = 0;
            targetT1.x = 320;
            targetT1.y = 660;
            targetT1.vx = -600; // Fast launch toward left border to also test border clamp!
            targetT1.vy = 0;
            targetT1.buildInitialSpine();
            killWhaleWithHeadshot(targetT1, targetT2);
            const t1Corpse = ragdollPieces[ragdollPieces.length - 1];
            let minT1TuskTipX = t1Corpse.getTuskLine().tipX;
            let t1BorderViolated = false;
            for (let t = 0; t < 400; t++) {
                t1Corpse.update(0.025);
                const tl = t1Corpse.getTuskLine();
                minT1TuskTipX = Math.min(minT1TuskTipX, tl.tipX);
                if (tl.tipX < -0.5 || tl.tipX > rightWallX + 0.5) t1BorderViolated = true;
                for (const n of t1Corpse.nodes) {
                    if (n.x < 0 || n.x > rightWallX || n.y < 0 || n.y > wallH) t1BorderViolated = true;
                }
                if (t1Corpse.hasBurstIntoOrbs) break;
            }
            testAssert(t1Corpse.hasBurstIntoOrbs === true && minT1TuskTipX >= -0.5 && !t1BorderViolated,
                'Team 1 corpse tusk reaches left back wall and fades cleanly without crossing stadium borders (minTipX=' + minT1TuskTipX.toFixed(1) + ')');
        })();
        `, sandbox);

        // ================================================================
        // [Test 21AI: Stray Ball Speed Shadows, Smooth Pickup Shadow Lift, & Tusk Scrape 2x/sec Energy Cap]
        // ================================================================
        console.log('\n[Test 21AI: Stray Ball Speed Shadows, Smooth Pickup Shadow Lift, & Tusk Scrape 2x/sec Energy Cap]');
        vm.runInContext(`
        (() => {
            currentMode = 'DODGEBALL';
            dodgeballLeftTeam = 1;
            dodgeballRightTeam = 2;
            reinstantiateDodgeballRound();

            // 1. Stray (NEUTRAL, hasTouchedGround=true) speed-dependent shadows while keeping getElevation() === 0
            dodgeballs.length = 0;
            const stray = new Dodgeball(800, 500);
            stray.state = 'NEUTRAL';
            stray.hasTouchedGround = true;
            dodgeballs.push(stray);

            testAssert(stray.getShadowElevation() === 0.0, 'Stationary stray ball has 0.0 shadow elevation');

            stray.vx = 300;
            stray.vy = 0;
            const slowShadowE = stray.getShadowElevation();
            testAssert(stray.getElevation() === 0.0, 'Grounded stray rolling ball preserves physics getElevation() === 0.0');
            testAssert(slowShadowE > 0.05, 'Moving stray ball (300 px/s) produces non-zero speed shadow elevation (' + slowShadowE.toFixed(3) + ')');

            stray.vx = 720;
            const fastShadowE = stray.getShadowElevation();
            testAssert(fastShadowE > slowShadowE + 0.15, 'Faster stray ball has higher shadow elevation (' + fastShadowE.toFixed(3) + ' > ' + slowShadowE.toFixed(3) + ')');

            let recordedYFast = 0, recordedYSlow = 0, recordedRadFast = 0, recordedRadSlow = 0;
            const mockShadowG = {
                clear() {}, lineStyle() {}, beginFill() {}, endFill() {},
                drawEllipse(x, y, rx, ry) { recordedYFast = y; recordedRadFast = rx; }
            };
            renderPixiDodgeballShadows(mockShadowG, { x: 0, y: 0 }, 2200, 1320);
            stray.vx = 0;
            const mockShadowSlowG = {
                clear() {}, lineStyle() {}, beginFill() {}, endFill() {},
                drawEllipse(x, y, rx, ry) { recordedYSlow = y; recordedRadSlow = rx; }
            };
            renderPixiDodgeballShadows(mockShadowSlowG, { x: 0, y: 0 }, 2200, 1320);
            testAssert(recordedYFast > recordedYSlow + 8 && recordedRadFast > recordedRadSlow + 2,
                'Fast stray ball shadow visibly offsets and expands compared to stationary ball');

            // 2. Smooth shadow raise animation on pickup
            const picker = entities.find(e => !e.isDead && e.team === 1) || player;
            picker.isDashing = false;
            const floorBall = new Dodgeball(picker.x + 60, picker.y);
            floorBall.vx = 0;
            floorBall.vy = 0;
            floorBall.hasTouchedGround = true;
            floorBall.attachTo(picker);

            const e0 = floorBall.getShadowElevation();
            floorBall.update(0.06);
            const e1 = floorBall.getShadowElevation();
            floorBall.update(0.06);
            const e2 = floorBall.getShadowElevation();
            floorBall.update(0.15);
            const e3 = floorBall.getShadowElevation();
            testAssert(e0 === 0.0 && e1 > e0 && e2 > e1 && e3 > e2 && Math.abs(e3 - 0.38) < 0.02,
                'Carried ball shadow smoothly animates upward on pickup (' + [e0, e1, e2, e3].map(v => v.toFixed(3)).join(' -> ') + ')');

            // 3. Tusk-to-ball scrape FX: requires ball motion OR dashing whale, and caps at 2x/sec
            particles.length = 0;
            const testWhale = spawnDodgeballBot(900, 500, 1);
            testWhale.angle = 0;
            testWhale.isDashing = false;
            testWhale._dbTuskScrapeCooldown = 0;

            const idleBall = new Dodgeball(980, 500);
            idleBall.vx = 0;
            idleBall.vy = 0;
            idleBall.tuskScrapeCooldown = 0;

            // Stationary ball + non-dashing whale => NO FX
            knockIdleDodgeball(idleBall, testWhale, 1, 0, testWhale.x, testWhale.y, 40, 980, 500);
            testAssert(particles.filter(p => p && p.isDodgeballScrape).length === 0,
                'Non-dashing whale touching stationary ball does NOT emit scrape FX');

            // Reset velocities to stationary, but whale IS dashing => EMITS FX once
            idleBall.vx = 0;
            idleBall.vy = 0;
            idleBall.tuskScrapeCooldown = 0;
            testWhale.isDashing = true;
            testWhale._dbTuskScrapeCooldown = 0;
            knockIdleDodgeball(idleBall, testWhale, 1, 0, testWhale.x, testWhale.y, 40, 980, 500);
            testAssert(particles.filter(p => p && p.isDodgeballScrape).length === 1,
                'Dashing whale knocking stationary ball emits scrape FX');

            // Moving ball hitting non-dashing whale tusk emits FX, but spamming 20 times in 0.8s stays capped at <= 2
            particles.length = 0;
            const rateWhale = spawnDodgeballBot(1100, 500, 2);
            rateWhale.angle = Math.PI;
            rateWhale.isDashing = false;
            rateWhale._dbTuskScrapeCooldown = 0;
            const spamBall = new Dodgeball(1000, 500);
            spamBall.tuskScrapeCooldown = 0;

            let emittedCount = 0;
            for (let step = 0; step < 16; step++) {
                // Advance 0.05s per hit (16 hits over 0.80s)
                spamBall.update(0.05);
                rateWhale._dbTuskScrapeCooldown = Math.max(0, (rateWhale._dbTuskScrapeCooldown || 0) - 0.05);
                if (trySpawnTuskBallScrapeFX(spamBall, rateWhale, 1020, 500, Math.PI, 900, 0.95, 900)) {
                    emittedCount++;
                }
            }
            testAssert(emittedCount === 2,
                'Repeated tusk-to-ball hits over 0.80s are strictly capped to 2x/sec (emitted ' + emittedCount + ')');
        })();
        `, sandbox);
}

module.exports = registerTests;
if (require.main === module) runUnitFixesModules([registerTests], 'tests/unit/dodgeball_fx_and_corpses.test.js');
