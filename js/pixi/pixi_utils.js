/**
 * js/pixi/pixi_utils.js
 * Common utility functions for PixiJS WebGL subsystem
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.PixiUtils = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    function hexToNumber(hexStr, defaultHex = 0xffffff) {
        if (!hexStr) return defaultHex;
        if (typeof hexStr === 'number') return hexStr;
        if (typeof hexStr === 'string') {
            if (hexStr.charCodeAt(0) === 35) { // '#'
                if (hexStr.length === 7) return parseInt(hexStr.substring(1), 16);
                if (hexStr.length === 4) {
                    const r = hexStr[1], g = hexStr[2], b = hexStr[3];
                    return parseInt(r + r + g + g + b + b, 16);
                }
            } else if (hexStr.startsWith('rgb')) {
                const match = hexStr.match(/\d+/g);
                if (match && match.length >= 3) {
                    return (parseInt(match[0]) << 16) | (parseInt(match[1]) << 8) | parseInt(match[2]);
                }
            }
        }
        return defaultHex;
    }

    function hexToRgbNormalized(hexStr, defaultRgb = [0.008, 0.024, 0.090]) {
        if (!hexStr || typeof hexStr !== 'string') return defaultRgb;
        let hex = hexStr.replace('#', '');
        if (hex.length === 3) {
            hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
        }
        if (hex.length !== 6) return defaultRgb;
        const r = parseInt(hex.substring(0, 2), 16) / 255;
        const g = parseInt(hex.substring(2, 4), 16) / 255;
        const b = parseInt(hex.substring(4, 6), 16) / 255;
        return [r, g, b];
    }

    function hexNumToRgbNormalizedInto(hexNum, out) {
        out[0] = ((hexNum >> 16) & 255) / 255;
        out[1] = ((hexNum >> 8) & 255) / 255;
        out[2] = (hexNum & 255) / 255;
    }

    function adjustHexColor(hexNum, factor) {
        const r = Math.min(255, Math.max(0, Math.round(((hexNum >> 16) & 0xff) * factor)));
        const g = Math.min(255, Math.max(0, Math.round(((hexNum >> 8) & 0xff) * factor)));
        const b = Math.min(255, Math.max(0, Math.round((hexNum & 0xff) * factor)));
        return (r << 16) | (g << 8) | b;
    }

    function mixHexColor(aHex, bHex, t) {
        const ar = (aHex >> 16) & 0xff, ag = (aHex >> 8) & 0xff, ab = aHex & 0xff;
        const br = (bHex >> 16) & 0xff, bg = (bHex >> 8) & 0xff, bb = bHex & 0xff;
        const r = Math.min(255, Math.max(0, Math.round(ar + (br - ar) * t)));
        const g = Math.min(255, Math.max(0, Math.round(ag + (bg - ag) * t)));
        const b = Math.min(255, Math.max(0, Math.round(ab + (bb - ab) * t)));
        return (r << 16) | (g << 8) | b;
    }

    function normalizeAngle(a) {
        while (a > Math.PI) a -= Math.PI * 2;
        while (a < -Math.PI) a += Math.PI * 2;
        return a;
    }

    function catmullRom(p0, p1, p2, p3, u) {
        const u2 = u * u;
        const u3 = u2 * u;
        return 0.5 * (
            (2 * p1) +
            (-p0 + p2) * u +
            (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
            (-p0 + 3 * p1 - 3 * p2 + p3) * u3
        );
    }

    let _activeRenderer = null;
    let _whiteFallbackTex = null;

    function setRenderer(renderer) {
        _activeRenderer = renderer || null;
    }

    function getRenderer() {
        return _activeRenderer;
    }

    function getFallbackWhiteTexture() {
        if (typeof PIXI === 'undefined') return null;
        if (!_whiteFallbackTex && PIXI.Texture && typeof PIXI.Texture.fromBuffer === 'function') {
            try {
                const pma = (PIXI.ALPHA_MODES && PIXI.ALPHA_MODES.PMA !== undefined) ? PIXI.ALPHA_MODES.PMA : 1;
                _whiteFallbackTex = PIXI.Texture.fromBuffer(new Uint8Array([255, 255, 255, 255]), 1, 1, { alphaMode: pma });
            } catch (e) {
                _whiteFallbackTex = PIXI.Texture.WHITE || null;
            }
        }
        return _whiteFallbackTex || (PIXI.Texture ? PIXI.Texture.WHITE : null);
    }

    function createSolidTexture(w, h, r = 255, g = 255, b = 255, a = 255) {
        if (typeof PIXI === 'undefined' || !PIXI.Texture) return null;
        if (typeof PIXI.Texture.fromBuffer === 'function') {
            const total = w * h * 4;
            const buf = new Uint8Array(total);
            const aNorm = a / 255;
            const pr = Math.round(r * aNorm);
            const pg = Math.round(g * aNorm);
            const pb = Math.round(b * aNorm);
            for (let i = 0; i < total; i += 4) {
                buf[i] = pr; buf[i + 1] = pg; buf[i + 2] = pb; buf[i + 3] = a;
            }
            const pma = (PIXI.ALPHA_MODES && PIXI.ALPHA_MODES.PMA !== undefined) ? PIXI.ALPHA_MODES.PMA : 1;
            return PIXI.Texture.fromBuffer(buf, w, h, { alphaMode: pma });
        }
        return getFallbackWhiteTexture();
    }

    function createRadialTexture(size, stops) {
        if (typeof PIXI === 'undefined' || !PIXI.Texture || typeof PIXI.Texture.fromBuffer !== 'function') {
            return getFallbackWhiteTexture();
        }
        const buf = new Uint8Array(size * size * 4);
        const half = size * 0.5;
        const nStops = stops.length;
        for (let y = 0; y < size; y++) {
            const dy = (y + 0.5) - half;
            for (let x = 0; x < size; x++) {
                const dx = (x + 0.5) - half;
                const t = Math.min(1.0, Math.hypot(dx, dy) / half);
                let s0 = stops[0], s1 = stops[nStops - 1];
                for (let k = 0; k < nStops - 1; k++) {
                    if (t >= stops[k][0] && t <= stops[k + 1][0]) {
                        s0 = stops[k]; s1 = stops[k + 1]; break;
                    }
                }
                const span = Math.max(0.0001, s1[0] - s0[0]);
                const f = Math.max(0, Math.min(1, (t - s0[0]) / span));
                const idx = (y * size + x) * 4;
                const a = (s0[4] + (s1[4] - s0[4]) * f);
                // Premultiplied alpha for WebGL Sprite/ParticleContainer fidelity
                buf[idx]     = Math.round((s0[1] + (s1[1] - s0[1]) * f) * a);
                buf[idx + 1] = Math.round((s0[2] + (s1[2] - s0[2]) * f) * a);
                buf[idx + 2] = Math.round((s0[3] + (s1[3] - s0[3]) * f) * a);
                buf[idx + 3] = Math.round(a * 255);
            }
        }
        const pma = (PIXI.ALPHA_MODES && PIXI.ALPHA_MODES.PMA !== undefined) ? PIXI.ALPHA_MODES.PMA : 1;
        return PIXI.Texture.fromBuffer(buf, size, size, { alphaMode: pma });
    }

    function createSimplexNoiseTexture(size = 128, opts = {}) {
        if (typeof PIXI === 'undefined' || !PIXI.Texture || typeof PIXI.Texture.fromBuffer !== 'function') {
            return getFallbackWhiteTexture();
        }
        const scale = (opts.scale !== undefined) ? opts.scale : 1.6;
        const octaves = (opts.octaves !== undefined) ? opts.octaves : 2;
        const rLight = (opts.lightRgb && opts.lightRgb[0] !== undefined) ? opts.lightRgb[0] : 255;
        const gLight = (opts.lightRgb && opts.lightRgb[1] !== undefined) ? opts.lightRgb[1] : 255;
        const bLight = (opts.lightRgb && opts.lightRgb[2] !== undefined) ? opts.lightRgb[2] : 255;
        const rDark = (opts.darkRgb && opts.darkRgb[0] !== undefined) ? opts.darkRgb[0] : 0;
        const gDark = (opts.darkRgb && opts.darkRgb[1] !== undefined) ? opts.darkRgb[1] : 0;
        const bDark = (opts.darkRgb && opts.darkRgb[2] !== undefined) ? opts.darkRgb[2] : 0;
        const alphaScale = (opts.alpha !== undefined) ? opts.alpha : 0.10;
        const seed = (opts.seed !== undefined) ? opts.seed : 4242;

        let snLib = (typeof SimplexNoise !== 'undefined' && SimplexNoise) ? SimplexNoise
            : (typeof globalThis !== 'undefined' && globalThis.SimplexNoise ? globalThis.SimplexNoise : null);
        if (!snLib && typeof require === 'function') {
            try { snLib = require('../lib/simplex-noise.min.js'); } catch (e) {}
        }
        let noise4D = null;
        if (snLib && typeof snLib.createNoise4D === 'function') {
            const rng = (typeof createSeededRng === 'function') ? createSeededRng(seed) : Math.random;
            noise4D = snLib.createNoise4D(rng);
        }

        const buf = new Uint8Array(size * size * 4);
        const twoPi = Math.PI * 2;
        for (let y = 0; y < size; y++) {
            const v = (y / size) * twoPi;
            const cv = Math.cos(v);
            const sv = Math.sin(v);
            for (let x = 0; x < size; x++) {
                const u = (x / size) * twoPi;
                const cu = Math.cos(u);
                const su = Math.sin(u);
                let n = 0;
                if (noise4D) {
                    let amp = 1.0, freq = scale, norm = 0;
                    for (let o = 0; o < octaves; o++) {
                        n += noise4D(cu * freq, su * freq, cv * freq, sv * freq) * amp;
                        norm += amp;
                        freq *= 2.0;
                        amp *= 0.5;
                    }
                    n = norm > 0 ? (n / norm) : 0;
                } else {
                    n = Math.sin(u * 2.0 + cv) * Math.cos(v * 2.0 - su) * 0.5;
                }
                const t = Math.max(0, Math.min(1, n * 0.5 + 0.5));
                const contrast = Math.abs(t - 0.5) * 2.0;
                const a = Math.max(0, Math.min(1, contrast * alphaScale));
                const r = rDark + (rLight - rDark) * t;
                const g = gDark + (gLight - gDark) * t;
                const b = bDark + (bLight - bDark) * t;
                const idx = (y * size + x) * 4;
                buf[idx]     = Math.round(r * a);
                buf[idx + 1] = Math.round(g * a);
                buf[idx + 2] = Math.round(b * a);
                buf[idx + 3] = Math.round(a * 255);
            }
        }
        const pma = (PIXI.ALPHA_MODES && PIXI.ALPHA_MODES.PMA !== undefined) ? PIXI.ALPHA_MODES.PMA : 1;
        const texOpts = { alphaMode: pma };
        if (PIXI.WRAP_MODES && PIXI.WRAP_MODES.REPEAT !== undefined) {
            texOpts.wrapMode = PIXI.WRAP_MODES.REPEAT;
        }
        return PIXI.Texture.fromBuffer(buf, size, size, texOpts);
    }

    function bakeGraphicsTexture(gfx, w, h, ox = 0, oy = 0, scaleX = 1, scaleY = scaleX, texOpts = null) {
        if (typeof PIXI === 'undefined') return null;
        if (_activeRenderer && typeof _activeRenderer.render === 'function' && PIXI.RenderTexture) {
            const rt = PIXI.RenderTexture.create({
                width: w,
                height: h,
                resolution: 1,
                scaleMode: (texOpts && texOpts.scaleMode !== undefined) ? texOpts.scaleMode : undefined
            });
            const m = PIXI.Matrix ? new PIXI.Matrix() : null;
            if (m) {
                m.scale(scaleX, scaleY);
                m.translate(ox, oy);
            }
            _activeRenderer.render(gfx, { renderTexture: rt, clear: true, transform: m });
            if (typeof gfx.destroy === 'function') gfx.destroy();
            return rt;
        }
        if (gfx && typeof gfx.destroy === 'function') gfx.destroy();
        return getFallbackWhiteTexture();
    }

    function createSpritePool(container) {
        return { container, sprites: [], idx: 0 };
    }

    function beginSpritePool(pool) {
        if (pool) pool.idx = 0;
    }

    function acquirePooledSprite(pool, tex) {
        if (!pool || !pool.container || !tex || typeof PIXI === 'undefined' || !PIXI.Sprite) return null;
        let sp = pool.sprites[pool.idx];
        if (!sp) {
            sp = new PIXI.Sprite(tex);
            sp.anchor.set(0.5, 0.5);
            pool.sprites[pool.idx] = sp;
            pool.container.addChild(sp);
        } else if (sp.texture !== tex) {
            sp.texture = tex;
        }
        sp.visible = true;
        sp.tint = 0xffffff;
        sp.alpha = 1.0;
        sp.rotation = 0;
        if (sp.filters !== null && sp.filters !== undefined) {
            sp.filters = null;
            sp.filterArea = null;
        }
        if (sp.scale.x !== 1 || sp.scale.y !== 1) sp.scale.set(1, 1);
        if (sp.anchor.x !== 0.5 || sp.anchor.y !== 0.5) sp.anchor.set(0.5, 0.5);
        pool.idx++;
        return sp;
    }

    function endSpritePool(pool) {
        if (!pool) return;
        const arr = pool.sprites;
        for (let i = pool.idx; i < arr.length; i++) {
            const sp = arr[i];
            if (sp && sp.visible) sp.visible = false;
        }
    }

    function destroySpritePool(pool, destroyTextures = false) {
        if (!pool) return;
        const arr = pool.sprites;
        for (let i = 0; i < arr.length; i++) {
            const sp = arr[i];
            if (sp) {
                if (pool.container && typeof pool.container.removeChild === 'function') {
                    pool.container.removeChild(sp);
                }
                if (typeof sp.destroy === 'function') {
                    sp.destroy({ children: true, texture: Boolean(destroyTextures), baseTexture: Boolean(destroyTextures) });
                }
            }
        }
        arr.length = 0;
        pool.idx = 0;
        pool.container = null;
    }

    return {
        hexToNumber,
        hexToRgbNormalized,
        hexNumToRgbNormalizedInto,
        adjustHexColor,
        mixHexColor,
        normalizeAngle,
        catmullRom,
        setRenderer,
        getRenderer,
        getFallbackWhiteTexture,
        createSolidTexture,
        createRadialTexture,
        createSimplexNoiseTexture,
        bakeGraphicsTexture,
        createSpritePool,
        beginSpritePool,
        acquirePooledSprite,
        endSpritePool,
        destroySpritePool
    };
}));
