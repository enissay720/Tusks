const _aliveScratch = [];
let _maxAliveHalfW = 180;
function _lowerBoundAliveX(alive, count, targetX) {
    let lo = 0;
    let hi = count;
    while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (alive[mid].x < targetX) lo = mid + 1;
        else hi = mid;
    }
    return lo;
}
const _spawnSpark = (x, y, vx, vy, color) => (typeof getPooledSpark === 'function') ? getPooledSpark(x, y, vx, vy, color) : new Spark(x, y, vx, vy, color);
const _spawnBubble = (x, y, vx, vy, impactSpd, isDash) => (typeof getPooledBubbleParticle === 'function') ? getPooledBubbleParticle(x, y, vx, vy, impactSpd, isDash) : new BubbleParticle(x, y, vx, vy, impactSpd, isDash);
const _spawnBlood = (x, y, vx, vy, color) => (typeof getPooledBloodDroplet === 'function') ? getPooledBloodDroplet(x, y, vx, vy, color) : new BloodDroplet(x, y, vx, vy, color);

function resolveCollisions() {
    _aliveScratch.length = 0;
    let maxHalfW = 0;
    let hasLivingSquid = false;
    for (let i = 0; i < entities.length; i++) {
        const e = entities[i];
        if (e && !e.isDead) {
            if (e.isSquid) hasLivingSquid = true;
            // Compute tight per-entity spine AABB once per collision step
            const nodes = e.nodes;
            if (nodes && nodes.length > 0) {
                let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                for (let n = 0; n < nodes.length; n++) {
                    const nd = nodes[n];
                    const r = nd.radius || 14;
                    if (nd.x - r < minX) minX = nd.x - r;
                    if (nd.x + r > maxX) maxX = nd.x + r;
                    if (nd.y - r < minY) minY = nd.y - r;
                    if (nd.y + r > maxY) maxY = nd.y + r;
                }
                e._bbMinX = minX;
                e._bbMaxX = maxX;
                e._bbMinY = minY;
                e._bbMaxY = maxY;
                const hwL = e.x - minX;
                const hwR = maxX - e.x;
                if (hwL > maxHalfW) maxHalfW = hwL;
                if (hwR > maxHalfW) maxHalfW = hwR;
            } else {
                const bw = e.baseWidth || 28;
                e._bbMinX = e.x - bw;
                e._bbMaxX = e.x + bw;
                e._bbMinY = e.y - bw;
                e._bbMaxY = e.y + bw;
                if (bw > maxHalfW) maxHalfW = bw;
            }
            _aliveScratch.push(e);
        }
    }
    _maxAliveHalfW = maxHalfW;
    const alive = _aliveScratch;
    const count = alive.length;

    // In-place X-axis insertion sort (zero allocations, O(N) on coherent frames) for sweep-and-prune
    for (let i = 1; i < count; i++) {
        const cur = alive[i];
        const cx = cur.x;
        let j = i - 1;
        while (j >= 0 && alive[j].x > cx) {
            alive[j + 1] = alive[j];
            j--;
        }
        alive[j + 1] = cur;
    }

    // Only rebuild RBush when living squids need external getNearbyEntities() queries;
    // blood, splatter, ragdoll, and ink collisions use zero-alloc binary-search X-sweeps on `alive`.
    if (hasLivingSquid && count > 5 && typeof rebuildEntitySpatialIndex === 'function') {
        rebuildEntitySpatialIndex(alive);
    }

    if (typeof resolveObstacleCollisions === "function") resolveObstacleCollisions(alive, count);
    // 1. Alive-to-Alive Soft Body Repulsion (Sweep-and-Prune + Tight Spine AABB Culling)
    const hasDensity = (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled);
    const hasSfx = (typeof sfx !== 'undefined' && sfx);
    for (let i = 0; i < count; i++) {
        const a = alive[i];
        const aNodes = a.nodes;
        const aLen = aNodes.length;
        const aBbMinX = a._bbMinX, aBbMaxX = a._bbMaxX, aBbMinY = a._bbMinY, aBbMaxY = a._bbMaxY;
        const aDens = (hasDensity && typeof a.getDensity === 'function') ? a.getDensity() : 1.0;

        for (let j = i + 1; j < count; j++) {
            const b = alive[j];
            if (b.x - a.x > 360) break;
            if (b._bbMinX > aBbMaxX || b._bbMaxX < aBbMinX || b._bbMinY > aBbMaxY || b._bbMaxY < aBbMinY) continue;

            const bNodes = b.nodes;
            const bLen = bNodes.length;
            let massWeightA = 1.0;
            let massWeightB = 1.0;
            if (hasDensity) {
                const bDens = (typeof b.getDensity === 'function') ? b.getDensity() : 1.0;
                massWeightA = Math.max(0.20, Math.min(2.5, (bDens / (aDens + bDens)) * 2));
                massWeightB = Math.max(0.20, Math.min(2.5, (aDens / (aDens + bDens)) * 2));
            }

            for (let naIdx = 0; naIdx < aLen; naIdx++) {
                const na = aNodes[naIdx];
                const naR = na.radius;
                for (let nbIdx = 0; nbIdx < bLen; nbIdx++) {
                    const nb = bNodes[nbIdx];
                    const minDist = naR + nb.radius;
                    const dx = nb.x - na.x;
                    if (dx > minDist || dx < -minDist) continue;
                    const dy = nb.y - na.y;
                    if (dy > minDist || dy < -minDist) continue;
                    const d2 = dx * dx + dy * dy;

                    if (d2 < minDist * minDist && d2 > 0.0001) {
                        const d = Math.sqrt(d2);
                        const overlap = minDist - d;
                        const invD = 1.0 / d;
                        const nx = dx * invD;
                        const ny = dy * invD;

                        const push = overlap * 0.22;
                        const weightA = (1.0 - (naIdx / aLen) * 0.4) * massWeightA;
                        const weightB = (1.0 - (nbIdx / bLen) * 0.4) * massWeightB;

                        // Sound effects for body collisions and rubbing (measured from approach velocity)
                        if (hasSfx) {
                            const dvx = a.vx - b.vx;
                            const dvy = a.vy - b.vy;
                            const relSpeedSq = dvx * dvx + dvy * dvy;
                            if (relSpeedSq > 100) {
                                const relSpeed = Math.sqrt(relSpeedSq);
                                const midX = (na.x + nb.x) * 0.5;
                                const midY = (na.y + nb.y) * 0.5;
                                const isRoboWhale = (a.archetype === 'ROBO' || b.archetype === 'ROBO' || a.isRobo || b.isRobo);
                                if (relSpeed > 55) {
                                    sfx.playBodyBumpAt(midX, midY, relSpeed, isRoboWhale);
                                } else if (overlap > 1.2) {
                                    sfx.playBodyRubAt(midX, midY, relSpeed, isRoboWhale);
                                }
                            }
                        }

                        const pushForceX = nx * push * 6;
                        const pushForceY = ny * push * 6;
                        a.vx -= pushForceX * weightA;
                        a.vy -= pushForceY * weightA;
                        b.vx += pushForceX * weightB;
                        b.vy += pushForceY * weightB;

                        // Direct segment displacement & rotational torque so off-center impacts twist both head and body
                        const segDisp = overlap * 0.14;
                        na.x -= nx * segDisp * massWeightA;
                        na.y -= ny * segDisp * massWeightA;
                        nb.x += nx * segDisp * massWeightB;
                        nb.y += ny * segDisp * massWeightB;
                        if (typeof a.applyCollisionTorque === 'function') {
                            a.applyCollisionTorque(na.x, na.y, -pushForceX * weightA, -pushForceY * weightA, 2.2);
                        }
                        if (typeof b.applyCollisionTorque === 'function') {
                            b.applyCollisionTorque(nb.x, nb.y, pushForceX * weightB, pushForceY * weightB, 2.2);
                        }

                        a.bumpMemoryTimer = 1.5;
                        a.lastBumpedEntity = b;
                        b.bumpMemoryTimer = 1.5;
                        b.lastBumpedEntity = a;
                        break;
                    }
                }
            }
        }
    }
    if (typeof resolveTuskCombatCollisions === "function") resolveTuskCombatCollisions(alive, count);
    if (typeof resolveWeaponCombatCollisions === "function") resolveWeaponCombatCollisions(alive, count);
    // 4. Blood Particle Collisions (Spatial Query & Bounding Early-Outs)
    if (bloodyEffectEnabled && bloodCollisionsOn && bloodDroplets.length > 0) {
        for (let dIdx = 0; dIdx < bloodDroplets.length; dIdx++) {
            const drop = bloodDroplets[dIdx];
            if (drop.life <= 0) continue;

            const loIdx = _lowerBoundAliveX(alive, count, drop.x - 180);
            const hiX = drop.x + 180;

            for (let eIdx = loIdx; eIdx < count; eIdx++) {
                const ent = alive[eIdx];
                if (ent.x > hiX) break;
                if (ent.isDead) continue;
                if (Math.abs(drop.y - ent.y) > 180) continue;

                for (let nIdx = 0; nIdx < ent.nodes.length; nIdx++) {
                    const node = ent.nodes[nIdx];
                    const r = node.radius + drop.size;
                    const dx = drop.x - node.x;
                    if (Math.abs(dx) > r) continue;
                    const dy = drop.y - node.y;
                    if (Math.abs(dy) > r) continue;
                    const d2 = dx * dx + dy * dy;

                    if (d2 < r * r && d2 > 0.0001) {
                        const d = Math.sqrt(d2);
                        const nx = dx / d;
                        const ny = dy / d;
                        drop.x = node.x + nx * (r + 1.2);
                        drop.y = node.y + ny * (r + 1.2);
                        const dot = drop.vx * nx + drop.vy * ny;
                        drop.vx = (drop.vx - 1.6 * dot * nx) * 0.72 + ent.vx * 0.35;
                        drop.vy = (drop.vy - 1.6 * dot * ny) * 0.72 + ent.vy * 0.35;
                        break;
                    }
                }
            }
        }
    }
    // 4b. Body Matter Splatter Particle vs Live Entity Collisions (probabilistic per chunk)
    if (typeof particles !== 'undefined' && particles && particles.length > 0) {
        for (let pIdx = 0; pIdx < particles.length; pIdx++) {
            const chunk = particles[pIdx];
            if (!chunk || !chunk.isMatterSplatter || chunk.life <= 0 || chunk.settled || !chunk.canCollide || chunk.entityHitCooldown > 0) continue;

            const cr = chunk.size || 4;
            const searchSpan = cr + maxHalfW;
            const loIdx = _lowerBoundAliveX(alive, count, chunk.x - searchSpan);
            const hiX = chunk.x + searchSpan;

            for (let eIdx = loIdx; eIdx < count; eIdx++) {
                const ent = alive[eIdx];
                if (ent.x > hiX) break;
                if (!ent || ent.isDead || !ent.nodes || ent.nodes.length === 0) continue;
                if (ent._bbMinX !== undefined) {
                    if (chunk.x + cr < ent._bbMinX || chunk.x - cr > ent._bbMaxX || chunk.y + cr < ent._bbMinY || chunk.y - cr > ent._bbMaxY) {
                        continue;
                    }
                }

                let bounced = false;
                for (let nIdx = 0; nIdx < ent.nodes.length; nIdx++) {
                    const node = ent.nodes[nIdx];
                    const r = (node.radius || 12) + (chunk.size || 4) * 0.7;
                    const dx = chunk.x - node.x;
                    if (dx > r || dx < -r) continue;
                    const dy = chunk.y - node.y;
                    if (dy > r || dy < -r) continue;
                    const d2 = dx * dx + dy * dy;
                    if (d2 < r * r && d2 > 0.0001) {
                        const d = Math.sqrt(d2);
                        const nx = dx / d;
                        const ny = dy / d;
                        chunk.x = node.x + nx * (r + 1.0);
                        chunk.y = node.y + ny * (r + 1.0);
                        const dot = chunk.vx * nx + chunk.vy * ny;
                        if (dot < 0) {
                            const bounce = chunk.isMechanical ? 1.5 : 1.25;
                            const retain = chunk.isMechanical ? 0.62 : 0.45;
                            chunk.vx = (chunk.vx - bounce * dot * nx) * retain + (ent.vx || 0) * 0.30;
                            chunk.vy = (chunk.vy - bounce * dot * ny) * retain + (ent.vy || 0) * 0.30;
                            chunk.spin = -chunk.spin * 0.55;
                        }
                        chunk.entityHitCooldown = 0.08;
                        bounced = true;
                        break;
                    }
                }
                if (bounced) break;
            }
        }
    }
    if (typeof resolveMineralDepositCollisions === "function") resolveMineralDepositCollisions(alive, count);
    // 5. Ragdoll vs Entity Collisions (with spatial broadphase & AABB pruning)
    if (ragdollCollisionsOn) {
        for (let pIdx = 0; pIdx < ragdollPieces.length; pIdx++) {
            const piece = ragdollPieces[pIdx];
            if (piece.life <= 0 || !piece.nodes || piece.nodes.length === 0) continue;
            let wasBumped = false;
            const pHead = piece.nodes[0];
            const loIdx = _lowerBoundAliveX(alive, count, pHead.x - 360);
            const hiX = pHead.x + 360;

            for (let eIdx = loIdx; eIdx < count; eIdx++) {
                const ent = alive[eIdx];
                if (ent.x > hiX) break;
                if (Math.abs(pHead.y - ent.y) > 360) continue;
                const tusk = ent.getTuskLine();
                for (let rnIdx = 0; rnIdx < piece.nodes.length; rnIdx++) {
                    const rn = piece.nodes[rnIdx];
                    const hitR = rn.radius + 8;
                    const tdx = tusk.tipX - rn.x;
                    if (Math.abs(tdx) >= hitR) continue;
                    const tdy = tusk.tipY - rn.y;
                    if (Math.abs(tdy) >= hitR) continue;
                    if (tdx * tdx + tdy * tdy < hitR * hitR) {
                        const pushAngle = ent.angle;
                        const impX = Math.cos(pushAngle) * 75 * globalBounce;
                        const impY = Math.sin(pushAngle) * 75 * globalBounce;
                        for (let nIdx = 0; nIdx < piece.nodes.length; nIdx++) {
                            const n = piece.nodes[nIdx];
                            n.vx += impX;
                            n.vy += impY;
                        }
                        ent.vx -= Math.cos(pushAngle) * 30;
                        ent.vy -= Math.sin(pushAngle) * 30;
                        wasBumped = true;
                        break;
                    }
                }

                for (let enIdx = 0; enIdx < ent.nodes.length; enIdx++) {
                    const en = ent.nodes[enIdx];
                    for (let rnIdx = 0; rnIdx < piece.nodes.length; rnIdx++) {
                        const rn = piece.nodes[rnIdx];
                        const minDist = en.radius + rn.radius;
                        const dx = rn.x - en.x;
                        if (Math.abs(dx) >= minDist) continue;
                        const dy = rn.y - en.y;
                        if (Math.abs(dy) >= minDist) continue;
                        const d2 = dx * dx + dy * dy;

                        if (d2 < minDist * minDist && d2 > 0.0001) {
                            const d = Math.sqrt(d2);
                            const overlap = minDist - d;
                            const nx = dx / d;
                            const ny = dy / d;

                            for (let nIdx = 0; nIdx < piece.nodes.length; nIdx++) {
                                const n = piece.nodes[nIdx];
                                n.x += nx * overlap * 0.35;
                                n.y += ny * overlap * 0.35;
                                n.vx += nx * 18;
                                n.vy += ny * 18;
                            }
                            en.x -= nx * overlap * 0.25;
                            en.y -= ny * overlap * 0.25;
                            wasBumped = true;
                            break;
                        }
                    }
                }
            }

            if (wasBumped && typeof piece.solveConstraints === 'function') {
                piece.solveConstraints();
            }
        }
    }

    if (typeof checkWhaleFishCollisions === 'function') {
        checkWhaleFishCollisions();
    }
    if (typeof checkWhaleCrabCollisions === 'function') {
        checkWhaleCrabCollisions();
    }
    if (typeof checkWhaleSquidCollisions === 'function') {
        checkWhaleSquidCollisions();
    }
    if (typeof checkWhaleFaunaPushCollisions === 'function') {
        checkWhaleFaunaPushCollisions(true);
    }
    if (typeof checkWhaleSquidPushCollisions === 'function') {
        checkWhaleSquidPushCollisions();
    }
    if (typeof resolveInkCollisions === 'function') {
        resolveInkCollisions(alive, count);
    }
    if (typeof projectileManager !== 'undefined' && projectileManager) {
        const stepDt = (typeof dt !== 'undefined') ? dt : 0.016;
        projectileManager.update(stepDt, alive, obstacles);
    }
}

const _INK_CLOUD_MAX_SEGMENTS = 3;
const _inkFlipperPosScratch = { x: 0, y: 0, sockX: 0, sockY: 0, angle: 0 };
const _inkShieldLineScratch = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 0, dirY: 1, normalX: 1, normalY: 0, length: 0, radius: 0, thickness: 12 };
const _inkWeaponLineScratch = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 1, dirY: 0, length: 0, radius: 6 };

/**
 * Checks active Squid ink clouds against living whale spine segments and flippers
 * and applies per-segment/flipper ink splotches with lifetime decay and a 3-segment cap per cloud.
 */
function resolveInkCollisions(alive, count) {
    if (typeof inkParticles === 'undefined' || !inkParticles || inkParticles.length === 0) return;
    const hasGrabbables = (typeof grabbableItems !== 'undefined' && Array.isArray(grabbableItems) && grabbableItems.length > 0);
    if ((!alive || count <= 0) && !hasGrabbables) return;

    const distSegFn = (typeof distToSegment === 'function') ? distToSegment : null;

    for (let k = 0; k < inkParticles.length; k++) {
        const ip = inkParticles[k];
        if (!ip || ip.life <= 0 || ip.alpha <= 0.12) continue;

        const inkHitR = (ip.kind === 'streak') ? ((ip.radius || 8) * 0.50) : ((ip.radius || 10) * 0.82);
        if (inkHitR <= 0.1) continue;

        const hasInkHelpers = (typeof ip.getInkChance === 'function' && typeof ip.hasCheckedInkTarget === 'function' && typeof ip.markInkTargetChecked === 'function');
        const cloudCapReached = ((ip.inkedSegmentCount || 0) >= _INK_CLOUD_MAX_SEGMENTS);
        const inkSpanX = inkHitR + _maxAliveHalfW + 80;
        const loIdx = (alive && count > 0) ? _lowerBoundAliveX(alive, count, ip.x - inkSpanX) : count;
        const hiX = ip.x + inkSpanX;
        let hitAny = false;

        if (alive && count > 0) for (let eIdx = loIdx; eIdx < count; eIdx++) {
            const ent = alive[eIdx];
            if (ent.x > hiX) break;
            if (!ent || ent.isDead || ent.isSquid || !ent.nodes || ent.nodes.length === 0) continue;
            if (typeof ent.applySegmentInk !== 'function') continue;
            const entInvuln = Boolean(
                ent.invulnTimer > 0
                || ent.hitGraceTimer > 0
                || ent.protectionTimer > 0
                || (ent.isPlayer && (
                    (typeof cheatInvincible !== 'undefined' && cheatInvincible)
                    || (typeof isSettingsOpen === 'function' && isSettingsOpen())
                    || (typeof isPlacementMode !== 'undefined' && isPlacementMode)
                ))
            );
            if (entInvuln) continue;

            if (ent._bbMinX !== undefined) {
                const padS = (ent.isShieldRaised && !ent.isShieldBashing) ? 80 : 0;
                if (ip.x + inkHitR < ent._bbMinX - padS || ip.x - inkHitR > ent._bbMaxX + padS ||
                    ip.y + inkHitR < ent._bbMinY - padS || ip.y - inkHitR > ent._bbMaxY + padS) {
                    continue;
                }
            }

            // Milestone 6: Deflect incoming ink particles on raised (non-bashing) shields
            if (ent.isShieldRaised && !ent.isShieldBashing && ent.heldShield
                && !ent.heldShield.isBroken && !ent.heldShield.isDead && !ent.heldShield.isBashing) {
                const shd = ent.heldShield;
                const sLine = (typeof shd.getSegmentLine === 'function')
                    ? shd.getSegmentLine(_inkShieldLineScratch)
                    : (typeof getShieldSegmentLine === 'function' ? getShieldSegmentLine(shd, _inkShieldLineScratch) : null);
                if (sLine && sLine.length > 0) {
                    const shdHitR = inkHitR + (sLine.thickness || 12) * 0.85 + 6;
                    const sMidX = (sLine.rootX + sLine.tipX) * 0.5;
                    const sMidY = (sLine.rootY + sLine.tipY) * 0.5;
                    const sDist = distSegFn
                        ? distSegFn(ip.x, ip.y, sLine.rootX, sLine.rootY, sLine.tipX, sLine.tipY)
                        : Math.hypot(ip.x - sMidX, ip.y - sMidY);
                    if (sDist <= shdHitR) {
                        let snx = (typeof sLine.normalX === 'number') ? sLine.normalX : Math.cos(ent.angle || 0);
                        let sny = (typeof sLine.normalY === 'number') ? sLine.normalY : Math.sin(ent.angle || 0);
                        if ((ip.x - ent.x) * snx + (ip.y - ent.y) * sny < 0) {
                            snx = -snx;
                            sny = -sny;
                        }
                        const vDotN = (ip.vx || 0) * snx + (ip.vy || 0) * sny;
                        if (vDotN < 0) {
                            ip.vx = (ip.vx || 0) - 1.85 * vDotN * snx;
                            ip.vy = (ip.vy || 0) - 1.85 * vDotN * sny;
                        } else {
                            ip.vx = (ip.vx || 0) + snx * 65;
                            ip.vy = (ip.vy || 0) + sny * 65;
                        }
                        ip.x += snx * 4.5;
                        ip.y += sny * 4.5;
                        // Milestone 7: Stamp inked decal onto the shield that blocked/deflected the ink
                        if (typeof shd.applyInk === 'function') {
                            shd.applyInk(ip);
                        }
                        hitAny = true;
                        continue;
                    }
                }
            }

            const nLen = ent.nodes.length;
            let whaleHit = false;
            const canInkMore = ((ip.inkedSegmentCount || 0) < _INK_CLOUD_MAX_SEGMENTS);

            if (canInkMore) {
                for (let nIdx = 0; nIdx < nLen; nIdx++) {
                    if ((ip.inkedSegmentCount || 0) >= _INK_CLOUD_MAX_SEGMENTS) break;
                    const node = ent.nodes[nIdx];
                    const sumR = (node.radius || 14) + inkHitR;
                    const dx = ip.x - node.x;
                    if (dx > sumR || dx < -sumR) continue;
                    const dy = ip.y - node.y;
                    if (dy > sumR || dy < -sumR) continue;

                    if (dx * dx + dy * dy <= sumR * sumR) {
                        whaleHit = true;
                        if (hasInkHelpers) {
                            if (ip.hasCheckedInkTarget(ent, nIdx)) continue;
                            ip.markInkTargetChecked(ent, nIdx);
                            if (Math.random() >= ip.getInkChance()) continue;
                        }
                        if (ent.applySegmentInk(nIdx, ip)) {
                            ip.inkedSegmentCount = (ip.inkedSegmentCount || 0) + 1;
                            hitAny = true;
                        }
                    }
                }

                // Flipper ink checks (count toward the same per-cloud 3-segment cap)
                if ((ip.inkedSegmentCount || 0) < _INK_CLOUD_MAX_SEGMENTS &&
                    !ent.isMothership &&
                    typeof ent.applyFlipperInk === 'function' &&
                    typeof getWhaleFlipperWorldPos === 'function') {
                    const flipR = (ent.baseWidth || 28) * 0.36 + inkHitR;
                    const flipRSq = flipR * flipR;
                    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
                        if ((ip.inkedSegmentCount || 0) >= _INK_CLOUD_MAX_SEGMENTS) break;
                        const side = (sideIdx === 0) ? 'left' : 'right';
                        const partId = (sideIdx === 0) ? -1 : -2;
                        if (typeof ent.isFlipperSevered === 'function' && ent.isFlipperSevered(side)) continue;
                        const fPos = getWhaleFlipperWorldPos(ent, side, _inkFlipperPosScratch);
                        if (!fPos) continue;
                        const minFX = (fPos.sockX < fPos.x ? fPos.sockX : fPos.x) - flipR;
                        const maxFX = (fPos.sockX > fPos.x ? fPos.sockX : fPos.x) + flipR;
                        if (ip.x < minFX || ip.x > maxFX) continue;
                        const minFY = (fPos.sockY < fPos.y ? fPos.sockY : fPos.y) - flipR;
                        const maxFY = (fPos.sockY > fPos.y ? fPos.sockY : fPos.y) + flipR;
                        if (ip.y < minFY || ip.y > maxFY) continue;

                        let isHitFlipper = false;
                        if (distSegFn) {
                            isHitFlipper = distSegFn(ip.x, ip.y, fPos.sockX, fPos.sockY, fPos.x, fPos.y) <= flipR;
                        } else {
                            const mx = (fPos.sockX + fPos.x) * 0.5;
                            const my = (fPos.sockY + fPos.y) * 0.5;
                            const fdx = ip.x - mx;
                            const fdy = ip.y - my;
                            isHitFlipper = (fdx * fdx + fdy * fdy <= flipRSq);
                        }
                        if (!isHitFlipper) continue;

                        whaleHit = true;
                        if (hasInkHelpers) {
                            if (ip.hasCheckedInkTarget(ent, partId)) continue;
                            ip.markInkTargetChecked(ent, partId);
                            if (Math.random() >= ip.getInkChance()) continue;
                        }
                        if (ent.applyFlipperInk(side, ip)) {
                            ip.inkedSegmentCount = (ip.inkedSegmentCount || 0) + 1;
                            hitAny = true;
                        }
                    }
                }
            }

            // Dashing whale ink disorientation: deflect heading & velocity off-course while preserving dash speed
            if (whaleHit && ent.isDashing && !(ent.inkDisorientCooldown > 0)) {
                const sign = (Math.random() < 0.5) ? -1 : 1;
                const magRad = (25 + Math.random() * 35) * (Math.PI / 180);
                const deltaTheta = sign * magRad;
                const normAng = (typeof normalizeAngle === 'function')
                    ? normalizeAngle
                    : (a) => Math.atan2(Math.sin(a), Math.cos(a));

                ent.angle = normAng((ent.angle || 0) + deltaTheta);
                if (ent.isInked && typeof ent._inkShakeBaseAngle === 'number') {
                    ent._inkShakeBaseAngle = normAng(ent._inkShakeBaseAngle + deltaTheta);
                }
                if (typeof ent.angularVelocity === 'number') {
                    ent.angularVelocity *= 0.25;
                }

                const vx = ent.vx || 0;
                const vy = ent.vy || 0;
                if (vx !== 0 || vy !== 0) {
                    const cosD = Math.cos(deltaTheta);
                    const sinD = Math.sin(deltaTheta);
                    ent.vx = vx * cosD - vy * sinD;
                    ent.vy = vx * sinD + vy * cosD;
                }
                ent.inkDisorientCooldown = 0.45;
            }
        }

        // Also apply squid ink to grabbable items (armor clumps, weapons, shields, throwables)
        if (hasGrabbables) {
            for (let gi = 0; gi < grabbableItems.length; gi++) {
                const gItem = grabbableItems[gi];
                if (!gItem || gItem.isDead || typeof gItem.applyInk !== 'function') continue;
                const gc = gItem.carrier;
                if (gc && (
                    gc.invulnTimer > 0
                    || gc.hitGraceTimer > 0
                    || gc.protectionTimer > 0
                    || (gc.isPlayer && (
                        (typeof cheatInvincible !== 'undefined' && cheatInvincible)
                        || (typeof isSettingsOpen === 'function' && isSettingsOpen())
                    || (typeof isPlacementMode !== 'undefined' && isPlacementMode)
                    ))
                )) continue;
                let itemHit = false;
                if (gItem.isShield && !gItem.isBroken) {
                    const sLine = (typeof gItem.getSegmentLine === 'function')
                        ? gItem.getSegmentLine(_inkShieldLineScratch)
                        : (typeof getShieldSegmentLine === 'function' ? getShieldSegmentLine(gItem, _inkShieldLineScratch) : null);
                    if (sLine && sLine.length > 0) {
                        const shR = inkHitR + (sLine.thickness || 12) * 0.75 + 4;
                        const sDist = distSegFn
                            ? distSegFn(ip.x, ip.y, sLine.rootX, sLine.rootY, sLine.tipX, sLine.tipY)
                            : Math.hypot(ip.x - (sLine.rootX + sLine.tipX) * 0.5, ip.y - (sLine.rootY + sLine.tipY) * 0.5);
                        if (sDist <= shR) itemHit = true;
                    }
                } else if (gItem.isWeapon || gItem.isTrident) {
                    const wLine = (typeof gItem.getSegmentLine === 'function')
                        ? gItem.getSegmentLine(_inkWeaponLineScratch)
                        : (typeof getWeaponSegmentLine === 'function' ? getWeaponSegmentLine(gItem, _inkWeaponLineScratch) : null);
                    if (wLine && wLine.length > 0) {
                        const wR = inkHitR + Math.max(gItem.radius || 10, wLine.radius || 8) + 4;
                        const wDist = distSegFn
                            ? distSegFn(ip.x, ip.y, wLine.rootX, wLine.rootY, wLine.tipX, wLine.tipY)
                            : Math.hypot(ip.x - wLine.tipX, ip.y - wLine.tipY);
                        if (wDist <= wR) itemHit = true;
                    }
                    if (!itemHit && gItem.isFlail && gItem.chain && gItem.chain.headBody && gItem.chain.headBody.position) {
                        const hp = gItem.chain.headBody.position;
                        const hr = (gItem.radius || 13.5) + inkHitR;
                        const hdx = ip.x - hp.x, hdy = ip.y - hp.y;
                        if (hdx * hdx + hdy * hdy <= hr * hr) itemHit = true;
                    }
                } else {
                    const sumR = (gItem.radius || 16) + inkHitR;
                    const dx = ip.x - gItem.x;
                    if (dx <= sumR && dx >= -sumR) {
                        const dy = ip.y - gItem.y;
                        if (dy <= sumR && dy >= -sumR && dx * dx + dy * dy <= sumR * sumR) {
                            itemHit = true;
                        }
                    }
                }
                if (itemHit) {
                    gItem.applyInk(ip);
                    hitAny = true;
                }
            }
        }

        if (hitAny) {
            ip.vx *= 0.94;
            ip.vy *= 0.94;
        }
    }
}