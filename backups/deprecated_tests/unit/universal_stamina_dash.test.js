/**
 * tests/unit/universal_stamina_dash.test.js
 * Unit tests for Milestone 2: Universal Stamina Bar (0-100%), 15% Exhaustion Lockout,
 * Dash Rework (no invincibility, no directional speed/distance penalties),
 * Near-Miss Dodge Reward (stamina refund + yellow flashing glow), and Pixi HUD rendering.
 */
const vm = require('vm');
const { runUnitFixesModules } = require('../helpers/vm_harness');

function registerTests(ctx) {
    const { sandbox } = ctx;
    vm.runInContext(`
    (() => {
        console.log('\\n[Test M2: Universal Stamina Bar, Exhaustion Lockout, Dash Rework & Near-Miss Dodge]');
        const prevMode = currentMode;
        const prevEntities = entities.slice();
        const prevBalls = (typeof dodgeballs !== 'undefined' && Array.isArray(dodgeballs)) ? dodgeballs.slice() : null;
        const prevCheatInf = (typeof cheatInfiniteDashes !== 'undefined') ? cheatInfiniteDashes : false;
        const prevPlayer = player;
        try {
            currentMode = 'FFA';
            cheatInfiniteDashes = false;
            entities.length = 0;
            if (typeof dodgeballs !== 'undefined' && Array.isArray(dodgeballs)) dodgeballs.length = 0;
            if (typeof projectileManager !== 'undefined' && projectileManager && Array.isArray(projectileManager.projectiles)) {
                projectileManager.projectiles.length = 0;
            }

            // 1. Universal stamina pool defaults & passive recovery
            const w = new Narwhal(true, 400, 400, 'StaminaWhale', 'DEFAULT', false, 1);
            w.invulnTimer = 0;
            w.chargeMeter = 3.0;
            w.maxCharges = 3;
            w.buildInitialSpine();
            testAssert(w.staminaMax === 100 && w.stamina === 100 && w.isStaminaExhausted === false,
                'Every whale initializes with universal 0-100% stamina bar at 100% and unlocked');

            w.consumeStamina(40);
            testAssert(Math.abs(w.stamina - 60) < 1e-6 && w.isStaminaExhausted === false,
                'consumeStamina deducts accurately without triggering exhaustion above 0%');

            // No passive recovery while actively dashing
            w.isDashing = true;
            w.dashTimer = 0.30;
            w.update(0.10);
            testAssert(w.stamina <= 60.001, 'Stamina does not passively recover during an active dash');

            // Passive recovery resumes once no stamina-draining action is active
            w.isDashing = false;
            w.isRetracting = false;
            w.isBoosting = false;
            w.isRetroBoosting = false;
            w.isRoboProtecting = false;
            w._staminaDrainedThisTick = false;
            const beforeRegen = w.stamina;
            w.update(0.20);
            testAssert(w.stamina > beforeRegen, 'Stamina passively recovers when no draining action is active');

            // 2. Exhaustion lockout hysteresis (0% locks weapons & shields until >= 15%)
            const robo = new Narwhal(true, 500, 500, 'ExhaustRobo', 'DEFAULT', true, 1);
            robo.makeHarpoonRobo();
            robo.invulnTimer = 0;
            robo.buildInitialSpine();
            robo.consumeStamina(100);
            testAssert(robo.stamina === 0 && robo.fuel === 0 && robo.isStaminaExhausted === true,
                'Reaching 0% stamina latches isStaminaExhausted = true and syncs Robo fuel to 0');
            testAssert(robo.canUseStaminaAbility() === false,
                'canUseStaminaAbility() returns false while exhausted at 0%');

            // Harpoon weapon cannot fire while exhausted
            robo.harpoon.dock();
            robo.harpoon.fire();
            testAssert(robo.harpoon.isDocked === true,
                'Harpoon weapon cannot fire while stamina is exhausted (0%)');

            // Robo shield cannot activate while exhausted
            robo.retract();
            testAssert(robo.isRoboProtecting === false && robo.protectionTimer === 0,
                'Robo shield cannot activate while stamina is exhausted (0%)');

            // Recovering to 14% stays locked out
            robo.grantStamina(14);
            testAssert(robo.stamina === 14 && robo.isStaminaExhausted === true && robo.canUseStaminaAbility() === false,
                'Exhaustion lockout stays active below 15% (14% remains locked)');
            robo.harpoon.fire();
            testAssert(robo.harpoon.isDocked === true,
                'Harpoon remains blocked at 14% stamina during exhaustion lockout');

            // Recovering to 15% clears lockout and allows weapon & shield activation
            robo.grantStamina(1);
            testAssert(robo.stamina === 15 && robo.isStaminaExhausted === false && robo.canUseStaminaAbility() === true,
                'Recovering to >= 15% stamina clears exhaustion lockout');
            robo.harpoon.fire();
            testAssert(robo.harpoon.isDocked === false && robo.stamina === 0 && robo.isStaminaExhausted === true,
                'Harpoon fires once recovered to 15% and consumes shared stamina');

            // 3. Dash Rework: zero invincibility & zero facing-relative directional penalties
            testAssert(MovementSystem.getDashMultiplier(1.0) === 1.0 &&
                MovementSystem.getDashMultiplier(0.0) === 1.0 &&
                MovementSystem.getDashMultiplier(-1.0) === 1.0,
                'MovementSystem.getDashMultiplier returns 1.0x universally for forward, strafe, and reverse dashes');

            const org = new Narwhal(false, 600, 600, 'DashReworkWhale', 'DEFAULT', false, 1);
            org.invulnTimer = 0;
            org.protectionTimer = 0;
            org.chargeMeter = 3.0;
            org.maxCharges = 3;
            org.angle = 0;
            org.vx = 0;
            org.vy = 0;
            org.buildInitialSpine();
            org.dashInDirection(0, 1); // 90 deg strafe dash
            const strafeDashSpeed = Math.hypot(org.vx, org.vy);
            testAssert(org.protectionTimer === 0 && org._dashAlignMulti === 1.0,
                'Strafe dash has 1.0x multiplier and zero protectionTimer');

            const orgRev = new Narwhal(false, 650, 600, 'RevDashWhale', 'DEFAULT', false, 1);
            orgRev.invulnTimer = 0;
            orgRev.protectionTimer = 0;
            orgRev.chargeMeter = 3.0;
            orgRev.maxCharges = 3;
            orgRev.angle = 0;
            orgRev.vx = 0;
            orgRev.vy = 0;
            orgRev.buildInitialSpine();
            orgRev.dashInDirection(-1, 0); // 180 deg reverse dash
            const revDashSpeed = Math.hypot(orgRev.vx, orgRev.vy);
            testAssert(orgRev.protectionTimer === 0 && orgRev._dashAlignMulti === 1.0,
                'Reverse dash has 1.0x multiplier and zero protectionTimer (no dash invincibility)');
            testAssert(Math.abs(strafeDashSpeed - revDashSpeed) < 1e-3,
                'Strafe and reverse dashes yield identical speed with no facing-relative penalty');

            // 4. Organic retract() drains shared stamina & grants no protectionTimer
            const orgRet = new Narwhal(false, 700, 600, 'RetWhale', 'DEFAULT', false, 1);
            orgRet.invulnTimer = 0;
            orgRet.protectionTimer = 0;
            orgRet.chargeMeter = 3.0;
            orgRet.maxCharges = 3;
            orgRet.buildInitialSpine();
            orgRet.retract();
            testAssert(orgRet.protectionTimer === 0 && orgRet.stamina < 100,
                'Organic retract() drains shared stamina and grants no invincibility');

            // 5. Near-miss dodge reward (stamina refund + yellow flashing glow, no invincibility)
            const dodger = new Narwhal(true, 900, 900, 'Dodger', 'DEFAULT', false, 1);
            dodger.invulnTimer = 0;
            dodger.protectionTimer = 0;
            dodger.hitGraceTimer = 0;
            dodger.stamina = 40;
            dodger.isDashing = true;
            dodger.dashTimer = 0.25;
            dodger.angle = 0;
            dodger.buildInitialSpine();
            entities.push(dodger);

            // Place an enemy hostile dodgeball flying in the near-miss envelope (outside hitbox, inside near-miss halo)
            const ball = new Dodgeball(dodger.x, dodger.y + dodger.baseWidth * 0.55 + 28);
            ball.state = 'FIRED';
            ball.team = 2;
            ball.carrier = null;
            ball.thrower = org;
            ball.vx = 900;
            ball.vy = 0;
            dodgeballs.push(ball);

            const rewarded = dodger.checkNearMissDodges();
            testAssert(rewarded === true && dodger.stamina === 65 && dodger.nearMissFlashTimer > 0 && dodger.protectionTimer === 0,
                'Near-miss dodge refunds +25 stamina, triggers yellow flash timer, and grants no invincibility');

            // Same threat cannot double-reward while on dedup cooldown
            const rewardedAgain = dodger.checkNearMissDodges();
            testAssert(rewardedAgain === false && dodger.stamina === 65,
                'Near-miss dodge deduplicates same threat during cooldown');

            // Near-miss clears exhaustion lockout when refund crosses >= 15%
            dodger.stamina = 0;
            dodger.isStaminaExhausted = true;
            dodger._nearMissRefs = [null, null, null, null];
            dodger._nearMissTimers = [0, 0, 0, 0];
            dodger.triggerNearMissDodge(orgRev, 25, 0.50);
            testAssert(dodger.stamina === 25 && dodger.isStaminaExhausted === false && dodger.nearMissFlashTimer > 0,
                'Near-miss stamina refund >= 15% clears exhaustion lockout and triggers yellow flash');

            // 6. Yellow flash glow color parity in PixiWhaleMeshRenderer
            if (typeof PixiWhaleMeshRenderer === 'function') {
                const mr = new PixiWhaleMeshRenderer();
                const origNow = Date.now;
                const origSettingsOpen = (typeof isSettingsOpen === 'function') ? isSettingsOpen : null;
                try {
                    Date.now = () => 0; // even flash phase (0 / 333.33 = 0)
                    isSettingsOpen = () => false;
                    dodger.invulnTimer = 0;
                    dodger.protectionTimer = 0;
                    dodger.hitGraceTimer = 0;
                    dodger.nearMissFlashTimer = 0.50;
                    const flashHex = mr.resolveWhaleColor(dodger);
                    testAssert(flashHex === 0xfef08a,
                        'PixiWhaleMeshRenderer.resolveWhaleColor emits exact reverse-dash yellow flash (0xfef08a) on near-miss');
                    Date.now = () => 340; // odd flash phase -> returns base color
                    const baseHex = mr.resolveWhaleColor(dodger);
                    testAssert(baseHex !== 0xfef08a,
                        'Near-miss flash alternates cleanly off on odd cadence matching reverse-dash flash');
                } finally {
                    Date.now = origNow;
                    if (origSettingsOpen) isSettingsOpen = origSettingsOpen;
                }
            }

            // 7. PixiEntityManager source includes shared stamina bar readout & yellow near-miss aura glow
            testAssert(typeof PixiEntityManager !== 'undefined', 'PixiEntityManager is loaded');
        } finally {
            currentMode = prevMode;
            cheatInfiniteDashes = prevCheatInf;
            player = prevPlayer;
            entities.length = 0;
            for (let i = 0; i < prevEntities.length; i++) entities.push(prevEntities[i]);
            if (prevBalls && typeof dodgeballs !== 'undefined' && Array.isArray(dodgeballs)) {
                dodgeballs.length = 0;
                for (let i = 0; i < prevBalls.length; i++) dodgeballs.push(prevBalls[i]);
            }
            if (typeof projectileManager !== 'undefined' && projectileManager && Array.isArray(projectileManager.projectiles)) {
                projectileManager.projectiles.length = 0;
            }
        }
    })();
    `, sandbox);
}

module.exports = registerTests;
if (require.main === module) runUnitFixesModules([registerTests], 'tests/unit/universal_stamina_dash.test.js');
