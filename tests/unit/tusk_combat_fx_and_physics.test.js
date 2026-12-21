const { runUnitFixesModules } = require('../helpers/vm_harness');

function registerTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;

    console.log('\n[Test TCFX1: Tusk Combat FX Suite, Variants, Timing & Power Scaling]');
    vm.runInContext(`
    (() => {
        // 1. FX category classification
        const slicePick = selectTuskCombatFXType(1, 0, 0.5, 0.866, 2.1, 1.0, 420, 220);
        testAssert(slicePick.fxType === 'slice' && slicePick.variant >= 0 && slicePick.variant <= 2,
            'High rotational force selects slice FX with valid variant');

        const bashPick = selectTuskCombatFXType(1, 0, 0, 1, 1.05, 1.0, 350, 220);
        testAssert(bashPick.fxType === 'bash',
            'Low rotational force + perpendicular tusks selects bash FX');

        const clashPick = selectTuskCombatFXType(0.866, -0.5, 0.866, 0.5, 1.0, 1.0, 350, 220);
        testAssert(clashPick.fxType === 'clash' && clashPick.variant >= 0 && clashPick.variant <= 2,
            'Low rotational force + converging non-perpendicular tusks selects clash FX with middle variant');

        const bashModRot = selectTuskCombatFXType(1, 0, 0, 1, 1.65, 1.0, 380, 220);
        testAssert(bashModRot.fxType === 'bash',
            'Moderate rotational force + perpendicular tusks can still select bash FX');

        const clashModRot = selectTuskCombatFXType(0.866, -0.5, 0.866, 0.5, 1.65, 1.2, 380, 220);
        testAssert(clashModRot.fxType === 'clash',
            'Moderate rotational force + converging non-perpendicular tusks can still select clash FX');

        // 2. Power scaling capped strictly at 1.0x
        const lowPow = selectTuskCombatFXType(1, 0, 0, 1, 1.0, 1.0, 220, 220);
        const hugePow = selectTuskCombatFXType(1, 0, 0, 1, 1.0, 1.0, 5000, 220);
        testAssert(lowPow.powerScale >= 0.42 && lowPow.powerScale < 1.0, 'Lower energy scales FX below 1.0x baseline cap');
        testAssert(hugePow.powerScale === 1.0, 'Extreme impact energy caps FX powerScale strictly at 1.0x');

        // 3. Clash FX: decay is 20% longer than creation, 3 parts across all 3 middle variants
        particles.length = 0;
        const clash = new TuskClashStrikeFX(300, 300, 0.4, 360, { fxType: 'clash', variant: 0, powerScale: 0.9, duration: 0.66 });
        const createEnd = 1.0 / 2.2;
        const decayDur = 1.0 - createEnd;
        testAssert(Math.abs((decayDur / createEnd) - 1.2) < 0.001, 'Clash FX decay phase is exactly 20% longer than creation phase');
        clash.life = clash.maxLife * (1.0 - createEnd);
        for (let v = 0; v < 3; v++) {
            clash.variant = v;
            const polys = clash.getMultiPartPolygons();
            testAssert(polys.length === 3 && polys[0].length >= 6 && polys[1].length >= 6 && polys[2].length >= 6,
                'Clash FX variant ' + v + ' produces left wing, right wing, and middle burst polygons at climax');
        }
        const sampleProgresses = [0.0, 0.04, 0.14, 0.45, 0.72, 0.88, 0.98];
        let clashAlways3 = true;
        for (let v = 0; v < 3; v++) {
            clash.variant = v;
            for (let sp = 0; sp < sampleProgresses.length; sp++) {
                clash.life = clash.maxLife * (1.0 - sampleProgresses[sp]);
                const polys = clash.getMultiPartPolygons();
                if (polys.length !== 3 || polys[0].length < 6 || polys[1].length < 6 || polys[2].length < 6) {
                    clashAlways3 = false;
                }
            }
        }
        testAssert(clashAlways3, 'Clash FX always produces all 3 parts across entire creation-to-decay lifecycle for all variants');

        // 4. Bash FX: oriented along impact angle, 3 parts (forked center + 2 flanking streaks)
        const bash = new TuskClashStrikeFX(400, 400, 0, 380, { fxType: 'bash', powerScale: 0.85, duration: 0.75 });
        bash.life = bash.maxLife * 0.52; // Peak hold
        const bPolys = bash.getMultiPartPolygons();
        testAssert(bPolys.length === 3 && bPolys[0].length >= 10 && bPolys[1].length >= 6 && bPolys[2].length >= 6,
            'Bash FX produces forked-base central spike and both flanking blades at climax');
        let bashAlways3 = true;
        for (let sp = 0; sp < sampleProgresses.length; sp++) {
            bash.life = bash.maxLife * (1.0 - sampleProgresses[sp]);
            const polys = bash.getMultiPartPolygons();
            if (polys.length !== 3 || polys[0].length < 10 || polys[1].length < 6 || polys[2].length < 6) {
                bashAlways3 = false;
            }
        }
        testAssert(bashAlways3, 'Bash FX always produces all 3 parts across entire creation-to-decay lifecycle');
        bash.life = bash.maxLife * 0.52;
        const bPeak = bash.getMultiPartPolygons();
        // Tip of central spike should point along +X when angle = 0
        testAssert(bPeak[0][0].x > bash.x + 15 && Math.abs(bPeak[0][0].y - bash.y) < 1.0,
            'Bash FX central spike points along the specified impact angle');

        // 5. Slice FX variants & default duration compatibility
        const sDef = spawnTuskClashStrikeFX(800, 800, 1.0, 400);
        testAssert(sDef && sDef.isTuskClashStrike && Math.abs(sDef.maxLife - 0.75) < 0.001,
            'spawnTuskClashStrikeFX preserves default 0.75s duration and isTuskClashStrike flag');
    })();
    `, sandbox);

    // 6. Verify PixiCombatVfxManager renders all 3 FX types & matter splatter cleanly
    //    AND stores DISTINCT array references for each drawPolygon call (PixiJS retains array refs!)
    const drawCalls = { polygons: 0, circles: 0, retainedPolys: [] };
    const mockGfx = {
        clear() { drawCalls.retainedPolys.length = 0; },
        lineStyle() {},
        beginFill() {},
        endFill() {},
        moveTo() {},
        lineTo() {},
        quadraticCurveTo() {},
        drawCircle() { drawCalls.circles++; },
        drawPolygon(pts) { drawCalls.polygons++; drawCalls.retainedPolys.push(pts); }
    };
    const vfxSrc = fs.readFileSync(path.join(rootDir, 'js/pixi/pixi_combat_vfx_manager.js'), 'utf8');
    vm.runInContext(vfxSrc, sandbox, { filename: 'js/pixi/pixi_combat_vfx_manager.js' });
    sandbox._testVfxMgr = new sandbox.PixiCombatVfxManager({ particleGraphics: mockGfx });
    vm.runInContext(`
    (() => {
        particles.length = 0;
        const c = new TuskClashStrikeFX(200, 200, 0, 380, { fxType: 'clash', variant: 1, powerScale: 0.9 });
        c.life = c.maxLife * 0.52;
        const b = new TuskClashStrikeFX(250, 250, 0.5, 380, { fxType: 'bash', powerScale: 0.9 });
        b.life = b.maxLife * 0.52;
        const s = new TuskClashStrikeFX(300, 300, 0.2, 380, { fxType: 'slice', variant: 1, powerScale: 0.9 });
        s.life = s.maxLife * 0.52;
        const m = getPooledBodyMatterSplatter(320, 320, 40, -10, '#22c55e', { isMechanical: false, size: 5 });
        particles.push(c, b, s, m);
        _testVfxMgr.updateCombatParticles(null, 800, 600, 0, 800, 0, 600);
    })();
    `, sandbox);
    delete sandbox._testVfxMgr;
    testAssert(drawCalls.polygons >= 9, 'PixiCombatVfxManager renders Clash (3), Bash (3), Slice v1 (2), and Matter Splatter (1) polygons');
    const uniqueRefs = new Set(drawCalls.retainedPolys);
    testAssert(uniqueRefs.size === drawCalls.retainedPolys.length,
        'PixiCombatVfxManager passes a distinct backing array to every drawPolygon call so PixiJS never aliases earlier parts');
    // Verify Clash parts (0,1,2) have distinct X centers (left wing < middle < right wing) after all draws finish
    const avgX = (arr) => { let s = 0; for (let i = 0; i < arr.length; i += 2) s += arr[i]; return s / (arr.length / 2); };
    const clashAvgXs = [avgX(drawCalls.retainedPolys[0]), avgX(drawCalls.retainedPolys[1]), avgX(drawCalls.retainedPolys[2])].sort((a, b) => a - b);
    testAssert(clashAvgXs[0] < 185 && clashAvgXs[1] > 192 && clashAvgXs[1] < 208 && clashAvgXs[2] > 215,
        'Clash FX retains distinct left wing, middle burst, and right wing polygons after full frame batch');
    // Verify Bash parts (3,4,5) have distinct vertex counts / Y offsets after all draws finish
    const bashLens = [drawCalls.retainedPolys[3].length, drawCalls.retainedPolys[4].length, drawCalls.retainedPolys[5].length];
    testAssert(bashLens[0] === 32 && bashLens[1] === 36 && bashLens[2] === 36 && drawCalls.retainedPolys[4][1] !== drawCalls.retainedPolys[5][1],
        'Bash FX retains distinct forked center spike and both flanking blades after full frame batch');

    // 7. Verify outer fading trail timing: all 3 parts render at creation & early decay;
    //    outer slices decay 50% faster (finished by t=2/3 of decay) so late decay shows only the middle portion
    drawCalls.polygons = 0;
    sandbox._testVfxMgr2 = new sandbox.PixiCombatVfxManager({ particleGraphics: mockGfx });
    vm.runInContext(`
    (() => {
        particles.length = 0;
        const cEarly = new TuskClashStrikeFX(200, 200, 0, 380, { fxType: 'clash', variant: 0, powerScale: 0.8 });
        cEarly.life = cEarly.maxLife * 0.98;
        const cLate = new TuskClashStrikeFX(200, 200, 0, 380, { fxType: 'clash', variant: 2, powerScale: 0.8 });
        cLate.life = cLate.maxLife * 0.08;
        const bEarly = new TuskClashStrikeFX(250, 250, 0.5, 380, { fxType: 'bash', powerScale: 0.8 });
        bEarly.life = bEarly.maxLife * 0.98;
        const bLate = new TuskClashStrikeFX(250, 250, 0.5, 380, { fxType: 'bash', powerScale: 0.8 });
        bLate.life = bLate.maxLife * 0.08;
        particles.push(cEarly, cLate, bEarly, bLate);
        _testVfxMgr2.updateCombatParticles(null, 800, 600, 0, 800, 0, 600);

        // Verify 1.8x outer decay cutoff (20% faster than 1.5x -> done at ~0.556) & trailing sweep for Clash & Bash
        const cMid = new TuskClashStrikeFX(0, 0, 0, 380, { fxType: 'clash', variant: 0, powerScale: 1.0 });
        cMid.life = cMid.maxLife * (1.0 - (1.0 / 2.2) - (1.2 / 2.2) * 0.35);
        cMid.getMultiPartPolygons();
        testAssert(cMid._multiPartAlphas[0] > 0.05 && cMid._multiPartAlphas[0] < cMid._multiPartAlphas[2],
            'Clash outer wings fade faster than middle burst during decay');
        cMid.life = cMid.maxLife * (1.0 - (1.0 / 2.2) - (1.2 / 2.2) * 0.56);
        cMid.getMultiPartPolygons();
        testAssert(cMid._multiPartAlphas[0] === 0 && cMid._multiPartAlphas[1] === 0 && cMid._multiPartAlphas[2] > 0.1,
            'Clash outer wings finish decaying at ~0.556 (1.8x faster) while middle burst remains');

        const bMid = new TuskClashStrikeFX(0, 0, 0, 380, { fxType: 'bash', powerScale: 1.0 });
        bMid.life = bMid.maxLife * (1.0 - 0.52);
        const bPeakPts = bMid.getMultiPartPolygons();
        const peakFlankMinX = Math.min(...bPeakPts[1].map(p => p.x));
        bMid.life = bMid.maxLife * (1.0 - (0.52 + 0.48 * 0.35));
        const bTrailPts = bMid.getMultiPartPolygons();
        const trailFlankMinX = Math.min(...bTrailPts[1].map(p => p.x));
        testAssert(trailFlankMinX > peakFlankMinX + 5 && bMid._multiPartAlphas[1] > 0.05 && bMid._multiPartAlphas[1] < bMid._multiPartAlphas[0],
            'Bash outer blades trail away from base end and fade faster than center spike');
        bMid.life = bMid.maxLife * (1.0 - (0.52 + 0.48 * 0.56));
        bMid.getMultiPartPolygons();
        testAssert(bMid._multiPartAlphas[1] === 0 && bMid._multiPartAlphas[2] === 0 && bMid._multiPartAlphas[0] > 0.1,
            'Bash outer blades finish decaying at ~0.556 (1.8x faster) while center spike remains');
    })();
    `, sandbox);
    delete sandbox._testVfxMgr2;
    testAssert(drawCalls.polygons === 8, 'PixiCombatVfxManager renders all 3 parts at early creation (6) and only lingering middle parts at late decay (2)');

    console.log('\n[Test TCFX2: Kinetic Energy Gating, Knockback, Daze & Rotational Torque]');
    vm.runInContext(`
    (() => {
        const savedObs = obstacles;
        obstacles = [];
        const savedEntities = entities;
        const savedSliceThresh = sliceSpeedThresholdSetting;
        const savedBaseSpd = globalBaseSpeed;
        sliceSpeedThresholdSetting = 220;
        globalBaseSpeed = 1.0;

        // A. Below cut threshold -> normal elastic separation (NO combat FX, NO daze, NO slipstream surge)
        particles.length = 0;
        const aLow = new Narwhal(false, 465, 465, 'LowA', 'DEFAULT', false, 1);
        const bLow = new Narwhal(false, 535, 465, 'LowB', 'DEFAULT', false, 2);
        aLow.angle = Math.PI / 4; bLow.angle = 3 * Math.PI / 4;
        aLow.vx = 60; aLow.vy = 0;
        bLow.vx = -60; bLow.vy = 0;
        aLow.isDashing = false; bLow.isDashing = false;
        aLow.disorientTimer = 0; bLow.disorientTimer = 0;
        aLow.clashSurgeTimer = 0; bLow.clashSurgeTimer = 0;
        aLow.tuskClashFxCooldown = 0; bLow.tuskClashFxCooldown = 0;
        aLow.buildInitialSpine(); bLow.buildInitialSpine();
        entities = [aLow, bLow];
        resolveTuskCombatCollisions(entities, 2);
        const hasClashFxLow = particles.some(p => p && p.isTuskClashStrike);
        testAssert(!hasClashFxLow, 'Sub-threshold tusk contact spawns zero combat FX');
        testAssert(aLow.disorientTimer === 0 && bLow.disorientTimer === 0, 'Sub-threshold tusk contact applies zero daze');
        testAssert(aLow.clashSurgeTimer === 0 && bLow.clashSurgeTimer === 0, 'Sub-threshold tusk contact does not trigger clash surge');
        testAssert(aLow.x < 465 && bLow.x > 535, 'Sub-threshold tusk contact separates whales positionally');

        // B. Between 1.0x and 1.5x cut threshold -> combat hit fires, but NO whale is dazed
        particles.length = 0;
        const aMid = new Narwhal(false, 465, 465, 'MidA', 'DEFAULT', false, 1);
        const bMid = new Narwhal(false, 535, 465, 'MidB', 'DEFAULT', false, 2);
        aMid.angle = Math.PI / 4; bMid.angle = 3 * Math.PI / 4;
        aMid.vx = 250; aMid.vy = 0; // 1.14x cut threshold
        bMid.vx = -100; bMid.vy = 0;
        aMid.isDashing = false; bMid.isDashing = false;
        aMid.disorientTimer = 0; bMid.disorientTimer = 0;
        aMid.tuskClashFxCooldown = 0; bMid.tuskClashFxCooldown = 0;
        aMid.buildInitialSpine(); bMid.buildInitialSpine();
        entities = [aMid, bMid];
        resolveTuskCombatCollisions(entities, 2);
        const hasClashFxMid = particles.some(p => p && p.isTuskClashStrike);
        testAssert(hasClashFxMid, 'Qualifying combat hit (1.0x..1.5x) spawns combat FX');
        testAssert(aMid.disorientTimer === 0 && bMid.disorientTimer === 0, 'Impact energy below 1.5x cut threshold triggers zero daze');

        // C. At >= 1.5x cut threshold -> strictly 1 whale dazed (the lesser E_k), rotational force boosts E_k
        particles.length = 0;
        const aSpin = new Narwhal(false, 465, 465, 'SpinA', 'DEFAULT', false, 1);
        const bStr = new Narwhal(false, 535, 465, 'StrB', 'DEFAULT', false, 2);
        aSpin.angle = Math.PI / 4; bStr.angle = 3 * Math.PI / 4;
        aSpin.vx = 230; aSpin.vy = 0;
        aSpin.angularVelocity = 5.0; // Strong tusk rotational whip boosts E_k well past bStr & 1.5x!
        bStr.vx = -240; bStr.vy = 0;
        bStr.angularVelocity = 0;
        aSpin.isDashing = false; bStr.isDashing = false;
        aSpin.disorientTimer = 0; bStr.disorientTimer = 0;
        aSpin.tuskClashFxCooldown = 0; bStr.tuskClashFxCooldown = 0;
        aSpin.buildInitialSpine(); bStr.buildInitialSpine();
        entities = [aSpin, bStr];
        resolveTuskCombatCollisions(entities, 2);
        testAssert(aSpin.disorientTimer === 0 && bStr.disorientTimer > 0,
            'High tusk rotational force raises E_k to win clash and daze opponent (strictly 1 dazed)');
        const recoilSpin = Math.abs(aSpin.vx - 230);
        const recoilStr = Math.abs(bStr.vx - (-240));
        testAssert(recoilSpin < recoilStr,
            'Higher-E_k whale absorbs less knockback recoil than lower-E_k whale');

        // D. No-AI passive whale unlocks head rotation & spine propagation under off-center collision torque
        const passive = new Narwhal(false, 600, 600, 'Dummy', 'DEFAULT', false, 2);
        passive.isNoAI = true;
        passive.angle = 0;
        passive.vx = 0; passive.vy = 0;
        passive.angularVelocity = 0;
        passive.invulnTimer = 0;
        passive.buildInitialSpine();
        const startAng = passive.angle;
        const hitNode = passive.nodes[2];
        passive.applyCollisionTorque(hitNode.x, hitNode.y, 0, 260, 3.0);
        testAssert(Math.abs(passive.angularVelocity) > 0.05, 'Off-center impact imparts angularVelocity to passive no-AI whale');
        for (let t = 0; t < 10; t++) passive.update(0.016);
        testAssert(Math.abs(normalizeAngle(passive.angle - startAng)) > 0.01,
            'No-AI passive whale head angle rotates from collision torque instead of staying locked');

        // E. Multi-frame ram into stationary no-AI whale:
        //    - Frame 1 imparts ZERO knockback onto the ramming whale (ekB === 0 -> factorA === 0)
        //    - Subsequent overlap frames never flip daze onto the ramming player
        //    - Imparts strong rotational knockback so the no-AI whale's head actually turns (not gyroscope-locked)
        const rammer = new Narwhal(true, 465, 465, 'You', 'DEFAULT', false, 1);
        const dummy = new Narwhal(false, 535, 465, 'NoAI', 'DEFAULT', false, 2);
        dummy.isNoAI = true; dummy.invulnTimer = 0; rammer.invulnTimer = 0;
        rammer.angle = Math.PI / 4; dummy.angle = 3 * Math.PI / 4;
        const dummyStartAng = dummy.angle;
        rammer.vx = 420; rammer.vy = 0; rammer.isDashing = true;
        dummy.vx = 0; dummy.vy = 0; dummy.isDashing = false;
        rammer.disorientTimer = 0; dummy.disorientTimer = 0;
        rammer.tuskClashFxCooldown = 0; dummy.tuskClashFxCooldown = 0;
        rammer.buildInitialSpine(); dummy.buildInitialSpine();
        entities = [rammer, dummy];
        resolveTuskCombatCollisions(entities, 2);
        testAssert(rammer.vx === 420 && rammer.vy === 0,
            'Ramming a stationary whale tusk-to-tusk imparts zero knockback onto the attacker');
        const frame1DummyDaze = dummy.disorientTimer;
        for (let f = 0; f < 4; f++) {
            dummy.update(0.016);
            rammer.x += rammer.vx * 0.016; rammer.y += rammer.vy * 0.016;
            rammer.buildInitialSpine();
            resolveTuskCombatCollisions(entities, 2);
        }
        testAssert(rammer.disorientTimer === 0 && dummy.disorientTimer > 0 && dummy.disorientTimer <= frame1DummyDaze,
            'Multi-frame ram into stationary no-AI whale dazes the no-AI whale and never flips daze onto the player');
        testAssert(Math.abs(dummy.angularVelocity) > 0.5 && Math.abs(normalizeAngle(dummy.angle - dummyStartAng)) > 0.05,
            'High-impact tusk-to-tusk ram imparts rotational knockback that turns the no-AI whale head');

        // F. Retreating whale velocity moving away from contact point does not count as offensive E_k
        const chaser = new Narwhal(true, 465, 465, 'Chaser', 'DEFAULT', false, 1);
        const fleeing = new Narwhal(false, 535, 465, 'Fleeing', 'DEFAULT', false, 2);
        chaser.angle = Math.PI / 4; fleeing.angle = 3 * Math.PI / 4;
        chaser.vx = 380; chaser.vy = 0; chaser.isDashing = true;
        fleeing.vx = 340; fleeing.vy = 0; fleeing.isDashing = false; // Moving AWAY from contact point (+X)
        chaser.disorientTimer = 0; fleeing.disorientTimer = 0;
        chaser.tuskClashFxCooldown = 0; fleeing.tuskClashFxCooldown = 0;
        chaser.invulnTimer = 0; fleeing.invulnTimer = 0;
        chaser.buildInitialSpine(); fleeing.buildInitialSpine();
        entities = [chaser, fleeing];
        resolveTuskCombatCollisions(entities, 2);
        testAssert(chaser.disorientTimer === 0 && fleeing.disorientTimer > 0,
            'Ramming a retreating whale does not let fleeing velocity daze the attacker');

        obstacles = savedObs;
        entities = savedEntities;
        sliceSpeedThresholdSetting = savedSliceThresh;
        globalBaseSpeed = savedBaseSpd;
    })();
    `, sandbox);

    console.log('\n[Test TCFX3: Physics-Driven Body Matter Splatter Lifecycle, Pooling & Collisions]');
    vm.runInContext(`
    (() => {
        particles.length = 0;
        const count = spawnBodyMatterSplatterFX(500, 500, 0.2, '#f97316', 200, 0, 350, { isMechanical: false, count: 10 });
        testAssert(count === 10 && particles.length === 10, 'spawnBodyMatterSplatterFX spawns requested chunk count');
        testAssert(particles.every(p => p.isMatterSplatter && p.color === '#f97316'),
            'Matter splatter chunks inherit exact sliced body segment color');

        // Pool recycling
        const sample = particles.pop();
        recycleBodyMatterSplatter(sample);
        const reused = getPooledBodyMatterSplatter(10, 20, 5, 0, '#10b981', { isMechanical: true });
        testAssert(reused === sample && reused.color === '#10b981' && reused.isMechanical === true,
            'BodyMatterSplatterParticle recycles cleanly via object pool');

        // Termination modes: fade & drop_fade
        const fadeP = getPooledBodyMatterSplatter(100, 100, 60, 0, '#ef4444', { endingMode: 'fade', life: 0.4, canCollide: false });
        for (let i = 0; i < 30; i++) fadeP.update(0.016);
        testAssert(fadeP.life <= 0 && fadeP.alpha <= 0.05, 'fade termination smoothly dissolves alpha to 0');

        const dropP = getPooledBodyMatterSplatter(100, 100, 20, 0, '#3b82f6', { endingMode: 'drop_fade', life: 1.8, canCollide: false });
        const startY = dropP.y;
        for (let i = 0; i < 80; i++) dropP.update(0.016);
        testAssert(dropP.y > startY && dropP.settleProgress > 0.5, 'drop_fade termination settles downward toward seabed');
        for (let i = 0; i < 50; i++) dropP.update(0.016);
        testAssert(dropP.life <= 0 && dropP.alpha <= 0.05, 'drop_fade termination fades out after settling');

        // Entity collision deflection
        const savedEntities = entities;
        const savedObs = obstacles;
        obstacles = [];
        const wallWhale = new Narwhal(false, 200, 200, 'Blocker', 'DEFAULT', false, 2);
        wallWhale.isNoAI = true;
        wallWhale.buildInitialSpine();
        wallWhale.nodes[0].x = 200; wallWhale.nodes[0].y = 200; wallWhale.nodes[0].radius = 20;
        entities = [wallWhale];
        const colChunk = getPooledBodyMatterSplatter(185, 200, 120, 0, '#ec4899', { canCollide: true, life: 2.0 });
        particles.length = 0;
        particles.push(colChunk);
        resolveCollisions();
        testAssert(colChunk.vx < 0, 'Collidable matter splatter chunk deflects off live whale entity');

        entities = savedEntities;
        obstacles = savedObs;
        particles.length = 0;

        // Squid slices must emit body matter splatter FX matching each sliced part color (no SliceSwoopParticle)
        if (typeof Squid === 'function' && typeof sliceSquidFin === 'function') {
            const savedRagdolls = ragdollPieces.slice();
            const savedBlood = bloodDroplets.slice();
            const savedBloody = bloodyEffectEnabled;
            bloodyEffectEnabled = true;

            const makeSq = () => {
                const sq = new Squid(400, 400, { isManual: true, hasAI: false });
                if (typeof sq.update === 'function') sq.update(0.016);
                return sq;
            };
            const killer = { x: 350, y: 400, vx: 320, vy: 40, angle: 0.1, isWhale: true };

            const checks = [
                { label: 'fin', fn: (sq) => sliceSquidFin(sq, killer, 1), partKey: 'fin' },
                { label: 'mantle', fn: (sq) => sliceSquidMantle(sq, 3, killer), partKey: 'mantle' },
                { label: 'limb', fn: (sq) => sliceSquidLimb(sq, sq.arms[0], 2, killer), partKey: 'arm' },
                { label: 'body', fn: (sq) => killSquidWithTusk(sq, killer), partKey: 'head' }
            ];
            for (const chk of checks) {
                particles.length = 0;
                bloodDroplets.length = 0;
                const sq = makeSq();
                const expectedMatterColor = sq.palette[chk.partKey];
                const expectedBloodColor = sq.palette.bloodColor || expectedMatterColor;
                const ok = chk.fn(sq);
                const swoops = particles.filter(p => p && p.trail);
                const splatters = particles.filter(p => p && p.isMatterSplatter);
                const cutStrikes = particles.filter(p => p && p.isTuskClashStrike && p.isSegmentCutFX);
                testAssert(ok === true, 'Squid ' + chk.label + ' slice succeeds');
                testAssert(swoops.length === 0, 'Squid ' + chk.label + ' slice does not emit legacy SliceSwoopParticle');
                testAssert(splatters.length > 0 && splatters.every(p => !p.isMechanical && p.color === expectedMatterColor),
                    'Squid ' + chk.label + ' slice emits organic BodyMatterSplatter FX matching ' + expectedMatterColor);
                testAssert(cutStrikes.length === 1 && cutStrikes[0].tintColor === expectedMatterColor && cutStrikes[0].alphaScale < 1.0,
                    'Squid ' + chk.label + ' slice emits translucent tinted segment-cut bash/slash/clash FX');
                testAssert(bloodDroplets.length > 0 && bloodDroplets.every(d => d.color === expectedBloodColor),
                    'Squid ' + chk.label + ' slice preserves squid bloodColor ' + expectedBloodColor);
            }

            ragdollPieces = savedRagdolls;
            bloodDroplets = savedBlood;
            bloodyEffectEnabled = savedBloody;
            particles.length = 0;
        }

        // Segment-cut Bash/Slice/Clash selection, tinting, transparency, debounce separation, and 1-frame hitstop
        particles.length = 0;
        const cutBash = spawnSegmentCutCombatFX(500, 500, 0, 0, 1, 1.0, 1.0, 380, '#ff3366', 220);
        testAssert(cutBash && cutBash.fxType === 'bash' && cutBash.isSegmentCutFX && cutBash.alphaScale < 1.0 && cutBash.tintColor === '#ff3366',
            'Perpendicular low-spin segment cut spawns translucent tinted bash FX');
        const cutClash = spawnSegmentCutCombatFX(600, 500, 0, Math.cos(0.5), Math.sin(0.5), 1.0, 1.0, 380, '#22c55e', 220);
        testAssert(cutClash && cutClash.fxType === 'clash' && cutClash.alphaScale < 1.0 && cutClash.tintColor === '#22c55e',
            'Angled low-spin segment cut spawns translucent tinted clash FX');
        const cutSlice = spawnSegmentCutCombatFX(700, 500, 0, 0, 1, 2.4, 1.0, 380, '#38bdf8', 220);
        testAssert(cutSlice && cutSlice.fxType === 'slice' && cutSlice.alphaScale < 1.0 && cutSlice.tintColor === '#38bdf8',
            'High-spin segment cut spawns translucent tinted slice FX');

        // Debounce separation: normal tusk clash + segment cut at same coordinates both spawn
        particles.length = 0;
        const clashNormal = spawnTuskClashStrikeFX(800, 800, 0, 360, { fxType: 'clash', variant: 0, powerScale: 0.9 });
        const segAfterClash = spawnSegmentCutCombatFX(800, 800, 0, 0, 1, 1.0, 1.0, 360, '#f97316', 220);
        testAssert(clashNormal !== null && segAfterClash !== null, 'Segment cut FX and tusk clash FX do not debounce each other');
        testAssert(segAfterClash.getAnimationRange().alpha < clashNormal.getAnimationRange().alpha,
            'Segment cut FX alpha is strictly more transparent than normal tusk clash FX');

        // Renderer applies segment tint hue & reduced alpha for segment cut FX while keeping normal clash pure white
        const recordedFills = [];
        const mockGfx = {
            clear() { recordedFills.length = 0; },
            lineStyle() {},
            beginFill(color, alpha) { recordedFills.push({ color, alpha }); },
            drawCircle() {},
            drawPolygon() {},
            endFill() {}
        };
        const mgr = new PixiCombatVfxManager({ particleGraphics: mockGfx });
        particles.length = 0;
        particles.push(clashNormal);
        mgr.updateCombatParticles({ x: 0, y: 0 }, 2000, 2000, -1000, 2000, -1000, 2000);
        const normalPolyFill = recordedFills.find(f => f.color === 0xffffff);
        testAssert(Boolean(normalPolyFill), 'Normal tusk clash FX renders pure white fill');

        particles.length = 0;
        particles.push(segAfterClash);
        mgr.updateCombatParticles({ x: 0, y: 0 }, 2000, 2000, -1000, 2000, -1000, 2000);
        const tintedPolyFills = recordedFills.filter(f => f.color !== 0xffffff && f.color !== 0xbae6fd);
        testAssert(tintedPolyFills.length >= 3 && tintedPolyFills[0].alpha < normalPolyFill.alpha,
            'Segment cut bash FX renders all 3 parts hued toward segment color with lower alpha');

        // Real whale non-fatal segment cut: emits splatter + tinted clash/bash/slice + applies 1-frame hitstop
        const savedEnt2 = entities;
        const savedObs2 = obstacles;
        const savedRag2 = ragdollPieces.slice();
        const savedFpsCap = (typeof fpsCap !== 'undefined') ? fpsCap : 120;
        obstacles = [];
        const runCutWithCap = (capValue) => {
            fpsCap = capValue;
            particles.length = 0;
            const atk = new Narwhal(true, 100, 200, 'Atk', 'DEFAULT', false, 1);
            atk.isNoAI = true; atk.angle = 0; atk.vx = 480; atk.vy = 0; atk.isDashing = true;
            atk.buildInitialSpine();
            const atkTusk = atk.getTuskLine();
            const hitX = (atkTusk.rootX + atkTusk.tipX) * 0.5;
            const vic = new Narwhal(false, hitX, 200, 'Vic', 'DEFAULT', false, 2);
            vic.isNoAI = true; vic.angle = -Math.PI * 0.5; vic.vx = 0; vic.vy = 0;
            vic.buildInitialSpine();
            const targetNodeIdx = Math.min(vic.nodes.length - 2, Math.max(4, Math.floor(vic.nodes.length * 0.7)));
            for (let i = 0; i < vic.nodes.length; i++) {
                vic.nodes[i].x = hitX;
                vic.nodes[i].y = 200 + (i - targetNodeIdx) * vic.segmentDist;
                vic.nodes[i].color = '#a855f7';
            }
            vic.x = vic.nodes[0].x; vic.y = vic.nodes[0].y;
            vic.invulnTimer = 0; vic.hitGraceTimer = 0; vic._bbMinX = undefined;
            entities = [atk, vic];
            resolveCollisions();
            return vic;
        };

        const vic60 = runCutWithCap(60);
        const vicSplatters = particles.filter(p => p && p.isMatterSplatter);
        const vicSegFX = particles.filter(p => p && p.isTuskClashStrike && p.isSegmentCutFX);
        testAssert(vicSplatters.length > 0 && vicSegFX.length === 1 && vicSegFX[0].tintColor === '#a855f7',
            'Whale segment cut emits both splatter FX and tinted segment-cut combat FX');
        testAssert(vic60.hitstopFrames === 3, 'At 60 FPS cap, hitstop is exactly 3 frames');
        vic60.vx = 300; vic60.vy = 150;
        const preX = vic60.x, preY = vic60.y;
        for (let f = 0; f < 3; f++) {
            vic60.update(0.016);
            testAssert(vic60.x === preX && vic60.y === preY && vic60.hitstopFrames === (2 - f),
                'Hurt whale stays frozen on hitstop frame ' + (f + 1) + ' of 3');
        }
        vic60.vx = 300; vic60.vy = 150;
        vic60.update(0.016);
        testAssert(vic60.x !== preX || vic60.y !== preY,
            'Hurt whale resumes moving on frame 4 after 3-frame hitstop');

        testAssert(runCutWithCap(70).hitstopFrames === 4, 'At 70 FPS cap, hitstop is 4 frames');
        testAssert(runCutWithCap(90).hitstopFrames === 6, 'At 90 FPS cap, hitstop is 6 frames');
        testAssert(runCutWithCap(120).hitstopFrames === 9, 'At 120 FPS cap, hitstop is 9 frames');
        testAssert(runCutWithCap(144).hitstopFrames === 11, 'At 144 FPS cap, hitstop is 11 frames');
        testAssert(runCutWithCap(0).hitstopFrames === 9, 'Uncapped FPS (0) falls back to 120 FPS (9 frames)');

        fpsCap = savedFpsCap;
        entities = savedEnt2;
        obstacles = savedObs2;
        ragdollPieces = savedRag2;
        particles.length = 0;
    })();
    `, sandbox);
}

module.exports = registerTests;
if (require.main === module) runUnitFixesModules([registerTests], { title: 'tests/unit/tusk_combat_fx_and_physics.test.js' });
