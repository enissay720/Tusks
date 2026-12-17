/**
 * js/pixi/pixi_cull_manager.js
 * High-performance 2D frustum and spatial-hash culling using pixi-cull.
 * Automatically toggles .visible on offscreen props, foliage, fauna, and ragdolls
 * to eliminate unnecessary GPU draw calls across the 3400px+ ocean arena.
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.PixiCullManager = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {

    class PixiCullManager {
        constructor(cellSize = 300) {
            this.cellSize = cellSize;
            this.cullInstance = null;
            this.registeredContainers = new Set();
            this.pad = 180;
            this._cullRect = (typeof PIXI !== 'undefined' && PIXI.Rectangle) ? new PIXI.Rectangle(0, 0, 1920, 1080) : null;

            this.initCull();
        }

        initCull() {
            const CullClass = (typeof Cull !== 'undefined' && Cull.SpatialHash)
                ? Cull.SpatialHash
                : ((typeof pixi_cull !== 'undefined' && pixi_cull.SpatialHash)
                    ? pixi_cull.SpatialHash
                    : null);

            if (CullClass) {
                try {
                    this.cullInstance = new CullClass({
                        xSize: this.cellSize,
                        ySize: this.cellSize
                    });
                } catch (e) {
                    this.cullInstance = null;
                }
            }
        }

        addContainer(container) {
            if (!container) return;
            this.registeredContainers.add(container);
            if (this.cullInstance && typeof this.cullInstance.addContainer === 'function') {
                try {
                    this.cullInstance.addContainer(container);
                } catch (e) {}
            }
        }

        removeContainer(container) {
            if (!container) return;
            this.registeredContainers.delete(container);
            if (this.cullInstance && typeof this.cullInstance.removeContainer === 'function') {
                try {
                    this.cullInstance.removeContainer(container);
                } catch (e) {}
            }
        }

        cull(camera, width, height) {
            if (!camera || (typeof cullingEnabled !== 'undefined' && !cullingEnabled)) {
                // If culling is explicitly disabled, ensure everything is visible
                for (const container of this.registeredContainers) {
                    if (container.children) {
                        for (let k = 0; k < container.children.length; k++) {
                            container.children[k].visible = true;
                        }
                    }
                }
                return;
            }

            const viewL = camera.x - this.pad;
            const viewR = camera.x + width + this.pad;
            const viewT = camera.y - this.pad;
            const viewB = camera.y + height + this.pad;
            const viewW = viewR - viewL;
            const viewH = viewB - viewT;

            if (this.cullInstance && typeof this.cullInstance.cull === 'function' && typeof PIXI !== 'undefined' && PIXI.Rectangle) {
                try {
                    if (!this._cullRect) this._cullRect = new PIXI.Rectangle(viewL, viewT, viewW, viewH);
                    else {
                        this._cullRect.x = viewL;
                        this._cullRect.y = viewT;
                        this._cullRect.width = viewW;
                        this._cullRect.height = viewH;
                    }
                    this.cullInstance.cull(this._cullRect);
                    return;
                } catch (e) {}
            }

            // High-speed fallback bounding box culling
            for (const container of this.registeredContainers) {
                if (!container || !container.children) continue;
                const children = container.children;
                for (let i = 0; i < children.length; i++) {
                    const child = children[i];
                    if (!child || child.preventCull === true) continue;
                    const cx = child.x || (child.position ? child.position.x : 0);
                    const cy = child.y || (child.position ? child.position.y : 0);
                    const cw = child.width || 64;
                    const ch = child.height || 64;

                    child.visible = (cx + cw >= viewL && cx <= viewR && cy + ch >= viewT && cy <= viewB);
                }
            }
        }

        destroy() {
            this.registeredContainers.clear();
            this.cullInstance = null;
        }
    }

    return PixiCullManager;
}));
