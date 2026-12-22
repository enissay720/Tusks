/**
 * js/pixi/pixi_whale_textures.js
 * Pure WebGL vector-baked & procedural buffer texture atlases for PixiWhaleMeshRenderer.
 * Zero Canvas 2D usage (no OffscreenCanvas or 2D canvas rendering contexts).
 */
(function (root) {
    'use strict';

    // Crisp 3x5 vector stroke glyphs on a [0..2, 0..4] cell for Harpoon badge labels
    const _MINI_GLYPHS = {
        'M': [[0, 4, 0, 0, 1, 2, 2, 0, 2, 4]],
        'O': [[0, 0, 2, 0, 2, 4, 0, 4, 0, 0]],
        'D': [[0, 0, 1.4, 0, 2, 1, 2, 3, 1.4, 4, 0, 4, 0, 0]],
        'E': [[2, 0, 0, 0, 0, 4, 2, 4], [0, 2, 1.5, 2]],
        ':': [[1, 1, 1, 1.4], [1, 2.8, 1, 3.2]],
        'S': [[2, 0, 0, 0, 0, 2, 2, 2, 2, 4, 0, 4]],
        'H': [[0, 0, 0, 4], [2, 0, 2, 4], [0, 2, 2, 2]],
        'T': [[0, 0, 2, 0], [1, 0, 1, 4]],
        'B': [[0, 0, 1.5, 0, 2, 0.9, 1.4, 2, 0, 2], [1.4, 2, 2, 3.1, 1.5, 4, 0, 4, 0, 0]],
        ' ': []
    };

    function _drawVectorText(g, str, cx, cy, charW, charH, gap, strokeW, color) {
        const capRound = (typeof PIXI !== 'undefined' && PIXI.LINE_CAP) ? PIXI.LINE_CAP.ROUND : 'round';
        const joinRound = (typeof PIXI !== 'undefined' && PIXI.LINE_JOIN) ? PIXI.LINE_JOIN.ROUND : 'round';
        g.lineStyle({ width: strokeW, color, alpha: 1.0, cap: capRound, join: joinRound });
        const totalW = str.length * charW + Math.max(0, str.length - 1) * gap;
        const startX = cx - totalW * 0.5;
        const topY = cy - charH * 0.5;
        const sx = charW / 2.0;
        const sy = charH / 4.0;
        for (let i = 0; i < str.length; i++) {
            const ox = startX + i * (charW + gap);
            const strokes = _MINI_GLYPHS[str[i]];
            if (!strokes) continue;
            for (let s = 0; s < strokes.length; s++) {
                const pts = strokes[s];
                g.moveTo(ox + pts[0] * sx, topY + pts[1] * sy);
                for (let k = 2; k < pts.length; k += 2) {
                    g.lineTo(ox + pts[k] * sx, topY + pts[k + 1] * sy);
                }
            }
        }
        g.lineStyle(0);
    }

    function _drawJerseyDigit(g, digit, strokeW, color) {
        const capRound = (typeof PIXI !== 'undefined' && PIXI.LINE_CAP) ? PIXI.LINE_CAP.ROUND : 'round';
        const joinMiter = (typeof PIXI !== 'undefined' && PIXI.LINE_JOIN) ? PIXI.LINE_JOIN.ROUND : 'round';
        g.lineStyle({ width: strokeW, color, alpha: 1.0, cap: capRound, join: joinMiter });
        const hw = 8.5, hh = 13.0;
        switch (digit) {
            case 1:
                g.moveTo(-4, -8); g.lineTo(1, -hh); g.lineTo(1, hh);
                g.moveTo(-6, hh); g.lineTo(7, hh);
                break;
            case 2:
                g.moveTo(-hw, -8); g.quadraticCurveTo(0, -hh - 3, hw, -6.5);
                g.quadraticCurveTo(hw, -1, -hw, hh); g.lineTo(hw, hh);
                break;
            case 3:
                g.moveTo(-hw, -9.5); g.quadraticCurveTo(hw + 2, -hh - 2, hw, -4);
                g.quadraticCurveTo(hw, -0.5, -2, 0);
                g.quadraticCurveTo(hw + 2, 0.5, hw, 5.5);
                g.quadraticCurveTo(hw + 1, hh + 2, -hw, 9.5);
                break;
            case 4:
                g.moveTo(4, hh); g.lineTo(4, -hh); g.lineTo(-hw - 1, 4); g.lineTo(hw + 1, 4);
                break;
            case 5:
                g.moveTo(hw, -hh); g.lineTo(-hw, -hh); g.lineTo(-hw, -2);
                g.quadraticCurveTo(hw + 2, -4, hw, 5);
                g.quadraticCurveTo(hw, hh + 2, -hw, 10);
                break;
            case 6:
            default:
                g.moveTo(hw - 1, -hh + 1);
                g.quadraticCurveTo(-hw - 2, -hh, -hw, 2);
                g.quadraticCurveTo(-hw, hh + 1, 0, hh);
                g.quadraticCurveTo(hw + 1, hh, hw, 4);
                g.quadraticCurveTo(hw, -2, -hw, 1);
                break;
        }
        g.lineStyle(0);
    }

    function _drawZombieTuskVector(g, len, halfBaseW, tuskStyle) {
        const boneColor = 0xd6d3d1;
        const boneShadow = 0xa8a29e;
        const outlineColor = 0x1c1917;
        const capRound = (typeof PIXI !== 'undefined' && PIXI.LINE_CAP) ? PIXI.LINE_CAP.ROUND : 'round';
        const joinRound = (typeof PIXI !== 'undefined' && PIXI.LINE_JOIN) ? PIXI.LINE_JOIN.ROUND : 'round';

        switch (tuskStyle) {
            case 0: {
                g.lineStyle({ width: 1.5, color: outlineColor, alpha: 1, cap: capRound, join: joinRound });
                g.beginFill(boneColor);
                g.moveTo(0, -halfBaseW);
                g.lineTo(len * 0.25, -halfBaseW * 0.75);
                g.lineTo(len * 0.32, -halfBaseW * 0.95);
                g.lineTo(len * 0.58, -halfBaseW * 0.45);
                g.lineTo(len * 0.70, -halfBaseW * 0.65);
                g.lineTo(len * 0.92, -halfBaseW * 0.15);
                g.lineTo(len, 0);
                g.lineTo(len * 0.82, halfBaseW * 0.25);
                g.lineTo(len * 0.65, halfBaseW * 0.15);
                g.lineTo(len * 0.45, halfBaseW * 0.55);
                g.lineTo(len * 0.20, halfBaseW * 0.35);
                g.lineTo(0, halfBaseW);
                g.closePath();
                g.endFill();

                g.lineStyle({ width: 1.2, color: boneShadow, alpha: 1, cap: capRound, join: joinRound });
                g.moveTo(len * 0.25, -halfBaseW * 0.75);
                g.lineTo(len * 0.45, 0);
                g.lineTo(len * 0.65, halfBaseW * 0.15);
                g.moveTo(len * 0.58, -halfBaseW * 0.45);
                g.lineTo(len * 0.75, 0);
                g.lineStyle(0);
                break;
            }
            case 1: {
                const segments = 5;
                for (let i = 0; i < segments; i++) {
                    const u1 = i / segments;
                    const u2 = (i + 1) / segments;
                    const x1 = len * u1;
                    const x2 = len * u2;
                    const w1 = halfBaseW * (1.0 - u1 * 0.70);
                    const w2 = halfBaseW * (1.0 - u2 * 0.70);

                    g.lineStyle({ width: 1.4, color: outlineColor, alpha: 1, cap: capRound, join: joinRound });
                    g.beginFill((i % 2 === 0) ? boneColor : boneShadow);
                    g.moveTo(x1, -w1);
                    g.quadraticCurveTo((x1 + x2) * 0.5, -w1 * 1.2, x2, -w2);
                    if (i === segments - 1) g.lineTo(len, 0);
                    else g.lineTo(x2, w2);
                    g.quadraticCurveTo((x1 + x2) * 0.5, w1 * 1.2, x1, w1);
                    g.closePath();
                    g.endFill();

                    g.lineStyle(0);
                    g.beginFill(0x44403c);
                    g.drawCircle((x1 + x2) * 0.5, 0, Math.max(1.0, w1 * 0.22));
                    g.endFill();
                }
                break;
            }
            case 2: {
                g.lineStyle({ width: 1.5, color: outlineColor, alpha: 1, cap: capRound, join: joinRound });
                g.beginFill(boneColor);
                g.moveTo(0, -halfBaseW);
                g.quadraticCurveTo(len * 0.4, -halfBaseW * 0.3, len * 0.75, -halfBaseW * 0.8);
                g.quadraticCurveTo(len * 0.95, -halfBaseW * 1.1, len, -halfBaseW * 0.4);
                g.quadraticCurveTo(len * 0.75, halfBaseW * 0.1, len * 0.5, halfBaseW * 0.2);
                g.quadraticCurveTo(len * 0.2, halfBaseW * 0.6, 0, halfBaseW);
                g.closePath();
                g.endFill();

                g.lineStyle({ width: 1.0, color: 0x292524, alpha: 1, cap: capRound, join: joinRound });
                for (let k = 1; k <= 4; k++) {
                    const px = len * (k * 0.18);
                    const pw = halfBaseW * (1.0 - k * 0.18);
                    const r = pw * 0.4;
                    g.moveTo(px + Math.cos(-0.6) * r, Math.sin(-0.6) * r);
                    g.arc(px, 0, r, -0.6, 1.2);
                }
                g.lineStyle(0);
                break;
            }
            case 3: {
                g.lineStyle({ width: 1.6, color: outlineColor, alpha: 1, cap: capRound, join: joinRound });
                g.beginFill(boneColor);
                g.moveTo(0, -halfBaseW);
                g.lineTo(len * 0.6, -halfBaseW * 0.45);
                g.lineTo(len, 0);
                g.lineTo(len * 0.6, halfBaseW * 0.45);
                g.lineTo(0, halfBaseW);
                g.closePath();
                g.endFill();

                g.lineStyle(0);
                g.beginFill(boneShadow);
                g.moveTo(0, 0);
                g.lineTo(len * 0.65, 0);
                g.lineTo(len * 0.6, halfBaseW * 0.45);
                g.lineTo(0, halfBaseW);
                g.closePath();
                g.endFill();

                g.lineStyle({ width: 1.0, color: 0x450a0a, alpha: 1, cap: capRound, join: joinRound });
                g.beginFill(0x991b1b);
                g.moveTo(len * 0.62, -halfBaseW * 0.43);
                g.lineTo(len * 0.68, -halfBaseW * 0.15);
                g.lineTo(len * 0.63, -halfBaseW * 0.25);
                g.lineTo(len * 0.60, 0);
                g.lineTo(len * 0.66, halfBaseW * 0.18);
                g.lineTo(len * 0.62, halfBaseW * 0.43);
                g.lineTo(len, 0);
                g.closePath();
                g.endFill();

                g.lineStyle(0);
                g.beginFill(0xef4444);
                g.drawEllipse(len * 0.85, -halfBaseW * 0.08, len * 0.08, halfBaseW * 0.12);
                g.endFill();

                g.beginFill(0x991b1b);
                g.drawCircle(len * 0.52, -halfBaseW * 0.2, 1.8);
                g.drawCircle(len * 0.42, halfBaseW * 0.15, 1.5);
                g.endFill();
                break;
            }
            case 4: {
                g.lineStyle({ width: 1.6, color: outlineColor, alpha: 1, cap: capRound, join: joinRound });
                g.beginFill(boneColor);
                g.moveTo(0, -halfBaseW);
                g.lineTo(len * 0.7, -halfBaseW * 0.35);
                g.lineTo(len, 0);
                g.lineTo(len * 0.7, halfBaseW * 0.35);
                g.lineTo(0, halfBaseW);
                g.closePath();
                g.endFill();

                g.lineStyle(0);
                g.beginFill(boneShadow);
                g.moveTo(0, 0);
                g.lineTo(len, 0);
                g.lineTo(len * 0.7, halfBaseW * 0.35);
                g.lineTo(0, halfBaseW);
                g.closePath();
                g.endFill();

                g.lineStyle({ width: 1.0, color: 0x4c0519, alpha: 1, cap: capRound, join: joinRound });
                g.beginFill(0x881337);
                g.moveTo(len * 0.18, -halfBaseW * 0.12);
                g.lineTo(len * 0.35, -halfBaseW * 0.28);
                g.lineTo(len * 0.52, -halfBaseW * 0.08);
                g.lineTo(len * 0.78, -halfBaseW * 0.18);
                g.lineTo(len * 0.86, 0);
                g.lineTo(len * 0.76, halfBaseW * 0.15);
                g.lineTo(len * 0.50, halfBaseW * 0.05);
                g.lineTo(len * 0.32, halfBaseW * 0.22);
                g.lineTo(len * 0.16, halfBaseW * 0.1);
                g.closePath();
                g.endFill();

                g.lineStyle({ width: 1.4, color: 0xbe185d, alpha: 1, cap: capRound, join: joinRound });
                g.moveTo(len * 0.22, 0);
                g.lineTo(len * 0.45, -halfBaseW * 0.05);
                g.lineTo(len * 0.75, 0);
                g.lineStyle(0);
                break;
            }
            case 5:
            default: {
                const barbOffset = halfBaseW * 0.95;
                g.lineStyle({ width: 1.6, color: outlineColor, alpha: 1, cap: capRound, join: joinRound });
                g.beginFill(boneColor);
                g.moveTo(0, -halfBaseW);
                g.lineTo(len * 0.65, -halfBaseW * 0.4);
                g.lineTo(len * 0.74, -halfBaseW * 0.4 - barbOffset);
                g.lineTo(len * 0.82, -halfBaseW * 0.2);
                g.lineTo(len, 0);
                g.lineTo(len * 0.65, halfBaseW * 0.45);
                g.lineTo(0, halfBaseW);
                g.closePath();
                g.endFill();

                g.lineStyle(0);
                g.beginFill(boneShadow);
                g.moveTo(0, 0);
                g.lineTo(len, 0);
                g.lineTo(len * 0.65, halfBaseW * 0.45);
                g.lineTo(0, halfBaseW);
                g.closePath();
                g.endFill();

                g.lineStyle({ width: 1.2, color: 0xbe185d, alpha: 1, cap: capRound, join: joinRound });
                g.beginFill(0xf472b6);
                g.moveTo(len * 0.68, -halfBaseW * 0.35);
                g.quadraticCurveTo(len * 0.73, -halfBaseW * 0.4 - barbOffset * 1.3, len * 0.79, -halfBaseW * 0.35);
                g.quadraticCurveTo(len * 0.84, -halfBaseW * 0.1, len * 0.75, -halfBaseW * 0.25);
                g.closePath();
                g.endFill();

                g.lineStyle({ width: 1.1, color: 0xfda4af, alpha: 1, cap: capRound, join: joinRound });
                g.moveTo(len * 0.70, -halfBaseW * 0.4);
                g.lineTo(len * 0.76, -halfBaseW * 0.4 - barbOffset * 0.9);
                g.lineStyle(0);
                break;
            }
        }
    }

    function attach(Cls) {
        class _TexExt {
        _bakeSharedTextures() {
            if (typeof PIXI === 'undefined' || this._texturesReady) return;
            this._texturesReady = true;

            const pu = (typeof PixiUtils !== 'undefined')
                ? PixiUtils
                : (root.PixiUtils || (typeof require === 'function' ? require('./pixi_utils') : null));
            if (!pu) return;

            const capRound = (PIXI.LINE_CAP && PIXI.LINE_CAP.ROUND) || 'round';
            const joinRound = (PIXI.LINE_JOIN && PIXI.LINE_JOIN.ROUND) || 'round';
            const joinMiter = (PIXI.LINE_JOIN && PIXI.LINE_JOIN.MITER) || 'miter';
            const potTexOpts = (PIXI.MIPMAP_MODES && PIXI.SCALE_MODES)
                ? { mipmap: PIXI.MIPMAP_MODES.ON, scaleMode: PIXI.SCALE_MODES.LINEAR }
                : undefined;

            const bake = (w, h, ox, oy, scale, drawFn, opts = potTexOpts) => {
                const g = new PIXI.Graphics();
                drawFn(g);
                return pu.bakeGraphicsTexture(g, w, h, ox, oy, scale, scale, opts);
            };

            try {
                // 1. Pre-baked Radial Forcefield Shield Glow Texture (pure pixel buffer)
                this.shieldAuraTexture = pu.createRadialTexture(128, [
                    [0.28, 56, 189, 248, 0.0],
                    [0.66, 56, 189, 248, 0.22],
                    [0.82, 125, 211, 252, 0.65],
                    [0.90, 56, 189, 248, 0.28],
                    [0.97, 56, 189, 248, 0.0]
                ]);

                // 2. White shader-LUT placeholder strip texture
                this.bodyStripTexture = pu.createSolidTexture(64, 16, 255, 255, 255, 255);

                // 3. Crescent Pectoral Fin Fill & Rim Textures (2x POT supersampled)
                const finLen = 50;
                const rootHalfW = finLen * 0.306;
                const sx = 20, sy = 32;
                const rfX = sx, rfY = sy - rootHalfW;
                const rbX = sx, rbY = sy + rootHalfW;
                const tipX = sx + finLen * 1.05, tipY = sy + finLen * 0.20;
                const leadCtrlX = rfX * 0.35 + tipX * 0.65;
                const leadCtrlY = rfY * 0.35 + tipY * 0.65 - finLen * 0.28;
                const trailCtrlX = tipX * 0.40 + rbX * 0.60;
                const trailCtrlY = tipY * 0.40 + rbY * 0.60 + finLen * 0.14;

                this.finFillTexture = bake(128, 64, 0, 0, 1, (g) => {
                    g.beginFill(0xffffff, 1.0);
                    g.moveTo(rfX, rfY);
                    g.quadraticCurveTo(leadCtrlX, leadCtrlY, tipX, tipY);
                    g.quadraticCurveTo(trailCtrlX, trailCtrlY, rbX, rbY);
                    g.closePath();
                    g.endFill();

                    // Leading-edge sunlit camber highlight
                    g.beginFill(0xffffff, 0.15);
                    g.moveTo(rfX, rfY);
                    g.quadraticCurveTo(leadCtrlX, leadCtrlY, tipX, tipY);
                    g.quadraticCurveTo((leadCtrlX + sx) * 0.5, (leadCtrlY + sy) * 0.5, rfX * 0.6 + sx * 0.4, rfY * 0.6 + sy * 0.4);
                    g.closePath();
                    g.endFill();

                    // Trailing-edge shadow
                    g.beginFill(0x000000, 0.10);
                    g.moveTo(tipX, tipY);
                    g.quadraticCurveTo(trailCtrlX, trailCtrlY, rbX, rbY);
                    g.quadraticCurveTo((trailCtrlX + sx) * 0.5, (trailCtrlY + sy) * 0.5, tipX * 0.5 + rbX * 0.5, tipY * 0.5 + rbY * 0.5);
                    g.closePath();
                    g.endFill();

                    // Spanwise specular hydrofoil ridge
                    g.lineStyle({ width: Math.max(1.6, rootHalfW * 0.35), color: 0xffffff, alpha: 0.18, cap: capRound, join: joinRound });
                    g.moveTo(sx, sy);
                    g.quadraticCurveTo((leadCtrlX + trailCtrlX) * 0.5, (leadCtrlY + trailCtrlY) * 0.5, tipX, tipY + finLen * 0.05);
                });
                this.finTexture = this.finFillTexture;

                this.finRimTexture = bake(128, 64, 0, 0, 1, (g) => {
                    g.lineStyle({ width: 2.6, color: 0x0f172a, alpha: 1.0, cap: capRound, join: joinRound });
                    g.moveTo(rfX, rfY);
                    g.quadraticCurveTo(leadCtrlX, leadCtrlY, tipX, tipY);
                    g.quadraticCurveTo(trailCtrlX, trailCtrlY, rbX, rbY);

                    g.lineStyle({ width: 2.0, color: 0xffffff, alpha: 0.38, cap: capRound, join: joinRound });
                    g.moveTo(rfX, rfY);
                    g.quadraticCurveTo(leadCtrlX, leadCtrlY, tipX, tipY);
                });

                // 4. Conical Spiraled Ivory Tusk Texture (~2x POT supersampled)
                this.tuskTexture = bake(128, 32, 6, 16, 1, (g) => {
                    const len = 96;
                    const halfBaseW = 12;
                    // Exact half-height on the conical Bezier envelope at horizontal position x
                    const edgeY = (x) => {
                        const u = Math.max(0, Math.min(1, x / len));
                        const t = (1.1 - Math.sqrt(Math.max(0, 1.21 - 0.4 * u))) / 0.2;
                        return halfBaseW * (1 - t) * (1 - 0.1 * t);
                    };

                    g.beginFill(0xbaac9b, 1.0);
                    g.moveTo(0, -halfBaseW);
                    g.quadraticCurveTo(len * 0.55, -halfBaseW * 0.45, len, 0);
                    g.quadraticCurveTo(len * 0.55, halfBaseW * 0.45, 0, halfBaseW);
                    g.closePath();
                    g.endFill();

                    const drawBand = (x0, x1, col) => {
                        const w0 = edgeY(x0);
                        const w1 = edgeY(x1);
                        g.beginFill(col, 1.0);
                        g.moveTo(x0, -w0);
                        g.lineTo(x1, -w1);
                        g.lineTo(x1, w1);
                        g.lineTo(x0, w0);
                        g.closePath();
                        g.endFill();
                    };

                    drawBand(0, len * 0.28, 0x827463);
                    drawBand(len * 0.20, len * 0.56, 0x9e8f7d);
                    drawBand(len * 0.52, len * 0.82, 0xd5c9b8);
                    drawBand(len * 0.78, len, 0xece3d4);

                    // Dorsal/ventral shading + specular sheen
                    g.beginFill(0x41362a, 0.45);
                    g.moveTo(0, -halfBaseW);
                    g.quadraticCurveTo(len * 0.55, -halfBaseW * 0.45, len, 0);
                    g.lineTo(len * 0.85, -halfBaseW * 0.05);
                    g.quadraticCurveTo(len * 0.50, -halfBaseW * 0.25, 0, -halfBaseW * 0.40);
                    g.closePath();
                    g.endFill();

                    g.beginFill(0x32281e, 0.50);
                    g.moveTo(0, halfBaseW * 0.40);
                    g.quadraticCurveTo(len * 0.50, halfBaseW * 0.25, len * 0.85, halfBaseW * 0.05);
                    g.lineTo(len, 0);
                    g.quadraticCurveTo(len * 0.55, halfBaseW * 0.45, 0, halfBaseW);
                    g.closePath();
                    g.endFill();

                    g.beginFill(0xfffcf2, 0.35);
                    g.moveTo(0, -halfBaseW * 0.20);
                    g.quadraticCurveTo(len * 0.55, -halfBaseW * 0.08, len * 0.95, 0);
                    g.quadraticCurveTo(len * 0.55, halfBaseW * 0.08, 0, halfBaseW * 0.10);
                    g.closePath();
                    g.endFill();

                    // 7 Helical spiral ridges clipped cleanly to envelope
                    const numSpirals = 7;
                    for (let i = 1; i <= numSpirals; i++) {
                        const u = i / (numSpirals + 1);
                        const cx = len * u;
                        const w = halfBaseW * (1.0 - u * 0.72);
                        const topX = cx - w * 0.55;
                        const botX = cx + w * 0.55;
                        const topY = -edgeY(topX) * 0.96;
                        const botY = edgeY(botX) * 0.96;
                        const midCtrlX = cx + w * 0.15;

                        g.lineStyle({ width: 2.2, color: 0x3c3024, alpha: 0.55, cap: capRound, join: joinRound });
                        g.moveTo(topX, topY);
                        g.quadraticCurveTo(midCtrlX, 0, botX, botY);

                        g.lineStyle({ width: 1.6, color: 0xffffff, alpha: 0.45, cap: capRound, join: joinRound });
                        g.moveTo(Math.max(1, topX - 1.5), topY * 0.94);
                        g.quadraticCurveTo(midCtrlX - 1.5, 0, Math.min(len - 1, botX - 1.5), botY * 0.94);

                        if (i % 2 === 1) {
                            g.lineStyle({ width: 1.4, color: 0x554637, alpha: 0.36, cap: capRound, join: joinRound });
                            g.moveTo(midCtrlX, 0);
                            g.lineTo(midCtrlX - w * 0.30, w * 0.28);
                        }
                    }

                    // Outer dark contour stroke
                    g.lineStyle({ width: 2.8, color: 0x261e16, alpha: 1.0, cap: capRound, join: joinRound });
                    g.moveTo(0, -halfBaseW);
                    g.quadraticCurveTo(len * 0.55, -halfBaseW * 0.45, len, 0);
                    g.quadraticCurveTo(len * 0.55, halfBaseW * 0.45, 0, halfBaseW);
                });

                // 5. Blowhole Texture (4x supersampled)
                this.blowholeTexture = bake(32, 24, 16, 12, 1, (g) => {
                    g.lineStyle({ width: 2.5, color: 0xffffff, alpha: 0.30 });
                    g.drawEllipse(0, 0, 9.6, 6.0);
                    g.lineStyle(0);
                    g.beginFill(0x0f172a, 1.0);
                    g.drawEllipse(0, 0, 8.0, 5.0);
                    g.endFill();
                    g.beginFill(0x020617, 1.0);
                    g.drawEllipse(1.6, 0, 4.8, 3.5);
                    g.endFill();
                }, undefined);

                // 6. 4x Supersampled Borderless Expression Eye Sclera & Pupil Textures
                const S = 4;
                const bakeEye = (drawFn) => bake(48, 48, 24, 24, 1, (g) => drawFn(g, S), undefined);

                this.eyeWhiteTexture = bakeEye((g, s) => {
                    g.beginFill(0xffffff);
                    g.drawCircle(0, 0, 3.6 * s);
                    g.endFill();
                });

                this.eyePupilTexture = bakeEye((g, s) => {
                    g.beginFill(0x111111);
                    g.drawCircle(0, 0, 1.9 * s);
                    g.endFill();
                });

                this.eyeDazedTexture = bakeEye((g, s) => {
                    g.beginFill(0xffffff);
                    g.moveTo(-3.6 * s, 0);
                    g.quadraticCurveTo(-1.8 * s, 4.2 * s, 0, 3.6 * s);
                    g.quadraticCurveTo(1.8 * s, 4.2 * s, 3.6 * s, 0);
                    g.quadraticCurveTo(0, 0.4 * s, -3.6 * s, 0);
                    g.closePath();
                    g.endFill();
                });

                this.eyeAttackTexture = bakeEye((g, s) => {
                    const aftX = -3.8 * s, aftY = -1.8 * s;
                    const fwdX = 4.0 * s, fwdY = 0.8 * s;
                    g.beginFill(0xffffff);
                    g.moveTo(aftX, aftY);
                    g.lineTo(fwdX, fwdY);
                    g.quadraticCurveTo(2.2 * s, 4.4 * s, -0.8 * s, 4.6 * s);
                    g.quadraticCurveTo(-4.2 * s, 3.4 * s, aftX, aftY);
                    g.closePath();
                    g.endFill();

                    g.lineStyle({ width: 0.8 * s, color: 0xef4444, alpha: 1, cap: capRound, join: joinRound });
                    g.moveTo(aftX + 1.0 * s, aftY + 0.8 * s); g.lineTo(-0.6 * s, 1.4 * s);
                    g.moveTo(fwdX - 1.0 * s, fwdY + 0.8 * s); g.lineTo(0.8 * s, 1.4 * s);
                    g.moveTo(-0.4 * s, 3.8 * s); g.lineTo(-0.2 * s, 2.2 * s);
                });

                this.eyeNeutralTexture = bakeEye((g, s) => {
                    const aftX = -3.8 * s, aftY = -1.2 * s;
                    const fwdX = 3.8 * s, fwdY = -1.2 * s;
                    g.beginFill(0xffffff);
                    g.moveTo(aftX, aftY);
                    g.lineTo(fwdX, fwdY);
                    g.quadraticCurveTo(2.2 * s, 4.4 * s, -0.8 * s, 4.6 * s);
                    g.quadraticCurveTo(-4.2 * s, 3.4 * s, aftX, aftY);
                    g.closePath();
                    g.endFill();
                });

                this.eyeRmbLeftTexture = bakeEye((g, s) => {
                    const aftX = -3.8 * s, aftY = -1.6 * s;
                    const fwdX = 3.8 * s, fwdY = -0.6 * s;
                    g.beginFill(0xffffff);
                    g.moveTo(aftX, aftY);
                    g.quadraticCurveTo(0, -2.2 * s, fwdX, fwdY);
                    g.quadraticCurveTo(2.2 * s, 4.4 * s, -0.8 * s, 4.6 * s);
                    g.quadraticCurveTo(-4.2 * s, 3.4 * s, aftX, aftY);
                    g.closePath();
                    g.endFill();
                });

                this.eyeRmbRightTexture = bakeEye((g, s) => {
                    const aftX = -3.8 * s, aftY = -1.6 * s;
                    const fwdX = 3.8 * s, fwdY = 0.6 * s;
                    g.beginFill(0xffffff);
                    g.moveTo(aftX, aftY);
                    g.lineTo(fwdX, fwdY);
                    g.quadraticCurveTo(2.2 * s, 4.4 * s, -0.8 * s, 4.6 * s);
                    g.quadraticCurveTo(-4.2 * s, 3.4 * s, aftX, aftY);
                    g.closePath();
                    g.endFill();
                });

                this.eyeCryTexture = bakeEye((g, s) => {
                    const aftX = -3.6 * s, aftY = 0.8 * s;
                    const fwdX = 3.6 * s, fwdY = 0.8 * s;
                    g.beginFill(0xffffff);
                    g.moveTo(aftX, aftY);
                    g.quadraticCurveTo(0, -1.8 * s, fwdX, fwdY);
                    g.quadraticCurveTo(0, 3.8 * s, aftX, aftY);
                    g.closePath();
                    g.endFill();
                });

                this.eyeBlinkTexture = bakeEye((g, s) => {
                    g.lineStyle({ width: 1.8 * s, color: 0x0f172a, alpha: 1, cap: capRound, join: joinRound });
                    g.moveTo(-3.4 * s, 0);
                    g.quadraticCurveTo(0, 0.5 * s, 3.4 * s, 0);
                });

                // Concept-art hook: diegetic dash telegraph eye variants (4x supersampled)
                // Forward dash climax: full-height rounded rect sclera scaled along X by eyeSX so it never double-shrinks
                this.eyeTelegraphFwdTexture = bakeEye((g, s) => {
                    g.beginFill(0xffffff);
                    g.drawRoundedRect(-3.6 * s, -3.6 * s, 7.2 * s, 7.2 * s, 1.2 * s);
                    g.endFill();
                });

                // Reverse dash climax: widened startled eye slightly arched upward
                this.eyeTelegraphRevTexture = bakeEye((g, s) => {
                    g.beginFill(0xffffff);
                    g.moveTo(-3.9 * s, 2.2 * s);
                    g.quadraticCurveTo(-3.8 * s, -3.9 * s, 0, -4.1 * s);
                    g.quadraticCurveTo(3.8 * s, -3.9 * s, 3.9 * s, 2.2 * s);
                    g.quadraticCurveTo(0, 3.3 * s, -3.9 * s, 2.2 * s);
                    g.closePath();
                    g.endFill();
                });

                // Sideways dash climax: focused round sclera paired with flat horizontal brow
                this.eyeTelegraphSideTexture = bakeEye((g, s) => {
                    g.beginFill(0xffffff);
                    g.drawEllipse(0, 0, 3.7 * s, 3.35 * s);
                    g.endFill();
                });

                // 7. NPC Dash Direction Arrow Textures (2x supersampled)
                const bakeDashArrow = (isRev) => bake(56, 36, 4, 18, 2, (g) => {
                    g.lineStyle({ width: 1.3, color: 0x0f172a, alpha: 1, cap: capRound, join: joinRound });
                    g.beginFill(0xffffff);
                    if (isRev) {
                        g.moveTo(4, 0);
                        g.lineTo(12, -5.5); g.lineTo(12, -2.2); g.lineTo(19, -2.2);
                        g.lineTo(19, 2.2); g.lineTo(12, 2.2); g.lineTo(12, 5.5);
                    } else {
                        g.moveTo(19, 0);
                        g.lineTo(11, -5.5); g.lineTo(11, -2.2); g.lineTo(4, -2.2);
                        g.lineTo(4, 2.2); g.lineTo(11, 2.2); g.lineTo(11, 5.5);
                    }
                    g.closePath();
                    g.endFill();
                }, undefined);
                this.dashFwdTexture = bakeDashArrow(false);
                this.dashRevTexture = bakeDashArrow(true);

                // 8. Faction Blowholes (4x supersampled)
                this.roboBlowholeTexture = bake(32, 24, 16, 12, 1, (g) => {
                    g.beginFill(0xcbd5e1);
                    g.drawEllipse(0, 0, 10.4, 6.5);
                    g.endFill();
                    g.beginFill(0x09090b);
                    g.drawEllipse(0, 0, 8.0, 5.0);
                    g.endFill();
                    g.lineStyle({ width: 2.0, color: 0x38bdf8, alpha: 1 });
                    g.drawEllipse(0, 0, 10.4, 6.5);
                }, undefined);

                this.zombieBlowholeTexture = bake(32, 24, 16, 12, 1, (g) => {
                    g.beginFill(0x052e16);
                    g.drawEllipse(0, 0, 10.0, 6.25);
                    g.endFill();
                    g.beginFill(0x021c0c);
                    g.drawEllipse(0, 0, 6.8, 4.25);
                    g.endFill();
                    g.beginFill(0xa3e635);
                    g.drawCircle(4.0, 0, 3.0);
                    g.endFill();
                }, undefined);

                // 9. Faction Eyes (4x supersampled)
                this.roboEyeLensTexture = bakeEye((g, s) => {
                    g.lineStyle({ width: 1.1 * s, color: 0x18181b, alpha: 1 });
                    g.beginFill(0xffffff);
                    g.drawCircle(0, 0, 4.2 * s);
                    g.endFill();
                });

                const bakeZombieEye = (withScratch) => bakeEye((g, s) => {
                    g.beginFill(0x0f172a);
                    g.drawCircle(0, 0, 2.2 * s);
                    g.endFill();
                    g.lineStyle({ width: 1.3 * s, color: 0x1e293b, alpha: 1, cap: capRound, join: joinRound });
                    g.moveTo(-2.2 * s, -2.5 * s);
                    g.lineTo(2.2 * s, 1.8 * s);
                    if (withScratch) {
                        g.lineStyle({ width: 1.4 * s, color: 0xdc2626, alpha: 1, cap: capRound, join: joinRound });
                        g.moveTo(3.5 * s, -3.0 * s);
                        g.lineTo(-3.5 * s, 3.0 * s);
                    }
                });
                this.zombieEyeDotTexture = bakeZombieEye(false);
                this.zombieEyeScratchTexture = bakeZombieEye(true);

                // 10. Robo Tusk, Docked/Empty Harpoon & 6 Zombie Bone Tusks (2x supersampled)
                this.roboTuskTexture = bake(256, 64, 24, 32, 2, (g) => {
                    const len = 96;
                    const halfW = 13.26;
                    g.lineStyle({ width: 2.2, color: 0x1e293b, alpha: 1, join: joinMiter });
                    g.beginFill(0x9ca3af);
                    g.moveTo(0, halfW); g.lineTo(len, 1.5); g.lineTo(len, 0); g.lineTo(len, -1.5); g.lineTo(0, -halfW);
                    g.closePath();
                    g.endFill();

                    g.lineStyle({ width: 2.0, color: 0x334155, alpha: 1 });
                    g.moveTo(0, halfW); g.lineTo(len, 0);
                    g.moveTo(0, -halfW); g.lineTo(len, 0);

                    const toothH = halfW * 0.96, toothW = len * 0.12;
                    const ratios = [0.22, 0.42, 0.62, 0.80];
                    for (let ti = 0; ti < ratios.length; ti++) {
                        const r = ratios[ti], bx = len * r, bw = halfW * (1 - r * 0.45);
                        for (let s = -1; s <= 1; s += 2) {
                            g.lineStyle({ width: 1.4, color: 0x0f172a, alpha: 1 });
                            g.beginFill(0x64748b);
                            g.moveTo(bx, bw * s);
                            g.lineTo(bx - toothW * 0.2, (bw + toothH) * s);
                            g.lineTo(bx - toothW, bw * s);
                            g.closePath();
                            g.endFill();
                        }
                    }

                    for (let si = 1; si <= 4; si++) {
                        const sr = si / 5, sxPos = len * sr, cw = halfW * (1 - sr * 0.5);
                        g.lineStyle({ width: 1.5, color: 0x475569, alpha: 1 });
                        g.moveTo(sxPos, cw); g.lineTo(sxPos, -cw);
                        g.lineStyle(0);
                        g.beginFill(0x38bdf8);
                        g.drawCircle(sxPos, 0, 1.8);
                        g.endFill();
                    }

                    const wSpan = halfW * 1.30, wBack = len * 0.08;
                    g.lineStyle({ width: 1.4, color: 0x0f172a, alpha: 1 });
                    g.beginFill(0x475569);
                    for (let s = -1; s <= 1; s += 2) {
                        g.moveTo(len, 0); g.lineTo(len - wBack, wSpan * s); g.lineTo(len - wBack * 0.5, 0);
                        g.closePath();
                    }
                    g.endFill();

                    const aLen = halfW * 1.5;
                    for (let s = -1; s <= 1; s += 2) {
                        const ay = halfW * 0.84 * s, aty = ay + aLen * s, atx = -aLen * 0.4;
                        g.lineStyle({ width: 1.5, color: 0x1e293b, alpha: 1 });
                        g.moveTo(0, ay); g.lineTo(atx, aty);
                        g.lineStyle(0);
                        g.beginFill(0x0284c7);
                        g.drawCircle(atx, aty, 2.0);
                        g.endFill();
                    }
                });

                this.harpoonDockedTexture = bake(160, 64, 20, 32, 2, (g) => {
                    g.lineStyle({ width: 1.2, color: 0x1e293b, alpha: 1 });
                    g.beginFill(0x334155);
                    g.drawRect(-4, -5.5, 8, 11);
                    g.endFill();

                    g.lineStyle({ width: 2.0, color: 0xcda269, alpha: 1 });
                    g.drawCircle(-2, 0, 3.5);

                    g.lineStyle(0);
                    g.beginFill(0x8c5028);
                    g.drawRect(4, -2.6, 25, 5.2);
                    g.endFill();

                    g.beginFill(0xffffff, 0.12);
                    g.drawRect(4, -2.6, 25, 1.8);
                    g.endFill();

                    const wrapX = [8, 13, 18, 23, 28];
                    for (let wi = 0; wi < wrapX.length; wi++) {
                        g.beginFill(0x331c0d);
                        g.drawRect(wrapX[wi] - 1.0, -3.2, 2.0, 6.4);
                        g.endFill();
                        g.beginFill(0xb87a4a);
                        g.drawRect(wrapX[wi] - 0.4, -3.2, 0.8, 6.4);
                        g.endFill();
                    }

                    g.beginFill(0x64748b);
                    g.drawRect(29, -1.6, 11, 3.2);
                    g.endFill();
                    g.beginFill(0x94a3b8);
                    g.drawRect(29, -1.6, 11, 1.0);
                    g.endFill();

                    g.lineStyle({ width: 1.0, color: 0x334155, alpha: 1 });
                    g.beginFill(0xcbd5e1);
                    g.moveTo(54, 0); g.lineTo(40, -2.2); g.lineTo(41, 1.8); g.lineTo(37, 11.0);
                    g.quadraticCurveTo(47, 7.5, 54, 0);
                    g.closePath();
                    g.endFill();

                    g.lineStyle({ width: 1.0, color: 0x94a3b8, alpha: 1 });
                    g.moveTo(40, 0); g.lineTo(53, 0);

                    g.lineStyle(0);
                    g.beginFill(0x475569);
                    g.moveTo(41, 1.8); g.lineTo(37, 11.0); g.lineTo(41, 5.0);
                    g.closePath();
                    g.endFill();
                });

                this.harpoonEmptyClampTexture = bake(48, 48, 24, 24, 2, (g) => {
                    g.beginFill(0x334155);
                    g.drawRect(-3, -5, 6, 10);
                    g.endFill();
                    g.lineStyle({ width: 1.8, color: 0xcda269, alpha: 1 });
                    g.drawCircle(-2, 0, 2.5);
                });

                this.zombieTuskTextures = [];
                for (let zs = 0; zs < 6; zs++) {
                    this.zombieTuskTextures.push(bake(256, 64, 24, 32, 2, (g) => {
                        _drawZombieTuskVector(g, 96, 12, zs);
                    }));
                }

                // 11. Organic & Zombie Hats (2x supersampled around local head offset)
                const bakeHat = (hType, isZ) => bake(128, 128, 64, 64, 2, (g) => {
                    const refR = 28;
                    if (hType === 1) {
                        g.lineStyle({ width: 1.6, color: isZ ? 0x451a03 : 0x854d0e, alpha: 1, cap: capRound, join: joinRound });
                        g.beginFill(isZ ? 0x713f12 : 0xfacc15);
                        g.moveTo(-6, -11); g.lineTo(5, -13); g.lineTo(1, -5);
                        g.lineTo(isZ ? 5 : 7, 0); g.lineTo(1, 5); g.lineTo(5, 13); g.lineTo(-6, 11);
                        g.closePath();
                        g.endFill();
                        if (isZ) {
                            g.lineStyle(0);
                            g.beginFill(0x450a0a);
                            g.drawCircle(-2, 0, 2.0);
                            g.drawCircle(3, -4, 1.5);
                            g.endFill();
                        }
                    } else if (hType === 2) {
                        g.lineStyle({ width: 1.6, color: isZ ? 0x78350f : 0xfacc15, alpha: 1, cap: capRound, join: joinRound });
                        g.beginFill(isZ ? 0x09090b : 0x1e293b);
                        g.moveTo(8, 0); g.lineTo(-7, -16); g.lineTo(-3, 0); g.lineTo(-7, 16);
                        g.closePath();
                        g.endFill();
                        if (isZ) {
                            g.lineStyle({ width: 1.4, color: 0x450a0a, alpha: 1 });
                            g.moveTo(-2, -6); g.lineTo(4, -2);
                        }
                    } else if (hType === 3) {
                        g.lineStyle({ width: 3.8, color: isZ ? 0x7f1d1d : 0xef4444, alpha: 1, cap: capRound });
                        g.moveTo(2, -refR * 0.82); g.lineTo(2, refR * 0.82);
                        if (isZ) {
                            g.lineStyle({ width: 1.6, color: 0x450a0a, alpha: 1 });
                            g.moveTo(2, -refR * 0.82); g.lineTo(-4, -refR * 0.95);
                            g.moveTo(2, refR * 0.82); g.lineTo(-4, refR * 0.95);
                        }
                    } else if (hType === 4) {
                        const strokeCol = isZ ? 0x44403c : 0x334155;
                        const fillCol = isZ ? 0x78716c : 0xe2e8f0;
                        for (let s = -1; s <= 1; s += 2) {
                            g.lineStyle({ width: 1.5, color: strokeCol, alpha: 1, cap: capRound, join: joinRound });
                            g.beginFill(fillCol);
                            g.moveTo(0, s * 8);
                            g.quadraticCurveTo(-4, s * 19, 6, s * 22);
                            g.quadraticCurveTo(2, s * 14, -4, s * 8);
                            g.closePath();
                            g.endFill();
                            if (isZ) {
                                g.lineStyle({ width: 1.1, color: 0x450a0a, alpha: 1 });
                                g.moveTo(0, s * 12); g.lineTo(3, s * 16);
                            }
                        }
                    }
                });
                this.hatTextures = [null, bakeHat(1, false), bakeHat(2, false), bakeHat(3, false), bakeHat(4, false)];
                this.hatZombieTextures = [null, bakeHat(1, true), bakeHat(2, true), bakeHat(3, true), bakeHat(4, true)];

                // 12. Robo Head Grilles (White theme-tintable fill + Dark frame, styles 0..3)
                this.roboHeadFillTextures = [];
                this.roboHeadFrameTextures = [];
                const refR0 = 28;
                for (let st = 0; st < 4; st++) {
                    const fillTex = bake(128, 128, 64, 64, 2, (g) => {
                        if (st === 0) {
                            const gDist = refR0 * 0.54, gHalfW = refR0 * 0.44, gThick = refR0 * 0.18;
                            g.beginFill(0xffffff);
                            g.drawRect(gDist - gThick / 2, -gHalfW, gThick, gHalfW * 2);
                            g.endFill();
                        } else if (st === 2) {
                            const gTopX = refR0 * 0.66, gBotX = refR0 * 0.34, gHalfW = refR0 * 0.42;
                            g.beginFill(0xffffff);
                            g.moveTo(gTopX, -gHalfW); g.lineTo(gTopX, gHalfW); g.lineTo(gBotX, 0);
                            g.closePath();
                            g.endFill();
                        } else if (st === 3) {
                            const gBaseX = refR0 * 0.44, gHalfW = refR0 * 0.42, gArch = refR0 * 0.28;
                            g.beginFill(0xffffff);
                            g.moveTo(gBaseX, -gHalfW); g.quadraticCurveTo(gBaseX + gArch, 0, gBaseX, gHalfW);
                            g.closePath();
                            g.endFill();
                        }
                    });

                    const frameTex = bake(128, 128, 64, 64, 2, (g) => {
                        if (st === 0) {
                            const gDist = refR0 * 0.54, gHalfW = refR0 * 0.44, gThick = refR0 * 0.18;
                            g.lineStyle({ width: 1.6, color: 0x18181b, alpha: 1 });
                            g.drawRect(gDist - gThick / 2, -gHalfW, gThick, gHalfW * 2);
                            g.lineStyle({ width: 1.8, color: 0x52525b, alpha: 1, cap: capRound });
                            for (let sg = -1; sg <= 1; sg++) {
                                const sy = sg * (gHalfW * 0.5);
                                g.moveTo(gDist - gThick / 2, sy); g.lineTo(gDist + gThick / 2, sy);
                            }
                            for (let side = -1; side <= 1; side += 2) {
                                g.moveTo(refR0 * 0.44, refR0 * 0.14 * side);
                                g.quadraticCurveTo(refR0 * 0.05, refR0 * 0.10 * side, -refR0 * 0.38, refR0 * 0.52 * side);
                            }
                            g.moveTo(-refR0 * 0.38, -refR0 * 0.85); g.lineTo(-refR0 * 0.38, refR0 * 0.85);
                        } else if (st === 1) {
                            g.lineStyle({ width: 1.8, color: 0x52525b, alpha: 1, cap: capRound });
                            const ratios = [0.44, 0.02, -0.36];
                            for (let idx = 0; idx < 3; idx++) {
                                const span = refR0 * (idx === 0 ? 0.68 : (idx === 1 ? 0.88 : 0.94));
                                const lx = refR0 * ratios[idx];
                                g.moveTo(lx, -span); g.lineTo(lx, span);
                            }
                        } else if (st === 2) {
                            const gTopX = refR0 * 0.66, gBotX = refR0 * 0.34, gHalfW = refR0 * 0.42;
                            g.lineStyle({ width: 1.6, color: 0x18181b, alpha: 1, join: joinRound });
                            g.moveTo(gTopX, -gHalfW); g.lineTo(gTopX, gHalfW); g.lineTo(gBotX, 0); g.closePath();
                            g.lineStyle({ width: 1.8, color: 0x52525b, alpha: 1, cap: capRound, join: joinRound });
                            const lats = [-0.45, 0, 0.45];
                            for (let l = 0; l < 3; l++) {
                                const sy = gHalfW * lats[l];
                                g.moveTo(gTopX, sy); g.lineTo(gBotX + (gTopX - gBotX) * 0.35, sy * 0.35);
                            }
                            g.moveTo(refR0 * 0.15, -refR0 * 0.68); g.lineTo(-refR0 * 0.25, -refR0 * 0.62);
                            g.lineTo(-refR0 * 0.10, 0); g.lineTo(-refR0 * 0.25, refR0 * 0.62); g.lineTo(refR0 * 0.15, refR0 * 0.68);
                        } else {
                            const gBaseX = refR0 * 0.44, gHalfW = refR0 * 0.42, gArch = refR0 * 0.28;
                            g.lineStyle({ width: 1.6, color: 0x18181b, alpha: 1, join: joinRound });
                            g.moveTo(gBaseX, -gHalfW); g.quadraticCurveTo(gBaseX + gArch, 0, gBaseX, gHalfW); g.closePath();
                            g.lineStyle({ width: 1.8, color: 0x52525b, alpha: 1, cap: capRound });
                            const lats = [-0.42, 0, 0.42];
                            for (let l = 0; l < 3; l++) {
                                const by = gHalfW * lats[l], h = gArch * (1 - lats[l] * lats[l] * 0.8) * 0.52;
                                g.moveTo(gBaseX, by); g.lineTo(gBaseX + h, by);
                            }
                            g.moveTo(refR0 * 0.05, 0); g.lineTo(-refR0 * 0.35, 0);
                            for (let side = -1; side <= 1; side += 2) {
                                g.moveTo(refR0 * 0.02, refR0 * 0.32 * side);
                                g.quadraticCurveTo(-refR0 * 0.18, refR0 * 0.22 * side, -refR0 * 0.36, refR0 * 0.48 * side);
                            }
                        }
                    });

                    this.roboHeadFillTextures.push(fillTex);
                    this.roboHeadFrameTextures.push(frameTex);
                }

                // 13. Robo Wing Mounting Bracket & Panel Seam + Under-Wing Booster Pod
                this.roboFinPanelTexture = bake(128, 64, 0, 0, 1, (g) => {
                    g.lineStyle({ width: 1.2, color: 0x18181b, alpha: 1 });
                    g.moveTo(sx, sy);
                    g.quadraticCurveTo((leadCtrlX + trailCtrlX) * 0.5, (leadCtrlY + trailCtrlY) * 0.5, tipX, tipY);

                    const mx = sx + finLen * 0.44, my = sy + finLen * 0.08, bw = finLen * 0.22 * 0.6;
                    g.lineStyle({ width: 1.0, color: 0x18181b, alpha: 1 });
                    g.beginFill(0x334155);
                    g.drawRect(mx - bw, my - bw, bw * 2, bw * 2);
                    g.endFill();

                    g.lineStyle(0);
                    g.beginFill(0x38bdf8);
                    g.drawCircle(mx - bw * 0.5, my, 1.3);
                    g.drawCircle(mx + bw * 0.5, my, 1.3);
                    g.endFill();
                });

                this.roboBoosterPodTexture = bake(96, 64, 48, 32, 2, (g) => {
                    const bLen = 22, bW = 5.5;
                    const pf = -bLen * 0.35, pr = bLen * 0.45, nz = pr + bLen * 0.16;
                    g.lineStyle({ width: 1.3, color: 0x18181b, alpha: 1, join: joinRound });
                    g.beginFill(0x27272a);
                    g.moveTo(pf, bW); g.lineTo(pr, bW * 1.15); g.lineTo(pr, -bW * 1.15); g.lineTo(pf, -bW);
                    g.closePath();
                    g.endFill();

                    g.beginFill(0x3f3f46);
                    g.moveTo(pr, bW * 1.15); g.lineTo(nz, bW * 1.45); g.lineTo(nz, -bW * 1.45); g.lineTo(pr, -bW * 1.15);
                    g.closePath();
                    g.endFill();

                    g.lineStyle({ width: 1.5, color: 0x38bdf8, alpha: 1 });
                    g.moveTo(nz, bW); g.lineTo(nz, -bW);
                });

                // 14. Dodgeball Jersey Numbers 1..6 + 5-Point Cartoon Dazed Star + Harpoon Badges
                this.jerseyNumTextures = [null];
                for (let j = 1; j <= 6; j++) {
                    this.jerseyNumTextures.push(bake(64, 64, 32, 32, 1, (g) => {
                        _drawJerseyDigit(g, j, 11.5, 0x000000);
                        _drawJerseyDigit(g, j, 5.5, 0xffffff);
                    }));
                }

                this.cartoonStarTexture = bake(64, 64, 32, 32, 2, (g) => {
                    const outerR = 11, innerR = 4.6, spikes = 5;
                    const asym = [1.08, 0.94, 1.04, 0.96, 1.02];
                    g.lineStyle({ width: 1.54, color: 0xeab308, alpha: 1, cap: capRound, join: joinRound });
                    g.beginFill(0xfff000);
                    for (let i = 0; i < spikes * 2; i++) {
                        const r = (i % 2 === 0) ? (outerR * asym[Math.floor(i / 2)]) : (innerR * 0.92);
                        const a = (i * Math.PI) / spikes - Math.PI / 2;
                        if (i === 0) g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
                        else g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
                    }
                    g.closePath();
                    g.endFill();

                    g.lineStyle({ width: 1.1, color: 0xfde047, alpha: 1, cap: capRound });
                    const ar = innerR * 0.55;
                    g.moveTo(Math.cos(-0.8) * ar, Math.sin(-0.8) * ar);
                    g.arc(0, 0, ar, -0.8, 1.4);
                });

                const bakeBadge = (isShoot) => bake(160, 32, 0, 0, 2, (g) => {
                    g.lineStyle({ width: 1.1, color: isShoot ? 0x38bdf8 : 0xf59e0b, alpha: 1 });
                    g.beginFill(isShoot ? 0x083344 : 0x451a03, 0.85);
                    g.drawRoundedRect(1, 1, 78, 14, 3);
                    g.endFill();
                    _drawVectorText(
                        g,
                        isShoot ? 'MODE: SHOOT' : 'MODE: BOOST',
                        40, 8, 3.6, 5.8, 1.6, 1.15,
                        isShoot ? 0xe0f2fe : 0xfef3c7
                    );
                });
                this.harpoonModeShootTex = bakeBadge(true);
                this.harpoonModeBoostTex = bakeBadge(false);

                // 15. Soft Additive Glow Disc (pure pixel buffer)
                this.glowDiscTexture = pu.createRadialTexture(64, [
                    [0.03, 255, 255, 255, 1.0],
                    [0.35, 255, 255, 255, 0.55],
                    [0.94, 255, 255, 255, 0.0]
                ]);
            } catch (e) {
                // Graceful headless fallback when Pixi Graphics/Buffer isn't available
            }
        }
        }
        Cls.prototype._bakeSharedTextures = _TexExt.prototype._bakeSharedTextures;
    }
    if (typeof module === 'object' && module.exports) module.exports = attach;
    else if (root.PixiWhaleMeshRenderer) attach(root.PixiWhaleMeshRenderer);
    else root._attachPixiWhaleTextures = attach;
}(typeof self !== 'undefined' ? self : this));
