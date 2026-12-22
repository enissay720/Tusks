'use strict';

const assert = require('assert');
const vm = require('vm');
const { createUnitFixSandbox } = require('../helpers/vm_harness');

function makeSandbox() {
    const ctx = createUnitFixSandbox({ includeRapier: false, includePixiScripts: false });
    vm.runInContext(`
        grabbableItems.length = 0;
        particles.length = 0;
        bubbleParticles.length = 0;
        siltParticles.length = 0;
        entities.length = 0;
        obstacles.length = 0;
        ragdollPieces.length = 0;
        if (typeof xpOrbs !== 'undefined' && Array.isArray(xpOrbs)) xpOrbs.length = 0;
        if (typeof envFish !== 'undefined' && Array.isArray(envFish)) envFish.length = 0;
        if (typeof envCrabs !== 'undefined' && Array.isArray(envCrabs)) envCrabs.length = 0;
        if (typeof envSquids !== 'undefined' && Array.isArray(envSquids)) envSquids.length = 0;
        ARENA_WIDTH = 2090;
        ARENA_HEIGHT = 1188;
        camera.x = 0; camera.y = 0; camera.zoom = 1;
        mouse.x = 0; mouse.y = 0;
        width = 1280; height = 720;
    `, ctx);
    ctx._getArr = (name) => vm.runInContext(name, ctx);
    ctx.setPlayer = (w) => { ctx._tmpP = w; vm.runInContext('player = _tmpP;', ctx); };
    ctx.grabbableItems = ctx._getArr('grabbableItems');
    ctx.particles = ctx._getArr('particles');
    ctx.entities = ctx._getArr('entities');
    ctx.sfx = {
        armCalls: 0,
        explodeCalls: 0,
        playNavalMineArm() { this.armCalls++; },
        playNavalMineExplosion() { this.explodeCalls++; }
    };
    vm.runInContext('sfx = this.sfx;', ctx);
    ctx.makeNarwhal = (isPlayer, x, y, name, arch, isRobo, team) => {
        ctx._nwArgs = [isPlayer, x, y, name, arch, isRobo, team];
        return vm.runInContext('new Narwhal(_nwArgs[0], _nwArgs[1], _nwArgs[2], _nwArgs[3], _nwArgs[4], _nwArgs[5], _nwArgs[6]);', ctx);
    };
    return ctx;
}

function makeWhale(ctx, x, y, angle = 0) {
    const w = ctx.makeNarwhal(true, x, y, 'Player', 'PLAYER', false, 1);
    w.angle = angle;
    w.targetAngle = angle;
    w.vx = 0;
    w.vy = 0;
    w.tuskLength = 60;
    w.buildInitialSpine();
    ctx.setPlayer(w);
    ctx.entities.push(w);
    return w;
}

function run() {
    const quiet = process.argv.includes('--quiet');
    const log = (...args) => { if (!quiet) console.log(...args); };

    // [Test GM-1: Settings O-Menu Items Subsection & Ground Spawn Registry]
    {
        const ctx = makeSandbox();
        const html = ctx.renderSettingsTabsHtml();
        assert(html.includes('id="spawnItemsSection"'), 'Spawn tab should include Items subsection');
        assert(html.includes('id="selSpawnItem"'), 'Items subsection should include item selector');
        assert(html.includes('value="mini_mine"'), 'Items subsection should list Mini Mine');
        assert(html.includes('Mini Mine'), 'Items subsection should display Mini Mine label');

        const types = ctx.getGrabbableItemTypes();
        assert(types.some(t => t.id === 'mini_mine'), 'Registry should contain mini_mine');

        const spawned = ctx.spawnGrabbableItem('mini_mine', 400, 300);
        assert(spawned instanceof ctx.MiniMine, 'spawnGrabbableItem should create MiniMine');
        assert.strictEqual(spawned.state, 'idle_world', 'Spawned MiniMine should start in idle_world');
        assert.strictEqual(spawned.floorDepth, 40, 'Spawned MiniMine should start at ground level floorDepth=40');
        assert.strictEqual(ctx.grabbableItems.length, 1, 'Spawned item should be tracked in grabbableItems');
        log('[Test GM-1: PASS]');
    }

    // [Test GM-2: Idle Wake Animation (Non-Linear Rotation, Bobbing, Iridescent Glow)]
    {
        const ctx = makeSandbox();
        const m1 = ctx.spawnMiniMine(500, 500);
        const m2 = ctx.spawnMiniMine(620, 500);
        m1.phaseOffset = 0.0;
        m2.phaseOffset = 2.1;
        const startAngle1 = m1.angle;
        const startBob1 = m1.bobOffset;
        let sawAngleDelta = false;
        let sawBobDiff = false;
        const velSamples = [];
        for (let i = 0; i < 40; i++) {
            ctx.updateGrabbableItems(0.05);
            if (Math.abs(m1.angle - startAngle1) > 0.05) sawAngleDelta = true;
            if (Math.abs(m1.bobOffset - m2.bobOffset) > 0.1) sawBobDiff = true;
            velSamples.push(m1.angularVel);
        }
        assert(sawAngleDelta, 'Idle mine should rotate over time');
        assert(sawBobDiff, 'Multiple idle mines should not bob in lockstep');
        assert(m1.bobOffset !== startBob1, 'Idle mine should bob vertically');
        assert(m1.glowIntensity > 0.1 && m1.glowIntensity < 0.6, 'Idle mine should emit a low natural iridescent glow');
        const minV = Math.min(...velSamples);
        const maxV = Math.max(...velSamples);
        assert(maxV - minV > 0.1, 'Idle rotation should be non-linear whooshing velocity, not constant spin');
        log('[Test GM-2: PASS]');
    }

    // [Test GM-3: Grab Range (1.4 Tusk Lengths), Approach Outline & Tie-Breaking]
    {
        const ctx = makeSandbox();
        const w = makeWhale(ctx, 500, 500, 0);
        const grabRange = ctx.getGrabRangeForWhale(w);
        assert(Math.abs(grabRange - 60 * 1.4) < 0.001, 'Grab range should be exactly 1.4 tusk lengths');

        const farMine = ctx.spawnMiniMine(500 + grabRange + (w.baseWidth || 27.8) + 45, 500);
        const nearA = ctx.spawnMiniMine(500 + 50, 480);
        const nearB = ctx.spawnMiniMine(500 + 50, 520);

        // Mouse mode: cursor outside vicinity -> no candidate
        const inpMouseFar = { activeDevice: 'kbm', mouseWorldX: 900, mouseWorldY: 900 };
        assert.strictEqual(ctx.selectGrabbableCandidate(w, ctx.grabbableItems, inpMouseFar), null, 'Mouse far from items must not select candidate');

        // Mouse mode: cursor closer to nearB -> picks nearB
        const inpMouseB = { activeDevice: 'kbm', mouseWorldX: 500 + 52, mouseWorldY: 518 };
        assert.strictEqual(ctx.selectGrabbableCandidate(w, ctx.grabbableItems, inpMouseB), nearB, 'Mouse should favor item closest to cursor');

        // Mouse mode: farMine outside grab range even if cursor is on top of it -> rejected
        const inpMouseTooFar = { activeDevice: 'kbm', mouseWorldX: farMine.x, mouseWorldY: farMine.y };
        assert.notStrictEqual(ctx.selectGrabbableCandidate(w, ctx.grabbableItems, inpMouseTooFar), farMine, 'Items beyond 1.4 tusk lengths must not be grabbable');

        // Controller mode: aim upward-right -> picks nearA over nearB
        const inpPadUp = { activeDevice: 'gamepad', aimX: 0.85, aimY: -0.52, aimMag: 1.0 };
        assert.strictEqual(ctx.selectGrabbableCandidate(w, ctx.grabbableItems, inpPadUp), nearA, 'Controller should favor item closest to aim direction');

        // Controller mode: aim downward-right -> picks nearB over nearA
        const inpPadDown = { activeDevice: 'gamepad', aimX: 0.85, aimY: 0.52, aimMag: 1.0 };
        assert.strictEqual(ctx.selectGrabbableCandidate(w, ctx.grabbableItems, inpPadDown), nearB, 'Controller should favor lower item when aiming down');

        // Approach range highlights item outside grab range
        ctx.updateGrabbableItems(0.016);
        assert.strictEqual(farMine.isApproached, true, 'Item within approach range should get golden outline flag');
        assert.strictEqual(farMine.isGrabCandidate, false, 'Out-of-range item should not show grab prompt');

        // Verify zoomed viewTransform cursor mapping picks up accurately
        ctx.setGrabbableViewTransform(-600, -600, 1.5);
        const screenX = nearA.x * 1.5 - 600;
        const screenY = nearA.y * 1.5 - 600;
        const inpZoomed = { activeDevice: 'kbm', mouseX: screenX, mouseY: screenY };
        assert.strictEqual(ctx.selectGrabbableCandidate(w, ctx.grabbableItems, inpZoomed), nearA, 'Zoomed viewport transform should map mouse cursor accurately to item');
        log('[Test GM-3: PASS]');
    }

    // [Test GM-3b: Zero-WASM Instant Spawn Performance & Verlet Chain]
    {
        const ctx = makeSandbox();
        const t0 = Date.now();
        for (let i = 0; i < 20; i++) {
            const m = ctx.spawnMiniMine(400 + i * 20, 400);
            assert.strictEqual(m.chain.isVerletOnly, true, 'MiniMine must use zero-WASM Verlet chain (no per-mine Rapier world)');
        }
        const elapsedMs = Date.now() - t0;
        assert(elapsedMs < 25, `Spawning 20 Mini Mines must be instantaneous (<25ms), took ${elapsedMs}ms`);
        log(`[Test GM-3b: PASS (${elapsedMs}ms for 20 spawns)]`);
    }

    // [Test GM-4: Closest Flipper Selection, Grab Anim & Cursor Variant]
    {
        const ctx = makeSandbox();
        const w = makeWhale(ctx, 500, 500, 0);
        const leftPos = ctx.getWhaleFlipperWorldPos(w, 'left');
        const rightPos = ctx.getWhaleFlipperWorldPos(w, 'right');

        const mineLeft = ctx.spawnMiniMine(leftPos.x, leftPos.y - 8);
        assert.strictEqual(mineLeft.grab(w), true, 'Should grab left-side mine');
        assert.strictEqual(w.heldItem, mineLeft);
        assert.strictEqual(w.heldItemFlipper, 'left', 'Should attach to left flipper when closer');
        assert.strictEqual(mineLeft.state, 'held');
        assert.strictEqual(w.heldItemGrabAnim, 1.0, 'Grab should start flipper snap animation');
        assert.strictEqual(ctx._heldItemCursorVariantActive, true, 'Grab should switch cursor to held-item variant');

        // Charge and throw restores cursor variant
        mineLeft.beginCharge();
        assert.strictEqual(mineLeft.state, 'charging', 'Charging should enter charging state');
        mineLeft.stepChargeState(1.25, true, false);
        assert(mineLeft.spinCharge > 0.52 && mineLeft.spinCharge < 0.58, `Mini mine should charge 10% faster (~0.55 at 1.25s), got ${mineLeft.spinCharge}`);
        assert.strictEqual(mineLeft.launch(), true, 'Should launch mine when charged');
        assert.strictEqual(mineLeft.state, 'projectile', 'Launched mine should become projectile');
        assert.strictEqual(w.heldItem, null, 'Launch should clear whale.heldItem');
        assert.strictEqual(ctx._heldItemCursorVariantActive, false, 'Launch should restore cursor variant');

        // Verify right flipper selection
        const mineRight = ctx.spawnMiniMine(rightPos.x, rightPos.y + 8);
        assert.strictEqual(mineRight.grab(w), true, 'Should grab right-side mine');
        assert.strictEqual(w.heldItemFlipper, 'right', 'Should attach to right flipper when closer');
        log('[Test GM-4: PASS]');
    }

    // [Test GM-5: Isolated Flipper T-Pose Cock-Back, Single-Flipper Throw & Cancel Reuse]
    {
        const ctx = makeSandbox();
        const w = makeWhale(ctx, 500, 500, 0);
        const m = ctx.spawnMiniMine(500, 535);
        m.grab(w);
        assert.strictEqual(w.heldItemFlipper, 'right');

        // Even while dashing, turning violently, and dash telegraphing, holding flipper stays strictly at T-pose (1.57) when charge === 0
        w.isDashing = true;
        w.angularVelocity = 3.0;
        w.dashTelegraphType = 'forward';
        w.dashTelegraphProgress = 1.0;
        for (let i = 0; i < 20; i++) w.updateFinPhysics(0.016);
        assert(Math.abs(w.finAngleRight - 1.57) < 0.03, `Holding flipper must stay locked at T-pose (1.57) at 0 charge, got ${w.finAngleRight}`);
        assert(Math.abs(w.finAngleLeft - 1.57) > 0.25, 'Non-holding flipper must still respond to normal animations');

        m.stepChargeState(2.5, true, false);
        assert(Math.abs(m.spinCharge - 0.80) < 0.01, `Max charge must be reduced 20% to 0.80 (got ${m.spinCharge})`);
        for (let i = 0; i < 16; i++) w.updateFinPhysics(0.016);
        assert(w.finAngleRight < 1.57 - 0.80, 'Holding flipper should cock straight back from T-pose under max charge (0.80)');

        // Launch triggers ONLY the holding flipper's throw animation (not both flippers)
        w.isDashing = false;
        w.angularVelocity = 0;
        w.dashTelegraphType = 'none';
        w.dashTelegraphProgress = 0;
        w.finAngleLeft = 1.57; w.finVelLeft = 0;
        assert.strictEqual(m.releaseCharge(true), true, 'Charged release should launch');
        assert.strictEqual(w.dodgeballThrowAnimTimer || 0, 0, 'Must NOT trigger dual-flipper dodgeballThrowAnimTimer');
        assert.strictEqual(w.heldItemThrowFlipper, 'right', 'Only the holding flipper may perform the throw animation');
        for (let i = 0; i < 8; i++) w.updateFinPhysics(0.016);
        assert(w.finAngleRight > 1.85, 'Throwing flipper should whip forward during throw');
        assert(Math.abs(w.finAngleLeft - 1.57) < 0.15, 'Non-holding flipper must NOT perform the throw animation');

        // Cancel charge drains to 0 without throwing
        const m2 = ctx.spawnMiniMine(500, 535);
        m2.grab(w);
        m2.stepChargeState(1.0, true, false);
        assert.strictEqual(m2.cancelCharge(), true, 'Should start cancel decay');
        m2.stepChargeState(0.25, true, false);
        assert.strictEqual(m2.spinCharge, 0.0, 'Cancel decay should drain charge to 0');
        assert.strictEqual(m2.releaseCharge(true), false, 'Releasing after cancel must not launch');
        assert.strictEqual(m2.isCarried(), true, 'Cancelled item should stay held');
        log('[Test GM-5: PASS]');
    }

    // [Test GM-6: Chain Self-Collision Exclusion While Held]
    {
        const ctx = makeSandbox();
        const w = makeWhale(ctx, 500, 500, 0);
        const m = ctx.spawnMiniMine(500, 530);
        m.grab(w);
        // Move chain nodes directly onto holding whale center and step chain
        for (let i = 1; i < m.chain.nodes.length; i++) {
            m.chain.nodes[i].x = w.x;
            m.chain.nodes[i].y = w.y;
            m.chain.nodes[i].oldX = w.x;
            m.chain.nodes[i].oldY = w.y;
        }
        m._updateChain(0.016);
        assert.strictEqual(m.chain.ignoredEntity, w, 'Chain must ignore holding whale while held');
        const distAfterHeld = Math.hypot(m.chain.nodes[m.chain.nodes.length - 1].x - w.x, m.chain.nodes[m.chain.nodes.length - 1].y - w.y);
        assert(distAfterHeld < 35, 'Ignored holding whale must not push chain outward violently');

        m.drop(0, 0);
        m._updateChain(0.016);
        assert.strictEqual(m.chain.ignoredEntity, null, 'Chain must clear ignoredEntity once dropped');
        log('[Test GM-6: PASS]');
    }

    // [Test GM-7: Prong Recess Arms 0.7s Fuse, 0.7x Naval Blast, Thrower Immunity & ShrapnelFX]
    {
        const ctx = makeSandbox();
        const thrower = makeWhale(ctx, 405, 500, 0);
        const throwerNodeCount = thrower.nodes.length;
        const target = ctx.makeNarwhal(false, 420, 500, 'Target', 'HUNTER', false, 2);
        target.buildInitialSpine();
        ctx.entities.push(target);

        const m = ctx.spawnMiniMine(400, 500);
        m.state = 'projectile';
        m.thrower = thrower;
        m.selfGraceTimer = 0.0;
        m.vx = 600;
        m.vy = 0;

        m.update(0.016);
        assert.strictEqual(m.isArmed, true, 'Hitting an entity should arm the Mini Mine');
        assert.strictEqual(m.state, 'armed', 'Armed Mini Mine should enter armed state');
        assert.strictEqual(m.hasRecessedProng, true, 'Contact should recess a prong');
        assert(m.prongs.some(p => p.isTriggered && p.recess > 0.5), 'At least one prong should visibly recess partway');
        assert(Math.abs(m.fuseTimer - 0.7) < 0.02, 'Fuse timer should start at 0.7s');
        assert.strictEqual(ctx.sfx.armCalls, 1, 'Arming should invoke sfx.playNavalMineArm');

        // Keep thrower right next to mine at detonation to verify self-blast immunity
        thrower.x = m.x + 12; thrower.y = m.y;

        // Advance almost to detonation — should NOT explode yet
        for (let i = 0; i < 12; i++) m.update(0.05);
        assert.strictEqual(m.isExploded, false, 'Mine should not detonate before 0.7s fuse expires');

        // Finish fuse
        for (let i = 0; i < 4; i++) m.update(0.05);
        assert.strictEqual(m.isExploded, true, 'Mine should detonate after 0.7s fuse');
        assert.strictEqual(m.isDead, true, 'Exploded mine should be marked dead');
        assert.strictEqual(ctx.sfx.explodeCalls, 1, 'Detonation should invoke sfx.playNavalMineExplosion');
        assert.strictEqual(thrower.isDead, false, 'Mini Mine must NOT kill the whale who threw it');
        assert.strictEqual(thrower.nodes.length, throwerNodeCount, 'Mini Mine must NOT sever the thrower');

        const blastFx = ctx.particles.find(p => p.isNavalExplosion);
        assert(blastFx, 'Detonation should spawn NavalExplosionFX');
        assert.strictEqual(blastFx.powerScale, 0.7, 'Blast FX powerScale must be 0.7x');
        const expectedBaseR = (typeof ctx.NAVAL_MINE_BLAST_RADIUS !== 'undefined') ? ctx.NAVAL_MINE_BLAST_RADIUS : 680;
        assert(Math.abs(blastFx.maxRadius - expectedBaseR * 0.7) < 1.0, 'Blast radius must be 0.7x naval mine radius');

        const shrapnelCount = ctx.particles.filter(p => p.isShrapnelFX).length;
        assert(shrapnelCount > 0, 'Detonation must emit pooled shrapnelFx particles');
        log('[Test GM-7: PASS]');
    }

    // [Test GM-8: Dud / Re-Grab Rule (Stops Without Recessing Prong -> Returns to idle_world)]
    {
        const ctx = makeSandbox();
        const w = makeWhale(ctx, 300, 500, 0);
        const m = ctx.spawnMiniMine(350, 500);
        m.grab(w);
        m.stepChargeState(1.5, true, false);
        assert.strictEqual(m.launch(), true);
        assert.strictEqual(m.state, 'projectile');

        // Simulate slowing down in open water without hitting any entity
        m.vx = 18;
        m.vy = 0;
        m.update(0.05);
        assert.strictEqual(m.hasRecessedProng, false, 'No prong should be recessed on open-water miss');
        assert.strictEqual(m.isArmed, false, 'Dud mine must not arm');
        assert.strictEqual(m.isExploded, false, 'Dud mine must not explode');
        assert.strictEqual(m.state, 'idle_world', 'Stopped dud mine must return to idle_world');

        // Re-grabbable!
        assert.strictEqual(m.grab(w), true, 'Dud mine returned to idle_world must be re-grabbable');
        assert.strictEqual(m.state, 'held');
        log('[Test GM-8: PASS]');
    }

    // [Test GM-9: Zero-Stack Graphics Clear, Zero-Rapier Chain & LMB/RT Stay-Held Regressions]
    {
        const ctx = makeSandbox();
        const w = makeWhale(ctx, 300, 500, 0);
        w.isPlayer = true;
        const m1 = ctx.spawnMiniMine(370, 500);
        assert.strictEqual(m1.chain.isVerletOnly, true, 'Mini Mine must use zero-WASM Verlet chain, never Rapier');

        // Repeated renders must clear graphics every frame (never stack infinite copies)
        let bodyClears = 0, shadClears = 0;
        const noop = () => {};
        const makeMockG = (onClear) => ({
            _hasVectorContent: false,
            clear: onClear,
            lineStyle: noop, beginFill: noop, endFill: noop,
            drawCircle: noop, drawEllipse: noop, drawPolygon: noop,
            drawRoundedRect: noop, moveTo: noop, lineTo: noop
        });
        const mockBody = makeMockG(() => { bodyClears++; });
        const mockShad = makeMockG(() => { shadClears++; });
        ctx.renderPixiGrabbableItems(mockBody, { x: 0, y: 0 }, 1280, 720);
        ctx.renderPixiGrabbableItems(mockBody, { x: 0, y: 0 }, 1280, 720);
        ctx.renderPixiGrabbableItemShadows(mockShad, { x: 0, y: 0 }, 1280, 720);
        ctx.renderPixiGrabbableItemShadows(mockShad, { x: 0, y: 0 }, 1280, 720);
        assert.strictEqual(bodyClears, 2, 'renderPixiGrabbableItems must clear every frame');
        assert.strictEqual(shadClears, 2, 'renderPixiGrabbableItemShadows must clear every frame');

        // Emptying list must clear stale geometry once
        vm.runInContext('grabbableItems.length = 0;', ctx);
        ctx.renderPixiGrabbableItems(mockBody, { x: 0, y: 0 }, 1280, 720);
        ctx.renderPixiGrabbableItemShadows(mockShad, { x: 0, y: 0 }, 1280, 720);
        assert.strictEqual(bodyClears, 3, 'Must clear stale item geometry when list becomes empty');
        assert.strictEqual(shadClears, 3, 'Must clear stale shadow geometry when list becomes empty');
        assert.strictEqual(mockBody._hasVectorContent, false);
        assert.strictEqual(mockShad._hasVectorContent, false);

        // LMB tap-and-release must keep item held (not drop on same tick as clearing requireNewClickToThrow)
        vm.runInContext('isPlacementMode = false; isGameOver = false;', ctx);
        ctx.isSettingsOpen = () => false;
        const item1 = ctx.spawnMiniMine(370, 500);
        const inp = ctx.InputManager.state;
        ctx.setGrabbableViewTransform(0, 0, 1);
        inp.activeDevice = 'kbm';
        inp.connected = false;
        inp.mouseX = 370; inp.mouseY = 500;
        inp.lmbPressed = true; inp.lmbJustPressed = true; inp.chargePressed = true;
        w.update(0.016);
        assert.strictEqual(w.heldItem, item1, 'LMB press must grab item');
        inp.lmbPressed = false; inp.lmbJustPressed = false; inp.chargePressed = false;
        w.update(0.016);
        assert.strictEqual(w.heldItem, item1, 'Releasing the LMB pickup click must keep the item held');

        // Gamepad RT: drop item1, grab with RT -> release stays held -> hold+release throws -> second RT grabs item2
        item1.drop(0, 0);
        item1.x = 370; item1.y = 500; item1.vx = 0; item1.vy = 0;
        const item2 = ctx.spawnMiniMine(370, 510);
        inp.activeDevice = 'gamepad';
        inp.connected = true;
        inp.aimX = 1; inp.aimY = 0; inp.aimMag = 1;
        inp.rtPressed = true; inp.rtJustPressed = true; inp.chargePressed = true;
        w.update(0.016);
        assert.strictEqual(w.heldItem, item1, 'RT press #1 must grab item1');
        inp.rtPressed = false; inp.rtJustPressed = false; inp.chargePressed = false;
        w.update(0.016);
        assert.strictEqual(w.heldItem, item1, 'Releasing the RT pickup press must keep item1 held');
        // Next RT hold+release charges & throws item1
        inp.rtPressed = true; inp.rtJustPressed = true; inp.chargePressed = true;
        for (let i = 0; i < 12; i++) { w.update(0.016); inp.rtJustPressed = false; }
        inp.rtPressed = false; inp.chargePressed = false;
        w.update(0.016);
        assert.strictEqual(w.heldItem, null, 'Releasing charged RT hold must throw item1');
        assert.strictEqual(item1.state, 'projectile');
        // Subsequent RT press must grab item2 (_prevItemGrabDown must not stay latched true)
        item2.x = 370; item2.y = 500;
        inp.rtPressed = true; inp.rtJustPressed = true; inp.chargePressed = true;
        w.update(0.016);
        assert.strictEqual(w.heldItem, item2, 'RT press #2 must grab item2 after throwing item1');

        // Cross-device drift regression: LMB grabs & throws cleanly even when activeDevice is 'gamepad'
        item2.drop(0, 0);
        item2.x = 370; item2.y = 500; item2.vx = 0; item2.vy = 0;
        inp.activeDevice = 'gamepad'; inp.connected = true;
        inp.rtPressed = false; inp.rtJustPressed = false; inp.chargePressed = false;
        inp.mouseX = 370; inp.mouseY = 500;
        w.update(0.016); // clear prev grab flags
        inp.lmbPressed = true; inp.lmbJustPressed = true;
        w.update(0.016);
        assert.strictEqual(w.heldItem, item2, 'LMB must grab item even when gamepad is connected/drifting');
        assert.strictEqual(w._heldItemInputSource, 'lmb');
        inp.lmbPressed = false; inp.lmbJustPressed = false;
        w.update(0.016);
        assert.strictEqual(w.heldItem, item2, 'Releasing LMB pickup click under gamepad drift must keep item held');
        // Charge & release with LMB while activeDevice stays 'gamepad'
        inp.lmbPressed = true; inp.lmbJustPressed = true;
        for (let i = 0; i < 12; i++) { w.update(0.016); inp.lmbJustPressed = false; }
        inp.lmbPressed = false;
        w.update(0.016);
        assert.strictEqual(w.heldItem, null, 'Releasing charged LMB hold under gamepad drift must throw item');
        assert.strictEqual(item2.state, 'projectile');

        // Cross-device RT grab when activeDevice is 'kbm'
        const item3 = ctx.spawnMiniMine(370, 500);
        inp.activeDevice = 'kbm'; inp.connected = true;
        inp.lmbPressed = false; inp.lmbJustPressed = false; inp.chargePressed = false;
        inp.rtPressed = true; inp.rtJustPressed = true;
        w.update(0.016);
        assert.strictEqual(w.heldItem, item3, 'RT must grab item even when activeDevice is kbm');
        assert.strictEqual(w._heldItemInputSource, 'rt');

        log('[Test GM-9: PASS]');
    }

    // [Test GM-10: Floor Push Collisions, Off-White Full-Silhouette Glow & Zero Red Armed Look]
    {
        const ctx = makeSandbox();
        vm.runInContext('grabbableItems.length = 0; entities.length = 0; obstacles.length = 0;', ctx);
        const w = makeWhale(ctx, 400, 400, 0);
        w.vx = 240; w.vy = 0; w.angle = 0;
        const mFloor = ctx.spawnMiniMine(412, 400);
        const mNeighbor = ctx.spawnMiniMine(418, 400);
        const startX = mFloor.x;
        mFloor.update(0.016);
        assert.ok(mFloor.x > startX + 2, 'Overlapping whale must push idle floor mine away');
        assert.ok(mFloor.vx > 0, 'Pushing whale must transfer velocity to floor mine');
        assert.strictEqual(mFloor.state, 'idle_world', 'Pushing floor mine must not arm it');
        assert.strictEqual(mFloor.isArmed, false, 'Pushing floor mine must keep isArmed === false');
        assert.ok(Math.hypot(mFloor.x - mNeighbor.x, mFloor.y - mNeighbor.y) >= (mFloor.radius * 1.9), 'Overlapping idle mines must separate');

        // Verify basic crisp pure-white silhouette outline (no glow/halos/motes) and zero golden/red fills
        const recordedColors = [];
        const outlineAlphas = [];
        const mockG = {
            _hasVectorContent: false,
            clear() {},
            lineStyle(w, col) { if (w > 0 && col !== undefined) recordedColors.push(col); },
            beginFill(col, alp) {
                if (col !== undefined) recordedColors.push(col);
                if (col === 0xffffff && alp !== undefined) outlineAlphas.push(alp);
            },
            endFill() {}, drawCircle() {}, drawEllipse() {}, drawPolygon() {},
            drawRoundedRect() {}, moveTo() {}, lineTo() {}
        };
        mFloor.outlineAlpha = 1.0;
        mFloor.promptAlpha = 0.0;
        mFloor.isArmed = true;
        mFloor.pulseFactor = 0.9;
        if (mFloor.prongs && mFloor.prongs.length > 0) mFloor.prongs[0].isTriggered = true;
        ctx.renderPixiGrabbableItems(mockG, { x: 0, y: 0 }, 1280, 720);
        const forbiddenRed = new Set([0xef4444, 0xdc2626, 0x991b1b, 0xf87171, 0xfca5a5]);
        const forbiddenGoldGlow = new Set([0xfde047, 0xfbbf24, 0xfef08a]);
        for (const c of recordedColors) {
            assert.ok(!forbiddenRed.has(c), `Armed MiniMine must keep normal steel look (found red 0x${c.toString(16)})`);
            assert.ok(!forbiddenGoldGlow.has(c), `Approach outline must be white, not gold (found 0x${c.toString(16)})`);
        }
        assert.ok(recordedColors.includes(0xffffff), 'Approach outline must render pure basic white (0xffffff)');
        assert.ok(outlineAlphas.length >= 1, 'Basic white outline pass must execute when close');

        log('[Test GM-10: PASS]');
    }

    // [Test GM-11: Dodgeball-Parity floorDepth (0..40) & Seabed Floor Layer Routing]
    {
        const ctx = makeSandbox();
        vm.runInContext('grabbableItems.length = 0; entities.length = 0; obstacles.length = 0;', ctx);
        const w = makeWhale(ctx, 500, 500, 0);
        const m = ctx.spawnMiniMine(500, 535);
        const groundDepth = (typeof ctx.FLOOR_DEPTH_GROUND !== 'undefined') ? ctx.FLOOR_DEPTH_GROUND : 40;
        assert.strictEqual(m.getFloorDepth(), groundDepth, 'Resting idle mine must sit at ground floorDepth (40)');
        assert.strictEqual(m.getElevation(), 0.0, 'Resting idle mine must have 0 elevation');

        // Pushed/rolling idle mine lifts slightly toward play plane
        m.vx = 600; m.vy = 0;
        assert(m.getFloorDepth() < groundDepth - 10, 'Fast pushed mine should rise slightly off seabed floorDepth');
        m.vx = 0; m.vy = 0;
        assert.strictEqual(m.getFloorDepth(), groundDepth, 'Stopped mine must return to seabed floorDepth');

        // Held mine moves strictly to active play plane (floorDepth === 0)
        assert.strictEqual(m.grab(w), true);
        assert.strictEqual(m.getFloorDepth(), 0, 'Held mine must sit at active play plane floorDepth (0)');
        assert.strictEqual(m.getElevation(), 0.38, 'Held mine must match dodgeball carried elevation (0.38)');

        // Dropped back to idle floor -> routes to floorGOpt when provided and clears when empty
        m.drop(0, 0);
        let mainDraws = 0, floorDraws = 0;
        const makeG = (onDraw) => ({
            _hasVectorContent: false, filters: null, filterArea: null,
            clear() {}, lineStyle() {}, beginFill() {}, endFill() {},
            drawCircle() { onDraw(); }, drawEllipse() { onDraw(); }, drawPolygon() { onDraw(); },
            drawRoundedRect() { onDraw(); }, moveTo() {}, lineTo() {}
        });
        const mockMain = makeG(() => { mainDraws++; });
        const mockFloor = makeG(() => { floorDraws++; });
        ctx.renderPixiGrabbableItems(mockMain, { x: 0, y: 0 }, 1280, 720, mockFloor);
        assert(floorDraws > 0, 'Grounded idle mine must render on floorG layer for seabed depth styling');
        vm.runInContext('grabbableItems.length = 0;', ctx);
        ctx.renderPixiGrabbableItems(mockMain, { x: 0, y: 0 }, 1280, 720, mockFloor);
        assert.strictEqual(mockFloor.filters, null, 'Empty floor layer must bypass filters (open-water bypass)');
        assert.strictEqual(mockFloor.filterArea, null, 'Empty floor layer must clear filterArea');

        log('[Test GM-11: PASS]');
    }

    // [Test GM-12: Projectile & Armed Anti-Clipping Physics (Entities, OBB Obstacles, Minerals, Mines)]
    {
        const ctx = makeSandbox();
        vm.runInContext('grabbableItems.length = 0; entities.length = 0; obstacles.length = 0;', ctx);
        vm.runInContext('if (typeof mineralDeposits !== "undefined") mineralDeposits.length = 0;', ctx);

        // 1. Fast projectile (2400 px/s) must NOT tunnel through a thin OBB wall obstacle
        const wall = {
            x: 500, y: 500, width: 20, height: 200, angle: 0, type: 'ship_planks', radius: 100,
            resolveCircleCollision(cx, cy, cr) {
                const halfW = this.width * 0.5, halfH = this.height * 0.5;
                const clampedX = Math.max(this.x - halfW, Math.min(this.x + halfW, cx));
                const clampedY = Math.max(this.y - halfH, Math.min(this.y + halfH, cy));
                const dx = cx - clampedX, dy = cy - clampedY;
                const d = Math.hypot(dx, dy);
                if (d < cr) {
                    if (d > 0.0001) return { nx: dx / d, ny: dy / d, overlap: cr - d };
                    return { nx: cx < this.x ? -1 : 1, ny: 0, overlap: halfW - Math.abs(cx - this.x) + cr };
                }
                return null;
            }
        };
        ctx.__testWall = wall;
        vm.runInContext('obstacles.push(globalThis.__testWall);', ctx);
        const mProj = ctx.spawnMiniMine(460, 500);
        mProj.state = 'projectile';
        mProj.vx = 2400; mProj.vy = 0;
        mProj.update(0.032);
        assert(mProj.x <= 500 - 10 - mProj.radius + 0.5, `Fast projectile must NOT tunnel through thin OBB wall (x=${mProj.x})`);
        assert(mProj.vx < 0, `Projectile hitting wall head-on must bounce backward (vx=${mProj.vx})`);

        // 2. Armed mine must NOT clip into whales, walls, or mineral deposits
        vm.runInContext('obstacles.length = 0;', ctx);
        const w = makeWhale(ctx, 700, 500, 0);
        w.vx = 0; w.vy = 0;
        const mArmed = ctx.spawnMiniMine(705, 500); // placed overlapping whale head
        mArmed.state = 'armed';
        mArmed.isArmed = true;
        mArmed.fuseTimer = 0.7;
        mArmed.vx = -200; mArmed.vy = 0;
        mArmed.update(0.016);
        const headR = (w.nodes[0] && w.nodes[0].radius) ? w.nodes[0].radius : ((w.baseWidth || 26) * 0.48);
        const distToHead = Math.hypot(mArmed.x - w.nodes[0].x, mArmed.y - w.nodes[0].y);
        assert(distToHead >= mArmed.radius + headR - 0.5, `Armed mine must NOT clip into whale (dist=${distToHead}, min=${mArmed.radius + headR})`);

        // Push armed mine into OBB wall -> must separate cleanly
        vm.runInContext('obstacles.push(globalThis.__testWall);', ctx);
        mArmed.x = 502; mArmed.y = 500; mArmed.vx = 300; mArmed.vy = 0;
        mArmed.update(0.016);
        assert(wall.resolveCircleCollision(mArmed.x, mArmed.y, mArmed.radius) === null, 'Armed mine must NOT clip into OBB obstacle');

        // 3. Projectile hitting a whale must bounce cleanly outside (no clipping) and arm
        vm.runInContext('obstacles.length = 0;', ctx);
        const mHit = ctx.spawnMiniMine(640, 500);
        mHit.state = 'projectile';
        mHit.vx = 1800; mHit.vy = 0;
        mHit.update(0.032);
        assert.strictEqual(mHit.state, 'armed', 'Projectile hitting whale must arm');
        const distAfterHit = Math.hypot(mHit.x - w.nodes[0].x, mHit.y - w.nodes[0].y);
        assert(distAfterHit >= mHit.radius + headR - 0.5, `Hit mine must separate outside whale radius (dist=${distAfterHit}, min=${mHit.radius + headR})`);

        // 4. Two fast projectile mines colliding mid-flight must deflect/separate; fast projectile skips stationary idle mine (like Dodgeball speedballs)
        vm.runInContext('entities.length = 0;', ctx);
        const mProjA = ctx.spawnMiniMine(870, 500);
        const mProjB = ctx.spawnMiniMine(900, 500);
        mProjA.state = 'projectile'; mProjA.vx = 800; mProjA.vy = 0;
        mProjB.state = 'projectile'; mProjB.vx = -250; mProjB.vy = 0;
        mProjA.update(0.016);
        assert(Math.hypot(mProjA.x - mProjB.x, mProjA.y - mProjB.y) >= mProjA.radius + mProjB.radius - 0.5, 'Colliding projectile mines must NOT clip through each other');
        assert(mProjB.vx > -250, 'Moving projectile mine hit by another projectile should receive impulse');

        const mIdleSkip = ctx.spawnMiniMine(1100, 500);
        const mFastSkip = ctx.spawnMiniMine(1080, 500);
        mFastSkip.state = 'projectile'; mFastSkip.vx = 1200; mFastSkip.vy = 0;
        mFastSkip.update(0.016);
        mIdleSkip.update(0.016);
        assert.strictEqual(mIdleSkip.x, 1100, 'Fast-moving projectile mine must NOT displace stationary idle mine');
        assert.strictEqual(mIdleSkip.vx, 0, 'Fast-moving projectile mine must NOT transfer velocity to stationary idle mine');
        assert(mFastSkip.vx > 1100, 'Fast-moving projectile mine must keep flying cleanly past stationary idle mine');

        log('[Test GM-12: PASS]');
    }

    // [Test GM-13: Squid Ink on Idle/Held/Projectile Mines (4s+1s Fade + Black Droplets) & Thrown Blur/Trail FX]
    {
        const ctx = makeSandbox();
        vm.runInContext('grabbableItems.length = 0; entities.length = 0; obstacles.length = 0; inkParticles.length = 0; bloodDroplets.length = 0;', ctx);

        // 1. resolveInkCollisions inks floor, held, and projectile mines
        const w = makeWhale(ctx, 200, 200, 0);
        const mFloor = ctx.spawnMiniMine(500, 500);
        const mHeld = ctx.spawnMiniMine(200, 230);
        mHeld.grab(w);
        const mProj = ctx.spawnMiniMine(700, 500);
        mProj.state = 'projectile'; mProj.vx = 1200; mProj.vy = 0;

        vm.runInContext(`
            inkParticles.push(
                { x: 500, y: 500, radius: 22, life: 1.0, alpha: 0.9, vx: 0, vy: 0, kind: 'cloud' },
                { x: ${mHeld.x}, y: ${mHeld.y}, radius: 22, life: 1.0, alpha: 0.9, vx: 0, vy: 0, kind: 'cloud' },
                { x: 700, y: 500, radius: 22, life: 1.0, alpha: 0.9, vx: 0, vy: 0, kind: 'cloud' }
            );
            resolveInkCollisions([], 0);
        `, ctx);
        assert.strictEqual(mFloor.isInked, true, 'Resting floor mine must be inkable');
        assert.strictEqual(mHeld.isInked, true, 'Held mine must be inkable');
        assert.strictEqual(mProj.isInked, true, 'Projectile mine must be inkable');

        // 2. Verify ink holds ~4s then dissolves over 1s emitting 6 black droplets
        for (let i = 0; i < 76; i++) mFloor.update(0.05); // 3.8s -> still holding
        assert.strictEqual(mFloor.isInked, true, 'Ink should still be active before 4s hold completes');
        assert.strictEqual(mFloor.inkSlot.dissolveTimer, 0, 'Ink should not start dissolving before 4s');
        for (let i = 0; i < 30; i++) mFloor.update(0.05); // +1.5s -> fully dissolved
        assert.strictEqual(mFloor.isInked, false, 'Ink must clear after 4s hold + 1s dissolve');
        const dropletCount = vm.runInContext('bloodDroplets.length', ctx);
        assert.strictEqual(dropletCount, 6, `Ink dissolve must emit 6 black ink droplets like whales (got ${dropletCount})`);

        // 3. Verify purple/black ink splotch rendering & projectile blur/trail FX
        mProj.applyInk({ x: mProj.x, y: mProj.y + 10 });
        for (let i = 0; i < 6; i++) mProj.update(0.016);
        assert.strictEqual(mProj._trailActive, true, 'Fast projectile mine must record trail ring buffer');

        const fillColors = [];
        let circleCount = 0;
        const mockG = {
            _hasVectorContent: false, clear() {}, lineStyle() {},
            beginFill(col) { if (col !== undefined) fillColors.push(col); },
            endFill() {}, drawCircle() { circleCount++; }, drawEllipse() {},
            drawPolygon() {}, drawRoundedRect() {}, moveTo() {}, lineTo() {}
        };
        ctx.renderPixiGrabbableItems(mockG, { x: 0, y: 0 }, 1280, 720);
        assert(fillColors.includes(0x2e1065), 'Inked mine must render whale-parity dark purple rim (0x2e1065)');
        assert(fillColors.includes(0x060310), 'Inked mine must render whale-parity black-indigo core (0x060310)');
        assert(circleCount >= 25, `Inked fast projectile mine must render afterimages, trail & ink lobes (got ${circleCount} circles)`);

        log('[Test GM-13: PASS]');
    }

    // [Test GM-14: Basic White Outline, Silt/Scrape FX, Tusk Hits, Flipper Reach-Out, 30% Shorter Trail, Daze Radius, Teammate Immunity, Persistent Spawn Mode, Faster/Capped Charge & RSB Spawn]
    {
        const fs = require('fs');
        const path = require('path');
        const ctx = makeSandbox();
        vm.runInContext('grabbableItems.length = 0; entities.length = 0; obstacles.length = 0; siltParticles.length = 0;', ctx);

        // 1. 30% shorter trailing FX constants & max charge/speed constants
        const giSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'grabbable_items.js'), 'utf8');
        assert.ok(giSrc.includes('[12.6, 26.6, 42.0, 60.2]'), 'Afterimage distances must be 30% shorter than [18, 38, 60, 86]');
        assert.ok(giSrc.includes('_ITEM_HELD_TRAIL_MAX_LIFE = 0.131'), 'Held trail max life must be 30% shorter (~0.131s vs 0.187s)');
        assert.strictEqual((giSrc.match(/_drawSoftRadialHalo\(/g) || []).length, 1, 'Basic white outline must NOT call _drawSoftRadialHalo anywhere (only its unused definition may remain)');
        assert.strictEqual(ctx.ITEM_MAX_CHARGE, 0.80, 'ITEM_MAX_CHARGE must be 0.80 (20% lower than 1.0)');
        assert.strictEqual(ctx.ITEM_CHARGE_SPEED_MULT, 1.10, 'ITEM_CHARGE_SPEED_MULT must be 1.10 (10% faster)');

        // 2. Basic white outline only (no radiant halo circles)
        const mOutline = ctx.spawnMiniMine(300, 300);
        mOutline.outlineAlpha = 1.0;
        const fillLog = [];
        const mockG = {
            _hasVectorContent: false, clear() {}, lineStyle() {},
            beginFill(col, alp) { fillLog.push({ col, alp }); },
            endFill() {}, drawCircle() {}, drawEllipse() {}, drawPolygon() {},
            drawRoundedRect() {}, moveTo() {}, lineTo() {}
        };
        ctx.renderPixiGrabbableItems(mockG, { x: 0, y: 0 }, 1280, 720);
        assert.ok(fillLog.some(f => f.col === 0xffffff && f.alp === 1.0), 'Must draw crisp pure 0xffffff white outline');
        assert.ok(!fillLog.some(f => f.col === 0xfdfcf7 || f.col === 0xe0f2fe), 'Must NOT draw radiant glow halo fills');

        // 3. Silt FX on low fast roll
        let siltBursts = 0;
        vm.runInContext('siltDisturbanceEnabled = true;', ctx);
        ctx._origSpawnSilt = vm.runInContext('typeof spawnSiltBurst === "function" ? spawnSiltBurst : null', ctx);
        ctx._siltCounter = () => { siltBursts++; };
        vm.runInContext('spawnSiltBurst = function() { this._siltCounter(); };', ctx);
        const mSilt = ctx.spawnMiniMine(400, 400);
        mSilt.vx = 280; mSilt.vy = 0;
        for (let i = 0; i < 15; i++) mSilt.update(0.016);
        assert.ok(siltBursts >= 1, `Rolling mini mine must emit dodgeball-parity silt bursts (got ${siltBursts})`);

        // 4. Tusk hits deflect idle mine, emit scrape FX & arm projectile mine
        let scrapeCalls = 0;
        ctx._scrapeCounter = () => { scrapeCalls++; return true; };
        vm.runInContext('trySpawnTuskBallScrapeFX = function() { this._scrapeCounter(); return true; };', ctx);
        const attacker = makeWhale(ctx, 500, 500, 0);
        attacker.tuskLength = 80; attacker.vx = 360; attacker.isDashing = true;
        attacker.buildInitialSpine();
        const tusk = attacker.getTuskLine();
        const mTuskIdle = ctx.spawnMiniMine(tusk.tipX + 4, tusk.tipY);
        const preX = mTuskIdle.x;
        mTuskIdle.update(0.016);
        assert.ok(mTuskIdle.x > preX + 1 && mTuskIdle.vx > 0, 'Tusk must hit and knock idle Mini Mine');
        assert.ok(scrapeCalls >= 1, 'Tusk contact must trigger dodgeball-parity scrape FX');

        const mTuskProj = ctx.spawnMiniMine(tusk.tipX + 4, tusk.tipY + 120);
        attacker.y += 120; attacker.buildInitialSpine();
        mTuskProj.state = 'projectile'; mTuskProj.vx = -400; mTuskProj.vy = 0;
        mTuskProj.thrower = null;
        mTuskProj.update(0.016);
        assert.strictEqual(mTuskProj.isArmed, true, 'Hitting a projectile Mini Mine with a tusk must arm it');

        // 5. Energy bar charges 10% faster and caps at 0.80
        const carrier = makeWhale(ctx, 800, 800, 0);
        const mCh = ctx.spawnMiniMine(800, 830);
        mCh.grab(carrier);
        mCh.stepChargeState(1.0, true, false);
        assert.ok(Math.abs(mCh.spinCharge - 0.44) < 0.015, `Charge at 1.0s should be ~0.44 (10% faster than 0.40), got ${mCh.spinCharge}`);
        mCh.stepChargeState(1.5, true, false);
        assert.ok(Math.abs(mCh.spinCharge - 0.80) < 0.005, `Charge must cap at 0.80 (20% reduction), got ${mCh.spinCharge}`);

        // 6. Flipper reach-out toward activeGrabCandidate (RT/LMB prompt visible)
        vm.runInContext('entities.length = 0; grabbableItems.length = 0;', ctx);
        const reacher = makeWhale(ctx, 600, 600, 0);
        const rightFlip = ctx.getWhaleFlipperWorldPos(reacher, 'right');
        const mReach = ctx.spawnMiniMine(rightFlip.x + 25, rightFlip.y + 10);
        mReach.isGrabCandidate = true;
        mReach.promptAlpha = 1.0;
        ctx.activeGrabCandidate = mReach;
        vm.runInContext('globalThis.activeGrabCandidate = this.activeGrabCandidate;', ctx);
        reacher.finAngleRight = 1.57; reacher.finVelRight = 0;
        reacher.finAngleLeft = 1.57; reacher.finVelLeft = 0;
        for (let i = 0; i < 18; i++) reacher.updateFinPhysics(0.016);
        assert.ok(Math.abs(reacher.finAngleRight - 1.57) > 0.30, `Closest flipper (right) must reach out toward grab prompt (got ${reacher.finAngleRight})`);
        assert.ok(Math.abs(reacher.finAngleLeft - 1.57) < 0.22, `Far flipper (left) must stay near idle breathing range (got ${reacher.finAngleLeft})`);
        assert.ok(Math.abs(reacher.finAngleRight - 1.57) > Math.abs(reacher.finAngleLeft - 1.57) + 0.20, 'Closest flipper must move substantially more than far flipper');
        vm.runInContext('globalThis.activeGrabCandidate = null;', ctx);

        // 7. Explosion daze radius & teammate immunity
        vm.runInContext('entities.length = 0; grabbableItems.length = 0;', ctx);
        const thrower = ctx.makeNarwhal(true, 1000, 600, 'Thrower', 'PLAYER', false, 1);
        const teammate = ctx.makeNarwhal(false, 1080, 600, 'Mate', 'DEFAULT', false, 1);
        const enemyOuterNear = ctx.makeNarwhal(false, 1520, 600, 'EnemyNear', 'DEFAULT', false, 2); // 520px away: outside 476px blastRadius, inside 690px dazeRadius
        const enemyOuterFar = ctx.makeNarwhal(false, 1640, 600, 'EnemyFar', 'DEFAULT', false, 2);   // 640px away: farther inside 690px dazeRadius
        for (const w of [thrower, teammate, enemyOuterNear, enemyOuterFar]) {
            w.buildInitialSpine(); w.invulnTimer = 0; w.dazeValue = 0; w.vx = 0; w.vy = 0;
            ctx.entities.push(w);
        }
        const mBlast = ctx.spawnMiniMine(1000, 600);
        mBlast.thrower = thrower;
        mBlast.explode();
        assert.strictEqual(teammate.isDead, false, 'Teammate must survive teammate Mini Mine blast');
        assert.strictEqual(teammate.vx, 0, 'Teammate must receive zero knockback from teammate Mini Mine blast');
        assert.strictEqual(teammate.dazeValue || 0, 0, 'Teammate must receive zero daze from teammate Mini Mine blast');
        assert.strictEqual(enemyOuterNear.isDead, false, 'Outer-ring enemy must survive blast');
        assert.strictEqual(enemyOuterFar.isDead, false, 'Far outer-ring enemy must survive blast');
        assert.ok((enemyOuterNear.dazeValue || 0) > 0, `Outer-ring enemy inside dazeRadius must receive distance-scaled daze (got ${enemyOuterNear.dazeValue})`);
        assert.ok((enemyOuterNear.dazeValue || 0) > (enemyOuterFar.dazeValue || 0), `Closer outer-ring enemy (${enemyOuterNear.dazeValue}) must receive more daze than farther (${enemyOuterFar.dazeValue})`);

        // 8. Spawn mode stays active after placing mini mine (source check)
        const particlesSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'particles.js'), 'utf8');
        const mmBranch = particlesSrc.match(/else if \(placementEntityType === 'mini_mine'\)[\s\S]{0,200}/);
        assert.ok(mmBranch && !mmBranch[0].includes('isPlacementMode = false'), 'Spawning mini mine must NOT clear isPlacementMode');

        // 9. RSB (gamepad button 11) polls rsbJustPressed and spawns a mini mine near the player
        const inputSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'input.js'), 'utf8');
        assert.ok(inputSrc.includes('rsbJustPressed') && inputSrc.includes('pad, 11'), 'InputManager must poll RSB (button 11) as rsbJustPressed');
        const physSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'entities', 'narwhal_physics.js'), 'utf8');
        assert.ok(physSrc.includes('inp.rsbJustPressed') && physSrc.includes('spawnMiniMine('), 'Player update must spawn a mini mine on rsbJustPressed');

        // 10. Energy bar reaches full red (1.0 normalized UI fill) at 0.80 max mini mine energy cap (held & throw fadeout)
        assert.strictEqual(mCh.getMaxCharge(), 0.80, 'getMaxCharge() must return 0.80');
        const emSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'pixi', 'pixi_entity_manager.js'), 'utf8');
        assert.ok(emSrc.includes('getMaxCharge') && emSrc.includes('rawCharge / maxChargeCap'), 'Dodgeball/item energy gauge must normalize held/thrown mini mine charge to fill all the way to red (1.0)');
        const omSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'pixi', 'pixi_overlay_manager.js'), 'utf8');
        assert.ok(omSrc.includes('getMaxCharge') && omSrc.includes('rawItemCharge / maxItemCharge'), 'Split cursor charge spread must normalize mini mine charge to max spread');

        // Test actual _resolveDodgeballGaugeLayout math via mock PixiEntityManager instance
        const PixiEntityManager = require('../../js/pixi/pixi_entity_manager.js');
        const fakeMgr = Object.create(PixiEntityManager.prototype);
        const testCarrier = { x: 500, y: 500, angle: 0, dodgeballBarFade: 1.0, isDodgeballCharging: true, heldItem: mCh, lastDodgeballCharge: 0, lastThrownDodgeball: null, lastThrownItem: null };
        const heldLayout = fakeMgr._resolveDodgeballGaugeLayout(testCarrier);
        assert.ok(Math.abs(heldLayout.charge - 1.0) < 0.005, `Gauge layout charge must reach 1.0 (full red) when held mini mine is at 0.80 cap, got ${heldLayout.charge}`);
        // Also verify throw fadeout stays at 1.0 red
        assert.strictEqual(mCh.launch(), true, 'Max-charged mini mine should launch');
        assert.strictEqual(carrier.lastThrownDodgeball, null, 'Launching mini mine must clear lastThrownDodgeball so fadeout tracks mini mine');
        assert.strictEqual(carrier.lastThrownItem, mCh, 'Launching mini mine must store lastThrownItem');
        carrier.dodgeballBarFade = 0.8;
        const fadeLayout = fakeMgr._resolveDodgeballGaugeLayout(carrier);
        assert.ok(Math.abs(fadeLayout.charge - 1.0) < 0.005, `Fadeout gauge must stay at 1.0 (full red) for max-charged mini mine throw, got ${fadeLayout.charge}`);

        log('[Test GM-14: PASS]');
    }

    // [Test GM-15: Advanced AI Senses Armed Mini Mine & Swims/Dashes Away]
    {
        const ctx = makeSandbox();
        vm.runInContext('grabbableItems.length = 0; entities.length = 0; obstacles.length = 0; navalMines.length = 0;', ctx);

        const bot = ctx.makeNarwhal(false, 900, 600, 'AdvBot', 'DEFAULT', false, 2);
        bot.archetype = { id: 'DEFAULT' };
        bot.angle = Math.PI; // Facing directly toward mine at x=750
        bot.targetAngle = Math.PI;
        bot.invulnTimer = 0;
        bot.chargeMeter = 2.0;
        bot.aiState = 1;
        bot.aiTarget = { x: 700, y: 600 };
        bot.buildInitialSpine();
        ctx.entities.push(bot);

        // 1. Unarmed idle Mini Mine must NOT trigger evacuation or hemmed-in check
        const mMine = ctx.spawnMiniMine(750, 600);
        assert.strictEqual(bot.checkArmedMineEvacuation(0.016), false, 'Idle unarmed Mini Mine must NOT trigger evacuation');
        assert.strictEqual(bot._isEvacuatingMine, false, '_isEvacuatingMine must stay false for unarmed Mini Mine');
        const hemUnarmed = vm.runInContext('typeof DefaultAI !== "undefined" && typeof DefaultAI.isDangerouslyHemmedIn === "function"', ctx)
            ? ctx.DefaultAI.isDangerouslyHemmedIn(bot)
            : false;
        assert.strictEqual(hemUnarmed, false, 'Unarmed Mini Mine must NOT mark bot as hemmed in');

        // 2. Armed Mini Mine (with zero navalMines!) immediately triggers flee & away heading
        mMine.recessProngAndArm(0);
        assert.strictEqual(mMine.state, 'armed');
        assert.strictEqual(mMine.isArmed, true);

        const hemArmed = vm.runInContext('typeof DefaultAI !== "undefined" && typeof DefaultAI.isDangerouslyHemmedIn === "function"', ctx)
            ? ctx.DefaultAI.isDangerouslyHemmedIn(bot)
            : true;
        assert.strictEqual(hemArmed, true, 'Nearby armed Mini Mine must mark bot as dangerously hemmed in');

        bot.updateAI(0.016);
        assert.strictEqual(bot._isEvacuatingMine, true, 'Advanced AI must detect armed Mini Mine even with 0 navalMines');
        assert.strictEqual(bot.aiState, 2, 'Advanced AI must enter flee state (aiState = 2)');
        assert.strictEqual(bot.aiTarget, null, 'Advanced AI must clear aiTarget when evacuating armed Mini Mine');
        assert.ok(Math.abs(bot.targetAngle) < 0.25, `Target heading must point away (+X, ~0 rad) from mine at x=750, got ${bot.targetAngle}`);
        assert.ok(bot.isDashing || bot.vx > 0, 'Bot within critical proximity (<400px) with charges should dash/push away from armed Mini Mine');

        // 3. Stepping physics moves bot strictly away from the armed Mini Mine
        const startDist = Math.hypot(bot.x - mMine.x, bot.y - mMine.y);
        for (let i = 0; i < 12; i++) {
            bot.update(0.016);
            vm.runInContext('siltParticles.length = 0; bubbleParticles.length = 0;', ctx);
        }
        const endDist = Math.hypot(bot.x - mMine.x, bot.y - mMine.y);
        assert.ok(endDist > startDist + 40, `Advanced AI must swim/dash farther from armed Mini Mine (start=${startDist.toFixed(1)}, end=${endDist.toFixed(1)})`);

        log('[Test GM-15: PASS]');
    }

    // [Test GM-16: Dodgeball-Parity Scrape FX on All Obstacles, Mineral Deposits, Borders & Tusks]
    {
        const ctx = makeSandbox();
        vm.runInContext('grabbableItems.length = 0; entities.length = 0; obstacles.length = 0; mineralDeposits.length = 0;', ctx);

        const scrapeEvents = [];
        const pingEvents = [];
        ctx._logScrape = (x, y, ang, spd, spr) => { scrapeEvents.push({ x, y, ang, spd, spr }); };
        ctx._logPing = (x, y, kind, spd, opts) => { pingEvents.push({ x, y, kind, spd, opts }); };
        vm.runInContext(`
            spawnDodgeballScrapeFX = function(x, y, ang, spd, spr) { globalThis._logScrape(x, y, ang, spd, spr); };
            sfx.playDodgeballPingAt = function(x, y, kind, spd, opts) { globalThis._logPing(x, y, kind, spd, opts); };
        `, ctx);

        // 1. Circle obstacle scrape
        vm.runInContext('obstacles.push({ x: 500, y: 500, radius: 44 });', ctx);
        const mObs = ctx.spawnMiniMine(448, 500);
        mObs.state = 'projectile'; mObs.vx = 400; mObs.vy = 0;
        mObs.update(0.016);
        assert.ok(scrapeEvents.length === 1, `Obstacle impact must emit spawnDodgeballScrapeFX (got ${scrapeEvents.length})`);
        assert.ok(pingEvents.length === 1 && pingEvents[0].kind === 'wall', 'Obstacle impact must emit wall ping');

        // 2. OBB obstacle scrape
        vm.runInContext('obstacles.length = 0; obstacles.push({ x: 700, y: 500, resolveCircleCollision(px, py, pr) { return (px + pr > 680 && px - pr < 720 && py + pr > 450 && py - pr < 550) ? { nx: -1, ny: 0, overlap: (px + pr) - 680 } : null; } });', ctx);
        const mObb = ctx.spawnMiniMine(666, 500);
        mObb.state = 'projectile'; mObb.vx = 380; mObb.vy = 0;
        mObb.update(0.016);
        assert.ok(scrapeEvents.length === 2, `OBB obstacle impact must emit spawnDodgeballScrapeFX (got ${scrapeEvents.length})`);

        // 3. Mineral deposit scrape
        vm.runInContext('obstacles.length = 0; mineralDeposits.push({ x: 900, y: 500, radius: 36 });', ctx);
        const mMin = ctx.spawnMiniMine(856, 500);
        mMin.state = 'projectile'; mMin.vx = 360; mMin.vy = 0;
        mMin.update(0.016);
        assert.ok(scrapeEvents.length === 3, `Mineral deposit impact must emit spawnDodgeballScrapeFX (got ${scrapeEvents.length})`);

        // 4. Arena border scrape
        vm.runInContext('mineralDeposits.length = 0;', ctx);
        const mWall = ctx.spawnMiniMine(25, 500);
        mWall.state = 'projectile'; mWall.vx = -500; mWall.vy = 0;
        mWall.update(0.016);
        assert.ok(scrapeEvents.length === 4, `Arena border impact must emit spawnDodgeballScrapeFX (got ${scrapeEvents.length})`);
        assert.ok(pingEvents.length >= 4 && pingEvents[3].kind === 'wall', 'Arena border impact must emit wall ping');

        // 5. Fast-swimming (non-dashing) whale tusk scraping idle Mini Mine
        const swimmer = makeWhale(ctx, 500, 800, 0);
        swimmer.tuskLength = 75; swimmer.vx = 280; swimmer.vy = 0; swimmer.isDashing = false;
        swimmer.buildInitialSpine();
        const tLine = swimmer.getTuskLine();
        const mTuskIdle = ctx.spawnMiniMine(tLine.tipX + 4, tLine.tipY);
        mTuskIdle.update(0.016);
        assert.ok(scrapeEvents.length === 5, `Non-dashing fast whale tusk scrape on idle mine must emit spawnDodgeballScrapeFX (got ${scrapeEvents.length})`);
        assert.ok(pingEvents.some(p => p.kind === 'whale' && p.opts && p.opts.isTusk), 'Tusk scrape must emit isTusk ping');

        // 6. Projectile Mini Mine scraping stationary whale tusk
        const blocker = ctx.makeNarwhal(false, 1200, 800, 'Blocker', 'DEFAULT', false, 2);
        blocker.angle = Math.PI; blocker.tuskLength = 75; blocker.vx = 0; blocker.vy = 0; blocker.invulnTimer = 0;
        blocker.buildInitialSpine();
        ctx.entities.push(blocker);
        const bTusk = blocker.getTuskLine();
        const mTuskProj = ctx.spawnMiniMine(bTusk.tipX - 8, bTusk.tipY);
        mTuskProj.state = 'projectile'; mTuskProj.vx = 520; mTuskProj.vy = 0;
        mTuskProj.update(0.016);
        assert.ok(scrapeEvents.length === 6, `Projectile Mini Mine hitting tusk must emit spawnDodgeballScrapeFX (got ${scrapeEvents.length})`);

        log('[Test GM-16: PASS]');
    }

    // [Test GM-17: Gentle Uncharged Toss (Side or Front) & Matching Flipper Animations]
    {
        const ctx = makeSandbox();
        vm.runInContext('grabbableItems.length = 0; entities.length = 0; obstacles.length = 0;', ctx);

        const w = makeWhale(ctx, 700, 600, 0);
        let sawSide = false;
        let sawFront = false;
        for (let trial = 0; trial < 40 && (!sawSide || !sawFront); trial++) {
            const m = ctx.spawnMiniMine(700, 635);
            assert.strictEqual(m.grab(w), true);
            assert.strictEqual(m.spinCharge, 0);
            assert.strictEqual(m.releaseCharge(true), true, 'Uncharged toss should return true');
            assert.strictEqual(m.state, 'idle_world', 'Gentle uncharged toss must stay unarmed idle_world');
            assert.strictEqual(w.heldItem, null, 'Toss must clear whale.heldItem');
            assert.strictEqual(ctx._heldItemCursorVariantActive, false, 'Toss must restore normal cursor');

            const spd = Math.hypot(m.vx, m.vy);
            assert.ok(spd >= 180 && spd <= 310, `Gentle toss speed should be ~185-295 px/s, got ${spd.toFixed(1)}`);
            const ang = Math.atan2(m.vy, m.vx);

            if (w.heldItemThrowMode === 'toss_side') {
                sawSide = true;
                assert.ok(ang > 0.95 && ang < 1.60, `Right-flipper side toss should go outward to the right (+Y side), got ${ang.toFixed(2)} rad`);
                w.finAngleRight = 1.57; w.finVelRight = 0;
                let minAng = 1.57;
                for (let k = 0; k < 24; k++) { w.updateFinPhysics(0.016); if (w.finAngleRight < minAng) minAng = w.finAngleRight; }
                assert.ok(minAng < 1.32, `toss_side flipper should flick back/outward (peak min < 1.32), got ${minAng.toFixed(2)}`);
            } else if (w.heldItemThrowMode === 'toss_front') {
                sawFront = true;
                assert.ok(Math.abs(ang) < 0.45, `Front toss should go gently forward (~0 rad), got ${ang.toFixed(2)} rad`);
                w.finAngleRight = 1.57; w.finVelRight = 0;
                let maxAng = 1.57;
                for (let k = 0; k < 24; k++) { w.updateFinPhysics(0.016); if (w.finAngleRight > maxAng) maxAng = w.finAngleRight; }
                assert.ok(maxAng > 1.80 && maxAng < 2.25, `toss_front flipper should gently push forward (peak 1.80..2.25), got ${maxAng.toFixed(2)}`);
            } else {
                assert.fail(`Unexpected heldItemThrowMode: ${w.heldItemThrowMode}`);
            }
            m.isDead = true;
        }
        assert.ok(sawSide, 'Uncharged toss must sometimes toss gently to the side');
        assert.ok(sawFront, 'Uncharged toss must sometimes toss gently in front');

        // Charged throw still uses 'throw' mode & becomes projectile
        const mCh = ctx.spawnMiniMine(700, 635);
        mCh.grab(w);
        mCh.stepChargeState(0.8, true, false);
        assert.strictEqual(mCh.releaseCharge(true), true);
        assert.strictEqual(mCh.state, 'projectile');
        assert.strictEqual(w.heldItemThrowMode, 'throw');

        log('[Test GM-17: PASS]');
    }

    // [Test GM-18: Scared Reverse-Dash Eyes Near Armed Mini Mines]
    {
        const fs = require('fs');
        const path = require('path');
        const ctx = makeSandbox();
        vm.runInContext('grabbableItems.length = 0; entities.length = 0; obstacles.length = 0; navalMines.length = 0;', ctx);

        const nearWhale = makeWhale(ctx, 500, 500, 0);
        const farWhale = ctx.makeNarwhal(false, 1300, 500, 'FarWhale', 'DEFAULT', false, 2); // 800px away (> 600px scared radius)
        nearWhale.invulnTimer = 0; farWhale.invulnTimer = 0;
        nearWhale.buildInitialSpine(); farWhale.buildInitialSpine();
        ctx.entities.push(farWhale);

        // 1. Unarmed idle Mini Mine must NOT scare whales
        const m = ctx.spawnMiniMine(560, 500);
        for (let i = 0; i < 6; i++) ctx.updateGrabbableItems(0.032);
        assert.strictEqual(nearWhale.mineScaredProgress || 0, 0, 'Unarmed Mini Mine must NOT trigger scared eyes');
        assert.strictEqual(farWhale.mineScaredProgress || 0, 0, 'Far whale must stay calm');

        // 2. Armed Mini Mine ramps near whale to scared (1.0) while leaving dashTelegraphType untouched & far whale calm
        m.recessProngAndArm(0);
        for (let i = 0; i < 6; i++) ctx.updateGrabbableItems(0.032);
        assert.ok(nearWhale.mineScaredProgress > 0.9, `Near whale should reach full scared eyes near armed Mini Mine (got ${nearWhale.mineScaredProgress})`);
        assert.strictEqual(nearWhale.dashTelegraphType, 'none', 'mineScaredProgress must NOT clobber dashTelegraphType');
        assert.strictEqual(farWhale.mineScaredProgress || 0, 0, 'Whale beyond 600px must NOT show scared eyes');

        // 3. Moving far enough away smoothly relaxes scared eyes back to 0
        nearWhale.x = 1350;
        for (let i = 0; i < 12; i++) ctx.updateGrabbableItems(0.032);
        assert.strictEqual(nearWhale.mineScaredProgress, 0, 'Escaping beyond scared radius must relax scared eyes back to 0');

        // 4. Returning close to a still-armed mine triggers scared eyes again; exploding immediately calms surviving whales back to 0
        const m2 = ctx.spawnMiniMine(560, 500);
        m2.recessProngAndArm(0);
        nearWhale.x = 520;
        for (let i = 0; i < 6; i++) ctx.updateGrabbableItems(0.032);
        assert.ok(nearWhale.mineScaredProgress > 0.9, 'Returning near armed Mini Mine must re-trigger scared eyes');
        m2.explode();
        for (let i = 0; i < 12; i++) ctx.updateGrabbableItems(0.032);
        assert.strictEqual(nearWhale.mineScaredProgress, 0, 'Exploding Mini Mine must relax scared eyes back to 0');

        // 5. Renderer routes mineScaredProgress to exact reverse-dash scared eyes
        const detailsSrc = fs.readFileSync(path.join(__dirname, '..', '..', 'js', 'pixi', 'pixi_whale_details.js'), 'utf8');
        assert.ok(detailsSrc.includes('useMineScaredEye') && detailsSrc.includes("useMineScaredEye ? 'reverse' : rawTelType"),
            'pixi_whale_details.js must reuse reverse-dash scared eye expression for mineScaredProgress');

        log('[Test GM-18: PASS]');
    }

    console.log('ALL GRABBABLE ITEMS & MINI MINE TESTS PASSED (19/19)');
}

run();
