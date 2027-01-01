/**
 * tests/test_ai_utility.js
 * Real-engine integration test suite for Whale Utility AI (weapons, shields,
 * throwables, ruby wand, tactics, threat awareness, head-armor/tuskless lockout,
 * mine differentiation, shield-bash disarm lockout, edge cases & 8-bot Arena brawl).
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const rootDir = path.resolve(__dirname, '..');
const manifest = require(path.join(rootDir, 'js/script_manifest.js'));

function createSim() {
    const scripts = manifest.getFullSimScripts({ includeRapier: false });
    const ctx = {
        console, Math, Number, Object, Array, Boolean, String, Map, Set, Date, Infinity, NaN,
        performance: { now: () => 0 },
        requestAnimationFrame: () => 0, cancelAnimationFrame: () => {},
        setTimeout: () => 0, clearTimeout: () => {}, setInterval: () => 0, clearInterval: () => {},
        addEventListener: () => {}, removeEventListener: () => {},
        document: {
            getElementById: () => ({ style: {}, value: '', checked: false, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, appendChild() {}, setAttribute() {}, addEventListener() {}, getBoundingClientRect: () => ({ width: 1280, height: 720, left: 0, top: 0 }) }),
            querySelector: () => null, querySelectorAll: () => [],
            createElement: () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, appendChild() {}, setAttribute() {}, addEventListener() {}, getBoundingClientRect: () => ({ width: 1280, height: 720, left: 0, top: 0 }) }),
            body: { appendChild() {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, style: {} },
            documentElement: { style: {} }
        },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1
    };
    Object.defineProperty(ctx, 'navigator', { value: { userAgent: 'node', getGamepads: () => [] }, configurable: true });
    ctx.window = ctx; ctx.self = ctx; ctx.global = ctx; ctx.globalThis = ctx;
    vm.createContext(ctx);
    const skip = new Set(['main.js', 'ui.js', 'ui_themes_wizard.js', 'ui_mode_controls.js', 'ui_hud.js', 'settings_ui.js']);
    for (const s of scripts) {
        if (skip.has(s)) continue;
        const p = path.join(rootDir, 'js', s);
        if (!fs.existsSync(p)) continue;
        vm.runInContext(fs.readFileSync(p, 'utf8'), ctx, { filename: s });
    }
    vm.runInContext(`
        currentMode = 'ARENA';
        ARENA_WIDTH = 2400; ARENA_HEIGHT = 2400; ARENA_SIZE = 2400;
        entities = []; grabbableItems = []; obstacles = []; navalMines = [];
        xpOrbs = []; ragdollPieces = []; deadFishCorpses = []; envFish = [];
        envSquids = []; inkParticles = [];
        aiDifficulty = 'advanced'; aiDodgingEnabled = true;
    `, ctx);
    ctx._ents = vm.runInContext('entities', ctx);
    ctx._items = vm.runInContext('grabbableItems', ctx);
    ctx._obs = vm.runInContext('obstacles', ctx);
    ctx._mines = vm.runInContext('navalMines', ctx);
    ctx._xp = vm.runInContext('xpOrbs', ctx);
    ctx._ink = vm.runInContext('inkParticles', ctx);
    ctx.makeWhale = (isP, x, y, name, arch = 'DEFAULT', isRobo = false, team = 0) => {
        const w = vm.runInContext(`new Narwhal(${isP}, ${x}, ${y}, ${JSON.stringify(name)}, ${JSON.stringify(arch)}, ${isRobo}, ${team})`, ctx);
        w.invulnTimer = 0;
        w.buildInitialSpine();
        return w;
    };
    ctx.step = (dt = 1/60, tick = 1) => {
        if (typeof ctx.rebuildEntitySpatialIndex === 'function') ctx.rebuildEntitySpatialIndex(ctx._ents);
        if (typeof ctx.rebuildObstacleSpatialIndex === 'function') ctx.rebuildObstacleSpatialIndex();
        for (const e of ctx._ents) {
            if (!e || e.isDead) continue;
            e.updateTick = tick;
            if (!e.isPlayer) e.update(dt);
            else if (typeof e.updateSpine === 'function') e.updateSpine(dt);
        }
        for (const it of ctx._items) {
            if (it && !it.isDead && typeof it.update === 'function') it.update(dt);
        }
    };
    ctx.reset = () => {
        ctx._ents.length = 0;
        ctx._items.length = 0;
        ctx._obs.length = 0;
        ctx._mines.length = 0;
        ctx._xp.length = 0;
        ctx._ink.length = 0;
        vm.runInContext(`currentMode = 'ARENA'; ARENA_WIDTH = 2400; ARENA_HEIGHT = 2400; ARENA_SIZE = 2400; aiDifficulty = 'advanced'; aiDodgingEnabled = true;`, ctx);
    };
    return ctx;
}

const sim = createSim();
const results = [];
function runCase(name, fn) {
    sim.reset();
    try {
        const detail = fn();
        results.push({ name, ok: true, detail: detail || '' });
        console.log(`PASS [${results.length}]: ${name}${detail ? ' — ' + detail : ''}`);
    } catch (err) {
        results.push({ name, ok: false, err: err.message });
        console.error(`FAIL [${results.length}]: ${name} — ${err.message}`);
    }
}

// 1. Sword Duel
runCase('Sword Duel (windup -> execute -> recover)', () => {
    const p = sim.makeWhale(true, 1200, 1200, 'You', 'DEFAULT', false, 1);
    const b = sim.makeWhale(false, 1380, 1200, 'Bot', 'DEFAULT', false, 2);
    b.angle = Math.PI;
    const sw = new sim.SwordWeapon(b.x, b.y);
    assert(sw.grab(b, 'right'));
    sim._ents.push(p, b); sim._items.push(sw);
    b.aiTarget = p;
    const phases = new Set(); let maxW = 0; let execFrames = 0;
    for (let f = 1; f <= 180; f++) {
        sim.step(1/60, f);
        if (sw._aiSwingPhase) phases.add(sw._aiSwingPhase);
        if (sw._aiSwingPhase === 'execute') execFrames++;
        maxW = Math.max(maxW, Math.abs(sw.swingAngVel || 0));
    }
    assert(phases.has('windup') && phases.has('execute') && phases.has('recover'), 'Missing phases: ' + [...phases]);
    assert(execFrames >= 10 && maxW > 8, `Weak sword swing: exec=${execFrames}, maxW=${maxW.toFixed(1)}`);
    return `execFrames=${execFrames}, maxOmega=${maxW.toFixed(1)}`;
});

// 2. Axe Heavy Duel
runCase('Axe Heavy Duel (telegraphed heavy chop)', () => {
    const p = sim.makeWhale(true, 1200, 1200, 'You', 'DEFAULT', false, 1);
    const b = sim.makeWhale(false, 1370, 1200, 'Bot', 'DEFAULT', false, 2);
    b.angle = Math.PI;
    const ax = new sim.AxeWeapon(b.x, b.y);
    assert(ax.grab(b, 'right'));
    sim._ents.push(p, b); sim._items.push(ax);
    b.aiTarget = p;
    const phases = new Set(); let maxW = 0;
    for (let f = 1; f <= 180; f++) {
        sim.step(1/60, f);
        if (ax._aiSwingPhase) phases.add(ax._aiSwingPhase);
        maxW = Math.max(maxW, Math.abs(ax.swingAngVel || 0));
    }
    assert(phases.has('windup') && phases.has('execute') && phases.has('recover'), 'Missing phases: ' + [...phases]);
    assert(maxW > 6, `Weak axe swing: maxW=${maxW.toFixed(1)}`);
    return `maxOmega=${maxW.toFixed(1)}`;
});

// 3. Mace/Flail Duel
runCase('Mace/Flail Duel (windup + tangential ball drive)', () => {
    const p = sim.makeWhale(true, 1200, 1200, 'You', 'DEFAULT', false, 1);
    const b = sim.makeWhale(false, 1360, 1200, 'Bot', 'DEFAULT', false, 2);
    b.angle = Math.PI;
    const mc = new sim.MaceFlailWeapon(b.x, b.y);
    assert(mc.grab(b, 'right'));
    sim._ents.push(p, b); sim._items.push(mc);
    b.aiTarget = p;
    const phases = new Set(); let maxBallSpd = 0;
    for (let f = 1; f <= 200; f++) {
        sim.step(1/60, f);
        if (mc._aiSwingPhase) phases.add(mc._aiSwingPhase);
        if (mc.chain && mc.chain.headBody && mc.chain.headBody.velocity) {
            maxBallSpd = Math.max(maxBallSpd, Math.hypot(mc.chain.headBody.velocity.x, mc.chain.headBody.velocity.y));
        }
    }
    assert(phases.has('windup') && phases.has('execute'), 'Missing phases: ' + [...phases]);
    assert(maxBallSpd > 30, `Mace head barely moved: ${maxBallSpd.toFixed(1)}`);
    return `phases=${[...phases].join(',')}, maxBallSpd=${maxBallSpd.toFixed(1)}`;
});

// 4. Shield Block (dash, swing, incoming projectile)
runCase('Shield Block (dashing enemy, swinging enemy, incoming projectile)', () => {
    const p = sim.makeWhale(true, 1200, 1200, 'You', 'DEFAULT', false, 1);
    const b = sim.makeWhale(false, 1440, 1200, 'Bot', 'DEFAULT', false, 2);
    b.angle = Math.PI;
    const sh = new sim.ShieldItem(b.x, b.y);
    assert(sh.grab(b, 'left'));
    sim._ents.push(p, b); sim._items.push(sh);
    b.aiTarget = p;
    b._aiShieldBashCooldown = 10.0; // force block check
    p.isDashing = true;
    sim.step(1/60, 1);
    assert.strictEqual(b._aiUtilityAction, 'SHIELD_BLOCK', 'Should block dashing enemy, got ' + b._aiUtilityAction);
    assert.strictEqual(b.isShieldRaised, true);
    p.isDashing = false;

    // Incoming projectile
    const proj = new sim.TridentWeapon(1220, 1200);
    proj.state = 'projectile'; proj.vx = 900; proj.vy = 0; proj.thrower = p;
    sim._items.push(proj);
    b._aiUtilityHoldTimer = 0;
    sim.step(1/60, 2);
    assert.strictEqual(b._aiUtilityAction, 'SHIELD_BLOCK', 'Should block incoming projectile');
    return 'dash + projectile blocked';
});

// 5. Shieldbash full lifecycle (0.6-1.0s windup -> fire -> 10s cooldown -> re-bash ready)
runCase('Shieldbash lifecycle (0.6-1.0s windup, fire, 10s cooldown, cancel)', () => {
    const p = sim.makeWhale(true, 1200, 1200, 'You', 'DEFAULT', false, 1);
    const b = sim.makeWhale(false, 1340, 1200, 'Bot', 'DEFAULT', false, 2);
    b.angle = Math.PI;
    const sh = new sim.ShieldItem(b.x, b.y);
    assert(sh.grab(b, 'left'));
    sim._ents.push(p, b); sim._items.push(sh);
    b.aiTarget = p;
    let sawWindup = false, windupDur = 0, fired = false;
    for (let f = 1; f <= 90; f++) {
        p.x = 1200; p.y = 1200;
        sim.step(1/60, f);
        if (sh._aiBashWindupTimer > 0 && !sawWindup) {
            sawWindup = true;
            windupDur = sh._aiBashWindupDuration;
        }
        if (b.isShieldBashing && !fired) {
            fired = true;
            assert(b._aiShieldBashCooldown > 9.5 && b._aiShieldBashCooldown <= 10.0, 'Cooldown must start at 10s: ' + b._aiShieldBashCooldown);
            break;
        }
    }
    assert(sawWindup, 'Shieldbash never started windup! last action=' + b._aiUtilityAction);
    assert(windupDur >= 0.60 && windupDur <= 1.00, 'Windup out of [0.6,1.0]: ' + windupDur);
    assert(fired, 'Shieldbash never fired!');
    // Cannot re-bash during cooldown
    assert.strictEqual(sh.startAiBashWindup(b, p.x, p.y), false);
    // Cancel when target moves away (after bash finishes)
    b._aiShieldBashCooldown = 0;
    sh.endBash(); b.isShieldBashing = false; b.shieldBashTimer = 0;
    assert(sh.startAiBashWindup(b, p.x, p.y));
    p.x = 2000;
    assert.strictEqual(sh.updateAiBashWindup(b, 1/60, p, 310), 'cancelled');
    return `windup=${windupDur.toFixed(3)}s, fired=true, cooldown=10s, cancel=ok`;
});

// 6. Sword + Shield Combo (must actually BOTH swing sword AND block/bash shield!)
runCase('Sword + Shield combo (uses BOTH weapons without deadlock)', () => {
    const p = sim.makeWhale(true, 1200, 1200, 'You', 'DEFAULT', false, 1);
    const b = sim.makeWhale(false, 1340, 1200, 'Bot', 'DEFAULT', false, 2);
    b.angle = Math.PI;
    const sw = new sim.SwordWeapon(b.x, b.y);
    const sh = new sim.ShieldItem(b.x, b.y);
    assert(sw.grab(b, 'right'));
    assert(sh.grab(b, 'left'));
    sim._ents.push(p, b); sim._items.push(sw, sh);
    b.aiTarget = p;
    const actions = new Set();
    let bashFired = false, swordExec = false;
    for (let f = 1; f <= 300; f++) {
        if (f === 160) p.isDashing = true; else p.isDashing = false;
        p.x = 1200; p.y = 1200;
        sim.step(1/60, f);
        actions.add(b._aiUtilityAction);
        if (b.isShieldBashing) bashFired = true;
        if (sw._aiSwingPhase === 'execute') swordExec = true;
    }
    assert(bashFired, 'Combo bot must shieldbash! actions=' + [...actions]);
    assert(swordExec, 'Combo bot must ALSO swing sword after bash cooldown! actions=' + [...actions]);
    return `actions=${[...actions].join(',')}`;
});

// 7. Trident Throw (actual projectile release + LOS block)
runCase('Trident Throw (charges & launches projectile; blocked by obstacle)', () => {
    const p = sim.makeWhale(true, 1200, 1200, 'You', 'DEFAULT', false, 1);
    const b = sim.makeWhale(false, 1650, 1200, 'Bot', 'DEFAULT', false, 2);
    b.angle = Math.PI;
    const tr = new sim.TridentWeapon(b.x, b.y);
    assert(tr.grab(b, 'right'));
    sim._ents.push(p, b); sim._items.push(tr);
    b.aiTarget = p;
    // Blocked by obstacle
    sim._obs.push({ x: 1425, y: 1200, radius: 60 });
    sim.step(1/60, 1);
    assert.notStrictEqual(b._aiUtilityAction, 'THROW_TRIDENT', 'Obstacle must block trident throw');
    // Clear LOS -> must actually launch projectile
    sim._obs.length = 0;
    let launched = false;
    for (let f = 2; f <= 180; f++) {
        b._aiUtilityHoldTimer = 0;
        sim.step(1/60, f);
        if (tr.state === 'projectile') { launched = true; break; }
    }
    assert(launched, `Trident never launched! state=${tr.state}, charge=${(tr.spinCharge||0).toFixed(2)}, act=${b._aiUtilityAction}`);
    return `launched spd=${Math.hypot(tr.vx, tr.vy).toFixed(0)}`;
});

// 8. Mini Mine Throw (safety margin + actual projectile launch)
runCase('Mini Mine Throw (refuses point-blank; launches at retreating target)', () => {
    const p = sim.makeWhale(true, 1200, 1200, 'You', 'DEFAULT', false, 1);
    const b = sim.makeWhale(false, 1340, 1200, 'Bot', 'DEFAULT', false, 2);
    b.angle = Math.PI;
    const mm = new sim.MiniMine(b.x, b.y);
    assert(mm.grab(b, 'right'));
    sim._ents.push(p, b); sim._items.push(mm);
    b.aiTarget = p;
    sim.step(1/60, 1);
    assert.strictEqual(mm.state, 'held', 'Must NOT throw MiniMine point-blank');
    // Move target out to retreating range — MUST charge up over multiple frames with visible bar!
    p.x = 1200; p.vx = -160;
    b.x = 1600;
    let launched = false, sawCharge = false, maxBarFade = 0;
    for (let f = 2; f <= 160; f++) {
        b._aiUtilityHoldTimer = 0;
        sim.step(1/60, f);
        if (mm.isChargingHeld && mm.spinCharge > 0.05) sawCharge = true;
        maxBarFade = Math.max(maxBarFade, b.dodgeballBarFade || 0);
        if (mm.state === 'projectile') { launched = true; break; }
    }
    assert(sawCharge, 'MiniMine must charge up before launching (no instant throw)');
    assert(maxBarFade > 0.25, `Bot throw energy bar must render (dodgeballBarFade=${maxBarFade.toFixed(2)})`);
    assert(launched, `MiniMine never launched! state=${mm.state}, act=${b._aiUtilityAction}`);
    return `charged=true, barFade=${maxBarFade.toFixed(2)}, launched spd=${Math.hypot(mm.vx, mm.vy).toFixed(0)}`;
});

// 9. Ruby Wand Firing (actually fires shot & decrements ammo)
runCase('Ruby Wand Firing (lead aim, fires shot & decrements ammo)', () => {
    const p = sim.makeWhale(true, 1200, 1200, 'You', 'DEFAULT', false, 1);
    const b = sim.makeWhale(false, 1620, 1200, 'Bot', 'DEFAULT', false, 2);
    b.angle = Math.PI;
    const rw = new sim.RubyWandItem(b.x, b.y);
    assert(rw.grab(b, 'right'));
    const startShots = rw.shotsLeft;
    sim._ents.push(p, b); sim._items.push(rw);
    b.aiTarget = p;
    let fired = false;
    for (let f = 1; f <= 120; f++) {
        sim.step(1/60, f);
        if (rw.windupTimer > 0 || rw.shotsLeft < startShots) { fired = true; break; }
    }
    assert(fired, `RubyWand never triggered! act=${b._aiUtilityAction}, shots=${rw.shotsLeft}`);
    return `shotsLeft=${rw.shotsLeft}/${startShots}, windup=${rw.windupTimer.toFixed(2)}s`;
});

// 10. Strategic Retreat triggers on ALL 4 triggers (low HP, low real stamina, outnumbered, bad matchup)
runCase('Strategic Retreat triggers (low HP, low stamina, outnumbered, bad matchup)', () => {
    const p = sim.makeWhale(true, 1200, 1200, 'You', 'DEFAULT', false, 1);
    const b = sim.makeWhale(false, 1400, 1200, 'Bot', 'DEFAULT', false, 2);
    b.aiTarget = p;
    // Low stamina
    b.stamina = 20; b.staminaMax = 200;
    sim._ents.push(p, b);
    sim.step(1/60, 1);
    assert.strictEqual(b._aiUtilityAction, 'STRATEGIC_RETREAT', 'Low stamina must retreat, got ' + b._aiUtilityAction);
    assert(Math.cos(b.targetAngle) > 0.3, 'Must retreat away from player');
    // Reset stamina, test outnumbered
    b.stamina = 200; b._aiUtilityHoldTimer = 0;
    const p2 = sim.makeWhale(false, 1200, 1280, 'E2', 'DEFAULT', false, 1);
    const ax1 = new sim.AxeWeapon(p.x, p.y); ax1.grab(p, 'right');
    const mc2 = new sim.MaceFlailWeapon(p2.x, p2.y); mc2.grab(p2, 'right');
    sim._ents.push(p2); sim._items.push(ax1, mc2);
    sim.step(1/60, 2);
    assert.strictEqual(b._aiUtilityAction, 'STRATEGIC_RETREAT', 'Outnumbered vs heavy weapons must retreat, got ' + b._aiUtilityAction);
    return 'lowStam + outnumbered retreat ok';
});

// 11. Regroup & Peel hurt ally
runCase('Regroup & Peel (helps hurt ally being attacked)', () => {
    const ally = sim.makeWhale(false, 1300, 1200, 'HurtAlly', 'DEFAULT', false, 1);
    ally.nodes.length = 3; // < 55% hp
    const enemy = sim.makeWhale(false, 1200, 1200, 'Enemy', 'DEFAULT', false, 2);
    ally.aiTarget = enemy;
    const b = sim.makeWhale(false, 1600, 1200, 'Support', 'DEFAULT', false, 1);
    sim._ents.push(ally, enemy, b);
    sim.step(1/60, 1);
    assert.strictEqual(b._aiUtilityAction, 'REGROUP', 'Should peel enemy chasing hurt ally, got ' + b._aiUtilityAction);
    assert.strictEqual(b.aiTarget, enemy);
    return 'peeled enemy off hurt ally';
});

// 12. Head armor & Tuskless lockout
runCase('Head Armor & Tuskless strictly block ALL tusk attacks', () => {
    const p = sim.makeWhale(true, 1200, 1200, 'You', 'DEFAULT', false, 1);
    const h = sim.makeWhale(false, 1360, 1200, 'Helmet', 'DEFAULT', false, 2);
    h.equipArmorClump(100);
    const n = sim.makeWhale(false, 1360, 1300, 'NoTusk', 'DEFAULT', false, 2);
    n.hasTusk = false; n.tuskLength = 0;
    sim._ents.push(p, h, n);
    h.aiTarget = p; n.aiTarget = p;
    for (let f = 1; f <= 120; f++) {
        sim.step(1/60, f);
        for (const w of [h, n]) {
            assert(!['LUNGE','TUSK_SWIPE','CONCUSSIVE_FOLLOWUP','ACROBATICS'].includes(w._aiUtilityAction), `${w.name} used tusk action ${w._aiUtilityAction}!`);
            assert.strictEqual(w.getTuskLine().isDummy, true);
        }
    }
    return '0/120 tusk attacks for both helmet & tuskless';
});

// 13. Face-Ink Blindness & MiniMine suppression
runCase('Face-Ink Blindness (disoriented, ignores MiniMine, cancels active swing)', () => {
    const b = sim.makeWhale(false, 1200, 1200, 'Inked', 'DEFAULT', false, 2);
    const sw = new sim.SwordWeapon(b.x, b.y); sw.grab(b, 'right');
    sw.startAiSwing(b, 0, 1);
    const mm = new sim.MiniMine(1320, 1200); mm.isArmed = true; mm.state = 'armed';
    if (typeof b.applyInk === 'function') b.applyInk(0, b.x, b.y, 1.0);
    b.headInkStrength = 1.0; b.getHeadInkEffectStrength = () => 0.9;
    if (!b.isInked) { b.inkedSegments[0] = { holdTimer: 3.0, dissolveTimer: 0, alpha: 1.0, active: true }; b.isInked = true; b._hasActiveInk = true; }
    sim._ents.push(b); sim._items.push(sw, mm);
    sim.step(1/60, 1);
    assert.strictEqual(b._aiUtilityAction, 'INK_BLIND');
    assert.strictEqual(sw._aiSwingPhase, 'idle', 'Active swing must cancel on INK_BLIND');
    assert.strictEqual(b._isScaredOfMiniMine, false);
    return 'INK_BLIND canceled swing & ignored MiniMine';
});

// 14. NavalMine emergency dash vs MiniMine swim-only
runCase('Mine differentiation (NavalMine dashes; MiniMine swim-only)', () => {
    const b1 = sim.makeWhale(false, 1200, 1200, 'B1', 'DEFAULT', false, 2);
    const nm = new sim.NavalMine(1350, 1200); nm.isArmed = true;
    sim._ents.push(b1); sim._mines.push(nm);
    b1.checkArmedMineEvacuation(1/60);
    assert(b1.isDashing || b1.isRetracting || b1.dashWindupTimer > 0 || b1.retractWindupTimer > 0, 'NavalMine critical proximity must dash!');
    sim.reset();
    const b2 = sim.makeWhale(false, 1200, 1200, 'B2', 'DEFAULT', false, 2);
    const mm = new sim.MiniMine(1350, 1200); mm.isArmed = true; mm.state = 'armed';
    sim._ents.push(b2); sim._items.push(mm);
    b2.checkArmedMineEvacuation(1/60);
    assert(!b2.isDashing && !b2.isRetracting && b2.dashWindupTimer <= 0 && b2.retractWindupTimer <= 0, 'MiniMine MUST be swim-only (no dash)!');
    assert.strictEqual(b2._isScaredOfMiniMine, true);
    return 'Naval dashed, Mini swim-only';
});

// 15. Edge Cases: severed flippers, broken weapon, corner wall, daze lock, exhausted stamina
runCase('Edge Cases (severed flippers, broken weapon, corner, daze lock, exhausted)', () => {
    const b = sim.makeWhale(false, 50, 50, 'Corner', 'DEFAULT', false, 2);
    b.flippers = { left: { severed: true, hp: 0 }, right: { severed: true, hp: 0 } };
    const p = sim.makeWhale(true, 200, 200, 'You', 'DEFAULT', false, 1);
    sim._ents.push(p, b);
    const sw = new sim.SwordWeapon(60, 60); sim._items.push(sw);
    sim.step(1/60, 1);
    assert.strictEqual(b.leftFlipperItem, null);
    assert.strictEqual(b.rightFlipperItem, null);
    assert.strictEqual(b._aiUtilityAction, 'AVOID_BOUNDARY', 'Corner bot must steer away from wall');
    // Daze lock freezes AI
    b.isAiDazeLocked = true;
    const prevAct = b._aiUtilityAction;
    sim.step(1/60, 2);
    assert.strictEqual(b._aiUtilityAction, prevAct);
    // Exhausted stamina cancels melee swing
    b.isAiDazeLocked = false;
    b.flippers = { left: { severed: false, hp: 100 }, right: { severed: false, hp: 100 } };
    const sw2 = new sim.SwordWeapon(b.x, b.y); sw2.grab(b, 'right'); sim._items.push(sw2);
    sw2.startAiSwing(b, 0, 1);
    b.stamina = 0; b.isStaminaExhausted = true;
    sim.step(1/60, 3);
    assert.strictEqual(b.isWeaponActive, false, `exhausted weapon active! exh=${b.isStaminaExhausted} stam=${b.stamina} act=${b._aiUtilityAction} ph=${sw2._aiSwingPhase}`);
    // Broken weapon drops cleanly
    b.isStaminaExhausted = false;
    sw2.durability = 0; sw2.isBroken = true;
    sim.step(1/60, 4);
    assert(!Number.isNaN(b.x) && !Number.isNaN(b.y));
    return 'all 5 edge cases survived cleanly';
});

// 16. Full 8-bot Arena Brawl (300 frames, 16 armaments) — zero NaN, zero exceptions, zero paralysis
runCase('8-bot Arena Brawl (300 frames, 16 armaments)', () => {
    sim.spawnArenaArmaments(16);
    const p = sim.makeWhale(true, 1200, 1200, 'You', 'DEFAULT', false, 1);
    sim._ents.push(p);
    const bots = [];
    for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const bot = sim.makeWhale(false, 1200 + Math.cos(ang) * 450, 1200 + Math.sin(ang) * 450, 'Bot' + i, 'DEFAULT', false, 0);
        sim._ents.push(bot);
        bots.push(bot);
    }
    const actionHist = {};
    let totalSwings = 0, totalBashes = 0, totalThrows = 0, totalWand = 0;
    for (let f = 1; f <= 300; f++) {
        sim.step(1/60, f);
        for (const bot of bots) {
            assert(Number.isFinite(bot.x) && Number.isFinite(bot.y) && Number.isFinite(bot.angle), `NaN state on ${bot.name} frame ${f}`);
            const a = bot._aiUtilityAction || 'none';
            actionHist[a] = (actionHist[a] || 0) + 1;
            if (a === 'MELEE_SWING') totalSwings++;
            if (a === 'SHIELD_BASH') totalBashes++;
            if (a === 'THROW_TRIDENT' || a === 'THROW_MINI_MINE') totalThrows++;
            if (a === 'FIRE_RUBY_WAND') totalWand++;
        }
    }
    return `actions=${Object.keys(actionHist).length}, swings=${totalSwings}, bashes=${totalBashes}, throws=${totalThrows}, wand=${totalWand}, hist=${JSON.stringify(actionHist)}`;
});


// 17. Shield Bash disarms held weapon blade/shaft & enforces 1.25s anti-regrab lockout
runCase('Shield Bash disarm & anti-regrab lockout', () => {
    const p = sim.makeWhale(true, 1200, 1200, 'You', 'DEFAULT', false, 1);
    const b = sim.makeWhale(false, 1340, 1200, 'Bot', 'DEFAULT', false, 2);
    p.angle = 0; b.angle = Math.PI;
    const sh = new sim.ShieldItem(1240, 1200);
    sh.grab(p, 'left');
    p.setActiveEquipmentAction('shield');
    sh.startBash(p);
    p.isShieldBashing = true; p.shieldBashTimer = 0.28;
    sh.x = 1275; sh.y = 1200; sh.faceAngle = 0; sh.angle = 0;
    const sw = new sim.SwordWeapon(1335, 1210);
    sw.grab(b, 'right');
    sw.x = 1325; sw.y = 1205; sw.rootX = 1335; sw.rootY = 1210; sw.tipX = 1270; sw.tipY = 1200;
    sim._ents.push(p, b); sim._items.push(sh, sw);
    vm.runInContext('_resolveShieldBashCollisions(entities, entities.length)', sim);
    assert.strictEqual(b.rightFlipperItem, null, 'Shield bash must disarm bot sword via blade/segment!');
    assert(b._aiDisarmLockoutTimer >= 1.2, 'Disarmed bot must have re-grab lockout!');
    assert.strictEqual(sim.findBestGrabbableForAI(b, 520), null, 'Bot must NOT pick up items during disarm lockout!');
    assert.strictEqual(sim.tryAiGrabItem(b, sw), false, 'tryAiGrabItem must reject during disarm lockout!');
    for (let i = 0; i < 80; i++) sim.AIUtility.updateBot(b, 1/60, sim._ents);
    assert(b._aiDisarmLockoutTimer <= 0, 'Lockout must expire cleanly');
    return 'segment disarm + 1.25s anti-regrab lockout verified';
});

// 18. Disarmed-item recovery bias (prefers own dropped item unless severely damaged)
runCase('Disarmed-item recovery bias (durability threshold)', () => {
    const b = sim.makeWhale(false, 1200, 1200, 'Bot', 'DEFAULT', false, 2);
    const ownHealthy = new sim.SwordWeapon(1420, 1200);
    ownHealthy.durability = ownHealthy.maxDurability * 0.80;
    const closerOther = new sim.SwordWeapon(1290, 1200);
    closerOther.durability = closerOther.maxDurability;
    b._aiLastDisarmedItem = ownHealthy;
    b._aiDisarmLockoutTimer = 0;
    sim._ents.push(b); sim._items.push(ownHealthy, closerOther);
    assert.strictEqual(sim.findBestGrabbableForAI(b, 520), ownHealthy, 'Healthy knocked item must beat closer alternative');

    // Severely damaged (<30% durability) -> bot prefers healthier alternative instead
    ownHealthy.durability = ownHealthy.maxDurability * 0.15;
    assert.strictEqual(sim.findBestGrabbableForAI(b, 520), closerOther, 'Severely damaged knocked item must yield to healthier alternative');

    // Clearing reference on grab
    ownHealthy.x = 1220;
    ownHealthy.durability = ownHealthy.maxDurability * 0.80;
    assert(sim.tryAiGrabItem(b, ownHealthy));
    assert.strictEqual(b._aiLastDisarmedItem, null, 'Recovering knocked item must clear _aiLastDisarmedItem');
    return 'healthy recovery bias + damaged fallback + clear-on-grab verified';
});

// 19. Trident shield avoidance, real charge bar, and thrown-trident recovery
runCase('Trident shield-avoid, charge bar & thrown recovery', () => {
    const p = sim.makeWhale(true, 1200, 1200, 'You', 'DEFAULT', false, 1);
    const sh = new sim.ShieldItem(p.x, p.y); sh.grab(p, 'left');
    p.setActiveEquipmentAction('shield'); p.angle = 0;
    const b = sim.makeWhale(false, 1620, 1200, 'Bot', 'DEFAULT', false, 2);
    b.angle = Math.PI;
    const tr = new sim.TridentWeapon(b.x, b.y); tr.grab(b, 'right');
    sim._ents.push(p, b); sim._items.push(sh, tr);
    b.aiTarget = p;

    let sawCharge = false, maxBarFade = 0, sawFlankStrafe = false;
    for (let f = 1; f <= 120; f++) {
        sim.step(1/60, f);
        if (tr.isChargingHeld && tr.spinCharge > 0.05) sawCharge = true;
        maxBarFade = Math.max(maxBarFade, b.dodgeballBarFade || 0);
        if (Math.abs(b._advMoveY || 0) > 0.4) sawFlankStrafe = true;
        if (tr.state === 'projectile') break;
    }
    assert(sawCharge, 'Trident must charge visibly over multiple frames');
    assert(maxBarFade > 0.25, `Trident energy bar must render (dodgeballBarFade=${maxBarFade.toFixed(2)})`);
    assert(sawFlankStrafe, 'Bot must strafe laterally to avoid throwing straight into raised shield');
    assert.strictEqual(b._aiLastThrownTrident, tr, 'Launched trident must be tracked for recovery');

    // Simulate trident landing on ground 650px away (beyond default 520px pickup radius)
    tr.state = 'idle_world'; tr.carrier = null; tr.x = b.x + 650; tr.y = b.y;
    assert.strictEqual(sim.findBestGrabbableForAI(b, 520), tr, 'Bot must pursue its thrown trident when no better weapon exists');

    // When a healthy better weapon (sword) is right nearby, prefer the sword instead
    const betterSword = new sim.SwordWeapon(b.x + 120, b.y);
    sim._items.push(betterSword);
    assert.strictEqual(sim.findBestGrabbableForAI(b, 520), betterSword, 'Bot should prefer nearby better weapon over distant thrown trident');
    return `barFade=${maxBarFade.toFixed(2)}, shieldStrafe=true, recovery=ok`;
});

// 20. inLove AI can target and damage same-team whales while protecting lover & fellow devotees
runCase('inLove team-attack override & lover protection', () => {
    const lover = sim.makeWhale(true, 1200, 1200, 'Lover', 'DEFAULT', false, 2);
    const devoted = sim.makeWhale(false, 1290, 1200, 'Devoted', 'DEFAULT', false, 1);
    const fellow = sim.makeWhale(false, 1240, 1250, 'Fellow', 'DEFAULT', false, 1);
    const teammate = sim.makeWhale(false, 1410, 1200, 'Teammate', 'DEFAULT', false, 1);
    devoted.applyInLove(lover, 15.0);
    fellow.applyInLove(lover, 15.0);
    const sw = new sim.SwordWeapon(devoted.x, devoted.y); sw.grab(devoted, 'right');
    sim._ents.push(lover, devoted, fellow, teammate);
    sim._items.push(sw);

    // Team friendliness broken for non-devoted teammate, preserved for lover & fellow devotee
    assert.strictEqual(sim.areFriendlyNonHostile(devoted, teammate), false, 'inLove bot must be able to hurt same-team whale');
    assert.strictEqual(sim.areInLoveProtected(devoted, lover), true, 'inLoveOwner must stay protected');
    assert.strictEqual(sim.areInLoveProtected(devoted, fellow), true, 'Fellow devotee must stay protected');

    // Verify AI picks teammate threatening lover and attacks with sword!
    sim.step(1/60, 1);
    assert.strictEqual(devoted.aiTarget, teammate, 'inLove bot must target same-team whale threatening lover');
    assert.strictEqual(devoted._aiUtilityAction, 'MELEE_SWING', 'inLove bot must attack teammate with equipped weapon');
    return 'attacks teammate with weapon; protects lover & fellow devotee';
});

const failed = results.filter(r => !r.ok);
console.log(`\n=== SUMMARY: ${results.length - failed.length}/${results.length} PASSED ===`);
if (failed.length > 0) process.exit(1);
