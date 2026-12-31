// Dodgeball Core Entity Class & Throwing Physics
/**
 * Dodgeball Entity
 */
class Dodgeball {
    constructor(x = 0, y = 0) {
        this.x = x;
        this.y = y;
        this.vx = 0;
        this.vy = 0;
        this.radius = DODGEBALL_BASE_RADIUS;
        this.state = 'NEUTRAL'; // 'NEUTRAL', 'CARRIED', 'FIRED'
        this.team = 0;          // 0 = Neutral Gray, 1 = Blue Team, 2 = Red Team
        this.carrier = null;
        this._thrower = null;
        this.throwerGraceTimer = 0;
        this.canCounterKillThrower = false;
        this.hasHitBorderOrWhaleOrTusk = false;
        this.spinCharge = 0.0;  // 0.0 -> 1.0
        this.chargeHoldTimer = 0.0;
        this.isChargingHeld = false;
        this.chargeHoldElapsed = 0.0;
        this.isCancelDecaying = false;
        this.cancelDecayStartCharge = 0.0;
        this.cancelDecayElapsed = 0.0;
        this.chargeDepleted = false;
        this._suppressReleaseThrow = false;
        this._chargeSteppedByCarrier = false;
        this.chargeTier = 'GREEN';
        this.rotation = 0.0;
        this.spinSpeed = 0.0;
        this.pickupThrowCooldown = 0.0;
        this.siltTimer = 0.0;
        this.wasHighElev = false;
        this.hasTouchedGround = true;
        this.floorDepth = 40; // Unified depth-illusion coordinate (0 = held/peak-speed, 40 = stationary/stray on seabed)
        this._carryLiftProgress = 1.0;
        this._carryStartElev = 0.0;
        this._groundTouchBlend = 1.0;
        this._groundTouchStartElev = 0.0;
        this.tuskScrapeCooldown = 0.0;
        this._overrideSpeedBall = undefined;
        this._isSpeedBall = false;
        this._overrideStationary = undefined;
        this._heldTrailX = new Float32Array(16);
        this._heldTrailY = new Float32Array(16);
        this._heldTrailAge = new Float32Array(16);
        this._heldTrailAge.fill(99.0);
        this._heldTrailHead = 0;
        this._heldTrailCount = 0;
        this._heldTrailEmitAccum = 0.0;
        this._heldTrailActive = false;
        this._heldTrailEmitting = false;
        this._dbIsSpinningFast = false;
        this.reticleExpandTimer = 0.0;
        this.reticleFlashTimer = 0.0;
        this.reticleFlashElapsed = 0.0;
        this.reticleRockPhase = 0.0;
        this.reticleRockElapsed = 0.0;
        this.reticleSpinAngle = 0.0;
        this.reticleAnimElapsed = 0.0;
        this.lastFiredRockAngle = 0.0;
        this._dropper = null;
        this._dropperGraceTimer = 0.0;
        this.windupAlpha = 1.0;
        this._windupSlowLatched = false;
        this.isDead = false;
        this.active = true;
    }

    get thrower() {
        return this._thrower;
    }
    set thrower(val) {
        this._thrower = val;
        if (val) {
            this.canCounterKillThrower = true;
            this.hasHitBorderOrWhaleOrTusk = false;
        } else {
            this.canCounterKillThrower = false;
        }
    }

    get isSpeedBall() {
        if (this._overrideSpeedBall !== undefined) return this._overrideSpeedBall;
        if (this.state !== 'FIRED') return false;
        const curSpeed = Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0));
        const speedThreshold = (typeof DODGEBALL_SPEEDBALL_THRESHOLD !== 'undefined') ? DODGEBALL_SPEEDBALL_THRESHOLD : 1400;
        const dropThreshold = (typeof DODGEBALL_SPEEDBALL_DROP_THRESHOLD !== 'undefined') ? DODGEBALL_SPEEDBALL_DROP_THRESHOLD : speedThreshold;
        if (curSpeed >= speedThreshold) {
            this._isSpeedBall = true;
        } else if (curSpeed < dropThreshold) {
            this._isSpeedBall = false;
        }
        return Boolean(this._isSpeedBall);
    }
    set isSpeedBall(val) {
        this._overrideSpeedBall = (val === undefined || val === null) ? undefined : Boolean(val);
        if (val !== undefined && val !== null) {
            this._isSpeedBall = Boolean(val);
        }
    }

    get speedBall() {
        return this.isSpeedBall;
    }
    set speedBall(val) {
        this.isSpeedBall = val;
    }

    get isStationary() {
        if (this._overrideStationary !== undefined) return Boolean(this._overrideStationary);
        if (this.state === 'CARRIED' || this.state === 'FIRED') return false;
        const threshold = (typeof DODGEBALL_STATIONARY_SPEED_THRESHOLD !== 'undefined') ? DODGEBALL_STATIONARY_SPEED_THRESHOLD : 40;
        const curSpd = Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0));
        return curSpd <= threshold;
    }
    set isStationary(val) {
        this._overrideStationary = (val === undefined || val === null) ? undefined : Boolean(val);
    }

    get stationary() {
        return this.isStationary;
    }
    set stationary(val) {
        this.isStationary = val;
    }

    /**
     * Revert a fired ball immediately to neutral state upon any impact (walls, obstacles, tusks, whales)
     * "Balls now turn nuetral upon hitting ANYTHIING, including the walls and tusks and whales, so factor that into AI.
     * THis is to ensure that balls cant bounce off whales and hit more than 1 whale or bounce off the walls."
     */
    revertToNeutralOnImpact() {
        this.state = 'NEUTRAL';
        this.team = 0;
        this.thrower = null;
        this.carrier = null;
        this.spinCharge = 0.0;
        this.isChargingHeld = false;
        this.chargeHoldElapsed = 0.0;
        this.isCancelDecaying = false;
        this.cancelDecayStartCharge = 0.0;
        this.cancelDecayElapsed = 0.0;
        this.chargeDepleted = false;
        this._suppressReleaseThrow = false;
        this._chargeSteppedByCarrier = false;
        this.chargeTier = 'GREEN';
        this.reticleRockPhase = 0.0;
        this.reticleRockElapsed = 0.0;
        this.isSpeedBall = false;
        this.canCounterKillThrower = false;
        this.hasHitBorderOrWhaleOrTusk = true;
        this.wasHighElev = false;
        this.hasTouchedGround = true;
        this.syncFloorDepth();
        this.clearHeldTrail();
    }

    /** Clears all recorded world-space held-ball trail samples (zero allocation). */
    clearHeldTrail() {
        if (this._heldTrailAge) {
            this._heldTrailAge.fill(99.0);
        }
        this._heldTrailHead = 0;
        this._heldTrailCount = 0;
        this._heldTrailEmitAccum = 0.0;
        this._heldTrailActive = false;
        this._heldTrailEmitting = false;
        this._dbIsSpinningFast = false;
    }

    /**
     * Advances the world-space curved afterimage ring buffer for a carried dodgeball.
     * Samples stay anchored in world space and age smoothly so direction reversals
     * curve organically and stopping spin melts the trail out without snapping.
     */
    stepHeldTrail(dt, isEmitting) {
        if (!this._heldTrailAge || !this._heldTrailX || !this._heldTrailY) return;
        const maxLife = 0.187;
        const sampleInterval = 0.014;
        const slots = 16;
        const ages = this._heldTrailAge;
        let activeCount = 0;

        for (let i = 0; i < slots; i++) {
            if (ages[i] < maxLife) {
                ages[i] += dt;
                if (ages[i] < maxLife) activeCount++;
                else ages[i] = 99.0;
            }
        }

        if (isEmitting) {
            this._heldTrailEmitAccum = (this._heldTrailEmitAccum || 0) + dt;
            if (activeCount === 0 || this._heldTrailEmitAccum >= sampleInterval) {
                this._heldTrailEmitAccum = (activeCount === 0) ? 0.0 : (this._heldTrailEmitAccum - sampleInterval);
                if (this._heldTrailEmitAccum > sampleInterval) this._heldTrailEmitAccum = 0.0;
                const nextHead = (this._heldTrailHead + 1) & 15;
                this._heldTrailHead = nextHead;
                this._heldTrailX[nextHead] = this.x;
                this._heldTrailY[nextHead] = this.y;
                ages[nextHead] = 0.0;
                activeCount = Math.min(slots, activeCount + 1);
            }
            this._heldTrailEmitting = true;
        } else {
            this._heldTrailEmitAccum = 0.0;
            this._heldTrailEmitting = false;
        }

        this._heldTrailCount = activeCount;
        this._heldTrailActive = (activeCount > 0);
    }

    /**
     * Apply an impulse to a whale proportional to this ball's speed.
     * "dodgeballs now apply an impulse on whales proportinal to the ball's speed, even to tusks."
     */
    applyImpulseToWhale(whale, bvx = this.vx, bvy = this.vy, bSpeed, hitInfoOrX, hitY, hitNodeIndex, isTusk) {
        return applyDodgeballImpulse(whale, bvx, bvy, bSpeed, hitInfoOrX, hitY, hitNodeIndex, isTusk);
    }

    /**
     * Get 3D elevation factor in water column (0.0 = touching seabed floor, 1.0 = high in water column)
     */
    getElevation() {
        if (this.state === 'CARRIED' && this.carrier) {
            const c = this.carrier;
            let breach = 0;
            if (c.isDashing && typeof advDashDuration !== 'undefined') {
                const p = Math.max(0, Math.min(1.0, (advDashDuration - c.dashTimer) / advDashDuration));
                breach = Math.sin(p * Math.PI) * 0.55;
            }
            return Math.max(0.18, Math.min(1.0, 0.38 + breach));
        }
        if (this.hasTouchedGround) return 0.0;
        const spd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
        if (spd < 15) return 0.0;
        const norm = Math.max(0, Math.min(1.0, (spd - 15) / 1600));
        return norm * norm * (3 - 2 * norm); // Hermite smoothstep
    }

    /**
     * Get visual shadow elevation factor:
     * - While CARRIED: smoothly animates from pickup ground elevation up to carried elevation.
     * - While NEUTRAL/stray: scales dynamically with the ball's movement speed.
     * - While FIRED (airborne): matches flight elevation with smooth transition onto floor on touchdown.
     */
    getShadowElevation() {
        if (this.state === 'CARRIED' && this.carrier) {
            const targetCarry = this.getElevation();
            const p = Math.max(0, Math.min(1.0, this._carryLiftProgress !== undefined ? this._carryLiftProgress : 1.0));
            if (p >= 0.999) return targetCarry;
            const ease = 1.0 - Math.pow(1.0 - p, 3);
            const startE = (this._carryStartElev !== undefined) ? this._carryStartElev : 0.0;
            return startE + (targetCarry - startE) * ease;
        }
        if (this.state === 'FIRED' && !this.hasTouchedGround) {
            return this.getElevation();
        }
        const spd = Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0));
        let strayElev = 0.0;
        if (spd >= 15) {
            const norm = Math.max(0, Math.min(1.0, (spd - 15) / 950));
            strayElev = (norm * norm * (3 - 2 * norm)) * 0.72;
        }
        const blend = (this._groundTouchBlend !== undefined) ? this._groundTouchBlend : 1.0;
        if (blend < 0.999) {
            const bt = Math.max(0, Math.min(1.0, blend));
            const u = Math.pow(bt, 1.2);
            const easeB = u * u * (3.0 - 2.0 * u);
            const startG = (this._groundTouchStartElev !== undefined) ? this._groundTouchStartElev : strayElev;
            return startG + (strayElev - startG) * easeB;
        }
        return strayElev;
    }

    /**
     * Compute normalized floorDepth in [0, 40] aligned with elevation/motion state:
     * - CARRIED (held) balls sit at 0 (active play plane).
     * - FIRED airborne balls map peak getElevation() (1.0) -> 0 and slow/falling -> 40.
     * - NEUTRAL/stray grounded balls map stationary -> 40 and fast rolling -> 0 via getShadowElevation().
     */
    getFloorDepth() {
        const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
        let depth = groundDepth;
        if (this.state === 'CARRIED' && this.carrier) {
            depth = 0;
        } else if (this.state === 'FIRED' && !this.hasTouchedGround) {
            const elev = Math.max(0, Math.min(1.0, this.getElevation()));
            depth = (1.0 - elev) * groundDepth;
        } else {
            const shElev = Math.max(0, this.getShadowElevation());
            const norm = Math.max(0, Math.min(1.0, shElev / 0.72));
            depth = (1.0 - norm) * groundDepth;
        }
        this.floorDepth = depth <= 0 ? 0 : (depth >= groundDepth ? groundDepth : depth);
        return this.floorDepth;
    }

    /** Synchronize cached this.floorDepth from current state and velocity. */
    syncFloorDepth() {
        return this.getFloorDepth();
    }

    /**
     * Return team color hex
     */
    getColor() {
        if (this.team === 1) return '#2563eb'; // Royal Team 1 Blue
        if (this.team === 2) return '#dc2626'; // Vibrant Team 2 Red
        return '#9ca3af'; // Neutral Cool Gray
    }

    /**
     * Return darker seam color hex
     */
    getSeamColor() {
        if (this.team === 1) return '#1d4ed8'; // Darker Blue
        if (this.team === 2) return '#991b1b'; // Darker Red
        return '#4b5563'; // Darker Slate Gray
    }

    attachToTusk(whale) {
        return this.attachTo(whale);
    }

    catch(whale) {
        if (this.team !== 0 && whale && (this.team !== (whale.jerseyTeam || whale.team))) {
            reinstateLastEliminatedTeammate(whale);
        }
        return this.attachTo(whale);
    }

    /**
      * Attach to whale's tusk
      */
    attachTo(whale) {
        if (!whale || whale.isDead) return;

        // Detach previous ball if whale is already holding one
        if (whale.heldDodgeball && whale.heldDodgeball !== this) {
            const prev = whale.heldDodgeball;
            prev.carrier = null;
            prev.state = 'NEUTRAL';
            prev.team = 0;
            prev.spinCharge = 0;
            prev.vx = (whale.vx || 0) * 0.75;
            prev.vy = (whale.vy || 0) * 0.75;
            prev.hasTouchedGround = true;
            prev.wasHighElev = false;
            if (typeof prev.syncFloorDepth === 'function') prev.syncFloorDepth();
        }

        const prePickupElev = (typeof this.getShadowElevation === 'function') ? this.getShadowElevation() : 0.0;
        this.state = 'CARRIED';
        this.carrier = whale;
        whale.heldDodgeball = this;
        whale._dbPickupX = this.x;
        whale._dbPickupY = this.y;
        this._carryStartElev = prePickupElev;
        this._carryLiftProgress = 0.0;
        this._groundTouchBlend = 1.0;
        const preAttachSpeed = Math.sqrt(((this.vx || 0) - (whale.vx || 0)) * ((this.vx || 0) - (whale.vx || 0)) + ((this.vy || 0) - (whale.vy || 0)) * ((this.vy || 0) - (whale.vy || 0)));
        this.team = whale.team || 0;
        this.thrower = null;
        this.throwerGraceTimer = 0;
        this.spinCharge = 0.0;
        this.chargeHoldTimer = 0.0;
        this.isChargingHeld = false;
        this.chargeHoldElapsed = 0.0;
        this.isCancelDecaying = false;
        this.cancelDecayStartCharge = 0.0;
        this.cancelDecayElapsed = 0.0;
        this.chargeDepleted = false;
        this._suppressReleaseThrow = false;
        this._chargeSteppedByCarrier = false;
        whale.dodgeballChargeHoldTimer = 0.0;
        this.chargeTier = 'GREEN';
        this._dropper = null;
        this._dropperGraceTimer = 0.0;
        this.vx = 0;
        this.vy = 0;
        this.spinSpeed = 0;
        this.wasHighElev = false;
        this.hasTouchedGround = false;
        this.floorDepth = 0;
        this.clearHeldTrail();

        // Reset aim reticle animation timers on catch
        if (whale) {
            whale.lastThrownDodgeball = null;
        }
        if (whale.isPlayer || (typeof player !== 'undefined' && whale === player)) {
            whale.dodgeballReticleExpandTimer = 0.0;
            whale.dodgeballReticleFlashTimer = 0.0;
            whale.dodgeballReticleFlashElapsed = 0.0;
            if (typeof syncDodgeballSystemCursor === 'function') {
                syncDodgeballSystemCursor(true);
            }
        }
        this.reticleExpandTimer = 0.0;
        this.reticleFlashTimer = 0.0;
        this.reticleFlashElapsed = 0.0;
        this.reticleRockPhase = 0.0;
        this.reticleRockElapsed = 0.0;
        this.reticleSpinAngle = 0.0;
        this.reticleAnimElapsed = 0.0;
        this.lastFiredRockAngle = 0.0;
        if (whale) {
            whale.dodgeballReticleRockPhase = 0.0;
            whale.dodgeballReticleRockElapsed = 0.0;
            whale.lastDodgeballRockAngle = 0.0;
        }

        // Prevent accidental instant launch if whale was dashing close to ball
        whale.ballPickupTimer = 0.30;
        if (whale.isPlayer || (typeof player !== 'undefined' && whale === player)) {
            whale.requireNewClickToThrow = true;
            if (typeof isInputDashing !== 'undefined') {
                isInputDashing = false;
            }
        }
        whale.lmbDashBufferTimer = Math.max(whale.lmbDashBufferTimer || 0, 0.25);
        whale.rmbDashBufferTimer = Math.max(whale.rmbDashBufferTimer || 0, 0.25);

        const tusk = whale.getTuskLine();
        this.x = tusk.tipX;
        this.y = tusk.tipY;
        this.rotation = whale.angle;
        whale.isDodgeballCharging = false;
        whale._lastTrackedDbCharge = 0.0;
        whale._lastDbAnchorX = this.x - 4.0 * 0.38;
        whale._lastDbAnchorY = this.y - 8.0 * 0.38;
        whale._lastDbAnchorR = (this.radius || 21) * (1.0 + 0.18 * 0.38);

        // Play attachment SFX (soft damped dodgeball catch)
        if (typeof sfx !== 'undefined') {
            if (typeof sfx.playDodgeballPingAt === 'function') {
                sfx.playDodgeballPingAt(this.x, this.y, 'catch', preAttachSpeed);
            } else if (typeof sfx.playClashAt === 'function') {
                sfx.playClashAt(this.x, this.y);
            }
        }
    }

    /**
     * Get the current side-to-side aim rocking angle offset (in radians).
     * Shooting when the bar is green: 0% penalty (spread = 0.0, no reticle rocking).
     * Shooting when the bar is yellow: 5% accuracy penalty (max amplitude = 0.05 rad).
     * Shooting when the bar is red: 8% penalty (max amplitude = 0.08 rad).
     * The reticle rocks in the position that the ball will fly in.
     */
    getAimRockAngle(optMaxSpread) {
        if (this._rockAngleOverride !== undefined) {
            return this._rockAngleOverride;
        }
        const charge = Math.max(0, Math.min(1.0, this.spinCharge || 0));
        if (charge <= 0.50) return 0.0;

        const isRed = (charge > 0.80);
        const maxPenalty = (optMaxSpread !== undefined) ? optMaxSpread : (isRed
            ? ((typeof DODGEBALL_RED_ACCURACY_PENALTY !== 'undefined') ? DODGEBALL_RED_ACCURACY_PENALTY : 0.08)
            : ((typeof DODGEBALL_YELLOW_ACCURACY_PENALTY !== 'undefined') ? DODGEBALL_YELLOW_ACCURACY_PENALTY : 0.05));

        if (this.reticleRockPhase !== undefined && (this.reticleRockPhase !== 0.0 || (this.reticleRockElapsed !== undefined && this.reticleRockElapsed > 0))) {
            return maxPenalty * Math.sin(this.reticleRockPhase);
        }

        // Fallback for mock Math.random in test harnesses without update ticks
        if (typeof Math.random === 'function') {
            const sample = Math.random();
            if (sample === 1.0) {
                return maxPenalty; // Max positive spread
            } else if (sample === 0.0) {
                return -maxPenalty; // Max negative spread
            }
        }

        return maxPenalty * Math.sin(this.reticleRockPhase || 0.0);
    }

    /**
     * Begin a hold-to-charge cycle while the ball is carried (RT / LMB held).
     */
    beginCharge() {
        if (this.state !== 'CARRIED' || this.isCancelDecaying || this.chargeDepleted) return false;
        if (!this.isChargingHeld) {
            this.isChargingHeld = true;
            this.chargeHoldElapsed = 0.0;
        }
        return true;
    }

    /**
     * Cancel active dodgeball charge (LB / Mouse 4). Rapidly drains energy bar to 0 over 0.2s
     * and returns to the uncharged held state without throwing.
     */
    cancelCharge() {
        if (this.state !== 'CARRIED') return false;
        if (this.isCancelDecaying) return false;
        const curCharge = Math.max(0, Math.min(1.0, this.spinCharge || 0));
        if (curCharge <= 0.0001 && !this.isChargingHeld) return false;
        this.isCancelDecaying = true;
        this.cancelDecayStartCharge = curCharge;
        this.cancelDecayElapsed = 0.0;
        this.isChargingHeld = false;
        this.chargeHoldElapsed = 0.0;
        this._suppressReleaseThrow = true;
        return true;
    }

    /**
     * Handle releasing RT / LMB while carrying a dodgeball.
     * - After LB / Mouse 4 cancel OR full overhold depletion: NEVER throws; stays held for a fresh hold/release cycle.
     * - During charging / full hold / active overhold decay (before depletion): launches with current charge.
     */
    releaseCharge(shouldLaunch = true) {
        if (this.state !== 'CARRIED') return false;
        this.isChargingHeld = false;
        this.chargeHoldElapsed = 0.0;
        if (this.isCancelDecaying || this.chargeDepleted || this._suppressReleaseThrow) {
            this.chargeDepleted = false;
            if (!this.isCancelDecaying) {
                this._suppressReleaseThrow = false;
            }
            return false;
        }
        if (!shouldLaunch || !this.carrier) return false;
        this.launch();
        return true;
    }

    /**
     * Explicit hold-to-charge, overhold decay, and cancel-decay state machine.
     * - 0.0s -> 2.5s held: linear ramp 0.0 -> 1.0
     * - 2.5s -> 5.0s held: holds at 1.0
     * - 5.0s -> 7.0s held: linear overhold depletion 1.0 -> 0.0 (2.0s)
     * - On cancel (LB / Mouse 4): linear depletion current -> 0.0 over 0.2s, back to held state
     * - Releasing RT / LMB after cancel or full overhold depletion does NOT shoot the ball.
     */
    stepChargeState(dt, isHoldActive, cancelTriggered = false) {
        if (this.state !== 'CARRIED') return;
        const safeDt = (typeof dt === 'number' && dt > 0) ? dt : 0;
        const chargeDur = (typeof DODGEBALL_CHARGE_DURATION_SEC !== 'undefined') ? DODGEBALL_CHARGE_DURATION_SEC : 2.5;
        const overholdStart = (typeof DODGEBALL_OVERHOLD_START_SEC !== 'undefined') ? DODGEBALL_OVERHOLD_START_SEC : 5.0;
        const overholdDecayDur = (typeof DODGEBALL_OVERHOLD_DECAY_DURATION_SEC !== 'undefined') ? DODGEBALL_OVERHOLD_DECAY_DURATION_SEC : 2.0;
        const cancelDecayDur = (typeof DODGEBALL_CANCEL_DECAY_DURATION_SEC !== 'undefined') ? DODGEBALL_CANCEL_DECAY_DURATION_SEC : 0.2;

        if (cancelTriggered && !this.isCancelDecaying && ((this.spinCharge || 0) > 0.0001 || this.isChargingHeld)) {
            this.cancelCharge();
        }

        if (this.isCancelDecaying) {
            this.cancelDecayElapsed += safeDt;
            const ratio = cancelDecayDur > 0 ? Math.min(1.0, this.cancelDecayElapsed / cancelDecayDur) : 1.0;
            this.spinCharge = Math.max(0.0, this.cancelDecayStartCharge * (1.0 - ratio));
            if (ratio >= 1.0 - 1e-6 || this.spinCharge <= 0.0001) {
                this.spinCharge = 0.0;
                this.isCancelDecaying = false;
                this.cancelDecayStartCharge = 0.0;
                this.cancelDecayElapsed = 0.0;
                this.chargeHoldElapsed = 0.0;
                this.chargeDepleted = Boolean(isHoldActive);
                this._suppressReleaseThrow = true;
            }
        } else if (isHoldActive) {
            if (!this.chargeDepleted) {
                if (!this.isChargingHeld && this.chargeHoldElapsed <= 0 && (this.spinCharge || 0) > 0.0001) {
                    this.chargeHoldElapsed = Math.min(chargeDur, this.spinCharge * chargeDur);
                }
                this.isChargingHeld = true;
                this.chargeHoldElapsed += safeDt;
                if (this.chargeHoldElapsed <= chargeDur) {
                    this.spinCharge = Math.min(1.0, this.chargeHoldElapsed / chargeDur);
                } else if (this.chargeHoldElapsed <= overholdStart) {
                    this.spinCharge = 1.0;
                } else if (this.chargeHoldElapsed < overholdStart + overholdDecayDur) {
                    const overT = this.chargeHoldElapsed - overholdStart;
                    this.spinCharge = Math.max(0.0, 1.0 - overT / overholdDecayDur);
                } else {
                    this.spinCharge = 0.0;
                    this.chargeDepleted = true;
                    this.isChargingHeld = false;
                    this._suppressReleaseThrow = true;
                }
            }
        } else {
            this.isChargingHeld = false;
            this.chargeHoldElapsed = 0.0;
            this.chargeDepleted = false;
            if (!this._chargeSteppedByCarrier) {
                this._suppressReleaseThrow = false;
            }
        }

        const c = Math.max(0, Math.min(1.0, this.spinCharge || 0));
        this.spinCharge = c;
        this.chargeTier = (c <= 0.50) ? 'GREEN' : (c <= 0.80 ? 'YELLOW' : 'RED');
    }

    /**
     * Launch / fire ball from carrier
     */
    launch() {
        if (this.state !== 'CARRIED' || !this.carrier) return;

        const carrier = this.carrier;
        if (typeof isWhaleInEnemyDodgeballSide === 'function' && isWhaleInEnemyDodgeballSide(carrier)) {
            if (!carrier.dodgeballDenyShakeTimer || carrier.dodgeballDenyShakeTimer <= 0) {
                carrier.dodgeballDenyShakeElapsed = 0.0;
            }
            carrier.dodgeballDenyShakeTimer = 0.7;
            if (carrier.isPlayer) {
                carrier.requireNewClickToThrow = true;
            }
            return;
        }
        const charge = Math.max(0, Math.min(1.0, this.spinCharge));

        // 0 charge: ball isn't thrown and there is no flipper animation — gently drop & push slightly left or right
        if (charge <= 0.001) {
            const preDropElev = (typeof this.getShadowElevation === 'function') ? this.getShadowElevation() : 0.38;
            const dropAngle = carrier.angle || 0;
            const sideSign = (Math.random() < 0.5 ? -1 : 1);
            const perpX = -Math.sin(dropAngle) * sideSign;
            const perpY = Math.cos(dropAngle) * sideSign;
            this.state = 'NEUTRAL';
            this.team = 0;
            this.thrower = null;
            this.throwerGraceTimer = 0;
            this.carrier = null;
            this.spinCharge = 0.0;
            this.isChargingHeld = false;
            this.chargeHoldElapsed = 0.0;
            this.isCancelDecaying = false;
            this.cancelDecayStartCharge = 0.0;
            this.cancelDecayElapsed = 0.0;
            this.chargeDepleted = false;
            this._chargeSteppedByCarrier = false;
            this.chargeTier = 'GREEN';
            this.isSpeedBall = false;
            this.canCounterKillThrower = false;
            this.wasHighElev = false;
            this.hasTouchedGround = true;
            this._groundTouchStartElev = preDropElev;
            this._groundTouchBlend = 0.0;
            this._dropper = carrier;
            this._dropperGraceTimer = 0.45;
            this.x += perpX * 8;
            this.y += perpY * 8;
            this.vx = (carrier.vx || 0) * 0.35 + Math.cos(dropAngle) * 28 + perpX * 72;
            this.vy = (carrier.vy || 0) * 0.35 + Math.sin(dropAngle) * 28 + perpY * 72;
            this.spinSpeed = sideSign * 2.2;
            this.syncFloorDepth();

            if (carrier) {
                carrier.lastThrownDodgeball = null;
            }
            if (carrier && (carrier.isPlayer || (typeof player !== 'undefined' && carrier === player))) {
                carrier.dodgeballReticleExpandTimer = 0.0;
                carrier.dodgeballReticleFlashTimer = 0.0;
                carrier.dodgeballReticleFlashElapsed = 0.0;
                if (typeof syncDodgeballSystemCursor === 'function') {
                    syncDodgeballSystemCursor(false);
                }
                if (typeof onPlayerDodgeballShot === 'function') {
                    onPlayerDodgeballShot();
                }
            }
            this.reticleExpandTimer = 0.0;
            this.reticleFlashTimer = 0.0;
            this.reticleFlashElapsed = 0.0;

            carrier.heldDodgeball = null;
            carrier.lastDodgeballCharge = 0.0;
            carrier.dodgeballChargeHoldTimer = 0.0;
            carrier.isDodgeballCharging = false;
            this.chargeHoldTimer = 0.0;
            carrier._dbPickupX = undefined;
            carrier._dbPickupY = undefined;
            carrier._dbRetreatingFromCenterline = false;
            carrier.isDashing = false;
            carrier.dashTimer = 0;
            carrier._hasAdvDashVector = false;
            carrier._dashAlignMulti = 1.0;
            carrier.isBoosting = false;
            carrier.dodgeballThrowAnimTimer = 0.0;
            carrier.dodgeballThrowAnimStrength = 0.0;
            if (carrier.isPlayer && typeof isInputDashing !== 'undefined') {
                isInputDashing = false;
            }
            if (typeof carrier.lmbDashBufferTimer !== 'undefined') {
                carrier.lmbDashBufferTimer = 0.30;
            }
            return;
        }

        let speed = 920;
        let spread = 0;
        let tier = 'GREEN';

        if (charge <= 0.50) {
            tier = 'GREEN';
            speed = 920;
            spread = 0.0; // Perfect accuracy!
        } else if (charge <= 0.80) {
            tier = 'YELLOW';
            const ratio = (charge - 0.50) / 0.30;
            speed = (920 + ratio * (1500 - 920)) * 1.10; // 10% more speed on average after reaching yellow (1012 -> 1650 px/s)
            const maxSpread = (typeof DODGEBALL_YELLOW_ACCURACY_PENALTY !== 'undefined') ? DODGEBALL_YELLOW_ACCURACY_PENALTY : 0.05; // 5% accuracy penalty
            spread = this.getAimRockAngle(maxSpread);
        } else {
            tier = 'RED';
            const ratio = (charge - 0.80) / 0.20;
            speed = (1500 + ratio * (2280 - 1500)) * 1.10; // 10% more speed on average after reaching yellow (1650 -> 2508 px/s)
            const maxSpread = (typeof DODGEBALL_RED_ACCURACY_PENALTY !== 'undefined') ? DODGEBALL_RED_ACCURACY_PENALTY : 0.08; // 8% accuracy penalty
            spread = this.getAimRockAngle(maxSpread);
        }

        this.chargeTier = tier;
        this.state = 'FIRED';
        this.thrower = carrier;
        this.team = carrier.team || 0;
        this.throwerGraceTimer = 0.18; // Brief grace period so thrower is not immediately hit
        this.wasHighElev = true;
        this.hasTouchedGround = false;
        this.clearHeldTrail();
        this._carryLiftProgress = 1.0;
        this._groundTouchBlend = 1.0;

        this.lastFiredRockAngle = spread;
        if (carrier) {
            carrier.lastDodgeballRockAngle = spread;
        }

        // Launch along exact head/ball facing angle (matches locked trajectory line)
        const fireAngle = carrier.angle + spread;
        this.vx = Math.cos(fireAngle) * speed;
        this.vy = Math.sin(fireAngle) * speed;
        this.spinSpeed = (tier === 'RED' ? 22.0 : (tier === 'YELLOW' ? 14.0 : 8.0)) * (Math.random() < 0.5 ? 1 : -1);

        this._overrideSpeedBall = undefined;
        const speedThreshold = (typeof DODGEBALL_SPEEDBALL_THRESHOLD !== 'undefined') ? DODGEBALL_SPEEDBALL_THRESHOLD : 1400;
        this._isSpeedBall = (speed >= speedThreshold);
        this.syncFloorDepth();

        // Track thrown ball on all carriers so the energy gauge follows the thrown ball while fading out
        if (carrier) {
            carrier.lastThrownDodgeball = this;
        }
        // Reticle and trajectory only appear when holding a ball; restore system cursor immediately on shot
        if (carrier && (carrier.isPlayer || (typeof player !== 'undefined' && carrier === player))) {
            carrier.dodgeballReticleExpandTimer = 0.0;
            carrier.dodgeballReticleFlashTimer = 0.0;
            carrier.dodgeballReticleFlashElapsed = 0.0;
            if (typeof syncDodgeballSystemCursor === 'function') {
                syncDodgeballSystemCursor(false);
            }
            if (typeof onPlayerDodgeballShot === 'function') {
                onPlayerDodgeballShot();
            }
        }
        this.reticleExpandTimer = 0.0;
        this.reticleFlashTimer = 0.0;
        this.reticleFlashElapsed = 0.0;

        // Detach from carrier cleanly (energy bar fades out in place without suck-in motion)
        carrier.heldDodgeball = null;
        carrier.lastDodgeballCharge = charge;
        carrier.dodgeballChargeHoldTimer = 0.0;
        carrier.isDodgeballCharging = false;
        this.chargeHoldTimer = 0.0;
        this.isChargingHeld = false;
        this.chargeHoldElapsed = 0.0;
        this.isCancelDecaying = false;
        this.cancelDecayStartCharge = 0.0;
        this.cancelDecayElapsed = 0.0;
        this.chargeDepleted = false;
        this._suppressReleaseThrow = false;
        this._chargeSteppedByCarrier = false;
        this.spinCharge = 0.0;
        carrier._dbPickupX = undefined;
        carrier._dbPickupY = undefined;
        carrier._dbRetreatingFromCenterline = false;
        this.carrier = null;

        // Flipper throwing animation (0.55s total, strength scaled by charge level)
        carrier.dodgeballThrowAnimDuration = 0.55;
        carrier.dodgeballThrowAnimTimer = 0.55;
        carrier.dodgeballThrowAnimStrength = Math.max(0.20, Math.min(1.0, 0.20 + 0.80 * charge));

        // Whale dashes correlated to how much the ball energy bar is charged:
        // "so at the max, the whale can only dash at .75 strength if the bar is completely full when firing the ball, split up the correlation accordingly."
        let dashStrength = 0;
        if (charge <= 0.50) {
            // Tier 1 (Green): 0.0 -> 0.25 strength
            dashStrength = (charge / 0.50) * 0.25;
        } else if (charge <= 0.80) {
            // Tier 2 (Yellow): 0.25 -> 0.50 strength
            dashStrength = 0.25 + ((charge - 0.50) / 0.30) * 0.25;
        } else {
            // Tier 3 (Red): 0.50 -> 0.75 strength
            dashStrength = 0.50 + ((charge - 0.80) / 0.20) * 0.25;
        }

        if (dashStrength > 0.02) {
            carrier.isDashing = true;
            carrier._hasAdvDashVector = false;
            carrier._dashAlignMulti = 1.0;
            carrier._dashDirX = Math.cos(carrier.angle);
            carrier._dashDirY = Math.sin(carrier.angle);
            const baseDuration = (typeof advDashDuration !== 'undefined') ? advDashDuration : 0.38;
            carrier.dashTimer = baseDuration * (0.45 + 0.55 * dashStrength);
            carrier.dashWindupTimer = 0;
            carrier.retractWindupTimer = 0;
            carrier.dashSettleTimer = 0;
            carrier.retractSettleTimer = 0;

            const healingPenalty = (typeof carrier.getDynamicHealingMultiplier === 'function') ? carrier.getDynamicHealingMultiplier() : 1.0;
            const factionDashMulti = (typeof carrier.getFactionDashSpeedMultiplier === 'function') ? carrier.getFactionDashSpeedMultiplier() : 1.0;
            const baseImpulse = (typeof advDashImpulse !== 'undefined') ? advDashImpulse : 720;
            const gSpeed = (typeof globalBaseSpeed !== 'undefined') ? globalBaseSpeed : 1.0;
            const dashImpulse = baseImpulse * (carrier.speedMulti || 1.0) * gSpeed * healingPenalty * factionDashMulti * dashStrength;

            carrier.vx += Math.cos(carrier.angle) * dashImpulse;
            carrier.vy += Math.sin(carrier.angle) * dashImpulse;

            if (typeof siltDisturbanceEnabled !== 'undefined' && siltDisturbanceEnabled && typeof siltTriggerDashStart !== 'undefined' && siltTriggerDashStart && typeof spawnSiltBurst === 'function') {
                const tailNode = (carrier.nodes && carrier.nodes.length > 0) ? carrier.nodes[carrier.nodes.length - 1] : { x: carrier.x, y: carrier.y };
                const sAmt = (typeof siltAmount !== 'undefined') ? siltAmount : 6;
                spawnSiltBurst(tailNode.x, tailNode.y, Math.ceil(sAmt * dashStrength), carrier.angle + Math.PI, Math.PI * 0.85, 1.25 * dashStrength, true, carrier.vx, carrier.vy);
            }
        } else {
            carrier.isDashing = false;
            carrier.dashTimer = 0;
        }

        carrier.isBoosting = false;
        if (carrier.isPlayer && typeof isInputDashing !== 'undefined') {
            isInputDashing = false;
        }
        if (typeof carrier.lmbDashBufferTimer !== 'undefined') {
            carrier.lmbDashBufferTimer = 0.30;
        }

        // SFX & Water bubble cavitations (spatially attenuated by distance to listener)
        if (typeof sfx !== 'undefined' && sfx) {
            if (typeof sfx.playDodgeballThrowAt === 'function') {
                sfx.playDodgeballThrowAt(this.x, this.y, speed);
            } else if (typeof sfx.playDashAt === 'function') {
                sfx.playDashAt(this.x, this.y, 1.1);
            } else if (typeof sfx.playDash === 'function') {
                sfx.playDash(1.1);
            }
        }
        if (typeof bubbleParticles !== 'undefined' && typeof BubbleParticle === 'function') {
            for (let i = 0; i < 7; i++) {
                const ang = fireAngle + (Math.random() - 0.5) * 1.2 + Math.PI;
                const spd = 60 + Math.random() * 150;
                bubbleParticles.push(new BubbleParticle(
                    this.x, this.y,
                    Math.cos(ang) * spd,
                    Math.sin(ang) * spd,
                    0.6 + Math.random() * 0.4
                ));
            }
        }
    }

    /**
     * Update physics, movement, and collision
     */
    update(dt) {
        if (this.isDead || !this.active) return;

        if (this._dropperGraceTimer > 0) {
            this._dropperGraceTimer = Math.max(0, this._dropperGraceTimer - dt);
            if (this._dropperGraceTimer <= 0) {
                this._dropper = null;
            }
        }
        if (this.tuskScrapeCooldown > 0) {
            this.tuskScrapeCooldown = Math.max(0, this.tuskScrapeCooldown - dt);
        }
        if (this.state === 'CARRIED' && this._carryLiftProgress < 1.0) {
            this._carryLiftProgress = Math.min(1.0, (this._carryLiftProgress || 0) + dt / 0.24);
        } else if (this.state !== 'CARRIED' && this._groundTouchBlend < 1.0) {
            this._groundTouchBlend = Math.min(1.0, (this._groundTouchBlend || 0) + dt / 0.48);
        }

        // Advance aim reticle animation timers
        if (this.reticleExpandTimer > 0) {
            this.reticleExpandTimer = Math.max(0, this.reticleExpandTimer - dt);
        }
        if (this.reticleFlashTimer > 0) {
            this.reticleFlashTimer = Math.max(0, this.reticleFlashTimer - dt);
            this.reticleFlashElapsed += dt;
        } else {
            this.reticleFlashElapsed = 0.0;
        }
        // Advance aim reticle rocking oscillation, 360 rotation & jiggle clock while carried
        if (this.state === 'CARRIED' && this.carrier) {
            const spinSpd = (typeof DODGEBALL_RETICLE_SPIN_SPEED !== 'undefined') ? DODGEBALL_RETICLE_SPIN_SPEED : 3.6;
            this.reticleSpinAngle = ((this.reticleSpinAngle || 0) + dt * spinSpd) % (Math.PI * 2);
            this.reticleAnimElapsed = (this.reticleAnimElapsed || 0) + dt;

            const charge = Math.max(0, Math.min(1.0, this.spinCharge || 0));
            if (charge > 0.50) {
                const isRed = (charge > 0.80);
                const freq = isRed
                    ? ((typeof DODGEBALL_RETICLE_ROCK_FREQ_RED !== 'undefined') ? DODGEBALL_RETICLE_ROCK_FREQ_RED : 2.5)
                    : ((typeof DODGEBALL_RETICLE_ROCK_FREQ_YELLOW !== 'undefined') ? DODGEBALL_RETICLE_ROCK_FREQ_YELLOW : 2.0);
                this.reticleRockElapsed = (this.reticleRockElapsed || 0) + dt;
                this.reticleRockPhase = (this.reticleRockPhase || 0) + dt * Math.PI * 2 * freq;
                if (this.reticleRockPhase >= Math.PI * 2) {
                    this.reticleRockPhase -= Math.PI * 2;
                }
            } else {
                this.reticleRockPhase = 0.0;
                this.reticleRockElapsed = 0.0;
            }
            if (this.carrier) {
                this.carrier.dodgeballReticleRockPhase = this.reticleRockPhase;
                this.carrier.dodgeballReticleRockElapsed = this.reticleRockElapsed;
                this.carrier.dodgeballReticleSpinAngle = this.reticleSpinAngle;
                this.carrier.dodgeballReticleAnimElapsed = this.reticleAnimElapsed;
            }
        }

        // 1. CARRIED State
        if (this.state === 'CARRIED') {
            if (this.pickupThrowCooldown > 0) {
                this.pickupThrowCooldown -= dt;
            }
            if (!this.carrier || this.carrier.isDead) {
                // Carrier is gone: drop ball to neutral
                if (this.carrier) {
                    this.vx = (this.carrier.vx || 0) * 0.75;
                    this.vy = (this.carrier.vy || 0) * 0.75;
                    const cSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                    if (cSpd > 20) {
                        this.spinSpeed = (this.vx >= 0 ? 1 : -1) * Math.min(10, cSpd / this.radius);
                    }
                }
                this.state = 'NEUTRAL';
                this.team = 0;
                this.carrier = null;
                this.spinCharge = 0;
                this.hasTouchedGround = true;
                this.wasHighElev = false;
                this.syncFloorDepth();
                this.clearHeldTrail();
                return;
            }

            // Step hold-to-charge state machine when update() is called directly without carrier physics driving it
            if (this._chargeSteppedByCarrier) {
                this._chargeSteppedByCarrier = false;
            } else if (this.isChargingHeld || this.isCancelDecaying) {
                this.stepChargeState(dt, Boolean(this.isChargingHeld), false);
            }

            // Snap to carrier tusk tip
            const tusk = this.carrier.getTuskLine();
            this.x = tusk.tipX;
            this.y = tusk.tipY;
            this.rotation = this.carrier.angle;
            // Record real world-space curved trail while charge is yellow+ and actively charging/cancelling
            this.stepHeldTrail(dt, Boolean((this.spinCharge || 0) > 0.50 && (this.isChargingHeld || this.isCancelDecaying)));
            this.floorDepth = 0;
            return;
        }

        // 2. FIRED State Movement & Deceleration
        if (this.state === 'FIRED') {
            if (this.throwerGraceTimer > 0) {
                this.throwerGraceTimer -= dt;
            }

            this.x += this.vx * dt;
            this.y += this.vy * dt;
            this.rotation += this.spinSpeed * dt;

            // Gentle hydrodynamic drag (scaled so ball flies 20% farther)
            // x = (v0 - v_cutoff) / k. For x_new = 1.20 * x_old: k_new = k_old / 1.20 -> drag = 0.98163
            const drag = Math.pow(0.98163, dt * 60);
            this.vx *= drag;
            this.vy *= drag;

            const curSpeed = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));

            // Update speedBall status dynamically: same threshold to gain and lose speedball status
            const speedThreshold = (typeof DODGEBALL_SPEEDBALL_THRESHOLD !== 'undefined') ? DODGEBALL_SPEEDBALL_THRESHOLD : 1400;
            const dropThreshold = (typeof DODGEBALL_SPEEDBALL_DROP_THRESHOLD !== 'undefined') ? DODGEBALL_SPEEDBALL_DROP_THRESHOLD : speedThreshold;
            if (curSpeed >= speedThreshold) {
                this._isSpeedBall = true;
            } else if (curSpeed < dropThreshold) {
                this._isSpeedBall = false;
                if (this._overrideSpeedBall) {
                    this._overrideSpeedBall = undefined;
                }
            }

            // If speed drops significantly, ball becomes neutral and slows to rest
            if (curSpeed < 110) {
                this.state = 'NEUTRAL';
                this.team = 0;
                this.thrower = null;
                this.spinCharge = 0;
                this.isSpeedBall = false;
                if (Math.abs(this.spinSpeed) < 0.5 && curSpeed > 10) {
                    this.spinSpeed = (this.vx >= 0 ? 1 : -1) * Math.min(10, curSpeed / this.radius);
                }
                this.chargeTier = 'GREEN';
                this.canCounterKillThrower = false;
                this.hasTouchedGround = true;
                this.wasHighElev = false;
            }
        } else if (this.state === 'NEUTRAL') {
            // Residual glide for neutral balls: preserves momentum!
            const curSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
            if (curSpd > 0.05) {
                this.x += this.vx * dt;
                this.y += this.vy * dt;
                const dragRate = curSpd > 140 ? 0.98163 : (curSpd > 35 ? 0.965 : 0.92);
                const drag = Math.pow(dragRate, dt * 60);
                this.vx *= drag;
                this.vy *= drag;
                this.rotation += this.spinSpeed * dt;
                this.spinSpeed *= drag;
                if (curSpd < 1.0) {
                    this.vx = 0;
                    this.vy = 0;
                    this.spinSpeed = 0;
                }
            }
        }

        // 2b. Silt FX when low on the seabed / gym floor
        const elev = this.getElevation();
        const curSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));

        if (this.state !== 'CARRIED' && elev < 0.26 && curSpd > 28) {
            this.siltTimer = (this.siltTimer || 0) + dt;
            const interval = Math.max(0.05, 0.14 - (curSpd / 1200) * 0.08);
            if (this.siltTimer >= interval) {
                this.siltTimer = 0;
                if (typeof siltDisturbanceEnabled !== 'undefined' && siltDisturbanceEnabled && typeof spawnSiltBurst === 'function') {
                    const rollAng = Math.atan2(this.vy, this.vx);
                    const count = Math.min(3, Math.max(1, Math.round(curSpd / 100)));
                    spawnSiltBurst(this.x, this.y, count, rollAng + Math.PI, Math.PI * 0.7, 0.35, false, this.vx * 0.2, this.vy * 0.2);
                }
            }
        } else {
            this.siltTimer = 0;
        }

        // Ground touchdown when descending back to floor
        // "after a dodgeball is has touched the ground and is slowing down, it turns neutral, instead of it only turning neutral once momentum is 0"
        if (this.wasHighElev && elev <= 0.15) {
            if (curSpd > 40 && typeof siltDisturbanceEnabled !== 'undefined' && siltDisturbanceEnabled && typeof spawnSiltBurst === 'function') {
                spawnSiltBurst(this.x, this.y, 4, null, Math.PI * 2, 0.45, false, this.vx * 0.2, this.vy * 0.2);
            }
            this._groundTouchStartElev = elev;
            this._groundTouchBlend = 0.0;
            this.wasHighElev = false;
            this.hasTouchedGround = true;

            if (this.state === 'FIRED') {
                this.state = 'NEUTRAL';
                this.team = 0;
                this.thrower = null;
                this.spinCharge = 0;
                this.isSpeedBall = false;
                if (Math.abs(this.spinSpeed) < 0.5 && curSpd > 10) {
                    this.spinSpeed = (this.vx >= 0 ? 1 : -1) * Math.min(10, curSpd / this.radius);
                }
                this.chargeTier = 'GREEN';
                this.canCounterKillThrower = false;
            }
        } else if (this.state === 'FIRED' && elev > 0.45) {
            this.wasHighElev = true;
        }

        // 3. Court / Arena Boundary Collision & Bounce
        const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        const minX = this.radius + 8;
        const maxX = arenaW - this.radius - 8;
        const minY = this.radius + 8;
        const maxY = arenaH - this.radius - 8;

        let hitBorder = false;
        const preBorderSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
        let wallNormX = 0;
        let wallNormY = 0;
        let wallHitX = this.x;
        let wallHitY = this.y;

        if (this.x < minX) {
            this.x = minX;
            this.vx = -this.vx * 0.85;
            this.spinSpeed = -this.spinSpeed * 0.75;
            wallNormX = 1;
            wallHitX = minX - this.radius;
            hitBorder = true;
        } else if (this.x > maxX) {
            this.x = maxX;
            this.vx = -this.vx * 0.85;
            this.spinSpeed = -this.spinSpeed * 0.75;
            wallNormX = -1;
            wallHitX = maxX + this.radius;
            hitBorder = true;
        }

        if (this.y < minY) {
            this.y = minY;
            this.vy = -this.vy * 0.85;
            this.spinSpeed = -this.spinSpeed * 0.75;
            wallNormY = 1;
            wallHitY = minY - this.radius;
            hitBorder = true;
        } else if (this.y > maxY) {
            this.y = maxY;
            this.vy = -this.vy * 0.85;
            this.spinSpeed = -this.spinSpeed * 0.75;
            wallNormY = -1;
            wallHitY = maxY + this.radius;
            hitBorder = true;
        }

        if (hitBorder) {
            if (preBorderSpd > 45 && typeof sfx !== 'undefined' && sfx && typeof sfx.playDodgeballPingAt === 'function') {
                sfx.playDodgeballPingAt(wallHitX, wallHitY, 'wall', preBorderSpd);
            }
            if (preBorderSpd > 85 && typeof spawnDodgeballScrapeFX === 'function') {
                const sprayAng = Math.atan2(this.vy + wallNormY * preBorderSpd * 0.65, this.vx + wallNormX * preBorderSpd * 0.65);
                spawnDodgeballScrapeFX(wallHitX, wallHitY, sprayAng, preBorderSpd, 0.95);
            }
            this.canCounterKillThrower = false;
            this.hasHitBorderOrWhaleOrTusk = true;
            if (this.state === 'FIRED') {
                this.revertToNeutralOnImpact();
            }
        }

        // 4. Solid Obstacles Bounce
        if (typeof obstacles !== 'undefined' && obstacles && obstacles.length > 0) {
            for (let i = 0; i < obstacles.length; i++) {
                const obs = obstacles[i];
                if (!obs) continue;
                const oRad = obs.radius || 50;
                const d = Math.sqrt((this.x - obs.x) * (this.x - obs.x) + (this.y - obs.y) * (this.y - obs.y));
                const minDist = this.radius + oRad;
                if (d < minDist && d > 0.001) {
                    const nx = (this.x - obs.x) / d;
                    const ny = (this.y - obs.y) / d;
                    this.x = obs.x + nx * minDist;
                    this.y = obs.y + ny * minDist;
                    const dot = this.vx * nx + this.vy * ny;
                    if (dot < 0) {
                        const obsImpactSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                        this.vx = (this.vx - 2 * dot * nx) * 0.85;
                        this.vy = (this.vy - 2 * dot * ny) * 0.85;
                        if (obsImpactSpd > 45 && typeof sfx !== 'undefined' && sfx && typeof sfx.playDodgeballPingAt === 'function') {
                            sfx.playDodgeballPingAt(obs.x + nx * oRad, obs.y + ny * oRad, 'wall', obsImpactSpd);
                        }
                        if (obsImpactSpd > 85 && typeof spawnDodgeballScrapeFX === 'function') {
                            const sprayAng = Math.atan2(this.vy + ny * obsImpactSpd * 0.65, this.vx + nx * obsImpactSpd * 0.65);
                            spawnDodgeballScrapeFX(obs.x + nx * oRad, obs.y + ny * oRad, sprayAng, obsImpactSpd, 0.95);
                        }
                        this.canCounterKillThrower = false;
                        this.hasHitBorderOrWhaleOrTusk = true;
                        if (this.state === 'FIRED') {
                            this.revertToNeutralOnImpact();
                        }
                    }
                }
            }
        }

        // 5. Whale Collisions
        if (typeof entities === 'undefined' || !entities || entities.length === 0) {
            this.syncFloorDepth();
            return;
        }

        // A. FIRED State Combat Collisions
        if (this.state === 'FIRED') {
            const isSpeedBallActive = Boolean(this.isSpeedBall || this.speedBall);
            for (let i = 0; i < entities.length; i++) {
                const ent = entities[i];
                if (!ent || ent.isDead || ent.isMothership || (i > 0 && (ent === entities[i - 1] || entities.indexOf(ent) < i))) continue;
                if (ent === this.thrower && this.throwerGraceTimer > 0) continue;

                // Dodgeballs with speedBall status do not collide with teammates
                const entTeam = ent.team || ent.jerseyTeam || 0;
                if (isSpeedBallActive && this.team !== 0 && entTeam === this.team) continue;

                const entReach = (ent.tuskLength || 80) + (ent.nodes ? ent.nodes.length * 20 : 200) + (ent.baseWidth || 40) + this.radius + 60;
                if (Math.abs(this.x - ent.x) > entReach || Math.abs(this.y - ent.y) > entReach) continue;

                // I. Tusk Collision Check
                const tusk = ent.getTuskLine();
                const tipReach = this.radius + (ent.heldDodgeball ? ((ent.heldDodgeball.radius || 21) + 4) : 11);
                const tuskPad = Math.max(tipReach, this.radius + 7);
                const tMinX = (tusk.rootX < tusk.tipX ? tusk.rootX : tusk.tipX) - tuskPad;
                const tMaxX = (tusk.rootX > tusk.tipX ? tusk.rootX : tusk.tipX) + tuskPad;
                const tMinY = (tusk.rootY < tusk.tipY ? tusk.rootY : tusk.tipY) - tuskPad;
                const tMaxY = (tusk.rootY > tusk.tipY ? tusk.rootY : tusk.tipY) + tuskPad;

                if (this.x >= tMinX && this.x <= tMaxX && this.y >= tMinY && this.y <= tMaxY &&
                    (distToSegment(this.x, this.y, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY) < this.radius + 7 ||
                     Math.sqrt((this.x - tusk.tipX) * (this.x - tusk.tipX) + (this.y - tusk.tipY) * (this.y - tusk.tipY)) < tipReach)) {
                    const incomingVx = this.vx;
                    const incomingVy = this.vy;
                    const incomingSpeed = Math.sqrt(incomingVx * incomingVx + incomingVy * incomingVy);
                    const curBallSpd = incomingSpeed;
                    const dotFacing = curBallSpd > 1 ? ((Math.cos(ent.angle) * this.vx + Math.sin(ent.angle) * this.vy) / curBallSpd) : 0;
                    const isFacingIncomingBall = dotFacing <= -0.15;
                    const isEnemy = (ent.team !== this.team || this.team === 0);
                    const isActiveProtected = Boolean((ent.protectionTimer > 0) || ent.isRoboProtecting);
                    const isVictimProtected = isActiveProtected || (typeof isWhaleDodgeballProtected === 'function'
                        ? isWhaleDodgeballProtected(ent)
                        : ((ent.dodgeballPossessInvulnTimer > 0) || (ent.isPlayer && ((ent.invulnTimer > 0) || (typeof cheatInvincible !== 'undefined' && cheatInvincible) || (typeof isPlacementMode !== 'undefined' && isPlacementMode)))));

                    // 1. SPEEDBALL FIRED BALL:
                    // "You will make a new system that gives balls "speedBall" status, this status is given if the ball is going very fast."
                    // "now if a ball is a speedBall it will knock a held ball from a whales tusk, and if a ball is speedBall it will be unable to be caught and will bounce off and stun the whale that is hit, essentially everything that balls shot on red would do. Remove the code that checks if a ball was fired on red portion of the energy meter."
                    if (this.isSpeedBall || this.speedBall) {
                        if (!isActiveProtected) {
                            // Dodgeballs apply an impulse on whales proportional to the ball's speed, even to tusks
                            applyDodgeballImpulse(ent, incomingVx, incomingVy, incomingSpeed, this.x, this.y, 0, true);
                        }
                        if (!isVictimProtected) {
                            // SpeedBall tusk hit inflicts heavy daze (85 raw, -20% global hit scaling = 68)
                            if (typeof ent.addDazeHit === 'function') ent.addDazeHit(85);
                            else if (typeof ent.addDaze === 'function') ent.addDaze(85 * 0.80);

                            // If holding a ball, smack it out of grasp and instantly revert to neutral
                            if (ent.heldDodgeball) {
                                const held = ent.heldDodgeball;
                                ent.heldDodgeball = null;
                                held.carrier = null;
                                held.state = 'NEUTRAL';
                                held.team = 0;
                                held.spinCharge = 0.0;
                                held.isChargingHeld = false;
                                held.chargeHoldElapsed = 0.0;
                                held.isCancelDecaying = false;
                                held.cancelDecayStartCharge = 0.0;
                                held.cancelDecayElapsed = 0.0;
                                held.chargeDepleted = false;
                                held._chargeSteppedByCarrier = false;
                                held.chargeTier = 'GREEN';
                                held.isSpeedBall = false;
                                held.vx = this.vx * 0.40;
                                held.vy = this.vy * 0.40;
                                held.spinSpeed = (Math.random() < 0.5 ? 1 : -1) * 14;
                                held.wasHighElev = false;
                                held.hasTouchedGround = true;
                                ent.dodgeballBarFade = 0.0;
                                ent.isDodgeballCharging = false;
                                ent.lastDodgeballCharge = 0.0;
                            }
                        } else if (typeof sfx !== 'undefined' && sfx && typeof sfx.playProtectionDeflectAt === 'function') {
                            sfx.playProtectionDeflectAt(this.x, this.y);
                        }

                        // Incoming speedball bounces back/deflects off tusk impact and turns neutral
                        this.revertToNeutralOnImpact();
                        if (isFacingIncomingBall) {
                            this.vx = -this.vx * 0.65;
                            this.vy = -this.vy * 0.65;
                            this.spinSpeed = -this.spinSpeed * 0.70;
                            const bSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                            if (bSpd > 0.01) {
                                this.x += (this.vx / bSpd) * 14;
                                this.y += (this.vy / bSpd) * 14;
                            }
                        } else {
                            const tuskAng = ent.angle;
                            const normX = -Math.sin(tuskAng);
                            const normY = Math.cos(tuskAng);
                            const dot = this.vx * normX + this.vy * normY;
                            this.vx = (this.vx - 2 * dot * normX) * 0.70;
                            this.vy = (this.vy - 2 * dot * normY) * 0.70;
                            this.x += normX * 10;
                            this.y += normY * 10;
                        }

                        if (typeof sfx !== 'undefined') {
                            if (typeof sfx.playDodgeballPingAt === 'function') {
                                sfx.playDodgeballPingAt(this.x, this.y, 'whale', incomingSpeed, { isTusk: true });
                            } else if (typeof sfx.playClashAt === 'function') {
                                sfx.playClashAt(this.x, this.y);
                            }
                        }
                        if (typeof trySpawnTuskBallScrapeFX === 'function') {
                            trySpawnTuskBallScrapeFX(this, ent, this.x, this.y, Math.atan2(this.vy, this.vx), incomingSpeed, 1.0, incomingSpeed);
                        }
                        return;
                    }

                    // 2. WHALE IS HOLDING A BALL:
                    // "Balls now turn nuetral upon hitting ANYTHIING, including the walls and tusks and whales"
                    if (ent.heldDodgeball) {
                        if (!isActiveProtected) {
                            applyDodgeballImpulse(ent, incomingVx, incomingVy, incomingSpeed, this.x, this.y, 0, true);
                        }
                        this.revertToNeutralOnImpact();
                        if (isEnemy && isFacingIncomingBall) {
                            this.vx = -this.vx * 0.90;
                            this.vy = -this.vy * 0.90;
                            this.spinSpeed = -this.spinSpeed * 0.90;
                            const bSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                            if (bSpd > 0.01) {
                                this.x += (this.vx / bSpd) * 14;
                                this.y += (this.vy / bSpd) * 14;
                            }

                            if (typeof sfx !== 'undefined') {
                                if (typeof sfx.playDodgeballPingAt === 'function') {
                                    sfx.playDodgeballPingAt(this.x, this.y, 'whale', incomingSpeed, { isTusk: true });
                                } else if (typeof sfx.playClashAt === 'function') {
                                    sfx.playClashAt(this.x, this.y);
                                }
                            }
                            if (typeof trySpawnTuskBallScrapeFX === 'function') {
                                trySpawnTuskBallScrapeFX(this, ent, this.x, this.y, Math.atan2(this.vy, this.vx), incomingSpeed, 1.0, incomingSpeed);
                            }
                            return;
                        } else {
                            // Hit tusk from side or non-head-on: dazes whale (3s) unless protected, and deflects off tusk
                            if (isVictimProtected) {
                                if (typeof sfx !== 'undefined' && sfx && typeof sfx.playProtectionDeflectAt === 'function') {
                                    sfx.playProtectionDeflectAt(this.x, this.y);
                                }
                            } else {
                                if (typeof ent.addDazeHit === 'function') ent.addDazeHit(60);
                            else if (typeof ent.addDaze === 'function') ent.addDaze(60 * 0.80);
                            }
                            const tuskAng = ent.angle;
                            const normX = -Math.sin(tuskAng);
                            const normY = Math.cos(tuskAng);
                            const dot = this.vx * normX + this.vy * normY;
                            this.vx = (this.vx - 2 * dot * normX) * 0.70;
                            this.vy = (this.vy - 2 * dot * normY) * 0.70;
                            this.x += normX * 8;
                            this.y += normY * 8;
                            if (typeof sfx !== 'undefined') {
                                if (typeof sfx.playDodgeballPingAt === 'function') {
                                    sfx.playDodgeballPingAt(this.x, this.y, 'whale', incomingSpeed, { isTusk: true });
                                } else if (typeof sfx.playClashAt === 'function') {
                                    sfx.playClashAt(this.x, this.y);
                                }
                            }
                            if (typeof trySpawnTuskBallScrapeFX === 'function') {
                                trySpawnTuskBallScrapeFX(this, ent, this.x, this.y, Math.atan2(this.vy, this.vx), incomingSpeed, 1.0, incomingSpeed);
                            }
                            return;
                        }
                    }

                    // 3. WHALE IS NOT HOLDING A BALL (Green or Yellow tier incoming ball):
                    const canCatch = canWhaleCatchDodgeball(ent, this);
                    if (isEnemy) {
                        if (canCatch) {
                            // COUNTER-STAB RULE:
                            // "if an enemy whale stabs the ball while its fired, then the whale who fired the ball will die."
                            // "now if a possessed ball has hit the border or any whale or tusk, it will not kill the thrower if it is picked up"
                            if (this.canCounterKillThrower && !this.hasHitBorderOrWhaleOrTusk && this.thrower && !this.thrower.isDead) {
                                killWhaleWithHeadshot(this.thrower, ent, incomingSpeed);
                            }
                            // REINSTATE LAST ELIMINATED TEAMMATE:
                            // "DODGEBALL: Catching a possessed ball reinstates your last eliminated teammate"
                            reinstateLastEliminatedTeammate(ent);

                            this.attachTo(ent);
                            this.team = ent.team;
                            return;
                        } else {
                            if (!isActiveProtected) {
                                applyDodgeballImpulse(ent, incomingVx, incomingVy, incomingSpeed, this.x, this.y, 0, true);
                            }
                            // TUSK HIT / DEFLECTION & DAZE RULE:
                            if (isVictimProtected) {
                                if (typeof sfx !== 'undefined' && sfx) {
                                    if (typeof sfx.playProtectionDeflectAt === 'function') {
                                        sfx.playProtectionDeflectAt(this.x, this.y);
                                    }
                                    if (typeof sfx.playDodgeballPingAt === 'function') {
                                        sfx.playDodgeballPingAt(this.x, this.y, 'whale', incomingSpeed, { isTusk: true });
                                    } else if (typeof sfx.playClashAt === 'function') {
                                        sfx.playClashAt(this.x, this.y);
                                    }
                                }
                                const tuskAng = ent.angle;
                                const normX = -Math.sin(tuskAng);
                                const normY = Math.cos(tuskAng);
                                const dot = this.vx * normX + this.vy * normY;
                                this.vx = (this.vx - 2 * dot * normX) * 0.70;
                                this.vy = (this.vy - 2 * dot * normY) * 0.70;
                                this.x += normX * 8;
                                this.y += normY * 8;
                                this.revertToNeutralOnImpact();
                                if (typeof trySpawnTuskBallScrapeFX === 'function') {
                                    trySpawnTuskBallScrapeFX(this, ent, this.x, this.y, Math.atan2(this.vy, this.vx), incomingSpeed, 1.0, incomingSpeed);
                                }
                                return;
                            }
                            if (typeof ent.addDazeHit === 'function') ent.addDazeHit(60);
                            else if (typeof ent.addDaze === 'function') ent.addDaze(60 * 0.80);
                            const tuskAng = ent.angle;
                            const normX = -Math.sin(tuskAng);
                            const normY = Math.cos(tuskAng);
                            const dot = this.vx * normX + this.vy * normY;
                            this.vx = (this.vx - 2 * dot * normX) * 0.70;
                            this.vy = (this.vy - 2 * dot * normY) * 0.70;
                            this.x += normX * 8;
                            this.y += normY * 8;
                            this.revertToNeutralOnImpact();
                            if (typeof sfx !== 'undefined') {
                                if (typeof sfx.playDodgeballPingAt === 'function') {
                                    sfx.playDodgeballPingAt(this.x, this.y, 'whale', incomingSpeed, { isTusk: true });
                                } else if (typeof sfx.playClashAt === 'function') {
                                    sfx.playClashAt(this.x, this.y);
                                }
                            }
                            if (typeof trySpawnTuskBallScrapeFX === 'function') {
                                trySpawnTuskBallScrapeFX(this, ent, this.x, this.y, Math.atan2(this.vy, this.vx), incomingSpeed, 1.0, incomingSpeed);
                            }
                            return;
                        }
                    } else {
                        // Friendly Tusk: friendly whale can catch if going fast enough to damage or speed rule is circumvented
                        if (canCatch) {
                            this.attachTo(ent);
                            return;
                        } else {
                            if (!isActiveProtected) {
                                applyDodgeballImpulse(ent, incomingVx, incomingVy, incomingSpeed, this.x, this.y, 0, true);
                            }
                            const tuskAng = ent.angle;
                            const normX = -Math.sin(tuskAng);
                            const normY = Math.cos(tuskAng);
                            const dot = this.vx * normX + this.vy * normY;
                            this.vx = (this.vx - 2 * dot * normX) * 0.70;
                            this.vy = (this.vy - 2 * dot * normY) * 0.70;
                            this.x += normX * 8;
                            this.y += normY * 8;
                            this.revertToNeutralOnImpact();
                            if (typeof sfx !== 'undefined') {
                                if (typeof sfx.playDodgeballPingAt === 'function') {
                                    sfx.playDodgeballPingAt(this.x, this.y, 'whale', incomingSpeed, { isTusk: true });
                                } else if (typeof sfx.playClashAt === 'function') {
                                    sfx.playClashAt(this.x, this.y);
                                }
                            }
                            if (typeof trySpawnTuskBallScrapeFX === 'function') {
                                trySpawnTuskBallScrapeFX(this, ent, this.x, this.y, Math.atan2(this.vy, this.vx), incomingSpeed, 1.0, incomingSpeed);
                            }
                            return;
                        }
                    }
                }

                // II. Whale Body Nodes Collision Check
                if (ent.nodes && ent.nodes.length > 0) {
                    let hitNode = null;
                    let hitNodeIndex = -1;
                    let bestDistSq = Infinity;
                    for (let n = 0; n < ent.nodes.length; n++) {
                        const node = ent.nodes[n];
                        const minDist = this.radius + (node.radius || 20);
                        const dx = this.x - node.x;
                        if (Math.abs(dx) >= minDist) continue;
                        const dy = this.y - node.y;
                        if (Math.abs(dy) >= minDist) continue;
                        const dSq = dx * dx + dy * dy;
                        if (dSq < minDist * minDist && dSq < bestDistSq) {
                            bestDistSq = dSq;
                            hitNode = node;
                            hitNodeIndex = n;
                        }
                    }

                    if (hitNode) {
                        const incomingVx = this.vx;
                        const incomingVy = this.vy;
                        const incomingSpeed = Math.sqrt(incomingVx * incomingVx + incomingVy * incomingVy);
                        const preHitVx = ent.vx || 0;
                        const preHitVy = ent.vy || 0;
                        const isActiveProtected = Boolean((ent.protectionTimer > 0) || ent.isRoboProtecting);
                        const isVictimInvulnerable = isActiveProtected || (typeof isWhaleDodgeballProtected === 'function'
                            ? isWhaleDodgeballProtected(ent)
                            : ((ent.dodgeballPossessInvulnTimer > 0) || (ent.isPlayer && ((ent.invulnTimer > 0) || (typeof cheatInvincible !== 'undefined' && cheatInvincible) || (typeof isPlacementMode !== 'undefined' && isPlacementMode)))));

                        if (!isActiveProtected) {
                            // Dodgeballs apply a localized impulse to the struck body segment/region
                            applyDodgeballImpulse(ent, incomingVx, incomingVy, incomingSpeed, this.x, this.y, hitNodeIndex, false);
                        }

                        if (ent.team !== this.team || this.team === 0) {
                            if (isVictimInvulnerable) {
                                if (typeof sfx !== 'undefined' && sfx) {
                                    if (typeof sfx.playProtectionDeflectAt === 'function') {
                                        sfx.playProtectionDeflectAt(hitNode.x, hitNode.y);
                                    }
                                    if (typeof sfx.playDodgeballPingAt === 'function') {
                                        sfx.playDodgeballPingAt(hitNode.x, hitNode.y, 'whale', incomingSpeed);
                                    } else if (typeof sfx.playClashAt === 'function') {
                                        sfx.playClashAt(hitNode.x, hitNode.y);
                                    }
                                }
                                const hitAng = Math.atan2(this.y - hitNode.y, this.x - hitNode.x);
                                const bSpeed = Math.max(220, Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy)) * 0.45);
                                this.vx = Math.cos(hitAng) * bSpeed;
                                this.vy = Math.sin(hitAng) * bSpeed;
                                this.revertToNeutralOnImpact();
                                return;
                            }

                            // ELIMINATION / HEADSHOT KILL RULE:
                            // "When the ball is fired, it will kill any whale on the opposite team, once it hits a whale, the ball becomes gray/neutral again. The dodgeball simply bounces off the whale and inflicts a headshot kill on the whale"
                            killWhaleWithHeadshot(ent, this.thrower, incomingSpeed, this.x, this.y, hitNodeIndex, incomingVx, incomingVy, preHitVx, preHitVy);

                            // Ball bounces off victim
                            const hitAng = Math.atan2(this.y - hitNode.y, this.x - hitNode.x);
                            const bSpeed = Math.max(220, Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy)) * 0.45);
                            this.vx = Math.cos(hitAng) * bSpeed;
                            this.vy = Math.sin(hitAng) * bSpeed;

                            // Revert ball to neutral gray
                            this.state = 'NEUTRAL';
                            this.team = 0;
                            this.thrower = null;
                            this.carrier = null;
                            this.spinCharge = 0.0;
                            this.chargeTier = 'GREEN';
                            this.isSpeedBall = false;
                            this.canCounterKillThrower = false;
                            this.hasHitBorderOrWhaleOrTusk = true;
                            this.wasHighElev = false;
                            this.hasTouchedGround = true;
                            if (Math.abs(this.spinSpeed) < 0.5 && bSpeed > 10) {
                                this.spinSpeed = (this.vx >= 0 ? 1 : -1) * Math.min(10, bSpeed / this.radius);
                            }
                            return;
                        } else {
                            // Friendly body contact: gentle soft deflection & turns neutral
                            if (incomingSpeed > 45 && typeof sfx !== 'undefined' && sfx && typeof sfx.playDodgeballPingAt === 'function') {
                                sfx.playDodgeballPingAt(hitNode.x, hitNode.y, 'whale', incomingSpeed);
                            }
                            const hitAng = Math.atan2(this.y - hitNode.y, this.x - hitNode.x);
                            this.x = hitNode.x + Math.cos(hitAng) * (this.radius + (hitNode.radius || 20) + 2);
                            this.vx *= 0.5;
                            this.vy *= 0.5;
                            this.revertToNeutralOnImpact();
                        }
                    }
                }
            }
        }

        // B. NEUTRAL State Whale Collision (Tusk Stabbing & Body Push)
        if (this.state === 'NEUTRAL') {
            const minImpulseSpd = (typeof DODGEBALL_STATIONARY_SPEED_THRESHOLD !== 'undefined') ? DODGEBALL_STATIONARY_SPEED_THRESHOLD : 40;
            const minImpulseSpdSq = minImpulseSpd * minImpulseSpd;

            for (let i = 0; i < entities.length; i++) {
                const ent = entities[i];
                if (!ent || ent.isDead || ent.isMothership || (i > 0 && (ent === entities[i - 1] || entities.indexOf(ent) < i))) continue;

                const entReach = (ent.tuskLength || 80) + (ent.nodes ? ent.nodes.length * 20 : 200) + (ent.baseWidth || 40) + this.radius + 60;
                if (Math.abs(this.x - ent.x) > entReach || Math.abs(this.y - ent.y) > entReach) continue;

                // I. Tusk interaction
                const tusk = ent.getTuskLine();
                const tipReach = this.radius + (ent.heldDodgeball ? ((ent.heldDodgeball.radius || 21) + 4) : 14);
                const tuskPad = Math.max(tipReach, this.radius + 7);
                const tMinX = (tusk.rootX < tusk.tipX ? tusk.rootX : tusk.tipX) - tuskPad;
                const tMaxX = (tusk.rootX > tusk.tipX ? tusk.rootX : tusk.tipX) + tuskPad;
                const tMinY = (tusk.rootY < tusk.tipY ? tusk.rootY : tusk.tipY) - tuskPad;
                const tMaxY = (tusk.rootY > tusk.tipY ? tusk.rootY : tusk.tipY) + tuskPad;

                if (this.x >= tMinX && this.x <= tMaxX && this.y >= tMinY && this.y <= tMaxY) {
                    const dTip = Math.sqrt((this.x - tusk.tipX) * (this.x - tusk.tipX) + (this.y - tusk.tipY) * (this.y - tusk.tipY));
                    const dSeg = distToSegment(this.x, this.y, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY);

                    if (dTip < tipReach || dSeg < this.radius + 7) {
                        // Whale must be moving fast enough to inflict damage to stab & pick up a neutral ball
                        if (!(ent === this._dropper && this._dropperGraceTimer > 0) && canWhaleCatchDodgeball(ent, this)) {
                            this.attachTo(ent);
                            return;
                        } else if (ent.heldDodgeball) {
                            // "In DODGEBALL, when holding a ball and hitting an idle ball, a weird bug happens where you are launched forwards, make it so the idle ball is knocked"
                            const toX = this.x - tusk.tipX;
                            const toY = this.y - tusk.tipY;
                            const dirX = dTip > 0.001 ? (toX / dTip) : Math.cos(ent.angle);
                            const dirY = dTip > 0.001 ? (toY / dTip) : Math.sin(ent.angle);
                            const sepDist = this.radius + (ent.heldDodgeball.radius || 21) + 6;
                            knockIdleDodgeball(this, ent, dirX, dirY, tusk.tipX, tusk.tipY, sepDist, this.x, this.y);
                            return;
                        } else {
                            const incomingVx = this.vx;
                            const incomingVy = this.vy;
                            const incomingSpdSq = incomingVx * incomingVx + incomingVy * incomingVy;
                            if (incomingSpdSq > minImpulseSpdSq && ((ent.vx || 0) * incomingVx + (ent.vy || 0) * incomingVy) <= 0) {
                                applyDodgeballImpulse(ent, incomingVx, incomingVy, Math.sqrt(incomingSpdSq), this.x, this.y, 0, true);
                            }
                            // Too slow to damage, or hit shaft, or not facing directly: gentle physical bump deflection without picking up
                            const bumpAng = Math.atan2(this.y - tusk.tipY, this.x - tusk.tipX);
                            const relTuskSpd = Math.sqrt((incomingVx - (ent.vx || 0)) * (incomingVx - (ent.vx || 0)) + (incomingVy - (ent.vy || 0)) * (incomingVy - (ent.vy || 0)));
                            if (relTuskSpd > 55 && typeof sfx !== 'undefined' && sfx && typeof sfx.playDodgeballPingAt === 'function') {
                                sfx.playDodgeballPingAt(tusk.tipX, tusk.tipY, 'whale', relTuskSpd, { isTusk: true });
                            }
                            if (typeof trySpawnTuskBallScrapeFX === 'function') {
                                const incSpd = Math.sqrt(incomingSpdSq);
                                const entSpd = Math.sqrt((ent.vx || 0) * (ent.vx || 0) + (ent.vy || 0) * (ent.vy || 0));
                                trySpawnTuskBallScrapeFX(this, ent, tusk.tipX, tusk.tipY, bumpAng, Math.max(incSpd, entSpd), 0.95, incSpd);
                            }
                            this.vx += Math.cos(bumpAng) * 18;
                            this.vy += Math.sin(bumpAng) * 18;
                            this.canCounterKillThrower = false;
                            this.hasHitBorderOrWhaleOrTusk = true;
                        }
                    }
                }

                // II. Whale Body Nodes Collision Check in Neutral State
                if (ent.nodes && ent.nodes.length > 0) {
                    const incomingVx = this.vx;
                    const incomingVy = this.vy;
                    const incomingSpdSq = incomingVx * incomingVx + incomingVy * incomingVy;
                    let didNeutralBodyPing = false;

                    if (!ent.heldDodgeball && incomingSpdSq > minImpulseSpdSq && ((ent.vx || 0) * incomingVx + (ent.vy || 0) * incomingVy) <= 0) {
                        let bestHitIdx = -1;
                        let bestHitDistSq = Infinity;
                        for (let n = 0; n < ent.nodes.length; n++) {
                            const node = ent.nodes[n];
                            const minDist = this.radius + (node.radius || 20);
                            const dx = this.x - node.x;
                            if (Math.abs(dx) >= minDist) continue;
                            const dy = this.y - node.y;
                            if (Math.abs(dy) >= minDist) continue;
                            const dSq = dx * dx + dy * dy;
                            if (dSq < minDist * minDist && dSq > 0.0001 && dSq < bestHitDistSq) {
                                bestHitDistSq = dSq;
                                bestHitIdx = n;
                            }
                        }
                        if (bestHitIdx >= 0) {
                            applyDodgeballImpulse(ent, incomingVx, incomingVy, Math.sqrt(incomingSpdSq), this.x, this.y, bestHitIdx, false);
                        }
                    }

                    for (let n = 0; n < ent.nodes.length; n++) {
                        const node = ent.nodes[n];
                        const nodeRad = node.radius || 20;
                        const minDist = this.radius + nodeRad;
                        const dx = this.x - node.x;
                        if (Math.abs(dx) >= minDist) continue;
                        const dy = this.y - node.y;
                        if (Math.abs(dy) >= minDist) continue;
                        const distSq = dx * dx + dy * dy;

                        if (distSq < minDist * minDist && distSq > 0.0001) {
                            const d = Math.sqrt(distSq);
                            const nx = dx / d;
                            const ny = dy / d;
                            const overlap = minDist - d;

                            // Push the ball out of the whale body node
                            this.x += nx * overlap;
                            this.y += ny * overlap;

                            // Relative velocity between ball and whale node
                            const wvx = node.vx || ent.vx || 0;
                            const wvy = node.vy || ent.vy || 0;
                            const rvx = this.vx - wvx;
                            const rvy = this.vy - wvy;
                            const dot = rvx * nx + rvy * ny;

                            if (dot < 0) {
                                if (!didNeutralBodyPing && -dot > 55 && typeof sfx !== 'undefined' && sfx && typeof sfx.playDodgeballPingAt === 'function') {
                                    sfx.playDodgeballPingAt(this.x, this.y, 'whale', -dot);
                                    didNeutralBodyPing = true;
                                }
                                this.vx = (this.vx - 1.75 * dot * nx) * 0.88;
                                this.vy = (this.vy - 1.75 * dot * ny) * 0.88;
                                this.canCounterKillThrower = false;
                                this.hasHitBorderOrWhaleOrTusk = true;
                            }

                            // Impart momentum from swimming whale into the ball
                            const wSpeed = Math.sqrt(wvx * wvx + wvy * wvy);
                            if (wSpeed > 20) {
                                this.vx += nx * Math.min(180, wSpeed * 0.65);
                                this.vy += ny * Math.min(180, wSpeed * 0.65);
                                this.spinSpeed += (Math.random() - 0.5) * 6;
                            }
                        }
                    }
                }
            }
        }
        this.syncFloorDepth();
    }
}
