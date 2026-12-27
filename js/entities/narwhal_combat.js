// Narwhal Dash, Retract, Sensing, Kills & Death
const _dashVecScratch = { dirX: 1, dirY: 0, alignDot: 1, multi: 1 };
const _tuskStrikeResultScratch = {
    strikeType: 'clash',
    damageDealt: 0,
    unitDamage: 0,
    hitCount: 0,
    earliestDepletedIdx: -1,
    leftFlipperHit: false,
    rightFlipperHit: false,
    leftFlipperSevered: false,
    rightFlipperSevered: false
};

// Milestone 3: Tusks inherit Sword base properties WITHOUT sword buffs (no turn/length/power bonus)
// and are weak against armor, shields, and dedicated weapons.
Narwhal.TUSK_DASH_PARRY_DURATION = 0.12;   // 120 ms tusk dash parry window
Narwhal.TUSK_IMPALE_STICK_DURATION = 0.16; // brief impalement stick duration (s)
Narwhal.TUSK_WEAPON_PROFILE = {
    archetype: 'SWORD',
    inheritsBuffs: false,
    turnBonus: 0,
    lengthBonus: 0,
    powerBonus: 0,
    weakAgainst: { armor: true, shield: true, dedicatedWeapon: true },
    armorDamageMult: 0.50,
    armorBreakMult: 0.40,
    shieldDamageMult: 0.55,
    weaponDamageMult: 0.70,
    stabBaseDamage: 50,
    slashBaseDamage: 24,
    slashMaxDamage: 65,
    slashMinSpeed: 220,
    slashMaxSpeed: 760,
    clashDamageRatio: 0.50,
    clashMinDamage: 6,
    clashMaxDamage: 20,
    clashStaminaLossMin: 0,
    clashStaminaLossMax: 0,
    parryStaminaLoss: 0,
    parryWindowSec: 0.12,
    impaleSpeedThreshold: 220,     // forward speed along tusk required to penetrate/impale body
    minValidStrikeSpeed: 75,       // passive touching below this speed deals zero damage
    highVelocityCounterSpeed: 380, // bypasses 80 ms counter-hit buffer when struck back this fast
    counterHitBufferSec: 0.08      // 80 ms buffer blocking non-high-velocity return hits
};

Narwhal.prototype.throwHeldDodgeball = function() {
    if (!this.heldDodgeball) return false;
    if (typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer > 0 && typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return false;
    if (this.ballPickupTimer > 0) return false;
    if (this.isPlayer && this.requireNewClickToThrow) return false;
    if (typeof isWhaleInEnemyDodgeballSide === 'function' && isWhaleInEnemyDodgeballSide(this)) {
        if (!this.dodgeballDenyShakeTimer || this.dodgeballDenyShakeTimer <= 0) {
            this.dodgeballDenyShakeElapsed = 0.0;
        }
        this.dodgeballDenyShakeTimer = 0.7;
        if (this.isPlayer) {
            this.requireNewClickToThrow = true;
        }
        return false;
    }
    const ball = this.heldDodgeball;
    this.heldDodgeball = null;
    ball.launch();
    return true;
};

Narwhal.prototype.throwHeldItem = function() {
    if (!this.heldItem) return false;
    if (this.isPlayer && this.requireNewClickToThrow) return false;
    const item = this.heldItem;
    if (typeof item.releaseCharge === 'function') {
        return item.releaseCharge(true);
    }
    return false;
};

Narwhal.prototype.dash = function(skipBallThrow = false) {
    if (this.isMothership) return;
    if (this.rmbDashBufferTimer > 0) return;
    if (typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer > 0 && typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return;

    // Holding a dodgeball: classic/KB+M dash throws the ball; LT boost in Advanced Mode passes skipBallThrow = true
    if (this.heldDodgeball && !skipBallThrow) {
        this.throwHeldDodgeball();
        return;
    }

    if (this.isRobo) {
        const hasFuel = (this.isPlayer && cheatInfiniteDashes) || (this.fuel !== undefined ? this.fuel > 5 : this.chargeMeter >= 0.15);
        if (hasFuel && !this.isDead && (this.isPlayer || !this.isAiDazeLocked) && (!this.boostLockoutTimer || this.boostLockoutTimer <= 0)) {
            this.isBoosting = true;
            this.isDashing = true;
            this.boostBurnTimer = 0.65;
            this.dashWindupTimer = 0;
            this.retractWindupTimer = 0;
            this.dashSettleTimer = 0;
            this.retractSettleTimer = 0;
            if (typeof this.startTuskDashParry === 'function') {
                this.startTuskDashParry(Narwhal.TUSK_DASH_PARRY_DURATION);
            }

            if (!(this.isPlayer && cheatInfiniteDashes)) {
                this.fuel = Math.max(0, (this.fuel !== undefined ? this.fuel : 100) - 20);
                this.chargeMeter = (this.fuel / (this.maxFuel || 100)) * this.maxCharges;
                this._staminaDrainedThisTick = true;
                this.stamina = (this.fuel / (this.maxFuel || 100)) * (this.staminaMax || 200);
                if (this.fuel <= 0) {
                    this.fuel = 0;
                    this.stamina = 0;
                    this.isStaminaExhausted = true;
                    this.boostLockoutTimer = 2.0;
                    this.isBoosting = false;
                    this.isDashing = false;
                    this.boostBurnTimer = 0;
                }
            }

            if (!this.hasHowledForDash) {
                this.emitStateSound('windup_dash');
            }
            this.hasHowledForDash = false;

            const bufferMulti = (!this.isPlayer) ? (typeof aiDashBufferMultiplier !== 'undefined' ? aiDashBufferMultiplier : 1.15) : 1.0;
            this.lmbDashBufferTimer = (typeof lmbDashBufferDuration !== 'undefined' ? lmbDashBufferDuration : 0.50) * bufferMulti;
            if (this.isPlayer) {
                isInputRetracting = false;
            }

            const healingPenalty = this.getDynamicHealingMultiplier();
            const boostImpulse = (typeof roboBoostThrust !== 'undefined' ? roboBoostThrust : 1008) * 0.42 * this.speedMulti * globalBaseSpeed * healingPenalty;
            this.vx += Math.cos(this.angle) * boostImpulse;
            this.vy += Math.sin(this.angle) * boostImpulse;

            if (this.isPlayer && typeof sfx !== 'undefined' && typeof sfx.playRoboBoost === 'function') {
                sfx.playRoboBoost();
            } else if (this.isPlayer && typeof sfx !== 'undefined' && typeof sfx.playDash === 'function') {
                sfx.playDash();
            }
        }
        return;
    }

    const hasCharges = (this.isPlayer && cheatInfiniteDashes) || this.chargeMeter >= 1.0;
    const staminaOk = (typeof this.canUseStaminaAbility === 'function') ? this.canUseStaminaAbility() : true;
    if (hasCharges && staminaOk && !this.isDashing && !this.isRetracting && !this.isDead && (this.isPlayer || !this.isAiDazeLocked)) {
        if (!(this.isPlayer && cheatInfiniteDashes)) {
            const availableCharges = Math.floor(this.chargeMeter);
            if (availableCharges <= 1) {
                this.chargeMeter = 0.0;
            } else {
                this.chargeMeter = availableCharges - 1.0;
            }
            if (typeof this.consumeStamina === 'function') {
                this.consumeStamina(34);
            }
        }
        const isAdvPlayer = Boolean(this.isPlayer && typeof MovementSystem !== 'undefined' && MovementSystem && MovementSystem.isAdvancedControlMode());
        let dashDirX = Math.cos(this.angle);
        let dashDirY = Math.sin(this.angle);
        let dashAlignDot = 1.0;
        if (isAdvPlayer) {
            const inp = (typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null;
            const dv = MovementSystem.getDashVector(this, inp, _dashVecScratch);
            dashDirX = dv.dirX;
            dashDirY = dv.dirY;
            dashAlignDot = dv.alignDot;
        }
        const dashAlignMulti = 1.0;
        const isAdvReverseDash = Boolean(isAdvPlayer && dashAlignDot < -0.25);

        this.dashWindupTimer = 0;
        this.retractWindupTimer = 0;
        this.dashSettleTimer = 0;
        this.retractSettleTimer = 0;
        if (typeof this.clearDashTelegraph === 'function') this.clearDashTelegraph();
        this._dashDirX = dashDirX;
        this._dashDirY = dashDirY;
        this._dashAlignMulti = dashAlignMulti;
        this._hasAdvDashVector = isAdvPlayer;

        if (!this.hasHowledForDash) {
            this.emitStateSound('windup_dash');
        }
        this.hasHowledForDash = false;

        const bufferMulti = (!this.isPlayer) ? (typeof aiDashBufferMultiplier !== 'undefined' ? aiDashBufferMultiplier : 1.15) : 1.0;

        if (isAdvReverseDash) {
            this.isDashing = false;
            this.isRetracting = true;
            this.isRmbDashing = true;
            this.retractTimer = advDashDuration;
            // Dash rework: dashes/dodges no longer grant invincibility or protectionTimer.
            this.fastRechargePool = 1.0;
            this.rmbDashBufferTimer = (typeof rmbDashBufferDuration !== 'undefined' ? rmbDashBufferDuration : 0.50) * bufferMulti;
            if (this.isPlayer) {
                isInputDashing = false;
            }
            // Cancel only velocity opposing the reverse dash direction so lateral glide is preserved
            const projV = this.vx * dashDirX + this.vy * dashDirY;
            if (projV < 0) {
                this.vx -= dashDirX * projV;
                this.vy -= dashDirY * projV;
            }
        } else {
            this.isDashing = true;
            this.dashTimer = advDashDuration;
            if (typeof this.startTuskDashParry === 'function') {
                this.startTuskDashParry(Narwhal.TUSK_DASH_PARRY_DURATION);
            }
            // 0.50s buffer after LMB that prevents RMB reverse dash (AI bots have 15% longer buffer)
            this.lmbDashBufferTimer = (typeof lmbDashBufferDuration !== 'undefined' ? lmbDashBufferDuration : 0.50) * bufferMulti;
            if (this.isPlayer) {
                isInputRetracting = false;
            }
        }

        const healingPenalty = this.getDynamicHealingMultiplier();
        const factionDashMulti = this.getFactionDashSpeedMultiplier();
        const dashImpulse = advDashImpulse * this.speedMulti * globalBaseSpeed * healingPenalty * factionDashMulti * dashAlignMulti;
        this.vx += dashDirX * dashImpulse;
        this.vy += dashDirY * dashImpulse;

        if (siltDisturbanceEnabled && siltTriggerDashStart) {
            const tailNode = (this.nodes && this.nodes.length > 0) ? this.nodes[this.nodes.length - 1] : { x: this.x, y: this.y };
            const burstAngle = Math.atan2(-dashDirY, -dashDirX);
            spawnSiltBurst(tailNode.x, tailNode.y, siltAmount, burstAngle, Math.PI * 0.85, 1.25, true, this.vx, this.vy);
        }

        if (this.isPlayer && typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.overlayManager
            && typeof rendererPixi.overlayManager.triggerArrowDashAnim === 'function') {
            rendererPixi.overlayManager.triggerArrowDashAnim();
        }

        if (this.isPlayer && typeof sfx !== 'undefined' && typeof sfx.playDash === 'function') {
            sfx.playDash();
        }
    }
}

/**
 * Omnidirectional dash helper used by AI bots leveraging Advanced Movement.
 * Computes alignment-scaled dash multiplier (strafe / reverse / forward) via MovementSystem
 * without waiting to spin the whale's heading 90-180 degrees.
 */
Narwhal.prototype.dashInDirection = function(dirX, dirY, skipBallThrow = false) {
    if (this.isMothership || this.isDead || (!this.isPlayer && this.isAiDazeLocked)) return false;
    if (this.rmbDashBufferTimer > 0) return false;
    if (typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer > 0 && typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return false;
    if (this.heldDodgeball && !skipBallThrow) {
        this.throwHeldDodgeball();
        return true;
    }

    const len = Math.hypot(dirX, dirY);
    const nx = len > 1e-6 ? dirX / len : Math.cos(this.angle || 0);
    const ny = len > 1e-6 ? dirY / len : Math.sin(this.angle || 0);

    const hasMs = (typeof MovementSystem !== 'undefined' && MovementSystem);
    const alignDot = (hasMs && typeof MovementSystem.computeAlignmentDot === 'function')
        ? MovementSystem.computeAlignmentDot(nx, ny, this.angle || 0)
        : (nx * Math.cos(this.angle || 0) + ny * Math.sin(this.angle || 0));
    const dashMulti = 1.0;

    const hasCharges = (this.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes) || (this.chargeMeter >= 1.0);
    const staminaOk = (typeof this.canUseStaminaAbility === 'function') ? this.canUseStaminaAbility() : true;
    if (!hasCharges || !staminaOk || this.isDashing || this.isRetracting) return false;
    if (!(this.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes)) {
        const availableCharges = Math.floor(this.chargeMeter);
        this.chargeMeter = (availableCharges <= 1) ? 0.0 : (availableCharges - 1.0);
        if (typeof this.consumeStamina === 'function') {
            this.consumeStamina(34);
        }
    }

    this.dashWindupTimer = 0;
    this.retractWindupTimer = 0;
    this.dashSettleTimer = 0;
    this.retractSettleTimer = 0;
    if (typeof this.clearDashTelegraph === 'function') this.clearDashTelegraph();
    this._dashDirX = nx;
    this._dashDirY = ny;
    this._dashAlignMulti = dashMulti;
    this._hasAdvDashVector = true;

    const bufferMulti = (!this.isPlayer) ? (typeof aiDashBufferMultiplier !== 'undefined' ? aiDashBufferMultiplier : 1.15) : 1.0;
    if (alignDot < -0.25) {
        this.isDashing = false;
        this.isRetracting = true;
        this.isRmbDashing = true;
        this.retractTimer = (typeof advDashDuration !== 'undefined' ? advDashDuration : 0.35);
        // Dash rework: dashes/dodges no longer grant invincibility or protectionTimer.
        this.fastRechargePool = 1.0;
        this.rmbDashBufferTimer = (typeof rmbDashBufferDuration !== 'undefined' ? rmbDashBufferDuration : 0.50) * bufferMulti;
        const projV = (this.vx || 0) * nx + (this.vy || 0) * ny;
        if (projV < 0) {
            this.vx -= nx * projV;
            this.vy -= ny * projV;
        }
    } else {
        this.isDashing = true;
        this.dashTimer = (typeof advDashDuration !== 'undefined' ? advDashDuration : 0.35);
        this.lmbDashBufferTimer = (typeof lmbDashBufferDuration !== 'undefined' ? lmbDashBufferDuration : 0.50) * bufferMulti;
        if (typeof this.startTuskDashParry === 'function') {
            this.startTuskDashParry(Narwhal.TUSK_DASH_PARRY_DURATION);
        }
    }

    const healingPenalty = (typeof this.getDynamicHealingMultiplier === 'function') ? this.getDynamicHealingMultiplier() : 1.0;
    const factionDashMulti = (typeof this.getFactionDashSpeedMultiplier === 'function') ? this.getFactionDashSpeedMultiplier() : 1.0;
    const baseImpulse = (typeof advDashImpulse !== 'undefined') ? advDashImpulse : 440;
    const gSpeed = (typeof globalBaseSpeed !== 'undefined') ? globalBaseSpeed : 1.0;
    const dashImpulse = baseImpulse * (this.speedMulti || 1.0) * gSpeed * healingPenalty * factionDashMulti * dashMulti;
    this.vx = (this.vx || 0) + nx * dashImpulse;
    this.vy = (this.vy || 0) + ny * dashImpulse;
    return true;
}

/**
 * Returns tusk effectiveness multiplier against a target.
 * Tusks inherit Sword base properties WITHOUT turning/length/power buffs,
 * and are weak against armor, shields, and dedicated weapons.
 */
Narwhal.prototype.getTuskDamageMultiplier = function(victim, opts) {
    const profile = Narwhal.TUSK_WEAPON_PROFILE;
    if (!victim) return 1.0;
    let mult = 1.0;
    const vsArmor = Boolean((opts && opts.vsArmor) || victim.hasArmor || victim.isArmored || (typeof victim.armor === 'number' && victim.armor > 0));
    const vsShield = Boolean((opts && opts.vsShield) || victim.isShielded || victim.hasActiveShield || victim.isRoboProtecting);
    const vsWeapon = Boolean((opts && opts.vsWeapon) || victim.heldWeapon || (victim.heldItem && victim.heldItem.isWeapon));
    if (vsArmor) mult *= profile.armorDamageMult;
    if (vsShield) mult *= profile.shieldDamageMult;
    if (vsWeapon) mult *= profile.weaponDamageMult;
    return mult;
};

/**
 * Milestone 5 — Weapon Handling Multipliers & Proportions
 * - Sword: +10% turning bonus (1.10x), zero mobility penalty, high rotational force, minimal stamina cost.
 * - Axe: slight turning penalty (0.92x) and slight mobility penalty (0.93x), moderate stamina cost.
 * - Mace / Flail: heavy and slow (0.84x turning, 0.82x mobility), immense stamina cost.
 * - Bare tusks: inherit NO sword buffs (1.0x turn, 1.0x mobility, 1.0x rotational force).
 */
Narwhal.prototype.getBodyLength = function() {
    if (this.nodes && this.nodes.length >= 2) {
        let sum = 0;
        for (let i = 0; i < this.nodes.length - 1; i++) {
            const a = this.nodes[i];
            const b = this.nodes[i + 1];
            if (a && b) sum += Math.hypot(b.x - a.x, b.y - a.y);
        }
        if (sum > 10) return sum;
    }
    const segCount = Math.max(2, Number(this.maxTargetSegments) || (typeof advBaseSegments !== 'undefined' ? advBaseSegments : 11));
    const segDist = Math.max(4, Number(this.segmentDist) || (typeof advSegmentSpacing !== 'undefined' ? advSegmentSpacing : 12));
    return (segCount - 1) * segDist;
};

Narwhal.prototype.getActiveWeapon = function() {
    if (this.heldWeapon && !this.heldWeapon.isDead && !this.heldWeapon.isBroken) {
        return this.heldWeapon;
    }
    const slot = (typeof this.getEquippedWeaponSlot === 'function') ? this.getEquippedWeaponSlot() : null;
    if (slot && typeof this.getFlipperItem === 'function') {
        const it = this.getFlipperItem(slot);
        if (it && !it.isDead && !it.isBroken) return it;
    }
    return null;
};

Narwhal.prototype._getSingleWeaponTurnMult = function(w) {
    if (!w || w.isDead || w.isBroken) return 1.0;
    if (typeof w.turnMultiplier === 'number' && Number.isFinite(w.turnMultiplier)) {
        return w.turnMultiplier;
    }
    if (w.isSword || w.weaponType === 'sword') return 1.10;
    if (w.isMace || w.isFlail || w.weaponType === 'mace' || w.weaponType === 'flail') return 0.84;
    if (w.isTrident || w.weaponType === 'trident') return 0.95;
    if (w.isJavelin || w.weaponType === 'javelin') return 0.98;
    return 1.0;
};

Narwhal.prototype._getSingleWeaponMobilityMult = function(w) {
    if (!w || w.isDead || w.isBroken) return 1.0;
    if (typeof w.mobilityMultiplier === 'number' && Number.isFinite(w.mobilityMultiplier)) {
        return w.mobilityMultiplier;
    }
    if (w.isSword || w.weaponType === 'sword') return 0.96;
    if (w.isAxe || w.weaponType === 'axe') return 0.91;
    if (w.isMace || w.isFlail || w.weaponType === 'mace' || w.weaponType === 'flail') return 0.82;
    if (w.isTrident || w.weaponType === 'trident') return 0.94;
    if (w.isJavelin || w.weaponType === 'javelin') return 0.96;
    return 1.0;
};

Narwhal.prototype.getHeldWeaponMass = function() {
    let total = 0;
    const lItem = this.leftFlipperItem || null;
    const rItem = this.rightFlipperItem || null;
    if (lItem || rItem) {
        if (lItem && !lItem.isDead && !lItem.isBroken) {
            total += Math.max(0, Number(lItem.effectiveMass || lItem.baseMass) || 0);
        }
        if (rItem && rItem !== lItem && !rItem.isDead && !rItem.isBroken) {
            total += Math.max(0, Number(rItem.effectiveMass || rItem.baseMass) || 0);
        }
        return total;
    }
    const w = this.getActiveWeapon();
    if (w) return Math.max(0, Number(w.effectiveMass || w.baseMass) || 0);
    if (this.heldItem && !this.heldItem.isDead) {
        return Math.max(0, Number(this.heldItem.effectiveMass || this.heldItem.baseMass) || 0);
    }
    return 0;
};

Narwhal.prototype.getWeaponTurnMultiplier = function() {
    const lItem = this.leftFlipperItem || null;
    const rItem = this.rightFlipperItem || null;
    if (lItem || rItem) {
        let mult = 1.0;
        if (lItem && (lItem.isWeapon || lItem.category === 'weapon' || lItem.category === 'trident' || lItem.category === 'javelin')) {
            mult *= this._getSingleWeaponTurnMult(lItem);
        }
        if (rItem && rItem !== lItem && (rItem.isWeapon || rItem.category === 'weapon' || rItem.category === 'trident' || rItem.category === 'javelin')) {
            mult *= this._getSingleWeaponTurnMult(rItem);
        }
        return Math.max(0.55, Math.min(1.25, mult));
    }
    return this._getSingleWeaponTurnMult(this.getActiveWeapon());
};

Narwhal.prototype.getWeaponMobilityMultiplier = function() {
    const lItem = this.leftFlipperItem || null;
    const rItem = this.rightFlipperItem || null;
    if (lItem || rItem) {
        let mult = 1.0;
        if (lItem && (lItem.isWeapon || lItem.category === 'weapon' || lItem.category === 'trident' || lItem.category === 'javelin')) {
            mult *= this._getSingleWeaponMobilityMult(lItem);
        }
        if (rItem && rItem !== lItem && (rItem.isWeapon || rItem.category === 'weapon' || rItem.category === 'trident' || rItem.category === 'javelin')) {
            mult *= this._getSingleWeaponMobilityMult(rItem);
        }
        return Math.max(0.55, Math.min(1.0, mult));
    }
    return this._getSingleWeaponMobilityMult(this.getActiveWeapon());
};

Narwhal.prototype.getWeaponRotationalForceMultiplier = function() {
    const w = this.getActiveWeapon();
    if (!w) return 1.0;
    if (typeof w.rotationalForceMult === 'number' && Number.isFinite(w.rotationalForceMult)) {
        return w.rotationalForceMult;
    }
    if (w.isSword || w.weaponType === 'sword') return 1.55;
    if (w.isAxe || w.weaponType === 'axe') return 1.15;
    if (w.isMace || w.isFlail || w.weaponType === 'mace' || w.weaponType === 'flail') return 0.75;
    return 1.0;
};

Narwhal.prototype.getWeaponStaminaCost = function(actionType = 'perSec') {
    const w = this.getActiveWeapon();
    if (!w) return 0.0;
    if (actionType === 'strike') return Number(w.strikeStaminaCost) || 0.0;
    if (actionType === 'clash') return Number(w.clashStaminaCost) || 0.0;
    if (actionType === 'throw') return Number(w.throwStaminaCost) || 0.0;
    return Number(w.staminaCostPerSec) || 0.0;
};

Narwhal.prototype.getActiveWeaponLine = function(outObj) {
    const w = this.getActiveWeapon();
    if (!w) return null;
    if (typeof w.getSegmentLine === 'function') {
        return w.getSegmentLine(outObj);
    }
    if (typeof getWeaponSegmentLine === 'function') {
        return getWeaponSegmentLine(w, outObj);
    }
    return null;
};

/**
 * Velocity-scaled slash damage (no turning/length/power buff).
 */
Narwhal.prototype.computeTuskSlashDamage = function(strikeSpeed) {
    const profile = Narwhal.TUSK_WEAPON_PROFILE;
    const spd = (typeof strikeSpeed === 'number' && Number.isFinite(strikeSpeed)) ? Math.max(0, strikeSpeed) : 0;
    const gSpeed = (typeof globalBaseSpeed !== 'undefined' && globalBaseSpeed > 0) ? globalBaseSpeed : 1.0;
    const minSpd = profile.slashMinSpeed * gSpeed;
    const maxSpd = Math.max(minSpd + 1, profile.slashMaxSpeed * gSpeed);
    const ratio = Math.max(0, Math.min(1, (spd - minSpd) / (maxSpd - minSpd)));
    return profile.slashBaseDamage + (profile.slashMaxDamage - profile.slashBaseDamage) * ratio;
};

/**
 * Clash damage: strictly lower than slash damage at the same velocity.
 */
Narwhal.prototype.computeTuskClashDamage = function(strikeSpeed) {
    const profile = Narwhal.TUSK_WEAPON_PROFILE;
    const slashDmg = this.computeTuskSlashDamage(strikeSpeed);
    const scaled = slashDmg * profile.clashDamageRatio;
    const clamped = Math.max(profile.clashMinDamage, Math.min(profile.clashMaxDamage, scaled));
    return Math.min(clamped, Math.max(1, slashDmg - 1));
};

/**
 * Classifies a tusk-to-body contact into 'stab' (impale/penetrate), 'slash' (slice), 'clash' (minor/grazing),
 * or `null` (passive touch — collides solidly without dealing damage).
 * Only a direct strike reaching the impaling velocity threshold classifies as 'stab' and penetrates.
 */
Narwhal.prototype.classifyTuskStrike = function(dirAX, dirAY, segDirX, segDirY, totalImpactSpeed, tipLinearSpeed, hasMomentum, strikeAngle, minAngleRad) {
    const profile = Narwhal.TUSK_WEAPON_PROFILE;
    const segLen = Math.hypot(segDirX, segDirY);
    const sNx = segLen > 0.001 ? segDirX / segLen : 1;
    const sNy = segLen > 0.001 ? segDirY / segLen : 0;
    const absDot = Math.abs(dirAX * sNx + dirAY * sNy); // 0 = perpendicular (90 deg), 1 = parallel

    const fwdSpeed = (this.vx || 0) * dirAX + (this.vy || 0) * dirAY;
    const rotVel = Math.abs(this.angularVelocity || 0);
    // Keep rotational whip classification consistent with selectTuskCombatFXType without adding any damage bonus
    const isRotWhip = (rotVel >= 2.7);
    const isDashStrike = Boolean(this.isDashing || this.isRmbDashing);
    const isRotSwing = (rotVel >= 1.2);
    const gSpeed = (typeof globalBaseSpeed !== 'undefined' && globalBaseSpeed > 0) ? globalBaseSpeed : 1.0;
    const thresh = Math.max(1, (typeof sliceSpeedThresholdSetting !== 'undefined' ? sliceSpeedThresholdSetting : 220) * gSpeed);
    const minValidSpd = (profile.minValidStrikeSpeed || 75) * gSpeed;
    const impaleThresh = Math.max(thresh * 0.85, (profile.impaleSpeedThreshold || 220) * gSpeed);

    // Passive touching (no dash, no swing, below minimum active speed) deals NO damage
    if (!isDashStrike && !isRotSwing && totalImpactSpeed < minValidSpd && tipLinearSpeed < minValidSpd) {
        return null;
    }

    // Parallel scrapes (< minAngleRad) cannot impale or slice cleanly; active ones register as minor 'clash'
    if (strikeAngle < minAngleRad) {
        return 'clash';
    }

    // Direct perpendicular/steep thrust reaching the impaling velocity threshold -> 'stab' (penetrates & sticks!)
    if (absDot <= 0.55 && !isRotWhip && fwdSpeed >= impaleThresh) {
        return 'stab';
    }

    // Sweeping/rotational or angled high-speed strike -> 'slash' (solid body collision, non-penetrating)
    if (hasMomentum && (isRotWhip || tipLinearSpeed >= thresh * 0.65 || totalImpactSpeed >= thresh * 0.75 || isDashStrike)) {
        return 'slash';
    }

    // Remaining active contact (including a steep thrust below the impaling threshold) -> minor 'clash' (solid collision, no penetration)
    return 'clash';
};

/**
 * Routes a classified tusk strike ('stab' | 'slash' | 'clash') into victim segment/flipper HP.
 * - 'stab': 50 damage to the 2 segments adjacent to the strike point, spreading outward via
 *           reverse quadratic falloff: base / (1 + k * k) -> 50, 25, 10, 5, 2.94, ...
 * - 'slash': velocity-scaled damage applied to EVERY segment (and flipper) hit by the slash.
 * - 'clash': lower damage (< slash) applied to ANY segment (and flipper) contacted.
 * Returns a reused scratch object (zero allocations).
 */
Narwhal.prototype.applyTuskStrikeDamage = function(victim, strikeType, hitNodeIndices, hitNodeCount, primarySegIdx, hitLeftFlipper, hitRightFlipper, strikeSpeed, opts) {
    const out = _tuskStrikeResultScratch;
    out.strikeType = strikeType;
    out.damageDealt = 0;
    out.unitDamage = 0;
    out.hitCount = 0;
    out.earliestDepletedIdx = -1;
    out.leftFlipperHit = false;
    out.rightFlipperHit = false;
    out.leftFlipperSevered = false;
    out.rightFlipperSevered = false;

    if (!victim || victim.isDead || !victim.nodes || victim.nodes.length === 0) return out;
    if (typeof victim.applySegmentDamage !== 'function') return out;

    const totalNodes = victim.nodes.length;
    const profile = Narwhal.TUSK_WEAPON_PROFILE;
    const mult = this.getTuskDamageMultiplier(victim, opts);
    const canCheck = (typeof this.canHitTuskSegment === 'function');
    const canRecord = (typeof this.recordTuskSegmentHit === 'function');

    // Respect active whole-victim hurt cooldown AND per-pair post-hit lock across ALL strike modes
    // so a whale can never take back-to-back segment strikes or machine-gun damage audio.
    if ((victim.tuskHurtCooldown || 0) > 0) {
        return out;
    }
    if (canCheck && !this.canHitTuskSegment(victim, -1)) {
        return out;
    }

    if (strikeType === 'stab') {
        if (canRecord) {
            // Longer than stick duration (0.16s) so an overlapping tusk never infinitely re-stabs
            this.recordTuskSegmentHit(victim, -1, 0.55);
        }
        victim.tuskHurtCooldown = Math.max(victim.tuskHurtCooldown || 0, 0.45);
        const baseStab = profile.stabBaseDamage * mult;
        out.unitDamage = baseStab;

        // Two segments adjacent to the strike point
        let leftIdx = Math.max(0, Math.min(totalNodes - 1, primarySegIdx | 0));
        let rightIdx = leftIdx + 1;
        if (rightIdx >= totalNodes) {
            rightIdx = totalNodes - 1;
            leftIdx = Math.max(0, rightIdx - 1);
        }

        // Reverse quadratic falloff outward along the spine: 50 / (1 + k^2) -> 50, 25, 10, 5, ...
        for (let k = 0; ; k++) {
            const idxL = leftIdx - k;
            const idxR = rightIdx + k;
            const hasL = idxL >= 0;
            const hasR = idxR < totalNodes && idxR !== idxL;
            if (!hasL && !hasR) break;

            const ringDmg = baseStab / (1 + k * k);
            if (ringDmg < 0.25) break;

            if (hasL) {
                let effDmgL = ringDmg;
                let resL = null;
                if (typeof victim.hasSegmentArmor === 'function' && victim.hasSegmentArmor(idxL) && typeof victim.applySegmentArmorDamage === 'function') {
                    const aResL = victim.applySegmentArmorDamage(idxL, ringDmg, profile.armorBreakMult || 0.40);
                    effDmgL = aResL.overflow;
                }
                if (effDmgL > 0) resL = victim.applySegmentDamage(idxL, effDmgL);
                out.damageDealt += ringDmg;
                out.hitCount++;
                if (resL && resL.depleted) {
                    if (out.earliestDepletedIdx === -1 || idxL < out.earliestDepletedIdx) {
                        out.earliestDepletedIdx = idxL;
                    }
                }
            }
            if (hasR) {
                let effDmgR = ringDmg;
                let resR = null;
                if (typeof victim.hasSegmentArmor === 'function' && victim.hasSegmentArmor(idxR) && typeof victim.applySegmentArmorDamage === 'function') {
                    const aResR = victim.applySegmentArmorDamage(idxR, ringDmg, profile.armorBreakMult || 0.40);
                    effDmgR = aResR.overflow;
                }
                if (effDmgR > 0) resR = victim.applySegmentDamage(idxR, effDmgR);
                out.damageDealt += ringDmg;
                out.hitCount++;
                if (resR && resR.depleted) {
                    if (out.earliestDepletedIdx === -1 || idxR < out.earliestDepletedIdx) {
                        out.earliestDepletedIdx = idxR;
                    }
                }
            }
        }

        if (hitLeftFlipper && typeof victim.applyFlipperDamage === 'function' && (!canCheck || this.canHitTuskSegment(victim, -10))) {
            if (canRecord) this.recordTuskSegmentHit(victim, -10, 0.28);
            const fRes = victim.applyFlipperDamage('left', baseStab);
            out.leftFlipperHit = true;
            out.leftFlipperSevered = Boolean(fRes && fRes.severed);
            out.damageDealt += baseStab;
        }
        if (hitRightFlipper && typeof victim.applyFlipperDamage === 'function' && (!canCheck || this.canHitTuskSegment(victim, -11))) {
            if (canRecord) this.recordTuskSegmentHit(victim, -11, 0.28);
            const fRes = victim.applyFlipperDamage('right', baseStab);
            out.rightFlipperHit = true;
            out.rightFlipperSevered = Boolean(fRes && fRes.severed);
            out.damageDealt += baseStab;
        }
        return out;
    }

    // 'slash' (velocity-scaled) or 'clash' (strictly lower than slash) — damages every contacted segment
    const isSlash = (strikeType === 'slash');
    const unitDmg = (isSlash ? this.computeTuskSlashDamage(strikeSpeed) : this.computeTuskClashDamage(strikeSpeed)) * mult;
    const segCd = isSlash ? 0.45 : 0.45;
    out.unitDamage = unitDmg;

    for (let i = 0; i < hitNodeCount; i++) {
        const segIdx = hitNodeIndices[i];
        if (segIdx < 0 || segIdx >= totalNodes) continue;
        if (canCheck && !this.canHitTuskSegment(victim, segIdx)) continue;
        if (canRecord) this.recordTuskSegmentHit(victim, segIdx, segCd);
        let effDmg = unitDmg;
        let res = null;
        if (typeof victim.hasSegmentArmor === 'function' && victim.hasSegmentArmor(segIdx) && typeof victim.applySegmentArmorDamage === 'function') {
            const aRes = victim.applySegmentArmorDamage(segIdx, unitDmg, profile.armorBreakMult || 0.40);
            effDmg = aRes.overflow;
        }
        if (effDmg > 0) res = victim.applySegmentDamage(segIdx, effDmg);
        out.damageDealt += unitDmg;
        out.hitCount++;
        if (res && res.depleted) {
            if (out.earliestDepletedIdx === -1 || segIdx < out.earliestDepletedIdx) {
                out.earliestDepletedIdx = segIdx;
            }
        }
    }

    if (hitLeftFlipper && typeof victim.applyFlipperDamage === 'function' && (!canCheck || this.canHitTuskSegment(victim, -10))) {
        if (canRecord) this.recordTuskSegmentHit(victim, -10, segCd);
        const fRes = victim.applyFlipperDamage('left', unitDmg);
        out.leftFlipperHit = true;
        out.leftFlipperSevered = Boolean(fRes && fRes.severed);
        out.damageDealt += unitDmg;
    }
    if (hitRightFlipper && typeof victim.applyFlipperDamage === 'function' && (!canCheck || this.canHitTuskSegment(victim, -11))) {
        if (canRecord) this.recordTuskSegmentHit(victim, -11, segCd);
        const fRes = victim.applyFlipperDamage('right', unitDmg);
        out.rightFlipperHit = true;
        out.rightFlipperSevered = Boolean(fRes && fRes.severed);
        out.damageDealt += unitDmg;
    }

    // Lock the whole (attacker, victim) pair and grant brief victim-side hurt cooldown
    // so sweeping across adjacent segments cannot trigger back-to-back hits or sound spam.
    if (out.hitCount > 0 || out.leftFlipperHit || out.rightFlipperHit) {
        if (canRecord) this.recordTuskSegmentHit(victim, -1, segCd);
        victim.tuskHurtCooldown = Math.max(victim.tuskHurtCooldown || 0, isSlash ? 0.35 : 0.30);
    }

    return out;
};

Narwhal.prototype.emitStateSound = function(state, opts = {}) {
    if (typeof sfx === 'undefined' || !sfx || typeof sfx.playFactionStateSound !== 'function') return;
    const faction = this.isRobo ? 'robo' : (this.isZombie ? 'zombie' : 'organic');
    sfx.playFactionStateSound(faction, state, this.x, this.y, opts);
}

Narwhal.prototype.onDamaged = function() {
    this.emitStateSound('damaged');
}

Narwhal.prototype.checkPlayerDetection = function(target) {
    if (!target || !target.isPlayer || this.isPlayer || this.isDead) return;
    const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const lastAlert = this.lastPlayerAlertTime || 0;
    if (now - lastAlert > 4500) {
        this.lastPlayerAlertTime = now;
        this.emitStateSound('detect_player');
    }
}

Narwhal.prototype._getDashWindupDuration = function(opts, telegraphType) {
    if (opts && typeof opts.windup === 'number') {
        return Math.max(0.06, opts.windup);
    }
    const isAdvWhale = (!this.isPlayer && !this.isRobo && !this.isZombie && (!this.archetype || this.archetype.id === 'DEFAULT' || this.archetype.id === 'FLANKER'));
    if (isAdvWhale) {
        const daze = Math.max(0, Math.min(100, Number(this.dazeValue) || 0));
        // Base 0.4..0.8s + 0.01s per daze point (max +0.8s at 80 daze -> 1.2..1.6s, keeping dazed whales responsive in combat)
        const dur = (0.4 + Math.random() * 0.4) + daze * 0.01;
        // Backwards and sideways dash indicators are 30% shorter than forward dash warnings
        return (telegraphType === 'reverse' || telegraphType === 'sideways') ? (dur * 0.70) : dur;
    }
    return (this.archetype && typeof this.archetype.windup === 'number') ? this.archetype.windup : 0.14;
};

Narwhal.prototype.startBotDashWindup = function() {
    if (this.isMothership) return;
    if (this.rmbDashBufferTimer > 0) return;
    if (typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer > 0 && typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return;
    if (this.heldDodgeball) {
        if (this.ballPickupTimer > 0) {
            return;
        }
        this.dash();
        return;
    }
    const hasCharges = this.isRobo ? ((this.fuel !== undefined ? this.fuel : this.chargeMeter * 33.3) > 5) : (this.chargeMeter >= 1.0);
    if (hasCharges && !this.isDashing && !this.isBoosting && this.dashWindupTimer <= 0 && this.retractWindupTimer <= 0 && (this.isPlayer || !this.isAiDazeLocked) && !this.isDead) {
        const windup = this._getDashWindupDuration(undefined, 'forward');
        this.dashWindupTimer = windup;
        this.dashWindupDuration = Math.max(0.01, windup);
        this.dashLockedHeading = this.angle;
        this.dashTelegraphType = 'forward';
        this.dashTelegraphSide = 0;
        this.dashTelegraphProgress = 0.0;
        this._hasPendingDashDir = false;
        this._pendingDashDirX = Math.cos(this.angle || 0);
        this._pendingDashDirY = Math.sin(this.angle || 0);
        this.hasHowledForDash = true;
        this.emitStateSound('windup_dash');
    }
}

Narwhal.prototype.startBotRetractWindup = function() {
    if (this.isMothership) return;
    if (this.lmbDashBufferTimer > 0) return;
    if (typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer > 0 && typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return;
    const hasCharges = (this.isPlayer && cheatInfiniteDashes) || (this.isRobo ? ((this.fuel !== undefined ? this.fuel : this.chargeMeter * 33.3) > 5) : (this.chargeMeter >= 1.0));
    if (hasCharges && !this.isRetracting && !this.isRetroBoosting && this.retractWindupTimer <= 0 && this.dashWindupTimer <= 0 && (this.isPlayer || !this.isAiDazeLocked) && !this.isDead) {
        const windup = this._getDashWindupDuration(undefined, 'reverse');
        this.retractWindupTimer = windup;
        this.retractWindupDuration = Math.max(0.01, windup);
        this.retractLockedHeading = this.angle;
        this.dashTelegraphType = 'reverse';
        this.dashTelegraphSide = 0;
        this.dashTelegraphProgress = 0.0;
        this._hasPendingDashDir = false;
        this._pendingDashDirX = -Math.cos(this.angle || 0);
        this._pendingDashDirY = -Math.sin(this.angle || 0);
    }
}

/**
 * Starts a directional pre-dash windup with diegetic eye & flipper telegraphing:
 * - Forward ('forward'): alignDot > 0.65 (or low lateral component)
 * - Reverse ('reverse'): alignDot < -0.25
 * - Sideways ('sideways', dashTelegraphSide = -1 | 1): perpendicular/lateral dash
 */
Narwhal.prototype.startBotDashWindupInDirection = function(dirX, dirY, opts) {
    if (this.isMothership || this.isDead || (!this.isPlayer && this.isAiDazeLocked)) return false;
    if (this.dashWindupTimer > 0 || this.retractWindupTimer > 0 || this.isDashing || this.isRetracting) return false;
    if (typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer > 0 && typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return false;
    if (this.heldDodgeball) {
        if (this.ballPickupTimer > 0) return false;
        return Boolean(this.dashInDirection(dirX, dirY));
    }

    const len = Math.hypot(dirX, dirY);
    const angle = this.angle || 0;
    const fx = Math.cos(angle);
    const fy = Math.sin(angle);
    const nx = len > 1e-6 ? dirX / len : fx;
    const ny = len > 1e-6 ? dirY / len : fy;

    const hasMs = (typeof MovementSystem !== 'undefined' && MovementSystem && typeof MovementSystem.computeAlignmentDot === 'function');
    const alignDot = hasMs ? MovementSystem.computeAlignmentDot(nx, ny, angle) : (nx * fx + ny * fy);
    const latDot = (-fy) * nx + fx * ny; // +1 = right (+Y local), -1 = left (-Y local)

    let telegraphType = 'forward';
    let telegraphSide = 0;
    if (alignDot < -0.25) {
        telegraphType = 'reverse';
        telegraphSide = 0;
    } else if (Math.abs(alignDot) <= 0.65 && Math.abs(latDot) > 0.25) {
        telegraphType = 'sideways';
        telegraphSide = (latDot >= 0) ? 1 : -1;
    }

    if (telegraphType === 'reverse' && this.lmbDashBufferTimer > 0) return false;
    if (telegraphType !== 'reverse' && this.rmbDashBufferTimer > 0) return false;

    const hasCharges = this.isRobo ? ((this.fuel !== undefined ? this.fuel : this.chargeMeter * 33.3) > 5) : (this.chargeMeter >= 1.0);
    if (!hasCharges) return false;

    const windup = this._getDashWindupDuration(opts, telegraphType);

    this._pendingDashDirX = nx;
    this._pendingDashDirY = ny;
    this._hasPendingDashDir = true;
    this.dashTelegraphType = telegraphType;
    this.dashTelegraphSide = telegraphSide;
    this.dashTelegraphProgress = 0.0;

    if (telegraphType === 'reverse') {
        this.retractWindupTimer = windup;
        this.retractWindupDuration = windup;
        this.retractLockedHeading = angle;
    } else {
        this.dashWindupTimer = windup;
        this.dashWindupDuration = windup;
        this.dashLockedHeading = angle;
        this.hasHowledForDash = true;
        this.emitStateSound('windup_dash');
    }
    return true;
}

Narwhal.prototype.retract = function() {
    if (this.isMothership) return;
    if (this.lmbDashBufferTimer > 0) return;
    if (typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer > 0 && typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return;

    if (this.isRobo) {
        if (this.isPlayer) {
            const hasFuel = (typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes) || (this.fuel !== undefined ? this.fuel > 0 : true);
            const staminaOk = (typeof this.canUseStaminaAbility === 'function') ? this.canUseStaminaAbility() : true;
            if (hasFuel && staminaOk && !this.isDead && (this.isPlayer || !this.isAiDazeLocked) && (!this.boostLockoutTimer || this.boostLockoutTimer <= 0)) {
                this.isRoboProtecting = true;
                this.isRetroBoosting = false;
                this.isRetracting = false;
                this.protectionTimer = Math.max(this.protectionTimer || 0, (typeof rmbProtectionDuration !== 'undefined') ? rmbProtectionDuration : 0.50);
                this.vx = 0;
                this.vy = 0;
                if (this.nodes) {
                    for (let n of this.nodes) { n.vx = 0; n.vy = 0; }
                }
                if (!(typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes)) {
                    this.fuel = Math.max(0, this.fuel - 10);
                    this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;
                    this._staminaDrainedThisTick = true;
                    this.stamina = (this.fuel / this.maxFuel) * (this.staminaMax || 200);
                    if (this.fuel <= 0) {
                        this.fuel = 0;
                        this.stamina = 0;
                        this.isStaminaExhausted = true;
                        this.boostLockoutTimer = 2.0;
                        this.protectionTimer = 0;
                        this.isRoboProtecting = false;
                    }
                }
                isInputDashing = false;
            }
            return;
        }

        const hasFuel = (this.fuel !== undefined ? this.fuel > 5 : this.chargeMeter >= 0.15);
        const staminaOk = (typeof this.canUseStaminaAbility === 'function') ? this.canUseStaminaAbility() : true;
        if (hasFuel && staminaOk && !this.isDead && (this.isPlayer || !this.isAiDazeLocked) && (!this.boostLockoutTimer || this.boostLockoutTimer <= 0)) {
            this.isRetroBoosting = true;
            this.isRetracting = true;
            this.boostBurnTimer = 0.50;
            this.retractWindupTimer = 0;
            this.dashWindupTimer = 0;
            this.retractSettleTimer = 0;
            this.dashSettleTimer = 0;
            // Dash rework: retro-boost dashes no longer grant invincibility or protectionTimer.

            this.vx = 0;
            this.vy = 0;
            if (this.nodes) {
                for (let n of this.nodes) { n.vx = 0; n.vy = 0; }
            }

            this.fuel = Math.max(0, (this.fuel !== undefined ? this.fuel : 70) - 20);
            this.chargeMeter = (this.fuel / (this.maxFuel || 70)) * this.maxCharges;
            this._staminaDrainedThisTick = true;
            this.stamina = (this.fuel / (this.maxFuel || 70)) * (this.staminaMax || 200);
            if (this.fuel <= 0) {
                this.fuel = 0;
                this.stamina = 0;
                this.isStaminaExhausted = true;
                this.boostLockoutTimer = 2.0;
                this.isRetroBoosting = false;
                this.isRetracting = false;
                this.boostBurnTimer = 0;
            }

            const healingPenalty = this.getDynamicHealingMultiplier();
            const retroImpulse = (typeof roboBoostThrust !== 'undefined' ? roboBoostThrust : 1008) * 0.42 * this.speedMulti * globalBaseSpeed * healingPenalty;
            this.vx -= Math.cos(this.angle) * retroImpulse;
            this.vy -= Math.sin(this.angle) * retroImpulse;

            const bufferMulti = (typeof aiDashBufferMultiplier !== 'undefined' ? aiDashBufferMultiplier : 1.15);
            this.rmbDashBufferTimer = (typeof rmbDashBufferDuration !== 'undefined' ? rmbDashBufferDuration : 0.50) * bufferMulti;
        }
        return;
    }

    const hasCharges = (this.isPlayer && cheatInfiniteDashes) || this.chargeMeter >= 1.0;
    const staminaOk = (typeof this.canUseStaminaAbility === 'function') ? this.canUseStaminaAbility() : true;
    if (hasCharges && staminaOk && !this.isRetracting && !this.isDead && (this.isPlayer || !this.isAiDazeLocked)) {
        if (!(this.isPlayer && cheatInfiniteDashes)) {
            const availableCharges = Math.floor(this.chargeMeter);
            if (availableCharges <= 1) {
                this.chargeMeter = 0.0;
            } else {
                this.chargeMeter = availableCharges - 1.0;
            }
            if (typeof this.consumeStamina === 'function') {
                this.consumeStamina(34);
            }
        }
        this.isRetracting = true;
        this.isRmbDashing = true;
        this.retractTimer = advDashDuration;
        this.retractWindupTimer = 0;
        this.dashWindupTimer = 0;
        this.retractSettleTimer = 0;
        this.dashSettleTimer = 0;
        if (typeof this.clearDashTelegraph === 'function') this.clearDashTelegraph();

        // Dash rework: RMB reverse dashes/dodges no longer grant invincibility or protectionTimer.

        // Zero existing speed and momentum so backwards velocity is not counteracted by current forwards velocity
        this.vx = 0;
        this.vy = 0;
        if (this.nodes) {
            for (let n of this.nodes) {
                n.vx = 0;
                n.vy = 0;
            }
        }

        const healingPenalty = this.getDynamicHealingMultiplier();
        const retractImpulse = advDashImpulse * this.speedMulti * globalBaseSpeed * healingPenalty;
        this.vx -= Math.cos(this.angle) * retractImpulse;
        this.vy -= Math.sin(this.angle) * retractImpulse;
        this.fastRechargePool = 1.0;

        // 0.50s buffer after RMB that prevents LMB dash (AI bots have 15% longer buffer)
        const bufferMulti = (!this.isPlayer) ? (typeof aiDashBufferMultiplier !== 'undefined' ? aiDashBufferMultiplier : 1.15) : 1.0;
        this.rmbDashBufferTimer = (typeof rmbDashBufferDuration !== 'undefined' ? rmbDashBufferDuration : 0.50) * bufferMulti;

        // RMB dash creates the same FX as LMB dash: start silt burst and water surge audio
        if (siltDisturbanceEnabled && siltTriggerDashStart) {
            spawnSiltBurst(this.x, this.y, siltAmount, this.angle, Math.PI * 0.85, 1.25, true, this.vx, this.vy);
        }

        if (this.isPlayer) {
            isInputDashing = false;
            if (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.overlayManager
                && typeof rendererPixi.overlayManager.triggerArrowDashAnim === 'function') {
                rendererPixi.overlayManager.triggerArrowDashAnim();
            }
            if (typeof sfx !== 'undefined' && typeof sfx.playDash === 'function') {
                sfx.playDash();
            }
        }
    }
}

Narwhal.prototype.canSense = function(target) {
    if (this.isInked) return false;
    if (!target || target.isDead || target.invulnTimer > 0) return false;
    if (target.isSquid && target.isHiding) return false;
    if (target.isPlayer && typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled) return false;
    const d = dist(this.x, this.y, target.x, target.y);
    if (d > advVisionDist) return false;

    if (this.isMothership) return d <= advMothershipAlertRad;
    if (typeof advVisionCone === 'undefined' || advVisionCone >= 360) return true;

    if (this.bumpMemoryTimer > 0 && this.lastBumpedEntity === target) return true;
    if (target.isDashing && d <= 260) return true;

    const angToTarget = angleBetween(this.x, this.y, target.x, target.y);
    const angleDiff = Math.abs(normalizeAngle(angToTarget - this.angle));
    return angleDiff <= (advVisionCone * Math.PI / 180);
}


Narwhal.prototype.addKill = function() {
    this.kills++;
    // Killing other whales no longer grants an automatic level upgrade;
    // levels must be gained through collecting XP orbs!

    // 3-kill HP regen mechanic: killing 3 enemies regens 1 HP
    this.killsTowardsHpRegen = (this.killsTowardsHpRegen || 0) + 1;
    if (this.killsTowardsHpRegen >= 3) {
        this.killsTowardsHpRegen = 0;
        if (this.health < this.maxHealth) {
            this.health = Math.min(this.maxHealth, this.health + 1);
        }
    }

    if ((this.isPlayer || (this.isReinforcementAI && typeof player !== 'undefined' && player && !player.isDead)) && (currentMode === 'HARVEST' || currentMode === 'ROBO')) {
        const targetPlayer = this.isPlayer ? this : player;
        targetPlayer.maxReinforcements = advMaxReinforce;
        targetPlayer.killsTowardsReinforce++;
        if (targetPlayer.killsTowardsReinforce >= advKillsPerReinforce) {
            targetPlayer.killsTowardsReinforce = 0;
            if (targetPlayer.reinforcements < targetPlayer.maxReinforcements) {
                targetPlayer.reinforcements++;
                updateReinforcementHUD();
            }
        }
    }
}

Narwhal.prototype.die = function() {
    if (this.isDead) return;
    this.isDead = true;
    this.tuskParryTimer = 0;
    if (typeof this.clearTuskImpalement === 'function') {
        this.clearTuskImpalement();
    }

    if (typeof recordDodgeballElimination === 'function') {
        recordDodgeballElimination(this);
    } else if (typeof window !== 'undefined' && typeof window.recordDodgeballElimination === 'function') {
        window.recordDodgeballElimination(this);
    } else if (typeof globalThis !== 'undefined' && typeof globalThis.recordDodgeballElimination === 'function') {
        globalThis.recordDodgeballElimination(this);
    }

    if (this.heldDodgeball) {
        this.heldDodgeball.carrier = null;
        this.heldDodgeball.state = 'NEUTRAL';
        this.heldDodgeball.team = 0;
        this.heldDodgeball.spinCharge = 0;
        this.heldDodgeball.vx = (this.vx || 0) * 0.75;
        this.heldDodgeball.vy = (this.vy || 0) * 0.75;
        const cSpd = Math.hypot(this.vx || 0, this.vy || 0);
        if (cSpd > 20) {
            this.heldDodgeball.spinSpeed = (this.vx >= 0 ? 1 : -1) * Math.min(10, cSpd / (this.heldDodgeball.radius || 21));
        }
        this.heldDodgeball.hasTouchedGround = true;
        this.heldDodgeball.wasHighElev = false;
        this.heldDodgeball = null;
    }
    this.isDodgeballCharging = false;
    this.dodgeballBarFade = 0.0;
    if (typeof this.dropFlipperItem === 'function') {
        if (this.leftFlipperItem) this.dropFlipperItem('left', (this.vx || 0) * 0.55, (this.vy || 0) * 0.55);
        if (this.rightFlipperItem) this.dropFlipperItem('right', (this.vx || 0) * 0.55, (this.vy || 0) * 0.55);
    }
    if (this.heldItem) {
        const droppedItem = this.heldItem;
        if (typeof droppedItem.drop === 'function') {
            droppedItem.drop((this.vx || 0) * 0.55, (this.vy || 0) * 0.55);
        }
        this.heldItem = null;
        this.heldItemFlipper = null;
        this.heldItemCharge = 0.0;
        this._heldItemInputSource = null;
    }
    if (typeof this.setActiveEquipmentAction === 'function') {
        this.setActiveEquipmentAction(null);
    }
    this.isShieldBashing = false;
    this.shieldBashTimer = 0.0;
    this.lastThrownDodgeball = null;

    this.retainedDeathXp = Math.round(this.getTotalXpGained() * 0.60);
    this.isRetracting = false;
    this.isRmbDashing = false;
    this.retractWindupTimer = 0;
    this.dashSettleTimer = 0;
    this.retractSettleTimer = 0;
    this.lmbDashBufferTimer = 0;
    this.rmbDashBufferTimer = 0;
    // Snapshot pre-death daze eye state before clearDaze() so severed ragdolls inherit dazed eyes
    this._deathDazeValue = Math.max(0, Math.min(100, Number(this.dazeValue) || 0));
    this._deathDazeEyeClosure = (typeof this.dazeEyeClosure === 'number')
        ? Math.max(0, Math.min(1, this.dazeEyeClosure))
        : (this._deathDazeValue >= 80 ? 1.0 : (this._deathDazeValue <= 30 ? 0.0 : (this._deathDazeValue - 30.0) / 50.0));
    this._deathWasDazedFace = Boolean(this.isDazedFaceActive || this._deathDazeValue >= 50);
    if (typeof this.clearDaze === 'function') this.clearDaze();
    else {
        this.disorientTimer = 0;
        this.dazeEffectFadeTimer = 0;
    }
    if (this.isPlayer && typeof sfx !== 'undefined' && sfx && typeof sfx.stopDazeSFX === 'function') {
        sfx.stopDazeSFX();
    }
    this.deathBubbleTimer = deathBubbleDuration;
    this.deathBubbleAccum = 0;

    this.emitStateSound('death');

    if (typeof sfx !== 'undefined' && sfx && (typeof currentMode === 'undefined' || currentMode !== 'DODGEBALL')) {
        if (this.isRobo || this.isMothership) {
            if (typeof sfx.playMetalRipAt === 'function') sfx.playMetalRipAt(this.x, this.y, true);
            else if (typeof sfx.playDeath === 'function') sfx.playDeath(this.x, this.y, true);
        } else {
            if (typeof sfx.playMeatySliceAt === 'function') sfx.playMeatySliceAt(this.x, this.y, true);
            else if (typeof sfx.playDeath === 'function') sfx.playDeath(this.x, this.y, false);
        }
    }

    if (this.isMothership) {
        if (currentMode === 'ROBO' && !this.isManual && isMissionActive) {
            let remainingMotherships = 0;
            for (let i = 0; i < entities.length; i++) {
                const e = entities[i];
                if (e && e.isMothership && !e.isDead && !e.isManual && e !== this) remainingMotherships++;
            }
            if (remainingMotherships === 0) {
                triggerVictory();
            } else {
            }
        } else if (currentMode === 'HARVEST') {
            harvestMothershipsKilledCount = (typeof harvestMothershipsKilledCount !== 'undefined') ? harvestMothershipsKilledCount + 1 : 1;
            const delay = (typeof harvestMothershipRespawnDelay !== 'undefined') ? harvestMothershipRespawnDelay : 5.0;
            harvestMothershipRespawnTimer = delay;
        }
        return;
    }

    if (this.isZombie) {
        let livingZombies = 0;
        for (let i = 0; i < entities.length; i++) {
            const e = entities[i];
            if (e && e.isZombie && !e.isDead && e !== this) livingZombies++;
        }
        const respawnDelay = (livingZombies <= zombieFastRespawnThreshold) ? zombieFastRespawnTime : zombieSlowRespawnTime;
        if (this.isPlayer) {
            isInputDashing = false;
            isInputRetracting = false;
            playerDeathTimer = respawnDelay;
            if (typeof sfx !== 'undefined' && sfx && typeof sfx.stopSwimming === 'function') {
                sfx.stopSwimming();
            }
            if (typeof sfx !== 'undefined' && sfx && typeof sfx.stopDazeSFX === 'function') {
                sfx.stopDazeSFX();
            }
            return;
        } else if (!this.isManual && currentMode === 'INFECTION') {
            zombieRespawnQueue.push({
                timer: respawnDelay,
                level: this.level
            });
            return;
        }
    }

    if (this.isPlayer) {
        isInputDashing = false;
        isInputRetracting = false;
        playerDeathTimer = playerRespawnDelaySetting;
        if (typeof sfx !== 'undefined' && sfx && typeof sfx.stopSwimming === 'function') {
            sfx.stopSwimming();
        }
        if (typeof sfx !== 'undefined' && sfx && typeof sfx.stopDazeSFX === 'function') {
            sfx.stopDazeSFX();
        }
    }
}

