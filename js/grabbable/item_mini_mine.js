/**
 * js/grabbable/item_mini_mine.js
 * MiniMine throwable hazard item & registration.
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
        MINI_MINE_FUSE_SEC,
        MINI_MINE_POWER_SCALE,
        MINI_MINE_BASE_RADIUS,
        ITEM_STOP_SPEED,
        ITEM_DEPTH_SINK_RATE,
        MINI_MINE_YELLOW_SPEED_THRESHOLD,
        _chainAnchorScratch,
        _createShortVerletChain,
        registerGrabbableItemType,
        spawnGrabbableItem,
        GrabbableItem
    } = _g;

    class MiniMine extends GrabbableItem {
        constructor(x = 0, y = 0) {
            super(x, y, { typeId: 'mini_mine', category: 'throwable', radius: MINI_MINE_BASE_RADIUS, angle: 0.0 });
            this.powerScale = MINI_MINE_POWER_SCALE;
            this.fuseDuration = MINI_MINE_FUSE_SEC;
            this.fuseTimer = 0.0;
            this.isArmed = false;
            this.isExploded = false;
            this.hasRecessedProng = false;
            this.pulseFactor = 0.0;
            this.prevVx = 0;
            this.prevVy = 0;

            // 6 animated contact prongs matching the concept sketch silhouette
            this.prongs = [
                { angle: -2.52, baseLen: 9.2, isFace: false, recess: 0, recessVel: 0, stiffness: 190, damping: 14.0, isTriggered: false }, // top-left
                { angle:  2.42, baseLen: 9.0, isFace: false, recess: 0, recessVel: 0, stiffness: 205, damping: 15.0, isTriggered: false }, // bottom-left
                { angle:  0.04, baseLen: 9.4, isFace: false, recess: 0, recessVel: 0, stiffness: 185, damping: 13.5, isTriggered: false }, // right
                { angle:  1.72, baseLen: 6.2, isFace: false, recess: 0, recessVel: 0, stiffness: 195, damping: 14.5, isTriggered: false }, // bottom stub
                { angle: -0.62, baseLen: 6.4, isFace: true,  recess: 0, recessVel: 0, stiffness: 215, damping: 16.0, isTriggered: false }, // upper-right face prong
                { angle:  0.66, baseLen: 5.8, isFace: true,  recess: 0, recessVel: 0, stiffness: 200, damping: 15.0, isTriggered: false }  // lower-right face prong
            ];

            // Instant zero-WASM Verlet short chain (5 nodes = 4 chunky legible interlocking links + ring)
            this.chainSegLen = 4.6;
            this.chain = _createShortVerletChain(5, this.chainSegLen);
            const anchor = this._getChainAnchor(_chainAnchorScratch);
            this.chain.resetChain(anchor.x, anchor.y, 0.72, 0.69, this.chainSegLen);
        }

        isFastMoving() {
            if (this.isCarried()) return false;
            return Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0)) >= MINI_MINE_YELLOW_SPEED_THRESHOLD;
        }

        _getChainAnchor(out) {
            const chainAng = this.angle + 1.02;
            out.x = this.x + Math.cos(chainAng) * (this.radius * 0.90);
            out.y = this.y + Math.sin(chainAng) * (this.radius * 0.90);
            return out;
        }

        recessProngAndArm(hitAngle) {
            if (this.isExploded) return -1;
            let bestIdx = 0;
            let bestDiff = Infinity;
            for (let i = 0; i < this.prongs.length; i++) {
                const pAng = this.angle + this.prongs[i].angle;
                const diff = Math.abs(Math.atan2(Math.sin(pAng - hitAngle), Math.cos(pAng - hitAngle)));
                if (diff < bestDiff) {
                    bestDiff = diff;
                    bestIdx = i;
                }
            }
            const pr = this.prongs[bestIdx];
            pr.recess = 0.78;
            pr.recessVel = 0;
            pr.isTriggered = true;
            this.hasRecessedProng = true;

            if (!this.isArmed) {
                if (typeof this.beginFall === 'function') this.beginFall();
                this.isArmed = true;
                this.state = 'armed';
                this.fuseTimer = this.fuseDuration;
                this.pulseFactor = 1.0;
                if (typeof sfx !== 'undefined' && sfx && typeof sfx.playNavalMineArm === 'function') {
                    sfx.playNavalMineArm(this.x, this.y);
                }
            }
            return bestIdx;
        }

        _updateProngSprings(dt) {
            const invDt = 1.0 / Math.max(0.008, dt);
            const accX = (this.vx - this.prevVx) * invDt;
            const accY = (this.vy - this.prevVy) * invDt;
            this.prevVx = this.vx;
            this.prevVy = this.vy;

            for (let i = 0; i < this.prongs.length; i++) {
                const pr = this.prongs[i];
                const target = pr.isTriggered ? 0.78 : 0.0;
                const worldAng = this.angle + pr.angle;
                const accProj = (accX * Math.cos(worldAng) + accY * Math.sin(worldAng)) * 0.00018;
                const springForce = (target - pr.recess) * pr.stiffness - pr.recessVel * pr.damping;
                pr.recessVel += (springForce + accProj) * dt;
                pr.recess = Math.max(0.0, Math.min(0.92, pr.recess + pr.recessVel * dt));
            }
        }

        _updateChain(dt) {
            if (!this.chain) return;
            this.chain.setIgnoredEntity(this.isCarried() ? this.carrier : null);
            const anchor = this._getChainAnchor(_chainAnchorScratch);
            const ents = (typeof entities !== 'undefined' && Array.isArray(entities)) ? entities : null;
            const obs = (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) ? obstacles : null;
            this.chain.stepFreeChain(dt, anchor.x, anchor.y, this.vx, this.vy, this.chainSegLen, ents, obs);
        }

        _resolveEntityCollisions(allowArmOnHit = false, allowSelfGrace = false, restitution = 0.42) {
            const hasEnts = (typeof entities !== 'undefined' && Array.isArray(entities) && entities.length > 0);
            const hasSquids = (typeof envSquids !== 'undefined' && Array.isArray(envSquids) && envSquids.length > 0);
            if (!hasEnts && !hasSquids) return false;
            const itemR = this.radius || MINI_MINE_BASE_RADIUS;
            const armPad = allowArmOnHit ? 6.0 : 0.0;
            const mineMass = Math.max(0.2, this.effectiveMass || this.baseMass || 1.0);
            const invMineMass = 1.0 / mineMass;
            let hitAny = false;
            let armedNow = false;

            const resolveSquidCircle = (sq, nodeRef, cx, cy, cRad, isArmSeg) => {
                const pad = isArmSeg ? 0.0 : armPad;
                const minDist = itemR + pad + cRad;
                const dx = this.x - cx;
                if (dx > minDist || dx < -minDist) return false;
                const dy = this.y - cy;
                if (dy > minDist || dy < -minDist) return false;
                const d2 = dx * dx + dy * dy;
                if (d2 >= minDist * minDist) return false;
                const d = Math.sqrt(d2);

                const nx = (d > 0.001) ? (dx / d) : (Math.cos(Math.atan2(this.vy || 0, this.vx || 1)) * -1);
                const ny = (d > 0.001) ? (dy / d) : (Math.sin(Math.atan2(this.vy || 0, this.vx || 1)) * -1);

                const sqScale = sq.scale || ((typeof Squid !== 'undefined' && typeof Squid.getScaleForLevel === 'function') ? Squid.getScaleForLevel(sq.level) : 1.0);
                const sqMass = Math.max(0.2, sq.mass || (1.4 * sqScale));
                const invSqMass = 1.0 / sqMass;
                const invSum = invMineMass + invSqMass;
                const mineShare = invMineMass / invSum;
                const sqShare = invSqMass / invSum;

                const solidDist = itemR + cRad;
                if (d < solidDist) {
                    const overlap = solidDist - d;
                    this.x += nx * overlap * mineShare;
                    this.y += ny * overlap * mineShare;
                    if (nodeRef) {
                        const nodeFrac = isArmSeg ? 0.75 : 0.65;
                        const bodyFrac = 1.0 - nodeFrac;
                        nodeRef.x -= nx * overlap * sqShare * nodeFrac;
                        nodeRef.y -= ny * overlap * sqShare * nodeFrac;
                        sq.x -= nx * overlap * sqShare * bodyFrac;
                        sq.y -= ny * overlap * sqShare * bodyFrac;
                    } else {
                        sq.x -= nx * overlap * sqShare;
                        sq.y -= ny * overlap * sqShare;
                    }
                }

                const svx = (nodeRef && typeof nodeRef.vx === 'number') ? nodeRef.vx : (sq.vx || 0);
                const svy = (nodeRef && typeof nodeRef.vy === 'number') ? nodeRef.vy : (sq.vy || 0);
                const rvx = this.vx - svx;
                const rvy = this.vy - svy;
                const vn = rvx * nx + rvy * ny;
                const vt = rvx * (-ny) + rvy * nx;
                const sqRest = isArmSeg ? (restitution * 0.65) : restitution;

                if (vn < 0) {
                    const imp = -(1.0 + sqRest) * vn / invSum;
                    this.vx += imp * invMineMass * nx;
                    this.vy += imp * invMineMass * ny;
                    this.vx -= (-ny) * vt * 0.18;
                    this.vy -= nx * vt * 0.18;
                    this.angularVel += vt * 0.006;

                    const sqImp = imp * invSqMass * (isArmSeg ? 0.45 : 1.0);
                    sq.vx = (sq.vx || 0) - nx * sqImp * (isArmSeg ? 0.35 : 1.0);
                    sq.vy = (sq.vy || 0) - ny * sqImp * (isArmSeg ? 0.35 : 1.0);
                    if (nodeRef) {
                        nodeRef.vx = (nodeRef.vx || 0) - nx * sqImp * 0.65;
                        nodeRef.vy = (nodeRef.vy || 0) - ny * sqImp * 0.65;
                    }
                } else if (d < solidDist) {
                    const push = Math.min(180, (solidDist - d) * 4.5);
                    this.vx += nx * push * mineShare;
                    this.vy += ny * push * mineShare;
                    sq.vx = (sq.vx || 0) - nx * push * sqShare;
                    sq.vy = (sq.vy || 0) - ny * push * sqShare;
                }

                sq.frightIntensity = Math.max(sq.frightIntensity || 0, 0.85);
                hitAny = true;

                // Arm/prong trigger when struck with sufficient impact speed
                if (!isArmSeg && allowArmOnHit && !armedNow && (vn < -40 || Math.sqrt(rvx * rvx + rvy * rvy) >= 85)) {
                    armedNow = true;
                    this.recessProngAndArm(Math.atan2(-ny, -nx));
                    this.vx *= 0.55;
                    this.vy *= 0.55;
                }
                return true;
            };

            const resolveOneSquid = (sq) => {
                if (!sq || sq.isDead) return false;
                if (allowSelfGrace && sq === this.thrower && this.selfGraceTimer > 0) return false;
                const sqScale = sq.scale || 1.0;
                const headR = sq.radius || (16 * sqScale);
                const pad = itemR + armPad + headR + 12;
                if (sq._bbMinX !== undefined) {
                    if (this.x < sq._bbMinX - pad || this.x > sq._bbMaxX + pad || this.y < sq._bbMinY - pad || this.y > sq._bbMaxY + pad) {
                        return false;
                    }
                } else {
                    const rough = 120 * sqScale + pad;
                    if (Math.abs(this.x - sq.x) > rough || Math.abs(this.y - sq.y) > rough) return false;
                }

                if (resolveSquidCircle(sq, null, sq.x, sq.y, headR, false) && allowArmOnHit && armedNow) {
                    return true;
                }
                const mNodes = sq.mantleNodes;
                if (mNodes && mNodes.length > 0) {
                    for (let m = 0; m < mNodes.length; m++) {
                        const mn = mNodes[m];
                        if (!mn) continue;
                        if (resolveSquidCircle(sq, mn, mn.x, mn.y, mn.radius || (12 * sqScale), false) && allowArmOnHit && armedNow) {
                            return true;
                        }
                    }
                }
                const arms = sq.arms;
                if (arms && arms.length > 0) {
                    for (let a = 0; a < arms.length; a++) {
                        const segs = arms[a] && arms[a].segments;
                        if (!segs) continue;
                        for (let s = 0; s < segs.length; s++) {
                            const seg = segs[s];
                            if (!seg) continue;
                            resolveSquidCircle(sq, seg, seg.x, seg.y, seg.radius || (4 * sqScale), true);
                        }
                    }
                }
                return false;
            };

            if (hasEnts) {
                for (let i = 0; i < entities.length; i++) {
                    const ent = entities[i];
                    if (!ent || ent.isDead) continue;
                    if (allowSelfGrace && ent === this.thrower && this.selfGraceTimer > 0) continue;

                    if (ent.isSquid) {
                        if (resolveOneSquid(ent)) return true;
                        continue;
                    }

                    const evx = ent.vx || 0;
                    const evy = ent.vy || 0;

                    const resolveCircle = (cx, cy, cRad, nodeRef) => {
                        const minDist = itemR + armPad + cRad;
                        const dx = this.x - cx;
                        if (dx > minDist || dx < -minDist) return false;
                        const dy = this.y - cy;
                        if (dy > minDist || dy < -minDist) return false;
                        const d = Math.sqrt(dx * dx + dy * dy);
                        if (d >= minDist) return false;

                        const nx = (d > 0.001) ? (dx / d) : (Math.cos(Math.atan2(this.vy || 0, this.vx || 1)) * -1);
                        const ny = (d > 0.001) ? (dy / d) : (Math.sin(Math.atan2(this.vy || 0, this.vx || 1)) * -1);
                        // Physically push mine strictly outside solid body radius (no clipping!)
                        const solidDist = itemR + cRad;
                        if (d < solidDist) {
                            const overlap = solidDist - d;
                            this.x += nx * overlap;
                            this.y += ny * overlap;
                        }

                        const rvx = this.vx - evx;
                        const rvy = this.vy - evy;
                        const vn = rvx * nx + rvy * ny;
                        const vt = rvx * (-ny) + rvy * nx;
                        if (vn < 0) {
                            const bounce = 1.0 + restitution;
                            this.vx -= bounce * vn * nx;
                            this.vy -= bounce * vn * ny;
                            // Damp tangential slide & add physical glancing spin
                            this.vx -= (-ny) * vt * 0.22;
                            this.vy -= nx * vt * 0.22;
                            this.angularVel += vt * 0.006;

                            // Light physical thud impulse onto struck entity
                            if (allowArmOnHit && !armedNow) {
                                const knock = Math.min(280, -vn * 0.24);
                                ent.vx = (ent.vx || 0) - nx * knock;
                                ent.vy = (ent.vy || 0) - ny * knock;
                                if (nodeRef) {
                                    nodeRef.vx = (nodeRef.vx || 0) - nx * knock * 0.35;
                                    nodeRef.vy = (nodeRef.vy || 0) - ny * knock * 0.35;
                                }
                            }
                        } else if (d < solidDist) {
                            const push = Math.min(200, (solidDist - d) * 5.0);
                            this.vx += nx * push;
                            this.vy += ny * push;
                        }

                        hitAny = true;
                        if (allowArmOnHit && !armedNow) {
                            armedNow = true;
                            // Recess the prong pointing INTO the struck entity (-nx, -ny)
                            this.recessProngAndArm(Math.atan2(-ny, -nx));
                            this.vx *= 0.55;
                            this.vy *= 0.55;
                        }
                        return true;
                    };

                    if (ent.nodes && ent.nodes.length > 0) {
                        for (let n = 0; n < ent.nodes.length; n++) {
                            const node = ent.nodes[n];
                            if (!node) continue;
                            const nodeR = node.radius || ((ent.baseWidth || 26) * 0.48);
                            if (resolveCircle(node.x, node.y, nodeR, node) && allowArmOnHit && armedNow) {
                                return true;
                            }
                        }
                    } else {
                        const entR = (ent.radius || (ent.baseWidth || 26) * 0.52);
                        if (resolveCircle(ent.x, ent.y, entR, null) && allowArmOnHit && armedNow) {
                            return true;
                        }
                    }
                }
            }

            if (hasSquids) {
                for (let s = 0; s < envSquids.length; s++) {
                    const sq = envSquids[s];
                    if (!sq || sq.isDead) continue;
                    if (hasEnts && entities.indexOf(sq) !== -1) continue;
                    if (resolveOneSquid(sq)) return true;
                }
            }
            return hitAny;
        }

        _checkEntityContacts() {
            return this._resolveEntityCollisions(true, true, 0.42);
        }

        _checkObstacleBounces() {
            this._resolveStaticObjectCollisions(0.55, 0.005);
        }

        updateProjectile(dt) {
            const drag = Math.exp(-1.18 * dt);
            this.vx *= drag;
            this.vy *= drag;
            this.angularVel *= Math.exp(-1.6 * dt);

            // Swept substepping prevents fast throws from tunneling through whales, walls, or rocks
            const totalSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
            const maxStep = Math.max(6.0, (this.radius || MINI_MINE_BASE_RADIUS) * 0.55);
            const subSteps = Math.max(1, Math.min(8, Math.ceil((totalSpd * dt) / maxStep)));
            const subDt = dt / subSteps;

            for (let s = 0; s < subSteps; s++) {
                this.x += this.vx * subDt;
                this.y += this.vy * subDt;
                this.angle += this.angularVel * subDt;
                this._clampToArenaBounds(0.62);
                if (this._resolveStaticObjectCollisions(0.55, 0.005, true)) {
                    this._resolveItemToItemCollisions(0.35);
                    this._clampToArenaBounds(0.5);
                    this.syncFloorDepth();
                    return;
                }
                this._resolveItemToItemCollisions(0.55);
                if (this._checkTuskCollisions(true, true)) {
                    this._resolveStaticObjectCollisions(0.45, 0.003);
                    this._resolveItemToItemCollisions(0.35);
                    this._clampToArenaBounds(0.5);
                    this.syncFloorDepth();
                    return;
                }
                if (this._resolveEntityCollisions(true, true, 0.42)) {
                    // Push cleanly clear of any obstacle/item if arm bounce tucked mine into a wall
                    this._resolveStaticObjectCollisions(0.45, 0.003);
                    this._resolveItemToItemCollisions(0.35);
                    this._clampToArenaBounds(0.5);
                    this.syncFloorDepth();
                    return;
                }
            }

            const spd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
            this.syncFloorDepth();

            if (spd <= ITEM_STOP_SPEED && !this.hasRecessedProng) {
                const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
                if (typeof this.beginFall === 'function') this.beginFall();
                this.vx = 0;
                this.vy = 0;
                this.state = 'idle_world';
                this.targetFloorDepth = groundDepth;
                this.syncFloorDepth();
                this.thrower = null;
            }
        }

        update(dt) {
            if (this.isDead || this.isExploded) return;
            const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;

            if (this.state === 'armed') {
                if (this.tuskScrapeCooldown > 0) this.tuskScrapeCooldown = Math.max(0, this.tuskScrapeCooldown - safeDt);
                if (this._tuskPingCooldown > 0) this._tuskPingCooldown = Math.max(0, this._tuskPingCooldown - safeDt);
                if (this._obsScrapeCooldown > 0) this._obsScrapeCooldown = Math.max(0, this._obsScrapeCooldown - safeDt);
                if (this._obsPingCooldown > 0) this._obsPingCooldown = Math.max(0, this._obsPingCooldown - safeDt);
                const drag = Math.exp(-3.4 * safeDt);
                this.vx *= drag;
                this.vy *= drag;
                this.angularVel *= Math.exp(-2.8 * safeDt);

                // Substepped solid physics while armed so the activated mine NEVER clips into whales, walls, rocks, tusks, or other mines
                const spd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                const maxStep = Math.max(8.0, (this.radius || MINI_MINE_BASE_RADIUS) * 0.70);
                const subSteps = Math.max(1, Math.min(4, Math.ceil((spd * safeDt) / maxStep)));
                const subDt = safeDt / subSteps;
                for (let s = 0; s < subSteps; s++) {
                    this.x += this.vx * subDt;
                    this.y += this.vy * subDt;
                    this.angle += this.angularVel * subDt;
                    this._clampToArenaBounds(0.5);
                    this._resolveStaticObjectCollisions(0.45, 0.004);
                    this._resolveItemToItemCollisions(0.40);
                    this._checkTuskCollisions(false, false);
                    this._resolveEntityCollisions(false, false, 0.45);
                    this._resolveStaticObjectCollisions(0.45, 0.004);
                    this._clampToArenaBounds(0.5);
                }

                this.targetFloorDepth = groundDepth;
                if (this._fallActive && typeof this._stepFall === 'function') {
                    this._stepFall(safeDt);
                } else {
                    this._stepFloorDepth(safeDt, ITEM_DEPTH_SINK_RATE);
                }
                this._updateSiltFX(safeDt);
                this.fuseTimer = Math.max(0.0, this.fuseTimer - safeDt);
                const progress = 1.0 - (this.fuseTimer / Math.max(0.001, this.fuseDuration));
                const blinkFreq = 4.0 + progress * 16.0;
                this.pulseFactor = 0.5 + 0.5 * Math.sin(progress * Math.PI * 2 * blinkFreq * this.fuseDuration);
                if (this.fuseTimer <= 0.0) {
                    this.explode();
                    return;
                }
            } else {
                super.update(safeDt);
            }

            this._updateProngSprings(safeDt);
            this._updateChain(safeDt);
            if (this.state === 'armed') {
                this.updateInk(safeDt);
                this.updateTrail(safeDt);
            }
        }

        explode() {
            if (this.isExploded) return;
            this.isExploded = true;
            this.isDead = true;
            this.pulseFactor = 0.0;

            const baseRadius = (typeof NAVAL_MINE_BLAST_RADIUS !== 'undefined') ? NAVAL_MINE_BLAST_RADIUS : 680;
            const scaledRadius = baseRadius * this.powerScale;
            if (typeof executeNavalMineBlast === 'function') {
                executeNavalMineBlast(this.x, this.y, {
                    powerScale: this.powerScale,
                    blastRadius: scaledRadius,
                    emitShrapnel: true,
                    noKillEntity: this.thrower || null,
                    throwerTeam: this.thrower ? (this.thrower.team || 0) : 0,
                    dazeRadius: scaledRadius * 1.45,
                    maxDaze: 65
                });
            } else if (typeof spawnShrapnelFX === 'function') {
                spawnShrapnelFX(this.x, this.y, 18, this.powerScale);
            }
            if (this.carrier) {
                const c = this.carrier;
                if (typeof c.setFlipperItem === 'function' && this.attachedFlipper && c.getFlipperItem(this.attachedFlipper) === this) {
                    c.setFlipperItem(this.attachedFlipper, null);
                } else {
                    if (c.leftFlipperItem === this) c.leftFlipperItem = null;
                    if (c.rightFlipperItem === this) c.rightFlipperItem = null;
                    if (c.heldItem === this) {
                        c.heldItem = null;
                        c.heldItemFlipper = null;
                    }
                }
            }
            this.carrier = null;
            this.attachedFlipper = null;
        }

        /**
         * Checks whether an AI whale can safely throw this carried MiniMine.
         */
        aiCanThrow(whale) {
            if (!whale || whale.isDead || this.isDead || this.isExploded || this.isArmed) return false;
            if (!this.isCarried() || this.carrier !== whale) return false;
            if (typeof whale.canUseStaminaAbility === 'function' && !whale.canUseStaminaAbility()) return false;
            return true;
        }

        /**
         * Releases a charged AI MiniMine throw toward aimAngle (safe margin enforced by caller).
         */
        aiTryThrow(whale, aimAngle, chargeLevel = 0.65) {
            if (!this.aiCanThrow(whale)) return false;
            if (typeof aimAngle === 'number' && Number.isFinite(aimAngle)) {
                whale.targetAngle = aimAngle;
                whale.angle = aimAngle;
            }
            this.spinCharge = Math.max(0.25, Math.min(0.80, Number(chargeLevel) || 0.65));
            this.isChargingHeld = false;
            this.chargeDepleted = false;
            this._suppressReleaseThrow = false;
            return Boolean(this.releaseCharge(true));
        }
    }


    function spawnMiniMine(x, y) {
        return spawnGrabbableItem('mini_mine', x, y);
    }

    registerGrabbableItemType({
        id: 'mini_mine',
        label: 'Mini Mine',
        category: 'throwable',
        description: 'Compact physics-prong mine (0.7s fuse, 0.7x blast)',
        create: (x, y) => new MiniMine(x, y)
    });

    // Share internals across @grabbable submodules
    _g.MiniMine = MiniMine;

    // Public global exports
    root.MiniMine = MiniMine;
    root.spawnMiniMine = spawnMiniMine;

    return {
        MiniMine,
        spawnMiniMine
    };
}));
