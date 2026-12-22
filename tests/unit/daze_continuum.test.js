/**
 * tests/unit/daze_continuum.test.js
 * Verifies the unified Daze Continuum System (0-100): clamping, hold timer, decay,
 * mobility/turn-speed penalties, FX/face threshold (>=50), AI lock hysteresis (>80 / <80),
 * player audio & screen blur scaling, and tusk combat FX intensity mapping [10, 80].
 */
const { runUnitFixesModules } = require('../helpers/vm_harness');

function runTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;

    console.log('\n[Test DAZE1: Continuum State, Clamping, Hold Timer & Decay]');
    vm.runInContext(`
    (() => {
        const w = new Narwhal(false, 400, 400, 'DazeTest', 'DEFAULT', false, 1);
        testAssert(w.dazeValue === 0 && w.dazeHoldTimer === 0 && w.isDazedFaceActive === false && w.isAiDazeLocked === false,
            'Narwhal initializes with clean daze continuum defaults (0, 0, false, false)');
        testAssert(w.getDazeEffectStrength() === 0.0, 'getDazeEffectStrength() returns 0.0 at dazeValue = 0');

        // Exact hold timer reference table (1.0s base + 0.15s per 10 points over 10, capped at 80, -15% above 50)
        const cases = [
            { val: 10, hold: 1.0 },
            { val: 20, hold: 1.15 },
            { val: 50, hold: 1.6 },
            { val: 60, hold: 1.75 * 0.85 },
            { val: 80, hold: 2.05 * 0.85 },
            { val: 90, hold: 2.05 * 0.85 },
            { val: 100, hold: 2.05 * 0.85 }
        ];
        for (const c of cases) {
            w.clearDaze();
            w.addDaze(c.val);
            testAssert(Math.abs(w.dazeValue - c.val) < 0.001, 'addDaze(' + c.val + ') sets dazeValue to ' + c.val);
            testAssert(Math.abs(w.dazeHoldTimer - c.hold) < 0.001, 'Hold timer at dazeValue=' + c.val + ' is ' + c.hold + 's');
        }

        // Clamping strictly to [0, 100]
        w.clearDaze();
        w.addDaze(250);
        testAssert(w.dazeValue === 100 && Math.abs(w.dazeHoldTimer - 2.05 * 0.85) < 0.001 && w.getDazeEffectStrength() === 1.0,
            'dazeValue clamps at 100 while hold timer caps at 80 with -15% above 50 (1.7425s)');

        // Hold prevents decay; after hold expires, decay is 10 points per 0.7s
        w.clearDaze();
        w.addDaze(50); // hold = 1.6s
        w.updateDaze(0.8);
        testAssert(w.dazeValue === 50 && Math.abs(w.dazeHoldTimer - 0.8) < 0.001, 'dazeValue does not drop while hold timer > 0');
        w.updateDaze(0.8); // hold expires exactly to 0
        testAssert(w.dazeValue === 50 && w.dazeHoldTimer === 0, 'dazeValue holds until hold timer hits 0');
        w.updateDaze(0.7); // decays 10 points per 0.7s
        testAssert(Math.abs(w.dazeValue - 40) < 0.001, 'dazeValue decays at 10 points per 0.7s after hold expires');
        w.updateDaze(7.0);
        testAssert(w.dazeValue === 0 && w.getDazeEffectStrength() === 0.0, 'dazeValue clamps cleanly to 0 after full decay');

        // Fresh smaller hit must not shorten an existing longer hold timer
        w.clearDaze();
        w.addDaze(80); // hold 2.05 * 0.85 = 1.7425s
        w.updateDaze(0.5); // hold 1.2425s
        w.addDaze(0);
        testAssert(Math.abs(w.dazeHoldTimer - (2.05 * 0.85 - 0.5)) < 0.001, 'addDaze(0) does not shorten existing hold timer');
    })();
    `, sandbox);

    console.log('\n[Test DAZE2: Continuous Mobility, Turn Speed, Audio & Blur Scaling]');
    vm.runInContext(`
    (() => {
        const expected = [
            { val: 0, mult: 1.00, regen: 1.00, str: 0.00 },
            { val: 50, mult: 0.75, regen: 0.65, str: 0.50 },
            { val: 80, mult: 0.60, regen: 0.44, str: 0.80 },
            { val: 100, mult: 0.50, regen: 0.30, str: 1.00 }
        ];
        const savedPlayer = player;
        const savedSfx = (typeof sfx !== 'undefined') ? sfx : undefined;
        let lastAudioFactor = -1;
        sfx = Object.assign({}, savedSfx || {}, {
            dazeFactor: 0,
            updateAmbientMotion: () => {},
            updateSwimming: () => {},
            updateDazeSFX: function(f) { this.dazeFactor = f; lastAudioFactor = f; },
            stopDazeSFX: function() { this.dazeFactor = 0; lastAudioFactor = 0; }
        });

        for (const e of expected) {
            const p = new Narwhal(true, 600, 600, 'PlayerDaze', 'DEFAULT', false, 1);
            const ai = new Narwhal(false, 800, 600, 'AiDaze', 'DEFAULT', false, 2);
            p.addDaze(e.val);
            ai.addDaze(e.val);
            testAssert(Math.abs(p.getDazedMovementMultiplier() - e.mult) < 0.001 && Math.abs(p.getDazedTurnMultiplier() - e.mult) < 0.001,
                'Player move & turn multiplier at dazeValue=' + e.val + ' is ' + e.mult);
            testAssert(Math.abs(p.getDazedDashRegenMultiplier() - e.regen) < 0.001 && Math.abs(ai.getDazedDashRegenMultiplier() - e.regen) < 0.001,
                'Energy bar regen multiplier at dazeValue=' + e.val + ' is ' + e.regen + ' (-0.7%/pt)');
            testAssert(Math.abs(ai.getDazedMovementMultiplier() - e.mult) < 0.001 && Math.abs(ai.getDazedTurnMultiplier() - e.mult) < 0.001,
                'AI move & turn multiplier at dazeValue=' + e.val + ' is ' + e.mult);
            testAssert(Math.abs(p.getDazeEffectStrength() - e.str) < 0.001,
                'getDazeEffectStrength() at dazeValue=' + e.val + ' is ' + e.str);
            testAssert(Math.abs(MovementSystem.getDazePenaltyMultiplier(e.val) - e.mult) < 0.001,
                'MovementSystem.getDazePenaltyMultiplier(' + e.val + ') is ' + e.mult);

            p.update(0.016);
            testAssert(Math.abs(lastAudioFactor - e.str) < 0.005,
                'Player daze audio scales smoothly to ' + e.str + ' at dazeValue=' + e.val);
        }

        // Player retains control even at dazeValue = 100 (scaled to 50% speed/turn, not AI-locked)
        const pMax = new Narwhal(true, 600, 600, 'PMax', 'DEFAULT', false, 1);
        const pRef = new Narwhal(true, 600, 600, 'PRef', 'DEFAULT', false, 1);
        const savedInp = (typeof InputManager !== 'undefined' && InputManager && InputManager.state)
            ? { mx: InputManager.state.moveX, my: InputManager.state.moveY, mm: InputManager.state.moveMag, am: InputManager.state.aimMag }
            : null;
        if (savedInp) {
            InputManager.state.moveX = 1; InputManager.state.moveY = 0; InputManager.state.moveMag = 1; InputManager.state.aimMag = 0;
        }
        pMax.angle = 0; pRef.angle = 0;
        pMax.vx = 0; pMax.vy = 0; pRef.vx = 0; pRef.vy = 0;
        pMax.addDaze(100);
        camera.x = 0; camera.y = 0;
        mouse.x = 1200; mouse.y = 600;
        pRef.update(0.08);
        pMax.update(0.08);
        if (savedInp) {
            InputManager.state.moveX = savedInp.mx; InputManager.state.moveY = savedInp.my;
            InputManager.state.moveMag = savedInp.mm; InputManager.state.aimMag = savedInp.am;
        }
        testAssert(pMax.vx > 0 && Math.abs(pMax.vx - pRef.vx * 0.5) < 1.5,
            'Player swim speed at dazeValue=100 is 50% of normal speed (ref=' + pRef.vx.toFixed(1) + ', max=' + pMax.vx.toFixed(1) + ')');

        // Death clears daze continuum and silences audio
        pMax.die();
        testAssert(pMax.dazeValue === 0 && pMax.dazeHoldTimer === 0 && !pMax.isDazedFaceActive && !pMax.isAiDazeLocked && pMax.getDazeEffectStrength() === 0 && sfx.dazeFactor === 0,
            'Death clears all daze continuum state and silences daze SFX');

        player = savedPlayer;
        sfx = savedSfx;
    })();
    `, sandbox);

    console.log('\n[Test DAZE3: Face/FX Threshold (>=50) & AI Control Lock Hysteresis (>80 / <80)]');
    vm.runInContext(`
    (() => {
        const bot = new Narwhal(false, 500, 500, 'AiLock', 'DEFAULT', false, 2);
        bot.addDaze(49.5);
        testAssert(bot.isDazedFaceActive === false, 'Dazed face/FX inactive at dazeValue = 49.5');
        bot.addDaze(0.5); // 50.0
        testAssert(bot.isDazedFaceActive === true, 'Dazed face/FX active at dazeValue = 50.0');
        bot.dazeHoldTimer = 0;
        bot.updateDaze(0.1); // 49.0
        testAssert(bot.isDazedFaceActive === false, 'Dazed face/FX clears when dazeValue drops below 50');

        // Stacking small hits (<40 each) above 80 does NOT lock AI control anymore
        bot.clearDaze();
        bot.addDaze(25);
        bot.addDaze(25);
        bot.addDaze(25);
        bot.addDaze(20); // total 95, max single hit 25 < 40
        testAssert(bot.dazeValue === 95 && bot.isAiDazeLocked === false && bot.aiToneLossTimer === 0,
            'AI does NOT lose control when dazeValue > 80 from hits under 40 daze');

        // Single hit under 40 does not trigger tone loss
        bot.clearDaze();
        bot.addDaze(39.5);
        testAssert(bot.isAiDazeLocked === false && bot.aiToneLossTimer === 0,
            'Single hit < 40 daze does not trigger AI tone loss');

        // Any hit dealing >= 40 daze triggers tone loss (0.4..0.8s)
        bot.clearDaze();
        bot.addDaze(40);
        testAssert(bot.isAiDazeLocked === true && bot.aiToneLossTimer >= 0.4 - 1e-6 && bot.aiToneLossTimer <= 0.8 + 1e-6,
            'Single hit >= 40 daze triggers AI tone loss between 0.4s and 0.8s');

        // Tone-lost AI stops steering, dashing, and inputting forward movement thrust
        bot.clearDaze();
        bot.addDaze(50);
        bot.chargeMeter = 3.0;
        bot.angle = 0;
        bot.targetAngle = Math.PI * 0.5;
        bot.vx = 0;
        bot.vy = 0;
        bot.dash();
        testAssert(!bot.isDashing && bot.chargeMeter === 3.0, 'Tone-lost AI whale cannot dash');
        bot.angularVelocity = 0;
        bot.update(0.1);
        testAssert(Math.abs(bot.angle) < 0.001 && Math.abs(bot.vx) < 0.001 && Math.abs(bot.vy) < 0.001,
            'Tone-lost AI whale stops steering and inputting all movement thrust');

        // Control resumes once aiToneLossTimer expires, even if dazeValue is still > 80
        bot.clearDaze();
        bot.addDaze(95);
        testAssert(bot.isAiDazeLocked === true && Math.abs(bot.dazeHoldTimer - 2.05 * 0.85) < 0.001,
            '95-daze hit locks AI temporarily while capping hold timer at 80 with -15% (1.7425s)');
        bot.updateDaze(0.85);
        testAssert(bot.dazeValue > 80 && bot.isAiDazeLocked === false && bot.aiToneLossTimer === 0,
            'AI resumes control once 0.4..0.8s tone loss expires even while dazeValue > 80');
    })();
    `, sandbox);

    const detailsSrc = fs.readFileSync(path.resolve(rootDir, 'js/pixi/pixi_whale_details.js'), 'utf8');
    const entMgrSrc = fs.readFileSync(path.resolve(rootDir, 'js/pixi/pixi_entity_manager.js'), 'utf8');
    const overlaySrc = fs.readFileSync(path.resolve(rootDir, 'js/pixi/pixi_overlay_manager.js'), 'utf8');
    testAssert(detailsSrc.includes("ent.isDazedFaceActive || (ent.dazeValue || 0) >= 50"),
        'PixiWhaleDetails gates DAZED face expression on dazeValue >= 50');
    testAssert(entMgrSrc.includes("ent.isDazedFaceActive || (ent.dazeValue || 0) >= 50"),
        'PixiEntityManager gates dazed star FX on dazeValue >= 50');
    testAssert(overlaySrc.includes("(Number(player.dazeValue) || 0) / 100.0"),
        'PixiOverlayManager reads continuous player dazeValue / 100 for screen blur');

    console.log('\n[Test DAZE4: Tusk Clash FX Intensity Linearly Maps to [10, 80] Daze]');
    vm.runInContext(`
    (() => {
        const savedObs = obstacles;
        const savedEntities = entities;
        const savedThresh = sliceSpeedThresholdSetting;
        const savedBase = globalBaseSpeed;
        obstacles = [];
        sliceSpeedThresholdSetting = 220;
        globalBaseSpeed = 1.0;

        // Pure helper check via selectTuskCombatFXType (with global 20% hit daze reduction: x0.80)
        const fxMin = selectTuskCombatFXType(1, 0, -1, 0, 1, 1, 220, 220); // powerScale 0.42 -> t=0 -> 8
        const fxMax = selectTuskCombatFXType(1, 0, -1, 0, 1, 1, 220 * 2.6, 220); // powerScale 1.0 -> t=1 -> 64
        testAssert(Math.abs(fxMin.powerScale - 0.42) < 0.001 && Math.abs(fxMin.dazeGain - 8) < 0.001,
            'Minimum tusk FX threshold maps to dazeGain = 8 (10 * 0.80)');
        testAssert(Math.abs(fxMax.powerScale - 1.0) < 0.001 && Math.abs(fxMax.dazeGain - 64) < 0.001,
            'Maximum tusk FX threshold maps to dazeGain = 64 (80 * 0.80)');

        // Live resolveTuskCombatCollisions: min FX hit adds 8 daze to single loser
        const aMin = new Narwhal(false, 465, 465, 'AMin', 'DEFAULT', false, 1);
        const bMin = new Narwhal(false, 535, 465, 'BMin', 'DEFAULT', false, 2);
        aMin.angle = Math.PI / 4; bMin.angle = 3 * Math.PI / 4;
        aMin.vx = 220; aMin.vy = 0; bMin.vx = 0; bMin.vy = 0;
        aMin.isDashing = false; bMin.isDashing = false;
        aMin.tuskClashFxCooldown = 0; bMin.tuskClashFxCooldown = 0;
        aMin.buildInitialSpine(); bMin.buildInitialSpine();
        entities = [aMin, bMin];
        resolveTuskCombatCollisions(entities, 2);
        testAssert(aMin.dazeValue === 0 && Math.abs(bMin.dazeValue - 8) < 0.001,
            'Min-threshold tusk clash adds exactly 8 daze strictly to loser');

        // Live resolveTuskCombatCollisions: max FX hit adds 64 daze to single loser
        const aMax = new Narwhal(false, 465, 465, 'AMax', 'DEFAULT', false, 1);
        const bMax = new Narwhal(false, 535, 465, 'BMax', 'DEFAULT', false, 2);
        aMax.angle = Math.PI / 4; bMax.angle = 3 * Math.PI / 4;
        aMax.vx = 600; aMax.vy = 0; bMax.vx = 0; bMax.vy = 0; // > 2.6 * 220 (572) -> max FX
        aMax.isDashing = false; bMax.isDashing = false;
        aMax.tuskClashFxCooldown = 0; bMax.tuskClashFxCooldown = 0;
        aMax.buildInitialSpine(); bMax.buildInitialSpine();
        entities = [aMax, bMax];
        resolveTuskCombatCollisions(entities, 2);
        testAssert(aMax.dazeValue === 0 && Math.abs(bMax.dazeValue - 64) < 0.001,
            'Max-threshold tusk clash adds exactly 64 daze strictly to loser');

        // addDazeHit applies global 20% reduction
        const wHit = new Narwhal(false, 400, 400, 'WHit', 'DEFAULT', false, 1);
        wHit.addDazeHit(50);
        testAssert(Math.abs(wHit.dazeValue - 40) < 0.001, 'addDazeHit(50) applies global -20% reduction -> 40');

        obstacles = savedObs;
        entities = savedEntities;
        sliceSpeedThresholdSetting = savedThresh;
        globalBaseSpeed = savedBase;
    })();
    `, sandbox);

    console.log('\n[Test DAZE5: Daze Eye Squint (30%), Close (80%), Slow Reopen & Blink Under 80%]');
    vm.runInContext(`
    (() => {
        const ew = new Narwhal(false, 400, 400, 'EyeDaze', 'DEFAULT', false, 1);
        ew.clearDaze();
        ew.dazeValue = 20;
        ew.updateDaze(0.2);
        testAssert(ew.dazeEyeClosure === 0, 'Whale eyes stay fully open below 30% daze (daze=20 -> 0)');

        ew.dazeValue = 30;
        ew.dazeHoldTimer = 1.0;
        ew.updateDaze(0.2);
        testAssert(ew.dazeEyeClosure === 0, 'Daze squint begins right at 30% threshold');

        ew.dazeValue = 55;
        ew.dazeHoldTimer = 1.0;
        for (let i = 0; i < 15; i++) ew.updateDaze(0.05);
        testAssert(Math.abs(ew.dazeEyeClosure - 0.5) < 0.02, 'Whale squints proportionally at 55% daze (closure ~0.50)');

        ew.addDaze(30); // >= 80
        testAssert(ew.dazeEyeClosure === 1.0, 'Whale eyes close immediately once daze hits >= 80%');

        // Fall below 80%: eyes reopen slowly (0.45 / sec), NOT snapping wide open
        ew.dazeValue = 10;
        ew.dazeHoldTimer = 1.0;
        ew.updateDaze(0.5);
        testAssert(ew.dazeEyeClosure > 0.70 && ew.dazeEyeClosure < 0.82,
            'Eyes reopen slowly after falling below 80% daze (closure after 0.5s=' + ew.dazeEyeClosure.toFixed(2) + ')');

        for (let i = 0; i < 40; i++) ew.updateDaze(0.05);
        testAssert(ew.dazeEyeClosure === 0, 'Eyes eventually reopen fully once daze drops below 30%');

        // Blinking still advances and activates while under 80% daze (even while squinting at 50%)
        ew.dazeValue = 50;
        ew.dazeHoldTimer = 2.0;
        ew.blinkTimer = 0.02;
        ew.isBlinking = false;
        ew.update(0.05);
        testAssert(ew.isBlinking === true, 'Whale can still blink while dazed under 80%');

        // Ragdoll inherits pre-death dazed eyes even after victim.die() calls clearDaze()
        const dzVic = new Narwhal(false, 500, 500, 'DazedVictim', 'DEFAULT', false, 2);
        dzVic.addDaze(65);
        for (let i = 0; i < 20; i++) dzVic.updateDaze(0.05);
        const preDeathClosure = dzVic.dazeEyeClosure;
        dzVic.die();
        const dzHeadVar = cloneVisualVariantForPart(dzVic, true);
        const dzHeadPart = new SeveredPart(dzVic.nodes.slice(0, 4), dzVic.color, { x: 0, y: 0 }, 0, true, false, 42, 28, false, false, '', 10.9, false, null, dzHeadVar, true);
        testAssert(dzHeadPart.hasDazedEyes === true && Math.abs(dzHeadPart.dazeValueAtDeath - 65) < 0.01 && Math.abs(dzHeadPart.dazeEyeClosure - preDeathClosure) < 0.01,
            'Severed head ragdoll inherits dazed eyes and squint closure even after victim.die()');

        const dzClosedVic = new Narwhal(false, 600, 500, 'ClosedVictim', 'DEFAULT', false, 2);
        dzClosedVic.addDaze(85);
        dzClosedVic.die();
        const dzClosedPart = new SeveredPart(dzClosedVic.nodes.slice(0, 4), dzClosedVic.color, { x: 0, y: 0 }, 0, true, false, 42, 28, false, false, '', 10.9, false, null, cloneVisualVariantForPart(dzClosedVic, true), true);
        testAssert(dzClosedPart.hasDazedEyes === true && dzClosedPart.dazeEyeClosure === 1.0 && dzClosedPart.dazeValueAtDeath >= 80,
            'Whale killed at >=80% daze spawns ragdoll with fully closed eyes');

        const normalVic = new Narwhal(false, 700, 500, 'NormalVictim', 'DEFAULT', false, 2);
        normalVic.clearDaze();
        normalVic.die();
        const normalPart = new SeveredPart(normalVic.nodes.slice(0, 4), normalVic.color, { x: 0, y: 0 }, 0, true, false, 42, 28, false, false, '', 10.9, false, null, cloneVisualVariantForPart(normalVic, true), true);
        testAssert(normalPart.hasDazedEyes === false && normalPart.dazeEyeClosure === 0,
            'Undazed whale ragdoll keeps normal dead eyes (hasDazedEyes=false)');

        const dzTailVar = cloneVisualVariantForPart(dzVic, false);
        const dzTailPart = new SeveredPart(dzVic.nodes.slice(4), dzVic.color, { x: 0, y: 0 }, 0, false, true, 42, 28, false, false, '', 10.9, false, null, dzTailVar, false);
        testAssert(dzTailPart.hasDazedEyes === false && dzTailPart.dazeValueAtDeath === 0,
            'Headless severed tail ragdoll does not inherit dazed eyes');
    })();
    `, sandbox);

    // Verify pixi_whale_details.js gates blink & daze eye closure cleanly
    const whaleDetailsSrc = fs.readFileSync(path.join(rootDir, 'js/pixi/pixi_whale_details.js'), 'utf8');
    testAssert(whaleDetailsSrc.includes('isDazeEyesClosed') &&
        whaleDetailsSrc.includes('canDazeBlink') &&
        whaleDetailsSrc.includes('dazeValForEye < 80') &&
        whaleDetailsSrc.includes('useDazeSquint') &&
        whaleDetailsSrc.includes('ent.hasDazedEyes'),
        'pixi_whale_details.js renders progressive daze squint, >=80% closure, slow reopen, <80% blinking, and inherited ragdoll dazed eyes');
}

module.exports = runTests;
if (require.main === module) runUnitFixesModules([runTests], 'tests/unit/daze_continuum.test.js');
