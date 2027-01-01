/**
 * js/grabbable/item_shield_armor.js
 * ShieldItem, ArmorClumpItem, equipment spawners & registrations.
 * Part of the @grabbable module group (split from js/grabbable_items.js).
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : root));
    } else {
        factory(root);
    }
}(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this), function (root) {
    'use strict';
    const _g = root._GrabbableNS;
    const {
        _flipperPosScratch,
        _getItemsArray,
        getWhaleFlipperWorldPos,
        ITEM_DEPTH_RISE_RATE,
        registerGrabbableItemType,
        spawnGrabbableItem,
        GrabbableItem,
        DEFAULT_WHALE_BODY_LENGTH,
        getWhaleBodyLength,
        WEAPON_ARCHETYPES,
        _wristSlackOutScratch,
        WeaponItem,
        SwordWeapon,
        AxeWeapon,
        TridentWeapon,
        MaceFlailWeapon
    } = _g;

    const _shieldLineScratch = {
        rootX: 0, rootY: 0, tipX: 0, tipY: 0,
        dirX: 0, dirY: 1, normalX: 1, normalY: 0,
        length: 72, radius: 36, thickness: 12
    };


    const SHIELD_CONFIG = {
        id: 'shield',
        label: 'Shield',
        category: 'shield',
        lengthRatio: 0.864,             // 86.4% of wielder's body length (+20% from 0.72)
        handleReachRatio: 0.44,         // sticks out 20% further when activated (1.44x vs 1.20x flipper reach)
        mass: 1.45,
        baseThickness: 12.0,
        maxDurability: 500,
        aiMaxDurability: 500,
        raiseStaminaDrainPerSec: 6.0,   // slow stamina drain while raised
        bashDurationSec: 0.28,          // offensive shield bash duration
        bashMinStamina: 45.0,           // high stamina required to activate bash
        bashStaminaCost: 22.0,          // stamina spent when activating bash
        bashConcussDaze: 65.0,          // direct face hit daze (addDazeHit -> +52 daze, triggers dazed face + AI tone loss)
        bashVsShieldStaminaDmg: 0.0,    // taking hits on raised shield no longer depletes stamina
        bashVsShieldKnockback: 540.0,   // considerable knockback against opposing raised shield
        blockKnockbackMult: 0.40,       // raised shield reduces incoming knockback by 60%
        blastForceMult: 0.30,           // raised shield reduces directional blast force by 70%
        blastDazeMult: 0.25,            // raised shield reduces directional blast daze by 75%
        blastStaminaBase: 0.0,          // taking hits/blasts on raised shield no longer depletes stamina
        staminaDmgMin: { sword: 8, tusk: 8, axe: 18, mace: 34, projectile: 12 }, // retained for shield durability scaling
        staminaDmgMax: { sword: 20, tusk: 20, axe: 38, mace: 68, projectile: 28 },
        turnMultiplier: 0.96,
        mobilityMultiplier: 0.95,
        swingTorque: 31.2               // +20% angular acceleration over default 26.0
    };


    function getShieldSegmentLine(item, outObj) {
        const out = outObj || _shieldLineScratch;
        if (!item) {
            out.rootX = 0; out.rootY = 0; out.tipX = 0; out.tipY = 0;
            out.dirX = 0; out.dirY = 1; out.normalX = 1; out.normalY = 0;
            out.length = 0; out.radius = 0; out.thickness = 12;
            return out;
        }
        const len = Math.max(20, item.worldLength || item.baseWorldLength || 72);
        const halfLen = len * 0.5;
        const ang = item.faceAngle !== undefined ? item.faceAngle : (item.angle || 0);
        const nx = Math.cos(ang);
        const ny = Math.sin(ang);
        const tx = -ny;
        const ty = nx;
        const cx = item.x || 0;
        const cy = item.y || 0;
        out.rootX = cx - tx * halfLen;
        out.rootY = cy - ty * halfLen;
        out.tipX = cx + tx * halfLen;
        out.tipY = cy + ty * halfLen;
        out.dirX = tx;
        out.dirY = ty;
        out.normalX = nx;
        out.normalY = ny;
        out.length = len;
        out.radius = halfLen;
        out.thickness = item.thickness || SHIELD_CONFIG.baseThickness;
        return out;
    }

    /**
     * Flipper-mounted Shield item (Milestone 6):
     * - Scales to 72% of the wielder's body length.
     * - Stamina-backed blocking.
     * - Offensive-only Shield Bash that disarms enemy flippers and concusses on direct face hits.
     */

    class ShieldItem extends GrabbableItem {
        constructor(x = 0, y = 0) {
            const initLen = DEFAULT_WHALE_BODY_LENGTH * SHIELD_CONFIG.lengthRatio;
            super(x, y, {
                type: 'SHIELD',
                itemType: 'shield',
                category: 'shield',
                isShield: true,
                scalesWithLevel: true,
                radius: initLen * 0.5,
                baseMass: SHIELD_CONFIG.mass
            });
            this.lengthRatio = SHIELD_CONFIG.lengthRatio;
            this.baseWorldLength = initLen;
            this.worldLength = initLen;
            this.thickness = SHIELD_CONFIG.baseThickness;
            this.maxDurability = SHIELD_CONFIG.maxDurability;
            this.durability = SHIELD_CONFIG.maxDurability;
            this.isBroken = false;
            this._syncWearProfile();
            this.turnMultiplier = SHIELD_CONFIG.turnMultiplier;
            this.mobilityMultiplier = SHIELD_CONFIG.mobilityMultiplier;
            this.swingTorque = SHIELD_CONFIG.swingTorque;
            this.raiseStaminaDrainPerSec = SHIELD_CONFIG.raiseStaminaDrainPerSec;
            this.isRaised = false;
            this._wasRaised = false;
            this.isBashing = false;
            this.bashTimer = 0.0;
            this._guardBlend = 0.0;
            this._hasPoseInit = false;
            this.handleExtension = 0.0;
            this.gripX = x;
            this.gripY = y;
            this.wristSlackAngle = 0.0;
            this.wristSlackVel = 0.0;
            this.wristPressure = 0.0;
            this.wristMaxSlackRad = 1.05;
            this.wristGripStiffness = 361;
            this.wristGripDamping = 2.0 * Math.sqrt(361);
            this.wristPressureDecay = 14.0;
            this._wristSlackHoldTimer = 0.0;
            this._wristLastTauSign = 0;
            this._wristSlackFromClash = false;
            this._lastKnockbackWasDynamic = false;
            this.clashRecoilTimer = 0.0;
            this.clashRecoilDuration = 0.11;
            this.faceAngle = this.angle || 0;
            this._baseFaceAngle = this.faceAngle;
            this.normalX = Math.cos(this.faceAngle);
            this.normalY = Math.sin(this.faceAngle);
            this.rootX = x;
            this.rootY = y - initLen * 0.5;
            this.tipX = x;
            this.tipY = y + initLen * 0.5;
            this._bashHitRefs = [null, null, null, null, null, null, null, null];
            this._bashHitTimers = [0, 0, 0, 0, 0, 0, 0, 0];
            this._bashHitWriteIdx = 0;
        }

        _syncDurabilityForCarrier(whale) {
            if (this.isBroken) return;
            const targetMax = (whale && !whale.isPlayer)
                ? SHIELD_CONFIG.aiMaxDurability
                : SHIELD_CONFIG.maxDurability;
            if (this.maxDurability === targetMax) return;
            const prevMax = (this.maxDurability > 0) ? this.maxDurability : targetMax;
            const ratio = Math.max(0, Math.min(1, this.durability / prevMax));
            this.maxDurability = targetMax;
            this.durability = targetMax * ratio;
            this._syncWearProfile();
        }

        syncScaleToWielder(whale) {
            const sc = super.syncScaleToWielder(whale);
            this._syncDurabilityForCarrier(whale);
            const bodyLen = getWhaleBodyLength(whale);
            this.baseWorldLength = DEFAULT_WHALE_BODY_LENGTH * this.lengthRatio;
            this.worldLength = bodyLen * this.lengthRatio;
            this.thickness = SHIELD_CONFIG.baseThickness * Math.max(0.75, Math.min(1.5, sc));
            this.radius = this.worldLength * 0.5;
            return sc;
        }

        getSegmentLine(outObj) {
            return getShieldSegmentLine(this, outObj);
        }

        onRaised() {
            this.isRaised = true;
            this._wasRaised = true;
        }

        onLowered() {
            this.isRaised = false;
            this._wasRaised = false;
        }

        canStartBash(whale) {
            if (!whale || this.isBroken || this.isDead || !this.isRaised || this.isBashing) return false;
            const inf = Boolean(whale.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes);
            if (inf) return true;
            if (whale.isStaminaExhausted) return false;
            const maxS = (typeof whale.staminaMax === 'number' && whale.staminaMax > 0) ? whale.staminaMax : 200;
            const curS = (typeof whale.stamina === 'number') ? whale.stamina : maxS;
            return curS >= SHIELD_CONFIG.bashMinStamina;
        }

        startBash(whale) {
            this.isBashing = true;
            this.bashTimer = SHIELD_CONFIG.bashDurationSec;
            for (let i = 0; i < this._bashHitRefs.length; i++) {
                this._bashHitRefs[i] = null;
                this._bashHitTimers[i] = 0;
            }
            if (whale && typeof whale.consumeStamina === 'function') {
                const inf = Boolean(whale.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes);
                if (!inf) whale.consumeStamina(SHIELD_CONFIG.bashStaminaCost);
            }
        }

        endBash() {
            this.isBashing = false;
            this.bashTimer = 0.0;
        }

        /**
         * Raises the shield for an AI whale and rotates its arm aim directly toward (threatX, threatY).
         */
        setAiBlockAim(whale, threatX, threatY) {
            if (!whale || whale.isDead || this.isBroken || this.isDead) return false;
            if (typeof whale.setActiveEquipmentAction === 'function') {
                whale.setActiveEquipmentAction('shield');
            } else {
                whale.isShieldRaised = true;
                whale.isWeaponActive = false;
            }
            if (!this.isRaised) this.onRaised(whale);
            const dazeNorm = Math.max(0, Math.min(1, (Number(whale.dazeValue) || 0) / 100));
            const dx = threatX - (whale.x || 0);
            const dy = threatY - (whale.y || 0);
            const len = Math.hypot(dx, dy);
            if (len > 1e-3) {
                if (dazeNorm > 0) {
                    const sway = Math.sin((whale.swimPhase || 0) * 5.0) * dazeNorm * 0.35;
                    const aimAng = Math.atan2(dy, dx) + sway;
                    whale.hasWeaponAimDir = true;
                    whale.weaponAimDirX = Math.cos(aimAng);
                    whale.weaponAimDirY = Math.sin(aimAng);
                    whale.weaponCursorWorldX = (whale.x || 0) + whale.weaponAimDirX * len;
                    whale.weaponCursorWorldY = (whale.y || 0) + whale.weaponAimDirY * len;
                } else {
                    whale.weaponCursorWorldX = threatX;
                    whale.weaponCursorWorldY = threatY;
                    whale.hasWeaponAimDir = true;
                    whale.weaponAimDirX = dx / len;
                    whale.weaponAimDirY = dy / len;
                }
            } else {
                whale.weaponCursorWorldX = threatX;
                whale.weaponCursorWorldY = threatY;
            }
            return true;
        }

        /**
         * Starts a 0.6s-1.0s telegraphed AI shieldbash windup subject to the 10s per-whale cooldown.
         */
        startAiBashWindup(whale, targetX, targetY, opts) {
            if (!whale || whale.isDead || this.isBroken || this.isDead) return false;
            if (this._aiBashWindupTimer > 0 || this.isBashing) return false;
            if ((whale._aiShieldBashCooldown || 0) > 0) return false;
            if (typeof whale.setActiveEquipmentAction === 'function') {
                whale.setActiveEquipmentAction('shield');
            } else {
                whale.isShieldRaised = true;
                whale.isWeaponActive = false;
            }
            if (!this.isRaised) this.onRaised(whale);
            if (!this.canStartBash(whale)) return false;

            const lo = (typeof aiShieldBashWindupMin === 'number' && Number.isFinite(aiShieldBashWindupMin)) ? aiShieldBashWindupMin : 0.60;
            const hi = (typeof aiShieldBashWindupMax === 'number' && Number.isFinite(aiShieldBashWindupMax)) ? aiShieldBashWindupMax : 1.00;
            const minW = Math.min(lo, hi);
            const maxW = Math.max(lo, hi);
            const dazeNorm = Math.max(0, Math.min(1, (Number(whale.dazeValue) || 0) / 100));
            let dur = (minW + Math.random() * (maxW - minW)) * (1.0 + dazeNorm * 0.60);
            if (opts && typeof opts.windup === 'number' && Number.isFinite(opts.windup)) {
                dur = Math.max(minW, Math.min(maxW, opts.windup)) * (1.0 + dazeNorm * 0.60);
            }

            this._aiBashWindupDuration = dur;
            this._aiBashWindupTimer = dur;
            this._aiBashTargetX = targetX;
            this._aiBashTargetY = targetY;
            this._aiBashWindupProgress = 0.0;
            return true;
        }

        cancelAiBashWindup(whale) {
            this._aiBashWindupTimer = 0.0;
            this._aiBashWindupDuration = 0.0;
            this._aiBashWindupProgress = 0.0;
            if (whale) whale._aiShieldBashWindupActive = false;
        }

        /**
         * Advances AI shieldbash windup telegraph. Pulls shield arm back visually before firing
         * the bash impulse and setting the 10s cooldown. Returns: 'windup' | 'fired' | 'cancelled' | 'idle'.
         */
        updateAiBashWindup(whale, dt, target, maxCancelDist = 310) {
            if (!(this._aiBashWindupTimer > 0)) return 'idle';
            if (!whale || whale.isDead || this.isBroken || this.isDead || !target || target.isDead) {
                this.cancelAiBashWindup(whale);
                return 'cancelled';
            }
            if (!this.canStartBash(whale)) {
                this.cancelAiBashWindup(whale);
                return 'cancelled';
            }

            const cancelRange = (typeof maxCancelDist === 'number' && Number.isFinite(maxCancelDist)) ? maxCancelDist : 310;
            const dx = target.x - whale.x;
            const dy = target.y - whale.y;
            const d = Math.hypot(dx, dy);
            if (d > cancelRange) {
                this.cancelAiBashWindup(whale);
                return 'cancelled';
            }

            const safeDt = (dt > 0 && dt < 0.25) ? dt : 0.016;
            this._aiBashWindupTimer = Math.max(0.0, this._aiBashWindupTimer - safeDt);
            const dur = Math.max(0.05, this._aiBashWindupDuration || 0.80);
            const prog = Math.max(0.0, Math.min(1.0, 1.0 - (this._aiBashWindupTimer / dur)));
            this._aiBashWindupProgress = prog;
            whale._aiShieldBashWindupActive = true;

            // Pull shield arm back across body during windup so the bash telegraph is unmistakable
            // (dazed whales sway off-line proportionally)
            const dazeNorm = Math.max(0, Math.min(1, (Number(whale.dazeValue) || 0) / 100));
            const bashSway = dazeNorm > 0 ? (Math.sin((whale.swimPhase || 0) * 6.0) * dazeNorm * 0.30) : 0;
            const toAng = Math.atan2(dy, dx) + bashSway;
            const side = (this.attachedFlipper === 'right') ? 1 : -1;
            const pullBackAng = toAng + side * (0.95 + prog * 0.35);
            whale.targetAngle = toAng;
            whale.weaponCursorWorldX = whale.x + Math.cos(pullBackAng) * 140;
            whale.weaponCursorWorldY = whale.y + Math.sin(pullBackAng) * 140;
            whale.hasWeaponAimDir = true;
            whale.weaponAimDirX = Math.cos(pullBackAng);
            whale.weaponAimDirY = Math.sin(pullBackAng);

            if (this._aiBashWindupTimer <= 0.0) {
                const cd = (typeof aiShieldBashCooldown === 'number' && Number.isFinite(aiShieldBashCooldown)) ? aiShieldBashCooldown : 10.0;
                this._aiBashWindupDuration = 0.0;
                this._aiBashWindupProgress = 0.0;
                whale._aiShieldBashWindupActive = false;
                whale._aiShieldBashCooldown = cd;

                // Snap aim forward onto target and execute bash impulse
                whale.weaponCursorWorldX = target.x;
                whale.weaponCursorWorldY = target.y;
                whale.weaponAimDirX = dx / Math.max(1e-3, d);
                whale.weaponAimDirY = dy / Math.max(1e-3, d);
                this.startBash(whale);
                whale.isShieldBashing = true;
                whale.shieldBashTimer = SHIELD_CONFIG.bashDurationSec;
                // Drive forward bash impulse
                whale.vx = (whale.vx || 0) + whale.weaponAimDirX * 260;
                whale.vy = (whale.vy || 0) + whale.weaponAimDirY * 260;
                return 'fired';
            }
            return 'windup';
        }

        canBashHitTarget(target) {
            if (!target) return false;
            for (let i = 0; i < this._bashHitRefs.length; i++) {
                if (this._bashHitRefs[i] === target && this._bashHitTimers[i] > 0) return false;
            }
            return true;
        }

        recordBashHitTarget(target, cooldown = 0.35) {
            if (!target) return;
            const idx = this._bashHitWriteIdx % this._bashHitRefs.length;
            this._bashHitRefs[idx] = target;
            this._bashHitTimers[idx] = cooldown;
            this._bashHitWriteIdx = (idx + 1) % this._bashHitRefs.length;
        }

        applyDurabilityDamage(amount) {
            if (this.isBroken || !(amount > 0)) return false;
            this.durability = Math.max(0, this.durability - amount);
            this._syncWearProfile();
            if (this.durability <= 0) {
                this.breakShield();
                return true;
            }
            return false;
        }

        breakShield() {
            if (this.isBroken) return;
            this.cancelAiBashWindup(this.carrier);
            this.isBroken = true;
            this.durability = 0;
            this._syncWearProfile();
            if (typeof spawnShieldBreakDebris === 'function') {
                spawnShieldBreakDebris(this);
            }
            if (this.isBashing) this.endBash();
            this.onLowered();
            this._emitShatterSparks(16);
            if (typeof sfx !== 'undefined' && sfx && typeof sfx.playMetalRipAt === 'function') {
                sfx.playMetalRipAt(this.x, this.y);
            }
            if (this.carrier) {
                this.drop((this.carrier.vx || 0) * -0.25, (this.carrier.vy || 0) * -0.25);
            }
            this.isDead = true;
            if (typeof GameEvents !== 'undefined') {
                GameEvents.emit('shield:broken', { shield: this });
            }
        }

        _isArmActiveForCarrier(whale) {
            return Boolean(whale && whale.isShieldRaised && !whale.isWeaponActive && !this.isBroken && !this.isDead);
        }

        _stepWristSlackRecovery(dt) {
            return WeaponItem.prototype._stepWristSlackRecovery.call(this, dt);
        }

        holdWristSlackContact(minPressure = 0.88, holdSec = 0.05) {
            return WeaponItem.prototype.holdWristSlackContact.call(this, minPressure, holdSec);
        }

        releaseObstacleContactHold(decayFactor = 0.25) {
            return WeaponItem.prototype.releaseObstacleContactHold.call(this, decayFactor);
        }

        applyWristContactDeflection(hitX, hitY, pushNx, pushNy, overlap, approachSpd, pressureOverride, outObj, options) {
            const out = outObj || _wristSlackOutScratch;
            out.overflowRatio = 0;
            out.slackSaturated = false;
            out.pressure = this.wristPressure || 0;
            out.appliedDelta = 0;
            out.overflowDelta = 0;
            out.tauSign = 0;
            if (this.state !== 'held' || !this.carrier) return out;
            const armActive = this._isArmActiveForCarrier(this.carrier);
            const pullingAway = Boolean(options && options.pullingAway);
            const isStatic = Boolean(options && options.isStatic);
            const optHoldSec = (options && typeof options.holdSec === 'number' && Number.isFinite(options.holdSec))
                ? options.holdSec
                : (armActive ? 0 : 0.055);
            if (isStatic) this._lastKnockbackWasDynamic = false;

            const side = this.attachedFlipper || 'left';
            const sideSign = (side === 'left') ? -1 : 1;
            const useGripPivot = (this.state === 'held' && Number.isFinite(this.gripX) && Number.isFinite(this.gripY));
            const gx = useGripPivot ? this.gripX : (Number.isFinite(this.x) ? this.x : 0);
            const gy = useGripPivot ? this.gripY : (Number.isFinite(this.y) ? this.y : 0);
            const rx = hitX - gx;
            const ry = hitY - gy;
            const rLen = Math.sqrt(rx * rx + ry * ry);
            const tau = rx * pushNy - ry * pushNx;
            const minTau = Math.max(8, rLen * 0.22);
            const prevSign = this._wristLastTauSign || 0;
            const tauSign = (prevSign !== 0 && ((this._wristSlackHoldTimer || 0) > 0 || (this.wristPressure || 0) >= 0.12))
                ? prevSign
                : ((Math.abs(tau) >= minTau * 0.35) ? (tau >= 0 ? 1 : -1) : sideSign);
            const effTau = Math.max(minTau, Math.abs(tau));

            const maxSlack = Math.max(0.2, Number(this.wristMaxSlackRad) || 1.05);
            const curSlack = Number.isFinite(this.wristSlackAngle) ? this.wristSlackAngle : 0;
            const safeOverlap = Math.max(0, Number(overlap) || 0);
            const safeSpd = Math.max(0, Number(approachSpd) || 0);
            const reqMag = Math.min(0.16, safeOverlap > 0.01 ? (safeOverlap / effTau) : 0);
            const desiredDelta = tauSign * reqMag;

            let nextSlack = curSlack + desiredDelta;
            let overflowDelta = 0;
            if (nextSlack > maxSlack) {
                overflowDelta = nextSlack - maxSlack;
                nextSlack = maxSlack;
            } else if (nextSlack < -maxSlack) {
                overflowDelta = nextSlack + maxSlack;
                nextSlack = -maxSlack;
            }
            const appliedDelta = nextSlack - curSlack;

            const depthLoad = Math.min(1.0, safeOverlap / 8.0);
            const spdLoad = Math.min(1.0, safeSpd / 240.0);
            const ovLoad = (typeof pressureOverride === 'number' && Number.isFinite(pressureOverride))
                ? Math.max(0, Math.min(1.0, pressureOverride)) : 0;
            const addedPressure = Math.max(ovLoad, Math.min(1.0, depthLoad * 0.72 + spdLoad * 0.45 + (safeOverlap > 0.10 ? 0.35 : 0)));
            const newPressure = Math.max(this.wristPressure || 0, addedPressure);

            this.wristSlackAngle = nextSlack;
            if (pullingAway) {
                this._wristSlackHoldTimer = 0;
                this.wristPressure = Math.min(0.20, (this.wristPressure || 0) * 0.35);
            } else {
                this.wristPressure = Math.min(1.0, newPressure);
                this._wristLastTauSign = tauSign;
                if (safeOverlap > 0.05 && optHoldSec > 0) {
                    this._wristSlackHoldTimer = Math.max(this._wristSlackHoldTimer || 0, optHoldSec);
                    this.wristSlackVel = 0;
                } else {
                    if (optHoldSec <= 0) this._wristSlackHoldTimer = 0;
                    this.wristSlackVel = (this.wristSlackVel || 0) * 0.25;
                }
            }

            const slackSaturated = Math.abs(nextSlack) >= 0.80 * maxSlack;
            const overflowRatio = Math.min(1.0, Math.abs(overflowDelta) / 0.25 + (slackSaturated ? Math.max(0, (Math.abs(nextSlack) / maxSlack - 0.80) / 0.20) : 0));
            if (Math.abs(appliedDelta) > 1e-5) {
                let newAng = (Number.isFinite(this._baseFaceAngle) ? this._baseFaceAngle : (this.faceAngle || 0)) + nextSlack;
                while (newAng > Math.PI) newAng -= Math.PI * 2;
                while (newAng < -Math.PI) newAng += Math.PI * 2;
                if (this.carrier) {
                    const bodyAng = this._computeBodyAngleAtFlipper(this.carrier);
                    newAng = this._clampShieldRearArc(this.carrier, bodyAng, newAng);
                }
                this.faceAngle = newAng;
                this.angle = newAng;
                if (this.state === 'held' && Number.isFinite(this.gripX) && Number.isFinite(this.gripY)) {
                    const hExt = this.handleExtension || 0;
                    this.x = this.gripX + Math.cos(newAng) * hExt;
                    this.y = this.gripY + Math.sin(newAng) * hExt;
                }
                this._syncEndpointsFromPose();
            }

            out.overflowRatio = overflowRatio;
            out.slackSaturated = slackSaturated;
            out.pressure = this.wristPressure;
            out.appliedDelta = appliedDelta;
            out.overflowDelta = overflowDelta;
            out.tauSign = tauSign;
            return out;
        }

        grab(whale, side) {
            const ok = super.grab(whale, side);
            if (ok) {
                this.syncScaleToWielder(whale);
                this.onLowered();
                this.endBash();
                this.outlineAlpha = 0.0;
                this.promptAlpha = 0.0;
                this._guardBlend = 0.0;
                this._hasPoseInit = false;
                this.handleExtension = 0.0;
                this.gripX = this.x;
                this.gripY = this.y;
                this.wristSlackAngle = 0.0;
                this.wristSlackVel = 0.0;
                this.wristPressure = 0.0;
                this._wristSlackHoldTimer = 0.0;
                this._wristLastTauSign = 0;
                this._wristSlackFromClash = false;
                this._lastKnockbackWasDynamic = false;
                this.clashRecoilTimer = 0.0;
                this.angularVel = 0.0;
            }
            return ok;
        }

        drop(impX, impY) {
            this.onLowered();
            this.endBash();
            this._syncDurabilityForCarrier(null);
            this._guardBlend = 0.0;
            this._hasPoseInit = false;
            this.handleExtension = 0.0;
            this.gripX = this.x;
            this.gripY = this.y;
            this.wristSlackAngle = 0.0;
            this.wristSlackVel = 0.0;
            this.wristPressure = 0.0;
            this._wristSlackHoldTimer = 0.0;
            this._wristLastTauSign = 0;
            this._wristSlackFromClash = false;
            this._lastKnockbackWasDynamic = false;
            this.clashRecoilTimer = 0.0;
            return super.drop(impX, impY);
        }

        _computeBodyAngleAtFlipper(whale) {
            if (!whale) return 0;
            if (whale.nodes && whale.nodes.length >= 2) {
                const count = whale.nodes.length;
                const segIdx = (typeof finSegmentIndex !== 'undefined') ? finSegmentIndex : 2;
                const nodeIdx = Math.min(count - 1, Math.max(0, segIdx));
                const fNode = whale.nodes[nodeIdx];
                const headNode = whale.nodes[0];
                const dx = headNode.x - fNode.x;
                const dy = headNode.y - fNode.y;
                if (dx * dx + dy * dy > 0.0001) return Math.atan2(dy, dx);
            }
            return whale.angle || 0;
        }

        _clampShieldRearArc(whale, bodyAng, candWorldAng) {
            if (!whale) return candWorldAng;
            const maxRear = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.MAX_REAR_FLIPPER_ARC_RAD))
                ? Narwhal.MAX_REAR_FLIPPER_ARC_RAD
                : 2.40;
            const sideSign = (this.attachedFlipper === 'right') ? 1 : -1;
            const TWO_PI = Math.PI * 2;
            const baseAng = Number.isFinite(this._baseFaceAngle) ? this._baseFaceAngle : candWorldAng;
            let baseRel = baseAng - bodyAng;
            while (baseRel > Math.PI) baseRel -= TWO_PI;
            while (baseRel < -Math.PI) baseRel += TWO_PI;
            let deltaFromBase = candWorldAng - baseAng;
            while (deltaFromBase > Math.PI) deltaFromBase -= TWO_PI;
            while (deltaFromBase < -Math.PI) deltaFromBase += TWO_PI;
            let rel = candWorldAng - bodyAng;
            while (rel > Math.PI) rel -= TWO_PI;
            while (rel < -Math.PI) rel += TWO_PI;
            const signedRel = sideSign * (baseRel + deltaFromBase);

            let clamped = false;
            let pushDir = 0;
            let targetRel = rel;
            if (signedRel > maxRear && sideSign * deltaFromBase >= -0.001) {
                clamped = true;
                pushDir = sideSign;
                targetRel = sideSign * maxRear;
            } else if (Math.abs(rel) > maxRear) {
                clamped = true;
                pushDir = rel >= 0 ? 1 : -1;
                targetRel = pushDir * maxRear;
            }
            if (!clamped) return candWorldAng;

            let clampedWorldAng = bodyAng + targetRel;
            while (clampedWorldAng > Math.PI) clampedWorldAng -= TWO_PI;
            while (clampedWorldAng < -Math.PI) clampedWorldAng += TWO_PI;
            let angCorrection = clampedWorldAng - candWorldAng;
            while (angCorrection > Math.PI) angCorrection -= TWO_PI;
            while (angCorrection < -Math.PI) angCorrection += TWO_PI;
            const curSlack = Number.isFinite(this.wristSlackAngle) ? this.wristSlackAngle : 0;
            const maxSlack = Math.max(0.2, Number(this.wristMaxSlackRad) || 1.05);
            this.wristSlackAngle = Math.max(-maxSlack, Math.min(maxSlack, curSlack + angCorrection));
            const curSlackVel = Number.isFinite(this.wristSlackVel) ? this.wristSlackVel : 0;
            if (curSlackVel * pushDir > 0) this.wristSlackVel = 0;
            return clampedWorldAng;
        }

        _syncEndpointsFromPose() {
            const halfLen = (this.worldLength || this.baseWorldLength) * 0.5;
            const nx = Math.cos(this.faceAngle);
            const ny = Math.sin(this.faceAngle);
            const tx = -ny;
            const ty = nx;
            this.normalX = nx;
            this.normalY = ny;
            this.rootX = this.x - tx * halfLen;
            this.rootY = this.y - ty * halfLen;
            this.tipX = this.x + tx * halfLen;
            this.tipY = this.y + ty * halfLen;
        }

        update(dt) {
            const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
            if (this.bashTimer > 0) {
                this.bashTimer = Math.max(0.0, this.bashTimer - safeDt);
                if (this.bashTimer <= 0.0) this.isBashing = false;
            }
            for (let i = 0; i < this._bashHitTimers.length; i++) {
                if (this._bashHitTimers[i] > 0) {
                    this._bashHitTimers[i] = Math.max(0.0, this._bashHitTimers[i] - safeDt);
                    if (this._bashHitTimers[i] <= 0.0) this._bashHitRefs[i] = null;
                }
            }

            if (this.state === 'held' && this.carrier && !this.carrier.isDead) {
                const c = this.carrier;
                const side = this.attachedFlipper || 'left';
                const raisedNow = Boolean(c.isShieldRaised && !c.isWeaponActive && !this.isBroken);
                if (raisedNow && !this._wasRaised) {
                    this.onRaised(c);
                } else if (!raisedNow && this._wasRaised) {
                    this.onLowered();
                } else {
                    this.isRaised = raisedNow;
                }
                const bashingNow = Boolean(this.isBashing || (c.isShieldBashing && (c.shieldBashTimer || 0) > 0));

                this.syncScaleToWielder(c);
                const bodyAng = this._computeBodyAngleAtFlipper(c);
                const sideSign = (side === 'left') ? -1 : 1;

                // Always anchored to the carrying flipper; flipper itself pivots around holding the shield handle
                let flipX = c.x;
                let flipY = c.y;
                let sockX = c.x;
                let sockY = c.y;
                let flipAng = bodyAng + sideSign * (Math.PI * 0.50);
                if (typeof getWhaleFlipperWorldPos === 'function') {
                    const fp = getWhaleFlipperWorldPos(c, side, _flipperPosScratch);
                    flipX = fp.x;
                    flipY = fp.y;
                    sockX = Number.isFinite(fp.sockX) ? fp.sockX : c.x;
                    sockY = Number.isFinite(fp.sockY) ? fp.sockY : c.y;
                    if (Number.isFinite(fp.angle)) flipAng = fp.angle;
                } else {
                    const bfx = Math.cos(bodyAng), bfy = Math.sin(bodyAng);
                    flipX = c.x + (-bfy * sideSign) * 24;
                    flipY = c.y + (bfx * sideSign) * 24;
                }
                const restFaceAng = bodyAng + sideSign * (Math.PI * 0.50);

                // When raised/bashing, shield stays rigidly straight/perpendicular to the flipper arm (never pivots in wrist)
                const guardFaceAng = flipAng;

                // Smoothly blend orientation between lowered flank carry and raised flipper-locked pose
                const targetBlend = (raisedNow || bashingNow) ? 1.0 : 0.0;
                if (!this._hasPoseInit) {
                    this._guardBlend = targetBlend;
                    this._hasPoseInit = true;
                } else {
                    const blendRate = bashingNow ? 26.0 : (raisedNow ? 20.0 : 9.5);
                    this._guardBlend += (targetBlend - this._guardBlend) * (1.0 - Math.exp(-blendRate * safeDt));
                }
                const b = Math.max(0.0, Math.min(1.0, this._guardBlend));

                // Rigidly braced orientation in open water + weapon-parity compliant wrist slack on obstacle contact
                let angDiff = guardFaceAng - restFaceAng;
                while (angDiff > Math.PI) angDiff -= Math.PI * 2;
                while (angDiff < -Math.PI) angDiff += Math.PI * 2;
                let baseFaceAng = restFaceAng + angDiff * b;
                while (baseFaceAng > Math.PI) baseFaceAng -= Math.PI * 2;
                while (baseFaceAng < -Math.PI) baseFaceAng += Math.PI * 2;
                this._baseFaceAngle = baseFaceAng;

                const slackAng = this._stepWristSlackRecovery(safeDt);
                let nextFaceAng = baseFaceAng + slackAng;
                while (nextFaceAng > Math.PI) nextFaceAng -= Math.PI * 2;
                while (nextFaceAng < -Math.PI) nextFaceAng += Math.PI * 2;
                nextFaceAng = this._clampShieldRearArc(c, bodyAng, nextFaceAng);

                const flipReach = Math.sqrt((flipX - sockX) * (flipX - sockX) + (flipY - sockY) * (flipY - sockY));
                const handleReachRatio = (SHIELD_CONFIG && typeof SHIELD_CONFIG.handleReachRatio === 'number')
                    ? SHIELD_CONFIG.handleReachRatio
                    : 0.44;
                const handleExt = flipReach * handleReachRatio * b;

                const targetX = flipX + Math.cos(nextFaceAng) * handleExt;
                const targetY = flipY + Math.sin(nextFaceAng) * handleExt;
                this._stepGrabSettle(safeDt, targetX, targetY);
                const visFaceAng = this._blendGrabSettleAngle(nextFaceAng);
                this.gripX = this.x - Math.cos(visFaceAng) * handleExt;
                this.gripY = this.y - Math.sin(visFaceAng) * handleExt;
                this.handleExtension = handleExt;
                this.faceAngle = visFaceAng;
                this.angle = visFaceAng;
                this.angularVel = 0.0;

                this.vx = c.vx || 0;
                this.vy = c.vy || 0;
                const shdBodyOmega = Number.isFinite(c.bodyAngVel)
                    ? c.bodyAngVel
                    : (Number.isFinite(c.angularVelocity) ? c.angularVelocity : 0);
                const srx = this.x - (c.x || 0);
                const sry = this.y - (c.y || 0);
                this._recordHeldMomentum((c.vx || 0) - shdBodyOmega * sry, (c.vy || 0) + shdBodyOmega * srx, shdBodyOmega);
                this.targetFloorDepth = 0;
                this._stepFloorDepth(safeDt, ITEM_DEPTH_RISE_RATE);
                this.outlineAlpha = 0.0;
                this.promptAlpha = 0.0;
                this._syncEndpointsFromPose();
                this.updateInk(safeDt);
                return;
            }

            if (this._wasRaised || this.isRaised) this.onLowered();
            if (this.isBashing) this.endBash();
            this.handleExtension = 0.0;
            super.update(safeDt);
            this.gripX = this.x;
            this.gripY = this.y;
            this.faceAngle = this.angle || 0;
            this._syncEndpointsFromPose();
        }
    }


    const ARMOR_CLUMP_CONFIG = {
        maxHp: 100,
        headMaxHp: 150,
        baseRadius: 24,
        mass: 1.4
    };


    class ArmorClumpItem extends GrabbableItem {
        constructor(x = 0, y = 0, armorHp = ARMOR_CLUMP_CONFIG.maxHp) {
            const clampedHp = Math.max(0, Math.min(ARMOR_CLUMP_CONFIG.maxHp,
                (typeof armorHp === 'number' && Number.isFinite(armorHp)) ? armorHp : ARMOR_CLUMP_CONFIG.maxHp));
            super(x, y, {
                category: 'armor_clump',
                isArmorClump: true,
                radius: ARMOR_CLUMP_CONFIG.baseRadius,
                baseMass: ARMOR_CLUMP_CONFIG.mass
            });
            this.armorHp = clampedHp;
            this.maxDurability = ARMOR_CLUMP_CONFIG.maxHp;
            this.durability = clampedHp;
            this.isBroken = (clampedHp <= 0);
            this._syncWearProfile();
            // Deterministic cluster of whale armor pieces for ground rendering
            const baseSeed = this.wearSeed || Math.random();
            this.clumpPieces = [
                { ox: -10, oy: -6, rot: -0.45 + (baseSeed - 0.5) * 0.3, w: 22, h: 11, kind: 'shoulder' },
                { ox: 10, oy: -5, rot: 0.52 + (baseSeed - 0.5) * 0.3, w: 20, h: 10, kind: 'plate' },
                { ox: 0, oy: 7, rot: 0.12 + (baseSeed - 0.5) * 0.25, w: 24, h: 12, kind: 'chest' },
                { ox: -13, oy: 7, rot: -1.1 + (baseSeed - 0.5) * 0.2, w: 14, h: 8, kind: 'flipper' },
                { ox: 13, oy: 6, rot: 1.05 + (baseSeed - 0.5) * 0.2, w: 14, h: 8, kind: 'flipper' }
            ];
        }

        applyDurabilityDamage(amount) {
            if (this.isBroken || !(amount > 0)) return false;
            this.durability = Math.max(0, this.durability - amount);
            this.armorHp = this.durability;
            this._syncWearProfile();
            if (this.durability <= 0) {
                this.isBroken = true;
                if (typeof spawnArmorClumpBreakDebris === 'function') {
                    spawnArmorClumpBreakDebris(this);
                }
                this._emitShatterSparks(12);
                this.isDead = true;
                if (typeof GameEvents !== 'undefined') {
                    GameEvents.emit('armor:clump_shattered', { item: this });
                }
                return true;
            }
            return false;
        }

        grab(whale) {
            if (!whale || whale.isDead || this.isDead || this.isBroken) return false;
            const equipHp = Math.max(0, Math.min(ARMOR_CLUMP_CONFIG.maxHp, this.armorHp !== undefined ? this.armorHp : this.durability));
            if (typeof whale.equipArmorClump === 'function') {
                whale.equipArmorClump(equipHp);
            } else {
                const maxHp = ARMOR_CLUMP_CONFIG.maxHp;
                const headMaxHp = ARMOR_CLUMP_CONFIG.headMaxHp || 150;
                const ratio = maxHp > 0 ? Math.max(0, Math.min(1, equipHp / maxHp)) : 0;
                const nodeLen = (whale.nodes && whale.nodes.length) ? whale.nodes.length : 0;
                if (!Array.isArray(whale.segmentArmor)) whale.segmentArmor = [];
                whale.segmentArmor.length = nodeLen;
                for (let i = 0; i < nodeLen; i++) {
                    const segMaxHp = (i === 0) ? headMaxHp : maxHp;
                    const segHp = (i === 0) ? (headMaxHp * ratio) : equipHp;
                    whale.segmentArmor[i] = { hp: segHp, maxHp: segMaxHp, wearRatio: 1 - segHp / segMaxHp, damageFlash: 0, seed: Math.random(), inkSlot: { active: false, holdTimer: 0, dissolveTimer: 0, variant: 0, seed: 0, angleOffset: 0, slideDir: 1, bleedSpawned: false, bleedEmittedCount: 0 } };
                }
                whale.flipperArmor = {
                    left: { hp: equipHp, maxHp, wearRatio: 1 - equipHp / maxHp, damageFlash: 0, seed: Math.random(), inkSlot: { active: false, holdTimer: 0, dissolveTimer: 0, variant: 0, seed: 0, angleOffset: 0, slideDir: -1, bleedSpawned: false, bleedEmittedCount: 0 } },
                    right: { hp: equipHp, maxHp, wearRatio: 1 - equipHp / maxHp, damageFlash: 0, seed: Math.random(), inkSlot: { active: false, holdTimer: 0, dissolveTimer: 0, variant: 0, seed: 0, angleOffset: 0, slideDir: 1, bleedSpawned: false, bleedEmittedCount: 0 } }
                };
                whale.hasArmor = equipHp > 0;
                whale.isArmored = equipHp > 0;
                whale.armor = equipHp;
            }
            if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                sfx.playClashAt(whale.x, whale.y);
            }
            this._emitShatterSparks(6);
            this.isApproached = false;
            this.isGrabCandidate = false;
            this.promptAlpha = 0;
            this.outlineAlpha = 0;
            this.isDead = true;
            if (typeof GameEvents !== 'undefined') {
                GameEvents.emit('armor:equipped', { whale, hp: equipHp, item: this });
            }
            return true;
        }

        update(dt) {
            const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
            super.update(safeDt);
        }
    }


    function spawnShield(x, y) { return spawnGrabbableItem('shield', x, y); }

    function spawnArmorClump(x, y, hp) {
        const list = _getItemsArray();
        const item = new ArmorClumpItem(x, y, hp);
        if (list) list.push(item);
        return item;
    }


    function spawnSword(x, y) { return spawnGrabbableItem('sword', x, y); }

    function spawnAxe(x, y) { return spawnGrabbableItem('axe', x, y); }

    function spawnMace(x, y) { return spawnGrabbableItem('mace', x, y); }

    function spawnFlail(x, y) { return spawnGrabbableItem('mace', x, y); }

    function spawnTrident(x, y) { return spawnGrabbableItem('trident', x, y); }

    registerGrabbableItemType({
        id: 'sword',
        label: 'Sword',
        category: 'weapon',
        mass: WEAPON_ARCHETYPES.sword.mass,
        description: '75% whale length, +10% turn bonus, lethal unarmored impale',
        create: (x, y) => new SwordWeapon(x, y)
    });
    registerGrabbableItemType({
        id: 'axe',
        label: 'Axe',
        category: 'weapon',
        mass: WEAPON_ARCHETYPES.axe.mass,
        description: '66% whale length, top-heavy bash/slice, slight turn/mobility penalty',
        create: (x, y) => new AxeWeapon(x, y)
    });
    registerGrabbableItemType({
        id: 'mace',
        label: 'Mace / Flail',
        category: 'weapon',
        mass: WEAPON_ARCHETYPES.mace.mass,
        description: '70% chain length (7 links, in-house Matter.js physics), immense knockback & shield bypass',
        create: (x, y) => new MaceFlailWeapon(x, y)
    });
    registerGrabbableItemType({
        id: 'trident',
        label: 'Trident',
        category: 'trident',
        mass: WEAPON_ARCHETYPES.trident.mass,
        description: 'Throwable grabbable projectile; velocity damage, armor pen, multi-pierce & stick',
        create: (x, y) => new TridentWeapon(x, y)
    });
    registerGrabbableItemType({
        id: 'shield',
        label: 'Shield',
        category: 'shield',
        mass: SHIELD_CONFIG.mass,
        description: '60% whale length, stamina-backed block, ink deflection & bash disarm',
        create: (x, y) => new ShieldItem(x, y)
    });
    registerGrabbableItemType({
        id: 'armor_clump',
        label: 'Armor Clump',
        category: 'armor_clump',
        isArmorClump: true,
        scalesWithLevel: false,
        mass: ARMOR_CLUMP_CONFIG.mass,
        description: 'Equips 0-100 HP forged armor onto every body segment and both flippers',
        create: (x, y) => new ArmorClumpItem(x, y, ARMOR_CLUMP_CONFIG.maxHp)
    });

    // Shared zero-allocation progressive wear-and-tear renderer (scratches, dents, cracks)

    // Share internals across @grabbable submodules
    _g._shieldLineScratch = _shieldLineScratch;
    _g.SHIELD_CONFIG = SHIELD_CONFIG;
    _g.getShieldSegmentLine = getShieldSegmentLine;
    _g.ShieldItem = ShieldItem;
    _g.ARMOR_CLUMP_CONFIG = ARMOR_CLUMP_CONFIG;
    _g.ArmorClumpItem = ArmorClumpItem;

    // Public global exports
    root.SHIELD_CONFIG = SHIELD_CONFIG;
    root.getShieldSegmentLine = getShieldSegmentLine;
    root.ShieldItem = ShieldItem;
    root.ARMOR_CLUMP_CONFIG = ARMOR_CLUMP_CONFIG;
    root.ArmorClumpItem = ArmorClumpItem;
    root.spawnShield = spawnShield;
    root.spawnArmorClump = spawnArmorClump;
    root.spawnSword = spawnSword;
    root.spawnAxe = spawnAxe;
    root.spawnMace = spawnMace;
    root.spawnFlail = spawnFlail;
    root.spawnTrident = spawnTrident;

    return {
        SHIELD_CONFIG,
        getShieldSegmentLine,
        ShieldItem,
        ARMOR_CLUMP_CONFIG,
        ArmorClumpItem,
        spawnShield,
        spawnArmorClump,
        spawnSword,
        spawnAxe,
        spawnMace,
        spawnFlail,
        spawnTrident
    };
}));
