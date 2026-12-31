/**
 * js/grabbable/item_base.js
 * GrabbableItem base class (carry/charge/throw, physics, wear, ink, trail).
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
        isWeaponCategory,
        isShieldCategory,
        isArmorClumpCategory,
        isGrabbableGroundObject,
        getEquipmentScaleForLevel,
        getEquipmentCombatMassFavor,
        MINI_MINE_BASE_RADIUS,
        ITEM_STOP_SPEED,
        ITEM_MAX_CHARGE,
        ITEM_CHARGE_SPEED_MULT,
        ITEM_DEPTH_RISE_RATE,
        ITEM_DEPTH_SINK_RATE,
        ITEM_FALL_DURATION_SEC,
        ITEM_DEPTH_SNAP_EPS,
        _clampItemFloorDepth,
        MINI_MINE_YELLOW_SPEED_THRESHOLD,
        _ITEM_INK_HOLD_DURATION,
        _ITEM_INK_DISSOLVE_DURATION,
        _ITEM_INK_DROPLET_TOTAL,
        _ITEM_INK_BLOOD_COLORS,
        _ITEM_INK_VARIANTS,
        _ITEM_HELD_TRAIL_MAX_LIFE,
        _ITEM_HELD_TRAIL_SLOTS,
        _flipperPosScratch,
        _leftFlipperScratch,
        _rightFlipperScratch,
        _getItemsArray,
        getWhaleFlipperWorldPos
    } = _g;

    const ITEM_GROUND_SILT_ARM_MARGIN = 2.0;
    const ITEM_GROUND_SILT_HIT_MARGIN = 1.5;

    class GrabbableItem {
        constructor(x = 0, y = 0, opts = {}) {
            this.id = _g._nextItemId++;
            this.typeId = opts.typeId || 'item';
            this.category = opts.category || 'throwable';
            this.x = x;
            this.y = y;
            this.vx = 0;
            this.vy = 0;
            this.baseRadius = opts.baseRadius || opts.radius || MINI_MINE_BASE_RADIUS;
            this.radius = this.baseRadius;
            this.isWeapon = Boolean(opts.isWeapon || isWeaponCategory(this.category));
            this.isShield = Boolean(opts.isShield || isShieldCategory(this.category));
            this.isTrident = Boolean(opts.isTrident || this.category === 'trident');
            this.isArmorClump = Boolean(opts.isArmorClump || isArmorClumpCategory(this.category));
            this.scalesWithLevel = (opts.scalesWithLevel !== undefined) ? Boolean(opts.scalesWithLevel) : Boolean(this.isWeapon || this.isShield);
            this.levelScale = 1.0;
            this.wielderLevel = 1;
            this.baseMass = (typeof opts.mass === 'number' && Number.isFinite(opts.mass)) ? opts.mass : 1.0;
            this.combatMassFavor = 1.0;
            this.effectiveMass = this.baseMass;
            this.state = 'idle_world';
            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            this.floorDepth = _clampItemFloorDepth(groundDepth, groundDepth);
            this.targetFloorDepth = this.floorDepth;
            this._fallActive = false;
            this._fallProgress = 1.0;
            this._fallStartElev = 0.0;
            this._fallStartDepth = this.floorDepth;
            this._fallDuration = ITEM_FALL_DURATION_SEC;
            this.elevation = 0.0;
            this.isDead = false;

            this.seed = Math.random() * 1000.0;
            this.phaseOffset = Math.random() * Math.PI * 2;
            this.angle = (opts.angle !== undefined) ? opts.angle : (Math.random() * 0.45 - 0.22);
            this.angularVel = 0;
            this.bobOffset = 0;
            this.glowIntensity = 0.30;
            this.isApproached = false;
            this.isGrabCandidate = false;
            this.promptFlipperSide = null;
            this.outlineAlpha = 0.0;
            this.promptAlpha = 0.0;
            this.siltTimer = 0.0;
            this.wasHighElev = false;
            this._needsGroundSilt = false;
            this.tuskScrapeCooldown = 0.0;
            this._tuskPingCooldown = 0.0;
            this._obsScrapeCooldown = 0.0;
            this._obsPingCooldown = 0.0;

            this.carrier = null;
            this.attachedFlipper = null;
            this.thrower = null;
            this.selfGraceTimer = 0.0;
            this.grabSettleProgress = 1.0;
            this._grabStartAngle = 0.0;
            this._hasHeldMomentum = false;
            this._heldVx = 0;
            this._heldVy = 0;
            this._heldAngVel = 0;

            this.spinCharge = 0.0;
            this.chargeTier = 'GREEN';
            this.isChargingHeld = false;
            this.chargeHoldElapsed = 0.0;
            this.isCancelDecaying = false;
            this.cancelDecayStartCharge = 0.0;
            this.cancelDecayElapsed = 0.0;
            this.chargeDepleted = false;
            this._suppressReleaseThrow = false;
            this._chargeSteppedByCarrier = false;
            this.lastThrowCharge = 0.0;

            // Squid ink splotch state (matches whale 4s hold + 1s slide-off dissolve + 6 black ink droplets)
            this.inkSlot = {
                active: false,
                holdTimer: 0,
                dissolveTimer: 0,
                variant: 0,
                seed: 0,
                angleOffset: 0,
                slideDir: 1,
                bleedSpawned: false,
                bleedEmittedCount: 0
            };
            this.isInked = false;
            this.rubyDecalSlot = {
                active: false,
                holdTimer: 0,
                dissolveTimer: 0,
                seed: 0,
                angleOffset: 0,
                slideDir: 1
            };
            this.wearSeed = Math.random();
            this.wearProfile = (typeof createEquipmentWearProfile === 'function')
                ? createEquipmentWearProfile(this.maxDurability || 100, this.wearSeed)
                : { maxDurability: this.maxDurability || 100, durability: this.durability !== undefined ? this.durability : 100, wearRatio: 0, scratchCount: 0, dentCount: 0, crackLevel: 0, seed: this.wearSeed, inkSlot: this.inkSlot };
            if (this.wearProfile) this.wearProfile.inkSlot = this.inkSlot;

            // Zero-allocation dodgeball-parity motion-blur & trail ring buffer
            this._trailX = new Float32Array(_ITEM_HELD_TRAIL_SLOTS);
            this._trailY = new Float32Array(_ITEM_HELD_TRAIL_SLOTS);
            this._trailAge = new Float32Array(_ITEM_HELD_TRAIL_SLOTS);
            this._trailAge.fill(99.0);
            this._trailHead = 0;
            this._trailEmitAccum = 0.0;
            this._trailActive = false;
        }

        getWearRatio() {
            const maxD = (typeof this.maxDurability === 'number' && this.maxDurability > 0) ? this.maxDurability : 0;
            if (maxD <= 0) return 0;
            const curD = (typeof this.durability === 'number' && Number.isFinite(this.durability)) ? this.durability : maxD;
            return Math.max(0, Math.min(1, 1 - curD / maxD));
        }

        _syncWearProfile() {
            const maxD = (typeof this.maxDurability === 'number' && this.maxDurability > 0) ? this.maxDurability : 100;
            const curD = (typeof this.durability === 'number' && Number.isFinite(this.durability)) ? this.durability : maxD;
            if (typeof syncEquipmentWearProfile === 'function' && this.wearProfile) {
                syncEquipmentWearProfile(this.wearProfile, curD, maxD);
            } else if (this.wearProfile) {
                const wear = Math.max(0, Math.min(1, 1 - curD / maxD));
                this.wearProfile.maxDurability = maxD;
                this.wearProfile.durability = curD;
                this.wearProfile.wearRatio = wear;
                this.wearProfile.scratchCount = wear > 0.12 ? Math.min(5, Math.floor((wear - 0.12) * 7) + 1) : 0;
                this.wearProfile.dentCount = wear > 0.35 ? Math.min(3, Math.floor((wear - 0.35) * 5) + 1) : 0;
                this.wearProfile.crackLevel = wear > 0.60 ? (wear > 0.82 ? 2 : 1) : 0;
            }
        }

        _emitShatterSparks(count = 14) {
            if (typeof particles === 'undefined' || !particles) return;
            const spawnFn = (typeof getPooledSpark === 'function')
                ? getPooledSpark
                : (typeof Spark === 'function' ? (sx, sy, vx, vy, c) => new Spark(sx, sy, vx, vy, c) : null);
            if (!spawnFn) return;
            for (let i = 0; i < count; i++) {
                const ang = Math.random() * Math.PI * 2;
                const spd = 85 + Math.random() * 210;
                const col = (i % 3 === 0) ? '#f8fafc' : ((i % 3 === 1) ? '#94a3b8' : '#cbd5e1');
                particles.push(spawnFn(this.x, this.y, Math.cos(ang) * spd, Math.sin(ang) * spd, col));
            }
        }

        applyInk(inkParticle) {
            if (this.isDead) return false;
            const slot = this.inkSlot;
            if (!slot.active || slot.dissolveTimer > 0) {
                slot.variant = Math.floor(Math.random() * _ITEM_INK_VARIANTS.length);
                slot.seed = Math.random();
                slot.angleOffset = (Math.random() - 0.5) * 0.90;
                const fx = Math.cos(this.angle || 0);
                const fy = Math.sin(this.angle || 0);
                const nx = -fy, ny = fx;
                if (inkParticle) {
                    const sideDot = (inkParticle.x - this.x) * nx + (inkParticle.y - this.y) * ny;
                    slot.slideDir = (Math.abs(sideDot) > 0.5) ? (sideDot >= 0 ? 1 : -1) : (Math.random() < 0.5 ? -1 : 1);
                } else {
                    slot.slideDir = Math.random() < 0.5 ? -1 : 1;
                }
            }
            slot.active = true;
            slot.holdTimer = _ITEM_INK_HOLD_DURATION;
            slot.dissolveTimer = 0;
            slot.bleedSpawned = false;
            slot.bleedEmittedCount = 0;
            this.isInked = true;
            return true;
        }

        applyRubyDecal(hitX, hitY) {
            if (this.isDead) return false;
            const slot = this.rubyDecalSlot;
            if (!slot) return false;
            slot.active = true;
            slot.holdTimer = _ITEM_INK_HOLD_DURATION;
            slot.dissolveTimer = 0;
            slot.seed = Math.random();
            slot.angleOffset = (Math.random() - 0.5) * 0.75;
            if (Number.isFinite(hitX) && Number.isFinite(hitY)) {
                const fx = Math.cos(this.angle || 0), fy = Math.sin(this.angle || 0);
                const nx = -fy, ny = fx;
                slot.slideDir = (((hitX - this.x) * nx + (hitY - this.y) * ny) >= 0) ? 1 : -1;
            } else {
                slot.slideDir = Math.random() < 0.5 ? -1 : 1;
            }
            return true;
        }

        updateInk(dt) {
            if (this.rubyDecalSlot && this.rubyDecalSlot.active) {
                const rs = this.rubyDecalSlot;
                if (this.isDead) {
                    rs.active = false; rs.holdTimer = 0; rs.dissolveTimer = 0;
                } else if (rs.holdTimer > 0) {
                    rs.holdTimer -= dt;
                    if (rs.holdTimer <= 0) {
                        rs.dissolveTimer = Math.max(1e-5, -rs.holdTimer);
                        rs.holdTimer = 0;
                    }
                } else {
                    rs.dissolveTimer += dt;
                    if (rs.dissolveTimer >= _ITEM_INK_DISSOLVE_DURATION) {
                        rs.active = false; rs.holdTimer = 0; rs.dissolveTimer = 0;
                    }
                }
            }
            const slot = this.inkSlot;
            if (!slot || !slot.active) {
                this.isInked = false;
                return;
            }
            if (this.isDead) {
                slot.active = false;
                slot.holdTimer = 0;
                slot.dissolveTimer = 0;
                this.isInked = false;
                return;
            }
            if (slot.holdTimer > 0) {
                slot.holdTimer -= dt;
                if (slot.holdTimer <= 0) {
                    slot.dissolveTimer = Math.max(1e-5, -slot.holdTimer);
                    slot.holdTimer = 0;
                }
            } else {
                slot.dissolveTimer += dt;
            }

            if (slot.holdTimer <= 0 && slot.dissolveTimer > 0 && !slot.bleedSpawned) {
                const dissolveP = Math.min(1.0, slot.dissolveTimer / _ITEM_INK_DISSOLVE_DURATION);
                const targetEmitted = Math.min(_ITEM_INK_DROPLET_TOTAL, Math.floor(dissolveP * _ITEM_INK_DROPLET_TOTAL + 1e-6));
                let emitted = slot.bleedEmittedCount || 0;
                while (emitted < targetEmitted) {
                    const stepP = (emitted + 1) / _ITEM_INK_DROPLET_TOTAL;
                    if ((typeof bloodyEffectEnabled === 'undefined' || bloodyEffectEnabled) &&
                        typeof bloodDroplets !== 'undefined' && bloodDroplets &&
                        (typeof getPooledBloodDroplet === 'function' || typeof BloodDroplet === 'function')) {
                        const dp = Math.min(dissolveP, stepP);
                        const fx = Math.cos(this.angle || 0), fy = Math.sin(this.angle || 0);
                        const nx = -fy, ny = fx;
                        const nr = this.radius || MINI_MINE_BASE_RADIUS;
                        const slideSign = slot.slideDir || 1;
                        const slideEase = dp * dp;
                        const bx = this.x - fx * (nr * (0.20 + 0.85 * slideEase)) + nx * (slideSign * nr * (0.22 + 0.55 * slideEase));
                        const by = this.y - fy * (nr * (0.20 + 0.85 * slideEase)) + ny * (slideSign * nr * (0.22 + 0.55 * slideEase));
                        const washBack = 36 + Math.random() * 54;
                        const washLat = (24 + Math.random() * 44) * slideSign;
                        const dvx = -fx * washBack + nx * washLat + (Math.random() - 0.5) * 34 + (this.vx || 0) * 0.25;
                        const dvy = -fy * washBack + ny * washLat + (Math.random() - 0.5) * 34 + (this.vy || 0) * 0.25;
                        const jx = bx + (Math.random() - 0.5) * (nr * 0.45);
                        const jy = by + (Math.random() - 0.5) * (nr * 0.45);
                        const col = _ITEM_INK_BLOOD_COLORS[emitted % _ITEM_INK_BLOOD_COLORS.length];
                        const drop = (typeof getPooledBloodDroplet === 'function')
                            ? getPooledBloodDroplet(jx, jy, dvx, dvy, col)
                            : new BloodDroplet(jx, jy, dvx, dvy, col);
                        drop.size = (2.1 + Math.random() * 2.2) * (1.0 - 0.30 * Math.max(0, Math.min(1, dp)));
                        bloodDroplets.push(drop);
                    }
                    emitted++;
                }
                slot.bleedEmittedCount = emitted;
                if (emitted >= _ITEM_INK_DROPLET_TOTAL) slot.bleedSpawned = true;
            }

            if (slot.holdTimer <= 0 && slot.dissolveTimer >= _ITEM_INK_DISSOLVE_DURATION) {
                slot.active = false;
                slot.holdTimer = 0;
                slot.dissolveTimer = 0;
                slot.bleedSpawned = true;
                slot.bleedEmittedCount = _ITEM_INK_DROPLET_TOTAL;
                this.isInked = false;
            } else {
                this.isInked = true;
            }
        }

        updateTrail(dt) {
            const ages = this._trailAge;
            if (!ages) return;
            let anyAlive = false;
            for (let k = 0; k < _ITEM_HELD_TRAIL_SLOTS; k++) {
                if (ages[k] < _ITEM_HELD_TRAIL_MAX_LIFE) {
                    ages[k] += dt;
                    if (ages[k] < _ITEM_HELD_TRAIL_MAX_LIFE) anyAlive = true;
                }
            }
            const spd = Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0));
            const shouldEmit = Boolean(
                (this.state === 'projectile' && spd > 220) ||
                (this.isCarried() && (this.spinCharge || 0) > 0.50 && (this.isChargingHeld || this.isCancelDecaying))
            );
            if (shouldEmit) {
                this._trailEmitAccum += dt;
                if (this._trailEmitAccum >= 0.012) {
                    this._trailEmitAccum = 0.0;
                    const nextHead = (this._trailHead + 1) & 15;
                    this._trailHead = nextHead;
                    this._trailX[nextHead] = this.x;
                    this._trailY[nextHead] = this.y;
                    ages[nextHead] = 0.0;
                    anyAlive = true;
                }
            } else {
                this._trailEmitAccum = 0.0;
            }
            this._trailActive = anyAlive;
        }

        isCarried() {
            return (this.state === 'held' || this.state === 'charging') && Boolean(this.carrier);
        }

        _stepFloorDepth(dt, rate) {
            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            const target = _clampItemFloorDepth(this.targetFloorDepth, groundDepth);
            const current = _clampItemFloorDepth(this.floorDepth, groundDepth);
            const diff = target - current;
            if (Math.abs(diff) < ITEM_DEPTH_SNAP_EPS) {
                this.floorDepth = target;
            } else {
                const k = 1 - Math.exp(-rate * dt);
                const next = _clampItemFloorDepth(current + diff * k, groundDepth);
                this.floorDepth = (Math.abs(target - next) < ITEM_DEPTH_SNAP_EPS) ? target : next;
            }
            this.targetFloorDepth = target;
            const synced = this.syncFloorDepth();
            if (this.floorDepth <= groundDepth - ITEM_GROUND_SILT_ARM_MARGIN) {
                this._needsGroundSilt = true;
                this.wasHighElev = true;
            }
            return synced;
        }

        beginFall(optDurationSec) {
            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            const curElev = Math.max(0, Math.min(1.0, this.getElevation()));
            const curFd = _clampItemFloorDepth(this.floorDepth, groundDepth);
            const depthElev = 0.38 * Math.max(0, Math.min(1.0, 1.0 - curFd / groundDepth));
            const startElev = Math.max(curElev, depthElev);
            if (startElev <= 0.004 && curFd >= groundDepth - 0.1) {
                this._fallActive = false;
                this._fallProgress = 1.0;
                this._fallStartElev = 0.0;
                this._fallStartDepth = groundDepth;
                this.elevation = 0.0;
                this.floorDepth = groundDepth;
                this.targetFloorDepth = groundDepth;
                return false;
            }
            const baseDur = (typeof optDurationSec === 'number' && optDurationSec > 0) ? optDurationSec : ITEM_FALL_DURATION_SEC;
            const heightFrac = Math.max(0.35, Math.min(1.0, Math.max(startElev, (groundDepth - curFd) / groundDepth)));
            this._fallActive = true;
            this._fallProgress = 0.0;
            this._fallStartElev = startElev;
            this._fallStartDepth = curFd;
            this._fallDuration = baseDur * heightFrac;
            this.elevation = startElev;
            this.targetFloorDepth = groundDepth;
            if (this.floorDepth <= groundDepth - ITEM_GROUND_SILT_ARM_MARGIN) {
                this._needsGroundSilt = true;
                this.wasHighElev = true;
            }
            return true;
        }

        cancelFall() {
            this._fallActive = false;
            this._fallProgress = 1.0;
            this._fallStartElev = 0.0;
        }

        _stepFall(dt) {
            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            if (!this._fallActive) return this._stepFloorDepth(dt, ITEM_DEPTH_SINK_RATE);
            const dur = Math.max(0.08, this._fallDuration || ITEM_FALL_DURATION_SEC);
            this._fallProgress = Math.min(1.0, (this._fallProgress || 0) + dt / dur);
            const p = this._fallProgress;
            // Weighted underwater settle: gentle drift at release, smooth fall through water, cushioned seabed landing
            const u = Math.pow(p, 1.2);
            const rem = 1.0 - (u * u * (3.0 - 2.0 * u));
            this.elevation = Math.max(0.0, this._fallStartElev * rem);
            this.floorDepth = _clampItemFloorDepth(this._fallStartDepth + (groundDepth - this._fallStartDepth) * (1.0 - rem), groundDepth);
            this.targetFloorDepth = groundDepth;
            if (p >= 1.0 - 1e-6) {
                this._fallActive = false;
                this._fallProgress = 1.0;
                this.elevation = 0.0;
                this.floorDepth = groundDepth;
            }
            if (this.floorDepth <= groundDepth - ITEM_GROUND_SILT_ARM_MARGIN) {
                this._needsGroundSilt = true;
                this.wasHighElev = true;
            }
            return this.floorDepth;
        }

        getElevation() {
            if (this.state === 'projectile') {
                const spd = Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0));
                if (spd < 15) return 0.0;
                const norm = Math.max(0, Math.min(1.0, (spd - 15) / 1200));
                return norm * norm * (3.0 - 2.0 * norm);
            }
            if (this._fallActive) {
                return Math.max(0.0, Math.min(1.0, Number.isFinite(this.elevation) ? this.elevation : 0.0));
            }
            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            const fd = _clampItemFloorDepth(this.floorDepth, groundDepth);
            return 0.38 * (1.0 - fd / groundDepth);
        }
        getShadowElevation() {
            return this.getElevation();
        }
        getFloorDepth() {
            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            if (this.state === 'projectile') {
                const elev = Math.max(0, Math.min(1.0, this.getElevation()));
                this.floorDepth = _clampItemFloorDepth((1.0 - elev) * groundDepth, groundDepth);
                this.targetFloorDepth = this.floorDepth;
                return this.floorDepth;
            }
            this.floorDepth = _clampItemFloorDepth(this.floorDepth, groundDepth);
            return this.floorDepth;
        }
        syncFloorDepth() {
            if (this._fallActive && this.state !== 'projectile') {
                return this.getFloorDepth();
            }
            this.elevation = this.getElevation();
            return this.getFloorDepth();
        }
        getSpinCharge() { return this.spinCharge || 0.0; }
        getMaxCharge() { return ITEM_MAX_CHARGE; }
        isStationary() {
            if (this.isCarried() || this.state === 'projectile') return false;
            if (this.state !== 'idle_world') return false;
            const threshold = (typeof DODGEBALL_STATIONARY_SPEED_THRESHOLD !== 'undefined') ? DODGEBALL_STATIONARY_SPEED_THRESHOLD : 40;
            return Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0)) <= threshold;
        }
        isFastMoving() {
            if (this.isCarried()) return false;
            const spd = Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0));
            return (this.state === 'projectile' && spd >= 240) || spd >= 420;
        }

        _sampleNoise(t) {
            return Math.sin(t * 1.13 + this.phaseOffset) * 0.55 + Math.sin(t * 2.41 + this.seed) * 0.45;
        }

        syncScaleToWielder(whale) {
            if (!whale) {
                this.levelScale = 1.0;
                this.wielderLevel = 1;
                this.combatMassFavor = 1.0;
                this.effectiveMass = this.baseMass || 1.0;
                if (this.baseRadius) this.radius = this.baseRadius;
                return 1.0;
            }
            const lvl = Math.max(1, Math.min(20, Number(whale.level) || 1));
            this.wielderLevel = lvl;
            const favor = getEquipmentCombatMassFavor(whale);
            this.combatMassFavor = favor;
            this.effectiveMass = (this.baseMass || 1.0) * favor;
            if (this.scalesWithLevel || this.isWeapon || this.isShield) {
                const sc = getEquipmentScaleForLevel(whale);
                this.levelScale = sc;
                this.radius = (this.baseRadius || this.radius || MINI_MINE_BASE_RADIUS) * sc;
                return sc;
            }
            this.levelScale = 1.0;
            return 1.0;
        }

        grab(whale, forcedSide) {
            if (!whale || whale.isDead || this.isDead || !isGrabbableGroundObject(this)) return false;
            if (whale.heldDodgeball) return false;

            const canLeft = (typeof whale.isFlipperSevered === 'function') ? !whale.isFlipperSevered('left') : true;
            const canRight = (typeof whale.isFlipperSevered === 'function') ? !whale.isFlipperSevered('right') : true;
            const hasSlotRefs = ('leftFlipperItem' in whale) || ('rightFlipperItem' in whale);
            const leftFree = canLeft && !(hasSlotRefs ? whale.leftFlipperItem : (whale.heldItem && whale.heldItemFlipper === 'left'));
            const rightFree = canRight && !(hasSlotRefs ? whale.rightFlipperItem : (whale.heldItem && whale.heldItemFlipper === 'right'));
            if (!leftFree && !rightFree) return false;

            let chosenFlipper;
            if (forcedSide === 'left') {
                if (!leftFree) return false;
                chosenFlipper = 'left';
            } else if (forcedSide === 'right') {
                if (!rightFree) return false;
                chosenFlipper = 'right';
            } else if (leftFree && !rightFree) {
                chosenFlipper = 'left';
            } else if (rightFree && !leftFree) {
                chosenFlipper = 'right';
            } else {
                const leftPos = getWhaleFlipperWorldPos(whale, 'left', _leftFlipperScratch);
                const rightPos = getWhaleFlipperWorldPos(whale, 'right', _rightFlipperScratch);
                const dLeft = Math.sqrt((this.x - leftPos.x) * (this.x - leftPos.x) + (this.y - leftPos.y) * (this.y - leftPos.y));
                const dRight = Math.sqrt((this.x - rightPos.x) * (this.x - rightPos.x) + (this.y - rightPos.y) * (this.y - rightPos.y));
                chosenFlipper = (dLeft <= dRight) ? 'left' : 'right';
            }

            this.carrier = whale;
            this.attachedFlipper = chosenFlipper;
            this.state = 'held';
            this.isApproached = false;
            this.isGrabCandidate = false;
            this.promptFlipperSide = null;
            this.grabSettleProgress = 0.0;
            this._grabStartAngle = Number.isFinite(this.angle) ? this.angle : 0.0;
            this.cancelFall();
            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            this.floorDepth = _clampItemFloorDepth(this.floorDepth, groundDepth);
            this.targetFloorDepth = 0;
            this.syncFloorDepth();
            this.vx = 0;
            this.vy = 0;
            this.spinCharge = 0.0;
            this.chargeTier = 'GREEN';
            this.isChargingHeld = false;
            this.chargeHoldElapsed = 0.0;
            this.isCancelDecaying = false;
            this.chargeDepleted = false;
            this._suppressReleaseThrow = false;
            this.syncScaleToWielder(whale);

            if (typeof whale.setFlipperItem === 'function') {
                whale.setFlipperItem(chosenFlipper, this);
            } else {
                if (chosenFlipper === 'left') whale.leftFlipperItem = this;
                else whale.rightFlipperItem = this;
                whale.heldItem = this;
                whale.heldItemFlipper = chosenFlipper;
            }
            whale.heldItemGrabAnim = 1.0;
            whale.heldItemCharge = 0.0;
            if (whale.isPlayer) {
                whale.requireNewClickToThrow = true;
            }
            if (typeof syncHeldItemCursorVariant === 'function' && !this.isWeapon && !this.isShield) {
                syncHeldItemCursorVariant(true);
            }
            return true;
        }

        beginCharge() {
            if (!this.isCarried() || this.isCancelDecaying || this.chargeDepleted) return false;
            if (!this.isChargingHeld) {
                this.isChargingHeld = true;
                this.chargeHoldElapsed = 0.0;
            }
            this.state = 'charging';
            return true;
        }

        cancelCharge() {
            if (!this.isCarried() || this.isCancelDecaying) return false;
            const curCharge = Math.max(0, Math.min(1.0, this.spinCharge || 0));
            if (curCharge <= 0.0001 && !this.isChargingHeld) return false;
            this.isCancelDecaying = true;
            this.cancelDecayStartCharge = curCharge;
            this.cancelDecayElapsed = 0.0;
            this.isChargingHeld = false;
            this.chargeHoldElapsed = 0.0;
            this._suppressReleaseThrow = true;
            this.state = 'held';
            return true;
        }

        stepChargeState(dt, isHoldActive, cancelTriggered = false) {
            if (!this.isCarried()) return;
            const safeDt = (typeof dt === 'number' && dt > 0) ? dt : 0;
            const baseChargeDur = (typeof DODGEBALL_CHARGE_DURATION_SEC !== 'undefined') ? DODGEBALL_CHARGE_DURATION_SEC : 2.5;
            const chargeDur = baseChargeDur / ITEM_CHARGE_SPEED_MULT;
            const maxCharge = ITEM_MAX_CHARGE;
            const timeToMax = chargeDur * maxCharge;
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
                    this.state = 'held';
                }
            } else if (isHoldActive) {
                if (!this.chargeDepleted) {
                    if (!this.isChargingHeld && this.chargeHoldElapsed <= 0 && (this.spinCharge || 0) > 0.0001) {
                        this.chargeHoldElapsed = Math.min(timeToMax, this.spinCharge * chargeDur);
                    }
                    this.isChargingHeld = true;
                    this.state = 'charging';
                    this.chargeHoldElapsed += safeDt;
                    if (this.chargeHoldElapsed <= timeToMax) {
                        this.spinCharge = Math.min(maxCharge, this.chargeHoldElapsed / chargeDur);
                    } else if (this.chargeHoldElapsed <= overholdStart) {
                        this.spinCharge = maxCharge;
                    } else if (this.chargeHoldElapsed < overholdStart + overholdDecayDur) {
                        const overT = this.chargeHoldElapsed - overholdStart;
                        this.spinCharge = Math.max(0.0, maxCharge * (1.0 - overT / overholdDecayDur));
                    } else {
                        this.spinCharge = 0.0;
                        this.chargeDepleted = true;
                        this.isChargingHeld = false;
                        this._suppressReleaseThrow = true;
                        this.state = 'held';
                    }
                }
            } else {
                this.isChargingHeld = false;
                this.chargeHoldElapsed = 0.0;
                this.chargeDepleted = false;
                this.state = 'held';
                if (!this._chargeSteppedByCarrier) {
                    this._suppressReleaseThrow = false;
                }
            }

            const c = Math.max(0, Math.min(maxCharge, this.spinCharge || 0));
            this.spinCharge = c;
            const cNorm = maxCharge > 0 ? (c / maxCharge) : 0;
            this.chargeTier = (cNorm <= 0.50) ? 'GREEN' : (cNorm <= 0.80 ? 'YELLOW' : 'RED');
            if (this.carrier) {
                this.carrier.heldItemCharge = c;
            }
        }

        releaseCharge(shouldLaunch = true) {
            if (!this.isCarried()) return false;
            this.isChargingHeld = false;
            this.chargeHoldElapsed = 0.0;
            if (this.isCancelDecaying || this.chargeDepleted || this._suppressReleaseThrow) {
                this.chargeDepleted = false;
                if (!this.isCancelDecaying) {
                    this._suppressReleaseThrow = false;
                }
                this.state = 'held';
                return false;
            }
            if (!shouldLaunch || !this.carrier) return false;
            return this.launch();
        }

        launch() {
            if (!this.isCarried() || !this.carrier) return false;
            const carrier = this.carrier;
            const charge = Math.max(0, Math.min(1.0, this.spinCharge || 0));
            const aimAngle = (carrier.angle !== undefined) ? carrier.angle : 0;

            if (charge <= 0.06) {
                const sideSign = (this.attachedFlipper === 'left') ? -1 : 1;
                const isSideToss = Math.random() < 0.5;
                const tossAngle = isSideToss
                    ? (aimAngle + sideSign * (1.05 + Math.random() * 0.45))
                    : (aimAngle + sideSign * (0.08 + Math.random() * 0.24) * (Math.random() < 0.7 ? 1 : -1));
                const tossSpeed = isSideToss
                    ? (185 + Math.random() * 75)
                    : (215 + Math.random() * 80);

                const tossFlipper = this.attachedFlipper;
                const cvx = carrier.vx || 0;
                const cvy = carrier.vy || 0;

                this.thrower = carrier;
                this.selfGraceTimer = 0.24;
                this.lastThrowCharge = 0.0;
                carrier.lastDodgeballCharge = 0.0;
                carrier.lastThrownDodgeball = null;
                carrier.lastThrownItem = this;
                if (typeof carrier.setFlipperItem === 'function' && tossFlipper) {
                    carrier.setFlipperItem(tossFlipper, null);
                } else {
                    if (tossFlipper === 'left' && carrier.leftFlipperItem === this) carrier.leftFlipperItem = null;
                    if (tossFlipper === 'right' && carrier.rightFlipperItem === this) carrier.rightFlipperItem = null;
                    carrier.heldItem = null;
                    carrier.heldItemFlipper = null;
                }
                carrier.heldItemCharge = 0.0;
                carrier.heldItemThrowAnim = 0.55;
                carrier.heldItemThrowFlipper = tossFlipper;
                carrier.heldItemThrowMode = isSideToss ? 'toss_side' : 'toss_front';
                carrier.heldItemThrowAnimDuration = 0.36;
                carrier.heldItemThrowAnimTimer = 0.36;
                carrier.heldItemThrowAnimStrength = 0.38;

                this.carrier = null;
                this.attachedFlipper = null;
                this.beginFall();
                this.state = 'idle_world';
                this.vx = Math.cos(tossAngle) * tossSpeed + cvx * 0.42;
                this.vy = Math.sin(tossAngle) * tossSpeed + cvy * 0.42;
                this.angularVel = (isSideToss ? -sideSign : sideSign) * (2.2 + Math.random() * 2.0);
                const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
                this.targetFloorDepth = groundDepth;
                this.syncFloorDepth();
                this.spinCharge = 0.0;
                this.isChargingHeld = false;
                this.chargeHoldElapsed = 0.0;
                this.isCancelDecaying = false;
                this.chargeDepleted = false;
                this._suppressReleaseThrow = false;

                if (typeof syncHeldItemCursorVariant === 'function') {
                    syncHeldItemCursorVariant(false);
                }
                return true;
            }

            const telem = (typeof computeDodgeballChargeTelemetry === 'function')
                ? computeDodgeballChargeTelemetry(charge)
                : { projectedSpeed: 920 + charge * 1360 };
            const rawMass = (typeof this.baseMass === 'number' && Number.isFinite(this.baseMass) && this.baseMass > 0) ? this.baseMass : 1.0;
            const massSpeedScale = Math.max(0.75, Math.min(1.15, 1.0 / Math.sqrt(rawMass)));
            const launchSpeed = (telem.projectedSpeed || 920) * massSpeedScale;

            const launchFlipper = this.attachedFlipper;
            this.thrower = carrier;
            this.selfGraceTimer = 0.24;
            this.lastThrowCharge = charge;
            carrier.lastDodgeballCharge = charge;
            carrier.lastThrownDodgeball = null;
            carrier.lastThrownItem = this;
            if (typeof carrier.setFlipperItem === 'function' && launchFlipper) {
                carrier.setFlipperItem(launchFlipper, null);
            } else {
                if (launchFlipper === 'left' && carrier.leftFlipperItem === this) carrier.leftFlipperItem = null;
                if (launchFlipper === 'right' && carrier.rightFlipperItem === this) carrier.rightFlipperItem = null;
                carrier.heldItem = null;
                carrier.heldItemFlipper = null;
            }
            carrier.heldItemCharge = 0.0;
            carrier.heldItemThrowAnim = 1.0;
            carrier.heldItemThrowFlipper = this.attachedFlipper;
            carrier.heldItemThrowMode = 'throw';
            carrier.heldItemThrowAnimDuration = 0.55;
            carrier.heldItemThrowAnimTimer = carrier.heldItemThrowAnimDuration;
            carrier.heldItemThrowAnimStrength = Math.max(0.25, charge);

            this.carrier = null;
            this.attachedFlipper = null;
            this.cancelFall();
            this.state = 'projectile';
            this.vx = Math.cos(aimAngle) * launchSpeed + (carrier.vx || 0) * 0.22;
            this.vy = Math.sin(aimAngle) * launchSpeed + (carrier.vy || 0) * 0.22;
            this.angularVel = (Math.random() < 0.5 ? -1 : 1) * (2.5 + charge * 8.0);
            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            this.floorDepth = _clampItemFloorDepth(this.floorDepth, groundDepth);
            this.targetFloorDepth = groundDepth;
            this.syncFloorDepth();
            this.spinCharge = 0.0;
            this.isChargingHeld = false;
            this.chargeHoldElapsed = 0.0;
            this.isCancelDecaying = false;
            this.chargeDepleted = false;
            this._suppressReleaseThrow = false;

            if (typeof syncHeldItemCursorVariant === 'function') {
                syncHeldItemCursorVariant(false);
            }
            return true;
        }

        _recordHeldMomentum(vx, vy, angVel) {
            if (!Number.isFinite(vx) || !Number.isFinite(vy)) return;
            const maxSpd = 1400;
            const spd = Math.sqrt(vx * vx + vy * vy);
            if (spd > maxSpd) {
                const s = maxSpd / spd;
                this._heldVx = vx * s;
                this._heldVy = vy * s;
            } else {
                this._heldVx = vx;
                this._heldVy = vy;
            }
            this._heldAngVel = Number.isFinite(angVel) ? Math.max(-14, Math.min(14, angVel)) : 0;
            this._hasHeldMomentum = true;
        }

        drop(impX, impY) {
            const inheritVel = (impX === undefined || impY === undefined);
            let dropVx = 0;
            let dropVy = 0;
            let dropAngVel = this.angularVel || 0;
            if (inheritVel) {
                if (this._hasHeldMomentum) {
                    dropVx = this._heldVx;
                    dropVy = this._heldVy;
                    dropAngVel = this._heldAngVel;
                } else if (this.carrier) {
                    const c = this.carrier;
                    const bodyOmega = Number.isFinite(c.bodyAngVel)
                        ? c.bodyAngVel
                        : (Number.isFinite(c.angularVelocity) ? c.angularVelocity : 0);
                    const rx = this.x - (c.x || 0);
                    const ry = this.y - (c.y || 0);
                    dropVx = (c.vx || 0) - bodyOmega * ry;
                    dropVy = (c.vy || 0) + bodyOmega * rx;
                    dropAngVel = bodyOmega;
                } else {
                    dropVx = this.vx || 0;
                    dropVy = this.vy || 0;
                }
                const maxSpd = 1400;
                const spd = Math.sqrt(dropVx * dropVx + dropVy * dropVy);
                if (spd > maxSpd) {
                    const s = maxSpd / spd;
                    dropVx *= s;
                    dropVy *= s;
                }
            } else {
                dropVx = impX;
                dropVy = impY;
            }
            const droppedFlipper = this.attachedFlipper;
            if (this.carrier) {
                const c = this.carrier;
                if (droppedFlipper && typeof c.setFlipperItem === 'function') {
                    if (c.getFlipperItem(droppedFlipper) === this) c.setFlipperItem(droppedFlipper, null);
                } else {
                    if (c.leftFlipperItem === this) c.leftFlipperItem = null;
                    if (c.rightFlipperItem === this) c.rightFlipperItem = null;
                    if (c.heldItem === this) {
                        c.heldItem = null;
                        c.heldItemFlipper = null;
                        c.heldItemCharge = 0.0;
                    }
                }
            }
            this.carrier = null;
            this.attachedFlipper = null;
            this.syncScaleToWielder(null);
            this.vx = dropVx;
            this.vy = dropVy;
            if (inheritVel && !this.isWeapon) {
                this.angularVel = dropAngVel;
            }
            this._hasHeldMomentum = false;
            this._heldVx = 0;
            this._heldVy = 0;
            this._heldAngVel = 0;
            this.beginFall();
            this.state = 'idle_world';
            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            this.targetFloorDepth = groundDepth;
            this.syncFloorDepth();
            this.spinCharge = 0.0;
            this.isChargingHeld = false;
            this.chargeHoldElapsed = 0.0;
            this.isCancelDecaying = false;
            this.chargeDepleted = false;
            this._suppressReleaseThrow = false;
            if (typeof syncHeldItemCursorVariant === 'function') {
                syncHeldItemCursorVariant(false);
            }
        }

        updateIdleWake(dt) {
            const t = _g._globalItemTime + this.phaseOffset;
            const whooshWave = Math.sin(t * 0.72) * 0.36 + Math.sin(t * 1.91 + this.seed) * 0.22;
            const noiseWave = this._sampleNoise(t * 0.42) * 0.28;
            this.angularVel = whooshWave + noiseWave;
            this.angle += this.angularVel * dt;

            const bobPrimary = Math.sin(t * 1.05) * 0.5 + 0.5;
            const bobAsym = Math.pow(bobPrimary, 1.45);
            const bobRipple = Math.sin(t * 2.18 + this.seed * 0.7) * 0.14;
            this.bobOffset = (bobAsym * 1.6) + bobRipple * 0.8;

            this.glowIntensity = 0.24 + 0.14 * (0.5 + 0.5 * Math.sin(t * 1.4 + this.seed * 0.3));

            const drag = Math.exp(-4.5 * dt);
            this.vx *= drag;
            this.vy *= drag;
            this.x += this.vx * dt;
            this.y += this.vy * dt;
            this._resolveIdleCollisions(dt);
            this._clampToArenaBounds(0.5);
            this.syncFloorDepth();
        }

        _resolveStaticObjectCollisions(restitution = 0.52, spinScale = 0.004, allowArmOnHit = false) {
            const itemR = this.radius || MINI_MINE_BASE_RADIUS;
            let armedOnHit = false;
            const resolveOneList = (objList, fallbackRad) => {
                if (!objList || objList.length === 0) return;
                for (let o = 0; o < objList.length; o++) {
                    const obj = objList[o];
                    if (!obj || obj.isDead) continue;
                    let nx = 0, ny = 0, overlap = 0;
                    if (typeof obj.resolveCircleCollision === 'function') {
                        const hit = obj.resolveCircleCollision(this.x, this.y, itemR);
                        if (!hit || hit.overlap <= 0) continue;
                        nx = hit.nx;
                        ny = hit.ny;
                        overlap = hit.overlap;
                    } else {
                        const oRad = (obj.radius || fallbackRad) + itemR;
                        const dx = this.x - obj.x;
                        if (dx > oRad || dx < -oRad) continue;
                        const dy = this.y - obj.y;
                        if (dy > oRad || dy < -oRad) continue;
                        const d = Math.sqrt(dx * dx + dy * dy);
                        if (d >= oRad) continue;
                        nx = (d > 0.001) ? (dx / d) : 1;
                        ny = (d > 0.001) ? (dy / d) : 0;
                        overlap = oRad - d;
                    }
                    this.x += nx * overlap;
                    this.y += ny * overlap;
                    const vn = this.vx * nx + this.vy * ny;
                    if (vn < 0) {
                        const preObsVx = this.vx;
                        const preObsVy = this.vy;
                        const obsImpactSpd = Math.sqrt(preObsVx * preObsVx + preObsVy * preObsVy);
                        const impactVn = -vn;
                        const bounce = 1.0 + restitution;
                        this.vx -= bounce * vn * nx;
                        this.vy -= bounce * vn * ny;
                        // Slight tangential friction + realistic impact spin
                        const vt = this.vx * (-ny) + this.vy * nx;
                        this.vx -= (-ny) * vt * 0.14;
                        this.vy -= nx * vt * 0.14;
                        this.angularVel += vt * spinScale;

                        // Dodgeball-parity wall/obstacle scrape FX & ping across all obstacles (walls, ships, rocks, mineral deposits)
                        const hitX = this.x - nx * itemR;
                        const hitY = this.y - ny * itemR;
                        if (this._obsPingCooldown <= 0 && obsImpactSpd > 45 && typeof sfx !== 'undefined' && sfx && typeof sfx.playDodgeballPingAt === 'function') {
                            this._obsPingCooldown = 0.08;
                            sfx.playDodgeballPingAt(hitX, hitY, 'wall', obsImpactSpd);
                        }
                        if (this._obsScrapeCooldown <= 0 && obsImpactSpd > 85) {
                            this._obsScrapeCooldown = 0.08;
                            if (this.isWeapon && typeof _spawnWeaponSurfaceFX === 'function' && (this.isSword || this.isAxe || this.isFlail)) {
                                const obsCol = obj.baseColor || obj.woodColor || obj.ironColor || obj.gemColor || obj.color || '#6b7280';
                                const isGraze = (typeof _isWeaponGrazingContact === 'function')
                                    ? _isWeaponGrazingContact(preObsVx, preObsVy, nx, ny, obsImpactSpd)
                                    : false;
                                _spawnWeaponSurfaceFX(this, hitX, hitY, nx, ny, obsImpactSpd, obsCol, isGraze);
                            } else if (typeof spawnDodgeballScrapeFX === 'function') {
                                const sprayAng = Math.atan2(this.vy + ny * obsImpactSpd * 0.65, this.vx + nx * obsImpactSpd * 0.65);
                                spawnDodgeballScrapeFX(hitX, hitY, sprayAng, obsImpactSpd, 0.95);
                            }
                        }
                        if (allowArmOnHit && !armedOnHit && !this.isArmed && typeof this.recessProngAndArm === 'function' && (impactVn >= 40 || obsImpactSpd >= 85)) {
                            armedOnHit = true;
                            this.recessProngAndArm(Math.atan2(-ny, -nx));
                            this.vx *= 0.55;
                            this.vy *= 0.55;
                        }
                    }
                }
            };
            if (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) {
                resolveOneList(obstacles, 44);
            }
            if (typeof mineralDeposits !== 'undefined' && Array.isArray(mineralDeposits)) {
                resolveOneList(mineralDeposits, 36);
            }
            return armedOnHit;
        }

        _resolveItemToItemCollisions(restitution = 0.55) {
            const list = _getItemsArray();
            if (!list || list.length <= 1) return;
            const itemR = this.radius || MINI_MINE_BASE_RADIUS;
            const selfIsMiniMine = (this.typeId === 'mini_mine');
            const selfFast = this.isFastMoving();
            const selfStat = this.isStationary();
            const selfSpd = selfIsMiniMine ? Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0)) : 0;
            for (let j = 0; j < list.length; j++) {
                const other = list[j];
                if (!other || other === this || other.isDead || other.isCarried()) continue;
                const otherStat = (typeof other.isStationary === 'function') ? other.isStationary() : false;
                const otherIsMiniMine = (other.typeId === 'mini_mine');
                if (selfIsMiniMine || otherIsMiniMine) {
                    // Yellow-speed pass-over rule: moving MiniMine passes over stationary MiniMine
                    // only at or above yellow speed; below yellow speed it collides and bounces.
                    const selfYellow = selfIsMiniMine
                        ? (!this.isCarried() && selfSpd >= MINI_MINE_YELLOW_SPEED_THRESHOLD)
                        : selfFast;
                    const otherYellow = otherIsMiniMine
                        ? (!(typeof other.isCarried === 'function' && other.isCarried()) && Math.sqrt((other.vx || 0) * (other.vx || 0) + (other.vy || 0) * (other.vy || 0)) >= MINI_MINE_YELLOW_SPEED_THRESHOLD)
                        : ((typeof other.isFastMoving === 'function') ? other.isFastMoving() : false);
                    if ((selfYellow && otherStat) || (otherYellow && selfStat)) continue;
                } else {
                    // Mirror Dodgeball speedball rule: fast-moving items pass cleanly past stationary grabbable items
                    const otherFast = (typeof other.isFastMoving === 'function') ? other.isFastMoving() : false;
                    if ((selfFast && otherStat) || (otherFast && selfStat)) continue;
                }
                const minDist = itemR + (other.radius || MINI_MINE_BASE_RADIUS);
                const dx = this.x - other.x;
                if (dx > minDist || dx < -minDist) continue;
                const dy = this.y - other.y;
                if (dy > minDist || dy < -minDist) continue;
                const d = Math.sqrt(dx * dx + dy * dy);
                if (d < minDist) {
                    const nx = (d > 0.001) ? (dx / d) : 1;
                    const ny = (d > 0.001) ? (dy / d) : 0;
                    const half = (minDist - d) * 0.5;
                    this.x += nx * half;
                    this.y += ny * half;
                    other.x -= nx * half;
                    other.y -= ny * half;
                    const relVn = (other.vx - this.vx) * nx + (other.vy - this.vy) * ny;
                    if (relVn > 0) {
                        const imp = relVn * (0.5 * (1.0 + restitution));
                        this.vx += nx * imp;
                        this.vy += ny * imp;
                        other.vx -= nx * imp;
                        other.vy -= ny * imp;
                    }
                }
            }
        }

        _resolveIdleCollisions(dt) {
            const itemR = this.radius || MINI_MINE_BASE_RADIUS;

            // 1. Entity push collisions (whales + spine body nodes gently push idle mines on the floor)
            if (typeof entities !== 'undefined' && Array.isArray(entities)) {
                for (let i = 0; i < entities.length; i++) {
                    const ent = entities[i];
                    if (!ent || ent.isDead) continue;

                    const evx = ent.vx || 0;
                    const evy = ent.vy || 0;

                    if (ent.nodes && ent.nodes.length > 0) {
                        for (let n = 0; n < ent.nodes.length; n++) {
                            const node = ent.nodes[n];
                            if (!node) continue;
                            const nodeR = node.radius || ((ent.baseWidth || 26) * 0.48);
                            const minDist = itemR + nodeR;
                            const dx = this.x - node.x;
                            if (dx > minDist || dx < -minDist) continue;
                            const dy = this.y - node.y;
                            if (dy > minDist || dy < -minDist) continue;
                            const d = Math.sqrt(dx * dx + dy * dy);
                            if (d < minDist) {
                                const nx = (d > 0.001) ? (dx / d) : Math.cos(ent.angle || 0);
                                const ny = (d > 0.001) ? (dy / d) : Math.sin(ent.angle || 0);
                                const overlap = minDist - d;
                                this.x += nx * overlap;
                                this.y += ny * overlap;

                                const rvx = evx - this.vx;
                                const rvy = evy - this.vy;
                                const vn = rvx * nx + rvy * ny;
                                if (vn > 0) {
                                    this.vx += nx * vn * 0.92;
                                    this.vy += ny * vn * 0.92;
                                } else {
                                    const nudge = Math.min(220, overlap * 5.5);
                                    this.vx += nx * nudge;
                                    this.vy += ny * nudge;
                                }
                                const vt = rvx * (-ny) + rvy * nx;
                                this.angularVel += vt * 0.003 * (dt || 0.016) * 60;
                                const spd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                                if (spd > 560) {
                                    const inv = 560 / spd;
                                    this.vx *= inv;
                                    this.vy *= inv;
                                }
                            }
                        }
                    } else {
                        const entR = (ent.radius || (ent.baseWidth || 26) * 0.52);
                        const minDist = itemR + entR;
                        const dx = this.x - ent.x;
                        if (dx > minDist || dx < -minDist) continue;
                        const dy = this.y - ent.y;
                        if (dy > minDist || dy < -minDist) continue;
                        const d = Math.sqrt(dx * dx + dy * dy);
                        if (d < minDist) {
                            const nx = (d > 0.001) ? (dx / d) : Math.cos(ent.angle || 0);
                            const ny = (d > 0.001) ? (dy / d) : Math.sin(ent.angle || 0);
                            const overlap = minDist - d;
                            this.x += nx * overlap;
                            this.y += ny * overlap;
                            const vn = (evx - this.vx) * nx + (evy - this.vy) * ny;
                            if (vn > 0) {
                                this.vx += nx * vn * 0.92;
                                this.vy += ny * vn * 0.92;
                            }
                        }
                    }
                }
            }

            // 2. Item-to-item separation so pushed mines spread out naturally
            this._resolveItemToItemCollisions(0.10);

            // 3. Tusk deflection & dodgeball-parity scrape FX
            this._checkTuskCollisions(false, false);

            // 4. Static obstacle (including walls/ships) + mineral deposit push-out
            this._resolveStaticObjectCollisions(0.35, 0.0025);
        }

        _emitGroundLandingSilt(curSpd) {
            const baseAmt = (typeof siltAmount !== 'undefined' && siltAmount > 0) ? siltAmount : 6;
            const speedBoost = Math.min(0.45, (curSpd || 0) / 800);
            const speedMulti = 0.55 + speedBoost;
            const vxPush = (this.vx || 0) * 0.2;
            const vyPush = (this.vy || 0) * 0.2;
            if (this.isFlail && this.chain && this.chain.headBody && this.chain.headBody.position) {
                const hp = this.chain.headBody.position;
                spawnSiltBurst(this.x, this.y, Math.max(2, Math.floor(baseAmt * 0.35)), null, Math.PI * 2, speedMulti * 0.85, false, vxPush, vyPush);
                spawnSiltBurst(hp.x, hp.y, Math.max(3, Math.floor(baseAmt * 0.55)), null, Math.PI * 2, speedMulti * 1.05, false, vxPush, vyPush);
            } else if ((this.isWeapon || this.isTrident) && Number.isFinite(this.tipX) && Number.isFinite(this.tipY)) {
                const mainCount = Math.max(3, Math.floor(baseAmt * 0.45));
                const tipCount = Math.max(2, Math.floor(baseAmt * 0.30));
                spawnSiltBurst(this.x, this.y, mainCount, null, Math.PI * 2, speedMulti, false, vxPush, vyPush);
                spawnSiltBurst(this.tipX, this.tipY, tipCount, null, Math.PI * 2, speedMulti * 0.9, false, vxPush, vyPush);
            } else if (this.isShield) {
                spawnSiltBurst(this.x, this.y, Math.max(4, Math.floor(baseAmt * 0.60)), null, Math.PI * 2, speedMulti, false, vxPush, vyPush);
            } else {
                spawnSiltBurst(this.x, this.y, Math.max(3, Math.floor(baseAmt * 0.50)), null, Math.PI * 2, speedMulti, false, vxPush, vyPush);
            }
        }

        _updateSiltFX(dt) {
            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            const curFd = (typeof this.floorDepth === 'number' && Number.isFinite(this.floorDepth))
                ? this.floorDepth
                : ((typeof this.getFloorDepth === 'function') ? this.getFloorDepth() : groundDepth);
            if (this.isCarried()) {
                this.siltTimer = 0.0;
                if (curFd <= groundDepth - ITEM_GROUND_SILT_ARM_MARGIN) {
                    this._needsGroundSilt = true;
                    this.wasHighElev = true;
                }
                return;
            }
            const elev = (typeof this.getElevation === 'function') ? this.getElevation() : (this.elevation || 0);
            const curSpd = Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0));
            const siltOn = (typeof siltDisturbanceEnabled !== 'undefined' && siltDisturbanceEnabled);

            if (elev < 0.26 && curSpd > 28) {
                this.siltTimer = (this.siltTimer || 0) + dt;
                const interval = Math.max(0.05, 0.14 - (curSpd / 1200) * 0.08);
                if (this.siltTimer >= interval) {
                    this.siltTimer = 0;
                    if (siltOn && typeof spawnSiltBurst === 'function') {
                        const rollAng = Math.atan2(this.vy, this.vx);
                        const count = Math.min(3, Math.max(1, Math.round(curSpd / 100)));
                        spawnSiltBurst(this.x, this.y, count, rollAng + Math.PI, Math.PI * 0.7, 0.35, false, this.vx * 0.2, this.vy * 0.2);
                    }
                }
            } else {
                this.siltTimer = 0;
            }

            if (curFd <= groundDepth - ITEM_GROUND_SILT_ARM_MARGIN) {
                this._needsGroundSilt = true;
                this.wasHighElev = true;
            } else if (this._needsGroundSilt && this.state !== 'projectile' && curFd >= groundDepth - ITEM_GROUND_SILT_HIT_MARGIN) {
                this._needsGroundSilt = false;
                this.wasHighElev = false;
                if (siltOn && typeof spawnSiltBurst === 'function') {
                    this._emitGroundLandingSilt(curSpd);
                }
            }
        }

        _checkTuskCollisions(allowArmOnHit = false, allowSelfGrace = false) {
            if (typeof entities === 'undefined' || !Array.isArray(entities)) return false;
            const itemR = this.radius || MINI_MINE_BASE_RADIUS;
            let hitAny = false;

            for (let i = 0; i < entities.length; i++) {
                const ent = entities[i];
                if (!ent || ent.isDead || ent === this.carrier) continue;
                if (ent.invulnTimer > 0 || ent.hitGraceTimer > 0 || ent.protectionTimer > 0
                    || (ent.isPlayer && ((typeof cheatInvincible !== 'undefined' && cheatInvincible) || (typeof isSettingsOpen === 'function' && isSettingsOpen()) || (typeof isPlacementMode !== 'undefined' && isPlacementMode)))) continue;
                if (allowSelfGrace && ent === this.thrower && this.selfGraceTimer > 0) continue;
                if (typeof ent.getTuskLine !== 'function') continue;

                const tusk = ent.getTuskLine();
                if (!tusk || tusk.isDummy) continue;
                const rX = (tusk.rootX !== undefined) ? tusk.rootX : tusk.tipX;
                const rY = (tusk.rootY !== undefined) ? tusk.rootY : tusk.tipY;

                const halfW = Math.max(3.0, (tusk.baseWidth || ent.baseWidth || 26) * 0.16);
                const hitR = itemR + halfW;
                const minX = (rX < tusk.tipX ? rX : tusk.tipX) - hitR;
                const maxX = (rX > tusk.tipX ? rX : tusk.tipX) + hitR;
                if (this.x < minX || this.x > maxX) continue;
                const minY = (rY < tusk.tipY ? rY : tusk.tipY) - hitR;
                const maxY = (rY > tusk.tipY ? rY : tusk.tipY) + hitR;
                if (this.y < minY || this.y > maxY) continue;

                const dSeg = (typeof distToSegment === 'function')
                    ? distToSegment(this.x, this.y, rX, rY, tusk.tipX, tusk.tipY)
                    : Math.sqrt((this.x - tusk.tipX) * (this.x - tusk.tipX) + (this.y - tusk.tipY) * (this.y - tusk.tipY));
                const tipReach = Math.max(halfW + 1.5, 7.0);
                const dTip = Math.sqrt((this.x - tusk.tipX) * (this.x - tusk.tipX) + (this.y - tusk.tipY) * (this.y - tusk.tipY));
                if (dSeg >= hitR && dTip >= itemR + tipReach) continue;

                // Closest point on tusk segment for accurate contact normal & scrape origin
                const sdx = tusk.tipX - rX;
                const sdy = tusk.tipY - rY;
                const lenSq = sdx * sdx + sdy * sdy;
                let tSeg = 1.0;
                if (lenSq > 0.0001) {
                    tSeg = ((this.x - rX) * sdx + (this.y - rY) * sdy) / lenSq;
                    if (tSeg < 0) tSeg = 0;
                    else if (tSeg > 1) tSeg = 1;
                }
                const cpx = rX + sdx * tSeg;
                const cpy = rY + sdy * tSeg;
                const ox = this.x - cpx;
                const oy = this.y - cpy;
                const od = Math.sqrt(ox * ox + oy * oy);
                const nx = (od > 0.001) ? (ox / od) : Math.cos(ent.angle || 0);
                const ny = (od > 0.001) ? (oy / od) : Math.sin(ent.angle || 0);

                // Push strictly outside tusk hit radius
                const sepDist = (dTip < itemR + tipReach && dSeg >= hitR) ? (itemR + tipReach) : hitR;
                if (od < sepDist) {
                    const overlap = sepDist - od;
                    this.x += nx * overlap;
                    this.y += ny * overlap;
                }

                const preVx = this.vx || 0;
                const preVy = this.vy || 0;
                const incSpd = Math.sqrt(preVx * preVx + preVy * preVy);
                const evx = ent.vx || 0;
                const evy = ent.vy || 0;
                const entSpd = Math.sqrt(evx * evx + evy * evy);
                const rvx = preVx - evx;
                const rvy = preVy - evy;
                const relSpd = Math.sqrt(rvx * rvx + rvy * rvy);
                const relVn = rvx * nx + rvy * ny;

                if (relVn < 0) {
                    const bounce = 1.0 + 0.68;
                    this.vx = preVx - bounce * relVn * nx;
                    this.vy = preVy - bounce * relVn * ny;
                    const vt = rvx * (-ny) + rvy * nx;
                    this.angularVel += vt * 0.009;
                } else {
                    const whack = Math.max(120, entSpd * 0.85);
                    this.vx = preVx + nx * whack;
                    this.vy = preVy + ny * whack;
                }
                // Extra lunge impulse when tusk owner is dashing/retracting/boosting
                if (ent.isDashing || ent.isRetracting || ent.isBoosting) {
                    const dashBoost = Math.max(220, entSpd * 0.65);
                    this.vx += nx * dashBoost;
                    this.vy += ny * dashBoost;
                }

                const bumpAng = allowArmOnHit
                    ? Math.atan2(this.vy, this.vx)
                    : Math.atan2(this.y - cpy, this.x - cpx);
                const scrapeSpread = allowArmOnHit ? 1.0 : 0.95;
                const fxSpeed = Math.max(incSpd, entSpd, 140);
                if (this._tuskPingCooldown <= 0 && relSpd > 40 && typeof sfx !== 'undefined' && sfx && typeof sfx.playDodgeballPingAt === 'function') {
                    this._tuskPingCooldown = 0.08;
                    sfx.playDodgeballPingAt(cpx, cpy, 'whale', Math.max(relSpd, entSpd), { isTusk: true });
                }
                if (typeof trySpawnTuskBallScrapeFX === 'function') {
                    trySpawnTuskBallScrapeFX(this, ent, cpx, cpy, bumpAng, fxSpeed, scrapeSpread, Math.max(incSpd, relSpd));
                }

                hitAny = true;
                if (allowArmOnHit && typeof this.recessProngAndArm === 'function') {
                    this.recessProngAndArm(Math.atan2(-ny, -nx));
                    this.vx *= 0.72;
                    this.vy *= 0.72;
                    return true;
                }
            }
            return hitAny;
        }

        _clampToArenaBounds(restitution = 0.55) {
            const arenaW = (typeof ARENA_WIDTH !== 'undefined') ? ARENA_WIDTH : 2090;
            const arenaH = (typeof ARENA_HEIGHT !== 'undefined') ? ARENA_HEIGHT : 1188;
            const itemR = this.radius || MINI_MINE_BASE_RADIUS;
            const pad = itemR + 6;
            const preBorderSpd = Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0));
            let hitBorder = false;
            let wallNormX = 0;
            let wallNormY = 0;
            let wallHitX = this.x;
            let wallHitY = this.y;

            if (typeof isCircularArenaMode === 'function' && isCircularArenaMode() && typeof clampPointToCircularArena === 'function') {
                if (clampPointToCircularArena(this.x, this.y, this.vx || 0, this.vy || 0, pad, restitution, arenaW, arenaH)) {
                    const cHit = _circularArenaHitScratch;
                    this.x = cHit.x;
                    this.y = cHit.y;
                    this.vx = cHit.vx;
                    this.vy = cHit.vy;
                    wallNormX = cHit.nx;
                    wallNormY = cHit.ny;
                    wallHitX = cHit.hitX;
                    wallHitY = cHit.hitY;
                    hitBorder = true;
                }
            } else {
                if (this.x < pad) {
                    this.x = pad;
                    if (this.vx < 0) {
                        this.vx = -this.vx * restitution;
                        wallNormX = 1;
                        wallHitX = pad - itemR;
                        hitBorder = true;
                    }
                } else if (this.x > arenaW - pad) {
                    this.x = arenaW - pad;
                    if (this.vx > 0) {
                        this.vx = -this.vx * restitution;
                        wallNormX = -1;
                        wallHitX = arenaW - pad + itemR;
                        hitBorder = true;
                    }
                }
                if (this.y < pad) {
                    this.y = pad;
                    if (this.vy < 0) {
                        this.vy = -this.vy * restitution;
                        wallNormY = 1;
                        wallHitY = pad - itemR;
                        hitBorder = true;
                    }
                } else if (this.y > arenaH - pad) {
                    this.y = arenaH - pad;
                    if (this.vy > 0) {
                        this.vy = -this.vy * restitution;
                        wallNormY = -1;
                        wallHitY = arenaH - pad + itemR;
                        hitBorder = true;
                    }
                }
            }

            if (hitBorder) {
                if (this._obsPingCooldown <= 0 && preBorderSpd > 45 && typeof sfx !== 'undefined' && sfx && typeof sfx.playDodgeballPingAt === 'function') {
                    this._obsPingCooldown = 0.08;
                    sfx.playDodgeballPingAt(wallHitX, wallHitY, 'wall', preBorderSpd);
                }
                if (this._obsScrapeCooldown <= 0 && preBorderSpd > 85 && typeof spawnDodgeballScrapeFX === 'function') {
                    this._obsScrapeCooldown = 0.08;
                    const sprayAng = Math.atan2(this.vy + wallNormY * preBorderSpd * 0.65, this.vx + wallNormX * preBorderSpd * 0.65);
                    spawnDodgeballScrapeFX(wallHitX, wallHitY, sprayAng, preBorderSpd, 0.95);
                }
            }
        }

        _stepGrabSettle(dt, targetX, targetY) {
            this.grabSettleProgress = Math.min(1.0, this.grabSettleProgress + dt / 0.16);
            const ease = this.grabSettleProgress * this.grabSettleProgress * (3.0 - 2.0 * this.grabSettleProgress);
            const blend = Math.min(1.0, ease * 0.55 + 0.45);
            this.x = this.x + (targetX - this.x) * blend;
            this.y = this.y + (targetY - this.y) * blend;
            return this.grabSettleProgress;
        }

        _blendGrabSettleAngle(targetAng) {
            if (this.grabSettleProgress >= 1.0 || !Number.isFinite(this._grabStartAngle)) {
                return targetAng;
            }
            const ease = this.grabSettleProgress * this.grabSettleProgress * (3.0 - 2.0 * this.grabSettleProgress);
            let diff = targetAng - this._grabStartAngle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            return this._grabStartAngle + diff * ease;
        }

        _updateHeldAttachment(dt) {
            const c = this.carrier;
            if (!c || c.isDead || (typeof c.isFlipperSevered === 'function' && c.isFlipperSevered(this.attachedFlipper || 'right'))) {
                this.drop();
                return;
            }
            this.syncScaleToWielder(c);
            const flipPos = getWhaleFlipperWorldPos(c, this.attachedFlipper || 'right', _flipperPosScratch);
            this._stepGrabSettle(dt, flipPos.x, flipPos.y);
            this.vx = c.vx || 0;
            this.vy = c.vy || 0;
            this.angle = flipPos.angle;
            const bodyOmega = Number.isFinite(c.bodyAngVel)
                ? c.bodyAngVel
                : (Number.isFinite(c.angularVelocity) ? c.angularVelocity : 0);
            const rx = this.x - (c.x || 0);
            const ry = this.y - (c.y || 0);
            this._recordHeldMomentum((c.vx || 0) - bodyOmega * ry, (c.vy || 0) + bodyOmega * rx, bodyOmega);
            this.targetFloorDepth = 0;
            this._stepFloorDepth(dt, ITEM_DEPTH_RISE_RATE);
        }

        update(dt) {
            if (this.isDead) return;
            const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
            if (this.selfGraceTimer > 0) this.selfGraceTimer = Math.max(0, this.selfGraceTimer - safeDt);
            if (this.tuskScrapeCooldown > 0) this.tuskScrapeCooldown = Math.max(0, this.tuskScrapeCooldown - safeDt);
            if (this._tuskPingCooldown > 0) this._tuskPingCooldown = Math.max(0, this._tuskPingCooldown - safeDt);
            if (this._obsScrapeCooldown > 0) this._obsScrapeCooldown = Math.max(0, this._obsScrapeCooldown - safeDt);
            if (this._obsPingCooldown > 0) this._obsPingCooldown = Math.max(0, this._obsPingCooldown - safeDt);

            if (this.state === 'idle_world') {
                this.updateIdleWake(safeDt);
                const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
                this.targetFloorDepth = groundDepth;
                if (this._fallActive) {
                    this._stepFall(safeDt);
                } else {
                    this._stepFloorDepth(safeDt, ITEM_DEPTH_SINK_RATE);
                }
            } else if (this.state === 'held' || this.state === 'charging') {
                this._updateHeldAttachment(safeDt);
            } else if (this.state === 'projectile') {
                this.updateProjectile(safeDt);
            }
            this._updateSiltFX(safeDt);
            this.updateInk(safeDt);
            this.updateTrail(safeDt);

            const targetOut = (this.state === 'idle_world' && (this.isApproached || this.isGrabCandidate)) ? 1.0 : 0.0;
            this.outlineAlpha += (targetOut - this.outlineAlpha) * Math.min(1.0, safeDt * 14.0);
            const targetPrompt = (this.state === 'idle_world' && this.isGrabCandidate) ? 1.0 : 0.0;
            this.promptAlpha += (targetPrompt - this.promptAlpha) * Math.min(1.0, safeDt * 16.0);
        }

        updateProjectile(dt) {
            const drag = Math.exp(-1.18 * dt);
            this.vx *= drag;
            this.vy *= drag;
            this.x += this.vx * dt;
            this.y += this.vy * dt;
            this.angle += this.angularVel * dt;
            this.angularVel *= Math.exp(-1.6 * dt);
            this._clampToArenaBounds(0.60);

            const spd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
            this.syncFloorDepth();

            if (spd <= ITEM_STOP_SPEED) {
                const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
                this.beginFall();
                this.vx = 0;
                this.vy = 0;
                this.state = 'idle_world';
                this.targetFloorDepth = groundDepth;
                this.syncFloorDepth();
                this.thrower = null;
            }
        }
    }

    /**
     * Mini Mine (`mini_mine`): throwable compact mine matching the concept art in the game's
     * machined steel vector art style. Zero-WASM Verlet short chain, 6 spring-physics prongs
     * (4 perimeter horns + 2 foreshortened face horns), 0.56s armed fuse (20% faster), 0.7x blast power,
     * pooled shrapnelFx, and dud re-grab rule.
     */

    // Share internals across @grabbable submodules
    _g.GrabbableItem = GrabbableItem;

    // Public global exports
    root.GrabbableItem = GrabbableItem;

    return {
        GrabbableItem
    };
}));
