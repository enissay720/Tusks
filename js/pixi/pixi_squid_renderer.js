/**
 * js/pixi/pixi_squid_renderer.js
 * Pure PixiJS WebGL renderer for Squid creatures AND Squid ragdoll pieces.
 * Zero Canvas 2D, zero per-frame allocations.
 * Shared geometry ensures live squids and all severed ragdoll parts (head + arms + tentacles,
 * mantle chunks, apex fin, and severed arms/tentacles/clubs) render seamlessly and continuously.
 */
(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./pixi_utils'], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./pixi_utils'));
    } else {
        root.PixiSquidRenderer = factory(root.PixiUtils);
    }
}(typeof self !== 'undefined' ? self : this, function (PixiUtils) {
    'use strict';

    const hexToNumber = (PixiUtils && PixiUtils.hexToNumber) ? PixiUtils.hexToNumber : function (hexStr, defaultHex = 0xffffff) {
        if (!hexStr) return defaultHex;
        if (typeof hexStr === 'number') return hexStr;
        if (typeof hexStr === 'string' && hexStr.charCodeAt(0) === 35 && hexStr.length === 7) {
            return parseInt(hexStr.substring(1), 16) || defaultHex;
        }
        return defaultHex;
    };

    const _EYE_SEG = 14;
    const _EYE_COS = new Float32Array(_EYE_SEG);
    const _EYE_SIN = new Float32Array(_EYE_SEG);
    for (let i = 0; i < _EYE_SEG; i++) {
        const a = (i / _EYE_SEG) * Math.PI * 2;
        _EYE_COS[i] = Math.cos(a);
        _EYE_SIN[i] = Math.sin(a);
    }

    const _camoPalScratch = {};
    function _mixHexNum(a, b, t) {
        const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
        const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
        return ((Math.round(ar + (br - ar) * t) & 255) << 16)
            | ((Math.round(ag + (bg - ag) * t) & 255) << 8)
            | (Math.round(ab + (bb - ab) * t) & 255);
    }

    function _getStealthPalette(pal, squid) {
        if (!squid || !squid.isHiding) return pal;
        const camoA = (typeof squid.camoAlpha === 'number') ? squid.camoAlpha : 1.0;
        const blend = Math.max(0.25, Math.min(0.88, 1.0 - camoA));
        const siltHex = 0x384442;
        _camoPalScratch.head = _mixHexNum(hexToNumber(pal.head, 0xd6685e), siltHex, blend);
        _camoPalScratch.mantle = _mixHexNum(hexToNumber(pal.mantle, 0xc44c44), siltHex, blend);
        _camoPalScratch.mantleShade = _mixHexNum(hexToNumber(pal.mantleShade, 0x8c2824), siltHex, blend);
        _camoPalScratch.fin = _mixHexNum(hexToNumber(pal.fin, 0xd95b52), siltHex, blend);
        _camoPalScratch.arm = _mixHexNum(hexToNumber(pal.arm, 0xd6685e), siltHex, blend);
        _camoPalScratch.tentacle = _mixHexNum(hexToNumber(pal.tentacle, 0xd6685e), siltHex, blend);
        _camoPalScratch.club = _mixHexNum(hexToNumber(pal.club, 0x8c2824), siltHex, blend);
        _camoPalScratch.spot = _mixHexNum(hexToNumber(pal.spot, 0x8c2824), siltHex, blend);
        _camoPalScratch.eyeSclera = _mixHexNum(hexToNumber(pal.eyeSclera, 0xfef3c7), siltHex, blend * 0.8);
        _camoPalScratch.pupil = _mixHexNum(hexToNumber(pal.pupil, 0x0f172a), siltHex, blend * 0.6);
        return _camoPalScratch;
    }

    function _drawRotatedOval(g, cx, cy, rx, ry, cosT, sinT) {
        for (let i = 0; i < _EYE_SEG; i++) {
            const lx = _EYE_COS[i] * rx;
            const ly = _EYE_SIN[i] * ry;
            const px = cx + lx * cosT - ly * sinT;
            const py = cy + lx * sinT + ly * cosT;
            if (i === 0) g.moveTo(px, py);
            else g.lineTo(px, py);
        }
        g.closePath();
    }

    const _leftPtsScratch = [];
    const _rightPtsScratch = [];
    for (let i = 0; i < 16; i++) {
        _leftPtsScratch.push({ x: 0, y: 0 });
        _rightPtsScratch.push({ x: 0, y: 0 });
    }

    const _INK_TUBE_SAMPLES = 19;

    // 6 distinct normalized [0..1, 0..1] branching glass crack patterns for the player squid ink tank HUD
    const _SQUID_TANK_CRACK_PATTERNS = [
        // 0: Top-right starburst fracture
        [[[0.72, 0.22], [0.46, 0.34], [0.22, 0.28], [0.06, 0.36]], [[0.46, 0.34], [0.58, 0.56], [0.34, 0.72]], [[0.72, 0.22], [0.92, 0.14]], [[0.72, 0.22], [0.84, 0.44], [0.94, 0.52]]],
        // 1: Mid-left spiderweb split
        [[[0.24, 0.48], [0.52, 0.42], [0.78, 0.52], [0.94, 0.46]], [[0.24, 0.48], [0.10, 0.28], [0.06, 0.14]], [[0.24, 0.48], [0.42, 0.68], [0.28, 0.84]], [[0.52, 0.42], [0.64, 0.22]]],
        // 2: Diagonal shear fracture
        [[[0.08, 0.18], [0.38, 0.36], [0.56, 0.52], [0.88, 0.74]], [[0.38, 0.36], [0.54, 0.24], [0.78, 0.20]], [[0.56, 0.52], [0.36, 0.68], [0.18, 0.76]], [[0.56, 0.52], [0.74, 0.50]]],
        // 3: Lower-right impact shatter
        [[[0.78, 0.70], [0.48, 0.62], [0.22, 0.68], [0.06, 0.58]], [[0.48, 0.62], [0.62, 0.38], [0.50, 0.20]], [[0.78, 0.70], [0.94, 0.80]], [[0.78, 0.70], [0.86, 0.52], [0.94, 0.44]]],
        // 4: Dual hairline fork from top & bottom
        [[[0.52, 0.10], [0.42, 0.28], [0.60, 0.44], [0.38, 0.60]], [[0.42, 0.28], [0.18, 0.38]], [[0.60, 0.44], [0.86, 0.38]], [[0.38, 0.60], [0.52, 0.78], [0.36, 0.88]]],
        // 5: Side-wall crescent shatter
        [[[0.92, 0.34], [0.66, 0.40], [0.58, 0.58], [0.86, 0.68]], [[0.66, 0.40], [0.42, 0.30], [0.20, 0.18]], [[0.58, 0.58], [0.34, 0.66], [0.14, 0.80]], [[0.66, 0.40], [0.78, 0.20]]]
    ];
    const _inkSpineX = new Float32Array(_INK_TUBE_SAMPLES);
    const _inkSpineY = new Float32Array(_INK_TUBE_SAMPLES);
    const _inkSpineW = new Float32Array(_INK_TUBE_SAMPLES);
    const _inkLeftX = new Float32Array(_INK_TUBE_SAMPLES);
    const _inkLeftY = new Float32Array(_INK_TUBE_SAMPLES);
    const _inkRightX = new Float32Array(_INK_TUBE_SAMPLES);
    const _inkRightY = new Float32Array(_INK_TUBE_SAMPLES);
    const _inkTubePoly = new Array(_INK_TUBE_SAMPLES * 4);

    function _ensureNodeTangents(nodes, ox, oy) {
        const len = nodes.length;
        for (let i = 0; i < len; i++) {
            const mn = nodes[i];
            let ang = mn.angle || 0;
            if (len >= 2) {
                if (i === 0) {
                    ang = Math.atan2(mn.y - nodes[1].y, mn.x - nodes[1].x);
                } else {
                    ang = Math.atan2(nodes[i - 1].y - mn.y, nodes[i - 1].x - mn.x);
                }
            }
            const nx = -Math.sin(ang);
            const ny = Math.cos(ang);
            const r = mn.radius || 10;
            _leftPtsScratch[i].x = (mn.x - ox) + nx * r;
            _leftPtsScratch[i].y = (mn.y - oy) + ny * r;
            _rightPtsScratch[i].x = (mn.x - ox) - nx * r;
            _rightPtsScratch[i].y = (mn.y - oy) - ny * r;
        }
    }

    class PixiSquidRenderer {
        constructor(parentContainer) {
            this.parentContainer = parentContainer || null;
            this._squidPool = [];
        }

        setParentContainer(container) {
            this.parentContainer = container || null;
        }

        _getPooledGraphics(idx) {
            if (idx < this._squidPool.length) return this._squidPool[idx];
            const g = new PIXI.Graphics();
            if (this.parentContainer && typeof this.parentContainer.addChild === 'function') {
                this.parentContainer.addChild(g);
            }
            this._squidPool.push(g);
            return g;
        }

        static drawLimbSegments(g, rootX, rootY, mountWorldAng, segs, maxSegments, isTentacle, hasClub, curlBias, pal, ox, oy, offX, offY, isShadow, shadAlpha, sc, isSeveredRoot) {
            const len = segs.length;
            if (len === 0) return;

            const armCol = hexToNumber(pal.arm, 0xe2887d);
            const shadeCol = hexToNumber(pal.mantleShade, 0x8c2824);
            const suckerCol = hexToNumber(pal.sucker, 0xf7d6cf);

            const rx = (rootX - ox) + offX;
            const ry = (rootY - oy) + offY;
            const baseR = isSeveredRoot ? Math.max(2.0 * sc, (segs[0].radius || 3.2 * sc)) : ((isTentacle ? 3.2 : 4.6) * sc);

            let prevX = rx;
            let prevY = ry;
            for (let s = 0; s < len; s++) {
                const seg = segs[s];
                const sx = (seg.x - ox) + offX;
                const sy = (seg.y - oy) + offY;
                const dx = sx - prevX;
                const dy = sy - prevY;
                const d = Math.hypot(dx, dy) || 1;
                const nx = -dy / d;
                const ny = dx / d;
                const r = seg.isClub ? (2.4 * sc) : (seg.radius || baseR);
                _leftPtsScratch[s].x = sx + nx * r;
                _leftPtsScratch[s].y = sy + ny * r;
                _rightPtsScratch[s].x = sx - nx * r;
                _rightPtsScratch[s].y = sy - ny * r;
                prevX = sx;
                prevY = sy;
            }

            const n0x = -Math.sin(mountWorldAng);
            const n0y = Math.cos(mountWorldAng);

            if (isShadow) {
                g.lineStyle(0);
                g.beginFill(0x020617, shadAlpha);
            } else {
                g.lineStyle(1.1, shadeCol, 0.85);
                g.beginFill(armCol, 0.96);
            }

            g.moveTo(rx + n0x * baseR, ry + n0y * baseR);
            for (let s = 0; s < len; s++) {
                g.lineTo(_leftPtsScratch[s].x, _leftPtsScratch[s].y);
            }
            const lastSeg = segs[len - 1];
            g.lineTo((lastSeg.x - ox) + offX, (lastSeg.y - oy) + offY);
            for (let s = len - 1; s >= 0; s--) {
                g.lineTo(_rightPtsScratch[s].x, _rightPtsScratch[s].y);
            }
            g.lineTo(rx - n0x * baseR, ry - n0y * baseR);
            g.closePath();
            g.endFill();

            // Clean severed cut cap on detached arm/tentacle ragdoll root
            if (isSeveredRoot && !isShadow) {
                g.lineStyle(1.2, shadeCol, 0.95);
                g.beginFill(0x9f1239, 0.85);
                g.drawCircle(rx, ry, Math.max(1.8 * sc, baseR * 0.72));
                g.endFill();
            }

            // Tentacular club ("main end part") when intact
            if (isTentacle && hasClub && len > 0) {
                const club = segs[len - 1];
                const prev = len >= 2 ? segs[len - 2] : { x: rootX, y: rootY };
                const cx = (club.x - ox) + offX;
                const cy = (club.y - oy) + offY;
                const cAng = Math.atan2(club.y - prev.y, club.x - prev.x);
                const cCos = Math.cos(cAng);
                const cSin = Math.sin(cAng);
                const cLatX = -cSin;
                const cLatY = cCos;
                const clubLen = 13.5 * sc;
                const clubWid = 6.2 * sc;

                if (isShadow) {
                    g.lineStyle(0);
                    g.beginFill(0x020617, shadAlpha);
                } else {
                    g.lineStyle(1.2, shadeCol, 0.95);
                    g.beginFill(armCol, 1.0);
                }
                g.moveTo(cx - cCos * (clubLen * 0.45), cy - cSin * (clubLen * 0.45));
                g.lineTo(cx + cCos * (clubLen * 0.05) + cLatX * clubWid, cy + cSin * (clubLen * 0.05) + cLatY * clubWid);
                g.lineTo(cx + cCos * (clubLen * 0.72), cy + cSin * (clubLen * 0.72));
                g.lineTo(cx + cCos * (clubLen * 0.05) - cLatX * clubWid, cy + cSin * (clubLen * 0.05) - cLatY * clubWid);
                g.closePath();
                g.endFill();

                if (!isShadow) {
                    g.lineStyle(0);
                    g.beginFill(suckerCol, 0.9);
                    g.drawCircle(cx + cCos * (clubLen * 0.05) + cLatX * (clubWid * 0.35), cy + cSin * (clubLen * 0.05) + cLatY * (clubWid * 0.35), 1.3 * sc);
                    g.drawCircle(cx + cCos * (clubLen * 0.05) - cLatX * (clubWid * 0.35), cy + cSin * (clubLen * 0.05) - cLatY * (clubWid * 0.35), 1.3 * sc);
                    g.drawCircle(cx + cCos * (clubLen * 0.32), cy + cSin * (clubLen * 0.32), 1.2 * sc);
                    g.endFill();
                }
            }

            // Suction cups along inner side of arms
            if (!isShadow && !isTentacle) {
                const sideSign = (curlBias || 0) >= 0 ? -1 : 1;
                g.lineStyle(0);
                g.beginFill(suckerCol, 0.88);
                for (let s = 0; s < len; s++) {
                    const seg = segs[s];
                    const sAng = seg.angle || mountWorldAng;
                    const perpX = -Math.sin(sAng);
                    const perpY = Math.cos(sAng);
                    const offR = (seg.radius || 3) * 0.72 * sideSign;
                    g.drawCircle((seg.x - ox) + perpX * offR, (seg.y - oy) + perpY * offR, Math.max(0.9, 1.45 * sc * (1 - s * 0.1)));
                }
                g.endFill();
            }
        }

        static drawMantleChain(g, nodes, segDist, pal, spots, startPortion, portionCount, hasFrontCollar, hasPointedTip, ox, oy, offX, offY, isShadow, shadAlpha, sc) {
            const mLen = nodes.length;
            if (mLen === 0) return;

            const mantleCol = hexToNumber(pal.mantle, 0xc2413b);
            const shadeCol = hexToNumber(pal.mantleShade, 0x8c2824);
            const speckleCol = hexToNumber(pal.speckle, 0x661816);

            _ensureNodeTangents(nodes, ox - offX, oy - offY);

            const m0 = nodes[0];
            const a0 = (mLen >= 2) ? Math.atan2(m0.y - nodes[1].y, m0.x - nodes[1].x) : (m0.angle || 0);
            const c0Ext = hasFrontCollar ? (7.0 * sc) : (2.5 * sc);
            const c0x = (m0.x - ox) + offX + Math.cos(a0) * c0Ext;
            const c0y = (m0.y - oy) + offY + Math.sin(a0) * c0Ext;

            const tip = nodes[mLen - 1];
            const aTip = (mLen >= 2) ? Math.atan2(nodes[mLen - 2].y - tip.y, nodes[mLen - 2].x - tip.x) : (tip.angle || 0);
            const tipExt = hasPointedTip ? (11.0 * sc) : (2.5 * sc);
            const tipX = (tip.x - ox) + offX - Math.cos(aTip) * tipExt;
            const tipY = (tip.y - oy) + offY - Math.sin(aTip) * tipExt;

            if (isShadow) {
                g.lineStyle(0);
                g.beginFill(0x020617, shadAlpha);
            } else {
                g.lineStyle(1.8, shadeCol, 1.0);
                g.beginFill(mantleCol, 0.98);
            }

            g.moveTo(c0x, c0y);
            for (let i = 0; i < mLen; i++) {
                g.lineTo(_leftPtsScratch[i].x, _leftPtsScratch[i].y);
            }
            g.lineTo(tipX, tipY);
            for (let i = mLen - 1; i >= 0; i--) {
                g.lineTo(_rightPtsScratch[i].x, _rightPtsScratch[i].y);
            }
            g.closePath();
            g.endFill();

            if (isShadow) return;

            // Chromatophore speckles mapped to active mantle portions
            if (spots && spots.length > 0) {
                const maxPortion = startPortion + portionCount;
                g.lineStyle(0);
                g.beginFill(speckleCol, 0.58);
                for (let i = 0; i < spots.length; i++) {
                    const sp = spots[i];
                    if (sp.portionIndex < startPortion || sp.portionIndex >= maxPortion) continue;
                    const localIdx = Math.min(mLen - 1, sp.portionIndex - startPortion);
                    const mn = nodes[localIdx];
                    const mnAng = (mLen >= 2)
                        ? (localIdx === 0 ? Math.atan2(mn.y - nodes[1].y, mn.x - nodes[1].x) : Math.atan2(nodes[localIdx - 1].y - mn.y, nodes[localIdx - 1].x - mn.x))
                        : (mn.angle || 0);
                    const mnCos = Math.cos(mnAng);
                    const mnSin = Math.sin(mnAng);
                    const mnLatX = -mnSin;
                    const mnLatY = mnCos;
                    const sx = (mn.x - ox) - mnCos * ((sp.along - 0.5) * segDist * 0.85) + mnLatX * (sp.lat * mn.radius * 0.55);
                    const sy = (mn.y - oy) - mnSin * ((sp.along - 0.5) * segDist * 0.85) + mnLatY * (sp.lat * mn.radius * 0.55);
                    g.drawCircle(sx, sy, sp.r);
                }
                g.endFill();
            }

            // Severed front cut rim when portion 0 was left behind on the squid
            if (!hasFrontCollar) {
                const fLatX = -Math.sin(a0);
                const fLatY = Math.cos(a0);
                const fR = (m0.radius || 12) * 0.82;
                g.lineStyle(1.6, shadeCol, 1.0);
                g.beginFill(0x881337, 0.9);
                g.moveTo((m0.x - ox) + fLatX * fR, (m0.y - oy) + fLatY * fR);
                g.lineTo((m0.x - ox) + Math.cos(a0) * (3.5 * sc), (m0.y - oy) + Math.sin(a0) * (3.5 * sc));
                g.lineTo((m0.x - ox) - fLatX * fR, (m0.y - oy) - fLatY * fR);
                g.closePath();
                g.endFill();
            } else {
                // Collar rim arch over back of head
                const cLatX = -Math.sin(a0);
                const cLatY = Math.cos(a0);
                const collarR = (m0.radius || 16) * 0.98;
                g.lineStyle(2.0, shadeCol, 0.95);
                g.moveTo((m0.x - ox) + cLatX * collarR + Math.cos(a0) * (4 * sc), (m0.y - oy) + cLatY * collarR + Math.sin(a0) * (4 * sc));
                g.lineTo((m0.x - ox) + Math.cos(a0) * (7.5 * sc), (m0.y - oy) + Math.sin(a0) * (7.5 * sc));
                g.lineTo((m0.x - ox) - cLatX * collarR + Math.cos(a0) * (4 * sc), (m0.y - oy) - cLatY * collarR + Math.sin(a0) * (4 * sc));
            }

            // Severed back cut rim when apex portion was cut off
            if (!hasPointedTip) {
                const tLatX = -Math.sin(aTip);
                const tLatY = Math.cos(aTip);
                const cutR = (tip.radius || 12) * 0.82;
                g.lineStyle(1.8, shadeCol, 1.0);
                g.beginFill(0x881337, 0.9);
                g.moveTo((tip.x - ox) + tLatX * cutR, (tip.y - oy) + tLatY * cutR);
                g.lineTo((tip.x - ox) - Math.cos(aTip) * (4.0 * sc), (tip.y - oy) - Math.sin(aTip) * (4.0 * sc));
                g.lineTo((tip.x - ox) - tLatX * cutR, (tip.y - oy) - tLatY * cutR);
                g.closePath();
                g.endFill();
            }
        }

        static drawFinWings(g, prevNode, apexNode, finSpan, pal, ox, oy, offX, offY, isShadow, shadAlpha, sc, showCutBase, drawLeft = true, drawRight = true) {
            if (!drawLeft && !drawRight) return;
            const finCol = hexToNumber(pal.fin, 0xd95b52);
            const shadeCol = hexToNumber(pal.mantleShade, 0x8c2824);

            const ang = (prevNode && apexNode && (prevNode !== apexNode))
                ? Math.atan2(prevNode.y - apexNode.y, prevNode.x - apexNode.x)
                : (apexNode.angle || 0);
            const dirX = Math.cos(ang);
            const dirY = Math.sin(ang);
            const latX = -dirY;
            const latY = dirX;

            const apexX = (apexNode.x - ox) + offX - dirX * (9.0 * sc);
            const apexY = (apexNode.y - oy) + offY - dirY * (9.0 * sc);
            const baseAnchorX = prevNode ? ((prevNode.x + apexNode.x) * 0.5 - ox) : ((apexNode.x - ox) + dirX * (7.0 * sc));
            const baseAnchorY = prevNode ? ((prevNode.y + apexNode.y) * 0.5 - oy) : ((apexNode.y - oy) + dirY * (7.0 * sc));
            const baseX = baseAnchorX + offX + dirX * (2.0 * sc);
            const baseY = baseAnchorY + offY + dirY * (2.0 * sc);
            const wingSpan = finSpan || (26 * sc);

            for (let side = -1; side <= 1; side += 2) {
                if (side < 0 && !drawLeft) continue;
                if (side > 0 && !drawRight) continue;
                const wingX = baseX - dirX * (6.0 * sc) + latX * (side * wingSpan);
                const wingY = baseY - dirY * (6.0 * sc) + latY * (side * wingSpan);

                if (isShadow) {
                    g.lineStyle(0);
                    g.beginFill(0x020617, shadAlpha);
                } else {
                    g.lineStyle(1.5, shadeCol, 0.95);
                    g.beginFill(finCol, 0.95);
                }
                g.moveTo(apexX, apexY);
                g.lineTo(wingX, wingY);
                g.lineTo(baseX, baseY);
                g.closePath();
                g.endFill();
            }

            if (showCutBase && !isShadow) {
                const cutLat = (drawLeft && !drawRight) ? -2.2 * sc : ((drawRight && !drawLeft) ? 2.2 * sc : 0);
                g.lineStyle(1.4, shadeCol, 1.0);
                g.beginFill(0x881337, 0.9);
                g.drawCircle(baseX - dirX * (3.0 * sc) + latX * cutLat, baseY - dirY * (3.0 * sc) + latY * cutLat, 3.0 * sc);
                g.endFill();
            }
        }

        static drawSquidHead(g, headX, headY, headAngle, headRadius, pal, eyes, isDeadEyes, hasMantleCollar, ox, oy, offX, offY, isShadow, shadAlpha, sc, eyeState = null) {
            const headCol = hexToNumber(pal.head, 0xd6685e);
            const shadeCol = hexToNumber(pal.mantleShade, 0x8c2824);
            const scleraCol = hexToNumber(pal.eyeSclera, 0xfef3c7);
            const pupilCol = hexToNumber(pal.pupil, 0x0f172a);

            const hx = (headX - ox) + offX;
            const hy = (headY - oy) + offY;
            const cosA = Math.cos(headAngle);
            const sinA = Math.sin(headAngle);
            const latX = -sinA;
            const latY = cosA;

            if (isShadow) {
                g.lineStyle(0);
                g.beginFill(0x020617, shadAlpha);
                g.drawCircle(hx, hy, headRadius * 0.95);
                g.endFill();
                return;
            }

            if (!hasMantleCollar) {
                g.lineStyle(1.4, shadeCol, 1.0);
                g.beginFill(0x9f1239, 0.85);
                g.drawCircle(hx - cosA * (9 * sc), hy - sinA * (9 * sc), 9.5 * sc);
                g.endFill();
            }

            g.lineStyle(1.6, shadeCol, 0.95);
            g.beginFill(headCol, 1.0);
            g.drawCircle(hx, hy, headRadius * 0.92);
            g.endFill();

            const eyeFwd = 4.5 * sc;
            const eyeLat = 12.2 * sc;
            const eyeR = 4.6 * sc;

            let blinkRatio = 0;
            let expr = 'NEUTRAL';
            if (!isDeadEyes && eyeState) {
                if (eyeState.isBlinking && eyeState.blinkDuration > 0) {
                    blinkRatio = Math.sin(Math.min(1.0, Math.max(0.0, eyeState.blinkElapsed / eyeState.blinkDuration)) * Math.PI);
                }
                expr = eyeState.eyeExpr || (eyeState.disorientTimer > 0 ? 'DAZED' : 'NEUTRAL');
            }
            const isFullBlink = !isDeadEyes && blinkRatio >= 0.85;
            const offXTrack = (eyeState && eyeState.pupilOffsetX !== undefined) ? eyeState.pupilOffsetX : (cosA * 1.3);
            const offYTrack = (eyeState && eyeState.pupilOffsetY !== undefined) ? eyeState.pupilOffsetY : (sinA * 1.3);

            const eSx = (eyeState && typeof eyeState.eyeScaleX === 'number') ? eyeState.eyeScaleX : 1.0;
            const eSy = (eyeState && typeof eyeState.eyeScaleY === 'number') ? eyeState.eyeScaleY : 1.0;
            const eSlant = (eyeState && typeof eyeState.eyeSlant === 'number') ? eyeState.eyeSlant : 0.0;
            const ePup = (eyeState && typeof eyeState.eyePupilScale === 'number') ? eyeState.eyePupilScale : 1.0;
            const eOffMul = (eyeState && typeof eyeState.eyePupilOffsetMul === 'number') ? eyeState.eyePupilOffsetMul : 1.0;
            const eUl = (eyeState && typeof eyeState.eyeUpperLid === 'number') ? eyeState.eyeUpperLid : 0.0;
            const eLl = (eyeState && typeof eyeState.eyeLowerLid === 'number') ? eyeState.eyeLowerLid : 0.0;
            const eJit = (eyeState && typeof eyeState.eyeJitter === 'number') ? eyeState.eyeJitter : 0.0;
            const nowSec = (eJit > 0.02) ? (((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) * 0.001) : 0;

            for (let s = -1; s <= 1; s += 2) {
                const ex = (eyes && eyes[s === -1 ? 0 : 1]) ? (eyes[s === -1 ? 0 : 1].x - ox) : (hx + cosA * eyeFwd + latX * (s * eyeLat));
                const ey = (eyes && eyes[s === -1 ? 0 : 1]) ? (eyes[s === -1 ? 0 : 1].y - oy) : (hy + sinA * eyeFwd + latY * (s * eyeLat));

                const eyeTiltAng = headAngle + (s * eSlant * 0.45);
                const cosE = Math.cos(eyeTiltAng);
                const sinE = Math.sin(eyeTiltAng);
                const socRx = eyeR * 1.18 * eSx;
                const socRy = eyeR * 1.18 * eSy;

                g.lineStyle(1.2, shadeCol, 0.9);
                g.beginFill(headCol, 1.0);
                _drawRotatedOval(g, ex, ey, socRx, socRy, cosE, sinE);
                g.endFill();

                if (isFullBlink) {
                    // Closed blink eyelid arc
                    g.lineStyle(1.5, pupilCol, 0.9);
                    g.moveTo(ex - cosA * (eyeR * 0.78), ey - sinA * (eyeR * 0.78));
                    g.quadraticCurveTo(ex + latX * (s * eyeR * 0.35), ey + latY * (s * eyeR * 0.35), ex + cosA * (eyeR * 0.78), ey + sinA * (eyeR * 0.78));
                    continue;
                }

                const sclRx = eyeR * 0.92 * eSx;
                const sclRy = eyeR * 0.92 * eSy;
                g.lineStyle(0);
                g.beginFill(scleraCol, 1.0);
                _drawRotatedOval(g, ex, ey, sclRx, sclRy, cosE, sinE);
                g.endFill();

                if (isDeadEyes) {
                    g.lineStyle(1.5, pupilCol, 1.0);
                    const xr = eyeR * 0.48;
                    g.moveTo(ex - xr, ey - xr);
                    g.lineTo(ex + xr, ey + xr);
                    g.moveTo(ex + xr, ey - xr);
                    g.lineTo(ex - xr, ey + xr);
                } else if (expr === 'DAZED') {
                    const jitX = (eJit > 0.02) ? Math.sin(nowSec * 36.0 + s * 1.7) * eJit * 0.45 * sc : 0;
                    const jitY = (eJit > 0.02) ? Math.cos(nowSec * 41.0 + s * 2.3) * eJit * 0.45 * sc : 0;
                    const px = ex - cosA * (1.0 * sc) + latX * (s * 1.5 * sc) + jitX;
                    const py = ey - sinA * (1.0 * sc) + latY * (s * 1.5 * sc) + jitY;
                    g.beginFill(pupilCol, 1.0);
                    g.drawCircle(px, py, eyeR * 0.48 * ePup);
                    g.endFill();
                } else {
                    const jitX = (eJit > 0.02) ? Math.sin(nowSec * 48.0 + s * 1.9) * eJit * 0.55 * sc : 0;
                    const jitY = (eJit > 0.02) ? Math.cos(nowSec * 53.0 + s * 2.1) * eJit * 0.55 * sc : 0;
                    const px = ex + offXTrack * eOffMul + jitX;
                    const py = ey + offYTrack * eOffMul + jitY;
                    const pupR = Math.max(1.1 * sc, eyeR * 0.48 * ePup);
                    g.beginFill(pupilCol, 1.0);
                    g.drawCircle(px, py, pupR);
                    g.endFill();
                    g.beginFill(0xffffff, 0.9);
                    g.drawCircle(px - eyeR * 0.16 * ePup, py - eyeR * 0.16 * ePup, Math.max(0.5 * sc, eyeR * 0.17 * ePup));
                    g.endFill();

                    // Smooth animated upper & lower slanted eyelids (INKING glare, HURT wince, etc.)
                    if (eUl > 0.04) {
                        const outX = -sinE * s;
                        const outY = cosE * s;
                        const lidEdge = sclRy * (1.0 - eUl * 1.25);
                        const x1 = ex - cosE * (sclRx * 1.06) + outX * lidEdge;
                        const y1 = ey - sinE * (sclRx * 1.06) + outY * lidEdge;
                        const x2 = ex + cosE * (sclRx * 1.06) + outX * lidEdge;
                        const y2 = ey + sinE * (sclRx * 1.06) + outY * lidEdge;
                        const tx1 = ex - cosE * (sclRx * 1.12) + outX * (sclRy * 1.22);
                        const ty1 = ey - sinE * (sclRx * 1.12) + outY * (sclRy * 1.22);
                        const tx2 = ex + cosE * (sclRx * 1.12) + outX * (sclRy * 1.22);
                        const ty2 = ey + sinE * (sclRx * 1.12) + outY * (sclRy * 1.22);
                        g.lineStyle(0);
                        g.beginFill(headCol, 1.0);
                        g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(tx2, ty2); g.lineTo(tx1, ty1); g.closePath();
                        g.endFill();
                        g.lineStyle(Math.max(1.0, 1.35 * sc), shadeCol, 0.95);
                        g.moveTo(x1, y1); g.lineTo(x2, y2);
                    }
                    if (eLl > 0.04) {
                        const inX = sinE * s;
                        const inY = -cosE * s;
                        const lidEdge = sclRy * (1.0 - eLl * 1.15);
                        const x1 = ex - cosE * (sclRx * 1.04) + inX * lidEdge;
                        const y1 = ey - sinE * (sclRx * 1.04) + inY * lidEdge;
                        const x2 = ex + cosE * (sclRx * 1.04) + inX * lidEdge;
                        const y2 = ey + sinE * (sclRx * 1.04) + inY * lidEdge;
                        const bx1 = ex - cosE * (sclRx * 1.10) + inX * (sclRy * 1.20);
                        const by1 = ey - sinE * (sclRx * 1.10) + inY * (sclRy * 1.20);
                        const bx2 = ex + cosE * (sclRx * 1.10) + inX * (sclRy * 1.20);
                        const by2 = ey + sinE * (sclRx * 1.10) + inY * (sclRy * 1.20);
                        g.lineStyle(0);
                        g.beginFill(headCol, 1.0);
                        g.moveTo(x1, y1); g.lineTo(x2, y2); g.lineTo(bx2, by2); g.lineTo(bx1, by1); g.closePath();
                        g.endFill();
                        g.lineStyle(Math.max(0.9, 1.15 * sc), shadeCol, 0.85);
                        g.moveTo(x1, y1); g.lineTo(x2, y2);
                    }
                }
            }
        }

        /**
         * Renders any severed squid ragdoll piece (main body with arms/tentacles/mantle/fin,
         * severed mantle chunk, severed fin, or severed arm/tentacle/club) in pure WebGL.
         */
        static drawSquidRagdollPiece(g, sg, piece, pieceAlpha, shadOffX, shadOffY, pieceShadAlpha, zScale, dynShadows, shadZScale) {
            const pal = piece.squidPalette || {};
            const sc = piece.squidScale || 1.0;
            const ox = piece.x;
            const oy = piece.y;
            const nodes = piece.nodes || [];
            const nLen = nodes.length;
            const effectiveShadScale = (typeof shadZScale === 'number') ? shadZScale : zScale;

            const drawPass = (target, offX, offY, isShad, shAlpha) => {
                target.clear();
                if (piece.isSquidFin) {
                    const n0 = nodes[0] || piece;
                    const n1 = nodes[1] || n0;
                    const fSide = piece.squidFinSide;
                    const dLeft = (fSide === undefined || fSide === null || fSide === 0 || fSide < 0);
                    const dRight = (fSide === undefined || fSide === null || fSide === 0 || fSide > 0);
                    PixiSquidRenderer.drawFinWings(target, n0, n1, piece.squidFinSpan || (26 * sc), pal, ox, oy, offX, offY, isShad, shAlpha, sc, true, dLeft, dRight);
                    return;
                }

                if (piece.isSquidLimb) {
                    if (nLen === 0) return;
                    const r0 = nodes[0];
                    const ang = (nLen >= 2) ? Math.atan2(nodes[1].y - r0.y, nodes[1].x - r0.x) : (r0.angle || piece.angle || 0);
                    PixiSquidRenderer.drawLimbSegments(
                        target,
                        r0.x,
                        r0.y,
                        ang,
                        nodes,
                        piece.squidMaxSegments || nLen,
                        Boolean(piece.isSquidTentacle),
                        Boolean(piece.hasSquidClub),
                        piece.squidCurlBias || 0,
                        pal,
                        ox,
                        oy,
                        offX,
                        offY,
                        isShad,
                        shAlpha,
                        sc,
                        true
                    );
                    return;
                }

                if (piece.isSquidMantle) {
                    if (nLen === 0) return;
                    const startP = piece.squidStartPortion || 0;
                    const pCount = piece.squidPortionCount || nLen;
                    const hasCollar = (startP === 0);
                    const hasTip = (startP + pCount >= 4);
                    if (piece.hasSquidFin && nLen >= 2) {
                        const dLeft = (piece.hasSquidFinLeft !== undefined) ? Boolean(piece.hasSquidFinLeft) : true;
                        const dRight = (piece.hasSquidFinRight !== undefined) ? Boolean(piece.hasSquidFinRight) : true;
                        PixiSquidRenderer.drawFinWings(target, nodes[Math.max(0, nLen - 2)], nodes[nLen - 1], piece.squidFinSpan || (26 * sc), pal, ox, oy, offX, offY, isShad, shAlpha, sc, false, dLeft, dRight);
                    }
                    PixiSquidRenderer.drawMantleChain(
                        target,
                        nodes,
                        piece.squidSegDist || (14.5 * sc),
                        pal,
                        piece.squidSpots || null,
                        startP,
                        pCount,
                        hasCollar,
                        hasTip,
                        ox,
                        oy,
                        offX,
                        offY,
                        isShad,
                        shAlpha,
                        sc
                    );
                    return;
                }

                // Dead squid main body: arms + tentacles + head + remaining mantle + fin
                if (piece.isSquidBody && nLen > 0) {
                    const head = nodes[0];
                    const hAng = piece.angle || head.angle || 0;
                    const tentacles = piece.squidTentacles || [];
                    const arms = piece.squidArms || [];

                    for (let t = 0; t < tentacles.length; t++) {
                        const tent = tentacles[t];
                        if (!tent.segments || tent.segments.length === 0) continue;
                        const mAng = hAng + tent.mountAngle;
                        const rx = head.x + Math.cos(mAng) * tent.mountDist;
                        const ry = head.y + Math.sin(mAng) * tent.mountDist;
                        PixiSquidRenderer.drawLimbSegments(target, rx, ry, mAng, tent.segments, tent.maxSegments, true, tent.hasClub, tent.curlBias, pal, ox, oy, offX, offY, isShad, shAlpha, sc, false);
                    }
                    for (let a = 0; a < arms.length; a++) {
                        const arm = arms[a];
                        if (!arm.segments || arm.segments.length === 0) continue;
                        const mAng = hAng + arm.mountAngle;
                        const rx = head.x + Math.cos(mAng) * arm.mountDist;
                        const ry = head.y + Math.sin(mAng) * arm.mountDist;
                        PixiSquidRenderer.drawLimbSegments(target, rx, ry, mAng, arm.segments, arm.maxSegments, false, false, arm.curlBias, pal, ox, oy, offX, offY, isShad, shAlpha, sc, false);
                    }

                    const mCount = (typeof piece.squidMantleCount === 'number') ? piece.squidMantleCount : Math.max(0, nLen - 1);
                    const mantleSlice = (mCount > 0 && nLen > 1) ? nodes.slice(1, 1 + mCount) : null;
                    const hasCollar = Boolean(mantleSlice && mantleSlice.length > 0);

                    PixiSquidRenderer.drawSquidHead(target, head.x, head.y, hAng, head.radius || (16 * sc), pal, null, true, hasCollar, ox, oy, offX, offY, isShad, shAlpha, sc);

                    if (mantleSlice && mantleSlice.length > 0) {
                        if (piece.hasSquidFin && mantleSlice.length >= 4) {
                            const dLeft = (piece.hasSquidFinLeft !== undefined) ? Boolean(piece.hasSquidFinLeft) : true;
                            const dRight = (piece.hasSquidFinRight !== undefined) ? Boolean(piece.hasSquidFinRight) : true;
                            PixiSquidRenderer.drawFinWings(target, mantleSlice[2], mantleSlice[3], piece.squidFinSpan || (26 * sc), pal, ox, oy, offX, offY, isShad, shAlpha, sc, false, dLeft, dRight);
                        }
                        PixiSquidRenderer.drawMantleChain(
                            target,
                            mantleSlice,
                            piece.squidSegDist || (14.5 * sc),
                            pal,
                            piece.squidSpots || null,
                            0,
                            mantleSlice.length,
                            true,
                            mantleSlice.length >= 4,
                            ox,
                            oy,
                            offX,
                            offY,
                            isShad,
                            shAlpha,
                            sc
                        );
                    }
                }
            };

            drawPass(g, 0, 0, false, 1.0);
            g.visible = true;
            g.position.set(ox, oy);
            g.rotation = 0;
            g.scale.set(zScale);
            g.alpha = pieceAlpha;

            if (sg) {
                drawPass(sg, 0, 0, true, 1.0);
                sg.visible = dynShadows;
                sg.position.set(ox + shadOffX, oy + shadOffY);
                sg.rotation = 0;
                sg.scale.set(effectiveShadScale);
                sg.alpha = pieceShadAlpha;
            }
        }

        static drawSquidEntity(g, squid, total3DScale = 1.0, shadOffX = 4.5, shadOffY = 6.0, shadAlpha = 0.22, extraAlpha = 1.0) {
            if (!g || !squid) return;
            g.clear();
            const pal = _getStealthPalette(squid.palette || {}, squid);
            const sc = squid.scale || 1.0;
            const ox = squid.x;
            const oy = squid.y;
            const dynShadows = (typeof dynamicShadowsEnabled === 'undefined' || dynamicShadowsEnabled);

            const mNodes = squid.mantleNodes || [];
            const mLen = mNodes.length;

            // 1. SEA-FLOOR SHADOW PASS
            if (dynShadows) {
                for (let t = 0; t < squid.tentacles.length; t++) {
                    const tent = squid.tentacles[t];
                    const mAng = squid.angle + tent.mountAngle;
                    const rx = squid.x + Math.cos(mAng) * tent.mountDist;
                    const ry = squid.y + Math.sin(mAng) * tent.mountDist;
                    PixiSquidRenderer.drawLimbSegments(g, rx, ry, mAng, tent.segments, tent.maxSegments, true, tent.hasClub, tent.curlBias, pal, ox, oy, shadOffX, shadOffY, true, shadAlpha * 0.85, sc, false);
                }
                for (let a = 0; a < squid.arms.length; a++) {
                    const arm = squid.arms[a];
                    const mAng = squid.angle + arm.mountAngle;
                    const rx = squid.x + Math.cos(mAng) * arm.mountDist;
                    const ry = squid.y + Math.sin(mAng) * arm.mountDist;
                    PixiSquidRenderer.drawLimbSegments(g, rx, ry, mAng, arm.segments, arm.maxSegments, false, false, arm.curlBias, pal, ox, oy, shadOffX, shadOffY, true, shadAlpha * 0.85, sc, false);
                }
                PixiSquidRenderer.drawSquidHead(g, squid.x, squid.y, squid.angle, squid.radius, pal, squid.eyes, false, mLen > 0, ox, oy, shadOffX, shadOffY, true, shadAlpha, sc);
                if (mLen > 0) {
                    PixiSquidRenderer.drawMantleChain(g, mNodes, squid.mantleSegDist, pal, squid.chromatophoreSpots, 0, mLen, true, mLen === 4, ox, oy, shadOffX, shadOffY, true, shadAlpha, sc);
                }
                const _hasL = (squid.hasFinLeft !== undefined) ? Boolean(squid.hasFinLeft) : Boolean(squid.hasFin);
                const _hasR = (squid.hasFinRight !== undefined) ? Boolean(squid.hasFinRight) : Boolean(squid.hasFin);
                if ((_hasL || _hasR) && mLen >= 4) {
                    PixiSquidRenderer.drawFinWings(g, mNodes[2], mNodes[3], squid.finSpan, pal, ox, oy, shadOffX, shadOffY, true, shadAlpha, sc, false, _hasL, _hasR);
                }
            }

            // 2. ARMS (5) & TENTACLES (2)
            for (let t = 0; t < squid.tentacles.length; t++) {
                const tent = squid.tentacles[t];
                const mAng = squid.angle + tent.mountAngle;
                const rx = squid.x + Math.cos(mAng) * tent.mountDist;
                const ry = squid.y + Math.sin(mAng) * tent.mountDist;
                PixiSquidRenderer.drawLimbSegments(g, rx, ry, mAng, tent.segments, tent.maxSegments, true, tent.hasClub, tent.curlBias, pal, ox, oy, 0, 0, false, 1.0, sc, false);
            }
            for (let a = 0; a < squid.arms.length; a++) {
                const arm = squid.arms[a];
                const mAng = squid.angle + arm.mountAngle;
                const rx = squid.x + Math.cos(mAng) * arm.mountDist;
                const ry = squid.y + Math.sin(mAng) * arm.mountDist;
                PixiSquidRenderer.drawLimbSegments(g, rx, ry, mAng, arm.segments, arm.maxSegments, false, false, arm.curlBias, pal, ox, oy, 0, 0, false, 1.0, sc, false);
            }

            // 3. MAIN BODY (HEAD) & 2 PROTRUDING EYES
            PixiSquidRenderer.drawSquidHead(g, squid.x, squid.y, squid.angle, squid.radius, pal, squid.eyes, false, mLen > 0, ox, oy, 0, 0, false, 1.0, sc, squid);

            // 4. FINS (left and right independently intact on apex mantle portion 3)
            const hasFinL = (squid.hasFinLeft !== undefined) ? Boolean(squid.hasFinLeft) : Boolean(squid.hasFin);
            const hasFinR = (squid.hasFinRight !== undefined) ? Boolean(squid.hasFinRight) : Boolean(squid.hasFin);
            if ((hasFinL || hasFinR) && mLen >= 4) {
                PixiSquidRenderer.drawFinWings(g, mNodes[2], mNodes[3], squid.finSpan, pal, ox, oy, 0, 0, false, 1.0, sc, false, hasFinL, hasFinR);
            }

            // 5. MANTLE (4 severable portions) + CHROMATOPHORE SPECKLES
            if (mLen > 0) {
                PixiSquidRenderer.drawMantleChain(g, mNodes, squid.mantleSegDist, pal, squid.chromatophoreSpots, 0, mLen, true, mLen === 4, ox, oy, 0, 0, false, 1.0, sc);
            }

            // 6. BOOST-TO-EAT MANTLE BRUSH RIPPLE & ORAL ANTICIPATION CONTINUITY
            if ((squid.mantleBrushTimer || 0) > 0 && mLen >= 2) {
                const bDur = Math.max(0.01, squid.mantleBrushDuration || 0.42);
                const bp = Math.max(0, Math.min(1.0, squid.mantleBrushTimer / bDur));
                const mn1 = mNodes[1];
                const mn2 = mNodes[Math.min(2, mLen - 1)];
                const mAng = Math.atan2(mn1.y - mn2.y, mn1.x - mn2.x);
                const side = squid._mantleBrushSide || 1;
                const latX = -Math.sin(mAng) * side;
                const latY = Math.cos(mAng) * side;
                const rOff = ((mn1.radius || 14 * sc) + 3.5 * sc) * (1.0 + (1.0 - bp) * 0.35);
                g.lineStyle(Math.max(1.0, 1.8 * sc * bp), 0xe0f2fe, 0.55 * bp);
                g.moveTo((mn1.x - ox) + latX * rOff, (mn1.y - oy) + latY * rOff);
                g.lineTo((mn2.x - ox) + latX * (rOff * 0.85), (mn2.y - oy) + latY * (rOff * 0.85));
            }
            const eatContBlend = (typeof squid.postBoostEatBlend === 'number') ? squid.postBoostEatBlend : 0;
            if (eatContBlend > 0.05 && (!squid._grabState || !squid._grabState.active)) {
                const oralDist = (squid.radius || 16 * sc) * 0.72;
                const oxBase = (squid.x + Math.cos(squid.angle) * oralDist) - ox;
                const oyBase = (squid.y + Math.sin(squid.angle) * oralDist) - oy;
                g.lineStyle(Math.max(0.8, 1.3 * sc), 0xbae6fd, 0.40 * eatContBlend);
                g.drawCircle(oxBase, oyBase, (4.5 + 3.5 * eatContBlend) * sc);
            }

            // 7. FAUNA CONSUMPTION GLOW AT ORAL BASE (0.255s XP conversion)
            PixiSquidRenderer.drawConsumingPreyAtBase(g, squid, ox, oy, sc);

            // 7. ANTERIOR INK SIPHON NOZZLE OPENING (dilates between parted arms during PRIMING / SPRAYING)
            const inkOpen = (typeof squid.inkPrimeBlend === 'number') ? squid.inkPrimeBlend : 0;
            if (inkOpen > 0.05) {
                const nozzleDist = (squid.radius || 16 * sc) * 0.72;
                const nx = (squid.x + Math.cos(squid.angle) * nozzleDist) - ox;
                const ny = (squid.y + Math.sin(squid.angle) * nozzleDist) - oy;
                const openR = Math.max(1.5, (2.2 + 3.2 * inkOpen) * sc);
                const isSpraying = (squid.inkState === 'SPRAYING');
                g.lineStyle(Math.max(0.8, 1.3 * sc), isSpraying ? 0x6366f1 : 0x4338ca, 0.75 * inkOpen);
                g.beginFill(0x060512, 0.92 * inkOpen);
                g.drawCircle(nx, ny, openR);
                g.endFill();
            }

            g.position.set(ox, oy);
            g.scale.set(total3DScale);
            const camoA = (typeof squid.camoAlpha === 'number') ? squid.camoAlpha : 1.0;
            g.alpha = camoA * extraAlpha;
        }

        static drawSquidDashBlurGhosts(blurG, blurShadowG, squid, blurMulti, finalShadX, finalShadY, shadAlpha) {
            if (!blurG || !squid || blurMulti <= 0.04) return;
            const curSpeed = Math.hypot(squid.vx || 0, squid.vy || 0);
            const dirX = curSpeed > 0.1 ? (squid.vx / curSpeed) : Math.cos(squid.angle);
            const dirY = curSpeed > 0.1 ? (squid.vy / curSpeed) : Math.sin(squid.angle);
            const pal = squid.palette || {};
            const glowCol = hexToNumber(pal.mantle || squid.color, 0xc2413b);
            const finCol = hexToNumber(pal.fin || pal.arm, 0xd95b52);
            const mNodes = squid.mantleNodes || [];
            const sc = squid.scale || 1.0;

            for (let pass = 0; pass < 3; pass++) {
                const dist = (14 + pass * 14) * blurMulti;
                const gAlpha = Math.max(0.05, Math.min(0.45, (0.34 - pass * 0.09) * blurMulti));
                blurG.lineStyle(0);
                blurG.beginFill(glowCol, gAlpha);
                blurG.drawCircle(squid.x - dirX * dist, squid.y - dirY * dist, squid.radius * (0.94 + pass * 0.04));
                for (let m = 0; m < mNodes.length; m++) {
                    const mn = mNodes[m];
                    const atten = Math.max(0.25, 1.0 - (m + 1) * 0.18);
                    blurG.drawCircle(mn.x - dirX * (dist * atten), mn.y - dirY * (dist * atten), (mn.radius || 10 * sc) * (0.95 + pass * 0.03));
                }
                blurG.endFill();
            }

            // Hydrodynamic siphon & flank jet streaks
            const normX = -dirY;
            const normY = dirX;
            const flankSpan = squid.radius * 0.92;
            const streakLen = (28 + 10 * sc) * blurMulti;
            const streakW = Math.max(1.8, 3.8 * sc * blurMulti);
            blurG.lineStyle(streakW, finCol, Math.max(0.08, Math.min(0.48, 0.42 * blurMulti)));
            blurG.moveTo(squid.x + normX * flankSpan, squid.y + normY * flankSpan);
            blurG.lineTo(squid.x + normX * flankSpan - dirX * streakLen, squid.y + normY * flankSpan - dirY * streakLen);
            blurG.moveTo(squid.x - normX * flankSpan, squid.y - normY * flankSpan);
            blurG.lineTo(squid.x - normX * flankSpan - dirX * streakLen, squid.y - normY * flankSpan - dirY * streakLen);

            if (blurShadowG && (typeof dynamicShadowsEnabled === 'undefined' || dynamicShadowsEnabled)) {
                blurShadowG.lineStyle(0);
                for (let pass = 0; pass < 2; pass++) {
                    const sDist = (16 + pass * 16) * blurMulti;
                    const sAlpha = Math.max(0.04, shadAlpha * (0.28 - pass * 0.08) * blurMulti);
                    blurShadowG.beginFill(0x031424, sAlpha);
                    blurShadowG.drawCircle(squid.x + finalShadX - dirX * sDist, squid.y + finalShadY - dirY * sDist, squid.radius * 0.95);
                    for (let m = 0; m < mNodes.length; m++) {
                        const mn = mNodes[m];
                        blurShadowG.drawCircle(mn.x + finalShadX - dirX * (sDist * 0.7), mn.y + finalShadY - dirY * (sDist * 0.7), mn.radius || 10 * sc);
                    }
                    blurShadowG.endFill();
                }
            }
        }

        static drawConsumingPreyAtBase(g, squid, ox, oy, sc) {
            const gs = squid && squid._grabState;
            if (!gs || !gs.active || gs.phase !== 'CONSUMING') return;
            const dur = Math.max(0.001, gs.consumeDuration || (0.255 / 0.7));
            const t = Math.max(0, Math.min(1.0, gs.consumeTimer / dur));
            const baseDist = (squid.radius || 16 * sc) * 0.72;
            const bx = (squid.x + Math.cos(squid.angle) * baseDist) - ox;
            const by = (squid.y + Math.sin(squid.angle) * baseDist) - oy;
            const r = Math.max(2.0, (gs.preyRadius || 8) * (0.35 + 0.65 * t));
            const preyCol = hexToNumber(gs.preyColor, 0x38bdf8);
            const xpGlow = 0xa3e635;

            g.lineStyle(0);
            g.beginFill(preyCol, 0.85 * t);
            g.drawCircle(bx, by, r);
            g.endFill();

            const glowR = r * (1.1 + (1.0 - t) * 0.9);
            g.beginFill(xpGlow, 0.55 * (1.0 - t * 0.5));
            g.drawCircle(bx, by, glowR);
            g.endFill();
        }

        /**
         * Draw the rounded-elbow conduit line extending from the bottom-left base of the Squid's
         * ink tank with traveling peristaltic fluid pulses during ink refill or spray.
         * Zero per-frame allocations (reuses module-scope Float32Array scratch buffers).
         */
        static drawSquidInkHoseHUD(hg, ent, posX, startY, barW = 12.6, barH = 39.6, barAlphaOpt) {
            if (!hg || !ent || ent.isDead) return false;
            const fade = (typeof ent.inkBarFade === 'number') ? ent.inkBarFade : 1.0;
            if (fade <= 0.001) return false;
            const barAlpha = (typeof barAlphaOpt === 'number') ? barAlphaOpt : (Math.max(0, Math.min(1.0, fade)) * 0.90);
            if (barAlpha <= 0.001) return false;

            const sx = barW / 14.0;
            const sy = barH / 44.0;
            const tScale = Math.min(sx, sy);
            const barBottomY = startY + barH;
            const sc = (typeof ent.scale === 'number' && ent.scale > 0) ? ent.scale : 1.0;

            // Tank port at bottom-left collar of ink tank
            const p2x = posX - 0.2 * sx;
            const p2y = barBottomY - 2.6 * sy;

            // Anchor squid-side hose tip just outside the head's side/base (minimal gap),
            // dynamically tracking head tilt & swimming sway relative to the tank port
            const headDrawR = ((typeof ent.radius === 'number' && ent.radius > 0) ? ent.radius : (16 * sc)) * 0.92;
            const headAng = (typeof ent.angle === 'number') ? ent.angle : 0;
            const dxPort = p2x - ent.x;
            const dyPort = p2y - ent.y;
            const distHeadToPort = Math.hypot(dxPort, dyPort) || 1.0;
            const toPortAng = Math.atan2(dyPort, dxPort);
            const baseRel = Math.atan2(Math.sin(headAng + Math.PI - toPortAng), Math.cos(headAng + Math.PI - toPortAng));
            const swayOffset = (typeof ent._turnEffort === 'number' ? ent._turnEffort * 0.08 : 0) + Math.sin((ent._normalSwimPhase || 0) * Math.PI * 2.0) * 0.04;
            const attachAng = toPortAng + Math.sin(baseRel) * 0.16 + swayOffset;
            const attachDist = Math.min(headDrawR + 1.8 * sc, Math.max(2.0, distHeadToPort - 4.0 * tScale));
            const p0x = ent.x + Math.cos(attachAng) * attachDist;
            const p0y = ent.y + Math.sin(attachAng) * attachDist;

            // Dynamic rounded elbow adapting cleanly to the vector between head anchor and tank port
            const elbowX = p0x + (p2x - p0x) * 0.38;
            const elbowY = p2y + (p0y - p2y) * 0.06;

            const entryX = p0x + (elbowX - p0x) * 0.68;
            const entryY = p0y + (elbowY - p0y) * 0.68;
            const exitX = elbowX + (p2x - elbowX) * 0.28;
            const exitY = elbowY + (p2y - elbowY) * 0.28;

            const maxInk = (typeof ent.maxInk === 'number' && ent.maxInk > 0) ? ent.maxInk : 0.70;
            const curInk = (typeof ent.ink === 'number') ? ent.ink : maxInk;
            const rawRatio = Math.max(0, Math.min(1.0, curInk / maxInk));
            const isRefilling = (
                ent.inkState !== 'SPRAYING' &&
                ent.inkState !== 'PRIMING' &&
                rawRatio > 0.0005 &&
                rawRatio < 0.9995 &&
                (typeof ent._inkFlowDir !== 'number' || ent._inkFlowDir > 0)
            );
            const flowPhase = (typeof ent._inkFlowPhase === 'number')
                ? ent._inkFlowPhase
                : ((typeof ent._inkRechargePhase === 'number') ? ent._inkRechargePhase : 0.0);

            const lastIdx = _INK_TUBE_SAMPLES - 1;
            for (let i = 0; i < _INK_TUBE_SAMPLES; i++) {
                const u = i / lastIdx;
                let spx, spy;
                if (u < 0.28) {
                    const t = u / 0.28;
                    spx = p0x + (entryX - p0x) * t;
                    spy = p0y + (entryY - p0y) * t;
                } else if (u <= 0.54) {
                    const t = (u - 0.28) / 0.26;
                    const inv = 1.0 - t;
                    spx = inv * inv * entryX + 2.0 * inv * t * elbowX + t * t * exitX;
                    spy = inv * inv * entryY + 2.0 * inv * t * elbowY + t * t * exitY;
                } else {
                    const t = (u - 0.54) / 0.46;
                    spx = exitX + (p2x - exitX) * t;
                    spy = exitY + (p2y - exitY) * t;
                }
                _inkSpineX[i] = spx;
                _inkSpineY[i] = spy;

                let hw = 1.15 * tScale;
                if (isRefilling) {
                    let bulge = 0.0;
                    for (let k = 0; k < 2; k++) {
                        const p = (k * 0.5 + flowPhase) % 1.0;
                        const center = -0.16 + p * 1.32;
                        const d = (u - center) / 0.12;
                        bulge += Math.exp(-d * d);
                    }
                    const endTaper = Math.min(1.0, u / 0.12, (1.0 - u) / 0.12);
                    hw += bulge * 1.55 * endTaper * tScale;
                }
                _inkSpineW[i] = hw;
            }

            for (let i = 0; i < _INK_TUBE_SAMPLES; i++) {
                const iPrev = i > 0 ? i - 1 : 0;
                const iNext = i < lastIdx ? i + 1 : lastIdx;
                const tx = _inkSpineX[iNext] - _inkSpineX[iPrev];
                const ty = _inkSpineY[iNext] - _inkSpineY[iPrev];
                const tLen = Math.hypot(tx, ty) || 1.0;
                const nx = ty / tLen;
                const ny = -tx / tLen;
                const hw = _inkSpineW[i];
                _inkLeftX[i] = _inkSpineX[i] + nx * hw;
                _inkLeftY[i] = _inkSpineY[i] + ny * hw;
                _inkRightX[i] = _inkSpineX[i] - nx * hw;
                _inkRightY[i] = _inkSpineY[i] - ny * hw;
                const fOff = i * 2;
                const rOff = (_INK_TUBE_SAMPLES * 2 - 1 - i) * 2;
                _inkTubePoly[fOff] = _inkLeftX[i];
                _inkTubePoly[fOff + 1] = _inkLeftY[i];
                _inkTubePoly[rOff] = _inkRightX[i];
                _inkTubePoly[rOff + 1] = _inkRightY[i];
            }

            const hasPoly = (typeof hg.drawPolygon === 'function');
            if (hasPoly) {
                hg.lineStyle(0);
                hg.beginFill(0x0f172a, barAlpha);
                hg.drawPolygon(_inkTubePoly);
                hg.endFill();

                // Traveling purple fluid pulse highlight inside the line only while refilling
                if (isRefilling) {
                    hg.lineStyle(Math.max(0.7, 1.35 * tScale), 0x7e22ce, barAlpha * 0.85);
                    for (let k = 0; k < 2; k++) {
                        const p = (k * 0.5 + flowPhase) % 1.0;
                        const cIdx = Math.round((-0.05 + p * 1.10) * lastIdx);
                        const segStart = Math.max(0, cIdx - 2);
                        const segEnd = Math.min(lastIdx, cIdx + 2);
                        if (segEnd > segStart) {
                            hg.moveTo(_inkSpineX[segStart], _inkSpineY[segStart]);
                            for (let si = segStart + 1; si <= segEnd; si++) {
                                hg.lineTo(_inkSpineX[si], _inkSpineY[si]);
                            }
                        }
                    }
                }

                hg.lineStyle(Math.max(0.4, 0.9 * tScale), 0x000000, barAlpha);
                hg.moveTo(_inkLeftX[0], _inkLeftY[0]);
                for (let i = 1; i < _INK_TUBE_SAMPLES; i++) {
                    hg.lineTo(_inkLeftX[i], _inkLeftY[i]);
                }
                hg.moveTo(_inkRightX[0], _inkRightY[0]);
                for (let i = 1; i < _INK_TUBE_SAMPLES; i++) {
                    hg.lineTo(_inkRightX[i], _inkRightY[i]);
                }
            } else {
                hg.lineStyle(Math.max(1.5, 2.5 * tScale), 0x000000, barAlpha);
                hg.moveTo(_inkSpineX[0], _inkSpineY[0]);
                for (let i = 1; i < _INK_TUBE_SAMPLES; i++) {
                    hg.lineTo(_inkSpineX[i], _inkSpineY[i]);
                }
                if (isRefilling) {
                    const p = flowPhase % 1.0;
                    const cIdx = Math.max(1, Math.min(lastIdx - 1, Math.round(p * lastIdx)));
                    hg.lineStyle(Math.max(0.8, 1.4 * tScale), 0x7e22ce, barAlpha * 0.85);
                    hg.moveTo(_inkSpineX[cIdx - 1], _inkSpineY[cIdx - 1]);
                    hg.lineTo(_inkSpineX[cIdx + 1], _inkSpineY[cIdx + 1]);
                }
            }
            return true;
        }

        /**
         * Repurposed Dodgeball battery-style HUD gauge adapted for the Squid's Ink Bar.
         * Renders on the right side of a live squid with 85% opaque purply-black ink fill,
         * 90% opaque structure/outlines, measurement ticks, caps, rising refill bar, and elbow hose.
         */
        static drawSquidInkBarHUD(hg, ent, posX, startY, barW = 12.6, barH = 39.6) {
            if (!hg || !ent || ent.isDead) return false;
            const fade = (typeof ent.inkBarFade === 'number') ? ent.inkBarFade : 1.0;
            if (fade <= 0.001) return false;

            const clampedFade = Math.max(0, Math.min(1.0, fade));
            const barAlpha = clampedFade * 0.90;
            const contentAlpha = clampedFade * 0.85;
            const maxInk = (typeof ent.maxInk === 'number' && ent.maxInk > 0) ? ent.maxInk : 1.0;
            const effMaxInk = (typeof ent.getEffectiveMaxInk === 'function') ? ent.getEffectiveMaxInk() : maxInk;
            const effMaxRatio = Math.max(0.01, Math.min(1.0, effMaxInk / maxInk));
            const rawRatio = Math.max(0, Math.min(1.0, ((typeof ent.ink === 'number') ? ent.ink : maxInk) / maxInk));
            const ratio = (typeof ent._inkDisplayRatio === 'number')
                ? Math.max(0, Math.min(1.0, ent._inkDisplayRatio))
                : rawRatio;

            const isRecharging = (ent.inkState === 'IDLE' && rawRatio < effMaxRatio - 0.001);
            const isPriming = (ent.inkState === 'PRIMING');
            const isSpraying = (ent.inkState === 'SPRAYING');
            const phase = (typeof ent._inkRechargePhase === 'number') ? ent._inkRechargePhase : 0;
            const pulse = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2.0);
            const barBottomY = startY + barH;
            const sx = barW / 16.0;
            const sy = barH / 54.0;
            const tScale = Math.min(sx, sy);

            // 0. Rounded elbow line / hose extending from bottom-left base (90% opaque)
            PixiSquidRenderer.drawSquidInkHoseHUD(hg, ent, posX, startY, barW, barH, barAlpha);

            // 1. Dark glass chamber backdrop (base/structure) + subtle inner glass sheen
            hg.lineStyle(0);
            hg.beginFill(0x0f172a, barAlpha * 0.52);
            hg.drawRect(posX, startY, barW, barH);
            hg.endFill();

            hg.beginFill(0xe0f2fe, barAlpha * 0.14);
            hg.drawRect(posX + 1.4 * sx, startY + 2.0 * sy, barW - 2.8 * sx, barH - 4.0 * sy);
            hg.endFill();

            // 2. Deep purply-black swirling ink liquid fill from bottom up (85% opaque)
            const fillH = barH * ratio;
            const fillY = barBottomY - fillH;
            const innerFillX = posX + 1.4 * sx;
            const innerFillW = barW - 2.8 * sx;

            if (fillH > 0.5 * sy) {
                // Deep obsidian purply-black core base
                hg.beginFill(0x070312, contentAlpha);
                hg.drawRect(innerFillX, fillY, innerFillW, fillH);
                hg.endFill();

                // Rich dark plum-purple upper fluid band
                const midBandH = Math.min(fillH, Math.max(2.0 * sy, fillH * 0.58));
                hg.beginFill(0x1e0b36, contentAlpha * 0.88);
                hg.drawRect(innerFillX, fillY, innerFillW, midBandH);
                hg.endFill();

                // Rising refill animation bar inside the tank while recharging (or priming surge)
                if (isRecharging || isPriming) {
                    const waveH = Math.min(fillH, Math.max(3.5 * sy, fillH * 0.28));
                    const travel = fillH - waveH;
                    const waveY = fillY + Math.max(0, travel * (1.0 - phase));
                    const shimmerAlpha = isPriming
                        ? (contentAlpha * (0.42 + 0.28 * pulse))
                        : (contentAlpha * (0.36 + 0.26 * pulse));
                    hg.beginFill(isPriming ? 0x7e22ce : 0x581c87, shimmerAlpha);
                    hg.drawRect(innerFillX, waveY, innerFillW, waveH);
                    hg.endFill();
                } else if (isSpraying) {
                    hg.beginFill(0x4c1d95, contentAlpha * 0.36);
                    hg.drawRect(innerFillX, fillY, innerFillW, Math.min(fillH, 6.0 * sy));
                    hg.endFill();
                }

                // Crisp luminous lavender-purple meniscus at liquid surface
                const meniscusCol = (isPriming || isSpraying) ? 0xd8b4fe : (isRecharging ? 0xc084fc : 0xa855f7);
                const meniscusAlpha = isRecharging ? (contentAlpha * (0.82 + 0.18 * pulse)) : contentAlpha;
                hg.lineStyle(Math.max(0.6, 1.5 * tScale), meniscusCol, meniscusAlpha);
                hg.moveTo(posX + 1.5 * sx, fillY + 0.6 * sy);
                hg.lineTo(posX + barW - 1.5 * sx, fillY + 0.6 * sy);
            }

            // 3. Glass reflection highlights (left specular band + right rim edge)
            hg.lineStyle(0);
            hg.beginFill(0xffffff, barAlpha * 0.22);
            hg.drawRect(posX + 2.2 * sx, startY + 3.2 * sy, 2.4 * sx, barH - 6.4 * sy);
            hg.endFill();

            hg.lineStyle(Math.max(0.35, 1.0 * tScale), 0xffffff, barAlpha * 0.34);
            hg.moveTo(posX + barW - 2.2 * sx, startY + 3.2 * sy);
            hg.lineTo(posX + barW - 2.2 * sx, barBottomY - 3.2 * sy);

            // 4. Measurement tick marks along left wall
            hg.lineStyle(Math.max(0.4, 1.3 * tScale), 0x0f172a, barAlpha);
            hg.moveTo(posX + 1.0 * sx, startY + barH * 0.25);
            hg.lineTo(posX + 5.0 * sx, startY + barH * 0.25);
            hg.moveTo(posX + 1.0 * sx, startY + barH * 0.50);
            hg.lineTo(posX + 5.0 * sx, startY + barH * 0.50);
            hg.moveTo(posX + 1.0 * sx, startY + barH * 0.75);
            hg.lineTo(posX + 5.0 * sx, startY + barH * 0.75);

            // 5. Crisp dark chamber frame (90% opaque)
            hg.lineStyle(Math.max(0.6, 2.0 * tScale), 0x000000, barAlpha);
            hg.drawRect(posX, startY, barW, barH);

            // 6. Top & bottom dark battery caps + top terminal nub (90% opaque)
            const capFillCol = isPriming ? 0x1e1b4b : 0x111827;
            hg.lineStyle(Math.max(0.4, 1.1 * tScale), 0x000000, barAlpha);
            hg.beginFill(capFillCol, barAlpha);
            hg.drawRect(posX - 1.1 * sx, barBottomY - 4.8 * sy, barW + 2.2 * sx, 5.2 * sy);
            hg.drawRect(posX - 1.1 * sx, startY - 1.8 * sy, barW + 2.2 * sx, 4.6 * sy);
            hg.drawRect(posX + barW * 0.5 - 3.6 * sx, startY - 4.8 * sy, 7.2 * sx, 3.2 * sy);
            hg.endFill();

            // 7. Metallic cap lip highlights
            hg.lineStyle(Math.max(0.35, 1.0 * tScale), isRecharging ? 0xa5b4fc : 0x94a3b8, barAlpha * (isRecharging ? 0.65 : 0.45));
            hg.moveTo(posX + 0.5 * sx, startY - 0.5 * sy);
            hg.lineTo(posX + barW - 0.5 * sx, startY - 0.5 * sy);
            hg.moveTo(posX + 0.5 * sx, barBottomY - 3.6 * sy);
            hg.lineTo(posX + barW - 0.5 * sx, barBottomY - 3.6 * sy);

            // 8. Mantle-damage glass cracks & 50% capacity cap marker (player squid only)
            PixiSquidRenderer.drawSquidInkTankCracksHUD(hg, ent, posX, startY, barW, barH, barAlpha);
            return true;
        }

        /**
         * Renders animated glass cracks (forming on damage reveal, reverse-stitching on heal)
         * and the 50% capacity limit line on the player squid's ink tank HUD.
         */
        static drawSquidInkTankCracksHUD(hg, ent, posX, startY, barW = 12.6, barH = 39.6, barAlpha = 0.9) {
            if (!hg || !ent || !ent.isPlayer || ent.isDead || barAlpha <= 0.001) return false;
            const crackState = ent._inkCrackState || 'NONE';
            const crackP = Math.max(0, Math.min(1.0, ent._inkCrackProgress || 0));
            const mantleDamaged = (typeof ent.isMantleDamaged === 'function')
                ? ent.isMantleDamaged()
                : Boolean(ent.mantleNodes && ent.mantleNodes.length < (ent.maxMantlePortions || 4));
            if (!mantleDamaged && crackState !== 'FIXING' && crackP <= 0.001) return false;

            const tScale = Math.min(barW / 16.0, barH / 54.0);
            let drewAny = false;

            // Subtle 50% capacity cap line while mantle is cut
            if (mantleDamaged) {
                const capY = startY + barH * 0.50;
                hg.lineStyle(Math.max(0.6, 1.3 * tScale), 0xf87171, barAlpha * 0.85);
                hg.moveTo(posX + 0.6, capY);
                hg.lineTo(posX + barW - 0.6, capY);
                drewAny = true;
            }

            if (crackState === 'NONE' || crackState === 'PENDING' || crackP <= 0.001) {
                return drewAny;
            }

            const variantIdx = Math.abs((ent._inkCrackVariant || 0) | 0) % _SQUID_TANK_CRACK_PATTERNS.length;
            const branches = _SQUID_TANK_CRACK_PATTERNS[variantIdx];
            const isFixing = (crackState === 'FIXING');
            const isCracking = (crackState === 'CRACKING');
            const glowCol = isFixing ? 0x67e8f9 : 0xe9d5ff;

            for (let b = 0; b < branches.length; b++) {
                const pts = branches[b];
                const segCount = pts.length - 1;
                if (segCount <= 0) continue;
                const drawSegs = crackP * segCount;
                if (drawSegs <= 0.001) continue;

                // Dark crack shadow + crisp frosted white/lavender glass fracture (or cyan mend glow)
                for (let pass = 0; pass < 2; pass++) {
                    if (pass === 0) {
                        hg.lineStyle(Math.max(0.9, 2.0 * tScale), 0x020617, barAlpha * (isFixing ? 0.65 * crackP : 0.88));
                    } else {
                        hg.lineStyle(Math.max(0.5, 1.0 * tScale), pass === 1 && isFixing ? glowCol : 0xf8fafc, barAlpha * (isFixing ? 0.95 : 0.92));
                    }
                    let tipX = posX + pts[0][0] * barW;
                    let tipY = startY + pts[0][1] * barH;
                    hg.moveTo(tipX, tipY);
                    for (let s = 0; s < segCount; s++) {
                        const frac = Math.max(0, Math.min(1.0, drawSegs - s));
                        if (frac <= 0.001) break;
                        const x0 = posX + pts[s][0] * barW;
                        const y0 = startY + pts[s][1] * barH;
                        const x1 = posX + pts[s + 1][0] * barW;
                        const y1 = startY + pts[s + 1][1] * barH;
                        tipX = x0 + (x1 - x0) * frac;
                        tipY = y0 + (y1 - y0) * frac;
                        hg.lineTo(tipX, tipY);
                        if (frac < 0.999) break;
                    }
                    if (pass === 1 && (isCracking || isFixing)) {
                        hg.lineStyle(0);
                        hg.beginFill(glowCol, barAlpha * 0.95);
                        hg.drawCircle(tipX, tipY, Math.max(0.8, 1.7 * tScale));
                        hg.endFill();
                    }
                }
            }
            return true;
        }

        _drawSquid(g, squid) {
            g.clear();
            const pal = _getStealthPalette(squid.palette || {}, squid);
            const sc = squid.scale || 1.0;
            const depth = squid.depth || 1.0;
            const shadOffX = 4.5 * depth;
            const shadOffY = 6.0 * depth;
            const shadAlpha = (typeof globalShadowOpacity !== 'undefined') ? Math.max(0.12, globalShadowOpacity * 0.85) : 0.22;
            const dynShadows = (typeof dynamicShadowsEnabled === 'undefined' || dynamicShadowsEnabled);

            const mNodes = squid.mantleNodes || [];
            const mLen = mNodes.length;

            // 1. SEA-FLOOR SHADOW PASS
            if (dynShadows) {
                for (let t = 0; t < squid.tentacles.length; t++) {
                    const tent = squid.tentacles[t];
                    const mAng = squid.angle + tent.mountAngle;
                    const rx = squid.x + Math.cos(mAng) * tent.mountDist;
                    const ry = squid.y + Math.sin(mAng) * tent.mountDist;
                    PixiSquidRenderer.drawLimbSegments(g, rx, ry, mAng, tent.segments, tent.maxSegments, true, tent.hasClub, tent.curlBias, pal, 0, 0, shadOffX, shadOffY, true, shadAlpha * 0.85, sc, false);
                }
                for (let a = 0; a < squid.arms.length; a++) {
                    const arm = squid.arms[a];
                    const mAng = squid.angle + arm.mountAngle;
                    const rx = squid.x + Math.cos(mAng) * arm.mountDist;
                    const ry = squid.y + Math.sin(mAng) * arm.mountDist;
                    PixiSquidRenderer.drawLimbSegments(g, rx, ry, mAng, arm.segments, arm.maxSegments, false, false, arm.curlBias, pal, 0, 0, shadOffX, shadOffY, true, shadAlpha * 0.85, sc, false);
                }
                PixiSquidRenderer.drawSquidHead(g, squid.x, squid.y, squid.angle, squid.radius, pal, squid.eyes, false, mLen > 0, 0, 0, shadOffX, shadOffY, true, shadAlpha, sc);
                if (mLen > 0) {
                    PixiSquidRenderer.drawMantleChain(g, mNodes, squid.mantleSegDist, pal, squid.chromatophoreSpots, 0, mLen, true, mLen === 4, 0, 0, shadOffX, shadOffY, true, shadAlpha, sc);
                }
                const _hasLP = (squid.hasFinLeft !== undefined) ? Boolean(squid.hasFinLeft) : Boolean(squid.hasFin);
                const _hasRP = (squid.hasFinRight !== undefined) ? Boolean(squid.hasFinRight) : Boolean(squid.hasFin);
                if ((_hasLP || _hasRP) && mLen >= 4) {
                    PixiSquidRenderer.drawFinWings(g, mNodes[2], mNodes[3], squid.finSpan, pal, 0, 0, shadOffX, shadOffY, true, shadAlpha, sc, false, _hasLP, _hasRP);
                }
            }

            // 2. ARMS (5) & TENTACLES (2)
            for (let t = 0; t < squid.tentacles.length; t++) {
                const tent = squid.tentacles[t];
                const mAng = squid.angle + tent.mountAngle;
                const rx = squid.x + Math.cos(mAng) * tent.mountDist;
                const ry = squid.y + Math.sin(mAng) * tent.mountDist;
                PixiSquidRenderer.drawLimbSegments(g, rx, ry, mAng, tent.segments, tent.maxSegments, true, tent.hasClub, tent.curlBias, pal, 0, 0, 0, 0, false, 1.0, sc, false);
            }
            for (let a = 0; a < squid.arms.length; a++) {
                const arm = squid.arms[a];
                const mAng = squid.angle + arm.mountAngle;
                const rx = squid.x + Math.cos(mAng) * arm.mountDist;
                const ry = squid.y + Math.sin(mAng) * arm.mountDist;
                PixiSquidRenderer.drawLimbSegments(g, rx, ry, mAng, arm.segments, arm.maxSegments, false, false, arm.curlBias, pal, 0, 0, 0, 0, false, 1.0, sc, false);
            }

            // 3. MAIN BODY (HEAD) & 2 PROTRUDING EYES
            PixiSquidRenderer.drawSquidHead(g, squid.x, squid.y, squid.angle, squid.radius, pal, squid.eyes, false, mLen > 0, 0, 0, 0, 0, false, 1.0, sc, squid);

            // 4. FINS (left and right independently intact on apex mantle portion 3)
            const hasFinLP = (squid.hasFinLeft !== undefined) ? Boolean(squid.hasFinLeft) : Boolean(squid.hasFin);
            const hasFinRP = (squid.hasFinRight !== undefined) ? Boolean(squid.hasFinRight) : Boolean(squid.hasFin);
            if ((hasFinLP || hasFinRP) && mLen >= 4) {
                PixiSquidRenderer.drawFinWings(g, mNodes[2], mNodes[3], squid.finSpan, pal, 0, 0, 0, 0, false, 1.0, sc, false, hasFinLP, hasFinRP);
            }

            // 5. MANTLE (4 severable portions) + CHROMATOPHORE SPECKLES
            if (mLen > 0) {
                PixiSquidRenderer.drawMantleChain(g, mNodes, squid.mantleSegDist, pal, squid.chromatophoreSpots, 0, mLen, true, mLen === 4, 0, 0, 0, 0, false, 1.0, sc);
            }

            PixiSquidRenderer.drawConsumingPreyAtBase(g, squid, 0, 0, sc);

            g.alpha = (typeof squid.camoAlpha === 'number') ? squid.camoAlpha : 1.0;
        }

        renderSquids(viewL, viewR, viewT, viewB) {
            if (!this.parentContainer) return 0;
            const enabled = (typeof faunaEnabled === 'undefined' || faunaEnabled) && (typeof faunaSquidsEnabled === 'undefined' || faunaSquidsEnabled);
            const list = (typeof envSquids !== 'undefined' && Array.isArray(envSquids)) ? envSquids : null;

            let sqIdx = 0;
            if (enabled && list && list.length > 0) {
                for (let i = 0; i < list.length; i++) {
                    const sq = list[i];
                    if (!sq || sq.isDead) continue;
                    if (sq._bbMaxX < viewL || sq._bbMinX > viewR || sq._bbMaxY < viewT || sq._bbMinY > viewB) continue;

                    const g = this._getPooledGraphics(sqIdx++);
                    g.visible = true;
                    this._drawSquid(g, sq);
                }
            }

            for (let i = sqIdx; i < this._squidPool.length; i++) {
                this._squidPool[i].visible = false;
            }
            return sqIdx;
        }

        destroy() {
            for (let i = 0; i < this._squidPool.length; i++) {
                const g = this._squidPool[i];
                if (g && g.parent) g.parent.removeChild(g);
                if (g && typeof g.destroy === 'function') g.destroy();
            }
            this._squidPool.length = 0;
        }
    }

    return PixiSquidRenderer;
}));
