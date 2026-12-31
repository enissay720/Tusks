/**
 * js/pixi/pixi_ragdoll_manager.js
 * Manages native WebGL ragdoll piece rendering, local canvas caching,
 * resting piece optimizations, 3D sinking descent curves, and floor shadow projection.
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./pixi_utils', './pixi_whale_mesh_renderer', './pixi_squid_renderer'], factory);
    } else if (typeof module === 'object' && module.exports) {
        let meshRenderer = null;
        try { meshRenderer = require('./pixi_whale_mesh_renderer'); } catch (e) {}
        let squidRenderer = null;
        try { squidRenderer = require('./pixi_squid_renderer'); } catch (e) {}
        module.exports = factory(require('./pixi_utils'), meshRenderer, squidRenderer);
    } else {
        root.PixiRagdollManager = factory(root.PixiUtils, root.PixiWhaleMeshRenderer, root.PixiSquidRenderer);
    }
}(typeof self !== 'undefined' ? self : this, function (PixiUtils, PixiWhaleMeshRenderer, PixiSquidRenderer) {
    const hexToNumber = (PixiUtils && PixiUtils.hexToNumber) ? PixiUtils.hexToNumber : function (hexStr, defaultHex = 0xffffff) {
        if (!hexStr) return defaultHex;
        if (typeof hexStr === 'number') return hexStr;
        if (typeof hexStr === 'string' && hexStr.charCodeAt(0) === 35 && hexStr.length === 7) {
            return parseInt(hexStr.substring(1), 16) || defaultHex;
        }
        return defaultHex;
    };

    function calculateRagdollBoxSize(piece) {
        if (!piece) return 480;
        const nodeCount = (piece.nodes && piece.nodes.length) ? piece.nodes.length : 4;
        const baseWidth = piece.baseWidth || 28;
        const segDist = typeof advSegmentSpacing !== 'undefined' ? advSegmentSpacing : 12;

        const spineReach = (nodeCount + 2.5) * segDist + (baseWidth * 3.0);
        const tuskReach = (piece.hasTusk === false ? 0 : (piece.tuskLength || 0)) * 1.5 + (baseWidth * 2.0);
        const maxReach = Math.max(spineReach, tuskReach, baseWidth * 3.5, piece.isMothership ? 540 : 200);

        const needed = Math.max(piece.isMothership ? 1280 : 480, Math.ceil(((maxReach * 2) + 96) / 32) * 32);
        return Math.min(2048, needed);
    }

    class PixiRagdollManager {
        constructor(ragdollLayer, shadowLayer, dpr = 1, meshRenderer = null) {
            this.ragdollLayer = ragdollLayer;
            this.shadowLayer = shadowLayer;
            this.dpr = dpr;
            this.meshRenderer = meshRenderer;
            if (!this.meshRenderer) {
                const MeshClass = PixiWhaleMeshRenderer || (typeof root !== 'undefined' && root.PixiWhaleMeshRenderer) || (typeof window !== 'undefined' && window.PixiWhaleMeshRenderer);
                if (MeshClass) this.meshRenderer = new MeshClass();
            }

            this.activeRagdollCaches = new Map();
            this._seenPieces = new Set();
            this._pruneScratch = [];
            this._pruneRagdollCb = (cache, piece) => {
                if (!this._seenPieces.has(piece) || (piece.life <= 0 && !piece.isDematerializing && !piece.isSwimmingToWall) || piece.hasBurstIntoOrbs) {
                    this._pruneScratch.push(piece);
                }
            };
            this._tempShadowNodes = [];
            this._fishAnglesScratch = [];
            this._fishLeftScratch = [];
            this._fishRightScratch = [];
            this._sinkTransformScratch = {
                sinkProgress: 1,
                floorDepth: 0,
                depthRatio: 0,
                groundProgress: 0,
                darken: 1,
                darkenTint: 0xffffff,
                blurAmount: 0,
                warpStrength: 0,
                zScale: 1,
                shadZScale: 1,
                offX: 10,
                offY: 14,
                pieceShadAlpha: 0.3
            };
            this._xpFilterRect = (typeof PIXI !== 'undefined' && PIXI.Rectangle) ? new PIXI.Rectangle(0, 0, 256, 256) : null;
            this._xpResVec = [1, 1];
            this._viewX = 0;
            this._viewY = 0;
            this._viewScale = 1.0;
            this._hasViewTransform = false;

            this.dazeGraphics = (typeof PIXI !== 'undefined' && PIXI.Graphics) ? new PIXI.Graphics() : null;
            if (this.dazeGraphics && this.ragdollLayer && typeof this.ragdollLayer.addChild === 'function') {
                this.ragdollLayer.addChild(this.dazeGraphics);
            }
            this.hudGraphics = (typeof PIXI !== 'undefined' && PIXI.Graphics) ? new PIXI.Graphics() : null;
            if (this.hudGraphics && this.ragdollLayer && typeof this.ragdollLayer.addChild === 'function') {
                this.ragdollLayer.addChild(this.hudGraphics);
            }
            this.xpDissolveFilter = null;
            this._xpFilterArray = null;

            this.initXpDissolveShader();
        }

        setDpr(dpr) {
            this.dpr = dpr;
        }

        setViewTransform(wcX, wcY, wcScale = 1.0) {
            this._viewX = (typeof wcX === 'number' && Number.isFinite(wcX)) ? wcX : 0;
            this._viewY = (typeof wcY === 'number' && Number.isFinite(wcY)) ? wcY : 0;
            this._viewScale = (typeof wcScale === 'number' && Number.isFinite(wcScale) && wcScale > 0) ? wcScale : 1.0;
            this._hasViewTransform = true;
        }

        initXpDissolveShader() {
            if (typeof PIXI === 'undefined' || typeof PIXI.Filter !== 'function') return;

            try {
                // GLSL Fragment Shader: Pure-energy conversion & smooth radiant XP dissolution
                const fragmentShader = `
                    precision mediump float;
                    varying vec2 vTextureCoord;
                    uniform sampler2D uSampler;
                    uniform float uTime;
                    uniform float uPulsePhase;
                    uniform float uProgress;
                    uniform vec2 uResolution;

                    // Pseudo-random smooth gradient hash
                    float hash(vec2 p) {
                        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
                    }

                    // Hermite cubic value noise for silky smooth continuity (no 8-bit blocky pixelation)
                    float smoothNoise(vec2 p) {
                        vec2 i = floor(p);
                        vec2 f = fract(p);
                        vec2 u = f * f * (3.0 - 2.0 * f);
                        return mix(mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
                                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
                    }

                    // Multi-octave Fractional Brownian Motion for fluid, ethereal plasma energy currents
                    float fbm(vec2 p) {
                        float v = 0.0;
                        v += 0.500 * smoothNoise(p); p *= 2.02;
                        v += 0.250 * smoothNoise(p); p *= 2.03;
                        v += 0.125 * smoothNoise(p);
                        return v;
                    }

                    void main(void) {
                        vec4 color = texture2D(uSampler, vTextureCoord);
                        if (color.a < 0.005) {
                            gl_FragColor = color;
                            return;
                        }

                        // 1. Signature XP Orb pulsating hues: emerald (#22c55e) -> lime (#84cc16) -> gold (#eab308)
                        vec3 emerald = vec3(0.133, 0.773, 0.369);
                        vec3 lime    = vec3(0.518, 0.800, 0.086);
                        vec3 gold    = vec3(0.918, 0.702, 0.031);
                        vec3 coreHot = vec3(0.996, 0.941, 0.541);

                        float t = (sin(uPulsePhase) + 1.0) * 0.5;
                        vec3 pulseCol = mix(emerald, lime, smoothstep(0.0, 0.5, t));
                        pulseCol = mix(pulseCol, gold, smoothstep(0.5, 1.0, t));
                        vec3 coreCol = mix(vec3(0.525, 0.937, 0.675), coreHot, t);

                        // 2. Dynamic flowing energy field (smooth fluid plasma waves)
                        vec2 flowUv = vTextureCoord * 7.0 + vec2(sin(uTime * 2.2 + vTextureCoord.y * 3.5) * 0.20, -uTime * 1.5);
                        float energyFlow = fbm(flowUv);

                        // 3. Ethereal vaporization threshold (smooth, fluid dissolution, not 8-bit blocky)
                        float dissolve = smoothstep(0.0, 0.20, energyFlow - uProgress * 1.18);
                        if (dissolve <= 0.001) {
                            discard;
                        }

                        // 4. Incandescent energy core: body transforms into pure glowing light
                        float energyHeating = uProgress * 0.85 + 0.35 * sin(uPulsePhase * 1.4);
                        vec3 energized = mix(color.rgb, pulseCol, 0.82);
                        energized = mix(energized, coreCol, energyHeating * energyFlow);

                        // 5. Radiant burning energy contour edge
                        float edgeGlow = smoothstep(0.0, 0.18, energyFlow - uProgress * 1.18) * (1.0 - smoothstep(0.18, 0.36, energyFlow - uProgress * 1.18));
                        energized += coreCol * (edgeGlow * 2.6) + vec3(1.0, 1.0, 1.0) * (edgeGlow * 1.2);

                        // 6. Smooth radiant diamond star sparkles (continuous wave rays, zero blocky pixelation)
                        float s1 = sin(vTextureCoord.x * 42.0 + uTime * 6.5) * sin(vTextureCoord.y * 42.0 - uTime * 4.8);
                        float s2 = cos(vTextureCoord.x * 35.0 - uTime * 5.2) * cos(vTextureCoord.y * 35.0 + uTime * 5.8);
                        float sparkle = pow(max(0.0, s1), 12.0) * 3.5 + pow(max(0.0, s2), 14.0) * 2.5;
                        energized += vec3(1.0, 1.0, 0.95) * sparkle;

                        float finalAlpha = color.a * dissolve;
                        gl_FragColor = vec4(energized * finalAlpha, finalAlpha);
                    }
                `;

                this.xpDissolveFilter = new PIXI.Filter(null, fragmentShader, {
                    uTime: 0,
                    uPulsePhase: 0,
                    uProgress: 0,
                    uResolution: this._xpResVec
                });
                this._xpFilterArray = [this.xpDissolveFilter];
            } catch (err) {
                console.warn('[PixiRagdollManager] XP Dissolve Shader compile fallback:', err);
                this.xpDissolveFilter = null;
                this._xpFilterArray = null;
            }
        }

        _drawSimpleVectorPiece(cache, piece, pieceAlpha, shadOffX, shadOffY, pieceShadAlpha, zScale, shadZScale = zScale) {
            if (!cache.gfx && typeof PIXI !== 'undefined' && PIXI.Graphics) {
                cache.gfx = new PIXI.Graphics();
                if (this.ragdollLayer) this.ragdollLayer.addChild(cache.gfx);
                cache.shadowGfx = new PIXI.Graphics();
                if (this.shadowLayer) this.shadowLayer.addChild(cache.shadowGfx);
            }
            const g = cache.gfx;
            const sg = cache.shadowGfx;
            if (!g) return;

            const head = piece.nodes[0] || piece;
            const dynShadows = (typeof dynamicShadowsEnabled === 'undefined' || dynamicShadowsEnabled);

            if (piece.isEquipmentDebris) {
                if (!cache.hasDrawnOnce && typeof drawEquipmentDebrisPixi === 'function') {
                    drawEquipmentDebrisPixi(g, sg, piece);
                    cache.hasDrawnOnce = true;
                }
                g.visible = true;
                g.position.set(head.x, head.y);
                g.rotation = piece.angle || 0;
                g.scale.set(zScale);
                g.alpha = pieceAlpha;
                if (sg) {
                    sg.visible = dynShadows;
                    sg.position.set(head.x + shadOffX, head.y + shadOffY);
                    sg.rotation = piece.angle || 0;
                    sg.scale.set(shadZScale);
                    sg.alpha = pieceShadAlpha;
                }
                return;
            }

            if (piece.isMineralFragment) {
                if (!cache.hasDrawnOnce) {
                    const r = head.radius || 10;
                    g.clear();
                    g.lineStyle(1.4, 0x334155, 1.0);
                    g.beginFill(hexToNumber(piece.color, 0x475569), 1.0);
                    g.moveTo(-r * 0.8, -r * 0.6);
                    g.lineTo(r * 0.9, -r * 0.4);
                    g.lineTo(r * 0.6, r * 0.8);
                    g.lineTo(-r * 0.7, r * 0.7);
                    g.closePath();
                    g.endFill();
                    if (piece.gemColor) {
                        g.lineStyle(0);
                        g.beginFill(hexToNumber(piece.gemColor, 0x10b981), 1.0);
                        g.drawCircle(0, 0, r * 0.38);
                        g.endFill();
                    }
                    if (sg) {
                        sg.clear();
                        sg.beginFill(0x0f172a, 1.0);
                        sg.moveTo(-r * 0.8, -r * 0.6);
                        sg.lineTo(r * 0.9, -r * 0.4);
                        sg.lineTo(r * 0.6, r * 0.8);
                        sg.lineTo(-r * 0.7, r * 0.7);
                        sg.closePath();
                        sg.endFill();
                    }
                    cache.hasDrawnOnce = true;
                }
                g.visible = true;
                g.position.set(head.x, head.y);
                g.rotation = piece.angle || 0;
                g.scale.set(zScale);
                g.alpha = pieceAlpha;
                if (sg) {
                    sg.visible = dynShadows;
                    sg.position.set(head.x + shadOffX, head.y + shadOffY);
                    sg.rotation = piece.angle || 0;
                    sg.scale.set(shadZScale);
                    sg.alpha = pieceShadAlpha;
                }
                return;
            }

            if (piece.isFlipperRagdoll) {
                if (!cache.hasDrawnOnce) {
                    const fLen = piece.flipperLen || 32;
                    const fW = piece.flipperWidth || 12;
                    const curveSign = (piece.flipperSide === 'left') ? -1 : 1;
                    const isRobo = Boolean(piece.isRobo);
                    const isZombie = Boolean(piece.isZombie);
                    const fillCol = isRobo ? 0x64748b : (isZombie ? 0x166534 : hexToNumber(piece.color, 0x3b82f6));
                    const rimCol = isRobo ? 0x1e293b : (isZombie ? 0x052e16 : 0x0f172a);
                    const drawBlade = (target, isShad) => {
                        target.clear();
                        target.lineStyle(isShad ? 0 : 1.45, rimCol, 1.0);
                        target.beginFill(isShad ? 0x0f172a : fillCol, 1.0);
                        // Swept pectoral hydrofoil blade (origin = severed socket end, tip at +fLen)
                        target.moveTo(-fLen * 0.12, -fW * 0.44);
                        target.quadraticCurveTo(fLen * 0.28, -fW * (0.72 + curveSign * 0.12), fLen * 0.86, curveSign * fW * 0.18);
                        target.quadraticCurveTo(fLen * 0.96, curveSign * fW * 0.34, fLen * 0.80, curveSign * fW * 0.42);
                        target.quadraticCurveTo(fLen * 0.26, fW * (0.64 - curveSign * 0.10), -fLen * 0.12, fW * 0.44);
                        target.closePath();
                        target.endFill();

                        if (!isShad) {
                            // Subtle dorsal highlight or mechanical panel seam
                            if (isRobo) {
                                target.lineStyle(1.0, 0x334155, 0.85);
                                target.moveTo(fLen * 0.12, -fW * 0.38);
                                target.lineTo(fLen * 0.18, fW * 0.34);
                                target.moveTo(fLen * 0.42, -fW * 0.28);
                                target.lineTo(fLen * 0.46, fW * 0.24);
                                target.lineStyle(0);
                                target.beginFill(0x94a3b8, 0.45);
                                target.drawEllipse(fLen * 0.28, -fW * 0.16, fLen * 0.20, fW * 0.14);
                                target.endFill();
                            } else {
                                target.lineStyle(0);
                                target.beginFill(0xffffff, isZombie ? 0.08 : 0.16);
                                target.drawEllipse(fLen * 0.30, -curveSign * fW * 0.14, fLen * 0.28, fW * 0.16);
                                target.endFill();
                            }

                            // Sheared cut-stump cross-section at socket end (-fLen * 0.12)
                            const cx = -fLen * 0.12;
                            if (isRobo) {
                                target.lineStyle(0);
                                target.beginFill(0x18181b, 1.0);
                                target.drawEllipse(cx, 0, Math.max(2.6, fW * 0.26), fW * 0.44);
                                target.endFill();
                                target.lineStyle(1.4, 0xef4444, 0.95);
                                target.moveTo(cx, -fW * 0.18);
                                target.lineTo(cx - 5.2, -fW * 0.28);
                                target.lineStyle(1.3, 0x38bdf8, 0.95);
                                target.moveTo(cx, fW * 0.18);
                                target.lineTo(cx - 4.4, fW * 0.26);
                            } else {
                                target.lineStyle(0);
                                target.beginFill(isZombie ? 0x450a0a : 0x7f1d1d, 1.0);
                                target.drawEllipse(cx, 0, Math.max(2.8, fW * 0.28), fW * 0.44);
                                target.endFill();
                                target.beginFill(0xb91c1c, 0.95);
                                target.drawEllipse(cx, 0, Math.max(1.8, fW * 0.18), fW * 0.28);
                                target.endFill();
                                target.beginFill(isZombie ? 0xd6d3d1 : 0xf1f5f9, 1.0);
                                target.drawCircle(cx - 1.2, 0, Math.max(1.8, fW * 0.19));
                                target.endFill();
                            }
                        }
                    };
                    drawBlade(g, false);
                    if (sg) drawBlade(sg, true);
                    cache.hasDrawnOnce = true;
                }
                g.visible = true;
                g.position.set(head.x, head.y);
                g.rotation = piece.angle || 0;
                g.scale.set(zScale);
                g.alpha = pieceAlpha;
                if (sg) {
                    sg.visible = dynShadows;
                    sg.position.set(head.x + shadOffX, head.y + shadOffY);
                    sg.rotation = piece.angle || 0;
                    sg.scale.set(shadZScale);
                    sg.alpha = pieceShadAlpha;
                }
                return;
            }

            if (piece.isSquidRagdoll) {
                const SquidRendererCls = PixiSquidRenderer || (typeof globalThis !== 'undefined' ? globalThis.PixiSquidRenderer : null);
                if (SquidRendererCls && typeof SquidRendererCls.drawSquidRagdollPiece === 'function') {
                    SquidRendererCls.drawSquidRagdollPiece(g, sg, piece, pieceAlpha, shadOffX, shadOffY, pieceShadAlpha, zScale, dynShadows, shadZScale);
                }
                return;
            }

            if (piece.isCrabRagdoll) {
                if (!cache.hasDrawnOnce) {
                    const col = hexToNumber(piece.crabColor, 0xc2410c);
                    const sz = piece.crabSize || 12;
                    const drawCrab = (target, isShad) => {
                        target.clear();
                        if (piece.isCrabBody) {
                            target.lineStyle(isShad ? 0 : 1.2, 0x0f172a, 1.0);
                            target.beginFill(isShad ? 0x0f172a : col, 1.0);
                            target.drawEllipse(0, 0, sz * 1.35, sz * 0.95);
                            target.endFill();
                            if (!isShad) {
                                target.lineStyle(0);
                                target.beginFill(0x020617, 1.0);
                                target.drawCircle(sz * 0.65, -4.0, 1.8);
                                target.drawCircle(sz * 0.65, 4.0, 1.8);
                                target.endFill();
                            }
                            if (piece.intactLegs) {
                                target.lineStyle(2.2, isShad ? 0x0f172a : col, 1.0);
                                for (let l = 0; l < 6; l++) {
                                    if (!piece.intactLegs[l]) continue;
                                    const side = (l < 3) ? -1 : 1;
                                    const along = ((l % 3) - 1) * 0.45 * sz;
                                    target.moveTo(along, side * sz * 0.62);
                                    target.lineTo(along + 2.0, side * sz * 1.25);
                                }
                            }
                        } else if (piece.isCrabLeg) {
                            target.lineStyle(2.4, isShad ? 0x0f172a : col, 1.0);
                            target.moveTo(-sz * 0.4, 0);
                            target.lineTo(0, -sz * 0.35);
                            target.lineTo(sz * 0.5, sz * 0.25);
                            if (!isShad) {
                                target.lineStyle(0);
                                target.beginFill(0x0f172a, 1.0);
                                target.drawCircle(0, -sz * 0.35, 1.6);
                                target.endFill();
                            }
                        }
                    };
                    drawCrab(g, false);
                    if (sg) drawCrab(sg, true);
                    cache.hasDrawnOnce = true;
                }
                g.visible = true;
                g.position.set(head.x, head.y);
                g.rotation = piece.angle || 0;
                g.scale.set(zScale);
                g.alpha = pieceAlpha;
                if (sg) {
                    sg.visible = dynShadows;
                    sg.position.set(head.x + shadOffX, head.y + shadOffY);
                    sg.rotation = piece.angle || 0;
                    sg.scale.set(shadZScale);
                    sg.alpha = pieceShadAlpha;
                }
                return;
            }

            // Fish ragdoll spine polygon (world-relative to piece.x, piece.y)
            const pal = piece.palette || { head: '#38bdf8', body: '#0284c7', fin: '#0369a1', belly: '#7dd3fc' };
            const nLen = piece.nodes.length;
            const ox = piece.x, oy = piece.y;
            const segAngles = this._fishAnglesScratch;
            const leftPts = this._fishLeftScratch;
            const rightPts = this._fishRightScratch;
            segAngles.length = nLen;
            for (let i = 0; i < nLen; i++) {
                if (i === 0 && nLen > 1) segAngles[i] = Math.atan2(piece.nodes[0].y - piece.nodes[1].y, piece.nodes[0].x - piece.nodes[1].x);
                else if (i > 0) segAngles[i] = Math.atan2(piece.nodes[i - 1].y - piece.nodes[i].y, piece.nodes[i - 1].x - piece.nodes[i].x);
                else segAngles[i] = piece.angle || 0;

                const ang = segAngles[i], nx = -Math.sin(ang), ny = Math.cos(ang), rad = Math.max(3.5, piece.nodes[i].radius || 6);
                if (!leftPts[i]) leftPts[i] = { x: 0, y: 0 };
                if (!rightPts[i]) rightPts[i] = { x: 0, y: 0 };
                leftPts[i].x = (piece.nodes[i].x - ox) - nx * rad; leftPts[i].y = (piece.nodes[i].y - oy) - ny * rad;
                rightPts[i].x = (piece.nodes[i].x - ox) + nx * rad; rightPts[i].y = (piece.nodes[i].y - oy) + ny * rad;
            }

            const bodyHex = hexToNumber(pal.body, 0x0284c7);
            const finHex = hexToNumber(pal.fin, 0x0369a1);
            const traceFish = (target, colHex, strokeHex, lineW) => {
                target.clear();
                target.lineStyle(lineW, strokeHex, 1.0);
                target.beginFill(colHex, 1.0);
                if (piece.hasHead) {
                    const hn = piece.nodes[0], ha = segAngles[0];
                    target.moveTo((hn.x - ox) + Math.cos(ha) * (hn.radius * 1.25), (hn.y - oy) + Math.sin(ha) * (hn.radius * 1.25));
                } else {
                    target.moveTo(leftPts[0].x, leftPts[0].y);
                }
                for (let p = 0; p < nLen; p++) target.lineTo(leftPts[p].x, leftPts[p].y);
                if (piece.hasTail) target.lineTo(piece.nodes[nLen - 1].x - ox, piece.nodes[nLen - 1].y - oy);
                for (let p = nLen - 1; p >= 0; p--) target.lineTo(rightPts[p].x, rightPts[p].y);
                target.closePath();
                target.endFill();
                for (let s = 0; s < nLen; s++) {
                    target.lineStyle(0); target.beginFill(colHex, 1.0);
                    target.drawCircle(piece.nodes[s].x - ox, piece.nodes[s].y - oy, (piece.nodes[s].radius || 6) * 0.94);
                    target.endFill();
                }
            };
            traceFish(g, bodyHex, finHex, 1.3);
            if (pal.belly && nLen >= 2) {
                g.lineStyle(1.4, hexToNumber(pal.belly, 0x7dd3fc), 1.0);
                g.moveTo(piece.nodes[0].x - ox, piece.nodes[0].y - oy);
                for (let s = 1; s < nLen; s++) g.lineTo(piece.nodes[s].x - ox, piece.nodes[s].y - oy);
            }
            if (piece.hasHead) {
                const hn = piece.nodes[0], ha = segAngles[0], hr = hn.radius || 6;
                g.lineStyle(0); g.beginFill(hexToNumber(pal.head, 0x38bdf8), 1.0);
                g.drawCircle(hn.x - ox + Math.cos(ha) * 1.5, hn.y - oy + Math.sin(ha) * 1.5, hr * 0.85); g.endFill();
                g.beginFill(0x0f172a, 1.0);
                g.drawCircle((hn.x - ox) + Math.cos(ha + 0.6) * (hr * 0.55), (hn.y - oy) + Math.sin(ha + 0.6) * (hr * 0.55), 1.4); g.endFill();
            }
            if (piece.hasTail) {
                const tn = piece.nodes[nLen - 1], ta = segAngles[nLen - 1], fl = (tn.radius || 5) * 2.3;
                const tx = tn.x - ox, ty = tn.y - oy;
                g.lineStyle(0); g.beginFill(finHex, 1.0);
                g.moveTo(tx, ty);
                g.lineTo(tx - Math.cos(ta - 0.55) * fl, ty - Math.sin(ta - 0.55) * fl);
                g.lineTo(tx - Math.cos(ta) * (fl * 0.68), ty - Math.sin(ta) * (fl * 0.68));
                g.lineTo(tx - Math.cos(ta + 0.55) * fl, ty - Math.sin(ta + 0.55) * fl);
                g.closePath(); g.endFill();
            }
            const cn = piece.hasHead ? piece.nodes[nLen - 1] : piece.nodes[0];
            g.lineStyle(1.0, 0x991b1b, 1.0); g.beginFill(0xdc2626, 1.0);
            g.drawCircle(cn.x - ox, cn.y - oy, (cn.radius || 5) * 0.72); g.endFill();
            g.visible = true; g.position.set(ox, oy); g.rotation = 0; g.scale.set(zScale); g.alpha = pieceAlpha;

            if (sg) {
                traceFish(sg, 0x0f172a, 0x0f172a, 0);
                sg.visible = dynShadows; sg.position.set(ox + shadOffX, oy + shadOffY); sg.rotation = 0; sg.scale.set(shadZScale); sg.alpha = pieceShadAlpha;
            }
        }

        _drawHeadHud(piece, headX, headY) {
            if (!this.hudGraphics || !piece.hasHead || piece.isFishRagdoll || piece.isCrabRagdoll || piece.isSquidRagdoll || piece.isMineralFragment || piece.isEquipmentDebris || piece.hasBurstIntoOrbs) return;
            if (!piece.maxCharges || piece.maxCharges <= 0) return;
            const hg = this.hudGraphics;
            if (piece.isRobo) {
                const posX = headX + 36, tankW = 12, tankH = 44, startY = headY - tankH / 2;
                const ratio = Math.max(0, Math.min(1.0, (typeof piece.fuel === 'number' ? piece.fuel : ((piece.chargeMeter || 0) / piece.maxCharges) * 100) / (piece.maxFuel || 100)));
                hg.lineStyle(1.4, 0x1e293b, 0.90);
                hg.beginFill(0x0f172a, 0.80);
                hg.drawRoundedRect(posX, startY, tankW, tankH, 4);
                hg.endFill();
                if (ratio > 0.005) {
                    const innerH = (tankH - 8) * ratio;
                    hg.lineStyle(0);
                    hg.beginFill(ratio > 0.30 ? 0xf97316 : 0xef4444, 0.90);
                    hg.drawRoundedRect(posX + 1.5, startY + tankH - 4 - innerH, tankW - 3, innerH, 2);
                    hg.endFill();
                }
                return;
            }
            // Non-robo corpses do not render dash squares
        }

        static computeSinkTransform(piece, corpseAlpha = 1.0, out = null) {
            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            const dst = out || {
                sinkProgress: 1,
                floorDepth: 0,
                depthRatio: 0,
                groundProgress: 0,
                darken: 1,
                darkenTint: 0xffffff,
                blurAmount: 0,
                warpStrength: 0,
                zScale: 1,
                shadZScale: 1,
                offX: 8,
                offY: 10.5,
                pieceShadAlpha: 0.37
            };

            let floorDepth;
            if (piece && piece.floorDepth !== undefined) {
                floorDepth = Math.max(0, Math.min(groundDepth, piece.floorDepth));
            } else if (piece && piece.sinkElevation !== undefined) {
                floorDepth = Math.max(0, Math.min(groundDepth, (1.0 - piece.sinkElevation) * groundDepth));
            } else {
                const lifeFallback = (typeof ragdollLifetimeSetting !== 'undefined' ? ragdollLifetimeSetting : 1.0);
                const legacyElev = (piece && lifeFallback > 0) ? (piece.life / lifeFallback) : 1.0;
                floorDepth = Math.max(0, Math.min(groundDepth, (1.0 - legacyElev) * groundDepth));
            }

            // Optical shader attenuation ratio (0.0 at play plane, 0.40 on seabed matching floor & decals)
            const depthRatio = floorDepth * 0.01;
            // Shadow/scale settling progress (0.0 at play plane, 1.0 on seabed at floorDepth = 40)
            const groundProgress = floorDepth / groundDepth;
            const sinkProgress = 1.0 - groundProgress;
            const zLowerRatio = 1.0 - Math.pow(sinkProgress, 1.25);
            const zScale = 1.0 - 0.15 * zLowerRatio;

            const floorOffsetRatio = 0.24;
            const currentElev = floorOffsetRatio + (1.0 - floorOffsetRatio) * Math.pow(sinkProgress, 1.3);
            const offX = 8.0 * currentElev;
            const offY = 10.5 * currentElev;
            const fadeAlpha = ((piece && piece.isDematerializing) ? Math.max(0, piece.dematerializeTimer / piece.dematerializeDuration) : 1.0) * corpseAlpha;
            const contactDarken = 1.0 + groundProgress * 0.35;
            const gOpacity = (typeof globalShadowOpacity !== 'undefined' ? globalShadowOpacity : 0.45);
            const pieceShadAlpha = Math.max(0.02, Math.min(0.60, gOpacity * 0.82 * contactDarken * fadeAlpha));
            const shadZScale = zScale * (1.0 + 0.022 * sinkProgress);

            const darken = 1.0 - 0.18 * depthRatio;
            const r = Math.min(255, Math.max(0, Math.round(255 * darken * (1.0 - 0.04 * depthRatio))));
            const g = Math.min(255, Math.max(0, Math.round(255 * darken * (1.0 - 0.01 * depthRatio))));
            const b = Math.min(255, Math.max(0, Math.round(255 * darken * Math.min(1.0, 1.0 + 0.03 * depthRatio))));

            dst.floorDepth = floorDepth;
            dst.depthRatio = depthRatio;
            dst.groundProgress = groundProgress;
            dst.sinkProgress = sinkProgress;
            dst.darken = darken;
            dst.darkenTint = (r << 16) | (g << 8) | b;
            dst.blurAmount = depthRatio * 0.42;
            dst.warpStrength = depthRatio * 0.65;
            dst.zScale = zScale;
            dst.shadZScale = shadZScale;
            dst.offX = offX;
            dst.offY = offY;
            dst.pieceShadAlpha = pieceShadAlpha;
            return dst;
        }

        updateRagdolls(camera, width, height, piecesList = null) {
            if (this.dazeGraphics) this.dazeGraphics.clear();
            if (this.hudGraphics) this.hudGraphics.clear();
            const list = piecesList || (typeof ragdollPieces !== 'undefined' ? ragdollPieces : null);
            if (!list) return;
            const pad = 240;
            const viewL = camera.x - pad;
            const viewR = camera.x + width + pad;
            const viewT = camera.y - pad;
            const viewB = camera.y + height + pad;

            const dazeEnabled = (typeof dazedStarIconEnabled === 'undefined' || dazedStarIconEnabled);
            const orbTime = Date.now() * 0.005;
            const nowSec = (typeof performance !== 'undefined' && performance.now ? performance.now() * 0.001 : Date.now() * 0.001);
            const warpStrengthCfg = (typeof waterWarpStrength !== 'undefined') ? waterWarpStrength : 0.50;
            const warpSpeedCfg = (typeof waterWarpSpeed !== 'undefined') ? waterWarpSpeed : 1.0;
            const warpFreqCfg = (typeof waterWarpFrequency !== 'undefined') ? waterWarpFrequency : 1.0;
            const viewScale = this._hasViewTransform ? this._viewScale : 1.0;
            const viewX = this._hasViewTransform ? this._viewX : -(camera ? camera.x : 0);
            const viewY = this._hasViewTransform ? this._viewY : -(camera ? camera.y : 0);
            const DepthFilterCls = (typeof FloorDepthFilter === 'function')
                ? FloorDepthFilter
                : ((typeof globalThis !== 'undefined' && typeof globalThis.FloorDepthFilter === 'function') ? globalThis.FloorDepthFilter : null);
            let hasDazeStarsDrawn = false;

            const seenPieces = this._seenPieces;
            seenPieces.clear();

            for (let i = 0; i < list.length; i++) {
                const piece = list[i];
                if ((piece.life <= 0 && !piece.isDematerializing && !piece.isSwimmingToWall) || !piece.nodes || piece.nodes.length === 0) continue;
                seenPieces.add(piece);

                const isVisible = (piece.x >= viewL && piece.x <= viewR && piece.y >= viewT && piece.y <= viewB);

                let cache = this.activeRagdollCaches.get(piece);
                if (!cache) {
                    cache = {
                        boxSize: calculateRagdollBoxSize(piece),
                        nativeGroup: null,
                        gfx: null,
                        shadowGfx: null,
                        hasDrawnOnce: false,
                        isSettled: false
                    };
                    this.activeRagdollCaches.set(piece, cache);
                }

                if (!isVisible || piece.hasBurstIntoOrbs) {
                    if (cache.gfx) cache.gfx.visible = false;
                    if (cache.shadowGfx) cache.shadowGfx.visible = false;
                    if (this.meshRenderer) this.meshRenderer.hideNativeWhale(cache);
                    continue;
                }

                const headNode = piece.nodes[0] || piece;
                const corpseAlpha = (piece.corpseAlpha !== undefined) ? Math.max(0, Math.min(1.0, piece.corpseAlpha)) : 1.0;
                const sinkT = PixiRagdollManager.computeSinkTransform(piece, corpseAlpha, this._sinkTransformScratch);
                const zScale = sinkT.zScale;
                const offX = sinkT.offX;
                const offY = sinkT.offY;
                const pieceShadAlpha = sinkT.pieceShadAlpha;
                const shadZScale = sinkT.shadZScale;

                const isSimplePiece = Boolean(piece.isMineralFragment || piece.isEquipmentDebris || piece.isFlipperRagdoll || piece.isFishRagdoll || piece.isCrabRagdoll || piece.isSquidRagdoll);
                let targetDisplay = null;

                if (isSimplePiece) {
                    this._drawSimpleVectorPiece(cache, piece, corpseAlpha, offX, offY, pieceShadAlpha, zScale, shadZScale);
                    targetDisplay = cache.gfx;
                } else if (this.meshRenderer && this.ragdollLayer) {
                    piece._isRagdollPiece = true;
                    piece.corpseAlpha = corpseAlpha;
                    const ok = this.meshRenderer.syncNativeWhale(
                        cache, piece, this.ragdollLayer, this.shadowLayer,
                        zScale, offX, offY, pieceShadAlpha, shadZScale,
                        false, false
                    );
                    if (ok && cache.nativeGroup && cache.nativeGroup.container) {
                        cache.nativeGroup.container.alpha = corpseAlpha;
                        targetDisplay = cache.nativeGroup.container;
                    }
                }

                // Pure WebGL GLSL Shaders (scoped tight filterArea per AGENTS.md FBO scissoring rule)
                if (targetDisplay) {
                    if (piece.isDematerializing && this.xpDissolveFilter) {
                        const p = Math.max(0, Math.min(1.0, 1.0 - (piece.dematerializeTimer / piece.dematerializeDuration)));
                        let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
                        const padFbo = (piece.baseWidth || 28) * 2.5 + 48;
                        for (let ni = 0; ni < piece.nodes.length; ni++) {
                            const nd = piece.nodes[ni];
                            if (nd.x < minX) minX = nd.x;
                            if (nd.y < minY) minY = nd.y;
                            if (nd.x > maxX) maxX = nd.x;
                            if (nd.y > maxY) maxY = nd.y;
                        }
                        const sx = Math.max(0, Math.floor(((minX - padFbo) * viewScale + viewX)));
                        const sy = Math.max(0, Math.floor(((minY - padFbo) * viewScale + viewY)));
                        const sr = Math.min(width, Math.ceil(((maxX + padFbo) * viewScale + viewX)));
                        const sb = Math.min(height, Math.ceil(((maxY + padFbo) * viewScale + viewY)));
                        const sw = Math.max(16, sr - sx);
                        const sh = Math.max(16, sb - sy);

                        this.xpDissolveFilter.uniforms.uTime = nowSec;
                        this.xpDissolveFilter.uniforms.uPulsePhase = piece.dematerializePulsePhase || 0;
                        this.xpDissolveFilter.uniforms.uProgress = p;
                        this._xpResVec[0] = sw;
                        this._xpResVec[1] = sh;
                        this.xpDissolveFilter.uniforms.uResolution = this._xpResVec;
                        if (typeof PIXI !== 'undefined' && PIXI.Rectangle) {
                            if (!cache._xpFilterRect) cache._xpFilterRect = new PIXI.Rectangle(sx, sy, sw, sh);
                            else {
                                cache._xpFilterRect.x = sx;
                                cache._xpFilterRect.y = sy;
                                cache._xpFilterRect.width = sw;
                                cache._xpFilterRect.height = sh;
                            }
                            targetDisplay.filterArea = cache._xpFilterRect;
                        } else if (this._xpFilterRect) {
                            this._xpFilterRect.x = sx;
                            this._xpFilterRect.y = sy;
                            this._xpFilterRect.width = sw;
                            this._xpFilterRect.height = sh;
                            targetDisplay.filterArea = this._xpFilterRect;
                        }
                        if (targetDisplay.filters !== this._xpFilterArray) {
                            targetDisplay.filters = this._xpFilterArray;
                        }
                        if (isSimplePiece && cache.gfx && cache.gfx.tint !== undefined) {
                            cache.gfx.tint = 0xffffff;
                        }
                    } else if (sinkT.depthRatio > 0.005) {
                        const depthBucket = (DepthFilterCls && typeof DepthFilterCls.getSharedBucket === 'function')
                            ? DepthFilterCls.getSharedBucket(sinkT.floorDepth, nowSec, warpStrengthCfg, warpSpeedCfg, warpFreqCfg, width, height)
                            : null;
                        if (depthBucket && depthBucket.filterArray && typeof PIXI !== 'undefined' && PIXI.Rectangle) {
                            let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
                            const padFbo = (piece.baseWidth || 28) * 1.8 + (piece.hasTusk === false ? 0 : (piece.tuskLength || 0)) * 0.5 + 24;
                            for (let ni = 0; ni < piece.nodes.length; ni++) {
                                const nd = piece.nodes[ni];
                                if (nd.x < minX) minX = nd.x;
                                if (nd.y < minY) minY = nd.y;
                                if (nd.x > maxX) maxX = nd.x;
                                if (nd.y > maxY) maxY = nd.y;
                            }
                            const sx = Math.max(0, Math.floor(((minX - padFbo) * viewScale + viewX)));
                            const sy = Math.max(0, Math.floor(((minY - padFbo) * viewScale + viewY)));
                            const sr = Math.min(width, Math.ceil(((maxX + padFbo) * viewScale + viewX)));
                            const sb = Math.min(height, Math.ceil(((maxY + padFbo) * viewScale + viewY)));
                            const sw = Math.max(16, sr - sx);
                            const sh = Math.max(16, sb - sy);
                            if (!cache._depthFilterRect) cache._depthFilterRect = new PIXI.Rectangle(sx, sy, sw, sh);
                            else {
                                cache._depthFilterRect.x = sx;
                                cache._depthFilterRect.y = sy;
                                cache._depthFilterRect.width = sw;
                                cache._depthFilterRect.height = sh;
                            }
                            targetDisplay.filterArea = cache._depthFilterRect;
                            if (targetDisplay.filters !== depthBucket.filterArray) {
                                targetDisplay.filters = depthBucket.filterArray;
                            }
                            if (isSimplePiece && cache.gfx && cache.gfx.tint !== undefined) {
                                cache.gfx.tint = 0xffffff; // Darkening handled by FloorDepthFilter shader
                            }
                        } else {
                            if (targetDisplay.filters) {
                                targetDisplay.filters = null;
                                targetDisplay.filterArea = null;
                            }
                            if (isSimplePiece && cache.gfx && cache.gfx.tint !== undefined) {
                                cache.gfx.tint = sinkT.darkenTint;
                            }
                        }
                    } else {
                        if (targetDisplay.filters) {
                            targetDisplay.filters = null;
                            targetDisplay.filterArea = null;
                        }
                        if (isSimplePiece && cache.gfx && cache.gfx.tint !== undefined) {
                            cache.gfx.tint = 0xffffff;
                        }
                    }
                }

                this._drawHeadHud(piece, headNode.x, headNode.y);

                if (dazeEnabled && piece.hasPermanentDaze && piece.hasHead && !piece.isMothership && this.dazeGraphics && corpseAlpha > 0.01) {
                    const headX = headNode.x;
                    const headY = headNode.y;
                    this.dazeGraphics.lineStyle(1.0, 0xca8a04, corpseAlpha);
                    this.dazeGraphics.beginFill(0xfde047, corpseAlpha);
                    for (let st = 0; st < 3; st++) {
                        const starAng = orbTime + (st * Math.PI * 2 / 3);
                        const starX = headX + Math.cos(starAng) * 26;
                        const starY = headY + Math.sin(starAng) * 14 - 15;
                        this.dazeGraphics.drawCircle(starX, starY, 3.5);
                    }
                    this.dazeGraphics.endFill();
                    hasDazeStarsDrawn = true;
                }
            }

            if (hasDazeStarsDrawn && this.dazeGraphics && this.ragdollLayer && this.ragdollLayer.children && typeof this.ragdollLayer.setChildIndex === 'function') {
                const topIdx = this.ragdollLayer.children.length - 1;
                if (this.ragdollLayer.children[topIdx] !== this.dazeGraphics) {
                    this.ragdollLayer.setChildIndex(this.dazeGraphics, topIdx);
                }
            }

            // Cleanup expired ragdolls (Zero-allocation reusable callback)
            const ragdollPrune = this._pruneScratch;
            ragdollPrune.length = 0;
            this.activeRagdollCaches.forEach(this._pruneRagdollCb);
            for (let i = 0; i < ragdollPrune.length; i++) {
                const piece = ragdollPrune[i];
                const cache = this.activeRagdollCaches.get(piece);
                if (cache) {
                    if (cache.gfx) {
                        if (this.ragdollLayer && typeof this.ragdollLayer.removeChild === 'function') this.ragdollLayer.removeChild(cache.gfx);
                        if (typeof cache.gfx.destroy === 'function') cache.gfx.destroy({ children: true });
                    }
                    if (cache.shadowGfx) {
                        if (this.shadowLayer && typeof this.shadowLayer.removeChild === 'function') this.shadowLayer.removeChild(cache.shadowGfx);
                        if (typeof cache.shadowGfx.destroy === 'function') cache.shadowGfx.destroy({ children: true });
                    }
                    if (cache.nativeGroup && this.meshRenderer) {
                        this.meshRenderer.destroyNativeWhale(cache, this.ragdollLayer, this.shadowLayer);
                    }
                    this.activeRagdollCaches.delete(piece);
                }
            }
        }

        renderRagdollShadow(ctx, piece) {
            const sinkT = PixiRagdollManager.computeSinkTransform(piece, 1.0, this._sinkTransformScratch);
            const offX = sinkT.offX;
            const offY = sinkT.offY;
            const pieceShadAlpha = sinkT.pieceShadAlpha;
            const pieceShadColor = `rgba(15, 23, 42, ${pieceShadAlpha})`;

            this._tempShadowNodes.length = piece.nodes.length;
            for (let nIdx = 0; nIdx < piece.nodes.length; nIdx++) {
                const n = piece.nodes[nIdx];
                if (!this._tempShadowNodes[nIdx]) this._tempShadowNodes[nIdx] = { x: 0, y: 0, radius: 0, angle: 0 };
                this._tempShadowNodes[nIdx].x = n.x + offX;
                this._tempShadowNodes[nIdx].y = n.y + offY;
                this._tempShadowNodes[nIdx].radius = n.radius;
                this._tempShadowNodes[nIdx].angle = n.angle;
            }

            if (piece.hasFins && !piece.isMothership && piece.nodes.length >= 2 && (typeof finsEnabled === 'undefined' || finsEnabled)) {
                const rawFinIdx = piece.finNodeIndex !== undefined ? piece.finNodeIndex : (piece.hasHead ? ((typeof finSegmentIndex !== 'undefined') ? finSegmentIndex : 2) : 1);
                if (rawFinIdx >= 0 && rawFinIdx < piece.nodes.length && typeof drawNarwhalPectoralFins === 'function') {
                    drawNarwhalPectoralFins(ctx, this._tempShadowNodes, piece.nodes[0].angle !== undefined ? piece.nodes[0].angle : piece.angle, piece.baseWidth, pieceShadColor, 1.48, 1.48, { isShadow: true, nodeIndex: rawFinIdx });
                }
            }

            if (typeof drawNarwhalSilhouette === 'function') {
                drawNarwhalSilhouette(ctx, this._tempShadowNodes, pieceShadColor, {
                    hasHead: piece.hasHead,
                    hasTail: piece.hasTail,
                    facingAngle: piece.nodes[0].angle !== undefined ? piece.nodes[0].angle : piece.angle,
                    isShadow: true
                });
            }

            if (piece.hasHead && !piece.isMothership && piece.hasTusk !== false && piece.tuskLength > 0 && piece.nodes.length >= 1) {
                const head = this._tempShadowNodes[0];
                const facing = piece.nodes[0].angle !== undefined ? piece.nodes[0].angle : piece.angle;
                const snoutDist = head.radius * 0.85;
                const rootX = head.x + Math.cos(facing) * snoutDist;
                const rootY = head.y + Math.sin(facing) * snoutDist;
                const tipX = rootX + Math.cos(facing) * piece.tuskLength;
                const tipY = rootY + Math.sin(facing) * piece.tuskLength;
                ctx.strokeStyle = pieceShadColor;
                ctx.lineWidth = piece.baseWidth * 0.28;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(rootX, rootY);
                ctx.lineTo(tipX, tipY);
                ctx.stroke();
            }
        }

        destroy() {
            if (this.dazeGraphics) {
                if (this.ragdollLayer && typeof this.ragdollLayer.removeChild === 'function') this.ragdollLayer.removeChild(this.dazeGraphics);
                if (typeof this.dazeGraphics.destroy === 'function') this.dazeGraphics.destroy();
                this.dazeGraphics = null;
            }
            if (this.hudGraphics) {
                if (this.ragdollLayer && typeof this.ragdollLayer.removeChild === 'function') this.ragdollLayer.removeChild(this.hudGraphics);
                if (typeof this.hudGraphics.destroy === 'function') this.hudGraphics.destroy();
                this.hudGraphics = null;
            }
            for (const cache of this.activeRagdollCaches.values()) {
                if (cache.gfx) {
                    if (this.ragdollLayer && typeof this.ragdollLayer.removeChild === 'function') this.ragdollLayer.removeChild(cache.gfx);
                    if (typeof cache.gfx.destroy === 'function') cache.gfx.destroy({ children: true });
                }
                if (cache.shadowGfx) {
                    if (this.shadowLayer && typeof this.shadowLayer.removeChild === 'function') this.shadowLayer.removeChild(cache.shadowGfx);
                    if (typeof cache.shadowGfx.destroy === 'function') cache.shadowGfx.destroy({ children: true });
                }
                if (cache.nativeGroup && this.meshRenderer) {
                    this.meshRenderer.destroyNativeWhale(cache, this.ragdollLayer, this.shadowLayer);
                }
            }
            this.activeRagdollCaches.clear();
            this.xpDissolveFilter = null;
            this._xpFilterArray = null;
        }
    }

    PixiRagdollManager.calculateRagdollBoxSize = calculateRagdollBoxSize;
    return PixiRagdollManager;
}));
