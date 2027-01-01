// Pre-allocated zero-allocation constants & scratch objects for Trident ballistics
const _TRIDENT_DMG_V_MIN = 200;
const _TRIDENT_DMG_V_MAX = 2200;
const _TRIDENT_MAX_RAW_DMG = 187.5; // +50% over original 125 HP cap
// Armor-pen speed thresholds shifted 30% lower than original [520, 1000, 1400] px/s
const _TRIDENT_PEN_V_25 = 364;  // 0.70 * 520 px/s
const _TRIDENT_PEN_V_50 = 700;  // 0.70 * 1000 px/s
const _TRIDENT_PEN_V_75 = 980;  // 0.70 * 1400 px/s
const _TRIDENT_CLIP_V_MIN = 420;
const _TRIDENT_CLIP_V_MAX = 1550;
const _TRIDENT_CLIP_P_MAX = 0.62;

const _tridentLineScratchA = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 1, dirY: 0, length: 0, radius: 9 };
const _tridentLineScratchB = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 1, dirY: 0, length: 0, radius: 8 };
const _tridentShieldLineScratch = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 0, dirY: 1, normalX: 1, normalY: 0, length: 0, radius: 0, thickness: 12 };
const _tridentSegSegScratch = { x1: 0, y1: 0, x2: 0, y2: 0, dSq: Infinity };
const _tridentHitScratch = { x: 0, y: 0, nx: 0, ny: 0, overlap: 0 };
const _obsRayHitScratch = { x: 0, y: 0, nx: 0, ny: 0, t: 0, hit: false };
const _nodeRayHitScratch = { x: 0, y: 0, nx: 0, ny: 0, t: Infinity, segIndex: -1, ub: 0.5, hit: false, fromFallback: false };
const _tridentVelScratch = { vx: 0, vy: 0, bodyVx: 0, bodyVy: 0, muscleVx: 0, muscleVy: 0 };
const _tridentPierceSegs = new Int16Array(3);

/**
 * Exact zero-allocation raycast vs. rendered whale/squid node contour.
 * Matches pixi_whale_geometry.js 1:1 (each node circle radius + tapered left/right
 * tangent borders connecting adjacent nodes) so embedded Tridents and Harpoons sit
 * flush in the visible skin outline with zero floating gap or through-body drift.
 */
function _raycastEntityNodesSurface(nodes, x1, y1, x2, y2, out) {
    const res = out || _nodeRayHitScratch;
    res.hit = false;
    res.t = Infinity;
    res.segIndex = -1;
    res.ub = 0.5;
    res.fromFallback = false;
    if (!nodes || nodes.length === 0) return null;

    const sdx = x2 - x1;
    const sdy = y2 - y1;
    const segLenSq = sdx * sdx + sdy * sdy;
    if (segLenSq < 1e-6) return null;

    const nCount = nodes.length;
    for (let i = 0; i < nCount; i++) {
        const nd = nodes[i];
        if (!nd) continue;
        const cx = nd.x;
        const cy = nd.y;
        const r = Math.max(2, nd.radius || 12);

        // 1. Disc entry test (first intersection along ray where dot(normal, sdir) < 0)
        const fx = x1 - cx;
        const fy = y1 - cy;
        const b = 2 * (fx * sdx + fy * sdy);
        const c = fx * fx + fy * fy - r * r;
        const disc = b * b - 4 * segLenSq * c;
        if (disc >= 0) {
            const sqrtD = Math.sqrt(disc);
            const t1 = (-b - sqrtD) / (2 * segLenSq);
            if (t1 >= 0 && t1 <= 1 && t1 < res.t) {
                const hx = x1 + sdx * t1;
                const hy = y1 + sdy * t1;
                const nx = (hx - cx) / r;
                const ny = (hy - cy) / r;
                if (nx * sdx + ny * sdy <= 0) {
                    res.hit = true;
                    res.t = t1;
                    res.x = hx;
                    res.y = hy;
                    res.nx = nx;
                    res.ny = ny;
                    res.segIndex = i;
                    res.ub = 0;
                }
            }
        }

        // 2. Left/right tapered side-border edges connecting node i -> node i+1
        if (i < nCount - 1) {
            const nb = nodes[i + 1];
            if (!nb) continue;
            const ex = nb.x - cx;
            const ey = nb.y - cy;
            const eLen = Math.sqrt(ex * ex + ey * ey);
            if (eLen < 0.001) continue;
            const onx = -ey / eLen;
            const ony = ex / eLen;
            const rb = Math.max(2, nb.radius || 12);

            for (let side = 0; side < 2; side++) {
                const sign = side === 0 ? 1 : -1;
                const ax = cx + onx * (r * sign);
                const ay = cy + ony * (r * sign);
                const bx = nb.x + onx * (rb * sign);
                const by = nb.y + ony * (rb * sign);
                const qx = bx - ax;
                const qy = by - ay;
                const denom = sdx * qy - sdy * qx;
                if (Math.abs(denom) < 1e-8) continue;
                const px = ax - x1;
                const py = ay - y1;
                const t = (px * qy - py * qx) / denom;
                const u = (px * sdy - py * sdx) / denom;
                if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && t < res.t) {
                    const qLen = Math.sqrt(qx * qx + qy * qy) || 1;
                    // Outward edge normal facing away from the spine segment
                    let enx = (qy / qLen);
                    let eny = (-qx / qLen);
                    if (enx * (onx * sign) + eny * (ony * sign) < 0) {
                        enx = -enx;
                        eny = -eny;
                    }
                    if (enx * sdx + eny * sdy <= 0) {
                        res.hit = true;
                        res.t = t;
                        res.x = x1 + sdx * t;
                        res.y = y1 + sdy * t;
                        res.nx = enx;
                        res.ny = eny;
                        res.segIndex = u <= 0.5 ? i : (i + 1);
                        res.ub = u;
                    }
                }
            }
        }
    }
    return res.hit ? res : null;
}

/**
 * Resolves the exact visual skin entry point for embedding a weapon into a whale/squid.
 * 1) Sweeps the real ray against the tapered node contour.
 * 2) If started inside (fast tick / post-slice re-anchor), casts back along -dir to find the near skin.
 * 3) If grazing just outside the real skin (inside hitRad halo or past cut stump), snaps to preferred node rim.
 */
function _resolveNodeEmbedPoint(nodes, preferredIdx, ux, uy, sx, sy, ex, ey, halfReach, out) {
    const res = out || _nodeRayHitScratch;
    if (_raycastEntityNodesSurface(nodes, sx, sy, ex, ey, res)) {
        res.fromFallback = false;
        return res;
    }

    // Extended backward ray along incoming axis handles tunneling/started-inside cleanly
    const backDist = Math.max(80, (halfReach || 30) * 2.5 + 48);
    if (_raycastEntityNodesSurface(nodes, ex - ux * backDist, ey - uy * backDist, ex + ux * 12, ey + uy * 12, res)) {
        res.fromFallback = false;
        return res;
    }

    // Grazing/post-cut fallback: snap onto visual skin boundary of preferred node facing incoming weapon
    if (!nodes || nodes.length === 0) return null;
    const pIdx = Math.max(0, Math.min(nodes.length - 1, preferredIdx | 0));
    const nd = nodes[pIdx] || nodes[0];
    const r = Math.max(2, nd.radius || 12);
    const nx = -ux;
    const ny = -uy;
    res.hit = true;
    res.t = 1;
    res.x = nd.x + nx * r;
    res.y = nd.y + ny * r;
    res.nx = nx;
    res.ny = ny;
    res.segIndex = pIdx;
    res.ub = 0;
    res.fromFallback = true;
    return res;
}

/**
 * Embeds a Harpoon tip flush into a target's visual segment outline (matching obstacle hEmbedPx = 8.0)
 * and returns the exact node index owning the pierced surface point.
 */
function _embedHarpoonIntoNodes(harpoon, nodes, preferredIdx) {
    if (!harpoon || !nodes || nodes.length === 0) return Math.max(0, preferredIdx | 0);
    const ang = Number.isFinite(harpoon.angle) ? harpoon.angle : 0;
    const cosH = Math.cos(ang);
    const sinH = Math.sin(ang);
    const curTipX = (harpoon.tipX !== undefined) ? harpoon.tipX : (harpoon.x + cosH * 31.0);
    const curTipY = (harpoon.tipY !== undefined) ? harpoon.tipY : (harpoon.y + sinH * 31.0);
    const curRootX = (harpoon.rootX !== undefined) ? harpoon.rootX : (harpoon.x - cosH * 20.0);
    const curRootY = (harpoon.rootY !== undefined) ? harpoon.rootY : (harpoon.y - sinH * 20.0);
    const startX = (harpoon.prevTipX !== undefined) ? harpoon.prevTipX : (curRootX - cosH * 16.0);
    const startY = (harpoon.prevTipY !== undefined) ? harpoon.prevTipY : (curRootY - sinH * 16.0);

    const hit = _resolveNodeEmbedPoint(nodes, preferredIdx, cosH, sinH, startX, startY, curTipX + cosH * 10.0, curTipY + sinH * 10.0, 31.0, _nodeRayHitScratch);
    if (!hit) return Math.max(0, Math.min(nodes.length - 1, preferredIdx | 0));

    const attachIdx = Math.max(0, Math.min(nodes.length - 1, hit.segIndex >= 0 ? hit.segIndex : (preferredIdx | 0)));
    const segR = Math.max(2, (nodes[attachIdx] && nodes[attachIdx].radius) ? nodes[attachIdx].radius : 12);
    const hEmbedPx = Math.min(8.0, Math.max(3.0, segR * 1.15));
    const embTipX = hit.x + cosH * hEmbedPx;
    const embTipY = hit.y + sinH * hEmbedPx;
    harpoon.tipX = embTipX;
    harpoon.tipY = embTipY;
    harpoon.x = embTipX - cosH * 31.0;
    harpoon.y = embTipY - sinH * 31.0;
    harpoon.rootX = harpoon.x - cosH * 20.0;
    harpoon.rootY = harpoon.y - sinH * 20.0;
    return attachIdx;
}

function _getTridentArmorPenRatio(speed) {
    if (speed < _TRIDENT_PEN_V_25) return 0.00;
    if (speed < _TRIDENT_PEN_V_50) return 0.25;
    if (speed < _TRIDENT_PEN_V_75) return 0.50;
    return 0.75;
}

function _getTridentClipChance(speed) {
    if (speed <= _TRIDENT_CLIP_V_MIN) return 0.0;
    const t = Math.min(1.0, (speed - _TRIDENT_CLIP_V_MIN) / (_TRIDENT_CLIP_V_MAX - _TRIDENT_CLIP_V_MIN));
    return t * _TRIDENT_CLIP_P_MAX;
}

// ProjectileManager Coordinator & Global Exports
/**
 * Centralized Projectile Manager
 * High-performance, zero-allocation coordinator for all projectiles, collision passes, and Pixi rendering.
 */
class ProjectileManager {
    constructor() {
        this.projectiles = [];
        this._aliveWhalesScratch = [];
    }

    register(proj) {
        if (!proj) return;
        if (!this.projectiles.includes(proj)) {
            this.projectiles.push(proj);
        }
    }

    unregister(proj) {
        const idx = this.projectiles.indexOf(proj);
        if (idx !== -1) {
            this.projectiles.splice(idx, 1);
        }
    }

    reset() {
        for (let i = 0; i < this.projectiles.length; i++) {
            const p = this.projectiles[i];
            if (typeof p.dock === 'function') p.dock();
            else p.deactivate();
        }
        this.projectiles.length = 0;
    }

    update(dt, entities, obstacles) {
        if (this.projectiles.length === 0) return;

        // Cache alive whales in zero-allocation scratch buffer
        this._aliveWhalesScratch.length = 0;
        if (entities) {
            for (let i = 0; i < entities.length; i++) {
                const e = entities[i];
                if (e && !e.isDead) this._aliveWhalesScratch.push(e);
            }
        }
        const aliveWhales = this._aliveWhalesScratch;
        const aliveCount = aliveWhales.length;

        for (let pIdx = this.projectiles.length - 1; pIdx >= 0; pIdx--) {
            const proj = this.projectiles[pIdx];
            if (!proj) {
                this.projectiles.splice(pIdx, 1);
                continue;
            }

            proj.update(dt, obstacles);

            // Active collision sweeps for airborne or unanchored dragged harpoons
            if (proj.type === 'HARPOON' && (proj.state === 'FLYING' || proj.state === 'UNANCHORED')) {
                this.checkHarpoonCollisions(proj, aliveWhales, aliveCount, obstacles);
            } else if ((proj.type === 'TRIDENT' || proj.isTrident) && proj.state === 'projectile') {
                // Ballistic Trident collision: velocity damage, tiered armor pen, multi-pierce, clip-through, deflection & stick
                this.checkThrownWeaponCollisions(proj, aliveWhales, aliveCount, obstacles);
            }
        }
    }

    /**
     * Ballistic Trident hit detection:
     * - Velocity-scaled 0–187.5 HP raw damage
     * - 4-tier non-splitting armor penetration (full damage to armor + 0% / 25% / 50% / 75% to segment)
     * - Angle-dependent 1–3 segment pierce with per-throw segment deduplication
     * - Speed-scaled clip-through vs. held weapons and raised shields
     * - Mid-air weapon momentum deflection & durability wear
     * - Raised shield stick (direct) or reflect (glancing)
     * - Harpoon-style sticking with 1.0–2.0 s fall-off timer
     */
    checkThrownWeaponCollisions(proj, aliveWhales, count, obstacles) {
        if (!proj || proj.isDead || proj.isBroken || proj.state !== 'projectile') return;
        const speed = Math.sqrt((proj.vx || 0) * (proj.vx || 0) + (proj.vy || 0) * (proj.vy || 0));
        if (speed <= 40) {
            if (typeof proj.deactivate === 'function') proj.deactivate();
            return;
        }
        const tipX = (proj.tipX !== undefined) ? proj.tipX : proj.x;
        const tipY = (proj.tipY !== undefined) ? proj.tipY : proj.y;
        const rootX = (proj.rootX !== undefined) ? proj.rootX : proj.x;
        const rootY = (proj.rootY !== undefined) ? proj.rootY : proj.y;
        const hitRad = Math.max(8, proj.radius || 9);
        const dirX = (speed > 0.001) ? (proj.vx / speed) : Math.cos(proj.angle || 0);
        const dirY = (speed > 0.001) ? (proj.vy / speed) : Math.sin(proj.angle || 0);

        // 1. Obstacle collision sweep using exact visual-surface raycast (zero floating gap on concave rocks/planks!)
        if (obstacles && obstacles.length > 0) {
            const sweepStartX = rootX - dirX * 8;
            const sweepStartY = rootY - dirY * 8;
            for (let o = 0; o < obstacles.length; o++) {
                const obs = obstacles[o];
                if (!obs) continue;
                const obsR = (obs.radius || 30) + hitRad;
                if (Math.abs(tipX - obs.x) > obsR + 56 && Math.abs(proj.x - obs.x) > obsR + 56 && Math.abs(rootX - obs.x) > obsR + 56) continue;
                if (Math.abs(tipY - obs.y) > obsR + 56 && Math.abs(proj.y - obs.y) > obsR + 56 && Math.abs(rootY - obs.y) > obsR + 56) continue;

                let surfaceHit = null;
                if (typeof obs.raycastVisualSurface === 'function') {
                    surfaceHit = obs.raycastVisualSurface(sweepStartX, sweepStartY, tipX, tipY, _obsRayHitScratch);
                } else if (typeof obs.resolveCircleCollision === 'function') {
                    const cHit = obs.resolveCircleCollision(tipX, tipY, 0);
                    if (cHit) {
                        _obsRayHitScratch.x = tipX + cHit.nx * cHit.overlap;
                        _obsRayHitScratch.y = tipY + cHit.ny * cHit.overlap;
                        _obsRayHitScratch.nx = cHit.nx;
                        _obsRayHitScratch.ny = cHit.ny;
                        _obsRayHitScratch.hit = true;
                        surfaceHit = _obsRayHitScratch;
                    }
                } else {
                    const dx = tipX - obs.x;
                    const dy = tipY - obs.y;
                    const d = Math.sqrt(dx * dx + dy * dy);
                    if (d < (obs.radius || 30) && d > 0.001) {
                        _obsRayHitScratch.nx = dx / d;
                        _obsRayHitScratch.ny = dy / d;
                        _obsRayHitScratch.x = obs.x + _obsRayHitScratch.nx * (obs.radius || 30);
                        _obsRayHitScratch.y = obs.y + _obsRayHitScratch.ny * (obs.radius || 30);
                        _obsRayHitScratch.hit = true;
                        surfaceHit = _obsRayHitScratch;
                    }
                }

                if (surfaceHit) {
                    // Embed the barbed spearhead tip 10px directly INTO the real obstacle outline
                    const embedPx = 10.0;
                    const fxX = surfaceHit.x;
                    const fxY = surfaceHit.y;
                    const ux = Math.cos(proj.angle || Math.atan2(dirY, dirX));
                    const uy = Math.sin(proj.angle || Math.atan2(dirY, dirX));
                    const halfLen = (proj.worldLength || 90) * 0.5;
                    const embTipX = fxX + ux * embedPx;
                    const embTipY = fxY + uy * embedPx;
                    proj.x = embTipX - ux * halfLen;
                    proj.y = embTipY - uy * halfLen;
                    proj.rootX = proj.x - ux * halfLen;
                    proj.rootY = proj.y - uy * halfLen;
                    proj.tipX = embTipX;
                    proj.tipY = embTipY;

                    if (typeof proj.attachToObstacle === 'function') {
                        proj.attachToObstacle(obs, -surfaceHit.nx, -surfaceHit.ny);
                    } else {
                        proj.vx = (proj.vx || 0) * -0.25;
                        proj.vy = (proj.vy || 0) * -0.25;
                        if (typeof proj.deactivate === 'function') proj.deactivate();
                    }

                    const obsCol = obs.baseColor || obs.woodColor || obs.ironColor || obs.color || '#6b7280';
                    if (typeof spawnHarpoonImpactFX === 'function') {
                        const outwardAngle = (surfaceHit.nx !== 0 || surfaceHit.ny !== 0)
                            ? Math.atan2(surfaceHit.ny, surfaceHit.nx)
                            : ((proj.angle || 0) + Math.PI);
                        spawnHarpoonImpactFX(fxX, fxY, outwardAngle, obsCol, false);
                    }
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                        sfx.playClashAt(fxX, fxY);
                    }
                    if (typeof particles !== 'undefined' && Array.isArray(particles)) {
                        const fnSp = (typeof _spawnSpark === 'function') ? _spawnSpark : (typeof getPooledSpark === 'function' ? getPooledSpark : null);
                        if (fnSp) {
                            for (let s = 0; s < 4; s++) {
                                particles.push(fnSp(fxX, fxY, (Math.random() - 0.5) * 80, (Math.random() - 0.5) * 80, '#facc15'));
                            }
                        }
                    }
                    if (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.particlesManager && typeof rendererPixi.particlesManager.emitSparks === 'function') {
                        rendererPixi.particlesManager.emitSparks(fxX, fxY, 14);
                    }
                    return;
                } else {
                    // Near-miss obstacle scrape FX (matches harpoon scrape behavior)
                    const obsRad = obs.radius || 30;
                    const dxSeg = tipX - rootX;
                    const dySeg = tipY - rootY;
                    const lenSq = dxSeg * dxSeg + dySeg * dySeg;
                    const tSeg = lenSq > 0.0001 ? Math.max(0, Math.min(1, ((obs.x - rootX) * dxSeg + (obs.y - rootY) * dySeg) / lenSq)) : 0;
                    const projX = rootX + tSeg * dxSeg;
                    const projY = rootY + tSeg * dySeg;
                    const distSq = (obs.x - projX) * (obs.x - projX) + (obs.y - projY) * (obs.y - projY);
                    const scrapeMargin = obsRad + 14.0;
                    if (distSq <= scrapeMargin * scrapeMargin) {
                        const obsId = obs.id !== undefined ? obs.id : o;
                        if (proj._scrapedObsSet && !proj._scrapedObsSet.has(obsId)) {
                            proj._scrapedObsSet.add(obsId);
                            const distObs = Math.sqrt(distSq) || 1;
                            const scrapeX = obs.x + ((projX - obs.x) / distObs) * obsRad;
                            const scrapeY = obs.y + ((projY - obs.y) / distObs) * obsRad;
                            const obsCol = obs.baseColor || obs.woodColor || obs.ironColor || obs.color || '#6b7280';
                            if (typeof spawnHarpoonScrapeFX === 'function') {
                                spawnHarpoonScrapeFX(scrapeX, scrapeY, Math.atan2(dirY, dirX), obsCol, speed);
                            }
                        }
                    }
                }
            }
        }

        const thrower = proj.thrower || null;
        const pMinX = Math.min(rootX, tipX) - hitRad;
        const pMaxX = Math.max(rootX, tipX) + hitRad;
        const pMinY = Math.min(rootY, tipY) - hitRad;
        const pMaxY = Math.max(rootY, tipY) + hitRad;
        const clipChance = _getTridentClipChance(speed);

        // 2. Held-weapon mid-air collision & momentum deflection (before hitting owner body)
        if (typeof _testWeaponVsWeapon === 'function' && typeof getWeaponSegmentLine === 'function') {
            const pLine = getWeaponSegmentLine(proj, _tridentLineScratchA);
            for (let i = 0; i < count; i++) {
                const owner = aliveWhales[i];
                if (!owner || owner.isDead || owner.isSquid) continue;
                if (owner === thrower && (proj.selfGraceTimer || 0) > 0) continue;
                if (thrower && thrower.team !== 0 && thrower.team === owner.team) continue;
                if (thrower && typeof areInLoveProtected === 'function' && areInLoveProtected(thrower, owner)) continue;
                if (owner.invulnTimer > 0 || owner.hitGraceTimer > 0 || owner.protectionTimer > 0
                    || (owner.isPlayer && ((typeof cheatInvincible !== 'undefined' && cheatInvincible) || (typeof isSettingsOpen === 'function' && isSettingsOpen()) || (typeof isPlacementMode !== 'undefined' && isPlacementMode)))) continue;
                if (owner._bbMinX !== undefined) {
                    if (pMaxX < owner._bbMinX - 160 || pMinX > owner._bbMaxX + 160 || pMaxY < owner._bbMinY - 160 || pMinY > owner._bbMaxY + 160) continue;
                }
                const wL = owner.leftFlipperItem || null;
                const wR = owner.rightFlipperItem || null;
                for (let wi = 0; wi < 2; wi++) {
                    const heldWep = (wi === 0) ? wL : wR;
                    if (!heldWep || heldWep === proj || heldWep.isDead || heldWep.isBroken) continue;
                    if (wi === 1 && heldWep === wL) continue;
                    if (heldWep.isShield || heldWep.category === 'shield' || heldWep.isArmorClump) continue;
                    if (!heldWep.isWeapon && heldWep.category !== 'weapon' && !heldWep.isTrident) continue;

                    const wLine = getWeaponSegmentLine(heldWep, _tridentLineScratchB);
                    if (!_testWeaponVsWeapon(proj, pLine, heldWep, wLine, _tridentHitScratch)) continue;
                    if (typeof proj.canDeflectFromWeapon === 'function' && !proj.canDeflectFromWeapon(heldWep, 0.14)) continue;

                    // Velocity-scaled clip-through check
                    if (clipChance > 0 && Math.random() < clipChance) {
                        proj.vx *= 0.88;
                        proj.vy *= 0.88;
                        continue;
                    }

                    const hX = _tridentHitScratch.x;
                    const hY = _tridentHitScratch.y;
                    let wvx = owner.vx || 0;
                    let wvy = owner.vy || 0;
                    if (typeof _getWeaponContactVelocity === 'function') {
                        _getWeaponContactVelocity(owner, heldWep, hX, hY, _tridentVelScratch);
                        wvx = _tridentVelScratch.vx;
                        wvy = _tridentVelScratch.vy;
                    }
                    const projMass = Math.max(0.25, proj.effectiveMass || proj.baseMass || 1.15);
                    const wepMass = Math.max(0.25, heldWep.effectiveMass || heldWep.baseMass || 1.0);
                    const massRatio = Math.max(0.45, Math.min(2.2, wepMass / projMass));

                    // Apply held weapon's momentum directly to the flying trident's velocity & spin
                    const relVx = wvx - (proj.vx || 0);
                    const relVy = wvy - (proj.vy || 0);
                    const relSpd = Math.sqrt(relVx * relVx + relVy * relVy);
                    const transfer = Math.min(1.35, 0.58 * massRatio);
                    proj.vx = (proj.vx || 0) * 0.48 + wvx * (0.52 * massRatio) + relVx * (0.28 * transfer);
                    proj.vy = (proj.vy || 0) * 0.48 + wvy * (0.52 * massRatio) + relVy * (0.28 * transfer);
                    const rx = hX - proj.x;
                    const ry = hY - proj.y;
                    const torque = (rx * relVy - ry * relVx) * 0.00055 * massRatio;
                    proj.angularVel = Math.max(-18, Math.min(18, (proj.angularVel || 0) + torque + (Math.random() - 0.5) * 2.0));

                    // Separate slightly along contact normal
                    if (_tridentHitScratch.overlap > 0.1) {
                        proj.x -= _tridentHitScratch.nx * (_tridentHitScratch.overlap + 2);
                        proj.y -= _tridentHitScratch.ny * (_tridentHitScratch.overlap + 2);
                    }
                    proj.selfGraceTimer = Math.max(proj.selfGraceTimer || 0, 0.10);

                    // Apply durability damage to both weapons
                    const durDmg = Math.max(6, Math.min(48, relSpd * 0.028 * massRatio));
                    if (typeof heldWep.applyDurabilityDamage === 'function') {
                        heldWep.applyDurabilityDamage(durDmg * 0.35);
                    }
                    if (typeof proj.applyDurabilityDamage === 'function') {
                        proj.applyDurabilityDamage(durDmg);
                    }
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                        sfx.playClashAt(hX, hY);
                    }
                    if (typeof spawnHarpoonImpactFX === 'function') {
                        spawnHarpoonImpactFX(hX, hY, Math.atan2(-_tridentHitScratch.ny, -_tridentHitScratch.nx), '#fbbf24', true);
                    }
                    if (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.particlesManager && typeof rendererPixi.particlesManager.emitSparks === 'function') {
                        rendererPixi.particlesManager.emitSparks(hX, hY, 12);
                    }
                    if (proj.isBroken || proj.isDead) {
                        if (typeof proj._unregisterFromProjectileMgr === 'function') proj._unregisterFromProjectileMgr();
                        return;
                    }
                    return;
                }
            }
        }

        // 3. Whale & Squid collision sweep: raised shield block/clip/stick/reflect + 0–187.5 velocity damage & multi-segment pierce
        const dmgNorm = Math.max(0, Math.min(1, (speed - _TRIDENT_DMG_V_MIN) / (_TRIDENT_DMG_V_MAX - _TRIDENT_DMG_V_MIN)));
        const rawDmg = dmgNorm * _TRIDENT_MAX_RAW_DMG;
        const penRatio = _getTridentArmorPenRatio(speed);
        const massFavor = proj.combatMassFavor || (1.0 + (Math.max(1, proj.lastThrowerLevel || 1) - 1) * 0.04);
        const abx = tipX - rootX;
        const aby = tipY - rootY;
        const abLenSq = abx * abx + aby * aby;
        const sqList = (typeof envSquids !== 'undefined' && Array.isArray(envSquids)) ? envSquids : null;
        const totalPass = sqList ? (count + sqList.length) : count;

        for (let i = 0; i < totalPass; i++) {
            const victim = (i < count) ? aliveWhales[i] : sqList[i - count];
            if (!victim || victim.isDead) continue;
            if (victim === thrower && (proj.selfGraceTimer || 0) > 0) continue;
            if (thrower && thrower.team !== 0 && thrower.team === victim.team) continue;
            if (thrower && typeof areInLoveProtected === 'function' && areInLoveProtected(thrower, victim)) continue;
            if (victim.invulnTimer > 0 || victim.hitGraceTimer > 0 || victim.protectionTimer > 0
                || (victim.isPlayer && ((typeof cheatInvincible !== 'undefined' && cheatInvincible) || (typeof isSettingsOpen === 'function' && isSettingsOpen()) || (typeof isPlacementMode !== 'undefined' && isPlacementMode)))) continue;
            if (proj._projHitWhales && proj._projHitWhales.has(victim)) continue;

            if (victim._bbMinX !== undefined) {
                if (pMaxX < victim._bbMinX || pMinX > victim._bbMaxX || pMaxY < victim._bbMinY || pMinY > victim._bbMaxY) continue;
            }

            const nodes = (victim.isSquid && victim.mantleNodes && victim.mantleNodes.length > 0) ? victim.mantleNodes : victim.nodes;
            if (!nodes || nodes.length === 0) continue;
            let hitSeg = -1;
            let hitX = tipX;
            let hitY = tipY;
            let hitUb = 0.5;
            for (let n = 0; n < nodes.length; n++) {
                const nd = nodes[n];
                const r = (nd.radius || 14) + hitRad;
                let cx = rootX;
                let cy = rootY;
                let tSeg = 0.5;
                if (abLenSq > 0.0001) {
                    tSeg = ((nd.x - rootX) * abx + (nd.y - rootY) * aby) / abLenSq;
                    if (tSeg < 0) tSeg = 0;
                    else if (tSeg > 1) tSeg = 1;
                    cx = rootX + abx * tSeg;
                    cy = rootY + aby * tSeg;
                }
                const dx = nd.x - cx;
                const dy = nd.y - cy;
                if (dx * dx + dy * dy <= r * r) {
                    hitSeg = n;
                    hitX = cx;
                    hitY = cy;
                    hitUb = tSeg;
                    break;
                }
            }
            // Check active raised shield blocking directly against shield surface first (so shields intercept before spine!)
            const activeShield = (!victim.isSquid && typeof _getActiveBlockingShield === 'function')
                ? _getActiveBlockingShield(victim)
                : null;
            let hitShieldDirect = false;
            let shieldHitX = tipX;
            let shieldHitY = tipY;
            if (activeShield && typeof _closestPointsSegSeg === 'function') {
                const sLine = (typeof activeShield.getSegmentLine === 'function')
                    ? activeShield.getSegmentLine(_tridentShieldLineScratch)
                    : (typeof getShieldSegmentLine === 'function' ? getShieldSegmentLine(activeShield, _tridentShieldLineScratch) : null);
                if (sLine) {
                    _closestPointsSegSeg(rootX, rootY, tipX, tipY, sLine.rootX, sLine.rootY, sLine.tipX, sLine.tipY, _tridentSegSegScratch);
                    const sHitR = hitRad + (sLine.thickness || 12) * 0.55;
                    if (_tridentSegSegScratch.dSq <= sHitR * sHitR) {
                        hitShieldDirect = true;
                        shieldHitX = (_tridentSegSegScratch.x1 + _tridentSegSegScratch.x2) * 0.5;
                        shieldHitY = (_tridentSegSegScratch.y1 + _tridentSegSegScratch.y2) * 0.5;
                    }
                }
            }

            if (hitSeg === -1 && !hitShieldDirect) continue;

            if (hitShieldDirect) {
                hitX = shieldHitX;
                hitY = shieldHitY;
            }
            const isBlockedArc = Boolean(activeShield && (
                hitShieldDirect ||
                ((typeof _isWeaponBlockedByShield === 'function')
                    ? _isWeaponBlockedByShield(thrower, victim, proj, tipX, tipY, hitX, hitY)
                    : true)
            ));
            if (activeShield && isBlockedArc) {
                const didClipShield = (clipChance > 0 && Math.random() < clipChance);
                if (didClipShield) {
                    proj.vx *= 0.84;
                    proj.vy *= 0.84;
                    if (hitSeg === -1) continue;
                } else {
                    const vAng = victim.angle || 0;
                    let sNormX = (typeof activeShield.normalX === 'number' && Number.isFinite(activeShield.normalX))
                        ? activeShield.normalX
                        : Math.cos(vAng);
                    let sNormY = (typeof activeShield.normalY === 'number' && Number.isFinite(activeShield.normalY))
                        ? activeShield.normalY
                        : Math.sin(vAng);
                    const sLen = Math.hypot(sNormX, sNormY);
                    if (sLen > 0.001) {
                        sNormX /= sLen;
                        sNormY /= sLen;
                    }
                    // Ensure sNorm faces incoming trident (dot(sNorm, dir) <= 0)
                    if (sNormX * dirX + sNormY * dirY > 0) {
                        sNormX = -sNormX;
                        sNormY = -sNormY;
                    }
                    const normalDot = Math.abs(dirX * sNormX + dirY * sNormY);

                    // Apply durability damage to shield and trident
                    const shdDmg = rawDmg * (proj.shieldBreakMult || 0.60);
                    if (typeof _applyShieldDurabilityHit === 'function') {
                        _applyShieldDurabilityHit(activeShield, shdDmg);
                    } else if (typeof activeShield.applyDurabilityDamage === 'function') {
                        activeShield.applyDurabilityDamage(shdDmg);
                    }
                    if (typeof proj.applyDurabilityDamage === 'function') {
                        proj.applyDurabilityDamage(Math.max(4, rawDmg * 0.28));
                    }

                    const _shdKbMult = (typeof SHIELD_CONFIG !== 'undefined' && SHIELD_CONFIG.blockKnockbackMult) ? SHIELD_CONFIG.blockKnockbackMult : 0.40;
                    const shdKb = (120 + speed * 0.16) * (proj.knockbackMult || 1.0) * massFavor * _shdKbMult;
                    victim.vx = (victim.vx || 0) + dirX * shdKb;
                    victim.vy = (victim.vy || 0) + dirY * shdKb;
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                        sfx.playClashAt(hitX, hitY);
                    }
                    if (typeof spawnHarpoonImpactFX === 'function') {
                        spawnHarpoonImpactFX(hitX, hitY, Math.atan2(sNormY, sNormX), activeShield.color || '#cbd5e1', true);
                    }
                    if (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.particlesManager && typeof rendererPixi.particlesManager.emitSparks === 'function') {
                        rendererPixi.particlesManager.emitSparks(hitX, hitY, 14);
                    }
                    if (proj.isBroken || proj.isDead) {
                        if (typeof proj._unregisterFromProjectileMgr === 'function') proj._unregisterFromProjectileMgr();
                        return;
                    }

                    // Branch on impact angle: direct/steep sticks to shield, glancing/shallow reflects
                    if (normalDot >= 0.45 && !activeShield.isBroken && !activeShield.isDead && typeof proj.attachToTarget === 'function') {
                        proj.attachToTarget(victim, -1, 0.5, -sNormX, -sNormY, true);
                    } else {
                        const vn = (proj.vx || 0) * sNormX + (proj.vy || 0) * sNormY;
                        const restitution = 0.58;
                        proj.vx = ((proj.vx || 0) - (1.0 + restitution) * vn * sNormX) * 0.85;
                        proj.vy = ((proj.vy || 0) - (1.0 + restitution) * vn * sNormY) * 0.85;
                        proj.x += sNormX * 8;
                        proj.y += sNormY * 8;
                        const cross = dirX * sNormY - dirY * sNormX;
                        proj.angularVel = (proj.angularVel || 0) + cross * 9.5;
                        if (proj._projHitWhales) proj._projHitWhales.add(victim);
                        const refSpd = Math.hypot(proj.vx, proj.vy);
                        if (refSpd <= 120 && typeof proj.deactivate === 'function') {
                            proj.deactivate();
                        }
                    }
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('weapon:projectile_hit', {
                            projectile: proj,
                            weaponType: proj.weaponType,
                            attacker: thrower,
                            victim,
                            segmentIndex: hitSeg,
                            damageDealt: 0,
                            blockedByShield: true,
                            armorPenetrated: false,
                            speed
                        });
                    }
                    return;
                }
            }

            // Angle-dependent multi-segment pierce (1 = perpendicular, 2 = oblique, 3 = shallow/lengthwise)
            const segCountMax = nodes.length;
            const prevIdx = hitSeg > 0 ? hitSeg - 1 : 0;
            const nextIdx = hitSeg + 1 < segCountMax ? hitSeg + 1 : segCountMax - 1;
            let tanX = Math.cos(victim.angle || 0);
            let tanY = Math.sin(victim.angle || 0);
            if (nextIdx > prevIdx) {
                const dxT = nodes[nextIdx].x - nodes[prevIdx].x;
                const dyT = nodes[nextIdx].y - nodes[prevIdx].y;
                const lenT = Math.hypot(dxT, dyT);
                if (lenT > 0.001) {
                    tanX = dxT / lenT;
                    tanY = dyT / lenT;
                }
            }
            const alignDot = dirX * tanX + dirY * tanY;
            const absAlign = Math.abs(alignDot);
            let pierceCount = 0;
            _tridentPierceSegs[pierceCount++] = hitSeg;
            if (absAlign >= 0.42 && segCountMax > 1) {
                if (absAlign >= 0.78) {
                    // Shallow / lengthwise skewer: hit up to 3 segments (hitIdx - 1, hitIdx, hitIdx + 1)
                    if (hitSeg - 1 >= 0) _tridentPierceSegs[pierceCount++] = hitSeg - 1;
                    if (hitSeg + 1 < segCountMax) _tridentPierceSegs[pierceCount++] = hitSeg + 1;
                } else {
                    // Oblique: hit 2 segments (hitIdx + nearest neighbor along flight vector)
                    const step = alignDot >= 0 ? 1 : -1;
                    const nbr = hitSeg + step;
                    if (nbr >= 0 && nbr < segCountMax) {
                        _tridentPierceSegs[pierceCount++] = nbr;
                    } else if (hitSeg - step >= 0 && hitSeg - step < segCountMax) {
                        _tridentPierceSegs[pierceCount++] = hitSeg - step;
                    }
                }
            }

            if (proj._projHitWhales) proj._projHitWhales.add(victim);

            let totalDealt = 0;
            let anyArmorPen = false;
            let hitHead = false;
            let severCutIdx = -1;
            for (let ps = 0; ps < pierceCount; ps++) {
                const sIdx = _tridentPierceSegs[ps];
                if (typeof proj.hasHitSegment === 'function' && proj.hasHitSegment(victim, sIdx)) continue;
                if (typeof proj.markSegmentHit === 'function') proj.markSegmentHit(victim, sIdx);
                if (sIdx === 0) hitHead = true;

                const segArmorHp = (!victim.isSquid && typeof _getSegmentArmorHp === 'function')
                    ? _getSegmentArmorHp(victim, sIdx)
                    : ((!victim.isSquid && typeof victim.armor === 'number') ? victim.armor : 0);

                let segDmg = rawDmg;
                if (segArmorHp > 0 && rawDmg > 0) {
                    const armorDmg = rawDmg;
                    segDmg = rawDmg * penRatio;
                    if (penRatio > 0) {
                        anyArmorPen = true;
                        proj.hasPenetratedArmor = true;
                    }
                    if (typeof _applyArmorHitDamage === 'function') {
                        _applyArmorHitDamage(victim, sIdx, armorDmg, proj.armorBreakMult || 1.0, 1.0);
                    } else if (typeof victim.armor === 'number' && victim.armor > 0) {
                        victim.armor = Math.max(0, victim.armor - armorDmg);
                    }
                }

                if (victim.isSquid) {
                    if (typeof killSquidWithTusk === 'function') killSquidWithTusk(victim, thrower);
                    totalDealt += segDmg;
                    break;
                }

                if (segDmg > 0 && typeof victim.applySegmentDamage === 'function') {
                    victim.applySegmentDamage(sIdx, segDmg);
                    totalDealt += segDmg;
                    if (typeof victim.getSegmentHp === 'function' && victim.getSegmentHp(sIdx) <= 0) {
                        if (severCutIdx === -1 || sIdx < severCutIdx) severCutIdx = sIdx;
                    }
                }
            }

            if (severCutIdx !== -1 && !victim.isDead && !victim.isSquid && typeof _severDepletedSegmentNoFx === 'function') {
                _severDepletedSegmentNoFx(thrower, victim, severCutIdx, dirX, dirY);
            }

            const kbMag = (180 + speed * 0.25) * (proj.knockbackMult || 1.0) * massFavor;
            victim.vx = (victim.vx || 0) + dirX * kbMag;
            victim.vy = (victim.vy || 0) + dirY * kbMag;
            if (typeof victim.applyCollisionTorque === 'function') {
                victim.applyCollisionTorque(hitX, hitY, dirX * kbMag, dirY * kbMag, 2.0);
            }
            if (!victim.isSquid && hitHead) {
                const rawDaze = Math.min(85, (18 + dmgNorm * 62) * (proj.concussiveMult || 0.85));
                if (typeof victim.addDazeHit === 'function') victim.addDazeHit(rawDaze);
                else if (typeof victim.addDaze === 'function') victim.addDaze(rawDaze * 0.80);
            }
            if (!victim.isSquid && totalDealt > 0) {
                const activeCapP = (typeof fpsCap !== 'undefined' && Number.isFinite(fpsCap)) ? fpsCap : 120;
                const effectiveFpsP = activeCapP > 0 ? activeCapP : 120;
                const hitstopP = 2 + Math.max(0, Math.floor((effectiveFpsP - 60) / 20));
                if ((victim.hitstopFrames || 0) < hitstopP) victim.hitstopFrames = hitstopP;
            }
            if (typeof victim.triggerReflexBlink === 'function') victim.triggerReflexBlink(0.22);
            if (typeof spawnHarpoonImpactFX === 'function') {
                spawnHarpoonImpactFX(hitX, hitY, Math.atan2(-dirY, -dirX), anyArmorPen ? '#cbd5e1' : (victim.color || '#ef4444'), anyArmorPen);
            }
            if (anyArmorPen && typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.particlesManager && typeof rendererPixi.particlesManager.emitSparks === 'function') {
                rendererPixi.particlesManager.emitSparks(hitX, hitY, 10);
            }

            if (typeof proj.applyDurabilityDamage === 'function' && rawDmg > 0) {
                proj.applyDurabilityDamage(Math.max(3, rawDmg * 0.16));
            }
            if (typeof GameEvents !== 'undefined') {
                GameEvents.emit('weapon:projectile_hit', {
                    projectile: proj,
                    weaponType: proj.weaponType,
                    attacker: thrower,
                    victim,
                    segmentIndex: hitSeg,
                    piercedSegments: pierceCount,
                    damageDealt: totalDealt,
                    rawDamage: rawDmg,
                    armorPenRatio: penRatio,
                    armorPenetrated: anyArmorPen,
                    speed
                });
            }

            if (proj.isBroken || proj.isDead) {
                if (typeof proj._unregisterFromProjectileMgr === 'function') proj._unregisterFromProjectileMgr();
                return;
            }

            if (!victim.isDead && typeof proj.attachToTarget === 'function') {
                // Embed the barbed trident tip flush into the real whale/squid segment outline (matches obstacle embed)
                const ux = Math.cos(proj.angle || Math.atan2(dirY, dirX));
                const uy = Math.sin(proj.angle || Math.atan2(dirY, dirX));
                const worldLen = proj.worldLength || 90;
                const halfLen = worldLen * 0.5;
                const surfHit = _resolveNodeEmbedPoint(
                    nodes,
                    hitSeg,
                    ux,
                    uy,
                    rootX - ux * 16,
                    rootY - uy * 16,
                    tipX + ux * (hitRad + 4),
                    tipY + uy * (hitRad + 4),
                    halfLen,
                    _nodeRayHitScratch
                );
                let attachSeg = hitSeg;
                let attachUb = hitUb;
                if (surfHit) {
                    attachSeg = Math.max(0, Math.min(nodes.length - 1, surfHit.segIndex >= 0 ? surfHit.segIndex : hitSeg));
                    attachUb = surfHit.ub;
                    const segR = Math.max(2, (nodes[attachSeg] && nodes[attachSeg].radius) ? nodes[attachSeg].radius : 12);
                    const maxEmbedPx = Math.min(10.0, worldLen * 0.11);
                    const embedPx = Math.min(maxEmbedPx, Math.max(3.0, segR * 1.15));
                    const embTipX = surfHit.x + ux * embedPx;
                    const embTipY = surfHit.y + uy * embedPx;
                    proj.x = embTipX - ux * halfLen;
                    proj.y = embTipY - uy * halfLen;
                    proj.rootX = proj.x - ux * halfLen;
                    proj.rootY = proj.y - uy * halfLen;
                    proj.tipX = embTipX;
                    proj.tipY = embTipY;
                }
                // Harpoon-style sticking on surviving targets (1.0–2.0 s timer + momentum drop)
                proj.attachToTarget(victim, attachSeg, attachUb, dirX, dirY, false);
                return;
            } else {
                // Lethal blow: keep flying through with a momentum penalty (never instantly stop!)
                const killRetain = anyArmorPen ? 0.62 : 0.70;
                proj.vx = (proj.vx || 0) * killRetain;
                proj.vy = (proj.vy || 0) * killRetain;
                proj.lastThrowSpeed = Math.hypot(proj.vx, proj.vy);
                proj.lastThrowForce = proj.lastThrowSpeed * (proj.effectiveMass || proj.baseMass || 1.0);
                continue;
            }
        }
    }

    checkHarpoonCollisions(harpoon, aliveWhales, count, obstacles) {
        const hTipX = harpoon.tipX;
        const hTipY = harpoon.tipY;
        const hRootX = harpoon.rootX;
        const hRootY = harpoon.rootY;
        const shooter = harpoon.shooter;

        // 1. Obstacle Collision Sweep (Harpoon collides directly with arena obstacles)
        if (obstacles && obstacles.length > 0 && (harpoon.state === 'FLYING' || harpoon.state === 'UNANCHORED')) {
            for (let o = 0; o < obstacles.length; o++) {
                const obs = obstacles[o];
                if (!obs) continue;
                const obsRadius = obs.radius || 30;
                const obsHalfW = (obs.width ? obs.width * 0.5 : obsRadius);
                const obsHalfH = (obs.height ? obs.height * 0.5 : obsRadius);
                const obsMaxDim = Math.max(obsRadius, Math.sqrt(obsHalfW * obsHalfW + obsHalfH * obsHalfH));
                const obsBroadR = obsMaxDim + 36.0;
                if (Math.abs(harpoon.x - obs.x) > obsBroadR && Math.abs(hTipX - obs.x) > obsBroadR) continue;
                if (Math.abs(harpoon.y - obs.y) > obsBroadR && Math.abs(hTipY - obs.y) > obsBroadR) continue;
                let hit = null;
                let surfaceHitH = null;
                if (harpoon.state === 'FLYING' && typeof obs.raycastVisualSurface === 'function') {
                    const hStartX = (harpoon.prevTipX !== undefined) ? harpoon.prevTipX : hRootX;
                    const hStartY = (harpoon.prevTipY !== undefined) ? harpoon.prevTipY : hRootY;
                    surfaceHitH = obs.raycastVisualSurface(hStartX, hStartY, hTipX, hTipY, _obsRayHitScratch);
                    if (!surfaceHitH) {
                        surfaceHitH = obs.raycastVisualSurface(hRootX, hRootY, hTipX, hTipY, _obsRayHitScratch);
                    }
                    if (surfaceHitH) {
                        hit = surfaceHitH;
                    }
                } else if (typeof obs.resolveCircleCollision === 'function') {
                    hit = obs.resolveCircleCollision(hTipX, hTipY, 8.0);
                    if (!hit && harpoon.state === 'FLYING' && harpoon.prevTipX !== undefined) {
                        hit = obs.resolveCircleCollision((hTipX + harpoon.prevTipX) * 0.5, (hTipY + harpoon.prevTipY) * 0.5, 8.0);
                    }
                    if (!hit && harpoon.state === 'UNANCHORED') {
                        hit = obs.resolveCircleCollision(hRootX, hRootY, 8.0);
                        if (!hit) {
                            hit = obs.resolveCircleCollision((hTipX + hRootX) * 0.5, (hTipY + hRootY) * 0.5, 8.0);
                        }
                    }
                } else if (obs.x !== undefined && obs.y !== undefined) {
                    const r = (obs.radius || 30) + 8.0;
                    const d = Math.sqrt((hTipX - obs.x) * (hTipX - obs.x) + (hTipY - obs.y) * (hTipY - obs.y));
                    if (d < r) {
                        const overlap = r - d;
                        const nx = (hTipX - obs.x) / (d || 1);
                        const ny = (hTipY - obs.y) / (d || 1);
                        hit = { nx, ny, overlap };
                    } else if (harpoon.state === 'FLYING' && harpoon.prevTipX !== undefined) {
                        const midX = (hTipX + harpoon.prevTipX) * 0.5;
                        const midY = (hTipY + harpoon.prevTipY) * 0.5;
                        const midD = Math.sqrt((midX - obs.x) * (midX - obs.x) + (midY - obs.y) * (midY - obs.y));
                        if (midD < r) {
                            const overlap = r - midD;
                            const nx = (midX - obs.x) / (midD || 1);
                            const ny = (midY - obs.y) / (midD || 1);
                            hit = { nx, ny, overlap };
                        }
                    }
                }

                if (hit) {
                    if (harpoon.state === 'FLYING') {
                        // Embed the harpoon tip 8px directly INTO the real visual obstacle outline!
                        harpoon.state = 'ANCHORED';
                        harpoon.isLodgedInObstacle = true;
                        harpoon.lodgedObstacle = obs;
                        harpoon.isAnchored = true;
                        harpoon.isUnanchored = false;
                        harpoon.vx = 0;
                        harpoon.vy = 0;
                        harpoon.angularVel = 0;
                        harpoon.isDropping = false;
                        harpoon.hasHitFloor = false;

                        const cosH = Math.cos(harpoon.angle);
                        const sinH = Math.sin(harpoon.angle);
                        const fxX = surfaceHitH ? surfaceHitH.x : (hTipX + hit.nx * (hit.overlap || 0));
                        const fxY = surfaceHitH ? surfaceHitH.y : (hTipY + hit.ny * (hit.overlap || 0));
                        const hEmbedPx = 8.0;
                        const embTipX = fxX + cosH * hEmbedPx;
                        const embTipY = fxY + sinH * hEmbedPx;
                        harpoon.tipX = embTipX;
                        harpoon.tipY = embTipY;
                        harpoon.x = embTipX - cosH * 31.0;
                        harpoon.y = embTipY - sinH * 31.0;
                        harpoon.rootX = harpoon.x - cosH * 20.0;
                        harpoon.rootY = harpoon.y - sinH * 20.0;
                        harpoon.lodgedX = harpoon.x;
                        harpoon.lodgedY = harpoon.y;
                        harpoon.lodgedAngle = harpoon.angle;
                        if (obs.x !== undefined && obs.y !== undefined) {
                            harpoon.lodgedRelX = harpoon.x - obs.x;
                            harpoon.lodgedRelY = harpoon.y - obs.y;
                        }

                        const obsCol = obs.baseColor || obs.woodColor || obs.ironColor || obs.color || '#6b7280';
                        if (typeof spawnHarpoonImpactFX === 'function') {
                            const outwardAngle = (hit && (hit.nx !== 0 || hit.ny !== 0))
                                ? Math.atan2(hit.ny, hit.nx)
                                : (harpoon.angle + Math.PI);
                            spawnHarpoonImpactFX(fxX, fxY, outwardAngle, obsCol, false);
                        }

                        if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                            sfx.playClashAt(fxX, fxY);
                        }
                        if (typeof particles !== 'undefined' && typeof _spawnSpark === 'function') {
                            for (let s = 0; s < 4; s++) {
                                particles.push(_spawnSpark(fxX, fxY, (Math.random() - 0.5) * 80, (Math.random() - 0.5) * 80, '#facc15'));
                            }
                        }
                        if (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.particlesManager) {
                            rendererPixi.particlesManager.emitSparks(fxX, fxY, 14);
                        }
                        return;
                    } else if (harpoon.state === 'UNANCHORED') {
                        // Dynamic collision response for unanchored harpoon:
                        // Push out of obstacle so it doesn't lodge or penetrate
                        harpoon.x += hit.nx * hit.overlap;
                        harpoon.y += hit.ny * hit.overlap;

                        // Deflect velocity (elastic bounce + tangential sliding)
                        const dot = harpoon.vx * hit.nx + harpoon.vy * hit.ny;
                        if (dot < 0) {
                            const restitution = 0.35;
                            harpoon.vx -= (1 + restitution) * dot * hit.nx;
                            harpoon.vy -= (1 + restitution) * dot * hit.ny;
                            harpoon.vx *= 0.88;
                            harpoon.vy *= 0.88;
                        }
                        harpoon.angularVel = (Math.random() - 0.5) * 5.0;

                        // Cap collision FX to at most 3 per second (0.33s cooldown) to prevent obscene FX spam
                        if (harpoon.collisionFxTimer <= 0) {
                            harpoon.collisionFxTimer = 0.33;
                            const obsCol = obs.baseColor || obs.woodColor || obs.ironColor || obs.color || '#6b7280';
                            if (typeof spawnHarpoonImpactFX === 'function') {
                                const outwardAngle = (hit && (hit.nx !== 0 || hit.ny !== 0))
                                    ? Math.atan2(hit.ny, hit.nx)
                                    : (harpoon.angle + Math.PI);
                                spawnHarpoonImpactFX(hTipX, hTipY, outwardAngle, obsCol, false);
                            }
                            if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                                sfx.playClashAt(hTipX, hTipY);
                            }
                            if (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.particlesManager) {
                                rendererPixi.particlesManager.emitSparks(hTipX, hTipY, 6);
                            }
                        }
                    }
                } else {
                    // Harpoon scrape check: passes close to obstacle surface without direct impact
                    const dxSeg = hTipX - hRootX;
                    const dySeg = hTipY - hRootY;
                    const lenSq = dxSeg * dxSeg + dySeg * dySeg;
                    const tSeg = lenSq > 0.0001 ? Math.max(0, Math.min(1, ((obs.x - hRootX) * dxSeg + (obs.y - hRootY) * dySeg) / lenSq)) : 0;
                    const projX = hRootX + tSeg * dxSeg;
                    const projY = hRootY + tSeg * dySeg;
                    const distSq = (obs.x - projX) * (obs.x - projX) + (obs.y - projY) * (obs.y - projY);
                    const scrapeMargin = obsRadius + 20.0;
                    if (distSq <= scrapeMargin * scrapeMargin) {
                        const obsId = obs.id !== undefined ? obs.id : o;
                        const canScrape = (harpoon.state === 'UNANCHORED')
                            ? (harpoon.collisionFxTimer <= 0)
                            : (harpoon._scrapedObsSet && !harpoon._scrapedObsSet.has(obsId));
                        if (canScrape) {
                            if (harpoon._scrapedObsSet) harpoon._scrapedObsSet.add(obsId);
                            if (harpoon.state === 'UNANCHORED') harpoon.collisionFxTimer = 0.33;
                            const distObs = Math.sqrt(distSq) || 1;
                            const scrapeX = obs.x + ((projX - obs.x) / distObs) * obsRadius;
                            const scrapeY = obs.y + ((projY - obs.y) / distObs) * obsRadius;
                            const hAngle = Math.atan2(harpoon.vy, harpoon.vx) || harpoon.angle;
                            const hSpeed = Math.sqrt((harpoon.vx) * (harpoon.vx) + (harpoon.vy) * (harpoon.vy)) || harpoon.speed || 650;
                            const obsCol = obs.baseColor || obs.woodColor || obs.ironColor || obs.color || '#6b7280';
                            if (typeof spawnHarpoonScrapeFX === 'function') {
                                spawnHarpoonScrapeFX(scrapeX, scrapeY, hAngle, obsCol, hSpeed);
                            }
                        }
                    }
                }
            }
        }

        // 2. Fauna Collision Sweep (Fish & Crabs)
        if (harpoon.state === 'FLYING' || harpoon.state === 'UNANCHORED') {
            if ((typeof faunaEnabled === 'undefined' || (faunaEnabled && faunaFishEnabled)) && typeof envFish !== 'undefined' && envFish && envFish.length > 0) {
                const fMinX = Math.min(hRootX, hTipX) - 24;
                const fMaxX = Math.max(hRootX, hTipX) + 24;
                const fMinY = Math.min(hRootY, hTipY) - 24;
                const fMaxY = Math.max(hRootY, hTipY) + 24;

                for (let f = envFish.length - 1; f >= 0; f--) {
                    const fish = envFish[f];
                    if (!fish || fish.isDead) continue;
                    if (fish.x < fMinX - 32 || fish.x > fMaxX + 32 || fish.y < fMinY - 32 || fish.y > fMaxY + 32) continue;

                    let hit = false;
                    let cutIndex = 2;
                    if (fish.spine && fish.spine.length > 0) {
                        for (let s = 0; s < fish.spine.length; s++) {
                            const sn = fish.spine[s];
                            const d = (typeof distToSegment === 'function')
                                ? distToSegment(sn.x, sn.y, hRootX, hRootY, hTipX, hTipY)
                                : Math.sqrt((hTipX - sn.x) * (hTipX - sn.x) + (hTipY - sn.y) * (hTipY - sn.y));
                            if (d < (sn.radius || 6) + 14) {
                                hit = true;
                                cutIndex = Math.max(1, Math.min(fish.spine.length - 1, s));
                                break;
                            }
                        }
                    } else {
                        const d = Math.sqrt((hTipX - fish.x) * (hTipX - fish.x) + (hTipY - fish.y) * (hTipY - fish.y));
                        if (d < (fish.radius || 9) + 14) {
                            hit = true;
                        }
                    }

                    if (hit) {
                        if (typeof sliceFishWithTusk === 'function') {
                            sliceFishWithTusk(fish, harpoon.shooter || harpoon, cutIndex);
                        } else {
                            fish.isDead = true;
                        }
                        if (typeof spawnSliceSwoopFX === 'function') {
                            spawnSliceSwoopFX(fish.x, fish.y, harpoon.angle, '#ef4444', false, 1, harpoon.speed);
                        }
                    }
                }
            }

            if ((typeof faunaEnabled === 'undefined' || (faunaEnabled && faunaCrabsEnabled)) && typeof envCrabs !== 'undefined' && envCrabs && envCrabs.length > 0) {
                const fMinX = Math.min(hRootX, hTipX) - 24;
                const fMaxX = Math.max(hRootX, hTipX) + 24;
                const fMinY = Math.min(hRootY, hTipY) - 24;
                const fMaxY = Math.max(hRootY, hTipY) + 24;
                for (let c = envCrabs.length - 1; c >= 0; c--) {
                    const crab = envCrabs[c];
                    if (!crab || crab.isDead) continue;
                    if (crab.x < fMinX - 32 || crab.x > fMaxX + 32 || crab.y < fMinY - 32 || crab.y > fMaxY + 32) continue;
                    const d = (typeof distToSegment === 'function')
                        ? distToSegment(crab.x, crab.y, hRootX, hRootY, hTipX, hTipY)
                        : Math.sqrt((hTipX - crab.x) * (hTipX - crab.x) + (hTipY - crab.y) * (hTipY - crab.y));
                    if (d < (crab.radius || 18) + 14) {
                        crab.isDead = true;
                        if (typeof sliceCrabWithTusk === 'function') {
                            sliceCrabWithTusk(crab, harpoon.shooter || harpoon);
                        }
                        if (typeof spawnSliceSwoopFX === 'function') {
                            spawnSliceSwoopFX(crab.x, crab.y, harpoon.angle, '#f97316', false, 1, harpoon.speed);
                        }
                    }
                }
            }

            if ((typeof faunaEnabled === 'undefined' || (faunaEnabled && faunaSquidsEnabled)) && typeof envSquids !== 'undefined' && envSquids && envSquids.length > 0) {
                const fMinX = Math.min(hRootX, hTipX) - 24;
                const fMaxX = Math.max(hRootX, hTipX) + 24;
                const fMinY = Math.min(hRootY, hTipY) - 24;
                const fMaxY = Math.max(hRootY, hTipY) + 24;
                for (let s = envSquids.length - 1; s >= 0; s--) {
                    const squid = envSquids[s];
                    if (!squid || squid.isDead) continue;
                    if (squid._bbMaxX < fMinX - 24 || squid._bbMinX > fMaxX + 24 || squid._bbMaxY < fMinY - 24 || squid._bbMinY > fMaxY + 24) continue;
                    const d = (typeof distToSegment === 'function')
                        ? distToSegment(squid.x, squid.y, hRootX, hRootY, hTipX, hTipY)
                        : Math.sqrt((hTipX - squid.x) * (hTipX - squid.x) + (hTipY - squid.y) * (hTipY - squid.y));
                    if (d < (squid.radius || 16) + 14) {
                        if (typeof killSquidWithTusk === 'function') {
                            killSquidWithTusk(squid, harpoon.shooter || harpoon);
                        }
                        if (typeof spawnSliceSwoopFX === 'function') {
                            spawnSliceSwoopFX(squid.x, squid.y, harpoon.angle, squid.palette ? squid.palette.head : '#c2413b', false, 1, harpoon.speed);
                        }
                    }
                }
            }
        }

        // 3. Tusk-on-Tusk Clash Deflection Sweep
        for (let i = 0; i < count; i++) {
            const other = aliveWhales[i];
            if (other === shooter || other.isMothership) continue;
            if (shooter && shooter.team !== 0 && shooter.team === other.team) continue;
            if (shooter && typeof areInLoveProtected === 'function' && areInLoveProtected(shooter, other)) continue;
            if (other.invulnTimer > 0 || other.hitGraceTimer > 0 || other.protectionTimer > 0
                || (other.isPlayer && ((typeof cheatInvincible !== 'undefined' && cheatInvincible) || (typeof isSettingsOpen === 'function' && isSettingsOpen()) || (typeof isPlacementMode !== 'undefined' && isPlacementMode)))) continue;

            // Fast broadphase distance check
            if (Math.abs(harpoon.x - other.x) > 280 || Math.abs(harpoon.y - other.y) > 280) continue;

            // Get enemy tusk
            if (typeof other.getTuskLine === 'function') {
                const tuskB = other.getTuskLine();
                if (tuskB && !tuskB.isDummy) {
                    const hit = (typeof lineIntersectScratch === 'function')
                        ? lineIntersectScratch(hRootX, hRootY, hTipX, hTipY, tuskB.rootX, tuskB.rootY, tuskB.tipX, tuskB.tipY)
                        : (typeof lineIntersect === 'function' ? lineIntersect(hRootX, hRootY, hTipX, hTipY, tuskB.rootX, tuskB.rootY, tuskB.tipX, tuskB.tipY) : null);

                    if (hit) {
                        // TUSK DEFLECTION! Harpoon ricochets, shooter is dazed
                        const clashNormalX = -(tuskB.tipY - tuskB.rootY);
                        const clashNormalY = (tuskB.tipX - tuskB.rootX);
                        const nLen = Math.sqrt(clashNormalX * clashNormalX + clashNormalY * clashNormalY) || 1;
                        const tuskColor = (other && typeof other.getTuskColor === 'function')
                            ? other.getTuskColor()
                            : (other && other.tuskColor ? other.tuskColor : (tuskB && tuskB.color ? tuskB.color : (other && other.isRobo ? '#9ca3af' : (other && other.isZombie ? '#d6d3d1' : '#ece3d4'))));
                        harpoon.deflect(clashNormalX / nLen, clashNormalY / nLen, hit.x, hit.y, tuskColor);
                        if (typeof other.triggerReflexBlink === 'function') {
                            other.triggerReflexBlink(0.2);
                        }
                        return;
                    } else {
                        // Tusk scrape or direct tip contact check: enemy tusk tip strikes harpoon shaft or tip-to-tip contact
                        const d2 = (typeof distToSegment === 'function')
                            ? distToSegment(tuskB.tipX, tuskB.tipY, hRootX, hRootY, hTipX, hTipY)
                            : 999;
                        const dTipToTip = Math.sqrt((hTipX - tuskB.tipX) * (hTipX - tuskB.tipX) + (hTipY - tuskB.tipY) * (hTipY - tuskB.tipY));
                        const minTuskDist = Math.min(d2, dTipToTip);
                        if (minTuskDist <= 7.0) {
                            // Direct contact on tusk tip without crossing: Harpoon ricochets and falls down!
                            const clashNormalX = -(tuskB.tipY - tuskB.rootY);
                            const clashNormalY = (tuskB.tipX - tuskB.rootX);
                            const nLen = Math.sqrt(clashNormalX * clashNormalX + clashNormalY * clashNormalY) || 1;
                            const tuskColor = (other && typeof other.getTuskColor === 'function')
                                ? other.getTuskColor()
                                : (other && other.tuskColor ? other.tuskColor : (tuskB && tuskB.color ? tuskB.color : (other && other.isRobo ? '#9ca3af' : (other && other.isZombie ? '#d6d3d1' : '#ece3d4'))));
                            harpoon.deflect(clashNormalX / nLen, clashNormalY / nLen, (hTipX + tuskB.tipX) * 0.5, (hTipY + tuskB.tipY) * 0.5, tuskColor);
                            if (typeof other.triggerReflexBlink === 'function') {
                                other.triggerReflexBlink(0.2);
                            }
                            return;
                        } else if (minTuskDist <= 22.0) {
                            const whaleId = other.id !== undefined ? other.id : i;
                            if (harpoon._scrapedWhaleSet && !harpoon._scrapedWhaleSet.has(whaleId)) {
                                harpoon._scrapedWhaleSet.add(whaleId);
                                const scrapeX = (hTipX + tuskB.tipX) * 0.5;
                                const scrapeY = (hTipY + tuskB.tipY) * 0.5;
                                const hAngle = Math.atan2(harpoon.vy, harpoon.vx) || harpoon.angle;
                                const hSpeed = Math.sqrt((harpoon.vx) * (harpoon.vx) + (harpoon.vy) * (harpoon.vy)) || harpoon.speed || 650;
                                const tCol = (other && typeof other.getTuskColor === 'function')
                                    ? other.getTuskColor()
                                    : (other && other.tuskColor ? other.tuskColor : (tuskB && tuskB.color ? tuskB.color : (other && other.isRobo ? '#9ca3af' : (other && other.isZombie ? '#d6d3d1' : '#ece3d4'))));
                                if (typeof spawnHarpoonScrapeFX === 'function') {
                                    spawnHarpoonScrapeFX(scrapeX, scrapeY, hAngle, tCol, hSpeed);
                                }
                            }
                        }
                    }
                }
            }
        }

        // 2. Whale Body Segment Impalement Sweep (Projectile Damage & Normal Tusk Damage)
        for (let i = 0; i < count; i++) {
            const victim = aliveWhales[i];
            if (victim === shooter || victim.isDead) continue;
            if (shooter && shooter.team !== 0 && shooter.team === victim.team) continue;
            if (shooter && typeof areInLoveProtected === 'function' && areInLoveProtected(shooter, victim)) continue;
            if (harpoon._piercedWhales && harpoon._piercedWhales.includes(victim)) continue;
            if (Math.abs(harpoon.x - victim.x) > 260 || Math.abs(harpoon.y - victim.y) > 260) continue;

            const totalNodes = victim.nodes ? victim.nodes.length : 0;
            let hitIndex = -1;
            let hitUb = 0.5;

            // Check segments along victim spine
            for (let seg = 0; seg < totalNodes; seg++) {
                const p1 = victim.nodes[seg];
                if (seg < totalNodes - 1) {
                    const p2 = victim.nodes[seg + 1];
                    const hit = (typeof lineIntersectScratch === 'function')
                        ? lineIntersectScratch(hRootX, hRootY, hTipX, hTipY, p1.x, p1.y, p2.x, p2.y)
                        : (typeof lineIntersect === 'function' ? lineIntersect(hRootX, hRootY, hTipX, hTipY, p1.x, p1.y, p2.x, p2.y) : null);
                    if (hit) {
                        hitIndex = seg;
                        hitUb = hit.ub !== undefined ? hit.ub : 0.5;
                        break;
                    }
                }

                // Tip penetration into node radius
                const r = p1.radius || 12;
                if (Math.sqrt((hTipX - p1.x) * (hTipX - p1.x) + (hTipY - p1.y) * (hTipY - p1.y)) <= r) {
                    hitIndex = seg;
                    hitUb = 0;
                    break;
                }
            }

            if (hitIndex !== -1) {
                // Invulnerability / Protection status check strictly ON PHYSICAL IMPACT
                if (victim.protectionTimer > 0 || victim.hitGraceTimer > 0 || victim.invulnTimer > 0
                    || (victim.isPlayer && ((typeof cheatInvincible !== 'undefined' && cheatInvincible) || (typeof isSettingsOpen === 'function' && isSettingsOpen()) || (typeof isPlacementMode !== 'undefined' && isPlacementMode)))) {
                    // Harpoon bounces harmlessly off invulnerable victim on actual physical contact
                    const normX = -(victim.y - harpoon.y);
                    const normY = (victim.x - harpoon.x);
                    const nLen = Math.sqrt(normX * normX + normY * normY) || 1;
                    harpoon.deflect(normX / nLen, normY / nLen, hTipX, hTipY);
                    return;
                }

                if (victim.isSquid) {
                    if (hitIndex === 0 && typeof killSquidWithTusk === 'function') {
                        killSquidWithTusk(victim, shooter);
                    } else if (typeof sliceSquidMantle === 'function') {
                        sliceSquidMantle(victim, Math.max(0, hitIndex - 1), shooter);
                    }
                    harpoon.state = 'FLYING';
                    harpoon.vx *= 0.72;
                    harpoon.vy *= 0.72;
                    harpoon.speed = Math.sqrt((harpoon.vx) * (harpoon.vx) + (harpoon.vy) * (harpoon.vy));
                    if (!harpoon._piercedWhales) harpoon._piercedWhales = [];
                    harpoon._piercedWhales.push(victim);
                    return;
                }

                const snoutPos = harpoon.getSnoutPosition();
                const hitDist = Math.sqrt((harpoon.x - snoutPos.x) * (harpoon.x - snoutPos.x) + (harpoon.y - snoutPos.y) * (harpoon.y - snoutPos.y));
                const isWithinFirst30Percent = (hitDist <= harpoon.maxRange * 0.30);

                const cutIndex = hitIndex + 1;
                const splitIdx = Math.max(2, Math.min(totalNodes - 1, cutIndex));
                const severedCount = totalNodes - cutIndex;
                const percentCut = severedCount / Math.max(1, totalNodes);

                // Headshot Detection: Harpoon tip strikes cranial node 0 or chord segment 0 near head
                const isHeadHit = (hitIndex === 0) || (cutIndex === 0) || (hitIndex === 0 && hitUb < 0.6) || (victim.nodes && victim.nodes[0] && Math.hypot(hTipX - victim.nodes[0].x, hTipY - victim.nodes[0].y) <= (victim.nodes[0].radius || 14) * 1.15);
                const isHeadshot = isHeadHit && !victim.isMothership && !(victim.isRobo && victim.health > 1);

                const frontNodes = isHeadshot ? victim.nodes.slice(0) : victim.nodes.slice(0, splitIdx);
                const backNodes = isHeadshot ? [] : victim.nodes.slice(splitIdx);

                const originalMaxSegments = Math.max(1, Math.floor(victim.maxTargetSegments || totalNodes));
                const remainingRatio = frontNodes.length / originalMaxSegments;
                const isFatalByIntegrity = remainingRatio < (typeof advIntegrityDeathThreshold !== 'undefined' ? advIntegrityDeathThreshold : 0.40);
                const isFatalPercent = percentCut > (typeof advFatalCutPercent !== 'undefined' ? advFatalCutPercent : 0.65);

                // Projectile damage check: If the cut hits already-damaged segments, they sever at NO penalty!
                const hasDamagedSegs = (victim.damagedCutIndex !== null && victim.damagedCutIndex !== undefined && victim.damagedCutIndex < totalNodes);
                const isCuttingAlreadyDamaged = hasDamagedSegs && (cutIndex >= victim.damagedCutIndex);

                let isFatalCut = isHeadshot || (cutIndex <= 2 || isFatalPercent || isFatalByIntegrity || victim.isMothership || frontNodes.length < 3);
                if (isCuttingAlreadyDamaged && !isHeadshot) {
                    isFatalCut = false;
                }

                // If legacy non-severing projectile damage is explicitly enabled, use it
                if (typeof projectileDamageEnabled !== 'undefined' && projectileDamageEnabled) {
                    if (isWithinFirst30Percent) {
                        applyProjectileDamage(victim, harpoon, cutIndex, hitIndex, hitUb, isFatalCut, false);
                        harpoon.state = 'FLYING';
                        harpoon.vx *= 0.70;
                        harpoon.vy *= 0.70;
                        harpoon.speed = Math.sqrt((harpoon.vx) * (harpoon.vx) + (harpoon.vy) * (harpoon.vy));
                        if (!harpoon._piercedWhales) harpoon._piercedWhales = [];
                        harpoon._piercedWhales.push(victim);
                    } else {
                        const attachNodeIdx = Math.max(0, Math.min(cutIndex - 1, (victim.nodes ? victim.nodes.length : 1) - 1));
                        const finalAttachIdx = _embedHarpoonIntoNodes(harpoon, victim.nodes, attachNodeIdx);
                        applyProjectileDamage(victim, harpoon, cutIndex, finalAttachIdx, hitUb, isFatalCut, true);
                    }
                    return;
                }

                // Normal tusk damage resolution: Harpoons hurt whales like normal tusks!
                if (isFatalCut) {
                    if (shooter && typeof shooter.addKill === 'function') {
                        shooter.addKill();
                    }
                    victim.die();

                    const hadTailBeforeCut = (victim.isHealing === 0 && !victim.hasPermanentStump && (!victim.maxTargetSegments || (victim.nodes && victim.nodes.length >= Math.floor(victim.maxTargetSegments))) && (!victim.damagedCutIndex));

                    const totalDeathXp = (typeof calculateSeveredPartXpOrbs === 'function')
                        ? calculateSeveredPartXpOrbs(victim, totalNodes, totalNodes)
                        : 10;
                    const headXp = isHeadshot
                        ? totalDeathXp
                        : ((typeof calculateSeveredPartXpOrbs === 'function')
                            ? calculateSeveredPartXpOrbs(victim, frontNodes.length, totalNodes)
                            : Math.round(totalDeathXp * (frontNodes.length / Math.max(1, totalNodes))));
                    const tailXp = isHeadshot ? 0 : Math.max(0, totalDeathXp - headXp);

                    _spawnImmediateLethalXpOrbs(hTipX, hTipY, harpoon.angle, victim.vx, victim.vy, totalDeathXp);
                    const headPart = _spawnWhaleCorpsePieces(victim, harpoon.angle, frontNodes, backNodes, (isHeadshot ? 0 : cutIndex), totalNodes, hadTailBeforeCut, totalDeathXp, headXp, tailXp, isHeadshot);
                    victim.totalXpConsumed = 0;

                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('whale:killed', { attacker: shooter, victim, isHeadshot: Boolean(isHeadshot) });
                    }

                    // Headshot Spark & Blood FX
                    if (isHeadshot) {
                        const headNode = (victim.nodes && victim.nodes.length > 0) ? victim.nodes[0] : { x: hTipX, y: hTipY };
                        const isRoboVictim = !!(victim.isRobo || victim.isMothership);

                        if (isRoboVictim) {
                            if (typeof particles !== 'undefined' && Array.isArray(particles)) {
                                for (let k = 0; k < 20; k++) {
                                    const spd = 60 + Math.random() * 180;
                                    const ang = Math.random() * Math.PI * 2;
                                    const col = Math.random() < 0.65 ? '#facc15' : (Math.random() < 0.85 ? '#38bdf8' : '#ffffff');
                                    const spark = (typeof _spawnSpark === 'function')
                                        ? _spawnSpark(headNode.x, headNode.y, Math.cos(ang) * spd, Math.sin(ang) * spd, col)
                                        : null;
                                    if (spark) particles.push(spark);
                                }
                            }
                            if (typeof electricEffectEnabled !== 'undefined' && electricEffectEnabled && typeof electricSparks !== 'undefined' && Array.isArray(electricSparks)) {
                                for (let z = 0; z < Math.max(6, (typeof electricAmountSetting !== 'undefined' ? electricAmountSetting : 6)); z++) {
                                    const zap = (typeof getPooledElectricZap === 'function')
                                        ? getPooledElectricZap(headNode.x, headNode.y, (Math.random() - 0.5) * 100, (Math.random() - 0.5) * 100)
                                        : (typeof ElectricZap !== 'undefined' ? new ElectricZap(headNode.x, headNode.y, (Math.random() - 0.5) * 100, (Math.random() - 0.5) * 100) : null);
                                    if (zap) electricSparks.push(zap);
                                }
                            }
                        }

                        const bloodCount = Math.max(16, (typeof bloodAmountSetting !== 'undefined' ? bloodAmountSetting : 18));
                        const dropColor = isRoboVictim ? '#171717' : (victim.color || '#ef4444');
                        if (typeof bloodDroplets !== 'undefined' && Array.isArray(bloodDroplets)) {
                            for (let k = 0; k < bloodCount; k++) {
                                const spd = 45 + Math.random() * 180;
                                const ang = harpoon.angle + (Math.random() - 0.5) * 1.8;
                                const bDrop = (typeof _spawnBlood === 'function')
                                    ? _spawnBlood(headNode.x, headNode.y, Math.cos(ang) * spd + (harpoon.vx || 0) * 0.25, Math.sin(ang) * spd + (harpoon.vy || 0) * 0.25, dropColor)
                                    : null;
                                if (bDrop) bloodDroplets.push(bDrop);
                            }
                        }
                    }

                    // Emit slice & kill VFX
                    if (typeof spawnSliceSwoopFX === 'function') {
                        spawnSliceSwoopFX(hTipX, hTipY, harpoon.angle, victim.color || '#ef4444', false, 2, harpoon.speed);
                    }
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playSliceAt === 'function') {
                        sfx.playSliceAt(hTipX, hTipY);
                    }

                    if (isWithinFirst30Percent) {
                        // First 30%: straight through with 30% momentum penalty
                        harpoon.state = 'FLYING';
                        harpoon.vx *= 0.70;
                        harpoon.vy *= 0.70;
                        harpoon.speed = Math.sqrt((harpoon.vx) * (harpoon.vx) + (harpoon.vy) * (harpoon.vy));
                        if (!harpoon._piercedWhales) harpoon._piercedWhales = [];
                        harpoon._piercedWhales.push(victim);
                    } else {
                        // Fatal cut in last 70%: embed flush into the resulting corpse piece (headPart)!
                        const attachNodeIdx = isHeadshot ? 0 : Math.max(0, frontNodes.length - 1);
                        if (headPart) {
                            const finalAttachIdx = (headPart.nodes && headPart.nodes.length > 0)
                                ? _embedHarpoonIntoNodes(harpoon, headPart.nodes, attachNodeIdx)
                                : attachNodeIdx;
                            harpoon.attach(headPart, finalAttachIdx, hitUb);
                        } else {
                            harpoon.state = 'UNANCHORED';
                            harpoon.vx = (shooter ? shooter.vx : 0);
                            harpoon.vy = (shooter ? shooter.vy : 0);
                        }
                    }
                } else {
                    // Non-Fatal Slice: Body segments ARE severed into ragdolls just like normal tusks!
                    const hadTailBeforeCut = (victim.isHealing === 0 && !victim.hasPermanentStump && (!victim.maxTargetSegments || (victim.nodes && victim.nodes.length >= Math.floor(victim.maxTargetSegments))) && (!victim.damagedCutIndex));

                    victim.nodes = frontNodes;
                    victim.isHealing = 1;
                    if (isCuttingAlreadyDamaged || (victim.damagedCutIndex !== null && victim.damagedCutIndex >= frontNodes.length)) {
                        victim.damagedCutIndex = null;
                    }
                    victim.bleedTimer = (typeof bloodDurationSetting !== 'undefined') ? bloodDurationSetting : 3.5;
                    victim.recalculateNodeRadii();
                    victim.protectionTimer = (typeof advProtectionDuration !== 'undefined') ? advProtectionDuration : 1.5;
                    if (victim.isZombie) {
                        victim.hasPermanentStump = false;
                    }

                    if (typeof victim.onDamaged === 'function') {
                        victim.onDamaged();
                    } else if (typeof victim.emitStateSound === 'function') {
                        victim.emitStateSound('damaged');
                    }

                    const SeveredPartClass = (typeof SeveredPart !== 'undefined') ? SeveredPart : (typeof global !== 'undefined' ? global.SeveredPart : null);
                    if (SeveredPartClass && backNodes.length >= 1 && typeof ragdollPieces !== 'undefined' && Array.isArray(ragdollPieces)) {
                        const finIdxNF = (typeof finSegmentIndex !== 'undefined') ? Math.max(0, Math.round(finSegmentIndex)) : 2;
                        const tailHasFinsNF = finIdxNF >= frontNodes.length && (finIdxNF - frontNodes.length) < backNodes.length;
                        const tailFinNodeIdxNF = tailHasFinsNF ? (finIdxNF - frontNodes.length) : -1;
                        const severedTail = new SeveredPartClass(
                            backNodes,
                            victim.color,
                            {
                                x: victim.vx + Math.cos(harpoon.angle) * 75,
                                y: victim.vy + Math.sin(harpoon.angle) * 75
                            },
                            (Math.random() - 0.5) * 5.0,
                            false,
                            hadTailBeforeCut,
                            victim.tuskLength,
                            victim.baseWidth,
                            victim.isRobo,
                            false,
                            victim.aiRole,
                            victim.segmentDist,
                            victim.isPlayer,
                            null,
                            (typeof cloneVisualVariantForPart === 'function' ? cloneVisualVariantForPart(victim, false, frontNodes.length) : null),
                            tailHasFinsNF,
                            false,
                            tailFinNodeIdxNF
                        );
                        severedTail.xpOrbCount = (typeof calculateSeveredPartXpOrbs === 'function')
                            ? calculateSeveredPartXpOrbs(victim, backNodes.length, totalNodes)
                            : 0;
                        if (!hadTailBeforeCut && victim.stumpGibProfile) {
                            severedTail.backGibProfile = victim.stumpGibProfile;
                        }
                        victim.stumpGibProfile = null;
                        const cutFraction = backNodes.length / totalNodes;
                        victim.totalXpConsumed = Math.max(0, Math.round((victim.totalXpConsumed || 0) * (1.0 - cutFraction)));
                        ragdollPieces.push(severedTail);
                    }

                    if (shooter && typeof shooter.addKill === 'function') {
                        shooter.addKill();
                    }
                    if (typeof GameEvents !== 'undefined') {
                        GameEvents.emit('whale:sliced', { attacker: shooter, victim, percentCut, cutIndex });
                    }

                    // Multi-HP handling (e.g. Robos / Motherships)
                    if (victim.health && victim.health > 1) {
                        victim.health--;
                    }

                    // Pain, blink, and slice effects
                    if (typeof victim.triggerReflexBlink === 'function') {
                        victim.triggerReflexBlink(0.35);
                    }
                    if (typeof spawnBloodAtNode === 'function') {
                        spawnBloodAtNode(victim, Math.min(hitIndex, frontNodes.length - 1));
                    }
                    if (typeof spawnSliceSwoopFX === 'function') {
                        spawnSliceSwoopFX(hTipX, hTipY, harpoon.angle, victim.color || '#ef4444', false, 1, harpoon.speed * 0.7);
                    }
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playSliceAt === 'function') {
                        sfx.playSliceAt(hTipX, hTipY);
                    }

                    victim.harpoonThrashTimer = 2.0;
                    victim.harpoonThrashElapsed = 0;

                    if (isWithinFirst30Percent) {
                        // First 30%: Straight through with 30% momentum penalty!
                        harpoon.state = 'FLYING';
                        harpoon.vx *= 0.70;
                        harpoon.vy *= 0.70;
                        harpoon.speed = Math.sqrt((harpoon.vx) * (harpoon.vx) + (harpoon.vy) * (harpoon.vy));
                        if (!harpoon._piercedWhales) harpoon._piercedWhales = [];
                        harpoon._piercedWhales.push(victim);
                    } else {
                        // Last 70%: Embed flush into the surviving whale segment outline (matches obstacle embed)
                        const attachNodeIdx = Math.max(0, frontNodes.length - 1);
                        const finalAttachIdx = _embedHarpoonIntoNodes(harpoon, frontNodes, attachNodeIdx);
                        harpoon.attach(victim, finalAttachIdx, hitUb);
                    }
                }
                return;
            }
        }

        // 4. Note: Harpoons do NOT collide with or hook onto floating corpses or severed segments.
        // They only anchor to whales or segments that were struck while the whale was alive.
    }

    renderPixi(graphics, camera, width, height) {
        if (!graphics) return;
        const len = this.projectiles.length;
        if (len === 0) {
            if (graphics._hasVectorContent) {
                graphics.clear();
                graphics._hasVectorContent = false;
            }
            return;
        }
        graphics.clear();
        graphics._hasVectorContent = false;
        graphics.visible = true;

        const camX = (camera && camera.x !== undefined) ? camera.x : 0;
        const camY = (camera && camera.y !== undefined) ? camera.y : 0;
        const viewW = width || 1920;
        const viewH = height || 1080;
        const pad = 1200; // Generous margin for full rope tether extension (~1020px range)
        const viewL = camX - pad;
        const viewR = camX + viewW + pad;
        const viewT = camY - pad;
        const viewB = camY + viewH + pad;

        for (let i = 0; i < len; i++) {
            const proj = this.projectiles[i];
            if (!proj) continue;
            if (proj.x < viewL || proj.x > viewR || proj.y < viewT || proj.y > viewB) {
                if (!proj.isDocked && proj.shooter) {
                    if (proj.shooter.x < viewL || proj.shooter.x > viewR || proj.shooter.y < viewT || proj.shooter.y > viewB) {
                        continue;
                    }
                } else {
                    continue;
                }
            }
            if (typeof proj.renderPixi === 'function') {
                proj.renderPixi(graphics);
            }
        }
    }

    renderPixiShadows(shadowGraphics, camera, width, height) {
        if (!shadowGraphics) return;
        const len = this.projectiles.length;
        if (len === 0) return;

        const camX = (camera && camera.x !== undefined) ? camera.x : 0;
        const camY = (camera && camera.y !== undefined) ? camera.y : 0;
        const viewW = width || 1920;
        const viewH = height || 1080;
        const pad = 1200; // Generous margin for full rope tether extension (~1020px range)
        const viewL = camX - pad;
        const viewR = camX + viewW + pad;
        const viewT = camY - pad;
        const viewB = camY + viewH + pad;

        const gOpacity = (typeof config !== 'undefined' && config.groundShadowOpacity !== undefined)
            ? config.groundShadowOpacity
            : (typeof globalShadowOpacity !== 'undefined' ? globalShadowOpacity : 0.65);

        for (let i = 0; i < len; i++) {
            const proj = this.projectiles[i];
            if (!proj || proj.isDocked) continue;
            if (proj.x < viewL || proj.x > viewR || proj.y < viewT || proj.y > viewB) {
                if (proj.shooter) {
                    if (proj.shooter.x < viewL || proj.shooter.x > viewR || proj.shooter.y < viewT || proj.shooter.y > viewB) {
                        continue;
                    }
                } else {
                    continue;
                }
            }
            if (typeof proj.renderPixiShadow === 'function') {
                proj.renderPixiShadow(shadowGraphics, gOpacity);
            }
        }
    }

    renderPixiReticle(graphics, camera, width, height) {
        if (!graphics) return;
        const p = (typeof player !== 'undefined' && player) ? player : null;
        if (p && p.isHarpoonWhale && p.harpoon && !p.isDead && typeof p.harpoon.renderPixiReticle === 'function') {
            p.harpoon.renderPixiReticle(graphics, camera);
        } else if (typeof renderPixiDodgeballReticle === 'function') {
            renderPixiDodgeballReticle(graphics, camera, width, height);
        }
    }
}

// Global instance
const projectileManager = new ProjectileManager();
projectileManager.applyProjectileDamage = applyProjectileDamage;
if (typeof window !== 'undefined') {
    window.projectileManager = projectileManager;
    window.Projectile = Projectile;
    window.RopeTether = RopeTether;
    window.HarpoonProjectile = HarpoonProjectile;
    window.ProjectileManager = ProjectileManager;
    window.applyProjectileDamage = applyProjectileDamage;
    window._embedHarpoonIntoNodes = _embedHarpoonIntoNodes;
    window._resolveNodeEmbedPoint = _resolveNodeEmbedPoint;
}
if (typeof globalThis !== 'undefined') {
    globalThis.projectileManager = projectileManager;
    globalThis.Projectile = Projectile;
    globalThis.RopeTether = RopeTether;
    globalThis.HarpoonProjectile = HarpoonProjectile;
    globalThis.ProjectileManager = ProjectileManager;
    globalThis.applyProjectileDamage = applyProjectileDamage;
    globalThis._embedHarpoonIntoNodes = _embedHarpoonIntoNodes;
    globalThis._resolveNodeEmbedPoint = _resolveNodeEmbedPoint;
}
