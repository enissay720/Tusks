/**
 * js/pixi/pixi_particle_streamer.js
 * Manages GPU ParticleContainer batching, pre-baked atlas textures, and zero-allocation sprite streaming:
 * - Blood droplet smears and dots (4,000 capacity GPU container)
 * - Cavitation bubbles and pop burst shockwaves (2,000 capacity GPU container)
 * - Benthic sediment silt disturbances (coarse grain, vortex eddy, clump, fine cloud - 1,500 capacity GPU container)
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./pixi_utils'], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./pixi_utils'));
    } else {
        root.PixiParticleStreamer = factory(root.PixiUtils);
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

    const INK_CLOUD_FRAGMENT_SHADER = `
        precision highp float;
        varying vec2 vTextureCoord;
        uniform sampler2D uSampler;
        uniform sampler2D uNoiseSampler;
        uniform vec4 inputSize;
        uniform vec4 outputFrame;
        uniform vec2 uWorldOffset;
        uniform float uWorldScale;
        uniform float uTime;

        void main(void) {
            vec2 screenPx = vTextureCoord * inputSize.xy + outputFrame.xy;
            vec2 worldPx = (screenPx - uWorldOffset) / max(0.001, uWorldScale);

            // Subtle watery ripple along cartoon cloud contours without blurring silhouettes together
            vec2 uv1 = worldPx * 0.0055 + vec2(uTime * 0.030, -uTime * 0.022);
            vec2 uv2 = worldPx * 0.0110 - vec2(uTime * 0.042, uTime * 0.028);
            vec4 n1 = texture2D(uNoiseSampler, uv1);
            vec4 n2 = texture2D(uNoiseSampler, uv2);

            vec2 warpPx = vec2(n1.a - 0.36, n2.a - 0.36) * 1.8 * uWorldScale;
            vec2 maxUv = max(vec2(0.002), outputFrame.zw * inputSize.zw - vec2(0.001));
            vec2 warpedUv = clamp(vTextureCoord + warpPx * inputSize.zw, vec2(0.001), maxUv);

            vec4 col = texture2D(uSampler, warpedUv);
            if (col.a < 0.004) {
                gl_FragColor = vec4(0.0);
                return;
            }

            float fbm = clamp(n1.r * 0.6 + n2.r * 0.4, 0.0, 1.0);
            vec3 sheen = vec3(0.032, 0.012, 0.068) * fbm * col.a;
            gl_FragColor = vec4(clamp(col.rgb + sheen, 0.0, col.a), col.a);
        }
    `;

    const _CARTOON_INK_CLOUD_SPECS = [
        {
            lobes: [
                { dx: 0, dy: 0, r: 22 },
                { dx: -18, dy: -8, r: 17 },
                { dx: 6, dy: -19, r: 18 },
                { dx: 22, dy: -3, r: 16 },
                { dx: 13, dy: 16, r: 17 },
                { dx: -13, dy: 15, r: 16 },
                { dx: -25, dy: 5, r: 13 }
            ],
            creases: [
                { x1: -10, y1: -8, cx: -2, y2: -5, x2: 7, cy: -13 },
                { x1: 4, y1: 6, cx: 12, y2: 3, x2: 18, cy: 11 }
            ]
        },
        {
            lobes: [
                { dx: 0, dy: 0, r: 21 },
                { dx: -20, dy: -4, r: 16 },
                { dx: -5, dy: -20, r: 17 },
                { dx: 17, dy: -13, r: 16 },
                { dx: 24, dy: 7, r: 15 },
                { dx: 4, dy: 19, r: 17 },
                { dx: -16, dy: 14, r: 15 }
            ],
            creases: [
                { x1: -12, y1: 4, cx: -4, y2: 11, x2: 5, cy: 2 },
                { x1: 2, y1: -11, cx: 10, y2: -15, x2: 17, cy: -6 }
            ]
        },
        {
            lobes: [
                { dx: 0, dy: 0, r: 22 },
                { dx: -16, dy: -13, r: 16 },
                { dx: 10, dy: -17, r: 17 },
                { dx: 24, dy: 1, r: 15 },
                { dx: 12, dy: 17, r: 16 },
                { dx: -11, dy: 18, r: 15 },
                { dx: -24, dy: 4, r: 15 }
            ],
            creases: [
                { x1: -14, y1: -2, cx: -5, y2: -9, x2: 3, cy: -1 },
                { x1: -3, y1: 9, cx: 6, y2: 15, x2: 14, cy: 7 }
            ]
        }
    ];

    class PixiParticleStreamer {
        constructor(particleLayer, fxLayer, graphicsNodes = {}, dpr = 1) {
            this.particleLayer = particleLayer;
            this.fxLayer = fxLayer;
            this.dpr = dpr;

            // Fallback vector graphics nodes
            this.bloodGraphics = graphicsNodes.bloodGraphics || null;
            this.bubbleGraphics = graphicsNodes.bubbleGraphics || null;
            this.siltGraphics = graphicsNodes.siltGraphics || null;
            this.inkGraphics = graphicsNodes.inkGraphics || null;

            // GPU Particle Containers & Pools
            this.bloodContainer = null;
            this.bubbleContainer = null;
            this.siltContainer = null;
            this.inkContainer = null;
            this.bloodSprites = [];
            this.bubbleSprites = [];
            this.siltSprites = [];
            this.inkSprites = [];
            this._lastBloodActiveCount = 0;
            this._lastBubbleActiveCount = 0;
            this._lastSiltActiveCount = 0;
            this._lastInkActiveCount = 0;

            // Pre-baked Atlas Textures & Ink Shader Resources
            this.bloodSmearTexture = null;
            this.bloodDotTexture = null;
            this.bubbleTexture = null;
            this.bubblePopTexture = null;
            this.siltCoarseTexture = null;
            this.siltVortexTexture = null;
            this.siltClumpTexture = null;
            this.siltCloudTexture = null;
            this.inkCloudTexture = null;
            this.inkCloudTextures = null;
            this.inkStreakTexture = null;
            this.inkNoiseTexture = null;
            this.inkCloudFilter = null;
            this._inkFilterArray = null;
            this._inkFilterRect = (typeof PIXI !== 'undefined' && PIXI.Rectangle) ? new PIXI.Rectangle(0, 0, 0, 0) : null;
            this._inkWorldOffset = new Float32Array([0, 0]);

            this.initGPUParticles();
        }

        setDpr(dpr) {
            this.dpr = dpr;
        }

        initGPUParticles() {
            if (typeof PIXI === 'undefined' || !this.particleLayer || !this.fxLayer) return;

            try {
                this.bakeTextures();

                // 1. Blood Droplet ParticleContainer (4,000 capacity, GPU-batched transforms & tints)
                if (typeof PIXI.ParticleContainer === 'function') {
                    this.bloodContainer = new PIXI.ParticleContainer(4000, {
                        position: true,
                        scale: true,
                        rotation: true,
                        alpha: true,
                        tint: true
                    });
                    this.particleLayer.addChild(this.bloodContainer);

                    // 2. Bubble ParticleContainer (2,000 capacity)
                    this.bubbleContainer = new PIXI.ParticleContainer(2000, {
                        position: true,
                        scale: true,
                        rotation: true,
                        alpha: true,
                        tint: true
                    });
                    this.fxLayer.addChild(this.bubbleContainer);

                    // 3. Silt ParticleContainer (1,500 capacity, GPU-batched benthic sediment)
                    this.siltContainer = new PIXI.ParticleContainer(1500, {
                        position: true,
                        scale: true,
                        rotation: true,
                        alpha: true,
                        tint: true
                    });
                    this.particleLayer.addChild(this.siltContainer);
                }

                // 4. Ink Cloud Plume Container (supports tight-scissored domain-warped shader + sprite fallback)
                if (typeof PIXI.Container === 'function') {
                    this.inkContainer = new PIXI.Container();
                    this.particleLayer.addChild(this.inkContainer);
                }

                if (typeof PIXI.Filter === 'function' && this.inkNoiseTexture) {
                    this.inkCloudFilter = new PIXI.Filter(null, INK_CLOUD_FRAGMENT_SHADER, {
                        uNoiseSampler: this.inkNoiseTexture,
                        uWorldOffset: this._inkWorldOffset,
                        uWorldScale: 1.0,
                        uTime: 0.0
                    });
                    this._inkFilterArray = [this.inkCloudFilter];
                }
            } catch (err) {
                console.warn('[PixiParticleStreamer] ParticleContainer initialization fallback:', err);
                this.bloodContainer = null;
                this.bubbleContainer = null;
                this.siltContainer = null;
            }
        }

        bakeTextures() {
            if (typeof PIXI === 'undefined' || !PIXI.Graphics) return;

            const utils = (typeof PixiUtils !== 'undefined' && PixiUtils) ? PixiUtils : (typeof root !== 'undefined' ? root.PixiUtils : null);
            const fallbackWhite = (utils && typeof utils.getFallbackWhiteTexture === 'function') ? utils.getFallbackWhiteTexture() : (PIXI.Texture ? PIXI.Texture.WHITE : null);
            const renderer = (utils && typeof utils.getRenderer === 'function') ? utils.getRenderer() : null;

            this.inkCloudTexture = (utils && typeof utils.createRadialTexture === 'function')
                ? utils.createRadialTexture(128, [[0, 18, 8, 42, 0.96], [0.55, 16, 8, 38, 0.88], [0.85, 12, 6, 30, 0.35], [1, 10, 4, 24, 0]])
                : fallbackWhite;
            this.inkCloudTextures = [this.inkCloudTexture, this.inkCloudTexture, this.inkCloudTexture];
            this.inkStreakTexture = this.inkCloudTexture;
            this.inkNoiseTexture = (utils && typeof utils.createSimplexNoiseTexture === 'function')
                ? utils.createSimplexNoiseTexture(128, {
                    scale: 2.0,
                    octaves: 3,
                    lightRgb: [255, 255, 255],
                    darkRgb: [25, 25, 25],
                    alpha: 1.0,
                    seed: 7331
                })
                : fallbackWhite;

            if (!renderer || typeof renderer.render !== 'function' || !PIXI.RenderTexture || !PIXI.Container) {
                this.bloodSmearTexture = fallbackWhite;
                this.bloodDotTexture = fallbackWhite;
                this.bubbleTexture = fallbackWhite;
                this.bubblePopTexture = fallbackWhite;
                this.siltCoarseTexture = fallbackWhite;
                this.siltVortexTexture = (utils && typeof utils.createRadialTexture === 'function')
                    ? utils.createRadialTexture(128, [[0, 255, 255, 255, 0.75], [0.5, 255, 255, 255, 0.35], [1, 255, 255, 255, 0]])
                    : fallbackWhite;
                this.siltClumpTexture = (utils && typeof utils.createRadialTexture === 'function')
                    ? utils.createRadialTexture(128, [[0, 255, 255, 255, 0.95], [0.45, 255, 255, 255, 0.65], [0.8, 255, 255, 255, 0.25], [1, 255, 255, 255, 0]])
                    : fallbackWhite;
                this.siltCloudTexture = (utils && typeof utils.createRadialTexture === 'function')
                    ? utils.createRadialTexture(128, [[0, 255, 255, 255, 0.70], [0.5, 255, 255, 255, 0.30], [1, 255, 255, 255, 0]])
                    : fallbackWhite;
                return;
            }

            // A. Blood Atlas Texture (128x64: Smear + Dot via PIXI.Graphics -> RenderTexture)
            const bloodG = new PIXI.Graphics();
            bloodG.beginFill(0xffffff, 1.0);
            bloodG.arc(16, 16, 12, Math.PI * 0.5, Math.PI * 1.5, false);
            bloodG.lineTo(58, 16);
            bloodG.closePath();
            bloodG.endFill();
            bloodG.beginFill(0xffffff, 1.0);
            bloodG.drawCircle(80, 16, 14);
            bloodG.endFill();
            const bloodBase = PIXI.RenderTexture.create({ width: 128, height: 64, resolution: 1 });
            renderer.render(bloodG, { renderTexture: bloodBase, clear: true });
            bloodG.destroy();
            this.bloodSmearTexture = new PIXI.Texture(bloodBase.baseTexture, new PIXI.Rectangle(0, 0, 64, 32));
            this.bloodDotTexture = new PIXI.Texture(bloodBase.baseTexture, new PIXI.Rectangle(64, 0, 32, 32));

            // B. Bubble Atlas Texture (128x64: Normal Bubble + Cavitation Burst)
            const bubG = new PIXI.Graphics();
            bubG.beginFill(0x38bdf8, 0.16);
            bubG.drawCircle(32, 32, 28);
            bubG.endFill();
            bubG.lineStyle(3.2, 0x7dd3fc, 0.90);
            bubG.drawCircle(32, 32, 27);
            bubG.lineStyle(1.8, 0xe0f2fe, 0.55);
            bubG.drawCircle(32, 32, 23);
            bubG.lineStyle(0);
            bubG.beginFill(0xffffff, 0.95);
            bubG.drawCircle(22, 22, 7.5);
            bubG.endFill();
            bubG.beginFill(0xbae6fd, 0.55);
            bubG.drawCircle(41, 41, 4.2);
            bubG.endFill();

            bubG.lineStyle(3.5, 0xbae6fd, 0.95);
            bubG.drawCircle(96, 32, 27);
            bubG.lineStyle(0);
            bubG.beginFill(0xffffff, 0.45);
            bubG.drawCircle(96, 32, 16);
            bubG.endFill();

            const bubBase = PIXI.RenderTexture.create({ width: 128, height: 64, resolution: 1 });
            renderer.render(bubG, { renderTexture: bubBase, clear: true });
            bubG.destroy();
            this.bubbleTexture = new PIXI.Texture(bubBase.baseTexture, new PIXI.Rectangle(0, 0, 64, 64));
            this.bubblePopTexture = new PIXI.Texture(bubBase.baseTexture, new PIXI.Rectangle(64, 0, 64, 64));

            // C. Silt Atlas Texture (256x256 containing 4 benthic archetypes via RenderTexture + RGBA buffers)
            const siltContainer = new PIXI.Container();
            const coarseG = new PIXI.Graphics();
            coarseG.beginFill(0xffffff, 1.0);
            const coarseGrains = [
                { x: 64, y: 64, r: 9 }, { x: 44, y: 52, r: 7 }, { x: 84, y: 54, r: 8 },
                { x: 48, y: 80, r: 7.5 }, { x: 78, y: 78, r: 8.5 }, { x: 62, y: 38, r: 6 }
            ];
            for (let g = 0; g < coarseGrains.length; g++) coarseG.drawCircle(coarseGrains[g].x, coarseGrains[g].y, coarseGrains[g].r);
            coarseG.endFill();
            siltContainer.addChild(coarseG);

            const radialV = utils.createRadialTexture(128, [[0, 255, 255, 255, 0.75], [0.5, 255, 255, 255, 0.35], [1, 255, 255, 255, 0]]);
            const spV = new PIXI.Sprite(radialV); spV.position.set(128, 0);
            const arcV = new PIXI.Graphics();
            arcV.lineStyle(4.2, 0xffffff, 0.90);
            arcV.arc(192, 64, 34, 0, Math.PI * 1.35);

            const radialC = utils.createRadialTexture(128, [[0, 255, 255, 255, 0.95], [0.45, 255, 255, 255, 0.65], [0.8, 255, 255, 255, 0.25], [1, 255, 255, 255, 0]]);
            const spC = new PIXI.Sprite(radialC); spC.position.set(0, 128);

            const radialF = utils.createRadialTexture(128, [[0, 255, 255, 255, 0.70], [0.5, 255, 255, 255, 0.30], [1, 255, 255, 255, 0]]);
            const spF = new PIXI.Sprite(radialF); spF.position.set(128, 128);

            siltContainer.addChild(spV, arcV, spC, spF);
            const siltBase = PIXI.RenderTexture.create({ width: 256, height: 256, resolution: 1 });
            renderer.render(siltContainer, { renderTexture: siltBase, clear: true });
            siltContainer.destroy({ children: true, texture: true, baseTexture: true });

            this.siltCoarseTexture = new PIXI.Texture(siltBase.baseTexture, new PIXI.Rectangle(0, 0, 128, 128));
            this.siltVortexTexture = new PIXI.Texture(siltBase.baseTexture, new PIXI.Rectangle(128, 0, 128, 128));
            this.siltClumpTexture = new PIXI.Texture(siltBase.baseTexture, new PIXI.Rectangle(0, 128, 128, 128));
            this.siltCloudTexture = new PIXI.Texture(siltBase.baseTexture, new PIXI.Rectangle(128, 128, 128, 128));

            // D. Cartoon Scalloped Ink Cloud Atlas + Nozzle Jet Streak (256x256 pure WebGL)
            const inkG = new PIXI.Graphics();
            const quadCenters = [
                { cx: 64, cy: 64 },
                { cx: 192, cy: 64 },
                { cx: 64, cy: 192 }
            ];
            for (let q = 0; q < 3; q++) {
                const spec = _CARTOON_INK_CLOUD_SPECS[q];
                const qx = quadCenters[q].cx;
                const qy = quadCenters[q].cy;
                // 1. Crisp bold cartoon outer outline (merged scalloped contour)
                inkG.lineStyle(0);
                inkG.beginFill(0x03010a, 1.0);
                for (let l = 0; l < spec.lobes.length; l++) {
                    const lb = spec.lobes[l];
                    inkG.drawCircle(qx + lb.dx, qy + lb.dy, lb.r + 3.6);
                }
                inkG.endFill();

                // 2. Subtle deep violet rim inside contour so clouds read cleanly against dark ocean themes too
                inkG.beginFill(0x2e1065, 0.85);
                for (let l = 0; l < spec.lobes.length; l++) {
                    const lb = spec.lobes[l];
                    inkG.drawCircle(qx + lb.dx - 0.8, qy + lb.dy - 1.0, lb.r + 1.0);
                }
                inkG.endFill();

                // 3. Purply-black cel-shaded cloud body
                inkG.beginFill(0x0d051d, 1.0);
                for (let l = 0; l < spec.lobes.length; l++) {
                    const lb = spec.lobes[l];
                    inkG.drawCircle(qx + lb.dx, qy + lb.dy, lb.r);
                }
                inkG.endFill();

                // 4. Upper-left cel highlight puffs
                inkG.beginFill(0x1f0d3d, 0.92);
                for (let l = 0; l < 4; l++) {
                    const lb = spec.lobes[l];
                    inkG.drawCircle(qx + lb.dx - 2.2, qy + lb.dy - 2.6, Math.max(4, lb.r * 0.72));
                }
                inkG.endFill();

                // 5. Hand-drawn cartoon internal scalloped cloud creases (like sketch)
                for (let c = 0; c < spec.creases.length; c++) {
                    const cr = spec.creases[c];
                    const midX = (cr.x1 + cr.x2) * 0.5;
                    const midY = (cr.y1 + cr.y2) * 0.5;
                    inkG.lineStyle(1.4, 0x5b21b6, 0.65);
                    inkG.moveTo(qx + cr.x1, qy + cr.y1 + 1.5);
                    inkG.quadraticCurveTo(qx + cr.cx, qy + cr.y2 + 1.5, qx + midX, qy + midY + 1.5);
                    inkG.quadraticCurveTo(qx + (midX + cr.x2) * 0.5, qy + cr.cy + 1.5, qx + cr.x2, qy + cr.cy + 1.5);

                    inkG.lineStyle(2.4, 0x020107, 0.98);
                    inkG.moveTo(qx + cr.x1, qy + cr.y1);
                    inkG.quadraticCurveTo(qx + cr.cx, qy + cr.y2, qx + midX, qy + midY);
                    inkG.quadraticCurveTo(qx + (midX + cr.x2) * 0.5, qy + cr.cy, qx + cr.x2, qy + cr.cy);
                }
            }

            // Quadrant 4 (192, 192): Curved tapering cartoon jet stream streak dash
            const sx = 192, sy = 192;
            inkG.lineStyle(0);
            inkG.beginFill(0x03010a, 1.0);
            inkG.moveTo(sx - 34, sy - 5);
            inkG.quadraticCurveTo(sx, sy - 11, sx + 34, sy - 2);
            inkG.quadraticCurveTo(sx, sy + 6, sx - 34, sy + 2);
            inkG.closePath();
            inkG.endFill();

            inkG.beginFill(0x160930, 1.0);
            inkG.moveTo(sx - 28, sy - 2.5);
            inkG.quadraticCurveTo(sx, sy - 7.5, sx + 28, sy - 1.5);
            inkG.quadraticCurveTo(sx, sy + 2.5, sx - 28, sy + 0.5);
            inkG.closePath();
            inkG.endFill();

            inkG.lineStyle(1.3, 0x6d28d9, 0.72);
            inkG.moveTo(sx - 20, sy - 1.5);
            inkG.quadraticCurveTo(sx, sy - 4.8, sx + 20, sy - 1.2);

            const inkBase = PIXI.RenderTexture.create({ width: 256, height: 256, resolution: 1 });
            renderer.render(inkG, { renderTexture: inkBase, clear: true });
            inkG.destroy();

            this.inkCloudTextures = [
                new PIXI.Texture(inkBase.baseTexture, new PIXI.Rectangle(0, 0, 128, 128)),
                new PIXI.Texture(inkBase.baseTexture, new PIXI.Rectangle(128, 0, 128, 128)),
                new PIXI.Texture(inkBase.baseTexture, new PIXI.Rectangle(0, 128, 128, 128))
            ];
            this.inkCloudTexture = this.inkCloudTextures[0];
            this.inkStreakTexture = new PIXI.Texture(inkBase.baseTexture, new PIXI.Rectangle(128, 128, 128, 128));
        }

        updateBloodParticles(camera, width, height, viewL, viewR, viewT, viewB) {
            if (this.bloodContainer && typeof bloodyEffectEnabled !== 'undefined' && bloodyEffectEnabled && typeof bloodDroplets !== 'undefined' && bloodDroplets) {
                let activeCount = 0;
                const totalDrops = bloodDroplets.length;

                for (let i = 0; i < totalDrops; i++) {
                    const drop = bloodDroplets[i];
                    if (drop.life <= 0 || drop.x < viewL || drop.x > viewR || drop.y < viewT || drop.y > viewB) continue;

                    let sp = this.bloodSprites[activeCount];
                    if (!sp) {
                        sp = new PIXI.Sprite(this.bloodSmearTexture);
                        this.bloodContainer.addChild(sp);
                        this.bloodSprites.push(sp);
                    }

                    sp.visible = true;
                    sp.position.set(drop.x, drop.y);

                    const col = hexToNumber(drop.color, 0xef4444);
                    const alpha = Math.max(0, Math.min(1.0, drop.life / 0.7)) * 0.55;
                    sp.alpha = alpha;
                    sp.tint = col;

                    const spd = Math.hypot(drop.vx, drop.vy);
                    if (spd > 15) {
                        sp.texture = this.bloodSmearTexture;
                        sp.anchor.set(0.25, 0.5);
                        sp.rotation = Math.atan2(drop.vy, drop.vx);
                        const smearScale = 1.0 + Math.min(spd * 0.008, 3.2);
                        const baseScale = (drop.size / 14);
                        sp.scale.set(baseScale * smearScale, baseScale * Math.max(0.45, 1.0 - spd * 0.0015));
                    } else {
                        sp.texture = this.bloodDotTexture;
                        sp.anchor.set(0.5, 0.5);
                        sp.rotation = 0;
                        const baseScale = (drop.size / 14);
                        sp.scale.set(baseScale, baseScale);
                    }

                    activeCount++;
                }

                // Hide unused pooled sprites
                const prevCount = this._lastBloodActiveCount || 0;
                const hideEnd = Math.min(this.bloodSprites.length, prevCount);
                for (let k = activeCount; k < hideEnd; k++) {
                    const sp = this.bloodSprites[k];
                    sp.visible = false;
                    sp.alpha = 0;
                    sp.scale.set(0, 0);
                    sp.position.set(-9999, -9999);
                }
                this._lastBloodActiveCount = activeCount;
            } else if (this.bloodGraphics) {
                this.bloodGraphics.clear();
                if (typeof bloodyEffectEnabled !== 'undefined' && bloodyEffectEnabled && typeof bloodDroplets !== 'undefined' && bloodDroplets) {
                    this.bloodGraphics.lineStyle(0);
                    for (let i = 0; i < bloodDroplets.length; i++) {
                        const drop = bloodDroplets[i];
                        if (drop.life <= 0 || drop.x < viewL || drop.x > viewR || drop.y < viewT || drop.y > viewB) continue;
                        const col = hexToNumber(drop.color, 0xef4444);
                        const alpha = Math.max(0, Math.min(1.0, drop.life / 0.7)) * 0.55;
                        this.bloodGraphics.beginFill(col, alpha);
                        this.bloodGraphics.drawCircle(drop.x, drop.y, drop.size);
                        this.bloodGraphics.endFill();
                    }
                }
            }
        }

        updateBubbleParticles(camera, width, height, viewL, viewR, viewT, viewB) {
            if (this.bubbleContainer && typeof bubbleParticles !== 'undefined' && bubbleParticles) {
                let activeCount = 0;
                const totalBubbles = bubbleParticles.length;

                for (let i = 0; i < totalBubbles; i++) {
                    const b = bubbleParticles[i];
                    if (b.dead || b.x < viewL || b.x > viewR || b.y < viewT || b.y > viewB) continue;

                    let sp = this.bubbleSprites[activeCount];
                    if (!sp) {
                        sp = new PIXI.Sprite(this.bubbleTexture);
                        sp.anchor.set(0.5, 0.5);
                        this.bubbleContainer.addChild(sp);
                        this.bubbleSprites.push(sp);
                    }

                    sp.visible = true;
                    sp.position.set(b.x, b.y);

                    if (b.isPopping) {
                        if (typeof clashBubblePopFXEnabled !== 'undefined' && !clashBubblePopFXEnabled) continue;
                        const progress = 1.0 - Math.max(0, b.popTimer / b.popMaxTimer);
                        const fadeAlpha = Math.max(0, 1.0 - progress);
                        const ruptureRadius = b.radius * (1.0 + progress * 0.75);

                        sp.texture = this.bubblePopTexture;
                        sp.rotation = progress * 1.5;
                        const baseScale = ruptureRadius / 28;
                        sp.scale.set(baseScale, baseScale);
                        sp.alpha = 0.90 * fadeAlpha;
                        sp.tint = 0xbae6fd;
                    } else {
                        const alpha = Math.max(0, Math.min(1.0, b.life / 0.8));
                        const wobble = Math.sin(b.life * 14 + b.x * 0.05) * 0.12;
                        const baseScale = b.radius / 28;

                        sp.texture = this.bubbleTexture;
                        sp.rotation = 0;
                        sp.scale.set(baseScale * (1.0 + wobble), baseScale * (1.0 - wobble));
                        sp.alpha = alpha;
                        sp.tint = 0xffffff;
                    }

                    activeCount++;
                }

                // Hide only sprites that were active last frame
                const prevCount = this._lastBubbleActiveCount || 0;
                const hideEnd = Math.min(this.bubbleSprites.length, prevCount);
                for (let k = activeCount; k < hideEnd; k++) {
                    const sp = this.bubbleSprites[k];
                    sp.visible = false;
                    sp.alpha = 0;
                    sp.scale.set(0, 0);
                    sp.position.set(-9999, -9999);
                }
                this._lastBubbleActiveCount = activeCount;
            } else if (this.bubbleGraphics) {
                this.bubbleGraphics.clear();
            }
        }

        updateSiltParticles(camera, width, height, viewL, viewR, viewT, viewB) {
            if (this.siltContainer && typeof siltDisturbanceEnabled !== 'undefined' && siltDisturbanceEnabled && typeof siltParticles !== 'undefined' && siltParticles) {
                let activeCount = 0;
                const totalSilt = siltParticles.length;

                for (let i = 0; i < totalSilt; i++) {
                    const sp = siltParticles[i];
                    if (sp.life <= 0 || sp.x < viewL || sp.x > viewR || sp.y < viewT || sp.y > viewB) continue;

                    let sprite = this.siltSprites[activeCount];
                    if (!sprite) {
                        sprite = new PIXI.Sprite(this.siltCloudTexture);
                        sprite.anchor.set(0.5, 0.5);
                        this.siltContainer.addChild(sprite);
                        this.siltSprites.push(sprite);
                    }

                    if (sp.type === 'coarse_grain') {
                        sprite.texture = this.siltCoarseTexture;
                    } else if (sp.type === 'vortex_eddy') {
                        sprite.texture = this.siltVortexTexture;
                    } else if (sp.type === 'sandy_clump') {
                        sprite.texture = this.siltClumpTexture;
                    } else {
                        sprite.texture = this.siltCloudTexture;
                    }

                    const lifeFrac = Math.max(0, sp.life / sp.maxLife);
                    const fadeIn = Math.min(1.0, (1.0 - lifeFrac) / 0.10);
                    const alpha = Math.max(0, Math.min(1.0, sp.baseAlpha * fadeIn * Math.pow(lifeFrac, 0.75)));
                    const col = hexToNumber(sp.color, 0x6b543d);

                    sprite.visible = true;
                    sprite.position.set(sp.x, sp.y);
                    sprite.rotation = sp.rotation || 0;
                    const scaleVal = (sp.radius / 54);
                    sprite.scale.set(scaleVal, scaleVal);
                    sprite.alpha = alpha;
                    sprite.tint = col;

                    activeCount++;
                }

                // Hide only sprites that were active last frame
                const prevCount = this._lastSiltActiveCount || 0;
                const hideEnd = Math.min(this.siltSprites.length, prevCount);
                for (let k = activeCount; k < hideEnd; k++) {
                    const sprite = this.siltSprites[k];
                    sprite.visible = false;
                    sprite.alpha = 0;
                    sprite.scale.set(0, 0);
                    sprite.position.set(-9999, -9999);
                }
                this._lastSiltActiveCount = activeCount;
            } else if (this.siltGraphics) {
                this.siltGraphics.clear();
                if (typeof siltDisturbanceEnabled !== 'undefined' && siltDisturbanceEnabled && typeof siltParticles !== 'undefined' && siltParticles) {
                    for (let i = 0; i < siltParticles.length; i++) {
                        const sp = siltParticles[i];
                        if (sp.life <= 0 || sp.x < viewL || sp.x > viewR || sp.y < viewT || sp.y > viewB) continue;

                        const lifeFrac = Math.max(0, sp.life / sp.maxLife);
                        const fadeIn = Math.min(1.0, (1.0 - lifeFrac) / 0.10);
                        const alpha = Math.max(0, Math.min(1.0, sp.baseAlpha * fadeIn * Math.pow(lifeFrac, 0.75)));
                        const col = hexToNumber(sp.color, 0x6b543d);

                        this.siltGraphics.lineStyle(0);

                        if (sp.type === 'coarse_grain') {
                            this.siltGraphics.beginFill(col, alpha * 0.95);
                            const grainCount = sp.grainCount || 5;
                            for (let g = 0; g < grainCount; g++) {
                                const offX = (Math.cos(sp.rotation + g * 1.3) * sp.radius * 0.65);
                                const offY = (Math.sin(sp.rotation + g * 1.3) * sp.radius * 0.65);
                                this.siltGraphics.drawCircle(sp.x + offX, sp.y + offY, Math.max(1.0, sp.radius * 0.16));
                            }
                            this.siltGraphics.endFill();
                        } else if (sp.type === 'vortex_eddy') {
                            this.siltGraphics.beginFill(col, alpha * 0.55);
                            this.siltGraphics.drawEllipse(sp.x, sp.y, sp.radius, sp.radius * 0.75);
                            this.siltGraphics.endFill();

                            this.siltGraphics.lineStyle(1.8, col, alpha * 0.85);
                            const vRot = sp.rotation;
                            this.siltGraphics.moveTo(sp.x + Math.cos(vRot) * sp.radius * 0.8, sp.y + Math.sin(vRot) * sp.radius * 0.8);
                            this.siltGraphics.quadraticCurveTo(
                                sp.x + Math.cos(vRot + 1.2) * sp.radius * 1.1,
                                sp.y + Math.sin(vRot + 1.2) * sp.radius * 1.1,
                                sp.x + Math.cos(vRot + 2.5) * sp.radius * 0.4,
                                sp.y + Math.sin(vRot + 2.5) * sp.radius * 0.4
                            );
                            this.siltGraphics.lineStyle(0);
                        } else if (sp.type === 'sandy_clump') {
                            this.siltGraphics.beginFill(col, alpha * 0.70);
                            this.siltGraphics.drawEllipse(sp.x, sp.y, sp.radius, sp.radius * 0.82);
                            this.siltGraphics.endFill();

                            this.siltGraphics.beginFill(0x271c13, alpha * 0.45);
                            this.siltGraphics.drawCircle(sp.x, sp.y, sp.radius * 0.42);
                            this.siltGraphics.endFill();
                        } else {
                            this.siltGraphics.beginFill(col, alpha * 0.65);
                            this.siltGraphics.drawEllipse(sp.x, sp.y, sp.radius, sp.radius * 0.84);
                            this.siltGraphics.endFill();
                        }
                    }
                }
            }
        }

        updateInkParticles(camera, width, height, viewL, viewR, viewT, viewB) {
            const list = (typeof inkParticles !== 'undefined' && inkParticles) ? inkParticles : null;
            const shadersOn = (typeof waterFiltersEnabled === 'undefined' || waterFiltersEnabled) &&
                (typeof waterShader === 'undefined' || waterShader !== 'none') &&
                Boolean(this.inkCloudFilter && this._inkFilterArray);

            if (this.inkContainer && list && this.inkCloudTexture) {
                let wcScale = 1.0;
                let wcX = camera ? -camera.x : 0;
                let wcY = camera ? -camera.y : 0;
                const worldContainer = (this.particleLayer && this.particleLayer.parent && this.particleLayer.parent.parent)
                    ? this.particleLayer.parent.parent
                    : null;
                if (worldContainer && worldContainer.scale && typeof worldContainer.x === 'number') {
                    wcScale = worldContainer.scale.x || 1.0;
                    wcX = worldContainer.x;
                    wcY = worldContainer.y;
                }

                let activeCount = 0;
                let minSX = 1e9, minSY = 1e9, maxSX = -1e9, maxSY = -1e9;
                const cloudTextures = this.inkCloudTextures;

                for (let i = 0; i < list.length; i++) {
                    const ip = list[i];
                    if (!ip || ip.life <= 0) continue;
                    const rPad = (ip.radius || 16) * 1.45;
                    if (ip.x + rPad < viewL || ip.x - rPad > viewR || ip.y + rPad < viewT || ip.y - rPad > viewB) continue;

                    const isStreak = (ip.kind === 'streak');
                    const tex = isStreak
                        ? (this.inkStreakTexture || this.inkCloudTexture)
                        : ((cloudTextures && cloudTextures[ip.variant % 3]) || this.inkCloudTexture);

                    let sp = this.inkSprites[activeCount];
                    if (!sp) {
                        sp = new PIXI.Sprite(tex);
                        sp.anchor.set(0.5, 0.5);
                        this.inkContainer.addChild(sp);
                        this.inkSprites.push(sp);
                    } else if (sp.texture !== tex) {
                        sp.texture = tex;
                    }

                    sp.visible = true;
                    sp.position.set(ip.x, ip.y);
                    sp.rotation = ip.rotation || 0;
                    if (isStreak) {
                        const sScale = (ip.radius || 12) / 34;
                        sp.scale.set(sScale * 1.25, sScale * 0.72);
                    } else {
                        const scaleVal = (ip.radius || 12) / 42;
                        sp.scale.set(scaleVal, scaleVal);
                    }
                    sp.alpha = Math.max(0, Math.min(1.0, ip.alpha || 0.85));
                    sp.tint = 0xffffff;

                    const sx = ip.x * wcScale + wcX;
                    const sy = ip.y * wcScale + wcY;
                    const sr = rPad * wcScale;
                    if (sx - sr < minSX) minSX = sx - sr;
                    if (sy - sr < minSY) minSY = sy - sr;
                    if (sx + sr > maxSX) maxSX = sx + sr;
                    if (sy + sr > maxSY) maxSY = sy + sr;

                    activeCount++;
                }

                const prevCount = this._lastInkActiveCount || 0;
                const hideEnd = Math.min(this.inkSprites.length, prevCount);
                for (let k = activeCount; k < hideEnd; k++) {
                    const sp = this.inkSprites[k];
                    if (sp.visible) {
                        sp.visible = false;
                        sp.alpha = 0;
                    }
                }
                this._lastInkActiveCount = activeCount;

                // Tight screen-space FBO scissoring & open-water bypass (AGENTS.md standard)
                if (shadersOn && activeCount > 0) {
                    const pad = 12;
                    const sW = width || 1920;
                    const sH = height || 1080;
                    const clampedL = Math.max(0, Math.floor(minSX) - pad);
                    const clampedT = Math.max(0, Math.floor(minSY) - pad);
                    const clampedR = Math.min(sW, Math.ceil(maxSX) + pad);
                    const clampedB = Math.min(sH, Math.ceil(maxSY) + pad);

                    if (clampedR > clampedL && clampedB > clampedT && this._inkFilterRect) {
                        this._inkFilterRect.x = clampedL;
                        this._inkFilterRect.y = clampedT;
                        this._inkFilterRect.width = clampedR - clampedL;
                        this._inkFilterRect.height = clampedB - clampedT;
                        this.inkContainer.filterArea = this._inkFilterRect;
                        if (this.inkContainer.filters !== this._inkFilterArray) {
                            this.inkContainer.filters = this._inkFilterArray;
                        }
                        this._inkWorldOffset[0] = wcX;
                        this._inkWorldOffset[1] = wcY;
                        this.inkCloudFilter.uniforms.uWorldScale = wcScale;
                        const tSec = (typeof envWaterShaderTime !== 'undefined')
                            ? envWaterShaderTime
                            : ((typeof performance !== 'undefined' && performance.now) ? performance.now() * 0.001 : 0);
                        this.inkCloudFilter.uniforms.uTime = tSec;
                    } else {
                        this.inkContainer.filters = null;
                        this.inkContainer.filterArea = null;
                    }
                } else {
                    this.inkContainer.filters = null;
                    this.inkContainer.filterArea = null;
                }
            } else if (this.inkGraphics) {
                this.inkGraphics.clear();
                if (list) {
                    for (let i = 0; i < list.length; i++) {
                        const ip = list[i];
                        if (!ip || ip.life <= 0 || ip.x < viewL || ip.x > viewR || ip.y < viewT || ip.y > viewB) continue;
                        this.inkGraphics.lineStyle(0);
                        this.inkGraphics.beginFill(0x0f1229, Math.max(0, Math.min(1.0, ip.alpha || 0.5)));
                        this.inkGraphics.drawCircle(ip.x, ip.y, ip.radius || 10);
                        this.inkGraphics.endFill();
                    }
                }
            }
        }

        destroy() {
            if (this.bloodContainer) {
                if (typeof this.bloodContainer.destroy === 'function') this.bloodContainer.destroy({ children: true, texture: false, baseTexture: false });
                this.bloodContainer = null;
            }
            if (this.bubbleContainer) {
                if (typeof this.bubbleContainer.destroy === 'function') this.bubbleContainer.destroy({ children: true, texture: false, baseTexture: false });
                this.bubbleContainer = null;
            }
            if (this.siltContainer) {
                if (typeof this.siltContainer.destroy === 'function') this.siltContainer.destroy({ children: true, texture: false, baseTexture: false });
                this.siltContainer = null;
            }
            if (this.inkContainer) {
                this.inkContainer.filters = null;
                this.inkContainer.filterArea = null;
                if (typeof this.inkContainer.destroy === 'function') this.inkContainer.destroy({ children: true, texture: false, baseTexture: false });
                this.inkContainer = null;
            }
            this.bloodSprites = [];
            this.bubbleSprites = [];
            this.siltSprites = [];
            this.inkSprites = [];
            this._lastBloodActiveCount = 0;
            this._lastBubbleActiveCount = 0;
            this._lastSiltActiveCount = 0;
            this._lastInkActiveCount = 0;

            if (this.bloodSmearTexture && typeof this.bloodSmearTexture.destroy === 'function') this.bloodSmearTexture.destroy(true);
            if (this.bloodDotTexture && typeof this.bloodDotTexture.destroy === 'function') this.bloodDotTexture.destroy(true);
            if (this.bubbleTexture && typeof this.bubbleTexture.destroy === 'function') this.bubbleTexture.destroy(true);
            if (this.bubblePopTexture && typeof this.bubblePopTexture.destroy === 'function') this.bubblePopTexture.destroy(true);
            if (this.siltCoarseTexture && typeof this.siltCoarseTexture.destroy === 'function') this.siltCoarseTexture.destroy(true);
            if (this.siltVortexTexture && typeof this.siltVortexTexture.destroy === 'function') this.siltVortexTexture.destroy(true);
            if (this.siltClumpTexture && typeof this.siltClumpTexture.destroy === 'function') this.siltClumpTexture.destroy(true);
            if (this.siltCloudTexture && typeof this.siltCloudTexture.destroy === 'function') this.siltCloudTexture.destroy(true);
            if (this.inkCloudTextures) {
                for (let i = 0; i < this.inkCloudTextures.length; i++) {
                    const tx = this.inkCloudTextures[i];
                    if (tx && typeof tx.destroy === 'function') tx.destroy(i === 0);
                }
                this.inkCloudTextures = null;
                this.inkCloudTexture = null;
            } else if (this.inkCloudTexture && typeof this.inkCloudTexture.destroy === 'function') {
                this.inkCloudTexture.destroy(true);
            }
            if (this.inkStreakTexture && typeof this.inkStreakTexture.destroy === 'function') this.inkStreakTexture.destroy(false);
            this.inkStreakTexture = null;
            if (this.inkNoiseTexture && typeof this.inkNoiseTexture.destroy === 'function') this.inkNoiseTexture.destroy(true);
            if (this.inkCloudFilter && typeof this.inkCloudFilter.destroy === 'function') this.inkCloudFilter.destroy();
            this.inkCloudFilter = null;
            this._inkFilterArray = null;
        }
    }

    return PixiParticleStreamer;
}));
