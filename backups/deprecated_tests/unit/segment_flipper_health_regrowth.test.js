/**
 * tests/unit/segment_flipper_health_regrowth.test.js
 * Verifies Milestone 1: Universal 0-100 HP on every body segment and both pectoral flippers,
 * severed flipper stumps & item grip restrictions, XP healing priority before regrowth,
 * dedicated regrowth animation progression, and PixiJS rendering hooks.
 */
const { runUnitFixesModules } = require('../helpers/vm_harness');

function runTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;

    console.log('\n[Test M1-1: Segment & Flipper 0-100 HP Initialization & Damage Clamping]');
    vm.runInContext(`
    (() => {
        const w = new Narwhal(true, 500, 500, 'HPWhale', 'DEFAULT', false, 1);
        w.buildInitialSpine();
        testAssert(w.nodes.length >= 6, 'Whale builds full initial spine');
        let allSegs100 = true;
        for (let i = 0; i < w.nodes.length; i++) {
            if (w.getSegmentHp(i) !== 100 || w.getSegmentMaxHp(i) !== 100) {
                allSegs100 = false;
                break;
            }
        }
        testAssert(allSegs100, 'Every body segment initializes at 100/100 HP');
        testAssert(w.getFlipperHp('left') === 100 && w.getFlipperHp('right') === 100,
            'Both pectoral flippers initialize at 100/100 HP');
        testAssert(!w.isFlipperSevered('left') && !w.isFlipperSevered('right') && w.hasUsableFlipper(),
            'Both flippers start intact and usable');
        testAssert(!w.hasDamagedParts() && !w.hasLostParts() && !w.isRegrowEligible(),
            'Healthy full whale reports no damaged/lost parts and is not regrow-eligible');

        // Apply partial segment damage and verify clamping
        const r1 = w.applySegmentDamage(3, 35);
        testAssert(r1.prevHp === 100 && r1.hp === 65 && !r1.depleted,
            'Segment damage reduces HP independently (100 -> 65)');
        testAssert(w.getSegmentHp(2) === 100 && w.getSegmentHp(4) === 100,
            'Neighboring segments remain unaffected at 100 HP');
        testAssert(w.hasDamagedParts() && w.isHealing === 1 && w.isInjured(),
            'Damaged segment marks whale as injured / healing');

        const r2 = w.applySegmentDamage(3, 999);
        testAssert(r2.hp === 0 && r2.depleted === true, 'Segment HP clamps strictly at 0');

        // Apply partial flipper damage
        const f1 = w.applyFlipperDamage('left', 40);
        testAssert(f1.prevHp === 100 && f1.hp === 60 && !f1.severed,
            'Flipper damage reduces HP independently (100 -> 60)');
        testAssert(w.getFlipperHp('right') === 100 && !w.isFlipperSevered('left'),
            'Damaged flipper stays intact above 0 HP and does not affect opposite flipper');
    })();
    `, sandbox);

    console.log('\n[Test M1-2: Flipper Severing, Stump State & Item Grip Restrictions]');
    vm.runInContext(`
    (() => {
        const w = new Narwhal(true, 800, 800, 'StumpWhale', 'DEFAULT', false, 1);
        w.angle = 0;
        w.buildInitialSpine();
        w.updateSpine(0.016);

        // Grab a Mini Mine on left flipper, then sever left flipper -> must drop immediately!
        const leftPos = getWhaleFlipperWorldPos(w, 'left');
        const mine1 = spawnMiniMine(leftPos.x, leftPos.y - 6);
        testAssert(mine1.grab(w) === true && w.heldItem === mine1 && w.heldItemFlipper === 'left',
            'Intact left flipper can grab Mini Mine');

        const sevL = w.applyFlipperDamage('left', 120);
        testAssert(sevL.hp === 0 && sevL.severed === true && w.isFlipperSevered('left'),
            'Flipper reaching 0 HP is cleanly severed into stump state');
        testAssert(w.heldItem === null && w.heldItemFlipper === null && mine1.state === 'idle_world',
            'Severing holding flipper immediately drops held item');
        testAssert(w.hasUsableFlipper('left') === false && w.hasUsableFlipper('right') === true,
            'Left stump unusable while right flipper remains usable');

        // Reaching/grabbing near severed left stump must fall back to intact right flipper
        const mine2 = spawnMiniMine(leftPos.x, leftPos.y - 6);
        testAssert(mine2.grab(w) === true && w.heldItemFlipper === 'right',
            'With left flipper severed, grab cannot use stump and uses intact right flipper');
        mine2.drop(0, 0);

        // Check updateFinPhysics ignores reach override on severed stump
        const prevCand = globalThis.activeGrabCandidate;
        globalThis.activeGrabCandidate = mine2;
        mine2.isGrabCandidate = true;
        mine2.promptAlpha = 1.0;
        w.finAngleLeft = 1.57;
        w.finVelLeft = 5.0;
        w.updateFinPhysics(0.016);
        testAssert(w.finAngleLeft === 1.57 && w.finVelLeft === 0,
            'Severed left flipper stump stays locked at neutral angle with zero velocity');

        // Sever right flipper too -> whale cannot grab or use items at all
        w.applyFlipperDamage('right', 100);
        testAssert(w.isFlipperSevered('left') && w.isFlipperSevered('right') && !w.hasUsableFlipper(),
            'Both flippers severed leaves whale with zero usable flippers');
        const mine3 = spawnMiniMine(w.x, w.y + 30);
        testAssert(mine3.grab(w) === false && tryPlayerGrabActiveItem(w) === false,
            'Whale with both flippers severed cannot grab any grabbable item');
        w.finAngleRight = 1.57;
        w.finVelRight = 4.0;
        w.updateFinPhysics(0.016);
        testAssert(w.finAngleRight === 1.57 && w.finVelRight === 0,
            'Both severed flipper stumps remain immobile without reaching');

        // Dodgeball catch must also be blocked when both flippers are severed
        const dummyBall = { x: w.x + 60, y: w.y, radius: 20, state: 'NEUTRAL', isSpeedBall: false };
        testAssert(canWhaleCatchDodgeball(w, dummyBall) === false,
            'Whale with both flippers severed cannot catch a dodgeball');

        globalThis.activeGrabCandidate = prevCand;
    })();
    `, sandbox);

    console.log('\n[Test M1-3: XP Healing Priority 1 -> Regrowth Priority 2 -> Level XP & Anim]');
    vm.runInContext(`
    (() => {
        const w = new Narwhal(true, 1200, 1200, 'XpPriorityWhale', 'DEFAULT', false, 1);
        w.buildInitialSpine();
        const fullSegs = Math.floor(w.maxTargetSegments);
        w.level = 1;
        w.xp = 0;

        // Create BOTH damaged remaining parts AND lost parts (2 missing segments + 1 severed flipper)
        w.nodes.pop();
        w.nodes.pop();
        w.severFlipper('left');
        w.applySegmentDamage(2, 50);   // 50/100 HP
        w.applyFlipperDamage('right', 25); // 75/100 HP

        testAssert(w.hasDamagedParts() && w.hasLostParts() && !w.isRegrowEligible(),
            'Whale with damaged remaining parts is NOT regrow-eligible yet');

        // Orb 1 heals most-damaged segment (50 -> 75, now tied at 75% with right flipper);
        // Orbs 2 & 3 finish healing both remaining 75% parts to 100% BEFORE regrowing any lost part.
        routeXpOrbToWhale(w, { value: 1 });
        testAssert(w.getSegmentHp(2) === 75 && w.isFlipperSevered('left') && w.nodes.length === fullSegs - 2 && w.xp === 0,
            'XP Orb 1 heals most-damaged segment first (50->75) without regrowing or gaining level XP');
        routeXpOrbToWhale(w, { value: 1 });
        testAssert(w.getFlipperHp('right') === 100 && w.getSegmentHp(2) === 75 && w.isFlipperSevered('left') && w.nodes.length === fullSegs - 2 && w.xp === 0,
            'XP Orb 2 heals tied damaged right flipper (75->100) before regrowing');
        routeXpOrbToWhale(w, { value: 1 });
        testAssert(w.getSegmentHp(2) === 100 && w.getFlipperHp('right') === 100 && w.isFlipperSevered('left') && w.nodes.length === fullSegs - 2 && w.xp === 0,
            'XP Orb 3 finishes healing segment 2 (75->100) before regrowing');

        // NOW all remaining segments and flippers are at 100 HP -> regrow eligible!
        testAssert(!w.hasDamagedParts() && w.hasLostParts() && w.isRegrowEligible(),
            'Once all remaining parts are 100 HP, whale becomes regrow-eligible');

        // Orb 4 regrows severed left flipper with dedicated regrowth animation starting at 0
        routeXpOrbToWhale(w, { value: 1 });
        testAssert(!w.isFlipperSevered('left') && w.getFlipperHp('left') === 100,
            'XP Orb 4 regrows severed left flipper to 100 HP');
        testAssert(w.flippers.left.regrowAnim === 0.0 && w._hasActivePartRegrow === true,
            'Regrown flipper starts regrowth animation at 0.0');

        // Advance simulation time to verify regrowth animation plays smoothly to completion
        for (let s = 0; s < 10; s++) w.updatePartHealthAnimations(0.02);
        testAssert(w.flippers.left.regrowAnim > 0.3 && w.flippers.left.regrowAnim < 1.0,
            'Flipper regrowth animation progresses smoothly mid-animation');
        for (let s = 0; s < 30; s++) w.updatePartHealthAnimations(0.02);
        testAssert(w.flippers.left.regrowAnim === 1.0,
            'Flipper regrowth animation completes cleanly at 1.0');

        // Orbs 5 & 6 regrow the 2 missing body segments with regrowth animation
        routeXpOrbToWhale(w, { value: 1 });
        testAssert(w.nodes.length === fullSegs - 1 && w.nodes[w.nodes.length - 1].regrowAnim === 0.0 && w.xp === 0,
            'XP Orb 5 regrows lost segment with regrowAnim initialized at 0.0');
        routeXpOrbToWhale(w, { value: 1 });
        testAssert(w.nodes.length === fullSegs && w.isHealing === 0 && w.xp === 0,
            'XP Orb 6 regrows final missing segment and exits healing state');

        // Orb 7: All parts full & 100 HP -> normal level XP increases!
        routeXpOrbToWhale(w, { value: 1 });
        testAssert(w.xp === 1, 'After full healing & regrowth, subsequent XP advances level progress');
    })();
    `, sandbox);

    console.log('\n[Test M1-4: PixiJS Bruises, Cuts, Stumps & Regrowth Rendering Hooks]');
    vm.runInContext(`
    (() => {
        // Minimal mock Pixi Graphics collector (pure Pixi API calls, zero Canvas 2D)
        function makeMockGfx() {
            const ops = { circles: 0, lines: 0, fills: [], cleared: 0, visible: true, _hasBodyFxContent: false, _hasFxContent: false };
            ops.clear = () => { ops.circles = 0; ops.lines = 0; ops.fills.length = 0; ops.cleared++; };
            ops.lineStyle = () => ops;
            ops.beginFill = (col, a) => { ops.fills.push({ col, a }); return ops; };
            ops.endFill = () => ops;
            ops.drawCircle = () => { ops.circles++; return ops; };
            ops.moveTo = () => ops;
            ops.lineTo = () => { ops.lines++; return ops; };
            ops.quadraticCurveTo = () => { ops.lines++; return ops; };
            ops.closePath = () => ops;
            return ops;
        }
        function makeMockSprite() {
            return {
                visible: true,
                tint: 0xffffff,
                rotation: 0,
                position: { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; } },
                scale: { x: 1, y: 1, set(x, y) { this.x = x; this.y = y !== undefined ? y : x; } }
            };
        }

        const MockRenderer = function() {
            this.finFillTexture = {};
            this.finRimTexture = {};
            this.roboFinPanelTexture = null;
            this.roboBoosterPodTexture = null;
        };
        MockRenderer.prototype._tintColorLight = (c) => c;
        MockRenderer.prototype._tintColorDark = (c) => c;
        if (typeof _attachPixiWhaleDetails === 'function') {
            _attachPixiWhaleDetails(MockRenderer);
        }

        const detailsSrcCheck = (typeof MockRenderer.prototype._drawBodyDamageAndRegrowGfx === 'function'
            && typeof MockRenderer.prototype._drawFlipperDamageStumpsAndRegrowGfx === 'function');
        testAssert(detailsSrcCheck, 'pixi_whale_details.js attaches body & flipper damage/stump/regrow renderers');

        if (detailsSrcCheck) {
            const renderer = new MockRenderer();
            const w = new Narwhal(true, 400, 400, 'RenderWhale', 'DEFAULT', false, 1);
            w.buildInitialSpine();
            const workNodes = w.nodes.map(n => ({ x: n.x, y: n.y, radius: n.radius }));
            const tangents = w.nodes.map(() => ({ tx: 1, ty: 0 }));

            // Healthy baseline: flippers visible, zero bruise/stump FX drawn
            const ng = {
                bodyFxGfx: makeMockGfx(),
                fxGfx: makeMockGfx(),
                finLFill: makeMockSprite(), finLRim: makeMockSprite(), finLPanel: makeMockSprite(),
                finRFill: makeMockSprite(), finRRim: makeMockSprite(), finRPanel: makeMockSprite(),
                boosterL: makeMockSprite(), boosterR: makeMockSprite(), boosterFlameGfx: makeMockGfx()
            };
            renderer._syncFinsAndBoosters(ng, w, workNodes, tangents, workNodes.length, 0x1e88e5, { dorsalAlpha: 0.2, ventralAlpha: 0.2 });
            testAssert(ng.finLFill.visible === true && ng.finRFill.visible === true,
                'Healthy whale shows both pectoral flipper sprites');

            // Damaged segment renders bruise + cut primitives
            w.applySegmentDamage(3, 60); // 40 HP (severe bruise + cuts)
            renderer._drawBodyDamageAndRegrowGfx(ng.bodyFxGfx, w, workNodes, tangents, workNodes.length);
            testAssert(ng.bodyFxGfx.circles >= 1 && ng.bodyFxGfx.lines >= 2,
                'Damaged body segment draws progressive bruise circles and cut lines');

            // Severed left flipper hides left fin sprite & draws visible stump; damaged right flipper draws bruises & cuts
            w.severFlipper('left');
            w.applyFlipperDamage('right', 55); // 45 HP
            renderer._syncFinsAndBoosters(ng, w, workNodes, tangents, workNodes.length, 0x1e88e5, { dorsalAlpha: 0.2, ventralAlpha: 0.2 });
            testAssert(ng.finLFill.visible === false && ng.finLRim.visible === false && ng.finRFill.visible === true,
                'Severed left flipper hides fin sprites while intact right flipper stays visible');

            ng.fxGfx.clear();
            renderer._drawFlipperDamageStumpsAndRegrowGfx(ng.fxGfx, w, workNodes, tangents, workNodes.length, 0x1e88e5);
            testAssert(ng.fxGfx.circles >= 3 && ng.fxGfx.lines >= 2,
                'Severed flipper stump and damaged opposite flipper render stump cap, bone, bruise & cuts');

            // Regrowing flipper scales fin sprite down and renders regrowth FX rings
            w.regrowSeveredFlipper('left');
            w.flippers.left.regrowAnim = 0.25;
            renderer._syncFinsAndBoosters(ng, w, workNodes, tangents, workNodes.length, 0x1e88e5, { dorsalAlpha: 0.2, ventralAlpha: 0.2 });
            testAssert(ng.finLFill.visible === true && Math.abs(ng.finLFill.scale.x) < Math.abs(ng.finRFill.scale.x),
                'Regrowing flipper becomes visible and scales smoothly up from the stump');

            ng.fxGfx.clear();
            renderer._drawFlipperDamageStumpsAndRegrowGfx(ng.fxGfx, w, workNodes, tangents, workNodes.length, 0x1e88e5);
            testAssert(ng.fxGfx.circles >= 2,
                'Regrowing flipper renders regrowth aura & shimmer ring FX');
        }
    })();
    `, sandbox);

    // Ensure no Canvas 2D or prohibited APIs leaked into modified render file
    const detailsSrc = fs.readFileSync(path.join(rootDir, 'js/pixi/pixi_whale_details.js'), 'utf8');
    testAssert(!detailsSrc.includes('getContext(') && !detailsSrc.includes('OffscreenCanvas'),
        'pixi_whale_details.js remains 100% pure PixiJS WebGL');
}

module.exports = runTests;
if (require.main === module) runUnitFixesModules([runTests], 'tests/unit/segment_flipper_health_regrowth.test.js');
