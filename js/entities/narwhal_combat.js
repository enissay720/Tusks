// Narwhal Dash, Retract, Sensing, Kills & Death
const _dashVecScratch = { dirX: 1, dirY: 0, alignDot: 1, multi: 1 };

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

            if (!(this.isPlayer && cheatInfiniteDashes)) {
                this.fuel = Math.max(0, (this.fuel !== undefined ? this.fuel : 100) - 20);
                this.chargeMeter = (this.fuel / (this.maxFuel || 100)) * this.maxCharges;
                if (this.fuel <= 0) {
                    this.fuel = 0;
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
    if (hasCharges && !this.isDashing && !this.isRetracting && !this.isDead && (this.isPlayer || !this.isAiDazeLocked)) {
        if (!(this.isPlayer && cheatInfiniteDashes)) {
            const availableCharges = Math.floor(this.chargeMeter);
            if (availableCharges <= 1) {
                this.chargeMeter = 0.0;
            } else {
                this.chargeMeter = availableCharges - 1.0;
            }
        }
        const isAdvPlayer = Boolean(this.isPlayer && typeof MovementSystem !== 'undefined' && MovementSystem && MovementSystem.isAdvancedControlMode());
        let dashDirX = Math.cos(this.angle);
        let dashDirY = Math.sin(this.angle);
        let dashAlignDot = 1.0;
        let dashAlignMulti = 1.0;
        if (isAdvPlayer) {
            const inp = (typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null;
            const dv = MovementSystem.getDashVector(this, inp, _dashVecScratch);
            dashDirX = dv.dirX;
            dashDirY = dv.dirY;
            dashAlignDot = dv.alignDot;
            dashAlignMulti = dv.multi;
        }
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
            const protDur = (typeof rmbProtectionDuration !== 'undefined') ? rmbProtectionDuration : 0.50;
            this.protectionTimer = Math.max(this.protectionTimer || 0, protDur);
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
    const dashMulti = (hasMs && typeof MovementSystem.getDashMultiplier === 'function')
        ? MovementSystem.getDashMultiplier(alignDot)
        : 1.0;

    const hasCharges = (this.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes) || (this.chargeMeter >= 1.0);
    if (!hasCharges || this.isDashing || this.isRetracting) return false;
    if (!(this.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes)) {
        const availableCharges = Math.floor(this.chargeMeter);
        this.chargeMeter = (availableCharges <= 1) ? 0.0 : (availableCharges - 1.0);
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
        const protDur = (typeof rmbProtectionDuration !== 'undefined') ? rmbProtectionDuration : 0.50;
        this.protectionTimer = Math.max(this.protectionTimer || 0, protDur);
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
            if (hasFuel && !this.isDead && (this.isPlayer || !this.isAiDazeLocked) && (!this.boostLockoutTimer || this.boostLockoutTimer <= 0)) {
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
                    if (this.fuel <= 0) {
                        this.fuel = 0;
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
        if (hasFuel && !this.isDead && (this.isPlayer || !this.isAiDazeLocked) && (!this.boostLockoutTimer || this.boostLockoutTimer <= 0)) {
            this.isRetroBoosting = true;
            this.isRetracting = true;
            this.boostBurnTimer = 0.50;
            this.retractWindupTimer = 0;
            this.dashWindupTimer = 0;
            this.retractSettleTimer = 0;
            this.dashSettleTimer = 0;
            this.protectionTimer = Math.max(this.protectionTimer || 0, (typeof rmbProtectionDuration !== 'undefined') ? rmbProtectionDuration : 0.50);

            this.vx = 0;
            this.vy = 0;
            if (this.nodes) {
                for (let n of this.nodes) { n.vx = 0; n.vy = 0; }
            }

            this.fuel = Math.max(0, (this.fuel !== undefined ? this.fuel : 70) - 20);
            this.chargeMeter = (this.fuel / (this.maxFuel || 70)) * this.maxCharges;
            if (this.fuel <= 0) {
                this.fuel = 0;
                this.boostLockoutTimer = 2.0;
                this.isRetroBoosting = false;
                this.isRetracting = false;
                this.boostBurnTimer = 0;
            }

            const healingPenalty = this.getDynamicHealingMultiplier();
            const retroImpulse = (typeof roboBoostThrust !== 'undefined' ? roboBoostThrust : 1008) * 0.35 * this.speedMulti * globalBaseSpeed * healingPenalty;
            this.vx -= Math.cos(this.angle) * retroImpulse;
            this.vy -= Math.sin(this.angle) * retroImpulse;

            const bufferMulti = (typeof aiDashBufferMultiplier !== 'undefined' ? aiDashBufferMultiplier : 1.15);
            this.rmbDashBufferTimer = (typeof rmbDashBufferDuration !== 'undefined' ? rmbDashBufferDuration : 0.50) * bufferMulti;
        }
        return;
    }

    const hasCharges = (this.isPlayer && cheatInfiniteDashes) || this.chargeMeter >= 1.0;
    if (hasCharges && !this.isRetracting && !this.isDead && (this.isPlayer || !this.isAiDazeLocked)) {
        if (!(this.isPlayer && cheatInfiniteDashes)) {
            const availableCharges = Math.floor(this.chargeMeter);
            if (availableCharges <= 1) {
                this.chargeMeter = 0.0;
            } else {
                this.chargeMeter = availableCharges - 1.0;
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

        // RMB dash gives 0.50 seconds of protection
        const protDur = (typeof rmbProtectionDuration !== 'undefined') ? rmbProtectionDuration : 0.50;
        this.protectionTimer = Math.max(this.protectionTimer || 0, protDur);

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

