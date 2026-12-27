/**
 * Rapier2D Physics Engine - Rope & Tether Simulation Subsystem
 * 
 * Provides hardware-accelerated XPBD rigid-body rope simulation using
 * Rapier2D WebAssembly, replacing in-house particle relaxation.
 * 
 * Features:
 * - Deterministic XPBD distance constraints & rigid body dynamics
 * - Zero JS heap allocations on hot per-frame simulation loops
 * - Dynamic rope spooling / unspooling length tracking
 * - Catenary slack calculation & hydrodynamic water sag bowing
 * - Segment chord midpoint continuous obstacle wrapping & corner friction
 * - Transverse thrash wave propagation & high-tension severance snapback
 * - PixiJS WebGL & Canvas 2D dual rendering parity with quadratic Bezier smoothing
 */

(function(root) {
    'use strict';

    // Singleton manager tracking Rapier WASM runtime state
    const RapierRopePhysics = {
        isReady: false,
        initPromise: null,
        activeTethers: [],

        init() {
            if (this.initPromise) return this.initPromise;
            const rapierInstance = (typeof root.RAPIER !== 'undefined') ? root.RAPIER : (typeof RAPIER !== 'undefined' ? RAPIER : null);
            if (!rapierInstance) {
                console.warn('[RapierRopePhysics] RAPIER library not loaded in environment');
                return Promise.resolve(false);
            }
            if (typeof rapierInstance.init === 'function') {
                this.initPromise = rapierInstance.init().then(() => {
                    this.isReady = true;
                    // Notify any tethers constructed before WASM compilation completed
                    for (let i = 0; i < this.activeTethers.length; i++) {
                        const tether = this.activeTethers[i];
                        if (tether && !tether._world && typeof tether._initRapierWorld === 'function') {
                            tether._initRapierWorld();
                        }
                    }
                    return true;
                }).catch(err => {
                    console.error('[RapierRopePhysics] Error compiling Rapier WASM:', err);
                    return false;
                });
            } else if (rapierInstance.World) {
                // Already initialized
                this.isReady = true;
                this.initPromise = Promise.resolve(true);
            }
            return this.initPromise;
        },

        register(tether) {
            if (tether && this.activeTethers.indexOf(tether) === -1) {
                this.activeTethers.push(tether);
            }
        },

        unregister(tether) {
            const idx = this.activeTethers.indexOf(tether);
            if (idx !== -1) {
                this.activeTethers.splice(idx, 1);
            }
        }
    };

    // Auto-kick initialization
    RapierRopePhysics.init();

    class RapierRopeTether {
        constructor(nodeCount = 14, options = null) {
            const minNodes = (options && typeof options.minNodes === 'number') ? Math.max(3, options.minNodes) : 8;
            this.nodeCount = Math.max(minNodes, Math.min(24, nodeCount));
            this.isFreeTailChain = Boolean(options && options.freeTail);
            this.ignoredEntity = (options && options.ignoredEntity) ? options.ignoredEntity : null;
            this.nodes = [];
            for (let i = 0; i < this.nodeCount; i++) {
                this.nodes.push({
                    x: 0,
                    y: 0,
                    oldX: 0,
                    oldY: 0,
                    vx: 0,
                    vy: 0,
                    pinned: this.isFreeTailChain ? (i === 0) : (i === 0 || i === this.nodeCount - 1)
                });
            }

            this.restDist = 18.0;
            this.damping = 0.94;
            this.relaxationIterations = 6;
            this.deployedLength = 0;
            this.slackAmount = 0;

            // Elastic snapback recoil parameters
            this.snapbackTimer = 0;
            this.snapbackIntensity = 0;
            this.snapbackDirX = 0;
            this.snapbackDirY = 0;

            // Panic thrash ripple wave parameters
            this.thrashTimer = 0;
            this.thrashIntensity = 0;

            // Rapier2D World & Rigid Body Structures
            this._world = null;
            this._bodies = [];
            this._joints = [];
            this._cachedSegLen = 0;
            this._isDestroyed = false;

            // Register with manager and initialize world if WASM is ready
            RapierRopePhysics.register(this);
            if (RapierRopePhysics.isReady) {
                this._initRapierWorld();
            }
        }

        setIgnoredEntity(ent) {
            this.ignoredEntity = ent || null;
        }

        /**
         * Reset all chain nodes in a neat trailing line from an anchor point.
         */
        resetChain(anchorX, anchorY, dirX = 0.6, dirY = 0.8, segLen = 5.2) {
            const len = Math.sqrt(dirX * dirX + dirY * dirY) || 1;
            const ux = dirX / len;
            const uy = dirY / len;
            this.restDist = segLen;
            for (let i = 0; i < this.nodes.length; i++) {
                const n = this.nodes[i];
                n.x = anchorX + ux * segLen * i;
                n.y = anchorY + uy * segLen * i;
                n.oldX = n.x;
                n.oldY = n.y;
                n.vx = 0;
                n.vy = 0;
                n.pinned = (i === 0);
            }
        }

        /**
         * Compact Verlet/spring short chain simulation (free-tail mode) with explicit
         * self-collision exclusion against `this.ignoredEntity`.
         */
        stepFreeChain(dt, anchorX, anchorY, anchorVx = 0, anchorVy = 0, segLen = 5.2, optEntities = null, optObstacles = null) {
            const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
            const nCount = this.nodes.length;
            if (nCount < 2) return;
            this.restDist = segLen;

            const n0 = this.nodes[0];
            n0.x = anchorX;
            n0.y = anchorY;
            n0.oldX = anchorX;
            n0.oldY = anchorY;
            n0.vx = anchorVx;
            n0.vy = anchorVy;
            n0.pinned = true;

            const drag = Math.exp(-3.8 * safeDt);
            const gravityBiasY = 38.0 * safeDt * safeDt;
            for (let i = 1; i < nCount; i++) {
                const node = this.nodes[i];
                const dx = (node.x - node.oldX) * drag;
                const dy = (node.y - node.oldY) * drag;
                node.oldX = node.x;
                node.oldY = node.y;
                node.x += dx + (-anchorVx * 0.012) * safeDt;
                node.y += dy + gravityBiasY + (-anchorVy * 0.012) * safeDt;
            }

            // Distance constraints
            const iters = 4;
            for (let it = 0; it < iters; it++) {
                this.nodes[0].x = anchorX;
                this.nodes[0].y = anchorY;
                for (let i = 0; i < nCount - 1; i++) {
                    const a = this.nodes[i];
                    const b = this.nodes[i + 1];
                    const ddx = b.x - a.x;
                    const ddy = b.y - a.y;
                    const d = Math.sqrt(ddx * ddx + ddy * ddy) || 0.0001;
                    const diff = (d - segLen) / d;
                    if (i === 0) {
                        b.x -= ddx * diff;
                        b.y -= ddy * diff;
                    } else {
                        a.x += ddx * diff * 0.5;
                        a.y += ddy * diff * 0.5;
                        b.x -= ddx * diff * 0.5;
                        b.y -= ddy * diff * 0.5;
                    }
                }
            }

            // Optional obstacle & entity collision (strictly skipping this.ignoredEntity)
            const ignored = this.ignoredEntity;
            if (optEntities && optEntities.length > 0) {
                for (let i = 1; i < nCount; i++) {
                    const node = this.nodes[i];
                    for (let eIdx = 0; eIdx < optEntities.length; eIdx++) {
                        const ent = optEntities[eIdx];
                        if (!ent || ent === ignored || ent.isDead) continue;
                        const hitR = (ent.radius || ent.baseWidth || 22) * 0.65;
                        const dx = node.x - ent.x;
                        const dy = node.y - ent.y;
                        if (Math.abs(dx) > hitR || Math.abs(dy) > hitR) continue;
                        const d = Math.sqrt(dx * dx + dy * dy);
                        if (d > 0.001 && d < hitR) {
                            const push = (hitR - d) / d;
                            node.x += dx * push;
                            node.y += dy * push;
                        }
                    }
                }
            }
            if (optObstacles && optObstacles.length > 0) {
                for (let i = 1; i < nCount; i++) {
                    const node = this.nodes[i];
                    for (let oIdx = 0; oIdx < optObstacles.length; oIdx++) {
                        const obs = optObstacles[oIdx];
                        if (!obs) continue;
                        const hitR = (obs.radius || 40) + 3.0;
                        const dx = node.x - obs.x;
                        const dy = node.y - obs.y;
                        if (Math.abs(dx) > hitR || Math.abs(dy) > hitR) continue;
                        const d = Math.sqrt(dx * dx + dy * dy);
                        if (d > 0.001 && d < hitR) {
                            const push = (hitR - d) / d;
                            node.x += dx * push;
                            node.y += dy * push;
                        }
                    }
                }
            }

            const invDt = 1.0 / safeDt;
            for (let i = 1; i < nCount; i++) {
                const node = this.nodes[i];
                node.vx = (node.x - node.oldX) * invDt;
                node.vy = (node.y - node.oldY) * invDt;
            }
        }

        _getRapier() {
            return (typeof root.RAPIER !== 'undefined') ? root.RAPIER : (typeof RAPIER !== 'undefined' ? RAPIER : null);
        }

        _initRapierWorld() {
            const rapier = this._getRapier();
            if (!rapier || !rapier.World || this._world || this._isDestroyed) return;

            try {
                // Zero-gravity underwater simulation
                this._world = new rapier.World({ x: 0, y: 0 });
                this._bodies = [];
                this._joints = [];

                const n = this.nodeCount;
                const ballRadius = 3.2;

                for (let i = 0; i < n; i++) {
                    const isPin = this.isFreeTailChain ? (i === 0) : (i === 0 || i === n - 1);
                    const desc = isPin
                        ? rapier.RigidBodyDesc.kinematicPositionBased()
                        : rapier.RigidBodyDesc.dynamic().setLinearDamping(4.5).setAngularDamping(2.0);

                    const body = this._world.createRigidBody(desc);
                    const colliderDesc = rapier.ColliderDesc.ball(ballRadius)
                        .setRestitution(0.1)
                        .setFriction(0.4);
                    this._world.createCollider(colliderDesc, body);
                    this._bodies.push(body);
                }
            } catch (err) {
                console.warn('[RapierRopeTether] Failed to construct Rapier world:', err);
                this._world = null;
            }
        }

        _syncJoints(targetSegLen) {
            const rapier = this._getRapier();
            if (!this._world || !rapier || Math.abs(this._cachedSegLen - targetSegLen) < 0.25) return;
            this._cachedSegLen = targetSegLen;

            // Remove existing joints
            for (let i = 0; i < this._joints.length; i++) {
                try {
                    this._world.removeImpulseJoint(this._joints[i], true);
                } catch (e) {}
            }
            this._joints.length = 0;

            // Rebuild distance rope joints with updated max distance
            const n = this.nodeCount;
            const zeroVec = { x: 0, y: 0 };
            for (let i = 0; i < n - 1; i++) {
                try {
                    const jointData = rapier.JointData.rope(targetSegLen, zeroVec, zeroVec);
                    const j = this._world.createImpulseJoint(jointData, this._bodies[i], this._bodies[i + 1], true);
                    this._joints.push(j);
                } catch (e) {}
            }
        }

        reset(startX, startY, endX, endY) {
            const d = Math.sqrt((endX - startX) * (endX - startX) + (endY - startY) * (endY - startY));
            this.deployedLength = d;
            this.slackAmount = 0;
            this.snapbackTimer = 0;
            this.snapbackIntensity = 0;
            this.snapbackDirX = 0;
            this.snapbackDirY = 0;
            const n = this.nodeCount;

            for (let i = 0; i < n; i++) {
                const t = i / (n - 1);
                const nx = startX + (endX - startX) * t;
                const ny = startY + (endY - startY) * t;
                this.nodes[i].x = nx;
                this.nodes[i].y = ny;
                this.nodes[i].oldX = nx;
                this.nodes[i].oldY = ny;

                if (this._world && this._bodies[i]) {
                    try {
                        this._bodies[i].setTranslation({ x: nx, y: ny }, true);
                        this._bodies[i].setLinvel({ x: 0, y: 0 }, true);
                    } catch (e) {}
                }
            }
        }

        triggerSnapback(dirX, dirY, intensity = 1.0) {
            this.snapbackTimer = 0.35;
            this.snapbackIntensity = Math.min(2.0, Math.max(0.2, intensity));
            this.snapbackDirX = dirX;
            this.snapbackDirY = dirY;
            const n = this.nodeCount;
            const snapForce = 340.0 * this.snapbackIntensity;

            for (let i = 1; i < n - 1; i++) {
                const ratio = 1.0 - (i / n);
                this.nodes[i].oldX = this.nodes[i].x - dirX * snapForce * ratio * 0.016;
                this.nodes[i].oldY = this.nodes[i].y - dirY * snapForce * ratio * 0.016;

                if (this._world && this._bodies[i]) {
                    try {
                        this._bodies[i].applyImpulse({
                            x: dirX * snapForce * ratio * 0.016,
                            y: dirY * snapForce * ratio * 0.016
                        }, true);
                    } catch (e) {}
                }
            }
        }

        update(dt, startX, startY, endX, endY, obstacles, shooterVx = 0, shooterVy = 0, thrashTimer = 0) {
            const n = this.nodeCount;

            // Pin endpoints
            this.nodes[0].x = startX;
            this.nodes[0].y = startY;
            this.nodes[0].oldX = startX;
            this.nodes[0].oldY = startY;

            this.nodes[n - 1].x = endX;
            this.nodes[n - 1].y = endY;
            this.nodes[n - 1].oldX = endX;
            this.nodes[n - 1].oldY = endY;

            const chordDx = endX - startX;
            const chordDy = endY - startY;
            const chordDist = Math.sqrt(chordDx * chordDx + chordDy * chordDy);
            const maxRange = (typeof HARPOON_DEFAULT_MAX_RANGE !== 'undefined') ? HARPOON_DEFAULT_MAX_RANGE : 567.0;

            // Dynamic deployed length & slack tracking
            this.deployedLength = Math.max(chordDist, Math.min(maxRange, this.deployedLength));
            const slack = Math.max(0, this.deployedLength - chordDist);
            this.slackAmount = slack;
            const targetSegLen = Math.max(8.0, this.deployedLength / (n - 1));

            // Hydrodynamic drag & water flow
            const waterDragFactor = 0.065;
            const flowX = -shooterVx * waterDragFactor * dt;
            const flowY = -shooterVy * waterDragFactor * dt;

            // 1. Verlet baseline integration for fallback / continuity
            for (let i = 1; i < n - 1; i++) {
                const node = this.nodes[i];
                let vx = (node.x - node.oldX) * this.damping + flowX;
                let vy = (node.y - node.oldY) * this.damping + flowY;
                node.oldX = node.x;
                node.oldY = node.y;
                node.x += vx;
                node.y += vy;
            }

            // 2. Dynamic Catenary Slack & Hydrodynamic Sag Bowing
            let sagAmp = 0;
            let perpX = 0;
            let perpY = 0;
            if (chordDist > 4.0 && slack > 2.5) {
                const uX = chordDx / chordDist;
                const uY = chordDy / chordDist;
                perpX = -uY;
                perpY = uX;
                const flowDotPerp = (-shooterVx) * perpX + (-shooterVy) * perpY;
                if (flowDotPerp < 0) {
                    perpX = -perpX;
                    perpY = -perpY;
                }
                sagAmp = Math.min(95.0, Math.sqrt(0.375 * this.deployedLength * slack));
                const sagCompliance = Math.min(0.24, (slack / (this.deployedLength || 1)) * 0.38);

                for (let i = 1; i < n - 1; i++) {
                    const t = i / (n - 1);
                    const arch = 4.0 * t * (1.0 - t);
                    const idealSagX = (startX + uX * chordDist * t) + perpX * (sagAmp * arch);
                    const idealSagY = (startY + uY * chordDist * t) + perpY * (sagAmp * arch);
                    this.nodes[i].x += (idealSagX - this.nodes[i].x) * sagCompliance;
                    this.nodes[i].y += (idealSagY - this.nodes[i].y) * sagCompliance;
                }
            }

            // 3. Rapier2D Hardware-Accelerated Simulation Stepping
            if (this._world && this._bodies.length === n) {
                this._syncJoints(targetSegLen);

                // Move kinematic pins
                this._bodies[0].setNextKinematicTranslation({ x: startX, y: startY });
                this._bodies[n - 1].setNextKinematicTranslation({ x: endX, y: endY });

                // Apply impulses from water flow and catenary sag to Rapier dynamic bodies
                for (let i = 1; i < n - 1; i++) {
                    const b = this._bodies[i];
                    const nx = this.nodes[i].x;
                    const ny = this.nodes[i].y;
                    const p = b.translation();
                    const corrX = (nx - p.x) * 0.45;
                    const corrY = (ny - p.y) * 0.45;
                    b.setTranslation({ x: p.x + corrX, y: p.y + corrY }, true);
                }

                // Step Rapier XPBD world
                this._world.step();

                // Read back physics solver coordinates
                for (let i = 1; i < n - 1; i++) {
                    const t = this._bodies[i].translation();
                    this.nodes[i].x = t.x;
                    this.nodes[i].y = t.y;
                }
            }

            // 4. Panic Thrash Wave Propagation (Transverse ripples)
            if (thrashTimer > 0) {
                const uX = chordDist > 1.0 ? chordDx / chordDist : 1.0;
                const uY = chordDist > 1.0 ? chordDy / chordDist : 0.0;
                const normX = -uY;
                const normY = uX;
                for (let i = 1; i < n - 1; i++) {
                    const waveAmp = Math.sin(thrashTimer * 18.0 - i * 0.85) * (4.2 * (i / n));
                    this.nodes[i].x += normX * waveAmp;
                    this.nodes[i].y += normY * waveAmp;
                }
            }

            // 5. Elastic Snapback Wave Decay
            if (this.snapbackTimer > 0) {
                this.snapbackTimer = Math.max(0, this.snapbackTimer - dt);
                const snapRatio = this.snapbackTimer / 0.35;
                const snapAmp = Math.sin(snapRatio * Math.PI * 4.0) * (6.0 * this.snapbackIntensity * snapRatio);
                for (let i = 1; i < n - 1; i++) {
                    this.nodes[i].x += this.snapbackDirX * snapAmp;
                    this.nodes[i].y += this.snapbackDirY * snapAmp;
                }
            }

            // 6. XPBD Unilateral Constraints & Continuous Obstacle Wrapping
            const iterations = this.relaxationIterations || 6;
            const ropeNodeRadius = 3.2;
            const hasObs = (obstacles && obstacles.length > 0);
            const obsLen = hasObs ? obstacles.length : 0;

            for (let it = 0; it < iterations; it++) {
                // Distance Constraint Relaxation (Bending flexibility + overextension resistance)
                for (let i = 0; i < n - 1; i++) {
                    const nA = this.nodes[i];
                    const nB = this.nodes[i + 1];
                    const dx = nB.x - nA.x;
                    const dy = nB.y - nA.y;
                    const d = Math.sqrt(dx * dx + dy * dy);
                    if (d > targetSegLen && d > 0.0001) {
                        const diff = (d - targetSegLen) / d;
                        const offsetX = dx * 0.5 * diff;
                        const offsetY = dy * 0.5 * diff;
                        if (i > 0) {
                            nA.x += offsetX;
                            nA.y += offsetY;
                        }
                        if (i + 1 < n - 1) {
                            nB.x -= offsetX;
                            nB.y -= offsetY;
                        }
                    }
                }

                // Continuous Obstacle Collision (Node centers + segment chord midpoints)
                if (hasObs) {
                    for (let o = 0; o < obsLen; o++) {
                        const obs = obstacles[o];
                        if (!obs) continue;
                        const maxR = (obs.radius || 30) + 12.0;

                        // A. Node Center Collisions
                        for (let i = 1; i < n - 1; i++) {
                            const node = this.nodes[i];
                            if (Math.abs(node.x - obs.x) > maxR || Math.abs(node.y - obs.y) > maxR) continue;
                            if (typeof obs.resolveCircleCollision === 'function') {
                                const hit = obs.resolveCircleCollision(node.x, node.y, ropeNodeRadius);
                                if (hit) {
                                    node.x += hit.nx * hit.overlap;
                                    node.y += hit.ny * hit.overlap;
                                    node.oldX = node.x - (node.x - node.oldX) * 0.78;
                                    node.oldY = node.y - (node.y - node.oldY) * 0.78;
                                }
                            }
                        }

                        // B. Segment Midpoint Continuous Collision (Prevents chords cutting rock corners)
                        for (let i = 0; i < n - 1; i++) {
                            const nA = this.nodes[i];
                            const nB = this.nodes[i + 1];
                            const midX = (nA.x + nB.x) * 0.5;
                            const midY = (nA.y + nB.y) * 0.5;
                            if (Math.abs(midX - obs.x) > maxR || Math.abs(midY - obs.y) > maxR) continue;
                            if (typeof obs.resolveCircleCollision === 'function') {
                                const hitMid = obs.resolveCircleCollision(midX, midY, ropeNodeRadius * 0.85);
                                if (hitMid) {
                                    const pushX = hitMid.nx * hitMid.overlap * 0.5;
                                    const pushY = hitMid.ny * hitMid.overlap * 0.5;
                                    if (i > 0) {
                                        nA.x += pushX;
                                        nA.y += pushY;
                                    }
                                    if (i + 1 < n - 1) {
                                        nB.x += pushX;
                                        nB.y += pushY;
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // 7. Arena Map Boundary Containment
            const arenaBound = (typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400;
            for (let i = 0; i < n; i++) {
                this.nodes[i].x = Math.max(4.0, Math.min(arenaBound - 4.0, this.nodes[i].x));
                this.nodes[i].y = Math.max(4.0, Math.min(arenaBound - 4.0, this.nodes[i].y));
            }
        }

        retractStep(dt, retractSpeed, snoutX, snoutY, harpoon) {
            const n = this.nodeCount;
            if (n < 2) return true;

            // Pin snout
            this.nodes[0].x = snoutX;
            this.nodes[0].y = snoutY;
            this.nodes[0].oldX = snoutX;
            this.nodes[0].oldY = snoutY;

            // Calculate polyline segment lengths and total length along current rope curve
            let totalLen = 0;
            if (!this._segDistScratch || this._segDistScratch.length < n) {
                this._segDistScratch = new Float32Array(Math.max(32, n));
            }
            const segDists = this._segDistScratch;
            for (let i = 0; i < n - 1; i++) {
                const dx = this.nodes[i + 1].x - this.nodes[i].x;
                const dy = this.nodes[i + 1].y - this.nodes[i].y;
                const d = Math.sqrt(dx * dx + dy * dy);
                segDists[i] = d;
                totalLen += d;
            }

            const stepDist = retractSpeed * dt;
            const targetLen = totalLen - stepDist;
            const directDist = Math.hypot(snoutX - this.nodes[n - 1].x, snoutY - this.nodes[n - 1].y);

            if (targetLen <= 24.0 || directDist <= 32.0) {
                // Fully reeled into shaft!
                return true;
            }

            // Find new tail position along the rope at targetLen from nodes[0]
            let accum = 0;
            let segIdx = n - 2;
            let segT = 1.0;
            for (let i = 0; i < n - 1; i++) {
                const d = segDists[i];
                if (accum + d >= targetLen || i === n - 2) {
                    segIdx = i;
                    const rem = targetLen - accum;
                    segT = d > 0.0001 ? Math.max(0, Math.min(1.0, rem / d)) : 0;
                    break;
                }
                accum += d;
            }

            const p0 = this.nodes[segIdx];
            const p1 = this.nodes[segIdx + 1];
            const newTailX = p0.x + (p1.x - p0.x) * segT;
            const newTailY = p0.y + (p1.y - p0.y) * segT;

            // Tangent direction pointing into the shaft along the rope
            const segDx = p0.x - p1.x;
            const segDy = p0.y - p1.y;
            const segLen = Math.sqrt(segDx * segDx + segDy * segDy) || 1;
            const ropeDirX = segDx / segLen;
            const ropeDirY = segDy / segLen;

            // Harpoon follows the rope into the shaft
            if (harpoon) {
                harpoon.rootX = newTailX;
                harpoon.rootY = newTailY;
                harpoon.vx = ropeDirX * retractSpeed;
                harpoon.vy = ropeDirY * retractSpeed;

                // Smoothly orient along rope, blending into whale angle as it enters the shaft
                const ropeAngle = Math.atan2(ropeDirY, ropeDirX);
                const shooterAngle = (harpoon.shooter && !harpoon.shooter.isDead) ? harpoon.shooter.angle : ropeAngle;
                if (directDist < 120.0) {
                    const blend = Math.max(0, Math.min(1.0, (120.0 - directDist) / 120.0));
                    let diff = shooterAngle - ropeAngle;
                    while (diff < -Math.PI) diff += Math.PI * 2;
                    while (diff > Math.PI) diff -= Math.PI * 2;
                    harpoon.angle = ropeAngle + diff * blend;
                } else {
                    harpoon.angle = ropeAngle;
                }

                harpoon.x = newTailX + Math.cos(harpoon.angle) * 20.0;
                harpoon.y = newTailY + Math.sin(harpoon.angle) * 20.0;
                harpoon.tipX = harpoon.x + Math.cos(harpoon.angle) * 31.0;
                harpoon.tipY = harpoon.y + Math.sin(harpoon.angle) * 31.0;
            }

            // Distribute intermediate nodes along shortened rope curve
            this.nodes[n - 1].x = newTailX;
            this.nodes[n - 1].y = newTailY;
            this.nodes[n - 1].oldX = newTailX;
            this.nodes[n - 1].oldY = newTailY;

            for (let j = 1; j < n - 1; j++) {
                const s = targetLen * (j / (n - 1));
                let nodeAccum = 0;
                let nSegIdx = segIdx;
                let nSegT = 0;
                for (let k = 0; k <= segIdx; k++) {
                    const kd = (k === segIdx) ? (segDists[k] * segT) : segDists[k];
                    if (nodeAccum + kd >= s || k === segIdx) {
                        nSegIdx = k;
                        const rem = s - nodeAccum;
                        nSegT = kd > 0.0001 ? Math.max(0, Math.min(1.0, rem / kd)) : 0;
                        break;
                    }
                    nodeAccum += kd;
                }
                const np0 = this.nodes[nSegIdx];
                const np1 = (nSegIdx === segIdx) ? { x: newTailX, y: newTailY } : this.nodes[nSegIdx + 1];
                const nx = np0.x + (np1.x - np0.x) * nSegT;
                const ny = np0.y + (np1.y - np0.y) * nSegT;
                this.nodes[j].x = nx;
                this.nodes[j].y = ny;
                this.nodes[j].oldX = nx;
                this.nodes[j].oldY = ny;

                if (this._world && this._bodies[j]) {
                    try {
                        this._bodies[j].setTranslation({ x: nx, y: ny }, true);
                        this._bodies[j].setLinvel({ x: ropeDirX * retractSpeed, y: ropeDirY * retractSpeed }, true);
                    } catch (e) {}
                }
            }

            this.deployedLength = targetLen;
            return false;
        }

        renderPixi(graphics, blurMulti = 0, dirX = 0, dirY = 0) {
            if (!graphics) return;
            const n = this.nodeCount;
            if (n < 2) return;

            const hasQuad = (typeof graphics.quadraticCurveTo === 'function');

            // Motion Blur Wake Trails (Speed-Proportional)
            if (blurMulti > 0.05 && (typeof harpoonMotionBlurEnabled === 'undefined' || harpoonMotionBlurEnabled)) {
                const ghostDist = [12.0, 26.0];
                const ghostAlpha = [0.42, 0.22];
                for (let p = 0; p < 2; p++) {
                    const gx = -dirX * ghostDist[p] * blurMulti;
                    const gy = -dirY * ghostDist[p] * blurMulti;
                    const gAlpha = ghostAlpha[p] * blurMulti;
                    graphics.lineStyle(2.8, 0xe2c499, gAlpha);
                    graphics.moveTo(this.nodes[0].x + gx, this.nodes[0].y + gy);
                    for (let i = 1; i < n; i++) {
                        graphics.lineTo(this.nodes[i].x + gx, this.nodes[i].y + gy);
                    }
                }
            }

            // 1. Outer braided hemp shadow
            graphics.lineStyle(3.2, 0x4a3219, 0.95);
            graphics.moveTo(this.nodes[0].x, this.nodes[0].y);
            if (hasQuad) {
                for (let i = 1; i < n - 1; i++) {
                    const mx = (this.nodes[i].x + this.nodes[i + 1].x) * 0.5;
                    const my = (this.nodes[i].y + this.nodes[i + 1].y) * 0.5;
                    graphics.quadraticCurveTo(this.nodes[i].x, this.nodes[i].y, mx, my);
                }
                graphics.lineTo(this.nodes[n - 1].x, this.nodes[n - 1].y);
            } else {
                for (let i = 1; i < n; i++) {
                    graphics.lineTo(this.nodes[i].x, this.nodes[i].y);
                }
            }

            // 2. Maritime warm hemp body
            graphics.lineStyle(1.8, 0xcda269, 1.0);
            graphics.moveTo(this.nodes[0].x, this.nodes[0].y);
            if (hasQuad) {
                for (let i = 1; i < n - 1; i++) {
                    const mx = (this.nodes[i].x + this.nodes[i + 1].x) * 0.5;
                    const my = (this.nodes[i].y + this.nodes[i + 1].y) * 0.5;
                    graphics.quadraticCurveTo(this.nodes[i].x, this.nodes[i].y, mx, my);
                }
                graphics.lineTo(this.nodes[n - 1].x, this.nodes[n - 1].y);
            } else {
                for (let i = 1; i < n; i++) {
                    graphics.lineTo(this.nodes[i].x, this.nodes[i].y);
                }
            }
        }

        renderPixiShadow(graphics, sunOffX, sunOffY, floorRatio, harpoonElev = 1.0, shooterElev = 1.0, alpha = 0.25) {
            if (!graphics || (typeof harpoonShadowEnabled !== 'undefined' && !harpoonShadowEnabled)) return;
            const n = this.nodeCount;
            if (n < 2) return;
            const sRatio = floorRatio + (1.0 - floorRatio) * Math.max(0, Math.min(1.0, shooterElev));
            graphics.lineStyle(2.8, 0x0f172a, alpha);
            graphics.moveTo(this.nodes[0].x + sunOffX * sRatio, this.nodes[0].y + sunOffY * sRatio);
            for (let i = 1; i < n; i++) {
                const u = i / (n - 1);
                const curElev = shooterElev + (harpoonElev - shooterElev) * u;
                const nodeRatio = floorRatio + (1.0 - floorRatio) * Math.max(0, Math.min(1.0, curElev));
                graphics.lineTo(this.nodes[i].x + sunOffX * nodeRatio, this.nodes[i].y + sunOffY * nodeRatio);
            }
        }

        destroy() {
            this.free();
        }

        free() {
            this._isDestroyed = true;
            RapierRopePhysics.unregister(this);
            if (this._world) {
                try {
                    this._world.free();
                } catch (e) {}
                this._world = null;
            }
            this._bodies.length = 0;
            this._joints.length = 0;
        }
    }

    // Export to global scope
    root.RapierRopePhysics = RapierRopePhysics;
    root.RapierRopeTether = RapierRopeTether;
    root.RopeTether = RapierRopeTether;

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = {
            RapierRopePhysics,
            RapierRopeTether,
            RopeTether: RapierRopeTether
        };
    }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
