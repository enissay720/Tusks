/**
 * js/pixi/pixi_whale_geometry.js
 * Vertex-shaded tapered bezier whale mesh builder for PixiWhaleMeshRenderer.
 */
(function (root) {
    'use strict';
    const MAX_SPINE_NODES = 48;
    const MAX_VERTS = 1024;
    const MAX_INDICES = 4096;
    function _normalizeAngle(a) {
        if (typeof normalizeAngle === 'function') return normalizeAngle(a);
        while (a > Math.PI) a -= Math.PI * 2;
        while (a < -Math.PI) a += Math.PI * 2;
        return a;
    }
    const _gm = {
        dyn: null,
        pos: null,
        spine: null,
        uvs: null,
        spineT: null,
        idx: null,
        topoChanged: false,
        vCount: 0,
        iCount: 0,
        interleaved: true,
        aaPad: 0.55,
        fl: null,
        tailNode: null,
        lbLast: null,
        rbLast: null,
        dir: null
    };

    function _addVert(x, y, u, aa, latPx, capDistPx, tSpine) {
        let vc = _gm.vCount;
        if (vc >= MAX_VERTS) return vc - 1;
        if (_gm.interleaved) {
            const o = vc * 4;
            const d = _gm.dyn;
            d[o] = x;
            d[o + 1] = y;
            d[o + 2] = latPx;
            d[o + 3] = capDistPx;
        } else {
            const o = vc * 2;
            _gm.pos[o] = x;
            _gm.pos[o + 1] = y;
            _gm.spine[o] = latPx;
            _gm.spine[o + 1] = capDistPx;
        }
        if (_gm.topoChanged) {
            const uo = vc * 2;
            _gm.uvs[uo] = u;
            _gm.uvs[uo + 1] = aa;
            if (_gm.spineT) _gm.spineT[vc] = (tSpine !== undefined ? tSpine : 0.0);
        }
        _gm.vCount = vc + 1;
        return vc;
    }

    function _addTri(a, b, c) {
        const ic = _gm.iCount;
        if (ic + 3 > MAX_INDICES) return;
        if (_gm.topoChanged) {
            const idx = _gm.idx;
            idx[ic] = a;
            idx[ic + 1] = b;
            idx[ic + 2] = c;
        }
        _gm.iCount = ic + 3;
    }

    function _emitStation(lx, ly, cx, cy, rx, ry, prevBase, tSpine) {
        const aaPad = _gm.aaPad;
        let nlx = lx - cx, nly = ly - cy;
        const lLen = Math.sqrt(nlx * nlx + nly * nly) || 1;
        nlx /= lLen; nly /= lLen;
        let nrx = rx - cx, nry = ry - cy;
        const rLen = Math.sqrt(nrx * nrx + nry * nry) || 1;
        nrx /= rLen; nry /= rLen;

        const base = _gm.vCount;
        _addVert(lx + nlx * aaPad, ly + nly * aaPad, 0.0, 0.0, lLen + aaPad, 0.0, tSpine);
        _addVert(lx, ly, 0.0, 1.0, lLen, 0.0, tSpine);
        _addVert(cx, cy, 0.5, 1.0, 0.0, 0.0, tSpine);
        _addVert(rx, ry, 1.0, 1.0, -rLen, 0.0, tSpine);
        _addVert(rx + nrx * aaPad, ry + nry * aaPad, 1.0, 0.0, -(rLen + aaPad), 0.0, tSpine);

        if (prevBase >= 0) {
            for (let k = 0; k < 4; k++) {
                const a0 = prevBase + k;
                const a1 = prevBase + k + 1;
                const b0 = base + k;
                const b1 = base + k + 1;
                _addTri(a0, a1, b0);
                _addTri(a1, b1, b0);
            }
        }
        return base;
    }

    function _emitFlukeLobe(isLeft) {
        const fl = _gm.fl;
        const lbLast = _gm.lbLast;
        const rbLast = _gm.rbLast;
        const tailNode = _gm.tailNode;
        const dir = _gm.dir;
        const aaPad = _gm.aaPad;
        const FLUKE_STEPS = 8;

        const pLead0x = isLeft ? lbLast.x : rbLast.x;
        const pLead0y = isLeft ? lbLast.y : rbLast.y;
        const pLead1x = isLeft ? fl.leadCtrlLeftX : fl.leadCtrlRightX;
        const pLead1y = isLeft ? fl.leadCtrlLeftY : fl.leadCtrlRightY;
        const tipX = isLeft ? fl.leftTipX : fl.rightTipX;
        const tipY = isLeft ? fl.leftTipY : fl.rightTipY;
        const pTrail1x = isLeft ? fl.leftLobeCtrl2X : fl.rightLobeCtrl1X;
        const pTrail1y = isLeft ? fl.leftLobeCtrl2Y : fl.rightLobeCtrl1Y;
        const pTrail2x = isLeft ? fl.leftLobeCtrl1X : fl.rightLobeCtrl2X;
        const pTrail2y = isLeft ? fl.leftLobeCtrl1Y : fl.rightLobeCtrl2Y;

        let pLAA = -1, pL = -1, pT = -1, pTAA = -1;
        for (let s = 0; s <= FLUKE_STEPS; s++) {
            const t = s / FLUKE_STEPS;
            const it = 1 - t;
            const it2 = it * it, t2 = t * t;

            const lx = it2 * pLead0x + 2 * it * t * pLead1x + t2 * tipX;
            const ly = it2 * pLead0y + 2 * it * t * pLead1y + t2 * tipY;
            const ltx = 2 * it * (pLead1x - pLead0x) + 2 * t * (tipX - pLead1x);
            const lty = 2 * it * (pLead1y - pLead0y) + 2 * t * (tipY - pLead1y);

            const b0 = it2 * it, b1 = 3 * it2 * t, b2 = 3 * it * t2, b3 = t2 * t;
            const txPos = b0 * fl.notchX + b1 * pTrail1x + b2 * pTrail2x + b3 * tipX;
            const tyPos = b0 * fl.notchY + b1 * pTrail1y + b2 * pTrail2y + b3 * tipY;
            const ttx = 3 * it2 * (pTrail1x - fl.notchX) + 6 * it * t * (pTrail2x - pTrail1x) + 3 * t2 * (tipX - pTrail2x);
            const tty = 3 * it2 * (pTrail1y - fl.notchY) + 6 * it * t * (pTrail2y - pTrail1y) + 3 * t2 * (tipY - pTrail2y);

            const sepX = lx - txPos, sepY = ly - tyPos;
            let nLx = -lty, nLy = ltx;
            const nLLen = Math.sqrt(nLx * nLx + nLy * nLy) || 1;
            nLx /= nLLen; nLy /= nLLen;
            if (nLx * sepX + nLy * sepY < 0 || (s === FLUKE_STEPS)) {
                if (s === FLUKE_STEPS) {
                    nLx = dir.nx * (isLeft ? 1 : -1) - dir.tx * 0.5;
                    nLy = dir.ny * (isLeft ? 1 : -1) - dir.ty * 0.5;
                    const tipNLen = Math.sqrt(nLx * nLx + nLy * nLy) || 1;
                    nLx /= tipNLen; nLy /= tipNLen;
                } else {
                    nLx = -nLx; nLy = -nLy;
                }
            }

            let nTx = -tty, nTy = ttx;
            const nTLen = Math.sqrt(nTx * nTx + nTy * nTy) || 1;
            nTx /= nTLen; nTy /= nTLen;
            if (-nTx * sepX - nTy * sepY < 0 && s < FLUKE_STEPS) {
                nTx = -nTx; nTy = -nTy;
            } else if (s === FLUKE_STEPS) {
                nTx = -dir.tx; nTy = -dir.ty;
            }

            const uLead = isLeft ? 0.05 : 0.95;
            const uTrail = isLeft ? (0.48 * (1 - t) + 0.05 * t) : (0.52 * (1 - t) + 0.95 * t);

            const ldx = lx - tailNode.x, ldy = ly - tailNode.y;
            const lLat = ldx * dir.nx + ldy * dir.ny;
            const lCap = Math.max(0.0, -(ldx * dir.tx + ldy * dir.ty));
            const lax = lx + nLx * aaPad, lay = ly + nLy * aaPad;
            const ladx = lax - tailNode.x, lady = lay - tailNode.y;

            const tdx = txPos - tailNode.x, tdy = tyPos - tailNode.y;
            const tLat = tdx * dir.nx + tdy * dir.ny;
            const tCap = Math.max(0.0, -(tdx * dir.tx + tdy * dir.ty));
            const tax = txPos + nTx * aaPad, tay = tyPos + nTy * aaPad;
            const tadx = tax - tailNode.x, tady = tay - tailNode.y;

            const cLAA = _addVert(lax, lay, uLead, 0.0, ladx * dir.nx + lady * dir.ny, Math.max(0.0, -(ladx * dir.tx + lady * dir.ty)), 1.0);
            const cL = _addVert(lx, ly, uLead, 1.0, lLat, lCap, 1.0);
            const cT = _addVert(txPos, tyPos, uTrail, 1.0, tLat, tCap, 1.0);
            const cTAA = _addVert(tax, tay, uTrail, 0.0, tadx * dir.nx + tady * dir.ny, Math.max(0.0, -(tadx * dir.tx + tady * dir.ty)), 1.0);

            if (pL >= 0) {
                _addTri(pL, cL, pT);
                _addTri(cL, cT, pT);
                _addTri(pLAA, pL, cLAA);
                _addTri(cLAA, pL, cL);
                _addTri(pT, pTAA, cT);
                _addTri(cT, pTAA, cTAA);
            }
            pLAA = cLAA; pL = cL; pT = cT; pTAA = cTAA;
        }
    }

    function attach(Cls) {
        class _GeomExt {
        _buildWhaleMeshGeometry(ng, ent, ox, oy) {
            const nodes = ent.nodes;
            const count = Math.min(MAX_SPINE_NODES, nodes.length);
            const hasHead = (ent.hasHead !== undefined) ? Boolean(ent.hasHead) : true;
            const hasTail = (ent.hasTail !== undefined) ? Boolean(ent.hasTail) : (ent.isHealing === 0 && !ent.hasPermanentStump);
            const workNodes = this._workNodes;
            const leftBorder = this._leftBorder;
            const rightBorder = this._rightBorder;
            const tangents = this._tangents;

            for (let i = 0; i < count; i++) {
                workNodes[i].x = nodes[i].x - ox;
                workNodes[i].y = nodes[i].y - oy;
                workNodes[i].radius = nodes[i].radius;
            }
            if (hasHead && count >= 2 && workNodes[0].radius > workNodes[1].radius) {
                workNodes[0].radius = workNodes[1].radius;
            }

            const spineHeadAngle = Math.atan2(workNodes[0].y - workNodes[1].y, workNodes[0].x - workNodes[1].x);
            const rawFacing = ent.angle !== undefined ? ent.angle : spineHeadAngle;
            const clampedDiff = Math.max(-0.38, Math.min(0.38, _normalizeAngle(rawFacing - spineHeadAngle)));
            const headFacing = hasHead ? (spineHeadAngle + clampedDiff) : spineHeadAngle;

            for (let i = 0; i < count; i++) {
                let tx, ty;
                if (i === 0) {
                    tx = Math.cos(headFacing);
                    ty = Math.sin(headFacing);
                } else if (i === count - 1) {
                    tx = workNodes[count - 2].x - workNodes[count - 1].x;
                    ty = workNodes[count - 2].y - workNodes[count - 1].y;
                } else {
                    tx = workNodes[i - 1].x - workNodes[i + 1].x;
                    ty = workNodes[i - 1].y - workNodes[i + 1].y;
                }
                const len = Math.sqrt(tx * tx + ty * ty) || 1;
                tangents[i].tx = tx / len;
                tangents[i].ty = ty / len;
            }

            if (hasHead && count > 2) {
                tangents[1].tx = tangents[0].tx * 0.60 + tangents[1].tx * 0.40;
                tangents[1].ty = tangents[0].ty * 0.60 + tangents[1].ty * 0.40;
                const l1 = Math.hypot(tangents[1].tx, tangents[1].ty) || 1;
                tangents[1].tx /= l1;
                tangents[1].ty /= l1;
            }

            for (let i = 0; i < count; i++) {
                const curr = workNodes[i];
                const t = tangents[i];
                const nx = -t.ty;
                const ny = t.tx;
                const r = curr.radius;
                const lb = leftBorder[i];
                lb.x = curr.x + nx * r;
                lb.y = curr.y + ny * r;
                lb.nx = nx; lb.ny = ny; lb.tx = t.tx; lb.ty = t.ty;
                const rb = rightBorder[i];
                rb.x = curr.x - nx * r;
                rb.y = curr.y - ny * r;
                rb.nx = nx; rb.ny = ny; rb.tx = t.tx; rb.ty = t.ty;
            }

            for (let i = 1; i < count; i++) {
                const tPrev = tangents[i - 1];
                const lDx = leftBorder[i].x - leftBorder[i - 1].x;
                const lDy = leftBorder[i].y - leftBorder[i - 1].y;
                if (lDx * (-tPrev.tx) + lDy * (-tPrev.ty) < 2.0) {
                    leftBorder[i].x = (leftBorder[i].x + leftBorder[i - 1].x) * 0.5 - tPrev.tx * 2.5;
                    leftBorder[i].y = (leftBorder[i].y + leftBorder[i - 1].y) * 0.5 - tPrev.ty * 2.5;
                }
                const rDx = rightBorder[i].x - rightBorder[i - 1].x;
                const rDy = rightBorder[i].y - rightBorder[i - 1].y;
                if (rDx * (-tPrev.tx) + rDy * (-tPrev.ty) < 2.0) {
                    rightBorder[i].x = (rightBorder[i].x + rightBorder[i - 1].x) * 0.5 - tPrev.tx * 2.5;
                    rightBorder[i].y = (rightBorder[i].y + rightBorder[i - 1].y) * 0.5 - tPrev.ty * 2.5;
                }
            }

            const topoChanged = (ng._lastTopoCount !== count || ng._lastTopoHead !== hasHead || ng._lastTopoTail !== hasTail);
            _gm.interleaved = Boolean(ng.dynArray && ng.dynBuffer);
            _gm.dyn = ng.dynArray;
            _gm.pos = ng.posArray;
            _gm.spine = ng.spineArray;
            _gm.uvs = ng.uvArray;
            _gm.spineT = ng.spineTArray;
            _gm.idx = ng.idxArray;
            _gm.topoChanged = topoChanged;
            _gm.vCount = 0;
            _gm.iCount = 0;
            const aaPad = _gm.aaPad;

            // --- 1. Spine Ribbon (exact quadratic midpoint trace matching drawNarwhalSilhouette) ---
            const denomSpine = Math.max(1, count - 1);
            let prevStation = _emitStation(
                leftBorder[0].x, leftBorder[0].y,
                workNodes[0].x, workNodes[0].y,
                rightBorder[0].x, rightBorder[0].y,
                -1, 0.0
            );

            // Segment 1 midpoint
            prevStation = _emitStation(
                (leftBorder[0].x + leftBorder[1].x) * 0.5, (leftBorder[0].y + leftBorder[1].y) * 0.5,
                (workNodes[0].x + workNodes[1].x) * 0.5, (workNodes[0].y + workNodes[1].y) * 0.5,
                (rightBorder[0].x + rightBorder[1].x) * 0.5, (rightBorder[0].y + rightBorder[1].y) * 0.5,
                prevStation, 0.5 / denomSpine
            );

            for (let i = 2; i < count; i++) {
                const l0x = (leftBorder[i - 2].x + leftBorder[i - 1].x) * 0.5;
                const l0y = (leftBorder[i - 2].y + leftBorder[i - 1].y) * 0.5;
                const l1x = leftBorder[i - 1].x, l1y = leftBorder[i - 1].y;
                const l2x = (leftBorder[i - 1].x + leftBorder[i].x) * 0.5;
                const l2y = (leftBorder[i - 1].y + leftBorder[i].y) * 0.5;

                const c0x = (workNodes[i - 2].x + workNodes[i - 1].x) * 0.5;
                const c0y = (workNodes[i - 2].y + workNodes[i - 1].y) * 0.5;
                const c1x = workNodes[i - 1].x, c1y = workNodes[i - 1].y;
                const c2x = (workNodes[i - 1].x + workNodes[i].x) * 0.5;
                const c2y = (workNodes[i - 1].y + workNodes[i].y) * 0.5;

                const r0x = (rightBorder[i - 2].x + rightBorder[i - 1].x) * 0.5;
                const r0y = (rightBorder[i - 2].y + rightBorder[i - 1].y) * 0.5;
                const r1x = rightBorder[i - 1].x, r1y = rightBorder[i - 1].y;
                const r2x = (rightBorder[i - 1].x + rightBorder[i].x) * 0.5;
                const r2y = (rightBorder[i - 1].y + rightBorder[i].y) * 0.5;

                // Evaluate t = 0.5 along quadratic curve
                prevStation = _emitStation(
                    0.25 * l0x + 0.5 * l1x + 0.25 * l2x, 0.25 * l0y + 0.5 * l1y + 0.25 * l2y,
                    0.25 * c0x + 0.5 * c1x + 0.25 * c2x, 0.25 * c0y + 0.5 * c1y + 0.25 * c2y,
                    0.25 * r0x + 0.5 * r1x + 0.25 * r2x, 0.25 * r0y + 0.5 * r1y + 0.25 * r2y,
                    prevStation, (i - 1.0) / denomSpine
                );
                // Evaluate t = 1.0 (midpoint L[i-1]..L[i])
                prevStation = _emitStation(l2x, l2y, c2x, c2y, r2x, r2y, prevStation, (i - 0.5) / denomSpine);
            }

            // Final tail segment endpoint
            const tailNode = workNodes[count - 1];
            const lbLast = leftBorder[count - 1];
            const rbLast = rightBorder[count - 1];
            _emitStation(lbLast.x, lbLast.y, tailNode.x, tailNode.y, rbLast.x, rbLast.y, prevStation, 1.0);

            // --- 2. Rounded Cubic Bezier Head Dome (when hasHead) or Flat Severed Cut Cap ---
            if (hasHead) {
                const head = workNodes[0];
                const r0 = head.radius;
                const t0 = tangents[0];
                const hNormX = -t0.ty;
                const hNormY = t0.tx;
                const snoutDist = r0 * 0.92;
                const apexX = head.x + t0.tx * snoutDist;
                const apexY = head.y + t0.ty * snoutDist;
                const handleLen = snoutDist * 0.58;
                const apexSpread = r0 * 0.55;

                const hCenterIdx = _addVert(head.x, head.y, 0.5, 1.0, 0.0, 0.0);
                const HEAD_STEPS = 8;

                // Ventral arc: rightBorder[0] (u=1) -> apex (u=0.5)
                const vP0x = rightBorder[0].x, vP0y = rightBorder[0].y;
                const vP1x = vP0x + t0.tx * handleLen, vP1y = vP0y + t0.ty * handleLen;
                const vP2x = apexX - rightBorder[0].nx * apexSpread, vP2y = apexY - rightBorder[0].ny * apexSpread;

                // Dorsal arc: apex (u=0.5) -> leftBorder[0] (u=0)
                const dP1x = apexX + leftBorder[0].nx * apexSpread, dP1y = apexY + leftBorder[0].ny * apexSpread;
                const dP3x = leftBorder[0].x, dP3y = leftBorder[0].y;
                const dP2x = dP3x + t0.tx * handleLen, dP2y = dP3y + t0.ty * handleLen;

                let prevRim = -1;
                let prevRimAA = -1;
                for (let s = 0; s <= HEAD_STEPS * 2; s++) {
                    let px, py, uVal;
                    if (s <= HEAD_STEPS) {
                        const t = s / HEAD_STEPS;
                        const it = 1 - t;
                        const it2 = it * it, t2 = t * t;
                        const b0 = it2 * it, b1 = 3 * it2 * t, b2 = 3 * it * t2, b3 = t2 * t;
                        px = b0 * vP0x + b1 * vP1x + b2 * vP2x + b3 * apexX;
                        py = b0 * vP0y + b1 * vP1y + b2 * vP2y + b3 * apexY;
                        uVal = 1.0 - 0.5 * t;
                    } else {
                        const t = (s - HEAD_STEPS) / HEAD_STEPS;
                        const it = 1 - t;
                        const it2 = it * it, t2 = t * t;
                        const b0 = it2 * it, b1 = 3 * it2 * t, b2 = 3 * it * t2, b3 = t2 * t;
                        px = b0 * apexX + b1 * dP1x + b2 * dP2x + b3 * dP3x;
                        py = b0 * apexY + b1 * dP1y + b2 * dP2y + b3 * dP3y;
                        uVal = 0.5 - 0.5 * t;
                    }
                    const dx = px - head.x, dy = py - head.y;
                    const dLen = Math.sqrt(dx * dx + dy * dy) || 1;
                    const nx = dx / dLen, ny = dy / dLen;
                    const latPx = dx * hNormX + dy * hNormY;
                    const capPx = Math.max(0.0, dx * t0.tx + dy * t0.ty);
                    const ax = px + nx * aaPad, ay = py + ny * aaPad;
                    const adx = ax - head.x, ady = ay - head.y;
                    const aLatPx = adx * hNormX + ady * hNormY;
                    const aCapPx = Math.max(0.0, adx * t0.tx + ady * t0.ty);

                    const curRim = _addVert(px, py, uVal, 1.0, latPx, capPx);
                    const curRimAA = _addVert(ax, ay, uVal, 0.0, aLatPx, aCapPx);
                    if (prevRim >= 0) {
                        _addTri(hCenterIdx, prevRim, curRim);
                        _addTri(prevRim, prevRimAA, curRim);
                        _addTri(curRim, prevRimAA, curRimAA);
                    }
                    prevRim = curRim;
                    prevRimAA = curRimAA;
                }
            } else {
                const t0 = tangents[0];
                const lb0 = leftBorder[0], rb0 = rightBorder[0];
                const c0 = workNodes[0];
                const lDist = Math.sqrt((lb0.x - c0.x) * (lb0.x - c0.x) + (lb0.y - c0.y) * (lb0.y - c0.y));
                const rDist = Math.sqrt((rb0.x - c0.x) * (rb0.x - c0.x) + (rb0.y - c0.y) * (rb0.y - c0.y));
                const vL = _addVert(lb0.x, lb0.y, 0.0, 1.0, lDist, 0.0, 0.0);
                const vC = _addVert(c0.x, c0.y, 0.5, 1.0, 0.0, 0.0, 0.0);
                const vR = _addVert(rb0.x, rb0.y, 1.0, 1.0, -rDist, 0.0, 0.0);
                const vLAA = _addVert(lb0.x + t0.tx * aaPad, lb0.y + t0.ty * aaPad, 0.0, 0.0, lDist, aaPad, 0.0);
                const vRAA = _addVert(rb0.x + t0.tx * aaPad, rb0.y + t0.ty * aaPad, 1.0, 0.0, -rDist, aaPad, 0.0);
                _addTri(vL, vLAA, vC);
                _addTri(vC, vLAA, vRAA);
                _addTri(vC, vRAA, vR);
            }

            // --- 3. Smooth Crescent Tail Fluke (when hasTail) ---
            if (hasTail) {
                const fl = this._silFluke;
                const spread = tailNode.radius * 2.75;
                const flukeDepth = tailNode.radius * 1.55;
                const dir = lbLast;

                fl.leftTipX = tailNode.x + dir.nx * spread - dir.tx * (flukeDepth * 0.72);
                fl.leftTipY = tailNode.y + dir.ny * spread - dir.ty * (flukeDepth * 0.72);
                fl.leadCtrlLeftX = tailNode.x + dir.nx * (spread * 0.38) - dir.tx * (flukeDepth * 0.12);
                fl.leadCtrlLeftY = tailNode.y + dir.ny * (spread * 0.38) - dir.ty * (flukeDepth * 0.12);
                fl.leftLobeCtrl1X = tailNode.x + dir.nx * (spread * 0.75) - dir.tx * (flukeDepth * 1.18);
                fl.leftLobeCtrl1Y = tailNode.y + dir.ny * (spread * 0.75) - dir.ty * (flukeDepth * 1.18);
                fl.leftLobeCtrl2X = tailNode.x + dir.nx * (spread * 0.24) - dir.tx * (flukeDepth * 0.58);
                fl.leftLobeCtrl2Y = tailNode.y + dir.ny * (spread * 0.24) - dir.ty * (flukeDepth * 0.58);
                fl.notchX = tailNode.x - dir.tx * (flukeDepth * 0.44);
                fl.notchY = tailNode.y - dir.ty * (flukeDepth * 0.44);
                fl.rightLobeCtrl1X = tailNode.x - dir.nx * (spread * 0.24) - dir.tx * (flukeDepth * 0.58);
                fl.rightLobeCtrl1Y = tailNode.y - dir.ny * (spread * 0.24) - dir.ty * (flukeDepth * 0.58);
                fl.rightLobeCtrl2X = tailNode.x - dir.nx * (spread * 0.75) - dir.tx * (flukeDepth * 1.18);
                fl.rightLobeCtrl2Y = tailNode.y - dir.ny * (spread * 0.75) - dir.ty * (flukeDepth * 1.18);
                fl.rightTipX = tailNode.x - dir.nx * spread - dir.tx * (flukeDepth * 0.72);
                fl.rightTipY = tailNode.y - dir.ny * spread - dir.ty * (flukeDepth * 0.72);
                fl.leadCtrlRightX = tailNode.x - dir.nx * (spread * 0.38) - dir.tx * (flukeDepth * 0.12);
                fl.leadCtrlRightY = tailNode.y - dir.ny * (spread * 0.38) - dir.ty * (flukeDepth * 0.12);

                const lTailDist = Math.sqrt((lbLast.x - tailNode.x) * (lbLast.x - tailNode.x) + (lbLast.y - tailNode.y) * (lbLast.y - tailNode.y));
                const rTailDist = Math.sqrt((rbLast.x - tailNode.x) * (rbLast.x - tailNode.x) + (rbLast.y - tailNode.y) * (rbLast.y - tailNode.y));
                const notchDx = fl.notchX - tailNode.x, notchDy = fl.notchY - tailNode.y;
                const notchCap = Math.max(0.0, -(notchDx * dir.tx + notchDy * dir.ty));
                const brL = _addVert(lbLast.x, lbLast.y, 0.0, 1.0, lTailDist, 0.0, 1.0);
                const brC = _addVert(tailNode.x, tailNode.y, 0.5, 1.0, 0.0, 0.0, 1.0);
                const brR = _addVert(rbLast.x, rbLast.y, 1.0, 1.0, -rTailDist, 0.0, 1.0);
                const brN = _addVert(fl.notchX, fl.notchY, 0.5, 1.0, 0.0, notchCap, 1.0);
                _addTri(brL, brC, brN);
                _addTri(brC, brR, brN);

                _gm.fl = fl;
                _gm.tailNode = tailNode;
                _gm.lbLast = lbLast;
                _gm.rbLast = rbLast;
                _gm.dir = dir;
                _emitFlukeLobe(true);
                _emitFlukeLobe(false);
            }

            ng._lastVCount = _gm.vCount;
            ng._lastICount = _gm.iCount;
            if (_gm.interleaved) {
                ng.dynBuffer.update();
            } else {
                ng.posBuffer.update();
                ng.spineBuffer.update();
            }
            if (topoChanged) {
                ng.uvBuffer.update();
                if (ng.spineTBuffer) ng.spineTBuffer.update();
                ng.idxBuffer.update();
                ng._lastTopoCount = count;
                ng._lastTopoHead = hasHead;
                ng._lastTopoTail = hasTail;
            }
            ng.mesh.size = _gm.iCount;
            ng.mesh.start = 0;
            if (ng.shadMesh) {
                ng.shadMesh.size = _gm.iCount;
                ng.shadMesh.start = 0;
            }
        }

        /**
         * Computes live status-aware entity color matching Narwhal.prototype.draw (protection flash, spawn/hit invuln flash).
         */
        }
        Cls.prototype._buildWhaleMeshGeometry = _GeomExt.prototype._buildWhaleMeshGeometry;
    }
    if (typeof module === 'object' && module.exports) module.exports = attach;
    else if (root.PixiWhaleMeshRenderer) attach(root.PixiWhaleMeshRenderer);
    else root._attachPixiWhaleGeometry = attach;
}(typeof self !== 'undefined' ? self : this));
