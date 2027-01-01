/**
 * js/pixi/pixi_overlay_manager.js
 * Manages post-processing, screen overlays, water shaders, native WebGL GLSL vignette shader,
 * world UI combat popups, and dynamic point light bloom.
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./pixi_utils'], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./pixi_utils'));
    } else {
        root.PixiOverlayManager = factory(root.PixiUtils);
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

    const hexToRgbInto = function (hexStr, outArr) {
        if (!hexStr || typeof hexStr !== 'string') {
            outArr[0] = 0.008; outArr[1] = 0.024; outArr[2] = 0.090;
            return outArr;
        }
        let hex = hexStr.charCodeAt(0) === 35 ? hexStr.substring(1) : hexStr;
        if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
        if (hex.length !== 6) {
            outArr[0] = 0.008; outArr[1] = 0.024; outArr[2] = 0.090;
            return outArr;
        }
        outArr[0] = parseInt(hex.substring(0, 2), 16) / 255;
        outArr[1] = parseInt(hex.substring(2, 4), 16) / 255;
        outArr[2] = parseInt(hex.substring(4, 6), 16) / 255;
        return outArr;
    };

    const hexToRgbNormalized = (PixiUtils && PixiUtils.hexToRgbNormalized) ? PixiUtils.hexToRgbNormalized : function (hexStr, defaultRgb = [0.008, 0.024, 0.090]) {
        if (!hexStr || typeof hexStr !== 'string') return defaultRgb;
        let hex = hexStr.replace('#', '');
        if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
        if (hex.length !== 6) return defaultRgb;
        return [
            parseInt(hex.substring(0, 2), 16) / 255,
            parseInt(hex.substring(2, 4), 16) / 255,
            parseInt(hex.substring(4, 6), 16) / 255
        ];
    };

    const _INK_GLOB_COUNT = 16;
    const _INK_GLOB_SPLAT_DUR = 0.14;
    const _INK_VIG_RGB = [0.012, 0.004, 0.039];

    // Physical liquid ink glob rest targets in aspect-normalized coordinates (16:9 span: x in [-0.89..+0.89], y in [-0.5..+0.5])
    const _INK_PHYS_GLOB_SEEDS = [
        // Outer corners & top/bottom billowing ink pools
        { tx: -0.74, ty: -0.37, tr: 0.175, stretch: 1.45, ang: 0.35,  delay: 0.00, drip: 0.018 },
        { tx:  0.73, ty: -0.36, tr: 0.170, stretch: 1.42, ang: -0.40, delay: 0.02, drip: 0.020 },
        { tx: -0.72, ty:  0.38, tr: 0.180, stretch: 1.48, ang: 0.65,  delay: 0.04, drip: 0.015 },
        { tx:  0.74, ty:  0.37, tr: 0.175, stretch: 1.44, ang: -0.70, delay: 0.06, drip: 0.016 },
        { tx: -0.04, ty: -0.44, tr: 0.155, stretch: 1.75, ang: 0.08,  delay: 0.08, drip: 0.026 },
        { tx:  0.05, ty:  0.44, tr: 0.155, stretch: 1.72, ang: -0.06, delay: 0.10, drip: 0.014 },

        // Wide diagonal smeared ink ribbons crossing side & mid-bands
        { tx: -0.46, ty: -0.25, tr: 0.135, stretch: 1.82, ang: 0.45,  delay: 0.01, drip: 0.024 },
        { tx:  0.47, ty: -0.24, tr: 0.130, stretch: 1.80, ang: -0.48, delay: 0.05, drip: 0.022 },
        { tx: -0.62, ty:  0.02, tr: 0.145, stretch: 1.56, ang: 1.25,  delay: 0.07, drip: 0.028 },
        { tx:  0.62, ty:  0.01, tr: 0.140, stretch: 1.54, ang: -1.28, delay: 0.09, drip: 0.027 },
        { tx: -0.45, ty:  0.27, tr: 0.135, stretch: 1.78, ang: -0.38, delay: 0.11, drip: 0.020 },
        { tx:  0.46, ty:  0.26, tr: 0.135, stretch: 1.76, ang: 0.42,  delay: 0.13, drip: 0.021 },

        // Inner mid-field puddles & central smeared liquid strands (leaving organic windows at ~68-75% total cover)
        { tx: -0.21, ty: -0.20, tr: 0.095, stretch: 1.40, ang: 0.72,  delay: 0.03, drip: 0.030 },
        { tx:  0.24, ty: -0.17, tr: 0.095, stretch: 1.42, ang: -0.62, delay: 0.12, drip: 0.029 },
        { tx: -0.22, ty:  0.19, tr: 0.095, stretch: 1.50, ang: -0.42, delay: 0.15, drip: 0.025 },
        { tx:  0.20, ty:  0.21, tr: 0.090, stretch: 1.52, ang: 0.50,  delay: 0.17, drip: 0.026 }
    ];

    const _INK_SCREEN_VERT = `
        precision highp float;
        attribute vec2 aVertexPosition;
        attribute vec2 aTextureCoord;
        uniform mat3 translationMatrix;
        uniform mat3 projectionMatrix;
        varying vec2 vUv;
        void main() {
            vUv = aTextureCoord;
            gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
        }
    `;

    const _INK_SCREEN_FRAG = `
        precision highp float;
        varying vec2 vUv;
        uniform vec2 uResolution;
        uniform vec2 uPlayerUV;
        uniform float uTime;
        uniform float uStrength;
        uniform float uDissolve;
        uniform float uSplotchesEnabled;
        uniform vec2 uWipeDir;
        uniform float uGlobCount;
        uniform vec4 uGlobs[16];
        uniform vec4 uGlobVel[16];

        float hash21(vec2 p) {
            vec3 p3 = fract(vec3(p.xyx) * 0.1031);
            p3 += dot(p3, p3.yzx + 33.33);
            return fract((p3.x + p3.y) * p3.z);
        }

        float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            float a = hash21(i);
            float b = hash21(i + vec2(1.0, 0.0));
            float c = hash21(i + vec2(0.0, 1.0));
            float d = hash21(i + vec2(1.0, 1.0));
            return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbm2(vec2 p) {
            float v = 0.0;
            v += 0.65 * vnoise(p);
            v += 0.35 * vnoise(p * 2.07 + vec2(17.3, -11.9));
            return v;
        }

        float sminInk(float a, float b, float k) {
            float h = clamp(0.5 + 0.5 * (b - a) / max(0.0001, k), 0.0, 1.0);
            return mix(b, a, h) - k * h * (1.0 - h);
        }

        void main() {
            if (uStrength <= 0.001) {
                gl_FragColor = vec4(0.0);
                return;
            }

            float aspect = uResolution.x / max(1.0, uResolution.y);
            vec3 inkCol = vec3(0.0);
            float inkAlpha = 0.0;

            if (uSplotchesEnabled > 0.5) {
                vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);

                // Organic procedural fBm ripple for wet cartoon ink boundaries and internal liquid swirl
                float nEdge = fbm2(p * 4.2 + vec2(uTime * 0.14, -uTime * 0.11));
                float nFine = vnoise(p * 10.5 - vec2(uTime * 0.22, uTime * 0.19));

                // Liquid metaball Signed Distance Field over 16 live physics ink globs
                float sdf = 10.0;
                for (int i = 0; i < 16; i++) {
                    if (float(i) >= uGlobCount) break;
                    vec4 g = uGlobs[i];
                    float gRad = g.z;
                    if (gRad > 0.002) {
                        vec4 gv = uGlobVel[i];
                        vec2 gDir = gv.xy;
                        float gStretch = max(1.0, gv.z);
                        vec2 d = p - g.xy;
                        float along = dot(d, gDir);
                        vec2 perp = d - gDir * along;
                        vec2 sd = perp + gDir * (along / gStretch);
                        // Gravity teardrop bottom sag
                        float dropBias = clamp(d.y / max(0.025, gRad), 0.0, 1.0);
                        sd.x /= (1.0 + 0.18 * dropBias);
                        float dist = length(sd) - gRad;
                        sdf = sminInk(sdf, dist, 0.075);
                    }
                }

                // Scalloped liquid edge wobble + directional wipe/evaporation erosion during wear-off
                sdf += (nEdge - 0.5) * 0.075 + (nFine - 0.5) * 0.028;
                if (uDissolve > 0.001) {
                    float wipeProj = clamp(0.5 + dot(p, uWipeDir) * 0.55, 0.0, 1.0);
                    float evapLocal = clamp((uDissolve * 1.42) - wipeProj * 0.42, 0.0, 1.0);
                    float evapEase = evapLocal * evapLocal * (3.0 - 2.0 * evapLocal);
                    sdf += evapEase * (0.16 + 0.24 * nEdge + 0.09 * nFine);
                }

                float pxAA = 2.2 / max(1.0, uResolution.y);
                float inkMask = smoothstep(pxAA, -pxAA, sdf);
                float depthIn = max(0.0, -sdf);

                if (inkMask > 0.001) {
                    // Swirling cartoon ink interior + comic contour & cel specular highlights
                    float swirl = fbm2(p * 6.4 + vec2(nEdge * 0.85, -uTime * 0.28));
                    vec3 colVoid = vec3(0.022, 0.006, 0.058);
                    vec3 colPlum = vec3(0.118, 0.032, 0.248);
                    inkCol = mix(colVoid, colPlum, clamp(swirl * 0.85 + depthIn * 2.2, 0.0, 1.0));

                    // Glossy cartoon cel catchlight bands
                    float dome = clamp(depthIn * 12.0, 0.0, 1.0) * smoothstep(0.30, 0.68, nEdge + 0.12 - p.y * 0.10 - p.x * 0.08);
                    float celMid = smoothstep(0.46, 0.53, dome);
                    float celSpec = smoothstep(0.76, 0.81, dome);
                    inkCol = mix(inkCol, vec3(0.36, 0.13, 0.66), celMid * 0.62);
                    inkCol = mix(inkCol, vec3(0.74, 0.50, 0.98), celSpec * 0.44);

                    // Crisp comic inner violet rim & bold black cartoon outline contour
                    float innerRim = smoothstep(0.004, 0.009, depthIn) * (1.0 - smoothstep(0.015, 0.024, depthIn));
                    inkCol = mix(inkCol, vec3(0.29, 0.07, 0.56), innerRim * 0.92);
                    float outerLine = 1.0 - smoothstep(0.004, 0.010, depthIn);
                    inkCol = mix(inkCol, vec3(0.008, 0.002, 0.022), outerLine * 0.95);

                    inkAlpha = inkMask * mix(0.86, 0.97, clamp(depthIn * 18.0, 0.0, 1.0)) * clamp(uStrength * 1.15, 0.0, 1.0);
                }
            }

            // Player-centered smooth radial darkness increasing farther from player
            vec2 pDelta = (vUv - uPlayerUV) * vec2(aspect, 1.0);
            float pDist = length(pDelta);
            float darkT = smoothstep(0.05, 0.72, pDist);
            float darkAlpha = (0.04 + 0.86 * pow(darkT, 0.78)) * uStrength;
            vec3 darkRGB = vec3(0.016, 0.006, 0.042);

            // Premultiplied alpha Over-compositing (cartoon ink over player-centered darkness)
            vec3 outRgb = inkCol * inkAlpha + (darkRGB * darkAlpha) * (1.0 - inkAlpha);
            float outA = clamp(inkAlpha + darkAlpha * (1.0 - inkAlpha), 0.0, 1.0);
            gl_FragColor = vec4(clamp(outRgb, 0.0, 1.0), outA);
        }
    `;

    class PixiOverlayManager {
        constructor(screenOverlayLayer, worldUiLayer, shadowGraphics, overlayGraphics, targetContainer = null, dpr = 1) {
            this.screenOverlayLayer = screenOverlayLayer;
            this.worldUiLayer = worldUiLayer;
            this.shadowGraphics = shadowGraphics;
            this.overlayGraphics = overlayGraphics;
            this.targetContainer = targetContainer || screenOverlayLayer;
            if (this.targetContainer && !this.targetContainer.filterArea && typeof PIXI !== 'undefined' && PIXI.Rectangle) {
                this.targetContainer.filterArea = new PIXI.Rectangle(0, 0, 1920, 1080);
            }
            this.dpr = dpr;

            this.internalTime = 0;
            this.floatingTextPool = [];
            // Zero-allocation reusable uniform vectors & filter array cache
            this._resVec = [1920, 1080];
            this._vigColorVec = [0.008, 0.024, 0.090];
            this._effVigColorVec = [0.008, 0.024, 0.090];
            this._vigCenterVec = [0.5, 0.5];
            this._lastVigColorHex = '#020617';
            this._filtersScratch = [];
            this._oceanicPassActive = true;
            this._floorWaterIntegrated = false;
            this._dazePlayerUV = [0.5, 0.5];
            this._dazeResVec = [1920, 1080];
            this._dazeInnerRot = [1.0, 0.0];
            this._dazeOuterRot = [1.0, 0.0];
            this._dazeFilterArray = null;
            this._dazeBlurActive = false;
            this.entityBlurStrength = 0.0;
            this.envBlurFilter = null;
            this._envFilterArray = null;
            this._envBlurActive = false;
            this.environmentBlurStrength = 0.0;

            // Player Whale Head-Ink Physics + Shader Screen Overlay (Zero Static Sprites, Zero-Allocation)
            this._inkStateScratch = {
                active: false,
                strength: 0.0,
                dissolveP: 0.0,
                isDissolving: false,
                slideDir: 1,
                seed: 0.0
            };
            this._inkScreenProgram = null;
            this._inkScreenGeom = null;
            this._inkScreenShader = null;
            this._inkScreenMesh = null;
            this.inkScreenSplotchesEnabled = false;
            this._inkGlobVecBuf = new Float32Array(_INK_GLOB_COUNT * 4);
            this._inkGlobVelBuf = new Float32Array(_INK_GLOB_COUNT * 4);
            this._inkPlayerUVVec = new Float32Array([0.5, 0.5]);
            this._inkResVec = new Float32Array([1920, 1080]);
            this._inkWipeDirVec = new Float32Array([0.92, -0.39]);
            this._inkActiveGlobCount = _INK_GLOB_COUNT;
            this._inkGlobs = [];
            for (let i = 0; i < _INK_GLOB_COUNT; i++) {
                this._inkGlobs.push({
                    x: 0.0,
                    y: 0.0,
                    vx: 0.0,
                    vy: 0.0,
                    radius: 0.0,
                    stretch: 1.0,
                    dirX: 1.0,
                    dirY: 0.0,
                    targetX: 0.0,
                    targetY: 0.0,
                    targetR: 0.18,
                    baseStretch: 1.2,
                    delay: 0.0,
                    dripRate: 0.02,
                    phase: i * 1.13
                });
            }
            this._inkWasActive = false;
            this._inkWasDissolving = false;
            this._inkSplatElapsed = 0.0;
            this._inkDissolveP = 0.0;
            this._inkStrength = 0.0;
            this._inkSlideDir = 1;
            this._inkSeedBias = 0.0;

            // FBO-Free Screen-Space Overlays (Pre-baked Vignette & Tiled GPU Caustics)
            this.vignetteSprite = null;
            this._vignetteTexture = null;
            this._bakedVigRadius = -1;
            this._bakedVigAspect = -1;
            this.causticSprite1 = null;
            this.causticSprite2 = null;
            this._causticTex1 = null;
            this._causticTex2 = null;
            this._lastCausticKey = '';
            this._causticTileSize = 480;
            this._deepTintSprite = null;
            this._pointLightPool = null;
            this._pointLightTex = null;

            // Marine snow particulate particles for Abyssal God-rays
            this.marineSnow = [];
            for (let i = 0; i < 45; i++) {
                this.marineSnow.push({
                    x: Math.random() * 2000,
                    y: Math.random() * 1200,
                    size: 1.0 + Math.random() * 2.2,
                    speedY: 12 + Math.random() * 24,
                    speedX: (Math.random() - 0.5) * 10,
                    phase: Math.random() * Math.PI * 2
                });
            }

            // Native WebGL GLSL Post-Processing Filters & PixiFilters
            this.unifiedOceanicFilter = null;
            this.vignetteFilter = null;
            this.waterWarpFilter = null;
            this.adjustmentFilter = null;
            this.shockwaveFilters = [];
            this.shockwavePool = [];
            this.maxShockwaves = 2;
            this.bulbGlowFilter = null;
            this.forcefieldGlowFilter = null;
            this.dazeBlurFilter = null;
            this.floorDepthFilter = null;
            this._floorDepthActive = false;

            this.initUnifiedOceanicShader();
            this.initVignetteShader();
            this.initWaterWarpShader();
            this.initDazeBlurShader();
            this.initEnvBlurShader();
            this.initFloorDepthShader();
            this.initPixiFilters();
            this.applyFilters();
        }

        setDpr(dpr) {
            this.dpr = dpr;
        }

        setFloorWaterIntegrated(integrated) {
            this._floorWaterIntegrated = Boolean(integrated);
        }

        _insertOverlayLayerChild(node) {
            if (!this.screenOverlayLayer || !node) return;
            const gfxIdx = (this.overlayGraphics && typeof this.screenOverlayLayer.getChildIndex === 'function')
                ? (() => { try { return this.screenOverlayLayer.getChildIndex(this.overlayGraphics); } catch (e) { return -1; } })()
                : -1;
            if (gfxIdx >= 0 && typeof this.screenOverlayLayer.addChildAt === 'function') {
                this.screenOverlayLayer.addChildAt(node, gfxIdx);
            } else if (typeof this.screenOverlayLayer.addChild === 'function') {
                this.screenOverlayLayer.addChild(node);
            }
        }

        _insertAfterOverlayGraphics(node) {
            if (!this.screenOverlayLayer || !node) return;
            const gfxIdx = (this.overlayGraphics && typeof this.screenOverlayLayer.getChildIndex === 'function')
                ? (() => { try { return this.screenOverlayLayer.getChildIndex(this.overlayGraphics); } catch (e) { return -1; } })()
                : -1;
            if (gfxIdx >= 0 && typeof this.screenOverlayLayer.addChildAt === 'function') {
                this.screenOverlayLayer.addChildAt(node, gfxIdx + 1);
            } else if (typeof this.screenOverlayLayer.addChild === 'function') {
                this.screenOverlayLayer.addChild(node);
            }
        }

        _updateVignetteSprite(width, height, effVigIntensity, vigRadius, vigColorHex) {
            if (typeof PIXI === 'undefined' || !PIXI.Sprite || !PIXI.Texture || typeof PIXI.Texture.fromBuffer !== 'function') {
                return false;
            }
            const renderer = (PixiUtils && typeof PixiUtils.getRenderer === 'function') ? PixiUtils.getRenderer() : null;
            if (!renderer) {
                if (this.vignetteSprite) this.vignetteSprite.visible = false;
                return false;
            }
            if (!this.vignetteSprite) {
                this.vignetteSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
                this._insertOverlayLayerChild(this.vignetteSprite);
            }
            if (effVigIntensity <= 0.001) {
                this.vignetteSprite.visible = false;
                return true;
            }
            const aspect = Math.max(0.25, Math.min(4.0, (width || 1920) / Math.max(1, height || 1080)));
            if (!this._vignetteTexture || Math.abs(vigRadius - this._bakedVigRadius) > 0.002 || Math.abs(aspect - this._bakedVigAspect) > 0.015) {
                const size = 256;
                const buf = new Uint8Array(size * size * 4);
                const softness = 0.45;
                const inner = Math.max(0.05, vigRadius - softness);
                const outer = vigRadius + softness;
                const invSpan = 1.0 / Math.max(0.0001, outer - inner);
                for (let y = 0; y < size; y++) {
                    let uvy = (((y + 0.5) / size) - 0.5) * 2.0;
                    if (aspect <= 1.0) uvy /= aspect;
                    for (let x = 0; x < size; x++) {
                        let uvx = (((x + 0.5) / size) - 0.5) * 2.0;
                        if (aspect > 1.0) uvx *= aspect;
                        const dist = Math.hypot(uvx, uvy);
                        const t = Math.max(0.0, Math.min(1.0, (dist - inner) * invSpan));
                        const vig = t * t * (3.0 - 2.0 * t);
                        const a = Math.round(vig * 255);
                        const idx = (y * size + x) * 4;
                        buf[idx] = a;
                        buf[idx + 1] = a;
                        buf[idx + 2] = a;
                        buf[idx + 3] = a;
                    }
                }
                if (this._vignetteTexture && typeof this._vignetteTexture.destroy === 'function') {
                    this._vignetteTexture.destroy(true);
                }
                const pma = (PIXI.ALPHA_MODES && PIXI.ALPHA_MODES.PMA !== undefined) ? PIXI.ALPHA_MODES.PMA : 1;
                this._vignetteTexture = PIXI.Texture.fromBuffer(buf, size, size, { alphaMode: pma });
                this.vignetteSprite.texture = this._vignetteTexture;
                this._bakedVigRadius = vigRadius;
                this._bakedVigAspect = aspect;
            }
            this.vignetteSprite.tint = hexToNumber(vigColorHex, 0x020617);
            this.vignetteSprite.alpha = Math.min(1.0, effVigIntensity);
            this.vignetteSprite.width = width;
            this.vignetteSprite.height = height;
            this.vignetteSprite.visible = true;
            return true;
        }

        _updateCausticSprites(width, height, mode, strength, rippleSpacing, userColorHex, userColorNum, effectiveTime) {
            if (typeof PIXI === 'undefined' || !PIXI.TilingSprite || !PIXI.RenderTexture || !PIXI.Graphics) {
                return false;
            }
            const renderer = (PixiUtils && typeof PixiUtils.getRenderer === 'function') ? PixiUtils.getRenderer() : null;
            if (!renderer || typeof renderer.render !== 'function') {
                if (this.causticSprite1) this.causticSprite1.visible = false;
                if (this.causticSprite2) this.causticSprite2.visible = false;
                return false;
            }
            const spacing = Math.max(40, Math.round(rippleSpacing || 160));
            const key = `${spacing}|${userColorHex}|${strength.toFixed(2)}`;
            if (!this._causticTex1 || !this._causticTex2 || this._lastCausticKey !== key) {
                const diagCycles = Math.max(2, Math.round(420 / spacing));
                const tileSize = Math.min(1024, spacing * diagCycles);
                const waveCycles = Math.max(1, Math.round((tileSize * 0.015) / (Math.PI * 2)));
                const freq = (Math.PI * 2 * waveCycles) / tileSize;

                const g1 = new PIXI.Graphics();
                g1.lineStyle(1.8, userColorNum, 0.07 * strength);
                for (let i = -diagCycles - 1; i <= diagCycles * 2 + 1; i++) {
                    const baseY = i * spacing;
                    g1.moveTo(-32, baseY - 32 + Math.sin(-32 * freq) * 14);
                    for (let x = -16; x <= tileSize + 32; x += 16) {
                        g1.lineTo(x, baseY + x + Math.sin(x * freq) * 14);
                    }
                }
                if (this._causticTex1) this._causticTex1.destroy(true);
                this._causticTex1 = PIXI.RenderTexture.create({ width: tileSize, height: tileSize, resolution: 1 });
                renderer.render(g1, { renderTexture: this._causticTex1, clear: true });
                g1.destroy();

                const g2 = new PIXI.Graphics();
                g2.lineStyle(1.4, 0xffffff, 0.05 * strength);
                for (let i = -diagCycles - 1; i <= diagCycles * 2 + 1; i++) {
                    const baseY = i * spacing;
                    g2.moveTo(-32, baseY + (tileSize + 32) + Math.cos(-32 * freq) * 12);
                    for (let x = -16; x <= tileSize + 32; x += 16) {
                        g2.lineTo(x, baseY + (tileSize - x) + Math.cos(x * freq) * 12);
                    }
                }
                if (this._causticTex2) this._causticTex2.destroy(true);
                this._causticTex2 = PIXI.RenderTexture.create({ width: tileSize, height: tileSize, resolution: 1 });
                renderer.render(g2, { renderTexture: this._causticTex2, clear: true });
                g2.destroy();

                this._causticTileSize = tileSize;
                this._lastCausticKey = key;
                if (this.causticSprite1) this.causticSprite1.texture = this._causticTex1;
                if (this.causticSprite2) this.causticSprite2.texture = this._causticTex2;
            }

            if (!this.causticSprite1) {
                this.causticSprite1 = new PIXI.TilingSprite(this._causticTex1, width, height);
                this._insertOverlayLayerChild(this.causticSprite1);
            }
            if (!this.causticSprite2) {
                this.causticSprite2 = new PIXI.TilingSprite(this._causticTex2, width, height);
                this._insertOverlayLayerChild(this.causticSprite2);
            }

            const ts = this._causticTileSize;
            this.causticSprite1.width = width;
            this.causticSprite1.height = height;
            this.causticSprite1.tilePosition.set(Math.sin(effectiveTime * 0.65) * 10, (effectiveTime * 35) % ts);
            this.causticSprite1.visible = true;

            this.causticSprite2.width = width;
            this.causticSprite2.height = height;
            this.causticSprite2.tilePosition.set(Math.cos(effectiveTime * 0.55) * 10, -(effectiveTime * 26) % ts);
            this.causticSprite2.visible = true;
            return true;
        }

        _hideCausticSprites() {
            if (this.causticSprite1) this.causticSprite1.visible = false;
            if (this.causticSprite2) this.causticSprite2.visible = false;
        }

        initPixiFilters() {
            if (typeof PIXI === 'undefined' || !PIXI.filters) return;

            try {
                if (PIXI.filters.AdjustmentFilter) {
                    this.adjustmentFilter = new PIXI.filters.AdjustmentFilter({
                        gamma: 1.0,
                        saturation: 1.0,
                        contrast: 1.0,
                        brightness: 1.0,
                        blue: 1.0
                    });
                }

                if (PIXI.filters.GlowFilter) {
                    this.forcefieldGlowFilter = new PIXI.filters.GlowFilter({
                        distance: 15,
                        outerStrength: 2.4,
                        innerStrength: 0.8,
                        color: 0x38bdf8,
                        quality: 0.5
                    });

                    this.bulbGlowFilter = new PIXI.filters.GlowFilter({
                        distance: 18,
                        outerStrength: 2.8,
                        innerStrength: 1.2,
                        color: 0xef4444,
                        quality: 0.5
                    });
                }
            } catch (err) {
                console.warn('[PixiOverlayManager] PixiFilters init fallback:', err);
            }
        }

        triggerShockwave(worldX, worldY, amplitude = 28, wavelength = 140, speed = 450, radius = 420, force = false) {
            const shockwaveEnabled = force || (typeof waterShockwavesEnabled === 'undefined' || waterShockwavesEnabled);
            if (!shockwaveEnabled) return;
            if (typeof PIXI === 'undefined' || !PIXI.filters || !PIXI.filters.ShockwaveFilter) return;

            try {
                // Convert world coordinates to initial screen coordinates using targetContainer position/scale or camera
                let screenX = worldX;
                let screenY = worldY;
                if (this.targetContainer) {
                    const pos = this.targetContainer.position;
                    const scale = this.targetContainer.scale;
                    screenX = pos.x + worldX * (scale ? scale.x : 1.0);
                    screenY = pos.y + worldY * (scale ? scale.y : 1.0);
                } else if (typeof camera !== 'undefined' && camera) {
                    const zoom = (camera.zoom !== undefined) ? camera.zoom : 1.0;
                    screenX = (worldX - camera.x) * zoom;
                    screenY = (worldY - camera.y) * zoom;
                }

                // Zero-allocation reusable shockwave pool (capped at max 2 instances to prevent fillrate overload)
                if (!this.shockwavePool) this.shockwavePool = [];
                let sw = null;
                for (let i = 0; i < this.shockwavePool.length; i++) {
                    const candidate = this.shockwavePool[i];
                    if (candidate.time >= candidate.maxTime || !candidate.enabled) {
                        sw = candidate;
                        break;
                    }
                }
                if (!sw) {
                    if (this.shockwavePool.length < this.maxShockwaves) {
                        sw = new PIXI.filters.ShockwaveFilter([screenX, screenY], {
                            amplitude: amplitude,
                            wavelength: wavelength,
                            speed: speed,
                            radius: radius
                        });
                        this.shockwavePool.push(sw);
                    } else {
                        // Reuse oldest active instance
                        sw = this.shockwavePool[0];
                    }
                }

                sw.center = [screenX, screenY];
                sw.amplitude = amplitude;
                sw.wavelength = wavelength;
                sw.speed = speed;
                sw.radius = radius;
                sw.time = 0;
                sw.maxTime = radius / Math.max(1, speed);
                sw.isForce = force;
                sw.worldX = worldX;
                sw.worldY = worldY;
                sw.enabled = true;
                this.applyFilters();
            } catch (e) {
                // Shockwave filter fallback
            }
        }

        applyFilters() {
            if (!this.targetContainer) return;
            const filters = this._filtersScratch;
            filters.length = 0;

            // 1. Single-Pass Master Unified Oceanic Shader (bypassed entirely when warp, vignette, and color grading are idle)
            if (this.unifiedOceanicFilter) {
                if (this._oceanicPassActive) filters.push(this.unifiedOceanicFilter);
            } else {
                if (this.vignetteFilter && this.vignetteFilter.enabled) filters.push(this.vignetteFilter);
                if (this.waterWarpFilter && this.waterWarpFilter.enabled) filters.push(this.waterWarpFilter);
                if (this.adjustmentFilter && this.adjustmentFilter.enabled) filters.push(this.adjustmentFilter);
            }

            // 2. High-Performance Pooled Shockwaves
            if (this.shockwavePool && this.shockwavePool.length > 0) {
                for (let i = 0; i < this.shockwavePool.length; i++) {
                    const sw = this.shockwavePool[i];
                    if (sw.time < sw.maxTime && sw.enabled) {
                        filters.push(sw);
                    }
                }
            } else {
                for (let i = 0; i < this.shockwaveFilters.length; i++) {
                    filters.push(this.shockwaveFilters[i]);
                }
            }

            const prev = this.targetContainer.filters;
            if (filters.length === 0) {
                if (prev !== null) this.targetContainer.filters = null;
            } else if (!prev || prev.length !== filters.length) {
                this.targetContainer.filters = filters;
            } else {
                for (let i = 0; i < filters.length; i++) {
                    if (prev[i] !== filters[i]) {
                        this.targetContainer.filters = filters;
                        break;
                    }
                }
            }
        }

        initUnifiedOceanicShader() {
            if (typeof PIXI === 'undefined' || typeof PIXI.Filter !== 'function') return;

            try {
                // High-Performance Unified GLSL Fragment Shader:
                // Merges harmonic water caustics warp, color grading adjustments, and widescreen radial vignette
                // into a single GPU pass to eliminate multi-pass framebuffer thrashing.
                const fragmentShader = `
                    precision mediump float;
                    varying vec2 vTextureCoord;
                    uniform sampler2D uSampler;

                    // 1. Water Caustics / Harmonic Refraction
                    uniform float uTime;
                    uniform float uWarpStrength;
                    uniform float uWarpSpeed;
                    uniform float uWarpFrequency;

                    // 2. Aspect-Corrected Radial Vignette
                    uniform float uVigIntensity;
                    uniform float uVigRadius;
                    uniform float uVigSoftness;
                    uniform float uApplyVignette;
                    uniform vec3 uVigColor;
                    uniform vec2 uVigCenter;
                    uniform vec2 uResolution;

                    // 3. Color Grading Adjustments
                    uniform float uGamma;
                    uniform float uContrast;
                    uniform float uSaturation;
                    uniform float uBrightness;
                    uniform float uBlue;

                    void main(void) {
                        vec2 coord = vTextureCoord;

                        // 1. Single-tap harmonic underwater light refraction
                        if (uWarpStrength > 0.0001) {
                            float time = uTime * uWarpSpeed;
                            vec2 distortion;
                            distortion.x = sin(coord.y * uWarpFrequency * 16.0 + time * 1.6) * cos(coord.x * uWarpFrequency * 10.0 + time * 0.9);
                            distortion.y = cos(coord.x * uWarpFrequency * 16.0 + time * 1.4) * sin(coord.y * uWarpFrequency * 10.0 + time * 1.1);

                            vec2 warpOffset = distortion * (0.003 * uWarpStrength);
                            coord = clamp(coord + warpOffset, 0.0, 1.0);
                        }
                        gl_FragColor = texture2D(uSampler, coord);

                        // 2. Color Grading (Contrast, Saturation, Brightness, Blue Tint, Gamma)
                        vec3 rgb = gl_FragColor.rgb;
                        if (abs(uContrast - 1.0) > 0.001 || abs(uBrightness - 1.0) > 0.001) {
                            rgb = (rgb - 0.5) * uContrast + 0.5;
                            rgb *= uBrightness;
                        }
                        if (abs(uSaturation - 1.0) > 0.001) {
                            float gray = dot(rgb, vec3(0.299, 0.587, 0.114));
                            rgb = mix(vec3(gray), rgb, uSaturation);
                        }
                        if (abs(uBlue - 1.0) > 0.001) {
                            rgb.b *= uBlue;
                        }
                        if (abs(uGamma - 1.0) > 0.001) {
                            rgb = pow(max(rgb, vec3(0.0)), vec3(1.0 / max(0.1, uGamma)));
                        }
                        rgb = clamp(rgb, 0.0, 1.0);

                        // 3. Aspect-Ratio Corrected Radial Vignette (skipped when vignetteSprite draws directly)
                        float vigStrength = uVigIntensity * uApplyVignette;
                        if (vigStrength > 0.001) {
                            vec2 uv = (vTextureCoord - uVigCenter) * 2.0;
                            float aspect = uResolution.x / max(1.0, uResolution.y);
                            if (aspect > 1.0) {
                                uv.x *= aspect;
                            } else {
                                uv.y /= aspect;
                            }

                            float dist = length(uv);
                            float inner = max(0.05, uVigRadius - uVigSoftness);
                            float outer = uVigRadius + uVigSoftness;
                            float vig = smoothstep(inner, outer, dist);
                            rgb = mix(rgb, uVigColor, vig * vigStrength);
                        }

                        gl_FragColor.rgb = rgb;
                    }
                `;

                this.unifiedOceanicFilter = new PIXI.Filter(null, fragmentShader, {
                    uTime: 0.0,
                    uWarpStrength: 0.50,
                    uWarpSpeed: 1.0,
                    uWarpFrequency: 1.0,
                    uVigIntensity: 0.40,
                    uVigRadius: 0.85,
                    uVigSoftness: 0.45,
                    uApplyVignette: 1.0,
                    uVigColor: [0.008, 0.024, 0.09],
                    uVigCenter: [0.5, 0.5],
                    uResolution: [1920, 1080],
                    uGamma: 1.0,
                    uContrast: 1.0,
                    uSaturation: 1.0,
                    uBrightness: 1.0,
                    uBlue: 1.0
                });
            } catch (err) {
                console.warn('[PixiOverlayManager] Unified Oceanic Shader compile fallback:', err);
                this.unifiedOceanicFilter = null;
            }
        }

        /**
         * Global active player daze strength (0..1), including 1.0s fade-out after daze ends.
         */
        getActiveDazeStrength() {
            if (typeof player === 'undefined' || !player || player.isDead) return 0.0;
            if (typeof player.getDazeEffectStrength === 'function') {
                return player.getDazeEffectStrength();
            }
            return Math.max(0.0, Math.min(1.0, (Number(player.dazeValue) || 0) / 100.0));
        }

        /**
         * Reads the active player whale's head-ink overlay status into outState without allocating.
         */
        getActiveHeadInkState(outState) {
            const st = outState || this._inkStateScratch;
            st.active = false;
            st.strength = 0.0;
            st.dissolveP = 0.0;
            st.isDissolving = false;
            st.slideDir = 1;
            st.seed = 0.0;

            if (typeof player === 'undefined' || !player || player.isDead || player.isSquid) {
                return st;
            }
            const segs = player.inkedSegments;
            const headSlot = (segs && segs.length > 0 && segs[0] && segs[0].active) ? segs[0] : null;
            if (!headSlot) return st;

            const isDissolving = (headSlot.holdTimer <= 0 && headSlot.dissolveTimer > 0);
            const dissolveP = isDissolving ? Math.max(0.0, Math.min(1.0, (headSlot.dissolveTimer || 0) / 1.0)) : 0.0;
            const strength = (typeof player.getHeadInkEffectStrength === 'function')
                ? player.getHeadInkEffectStrength()
                : (isDissolving ? Math.max(0.0, 1.0 - dissolveP * dissolveP * (3.0 - 2.0 * dissolveP)) : 1.0);

            st.active = true;
            st.strength = Math.max(0.0, Math.min(1.0, strength));
            st.dissolveP = dissolveP;
            st.isDissolving = isDissolving;
            st.slideDir = (headSlot.slideDir && headSlot.slideDir < 0) ? -1 : 1;
            st.seed = (typeof headSlot.seed === 'number') ? headSlot.seed : 0.0;
            return st;
        }

        /**
         * Combined moving-entity unfocused blur strength (0..1) triggered by either daze or whale head ink.
         */
        getActiveUnfocusedBlurStrength() {
            const dazeStrength = this.getActiveDazeStrength();
            const inkState = this.getActiveHeadInkState(this._inkStateScratch);
            return Math.max(dazeStrength, inkState.active ? inkState.strength : 0.0);
        }

        _ensureInkShaderResources() {
            if (this._inkScreenMesh && this._inkScreenShader) return true;
            if (typeof PIXI === 'undefined' || !PIXI.Program || !PIXI.Geometry || !PIXI.Shader || !PIXI.Mesh) {
                return false;
            }
            try {
                if (!this._inkScreenProgram) {
                    this._inkScreenProgram = new PIXI.Program(_INK_SCREEN_VERT, _INK_SCREEN_FRAG);
                }
                if (!this._inkScreenGeom) {
                    this._inkScreenGeom = new PIXI.Geometry()
                        .addAttribute('aVertexPosition', new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)
                        .addAttribute('aTextureCoord', new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)
                        .addIndex([0, 1, 2, 0, 2, 3]);
                }
                if (!this._inkScreenShader) {
                    this._inkScreenShader = new PIXI.Shader(this._inkScreenProgram, {
                        uResolution: this._inkResVec,
                        uPlayerUV: this._inkPlayerUVVec,
                        uTime: 0.0,
                        uStrength: 0.0,
                        uDissolve: 0.0,
                        uSplotchesEnabled: 0.0,
                        uWipeDir: this._inkWipeDirVec,
                        uGlobCount: _INK_GLOB_COUNT,
                        uGlobs: this._inkGlobVecBuf,
                        uGlobVel: this._inkGlobVelBuf
                    });
                }
                if (!this._inkScreenMesh) {
                    const triMode = PIXI.DRAW_MODES ? PIXI.DRAW_MODES.TRIANGLES : 4;
                    this._inkScreenMesh = new PIXI.Mesh(this._inkScreenGeom, this._inkScreenShader, null, triMode);
                    this._inkScreenMesh.visible = false;
                    this._insertAfterOverlayGraphics(this._inkScreenMesh);
                }
                return true;
            } catch (err) {
                console.warn('[PixiOverlayManager] Ink screen shader init fallback:', err);
                return false;
            }
        }

        _initInkPhysicsGlobs(slideDir, seed) {
            const flipSign = (slideDir < 0) ? -1 : 1;
            const seedBias = (seed - 0.5) * 0.12;
            const originX = -flipSign * 0.08;
            const originY = -0.04;
            for (let i = 0; i < _INK_GLOB_COUNT; i++) {
                const sd = _INK_PHYS_GLOB_SEEDS[i];
                const g = this._inkGlobs[i];
                const tx = sd.tx * flipSign + ((i % 2 === 0) ? seedBias : -seedBias * 0.6);
                const ty = sd.ty;
                const ang = (flipSign > 0) ? sd.ang : (Math.PI - sd.ang);
                g.targetX = tx;
                g.targetY = ty;
                g.targetR = sd.tr;
                g.baseStretch = sd.stretch;
                g.delay = sd.delay;
                g.dripRate = sd.drip;
                g.dirX = Math.cos(ang);
                g.dirY = Math.sin(ang);

                const dx = tx - originX;
                const dy = ty - originY;
                g.x = originX + dx * 0.25;
                g.y = originY + dy * 0.25;
                g.vx = dx * 5.2;
                g.vy = dy * 5.2;
                g.radius = 0.0;
                g.stretch = sd.stretch;
            }
        }

        _stepInkPhysics(safeDt, inkState) {
            const flipSign = (this._inkSlideDir < 0) ? -1 : 1;
            const wipeNx = flipSign * 0.92;
            const wipeNy = -0.39;
            this._inkWipeDirVec[0] = wipeNx;
            this._inkWipeDirVec[1] = wipeNy;

            const drag = Math.exp(-7.4 * safeDt);
            const dissolveP = inkState.dissolveP;
            const isDissolving = (dissolveP > 0.001);
            let maxActiveGlob = 0;

            for (let i = 0; i < _INK_GLOB_COUNT; i++) {
                const g = this._inkGlobs[i];
                const baseIdx = i * 4;

                if (!isDissolving) {
                    const localT = (this._inkSplatElapsed - g.delay) / _INK_GLOB_SPLAT_DUR;
                    if (localT <= 0.0) {
                        g.radius = 0.0;
                        this._inkGlobVecBuf[baseIdx] = g.x;
                        this._inkGlobVecBuf[baseIdx + 1] = g.y;
                        this._inkGlobVecBuf[baseIdx + 2] = 0.0;
                        this._inkGlobVecBuf[baseIdx + 3] = 1.0;
                        continue;
                    }
                    const tc = Math.min(1.0, localT);
                    const smoothT = tc * tc * (3.0 - 2.0 * tc);
                    const overshoot = (localT < 1.0) ? (0.16 * Math.sin(tc * Math.PI)) : 0.0;
                    const pulse = 1.0 + 0.025 * Math.sin(this.internalTime * 2.3 + g.phase);
                    g.radius = g.targetR * (0.28 + 0.72 * smoothT + overshoot) * pulse;

                    // Splash velocity decelerating against screen lens + soft spring lock + gentle gravity drip creep
                    g.vx *= drag;
                    g.vy *= drag;
                    const springX = (g.targetX - g.x) * 8.5;
                    const springY = (g.targetY - g.y) * 8.5;
                    g.vx += springX * safeDt;
                    g.vy += (springY + g.dripRate) * safeDt;
                    g.x += g.vx * safeDt;
                    g.y += g.vy * safeDt;

                    // Gravity drip creep shifts target slightly downward over the hold duration
                    g.targetY = Math.min(0.62, g.targetY + g.dripRate * 0.42 * safeDt);
                    const spd = Math.hypot(g.vx, g.vy);
                    g.stretch = g.baseStretch + Math.min(0.75, spd * 0.28);
                } else {
                    // Wipe impulse + evaporation physics independent of player movement
                    const wipeProj = Math.max(0.0, Math.min(1.0, 0.5 + (g.x * wipeNx + g.y * wipeNy) * 0.65));
                    const uStart = wipeProj * 0.40;
                    const u = Math.max(0.0, Math.min(1.0, (dissolveP - uStart) / 0.60));
                    const uEase = u * u * (3.0 - 2.0 * u);

                    g.vx += wipeNx * (1.85 * uEase) * safeDt;
                    g.vy += wipeNy * (1.85 * uEase) * safeDt;
                    g.x += g.vx * safeDt;
                    g.y += g.vy * safeDt;
                    g.radius = Math.max(0.0, g.targetR * (1.0 - 0.85 * uEase));
                    g.stretch = g.baseStretch + 0.85 * Math.sin(u * Math.PI);
                    if (u > 0.05) {
                        g.dirX = wipeNx;
                        g.dirY = wipeNy;
                    }
                }

                this._inkGlobVecBuf[baseIdx] = g.x;
                this._inkGlobVecBuf[baseIdx + 1] = g.y;
                this._inkGlobVecBuf[baseIdx + 2] = g.radius;
                this._inkGlobVecBuf[baseIdx + 3] = g.stretch;

                this._inkGlobVelBuf[baseIdx] = g.dirX;
                this._inkGlobVelBuf[baseIdx + 1] = g.dirY;
                this._inkGlobVelBuf[baseIdx + 2] = g.stretch;
                this._inkGlobVelBuf[baseIdx + 3] = g.phase;
                if (g.radius > 0.002) maxActiveGlob = i + 1;
            }
            this._inkActiveGlobCount = maxActiveGlob;
        }

        _hideInkScreenShader() {
            if (this._inkScreenMesh) this._inkScreenMesh.visible = false;
            if (this._inkScreenShader && this._inkScreenShader.uniforms) {
                this._inkScreenShader.uniforms.uStrength = 0.0;
                this._inkScreenShader.uniforms.uDissolve = 0.0;
                this._inkScreenShader.uniforms.uSplotchesEnabled = 0.0;
            }
        }

        _updateHeadInkShader(width, height, safeDt, pScreenX, pScreenY, inkStrength, inkState) {
            if (!inkState.active || inkStrength <= 0.001) {
                this._hideInkScreenShader();
                return;
            }
            if (!this._ensureInkShaderResources()) return;

            const showSplotches = Boolean(this.inkScreenSplotchesEnabled);
            if (showSplotches) {
                this._stepInkPhysics(safeDt, inkState);
            }

            this._inkResVec[0] = Math.max(1, width || 1920);
            this._inkResVec[1] = Math.max(1, height || 1080);
            this._inkPlayerUVVec[0] = Math.max(0.0, Math.min(1.0, pScreenX / this._inkResVec[0]));
            this._inkPlayerUVVec[1] = Math.max(0.0, Math.min(1.0, pScreenY / this._inkResVec[1]));

            const u = this._inkScreenShader.uniforms;
            u.uResolution = this._inkResVec;
            u.uPlayerUV = this._inkPlayerUVVec;
            u.uTime = this.internalTime;
            u.uStrength = inkStrength;
            u.uDissolve = showSplotches ? inkState.dissolveP : 0.0;
            u.uSplotchesEnabled = showSplotches ? 1.0 : 0.0;
            u.uWipeDir = this._inkWipeDirVec;
            u.uGlobCount = showSplotches ? this._inkActiveGlobCount : 0;
            u.uGlobs = this._inkGlobVecBuf;
            u.uGlobVel = this._inkGlobVelBuf;

            this._inkScreenMesh.position.set(0, 0);
            this._inkScreenMesh.scale.set(this._inkResVec[0], this._inkResVec[1]);
            this._inkScreenMesh.visible = true;
        }

        /**
         * Single-pass GPU blur applied to moving entities:
         * - Fast 4-tap bilinear 3x3 Gaussian softening for steady subtle entity blur (uEntityBlur).
         * - Full radial distance wobble blur while dazed or head-inked (uDazeStrength).
         */
        initDazeBlurShader() {
            if (typeof PIXI === 'undefined' || typeof PIXI.Filter !== 'function') return;
            try {
                const fragmentShader = `
                    precision highp float;
                    varying vec2 vTextureCoord;
                    uniform sampler2D uSampler;
                    uniform vec4 inputSize;
                    uniform vec4 outputFrame;
                    uniform vec2 uPlayerUV;
                    uniform vec2 uResolution;
                    uniform float uDazeStrength;
                    uniform float uEntityBlur;
                    uniform float uTime;
                    uniform vec2 uInnerRot;
                    uniform vec2 uOuterRot;

                    void main(void) {
                        vec4 center = texture2D(uSampler, vTextureCoord);
                        if (uDazeStrength <= 0.001) {
                            if (uEntityBlur <= 0.001) {
                                gl_FragColor = center;
                                return;
                            }
                            // Fast 4-tap bilinear Gaussian (3x3 [1,2,1; 2,4,2; 1,2,1]/16)
                            // 0.03 -> 3% axial, 0.05 -> 5% axial; radius scales smoothly above 12.5%.
                            float t = clamp(uEntityBlur * 8.0, 0.0, 1.0);
                            float radius = 0.5 + max(0.0, uEntityBlur - 0.125) * 10.0;
                            vec2 texelStep = inputSize.zw * radius;
                            vec2 maxUv = max(vec2(0.0), outputFrame.zw * inputSize.zw - inputSize.zw * 0.5);
                            vec4 blurAcc = (
                                texture2D(uSampler, clamp(vTextureCoord + vec2(-texelStep.x, -texelStep.y), vec2(0.0), maxUv)) +
                                texture2D(uSampler, clamp(vTextureCoord + vec2( texelStep.x, -texelStep.y), vec2(0.0), maxUv)) +
                                texture2D(uSampler, clamp(vTextureCoord + vec2(-texelStep.x,  texelStep.y), vec2(0.0), maxUv)) +
                                texture2D(uSampler, clamp(vTextureCoord + vec2( texelStep.x,  texelStep.y), vec2(0.0), maxUv))
                            ) * 0.25;
                            gl_FragColor = mix(center, blurAcc, t);
                            return;
                        }
                        float aspect = uResolution.x / max(1.0, uResolution.y);
                        vec2 delta = (vTextureCoord - uPlayerUV) * vec2(aspect, 1.0);
                        float dist = length(delta);

                        // Minimal blur near the player; super blurry as moving objects get farther away
                        float distFactor = smoothstep(0.05, 0.68, dist);
                        float blurPx = max(uEntityBlur * 16.0, uDazeStrength * (1.0 + 36.0 * pow(distFactor, 1.25)));
                        vec2 texel = blurPx / max(uResolution, vec2(1.0));

                        float wobble = sin(uTime * 6.5) * 0.18 * distFactor * uDazeStrength;
                        vec2 centerCoord = clamp(vTextureCoord + vec2(wobble * 0.012, 0.0), 0.0, 1.0);

                        vec4 acc = texture2D(uSampler, centerCoord) * 1.4;
                        float wSum = 1.4;

                        vec2 texelInner = texel * 0.48;
                        vec2 rIn = uInnerRot;
                        mat2 rotIn = mat2(rIn.x, rIn.y, -rIn.y, rIn.x);
                        // Pre-computed unit hex directions rotated once via CPU sin/cos (eliminates 12 per-pixel trig calls)
                        acc += texture2D(uSampler, clamp(vTextureCoord + (rotIn * vec2( 1.0,  0.0))       * texelInner, 0.0, 1.0));
                        acc += texture2D(uSampler, clamp(vTextureCoord + (rotIn * vec2( 0.5,  0.8660254)) * texelInner, 0.0, 1.0));
                        acc += texture2D(uSampler, clamp(vTextureCoord + (rotIn * vec2(-0.5,  0.8660254)) * texelInner, 0.0, 1.0));
                        acc += texture2D(uSampler, clamp(vTextureCoord + (rotIn * vec2(-1.0,  0.0))       * texelInner, 0.0, 1.0));
                        acc += texture2D(uSampler, clamp(vTextureCoord + (rotIn * vec2(-0.5, -0.8660254)) * texelInner, 0.0, 1.0));
                        acc += texture2D(uSampler, clamp(vTextureCoord + (rotIn * vec2( 0.5, -0.8660254)) * texelInner, 0.0, 1.0));
                        wSum += 6.0;

                        vec2 rOut = uOuterRot;
                        mat2 rotOut = mat2(rOut.x, rOut.y, -rOut.y, rOut.x);
                        // Pre-computed unit decagon directions rotated once via CPU sin/cos (eliminates 20 per-pixel trig calls)
                        acc += texture2D(uSampler, clamp(vTextureCoord + (rotOut * vec2( 1.0,        0.0))        * texel, 0.0, 1.0)) * 0.72;
                        acc += texture2D(uSampler, clamp(vTextureCoord + (rotOut * vec2( 0.8090170,  0.5877853)) * texel, 0.0, 1.0)) * 0.72;
                        acc += texture2D(uSampler, clamp(vTextureCoord + (rotOut * vec2( 0.3090170,  0.9510565)) * texel, 0.0, 1.0)) * 0.72;
                        acc += texture2D(uSampler, clamp(vTextureCoord + (rotOut * vec2(-0.3090170,  0.9510565)) * texel, 0.0, 1.0)) * 0.72;
                        acc += texture2D(uSampler, clamp(vTextureCoord + (rotOut * vec2(-0.8090170,  0.5877853)) * texel, 0.0, 1.0)) * 0.72;
                        acc += texture2D(uSampler, clamp(vTextureCoord + (rotOut * vec2(-1.0,        0.0))        * texel, 0.0, 1.0)) * 0.72;
                        acc += texture2D(uSampler, clamp(vTextureCoord + (rotOut * vec2(-0.8090170, -0.5877853)) * texel, 0.0, 1.0)) * 0.72;
                        acc += texture2D(uSampler, clamp(vTextureCoord + (rotOut * vec2(-0.3090170, -0.9510565)) * texel, 0.0, 1.0)) * 0.72;
                        acc += texture2D(uSampler, clamp(vTextureCoord + (rotOut * vec2( 0.3090170, -0.9510565)) * texel, 0.0, 1.0)) * 0.72;
                        acc += texture2D(uSampler, clamp(vTextureCoord + (rotOut * vec2( 0.8090170, -0.5877853)) * texel, 0.0, 1.0)) * 0.72;
                        wSum += 7.2;

                        gl_FragColor = acc / wSum;
                    }
                `;

                this.dazeBlurFilter = new PIXI.Filter(null, fragmentShader, {
                    uPlayerUV: this._dazePlayerUV,
                    uResolution: this._dazeResVec,
                    uDazeStrength: 0.0,
                    uEntityBlur: 0.0,
                    uTime: 0.0,
                    uInnerRot: this._dazeInnerRot,
                    uOuterRot: this._dazeOuterRot
                });
                this._dazeFilterArray = [this.dazeBlurFilter];
            } catch (err) {
                console.warn('[PixiOverlayManager] Daze Blur Shader compile fallback:', err);
                this.dazeBlurFilter = null;
                this._dazeFilterArray = null;
            }
        }

        /**
         * Update moving-object blur filter (bypassed cleanly when both dazeStrength and entityBlur <= 0.001).
         */
        updateDazeBlur(movingContainer, width, height, pScreenX, pScreenY, dazeStrength, screenRect = null, entityBlur = 0.0) {
            if (!movingContainer) return;
            const baseBlur = (typeof entityBlur === 'number' && entityBlur > 0.001) ? entityBlur : 0.0;
            const active = ((dazeStrength > 0.001 || baseBlur > 0.001) && this.dazeBlurFilter && this._dazeFilterArray);
            if (!active) {
                if (this._dazeBlurActive || movingContainer.filters !== null) {
                    movingContainer.filters = null;
                    movingContainer.filterArea = null;
                    this._dazeBlurActive = false;
                }
                return;
            }

            const w = Math.max(1, width || 1920);
            const h = Math.max(1, height || 1080);
            this._dazeResVec[0] = w;
            this._dazeResVec[1] = h;
            this._dazePlayerUV[0] = Math.max(0.0, Math.min(1.0, (pScreenX !== undefined ? pScreenX : w * 0.5) / w));
            this._dazePlayerUV[1] = Math.max(0.0, Math.min(1.0, (pScreenY !== undefined ? pScreenY : h * 0.5) / h));

            const u = this.dazeBlurFilter.uniforms;
            u.uPlayerUV = this._dazePlayerUV;
            u.uResolution = this._dazeResVec;
            u.uDazeStrength = dazeStrength;
            u.uEntityBlur = baseBlur;
            u.uTime = this.internalTime;
            if (dazeStrength > 0.001) {
                const inAng = this.internalTime * 1.2;
                const outAng = -this.internalTime * 0.9;
                this._dazeInnerRot[0] = Math.cos(inAng);
                this._dazeInnerRot[1] = Math.sin(inAng);
                this._dazeOuterRot[0] = Math.cos(outAng);
                this._dazeOuterRot[1] = Math.sin(outAng);
                u.uInnerRot = this._dazeInnerRot;
                u.uOuterRot = this._dazeOuterRot;
            }

            if (screenRect) movingContainer.filterArea = screenRect;
            if (movingContainer.filters !== this._dazeFilterArray) {
                movingContainer.filters = this._dazeFilterArray;
            }
            this._dazeBlurActive = true;
        }

        /**
         * Single-pass GPU 4-tap bilinear Gaussian blur for terrain, props, and foliage layers.
         */
        initEnvBlurShader() {
            if (typeof PIXI === 'undefined' || typeof PIXI.Filter !== 'function') return;
            try {
                const fragmentShader = `
                    precision highp float;
                    varying vec2 vTextureCoord;
                    uniform sampler2D uSampler;
                    uniform vec4 inputSize;
                    uniform vec4 outputFrame;
                    uniform float uBlurAmount;
                    uniform float uFloorDepth;

                    void main(void) {
                        vec4 center = texture2D(uSampler, vTextureCoord);
                        float effBlur = max(uBlurAmount, clamp(uFloorDepth, 0.0, 1.0) * 0.42);
                        if (effBlur <= 0.001) {
                            gl_FragColor = center;
                            return;
                        }
                        // Fast 4-tap bilinear Gaussian (3x3 [1,2,1; 2,4,2; 1,2,1]/16)
                        float t = clamp(effBlur * 8.0, 0.0, 1.0);
                        float radius = 0.5 + max(0.0, effBlur - 0.125) * 10.0;
                        vec2 texelStep = inputSize.zw * radius;
                        vec2 maxUv = max(vec2(0.0), outputFrame.zw * inputSize.zw - inputSize.zw * 0.5);
                        vec4 blurAcc = (
                            texture2D(uSampler, clamp(vTextureCoord + vec2(-texelStep.x, -texelStep.y), vec2(0.0), maxUv)) +
                            texture2D(uSampler, clamp(vTextureCoord + vec2( texelStep.x, -texelStep.y), vec2(0.0), maxUv)) +
                            texture2D(uSampler, clamp(vTextureCoord + vec2(-texelStep.x,  texelStep.y), vec2(0.0), maxUv)) +
                            texture2D(uSampler, clamp(vTextureCoord + vec2( texelStep.x,  texelStep.y), vec2(0.0), maxUv))
                        ) * 0.25;
                        gl_FragColor = mix(center, blurAcc, t);
                    }
                `;

                this.envBlurFilter = new PIXI.Filter(null, fragmentShader, {
                    uBlurAmount: 0.0,
                    uFloorDepth: 0.0
                });
                this._envFilterArray = [this.envBlurFilter];
            } catch (err) {
                console.warn('[PixiOverlayManager] Environment Blur Shader compile fallback:', err);
                this.envBlurFilter = null;
                this._envFilterArray = null;
            }
        }

        /**
         * Shared unified floorDepth depth-illusion shader (reuses FloorDepthFilter from pixi_volumetric_shader.js).
         */
        initFloorDepthShader() {
            const DepthCls = (typeof FloorDepthFilter === 'function')
                ? FloorDepthFilter
                : ((typeof globalThis !== 'undefined' && typeof globalThis.FloorDepthFilter === 'function') ? globalThis.FloorDepthFilter : null);
            if (!DepthCls) return;
            try {
                this.floorDepthFilter = new DepthCls(0);
            } catch (err) {
                console.warn('[PixiOverlayManager] FloorDepth Shader compile fallback:', err);
                this.floorDepthFilter = null;
            }
        }

        /**
         * Apply unified floorDepth water ripple, depth blur, and slight darkening to a target container.
         * Supports clamping to ground depth (40) and safely shares the filter across floor/decal containers.
         * Cleanly bypasses container filters when floorDepth <= 0.5.
         */
        updateFloorDepth(targetContainer, floorDepth = 0, screenRect = null, width = 1920, height = 1080) {
            if (!targetContainer) return;
            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            const fd = (typeof floorDepth === 'number' && Number.isFinite(floorDepth)) ? Math.max(0, Math.min(groundDepth, floorDepth)) : 0;
            const active = (fd > 0.5 && this.floorDepthFilter && this.floorDepthFilter.filter && this.floorDepthFilter.filterArray);
            if (!active) {
                if (targetContainer.filters !== null && targetContainer.filters !== undefined) {
                    targetContainer.filters = null;
                    targetContainer.filterArea = null;
                }
                return;
            }
            const warpStrength = (typeof waterWarpStrength !== 'undefined') ? waterWarpStrength : 0.50;
            const warpSpeed = (typeof waterWarpSpeed !== 'undefined') ? waterWarpSpeed : 1.0;
            const warpFreq = (typeof waterWarpFrequency !== 'undefined') ? waterWarpFrequency : 1.0;
            this.floorDepthFilter.update(fd, this.internalTime, warpStrength, warpSpeed, warpFreq, width, height);
            if (screenRect) targetContainer.filterArea = screenRect;
            if (targetContainer.filters !== this.floorDepthFilter.filterArray) {
                targetContainer.filters = this.floorDepthFilter.filterArray;
            }
            this._floorDepthActive = true;
        }

        /**
         * Update terrain/props/foliage blur filter (bypassed cleanly when envBlur <= 0.001).
         */
        updateEnvironmentBlur(envContainer, fgFoliageContainer, envBlur = 0.0, screenRect = null) {
            const blurVal = (typeof envBlur === 'number' && envBlur > 0.001) ? envBlur : 0.0;
            const active = (blurVal > 0.001 && this.envBlurFilter && this._envFilterArray);
            if (!active) {
                if (this._envBlurActive || (envContainer && envContainer.filters !== null)) {
                    if (envContainer) {
                        envContainer.filters = null;
                        envContainer.filterArea = null;
                    }
                    if (fgFoliageContainer) {
                        fgFoliageContainer.filters = null;
                        fgFoliageContainer.filterArea = null;
                    }
                    this._envBlurActive = false;
                }
                return;
            }

            this.envBlurFilter.uniforms.uBlurAmount = blurVal;
            if (envContainer) {
                if (screenRect) envContainer.filterArea = screenRect;
                if (envContainer.filters !== this._envFilterArray) {
                    envContainer.filters = this._envFilterArray;
                }
            }
            if (fgFoliageContainer) {
                if (screenRect) fgFoliageContainer.filterArea = screenRect;
                if (fgFoliageContainer.filters !== this._envFilterArray) {
                    fgFoliageContainer.filters = this._envFilterArray;
                }
            }
            this._envBlurActive = true;
        }

        initVignetteShader() {
            if (typeof PIXI === 'undefined' || typeof PIXI.Filter !== 'function') return;

            try {
                // GLSL Fragment Shader: Aspect-ratio corrected smooth Hermite radial depth darkening
                const fragmentShader = `
                    precision mediump float;
                    varying vec2 vTextureCoord;
                    uniform sampler2D uSampler;
                    uniform float uIntensity;
                    uniform float uRadius;
                    uniform float uSoftness;
                    uniform vec3 uColor;
                    uniform vec2 uVigCenter;
                    uniform vec2 uResolution;

                    void main(void) {
                        vec4 color = texture2D(uSampler, vTextureCoord);
                        if (uIntensity <= 0.001) {
                            gl_FragColor = color;
                            return;
                        }

                        // Normalized UV centered at uVigCenter (screen center normally, player UV while inked)
                        vec2 uv = (vTextureCoord - uVigCenter) * 2.0;

                        // Widescreen Aspect-Ratio Correction
                        float aspect = uResolution.x / max(1.0, uResolution.y);
                        if (aspect > 1.0) {
                            uv.x *= aspect;
                        } else {
                            uv.y /= aspect;
                        }

                        float dist = length(uv);
                        float inner = max(0.05, uRadius - uSoftness);
                        float outer = uRadius + uSoftness;
                        float vig = smoothstep(inner, outer, dist);

                        // Mix pixel color with custom vignette shader color
                        color.rgb = mix(color.rgb, uColor, vig * uIntensity);
                        gl_FragColor = color;
                    }
                `;

                this.vignetteFilter = new PIXI.Filter(null, fragmentShader, {
                    uIntensity: 0.40,
                    uRadius: 0.85,
                    uSoftness: 0.45,
                    uColor: [0.008, 0.024, 0.09],
                    uVigCenter: [0.5, 0.5],
                    uResolution: [1920, 1080]
                });
            } catch (err) {
                console.warn('[PixiOverlayManager] Vignette Shader compile fallback:', err);
                this.vignetteFilter = null;
            }
        }

        initWaterWarpShader() {
            if (typeof PIXI === 'undefined' || typeof PIXI.Filter !== 'function') return;

            try {
                // GLSL Fragment Shader: Harmonic light bending & underwater refraction with chromatic dispersion
                const fragmentShader = `
                    precision mediump float;
                    varying vec2 vTextureCoord;
                    uniform sampler2D uSampler;
                    uniform float uTime;
                    uniform float uStrength;
                    uniform float uSpeed;
                    uniform float uFrequency;
                    uniform float uFloorDepth;
                    uniform vec2 uResolution;

                    void main(void) {
                        float effStrength = max(uStrength, clamp(uFloorDepth, 0.0, 1.0) * 0.65);
                        if (effStrength <= 0.0001) {
                            gl_FragColor = texture2D(uSampler, vTextureCoord);
                            return;
                        }

                        vec2 coord = vTextureCoord;
                        float time = uTime * uSpeed;

                        // Harmonic underwater light refraction caustic distortion
                        vec2 distortion;
                        distortion.x = sin(coord.y * uFrequency * 16.0 + time * 1.6) * cos(coord.x * uFrequency * 10.0 + time * 0.9);
                        distortion.y = cos(coord.x * uFrequency * 16.0 + time * 1.4) * sin(coord.y * uFrequency * 10.0 + time * 1.1);

                        // Dynamic wave warp vector scaled by strength (0.003 so that 50% strength equals the original 10% distortion baseline)
                        vec2 warpOffset = distortion * (0.003 * effStrength);

                        // Underwater chromatic dispersion (refraction bends wavelengths slightly differently)
                        vec2 redCoord   = clamp(coord + warpOffset * 1.15, 0.0, 1.0);
                        vec2 greenCoord = clamp(coord + warpOffset,        0.0, 1.0);
                        vec2 blueCoord  = clamp(coord + warpOffset * 0.85, 0.0, 1.0);

                        float r = texture2D(uSampler, redCoord).r;
                        float g = texture2D(uSampler, greenCoord).g;
                        float b = texture2D(uSampler, blueCoord).b;
                        float a = texture2D(uSampler, greenCoord).a;

                        gl_FragColor = vec4(r, g, b, a);
                    }
                `;

                this.waterWarpFilter = new PIXI.Filter(null, fragmentShader, {
                    uTime: 0.0,
                    uStrength: 0.50,
                    uSpeed: 1.0,
                    uFrequency: 1.0,
                    uFloorDepth: 0.0,
                    uResolution: [1920, 1080]
                });
                this.waterWarpFilter.enabled = false;
            } catch (err) {
                console.warn('[PixiOverlayManager] Water Warp Shader compile fallback:', err);
                this.waterWarpFilter = null;
            }
        }

        resize(w, h) {
            this._resVec[0] = w;
            this._resVec[1] = h;
            if (this.targetContainer && this.targetContainer.filterArea) {
                this.targetContainer.filterArea.width = w;
                this.targetContainer.filterArea.height = h;
            }
            if (this.unifiedOceanicFilter && this.unifiedOceanicFilter.uniforms) {
                this.unifiedOceanicFilter.uniforms.uResolution = this._resVec;
            }
            if (this.vignetteFilter && this.vignetteFilter.uniforms) {
                this.vignetteFilter.uniforms.uResolution = this._resVec;
            }
            if (this.waterWarpFilter && this.waterWarpFilter.uniforms) {
                this.waterWarpFilter.uniforms.uResolution = this._resVec;
            }
        }

        updateScreenOverlay(width, height, dt, pScreenX, pScreenY) {
            if (!this.overlayGraphics) return;
            const safeDt = (typeof dt === 'number' && dt > 0 && dt < 0.25) ? dt : 0.016;
            this.internalTime += dt;
            this.overlayGraphics.clear();

            // 1. Native Dynamic Water Shader Profiles
            const mode = (typeof waterShader !== 'undefined') ? waterShader : 'simple';
            const strength = (typeof waterShaderStrength !== 'undefined') ? waterShaderStrength : 1.0;
            const speed = (typeof waterShaderSpeed !== 'undefined') ? waterShaderSpeed : 1.0;
            const userColorHex = (typeof waterShaderColor !== 'undefined') ? waterShaderColor : '#38bdf8';
            const userColorNum = hexToNumber(userColorHex, 0x38bdf8);

            if (mode !== 'none' && strength > 0.01) {
                const effectiveTime = this.internalTime * speed;

                // PROFILE 1: Tropical Caustics (Dual-Layer Honeycomb Ripples via Seamless Tiled GPU Sprites)
                if (mode === 'simple' || mode === 'caustics_vibrant') {
                    const rippleSpacing = (typeof waterShaderScale !== 'undefined') ? waterShaderScale : 160;
                    const usedTiled = this._updateCausticSprites(width, height, mode, strength, rippleSpacing, userColorHex, userColorNum, effectiveTime);
                    if (!usedTiled) {
                        const numLines = Math.ceil((width + height) / rippleSpacing) + 3;

                        // Wave Layer 1
                        this.overlayGraphics.lineStyle(1.8, userColorNum, 0.07 * strength);
                        for (let i = 0; i < numLines; i++) {
                            const baseOffset = (i * rippleSpacing + (effectiveTime * 35) % rippleSpacing) - height;
                            this.overlayGraphics.moveTo(0, baseOffset);
                            for (let x = 0; x <= width + 80; x += 50) {
                                const y = baseOffset + x + Math.sin(x * 0.015 + effectiveTime * 2.2 + i) * 14;
                                this.overlayGraphics.lineTo(x, y);
                            }
                        }

                        // Wave Layer 2 (Cross Caustic)
                        this.overlayGraphics.lineStyle(1.4, 0xffffff, 0.05 * strength);
                        for (let i = 0; i < numLines; i++) {
                            const baseOffset = (i * rippleSpacing - (effectiveTime * 26) % rippleSpacing);
                            this.overlayGraphics.moveTo(width, baseOffset);
                            for (let x = width; x >= -80; x -= 50) {
                                const y = baseOffset + (width - x) + Math.cos(x * 0.018 - effectiveTime * 1.8 + i) * 12;
                                this.overlayGraphics.lineTo(x, y);
                            }
                        }
                    }
                }

                // PROFILE 2: Abyssal Deep Sea God-Rays (Volumetric Light Beams & Marine Snow)
                else if (mode === 'deep_abyssal') {
                    this._hideCausticSprites();
                    const rayCount = 7;
                    for (let r = 0; r < rayCount; r++) {
                        const phase = effectiveTime * 0.6 + r * 1.1;
                        const rayX = (width * 0.15) + (r * (width * 0.85 / rayCount)) + Math.sin(phase) * 60;
                        const rayWidth = 80 + Math.sin(phase * 1.4) * 35;
                        const rayAlpha = Math.max(0.01, (0.05 + Math.sin(phase * 0.8) * 0.03) * strength);

                        this.overlayGraphics.lineStyle(0);
                        this.overlayGraphics.beginFill(userColorNum, rayAlpha);
                        this.overlayGraphics.drawPolygon([
                            rayX - 25, 0,
                            rayX + 25, 0,
                            rayX + 160 + rayWidth, height,
                            rayX - 60, height
                        ]);
                        this.overlayGraphics.endFill();
                    }

                    // Sinking Marine Snow Particulates
                    this.overlayGraphics.beginFill(0xffffff, 0.28 * strength);
                    for (let s = 0; s < this.marineSnow.length; s++) {
                        const flake = this.marineSnow[s];
                        flake.y = (flake.y + flake.speedY * dt) % (height + 20);
                        flake.x = (flake.x + Math.sin(this.internalTime + flake.phase) * 0.4) % width;
                        this.overlayGraphics.drawCircle(flake.x, flake.y, flake.size);
                    }
                    this.overlayGraphics.endFill();
                }

                // PROFILE 3: Bioluminescent Plankton Swell (Glowing Electric Neon Swell)
                else if (mode === 'bioluminescent') {
                    this._hideCausticSprites();
                    const waveSpacing = 180;
                    const waves = Math.ceil(height / waveSpacing) + 2;

                    this.overlayGraphics.lineStyle(6.0, userColorNum, 0.12 * strength);
                    for (let w = 0; w < waves; w++) {
                        const baseY = (w * waveSpacing + ((effectiveTime * 45) % waveSpacing));
                        this.overlayGraphics.moveTo(0, baseY);
                        for (let x = 0; x <= width + 80; x += 60) {
                            const swell = Math.sin(x * 0.007 + effectiveTime * 1.8 + w) * 34;
                            this.overlayGraphics.lineTo(x, baseY + swell);
                        }
                    }

                    // Neon Pulse Nodes
                    this.overlayGraphics.lineStyle(0);
                    this.overlayGraphics.beginFill(userColorNum, 0.08 * strength);
                    for (let n = 0; n < 6; n++) {
                        const nx = ((n * 260 + effectiveTime * 40) % (width + 100));
                        const ny = ((n * 190 + Math.sin(effectiveTime * 1.2 + n) * 80) % height);
                        this.overlayGraphics.drawCircle(nx, ny, 32 + Math.sin(effectiveTime * 2.0 + n) * 12);
                    }
                    this.overlayGraphics.endFill();
                } else {
                    this._hideCausticSprites();
                }
            } else {
                this._hideCausticSprites();
            }

            // 2. High-Performance Unified Oceanic Master Shader (Single-Pass Warp + Color Grading + Vignette)
            const inkState = this.getActiveHeadInkState(this._inkStateScratch);
            const psx = (typeof pScreenX === 'number' && Number.isFinite(pScreenX)) ? pScreenX : (width * 0.5);
            const psy = (typeof pScreenY === 'number' && Number.isFinite(pScreenY)) ? pScreenY : (height * 0.5);

            if (inkState.active) {
                if (!this._inkWasActive || (this._inkWasDissolving && !inkState.isDissolving)) {
                    this._inkSplatElapsed = 0.0;
                    this._inkSeedBias = inkState.seed;
                    this._inkSlideDir = inkState.slideDir;
                    this._initInkPhysicsGlobs(this._inkSlideDir, this._inkSeedBias);
                }
                this._inkSplatElapsed += safeDt;
                this._inkSlideDir = inkState.slideDir;
            } else {
                this._inkSplatElapsed = 0.0;
            }
            this._inkWasActive = inkState.active;
            this._inkWasDissolving = inkState.isDissolving;
            this._inkDissolveP = inkState.dissolveP;

            const splatRampRaw = Math.max(0.0, Math.min(1.0, this._inkSplatElapsed / 0.22));
            const splatRampSmooth = splatRampRaw * splatRampRaw * (3.0 - 2.0 * splatRampRaw);
            const inkStrength = inkState.active ? Math.min(1.0, inkState.strength * (0.50 + 0.50 * splatRampSmooth)) : 0.0;
            this._inkStrength = inkStrength;

            const vigIntensity = (typeof vignetteIntensity !== 'undefined') ? vignetteIntensity : 0.40;
            const dazeStrength = this.getActiveDazeStrength();
            const baseVigIntensity = (vigIntensity > 0.001)
                ? Math.min(1.0, vigIntensity * (1.0 + 0.40 * dazeStrength))
                : (dazeStrength > 0.001 ? 0.22 * dazeStrength : 0.0);
            const effVigIntensity = (inkStrength > 0.001)
                ? Math.min(1.0, baseVigIntensity + (0.94 - baseVigIntensity) * 0.85 * inkStrength)
                : baseVigIntensity;
            const baseVigRadius = (typeof vignetteRadius !== 'undefined') ? vignetteRadius : 0.85;
            const effVigRadius = (inkStrength > 0.001)
                ? Math.max(0.24, baseVigRadius * (1.0 - 0.50 * inkStrength))
                : baseVigRadius;
            const effVigSoftness = (inkStrength > 0.001) ? (0.45 + 0.12 * inkStrength) : 0.45;
            const vigColorHex = (typeof vignetteColor !== 'undefined') ? vignetteColor : '#020617';

            const warpEnabled = (typeof waterWarpEnabled !== 'undefined' && waterWarpEnabled) || mode === 'warp_refraction';
            const warpStrength = (typeof waterWarpStrength !== 'undefined') ? waterWarpStrength : 0.50;
            const warpSpeed = (typeof waterWarpSpeed !== 'undefined') ? waterWarpSpeed : 1.0;
            const warpFreq = (typeof waterWarpFrequency !== 'undefined') ? waterWarpFrequency : 1.0;

            const filtersEnabled = (typeof waterFiltersEnabled === 'undefined' || waterFiltersEnabled);

            this._resVec[0] = width;
            this._resVec[1] = height;
            if (vigColorHex !== this._lastVigColorHex) {
                this._lastVigColorHex = vigColorHex;
                hexToRgbInto(vigColorHex, this._vigColorVec);
            }
            if (inkStrength > 0.001) {
                this._effVigColorVec[0] = this._vigColorVec[0] + (_INK_VIG_RGB[0] - this._vigColorVec[0]) * inkStrength;
                this._effVigColorVec[1] = this._vigColorVec[1] + (_INK_VIG_RGB[1] - this._vigColorVec[1]) * inkStrength;
                this._effVigColorVec[2] = this._vigColorVec[2] + (_INK_VIG_RGB[2] - this._vigColorVec[2]) * inkStrength;
                const pUVx = Math.max(0.0, Math.min(1.0, psx / Math.max(1, width)));
                const pUVy = Math.max(0.0, Math.min(1.0, psy / Math.max(1, height)));
                this._vigCenterVec[0] = 0.5 + (pUVx - 0.5) * inkStrength;
                this._vigCenterVec[1] = 0.5 + (pUVy - 0.5) * inkStrength;
            } else {
                this._effVigColorVec[0] = this._vigColorVec[0];
                this._effVigColorVec[1] = this._vigColorVec[1];
                this._effVigColorVec[2] = this._vigColorVec[2];
                this._vigCenterVec[0] = 0.5;
                this._vigCenterVec[1] = 0.5;
            }

            const effVigColorStr = (inkStrength > 0.45) ? '#03010a' : vigColorHex;
            const hasVignetteSprite = this._updateVignetteSprite(width, height, effVigIntensity, baseVigRadius, effVigColorStr);
            this._updateHeadInkShader(width, height, safeDt, psx, psy, inkStrength, inkState);

            if (this.unifiedOceanicFilter && this.unifiedOceanicFilter.uniforms) {
                const u = this.unifiedOceanicFilter.uniforms;
                u.uResolution = this._resVec;
                u.uTime = this.internalTime;
                u.uWarpStrength = (warpEnabled && warpStrength > 0.001) ? warpStrength : 0.0;
                u.uWarpSpeed = warpSpeed;
                u.uWarpFrequency = warpFreq;

                u.uVigIntensity = (effVigIntensity > 0.001) ? Math.min(1.0, effVigIntensity) : 0.0;
                u.uVigRadius = effVigRadius;
                u.uVigSoftness = effVigSoftness;
                u.uApplyVignette = hasVignetteSprite ? 0.0 : 1.0;
                u.uVigColor = this._effVigColorVec;
                u.uVigCenter = this._vigCenterVec;

                if (!filtersEnabled || mode === 'none') {
                    u.uGamma = 1.0;
                    u.uContrast = 1.0;
                    u.uSaturation = 1.0;
                    u.uBrightness = 1.0;
                    u.uBlue = 1.0;
                } else if (mode === 'deep_abyssal') {
                    u.uGamma = 0.88 * strength;
                    u.uContrast = 1.25;
                    u.uSaturation = 1.15;
                    u.uBlue = 1.22;
                    u.uBrightness = 0.95;
                } else if (mode === 'bioluminescent') {
                    u.uGamma = 1.0;
                    u.uContrast = 1.35;
                    u.uSaturation = 1.45;
                    u.uBrightness = 1.10;
                    u.uBlue = 1.15;
                } else {
                    u.uGamma = 1.0;
                    u.uContrast = 1.10;
                    u.uSaturation = 1.25;
                    u.uBrightness = 1.04;
                    u.uBlue = 1.05;
                }

                const shaderNeedsVignette = !hasVignetteSprite && (u.uVigIntensity > 0.001);
                const shaderNeedsWarpOrGrade = !this._floorWaterIntegrated && (u.uWarpStrength > 0.001 || (filtersEnabled && mode !== 'none'));
                const wantOceanicPass = shaderNeedsVignette || shaderNeedsWarpOrGrade;
                if (wantOceanicPass !== this._oceanicPassActive) {
                    this._oceanicPassActive = wantOceanicPass;
                    this.applyFilters();
                }
            }
            {
                // Keep discrete filters in sync (mutating pre-allocated vectors)
                if (this.vignetteFilter) {
                    if (effVigIntensity > 0.001) {
                        this.vignetteFilter.enabled = true;
                        this.vignetteFilter.uniforms.uIntensity = Math.min(1.0, effVigIntensity);
                        this.vignetteFilter.uniforms.uRadius = effVigRadius;
                        this.vignetteFilter.uniforms.uSoftness = effVigSoftness;
                        this.vignetteFilter.uniforms.uColor = this._effVigColorVec;
                        this.vignetteFilter.uniforms.uVigCenter = this._vigCenterVec;
                        this.vignetteFilter.uniforms.uResolution = this._resVec;
                    } else {
                        this.vignetteFilter.enabled = false;
                    }
                }

                if (this.waterWarpFilter) {
                    if (warpEnabled && warpStrength > 0.001) {
                        this.waterWarpFilter.enabled = true;
                        this.waterWarpFilter.uniforms.uTime = this.internalTime;
                        this.waterWarpFilter.uniforms.uStrength = warpStrength;
                        this.waterWarpFilter.uniforms.uSpeed = warpSpeed;
                        this.waterWarpFilter.uniforms.uFrequency = warpFreq;
                        this.waterWarpFilter.uniforms.uResolution = this._resVec;
                    } else {
                        this.waterWarpFilter.enabled = false;
                    }
                }

                if (this.adjustmentFilter) {
                    if (!filtersEnabled || mode === 'none') {
                        this.adjustmentFilter.enabled = false;
                    } else {
                        this.adjustmentFilter.enabled = true;
                        if (mode === 'deep_abyssal') {
                            this.adjustmentFilter.gamma = 0.88 * strength;
                            this.adjustmentFilter.contrast = 1.25;
                            this.adjustmentFilter.saturation = 1.15;
                            this.adjustmentFilter.blue = 1.22;
                            this.adjustmentFilter.brightness = 0.95;
                        } else if (mode === 'bioluminescent') {
                            this.adjustmentFilter.gamma = 1.0;
                            this.adjustmentFilter.contrast = 1.35;
                            this.adjustmentFilter.saturation = 1.45;
                            this.adjustmentFilter.brightness = 1.10;
                            this.adjustmentFilter.blue = 1.15;
                        } else {
                            this.adjustmentFilter.gamma = 1.0;
                            this.adjustmentFilter.contrast = 1.10;
                            this.adjustmentFilter.saturation = 1.25;
                            this.adjustmentFilter.brightness = 1.04;
                            this.adjustmentFilter.blue = 1.05;
                        }
                    }
                }
            }

            // 5. PixiFilters: Dynamic Shockwave Ripple Propagation (Zero-Allocation Pool)
            const shockwavesAllowed = (typeof waterShockwavesEnabled !== 'undefined') ? waterShockwavesEnabled : false;
            const shockwavesList = (this.shockwavePool && this.shockwavePool.length > 0) ? this.shockwavePool : this.shockwaveFilters;
            if (shockwavesList && shockwavesList.length > 0) {
                let writeIdx = 0;
                let activeCountChanged = false;
                const pos = this.targetContainer ? this.targetContainer.position : null;
                const scale = this.targetContainer ? this.targetContainer.scale : null;
                const scaleX = (scale && scale.x !== undefined) ? scale.x : 1.0;
                const scaleY = (scale && scale.y !== undefined) ? scale.y : 1.0;

                for (let i = 0; i < shockwavesList.length; i++) {
                    const sw = shockwavesList[i];
                    if (!shockwavesAllowed && !sw.isForce) {
                        if (sw.enabled) { sw.enabled = false; activeCountChanged = true; }
                        continue;
                    }

                    if (sw.time >= sw.maxTime) {
                        if (sw.enabled) { sw.enabled = false; activeCountChanged = true; }
                        continue;
                    }

                    // Dynamically pin ripple origin to explosion point in world space across camera pans/shakes/zooms
                    if (sw.worldX !== undefined && sw.worldY !== undefined) {
                        if (pos) {
                            sw.center = [
                                pos.x + sw.worldX * scaleX,
                                pos.y + sw.worldY * scaleY
                            ];
                        } else if (typeof camera !== 'undefined' && camera) {
                            const zoom = (camera.zoom !== undefined) ? camera.zoom : 1.0;
                            sw.center = [
                                (sw.worldX - camera.x) * zoom,
                                (sw.worldY - camera.y) * zoom
                            ];
                        }
                    }

                    sw.time += dt;
                    if (sw.time >= sw.maxTime) {
                        sw.enabled = false;
                        activeCountChanged = true;
                    }
                }
                if (activeCountChanged) {
                    this.applyFilters();
                }
            }

            // 6. Placement Mode Cursor Overlay (Rotating dual arcs + pure DOM label)
            const hasDomPrompt = (typeof document !== 'undefined' && document.getElementById);
            const promptEl = hasDomPrompt
                ? (this._placementPromptEl || (this._placementPromptEl = document.getElementById('hudPlacementPrompt')))
                : null;
            if (typeof isPlacementMode !== 'undefined' && isPlacementMode && typeof mouse !== 'undefined') {
                const deleting = Boolean(typeof isDeleteMode !== 'undefined' && isDeleteMode);
                const cursorColor = deleting ? 0xef4444 : 0x10b981;
                const radius = 22;
                const mx = mouse.x;
                const my = mouse.y;
                const time = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.005;

                for (let s = 0; s < 2; s++) {
                    const baseAngle = time + (s === 0 ? 0 : Math.PI);
                    this.overlayGraphics.lineStyle(3.6, cursorColor, 1.0);
                    this.overlayGraphics.arc(mx, my, radius, baseAngle, baseAngle + Math.PI * 0.74);

                    const headAngle = baseAngle + Math.PI * 0.74;
                    const ax = mx + Math.cos(headAngle) * radius;
                    const ay = my + Math.sin(headAngle) * radius;
                    const tanAngle = headAngle + Math.PI * 0.5;
                    this.overlayGraphics.lineStyle(0);
                    this.overlayGraphics.beginFill(cursorColor, 1.0);
                    this.overlayGraphics.drawPolygon([
                        ax + Math.cos(tanAngle) * 7.5, ay + Math.sin(tanAngle) * 7.5,
                        ax - Math.cos(tanAngle - 0.7) * 7.5, ay - Math.sin(tanAngle - 0.7) * 7.5,
                        ax - Math.cos(tanAngle + 0.7) * 7.5, ay - Math.sin(tanAngle + 0.7) * 7.5
                    ]);
                    this.overlayGraphics.endFill();
                }
                if (deleting) {
                    // Inner red X crosshair for unmistakable Delete Mode readability
                    this.overlayGraphics.lineStyle(2.4, 0xef4444, 0.95);
                    this.overlayGraphics.moveTo(mx - 6, my - 6);
                    this.overlayGraphics.lineTo(mx + 6, my + 6);
                    this.overlayGraphics.moveTo(mx + 6, my - 6);
                    this.overlayGraphics.lineTo(mx - 6, my + 6);
                    this.overlayGraphics.lineStyle(0);
                }

                if (promptEl) {
                    promptEl.classList.remove('hidden');
                    promptEl.style.left = `${Math.round(mx)}px`;
                    promptEl.style.top = `${Math.round(my)}px`;
                    const titleEl = this._placementTitleEl || (this._placementTitleEl = document.getElementById('hudPlacementTitle'));
                    const subEl = this._placementSubEl || (this._placementSubEl = document.getElementById('hudPlacementSub'));
                    if (titleEl) {
                        if (deleting) {
                            titleEl.textContent = 'Delete Mode (Click Any Entity)';
                            titleEl.className = 'text-[11px] font-bold text-red-700';
                        } else {
                            titleEl.className = 'text-[11px] font-bold text-emerald-700';
                            let deployName = 'Random FFA Enemy (T0)';
                            const pType = (typeof placementEntityType !== 'undefined') ? placementEntityType : '';
                            const gItemDef = (typeof GRABBABLE_ITEM_TYPES !== 'undefined' && GRABBABLE_ITEM_TYPES && GRABBABLE_ITEM_TYPES[pType]) ? GRABBABLE_ITEM_TYPES[pType] : null;
                            const isObsType = (typeof pType === 'string' && pType.startsWith('obs_'));
                            const isPropType = (isObsType || pType === 'mineral' || pType === 'mine' || pType === 'dodgeball' || pType === 'mini_mine' || Boolean(gItemDef));
                            if (pType === 'obs_test_pillar') deployName = 'Test Rectangular Pillar (Radial Extrusion)';
                            else if (pType === 'obs_jagged_boulder') deployName = 'Jagged Boulder (Tiered • H: 70)';
                            else if (pType === 'obs_boulder_solid') deployName = 'Obstacle: Solid Boulder';
                            else if (pType === 'obs_boulder_broken') deployName = 'Obstacle: Broken Boulder';
                            else if (pType === 'obs_boulder_lobed') deployName = 'Obstacle: Lobed Boulder';
                            else if (pType === 'obs_boulder_hollow') deployName = 'Obstacle: Hollow Boulder';
                            else if (pType === 'obs_ship_mast') deployName = 'Obstacle: Ship Mast';
                            else if (pType === 'obs_ship_planks') deployName = 'Obstacle: Deck Planks';
                            else if (pType === 'obs_ship_anchor') deployName = 'Obstacle: Ship Anchor';
                            else if (pType === 'obs_ship_cannon') deployName = 'Obstacle: Naval Cannon';
                            else if (pType === 'mineral') deployName = 'Mineral Deposit (15 HP)';
                            else if (pType === 'mine') deployName = 'Naval Mine (Explosive • 8 Prongs)';
                            else if (pType === 'mini_mine') deployName = 'Mini Mine (Throwable Item • 0.7s Fuse)';
                            else if (gItemDef) deployName = `${gItemDef.label}${gItemDef.description ? ' (' + gItemDef.description + ')' : ''}`;
                            else if (pType === 'mothership') deployName = 'Mothership Boss (T3, Non-Mission)';
                            else if (pType === 'robowhale') deployName = 'Robowhale (Tier 1)';
                            else if (pType === 'robowhale_t2') deployName = 'Tier 2 Robowhale [Lv 10, 2 HP]';
                            else if (pType === 'robowhale_t3') deployName = 'Tier 3 Robowhale [Lv 20, 3 HP]';
                            else if (pType === 'reinforcement') deployName = 'reinforcmentAI (T1 • 100s Default)';
                            else if (pType === 'friendly') deployName = 'Friendly AI (T1)';
                            else if (pType === 'enemy') deployName = 'Enemy AI (T2)';
                            else if (pType === 'zombie') deployName = 'Undead Zombie (T4 • Infectious)';
                            else if (pType === 'squid') deployName = 'Squid (Utility AI • 5 Arms, 2 Tentacles)';
                            else if (pType === 'dodgeball') deployName = 'Dodgeball (Neutral / Team Combat Ball)';
                            else if (pType === 'dodgeball_team1') deployName = 'DodgeballAI (Team 1 • Blue)';
                            else if (pType === 'dodgeball_team2') deployName = 'DodgeballAI (Team 2 • Red)';
                            if (!isPropType && typeof placementEntityNoAI !== 'undefined' && placementEntityNoAI) {
                                deployName += ' [No AI]';
                            }
                            titleEl.textContent = `Multi-Deploy: ${deployName}`;
                        }
                    }
                    if (subEl) {
                        subEl.textContent = deleting
                            ? '[L-Click: Delete • R-Click/Esc: Stop]'
                            : '[L-Click: Spawn • R-Click/Esc: Stop]';
                    }
                }
            } else if (promptEl && !promptEl.classList.contains('hidden')) {
                promptEl.classList.add('hidden');
            }
        }

        updateWorldUi() {
            if (typeof floatingTexts === 'undefined' || !floatingTexts || floatingTexts.length === 0) {
                for (let k = 0; k < this.floatingTextPool.length; k++) {
                    const el = this.floatingTextPool[k];
                    if (el && el.style && el.style.display !== 'none') el.style.display = 'none';
                }
                return;
            }
            if (typeof document === 'undefined' || !document.getElementById) return;
            const labelsRoot = this._worldLabelsEl || (this._worldLabelsEl = document.getElementById('hudWorldLabels'));
            if (!labelsRoot) return;

            const wc = this.targetContainer;
            const z = (wc && wc.scale) ? wc.scale.x : 1.0;
            const ox = wc ? wc.x : -(typeof camera !== 'undefined' && camera ? camera.x : 0);
            const oy = wc ? wc.y : -(typeof camera !== 'undefined' && camera ? camera.y : 0);

            let activeCount = 0;
            for (let i = 0; i < floatingTexts.length; i++) {
                const ft = floatingTexts[i];
                if (ft.life <= 0) continue;
                let pEl = this.floatingTextPool[activeCount];
                if (!pEl) {
                    pEl = document.createElement('span');
                    pEl.style.cssText = 'position:absolute;left:0;top:0;font:700 14px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;text-shadow:-1px -1px 0 #000,1px -1px 0 #000,-1px 1px 0 #000,1px 1px 0 #000;white-space:nowrap;pointer-events:none;will-change:transform;';
                    labelsRoot.appendChild(pEl);
                    this.floatingTextPool.push(pEl);
                }
                pEl.textContent = ft.text;
                pEl.style.color = ft.color || '#f59e0b';
                pEl.style.opacity = Math.max(0, Math.min(1.0, ft.life / 0.5)).toFixed(2);
                pEl.style.display = 'block';
                pEl.style.transform = `translate3d(${(ft.x * z + ox).toFixed(1)}px, ${(ft.y * z + oy).toFixed(1)}px, 0) translate(-50%, -50%)`;
                activeCount++;
            }

            for (let k = activeCount; k < this.floatingTextPool.length; k++) {
                const el = this.floatingTextPool[k];
                if (el && el.style && el.style.display !== 'none') el.style.display = 'none';
            }
        }

        _ensurePointLightPool() {
            if (this._pointLightPool) return this._pointLightPool;
            if (!this.shadowGraphics || !this.shadowGraphics.parent || typeof PIXI === 'undefined' || !PIXI.Container || !PixiUtils || !PixiUtils.createSpritePool) {
                return null;
            }
            if (!this._pointLightTex && typeof PixiUtils.createRadialTexture === 'function') {
                // Smooth 4-tier exponential radial bloom matching legacy concentric circles
                this._pointLightTex = PixiUtils.createRadialTexture(128, [
                    [0.00, 255, 255, 255, 0.55],
                    [0.09, 255, 255, 255, 0.30],
                    [0.30, 255, 255, 255, 0.16],
                    [0.58, 255, 255, 255, 0.06],
                    [0.95, 255, 255, 255, 0.015],
                    [1.00, 255, 255, 255, 0.00]
                ]);
            }
            const container = new PIXI.Container();
            this.shadowGraphics.parent.addChild(container);
            this._pointLightPool = PixiUtils.createSpritePool(container);
            this._pointLightPool._ownedContainer = container;
            return this._pointLightPool;
        }

        updatePointLights(camera, width, height) {
            if (!this.shadowGraphics) return;
            if (this.shadowGraphics._hasVectorContent) {
                this.shadowGraphics.clear();
                this.shadowGraphics._hasVectorContent = false;
            }
            const lightPool = this._ensurePointLightPool();
            if (lightPool && PixiUtils.beginSpritePool) PixiUtils.beginSpritePool(lightPool);

            const hasBloom = (typeof pointLightBloomEnabled !== 'undefined' && pointLightBloomEnabled);
            const hasShadows = (typeof dynamicPointLightShadowsEnabled !== 'undefined' && dynamicPointLightShadowsEnabled);
            if ((!hasBloom && !hasShadows) || typeof entities === 'undefined' || !entities) {
                if (lightPool && PixiUtils.endSpritePool) PixiUtils.endSpritePool(lightPool);
                return;
            }

            const camPad = 220;
            const viewL = camera.x - camPad;
            const viewR = camera.x + width + camPad;
            const viewT = camera.y - camPad;
            const viewB = camera.y + height + camPad;
            const R = (typeof pointLightRadius !== 'undefined' ? pointLightRadius : 280);
            const useLightSprites = Boolean(lightPool && this._pointLightTex && PixiUtils.acquirePooledSprite && this.shadowGraphics._projShadowPool);

            for (let i = 0; i < entities.length; i++) {
                const ent = entities[i];
                if (ent.isDead) continue;
                let bulbPos = null;
                let bulbColor = '#ef4444';
                let isLightOn = false;

                if (ent.isMothership && ent.antennaNodes && ent.antennaNodes.length > 1) {
                    bulbPos = ent.antennaNodes[ent.antennaNodes.length - 1];
                    isLightOn = ent.isAlert || Boolean(ent.isHarvesting);
                    bulbColor = ent.isHarvesting ? '#22c55e' : '#ef4444';
                } else if (ent.isRobo && ent.visualVariant && ent.visualVariant.hasAngler && ent.visualVariant.anglerNodes && ent.visualVariant.anglerNodes.length > 1) {
                    bulbPos = ent.visualVariant.anglerNodes[ent.visualVariant.anglerNodes.length - 1];
                    isLightOn = ent.visualVariant.isAnglerActive || (ent.aiRole === 'HARVESTING');
                    bulbColor = (ent.aiRole === 'HARVESTING') ? '#22c55e' : ((ent.aiRole === 'ROBO_DEFEND') ? '#38bdf8' : '#ef4444');
                }

                if (!bulbPos || !isLightOn) continue;
                const lx = bulbPos.x;
                const ly = bulbPos.y;
                if (lx + R < viewL || lx - R > viewR || ly + R < viewT || ly - R > viewB) continue;

                const colorNum = hexToNumber(bulbColor, 0xef4444);

                // Multi-Tier Additive Light Bloom Rings (Pooled Sprite fast path when live)
                if (hasBloom) {
                    const bloomStrength = (typeof pointLightBloomStrength !== 'undefined') ? pointLightBloomStrength : 0.85;
                    if (useLightSprites) {
                        const sp = PixiUtils.acquirePooledSprite(lightPool, this._pointLightTex);
                        if (sp) {
                            sp.position.set(lx, ly);
                            sp.scale.set((R * 1.9) / 128);
                            sp.tint = colorNum;
                            sp.alpha = Math.min(1.0, bloomStrength);
                            if (PIXI.BLEND_MODES && PIXI.BLEND_MODES.ADD !== undefined) {
                                sp.blendMode = PIXI.BLEND_MODES.ADD;
                            }
                        }
                    } else {
                        this.shadowGraphics._hasVectorContent = true;
                        this.shadowGraphics.lineStyle(0);
                        this.shadowGraphics.beginFill(colorNum, 0.04 * bloomStrength);
                        this.shadowGraphics.drawCircle(lx, ly, R * 0.95);
                        this.shadowGraphics.endFill();

                        this.shadowGraphics.beginFill(colorNum, 0.09 * bloomStrength);
                        this.shadowGraphics.drawCircle(lx, ly, R * 0.55);
                        this.shadowGraphics.endFill();

                        this.shadowGraphics.beginFill(colorNum, 0.18 * bloomStrength);
                        this.shadowGraphics.drawCircle(lx, ly, R * 0.28);
                        this.shadowGraphics.endFill();

                        this.shadowGraphics.beginFill(0xffffff, 0.45 * bloomStrength);
                        this.shadowGraphics.drawCircle(lx, ly, R * 0.08);
                        this.shadowGraphics.endFill();
                    }
                }

                // Raytraced Point Light Dynamic Shadows (Occluders)
                if (hasShadows && typeof obstacles !== 'undefined' && obstacles && obstacles.length > 0) {
                    this.shadowGraphics._hasVectorContent = true;
                    for (let o = 0; o < obstacles.length; o++) {
                        const obs = obstacles[o];
                        const dx = obs.x - lx;
                        const dy = obs.y - ly;
                        const dist = Math.hypot(dx, dy);
                        if (dist < 1 || dist > R + obs.radius) continue;

                        const ang = Math.atan2(dy, dx);
                        const halfFOV = Math.asin(Math.min(0.95, obs.radius / dist));
                        const angL = ang - halfFOV;
                        const angR = ang + halfFOV;

                        const projDist = R * 1.4;
                        const p1x = obs.x + Math.sin(ang) * obs.radius;
                        const p1y = obs.y - Math.cos(ang) * obs.radius;
                        const p2x = obs.x - Math.sin(ang) * obs.radius;
                        const p2y = obs.y + Math.cos(ang) * obs.radius;

                        const p3x = lx + Math.cos(angR) * projDist;
                        const p3y = ly + Math.sin(angR) * projDist;
                        const p4x = lx + Math.cos(angL) * projDist;
                        const p4y = ly + Math.sin(angL) * projDist;

                        this.shadowGraphics.lineStyle(0);
                        this.shadowGraphics.beginFill(0x020617, 0.35);
                        this.shadowGraphics.drawPolygon([p1x, p1y, p4x, p4y, p3x, p3y, p2x, p2y]);
                        this.shadowGraphics.endFill();
                    }
                }
            }
            if (lightPool && PixiUtils.endSpritePool) PixiUtils.endSpritePool(lightPool);
        }

        /**
         * Lazily bakes GPU textures (resolution: 1) for:
         *  - Minimalist hollow ring melee controller cursor (tinted light gray, darkens on RT press)
         *  - Classic small arrow outline (90% black) + tintable interior fill (whale color hue, semi-transparent)
         */
        _ensureControllerIndicatorTextures() {
            if (this._ctrlIndTexPack) return this._ctrlIndTexPack;
            if (typeof PIXI === 'undefined' || !PIXI.Graphics || typeof PixiUtils === 'undefined' || !PixiUtils.getRenderer || !PixiUtils.getRenderer()) {
                return null;
            }
            const aaScale = 2;
            const texOpts = { scaleMode: PIXI.SCALE_MODES.LINEAR, resolution: 1 };

            // 1. Hollow circular ring matching reference image (thick smooth ring, hollow center, white base for tinting)
            // Drawn centered at local (0, 0) because bakeGraphicsTexture translates by (ox, oy) after scaling.
            const curSize = 36;
            const cHalf = curSize * 0.5;
            const gc = new PIXI.Graphics();
            gc.lineStyle(4.2, 0xffffff, 1.0);
            gc.drawCircle(0, 0, 10.0);

            // Thin black outline hugging both outer (12.1) and inner (7.9) edges of the hollow ring
            const gcOut = new PIXI.Graphics();
            gcOut.lineStyle(1.2, 0x000000, 1.0);
            gcOut.drawCircle(0, 0, 12.4);
            gcOut.drawCircle(0, 0, 7.6);

            // 2. Classic small typical arrow shape (shaft + triangular head pointing +X / angle 0), centered at (0, 0)
            const arrSize = 32;
            const aHalf = arrSize * 0.5;
            const arrowPoly = [
                11.0,   0.0,  // tip
                1.5,   -7.5,  // top wing
                1.5,   -3.0,  // top shaft neck
                -10.5, -3.0,  // top tail
                -10.5,  3.0,  // bottom tail
                1.5,    3.0,  // bottom shaft neck
                1.5,    7.5   // bottom wing
            ];
            const gFill = new PIXI.Graphics();
            gFill.lineStyle(0);
            gFill.beginFill(0xffffff, 1.0);
            gFill.drawPolygon(arrowPoly);
            gFill.endFill();

            const gOut = new PIXI.Graphics();
            gOut.lineStyle(1.8, 0x000000, 1.0);
            gOut.drawPolygon(arrowPoly);

            // 3. Custom in-game mouse pointer (Windows cursor proportions ~19px tall, hotspot at (0,0))
            const ptrSize = 28;
            const ptrOffX = 6;
            const ptrOffY = 5;
            const ptrPoly = [
                0.0,  0.0,   // hotspot tip
                0.0,  16.5,  // left spine
                4.2,  12.8,  // inner notch left
                7.2,  19.2,  // tail bottom-left
                9.8,  18.0,  // tail bottom-right
                6.9,  11.6,  // inner notch right
                12.0, 11.6   // right wing tip
            ];
            const gPtrFill = new PIXI.Graphics();
            gPtrFill.lineStyle(0);
            gPtrFill.beginFill(0xffffff, 1.0);
            gPtrFill.drawPolygon(ptrPoly);
            gPtrFill.endFill();

            const gPtrOut = new PIXI.Graphics();
            gPtrOut.lineStyle(1.8, 0x000000, 1.0);
            gPtrOut.drawPolygon(ptrPoly);

            // 4. Split 4-quadrant console cursor arc (SE quadrant, rotated 0/90/180/270 for NW/NE/SE/SW)
            // Exact same hollow ring dimensions (rIn=7.6, rOut=12.4) with parallel horizontal/vertical gaps.
            const qSize = 36;
            const qHalf = qSize * 0.5;
            const qRIn = 7.6;
            const qROut = 12.4;
            const qGapHalf = 1.65;
            const qOutStart = Math.asin(qGapHalf / qROut);
            const qOutEnd = Math.PI * 0.5 - qOutStart;
            const qInStart = Math.asin(qGapHalf / qRIn);
            const qInEnd = Math.PI * 0.5 - qInStart;
            const qSteps = 12;
            const qPoly = [];
            for (let s = 0; s <= qSteps; s++) {
                const a = qOutStart + (qOutEnd - qOutStart) * (s / qSteps);
                qPoly.push(Math.cos(a) * qROut, Math.sin(a) * qROut);
            }
            for (let s = qSteps; s >= 0; s--) {
                const a = qInStart + (qInEnd - qInStart) * (s / qSteps);
                qPoly.push(Math.cos(a) * qRIn, Math.sin(a) * qRIn);
            }
            const gQuadFill = new PIXI.Graphics();
            gQuadFill.lineStyle(0);
            gQuadFill.beginFill(0xffffff, 1.0);
            gQuadFill.drawPolygon(qPoly);
            gQuadFill.endFill();

            const gQuadOut = new PIXI.Graphics();
            gQuadOut.lineStyle(1.25, 0x000000, 1.0);
            gQuadOut.drawPolygon(qPoly);

            this._ctrlIndTexPack = {
                aaScale,
                cursor: PixiUtils.bakeGraphicsTexture(gc, curSize * aaScale, curSize * aaScale, cHalf * aaScale, cHalf * aaScale, aaScale, aaScale, texOpts),
                cursorOutline: PixiUtils.bakeGraphicsTexture(gcOut, curSize * aaScale, curSize * aaScale, cHalf * aaScale, cHalf * aaScale, aaScale, aaScale, texOpts),
                cursorQuadFill: PixiUtils.bakeGraphicsTexture(gQuadFill, qSize * aaScale, qSize * aaScale, qHalf * aaScale, qHalf * aaScale, aaScale, aaScale, texOpts),
                cursorQuadOutline: PixiUtils.bakeGraphicsTexture(gQuadOut, qSize * aaScale, qSize * aaScale, qHalf * aaScale, qHalf * aaScale, aaScale, aaScale, texOpts),
                arrowFill: PixiUtils.bakeGraphicsTexture(gFill, arrSize * aaScale, arrSize * aaScale, aHalf * aaScale, aHalf * aaScale, aaScale, aaScale, texOpts),
                arrowOutline: PixiUtils.bakeGraphicsTexture(gOut, arrSize * aaScale, arrSize * aaScale, aHalf * aaScale, aHalf * aaScale, aaScale, aaScale, texOpts),
                mouseCursorFill: PixiUtils.bakeGraphicsTexture(gPtrFill, ptrSize * aaScale, ptrSize * aaScale, ptrOffX * aaScale, ptrOffY * aaScale, aaScale, aaScale, texOpts),
                mouseCursorOutline: PixiUtils.bakeGraphicsTexture(gPtrOut, ptrSize * aaScale, ptrSize * aaScale, ptrOffX * aaScale, ptrOffY * aaScale, aaScale, aaScale, texOpts),
                mouseCursorAnchorX: ptrOffX / ptrSize,
                mouseCursorAnchorY: ptrOffY / ptrSize
            };
            return this._ctrlIndTexPack;
        }

        _darkenHexColor(hex, factor) {
            const f = (typeof factor === 'number' && Number.isFinite(factor)) ? factor : 0.80;
            const r = Math.max(0, Math.min(255, Math.round(((hex >> 16) & 0xff) * f)));
            const g = Math.max(0, Math.min(255, Math.round(((hex >> 8) & 0xff) * f)));
            const b = Math.max(0, Math.min(255, Math.round((hex & 0xff) * f)));
            return (r << 16) | (g << 8) | b;
        }

        _isAnyUiOverlayOpen() {
            if (typeof document === 'undefined' || !document.getElementById) return false;
            if (this._menuScreenEl === undefined) this._menuScreenEl = document.getElementById('mainMenuScreen');
            if (this._bootModalEl === undefined) this._bootModalEl = document.getElementById('bootupPreferenceModal');
            if (this._victoryScreenEl === undefined) this._victoryScreenEl = document.getElementById('victoryScreen');
            if (this._gameOverScreenEl === undefined) this._gameOverScreenEl = document.getElementById('gameOverScreen');
            const m = this._menuScreenEl;
            if (m && m.classList && typeof m.classList.contains === 'function' && !m.classList.contains('hidden')) return true;
            const b = this._bootModalEl;
            if (b && b.classList && typeof b.classList.contains === 'function' && !b.classList.contains('hidden')) return true;
            const v = this._victoryScreenEl;
            if (v && v.classList && typeof v.classList.contains === 'function' && !v.classList.contains('hidden')) return true;
            const g = this._gameOverScreenEl;
            if (g && g.classList && typeof g.classList.contains === 'function' && !g.classList.contains('hidden')) return true;
            return false;
        }

        _resolveWhaleArrowColorHex(p) {
            const raw = (p && (p.color || p.bodyColor || p.skinColor)) ? (p.color || p.bodyColor || p.skinColor) : '#1e88e5';
            if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
            if (typeof PixiUtils !== 'undefined' && typeof PixiUtils.hexToNumber === 'function') {
                return PixiUtils.hexToNumber(raw, 0x1e88e5);
            }
            if (typeof raw === 'string') {
                const parsed = parseInt(raw.replace('#', ''), 16);
                if (Number.isFinite(parsed)) return parsed;
            }
            return 0x1e88e5;
        }

        triggerArrowDashAnim() {
            this._arrowDashAnimElapsed = 0.0;
        }

        /**
         * Computes zero-allocation screen-space state for:
         *  - Hollow-ring melee controller cursor (darkens for 0.25s on RT press, toggleable)
         *  - Classic small Left Stick arrow (90% black outline + semi-transparent whale-hue fill, toggleable)
         */
        computeControllerIndicatorState(camera, width, height, out, dtOverride, optScreenX, optScreenY, optZoom) {
            if (!this._ctrlIndScratch) {
                this._ctrlIndScratch = {
                    cursorVisible: false,
                    cursorX: 0,
                    cursorY: 0,
                    cursorAlpha: 0,
                    cursorTint: 0xd4d4d4,
                    cursorDarkened: false,
                    arrowVisible: false,
                    arrowX: 0,
                    arrowY: 0,
                    arrowAngle: 0,
                    arrowAlpha: 0,
                    arrowColorHex: 0x1e88e5,
                    arrowDashAnimElapsed: -1,
                    arrowDashThrustOffset: 0,
                    mouseCursorVisible: false,
                    mouseCursorHideSystem: false,
                    mouseCursorX: 0,
                    mouseCursorY: 0,
                    mouseCursorAlpha: 0,
                    mouseCursorTint: 0x1e88e5,
                    mouseCursorBaseColorHex: 0x1e88e5,
                    mouseCursorDarkened: false,
                    mouseCursorHeldItem: false,
                    cursorSplitActive: false,
                    cursorSplitSpread: 0,
                    cursorSplitCloseProgress: 0
                };
            }
            const res = out || this._ctrlIndScratch;
            res.cursorVisible = false;
            res.arrowVisible = false;
            res.cursorAlpha = 0;
            res.arrowAlpha = 0;
            res.arrowDashAnimElapsed = -1;
            res.arrowDashThrustOffset = 0;
            res.cursorTint = 0xd4d4d4;
            res.cursorDarkened = false;
            res.mouseCursorVisible = false;
            res.mouseCursorHideSystem = false;
            res.mouseCursorAlpha = 0;
            res.mouseCursorDarkened = false;
            res.mouseCursorHeldItem = false;
            res.cursorSplitActive = false;
            res.cursorSplitSpread = 0;
            res.cursorSplitCloseProgress = 0;

            const inp = (typeof InputManager !== 'undefined' && InputManager) ? InputManager.state : null;
            const p = (typeof player !== 'undefined' && player) ? player : null;
            const isBlocked = (typeof isSettingsOpen === 'function' && isSettingsOpen())
                || (typeof isPlacementMode !== 'undefined' && isPlacementMode)
                || (typeof isGameOver !== 'undefined' && isGameOver);
            const isCustomMouseBlocked = isBlocked || this._isAnyUiOverlayOpen();

            if (!inp || !p || !p.isPlayer || p.isDead || isBlocked) {
                this._ctrlCursorAlpha = 0;
                this._ctrlArrowAlpha = 0;
                this._ctrlCursorDarkenTimer = 0;
                this._ctrlPrevRtPressed = false;
                this._mouseCursorReticleFade = 0;
                this._arrowDashAnimElapsed = -1;
                this._prevPlayerDashing = false;
                return res;
            }

            const dt = (typeof dtOverride === 'number' && Number.isFinite(dtOverride) && dtOverride >= 0) ? dtOverride : 0.016;

            // 3. Custom in-game mouse cursor (Advanced Movement Mode, gameplay only)
            // Smoothly fade out whenever another reticle (dodgeball, harpoon, or controller melee ring) is displayed.
            const isGamepadActive = Boolean(inp.activeDevice === 'gamepad' && inp.connected);
            const isControllerDodgeball = Boolean(
                p.heldDodgeball
                && isGamepadActive
                && (typeof dodgeballReticleEnabled === 'undefined' || dodgeballReticleEnabled)
            );
            const hasDodgeballReticle = Boolean(
                p.heldDodgeball
                && (typeof dodgeballReticleEnabled === 'undefined' || dodgeballReticleEnabled)
            );
            const hasHarpoonReticle = Boolean(
                p.isHarpoonWhale
                && p.harpoon
                && (typeof harpoonReticleEnabled === 'undefined' || harpoonReticleEnabled)
            );
            const hasOtherReticle = Boolean(hasDodgeballReticle || hasHarpoonReticle || (this._ctrlCursorAlpha || 0) > 0.01);
            if (this._mouseCursorReticleFade === undefined) {
                this._mouseCursorReticleFade = hasOtherReticle ? 0.0 : 1.0;
            }
            if (hasOtherReticle) {
                this._mouseCursorReticleFade = Math.max(0.0, this._mouseCursorReticleFade - dt / 0.15);
            } else {
                this._mouseCursorReticleFade = Math.min(1.0, this._mouseCursorReticleFade + dt / 0.12);
            }

            const baseWhaleColor = this._resolveWhaleArrowColorHex(p);
            const isMouseActiveFlag = Boolean(
                typeof InputManager !== 'undefined' && InputManager
                && typeof InputManager.isMouseAimActive === 'function' && InputManager.isMouseAimActive()
            );
            const rawCursorAlpha = (inp.cursorAlpha !== undefined && Number.isFinite(inp.cursorAlpha)) ? inp.cursorAlpha : 1.0;
            const effectiveMouseAlpha = rawCursorAlpha * this._mouseCursorReticleFade;
            const usingKbmOrMouse = Boolean(inp.activeDevice === 'kbm' || isMouseActiveFlag);
            const mx = (typeof mouse !== 'undefined' && mouse && Number.isFinite(mouse.x))
                ? mouse.x
                : ((inp.mouseX !== null && Number.isFinite(inp.mouseX)) ? inp.mouseX : NaN);
            const my = (typeof mouse !== 'undefined' && mouse && Number.isFinite(mouse.y))
                ? mouse.y
                : ((inp.mouseY !== null && Number.isFinite(inp.mouseY)) ? inp.mouseY : NaN);
            const hasMouseCoords = Number.isFinite(mx) && Number.isFinite(my);

            const customCursorEn = (typeof customMouseCursorEnabled === 'undefined') ? true : Boolean(customMouseCursorEnabled);
            const clickDarkenFac = (typeof mouseClickDarkenFactor === 'number' && Number.isFinite(mouseClickDarkenFactor)) ? mouseClickDarkenFactor : 0.80;

            const holdingGrabbableItem = Boolean(p.heldItem && !p.heldItem.isDead);
            const cursorEnabled = (typeof controllerCursorEnabled === 'undefined') ? true : Boolean(controllerCursorEnabled);
            const useSplitItemCursor = Boolean(holdingGrabbableItem || (isControllerDodgeball && cursorEnabled));
            res.mouseCursorHeldItem = holdingGrabbableItem;
            // Animate split 4-quadrant console cursor:
            // - While holding a grabbable item or dodgeball (controller mode): shows 4-quadrant ring, spreading radially with charge (0..1)
            // - On throw/release: quickly snaps all 4 quadrants back together (0.20s) to reform the normal console cursor
            // - On switching controller -> KBM while holding a dodgeball: clears immediately with no ghost split cursor
            const MAX_CHARGE_SPREAD_PX = 12.0;
            const CLOSE_ANIM_SEC = 0.20;
            if (!isGamepadActive && this._heldItemCursorWasDodgeball && !holdingGrabbableItem) {
                this._heldItemCursorActive = false;
                this._heldItemCursorClosing = false;
                this._heldItemCursorCloseElapsed = 0.0;
                this._heldItemCursorSpread = 0.0;
                this._heldItemCursorWasDodgeball = false;
                this._ctrlCursorAlpha = 0.0;
                res.cursorSplitActive = false;
                res.cursorSplitSpread = 0.0;
                res.cursorSplitCloseProgress = 0.0;
            }
            if (useSplitItemCursor) {
                const chargeSource = holdingGrabbableItem ? p.heldItem : p.heldDodgeball;
                const rawItemCharge = (chargeSource && typeof chargeSource.spinCharge === 'number')
                    ? chargeSource.spinCharge
                    : (holdingGrabbableItem ? (p.heldItemCharge || 0.0) : 0.0);
                const maxItemCharge = (chargeSource && typeof chargeSource.getMaxCharge === 'function')
                    ? (chargeSource.getMaxCharge() || 1.0)
                    : 1.0;
                const clampedCharge = Math.max(0.0, Math.min(1.0, maxItemCharge > 0 ? (rawItemCharge / maxItemCharge) : rawItemCharge));
                const targetSpread = clampedCharge * MAX_CHARGE_SPREAD_PX;
                if (!this._heldItemCursorActive) {
                    this._heldItemCursorActive = true;
                    this._heldItemCursorClosing = false;
                    this._heldItemCursorCloseElapsed = 0.0;
                    this._heldItemCursorSpread = targetSpread;
                } else {
                    const smoothRate = Math.min(1.0, dt * 16.0);
                    this._heldItemCursorSpread += (targetSpread - this._heldItemCursorSpread) * smoothRate;
                }
                this._heldItemCursorWasDodgeball = Boolean(isControllerDodgeball && !holdingGrabbableItem);
                res.cursorSplitActive = true;
                res.cursorSplitSpread = this._heldItemCursorSpread;
                res.cursorSplitCloseProgress = 0.0;
            } else if (this._heldItemCursorActive) {
                // Rising edge of release/throw: launch snappy snap-together animation
                this._heldItemCursorActive = false;
                this._heldItemCursorWasDodgeball = false;
                this._heldItemCursorClosing = true;
                this._heldItemCursorCloseElapsed = 0.0;
                this._heldItemCursorCloseStart = this._heldItemCursorSpread || 0.0;
                res.cursorSplitActive = true;
                res.cursorSplitSpread = this._heldItemCursorCloseStart;
                res.cursorSplitCloseProgress = 0.0;
            } else if (this._heldItemCursorClosing) {
                this._heldItemCursorCloseElapsed = (this._heldItemCursorCloseElapsed || 0.0) + dt;
                const u = Math.max(0.0, Math.min(1.0, this._heldItemCursorCloseElapsed / CLOSE_ANIM_SEC));
                const ease = 1.0 - Math.pow(1.0 - u, 3);
                this._heldItemCursorSpread = (this._heldItemCursorCloseStart || 0.0) * (1.0 - ease);
                if (u >= 1.0 - 1e-4) {
                    this._heldItemCursorClosing = false;
                    this._heldItemCursorSpread = 0.0;
                    res.cursorSplitActive = false;
                    res.cursorSplitSpread = 0.0;
                    res.cursorSplitCloseProgress = 1.0;
                } else {
                    res.cursorSplitActive = true;
                    res.cursorSplitSpread = this._heldItemCursorSpread;
                    res.cursorSplitCloseProgress = ease;
                }
            }
            res.mouseCursorBaseColorHex = baseWhaleColor;
            res.mouseCursorDarkened = Boolean(inp.mouseDown);
            const effectiveCursorBase = holdingGrabbableItem ? 0xfacc15 : baseWhaleColor;
            res.mouseCursorTint = res.mouseCursorDarkened ? this._darkenHexColor(effectiveCursorBase, clickDarkenFac) : effectiveCursorBase;
            res.mouseCursorHideSystem = Boolean(customCursorEn && !isCustomMouseBlocked);
            if (customCursorEn && !isCustomMouseBlocked && usingKbmOrMouse && hasMouseCoords && effectiveMouseAlpha > 0.005) {
                res.mouseCursorVisible = true;
                res.mouseCursorX = mx;
                res.mouseCursorY = my;
                res.mouseCursorAlpha = effectiveMouseAlpha;
            }

            const camX = (camera && camera.x !== undefined) ? camera.x : 0;
            const camY = (camera && camera.y !== undefined) ? camera.y : 0;
            const zoom = Math.max(0.01, (typeof optZoom === 'number' && Number.isFinite(optZoom))
                ? optZoom
                : ((camera && camera.zoom !== undefined) ? camera.zoom : 1.0));
            const safeViewW = (typeof width === 'number' && width > 0) ? width : 0;
            const safeViewH = (typeof height === 'number' && height > 0) ? height : 0;
            // Anchor strictly to the rendered worldContainer screen position (matching dynamic zoom pivot & shake)
            const pScreenX = (typeof optScreenX === 'number' && Number.isFinite(optScreenX))
                ? optScreenX
                : ((p.x - camX) * zoom + safeViewW * 0.5 * (1.0 - zoom));
            const pScreenY = (typeof optScreenY === 'number' && Number.isFinite(optScreenY))
                ? optScreenY
                : ((p.y - camY) * zoom + safeViewH * 0.5 * (1.0 - zoom));

            const arrowEnabled = (typeof leftStickArrowEnabled === 'undefined') ? true : Boolean(leftStickArrowEnabled);

            // Track RT press rising edge to darken melee cursor for 0.25s
            const rtPressed = Boolean(inp.primaryPressed);
            if (rtPressed && !this._ctrlPrevRtPressed) {
                this._ctrlCursorDarkenTimer = 0.25;
            }
            this._ctrlPrevRtPressed = rtPressed;
            if ((this._ctrlCursorDarkenTimer || 0) > 0) {
                this._ctrlCursorDarkenTimer = Math.max(0.0, this._ctrlCursorDarkenTimer - dt);
            }
            const isDarkened = (this._ctrlCursorDarkenTimer || 0) > 0;
            res.cursorDarkened = isDarkened;
            // Match exact reference image light-grey console cursor tint (darkened on press)
            res.cursorTint = isDarkened ? 0x525252 : 0xd4d4d4;

            // 1. Hollow-ring melee / split item-held controller cursor
            // Shown for melee, held grabbable items, and dodgeballs in controller mode (replacing the 2-arc dodgeball reticle).
            const isMeleeOrSplitTarget = Boolean((!p.heldDodgeball && !p.isHarpoonWhale && !p.isSquid) || isControllerDodgeball);
            const hasStickAim = Boolean(inp.activeDevice === 'gamepad' && (inp.aimMag || 0) > 0.001);
            if (!this._ctrlClipHitScratch) {
                this._ctrlClipHitScratch = { dist: 0, nx: 0, ny: 0, bounceScale: 0.85, hitType: 'NONE', hitEntity: null };
            }
            if (cursorEnabled && isMeleeOrSplitTarget && hasStickAim) {
                const aimDirX = Math.cos(inp.aimAngle);
                const aimDirY = Math.sin(inp.aimAngle);
                let aimDxWorld = 0;
                let aimDyWorld = 0;
                let didClip = false;
                const HELD_ITEM_RANGE_SCALE = 0.80;
                const RANGE_EXTEND_RATE = 4.0;
                if (isControllerDodgeball && typeof castDodgeballAimRay === 'function') {
                    const tusk = (typeof p.getTuskLine === 'function') ? p.getTuskLine() : null;
                    const startX = tusk ? tusk.tipX : (p.x + Math.cos(p.angle || 0) * (p.baseWidth || 28));
                    const startY = tusk ? tusk.tipY : (p.y + Math.sin(p.angle || 0) * (p.baseWidth || 28));
                    const rawDbCharge = p.heldDodgeball.spinCharge || 0;
                    const telem = (typeof computeDodgeballChargeTelemetry === 'function')
                        ? computeDodgeballChargeTelemetry(rawDbCharge)
                        : null;
                    const baseRange = (typeof computeDodgeballChargeTelemetry === 'function')
                        ? computeDodgeballChargeTelemetry(0.0).flightRange
                        : 340;
                    const maxDist = Math.max(120, (baseRange || 340) * Math.min(1.0, inp.aimMag || 0.75)) * HELD_ITEM_RANGE_SCALE;
                    const clippedDist = castDodgeballAimRay(
                        startX, startY, aimDirX, aimDirY, maxDist,
                        p, null, null, null,
                        Boolean(telem && telem.isSpeedBall), p.heldDodgeball, p.heldDodgeball.radius,
                        this._ctrlClipHitScratch
                    );
                    this._ctrlClipHitScratch.hitEntity = null;
                    const targetDist = Math.max(0, Math.min(maxDist, clippedDist));
                    let finalDist = targetDist;
                    if (!this._ctrlCursorHasSmoothedDist || (this._ctrlCursorAlpha || 0) <= 0.005 || targetDist <= this._ctrlCursorSmoothedDist) {
                        this._ctrlCursorSmoothedDist = targetDist;
                        this._ctrlCursorHasSmoothedDist = true;
                        finalDist = targetDist;
                    } else {
                        const extendAlpha = (dt > 0) ? (1.0 - Math.exp(-dt * RANGE_EXTEND_RATE)) : 0.0;
                        this._ctrlCursorSmoothedDist = Math.min(targetDist, this._ctrlCursorSmoothedDist + (targetDist - this._ctrlCursorSmoothedDist) * extendAlpha);
                        finalDist = this._ctrlCursorSmoothedDist;
                    }
                    aimDxWorld = (startX + aimDirX * finalDist) - p.x;
                    aimDyWorld = (startY + aimDirY * finalDist) - p.y;
                    didClip = true;
                } else if (holdingGrabbableItem && typeof castGrabbableItemAimRay === 'function') {
                    const tusk = (typeof p.getTuskLine === 'function') ? p.getTuskLine() : null;
                    const startX = tusk ? tusk.tipX : (p.x + Math.cos(p.angle || 0) * (p.baseWidth || 28));
                    const startY = tusk ? tusk.tipY : (p.y + Math.sin(p.angle || 0) * (p.baseWidth || 28));
                    const maxDist = (105 + 115 * Math.min(1.0, inp.aimMag)) * 1.20;
                    const clippedDist = castGrabbableItemAimRay(
                        startX, startY, aimDirX, aimDirY, maxDist,
                        p, p.heldItem,
                        this._ctrlClipHitScratch
                    );
                    this._ctrlClipHitScratch.hitEntity = null;
                    const finalDist = Math.max(0, Math.min(maxDist, clippedDist));
                    this._ctrlCursorHasSmoothedDist = false;
                    this._ctrlCursorSmoothedDist = 0.0;
                    aimDxWorld = (startX + aimDirX * finalDist) - p.x;
                    aimDyWorld = (startY + aimDirY * finalDist) - p.y;
                    didClip = true;
                }
                if (!didClip) {
                    this._ctrlCursorHasSmoothedDist = false;
                    this._ctrlCursorSmoothedDist = 0.0;
                    const aimDistWorld = 105 + 115 * Math.min(1.0, inp.aimMag);
                    aimDxWorld = aimDirX * aimDistWorld;
                    aimDyWorld = aimDirY * aimDistWorld;
                }
                this._ctrlCursorLastDx = aimDxWorld * zoom;
                this._ctrlCursorLastDy = aimDyWorld * zoom;
                this._ctrlCursorAlpha = Math.min(1.0, (this._ctrlCursorAlpha || 0) + dt / 0.08);
            } else {
                this._ctrlCursorHasSmoothedDist = false;
                this._ctrlCursorSmoothedDist = 0.0;
                this._ctrlCursorAlpha = Math.max(0.0, (this._ctrlCursorAlpha || 0) - dt / 0.16);
            }
            if (cursorEnabled && isMeleeOrSplitTarget && this._ctrlCursorAlpha > 0.005) {
                const ease = this._ctrlCursorAlpha * this._ctrlCursorAlpha;
                let cx = pScreenX + (this._ctrlCursorLastDx || 0) * ease;
                let cy = pScreenY + (this._ctrlCursorLastDy || 0) * ease;
                if ((isControllerDodgeball || holdingGrabbableItem) && safeViewW > 0 && safeViewH > 0) {
                    const margin = 16.5;
                    const minX = Math.min(margin, safeViewW * 0.5);
                    const maxX = Math.max(minX, safeViewW - margin);
                    const minY = Math.min(margin, safeViewH * 0.5);
                    const maxY = Math.max(minY, safeViewH - margin);
                    if (cx < minX) cx = minX; else if (cx > maxX) cx = maxX;
                    if (cy < minY) cy = minY; else if (cy > maxY) cy = maxY;
                }
                res.cursorVisible = true;
                res.cursorX = cx;
                res.cursorY = cy;
                res.cursorAlpha = 0.92 * this._ctrlCursorAlpha;
            }

            // 2. Classic small orbiting arrow showing Left Stick direction + 1.0s dash thrust-and-return animation
            const isDashingNow = Boolean(p.isDashing || p.isRetracting || p.isBoosting);
            if (isDashingNow && !this._prevPlayerDashing) {
                this._arrowDashAnimElapsed = 0.0;
            }
            this._prevPlayerDashing = isDashingNow;

            let arrowDashThrustOffset = 0.0;
            const maxThrustPx = (typeof this.dashThrustDistancePx === 'number' && Number.isFinite(this.dashThrustDistancePx))
                ? this.dashThrustDistancePx
                : 22.0;
            if (this._arrowDashAnimElapsed !== undefined && this._arrowDashAnimElapsed >= 0.0) {
                const t = this._arrowDashAnimElapsed;
                const thrustDur = 0.25;
                const returnDur = 0.25;
                const totalDur = thrustDur + returnDur;
                if (t <= totalDur) {
                    let normCurve = 0.0;
                    if (t <= thrustDur) {
                        const u = t / thrustDur;
                        normCurve = 1.0 - (1.0 - u) * (1.0 - u); // Ease-out 0 -> 1 over 0.25s
                    } else {
                        const u = (t - thrustDur) / returnDur;
                        const easeInOut = u < 0.5 ? (2.0 * u * u) : (1.0 - Math.pow(-2.0 * u + 2.0, 2) * 0.5);
                        normCurve = 1.0 - easeInOut; // Ease-in-out 1 -> 0 over 0.25s
                    }
                    arrowDashThrustOffset = normCurve * maxThrustPx;
                    res.arrowDashAnimElapsed = t;
                    res.arrowDashThrustOffset = arrowDashThrustOffset;
                    this._arrowDashAnimElapsed = t + dt;
                } else {
                    this._arrowDashAnimElapsed = -1;
                    res.arrowDashAnimElapsed = -1;
                    res.arrowDashThrustOffset = 0.0;
                }
            }

            const hasStickMove = Boolean((inp.moveMag || 0) > 0.001);
            if (arrowEnabled && hasStickMove) {
                this._ctrlArrowAngle = inp.moveAngle;
                this._ctrlArrowAlpha = Math.min(1.0, (this._ctrlArrowAlpha || 0) + dt / 0.07);
            } else {
                this._ctrlArrowAlpha = Math.max(0.0, (this._ctrlArrowAlpha || 0) - dt / 0.12);
            }
            if (arrowEnabled && this._ctrlArrowAlpha > 0.005) {
                const orbitDist = ((p.baseWidth || 28) * 1.45 + 20 + arrowDashThrustOffset) * zoom;
                const ang = (this._ctrlArrowAngle !== undefined) ? this._ctrlArrowAngle : p.angle;
                res.arrowVisible = true;
                res.arrowAngle = ang;
                res.arrowX = pScreenX + Math.cos(ang) * orbitDist;
                res.arrowY = pScreenY + Math.sin(ang) * orbitDist;
                res.arrowAlpha = this._ctrlArrowAlpha;
                res.arrowColorHex = this._resolveWhaleArrowColorHex(p);
            }

            return res;
        }

        _ensureControllerDetectedPopupEl() {
            if (this._ctrlPopupEl) return this._ctrlPopupEl;
            if (typeof document === 'undefined' || !document.getElementById || !document.createElement) return null;
            const labelsRoot = this._worldLabelsEl || (this._worldLabelsEl = document.getElementById('hudWorldLabels'));
            if (!labelsRoot) return null;

            const el = document.createElement('div');
            el.id = 'controllerDetectedPopup';
            el.style.cssText = 'position:absolute;left:0;top:0;width:108px;height:58px;display:none;opacity:0;pointer-events:none;will-change:transform,opacity;filter:drop-shadow(0 5px 10px rgba(5,10,20,0.52));';
            // Compact carved mossy-stone & dark-navy crest matching Tusks's UI theme (notched dome silhouette + controller icon)
            el.innerHTML =
                '<svg width="108" height="58" viewBox="0 0 108 58" style="display:block;overflow:visible;">' +
                '<defs>' +
                '<linearGradient id="ctrlPopStone" x1="0" y1="0" x2="0" y2="1">' +
                '<stop offset="0%" stop-color="#5a6270" stop-opacity="0.94"/>' +
                '<stop offset="55%" stop-color="#404754" stop-opacity="0.94"/>' +
                '<stop offset="100%" stop-color="#2b313c" stop-opacity="0.95"/>' +
                '</linearGradient>' +
                '<linearGradient id="ctrlPopNavy" x1="0" y1="0" x2="0" y2="1">' +
                '<stop offset="0%" stop-color="rgba(30, 41, 59, 0.85)"/>' +
                '<stop offset="100%" stop-color="rgba(18, 28, 44, 0.90)"/>' +
                '</linearGradient>' +
                '<linearGradient id="ctrlPopMoss" x1="0" y1="0" x2="1" y2="1">' +
                '<stop offset="0%" stop-color="#4ade80"/>' +
                '<stop offset="55%" stop-color="#22c55e"/>' +
                '<stop offset="100%" stop-color="#15803d"/>' +
                '</linearGradient>' +
                '</defs>' +
                '<path d="M 25 20 C 28 20, 30 17.5, 31 13.5 C 32.5 6.5, 37.5 3, 44 3 L 64 3 C 70.5 3, 75.5 6.5, 77 13.5 C 78 17.5, 80 20, 83 20 L 96 20 C 101.5 20, 105 23.5, 105 29 L 105 46 C 105 51.5, 101.5 55, 96 55 L 12 55 C 6.5 55, 3 51.5, 3 46 L 3 29 C 3 23.5, 6.5 20, 12 20 Z" fill="url(#ctrlPopStone)" stroke="#141820" stroke-width="2.2" stroke-linejoin="round"/>' +
                '<path d="M 16 20.5 L 16 23.5 M 92 20.5 L 92 23.5 M 31 51.5 L 31 54.5 M 77 51.5 L 77 54.5 M 3.5 37 L 6.5 37 M 101.5 37 L 104.5 37" stroke="#1a1f28" stroke-width="1.3" stroke-linecap="round"/>' +
                '<path d="M 42 4.8 L 66 4.8 M 12 21.8 L 24.5 21.8 M 83.5 21.8 L 96 21.8" fill="none" stroke="#8b97aa" stroke-width="1.1" stroke-linecap="round" opacity="0.55"/>' +
                '<path d="M 25 23.5 C 29.8 23.5, 33.0 20.0, 34.4 14.3 C 35.6 8.8, 39.2 6.5, 44.2 6.5 L 63.8 6.5 C 68.8 6.5, 72.4 8.8, 73.6 14.3 C 75.0 20.0, 78.2 23.5, 83 23.5 L 95.5 23.5 C 99.1 23.5, 101.5 25.9, 101.5 29.4 L 101.5 45.6 C 101.5 49.1, 99.1 51.5, 95.5 51.5 L 12.5 51.5 C 8.9 51.5, 6.5 49.1, 6.5 45.6 L 6.5 29.4 C 6.5 25.9, 8.9 23.5, 12.5 23.5 Z" fill="url(#ctrlPopNavy)" stroke="#354256" stroke-width="1.1" stroke-linejoin="round"/>' +
                '<line x1="22" y1="50.0" x2="86" y2="50.0" stroke="#38bdf8" stroke-width="1.4" stroke-opacity="0.72" stroke-linecap="round"/>' +
                '<path d="M 85 19.8 Q 91.5 16.0 95.0 20.6 Q 89.5 23.8 85 19.8 Z" fill="url(#ctrlPopMoss)" stroke="#14532d" stroke-width="0.9" stroke-linejoin="round"/>' +
                '<circle cx="90.2" cy="19.1" r="1.05" fill="#86efac" opacity="0.75"/>' +
                '<path d="M 9.0 52.8 Q 14.5 49.5 18.2 53.6 Q 12.6 56.6 9.0 52.8 Z" fill="url(#ctrlPopMoss)" stroke="#14532d" stroke-width="0.9" stroke-linejoin="round"/>' +
                '<g transform="translate(54,14.2) scale(0.84)">' +
                '<path d="M -9.5 -6.5 C -12.8 -6.5, -15.3 -3.5, -16.6 2.8 C -17.3 6.2, -16.0 8.5, -13.6 8.5 C -11.4 8.5, -9.8 6.4, -8.3 4.2 C -7.4 2.9, -6.2 2.4, -4.4 2.4 L 4.4 2.4 C 6.2 2.4, 7.4 2.9, 8.3 4.2 C 9.8 6.4, 11.4 8.5, 13.6 8.5 C 16.0 8.5, 17.3 6.2, 16.6 2.8 C 15.3 -3.5, 12.8 -6.5, 9.5 -6.5 C 7.4 -6.5, 5.8 -5.6, 4.0 -5.6 L -4.0 -5.6 C -5.8 -5.6, -7.4 -6.5, -9.5 -6.5 Z" fill="#e2e8f0" fill-opacity="0.96" stroke="#141820" stroke-width="1.2" stroke-linejoin="round"/>' +
                '<path d="M -9.2 -3.3 L -7.6 -3.3 L -7.6 -1.7 L -6.0 -1.7 L -6.0 -0.1 L -7.6 -0.1 L -7.6 1.5 L -9.2 1.5 L -9.2 -0.1 L -10.8 -0.1 L -10.8 -1.7 L -9.2 -1.7 Z" fill="#121c2c"/>' +
                '<circle cx="-4.0" cy="1.1" r="1.5" fill="#121c2c"/>' +
                '<circle cx="4.0" cy="1.1" r="1.5" fill="#121c2c"/>' +
                '<circle cx="0" cy="-2.4" r="1.15" fill="#22c55e"/>' +
                '<circle cx="8.6" cy="-3.0" r="1.05" fill="#121c2c"/>' +
                '<circle cx="10.8" cy="-0.9" r="1.05" fill="#121c2c"/>' +
                '<circle cx="6.4" cy="-0.9" r="1.05" fill="#121c2c"/>' +
                '<circle cx="8.6" cy="1.2" r="1.05" fill="#121c2c"/>' +
                '</g>' +
                '</svg>' +
                '<span style="position:absolute;left:8px;right:8px;top:22px;height:27px;display:flex;align-items:center;justify-content:center;text-align:center;font:800 10.5px/1.1 -apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,\'Helvetica Neue\',Arial,sans-serif;color:#f1f5f9;letter-spacing:0.01em;text-shadow:0 1px 0 #0b0f17,0 1px 2px rgba(0,0,0,0.65);">Controller <br>detected!</span>';
            labelsRoot.appendChild(el);
            this._ctrlPopupEl = el;
            return el;
        }

        /**
         * Tracks controller connection during active gameplay and computes the
         * zero-allocation screen-space "Controller detected!" popup state:
         *  - Fade in:  0.75s
         *  - Hold:     3.00s
         *  - Fade out: 0.75s  (total 4.50s)
         * Follows the player whale on screen.
         */
        updateControllerDetectedPopup(camera, width, height, dtOverride) {
            if (!this._ctrlPopupScratch) {
                this._ctrlPopupScratch = { visible: false, alpha: 0, x: 0, y: 0, phase: 'idle' };
            }
            const res = this._ctrlPopupScratch;
            res.visible = false;
            res.alpha = 0;
            res.phase = 'idle';

            const nowMs = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
            let dt = dtOverride;
            if (typeof dt !== 'number' || !Number.isFinite(dt)) {
                if (this._ctrlPopupLastMs === undefined || this._ctrlPopupLastMs === null) {
                    dt = 0.016;
                } else {
                    dt = Math.min(0.1, Math.max(0.0, (nowMs - this._ctrlPopupLastMs) / 1000));
                }
            }
            this._ctrlPopupLastMs = nowMs;

            const inp = (typeof InputManager !== 'undefined' && InputManager) ? InputManager.state : null;
            const p = (typeof player !== 'undefined' && player) ? player : null;
            const menuEl = this._menuScreenEl !== undefined ? this._menuScreenEl : (this._menuScreenEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('mainMenuScreen') : null);
            const bootEl = this._bootModalEl !== undefined ? this._bootModalEl : (this._bootModalEl = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('bootupPreferenceModal') : null);
            const onMenu = Boolean(
                (menuEl && menuEl.classList && typeof menuEl.classList.contains === 'function' && !menuEl.classList.contains('hidden'))
                || (bootEl && bootEl.classList && typeof bootEl.classList.contains === 'function' && !bootEl.classList.contains('hidden'))
            );
            const isPlaying = Boolean(
                p && p.isPlayer && !p.isDead
                && !onMenu
                && !(typeof isSettingsOpen === 'function' && isSettingsOpen())
                && !(typeof isPlacementMode !== 'undefined' && isPlacementMode)
                && !(typeof isGameOver !== 'undefined' && isGameOver)
            );

            const isConnected = Boolean(inp && inp.connected);
            const prevConnected = Boolean(this._ctrlPopupPrevConnected);

            // Reset edge detector when controller disconnects so reconnecting shows the popup again
            if (!isConnected) {
                this._ctrlPopupPrevConnected = false;
            } else if (isPlaying && !prevConnected) {
                this._ctrlPopupPrevConnected = true;
                this._ctrlPopupElapsed = 0;
                this._ctrlPopupActive = true;
            }

            const FADE_IN = 0.75;
            const HOLD = 3.0;
            const FADE_OUT = 0.75;
            const TOTAL = FADE_IN + HOLD + FADE_OUT; // 4.5s

            if (this._ctrlPopupActive && isPlaying) {
                this._ctrlPopupElapsed = (this._ctrlPopupElapsed || 0) + dt;
                const t = this._ctrlPopupElapsed;
                if (t >= TOTAL) {
                    this._ctrlPopupActive = false;
                    this._ctrlPopupElapsed = 0;
                } else {
                    let alpha = 1.0;
                    let phase = 'hold';
                    if (t < FADE_IN) {
                        const u = Math.max(0, t / FADE_IN);
                        alpha = u * (2 - u);
                        phase = 'fade_in';
                    } else if (t > FADE_IN + HOLD) {
                        const u = Math.max(0, Math.min(1, (TOTAL - t) / FADE_OUT));
                        alpha = u * (2 - u);
                        phase = 'fade_out';
                    }
                    const camX = (camera && camera.x !== undefined) ? camera.x : 0;
                    const camY = (camera && camera.y !== undefined) ? camera.y : 0;
                    const zoom = Math.max(0.01, (camera && camera.zoom !== undefined) ? camera.zoom : 1.0);
                    const pScreenX = (p.x - camX) * zoom;
                    const pScreenY = (p.y - camY) * zoom;
                    const popW = 108;
                    const popH = 58;
                    const vw = (typeof width === 'number' && width > 0) ? width : 1920;
                    const vh = (typeof height === 'number' && height > 0) ? height : 1080;
                    let px = pScreenX + (p.baseWidth || 28) * 1.45 * zoom + 14;
                    let py = pScreenY - 12;
                    if (px < 10) px = 10;
                    if (px > vw - popW - 10) px = Math.max(10, vw - popW - 10);
                    if (py < 10) py = 10;
                    if (py > vh - popH - 10) py = Math.max(10, vh - popH - 10);

                    res.visible = true;
                    res.alpha = alpha;
                    res.x = px;
                    res.y = py;
                    res.phase = phase;
                }
            }

            const el = res.visible ? this._ensureControllerDetectedPopupEl() : this._ctrlPopupEl;
            if (el && el.style) {
                if (res.visible) {
                    el.style.display = 'block';
                    el.style.opacity = res.alpha.toFixed(3);
                    el.style.transform = `translate3d(${res.x.toFixed(1)}px, ${res.y.toFixed(1)}px, 0)`;
                } else if (el.style.display !== 'none') {
                    el.style.display = 'none';
                    el.style.opacity = '0';
                }
            }
            return res;
        }

        /**
         * Renders the hollow-ring melee controller cursor, classic Left Stick arrow,
         * and "Controller detected!" DOM popup using pure PixiJS WebGL pooled sprites.
         */
        renderControllerIndicators(graphics, camera, width, height, dtOverride, optScreenX, optScreenY, optZoom, optPrecomputedState) {
            this.updateControllerDetectedPopup(camera, width, height);
            const st = optPrecomputedState || this.computeControllerIndicatorState(camera, width, height, null, dtOverride, optScreenX, optScreenY, optZoom);
            const hideSys = Boolean(st.mouseCursorHideSystem);
            if (typeof globalThis !== 'undefined') {
                globalThis._advCustomCursorActive = hideSys;
            }
            if (typeof syncDodgeballSystemCursor === 'function') {
                syncDodgeballSystemCursor(hideSys);
            }
            if (!graphics) return;
            if (!st.cursorVisible && !st.arrowVisible && !st.mouseCursorVisible) return;

            const pool = graphics._reticleSpritePool;
            const texPack = pool ? this._ensureControllerIndicatorTextures() : null;
            if (pool && texPack && typeof PixiUtils !== 'undefined' && PixiUtils.acquirePooledSprite) {
                const invAA = 1.0 / (texPack.aaScale || 1);
                if (st.arrowVisible && texPack.arrowFill && texPack.arrowOutline) {
                    const spFill = PixiUtils.acquirePooledSprite(pool, texPack.arrowFill);
                    if (spFill) {
                        spFill.position.set(st.arrowX, st.arrowY);
                        spFill.rotation = st.arrowAngle;
                        spFill.scale.set(invAA, invAA);
                        spFill.tint = st.arrowColorHex;
                        spFill.alpha = 0.50 * st.arrowAlpha;
                    }
                    const spOut = PixiUtils.acquirePooledSprite(pool, texPack.arrowOutline);
                    if (spOut) {
                        spOut.position.set(st.arrowX, st.arrowY);
                        spOut.rotation = st.arrowAngle;
                        spOut.scale.set(invAA, invAA);
                        spOut.tint = 0x000000;
                        spOut.alpha = 0.90 * st.arrowAlpha;
                    }
                }
                if (st.cursorVisible && st.cursorSplitActive && texPack.cursorQuadFill && texPack.cursorQuadOutline) {
                    const spread = st.cursorSplitSpread || 0.0;
                    const closeP = st.cursorSplitCloseProgress || 0.0;
                    // On throw snap-close, pull quadrants slightly inward as they fuse into the solid ring
                    const pullIn = closeP * 1.65;
                    const diagOff = (spread - pullIn) * 0.70710678;
                    for (let q = 0; q < 4; q++) {
                        const rot = q * (Math.PI * 0.5);
                        const sx = (q === 0 || q === 3) ? 1 : -1;
                        const sy = (q === 0 || q === 1) ? 1 : -1;
                        const qx = st.cursorX + sx * diagOff;
                        const qy = st.cursorY + sy * diagOff;
                        const spQF = PixiUtils.acquirePooledSprite(pool, texPack.cursorQuadFill);
                        if (spQF) {
                            spQF.position.set(qx, qy);
                            spQF.rotation = rot;
                            spQF.scale.set(invAA, invAA);
                            spQF.tint = st.cursorTint;
                            spQF.alpha = st.cursorAlpha;
                        }
                        const spQO = PixiUtils.acquirePooledSprite(pool, texPack.cursorQuadOutline);
                        if (spQO) {
                            spQO.position.set(qx, qy);
                            spQO.rotation = rot;
                            spQO.scale.set(invAA, invAA);
                            spQO.tint = 0x000000;
                            spQO.alpha = 0.90 * st.cursorAlpha;
                        }
                    }
                    // Smooth cross-dissolve into solid normal ring during final 35% of snap-close
                    if (closeP > 0.65 && texPack.cursor) {
                        const mergeA = ((closeP - 0.65) / 0.35) * st.cursorAlpha;
                        const spCurM = PixiUtils.acquirePooledSprite(pool, texPack.cursor);
                        if (spCurM) {
                            spCurM.position.set(st.cursorX, st.cursorY);
                            spCurM.rotation = 0;
                            spCurM.scale.set(invAA, invAA);
                            spCurM.tint = st.cursorTint;
                            spCurM.alpha = mergeA;
                        }
                        if (texPack.cursorOutline) {
                            const spCurOM = PixiUtils.acquirePooledSprite(pool, texPack.cursorOutline);
                            if (spCurOM) {
                                spCurOM.position.set(st.cursorX, st.cursorY);
                                spCurOM.rotation = 0;
                                spCurOM.scale.set(invAA, invAA);
                                spCurOM.tint = 0x000000;
                                spCurOM.alpha = 0.90 * mergeA;
                            }
                        }
                    }
                } else if (st.cursorVisible && texPack.cursor) {
                    const spCur = PixiUtils.acquirePooledSprite(pool, texPack.cursor);
                    if (spCur) {
                        spCur.position.set(st.cursorX, st.cursorY);
                        spCur.rotation = 0;
                        spCur.scale.set(invAA, invAA);
                        spCur.tint = st.cursorTint;
                        spCur.alpha = st.cursorAlpha;
                    }
                    if (texPack.cursorOutline) {
                        const spCurOut = PixiUtils.acquirePooledSprite(pool, texPack.cursorOutline);
                        if (spCurOut) {
                            spCurOut.position.set(st.cursorX, st.cursorY);
                            spCurOut.rotation = 0;
                            spCurOut.scale.set(invAA, invAA);
                            spCurOut.tint = 0x000000;
                            spCurOut.alpha = 0.90 * st.cursorAlpha;
                        }
                    }
                }
                if (st.mouseCursorVisible && texPack.mouseCursorFill && texPack.mouseCursorOutline) {
                    const ax = texPack.mouseCursorAnchorX;
                    const ay = texPack.mouseCursorAnchorY;
                    const spPtrFill = PixiUtils.acquirePooledSprite(pool, texPack.mouseCursorFill);
                    if (spPtrFill) {
                        if (spPtrFill.anchor && typeof spPtrFill.anchor.set === 'function') spPtrFill.anchor.set(ax, ay);
                        spPtrFill.position.set(st.mouseCursorX, st.mouseCursorY);
                        spPtrFill.rotation = 0;
                        spPtrFill.scale.set(invAA, invAA);
                        spPtrFill.tint = st.mouseCursorTint;
                        spPtrFill.alpha = 0.92 * st.mouseCursorAlpha;
                    }
                    const spPtrOut = PixiUtils.acquirePooledSprite(pool, texPack.mouseCursorOutline);
                    if (spPtrOut) {
                        if (spPtrOut.anchor && typeof spPtrOut.anchor.set === 'function') spPtrOut.anchor.set(ax, ay);
                        spPtrOut.position.set(st.mouseCursorX, st.mouseCursorY);
                        spPtrOut.rotation = 0;
                        spPtrOut.scale.set(invAA, invAA);
                        spPtrOut.tint = st.mouseCursorHeldItem ? 0x78350f : 0x000000;
                        spPtrOut.alpha = 0.95 * st.mouseCursorAlpha;
                    }
                    // Item-held console cursor look: crisp cradle ring around pointer tip
                    if (st.mouseCursorHeldItem && typeof graphics.drawCircle === 'function') {
                        graphics.lineStyle(2.2, 0xfacc15, 0.92 * st.mouseCursorAlpha);
                        graphics.drawCircle(st.mouseCursorX + 2, st.mouseCursorY + 2, 11.5);
                        graphics.lineStyle(1.0, 0x0f172a, 0.85 * st.mouseCursorAlpha);
                        graphics.drawCircle(st.mouseCursorX + 2, st.mouseCursorY + 2, 13.0);
                        graphics.lineStyle(0);
                    }
                }
                return;
            }

            // Pure PixiJS Graphics fallback (no Canvas 2D)
            if (st.arrowVisible) {
                const ang = st.arrowAngle;
                const ca = Math.cos(ang), sa = Math.sin(ang);
                const nx = -sa, ny = ca;
                const ax = st.arrowX, ay = st.arrowY;
                const poly = [
                    ax + ca * 11.0, ay + sa * 11.0,
                    ax + ca * 1.5 - nx * 7.5,  ay + sa * 1.5 - ny * 7.5,
                    ax + ca * 1.5 - nx * 3.0,  ay + sa * 1.5 - ny * 3.0,
                    ax - ca * 10.5 - nx * 3.0, ay - sa * 10.5 - ny * 3.0,
                    ax - ca * 10.5 + nx * 3.0, ay - sa * 10.5 + ny * 3.0,
                    ax + ca * 1.5 + nx * 3.0,  ay + sa * 1.5 + ny * 3.0,
                    ax + ca * 1.5 + nx * 7.5,  ay + sa * 1.5 + ny * 7.5
                ];
                graphics.lineStyle(1.8, 0x000000, 0.90 * st.arrowAlpha);
                graphics.beginFill(st.arrowColorHex, 0.50 * st.arrowAlpha);
                graphics.drawPolygon(poly);
                graphics.endFill();
                graphics.lineStyle(0);
            }
            if (st.cursorVisible && st.cursorSplitActive) {
                const spread = st.cursorSplitSpread || 0.0;
                const closeP = st.cursorSplitCloseProgress || 0.0;
                const gapHalf = Math.max(0.0, 1.65 * (1.0 - closeP));
                const rIn = 7.6, rOut = 12.4;
                const outStart = gapHalf < rOut ? Math.asin(gapHalf / rOut) : 0;
                const outEnd = Math.PI * 0.5 - outStart;
                const inStart = gapHalf < rIn ? Math.asin(gapHalf / rIn) : 0;
                const inEnd = Math.PI * 0.5 - inStart;
                const diagOff = spread * 0.70710678;
                for (let q = 0; q < 4; q++) {
                    const baseRot = q * (Math.PI * 0.5);
                    const sx = (q === 0 || q === 3) ? 1 : -1;
                    const sy = (q === 0 || q === 1) ? 1 : -1;
                    const cx = st.cursorX + sx * diagOff;
                    const cy = st.cursorY + sy * diagOff;
                    const poly = [];
                    for (let s = 0; s <= 8; s++) {
                        const a = baseRot + outStart + (outEnd - outStart) * (s / 8);
                        poly.push(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
                    }
                    for (let s = 8; s >= 0; s--) {
                        const a = baseRot + inStart + (inEnd - inStart) * (s / 8);
                        poly.push(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
                    }
                    graphics.lineStyle(1.25, 0x000000, 0.90 * st.cursorAlpha);
                    graphics.beginFill(st.cursorTint, st.cursorAlpha);
                    graphics.drawPolygon(poly);
                    graphics.endFill();
                }
                graphics.lineStyle(0);
            } else if (st.cursorVisible) {
                graphics.lineStyle(4.2, st.cursorTint, st.cursorAlpha);
                graphics.drawCircle(st.cursorX, st.cursorY, 10.0);
                graphics.lineStyle(1.2, 0x000000, 0.90 * st.cursorAlpha);
                graphics.drawCircle(st.cursorX, st.cursorY, 12.4);
                graphics.drawCircle(st.cursorX, st.cursorY, 7.6);
                graphics.lineStyle(0);
            }
            if (st.mouseCursorVisible) {
                const mx = st.mouseCursorX, my = st.mouseCursorY;
                const ptrPoly = [
                    mx,        my,
                    mx,        my + 16.5,
                    mx + 4.2,  my + 12.8,
                    mx + 7.2,  my + 19.2,
                    mx + 9.8,  my + 18.0,
                    mx + 6.9,  my + 11.6,
                    mx + 12.0, my + 11.6
                ];
                graphics.lineStyle(1.8, st.mouseCursorHeldItem ? 0x78350f : 0x000000, 0.95 * st.mouseCursorAlpha);
                graphics.beginFill(st.mouseCursorTint, 0.92 * st.mouseCursorAlpha);
                graphics.drawPolygon(ptrPoly);
                graphics.endFill();
                if (st.mouseCursorHeldItem) {
                    graphics.lineStyle(2.2, 0xfacc15, 0.92 * st.mouseCursorAlpha);
                    graphics.drawCircle(mx + 2, my + 2, 11.5);
                    graphics.lineStyle(1.0, 0x0f172a, 0.85 * st.mouseCursorAlpha);
                    graphics.drawCircle(mx + 2, my + 2, 13.0);
                    graphics.lineStyle(0);
                }
                graphics.lineStyle(0);
            }
        }

        destroy() {
            if (this.vignetteFilter) {
                if (this.targetContainer && this.targetContainer.filters) {
                    this.targetContainer.filters = null;
                }
                this.vignetteFilter = null;
            }
            if (this.dazeBlurFilter) {
                if (typeof this.dazeBlurFilter.destroy === 'function') {
                    this.dazeBlurFilter.destroy();
                }
                this.dazeBlurFilter = null;
                this._dazeFilterArray = null;
            }
            if (this.envBlurFilter) {
                if (typeof this.envBlurFilter.destroy === 'function') {
                    this.envBlurFilter.destroy();
                }
                this.envBlurFilter = null;
                this._envFilterArray = null;
            }
            if (this.floorDepthFilter) {
                if (typeof this.floorDepthFilter.destroy === 'function') {
                    this.floorDepthFilter.destroy();
                }
                this.floorDepthFilter = null;
                this._floorDepthActive = false;
            }
            if (this.vignetteSprite) {
                if (this.vignetteSprite.parent) this.vignetteSprite.parent.removeChild(this.vignetteSprite);
                this.vignetteSprite.destroy();
                this.vignetteSprite = null;
            }
            if (this._vignetteTexture) {
                this._vignetteTexture.destroy(true);
                this._vignetteTexture = null;
            }
            if (this._inkScreenMesh) {
                if (this._inkScreenMesh.parent) this._inkScreenMesh.parent.removeChild(this._inkScreenMesh);
                if (typeof this._inkScreenMesh.destroy === 'function') this._inkScreenMesh.destroy();
                this._inkScreenMesh = null;
            }
            if (this._inkScreenGeom && typeof this._inkScreenGeom.destroy === 'function') {
                this._inkScreenGeom.destroy();
                this._inkScreenGeom = null;
            }
            if (this._inkScreenProgram && typeof this._inkScreenProgram.destroy === 'function') {
                this._inkScreenProgram.destroy();
            }
            this._inkScreenProgram = null;
            this._inkScreenShader = null;
            if (this.causticSprite1) {
                if (this.causticSprite1.parent) this.causticSprite1.parent.removeChild(this.causticSprite1);
                this.causticSprite1.destroy();
                this.causticSprite1 = null;
            }
            if (this.causticSprite2) {
                if (this.causticSprite2.parent) this.causticSprite2.parent.removeChild(this.causticSprite2);
                this.causticSprite2.destroy();
                this.causticSprite2 = null;
            }
            if (this._causticTex1) {
                this._causticTex1.destroy(true);
                this._causticTex1 = null;
            }
            if (this._causticTex2) {
                this._causticTex2.destroy(true);
                this._causticTex2 = null;
            }
            if (this._pointLightPool) {
                const ownC = this._pointLightPool._ownedContainer;
                if (PixiUtils && PixiUtils.destroySpritePool) PixiUtils.destroySpritePool(this._pointLightPool);
                if (ownC) {
                    if (ownC.parent) ownC.parent.removeChild(ownC);
                    if (typeof ownC.destroy === 'function') ownC.destroy({ children: true });
                }
                this._pointLightPool = null;
            }
            if (this._ctrlIndTexPack) {
                if (this._ctrlIndTexPack.cursor) this._ctrlIndTexPack.cursor.destroy(true);
                if (this._ctrlIndTexPack.cursorOutline) this._ctrlIndTexPack.cursorOutline.destroy(true);
                if (this._ctrlIndTexPack.arrowFill) this._ctrlIndTexPack.arrowFill.destroy(true);
                if (this._ctrlIndTexPack.arrowOutline) this._ctrlIndTexPack.arrowOutline.destroy(true);
                if (this._ctrlIndTexPack.mouseCursorFill) this._ctrlIndTexPack.mouseCursorFill.destroy(true);
                if (this._ctrlIndTexPack.mouseCursorOutline) this._ctrlIndTexPack.mouseCursorOutline.destroy(true);
                this._ctrlIndTexPack = null;
            }
            if (this._ctrlPopupEl) {
                if (this._ctrlPopupEl.parentNode) this._ctrlPopupEl.parentNode.removeChild(this._ctrlPopupEl);
                this._ctrlPopupEl = null;
            }
            this._menuScreenEl = undefined;
            this._bootModalEl = undefined;
            this._victoryScreenEl = undefined;
            this._gameOverScreenEl = undefined;
            if (typeof globalThis !== 'undefined') globalThis._advCustomCursorActive = false;
            if (this._pointLightTex) {
                this._pointLightTex.destroy(true);
                this._pointLightTex = null;
            }
            if (this.floatingTextPool) {
                for (let i = 0; i < this.floatingTextPool.length; i++) {
                    const el = this.floatingTextPool[i];
                    if (el && el.parentNode) el.parentNode.removeChild(el);
                    else if (el && typeof el.destroy === 'function') el.destroy();
                }
                this.floatingTextPool = [];
            }
        }
    }

    return PixiOverlayManager;
}));
