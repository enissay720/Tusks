/**
 * js/grabbable/item_flail.js
 * MatterFlailChain physics & MaceFlailWeapon.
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
        getWhaleFlipperWorldPos,
        ITEM_DEPTH_RISE_RATE,
        WEAPON_ARCHETYPES,
        _flailAnchorScratch,
        WeaponItem
    } = _g;

    let _nextMatterBodyId = 1;

    let _nextMatterConstraintId = 1;


    class MatterFlailChain {
        constructor(linkCount = 6, chainLength = 72, headRadius = 13.5, headMass = 4.2) {
            this.engineType = 'in-house-matter-js';
            this.usesRapier = false;
            this.linkCount = Math.max(2, linkCount | 0);
            this.totalLength = Math.max(12, Number(chainLength) || 72);
            this.segmentLength = this.totalLength / this.linkCount;
            this.headRadius = Math.max(6, Number(headRadius) || 13.5);
            this.headMass = Math.max(1.0, Number(headMass) || 4.2);
            this.ignoredEntity = null;
            this.ownerWeapon = null;
            this.positionIterations = 10;
            this.velocityIterations = 2;
            this.gravity = { x: 0, y: 0 };

            this.bodies = [];
            this.constraints = [];
            // View mirroring Matter body positions so existing _drawInterlockingChain renders directly
            this.nodes = [];

            const count = this.linkCount + 1;
            for (let i = 0; i < count; i++) {
                const isAnchor = (i === 0);
                const isHead = (i === count - 1);
                const mass = isAnchor ? Infinity : (isHead ? this.headMass : 0.35);
                const body = {
                    id: _nextMatterBodyId++,
                    label: isAnchor ? 'flail_anchor' : (isHead ? 'flail_head' : 'flail_link'),
                    position: { x: 0, y: 0 },
                    positionPrev: { x: 0, y: 0 },
                    velocity: { x: 0, y: 0 },
                    force: { x: 0, y: 0 },
                    angle: 0,
                    angularVelocity: 0,
                    mass,
                    inverseMass: isAnchor ? 0 : (1.0 / mass),
                    frictionAir: isHead ? 0.011 : 0.018,
                    restitution: isHead ? 0.35 : 0.15,
                    circleRadius: isHead ? this.headRadius : 3.2,
                    isStatic: isAnchor,
                    x: 0,
                    y: 0
                };
                this.bodies.push(body);
                this.nodes.push(body);
            }

            this.anchorBody = this.bodies[0];
            this.headBody = this.bodies[count - 1];
            this._maxLinkCount = this.linkCount;
            this._allBodies = this.bodies.slice();

            for (let i = 0; i < count - 1; i++) {
                const bA = this.bodies[i];
                const bB = this.bodies[i + 1];
                this.constraints.push({
                    id: _nextMatterConstraintId++,
                    label: 'flail_chain_constraint',
                    bodyA: bA,
                    bodyB: bB,
                    pointA: { x: 0, y: 0 },
                    pointB: { x: 0, y: 0 },
                    length: this.segmentLength,
                    stiffness: 0.96,
                    damping: 0.08
                });
            }

            this.world = {
                bodies: this.bodies,
                constraints: this.constraints,
                gravity: this.gravity
            };
            this._allConstraints = this.constraints.slice();
            this.engine = {
                type: 'in-house-matter-js',
                world: this.world,
                positionIterations: this.positionIterations,
                velocityIterations: this.velocityIterations,
                update: (deltaMs) => this.update(deltaMs)
            };
        }

        setIgnoredEntity(ent) {
            this.ignoredEntity = ent || null;
        }

        setLinkCount(newLinkCount) {
            const clamped = Math.max(2, Math.min(this._maxLinkCount, newLinkCount | 0));
            if (clamped === this.linkCount) return;
            const prevHead = this.headBody;
            const prevCount = this.linkCount;
            const newCount = clamped + 1;
            const allB = this._allBodies;
            const allC = this._allConstraints;
            const nextHead = allB[clamped];

            // Transfer live head kinematics to new head body so switching never teleports
            nextHead.label = 'flail_head';
            nextHead.mass = this.headMass;
            nextHead.inverseMass = 1.0 / this.headMass;
            nextHead.frictionAir = 0.011;
            nextHead.restitution = 0.35;
            nextHead.circleRadius = this.headRadius;
            nextHead.position.x = prevHead.position.x;
            nextHead.position.y = prevHead.position.y;
            nextHead.positionPrev.x = prevHead.positionPrev.x;
            nextHead.positionPrev.y = prevHead.positionPrev.y;
            nextHead.velocity.x = prevHead.velocity.x;
            nextHead.velocity.y = prevHead.velocity.y;
            nextHead.force.x = prevHead.force.x;
            nextHead.force.y = prevHead.force.y;
            nextHead.angle = prevHead.angle;
            nextHead.angularVelocity = prevHead.angularVelocity;
            nextHead.x = prevHead.position.x;
            nextHead.y = prevHead.position.y;

            // Restore intermediate bodies back to regular chain links when growing
            if (clamped > prevCount) {
                const anchor = allB[prevCount - 1];
                const span = (clamped - (prevCount - 1));
                for (let i = prevCount; i < clamped; i++) {
                    const lk = allB[i];
                    const t = (i - (prevCount - 1)) / span;
                    const px = anchor.position.x + (nextHead.position.x - anchor.position.x) * t;
                    const py = anchor.position.y + (nextHead.position.y - anchor.position.y) * t;
                    lk.label = 'flail_link';
                    lk.mass = 0.35;
                    lk.inverseMass = 1.0 / 0.35;
                    lk.frictionAir = 0.018;
                    lk.restitution = 0.15;
                    lk.circleRadius = 3.2;
                    lk.position.x = px;
                    lk.position.y = py;
                    lk.positionPrev.x = px;
                    lk.positionPrev.y = py;
                    lk.velocity.x = nextHead.velocity.x * t;
                    lk.velocity.y = nextHead.velocity.y * t;
                    lk.force.x = 0;
                    lk.force.y = 0;
                    lk.x = px;
                    lk.y = py;
                }
            }

            this.bodies.length = newCount;
            this.nodes.length = newCount;
            for (let i = 0; i < newCount; i++) {
                this.bodies[i] = allB[i];
                this.nodes[i] = allB[i];
            }
            this.constraints.length = clamped;
            for (let i = 0; i < clamped; i++) {
                this.constraints[i] = allC[i];
            }
            this.linkCount = clamped;
            this.headBody = nextHead;
            this.setChainLength(this.totalLength);
        }

        setChainLength(chainLength) {
            const clamped = Math.max(12, Number(chainLength) || this.totalLength);
            this.totalLength = clamped;
            this.segmentLength = clamped / this.linkCount;
            for (let i = 0; i < this.constraints.length; i++) {
                this.constraints[i].length = this.segmentLength;
            }
        }

        resetChain(ax, ay, dirX = 1, dirY = 0, chainLength = this.totalLength) {
            this.setChainLength(chainLength);
            const len = Math.sqrt(dirX * dirX + dirY * dirY) || 1;
            const ux = dirX / len;
            const uy = dirY / len;
            const sLen = this.segmentLength;
            for (let i = 0; i < this.bodies.length; i++) {
                const b = this.bodies[i];
                const px = ax + ux * sLen * i;
                const py = ay + uy * sLen * i;
                b.position.x = px;
                b.position.y = py;
                b.positionPrev.x = px;
                b.positionPrev.y = py;
                b.x = px;
                b.y = py;
                b.velocity.x = 0;
                b.velocity.y = 0;
                b.force.x = 0;
                b.force.y = 0;
                b.angle = Math.atan2(uy, ux);
                b.angularVelocity = 0;
            }
        }

        _solveConstraints() {
            const constraints = this.constraints;
            const cLen = constraints.length;
            for (let iter = 0; iter < this.positionIterations; iter++) {
                for (let i = 0; i < cLen; i++) {
                    const c = constraints[i];
                    const bA = c.bodyA;
                    const bB = c.bodyB;
                    const dx = bB.position.x - bA.position.x;
                    const dy = bB.position.y - bA.position.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    if (dist < 1e-6) continue;
                    const wSum = bA.inverseMass + bB.inverseMass;
                    if (wSum <= 0) continue;
                    const diff = (dist - c.length) / dist;
                    const stiffness = c.stiffness;
                    const corrX = dx * diff * stiffness;
                    const corrY = dy * diff * stiffness;
                    if (!bA.isStatic) {
                        const shareA = bA.inverseMass / wSum;
                        bA.position.x += corrX * shareA;
                        bA.position.y += corrY * shareA;
                    }
                    if (!bB.isStatic) {
                        const shareB = bB.inverseMass / wSum;
                        bB.position.x -= corrX * shareB;
                        bB.position.y -= corrY * shareB;
                    }
                }
            }
        }

        _resolveWorldCollisions(optEntities, optObstacles) {
            const arenaW = (typeof ARENA_WIDTH !== 'undefined') ? ARENA_WIDTH : 2200;
            const arenaH = (typeof ARENA_HEIGHT !== 'undefined') ? ARENA_HEIGHT : 2200;
            const bodies = this.bodies;
            const bLen = bodies.length;
            const ignored = this.ignoredEntity;

            for (let i = 1; i < bLen; i++) {
                const b = bodies[i];
                const r = b.circleRadius;
                if (typeof isCircularArenaMode === 'function' && isCircularArenaMode() && typeof clampPointToCircularArena === 'function') {
                    if (clampPointToCircularArena(b.position.x, b.position.y, 0, 0, r, 0.0, arenaW, arenaH)) {
                        b.position.x = _circularArenaHitScratch.x;
                        b.position.y = _circularArenaHitScratch.y;
                    }
                } else {
                    if (b.position.x < r) b.position.x = r;
                    else if (b.position.x > arenaW - r) b.position.x = arenaW - r;
                    if (b.position.y < r) b.position.y = r;
                    else if (b.position.y > arenaH - r) b.position.y = arenaH - r;
                }

                if (optObstacles && optObstacles.length > 0) {
                    const isHead = (i === bLen - 1);
                    const ownerW = isHead ? this.ownerWeapon : null;
                    for (let o = 0; o < optObstacles.length; o++) {
                        const obs = optObstacles[o];
                        if (!obs) continue;
                        let obsNx = 0, obsNy = 0, obsOverlap = 0;
                        if (typeof obs.resolveCircleCollision === 'function') {
                            const hit = obs.resolveCircleCollision(b.position.x, b.position.y, r);
                            if (hit && hit.overlap > 0) {
                                obsNx = hit.nx;
                                obsNy = hit.ny;
                                obsOverlap = hit.overlap;
                            }
                        } else {
                            const hitR = (obs.radius || 40) + r;
                            const dx = b.position.x - obs.x;
                            if (dx > hitR || dx < -hitR) continue;
                            const dy = b.position.y - obs.y;
                            if (dy > hitR || dy < -hitR) continue;
                            const d = Math.sqrt(dx * dx + dy * dy);
                            if (d > 0.001 && d < hitR) {
                                obsNx = dx / d;
                                obsNy = dy / d;
                                obsOverlap = hitR - d;
                            }
                        }
                        if (obsOverlap > 0) {
                            b.position.x += obsNx * obsOverlap;
                            b.position.y += obsNy * obsOverlap;
                            if (ownerW) {
                                const vx = b.velocity.x || 0;
                                const vy = b.velocity.y || 0;
                                const spd = Math.sqrt(vx * vx + vy * vy);
                                const gSpd = (typeof globalBaseSpeed !== 'undefined' && globalBaseSpeed > 0) ? globalBaseSpeed : 1.0;
                                if (spd > 85 * gSpd && typeof _spawnWeaponSurfaceFX === 'function') {
                                    const isGraze = (typeof _isWeaponGrazingContact === 'function')
                                        ? _isWeaponGrazingContact(vx, vy, obsNx, obsNy, spd)
                                        : false;
                                    const fxCd = isGraze ? 0.12 : 0.18;
                                    if (typeof ownerW.canHitTarget !== 'function' || ownerW.canHitTarget(obs, fxCd)) {
                                        if (typeof ownerW.recordHitTarget === 'function') ownerW.recordHitTarget(obs);
                                        const hitX = b.position.x - obsNx * r;
                                        const hitY = b.position.y - obsNy * r;
                                        const obsCol = obs.baseColor || obs.woodColor || obs.ironColor || obs.gemColor || obs.color || '#6b7280';
                                        _spawnWeaponSurfaceFX(ownerW, hitX, hitY, obsNx, obsNy, spd, obsCol, isGraze);
                                    }
                                }
                            }
                        }
                    }
                }

                // Soft deflection against ALL spine segments of non-carrier entities for chain links; head strike damage happens in collision_combat.js
                if (i < bLen - 1 && optEntities && optEntities.length > 0) {
                    const bx = b.position.x;
                    const by = b.position.y;
                    for (let e = 0; e < optEntities.length; e++) {
                        const ent = optEntities[e];
                        if (!ent || ent === ignored || ent.isDead) continue;
                        if (ent._bbMinX !== undefined) {
                            if (bx + r < ent._bbMinX || bx - r > ent._bbMaxX || by + r < ent._bbMinY || by - r > ent._bbMaxY) continue;
                        } else {
                            const maxReach = (ent.baseWidth || 28) * 2.5 + 140 + r;
                            if (Math.abs(bx - ent.x) > maxReach || Math.abs(by - ent.y) > maxReach) continue;
                        }
                        const nodes = ent.nodes;
                        if (nodes && nodes.length > 0) {
                            for (let n = 0; n < nodes.length; n++) {
                                const nd = nodes[n];
                                const hitR = (nd.radius || 14) + r;
                                const dx = b.position.x - nd.x;
                                if (dx > hitR || dx < -hitR) continue;
                                const dy = b.position.y - nd.y;
                                if (dy > hitR || dy < -hitR) continue;
                                const d = Math.sqrt(dx * dx + dy * dy);
                                if (d > 0.001 && d < hitR) {
                                    const push = (hitR - d) / d;
                                    b.position.x += dx * push;
                                    b.position.y += dy * push;
                                }
                            }
                        } else {
                            const hitR = (ent.baseWidth || 24) * 0.55 + r;
                            const dx = b.position.x - ent.x;
                            if (dx > hitR || dx < -hitR) continue;
                            const dy = b.position.y - ent.y;
                            if (dy > hitR || dy < -hitR) continue;
                            const d = Math.sqrt(dx * dx + dy * dy);
                            if (d > 0.001 && d < hitR) {
                                const push = (hitR - d) / d;
                                b.position.x += dx * push;
                                b.position.y += dy * push;
                            }
                        }
                    }
                }
            }
        }

        update(deltaMs = 16.6667, extraAirDrag = 0) {
            const safeDt = Math.max(0.001, Math.min(0.05, (Number(deltaMs) || 16.6667) * 0.001));
            const dtSq = safeDt * safeDt;
            const invDt = 1.0 / safeDt;
            const bodies = this.bodies;
            const bLen = bodies.length;
            const airScale = safeDt / 0.0166667;
            const addDrag = (typeof extraAirDrag === 'number' && extraAirDrag > 0) ? extraAirDrag : 0;

            // Matter.Body.update Verlet step
            for (let i = 1; i < bLen; i++) {
                const b = bodies[i];
                const effAir = addDrag > 0 ? Math.min(0.45, b.frictionAir + addDrag) : b.frictionAir;
                const damp = Math.max(0.0, Math.min(1.0, Math.pow(1.0 - effAir, airScale)));
                const vxPrev = (b.position.x - b.positionPrev.x) * damp;
                const vyPrev = (b.position.y - b.positionPrev.y) * damp;
                const ax = (b.force.x + this.gravity.x * b.mass) * b.inverseMass;
                const ay = (b.force.y + this.gravity.y * b.mass) * b.inverseMass;
                b.positionPrev.x = b.position.x;
                b.positionPrev.y = b.position.y;
                b.position.x += vxPrev + ax * dtSq;
                b.position.y += vyPrev + ay * dtSq;
                b.force.x = 0;
                b.force.y = 0;
            }

            this._solveConstraints();

            // Sync derived velocities, angles, and node mirror coordinates
            for (let i = 0; i < bLen; i++) {
                const b = bodies[i];
                if (i > 0) {
                    const prevB = bodies[i - 1];
                    b.velocity.x = (b.position.x - b.positionPrev.x) * invDt;
                    b.velocity.y = (b.position.y - b.positionPrev.y) * invDt;
                    const sdx = b.position.x - prevB.position.x;
                    const sdy = b.position.y - prevB.position.y;
                    if (sdx * sdx + sdy * sdy > 0.0001) {
                        b.angle = Math.atan2(sdy, sdx);
                    }
                }
                b.x = b.position.x;
                b.y = b.position.y;
            }
        }

        step(dt, ax, ay, avx = 0, avy = 0, chainLength = this.totalLength, optEntities = null, optObstacles = null, whipForceX = 0, whipForceY = 0, passiveSpinDrag = 0) {
            const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.0166667;
            if (Math.abs(chainLength - this.totalLength) > 0.25) {
                this.setChainLength(chainLength);
            }
            const spinDrag = (typeof passiveSpinDrag === 'number' && passiveSpinDrag > 0) ? passiveSpinDrag : 0;

            // Pin anchor body to flipper grip (never detaches visually)
            const anchor = this.anchorBody;
            anchor.positionPrev.x = anchor.position.x;
            anchor.positionPrev.y = anchor.position.y;
            anchor.position.x = ax;
            anchor.position.y = ay;
            anchor.velocity.x = avx;
            anchor.velocity.y = avy;
            anchor.x = ax;
            anchor.y = ay;

            // Apply subtle carrier whip/centrifugal drive force on the heavy mace head
            const head = this.headBody;
            if (whipForceX !== 0 || whipForceY !== 0) {
                head.force.x += whipForceX;
                head.force.y += whipForceY;
            }

            // Matter.js-style update + collision resolve + second projection pass for stiff chain
            this.update(safeDt * 1000.0, spinDrag * 0.5);
            this._resolveWorldCollisions(optEntities, optObstacles);
            this._solveConstraints();

            // Hard radial leash so high-speed spins stay taut without rubber-band stretching past chain length
            const hBody = this.headBody;
            const hdx = hBody.position.x - ax;
            const hdy = hBody.position.y - ay;
            const hDist = Math.sqrt(hdx * hdx + hdy * hdy);
            const maxLen = this.totalLength * 1.02;
            if (hDist > maxLen && hDist > 1e-6) {
                const scaleBack = maxLen / hDist;
                hBody.position.x = ax + hdx * scaleBack;
                hBody.position.y = ay + hdy * scaleBack;
            }

            const invDt = 1.0 / safeDt;
            const relDamp = spinDrag > 0 ? Math.exp(-spinDrag * 60.0 * safeDt) : 1.0;
            for (let i = 1; i < this.bodies.length; i++) {
                const b = this.bodies[i];
                const prevB = this.bodies[i - 1];
                let bvx = (b.position.x - b.positionPrev.x) * invDt;
                let bvy = (b.position.y - b.positionPrev.y) * invDt;
                if (relDamp < 1.0) {
                    // Bleed excess velocity induced by passive torso rotation relative to attenuated anchor feed (avx, avy)
                    bvx = avx + (bvx - avx) * relDamp;
                    bvy = avy + (bvy - avy) * relDamp;
                    b.positionPrev.x = b.position.x - bvx * safeDt;
                    b.positionPrev.y = b.position.y - bvy * safeDt;
                }
                b.velocity.x = bvx;
                b.velocity.y = bvy;
                const sdx = b.position.x - prevB.position.x;
                const sdy = b.position.y - prevB.position.y;
                if (sdx * sdx + sdy * sdy > 0.0001) {
                    b.angle = Math.atan2(sdy, sdx);
                }
                b.x = b.position.x;
                b.y = b.position.y;
            }
        }

        getHeadSpeed() {
            return Math.sqrt((this.headBody.velocity.x) * (this.headBody.velocity.x) + (this.headBody.velocity.y) * (this.headBody.velocity.y));
        }

        destroy() {
            this.ignoredEntity = null;
        }
    }


    class MaceFlailWeapon extends WeaponItem {
        constructor(x = 0, y = 0) {
            super(x, y, 'mace');
            this.isMace = true;
            this.isFlail = true;
            this.engineType = 'in-house-matter-js';
            this.usesRapier = false;
            const maceArch = WEAPON_ARCHETYPES.mace || {};
            const headMass = Number(maceArch.headMass) || 5.04;
            this.flailBodySpinTransfer = (typeof maceArch.flailBodySpinTransfer === 'number') ? maceArch.flailBodySpinTransfer : 0.18;
            this.inertiaLinPullScale = (typeof maceArch.inertiaLinPullScale === 'number') ? maceArch.inertiaLinPullScale : 0.032;
            this.inertiaBodySpinScale = (typeof maceArch.inertiaBodySpinScale === 'number') ? maceArch.inertiaBodySpinScale : 0.075;
            this.inertiaFlipperPullScale = (typeof maceArch.inertiaFlipperPullScale === 'number') ? maceArch.inertiaFlipperPullScale : 0.16;
            this.chain = new MatterFlailChain(6, this.worldLength, this.radius, headMass);
            this.chain.ownerWeapon = this;
            this.chain.resetChain(x, y, Math.cos(this.angle || 0), Math.sin(this.angle || 0), this.worldLength);
            this.matterChain = this.chain;
            this.tipX = this.chain.headBody.position.x;
            this.tipY = this.chain.headBody.position.y;
            this.prevTipX = this.tipX;
            this.prevTipY = this.tipY;
        }

        grab(whale, forcedSide) {
            const ok = super.grab(whale, forcedSide);
            if (ok && this.chain) {
                this.chain.setIgnoredEntity(whale);
            }
            return ok;
        }

        drop(impX, impY) {
            super.drop(impX, impY);
            this.rootX = this.x;
            this.rootY = this.y;
            if (this.chain) this.chain.setIgnoredEntity(null);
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
            const restAng = bodyAng + sideSign * (this.holdOutwardAngle || 0.56);
            const armActive = this._isArmActiveForCarrier(c);
            // Follow the arm's actual world-space direction while swinging so arm + weapon move coherently as one chain
            // (the wrist pendulum adds top-heavy lag/whip behind the lagging arm rather than decoupling from it)
            const targetWorldAng = armActive ? flipPos.angle : restAng;

            const safeDt = dt > 0.0001 ? dt : 0.016;
            if (!this._hasSwingInit) {
                this.swingAngle = restAng;
                this.swingAngVel = 0;
                this._prevGripX = flipPos.x;
                this._prevGripY = flipPos.y;
                this._prevGripVx = c.vx || 0;
                this._prevGripVy = c.vy || 0;
                this._hasSwingInit = true;
            }
            const gripVx = (flipPos.x - this._prevGripX) / safeDt;
            const gripVy = (flipPos.y - this._prevGripY) / safeDt;
            const gripAx = (gripVx - this._prevGripVx) / safeDt;
            const gripAy = (gripVy - this._prevGripVy) / safeDt;
            this._prevGripX = flipPos.x;
            this._prevGripY = flipPos.y;
            this._prevGripVx = gripVx;
            this._prevGripVy = gripVy;

            // Stage A + C on the handle/grip segment only; Matter.js chain carries the ball/links
            const slackAng = this._stepWristSlackRecovery(safeDt);
            const prevBaseAng = Number.isFinite(this._prevBaseSwingAngle) ? this._prevBaseSwingAngle : targetWorldAng;
            this._baseGripWorldAngle = targetWorldAng;
            this._prevBaseSwingAngle = targetWorldAng;
            let dSwing = targetWorldAng - prevBaseAng;
            while (dSwing > Math.PI) dSwing -= Math.PI * 2;
            while (dSwing < -Math.PI) dSwing += Math.PI * 2;
            let handleAng = targetWorldAng + slackAng;
            while (handleAng > Math.PI) handleAng -= Math.PI * 2;
            while (handleAng < -Math.PI) handleAng += Math.PI * 2;
            this.swingAngle = handleAng;
            this.swingAngVel = Math.max(-24, Math.min(24, dSwing / safeDt));
            this._stepGrabSettle(safeDt, flipPos.x, flipPos.y);
            const visHandleAng = this._blendGrabSettleAngle(handleAng);
            this.rootX = this.x;
            this.rootY = this.y;
            this.vx = c.vx || 0;
            this.vy = c.vy || 0;
            this.angle = visHandleAng;
            this._recordHeldMomentum(gripVx, gripVy, this.swingAngVel);
            this.targetFloorDepth = 0;
            this._stepFloorDepth(safeDt, ITEM_DEPTH_RISE_RATE);

            const head = this.chain.headBody;
            this.prevTipX = head.position.x;
            this.prevTipY = head.position.y;

            // Decompose flipper anchor velocity into linear swimming + passive body-spin components
            const vLinX = c.vx || 0;
            const vLinY = c.vy || 0;
            const bodyOmega = Number.isFinite(c.bodyAngVel)
                ? c.bodyAngVel
                : (Number.isFinite(c.angularVelocity) ? c.angularVelocity : 0);
            const rFlipX = flipPos.x - (c.x || 0);
            const rFlipY = flipPos.y - (c.y || 0);
            const vSpinX = -bodyOmega * rFlipY;
            const vSpinY = bodyOmega * rFlipX;
            const spinTransfer = armActive
                ? 1.0
                : Math.max(0.0, Math.min(1.0, (typeof this.flailBodySpinTransfer === 'number') ? this.flailBodySpinTransfer : 0.18));
            const chainInVx = vLinX + spinTransfer * vSpinX;
            const chainInVy = vLinY + spinTransfer * vSpinY;
            // Light rotational water drag when body spins rapidly and the holding flipper is inactive
            const passiveSpinDrag = (!armActive && Math.abs(bodyOmega) > 0.25)
                ? Math.min(0.14, (Math.abs(bodyOmega) - 0.25) * 0.022)
                : 0;

            // Real 360° whip drive force from arm + handle inertia & whale turning
            // NOTE: armWorld = bodyAng + sideSign * (PI - finAngle) => d(armWorld)/d(finAngle) = -sideSign
            // When the flipper is inactive, attenuate passive body-spin contribution so spinning in place
            // cannot whip the heavy chain around as a zero-effort blender.
            let whipFx = 0;
            let whipFy = 0;
            const armVel = (side === 'left') ? (c.finVelLeft || 0) : (c.finVelRight || 0);
            const armWorldVel = -armVel * sideSign;
            const effSwingVel = armActive ? (this.swingAngVel || 0) : ((this.swingAngVel || 0) * spinTransfer);
            const effBodySpinVel = bodyOmega * spinTransfer;
            const angVel = effSwingVel * 0.65 + armWorldVel * 0.55 + effBodySpinVel * 0.75;
            const dx = head.position.x - flipPos.x;
            const dy = head.position.y - flipPos.y;
            const dLen = Math.sqrt(dx * dx + dy * dy) || 1;
            const rx = dx / dLen;
            const ry = dy / dLen;
            const tx = -ry;
            const ty = rx;
            const headMassScale = Math.max(0.6, (this.chain.headMass || 4.2) / 4.2);

            if (Math.abs(angVel) > 0.10) {
                const maxDrive = armActive ? 16562 : 12740; // +30% active cap (12740 -> 16562)
                const drive = Math.max(-maxDrive, Math.min(maxDrive, angVel * (armActive ? 1943.5 : 546))) * headMassScale;
                whipFx += tx * drive;
                whipFy += ty * drive;
            }
            if (armActive) {
                // Keep heavy ball orbiting tangentially toward cursor angle rather than cutting across the whale
                const headAng = Math.atan2(dy, dx);
                let angErr = targetWorldAng - headAng;
                while (angErr > Math.PI) angErr -= Math.PI * 2;
                while (angErr < -Math.PI) angErr += Math.PI * 2;
                const tangPull = Math.max(-11492, Math.min(11492, angErr * 5746)) * headMassScale; // +30% from 4420 / 8840
                whipFx += tx * tangPull;
                whipFy += ty * tangPull;

                // Gentle outward tension keeps the chain taut and prevents collapse during tight reversals without stretching links
                const headSpdSq = (head.velocity.x || 0) * (head.velocity.x || 0) + (head.velocity.y || 0) * (head.velocity.y || 0);
                const centBoost = Math.max(260, Math.min(950, Math.abs(angVel) * 90 + headSpdSq * 0.0012)) * headMassScale;
                whipFx += rx * centBoost;
                whipFy += ry * centBoost;
            }

            const ents = (typeof entities !== 'undefined' && Array.isArray(entities)) ? entities : null;
            const obs = (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) ? obstacles : null;
            this.chain.setIgnoredEntity(c);
            this.chain.headRadius = this.radius;
            this.chain.headBody.circleRadius = this.radius;
            this.chain.step(safeDt, this.x, this.y, chainInVx, chainInVy, this.worldLength, ents, obs, whipFx, whipFy, passiveSpinDrag);

            // Dynamic inertia feedback: taut orbiting ball + inertial whip reaction dynamically pull & swing
            // both the holding flipper and the whale body in proportion to the ball's real momentum/inertia,
            // smoothly bounded so swings feel weighty, fair, and fun without uncontrollable death-spins.
            if (!c.isMothership && this.grabSettleProgress >= 1.0) {
                const hVx = head.velocity.x || 0;
                const hVy = head.velocity.y || 0;
                const cVx = c.vx || 0;
                const cVy = c.vy || 0;
                const rdx = head.position.x - this.x;
                const rdy = head.position.y - this.y;
                const rLen = Math.sqrt(rdx * rdx + rdy * rdy) || 1;
                const rux = rdx / rLen;
                const ruy = rdy / rLen;
                const tux = -ruy;
                const tuy = rux;
                const chainLen = Math.max(24, this.chain.totalLength || this.worldLength || 72);
                const extRatio = rLen / chainLen;
                // Smoothly engages only once the chain approaches tautness (slack chain = free light wrist)
                let tautFactor = (extRatio - 0.72) / 0.24;
                if (tautFactor < 0) tautFactor = 0;
                else if (tautFactor > 1) tautFactor = 1;
                tautFactor = tautFactor * tautFactor * (3 - 2 * tautFactor);

                const relVt = (hVx - cVx) * tux + (hVy - cVy) * tuy;
                const headMassNow = Number(this.chain.headMass) || 5.04;
                // Real centripetal chain tension: T = m * v_t^2 / r
                const centTension = Math.min(18000, (headMassNow * relVt * relVt) / Math.max(24, rLen)) * tautFactor;
                const pullFx = rux * centTension - whipFx * 0.26;
                const pullFy = ruy * centTension - whipFy * 0.26;

                if (pullFx !== 0 || pullFy !== 0) {
                    const whaleDensity = (typeof c.getDensity === 'function') ? Math.max(0.75, Math.min(2.0, c.getDensity())) : 1.0;
                    const massRatio = Math.min(2.0, (this.effectiveMass || this.baseMass || 2.85) / 2.85);

                    // 1. Linear centripetal counter-pull on carrier (whale and ball orbit shared center of mass)
                    const linScale = (typeof this.inertiaLinPullScale === 'number' ? this.inertiaLinPullScale : 0.032) * massRatio / whaleDensity;
                    const maxLinDv = 260 * safeDt;
                    let dvx = pullFx * linScale * safeDt;
                    let dvy = pullFy * linScale * safeDt;
                    const dvMag = Math.sqrt(dvx * dvx + dvy * dvy);
                    if (dvMag > maxLinDv && dvMag > 1e-6) {
                        const s = maxLinDv / dvMag;
                        dvx *= s;
                        dvy *= s;
                    }
                    c.vx = cVx + dvx;
                    c.vy = cVy + dvy;

                    // 2. Dynamic body rotation proportional to ball inertia & lever arm (routed to 'swing' bucket)
                    let appliedSwingDa = 0;
                    if (typeof c.applyCollisionTorque === 'function') {
                        const bodySpinScale = (typeof this.inertiaBodySpinScale === 'number' ? this.inertiaBodySpinScale : 0.075) * massRatio * safeDt;
                        const prevSwingW = Number.isFinite(c.omegaSwing) ? c.omegaSwing : 0;
                        c.applyCollisionTorque(flipPos.x, flipPos.y, pullFx, pullFy, bodySpinScale, 'swing');
                        const maxSpinStep = 5.2 * safeDt;
                        let da = (Number.isFinite(c.omegaSwing) ? c.omegaSwing : 0) - prevSwingW;
                        if (da > maxSpinStep) {
                            da = maxSpinStep;
                            c.omegaSwing = prevSwingW + maxSpinStep;
                            if (typeof c._syncAngularVelocity === 'function') c._syncAngularVelocity(12.0);
                        } else if (da < -maxSpinStep) {
                            da = -maxSpinStep;
                            c.omegaSwing = prevSwingW - maxSpinStep;
                            if (typeof c._syncAngularVelocity === 'function') c._syncAngularVelocity(12.0);
                        }
                        appliedSwingDa = da;
                    }

                    // Flail hydrodynamic grip-socket propulsion (head drag stays decoupled per flailBodySpinTransfer)
                    if ((this.wristPressure || 0) >= 0.15) {
                        c._swingPropulsionBlocked = true;
                    } else if (tautFactor > 0.1 && typeof c.queueSwingPropulsion === 'function') {
                        const iWepFlail = Math.max(240, headMassNow * chainLen * chainLen * 0.25);
                        const iBodyFlail = (typeof c.getBodyInertia === 'function') ? c.getBodyInertia() : 1827;
                        const inertiaRatioF = Math.max(0.08, Math.min(1.5, iWepFlail / Math.max(600, iBodyFlail)));
                        const flailClassScale = 1.25;
                        const headWorldAng = Math.atan2(rdy, rdx);
                        let relHeadAng = headWorldAng - (c.angle || 0);
                        while (relHeadAng > Math.PI) relHeadAng -= Math.PI * 2;
                        while (relHeadAng < -Math.PI) relHeadAng += Math.PI * 2;
                        const relHeadOmega = relVt / Math.max(24, rLen);
                        const aftHeadSweep = Math.sin(relHeadAng) * relHeadOmega * tautFactor;
                        const fwdDvF = aftHeadSweep > 0 ? Math.min(10.0, aftHeadSweep) * 26.0 * flailClassScale * safeDt : 0;
                        const headTorqueSign = appliedSwingDa > 0 ? -1 : (appliedSwingDa < 0 ? 1 : 0);
                        const latDvF = headTorqueSign * Math.min(8.0, Math.abs(relHeadOmega)) * 10.0 * flailClassScale * tautFactor * safeDt;
                        if (fwdDvF > 0 || latDvF !== 0) {
                            c.queueSwingPropulsion(fwdDvF, latDvF, inertiaRatioF);
                        }
                    }

                    // 3. Dynamic flipper torque: lagging ball resists swing; fast orbiting ball whips flipper forward
                    if (typeof c.applyFlipperCollisionTorque === 'function') {
                        const flipPullScale = (typeof this.inertiaFlipperPullScale === 'number' ? this.inertiaFlipperPullScale : 0.16) * massRatio * safeDt;
                        const prevFv = (side === 'left') ? (c.finVelLeft || 0) : (c.finVelRight || 0);
                        const prevFa = (side === 'left') ? (c.finAngleLeft !== undefined ? c.finAngleLeft : 1.57) : (c.finAngleRight !== undefined ? c.finAngleRight : 1.57);
                        c.applyFlipperCollisionTorque(side, flipPos.x, flipPos.y, pullFx, pullFy, flipPullScale);
                        const maxFlipStep = 7.5 * safeDt;
                        const _wrapFa = (typeof normalizeAngle === 'function') ? normalizeAngle : (a) => a;
                        if (side === 'left') {
                            const df = (c.finVelLeft || 0) - prevFv;
                            if (df > maxFlipStep || df < -maxFlipStep) {
                                const clampedStep = df > 0 ? maxFlipStep : -maxFlipStep;
                                const nextFv = prevFv + clampedStep;
                                const candFa = _wrapFa(prevFa + clampedStep * 0.012);
                                if (typeof c._clampFlipperRearArcAndTransfer === 'function') {
                                    const rearRes = c._clampFlipperRearArcAndTransfer('left', prevFa, candFa, nextFv, true, false, safeDt);
                                    c.finAngleLeft = rearRes.angle;
                                    c.finVelLeft = (rearRes.clamped && nextFv * rearRes.clampSign < 0) ? 0 : nextFv;
                                } else {
                                    c.finAngleLeft = candFa;
                                    c.finVelLeft = nextFv;
                                }
                            }
                        } else {
                            const df = (c.finVelRight || 0) - prevFv;
                            if (df > maxFlipStep || df < -maxFlipStep) {
                                const clampedStep = df > 0 ? maxFlipStep : -maxFlipStep;
                                const nextFv = prevFv + clampedStep;
                                const candFa = _wrapFa(prevFa + clampedStep * 0.012);
                                if (typeof c._clampFlipperRearArcAndTransfer === 'function') {
                                    const rearRes = c._clampFlipperRearArcAndTransfer('right', prevFa, candFa, nextFv, true, false, safeDt);
                                    c.finAngleRight = rearRes.angle;
                                    c.finVelRight = (rearRes.clamped && nextFv * rearRes.clampSign < 0) ? 0 : nextFv;
                                } else {
                                    c.finAngleRight = candFa;
                                    c.finVelRight = nextFv;
                                }
                            }
                        }
                    }
                }
            }

            this.tipX = head.position.x;
            this.tipY = head.position.y;
            this.tipSpeed = Math.sqrt((head.velocity.x) * (head.velocity.x) + (head.velocity.y) * (head.velocity.y));
            {
                const gSpdM = (typeof globalBaseSpeed !== 'undefined' && globalBaseSpeed > 0) ? globalBaseSpeed : 1.0;
                const hRelVx = (head.velocity.x || 0) - (c.vx || 0);
                const hRelVy = (head.velocity.y || 0) - (c.vy || 0);
                const hRelSpd = Math.sqrt(hRelVx * hRelVx + hRelVy * hRelVy);
                const effSwingM = hRelSpd;
                let perpX = 0;
                let perpY = 1;
                const velLen = Math.sqrt((head.velocity.x || 0) * (head.velocity.x || 0) + (head.velocity.y || 0) * (head.velocity.y || 0));
                if (velLen > 1e-2) {
                    perpX = -head.velocity.y / velLen;
                    perpY = head.velocity.x / velLen;
                }
                this._updateSlashTrail(safeDt, this.tipX, this.tipY, perpX, perpY, 0, 0, 0, 0, effSwingM, 290 * gSpdM, 680 * gSpdM, Boolean(armActive));
            }
        }

        update(dt) {
            super.update(dt);
            if (!this.isDead && this.state === 'idle_world' && this.chain) {
                const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
                this.chain.setIgnoredEntity(null);
                const obs = (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) ? obstacles : null;
                this.chain.step(safeDt, this.x, this.y, this.vx || 0, this.vy || 0, this.worldLength, null, obs, 0, 0);
                this.rootX = this.x;
                this.rootY = this.y;
                this.tipX = this.chain.headBody.position.x;
                this.tipY = this.chain.headBody.position.y;
                this.tipSpeed = this.chain.getHeadSpeed();
                if (this._stActive) {
                    this._updateSlashTrail(safeDt, 0, 0, 0, 0, 0, 0, 0, 0, 0, 100, 600, false);
                }
            }
        }
    }


    // Share internals across @grabbable submodules
    _g.MatterFlailChain = MatterFlailChain;
    _g.MaceFlailWeapon = MaceFlailWeapon;

    // Public global exports
    root.MatterFlailChain = MatterFlailChain;
    root.MaceFlailWeapon = MaceFlailWeapon;

    return {
        MatterFlailChain,
        MaceFlailWeapon
    };
}));
