const { runUnitFixesModules } = require('../helpers/vm_harness');

function registerTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;
    vm.runInContext(`(() => {
            console.log('[Test 12: Harpoon Scrape & Impact Visual FX]');

            // 12A. Obstacle Scrape FX
            const fxShooter = new Narwhal(false, 300, 500, "FxShooter", 'DEFAULT', false, 1);
            fxShooter.buildInitialSpine();
            fxShooter.harpoon = new HarpoonProjectile(fxShooter);
            fxShooter.harpoon.isDocked = false;
            fxShooter.harpoon.state = 'FLYING';
            fxShooter.harpoon.x = 500;
            fxShooter.harpoon.y = 552;
            fxShooter.harpoon.rootX = 460;
            fxShooter.harpoon.rootY = 552;
            fxShooter.harpoon.tipX = 500;
            fxShooter.harpoon.tipY = 552;
            fxShooter.harpoon.vx = 800;
            fxShooter.harpoon.vy = 0;
            fxShooter.harpoon.angle = 0;

            const rockObs = {
                id: 'rock_test_1',
                x: 500,
                y: 500,
                radius: 40,
                baseColor: '#6b7280',
                resolveCircleCollision: (cx, cy, r) => null
            };

            particles.length = 0;
            harpoonScrapeFXEnabled = true;
            harpoonImpactFXEnabled = true;

            projectileManager.checkHarpoonCollisions(fxShooter.harpoon, [], 0, [rockObs]);
            testAssert(fxShooter.harpoon.state === 'FLYING', 'Harpoon scraping obstacle continues flying without stopping or anchoring');

            const scrapeFx = particles.find(p => p.isHarpoonScrape);
            testAssert(scrapeFx !== undefined, 'Harpoon grazing obstacle emits harpoon_scrape FX');
            testAssert(scrapeFx && scrapeFx.color === '#6b7280', 'harpoon_scrape on obstacle takes obstacle coloration (#6b7280)');
            testAssert(scrapeFx && Math.abs(scrapeFx.baseOpacity - 0.80) < 0.001, 'harpoon_scrape has strictly 80% opacity');
            testAssert(scrapeFx && scrapeFx.bits && scrapeFx.bits.length >= 18, 'harpoon_scrape contains many little fast-moving bits of debris (>= 18)');

            let allBitsForward = true;
            if (scrapeFx && scrapeFx.bits) {
                for (let b of scrapeFx.bits) {
                    if (b.vx <= 0) allBitsForward = false;
                }
            }
            testAssert(allBitsForward === true, 'All debris bits move in the forward direction of the harpoon');

            // 12B. Tusk Scrape FX (Graze without line intersection)
            const tuskEnemy = new Narwhal(false, 700, 700, "TuskEnemy", 'DEFAULT', false, 2);
            tuskEnemy.buildInitialSpine();
            // Body is far down at y=700; tusk extends up from y=570 to y=530
            tuskEnemy.getTuskLine = () => ({
                rootX: 700, rootY: 570,
                tipX: 700, tipY: 530,
                isDummy: false
            });

            fxShooter.harpoon.x = 690;
            fxShooter.harpoon.y = 515;
            fxShooter.harpoon.rootX = 650;
            fxShooter.harpoon.rootY = 515;
            fxShooter.harpoon.tipX = 690;
            fxShooter.harpoon.tipY = 515;
            fxShooter.harpoon.vx = 800;
            fxShooter.harpoon.vy = 0;
            fxShooter.harpoon.angle = 0;
            fxShooter.harpoon.state = 'FLYING';
            if (fxShooter.harpoon._scrapedWhaleSet) fxShooter.harpoon._scrapedWhaleSet.clear();

            particles.length = 0;
            projectileManager.checkHarpoonCollisions(fxShooter.harpoon, [tuskEnemy], 1, []);
            testAssert(fxShooter.harpoon.state === 'FLYING', 'Harpoon scraping enemy tusk continues flying without collision deflection');

            const tuskScrapeFx = particles.find(p => p.isHarpoonScrape);
            testAssert(tuskScrapeFx !== undefined, 'Harpoon grazing tusk emits harpoon_scrape FX');
            testAssert(tuskScrapeFx && tuskScrapeFx.color === tuskEnemy.getTuskColor(), "harpoon_scrape on tusk takes the tusk color (#ece3d4)");
            testAssert(tuskScrapeFx && Math.abs(tuskScrapeFx.baseOpacity - 0.80) < 0.001, 'harpoon_scrape on tusk has strictly 80% opacity');

            // 12C. Obstacle Direct Impact FX (Embedding / Anchoring)
            fxShooter.harpoon.x = 500;
            fxShooter.harpoon.y = 538;
            fxShooter.harpoon.rootX = 460;
            fxShooter.harpoon.rootY = 538;
            fxShooter.harpoon.tipX = 500;
            fxShooter.harpoon.tipY = 538;
            fxShooter.harpoon.state = 'FLYING';

            const solidRock = {
                id: 'rock_solid_1',
                x: 500,
                y: 500,
                radius: 40,
                baseColor: '#64748b',
                resolveCircleCollision: (cx, cy, r) => ({ nx: 0, ny: 1, overlap: 8.0 })
            };

            particles.length = 0;
            projectileManager.checkHarpoonCollisions(fxShooter.harpoon, [], 0, [solidRock]);
            testAssert(fxShooter.harpoon.isLodgedInObstacle === true, 'Harpoon directly striking obstacle anchors / lodges');

            const obsImpactFx = particles.find(p => p.isHarpoonImpact);
            testAssert(obsImpactFx !== undefined, 'Harpoon impacting obstacle emits harpoon_impact FX');
            testAssert(obsImpactFx && obsImpactFx.color === '#64748b', 'harpoon_impact on obstacle takes obstacle coloration (#64748b)');
            testAssert(obsImpactFx && Math.abs(obsImpactFx.baseOpacity - 0.80) < 0.001, 'harpoon_impact has strictly 80% opacity');
            testAssert(obsImpactFx && obsImpactFx.bits && obsImpactFx.bits.length >= 20, 'harpoon_impact renders random shaped and sized bits of debris (>= 20)');
            testAssert(obsImpactFx && obsImpactFx.shards === undefined, 'harpoon_impact has ZERO crescent slash blades');

            let bitsFlyOutward = true;
            const outwardAngle = obsImpactFx.angle;
            const outNx = Math.cos(outwardAngle);
            const outNy = Math.sin(outwardAngle);
            for (let b of obsImpactFx.bits) {
                if (b.vx * outNx + b.vy * outNy < -20) bitsFlyOutward = false;
            }
            testAssert(bitsFlyOutward === true, 'Hydrodynamic debris bits fly outward away from obstacle into water');

            // 12D. Tusk Direct Impact FX (Clash Deflection)
            fxShooter.harpoon.x = 700;
            fxShooter.harpoon.y = 550;
            fxShooter.harpoon.rootX = 660;
            fxShooter.harpoon.rootY = 550;
            fxShooter.harpoon.tipX = 720;
            fxShooter.harpoon.tipY = 550;
            fxShooter.harpoon.state = 'FLYING';

            particles.length = 0;
            projectileManager.checkHarpoonCollisions(fxShooter.harpoon, [tuskEnemy], 1, []);
            testAssert(fxShooter.harpoon.state === 'DEFLECTED', 'Harpoon striking enemy tusk directly triggers DEFLECTED state');

            const tuskImpactFx = particles.find(p => p.isHarpoonImpact);
            testAssert(tuskImpactFx !== undefined, 'Harpoon striking enemy tusk emits harpoon_impact FX');
            testAssert(tuskImpactFx && tuskImpactFx.color === tuskEnemy.getTuskColor(), "harpoon_impact on tusk takes the tusk color (#ece3d4)");
            testAssert(tuskImpactFx && tuskImpactFx.isTusk === true, 'harpoon_impact marks isTusk = true');
            testAssert(tuskImpactFx && Math.abs(tuskImpactFx.baseOpacity - 0.80) < 0.001, 'harpoon_impact on tusk has strictly 80% opacity');

            let allTuskBitsSmall = true;
            if (tuskImpactFx && tuskImpactFx.bits) {
                for (let b of tuskImpactFx.bits) {
                    if (b.size > 3.8) allTuskBitsSmall = false;
                }
            }
            testAssert(allTuskBitsSmall === true, 'All debris chunks from tusk impact are strictly of the small variety (<= 3.8px)');

            // Test Robo tusk impact coloration
            tuskEnemy.isRobo = true;
            fxShooter.harpoon.state = 'FLYING';
            particles.length = 0;
            projectileManager.checkHarpoonCollisions(fxShooter.harpoon, [tuskEnemy], 1, []);
            const roboTuskImpactFx = particles.find(p => p.isHarpoonImpact);
            testAssert(roboTuskImpactFx && roboTuskImpactFx.color === '#9ca3af', 'harpoon_impact on robo tusk takes robo tusk steel coloration (#9ca3af)');
            tuskEnemy.isRobo = false;

            // 12E. O Menu FX Section Toggles
            harpoonScrapeFXEnabled = false;
            particles.length = 0;
            spawnHarpoonScrapeFX(500, 500, 0, '#6b7280', 600);
            testAssert(particles.length === 0, 'Disabling harpoonScrapeFX in O menu suppresses harpoon_scrape generation');
            harpoonScrapeFXEnabled = true;

            harpoonImpactFXEnabled = false;
            particles.length = 0;
            spawnHarpoonImpactFX(500, 500, 0, '#ffffff', true);
            testAssert(particles.length === 0, 'Disabling harpoonImpactFX in O menu suppresses harpoon_impact generation');
            harpoonImpactFXEnabled = true;

            // 12F. Canvas 2D & Pixi WebGL Rendering Verification
            let localDepth = 0, localMinDepth = 0;
            const localCtx = {
                save() { localDepth++; },
                restore() { localDepth--; if (localDepth < localMinDepth) localMinDepth = localDepth; },
                beginPath() {},
                moveTo() {},
                lineTo() {},
                closePath() {},
                fill() {},
                stroke() {},
                arc() {},
                set globalAlpha(v) {},
                set fillStyle(v) {},
                set strokeStyle(v) {},
                set lineWidth(v) {},
                translate() {},
                rotate() {},
                scale() {},
                fillRect() {},
                strokeRect() {},
                rect() {},
                setLineDash() {},
                quadraticCurveTo() {},
                bezierCurveTo() {}
            };

            let pixiPolysDrawn = 0;
            const mockPixiG = {
                lineStyle: () => {},
                beginFill: () => {},
                endFill: () => {},
                drawCircle: () => {},
                drawPolygon: () => { pixiPolysDrawn++; }
            };
            if (scrapeFx) {
                scrapeFx.drawPixi(mockPixiG);
                testAssert(pixiPolysDrawn > 0, 'harpoon_scrape renders native WebGL polygons in Pixi');
            }

            const prevPixiPolys = pixiPolysDrawn;
            if (obsImpactFx) {
                obsImpactFx.drawPixi(mockPixiG);
                testAssert(pixiPolysDrawn > prevPixiPolys, 'harpoon_impact renders native WebGL polygon debris bits in Pixi');
            }

            // [Test 13: Harpoon Motion Blur, Dynamic Floor Shadows, Dropping Illusion, Silt Burst & Bubbles]
            console.log('[Test 13: Harpoon Motion Blur, Dynamic Floor Shadows, Dropping Illusion, Silt Burst & Bubbles]');

            // 13A. Firing Bubbles & Reset State
            const bubbleShooter = new Narwhal(true, 500, 500, "BubbleShooter", 'DEFAULT', false, 1);
            bubbleShooter.buildInitialSpine();
            bubbleShooter.harpoon = new HarpoonProjectile(bubbleShooter);
            projectileManager.register(bubbleShooter.harpoon);
            testAssert(bubbleShooter.harpoon.isDocked === true, 'Harpoon is initially docked');

            bubbleParticles.length = 0;
            bubbleShooter.harpoon.fire();
            testAssert(bubbleShooter.harpoon.isDocked === false, 'Harpoon is undocked after fire');
            testAssert(bubbleShooter.harpoon.state === 'FLYING', 'Harpoon is in FLYING state');
            testAssert(bubbleShooter.harpoon.elevation === 1.0, 'Harpoon elevation reset to 1.0 on fire');
            testAssert(bubbleShooter.harpoon.isDropping === false, 'Harpoon isDropping is false on fire');
            testAssert(bubbleShooter.harpoon.dropProgress === 0.0, 'Harpoon dropProgress is 0.0 on fire');
            testAssert(bubbleShooter.harpoon.hasHitFloor === false, 'Harpoon hasHitFloor is false on fire');
            testAssert(bubbleParticles.length >= 3 && bubbleParticles.length <= 6, 'Firing harpoon emits 3 to 6 bubbles along the shaft (spawned: ' + bubbleParticles.length + ')');

            // 13B. In-Flight Bubbles (~2 bubbles per second)
            bubbleParticles.length = 0;
            bubbleShooter.harpoon.flightBubbleAccum = 0.0;
            bubbleShooter.harpoon.update(0.25, []);
            testAssert(bubbleParticles.length === 0, 'No in-flight bubbles emitted before 0.5s threshold');
            bubbleShooter.harpoon.update(0.26, []);
            testAssert(bubbleParticles.length === 1, 'In-flight bubble emitted when flightBubbleAccum reaches 0.5s (~2/sec)');

            // 13C. Dropping Illusion at Max Range
            bubbleShooter.harpoon.dock();
            bubbleShooter.harpoon.fire();
            bubbleShooter.harpoon.distanceTraveled = bubbleShooter.harpoon.maxRange + 10;
            bubbleShooter.harpoon.update(0.016, []);
            testAssert(bubbleShooter.harpoon.state === 'UNANCHORED', 'Harpoon reaching max range enters UNANCHORED state');
            testAssert(bubbleShooter.harpoon.isDropping === true, 'Harpoon initiates dropping illusion (isDropping = true)');
            testAssert(bubbleShooter.harpoon.hasHitFloor === false, 'Harpoon has not hit floor immediately upon max range');

            // Advance drop progress halfway
            const initElev = bubbleShooter.harpoon.elevation;
            bubbleShooter.harpoon.update(0.325, []); // ~halfway through 0.65s drop
            testAssert(bubbleShooter.harpoon.elevation < initElev, 'Harpoon elevation decreases smoothly during drop');
            testAssert(bubbleShooter.harpoon.dropProgress > 0.4 && bubbleShooter.harpoon.dropProgress < 0.6, 'Drop progress advances towards floor');

            // 13D. Seabed Floor Contact & Silt Burst
            siltParticles.length = 0;
            bubbleShooter.harpoon.update(0.35, []); // dropProgress reaches 1.0
            testAssert(bubbleShooter.harpoon.dropProgress >= 1.0, 'Drop progress reached 1.0');
            testAssert(bubbleShooter.harpoon.hasHitFloor === true, 'hasHitFloor flag set to true');
            testAssert(bubbleShooter.harpoon.elevation === 0.0, 'Harpoon elevation reaches 0.0 at floor');
            testAssert(siltParticles.length > 0, 'Harpoon hitting seabed floor emits silt burst FX (spawned: ' + siltParticles.length + ')');

            // Further updates on floor do not re-trigger silt burst
            const currentSiltCount = siltParticles.length;
            bubbleShooter.harpoon.update(0.10, []);
            testAssert(siltParticles.length === currentSiltCount, 'No duplicate silt bursts while resting on seabed');

            // Retract restores elevation
            bubbleShooter.harpoon.retract();
            testAssert(bubbleShooter.harpoon.isDropping === false, 'Retract resets isDropping');
            testAssert(bubbleShooter.harpoon.hasHitFloor === false, 'Retract resets hasHitFloor');
            testAssert(bubbleShooter.harpoon.elevation > 0.0, 'Retract lifts harpoon off seabed floor');

            // 13E. Harpoon Impact Cavitation Bubbles (2 to 6 bubbles)
            bubbleParticles.length = 0;
            spawnHarpoonImpactFX(600, 600, 0, '#64748b', false);
            testAssert(bubbleParticles.length >= 2 && bubbleParticles.length <= 6, 'harpoon_impact emits 2 to 6 accompanying bubbles (spawned: ' + bubbleParticles.length + ')');

            // 13F. Harpoon & Tether Dynamic Ground Shadows (Floor Convergence)
            let shadowPolysDrawn = 0;
            let shadowLinesDrawn = 0;
            const mockShadowG = {
                lineStyle: () => { shadowLinesDrawn++; },
                beginFill: () => {},
                endFill: () => {},
                drawCircle: () => {},
                drawPolygon: () => { shadowPolysDrawn++; },
                moveTo: () => {},
                lineTo: () => {}
            };

            // Pixi Harpoon Shadow at elevation 1.0 vs 0.0
            bubbleShooter.harpoon.elevation = 1.0;
            shadowPolysDrawn = 0;
            shadowLinesDrawn = 0;
            bubbleShooter.harpoon.renderPixiShadow(mockShadowG, 0.65);
            testAssert(shadowPolysDrawn > 0, 'Harpoon spear shadow rendered in Pixi WebGL');
            testAssert(shadowLinesDrawn > 0, 'Rope tether shadow rendered in Pixi WebGL');

            // ProjectileManager shadow batching
            shadowPolysDrawn = 0;
            projectileManager.renderPixiShadows(mockShadowG);
            testAssert(shadowPolysDrawn > 0, 'ProjectileManager.renderPixiShadows batches shadows for all active harpoons');

            // Disabling shadow setting suppresses shadows
            harpoonShadowEnabled = false;
            shadowPolysDrawn = 0;
            bubbleShooter.harpoon.renderPixiShadow(mockShadowG, 0.65);
            testAssert(shadowPolysDrawn === 0, 'harpoonShadowEnabled = false suppresses harpoon shadow rendering');
            harpoonShadowEnabled = true;

            // 13G. Speed-Proportional Motion Blur
            let blurPolysDrawn = 0;
            const mockBlurG = {
                lineStyle: () => {},
                beginFill: () => {},
                endFill: () => {},
                drawCircle: () => {},
                drawPolygon: () => { blurPolysDrawn++; },
                moveTo: () => {},
                lineTo: () => {}
            };

            // Fast flying harpoon (speed = 1000 > 120 threshold)
            bubbleShooter.harpoon.state = 'FLYING';
            bubbleShooter.harpoon.vx = 1000;
            bubbleShooter.harpoon.vy = 0;
            blurPolysDrawn = 0;
            bubbleShooter.harpoon.renderPixi(mockBlurG);
            testAssert(blurPolysDrawn > 5, 'Fast harpoon renders speed-proportional motion blur ghost passes');

            // Slow / stationary harpoon (speed = 0 <= 120 threshold)
            bubbleShooter.harpoon.vx = 0;
            bubbleShooter.harpoon.vy = 0;
            blurPolysDrawn = 0;
            bubbleShooter.harpoon.renderPixi(mockBlurG);
            testAssert(blurPolysDrawn === 5, 'Slow/stationary harpoon skips motion blur ghost passes');

            // Disabling motion blur setting suppresses blur passes even at high speed
            harpoonMotionBlurEnabled = false;
            bubbleShooter.harpoon.vx = 1000;
            bubbleShooter.harpoon.vy = 0;
            blurPolysDrawn = 0;
            bubbleShooter.harpoon.renderPixi(mockBlurG);
            testAssert(blurPolysDrawn === 5, 'harpoonMotionBlurEnabled = false suppresses motion blur ghost passes');
            harpoonMotionBlurEnabled = true;

            // [Test 14: Harpoon Whale 3-Line Aim Reticle System]
            console.log('[Test 14: Harpoon Whale 3-Line Aim Reticle System]');

            const reticleWhale = new Narwhal(true, 500, 500, "ReticleShooter", 'DEFAULT', false, 1);
            reticleWhale.buildInitialSpine();
            reticleWhale.isPlayer = true;
            reticleWhale.isHarpoonWhale = true;
            reticleWhale.angle = 0;
            reticleWhale.harpoon = new HarpoonProjectile(reticleWhale);
            projectileManager.register(reticleWhale.harpoon);
            player = reticleWhale;

            mouse.x = 800;
            mouse.y = 500;
            camera.x = 0;
            camera.y = 0;

            // 14A. Initial Docked Baseline Reticle
            const initReticle = reticleWhale.harpoon.getReticleState(camera);
            testAssert(initReticle !== null, 'Reticle state is active when playing as harpoon whale');
            testAssert(initReticle && initReticle.opacity === 0.90, 'Reticle lines are strictly 90% opaque');
            testAssert(initReticle && initReticle.fillColorHex === 0xffffff, 'Baseline docked reticle is white');
            testAssert(initReticle && initReticle.fillColorCss === '#ffffff', 'Baseline CSS color is white');
            testAssert(initReticle && initReticle.currentGap === 6.0, 'Baseline reticle gap is 6.0px');

            // 14B. Facing Angle Lag
            // Whale faces angle 0 (due East). Move mouse to (500, 800) (due South).
            mouse.x = 500;
            mouse.y = 800;
            const laggedReticle = reticleWhale.harpoon.getReticleState(camera);
            const snoutPos = reticleWhale.harpoon.getSnoutPosition();
            testAssert(laggedReticle !== null, 'Lagged reticle exists');
            testAssert(Math.abs(laggedReticle.cy - snoutPos.y) < 1.0, 'Reticle position is lagged by whale facing angle (y follows facing angle 0)');
            testAssert(laggedReticle.cx > snoutPos.x + 100, 'Reticle projects outward along whale facing angle towards cursor distance');

            // Whale rotates to face mouse directly
            reticleWhale.angle = Math.PI / 2; // Facing due South towards mouse
            const alignedReticle = reticleWhale.harpoon.getReticleState(camera);
            testAssert(Math.abs(alignedReticle.cx - mouse.x) < 2.0 && Math.abs(alignedReticle.cy - mouse.y) < 2.0, 'Reticle meets cursor directly when whale faces cursor');

            // 14C. Firing Animation: 0.4s Outward Expansion (20% faster) & 1.5s 2Hz Flash
            reticleWhale.harpoon.fire();
            testAssert(reticleWhale.harpoon.reticleExpandTimer === 0.40, 'Firing initiates 0.40s reticle expansion timer (20% faster)');
            testAssert(reticleWhale.harpoon.reticleFlashTimer === 1.5, 'Firing initiates 1.5s reticle flash timer');

            // Test 2Hz Flash & Expansion: First half of cycle (0.125s) is dark phase
            reticleWhale.harpoon.update(0.125, []);
            const flashDarkReticle = reticleWhale.harpoon.getReticleState(camera);
            testAssert(flashDarkReticle.fillColorHex === 0x334155, 'Reticle displays darker hue during 2Hz flash dark phase');

            // Mid-expansion peak (0.20s total, advance 0.075s from 0.125s)
            reticleWhale.harpoon.update(0.075, []);
            const expandingReticle = reticleWhale.harpoon.getReticleState(camera);
            testAssert(expandingReticle.currentGap > 12.0, 'Reticle expands outward during first 0.20s (gap: ' + Math.round(expandingReticle.currentGap) + 'px)');

            // Flash white phase (at 0.25s, advance 0.05s)
            reticleWhale.harpoon.update(0.05, []);
            const flashWhiteReticle = reticleWhale.harpoon.getReticleState(camera);
            testAssert(flashWhiteReticle.fillColorHex === 0xffffff, 'Reticle displays white hue during 2Hz flash light phase');

            // End of expansion (~0.4s total, advance 0.15s from 0.25s)
            reticleWhale.harpoon.update(0.15, []);
            const postExpandReticle = reticleWhale.harpoon.getReticleState(camera);
            testAssert(Math.abs(postExpandReticle.currentGap - 6.0) < 0.1, 'Reticle returns smoothly to baseline gap after 0.4s (20% faster)');

            // 14D. Harpoon Outside Shaft: Remains Darker Hue
            // Advance past remaining 1.10s of flash timer (harpoon still outside shaft in FLYING/UNANCHORED state)
            reticleWhale.harpoon.update(1.15, []);
            testAssert(reticleWhale.harpoon.reticleFlashTimer === 0, 'Flash timer elapsed after 1.5s');
            testAssert(reticleWhale.harpoon.isDocked === false, 'Harpoon is outside whale shaft');
            const awayReticle = reticleWhale.harpoon.getReticleState(camera);
            testAssert(awayReticle.fillColorHex === 0x94a3b8, 'Reticle remains darker hue while harpoon is outside shaft');

            // 14E. Docking: Returns to Baseline White
            reticleWhale.harpoon.retract();
            reticleWhale.harpoon.dock();
            testAssert(reticleWhale.harpoon.isDocked === true, 'Harpoon is docked back into shaft');
            const dockedAgainReticle = reticleWhale.harpoon.getReticleState(camera);
            testAssert(dockedAgainReticle.fillColorHex === 0xffffff, 'Reticle returns to white when harpoon docks back in shaft');
            testAssert(dockedAgainReticle.fillColorCss === '#ffffff', 'Reticle CSS color returns to white');

            // 14F. Suppression Guards
            harpoonReticleEnabled = false;
            testAssert(reticleWhale.harpoon.getReticleState(camera) === null, 'harpoonReticleEnabled = false suppresses reticle');
            harpoonReticleEnabled = true;

            reticleWhale.isDead = true;
            testAssert(reticleWhale.harpoon.getReticleState(camera) === null, 'Dead whale suppresses reticle');
            reticleWhale.isDead = false;

            reticleWhale.isHarpoonWhale = false;
            testAssert(reticleWhale.harpoon.getReticleState(camera) === null, 'Non-harpoon whale suppresses reticle');
            reticleWhale.isHarpoonWhale = true;

            // 14G. WebGL & Canvas 2D 3-Line Structure Verification
            let reticleRectsDrawn = 0;
            const mockPixiReticleG = {
                lineStyle: () => {},
                beginFill: () => {},
                endFill: () => {},
                drawRect: () => { reticleRectsDrawn++; }
            };
            projectileManager.renderPixiReticle(mockPixiReticleG, camera, 1920, 1080);
            testAssert(reticleRectsDrawn === 3, 'Pixi WebGL renders strictly 3 reticle lines (Top, Left, Right)');

            // 14H. Raycast Surface Clamping (Obstacles, Whales, Fauna)
            // Reset player aiming East from (500, 500)
            reticleWhale.angle = 0;
            reticleWhale.x = 500;
            reticleWhale.y = 500;
            mouse.x = 900;
            mouse.y = 500; // Far East

            // 1. Obstacle Clamping: Circular boulder at (700, 500), radius 50
            const reticleTestBoulder = { type: 'boulder_solid', x: 700, y: 500, radius: 50 };
            obstacles.length = 0;
            obstacles.push(reticleTestBoulder);
            const boulderClamped = reticleWhale.harpoon.getReticleState(camera);
            testAssert(boulderClamped !== null, 'Reticle state computed with obstacle in path');
            // Boulder surface facing whale is at x = 700 - 50 = 650
            testAssert(Math.abs(boulderClamped.cx - 650) < 1.0, 'Reticle clamps to front surface of circular obstacle (cx: ' + Math.round(boulderClamped.cx) + ' vs 650)');
            testAssert(boulderClamped.cx < mouse.x, 'Reticle does not penetrate or go past obstacle');

            // If mouse is placed closer than the obstacle (e.g. at 600, 500), reticle follows mouse and does not snap to obstacle
            mouse.x = 600;
            const nearMouseReticle = reticleWhale.harpoon.getReticleState(camera);
            testAssert(Math.abs(nearMouseReticle.cx - 600) < 1.0, 'Reticle follows mouse cursor when cursor is closer than obstacle');

            // 2. OBB Obstacle Clamping: Ship mast at (700, 500), width 40, height 120, angle 0
            mouse.x = 900;
            obstacles.length = 0;
            const reticleTestMast = { type: 'ship_mast', x: 700, y: 500, width: 40, height: 120, angle: 0 };
            obstacles.push(reticleTestMast);
            const mastClamped = reticleWhale.harpoon.getReticleState(camera);
            // Mast near surface is at x = 700 - 20 = 680
            testAssert(Math.abs(mastClamped.cx - 680) < 1.0, 'Reticle clamps to near surface of OBB obstacle (cx: ' + Math.round(mastClamped.cx) + ' vs 680)');

            // Clear obstacles
            obstacles.length = 0;

            // 3. Living Enemy Whale Clamping
            const reticleEnemyWhale = new Narwhal(false, 700, 500, "EnemyBot", 'DEFAULT', false, 1);
            reticleEnemyWhale.buildInitialSpine();
            reticleEnemyWhale.isPlayer = false;
            reticleEnemyWhale.isDead = false;
            reticleEnemyWhale.team = 0;
            entities.length = 0;
            entities.push(reticleWhale);
            entities.push(reticleEnemyWhale);

            const whaleClamped = reticleWhale.harpoon.getReticleState(camera);
            testAssert(whaleClamped !== null, 'Reticle state computed with enemy whale in path');
            testAssert(whaleClamped.cx < 700, 'Reticle clamps to front boundary of living enemy whale');
            testAssert(whaleClamped.cx < mouse.x, 'Reticle does not pass beyond living enemy whale');

            // Dead Whale: Harpoon does not hit corpses/severed segments, so reticle passes through dead whale!
            reticleEnemyWhale.isDead = true;
            const corpseReticle = reticleWhale.harpoon.getReticleState(camera);
            testAssert(Math.abs(corpseReticle.cx - mouse.x) < 2.0, 'Reticle does NOT clamp to corpses/dead whales (reaches cursor at ' + mouse.x + ')');

            entities.length = 0;
            entities.push(reticleWhale);

            // 4. Fauna Clamping: Fish & Crabs
            envFish.length = 0;
            const reticleTestFish = { x: 650, y: 500, radius: 10, isDead: false };
            envFish.push(reticleTestFish);
            const fishClamped = reticleWhale.harpoon.getReticleState(camera);
            testAssert(fishClamped !== null, 'Reticle state computed with fauna in path');
            testAssert(fishClamped.cx <= 650 - 10 + 2, 'Reticle clamps to front boundary of fauna fish');
            testAssert(fishClamped.cx < mouse.x, 'Reticle does not pass beyond fish');

            // Dead Fish: passes through
            reticleTestFish.isDead = true;
            const deadFishReticle = reticleWhale.harpoon.getReticleState(camera);
            testAssert(Math.abs(deadFishReticle.cx - mouse.x) < 2.0, 'Reticle does NOT clamp to dead fauna');
            envFish.length = 0;

            // 14I. Max Range Clamping: Reticle only goes as far as max range (3.5 whales ~567px) from player
            reticleWhale.angle = 0; // East
            reticleWhale.x = 500;
            reticleWhale.y = 500;
            const snoutWorld = reticleWhale.harpoon.getSnoutPosition();
            const whaleMaxRange = reticleWhale.harpoon.maxRange; // 567px

            // Cursor way beyond max range (e.g. 1500px, dist ~974px)
            mouse.x = 1500;
            mouse.y = 500;
            const maxRangeReticle = reticleWhale.harpoon.getReticleState(camera);
            testAssert(maxRangeReticle !== null, 'Reticle state computed when cursor beyond max range');
            testAssert(Math.abs(maxRangeReticle.cx - (snoutWorld.x + whaleMaxRange)) < 1.0, 'Reticle stops at max range (' + Math.round(snoutWorld.x + whaleMaxRange) + ') when cursor is past max range');
            testAssert(maxRangeReticle.cx < mouse.x, 'Reticle does not follow mouse past max range');

            // Move cursor even further (e.g. 3000px) - reticle stays at maxRange
            mouse.x = 3000;
            const fartherReticle = reticleWhale.harpoon.getReticleState(camera);
            testAssert(Math.abs(fartherReticle.cx - (snoutWorld.x + whaleMaxRange)) < 1.0, 'Reticle stays clamped at max range regardless of how far cursor moves');

            // Cursor within max range (e.g. 800px, dist ~274px < 567px) - follows mouse
            mouse.x = 800;
            const withinRangeReticle = reticleWhale.harpoon.getReticleState(camera);
            testAssert(Math.abs(withinRangeReticle.cx - mouse.x) < 1.0, 'Reticle follows mouse cursor normally when within max range');

            // TEST 15: Harpoon Gated Retraction, Rope-Follow Reel-in & Dynamic Unanchored Physics
            console.log('\\n[Test 15: Harpoon Gated Retraction, Rope-Follow Reel-in & Dynamic Unanchored Physics]');

            // 15A. Gated Retraction: Cannot Retract in Flight Before Max Range or Obstacle Anchor
            const gateWhale = new Narwhal(true, 1000, 1000, "GateShooter", 'DEFAULT', false, 1);
            gateWhale.makeHarpoonRobo();
            gateWhale.angle = 0;
            gateWhale.harpoon.fire();
            testAssert(gateWhale.harpoon.state === 'FLYING', 'Harpoon is in FLYING state after launch');
            testAssert(gateWhale.harpoon.canRetract() === false, 'Harpoon CANNOT be retracted while FLYING before reaching max range or anchoring');

            // Calling retract() while in flight must be ignored
            const earlyRetractRes = gateWhale.harpoon.retract();
            testAssert(earlyRetractRes === false, 'Early retract() call returns false');
            testAssert(gateWhale.harpoon.state === 'FLYING', 'Harpoon remains in FLYING state after early retract attempt');

            // 15B. Going Through a Whale Does NOT Count as Anchoring (Retract Remains Blocked)
            const pierceVictim = new Narwhal(false, 1150, 1000, "PierceVictim", 'DEFAULT', false, 1);
            pierceVictim.invulnTimer = 0;
            pierceVictim.protectionTimer = 0;
            for (let i = 0; i < pierceVictim.nodes.length; i++) {
                pierceVictim.nodes[i].x = 1150 - i * 11;
                pierceVictim.nodes[i].y = 1000;
                pierceVictim.nodes[i].radius = 12;
            }
            gateWhale.harpoon.x = 1090;
            gateWhale.harpoon.y = 1000;
            gateWhale.harpoon.tipX = 1090;
            gateWhale.harpoon.tipY = 1030;
            gateWhale.harpoon.rootX = 1090;
            gateWhale.harpoon.rootY = 970;
            gateWhale.harpoon.vx = 1000;
            gateWhale.harpoon.vy = 0;
            gateWhale.harpoon._piercedWhales.length = 0;

            projectileManager.checkHarpoonCollisions(gateWhale.harpoon, [pierceVictim], 1, []);
            testAssert(gateWhale.harpoon.state === 'FLYING', 'Harpoon goes straight through whale and stays in FLYING state');
            testAssert(gateWhale.harpoon._piercedWhales.includes(pierceVictim), 'Harpoon recorded pierced whale');
            testAssert(gateWhale.harpoon.canRetract() === false, 'Harpoon piercing through whale does NOT count as anchoring: retract remains blocked');
            const midFlightRetractRes = gateWhale.harpoon.retract();
            testAssert(midFlightRetractRes === false, 'Retract after piercing whale is blocked');
            testAssert(gateWhale.harpoon.state === 'FLYING', 'Harpoon remains FLYING towards max distance');

            // 15C. Reaching Max Distance Enables Retraction
            gateWhale.harpoon.x = 1000 + gateWhale.harpoon.maxRange + 10;
            gateWhale.harpoon.update(0.016, []);
            testAssert(gateWhale.harpoon.state === 'UNANCHORED', 'Harpoon reaching max range enters UNANCHORED state');
            testAssert(gateWhale.harpoon.isUnanchored === true, 'isUnanchored flag is set');
            testAssert(gateWhale.harpoon.canRetract() === true, 'Harpoon reaching max range enables canRetract()');

            // 15D. Anchoring to an Obstacle Enables Retraction
            gateWhale.harpoon.dock();
            gateWhale.harpoon.fire();
            const gatedTestRock = {
                x: 1200,
                y: 1000,
                radius: 40,
                resolveCircleCollision(cx, cy, cr) {
                    const d = Math.hypot(cx - 1200, cy - 1000);
                    const r = 40 + cr;
                    if (d < r) return { nx: (cx - 1200) / (d || 1), ny: (cy - 1000) / (d || 1), overlap: r - d };
                    return null;
                }
            };
            gateWhale.harpoon.x = 1170;
            gateWhale.harpoon.y = 1000;
            gateWhale.harpoon.tipX = 1170;
            gateWhale.harpoon.tipY = 1000;
            projectileManager.checkHarpoonCollisions(gateWhale.harpoon, [], 0, [gatedTestRock]);
            testAssert(gateWhale.harpoon.state === 'ANCHORED', 'Harpoon enters ANCHORED state upon striking obstacle');
            testAssert(gateWhale.harpoon.isLodgedInObstacle === true, 'Harpoon lodges into obstacle');
            testAssert(gateWhale.harpoon.isAnchored === true, 'Harpoon is anchored to obstacle');
            testAssert(gateWhale.harpoon.canRetract() === true, 'Anchored harpoon enables canRetract()');

            // Anchored harpoon stays strictly pinned across consecutive simulation frames
            const anchoredX = gateWhale.harpoon.x;
            const anchoredY = gateWhale.harpoon.y;
            const anchoredAngle = gateWhale.harpoon.angle;
            for (let f = 0; f < 5; f++) {
                gateWhale.harpoon.update(0.016, [gatedTestRock]);
                testAssert(gateWhale.harpoon.state === 'ANCHORED', 'State remains ANCHORED across frames');
                testAssert(gateWhale.harpoon.x === anchoredX && gateWhale.harpoon.y === anchoredY, 'Harpoon position remains firmly pinned in obstacle');
                testAssert(gateWhale.harpoon.angle === anchoredAngle, 'Harpoon angle remains firmly pinned in obstacle');
            }

            // 15E. Rope-Follow Retraction: The Rope Retracts Into Shaft, Harpoon Follows the Rope
            // Setup curved rope nodes simulating rope draped in an arc
            const gatedTether = gateWhale.harpoon.tether;
            const gatedSnoutPos = gateWhale.harpoon.getSnoutPosition();
            let initialLen = 0;
            for (let i = 0; i < gatedTether.nodeCount; i++) {
                const u = i / (gatedTether.nodeCount - 1);
                // S-curve in water
                gatedTether.nodes[i].x = gatedSnoutPos.x + u * 300;
                gatedTether.nodes[i].y = gatedSnoutPos.y + Math.sin(u * Math.PI) * 80;
                if (i > 0) {
                    initialLen += Math.hypot(gatedTether.nodes[i].x - gatedTether.nodes[i - 1].x, gatedTether.nodes[i].y - gatedTether.nodes[i - 1].y);
                }
            }
            gatedTether.deployedLength = initialLen;
            gateWhale.harpoon.rootX = gatedTether.nodes[gatedTether.nodeCount - 1].x;
            gateWhale.harpoon.rootY = gatedTether.nodes[gatedTether.nodeCount - 1].y;
            gateWhale.harpoon.x = gateWhale.harpoon.rootX;
            gateWhale.harpoon.y = gateWhale.harpoon.rootY;

            // Initiate retraction
            const retractSuccess = gateWhale.harpoon.retract();
            testAssert(retractSuccess === true, 'Retract successfully initiated from anchored obstacle');
            testAssert(gateWhale.harpoon.state === 'RETRACTING', 'State is RETRACTING');

            // Update 1 retraction step: rope shrinks into shaft, harpoon follows along the curved rope
            const preLen = gatedTether.deployedLength;
            const preTailX = gateWhale.harpoon.rootX;
            const preTailY = gateWhale.harpoon.rootY;
            gateWhale.harpoon.update(0.033, []);

            testAssert(gatedTether.deployedLength < preLen, 'Rope itself retracts into shaft, decreasing deployed length');
            testAssert(gateWhale.harpoon.rootX !== preTailX || gateWhale.harpoon.rootY !== preTailY, 'Harpoon moves along rope polyline');
            // Check that harpoon stays on the rope tail node
            testAssert(Math.abs(gateWhale.harpoon.rootX - gatedTether.nodes[gatedTether.nodeCount - 1].x) < 0.001, 'Harpoon root stays fastened to the end of the shrinking rope');

            // Advance retraction until docked
            for (let step = 0; step < 50 && !gateWhale.harpoon.isDocked; step++) {
                gateWhale.harpoon.update(0.033, []);
            }
            testAssert(gateWhale.harpoon.isDocked === true, 'Harpoon following the rope safely docks into shaft');

            // 15F. Unanchored Harpoon Dynamic Physics & Dragging with Sharp End Facing Away from Rope
            const dynWhale = new Narwhal(true, 1000, 1000, "DynShooter", 'DEFAULT', false, 1);
            dynWhale.makeHarpoonRobo();
            dynWhale.angle = 0;
            dynWhale.harpoon.fire();
            // Force into UNANCHORED state
            dynWhale.harpoon.state = 'UNANCHORED';
            dynWhale.harpoon.isUnanchored = true;
            dynWhale.harpoon.isAnchored = false;
            // Position unanchored harpoon at a distance along rope
            dynWhale.harpoon.x = 1200;
            dynWhale.harpoon.y = 1000;
            dynWhale.harpoon.angle = 0;
            dynWhale.harpoon.rootX = 1180;
            dynWhale.harpoon.rootY = 1000;
            dynWhale.harpoon.tipX = 1231;
            dynWhale.harpoon.tipY = 1000;
            const dynSnout = dynWhale.harpoon.getSnoutPosition();
            dynWhale.harpoon.tether.reset(dynSnout.x, dynSnout.y, dynWhale.harpoon.rootX, dynWhale.harpoon.rootY);
            // Harpoon is dragged to the left towards the whale (vx = -200, vy = 0)
            dynWhale.harpoon.vx = -200;
            dynWhale.harpoon.vy = 0;
            dynWhale.harpoon.angle = Math.PI; // initially pointing towards left/rope

            // Water drag damping: velocity should decrease exponentially
            dynWhale.harpoon.update(0.05, []);
            testAssert(dynWhale.harpoon.vx > -200 && dynWhale.harpoon.vx < 0, 'Unanchored harpoon experiences dynamic water drag on vx');

            // Weather-vaning over drag steps: sharp end turns to face AWAY from the rope / pull motion vector!
            for (let f = 0; f < 10; f++) {
                dynWhale.harpoon.vx = -150; // Continuously dragged towards left
                dynWhale.harpoon.update(0.033, []);
            }
            // With angle turning away from left (towards 0), sharp tip trails behind facing away from rope
            testAssert(Math.cos(dynWhale.harpoon.angle) > 0.5, 'Sharp end faces away from rope when dragged');
            testAssert(dynWhale.harpoon.tipX > dynWhale.harpoon.x, 'Tip is oriented behind root facing away from pull');
            testAssert(dynWhale.harpoon.rootX < dynWhale.harpoon.x, 'Root is oriented towards rope leading the drag');

            // 15G. Unanchored Harpoon Obstacle Collision & Rate-Capped FX
            const unanchoredRock = {
                x: 1050,
                y: 1000,
                radius: 35,
                resolveCircleCollision(cx, cy, cr) {
                    const d = Math.hypot(cx - 1050, cy - 1000);
                    const r = 35 + cr;
                    if (d < r) {
                        const nx = (cx - 1050) / (d || 1);
                        const ny = (cy - 1000) / (d || 1);
                        return { nx, ny, overlap: r - d };
                    }
                    return null;
                }
            };

            // Place unanchored harpoon colliding with rock
            dynWhale.harpoon.x = 1070;
            dynWhale.harpoon.y = 1000;
            dynWhale.harpoon.tipX = 1070;
            dynWhale.harpoon.tipY = 1000;
            dynWhale.harpoon.vx = -120; // Swimming into rock
            dynWhale.harpoon.vy = 0;
            dynWhale.harpoon.collisionFxTimer = 0.0;

            projectileManager.checkHarpoonCollisions(dynWhale.harpoon, [], 0, [unanchoredRock]);
            testAssert(dynWhale.harpoon.isLodgedInObstacle === false, 'Unanchored harpoon does NOT lodge or stick into obstacle');
            testAssert(dynWhale.harpoon.isAnchored === false, 'Unanchored harpoon does NOT anchor to obstacle');
            testAssert(dynWhale.harpoon.vx > 0, 'Unanchored harpoon deflects/bounces dynamically off obstacle');
            testAssert(dynWhale.harpoon.collisionFxTimer > 0.25, 'Collision FX timer initiates rate cap cooldown (~0.33s)');

            // Next frame immediate collision: physics deflects, but FX is capped (no redundant FX spam)
            const currentFxTimer = dynWhale.harpoon.collisionFxTimer;
            dynWhale.harpoon.vx = -50;
            projectileManager.checkHarpoonCollisions(dynWhale.harpoon, [], 0, [unanchoredRock]);
            testAssert(dynWhale.harpoon.collisionFxTimer <= currentFxTimer, 'Subsequent collision within cooldown does NOT re-trigger FX spam');
            testAssert(dynWhale.harpoon.isLodgedInObstacle === false, 'Harpoon remains unlodged dynamic entity');

            // ================================================================
            // TEST 16: Dynamic Whale Box Sizing (No Square Clipping) & Harpoon Headshots
            // ================================================================
            console.log('\\n[Test 16: Dynamic Whale Box Sizing (No Square Clipping) & Harpoon Headshots]');

            // 16A. Dynamic Whale Texture Box Sizing: Prevents tail & tusk clipping on bigger whales
            const PixiEntityManagerClass = typeof PixiEntityManager !== 'undefined' ? PixiEntityManager : sandbox.PixiEntityManager;
            testAssert(typeof PixiEntityManagerClass.calculateWhaleBoxSize === 'function', 'PixiEntityManager provides calculateWhaleBoxSize');

            const level1Whale = new Narwhal(true, 500, 500, 'Lv1Whale', 'DEFAULT', false, 1);
            const boxSizeLv1 = PixiEntityManagerClass.calculateWhaleBoxSize(level1Whale);
            testAssert(boxSizeLv1 >= 540, 'Level 1 whale box size (' + boxSizeLv1 + 'px) provides at least 270px half-box margin');

            const level20Whale = new Narwhal(true, 500, 500, 'Lv20Whale', 'DEFAULT', false, 20);
            level20Whale.level = 20;
            level20Whale.maxTargetSegments = 28;
            level20Whale.buildInitialSpine();
            level20Whale.tuskLength = 95;
            level20Whale.baseWidth = 42;
            const boxSizeLv20 = PixiEntityManagerClass.calculateWhaleBoxSize(level20Whale);
            testAssert(boxSizeLv20 >= 800, 'Level 20 whale box size (' + boxSizeLv20 + 'px) scales dynamically to prevent square clipping');

            // Verify total spine distance from head to tail tip is strictly less than boxHalf
            const spineLengthLv20 = level20Whale.nodes.length * (level20Whale.segmentDist || 11) + (level20Whale.baseWidth * 2.5);
            testAssert(spineLengthLv20 < (boxSizeLv20 / 2), 'Full spine length (' + spineLengthLv20.toFixed(1) + 'px) is safely contained inside boxHalf (' + (boxSizeLv20 / 2) + 'px) without edge clipping');

            // 16B. Mothership box size guarantee
            const mothershipWhale = new Narwhal(false, 1000, 1000, 'Mothership', 'DEFAULT', false, 1);
            mothershipWhale.isMothership = true;
            mothershipWhale.maxTargetSegments = 35;
            mothershipWhale.buildInitialSpine();
            const boxSizeMothership = PixiEntityManagerClass.calculateWhaleBoxSize(mothershipWhale);
            testAssert(boxSizeMothership >= 1280, 'Mothership box size (' + boxSizeMothership + 'px) provides ample margin for massive boss spine');

            // 16C. PixiRagdollManager dynamic box sizing
            const PixiRagdollManagerClass = typeof PixiRagdollManager !== 'undefined' ? PixiRagdollManager : sandbox.PixiRagdollManager;
            testAssert(typeof PixiRagdollManagerClass.calculateRagdollBoxSize === 'function', 'PixiRagdollManager provides calculateRagdollBoxSize');
            const ragdollPiece = new SeveredPart(level20Whale.nodes.slice(0), '#38bdf8', { x: 0, y: 0 }, 0, true, true, 95, 42);
            const ragdollBoxSize = PixiRagdollManagerClass.calculateRagdollBoxSize(ragdollPiece);
            testAssert(ragdollBoxSize >= 800, 'Large whale ragdoll box size (' + ragdollBoxSize + 'px) prevents severed piece clipping');

            // 16D. Harpoon Headshot Mechanics
            const headshotShooter = new Narwhal(true, 1000, 1000, 'HarpoonSniper', 'DEFAULT', false, 1);
            headshotShooter.isHarpoon = true;
            headshotShooter.harpoon = new HarpoonProjectile(headshotShooter);

            const headshotVictim = new Narwhal(false, 1400, 1000, 'HeadshotVictim', 'DEFAULT', false, 2);
            headshotVictim.invulnTimer = 0;
            headshotVictim.protectionTimer = 0;
            const victimTotalNodes = headshotVictim.nodes.length;

            // Position harpoon striking headshotVictim cranial node 0 (at 1400, 1000)
            // Set shooter position so strike is in the outer 70% of max range
            headshotShooter.x = 900;
            headshotShooter.y = 1000;
            headshotShooter.harpoon.x = 1390;
            headshotShooter.harpoon.y = 1000;
            headshotShooter.harpoon.tipX = 1400;
            headshotShooter.harpoon.tipY = 1000;
            headshotShooter.harpoon.rootX = 1360;
            headshotShooter.harpoon.rootY = 1000;
            headshotShooter.harpoon.state = 'FLYING';
            headshotShooter.harpoon._piercedWhales = [];

            ragdollPieces = [];
            let headshotEventEmitted = false;
            let eventPayload = null;
            GameEvents.on('whale:killed', (data) => {
                if (data.victim === headshotVictim) {
                    headshotEventEmitted = true;
                    eventPayload = data;
                }
            });

            projectileManager.checkHarpoonCollisions(headshotShooter.harpoon, [headshotVictim], 1, []);

            testAssert(headshotVictim.isDead === true, 'Harpoon strike to head kills victim instantly');
            testAssert(headshotShooter.kills === 1, 'Shooter awarded kill on harpoon headshot');
            testAssert(headshotEventEmitted === true, 'GameEvents emits whale:killed on harpoon headshot');
            testAssert(eventPayload && eventPayload.isHeadshot === true, 'whale:killed event payload specifies isHeadshot: true');

            // Verify single intact corpse ragdoll (not severed into halves)
            const victimRagdolls = ragdollPieces.filter(p => p.ownerWhale === headshotVictim);
            testAssert(victimRagdolls.length === 1, 'Headshot spawns exactly 1 intact corpse piece (not severed into halves)');
            const intactHeadshotCorpse = victimRagdolls[0];
            testAssert(intactHeadshotCorpse.isHeadshot === true, 'Intact corpse marked with isHeadshot: true');
            testAssert(intactHeadshotCorpse.hasHead === true, 'Intact corpse retains head');
            testAssert(intactHeadshotCorpse.hasTail === true, 'Intact corpse retains natural tail fluke');
            testAssert(intactHeadshotCorpse.hasFins === true, 'Intact corpse retains pectoral flippers');
            testAssert(intactHeadshotCorpse.nodes.length === victimTotalNodes, 'Intact corpse retains all ' + victimTotalNodes + ' spine nodes');

            // Verify harpoon anchors to intact corpse head (node 0) in outer 70% range
            testAssert(headshotShooter.harpoon.state === 'ATTACHED', 'Harpoon in outer 70% anchors to intact corpse on headshot');
            testAssert(headshotShooter.harpoon.attachedSegIndex === 0, 'Harpoon attaches to head node (segIndex 0) of the intact corpse');

            // Bugfix verification: Harpoon attached to SeveredPart / corpse ragdoll reels in without getter crash
            testAssert(typeof Object.getOwnPropertyDescriptor(Object.getPrototypeOf(intactHeadshotCorpse), 'x').set === 'function', 'SeveredPart prototype provides setter for x');
            testAssert(typeof Object.getOwnPropertyDescriptor(Object.getPrototypeOf(intactHeadshotCorpse), 'y').set === 'function', 'SeveredPart prototype provides setter for y');
            let harpoonUpdateThrew = false;
            try {
                // Test mid-reel physics pull (dist > shaftDockDist)
                const prevCorpseX = intactHeadshotCorpse.nodes[0].x;
                headshotShooter.harpoon.update(0.016, []);
                testAssert(headshotShooter.harpoon.isReeling === true, 'Harpoon is actively reeling corpse towards shaft');
                testAssert(intactHeadshotCorpse.nodes[0].x < prevCorpseX, 'Corpse is pulled towards shooter during reeling');

                // Test clamped dock holding (dist <= shaftDockDist)
                const snoutPos = headshotShooter.harpoon.getSnoutPosition();
                intactHeadshotCorpse.x = snoutPos.x + 20;
                intactHeadshotCorpse.y = snoutPos.y;
                headshotShooter.harpoon.update(0.016, []);
                testAssert(headshotShooter.harpoon.isAtShaft === true, 'Harpoon successfully reaches shaft dock holding state without crashing');
            } catch (err) {
                harpoonUpdateThrew = true;
                console.error('Harpoon attached update threw:', err);
            }
            testAssert(harpoonUpdateThrew === false, 'Harpoon attached to SeveredPart updates and reels in with zero crashes');

            // 16E. Piercing Harpoon Headshot within First 30% Range
            const pierceShooter = new Narwhal(true, 1320, 1000, 'CloseHarpooner', 'DEFAULT', false, 1);
            pierceShooter.isHarpoon = true;
            pierceShooter.harpoon = new HarpoonProjectile(pierceShooter);

            const closeVictim = new Narwhal(false, 1400, 1000, 'CloseVictim', 'DEFAULT', false, 2);
            closeVictim.invulnTimer = 0;
            closeVictim.protectionTimer = 0;

            // Hit within first 30% distance (distance from snout < 0.3 * maxRange)
            pierceShooter.harpoon.x = 1390;
            pierceShooter.harpoon.y = 1000;
            pierceShooter.harpoon.tipX = 1400;
            pierceShooter.harpoon.tipY = 1000;
            pierceShooter.harpoon.rootX = 1360;
            pierceShooter.harpoon.rootY = 1000;
            pierceShooter.harpoon.vx = 800;
            pierceShooter.harpoon.vy = 0;
            pierceShooter.harpoon.state = 'FLYING';
            pierceShooter.harpoon._piercedWhales = [];

            projectileManager.checkHarpoonCollisions(pierceShooter.harpoon, [closeVictim], 1, []);
            testAssert(closeVictim.isDead === true, 'Close-range harpoon strike to head inflicts fatal headshot');
            testAssert(pierceShooter.harpoon.state === 'FLYING', 'Close-range (first 30%) harpoon pierces through head and stays FLYING');
            testAssert(Math.abs(pierceShooter.harpoon.vx - 560) < 0.01, 'Harpoon suffers 30% momentum penalty (800 -> 560) when piercing through head');
            testAssert(pierceShooter.harpoon._piercedWhales.includes(closeVictim), 'Pierced victim recorded in _piercedWhales');
    })()`, sandbox);
}

module.exports = registerTests;
if (require.main === module) runUnitFixesModules([registerTests], 'tests/unit/harpoon_fx_and_physics.test.js');
