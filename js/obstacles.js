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
        this.isManual = Boolean(options.isManual);
        this.id = options.id || `obs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
        if (options.occlusionGroupId !== undefined) {
            this.occlusionGroupId = options.occlusionGroupId;
        }
        if (options.extrusionHeight !== undefined) {
            this.extrusionHeight = options.extrusionHeight;
        }

        // Configure geometry based on obstacle type
        this.initGeometry(options);
        this.approxArea = this.calculateArea();
        const pad = 35;
        this.cachedRadius = Math.ceil(Math.max(this.radius || 0, Math.max(this.width || 0, this.height || 0) * 0.75) + pad);
        this.cachedTexture = null;
    }

    initGeometry(options = {}) {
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

            case 'test_pillar':
                // Flat z = 0 rectangular collision body with radial extrusion render metadata
                this.width = 110 * s;
                this.height = 110 * s;
                this.radius = Math.hypot(this.width, this.height) * 0.5;
                this.baseColor = '#64748b';
                this.sideColor = '#475569';
                this.topColor = '#cbd5e1';
                this.edgeColor = '#0f172a';
                this.rimColor = '#0f172a';
                this.darkColor = '#334155';
                this.zHeight = 0.065;
                if (this.extrusionHeight === undefined) this.extrusionHeight = 110 * s;
                if (this.occlusionGroupId === undefined) this.occlusionGroupId = this.id;
                break;

            case 'jagged_boulder':
                // Canonical z = 0 Base polygon (collision, raycast, ground shadow, spawn/delete)
                this.radius = 58 * s;
                this.width = this.radius * 2;
                this.height = this.radius * 2;
                this.generateJaggedBoulderPoints();
                // Palette harmonized with in-game boulders (cool slate body, #27272a outline, #3b2826 warm cracks)
                this.baseColor = '#717884';
                this.sideColor = '#555d69';
                this.darkColor = '#3f4652';
                this.topColor = '#939ba7';
                this.rimColor = '#27272a';
                this.crackColor = '#3b2826';
                this.zHeight = 0.044;
                if (this.extrusionHeight === undefined) this.extrusionHeight = 70 * s;
                if (this.occlusionGroupId === undefined) this.occlusionGroupId = this.id;
                // Visual representation decoupled from collision/sorting/spawn/delete:
                // swap renderStyle to 'sprite_stack' + provide visualAsset.textures for hand-drawn PNG stacks.
                this.renderStyle = options.renderStyle || 'tiered_extrusion';
                this.visualAsset = options.visualAsset || null;
                this.tiers = (this.renderStyle === 'tiered_extrusion')
                    ? this.generateJaggedBoulderTiers(options)
                    : null;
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

    _enforceConvexCW(pts, passes = 3) {
        const n = pts.length;
        if (n < 3) return pts;
        for (let p = 0; p < passes; p++) {
            for (let i = 0; i < n; i++) {
                const prev = pts[(i - 1 + n) % n];
                const curr = pts[i];
                const next = pts[(i + 1) % n];
                // Screen Y-down CW winding: cross(prev, curr, next) > 0 means valid convex corner
                const ax = curr.x - prev.x;
                const ay = curr.y - prev.y;
                const bx = next.x - curr.x;
                const by = next.y - curr.y;
                const cross = ax * by - ay * bx;
                if (cross < 0.5) {
                    const mx = (prev.x + next.x) * 0.5;
                    const my = (prev.y + next.y) * 0.5;
                    const ex = next.x - prev.x;
                    const ey = next.y - prev.y;
                    const eLen = Math.hypot(ex, ey) || 1;
                    // Outward normal for CW edge prev -> next in Y-down space is (ey, -ex)
                    curr.x = mx + (ey / eLen) * 1.5;
                    curr.y = my + (-ex / eLen) * 1.5;
                }
            }
        }
        return pts;
    }

    _clampPolyInsideParent(pts, parentPts, safeFrac) {
        const pn = parentPts.length;
        let pcx = 0, pcy = 0;
        for (let i = 0; i < pn; i++) {
            pcx += parentPts[i].x;
            pcy += parentPts[i].y;
        }
        pcx /= pn;
        pcy /= pn;

        for (let i = 0; i < pts.length; i++) {
            const dx = pts[i].x - pcx;
            const dy = pts[i].y - pcy;
            let bestT = Infinity;
            for (let j = 0, k = pn - 1; j < pn; k = j++) {
                const ax = parentPts[k].x - pcx;
                const ay = parentPts[k].y - pcy;
                const bx = parentPts[j].x - pcx;
                const by = parentPts[j].y - pcy;
                const ex = bx - ax;
                const ey = by - ay;
                const denom = dx * ey - dy * ex;
                if (Math.abs(denom) < 1e-8) continue;
                const t = (ax * ey - ay * ex) / denom;
                const u = (ax * dy - ay * dx) / denom;
                if (t > 0 && u >= -1e-4 && u <= 1.0001 && t < bestT) {
                    bestT = t;
                }
            }
            if (bestT < Infinity) {
                const maxT = bestT * safeFrac;
                if (maxT < 1.0) {
                    pts[i].x = pcx + dx * maxT;
                    pts[i].y = pcy + dy * maxT;
                }
            }
        }
        return pts;
    }

    // Sutherland-Hodgman clip of a convex polygon to half-plane (p · n <= maxDot)
    _clipPolyHalfPlane(pts, nx, ny, maxDot) {
        const n = pts.length;
        if (n < 3) return [];
        const out = [];
        for (let i = 0; i < n; i++) {
            const a = pts[i];
            const b = pts[(i + 1) % n];
            const da = a.x * nx + a.y * ny - maxDot;
            const db = b.x * nx + b.y * ny - maxDot;
            if (da <= 0) {
                out.push({ x: a.x, y: a.y });
                if (db > 0) {
                    const t = da / (da - db);
                    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
                }
            } else if (db <= 0) {
                const t = da / (da - db);
                out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
            }
        }
        const clean = [];
        for (let i = 0; i < out.length; i++) {
            const p = out[i];
            const q = out[(i + 1) % out.length];
            if (Math.hypot(q.x - p.x, q.y - p.y) > 0.75) clean.push(p);
        }
        return clean;
    }

    // Clips convex polygon `pts` so it is strictly separated from `siblingPts` by at least `gap`
    _separateConvexPolyFromSibling(pts, siblingPts, gap) {
        if (!pts || pts.length < 3 || !siblingPts || siblingPts.length < 3) return [];
        let pcx = 0, pcy = 0, scx = 0, scy = 0;
        for (let i = 0; i < pts.length; i++) {
            pcx += pts[i].x;
            pcy += pts[i].y;
        }
        pcx /= pts.length;
        pcy /= pts.length;
        for (let i = 0; i < siblingPts.length; i++) {
            scx += siblingPts[i].x;
            scy += siblingPts[i].y;
        }
        scx /= siblingPts.length;
        scy /= siblingPts.length;

        let ax = pcx - scx;
        let ay = pcy - scy;
        const al = Math.hypot(ax, ay) || 1;
        ax /= al;
        ay /= al;

        // Keep pts strictly in half-plane: p · ax >= maxSib + gap  <=>  p · (-ax) <= -(maxSib + gap)
        let maxSib = -Infinity;
        for (let i = 0; i < siblingPts.length; i++) {
            const d = siblingPts[i].x * ax + siblingPts[i].y * ay;
            if (d > maxSib) maxSib = d;
        }
        return this._clipPolyHalfPlane(pts, -ax, -ay, -(maxSib + gap));
    }

    // Light weighted corner softening on convex CW polygons: keeps broad rock faces flat
    // while rounding sharp corners so lobes look organic without turning into smooth pebbles.
    // Always returns a strictly convex CW polygon contained inside `pts`.
    _softenConvexCorners(pts, cutFrac = 0.18, maxCut = 7.0, minTurnCos = 0.88, maxVerts = 22) {
        const n = pts ? pts.length : 0;
        if (n < 3) return pts ? pts.slice() : [];
        const out = [];
        for (let i = 0; i < n; i++) {
            const prev = pts[(i - 1 + n) % n];
            const curr = pts[i];
            const next = pts[(i + 1) % n];
            const ax = curr.x - prev.x, ay = curr.y - prev.y;
            const bx = next.x - curr.x, by = next.y - curr.y;
            const la = Math.hypot(ax, ay);
            const lb = Math.hypot(bx, by);
            if (la < 5.0 || lb < 5.0) {
                out.push({ x: curr.x, y: curr.y });
                continue;
            }
            const uax = ax / la, uay = ay / la;
            const ubx = bx / lb, uby = by / lb;
            const turnCos = uax * ubx + uay * uby;
            // Keep gentle corners single-vertex to preserve jagged rock asymmetry & vertex budget
            if (turnCos > minTurnCos || out.length >= maxVerts - 2) {
                out.push({ x: curr.x, y: curr.y });
                continue;
            }
            const dA = Math.min(la * cutFrac, maxCut);
            const dB = Math.min(lb * cutFrac, maxCut);
            if (dA < 1.2 || dB < 1.2) {
                out.push({ x: curr.x, y: curr.y });
                continue;
            }
            out.push({ x: curr.x - uax * dA, y: curr.y - uay * dA });
            out.push({ x: curr.x + ubx * dB, y: curr.y + uby * dB });
        }
        // Remove near-duplicate vertices after adjacent corner cuts
        const clean = [];
        for (let i = 0; i < out.length; i++) {
            const p = out[i];
            const q = out[(i + 1) % out.length];
            if (Math.hypot(q.x - p.x, q.y - p.y) > 0.75) clean.push(p);
        }
        this._enforceConvexCW(clean, 3);
        return clean.length >= 3 ? clean : pts.slice();
    }

    // Builds a 1:1 vertex-matched inward bevel ring for a convex CW tier polygon.
    // Falls back to safe centroid lerp if any edge would shrink or flip.
    _buildBevelTopPoints(pts, desiredInset) {
        const n = pts ? pts.length : 0;
        if (n < 3 || desiredInset <= 0.1) return null;
        let cx = 0, cy = 0;
        for (let i = 0; i < n; i++) {
            cx += pts[i].x;
            cy += pts[i].y;
        }
        cx /= n;
        cy /= n;

        // Bound bevel width relative to smallest centroid-to-edge distance
        let minEdgeDist = Infinity;
        for (let i = 0; i < n; i++) {
            const a = pts[i];
            const b = pts[(i + 1) % n];
            const ex = b.x - a.x, ey = b.y - a.y;
            const len = Math.hypot(ex, ey) || 1;
            const nx = ey / len, ny = -ex / len;
            const d = (a.x - cx) * nx + (a.y - cy) * ny;
            if (d > 0 && d < minEdgeDist) minEdgeDist = d;
        }
        if (!Number.isFinite(minEdgeDist) || minEdgeDist < 3.0) return null;
        const inset = Math.min(desiredInset, minEdgeDist * 0.24);

        // Compute inward miter offset keeping 1:1 vertex correspondence with `pts`
        const out = new Array(n);
        for (let i = 0; i < n; i++) {
            const prev = pts[(i - 1 + n) % n];
            const curr = pts[i];
            const next = pts[(i + 1) % n];
            const ex1 = curr.x - prev.x, ey1 = curr.y - prev.y;
            const l1 = Math.hypot(ex1, ey1) || 1;
            const n1x = ey1 / l1, n1y = -ex1 / l1;
            const ex2 = next.x - curr.x, ey2 = next.y - curr.y;
            const l2 = Math.hypot(ex2, ey2) || 1;
            const n2x = ey2 / l2, n2y = -ex2 / l2;

            let inX = -(n1x + n2x);
            let inY = -(n1y + n2y);
            const inL = Math.hypot(inX, inY);
            if (inL < 1e-4) {
                out[i] = { x: curr.x - n1x * inset, y: curr.y - n1y * inset };
                continue;
            }
            inX /= inL;
            inY /= inL;
            const proj = -(inX * n2x + inY * n2y);
            const miter = Math.min(1.4, 1.0 / Math.max(0.55, proj));
            const step = Math.min(inset * miter, Math.hypot(curr.x - cx, curr.y - cy) * 0.45);
            out[i] = { x: curr.x + inX * step, y: curr.y + inY * step };
        }

        // Verify winding & non-flipping for every edge (keep strict 1:1 matching)
        let valid = true;
        for (let i = 0; i < n; i++) {
            const a = pts[i], b = pts[(i + 1) % n];
            const ia = out[i], ib = out[(i + 1) % n];
            const ex = b.x - a.x, ey = b.y - a.y;
            const iex = ib.x - ia.x, iey = ib.y - ia.y;
            if (ex * iex + ey * iey <= 0.05) {
                valid = false;
                break;
            }
            const next = out[(i + 2) % n];
            const cross = iex * (next.y - ib.y) - iey * (next.x - ib.x);
            if (cross < -0.01) {
                valid = false;
                break;
            }
        }
        if (valid) return out;

        // Safe fallback: uniform radial shrink toward centroid (always convex, always 1:1)
        const scale = Math.max(0.76, 1.0 - inset / minEdgeDist);
        for (let i = 0; i < n; i++) {
            out[i] = {
                x: cx + (pts[i].x - cx) * scale,
                y: cy + (pts[i].y - cy) * scale
            };
        }
        return out;
    }

    _buildInsetTierPoints(parentPts, scaleBase, scaleVar, offX, offY, seedOffset, parentSafeFrac, targetCount) {
        const pn = parentPts.length;
        let pcx = 0, pcy = 0;
        for (let i = 0; i < pn; i++) {
            pcx += parentPts[i].x;
            pcy += parentPts[i].y;
        }
        pcx /= pn;
        pcy /= pn;

        // Average parent radius for shaping compact rock lobes cleanly
        let avgR = 0;
        for (let i = 0; i < pn; i++) {
            avgR += Math.hypot(parentPts[i].x - pcx, parentPts[i].y - pcy);
        }
        avgR /= pn;

        const count = Math.max(6, Math.min(10, targetCount || pn));
        const angles = [];
        let cursor = 0;
        for (let i = 0; i < count; i++) {
            const w = 0.68 + (Math.sin(seedOffset * 2.13 + i * 3.47) * 0.5 + 0.5) * 0.72;
            angles.push(cursor);
            cursor += w;
        }
        const norm = (Math.PI * 2) / cursor;

        const pts = [];
        const stretchX = 1.05 + Math.sin(seedOffset * 1.37) * 0.10;
        const stretchY = 0.90 + Math.cos(seedOffset * 1.61) * 0.09;
        for (let i = 0; i < count; i++) {
            const ang = angles[i] * norm + seedOffset * 0.35;
            const lobe = Math.sin(ang * 2.0 + seedOffset * 1.5) * 0.10;
            const crag = Math.cos(ang * 3.0 - seedOffset * 2.3) * 0.07;
            const r = avgR * Math.max(0.24, scaleBase + (lobe + crag) * scaleVar);
            pts.push({
                x: pcx + offX + Math.cos(ang) * r * stretchX,
                y: pcy + offY + Math.sin(ang) * r * stretchY
            });
        }
        this._enforceConvexCW(pts, 4);
        this._clampPolyInsideParent(pts, parentPts, parentSafeFrac);
        this._enforceConvexCW(pts, 3);
        return pts;
    }

    generateJaggedBoulderPoints() {
        this.points = [];
        const seed = (this.x * 0.137 + this.y * 0.293);
        // Irregular 8-10 vertex convex rock polygon (CW in screen Y-down space)
        const count = 8 + Math.floor(((Math.sin(seed * 1.9 + 0.7) * 0.5 + 0.5) * 2.99));
        const stretchX = 1.07 + Math.sin(seed * 1.1) * 0.11;
        const stretchY = 0.89 + Math.cos(seed * 1.3) * 0.10;
        const angles = [];
        let cursor = 0;
        for (let i = 0; i < count; i++) {
            // Non-uniform angular steps give broad cleavage planes next to tight rock corners
            const w = 0.62 + (Math.sin(seed * 2.3 + i * 3.71) * 0.5 + 0.5) * 0.86;
            angles.push(cursor);
            cursor += w;
        }
        const norm = (Math.PI * 2) / cursor;
        for (let i = 0; i < count; i++) {
            const ang = angles[i] * norm;
            const lobe = Math.sin(ang * 2.0 + seed * 1.7) * 0.11;
            const crag = Math.cos(ang * 3.0 - seed * 2.9) * 0.08;
            const jitter = Math.sin(seed * 4.1 + i * 5.17) * 0.06;
            const r = this.radius * Math.max(0.76, Math.min(1.14, 0.96 + lobe + crag + jitter));
            this.points.push({
                x: Math.cos(ang) * r * stretchX,
                y: Math.sin(ang) * r * stretchY
            });
        }
        this._enforceConvexCW(this.points, 4);
    }

    _buildTierRockDetails(pts, seed, tierId) {
        const n = pts ? pts.length : 0;
        if (n < 3) return { seed, facets: [], cracks: [] };
        let cx = 0, cy = 0;
        let avgR = 0;
        for (let i = 0; i < n; i++) {
            cx += pts[i].x;
            cy += pts[i].y;
        }
        cx /= n;
        cy /= n;
        for (let i = 0; i < n; i++) {
            avgR += Math.hypot(pts[i].x - cx, pts[i].y - cy);
        }
        avgR /= n;

        const lerpPt = (i, t, jx = 0, jy = 0) => {
            const p = pts[((i % n) + n) % n];
            const dx = p.x - cx;
            const dy = p.y - cy;
            const len = Math.hypot(dx, dy) || 1;
            const tx = -dy / len;
            const ty = dx / len;
            return {
                x: cx + dx * t + tx * jx,
                y: cy + dy * t + ty * jy
            };
        };

        const s = Math.abs(Math.sin(seed * 12.9898) * 43758.5453) % 1;
        const s2 = Math.abs(Math.sin((seed + 3.17) * 78.233) * 19432.17) % 1;
        const s3 = Math.abs(Math.sin((seed + 7.41) * 45.164) * 31987.41) % 1;
        const isSmallTier = (tierId === 'peak' || tierId === 'shoulder' || avgR < 26);

        // Subtle chiseled inner facet ridge only on broader shelves so small peaks stay clean & readable
        const facets = [];
        if (!isSmallTier) {
            const fStart = Math.floor(s * n);
            const fMid = (fStart + Math.max(2, Math.floor(n * 0.30))) % n;
            const fEnd = (fMid + Math.max(2, Math.floor(n * 0.28))) % n;
            facets.push([
                lerpPt(fStart, 0.56 + s2 * 0.14, (s3 - 0.5) * 3.5, (s - 0.5) * 2.5),
                lerpPt(fMid, 0.34 + s3 * 0.14, (s - 0.5) * 3.5, (s2 - 0.5) * 3.5),
                lerpPt(fEnd, 0.52 + s * 0.14, (s2 - 0.5) * 2.5, (s3 - 0.5) * 3.5)
            ]);
        }

        // Short, asymmetric, gently kinked warm-brown boulder cracks (NO radiating center Y-cracks)
        const cracks = [];
        const c1Idx = Math.floor(s2 * n);
        const c1Side = (c1Idx + 1) % n;
        const jScale = isSmallTier ? 0.55 : 1.0;
        const p1a = lerpPt(c1Idx, isSmallTier ? 0.60 : 0.66, (s - 0.5) * 2.5 * jScale, 0);
        const p1m = lerpPt(c1Idx, 0.42, (s3 > 0.5 ? 1 : -1) * (2.6 + s * 3.2) * jScale, (s2 - 0.5) * 1.8 * jScale);
        const p1b = lerpPt(c1Side, 0.34 + s * 0.12, (s2 - 0.5) * 3.0 * jScale, (s3 - 0.5) * 2.4 * jScale);
        cracks.push([p1a, p1m, p1b]);

        if (!isSmallTier && n >= 7) {
            const c2Idx = (c1Idx + Math.max(3, Math.floor(n * 0.52))) % n;
            const c2Next = (c2Idx + 1) % n;
            const p2a = lerpPt(c2Idx, 0.60, (s3 - 0.5) * 2, 0);
            const p2m = lerpPt(c2Idx, 0.44, (s2 > 0.5 ? -1 : 1) * (2.2 + s3 * 3.0), 0);
            const p2b = lerpPt(c2Next, 0.44, (s - 0.5) * 2.5, 0);
            cracks.push([p2a, p2m, p2b]);
        }

        return { seed, facets, cracks };
    }

    generateJaggedBoulderTiers(options = {}) {
        const seed = (this.x * 0.137 + this.y * 0.293);
        const hTotal = this.extrusionHeight || (70 * this.scale);
        const R = this.radius || (58 * this.scale);
        const cliffAng = seed * 1.9 + 0.6;
        const ux = Math.cos(cliffAng);
        const uy = Math.sin(cliffAng);
        const vx = -uy;
        const vy = ux;
        const sideSign = (Math.sin(seed * 3.1) >= 0) ? 1 : -1;

        const baseZ1 = hTotal * (22 / 70);
        const midZ1 = hTotal * (46 / 70);
        const shoulderZ1 = hTotal * ((36 + (Math.sin(seed * 2.9) * 0.5 + 0.5) * 4) / 70); // 36..40
        const s = this.scale;

        // Tier 0: Base (z = 0..22) — this.points stays canonical for z = 0 collision/shadow,
        // visual points get light convex corner softening + one angled top bevel band.
        const baseVisPts = this._softenConvexCorners(this.points, 0.20, 7.5 * s, 0.90, 20);
        const baseTopPts = this._buildBevelTopPoints(baseVisPts, 4.2 * s);
        const baseTier = {
            id: 'base',
            z0: 0,
            z1: baseZ1,
            bevelZ: baseZ1 * 0.78,
            points: baseVisPts,
            topPoints: baseTopPts,
            topShade: 0.90,
            wallShade: 0.86,
            rockDetails: this._buildTierRockDetails(baseTopPts || baseVisPts, seed + 0.5, 'base')
        };

        // Tier 1: Mid (z = 22..46) — smaller & shifted sideways so Base exposes a broad shelf
        const rawMidPts = this._buildInsetTierPoints(
            this.points,
            0.54,
            0.90,
            ux * R * 0.26 + vx * sideSign * R * 0.06,
            uy * R * 0.26 + vy * sideSign * R * 0.06,
            seed + 1.7,
            0.92,
            8
        );
        const midPts = this._softenConvexCorners(rawMidPts, 0.20, 6.5 * s, 0.90, 20);
        const midTopPts = this._buildBevelTopPoints(midPts, 3.6 * s);
        const midTier = {
            id: 'mid',
            z0: baseZ1,
            z1: midZ1,
            bevelZ: baseZ1 + (midZ1 - baseZ1) * 0.78,
            points: midPts,
            topPoints: midTopPts,
            topShade: 0.99,
            wallShade: 0.94,
            rockDetails: this._buildTierRockDetails(midTopPts || midPts, seed + 2.3, 'mid')
        };

        // Tier 2: Shoulder lobe (z = 22..~38) — sibling z-band lobe strictly separated from Mid on opposite Base shelf
        const tiers = [baseTier];
        const includeShoulder = (options.includeShoulder !== false);
        if (includeShoulder) {
            const rawShoulderPts = this._buildInsetTierPoints(
                this.points,
                0.38,
                0.85,
                -ux * R * 0.38 - vx * sideSign * R * 0.12,
                -uy * R * 0.38 - vy * sideSign * R * 0.12,
                seed + 4.3,
                0.91,
                7
            );
            const shoulderGap = Math.max(3.5, 4.0 * s);
            const clippedShoulderPts = this._separateConvexPolyFromSibling(rawShoulderPts, midPts, shoulderGap);
            const shoulderPts = this._softenConvexCorners(clippedShoulderPts, 0.20, 5.0 * s, 0.90, 18);
            let sArea = 0;
            for (let i = 0; i < shoulderPts.length; i++) {
                const p = shoulderPts[i];
                const q = shoulderPts[(i + 1) % shoulderPts.length];
                sArea += p.x * q.y - q.x * p.y;
            }
            if (shoulderPts.length >= 4 && Math.abs(sArea) * 0.5 >= 140 * s * s) {
                const shoulderTopPts = this._buildBevelTopPoints(shoulderPts, 3.2 * s);
                tiers.push({
                    id: 'shoulder',
                    z0: baseZ1,
                    z1: shoulderZ1,
                    bevelZ: baseZ1 + (shoulderZ1 - baseZ1) * 0.76,
                    points: shoulderPts,
                    topPoints: shoulderTopPts,
                    topShade: 0.94,
                    wallShade: 0.90,
                    rockDetails: this._buildTierRockDetails(shoulderTopPts || shoulderPts, seed + 5.1, 'shoulder')
                });
            }
        }
        tiers.push(midTier);

        // Tier 3: Peak (z = 46..70) — smaller crown offset again so Mid also exposes a shelf
        const rawPeakPts = this._buildInsetTierPoints(
            rawMidPts,
            0.56,
            0.90,
            -ux * R * 0.06 - vx * sideSign * R * 0.14,
            -uy * R * 0.06 - vy * sideSign * R * 0.14,
            seed + 7.9,
            0.88,
            7
        );
        const peakPts = this._softenConvexCorners(rawPeakPts, 0.21, 4.5 * s, 0.90, 18);
        const peakTopPts = this._buildBevelTopPoints(peakPts, 3.4 * s);
        tiers.push({
            id: 'peak',
            z0: midZ1,
            z1: hTotal,
            bevelZ: midZ1 + (hTotal - midZ1) * 0.75,
            points: peakPts,
            topPoints: peakTopPts,
            topShade: 1.07,
            wallShade: 1.00,
            rockDetails: this._buildTierRockDetails(peakTopPts || peakPts, seed + 8.7, 'peak')
        });

        return tiers;
    }

    calculateArea() {
        if (this.type.startsWith('boulder') || this.type === 'jagged_boulder' || this.type === 'ship_anchor') {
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

        if (this.type && (this.type.startsWith('boulder') || this.type === 'jagged_boulder') && this.points && this.points.length >= 3) {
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
        // Exact z = 0 convex Base polygon collision for jagged_boulder
        if (this.type === 'jagged_boulder' && this.points && this.points.length >= 3) {
            const cos = Math.cos(-this.angle);
            const sin = Math.sin(-this.angle);
            const dx = nodeX - this.x;
            const dy = nodeY - this.y;
            const lx = dx * cos - dy * sin;
            const ly = dx * sin + dy * cos;

            const pts = this.points;
            const n = pts.length;
            let inside = true;
            let bestDistSq = Infinity;
            let bestCx = 0, bestCy = 0;
            let bestEdgeNx = 1, bestEdgeNy = 0;
            let minInwardDist = Infinity;
            let minInwardNx = 1, minInwardNy = 0;

            for (let i = 0, j = n - 1; i < n; j = i++) {
                const ax = pts[j].x, ay = pts[j].y;
                const bx = pts[i].x, by = pts[i].y;
                const ex = bx - ax, ey = by - ay;
                const eLenSq = ex * ex + ey * ey;
                const eLen = Math.sqrt(eLenSq) || 1;
                // CW screen Y-down outward unit normal
                const enx = ey / eLen;
                const eny = -ex / eLen;

                const signedDist = (lx - ax) * enx + (ly - ay) * eny;
                if (signedDist > 0) {
                    inside = false;
                } else if (-signedDist < minInwardDist) {
                    minInwardDist = -signedDist;
                    minInwardNx = enx;
                    minInwardNy = eny;
                }

                const u = eLenSq > 1e-8 ? Math.max(0, Math.min(1, ((lx - ax) * ex + (ly - ay) * ey) / eLenSq)) : 0;
                const cx = ax + ex * u;
                const cy = ay + ey * u;
                const dSq = (lx - cx) * (lx - cx) + (ly - cy) * (ly - cy);
                if (dSq < bestDistSq) {
                    bestDistSq = dSq;
                    bestCx = cx;
                    bestCy = cy;
                    bestEdgeNx = enx;
                    bestEdgeNy = eny;
                }
            }

            if (inside) {
                const cosW = Math.cos(this.angle);
                const sinW = Math.sin(this.angle);
                return {
                    nx: minInwardNx * cosW - minInwardNy * sinW,
                    ny: minInwardNx * sinW + minInwardNy * cosW,
                    overlap: minInwardDist + nodeRadius
                };
            }
            if (bestDistSq < nodeRadius * nodeRadius) {
                const d = Math.sqrt(bestDistSq);
                let localNx, localNy;
                if (d > 0.0001) {
                    localNx = (lx - bestCx) / d;
                    localNy = (ly - bestCy) / d;
                } else {
                    localNx = bestEdgeNx;
                    localNy = bestEdgeNy;
                }
                const cosW = Math.cos(this.angle);
                const sinW = Math.sin(this.angle);
                return {
                    nx: localNx * cosW - localNy * sinW,
                    ny: localNx * sinW + localNy * cosW,
                    overlap: nodeRadius - d
                };
            }
            return null;
        }

        // Boulders and Anchor use radial circle / compound collision
        if (this.type.startsWith('boulder') || this.type === 'jagged_boulder' || this.type === 'ship_anchor') {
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
            return;
        }

        if (this.type === 'test_pillar') {
            // Flat z = 0 base footprint fallback (PixiRadialExtrusion renders the full 3D pillar + rim)
            const hw = this.width * 0.5, hh = this.height * 0.5;
            gfx.lineStyle(2.5, hex(this.rimColor, 0x0f172a), 0.85);
            gfx.beginFill(hex(this.baseColor, 0x64748b), 1.0);
            gfx.drawRect(-hw, -hh, this.width, this.height);
            gfx.endFill();
            return;
        }

        if (this.type === 'jagged_boulder' && this.points && this.points.length >= 3) {
            // Flat z = 0 fallback (PixiRadialExtrusion renders the stepped-tier or sprite-stacked boulder + shadow)
            const pts = this.points;
            gfx.lineStyle(1.8, hex(this.rimColor, 0x28303d), 1.0);
            gfx.beginFill(hex(this.baseColor, 0x7b8491), 1.0);
            gfx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) gfx.lineTo(pts[i].x, pts[i].y);
            gfx.closePath();
            gfx.endFill();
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
