/**
 * js/grabbable/item_weapons.js
 * WeaponItem base class, SwordWeapon, AxeWeapon, ThrownWeaponItem, TridentWeapon.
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
        getEquipmentCombatMassFavor,
        ITEM_STOP_SPEED,
        ITEM_DEPTH_RISE_RATE,
        getWhaleFlipperWorldPos,
        GrabbableItem,
        DEFAULT_WHALE_BODY_LENGTH,
        getWhaleBodyLength,
        WEAPON_ARCHETYPES
    } = _g;

    const _weaponLineScratch = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 1, dirY: 0, length: 0, radius: 6 };
    const _SLASH_TRAIL_SLOTS = 20;

    const _flailAnchorScratch = { x: 0, y: 0, sockX: 0, sockY: 0, angle: 0 };


    const _wristSlackOutScratch = {
        overflowRatio: 0,
        slackSaturated: false,
        pressure: 0,
        appliedDelta: 0,
        overflowDelta: 0,
        tauSign: 0
    };


    function getWeaponSegmentLine(item, outObj) {
        const out = outObj || _weaponLineScratch;
        if (!item) {
            out.rootX = 0; out.rootY = 0; out.tipX = 0; out.tipY = 0;
            out.dirX = 1; out.dirY = 0; out.length = 0; out.radius = 6;
            return out;
        }
        if (item.isFlail && item.chain && item.chain.anchorBody && item.chain.headBody) {
            const a = item.chain.anchorBody.position;
            const h = item.chain.headBody.position;
            const dx = h.x - a.x;
            const dy = h.y - a.y;
            const len = Math.sqrt(dx * dx + dy * dy);
            out.rootX = a.x;
            out.rootY = a.y;
            out.tipX = h.x;
            out.tipY = h.y;
            out.dirX = len > 0.001 ? dx / len : Math.cos(item.angle || 0);
            out.dirY = len > 0.001 ? dy / len : Math.sin(item.angle || 0);
            out.length = len;
            out.radius = item.chain.headBody.circleRadius || item.radius || 13.5;
            return out;
        }
        const len = Math.max(12, item.worldLength || item.baseWorldLength || 72);
        const ang = item.angle || 0;
        const ux = Math.cos(ang);
        const uy = Math.sin(ang);
        const rx = item.rootX !== undefined ? item.rootX : item.x;
        const ry = item.rootY !== undefined ? item.rootY : item.y;
        out.rootX = rx;
        out.rootY = ry;
        out.tipX = rx + ux * len;
        out.tipY = ry + uy * len;
        out.dirX = ux;
        out.dirY = uy;
        out.length = len;
        out.radius = item.radius || 8;
        return out;
    }

    /**
     * Base WeaponItem extending GrabbableItem with level-scaled proportions,
     * durability, stamina costs, and combat archetype modifiers.
     */

    class WeaponItem extends GrabbableItem {
        constructor(x = 0, y = 0, archetypeId = 'sword') {
            const arch = WEAPON_ARCHETYPES[archetypeId] || WEAPON_ARCHETYPES.sword;
            super(x, y, {
                typeId: arch.id,
                category: arch.category,
                baseRadius: arch.baseRadius,
                isWeapon: true,
                isTrident: arch.id === 'trident',
                scalesWithLevel: true,
                mass: arch.mass
            });
            this.archetype = arch;
            this.weaponType = arch.id;
            this.label = arch.label;
            this.physicsMode = arch.physicsMode;
            this.lengthRatio = arch.lengthRatio;
            this.baseWorldLength = DEFAULT_WHALE_BODY_LENGTH * this.lengthRatio;
            this.worldLength = this.baseWorldLength;
            this.rootX = x - this.worldLength * 0.5;
            this.rootY = y;
            this.tipX = x + this.worldLength * 0.5;
            this.tipY = y;

            this.maxDurability = arch.maxDurability;
            this.durability = arch.maxDurability;
            this.isBroken = false;

            this.staminaCostPerSec = arch.staminaCostPerSec;
            this.strikeStaminaCost = arch.strikeStaminaCost;
            this.clashStaminaCost = arch.clashStaminaCost;
            this.throwStaminaCost = arch.throwStaminaCost;

            this.turnMultiplier = arch.turnMultiplier;
            this.mobilityMultiplier = arch.mobilityMultiplier;
            this.rotationalForceMult = arch.rotationalForceMult;
            this.knockbackMult = arch.knockbackMult;
            this.concussiveMult = arch.concussiveMult;
            this.clashForceMult = arch.clashForceMult;

            this.baseDamage = arch.baseDamage;
            this.slashBaseDamage = arch.slashBaseDamage;
            this.slashMaxDamage = arch.slashMaxDamage;
            this.stabBaseDamage = arch.stabBaseDamage;
            this.stabDmgMin = (typeof arch.stabDmgMin === 'number') ? arch.stabDmgMin : arch.stabBaseDamage;
            this.stabDmgMax = (typeof arch.stabDmgMax === 'number') ? arch.stabDmgMax : arch.stabBaseDamage;
            this.clashDmgMin = (typeof arch.clashDmgMin === 'number') ? arch.clashDmgMin : 20;
            this.clashDmgMax = (typeof arch.clashDmgMax === 'number') ? arch.clashDmgMax : 50;
            this.slashDmgMin = (typeof arch.slashDmgMin === 'number') ? arch.slashDmgMin : arch.slashBaseDamage;
            this.slashDmgMax = (typeof arch.slashDmgMax === 'number') ? arch.slashDmgMax : arch.slashMaxDamage;
            this.hitDmgMin = (typeof arch.hitDmgMin === 'number') ? arch.hitDmgMin : arch.baseDamage;
            this.hitDmgMax = (typeof arch.hitDmgMax === 'number') ? arch.hitDmgMax : arch.baseDamage;
            this.slashNeighborMult = (typeof arch.slashNeighborMult === 'number') ? arch.slashNeighborMult : 0.5;
            this.maxDirectSegments = (typeof arch.maxDirectSegments === 'number') ? arch.maxDirectSegments : 2;
            this.splashFirstMult = (typeof arch.splashFirstMult === 'number') ? arch.splashFirstMult : 0.25;
            this.splashSecondMult = (typeof arch.splashSecondMult === 'number') ? arch.splashSecondMult : 0.125;
            this.maxAffectedSegments = (typeof arch.maxAffectedSegments === 'number') ? arch.maxAffectedSegments : 3;
            this.secondaryMult = (typeof arch.secondaryMult === 'number') ? arch.secondaryMult : (1 / 3);
            this.sliceClipMin = (typeof arch.sliceClipMin === 'number') ? arch.sliceClipMin : (1 / 6);
            this.sliceClipMax = (typeof arch.sliceClipMax === 'number') ? arch.sliceClipMax : (1 / 2);
            this.stabSpeedMin = (typeof arch.stabSpeedMin === 'number') ? arch.stabSpeedMin : (arch.impaleSpeedThreshold || 190);
            this.stabSpeedMax = (typeof arch.stabSpeedMax === 'number') ? arch.stabSpeedMax : 680;
            this.clashSpeedMin = (typeof arch.clashSpeedMin === 'number') ? arch.clashSpeedMin : (arch.minStrikeSpeed || 70);
            this.clashSpeedMax = (typeof arch.clashSpeedMax === 'number') ? arch.clashSpeedMax : 520;
            this.slashSpeedMin = (typeof arch.slashSpeedMin === 'number') ? arch.slashSpeedMin : (arch.minStrikeSpeed || 110);
            this.slashSpeedMax = (typeof arch.slashSpeedMax === 'number') ? arch.slashSpeedMax : 680;
            this.hitSpeedMin = (typeof arch.hitSpeedMin === 'number') ? arch.hitSpeedMin : (arch.minStrikeSpeed || 95);
            this.hitSpeedMax = (typeof arch.hitSpeedMax === 'number') ? arch.hitSpeedMax : 680;
            this.sliceMinSpeed = (typeof arch.sliceMinSpeed === 'number') ? arch.sliceMinSpeed : 110;
            this.sliceMinStrength = (typeof arch.sliceMinStrength === 'number') ? arch.sliceMinStrength : 0.0;
            this.sliceDurationMin = (typeof arch.sliceDurationMin === 'number') ? arch.sliceDurationMin : 0.08;
            this.sliceDurationMax = (typeof arch.sliceDurationMax === 'number') ? arch.sliceDurationMax : 0.18;
            this.impaleSpeedThreshold = arch.impaleSpeedThreshold;
            this.minStrikeSpeed = arch.minStrikeSpeed;

            this.armorDamageMult = arch.armorDamageMult;
            this.shieldDamageMult = arch.shieldDamageMult;
            this.weaponDamageMult = (typeof arch.weaponDamageMult === 'number') ? arch.weaponDamageMult : 1.0;
            this.weaponBreakMult = arch.weaponBreakMult;
            this.armorBreakMult = arch.armorBreakMult;
            this.shieldBreakMult = arch.shieldBreakMult;
            this.armorSlashMaxDmg = (typeof arch.armorSlashMaxDmg === 'number') ? arch.armorSlashMaxDmg : undefined;
            this.armorStabMaxDmg = (typeof arch.armorStabMaxDmg === 'number') ? arch.armorStabMaxDmg : undefined;
            this.armorClashMaxDmg = (typeof arch.armorClashMaxDmg === 'number') ? arch.armorClashMaxDmg : undefined;
            this.armorStrikeMaxDmg = (typeof arch.armorStrikeMaxDmg === 'number') ? arch.armorStrikeMaxDmg : undefined;
            this.stabDamageMult = arch.stabDamageMult;

            this.canImpale = arch.canImpale;
            this.impaleKillsUnarmored = arch.impaleKillsUnarmored;
            this.canSlash = arch.canSlash;
            this.canSliceExposed = arch.canSliceExposed;
            this.canBashHeadOn = arch.canBashHeadOn;
            this.canBypassShieldOnFlank = arch.canBypassShieldOnFlank;
            this.shieldBypassArcDot = arch.shieldBypassArcDot || 0.42;
            this.aoeRadius = arch.aoeRadius || 0;
            this.multiSegmentHits = Boolean(arch.multiSegmentHits);
            this.flipperSpringK = arch.flipperSpringK || 900;
            this.flipperDampingK = arch.flipperDampingK || 46;
            this.gripRatio = (typeof arch.gripRatio === 'number') ? arch.gripRatio : 0.18;
            this.comRatio = (typeof arch.comRatio === 'number') ? arch.comRatio : 0.45;
            this.holdOutwardAngle = (typeof arch.holdOutwardAngle === 'number') ? arch.holdOutwardAngle : 0.52;
            this.swingInertia = arch.swingInertia || 0.75;
            this.inertia = (typeof arch.inertia === 'number') ? arch.inertia : Math.max(0.4, this.swingInertia);
            this.swingTorque = (typeof arch.swingTorque === 'number') ? arch.swingTorque : 26.0;
            this.startAccelBoost = (typeof arch.startAccelBoost === 'number') ? arch.startAccelBoost : 0.0;
            this.maxAngularVel = (typeof arch.maxAngularVel === 'number') ? arch.maxAngularVel : (arch.maxSwingAngVel || 12.5);
            this.angularDamping = (typeof arch.angularDamping === 'number') ? arch.angularDamping : 4.0;
            this.clashRestitution = (typeof arch.clashRestitution === 'number') ? arch.clashRestitution : 0.18;
            this.followThroughCarry = (typeof arch.followThroughCarry === 'number') ? arch.followThroughCarry : 0.35;
            this.armTorqueK = arch.armTorqueK || 80;
            this.armLinDamp = arch.armLinDamp || 9.0;
            this.armWaterDrag = arch.armWaterDrag || 2.0;
            this.maxArmAngVel = arch.maxArmAngVel || 12.0;
            this.whaleRecoilScale = arch.whaleRecoilScale || 0.25;
            this.wristSpringK = arch.wristSpringK || 92;
            this.wristDampK = arch.wristDampK || 9.5;
            this.wristWaterDrag = arch.wristWaterDrag || 1.8;
            // Two-stage compliant wrist slack state (weapon-in-flipper pivot)
            this.wristSlackAngle = 0;
            this.wristSlackVel = 0;
            this.wristPressure = 0;
            this.wristMaxSlackRad = (typeof arch.wristMaxSlackRad === 'number')
                ? arch.wristMaxSlackRad
                : ((arch.category === 'trident') ? 1.22 : (arch.id === 'mace' ? 0.95 : 1.05));
            this.wristGripStiffness = (typeof arch.wristGripStiffness === 'number')
                ? arch.wristGripStiffness
                : (arch.id === 'axe' ? 196 : (arch.id === 'mace' ? 169 : (arch.id === 'trident' ? 361 : 484)));
            this.wristGripDamping = (typeof arch.wristGripDamping === 'number')
                ? arch.wristGripDamping
                : (2.0 * Math.sqrt(this.wristGripStiffness));
            this.wristPressureDecay = (typeof arch.wristPressureDecay === 'number')
                ? arch.wristPressureDecay
                : 14.0;
            this._baseGripWorldAngle = this.angle;
            this._prevBaseSwingAngle = this.angle;
            this._wristSlackHoldTimer = 0;
            this._wristLastTauSign = 0;
            this.clashRecoilTimer = 0;
            this.clashRecoilDuration = 0.11;
            this._wristSlackFromClash = false;
            this._lastKnockbackWasDynamic = false;
            this.maxSwingAngVel = arch.maxSwingAngVel || 14.0;
            this.gripAccelScale = (typeof arch.gripAccelScale === 'number') ? arch.gripAccelScale : 0.004;
            this.headDragScale = (typeof arch.headDragScale === 'number') ? arch.headDragScale : 0.010;
            this.swingAngle = this.angle;
            this.swingAngVel = 0;
            this._prevSwingAngVel = 0;
            this.inertiaLinPullScale = (typeof arch.inertiaLinPullScale === 'number') ? arch.inertiaLinPullScale : 0;
            this.inertiaBodySpinScale = (typeof arch.inertiaBodySpinScale === 'number') ? arch.inertiaBodySpinScale : 0;
            this.bodyPullFactor = (typeof arch.bodyPullFactor === 'number') ? arch.bodyPullFactor : 0.30;
            this._lastSwingTau = 0;
            this._lastSwingDeltaL = 0;
            this._pendingBodyPullTau = 0;
            this._prevGripX = x;
            this._prevGripY = y;
            this._prevGripVx = 0;
            this._prevGripVy = 0;
            this._gripRelVx = 0;
            this._gripRelVy = 0;
            this._isCockBackAimActive = false;
            this._cockBackBlend = 0;
            this._smoothedCbTargetAng = null;
            this._cbCursorGripFade = 0;
            this._hasSwingInit = false;

            this.prevTipX = this.tipX;
            this.prevTipY = this.tipY;
            this.tipVx = 0;
            this.tipVy = 0;
            this.tipSpeed = 0;
            this._hitPairCooldowns = new WeakMap();
            this._shieldBlockLockMap = new WeakMap();
            this._shieldClipDampMap = new WeakMap();
            this._globalTimeAtHit = 0;
            // Sword slice clip-through state (mirrors tuskImpaleState pattern, zero per-frame allocations)
            this.activeSliceTarget = null;
            this.activeSliceSegments = [];
            this.sliceClipFraction = 0;
            this.sliceTimer = 0;
            this.sliceDuration = 0;
            this.sliceEntryX = 0;
            this.sliceEntryY = 0;
            this.sliceNormalX = 0;
            this.sliceNormalY = 0;
            // Pre-allocated continuous speed-scaled weapon slash trail buffers (sword/axe/mace)
            this._stSlots = _SLASH_TRAIL_SLOTS;
            this._stHead = 0;
            this._stCount = 0;
            this._stEmitAccum = 0;
            this._stActive = false;
            this._stIntensity = 0;
            this._stMaxLife = 0.22;
            const hasTrail = (this.weaponType === 'sword' || this.weaponType === 'axe' || this.weaponType === 'mace');
            this._stOutX = hasTrail ? new Float32Array(_SLASH_TRAIL_SLOTS) : null;
            this._stOutY = hasTrail ? new Float32Array(_SLASH_TRAIL_SLOTS) : null;
            this._stInX = hasTrail ? new Float32Array(_SLASH_TRAIL_SLOTS) : null;
            this._stInY = hasTrail ? new Float32Array(_SLASH_TRAIL_SLOTS) : null;
            this._stAge = hasTrail ? new Float32Array(_SLASH_TRAIL_SLOTS) : null;
            this._stInt = hasTrail ? new Float32Array(_SLASH_TRAIL_SLOTS) : null;
            // Second crescent buffer strictly for double-bladed axe
            const isDualAxe = (this.weaponType === 'axe');
            this._st2OutX = isDualAxe ? new Float32Array(_SLASH_TRAIL_SLOTS) : null;
            this._st2OutY = isDualAxe ? new Float32Array(_SLASH_TRAIL_SLOTS) : null;
            this._st2InX = isDualAxe ? new Float32Array(_SLASH_TRAIL_SLOTS) : null;
            this._st2InY = isDualAxe ? new Float32Array(_SLASH_TRAIL_SLOTS) : null;
        }

        clearSlashTrail() {
            this._stHead = 0;
            this._stCount = 0;
            this._stEmitAccum = 0;
            this._stActive = false;
            this._stIntensity = 0;
            if (this._stAge) this._stAge.fill(99);
        }

        _updateSlashTrail(dt, ox1, oy1, ix1, iy1, ox2, oy2, ix2, iy2, swingSpd, minSpd, maxSpd, allowEmit) {
            const ages = this._stAge;
            if (!ages) return;
            const safeDt = (dt > 0 && dt <= 0.08) ? dt : 0.016;
            const slots = _SLASH_TRAIL_SLOTS;

            let targetInt = 0;
            if (allowEmit && swingSpd > minSpd) {
                const raw = (swingSpd - minSpd) / Math.max(1, maxSpd - minSpd);
                const clamped = raw < 0 ? 0 : (raw > 1 ? 1 : raw);
                targetInt = Math.pow(clamped, 0.85);
            }
            const rate = targetInt >= this._stIntensity ? 18.0 : 7.5;
            const blend = Math.min(1.0, rate * safeDt);
            this._stIntensity += (targetInt - this._stIntensity) * blend;
            if (this._stIntensity < 0.01 && targetInt === 0) this._stIntensity = 0;

            // Continuous trail lifetime scales smoothly from brief whisper (0.08s) to sweeping crescent (0.27s)
            const lifeRef = Math.max(0.08, 0.08 + 0.19 * Math.max(this._stIntensity, targetInt * 0.75));
            this._stMaxLife = Math.max(this._stMaxLife * Math.exp(-3.5 * safeDt), lifeRef);

            // Prevent cross-screen streaks on teleport/respawn jumps
            if (allowEmit && this._stCount > 0) {
                const jx = ox1 - this._stOutX[this._stHead];
                const jy = oy1 - this._stOutY[this._stHead];
                if (jx * jx + jy * jy > 260 * 260) {
                    this.clearSlashTrail();
                    return;
                }
            }

            let liveCount = 0;
            for (let k = 0; k < this._stCount; k++) {
                const idx = (this._stHead - k + slots) % slots;
                const nextAge = ages[idx] + safeDt;
                ages[idx] = nextAge;
                if (nextAge < this._stMaxLife) {
                    liveCount = k + 1;
                } else {
                    break;
                }
            }
            this._stCount = liveCount;

            if (allowEmit && swingSpd > minSpd && this._stIntensity > 0.025) {
                this._stEmitAccum += safeDt;
                if (this._stCount === 0 || this._stEmitAccum >= 0.011) {
                    this._stEmitAccum = 0;
                    const nextHead = (this._stHead + 1) % slots;
                    this._stHead = nextHead;
                    this._stOutX[nextHead] = ox1;
                    this._stOutY[nextHead] = oy1;
                    this._stInX[nextHead] = ix1;
                    this._stInY[nextHead] = iy1;
                    if (this._st2OutX) {
                        this._st2OutX[nextHead] = ox2;
                        this._st2OutY[nextHead] = oy2;
                        this._st2InX[nextHead] = ix2;
                        this._st2InY[nextHead] = iy2;
                    }
                    ages[nextHead] = 0;
                    this._stInt[nextHead] = this._stIntensity;
                    if (this._stCount < slots) this._stCount++;
                }
            } else {
                this._stEmitAccum = 0;
            }
            this._stActive = this._stCount >= 2;
        }

        /**
         * Enters the slice clip-through state for struck body segments (>= 0),
         * shield contacts (-1), or weapon/tusk clash follow-through (-2).
         * Suppresses solid-wall deflection on those targets up to sliceClipFraction while active.
         */
        startSlice(victim, segIndices, segCount, clipFraction, duration, hitX, hitY, nx, ny) {
            if (!victim || victim.isDead || !segIndices || segCount <= 0) {
                return false;
            }
            const cMin = (typeof this.sliceClipMin === 'number') ? this.sliceClipMin : (1 / 6);
            const cMax = (typeof this.sliceClipMax === 'number') ? this.sliceClipMax : (1 / 2);
            const clampedClip = Math.max(cMin, Math.min(cMax, (typeof clipFraction === 'number' && Number.isFinite(clipFraction)) ? clipFraction : cMin));
            const dur = (typeof duration === 'number' && duration > 0) ? duration : 0.12;
            const totalNodes = (victim.nodes && victim.nodes.length) ? victim.nodes.length : 0;

            if (this.activeSliceTarget !== victim) {
                this.activeSliceSegments.length = 0;
            }
            this.activeSliceTarget = victim;
            for (let i = 0; i < segCount; i++) {
                const idx = segIndices[i] | 0;
                const validBody = (idx >= 0 && idx < totalNodes);
                const validSentinel = (idx === -1 || idx === -2);
                if (validBody || validSentinel) {
                    let dup = false;
                    for (let j = 0; j < this.activeSliceSegments.length; j++) {
                        if (this.activeSliceSegments[j] === idx) {
                            dup = true;
                            break;
                        }
                    }
                    if (!dup) this.activeSliceSegments.push(idx);
                }
            }
            if (this.activeSliceSegments.length === 0) {
                this.clearSlice();
                return false;
            }
            this.sliceClipFraction = Math.max(this.sliceClipFraction || 0, clampedClip);
            this.sliceTimer = Math.max(this.sliceTimer || 0, dur);
            this.sliceDuration = Math.max(this.sliceDuration || 0, dur);
            this.sliceEntryX = (typeof hitX === 'number' && Number.isFinite(hitX)) ? hitX : this.tipX;
            this.sliceEntryY = (typeof hitY === 'number' && Number.isFinite(hitY)) ? hitY : this.tipY;
            this.sliceNormalX = (typeof nx === 'number' && Number.isFinite(nx)) ? nx : 0;
            this.sliceNormalY = (typeof ny === 'number' && Number.isFinite(ny)) ? ny : 0;
            return true;
        }

        /**
         * Releases any active sword slice clip-through state without allocating.
         */
        clearSlice() {
            this.activeSliceTarget = null;
            if (this.activeSliceSegments) {
                this.activeSliceSegments.length = 0;
            }
            this.sliceClipFraction = 0;
            this.sliceTimer = 0;
            this.sliceDuration = 0;
            this.sliceEntryX = 0;
            this.sliceEntryY = 0;
            this.sliceNormalX = 0;
            this.sliceNormalY = 0;
        }

        /**
         * Checks whether this weapon is actively slicing a specific victim segment.
         */
        isSlicingSegment(victim, segIndex) {
            if (this.sliceTimer <= 0 || this.activeSliceTarget !== victim || !this.activeSliceSegments) return false;
            const segs = this.activeSliceSegments;
            for (let i = 0; i < segs.length; i++) {
                if (segs[i] === segIndex) return true;
            }
            return false;
        }

        /**
         * Advances active sword slice timer and clears cleanly on expiration, invalid target, or exit past segment bounds.
         */
        _updateSliceState(dt) {
            if (this.sliceTimer <= 0 || !this.activeSliceTarget) return;
            const target = this.activeSliceTarget;
            if (this.isDead || this.state !== 'held' || target.isDead) {
                this.clearSlice();
                return;
            }
            this.sliceTimer -= dt;
            if (this.sliceTimer <= 0) {
                this.clearSlice();
                return;
            }
            // Keep sentinel shield (-1) / clash (-2) clip-through windows active until timer expiry
            const segs = this.activeSliceSegments;
            let hasSentinel = false;
            let hasBodySeg = false;
            for (let i = 0; i < segs.length; i++) {
                if (segs[i] < 0) {
                    hasSentinel = true;
                    break;
                }
                hasBodySeg = true;
            }
            if (hasSentinel || !hasBodySeg) return;
            if (!target.nodes || target.nodes.length === 0) {
                this.clearSlice();
                return;
            }
            // Check if blade segment completely cleared all sliced segment bounds (with small exit margin)
            const nodes = target.nodes;
            const bladeR = Math.max(6, this.radius || 7.5);
            const r1x = this.rootX;
            const r1y = this.rootY;
            const dx = this.tipX - r1x;
            const dy = this.tipY - r1y;
            const segLenSq = dx * dx + dy * dy;
            let anyNear = false;
            for (let i = 0; i < segs.length; i++) {
                const idx = segs[i];
                if (idx < 0 || idx >= nodes.length) continue;
                const nd = nodes[idx];
                const padR = (nd.radius || 14) + bladeR + 10;
                let t = 0;
                if (segLenSq > 1e-6) {
                    t = ((nd.x - r1x) * dx + (nd.y - r1y) * dy) / segLenSq;
                    if (t < 0) t = 0;
                    else if (t > 1) t = 1;
                }
                const cx = r1x + dx * t;
                const cy = r1y + dy * t;
                const ex = nd.x - cx;
                const ey = nd.y - cy;
                if (ex * ex + ey * ey <= padR * padR) {
                    anyNear = true;
                    break;
                }
            }
            if (!anyNear) {
                this.clearSlice();
            }
        }

        canHitTarget(target, cooldownSec = 0.28) {
            if (!target) return false;
            const last = this._hitPairCooldowns.get(target);
            if (last !== undefined && (_g._globalItemTime - last) < cooldownSec) return false;
            return true;
        }

        recordHitTarget(target) {
            if (!target) return;
            this._hitPairCooldowns.set(target, _g._globalItemTime);
        }

        recordShieldBlockLock(blocker, durationSec = 0.10) {
            if (!blocker) return;
            this._shieldBlockLockMap.set(blocker, _g._globalItemTime + durationSec);
        }

        isShieldBlockLocked(blocker) {
            if (!blocker || !this._shieldBlockLockMap) return false;
            const until = this._shieldBlockLockMap.get(blocker);
            return until !== undefined && _g._globalItemTime < until;
        }

        recordShieldClipDamp(shield, cooldownSec = 0.18) {
            if (!shield) return false;
            const last = this._shieldClipDampMap.get(shield);
            if (last !== undefined && (_g._globalItemTime - last) < cooldownSec) return false;
            this._shieldClipDampMap.set(shield, _g._globalItemTime);
            return true;
        }

        syncScaleToWielder(whale) {
            const sc = super.syncScaleToWielder(whale);
            const bodyLen = getWhaleBodyLength(whale);
            this.baseWorldLength = DEFAULT_WHALE_BODY_LENGTH * this.lengthRatio;
            this.worldLength = bodyLen * this.lengthRatio;
            this.radius = (this.baseRadius || 8) * sc;
            return sc;
        }

        applyDurabilityDamage(amount) {
            if (this.isBroken || !(amount > 0)) return false;
            this.durability = Math.max(0, this.durability - amount);
            this._syncWearProfile();
            if (this.durability <= 0) {
                this.breakWeapon();
                return true;
            }
            return false;
        }

        breakWeapon() {
            if (this.isBroken) return;
            this.isBroken = true;
            this.durability = 0;
            this._syncWearProfile();
            this.clearSlice();
            if (typeof spawnWeaponBreakDebris === 'function') {
                spawnWeaponBreakDebris(this);
            }
            this._emitShatterSparks(14);
            if (typeof sfx !== 'undefined' && sfx && typeof sfx.playMetalRipAt === 'function') {
                sfx.playMetalRipAt(this.x, this.y);
            }
            if (this.carrier) {
                this.drop((this.carrier.vx || 0) * -0.25, (this.carrier.vy || 0) * -0.25);
            }
            if (typeof this._unregisterFromProjectileMgr === 'function') {
                this._unregisterFromProjectileMgr();
            }
            this.stuckTarget = null;
            this.stuckShield = null;
            this.stuckSegIndex = -1;
            this.stuckTimer = 0;
            this.isDead = true;
            if (typeof GameEvents !== 'undefined') {
                GameEvents.emit('weapon:broken', { weapon: this, weaponType: this.weaponType });
            }
        }

        getSegmentLine(outObj) {
            return getWeaponSegmentLine(this, outObj);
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

        _isArmActiveForCarrier(whale) {
            if (!whale || !whale.isWeaponActive || whale.isShieldRaised) return false;
            const side = this.attachedFlipper || 'right';
            if (side === 'left' && whale.isLeftWeaponActive !== undefined) return Boolean(whale.isLeftWeaponActive);
            if (side === 'right' && whale.isRightWeaponActive !== undefined) return Boolean(whale.isRightWeaponActive);
            return true;
        }

        _computeCursorAimAngle(whale, gx, gy, fallbackAngle) {
            const maxRear = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.MAX_REAR_FLIPPER_ARC_RAD))
                ? Narwhal.MAX_REAR_FLIPPER_ARC_RAD
                : 2.40;
            const faceAngle = whale ? this._computeBodyAngleAtFlipper(whale) : fallbackAngle;
            const TWO_PI = Math.PI * 2;
            let rawCursorAngle = null;
            if (whale && whale.weaponCursorWorldX !== null && whale.weaponCursorWorldX !== undefined && whale.weaponCursorWorldY !== null && whale.weaponCursorWorldY !== undefined) {
                const dx = whale.weaponCursorWorldX - gx;
                const dy = whale.weaponCursorWorldY - gy;
                if (dx * dx + dy * dy > 1.0) rawCursorAngle = Math.atan2(dy, dx);
            } else if (whale && whale.hasWeaponAimDir) {
                const ax = whale.weaponAimDirX || 0;
                const ay = whale.weaponAimDirY || 0;
                if (ax * ax + ay * ay > 0.0025) rawCursorAngle = Math.atan2(ay, ax);
            }
            if (rawCursorAngle === null) return fallbackAngle;
            let deltaCursor = rawCursorAngle - faceAngle;
            while (deltaCursor > Math.PI) deltaCursor -= TWO_PI;
            while (deltaCursor < -Math.PI) deltaCursor += TWO_PI;
            if (Math.abs(deltaCursor) > maxRear) {
                // Cursor is in the red dashed invalid wedge behind the tail:
                // nullify aim input and default straight along the face heading.
                return faceAngle;
            }
            return rawCursorAngle;
        }

        _stepWristInertia(targetWorldAng, gripVx, gripVy, gripAx, gripAy, dt) {
            const safeDt = (dt > 0.0001) ? Math.min(0.05, dt) : 0.016;
            const subSteps = Math.max(1, Math.ceil(safeDt / 0.008));
            const subDt = safeDt / subSteps;
            const rawInertia = Math.max(0.35, Number(this.inertia) || Number(this.swingInertia) || 1.1);
            const massFavor = (this.carrier) ? Math.max(0.8, getEquipmentCombatMassFavor(this.carrier)) : 1.0;
            // Higher-level wielder handles weapon inertia more authoritatively; level 1 => exact rawInertia
            const iEff = rawInertia / Math.max(0.85, 0.55 + 0.45 * massFavor);
            const pressure = Math.max(0, Math.min(1.0, Number(this.wristPressure) || 0));
            let recoilRecScale = 1.0;
            if ((this.clashRecoilTimer || 0) > 0) {
                const recDur = Math.max(0.01, Number(this.clashRecoilDuration) || 0.11);
                const recT = Math.max(0, Math.min(1.0, 1.0 - this.clashRecoilTimer / recDur));
                recoilRecScale = 0.2 + 0.8 * recT;
            }
            const gripRecoveryScale = (1.0 + (0.08 - 1.0) * pressure) * recoilRecScale;
            const tauMax = Math.max(6.0, (Number(this.swingTorque) || 26.0)) * gripRecoveryScale;
            const kP = Math.max(40.0, Number(this.wristSpringK) || (tauMax * 4.2)) * gripRecoveryScale;
            const kD = Math.max(4.0, (Number(this.wristDampK) || (2.0 * Math.sqrt(kP * iEff) * 0.46)));
            const angDamp = Math.max(0.5, Number(this.angularDamping) || 4.0);
            const maxV = Math.max(3.0, Number(this.maxAngularVel) || Number(this.maxSwingAngVel) || 12.5);
            const omegaRef = Math.max(1.5, maxV * 0.45);
            const leverArm = Math.max(0.05, (this.comRatio !== undefined ? this.comRatio : 0.45) - (this.gripRatio !== undefined ? this.gripRatio : 0.18));
            const accelScale = (this.gripAccelScale !== undefined) ? this.gripAccelScale : 0.004;
            const headDragScale = (this.headDragScale !== undefined) ? this.headDragScale : 0.010;
            const effMass = Math.max(0.6, this.effectiveMass || this.baseMass || 1.0);
            const clampedAx = Math.max(-2800, Math.min(2800, gripAx || 0));
            const clampedAy = Math.max(-2800, Math.min(2800, gripAy || 0));
            const TWO_PI = Math.PI * 2;

            let ang = Number.isFinite(this.swingAngle) ? this.swingAngle : targetWorldAng;
            let vel = Number.isFinite(this.swingAngVel) ? this.swingAngVel : 0;
            const startVel = vel;
            let tauSum = 0;

            // Three-phase torque-driven angular momentum model:
            // 1) Ease-in windup via bounded muscle torque
            // 2) Mid-swing momentum buildup via smoothstep(0, omegaRef, |vel|) when accelerating with motion
            // 3) Smooth deceleration & exponential water drag near target (natural reversal turnaround weight)
            for (let s = 0; s < subSteps; s++) {
                let err = targetWorldAng - ang;
                while (err > Math.PI) err -= TWO_PI;
                while (err < -Math.PI) err += TWO_PI;

                const perpX = -Math.sin(ang);
                const perpY = Math.cos(ang);
                const latGripVel = (gripVx || 0) * perpX + (gripVy || 0) * perpY;
                const latGripAcc = clampedAx * perpX + clampedAy * perpY;
                const accelLagTorque = -latGripAcc * leverArm * effMass * accelScale;
                const velDragTorque = -latGripVel * leverArm * headDragScale;

                let tauDrive = kP * err - kD * vel;
                if (tauDrive > tauMax) tauDrive = tauMax;
                else if (tauDrive < -tauMax) tauDrive = -tauMax;

                // Mid-swing momentum buildup + dynamic startup acceleration when swing is slow
                const startBoost = Math.max(0, Number(this.startAccelBoost) || 0);
                let momentumScale = 1.0;
                if (err * vel > 0) {
                    const sNorm = Math.min(1.0, Math.abs(vel) / omegaRef);
                    const momentumGain = sNorm * sNorm * (3.0 - 2.0 * sNorm);
                    const errFactor = Math.min(1.0, Math.abs(err) / 0.35);
                    momentumScale = (0.62 + 0.63 * momentumGain) + startBoost * (1.0 - momentumGain) * errFactor;
                } else if (Math.abs(vel) < omegaRef * 0.65 && Math.abs(err) > 0.12) {
                    // Initial breakaway windup feel from near-rest (or slow reversal)
                    const sNorm = Math.min(1.0, Math.abs(vel) / omegaRef);
                    const momentumGain = sNorm * sNorm * (3.0 - 2.0 * sNorm);
                    const errFactor = Math.min(1.0, Math.abs(err) / 0.35);
                    momentumScale = (0.62 + 0.38 * momentumGain) + startBoost * (1.0 - momentumGain) * errFactor;
                }

                const netTau = tauDrive * momentumScale + accelLagTorque + velDragTorque;
                tauSum += netTau;
                const alpha = netTau / iEff;
                vel += alpha * subDt;

                // Exponential water drag stronger near target to glide smoothly without snapping
                const absErr = Math.abs(err);
                const eNorm = absErr <= 0.05 ? 0 : (absErr >= 0.45 ? 1 : (absErr - 0.05) / 0.40);
                const nearTarget = 1.0 - (eNorm * eNorm * (3.0 - 2.0 * eNorm));
                vel *= Math.exp(-angDamp * (0.28 + 0.92 * nearTarget) * subDt);

                if (vel > maxV) vel = maxV;
                else if (vel < -maxV) vel = -maxV;
                ang += vel * subDt;
                while (ang > Math.PI) ang -= TWO_PI;
                while (ang < -Math.PI) ang += TWO_PI;
            }
            const tauSwing = tauSum / subSteps;
            const deltaL = iEff * (vel - startVel);
            const pullFactor = Math.max(0, Number(this.bodyPullFactor) || 0);
            const I_REF_BODY = 1827.0;
            const pullTauMax = 65.0 * I_REF_BODY;
            // Follow-through pull: active swing torque + angular momentum carry (I_w * omega_w)
            let tauPull = pullFactor * (iEff * tauSwing * 220.0 + iEff * vel * 5000.0);
            if (tauPull > pullTauMax) tauPull = pullTauMax;
            else if (tauPull < -pullTauMax) tauPull = -pullTauMax;
            this._lastSwingTau = tauSwing;
            this._lastSwingDeltaL = deltaL;
            this._pendingBodyPullTau = tauPull;
            this.swingAngle = ang;
            this.swingAngVel = vel;
            return ang;
        }

        /**
         * Applies a clash rotational velocity impulse through damped angular integration (wristSlackVel)
         * instead of overwriting wristSlackAngle in a single frame. Preserves player swing direction
         * while briefly softening recovery torque via clashRecoilTimer (~0.08-0.14s).
         */
        applyAngularImpulse(dOmega, options) {
            if (!Number.isFinite(dOmega) || Math.abs(dOmega) < 1e-5) return 0;
            const rawI = Math.max(0.35, Number(this.inertia) || Number(this.swingInertia) || 1.1);
            const maxClashDOmega = Math.max(6.0, Math.min(18.0, 16.0 / Math.sqrt(rawI)));
            const clampedStep = Math.max(-maxClashDOmega, Math.min(maxClashDOmega, dOmega));
            const maxSlackVel = Math.max(8.0, (Number(this.maxAngularVel) || Number(this.maxSwingAngVel) || 14.0) * 1.25);

            const prevSlackVel = Number.isFinite(this.wristSlackVel) ? this.wristSlackVel : 0;
            const nextSlackVel = Math.max(-maxSlackVel, Math.min(maxSlackVel, prevSlackVel + clampedStep));
            this.wristSlackVel = nextSlackVel;

            // Only cancel the weapon swing velocity component driving INTO the contact; never wipe swing state
            const curSwing = Number.isFinite(this.swingAngVel) ? this.swingAngVel : 0;
            if (curSwing * clampedStep < 0) {
                const rem = (Math.abs(clampedStep) >= Math.abs(curSwing)) ? 0 : (curSwing + clampedStep);
                this.swingAngVel = rem;
                this._prevSwingAngVel = rem;
            }

            const impNorm = Math.min(1.0, Math.abs(clampedStep) / Math.max(1.0, maxClashDOmega));
            const recoilDur = 0.08 + 0.06 * impNorm;
            if ((this.clashRecoilTimer || 0) <= 0 || recoilDur > (this.clashRecoilDuration || 0.11)) {
                this.clashRecoilDuration = recoilDur;
            }
            this.clashRecoilTimer = Math.max(this.clashRecoilTimer || 0, recoilDur);
            this._wristSlackHoldTimer = 0;
            this._wristSlackFromClash = true;
            this._lastKnockbackWasDynamic = !(options && options.isStatic);
            return nextSlackVel - prevSlackVel;
        }

        _stepWristSlackRecovery(dt) {
            const safeDt = (dt > 0.0001) ? Math.min(0.05, dt) : 0.016;
            let slack = Number.isFinite(this.wristSlackAngle) ? this.wristSlackAngle : 0;
            let vel = Number.isFinite(this.wristSlackVel) ? this.wristSlackVel : 0;
            let pressure = Math.max(0, Math.min(1.0, Number(this.wristPressure) || 0));
            let holdT = Math.max(0, Number(this._wristSlackHoldTimer) || 0);
            let recoilT = Math.max(0, Number(this.clashRecoilTimer) || 0);
            const recoilDur = Math.max(0.01, Number(this.clashRecoilDuration) || 0.11);
            const maxSlack = Math.max(0.2, Number(this.wristMaxSlackRad) || 1.05);
            const baseK = Math.max(40, Number(this.wristGripStiffness) || 361);
            const baseD = Math.max(6, Number(this.wristGripDamping) || (2.0 * Math.sqrt(baseK)));
            const decayK = Math.max(1.0, Number(this.wristPressureDecay) || 14.0);

            if (recoilT > 0) {
                recoilT = Math.max(0, recoilT - safeDt);
                this.clashRecoilTimer = recoilT;
            }
            if (holdT > 0) {
                holdT = Math.max(0, holdT - safeDt);
                this._wristSlackHoldTimer = holdT;
            }

            if (holdT <= 0 && recoilT <= 0 && pressure <= 0.0005 && Math.abs(slack) <= 0.0005 && Math.abs(vel) <= 0.0005) {
                this.wristPressure = 0;
                this.wristSlackAngle = 0;
                this.wristSlackVel = 0;
                this._wristLastTauSign = 0;
                this._wristSlackFromClash = false;
                return 0;
            }

            // While actively pinned/sliding along a contact skin, bleed off bounce velocity and
            // hold the current tucked angle steady instead of pumping into the wall every frame.
            if (holdT > 0) {
                vel *= Math.exp(-32.0 * safeDt);
                this.wristSlackVel = Math.abs(vel) < 0.002 ? 0 : vel;
                this.wristPressure = Math.max(pressure, 0.85);
                return slack;
            }

            const subSteps = Math.max(1, Math.ceil(safeDt / 0.005));
            const subDt = safeDt / subSteps;
            const decayStep = Math.exp(-decayK * subDt);
            const fromClash = Boolean(this._wristSlackFromClash);
            const hydroDragStep = fromClash ? Math.exp(-5.0 * subDt) : 1.0;
            for (let s = 0; s < subSteps; s++) {
                pressure *= decayStep;
                const recT = recoilT > 0 ? Math.max(0, Math.min(1.0, 1.0 - recoilT / recoilDur)) : 1.0;
                const recoilScale = 0.2 + 0.8 * recT;
                const gripRecoveryScale = (1.0 + (0.04 - 1.0) * pressure) * recoilScale;
                const kEff = baseK * gripRecoveryScale;
                // Maintain at least critical damping as recovery stiffness scales down under pressure/recoil
                const dEff = Math.max(baseD * (0.65 + 0.35 * gripRecoveryScale), 2.15 * Math.sqrt(kEff));
                const acc = -kEff * slack - dEff * vel;
                vel = (vel + acc * subDt) * hydroDragStep;
                slack += vel * subDt;
                if (slack > maxSlack) {
                    slack = maxSlack;
                    if (vel > 0) vel = 0;
                } else if (slack < -maxSlack) {
                    slack = -maxSlack;
                    if (vel < 0) vel = 0;
                }
            }
            if (pressure < 0.001) pressure = 0;
            if (pressure === 0 && recoilT <= 0 && Math.abs(slack) < 0.0005 && Math.abs(vel) < 0.002) {
                slack = 0;
                vel = 0;
                this._wristLastTauSign = 0;
                this._wristSlackFromClash = false;
            }
            this.wristPressure = pressure;
            this.wristSlackAngle = slack;
            this.wristSlackVel = vel;
            return slack;
        }

        /**
         * Rapidly clears obstacle hold/pressure when pulling away from or sliding along a wall.
         */
        releaseObstacleContactHold(decayFactor = 0.25) {
            const d = Math.max(0, Math.min(1.0, Number(decayFactor)));
            this._wristSlackHoldTimer = 0;
            this.wristPressure = (this.wristPressure || 0) * d;
            if (this.wristPressure < 0.02) {
                this.wristPressure = 0;
                this._wristLastTauSign = 0;
            }
        }

        /**
         * Clamps a held rigid weapon's world angle against the symmetrical rear flipper boundary
         * (MAX_REAR_FLIPPER_ARC_RAD from nose). Transfers blocked dynamic knockback angular velocity
         * into rotating the wielder's body instead of folding the weapon backward into the tail.
         */
        _clampWeaponRearArc(whale, bodyAng, candWorldAng, safeDt) {
            if (this.isFlail || !whale) return candWorldAng;
            const maxRear = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.MAX_REAR_FLIPPER_ARC_RAD))
                ? Narwhal.MAX_REAR_FLIPPER_ARC_RAD
                : 2.40;
            const sideSign = (this.attachedFlipper === 'left') ? -1 : 1;
            const TWO_PI = Math.PI * 2;
            const baseAng = Number.isFinite(this._baseGripWorldAngle) ? this._baseGripWorldAngle : candWorldAng;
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

            // Keep wristSlackAngle consistent with the clamped boundary so hidden overflow doesn't linger
            let angCorrection = clampedWorldAng - candWorldAng;
            while (angCorrection > Math.PI) angCorrection -= TWO_PI;
            while (angCorrection < -Math.PI) angCorrection += TWO_PI;
            const curSlack = Number.isFinite(this.wristSlackAngle) ? this.wristSlackAngle : 0;
            const maxSlack = Math.max(0.2, Number(this.wristMaxSlackRad) || 1.05);
            this.wristSlackAngle = Math.max(-maxSlack, Math.min(maxSlack, curSlack + angCorrection));

            const curSlackVel = Number.isFinite(this.wristSlackVel) ? this.wristSlackVel : 0;
            const omegaOverflow = (curSlackVel * pushDir > 0) ? Math.abs(curSlackVel) : 0;
            if (curSlackVel * pushDir > 0) {
                this.wristSlackVel = 0;
            }
            const curSwingVel = Number.isFinite(this.swingAngVel) ? this.swingAngVel : 0;
            if (curSwingVel * pushDir > 0) {
                this.swingAngVel = 0;
            }

            const hasKnockbackMomentum = Boolean(this._wristSlackFromClash || this._lastKnockbackWasDynamic || (this.clashRecoilTimer || 0) > 0);
            if (omegaOverflow > 0.05 && hasKnockbackMomentum && !whale.isMothership && typeof whale.applyBodyTorque === 'function') {
                const wLen = Math.max(12, this.worldLength || this.baseWorldLength || 72);
                const wIn = Math.max(0.35, Number(this.inertia) || Number(this.swingInertia) || 1.1);
                const iWepPhys = Math.max(280, wIn * (wLen * 0.48) * (wLen * 0.48));
                const kTransfer = 0.55;
                const dtStep = (safeDt > 0.0001 && safeDt <= 0.05) ? safeDt : 0.016;
                let tauOverflow = (pushDir * omegaOverflow * iWepPhys * kTransfer) / dtStep;
                if (!this._lastKnockbackWasDynamic) {
                    const bodyI = (typeof whale.getBodyInertia === 'function') ? whale.getBodyInertia() : 1827;
                    const maxStaticTau = (0.45 * bodyI) / dtStep;
                    if (tauOverflow > maxStaticTau) tauOverflow = maxStaticTau;
                    else if (tauOverflow < -maxStaticTau) tauOverflow = -maxStaticTau;
                }
                whale.applyBodyTorque(tauOverflow, dtStep, 12.0, 'knockback');
            }
            return clampedWorldAng;
        }

        /**
         * Refreshes the resting contact-skin hold without moving the weapon, preventing
         * bounce-off / pull-back limit-cycle jitter when sliding along an obstacle surface.
         */
        holdWristSlackContact(minPressure = 0.88, holdSec = 0.05) {
            if (this.state !== 'held' || !this.carrier) return;
            const rawH = (typeof holdSec === 'number' && Number.isFinite(holdSec)) ? holdSec : 0.05;
            if (rawH <= 0 || (this._isArmActiveForCarrier(this.carrier) && !this.isThrownWeapon)) return;
            const p = Math.max(0, Math.min(1.0, Number(minPressure) || 0.88));
            if (p > (this.wristPressure || 0)) this.wristPressure = p;
            const h = Math.max(0.008, Math.min(0.12, rawH));
            if (h > (this._wristSlackHoldTimer || 0)) this._wristSlackHoldTimer = h;
            this.wristSlackVel = 0;
        }

        /**
         * Stage A: Pivots a held weapon around its flipper grip point to yield out of contact
         * penetration along the obstacle/body contour before escalating overflow to the shoulder joint.
         */
        applyWristContactDeflection(hitX, hitY, pushNx, pushNy, overlap, approachSpd, pressureOverride, outObj, options) {
            const out = outObj || _wristSlackOutScratch;
            out.overflowRatio = 0;
            out.slackSaturated = false;
            out.pressure = this.wristPressure || 0;
            out.appliedDelta = 0;
            out.overflowDelta = 0;
            out.tauSign = 0;
            if (this.state !== 'held' || !this.carrier) return out;
            const armActive = this._isArmActiveForCarrier(this.carrier) && !this.isThrownWeapon;
            const pullingAway = Boolean(options && options.pullingAway);
            const isStatic = Boolean(options && options.isStatic);
            const optHoldSec = (options && typeof options.holdSec === 'number' && Number.isFinite(options.holdSec))
                ? options.holdSec
                : (armActive ? 0 : 0.055);
            if (isStatic) this._lastKnockbackWasDynamic = false;

            const side = this.attachedFlipper || 'right';
            const sideSign = (side === 'left') ? -1 : 1;
            const gx = Number.isFinite(this.x) ? this.x : 0;
            const gy = Number.isFinite(this.y) ? this.y : 0;
            const rx = hitX - gx;
            const ry = hitY - gy;
            const rLen = Math.sqrt(rx * rx + ry * ry);
            const tau = rx * pushNy - ry * pushNx;
            const minTau = Math.max(8, rLen * 0.22);
            // Latch contact polarity for the entire duration of sustained contact so the weapon
            // can never vault/flip back and forth across a wall normal or corner sample.
            const prevSign = this._wristLastTauSign || 0;
            let tauSign;
            if (prevSign !== 0 && ((this._wristSlackHoldTimer || 0) > 0 || (this.wristPressure || 0) >= 0.12)) {
                tauSign = prevSign;
            } else {
                tauSign = (Math.abs(tau) >= minTau * 0.35) ? (tau >= 0 ? 1 : -1) : sideSign;
            }
            const effTau = Math.max(minTau, Math.abs(tau));

            const maxSlack = Math.max(0.2, Number(this.wristMaxSlackRad) || 1.05);
            const curSlack = Number.isFinite(this.wristSlackAngle) ? this.wristSlackAngle : 0;
            const safeOverlap = Math.max(0, Number(overlap) || 0);
            const safeSpd = Math.max(0, Number(approachSpd) || 0);

            // Smooth minimal angular deflection (capped per step to prevent violent angle jumps)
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

            // Accumulate normalized contact pressure [0..1] from depth & approach speed
            const depthLoad = Math.min(1.0, safeOverlap / 8.0);
            const spdLoad = Math.min(1.0, safeSpd / 240.0);
            const ovLoad = (typeof pressureOverride === 'number' && Number.isFinite(pressureOverride))
                ? Math.max(0, Math.min(1.0, pressureOverride))
                : 0;
            const addedPressure = Math.max(ovLoad, Math.min(1.0, depthLoad * 0.72 + spdLoad * 0.45 + (safeOverlap > 0.10 ? 0.35 : 0)));
            const newPressure = Math.max(this.wristPressure || 0, addedPressure);

            this.wristSlackAngle = nextSlack;
            if (pullingAway) {
                this._wristSlackHoldTimer = 0;
                this.wristPressure = Math.min(0.20, (this.wristPressure || 0) * 0.35);
            } else {
                this.wristPressure = Math.min(1.0, newPressure);
                this._wristLastTauSign = tauSign;
                // Latch a short contact hold only for non-active/idle weapons; active swings never freeze-lock
                if (safeOverlap > 0.05 && optHoldSec > 0) {
                    this._wristSlackHoldTimer = Math.max(this._wristSlackHoldTimer || 0, optHoldSec);
                    this.wristSlackVel = 0;
                    this.swingAngVel = (this.swingAngVel || 0) * Math.max(0.15, 1.0 - Math.min(0.85, this.wristPressure * 0.72));
                } else {
                    if (optHoldSec <= 0) this._wristSlackHoldTimer = 0;
                    this.wristSlackVel = (this.wristSlackVel || 0) * 0.25;
                    this.swingAngVel = (this.swingAngVel || 0) * Math.max(0.45, 1.0 - addedPressure * 0.45);
                }
            }

            // Immediately sync rigid weapon segment so rendering & downstream checks see the deflected pose
            const slackSaturated = Math.abs(nextSlack) >= 0.80 * maxSlack;
            const overflowRatio = Math.min(1.0, Math.abs(overflowDelta) / 0.25 + (slackSaturated ? Math.max(0, (Math.abs(nextSlack) / maxSlack - 0.80) / 0.20) : 0));
            if (Math.abs(appliedDelta) > 1e-5) {
                let newAng = (Number.isFinite(this._baseGripWorldAngle) ? this._baseGripWorldAngle : (this.angle || 0)) + nextSlack;
                while (newAng > Math.PI) newAng -= Math.PI * 2;
                while (newAng < -Math.PI) newAng += Math.PI * 2;
                if (!this.isFlail && this.carrier) {
                    const bodyAng = this._computeBodyAngleAtFlipper(this.carrier);
                    newAng = this._clampWeaponRearArc(this.carrier, bodyAng, newAng, 0.016);
                }
                this.angle = newAng;
                this.swingAngle = newAng;
                if (!this.isFlail) {
                    const ux = Math.cos(newAng);
                    const uy = Math.sin(newAng);
                    const len = Math.max(12, this.worldLength || this.baseWorldLength || 72);
                    const gripOff = len * (this.gripRatio !== undefined ? this.gripRatio : 0.18);
                    this.rootX = gx - ux * gripOff;
                    this.rootY = gy - uy * gripOff;
                    this.tipX = this.rootX + ux * len;
                    this.tipY = this.rootY + uy * len;
                }
            }

            out.overflowRatio = overflowRatio;
            out.slackSaturated = slackSaturated;
            out.pressure = this.wristPressure;
            out.appliedDelta = appliedDelta;
            out.overflowDelta = overflowDelta;
            out.tauSign = tauSign;
            return out;
        }

        grab(whale, forcedSide) {
            const ok = super.grab(whale, forcedSide);
            if (ok && whale) {
                const side = this.attachedFlipper || 'right';
                const sideSign = (side === 'left') ? -1 : 1;
                const bodyAng = this._computeBodyAngleAtFlipper(whale);
                const restAng = bodyAng + sideSign * (this.holdOutwardAngle || 0.52);
                const fp = getWhaleFlipperWorldPos(whale, side, _flailAnchorScratch);
                this.swingAngle = restAng;
                this.swingAngVel = 0;
                this.wristSlackAngle = 0;
                this.wristSlackVel = 0;
                this.wristPressure = 0;
                this._wristSlackHoldTimer = 0;
                this._wristLastTauSign = 0;
                this.clashRecoilTimer = 0;
                this.clashRecoilDuration = 0.11;
                this._wristSlackFromClash = false;
                this._lastKnockbackWasDynamic = false;
                this._baseGripWorldAngle = restAng;
                this._prevBaseSwingAngle = restAng;
                this._prevGripX = fp.x;
                this._prevGripY = fp.y;
                this._prevGripVx = whale.vx || 0;
                this.clearSlashTrail();
                this._prevGripVy = whale.vy || 0;
                this._hasSwingInit = true;
            }
            return ok;
        }

        _syncWorldSegmentFromCenter() {
            if (this.isFlail) return;
            const len = Math.max(12, this.worldLength || this.baseWorldLength || 72);
            const half = len * 0.5;
            const ux = Math.cos(this.angle || 0);
            const uy = Math.sin(this.angle || 0);
            this.rootX = this.x - ux * half;
            this.rootY = this.y - uy * half;
            this.tipX = this.x + ux * half;
            this.tipY = this.y + uy * half;
            this.prevTipX = this.tipX;
            this.prevTipY = this.tipY;
            this.tipVx = 0;
            this.tipVy = 0;
            this.tipSpeed = 0;
        }

        update(dt) {
            super.update(dt);
            if (!this.isDead && this.state === 'idle_world' && !this.isFlail) {
                this._syncWorldSegmentFromCenter();
                if (this._stActive) {
                    const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
                    this._updateSlashTrail(safeDt, 0, 0, 0, 0, 0, 0, 0, 0, 0, 100, 600, false);
                }
            }
        }

        isAiSwinging() {
            return Boolean(this._aiSwingPhase && this._aiSwingPhase !== 'idle');
        }

        _getAiSwingProfile() {
            const kind = this.isFlail ? 'mace' : (this.isAxe ? 'axe' : 'sword');
            const cfg = (typeof aiWeaponSwingConfig !== 'undefined' && aiWeaponSwingConfig && aiWeaponSwingConfig[kind])
                ? aiWeaponSwingConfig[kind]
                : null;
            if (kind === 'mace') {
                return {
                    windupMin: cfg ? cfg.windupMin : 0.42,
                    windupMax: cfg ? cfg.windupMax : 0.56,
                    executeDur: cfg ? cfg.executeDur : 0.28,
                    recoverDur: cfg ? cfg.recoverDur : 0.22,
                    windupOffset: 1.28,
                    arcHalf: 1.20,
                    driveOmega: 16.5
                };
            }
            if (kind === 'axe') {
                return {
                    windupMin: cfg ? cfg.windupMin : 0.36,
                    windupMax: cfg ? cfg.windupMax : 0.48,
                    executeDur: cfg ? cfg.executeDur : 0.24,
                    recoverDur: cfg ? cfg.recoverDur : 0.18,
                    windupOffset: 1.20,
                    arcHalf: 1.16,
                    driveOmega: 18.0
                };
            }
            return {
                windupMin: cfg ? cfg.windupMin : 0.24,
                windupMax: cfg ? cfg.windupMax : 0.34,
                executeDur: cfg ? cfg.executeDur : 0.20,
                recoverDur: cfg ? cfg.recoverDur : 0.14,
                windupOffset: 1.10,
                arcHalf: 1.08,
                driveOmega: 20.0
            };
        }

        /**
         * Initiates a deterministic, telegraphed AI melee swing: windup -> execute -> recover.
         * Prevents overlapping windups on the same whale and gates on stamina.
         */
        startAiSwing(whale, targetAng, swingSide) {
            if (!whale || whale.isDead || this.isDead || this.isBroken || this.isThrownWeapon) return false;
            if (this.isAiSwinging()) return false;
            if (whale._aiActiveWeaponSwing && whale._aiActiveWeaponSwing !== this) return false;
            if (whale.isStaminaExhausted) return false;
            if (typeof whale.canUseStaminaAbility === 'function' && !whale.canUseStaminaAbility()) return false;

            const prof = this._getAiSwingProfile();
            const dazeNorm = Math.max(0, Math.min(1, (Number(whale.dazeValue) || 0) / 100));
            const baseDur = prof.windupMin + Math.random() * Math.max(0, prof.windupMax - prof.windupMin);
            const dur = baseDur * (1.0 + dazeNorm * 0.75);
            const aimJitter = dazeNorm > 0 ? ((Math.random() - 0.5) * dazeNorm * 0.70) : 0;
            const side = this.attachedFlipper || 'right';
            const sideSign = (typeof swingSide === 'number' && swingSide !== 0)
                ? (swingSide > 0 ? 1 : -1)
                : (side === 'left' ? -1 : 1);

            this._aiSwingPhase = 'windup';
            this._aiSwingTimer = dur;
            this._aiSwingDuration = dur;
            this._aiSwingBaseAng = ((typeof targetAng === 'number' && Number.isFinite(targetAng)) ? targetAng : (whale.angle || 0)) + aimJitter;
            this._aiSwingDir = sideSign;
            this._aiSwingProfile = prof;
            this._aiSwingDazeNorm = dazeNorm;
            whale._aiActiveWeaponSwing = this;

            if (typeof whale.setActiveEquipmentAction === 'function') {
                whale.setActiveEquipmentAction('weapon');
            } else {
                whale.isWeaponActive = true;
                whale.isShieldRaised = false;
            }
            if (side === 'left') whale.isLeftWeaponActive = true;
            else whale.isRightWeaponActive = true;
            return true;
        }

        cancelAiSwing(whale) {
            this._aiSwingPhase = 'idle';
            this._aiSwingTimer = 0;
            this._aiSwingDuration = 0;
            this._aiSwingProfile = null;
            const actor = whale || this.carrier;
            if (actor) {
                if (actor._aiActiveWeaponSwing === this) actor._aiActiveWeaponSwing = null;
                const side = this.attachedFlipper || 'right';
                if (side === 'left') actor.isLeftWeaponActive = false;
                else actor.isRightWeaponActive = false;
                if (!actor.isLeftWeaponActive && !actor.isRightWeaponActive) {
                    actor.isWeaponActive = false;
                }
            }
        }

        /**
         * Advances deterministic AI swing phases ('windup' | 'execute' | 'recover' | 'idle').
         * Pulls the weapon back clearly during windup, drives a forceful arc during execute
         * (including direct tangential ball impulse on maces/flails), then recovers cleanly.
         */
        updateAiSwing(whale, dt, targetX, targetY) {
            const phase = this._aiSwingPhase || 'idle';
            if (phase === 'idle') return 'idle';
            if (!whale || whale.isDead || this.isDead || this.isBroken || this.isThrownWeapon) {
                this.cancelAiSwing(whale);
                return 'idle';
            }

            const safeDt = (dt > 0 && dt < 0.25) ? dt : 0.016;
            const prof = this._aiSwingProfile || this._getAiSwingProfile();
            const dazeNorm = Math.max(0, Math.min(1, (Number(whale.dazeValue) || 0) / 100));
            const speedScale = 1.0 - dazeNorm * 0.45;
            const side = this.attachedFlipper || 'right';
            const dir = this._aiSwingDir || 1;
            // Use far aim radius so _computeWeaponArmTarget360 tracks the exact swing arc cleanly
            // without triggering close-cursor cock-back clamping
            const aimReach = Math.max(260, (this.worldLength || 90) * 3.0);

            // Track target gently during windup so swing aligns cleanly without teleporting
            // (dazed whales track noticeably slower and sway off-target)
            if (phase === 'windup' && Number.isFinite(targetX) && Number.isFinite(targetY)) {
                const liveAng = Math.atan2(targetY - whale.y, targetX - whale.x);
                let dAng = liveAng - this._aiSwingBaseAng;
                while (dAng > Math.PI) dAng -= Math.PI * 2;
                while (dAng < -Math.PI) dAng += Math.PI * 2;
                this._aiSwingBaseAng += dAng * Math.min(1.0, safeDt * 4.5 * (1.0 - dazeNorm * 0.65));
            }

            this._aiSwingTimer = Math.max(0, (this._aiSwingTimer || 0) - safeDt);
            const dur = Math.max(0.04, this._aiSwingDuration || 0.25);
            const p = Math.max(0.0, Math.min(1.0, 1.0 - (this._aiSwingTimer / dur)));

            let desiredAng = this._aiSwingBaseAng;
            if (phase === 'windup') {
                // Smooth ease-out pull-back away from target (clear visual telegraph)
                const ease = 1.0 - (1.0 - p) * (1.0 - p);
                desiredAng = this._aiSwingBaseAng + dir * (prof.windupOffset * (0.35 + 0.65 * ease));
                whale.targetAngle = this._aiSwingBaseAng;
                if (side === 'left') whale.isLeftWeaponActive = true;
                else whale.isRightWeaponActive = true;
                whale.isWeaponActive = true;
                whale.isShieldRaised = false;
            } else if (phase === 'execute') {
                // Forceful smoothstep drive through full strike arc across target zone (weakened by daze)
                const s = p * p * (3.0 - 2.0 * p);
                const wobble = dazeNorm > 0 ? (Math.sin((whale.swimPhase || 0) * 7.5 + p * 6.0) * dazeNorm * 0.28) : 0;
                desiredAng = this._aiSwingBaseAng + wobble + dir * (prof.windupOffset - s * (prof.windupOffset + prof.arcHalf));
                const omega = -dir * prof.driveOmega * speedScale * (0.75 + 0.55 * Math.sin(p * Math.PI));
                this.swingAngVel = omega;
                // Push flipper angular velocity along the strike arc (armWorld = bodyAng + sideSign*(PI-finAngle))
                const sideSign = (side === 'left') ? -1 : 1;
                const targetFinVel = -omega * sideSign;
                if (side === 'left') {
                    whale.finVelLeft = (whale.finVelLeft || 0) * 0.35 + targetFinVel * 0.65;
                    whale.isLeftWeaponActive = true;
                } else {
                    whale.finVelRight = (whale.finVelRight || 0) * 0.35 + targetFinVel * 0.65;
                    whale.isRightWeaponActive = true;
                }
                whale.targetAngle = this._aiSwingBaseAng;
                whale.isWeaponActive = true;

                // For maces/flails: inject direct tangential velocity onto the chain head so swings are decisive
                if (this.isFlail && this.chain && this.chain.headBody) {
                    const hb = this.chain.headBody;
                    const rx = hb.position.x - whale.x;
                    const ry = hb.position.y - whale.y;
                    const rLen = Math.hypot(rx, ry) || 1;
                    const tx = (-ry / rLen) * (-dir);
                    const ty = (rx / rLen) * (-dir);
                    const push = 420 * speedScale * safeDt;
                    if (hb.velocity) {
                        hb.velocity.x += tx * push;
                        hb.velocity.y += ty * push;
                    }
                }
            } else if (phase === 'recover') {
                // Brief follow-through hold before clearing active weapon state
                desiredAng = this._aiSwingBaseAng - dir * (prof.arcHalf * (1.0 - p * 0.45));
            }

            const ax = Math.cos(desiredAng);
            const ay = Math.sin(desiredAng);
            whale.weaponCursorWorldX = whale.x + ax * aimReach;
            whale.weaponCursorWorldY = whale.y + ay * aimReach;
            whale.hasWeaponAimDir = true;
            whale.weaponAimDirX = ax;
            whale.weaponAimDirY = ay;

            if (this._aiSwingTimer <= 0) {
                if (phase === 'windup') {
                    if (whale.isStaminaExhausted) {
                        this.cancelAiSwing(whale);
                        return 'idle';
                    }
                    this._aiSwingPhase = 'execute';
                    this._aiSwingDuration = prof.executeDur * (1.0 + dazeNorm * 0.40);
                    this._aiSwingTimer = this._aiSwingDuration;
                    return 'execute';
                }
                if (phase === 'execute') {
                    this._aiSwingPhase = 'recover';
                    this._aiSwingDuration = prof.recoverDur * (1.0 + dazeNorm * 0.65);
                    this._aiSwingTimer = this._aiSwingDuration;
                    return 'recover';
                }
                this.cancelAiSwing(whale);
                return 'idle';
            }
            return phase;
        }

        drop(impX, impY) {
            this.cancelAiSwing(this.carrier);
            this.clearSlice();
            this.clearSlashTrail();
            this._hasSwingInit = false;
            this._prevGripVx = 0;
            this._prevGripVy = 0;
            this._gripRelVx = 0;
            this._gripRelVy = 0;
            this._isCockBackAimActive = false;
            this._cockBackBlend = 0;
            this._smoothedCbTargetAng = null;
            this._cbCursorGripFade = 0;
            this.wristSlackAngle = 0;
            this.wristSlackVel = 0;
            this.wristPressure = 0;
            this._wristSlackHoldTimer = 0;
            this._wristLastTauSign = 0;
            this.clashRecoilTimer = 0;
            this.clashRecoilDuration = 0.11;
            this._wristSlackFromClash = false;
            this._lastKnockbackWasDynamic = false;
            this.angularVel = Math.max(-14, Math.min(14, this.swingAngVel || 0));
            this.swingAngVel = 0;
            super.drop(impX, impY);
            if (!this.isFlail) {
                this._syncWorldSegmentFromCenter();
            }
        }

        _updateHeldAttachment(dt) {
            const c = this.carrier;
            if (!c || c.isDead || (typeof c.isFlipperSevered === 'function' && c.isFlipperSevered(this.attachedFlipper || 'right'))) {
                this.drop();
                return;
            }
            this.syncScaleToWielder(c);
            const side = this.attachedFlipper || 'right';
            const sideSign = (side === 'left') ? -1 : 1;
            const flipPos = getWhaleFlipperWorldPos(c, side, _flailAnchorScratch);
            const bodyAng = this._computeBodyAngleAtFlipper(c);
            const restAng = bodyAng + sideSign * (this.holdOutwardAngle || 0.52);
            const safeDt = dt > 0.0001 ? dt : 0.016;
            const armActive = this._isArmActiveForCarrier(c) && !this.isThrownWeapon;
            const cockBackActive = Boolean(armActive && !this.isFlail
                && (side === 'left' ? c._leftFlipperCockBackActive : c._rightFlipperCockBackActive));
            this._isCockBackAimActive = cockBackActive;
            // Read the smooth, inertia-driven cock-back blend from Narwhal (zero single-frame snapping).
            if (armActive && !this.isFlail) {
                const rawBlend = side === 'left' ? c._leftFlipperCockBackBlend : c._rightFlipperCockBackBlend;
                if (Number.isFinite(rawBlend)) {
                    this._cockBackBlend = Math.max(0.0, Math.min(1.0, rawBlend));
                } else {
                    this._cockBackBlend = Math.max(0.0, (this._cockBackBlend || 0) - safeDt * 4.5);
                }
            } else if (!armActive) {
                this._cockBackBlend = Math.max(0.0, (this._cockBackBlend || 0) - safeDt * 6.0);
            }
            // Unified continuous swing + cock-back aiming with boundary smoothing & recovery:
            // - Outside the cock-back region (cbBlend === 0), weapon rides flipPos.angle across the full swing arc.
            // - Inside the cock-back region, smooth grip-proximity fade, rear-wedge latch parity, and
            //   rate-limited angular recovery eliminate twitching near the grip, R_max, or ±135°/137.5° boundaries.
            const followT = side === 'left' ? (c._leftWepFollowTimer || 0) : (c._rightWepFollowTimer || 0);
            const TWO_PI_CB = Math.PI * 2;
            const slotRearNull = (side === 'left') ? Boolean(c.isLeftFlipperAimNull) : Boolean(c.isRightFlipperAimNull);
            let targetWorldAng = restAng;
            if (armActive) {
                const cbBlend = (!this.isFlail) ? (this._cockBackBlend || 0) : 0;
                if (cbBlend > 0.001 && !this.isFlail) {
                    let cursorAng = flipPos.angle;
                    let gripFade = 0;
                    if (slotRearNull) {
                        // Match carrier's latched rear-wedge nullification cleanly (no 137.5° vs 0° fighting)
                        cursorAng = bodyAng;
                        gripFade = 1.0;
                    } else if (c.weaponCursorWorldX !== null && c.weaponCursorWorldX !== undefined
                        && c.weaponCursorWorldY !== null && c.weaponCursorWorldY !== undefined) {
                        const gdx = c.weaponCursorWorldX - flipPos.x;
                        const gdy = c.weaponCursorWorldY - flipPos.y;
                        const gDist = Math.sqrt(gdx * gdx + gdy * gdy);
                        // Smooth radial fade around the weapon grip (12px -> 44px) stops helicopter-spin jitter
                        if (gDist > 12.0) {
                            const fRaw = Math.max(0.0, Math.min(1.0, (gDist - 12.0) / 32.0));
                            gripFade = fRaw * fRaw * (3.0 - 2.0 * fRaw);
                            cursorAng = this._computeCursorAimAngle(c, flipPos.x, flipPos.y, bodyAng);
                        }
                    } else if (c.hasWeaponAimDir) {
                        cursorAng = this._computeCursorAimAngle(c, flipPos.x, flipPos.y, bodyAng);
                        gripFade = 1.0;
                    }
                    const effBlend = cbBlend * gripFade;
                    this._cbCursorGripFade = gripFade;
                    let rawTarget = flipPos.angle;
                    if (effBlend >= 0.999) {
                        rawTarget = cursorAng;
                    } else if (effBlend > 0.001) {
                        let dCb = cursorAng - flipPos.angle;
                        while (dCb > Math.PI) dCb -= TWO_PI_CB;
                        while (dCb < -Math.PI) dCb += TWO_PI_CB;
                        rawTarget = flipPos.angle + dCb * effBlend;
                    }
                    // Smooth recovery filter: absorbs sudden jumps at boundaries without lagging steady aiming
                    if (!Number.isFinite(this._smoothedCbTargetAng)) {
                        this._smoothedCbTargetAng = flipPos.angle;
                    }
                    let dSmooth = rawTarget - this._smoothedCbTargetAng;
                    while (dSmooth > Math.PI) dSmooth -= TWO_PI_CB;
                    while (dSmooth < -Math.PI) dSmooth += TWO_PI_CB;
                    // Stronger damping when crossing boundary transition zones (0 < effBlend < 0.95) or on large jumps
                    const inTransition = (effBlend > 0.005 && effBlend < 0.95) || Math.abs(dSmooth) > 0.35;
                    const tauFilter = inTransition ? 0.045 : 0.018;
                    const alphaFilter = 1.0 - Math.exp(-safeDt / tauFilter);
                    let stepAng = dSmooth * alphaFilter;
                    const maxStep = (inTransition ? 14.0 : 24.0) * safeDt;
                    if (stepAng > maxStep) stepAng = maxStep;
                    else if (stepAng < -maxStep) stepAng = -maxStep;
                    let nextSmoothed = this._smoothedCbTargetAng + stepAng;
                    while (nextSmoothed > Math.PI) nextSmoothed -= TWO_PI_CB;
                    while (nextSmoothed < -Math.PI) nextSmoothed += TWO_PI_CB;
                    this._smoothedCbTargetAng = nextSmoothed;
                    targetWorldAng = nextSmoothed;
                } else {
                    this._cbCursorGripFade = 0;
                    // Smoothly recover back to flipPos.angle after exiting cock-back instead of snapping
                    if (Number.isFinite(this._smoothedCbTargetAng)) {
                        let dRec = flipPos.angle - this._smoothedCbTargetAng;
                        while (dRec > Math.PI) dRec -= TWO_PI_CB;
                        while (dRec < -Math.PI) dRec += TWO_PI_CB;
                        if (Math.abs(dRec) > 0.015) {
                            const maxRec = 18.0 * safeDt;
                            const stepRec = dRec * (1.0 - Math.exp(-safeDt / 0.032));
                            let nextRec = this._smoothedCbTargetAng + Math.max(-maxRec, Math.min(maxRec, stepRec));
                            while (nextRec > Math.PI) nextRec -= TWO_PI_CB;
                            while (nextRec < -Math.PI) nextRec += TWO_PI_CB;
                            this._smoothedCbTargetAng = nextRec;
                            targetWorldAng = nextRec;
                        } else {
                            this._smoothedCbTargetAng = null;
                            targetWorldAng = flipPos.angle;
                        }
                    } else {
                        targetWorldAng = flipPos.angle;
                    }
                }
            } else if (followT > 0.001) {
                this._smoothedCbTargetAng = null;
                this._cbCursorGripFade = 0;
                const ftNorm = Math.min(1.0, followT / 0.28);
                let dAng = flipPos.angle - restAng;
                while (dAng > Math.PI) dAng -= Math.PI * 2;
                while (dAng < -Math.PI) dAng += Math.PI * 2;
                targetWorldAng = restAng + dAng * ftNorm;
            } else {
                this._smoothedCbTargetAng = null;
                this._cbCursorGripFade = 0;
            }

            if (!this._hasSwingInit) {
                this.swingAngle = restAng;
                this.swingAngVel = 0;
                this._prevGripX = flipPos.x;
                this._prevGripY = flipPos.y;
                this._prevGripVx = c.vx || 0;
                this._prevGripVy = c.vy || 0;
                this._gripRelVx = 0;
                this._gripRelVy = 0;
                this._hasSwingInit = true;
            }
            const cbFeedScale = 1.0 - (this._cockBackBlend || 0) * 0.70;
            const gripVx = (flipPos.x - this._prevGripX) / safeDt;
            const gripVy = (flipPos.y - this._prevGripY) / safeDt;
            const gripAx = ((gripVx - this._prevGripVx) / safeDt) * cbFeedScale;
            const gripAy = ((gripVy - this._prevGripVy) / safeDt) * cbFeedScale;
            this._prevGripX = flipPos.x;
            this._prevGripY = flipPos.y;
            this._prevGripVx = gripVx;
            this._prevGripVy = gripVy;
            this._gripRelVx = gripVx - (c.vx || 0);
            this._gripRelVy = gripVy - (c.vy || 0);

            this.grabSettleProgress = Math.min(1.0, this.grabSettleProgress + safeDt / 0.14);
            // Stage A + C: Apply compliant wrist slack offset & pressure-gated critically damped recovery
            const slackAng = this._stepWristSlackRecovery(safeDt);
            const prevBaseAng = Number.isFinite(this._prevBaseSwingAngle) ? this._prevBaseSwingAngle : targetWorldAng;
            this._baseGripWorldAngle = targetWorldAng;
            this._prevBaseSwingAngle = targetWorldAng;
            let dBaseSwing = targetWorldAng - prevBaseAng;
            while (dBaseSwing > Math.PI) dBaseSwing -= Math.PI * 2;
            while (dBaseSwing < -Math.PI) dBaseSwing += Math.PI * 2;

            const prevSwingAngVel = this._prevSwingAngVel || 0;
            let ang = targetWorldAng + slackAng;
            const underContact = (this._wristSlackHoldTimer || 0) > 0 || (this.wristPressure || 0) > 0.25;
            if (!underContact && !this.isFlail) {
                // Layer subtle torque-driven wrist whip & follow-through lag behind the flipper arm
                const wristAng = this._stepWristInertia(targetWorldAng, gripVx, gripVy, gripAx, gripAy, safeDt);
                let lagErr = wristAng - targetWorldAng;
                while (lagErr > Math.PI) lagErr -= Math.PI * 2;
                while (lagErr < -Math.PI) lagErr += Math.PI * 2;
                const maxLag = this.isAxe ? 0.36 : 0.28;
                if (lagErr > maxLag) lagErr = maxLag;
                else if (lagErr < -maxLag) lagErr = -maxLag;
                ang = targetWorldAng + lagErr + slackAng;
                this.swingAngle = targetWorldAng + lagErr;
                this._prevSwingAngVel = this.swingAngVel;
            } else {
                while (ang > Math.PI) ang -= Math.PI * 2;
                while (ang < -Math.PI) ang += Math.PI * 2;
                this.swingAngle = ang;
                // Track arm-driven angular velocity separately so passive wall slack never triggers whip/inertia self-propulsion
                this.swingAngVel = Math.max(-24, Math.min(24, dBaseSwing / safeDt));
                this._prevSwingAngVel = this.swingAngVel;
            }
            while (ang > Math.PI) ang -= Math.PI * 2;
            while (ang < -Math.PI) ang += Math.PI * 2;
            ang = this._clampWeaponRearArc(c, bodyAng, ang, safeDt);
            const visAng = this._blendGrabSettleAngle(ang);
            const ux = Math.cos(visAng);
            const uy = Math.sin(visAng);
            const gripOff = this.worldLength * (this.gripRatio !== undefined ? this.gripRatio : 0.18);

            this.prevTipX = this.tipX;
            this.prevTipY = this.tipY;
            this._stepGrabSettle(safeDt, flipPos.x, flipPos.y);
            this.rootX = this.x - ux * gripOff;
            this.rootY = this.y - uy * gripOff;
            this.tipX = this.rootX + ux * this.worldLength;
            this.tipY = this.rootY + uy * this.worldLength;
            this.vx = c.vx || 0;
            this.vy = c.vy || 0;
            this.angle = visAng;
            this._recordHeldMomentum(gripVx, gripVy, this.swingAngVel);
            this.targetFloorDepth = 0;
            this._stepFloorDepth(safeDt, ITEM_DEPTH_RISE_RATE);
            const tipDx = this.tipX - this.prevTipX;
            const tipDy = this.tipY - this.prevTipY;
            this.tipVx = tipDx / safeDt;
            this.tipVy = tipDy / safeDt;
            this.tipSpeed = Math.sqrt((this.tipVx) * (this.tipVx) + (this.tipVy) * (this.tipVy));
            this._updateSliceState(safeDt);

            if (this.isSword || this.isAxe) {
                const gSpdT = (typeof globalBaseSpeed !== 'undefined' && globalBaseSpeed > 0) ? globalBaseSpeed : 1.0;
                const relTipVx = this.tipVx - (c.vx || 0);
                const relTipVy = this.tipVy - (c.vy || 0);
                const relTipSpd = Math.sqrt(relTipVx * relTipVx + relTipVy * relTipVy);
                const lever = Math.max(20, this.worldLength * (1.0 - (this.gripRatio !== undefined ? this.gripRatio : 0.14)));
                const trailEmitAllowed = Boolean(armActive || followT > 0.001);
                const effSwingSpd = Math.max(relTipSpd, Math.abs(this.swingAngVel || 0) * lever);
                if (this.isSword) {
                    const inLen = this.worldLength * 0.56;
                    this._updateSlashTrail(
                        safeDt,
                        this.tipX, this.tipY,
                        this.rootX + ux * inLen, this.rootY + uy * inLen,
                        0, 0, 0, 0,
                        effSwingSpd, 280 * gSpdT, 680 * gSpdT, trailEmitAllowed
                    );
                } else {
                    const sc = this.levelScale || 1.0;
                    const s = Math.min(1.54, sc * 1.10);
                    const headCx = this.rootX + ux * (this.worldLength * 0.855);
                    const headCy = this.rootY + uy * (this.worldLength * 0.855);
                    const bh = 12.2 * s;
                    const bw = 23.0 * s;
                    const nxA = -uy;
                    const nyA = ux;
                    const outU = bh * 0.90;
                    const outN = bw * 0.94;
                    const inU = -bh * 0.68;
                    const inN = bw * 0.52;
                    this._updateSlashTrail(
                        safeDt,
                        headCx + ux * outU + nxA * outN, headCy + uy * outU + nyA * outN,
                        headCx + ux * inU + nxA * inN, headCy + uy * inU + nyA * inN,
                        headCx + ux * outU - nxA * outN, headCy + uy * outU - nyA * outN,
                        headCx + ux * inU - nxA * inN, headCy + uy * inU - nyA * inN,
                        effSwingSpd, 260 * gSpdT, 650 * gSpdT, trailEmitAllowed
                    );
                }
            }

            // Rigid-weapon inertia feedback (Sword < Trident < Axe < Mace/Flail):
            // 1) Centrifugal linear pull for rigid bladed weapons
            // 2) Follow-through rotational swing pull coupled through bodyPullFactor & I_body
            // Both are gated by wristPressure so scraping an obstacle never spin-launches the whale,
            // and softened inside cock-back to prevent self-sustaining boundary feedback oscillation.
            const inertiaScaleGate = Math.max(0.0, 1.0 - (this.wristPressure || 0) * 1.15)
                * (1.0 - (this._cockBackBlend || 0) * 0.65);
            const isSwingActive = Boolean(armActive || followT > 0.001 || Math.abs(this.swingAngVel) > 0.35);
            if (!underContact && !this.isFlail && this.grabSettleProgress >= 1.0 && inertiaScaleGate > 0.05 && !c.isMothership && isSwingActive) {
                if (this.isSword || this.isAxe) {
                    const linBase = this.inertiaLinPullScale * inertiaScaleGate;
                    if (linBase > 0) {
                        const wMass = Math.max(0.4, this.effectiveMass || this.baseMass || 1.0);
                        const comRatio = (typeof this.comRatio === 'number') ? this.comRatio : 0.45;
                        const gripRatio = (typeof this.gripRatio === 'number') ? this.gripRatio : 0.14;
                        const rCom = Math.max(8, this.worldLength * Math.max(0.15, comRatio - gripRatio));
                        const omega = this.swingAngVel;
                        const alpha = Math.max(-80, Math.min(80, (omega - prevSwingAngVel) / safeDt));
                        const tx = -uy;
                        const ty = ux;
                        const unitScale = 2.6;
                        const centForce = Math.min(12000, wMass * omega * omega * rCom * unitScale);
                        const tangReact = Math.max(-8000, Math.min(8000, -wMass * alpha * rCom * unitScale * 0.30));
                        const pullFx = ux * centForce + tx * tangReact;
                        const pullFy = uy * centForce + ty * tangReact;
                        const whaleDensity = (typeof c.getDensity === 'function') ? Math.max(0.75, Math.min(2.0, c.getDensity())) : 1.0;

                        const maxLinDv = (this.isAxe ? 180 : 120) * safeDt;
                        let dvx = pullFx * (linBase / whaleDensity) * safeDt;
                        let dvy = pullFy * (linBase / whaleDensity) * safeDt;
                        const dvMag = Math.sqrt(dvx * dvx + dvy * dvy);
                        if (dvMag > maxLinDv && dvMag > 1e-6) {
                            const s = maxLinDv / dvMag;
                            dvx *= s;
                            dvy *= s;
                        }
                        c.vx = (c.vx || 0) + dvx;
                        c.vy = (c.vy || 0) + dvy;
                    }
                }
                const pullTau = (this._pendingBodyPullTau || 0) * inertiaScaleGate;
                if (pullTau !== 0 && typeof c.applyBodyTorque === 'function') {
                    c.applyBodyTorque(pullTau, safeDt, 12.0, 'swing');
                }
                // Weapon-swing hydrodynamic oar/paddle propulsion (strictly gated by wristPressure & class scale)
                if ((this.wristPressure || 0) >= 0.15) {
                    c._swingPropulsionBlocked = true;
                } else if (pullTau !== 0 && typeof c.queueSwingPropulsion === 'function') {
                    const wLenProp = Math.max(12, this.worldLength || this.baseWorldLength || 72);
                    const wInProp = Math.max(0.35, Number(this.inertia) || Number(this.swingInertia) || 1.1);
                    const iWepProp = Math.max(180, wInProp * (wLenProp * 0.48) * (wLenProp * 0.48));
                    const iBodyProp = (typeof c.getBodyInertia === 'function') ? c.getBodyInertia() : 1827;
                    const inertiaRatio = Math.max(0.05, Math.min(1.5, iWepProp / Math.max(600, iBodyProp)));
                    const classScale = this.isAxe ? 1.0 : (this.isSword ? 0.35 : 0.55);
                    let relAng = this.angle - bodyAng;
                    while (relAng > Math.PI) relAng -= Math.PI * 2;
                    while (relAng < -Math.PI) relAng += Math.PI * 2;
                    // On right flank (sin > 0), +omega sweeps aft; on left flank (sin < 0), -omega sweeps aft
                    const aftSweepRate = Math.sin(relAng) * (this.swingAngVel || 0);
                    const fwdDv = aftSweepRate > 0 ? Math.min(10.0, aftSweepRate) * 26.0 * classScale * inertiaScaleGate * safeDt : 0;
                    const latSign = pullTau > 0 ? -1 : 1; // counter-drift opposite blade sweep torque
                    const latDv = latSign * Math.min(8.0, Math.abs(this.swingAngVel || 0)) * 10.0 * classScale * inertiaScaleGate * safeDt;
                    if (fwdDv > 0 || latDv !== 0) {
                        c.queueSwingPropulsion(fwdDv, latDv, inertiaRatio);
                    }
                }
            } else if (underContact || (this.wristPressure || 0) >= 0.15) {
                c._swingPropulsionBlocked = true;
            }
            this._pendingBodyPullTau = 0;
        }
    }


    class SwordWeapon extends WeaponItem {
        constructor(x = 0, y = 0) {
            super(x, y, 'sword');
            this.isSword = true;
        }
    }


    class AxeWeapon extends WeaponItem {
        constructor(x = 0, y = 0) {
            super(x, y, 'axe');
            this.isAxe = true;
        }
    }


    class ThrownWeaponItem extends WeaponItem {
        constructor(x = 0, y = 0, archetypeId = 'trident') {
            super(x, y, archetypeId);
            const arch = WEAPON_ARCHETYPES[archetypeId] || WEAPON_ARCHETYPES.trident;
            this.type = archetypeId.toUpperCase();
            this.isThrownWeapon = true;
            this.armorPenetrationSpeedThreshold = arch.armorPenetrationSpeedThreshold || 650;
            this.armorPenetrationChargeThreshold = arch.armorPenetrationChargeThreshold || 0.42;
            this.armorPenetrationDamageMult = arch.armorPenetrationDamageMult || 1.2;
            this.lastThrowSpeed = 0;
            this.lastThrowForce = 0;
            this.lastThrowerLevel = 1;
            this.hasPenetratedArmor = false;
            this._projHitWhales = new WeakSet();
            this._projHitSegVictims = new Array(64);
            this._projHitSegIndices = new Int16Array(64);
            this._projHitSegCount = 0;
            this._projDeflectMap = new WeakMap();
            this._scrapedObsSet = new Set();
            this._registeredInProjectileMgr = false;

            // Harpoon-style sticking state
            this.stuckTarget = null;
            this.stuckSegIndex = -1;
            this.stuckShield = null;
            this.stuckUb = 0.5;
            this.stuckLocalX = 0;
            this.stuckLocalY = 0;
            this.stuckRelAngle = 0;
            this.stuckNormalX = 0;
            this.stuckNormalY = 0;
            this.stuckTimer = 0;
            this.stuckTargetWasShield = false;
            this.stuckTargetWasObstacle = false;
            this.isLodgedInObstacle = false;
            this.lodgedObstacle = null;

            // Pre-allocated airborne ribbon trail ring buffer (tip, center, tail, angle)
            this._ttSlots = _SLASH_TRAIL_SLOTS;
            this._ttHead = 0;
            this._ttCount = 0;
            this._ttEmitAccum = 0;
            this._ttActive = false;
            this._ttIntensity = 0;
            this._ttMaxLife = 0.22;
            this._ttTipX = new Float32Array(_SLASH_TRAIL_SLOTS);
            this._ttTipY = new Float32Array(_SLASH_TRAIL_SLOTS);
            this._ttCenterX = new Float32Array(_SLASH_TRAIL_SLOTS);
            this._ttCenterY = new Float32Array(_SLASH_TRAIL_SLOTS);
            this._ttTailX = new Float32Array(_SLASH_TRAIL_SLOTS);
            this._ttTailY = new Float32Array(_SLASH_TRAIL_SLOTS);
            this._ttAngle = new Float32Array(_SLASH_TRAIL_SLOTS);
            this._ttAge = new Float32Array(_SLASH_TRAIL_SLOTS);
            this._ttInt = new Float32Array(_SLASH_TRAIL_SLOTS);
            this._ttAge.fill(99);
            this._flightBubbleAccum = 0;
        }

        _emitFlightBubbles(count, speed) {
            if (typeof bubbleParticles === 'undefined' || !Array.isArray(bubbleParticles)) return 0;
            const fnBubble = (typeof getPooledBubbleParticle === 'function')
                ? getPooledBubbleParticle
                : (typeof BubbleParticle === 'function' ? ((bx, by, bvx, bvy, imp) => new BubbleParticle(bx, by, bvx, bvy, imp)) : null);
            if (!fnBubble) return 0;
            const ux = Math.cos(this.angle || 0);
            const uy = Math.sin(this.angle || 0);
            const nx = -uy;
            const ny = ux;
            const wLen = this.worldLength || 90;
            const spdT = Math.max(0, Math.min(1, (speed - 220) / 1600));
            const impactMag = 55 + spdT * 95;
            for (let i = 0; i < count; i++) {
                // Distributed strictly along the tail end & shaft (-0.50 .. +0.20 of worldLength)
                const along = (-0.50 + Math.random() * 0.70) * wLen;
                const lat = (Math.random() - 0.5) * 8.0;
                const bx = this.x + ux * along + nx * lat;
                const by = this.y + uy * along + ny * lat;
                const bvx = -ux * (28 + Math.random() * 34 + spdT * 28) + nx * ((Math.random() - 0.5) * 26);
                const bvy = -uy * (28 + Math.random() * 34 + spdT * 28) + ny * ((Math.random() - 0.5) * 26) - (16 + Math.random() * 18);
                bubbleParticles.push(fnBubble(bx, by, bvx, bvy, impactMag));
            }
            return count;
        }

        clearFlightTrail() {
            this._ttHead = 0;
            this._ttCount = 0;
            this._ttEmitAccum = 0;
            this._ttActive = false;
            this._ttIntensity = 0;
            if (this._ttAge) this._ttAge.fill(99);
        }

        clearHitRecords() {
            this._projHitWhales = new WeakSet();
            this._projHitSegCount = 0;
            this._projDeflectMap = new WeakMap();
            if (this._scrapedObsSet) this._scrapedObsSet.clear();
        }

        hasHitSegment(victim, segIdx) {
            for (let i = 0; i < this._projHitSegCount; i++) {
                if (this._projHitSegVictims[i] === victim && this._projHitSegIndices[i] === segIdx) {
                    return true;
                }
            }
            return false;
        }

        markSegmentHit(victim, segIdx) {
            if (!victim) return;
            if (this.hasHitSegment(victim, segIdx)) return;
            if (this._projHitSegCount < this._projHitSegIndices.length) {
                this._projHitSegVictims[this._projHitSegCount] = victim;
                this._projHitSegIndices[this._projHitSegCount] = segIdx | 0;
                this._projHitSegCount++;
            }
        }

        canDeflectFromWeapon(weapon, cooldownSec = 0.14) {
            if (!weapon) return false;
            const last = this._projDeflectMap.get(weapon);
            if (last !== undefined && (_g._globalItemTime - last) < cooldownSec) return false;
            this._projDeflectMap.set(weapon, _g._globalItemTime);
            return true;
        }

        attachToTarget(target, segIndex, ub = 0.5, normalX = 0, normalY = 0, isShield = false) {
            if (!target) return false;
            this.stuckTarget = target;
            this.stuckTargetWasShield = Boolean(isShield);
            this.stuckTargetWasObstacle = false;
            this.isLodgedInObstacle = false;
            this.lodgedObstacle = null;
            this.stuckShield = isShield ? (target.heldShield || null) : null;
            this.stuckSegIndex = isShield ? -1 : Math.max(0, segIndex | 0);
            this.stuckUb = (typeof ub === 'number' && Number.isFinite(ub)) ? ub : 0.5;
            this.stuckNormalX = (typeof normalX === 'number' && Number.isFinite(normalX)) ? normalX : Math.cos(this.angle || 0);
            this.stuckNormalY = (typeof normalY === 'number' && Number.isFinite(normalY)) ? normalY : Math.sin(this.angle || 0);

            let refX = target.x || 0;
            let refY = target.y || 0;
            let refAng = target.angle || 0;
            if (isShield && this.stuckShield) {
                refX = this.stuckShield.x;
                refY = this.stuckShield.y;
                refAng = (typeof this.stuckShield.angle === 'number' && Number.isFinite(this.stuckShield.angle))
                    ? this.stuckShield.angle
                    : Math.atan2(this.stuckNormalY, this.stuckNormalX);
            } else {
                const nodes = (target.isSquid && target.mantleNodes && target.mantleNodes.length > 0) ? target.mantleNodes : target.nodes;
                if (nodes && nodes.length > 0) {
                    const idx = Math.max(0, Math.min(nodes.length - 1, this.stuckSegIndex));
                    this.stuckSegIndex = idx;
                    const nd = nodes[idx];
                    refX = nd.x;
                    refY = nd.y;
                    refAng = (typeof nd.angle === 'number' && Number.isFinite(nd.angle)) ? nd.angle : (target.angle || 0);
                }
            }

            // Store local offset in target node's rotated frame so the trident tracks & rotates cleanly
            const dx = this.x - refX;
            const dy = this.y - refY;
            const c = Math.cos(refAng);
            const s = Math.sin(refAng);
            this.stuckLocalX = dx * c + dy * s;
            this.stuckLocalY = -dx * s + dy * c;
            this.stuckRelAngle = (this.angle || 0) - refAng;

            this.stuckTimer = 1.0 + Math.random() * 1.0; // 1.0–2.0 s fall-off timer
            if (typeof this.cancelFall === 'function') this.cancelFall();
            this.state = 'stuck';
            this.vx = 0;
            this.vy = 0;
            this.angularVel = 0;
            this.targetFloorDepth = 0;
            this.floorDepth = 0;
            this.syncFloorDepth();
            this._unregisterFromProjectileMgr();
            return true;
        }

        attachToObstacle(obs, intoNormalX = 0, intoNormalY = 0) {
            if (!obs) return false;
            this.stuckTarget = obs;
            this.stuckTargetWasObstacle = true;
            this.stuckTargetWasShield = false;
            this.stuckShield = null;
            this.stuckSegIndex = -1;
            this.isLodgedInObstacle = true;
            this.lodgedObstacle = obs;
            this.stuckLocalX = this.x - (obs.x || 0);
            this.stuckLocalY = this.y - (obs.y || 0);
            this.stuckRelAngle = this.angle || 0;
            this.stuckNormalX = (typeof intoNormalX === 'number' && Number.isFinite(intoNormalX)) ? intoNormalX : Math.cos(this.angle || 0);
            this.stuckNormalY = (typeof intoNormalY === 'number' && Number.isFinite(intoNormalY)) ? intoNormalY : Math.sin(this.angle || 0);
            this.stuckTimer = 1.0 + Math.random() * 1.0; // 1.0–2.0 s lodge timer before popping loose
            if (typeof this.cancelFall === 'function') this.cancelFall();
            this.state = 'stuck';
            this.vx = 0;
            this.vy = 0;
            this.angularVel = 0;
            const ux = Math.cos(this.angle || 0);
            const uy = Math.sin(this.angle || 0);
            this.rootX = this.x - ux * this.worldLength * 0.5;
            this.rootY = this.y - uy * this.worldLength * 0.5;
            this.tipX = this.x + ux * this.worldLength * 0.5;
            this.tipY = this.y + uy * this.worldLength * 0.5;
            this.targetFloorDepth = 0;
            this.floorDepth = 0;
            this.syncFloorDepth();
            this._unregisterFromProjectileMgr();
            return true;
        }

        detachFromTarget() {
            const target = this.stuckTarget;
            const wasShield = this.stuckTargetWasShield;
            const shield = this.stuckShield;
            let tvx = 0;
            let tvy = 0;
            let tAngVel = 0;
            let rx = 0;
            let ry = 0;

            if (wasShield && shield) {
                tvx = (typeof shield.vx === 'number' && Number.isFinite(shield.vx)) ? shield.vx : (target ? (target.vx || 0) : 0);
                tvy = (typeof shield.vy === 'number' && Number.isFinite(shield.vy)) ? shield.vy : (target ? (target.vy || 0) : 0);
                tAngVel = (typeof shield.angularVel === 'number' && Number.isFinite(shield.angularVel))
                    ? shield.angularVel
                    : (target && Number.isFinite(target.angularVelocity) ? target.angularVelocity : 0);
                rx = this.x - (shield.x || 0);
                ry = this.y - (shield.y || 0);
            } else if (target) {
                const nodes = (target.isSquid && target.mantleNodes && target.mantleNodes.length > 0) ? target.mantleNodes : target.nodes;
                const nd = (nodes && nodes.length > 0 && this.stuckSegIndex >= 0 && this.stuckSegIndex < nodes.length)
                    ? nodes[this.stuckSegIndex]
                    : null;
                tvx = (nd && typeof nd.vx === 'number' && Number.isFinite(nd.vx)) ? nd.vx : (target.vx || 0);
                tvy = (nd && typeof nd.vy === 'number' && Number.isFinite(nd.vy)) ? nd.vy : (target.vy || 0);
                tAngVel = (target && Number.isFinite(target.bodyAngVel))
                    ? target.bodyAngVel
                    : ((target && Number.isFinite(target.angularVelocity)) ? target.angularVelocity : 0);
                rx = this.x - ((nd ? nd.x : target.x) || 0);
                ry = this.y - ((nd ? nd.y : target.y) || 0);
            }

            // Inherit target velocity + rotational tangential velocity + small outward ejection impulse
            const normLen = Math.hypot(this.stuckNormalX, this.stuckNormalY);
            const ejectNx = (normLen > 0.001) ? -(this.stuckNormalX / normLen) : -Math.cos(this.angle || 0);
            const ejectNy = (normLen > 0.001) ? -(this.stuckNormalY / normLen) : -Math.sin(this.angle || 0);
            const ejectSpeed = 115;

            this.vx = tvx - tAngVel * ry + ejectNx * ejectSpeed;
            this.vy = tvy + tAngVel * rx + ejectNy * ejectSpeed;
            this.angularVel = tAngVel * 0.65 + (Math.random() - 0.5) * 1.4;
            this.x += ejectNx * 6;
            this.y += ejectNy * 6;

            this.stuckTarget = null;
            this.stuckShield = null;
            this.stuckSegIndex = -1;
            this.stuckTargetWasShield = false;
            this.stuckTargetWasObstacle = false;
            this.isLodgedInObstacle = false;
            this.lodgedObstacle = null;
            this.stuckTimer = 0;

            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            if (typeof this.beginFall === 'function') this.beginFall();
            this.state = 'idle_world';
            this.targetFloorDepth = groundDepth;
            this.syncFloorDepth();
            this.thrower = null;
            this._unregisterFromProjectileMgr();
            const ux = Math.cos(this.angle || 0);
            const uy = Math.sin(this.angle || 0);
            this.rootX = this.x - ux * this.worldLength * 0.5;
            this.rootY = this.y - uy * this.worldLength * 0.5;
            this.tipX = this.x + ux * this.worldLength * 0.5;
            this.tipY = this.y + uy * this.worldLength * 0.5;
            return true;
        }

        deactivate() {
            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            if (typeof this.beginFall === 'function') this.beginFall();
            this.vx = 0;
            this.vy = 0;
            this.stuckTarget = null;
            this.stuckShield = null;
            this.stuckSegIndex = -1;
            this.stuckTargetWasShield = false;
            this.stuckTargetWasObstacle = false;
            this.isLodgedInObstacle = false;
            this.lodgedObstacle = null;
            this.stuckTimer = 0;
            this.state = 'idle_world';
            this.targetFloorDepth = groundDepth;
            this.syncFloorDepth();
            this.thrower = null;
            this._unregisterFromProjectileMgr();
        }

        _registerInProjectileMgr() {
            const pm = (typeof projectileManager !== 'undefined' && projectileManager)
                ? projectileManager
                : ((typeof globalThis !== 'undefined' && globalThis.projectileManager) ? globalThis.projectileManager : null);
            if (pm && typeof pm.register === 'function') {
                pm.register(this);
                this._registeredInProjectileMgr = true;
            }
        }

        _unregisterFromProjectileMgr() {
            const pm = (typeof projectileManager !== 'undefined' && projectileManager)
                ? projectileManager
                : ((typeof globalThis !== 'undefined' && globalThis.projectileManager) ? globalThis.projectileManager : null);
            if (pm && typeof pm.unregister === 'function' && this._registeredInProjectileMgr) {
                pm.unregister(this);
                this._registeredInProjectileMgr = false;
            }
        }

        beginCharge() {
            if (this.state === 'stuck') return false;
            return super.beginCharge();
        }

        cancelCharge() {
            return super.cancelCharge();
        }

        stepChargeState(dt, isHoldActive, cancelTriggered = false) {
            if (this.state === 'stuck') return;
            return super.stepChargeState(dt, isHoldActive, cancelTriggered);
        }

        releaseCharge(shouldLaunch = true) {
            if (this.state === 'stuck') return false;
            return super.releaseCharge(shouldLaunch);
        }

        launch() {
            if (!this.isCarried() || !this.carrier) return false;
            const carrier = this.carrier;
            const charge = Math.max(0, Math.min(1.0, this.spinCharge || 0));
            // Enforce throw stamina cost when throwing Trident (unless infinite dashes cheat)
            const hasCheat = Boolean(carrier.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes);
            if (!hasCheat && this.throwStaminaCost > 0) {
                if (typeof carrier.canUseStaminaAbility === 'function' && !carrier.canUseStaminaAbility()) {
                    return false;
                }
                if (typeof carrier.consumeStamina === 'function') {
                    carrier.consumeStamina(this.throwStaminaCost);
                }
            }
            this.lastThrowerLevel = Math.max(1, Math.min(20, Number(carrier.level) || 1));
            this.lastThrowCharge = charge;
            this.clearHitRecords();
            this.clearFlightTrail();
            this._flightBubbleAccum = 0;
            this.hasPenetratedArmor = false;
            this.stuckTarget = null;
            this.stuckShield = null;
            this.stuckSegIndex = -1;
            this.stuckTargetWasShield = false;
            this.stuckTargetWasObstacle = false;
            this.isLodgedInObstacle = false;
            this.lodgedObstacle = null;
            this.stuckTimer = 0;
            const ok = super.launch();
            if (ok && this.state === 'projectile') {
                this.lastThrowSpeed = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                this.lastThrowForce = this.lastThrowSpeed * (this.effectiveMass || this.baseMass || 1.0);
                this.angle = Math.atan2(this.vy, this.vx);
                this.angularVel = 0; // flight aligned cleanly along ballistic trajectory
                this.rootX = this.x - Math.cos(this.angle) * this.worldLength * 0.5;
                this.rootY = this.y - Math.sin(this.angle) * this.worldLength * 0.5;
                this.tipX = this.x + Math.cos(this.angle) * this.worldLength * 0.5;
                this.tipY = this.y + Math.sin(this.angle) * this.worldLength * 0.5;
                // Throw bubble burst: 2–5 bubbles scaled by throw speed
                const throwSpdT = Math.max(0, Math.min(1, (this.lastThrowSpeed - 350) / 1650));
                const throwBurst = Math.max(2, Math.min(5, Math.round(2 + throwSpdT * 2.4 + Math.random() * 0.8)));
                this._emitFlightBubbles(throwBurst, this.lastThrowSpeed);
                this._registerInProjectileMgr();
            }
            return ok;
        }

        updateTrail(dt) {
            super.updateTrail(dt);
            const ages = this._ttAge;
            if (!ages) return;
            const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
            const slots = this._ttSlots || _SLASH_TRAIL_SLOTS;
            const spd = Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0));
            const allowEmit = Boolean(this.state === 'projectile' && spd > 220);

            let targetInt = 0;
            if (allowEmit) {
                const raw = (spd - 220) / 1450;
                const clamped = raw < 0 ? 0 : (raw > 1 ? 1 : raw);
                targetInt = Math.pow(clamped, 0.80);
            }
            const rate = targetInt >= this._ttIntensity ? 18.0 : 8.5;
            this._ttIntensity += (targetInt - this._ttIntensity) * Math.min(1.0, rate * safeDt);
            if (this._ttIntensity < 0.01 && targetInt === 0) this._ttIntensity = 0;

            const lifeRef = Math.max(0.08, 0.08 + 0.18 * Math.max(this._ttIntensity, targetInt * 0.75));
            this._ttMaxLife = Math.max(this._ttMaxLife * Math.exp(-3.6 * safeDt), lifeRef);

            let liveCount = 0;
            for (let k = 0; k < this._ttCount; k++) {
                const idx = (this._ttHead - k + slots) % slots;
                const nextAge = ages[idx] + safeDt;
                ages[idx] = nextAge;
                if (nextAge < this._ttMaxLife) {
                    liveCount = k + 1;
                } else {
                    break;
                }
            }
            this._ttCount = liveCount;

            if (allowEmit && this._ttIntensity > 0.025) {
                this._ttEmitAccum += safeDt;
                if (this._ttCount === 0 || this._ttEmitAccum >= 0.010) {
                    this._ttEmitAccum = 0;
                    const nextHead = (this._ttHead + 1) % slots;
                    this._ttHead = nextHead;
                    const ux = Math.cos(this.angle || 0);
                    const uy = Math.sin(this.angle || 0);
                    const halfLen = (this.worldLength || 80) * 0.5;
                    this._ttTipX[nextHead] = Number.isFinite(this.tipX) ? this.tipX : (this.x + ux * halfLen);
                    this._ttTipY[nextHead] = Number.isFinite(this.tipY) ? this.tipY : (this.y + uy * halfLen);
                    this._ttCenterX[nextHead] = this.x;
                    this._ttCenterY[nextHead] = this.y;
                    this._ttTailX[nextHead] = Number.isFinite(this.rootX) ? this.rootX : (this.x - ux * halfLen);
                    this._ttTailY[nextHead] = Number.isFinite(this.rootY) ? this.rootY : (this.y - uy * halfLen);
                    this._ttAngle[nextHead] = this.angle || 0;
                    ages[nextHead] = 0;
                    this._ttInt[nextHead] = this._ttIntensity;
                    if (this._ttCount < slots) this._ttCount++;
                }
            } else {
                this._ttEmitAccum = 0;
            }
            this._ttActive = this._ttCount >= 2;
        }

        _updateStuckState(safeDt) {
            const target = this.stuckTarget;
            if (!target || target.isDead) {
                this.detachFromTarget();
                return;
            }
            if (this.stuckTargetWasObstacle) {
                this.stuckTimer -= safeDt;
                if (this.stuckTimer <= 0) {
                    this.detachFromTarget();
                    return;
                }
                this.x = (target.x || 0) + this.stuckLocalX;
                this.y = (target.y || 0) + this.stuckLocalY;
                this.angle = this.stuckRelAngle;
            } else if (this.stuckTargetWasShield) {
                const shd = this.stuckShield;
                if (!shd || shd.isBroken || shd.isDead || target.heldShield !== shd) {
                    this.detachFromTarget();
                    return;
                }
                this.stuckTimer -= safeDt;
                if (this.stuckTimer <= 0) {
                    this.detachFromTarget();
                    return;
                }
                const refAng = (typeof shd.angle === 'number' && Number.isFinite(shd.angle))
                    ? shd.angle
                    : Math.atan2(this.stuckNormalY, this.stuckNormalX);
                const c = Math.cos(refAng);
                const s = Math.sin(refAng);
                this.x = shd.x + this.stuckLocalX * c - this.stuckLocalY * s;
                this.y = shd.y + this.stuckLocalX * s + this.stuckLocalY * c;
                this.angle = refAng + this.stuckRelAngle;
            } else {
                const nodes = (target.isSquid && target.mantleNodes && target.mantleNodes.length > 0) ? target.mantleNodes : target.nodes;
                if (!nodes || nodes.length === 0 || this.stuckSegIndex < 0 || this.stuckSegIndex >= nodes.length) {
                    this.detachFromTarget();
                    return;
                }
                this.stuckTimer -= safeDt;
                if (this.stuckTimer <= 0) {
                    this.detachFromTarget();
                    return;
                }
                const nd = nodes[this.stuckSegIndex];
                const refAng = (typeof nd.angle === 'number' && Number.isFinite(nd.angle)) ? nd.angle : (target.angle || 0);
                const c = Math.cos(refAng);
                const s = Math.sin(refAng);
                this.x = nd.x + this.stuckLocalX * c - this.stuckLocalY * s;
                this.y = nd.y + this.stuckLocalX * s + this.stuckLocalY * c;
                this.angle = refAng + this.stuckRelAngle;
            }
            const ux = Math.cos(this.angle || 0);
            const uy = Math.sin(this.angle || 0);
            this.rootX = this.x - ux * this.worldLength * 0.5;
            this.rootY = this.y - uy * this.worldLength * 0.5;
            this.tipX = this.x + ux * this.worldLength * 0.5;
            this.tipY = this.y + uy * this.worldLength * 0.5;
            this.floorDepth = 0;
            this.targetFloorDepth = 0;
            this.syncFloorDepth();
            this.updateInk(safeDt);
            this.updateTrail(safeDt);
        }

        update(dt, optObstacles) {
            const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
            if (this.state === 'stuck') {
                this._updateStuckState(safeDt);
                return;
            }
            // When registered in ProjectileManager, ballistic flight update (and trail) is driven by projectiles.js
            if (this.state === 'projectile') {
                if (this._registeredInProjectileMgr && optObstacles === undefined) {
                    if (this.selfGraceTimer > 0) this.selfGraceTimer = Math.max(0, this.selfGraceTimer - safeDt);
                    this.updateInk(safeDt);
                    return;
                }
                if (this.selfGraceTimer > 0) this.selfGraceTimer = Math.max(0, this.selfGraceTimer - safeDt);
                this.updateProjectile(safeDt);
                this._updateSiltFX(safeDt);
                this.updateInk(safeDt);
                return;
            }
            super.update(dt);
        }

        updateProjectile(dt) {
            const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
            const drag = Math.exp(-0.85 * safeDt);
            this.vx *= drag;
            this.vy *= drag;
            this.x += this.vx * safeDt;
            this.y += this.vy * safeDt;
            const spd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
            if (Math.abs(this.angularVel || 0) > 0.05) {
                this.angle += this.angularVel * safeDt;
                this.angularVel *= Math.exp(-2.8 * safeDt);
            } else if (spd > 20) {
                this.angle = Math.atan2(this.vy, this.vx);
            }
            this._clampToArenaBounds(0.45);
            const ux = Math.cos(this.angle || 0);
            const uy = Math.sin(this.angle || 0);
            this.rootX = this.x - ux * this.worldLength * 0.5;
            this.rootY = this.y - uy * this.worldLength * 0.5;
            this.tipX = this.x + ux * this.worldLength * 0.5;
            this.tipY = this.y + uy * this.worldLength * 0.5;
            this.syncFloorDepth();
            this.updateTrail(safeDt);

            // In-flight bubble stream: 1–2 bubbles every 0.1–0.3s (faster flight -> more bubbles & higher frequency)
            if (this.state === 'projectile' && spd > 60) {
                const fSpdT = Math.max(0, Math.min(1, (spd - 220) / 1600));
                const bubbleInterval = 0.30 - 0.20 * fSpdT; // 0.30s slow -> 0.10s fast
                this._flightBubbleAccum = (this._flightBubbleAccum || 0) + safeDt;
                if (this._flightBubbleAccum >= bubbleInterval) {
                    this._flightBubbleAccum -= bubbleInterval;
                    const emitCount = (fSpdT >= 0.50 || (fSpdT > 0.15 && Math.random() < fSpdT)) ? 2 : 1;
                    this._emitFlightBubbles(emitCount, spd);
                }
            }

            if (spd <= ITEM_STOP_SPEED) {
                this.deactivate();
            }
        }
    }


    class TridentWeapon extends ThrownWeaponItem {
        constructor(x = 0, y = 0) {
            super(x, y, 'trident');
            this.isTrident = true;
            this.type = 'TRIDENT';
            this.durability = 100;
            this.maxDurability = 100;
        }
    }


    // Share internals across @grabbable submodules
    _g._weaponLineScratch = _weaponLineScratch;
    _g._flailAnchorScratch = _flailAnchorScratch;
    _g._wristSlackOutScratch = _wristSlackOutScratch;
    _g.getWeaponSegmentLine = getWeaponSegmentLine;
    _g.WeaponItem = WeaponItem;
    _g.SwordWeapon = SwordWeapon;
    _g.AxeWeapon = AxeWeapon;
    _g.ThrownWeaponItem = ThrownWeaponItem;
    _g.TridentWeapon = TridentWeapon;

    // Public global exports
    root.getWeaponSegmentLine = getWeaponSegmentLine;
    root.WeaponItem = WeaponItem;
    root.SwordWeapon = SwordWeapon;
    root.AxeWeapon = AxeWeapon;
    root.TridentWeapon = TridentWeapon;

    return {
        getWeaponSegmentLine,
        WeaponItem,
        SwordWeapon,
        AxeWeapon,
        TridentWeapon
    };
}));
