/**
 * js/pixi/pixi_combat_vfx_manager.js
 * Manages vector combat effects in Native PixiJS WebGL:
 * - Tusk clash strike FX (aerodynamic Nike swoosh with motion trail)
 * - Remastered sword strike slice FX (speed-dependent width, dynamic blur, traveling cut)
 * - High-voltage electric plasma channels & sparks
 * - Mothership antenna scanner rays
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./pixi_utils'], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./pixi_utils'));
    } else {
        root.PixiCombatVfxManager = factory(root.PixiUtils);
    }
}(typeof self !== 'undefined' ? self : this, function (PixiUtils) {
    const hexToNumber = (PixiUtils && PixiUtils.hexToNumber) ? PixiUtils.hexToNumber : function (hexStr, defaultHex = 0xffffff) {
        if (!hexStr) return defaultHex;
        if (typeof hexStr === 'number') return hexStr;
        if (typeof hexStr === 'string' && hexStr.charCodeAt(0) === 35 && hexStr.length === 7) {
            return parseInt(hexStr.substring(1), 16);
        }
        return defaultHex;
    };

    // Pooled per-draw flat polygon arrays: PIXI.Graphics.drawPolygon retains array references
    // until frame end, so reusing a single scratch array overwrites all earlier polygons in the batch.
    const _polyScratchPool = [];
    let _polyScratchCursor = 0;

    function _acquirePolyScratch() {
        let arr = _polyScratchPool[_polyScratchCursor++];
        if (!arr) {
            arr = [];
            _polyScratchPool.push(arr);
        }
        arr.length = 0;
        return arr;
    }
    // Precomputed unit polygons for body matter splatter chunks (0..3 organic, 4..5 mechanical)
    const _MATTER_SHAPES = [
        [[1.00, -0.15], [0.45, 0.78], [-0.35, 0.92], [-0.95, 0.25], [-0.62, -0.78], [0.22, -0.90]],
        [[0.92, 0.12], [0.55, 0.82], [-0.15, 0.65], [-0.88, 0.35], [-0.90, -0.45], [-0.18, -0.92], [0.64, -0.62]],
        [[1.12, 0.05], [0.35, 0.62], [-0.48, 0.55], [-1.05, -0.08], [-0.32, -0.64], [0.42, -0.52]],
        [[0.86, -0.30], [0.76, 0.58], [0.04, 0.96], [-0.74, 0.62], [-0.94, -0.22], [-0.28, -0.84], [0.40, -0.76]],
        [[1.05, -0.36], [0.85, 0.54], [-0.52, 0.72], [-1.04, 0.14], [-0.68, -0.66]],
        [[1.15, -0.14], [0.64, 0.48], [-0.82, 0.62], [-1.08, -0.24], [0.18, -0.72]]
    ];

    function _darkenHexColor(num, factor) {
        const r = Math.max(0, Math.round(((num >> 16) & 0xff) * factor));
        const g = Math.max(0, Math.round(((num >> 8) & 0xff) * factor));
        const b = Math.max(0, Math.round((num & 0xff) * factor));
        return (r << 16) | (g << 8) | b;
    }

    function _blendHexColors(baseHex, tintHex, t) {
        if (t <= 0) return baseHex;
        const inv = 1.0 - t;
        const r = Math.min(255, Math.max(0, Math.round(((baseHex >> 16) & 0xff) * inv + ((tintHex >> 16) & 0xff) * t)));
        const g = Math.min(255, Math.max(0, Math.round(((baseHex >> 8) & 0xff) * inv + ((tintHex >> 8) & 0xff) * t)));
        const b = Math.min(255, Math.max(0, Math.round((baseHex & 0xff) * inv + (tintHex & 0xff) * t)));
        return (r << 16) | (g << 8) | b;
    }

    class PixiCombatVfxManager {
        constructor(graphicsNodes = {}) {
            this.particleGraphics = graphicsNodes.particleGraphics || null;
            this.electricGraphics = graphicsNodes.electricGraphics || null;
            this.antennaGraphics = graphicsNodes.antennaGraphics || null;
        }

        updateCombatParticles(camera, width, height, viewL, viewR, viewT, viewB) {
            if (!this.particleGraphics) return;
            this.particleGraphics.clear();
            _polyScratchCursor = 0;
            if (typeof particles === 'undefined' || !particles) return;

            for (let i = 0; i < particles.length; i++) {
                const pt = particles[i];
                if (pt.life <= 0) continue;

                if (pt.isNavalExplosion || pt.isHarpoonScrape || pt.isHarpoonImpact || pt.isDodgeballHitStar) {
                    if (typeof pt.drawPixi === 'function') {
                        pt.drawPixi(this.particleGraphics);
                    }
                    continue;
                }

                if (pt.x < viewL || pt.x > viewR || pt.y < viewT || pt.y > viewB) continue;

                if (pt.isTuskClashStrike) {
                    // Dedicated Tusk-to-Tusk Combat FX Suite: 'slice' (3 variants), 'clash' (3 middle variants), 'bash'
                    if (typeof pt.getAnimationRange === 'function') {
                        const anim = pt.getAnimationRange();
                        if (anim.alpha > 0.01 && anim.uMax - anim.uMin > 0.01) {
                            const progress = Math.max(0, Math.min(1.0, 1.0 - (pt.life / pt.maxLife)));
                            const pScale = (pt.powerScale !== undefined) ? pt.powerScale : 1.0;
                            const hasTint = (pt.tintColor !== null && pt.tintColor !== undefined && (pt.tintStrength || 0) > 0);
                            const tintAmt = hasTint ? pt.tintStrength : 0;
                            const tintNum = hasTint ? hexToNumber(pt.tintColor, 0xffffff) : 0xffffff;
                            const fillColor = hasTint ? _blendHexColors(0xffffff, tintNum, tintAmt) : 0xffffff;
                            const auraColor = hasTint ? _blendHexColors(0xbae6fd, tintNum, Math.min(0.65, tintAmt * 1.4)) : 0xbae6fd;

                            // 1. Soft Cyan Glow Aura (shared coloration across Slice, Clash, and Bash FX; tinted on segment cuts)
                            const auraAlpha = (1.0 - progress) * 0.35 * anim.alpha;
                            if (auraAlpha > 0.01) {
                                this.particleGraphics.lineStyle(0);
                                this.particleGraphics.beginFill(auraColor, auraAlpha);
                                this.particleGraphics.drawCircle(pt.x, pt.y, 20 * pScale * (1.0 + progress * 0.15));
                                this.particleGraphics.endFill();
                            }

                            if ((pt.fxType === 'clash' || pt.fxType === 'bash') && typeof pt.getMultiPartPolygons === 'function') {
                                const polys = pt.getMultiPartPolygons();
                                const partAlphas = pt._multiPartAlphas;
                                const outlineW = Math.max(0.8, Math.min(1.35, 1.35 * pScale));
                                for (let pIdx = 0; pIdx < polys.length; pIdx++) {
                                    const poly = polys[pIdx];
                                    if (!poly || poly.length < 3) continue;
                                    const pAlpha = (partAlphas && partAlphas[pIdx] !== undefined) ? partAlphas[pIdx] : anim.alpha;
                                    if (pAlpha <= 0.01) continue;
                                    const flatPoly = _acquirePolyScratch();
                                    for (let p = 0; p < poly.length; p++) {
                                        flatPoly.push(poly[p].x, poly[p].y);
                                    }
                                    this.particleGraphics.lineStyle(outlineW, 0x000000, pAlpha);
                                    this.particleGraphics.beginFill(fillColor, pAlpha);
                                    this.particleGraphics.drawPolygon(flatPoly);
                                    this.particleGraphics.endFill();
                                }
                                this.particleGraphics.lineStyle(0);
                            } else if (typeof pt.getPolygonPoints === 'function') {
                                // 2. Draw Tusk Slice FX crescent polygon with thin crisp black outline
                                const pts = pt.getPolygonPoints(anim.uMin, anim.uMax);
                                if (pts.length >= 3) {
                                    const flatPoly = _acquirePolyScratch();
                                    for (let p = 0; p < pts.length; p++) {
                                        flatPoly.push(pts[p].x, pts[p].y);
                                    }
                                    this.particleGraphics.lineStyle(1.35, 0x000000, anim.alpha);
                                    this.particleGraphics.beginFill(fillColor, anim.alpha);
                                    this.particleGraphics.drawPolygon(flatPoly);
                                    this.particleGraphics.endFill();
                                }
                                // Variant 1: Secondary slender echo crescent for varied glancing slices
                                if (pt.variant === 1 && pt._auxPtsPool) {
                                    const echoPts = pt.getPolygonPoints(anim.uMin, anim.uMax, 18, 11 * pScale, 0.45, pt._auxPtsPool);
                                    if (echoPts.length >= 3) {
                                        const flatEcho = _acquirePolyScratch();
                                        for (let p = 0; p < echoPts.length; p++) {
                                            flatEcho.push(echoPts[p].x, echoPts[p].y);
                                        }
                                        this.particleGraphics.lineStyle(1.0, 0x000000, anim.alpha * 0.72);
                                        this.particleGraphics.beginFill(fillColor, anim.alpha * 0.72);
                                        this.particleGraphics.drawPolygon(flatEcho);
                                        this.particleGraphics.endFill();
                                    }
                                }
                                this.particleGraphics.lineStyle(0);
                            }
                        }
                    }
                } else if (pt.isShrapnelFX) {
                    const alpha = (pt.alpha !== undefined) ? pt.alpha : Math.max(0, Math.min(1.0, pt.life / Math.max(0.01, pt.maxLife)));
                    if (alpha > 0.01) {
                        const col = hexToNumber(pt.color, 0x475569);
                        const edgeCol = 0x0f172a;
                        const shape = _MATTER_SHAPES[4 + ((pt.variant || 0) % 2)];
                        const r = pt.size || 4.0;
                        const cosA = Math.cos(pt.angle || 0);
                        const sinA = Math.sin(pt.angle || 0);
                        const flatPoly = _acquirePolyScratch();
                        for (let v = 0; v < shape.length; v++) {
                            const vx = shape[v][0] * r * 1.35;
                            const vy = shape[v][1] * r * 0.62;
                            flatPoly.push(
                                pt.x + vx * cosA - vy * sinA,
                                pt.y + vx * sinA + vy * cosA
                            );
                        }
                        this.particleGraphics.lineStyle(1.0, edgeCol, alpha * 0.95);
                        this.particleGraphics.beginFill(col, alpha);
                        this.particleGraphics.drawPolygon(flatPoly);
                        this.particleGraphics.endFill();
                        this.particleGraphics.lineStyle(0);
                    }
                } else if (pt.isMatterSplatter) {
                    // Physics-driven irregular organic/mechanical body matter splatter chunk
                    const alpha = (pt.alpha !== undefined) ? pt.alpha : Math.max(0, Math.min(1.0, pt.life / Math.max(0.01, pt.maxLife)));
                    if (alpha > 0.01) {
                        const col = hexToNumber(pt.color, 0xef4444);
                        const edgeCol = _darkenHexColor(col, pt.isMechanical ? 0.40 : 0.55);
                        const shape = _MATTER_SHAPES[(pt.shapeVariant || 0) % _MATTER_SHAPES.length];
                        const sinkScale = (pt.endingMode === 'drop_fade') ? (1.0 - (pt.settleProgress || 0) * 0.28) : 1.0;
                        const r = (pt.size || 4.0) * sinkScale;
                        const cosA = Math.cos(pt.angle || 0);
                        const sinA = Math.sin(pt.angle || 0);

                        const flatPoly = _acquirePolyScratch();
                        for (let v = 0; v < shape.length; v++) {
                            const vx = shape[v][0] * r;
                            const vy = shape[v][1] * r;
                            flatPoly.push(
                                pt.x + vx * cosA - vy * sinA,
                                pt.y + vx * sinA + vy * cosA
                            );
                        }
                        this.particleGraphics.lineStyle(pt.isMechanical ? 1.1 : 0.85, edgeCol, alpha * 0.90);
                        this.particleGraphics.beginFill(col, alpha);
                        this.particleGraphics.drawPolygon(flatPoly);
                        this.particleGraphics.endFill();
                        this.particleGraphics.lineStyle(0);
                    }
                } else if (pt.trail) {
                    // Remastered Sword Strike Slice FX (Traveling Woosh, Thin Black Outline, Speed-Dynamic Sizing & Blur)
                    const progress = Math.max(0, Math.min(1.0, 1.0 - (pt.life / pt.maxLife)));
                    const rawAlpha = Math.max(0, Math.min(1.0, pt.life / pt.maxLife));
                    const fadeAlpha = Math.pow(rawAlpha, 1.35) * 0.85; // Slight transparency
                    const col = hexToNumber(pt.color, 0xffffff);

                    // Speed-dependent thickness & size scaling
                    const impactSpd = pt.impactSpeed || (Math.hypot(pt.vx, pt.vy) * 4);
                    const speedScale = 0.75 + Math.min(1.25, (impactSpd / 450) * 0.75);
                    const thickVar = (pt.thicknessMulti !== undefined ? pt.thicknessMulti : 1.0);
                    const arcR = (pt.radius || 44) * speedScale;
                    const bladeWidth = (pt.size || 3.2) * speedScale * thickVar;

                    // Sword Strike Animation: begins at lead end and sweeps while tail follows & decays
                    const uMax = Math.min(1.0, progress * 1.55);
                    const uMin = Math.max(0.0, (progress - 0.22) * 1.35);

                    if (uMax - uMin > 0.02) {
                        const spanAngle = 1.30;
                        const phiStart = -Math.PI * 0.5 + (uMin - 0.5) * spanAngle;
                        const phiEnd = -Math.PI * 0.5 + (uMax - 0.5) * spanAngle;

                        const pStartX = pt.x + Math.cos(pt.angle + phiStart) * arcR;
                        const pStartY = pt.y + Math.sin(pt.angle + phiStart) * arcR;
                        const pEndX = pt.x + Math.cos(pt.angle + phiEnd) * arcR;
                        const pEndY = pt.y + Math.sin(pt.angle + phiEnd) * arcR;
                        const pMidX = pt.x + Math.cos(pt.angle + (phiStart + phiEnd) * 0.5) * (arcR * 1.08);
                        const pMidY = pt.y + Math.sin(pt.angle + (phiStart + phiEnd) * 0.5) * (arcR * 1.08);

                        // Pass A: Motion-blur trailing ghost aura (proportional to velocity)
                        const blurOffset = Math.min(8.0, 2.0 + (impactSpd / 120));
                        this.particleGraphics.lineStyle(bladeWidth * 2.4, col, 0.25 * fadeAlpha);
                        this.particleGraphics.moveTo(pStartX - Math.cos(pt.angle) * blurOffset, pStartY - Math.sin(pt.angle) * blurOffset);
                        this.particleGraphics.quadraticCurveTo(pMidX, pMidY, pEndX - Math.cos(pt.angle) * blurOffset, pEndY - Math.sin(pt.angle) * blurOffset);

                        // Pass B: Thin Crisp Black Outline
                        this.particleGraphics.lineStyle(bladeWidth + 2.0, 0x000000, 0.75 * fadeAlpha);
                        this.particleGraphics.moveTo(pStartX, pStartY);
                        this.particleGraphics.quadraticCurveTo(pMidX, pMidY, pEndX, pEndY);

                        // Pass C: Inner Colored/White Sword Slash Body
                        this.particleGraphics.lineStyle(bladeWidth, col, 0.90 * fadeAlpha);
                        this.particleGraphics.moveTo(pStartX, pStartY);
                        this.particleGraphics.quadraticCurveTo(pMidX, pMidY, pEndX, pEndY);

                        // Pass D: Ultra-bright leading sword tip glint
                        this.particleGraphics.lineStyle(bladeWidth * 0.65, 0xffffff, 0.98 * fadeAlpha);
                        this.particleGraphics.moveTo(pMidX, pMidY);
                        this.particleGraphics.lineTo(pEndX, pEndY);
                    }
                } else {
                    // Sparkling combustion shard
                    const col = hexToNumber(pt.color, 0xfef08a);
                    const alpha = Math.max(0, Math.min(1.0, pt.life));
                    this.particleGraphics.lineStyle(0);
                    this.particleGraphics.beginFill(col, alpha);
                    this.particleGraphics.drawCircle(pt.x, pt.y, pt.size || 2.5);
                    this.particleGraphics.endFill();
                }
            }
        }

        updateElectricSparks(camera, width, height, viewL, viewR, viewT, viewB) {
            if (!this.electricGraphics) return;
            this.electricGraphics.clear();
            if (typeof electricEffectEnabled === 'undefined' || !electricEffectEnabled || typeof electricSparks === 'undefined' || !electricSparks) return;

            const nowJitterBase = Date.now() * 0.05;
            for (let i = 0; i < electricSparks.length; i++) {
                const ez = electricSparks[i];
                if (ez.life <= 0 || ez.x < viewL || ez.x > viewR || ez.y < viewT || ez.y > viewB) continue;
                if (!ez.points || ez.points.length < 2) continue;

                const lifeFrac = Math.max(0, Math.min(1.0, (ez.life / ez.maxLife)));
                const col = hexToNumber(ez.color, 0x38bdf8);
                const jitterTime = nowJitterBase + i * 17;

                // Pass A: Outer Blue Ionization Glow
                this.electricGraphics.lineStyle(6.5, 0x0284c7, 0.35 * lifeFrac);
                this.electricGraphics.moveTo(ez.x + ez.points[0].x, ez.y + ez.points[0].y);
                for (let p = 1; p < ez.points.length; p++) {
                    const jX = Math.sin(jitterTime + p * 3) * 1.5;
                    const jY = Math.cos(jitterTime + p * 3) * 1.5;
                    this.electricGraphics.lineTo(ez.x + ez.points[p].x + jX, ez.y + ez.points[p].y + jY);
                }

                // Pass B: Bright Cyan Plasma Channel
                this.electricGraphics.lineStyle(2.8, col, 0.85 * lifeFrac);
                this.electricGraphics.moveTo(ez.x + ez.points[0].x, ez.y + ez.points[0].y);
                for (let p = 1; p < ez.points.length; p++) {
                    this.electricGraphics.lineTo(ez.x + ez.points[p].x, ez.y + ez.points[p].y);
                }

                // Pass C: Ultra-hot White Center Core
                this.electricGraphics.lineStyle(1.2, 0xffffff, 1.0 * lifeFrac);
                this.electricGraphics.moveTo(ez.x + ez.points[0].x, ez.y + ez.points[0].y);
                for (let p = 1; p < ez.points.length; p++) {
                    this.electricGraphics.lineTo(ez.x + ez.points[p].x, ez.y + ez.points[p].y);
                }

                // Secondary branching tendril
                if (ez.points.length >= 4) {
                    const branchIdx = Math.floor(ez.points.length * 0.5);
                    const bPt = ez.points[branchIdx];
                    this.electricGraphics.lineStyle(1.4, col, 0.70 * lifeFrac);
                    this.electricGraphics.moveTo(ez.x + bPt.x, ez.y + bPt.y);
                    this.electricGraphics.lineTo(ez.x + bPt.x + Math.sin(jitterTime) * 16, ez.y + bPt.y + Math.cos(jitterTime) * 16);
                }
            }
        }

        updateAntennaRays(camera, width, height) {
            if (!this.antennaGraphics) return;
            this.antennaGraphics.clear();
            if (typeof antennaRays === 'undefined' || !antennaRays) return;

            for (let i = 0; i < antennaRays.length; i++) {
                const ray = antennaRays[i];
                if (ray.life <= 0) continue;
                const alpha = Math.max(0, ray.life / ray.maxLife);
                this.antennaGraphics.lineStyle(2.0, 0xef4444, alpha);
                this.antennaGraphics.moveTo(ray.x, ray.y);
                this.antennaGraphics.lineTo(ray.x + Math.cos(ray.angle) * ray.length, ray.y + Math.sin(ray.angle) * ray.length);
            }
        }

        destroy() {
            // Graphics nodes are managed by the parent container/renderer
            this.particleGraphics = null;
            this.electricGraphics = null;
            this.antennaGraphics = null;
        }
    }

    return PixiCombatVfxManager;
}));
