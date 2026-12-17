/**
 * js/naval/mine_render.js
 * NavalMine seabed anchor & chain capsule PixiJS WebGL drawing routine.
 */
(function (root) {
    'use strict';
    const _capsulePoints = new Array(20);
    const _innerHolePoints = new Array(20);
    function attach(Cls) {
        class _MineRenderExt {
        // Native PixiJS WebGL Hardware Vector Rendering for Chain, Anchor & Shadows
        drawPixiChainAndAnchor(chainG, shadowG, globalShadowOpacity = 0.45) {
            if (this.isDead || !this.chainLinks || this.chainLinks.length === 0) return;

            const sunOffX = 14;
            const sunOffY = 22;

            // 1. Floor Shadows in shadowLayer
            if (shadowG) {
                // A. Anchor seabed grounding contact shadow
                shadowG.beginFill(0x0f172a, 0.45 * globalShadowOpacity);
                shadowG.drawRoundedRect(this.anchorX - 13 + 4, this.anchorY - 7 + 6, 26, 14, 3);
                shadowG.endFill();

                // B. Chain links floor shadows (interpolated elevation offset from anchor to mine)
                const count = this.chainLinkCount;
                for (let i = 0; i < count - 1; i++) {
                    const l1 = this.chainLinks[i];
                    const l2 = this.chainLinks[i + 1];
                    const t = (i + 0.5) / (count - 1);
                    const offX = 4 + (sunOffX - 4) * t;
                    const offY = 6 + (sunOffY - 6) * t;
                    const alpha = (0.24 + 0.16 * t) * globalShadowOpacity;

                    const midX = (l1.x + l2.x) * 0.5;
                    const midY = (l1.y + l2.y) * 0.5;
                    const dx = l2.x - l1.x;
                    const dy = l2.y - l1.y;
                    const segLen = Math.hypot(dx, dy) || 0.001;
                    const ux = dx / segLen;
                    const uy = dy / segLen;
                    const nx = -uy;
                    const ny = ux;

                    if (i % 2 === 0) {
                        const hL = Math.max(3.2, segLen * 0.38);
                        getCapsulePoints(midX + offX, midY + offY, ux, uy, nx, ny, hL, 4.2, _capsulePoints);
                        shadowG.beginFill(0x0f172a, alpha);
                        shadowG.drawPolygon(_capsulePoints);
                        shadowG.endFill();
                    } else {
                        const hL = Math.max(4.6, segLen * 0.54);
                        getCapsulePoints(midX + offX, midY + offY, ux, uy, nx, ny, hL, 2.4, _capsulePoints);
                        shadowG.beginFill(0x0f172a, alpha * 0.90);
                        shadowG.drawPolygon(_capsulePoints);
                        shadowG.endFill();
                    }
                }
            }

            // 2. Physical Seabed Anchor & Chain in whaleLayer (beneath whales)
            if (chainG) {
                // A. Heavy Cast-Iron Anchor Mooring Sinker
                // Base trapezoid
                const ax = this.anchorX;
                const ay = this.anchorY;
                const wHalfB = 13;
                const wHalfT = 9;
                const hHalf = 7;

                chainG.lineStyle(1.5, 0x090d16, 1.0);
                chainG.beginFill(0x1e293b, 1.0);
                chainG.drawPolygon([
                    ax - wHalfB, ay + hHalf,
                    ax + wHalfB, ay + hHalf,
                    ax + wHalfT, ay - hHalf,
                    ax - wHalfT, ay - hHalf
                ]);
                chainG.endFill();

                // Anchor top reinforcement plate & eyelet ring
                chainG.lineStyle(1.2, 0x090d16, 1.0);
                chainG.beginFill(0x334155, 1.0);
                chainG.drawRoundedRect(ax - 10, ay - hHalf - 2, 20, 4, 1.5);
                chainG.endFill();

                // Mooring shackle ring connecting directly to chain link 0
                chainG.lineStyle(2.2, 0x475569, 1.0);
                chainG.drawCircle(ax, ay - hHalf - 4, 5.0);
                chainG.lineStyle(0);

                // Anchor corner rivets
                chainG.beginFill(0x64748b, 0.9);
                chainG.drawCircle(ax - 8, ay + 2, 1.4);
                chainG.drawCircle(ax + 8, ay + 2, 1.4);
                chainG.endFill();

                // B. Interlocking Metallic Chain Links with Physics
                for (let i = 0; i < this.chainLinkCount - 1; i++) {
                    const l1 = this.chainLinks[i];
                    const l2 = this.chainLinks[i + 1];
                    const midX = (l1.x + l2.x) * 0.5;
                    const midY = (l1.y + l2.y) * 0.5;
                    const dx = l2.x - l1.x;
                    const dy = l2.y - l1.y;
                    const segLen = Math.hypot(dx, dy) || 0.001;
                    const ux = dx / segLen;
                    const uy = dy / segLen;
                    const nx = -uy;
                    const ny = ux;

                    if (i % 2 === 0) {
                        // FACE-ON LINK: Broad open forged steel oval ring
                        const hL_out = Math.max(3.2, segLen * 0.38);
                        const R_out = 4.2;
                        getCapsulePoints(midX, midY, ux, uy, nx, ny, hL_out, R_out, _capsulePoints);

                        // Outer forged steel ring
                        chainG.lineStyle(1.4, 0x090d16, 1.0);
                        chainG.beginFill(0x273449, 1.0);
                        chainG.drawPolygon(_capsulePoints);
                        chainG.endFill();

                        // Inner hollow eyelet cutout (water depth hole through which adjacent links thread)
                        const hL_in = Math.max(2.0, segLen * 0.24);
                        const R_in = 1.9;
                        getCapsulePoints(midX, midY, ux, uy, nx, ny, hL_in, R_in, _innerHolePoints);
                        chainG.lineStyle(1.0, 0x090d16, 0.95);
                        chainG.beginFill(0x080e18, 1.0);
                        chainG.drawPolygon(_innerHolePoints);
                        chainG.endFill();

                        // Top metallic specular glint along light-facing curved outer edge
                        chainG.lineStyle(1.0, 0x64748b, 0.85);
                        chainG.moveTo(midX - ux * hL_out + nx * 3.2, midY - uy * hL_out + ny * 3.2);
                        chainG.lineTo(midX + ux * hL_out + nx * 3.2, midY + uy * hL_out + ny * 3.2);
                    } else {
                        // EDGE-ON INTERLOCKING LINK: Forged cylindrical link bar threading directly through adjacent links
                        const hL = Math.max(4.6, segLen * 0.54);
                        const R = 2.4;
                        const c1x = midX - ux * hL;
                        const c1y = midY - uy * hL;
                        const c2x = midX + ux * hL;
                        const c2y = midY + uy * hL;

                        // Deep contact shadows where link loops through inner eyelets
                        chainG.lineStyle(0);
                        chainG.beginFill(0x04070e, 0.85);
                        chainG.drawCircle(c1x + ux * 1.5, c1y + uy * 1.5, 2.0);
                        chainG.drawCircle(c2x - ux * 1.5, c2y - uy * 1.5, 2.0);
                        chainG.endFill();

                        // Central interlocking bar
                        getCapsulePoints(midX, midY, ux, uy, nx, ny, hL, R, _capsulePoints);
                        chainG.lineStyle(1.4, 0x090d16, 1.0);
                        chainG.beginFill(0x3e5069, 1.0);
                        chainG.drawPolygon(_capsulePoints);
                        chainG.endFill();

                        // End wrap collars hooked tightly around the inside wire of adjacent links
                        chainG.lineStyle(1.2, 0x090d16, 1.0);
                        chainG.beginFill(0x475569, 1.0);
                        chainG.drawCircle(c1x + ux * 0.6, c1y + uy * 0.6, 2.7);
                        chainG.drawCircle(c2x - ux * 0.6, c2y - uy * 0.6, 2.7);
                        chainG.endFill();

                        // Specular spine highlight along the ridge
                        chainG.lineStyle(1.1, 0x94a3b8, 0.9);
                        chainG.moveTo(c1x + ux * 1.2, c1y + uy * 1.2);
                        chainG.lineTo(c2x - ux * 1.2, c2y - uy * 1.2);
                    }
                }
            }
        }
        }
        Cls.prototype.drawPixiChainAndAnchor = _MineRenderExt.prototype.drawPixiChainAndAnchor;
    }
    if (typeof module === 'object' && module.exports) module.exports = attach;
    else if (root.NavalMine) attach(root.NavalMine);
    else root._attachNavalMineRender = attach;
}(typeof self !== 'undefined' ? self : this));
