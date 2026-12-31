let _ragLastD60 = -1;
let _ragElecP = 0.35;
let _ragSparkP = 0.45;
let _ragLimbDamp = 0.90;
let _ragLastDragKey = -1;
let _ragWaterDrag = 1.0;
class SeveredPart {
    constructor(nodes, color, initialVel, angularSpin, hasHead = false, hasTail = false, tuskLength = 41.99, baseWidth = 27.8, isRobo = false, isMothership = false, aiRole = '', segmentDist = 10.9, isPlayer = false, preassignedGib = null, visualVariant = null, hasFins = false, isHeadshot = false, finNodeIndex = undefined) {
        this.color = color;
        this.life = ragdollLifetimeSetting;
        this.hasHead = hasHead;
        this.hasTail = hasTail;
        this.isHeadshot = Boolean(isHeadshot);
        this.hasFins = Boolean(hasFins);
        const _defaultFinIdx = (typeof finSegmentIndex !== 'undefined') ? Math.max(0, Math.round(finSegmentIndex)) : 2;
        this.finNodeIndex = (finNodeIndex !== undefined) ? finNodeIndex : (this.hasHead ? _defaultFinIdx : 1);
        this.flippers = (this.hasFins && visualVariant && visualVariant.flippers) ? {
            left: visualVariant.flippers.left ? { ...visualVariant.flippers.left, regrowAnim: 1.0, damageFlash: 0.0 } : null,
            right: visualVariant.flippers.right ? { ...visualVariant.flippers.right, regrowAnim: 1.0, damageFlash: 0.0 } : null
        } : null;
        this.damagedCutIndex = (visualVariant && typeof visualVariant.damagedCutIndex === 'number' && visualVariant.damagedCutIndex >= 0 && visualVariant.damagedCutIndex < nodes.length)
            ? visualVariant.damagedCutIndex
            : null;
        const _cloneRagdollArmorSlot = (a) => {
            if (!a || !(a.hp > 0)) return null;
            const maxHp = (typeof a.maxHp === 'number' && Number.isFinite(a.maxHp) && a.maxHp > 0) ? a.maxHp : 100;
            const hp = Math.max(0, Math.min(maxHp, a.hp));
            const srcSlotInk = (a.inkSlot && a.inkSlot.active) ? a.inkSlot : null;
            return {
                hp,
                maxHp,
                wearRatio: Math.max(0, Math.min(1, 1 - hp / maxHp)),
                damageFlash: 0,
                seed: (typeof a.seed === 'number' && Number.isFinite(a.seed)) ? a.seed : 0,
                inkSlot: srcSlotInk ? {
                    active: true,
                    holdTimer: srcSlotInk.holdTimer,
                    dissolveTimer: srcSlotInk.dissolveTimer,
                    variant: srcSlotInk.variant || 0,
                    seed: srcSlotInk.seed || 0,
                    angleOffset: srcSlotInk.angleOffset || 0,
                    slideDir: srcSlotInk.slideDir || 1,
                    bleedSpawned: true,
                    bleedEmittedCount: 6
                } : null
            };
        };
        const _srcFlipArmor = (this.hasFins && visualVariant && visualVariant.flipperArmor) ? visualVariant.flipperArmor : null;
        const _clonedFlipL = _srcFlipArmor ? _cloneRagdollArmorSlot(_srcFlipArmor.left) : null;
        const _clonedFlipR = _srcFlipArmor ? _cloneRagdollArmorSlot(_srcFlipArmor.right) : null;
        this.flipperArmor = (_clonedFlipL || _clonedFlipR) ? { left: _clonedFlipL, right: _clonedFlipR } : null;
        this.segmentArmor = null;
        this.hasArmor = false;
        this.isArmored = false;
        this.armor = 0;
        this._hasActiveArmorInk = false;
        this.finAngleLeft = (visualVariant && typeof visualVariant.finAngleLeft === 'number') ? visualVariant.finAngleLeft : 1.57;
        this.finAngleRight = (visualVariant && typeof visualVariant.finAngleRight === 'number') ? visualVariant.finAngleRight : 1.57;
        this.finVelLeft = (visualVariant && typeof visualVariant.finVelLeft === 'number') ? visualVariant.finVelLeft : 0;
        this.finVelRight = (visualVariant && typeof visualVariant.finVelRight === 'number') ? visualVariant.finVelRight : 0;
        const _explicitNoTusk = Boolean(visualVariant && visualVariant.hasTusk === false);
        const _rawTuskLength = (typeof tuskLength === 'number' && Number.isFinite(tuskLength)) ? tuskLength : 0;
        this.hasTusk = Boolean(!_explicitNoTusk && _rawTuskLength > 0);
        this.tuskLength = this.hasTusk ? _rawTuskLength : 0;
        this.baseWidth = baseWidth;
        this.isRobo = isRobo;
        this.isMothership = isMothership;
        this.aiRole = aiRole;
        this.angularVel = ((typeof angularSpin === 'number' && Number.isFinite(angularSpin)) ? angularSpin : (Math.random() - 0.5) * 4.0) * ragdollSpinSetting;
        this.segmentDist = segmentDist || (isMothership ? 14.0 : 10.9);
        this.bleedTimer = bloodDurationSetting;
        this.bleedEmitInterval = 0;
        this.electricTimer = electricLifetimeSetting * 2.0;
        this.isPlayer = isPlayer;
        this.visualVariant = visualVariant;
        const isZombiePart = Boolean(visualVariant && visualVariant.isZombie);
        this.isZombie = isZombiePart;
        this.wasInjured = Boolean(visualVariant && (visualVariant.wasInjured || visualVariant.isHurt || (typeof visualVariant.isInjured === 'boolean' ? visualVariant.isInjured : false)));
        this.tuskDecalDisplayLevel = visualVariant && visualVariant.tuskDecalDisplayLevel !== undefined ? visualVariant.tuskDecalDisplayLevel : 0;
        this.tuskStainColors = visualVariant && visualVariant.tuskStainColors ? [...visualVariant.tuskStainColors] : [];
        this.latestPlasteredColor = visualVariant && visualVariant.latestPlasteredColor ? visualVariant.latestPlasteredColor : null;
        this.jerseyNumber = (visualVariant && visualVariant.jerseyNumber !== undefined) ? visualVariant.jerseyNumber : null;
        this.jerseyTeam = (visualVariant && visualVariant.jerseyTeam !== undefined) ? visualVariant.jerseyTeam : null;
        this.gibProfile = preassignedGib || generateGibProfile(isRobo, isMothership, this.color, isZombiePart);
        this.backGibProfile = (!this.hasHead && !this.hasTail && typeof generateGibProfile === 'function')
            ? generateGibProfile(isRobo, isMothership, this.color, isZombiePart)
            : null;
        this.mouthBubbleTimer = this.hasHead ? deathBubbleDuration : 0;
        this.mouthBubbleAccum = 0;
        this.isMineralFragment = false;
        this.isEquipmentDebris = Boolean(visualVariant && visualVariant.isEquipmentDebris);
        this.pinnedToWhale = null;
        this.pinnedTimer = 0;
        this.sinkElevation = 1.0;
        this.floorDepth = 0; // Unified depth-illusion coordinate (0 = newly severed at play plane, 40 = settled on seabed)
        this.fallDuration = Math.max(0.6, Math.min(3.2, this.life * 0.35));
        this.sinkSpeed = 1.0 / this.fallDuration;
        this.hasHitFloor = false;
        this.deathFaceVariant = (visualVariant && visualVariant.deathFaceVariant !== undefined) ? visualVariant.deathFaceVariant : Math.floor(Math.random() * 4); // 0: Classic X-eyes, 1: Lifeless dilated, 2: Drooping lifeless dome, 3: Closed curved slits
        this.xpOrbCount = 0;
        this.transformTimer = 0.85;
        this.hasBurstIntoOrbs = false;
        this.isDematerializing = false;
        this.dematerializeDuration = 1.0;
        this.dematerializeTimer = 1.0;
        this.dematerializePulsePhase = 0;
        this.isDodgeballCorpse = false;
        this.hasPermanentDaze = false;
        this.dazeValueAtDeath = (this.hasHead && visualVariant && typeof visualVariant.dazeValueAtDeath === 'number') ? Math.max(0, Math.min(100, visualVariant.dazeValueAtDeath)) : 0;
        this.dazeEyeClosure = (this.hasHead && visualVariant && typeof visualVariant.dazeEyeClosure === 'number') ? Math.max(0, Math.min(1, visualVariant.dazeEyeClosure)) : (this.dazeValueAtDeath >= 80 ? 1.0 : (this.dazeValueAtDeath <= 30 ? 0.0 : (this.dazeValueAtDeath - 30.0) / 50.0));
        this.hasDazedEyes = Boolean(this.hasHead && visualVariant && (visualVariant.hasDazedEyes || this.dazeValueAtDeath >= 30 || this.dazeEyeClosure > 0.01));
        this.isSwimmingToWall = false;
        this.hitstopFrames = 0;
        this.isGettingUp = false;
        this.getUpElapsed = 0;
        this.getUpDuration = 0.55;
        this._getUpStartElev = 0;
        this.hasReachedBackWall = false;
        this.swimToWallElapsed = 0;
        this.swimFadeTimer = 0;
        this.swimClampLimitX = 0;
        this._swimLockedY = 0;
        this._swimAngle = 0;
        this.corpseAlpha = 1.0;
        this._swimPhase = Math.random() * Math.PI * 2;
        this.isFishRagdoll = false;
        this.isCrabRagdoll = false;
        this.isCrabBody = false;
        this.isCrabLeg = false;
        this.crabColor = null;
        this.crabSize = 12;
        this.intactLegs = null;
        this.palette = null;
        this.ownerWhale = null;
        this.ownerName = null;
        this.ownerTagText = null;
        this.chargeMeter = 0;
        this.maxCharges = 0;
        this.team = 0;
        this._bbMinX = 0;
        this._bbMaxX = 0;
        this._bbMinY = 0;
        this._bbMaxY = 0;
        this._hadPieceSep = false;
        this.inkedSegments = [];
        this._hasActiveInk = false;
        this.isInked = false;

        this.isFlipperRagdoll = Boolean(visualVariant && visualVariant.isFlipperRagdoll);
        const hadSingleNodeTailShift = Boolean(nodes.length === 1 && this.hasTail);
        if (nodes.length === 1 && !this.isFlipperRagdoll && !this.isEquipmentDebris) {
            const n0 = nodes[0];
            const ang = n0.angle || 0;
            if (this.hasTail) {
                // When a single tail node is severed, the cut occurred in front of n0 (+cos(ang)).
                // Synthesize a front connection node so n0 remains the tail (nodes[nodes.length - 1]).
                nodes.unshift({
                    x: n0.x + Math.cos(ang) * this.segmentDist,
                    y: n0.y + Math.sin(ang) * this.segmentDist,
                    radius: Math.max(8.0, n0.radius * 1.25),
                    angle: ang,
                    vx: initialVel.x,
                    vy: initialVel.y
                });
            } else {
                nodes.push({
                    x: n0.x - Math.cos(ang) * this.segmentDist,
                    y: n0.y - Math.sin(ang) * this.segmentDist,
                    radius: Math.max(7, n0.radius * 0.8),
                    angle: ang,
                    vx: initialVel.x,
                    vy: initialVel.y
                });
            }
        }

        this.angle = nodes[0] ? (nodes[0].angle || 0) : 0;
        if (hadSingleNodeTailShift && this.hasFins && !this.isFlipperRagdoll && typeof this.finNodeIndex === 'number') {
            // Single-node tail unshift moved original n0 from index 0 to index 1.
            this.finNodeIndex += 1;
        }
        if (this.hasFins && !this.isFlipperRagdoll && (typeof this.finNodeIndex !== 'number' || !Number.isFinite(this.finNodeIndex) || this.finNodeIndex < 0 || this.finNodeIndex >= nodes.length)) {
            this.hasFins = false;
            this.finNodeIndex = -1;
            this.flippers = null;
            this.flipperArmor = null;
        }
        const randVx = (Math.random() - 0.5) * 24;
        const randVy = (Math.random() - 0.5) * 24;
        this.nodes = nodes.map(n => {
            const maxHp = (typeof n.maxHp === 'number' && n.maxHp > 0) ? n.maxHp : 100;
            const hp = (typeof n.hp === 'number' && Number.isFinite(n.hp)) ? Math.max(0, Math.min(maxHp, n.hp)) : maxHp;
            return {
                x: n.x,
                y: n.y,
                vx: initialVel.x + randVx,
                vy: initialVel.y + randVy,
                radius: n.radius,
                angle: n.angle !== undefined ? n.angle : this.angle,
                hp,
                maxHp,
                regrowAnim: 1.0,
                damageFlash: 0.0
            };
        });
        if (this.hasHead && this.nodes.length >= 2) {
            this.nodes[0].radius = Math.min(this.nodes[0].radius, this.nodes[1].radius);
        }

        const srcInk = (visualVariant && visualVariant.inkedSegments) ? visualVariant.inkedSegments : null;
        if (srcInk && srcInk.length > 0 && this.nodes.length > 0) {
            const slotOffset = hadSingleNodeTailShift ? 1 : 0;
            for (let i = 0; i < this.nodes.length; i++) {
                const srcIdx = i - slotOffset;
                const s = (srcIdx >= 0 && srcIdx < srcInk.length) ? srcInk[srcIdx] : null;
                if (s && s.active) {
                    this.inkedSegments.push({
                        active: true,
                        holdTimer: s.holdTimer,
                        dissolveTimer: s.dissolveTimer,
                        variant: s.variant || 0,
                        seed: s.seed || 0,
                        angleOffset: s.angleOffset || 0,
                        slideDir: s.slideDir || 1,
                        bleedSpawned: true
                    });
                    this._hasActiveInk = true;
                } else {
                    this.inkedSegments.push({
                        active: false,
                        holdTimer: 0,
                        dissolveTimer: 0,
                        variant: 0,
                        seed: 0,
                        angleOffset: 0,
                        slideDir: 1,
                        bleedSpawned: true
                    });
                }
            }
            this.isInked = Boolean(this.hasHead && this.inkedSegments[0] && this.inkedSegments[0].active);
        }

        let _armHpSum = 0;
        let _armActiveCount = 0;
        let _armHasInk = false;
        if (_clonedFlipL) {
            _armHpSum += _clonedFlipL.hp;
            _armActiveCount++;
            if (_clonedFlipL.inkSlot && _clonedFlipL.inkSlot.active) _armHasInk = true;
        }
        if (_clonedFlipR) {
            _armHpSum += _clonedFlipR.hp;
            _armActiveCount++;
            if (_clonedFlipR.inkSlot && _clonedFlipR.inkSlot.active) _armHasInk = true;
        }
        const srcSegArmor = (visualVariant && Array.isArray(visualVariant.segmentArmor)) ? visualVariant.segmentArmor : null;
        if (srcSegArmor && srcSegArmor.length > 0 && this.nodes.length > 0) {
            const slotOffset = hadSingleNodeTailShift ? 1 : 0;
            const segArr = [];
            let anySegArmor = false;
            for (let i = 0; i < this.nodes.length; i++) {
                const srcIdx = i - slotOffset;
                const clonedSlot = (srcIdx >= 0 && srcIdx < srcSegArmor.length) ? _cloneRagdollArmorSlot(srcSegArmor[srcIdx]) : null;
                segArr.push(clonedSlot);
                if (clonedSlot) {
                    _armHpSum += clonedSlot.hp;
                    _armActiveCount++;
                    if (clonedSlot.inkSlot && clonedSlot.inkSlot.active) _armHasInk = true;
                    anySegArmor = true;
                }
            }
            if (anySegArmor) this.segmentArmor = segArr;
        }
        this.hasArmor = _armActiveCount > 0;
        this.isArmored = this.hasArmor;
        this.armor = this.hasArmor ? (_armHpSum / _armActiveCount) : 0;
        this._hasActiveArmorInk = _armHasInk;
    }

    get x() {
        return (this.nodes && this.nodes[0]) ? this.nodes[0].x : 0;
    }

    set x(val) {
        if (!this.nodes || this.nodes.length === 0) return;
        const dx = val - this.nodes[0].x;
        for (let i = 0; i < this.nodes.length; i++) {
            this.nodes[i].x += dx;
        }
    }

    get y() {
        return (this.nodes && this.nodes[0]) ? this.nodes[0].y : 0;
    }

    set y(val) {
        if (!this.nodes || this.nodes.length === 0) return;
        const dy = val - this.nodes[0].y;
        for (let i = 0; i < this.nodes.length; i++) {
            this.nodes[i].y += dy;
        }
    }

    get vx() {
        return (this.nodes && this.nodes[0]) ? (this.nodes[0].vx || 0) : 0;
    }

    get vy() {
        return (this.nodes && this.nodes[0]) ? (this.nodes[0].vy || 0) : 0;
    }

    /**
     * Passive hydrodynamic spring-damper flipper physics matching living whales:
     * reacts to linear water flow (forward/reverse sweep), rotational spin (angularVel drag),
     * and relaxes smoothly to neutral 90° (1.57 rad) when drifting to a stop.
     */
    updateFinPhysics(dt) {
        if (!this.hasFins || this.isMineralFragment || this.isFishRagdoll || this.isCrabRagdoll || this.isSquidRagdoll) return;
        if (!this.nodes || this.nodes.length === 0 || !(dt > 0)) return;

        const rawFIdx = this.finNodeIndex !== undefined ? this.finNodeIndex : 1;
        if (rawFIdx < 0 || rawFIdx >= this.nodes.length) return;
        const fIdx = rawFIdx;
        const fNode = this.nodes[fIdx] || this.nodes[0];
        const prevNode = fIdx > 0 ? this.nodes[fIdx - 1] : null;
        const bodyAng = (prevNode && fNode)
            ? Math.atan2(prevNode.y - fNode.y, prevNode.x - fNode.x)
            : (fNode.angle !== undefined ? fNode.angle : (this.angle || 0));

        const fvx = fNode.vx || 0;
        const fvy = fNode.vy || 0;
        const curSpd = Math.hypot(fvx, fvy);
        const speedRatio = Math.min(1.0, curSpd / 550);

        const dashAngleRad = ((typeof finDashAngleDeg !== 'undefined' ? finDashAngleDeg : 45) * Math.PI) / 180;
        const retractAngleRad = ((typeof finRetractAngleDeg !== 'undefined' ? finRetractAngleDeg : 135) * Math.PI) / 180;
        const useFluidDrag = (typeof finFluidDragEnabled === 'undefined') || finFluidDragEnabled;

        let baseAngle = 1.57;
        if (useFluidDrag && curSpd > 1e-3) {
            const fwdSpd = fvx * Math.cos(bodyAng) + fvy * Math.sin(bodyAng);
            const flowDir = Math.max(-1.0, Math.min(1.0, fwdSpd / curSpd));
            if (flowDir >= 0) {
                baseAngle = 1.57 - (speedRatio * flowDir) * (1.57 - dashAngleRad);
            } else {
                baseAngle = 1.57 + (speedRatio * -flowDir) * (retractAngleRad - 1.57);
            }
        }

        // Rotational drag: inside flipper sweeps toward flank, outside flipper trails/flares outward
        const turnDrag = useFluidDrag
            ? Math.max(-0.45, Math.min(0.45, (this.angularVel || 0) * 0.08))
            : 0;
        const targetL = baseAngle + turnDrag;
        const targetR = baseAngle - turnDrag;

        // Limp, buoyant spring-damper integration (matching living whale [0.44, 2.70] clamps)
        const springK = 65;
        const dampingK = 11;
        const subSteps = Math.max(1, Math.ceil(dt / 0.016));
        const subDt = dt / subSteps;
        for (let s = 0; s < subSteps; s++) {
            this.finVelLeft = (this.finVelLeft || 0) + (targetL - (this.finAngleLeft !== undefined ? this.finAngleLeft : 1.57)) * springK * subDt - (this.finVelLeft || 0) * dampingK * subDt;
            this.finAngleLeft = (this.finAngleLeft !== undefined ? this.finAngleLeft : 1.57) + this.finVelLeft * subDt;

            this.finVelRight = (this.finVelRight || 0) + (targetR - (this.finAngleRight !== undefined ? this.finAngleRight : 1.57)) * springK * subDt - (this.finVelRight || 0) * dampingK * subDt;
            this.finAngleRight = (this.finAngleRight !== undefined ? this.finAngleRight : 1.57) + this.finVelRight * subDt;
        }

        this.finAngleLeft = Math.max(0.44, Math.min(2.70, this.finAngleLeft));
        this.finAngleRight = Math.max(0.44, Math.min(2.70, this.finAngleRight));
    }

    _solveAdjacentDistances(segDist, blendVel) {
        const count = this.nodes.length;
        for (let i = 1; i < count; i++) {
            const prev = this.nodes[i - 1];
            const curr = this.nodes[i];
            const dx = curr.x - prev.x;
            const dy = curr.y - prev.y;
            const d = Math.hypot(dx, dy);
            if (d > 0.0001) {
                const diff = (d - segDist) / d;
                const offsetX = dx * diff * 0.5;
                const offsetY = dy * diff * 0.5;
                if (this.pinnedTimer > 0 && i === 1) {
                    curr.x -= offsetX * 2;
                    curr.y -= offsetY * 2;
                } else {
                    prev.x += offsetX;
                    prev.y += offsetY;
                    curr.x -= offsetX;
                    curr.y -= offsetY;
                }
                if (blendVel) {
                    const avgVx = (prev.vx + curr.vx) * 0.5;
                    const avgVy = (prev.vy + curr.vy) * 0.5;
                    prev.vx = prev.vx * 0.8 + avgVx * 0.2;
                    prev.vy = prev.vy * 0.8 + avgVy * 0.2;
                    curr.vx = curr.vx * 0.8 + avgVx * 0.2;
                    curr.vy = curr.vy * 0.8 + avgVy * 0.2;
                }
            }
        }
    }

    solveConstraints() {
        const count = this.nodes.length;
        if (count < 2) return;
        const passes = Math.max(1, advRagdollConstraintIters);
        const segDist = this.segmentDist || 10.9;

        // Only maintain adjacent segment link distances — do not force-straighten bends
        // or self-separate non-adjacent segments, so ragdolls rest naturally without readjusting/spinning.
        for (let iter = 0; iter < passes; iter++) {
            this._solveAdjacentDistances(segDist, iter === 0);
        }

        if (this.pinnedTimer > 0 && this.pinnedToWhale && !this.pinnedToWhale.isDead && this.nodes.length > 0) {
            const tusk = (typeof this.pinnedToWhale.getTuskLine === 'function') ? this.pinnedToWhale.getTuskLine() : null;
            if (tusk && !tusk.isDummy) {
                const impaleX = tusk.rootX + (tusk.tipX - tusk.rootX) * 0.85;
                const impaleY = tusk.rootY + (tusk.tipY - tusk.rootY) * 0.85;
                this.nodes[0].x = impaleX;
                this.nodes[0].y = impaleY;
                this.nodes[0].vx = this.pinnedToWhale.vx;
                this.nodes[0].vy = this.pinnedToWhale.vy;
            } else {
                this.pinnedTimer = 0;
                this.pinnedToWhale = null;
            }
        }

        for (let i = 0; i < count; i++) {
            if (i === 0) {
                this.nodes[0].angle = Math.atan2(this.nodes[0].y - this.nodes[1].y, this.nodes[0].x - this.nodes[1].x);
            } else {
                this.nodes[i].angle = Math.atan2(this.nodes[i - 1].y - this.nodes[i].y, this.nodes[i - 1].x - this.nodes[i].x);
            }
        }
        this.angle = this.nodes[0].angle;
    }

    burstIntoXpOrbs() {
        if (this.hasBurstIntoOrbs) return;
        this.hasBurstIntoOrbs = true;
        this.life = 0;
        if (typeof spawnRagdollBurstXpOrbs === 'function' && this.nodes && this.nodes.length > 0) {
            const count = (typeof this.xpOrbCount === 'number') ? this.xpOrbCount : 2;
            if (count > 0) {
                spawnRagdollBurstXpOrbs(this.nodes, count);
            }
        }
    }

    update(dt) {
        if (this.hasBurstIntoOrbs) return;
        if (this.hitstopFrames > 0) {
            this.hitstopFrames--;
            return;
        }

        if (this.isSwimmingToWall) {
            this.updateDodgeballSwimExit(dt);
            return;
        }

        // When the global ragdoll timer has finished, play the dematerialization animation into XP
        if (this.isDematerializing) {
            this.dematerializeTimer -= dt;
            this.dematerializePulsePhase += 28.0 * dt;

            // Soft drift and jitter while dissolving
            for (let i = 0; i < this.nodes.length; i++) {
                const n = this.nodes[i];
                n.vx = (n.vx || 0) * 0.92;
                n.vy = (n.vy || 0) * 0.92;
                n.x += n.vx * dt + (Math.random() - 0.5) * 1.5;
                n.y += n.vy * dt + (Math.random() - 0.5) * 1.5;
            }

            if (this.dematerializeTimer <= 0) {
                this.burstIntoXpOrbs();
                return;
            }
            return;
        }

        // Global ragdoll timer countdown
        this.life -= dt;
        if (this.isEquipmentDebris) {
            const fadeDur = this.fadeDuration || 0.85;
            this.corpseAlpha = (this.life < fadeDur) ? Math.max(0, this.life / fadeDur) : 1.0;
        }
        if (this.life <= 0) {
            if (this.pinnedTimer <= 0) {
                if (this.isEquipmentDebris) {
                    this.hasBurstIntoOrbs = true;
                    this.life = 0;
                    return;
                }
                if (this.isDodgeballCorpse) {
                    this.startDodgeballSwimExit();
                    return;
                }
                this.isDematerializing = true;
                this.dematerializeTimer = this.dematerializeDuration;
                this.dematerializePulsePhase = 0;
                return;
            }
        }

        // Impalement handling: when victim was headshotted, victim intact ragdoll remains stuck to killer's tusk for 0.5 seconds
        if (this.pinnedTimer > 0 && this.pinnedToWhale) {
            if (!this.pinnedToWhale.isDead) {
                this.pinnedTimer -= dt;
                this.sinkElevation = 1.0;
                this.floorDepth = 0;
                const tusk = (typeof this.pinnedToWhale.getTuskLine === 'function') ? this.pinnedToWhale.getTuskLine() : null;
                if (tusk && !tusk.isDummy && this.nodes.length > 0) {
                    const impaleX = tusk.rootX + (tusk.tipX - tusk.rootX) * 0.85;
                    const impaleY = tusk.rootY + (tusk.tipY - tusk.rootY) * 0.85;
                    this.nodes[0].x = impaleX;
                    this.nodes[0].y = impaleY;
                    this.nodes[0].vx = this.pinnedToWhale.vx;
                    this.nodes[0].vy = this.pinnedToWhale.vy;
                    this.angularVel *= 0.5;
                } else {
                    this.pinnedTimer = 0;
                    this.pinnedToWhale = null;
                }
                if (this.pinnedTimer <= 0) {
                    this.pinnedTimer = 0;
                    this.pinnedToWhale = null;
                }
            } else {
                this.pinnedTimer = 0;
                this.pinnedToWhale = null;
            }
        }

        // Ragdoll sinks down towards lake floor; when shadow reaches floor, kick up mud & silt
        if (!this.hasHitFloor) {
            this.sinkElevation -= this.sinkSpeed * dt;
            if (this.sinkElevation <= 0) {
                this.sinkElevation = 0;
                this.floorDepth = 40;
                this.hasHitFloor = true;
                if (siltDisturbanceEnabled && siltTriggerRagdollFloor && this.nodes.length > 0) {
                    const hitNode = this.nodes[0];
                    const puffCount = (this.isMineralFragment || this.isEquipmentDebris) ? Math.max(1, Math.floor(siltAmount * 0.25)) : Math.max(2, Math.floor(siltAmount * 0.40));
                    spawnSiltBurst(hitNode.x, hitNode.y, puffCount, null, Math.PI * 2, 0.9);
                    if (this.nodes.length > 2) {
                        const midNode = this.nodes[Math.floor(this.nodes.length / 2)];
                        spawnSiltBurst(midNode.x, midNode.y, Math.max(1, Math.floor(siltAmount * 0.25)), null, Math.PI * 2, 0.7);
                    }
                }
            } else {
                this.floorDepth = Math.max(0, Math.min(40, (1.0 - this.sinkElevation) * 40));
            }
        }

        // Dead narwhal head emits steady stream of bubbles from blowhole for 3 seconds (organic only, robots don't have blowhole bubbles, mineral fragments don't have blowhole bubbles, fauna doesn't have blowhole bubbles)
        if (!this.isMineralFragment && !this.isEquipmentDebris && !this.isFlipperRagdoll && !this.isFishRagdoll && !this.isCrabRagdoll && !this.isSquidRagdoll && this.hasHead && !this.isRobo && !this.isMothership && deathBubblesEnabled && this.mouthBubbleTimer > 0 && this.nodes.length > 0) {
            this.mouthBubbleTimer -= dt;
            this.mouthBubbleAccum = (this.mouthBubbleAccum || 0) + dt;
            const deathInterval = 1 / Math.max(0.5, deathBubbleFrequency);
            if (this.mouthBubbleAccum >= deathInterval) {
                this.mouthBubbleAccum -= deathInterval;
                const head = this.nodes[0];
                const n1 = this.nodes[1] || head;
                const bhX = head.x * 0.65 + n1.x * 0.35;
                const bhY = head.y * 0.65 + n1.y * 0.35;
                const bhAng = (this.nodes.length >= 2) ? Math.atan2(head.y - n1.y, head.x - n1.x) : this.angle;
                const bSpd = 10 + Math.random() * 20;
                bubbleParticles.push(new BubbleParticle(
                    bhX + (Math.random() - 0.5) * 4,
                    bhY + (Math.random() - 0.5) * 4,
                    Math.cos(bhAng) * bSpd + (head.vx || 0) * 0.15 + (Math.random() - 0.5) * 15,
                    -clashBubbleRiseSpeed * (0.5 + Math.random() * 0.45) + (head.vy || 0) * 0.15,
                    0
                ));
            }
        }

        if (!this.isMineralFragment && !this.isEquipmentDebris && electricEffectEnabled && (this.isRobo || this.isMothership) && this.electricTimer > 0 && this.nodes.length > 0) {
            this.electricTimer -= dt;
            const d60 = (dt || 0.016) * 60;
            const woundNode = (this.isHeadshot || !this.hasHead) ? this.nodes[0] : this.nodes[this.nodes.length - 1];
            if (d60 !== _ragLastD60) {
                _ragLastD60 = d60;
                _ragElecP = 1 - Math.pow(0.65, d60);
                _ragSparkP = 1 - Math.pow(0.55, d60);
                _ragLimbDamp = Math.pow(0.90, d60);
            }
            if (Math.random() < _ragElecP) {
                const zap = (typeof getPooledElectricZap === 'function')
                    ? getPooledElectricZap(
                        woundNode.x + (Math.random() - 0.5) * woundNode.radius,
                        woundNode.y + (Math.random() - 0.5) * woundNode.radius,
                        (Math.random() - 0.5) * 70,
                        (Math.random() - 0.5) * 70
                    )
                    : new ElectricZap(
                        woundNode.x + (Math.random() - 0.5) * woundNode.radius,
                        woundNode.y + (Math.random() - 0.5) * woundNode.radius,
                        (Math.random() - 0.5) * 70,
                        (Math.random() - 0.5) * 70
                    );
                electricSparks.push(zap);
                // Dead robo head ragdoll segments play electric sfx, but dead robo segments not attached to a head remain quiet
                if (this.hasHead && typeof sfx !== 'undefined' && sfx && typeof sfx.playElectricZapAt === 'function') {
                    sfx.playElectricZapAt(woundNode.x, woundNode.y, 0.35);
                }
            }
            if (this.isHeadshot && this.isRobo && Math.random() < _ragSparkP) {
                const spd = 30 + Math.random() * 90;
                const ang = Math.random() * Math.PI * 2;
                const col = Math.random() < 0.70 ? '#facc15' : '#38bdf8';
                const fnSpark = (typeof getPooledSpark === 'function') ? getPooledSpark : (x, y, vx, vy, c) => new Spark(x, y, vx, vy, c);
                if (typeof particles !== 'undefined' && particles) {
                    particles.push(fnSpark(
                        woundNode.x + (Math.random() - 0.5) * woundNode.radius,
                        woundNode.y + (Math.random() - 0.5) * woundNode.radius,
                        Math.cos(ang) * (spd / 60) + (woundNode.vx || 0) * 0.15,
                        Math.sin(ang) * (spd / 60) + (woundNode.vy || 0) * 0.15,
                        col
                    ));
                }
            }
        }

        const bleedRateLimit = this.isMothership ? 0.16 : 0.08;
        if (!this.isMineralFragment && !this.isEquipmentDebris && bloodyEffectEnabled && this.bleedTimer > 0 && this.nodes.length > 0) {
            this.bleedTimer -= dt;
            this.bleedEmitInterval += dt;
            if (this.bleedEmitInterval >= bleedRateLimit) {
                this.bleedEmitInterval = 0;
                const woundNode = (this.isHeadshot || !this.hasHead) ? this.nodes[0] : this.nodes[this.nodes.length - 1];
                const baseCount = Math.max(1, Math.floor(bloodAmountSetting * 0.12));
                let count = this.isMothership ? Math.max(1, Math.floor(baseCount * 0.5)) : baseCount;
                if (this.isFishRagdoll || this.isCrabRagdoll) {
                    // Fauna emits half as many blood particles (halved again)
                    count = Math.max(1, Math.round(baseCount * 0.125));
                    if (Math.random() < 0.50) count = 0;
                }
                const bloodColor = (this.isRobo || this.isMothership) ? '#171717' : this.color;
                for (let k = 0; k < count; k++) {
                    const spd = 20 + Math.random() * 70;
                    const ang = Math.random() * Math.PI * 2;
                    bloodDroplets.push(new BloodDroplet(
                        woundNode.x + (Math.random() - 0.5) * woundNode.radius,
                        woundNode.y + (Math.random() - 0.5) * woundNode.radius,
                        Math.cos(ang) * spd + (woundNode.vx || 0) * 0.3,
                        Math.sin(ang) * spd + (woundNode.vy || 0) * 0.3,
                        bloodColor
                    ));
                }
            }
        }

        const isWhaleRagdoll = (!this.isMineralFragment && !this.isEquipmentDebris && !this.isFlipperRagdoll && !this.isFishRagdoll && !this.isCrabRagdoll && !this.isSquidRagdoll);
        // Match living whale water drag parity: Math.exp(-globalFriction * dt * 42)
        const dragKey = dt * globalFriction;
        if (dragKey !== _ragLastDragKey) {
            _ragLastDragKey = dragKey;
            _ragWaterDrag = Math.exp(-dragKey * 42);
        }
        const waterDrag = _ragWaterDrag;
        const whaleSpeedCap = (isWhaleRagdoll && typeof advSpeedCap !== 'undefined')
            ? (advSpeedCap * (typeof globalBaseSpeed !== 'undefined' ? globalBaseSpeed : 1.0))
            : Infinity;
        const boundPad = isWhaleRagdoll ? ((this.baseWidth || 28) + 5) : 15;
        const wallBounce = isWhaleRagdoll ? 0.5 : 0.6;

        const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));

        const nCount = this.nodes.length;
        let subSteps = 1;
        if (nCount >= 2 && dt > 0) {
            let minVx = this.nodes[0].vx || 0, maxVx = minVx;
            let minVy = this.nodes[0].vy || 0, maxVy = minVy;
            for (let i = 1; i < nCount; i++) {
                const vx = this.nodes[i].vx || 0;
                const vy = this.nodes[i].vy || 0;
                if (vx < minVx) minVx = vx;
                if (vx > maxVx) maxVx = vx;
                if (vy < minVy) minVy = vy;
                if (vy > maxVy) maxVy = vy;
            }
            const relStep = Math.hypot(maxVx - minVx, maxVy - minVy) * dt;
            const maxAllowedStep = (this.segmentDist || 10.9) * 0.45;
            if (relStep > maxAllowedStep && maxAllowedStep > 0.01) {
                subSteps = Math.min(6, Math.ceil(relStep / maxAllowedStep));
            }
        }
        const subDt = dt / subSteps;
        this._hitObstacle = false;

        for (let step = 0; step < subSteps; step++) {
            let hitObsThisStep = false;
            for (let i = 0; i < nCount; i++) {
                const n = this.nodes[i];
                n.x += n.vx * subDt;
                n.y += n.vy * subDt;

                if (obstacles.length > 0) {
                    const candObs = (typeof getNearbyObstacles === 'function') ? getNearbyObstacles(n.x, n.y, n.radius + 60) : obstacles;
                    for (let oi = 0; oi < candObs.length; oi++) {
                        const hit = candObs[oi].resolveCircleCollision(n.x, n.y, n.radius);
                        if (hit) {
                            n.x += hit.nx * hit.overlap;
                            n.y += hit.ny * hit.overlap;
                            const dot = n.vx * hit.nx + n.vy * hit.ny;
                            if (dot < 0) {
                                n.vx = (n.vx - 1.15 * dot * hit.nx) * 0.8;
                                n.vy = (n.vy - 1.15 * dot * hit.ny) * 0.8;
                            }
                            hitObsThisStep = true;
                            this._hitObstacle = true;
                        }
                    }
                }

                if (typeof isCircularArenaMode === 'function' && isCircularArenaMode() && typeof clampPointToCircularArena === 'function') {
                    if (clampPointToCircularArena(n.x, n.y, n.vx, n.vy, boundPad, wallBounce, arenaW, arenaH)) {
                        n.x = _circularArenaHitScratch.x;
                        n.y = _circularArenaHitScratch.y;
                        n.vx = _circularArenaHitScratch.vx;
                        n.vy = _circularArenaHitScratch.vy;
                    }
                } else {
                    if (n.x < boundPad) { n.x = boundPad; n.vx = Math.abs(n.vx) * wallBounce; }
                    if (n.x > arenaW - boundPad) { n.x = arenaW - boundPad; n.vx = -Math.abs(n.vx) * wallBounce; }
                    if (n.y < boundPad) { n.y = boundPad; n.vy = Math.abs(n.vy) * wallBounce; }
                    if (n.y > arenaH - boundPad) { n.y = arenaH - boundPad; n.vy = -Math.abs(n.vy) * wallBounce; }
                }
            }

            if (nCount > 0 && !hitObsThisStep && this.angularVel !== 0) {
                let cx = 0, cy = 0;
                for (let i = 0; i < nCount; i++) {
                    cx += this.nodes[i].x;
                    cy += this.nodes[i].y;
                }
                cx /= nCount;
                cy /= nCount;

                const rot = this.angularVel * subDt;
                const cos = Math.cos(rot);
                const sin = Math.sin(rot);

                for (let i = 0; i < nCount; i++) {
                    const n = this.nodes[i];
                    const rx = n.x - cx;
                    const ry = n.y - cy;
                    n.x = cx + (rx * cos - ry * sin);
                    n.y = cy + (rx * sin + ry * cos);
                }
            }

            this.solveConstraints();
        }

        for (let i = 0; i < nCount; i++) {
            const node = this.nodes[i];
            node.vx *= waterDrag;
            node.vy *= waterDrag;
            if (isWhaleRagdoll && Number.isFinite(whaleSpeedCap)) {
                const spd = Math.hypot(node.vx, node.vy);
                if (spd > whaleSpeedCap) {
                    const inv = whaleSpeedCap / spd;
                    node.vx *= inv;
                    node.vy *= inv;
                }
            }
        }
        if (nCount > 0) {
            if (this._hitObstacle) {
                this.angularVel *= 0.88;
            }
            this.angularVel *= waterDrag;
            if (isWhaleRagdoll && this.hasFins) {
                this.updateFinPhysics(dt);
            }
            if (this.isFlipperRagdoll || this.isEquipmentDebris) {
                this.angle = (this.angle || 0) + (this.angularVel || 0) * dt;
                this.x = this.nodes[0].x;
                this.y = this.nodes[0].y;
            }
            if (this.isSquidRagdoll) {
                if (nCount >= 2) {
                    this.angle = Math.atan2(this.nodes[0].y - this.nodes[1].y, this.nodes[0].x - this.nodes[1].x);
                } else {
                    this.angle += this.angularVel * dt;
                }
                if (this.isSquidBody) {
                    const head = this.nodes[0];
                    const ld60 = (dt || 0.016) * 60;
        if (ld60 !== _ragLastD60) {
            _ragLastD60 = ld60;
            _ragElecP = 1 - Math.pow(0.65, ld60);
            _ragSparkP = 1 - Math.pow(0.55, ld60);
            _ragLimbDamp = Math.pow(0.90, ld60);
        }
        const limbDamp = _ragLimbDamp;
                    const updateDeadLimbGroup = (limbList) => {
                        if (!limbList) return;
                        for (let l = 0; l < limbList.length; l++) {
                            const limb = limbList[l];
                            const segs = limb.segments;
                            if (!segs || segs.length === 0) continue;
                            const mountWorldAng = this.angle + limb.mountAngle;
                            let prevX = head.x + Math.cos(mountWorldAng) * limb.mountDist;
                            let prevY = head.y + Math.sin(mountWorldAng) * limb.mountDist;
                            for (let s = 0; s < segs.length; s++) {
                                const seg = segs[s];
                                seg.vx = (seg.vx || 0) * limbDamp;
                                seg.vy = (seg.vy || 0) * limbDamp;
                                seg.x += seg.vx * dt;
                                seg.y += seg.vy * dt;
                                const dx = seg.x - prevX;
                                const dy = seg.y - prevY;
                                const d = Math.hypot(dx, dy);
                                const targetLen = seg.segLen || 9.5;
                                if (d > 0.0001) {
                                    const invD = 1.0 / d;
                                    seg.x = prevX + dx * invD * targetLen;
                                    seg.y = prevY + dy * invD * targetLen;
                                    seg.angle = Math.atan2(seg.y - prevY, seg.x - prevX);
                                } else {
                                    seg.x = prevX + Math.cos(mountWorldAng) * targetLen;
                                    seg.y = prevY + Math.sin(mountWorldAng) * targetLen;
                                    seg.angle = mountWorldAng;
                                }
                                prevX = seg.x;
                                prevY = seg.y;
                            }
                        }
                    };
                    updateDeadLimbGroup(this.squidArms);
                    updateDeadLimbGroup(this.squidTentacles);
                }
            }
        }
        if (this.isDodgeballCorpse) {
            this._clampCorpseToStadiumBorders(arenaW, arenaH);
        }

        // Spring-physics for severed angler stalks
        if (ragdollKeepCosmeticsEnabled && this.visualVariant && this.hasHead) {
            const head = this.nodes[0];
            const refNode = this.nodes[Math.min(this.nodes.length - 1, 1)] || head;
            const backAng = (this.nodes.length > 1) ? Math.atan2(refNode.y - head.y, refNode.x - head.x) : (this.angle + Math.PI);

            if (this.isRobo && this.visualVariant.hasAngler && this.visualVariant.anglerNodes) {
                const aNodes = this.visualVariant.anglerNodes;
                aNodes[0].x = head.x + Math.cos(backAng) * (head.radius * 0.25);
                aNodes[0].y = head.y + Math.sin(backAng) * (head.radius * 0.25);
                const segLen = 9.0;
                for (let i = 1; i < aNodes.length; i++) {
                    const prev = aNodes[i - 1];
                    const curr = aNodes[i];
                    curr.x += (curr.vx || 0) * dt;
                    curr.y += (curr.vy || 0) * dt;
                    curr.vx = (curr.vx || 0) * 0.86;
                    curr.vy = (curr.vy || 0) * 0.86;

                    const spineRef = this.nodes[Math.min(this.nodes.length - 1, i)] || refNode;
                    curr.vx += (spineRef.x - curr.x) * 18 * dt;
                    curr.vy += (spineRef.y - curr.y) * 18 * dt;

                    const dx = curr.x - prev.x;
                    const dy = curr.y - prev.y;
                    const d = Math.hypot(dx, dy);
                    if (d > 0.001) {
                        const diff = (d - segLen) / d;
                        curr.x -= dx * diff * 0.88;
                        curr.y -= dy * diff * 0.88;
                    }
                }
            } else if (this.isMothership && this.visualVariant.mothershipAntennaNodes) {
                const mNodes = this.visualVariant.mothershipAntennaNodes;
                mNodes[0].x = head.x + Math.cos(backAng) * (head.radius * 0.28);
                mNodes[0].y = head.y + Math.sin(backAng) * (head.radius * 0.28);
                const segLen = 15.0;
                for (let i = 1; i < mNodes.length; i++) {
                    const prev = mNodes[i - 1];
                    const curr = mNodes[i];
                    curr.x += (curr.vx || 0) * dt;
                    curr.y += (curr.vy || 0) * dt;
                    curr.vx = (curr.vx || 0) * 0.86;
                    curr.vy = (curr.vy || 0) * 0.86;

                    const spineRef = this.nodes[Math.min(this.nodes.length - 1, i + 1)] || refNode;
                    curr.vx += (spineRef.x - curr.x) * 16 * dt;
                    curr.vy += (spineRef.y - curr.y) * 16 * dt;

                    const dx = curr.x - prev.x;
                    const dy = curr.y - prev.y;
                    const d = Math.hypot(dx, dy);
                    if (d > 0.001) {
                        const diff = (d - segLen) / d;
                        curr.x -= dx * diff * 0.88;
                        curr.y -= dy * diff * 0.88;
                    }
                }
            }
        }
    }

}

const _eligibleRagdollPiecesScratch = [];

/**
 * Resolve soft minimum separation between two ragdoll nodes so segments overlap at most slightly.
 */
function _separateRagdollNodes(na, nb, minDist, relax, velDamp, lockA, lockB, fallbackAng) {
    const dx = nb.x - na.x;
    if (Math.abs(dx) >= minDist) return false;
    const dy = nb.y - na.y;
    if (Math.abs(dy) >= minDist) return false;
    const d2 = dx * dx + dy * dy;
    if (d2 >= minDist * minDist) return false;

    let nx, ny, d;
    if (d2 > 0.0001) {
        d = Math.sqrt(d2);
        nx = dx / d;
        ny = dy / d;
    } else {
        d = 0;
        nx = Math.cos(fallbackAng);
        ny = Math.sin(fallbackAng);
    }

    const push = (minDist - d) * relax;
    if (lockA) {
        nb.x += nx * push;
        nb.y += ny * push;
    } else if (lockB) {
        na.x -= nx * push;
        na.y -= ny * push;
    } else {
        const halfPush = push * 0.5;
        na.x -= nx * halfPush;
        na.y -= ny * halfPush;
        nb.x += nx * halfPush;
        nb.y += ny * halfPush;
    }

    const rvx = (nb.vx || 0) - (na.vx || 0);
    const rvy = (nb.vy || 0) - (na.vy || 0);
    const closing = rvx * nx + rvy * ny;
    if (closing < 0) {
        if (lockA) {
            nb.vx = (nb.vx || 0) - closing * (velDamp * 2) * nx;
            nb.vy = (nb.vy || 0) - closing * (velDamp * 2) * ny;
        } else if (lockB) {
            na.vx = (na.vx || 0) + closing * (velDamp * 2) * nx;
            na.vy = (na.vy || 0) + closing * (velDamp * 2) * ny;
        } else {
            const dv = closing * velDamp;
            na.vx = (na.vx || 0) + dv * nx;
            na.vy = (na.vy || 0) + dv * ny;
            nb.vx = (nb.vx || 0) - dv * nx;
            nb.vy = (nb.vy || 0) - dv * ny;
        }
    }
    return true;
}

/**
 * Gently separates distinct ragdoll pieces so severed body parts and fallen corpses
 * allow at most slight (~22%) segment overlap instead of stacking deeply on top of each other.
 */
function resolveRagdollPieceCollisions(piecesList) {
    const list = piecesList || (typeof ragdollPieces !== 'undefined' ? ragdollPieces : null);
    if (!list || list.length < 2) return;

    const eligible = _eligibleRagdollPiecesScratch;
    eligible.length = 0;

    for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (!p || p.hasBurstIntoOrbs || p.isDematerializing || p.isSwimmingToWall || p.isMineralFragment || p.isEquipmentDebris) continue;
        if (p.life <= 0 || !p.nodes || p.nodes.length === 0) continue;

        let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
        for (let nIdx = 0; nIdx < p.nodes.length; nIdx++) {
            const n = p.nodes[nIdx];
            const pad = (n.radius || 14) + 2;
            if (n.x - pad < minX) minX = n.x - pad;
            if (n.x + pad > maxX) maxX = n.x + pad;
            if (n.y - pad < minY) minY = n.y - pad;
            if (n.y + pad > maxY) maxY = n.y + pad;
        }
        p._bbMinX = minX;
        p._bbMaxX = maxX;
        p._bbMinY = minY;
        p._bbMaxY = maxY;
        p._hadPieceSep = false;
        eligible.push(p);
    }

    const eCount = eligible.length;
    if (eCount < 2) return;

    const overlapScale = 0.42;
    const maxPushPerPair = 1.6;
    for (let aIdx = 0; aIdx < eCount - 1; aIdx++) {
        const pa = eligible[aIdx];
        const lockA = (pa.pinnedTimer > 0) || Boolean(pa._hitObstacle);
        for (let bIdx = aIdx + 1; bIdx < eCount; bIdx++) {
            const pb = eligible[bIdx];
            if (pa._bbMaxX < pb._bbMinX || pa._bbMinX > pb._bbMaxX || pa._bbMaxY < pb._bbMinY || pa._bbMinY > pb._bbMaxY) continue;
            const lockB = (pb.pinnedTimer > 0) || Boolean(pb._hitObstacle);
            if (lockA && lockB) continue;

            const nodesA = pa.nodes;
            const nodesB = pb.nodes;
            let bestOverlap = 0;
            let bestNx = 0;
            let bestNy = 0;
            let found = false;

            for (let i = 0; i < nodesA.length; i++) {
                const na = nodesA[i];
                const ra = na.radius || 14;
                for (let j = 0; j < nodesB.length; j++) {
                    const nb = nodesB[j];
                    const minDist = (ra + (nb.radius || 14)) * overlapScale;
                    const dx = nb.x - na.x;
                    if (Math.abs(dx) >= minDist) continue;
                    const dy = nb.y - na.y;
                    if (Math.abs(dy) >= minDist) continue;
                    const d2 = dx * dx + dy * dy;
                    if (d2 >= minDist * minDist) continue;

                    let nx, ny, d;
                    if (d2 > 0.0001) {
                        d = Math.sqrt(d2);
                        nx = dx / d;
                        ny = dy / d;
                    } else {
                        const fallbackAng = aIdx * 1.7 + bIdx * 2.3 + i * 0.5;
                        d = 0;
                        nx = Math.cos(fallbackAng);
                        ny = Math.sin(fallbackAng);
                    }
                    const ov = minDist - d;
                    if (ov > bestOverlap) {
                        bestOverlap = ov;
                        bestNx = nx;
                        bestNy = ny;
                        found = true;
                    }
                }
            }

            if (!found || bestOverlap <= 0.001) continue;

            // Rigid per-piece separation prevents asymmetric single-node torque whip/spin on newly severed halves.
            const push = Math.min(maxPushPerPair, bestOverlap * 0.16);
            if (lockA) {
                for (let j = 0; j < nodesB.length; j++) {
                    nodesB[j].x += bestNx * push;
                    nodesB[j].y += bestNy * push;
                }
                pb._bbMinX += bestNx * push; pb._bbMaxX += bestNx * push;
                pb._bbMinY += bestNy * push; pb._bbMaxY += bestNy * push;
            } else if (lockB) {
                for (let i = 0; i < nodesA.length; i++) {
                    nodesA[i].x -= bestNx * push;
                    nodesA[i].y -= bestNy * push;
                }
                pa._bbMinX -= bestNx * push; pa._bbMaxX -= bestNx * push;
                pa._bbMinY -= bestNy * push; pa._bbMaxY -= bestNy * push;
            } else {
                const halfPush = push * 0.5;
                for (let i = 0; i < nodesA.length; i++) {
                    nodesA[i].x -= bestNx * halfPush;
                    nodesA[i].y -= bestNy * halfPush;
                }
                for (let j = 0; j < nodesB.length; j++) {
                    nodesB[j].x += bestNx * halfPush;
                    nodesB[j].y += bestNy * halfPush;
                }
                pa._bbMinX -= bestNx * halfPush; pa._bbMaxX -= bestNx * halfPush;
                pa._bbMinY -= bestNy * halfPush; pa._bbMaxY -= bestNy * halfPush;
                pb._bbMinX += bestNx * halfPush; pb._bbMaxX += bestNx * halfPush;
                pb._bbMinY += bestNy * halfPush; pb._bbMaxY += bestNy * halfPush;
            }

            // Uniform closing-velocity damping along contact normal (no single-node velocity torque spike)
            let avx = 0, avy = 0, bvx = 0, bvy = 0;
            for (let i = 0; i < nodesA.length; i++) { avx += (nodesA[i].vx || 0); avy += (nodesA[i].vy || 0); }
            for (let j = 0; j < nodesB.length; j++) { bvx += (nodesB[j].vx || 0); bvy += (nodesB[j].vy || 0); }
            const invA = 1 / nodesA.length;
            const invB = 1 / nodesB.length;
            const closing = ((bvx * invB) - (avx * invA)) * bestNx + ((bvy * invB) - (avy * invA)) * bestNy;
            if (closing < 0) {
                const dv = closing * 0.12;
                if (lockA) {
                    const dv2 = dv * 2;
                    for (let j = 0; j < nodesB.length; j++) {
                        nodesB[j].vx = (nodesB[j].vx || 0) - dv2 * bestNx;
                        nodesB[j].vy = (nodesB[j].vy || 0) - dv2 * bestNy;
                    }
                } else if (lockB) {
                    const dv2 = dv * 2;
                    for (let i = 0; i < nodesA.length; i++) {
                        nodesA[i].vx = (nodesA[i].vx || 0) + dv2 * bestNx;
                        nodesA[i].vy = (nodesA[i].vy || 0) + dv2 * bestNy;
                    }
                } else {
                    for (let i = 0; i < nodesA.length; i++) {
                        nodesA[i].vx = (nodesA[i].vx || 0) + dv * bestNx;
                        nodesA[i].vy = (nodesA[i].vy || 0) + dv * bestNy;
                    }
                    for (let j = 0; j < nodesB.length; j++) {
                        nodesB[j].vx = (nodesB[j].vx || 0) - dv * bestNx;
                        nodesB[j].vy = (nodesB[j].vy || 0) - dv * bestNy;
                    }
                }
            }
            if (!lockA) pa._hadPieceSep = true;
            if (!lockB) pb._hadPieceSep = true;
        }
    }

    const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
    const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
    for (let i = 0; i < eCount; i++) {
        const p = eligible[i];
        if (!p._hadPieceSep) continue;
        p._hadPieceSep = false;
        if (typeof p.solveConstraints === 'function') p.solveConstraints();
        if (p.isDodgeballCorpse && typeof p._clampCorpseToStadiumBorders === 'function') {
            p._clampCorpseToStadiumBorders(arenaW, arenaH);
        } else {
            for (let nIdx = 0; nIdx < p.nodes.length; nIdx++) {
                const n = p.nodes[nIdx];
                if (typeof isCircularArenaMode === 'function' && isCircularArenaMode() && typeof clampPointToCircularArena === 'function') {
                    if (clampPointToCircularArena(n.x, n.y, 0, 0, 15, 0.0, arenaW, arenaH)) {
                        n.x = _circularArenaHitScratch.x;
                        n.y = _circularArenaHitScratch.y;
                    }
                } else {
                    if (n.x < 15) n.x = 15;
                    else if (n.x > arenaW - 15) n.x = arenaW - 15;
                    if (n.y < 15) n.y = 15;
                    else if (n.y > arenaH - 15) n.y = arenaH - 15;
                }
            }
        }
    }
    eligible.length = 0;
}
