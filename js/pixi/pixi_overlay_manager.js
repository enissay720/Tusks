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
            this._lastVigColorHex = '#020617';
            this._filtersScratch = [];
            this._oceanicPassActive = true;
            this._floorWaterIntegrated = false;
            this._dazePlayerUV = [0.5, 0.5];
            this._dazeResVec = [1920, 1080];
            this._dazeFilterArray = null;
            this._dazeBlurActive = false;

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

            this.initUnifiedOceanicShader();
            this.initVignetteShader();
            this.initWaterWarpShader();
            this.initDazeBlurShader();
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
                            vec2 uv = (vTextureCoord - 0.5) * 2.0;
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
            if (player.disorientTimer > 0) return 1.0;
            return Math.max(0.0, Math.min(1.0, player.dazeEffectFadeTimer || 0.0));
        }

        /**
         * Single-pass GPU radial distance blur applied to moving objects while dazed.
         */
        initDazeBlurShader() {
            if (typeof PIXI === 'undefined' || typeof PIXI.Filter !== 'function') return;
            try {
                const fragmentShader = `
                    precision mediump float;
                    varying vec2 vTextureCoord;
                    uniform sampler2D uSampler;
                    uniform vec2 uPlayerUV;
                    uniform vec2 uResolution;
                    uniform float uDazeStrength;
                    uniform float uTime;

                    void main(void) {
                        vec4 center = texture2D(uSampler, vTextureCoord);
                        if (uDazeStrength <= 0.001) {
                            gl_FragColor = center;
                            return;
                        }
                        float aspect = uResolution.x / max(1.0, uResolution.y);
                        vec2 delta = (vTextureCoord - uPlayerUV) * vec2(aspect, 1.0);
                        float dist = length(delta);

                        // Minimal blur near the player; super blurry as moving objects get farther away
                        float distFactor = smoothstep(0.05, 0.68, dist);
                        float blurPx = uDazeStrength * (1.0 + 36.0 * pow(distFactor, 1.25));
                        vec2 texel = blurPx / max(uResolution, vec2(1.0));

                        float wobble = sin(uTime * 6.5) * 0.18 * distFactor * uDazeStrength;
                        vec2 centerCoord = clamp(vTextureCoord + vec2(wobble * 0.012, 0.0), 0.0, 1.0);

                        vec4 acc = texture2D(uSampler, centerCoord) * 1.4;
                        float wSum = 1.4;

                        for (int i = 0; i < 6; i++) {
                            float ang = float(i) * 1.04719755 + uTime * 1.2;
                            vec2 off = vec2(cos(ang), sin(ang)) * texel * 0.48;
                            acc += texture2D(uSampler, clamp(vTextureCoord + off, 0.0, 1.0)) * 1.0;
                            wSum += 1.0;
                        }
                        for (int j = 0; j < 10; j++) {
                            float ang = float(j) * 0.62831853 - uTime * 0.9;
                            vec2 off = vec2(cos(ang), sin(ang)) * texel;
                            acc += texture2D(uSampler, clamp(vTextureCoord + off, 0.0, 1.0)) * 0.72;
                            wSum += 0.72;
                        }

                        gl_FragColor = acc / wSum;
                    }
                `;

                this.dazeBlurFilter = new PIXI.Filter(null, fragmentShader, {
                    uPlayerUV: this._dazePlayerUV,
                    uResolution: this._dazeResVec,
                    uDazeStrength: 0.0,
                    uTime: 0.0
                });
                this._dazeFilterArray = [this.dazeBlurFilter];
            } catch (err) {
                console.warn('[PixiOverlayManager] Daze Blur Shader compile fallback:', err);
                this.dazeBlurFilter = null;
                this._dazeFilterArray = null;
            }
        }

        /**
         * Update moving-object distance blur filter (bypassed cleanly when dazeStrength <= 0.001).
         */
        updateDazeBlur(movingContainer, width, height, pScreenX, pScreenY, dazeStrength, screenRect = null) {
            if (!movingContainer) return;
            const active = (dazeStrength > 0.001 && this.dazeBlurFilter && this._dazeFilterArray);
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
            u.uTime = this.internalTime;

            if (screenRect) movingContainer.filterArea = screenRect;
            if (movingContainer.filters !== this._dazeFilterArray) {
                movingContainer.filters = this._dazeFilterArray;
            }
            this._dazeBlurActive = true;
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
                    uniform vec2 uResolution;

                    void main(void) {
                        vec4 color = texture2D(uSampler, vTextureCoord);
                        if (uIntensity <= 0.001) {
                            gl_FragColor = color;
                            return;
                        }

                        // Normalized UV centered at (0, 0), spanning [-1.0, 1.0]
                        vec2 uv = (vTextureCoord - 0.5) * 2.0;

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
                    uniform vec2 uResolution;

                    void main(void) {
                        if (uStrength <= 0.0001) {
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
                        vec2 warpOffset = distortion * (0.003 * uStrength);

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

        updateScreenOverlay(width, height, dt) {
            if (!this.overlayGraphics) return;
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
            const vigIntensity = (typeof vignetteIntensity !== 'undefined') ? vignetteIntensity : 0.40;
            const dazeStrength = this.getActiveDazeStrength();
            const effVigIntensity = (vigIntensity > 0.001)
                ? Math.min(1.0, vigIntensity * (1.0 + 0.40 * dazeStrength))
                : (dazeStrength > 0.001 ? 0.22 * dazeStrength : 0.0);
            const vigRadius = (typeof vignetteRadius !== 'undefined') ? vignetteRadius : 0.85;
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

            const hasVignetteSprite = this._updateVignetteSprite(width, height, effVigIntensity, vigRadius, vigColorHex);

            if (this.unifiedOceanicFilter && this.unifiedOceanicFilter.uniforms) {
                const u = this.unifiedOceanicFilter.uniforms;
                u.uResolution = this._resVec;
                u.uTime = this.internalTime;
                u.uWarpStrength = (warpEnabled && warpStrength > 0.001) ? warpStrength : 0.0;
                u.uWarpSpeed = warpSpeed;
                u.uWarpFrequency = warpFreq;

                u.uVigIntensity = (effVigIntensity > 0.001) ? Math.min(1.0, effVigIntensity) : 0.0;
                u.uVigRadius = vigRadius;
                u.uVigSoftness = 0.45;
                u.uApplyVignette = hasVignetteSprite ? 0.0 : 1.0;
                u.uVigColor = this._vigColorVec;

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
                        this.vignetteFilter.uniforms.uRadius = vigRadius;
                        this.vignetteFilter.uniforms.uSoftness = 0.45;
                        this.vignetteFilter.uniforms.uColor = this._vigColorVec;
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
            const promptEl = hasDomPrompt ? document.getElementById('hudPlacementPrompt') : null;
            if (typeof isPlacementMode !== 'undefined' && isPlacementMode && typeof mouse !== 'undefined') {
                const radius = 22;
                const mx = mouse.x;
                const my = mouse.y;
                const time = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.005;

                for (let s = 0; s < 2; s++) {
                    const baseAngle = time + (s === 0 ? 0 : Math.PI);
                    this.overlayGraphics.lineStyle(3.6, 0x10b981, 1.0);
                    this.overlayGraphics.arc(mx, my, radius, baseAngle, baseAngle + Math.PI * 0.74);

                    const headAngle = baseAngle + Math.PI * 0.74;
                    const ax = mx + Math.cos(headAngle) * radius;
                    const ay = my + Math.sin(headAngle) * radius;
                    const tanAngle = headAngle + Math.PI * 0.5;
                    this.overlayGraphics.lineStyle(0);
                    this.overlayGraphics.beginFill(0x10b981, 1.0);
                    this.overlayGraphics.drawPolygon([
                        ax + Math.cos(tanAngle) * 7.5, ay + Math.sin(tanAngle) * 7.5,
                        ax - Math.cos(tanAngle - 0.7) * 7.5, ay - Math.sin(tanAngle - 0.7) * 7.5,
                        ax - Math.cos(tanAngle + 0.7) * 7.5, ay - Math.sin(tanAngle + 0.7) * 7.5
                    ]);
                    this.overlayGraphics.endFill();
                }

                if (promptEl) {
                    promptEl.classList.remove('hidden');
                    promptEl.style.left = `${Math.round(mx)}px`;
                    promptEl.style.top = `${Math.round(my)}px`;
                    const titleEl = document.getElementById('hudPlacementTitle');
                    if (titleEl) {
                        let deployName = 'Random FFA Enemy (T0)';
                        const pType = (typeof placementEntityType !== 'undefined') ? placementEntityType : '';
                        if (pType === 'mineral') deployName = 'Mineral Deposit (15 HP)';
                        else if (pType === 'mine') deployName = 'Naval Mine (Explosive • 8 Prongs)';
                        else if (pType === 'mothership') deployName = 'Mothership Boss (T3, Non-Mission)';
                        else if (pType === 'robowhale') deployName = 'Robowhale (Tier 1)';
                        else if (pType === 'robowhale_noai') deployName = 'Robowhale (No AI / Dummy Target)';
                        else if (pType === 'robowhale_t2') deployName = 'Tier 2 Robowhale [Lv 10, 2 HP]';
                        else if (pType === 'robowhale_t3') deployName = 'Tier 3 Robowhale [Lv 20, 3 HP]';
                        else if (pType === 'ffa_noai') deployName = 'FFA Bot (No AI / Dummy Target)';
                        else if (pType === 'reinforcement') deployName = 'reinforcmentAI (T1 • 100s Default)';
                        else if (pType === 'friendly') deployName = 'Friendly AI (T1)';
                        else if (pType === 'enemy') deployName = 'Enemy AI (T2)';
                        else if (pType === 'zombie') deployName = 'Undead Zombie (T4 • Infectious)';
                        else if (pType === 'squid') deployName = 'Squid (Physics • 5 Arms, 2 Tentacles)';
                        else if (pType === 'dodgeball') deployName = 'Dodgeball (Neutral / Team Combat Ball)';
                        else if (pType === 'dodgeball_team1') deployName = 'DodgeballAI (Team 1 • Blue)';
                        else if (pType === 'dodgeball_team2') deployName = 'DodgeballAI (Team 2 • Red)';
                        titleEl.textContent = `Multi-Deploy: ${deployName}`;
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
            if (this.vignetteSprite) {
                if (this.vignetteSprite.parent) this.vignetteSprite.parent.removeChild(this.vignetteSprite);
                this.vignetteSprite.destroy();
                this.vignetteSprite = null;
            }
            if (this._vignetteTexture) {
                this._vignetteTexture.destroy(true);
                this._vignetteTexture = null;
            }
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
