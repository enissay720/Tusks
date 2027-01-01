/**
 * js/pixi/pixi_radial_extrusion.js
 * Modular GTA 2-style radial extrusion renderer (pure visual illusion).
 *
 * Reads flat z = 0 obstacle footprints and live world-space camera center C,
 * draws permanent footprint rim + backface-culled extruded side faces +
 * projected top cap + Option A player-only screen-space occlusion fade.
 * Never mutates physics hitboxes, collision bounds, or AI state.
 *
 * Zero-allocation hot loop: reuses pre-allocated scratch buffers/arrays.
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./pixi_utils'], factory);
    } else if (typeof module === 'object' && module.exports) {
        let utils = null;
        try { utils = require('./pixi_utils'); } catch (e) {}
        module.exports = factory(utils);
    } else {
        root.PixiRadialExtrusion = factory(root.PixiUtils);
    }
}(typeof self !== 'undefined' ? self : this, function (PixiUtils) {
    'use strict';

    const hexToNumber = (PixiUtils && PixiUtils.hexToNumber) ? PixiUtils.hexToNumber : function (hexStr, def = 0x64748b) {
        if (typeof hexStr === 'number') return hexStr;
        if (typeof hexStr === 'string' && hexStr.charCodeAt(0) === 35 && hexStr.length >= 7) {
            return parseInt(hexStr.slice(1, 7), 16) || def;
        }
        return def;
    };

    const _shadeHex = (colorNum, factor) => {
        const r = Math.min(255, Math.max(0, Math.round(((colorNum >> 16) & 255) * factor)));
        const g = Math.min(255, Math.max(0, Math.round(((colorNum >> 8) & 255) * factor)));
        const b = Math.min(255, Math.max(0, Math.round((colorNum & 255) * factor)));
        return (r << 16) | (g << 8) | b;
    };

    const _mixHex = (colorA, colorB, t) => {
        const k = t < 0 ? 0 : (t > 1 ? 1 : t);
        const ar = (colorA >> 16) & 255, ag = (colorA >> 8) & 255, ab = colorA & 255;
        const br = (colorB >> 16) & 255, bg = (colorB >> 8) & 255, bb = colorB & 255;
        const r = Math.round(ar + (br - ar) * k);
        const g = Math.round(ag + (bg - ag) * k);
        const b = Math.round(ab + (bb - ab) * k);
        return (r << 16) | (g << 8) | b;
    };

    // Deterministic lightweight PRNG for seamless procedural GPU rock textures
    function _makeRockRng(seed) {
        let s = (seed >>> 0) || 1337;
        return function () {
            s = (s + 0x6D2B79F5) >>> 0;
            let t = Math.imul(s ^ (s >>> 15), 1 | s);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function _createRockNoise4D(seed) {
        let snLib = (typeof SimplexNoise !== 'undefined' && SimplexNoise) ? SimplexNoise
            : (typeof globalThis !== 'undefined' && globalThis.SimplexNoise ? globalThis.SimplexNoise : null);
        if (!snLib && typeof require === 'function') {
            try { snLib = require('../lib/simplex-noise.min.js'); } catch (e) {}
        }
        if (snLib && typeof snLib.createNoise4D === 'function') {
            return snLib.createNoise4D(_makeRockRng(seed));
        }
        return null;
    }

    function _bakeRockTopTexture(size) {
        if (typeof PIXI === 'undefined' || !PIXI.Texture || typeof PIXI.Texture.fromBuffer !== 'function') {
            return null;
        }
        const noise4D = _createRockNoise4D(9187);
        const noiseFine = _createRockNoise4D(4421);
        const buf = new Uint8Array(size * size * 4);
        const twoPi = Math.PI * 2;
        for (let y = 0; y < size; y++) {
            const v = (y / size) * twoPi;
            const cv = Math.cos(v), sv = Math.sin(v);
            for (let x = 0; x < size; x++) {
                const u = (x / size) * twoPi;
                const cu = Math.cos(u), su = Math.sin(u);

                // Smooth 3-octave torus-wrapped fBm (broad stone mottling)
                let fbm = 0, ridged = 0, fine = 0;
                if (noise4D) {
                    const n1 = noise4D(cu * 1.8, su * 1.8, cv * 1.8, sv * 1.8);
                    const n2 = noise4D(cu * 3.6 + 1.3, su * 3.6 - 0.7, cv * 3.6 + 0.5, sv * 3.6 - 1.1);
                    const n3 = noise4D(cu * 7.2 - 0.9, su * 7.2 + 1.4, cv * 7.2 - 0.6, sv * 7.2 + 0.8);
                    fbm = n1 * 0.55 + n2 * 0.30 + n3 * 0.15;
                    // Soft sculpted chisel planes (no blocky quantization)
                    ridged = (1.0 - Math.abs(n1)) * 0.60 + (1.0 - Math.abs(n2)) * 0.40 - 0.62;
                } else {
                    fbm = Math.sin(u * 2.0 + sv * 0.9) * Math.cos(v * 2.0 - su * 0.7) * 0.55
                        + Math.sin(u * 4.0 - v * 3.0) * 0.25;
                    ridged = (1.0 - Math.abs(Math.sin(u * 2.0 + v * 1.0))) * 0.4 - 0.2;
                }
                if (noiseFine) {
                    // Sparse mineral pitting & pale quartz flecks
                    fine = noiseFine(cu * 11.5, su * 11.5, cv * 11.5, sv * 11.5);
                } else {
                    fine = Math.sin(u * 11.0 + v * 7.0) * Math.cos(u * 5.0 - v * 13.0) * 0.5;
                }

                let lum = 0.935 + fbm * 0.095 + ridged * 0.055;
                let warmShift = 0.0;
                if (fine > 0.58) {
                    // Subtle pale coastal mineral fleck
                    lum += (fine - 0.58) * 0.17;
                } else if (fine < -0.54) {
                    // Subtle weathered dark pore (warm umber hint matching boulder crackColor #3b2826)
                    const pit = (-0.54 - fine);
                    lum -= pit * 0.26;
                    warmShift = pit * 0.45;
                }

                // Micro-troughs lean gently warm (espresso-slate harmony with in-game boulders)
                const trough = fbm < -0.18 ? (-0.18 - fbm) * 0.30 : 0.0;
                warmShift = Math.min(0.28, warmShift + trough);

                const r = Math.min(1, Math.max(0.55, lum + warmShift * 0.04));
                const g = Math.min(1, Math.max(0.52, lum - warmShift * 0.02));
                const b = Math.min(1, Math.max(0.50, lum - warmShift * 0.06));

                const idx = (y * size + x) * 4;
                buf[idx]     = Math.round(r * 255);
                buf[idx + 1] = Math.round(g * 255);
                buf[idx + 2] = Math.round(b * 255);
                buf[idx + 3] = 255;
            }
        }
        const pma = (PIXI.ALPHA_MODES && PIXI.ALPHA_MODES.PMA !== undefined) ? PIXI.ALPHA_MODES.PMA : 1;
        const texOpts = { alphaMode: pma, resolution: 1 };
        if (PIXI.WRAP_MODES && PIXI.WRAP_MODES.REPEAT !== undefined) texOpts.wrapMode = PIXI.WRAP_MODES.REPEAT;
        return PIXI.Texture.fromBuffer(buf, size, size, texOpts);
    }

    function _bakeRockWallTexture(size) {
        if (typeof PIXI === 'undefined' || !PIXI.Texture || typeof PIXI.Texture.fromBuffer !== 'function') {
            return null;
        }
        const noise4D = _createRockNoise4D(6151);
        const buf = new Uint8Array(size * size * 4);
        const twoPi = Math.PI * 2;
        for (let y = 0; y < size; y++) {
            const v = (y / size) * twoPi;
            const cv = Math.cos(v), sv = Math.sin(v);
            for (let x = 0; x < size; x++) {
                const u = (x / size) * twoPi;
                const cu = Math.cos(u), su = Math.sin(u);

                // Gently warped horizontal sedimentary strata (smooth, zero moire)
                let warp = 0, vert = 0, mottle = 0;
                if (noise4D) {
                    warp = noise4D(cu * 1.4, su * 1.4, cv * 1.4, sv * 1.4) * 0.55;
                    vert = noise4D(cu * 5.2 + 2.1, su * 5.2 - 1.3, cv * 1.3, sv * 1.3);
                    mottle = noise4D(cu * 3.1 - 0.8, su * 3.1 + 0.4, cv * 3.1 + 1.2, sv * 3.1 - 0.7);
                } else {
                    warp = Math.sin(u * 2.0 + sv) * 0.4;
                    vert = Math.cos(u * 5.0 - sv * 0.6) * 0.5;
                    mottle = Math.sin(u * 3.0 + v * 3.0) * 0.4;
                }

                const strataWave = Math.sin(v * 3.0 + warp * 2.3) * 0.55 + Math.sin(v * 6.0 - warp * 1.7) * 0.25;
                // Smooth bedding groove along troughs + vertical chisel ridges
                const bedding = strataWave < -0.35 ? (strataWave + 0.35) * 0.22 : strataWave * 0.045;
                const chisel = (1.0 - Math.abs(vert)) * 0.08 - 0.04;
                const lum = 0.92 + bedding + chisel + mottle * 0.075;
                const warmShift = (strataWave < -0.35) ? Math.min(0.24, (-0.35 - strataWave) * 0.35) : 0.0;

                const r = Math.min(1, Math.max(0.50, lum + warmShift * 0.04));
                const g = Math.min(1, Math.max(0.47, lum - warmShift * 0.02));
                const b = Math.min(1, Math.max(0.44, lum - warmShift * 0.06));

                const idx = (y * size + x) * 4;
                buf[idx]     = Math.round(r * 255);
                buf[idx + 1] = Math.round(g * 255);
                buf[idx + 2] = Math.round(b * 255);
                buf[idx + 3] = 255;
            }
        }
        const pma = (PIXI.ALPHA_MODES && PIXI.ALPHA_MODES.PMA !== undefined) ? PIXI.ALPHA_MODES.PMA : 1;
        const texOpts = { alphaMode: pma, resolution: 1 };
        if (PIXI.WRAP_MODES && PIXI.WRAP_MODES.REPEAT !== undefined) texOpts.wrapMode = PIXI.WRAP_MODES.REPEAT;
        return PIXI.Texture.fromBuffer(buf, size, size, texOpts);
    }

    // Pure math helpers (reusable for future interiors, walls, and tapered rocks)
    function computeClampedScale(z, hCam, maxScale, centerDist, maxOffset) {
        const safeH = (hCam > 1) ? hCam : 520;
        const safeZ = Math.max(0, Math.min(safeH - 1, z || 0));
        const maxS = (maxScale > 1.0) ? maxScale : 1.22;
        let s = safeH / Math.max(1.0, safeH - safeZ);
        if (s > maxS) s = maxS;
        if (s < 1.0) s = 1.0;
        if (maxOffset > 0 && centerDist > 1e-4) {
            const offsetCap = 1.0 + maxOffset / centerDist;
            if (offsetCap < s) s = offsetCap;
        }
        return s;
    }

    function projectPoint(px, py, z, camCenterX, camCenterY, hCam, maxScale, out, scaleOverride) {
        const s = (scaleOverride !== undefined)
            ? scaleOverride
            : computeClampedScale(z, hCam, maxScale, 0, 0);
        const rx = camCenterX + (px - camCenterX) * s;
        const ry = camCenterY + (py - camCenterY) * s;
        if (out) {
            out.x = rx;
            out.y = ry;
            return out;
        }
        return { x: rx, y: ry };
    }

    // Tests whether segment (x1,y1)->(x2,y2) intersects oriented box centered at (ox,oy)
    function segmentIntersectsOBB(x1, y1, x2, y2, ox, oy, width, height, angle) {
        const cos = Math.cos(-(angle || 0));
        const sin = Math.sin(-(angle || 0));
        const d1x = x1 - ox, d1y = y1 - oy;
        const d2x = x2 - ox, d2y = y2 - oy;
        const lx1 = d1x * cos - d1y * sin;
        const ly1 = d1x * sin + d1y * cos;
        const lx2 = d2x * cos - d2y * sin;
        const ly2 = d2x * sin + d2y * cos;
        const dx = lx2 - lx1;
        const dy = ly2 - ly1;
        const hw = (width || 60) * 0.5;
        const hh = (height || 60) * 0.5;

        let tMin = 0.0;
        let tMax = 1.0;
        if (Math.abs(dx) < 1e-8) {
            if (lx1 < -hw || lx1 > hw) return false;
        } else {
            const inv = 1.0 / dx;
            let t1 = (-hw - lx1) * inv;
            let t2 = (hw - lx1) * inv;
            if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
            if (t1 > tMin) tMin = t1;
            if (t2 < tMax) tMax = t2;
            if (tMin > tMax) return false;
        }
        if (Math.abs(dy) < 1e-8) {
            if (ly1 < -hh || ly1 > hh) return false;
        } else {
            const inv = 1.0 / dy;
            let t1 = (-hh - ly1) * inv;
            let t2 = (hh - ly1) * inv;
            if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
            if (t1 > tMin) tMin = t1;
            if (t2 < tMax) tMax = t2;
            if (tMin > tMax) return false;
        }
        return tMin <= tMax && tMax >= 0.0 && tMin <= 1.0;
    }

    // Insertion sort on 8-element scratch array (zero allocation)
    function _sortPointsXY(arr, count) {
        for (let i = 1; i < count; i++) {
            const kx = arr[i].x;
            const ky = arr[i].y;
            let j = i - 1;
            while (j >= 0 && (arr[j].x > kx || (arr[j].x === kx && arr[j].y > ky))) {
                arr[j + 1].x = arr[j].x;
                arr[j + 1].y = arr[j].y;
                j--;
            }
            arr[j + 1].x = kx;
            arr[j + 1].y = ky;
        }
    }

    function _cross(o, a, b) {
        return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    }

    function _distToSegmentSq(px, py, ax, ay, bx, by) {
        const vx = bx - ax;
        const vy = by - ay;
        const lenSq = vx * vx + vy * vy;
        let t = 0;
        if (lenSq > 1e-8) {
            t = ((px - ax) * vx + (py - ay) * vy) / lenSq;
            if (t < 0) t = 0;
            else if (t > 1) t = 1;
        }
        const cx = ax + vx * t - px;
        const cy = ay + vy * t - py;
        return cx * cx + cy * cy;
    }

    // Tests whether segment (x1,y1)->(x2,y2) intersects a convex polygon (CW or CCW)
    function segmentIntersectsConvexPoly(x1, y1, x2, y2, poly, polyLen) {
        if (polyLen < 3) return false;
        // Detect winding sign from first non-degenerate triple
        let wind = 0;
        for (let i = 0; i < polyLen; i++) {
            const p0 = poly[i];
            const p1 = poly[(i + 1) % polyLen];
            const p2 = poly[(i + 2) % polyLen];
            const c = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x);
            if (Math.abs(c) > 1e-6) { wind = c > 0 ? 1 : -1; break; }
        }
        if (wind === 0) return false;
        const dx = x2 - x1;
        const dy = y2 - y1;
        let tMin = 0.0;
        let tMax = 1.0;
        for (let i = 0, j = polyLen - 1; i < polyLen; j = i++) {
            const a = poly[j];
            const b = poly[i];
            const ex = b.x - a.x;
            const ey = b.y - a.y;
            // Inward normal for chosen winding
            const nx = (wind > 0) ? -ey : ey;
            const ny = (wind > 0) ? ex : -ex;
            const num = (x1 - a.x) * nx + (y1 - a.y) * ny;
            const den = dx * nx + dy * ny;
            if (Math.abs(den) < 1e-8) {
                if (num < 0) return false;
            } else {
                const t = -num / den;
                if (den > 0) {
                    if (t > tMin) tMin = t;
                } else {
                    if (t < tMax) tMax = t;
                }
                if (tMin > tMax) return false;
            }
        }
        return tMin <= tMax;
    }

    // Closest squared distance from point (px, py) to polygon (returns 0 if strictly inside)
    function _minDistSqToPoly(px, py, poly, polyLen) {
        if (polyLen < 3) return Infinity;
        let best = Infinity;
        let hasPos = false;
        let hasNeg = false;
        for (let i = 0, j = polyLen - 1; i < polyLen; j = i++) {
            const a = poly[j];
            const b = poly[i];
            const dSq = _distToSegmentSq(px, py, a.x, a.y, b.x, b.y);
            if (dSq < best) best = dSq;
            const c = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
            if (c > 1e-6) hasPos = true;
            else if (c < -1e-6) hasNeg = true;
        }
        return (hasPos && hasNeg) ? best : 0;
    }

    // Exact separating-plane ordering for two disjoint convex sibling tiers (zero allocation).
    // Returns +1 if polyA is on camera's side of the widest separating gap (draw B before A),
    // -1 if polyB is on camera's side (draw A before B), or 0 if polygons overlap (fallback).
    function _compareSiblingSeparatingPlane(camX, camY, polyA, lenA, polyB, lenB) {
        if (lenA < 3 || lenB < 3) return 0;
        let bestGap = -Infinity;
        let bestNx = 0, bestNy = 0, bestSep = 0;
        let bestAIsLow = true;

        for (let pass = 0; pass < 2; pass++) {
            const src = (pass === 0) ? polyA : polyB;
            const sLen = (pass === 0) ? lenA : lenB;
            for (let i = 0; i < sLen; i++) {
                const j = (i + 1) % sLen;
                const ex = src[j].x - src[i].x;
                const ey = src[j].y - src[i].y;
                const el = Math.hypot(ex, ey);
                if (el < 1e-5) continue;
                const nx = ey / el;
                const ny = -ex / el;

                let minA = Infinity, maxA = -Infinity;
                for (let k = 0; k < lenA; k++) {
                    const d = polyA[k].x * nx + polyA[k].y * ny;
                    if (d < minA) minA = d;
                    if (d > maxA) maxA = d;
                }
                let minB = Infinity, maxB = -Infinity;
                for (let k = 0; k < lenB; k++) {
                    const d = polyB[k].x * nx + polyB[k].y * ny;
                    if (d < minB) minB = d;
                    if (d > maxB) maxB = d;
                }

                if (maxA <= minB) {
                    const gap = minB - maxA;
                    if (gap > bestGap) {
                        bestGap = gap;
                        bestNx = nx;
                        bestNy = ny;
                        bestSep = (maxA + minB) * 0.5;
                        bestAIsLow = true;
                    }
                } else if (maxB <= minA) {
                    const gap = minA - maxB;
                    if (gap > bestGap) {
                        bestGap = gap;
                        bestNx = nx;
                        bestNy = ny;
                        bestSep = (maxB + minA) * 0.5;
                        bestAIsLow = false;
                    }
                }
            }
        }

        if (bestGap < -1e-4) return 0;
        const camSide = (camX * bestNx + camY * bestNy) - bestSep;
        if (Math.abs(camSide) <= 1e-5) return 0;
        return bestAIsLow ? (camSide < 0 ? 1 : -1) : (camSide > 0 ? 1 : -1);
    }

    // Works for any winding (CCW or CW) convex polygon with >= 3 vertices
    function circleIntersectsConvexPoly(cx, cy, r, poly, polyLen) {
        if (polyLen < 3) return false;
        let hasPos = false;
        let hasNeg = false;
        const rSq = r * r;
        for (let i = 0, j = polyLen - 1; i < polyLen; j = i++) {
            const a = poly[j];
            const b = poly[i];
            if (_distToSegmentSq(cx, cy, a.x, a.y, b.x, b.y) <= rSq) return true;
            const c = (b.x - a.x) * (cy - a.y) - (b.y - a.y) * (cx - a.x);
            if (c > 1e-6) hasPos = true;
            else if (c < -1e-6) hasNeg = true;
        }
        // Strictly inside if all cross products share the same sign
        return !(hasPos && hasNeg);
    }

    class PixiRadialExtrusion {
        constructor(extrusionLayer, footprintLayer, renderer = null) {
            this.extrusionLayer = extrusionLayer || null;
            this.footprintLayer = footprintLayer || null;
            this.renderer = renderer || null;

            this.entries = new Map(); // obs -> { bodyContainer, bodyGfx, footprintGfx, alphaFilter, filterArr, filterRect, isStack, stackAtlas, stackTextures, stackSprites }
            this._seenObs = new Set();
            this._pruneScratch = [];
            this._pruneCb = (entry, obs) => {
                if (!this._seenObs.has(obs)) this._pruneScratch.push(obs);
            };

            // Occlusion group alpha & trigger maps (cleared / updated in place)
            this._groupAlpha = new Map();    // groupKey -> smoothed alpha [target..1.0]
            this._groupOccluded = new Set(); // groupKey set for current frame
            this._groupSeen = new Set();     // active groupKeys this frame
            this._groupPruneScratch = [];
            this._groupPruneCb = (alpha, key) => {
                if (!this._groupSeen.has(key)) this._groupPruneScratch.push(key);
            };
            this._stepTargetAlpha = 1.0;
            this._stepLerpT = 0.2;
            this._updateGroupAlphaCb = (gk) => {
                const target = this._groupOccluded.has(gk) ? this._stepTargetAlpha : 1.0;
                const prev = this._groupAlpha.has(gk) ? this._groupAlpha.get(gk) : 1.0;
                let next = prev + (target - prev) * this._stepLerpT;
                if (Math.abs(next - target) < 0.004) next = target;
                this._groupAlpha.set(gk, next);
            };

            // Pre-allocated corner & hull scratch buffers (zero per-frame allocations)
            this._baseCorners = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];
            this._topCorners = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];
            this._shadowTopCorners = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];
            this._polyBase = [];
            this._polyTop = [];
            this._polyShadowTop = [];
            for (let i = 0; i < 24; i++) {
                this._polyBase.push({ x: 0, y: 0 });
                this._polyTop.push({ x: 0, y: 0 });
                this._polyShadowTop.push({ x: 0, y: 0 });
            }
            this._hullInput = [];
            this._hullLower = [];
            this._hullUpper = [];
            this._hullOut = [];
            for (let i = 0; i < 64; i++) {
                this._hullInput.push({ x: 0, y: 0 });
                this._hullLower.push({ x: 0, y: 0 });
                this._hullUpper.push({ x: 0, y: 0 });
                this._hullOut.push({ x: 0, y: 0 });
            }
            this._faceOrder = [0, 1, 2, 3];
            this._faceDistSq = [0, 0, 0, 0];
            this._faceVisible = [false, false, false, false];
            // Pre-allocated scratch buffers for discrete tiered extrusion slabs (zero per-frame allocations)
            this._tierMaxCount = 8;
            this._tierMaxVerts = 24;
            this._tierBaseWorld = [];
            this._tierTopWorld = [];
            this._tierBottomProj = [];
            this._tierBevelProj = [];
            this._tierTopProj = [];
            this._tierOrder = [];
            this._tierLens = [];
            this._tierMinDistSq = [];
            this._tierZ0 = [];
            for (let t = 0; t < this._tierMaxCount; t++) {
                const bw = [];
                const tw = [];
                const bp = [];
                const mp = [];
                const tp = [];
                for (let v = 0; v < this._tierMaxVerts; v++) {
                    bw.push({ x: 0, y: 0 });
                    tw.push({ x: 0, y: 0 });
                    bp.push({ x: 0, y: 0 });
                    mp.push({ x: 0, y: 0 });
                    tp.push({ x: 0, y: 0 });
                }
                this._tierBaseWorld.push(bw);
                this._tierTopWorld.push(tw);
                this._tierBottomProj.push(bp);
                this._tierBevelProj.push(mp);
                this._tierTopProj.push(tp);
                this._tierOrder.push(t);
                this._tierLens.push(0);
                this._tierMinDistSq.push(0);
                this._tierZ0.push(0);
            }
            this._polyFaceOrder = [];
            this._polyFaceDistSq = [];
            this._polyFaceVisible = [];
            this._bevelFaceOrder = [];
            this._bevelFaceDistSq = [];
            this._bevelFaceVisible = [];
            for (let i = 0; i < 24; i++) {
                this._polyFaceOrder.push(i);
                this._polyFaceDistSq.push(0);
                this._polyFaceVisible.push(false);
                this._bevelFaceOrder.push(i);
                this._bevelFaceDistSq.push(0);
                this._bevelFaceVisible.push(false);
            }
            this._tierBoundsOut = { minX: 0, minY: 0, maxX: 0, maxY: 0, occluded: false };
            // Shared procedural GPU stone textures for jagged_boulder (baked once, zero per-frame allocs)
            this._rockTopTex = null;
            this._rockWallTex = null;
            this._rockTexAttempted = false;
            this._topMatPool = [];
            this._wallMatPool = [];
            this._wallMatCursor = 0;
            if (typeof PIXI !== 'undefined' && PIXI.Matrix) {
                for (let i = 0; i < this._tierMaxCount; i++) {
                    this._topMatPool.push(new PIXI.Matrix());
                }
                for (let i = 0; i < 128; i++) {
                    this._wallMatPool.push(new PIXI.Matrix());
                }
            }
            // Cache per-obstacle hull bbox so the fade-application pass doesn't re-project
            this._frameRecords = [];
            this._frameRecordCount = 0;
        }

        _ensureRockTextures() {
            if (this._rockTexAttempted) return Boolean(this._rockTopTex || this._rockWallTex);
            this._rockTexAttempted = true;
            this._rockTopTex = _bakeRockTopTexture(128);
            this._rockWallTex = _bakeRockWallTexture(128);
            return Boolean(this._rockTopTex || this._rockWallTex);
        }

        setLayers(extrusionLayer, footprintLayer) {
            this.extrusionLayer = extrusionLayer || this.extrusionLayer;
            this.footprintLayer = footprintLayer || this.footprintLayer;
        }

        setRenderer(renderer) {
            this.renderer = renderer || this.renderer;
        }

        isTieredExtrusion(obs) {
            return Boolean(obs && obs.renderStyle === 'tiered_extrusion' && Array.isArray(obs.tiers) && obs.tiers.length > 0 && obs.points && obs.points.length >= 3);
        }

        isSpriteStacked(obs) {
            return Boolean(obs && obs.renderStyle === 'sprite_stack' && ((obs.visualAsset && Array.isArray(obs.visualAsset.textures) && obs.visualAsset.textures.length > 0) || (obs.points && obs.points.length >= 3)));
        }

        _computePtsWorld(pts, angle, ox, oy, outPoly, maxVerts) {
            const limit = maxVerts || outPoly.length;
            const n = Math.min(pts.length, limit);
            const ang = angle || 0;
            const c = Math.cos(ang);
            const s = Math.sin(ang);
            for (let i = 0; i < n; i++) {
                const lx = pts[i].x;
                const ly = pts[i].y;
                outPoly[i].x = ox + (lx * c - ly * s);
                outPoly[i].y = oy + (lx * s + ly * c);
            }
            return n;
        }

        _computePolyWorld(obs, outPoly) {
            return this._computePtsWorld(obs.points, obs.angle, obs.x, obs.y, outPoly, outPoly.length);
        }

        isExtrudedObstacle(obs) {
            return Boolean(obs && typeof obs.extrusionHeight === 'number' && obs.extrusionHeight > 0.5);
        }

        _computeRectCorners(obs, outCorners) {
            const hw = (obs.width || (obs.radius || 50) * 2) * 0.5;
            const hh = (obs.height || (obs.radius || 50) * 2) * 0.5;
            const ang = obs.angle || 0;
            const c = Math.cos(ang);
            const s = Math.sin(ang);
            const ox = obs.x;
            const oy = obs.y;
            // CW order in screen-Y-down space: TL, TR, BR, BL
            outCorners[0].x = ox + (-hw * c - -hh * s);
            outCorners[0].y = oy + (-hw * s + -hh * c);
            outCorners[1].x = ox + (hw * c - -hh * s);
            outCorners[1].y = oy + (hw * s + -hh * c);
            outCorners[2].x = ox + (hw * c - hh * s);
            outCorners[2].y = oy + (hw * s + hh * c);
            outCorners[3].x = ox + (-hw * c - hh * s);
            outCorners[3].y = oy + (-hw * s + hh * c);
        }

        _computeHull8(baseCorners, topCorners) {
            return this._computeHullN(baseCorners, topCorners, 4);
        }

        _computeHullN(basePts, topPts, count) {
            const total = count * 2;
            const inp = this._hullInput;
            for (let i = 0; i < count; i++) {
                inp[i].x = basePts[i].x;
                inp[i].y = basePts[i].y;
                inp[i + count].x = topPts[i].x;
                inp[i + count].y = topPts[i].y;
            }
            _sortPointsXY(inp, total);

            const lower = this._hullLower;
            let lLen = 0;
            for (let i = 0; i < total; i++) {
                while (lLen >= 2 && _cross(lower[lLen - 2], lower[lLen - 1], inp[i]) <= 0) lLen--;
                lower[lLen].x = inp[i].x;
                lower[lLen].y = inp[i].y;
                lLen++;
            }

            const upper = this._hullUpper;
            let uLen = 0;
            for (let i = total - 1; i >= 0; i--) {
                while (uLen >= 2 && _cross(upper[uLen - 2], upper[uLen - 1], inp[i]) <= 0) uLen--;
                upper[uLen].x = inp[i].x;
                upper[uLen].y = inp[i].y;
                uLen++;
            }

            const out = this._hullOut;
            let oLen = 0;
            for (let i = 0; i < lLen - 1; i++) {
                out[oLen].x = lower[i].x;
                out[oLen].y = lower[i].y;
                oLen++;
            }
            for (let i = 0; i < uLen - 1; i++) {
                out[oLen].x = upper[i].x;
                out[oLen].y = upper[i].y;
                oLen++;
            }
            return oLen;
        }

        _buildSpriteStack(obs, entry) {
            const renderer = this.renderer || (PixiUtils && typeof PixiUtils.getRenderer === 'function' ? PixiUtils.getRenderer() : null);
            if (!renderer || typeof renderer.render !== 'function' || !PIXI.RenderTexture || !PIXI.Texture || !PIXI.Sprite || !PIXI.Rectangle) {
                return false;
            }
            // Clean future art swap: if caller supplies pre-authored hand-drawn PNG textures, mount them directly
            if (obs.visualAsset && Array.isArray(obs.visualAsset.textures) && obs.visualAsset.textures.length > 0) {
                const extTex = obs.visualAsset.textures;
                const extSprites = [];
                for (let k = 0; k < extTex.length; k++) {
                    const sp = new PIXI.Sprite(extTex[k]);
                    sp.anchor.set(0.5, 0.5);
                    sp.rotation = obs.angle || 0;
                    entry.bodyContainer.addChild(sp);
                    extSprites.push(sp);
                }
                entry.isStack = true;
                entry.stackAtlas = null;
                entry.stackTextures = null; // externally owned, do not destroy
                entry.stackSprites = extSprites;
                entry.stackSliceCount = extTex.length;
                if (entry.bodyGfx) entry.bodyGfx.visible = false;
                return true;
            }
            const sliceCount = Math.max(8, Math.min(36, Math.round(obs.stackSliceCount || 28)));
            const cols = 7;
            const rows = Math.ceil(sliceCount / cols);
            const radius = obs.radius || 58;
            const sliceSize = Math.ceil(radius * 2.5);
            const half = sliceSize * 0.5;

            const atlasW = cols * sliceSize;
            const atlasH = rows * sliceSize;
            const atlas = PIXI.RenderTexture.create({ width: atlasW, height: atlasH, resolution: 1 });
            const g = new PIXI.Graphics();

            const pts = obs.points;
            const vCount = pts.length;
            const baseCol = hexToNumber(obs.baseColor || '#6b7280', 0x6b7280);
            const darkCol = hexToNumber(obs.darkColor || '#475569', 0x475569);
            const topCol = hexToNumber(obs.topColor || '#9ca3af', 0x9ca3af);
            const rimCol = hexToNumber(obs.rimColor || '#1f2937', 0x1f2937);
            const crackCol = hexToNumber(obs.crackColor || '#334155', 0x334155);
            const seed = (obs.x * 0.137 + obs.y * 0.293);

            // Natural asymmetric boulder peak direction (steep cliff face on one side, gentle slope on opposite)
            const cliffAng = seed * 1.9 + 0.6;
            const cliffDirX = Math.cos(cliffAng);
            const cliffDirY = Math.sin(cliffAng);

            // Precompute irregular per-vertex slope rates so rock facets slant independently (zero cookie-cutter feel)
            const slopeRates = [];
            const cornerJags = [];
            for (let i = 0; i < vCount; i++) {
                const vx = pts[i].x;
                const vy = pts[i].y;
                const vLen = Math.hypot(vx, vy) || 1;
                const alignCliff = (vx / vLen) * cliffDirX + (vy / vLen) * cliffDirY; // -1..+1
                // Cliff side stays thick & sheer; opposite side slopes inward strongly
                const randFacet = Math.sin(seed * 3.7 + i * 4.39) * 0.12;
                slopeRates.push(Math.max(0.22, Math.min(0.76, 0.46 - alignCliff * 0.22 + randFacet)));
                cornerJags.push(Math.cos(seed * 2.5 + i * 3.13) * 0.09);
            }

            // Precompute organic mineral mottling patches & fracture lines (deterministic per boulder)
            const speckleCount = 7;
            const speckles = [];
            for (let sp = 0; sp < speckleCount; sp++) {
                const sa = seed * 2.1 + sp * 2.399;
                const sr = (0.18 + (Math.sin(seed + sp * 3.1) * 0.5 + 0.5) * 0.45) * radius;
                speckles.push({
                    x: Math.cos(sa) * sr,
                    y: Math.sin(sa) * sr,
                    rx: 5 + (sp % 3) * 3.5,
                    ry: 3.5 + ((sp + 1) % 3) * 2.5,
                    rot: sa + 0.7,
                    bright: (sp % 2 === 0)
                });
            }

            // Bake all N horizontal rock strata slices into one single GPU atlas
            for (let k = 0; k < sliceCount; k++) {
                const t = (sliceCount > 1) ? (k / (sliceCount - 1)) : 0;
                const col = k % cols;
                const row = Math.floor(k / cols);
                const cx = col * sliceSize + half;
                const cy = row * sliceSize + half;

                // Bulky, chunky natural rock mass profile -> broad tilted plateau crown (NOT a tiny pointed star)
                const ease = t * t * (3.0 - 2.0 * t); // smooth shouldered bulge
                const baseCurve = 1.0 - ease * 0.36;
                // Off-center rocky crown drift toward the steep cliff side
                const ridgeX = cliffDirX * ease * radius * 0.20;
                const ridgeY = cliffDirY * ease * radius * 0.16;

                // Warm-neutral to cool-slate granite ramp (more natural varied rock tone)
                const isBaseSlice = (k === 0);
                const isTopSlice = (k === sliceCount - 1);
                const shadeFactor = 0.62 + Math.pow(t, 0.78) * 0.54;
                const sliceFill = (t > 0.80)
                    ? _shadeHex(topCol, 0.84 + (t - 0.80) * 0.58)
                    : _shadeHex(baseCol, shadeFactor);
                const sideEdgeCol = _shadeHex(darkCol, 0.44 + t * 0.26);

                if (isBaseSlice) {
                    g.lineStyle(2.5, rimCol, 1.0);
                } else if (isTopSlice) {
                    g.lineStyle(1.9, _shadeHex(darkCol, 0.60), 1.0);
                } else {
                    g.lineStyle(0.8, sideEdgeCol, 0.22);
                }
                g.beginFill(sliceFill, 1.0);

                let firstX = 0, firstY = 0;
                for (let i = 0; i < vCount; i++) {
                    // Each corner follows its own sheer-vs-sloped face angle + gentle chipped ledge break at mid-height
                    const midBreak = Math.sin(t * Math.PI) * cornerJags[i] * 0.55;
                    const localS = Math.max(0.28, baseCurve - ease * (slopeRates[i] - 0.36) * 0.52 + midBreak);
                    const vx = cx + ridgeX + pts[i].x * localS;
                    const vy = cy + ridgeY + pts[i].y * localS;
                    if (i === 0) {
                        firstX = vx;
                        firstY = vy;
                        g.moveTo(vx, vy);
                    } else {
                        g.lineTo(vx, vy);
                    }
                }
                g.lineTo(firstX, firstY);
                g.closePath();
                g.endFill();

                // Broad angled sunlit cleavage facet across upper slices (no centered mini-star)
                if (t > 0.72 && vCount >= 6) {
                    const hlCol = _shadeHex(sliceFill, 1.13);
                    g.lineStyle(0);
                    g.beginFill(hlCol, 1.0);
                    const subStart = Math.floor(vCount * 0.38);
                    const subEnd = Math.floor(vCount * 0.78);
                    const capS = Math.max(0.22, baseCurve * 0.76);
                    g.moveTo(cx + ridgeX + pts[subStart].x * capS * 0.45, cy + ridgeY + pts[subStart].y * capS * 0.45);
                    for (let j = subStart; j <= subEnd; j++) {
                        const idx = j % vCount;
                        const ls = Math.max(0.20, capS * (0.94 - slopeRates[idx] * 0.18));
                        g.lineTo(cx + ridgeX + pts[idx].x * ls, cy + ridgeY + pts[idx].y * ls);
                    }
                    g.closePath();
                    g.endFill();
                }

                // Irregular granite mottling patches on the top capstone face
                if (k >= sliceCount - 2) {
                    for (let sp = 0; sp < speckles.length; sp++) {
                        const m = speckles[sp];
                        const sx = cx + ridgeX + m.x * 0.58;
                        const sy = cy + ridgeY + m.y * 0.58;
                        g.lineStyle(0);
                        g.beginFill(m.bright ? _shadeHex(topCol, 1.12) : _shadeHex(darkCol, 0.78), 0.38);
                        g.drawEllipse(sx, sy, m.rx * 0.75, m.ry * 0.75);
                        g.endFill();
                    }

                    // Asymmetric geological fissure cracks crossing edge-to-edge (NOT spokes from center!)
                    g.lineStyle(1.4, crackCol, 0.90);
                    const cS = 0.50;
                    const pA = pts[1 % vCount];
                    const pB = pts[Math.floor(vCount * 0.42)];
                    const pC = pts[Math.floor(vCount * 0.72)];
                    const mx1 = cx + ridgeX + (pA.x + pB.x) * 0.12;
                    const my1 = cy + ridgeY + (pA.y + pB.y) * 0.12;
                    g.moveTo(cx + ridgeX + pA.x * cS, cy + ridgeY + pA.y * cS);
                    g.lineTo(mx1 + 4, my1 - 3);
                    g.lineTo(cx + ridgeX + pB.x * cS, cy + ridgeY + pB.y * cS);
                    // Secondary hairline fork
                    g.lineStyle(1.1, crackCol, 0.75);
                    g.moveTo(mx1 + 4, my1 - 3);
                    g.lineTo(cx + ridgeX + pC.x * (cS * 0.85), cy + ridgeY + pC.y * (cS * 0.85));
                }
            }

            renderer.render(g, { renderTexture: atlas, clear: true });
            g.destroy();

            const textures = [];
            const sprites = [];
            const baseTex = atlas.baseTexture;
            for (let k = 0; k < sliceCount; k++) {
                const col = k % cols;
                const row = Math.floor(k / cols);
                const frame = new PIXI.Rectangle(col * sliceSize, row * sliceSize, sliceSize, sliceSize);
                const tex = new PIXI.Texture(baseTex, frame);
                const sp = new PIXI.Sprite(tex);
                sp.anchor.set(0.5, 0.5);
                sp.rotation = obs.angle || 0;
                entry.bodyContainer.addChild(sp);
                textures.push(tex);
                sprites.push(sp);
            }

            entry.isStack = true;
            entry.stackAtlas = atlas;
            entry.stackTextures = textures;
            entry.stackSprites = sprites;
            entry.stackSliceCount = sliceCount;
            if (entry.bodyGfx) entry.bodyGfx.visible = false;
            return true;
        }

        _updateSpriteStack(entry, obs, camCenterX, camCenterY, hCam, maxScale, centerDist, maxOffset) {
            const sprites = entry.stackSprites;
            if (!sprites) return;
            const n = sprites.length;
            const maxZ = obs.extrusionHeight;
            const ox = obs.x;
            const oy = obs.y;
            const ang = obs.angle || 0;
            for (let k = 0; k < n; k++) {
                const t = (n > 1) ? (k / (n - 1)) : 0;
                const z = t * maxZ;
                const sc = computeClampedScale(z, hCam, maxScale, centerDist, maxOffset);
                const sp = sprites[k];
                sp.position.set(
                    camCenterX + (ox - camCenterX) * sc,
                    camCenterY + (oy - camCenterY) * sc
                );
                sp.scale.set(sc, sc);
                sp.rotation = ang;
            }
        }

        _getOrCreateEntry(obs) {
            let entry = this.entries.get(obs);
            if (entry) {
                if (this.extrusionLayer && entry.bodyContainer && entry.bodyContainer.parent !== this.extrusionLayer) {
                    this.extrusionLayer.addChild(entry.bodyContainer);
                }
                if (this.footprintLayer && entry.footprintGfx && entry.footprintGfx.parent !== this.footprintLayer) {
                    this.footprintLayer.addChild(entry.footprintGfx);
                }
                return entry;
            }
            if (typeof PIXI === 'undefined' || !PIXI.Container || !PIXI.Graphics) return null;

            const bodyContainer = new PIXI.Container();
            const bodyGfx = new PIXI.Graphics();
            bodyContainer.addChild(bodyGfx);

            const footprintGfx = new PIXI.Graphics();

            let alphaFilter = null;
            let filterArr = null;
            let filterRect = null;
            if (PIXI.filters && typeof PIXI.filters.AlphaFilter === 'function') {
                try {
                    alphaFilter = new PIXI.filters.AlphaFilter(1.0);
                    filterArr = [alphaFilter];
                } catch (e) {
                    alphaFilter = null;
                }
            }
            if (PIXI.Rectangle) {
                filterRect = new PIXI.Rectangle(0, 0, 0, 0);
            }

            if (this.extrusionLayer) this.extrusionLayer.addChild(bodyContainer);
            if (this.footprintLayer) this.footprintLayer.addChild(footprintGfx);

            entry = {
                bodyContainer,
                bodyGfx,
                footprintGfx,
                alphaFilter,
                filterArr,
                filterRect,
                isStack: false,
                stackAtlas: null,
                stackTextures: null,
                stackSprites: null,
                stackSliceCount: 0,
                lastFpKey: ''
            };
            if (this.isSpriteStacked(obs)) {
                this._buildSpriteStack(obs, entry);
            }
            this.entries.set(obs, entry);
            return entry;
        }

        _drawFootprintRim(entry, obs, baseCorners, polyLen = 4) {
            const fpGfx = entry.footprintGfx;
            if (!fpGfx) return;
            const dynamicOn = (typeof dynamicShadowsEnabled === 'undefined' || dynamicShadowsEnabled);
            const gOpacity = (typeof globalShadowOpacity !== 'undefined') ? globalShadowOpacity : 0.22;
            const arenaCenter = (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3000) * 0.5;
            const extH = obs.extrusionHeight || 0;
            const fpKey = `${obs.x.toFixed(1)},${obs.y.toFixed(1)},${(obs.width || 0).toFixed(1)},${(obs.height || 0).toFixed(1)},${(obs.angle || 0).toFixed(3)},${extH.toFixed(1)},${dynamicOn ? 1 : 0},${gOpacity.toFixed(2)},${arenaCenter.toFixed(0)},${polyLen}`;
            if (entry.lastFpKey === fpKey) return;
            entry.lastFpKey = fpKey;

            fpGfx.clear();

            // 1. True 3D-extruded seabed cast shadow volume (stays anchored at z = 0 in world space — zero parallax drift!)
            if (dynamicOn && extH > 0.5 && gOpacity > 0.005) {
                // Match global arena sun vector used by boulders/shipwrecks (+ subtle radial drift from arena center)
                const rawSunX = 14 + (obs.x - arenaCenter) * 0.0035;
                const rawSunY = 22 + (obs.y - arenaCenter) * 0.0035;
                const rawLen = Math.hypot(rawSunX, rawSunY) || 1;
                const sunDirX = rawSunX / rawLen;
                const sunDirY = rawSunY / rawLen;
                const castLen = extH * 0.58; // Grounded proportional cast length
                const castDx = sunDirX * castLen;
                const castDy = sunDirY * castLen;

                const shTop = (polyLen <= 4) ? this._shadowTopCorners : this._polyShadowTop;
                for (let i = 0; i < polyLen; i++) {
                    shTop[i].x = baseCorners[i].x + castDx;
                    shTop[i].y = baseCorners[i].y + castDy;
                }
                const shHullLen = this._computeHullN(baseCorners, shTop, polyLen);
                const shHull = this._hullOut;

                // Soft outer underwater penumbra hull (expanded gently outward along sun direction)
                let hcx = 0, hcy = 0;
                for (let i = 0; i < shHullLen; i++) {
                    hcx += shHull[i].x;
                    hcy += shHull[i].y;
                }
                hcx /= shHullLen;
                hcy /= shHullLen;

                const penPad = 7;
                const penAlpha = Math.min(0.20, gOpacity * 0.45);
                fpGfx.lineStyle(0);
                fpGfx.beginFill(0x020617, penAlpha);
                for (let i = 0; i < shHullLen; i++) {
                    const dx = shHull[i].x - hcx;
                    const dy = shHull[i].y - hcy;
                    const dl = Math.hypot(dx, dy) || 1;
                    const px = shHull[i].x + (dx / dl) * penPad + sunDirX * 3;
                    const py = shHull[i].y + (dy / dl) * penPad + sunDirY * 3;
                    if (i === 0) fpGfx.moveTo(px, py);
                    else fpGfx.lineTo(px, py);
                }
                fpGfx.closePath();
                fpGfx.endFill();

                // Core cast shadow volume (exact convex hull of z=0 base + sun-projected top, single pass = zero seams)
                const coreAlpha = Math.min(0.32, gOpacity * 0.85);
                fpGfx.beginFill(0x020617, coreAlpha);
                fpGfx.moveTo(shHull[0].x, shHull[0].y);
                for (let i = 1; i < shHullLen; i++) {
                    fpGfx.lineTo(shHull[i].x, shHull[i].y);
                }
                fpGfx.closePath();
                fpGfx.endFill();

                // Subtle tighter mid-umbral band near the pillar/boulder base (grounds it firmly to the sand)
                const nearFactor = 0.36;
                for (let i = 0; i < polyLen; i++) {
                    shTop[i].x = baseCorners[i].x + castDx * nearFactor;
                    shTop[i].y = baseCorners[i].y + castDy * nearFactor;
                }
                const nearHullLen = this._computeHullN(baseCorners, shTop, polyLen);
                const nearAlpha = Math.min(0.26, gOpacity * 0.60);
                fpGfx.beginFill(0x020617, nearAlpha);
                fpGfx.moveTo(shHull[0].x, shHull[0].y);
                for (let i = 1; i < nearHullLen; i++) {
                    fpGfx.lineTo(shHull[i].x, shHull[i].y);
                }
                fpGfx.closePath();
                fpGfx.endFill();
            }

            // 2. Tight contact ambient occlusion right at the z = 0 base edge
            fpGfx.lineStyle(0);
            fpGfx.beginFill(0x020617, 0.24);
            fpGfx.moveTo(baseCorners[0].x + 2, baseCorners[0].y + 3);
            for (let i = 1; i < polyLen; i++) {
                fpGfx.lineTo(baseCorners[i].x + 2, baseCorners[i].y + 3);
            }
            fpGfx.closePath();
            fpGfx.endFill();

            // 3. Permanent hitbox base fill + crisp rim outline (always visible even when roof leans/fades)
            const rimCol = hexToNumber(obs.rimColor || '#0f172a', 0x0f172a);
            const baseTint = hexToNumber(obs.baseColor || '#334155', 0x334155);
            fpGfx.beginFill(_shadeHex(baseTint, 0.45), 0.34);
            fpGfx.lineStyle(2.5, rimCol, 0.72);
            fpGfx.moveTo(baseCorners[0].x, baseCorners[0].y);
            for (let i = 1; i < polyLen; i++) {
                fpGfx.lineTo(baseCorners[i].x, baseCorners[i].y);
            }
            fpGfx.closePath();
            fpGfx.endFill();

            // Inner foundation rim for unmistakable hitbox readability
            fpGfx.lineStyle(1.2, 0xe2e8f0, 0.42);
            const ox = obs.x, oy = obs.y;
            const shrink = 0.90;
            fpGfx.moveTo(ox + (baseCorners[0].x - ox) * shrink, oy + (baseCorners[0].y - oy) * shrink);
            for (let i = 1; i < polyLen; i++) {
                fpGfx.lineTo(ox + (baseCorners[i].x - ox) * shrink, oy + (baseCorners[i].y - oy) * shrink);
            }
            fpGfx.closePath();
        }

        _checkPlayerOcclusion(obs, player, camCenterX, camCenterY, hullLen, basePoly, basePolyLen) {
            if (!player || player.isDead) return false;
            const hull = this._hullOut;

            // 1. Segment from live camera center C to player center P intersecting z = 0 footprint
            if (basePoly && basePolyLen >= 3) {
                if (segmentIntersectsConvexPoly(camCenterX, camCenterY, player.x, player.y, basePoly, basePolyLen)) {
                    return true;
                }
            } else if (segmentIntersectsOBB(camCenterX, camCenterY, player.x, player.y, obs.x, obs.y, obs.width, obs.height, obs.angle)) {
                return true;
            }

            // 2. Player whale rendered body (spine circles / head fallback) overlapping projected hull
            return this._playerOverlapsHull(player, hull, hullLen);
        }

        _playerOverlapsHull(player, hull, hullLen) {
            if (!player || player.isDead || hullLen < 3) return false;
            const nodes = player.nodes;
            if (nodes && nodes.length > 0) {
                for (let i = 0; i < nodes.length; i++) {
                    const nd = nodes[i];
                    const nr = nd.radius || (player.baseWidth ? player.baseWidth * 0.5 : 18);
                    if (circleIntersectsConvexPoly(nd.x, nd.y, nr, hull, hullLen)) {
                        return true;
                    }
                }
                return false;
            }
            const fallbackR = (player.baseWidth || 28) * 0.65;
            return circleIntersectsConvexPoly(player.x, player.y, fallbackR, hull, hullLen);
        }

        /**
         * Generic radial-extrusion flat-topped vertical polygon slab helper.
         * Used for discrete stepped-tier rock slabs (and reusable for future polygonal props).
         * Renders strictly at 1.0 internal alpha so Option A AlphaFilter compositing has zero seams.
         */
        _drawExtrudedPolySlab(g, botPts, topPts, polyLen, camCenterX, camCenterY, wallHex, topHex, wallEdgeHex, topRimHex, rimWidth, rockOpts, bevelPts) {
            if (polyLen < 3) return;
            const wallTopPts = bevelPts || topPts;
            const vis = this._polyFaceVisible;
            const distSq = this._polyFaceDistSq;
            const order = this._polyFaceOrder;
            const useRockTex = Boolean(rockOpts && rockOpts.useRockTex);
            const crackHex = (rockOpts && rockOpts.crackHex !== undefined) ? rockOpts.crackHex : 0x3b2826;
            const darkHex = (rockOpts && rockOpts.darkHex !== undefined) ? rockOpts.darkHex : 0x3f4652;
            const tierSeed = (rockOpts && rockOpts.tierSeed !== undefined) ? rockOpts.tierSeed : 0;
            const topTex = useRockTex ? this._rockTopTex : null;
            const wallTex = useRockTex ? this._rockWallTex : null;
            const canTexFill = (typeof g.beginTextureFill === 'function');

            // Backface cull side faces oriented toward camera center C (CW Y-down outward normal = (ey, -ex))
            for (let i = 0; i < polyLen; i++) {
                const j = (i + 1) % polyLen;
                const ax = botPts[i].x, ay = botPts[i].y;
                const bx = botPts[j].x, by = botPts[j].y;
                const ex = bx - ax;
                const ey = by - ay;
                const mx = (ax + bx) * 0.5;
                const my = (ay + by) * 0.5;
                const dot = (camCenterX - mx) * ey + (camCenterY - my) * (-ex);
                vis[i] = (dot > 0.0);
                const dcx = mx - camCenterX;
                const dcy = my - camCenterY;
                distSq[i] = dcx * dcx + dcy * dcy;
                order[i] = i;
            }

            // Painter's sort visible side walls farthest-to-nearest (zero allocation)
            for (let a = 1; a < polyLen; a++) {
                const key = order[a];
                const keyD = distSq[key];
                let b = a - 1;
                while (b >= 0 && distSq[order[b]] < keyD) {
                    order[b + 1] = order[b];
                    b--;
                }
                order[b + 1] = key;
            }

            // Directional sun shading on side walls (top-left light matching test_pillar & seabed lighting).
            // Stroke each quad with its own faceColor (zero dark interior vertical stripes on curved corners).
            for (let k = 0; k < polyLen; k++) {
                const i = order[k];
                if (!vis[i]) continue;
                const j = (i + 1) % polyLen;
                const ax = botPts[i].x, ay = botPts[i].y;
                const bx = botPts[j].x, by = botPts[j].y;
                const tax = wallTopPts[i].x, tay = wallTopPts[i].y;
                const tbx = wallTopPts[j].x, tby = wallTopPts[j].y;
                const ex = bx - ax, ey = by - ay;
                const len = Math.hypot(ex, ey) || 1;
                const nx = ey / len;
                const ny = -ex / len;
                const lightDot = nx * -0.6 + ny * -0.8;
                const shade = 0.66 + (lightDot * 0.5 + 0.5) * 0.38;
                const faceColor = _shadeHex(wallHex, shade);

                // Vertical extrusion vector for aligning horizontal strata texture onto the wall face
                const vx = tax - ax;
                const vy = tay - ay;
                const vLen = Math.hypot(vx, vy);

                // Invisible same-color micro-stroke prevents sub-pixel WebGL cracks between curved facets
                g.lineStyle(0.75, faceColor, 1.0);
                if (wallTex && canTexFill && vLen > 1.5 && this._wallMatCursor < this._wallMatPool.length) {
                    const mat = this._wallMatPool[this._wallMatCursor++];
                    const ux = ex / len, uy = ey / len;
                    const vnx = vx / vLen, vny = vy / vLen;
                    const uScale = 0.88;
                    const vScale = 0.72;
                    const phaseU = (i * 37 + Math.round(tierSeed * 23)) & 127;
                    const phaseV = (i * 53 + Math.round(tierSeed * 31)) & 127;
                    const a = ux * uScale, b = uy * uScale;
                    const c = vnx * vScale, d = vny * vScale;
                    mat.set(a, b, c, d, ax + a * phaseU + c * phaseV, ay + b * phaseU + d * phaseV);
                    g.beginTextureFill({ texture: wallTex, color: faceColor, alpha: 1.0, matrix: mat });
                } else {
                    g.beginFill(faceColor, 1.0);
                }
                g.moveTo(ax, ay);
                g.lineTo(bx, by);
                g.lineTo(tbx, tby);
                g.lineTo(tax, tay);
                g.closePath();
                g.endFill();

                // Subtle drawn rock chisel marks / vertical seam only on broader wall faces (keeps curved corners clean)
                if (useRockTex && vLen > 4.5 && len > 15.0) {
                    const hHash = Math.abs(Math.sin((tierSeed + i * 1.73) * 43.17) * 913.1) % 1;
                    const uPos = 0.28 + hHash * 0.44;
                    const vBot = 0.14 + (hHash * 0.18);
                    const vTop = 0.56 + ((1.0 - hHash) * 0.28);
                    const bPx = ax + ex * uPos, bPy = ay + ey * uPos;
                    const tPx = tax + (tbx - tax) * uPos, tPy = tay + (tby - tay) * uPos;
                    const k1x = bPx + (tPx - bPx) * vBot, k1y = bPy + (tPy - bPy) * vBot;
                    const k2x = bPx + (tPx - bPx) * vTop, k2y = bPy + (tPy - bPy) * vTop;
                    const kink = (hHash > 0.5 ? 1 : -1) * Math.min(2.2, len * 0.06);
                    const kmx = (k1x + k2x) * 0.5 + (ex / len) * kink;
                    const kmy = (k1y + k2y) * 0.5 + (ey / len) * kink;
                    g.lineStyle(1.0, _mixHex(faceColor, crackHex, 0.48), 1.0);
                    g.moveTo(k1x, k1y);
                    g.lineTo(kmx, kmy);
                    g.lineTo(k2x, k2y);

                    // Soft horizontal shelf strata tick on larger faces
                    if (len > 22.0) {
                        const sFrac = 0.36 + (1.0 - hHash) * 0.28;
                        const slx = ax + (tax - ax) * sFrac;
                        const sly = ay + (tay - ay) * sFrac;
                        const srx = bx + (tbx - bx) * sFrac;
                        const sry = by + (tby - by) * sFrac;
                        const su0 = 0.12 + hHash * 0.16;
                        const su1 = su0 + 0.30 + (1.0 - hHash) * 0.22;
                        g.lineStyle(1.0, _mixHex(faceColor, darkHex, 0.42), 1.0);
                        g.moveTo(slx + (srx - slx) * su0, sly + (sry - sly) * su0);
                        g.lineTo(slx + (srx - slx) * su1, sly + (sry - sly) * su1);
                    }
                }
            }

            // Crisp outer silhouette ink on vertical walls only (no interior stripes between curved corner segments)
            g.lineStyle(Math.max(1.25, rimWidth * 0.85), wallEdgeHex, 1.0);
            for (let i = 0; i < polyLen; i++) {
                const j = (i + 1) % polyLen;
                const prev = (i - 1 + polyLen) % polyLen;
                if (vis[i]) {
                    g.moveTo(botPts[i].x, botPts[i].y);
                    g.lineTo(botPts[j].x, botPts[j].y);
                }
                if (vis[i] !== vis[prev]) {
                    g.moveTo(botPts[i].x, botPts[i].y);
                    g.lineTo(wallTopPts[i].x, wallTopPts[i].y);
                }
            }

            // Single angled bevel shoulder band between wallTopPts (bevelZ) and topPts (z1)
            if (bevelPts) {
                const bVis = this._bevelFaceVisible;
                const bDist = this._bevelFaceDistSq;
                const bOrder = this._bevelFaceOrder;
                for (let i = 0; i < polyLen; i++) {
                    const j = (i + 1) % polyLen;
                    const ax = bevelPts[i].x, ay = bevelPts[i].y;
                    const bx = bevelPts[j].x, by = bevelPts[j].y;
                    const tax = topPts[i].x, tay = topPts[i].y;
                    const tbx = topPts[j].x, tby = topPts[j].y;
                    const ex = bx - ax, ey = by - ay;
                    // 2D signed area: positive when topPts sits strictly on the interior side of bevelPts edge
                    const cross1 = ex * (tay - ay) - ey * (tax - ax);
                    const cross2 = ex * (tby - by) - ey * (tbx - bx);
                    bVis[i] = ((cross1 + cross2) > 0.35);
                    const mx = (ax + bx) * 0.5;
                    const my = (ay + by) * 0.5;
                    const dcx = mx - camCenterX;
                    const dcy = my - camCenterY;
                    bDist[i] = dcx * dcx + dcy * dcy;
                    bOrder[i] = i;
                }

                for (let a = 1; a < polyLen; a++) {
                    const key = bOrder[a];
                    const keyD = bDist[key];
                    let b = a - 1;
                    while (b >= 0 && bDist[bOrder[b]] < keyD) {
                        bOrder[b + 1] = bOrder[b];
                        b--;
                    }
                    bOrder[b + 1] = key;
                }

                for (let k = 0; k < polyLen; k++) {
                    const i = bOrder[k];
                    if (!bVis[i]) continue;
                    const j = (i + 1) % polyLen;
                    const ax = bevelPts[i].x, ay = bevelPts[i].y;
                    const bx = bevelPts[j].x, by = bevelPts[j].y;
                    const tax = topPts[i].x, tay = topPts[i].y;
                    const tbx = topPts[j].x, tby = topPts[j].y;
                    const ex = bx - ax, ey = by - ay;
                    const len = Math.hypot(ex, ey) || 1;
                    const nx = ey / len;
                    const ny = -ex / len;
                    const lightDot = nx * -0.6 + ny * -0.8;
                    // Smooth angled shoulder shading between wall and top cap, catching top-left sun
                    const bevelBase = _mixHex(wallHex, topHex, 0.52 + (lightDot * 0.5 + 0.5) * 0.24);
                    const bevelShade = 0.88 + (lightDot * 0.5 + 0.5) * 0.20;
                    const bevelColor = _shadeHex(bevelBase, bevelShade);

                    g.lineStyle(0.7, bevelColor, 1.0);
                    g.beginFill(bevelColor, 1.0);
                    g.moveTo(ax, ay);
                    g.lineTo(bx, by);
                    g.lineTo(tbx, tby);
                    g.lineTo(tax, tay);
                    g.closePath();
                    g.endFill();
                }

                // Clean outer rim along exposed bevel shoulders (no vertical interior seam lines)
                g.lineStyle(Math.max(1.2, rimWidth * 0.82), wallEdgeHex, 1.0);
                for (let i = 0; i < polyLen; i++) {
                    const j = (i + 1) % polyLen;
                    const prev = (i - 1 + polyLen) % polyLen;
                    if (bVis[i] && !vis[i]) {
                        g.moveTo(bevelPts[i].x, bevelPts[i].y);
                        g.lineTo(bevelPts[j].x, bevelPts[j].y);
                    }
                    if (!vis[i] && !vis[prev] && (bVis[i] !== bVis[prev])) {
                        g.moveTo(bevelPts[i].x, bevelPts[i].y);
                        g.lineTo(topPts[i].x, topPts[i].y);
                    }
                }
                // Soft subtle shoulder crease where vertical wall rolls into the angled bevel
                const creaseHex = _mixHex(_mixHex(wallHex, topHex, 0.45), wallEdgeHex, 0.34);
                g.lineStyle(0.95, creaseHex, 1.0);
                for (let i = 0; i < polyLen; i++) {
                    if (bVis[i] && vis[i]) {
                        const j = (i + 1) % polyLen;
                        g.moveTo(bevelPts[i].x, bevelPts[i].y);
                        g.lineTo(bevelPts[j].x, bevelPts[j].y);
                    }
                }
            }

            // Compute projected top centroid for anchoring top-cap stone texture 1:1 with the tier
            let tcx = 0, tcy = 0;
            for (let i = 0; i < polyLen; i++) {
                tcx += topPts[i].x;
                tcy += topPts[i].y;
            }
            tcx /= polyLen;
            tcy /= polyLen;

            // Exposed flat top cap with procedural stone grain texture.
            // When beveled, skip heavy uniform ring here so only true outer silhouette edges get bold ink.
            if (bevelPts) {
                g.lineStyle(0);
            } else {
                g.lineStyle(rimWidth, topRimHex, 1.0);
            }
            if (topTex && canTexFill && rockOpts && rockOpts.topMatrix) {
                const mat = rockOpts.topMatrix;
                const sc = rockOpts.topScale || 1.0;
                const ang = rockOpts.angle || 0;
                const ca = Math.cos(ang), sa = Math.sin(ang);
                const offX = (Math.round(tierSeed * 37) & 127) - 64;
                const offY = (Math.round(tierSeed * 59) & 127) - 64;
                mat.set(ca * sc, sa * sc, -sa * sc, ca * sc, tcx + ca * offX * sc - sa * offY * sc, tcy + sa * offX * sc + ca * offY * sc);
                g.beginTextureFill({ texture: topTex, color: topHex, alpha: 1.0, matrix: mat });
            } else {
                g.beginFill(topHex, 1.0);
            }
            g.moveTo(topPts[0].x, topPts[0].y);
            for (let i = 1; i < polyLen; i++) {
                g.lineTo(topPts[i].x, topPts[i].y);
            }
            g.closePath();
            g.endFill();

            // Per-edge top-cap outline when beveled: bold outer silhouette ink where bevel is hidden,
            // soft tonal transition line where the angled bevel rolls smoothly onto the top cap.
            if (bevelPts) {
                const bVis = this._bevelFaceVisible;
                const softBevelTopHex = _mixHex(topHex, topRimHex, 0.24);
                const hiBevelTopHex = _mixHex(topHex, 0xd8e0eb, 0.30);
                for (let i = 0; i < polyLen; i++) {
                    const j = (i + 1) % polyLen;
                    const ax = topPts[i].x, ay = topPts[i].y;
                    const bx = topPts[j].x, by = topPts[j].y;
                    if (!bVis[i]) {
                        g.lineStyle(Math.max(1.35, rimWidth * 0.88), topRimHex, 1.0);
                    } else {
                        const ex = bx - ax, ey = by - ay;
                        const len = Math.hypot(ex, ey) || 1;
                        const lightDot = (ey / len) * -0.6 + (-ex / len) * -0.8;
                        g.lineStyle(0.95, lightDot > 0.25 ? hiBevelTopHex : softBevelTopHex, 1.0);
                    }
                    g.moveTo(ax, ay);
                    g.lineTo(bx, by);
                }
            }

            // Drawn boulder-inspired inner details strictly at alpha = 1.0 (blended via _mixHex for seamless fade)
            if (useRockTex) {
                const hiRimHex = _mixHex(topHex, 0xd8e0eb, 0.30);
                const shRimHex = _mixHex(topHex, darkHex, 0.24);

                // Subtle chiseled top-left highlight bevel & opposite inner shade only on un-beveled flat caps
                if (!bevelPts) {
                    for (let i = 0; i < polyLen; i++) {
                        const j = (i + 1) % polyLen;
                        const ax = topPts[i].x, ay = topPts[i].y;
                        const bx = topPts[j].x, by = topPts[j].y;
                        const ex = bx - ax, ey = by - ay;
                        const len = Math.hypot(ex, ey) || 1;
                        const nx = ey / len;
                        const ny = -ex / len;
                        const lightDot = nx * -0.6 + ny * -0.8;
                        if (lightDot > 0.20) {
                            const inset = 1.6;
                            g.lineStyle(1.15, hiRimHex, 1.0);
                            g.moveTo(ax - nx * inset + (ex / len) * 0.9, ay - ny * inset + (ey / len) * 0.9);
                            g.lineTo(bx - nx * inset - (ex / len) * 0.9, by - ny * inset - (ey / len) * 0.9);
                        } else if (lightDot < -0.32) {
                            const inset = 1.6;
                            g.lineStyle(1.1, shRimHex, 1.0);
                            g.moveTo(ax - nx * inset + (ex / len) * 0.9, ay - ny * inset + (ey / len) * 0.9);
                            g.lineTo(bx - nx * inset - (ex / len) * 0.9, by - ny * inset - (ey / len) * 0.9);
                        }
                    }
                }

                // Deterministic inner chisel ridges & short warm-umber hairline cracks (projected with exact tier s1)
                const details = rockOpts.rockDetails;
                if (details) {
                    const ang = rockOpts.angle || 0;
                    const ca = Math.cos(ang), sa = Math.sin(ang);
                    const ox = rockOpts.ox || 0;
                    const oy = rockOpts.oy || 0;
                    const s1 = rockOpts.s1 || 1.0;

                    if (details.facets && details.facets.length > 0) {
                        g.lineStyle(1.25, _mixHex(topHex, darkHex, 0.42), 1.0);
                        for (let f = 0; f < details.facets.length; f++) {
                            const line = details.facets[f];
                            if (!line || line.length < 2) continue;
                            for (let p = 0; p < line.length; p++) {
                                const lx = line[p].x, ly = line[p].y;
                                const wx = ox + lx * ca - ly * sa;
                                const wy = oy + lx * sa + ly * ca;
                                const px = camCenterX + (wx - camCenterX) * s1;
                                const py = camCenterY + (wy - camCenterY) * s1;
                                if (p === 0) g.moveTo(px, py);
                                else g.lineTo(px, py);
                            }
                        }
                    }

                    if (details.cracks && details.cracks.length > 0) {
                        g.lineStyle(1.1, _mixHex(topHex, crackHex, 0.65), 1.0);
                        for (let c = 0; c < details.cracks.length; c++) {
                            const line = details.cracks[c];
                            if (!line || line.length < 2) continue;
                            for (let p = 0; p < line.length; p++) {
                                const lx = line[p].x, ly = line[p].y;
                                const wx = ox + lx * ca - ly * sa;
                                const wy = oy + lx * sa + ly * ca;
                                const px = camCenterX + (wx - camCenterX) * s1;
                                const py = camCenterY + (wy - camCenterY) * s1;
                                if (p === 0) g.moveTo(px, py);
                                else g.lineTo(px, py);
                            }
                        }
                    }
                }
            }
        }

        _drawTieredBody(entry, obs, baseWorld, baseLen, camCenterX, camCenterY, hCam, maxScale, centerDist, maxOffset, activePlayer, outBounds) {
            const g = entry.bodyGfx;
            if (!g) return;
            g.visible = true;
            g.clear();

            const tiers = obs.tiers;
            const tierCount = Math.min(tiers.length, this._tierMaxCount);
            const ang = obs.angle || 0;
            const ox = obs.x;
            const oy = obs.y;

            const baseTopHex = hexToNumber(obs.topColor || '#939ba7', 0x939ba7);
            const baseWallHex = hexToNumber(obs.sideColor || obs.darkColor || '#555d69', 0x555d69);
            const baseDarkHex = hexToNumber(obs.darkColor || '#3f4652', 0x3f4652);
            const topRimHex = hexToNumber(obs.rimColor || '#27272a', 0x27272a);
            const crackHex = hexToNumber(obs.crackColor || '#3b2826', 0x3b2826);
            const wallEdgeHex = _shadeHex(topRimHex, 0.96);

            // Lazily bake shared procedural GPU rock textures once & reset per-boulder wall matrix cursor
            this._ensureRockTextures();
            this._wallMatCursor = 0;

            let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
            let occluded = (activePlayer && !activePlayer.isDead)
                ? segmentIntersectsConvexPoly(camCenterX, camCenterY, activePlayer.x, activePlayer.y, baseWorld, baseLen)
                : false;

            // 1. Project every tier's z0/z1 polygons and compute closest z = 0 point distance to camera center C
            const order = this._tierOrder;
            const minDistSqArr = this._tierMinDistSq;
            const z0Arr = this._tierZ0;
            const lenArr = this._tierLens;
            const s1Arr = this._tierS1 || (this._tierS1 = new Float32Array(this._tierMaxCount));

            for (let t = 0; t < tierCount; t++) {
                const tier = tiers[t];
                const bw = this._tierBaseWorld[t];
                const tw = this._tierTopWorld[t];
                const bp = this._tierBottomProj[t];
                const mp = this._tierBevelProj[t];
                const tp = this._tierTopProj[t];
                const vLen = this._computePtsWorld(tier.points, ang, ox, oy, bw, this._tierMaxVerts);
                const hasBevel = Boolean(tier.topPoints && tier.topPoints.length === vLen && tier.bevelZ !== undefined);
                if (hasBevel) {
                    this._computePtsWorld(tier.topPoints, ang, ox, oy, tw, this._tierMaxVerts);
                }

                const z0 = tier.z0 || 0;
                const z1 = (tier.z1 !== undefined) ? tier.z1 : obs.extrusionHeight;
                const zB = hasBevel ? tier.bevelZ : z1;
                const maxOff0 = (typeof obs.extrusionMaxOffset === 'number' && obs.extrusionMaxOffset > 0)
                    ? obs.extrusionMaxOffset * (z0 / Math.max(1, obs.extrusionHeight))
                    : (z0 * 1.9);
                const maxOffB = (typeof obs.extrusionMaxOffset === 'number' && obs.extrusionMaxOffset > 0)
                    ? obs.extrusionMaxOffset * (zB / Math.max(1, obs.extrusionHeight))
                    : (zB * 1.9);
                const maxOff1 = (typeof obs.extrusionMaxOffset === 'number' && obs.extrusionMaxOffset > 0)
                    ? obs.extrusionMaxOffset * (z1 / Math.max(1, obs.extrusionHeight))
                    : (z1 * 1.9);
                const s0 = (z0 > 0.01) ? computeClampedScale(z0, hCam, maxScale, centerDist, maxOff0) : 1.0;
                const sB = (zB > 0.01) ? computeClampedScale(zB, hCam, maxScale, centerDist, maxOffB) : 1.0;
                const s1 = (z1 > 0.01) ? computeClampedScale(z1, hCam, maxScale, centerDist, maxOff1) : 1.0;
                s1Arr[t] = s1;

                for (let v = 0; v < vLen; v++) {
                    const wx = bw[v].x;
                    const wy = bw[v].y;
                    const bx = camCenterX + (wx - camCenterX) * s0;
                    const by = camCenterY + (wy - camCenterY) * s0;
                    const mx = camCenterX + (wx - camCenterX) * sB;
                    const my = camCenterY + (wy - camCenterY) * sB;
                    const twx = hasBevel ? tw[v].x : wx;
                    const twy = hasBevel ? tw[v].y : wy;
                    const tx = camCenterX + (twx - camCenterX) * s1;
                    const ty = camCenterY + (twy - camCenterY) * s1;
                    bp[v].x = bx;
                    bp[v].y = by;
                    mp[v].x = mx;
                    mp[v].y = my;
                    tp[v].x = tx;
                    tp[v].y = ty;
                    if (bx < minX) minX = bx;
                    if (by < minY) minY = by;
                    if (bx > maxX) maxX = bx;
                    if (by > maxY) maxY = by;
                    if (mx < minX) minX = mx;
                    if (my < minY) minY = my;
                    if (mx > maxX) maxX = mx;
                    if (my > maxY) maxY = my;
                    if (tx < minX) minX = tx;
                    if (ty < minY) minY = ty;
                    if (tx > maxX) maxX = tx;
                    if (ty > maxY) maxY = ty;
                }

                order[t] = t;
                lenArr[t] = vLen;
                z0Arr[t] = z0;
                minDistSqArr[t] = _minDistSqToPoly(camCenterX, camCenterY, bw, vLen);
            }

            // 2. Sort tiers bottom-to-top (z0 ascending); sibling lobes at same z-band use exact separating-plane order
            for (let a = 1; a < tierCount; a++) {
                const key = order[a];
                const keyZ = z0Arr[key];
                const keyD = minDistSqArr[key];
                const keyBW = this._tierBaseWorld[key];
                const keyLen = lenArr[key];
                let b = a - 1;
                while (b >= 0) {
                    const cmpIdx = order[b];
                    const cmpZ = z0Arr[cmpIdx];
                    let swap = false;
                    if (cmpZ > keyZ + 0.001) {
                        swap = true;
                    } else if (Math.abs(cmpZ - keyZ) <= 0.001) {
                        const sepCmp = _compareSiblingSeparatingPlane(
                            camCenterX, camCenterY,
                            this._tierBaseWorld[cmpIdx], lenArr[cmpIdx],
                            keyBW, keyLen
                        );
                        swap = (sepCmp !== 0) ? (sepCmp > 0) : (minDistSqArr[cmpIdx] < keyD);
                    }
                    if (!swap) break;
                    order[b + 1] = cmpIdx;
                    b--;
                }
                order[b + 1] = key;
            }

            // Reuse pre-allocated rockOpts object (zero per-frame allocations)
            const rockOpts = this._tierRockOpts || (this._tierRockOpts = {
                useRockTex: true,
                crackHex: 0x3b2826,
                darkHex: 0x3f4652,
                tierSeed: 0,
                topMatrix: null,
                topScale: 1.0,
                angle: 0,
                ox: 0,
                oy: 0,
                s1: 1.0,
                rockDetails: null
            });
            rockOpts.crackHex = crackHex;
            rockOpts.darkHex = baseDarkHex;
            rockOpts.angle = ang;
            rockOpts.ox = ox;
            rockOpts.oy = oy;

            // 3. Draw each discrete tier slab with boulder-inspired procedural GPU stone texture
            for (let k = 0; k < tierCount; k++) {
                const t = order[k];
                const tier = tiers[t];
                const vLen = lenArr[t];
                const bp = this._tierBottomProj[t];
                const mp = this._tierBevelProj[t];
                const tp = this._tierTopProj[t];
                const hasBevel = Boolean(tier.topPoints && tier.topPoints.length === vLen && tier.bevelZ !== undefined);
                const topHex = _shadeHex(baseTopHex, tier.topShade !== undefined ? tier.topShade : 1.0);
                const wallHex = _shadeHex(baseWallHex, tier.wallShade !== undefined ? tier.wallShade : 1.0);
                const rd = tier.rockDetails || null;

                rockOpts.tierSeed = (rd && rd.seed !== undefined) ? rd.seed : (t * 3.17 + ox * 0.01);
                rockOpts.topMatrix = (t < this._topMatPool.length) ? this._topMatPool[t] : null;
                rockOpts.topScale = s1Arr[t] * 0.90;
                rockOpts.s1 = s1Arr[t];
                rockOpts.rockDetails = rd;

                this._drawExtrudedPolySlab(
                    g, bp, tp, vLen,
                    camCenterX, camCenterY,
                    wallHex, topHex, wallEdgeHex, topRimHex, 1.75,
                    rockOpts,
                    hasBevel ? mp : null
                );

                // Tight per-tier screen-space overlap check for Option A player-only fade
                if (!occluded && activePlayer && !activePlayer.isDead) {
                    const hullLen = this._computeHullN(bp, hasBevel ? mp : tp, vLen);
                    if (this._playerOverlapsHull(activePlayer, this._hullOut, hullLen)) {
                        occluded = true;
                    }
                }
            }

            outBounds.minX = minX;
            outBounds.minY = minY;
            outBounds.maxX = maxX;
            outBounds.maxY = maxY;
            outBounds.occluded = occluded;
        }

        _drawExtrudedBody(entry, obs, baseCorners, topCorners, camCenterX, camCenterY) {
            const g = entry.bodyGfx;
            if (!g) return;
            g.clear();

            const topHex = hexToNumber(obs.topColor || obs.baseColor || '#94a3b8', 0x94a3b8);
            const sideHex = hexToNumber(obs.sideColor || obs.darkColor || '#475569', 0x475569);
            const edgeHex = hexToNumber(obs.edgeColor || '#0f172a', 0x0f172a);
            const topLightHex = _shadeHex(topHex, 1.12);

            // Backface cull side faces oriented toward camera center C
            const vis = this._faceVisible;
            const distSq = this._faceDistSq;
            const order = this._faceOrder;
            for (let i = 0; i < 4; i++) {
                const j = (i + 1) & 3;
                const ax = baseCorners[i].x, ay = baseCorners[i].y;
                const bx = baseCorners[j].x, by = baseCorners[j].y;
                const ex = bx - ax;
                const ey = by - ay;
                const mx = (ax + bx) * 0.5;
                const my = (ay + by) * 0.5;
                // CW screen-Y-down outward normal = (ey, -ex)
                const dot = (camCenterX - mx) * ey + (camCenterY - my) * (-ex);
                vis[i] = (dot > 0.0);
                const dcx = mx - camCenterX;
                const dcy = my - camCenterY;
                distSq[i] = dcx * dcx + dcy * dcy;
                order[i] = i;
            }

            // Painter's sort on 4 indices (farther face first, zero allocation)
            for (let a = 1; a < 4; a++) {
                const key = order[a];
                const keyD = distSq[key];
                let b = a - 1;
                while (b >= 0 && distSq[order[b]] < keyD) {
                    order[b + 1] = order[b];
                    b--;
                }
                order[b + 1] = key;
            }

            // Directional sun shading on side faces (subtle top-left light so faces read as crisp 3D volume)
            for (let k = 0; k < 4; k++) {
                const i = order[k];
                if (!vis[i]) continue;
                const j = (i + 1) & 3;
                const ax = baseCorners[i].x, ay = baseCorners[i].y;
                const bx = baseCorners[j].x, by = baseCorners[j].y;
                const ex = bx - ax, ey = by - ay;
                const len = Math.hypot(ex, ey) || 1;
                const nx = ey / len;
                const ny = -ex / len;
                // Light from (-0.6, -0.8)
                const lightDot = nx * -0.6 + ny * -0.8;
                const shade = 0.72 + (lightDot * 0.5 + 0.5) * 0.36;
                const faceColor = _shadeHex(sideHex, shade);

                // All polygons drawn at STRICTLY 1.0 alpha via moveTo/lineTo (zero shared-array aliasing, zero seams)
                g.lineStyle(1.6, edgeHex, 1.0);
                g.beginFill(faceColor, 1.0);
                g.moveTo(ax, ay);
                g.lineTo(bx, by);
                g.lineTo(topCorners[j].x, topCorners[j].y);
                g.lineTo(topCorners[i].x, topCorners[i].y);
                g.closePath();
                g.endFill();

                // Subtle architectural cornice line just below the roofline for crisp height reading
                const tLine = 0.80;
                const lx1 = ax + (topCorners[i].x - ax) * tLine;
                const ly1 = ay + (topCorners[i].y - ay) * tLine;
                const lx2 = bx + (topCorners[j].x - bx) * tLine;
                const ly2 = by + (topCorners[j].y - by) * tLine;
                g.lineStyle(1.4, _shadeHex(faceColor, 1.24), 1.0);
                g.moveTo(lx1, ly1);
                g.lineTo(lx2, ly2);
            }

            // Projected top cap (always drawn last on top of side faces at 1.0 alpha)
            let tcx = 0, tcy = 0;
            for (let i = 0; i < 4; i++) {
                tcx += topCorners[i].x;
                tcy += topCorners[i].y;
            }
            tcx *= 0.25;
            tcy *= 0.25;

            g.lineStyle(2.2, edgeHex, 1.0);
            g.beginFill(topHex, 1.0);
            g.moveTo(topCorners[0].x, topCorners[0].y);
            g.lineTo(topCorners[1].x, topCorners[1].y);
            g.lineTo(topCorners[2].x, topCorners[2].y);
            g.lineTo(topCorners[3].x, topCorners[3].y);
            g.closePath();
            g.endFill();

            // Inner beveled roof panel (solid 1.0 opacity, zero seams)
            const inset = 0.78;
            g.lineStyle(1.6, topLightHex, 1.0);
            g.beginFill(_shadeHex(topHex, 0.90), 1.0);
            g.moveTo(tcx + (topCorners[0].x - tcx) * inset, tcy + (topCorners[0].y - tcy) * inset);
            for (let i = 1; i < 4; i++) {
                g.lineTo(tcx + (topCorners[i].x - tcx) * inset, tcy + (topCorners[i].y - tcy) * inset);
            }
            g.closePath();
            g.endFill();

            // Crisp diagonal roof cross-bracing detail so lean/rotation reads effortlessly
            g.lineStyle(1.2, _shadeHex(topHex, 0.76), 1.0);
            g.moveTo(tcx + (topCorners[0].x - tcx) * inset, tcy + (topCorners[0].y - tcy) * inset);
            g.lineTo(tcx + (topCorners[2].x - tcx) * inset, tcy + (topCorners[2].y - tcy) * inset);
            g.moveTo(tcx + (topCorners[1].x - tcx) * inset, tcy + (topCorners[1].y - tcy) * inset);
            g.lineTo(tcx + (topCorners[3].x - tcx) * inset, tcy + (topCorners[3].y - tcy) * inset);
        }

        _acquireFrameRecord(idx) {
            if (idx >= this._frameRecords.length) {
                this._frameRecords.push({
                    entry: null,
                    groupKey: null,
                    minX: 0,
                    minY: 0,
                    maxX: 0,
                    maxY: 0
                });
            }
            return this._frameRecords[idx];
        }

        update(obsList, camera, width, height, dt, worldContainer, activePlayer) {
            const hCam = (typeof extrusionCamHeight !== 'undefined' && extrusionCamHeight > 1) ? extrusionCamHeight : 520;
            const maxScale = (typeof extrusionMaxScale !== 'undefined' && extrusionMaxScale > 1.0) ? extrusionMaxScale : 1.22;
            const occTargetAlpha = (typeof extrusionOcclusionAlpha !== 'undefined') ? Math.max(0.05, Math.min(0.95, extrusionOcclusionAlpha)) : 0.30;
            const fadeSpeed = (typeof extrusionFadeSpeed !== 'undefined' && extrusionFadeSpeed > 0) ? extrusionFadeSpeed : 14.0;
            const stepDt = (typeof dt === 'number' && dt > 0 && dt < 0.25) ? dt : 0.016;
            const lerpT = Math.min(1.0, fadeSpeed * stepDt);

            const camX = camera ? camera.x : 0;
            const camY = camera ? camera.y : 0;
            const camCenterX = camX + width * 0.5;
            const camCenterY = camY + height * 0.5;

            const wcScale = (worldContainer && worldContainer.scale) ? worldContainer.scale.x : ((camera && camera.zoom) ? camera.zoom : 1.0);
            const wcX = worldContainer ? worldContainer.x : -camX;
            const wcY = worldContainer ? worldContainer.y : -camY;

            // Compute world-space viewport bounds accounting for zoom
            const viewW = width / Math.max(0.1, wcScale);
            const viewH = height / Math.max(0.1, wcScale);
            const pad = 280;
            const viewL = camCenterX - viewW * 0.5 - pad;
            const viewR = camCenterX + viewW * 0.5 + pad;
            const viewT = camCenterY - viewH * 0.5 - pad;
            const viewB = camCenterY + viewH * 0.5 + pad;

            const seen = this._seenObs;
            seen.clear();
            const groupOcc = this._groupOccluded;
            groupOcc.clear();
            const groupSeen = this._groupSeen;
            groupSeen.clear();
            this._frameRecordCount = 0;

            if (obsList && obsList.length > 0) {
                for (let i = 0; i < obsList.length; i++) {
                    const obs = obsList[i];
                    if (!this.isExtrudedObstacle(obs)) continue;
                    seen.add(obs);

                    const entry = this._getOrCreateEntry(obs);
                    if (!entry) continue;

                    const groupKey = obs.occlusionGroupId || obs.id || obs;
                    groupSeen.add(groupKey);

                    const inView = (obs.x >= viewL && obs.x <= viewR && obs.y >= viewT && obs.y <= viewB);
                    if (!inView) {
                        if (entry.bodyContainer) {
                            entry.bodyContainer.visible = false;
                            if (entry.bodyContainer.filters !== null) {
                                entry.bodyContainer.filters = null;
                                entry.bodyContainer.filterArea = null;
                            }
                        }
                        if (entry.footprintGfx) entry.footprintGfx.visible = false;
                        continue;
                    }

                    const isTiered = this.isTieredExtrusion(obs);
                    const isStack = !isTiered && this.isSpriteStacked(obs);
                    const z = obs.extrusionHeight;
                    const centerDist = Math.hypot(obs.x - camCenterX, obs.y - camCenterY);
                    const maxOffset = (typeof obs.extrusionMaxOffset === 'number' && obs.extrusionMaxOffset > 0)
                        ? obs.extrusionMaxOffset
                        : (z * 1.9);
                    const projScale = computeClampedScale(z, hCam, maxScale, centerDist, maxOffset);

                    let basePoly, topPoly, polyLen;
                    if (isTiered || isStack) {
                        basePoly = this._polyBase;
                        topPoly = this._polyTop;
                        polyLen = this._computePolyWorld(obs, basePoly);
                        for (let c = 0; c < polyLen; c++) {
                            projectPoint(basePoly[c].x, basePoly[c].y, z, camCenterX, camCenterY, hCam, maxScale, topPoly[c], projScale);
                        }
                        if (isStack && !entry.isStack) this._buildSpriteStack(obs, entry);
                    } else {
                        basePoly = this._baseCorners;
                        topPoly = this._topCorners;
                        polyLen = 4;
                        this._computeRectCorners(obs, basePoly);
                        for (let c = 0; c < 4; c++) {
                            projectPoint(basePoly[c].x, basePoly[c].y, z, camCenterX, camCenterY, hCam, maxScale, topPoly[c], projScale);
                        }
                    }

                    // Permanent z = 0 footprint rim & 3D seabed cast shadow (matches softened visual base on tiered rocks)
                    if (entry.footprintGfx) {
                        entry.footprintGfx.visible = true;
                        if (isTiered && obs.tiers && obs.tiers[0] && obs.tiers[0].points) {
                            const fpBuf = this._tierBaseWorld[0];
                            const fpLen = this._computePtsWorld(obs.tiers[0].points, obs.angle || 0, obs.x, obs.y, fpBuf, this._tierMaxVerts);
                            this._drawFootprintRim(entry, obs, fpBuf, fpLen);
                        } else {
                            this._drawFootprintRim(entry, obs, basePoly, polyLen);
                        }
                    }

                    // Clean render-style dispatch: tiered slabs / future PNG sprite stacks / rectangular pillar
                    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
                    let isOcc = false;
                    if (isTiered && entry.bodyContainer) {
                        entry.bodyContainer.visible = true;
                        const tb = this._tierBoundsOut;
                        this._drawTieredBody(entry, obs, basePoly, polyLen, camCenterX, camCenterY, hCam, maxScale, centerDist, maxOffset, activePlayer, tb);
                        minX = tb.minX;
                        minY = tb.minY;
                        maxX = tb.maxX;
                        maxY = tb.maxY;
                        isOcc = tb.occluded;
                    } else {
                        if (entry.bodyContainer) {
                            entry.bodyContainer.visible = true;
                            if (entry.isStack) {
                                this._updateSpriteStack(entry, obs, camCenterX, camCenterY, hCam, maxScale, centerDist, maxOffset);
                            } else {
                                this._drawExtrudedBody(entry, obs, basePoly, topPoly, camCenterX, camCenterY);
                            }
                        }

                        // Compute projected hull (union of z = 0 base, visible sides/slices, projected top cap)
                        const hullLen = this._computeHullN(basePoly, topPoly, polyLen);
                        isOcc = this._checkPlayerOcclusion(obs, activePlayer, camCenterX, camCenterY, hullLen, isStack ? basePoly : null, isStack ? polyLen : 0);

                        const hull = this._hullOut;
                        for (let h = 0; h < hullLen; h++) {
                            if (hull[h].x < minX) minX = hull[h].x;
                            if (hull[h].y < minY) minY = hull[h].y;
                            if (hull[h].x > maxX) maxX = hull[h].x;
                            if (hull[h].y > maxY) maxY = hull[h].y;
                        }
                    }

                    if (isOcc) {
                        groupOcc.add(groupKey);
                    }

                    const rec = this._acquireFrameRecord(this._frameRecordCount++);
                    rec.entry = entry;
                    rec.groupKey = groupKey;
                    rec.minX = minX;
                    rec.minY = minY;
                    rec.maxX = maxX;
                    rec.maxY = maxY;
                }
            }

            // Smooth alpha per occlusion group (fast lerp for crisp dash-over response)
            const groupAlpha = this._groupAlpha;
            this._stepTargetAlpha = occTargetAlpha;
            this._stepLerpT = lerpT;
            groupSeen.forEach(this._updateGroupAlphaCb);

            // Apply composited transparency (ZERO internal X-ray seams + tight screen-space filterArea)
            const padPx = 6;
            for (let i = 0; i < this._frameRecordCount; i++) {
                const rec = this._frameRecords[i];
                const entry = rec.entry;
                const alpha = groupAlpha.get(rec.groupKey);
                const container = entry.bodyContainer;
                if (!container) continue;

                if (alpha >= 0.995) {
                    container.alpha = 1.0;
                    if (container.filters !== null) {
                        container.filters = null;
                        container.filterArea = null;
                    }
                } else if (entry.alphaFilter && entry.filterArr && entry.filterRect) {
                    // Composite whole pillar at 1.0 first via AlphaFilter with tight scissored bounds
                    container.alpha = 1.0;
                    entry.alphaFilter.alpha = alpha;

                    const sL = Math.max(0, Math.floor(rec.minX * wcScale + wcX - padPx));
                    const sT = Math.max(0, Math.floor(rec.minY * wcScale + wcY - padPx));
                    const sR = Math.min(width, Math.ceil(rec.maxX * wcScale + wcX + padPx));
                    const sB = Math.min(height, Math.ceil(rec.maxY * wcScale + wcY + padPx));
                    const fW = sR - sL;
                    const fH = sB - sT;
                    if (fW > 0 && fH > 0) {
                        entry.filterRect.x = sL;
                        entry.filterRect.y = sT;
                        entry.filterRect.width = fW;
                        entry.filterRect.height = fH;
                        container.filters = entry.filterArr;
                        container.filterArea = entry.filterRect;
                    } else {
                        container.filters = null;
                        container.filterArea = null;
                    }
                } else {
                    container.alpha = alpha;
                }
            }

            // Prune destroyed/deleted obstacles
            const pruneList = this._pruneScratch;
            pruneList.length = 0;
            this.entries.forEach(this._pruneCb);
            for (let i = 0; i < pruneList.length; i++) {
                const obs = pruneList[i];
                const entry = this.entries.get(obs);
                if (entry) {
                    if (entry.bodyContainer) {
                        entry.bodyContainer.filters = null;
                        entry.bodyContainer.filterArea = null;
                        entry.bodyContainer.destroy({ children: true });
                    }
                    if (entry.stackTextures) {
                        for (let st = 0; st < entry.stackTextures.length; st++) {
                            if (entry.stackTextures[st] && typeof entry.stackTextures[st].destroy === 'function') {
                                entry.stackTextures[st].destroy(false);
                            }
                        }
                        entry.stackTextures = null;
                    }
                    if (entry.stackAtlas && typeof entry.stackAtlas.destroy === 'function') {
                        entry.stackAtlas.destroy(true);
                        entry.stackAtlas = null;
                    }
                    if (entry.footprintGfx) {
                        entry.footprintGfx.destroy({ children: true });
                    }
                    if (entry.alphaFilter && typeof entry.alphaFilter.destroy === 'function') {
                        entry.alphaFilter.destroy();
                    }
                }
                this.entries.delete(obs);
            }

            // Prune stale occlusion group alphas
            const gPrune = this._groupPruneScratch;
            gPrune.length = 0;
            groupAlpha.forEach(this._groupPruneCb);
            for (let i = 0; i < gPrune.length; i++) {
                groupAlpha.delete(gPrune[i]);
            }
        }

        destroy() {
            this.entries.forEach((entry) => {
                if (entry.bodyContainer) {
                    entry.bodyContainer.filters = null;
                    entry.bodyContainer.filterArea = null;
                    entry.bodyContainer.destroy({ children: true });
                }
                if (entry.stackTextures) {
                    for (let st = 0; st < entry.stackTextures.length; st++) {
                        if (entry.stackTextures[st] && typeof entry.stackTextures[st].destroy === 'function') {
                            entry.stackTextures[st].destroy(false);
                        }
                    }
                    entry.stackTextures = null;
                }
                if (entry.stackAtlas && typeof entry.stackAtlas.destroy === 'function') {
                    entry.stackAtlas.destroy(true);
                    entry.stackAtlas = null;
                }
                if (entry.footprintGfx) {
                    entry.footprintGfx.destroy({ children: true });
                }
                if (entry.alphaFilter && typeof entry.alphaFilter.destroy === 'function') {
                    entry.alphaFilter.destroy();
                }
            });
            this.entries.clear();
            this._groupAlpha.clear();
            this._groupOccluded.clear();
            this._groupSeen.clear();
            if (this._rockTopTex && typeof this._rockTopTex.destroy === 'function') {
                this._rockTopTex.destroy(true);
                this._rockTopTex = null;
            }
            if (this._rockWallTex && typeof this._rockWallTex.destroy === 'function') {
                this._rockWallTex.destroy(true);
                this._rockWallTex = null;
            }
            this._rockTexAttempted = false;
        }
    }

    PixiRadialExtrusion.computeClampedScale = computeClampedScale;
    PixiRadialExtrusion.projectPoint = projectPoint;
    PixiRadialExtrusion.segmentIntersectsOBB = segmentIntersectsOBB;
    PixiRadialExtrusion.segmentIntersectsConvexPoly = segmentIntersectsConvexPoly;
    PixiRadialExtrusion.circleIntersectsConvexPoly = circleIntersectsConvexPoly;

    return PixiRadialExtrusion;
}));
