/**
 * obstacles.js - Sea Obstacles: Boulders & Shipwreck Parts
 * Tusks
 *
 * Implements 8 distinct obstacle variants from user reference sketches:
 * - 4 Boulders: Solid irregular, Broken C-shape, Lobed, Hollow U-shape
 * - 4 Shipwreck Parts: Splintered Mast, Deck Planks, Anchor with rope, Naval Cannon
 * All obstacles scale 0.8x to 1.2x relative to a Level 1 narwhal.
 */

class SeaObstacle {
    constructor(type, x, y, options = {}) {
        this.type = type;
        this.x = x;
        this.y = y;
        this.scale = options.scale !== undefined ? options.scale : (0.8 + Math.random() * 0.4); // 0.8x to 1.2x
        this.angle = options.angle !== undefined ? options.angle : (Math.random() * Math.PI * 2);

        // Configure geometry based on obstacle type
        this.initGeometry();
        this.approxArea = this.calculateArea();
        const pad = 35;
        this.cachedRadius = Math.ceil(Math.max(this.radius || 0, Math.max(this.width || 0, this.height || 0) * 0.75) + pad);
        this.cachedTexture = null;
    }

    initGeometry() {
        const s = this.scale;
        switch (this.type) {
            case 'boulder_solid':
                this.radius = 52 * s;
                this.width = this.radius * 2;
                this.height = this.radius * 2;
                this.generateIrregularPoints(7, 0.75, 0.45);
                this.baseColor = '#6b7280';
                this.darkColor = '#4b5563';
                this.crackColor = '#3b2826';
                this.zHeight = 0.038;
                break;

            case 'boulder_broken':
                this.radius = 56 * s;
                this.width = this.radius * 2;
                this.height = this.radius * 2;
                this.generateBrokenCrescentPoints();
                this.baseColor = '#64748b';
                this.darkColor = '#475569';
                this.crackColor = '#3b2826';
                this.zHeight = 0.038;
                break;

            case 'boulder_lobed':
                this.radius = 54 * s;
                this.width = this.radius * 2;
                this.height = this.radius * 2;
                this.generateLobedPoints();
                this.baseColor = '#71717a';
                this.darkColor = '#52525b';
                this.crackColor = '#372725';
                this.zHeight = 0.038;
                break;

            case 'boulder_hollow':
                this.radius = 56 * s;
                this.width = this.radius * 2;
                this.height = this.radius * 2;
                this.generateHollowUPoints();
                this.baseColor = '#6b7280';
                this.darkColor = '#374151';
                this.crackColor = '#3b2826';
                this.zHeight = 0.038;
                break;

            case 'ship_mast':
                this.width = 38 * s;
                this.height = 125 * s;
                this.radius = Math.max(this.width, this.height) * 0.48;
                this.woodColor = '#8c5332';
                this.woodDark = '#6e3d21';
                this.rivetColor = '#334155';
                this.zHeight = 0.052;
                break;

            case 'ship_planks':
                this.width = 135 * s;
                this.height = 78 * s;
                this.radius = Math.max(this.width, this.height) * 0.48;
                this.woodColor = '#9a5e38';
                this.woodDark = '#784323';
                this.rivetColor = '#38bdf8';
                this.zHeight = 0.018;
                break;

            case 'ship_anchor':
                this.radius = 58 * s;
                this.width = 110 * s;
                this.height = 98 * s;
                this.ironColor = '#64748b';
                this.ironDark = '#475569';
                this.ropeColor = '#c28153';
                this.zHeight = 0.024;
                break;

            case 'ship_cannon':
                this.width = 124 * s;
                this.height = 72 * s;
                this.radius = Math.max(this.width, this.height) * 0.48;
                this.barrelColor = '#78848f';
                this.carriageColor = '#96522c';
                this.darkColor = '#1e293b';
                this.crackColor = '#4a2c20';
                this.zHeight = 0.032;
                break;

            default:
                this.radius = 50 * s;
                this.width = 100 * s;
                this.height = 100 * s;
                this.generateIrregularPoints(6, 0.8, 0.4);
                this.baseColor = '#6b7280';
                this.zHeight = 0.030;
                break;
        }
    }

    generateIrregularPoints(sides, baseR, varR) {
        this.points = [];
        const hasNoise = (typeof simplexNoise2D === 'function');
        const seedX = this.x * 0.017;
        const seedY = this.y * 0.017;
        for (let i = 0; i < sides; i++) {
            const ang = (i / sides) * Math.PI * 2;
            const n = hasNoise
                ? ((simplexNoise2D(seedX + Math.cos(ang) * 1.4, seedY + Math.sin(ang) * 1.4) + 1) * 0.5)
                : Math.random();
            const r = this.radius * (baseR + n * varR);
            this.points.push({ x: Math.cos(ang) * r, y: Math.sin(ang) * r });
        }
    }

    generateBrokenCrescentPoints() {
        this.points = [];
        const count = 10;
        const hasNoise = (typeof simplexNoise2D === 'function');
        const seedX = this.x * 0.021 + 3.1;
        const seedY = this.y * 0.021 - 1.7;
        for (let i = 0; i < count; i++) {
            const ang = (i / count) * Math.PI * 2;
            const n = hasNoise
                ? ((simplexNoise2D(seedX + Math.cos(ang) * 1.6, seedY + Math.sin(ang) * 1.6) + 1) * 0.5)
                : Math.random();
            let r = this.radius * (0.85 + n * 0.25);
            // Missing chunk between angles 0.2 rad and 1.8 rad
            if (ang > 0.2 && ang < 1.7) {
                r *= 0.42; // Deep concave bite
            }
            this.points.push({ x: Math.cos(ang) * r, y: Math.sin(ang) * r });
        }
    }

    generateLobedPoints() {
        this.points = [];
        const count = 12;
        const hasNoise = (typeof simplexNoise2D === 'function');
        const seedX = this.x * 0.019 - 2.4;
        const seedY = this.y * 0.019 + 4.2;
        for (let i = 0; i < count; i++) {
            const ang = (i / count) * Math.PI * 2;
            const lobeMod = Math.sin(ang * 3) * 0.22; // 3 bulging lobes
            const n = hasNoise
                ? ((simplexNoise2D(seedX + Math.cos(ang) * 1.5, seedY + Math.sin(ang) * 1.5) + 1) * 0.5)
                : Math.random();
            const r = this.radius * (0.82 + lobeMod + n * 0.14);
            this.points.push({ x: Math.cos(ang) * r, y: Math.sin(ang) * r });
        }
    }

    generateHollowUPoints() {
        this.points = [];
        const count = 12;
        const hasNoise = (typeof simplexNoise2D === 'function');
        const seedX = this.x * 0.018 + 5.7;
        const seedY = this.y * 0.018 - 3.3;
        for (let i = 0; i < count; i++) {
            const ang = (i / count) * Math.PI * 2;
            const n = hasNoise
                ? ((simplexNoise2D(seedX + Math.cos(ang) * 1.5, seedY + Math.sin(ang) * 1.5) + 1) * 0.5)
                : Math.random();
            let r = this.radius * (0.88 + n * 0.2);
            // U-shaped deep indentation near -PI/2 (top)
            if (ang > Math.PI * 1.2 && ang < Math.PI * 1.8) {
                r *= 0.45;
            }
            this.points.push({ x: Math.cos(ang) * r, y: Math.sin(ang) * r });
        }
    }

    calculateArea() {
        if (this.type.startsWith('boulder') || this.type === 'ship_anchor') {
            return Math.PI * this.radius * this.radius * 0.85;
        }
        return this.width * this.height * 0.8;
    }

    /**
     * Exact zero-allocation segment vs. rendered visual surface intersection.
     * Matches drawPixiGeometry() 1:1 (including concave boulder_broken cutouts,
     * boulder_lobed indentations, and rotated ship OBBs) so projectiles like
     * Harpoons and Tridents embed flush into the visible outline with zero offset.
     */
    raycastVisualSurface(x1, y1, x2, y2, out) {
        const res = out || { x: 0, y: 0, nx: 0, ny: 0, t: 0, hit: false };
        res.hit = false;
        const ang = this.angle || 0;
        const cosN = Math.cos(-ang);
        const sinN = Math.sin(-ang);
        const cosW = Math.cos(ang);
        const sinW = Math.sin(ang);

        const d1x = x1 - this.x, d1y = y1 - this.y;
        const d2x = x2 - this.x, d2y = y2 - this.y;
        const lx1 = d1x * cosN - d1y * sinN;
        const ly1 = d1x * sinN + d1y * cosN;
        const lx2 = d2x * cosN - d2y * sinN;
        const ly2 = d2x * sinN + d2y * cosN;
        const sdx = lx2 - lx1;
        const sdy = ly2 - ly1;

        let bestT = Infinity;
        let bestLx = 0, bestLy = 0, bestLnx = 0, bestLny = 0;
        let found = false;

        if (this.type && this.type.startsWith('boulder') && this.points && this.points.length >= 3) {
            const pts = this.points;
            const n = pts.length;
            let insideEnd = false;
            for (let i = 0, j = n - 1; i < n; j = i++) {
                const ax = pts[j].x, ay = pts[j].y;
                const bx = pts[i].x, by = pts[i].y;
                // Point-in-polygon parity at tip (lx2, ly2) for tunneling fallback
                if (((ay > ly2) !== (by > ly2)) && (lx2 < (bx - ax) * (ly2 - ay) / ((by - ay) || 1e-9) + ax)) {
                    insideEnd = !insideEnd;
                }
                const ex = bx - ax, ey = by - ay;
                const denom = sdx * ey - sdy * ex;
                if (Math.abs(denom) < 1e-8) continue;
                const qpx = ax - lx1, qpy = ay - ly1;
                const t = (qpx * ey - qpy * ex) / denom;
                const u = (qpx * sdy - qpy * sdx) / denom;
                if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && t < bestT) {
                    bestT = t;
                    bestLx = lx1 + sdx * t;
                    bestLy = ly1 + sdy * t;
                    const eLen = Math.hypot(ex, ey) || 1;
                    let enx = ey / eLen;
                    let eny = -ex / eLen;
                    // Ensure normal faces incoming segment start (outward from surface)
                    if (enx * sdx + eny * sdy > 0) {
                        enx = -enx;
                        eny = -eny;
                    }
                    bestLnx = enx;
                    bestLny = eny;
                    found = true;
                }
            }
            // Fallback: tip started and ended wholly inside the polygon -> snap to closest edge
            if (!found && insideEnd) {
                let bestDSq = Infinity;
                for (let i = 0, j = n - 1; i < n; j = i++) {
                    const ax = pts[j].x, ay = pts[j].y;
                    const bx = pts[i].x, by = pts[i].y;
                    const ex = bx - ax, ey = by - ay;
                    const eLenSq = ex * ex + ey * ey;
                    const u = eLenSq > 1e-6 ? Math.max(0, Math.min(1, ((lx2 - ax) * ex + (ly2 - ay) * ey) / eLenSq)) : 0;
                    const cx = ax + ex * u, cy = ay + ey * u;
                    const dSq = (lx2 - cx) * (lx2 - cx) + (ly2 - cy) * (ly2 - cy);
                    if (dSq < bestDSq) {
                        bestDSq = dSq;
                        bestT = 1.0;
                        bestLx = cx;
                        bestLy = cy;
                        const eLen = Math.sqrt(eLenSq) || 1;
                        let enx = ey / eLen;
                        let eny = -ex / eLen;
                        if (enx * sdx + eny * sdy > 0) {
                            enx = -enx;
                            eny = -eny;
                        }
                        bestLnx = enx;
                        bestLny = eny;
                        found = true;
                    }
                }
            }
        } else if (this.type === 'ship_anchor') {
            // Match rendered anchor bounds closely (radius * 0.85 centered slightly down at +4s)
            const r = (this.radius || 36) * 0.82;
            const a = sdx * sdx + sdy * sdy;
            if (a > 1e-6) {
                const b = 2 * (lx1 * sdx + ly1 * sdy);
                const c = lx1 * lx1 + ly1 * ly1 - r * r;
                const disc = b * b - 4 * a * c;
                if (disc >= 0) {
                    const sqrtD = Math.sqrt(disc);
                    let t = (-b - sqrtD) / (2 * a);
                    if (t < 0 || t > 1) t = (-b + sqrtD) / (2 * a);
                    if (t >= 0 && t <= 1) {
                        bestT = t;
                        bestLx = lx1 + sdx * t;
                        bestLy = ly1 + sdy * t;
                        const nLen = Math.hypot(bestLx, bestLy) || 1;
                        bestLnx = bestLx / nLen;
                        bestLny = bestLy / nLen;
                        found = true;
                    }
                }
            }
        } else {
            // Rotated OBB slab intersection (ship_mast, ship_planks, ship_cannon)
            const hw = (this.width || 40) * 0.5;
            const hh = (this.height || 40) * 0.5;
            let tMin = 0.0;
            let tMax = 1.0;
            let hitNx = 0, hitNy = 0;
            let slabOk = true;
            if (Math.abs(sdx) < 1e-8) {
                if (lx1 < -hw || lx1 > hw) slabOk = false;
            } else {
                const inv = 1.0 / sdx;
                let t1 = (-hw - lx1) * inv;
                let t2 = (hw - lx1) * inv;
                let nSign = -1;
                if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; nSign = 1; }
                if (t1 > tMin) { tMin = t1; hitNx = nSign; hitNy = 0; }
                if (t2 < tMax) tMax = t2;
                if (tMin > tMax) slabOk = false;
            }
            if (slabOk) {
                if (Math.abs(sdy) < 1e-8) {
                    if (ly1 < -hh || ly1 > hh) slabOk = false;
                } else {
                    const inv = 1.0 / sdy;
                    let t1 = (-hh - ly1) * inv;
                    let t2 = (hh - ly1) * inv;
                    let nSign = -1;
                    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; nSign = 1; }
                    if (t1 > tMin) { tMin = t1; hitNx = 0; hitNy = nSign; }
                    if (t2 < tMax) tMax = t2;
                    if (tMin > tMax) slabOk = false;
                }
            }
            if (slabOk && tMin >= 0 && tMin <= 1) {
                bestT = tMin;
                bestLx = lx1 + sdx * tMin;
                bestLy = ly1 + sdy * tMin;
                if (hitNx === 0 && hitNy === 0) {
                    const sLen = Math.hypot(sdx, sdy) || 1;
                    hitNx = -sdx / sLen;
                    hitNy = -sdy / sLen;
                }
                bestLnx = hitNx;
                bestLny = hitNy;
                found = true;
            }
        }

        if (!found) return null;
        res.hit = true;
        res.t = bestT;
        res.x = this.x + (bestLx * cosW - bestLy * sinW);
        res.y = this.y + (bestLx * sinW + bestLy * cosW);
        res.nx = bestLnx * cosW - bestLny * sinW;
        res.ny = bestLnx * sinW + bestLny * cosW;
        return res;
    }

    /**
     * Resolves collision with circular entities (narwhal spine nodes, tusks, ragdolls, fish, crabs, blood)
     */
    resolveCircleCollision(nodeX, nodeY, nodeRadius) {
        // Boulders and Anchor use radial circle / compound collision
        if (this.type.startsWith('boulder') || this.type === 'ship_anchor') {
            const dx = nodeX - this.x;
            const dy = nodeY - this.y;
            const d = Math.hypot(dx, dy);
            const minD = this.radius + nodeRadius;
            if (d < minD) {
                if (d > 0.0001) {
                    return {
                        nx: dx / d,
                        ny: dy / d,
                        overlap: minD - d
                    };
                } else {
                    return {
                        nx: 1,
                        ny: 0,
                        overlap: minD
                    };
                }
            }
            return null;
        }

        // Rectangular / Oriented Bounding Box obstacles (ship_mast, ship_planks, ship_cannon)
        const cos = Math.cos(-this.angle);
        const sin = Math.sin(-this.angle);
        const dx = nodeX - this.x;
        const dy = nodeY - this.y;
        const lx = dx * cos - dy * sin;
        const ly = dx * sin + dy * cos;
        const halfW = this.width / 2;
        const halfH = this.height / 2;
        const cx = Math.max(-halfW, Math.min(halfW, lx));
        const cy = Math.max(-halfH, Math.min(halfH, ly));
        const localDistX = lx - cx;
        const localDistY = ly - cy;
        const localD = Math.hypot(localDistX, localDistY);

        if (localD < nodeRadius) {
            let localNx, localNy, overlap;
            if (localD > 0.0001) {
                localNx = localDistX / localD;
                localNy = localDistY / localD;
                overlap = nodeRadius - localD;
            } else {
                const penX = halfW - Math.abs(lx);
                const penY = halfH - Math.abs(ly);
                if (penX < penY) {
                    localNx = Math.sign(lx) || 1;
                    localNy = 0;
                    overlap = penX + nodeRadius;
                } else {
                    localNx = 0;
                    localNy = Math.sign(ly) || 1;
                    overlap = penY + nodeRadius;
                }
            }
            const cosW = Math.cos(this.angle);
            const sinW = Math.sin(this.angle);
            return {
                nx: localNx * cosW - localNy * sinW,
                ny: localNx * sinW + localNy * cosW,
                overlap: overlap
            };
        }
        return null;
    }

    drawPixiGeometry(gfx) {
        if (!gfx) return;
        const hex = (str, def = 0x6b7280) => {
            if (typeof str === 'number') return str;
            if (typeof str === 'string' && str.charCodeAt(0) === 35 && str.length >= 7) return parseInt(str.slice(1, 7), 16) || def;
            return def;
        };
        const r = this.radius || 50;
        const s = this.scale || 1.0;

        if (this.type === 'boulder_solid' || this.type === 'boulder_broken' || this.type === 'boulder_lobed' || this.type === 'boulder_hollow') {
            const pts = this.points || [];
            if (pts.length > 2) {
                gfx.lineStyle(this.type === 'boulder_broken' ? 2.5 : 2.4, 0x27272a, 1.0);
                gfx.beginFill(hex(this.baseColor, 0x6b7280), 1.0);
                gfx.moveTo(pts[0].x, pts[0].y);
                for (let i = 1; i < pts.length; i++) gfx.lineTo(pts[i].x, pts[i].y);
                gfx.closePath();
                gfx.endFill();
            }
            const crackHex = hex(this.crackColor, 0x3b2826);
            if (this.type === 'boulder_solid') {
                gfx.lineStyle(1.6, hex(this.darkColor, 0x4b5563), 1.0);
                if (pts.length >= 6) {
                    gfx.moveTo(pts[1].x * 0.65, pts[1].y * 0.65);
                    gfx.lineTo(pts[3].x * 0.45, pts[3].y * 0.45);
                    gfx.lineTo(pts[5].x * 0.55, pts[5].y * 0.55);
                }
                gfx.lineStyle(1.2, crackHex, 1.0);
                gfx.moveTo(-r * 0.25, -r * 0.3); gfx.lineTo(-r * 0.05, -r * 0.1); gfx.lineTo(-r * 0.15, r * 0.25);
                gfx.moveTo(r * 0.1, -r * 0.2); gfx.lineTo(r * 0.28, -r * 0.05); gfx.lineTo(r * 0.18, r * 0.32);
            } else if (this.type === 'boulder_broken') {
                gfx.lineStyle(0); gfx.beginFill(0x0f172a, 0.25); gfx.drawCircle(r * 0.4, 0, r * 0.35); gfx.endFill();
                gfx.lineStyle(1.4, crackHex, 1.0);
                gfx.moveTo(r * 0.25, -r * 0.2); gfx.lineTo(0, -r * 0.1); gfx.lineTo(-r * 0.3, -r * 0.25);
                gfx.moveTo(0, -r * 0.1); gfx.lineTo(-r * 0.15, r * 0.3); gfx.lineTo(r * 0.2, r * 0.25);
            } else if (this.type === 'boulder_lobed') {
                gfx.lineStyle(1.8, 0x3f3f46, 1.0);
                if (pts.length >= 10) {
                    gfx.moveTo(0, 0); gfx.quadraticCurveTo(r * 0.3, -r * 0.4, pts[1].x * 0.8, pts[1].y * 0.8);
                    gfx.moveTo(0, 0); gfx.quadraticCurveTo(-r * 0.4, -r * 0.2, pts[5].x * 0.8, pts[5].y * 0.8);
                    gfx.moveTo(0, 0); gfx.quadraticCurveTo(0, r * 0.45, pts[9].x * 0.8, pts[9].y * 0.8);
                }
                gfx.lineStyle(1.1, crackHex, 1.0);
                gfx.moveTo(-r * 0.35, 0); gfx.lineTo(-r * 0.15, -r * 0.1); gfx.lineTo(r * 0.2, -r * 0.25);
                gfx.moveTo(-r * 0.15, r * 0.2); gfx.lineTo(r * 0.1, r * 0.15);
            } else {
                gfx.lineStyle(0); gfx.beginFill(0x27272a, 1.0); gfx.drawEllipse(0, -r * 0.15, r * 0.35, r * 0.25); gfx.endFill();
                gfx.lineStyle(1.3, crackHex, 1.0);
                gfx.moveTo(-r * 0.2, 0); gfx.lineTo(-r * 0.35, r * 0.35);
                gfx.moveTo(r * 0.2, 0); gfx.lineTo(r * 0.35, r * 0.38);
                gfx.moveTo(0, r * 0.1); gfx.lineTo(0, r * 0.45);
            }
            return;
        }

        if (this.type === 'ship_mast') {
            const hw = this.width * 0.5, hh = this.height * 0.5;
            gfx.lineStyle(2.6, 0x2c180e, 1.0);
            gfx.beginFill(hex(this.woodColor, 0x8c5332), 1.0);
            gfx.moveTo(-hw, hh); gfx.lineTo(-hw, -hh * 0.55); gfx.lineTo(-hw * 0.6, -hh * 0.85);
            gfx.lineTo(-hw * 0.2, -hh * 0.65); gfx.lineTo(0, -hh); gfx.lineTo(hw * 0.4, -hh * 0.7);
            gfx.lineTo(hw, -hh * 0.5); gfx.lineTo(hw, hh); gfx.closePath(); gfx.endFill();

            gfx.lineStyle(1.5, hex(this.woodDark, 0x6e3d21), 1.0);
            gfx.moveTo(-hw * 0.5, -hh * 0.5); gfx.lineTo(-hw * 0.5 + 2, hh);
            gfx.moveTo(0, -hh * 0.5); gfx.lineTo(2, hh);
            gfx.moveTo(hw * 0.5, -hh * 0.5); gfx.lineTo(hw * 0.5 + 2, hh);

            gfx.lineStyle(0); gfx.beginFill(hex(this.rivetColor, 0x334155), 1.0);
            gfx.drawCircle(-hw * 0.4, -hh * 0.3, 2.2); gfx.drawCircle(hw * 0.4, -hh * 0.2, 2.2);
            gfx.drawCircle(-hw * 0.3, 0, 2.2); gfx.drawCircle(hw * 0.3, hh * 0.2, 2.2);
            gfx.drawCircle(-hw * 0.4, hh * 0.5, 2.2); gfx.drawCircle(hw * 0.35, hh * 0.6, 2.2);
            gfx.endFill();
            this._drawSandSkirtPixi(gfx, -hw * 1.3, hw * 1.3, hh);
            return;
        }

        if (this.type === 'ship_planks') {
            const hw = this.width * 0.5, hh = this.height * 0.5;
            gfx.lineStyle(2.6, 0x2c180e, 1.0);
            gfx.beginFill(hex(this.woodColor, 0x9a5e38), 1.0);
            gfx.moveTo(-hw, -hh * 0.8); gfx.lineTo(-hw * 0.6, -hh); gfx.lineTo(-hw * 0.2, -hh * 0.85);
            gfx.lineTo(hw * 0.3, -hh * 0.95); gfx.lineTo(hw, -hh * 0.65); gfx.lineTo(hw * 0.85, hh * 0.8);
            gfx.lineTo(hw * 0.5, hh); gfx.lineTo(0, hh * 0.85); gfx.lineTo(-hw * 0.4, hh); gfx.lineTo(-hw * 0.85, hh * 0.85);
            gfx.closePath(); gfx.endFill();

            gfx.lineStyle(1.8, hex(this.woodDark, 0x784323), 1.0);
            const plankYs = [-hh * 0.45, -hh * 0.05, hh * 0.35];
            for (let pi = 0; pi < plankYs.length; pi++) {
                gfx.moveTo(-hw * 0.85, plankYs[pi]); gfx.lineTo(hw * 0.85, plankYs[pi]);
            }
            gfx.lineStyle(0); gfx.beginFill(hex(this.rivetColor, 0x38bdf8), 1.0);
            const nailYs = [-hh * 0.6, -hh * 0.25, hh * 0.15, hh * 0.55];
            for (let bx = -hw * 0.65; bx <= hw * 0.65; bx += hw * 0.4) {
                for (let ni = 0; ni < nailYs.length; ni++) gfx.drawCircle(bx, nailYs[ni], 2.0);
            }
            gfx.endFill();
            this._drawSandSkirtPixi(gfx, -hw * 1.05, hw * 1.05, hh * 0.9);
            return;
        }

        if (this.type === 'ship_anchor') {
            const ironCol = hex(this.ironColor, 0x64748b);
            gfx.lineStyle(2.8, 0x1e293b, 1.0);
            gfx.beginFill(ironCol, 1.0);
            gfx.moveTo(Math.cos(0.2) * 42 * s, 10 * s + Math.sin(0.2) * 42 * s);
            gfx.arc(0, 10 * s, 42 * s, 0.2, Math.PI - 0.2, false);
            gfx.lineTo(-44 * s, -2 * s); gfx.lineTo(-32 * s, 5 * s);
            gfx.arc(0, 10 * s, 30 * s, Math.PI - 0.3, 0.3, true);
            gfx.lineTo(32 * s, 5 * s); gfx.lineTo(44 * s, -2 * s);
            gfx.closePath(); gfx.endFill();

            gfx.beginFill(ironCol, 1.0);
            gfx.drawRect(-7 * s, -38 * s, 14 * s, 50 * s);
            gfx.drawRect(-34 * s, -30 * s, 68 * s, 8 * s);
            gfx.drawCircle(0, -42 * s, 11 * s);
            gfx.endFill();

            gfx.lineStyle(0); gfx.beginFill(0x030712, 1.0); gfx.drawCircle(0, -42 * s, 5.5 * s); gfx.endFill();
            gfx.lineStyle(1.2, 0x334155, 1.0);
            gfx.moveTo(-18 * s, 25 * s); gfx.lineTo(-8 * s, 20 * s); gfx.lineTo(0, 24 * s);

            gfx.lineStyle(4.2 * s, hex(this.ropeColor, 0xc28153), 1.0);
            gfx.moveTo(Math.cos(Math.PI * 0.7) * 8 * s, -42 * s + Math.sin(Math.PI * 0.7) * 8 * s);
            gfx.arc(0, -42 * s, 8 * s, Math.PI * 0.7, Math.PI * 2.2);
            gfx.bezierCurveTo(12 * s, -48 * s, 26 * s, -38 * s, 36 * s, -46 * s);
            gfx.lineStyle(1.5, 0x8c5332, 1.0);
            gfx.moveTo(Math.cos(Math.PI * 0.7) * 8 * s, -42 * s + Math.sin(Math.PI * 0.7) * 8 * s);
            gfx.arc(0, -42 * s, 8 * s, Math.PI * 0.7, Math.PI * 2.2);
            gfx.bezierCurveTo(12 * s, -48 * s, 26 * s, -38 * s, 36 * s, -46 * s);
            return;
        }

        if (this.type === 'ship_cannon') {
            gfx.lineStyle(2.4, 0x2b160b, 1.0);
            gfx.beginFill(hex(this.carriageColor, 0x96522c), 1.0);
            gfx.moveTo(-16 * s, 8 * s); gfx.lineTo(16 * s, -12 * s);
            gfx.lineTo(24 * s, -12 * s); gfx.lineTo(24 * s, -2 * s);
            gfx.lineTo(34 * s, -2 * s); gfx.lineTo(34 * s, 9 * s);
            gfx.lineTo(44 * s, 9 * s); gfx.lineTo(44 * s, 22 * s);
            gfx.lineTo(50 * s, 22 * s); gfx.lineTo(50 * s, 32 * s);
            gfx.lineTo(-24 * s, 32 * s); gfx.lineTo(-24 * s, 14 * s);
            gfx.closePath(); gfx.endFill();

            gfx.lineStyle(1.4, 0x6e381b, 1.0);
            gfx.moveTo(24 * s, -2 * s); gfx.lineTo(24 * s, 32 * s);
            gfx.moveTo(34 * s, 9 * s); gfx.lineTo(34 * s, 32 * s);
            gfx.moveTo(44 * s, 22 * s); gfx.lineTo(44 * s, 32 * s);
            gfx.moveTo(-18 * s, 22 * s); gfx.lineTo(20 * s, 22 * s);
            gfx.moveTo(-12 * s, 15 * s); gfx.lineTo(15 * s, 15 * s);

            gfx.lineStyle(0); gfx.beginFill(0x1e293b, 1.0);
            gfx.drawCircle(4 * s, 0, 2.0 * s); gfx.drawCircle(-10 * s, 24 * s, 2.0 * s);
            gfx.drawCircle(6 * s, 24 * s, 2.0 * s); gfx.drawCircle(26 * s, 24 * s, 2.0 * s);
            gfx.endFill();

            gfx.lineStyle(2.6, 0x1e293b, 1.0);
            gfx.beginFill(hex(this.barrelColor, 0x78848f), 1.0);
            gfx.moveTo(-36 * s, -4 * s);
            gfx.bezierCurveTo(-52 * s, 6 * s, -50 * s, 24 * s, -30 * s, 27 * s);
            gfx.lineTo(34 * s, -14 * s); gfx.lineTo(40 * s, -18 * s);
            gfx.lineTo(24 * s, -46 * s); gfx.lineTo(18 * s, -42 * s);
            gfx.closePath(); gfx.endFill();

            gfx.lineStyle(2.2, 0x334155, 1.0);
            gfx.moveTo(12 * s, -38 * s); gfx.lineTo(28 * s, -10 * s);
            gfx.moveTo(-12 * s, -22 * s); gfx.lineTo(4 * s, 6 * s);

            // Flared muzzle collar & hollow bore (rotated ellipse polygon helper)
            const drawRotEllipse = (cx, cy, rx, ry, rot) => {
                const c = Math.cos(rot), sn = Math.sin(rot);
                for (let i = 0; i < 16; i++) {
                    const a = (i / 16) * Math.PI * 2;
                    const px = cx + rx * Math.cos(a) * c - ry * Math.sin(a) * sn;
                    const py = cy + rx * Math.cos(a) * sn + ry * Math.sin(a) * c;
                    if (i === 0) gfx.moveTo(px, py); else gfx.lineTo(px, py);
                }
                gfx.closePath();
            };
            gfx.lineStyle(2.4, 0x1e293b, 1.0); gfx.beginFill(0x64748b, 1.0);
            drawRotEllipse(32 * s, -32 * s, 8 * s, 17 * s, -0.63); gfx.endFill();
            gfx.lineStyle(0); gfx.beginFill(0x0f172a, 1.0);
            drawRotEllipse(32 * s, -32 * s, 4.5 * s, 11 * s, -0.63); gfx.endFill();

            gfx.lineStyle(1.3, hex(this.crackColor, 0x4a2c20), 1.0);
            gfx.moveTo(-14 * s, -8 * s); gfx.lineTo(-8 * s, -3 * s); gfx.lineTo(-12 * s, 2 * s); gfx.lineTo(-4 * s, 8 * s);
            gfx.moveTo(6 * s, -20 * s); gfx.lineTo(12 * s, -14 * s); gfx.lineTo(9 * s, -9 * s); gfx.lineTo(16 * s, -5 * s);
            gfx.moveTo(-32 * s, 8 * s); gfx.lineTo(-26 * s, 12 * s); gfx.lineTo(-28 * s, 18 * s);

            this._drawSandSkirtPixi(gfx, -56 * s, -16 * s, 28 * s);
            this._drawSandSkirtPixi(gfx, 10 * s, 64 * s, 33 * s);
        }
    }

    _drawSandSkirtPixi(gfx, leftX, rightX, y) {
        gfx.lineStyle(1.4, 0x1c1917, 1.0);
        gfx.moveTo(leftX, y);
        const steps = 6;
        const dx = (rightX - leftX) / steps;
        for (let i = 1; i <= steps; i++) {
            const cx = leftX + dx * (i - 0.5);
            const cy = y + ((i % 2 === 0) ? -2.5 : 2.5);
            const ex = leftX + dx * i;
            gfx.quadraticCurveTo(cx, cy, ex, y);
        }
    }
}

/**
 * Procedurally generates the overhauled Boulders and Shipwreck obstacles across the arena.
 */
function generateDeepSeaObstacles() {
    obstacles = [];
    const isHarvest = (typeof currentMode !== 'undefined' && currentMode === 'HARVEST');
    const isDodgeball = (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL');
    const isArena = (typeof currentMode !== 'undefined' && currentMode === 'ARENA');
    if (isDodgeball || isArena || (typeof obstacleSetting !== 'undefined' && obstacleSetting === 'off' && !isHarvest)) {
        if (typeof rebuildObstacleSpatialIndex === 'function') {
            rebuildObstacleSpatialIndex();
        }
        return;
    }

    const totalArenaArea = (ARENA_SIZE || 3400) * (ARENA_SIZE || 3400);
    const maxAllowedArea = totalArenaArea * 0.095;
    const targetArea = isHarvest ? (totalArenaArea * 0.02) : ((typeof obstacleSetting !== 'undefined' && obstacleSetting === 'dense') ? totalArenaArea * 0.075 : totalArenaArea * 0.038);

    let accumulatedArea = 0;
    let attempts = 0;

    // 8 distinct user-requested obstacle types (4 boulders, 4 shipwreck parts)
    const boulderTypes = ['boulder_solid', 'boulder_broken', 'boulder_lobed', 'boulder_hollow'];
    const shipTypes = ['ship_mast', 'ship_planks', 'ship_anchor', 'ship_cannon'];
    const types = [
        'boulder_solid', 'boulder_broken', 'boulder_lobed', 'boulder_hollow',
        'ship_mast', 'ship_planks', 'ship_anchor', 'ship_cannon'
    ];
    const hasNoise = (typeof simplexNoise2D === 'function');

    while (accumulatedArea < targetArea && attempts < 180) {
        attempts++;
        const pad = 280;
        let ox = pad + Math.random() * (ARENA_SIZE - pad * 2);
        let oy = pad + Math.random() * (ARENA_SIZE - pad * 2);
        let biomeN = hasNoise ? simplexNoise2D(ox * 0.0013, oy * 0.0013) : 0;
        if (hasNoise && Math.abs(biomeN) < 0.15) {
            const tx = pad + Math.random() * (ARENA_SIZE - pad * 2);
            const ty = pad + Math.random() * (ARENA_SIZE - pad * 2);
            const tn = simplexNoise2D(tx * 0.0013, ty * 0.0013);
            if (Math.abs(tn) > Math.abs(biomeN)) {
                ox = tx; oy = ty; biomeN = tn;
            }
        }

        // Keep center spawning zone clear
        if (Math.hypot(ox - ARENA_SIZE / 2, oy - ARENA_SIZE / 2) < 420) continue;

        let type;
        if (hasNoise && Math.random() < 0.78) {
            const pool = (biomeN >= 0) ? boulderTypes : shipTypes;
            type = pool[Math.floor(Math.random() * pool.length)];
        } else {
            type = types[Math.floor(Math.random() * types.length)];
        }

        // Scale randomly from 0.8x to 1.2x (modulated gently by biome density)
        const scaleNoise = hasNoise ? ((simplexNoise2D(ox * 0.003 + 11.3, oy * 0.003 - 7.1) + 1) * 0.5) : Math.random();
        const scale = 0.8 + (scaleNoise * 0.65 + Math.random() * 0.35) * 0.4;
        const angle = (type === 'ship_mast' || type === 'ship_cannon') ? (-0.15 + Math.random() * 0.3) : (Math.random() * Math.PI * 2);

        const obstacle = new SeaObstacle(type, ox, oy, { scale, angle });

        if (accumulatedArea + obstacle.approxArea > maxAllowedArea) break;

        let overlaps = false;
        const safeDist = (obstacle.radius || 60) + 120;
        for (let existing of obstacles) {
            if (Math.hypot(existing.x - ox, existing.y - oy) < safeDist) {
                overlaps = true;
                break;
            }
        }

        if (!overlaps) {
            obstacles.push(obstacle);
            accumulatedArea += obstacle.approxArea;
        }
    }

    if (typeof rebuildObstacleSpatialIndex === 'function') {
        rebuildObstacleSpatialIndex();
    }
}
