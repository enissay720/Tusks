/**
 * js/grabbable/items_render.js
 * Pure PixiJS WebGL rendering for grabbable items, equipment wear/ink, chains & prompts.
 * Part of the @grabbable module group (split from js/grabbable_items.js).
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : root));
    } else {
        factory(root);
    }
}(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this), function (root) {
    'use strict';
    const _g = root._GrabbableNS;
    const {
        MINI_MINE_BASE_RADIUS,
        _ITEM_INK_DISSOLVE_DURATION,
        _ITEM_INK_VARIANTS,
        _ITEM_AFTERIMAGE_DISTS,
        _ITEM_AFTERIMAGE_SCALES,
        _ITEM_AFTERIMAGE_ALPHAS,
        _ITEM_HELD_TRAIL_MAX_LIFE,
        _ITEM_HELD_TRAIL_SLOTS,
        _readGrabbableFloorDepthVisuals,
        _darkenHex,
        _getItemsArray,
        _weaponLineScratch,
        getWeaponSegmentLine,
        _shieldLineScratch,
        SHIELD_CONFIG,
        getShieldSegmentLine,
        ARMOR_CLUMP_CONFIG
    } = _g;

    let _floorBoundsRect = null;

    // Pre-allocated scratch buffers for zero-allocation Catmull-Rom weapon slash trails
    const _ST_MAX_RAW = 21;
    const _ST_MAX_SM = 42;
    const _stRawOutX = new Float32Array(_ST_MAX_RAW);
    const _stRawOutY = new Float32Array(_ST_MAX_RAW);
    const _stRawInX = new Float32Array(_ST_MAX_RAW);
    const _stRawInY = new Float32Array(_ST_MAX_RAW);
    const _stRawLife = new Float32Array(_ST_MAX_RAW);
    const _stRawInt = new Float32Array(_ST_MAX_RAW);
    const _stSmOutX = new Float32Array(_ST_MAX_SM);
    const _stSmOutY = new Float32Array(_ST_MAX_SM);
    const _stSmInX = new Float32Array(_ST_MAX_SM);
    const _stSmInY = new Float32Array(_ST_MAX_SM);
    const _stSmLife = new Float32Array(_ST_MAX_SM);
    const _stSmInt = new Float32Array(_ST_MAX_SM);
    // Reference-inspired steel-blue -> icy-blue -> luminous white edge bands
    const _ST_BAND_COLORS = [0x587eaa, 0x8bb4dc, 0xd0e4fa, 0xf8fafc];
    const _ST_BAND_FRACS = [1.00, 0.68, 0.36, 0.14];
    const _ST_BAND_ALPHAS = [0.26, 0.38, 0.56, 0.86];
    const _ST_MACE_COLORS = [0x587eaa, 0x9ac0e5, 0xe8f3fd];
    const _ST_MACE_WIDTHS = [1.45, 0.90, 0.38];
    const _ST_MACE_ALPHAS = [0.24, 0.40, 0.72];

    const _stCatmull = catmullRom;

    const _TRIDENT_TRAIL_BAND_COLORS = [0xd97706, 0xfbbf24, 0xfef08a, 0xffffff];
    const _TRIDENT_TRAIL_BAND_FRACS = [1.0, 0.72, 0.42, 0.16];
    const _TRIDENT_TRAIL_BAND_ALPHAS = [0.22, 0.34, 0.48, 0.68];

    function _drawTridentRibbonTrailPixi(targetG, item, offX, offY, dk) {
        const count = item._ttCount || 0;
        const slots = item._ttSlots || 20;
        const head = item._ttHead || 0;
        const ages = item._ttAge;
        const ints = item._ttInt;
        const tipBufX = item._ttTipX;
        const tipBufY = item._ttTipY;
        const ctrBufX = item._ttCenterX;
        const ctrBufY = item._ttCenterY;
        const maxLife = Math.max(0.04, item._ttMaxLife || 0.22);
        if (!ages || !ints || !tipBufX || !ctrBufX || count < 2) return;

        let n = 0;
        if (item.state === 'projectile' && Number.isFinite(item.tipX) && Number.isFinite(item.x)) {
            _stRawOutX[0] = item.tipX + offX;
            _stRawOutY[0] = item.tipY + offY;
            _stRawInX[0] = item.x + offX;
            _stRawInY[0] = item.y + offY;
            _stRawLife[0] = 1.0;
            _stRawInt[0] = item._ttIntensity || ints[head] || 0;
            n = 1;
        }
        for (let k = 0; k < count && n < _ST_MAX_RAW; k++) {
            const idx = (head - k + slots) % slots;
            const age = ages[idx];
            if (age >= maxLife) break;
            const lx = tipBufX[idx] + offX;
            const ly = tipBufY[idx] + offY;
            if (n > 0) {
                const dx = lx - _stRawOutX[n - 1];
                const dy = ly - _stRawOutY[n - 1];
                if (dx * dx + dy * dy < 2.25) continue;
            }
            _stRawOutX[n] = lx;
            _stRawOutY[n] = ly;
            _stRawInX[n] = ctrBufX[idx] + offX;
            _stRawInY[n] = ctrBufY[idx] + offY;
            _stRawLife[n] = Math.max(0, 1.0 - age / maxLife);
            _stRawInt[n] = ints[idx];
            n++;
        }
        if (n < 2) return;

        // Catmull-Rom 2x subdivision for smooth flight wake
        let sn = 0;
        for (let i = 0; i < n - 1 && sn < _ST_MAX_SM - 1; i++) {
            const i0 = i > 0 ? i - 1 : 0;
            const i1 = i;
            const i2 = i + 1;
            const i3 = (i + 2 < n) ? (i + 2) : (n - 1);
            for (let step = 0; step < 2 && sn < _ST_MAX_SM - 1; step++) {
                const u = step * 0.5;
                _stSmOutX[sn] = _stCatmull(_stRawOutX[i0], _stRawOutX[i1], _stRawOutX[i2], _stRawOutX[i3], u);
                _stSmOutY[sn] = _stCatmull(_stRawOutY[i0], _stRawOutY[i1], _stRawOutY[i2], _stRawOutY[i3], u);
                _stSmInX[sn] = _stCatmull(_stRawInX[i0], _stRawInX[i1], _stRawInX[i2], _stRawInX[i3], u);
                _stSmInY[sn] = _stCatmull(_stRawInY[i0], _stRawInY[i1], _stRawInY[i2], _stRawInY[i3], u);
                _stSmLife[sn] = _stRawLife[i1] + (_stRawLife[i2] - _stRawLife[i1]) * u;
                _stSmInt[sn] = _stRawInt[i1] + (_stRawInt[i2] - _stRawInt[i1]) * u;
                sn++;
            }
        }
        _stSmOutX[sn] = _stRawOutX[n - 1];
        _stSmOutY[sn] = _stRawOutY[n - 1];
        _stSmInX[sn] = _stRawInX[n - 1];
        _stSmInY[sn] = _stRawInY[n - 1];
        _stSmLife[sn] = _stRawLife[n - 1];
        _stSmInt[sn] = _stRawInt[n - 1];
        sn++;
        if (sn < 2) return;

        const invSn = 1.0 / (sn - 1);
        const wBoost = 0.52 + 0.58 * Math.min(1, item._ttIntensity || 0);
        targetG.lineStyle(0);
        for (let b = 0; b < 4; b++) {
            const col = _darkenHex(_TRIDENT_TRAIL_BAND_COLORS[b], dk);
            const frac = _TRIDENT_TRAIL_BAND_FRACS[b];
            const bAlpha = _TRIDENT_TRAIL_BAND_ALPHAS[b];
            for (let s = 0; s < sn - 1; s++) {
                const t0 = s * invSn;
                const t1 = (s + 1) * invSn;
                const l0 = Math.max(0, Math.min(1, _stSmLife[s] * (1.0 - t0 * 0.28)));
                const l1 = Math.max(0, Math.min(1, _stSmLife[s + 1] * (1.0 - t1 * 0.28)));
                const intMid = 0.5 * (_stSmInt[s] + _stSmInt[s + 1]);
                const alpha = bAlpha * intMid * Math.pow(0.5 * (l0 + l1), 0.92);
                if (alpha <= 0.012) continue;

                const w0 = frac * wBoost * Math.pow(l0, 0.72);
                const w1 = frac * wBoost * Math.pow(l1, 0.72);
                const ox0 = _stSmOutX[s], oy0 = _stSmOutY[s];
                const ox1 = _stSmOutX[s + 1], oy1 = _stSmOutY[s + 1];
                const ix0 = ox0 + (_stSmInX[s] - ox0) * w0;
                const iy0 = oy0 + (_stSmInY[s] - oy0) * w0;
                const ix1 = ox1 + (_stSmInX[s + 1] - ox1) * w1;
                const iy1 = oy1 + (_stSmInY[s + 1] - oy1) * w1;

                const poly = _acquirePoly();
                poly.push(ox0, oy0, ox1, oy1, ix1, iy1, ix0, iy0);
                targetG.beginFill(col, alpha > 0.92 ? 0.92 : alpha);
                targetG.drawPolygon(poly);
                targetG.endFill();
            }
        }
    }

    /**
     * Builds & draws the Golden Trident in the battle axe's forged vector art style while
     * keeping the user's exact silhouette: barbed butt arrow + ferrule collar, straight gold
     * shaft with leather X-lacing wraps & scalloped grip notches, riveted cross-guard socket
     * collar, curved U-shaped outer prongs with recessed fuller grooves, and 3 flared barbed
     * arrowheads with honed bright cutting edges.
     */
    function _drawTridentSilhouettePixi(targetG, rx, ry, ux, uy, nx, ny, len, sc, dk, alpha, isGhost, glowAlpha, outlineCol, pad) {
        const s = Math.min(1.42, sc);
        const outlineDk = _darkenHex(0x0f172a, dk);
        const goldDeep = _darkenHex(0xb45309, dk);
        const goldMid = _darkenHex(0xd97706, dk);
        const goldMain = _darkenHex(0xf59e0b, dk);
        const goldBright = _darkenHex(0xfbbf24, dk);
        const goldEdge = _darkenHex(0xfef08a, dk);
        const goldHone = _darkenHex(0xfef9c3, dk);
        const goldEngrave = _darkenHex(0x78350f, dk);
        const leatherCol = _darkenHex(0x1e293b, dk);
        const leatherRingCol = _darkenHex(0x0f172a, dk);

        // Sleek, slender proportions matched to user's hand-drawn silhouette (30% longer shaft, trimmer width)
        const shaftHW = 2.65 * s;
        const shaftStartT = 0.056;
        const shaftEndT = 0.692;
        const collarLoT = 0.684;
        const collarHiT = 0.742;
        const collarHW = 6.8 * s;
        const spread = 10.2 * s;
        const outerProngHW = 1.9 * s;
        const centerProngHW = 2.25 * s;
        const centerHeadBarbHW = 5.2 * s;
        const outerHeadBarbHW = 4.1 * s;
        const prongBaseT = 0.734;
        const centerBaseEndT = 0.896;
        const outerBaseEndT = 0.872;
        const centerTipT = 1.00;
        const outerTipT = 0.962;

        // Helper inline points for zero-alloc polygons
        const px = (t, nOff) => rx + ux * (len * t) + nx * nOff;
        const py = (t, nOff) => ry + uy * (len * t) + ny * nOff;

        // 1. Bottom barbed arrowhead butt cap (pointing backward at t = 0)
        const pomTipX = rx;
        const pomTipY = ry;
        const pomBarbW = 5.0 * s;
        const pomBarbT = 0.088;
        const pomThroatT = 0.052;
        const pommelP = _acquirePoly();
        pommelP.push(
            pomTipX, pomTipY,
            px(pomBarbT, pomBarbW), py(pomBarbT, pomBarbW),
            px(pomBarbT - 0.012, pomBarbW * 0.56), py(pomBarbT - 0.012, pomBarbW * 0.56),
            px(pomThroatT, shaftHW * 0.92), py(pomThroatT, shaftHW * 0.92),
            px(pomThroatT, -shaftHW * 0.92), py(pomThroatT, -shaftHW * 0.92),
            px(pomBarbT - 0.012, -pomBarbW * 0.56), py(pomBarbT - 0.012, -pomBarbW * 0.56),
            px(pomBarbT, -pomBarbW), py(pomBarbT, -pomBarbW)
        );

        // 2. Straight main shaft polygon
        const shaftP = _acquirePoly();
        shaftP.push(
            px(shaftStartT, shaftHW), py(shaftStartT, shaftHW),
            px(shaftEndT, shaftHW * 1.06), py(shaftEndT, shaftHW * 1.06),
            px(shaftEndT, -shaftHW * 1.06), py(shaftEndT, -shaftHW * 1.06),
            px(shaftStartT, -shaftHW), py(shaftStartT, -shaftHW)
        );

        // 3. Rounded/beveled banded cross-guard collar
        const ch = 1.8 * s;
        const collarP = _acquirePoly();
        collarP.push(
            px(collarLoT, collarHW - ch), py(collarLoT, collarHW - ch),
            px(collarLoT + 0.010, collarHW), py(collarLoT + 0.010, collarHW),
            px(collarHiT - 0.010, collarHW), py(collarHiT - 0.010, collarHW),
            px(collarHiT, collarHW - ch), py(collarHiT, collarHW - ch),
            px(collarHiT, -(collarHW - ch)), py(collarHiT, -(collarHW - ch)),
            px(collarHiT - 0.010, -collarHW), py(collarHiT - 0.010, -collarHW),
            px(collarLoT + 0.010, -collarHW), py(collarLoT + 0.010, -collarHW),
            px(collarLoT, -(collarHW - ch)), py(collarLoT, -(collarHW - ch))
        );

        // 4. Center prong shaft polygon
        const cProngP = _acquirePoly();
        cProngP.push(
            px(prongBaseT, centerProngHW * 1.15), py(prongBaseT, centerProngHW * 1.15),
            px(centerBaseEndT, centerProngHW * 0.90), py(centerBaseEndT, centerProngHW * 0.90),
            px(centerBaseEndT, -centerProngHW * 0.90), py(centerBaseEndT, -centerProngHW * 0.90),
            px(prongBaseT, -centerProngHW * 1.15), py(prongBaseT, -centerProngHW * 1.15)
        );

        // 5. Curved U-shaped outer fork prongs (exact normal-offset filled ribbons, zero twist)
        const uProngs = [null, null];
        const uSteps = 8;
        const uEndT = 0.812;
        const uStartN = centerProngHW * 0.52;
        const uSpanT = (uEndT - prongBaseT) * len;
        const uSpanN = Math.max(1, spread - uStartN);
        for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
            const side = sideIdx === 0 ? 1 : -1;
            const up = _acquirePoly();
            // Outer edge (bottom/outside of U bowl -> outer vertical prong edge)
            for (let k = 0; k <= uSteps; k++) {
                const f = k / uSteps;
                const ang = f * (Math.PI * 0.5);
                const tC = prongBaseT + (uEndT - prongBaseT) * (1.0 - Math.cos(ang));
                const nMag = uStartN + uSpanN * Math.sin(ang);
                const dT = uSpanT * Math.sin(ang);
                const dN = uSpanN * Math.cos(ang);
                const tLen = Math.hypot(dT, dN) || 1;
                const dtHat = dT / tLen;
                const dnHat = dN / tLen;
                const halfW = outerProngHW * (1.10 - 0.14 * f);
                up.push(
                    rx + ux * (tC * len - halfW * dnHat) + nx * (side * (nMag + halfW * dtHat)),
                    ry + uy * (tC * len - halfW * dnHat) + ny * (side * (nMag + halfW * dtHat))
                );
            }
            // Straight upper vertical tip segment (outer -> inner edge)
            up.push(px(outerBaseEndT, side * (spread + outerProngHW * 0.96)), py(outerBaseEndT, side * (spread + outerProngHW * 0.96)));
            up.push(px(outerBaseEndT, side * (spread - outerProngHW * 0.96)), py(outerBaseEndT, side * (spread - outerProngHW * 0.96)));
            // Inner edge (inner vertical prong edge -> crotch above collar)
            for (let k = uSteps; k >= 0; k--) {
                const f = k / uSteps;
                const ang = f * (Math.PI * 0.5);
                const tC = prongBaseT + (uEndT - prongBaseT) * (1.0 - Math.cos(ang));
                const nMag = uStartN + uSpanN * Math.sin(ang);
                const dT = uSpanT * Math.sin(ang);
                const dN = uSpanN * Math.cos(ang);
                const tLen = Math.hypot(dT, dN) || 1;
                const dtHat = dT / tLen;
                const dnHat = dN / tLen;
                const halfW = outerProngHW * (1.10 - 0.14 * f);
                up.push(
                    rx + ux * (tC * len + halfW * dnHat) + nx * (side * (nMag - halfW * dtHat)),
                    ry + uy * (tC * len + halfW * dnHat) + ny * (side * (nMag - halfW * dtHat))
                );
            }
            uProngs[sideIdx] = up;
        }

        // 6. Three flared barbed triangular arrowheads
        const makeArrowHead = (tipT, barbT, throatT, centerN, barbHW, throatHW) => {
            const hp = _acquirePoly();
            hp.push(
                px(tipT, centerN), py(tipT, centerN),
                px(barbT, centerN + barbHW), py(barbT, centerN + barbHW),
                px(barbT + 0.015, centerN + barbHW * 0.58), py(barbT + 0.015, centerN + barbHW * 0.58),
                px(throatT, centerN + throatHW), py(throatT, centerN + throatHW),
                px(throatT, centerN - throatHW), py(throatT, centerN - throatHW),
                px(barbT + 0.015, centerN - barbHW * 0.58), py(barbT + 0.015, centerN - barbHW * 0.58),
                px(barbT, centerN - barbHW), py(barbT, centerN - barbHW)
            );
            return hp;
        };
        const headC = makeArrowHead(centerTipT, 0.866, 0.892, 0, centerHeadBarbHW, centerProngHW * 0.90);
        const headR = makeArrowHead(outerTipT, 0.848, 0.869, spread, outerHeadBarbHW, outerProngHW * 0.92);
        const headL = makeArrowHead(outerTipT, 0.848, 0.869, -spread, outerHeadBarbHW, outerProngHW * 0.92);

        if (isGhost) {
            targetG.lineStyle(1.0, goldEdge, alpha * 0.45);
            targetG.beginFill(goldBright, alpha);
            targetG.drawPolygon(pommelP);
            targetG.drawPolygon(shaftP);
            targetG.drawPolygon(collarP);
            targetG.drawPolygon(uProngs[0]);
            targetG.drawPolygon(uProngs[1]);
            targetG.drawPolygon(cProngP);
            targetG.drawPolygon(headC);
            targetG.drawPolygon(headR);
            targetG.drawPolygon(headL);
            targetG.endFill();
            return;
        }

        // Hover / grab whole-silhouette white outline
        if (glowAlpha > 0.02) {
            _setOutlineStroke(targetG, 1.4 + pad * 2.0, outlineCol, glowAlpha);
            targetG.beginFill(outlineCol, glowAlpha);
            targetG.drawPolygon(pommelP);
            targetG.drawPolygon(shaftP);
            targetG.drawPolygon(uProngs[0]);
            targetG.drawPolygon(uProngs[1]);
            targetG.drawPolygon(cProngP);
            targetG.drawPolygon(collarP);
            targetG.drawPolygon(headC);
            targetG.drawPolygon(headR);
            targetG.drawPolygon(headL);
            targetG.endFill();
        }

        // Layer 1: Forged barbed butt cap + bronze ferrule collar + gold rivet (axe pommel craft)
        targetG.lineStyle(1.35, outlineDk, alpha);
        targetG.beginFill(goldMain, alpha);
        targetG.drawPolygon(pommelP);
        targetG.endFill();
        const pomShade = _acquirePoly();
        pomShade.push(
            pomTipX, pomTipY,
            px(pomThroatT, 0), py(pomThroatT, 0),
            px(pomThroatT, -shaftHW * 0.92), py(pomThroatT, -shaftHW * 0.92),
            px(pomBarbT - 0.012, -pomBarbW * 0.56), py(pomBarbT - 0.012, -pomBarbW * 0.56),
            px(pomBarbT, -pomBarbW), py(pomBarbT, -pomBarbW)
        );
        targetG.lineStyle(0);
        targetG.beginFill(goldDeep, alpha * 0.58);
        targetG.drawPolygon(pomShade);
        targetG.endFill();
        targetG.lineStyle(Math.max(1.0, 1.15 * s), goldHone, alpha * 0.85);
        targetG.moveTo(px(pomBarbT, pomBarbW), py(pomBarbT, pomBarbW));
        targetG.lineTo(pomTipX + ux * (len * 0.008), pomTipY + uy * (len * 0.008));

        // Layer 2: Straight forged golden shaft (matching axe's bold dark outline + layered metal sheen)
        targetG.lineStyle(1.38, outlineDk, alpha);
        targetG.beginFill(goldMid, alpha);
        targetG.drawPolygon(shaftP);
        targetG.endFill();
        targetG.lineStyle(Math.max(1.6, shaftHW * 0.92), goldBright, alpha * 0.86);
        targetG.moveTo(px(shaftStartT + 0.010, shaftHW * 0.14), py(shaftStartT + 0.010, shaftHW * 0.14));
        targetG.lineTo(px(shaftEndT - 0.010, shaftHW * 0.14), py(shaftEndT - 0.010, shaftHW * 0.14));
        targetG.lineStyle(Math.max(1.1, shaftHW * 0.50), goldDeep, alpha * 0.72);
        targetG.moveTo(px(shaftStartT + 0.010, -shaftHW * 0.46), py(shaftStartT + 0.010, -shaftHW * 0.46));
        targetG.lineTo(px(shaftEndT - 0.010, -shaftHW * 0.46), py(shaftEndT - 0.010, -shaftHW * 0.46));
        targetG.lineStyle(Math.max(0.9, shaftHW * 0.30), goldEdge, alpha * 0.82);
        targetG.moveTo(px(shaftStartT + 0.012, shaftHW * 0.46), py(shaftStartT + 0.012, shaftHW * 0.46));
        targetG.lineTo(px(shaftEndT - 0.010, shaftHW * 0.46), py(shaftEndT - 0.010, shaftHW * 0.46));

        // 2b. Scalloped center grip notches (echoes both the axe's carved grip & sketch center seams)
        const carveStart = 0.335;
        const carveEnd = 0.485;
        const notchCount = 5;
        const notchOff = shaftHW * 0.42;
        targetG.lineStyle(0);
        targetG.beginFill(goldEngrave, alpha * 0.88);
        for (let i = 0; i < notchCount; i++) {
            const nt = carveStart + ((carveEnd - carveStart) * (i + 0.5)) / notchCount;
            targetG.drawCircle(px(nt, notchOff), py(nt, notchOff), Math.max(1.05, shaftHW * 0.25));
            targetG.drawCircle(px(nt, -notchOff), py(nt, -notchOff), Math.max(1.05, shaftHW * 0.25));
        }
        targetG.endFill();

        // 2c. Upper & lower black leather X-lacing grip wraps + dark collar rings (axe signature!)
        const wrapHalf = shaftHW * 0.72;
        const laceW = Math.max(1.05, shaftHW * 0.27);
        for (let w = 0; w < 2; w++) {
            const wt0 = w === 0 ? 0.118 : 0.505;
            const wt1 = w === 0 ? 0.312 : 0.665;
            const crosses = w === 0 ? 5 : 4;
            const segT = (wt1 - wt0) / crosses;
            targetG.lineStyle(laceW, leatherCol, alpha * 0.96);
            for (let c = 0; c < crosses; c++) {
                const ta = wt0 + segT * c;
                const tb = ta + segT;
                targetG.moveTo(px(ta, wrapHalf), py(ta, wrapHalf));
                targetG.lineTo(px(tb, -wrapHalf), py(tb, -wrapHalf));
                targetG.moveTo(px(ta, -wrapHalf), py(ta, -wrapHalf));
                targetG.lineTo(px(tb, wrapHalf), py(tb, wrapHalf));
            }
            // Border collar rings
            targetG.lineStyle(Math.max(1.8, shaftHW * 0.44), leatherRingCol, alpha);
            targetG.moveTo(px(wt0, -shaftHW * 0.98), py(wt0, -shaftHW * 0.98));
            targetG.lineTo(px(wt0, shaftHW * 0.98), py(wt0, shaftHW * 0.98));
            targetG.moveTo(px(wt1, -shaftHW * 0.98), py(wt1, -shaftHW * 0.98));
            targetG.lineTo(px(wt1, shaftHW * 0.98), py(wt1, shaftHW * 0.98));
        }

        // 2d. Forged bronze ferrule band + rivet at base of shaft (matches axe ferrule)
        const ferLoX = px(0.068, 0), ferLoY = py(0.068, 0);
        const ferHiX = px(0.110, 0), ferHiY = py(0.110, 0);
        targetG.lineStyle(shaftHW * 2.25, outlineDk, alpha);
        targetG.moveTo(ferLoX, ferLoY);
        targetG.lineTo(ferHiX, ferHiY);
        targetG.lineStyle(shaftHW * 1.62, goldDeep, alpha);
        targetG.moveTo(ferLoX, ferLoY);
        targetG.lineTo(ferHiX, ferHiY);
        targetG.lineStyle(shaftHW * 0.65, goldEdge, alpha * 0.72);
        targetG.moveTo(ferLoX, ferLoY);
        targetG.lineTo(ferHiX, ferHiY);
        targetG.lineStyle(0.65, goldEngrave, alpha * 0.95);
        targetG.beginFill(goldEdge, alpha);
        targetG.drawCircle(px(0.089, 0), py(0.089, 0), Math.max(1.0, shaftHW * 0.24));
        targetG.endFill();

        // Layer 3: Curved U-shaped outer fork prongs with recessed darker fuller groove & honed outer ridge
        for (let i = 0; i < 2; i++) {
            targetG.lineStyle(1.35, outlineDk, alpha);
            targetG.beginFill(goldMain, alpha);
            targetG.drawPolygon(uProngs[i]);
            targetG.endFill();
        }
        // Recessed darker bronze fuller groove (matches axe crescent blade fuller)
        targetG.lineStyle(Math.max(1.4, outerProngHW * 0.64), goldDeep, alpha * 0.76);
        for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
            const side = sideIdx === 0 ? 1 : -1;
            for (let k = 1; k <= 7; k++) {
                const f = k / 7;
                const ang = f * (Math.PI * 0.5);
                const tC = prongBaseT + (uEndT - prongBaseT) * (1.0 - Math.cos(ang));
                const nC = side * (uStartN + uSpanN * Math.sin(ang));
                if (k === 1) targetG.moveTo(px(tC, nC - side * outerProngHW * 0.14), py(tC, nC - side * outerProngHW * 0.14));
                else targetG.lineTo(px(tC, nC - side * outerProngHW * 0.14), py(tC, nC - side * outerProngHW * 0.14));
            }
            targetG.lineTo(px(outerBaseEndT - 0.008, side * (spread - outerProngHW * 0.14)), py(outerBaseEndT - 0.008, side * (spread - outerProngHW * 0.14)));
        }
        // Bright honed champagne outer edge bevel
        targetG.lineStyle(Math.max(1.0, outerProngHW * 0.44), goldHone, alpha * 0.86);
        for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
            const side = sideIdx === 0 ? 1 : -1;
            for (let k = 1; k <= 7; k++) {
                const f = k / 7;
                const ang = f * (Math.PI * 0.5);
                const tC = prongBaseT + (uEndT - prongBaseT) * (1.0 - Math.cos(ang));
                const nC = side * (uStartN + uSpanN * Math.sin(ang));
                if (k === 1) targetG.moveTo(px(tC, nC + side * outerProngHW * 0.30), py(tC, nC + side * outerProngHW * 0.30));
                else targetG.lineTo(px(tC, nC + side * outerProngHW * 0.30), py(tC, nC + side * outerProngHW * 0.30));
            }
            targetG.lineTo(px(outerBaseEndT - 0.008, side * (spread + outerProngHW * 0.30)), py(outerBaseEndT - 0.008, side * (spread + outerProngHW * 0.30)));
        }

        // Center prong shaft with recessed bronze fuller groove + specular highlight edge
        targetG.lineStyle(1.35, outlineDk, alpha);
        targetG.beginFill(goldBright, alpha);
        targetG.drawPolygon(cProngP);
        targetG.endFill();
        targetG.lineStyle(Math.max(1.3, centerProngHW * 0.52), goldDeep, alpha * 0.72);
        targetG.moveTo(px(prongBaseT + 0.012, -centerProngHW * 0.18), py(prongBaseT + 0.012, -centerProngHW * 0.18));
        targetG.lineTo(px(centerBaseEndT - 0.008, -centerProngHW * 0.18), py(centerBaseEndT - 0.008, -centerProngHW * 0.18));
        targetG.lineStyle(Math.max(0.95, centerProngHW * 0.34), goldHone, alpha * 0.88);
        targetG.moveTo(px(prongBaseT + 0.014, centerProngHW * 0.38), py(prongBaseT + 0.014, centerProngHW * 0.38));
        targetG.lineTo(px(centerBaseEndT - 0.008, centerProngHW * 0.38), py(centerBaseEndT - 0.008, centerProngHW * 0.38));

        // Layer 4: Forged socket cross-guard collar (axe socket style: shaded bronze block, highlight band, 3 rivets)
        targetG.lineStyle(1.38, outlineDk, alpha);
        targetG.beginFill(goldDeep, alpha);
        targetG.drawPolygon(collarP);
        targetG.endFill();
        const collarMidT = (collarLoT + collarHiT) * 0.5;
        targetG.lineStyle(Math.max(1.8, (collarHiT - collarLoT) * len * 0.44), goldMain, alpha * 0.90);
        targetG.moveTo(px(collarMidT + 0.005, -(collarHW - ch * 0.65)), py(collarMidT + 0.005, -(collarHW - ch * 0.65)));
        targetG.lineTo(px(collarMidT + 0.005, collarHW - ch * 0.65), py(collarMidT + 0.005, collarHW - ch * 0.65));
        targetG.lineStyle(Math.max(1.0, 1.3 * s), goldEdge, alpha * 0.82);
        targetG.moveTo(px(collarMidT + 0.012, -(collarHW - ch * 0.9)), py(collarMidT + 0.012, -(collarHW - ch * 0.9)));
        targetG.lineTo(px(collarMidT + 0.012, collarHW - ch * 0.9), py(collarMidT + 0.012, collarHW - ch * 0.9));
        // 3 polished gold/brass rivets pinned across collar
        targetG.lineStyle(0.7, goldEngrave, alpha * 0.95);
        targetG.beginFill(goldEdge, alpha);
        targetG.drawCircle(px(collarMidT, 0), py(collarMidT, 0), Math.max(1.2, 1.45 * s));
        targetG.drawCircle(px(collarMidT, collarHW * 0.55), py(collarMidT, collarHW * 0.55), Math.max(0.9, 1.05 * s));
        targetG.drawCircle(px(collarMidT, -collarHW * 0.55), py(collarMidT, -collarHW * 0.55), Math.max(0.9, 1.05 * s));
        targetG.endFill();

        // Layer 5: Three flared barbed arrowheads (axe blade craft: dark outline, inner fuller, honed cutting edges)
        const drawBevelHead = (poly, tipT, barbT, throatT, centerN, barbHW, throatHW) => {
            targetG.lineStyle(1.38, outlineDk, alpha);
            targetG.beginFill(goldBright, alpha);
            targetG.drawPolygon(poly);
            targetG.endFill();

            // Inner darker recessed fuller bevel triangle (mirrors axe fuller groove)
            const fullerP = _acquirePoly();
            fullerP.push(
                px(tipT - 0.026, centerN), py(tipT - 0.026, centerN),
                px(barbT + 0.018, centerN + barbHW * 0.42), py(barbT + 0.018, centerN + barbHW * 0.42),
                px(throatT + 0.004, centerN), py(throatT + 0.004, centerN),
                px(barbT + 0.018, centerN - barbHW * 0.42), py(barbT + 0.018, centerN - barbHW * 0.42)
            );
            targetG.lineStyle(0);
            targetG.beginFill(goldDeep, alpha * 0.54);
            targetG.drawPolygon(fullerP);
            targetG.endFill();

            // Bright honed outer razor cutting bevels on BOTH leading edges
            targetG.lineStyle(Math.max(1.15, 1.25 * s), goldHone, alpha * 0.94);
            targetG.moveTo(px(barbT + 0.003, centerN + barbHW * 0.92), py(barbT + 0.003, centerN + barbHW * 0.92));
            targetG.lineTo(px(tipT - 0.006, centerN), py(tipT - 0.006, centerN));
            targetG.lineStyle(Math.max(0.85, 0.95 * s), goldEdge, alpha * 0.72);
            targetG.moveTo(px(barbT + 0.003, centerN - barbHW * 0.92), py(barbT + 0.003, centerN - barbHW * 0.92));
            targetG.lineTo(px(tipT - 0.006, centerN), py(tipT - 0.006, centerN));
        };

        drawBevelHead(headL, outerTipT, 0.848, 0.869, -spread, outerHeadBarbHW, outerProngHW * 0.92);
        drawBevelHead(headR, outerTipT, 0.848, 0.869, spread, outerHeadBarbHW, outerProngHW * 0.92);
        drawBevelHead(headC, centerTipT, 0.866, 0.892, 0, centerHeadBarbHW, centerProngHW * 0.90);
    }

    function _drawBladeRibbonTrailPixi(targetG, item, outBufX, outBufY, inBufX, inBufY, liveOutX, liveOutY, liveInX, liveInY, offX, offY, dk, widthBoost) {
        const count = item._stCount || 0;
        const slots = item._stSlots || 20;
        const head = item._stHead || 0;
        const ages = item._stAge;
        const ints = item._stInt;
        const maxLife = Math.max(0.04, item._stMaxLife || 0.20);
        if (!ages || !ints || count < 2) return;

        // Collect chronological samples (0 = live blade tip right now, n-1 = oldest tail)
        let n = 0;
        if (item.isCarried()) {
            _stRawOutX[0] = liveOutX;
            _stRawOutY[0] = liveOutY;
            _stRawInX[0] = liveInX;
            _stRawInY[0] = liveInY;
            _stRawLife[0] = 1.0;
            _stRawInt[0] = item._stIntensity || ints[head] || 0;
            n = 1;
        }
        for (let k = 0; k < count && n < _ST_MAX_RAW; k++) {
            const idx = (head - k + slots) % slots;
            const age = ages[idx];
            if (age >= maxLife) break;
            const lx = outBufX[idx] + offX;
            const ly = outBufY[idx] + offY;
            if (n > 0) {
                const dx = lx - _stRawOutX[n - 1];
                const dy = ly - _stRawOutY[n - 1];
                if (dx * dx + dy * dy < 2.25) continue;
            }
            _stRawOutX[n] = lx;
            _stRawOutY[n] = ly;
            _stRawInX[n] = inBufX[idx] + offX;
            _stRawInY[n] = inBufY[idx] + offY;
            _stRawLife[n] = Math.max(0, 1.0 - age / maxLife);
            _stRawInt[n] = ints[idx];
            n++;
        }
        if (n < 2) return;

        // Catmull-Rom 2x subdivision for smooth curving arc
        let sn = 0;
        for (let i = 0; i < n - 1 && sn < _ST_MAX_SM - 1; i++) {
            const i0 = i > 0 ? i - 1 : 0;
            const i1 = i;
            const i2 = i + 1;
            const i3 = (i + 2 < n) ? (i + 2) : (n - 1);
            for (let step = 0; step < 2 && sn < _ST_MAX_SM - 1; step++) {
                const u = step * 0.5;
                _stSmOutX[sn] = _stCatmull(_stRawOutX[i0], _stRawOutX[i1], _stRawOutX[i2], _stRawOutX[i3], u);
                _stSmOutY[sn] = _stCatmull(_stRawOutY[i0], _stRawOutY[i1], _stRawOutY[i2], _stRawOutY[i3], u);
                _stSmInX[sn] = _stCatmull(_stRawInX[i0], _stRawInX[i1], _stRawInX[i2], _stRawInX[i3], u);
                _stSmInY[sn] = _stCatmull(_stRawInY[i0], _stRawInY[i1], _stRawInY[i2], _stRawInY[i3], u);
                _stSmLife[sn] = _stRawLife[i1] + (_stRawLife[i2] - _stRawLife[i1]) * u;
                _stSmInt[sn] = _stRawInt[i1] + (_stRawInt[i2] - _stRawInt[i1]) * u;
                sn++;
            }
        }
        _stSmOutX[sn] = _stRawOutX[n - 1];
        _stSmOutY[sn] = _stRawOutY[n - 1];
        _stSmInX[sn] = _stRawInX[n - 1];
        _stSmInY[sn] = _stRawInY[n - 1];
        _stSmLife[sn] = _stRawLife[n - 1];
        _stSmInt[sn] = _stRawInt[n - 1];
        sn++;
        if (sn < 2) return;

        // Draw layered crescent bands (outer steel-blue wash -> crisp white leading razor edge)
        const invSn = 1.0 / (sn - 1);
        targetG.lineStyle(0);
        for (let b = 0; b < 4; b++) {
            const col = _darkenHex(_ST_BAND_COLORS[b], dk);
            const frac = _ST_BAND_FRACS[b];
            const bAlpha = _ST_BAND_ALPHAS[b];
            for (let s = 0; s < sn - 1; s++) {
                const t0 = s * invSn;
                const t1 = (s + 1) * invSn;
                const l0 = Math.max(0, Math.min(1, _stSmLife[s] * (1.0 - t0 * 0.25)));
                const l1 = Math.max(0, Math.min(1, _stSmLife[s + 1] * (1.0 - t1 * 0.25)));
                const intMid = 0.5 * (_stSmInt[s] + _stSmInt[s + 1]);
                const alpha = bAlpha * intMid * Math.pow(0.5 * (l0 + l1), 0.90);
                if (alpha <= 0.012) continue;

                const w0 = frac * widthBoost * Math.pow(l0, 0.72);
                const w1 = frac * widthBoost * Math.pow(l1, 0.72);
                const ox0 = _stSmOutX[s], oy0 = _stSmOutY[s];
                const ox1 = _stSmOutX[s + 1], oy1 = _stSmOutY[s + 1];
                const ix0 = ox0 + (_stSmInX[s] - ox0) * w0;
                const iy0 = oy0 + (_stSmInY[s] - oy0) * w0;
                const ix1 = ox1 + (_stSmInX[s + 1] - ox1) * w1;
                const iy1 = oy1 + (_stSmInY[s + 1] - oy1) * w1;

                const poly = _acquirePoly();
                poly.push(ox0, oy0, ox1, oy1, ix1, iy1, ix0, iy0);
                targetG.beginFill(col, alpha > 0.95 ? 0.95 : alpha);
                targetG.drawPolygon(poly);
                targetG.endFill();
            }
        }
    }

    function _drawMaceTrailPixi(targetG, item, liveX, liveY, hr, offX, offY, dk) {
        const count = item._stCount || 0;
        const slots = item._stSlots || 20;
        const head = item._stHead || 0;
        const outBufX = item._stOutX;
        const outBufY = item._stOutY;
        const perpBufX = item._stInX;
        const perpBufY = item._stInY;
        const ages = item._stAge;
        const ints = item._stInt;
        const maxLife = Math.max(0.04, item._stMaxLife || 0.20);
        if (!outBufX || !ages || !ints || count < 2) return;

        let n = 0;
        if (item.isCarried()) {
            _stRawOutX[0] = liveX;
            _stRawOutY[0] = liveY;
            _stRawInX[0] = perpBufX[head];
            _stRawInY[0] = perpBufY[head];
            _stRawLife[0] = 1.0;
            _stRawInt[0] = item._stIntensity || ints[head] || 0;
            n = 1;
        }
        for (let k = 0; k < count && n < _ST_MAX_RAW; k++) {
            const idx = (head - k + slots) % slots;
            const age = ages[idx];
            if (age >= maxLife) break;
            const lx = outBufX[idx] + offX;
            const ly = outBufY[idx] + offY;
            if (n > 0) {
                const dx = lx - _stRawOutX[n - 1];
                const dy = ly - _stRawOutY[n - 1];
                if (dx * dx + dy * dy < 2.25) continue;
            }
            _stRawOutX[n] = lx;
            _stRawOutY[n] = ly;
            _stRawInX[n] = perpBufX[idx];
            _stRawInY[n] = perpBufY[idx];
            _stRawLife[n] = Math.max(0, 1.0 - age / maxLife);
            _stRawInt[n] = ints[idx];
            n++;
        }
        if (n < 2) return;

        let sn = 0;
        for (let i = 0; i < n - 1 && sn < _ST_MAX_SM - 1; i++) {
            const i0 = i > 0 ? i - 1 : 0;
            const i1 = i;
            const i2 = i + 1;
            const i3 = (i + 2 < n) ? (i + 2) : (n - 1);
            for (let step = 0; step < 2 && sn < _ST_MAX_SM - 1; step++) {
                const u = step * 0.5;
                _stSmOutX[sn] = _stCatmull(_stRawOutX[i0], _stRawOutX[i1], _stRawOutX[i2], _stRawOutX[i3], u);
                _stSmOutY[sn] = _stCatmull(_stRawOutY[i0], _stRawOutY[i1], _stRawOutY[i2], _stRawOutY[i3], u);
                const px = _stRawInX[i1] + (_stRawInX[i2] - _stRawInX[i1]) * u;
                const py = _stRawInY[i1] + (_stRawInY[i2] - _stRawInY[i1]) * u;
                const pl = Math.sqrt(px * px + py * py);
                _stSmInX[sn] = pl > 1e-3 ? (px / pl) : 0;
                _stSmInY[sn] = pl > 1e-3 ? (py / pl) : 1;
                _stSmLife[sn] = _stRawLife[i1] + (_stRawLife[i2] - _stRawLife[i1]) * u;
                _stSmInt[sn] = _stRawInt[i1] + (_stRawInt[i2] - _stRawInt[i1]) * u;
                sn++;
            }
        }
        _stSmOutX[sn] = _stRawOutX[n - 1];
        _stSmOutY[sn] = _stRawOutY[n - 1];
        _stSmInX[sn] = _stRawInX[n - 1];
        _stSmInY[sn] = _stRawInY[n - 1];
        _stSmLife[sn] = _stRawLife[n - 1];
        _stSmInt[sn] = _stRawInt[n - 1];
        sn++;
        if (sn < 2) return;

        // Recompute perpendiculars from smoothed tangent so the ribbon never pinches on tight swings
        for (let s = 0; s < sn; s++) {
            const p0 = s > 0 ? s - 1 : 0;
            const p1 = (s + 1 < sn) ? (s + 1) : (sn - 1);
            const tx = _stSmOutX[p1] - _stSmOutX[p0];
            const ty = _stSmOutY[p1] - _stSmOutY[p0];
            const tl = Math.sqrt(tx * tx + ty * ty);
            if (tl > 1e-3) {
                _stSmInX[s] = -ty / tl;
                _stSmInY[s] = tx / tl;
            }
        }

        const invSn = 1.0 / (sn - 1);
        targetG.lineStyle(0);
        for (let b = 0; b < 3; b++) {
            const col = _darkenHex(_ST_MACE_COLORS[b], dk);
            const bW = _ST_MACE_WIDTHS[b] * hr;
            const bAlpha = _ST_MACE_ALPHAS[b];
            for (let s = 0; s < sn - 1; s++) {
                const t0 = s * invSn;
                const t1 = (s + 1) * invSn;
                const l0 = Math.max(0, Math.min(1, _stSmLife[s] * (1.0 - t0 * 0.20)));
                const l1 = Math.max(0, Math.min(1, _stSmLife[s + 1] * (1.0 - t1 * 0.20)));
                const intMid = 0.5 * (_stSmInt[s] + _stSmInt[s + 1]);
                const alpha = bAlpha * intMid * Math.pow(0.5 * (l0 + l1), 0.90);
                if (alpha <= 0.012) continue;

                const hw0 = bW * (0.45 + 0.72 * _stSmInt[s]) * Math.pow(l0, 0.78);
                const hw1 = bW * (0.45 + 0.72 * _stSmInt[s + 1]) * Math.pow(l1, 0.78);
                const cx0 = _stSmOutX[s], cy0 = _stSmOutY[s];
                const cx1 = _stSmOutX[s + 1], cy1 = _stSmOutY[s + 1];
                const nx0 = _stSmInX[s], ny0 = _stSmInY[s];
                const nx1 = _stSmInX[s + 1], ny1 = _stSmInY[s + 1];

                const poly = _acquirePoly();
                poly.push(
                    cx0 + nx0 * hw0, cy0 + ny0 * hw0,
                    cx1 + nx1 * hw1, cy1 + ny1 * hw1,
                    cx1 - nx1 * hw1, cy1 - ny1 * hw1,
                    cx0 - nx0 * hw0, cy0 - ny0 * hw0
                );
                targetG.beginFill(col, alpha > 0.92 ? 0.92 : alpha);
                targetG.drawPolygon(poly);
                targetG.endFill();
            }
        }
    }

    const _outlineStyleScratch = { width: 0, color: 0xffffff, alpha: 1.0, cap: 'round', join: 'round' };

    function _setOutlineStroke(targetG, width, color, alpha) {
        if (typeof PIXI !== 'undefined' && PIXI.LINE_CAP && PIXI.LINE_JOIN) {
            _outlineStyleScratch.width = width;
            _outlineStyleScratch.color = color;
            _outlineStyleScratch.alpha = alpha;
            _outlineStyleScratch.cap = PIXI.LINE_CAP.ROUND;
            _outlineStyleScratch.join = PIXI.LINE_JOIN.ROUND;
            targetG.lineStyle(_outlineStyleScratch);
        } else {
            targetG.lineStyle(width, color, alpha);
        }
    }

    const _polyPool = [];

    let _polyCursor = 0;

    function _acquirePoly() {
        let arr = _polyPool[_polyCursor++];
        if (!arr) {
            arr = [];
            _polyPool.push(arr);
        }
        arr.length = 0;
        return arr;
    }


    function _fillCapsulePoly(cx, cy, ux, uy, nx, ny, hL, R, out) {
        const c2x = cx + ux * hL;
        const c2y = cy + uy * hL;
        const c1x = cx - ux * hL;
        const c1y = cy - uy * hL;
        const d = 0.7071 * R;
        out.length = 20;
        out[0]  = c2x + nx * R;        out[1]  = c2y + ny * R;
        out[2]  = c2x + (nx + ux) * d; out[3]  = c2y + (ny + uy) * d;
        out[4]  = c2x + ux * R;        out[5]  = c2y + uy * R;
        out[6]  = c2x + (-nx + ux) * d;out[7]  = c2y + (-ny + uy) * d;
        out[8]  = c2x - nx * R;        out[9]  = c2y - ny * R;
        out[10] = c1x - nx * R;        out[11] = c1y - ny * R;
        out[12] = c1x + (-nx - ux) * d;out[13] = c1y + (-ny - uy) * d;
        out[14] = c1x - ux * R;        out[15] = c1y - uy * R;
        out[16] = c1x + (nx - ux) * d; out[17] = c1y + (ny - uy) * d;
        out[18] = c1x + nx * R;        out[19] = c1y + ny * R;
        return out;
    }

    // Cached radial glow texture for silky-smooth zero-edge iridescent & golden glows

    let _glowTexCache = null;

    function _getRadialGlowTexture() {
        if (_glowTexCache) return _glowTexCache;
        if (typeof PixiUtils !== 'undefined' && PixiUtils && typeof PixiUtils.createRadialTexture === 'function') {
            _glowTexCache = PixiUtils.createRadialTexture(96, [
                [0.00, 255, 255, 255, 1.00],
                [0.32, 255, 255, 255, 0.52],
                [0.65, 255, 255, 255, 0.14],
                [1.00, 255, 255, 255, 0.00]
            ]);
        }
        return _glowTexCache;
    }


    function _drawSoftRadialHalo(g, cx, cy, maxRadius, colorHex, peakAlpha) {
        if (peakAlpha <= 0.004 || maxRadius <= 1) return;
        const glowPool = g && g._glowPool;
        const glowTex = glowPool ? _getRadialGlowTexture() : null;
        if (glowPool && glowTex && typeof PixiUtils !== 'undefined' && PixiUtils.acquirePooledSprite) {
            const sp = PixiUtils.acquirePooledSprite(glowPool, glowTex);
            if (sp) {
                if (sp.anchor && typeof sp.anchor.set === 'function') sp.anchor.set(0.5, 0.5);
                sp.position.set(cx, cy);
                const scale = (maxRadius * 2.0) / (glowTex.width || 96);
                sp.scale.set(scale, scale);
                sp.tint = colorHex;
                sp.alpha = Math.min(1.0, peakAlpha * 0.72);
                return;
            }
        }
        // Fallback for headless mock Graphics without sprite pool
        g.lineStyle(0);
        const stops = 5;
        for (let k = stops; k >= 1; k--) {
            const frac = k / stops;
            const r = maxRadius * frac;
            const falloff = (1.0 - frac * 0.86);
            const a = peakAlpha * (falloff * falloff) * 0.36;
            if (a > 0.003) {
                g.beginFill(colorHex, a);
                g.drawCircle(cx, cy, r);
                g.endFill();
            }
        }
    }


    function _drawEquipmentWearGfx(targetG, cx, cy, dirX, dirY, normX, normY, halfLen, halfW, wearRatio, seed, dk) {
        if (!(wearRatio > 0.12)) return;
        const s = (typeof seed === 'number' && Number.isFinite(seed)) ? seed : 0.37;
        const len = Math.max(6, halfLen);
        const wid = Math.max(3, halfW);

        // Tier 1: Fine surface scratches (> 0.12 wear)
        const scAlpha = Math.min(0.85, 0.28 + (wearRatio - 0.12) * 0.85);
        const scCount = Math.min(5, Math.floor((wearRatio - 0.12) * 7) + 1);
        targetG.lineStyle(Math.max(0.85, Math.min(1.4, wid * 0.14)), _darkenHex(0x0f172a, dk), scAlpha);
        for (let i = 0; i < scCount; i++) {
            const p = Math.sin((s + i * 1.73) * 19.37);
            const q = Math.cos((s + i * 2.41) * 13.11);
            const sx = cx + dirX * (p * len * 0.65) + normX * (q * wid * 0.55);
            const sy = cy + dirY * (p * len * 0.65) + normY * (q * wid * 0.55);
            const scL = Math.max(3.5, wid * (0.55 + Math.abs(q) * 0.5));
            const slX = dirX * 0.65 + normX * (i % 2 === 0 ? 0.76 : -0.76);
            const slY = dirY * 0.65 + normY * (i % 2 === 0 ? 0.76 : -0.76);
            targetG.moveTo(sx - slX * scL * 0.5, sy - slY * scL * 0.5);
            targetG.lineTo(sx + slX * scL * 0.5, sy + slY * scL * 0.5);
        }

        // Tier 2: Concave impact dents (> 0.35 wear)
        if (wearRatio > 0.35) {
            const dentCount = Math.min(3, Math.floor((wearRatio - 0.35) * 5) + 1);
            const dentAlpha = Math.min(0.72, 0.32 + (wearRatio - 0.35) * 0.7);
            targetG.lineStyle(0);
            targetG.beginFill(_darkenHex(0x1e293b, dk), dentAlpha);
            for (let d = 0; d < dentCount; d++) {
                const dp = Math.cos((s + d * 3.17) * 11.43);
                const dq = Math.sin((s + d * 1.91) * 17.89);
                const dx = cx + dirX * (dp * len * 0.55) + normX * (dq * wid * 0.42);
                const dy = cy + dirY * (dp * len * 0.55) + normY * (dq * wid * 0.42);
                targetG.drawCircle(dx, dy, Math.max(1.8, Math.min(wid * 0.42, 4.2)));
            }
            targetG.endFill();
        }

        // Tier 3: Jagged structural fracture cracks (> 0.60 wear)
        if (wearRatio > 0.60) {
            const crackAlpha = Math.min(0.95, 0.62 + (wearRatio - 0.60) * 0.85);
            const crackW = (wearRatio > 0.82) ? 1.85 : 1.35;
            const cracks = (wearRatio > 0.82) ? 2 : 1;
            targetG.lineStyle(crackW, _darkenHex(0x020617, dk), crackAlpha);
            for (let c = 0; c < cracks; c++) {
                const cp = (c === 0) ? Math.sin(s * 23.1) * 0.35 : -Math.cos(s * 17.7) * 0.42;
                const kx = cx + dirX * (cp * len * 0.7);
                const ky = cy + dirY * (cp * len * 0.7);
                targetG.moveTo(kx - normX * wid * 0.85, ky - normY * wid * 0.85);
                targetG.lineTo(kx + dirX * (wid * 0.35) - normX * wid * 0.25, ky + dirY * (wid * 0.35) - normY * wid * 0.25);
                targetG.lineTo(kx - dirX * (wid * 0.25) + normX * wid * 0.30, ky - dirY * (wid * 0.25) + normY * wid * 0.30);
                targetG.lineTo(kx + normX * wid * 0.85, ky + normY * wid * 0.85);
            }
        }
    }

    // Shared zero-allocation squid ink decal renderer for weapons, shields & armor clumps

    function _drawEquipmentInkSplotchGfx(targetG, slot, ax, ay, fx, fy, nx, ny, radius, dk) {
        if (!slot || !slot.active) return;
        const dissolveP = (slot.holdTimer <= 0 && slot.dissolveTimer > 0)
            ? Math.max(0, Math.min(1.0, slot.dissolveTimer / _ITEM_INK_DISSOLVE_DURATION))
            : 0.0;
        const fadeAlpha = 1.0 - dissolveP * dissolveP * (3.0 - 2.0 * dissolveP);
        if (fadeAlpha <= 0.01) return;
        const slideEase = dissolveP * dissolveP;
        const slideSign = slot.slideDir || 1;
        const seed = slot.seed || 0;
        const rotAng = slot.angleOffset || 0;
        const cosR = Math.cos(rotAng), sinR = Math.sin(rotAng);
        const r = Math.max(5.0, radius);
        const baseScale = 0.88 + seed * 0.22;
        const mainShrink = 1.0 - 0.62 * Math.pow(dissolveP, 1.3);
        const satShrink = 1.0 - 0.86 * dissolveP;
        const baseAx = -fx * (r * 0.85 * slideEase) + nx * (slideSign * r * 0.55 * slideEase);
        const baseAy = -fy * (r * 0.85 * slideEase) + ny * (slideSign * r * 0.55 * slideEase);
        const spec = _ITEM_INK_VARIANTS[(slot.variant | 0) % _ITEM_INK_VARIANTS.length];

        targetG.lineStyle(0);
        targetG.beginFill(_darkenHex(0x2e1065, dk), 0.44 * fadeAlpha);
        for (let li = 0; li < spec.length; li++) {
            const lb = spec[li];
            const la = lb[0] * cosR - (lb[1] * slideSign) * sinR;
            const ll = lb[0] * sinR + (lb[1] * slideSign) * cosR;
            const stretch = lb[3] ? (1.0 + slideEase * 0.7) : 1.0;
            const shrink = lb[3] ? Math.max(0.05, satShrink) : mainShrink;
            const px = ax + baseAx * stretch + fx * (la * r * baseScale) + nx * (ll * r * baseScale);
            const py = ay + baseAy * stretch + fy * (la * r * baseScale) + ny * (ll * r * baseScale);
            targetG.drawCircle(px, py, Math.max(0.8, lb[2] * r * baseScale * shrink * 1.12));
        }
        targetG.endFill();

        targetG.beginFill(_darkenHex(0x060310, dk), 0.92 * fadeAlpha);
        for (let li = 0; li < spec.length; li++) {
            const lb = spec[li];
            const la = lb[0] * cosR - (lb[1] * slideSign) * sinR;
            const ll = lb[0] * sinR + (lb[1] * slideSign) * cosR;
            const stretch = lb[3] ? (1.0 + slideEase * 0.7) : 1.0;
            const shrink = lb[3] ? Math.max(0.05, satShrink) : mainShrink;
            const px = ax + baseAx * stretch + fx * (la * r * baseScale) + nx * (ll * r * baseScale);
            const py = ay + baseAy * stretch + fy * (la * r * baseScale) + ny * (ll * r * baseScale);
            targetG.drawCircle(px, py, Math.max(0.6, lb[2] * r * baseScale * shrink));
        }
        targetG.endFill();
    }


    function _drawEquipmentRubyDecalGfx(targetG, slot, ax, ay, fx, fy, nx, ny, radius, dk) {
        if (!slot || !slot.active) return;
        const dissolveP = (slot.holdTimer <= 0 && slot.dissolveTimer > 0)
            ? Math.max(0, Math.min(1.0, slot.dissolveTimer / _ITEM_INK_DISSOLVE_DURATION))
            : 0.0;
        const fadeAlpha = 1.0 - dissolveP * dissolveP * (3.0 - 2.0 * dissolveP);
        if (fadeAlpha <= 0.01) return;
        const r = Math.max(4.5, radius);
        const s = 1.0 - 0.35 * dissolveP;
        const offN = (slot.slideDir || 1) * r * 0.14 * (slot.seed - 0.5);
        const cx = ax + nx * offN;
        const cy = ay + ny * offN;
        targetG.lineStyle(0);
        targetG.beginFill(_darkenHex(0xf43f5e, dk), 0.34 * fadeAlpha);
        targetG.drawCircle(cx, cy, r * 0.95 * s);
        targetG.endFill();
        targetG.beginFill(_darkenHex(0xef4444, dk), 0.85 * fadeAlpha);
        targetG.drawCircle(cx, cy, r * 0.56 * s);
        targetG.drawCircle(cx + fx * r * 0.28 * s, cy + fy * r * 0.28 * s, r * 0.28 * s);
        targetG.drawCircle(cx - fx * r * 0.22 * s + nx * r * 0.24 * s, cy - fy * r * 0.22 * s + ny * r * 0.24 * s, r * 0.22 * s);
        targetG.endFill();
        targetG.beginFill(_darkenHex(0xfecaca, dk), 0.72 * fadeAlpha);
        targetG.drawCircle(cx + nx * r * 0.10 * s, cy + ny * r * 0.10 * s, r * 0.22 * s);
        targetG.endFill();
    }

    function _renderArmorClumpPixi(targetG, item, ix, iy, elev, dk, renderScale, glowAlpha) {
        const pieces = item.clumpPieces;
        const wearRatio = (typeof item.getWearRatio === 'function') ? item.getWearRatio() : 0;
        const steelFill = _darkenHex(0x64748b, dk);
        const steelLight = _darkenHex(0x94a3b8, dk);
        const rimCol = _darkenHex(0x0f172a, dk);
        const rivetCol = _darkenHex(0xe2e8f0, dk);
        const baseRot = item.angle || 0;
        const cosB = Math.cos(baseRot), sinB = Math.sin(baseRot);

        if (pieces && pieces.length > 0) {
            if (glowAlpha > 0.02) {
                const outlineCol = 0xffffff;
                const pad = 2.8 * renderScale;
                _setOutlineStroke(targetG, 1.8 + pad * 2.0, outlineCol, glowAlpha);
                targetG.beginFill(outlineCol, glowAlpha);
                for (let i = 0; i < pieces.length; i++) {
                    const p = pieces[i];
                    const px = ix + (p.ox * cosB - p.oy * sinB) * renderScale;
                    const py = iy + (p.ox * sinB + p.oy * cosB) * renderScale;
                    const ang = baseRot + p.rot;
                    const dx = Math.cos(ang), dy = Math.sin(ang);
                    const nx = -dy, ny = dx;
                    const hw = p.w * 0.5 * renderScale;
                    const hh = p.h * 0.5 * renderScale;
                    const oPoly = _acquirePoly();
                    oPoly.push(
                        px - dx * hw + nx * (hh * 0.85), py - dy * hw + ny * (hh * 0.85),
                        px + dx * (hw * 0.92) + nx * (hh * 1.05), py + dy * (hw * 0.92) + ny * (hh * 1.05),
                        px + dx * hw - nx * (hh * 0.80), py + dy * hw - ny * (hh * 0.80),
                        px - dx * (hw * 0.88) - nx * (hh * 1.0), py - dy * (hw * 0.88) - ny * (hh * 1.0)
                    );
                    targetG.drawPolygon(oPoly);
                }
                targetG.endFill();
            }
            for (let i = 0; i < pieces.length; i++) {
                const p = pieces[i];
                const px = ix + (p.ox * cosB - p.oy * sinB) * renderScale;
                const py = iy + (p.ox * sinB + p.oy * cosB) * renderScale;
                const ang = baseRot + p.rot;
                const dx = Math.cos(ang), dy = Math.sin(ang);
                const nx = -dy, ny = dx;
                const hw = p.w * 0.5 * renderScale;
                const hh = p.h * 0.5 * renderScale;
                const poly = _acquirePoly();
                poly.push(
                    px - dx * hw + nx * (hh * 0.85), py - dy * hw + ny * (hh * 0.85),
                    px + dx * (hw * 0.92) + nx * (hh * 1.05), py + dy * (hw * 0.92) + ny * (hh * 1.05),
                    px + dx * hw - nx * (hh * 0.80), py + dy * hw - ny * (hh * 0.80),
                    px - dx * (hw * 0.88) - nx * (hh * 1.0), py - dy * (hw * 0.88) - ny * (hh * 1.0)
                );
                targetG.lineStyle(1.8, rimCol, 1.0);
                targetG.beginFill(i === 2 ? steelLight : steelFill, 1.0);
                targetG.drawPolygon(poly);
                targetG.endFill();

                // Center ridge highlight & corner rivets
                targetG.lineStyle(1.2, _darkenHex(0xcbd5e1, dk), 0.72);
                targetG.moveTo(px - dx * hw * 0.65, py - dy * hw * 0.65);
                targetG.lineTo(px + dx * hw * 0.65, py + dy * hw * 0.65);
                targetG.lineStyle(0);
                targetG.beginFill(rivetCol, 0.90);
                targetG.drawCircle(px - dx * hw * 0.55 - nx * hh * 0.45, py - dy * hw * 0.55 - ny * hh * 0.45, Math.max(1.0, 1.3 * renderScale));
                targetG.drawCircle(px + dx * hw * 0.55 + nx * hh * 0.45, py + dy * hw * 0.55 + ny * hh * 0.45, Math.max(1.0, 1.3 * renderScale));
                targetG.endFill();
            }
        }
        if (wearRatio > 0.12) {
            _drawEquipmentWearGfx(targetG, ix, iy, cosB, sinB, -sinB, cosB, (item.radius || 22) * renderScale, (item.radius || 22) * 0.75 * renderScale, wearRatio, item.wearSeed, dk);
        }
        if (item.inkSlot && item.inkSlot.active) {
            _drawEquipmentInkSplotchGfx(targetG, item.inkSlot, ix, iy, cosB, sinB, -sinB, cosB, (item.radius || 22) * 0.75 * renderScale, dk);
        }
        if (elev > 1e9) return;
    }


    function _renderShieldItemPixi(targetG, item, ix, iy, elev, dk, renderScale, glowAlpha) {
        const line = getShieldSegmentLine(item, _shieldLineScratch);
        const offX = -3.0 * elev;
        const offY = -7.0 * elev;
        const cx = ix;
        const cy = iy;
        const nx = line.normalX;
        const ny = line.normalY;
        const tx = line.dirX;
        const ty = line.dirY;
        const halfLen = Math.max(12, line.length * 0.5) * renderScale;
        const thick = Math.max(7, (item.thickness || SHIELD_CONFIG.baseThickness) * renderScale);
        const curveBulge = thick * 0.72;

        const bashGlowing = Boolean(item.isBashing);

        // Compute curved kite/tower shield outer polygon
        const backPts = 5;
        const poly = _acquirePoly();
        for (let i = 0; i <= backPts; i++) {
            const u = -1 + (2 * i) / backPts;
            const bow = (1 - u * u) * curveBulge;
            poly.push(
                cx + tx * (u * halfLen) + nx * (thick * 0.45 + bow),
                cy + ty * (u * halfLen) + ny * (thick * 0.45 + bow)
            );
        }
        for (let i = backPts; i >= 0; i--) {
            const u = -1 + (2 * i) / backPts;
            const bow = (1 - u * u) * (curveBulge * 0.55);
            poly.push(
                cx + tx * (u * halfLen * 0.90) - nx * (thick * 0.55 - bow),
                cy + ty * (u * halfLen * 0.90) - ny * (thick * 0.55 - bow)
            );
        }

        // Shield handle geometry: extends from flipper grip behind the shield to the curved back face
        const isHeld = Boolean(item.state === 'held' && item.carrier && !item.carrier.isDead);
        const rawHandleExt = isHeld ? Math.max(0, Number(item.handleExtension) || 0) : 0;
        const guardBlend = isHeld ? Math.max(0, Math.min(1, Number(item._guardBlend) || 0)) : 0;
        const baseHandleStub = Math.max(7.5, thick * 0.72) * renderScale;
        const handleLen = isHeld
            ? Math.max(rawHandleExt * renderScale, baseHandleStub * (1.0 - guardBlend * 0.25))
            : baseHandleStub;
        const shaftW = Math.max(3.6, thick * 0.34);
        const gripBarHalf = Math.max(5.5, thick * 0.56);
        const gripX = cx - nx * handleLen;
        const gripY = cy - ny * handleLen;
        const mountX = cx + nx * (thick * 0.08);
        const mountY = cy + ny * (thick * 0.08);
        const gBarX1 = gripX - tx * gripBarHalf;
        const gBarY1 = gripY - ty * gripBarHalf;
        const gBarX2 = gripX + tx * gripBarHalf;
        const gBarY2 = gripY + ty * gripBarHalf;

        // Ground proximity outline or active bash highlight border (handle + shield)
        if (bashGlowing) {
            targetG.lineStyle(shaftW + 5.0, 0xfbbf24, 0.72);
            targetG.moveTo(gripX, gripY);
            targetG.lineTo(mountX, mountY);
            targetG.moveTo(gBarX1, gBarY1);
            targetG.lineTo(gBarX2, gBarY2);
            targetG.lineStyle(thick * 0.55 + 5.0, 0xfbbf24, 0.72);
            targetG.drawPolygon(poly);
        } else if (glowAlpha > 0.02) {
            const outlineCol = 0xffffff;
            const pad = 2.8 * renderScale;
            _setOutlineStroke(targetG, shaftW + 3.0 + pad * 2.0, outlineCol, glowAlpha);
            targetG.moveTo(gripX, gripY);
            targetG.lineTo(mountX, mountY);
            _setOutlineStroke(targetG, shaftW + 2.8 + pad * 2.0, outlineCol, glowAlpha);
            targetG.moveTo(gBarX1, gBarY1);
            targetG.lineTo(gBarX2, gBarY2);
            _setOutlineStroke(targetG, 2.4 + pad * 2.0, outlineCol, glowAlpha);
            targetG.beginFill(outlineCol, glowAlpha);
            targetG.drawPolygon(poly);
            targetG.endFill();
        }

        // Dark outer iron rim
        const rimCol = _darkenHex(0x0f172a, dk);
        const steelCol = _darkenHex(0x64748b, dk);
        const woodCol = _darkenHex(0x7c4a24, dk);
        const handleWoodCol = _darkenHex(0x5c371c, dk);
        const gripWrapCol = _darkenHex(0x334155, dk);
        const bossCol = bashGlowing ? 0xfbbf24 : _darkenHex(0xcbd5e1, dk);

        // Draw handle behind shield body (outline -> wood shaft -> iron collar -> leather T-grip)
        targetG.lineStyle(shaftW + 3.0, rimCol, 1.0);
        targetG.moveTo(gripX, gripY);
        targetG.lineTo(mountX, mountY);
        targetG.lineStyle(shaftW + 2.8, rimCol, 1.0);
        targetG.moveTo(gBarX1, gBarY1);
        targetG.lineTo(gBarX2, gBarY2);

        targetG.lineStyle(shaftW, handleWoodCol, 1.0);
        targetG.moveTo(gripX, gripY);
        targetG.lineTo(mountX, mountY);

        const collarDist = Math.min(handleLen * 0.42, thick * 0.30);
        const collarX = cx - nx * collarDist;
        const collarY = cy - ny * collarDist;
        targetG.lineStyle(shaftW + 1.4, steelCol, 1.0);
        targetG.moveTo(collarX - nx * 1.1, collarY - ny * 1.1);
        targetG.lineTo(collarX + nx * 1.1, collarY + ny * 1.1);

        targetG.lineStyle(Math.max(2.6, shaftW * 0.92), gripWrapCol, 1.0);
        targetG.moveTo(gBarX1, gBarY1);
        targetG.lineTo(gBarX2, gBarY2);

        targetG.lineStyle(2.4, rimCol, 1.0);
        targetG.beginFill(woodCol, 1.0);
        targetG.drawPolygon(poly);
        targetG.endFill();

        // Steel front plate bevel along the outer curved arc
        targetG.lineStyle(3.2 * Math.min(1.3, renderScale), steelCol, 0.95);
        for (let i = 0; i <= backPts; i++) {
            const u = -1 + (2 * i) / backPts;
            const bow = (1 - u * u) * curveBulge;
            const px = cx + tx * (u * halfLen * 0.96) + nx * (thick * 0.36 + bow * 0.92);
            const py = cy + ty * (u * halfLen * 0.96) + ny * (thick * 0.36 + bow * 0.92);
            if (i === 0) targetG.moveTo(px, py);
            else targetG.lineTo(px, py);
        }

        // Reinforced center boss + cross rivet strap
        const bossX = cx + nx * (thick * 0.25 + curveBulge * 0.55);
        const bossY = cy + ny * (thick * 0.25 + curveBulge * 0.55);
        targetG.lineStyle(1.5, _darkenHex(0x0f172a, dk), 0.95);
        targetG.beginFill(bossCol, 1.0);
        targetG.drawCircle(bossX, bossY, Math.max(4.0, thick * 0.48));
        targetG.endFill();

        // Progressive wear-and-tear (scratches, dents, cracks) reflecting remaining integrity
        const shdWear = (typeof item.getWearRatio === 'function') ? item.getWearRatio() : 0;
        if (shdWear > 0.12) {
            _drawEquipmentWearGfx(targetG, cx + nx * (thick * 0.25), cy + ny * (thick * 0.25), tx, ty, nx, ny, halfLen * 0.85, thick * 0.65, shdWear, item.wearSeed, dk);
        }
        // Squid ink decal on shield face
        if (item.inkSlot && item.inkSlot.active) {
            _drawEquipmentInkSplotchGfx(targetG, item.inkSlot, cx + nx * (thick * 0.28 + curveBulge * 0.35), cy + ny * (thick * 0.28 + curveBulge * 0.35), tx, ty, nx, ny, Math.max(9, thick * 1.15), dk);
        }
        // Ruby Wand impact decal on shield face (fades with same duration as ink)
        if (item.rubyDecalSlot && item.rubyDecalSlot.active) {
            _drawEquipmentRubyDecalGfx(targetG, item.rubyDecalSlot, cx + nx * (thick * 0.28 + curveBulge * 0.38), cy + ny * (thick * 0.28 + curveBulge * 0.38), tx, ty, nx, ny, Math.max(8, thick * 0.95), dk);
        }

        // Suppress unused-var lint for offX/offY
        if (offX > 1e9 && offY > 1e9) return;
    }


    function _renderWeaponItemPixi(targetG, item, ix, iy, elev, dk, renderScale, glowAlpha) {
        const line = getWeaponSegmentLine(item, _weaponLineScratch);
        const offX = -3.0 * elev;
        const offY = -7.0 * elev;
        const rx = (item.isFlail ? line.rootX : line.rootX) + offX;
        const ry = (item.isFlail ? line.rootY : line.rootY) + offY;
        const tx = line.tipX + offX;
        const ty = line.tipY + offY;
        const ux = line.dirX;
        const uy = line.dirY;
        const nx = -uy;
        const ny = ux;
        const len = Math.max(12, line.length);
        const sc = renderScale * (item.levelScale || 1.0);
        const outlineCol = 0xffffff;
        const pad = 2.8 * renderScale;

        if (item.isFlail && item.chain && item.chain.nodes && item.chain.nodes.length >= 2) {
            const hr = (item.radius || 13.5) * renderScale;
            if (item._stActive) {
                _drawMaceTrailPixi(targetG, item, tx, ty, hr, offX, offY, dk);
            }
            if (glowAlpha > 0.02) {
                _setOutlineStroke(targetG, 7.5 * Math.min(1.3, sc) + pad * 2.0, outlineCol, glowAlpha);
                targetG.moveTo(rx - ux * 10, ry - uy * 10);
                targetG.lineTo(rx + ux * 8, ry + uy * 8);
                _drawInterlockingChainOutline(targetG, item.chain.nodes, 0, outlineCol, glowAlpha, 2.4 * renderScale);
                _setOutlineStroke(targetG, 1.6 + pad * 2.0, outlineCol, glowAlpha);
                targetG.beginFill(outlineCol, glowAlpha);
                for (let s = 0; s < 6; s++) {
                    const sa = item.chain.headBody.angle + (s * Math.PI * 2) / 6;
                    const sdx = Math.cos(sa), sdy = Math.sin(sa);
                    const op = _acquirePoly();
                    op.push(
                        tx - sdy * 3.0, ty + sdx * 3.0,
                        tx + sdx * (hr + 6.5 * renderScale), ty + sdy * (hr + 6.5 * renderScale),
                        tx + sdy * 3.0, ty - sdx * 3.0
                    );
                    targetG.drawPolygon(op);
                }
                targetG.drawCircle(tx, ty, hr);
                targetG.endFill();
            }
            // Handle grip
            targetG.lineStyle(7.5 * Math.min(1.3, sc), _darkenHex(0x090d16, dk), 1.0);
            targetG.moveTo(rx - ux * 10, ry - uy * 10);
            targetG.lineTo(rx + ux * 8, ry + uy * 8);
            targetG.lineStyle(4.2 * Math.min(1.3, sc), _darkenHex(0x5c4033, dk), 1.0);
            targetG.moveTo(rx - ux * 10, ry - uy * 10);
            targetG.lineTo(rx + ux * 8, ry + uy * 8);
            // In-house Matter.js chain
            _drawInterlockingChain(targetG, item.chain.nodes, 0);
            // Spiked mace ball head
            targetG.lineStyle(1.6, _darkenHex(0x090d16, dk), 1.0);
            targetG.beginFill(_darkenHex(0x475569, dk), 1.0);
            for (let s = 0; s < 6; s++) {
                const sa = item.chain.headBody.angle + (s * Math.PI * 2) / 6;
                const sdx = Math.cos(sa), sdy = Math.sin(sa);
                const p = _acquirePoly();
                p.push(
                    tx - sdy * 3.0, ty + sdx * 3.0,
                    tx + sdx * (hr + 6.5 * renderScale), ty + sdy * (hr + 6.5 * renderScale),
                    tx + sdy * 3.0, ty - sdx * 3.0
                );
                targetG.drawPolygon(p);
            }
            targetG.drawCircle(tx, ty, hr);
            targetG.endFill();
            targetG.lineStyle(0);
            targetG.beginFill(_darkenHex(0x94a3b8, dk), 0.72);
            targetG.drawCircle(tx - hr * 0.28, ty - hr * 0.28, hr * 0.36);
            targetG.endFill();
            const flailWear = (typeof item.getWearRatio === 'function') ? item.getWearRatio() : 0;
            if (flailWear > 0.12) {
                _drawEquipmentWearGfx(targetG, tx, ty, ux, uy, nx, ny, hr * 0.75, hr * 0.75, flailWear, item.wearSeed, dk);
            }
            if (item.inkSlot && item.inkSlot.active) {
                _drawEquipmentInkSplotchGfx(targetG, item.inkSlot, tx, ty, ux, uy, nx, ny, hr * 0.95, dk);
            }
            return;
        }

        if (item.isSword) {
            if (item._stActive && item._stOutX) {
                const inLen = len * 0.56;
                const wBoost = 0.55 + 0.65 * Math.min(1, item._stIntensity || 0);
                _drawBladeRibbonTrailPixi(targetG, item, item._stOutX, item._stOutY, item._stInX, item._stInY, tx, ty, rx + ux * inLen, ry + uy * inLen, offX, offY, dk, wBoost);
            }
            const bw = 5.4 * Math.min(1.4, sc);
            const guardPosX = rx + ux * (len * 0.16);
            const guardPosY = ry + uy * (len * 0.16);
            const bp = _acquirePoly();
            bp.push(
                guardPosX + nx * bw, guardPosY + ny * bw,
                rx + ux * (len * 0.84) + nx * (bw * 0.72), ry + uy * (len * 0.84) + ny * (bw * 0.72),
                tx, ty,
                rx + ux * (len * 0.84) - nx * (bw * 0.72), ry + uy * (len * 0.84) - ny * (bw * 0.72),
                guardPosX - nx * bw, guardPosY - ny * bw
            );
            if (glowAlpha > 0.02) {
                _setOutlineStroke(targetG, bw * 1.15 + pad * 2.0, outlineCol, glowAlpha);
                targetG.moveTo(rx, ry);
                targetG.lineTo(guardPosX, guardPosY);
                _setOutlineStroke(targetG, 4.2 + pad * 2.0, outlineCol, glowAlpha);
                targetG.moveTo(guardPosX - nx * (bw * 2.2), guardPosY - ny * (bw * 2.2));
                targetG.lineTo(guardPosX + nx * (bw * 2.2), guardPosY + ny * (bw * 2.2));
                _setOutlineStroke(targetG, 1.4 + pad * 2.0, outlineCol, glowAlpha);
                targetG.beginFill(outlineCol, glowAlpha);
                targetG.drawPolygon(bp);
                targetG.endFill();
            }
            // Grip
            targetG.lineStyle(bw * 1.15, _darkenHex(0x090d16, dk), 1.0);
            targetG.moveTo(rx, ry);
            targetG.lineTo(guardPosX, guardPosY);
            targetG.lineStyle(bw * 0.65, _darkenHex(0x78350f, dk), 1.0);
            targetG.moveTo(rx, ry);
            targetG.lineTo(guardPosX, guardPosY);
            // Tapered blade polygon
            targetG.lineStyle(1.4, _darkenHex(0x0f172a, dk), 1.0);
            targetG.beginFill(_darkenHex(0xcbd5e1, dk), 1.0);
            targetG.drawPolygon(bp);
            targetG.endFill();
            // Crossguard
            targetG.lineStyle(4.2, _darkenHex(0x0f172a, dk), 1.0);
            targetG.moveTo(guardPosX - nx * (bw * 2.2), guardPosY - ny * (bw * 2.2));
            targetG.lineTo(guardPosX + nx * (bw * 2.2), guardPosY + ny * (bw * 2.2));
            targetG.lineStyle(2.2, _darkenHex(0xf59e0b, dk), 1.0);
            targetG.moveTo(guardPosX - nx * (bw * 2.0), guardPosY - ny * (bw * 2.0));
            targetG.lineTo(guardPosX + nx * (bw * 2.0), guardPosY + ny * (bw * 2.0));
            const swordWear = (typeof item.getWearRatio === 'function') ? item.getWearRatio() : 0;
            if (swordWear > 0.12) {
                _drawEquipmentWearGfx(targetG, rx + ux * (len * 0.54), ry + uy * (len * 0.54), ux, uy, nx, ny, len * 0.34, bw * 0.9, swordWear, item.wearSeed, dk);
            }
            if (item.inkSlot && item.inkSlot.active) {
                _drawEquipmentInkSplotchGfx(targetG, item.inkSlot, rx + ux * (len * 0.56), ry + uy * (len * 0.56), ux, uy, nx, ny, Math.max(7.5, bw * 1.45), dk);
            }
            return;
        }

        if (item.isAxe) {
            const s = Math.min(1.54, sc * 1.10);
            const hw = 4.2 * s;
            const headCx = rx + ux * (len * 0.855);
            const headCy = ry + uy * (len * 0.855);
            const bh = 12.2 * s;
            const bw = 23.0 * s;
            if (item._stActive && item._stOutX && item._st2OutX) {
                const outU = bh * 0.90;
                const outN = bw * 0.94;
                const inU = -bh * 0.68;
                const inN = bw * 0.52;
                const wBoostA = 0.58 + 0.62 * Math.min(1, item._stIntensity || 0);
                _drawBladeRibbonTrailPixi(
                    targetG, item,
                    item._stOutX, item._stOutY, item._stInX, item._stInY,
                    headCx + ux * outU + nx * outN, headCy + uy * outU + ny * outN,
                    headCx + ux * inU + nx * inN, headCy + uy * inU + ny * inN,
                    offX, offY, dk, wBoostA
                );
                _drawBladeRibbonTrailPixi(
                    targetG, item,
                    item._st2OutX, item._st2OutY, item._st2InX, item._st2InY,
                    headCx + ux * outU - nx * outN, headCy + uy * outU - ny * outN,
                    headCx + ux * inU - nx * inN, headCy + uy * inU - ny * inN,
                    offX, offY, dk, wBoostA
                );
            }

            // Reusable socket collar bounds
            const sockLoX = headCx - ux * (bh * 0.34);
            const sockLoY = headCy - uy * (bh * 0.34);
            const sockHiX = headCx + ux * (bh * 0.34);
            const sockHiY = headCy + uy * (bh * 0.34);
            const sockHW = Math.max(hw * 0.86, bw * 0.175);

            // Build symmetrical labrys double crescent blade polygons (zero-alloc via _acquirePoly)
            const bladeL = _acquirePoly();
            const bladeR = _acquirePoly();
            for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
                const side = sideIdx === 0 ? 1 : -1;
                const bp = sideIdx === 0 ? bladeR : bladeL;
                // Outer convex cutting edge (top horn -> outer apex -> bottom horn)
                for (let i = 0; i <= 8; i++) {
                    const th = 1.30 - (2.60 * i) / 8;
                    const a = 0.98 * Math.sin(th);
                    const b = 0.40 + 0.60 * Math.cos(th);
                    bp.push(headCx + ux * (a * bh) + nx * (side * b * bw), headCy + uy * (a * bh) + ny * (side * b * bw));
                }
                // Lower concave cutout returning to socket neck
                bp.push(
                    headCx + ux * (-0.80 * bh) + nx * (side * 0.61 * bw), headCy + uy * (-0.80 * bh) + ny * (side * 0.61 * bw),
                    headCx + ux * (-0.56 * bh) + nx * (side * 0.61 * bw), headCy + uy * (-0.56 * bh) + ny * (side * 0.61 * bw),
                    headCx + ux * (-0.33 * bh) + nx * (side * 0.51 * bw), headCy + uy * (-0.33 * bh) + ny * (side * 0.51 * bw),
                    headCx + ux * (-0.20 * bh) + nx * (side * 0.33 * bw), headCy + uy * (-0.20 * bh) + ny * (side * 0.33 * bw),
                    headCx + ux * (-0.25 * bh) + nx * (side * 0.13 * bw), headCy + uy * (-0.25 * bh) + ny * (side * 0.13 * bw),
                    headCx + ux * (0.25 * bh) + nx * (side * 0.13 * bw), headCy + uy * (0.25 * bh) + ny * (side * 0.13 * bw),
                    // Upper concave cutout flaring out to top horn
                    headCx + ux * (0.20 * bh) + nx * (side * 0.33 * bw), headCy + uy * (0.20 * bh) + ny * (side * 0.33 * bw),
                    headCx + ux * (0.33 * bh) + nx * (side * 0.51 * bw), headCy + uy * (0.33 * bh) + ny * (side * 0.51 * bw),
                    headCx + ux * (0.56 * bh) + nx * (side * 0.61 * bw), headCy + uy * (0.56 * bh) + ny * (side * 0.61 * bw),
                    headCx + ux * (0.80 * bh) + nx * (side * 0.61 * bw), headCy + uy * (0.80 * bh) + ny * (side * 0.61 * bw)
                );
            }

            // Conical pommel spike polygon at root end
            const ferLo = 0.048;
            const ferHi = 0.095;
            const ferLoX = rx + ux * (len * ferLo);
            const ferLoY = ry + uy * (len * ferLo);
            const ferHiX = rx + ux * (len * ferHi);
            const ferHiY = ry + uy * (len * ferHi);
            const pommelW = hw * 0.62;
            const pommelP = _acquirePoly();
            pommelP.push(
                rx, ry,
                ferLoX + nx * pommelW, ferLoY + ny * pommelW,
                ferLoX - nx * pommelW, ferLoY - ny * pommelW
            );

            // Socket collar polygon
            const sockP = _acquirePoly();
            sockP.push(
                sockLoX + nx * sockHW, sockLoY + ny * sockHW,
                sockHiX + nx * sockHW, sockHiY + ny * sockHW,
                headCx + ux * (bh * 0.41), headCy + uy * (bh * 0.41),
                sockHiX - nx * sockHW, sockHiY - ny * sockHW,
                sockLoX - nx * sockHW, sockLoY - ny * sockHW
            );

            const outlineDk = _darkenHex(0x0f172a, dk);
            const steelMain = _darkenHex(0xcbd5e1, dk);
            const steelShade = _darkenHex(0x94a3b8, dk);
            const steelEdge = _darkenHex(0xf1f5f9, dk);
            const woodDark = _darkenHex(0x4e2b14, dk);
            const woodMid = _darkenHex(0x6d3c1c, dk);
            const woodCarve = _darkenHex(0x2c1608, dk);
            const leatherCol = _darkenHex(0x1e293b, dk);
            const leatherRingCol = _darkenHex(0x0f172a, dk);
            const brassCol = _darkenHex(0xfbbf24, dk);
            const brassEdge = _darkenHex(0x92400e, dk);

            if (glowAlpha > 0.02) {
                _setOutlineStroke(targetG, hw * 1.48 + pad * 2.0, outlineCol, glowAlpha);
                targetG.moveTo(ferLoX, ferLoY);
                targetG.lineTo(sockHiX, sockHiY);
                _setOutlineStroke(targetG, 1.4 + pad * 2.0, outlineCol, glowAlpha);
                targetG.beginFill(outlineCol, glowAlpha);
                targetG.drawPolygon(pommelP);
                targetG.drawPolygon(bladeR);
                targetG.drawPolygon(bladeL);
                targetG.drawPolygon(sockP);
                targetG.endFill();
            }

            // 1. Dark walnut wooden shaft
            targetG.lineStyle(hw * 1.48, outlineDk, 1.0);
            targetG.moveTo(ferLoX, ferLoY);
            targetG.lineTo(sockLoX, sockLoY);
            targetG.lineStyle(hw * 0.94, woodDark, 1.0);
            targetG.moveTo(ferLoX, ferLoY);
            targetG.lineTo(sockLoX, sockLoY);
            targetG.lineStyle(hw * 0.42, woodMid, 0.85);
            targetG.moveTo(ferLoX, ferLoY);
            targetG.lineTo(sockLoX, sockLoY);

            // 2. Carved/scalloped center grip notches
            const carveStart = 0.355;
            const carveEnd = 0.575;
            const notchCount = 6;
            const notchOff = hw * 0.34;
            targetG.lineStyle(0);
            targetG.beginFill(woodCarve, 0.85);
            for (let i = 0; i < notchCount; i++) {
                const nt = carveStart + ((carveEnd - carveStart) * (i + 0.5)) / notchCount;
                const ncx = rx + ux * (len * nt);
                const ncy = ry + uy * (len * nt);
                targetG.drawCircle(ncx + nx * notchOff, ncy + ny * notchOff, Math.max(1.15, hw * 0.24));
                targetG.drawCircle(ncx - nx * notchOff, ncy - ny * notchOff, Math.max(1.15, hw * 0.24));
            }
            targetG.endFill();

            // 3. Upper & lower black leather X-lacing wraps + border rings
            const wrapHalf = hw * 0.48;
            const laceW = Math.max(1.05, hw * 0.23);
            for (let w = 0; w < 2; w++) {
                const wt0 = w === 0 ? 0.10 : 0.595;
                const wt1 = w === 0 ? 0.34 : 0.805;
                const crosses = w === 0 ? 6 : 5;
                const segT = (wt1 - wt0) / crosses;
                targetG.lineStyle(laceW, leatherCol, 0.96);
                for (let c = 0; c < crosses; c++) {
                    const ta = wt0 + segT * c;
                    const tb = ta + segT;
                    const pax = rx + ux * (len * ta), pay = ry + uy * (len * ta);
                    const pbx = rx + ux * (len * tb), pby = ry + uy * (len * tb);
                    targetG.moveTo(pax + nx * wrapHalf, pay + ny * wrapHalf);
                    targetG.lineTo(pbx - nx * wrapHalf, pby - ny * wrapHalf);
                    targetG.moveTo(pax - nx * wrapHalf, pay - ny * wrapHalf);
                    targetG.lineTo(pbx + nx * wrapHalf, pby + ny * wrapHalf);
                }
                // Leather border collar rings
                targetG.lineStyle(Math.max(1.8, hw * 0.40), leatherRingCol, 1.0);
                const r0x = rx + ux * (len * wt0), r0y = ry + uy * (len * wt0);
                const r1x = rx + ux * (len * wt1), r1y = ry + uy * (len * wt1);
                targetG.moveTo(r0x - nx * (hw * 0.56), r0y - ny * (hw * 0.56));
                targetG.lineTo(r0x + nx * (hw * 0.56), r0y + ny * (hw * 0.56));
                targetG.moveTo(r1x - nx * (hw * 0.56), r1y - ny * (hw * 0.56));
                targetG.lineTo(r1x + nx * (hw * 0.56), r1y + ny * (hw * 0.56));
            }

            // 4. Bottom steel ferrule & pointed conical pommel spike
            targetG.lineStyle(1.15, outlineDk, 1.0);
            targetG.beginFill(steelShade, 1.0);
            targetG.drawPolygon(pommelP);
            targetG.endFill();
            targetG.lineStyle(hw * 1.44, outlineDk, 1.0);
            targetG.moveTo(ferLoX, ferLoY);
            targetG.lineTo(ferHiX, ferHiY);
            targetG.lineStyle(hw * 1.08, steelShade, 1.0);
            targetG.moveTo(ferLoX, ferLoY);
            targetG.lineTo(ferHiX, ferHiY);
            targetG.lineStyle(hw * 0.45, steelEdge, 0.72);
            targetG.moveTo(ferLoX, ferLoY);
            targetG.lineTo(ferHiX, ferHiY);
            // Tiny brass rivet on ferrule
            targetG.lineStyle(0.6, brassEdge, 0.95);
            targetG.beginFill(brassCol, 1.0);
            targetG.drawCircle(rx + ux * (len * 0.072), ry + uy * (len * 0.072), Math.max(1.0, hw * 0.19));
            targetG.endFill();

            // 5. Symmetrical crescent double blades with recessed fuller groove & bright honed edge
            for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
                const side = sideIdx === 0 ? 1 : -1;
                const bp = sideIdx === 0 ? bladeR : bladeL;
                targetG.lineStyle(1.35, outlineDk, 1.0);
                targetG.beginFill(steelMain, 1.0);
                targetG.drawPolygon(bp);
                targetG.endFill();

                // Inner darker fuller bevel arc
                targetG.lineStyle(Math.max(2.1, bw * 0.12), steelShade, 0.78);
                for (let i = 0; i <= 6; i++) {
                    const th = 1.18 - (2.36 * i) / 6;
                    const a = 0.89 * Math.sin(th);
                    const b = 0.36 + 0.44 * Math.cos(th);
                    const px = headCx + ux * (a * bh) + nx * (side * b * bw);
                    const py = headCy + uy * (a * bh) + ny * (side * b * bw);
                    if (i === 0) targetG.moveTo(px, py);
                    else targetG.lineTo(px, py);
                }

                // Bright honed outer crescent bevel highlight
                targetG.lineStyle(Math.max(1.3, bw * 0.068), steelEdge, 0.92);
                for (let i = 0; i <= 6; i++) {
                    const th = 1.24 - (2.48 * i) / 6;
                    const a = 0.94 * Math.sin(th);
                    const b = 0.39 + 0.54 * Math.cos(th);
                    const px = headCx + ux * (a * bh) + nx * (side * b * bw);
                    const py = headCy + uy * (a * bh) + ny * (side * b * bw);
                    if (i === 0) targetG.moveTo(px, py);
                    else targetG.lineTo(px, py);
                }
            }

            // 6. Central cylindrical steel socket collar + vertical highlight + 2 brass rivets
            targetG.lineStyle(1.25, outlineDk, 1.0);
            targetG.beginFill(steelShade, 1.0);
            targetG.drawPolygon(sockP);
            targetG.endFill();
            targetG.lineStyle(sockHW * 0.72, steelEdge, 0.75);
            targetG.moveTo(sockLoX, sockLoY);
            targetG.lineTo(sockHiX, sockHiY);
            targetG.lineStyle(0.7, brassEdge, 0.95);
            targetG.beginFill(brassCol, 1.0);
            targetG.drawCircle(headCx + ux * (bh * 0.19), headCy + uy * (bh * 0.19), Math.max(1.05, hw * 0.21));
            targetG.drawCircle(headCx - ux * (bh * 0.20), headCy - uy * (bh * 0.20), Math.max(1.05, hw * 0.21));
            targetG.endFill();

            const axeWear = (typeof item.getWearRatio === 'function') ? item.getWearRatio() : 0;
            if (axeWear > 0.12) {
                _drawEquipmentWearGfx(targetG, headCx, headCy, ux, uy, nx, ny, bh * 0.78, bw * 0.86, axeWear, item.wearSeed, dk);
            }
            if (item.inkSlot && item.inkSlot.active) {
                _drawEquipmentInkSplotchGfx(targetG, item.inkSlot, headCx, headCy, ux, uy, nx, ny, Math.max(9.5, bw * 0.65), dk);
            }
            return;
        }

        // Golden Trident with airborne ribbon trail & velocity-scaled motion blur ghosts
        if (item._ttActive && item._ttTipX) {
            _drawTridentRibbonTrailPixi(targetG, item, offX, offY, dk);
        }
        if (item.state === 'projectile') {
            const spd = Math.sqrt((item.vx || 0) * (item.vx || 0) + (item.vy || 0) * (item.vy || 0));
            if (spd >= 420) {
                const dirX = item.vx / spd;
                const dirY = item.vy / spd;
                const blurMulti = Math.min(1.45, Math.max(0.42, (spd - 420) / 1150));
                for (let gi = 3; gi >= 0; gi--) {
                    const dist = _ITEM_AFTERIMAGE_DISTS[gi] * blurMulti;
                    const gx = rx - dirX * dist;
                    const gy = ry - dirY * dist;
                    const ga = _ITEM_AFTERIMAGE_ALPHAS[gi] * Math.min(1.0, (spd - 380) / 420);
                    if (ga <= 0.015) continue;
                    _drawTridentSilhouettePixi(targetG, gx, gy, ux, uy, nx, ny, len, sc * _ITEM_AFTERIMAGE_SCALES[gi], dk, ga, true, 0, outlineCol, pad);
                }
            }
        }
        _drawTridentSilhouettePixi(targetG, rx, ry, ux, uy, nx, ny, len, sc, dk, 1.0, false, glowAlpha, outlineCol, pad);

        const projWear = (typeof item.getWearRatio === 'function') ? item.getWearRatio() : 0;
        if (projWear > 0.12) {
            _drawEquipmentWearGfx(targetG, rx + ux * (len * 0.68), ry + uy * (len * 0.68), ux, uy, nx, ny, len * 0.28, 12.0 * Math.min(1.35, sc), projWear, item.wearSeed, dk);
        }
        if (item.inkSlot && item.inkSlot.active) {
            _drawEquipmentInkSplotchGfx(targetG, item.inkSlot, rx + ux * (len * 0.84), ry + uy * (len * 0.84), ux, uy, nx, ny, 14.0 * Math.min(1.35, sc), dk);
        }
    }


    function _offWhiteGlowHex(t) {
        const s = 0.5 + 0.5 * Math.sin(t * 2.2);
        const r = Math.round(244 + s * 9);
        const g = Math.round(243 + (0.5 + 0.5 * Math.sin(t * 2.7 + 0.8)) * 9);
        const b = Math.round(234 + (0.5 + 0.5 * Math.sin(t * 3.1 + 1.9)) * 11);
        return (r << 16) | (g << 8) | b;
    }


    function _iridescentIdleHex(t) {
        const s = 0.5 + 0.5 * Math.sin(t * 1.45);
        const r = Math.round(112 + s * 108);
        const g = Math.round(205 + (0.5 + 0.5 * Math.sin(t * 1.9 + 1.4)) * 42);
        const b = Math.round(225 + (0.5 + 0.5 * Math.sin(t * 2.3 + 2.8)) * 30);
        return (r << 16) | (g << 8) | b;
    }


    function _drawInterlockingChainOutline(g, nodes, bobY, colorHex, alpha, padPx) {
        const count = nodes.length;
        const pad = padPx || 2.6;
        g.lineStyle(0);
        g.beginFill(colorHex, alpha);
        for (let i = 0; i < count - 1; i++) {
            const l1 = nodes[i];
            const l2 = nodes[i + 1];
            const lift1 = bobY * Math.max(0, 1.0 - i / (count - 1));
            const lift2 = bobY * Math.max(0, 1.0 - (i + 1) / (count - 1));
            const x1 = l1.x, y1 = l1.y + lift1;
            const x2 = l2.x, y2 = l2.y + lift2;
            const midX = (x1 + x2) * 0.5;
            const midY = (y1 + y2) * 0.5;
            const dx = x2 - x1;
            const dy = y2 - y1;
            const segLen = Math.sqrt(dx * dx + dy * dy) || 0.001;
            const ux = dx / segLen;
            const uy = dy / segLen;
            const nx = -uy;
            const ny = ux;
            const hLOut = (i % 2 === 0) ? Math.max(2.0, segLen * 0.36) : Math.max(2.6, segLen * 0.48);
            const rOut = ((i % 2 === 0) ? 2.9 : 1.75) + pad;
            const outer = _acquirePoly();
            _fillCapsulePoly(midX, midY, ux, uy, nx, ny, hLOut, rOut, outer);
            g.drawPolygon(outer);
        }
        const last = nodes[count - 1];
        g.drawCircle(last.x, last.y, 4.1 + pad);
        g.endFill();
    }


    function _drawInterlockingChain(g, nodes, bobY) {
        const count = nodes.length;
        for (let i = 0; i < count - 1; i++) {
            const l1 = nodes[i];
            const l2 = nodes[i + 1];
            const lift1 = bobY * Math.max(0, 1.0 - i / (count - 1));
            const lift2 = bobY * Math.max(0, 1.0 - (i + 1) / (count - 1));
            const x1 = l1.x, y1 = l1.y + lift1;
            const x2 = l2.x, y2 = l2.y + lift2;
            const midX = (x1 + x2) * 0.5;
            const midY = (y1 + y2) * 0.5;
            const dx = x2 - x1;
            const dy = y2 - y1;
            const segLen = Math.sqrt(dx * dx + dy * dy) || 0.001;
            const ux = dx / segLen;
            const uy = dy / segLen;
            const nx = -uy;
            const ny = ux;

            if (i % 2 === 0) {
                // Face-on forged steel oval link (matching js/naval/mine_render.js)
                const hLOut = Math.max(2.0, segLen * 0.36);
                const rOut = 2.9;
                const outer = _acquirePoly();
                _fillCapsulePoly(midX, midY, ux, uy, nx, ny, hLOut, rOut, outer);
                g.lineStyle(1.3, 0x090d16, 1.0);
                g.beginFill(0x475569, 1.0);
                g.drawPolygon(outer);
                g.endFill();

                const hLIn = Math.max(1.2, segLen * 0.21);
                const rIn = 1.3;
                const inner = _acquirePoly();
                _fillCapsulePoly(midX, midY, ux, uy, nx, ny, hLIn, rIn, inner);
                g.lineStyle(0.9, 0x090d16, 0.95);
                g.beginFill(0x0b1220, 1.0);
                g.drawPolygon(inner);
                g.endFill();

                g.lineStyle(0.9, 0xcbd5e1, 0.85);
                g.moveTo(midX - ux * hLOut + nx * 2.1, midY - uy * hLOut + ny * 2.1);
                g.lineTo(midX + ux * hLOut + nx * 2.1, midY + uy * hLOut + ny * 2.1);
            } else {
                // Edge-on interlocking cylindrical link bar
                const hL = Math.max(2.6, segLen * 0.48);
                const rBar = 1.75;
                const bar = _acquirePoly();
                _fillCapsulePoly(midX, midY, ux, uy, nx, ny, hL, rBar, bar);
                g.lineStyle(1.2, 0x090d16, 1.0);
                g.beginFill(0x64748b, 1.0);
                g.drawPolygon(bar);
                g.endFill();

                g.lineStyle(1.0, 0xe2e8f0, 0.90);
                g.moveTo(midX - ux * (hL * 0.72), midY - uy * (hL * 0.72));
                g.lineTo(midX + ux * (hL * 0.72), midY + uy * (hL * 0.72));
            }
        }
        // Terminal hollow anchor shackle ring (distinctive silhouette from sketch)
        const last = nodes[count - 1];
        g.lineStyle(1.5, 0x090d16, 1.0);
        g.beginFill(0x64748b, 1.0);
        g.drawCircle(last.x, last.y, 4.1);
        g.endFill();
        g.lineStyle(1.1, 0x090d16, 0.95);
        g.beginFill(0x0b1220, 0.92);
        g.drawCircle(last.x, last.y, 2.0);
        g.endFill();
        g.lineStyle(0.9, 0xe2e8f0, 0.85);
        g.drawCircle(last.x - 0.7, last.y - 0.9, 2.9);
        g.lineStyle(0);
    }


    function _drawDiegeticPromptGraphic(g, x, y, isGamepad, alpha, flipperSide) {
        if (alpha <= 0.02) return;
        const isRight = (flipperSide === 'right');
        const px = x + 44;
        const py = y - 16;

        // Subtle soft dark drop shadow behind icon for instant ocean-water readability
        g.lineStyle(0);
        if (isGamepad) {
            g.beginFill(0x020617, alpha * 0.32);
            g.drawRoundedRect(px - 12, py - 11, 28, 26, 8);
            g.endFill();

            // Molded LT/RT trigger bumper silhouette (mirrored horizontally for left vs right)
            const s = isRight ? 1 : -1;
            const trig = _acquirePoly();
            trig.push(
                px - 11 * s, py - 9,
                px + 8 * s,  py - 13,
                px + 14 * s, py - 3,
                px + 12 * s, py + 11,
                px - 9 * s,  py + 12,
                px - 14 * s, py + 2
            );
            g.lineStyle(1.9, 0x090d16, alpha);
            g.beginFill(0xf1f5f9, alpha * 0.96);
            g.drawPolygon(trig);
            g.endFill();

            // Top shoulder amber accent bar
            const lip = _acquirePoly();
            lip.push(
                px - 10 * s, py - 8,
                px + 7 * s,  py - 12,
                px + 11 * s, py - 4,
                px - 9 * s,  py - 1
            );
            g.lineStyle(0);
            g.beginFill(0xfacc15, alpha * 0.94);
            g.drawPolygon(lip);
            g.endFill();

            // Inner bevel shading line
            g.lineStyle(1.2, 0x64748b, alpha * 0.85);
            g.moveTo(px - 9 * s, py - 1);
            g.lineTo(px + 11 * s, py - 4);

            // Clean crisp "LT" / "RT" vector glyphs (zero PIXI.Text)
            g.lineStyle(1.8, 0x090d16, alpha);
            if (isRight) {
                // R
                g.moveTo(px - 6.5, py + 8); g.lineTo(px - 6.5, py + 0.5);
                g.lineTo(px - 2.0, py + 0.5); g.lineTo(px - 1.2, py + 2.2);
                g.lineTo(px - 2.0, py + 4.0); g.lineTo(px - 6.5, py + 4.0);
                g.moveTo(px - 3.6, py + 4.0); g.lineTo(px - 1.0, py + 8);
            } else {
                // L
                g.moveTo(px - 6.2, py + 0.5); g.lineTo(px - 6.2, py + 8);
                g.lineTo(px - 1.4, py + 8);
            }
            // T
            g.moveTo(px + 1.5, py + 0.5); g.lineTo(px + 8.5, py + 0.5);
            g.moveTo(px + 5.0, py + 0.5); g.lineTo(px + 5.0, py + 8);
        } else {
            g.beginFill(0x020617, alpha * 0.32);
            g.drawRoundedRect(px - 9, py - 13, 22, 30, 9);
            g.endFill();

            // Crisp top-down curved mouse cord tail
            g.lineStyle(1.6, 0x090d16, alpha * 0.88);
            g.moveTo(px, py + 14);
            g.lineTo(px + 2.5, py + 18);
            g.lineTo(px + 0.5, py + 22);
            g.lineTo(px + 3.0, py + 25);

            // Clean rounded mouse shell
            g.lineStyle(1.9, 0x090d16, alpha);
            g.beginFill(0xf8fafc, alpha * 0.96);
            g.drawRoundedRect(px - 10.5, py - 14.5, 21, 29, 9);
            g.endFill();

            // Lower grip soft shadow tint
            const palm = _acquirePoly();
            palm.push(
                px - 9.5, py + 1,
                px + 9.5, py + 1,
                px + 9.5, py + 7,
                px + 5.5, py + 13.5,
                px - 5.5, py + 13.5,
                px - 9.5, py + 7
            );
            g.lineStyle(0);
            g.beginFill(0xe2e8f0, alpha * 0.72);
            g.drawPolygon(palm);
            g.endFill();

            // Highlighted golden Left (LMB) or Right (RMB) Mouse Button quadrant
            const btnPoly = _acquirePoly();
            if (isRight) {
                btnPoly.push(
                    px + 0.5, py - 1.5,
                    px + 0.5, py - 13.5,
                    px + 5.5, py - 13.2,
                    px + 9.5, py - 7.5,
                    px + 9.5, py - 1.5
                );
            } else {
                btnPoly.push(
                    px - 9.5, py - 1.5,
                    px - 9.5, py - 7.5,
                    px - 5.5, py - 13.2,
                    px - 0.5, py - 13.5,
                    px - 0.5, py - 1.5
                );
            }
            g.beginFill(0xfacc15, alpha * 0.96);
            g.drawPolygon(btnPoly);
            g.endFill();

            // Dividing seams + scroll wheel pill
            g.lineStyle(1.5, 0x090d16, alpha);
            g.moveTo(px, py - 14.2); g.lineTo(px, py - 1.2);
            g.moveTo(px - 10.2, py - 1.2); g.lineTo(px + 10.2, py - 1.2);
            g.beginFill(0x334155, alpha);
            g.drawRoundedRect(px - 1.5, py - 10.5, 3.0, 5.8, 1.4);
            g.endFill();

            // Tiny crisp "LMB" / "RMB" badge glyph strip at bottom of mouse body
            g.lineStyle(1.4, 0x090d16, alpha * 0.92);
            if (isRight) {
                // R
                g.moveTo(px - 6.8, py + 9.2); g.lineTo(px - 6.8, py + 3.8); g.lineTo(px - 4.4, py + 3.8);
                g.lineTo(px - 3.8, py + 5.0); g.lineTo(px - 4.4, py + 6.4); g.lineTo(px - 6.8, py + 6.4);
                g.moveTo(px - 5.1, py + 6.4); g.lineTo(px - 3.7, py + 9.2);
            } else {
                // L
                g.moveTo(px - 6.8, py + 3.8); g.lineTo(px - 6.8, py + 9.2); g.lineTo(px - 4.0, py + 9.2);
            }
            // M
            g.moveTo(px - 2.4, py + 9.2); g.lineTo(px - 2.4, py + 3.8); g.lineTo(px - 0.4, py + 6.8);
            g.lineTo(px + 1.6, py + 3.8); g.lineTo(px + 1.6, py + 9.2);
            // B
            g.moveTo(px + 3.3, py + 9.2); g.lineTo(px + 3.3, py + 3.8); g.lineTo(px + 5.8, py + 3.8);
            g.lineTo(px + 6.5, py + 5.0); g.lineTo(px + 5.8, py + 6.3); g.lineTo(px + 3.3, py + 6.3);
            g.moveTo(px + 5.8, py + 6.3); g.lineTo(px + 6.6, py + 7.7); g.lineTo(px + 5.8, py + 9.2); g.lineTo(px + 3.3, py + 9.2);
        }
        g.lineStyle(0);
    }


    function renderPixiGrabbableItemShadows(g, camera, width, height) {
        if (!g) return;
        const list = _getItemsArray();
        if (!list || list.length === 0) {
            if (g._hasVectorContent && typeof g.clear === 'function') {
                g.clear();
                g._hasVectorContent = false;
            }
            return;
        }
        if (typeof g.clear === 'function') {
            g.clear();
        }
        g._hasVectorContent = true;
        const camX = (camera && camera.x !== undefined) ? camera.x : 0;
        const camY = (camera && camera.y !== undefined) ? camera.y : 0;
        const pad = 140;
        const vL = camX - pad, vR = camX + (width || 1920) + pad;
        const vT = camY - pad, vB = camY + (height || 1080) + pad;
        const gOpacity = (typeof globalShadowOpacity !== 'undefined' ? globalShadowOpacity : 0.45);

        g.lineStyle(0);
        for (let i = 0; i < list.length; i++) {
            const item = list[i];
            if (!item || item.isDead) continue;
            if (item.x < vL || item.x > vR || item.y < vT || item.y > vB) continue;
            // Exact dodgeball seabed contact shadow geometry & opacity curve
            const elev = (typeof item.getShadowElevation === 'function') ? item.getShadowElevation() : (item.elevation || 0);
            const depthVis = _readGrabbableFloorDepthVisuals(item);
            const r = item.radius || MINI_MINE_BASE_RADIUS;
            const shadOffX = 1.0 + 32.0 * elev;
            const shadOffY = 3.5 + 44.0 * elev;
            const radX = r * (1.02 + 0.38 * elev);
            const radY = r * (0.62 + 0.32 * elev);
            const shAlpha = Math.max(0.12, Math.min(0.58, 0.46 * (1.0 - 0.45 * elev) * (1.0 + 0.08 * depthVis.groundProgress) * (gOpacity / 0.45)));

            if (item.isShield) {
                const line = getShieldSegmentLine(item, _shieldLineScratch);
                const hLen = (item.state === 'held') ? Math.max(0, Number(item.handleExtension) || 0) : 0;
                if (hLen > 1.0) {
                    g.lineStyle(Math.max(4, (item.thickness || 12) * 0.48), 0x0f172a, shAlpha * 0.72);
                    g.moveTo(item.x - line.normalX * hLen + shadOffX, item.y - line.normalY * hLen + shadOffY);
                    g.lineTo(item.x + shadOffX, item.y + shadOffY);
                }
                g.lineStyle(Math.max(8, (item.thickness || 12) * 1.15), 0x0f172a, shAlpha * 0.85);
                g.moveTo(line.rootX + shadOffX, line.rootY + shadOffY);
                g.lineTo(line.tipX + shadOffX, line.tipY + shadOffY);
                g.lineStyle(0);
                continue;
            }

            if (item.isRubyWand && typeof renderPixiRubyWandShadow === 'function') {
                renderPixiRubyWandShadow(g, item, item.x + shadOffX, item.y + shadOffY, elev, shAlpha, 1.0 + 0.14 * elev);
                g.lineStyle(0);
                continue;
            }

            if (item.isWeapon || item.isTrident) {
                const line = getWeaponSegmentLine(item, _weaponLineScratch);
                const srx = line.rootX + shadOffX;
                const sry = line.rootY + shadOffY;
                const stx = line.tipX + shadOffX;
                const sty = line.tipY + shadOffY;
                g.lineStyle(item.isTrident ? Math.max(3.2, 4.4 * Math.min(1.42, item.levelScale || 1.0)) : Math.max(4.5, r * 0.85), 0x0f172a, shAlpha * 0.85);
                g.moveTo(srx, sry);
                g.lineTo(stx, sty);
                if (item.isTrident) {
                    const tSc = Math.min(1.42, item.levelScale || 1.0);
                    const tLen = line.length || 80;
                    const tnx = -line.dirY;
                    const tny = line.dirX;
                    const spreadS = 10.2 * tSc;
                    const colX = srx + line.dirX * (tLen * 0.713);
                    const colY = sry + line.dirY * (tLen * 0.713);
                    const forkBaseX = srx + line.dirX * (tLen * 0.79);
                    const forkBaseY = sry + line.dirY * (tLen * 0.79);
                    const forkTipX = srx + line.dirX * (tLen * 0.962);
                    const forkTipY = sry + line.dirY * (tLen * 0.962);
                    g.lineStyle(Math.max(2.8, 3.6 * tSc), 0x0f172a, shAlpha * 0.82);
                    g.moveTo(colX - tnx * (6.6 * tSc), colY - tny * (6.6 * tSc));
                    g.lineTo(colX + tnx * (6.6 * tSc), colY + tny * (6.6 * tSc));
                    g.moveTo(forkBaseX + tnx * spreadS, forkBaseY + tny * spreadS);
                    g.lineTo(forkTipX + tnx * spreadS, forkTipY + tny * spreadS);
                    g.moveTo(forkBaseX - tnx * spreadS, forkBaseY - tny * spreadS);
                    g.lineTo(forkTipX - tnx * spreadS, forkTipY - tny * spreadS);
                    g.moveTo(forkBaseX - tnx * spreadS, forkBaseY - tny * spreadS);
                    g.lineTo(forkBaseX + tnx * spreadS, forkBaseY + tny * spreadS);
                }
                g.lineStyle(0);
                g.beginFill(0x0f172a, shAlpha);
                if (item.isFlail) {
                    g.drawCircle(stx, sty, r * 0.95);
                } else if (item.isAxe) {
                    const hx = srx + line.dirX * (line.length * 0.855);
                    const hy = sry + line.dirY * (line.length * 0.855);
                    const hnx = -line.dirY;
                    const hny = line.dirX;
                    const lobeOff = Math.max(10.5, r * 1.15);
                    const lobeR = Math.max(8.5, r * 0.92);
                    g.drawCircle(hx + hnx * lobeOff, hy + hny * lobeOff, lobeR);
                    g.drawCircle(hx - hnx * lobeOff, hy - hny * lobeOff, lobeR);
                }
                g.endFill();
                continue;
            }

            g.beginFill(0x0f172a, shAlpha);
            if (typeof g.drawEllipse === 'function') {
                g.drawEllipse(item.x + shadOffX, item.y + shadOffY, radX, radY);
            } else {
                g.drawCircle(item.x + shadOffX, item.y + shadOffY, radX * 0.85);
            }
            if (item.prongs) {
                for (let p = 0; p < item.prongs.length; p++) {
                    const pr = item.prongs[p];
                    if (pr.isFace) continue;
                    const ang = item.angle + pr.angle;
                    const pLen = pr.baseLen * (1.0 - pr.recess * 0.65);
                    g.drawCircle(item.x + shadOffX + Math.cos(ang) * (r + pLen * 0.82), item.y + shadOffY + Math.sin(ang) * (r + pLen * 0.62), 2.8);
                }
            }
            g.endFill();
        }
    }


    function renderPixiGrabbableItems(g, camera, width, height, floorGOpt) {
        if (!g) return;
        const list = _getItemsArray();
        const floorG = floorGOpt || null;
        const hasRubyActive = (typeof rubyProjectiles !== 'undefined' && Array.isArray(rubyProjectiles) && rubyProjectiles.length > 0)
            || (typeof rubyFxList !== 'undefined' && Array.isArray(rubyFxList) && rubyFxList.length > 0);
        if (!list || list.length === 0) {
            if (floorG) {
                if (floorG._hasVectorContent && typeof floorG.clear === 'function') {
                    floorG.clear();
                    floorG._hasVectorContent = false;
                }
                if (floorG.filters !== null && floorG.filters !== undefined) {
                    floorG.filters = null;
                    floorG.filterArea = null;
                }
                floorG.visible = false;
            }
            if (!hasRubyActive) {
                if (g._hasVectorContent && typeof g.clear === 'function') {
                    g.clear();
                    g._hasVectorContent = false;
                }
                return;
            }
            if (typeof g.clear === 'function') g.clear();
            g._hasVectorContent = true;
            if (typeof renderPixiRubyProjectilesAndFX === 'function') {
                renderPixiRubyProjectilesAndFX(g, camera, width || 1920, height || 1080);
                g.lineStyle(0);
            }
            return;
        }
        if (typeof g.clear === 'function') {
            g.clear();
        }
        g._hasVectorContent = true;
        if (floorG) {
            if (typeof floorG.clear === 'function') floorG.clear();
            floorG._hasVectorContent = false;
        }
        _polyCursor = 0;

        const viewW = width || 1920;
        const viewH = height || 1080;
        const camX = (camera && camera.x !== undefined) ? camera.x : 0;
        const camY = (camera && camera.y !== undefined) ? camera.y : 0;
        const pad = 180;
        const vL = camX - pad, vR = camX + viewW + pad;
        const vT = camY - pad, vB = camY + viewH + pad;
        const inp = (typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null;
        const isGamepad = Boolean(inp && inp.activeDevice === 'gamepad');
        const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
        const DepthFilterCls = (typeof FloorDepthFilter === 'function')
            ? FloorDepthFilter
            : ((typeof globalThis !== 'undefined' && typeof globalThis.FloorDepthFilter === 'function') ? globalThis.FloorDepthFilter : null);
        const nowSec = (typeof performance !== 'undefined' && performance.now ? performance.now() * 0.001 : Date.now() * 0.001);
        const warpStrengthCfg = (typeof waterWarpStrength !== 'undefined') ? waterWarpStrength : 0.50;
        const warpSpeedCfg = (typeof waterWarpSpeed !== 'undefined') ? waterWarpSpeed : 1.0;
        const warpFreqCfg = (typeof waterWarpFrequency !== 'undefined') ? waterWarpFrequency : 1.0;
        const viewScale = _g._hasViewTransform ? _g._viewScale : 1.0;
        const viewX = _g._hasViewTransform ? _g._viewX : -camX;
        const viewY = _g._hasViewTransform ? _g._viewY : -camY;

        let fMinX = Infinity, fMinY = Infinity, fMaxX = -Infinity, fMaxY = -Infinity;
        let hasFloorItem = false;

        for (let i = 0; i < list.length; i++) {
            const item = list[i];
            if (!item || item.isDead) continue;
            if (item.x < vL || item.x > vR || item.y < vT || item.y > vB) continue;

            const depthVis = _readGrabbableFloorDepthVisuals(item);
            const elev = (typeof item.getElevation === 'function')
                ? item.getElevation()
                : ((typeof item.elevation === 'number') ? item.elevation : 0);
            const floorLayerThreshold = groundDepth * 0.96;
            const useFloorLayer = Boolean(floorG && !item.isCarried() && item.state !== 'stuck' && !item._fallActive && depthVis.floorDepth >= floorLayerThreshold);
            const targetG = useFloorLayer ? floorG : g;
            const shaderHandlesDarken = Boolean(useFloorLayer && DepthFilterCls && typeof DepthFilterCls.getSharedBucket === 'function');
            const dk = shaderHandlesDarken ? 1.0 : depthVis.darken;

            const renderScale = 1.0 + 0.14 * elev;
            const bobY = 0;
            const ix = item.x - 3.0 * elev;
            const iy = item.y - 7.0 * elev;
            const r = (item.radius || MINI_MINE_BASE_RADIUS) * renderScale;
            const glowAlpha = Math.max(0, Math.min(1, item.outlineAlpha || 0));
            const itemGlowAlpha = (item.state === 'idle_world') ? glowAlpha : 0.0;

            const isWep = Boolean(item.isWeapon || item.isTrident);
            const isShd = Boolean(item.isShield);
            if (useFloorLayer) {
                floorG._hasVectorContent = true;
                hasFloorItem = true;
                let wx1 = ix - (r + 22);
                let wy1 = iy - (r + 22);
                let wx2 = ix + (r + 22);
                let wy2 = iy + (r + 22);
                if (isWep || isShd) {
                    const wLine = isShd ? getShieldSegmentLine(item, _shieldLineScratch) : getWeaponSegmentLine(item, _weaponLineScratch);
                    const offX = -3.0 * elev;
                    const offY = -7.0 * elev;
                    const wPad = Math.max(r + 24, isShd ? 36 : (item.isAxe ? 42 : (item.isFlail ? r + 28 : 26)));
                    const lx1 = (wLine.rootX < wLine.tipX ? wLine.rootX : wLine.tipX) + offX - wPad;
                    const ly1 = (wLine.rootY < wLine.tipY ? wLine.rootY : wLine.tipY) + offY - wPad;
                    const lx2 = (wLine.rootX > wLine.tipX ? wLine.rootX : wLine.tipX) + offX + wPad;
                    const ly2 = (wLine.rootY > wLine.tipY ? wLine.rootY : wLine.tipY) + offY + wPad;
                    if (lx1 < wx1) wx1 = lx1;
                    if (ly1 < wy1) wy1 = ly1;
                    if (lx2 > wx2) wx2 = lx2;
                    if (ly2 > wy2) wy2 = ly2;
                } else if (item.isRubyWand) {
                    const wandPad = (item.worldLength || 48) * 0.65 * renderScale + 22;
                    wx1 = ix - wandPad;
                    wy1 = iy - wandPad;
                    wx2 = ix + wandPad;
                    wy2 = iy + wandPad;
                }
                const sx1 = wx1 * viewScale + viewX;
                const sy1 = wy1 * viewScale + viewY;
                const sx2 = wx2 * viewScale + viewX;
                const sy2 = wy2 * viewScale + viewY;
                if (sx1 < fMinX) fMinX = sx1;
                if (sy1 < fMinY) fMinY = sy1;
                if (sx2 > fMaxX) fMaxX = sx2;
                if (sy2 > fMaxY) fMaxY = sy2;
            }

            if (isShd) {
                _renderShieldItemPixi(targetG, item, ix, iy, elev, dk, renderScale, itemGlowAlpha);
                if (typeof targetG.lineStyle === 'function') targetG.lineStyle(0);
                if (item.state === 'idle_world' && item.promptAlpha > 0.02) {
                    _drawDiegeticPromptGraphic(g, ix, iy, isGamepad, item.promptAlpha, item.promptFlipperSide);
                }
                continue;
            }

            if (item.isRubyWand && typeof renderPixiRubyWandItem === 'function') {
                renderPixiRubyWandItem(targetG, item, ix, iy, elev, dk, renderScale, itemGlowAlpha);
                if (typeof targetG.lineStyle === 'function') targetG.lineStyle(0);
                if (item.state === 'idle_world' && item.promptAlpha > 0.02) {
                    _drawDiegeticPromptGraphic(g, ix, iy, isGamepad, item.promptAlpha, item.promptFlipperSide);
                }
                continue;
            }

            if (isWep) {
                _renderWeaponItemPixi(targetG, item, ix, iy, elev, dk, renderScale, itemGlowAlpha);
                if (typeof targetG.lineStyle === 'function') targetG.lineStyle(0);
                if (item.state === 'idle_world' && item.promptAlpha > 0.02) {
                    _drawDiegeticPromptGraphic(g, ix, iy, isGamepad, item.promptAlpha, item.promptFlipperSide);
                }
                continue;
            }

            if (item.isArmorClump) {
                _renderArmorClumpPixi(targetG, item, ix, iy, elev, dk, renderScale, itemGlowAlpha);
                if (typeof targetG.lineStyle === 'function') targetG.lineStyle(0);
                if (item.state === 'idle_world' && item.promptAlpha > 0.02) {
                    _drawDiegeticPromptGraphic(g, ix, iy, isGamepad, item.promptAlpha, item.promptFlipperSide);
                }
                continue;
            }

            // 1. Basic crisp white whole-silhouette outline when close (no glow, no halos, no motes)
            if (itemGlowAlpha > 0.02) {
                const outlineCol = 0xffffff;
                const pad = 2.8 * renderScale;
                if (item.chain && item.chain.nodes && item.chain.nodes.length >= 2) {
                    _drawInterlockingChainOutline(targetG, item.chain.nodes, bobY, outlineCol, itemGlowAlpha, 2.4 * renderScale);
                }
                targetG.lineStyle(0);
                targetG.beginFill(outlineCol, itemGlowAlpha);
                if (item.prongs) {
                    for (let pIdx = 0; pIdx < item.prongs.length; pIdx++) {
                        const pr = item.prongs[pIdx];
                        if (pr.isFace) continue;
                        const pAng = item.angle + pr.angle;
                        const curLen = pr.baseLen * renderScale * (1.0 - pr.recess * 0.65);
                        const cA = Math.cos(pAng), sA = Math.sin(pAng);
                        const nX = -sA, nY = cA;
                        const bx = ix + cA * (r - 2.5), by = iy + sA * (r - 2.5);
                        const tx = ix + cA * (r + curLen), ty = iy + sA * (r + curLen);
                        const gPoly = _acquirePoly();
                        gPoly.push(
                            bx + nX * 5.4, by + nY * 5.4,
                            tx + nX * 4.4, ty + nY * 4.4,
                            tx - nX * 4.4, ty - nY * 4.4,
                            bx - nX * 5.4, by - nY * 5.4
                        );
                        targetG.drawPolygon(gPoly);
                        targetG.drawCircle(bx + cA * 1.4, by + sA * 1.4, 5.8);
                        targetG.drawCircle(tx, ty, 4.8);
                    }
                }
                targetG.drawCircle(ix, iy, r + pad);
                targetG.endFill();
            }

            // 2b. Dodgeball-parity Motion Blur Afterimages & Curved Trail FX (fast throws + high-charge holds)
            if (item.state === 'projectile') {
                const spd = Math.sqrt((item.vx || 0) * (item.vx || 0) + (item.vy || 0) * (item.vy || 0));
                if (spd >= 420) {
                    const dirX = item.vx / spd;
                    const dirY = item.vy / spd;
                    const blurMulti = Math.min(1.45, Math.max(0.45, (spd - 750) / 1050));
                    for (let gi = 3; gi >= 0; gi--) {
                        const gScale = _ITEM_AFTERIMAGE_SCALES[gi];
                        const gx = ix - dirX * _ITEM_AFTERIMAGE_DISTS[gi] * blurMulti;
                        const gy = iy - dirY * _ITEM_AFTERIMAGE_DISTS[gi] * blurMulti;
                        const ga = _ITEM_AFTERIMAGE_ALPHAS[gi];
                        targetG.lineStyle(1.4, _darkenHex(0x090d16, dk), ga * 0.72);
                        targetG.beginFill(_darkenHex(0x6f7b89, dk), ga);
                        targetG.drawCircle(gx, gy, r * gScale);
                        targetG.endFill();
                    }
                }
            }
            if (item._trailActive && item._trailAge) {
                const head = item._trailHead || 0;
                const ages = item._trailAge;
                const xs = item._trailX;
                const ys = item._trailY;
                const offX = -3.0 * elev;
                const offY = -7.0 * elev;
                for (let k = _ITEM_HELD_TRAIL_SLOTS - 1; k >= 0; k--) {
                    const idx = (head - k + _ITEM_HELD_TRAIL_SLOTS) & 15;
                    const age = ages[idx];
                    if (age >= _ITEM_HELD_TRAIL_MAX_LIFE) continue;
                    const hx = xs[idx];
                    const hy = ys[idx];
                    if (Math.abs(hx - item.x) < 1.5 && Math.abs(hy - item.y) < 1.5) continue;
                    const life = 1.0 - age / _ITEM_HELD_TRAIL_MAX_LIFE;
                    const gScale = 0.56 + 0.42 * life;
                    targetG.lineStyle(1.2, _darkenHex(0x090d16, dk), 0.28 * life * life);
                    targetG.beginFill(_darkenHex(0x6f7b89, dk), 0.36 * life * life);
                    targetG.drawCircle(hx + offX, hy + offY, r * gScale);
                    targetG.endFill();
                }
            }

            // 3. Interlocking forged steel short chain (reusing naval/mine_render.js link style!)
            if (item.chain && item.chain.nodes && item.chain.nodes.length >= 2) {
                _drawInterlockingChain(targetG, item.chain.nodes, bobY);
            }

            // 4. Perimeter Contact Prongs (normal forged steel look even when armed/recessed!)
            if (item.prongs) {
                for (let pIdx = 0; pIdx < item.prongs.length; pIdx++) {
                    const pr = item.prongs[pIdx];
                    if (pr.isFace) continue;
                    const pAng = item.angle + pr.angle;
                    const curLen = pr.baseLen * renderScale * (1.0 - pr.recess * 0.65);
                    const cA = Math.cos(pAng), sA = Math.sin(pAng);
                    const nX = -sA, nY = cA;
                    const bx = ix + cA * (r - 2.5), by = iy + sA * (r - 2.5);
                    const tx = ix + cA * (r + curLen), ty = iy + sA * (r + curLen);

                    // Tapered steel shaft
                    const shaft = _acquirePoly();
                    shaft.push(
                        bx + nX * 3.4, by + nY * 3.4,
                        tx + nX * 2.4, ty + nY * 2.4,
                        tx - nX * 2.4, ty - nY * 2.4,
                        bx - nX * 3.4, by - nY * 3.4
                    );
                    targetG.lineStyle(1.6, _darkenHex(0x090d16, dk), 1.0);
                    targetG.beginFill(_darkenHex(0x5c6878, dk), 1.0);
                    targetG.drawPolygon(shaft);
                    targetG.endFill();

                    // Metallic specular streak down leading side of horn (faded on seabed just like dodgeball!)
                    targetG.lineStyle(1.0, _darkenHex(0xcbd5e1, dk), 0.80 * (1.0 - 0.55 * depthVis.depthRatio));
                    targetG.moveTo(bx + nX * 1.1, by + nY * 1.1);
                    targetG.lineTo(tx + nX * 0.8, ty + nY * 0.8);

                    // Flared collar ring seated on mine hull
                    targetG.lineStyle(1.3, _darkenHex(0x090d16, dk), 1.0);
                    targetG.beginFill(_darkenHex(0x475569, dk), 1.0);
                    targetG.drawCircle(bx + cA * 1.4, by + sA * 1.4, 3.8);
                    targetG.endFill();

                    // Armored rounded tip cap
                    targetG.lineStyle(1.3, _darkenHex(0x090d16, dk), 1.0);
                    targetG.beginFill(_darkenHex(0x7c8a9b, dk), 1.0);
                    targetG.drawCircle(tx, ty, 2.75);
                    targetG.endFill();
                }
            }

            // 5. Spherical Machined Steel Casing (always keeps normal steel look even when armed!)
            targetG.lineStyle(2.1, _darkenHex(0x090d16, dk), 1.0);
            targetG.beginFill(_darkenHex(0x6f7b89, dk), 1.0);
            targetG.drawCircle(ix, iy, r);
            targetG.endFill();

            // Lower-right volumetric shadow crescent (classic Tusks cel-shaded steel volume)
            targetG.lineStyle(0);
            targetG.beginFill(_darkenHex(0x45505e, dk), 0.72);
            targetG.drawCircle(ix + r * 0.16, iy + r * 0.18, r * 0.78);
            targetG.endFill();
            // Re-stamp upper-left lit dome over shadow offset for clean sharp terminator arc
            targetG.beginFill(_darkenHex(0x7f8c9b, dk), 0.94);
            targetG.drawCircle(ix - r * 0.09, iy - r * 0.10, r * 0.74);
            targetG.endFill();

            // Subtle riveted naval seam ring (echoes the game's big naval mine!)
            targetG.lineStyle(1.1, _darkenHex(0x334155, dk), 0.55);
            targetG.drawCircle(ix, iy, r * 0.68);
            targetG.lineStyle(0);
            targetG.beginFill(_darkenHex(0xcbd5e1, dk), 0.65 * (1.0 - 0.40 * depthVis.depthRatio));
            for (let rv = 0; rv < 6; rv++) {
                const rAng = item.angle + (rv / 6) * Math.PI * 2;
                targetG.drawCircle(ix + Math.cos(rAng) * (r * 0.68), iy + Math.sin(rAng) * (r * 0.68), 1.05);
            }
            targetG.endFill();

            // Crisp curved specular steel glint on top-left (fades by 65% on seabed matching dodgeballs!)
            targetG.beginFill(_darkenHex(0xe2e8f0, dk), 0.36 * (1.0 - 0.65 * depthVis.depthRatio));
            targetG.drawEllipse(ix - r * 0.30, iy - r * 0.32, r * 0.34, r * 0.20);
            targetG.endFill();

            // Subtle concave crater dents (matching the concept sketch!)
            const dentAng1 = item.angle - 1.95;
            const d1x = ix + Math.cos(dentAng1) * (r * 0.36);
            const d1y = iy + Math.sin(dentAng1) * (r * 0.36);
            targetG.lineStyle(1.0, _darkenHex(0x090d16, dk), 0.55);
            targetG.beginFill(_darkenHex(0x4b5563, dk), 0.65);
            targetG.drawCircle(d1x, d1y, 3.1);
            targetG.endFill();
            targetG.lineStyle(0);
            targetG.beginFill(_darkenHex(0xb6c2cf, dk), 0.38 * (1.0 - 0.55 * depthVis.depthRatio));
            targetG.drawCircle(d1x + 0.9, d1y + 0.9, 1.3);
            targetG.endFill();

            // 6. Foreshortened 3D Face Perspective Prongs (normal steel look even when armed/recessed!)
            if (item.prongs) {
                for (let pIdx = 0; pIdx < item.prongs.length; pIdx++) {
                    const pr = item.prongs[pIdx];
                    if (!pr.isFace) continue;
                    const pAng = item.angle + pr.angle;
                    const recScale = 1.0 - pr.recess * 0.55;
                    const cA = Math.cos(pAng), sA = Math.sin(pAng);
                    const baseR = r * 0.42;
                    const tipOffset = 3.2 * renderScale * recScale;
                    const bx = ix + cA * baseR, by = iy + sA * baseR;
                    const tx = bx + cA * tipOffset, ty = by + sA * tipOffset;

                    // Recessed dark socket ring
                    targetG.lineStyle(1.1, _darkenHex(0x090d16, dk), 0.95);
                    targetG.beginFill(_darkenHex(0x334155, dk), 1.0);
                    targetG.drawCircle(bx, by, 3.7);
                    targetG.endFill();

                    // Angled mini cylinder body
                    targetG.lineStyle(4.2, _darkenHex(0x090d16, dk), 1.0);
                    targetG.moveTo(bx, by); targetG.lineTo(tx, ty);
                    targetG.lineStyle(2.4, _darkenHex(0x5c6878, dk), 1.0);
                    targetG.moveTo(bx, by); targetG.lineTo(tx, ty);

                    // Rounded tip cap facing viewer
                    targetG.lineStyle(1.2, _darkenHex(0x090d16, dk), 1.0);
                    targetG.beginFill(_darkenHex(0x94a3b8, dk), 1.0);
                    targetG.drawCircle(tx, ty, 2.35 * recScale);
                    targetG.endFill();
                }
            }

            // 6b. Squid Ink Splotch & 1s Slide-Off Dissolve Animation (identical to whales!)
            if (item.inkSlot && item.inkSlot.active) {
                const slot = item.inkSlot;
                const dissolveP = (slot.holdTimer <= 0 && slot.dissolveTimer > 0)
                    ? Math.max(0, Math.min(1.0, slot.dissolveTimer / _ITEM_INK_DISSOLVE_DURATION))
                    : 0.0;
                const slideEase = dissolveP * dissolveP;
                const fadeAlpha = 1.0 - dissolveP * dissolveP * (3.0 - 2.0 * dissolveP);
                if (fadeAlpha > 0.01) {
                    const fx = Math.cos(item.angle || 0), fy = Math.sin(item.angle || 0);
                    const nx = -fy, ny = fx;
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
                    const spec = _ITEM_INK_VARIANTS[(slot.variant | 0) % _ITEM_INK_VARIANTS.length];

                    targetG.lineStyle(0);
                    targetG.beginFill(_darkenHex(0x2e1065, dk), 0.42 * fadeAlpha);
                    for (let li = 0; li < spec.length; li++) {
                        const lb = spec[li];
                        const la = lb[0] * cosR - (lb[1] * slideSign) * sinR;
                        const ll = lb[0] * sinR + (lb[1] * slideSign) * cosR;
                        const stretch = lb[3] ? (1.0 + slideEase * 0.7) : 1.0;
                        const shrink = lb[3] ? Math.max(0.05, satShrink) : mainShrink;
                        const px = ix + baseAx * stretch + fx * (la * r * baseScale) + nx * (ll * r * baseScale);
                        const py = iy + baseAy * stretch + fy * (la * r * baseScale) + ny * (ll * r * baseScale);
                        targetG.drawCircle(px, py, Math.max(0.8, lb[2] * r * baseScale * shrink * 1.12));
                    }
                    targetG.endFill();

                    targetG.beginFill(_darkenHex(0x060310, dk), 0.92 * fadeAlpha);
                    for (let li = 0; li < spec.length; li++) {
                        const lb = spec[li];
                        const la = lb[0] * cosR - (lb[1] * slideSign) * sinR;
                        const ll = lb[0] * sinR + (lb[1] * slideSign) * cosR;
                        const stretch = lb[3] ? (1.0 + slideEase * 0.7) : 1.0;
                        const shrink = lb[3] ? Math.max(0.05, satShrink) : mainShrink;
                        const px = ix + baseAx * stretch + fx * (la * r * baseScale) + nx * (ll * r * baseScale);
                        const py = iy + baseAy * stretch + fy * (la * r * baseScale) + ny * (ll * r * baseScale);
                        targetG.drawCircle(px, py, Math.max(0.6, lb[2] * r * baseScale * shrink));
                    }
                    targetG.endFill();

                    if (dissolveP > 0.04 && dissolveP < 0.94) {
                        const trailAlpha = fadeAlpha * 0.65 * Math.sin(dissolveP * Math.PI);
                        targetG.beginFill(_darkenHex(0x090514, dk), trailAlpha);
                        targetG.drawCircle(ix + baseAx * 0.45 - fx * (r * 0.35), iy + baseAy * 0.45 - fy * (r * 0.35), Math.max(1.0, r * 0.22 * (1.0 - dissolveP)));
                        targetG.drawCircle(ix + baseAx * 0.20 + nx * (slideSign * r * 0.22), iy + baseAy * 0.20 + ny * (slideSign * r * 0.22), Math.max(0.8, r * 0.15 * (1.0 - dissolveP)));
                        targetG.endFill();
                    }
                }
            }

            // 7. Crisp diegetic LMB/LT (left flipper) or RMB/RT (right flipper) prompt next to active grab candidate
            if (item.promptAlpha > 0.02) {
                _drawDiegeticPromptGraphic(g, ix, iy, isGamepad, item.promptAlpha, item.promptFlipperSide);
            }
        }
        g.lineStyle(0);
        if (typeof renderPixiRubyProjectilesAndFX === 'function') {
            renderPixiRubyProjectilesAndFX(g, camera, viewW, viewH);
            g.lineStyle(0);
        }
        if (floorG) {
            floorG.lineStyle(0);
            floorG.visible = hasFloorItem;
            if (hasFloorItem && DepthFilterCls && typeof DepthFilterCls.getSharedBucket === 'function' && typeof PIXI !== 'undefined' && PIXI.Rectangle) {
                const depthBucket = DepthFilterCls.getSharedBucket(groundDepth, nowSec, warpStrengthCfg, warpSpeedCfg, warpFreqCfg, viewW, viewH);
                if (depthBucket && depthBucket.filterArray) {
                    const rx = Math.max(0, Math.floor(fMinX));
                    const ry = Math.max(0, Math.floor(fMinY));
                    const rr = Math.min(viewW, Math.ceil(fMaxX));
                    const rb = Math.min(viewH, Math.ceil(fMaxY));
                    const rw = Math.max(16, rr - rx);
                    const rh = Math.max(16, rb - ry);
                    if (!_floorBoundsRect) _floorBoundsRect = new PIXI.Rectangle(rx, ry, rw, rh);
                    else {
                        _floorBoundsRect.x = rx;
                        _floorBoundsRect.y = ry;
                        _floorBoundsRect.width = rw;
                        _floorBoundsRect.height = rh;
                    }
                    floorG.filterArea = _floorBoundsRect;
                    floorG.filters = depthBucket.filterArray;
                } else if (floorG.filters !== null) {
                    floorG.filters = null;
                    floorG.filterArea = null;
                }
            } else if (floorG.filters !== null && floorG.filters !== undefined) {
                floorG.filters = null;
                floorG.filterArea = null;
            }
        }
    }


    // Public global exports
    root.renderPixiGrabbableItemShadows = renderPixiGrabbableItemShadows;
    root.renderPixiGrabbableItems = renderPixiGrabbableItems;

    return {
        renderPixiGrabbableItemShadows,
        renderPixiGrabbableItems
    };
}));
