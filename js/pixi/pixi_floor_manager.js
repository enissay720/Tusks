/**
 * js/pixi/pixi_floor_manager.js
 * Pure WebGL arena floor & Dodgeball gymnasium court generator (zero Canvas 2D).
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./pixi_utils'], factory);
    } else if (typeof module === 'object' && module.exports) {
        let utils = null;
        try { utils = require('./pixi_utils'); } catch (e) {}
        module.exports = factory(utils);
    } else {
        root.PixiFloorManager = factory(root.PixiUtils);
    }
}(typeof self !== 'undefined' ? self : this, function (PixiUtils) {

    const hexToNumber = (PixiUtils && PixiUtils.hexToNumber) ? PixiUtils.hexToNumber : function (hexStr, def = 0xc4c4c4) {
        if (typeof hexStr === 'number') return hexStr;
        if (typeof hexStr === 'string' && hexStr.charCodeAt(0) === 35 && hexStr.length >= 7) {
            return parseInt(hexStr.slice(1, 7), 16) || def;
        }
        return def;
    };

    function _hexToRgbNorm(hexNum, out) {
        out[0] = ((hexNum >> 16) & 255) / 255;
        out[1] = ((hexNum >> 8) & 255) / 255;
        out[2] = (hexNum & 255) / 255;
    }

    const RADIAL_BG_VERT = `
        attribute vec2 aVertexPosition;
        uniform mat3 translationMatrix;
        uniform mat3 projectionMatrix;
        varying vec2 vWorldPos;
        void main() {
            vWorldPos = aVertexPosition;
            gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
        }
    `;

    const RADIAL_BG_FRAG = `
        precision mediump float;
        varying vec2 vWorldPos;
        uniform vec2 uCenter;
        uniform float uInnerR;
        uniform float uOuterR;
        uniform float uMidStop;
        uniform vec3 uColorCenter;
        uniform vec3 uColorMid;
        uniform vec3 uColorEdge;
        void main() {
            float d = length(vWorldPos - uCenter);
            float t = clamp((d - uInnerR) / max(1.0, uOuterR - uInnerR), 0.0, 1.0);
            vec3 col = (t < uMidStop)
                ? mix(uColorCenter, uColorMid, t / max(0.001, uMidStop))
                : mix(uColorMid, uColorEdge, (t - uMidStop) / max(0.001, 1.0 - uMidStop));
            gl_FragColor = vec4(col, 1.0);
        }
    `;

    const CHUNK_PAD = 8;

    const FLOOR_WATER_VERT = `
        attribute vec2 aVertexPosition;
        attribute vec2 aTextureCoord;
        uniform mat3 translationMatrix;
        uniform mat3 projectionMatrix;
        varying vec2 vUv;
        varying vec2 vScreenUv;
        void main() {
            vUv = aTextureCoord;
            vec2 clip = (projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy;
            vScreenUv = clip * 0.5 + 0.5;
            gl_Position = vec4(clip, 0.0, 1.0);
        }
    `;

    const FLOOR_WATER_FRAG = `
        precision mediump float;
        varying vec2 vUv;
        varying vec2 vScreenUv;
        uniform sampler2D uSampler;
        uniform vec2 uTexSize;
        uniform vec2 uResolution;
        uniform vec4 uUvClamp;
        uniform float uTimeScaled;
        uniform float uWarpFactor;
        uniform float uWarpFrequency;
        uniform float uFloorDepth;
        uniform float uGradeActive;
        uniform float uGammaInv;
        uniform float uContrast;
        uniform float uSaturation;
        uniform float uBrightness;
        uniform float uBlue;
        void main() {
            vec2 uv = vUv;
            float depthT = clamp(uFloorDepth, 0.0, 1.0);
            if (uWarpFactor > 0.00001) {
                vec2 coord = vScreenUv;
                float freq = uWarpFrequency;
                vec2 distortion;
                distortion.x = sin(coord.y * freq * 16.0 + uTimeScaled * 1.6) * cos(coord.x * freq * 10.0 + uTimeScaled * 0.9);
                distortion.y = cos(coord.x * freq * 16.0 + uTimeScaled * 1.4) * sin(coord.y * freq * 10.0 + uTimeScaled * 1.1);
                vec2 pxShift = distortion * (uWarpFactor * uResolution);
                uv = clamp(uv + pxShift / uTexSize, uUvClamp.xy, uUvClamp.zw);
            }
            vec4 tex;
            if (depthT > 0.001) {
                // Exact 9-tap 3x3 Gaussian equivalent using 4 hardware bilinear taps (zero extra FBO)
                vec2 halfStep = vec2(depthT * 0.825) / uTexSize;
                tex = (
                    texture2D(uSampler, clamp(uv + vec2(-halfStep.x, -halfStep.y), uUvClamp.xy, uUvClamp.zw)) +
                    texture2D(uSampler, clamp(uv + vec2( halfStep.x, -halfStep.y), uUvClamp.xy, uUvClamp.zw)) +
                    texture2D(uSampler, clamp(uv + vec2(-halfStep.x,  halfStep.y), uUvClamp.xy, uUvClamp.zw)) +
                    texture2D(uSampler, clamp(uv + vec2( halfStep.x,  halfStep.y), uUvClamp.xy, uUvClamp.zw))
                ) * 0.25;
            } else {
                tex = texture2D(uSampler, uv);
            }
            vec3 rgb = tex.rgb;
            if (uGradeActive > 0.5) {
                rgb = (rgb - 0.5) * uContrast + 0.5;
                rgb *= uBrightness;
                float gray = dot(rgb, vec3(0.299, 0.587, 0.114));
                rgb = mix(vec3(gray), rgb, uSaturation);
                rgb.b *= uBlue;
                if (abs(uGammaInv - 1.0) > 0.001) {
                    rgb = pow(max(rgb, vec3(0.0)), vec3(uGammaInv));
                }
                rgb = clamp(rgb, 0.0, 1.0);
            }
            if (depthT > 0.001) {
                rgb *= mix(vec3(1.0), vec3(0.79, 0.81, 0.84), depthT);
            }
            gl_FragColor = vec4(rgb, tex.a);
        }
    `;

    function _drawDashedArc(g, cx, cy, r, startA, endA, anticlockwise, dashLen, gapLen) {
        let span = anticlockwise ? (startA - endA) : (endA - startA);
        while (span <= 0) span += Math.PI * 2;
        while (span > Math.PI * 2 + 0.0001) span -= Math.PI * 2;
        const arcLen = span * r;
        const stepLen = Math.max(1, dashLen + gapLen);
        const dir = anticlockwise ? -1 : 1;
        for (let d = 0; d < arcLen; d += stepLen) {
            const a0 = startA + dir * (d / r);
            const a1 = startA + dir * (Math.min(arcLen, d + dashLen) / r);
            g.moveTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
            g.arc(cx, cy, r, a0, a1, anticlockwise);
        }
    }

    class PixiFloorManager {
        constructor(app, floorLayer, borderGraphics, dpr = 1) {
            this.app = app;
            this.floorLayer = floorLayer;
            this.borderGraphics = borderGraphics;
            this.dpr = dpr;

            this.currentFloorTheme = null;
            this.currentFloorArenaSize = 0;
            this.floorChunkSprites = [];
            this.floorShaders = [];
            this.floorTextures = [];
            this._chunkBounds = [];
            this._bgProgram = null;
            this._waterProgram = null;
            this._resVec = new Float32Array([1920, 1080]);
            this._shaderConfigKey = '';
            this._shaderConfigGen = 1;
        }

        hasWaterShader() {
            return Boolean(this._waterProgram && this.floorShaders && this.floorShaders.length > 0);
        }

        setDpr(dpr) {
            this.dpr = dpr;
        }

        _drawByzantineArenaFloor(g, arenaW, arenaH) {
            const cx = arenaW * 0.5;
            const cy = arenaH * 0.5;
            const outerR = Math.min(arenaW, arenaH) * 0.5;
            const TAU = Math.PI * 2;

            // Byzantine mosaic palette inspired by the Church of St. Stephen (Umm ar-Rasas)
            const C_OUTER_BG = 0x34291f;
            const C_STONE_A = 0x45372a;
            const C_STONE_B = 0x524233;
            const C_STONE_MORTAR = 0x241b14;
            const C_WALL_SHADOW = 0x544028;
            const C_WALL_MID = 0x8f7650;
            const C_WALL_LIGHT = 0xc6af85;
            const C_WALL_RIM = 0xe3d3b1;
            const C_INK = 0x2e2116;
            const C_IVORY = 0xe8dbc0;
            const C_CREAM = 0xdfd0ad;
            const C_SAND = 0xd3be93;
            const C_OCHRE = 0xc99941;
            const C_GOLD_HI = 0xdfba6c;
            const C_TERRA = 0x9e4b34;
            const C_TERRA_HI = 0xbb6242;
            const C_OLIVE = 0x677242;
            const C_OLIVE_DK = 0x48502d;
            const C_SLATE_TEAL = 0x657d76;

            // 1. Excavated limestone ashlar surround outside the circular arena
            g.beginFill(C_OUTER_BG, 1.0);
            g.drawRect(-32, -32, arenaW + 64, arenaH + 64);
            g.endFill();

            const blockH = 74;
            const blockW = 128;
            const outerRows = Math.ceil((arenaH + 64) / blockH);
            const outerCols = Math.ceil((arenaW + 64) / blockW);
            for (let row = 0; row < outerRows; row++) {
                const by = -32 + row * blockH;
                const stagger = (row & 1) ? blockW * 0.5 : 0;
                for (let col = -1; col <= outerCols; col++) {
                    const bx = -32 + col * blockW + stagger;
                    const midX = bx + blockW * 0.5;
                    const midY = by + blockH * 0.5;
                    const d = Math.hypot(midX - cx, midY - cy);
                    if (d < outerR - 40) continue; // hidden inside arena
                    const hash = Math.abs(Math.sin((row * 12.9898 + col * 78.233)) * 43758.5453) % 1;
                    g.lineStyle(2, C_STONE_MORTAR, 0.85);
                    g.beginFill(hash > 0.55 ? C_STONE_B : (hash > 0.22 ? C_STONE_A : C_OUTER_BG), 0.92);
                    g.drawRect(bx + 1, by + 1, blockW - 2, blockH - 2);
                    g.endFill();
                }
            }

            // 2. Soft drop shadow & outer carved stone parapet ring
            g.lineStyle(0);
            g.beginFill(0x1a120c, 0.55);
            g.drawCircle(cx, cy, outerR + 30);
            g.endFill();

            g.beginFill(C_WALL_SHADOW, 1.0);
            g.drawCircle(cx, cy, outerR + 18);
            g.endFill();

            g.beginFill(C_WALL_MID, 1.0);
            g.drawCircle(cx, cy, outerR + 10);
            g.endFill();

            g.beginFill(C_WALL_LIGHT, 1.0);
            g.drawCircle(cx, cy, outerR + 2);
            g.endFill();

            // Parapet masonry radial joints (48 dressed sandstone voussoirs)
            const parapetBlocks = 48;
            for (let i = 0; i < parapetBlocks; i++) {
                const a0 = (i / parapetBlocks) * TAU;
                const a1 = ((i + 1) / parapetBlocks) * TAU;
                const tone = (i % 3 === 0) ? C_WALL_RIM : ((i % 2 === 0) ? C_WALL_LIGHT : 0xb3996e);
                g.lineStyle(2, C_WALL_SHADOW, 0.72);
                g.beginFill(tone, 0.65);
                g.moveTo(cx + Math.cos(a0) * (outerR - 30), cy + Math.sin(a0) * (outerR - 30));
                g.arc(cx, cy, outerR - 30, a0, a1, false);
                g.lineTo(cx + Math.cos(a1) * (outerR + 8), cy + Math.sin(a1) * (outerR + 8));
                g.arc(cx, cy, outerR + 8, a1, a0, true);
                g.closePath();
                g.endFill();
            }

            // Sunlit base floor disc inside the circular wall
            g.lineStyle(0);
            g.beginFill(C_SAND, 1.0);
            g.drawCircle(cx, cy, outerR - 28);
            g.endFill();
            g.beginFill(C_CREAM, 1.0);
            g.drawCircle(cx, cy, outerR - 42);
            g.endFill();

            // 3. Outer Espresso Frame & Sawtooth Triangle Band
            const sawOuterR = outerR - 42;
            const sawInnerR = outerR - 64;
            g.lineStyle(4, C_INK, 0.92);
            g.drawCircle(cx, cy, sawOuterR);
            g.drawCircle(cx, cy, sawInnerR);

            const sawCount = 96;
            g.lineStyle(0);
            for (let i = 0; i < sawCount; i++) {
                const a0 = (i / sawCount) * TAU;
                const aMid = ((i + 0.5) / sawCount) * TAU;
                const a1 = ((i + 1) / sawCount) * TAU;
                g.beginFill((i & 1) ? C_TERRA : C_INK, 0.90);
                g.moveTo(cx + Math.cos(a0) * sawInnerR, cy + Math.sin(a0) * sawInnerR);
                g.lineTo(cx + Math.cos(aMid) * sawOuterR, cy + Math.sin(aMid) * sawOuterR);
                g.lineTo(cx + Math.cos(a1) * sawInnerR, cy + Math.sin(a1) * sawInnerR);
                g.closePath();
                g.endFill();
            }

            // 4. Byzantine Guilloche (Braided Double-Strand Mosaic Ring)
            const guiOuterR = outerR - 68;
            const guiInnerR = outerR - 134;
            const guiMidR = (guiOuterR + guiInnerR) * 0.5;
            const guiHalfW = (guiOuterR - guiInnerR) * 0.5;
            g.beginFill(C_INK, 0.94);
            g.drawCircle(cx, cy, guiOuterR);
            g.endFill();
            g.beginFill(C_IVORY, 0.12);
            g.drawCircle(cx, cy, guiOuterR - 3);
            g.endFill();
            g.beginFill(C_CREAM, 1.0);
            g.drawCircle(cx, cy, guiInnerR);
            g.endFill();

            const braidLoops = 56;
            for (let i = 0; i < braidLoops; i++) {
                const ang = (i / braidLoops) * TAU;
                const nextAng = ((i + 1) / braidLoops) * TAU;
                const midAng = (ang + nextAng) * 0.5;
                const ribbonCol = (i % 2 === 0) ? C_TERRA_HI : C_OCHRE;
                const ribbonHi = (i % 2 === 0) ? C_GOLD_HI : C_IVORY;
                const rLoop = guiHalfW * 0.72;

                // Back strap sweeping outward-to-inward
                const p0x = cx + Math.cos(ang) * (guiMidR + guiHalfW * 0.56);
                const p0y = cy + Math.sin(ang) * (guiMidR + guiHalfW * 0.56);
                const p1x = cx + Math.cos(nextAng) * (guiMidR - guiHalfW * 0.56);
                const p1y = cy + Math.sin(nextAng) * (guiMidR - guiHalfW * 0.56);

                g.lineStyle(18, C_INK, 0.95);
                g.moveTo(p0x, p0y); g.lineTo(p1x, p1y);
                g.lineStyle(12, (i % 2 === 0) ? C_OLIVE : C_TERRA, 1.0);
                g.moveTo(p0x, p0y); g.lineTo(p1x, p1y);
                g.lineStyle(4, C_IVORY, 0.75);
                g.moveTo(p0x, p0y); g.lineTo(p1x, p1y);

                // Front strap sweeping inward-to-outward
                const q0x = cx + Math.cos(ang) * (guiMidR - guiHalfW * 0.56);
                const q0y = cy + Math.sin(ang) * (guiMidR - guiHalfW * 0.56);
                const q1x = cx + Math.cos(nextAng) * (guiMidR + guiHalfW * 0.56);
                const q1y = cy + Math.sin(nextAng) * (guiMidR + guiHalfW * 0.56);

                g.lineStyle(18, C_INK, 0.95);
                g.moveTo(q0x, q0y); g.lineTo(q1x, q1y);
                g.lineStyle(12, ribbonCol, 1.0);
                g.moveTo(q0x, q0y); g.lineTo(q1x, q1y);
                g.lineStyle(4, ribbonHi, 0.85);
                g.moveTo(q0x, q0y); g.lineTo(q1x, q1y);

                // Center braid eyelet boss
                const ex = cx + Math.cos(midAng) * guiMidR;
                const ey = cy + Math.sin(midAng) * guiMidR;
                g.lineStyle(2.5, C_INK, 0.92);
                g.beginFill(C_IVORY, 1.0);
                g.drawCircle(ex, ey, Math.max(4.5, rLoop * 0.34));
                g.endFill();
                g.lineStyle(0);
                g.beginFill((i % 2 === 0) ? C_TERRA : C_OLIVE_DK, 0.95);
                g.drawCircle(ex, ey, Math.max(2.0, rLoop * 0.14));
                g.endFill();
            }

            // 5. Colonnaded City Vignette Band (styled after the walled cities & crescents in the photo)
            const cityOuterR = outerR - 140;
            const cityInnerR = outerR - 306;
            const cityMidR = (cityOuterR + cityInnerR) * 0.5;

            g.lineStyle(0);
            g.beginFill(C_SAND, 1.0);
            g.drawCircle(cx, cy, cityOuterR);
            g.endFill();
            g.beginFill(C_CREAM, 1.0);
            g.drawCircle(cx, cy, cityOuterR - 10);
            g.endFill();

            const bays = 20;
            const bayStep = TAU / bays;
            for (let b = 0; b < bays; b++) {
                const aCenter = b * bayStep + bayStep * 0.5;
                const aStart = b * bayStep;
                const ux = Math.cos(aCenter);
                const uy = Math.sin(aCenter);
                const tx = -uy;
                const ty = ux;

                // Subtle alternating warm panel tint
                g.lineStyle(0);
                g.beginFill((b % 2 === 0) ? 0xefe3c7 : 0xe3d1a9, 0.72);
                g.moveTo(cx + Math.cos(aStart) * cityInnerR, cy + Math.sin(aStart) * cityInnerR);
                g.arc(cx, cy, cityInnerR, aStart, aStart + bayStep, false);
                g.lineTo(cx + Math.cos(aStart + bayStep) * cityOuterR, cy + Math.sin(aStart + bayStep) * cityOuterR);
                g.arc(cx, cy, cityOuterR, aStart + bayStep, aStart, true);
                g.closePath();
                g.endFill();

                // Dividing radial pilaster border (espresso + terracotta double rule)
                const dx0 = cx + Math.cos(aStart) * cityInnerR;
                const dy0 = cy + Math.sin(aStart) * cityInnerR;
                const dx1 = cx + Math.cos(aStart) * cityOuterR;
                const dy1 = cy + Math.sin(aStart) * cityOuterR;
                g.lineStyle(8, C_INK, 0.85);
                g.moveTo(dx0, dy0); g.lineTo(dx1, dy1);
                g.lineStyle(4, C_TERRA, 0.92);
                g.moveTo(dx0, dy0); g.lineTo(dx1, dy1);

                const px = (rOff, tOff) => cx + ux * (cityMidR + rOff) + tx * tOff;
                const py = (rOff, tOff) => cy + uy * (cityMidR + rOff) + ty * tOff;

                const motif = b % 3;
                if (motif === 0) {
                    // Byzantine Basilica / Colonnaded Facade with pitched terracotta roof
                    const hw = 56;
                    const wallBot = -48;
                    const wallTop = 20;
                    const ridge = 56;

                    g.lineStyle(2.8, C_INK, 0.90);
                    g.beginFill(C_IVORY, 0.98);
                    g.moveTo(px(wallBot, -hw), py(wallBot, -hw));
                    g.lineTo(px(wallTop, -hw), py(wallTop, -hw));
                    g.lineTo(px(wallTop, hw), py(wallTop, hw));
                    g.lineTo(px(wallBot, hw), py(wallBot, hw));
                    g.closePath();
                    g.endFill();

                    g.beginFill(C_TERRA, 0.96);
                    g.moveTo(px(wallTop - 2, -hw - 8), py(wallTop - 2, -hw - 8));
                    g.lineTo(px(ridge, 0), py(ridge, 0));
                    g.lineTo(px(wallTop - 2, hw + 8), py(wallTop - 2, hw + 8));
                    g.closePath();
                    g.endFill();

                    g.lineStyle(2, C_INK, 0.9);
                    g.beginFill(C_GOLD_HI, 1.0);
                    g.drawCircle(px(ridge + 9, 0), py(ridge + 9, 0), 5.5);
                    g.endFill();

                    for (let aIdx = -1; aIdx <= 1; aIdx++) {
                        const off = aIdx * 30;
                        const aw = aIdx === 0 ? 11 : 8;
                        const ah = aIdx === 0 ? 34 : 26;
                        g.lineStyle(2, C_INK, 0.88);
                        g.beginFill(aIdx === 0 ? 0x3b2a1d : C_SLATE_TEAL, 0.92);
                        g.moveTo(px(wallBot, off - aw), py(wallBot, off - aw));
                        g.lineTo(px(wallBot + ah, off - aw), py(wallBot + ah, off - aw));
                        g.lineTo(px(wallBot + ah + 7, off), py(wallBot + ah + 7, off));
                        g.lineTo(px(wallBot + ah, off + aw), py(wallBot + ah, off + aw));
                        g.lineTo(px(wallBot, off + aw), py(wallBot, off + aw));
                        g.closePath();
                        g.endFill();
                    }

                    g.lineStyle(4, C_OCHRE, 0.95);
                    g.moveTo(px(wallTop - 2, -hw), py(wallTop - 2, -hw));
                    g.lineTo(px(wallTop - 2, hw), py(wallTop - 2, hw));
                } else if (motif === 1) {
                    // Golden Crescent & Olive Vine Medallion (signature motif from the photo)
                    const ccx = px(-4, 0);
                    const ccy = py(-4, 0);

                    g.lineStyle(3, C_INK, 0.88);
                    g.beginFill(C_OCHRE, 0.98);
                    const cR = 46;
                    const cStart = aCenter - 1.25;
                    const cEnd = aCenter + 1.25;
                    g.moveTo(ccx + Math.cos(cStart) * cR, ccy + Math.sin(cStart) * cR);
                    g.arc(ccx, ccy, cR, cStart, cEnd, false);
                    const icx = ccx - ux * 16;
                    const icy = ccy - uy * 16;
                    g.lineTo(icx + Math.cos(cEnd) * (cR - 14), icy + Math.sin(cEnd) * (cR - 14));
                    g.arc(icx, icy, cR - 14, cEnd, cStart, true);
                    g.closePath();
                    g.endFill();

                    g.lineStyle(3.5, C_OLIVE_DK, 0.95);
                    g.moveTo(px(-32, 0), py(-32, 0));
                    g.lineTo(px(26, 0), py(26, 0));
                    g.lineStyle(1.8, C_INK, 0.8);
                    for (let l = -1; l <= 1; l++) {
                        const rL = -10 + l * 15;
                        g.beginFill(C_OLIVE, 0.96);
                        g.drawCircle(px(rL, -13), py(rL, -13), 8.5);
                        g.drawCircle(px(rL, 13), py(rL, 13), 8.5);
                        g.endFill();
                    }
                    g.beginFill(C_TERRA_HI, 0.95);
                    g.drawCircle(px(30, 0), py(30, 0), 7.5);
                    g.endFill();
                } else {
                    // Battlemented Twin Towers & Arch Gate
                    for (let side = -1; side <= 1; side += 2) {
                        const tCenter = side * 34;
                        g.lineStyle(2.5, C_INK, 0.90);
                        g.beginFill(C_SAND, 0.96);
                        g.moveTo(px(-48, tCenter - 18), py(-48, tCenter - 18));
                        g.lineTo(px(34, tCenter - 18), py(34, tCenter - 18));
                        g.lineTo(px(34, tCenter + 18), py(34, tCenter + 18));
                        g.lineTo(px(-48, tCenter + 18), py(-48, tCenter + 18));
                        g.closePath();
                        g.endFill();

                        g.beginFill(C_WALL_LIGHT, 0.98);
                        for (let m = -1; m <= 1; m++) {
                            const mo = m * 12;
                            g.moveTo(px(34, tCenter + mo - 4), py(34, tCenter + mo - 4));
                            g.lineTo(px(46, tCenter + mo - 4), py(46, tCenter + mo - 4));
                            g.lineTo(px(46, tCenter + mo + 4), py(46, tCenter + mo + 4));
                            g.lineTo(px(34, tCenter + mo + 4), py(34, tCenter + mo + 4));
                            g.closePath();
                        }
                        g.endFill();

                        g.lineStyle(0);
                        g.beginFill(C_TERRA, 0.90);
                        g.moveTo(px(8, tCenter - 17), py(8, tCenter - 17));
                        g.lineTo(px(16, tCenter - 17), py(16, tCenter - 17));
                        g.lineTo(px(16, tCenter + 17), py(16, tCenter + 17));
                        g.lineTo(px(8, tCenter + 17), py(8, tCenter + 17));
                        g.closePath();
                        g.endFill();
                        g.beginFill(C_INK, 0.85);
                        g.drawCircle(px(-14, tCenter), py(-14, tCenter), 6);
                        g.endFill();
                    }
                    g.lineStyle(2.5, C_INK, 0.90);
                    g.beginFill(C_OCHRE, 0.90);
                    g.moveTo(px(-48, -16), py(-48, -16));
                    g.lineTo(px(10, -16), py(10, -16));
                    g.lineTo(px(10, 16), py(10, 16));
                    g.lineTo(px(-48, 16), py(-48, 16));
                    g.closePath();
                    g.endFill();
                    g.beginFill(C_INK, 0.90);
                    g.drawCircle(px(-22, 0), py(-22, 0), 11);
                    g.endFill();
                }
            }

            // 6. Inner Espresso/Gold Frame & Diamond Bead Band
            const beadOuterR = cityInnerR;
            const beadInnerR = cityInnerR - 46;
            g.lineStyle(4, C_INK, 0.92);
            g.drawCircle(cx, cy, beadOuterR);
            g.drawCircle(cx, cy, beadInnerR);

            g.lineStyle(0);
            g.beginFill(C_TERRA, 0.88);
            g.drawCircle(cx, cy, beadOuterR - 2);
            g.endFill();
            g.beginFill(C_CREAM, 1.0);
            g.drawCircle(cx, cy, beadInnerR + 2);
            g.endFill();

            const beadCount = 64;
            const beadMidR = (beadOuterR + beadInnerR) * 0.5;
            for (let i = 0; i < beadCount; i++) {
                const ang = (i / beadCount) * TAU;
                const bx = cx + Math.cos(ang) * beadMidR;
                const by = cy + Math.sin(ang) * beadMidR;
                const ux = Math.cos(ang), uy = Math.sin(ang);
                const tx = -uy, ty = ux;
                g.lineStyle(1.8, C_INK, 0.88);
                g.beginFill((i & 1) ? C_IVORY : C_GOLD_HI, 1.0);
                g.moveTo(bx + ux * 13, by + uy * 13);
                g.lineTo(bx + tx * 11, by + ty * 11);
                g.lineTo(bx - ux * 13, by - uy * 13);
                g.lineTo(bx - tx * 11, by - ty * 11);
                g.closePath();
                g.endFill();
            }

            // 7. Central Sunlit Ivory Mosaic Carpet (Inhabited Vine-Scroll Roundels)
            const fieldR = beadInnerR - 6;
            g.lineStyle(0);
            g.beginFill(C_CREAM, 1.0);
            g.drawCircle(cx, cy, fieldR);
            g.endFill();
            g.beginFill(C_IVORY, 0.92);
            g.drawCircle(cx, cy, fieldR * 0.86);
            g.endFill();
            g.beginFill(0xede1c5, 0.88);
            g.drawCircle(cx, cy, fieldR * 0.56);
            g.endFill();

            // Subtle tesserae concentric & radial limestone grid lines
            const tessStep = 46;
            g.lineStyle(1, 0xbba47a, 0.24);
            for (let rr = tessStep; rr < fieldR - 4; rr += tessStep) {
                g.drawCircle(cx, cy, rr);
            }
            const tessRays = 36;
            for (let i = 0; i < tessRays; i++) {
                const a = (i / tessRays) * TAU;
                g.moveTo(cx + Math.cos(a) * 120, cy + Math.sin(a) * 120);
                g.lineTo(cx + Math.cos(a) * fieldR, cy + Math.sin(a) * fieldR);
            }

            const drawRoundel = (rx, ry, rRad, variant) => {
                g.lineStyle(6.5, C_INK, 0.72);
                g.drawCircle(rx, ry, rRad);
                g.lineStyle(4, C_OLIVE, 0.92);
                g.drawCircle(rx, ry, rRad);
                g.lineStyle(2, C_GOLD_HI, 0.75);
                g.drawCircle(rx, ry, rRad - 6);

                g.lineStyle(0);
                g.beginFill(variant === 0 ? 0xf1e7ce : (variant === 1 ? 0xe7d6b0 : 0xecdfb9), 0.96);
                g.drawCircle(rx, ry, rRad - 8);
                g.endFill();

                if (variant === 0) {
                    for (let p = 0; p < 8; p++) {
                        const pa = (p / 8) * TAU;
                        const pxp = rx + Math.cos(pa) * (rRad * 0.44);
                        const pyp = ry + Math.sin(pa) * (rRad * 0.44);
                        g.lineStyle(1.8, C_INK, 0.78);
                        g.beginFill((p & 1) ? C_OCHRE : C_TERRA_HI, 0.95);
                        g.drawCircle(pxp, pyp, rRad * 0.22);
                        g.endFill();
                    }
                    g.lineStyle(2, C_INK, 0.85);
                    g.beginFill(C_IVORY, 1.0);
                    g.drawCircle(rx, ry, rRad * 0.22);
                    g.endFill();
                    g.lineStyle(0);
                    g.beginFill(C_OLIVE_DK, 0.95);
                    g.drawCircle(rx, ry, rRad * 0.10);
                    g.endFill();
                } else if (variant === 1) {
                    const dR = rRad * 0.62;
                    g.lineStyle(2.2, C_INK, 0.82);
                    g.beginFill(C_TERRA, 0.92);
                    g.moveTo(rx, ry - dR); g.lineTo(rx + dR, ry); g.lineTo(rx, ry + dR); g.lineTo(rx - dR, ry); g.closePath();
                    g.endFill();
                    const sR = rRad * 0.44;
                    g.beginFill(C_GOLD_HI, 0.96);
                    g.moveTo(rx - sR, ry - sR); g.lineTo(rx + sR, ry - sR); g.lineTo(rx + sR, ry + sR); g.lineTo(rx - sR, ry + sR); g.closePath();
                    g.endFill();
                    g.lineStyle(0);
                    g.beginFill(C_OLIVE, 0.95);
                    g.drawCircle(rx, ry, rRad * 0.21);
                    g.endFill();
                    g.beginFill(C_IVORY, 1.0);
                    g.drawCircle(rx, ry, rRad * 0.09);
                    g.endFill();
                } else {
                    g.lineStyle(2.5, C_OLIVE_DK, 0.90);
                    g.beginFill(C_OLIVE, 0.85);
                    g.drawCircle(rx, ry, rRad * 0.56);
                    g.endFill();
                    g.lineStyle(2.2, C_INK, 0.82);
                    g.beginFill(C_OCHRE, 0.96);
                    g.drawCircle(rx, ry + rRad * 0.08, rRad * 0.29);
                    g.endFill();
                    g.beginFill(C_TERRA_HI, 0.95);
                    g.drawRect(rx - rRad * 0.14, ry - rRad * 0.36, rRad * 0.28, rRad * 0.26);
                    g.endFill();
                    g.beginFill(C_IVORY, 0.98);
                    g.drawCircle(rx, ry + rRad * 0.08, rRad * 0.11);
                    g.endFill();
                }
            };

            const outerRingR = fieldR * 0.72;
            const outerCount = 16;
            const outerRoundelR = Math.min(82, fieldR * 0.112);
            g.lineStyle(6, C_OLIVE_DK, 0.58);
            g.drawCircle(cx, cy, outerRingR);
            g.lineStyle(3, C_GOLD_HI, 0.75);
            g.drawCircle(cx, cy, outerRingR);
            for (let i = 0; i < outerCount; i++) {
                const a = (i / outerCount) * TAU;
                drawRoundel(cx + Math.cos(a) * outerRingR, cy + Math.sin(a) * outerRingR, outerRoundelR, i % 3);

                const aMid = ((i + 0.5) / outerCount) * TAU;
                g.lineStyle(1.8, C_INK, 0.70);
                g.beginFill((i & 1) ? C_OLIVE : C_OCHRE, 0.90);
                g.drawCircle(cx + Math.cos(aMid) * (outerRingR + outerRoundelR * 0.62), cy + Math.sin(aMid) * (outerRingR + outerRoundelR * 0.62), 9);
                g.drawCircle(cx + Math.cos(aMid) * (outerRingR - outerRoundelR * 0.62), cy + Math.sin(aMid) * (outerRingR - outerRoundelR * 0.62), 9);
                g.endFill();
            }

            const innerRingR = fieldR * 0.42;
            const innerCount = 8;
            const innerRoundelR = Math.min(72, fieldR * 0.102);
            g.lineStyle(5, C_OLIVE_DK, 0.58);
            g.drawCircle(cx, cy, innerRingR);
            for (let i = 0; i < innerCount; i++) {
                const a = (i / innerCount) * TAU + (TAU / 16);
                drawRoundel(cx + Math.cos(a) * innerRingR, cy + Math.sin(a) * innerRingR, innerRoundelR, (i + 1) % 3);
            }

            // 8. Grand Central Compass Rosette Medallion
            const centerR = Math.min(168, fieldR * 0.23);
            g.lineStyle(5, C_INK, 0.88);
            g.beginFill(C_TERRA, 0.92);
            g.drawCircle(cx, cy, centerR);
            g.endFill();
            g.lineStyle(3, C_GOLD_HI, 0.92);
            g.beginFill(C_IVORY, 0.98);
            g.drawCircle(cx, cy, centerR - 14);
            g.endFill();
            g.lineStyle(3.5, C_OLIVE_DK, 0.85);
            g.drawCircle(cx, cy, centerR - 26);

            const starR = centerR - 30;
            for (let sq = 0; sq < 2; sq++) {
                const rot = sq * (Math.PI * 0.25);
                g.lineStyle(3.5, C_INK, 0.88);
                g.beginFill(sq === 0 ? C_OCHRE : C_TERRA_HI, 0.94);
                for (let v = 0; v < 4; v++) {
                    const va = rot + v * (Math.PI * 0.5);
                    const vx = cx + Math.cos(va) * starR;
                    const vy = cy + Math.sin(va) * starR;
                    if (v === 0) g.moveTo(vx, vy);
                    else g.lineTo(vx, vy);
                }
                g.closePath();
                g.endFill();
            }

            g.lineStyle(3, C_INK, 0.90);
            g.beginFill(C_IVORY, 1.0);
            g.drawCircle(cx, cy, centerR * 0.34);
            g.endFill();
            g.lineStyle(2.5, C_OLIVE_DK, 0.92);
            g.beginFill(C_GOLD_HI, 1.0);
            g.drawCircle(cx, cy, centerR * 0.21);
            g.endFill();
            g.lineStyle(0);
            g.beginFill(C_TERRA, 0.95);
            g.drawCircle(cx, cy, centerR * 0.09);
            g.endFill();
        }

        _buildFloorVectorWorld(g, arenaW, arenaH, theme, mode, leftTeam, rightTeam) {
            const cell = (typeof GRID_CELL !== 'undefined' && GRID_CELL > 0) ? GRID_CELL : 100;

            if (mode === 'ARENA') {
                this._drawByzantineArenaFloor(g, arenaW, arenaH);
                return;
            }

            if (mode === 'DODGEBALL') {
                let slatSeamCol = 0xa47634, slatSeamAlpha = 0.22;
                let slatJointCol = 0xa47634, slatJointAlpha = 0.30;
                let slatAltLightCol = 0xffffff, slatAltLightAlpha = 0.05;
                let slatAltDarkCol = 0x785019, slatAltDarkAlpha = 0.04;

                if (theme === 'sand_dark') {
                    slatSeamCol = 0x5a320f; slatSeamAlpha = 0.25;
                    slatJointCol = 0x5a320f; slatJointAlpha = 0.35;
                    slatAltLightCol = 0xffffff; slatAltLightAlpha = 0.04;
                    slatAltDarkCol = 0x3c1e05; slatAltDarkAlpha = 0.05;
                } else if (theme === 'dark_sea_floor' || theme === 'deep_sea') {
                    slatSeamCol = 0x38bdf8; slatSeamAlpha = 0.12;
                    slatJointCol = 0x38bdf8; slatJointAlpha = 0.18;
                    slatAltLightCol = 0x38bdf8; slatAltLightAlpha = 0.03;
                    slatAltDarkCol = 0x000000; slatAltDarkAlpha = 0.15;
                } else if (theme === 'default' || theme === 'grid_debug') {
                    slatSeamCol = 0x000000; slatSeamAlpha = 0.10;
                    slatJointCol = 0x000000; slatJointAlpha = 0.15;
                    slatAltLightCol = 0xffffff; slatAltLightAlpha = 0.05;
                    slatAltDarkCol = 0x000000; slatAltDarkAlpha = 0.04;
                }

                // Hardwood Plank Slats
                const slatH = 26;
                const numSlats = Math.ceil(arenaH / slatH);
                const jointSpacing = 360;
                for (let s = 0; s < numSlats; s++) {
                    const sy = s * slatH;
                    if (s % 2 === 0) {
                        g.lineStyle(0);
                        g.beginFill(slatAltLightCol, slatAltLightAlpha);
                        g.drawRect(0, sy, arenaW, slatH);
                        g.endFill();
                    } else if (s % 3 === 0) {
                        g.lineStyle(0);
                        g.beginFill(slatAltDarkCol, slatAltDarkAlpha);
                        g.drawRect(0, sy, arenaW, slatH);
                        g.endFill();
                    }
                    g.lineStyle(1.2, slatSeamCol, slatSeamAlpha);
                    g.moveTo(0, sy);
                    g.lineTo(arenaW, sy);

                    const staggerOffset = (s * 137) % jointSpacing;
                    g.lineStyle(1.0, slatJointCol, slatJointAlpha);
                    for (let jx = staggerOffset; jx <= arenaW; jx += jointSpacing) {
                        g.moveTo(jx, sy);
                        g.lineTo(jx, sy + slatH);
                    }
                }

                const courtPad = 70;
                const courtL = courtPad;
                const courtR = arenaW - courtPad;
                const courtT = courtPad;
                const courtB = arenaH - courtPad;
                const cx = arenaW * 0.5;
                const cy = arenaH * 0.5;

                const blueCol = 0x2563eb, redCol = 0xdc2626;
                const leftCol = (leftTeam === 1) ? blueCol : redCol;
                const rightCol = (rightTeam === 1) ? blueCol : redCol;

                const keyWidth = 440, keyHeight = 380, keyHalfH = keyHeight * 0.5;

                // Left & Right Keys
                g.lineStyle(4, leftCol, 1.0);
                g.beginFill(leftCol, 0.40);
                g.drawRect(courtL, cy - keyHalfH, keyWidth, keyHeight);
                g.endFill();

                g.lineStyle(4, rightCol, 1.0);
                g.beginFill(rightCol, 0.40);
                g.drawRect(courtR - keyWidth, cy - keyHalfH, keyWidth, keyHeight);
                g.endFill();

                // Split Center Circle
                const centerRadius = 180, innerRadius = 65;
                g.lineStyle(4, leftCol, 1.0);
                g.beginFill(leftCol, 0.55);
                g.moveTo(cx, cy - centerRadius);
                g.arc(cx, cy, centerRadius, -Math.PI * 0.5, Math.PI * 0.5, true);
                g.closePath();
                g.endFill();

                g.lineStyle(4, rightCol, 1.0);
                g.beginFill(rightCol, 0.55);
                g.moveTo(cx, cy - centerRadius);
                g.arc(cx, cy, centerRadius, -Math.PI * 0.5, Math.PI * 0.5, false);
                g.closePath();
                g.endFill();

                // White inner center circle & half-court dividing line
                g.lineStyle(3.5, 0xffffff, 1.0);
                g.moveTo(cx, cy - innerRadius);
                g.arc(cx, cy, innerRadius, -Math.PI * 0.5, Math.PI * 0.5, true);
                g.moveTo(cx, cy - innerRadius);
                g.arc(cx, cy, innerRadius, -Math.PI * 0.5, Math.PI * 0.5, false);

                g.lineStyle(4, 0xffffff, 1.0);
                g.moveTo(cx, courtT - 25);
                g.lineTo(cx, courtB + 25);

                // Free Throw Lines & Semicircles
                const ftRadius = 140;
                g.lineStyle(4, leftCol, 1.0);
                g.moveTo(courtL + keyWidth, cy - keyHalfH);
                g.lineTo(courtL + keyWidth, cy + keyHalfH);
                g.lineStyle(3.5, leftCol, 1.0);
                g.moveTo(courtL + keyWidth, cy - ftRadius);
                g.arc(courtL + keyWidth, cy, ftRadius, -Math.PI * 0.5, Math.PI * 0.5, false);
                g.lineStyle(3.0, 0xffffff, 1.0);
                _drawDashedArc(g, courtL + keyWidth, cy, ftRadius, Math.PI * 0.5, -Math.PI * 0.5, false, 12, 10);

                g.lineStyle(4, rightCol, 1.0);
                g.moveTo(courtR - keyWidth, cy - keyHalfH);
                g.lineTo(courtR - keyWidth, cy + keyHalfH);
                g.lineStyle(3.5, rightCol, 1.0);
                g.moveTo(courtR - keyWidth, cy - ftRadius);
                g.arc(courtR - keyWidth, cy, ftRadius, -Math.PI * 0.5, Math.PI * 0.5, true);
                g.lineStyle(3.0, 0xffffff, 1.0);
                _drawDashedArc(g, courtR - keyWidth, cy, ftRadius, -Math.PI * 0.5, Math.PI * 0.5, false, 12, 10);

                // Hoops, Backboards & Restricted Arcs
                const hoopOffset = 100, hoopR = 18, restrictedR = 75;
                g.lineStyle(5, 0xffffff, 1.0);
                g.moveTo(courtL + 75, cy - 50); g.lineTo(courtL + 75, cy + 50);
                g.moveTo(courtR - 75, cy - 50); g.lineTo(courtR - 75, cy + 50);

                g.lineStyle(3.5, 0xf59e0b, 1.0);
                g.drawCircle(courtL + hoopOffset, cy, hoopR);
                g.drawCircle(courtR - hoopOffset, cy, hoopR);

                g.lineStyle(3.0, leftCol, 1.0);
                g.moveTo(courtL + hoopOffset, cy - restrictedR);
                g.arc(courtL + hoopOffset, cy, restrictedR, -Math.PI * 0.5, Math.PI * 0.5, false);

                g.lineStyle(3.0, rightCol, 1.0);
                g.moveTo(courtR - hoopOffset, cy - restrictedR);
                g.arc(courtR - hoopOffset, cy, restrictedR, -Math.PI * 0.5, Math.PI * 0.5, true);

                // Rebound Lane Hash Marks
                const hashOffsets = [110, 190, 270, 350];
                for (let hi = 0; hi < hashOffsets.length; hi++) {
                    const off = hashOffsets[hi];
                    g.lineStyle(3, leftCol, 1.0);
                    g.moveTo(courtL + off, cy - keyHalfH); g.lineTo(courtL + off, cy - keyHalfH - 16);
                    g.moveTo(courtL + off, cy + keyHalfH); g.lineTo(courtL + off, cy + keyHalfH + 16);

                    g.lineStyle(3, rightCol, 1.0);
                    g.moveTo(courtR - off, cy - keyHalfH); g.lineTo(courtR - off, cy - keyHalfH - 16);
                    g.moveTo(courtR - off, cy + keyHalfH); g.lineTo(courtR - off, cy + keyHalfH + 16);
                }

                // Three-Point Lines
                const threePtRadius = 580;
                const cornerLineYDist = (courtB - 75) - cy;
                const threePtAngle = Math.asin(Math.min(0.999, cornerLineYDist / threePtRadius));
                const cornerCutX = Math.cos(threePtAngle) * threePtRadius;

                g.lineStyle(4, leftCol, 1.0);
                g.moveTo(courtL, cy - cornerLineYDist);
                g.lineTo(courtL + hoopOffset + cornerCutX, cy - cornerLineYDist);
                g.arc(courtL + hoopOffset, cy, threePtRadius, -threePtAngle, threePtAngle, false);
                g.lineTo(courtL, cy + cornerLineYDist);

                g.lineStyle(4, rightCol, 1.0);
                g.moveTo(courtR, cy - cornerLineYDist);
                g.lineTo(courtR - hoopOffset - cornerCutX, cy - cornerLineYDist);
                g.arc(courtR - hoopOffset, cy, threePtRadius, Math.PI + threePtAngle, Math.PI - threePtAngle, true);
                g.lineTo(courtR, cy + cornerLineYDist);

                // Outer Court Boundary Sidelines & Baselines
                g.lineStyle(4, leftCol, 1.0);
                g.moveTo(cx, courtT); g.lineTo(courtL, courtT); g.lineTo(courtL, courtB); g.lineTo(cx, courtB);

                g.lineStyle(4, rightCol, 1.0);
                g.moveTo(cx, courtT); g.lineTo(courtR, courtT); g.lineTo(courtR, courtB); g.lineTo(cx, courtB);
                return;
            }

            // Standard Arena Themes
            if (theme === 'sand_light' || theme === 'sand_dark') {
                const duneCol = (theme === 'sand_dark') ? 0x7b5420 : 0xc49e58;
                const markCol = (theme === 'sand_dark') ? 0x694517 : 0xbaa16c;
                const duneCell = 340, step = 80;
                const hasSimplex = (typeof simplexNoise2D === 'function');

                g.lineStyle(2.4, duneCol, 1.0);
                for (let x = 0; x <= arenaW; x += duneCell) {
                    for (let y = 0; y <= arenaH; y += step) {
                        const nShift = hasSimplex ? simplexNoise2D(x * 0.0014, y * 0.0014) * 24 : 0;
                        const waveX = Math.sin(y * 0.012 + x * 0.005) * 24 + Math.cos(y * 0.024) * 10 + nShift;
                        if (y === 0) g.moveTo(x + waveX, y);
                        else g.lineTo(x + waveX, y);
                    }
                }
                for (let y = 0; y <= arenaH; y += duneCell) {
                    for (let x = 0; x <= arenaW; x += step) {
                        const nShift = hasSimplex ? simplexNoise2D(x * 0.0014 + 7.3, y * 0.0014 - 4.1) * 22 : 0;
                        const waveY = Math.sin(x * 0.011 + y * 0.006) * 22 + Math.cos(x * 0.022) * 9 + nShift;
                        if (x === 0) g.moveTo(x, y + waveY);
                        else g.lineTo(x, y + waveY);
                    }
                }

                if (typeof envDuneMarks !== 'undefined' && envDuneMarks && envDuneMarks.length > 0) {
                    g.lineStyle(1.6, markCol, 1.0);
                    for (let i = 0; i < envDuneMarks.length; i++) {
                        const dm = envDuneMarks[i];
                        const hl = dm.len * 0.5;
                        g.moveTo(dm.x - hl, dm.y);
                        g.bezierCurveTo(dm.x - hl * 0.4, dm.y - 4, dm.x + hl * 0.2, dm.y + 4, dm.x + hl, dm.y - 1);
                    }
                }
                return;
            }

            if (theme === 'dark_sea_floor' || theme === 'deep_sea') {
                g.lineStyle(1.2, 0x38bdf8, 0.065);
                for (let x = 0; x <= arenaW; x += cell) { g.moveTo(x, 0); g.lineTo(x, arenaH); }
                for (let y = 0; y <= arenaH; y += cell) { g.moveTo(0, y); g.lineTo(arenaW, y); }
                return;
            }

            // Default / Classic Oceanic / Abyss / Grid
            const gridCol = (theme === 'abyss') ? 0x1e293b : 0xb2b2b2;
            const gridAlpha = (theme === 'abyss') ? 0.35 : 1.0;
            g.lineStyle(1.2, gridCol, gridAlpha);
            for (let x = 0; x <= arenaW; x += cell) { g.moveTo(x, 0); g.lineTo(x, arenaH); }
            for (let y = 0; y <= arenaH; y += cell) { g.moveTo(0, y); g.lineTo(arenaW, y); }
        }

        rebuildFloor() {
            if (!this.app || !this.floorLayer || !this.borderGraphics) return;

            const arenaW = (typeof ARENA_WIDTH !== 'undefined') ? ARENA_WIDTH : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400);
            const arenaH = (typeof ARENA_HEIGHT !== 'undefined') ? ARENA_HEIGHT : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400);
            const theme = (typeof arenaTheme !== 'undefined') ? arenaTheme : 'sand_light';
            const mode = (typeof currentMode !== 'undefined') ? currentMode : 'FFA';
            const leftTeam = (typeof dodgeballLeftTeam !== 'undefined') ? dodgeballLeftTeam : 1;
            const rightTeam = (typeof dodgeballRightTeam !== 'undefined') ? dodgeballRightTeam : 2;
            this.currentFloorTheme = theme;
            this.currentFloorArenaSize = arenaW;
            this.currentFloorArenaWidth = arenaW;
            this.currentFloorArenaHeight = arenaH;
            this.currentFloorMode = mode;
            this.currentFloorLeftTeam = leftTeam;

            let bgHex = 0xedd99d, gradCenter = 0xf0ddaa, gradMid = 0xebd496, gradEdge = 0xe2c683, midStop = 0.65;
            let borderColor = 0xa47634, borderInner = 0x7c531d;
            let useRadial = true;

            if (mode === 'ARENA') {
                bgHex = 0x2a2018; useRadial = false;
                borderColor = 0xc6af85; borderInner = 0x544028;
            } else if (mode === 'DODGEBALL') {
                if (theme === 'sand_dark') {
                    bgHex = 0xb78c4d; gradCenter = 0xbd9152; gradMid = 0xad8043; gradEdge = 0x986c32; midStop = 0.60;
                    borderColor = 0x603d11; borderInner = 0x452906;
                } else if (theme === 'dark_sea_floor' || theme === 'deep_sea') {
                    bgHex = 0x040f1d; gradCenter = 0x06162a; gradMid = 0x040f1d; gradEdge = 0x020610; midStop = 0.60;
                    borderColor = 0x083344; borderInner = 0x06b6d4;
                } else if (theme === 'default' || theme === 'grid_debug') {
                    bgHex = 0xc4c4c4; gradCenter = 0xd4d4d4; gradMid = 0xc4c4c4; gradEdge = 0xb0b0b0; midStop = 0.60;
                    borderColor = 0x323232; borderInner = 0x111111;
                } else {
                    bgHex = 0xedd99d; gradCenter = 0xf3e4bc; gradMid = 0xebd496; gradEdge = 0xdfc27e; midStop = 0.60;
                    borderColor = 0xa47634; borderInner = 0x7c531d;
                }
            } else if (theme === 'sand_dark') {
                bgHex = 0xb78c4d; gradCenter = 0xbd9152; gradMid = 0xad8043; gradEdge = 0x986c32;
                borderColor = 0x603d11; borderInner = 0x452906;
            } else if (theme === 'dark_sea_floor' || theme === 'deep_sea') {
                bgHex = 0x030712; gradCenter = 0x06162a; gradMid = 0x040f1d; gradEdge = 0x020610; midStop = 0.55;
                borderColor = 0x083344; borderInner = 0x06b6d4;
            } else if (theme === 'abyss') {
                bgHex = 0x020617; useRadial = false;
                borderColor = 0x334155; borderInner = 0x1e293b;
            } else if (theme === 'default' || theme === 'grid_debug') {
                bgHex = 0xc4c4c4; useRadial = false;
                borderColor = 0x323232; borderInner = 0x111111;
            }

            if (this.app.renderer) {
                this.app.renderer.backgroundColor = bgHex;
            }

            for (let i = 0; i < this.floorChunkSprites.length; i++) {
                this.floorChunkSprites[i].destroy({ children: true, texture: false, baseTexture: false });
            }
            for (let i = 0; i < this.floorTextures.length; i++) {
                if (this.floorTextures[i] && typeof this.floorTextures[i].destroy === 'function') {
                    this.floorTextures[i].destroy(true);
                }
            }
            this.floorChunkSprites = [];
            this.floorShaders = [];
            this.floorTextures = [];
            this._chunkBounds = [];

            const numChunksX = 4;
            const numChunksY = (arenaH < arenaW) ? 2 : 4;
            const chunkSizeX = Math.ceil(arenaW / numChunksX);
            const chunkSizeY = Math.ceil(arenaH / numChunksY);

            const canRenderTex = Boolean(
                typeof PIXI !== 'undefined' &&
                PIXI.RenderTexture &&
                PIXI.Container &&
                PIXI.Graphics &&
                this.app.renderer &&
                typeof this.app.renderer.render === 'function'
            );

            if (canRenderTex) {
                const tmpContainer = new PIXI.Container();
                const bgPad = 16;
                let bgNode = null;
                if (useRadial && PIXI.Mesh && PIXI.Geometry && PIXI.Shader && PIXI.Program) {
                    if (!this._bgProgram) {
                        try { this._bgProgram = new PIXI.Program(RADIAL_BG_VERT, RADIAL_BG_FRAG); } catch (e) {}
                    }
                    if (this._bgProgram) {
                        const cC = new Float32Array(3), cM = new Float32Array(3), cE = new Float32Array(3);
                        _hexToRgbNorm(gradCenter, cC); _hexToRgbNorm(gradMid, cM); _hexToRgbNorm(gradEdge, cE);
                        const geom = new PIXI.Geometry()
                            .addAttribute('aVertexPosition', new Float32Array([
                                -bgPad, -bgPad,
                                arenaW + bgPad, -bgPad,
                                arenaW + bgPad, arenaH + bgPad,
                                -bgPad, arenaH + bgPad
                            ]), 2)
                            .addIndex([0, 1, 2, 0, 2, 3]);
                        const sh = new PIXI.Shader(this._bgProgram, {
                            uCenter: new Float32Array([arenaW * 0.5, arenaH * 0.5]),
                            uInnerR: arenaW * 0.15,
                            uOuterR: arenaW * (mode === 'DODGEBALL' ? 0.65 : 0.72),
                            uMidStop: midStop,
                            uColorCenter: cC,
                            uColorMid: cM,
                            uColorEdge: cE
                        });
                        bgNode = new PIXI.Mesh(geom, sh);
                    }
                }
                if (!bgNode) {
                    const bgG = new PIXI.Graphics();
                    bgG.beginFill(bgHex, 1.0);
                    bgG.drawRect(-bgPad, -bgPad, arenaW + bgPad * 2, arenaH + bgPad * 2);
                    bgG.endFill();
                    bgNode = bgG;
                }
                const vecG = new PIXI.Graphics();
                this._buildFloorVectorWorld(vecG, arenaW, arenaH, theme, mode, leftTeam, rightTeam);
                let floorNoiseTex = null;
                let floorNoiseLayer = null;
                const isOrganicOceanTheme = (mode !== 'DODGEBALL' && mode !== 'ARENA' && theme !== 'default' && theme !== 'grid_debug');
                if (isOrganicOceanTheme && PixiUtils && typeof PixiUtils.createSimplexNoiseTexture === 'function' && PIXI.TilingSprite) {
                    try {
                        const isDarkSea = (theme === 'dark_sea_floor' || theme === 'deep_sea' || theme === 'abyss');
                        floorNoiseTex = PixiUtils.createSimplexNoiseTexture(128, {
                            scale: 1.85,
                            octaves: 2,
                            alpha: isDarkSea ? 0.10 : 0.09,
                            lightRgb: isDarkSea ? [56, 189, 248] : [255, 248, 225],
                            darkRgb: isDarkSea ? [2, 6, 23] : [135, 96, 42],
                            seed: (typeof _simplexSeed !== 'undefined' ? _simplexSeed : 4242)
                        });
                        if (floorNoiseTex) {
                            floorNoiseLayer = new PIXI.TilingSprite(floorNoiseTex, arenaW + bgPad * 2, arenaH + bgPad * 2);
                            floorNoiseLayer.position.set(-bgPad, -bgPad);
                            floorNoiseLayer.tileScale.set(3.5, 3.5);
                        }
                    } catch (e) {
                        floorNoiseTex = null;
                        floorNoiseLayer = null;
                    }
                }
                if (floorNoiseLayer) {
                    tmpContainer.addChild(bgNode, floorNoiseLayer, vecG);
                } else {
                    tmpContainer.addChild(bgNode, vecG);
                }

                const canUseWaterMesh = Boolean(PIXI.Mesh && PIXI.Geometry && PIXI.Shader && PIXI.Program);
                if (canUseWaterMesh && !this._waterProgram) {
                    try { this._waterProgram = new PIXI.Program(FLOOR_WATER_VERT, FLOOR_WATER_FRAG); } catch (e) { this._waterProgram = null; }
                }

                const m = new PIXI.Matrix();
                for (let gx = 0; gx < numChunksX; gx++) {
                    for (let gy = 0; gy < numChunksY; gy++) {
                        const chunkX = gx * chunkSizeX;
                        const chunkY = gy * chunkSizeY;
                        const cWidth = Math.min(chunkSizeX, arenaW - chunkX);
                        const cHeight = Math.min(chunkSizeY, arenaH - chunkY);
                        if (cWidth <= 0 || cHeight <= 0) continue;

                        if (this._waterProgram) {
                            const texW = Math.ceil((cWidth + CHUNK_PAD * 2) * this.dpr);
                            const texH = Math.ceil((cHeight + CHUNK_PAD * 2) * this.dpr);
                            const rt = PIXI.RenderTexture.create({ width: texW, height: texH, resolution: 1 });
                            m.identity();
                            m.translate(-(chunkX - CHUNK_PAD), -(chunkY - CHUNK_PAD));
                            m.scale(this.dpr, this.dpr);
                            this.app.renderer.render(tmpContainer, { renderTexture: rt, clear: true, transform: m });

                            const u0 = (CHUNK_PAD * this.dpr) / texW;
                            const v0 = (CHUNK_PAD * this.dpr) / texH;
                            const u1 = ((CHUNK_PAD + cWidth) * this.dpr) / texW;
                            const v1 = ((CHUNK_PAD + cHeight) * this.dpr) / texH;

                            const geom = new PIXI.Geometry()
                                .addAttribute('aVertexPosition', new Float32Array([0, 0, cWidth, 0, cWidth, cHeight, 0, cHeight]), 2)
                                .addAttribute('aTextureCoord', new Float32Array([u0, v0, u1, v0, u1, v1, u0, v1]), 2)
                                .addIndex([0, 1, 2, 0, 2, 3]);

                            const sh = new PIXI.Shader(this._waterProgram, {
                                uSampler: rt,
                                uTexSize: new Float32Array([texW, texH]),
                                uResolution: this._resVec,
                                uUvClamp: new Float32Array([0.5 / texW, 0.5 / texH, 1.0 - 0.5 / texW, 1.0 - 0.5 / texH]),
                                uTimeScaled: 0.0,
                                uWarpFactor: 0.0,
                                uWarpFrequency: 1.0,
                                uFloorDepth: ((typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40) * 0.01,
                                uGradeActive: 0.0,
                                uGammaInv: 1.0,
                                uContrast: 1.0,
                                uSaturation: 1.0,
                                uBrightness: 1.0,
                                uBlue: 1.0
                            });
                            sh._cfgGen = 0;

                            const mesh = new PIXI.Mesh(geom, sh);
                            mesh.position.set(chunkX, chunkY);
                            this.floorLayer.addChildAt(mesh, 0);
                            this.floorChunkSprites.push(mesh);
                            this.floorShaders.push(sh);
                            this.floorTextures.push(rt);
                            this._chunkBounds.push({ x: chunkX, y: chunkY, w: cWidth, h: cHeight });
                        } else {
                            const rt = PIXI.RenderTexture.create({ width: Math.ceil(cWidth * this.dpr), height: Math.ceil(cHeight * this.dpr), resolution: 1 });
                            m.identity();
                            m.translate(-chunkX, -chunkY);
                            m.scale(this.dpr, this.dpr);
                            this.app.renderer.render(tmpContainer, { renderTexture: rt, clear: true, transform: m });

                            const sprite = new PIXI.Sprite(rt);
                            sprite.scale.set(1 / this.dpr);
                            sprite.position.set(chunkX, chunkY);
                            this.floorLayer.addChildAt(sprite, 0);
                            this.floorChunkSprites.push(sprite);
                            this.floorTextures.push(rt);
                            this._chunkBounds.push({ x: chunkX, y: chunkY, w: cWidth, h: cHeight });
                        }
                    }
                }
                tmpContainer.destroy({ children: true });
                if (floorNoiseTex && typeof floorNoiseTex.destroy === 'function') {
                    floorNoiseTex.destroy(true);
                }
            } else if (typeof PIXI !== 'undefined' && PIXI.Graphics) {
                const fallbackG = new PIXI.Graphics();
                fallbackG.beginFill(bgHex, 1.0);
                fallbackG.drawRect(0, 0, arenaW, arenaH);
                fallbackG.endFill();
                this._buildFloorVectorWorld(fallbackG, arenaW, arenaH, theme, mode, leftTeam, rightTeam);
                this.floorLayer.addChildAt(fallbackG, 0);
                this.floorChunkSprites.push(fallbackG);
            }

            this.borderGraphics.clear();
            if (mode === 'ARENA') {
                const cx = arenaW * 0.5;
                const cy = arenaH * 0.5;
                const r = Math.min(arenaW, arenaH) * 0.5;
                this.borderGraphics.lineStyle(12, borderColor, 0.96);
                this.borderGraphics.drawCircle(cx, cy, r);
                this.borderGraphics.lineStyle(3, borderInner, 0.95);
                this.borderGraphics.drawCircle(cx, cy, r);
                this.borderGraphics.lineStyle(2.5, 0x2e2116, 0.85);
                this.borderGraphics.drawCircle(cx, cy, r - 6);
            } else {
                this.borderGraphics.lineStyle(10, borderColor);
                this.borderGraphics.drawRect(0, 0, arenaW, arenaH);
                this.borderGraphics.lineStyle(2.4, borderInner);
                this.borderGraphics.drawRect(0, 0, arenaW, arenaH);
            }
        }

        updateWaterShader(time, width, height, worldContainer, camArg) {
            // Cull offscreen floor chunks against world viewport bounds (preserving borderGraphics)
            const hasCullBounds = Boolean(
                (worldContainer && worldContainer.scale && worldContainer.scale.x > 0.001) ||
                camArg || (typeof camera !== 'undefined' && camera)
            );
            let viewL = -Infinity, viewT = -Infinity, viewR = Infinity, viewB = Infinity;
            if (hasCullBounds && this._chunkBounds && this._chunkBounds.length === this.floorChunkSprites.length) {
                const pad = 48;
                if (worldContainer && worldContainer.scale && worldContainer.scale.x > 0.001) {
                    const invZ = 1.0 / worldContainer.scale.x;
                    viewL = -worldContainer.x * invZ - pad;
                    viewT = -worldContainer.y * invZ - pad;
                    viewR = ((width || 1920) - worldContainer.x) * invZ + pad;
                    viewB = ((height || 1080) - worldContainer.y) * invZ + pad;
                } else {
                    const c = camArg || camera;
                    const z = (c.zoom && c.zoom > 0.001) ? c.zoom : 1.0;
                    const invZ = 1.0 / z;
                    viewL = c.x - pad;
                    viewT = c.y - pad;
                    viewR = c.x + (width || 1920) * invZ + pad;
                    viewB = c.y + (height || 1080) * invZ + pad;
                }
                for (let i = 0; i < this.floorChunkSprites.length; i++) {
                    const b = this._chunkBounds[i];
                    this.floorChunkSprites[i].visible = (b.x + b.w >= viewL && b.x <= viewR && b.y + b.h >= viewT && b.y <= viewB);
                }
            }

            if (!this.floorShaders || this.floorShaders.length === 0) return;

            this._resVec[0] = Math.max(1, width || 1920);
            this._resVec[1] = Math.max(1, height || 1080);

            const mode = (typeof waterShader !== 'undefined') ? waterShader : 'caustics_vibrant';
            const strength = (typeof waterShaderStrength !== 'undefined') ? waterShaderStrength : 1.0;
            const warpEnabled = (typeof waterWarpEnabled !== 'undefined' && waterWarpEnabled) || mode === 'warp_refraction';
            const warpStrength = (typeof waterWarpStrength !== 'undefined') ? waterWarpStrength : 0.50;
            const warpSpeed = (typeof waterWarpSpeed !== 'undefined') ? waterWarpSpeed : 1.0;
            const warpFreq = (typeof waterWarpFrequency !== 'undefined') ? waterWarpFrequency : 1.0;
            const filtersEnabled = (typeof waterFiltersEnabled === 'undefined' || waterFiltersEnabled);

            const timeScaled = (time || 0) * warpSpeed;
            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            const floorDepthFilterActive = Boolean(this.floorLayer && this.floorLayer.filters && this.floorLayer.filters.length > 0);
            const floorDepthT = (!floorDepthFilterActive && groundDepth > 0.5) ? Math.max(0, Math.min(1, groundDepth * 0.01)) : 0.0;
            const warpFactor = (!floorDepthFilterActive && warpEnabled && warpStrength > 0.001) ? (0.003 * warpStrength) : 0.0;
            const animateRipple = (warpFactor > 0.00001);

            let gradeActive = (filtersEnabled && mode !== 'none') ? 1.0 : 0.0;
            let gammaInv = 1.0, contrast = 1.0, saturation = 1.0, brightness = 1.0, blue = 1.0;
            if (gradeActive > 0.5) {
                if (mode === 'deep_abyssal') {
                    gammaInv = 1.0 / Math.max(0.1, 0.88 * strength);
                    contrast = 1.25;
                    saturation = 1.15;
                    blue = 1.22;
                    brightness = 0.95;
                } else if (mode === 'bioluminescent') {
                    contrast = 1.35;
                    saturation = 1.45;
                    brightness = 1.10;
                    blue = 1.15;
                } else {
                    contrast = 1.10;
                    saturation = 1.25;
                    brightness = 1.04;
                    blue = 1.05;
                }
            }

            const cfgKey = `${warpFactor}|${warpFreq}|${floorDepthT}|${gradeActive}|${gammaInv}|${contrast}|${saturation}|${brightness}|${blue}`;
            if (cfgKey !== this._shaderConfigKey) {
                this._shaderConfigKey = cfgKey;
                this._shaderConfigGen++;
            }
            const targetGen = this._shaderConfigGen;

            for (let i = 0; i < this.floorShaders.length; i++) {
                const sp = this.floorChunkSprites[i];
                if (sp && !sp.visible) continue;
                const sh = this.floorShaders[i];
                const u = sh.uniforms;
                if (animateRipple) {
                    u.uTimeScaled = timeScaled;
                }
                if (sh._cfgGen !== targetGen) {
                    sh._cfgGen = targetGen;
                    u.uWarpFactor = warpFactor;
                    u.uWarpFrequency = warpFreq;
                    u.uFloorDepth = floorDepthT;
                    u.uGradeActive = gradeActive;
                    u.uGammaInv = gammaInv;
                    u.uContrast = contrast;
                    u.uSaturation = saturation;
                    u.uBrightness = brightness;
                    u.uBlue = blue;
                }
            }
        }

        destroy() {
            for (let i = 0; i < this.floorChunkSprites.length; i++) {
                this.floorChunkSprites[i].destroy({ children: true, texture: false, baseTexture: false });
            }
            for (let i = 0; i < this.floorTextures.length; i++) {
                if (this.floorTextures[i] && typeof this.floorTextures[i].destroy === 'function') {
                    this.floorTextures[i].destroy(true);
                }
            }
            this.floorChunkSprites = [];
            this.floorShaders = [];
            this.floorTextures = [];
            this._chunkBounds = [];
            this._chunkBounds = [];
            this._chunkBounds = [];
            this._bgProgram = null;
            this._waterProgram = null;
        }
    }

    return PixiFloorManager;
}));
