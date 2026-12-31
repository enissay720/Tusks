/**
 * js/pixi/pixi_whale_details.js
 * Native WebGL faction plates, Mothership wings/face/antenna, Zombie anatomy/viscera,
 * Dodgeball jerseys, cosmetics (hats/capes/scars/decals), stump gibs, and 3-tier tusk decals.
 */
(function (root) {
    'use strict';

    const MAX_SPINE_NODES = 48;
    const _jLeftPts = Array.from({ length: 16 }, () => ({ x: 0, y: 0, nx: 0, ny: 0, tx: 0, ty: 0, r: 0 }));
    const _jRightPts = Array.from({ length: 16 }, () => ({ x: 0, y: 0, nx: 0, ny: 0, tx: 0, ty: 0, r: 0 }));
    const _jMidPts = Array.from({ length: 16 }, () => ({ x: 0, y: 0 }));
    const _jTangs = Array.from({ length: 16 }, () => ({ tx: 0, ty: 0, nx: 0, ny: 0 }));
    const _jArmR1 = { x: 0, y: 0 }, _jArmR2 = { x: 0, y: 0 };
    const _jArmL1 = { x: 0, y: 0 }, _jArmL2 = { x: 0, y: 0 };
    const _inLoveHeartPoly = [];

    // Static Tusk Splatter Lookup (mirrors tuskRenderer.js for 100% WebGL parity without globals leakage)
    const _DECAL_RIDGES = [
        { u: 7 / 8, tier: 1 }, { u: 6 / 8, tier: 2 }, { u: 5 / 8, tier: 2 },
        { u: 4 / 8, tier: 3 }, { u: 3 / 8, tier: 3 }, { u: 2 / 8, tier: 3 }
    ];
    const _DECAL_BLOOMS = [
        { nx: 0.96, ny: -0.04, baseR: 2.6, tier: 1, lobes: [{ dx: -1.6, dy: -0.7, r: 1.1 }, { dx: -2.0, dy: 0.5, r: 1.2 }] },
        { nx: 0.93, ny: 0.22, baseR: 2.4, tier: 1, lobes: [{ dx: -1.9, dy: -0.6, r: 1.0 }, { dx: -1.3, dy: 1.1, r: 1.1 }] },
        { nx: 0.89, ny: -0.28, baseR: 2.7, tier: 1, lobes: [{ dx: -2.3, dy: 0.7, r: 1.2 }, { dx: -1.6, dy: -1.0, r: 1.1 }] },
        { nx: 0.85, ny: 0.12, baseR: 2.3, tier: 1, lobes: [{ dx: -1.9, dy: -0.8, r: 1.1 }, { dx: -1.4, dy: 1.0, r: 0.9 }] },
        { nx: 0.79, ny: 0.32, baseR: 3.0, tier: 2, lobes: [{ dx: -2.5, dy: -1.1, r: 1.3 }, { dx: -2.1, dy: 1.2, r: 1.2 }, { dx: 1.3, dy: 0.6, r: 1.0 }] },
        { nx: 0.73, ny: -0.24, baseR: 2.9, tier: 2, lobes: [{ dx: -2.7, dy: 0.8, r: 1.4 }, { dx: -1.8, dy: -1.2, r: 1.2 }] },
        { nx: 0.67, ny: 0.18, baseR: 2.8, tier: 2, lobes: [{ dx: -2.3, dy: -0.9, r: 1.2 }, { dx: -1.7, dy: 1.1, r: 1.1 }] },
        { nx: 0.60, ny: -0.35, baseR: 2.6, tier: 2, lobes: [{ dx: -2.1, dy: 1.0, r: 1.1 }, { dx: -1.5, dy: -1.1, r: 1.0 }] },
        { nx: 0.50, ny: 0.25, baseR: 3.2, tier: 3, lobes: [{ dx: -2.8, dy: -1.2, r: 1.5 }, { dx: -2.3, dy: 1.3, r: 1.3 }] },
        { nx: 0.42, ny: -0.20, baseR: 2.9, tier: 3, lobes: [{ dx: -2.5, dy: 1.0, r: 1.3 }, { dx: -1.7, dy: -1.3, r: 1.1 }] },
        { nx: 0.33, ny: 0.15, baseR: 2.7, tier: 3, lobes: [{ dx: -2.2, dy: -1.0, r: 1.2 }, { dx: -1.6, dy: 1.1, r: 1.1 }] },
        { nx: 0.25, ny: -0.12, baseR: 2.4, tier: 3, lobes: [{ dx: -1.9, dy: 0.8, r: 1.0 }, { dx: 1.0, dy: -0.5, r: 0.8 }] }
    ];

    // 6 distinct per-segment Squid Ink splotch variations (normalized by segment radius r: [along, lat, rad, isSat])
    const _INK_SPLOTCH_VARIANTS = [
        // 0: Splatter Crown (central blob + 4 radiating arms + satellites)
        [
            [0.02, 0.00, 0.62, 0], [0.42, -0.34, 0.32, 0], [-0.40, 0.38, 0.30, 0],
            [0.24, 0.48, 0.26, 0], [-0.36, -0.44, 0.24, 0], [0.68, -0.18, 0.14, 1], [-0.62, 0.22, 0.15, 1]
        ],
        // 1: Diagonal Slash Splat
        [
            [0.00, 0.02, 0.44, 0], [0.34, -0.28, 0.36, 0], [-0.34, 0.30, 0.36, 0],
            [0.58, -0.52, 0.22, 0], [-0.56, 0.50, 0.24, 0], [0.22, 0.34, 0.15, 1], [-0.26, -0.38, 0.14, 1]
        ],
        // 2: Asymmetric Flank Clump & Trailing Drips
        [
            [0.05, 0.34, 0.56, 0], [0.38, 0.18, 0.34, 0], [-0.32, 0.42, 0.32, 0],
            [-0.10, -0.12, 0.26, 0], [-0.62, 0.28, 0.18, 1], [-0.74, 0.05, 0.13, 1], [0.50, 0.46, 0.15, 1]
        ],
        // 3: Scattered Buckshot Spots
        [
            [0.28, -0.26, 0.34, 0], [-0.26, 0.30, 0.36, 0], [0.10, 0.36, 0.28, 0],
            [-0.36, -0.24, 0.26, 0], [0.54, 0.10, 0.22, 1], [-0.58, -0.02, 0.17, 1], [0.00, -0.52, 0.16, 1]
        ],
        // 4: Amoeba Splash Puddle
        [
            [0.00, 0.00, 0.58, 0], [0.36, 0.24, 0.36, 0], [0.36, -0.24, 0.34, 0],
            [-0.38, 0.18, 0.34, 0], [-0.32, -0.30, 0.32, 0], [0.04, 0.52, 0.22, 1], [-0.08, -0.54, 0.20, 1]
        ],
        // 5: Twin Bilobed Blotch
        [
            [0.08, 0.38, 0.46, 0], [-0.08, -0.36, 0.44, 0], [0.02, 0.00, 0.30, 0],
            [0.44, 0.28, 0.22, 0], [-0.42, -0.26, 0.22, 0], [-0.58, 0.34, 0.15, 1], [0.56, -0.34, 0.14, 1]
        ]
    ];

    const _pu = root.PixiUtils || (typeof require === 'function' ? require('./pixi_utils') : null);
    function _hexToNum(col, def = 0xef4444) {
        return _pu.hexToNumber(col, def);
    }

    const _darkenNum = _pu.adjustHexColor;
    const _mixNum = _pu.mixHexColor;

    function _setVec3FromHex(vec, hexNum) {
        _pu.hexNumToRgbNormalizedInto(hexNum, vec);
    }

    function _drawRotRect(gfx, cx, cy, cos, sin, x0, y0, x1, y1) {
        gfx.moveTo(cx + x0 * cos - y0 * sin, cy + x0 * sin + y0 * cos);
        gfx.lineTo(cx + x1 * cos - y0 * sin, cy + x1 * sin + y0 * cos);
        gfx.lineTo(cx + x1 * cos - y1 * sin, cy + x1 * sin + y1 * cos);
        gfx.lineTo(cx + x0 * cos - y1 * sin, cy + x0 * sin + y1 * cos);
        gfx.closePath();
    }

    function _drawBandedBoneGfx(gfx, sx, sy, angle, length, width) {
        const cos = Math.cos(angle), sin = Math.sin(angle);
        const hw = width * 0.5;
        gfx.lineStyle(1.4, 0x473e37, 1.0);
        gfx.beginFill(0xb5aba1, 1.0);
        _drawRotRect(gfx, sx, sy, cos, sin, 0, -hw, length, hw);
        gfx.endFill();

        const rings = Math.max(2, Math.floor(length / 5.5));
        gfx.lineStyle(1.1, 0x6e6259, 1.0);
        for (let r = 1; r < rings; r++) {
            const rx = (r / rings) * length;
            gfx.moveTo(sx + rx * cos - (-width * 0.48) * sin, sy + rx * sin + (-width * 0.48) * cos);
            gfx.lineTo(sx + rx * cos - (width * 0.48) * sin, sy + rx * sin + (width * 0.48) * cos);
        }
    }

    function _drawWoundGibsGfx(gfx, gib, woundX, woundY, outAngle, radius, baseHex) {
        if (!gib) return;
        const fx = Math.cos(outAngle), fy = Math.sin(outAngle);
        const nx = -fy, ny = fx;
        const t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.004;

        if (gib.isZombie) {
            gfx.lineStyle(1.4, 0x4c0519, 1.0);
            gfx.beginFill(0x881337, 1.0);
            gfx.drawCircle(woundX, woundY, radius * 0.65);
            gfx.endFill();
            gfx.lineStyle(0);
            gfx.beginFill(0xbe185d, 1.0);
            gfx.drawCircle(woundX, woundY, radius * 0.42);
            gfx.endFill();

            const spineL = gib.spineLength || (radius * 1.35);
            const ribCount = gib.ribCount || 3;
            const vertW = Math.max(5.5, radius * 0.32);
            const hw = vertW * 0.5;
            gfx.lineStyle(1.3, 0x334155, 1.0);
            gfx.beginFill(0x94a3b8, 1.0);
            _drawRotRect(gfx, woundX, woundY, fx, fy, 0, -hw, spineL, hw);
            gfx.endFill();

            const segs = Math.max(3, Math.floor(spineL / 5.5));
            gfx.lineStyle(1.1, 0x475569, 1.0);
            for (let s = 1; s < segs; s++) {
                const sx = (s / segs) * spineL;
                gfx.moveTo(woundX + sx * fx - (-vertW * 0.48) * fy, woundY + sx * fy + (-vertW * 0.48) * fx);
                gfx.lineTo(woundX + sx * fx - (vertW * 0.48) * fy, woundY + sx * fy + (vertW * 0.48) * fx);
            }
            gfx.lineStyle(1.5, 0xcbd5e1, 1.0);
            for (let r = 1; r <= ribCount; r++) {
                const rx = (r / (ribCount + 1)) * spineL;
                const ribLen = (radius * 0.5) * (1.0 - (r / (ribCount + 1)) * 0.35);
                for (let side = -1; side <= 1; side += 2) {
                    const y0 = vertW * 0.4 * side;
                    const y1 = (vertW * 0.4 + ribLen) * side;
                    const x1 = rx - ribLen * 0.4;
                    gfx.moveTo(woundX + rx * fx - y0 * fy, woundY + rx * fy + y0 * fx);
                    gfx.lineTo(woundX + x1 * fx - y1 * fy, woundY + x1 * fy + y1 * fx);
                }
            }
            const gutLoops = gib.gutLoops || [];
            for (let li = 0; li < gutLoops.length; li++) {
                const loop = gutLoops[li];
                const bx = woundX + nx * (radius * loop.offsetRatio);
                const by = woundY + ny * (radius * loop.offsetRatio);
                const wag = Math.sin(t * 1.8 + loop.phase) * 3.5;
                const c1x = bx + fx * (loop.len * 0.35) + nx * (loop.curl + wag);
                const c1y = by + fy * (loop.len * 0.35) + ny * (loop.curl + wag);
                const c2x = bx + fx * (loop.len * 0.75) + nx * (loop.curl2 - wag * 0.7);
                const c2y = by + fy * (loop.len * 0.75) + ny * (loop.curl2 - wag * 0.7);
                const tipX = bx + fx * loop.len + nx * wag;
                const tipY = by + fy * loop.len + ny * wag;
                gfx.lineStyle(loop.thickness + 1.6, 0xbe185d, 1.0);
                gfx.moveTo(bx, by); gfx.bezierCurveTo(c1x, c1y, c2x, c2y, tipX, tipY);
                gfx.lineStyle(loop.thickness, 0xf472b6, 1.0);
                gfx.moveTo(bx, by); gfx.bezierCurveTo(c1x, c1y, c2x, c2y, tipX, tipY);
            }
            const droplets = gib.droplets || [];
            gfx.lineStyle(0);
            gfx.beginFill(0x991b1b, 1.0);
            for (let di = 0; di < droplets.length; di++) {
                const d = droplets[di];
                gfx.drawCircle(woundX + fx * (spineL * d.distRatio) + nx * d.lateral, woundY + fy * (spineL * d.distRatio) + ny * d.lateral, d.r);
            }
            gfx.endFill();
        } else if (!gib.isMechanical) {
            const tendrilCol = baseHex || _hexToNum(gib.tendrilColor, 0x0284c7);
            gfx.lineStyle(1.9, tendrilCol, 1.0);
            const tendrils = gib.tendrils || [];
            for (let ti = 0; ti < tendrils.length; ti++) {
                const td = tendrils[ti];
                const bx = woundX + nx * (radius * td.offsetRatio);
                const by = woundY + ny * (radius * td.offsetRatio);
                const wag = Math.sin(t + td.phase) * 2.5;
                const midX = bx + fx * (td.len * 0.5) + nx * (td.curl * 0.5 + wag);
                const midY = by + fy * (td.len * 0.5) + ny * (td.curl * 0.5 + wag);
                const tipX = bx + fx * td.len + nx * (td.curl + wag * 1.3);
                const tipY = by + fy * td.len + ny * (td.curl + wag * 1.3);
                gfx.moveTo(bx, by);
                gfx.quadraticCurveTo(midX, midY, tipX, tipY);
            }
            const v = gib.variant;
            const boneW = Math.max(5.5, radius * 0.36);
            const boneL = Math.max(13, radius * 0.78);
            if (v === 0) {
                _drawBandedBoneGfx(gfx, woundX - fx * 2, woundY - fy * 2, outAngle, boneL, boneW);
            } else if (v === 2) {
                _drawBandedBoneGfx(gfx, woundX + nx * (radius * 0.22) - fx * 2, woundY + ny * (radius * 0.22) - fy * 2, outAngle + 0.18, boneL * 0.88, boneW * 0.82);
                _drawBandedBoneGfx(gfx, woundX - nx * (radius * 0.22) - fx * 2, woundY - ny * (radius * 0.22) - fy * 2, outAngle - 0.22, boneL * 0.82, boneW * 0.82);
            } else if (v === 3) {
                _drawBandedBoneGfx(gfx, woundX - nx * (radius * 0.12) - fx * 2, woundY - ny * (radius * 0.12) - fy * 2, outAngle, boneL * 1.05, boneW * 0.9);
                _drawBandedBoneGfx(gfx, woundX + nx * (radius * 0.42) - fx * 2, woundY + ny * (radius * 0.42) - fy * 2, outAngle + 0.28, boneL * 0.58, boneW * 0.68);
            }
        } else {
            const v = gib.variant;
            const sc = gib.scale || 1.0;
            const wires = gib.wires || [];
            for (let wi = 0; wi < wires.length; wi++) {
                const w = wires[wi];
                const bx = woundX + nx * (radius * w.offsetRatio);
                const by = woundY + ny * (radius * w.offsetRatio);
                const twitch = Math.sin(t * 2.2 + w.phase) * 2.0;
                const p1x = bx + fx * (w.len * 0.45) + nx * w.kink1;
                const p1y = by + fy * (w.len * 0.45) + ny * w.kink1;
                const p2x = bx + fx * w.len + nx * (w.kink2 + twitch);
                const p2y = by + fy * w.len + ny * (w.kink2 + twitch);
                gfx.lineStyle(1.8 * Math.min(1.3, sc), _hexToNum(w.color, 0xef4444), 1.0);
                gfx.moveTo(bx, by); gfx.lineTo(p1x, p1y); gfx.lineTo(p2x, p2y);
            }
            if (v === 0) {
                const span = radius * 0.55, len = 18 * sc;
                gfx.lineStyle(2.0 * sc, 0x64748b, 1.0);
                for (let side = -1; side <= 1; side += 2) {
                    const sx = woundX + nx * span * side, sy = woundY + ny * span * side;
                    gfx.moveTo(sx, sy); gfx.lineTo(sx + fx * len, sy + fy * len);
                }
                gfx.lineStyle(1.5 * sc, 0x64748b, 1.0);
                const rs = [0.35, 0.72];
                for (let ri = 0; ri < 2; ri++) {
                    const rx = woundX + fx * (len * rs[ri]), ry = woundY + fy * (len * rs[ri]);
                    gfx.moveTo(rx - nx * span, ry - ny * span);
                    gfx.lineTo(rx + nx * span, ry + ny * span);
                }
            } else if (v === 2) {
                const bx = woundX - nx * (radius * 0.25), by = woundY - ny * (radius * 0.25);
                const gLen = 22 * sc, gW = 5.5 * sc;
                gfx.lineStyle(1.4, 0x27272a, 1.0);
                gfx.beginFill(0x71717a, 1.0);
                _drawRotRect(gfx, bx, by, fx, fy, 0, -gW * 0.5, gLen, gW * 0.5);
                _drawRotRect(gfx, bx, by, fx, fy, gLen * 0.35, gW * 0.5, gLen * 0.35 + 4 * sc, gW * 0.5 + 5 * sc);
                _drawRotRect(gfx, bx, by, fx, fy, gLen * 0.72, gW * 0.5, gLen * 0.72 + 4 * sc, gW * 0.5 + 5 * sc);
                gfx.endFill();
            } else if (v === 3) {
                const span = radius * 0.52, len = 11 * sc;
                gfx.lineStyle(2.8 * sc, 0x71717a, 1.0);
                for (let side = -1; side <= 1; side += 2) {
                    const sx = woundX + nx * span * side, sy = woundY + ny * span * side;
                    gfx.moveTo(sx, sy);
                    gfx.lineTo(sx + fx * len, sy + fy * len);
                    gfx.lineTo(sx + fx * len - nx * (5 * side * sc), sy + fy * len - ny * (5 * side * sc));
                }
            } else if (v === 4) {
                const len = 8.5 * sc;
                gfx.lineStyle(3.2 * sc, 0x71717a, 1.0);
                const offs = [-0.48, 0, 0.48];
                for (let oi = 0; oi < 3; oi++) {
                    const sx = woundX + nx * (radius * offs[oi]), sy = woundY + ny * (radius * offs[oi]);
                    gfx.moveTo(sx, sy); gfx.lineTo(sx + fx * len, sy + fy * len);
                }
            } else if (v === 5) {
                gfx.lineStyle(2.0 * sc, 0x64748b, 1.0);
                const offs = [-0.35, 0.35];
                for (let oi = 0; oi < 2; oi++) {
                    const sx = woundX + nx * (radius * offs[oi]), sy = woundY + ny * (radius * offs[oi]);
                    const midX = sx + fx * (9 * sc), midY = sy + fy * (9 * sc);
                    gfx.moveTo(sx, sy); gfx.lineTo(midX, midY);
                    gfx.lineTo(midX + fx * (6 * sc) + nx * (5 * sc), midY + fy * (6 * sc) + ny * (5 * sc));
                    gfx.moveTo(midX, midY);
                    gfx.lineTo(midX + fx * (6 * sc) - nx * (5 * sc), midY + fy * (6 * sc) - ny * (5 * sc));
                }
            }
        }
    }

    const _shadeAlphaScratch = { dorsalAlpha: 0.13, ventralAlpha: 0.12 };

    function attach(Cls) {
        class _DetailsExt {
            _syncFactionShaderUniforms(ng, ent) {
                const u = ng.bodyShader.uniforms;
                const sVar = (ent.visualVariant && ent.visualVariant.shadingVariant !== undefined) ? ent.visualVariant.shadingVariant : 0;

                if (ent.isZombie) {
                    const pal = (ent.zombieProfile && ent.zombieProfile.palette)
                        ? ent.zombieProfile.palette
                        : { dorsal: '#15803d', belly: '#166534' };
                    _setVec3FromHex(u.uDorsalColor, 0x021c0c);
                    const bellyHex = _mixNum(_hexToNum(pal.belly, 0x166534), 0x166534, 0.32);
                    _setVec3FromHex(u.uBellyColor, bellyHex);
                    _setVec3FromHex(u.uHighlightColor, 0xd9f99d);
                    u.uHighlightAlphas[0] = 0.16;
                    u.uHighlightAlphas[1] = 0.24;
                    u.uHighlightAlphas[2] = 0.32;
                    u.uDorsalAlpha = 0.22;
                    u.uVentralAlpha = 0.78;
                    _setVec3FromHex(u.uTailDarkenColor, 0x021c0c);
                    u.uTailDarkenAlpha = 0.38;
                    _shadeAlphaScratch.dorsalAlpha = 0.22;
                    _shadeAlphaScratch.ventralAlpha = 0.32;
                    return _shadeAlphaScratch;
                }

                if (ent.isRobo || ent.isMothership) {
                    const smooth = (typeof mechSmoothShadingEnabled !== 'undefined' && mechSmoothShadingEnabled);
                    _setVec3FromHex(u.uDorsalColor, smooth ? 0xcbd5e1 : 0xffffff);
                    _setVec3FromHex(u.uBellyColor, smooth ? 0x475569 : 0x18181b);
                    _setVec3FromHex(u.uHighlightColor, 0xffffff);
                    u.uHighlightAlphas[0] = 0.16;
                    u.uHighlightAlphas[1] = 0.24;
                    u.uHighlightAlphas[2] = 0.38;
                    const da = smooth ? 0.32 : 0.16;
                    const va = smooth ? 0.36 : 0.20;
                    u.uDorsalAlpha = da;
                    u.uVentralAlpha = va;
                    _setVec3FromHex(u.uTailDarkenColor, 0x0f172a);
                    u.uTailDarkenAlpha = 0.38;
                    _shadeAlphaScratch.dorsalAlpha = da;
                    _shadeAlphaScratch.ventralAlpha = va;
                    return _shadeAlphaScratch;
                }

                const da = (sVar === 1 ? 0.17 : (sVar === 2 ? 0.10 : (sVar === 3 ? 0.14 : 0.13)));
                const va = (sVar === 1 ? 0.09 : (sVar === 2 ? 0.16 : (sVar === 3 ? 0.14 : 0.12)));
                _setVec3FromHex(u.uDorsalColor, 0x0f172a);
                _setVec3FromHex(u.uBellyColor, 0xffffff);
                _setVec3FromHex(u.uHighlightColor, 0xffffff);
                u.uHighlightAlphas[0] = 0.14;
                u.uHighlightAlphas[1] = 0.22;
                u.uHighlightAlphas[2] = 0.34;
                u.uDorsalAlpha = da;
                u.uVentralAlpha = va;
                u.uTailDarkenAlpha = 0.0;
                _shadeAlphaScratch.dorsalAlpha = da;
                _shadeAlphaScratch.ventralAlpha = va;
                return _shadeAlphaScratch;
            }

            _syncBodyDetails(ng, ent, workNodes, tangents, leftBorder, rightBorder, count, tintNum) {
                const gfx = ng.bodyFxGfx;
                if (!gfx) return;
                const hasLaceration = (ent.damagedCutIndex !== null && ent.damagedCutIndex !== undefined && ent.damagedCutIndex < count);
                const hasStump = (!ent._isRagdollPiece && ent.isHealing === 1 && count >= 2)
                    || (ent._isRagdollPiece && !(ent.hasHead && ent.hasTail) && count >= 1 && Boolean(ent.gibProfile || ent.backGibProfile));
                const hasInk = Boolean(ent._hasActiveInk && ent.inkedSegments && ent.inkedSegments.length > 0);
                const hasRubyDecal = Boolean(ent._hasActiveRubyDecal && ent.rubyDecals && ent.rubyDecals.length > 0);
                let hasSegArmor = false;
                if (Array.isArray(ent.segmentArmor) && ent.segmentArmor.length > 0) {
                    const maxArm = Math.min(count, ent.segmentArmor.length);
                    for (let ai = 0; ai < maxArm; ai++) {
                        if (ent.segmentArmor[ai] && ent.segmentArmor[ai].hp > 0) { hasSegArmor = true; break; }
                    }
                }
                let hasFlipArmor = Boolean(ent.flipperArmor && ((ent.flipperArmor.left && ent.flipperArmor.left.hp > 0) || (ent.flipperArmor.right && ent.flipperArmor.right.hp > 0)));
                let hasSegDmgOrRegrow = false;
                if (ent.nodes) {
                    const maxCheck = Math.min(count, ent.nodes.length);
                    for (let si = 0; si < maxCheck; si++) {
                        const sn = ent.nodes[si];
                        if (!sn) continue;
                        const sMax = (typeof sn.maxHp === 'number' && sn.maxHp > 0) ? sn.maxHp : 100;
                        if ((typeof sn.hp === 'number' && sn.hp < sMax)
                            || (typeof sn.regrowAnim === 'number' && sn.regrowAnim < 0.999)
                            || (typeof sn.damageFlash === 'number' && sn.damageFlash > 0.01)) {
                            hasSegDmgOrRegrow = true;
                            break;
                        }
                    }
                }
                const needsBodyGfx = Boolean(ent.isZombie || ent.isRobo || ent.isMothership || count > 3 || hasLaceration || hasStump || hasInk || hasRubyDecal || hasSegDmgOrRegrow || hasSegArmor || hasFlipArmor);
                if (!needsBodyGfx) {
                    if (gfx._hasBodyFxContent) {
                        gfx.clear();
                        gfx._hasBodyFxContent = false;
                    }
                    gfx.visible = false;
                    return;
                }
                gfx.clear();
                gfx._hasBodyFxContent = true;
                gfx.visible = true;

                if (ent.isZombie) {
                    const pal = (ent.zombieProfile && ent.zombieProfile.palette) ? ent.zombieProfile.palette : { eye: '#4ade80' };
                    // 1. Exposed Ivory Ribs (segments 1..3)
                    gfx.lineStyle(2.0, 0xf1f5f9, 0.85);
                    const ribSegs = Math.min(count - 1, 3);
                    for (let i = 1; i <= ribSegs; i++) {
                        const n = workNodes[i], tNode = tangents[i];
                        const sx = -tNode.ty, sy = tNode.tx, ribW = n.radius * 0.76;
                        gfx.moveTo(n.x - sx * ribW, n.y - sy * ribW);
                        gfx.lineTo(n.x + sx * ribW, n.y + sy * ribW);
                    }
                    // 2. Cysts
                    if (ent.zombieProfile && ent.zombieProfile.cysts) {
                        const cysts = ent.zombieProfile.cysts;
                        for (let i = 0; i < cysts.length; i++) {
                            const c = cysts[i];
                            const si = Math.min(count - 1, c.segIndex);
                            const n = workNodes[si], tNode = tangents[si];
                            const sx = -tNode.ty, sy = tNode.tx;
                            const cx = n.x + sx * (n.radius * 0.52) + Math.cos(c.angle) * c.offset;
                            const cy = n.y + sy * (n.radius * 0.52) + Math.sin(c.angle) * c.offset;
                            gfx.lineStyle(0.8, 0x000000, 0.45);
                            gfx.beginFill(_hexToNum(c.color || pal.eye, 0x4ade80), 1.0);
                            gfx.drawCircle(cx, cy, c.radius);
                            gfx.endFill();
                        }
                    }
                    // 3. Skin Lacerations & Wrinkles
                    if (ent.zombieProfile && ent.zombieProfile.lacerations) {
                        gfx.lineStyle(2.0, 0x881337, 0.85);
                        const lacs = ent.zombieProfile.lacerations;
                        for (let i = 0; i < lacs.length; i++) {
                            const lac = lacs[i];
                            const n = workNodes[Math.min(count - 1, lac.segIndex)];
                            gfx.moveTo(n.x + lac.dx1, n.y + lac.dy1);
                            gfx.lineTo(n.x + lac.dx2, n.y + lac.dy2);
                        }
                    }
                    gfx.lineStyle(1.2, 0x0f172a, 0.42);
                    for (let i = 1; i < count - 1; i += 2) {
                        const n = workNodes[i], tNode = tangents[i];
                        const sx = -tNode.ty, sy = tNode.tx, wLen = n.radius * 0.65 * 0.8;
                        gfx.moveTo(n.x - sx * wLen, n.y - sy * wLen);
                        gfx.quadraticCurveTo(n.x - tNode.tx * 3, n.y - tNode.ty * 3, n.x + sx * wLen, n.y + sy * wLen);
                    }
                    if (ent.zombieProfile && ent.zombieProfile.sores) {
                        const sores = ent.zombieProfile.sores;
                        for (let i = 0; i < sores.length; i++) {
                            const sr = sores[i];
                            const si = Math.min(count - 1, sr.segIndex);
                            const n = workNodes[si], tNode = tangents[si];
                            const sx = -tNode.ty, sy = tNode.tx;
                            const px = n.x + sx * (n.radius * sr.offsetLat) + Math.cos(sr.angle) * 3;
                            const py = n.y + sy * (n.radius * sr.offsetLat) + Math.sin(sr.angle) * 3;
                            gfx.lineStyle(0.8, 0x450a0a, 1.0);
                            gfx.beginFill(0x991b1b, 1.0);
                            gfx.drawCircle(px, py, sr.radius);
                            gfx.endFill();
                        }
                    }
                } else if (ent.isRobo || ent.isMothership) {
                    // Articulated chassis seams across joints (grouped lineStyle passes to minimize WebGL sub-paths)
                    gfx.lineStyle(1.4, 0x0f172a, 0.42);
                    for (let i = 1; i < count - 1; i++) {
                        const lp = leftBorder[i], rp = rightBorder[i];
                        gfx.moveTo(lp.x, lp.y); gfx.lineTo(rp.x, rp.y);
                    }
                    gfx.lineStyle(0.8, 0xffffff, 0.26);
                    for (let i = 1; i < count - 1; i++) {
                        const lp = leftBorder[i], rp = rightBorder[i], tNode = tangents[i];
                        gfx.moveTo(lp.x + tNode.tx * 0.9, lp.y + tNode.ty * 0.9);
                        gfx.lineTo(rp.x + tNode.tx * 0.9, rp.y + tNode.ty * 0.9);
                    }
                    // Dorsal power conduit + LEDs
                    const conduitCol = ent.isMothership ? 0xf59e0b : 0x38bdf8;
                    gfx.lineStyle(1.6, conduitCol, ent.isMothership ? 0.45 : 0.38);
                    gfx.moveTo(workNodes[0].x, workNodes[0].y);
                    for (let i = 1; i < count; i++) gfx.lineTo(workNodes[i].x, workNodes[i].y);
                    gfx.lineStyle(0);
                    gfx.beginFill(conduitCol, 1.0);
                    for (let i = 1; i < count - 1; i += 2) {
                        const n = workNodes[i];
                        const rLed = Math.max(1.4, n.radius * 0.12);
                        if (rLed <= 3.2) {
                            gfx.drawPolygon([n.x, n.y - rLed, n.x + rLed, n.y, n.x, n.y + rLed, n.x - rLed, n.y]);
                        } else {
                            gfx.drawCircle(n.x, n.y, rLed);
                        }
                    }
                    gfx.endFill();

                    if (ent.isMothership) {
                        gfx.lineStyle(2.2, 0xcbd5e1, 1.0);
                        for (let i = 1; i < count; i += 2) {
                            const n = workNodes[i], tNode = tangents[i];
                            const sx = -tNode.ty, sy = tNode.tx, span = n.radius * 0.92, bow = n.radius * 0.12;
                            gfx.moveTo(n.x - sx * span, n.y - sy * span);
                            gfx.lineTo(n.x + tNode.tx * bow, n.y + tNode.ty * bow);
                            gfx.lineTo(n.x + sx * span, n.y + sy * span);
                        }
                        gfx.lineStyle(0);
                        gfx.beginFill(0xe2e8f0, 1.0);
                        const msLats = [-0.55, -0.18, 0.18, 0.55];
                        for (let i = 1; i < count; i += 2) {
                            const n = workNodes[i], tNode = tangents[i];
                            const sx = -tNode.ty, sy = tNode.tx;
                            for (let li = 0; li < 4; li++) {
                                const lat = msLats[li];
                                const rx = n.x + sx * (n.radius * lat) + tNode.tx * 4;
                                const ry = n.y + sy * (n.radius * lat) + tNode.ty * 4;
                                gfx.drawRect(rx - 1.3, ry - 1.3, 2.6, 2.6);
                            }
                        }
                        gfx.endFill();
                    } else {
                        gfx.lineStyle(2.0, 0x52525b, 1.0);
                        for (let i = 1; i < count; i += 2) {
                            const n = workNodes[i], tNode = tangents[i];
                            const sx = -tNode.ty, sy = tNode.tx, span = n.radius * 0.92, bow = n.radius * 0.10;
                            gfx.moveTo(n.x - sx * span, n.y - sy * span);
                            gfx.lineTo(n.x + tNode.tx * bow, n.y + tNode.ty * bow);
                            gfx.lineTo(n.x + sx * span, n.y + sy * span);
                        }
                        gfx.lineStyle(0);
                        gfx.beginFill(0x475569, 1.0);
                        const rLats = [-0.52, 0, 0.52];
                        for (let i = 1; i < count; i++) {
                            const n = workNodes[i], tNode = tangents[i];
                            const sx = -tNode.ty, sy = tNode.tx;
                            for (let li = 0; li < 3; li++) {
                                const lat = rLats[li];
                                const rx = n.x + sx * (n.radius * lat) - tNode.tx * 2;
                                const ry = n.y + sy * (n.radius * lat) - tNode.ty * 2;
                                gfx.drawRect(rx - 1.15, ry - 1.15, 2.3, 2.3);
                            }
                        }
                        gfx.endFill();
                    }
                } else if (count > 3) {
                    // Organic subtle flank muscle flex lines (3-point bow polyline keeps <100 verts for BatchRenderer)
                    gfx.lineStyle(1.0, 0xffffff, 0.09);
                    const midStart = Math.min(2, count - 1), midEnd = Math.min(count - 2, 6);
                    for (let i = midStart; i <= midEnd; i += 2) {
                        const n = workNodes[i], tNode = tangents[i];
                        const sx = -tNode.ty, sy = tNode.tx, span = n.radius * 0.62;
                        gfx.moveTo(n.x - sx * span, n.y - sy * span);
                        gfx.lineTo(n.x + tNode.tx * 1.1, n.y + tNode.ty * 1.1);
                        gfx.lineTo(n.x + sx * span, n.y + sy * span);
                    }
                }

                // Universal Per-Segment Bruises, Cuts & Regrowth Animation (0-100 HP)
                if (hasSegDmgOrRegrow) {
                    this._drawBodyDamageAndRegrowGfx(gfx, ent, workNodes, tangents, count);
                }

                // Harpoon wound laceration marks
                if (ent.damagedCutIndex !== null && ent.damagedCutIndex !== undefined && ent.damagedCutIndex < count) {
                    const boundNode = workNodes[ent.damagedCutIndex];
                    if (boundNode) {
                        const bt = tangents[ent.damagedCutIndex] || tangents[0];
                        const bnx = -bt.ty, bny = bt.tx;
                        const rx = boundNode.radius * 0.9;
                        gfx.lineStyle(3.2, 0xb91c1c, 1.0);
                        gfx.moveTo(boundNode.x - bnx * rx, boundNode.y - bny * rx);
                        gfx.lineTo(boundNode.x + bnx * rx, boundNode.y + bny * rx);
                        gfx.lineStyle(1.2, 0xef4444, 1.0);
                        gfx.moveTo(boundNode.x - bnx * rx, boundNode.y - bny * rx);
                        gfx.lineTo(boundNode.x + bnx * rx, boundNode.y + bny * rx);
                    }
                    gfx.lineStyle(1.6, 0xb91c1c, 0.55);
                    for (let seg = ent.damagedCutIndex + 1; seg < count; seg++) {
                        const node = workNodes[seg], prev = workNodes[seg - 1];
                        const mx = (prev.x + node.x) * 0.5, my = (prev.y + node.y) * 0.5;
                        gfx.moveTo(prev.x, prev.y);
                        gfx.lineTo(mx, my);
                    }
                }

                // Severed tail stump gibs (live whale) OR severed ragdoll cut gibs
                if (!ent._isRagdollPiece && ent.isHealing === 1 && count >= 2) {
                    const showGibs = (typeof shouldShowGibsFor === 'function')
                        ? shouldShowGibsFor(ent.isPlayer, ent.isRobo, ent.isMothership)
                        : (typeof gibsGlobalEnabled === 'undefined' || gibsGlobalEnabled);
                    if (showGibs) {
                        if (!ent.stumpGibProfile && typeof generateGibProfile === 'function') {
                            ent.stumpGibProfile = generateGibProfile(ent.isRobo, ent.isMothership, ent.color, ent.isZombie);
                        }
                        const last = workNodes[count - 1], prev = workNodes[count - 2];
                        _drawWoundGibsGfx(gfx, ent.stumpGibProfile, last.x, last.y, Math.atan2(last.y - prev.y, last.x - prev.x), last.radius, tintNum);
                    }
                } else if (ent._isRagdollPiece && !(ent.hasHead && ent.hasTail) && count >= 1) {
                    const showGibs = (typeof shouldShowGibsFor === 'function')
                        ? shouldShowGibsFor(ent.isPlayer, ent.isRobo, ent.isMothership)
                        : (typeof gibsGlobalEnabled === 'undefined' || gibsGlobalEnabled);
                    if (showGibs) {
                        if (!ent.hasHead && ent.gibProfile) {
                            const wn0 = workNodes[0];
                            const t0 = tangents[0];
                            const ang0 = t0 ? Math.atan2(t0.ty, t0.tx) : (ent.angle || 0);
                            _drawWoundGibsGfx(gfx, ent.gibProfile, wn0.x, wn0.y, ang0, wn0.radius, tintNum);
                        }
                        if (!ent.hasTail) {
                            const backGib = ent.backGibProfile || ent.gibProfile;
                            if (backGib) {
                                const backIdx = count - 1;
                                const wn1 = workNodes[backIdx];
                                const t1 = tangents[backIdx] || tangents[0];
                                const ang1 = t1 ? Math.atan2(t1.ty, t1.tx) : (ent.angle || 0);
                                _drawWoundGibsGfx(gfx, backGib, wn1.x, wn1.y, ang1 + Math.PI, wn1.radius, tintNum);
                            }
                        }
                    }
                }

                // Per-segment Forged Armor Plates, Progressive Wear-and-Tear & Inked Decals
                if (hasSegArmor) {
                    this._drawSegmentArmorGfx(gfx, ent, workNodes, tangents, count);
                }

                // Per-segment Ruby Wand Impact Marks (on armor or bare flesh; fades same duration as ink)
                if (hasRubyDecal) {
                    const rList = ent.rubyDecals;
                    const maxRSeg = Math.min(count, rList.length);
                    const durD = (typeof _INK_DISSOLVE_DURATION !== 'undefined' && _INK_DISSOLVE_DURATION > 0) ? _INK_DISSOLVE_DURATION : 1.0;
                    for (let ri = 0; ri < maxRSeg; ri++) {
                        const rs = rList[ri];
                        if (!rs || !rs.active) continue;
                        const nd = workNodes[ri];
                        const tNd = tangents[ri] || tangents[0];
                        if (!nd || !tNd) continue;
                        const dp = (rs.holdTimer <= 0 && rs.dissolveTimer > 0) ? Math.max(0, Math.min(1.0, rs.dissolveTimer / durD)) : 0.0;
                        const fadeA = 1.0 - dp * dp * (3.0 - 2.0 * dp);
                        if (fadeA <= 0.01) continue;
                        const nxR = -tNd.ty, nyR = tNd.tx;
                        const rr = Math.max(5.5, (nd.radius || 14) * 0.56) * (1.0 - 0.35 * dp);
                        const mx = nd.x + nxR * ((rs.side || 1) * (nd.radius || 14) * 0.25);
                        const my = nd.y + nyR * ((rs.side || 1) * (nd.radius || 14) * 0.25);
                        gfx.lineStyle(0);
                        gfx.beginFill(0xf43f5e, 0.36 * fadeA);
                        gfx.drawCircle(mx, my, rr * 1.15);
                        gfx.endFill();
                        gfx.beginFill(0xef4444, 0.88 * fadeA);
                        gfx.drawCircle(mx, my, rr * 0.65);
                        gfx.drawCircle(mx + tNd.tx * rr * 0.32, my + tNd.ty * rr * 0.32, rr * 0.30);
                        gfx.endFill();
                        gfx.beginFill(0xfecaca, 0.72 * fadeA);
                        gfx.drawCircle(mx - tNd.tx * rr * 0.14, my - tNd.ty * rr * 0.14, rr * 0.24);
                        gfx.endFill();
                    }
                }

                // Per-segment Squid Ink Splotches & 1s Slide-off / Dissolve Animation
                if (hasInk) {
                    const inkList = ent.inkedSegments;
                    const maxSeg = Math.min(count, inkList.length);
                    for (let i = 0; i < maxSeg; i++) {
                        const slot = inkList[i];
                        if (!slot || !slot.active) continue;
                        const node = workNodes[i];
                        const tNode = tangents[i] || tangents[0];
                        if (!node || !tNode) continue;

                        const fx = tNode.tx, fy = tNode.ty;
                        const nx = -fy, ny = fx;
                        const r = node.radius || 14;
                        const dissolveP = (slot.holdTimer <= 0 && slot.dissolveTimer > 0)
                            ? Math.max(0, Math.min(1.0, slot.dissolveTimer / 1.0))
                            : 0.0;
                        const slideEase = dissolveP * dissolveP;
                        const fadeAlpha = 1.0 - dissolveP * dissolveP * (3.0 - 2.0 * dissolveP);
                        if (fadeAlpha <= 0.01) continue;

                        const slideSign = slot.slideDir || 1;
                        const seed = slot.seed || 0;
                        const rotAng = slot.angleOffset || 0;
                        const cosR = Math.cos(rotAng), sinR = Math.sin(rotAng);
                        const baseScale = 0.90 + seed * 0.22;
                        const mainShrink = 1.0 - 0.62 * Math.pow(dissolveP, 1.3);
                        const satShrink = 1.0 - 0.86 * dissolveP;
                        const baseAx = -fx * (r * 1.15 * slideEase) + nx * (slideSign * r * 0.68 * slideEase)
                            + fx * ((seed - 0.5) * r * 0.24);
                        const baseAy = -fy * (r * 1.15 * slideEase) + ny * (slideSign * r * 0.68 * slideEase)
                            + fy * ((seed - 0.5) * r * 0.24);

                        const spec = _INK_SPLOTCH_VARIANTS[(slot.variant | 0) % _INK_SPLOTCH_VARIANTS.length];

                        // Subtle wet dark-purple rim + deep black-indigo ink core
                        gfx.lineStyle(0);
                        gfx.beginFill(0x2e1065, 0.42 * fadeAlpha);
                        for (let li = 0; li < spec.length; li++) {
                            const lb = spec[li];
                            const la = lb[0] * cosR - (lb[1] * slideSign) * sinR;
                            const ll = lb[0] * sinR + (lb[1] * slideSign) * cosR;
                            const stretch = lb[3] ? (1.0 + slideEase * 0.7) : 1.0;
                            const shrink = lb[3] ? Math.max(0.05, satShrink) : mainShrink;
                            const px = node.x + baseAx * stretch + fx * (la * r * baseScale) + nx * (ll * r * baseScale);
                            const py = node.y + baseAy * stretch + fy * (la * r * baseScale) + ny * (ll * r * baseScale);
                            gfx.drawCircle(px, py, Math.max(0.8, lb[2] * r * baseScale * shrink * 1.12));
                        }
                        gfx.endFill();

                        gfx.beginFill(0x060310, 0.92 * fadeAlpha);
                        for (let li = 0; li < spec.length; li++) {
                            const lb = spec[li];
                            const la = lb[0] * cosR - (lb[1] * slideSign) * sinR;
                            const ll = lb[0] * sinR + (lb[1] * slideSign) * cosR;
                            const stretch = lb[3] ? (1.0 + slideEase * 0.7) : 1.0;
                            const shrink = lb[3] ? Math.max(0.05, satShrink) : mainShrink;
                            const px = node.x + baseAx * stretch + fx * (la * r * baseScale) + nx * (ll * r * baseScale);
                            const py = node.y + baseAy * stretch + fy * (la * r * baseScale) + ny * (ll * r * baseScale);
                            gfx.drawCircle(px, py, Math.max(0.6, lb[2] * r * baseScale * shrink));
                        }
                        gfx.endFill();

                        // Sliding-off trailing streak smudges during the 1s dissolve phase
                        if (dissolveP > 0.04 && dissolveP < 0.94) {
                            const trailAlpha = fadeAlpha * 0.65 * Math.sin(dissolveP * Math.PI);
                            gfx.beginFill(0x090514, trailAlpha);
                            gfx.drawCircle(node.x + baseAx * 0.45 - fx * (r * 0.35), node.y + baseAy * 0.45 - fy * (r * 0.35), Math.max(1.0, r * 0.22 * (1.0 - dissolveP)));
                            gfx.drawCircle(node.x + baseAx * 0.20 + nx * (slideSign * r * 0.22), node.y + baseAy * 0.20 + ny * (slideSign * r * 0.22), Math.max(0.8, r * 0.15 * (1.0 - dissolveP)));
                            gfx.endFill();
                        }
                    }
                }
            }

            _syncDodgeballJersey(ng, ent, workNodes, tangents, count, cosA, sinA) {
                const isRagdoll = Boolean(ent._isRagdollPiece);
                const keepCosmetics = !isRagdoll || (typeof ragdollKeepCosmeticsEnabled === 'undefined' || ragdollKeepCosmeticsEnabled);
                const isDodgeballWhale = (!isRagdoll && typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') || Boolean(ent.jerseyNumber) || Boolean(ent.visualVariant && ent.visualVariant.jerseyNumber);
                const showJersey = keepCosmetics && isDodgeballWhale && !ent.isMothership && count >= 3;
                if (!ng.jerseyGfx || !ng.jerseyNumSprite) return;

                if (!showJersey) {
                    ng.jerseyGfx.visible = false;
                    ng.jerseyNumSprite.visible = false;
                    return;
                }

                const endIdx = Math.min(count - 1, 6);
                const nPts = endIdx; // segments 1..endIdx
                if (nPts < 2) {
                    ng.jerseyGfx.visible = false;
                    ng.jerseyNumSprite.visible = false;
                    return;
                }

                const team = ent.jerseyTeam || ent.team || 1;
                const jNum = ent.jerseyNumber || (ent.isPlayer ? 1 : 2);
                const isTeam1 = (team === 1);
                const primaryCol = isTeam1 ? 0x2563eb : 0xdc2626;
                const deeperCol = isTeam1 ? 0x1e40af : 0x991b1b;
                const outlineCol = isTeam1 ? 0x172554 : 0x450a0a;
                const flipperNodeIdx = (typeof finSegmentIndex !== 'undefined') ? finSegmentIndex : 2;

                for (let i = 0; i < nPts; i++) {
                    const segIdx = 1 + i;
                    const curr = workNodes[segIdx];
                    const prev = workNodes[segIdx - 1];
                    const dx = prev.x - curr.x, dy = prev.y - curr.y;
                    const len = Math.hypot(dx, dy) || 1;
                    const tx = dx / len, ty = dy / len;
                    const nx = -ty, ny = tx;
                    const r = (segIdx === flipperNodeIdx) ? (curr.radius * 0.54) : (curr.radius * 1.05 + 1.2);
                    const lp = _jLeftPts[i], rp = _jRightPts[i];
                    lp.x = curr.x + nx * r; lp.y = curr.y + ny * r; lp.nx = nx; lp.ny = ny; lp.tx = tx; lp.ty = ty; lp.r = r;
                    rp.x = curr.x - nx * r; rp.y = curr.y - ny * r; rp.nx = -nx; rp.ny = -ny; rp.tx = tx; rp.ty = ty; rp.r = r;
                    _jMidPts[i].x = curr.x; _jMidPts[i].y = curr.y;
                    _jTangs[i].tx = tx; _jTangs[i].ty = ty; _jTangs[i].nx = nx; _jTangs[i].ny = ny;
                }

                if (nPts >= 3) {
                    const r0 = _jRightPts[0], r1 = _jRightPts[1], r2 = _jRightPts[2];
                    const rCx = (4 * r1.x - (r0.x + r2.x) * 0.5) / 3, rCy = (4 * r1.y - (r0.y + r2.y) * 0.5) / 3;
                    const rSpan = Math.hypot(r2.x - r0.x, r2.y - r0.y) * 0.22;
                    const t1 = _jTangs[1];
                    _jArmR1.x = rCx + t1.tx * rSpan; _jArmR1.y = rCy + t1.ty * rSpan;
                    _jArmR2.x = rCx - t1.tx * rSpan; _jArmR2.y = rCy - t1.ty * rSpan;

                    const l0 = _jLeftPts[0], l1 = _jLeftPts[1], l2 = _jLeftPts[2];
                    const lCx = (4 * l1.x - (l0.x + l2.x) * 0.5) / 3, lCy = (4 * l1.y - (l0.y + l2.y) * 0.5) / 3;
                    const lSpan = Math.hypot(l2.x - l0.x, l2.y - l0.y) * 0.22;
                    _jArmL1.x = lCx + t1.tx * lSpan; _jArmL1.y = lCy + t1.ty * lSpan;
                    _jArmL2.x = lCx - t1.tx * lSpan; _jArmL2.y = lCy - t1.ty * lSpan;
                }

                const g = ng.jerseyGfx;
                g.visible = true;
                g.clear();
                const collarCtrl = _jLeftPts[0].r * 0.40;
                const colApX = _jMidPts[0].x - _jTangs[0].tx * collarCtrl;
                const colApY = _jMidPts[0].y - _jTangs[0].ty * collarCtrl;
                const hemCtrl = _jRightPts[nPts - 1].r * 0.25;
                const hemApX = _jMidPts[nPts - 1].x - _jTangs[nPts - 1].tx * hemCtrl;
                const hemApY = _jMidPts[nPts - 1].y - _jTangs[nPts - 1].ty * hemCtrl;

                g.lineStyle(2.0, outlineCol, 1.0);
                g.beginFill(primaryCol, 1.0);
                g.moveTo(_jLeftPts[0].x, _jLeftPts[0].y);
                g.quadraticCurveTo(colApX, colApY, _jRightPts[0].x, _jRightPts[0].y);
                if (nPts >= 3) {
                    g.bezierCurveTo(_jArmR1.x, _jArmR1.y, _jArmR2.x, _jArmR2.y, _jRightPts[2].x, _jRightPts[2].y);
                    for (let i = 3; i < nPts; i++) {
                        const prev = _jRightPts[i - 1], curr = _jRightPts[i];
                        g.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
                    }
                }
                g.lineTo(_jRightPts[nPts - 1].x, _jRightPts[nPts - 1].y);
                g.quadraticCurveTo(hemApX, hemApY, _jLeftPts[nPts - 1].x, _jLeftPts[nPts - 1].y);
                if (nPts >= 3) {
                    for (let i = nPts - 2; i >= 2; i--) {
                        const next = _jLeftPts[i + 1], curr = _jLeftPts[i];
                        g.quadraticCurveTo(next.x, next.y, (next.x + curr.x) * 0.5, (next.y + curr.y) * 0.5);
                    }
                    g.lineTo(_jLeftPts[2].x, _jLeftPts[2].y);
                    g.bezierCurveTo(_jArmL2.x, _jArmL2.y, _jArmL1.x, _jArmL1.y, _jLeftPts[0].x, _jLeftPts[0].y);
                } else {
                    g.lineTo(_jLeftPts[0].x, _jLeftPts[0].y);
                }
                g.closePath();
                g.endFill();

                // Athletic white collar, hem & armhole trim
                g.lineStyle(2.8, 0xffffff, 1.0);
                g.moveTo(_jLeftPts[0].x, _jLeftPts[0].y);
                g.quadraticCurveTo(colApX, colApY, _jRightPts[0].x, _jRightPts[0].y);
                g.moveTo(_jRightPts[nPts - 1].x, _jRightPts[nPts - 1].y);
                g.quadraticCurveTo(hemApX, hemApY, _jLeftPts[nPts - 1].x, _jLeftPts[nPts - 1].y);
                if (nPts >= 3) {
                    g.moveTo(_jRightPts[0].x, _jRightPts[0].y);
                    g.bezierCurveTo(_jArmR1.x, _jArmR1.y, _jArmR2.x, _jArmR2.y, _jRightPts[2].x, _jRightPts[2].y);
                    g.moveTo(_jLeftPts[2].x, _jLeftPts[2].y);
                    g.bezierCurveTo(_jArmL2.x, _jArmL2.y, _jArmL1.x, _jArmL1.y, _jLeftPts[0].x, _jLeftPts[0].y);
                }
                if (nPts >= 4) {
                    const mNode = _jMidPts[2], t = _jTangs[2], armR = _jLeftPts[2].r;
                    g.lineStyle(1.4, deeperCol, 1.0);
                    for (let side = -1; side <= 1; side += 2) {
                        const sx = mNode.x + t.nx * (armR * 0.62 * side), sy = mNode.y + t.ny * (armR * 0.62 * side);
                        g.moveTo(sx - t.tx * 5, sy - t.ty * 5);
                        g.quadraticCurveTo(sx + t.nx * (4 * side), sy + t.ny * (4 * side), sx + t.tx * 6, sy + t.ty * 6);
                        const cx = sx + t.tx * 4, cy = sy + t.ty * 4;
                        g.moveTo(cx - 2.5, cy - 2.5); g.lineTo(cx + 2.5, cy + 2.5);
                        g.moveTo(cx - 2.5, cy + 2.5); g.lineTo(cx + 2.5, cy - 2.5);
                    }
                }

                // Dorsal number sprite (1..6)
                const numClamped = Math.max(1, Math.min(6, Math.round(jNum)));
                const tex = (this.jerseyNumTextures && this.jerseyNumTextures[numClamped]) ? this.jerseyNumTextures[numClamped] : null;
                if (tex) {
                    const nA = workNodes[Math.min(count - 1, 3)], nB = workNodes[Math.min(count - 1, Math.min(endIdx, 4))];
                    const dirX = nA.x - nB.x, dirY = nA.y - nB.y;
                    const spineAng = (Math.hypot(dirX, dirY) > 0.001) ? Math.atan2(dirY, dirX) : (ent.angle || 0);
                    const fontSize = Math.max(14, Math.round((nA.radius || 24) * 0.78));
                    ng.jerseyNumSprite.visible = true;
                    ng.jerseyNumSprite.texture = tex;
                    ng.jerseyNumSprite.position.set((nA.x + nB.x) * 0.5, (nA.y + nB.y) * 0.5);
                    ng.jerseyNumSprite.rotation = spineAng + Math.PI * 0.5;
                    ng.jerseyNumSprite.scale.set(fontSize / 40);
                } else {
                    ng.jerseyNumSprite.visible = false;
                }
            }

            _syncFinsAndBoosters(ng, ent, workNodes, tangents, count, tintNum, shadeAlphas) {
                const isRagdoll = Boolean(ent._isRagdollPiece);
                const hasFins = isRagdoll ? Boolean(ent.hasFins) : true;
                const showFins = hasFins && (typeof finsEnabled === 'undefined' || finsEnabled);
                const baseWidth = ent.baseWidth || 28;

                if (ent.isMothership) {
                    ng.finLFill.visible = false; ng.finLRim.visible = false;
                    ng.finRFill.visible = false; ng.finRRim.visible = false;
                    if (ng.finLPanel) ng.finLPanel.visible = false;
                    if (ng.finRPanel) ng.finRPanel.visible = false;
                    if (ng.boosterL) ng.boosterL.visible = false;
                    if (ng.boosterR) ng.boosterR.visible = false;
                    if (ng.boosterFlameGfx) ng.boosterFlameGfx.visible = false;

                    if (!showFins || count <= 6) {
                        if (ng.shadWingGfx) ng.shadWingGfx.visible = false;
                        return;
                    }
                    const fNode = workNodes[5], nextNode = workNodes[Math.min(count - 1, 8)];
                    const segAng = (tangents[5] ? Math.atan2(tangents[5].ty, tangents[5].tx) : (ent.angle || 0));
                    const fx = Math.cos(segAng), fy = Math.sin(segAng);
                    const bgfx = ng.bodyFxGfx;
                    const sgfx = ng.shadWingGfx;
                    if (sgfx) { sgfx.clear(); sgfx.visible = true; }

                    for (let side = -1; side <= 1; side += 2) {
                        const fnx = -fy * side, fny = fx * side;
                        const frX = fNode.x + fnx * (fNode.radius * 0.72) + fx * 10, frY = fNode.y + fny * (fNode.radius * 0.72) + fy * 10;
                        const tX = fNode.x + fnx * (baseWidth * 1.65) - fx * 14, tY = fNode.y + fny * (baseWidth * 1.65) - fy * 14;
                        const brX = nextNode.x + fnx * (nextNode.radius * 0.70), brY = nextNode.y + fny * (nextNode.radius * 0.70);
                        const lmX = (frX + tX) * 0.5 + fnx * 6 + fx * 12, lmY = (frY + tY) * 0.5 + fny * 6 + fy * 12;
                        const tmX = (brX + tX) * 0.5 - fnx * 4 - fx * 6, tmY = (brY + tY) * 0.5 - fny * 4 - fy * 6;

                        if (bgfx) {
                            bgfx.lineStyle(0);
                            bgfx.beginFill(tintNum || 0x6b7280, 1.0);
                            bgfx.moveTo(frX, frY); bgfx.quadraticCurveTo(lmX, lmY, tX, tY); bgfx.quadraticCurveTo(tmX, tmY, brX, brY); bgfx.closePath();
                            bgfx.endFill();
                            bgfx.lineStyle(1.6, 0x334155, 1.0);
                            bgfx.moveTo(frX, frY); bgfx.quadraticCurveTo(lmX, lmY, tX, tY); bgfx.quadraticCurveTo(tmX, tmY, brX, brY);
                            bgfx.lineStyle(1.6, 0xcbd5e1, 1.0);
                            const ribs = [0.38, 0.68];
                            for (let ri = 0; ri < 2; ri++) {
                                const r = ribs[ri];
                                bgfx.moveTo(frX + (tX - frX) * r, frY + (tY - frY) * r);
                                bgfx.lineTo(brX + (tX - brX) * r, brY + (tY - brY) * r);
                            }
                        }
                        if (sgfx) {
                            sgfx.lineStyle(0); sgfx.beginFill(0x031424, 1.0);
                            sgfx.moveTo(frX, frY); sgfx.quadraticCurveTo(lmX, lmY, tX, tY); sgfx.quadraticCurveTo(tmX, tmY, brX, brY); sgfx.closePath();
                            sgfx.endFill();
                        }
                    }
                    return;
                }

                if (ng.shadWingGfx) ng.shadWingGfx.visible = false;
                ng.finLFill.visible = showFins && Boolean(this.finFillTexture);
                ng.finLRim.visible = showFins && Boolean(this.finRimTexture);
                ng.finRFill.visible = showFins && Boolean(this.finFillTexture);
                ng.finRRim.visible = showFins && Boolean(this.finRimTexture);

                if (!showFins || !this.finFillTexture) {
                    if (ng.finLPanel) ng.finLPanel.visible = false;
                    if (ng.finRPanel) ng.finRPanel.visible = false;
                    if (ng.boosterL) ng.boosterL.visible = false;
                    if (ng.boosterR) ng.boosterR.visible = false;
                    if (ng.boosterFlameGfx) ng.boosterFlameGfx.visible = false;
                    return;
                }

                const segIdxSetting = (ent._isRagdollPiece && ent.finNodeIndex !== undefined)
                    ? ent.finNodeIndex
                    : ((typeof finSegmentIndex !== 'undefined') ? finSegmentIndex : 2);
                if (isRagdoll && (typeof segIdxSetting !== 'number' || !Number.isFinite(segIdxSetting) || segIdxSetting < 0 || segIdxSetting >= count)) {
                    ng.finLFill.visible = false;
                    ng.finLRim.visible = false;
                    ng.finRFill.visible = false;
                    ng.finRRim.visible = false;
                    if (ng.finLPanel) ng.finLPanel.visible = false;
                    if (ng.finRPanel) ng.finRPanel.visible = false;
                    if (ng.boosterL) ng.boosterL.visible = false;
                    if (ng.boosterR) ng.boosterR.visible = false;
                    if (ng.boosterFlameGfx) ng.boosterFlameGfx.visible = false;
                    return;
                }
                const nodeIdx = Math.min(count - 1, Math.max(0, segIdxSetting));
                const fNode = workNodes[nodeIdx], prevNode = workNodes[Math.max(0, nodeIdx - 1)], nextNode = workNodes[Math.min(count - 1, nodeIdx + 1)], headNode = workNodes[0];
                const bodyDx = headNode.x - fNode.x, bodyDy = headNode.y - fNode.y;
                const bodyDist = Math.hypot(bodyDx, bodyDy);
                const bodyAng = bodyDist > 0.001 ? Math.atan2(bodyDy, bodyDx)
                    : ((prevNode !== nextNode) ? Math.atan2(prevNode.y - nextNode.y, prevNode.x - nextNode.x) : (ent.angle || 0));
                const fxB = Math.cos(bodyAng), fyB = Math.sin(bodyAng);
                const nxB = -fyB, nyB = fxB;

                const sizeMulti = (typeof finSizeMultiplier !== 'undefined') ? finSizeMultiplier : 1.0;
                const finLen = baseWidth * 0.90 * sizeMulti;
                const finScale = finLen / 50;
                const finLat = fNode.radius * 0.78;
                const finAngleL = (ent.finAngleLeft !== undefined ? ent.finAngleLeft : 1.57)
                    + (Number.isFinite(ent.flipperRecoilAngleLeft) ? ent.flipperRecoilAngleLeft : 0);
                const finAngleR = (ent.finAngleRight !== undefined ? ent.finAngleRight : 1.57)
                    + (Number.isFinite(ent.flipperRecoilAngleRight) ? ent.flipperRecoilAngleRight : 0);
                const leftFinState = ent.flippers ? ent.flippers.left : null;
                const rightFinState = ent.flippers ? ent.flippers.right : null;
                const leftSevered = Boolean(leftFinState && (leftFinState.severed || leftFinState.hp <= 0));
                const rightSevered = Boolean(rightFinState && (rightFinState.severed || rightFinState.hp <= 0));
                const leftGrowProg = (!leftSevered && leftFinState && typeof leftFinState.regrowAnim === 'number' && leftFinState.regrowAnim < 0.999)
                    ? Math.max(0.0, Math.min(1.0, leftFinState.regrowAnim)) : 1.0;
                const rightGrowProg = (!rightSevered && rightFinState && typeof rightFinState.regrowAnim === 'number' && rightFinState.regrowAnim < 0.999)
                    ? Math.max(0.0, Math.min(1.0, rightFinState.regrowAnim)) : 1.0;
                const leftGrowEase = leftGrowProg < 1.0 ? (0.14 + 0.86 * (1.0 - Math.pow(1.0 - leftGrowProg, 3)) + 0.08 * Math.sin(leftGrowProg * Math.PI)) : 1.0;
                const rightGrowEase = rightGrowProg < 1.0 ? (0.14 + 0.86 * (1.0 - Math.pow(1.0 - rightGrowProg, 3)) + 0.08 * Math.sin(rightGrowProg * Math.PI)) : 1.0;
                const leftExt = (Number.isFinite(ent.finExtensionLeft) ? ent.finExtensionLeft : 1.0);
                const rightExt = (Number.isFinite(ent.finExtensionRight) ? ent.finExtensionRight : 1.0);
                const leftScale = finScale * leftGrowEase * leftExt;
                const rightScale = finScale * rightGrowEase * rightExt;

                let ventralFinTint, dorsalFinTint, rimTint = 0xffffff;
                if (ent.isZombie) {
                    const pal = (ent.zombieProfile && ent.zombieProfile.palette) ? ent.zombieProfile.palette : { dorsal: '#15803d', belly: '#166534' };
                    dorsalFinTint = _mixNum(_hexToNum(pal.dorsal, 0x15803d), 0x021c0c, 0.22);
                    ventralFinTint = _mixNum(_hexToNum(pal.belly, 0x166534), 0x166534, 0.32);
                    rimTint = 0x052e16;
                } else if (ent.isRobo) {
                    const smooth = (typeof mechSmoothShadingEnabled !== 'undefined' && mechSmoothShadingEnabled);
                    dorsalFinTint = _mixNum(tintNum, smooth ? 0xcbd5e1 : 0xffffff, shadeAlphas.dorsalAlpha);
                    ventralFinTint = _mixNum(tintNum, smooth ? 0x475569 : 0x18181b, shadeAlphas.ventralAlpha);
                    rimTint = 0x18181b;
                } else {
                    ventralFinTint = this._tintColorLight(tintNum, shadeAlphas.ventralAlpha);
                    dorsalFinTint = this._tintColorDark(tintNum, shadeAlphas.dorsalAlpha);
                }

                // When a ragdoll is cut directly adjacent to its flipper node, shift the flipper socket inward
                // along the body flank so the entire unclipped flipper & rim seat flush with the flat cut edge.
                const hasTailCutEnd = isRagdoll && !ent.hasTail && nodeIdx === count - 1;
                const hasHeadCutEnd = isRagdoll && !ent.hasHead && nodeIdx === 0;
                const rootHalfW = 15.3 * finScale; // matches finFillTexture root half-width (50 * 0.306)
                let cutShiftL = 0, cutShiftR = 0;
                if (hasTailCutEnd && !hasHeadCutEnd) {
                    const maxShift = (count > 1 && prevNode) ? Math.hypot(prevNode.x - fNode.x, prevNode.y - fNode.y) * 0.95 : rootHalfW;
                    cutShiftL = Math.min(maxShift, rootHalfW * Math.abs(Math.sin(finAngleL)));
                    cutShiftR = Math.min(maxShift, rootHalfW * Math.abs(Math.sin(finAngleR)));
                } else if (hasHeadCutEnd && !hasTailCutEnd) {
                    const maxShift = (count > 1 && nextNode) ? Math.hypot(fNode.x - nextNode.x, fNode.y - nextNode.y) * 0.95 : rootHalfW;
                    cutShiftL = -Math.min(maxShift, rootHalfW * Math.abs(Math.sin(finAngleL)));
                    cutShiftR = -Math.min(maxShift, rootHalfW * Math.abs(Math.sin(finAngleR)));
                }

                const lsx = fNode.x - nxB * finLat + fxB * cutShiftL, lsy = fNode.y - nyB * finLat + fyB * cutShiftL;
                const lRot = bodyAng - (Math.PI - finAngleL);
                ng.finLFill.visible = !leftSevered;
                ng.finLRim.visible = !leftSevered;
                if (!leftSevered) {
                    ng.finLFill.position.set(lsx, lsy); ng.finLFill.rotation = lRot; ng.finLFill.scale.set(leftScale, -leftScale); ng.finLFill.tint = ventralFinTint;
                    ng.finLRim.position.set(lsx, lsy); ng.finLRim.rotation = lRot; ng.finLRim.scale.set(leftScale, -leftScale); ng.finLRim.tint = rimTint;
                }

                const rsx = fNode.x + nxB * finLat + fxB * cutShiftR, rsy = fNode.y + nyB * finLat + fyB * cutShiftR;
                const rRot = bodyAng + (Math.PI - finAngleR);
                ng.finRFill.visible = !rightSevered;
                ng.finRRim.visible = !rightSevered;
                if (!rightSevered) {
                    ng.finRFill.position.set(rsx, rsy); ng.finRFill.rotation = rRot; ng.finRFill.scale.set(rightScale, rightScale); ng.finRFill.tint = dorsalFinTint;
                    ng.finRRim.position.set(rsx, rsy); ng.finRRim.rotation = rRot; ng.finRRim.scale.set(rightScale, rightScale); ng.finRRim.tint = rimTint;
                }

                // Robo flipper panels & under-wing rocket boosters + animated boost/sputter flames
                const isRobo = Boolean(ent.isRobo);
                if (ng.finLPanel) {
                    ng.finLPanel.visible = isRobo && !leftSevered && Boolean(this.roboFinPanelTexture);
                    if (ng.finLPanel.visible) { ng.finLPanel.position.set(lsx, lsy); ng.finLPanel.rotation = lRot; ng.finLPanel.scale.set(leftScale, -leftScale); }
                }
                if (ng.finRPanel) {
                    ng.finRPanel.visible = isRobo && !rightSevered && Boolean(this.roboFinPanelTexture);
                    if (ng.finRPanel.visible) { ng.finRPanel.position.set(rsx, rsy); ng.finRPanel.rotation = rRot; ng.finRPanel.scale.set(rightScale, rightScale); }
                }
                if (ng.boosterFlameGfx && ng.boosterFlameGfx._hasFlameContent) {
                    ng.boosterFlameGfx.clear();
                    ng.boosterFlameGfx._hasFlameContent = false;
                }
                if (!isRobo) {
                    if (ng.boosterL) ng.boosterL.visible = false;
                    if (ng.boosterR) ng.boosterR.visible = false;
                    if (ng.boosterFlameGfx) ng.boosterFlameGfx.visible = false;
                    return;
                }

                const isBoosting = Boolean(ent.isBoosting);
                const isSputtering = Boolean(!isBoosting && ent.boosterSputterTimer > 0);
                const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
                if (ng.boosterFlameGfx) {
                    ng.boosterFlameGfx.visible = isBoosting || isSputtering;
                    if (isBoosting || isSputtering) ng.boosterFlameGfx._hasFlameContent = true;
                }

                for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
                    const side = sideIdx === 0 ? -1 : 1;
                    if ((side < 0 && leftSevered) || (side > 0 && rightSevered)) {
                        const hiddenPod = side < 0 ? ng.boosterL : ng.boosterR;
                        if (hiddenPod) hiddenPod.visible = false;
                        continue;
                    }
                    const sideGrowScale = side < 0 ? leftScale : rightScale;
                    const curAngle = side === 1 ? finAngleR : finAngleL;
                    const sNx = nxB * side, sNy = nyB * side;
                    const sockX = side < 0 ? lsx : rsx, sockY = side < 0 ? lsy : rsy;
                    const finAxX = -fxB * Math.cos(curAngle) + sNx * Math.sin(curAngle);
                    const finAxY = -fyB * Math.cos(curAngle) + sNy * Math.sin(curAngle);
                    const fLeadX = fxB * Math.sin(curAngle) + sNx * Math.cos(curAngle);
                    const fLeadY = fyB * Math.sin(curAngle) + sNy * Math.cos(curAngle);
                    const finMidX = sockX + finAxX * (finLen * 0.44) - fLeadX * (finLen * 0.08);
                    const finMidY = sockY + finAxY * (finLen * 0.44) - fLeadY * (finLen * 0.08);
                    const tdx = -fLeadX * 0.70 - fxB * 0.30, tdy = -fLeadY * 0.70 - fyB * 0.30;
                    const tLen = Math.hypot(tdx, tdy) || 1.0;
                    const tx = tdx / tLen, ty = tdy / tLen, tnx = -ty, tny = tx;
                    const bSprite = side < 0 ? ng.boosterL : ng.boosterR;
                    if (bSprite && this.roboBoosterPodTexture) {
                        bSprite.visible = true;
                        bSprite.position.set(finMidX, finMidY);
                        bSprite.rotation = Math.atan2(ty, tx);
                        bSprite.scale.set(0.5 * sideGrowScale);
                    }
                    if ((isBoosting || isSputtering) && ng.boosterFlameGfx) {
                        let fLenMul = 1.0, fAlpMul = 1.0, drawF = true;
                        if (isSputtering) {
                            const spNorm = Math.max(0, Math.min(1.0, ent.boosterSputterTimer / 0.45));
                            const flicker = Math.sin(nowMs * 0.08 + side * 3.5) + Math.cos(nowMs * 0.14 - side * 2.1);
                            if (flicker < -0.25) drawF = false;
                            else {
                                fLenMul = (0.20 + 0.60 * Math.max(0, flicker)) * spNorm;
                                fAlpMul = (0.35 + 0.65 * Math.max(0, flicker)) * spNorm;
                            }
                        }
                        if (drawF) {
                            const bLen = finLen * 0.46, bW = fNode.radius * 0.22;
                            const nzX = finMidX + tx * (bLen * 0.61), nzY = finMidY + ty * (bLen * 0.61);
                            const fLen = finLen * (0.88 + Math.sin(nowMs * 0.05 + side * 1.5) * 0.18) * fLenMul;
                            const tipX = nzX + tx * fLen, tipY = nzY + ty * fLen;
                            const fg = ng.boosterFlameGfx;
                            fg.lineStyle(0);
                            fg.beginFill(0x38bdf8, 0.90 * fAlpMul);
                            fg.moveTo(nzX + tnx * side * (bW * 1.3), nzY + tny * side * (bW * 1.3));
                            fg.quadraticCurveTo(nzX + tx * (fLen * 0.5) + tnx * side * (bW * 1.6), nzY + ty * (fLen * 0.5) + tny * side * (bW * 1.6), tipX, tipY);
                            fg.quadraticCurveTo(nzX + tx * (fLen * 0.5) - tnx * side * (bW * 1.6), nzY + ty * (fLen * 0.5) - tny * side * (bW * 1.6), nzX - tnx * side * (bW * 1.3), nzY - tny * side * (bW * 1.3));
                            fg.closePath(); fg.endFill();

                            const cLen = fLen * 0.48;
                            fg.beginFill(0xf0f9ff, isSputtering ? (0.85 * fAlpMul) : 1.0);
                            fg.moveTo(nzX + tnx * side * (bW * 0.75), nzY + tny * side * (bW * 0.75));
                            fg.lineTo(nzX + tx * cLen, nzY + ty * cLen);
                            fg.lineTo(nzX - tnx * side * (bW * 0.75), nzY - tny * side * (bW * 0.75));
                            fg.closePath(); fg.endFill();
                        }
                    }
                }
            }

            _syncTuskAndDecals(ng, ent, head, cosA, sinA, tuskLen, baseWidth) {
                const snoutDist = head.radius * 0.85;
                const rx = head.x + cosA * snoutDist;
                const ry = head.y + sinA * snoutDist;

                if (ng.tuskDecalGfx) ng.tuskDecalGfx.visible = false;
                const hasHeadArmor = (typeof ent.hasHeadArmor === 'function')
                    ? ent.hasHeadArmor()
                    : Boolean(Array.isArray(ent.segmentArmor) && ent.segmentArmor[0] && ent.segmentArmor[0].hp > 0);
                if (ent.isMothership || ent.hasTusk === false || !(tuskLen > 0) || hasHeadArmor) {
                    ng.tusk.visible = false;
                    return;
                }

                if (ent.isRobo && ent.isHarpoonWhale) {
                    const docked = Boolean(!ent.harpoon || ent.harpoon.isDocked);
                    const tex = docked ? (this.harpoonDockedTexture || this.tuskTexture) : (this.harpoonEmptyClampTexture || this.tuskTexture);
                    ng.tusk.visible = Boolean(tex);
                    if (tex) {
                        ng.tusk.texture = tex;
                        ng.tusk.anchor.set(docked ? (20 / 160) : 0.5, 0.5);
                        ng.tusk.position.set(rx, ry);
                        ng.tusk.rotation = ent.angle;
                        ng.tusk.scale.set(0.5);
                    }
                    return;
                }

                if (ent.isRobo) {
                    const tex = this.roboTuskTexture || this.tuskTexture;
                    ng.tusk.visible = Boolean(tex) && tuskLen > 0;
                    if (ng.tusk.visible) {
                        ng.tusk.texture = tex;
                        ng.tusk.anchor.set(24 / 256, 0.5);
                        ng.tusk.position.set(rx, ry);
                        ng.tusk.rotation = ent.angle;
                        ng.tusk.scale.set(tuskLen / 192, baseWidth / 126.32);
                    }
                    return;
                }

                if (ent.isZombie) {
                    const zIdx = Math.max(0, Math.min(5, ent.zombieTuskStyle || 0));
                    const tex = (this.zombieTuskTextures && this.zombieTuskTextures[zIdx]) ? this.zombieTuskTextures[zIdx] : this.tuskTexture;
                    ng.tusk.visible = Boolean(tex) && tuskLen > 0;
                    if (ng.tusk.visible) {
                        ng.tusk.texture = tex;
                        ng.tusk.anchor.set(24 / 256, 0.5);
                        ng.tusk.position.set(rx, ry);
                        ng.tusk.rotation = ent.angle;
                        ng.tusk.scale.set(tuskLen / 192, baseWidth / 126.32);
                    }
                    return;
                }

                // Standard Organic Ivory Tusk + 3-Tier Splatter/Wash Decals
                ng.tusk.visible = Boolean(this.tuskTexture) && tuskLen > 0;
                if (!ng.tusk.visible) return;
                ng.tusk.texture = this.tuskTexture;
                ng.tusk.anchor.set(6 / 128, 0.5);
                ng.tusk.position.set(rx, ry);
                ng.tusk.rotation = ent.angle;
                ng.tusk.scale.set(tuskLen / 96, (baseWidth * 0.19) / 12);

                const decalLvl = ent.tuskDecalDisplayLevel || 0;
                const stainColors = ent.tuskStainColors;
                const stainingActive = (typeof tuskStainingEnabled === 'undefined' || tuskStainingEnabled);
                if (!ng.tuskDecalGfx || !stainingActive || decalLvl <= 0.001 || !stainColors || stainColors.length === 0) return;

                const g = ng.tuskDecalGfx;
                g.visible = true;
                g.position.set(rx, ry);
                g.rotation = ent.angle;

                const len = tuskLen, halfBaseW = baseWidth * 0.19;
                const lvl = Math.max(0, Math.min(3.0, decalLvl));
                const spProg = (ent.tuskSplatterAnimTimer > 0) ? Math.min(1.0, Math.max(0, 1.0 - (ent.tuskSplatterAnimTimer / 0.35))) : 1.0;
                const cNewCol = stainColors[stainColors.length - 1];
                const cMidCol = stainColors.length >= 2 ? stainColors[stainColors.length - 2] : '';
                const cOldCol = stainColors.length >= 3 ? stainColors[stainColors.length - 3] : '';
                const decalKey = `${len.toFixed(1)}|${baseWidth.toFixed(1)}|${lvl.toFixed(3)}|${spProg.toFixed(3)}|${cNewCol}|${cMidCol}|${cOldCol}|${ent.latestPlasteredColor || ''}|${ent.tuskFadingColor || ''}`;
                if (g._lastDecalKey === decalKey) {
                    return;
                }
                g._lastDecalKey = decalKey;
                g.clear();
                const burstEase = spProg < 1.0 ? (1.0 - Math.pow(1.0 - spProg, 3)) : 1.0;
                const totalCov = lvl <= 1.0 ? lvl * 0.15 : (lvl <= 2.0 ? 0.15 + (lvl - 1.0) * 0.30 : 0.45 + (lvl - 2.0) * 0.35);
                const stainMinX = Math.max(0, len * (1.0 - totalCov));

                const cNew = _hexToNum(stainColors[stainColors.length - 1], 0xef4444);
                const cMid = stainColors.length >= 2 ? _hexToNum(stainColors[stainColors.length - 2], cNew) : cNew;
                const cOld = stainColors.length >= 3 ? _hexToNum(stainColors[stainColors.length - 3], cMid) : cMid;
                const colL3 = ent.latestPlasteredColor ? _hexToNum(ent.latestPlasteredColor, cNew) : cNew;

                const drawWash = (x0, x1, colNum, peakA) => {
                    const mn = Math.max(0, Math.min(len, x0)), mx = Math.max(mn, Math.min(len, x1));
                    const fw = mx - mn;
                    if (fw <= 0.001 || peakA <= 0.001) return;
                    const m1 = mn + fw * 0.35, m2 = mn + fw * 0.70;
                    const segs = [[mn, m1, 0.30], [m1, m2, 0.70], [m2, mx, 0.95]];
                    g.lineStyle(0);
                    for (let si = 0; si < 3; si++) {
                        const xa = segs[si][0], xb = segs[si][1], wa = halfBaseW * (1 - xa / len), wb = halfBaseW * (1 - xb / len);
                        g.beginFill(colNum, peakA * segs[si][2]);
                        g.moveTo(xa, -wa); g.lineTo(xb, -wb); g.lineTo(xb, wb); g.lineTo(xa, wa); g.closePath();
                        g.endFill();
                    }
                };

                if (lvl <= 1.0) {
                    drawWash(stainMinX, len, cNew, Math.min(0.65, 0.35 + lvl * 0.30));
                } else if (lvl <= 2.0) {
                    const b30 = len * 0.70;
                    if (b30 + len * 0.02 > stainMinX) drawWash(stainMinX, b30 + len * 0.02, cMid, Math.min(0.60, 0.30 + (lvl - 1.0) * 0.30));
                    const dCov2 = (0.15 + (lvl - 1.0) * 0.15) * (spProg < 1.0 ? Math.max(0.18, burstEase) : 1.0);
                    const l2m = Math.max(b30, len * (1.0 - dCov2));
                    if (len > l2m) drawWash(l2m, len, cNew, Math.max(0, Math.min(0.68, (lvl - 1.0) * 0.68)));
                } else {
                    const b60 = len * 0.40, b30 = len * 0.70, rFade = Math.max(0, Math.min(1.0, lvl - 2.0));
                    if (b60 + len * 0.03 > stainMinX && rFade > 0.001) {
                        if (ent.tuskFadingColor && spProg < 1.0) drawWash(stainMinX, b60 + len * 0.03, _hexToNum(ent.tuskFadingColor, cOld), (1.0 - spProg) * 0.55 * rFade);
                        drawWash(stainMinX, b60 + len * 0.03, cOld, ((ent.tuskFadingColor && spProg < 1.0) ? spProg * 0.52 : 0.52) * rFade);
                    }
                    drawWash(Math.max(stainMinX, b60 - len * 0.02), b30 + len * 0.02, cMid, 0.60);
                    const l3m = Math.max(b30, len * (1.0 - 0.30 * (spProg < 1.0 ? Math.max(0.18, burstEase) : 1.0)));
                    if (len > l3m) drawWash(l3m, len, colL3, Math.max(0.55, Math.min(0.72, 0.55 + (lvl - 2.0) * 0.17)));
                }

                // Spearhead tip cap
                const tipCov = Math.min(0.14, totalCov * 0.7), tipMinX = len * (1.0 - tipCov), tipMinW = halfBaseW * (1.0 - tipMinX / len);
                if (tipMinW > 0.05) {
                    const tipA = Math.min(0.95, 0.65 + lvl * 0.30);
                    g.lineStyle(0);
                    g.beginFill(cNew, tipA);
                    g.moveTo(tipMinX, -tipMinW); g.lineTo(tipMinX + len * 0.018, -tipMinW * 0.45); g.lineTo(tipMinX - len * 0.008, 0);
                    g.lineTo(tipMinX + len * 0.022, tipMinW * 0.50); g.lineTo(tipMinX, tipMinW);
                    g.lineTo(len, 0); g.closePath(); g.endFill();

                    const cX = tipMinX + (len - tipMinX) * 0.35, cW = halfBaseW * (1.0 - cX / len) * 0.75;
                    g.beginFill(_darkenNum(cNew, 0.50), tipA * 0.65);
                    g.moveTo(cX, -cW); g.lineTo(cX + len * 0.01, 0); g.lineTo(cX, cW); g.lineTo(len, 0); g.closePath(); g.endFill();
                }

                // Helical ridges & organic splatter blooms clamped cleanly inside tusk cone
                const maxTier = lvl <= 1.0 ? 1 : (lvl <= 2.0 ? 2 : 3);
                for (let r = 0; r < _DECAL_RIDGES.length; r++) {
                    const rd = _DECAL_RIDGES[r];
                    if (rd.tier > maxTier) continue;
                    const cx = len * rd.u;
                    if (cx < stainMinX) continue;
                    const w = halfBaseW * (1.0 - rd.u * 0.72);
                    const rc = (rd.u >= 0.70) ? colL3 : (rd.u >= 0.40 ? cMid : cOld);
                    const fd = Math.min(1.0, (cx - stainMinX) / (len * 0.05));
                    g.lineStyle(1.4, rc, 0.80 * fd);
                    g.moveTo(cx - w * 0.55, -w);
                    g.quadraticCurveTo(cx + w * 0.15, 0, cx + w * 0.55, w);
                }
                g.lineStyle(0);
                for (let b = 0; b < _DECAL_BLOOMS.length; b++) {
                    const bl = _DECAL_BLOOMS[b];
                    if (bl.tier > maxTier) continue;
                    const px = len * bl.nx;
                    if (px < stainMinX) continue;
                    const bc = (bl.nx >= 0.70) ? colL3 : (bl.nx >= 0.40 ? cMid : cOld);
                    const fd = Math.min(1.0, (px - stainMinX) / (len * 0.04));
                    const w = halfBaseW * (1.0 - bl.nx);
                    const py = Math.max(-w * 0.65, Math.min(w * 0.65, bl.ny * w));
                    const effR = Math.min(bl.baseR, Math.max(0.7, w * 0.72));
                    g.beginFill(_darkenNum(bc, 0.52), 0.75 * fd);
                    g.drawCircle(px, py, effR * 1.15);
                    g.endFill();
                    g.beginFill(bc, 0.92 * fd);
                    g.drawCircle(px, py, effR * 0.9);
                    for (let li = 0; li < bl.lobes.length; li++) {
                        const lb = bl.lobes[li];
                        const lpx = Math.max(0, Math.min(len - 1, px + lb.dx));
                        const lw = halfBaseW * (1.0 - lpx / len);
                        const lpy = Math.max(-lw * 0.72, Math.min(lw * 0.72, py + lb.dy));
                        g.drawCircle(lpx, lpy, Math.min(lb.r, lw * 0.55));
                    }
                    g.endFill();
                }
            }

            _drawCapeAndTailBandGfx(fx, ent, workNodes, tangents, count, isZ, isDodgeball) {
                const v = ent.visualVariant;
                if (!v) return;
                const hasTail = (ent.hasTail !== undefined) ? Boolean(ent.hasTail) : (ent.isHealing === 0 && !ent.hasPermanentStump);
                if (v.capeType > 0 && count > 4 && !isDodgeball) {
                    const cType = v.capeType, nNeck = workNodes[1], nMid = workNodes[Math.min(count - 1, 4)], nBack = workNodes[Math.min(count - 1, 6)];
                    const a1 = tangents[1] ? Math.atan2(tangents[1].ty, tangents[1].tx) : (ent.angle || 0);
                    const a2 = tangents[Math.min(count - 1, 6)] ? Math.atan2(tangents[Math.min(count - 1, 6)].ty, tangents[Math.min(count - 1, 6)].tx) : (ent.angle || 0);
                    const nx1 = -Math.sin(a1), ny1 = Math.cos(a1), nx2 = -Math.sin(a2), ny2 = Math.cos(a2);
                    if (cType === 1) {
                        fx.lineStyle(1.6, isZ ? 0x1c0404 : 0x7f1d1d, 1.0);
                        fx.beginFill(isZ ? 0x450a0a : 0xdc2626, 1.0);
                        fx.moveTo(nNeck.x + nx1 * (nNeck.radius * 0.72), nNeck.y + ny1 * (nNeck.radius * 0.72));
                        fx.quadraticCurveTo(nMid.x + nx1 * (nMid.radius * 1.15), nMid.y + ny1 * (nMid.radius * 1.15), nBack.x + nx2 * (nBack.radius * 1.35), nBack.y + ny2 * (nBack.radius * 1.35));
                        if (isZ) fx.lineTo(nBack.x + Math.cos(a2) * 6, nBack.y + Math.sin(a2) * 6);
                        fx.lineTo(nBack.x - nx2 * (nBack.radius * 1.35), nBack.y - ny2 * (nBack.radius * 1.35));
                        fx.quadraticCurveTo(nMid.x - nx1 * (nMid.radius * 1.15), nMid.y - ny1 * (nMid.radius * 1.15), nNeck.x - nx1 * (nNeck.radius * 0.72), nNeck.y - ny1 * (nNeck.radius * 0.72));
                        fx.closePath(); fx.endFill();
                    } else if (cType === 2) {
                        fx.lineStyle(3.0, isZ ? 0x292524 : 0x1e293b, 1.0);
                        const idxs = [1, 3];
                        for (let k = 0; k < 2; k++) {
                            const si = idxs[k];
                            if (si < count) {
                                const sn = workNodes[si], st = tangents[si], snx = -st.ty * sn.radius * 0.92, sny = st.tx * sn.radius * 0.92;
                                fx.moveTo(sn.x - snx, sn.y - sny); fx.lineTo(sn.x + snx, sn.y + sny);
                            }
                        }
                    } else if (cType === 3) {
                        const bnx = nx1, bny = ny1, bfx = Math.cos(a1), bfy = Math.sin(a1);
                        fx.lineStyle(1.5, isZ ? 0x451a03 : 0x78350f, 1.0);
                        fx.beginFill(isZ ? 0x78350f : 0xf59e0b, 1.0);
                        fx.moveTo(nNeck.x + bnx * (nNeck.radius * 0.85), nNeck.y + bny * (nNeck.radius * 0.85));
                        fx.lineTo(nNeck.x - bfx * 14, nNeck.y - bfy * 14);
                        fx.lineTo(nNeck.x - bnx * (nNeck.radius * 0.85), nNeck.y - bny * (nNeck.radius * 0.85));
                        fx.closePath(); fx.endFill();
                    }
                }
                if (v.hasTailBand && hasTail && count >= 3) {
                    const tn = workNodes[count - 2], tPrev = workNodes[Math.max(0, count - 3)];
                    const ta = Math.atan2(tPrev.y - tn.y, tPrev.x - tn.x);
                    const tnx = -Math.sin(ta) * tn.radius * 0.95, tny = Math.cos(ta) * tn.radius * 0.95;
                    fx.lineStyle(2.6, isZ ? 0x78350f : 0xfacc15, 1.0);
                    fx.moveTo(tn.x - tnx, tn.y - tny); fx.lineTo(tn.x + tnx, tn.y + tny);
                }
            }

            _syncAllWhaleDetails(ng, ent, workNodes, tangents, leftBorder, rightBorder, count, tintNum, shadeAlphas) {
                const isRagdoll = Boolean(ent._isRagdollPiece);
                const hasHead = (ent.hasHead !== undefined) ? Boolean(ent.hasHead) : true;
                const keepCosmetics = !isRagdoll || (typeof ragdollKeepCosmeticsEnabled === 'undefined' || ragdollKeepCosmeticsEnabled);
                const head = workNodes[0], n1 = workNodes[1] || head;
                const baseWidth = ent.baseWidth || 28;
                const tuskLen = (ent.hasTusk === false) ? 0 : (ent.tuskLength || 42);
                const headAng = (isRagdoll && tangents[0]) ? Math.atan2(tangents[0].ty, tangents[0].tx) : (ent.angle || 0);
                const cosA = Math.cos(headAng), sinA = Math.sin(headAng);
                const hPerpX = -sinA, hPerpY = cosA;

                this._syncBodyDetails(ng, ent, workNodes, tangents, leftBorder, rightBorder, count, tintNum);
                this._syncDodgeballJersey(ng, ent, workNodes, tangents, count, cosA, sinA);
                this._syncFinsAndBoosters(ng, ent, workNodes, tangents, count, tintNum, shadeAlphas);

                // Blowhole
                if (!hasHead || ent.isMothership) {
                    ng.blowhole.visible = false;
                } else {
                    const bhTex = ent.isRobo ? (this.roboBlowholeTexture || this.blowholeTexture)
                        : (ent.isZombie ? (this.zombieBlowholeTexture || this.blowholeTexture) : this.blowholeTexture);
                    ng.blowhole.visible = Boolean(bhTex);
                    if (ng.blowhole.visible) {
                        ng.blowhole.texture = bhTex;
                        ng.blowhole.position.set(head.x * 0.65 + n1.x * 0.35, head.y * 0.65 + n1.y * 0.35);
                        ng.blowhole.rotation = Math.atan2(head.y - n1.y, head.x - n1.x);
                        ng.blowhole.scale.set(Math.max(2.4, baseWidth * 0.08) / 8.0, Math.max(1.6, baseWidth * 0.05) / 5.0);
                    }
                }

                // Tusk + 3-Tier Decals
                if (!hasHead) {
                    ng.tusk.visible = false;
                    if (ng.tuskDecalGfx) ng.tuskDecalGfx.visible = false;
                } else {
                    this._syncTuskAndDecals(ng, ent, head, cosA, sinA, tuskLen, baseWidth);
                }

                // Robo Head Grilles
                if (hasHead && ent.isRobo && !ent.isMothership && this.roboHeadFillTextures && this.roboHeadFrameTextures) {
                    const styleIdx = (ent.visualVariant && ent.visualVariant.roboHeadStyle !== undefined) ? (ent.visualVariant.roboHeadStyle % 4) : 0;
                    const themeMain = ent.aiRole === 'HARVESTING' ? 0x22c55e : (ent.aiRole === 'ROBO_DEFEND' ? 0x0ea5e9 : 0xef4444);
                    const scH = (head.radius / 28) * 0.5;
                    if (ng.roboHeadFill) {
                        ng.roboHeadFill.texture = this.roboHeadFillTextures[styleIdx];
                        ng.roboHeadFill.visible = Boolean(ng.roboHeadFill.texture);
                        ng.roboHeadFill.tint = themeMain;
                        ng.roboHeadFill.position.set(head.x, head.y);
                        ng.roboHeadFill.rotation = headAng;
                        ng.roboHeadFill.scale.set(scH);
                    }
                    if (ng.roboHeadFrame) {
                        ng.roboHeadFrame.texture = this.roboHeadFrameTextures[styleIdx];
                        ng.roboHeadFrame.visible = Boolean(ng.roboHeadFrame.texture);
                        ng.roboHeadFrame.position.set(head.x, head.y);
                        ng.roboHeadFrame.rotation = headAng;
                        ng.roboHeadFrame.scale.set(scH);
                    }
                } else {
                    if (ng.roboHeadFill) ng.roboHeadFill.visible = false;
                    if (ng.roboHeadFrame) ng.roboHeadFrame.visible = false;
                }

                const fx = ng.fxGfx;
                const headInkSlot = (hasHead && ent.inkedSegments && ent.inkedSegments.length > 0 && ent.inkedSegments[0] && ent.inkedSegments[0].active)
                    ? ent.inkedSegments[0]
                    : null;
                const rawTelType = (!isRagdoll && ent.dashTelegraphType && ent.dashTelegraphType !== 'none') ? ent.dashTelegraphType : 'none';
                const rawTelProg = (rawTelType !== 'none') ? Math.max(0.0, Math.min(1.0, Number(ent.dashTelegraphProgress) || 0.0)) : 0.0;
                const mineScaredProg = (!isRagdoll && ent.mineScaredProgress > 0.01) ? Math.max(0.0, Math.min(1.0, Number(ent.mineScaredProgress) || 0.0)) : 0.0;
                const useMineScaredEye = (mineScaredProg > 0.01 && (rawTelType === 'none' || rawTelProg < mineScaredProg));
                const telType = useMineScaredEye ? 'reverse' : rawTelType;
                const telProg = useMineScaredEye ? mineScaredProg : rawTelProg;
                const telEase = (telProg > 0.01) ? (telProg * telProg * (3.0 - 2.0 * telProg)) : 0.0;
                const isOrganicRagDaze = Boolean(isRagdoll && !ent.isRobo && !ent.isZombie && !ent.isMothership && (ent.hasPermanentDaze || ent.hasDazedEyes));
                const dazeValForEye = (!ent.isRobo && !ent.isZombie && !ent.isMothership)
                    ? (isRagdoll
                        ? (isOrganicRagDaze ? Math.max(0, Math.min(100, Number(ent.dazeValueAtDeath) || (ent.hasPermanentDaze ? 50 : 0))) : 0)
                        : Math.max(0, Math.min(100, Number(ent.dazeValue) || 0)))
                    : 0;
                const dazeEyeClose = (!ent.isRobo && !ent.isZombie && !ent.isMothership)
                    ? (isRagdoll
                        ? (isOrganicRagDaze
                            ? ((typeof ent.dazeEyeClosure === 'number')
                                ? Math.max(0.0, Math.min(1.0, ent.dazeEyeClosure))
                                : (dazeValForEye >= 80 ? 1.0 : (dazeValForEye <= 30 ? 0.0 : (dazeValForEye - 30.0) / 50.0)))
                            : 0.0)
                        : ((typeof ent.dazeEyeClosure === 'number')
                            ? Math.max(0.0, Math.min(1.0, ent.dazeEyeClosure))
                            : (dazeValForEye >= 80 ? 1.0 : (dazeValForEye <= 30 ? 0.0 : (dazeValForEye - 30.0) / 50.0))))
                    : 0.0;
                const _flSt = ent.flippers ? ent.flippers.left : null;
                const _frSt = ent.flippers ? ent.flippers.right : null;
                const _flInk = ent.inkedFlippers ? ent.inkedFlippers.left : null;
                const _frInk = ent.inkedFlippers ? ent.inkedFlippers.right : null;
                const _flArm = ent.flipperArmor ? ent.flipperArmor.left : null;
                const _frArm = ent.flipperArmor ? ent.flipperArmor.right : null;
                const hasFlipperStateFx = Boolean(
                    (_flSt && (_flSt.severed || _flSt.hp < (_flSt.maxHp || 100) || _flSt.regrowAnim < 0.999 || _flSt.damageFlash > 0.01)) ||
                    (_frSt && (_frSt.severed || _frSt.hp < (_frSt.maxHp || 100) || _frSt.regrowAnim < 0.999 || _frSt.damageFlash > 0.01)) ||
                    (_flInk && _flInk.active) ||
                    (_frInk && _frInk.active) ||
                    (_flArm && _flArm.hp > 0) ||
                    (_frArm && _frArm.hp > 0)
                );
                const _headArm = (hasHead && Array.isArray(ent.segmentArmor) && ent.segmentArmor[0] && ent.segmentArmor[0].hp > 0)
                    ? ent.segmentArmor[0]
                    : null;
                const hasFxVector = Boolean(
                    ent.isMothership ||
                    (!isRagdoll && (ent.inLoveTimer > 0 || ent.inLoveWearOffActive)) ||
                    _headArm ||
                    headInkSlot ||
                    telEase > 0.01 ||
                    (dazeEyeClose > 0.01 && dazeEyeClose < 0.98) ||
                    (ent.isRobo && ent.visualVariant && ent.visualVariant.hasAngler && ent.visualVariant.anglerNodes && ent.visualVariant.anglerNodes.length > 1) ||
                    (isRagdoll && ent.isZombie) ||
                    hasFlipperStateFx
                );
                if (fx._hasFxContent || hasFxVector) {
                    fx.clear();
                    fx._hasFxContent = false;
                }
                fx.visible = true;
                if (ng.hatSprite) ng.hatSprite.visible = false;
                if (ng.stalkGlowSprite) ng.stalkGlowSprite.visible = false;

                // Flipper bruises, cuts, severed stumps & regrowth FX (drawn above fin sprites)
                if (hasFlipperStateFx) {
                    this._drawFlipperDamageStumpsAndRegrowGfx(fx, ent, workNodes, tangents, count, tintNum);
                    fx._hasFxContent = true;
                }

                if (!hasHead) {
                    ng.eyeWL.visible = false; ng.eyeWR.visible = false; ng.pupL.visible = false; ng.pupR.visible = false;
                    if (!ent.isRobo && !ent.isMothership && keepCosmetics && ent.visualVariant && (ent.visualVariant.capeType > 0 || ent.visualVariant.hasTailBand)) {
                        fx._hasFxContent = true;
                        this._drawCapeAndTailBandGfx(fx, ent, workNodes, tangents, count, Boolean(ent.isZombie), (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL'));
                    } else if (!fx._hasFxContent) {
                        fx.visible = false;
                    }
                    return;
                }

                // Eyes (Mothership / Robo / Zombie / Organic + Corpse Variants)
                const isHurt = typeof ent.isInjured === 'function' ? ent.isInjured() : Boolean(ent.wasInjured || ent.isHurt || ent.isHealing === 1 || (ent.maxHealth > 1 && ent.health < ent.maxHealth));
                let expr = 'NORMAL';
                if (isRagdoll) expr = (ent.hasPermanentDaze || (ent.hasDazedEyes && (ent.dazeValueAtDeath || 0) >= 50)) ? 'DAZED' : (ent.hasDazedEyes ? 'NORMAL' : 'DEAD');
                else if (ent.isDazedFaceActive || (ent.dazeValue || 0) >= 50) expr = 'DAZED';
                else if (isHurt) expr = 'CRY';
                else if (ent.isDashing) expr = (typeof ent.isDashTowardsWhale === 'function' && ent.isDashTowardsWhale()) ? 'ATTACK_DASH' : 'NEUTRAL_DASH';
                else if (ent.rmbProtectTimer > 0) expr = 'RMB_DASH';

                const eyeFwd = (ent.isRobo ? baseWidth * 0.16 : baseWidth * 0.22);
                const eyeSide = (ent.isRobo ? baseWidth * 0.34 : baseWidth * 0.36);
                const elx = head.x + cosA * eyeFwd - hPerpX * eyeSide, ely = head.y + sinA * eyeFwd - hPerpY * eyeSide;
                const erx = head.x + cosA * eyeFwd + hPerpX * eyeSide, ery = head.y + sinA * eyeFwd + hPerpY * eyeSide;

                const _inLoveActive = (!isRagdoll && ent.inLoveTimer > 0);
                const _inLoveWear = (!isRagdoll && Boolean(ent.inLoveWearOffActive));
                const _inLoveWt = _inLoveWear ? (ent.inLoveWearOffTimer || 0) : 0;
                const _inLoveShowHearts = _inLoveActive || (_inLoveWear && _inLoveWt < 0.65);
                const _inLoveShattering = (_inLoveWear && _inLoveWt >= 0.65 && _inLoveWt < 0.98);
                const _inLoveForceBlink = (_inLoveWear && ((_inLoveWt >= 0.98 && _inLoveWt < 1.18) || (_inLoveWt >= 1.54 && _inLoveWt < 1.74)));

                if (_inLoveShowHearts) {
                    fx._hasFxContent = true;
                    ng.eyeWL.visible = false; ng.eyeWR.visible = false; ng.pupL.visible = false; ng.pupR.visible = false;
                    const nowMs = Date.now ? Date.now() : 0;
                    const cracked = (_inLoveWear && _inLoveWt < 0.65);
                    const crackT = cracked ? Math.min(1.0, _inLoveWt / 0.65) : 0;
                    const pulse = _inLoveActive ? (1.0 + 0.10 * Math.sin(nowMs * 0.011)) : (1.0 + 0.06 * crackT);
                    const hSz = Math.max(4.4, baseWidth * 0.175) * pulse;
                    const hScale = hSz / 16;
                    const hYOff = 2.45 * hScale; // Center heart curve symmetrically on exact eye socket!
                    const hRot = headAng - Math.PI * 0.5;
                    const cR = Math.cos(hRot), sR = Math.sin(hRot);
                    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
                        const shake = cracked ? (Math.sin(nowMs * 0.075 + sideIdx * 2.1) * (0.45 + 1.15 * crackT)) : 0;
                        const ex = (sideIdx === 0 ? elx : erx) + hPerpX * shake;
                        const ey = (sideIdx === 0 ? ely : ery) + hPerpY * shake;
                        // Trace directly via moveTo/lineTo/closePath (zero PixiJS v7 drawPolygon array-reference aliasing!)
                        fx.lineStyle(1.2, 0x7f1d1d, 1.0);
                        fx.beginFill(0xef4444, 1.0);
                        for (let k = 0; k < 12; k++) {
                            const t = (k / 12) * Math.PI * 2;
                            const hxL = 16 * Math.pow(Math.sin(t), 3) * hScale;
                            const hyL = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * hScale - hYOff;
                            const px = ex + hxL * cR - hyL * sR;
                            const py = ey + hxL * sR + hyL * cR;
                            if (k === 0) fx.moveTo(px, py);
                            else fx.lineTo(px, py);
                        }
                        fx.closePath();
                        fx.endFill();
                        fx.lineStyle(0);
                        fx.beginFill(0xfecaca, 0.85);
                        fx.drawCircle(ex + cosA * (hSz * 0.25) - hPerpX * (hSz * 0.20), ey + sinA * (hSz * 0.25) - hPerpY * (hSz * 0.20), Math.max(1.0, hSz * 0.20));
                        fx.endFill();
                        if (cracked) {
                            const crA = Math.min(1.0, 0.35 + crackT * 0.95);
                            fx.lineStyle(1.25 + crackT * 0.65, 0x18181b, crA);
                            fx.moveTo(ex + cosA * hSz * 0.68, ey + sinA * hSz * 0.68);
                            fx.lineTo(ex + hPerpX * hSz * 0.26, ey + hPerpY * hSz * 0.26);
                            fx.lineTo(ex - cosA * hSz * 0.32 - hPerpX * hSz * 0.16, ey - sinA * hSz * 0.32 - hPerpY * hSz * 0.16);
                            fx.lineTo(ex - cosA * hSz * 0.78 + hPerpX * hSz * 0.22, ey - sinA * hSz * 0.78 + hPerpY * hSz * 0.22);
                            if (crackT > 0.32) {
                                const brA = Math.min(1.0, (crackT - 0.32) / 0.35);
                                fx.lineStyle(1.0, 0x18181b, brA);
                                fx.moveTo(ex + hPerpX * hSz * 0.26, ey + hPerpY * hSz * 0.26);
                                fx.lineTo(ex + cosA * hSz * 0.12 + hPerpX * hSz * 0.72, ey + sinA * hSz * 0.12 + hPerpY * hSz * 0.72);
                                fx.moveTo(ex - cosA * hSz * 0.32 - hPerpX * hSz * 0.16, ey - sinA * hSz * 0.32 - hPerpY * hSz * 0.16);
                                fx.lineTo(ex - cosA * hSz * 0.15 - hPerpX * hSz * 0.76, ey - sinA * hSz * 0.15 - hPerpY * hSz * 0.76);
                            }
                            if (crackT > 0.60) {
                                fx.lineStyle(0.9, 0xfecaca, Math.min(1.0, (crackT - 0.60) / 0.35));
                                fx.moveTo(ex + cosA * hSz * 0.48, ey + sinA * hSz * 0.48);
                                fx.lineTo(ex - cosA * hSz * 0.48, ey - sinA * hSz * 0.48);
                            }
                        }
                    }
                } else if (_inLoveShattering) {
                    fx._hasFxContent = true;
                    ng.eyeWL.visible = false; ng.eyeWR.visible = false; ng.pupL.visible = false; ng.pupR.visible = false;
                    // Visible split heart fragments flying outward from each eye socket right on the face!
                    const shT = Math.max(0, Math.min(1.0, (_inLoveWt - 0.65) / 0.33));
                    const easeOut = 1.0 - (1.0 - shT) * (1.0 - shT);
                    const fragAlpha = Math.max(0, 1.0 - shT * 1.15);
                    const hSz = Math.max(4.4, baseWidth * 0.175);
                    if (fragAlpha > 0.02) {
                        for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
                            const ex = sideIdx === 0 ? elx : erx;
                            const ey = sideIdx === 0 ? ely : ery;
                            if (shT < 0.65) {
                                fx.lineStyle(Math.max(0.8, 1.8 * (1.0 - shT)), 0xfecaca, fragAlpha * 0.85);
                                fx.drawCircle(ex, ey, hSz * (0.7 + easeOut * 1.9));
                            }
                            for (let q = 0; q < 4; q++) {
                                const qa = headAng + q * (Math.PI * 0.5) + 0.38 + sideIdx * 0.3;
                                const dist = easeOut * hSz * 2.9;
                                const qx = ex + Math.cos(qa) * dist;
                                const qy = ey + Math.sin(qa) * dist;
                                const qs = hSz * 0.62 * (1.0 - shT * 0.42);
                                const qr = qa + shT * (q % 2 === 0 ? 1.8 : -1.8);
                                const uqx = Math.cos(qr), uqy = Math.sin(qr);
                                const nqx = -uqy, nqy = uqx;
                                fx.lineStyle(1.0, 0x7f1d1d, fragAlpha);
                                fx.beginFill(0xef4444, fragAlpha);
                                fx.moveTo(qx + uqx * qs, qy + uqy * qs);
                                fx.lineTo(qx + nqx * (qs * 0.72), qy + nqy * (qs * 0.72));
                                fx.lineTo(qx - uqx * (qs * 0.68), qy - uqy * (qs * 0.68));
                                fx.closePath();
                                fx.endFill();
                            }
                        }
                    }
                } else if (ent.isMothership) {
                    ng.eyeWL.visible = false; ng.eyeWR.visible = false; ng.pupL.visible = false; ng.pupR.visible = false;
                } else if (ent.isRobo) {
                    const lensCol = (telType === 'reverse' && telEase > 0.05) ? 0xf59e0b
                        : (ent.aiRole === 'HARVESTING' ? 0x22c55e : (ent.aiRole === 'ROBO_DEFEND' ? 0x38bdf8 : 0xef4444));
                    const roboScaleX = 0.25 * (telType === 'forward' ? (1.0 - 0.36 * telEase) : (telType === 'reverse' ? (1.0 + 0.14 * telEase) : 1.0));
                    const roboScaleY = 0.25 * (telType === 'forward' ? (1.0 + 0.10 * telEase) : (telType === 'reverse' ? (1.0 + 0.18 * telEase) : 1.0));
                    const roboShift = (telType === 'sideways') ? ((ent.dashTelegraphSide >= 0 ? 1 : -1) * 1.1 * telEase) : 0;
                    ng.pupL.visible = false; ng.pupR.visible = false;
                    ng.eyeWL.texture = this.roboEyeLensTexture || this.eyeWhiteTexture;
                    ng.eyeWR.texture = ng.eyeWL.texture;
                    ng.eyeWL.tint = lensCol; ng.eyeWR.tint = lensCol;
                    ng.eyeWL.visible = true; ng.eyeWR.visible = true;
                    ng.eyeWL.position.set(elx + hPerpX * roboShift, ely + hPerpY * roboShift); ng.eyeWL.rotation = headAng; ng.eyeWL.scale.set(roboScaleX, roboScaleY);
                    ng.eyeWR.position.set(erx + hPerpX * roboShift, ery + hPerpY * roboShift); ng.eyeWR.rotation = headAng; ng.eyeWR.scale.set(roboScaleX, roboScaleY);
                } else if (ent.isZombie) {
                    if (isRagdoll) {
                        ng.eyeWL.visible = false; ng.eyeWR.visible = false; ng.pupL.visible = false; ng.pupR.visible = false;
                        for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
                            const side = sideIdx === 0 ? -1 : 1;
                            const ex = side < 0 ? elx : erx, ey = side < 0 ? ely : ery;
                            fx.lineStyle(0); fx.beginFill(0x0f172a, 1.0); fx.drawCircle(ex, ey, 2.2); fx.endFill();
                            fx.lineStyle(1.3, 0x1e293b, 1.0);
                            fx.moveTo(ex - cosA * 2.2 - hPerpX * (side * 2.5), ey - sinA * 2.2 - hPerpY * (side * 2.5));
                            fx.lineTo(ex + cosA * 2.2 + hPerpX * (side * 1.8), ey + sinA * 2.2 + hPerpY * (side * 1.8));
                            if (side === -1) {
                                fx.lineStyle(1.4, 0xdc2626, 1.0);
                                fx.moveTo(ex + cosA * 3.5 - hPerpX * 3.0, ey + sinA * 3.5 - hPerpY * 3.0);
                                fx.lineTo(ex - cosA * 3.5 + hPerpX * 3.0, ey - sinA * 3.5 + hPerpY * 3.0);
                            }
                        }
                    } else {
                        ng.pupL.visible = false; ng.pupR.visible = false;
                        ng.eyeWL.tint = 0xffffff; ng.eyeWR.tint = 0xffffff;
                        ng.eyeWL.texture = this.zombieEyeScratchTexture || this.eyePupilTexture;
                        ng.eyeWR.texture = this.zombieEyeDotTexture || this.eyePupilTexture;
                        ng.eyeWL.visible = Boolean(ng.eyeWL.texture);
                        ng.eyeWR.visible = Boolean(ng.eyeWR.texture);
                        ng.eyeWL.position.set(elx, ely); ng.eyeWL.rotation = headAng; ng.eyeWL.scale.set(0.25, -0.25);
                        ng.eyeWR.position.set(erx, ery); ng.eyeWR.rotation = headAng; ng.eyeWR.scale.set(0.25, 0.25);
                    }
                } else if (expr === 'DEAD') {
                    const dv = (ent.deathFaceVariant !== undefined) ? ent.deathFaceVariant : 0;
                    ng.eyeWL.visible = false; ng.eyeWR.visible = false; ng.pupL.visible = false; ng.pupR.visible = false;
                    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
                        const side = sideIdx === 0 ? -1 : 1;
                        const ex = side < 0 ? elx : erx, ey = side < 0 ? ely : ery;
                        const oxSide = hPerpX * side, oySide = hPerpY * side;
                        if (dv === 0) {
                            fx.lineStyle(1.8, 0x0f172a, 1.0);
                            fx.moveTo(ex - cosA * 3.4 - oxSide * 3.0, ey - sinA * 3.4 - oySide * 3.0);
                            fx.lineTo(ex + cosA * 3.4 + oxSide * 3.0, ey + sinA * 3.4 + oySide * 3.0);
                            fx.moveTo(ex + cosA * 3.4 - oxSide * 3.0, ey + sinA * 3.4 - oySide * 3.0);
                            fx.lineTo(ex - cosA * 3.4 + oxSide * 3.0, ey - sinA * 3.4 + oySide * 3.0);
                        } else if (dv === 1) {
                            fx.lineStyle(0);
                            fx.beginFill(0xffffff, 1.0); fx.drawCircle(ex, ey, 3.6); fx.endFill();
                            fx.beginFill(0x0f172a, 1.0); fx.drawCircle(ex - cosA * 0.4, ey - sinA * 0.4, 2.3); fx.endFill();
                        } else if (dv === 2) {
                            const inX = -oxSide, inY = -oySide;
                            fx.lineStyle(0);
                            fx.beginFill(0xffffff, 1.0);
                            fx.moveTo(ex - cosA * 3.5, ey - sinA * 3.5);
                            fx.quadraticCurveTo(ex + oxSide * 3.6, ey + oySide * 3.6, ex + cosA * 3.5, ey + sinA * 3.5);
                            fx.quadraticCurveTo(ex - inX * 0.4, ey - inY * 0.4, ex - cosA * 3.5, ey - sinA * 3.5);
                            fx.closePath(); fx.endFill();
                            fx.beginFill(0x0f172a, 1.0); fx.drawCircle(ex - cosA * 0.6 + oxSide * 1.0, ey - sinA * 0.6 + oySide * 1.0, 1.4); fx.endFill();
                        } else {
                            const inX = -oxSide, inY = -oySide;
                            fx.lineStyle(1.8, 0x0f172a, 1.0);
                            fx.moveTo(ex - cosA * 3.2, ey - sinA * 3.2);
                            fx.quadraticCurveTo(ex - inX * 1.6, ey - inY * 1.6, ex + cosA * 3.2, ey + sinA * 3.2);
                        }
                    }
                } else {
                    let blinkRatio = 0;
                    if (!isRagdoll && ent.isBlinking && ent.blinkDuration > 0) blinkRatio = Math.sin(Math.min(1.0, Math.max(0.0, ent.blinkElapsed / ent.blinkDuration)) * Math.PI);
                    const isDazeEyesClosed = (dazeValForEye >= 80) || (dazeEyeClose >= 0.98);
                    const canDazeBlink = !isRagdoll && (dazeValForEye < 80);
                    const isFullBlink = _inLoveForceBlink || isDazeEyesClosed || (canDazeBlink && blinkRatio >= 0.85 && telEase <= 0.05);
                    const useTelEye = (telEase > 0.01 && expr !== 'DAZED' && !isDazeEyesClosed);
                    const useDazeSquint = (!isFullBlink && dazeEyeClose > 0.01);
                    let texL = this.eyeWhiteTexture, texR = this.eyeWhiteTexture;
                    if (isFullBlink && this.eyeBlinkTexture) { texL = this.eyeBlinkTexture; texR = this.eyeBlinkTexture; }
                    else if (expr === 'DAZED' && this.eyeDazedTexture) { texL = this.eyeDazedTexture; texR = this.eyeDazedTexture; }
                    else if (useTelEye && telType === 'forward' && telEase > 0.45 && this.eyeTelegraphFwdTexture) { texL = this.eyeTelegraphFwdTexture; texR = this.eyeTelegraphFwdTexture; }
                    else if (useTelEye && telType === 'reverse' && telEase > 0.35 && this.eyeTelegraphRevTexture) { texL = this.eyeTelegraphRevTexture; texR = this.eyeTelegraphRevTexture; }
                    else if (useTelEye && telType === 'sideways' && telEase > 0.35 && this.eyeTelegraphSideTexture) { texL = this.eyeTelegraphSideTexture; texR = this.eyeTelegraphSideTexture; }
                    else if (expr === 'ATTACK_DASH' && this.eyeAttackTexture) { texL = this.eyeAttackTexture; texR = this.eyeAttackTexture; }
                    else if (expr === 'NEUTRAL_DASH' && this.eyeNeutralTexture) { texL = this.eyeNeutralTexture; texR = this.eyeNeutralTexture; }
                    else if (expr === 'RMB_DASH' && this.eyeRmbLeftTexture && this.eyeRmbRightTexture) { texL = this.eyeRmbLeftTexture; texR = this.eyeRmbRightTexture; }
                    else if (expr === 'CRY' && this.eyeCryTexture) { texL = this.eyeCryTexture; texR = this.eyeCryTexture; }

                    let eyeSX = 0.25, eyeSY = 0.25;
                    if (useTelEye) {
                        if (telType === 'forward') {
                            // Continuum squint: close horizontally across the face (narrow front-to-back axis)
                            eyeSX = 0.25 * (1.0 - 0.60 * telEase);
                            eyeSY = 0.25 * (1.0 + 0.08 * telEase);
                        } else if (telType === 'reverse') {
                            // Continuum scared/shocked: widen sclera smoothly
                            eyeSX = 0.25 * (1.0 + 0.10 * telEase);
                            eyeSY = 0.25 * (1.0 + 0.16 * telEase);
                        } else if (telType === 'sideways') {
                            // Focused side-glance tension
                            eyeSX = 0.25 * (1.0 + 0.04 * telEase);
                            eyeSY = 0.25 * (1.0 - 0.10 * telEase);
                        }
                    }
                    if (useDazeSquint) {
                        // Daze squint (30%..80%) and slow reopen (<80%): close horizontally across the face
                        const dazeSX = 0.25 * (1.0 - 0.88 * dazeEyeClose);
                        if (dazeSX < eyeSX) eyeSX = dazeSX;
                    }
                    // Allow mid-blink narrowing smoothly while under 80% daze
                    if (canDazeBlink && !isFullBlink && blinkRatio > 0.01) {
                        const blinkSX = 0.25 * Math.max(0.12, 1.0 - blinkRatio * 0.90);
                        if (blinkSX < eyeSX) eyeSX = blinkSX;
                    }

                    ng.eyeWL.tint = 0xffffff; ng.eyeWR.tint = 0xffffff;
                    if (texL) ng.eyeWL.texture = texL;
                    if (texR) ng.eyeWR.texture = texR;
                    ng.eyeWL.visible = Boolean(ng.eyeWL.texture); ng.eyeWR.visible = Boolean(ng.eyeWR.texture);
                    ng.eyeWL.position.set(elx, ely); ng.eyeWL.rotation = headAng; ng.eyeWL.scale.set(eyeSX, -eyeSY);
                    ng.eyeWR.position.set(erx, ery); ng.eyeWR.rotation = headAng; ng.eyeWR.scale.set(eyeSX, eyeSY);

                    ng.pupL.visible = !isFullBlink && Boolean(this.eyePupilTexture);
                    ng.pupR.visible = !isFullBlink && Boolean(this.eyePupilTexture);
                    if (!isFullBlink) {
                        const offX = (ent.pupilOffsetX !== undefined) ? ent.pupilOffsetX : cosA * 1.3;
                        const offY = (ent.pupilOffsetY !== undefined) ? ent.pupilOffsetY : sinA * 1.3;
                        if (expr === 'DAZED') {
                            const dPupSX = 0.25 * (1.4 / 1.9) * (useDazeSquint ? Math.max(0.25, 1.0 - 0.72 * dazeEyeClose) : 1.0);
                            const dPupSY = 0.25 * (1.4 / 1.9);
                            ng.pupL.position.set(elx - cosA * 1.0 - hPerpX * 1.8, ely - sinA * 1.0 - hPerpY * 1.8);
                            ng.pupR.position.set(erx - cosA * 1.0 + hPerpX * 1.8, ery - sinA * 1.0 + hPerpY * 1.8);
                            ng.pupL.scale.set(dPupSX, dPupSY); ng.pupR.scale.set(dPupSX, dPupSY);
                        } else if (useTelEye) {
                            if (telType === 'forward') {
                                const pmF = 1.0 - 0.18 * telEase;
                                const shiftX = cosA * (1.1 * telEase);
                                const shiftY = sinA * (1.1 * telEase);
                                ng.pupL.position.set(elx + offX * (1.0 - telEase) + shiftX, ely + offY * (1.0 - telEase) + shiftY);
                                ng.pupR.position.set(erx + offX * (1.0 - telEase) + shiftX, ery + offY * (1.0 - telEase) + shiftY);
                                ng.pupL.scale.set(0.25 * pmF); ng.pupR.scale.set(0.25 * pmF);
                            } else if (telType === 'reverse') {
                                const pmR = 1.0 - 0.34 * telEase;
                                const backX = -cosA * (0.45 * telEase);
                                const backY = -sinA * (0.45 * telEase);
                                ng.pupL.position.set(elx + offX * (1.0 - telEase) + backX, ely + offY * (1.0 - telEase) + backY);
                                ng.pupR.position.set(erx + offX * (1.0 - telEase) + backX, ery + offY * (1.0 - telEase) + backY);
                                ng.pupL.scale.set(0.25 * pmR); ng.pupR.scale.set(0.25 * pmR);
                            } else {
                                // Sideways dash: pupils dart sharply toward dashTelegraphSide (-1 left | +1 right)
                                const sDir = (ent.dashTelegraphSide >= 0) ? 1 : -1;
                                const dartX = hPerpX * (1.85 * sDir * telEase) + cosA * (0.35 * telEase);
                                const dartY = hPerpY * (1.85 * sDir * telEase) + sinA * (0.35 * telEase);
                                const pmS = 1.0 - 0.12 * telEase;
                                ng.pupL.position.set(elx + offX * (1.0 - telEase) + dartX, ely + offY * (1.0 - telEase) + dartY);
                                ng.pupR.position.set(erx + offX * (1.0 - telEase) + dartX, ery + offY * (1.0 - telEase) + dartY);
                                ng.pupL.scale.set(0.25 * pmS); ng.pupR.scale.set(0.25 * pmS);
                            }
                        } else {
                            let pm = 1.0, om = 1.0, op = 0.0;
                            if (expr === 'ATTACK_DASH' || expr === 'NEUTRAL_DASH') { pm = 1.8 / 1.9; om = 0.65; op = 0.6; }
                            else if (expr === 'RMB_DASH') { pm = 1.8 / 1.9; om = 0.7; op = 0.5; }
                            else if (expr === 'CRY') { pm = 1.6 / 1.9; om = 0.6; }
                            ng.pupL.position.set(elx + offX * om - hPerpX * op, ely + offY * om - hPerpY * op);
                            ng.pupR.position.set(erx + offX * om + hPerpX * op, ery + offY * om + hPerpY * op);
                            ng.pupL.scale.set(0.25 * pm); ng.pupR.scale.set(0.25 * pm);
                        }
                    }

                    // Continuum eyelid / brow overlays matching the concept sketch
                    if (useTelEye && !isFullBlink) {
                        const lineCol = 0x0f172a;
                        fx.lineStyle(1.35, lineCol, Math.min(1.0, telEase * 1.15));
                        for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
                            const side = sideIdx === 0 ? -1 : 1;
                            const ex = side < 0 ? elx : erx;
                            const ey = side < 0 ? ely : ery;
                            const outX = hPerpX * side, outY = hPerpY * side;
                            if (telType === 'forward') {
                                // Flat front & rear horizontal squint eyelid bars closing across the face
                                const halfLen = 3.85;
                                const lidDist = 3.4 - 1.75 * telEase;
                                fx.moveTo(ex - outX * halfLen + cosA * lidDist, ey - outY * halfLen + sinA * lidDist);
                                fx.lineTo(ex + outX * halfLen + cosA * lidDist, ey + outY * halfLen + sinA * lidDist);
                                fx.moveTo(ex - outX * halfLen - cosA * lidDist, ey - outY * halfLen - sinA * lidDist);
                                fx.lineTo(ex + outX * halfLen - cosA * lidDist, ey + outY * halfLen - sinA * lidDist);
                            } else if (telType === 'reverse') {
                                // Scared / worried angled eyebrows: outer end lower, inner end raised higher
                                const browBase = -5.1;
                                const halfLen = 3.2;
                                const tilt = 1.65 * telEase;
                                const ix = ex + outX * (browBase - tilt * 0.5) + cosA * (halfLen * 0.75);
                                const iy = ey + outY * (browBase - tilt * 0.5) + sinA * (halfLen * 0.75);
                                const oxB = ex + outX * (browBase + tilt) - cosA * (halfLen * 0.85);
                                const oyB = ey + outY * (browBase + tilt) - sinA * (halfLen * 0.85);
                                fx.moveTo(oxB, oyB);
                                fx.lineTo(ix, iy);
                            } else {
                                // Sideways dash: flat straight horizontal brow bar over each focused eye
                                const browDist = -4.9;
                                const halfLen = 3.4;
                                fx.moveTo(ex - cosA * halfLen + outX * browDist, ey - sinA * halfLen + outY * browDist);
                                fx.lineTo(ex + cosA * halfLen + outX * browDist, ey + sinA * halfLen + outY * browDist);
                            }
                        }
                        fx._hasFxContent = true;
                    }
                    // Daze squint horizontal eyelid lines (30%..80% and slow reopen under 80%)
                    if (useDazeSquint && !(useTelEye && telType === 'forward')) {
                        const halfLenD = 3.7;
                        const lidDistD = 3.4 - 2.65 * dazeEyeClose;
                        fx.lineStyle(1.3, 0x0f172a, Math.min(1.0, dazeEyeClose * 1.3));
                        for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
                            const side = sideIdx === 0 ? -1 : 1;
                            const ex = side < 0 ? elx : erx;
                            const ey = side < 0 ? ely : ery;
                            const outX = hPerpX * side, outY = hPerpY * side;
                            fx.moveTo(ex - outX * halfLenD + cosA * lidDistD, ey - outY * halfLenD + sinA * lidDistD);
                            fx.lineTo(ex + outX * halfLenD + cosA * lidDistD, ey + outY * halfLenD + sinA * lidDistD);
                            fx.moveTo(ex - outX * halfLenD - cosA * lidDistD, ey - outY * halfLenD - sinA * lidDistD);
                            fx.lineTo(ex + outX * halfLenD - cosA * lidDistD, ey + outY * halfLenD - sinA * lidDistD);
                        }
                        fx._hasFxContent = true;
                    }
                }

                // Foregound FX: Mothership face/antenna, Robo angler, Zombie viscera, Organic/Zombie cosmetics, Cry tears
                const nowSec = (typeof performance !== 'undefined' && performance.now) ? performance.now() * 0.001 : Date.now() * 0.001;
                const nowMs = nowSec * 1000;
                const v = ent.visualVariant;

                if (ent.isMothership) {
                    const msMain = ent.isHarvesting ? 0x22c55e : 0xef4444;
                    const msDark = ent.isHarvesting ? 0x15803d : 0x7f1d1d;
                    const mDist = head.radius * 0.58, mX = head.x + cosA * mDist, mY = head.y + sinA * mDist;
                    const mHalfW = head.radius * 0.42, mDepth = head.radius * 0.30;
                    fx.lineStyle(2.2, 0x18181b, 1.0);
                    fx.beginFill(msMain, 1.0);
                    _drawRotRect(fx, mX, mY, cosA, sinA, -mDepth * 0.35, -mHalfW, mDepth * 0.65, mHalfW);
                    fx.endFill();
                    fx.lineStyle(1.6, 0x18181b, 1.0);
                    for (let r = -2; r <= 2; r++) {
                        const yOff = r * (mHalfW * 0.38);
                        fx.moveTo(mX + (-mDepth * 0.35) * cosA - yOff * sinA, mY + (-mDepth * 0.35) * sinA + yOff * cosA);
                        fx.lineTo(mX + (mDepth * 0.65) * cosA - yOff * sinA, mY + (mDepth * 0.65) * sinA + yOff * cosA);
                    }
                    const meFwd = head.radius * 0.14, meSide = head.radius * 0.44;
                    for (let side = -1; side <= 1; side += 2) {
                        const ex = head.x + cosA * meFwd + hPerpX * (meSide * side), ey = head.y + sinA * meFwd + hPerpY * (meSide * side);
                        fx.lineStyle(2.0, 0x18181b, 1.0);
                        fx.beginFill(msDark, 1.0); fx.drawCircle(ex, ey, 9.5); fx.endFill();
                        fx.lineStyle(1.0, 0x18181b, 1.0);
                        fx.beginFill(msMain, 1.0);
                        fx.moveTo(ex + cosA * 5.5, ey + sinA * 5.5);
                        fx.lineTo(ex - cosA * 4.5 + hPerpX * (4.5 * side), ey - sinA * 4.5 + hPerpY * (4.5 * side));
                        fx.lineTo(ex - cosA * 3.0 - hPerpX * (4.0 * side), ey - sinA * 3.0 - hPerpY * (4.0 * side));
                        fx.closePath(); fx.endFill();
                    }
                    if (ent.antennaNodes && ent.antennaNodes.length > 1) {
                        const an = ent.antennaNodes;
                        fx.lineStyle(6.5, 0x18181b, 1.0);
                        fx.moveTo(an[0].x - ent.x, an[0].y - ent.y);
                        for (let i = 1; i < an.length; i++) fx.lineTo(an[i].x - ent.x, an[i].y - ent.y);
                        fx.lineStyle(3.8, 0x64748b, 1.0);
                        fx.moveTo(an[0].x - ent.x, an[0].y - ent.y);
                        for (let i = 1; i < an.length; i++) fx.lineTo(an[i].x - ent.x, an[i].y - ent.y);
                        const tip = an[an.length - 1], tx = tip.x - ent.x, ty = tip.y - ent.y;
                        const active = Boolean(ent.isAlert || ent.isHarvesting);
                        const pulseOn = active && (Math.floor(nowMs / (ent.isHarvesting ? 320 : 160)) % 2 === 0);
                        const bulbCol = ent.isHarvesting ? (pulseOn ? 0x4ade80 : 0x15803d) : (ent.isAlert ? (pulseOn ? 0xff1e1e : 0x991b1b) : 0xdc2626);
                        if (active && ng.stalkGlowSprite && this.glowDiscTexture) {
                            ng.stalkGlowSprite.visible = true; ng.stalkGlowSprite.tint = msMain; ng.stalkGlowSprite.alpha = 0.75;
                            ng.stalkGlowSprite.position.set(tx, ty); ng.stalkGlowSprite.scale.set(48 / 64);
                        }
                        fx.lineStyle(2.2, 0x18181b, 1.0); fx.beginFill(bulbCol, 1.0); fx.drawCircle(tx, ty, 9.0); fx.endFill();
                        if (ent.isAlert) {
                            fx.lineStyle(2.0, 0xdc2626, 1.0);
                            for (let r = 0; r < 5; r++) {
                                const ra = (r / 5) * Math.PI * 2 + nowMs * 0.003;
                                fx.moveTo(tx + Math.cos(ra) * 13, ty + Math.sin(ra) * 13);
                                fx.lineTo(tx + Math.cos(ra) * 20, ty + Math.sin(ra) * 20);
                            }
                        }
                    }
                    if (headInkSlot) {
                        this._drawHeadInkOverlayGfx(fx, headInkSlot, head, cosA, sinA, hPerpX, hPerpY, elx, ely, erx, ery, baseWidth);
                        fx._hasFxContent = true;
                    }
                    return;
                }

                if (ent.isRobo) {
                    if (v && v.hasAngler && v.anglerNodes && v.anglerNodes.length > 1) {
                        const aNodes = v.anglerNodes, isHarv = (ent.aiRole === 'HARVESTING'), isDef = (ent.aiRole === 'ROBO_DEFEND');
                        const tMain = isHarv ? 0x22c55e : (isDef ? 0x0ea5e9 : 0xef4444);
                        const tDark = isHarv ? 0x15803d : (isDef ? 0x0369a1 : 0x991b1b);
                        const tGlow = isHarv ? 0x4ade80 : (isDef ? 0x38bdf8 : 0xff1e1e);
                        fx.lineStyle(4.2, 0x18181b, 1.0);
                        fx.moveTo(aNodes[0].x - ent.x, aNodes[0].y - ent.y);
                        for (let i = 1; i < aNodes.length; i++) fx.lineTo(aNodes[i].x - ent.x, aNodes[i].y - ent.y);
                        fx.lineStyle(2.4, 0x71717a, 1.0);
                        fx.moveTo(aNodes[0].x - ent.x, aNodes[0].y - ent.y);
                        for (let i = 1; i < aNodes.length; i++) fx.lineTo(aNodes[i].x - ent.x, aNodes[i].y - ent.y);
                        const tip = aNodes[aNodes.length - 1], tx = tip.x - ent.x, ty = tip.y - ent.y;
                        const active = Boolean(v.isAnglerActive || isHarv);
                        const pulseOn = active && (Math.floor(nowMs / (isHarv ? 300 : 150)) % 2 === 0);
                        const bSize = (typeof advRoboAnglerSize !== 'undefined') ? advRoboAnglerSize : 5;
                        if (active && ng.stalkGlowSprite && this.glowDiscTexture) {
                            ng.stalkGlowSprite.visible = true; ng.stalkGlowSprite.tint = tGlow; ng.stalkGlowSprite.alpha = 0.70;
                            ng.stalkGlowSprite.position.set(tx, ty); ng.stalkGlowSprite.scale.set((bSize * 5) / 64);
                        }
                        fx.lineStyle(1.6, 0x18181b, 1.0); fx.beginFill(active ? (pulseOn ? tGlow : tDark) : tMain, 1.0); fx.drawCircle(tx, ty, bSize); fx.endFill();
                        if (active) {
                            fx.lineStyle(1.6, tMain, 1.0);
                            for (let r = 0; r < 5; r++) {
                                const ra = (r / 5) * Math.PI * 2 + nowMs * 0.004;
                                fx.moveTo(tx + Math.cos(ra) * (bSize + 3), ty + Math.sin(ra) * (bSize + 3));
                                fx.lineTo(tx + Math.cos(ra) * (bSize + 8), ty + Math.sin(ra) * (bSize + 8));
                            }
                        }
                    }
                    if (headInkSlot) {
                        this._drawHeadInkOverlayGfx(fx, headInkSlot, head, cosA, sinA, hPerpX, hPerpY, elx, ely, erx, ery, baseWidth);
                        fx._hasFxContent = true;
                    }
                    return;
                }

                // Organic & Zombie Cosmetics + Zombie Viscera + Crying Tears
                const isZ = Boolean(ent.isZombie);
                const hasTail = (ent.hasTail !== undefined) ? Boolean(ent.hasTail) : (ent.isHealing === 0 && !ent.hasPermanentStump);
                const showScars = Boolean(keepCosmetics && v && v.scars && v.scars.length > 0 && (typeof cosmeticsOrganicScars === 'undefined' || cosmeticsOrganicScars));
                const showDecal = Boolean(keepCosmetics && v && v.faceDecal > 0 && (typeof cosmeticsOrganicDecals === 'undefined' || cosmeticsOrganicDecals));
                const showClothes = Boolean(keepCosmetics && v && (typeof cosmeticsOrganicClothes === 'undefined' || cosmeticsOrganicClothes));
                const isDodgeball = (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL');

                if (showScars) {
                    fx.lineStyle(isZ ? 2.4 : 1.8, isZ ? 0x450a0a : 0x0f172a, isZ ? 0.85 : 0.55);
                    for (let si = 0; si < v.scars.length; si++) {
                        const sc = v.scars[si], idx = Math.min(count - 1, Math.max(1, Math.floor(sc.segRatio * count)));
                        const n = workNodes[idx], prev = workNodes[idx - 1];
                        const sAng = Math.atan2(prev.y - n.y, prev.x - n.x) + sc.tilt;
                        const scos = Math.cos(sAng), ssin = Math.sin(sAng), snx = -ssin, sny = scos;
                        const scx = n.x + snx * (n.radius * sc.latOffset * 0.5), scy = n.y + sny * (n.radius * sc.latOffset * 0.5);
                        const halfL = Math.min(sc.len * 0.5, n.radius * 0.72);
                        fx.moveTo(scx - snx * halfL, scy - sny * halfL); fx.lineTo(scx + snx * halfL, scy + sny * halfL);
                        for (let ti = -1; ti <= 1; ti += 2) {
                            const tx = scx + snx * (halfL * ti * 0.4), ty = scy + sny * (halfL * ti * 0.4);
                            fx.moveTo(tx - scos * 2.5, ty - ssin * 2.5); fx.lineTo(tx + scos * 2.5, ty + ssin * 2.5);
                        }
                    }
                }
                if (showDecal) {
                    const dec = v.faceDecal;
                    if (dec === 1) {
                        fx.lineStyle(isZ ? 2.4 : 2.0, isZ ? 0x7f1d1d : 0x1e293b, 1.0);
                        fx.moveTo(erx - cosA * 7 - hPerpX * 3, ery - sinA * 7 - hPerpY * 3);
                        fx.lineTo(erx + cosA * 7 + hPerpX * 3, ery + sinA * 7 + hPerpY * 3);
                    } else if (dec === 2) {
                        fx.lineStyle(1.8, isZ ? 0x1c1917 : 0x111827, 1.0);
                        fx.moveTo(head.x + cosA * (head.radius * 0.5) - hPerpX * (head.radius * 0.85), head.y + sinA * (head.radius * 0.5) - hPerpY * (head.radius * 0.85));
                        fx.lineTo(head.x - cosA * (head.radius * 0.1) + hPerpX * (head.radius * 0.92), head.y - sinA * (head.radius * 0.1) + hPerpY * (head.radius * 0.92));
                        fx.lineStyle(0); fx.beginFill(isZ ? 0x292524 : 0x111827, 1.0); fx.drawCircle(elx, ely, 4.6); fx.endFill();
                        if (isZ) { fx.lineStyle(1.0, 0x7f1d1d, 1.0); fx.moveTo(elx - 3, ely - 3); fx.lineTo(elx + 3, ely + 3); }
                    } else if (dec === 3) {
                        fx.lineStyle(2.2, isZ ? 0xa8a29e : 0xffffff, isZ ? 0.65 : 0.78);
                        for (let s = -1; s <= 1; s += 2) for (let k = 0; k < 2; k++) {
                            const off = k === 0 ? -3 : 2;
                            const sx = head.x + cosA * off + hPerpX * (head.radius * 0.48 * s), sy = head.y + sinA * off + hPerpY * (head.radius * 0.48 * s);
                            fx.moveTo(sx, sy); fx.lineTo(sx + hPerpX * (head.radius * 0.36 * s), sy + hPerpY * (head.radius * 0.36 * s));
                        }
                    } else if (dec === 4) {
                        fx.lineStyle(isZ ? 1.0 : 0, isZ ? 0x450a0a : 0, 1.0);
                        fx.beginFill(isZ ? 0x78716c : 0xffffff, isZ ? 0.60 : 0.72);
                        fx.moveTo(head.x + cosA * (head.radius * 0.62), head.y + sinA * (head.radius * 0.62));
                        fx.lineTo(head.x + cosA * (head.radius * 0.32) + hPerpX * 4.5, head.y + sinA * (head.radius * 0.32) + hPerpY * 4.5);
                        fx.lineTo(head.x + cosA * (head.radius * 0.05), head.y + sinA * (head.radius * 0.05));
                        fx.lineTo(head.x + cosA * (head.radius * 0.32) - hPerpX * 4.5, head.y + sinA * (head.radius * 0.32) - hPerpY * 4.5);
                        fx.closePath(); fx.endFill();
                    }
                }
                if (showClothes) {
                    this._drawCapeAndTailBandGfx(fx, ent, workNodes, tangents, count, isZ, isDodgeball);
                    if (v.hatType > 0 && ng.hatSprite) {
                        const arr = isZ ? this.hatZombieTextures : this.hatTextures;
                        const ht = arr ? arr[v.hatType] : null;
                        if (ht) {
                            ng.hatSprite.visible = true; ng.hatSprite.texture = ht;
                            ng.hatSprite.position.set(head.x - cosA * (head.radius * 0.15), head.y - sinA * (head.radius * 0.15));
                            ng.hatSprite.rotation = headAng;
                            ng.hatSprite.scale.set(0.5, v.hatType === 3 ? (0.5 * (head.radius / 28)) : 0.5);
                        }
                    }
                }
                if (isZ && ent.visceraNodes && ent.visceraNodes.length > 1) {
                    const vn = ent.visceraNodes;
                    fx.lineStyle(4.8, 0xbe185d, 1.0);
                    fx.moveTo(vn[0].x - ent.x, vn[0].y - ent.y);
                    for (let i = 1; i < vn.length; i++) fx.lineTo(vn[i].x - ent.x, vn[i].y - ent.y);
                    fx.lineStyle(3.0, 0xf472b6, 1.0);
                    fx.moveTo(vn[0].x - ent.x, vn[0].y - ent.y);
                    for (let i = 1; i < vn.length; i++) fx.lineTo(vn[i].x - ent.x, vn[i].y - ent.y);
                    fx.lineStyle(0);
                    for (let i = 1; i < vn.length; i++) {
                        const r = vn[i].radius || 2.8, vx = vn[i].x - ent.x, vy = vn[i].y - ent.y;
                        fx.beginFill(0xbe185d, 1.0); fx.drawCircle(vx, vy, r + 0.8); fx.endFill();
                        fx.beginFill(0xf472b6, 1.0); fx.drawCircle(vx, vy, r); fx.endFill();
                    }
                }
                if (!isZ && ((expr === 'CRY') || isHurt || Boolean(ent.wasInjured))) {
                    const headBackDist = Math.max(16.0, baseWidth * 0.72), flankSpread = Math.max(2.0, baseWidth * 0.08), midDist = headBackDist * 0.48;
                    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
                        const side = sideIdx === 0 ? -1 : 1, eX = side < 0 ? elx : erx, eY = side < 0 ? ely : ery;
                        const oX = hPerpX * side, oY = hPerpY * side;
                        const tsX = eX + oX * 2.4 - cosA * 0.8, tsY = eY + oY * 2.4 - sinA * 0.8;
                        const teX = tsX - cosA * headBackDist + oX * flankSpread, teY = tsY - sinA * headBackDist + oY * flankSpread;
                        const tmX = tsX - cosA * midDist + oX * Math.max(3.0, baseWidth * 0.16), tmY = tsY - sinA * midDist + oY * Math.max(3.0, baseWidth * 0.16);
                        fx.lineStyle(Math.max(1.8, baseWidth * 0.055), 0x38bdf8, 0.42);
                        fx.moveTo(tsX, tsY); fx.quadraticCurveTo(tmX, tmY, teX, teY);
                        fx.lineStyle(Math.max(0.9, baseWidth * 0.026), 0xbae6fd, 0.75);
                        fx.moveTo(tsX, tsY); fx.quadraticCurveTo(tmX, tmY, teX, teY);
                        fx.lineStyle(0);
                        for (let d = 0; d < 3; d++) {
                            const p = (nowSec * 1.6 + d * 0.3333) % 1.0, ip = 1.0 - p;
                            const dx = ip * ip * tsX + 2 * ip * p * tmX + p * p * teX, dy = ip * ip * tsY + 2 * ip * p * tmY + p * p * teY;
                            const sw = Math.sin(p * Math.PI), dr = (1.2 + sw * 1.4) * Math.max(0.7, baseWidth / 28.0), da = Math.min(1.0, sw * 1.5);
                            fx.beginFill(0x38bdf8, da); fx.drawCircle(dx, dy, dr); fx.endFill();
                            fx.beginFill(0xffffff, da); fx.drawCircle(dx - cosA * (dr * 0.3), dy - sinA * (dr * 0.3), dr * 0.45); fx.endFill();
                        }
                    }
                }
                if (_headArm) {
                    this._drawHeadHelmetArmorGfx(fx, _headArm, head, cosA, sinA, hPerpX, hPerpY, elx, ely, erx, ery, baseWidth, ent.isRobo);
                    fx._hasFxContent = true;
                }
                if (headInkSlot) {
                    this._drawHeadInkOverlayGfx(fx, headInkSlot, head, cosA, sinA, hPerpX, hPerpY, elx, ely, erx, ery, baseWidth);
                    fx._hasFxContent = true;
                }
                if (ent.isMothership || ent.isRobo || ent.isZombie || expr === 'DEAD' || _headArm || headInkSlot) {
                    fx._hasFxContent = true;
                } else if (showScars || showDecal || (showClothes && v && (v.capeType > 0 || v.hasTailBand)) || (isZ && ent.visceraNodes && ent.visceraNodes.length > 1) || ((expr === 'CRY') || isHurt || Boolean(ent.wasInjured))) {
                    fx._hasFxContent = true;
                } else if (!fx._hasFxContent) {
                    fx.visible = false;
                }
            }

            _drawBodyDamageAndRegrowGfx(gfx, ent, workNodes, tangents, count) {
                if (!gfx || !ent || !ent.nodes) return;
                const isRobo = Boolean(ent.isRobo || ent.isMothership);
                const isZombie = Boolean(ent.isZombie);
                const maxCheck = Math.min(count, ent.nodes.length);
                const nowSec = ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) * 0.001;

                for (let i = 0; i < maxCheck; i++) {
                    const sn = ent.nodes[i];
                    const wn = workNodes[i];
                    if (!sn || !wn) continue;
                    const tNode = tangents[i] || tangents[0];
                    if (!tNode) continue;
                    const tx = tNode.tx, ty = tNode.ty;
                    const nx = -ty, ny = tx;
                    const r = wn.radius || 10;

                    const maxHp = (typeof sn.maxHp === 'number' && sn.maxHp > 0) ? sn.maxHp : 100;
                    const hp = (typeof sn.hp === 'number' && Number.isFinite(sn.hp)) ? Math.max(0, Math.min(maxHp, sn.hp)) : maxHp;
                    const dmg = 1.0 - (hp / maxHp);

                    if (dmg > 0.001) {
                        const seed = ((i + 1) * 2.39996);
                        const side = (i % 2 === 0) ? 1 : -1;
                        if (isRobo) {
                            // Scorch dents & oil smudges
                            const bAlpha = Math.min(0.58, 0.14 + dmg * 0.44);
                            gfx.lineStyle(0);
                            gfx.beginFill(0x0f172a, bAlpha);
                            gfx.drawCircle(wn.x + nx * (r * 0.24 * side), wn.y + ny * (r * 0.24 * side), r * (0.28 + dmg * 0.22));
                            gfx.endFill();
                            if (dmg >= 0.25) {
                                // Metallic hull cracks
                                const cLen = r * (0.38 + dmg * 0.34);
                                gfx.lineStyle(1.4 + dmg * 1.1, 0x1e293b, Math.min(0.95, 0.45 + dmg * 0.5));
                                gfx.moveTo(wn.x - nx * cLen * 0.5 + tx * r * 0.12, wn.y - ny * cLen * 0.5 + ty * r * 0.12);
                                gfx.lineTo(wn.x + tx * (Math.sin(seed) * r * 0.14), wn.y + ty * (Math.sin(seed) * r * 0.14));
                                gfx.lineTo(wn.x + nx * cLen * 0.55 - tx * r * 0.15, wn.y + ny * cLen * 0.55 - ty * r * 0.15);
                            }
                            if (dmg >= 0.60) {
                                // Exposed sparking slit
                                gfx.lineStyle(1.1, 0xf97316, 0.72 + 0.25 * Math.sin(nowSec * 14 + seed));
                                gfx.moveTo(wn.x - nx * r * 0.28, wn.y - ny * r * 0.28);
                                gfx.lineTo(wn.x + nx * r * 0.22 + tx * r * 0.10, wn.y + ny * r * 0.22 + ty * r * 0.10);
                            }
                        } else {
                            // Progressive organic/zombie bruises (purple-indigo contusions deepening to dark crimson)
                            const bruiseCol = dmg >= 0.55 ? 0x581c3a : (dmg >= 0.25 ? 0x4c1d95 : 0x3b0764);
                            const bruiseAlpha = Math.min(0.54, 0.12 + dmg * 0.42);
                            const ox = Math.cos(seed) * r * 0.16 + nx * (r * 0.22 * side);
                            const oy = Math.sin(seed) * r * 0.16 + ny * (r * 0.22 * side);
                            gfx.lineStyle(0);
                            gfx.beginFill(bruiseCol, bruiseAlpha);
                            gfx.drawCircle(wn.x + ox, wn.y + oy, r * (0.28 + dmg * 0.28));
                            gfx.endFill();
                            if (dmg >= 0.30) {
                                gfx.beginFill(0x7f1d1d, Math.min(0.45, (dmg - 0.20) * 0.55));
                                gfx.drawCircle(wn.x - ox * 0.55, wn.y - oy * 0.55, r * (0.20 + dmg * 0.20));
                                gfx.endFill();
                            }
                            // Progressive cuts / lacerations
                            if (dmg >= 0.22) {
                                const slashLen = r * (0.36 + dmg * 0.44);
                                const sx0 = wn.x - nx * (slashLen * 0.55) - tx * (r * 0.14 * side);
                                const sy0 = wn.y - ny * (slashLen * 0.55) - ty * (r * 0.14 * side);
                                const sx1 = wn.x + nx * (slashLen * 0.55) + tx * (r * 0.16 * side);
                                const sy1 = wn.y + ny * (slashLen * 0.55) + ty * (r * 0.16 * side);
                                gfx.lineStyle(1.4 + dmg * 1.9, isZombie ? 0x450a0a : 0x7f1d1d, Math.min(0.95, 0.42 + dmg * 0.55));
                                gfx.moveTo(sx0, sy0);
                                gfx.lineTo(sx1, sy1);
                                gfx.lineStyle(0.9 + dmg * 0.6, 0xef4444, Math.min(0.90, 0.25 + dmg * 0.65));
                                gfx.moveTo(sx0, sy0);
                                gfx.lineTo(sx1, sy1);
                            }
                            if (dmg >= 0.60) {
                                // Deep secondary cross-laceration at critical HP (<= 40 HP)
                                const cLen = r * 0.58;
                                gfx.lineStyle(2.2, 0x450a0a, 0.90);
                                gfx.moveTo(wn.x - tx * cLen * 0.5 + nx * r * 0.28 * side, wn.y - ty * cLen * 0.5 + ny * r * 0.28 * side);
                                gfx.lineTo(wn.x + tx * cLen * 0.5 - nx * r * 0.20 * side, wn.y + ty * cLen * 0.5 - ny * r * 0.20 * side);
                                gfx.lineStyle(1.0, 0xdc2626, 0.85);
                                gfx.moveTo(wn.x - tx * cLen * 0.42 + nx * r * 0.24 * side, wn.y - ty * cLen * 0.42 + ny * r * 0.24 * side);
                                gfx.lineTo(wn.x + tx * cLen * 0.42 - nx * r * 0.16 * side, wn.y + ty * cLen * 0.42 - ny * r * 0.16 * side);
                            }
                        }
                    }

                    // Transient hit flash
                    if (typeof sn.damageFlash === 'number' && sn.damageFlash > 0.02) {
                        gfx.lineStyle(0);
                        gfx.beginFill(isRobo ? 0xfbbf24 : 0xfca5a5, sn.damageFlash * 0.42);
                        gfx.drawCircle(wn.x, wn.y, r * 0.92);
                        gfx.endFill();
                    }

                    // Dedicated Segment Regrowth Animation (0 -> 1)
                    if (typeof sn.regrowAnim === 'number' && sn.regrowAnim < 0.999) {
                        const p = Math.max(0.0, Math.min(1.0, sn.regrowAnim));
                        const pulse = Math.sin(p * Math.PI);
                        const innerCol = isRobo ? 0xe0f2fe : (isZombie ? 0xbbf7d0 : 0xa7f3d0);
                        gfx.lineStyle(1.3, innerCol, Math.min(0.95, 0.80 * pulse));
                        const arcSpan = r * (0.62 * (0.4 + 0.6 * p));
                        gfx.moveTo(wn.x - nx * arcSpan, wn.y - ny * arcSpan);
                        gfx.quadraticCurveTo(wn.x + tx * (r * 0.42 * pulse), wn.y + ty * (r * 0.42 * pulse), wn.x + nx * arcSpan, wn.y + ny * arcSpan);
                    }
                }
            }

            _drawFlipperDamageStumpsAndRegrowGfx(fx, ent, workNodes, tangents, count, tintNum) {
                if (!fx || !ent || !ent.flippers || count < 1) return;
                const segIdxSetting = (ent._isRagdollPiece && ent.finNodeIndex !== undefined)
                    ? ent.finNodeIndex
                    : ((typeof finSegmentIndex !== 'undefined') ? finSegmentIndex : 2);
                if (ent._isRagdollPiece && (typeof segIdxSetting !== 'number' || !Number.isFinite(segIdxSetting) || segIdxSetting < 0 || segIdxSetting >= count)) return;
                const nodeIdx = Math.min(count - 1, Math.max(0, segIdxSetting));
                const fNode = workNodes[nodeIdx];
                const prevNode = workNodes[Math.max(0, nodeIdx - 1)];
                const nextNode = workNodes[Math.min(count - 1, nodeIdx + 1)];
                const headNode = workNodes[0];
                if (!fNode || !headNode) return;

                const bodyDx = headNode.x - fNode.x, bodyDy = headNode.y - fNode.y;
                const bodyDist = Math.hypot(bodyDx, bodyDy);
                const bodyAng = bodyDist > 0.001 ? Math.atan2(bodyDy, bodyDx)
                    : ((prevNode !== nextNode) ? Math.atan2(prevNode.y - nextNode.y, prevNode.x - nextNode.x) : (ent.angle || 0));
                const fxB = Math.cos(bodyAng), fyB = Math.sin(bodyAng);
                const nxB = -fyB, nyB = fxB;
                const baseWidth = ent.baseWidth || 28;
                const sizeMulti = (typeof finSizeMultiplier !== 'undefined') ? finSizeMultiplier : 1.0;
                const finLen = baseWidth * 0.90 * sizeMulti;
                const finLat = fNode.radius * 0.78;
                const isRobo = Boolean(ent.isRobo || ent.isMothership);
                const isZombie = Boolean(ent.isZombie);
                const nowSec = ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) * 0.001;

                for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
                    const isLeft = (sideIdx === 0);
                    const state = isLeft ? ent.flippers.left : ent.flippers.right;
                    if (!state) continue;
                    const maxHp = state.maxHp || 100;
                    const hp = (typeof state.hp === 'number' && Number.isFinite(state.hp)) ? Math.max(0, Math.min(maxHp, state.hp)) : maxHp;
                    const isSevered = Boolean(state.severed || hp <= 0);
                    const dmg = isSevered ? 1.0 : (1.0 - hp / maxHp);
                    const growProg = (!isSevered && typeof state.regrowAnim === 'number' && state.regrowAnim < 0.999)
                        ? Math.max(0.0, Math.min(1.0, state.regrowAnim)) : 1.0;
                    const hasFlash = (typeof state.damageFlash === 'number' && state.damageFlash > 0.02);
                    const inkSlot = (ent.inkedFlippers) ? (isLeft ? ent.inkedFlippers.left : ent.inkedFlippers.right) : null;
                    const hasFlipInk = Boolean(inkSlot && inkSlot.active);
                    const flipArmor = (ent.flipperArmor) ? (isLeft ? ent.flipperArmor.left : ent.flipperArmor.right) : null;
                    const hasThisFlipArmor = Boolean(!isSevered && flipArmor && flipArmor.hp > 0);

                    if (!isSevered && dmg <= 0.001 && growProg >= 0.999 && !hasFlash && !hasFlipInk && !hasThisFlipArmor) continue;

                    const sideSign = isLeft ? -1 : 1;
                    const finAng = isLeft
                        ? ((ent.finAngleLeft !== undefined ? ent.finAngleLeft : 1.57)
                            + (Number.isFinite(ent.flipperRecoilAngleLeft) ? ent.flipperRecoilAngleLeft : 0))
                        : ((ent.finAngleRight !== undefined ? ent.finAngleRight : 1.57)
                            + (Number.isFinite(ent.flipperRecoilAngleRight) ? ent.flipperRecoilAngleRight : 0));
                    const rootHalfW = 15.3 * (finLen / 50);
                    let cutShift = 0;
                    if (ent._isRagdollPiece) {
                        const hasTailCutEnd = !ent.hasTail && nodeIdx === count - 1;
                        const hasHeadCutEnd = !ent.hasHead && nodeIdx === 0;
                        if (hasTailCutEnd && !hasHeadCutEnd) {
                            const maxShift = (count > 1 && prevNode) ? Math.hypot(prevNode.x - fNode.x, prevNode.y - fNode.y) * 0.95 : rootHalfW;
                            cutShift = Math.min(maxShift, rootHalfW * Math.abs(Math.sin(finAng)));
                        } else if (hasHeadCutEnd && !hasTailCutEnd) {
                            const maxShift = (count > 1 && nextNode) ? Math.hypot(fNode.x - nextNode.x, fNode.y - nextNode.y) * 0.95 : rootHalfW;
                            cutShift = -Math.min(maxShift, rootHalfW * Math.abs(Math.sin(finAng)));
                        }
                    }
                    const sockX = fNode.x + nxB * finLat * sideSign + fxB * cutShift;
                    const sockY = fNode.y + nyB * finLat * sideSign + fyB * cutShift;
                    const sNx = nxB * sideSign, sNy = nyB * sideSign;
                    const axX = -fxB * Math.cos(finAng) + sNx * Math.sin(finAng);
                    const axY = -fyB * Math.cos(finAng) + sNy * Math.sin(finAng);
                    const perpX = -axY, perpY = axX;

                    if (isSevered) {
                        // Visible Flipper Stump (short sheared base + wound cap + exposed bone/wires)
                        const stumpLen = Math.max(5.5, finLen * 0.22);
                        const stumpW = Math.max(4.5, fNode.radius * 0.44);
                        const endX = sockX + axX * stumpLen;
                        const endY = sockY + axY * stumpLen;
                        const skinCol = isRobo ? 0x64748b : (isZombie ? 0x166534 : tintNum);
                        const rimCol = isRobo ? 0x1e293b : (isZombie ? 0x052e16 : 0x1e293b);

                        // Stump flesh/armor stub
                        fx.lineStyle(1.4, rimCol, 0.95);
                        fx.beginFill(skinCol, 1.0);
                        fx.moveTo(sockX + perpX * stumpW * 0.68, sockY + perpY * stumpW * 0.68);
                        fx.lineTo(endX + perpX * stumpW * 0.48, endY + perpY * stumpW * 0.48);
                        fx.lineTo(endX - perpX * stumpW * 0.48, endY - perpY * stumpW * 0.48);
                        fx.lineTo(sockX - perpX * stumpW * 0.68, sockY - perpY * stumpW * 0.68);
                        fx.closePath();
                        fx.endFill();

                        // Wound cap & exposed stub core
                        fx.lineStyle(0);
                        if (isRobo) {
                            fx.beginFill(0x18181b, 1.0);
                            fx.drawCircle(endX, endY, stumpW * 0.46);
                            fx.endFill();
                            fx.lineStyle(1.5, 0xef4444, 0.95);
                            fx.moveTo(endX + perpX * stumpW * 0.2, endY + perpY * stumpW * 0.2);
                            fx.lineTo(endX + axX * 4.5 + perpX * 2.2, endY + axY * 4.5 + perpY * 2.2);
                            fx.lineStyle(1.4, 0x38bdf8, 0.95);
                            fx.moveTo(endX - perpX * stumpW * 0.2, endY - perpY * stumpW * 0.2);
                            fx.lineTo(endX + axX * 3.8 - perpX * 2.4, endY + axY * 3.8 - perpY * 2.4);
                        } else {
                            fx.beginFill(isZombie ? 0x450a0a : 0x7f1d1d, 1.0);
                            fx.drawCircle(endX, endY, stumpW * 0.48);
                            fx.endFill();
                            fx.beginFill(0xb91c1c, 0.95);
                            fx.drawCircle(endX, endY, stumpW * 0.30);
                            fx.endFill();
                            // Small exposed bone tip
                            fx.beginFill(isZombie ? 0xd6d3d1 : 0xf1f5f9, 1.0);
                            fx.drawCircle(endX + axX * 1.4, endY + axY * 1.4, Math.max(1.8, stumpW * 0.20));
                            fx.endFill();
                        }
                        continue;
                    }

                    const growScale = growProg < 1.0 ? (0.14 + 0.86 * (1.0 - Math.pow(1.0 - growProg, 3)) + 0.08 * Math.sin(growProg * Math.PI)) : 1.0;
                    const effLen = finLen * growScale;

                    // Progressive bruises & cuts along the flipper blade
                    if (dmg > 0.001) {
                        const midX = sockX + axX * (effLen * 0.48);
                        const midY = sockY + axY * (effLen * 0.48);
                        const bRad = Math.max(3.0, effLen * (0.16 + dmg * 0.14));
                        fx.lineStyle(0);
                        if (isRobo) {
                            fx.beginFill(0x0f172a, Math.min(0.60, 0.16 + dmg * 0.44));
                            fx.drawCircle(midX, midY, bRad);
                            fx.endFill();
                            if (dmg >= 0.25) {
                                fx.lineStyle(1.4 + dmg * 0.8, 0x1e293b, 0.92);
                                fx.moveTo(sockX + axX * (effLen * 0.24) - perpX * bRad * 0.7, sockY + axY * (effLen * 0.24) - perpY * bRad * 0.7);
                                fx.lineTo(sockX + axX * (effLen * 0.62) + perpX * bRad * 0.7, sockY + axY * (effLen * 0.62) + perpY * bRad * 0.7);
                            }
                        } else {
                            const fBruise = dmg >= 0.55 ? 0x581c3a : (dmg >= 0.25 ? 0x4c1d95 : 0x3b0764);
                            fx.beginFill(fBruise, Math.min(0.56, 0.14 + dmg * 0.42));
                            fx.drawCircle(midX, midY, bRad);
                            fx.endFill();
                            if (dmg >= 0.22) {
                                const c1x = sockX + axX * (effLen * 0.28) - perpX * (bRad * 0.8);
                                const c1y = sockY + axY * (effLen * 0.28) - perpY * (bRad * 0.8);
                                const c2x = sockX + axX * (effLen * 0.66) + perpX * (bRad * 0.75);
                                const c2y = sockY + axY * (effLen * 0.66) + perpY * (bRad * 0.75);
                                fx.lineStyle(1.3 + dmg * 1.6, 0x7f1d1d, Math.min(0.95, 0.45 + dmg * 0.5));
                                fx.moveTo(c1x, c1y); fx.lineTo(c2x, c2y);
                                fx.lineStyle(0.8 + dmg * 0.5, 0xef4444, Math.min(0.92, 0.28 + dmg * 0.64));
                                fx.moveTo(c1x, c1y); fx.lineTo(c2x, c2y);
                            }
                            if (dmg >= 0.60) {
                                const d1x = sockX + axX * (effLen * 0.56) - perpX * (bRad * 0.65);
                                const d1y = sockY + axY * (effLen * 0.56) - perpY * (bRad * 0.65);
                                const d2x = sockX + axX * (effLen * 0.82) + perpX * (bRad * 0.48);
                                const d2y = sockY + axY * (effLen * 0.82) + perpY * (bRad * 0.48);
                                fx.lineStyle(1.8, 0x450a0a, 0.92);
                                fx.moveTo(d1x, d1y); fx.lineTo(d2x, d2y);
                                fx.lineStyle(0.9, 0xdc2626, 0.88);
                                fx.moveTo(d1x, d1y); fx.lineTo(d2x, d2y);
                            }
                        }
                    }

                    if (hasFlash) {
                        const fmX = sockX + axX * (effLen * 0.45);
                        const fmY = sockY + axY * (effLen * 0.45);
                        fx.lineStyle(0);
                        fx.beginFill(isRobo ? 0xfbbf24 : 0xfca5a5, state.damageFlash * 0.45);
                        fx.drawCircle(fmX, fmY, Math.max(4.0, effLen * 0.30));
                        fx.endFill();
                    }

                    // Flipper Forged Armor Plate, Wear-and-Tear & Inked Decal
                    if (hasThisFlipArmor) {
                        const aMax = flipArmor.maxHp || 100;
                        const wear = Math.max(0, Math.min(1, 1 - flipArmor.hp / aMax));
                        const p0x = sockX + axX * (effLen * 0.14);
                        const p0y = sockY + axY * (effLen * 0.14);
                        const p1x = sockX + axX * (effLen * 0.86);
                        const p1y = sockY + axY * (effLen * 0.86);
                        const fw0 = Math.max(4.5, fNode.radius * 0.34);
                        const fw1 = Math.max(2.6, fNode.radius * 0.20);
                        const fillHex = _mixNum(0x64748b, 0x334155, wear * 0.65);
                        fx.lineStyle(1.4, 0x0f172a, 0.96);
                        fx.beginFill(fillHex, 0.95);
                        fx.moveTo(p0x + perpX * fw0, p0y + perpY * fw0);
                        fx.lineTo(p1x + perpX * fw1, p1y + perpY * fw1);
                        fx.lineTo(p1x - perpX * fw1, p1y - perpY * fw1);
                        fx.lineTo(p0x - perpX * fw0, p0y - perpY * fw0);
                        fx.closePath();
                        fx.endFill();
                        // Ridge bevel
                        fx.lineStyle(1.0, 0xcbd5e1, 0.62);
                        fx.moveTo(p0x, p0y); fx.lineTo(p1x, p1y);
                        // Wear-and-tear: scratches, dents, cracks
                        if (wear > 0.12) {
                            const midFX = (p0x + p1x) * 0.5;
                            const midFY = (p0y + p1y) * 0.5;
                            this._drawArmorWearGfx(fx, midFX, midFY, axX, axY, perpX, perpY, effLen * 0.30, fw0 * 0.85, wear, flipArmor.seed || 0.4);
                        }
                        // Flipper armor ink decal
                        const faInk = flipArmor.inkSlot;
                        if (faInk && faInk.active) {
                            this._drawArmorInkSplotchGfx(fx, faInk, sockX + axX * (effLen * 0.48), sockY + axY * (effLen * 0.48), axX, axY, perpX, perpY, Math.max(5.5, effLen * 0.34));
                        }
                    }

                    // Per-flipper Squid Ink Splotch overlay (reuses _INK_SPLOTCH_VARIANTS & 1s dissolve)
                    if (hasFlipInk) {
                        const dissolveP = (inkSlot.holdTimer <= 0 && inkSlot.dissolveTimer > 0)
                            ? Math.max(0, Math.min(1.0, inkSlot.dissolveTimer / 1.0))
                            : 0.0;
                        const fadeAlpha = 1.0 - dissolveP * dissolveP * (3.0 - 2.0 * dissolveP);
                        if (fadeAlpha > 0.01) {
                            const slideEase = dissolveP * dissolveP;
                            const slideSign = inkSlot.slideDir || sideSign;
                            const seed = inkSlot.seed || 0;
                            const rotAng = inkSlot.angleOffset || 0;
                            const cosR = Math.cos(rotAng), sinR = Math.sin(rotAng);
                            const r = Math.max(5.5, effLen * 0.38);
                            const baseScale = 0.88 + seed * 0.22;
                            const mainShrink = 1.0 - 0.62 * Math.pow(dissolveP, 1.3);
                            const satShrink = 1.0 - 0.86 * dissolveP;
                            const anchorX = sockX + axX * (effLen * (0.48 + 0.42 * slideEase)) + perpX * ((seed - 0.5) * r * 0.28);
                            const anchorY = sockY + axY * (effLen * (0.48 + 0.42 * slideEase)) + perpY * ((seed - 0.5) * r * 0.28);
                            const spec = _INK_SPLOTCH_VARIANTS[(inkSlot.variant | 0) % _INK_SPLOTCH_VARIANTS.length];

                            fx.lineStyle(0);
                            fx.beginFill(0x2e1065, 0.42 * fadeAlpha);
                            for (let li = 0; li < spec.length; li++) {
                                const lb = spec[li];
                                const la = lb[0] * cosR - (lb[1] * slideSign) * sinR;
                                const ll = lb[0] * sinR + (lb[1] * slideSign) * cosR;
                                const shrink = lb[3] ? Math.max(0.05, satShrink) : mainShrink;
                                const px = anchorX + axX * (la * r * baseScale) + perpX * (ll * r * baseScale);
                                const py = anchorY + axY * (la * r * baseScale) + perpY * (ll * r * baseScale);
                                fx.drawCircle(px, py, Math.max(0.8, lb[2] * r * baseScale * shrink * 1.12));
                            }
                            fx.endFill();

                            fx.beginFill(0x060310, 0.92 * fadeAlpha);
                            for (let li = 0; li < spec.length; li++) {
                                const lb = spec[li];
                                const la = lb[0] * cosR - (lb[1] * slideSign) * sinR;
                                const ll = lb[0] * sinR + (lb[1] * slideSign) * cosR;
                                const shrink = lb[3] ? Math.max(0.05, satShrink) : mainShrink;
                                const px = anchorX + axX * (la * r * baseScale) + perpX * (ll * r * baseScale);
                                const py = anchorY + axY * (la * r * baseScale) + perpY * (ll * r * baseScale);
                                fx.drawCircle(px, py, Math.max(0.6, lb[2] * r * baseScale * shrink));
                            }
                            fx.endFill();
                        }
                    }

                    // Dedicated Flipper Regrowth Animation (growing halo + shimmer rings out of the stump)
                    if (growProg < 0.999) {
                        const inv = 1.0 - growProg;
                        const pulse = Math.sin(growProg * Math.PI);
                        const outerCol = isRobo ? 0x38bdf8 : (isZombie ? 0x4ade80 : 0x34d399);
                        const innerCol = isRobo ? 0xe0f2fe : (isZombie ? 0xbbf7d0 : 0xa7f3d0);
                        const tipX = sockX + axX * effLen;
                        const tipY = sockY + axY * effLen;
                        const midX = sockX + axX * (effLen * 0.55);
                        const midY = sockY + axY * (effLen * 0.55);
                        const haloR = Math.max(5.0, effLen * 0.36 + 5.0 * pulse);
                        fx.lineStyle(0);
                        fx.beginFill(outerCol, 0.32 * pulse);
                        fx.drawCircle(midX, midY, haloR);
                        fx.endFill();
                        fx.lineStyle(2.0 * (0.45 + 0.55 * inv), outerCol, Math.min(0.95, 0.32 + 0.68 * inv));
                        fx.drawCircle(tipX, tipY, Math.max(3.5, finLen * (0.16 + 0.24 * growProg)));
                        const shimmer = 0.5 + 0.5 * Math.sin(nowSec * 18.0 + sideSign);
                        fx.lineStyle(1.4, innerCol, Math.min(0.95, (0.45 + 0.5 * shimmer) * pulse));
                        fx.moveTo(sockX + perpX * 4.5, sockY + perpY * 4.5);
                        fx.lineTo(tipX, tipY);
                        fx.lineTo(sockX - perpX * 4.5, sockY - perpY * 4.5);
                    }
                }
            }

            _drawArmorWearGfx(gfx, cx, cy, fx, fy, nx, ny, halfLen, halfW, wearRatio, seed) {
                if (!(wearRatio > 0.12)) return;
                const s = (typeof seed === 'number' && Number.isFinite(seed)) ? seed : 0.41;
                const scCount = Math.min(4, Math.floor((wearRatio - 0.12) * 6) + 1);
                gfx.lineStyle(1.05, 0x0f172a, Math.min(0.88, 0.32 + wearRatio * 0.6));
                for (let i = 0; i < scCount; i++) {
                    const p = Math.sin((s + i * 1.91) * 17.3);
                    const q = Math.cos((s + i * 2.53) * 13.7);
                    const sx = cx + fx * (p * halfLen * 0.65) + nx * (q * halfW * 0.55);
                    const sy = cy + fy * (p * halfLen * 0.65) + ny * (q * halfW * 0.55);
                    const sl = Math.max(3.0, halfW * 0.55);
                    const dx = fx * 0.64 + nx * (i % 2 === 0 ? 0.77 : -0.77);
                    const dy = fy * 0.64 + ny * (i % 2 === 0 ? 0.77 : -0.77);
                    gfx.moveTo(sx - dx * sl * 0.5, sy - dy * sl * 0.5);
                    gfx.lineTo(sx + dx * sl * 0.5, sy + dy * sl * 0.5);
                }
                if (wearRatio > 0.35) {
                    const dCount = Math.min(2, Math.floor((wearRatio - 0.35) * 4) + 1);
                    gfx.lineStyle(0);
                    gfx.beginFill(0x0f172a, Math.min(0.68, 0.28 + wearRatio * 0.4));
                    for (let d = 0; d < dCount; d++) {
                        const dp = Math.cos((s + d * 3.11) * 11.9);
                        const dq = Math.sin((s + d * 2.13) * 15.1);
                        gfx.drawCircle(cx + fx * (dp * halfLen * 0.5) + nx * (dq * halfW * 0.42), cy + fy * (dp * halfLen * 0.5) + ny * (dq * halfW * 0.42), Math.max(1.8, Math.min(halfW * 0.36, 3.8)));
                    }
                    gfx.endFill();
                }
                if (wearRatio > 0.60) {
                    gfx.lineStyle(wearRatio > 0.82 ? 1.8 : 1.3, 0x020617, 0.94);
                    const kx = cx + fx * (Math.sin(s * 21.3) * halfLen * 0.32);
                    const ky = cy + fy * (Math.sin(s * 21.3) * halfLen * 0.32);
                    gfx.moveTo(kx - nx * halfW * 0.78, ky - ny * halfW * 0.78);
                    gfx.lineTo(kx + fx * (halfLen * 0.28) - nx * halfW * 0.18, ky + fy * (halfLen * 0.28) - ny * halfW * 0.18);
                    gfx.lineTo(kx - fx * (halfLen * 0.22) + nx * halfW * 0.25, ky - fy * (halfLen * 0.22) + ny * halfW * 0.25);
                    gfx.lineTo(kx + nx * halfW * 0.78, ky + ny * halfW * 0.78);
                }
            }

            _drawArmorInkSplotchGfx(gfx, slot, ax, ay, fx, fy, nx, ny, r) {
                if (!gfx || !slot || !slot.active) return;
                const dissolveP = (slot.holdTimer <= 0 && slot.dissolveTimer > 0)
                    ? Math.max(0, Math.min(1.0, slot.dissolveTimer / 1.0))
                    : 0.0;
                const fadeAlpha = 1.0 - dissolveP * dissolveP * (3.0 - 2.0 * dissolveP);
                if (fadeAlpha <= 0.01) return;
                const slideEase = dissolveP * dissolveP;
                const slideSign = slot.slideDir || 1;
                const seed = slot.seed || 0;
                const rotAng = slot.angleOffset || 0;
                const cosR = Math.cos(rotAng), sinR = Math.sin(rotAng);
                const baseScale = 0.88 + seed * 0.22;
                const mainShrink = 1.0 - 0.62 * Math.pow(dissolveP, 1.3);
                const satShrink = 1.0 - 0.86 * dissolveP;
                const baseAx = -fx * (r * 0.90 * slideEase) + nx * (slideSign * r * 0.56 * slideEase);
                const baseAy = -fy * (r * 0.90 * slideEase) + ny * (slideSign * r * 0.56 * slideEase);
                const spec = _INK_SPLOTCH_VARIANTS[(slot.variant | 0) % _INK_SPLOTCH_VARIANTS.length];

                gfx.lineStyle(0);
                gfx.beginFill(0x2e1065, 0.42 * fadeAlpha);
                for (let li = 0; li < spec.length; li++) {
                    const lb = spec[li];
                    const la = lb[0] * cosR - (lb[1] * slideSign) * sinR;
                    const ll = lb[0] * sinR + (lb[1] * slideSign) * cosR;
                    const shrink = lb[3] ? Math.max(0.05, satShrink) : mainShrink;
                    gfx.drawCircle(ax + baseAx + fx * (la * r * baseScale) + nx * (ll * r * baseScale), ay + baseAy + fy * (la * r * baseScale) + ny * (ll * r * baseScale), Math.max(0.8, lb[2] * r * baseScale * shrink * 1.12));
                }
                gfx.endFill();

                gfx.beginFill(0x060310, 0.92 * fadeAlpha);
                for (let li = 0; li < spec.length; li++) {
                    const lb = spec[li];
                    const la = lb[0] * cosR - (lb[1] * slideSign) * sinR;
                    const ll = lb[0] * sinR + (lb[1] * slideSign) * cosR;
                    const shrink = lb[3] ? Math.max(0.05, satShrink) : mainShrink;
                    gfx.drawCircle(ax + baseAx + fx * (la * r * baseScale) + nx * (ll * r * baseScale), ay + baseAy + fy * (la * r * baseScale) + ny * (ll * r * baseScale), Math.max(0.6, lb[2] * r * baseScale * shrink));
                }
                gfx.endFill();
            }

            _drawSegmentArmorGfx(gfx, ent, workNodes, tangents, count) {
                const segArm = ent.segmentArmor;
                if (!gfx || !Array.isArray(segArm) || segArm.length === 0) return;
                const maxSeg = Math.min(count, segArm.length);
                const startIdx = (ent.hasHead !== false) ? 1 : 0;
                for (let i = startIdx; i < maxSeg; i++) {
                    const arm = segArm[i];
                    if (!arm || !(arm.hp > 0)) continue;
                    const node = workNodes[i];
                    const tNode = tangents[i] || tangents[0];
                    if (!node || !tNode) continue;

                    const fx = tNode.tx, fy = tNode.ty;
                    const nx = -fy, ny = fx;
                    const r = node.radius || 14;
                    const maxHp = arm.maxHp || 100;
                    const wear = Math.max(0, Math.min(1, 1 - arm.hp / maxHp));
                    const plateW = r * 0.96;
                    const plateL = Math.max(5.5, r * 0.44);
                    const plateCol = _mixNum(0x64748b, 0x334155, wear * 0.62);

                    gfx.lineStyle(1.6, 0x0f172a, 0.96);
                    gfx.beginFill(plateCol, 0.93);
                    gfx.moveTo(node.x + fx * plateL + nx * plateW, node.y + fy * plateL + ny * plateW);
                    gfx.lineTo(node.x + fx * (plateL * 0.72) - nx * plateW, node.y + fy * (plateL * 0.72) - ny * plateW);
                    gfx.lineTo(node.x - fx * plateL - nx * (plateW * 0.92), node.y - fy * plateL - ny * (plateW * 0.92));
                    gfx.lineTo(node.x - fx * (plateL * 0.78) + nx * (plateW * 0.92), node.y - fy * (plateL * 0.78) + ny * (plateW * 0.92));
                    gfx.closePath();
                    gfx.endFill();

                    // Metallic dorsal highlight ridge & side rivets
                    gfx.lineStyle(1.2, 0xcbd5e1, 0.68);
                    gfx.moveTo(node.x - nx * (plateW * 0.72), node.y - ny * (plateW * 0.72));
                    gfx.lineTo(node.x + nx * (plateW * 0.72), node.y + ny * (plateW * 0.72));
                    gfx.lineStyle(0);
                    gfx.beginFill(0xe2e8f0, 0.92);
                    gfx.drawCircle(node.x + nx * (plateW * 0.76), node.y + ny * (plateW * 0.76), Math.max(1.2, r * 0.10));
                    gfx.drawCircle(node.x - nx * (plateW * 0.76), node.y - ny * (plateW * 0.76), Math.max(1.2, r * 0.10));
                    gfx.endFill();

                    // Progressive wear-and-tear: scratches, dents, cracks
                    if (wear > 0.12) {
                        this._drawArmorWearGfx(gfx, node.x, node.y, fx, fy, nx, ny, plateL, plateW * 0.9, wear, arm.seed || (i * 0.27));
                    }

                    // Inked decal on this armor segment
                    if (arm.inkSlot && arm.inkSlot.active) {
                        this._drawArmorInkSplotchGfx(gfx, arm.inkSlot, node.x, node.y, fx, fy, nx, ny, Math.max(7.0, r * 0.78));
                    }
                }
            }

            _drawHeadHelmetArmorGfx(gfx, arm, head, cosA, sinA, nx, ny, elx, ely, erx, ery, baseWidth, isRobo) {
                if (!gfx || !arm || !(arm.hp > 0) || !head) return;
                const hx = head.x, hy = head.y;
                const r = head.radius || (baseWidth * 0.5) || 14;
                const maxHp = arm.maxHp || 150;
                const wear = Math.max(0, Math.min(1, 1 - arm.hp / maxHp));
                const plateCol = _mixNum(0x94a3b8, 0x475569, wear * 0.65);
                const grooveCol = _mixNum(0x475569, 0x1e293b, wear * 0.5);

                // Helmet outer dimensions (compact dome snug to head & meeting segment 1 armor plate)
                const halfW = r * 1.05;
                const rimBack = -r * 0.42;
                const cheekEnd = r * 0.48;
                const spikeBaseLat = r * 0.24;
                const spikeBaseFwd = r * 0.86;
                const spikeTipFwd = r * 1.22;
                const flareBack = rimBack - r * 0.02;
                const flareLat = halfW + r * 0.01;

                // Visor cutout anchored to live eye positions so the eyes & skin show through
                const eyeFwd = isRobo ? baseWidth * 0.16 : baseWidth * 0.22;
                const eyeSide = isRobo ? baseWidth * 0.34 : baseWidth * 0.36;
                const vR = Math.max(4.0, baseWidth * 0.165);
                const vBot = eyeFwd - vR * 0.80;
                const vArchTop = eyeFwd + vR * 0.88;
                const vBridgeTop = eyeFwd + vR * 0.14;
                const vOuterLat = Math.min(halfW - r * 0.06, eyeSide + vR * 0.82);
                const vInnerLat = eyeSide * 0.36;

                // 1. Main steel helmet dome with pointed armored snout cap
                gfx.lineStyle(1.6, 0x0f172a, 0.96);
                gfx.beginFill(plateCol, 0.98);
                // Rear left rim corner (subtle flare matching armor seam)
                gfx.moveTo(hx + cosA * flareBack - nx * flareLat, hy + sinA * flareBack - ny * flareLat);
                // Left vertical cheek
                gfx.quadraticCurveTo(
                    hx + cosA * (rimBack + r * 0.28) - nx * (halfW * 0.99), hy + sinA * (rimBack + r * 0.28) - ny * (halfW * 0.99),
                    hx + cosA * cheekEnd - nx * halfW, hy + sinA * cheekEnd - ny * halfW
                );
                // Left rounded dome shoulder up to snout cap base
                gfx.quadraticCurveTo(
                    hx + cosA * (r * 0.96) - nx * halfW, hy + sinA * (r * 0.96) - ny * halfW,
                    hx + cosA * spikeBaseFwd - nx * spikeBaseLat, hy + sinA * spikeBaseFwd - ny * spikeBaseLat
                );
                // Pointed snout / horn-cap spike (hides & replaces the tusk)
                gfx.lineTo(hx + cosA * spikeTipFwd, hy + sinA * spikeTipFwd);
                gfx.lineTo(hx + cosA * spikeBaseFwd + nx * spikeBaseLat, hy + sinA * spikeBaseFwd + ny * spikeBaseLat);
                // Right rounded dome shoulder down to right cheek
                gfx.quadraticCurveTo(
                    hx + cosA * (r * 0.96) + nx * halfW, hy + sinA * (r * 0.96) + ny * halfW,
                    hx + cosA * cheekEnd + nx * halfW, hy + sinA * cheekEnd + ny * halfW
                );
                // Right vertical cheek to rear right corner
                gfx.quadraticCurveTo(
                    hx + cosA * (rimBack + r * 0.28) + nx * (halfW * 0.99), hy + sinA * (rimBack + r * 0.28) + ny * (halfW * 0.99),
                    hx + cosA * flareBack + nx * flareLat, hy + sinA * flareBack + ny * flareLat
                );
                // Rear rim curve closing back to left corner
                gfx.quadraticCurveTo(
                    hx + cosA * (rimBack + r * 0.03), hy + sinA * (rimBack + r * 0.03),
                    hx + cosA * flareBack - nx * flareLat, hy + sinA * flareBack - ny * flareLat
                );
                gfx.closePath();

                // 2. True cutout visor hole (goggles/eye-mask silhouette from sketch)
                gfx.beginHole();
                gfx.moveTo(hx + cosA * vBot - nx * eyeSide, hy + sinA * vBot - ny * eyeSide);
                // Left outer curve & rounded brow arch
                gfx.quadraticCurveTo(
                    hx + cosA * vBot - nx * vOuterLat, hy + sinA * vBot - ny * vOuterLat,
                    hx + cosA * eyeFwd - nx * vOuterLat, hy + sinA * eyeFwd - ny * vOuterLat
                );
                gfx.quadraticCurveTo(
                    hx + cosA * vArchTop - nx * vOuterLat, hy + sinA * vArchTop - ny * vOuterLat,
                    hx + cosA * vArchTop - nx * eyeSide, hy + sinA * vArchTop - ny * eyeSide
                );
                gfx.quadraticCurveTo(
                    hx + cosA * vArchTop - nx * (vInnerLat * 1.15), hy + sinA * vArchTop - ny * (vInnerLat * 1.15),
                    hx + cosA * vBridgeTop - nx * vInnerLat, hy + sinA * vBridgeTop - ny * vInnerLat
                );
                // Low center nose bridge
                gfx.lineTo(hx + cosA * vBridgeTop + nx * vInnerLat, hy + sinA * vBridgeTop + ny * vInnerLat);
                // Right rounded brow arch & outer curve
                gfx.quadraticCurveTo(
                    hx + cosA * vArchTop + nx * (vInnerLat * 1.15), hy + sinA * vArchTop + ny * (vInnerLat * 1.15),
                    hx + cosA * vArchTop + nx * eyeSide, hy + sinA * vArchTop + ny * eyeSide
                );
                gfx.quadraticCurveTo(
                    hx + cosA * vArchTop + nx * vOuterLat, hy + sinA * vArchTop + ny * vOuterLat,
                    hx + cosA * eyeFwd + nx * vOuterLat, hy + sinA * eyeFwd + ny * vOuterLat
                );
                gfx.quadraticCurveTo(
                    hx + cosA * vBot + nx * vOuterLat, hy + sinA * vBot + ny * vOuterLat,
                    hx + cosA * vBot + nx * eyeSide, hy + sinA * vBot + ny * eyeSide
                );
                // Flat bottom visor edge
                gfx.lineTo(hx + cosA * vBot - nx * eyeSide, hy + sinA * vBot - ny * eyeSide);
                gfx.closePath();
                gfx.endHole();
                gfx.endFill();

                // 3. Crisp dark visor rim outline
                gfx.lineStyle(1.3, 0x0f172a, 0.92);
                gfx.moveTo(hx + cosA * vBot - nx * eyeSide, hy + sinA * vBot - ny * eyeSide);
                gfx.quadraticCurveTo(hx + cosA * vBot - nx * vOuterLat, hy + sinA * vBot - ny * vOuterLat, hx + cosA * eyeFwd - nx * vOuterLat, hy + sinA * eyeFwd - ny * vOuterLat);
                gfx.quadraticCurveTo(hx + cosA * vArchTop - nx * vOuterLat, hy + sinA * vArchTop - ny * vOuterLat, hx + cosA * vArchTop - nx * eyeSide, hy + sinA * vArchTop - ny * eyeSide);
                gfx.quadraticCurveTo(hx + cosA * vArchTop - nx * (vInnerLat * 1.15), hy + sinA * vArchTop - ny * (vInnerLat * 1.15), hx + cosA * vBridgeTop - nx * vInnerLat, hy + sinA * vBridgeTop - ny * vInnerLat);
                gfx.lineTo(hx + cosA * vBridgeTop + nx * vInnerLat, hy + sinA * vBridgeTop + ny * vInnerLat);
                gfx.quadraticCurveTo(hx + cosA * vArchTop + nx * (vInnerLat * 1.15), hy + sinA * vArchTop + ny * (vInnerLat * 1.15), hx + cosA * vArchTop + nx * eyeSide, hy + sinA * vArchTop + ny * eyeSide);
                gfx.quadraticCurveTo(hx + cosA * vArchTop + nx * vOuterLat, hy + sinA * vArchTop + ny * vOuterLat, hx + cosA * eyeFwd + nx * vOuterLat, hy + sinA * eyeFwd + ny * vOuterLat);
                gfx.quadraticCurveTo(hx + cosA * vBot + nx * vOuterLat, hy + sinA * vBot + ny * vOuterLat, hx + cosA * vBot + nx * eyeSide, hy + sinA * vBot + ny * eyeSide);
                gfx.lineTo(hx + cosA * vBot - nx * eyeSide, hy + sinA * vBot - ny * eyeSide);

                // 4. Curved metallic bevel/seam ticks & snout-cap ridges (matching sketch)
                gfx.lineStyle(1.0, grooveCol, 0.72);
                for (let s = -1; s <= 1; s += 2) {
                    // Snout flank curves
                    gfx.moveTo(hx + cosA * (r * 0.64) + nx * (s * r * 0.21), hy + sinA * (r * 0.64) + ny * (s * r * 0.21));
                    gfx.quadraticCurveTo(hx + cosA * (r * 0.75) + nx * (s * r * 0.24), hy + sinA * (r * 0.75) + ny * (s * r * 0.24), hx + cosA * (r * 0.82) + nx * (s * r * 0.14), hy + sinA * (r * 0.82) + ny * (s * r * 0.14));
                    // Lower cheek curves
                    gfx.moveTo(hx + cosA * (-r * 0.30) + nx * (s * r * 0.90), hy + sinA * (-r * 0.30) + ny * (s * r * 0.90));
                    gfx.quadraticCurveTo(hx + cosA * (-r * 0.21) + nx * (s * r * 0.76), hy + sinA * (-r * 0.21) + ny * (s * r * 0.76), hx + cosA * (-r * 0.14) + nx * (s * r * 0.62), hy + sinA * (-r * 0.14) + ny * (s * r * 0.62));
                    // Side temple tick
                    gfx.moveTo(hx + cosA * (-r * 0.06) + nx * (s * r * 0.88), hy + sinA * (-r * 0.06) + ny * (s * r * 0.88));
                    gfx.quadraticCurveTo(hx + cosA * (-r * 0.03) + nx * (s * r * 0.94), hy + sinA * (-r * 0.03) + ny * (s * r * 0.94), hx + cosA * (-r * 0.02) + nx * (s * r * 0.99), hy + sinA * (-r * 0.02) + ny * (s * r * 0.99));
                }
                // Snout cap horizontal ridge lines
                gfx.lineStyle(0.9, grooveCol, 0.58);
                gfx.moveTo(hx + cosA * (r * 0.95) - nx * (r * 0.11), hy + sinA * (r * 0.95) - ny * (r * 0.11));
                gfx.lineTo(hx + cosA * (r * 0.95) + nx * (r * 0.11), hy + sinA * (r * 0.95) + ny * (r * 0.11));
                gfx.moveTo(hx + cosA * (r * 1.07) - nx * (r * 0.06), hy + sinA * (r * 1.07) - ny * (r * 0.06));
                gfx.lineTo(hx + cosA * (r * 1.07) + nx * (r * 0.06), hy + sinA * (r * 1.07) + ny * (r * 0.06));

                // Subtle dorsal specular highlight near rear rim
                gfx.lineStyle(1.1, 0xe2e8f0, 0.45);
                gfx.moveTo(hx + cosA * (rimBack + r * 0.12) - nx * (halfW * 0.58), hy + sinA * (rimBack + r * 0.12) - ny * (halfW * 0.58));
                gfx.quadraticCurveTo(hx + cosA * (rimBack + r * 0.16), hy + sinA * (rimBack + r * 0.16), hx + cosA * (rimBack + r * 0.12) + nx * (halfW * 0.58), hy + sinA * (rimBack + r * 0.12) + ny * (halfW * 0.58));

                // 5. Progressive wear-and-tear & ink decal on helmet
                if (wear > 0.12) {
                    this._drawArmorWearGfx(gfx, hx + cosA * (rimBack * 0.45), hy + sinA * (rimBack * 0.45), cosA, sinA, nx, ny, r * 0.22, halfW * 0.72, wear, arm.seed || 0.17);
                }
                if (arm.inkSlot && arm.inkSlot.active) {
                    this._drawArmorInkSplotchGfx(gfx, arm.inkSlot, hx + cosA * (r * 0.08), hy + sinA * (r * 0.08), cosA, sinA, nx, ny, Math.max(6.5, r * 0.68));
                }
            }

            _drawHeadInkOverlayGfx(fx, slot, head, cosA, sinA, hPerpX, hPerpY, elx, ely, erx, ery, baseWidth) {
                if (!fx || !slot || !slot.active) return;
                const dissolveP = (slot.holdTimer <= 0 && slot.dissolveTimer > 0)
                    ? Math.max(0, Math.min(1.0, slot.dissolveTimer / 1.0))
                    : 0.0;
                const slideEase = dissolveP * dissolveP;
                const fadeAlpha = 1.0 - dissolveP * dissolveP * (3.0 - 2.0 * dissolveP);
                if (fadeAlpha <= 0.01) return;

                const hr = head ? (head.radius || (baseWidth * 0.5)) : (baseWidth * 0.5);
                const slideSign = slot.slideDir || 1;
                const sxOff = -cosA * (hr * 1.05 * slideEase) + hPerpX * (slideSign * hr * 0.62 * slideEase);
                const syOff = -sinA * (hr * 1.05 * slideEase) + hPerpY * (slideSign * hr * 0.62 * slideEase);
                const blobScale = Math.max(0.22, 1.0 - 0.65 * Math.pow(dissolveP, 1.3));
                const eyeSplashR = Math.max(2.0, baseWidth * 0.22 * blobScale);

                fx.lineStyle(0);
                // Forehead & across-brow ink blindfold/splat
                fx.beginFill(0x2e1065, 0.45 * fadeAlpha);
                fx.drawCircle(elx + sxOff, ely + syOff, eyeSplashR * 1.18);
                fx.drawCircle(erx + sxOff, ery + syOff, eyeSplashR * 1.18);
                fx.endFill();

                fx.beginFill(0x060310, 0.90 * fadeAlpha);
                fx.drawCircle(elx + sxOff, ely + syOff, eyeSplashR);
                fx.drawCircle(erx + sxOff, ery + syOff, eyeSplashR);
                fx.drawCircle((head ? head.x : 0) + cosA * (hr * 0.30) + sxOff, (head ? head.y : 0) + sinA * (hr * 0.30) + syOff, Math.max(2.0, hr * 0.34 * blobScale));
                fx.drawCircle((head ? head.x : 0) - cosA * (hr * 0.12) + hPerpX * (slideSign * hr * 0.22) + sxOff, (head ? head.y : 0) - sinA * (hr * 0.12) + hPerpY * (slideSign * hr * 0.22) + syOff, Math.max(1.5, hr * 0.26 * blobScale));
                fx.endFill();
            }
        }
        Cls.prototype._syncFactionShaderUniforms = _DetailsExt.prototype._syncFactionShaderUniforms;
        Cls.prototype._syncBodyDetails = _DetailsExt.prototype._syncBodyDetails;
        Cls.prototype._syncDodgeballJersey = _DetailsExt.prototype._syncDodgeballJersey;
        Cls.prototype._syncFinsAndBoosters = _DetailsExt.prototype._syncFinsAndBoosters;
        Cls.prototype._syncTuskAndDecals = _DetailsExt.prototype._syncTuskAndDecals;
        Cls.prototype._drawCapeAndTailBandGfx = _DetailsExt.prototype._drawCapeAndTailBandGfx;
        Cls.prototype._syncAllWhaleDetails = _DetailsExt.prototype._syncAllWhaleDetails;
        Cls.prototype._drawHeadInkOverlayGfx = _DetailsExt.prototype._drawHeadInkOverlayGfx;
        Cls.prototype._drawArmorWearGfx = _DetailsExt.prototype._drawArmorWearGfx;
        Cls.prototype._drawArmorInkSplotchGfx = _DetailsExt.prototype._drawArmorInkSplotchGfx;
        Cls.prototype._drawSegmentArmorGfx = _DetailsExt.prototype._drawSegmentArmorGfx;
        Cls.prototype._drawHeadHelmetArmorGfx = _DetailsExt.prototype._drawHeadHelmetArmorGfx;
        Cls.prototype._drawBodyDamageAndRegrowGfx = _DetailsExt.prototype._drawBodyDamageAndRegrowGfx;
        Cls.prototype._drawFlipperDamageStumpsAndRegrowGfx = _DetailsExt.prototype._drawFlipperDamageStumpsAndRegrowGfx;
    }

    if (typeof module === 'object' && module.exports) module.exports = attach;
    else if (root.PixiWhaleMeshRenderer) attach(root.PixiWhaleMeshRenderer);
    else root._attachPixiWhaleDetails = attach;
}(typeof self !== 'undefined' ? self : this));
