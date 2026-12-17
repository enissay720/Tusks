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

    const _flatPolyScratch = [];

    class PixiCombatVfxManager {
        constructor(graphicsNodes = {}) {
            this.particleGraphics = graphicsNodes.particleGraphics || null;
            this.electricGraphics = graphicsNodes.electricGraphics || null;
            this.antennaGraphics = graphicsNodes.antennaGraphics || null;
        }

        updateCombatParticles(camera, width, height, viewL, viewR, viewT, viewB) {
            if (!this.particleGraphics) return;
            this.particleGraphics.clear();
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
                    // Dedicated Tusk Clash Strike FX: 2-phase animated crescent (Phase 1: creation, Phase 2: fade)
                    if (typeof pt.getAnimationRange === 'function' && typeof pt.getPolygonPoints === 'function') {
                        const anim = pt.getAnimationRange();
                        if (anim.alpha > 0.01 && anim.uMax - anim.uMin > 0.01) {
                            const progress = Math.max(0, Math.min(1.0, 1.0 - (pt.life / pt.maxLife)));

                            // 1. Soft Cyan Glow Aura (fades during Phase 1)
                            const auraAlpha = (1.0 - progress) * 0.35 * anim.alpha;
                            if (auraAlpha > 0.01) {
                                this.particleGraphics.lineStyle(0);
                                this.particleGraphics.beginFill(0xbae6fd, auraAlpha);
                                this.particleGraphics.drawCircle(pt.x, pt.y, 20 * (1.0 + progress * 0.15));
                                this.particleGraphics.endFill();
                            }

                            // 2. Draw 2-phase crescent polygon with thin crisp black outline
                            const pts = pt.getPolygonPoints(anim.uMin, anim.uMax);
                            if (pts.length >= 3) {
                                _flatPolyScratch.length = 0;
                                for (let p = 0; p < pts.length; p++) {
                                    _flatPolyScratch.push(pts[p].x, pts[p].y);
                                }
                                this.particleGraphics.lineStyle(1.35, 0x000000, anim.alpha);
                                this.particleGraphics.beginFill(0xffffff, anim.alpha);
                                this.particleGraphics.drawPolygon(_flatPolyScratch);
                                this.particleGraphics.endFill();
                                this.particleGraphics.lineStyle(0);
                            }
                        }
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
