/**
 * js/pixi/pixi_whale_ghosts.js
 * Dash motion-blur trailing ghost polygons for PixiWhaleMeshRenderer.
 */
(function (root) {
    'use strict';
    const MAX_SPINE_NODES = 48;
    const hexToNumber = (root.PixiUtils && root.PixiUtils.hexToNumber) ? root.PixiUtils.hexToNumber : function (hexStr, defaultHex = 0x38bdf8) {
        if (!hexStr) return defaultHex;
        if (typeof hexStr === 'number') return hexStr;
        if (typeof hexStr === 'string' && hexStr.charCodeAt(0) === 35 && hexStr.length === 7) return parseInt(hexStr.substring(1), 16);
        return defaultHex;
    };
    function _normalizeAngle(a) {
        if (typeof normalizeAngle === 'function') return normalizeAngle(a);
        while (a > Math.PI) a -= Math.PI * 2;
        while (a < -Math.PI) a += Math.PI * 2;
        return a;
    }
    function attach(Cls) {
        class _GhostExt {
        /**
         * Traces a smooth seamless whale silhouette (cubic head + quadratic spine borders + optional crescent fluke)
         * onto a PIXI.Graphics instance without overlapping per-node circle artifacts.
         */
        _traceSmoothGhostPolygon(gfx, nodes, count, facingAngle, hasTail) {
            const leftBorder = this._leftBorder;
            const rightBorder = this._rightBorder;
            const tangents = this._tangents;

            if (count >= 2 && nodes[0].radius > nodes[1].radius) {
                nodes[0].radius = nodes[1].radius;
            }
            const spineHeadAngle = Math.atan2(nodes[0].y - nodes[1].y, nodes[0].x - nodes[1].x);
            const rawFacing = facingAngle !== undefined ? facingAngle : spineHeadAngle;
            const clampedDiff = Math.max(-0.38, Math.min(0.38, _normalizeAngle(rawFacing - spineHeadAngle)));
            const headFacing = spineHeadAngle + clampedDiff;

            for (let i = 0; i < count; i++) {
                let tx, ty;
                if (i === 0) {
                    tx = Math.cos(headFacing);
                    ty = Math.sin(headFacing);
                } else if (i === count - 1) {
                    tx = nodes[count - 2].x - nodes[count - 1].x;
                    ty = nodes[count - 2].y - nodes[count - 1].y;
                } else {
                    tx = nodes[i - 1].x - nodes[i + 1].x;
                    ty = nodes[i - 1].y - nodes[i + 1].y;
                }
                const len = Math.hypot(tx, ty) || 1;
                tangents[i].tx = tx / len;
                tangents[i].ty = ty / len;
            }
            if (count > 2) {
                tangents[1].tx = tangents[0].tx * 0.60 + tangents[1].tx * 0.40;
                tangents[1].ty = tangents[0].ty * 0.60 + tangents[1].ty * 0.40;
                const l1 = Math.hypot(tangents[1].tx, tangents[1].ty) || 1;
                tangents[1].tx /= l1;
                tangents[1].ty /= l1;
            }
            for (let i = 0; i < count; i++) {
                const curr = nodes[i];
                const t = tangents[i];
                const nx = -t.ty;
                const ny = t.tx;
                const r = curr.radius;
                leftBorder[i].x = curr.x + nx * r; leftBorder[i].y = curr.y + ny * r;
                leftBorder[i].nx = nx; leftBorder[i].ny = ny; leftBorder[i].tx = t.tx; leftBorder[i].ty = t.ty;
                rightBorder[i].x = curr.x - nx * r; rightBorder[i].y = curr.y - ny * r;
                rightBorder[i].nx = nx; rightBorder[i].ny = ny; rightBorder[i].tx = t.tx; rightBorder[i].ty = t.ty;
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

            const head = nodes[0];
            const r0 = head.radius;
            const t0 = tangents[0];
            const snoutDist = r0 * 0.92;
            const apexX = head.x + t0.tx * snoutDist;
            const apexY = head.y + t0.ty * snoutDist;
            const handleLen = snoutDist * 0.58;
            const apexSpread = r0 * 0.55;

            gfx.moveTo(rightBorder[0].x, rightBorder[0].y);
            gfx.bezierCurveTo(
                rightBorder[0].x + t0.tx * handleLen, rightBorder[0].y + t0.ty * handleLen,
                apexX - rightBorder[0].nx * apexSpread, apexY - rightBorder[0].ny * apexSpread,
                apexX, apexY
            );
            gfx.bezierCurveTo(
                apexX + leftBorder[0].nx * apexSpread, apexY + leftBorder[0].ny * apexSpread,
                leftBorder[0].x + t0.tx * handleLen, leftBorder[0].y + t0.ty * handleLen,
                leftBorder[0].x, leftBorder[0].y
            );
            for (let i = 1; i < count; i++) {
                const prev = leftBorder[i - 1];
                const curr = leftBorder[i];
                gfx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
            }
            gfx.lineTo(leftBorder[count - 1].x, leftBorder[count - 1].y);

            if (hasTail) {
                const tail = nodes[count - 1];
                const dir = leftBorder[count - 1];
                const spread = tail.radius * 2.75;
                const flukeDepth = tail.radius * 1.55;
                const notchX = tail.x - dir.tx * (flukeDepth * 0.44);
                const notchY = tail.y - dir.ty * (flukeDepth * 0.44);
                const lTipX = tail.x + dir.nx * spread - dir.tx * (flukeDepth * 0.72);
                const lTipY = tail.y + dir.ny * spread - dir.ty * (flukeDepth * 0.72);
                const rTipX = tail.x - dir.nx * spread - dir.tx * (flukeDepth * 0.72);
                const rTipY = tail.y - dir.ny * spread - dir.ty * (flukeDepth * 0.72);
                gfx.quadraticCurveTo(
                    tail.x + dir.nx * (spread * 0.38) - dir.tx * (flukeDepth * 0.12),
                    tail.y + dir.ny * (spread * 0.38) - dir.ty * (flukeDepth * 0.12),
                    lTipX, lTipY
                );
                gfx.bezierCurveTo(
                    tail.x + dir.nx * (spread * 0.75) - dir.tx * (flukeDepth * 1.18),
                    tail.y + dir.ny * (spread * 0.75) - dir.ty * (flukeDepth * 1.18),
                    tail.x + dir.nx * (spread * 0.24) - dir.tx * (flukeDepth * 0.58),
                    tail.y + dir.ny * (spread * 0.24) - dir.ty * (flukeDepth * 0.58),
                    notchX, notchY
                );
                gfx.bezierCurveTo(
                    tail.x - dir.nx * (spread * 0.24) - dir.tx * (flukeDepth * 0.58),
                    tail.y - dir.ny * (spread * 0.24) - dir.ty * (flukeDepth * 0.58),
                    tail.x - dir.nx * (spread * 0.75) - dir.tx * (flukeDepth * 1.18),
                    tail.y - dir.ny * (spread * 0.75) - dir.ty * (flukeDepth * 1.18),
                    rTipX, rTipY
                );
                gfx.quadraticCurveTo(
                    tail.x - dir.nx * (spread * 0.38) - dir.tx * (flukeDepth * 0.12),
                    tail.y - dir.ny * (spread * 0.38) - dir.ty * (flukeDepth * 0.12),
                    rightBorder[count - 1].x, rightBorder[count - 1].y
                );
            } else {
                gfx.lineTo(rightBorder[count - 1].x, rightBorder[count - 1].y);
            }

            for (let i = count - 2; i >= 0; i--) {
                const prev = rightBorder[i + 1];
                const curr = rightBorder[i];
                gfx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5);
            }
            gfx.lineTo(rightBorder[0].x, rightBorder[0].y);
            gfx.closePath();
        }

        /**
         * Renders smooth silhouette speed-blur ghosts for dashing whales and shadows (zero per-frame allocations).
         */
        drawDashBlurGhosts(blurG, blurShadowG, ent, blurMulti, finalShadX, finalShadY, shadAlpha) {
            if (!ent || !ent.nodes || ent.nodes.length < 2 || !blurG || blurMulti <= 0.04) return;
            const count = Math.min(MAX_SPINE_NODES, ent.nodes.length);
            const curSpeed = Math.hypot(ent.vx || 0, ent.vy || 0);
            const dirX = curSpeed > 0.1 ? (ent.vx / curSpeed) : Math.cos(ent.angle);
            const dirY = curSpeed > 0.1 ? (ent.vy / curSpeed) : Math.sin(ent.angle);
            const glowCol = this.resolveWhaleColor(ent);
            const hasTail = (ent.isHealing === 0 && !ent.hasPermanentStump);
            const ghostNodes = this._ghostNodes;
            const passDist = this._ghostPassDistances;
            const passAlphas = this._ghostPassAlphas;
            const tusk = (typeof ent.getTuskLine === 'function') ? ent.getTuskLine() : null;
            const tuskColHex = hexToNumber((typeof ent.getTuskColor === 'function') ? ent.getTuskColor() : '#ece3d4', 0xece3d4);

            const showTuskGhost = tusk && !tusk.isDummy && !(ent.isHarpoonWhale && (!ent.harpoon || !ent.harpoon.isDocked));
            blurG.lineStyle(0);
            for (let pass = 0; pass < 3; pass++) {
                const baseOffset = passDist[pass] * blurMulti;
                const gAlpha = Math.max(0.06, Math.min(0.60, passAlphas[pass] * blurMulti));
                for (let i = 0; i < count; i++) {
                    const n = ent.nodes[i];
                    const u = i / Math.max(1, count - 1);
                    const atten = Math.max(0.18, 1.0 - 0.82 * u);
                    const segOffset = baseOffset * atten;
                    ghostNodes[i].x = n.x - dirX * segOffset;
                    ghostNodes[i].y = n.y - dirY * segOffset;
                    ghostNodes[i].radius = n.radius * (1.0 + 0.05 * (pass + 1) * atten);
                }
                blurG.beginFill(glowCol, gAlpha);
                this._traceSmoothGhostPolygon(blurG, ghostNodes, count, ent.angle, hasTail);
                blurG.endFill();

                if (showTuskGhost) {
                    const cosA = Math.cos(ent.angle);
                    const sinA = Math.sin(ent.angle);
                    const pX = -sinA;
                    const pY = cosA;
                    const halfW = Math.max(1.2, (ent.baseWidth || 28) * 0.14);
                    const rX = tusk.rootX - dirX * baseOffset;
                    const rY = tusk.rootY - dirY * baseOffset;
                    const tX = tusk.tipX - dirX * baseOffset;
                    const tY = tusk.tipY - dirY * baseOffset;
                    blurG.beginFill(tuskColHex, Math.max(0.05, Math.min(0.50, gAlpha * 0.75)));
                    blurG.moveTo(rX - pX * halfW, rY - pY * halfW);
                    blurG.lineTo(tX, tY);
                    blurG.lineTo(rX + pX * halfW, rY + pY * halfW);
                    blurG.closePath();
                    blurG.endFill();
                }
            }

            // Lateral aerodynamic flank speed streaks
            const head = ent.nodes[0];
            const normX = -dirY;
            const normY = dirX;
            const flankSpan = head.radius * 0.90;
            const streakLen = (34 + (ent.baseWidth || 10) * 0.4) * blurMulti;
            const streakWidth = Math.max(2.0, head.radius * 0.24 * blurMulti);
            const streakAlpha = Math.max(0.08, Math.min(0.50, 0.42 * blurMulti));
            blurG.lineStyle(streakWidth, glowCol, streakAlpha);
            blurG.moveTo(head.x + normX * flankSpan, head.y + normY * flankSpan);
            blurG.lineTo(head.x + normX * flankSpan - dirX * streakLen, head.y + normY * flankSpan - dirY * streakLen);
            blurG.moveTo(head.x - normX * flankSpan, head.y - normY * flankSpan);
            blurG.lineTo(head.x - normX * flankSpan - dirX * streakLen, head.y - normY * flankSpan - dirY * streakLen);

            if (blurShadowG && (typeof dynamicShadowsEnabled === 'undefined' || dynamicShadowsEnabled)) {
                blurShadowG.lineStyle(0);
                for (let pass = 0; pass < 2; pass++) {
                    const sDist = this._shadowGhostDist[pass] * blurMulti;
                    const sAlpha = Math.max(0.04, shadAlpha * this._shadowGhostAlpha[pass] * blurMulti);
                    for (let i = 0; i < count; i++) {
                        const n = ent.nodes[i];
                        const u = i / Math.max(1, count - 1);
                        const atten = Math.max(0.2, 1.0 - 0.8 * u);
                        ghostNodes[i].x = n.x + finalShadX - dirX * (sDist * atten);
                        ghostNodes[i].y = n.y + finalShadY - dirY * (sDist * atten);
                        ghostNodes[i].radius = n.radius * (1.0 + 0.04 * (pass + 1) * atten);
                    }
                    blurShadowG.beginFill(0x031424, sAlpha);
                    this._traceSmoothGhostPolygon(blurShadowG, ghostNodes, count, ent.angle, hasTail);
                    blurShadowG.endFill();
                }
            }
        }
        }
        Cls.prototype._traceSmoothGhostPolygon = _GhostExt.prototype._traceSmoothGhostPolygon;
        Cls.prototype.drawDashBlurGhosts = _GhostExt.prototype.drawDashBlurGhosts;
    }
    if (typeof module === 'object' && module.exports) module.exports = attach;
    else if (root.PixiWhaleMeshRenderer) attach(root.PixiWhaleMeshRenderer);
    else root._attachPixiWhaleGhosts = attach;
}(typeof self !== 'undefined' ? self : this));
