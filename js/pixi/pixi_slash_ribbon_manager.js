/**
 * js/pixi/pixi_slash_ribbon_manager.js
 * Manages native WebGL tusk slash ribbon geometry, tusk motion trailing afterimages,
 * and Catmull-Rom spline interpolation with PIXI.BLEND_MODES.ADD.
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./pixi_utils'], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./pixi_utils'));
    } else {
        root.PixiSlashRibbonManager = factory(root.PixiUtils);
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

    function _catmull(p0, p1, p2, p3, u) {
        const u2 = u * u;
        const u3 = u2 * u;
        return 0.5 * (
            (2 * p1) +
            (-p0 + p2) * u +
            (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
            (-p0 + 3 * p1 - 3 * p2 + p3) * u3
        );
    }

    class PixiSlashRibbonManager {
        constructor(fxLayer, slashGraphics = null) {
            this.fxLayer = fxLayer;
            this.slashGraphics = slashGraphics || (typeof PIXI !== 'undefined' && PIXI.Graphics ? new PIXI.Graphics() : null);

            if (this.slashGraphics) {
                if (typeof PIXI !== 'undefined' && PIXI.BLEND_MODES) {
                    this.slashGraphics.blendMode = PIXI.BLEND_MODES.ADD;
                }
                if (this.fxLayer && this.slashGraphics.parent !== this.fxLayer) {
                    this.fxLayer.addChild(this.slashGraphics);
                }
            }

            // Zero-allocation scratch arrays & reusable slot pools for spline sampling
            this._slashSampleTips = [];
            this._slashSampleRoots = [];
            this._slashSampleSlips = [];
            this._slashSampleRazors = [];
            this._slashSampleAlphas = [];
            this._slashSampleT = [];
            this._tipPool = [];
            this._rootPool = [];
            this._slipPool = [];
            this._razorPool = [];
        }

        _pushSample(sIdx, tx, ty, rx, ry, sx, sy, zx, zy, alpha, t) {
            let pTip = this._tipPool[sIdx];
            if (!pTip) {
                pTip = { x: 0, y: 0 };
                this._tipPool[sIdx] = pTip;
                this._rootPool[sIdx] = { x: 0, y: 0 };
                this._slipPool[sIdx] = { x: 0, y: 0 };
                this._razorPool[sIdx] = { x: 0, y: 0 };
            }
            const pRoot = this._rootPool[sIdx];
            const pSlip = this._slipPool[sIdx];
            const pRazor = this._razorPool[sIdx];
            pTip.x = tx; pTip.y = ty;
            pRoot.x = rx; pRoot.y = ry;
            pSlip.x = sx; pSlip.y = sy;
            pRazor.x = zx; pRazor.y = zy;
            this._slashSampleTips.push(pTip);
            this._slashSampleRoots.push(pRoot);
            this._slashSampleSlips.push(pSlip);
            this._slashSampleRazors.push(pRazor);
            this._slashSampleAlphas.push(alpha);
            this._slashSampleT.push(t);
        }

        updateSlashRibbons(camera, width, height) {
            if (!this.slashGraphics) return;
            this.slashGraphics.clear();
            if (typeof tuskSlashRibbonEnabled !== 'undefined' && !tuskSlashRibbonEnabled) return;
            if (typeof entities === 'undefined' || !entities || entities.length === 0) return;

            const pad = 160;
            const viewL = camera.x - pad;
            const viewR = camera.x + width + pad;
            const viewT = camera.y - pad;
            const viewB = camera.y + height + pad;

            const maxWidthSlip = (typeof tuskSlashMaxWidth !== 'undefined' ? tuskSlashMaxWidth : 26);
            const maxWidthRazor = (typeof tuskSlashRazorWidth !== 'undefined' ? tuskSlashRazorWidth : 9);

            for (let e = 0; e < entities.length; e++) {
                const wh = entities[e];
                if (!wh || wh.isDead || !wh.slashHistory || wh.slashHistory.length < 3) continue;

                // Viewport culling
                if (wh.x < viewL || wh.x > viewR || wh.y < viewT || wh.y > viewB) continue;

                const history = wh.slashHistory;
                const numNodes = history.length;
                if (numNodes < 3) continue;

                // Subdivide segments with Catmull-Rom smoothing to eliminate polygonal kinks
                const subSteps = 2;
                const totalSamples = (numNodes - 1) * subSteps + 1;

                this._slashSampleTips.length = 0;
                this._slashSampleRoots.length = 0;
                this._slashSampleSlips.length = 0;
                this._slashSampleRazors.length = 0;
                this._slashSampleAlphas.length = 0;
                this._slashSampleT.length = 0;

                let sIdx = 0;
                for (let i = 0; i < numNodes - 1; i++) {
                    const p0 = history[Math.max(0, i - 1)];
                    const p1 = history[i];
                    const p2 = history[i + 1];
                    const p3 = history[Math.min(numNodes - 1, i + 2)];

                    const p0RootX = p0.rootX !== undefined ? p0.rootX : (p0.baseX * 2 - p0.tipX);
                    const p0RootY = p0.rootY !== undefined ? p0.rootY : (p0.baseY * 2 - p0.tipY);
                    const p1RootX = p1.rootX !== undefined ? p1.rootX : (p1.baseX * 2 - p1.tipX);
                    const p1RootY = p1.rootY !== undefined ? p1.rootY : (p1.baseY * 2 - p1.tipY);
                    const p2RootX = p2.rootX !== undefined ? p2.rootX : (p2.baseX * 2 - p2.tipX);
                    const p2RootY = p2.rootY !== undefined ? p2.rootY : (p2.baseY * 2 - p2.tipY);
                    const p3RootX = p3.rootX !== undefined ? p3.rootX : (p3.baseX * 2 - p3.tipX);
                    const p3RootY = p3.rootY !== undefined ? p3.rootY : (p3.baseY * 2 - p3.tipY);

                    for (let step = 0; step < subSteps; step++) {
                        const u = step / subSteps;
                        const t = sIdx / (totalSamples - 1);
                        // Skewed teardrop width profile: profile = sin(t^0.45 * PI)
                        const profile = Math.sin(Math.pow(t, 0.45) * Math.PI);

                        const tipX = _catmull(p0.tipX, p1.tipX, p2.tipX, p3.tipX, u);
                        const tipY = _catmull(p0.tipY, p1.tipY, p2.tipY, p3.tipY, u);
                        const rootX = _catmull(p0RootX, p1RootX, p2RootX, p3RootX, u);
                        const rootY = _catmull(p0RootY, p1RootY, p2RootY, p3RootY, u);
                        const baseX = _catmull(p0.baseX, p1.baseX, p2.baseX, p3.baseX, u);
                        const baseY = _catmull(p0.baseY, p1.baseY, p2.baseY, p3.baseY, u);

                        const vx = baseX - tipX;
                        const vy = baseY - tipY;
                        const dist = Math.hypot(vx, vy);
                        const nx = dist > 0.001 ? (vx / dist) : 0;
                        const ny = dist > 0.001 ? (vy / dist) : 0;

                        const widthSlip = maxWidthSlip * profile;
                        const widthRazor = maxWidthRazor * profile;

                        const alphaInterp = (1.0 - u) * (p1.alpha !== undefined ? p1.alpha : 1.0) + u * (p2.alpha !== undefined ? p2.alpha : 1.0);

                        this._pushSample(sIdx, tipX, tipY, rootX, rootY, tipX + nx * widthSlip, tipY + ny * widthSlip, tipX + nx * widthRazor, tipY + ny * widthRazor, alphaInterp, t);
                        sIdx++;
                    }
                }

                // Append terminal node (t = 1.0, oldest tail point)
                const lastNode = history[numNodes - 1];
                const lastRootX = lastNode.rootX !== undefined ? lastNode.rootX : (lastNode.baseX * 2 - lastNode.tipX);
                const lastRootY = lastNode.rootY !== undefined ? lastNode.rootY : (lastNode.baseY * 2 - lastNode.tipY);
                this._pushSample(sIdx, lastNode.tipX, lastNode.tipY, lastRootX, lastRootY, lastNode.tipX, lastNode.tipY, lastNode.tipX, lastNode.tipY, lastNode.alpha !== undefined ? lastNode.alpha : 1.0, 1.0);

                // Tusk afterimage FX removed completely as requested
                // Retains spline sampling for tests/telemetry without drawing ghost afterimages
            }
        }

        destroy() {
            if (this.slashGraphics) {
                this.slashGraphics.destroy({ children: true });
                this.slashGraphics = null;
            }
            this._slashSampleTips = [];
            this._slashSampleRoots = [];
            this._slashSampleSlips = [];
            this._slashSampleRazors = [];
            this._slashSampleAlphas = [];
            this._slashSampleT = [];
        }
    }

    return PixiSlashRibbonManager;
}));
