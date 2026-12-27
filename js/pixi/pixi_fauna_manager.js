/**
 * js/pixi/pixi_fauna_manager.js
 * Manages realistic anatomical tropical fish hydrodynamics and mechanical 2-segment IK physics crabs.
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./pixi_utils', './pixi_squid_renderer'], factory);
    } else if (typeof module === 'object' && module.exports) {
        let squidRenderer = null;
        try { squidRenderer = require('./pixi_squid_renderer'); } catch (e) {}
        module.exports = factory(require('./pixi_utils'), squidRenderer);
    } else {
        root.PixiFaunaManager = factory(root.PixiUtils, root.PixiSquidRenderer);
    }
}(typeof self !== 'undefined' ? self : this, function (PixiUtils, PixiSquidRenderer) {
    const hexToNumber = (PixiUtils && PixiUtils.hexToNumber) ? PixiUtils.hexToNumber : function (hexStr, defaultHex = 0xffffff) {
        if (!hexStr) return defaultHex;
        if (typeof hexStr === 'number') return hexStr;
        if (typeof hexStr === 'string' && hexStr.charCodeAt(0) === 35 && hexStr.length === 7) {
            return parseInt(hexStr.substring(1), 16);
        }
        return defaultHex;
    };

    class PixiFaunaManager {
        constructor(faunaGraphics, dpr = 1) {
            this.faunaGraphics = faunaGraphics;
            this.dpr = dpr;
            this._leftFlank = [];
            this._rightFlank = [];
            this.faunaContainer = null;
            this._sharedTextures = null;
            this._crabPool = [];
            this._fishPool = [];
            this._squidRenderer = null;
            const SquidRendererCls = PixiSquidRenderer || (typeof globalThis !== 'undefined' ? globalThis.PixiSquidRenderer : null);
            if (SquidRendererCls) {
                this._squidRenderer = new SquidRendererCls(null);
            }
        }

        setDpr(dpr) {
            this.dpr = dpr;
        }

        _ensureFaunaSprites() {
            if (typeof PIXI === 'undefined' || !PIXI.Container || !PIXI.Sprite) return false;
            if (!PixiUtils || typeof PixiUtils.getRenderer !== 'function' || !PixiUtils.getRenderer()) return false;
            if (!this.faunaGraphics || !this.faunaGraphics.parent) return false;

            if (!this.faunaContainer) {
                this.faunaContainer = new PIXI.Container();
                this.faunaGraphics.parent.addChild(this.faunaContainer);
            }
            if (this._squidRenderer && typeof this._squidRenderer.setParentContainer === 'function') {
                this._squidRenderer.setParentContainer(this.faunaContainer);
            }

            if (!this._sharedTextures && typeof PixiUtils.bakeGraphicsTexture === 'function') {
                const gShad = new PIXI.Graphics();
                gShad.beginFill(0x020617, 1.0);
                gShad.drawEllipse(16, 12, 14, 10);
                gShad.endFill();

                const gCrabBody = new PIXI.Graphics();
                gCrabBody.lineStyle(2.0, 0x0f172a, 1.0);
                gCrabBody.beginFill(0xffffff, 1.0);
                gCrabBody.drawEllipse(20, 16, 16, 12);
                gCrabBody.endFill();
                gCrabBody.lineStyle(1.4, 0xffffff, 0.45);
                gCrabBody.drawEllipse(20, 16, 9, 6);

                const gLeg = new PIXI.Graphics();
                gLeg.beginFill(0xffffff, 1.0);
                gLeg.drawRoundedRect(0, -2, 16, 4, 2);
                gLeg.endFill();

                const gClaw = new PIXI.Graphics();
                gClaw.lineStyle(1.4, 0x0f172a, 1.0);
                gClaw.beginFill(0xffffff, 1.0);
                gClaw.drawCircle(8, 8, 6);
                gClaw.endFill();
                gClaw.lineStyle(1.8, 0x0f172a, 1.0);
                gClaw.moveTo(11, 5);
                gClaw.lineTo(19, 3);
                gClaw.moveTo(11, 11);
                gClaw.lineTo(19, 13);

                const gFishSeg = new PIXI.Graphics();
                gFishSeg.beginFill(0xffffff, 1.0);
                gFishSeg.drawCircle(12, 12, 10);
                gFishSeg.endFill();

                const gFin = new PIXI.Graphics();
                gFin.lineStyle(1.2, 0xffffff, 0.9);
                gFin.beginFill(0xffffff, 0.78);
                gFin.moveTo(2, 10);
                gFin.lineTo(18, 4);
                gFin.lineTo(12, 12);
                gFin.closePath();
                gFin.endFill();

                const gTail = new PIXI.Graphics();
                gTail.lineStyle(1.4, 0xffffff, 0.95);
                gTail.beginFill(0xffffff, 0.88);
                gTail.moveTo(20, 14);
                gTail.lineTo(2, 3);
                gTail.lineTo(8, 14);
                gTail.lineTo(2, 25);
                gTail.closePath();
                gTail.endFill();

                const gEye = new PIXI.Graphics();
                gEye.beginFill(0xffffff, 1.0);
                gEye.drawCircle(5, 5, 4);
                gEye.endFill();
                gEye.beginFill(0x0f172a, 1.0);
                gEye.drawCircle(5.6, 5.4, 2.2);
                gEye.endFill();

                this._sharedTextures = {
                    shadow: PixiUtils.bakeGraphicsTexture(gShad, 32, 24, 0, 0),
                    crabBody: PixiUtils.bakeGraphicsTexture(gCrabBody, 40, 32, 0, 0),
                    leg: PixiUtils.bakeGraphicsTexture(gLeg, 16, 6, 0, 3),
                    claw: PixiUtils.bakeGraphicsTexture(gClaw, 22, 16, 0, 0),
                    fishSeg: PixiUtils.bakeGraphicsTexture(gFishSeg, 24, 24, 0, 0),
                    fin: PixiUtils.bakeGraphicsTexture(gFin, 20, 16, 0, 0),
                    tail: PixiUtils.bakeGraphicsTexture(gTail, 22, 28, 0, 0),
                    eye: PixiUtils.bakeGraphicsTexture(gEye, 10, 10, 0, 0)
                };
            }
            return Boolean(this._sharedTextures);
        }

        _getPooledCrabSprites(idx) {
            if (idx < this._crabPool.length) return this._crabPool[idx];
            const t = this._sharedTextures;
            const c = new PIXI.Container();
            const shadow = new PIXI.Sprite(t.shadow);
            shadow.anchor.set(0.5, 0.5);
            shadow.alpha = 0.35;
            c.addChild(shadow);

            const legs = [];
            for (let i = 0; i < 12; i++) {
                const sp = new PIXI.Sprite(t.leg);
                sp.anchor.set(0, 0.5);
                c.addChild(sp);
                legs.push(sp);
            }

            const arms = [];
            const claws = [];
            for (let i = 0; i < 2; i++) {
                const arm = new PIXI.Sprite(t.leg);
                arm.anchor.set(0, 0.5);
                c.addChild(arm);
                arms.push(arm);

                const cl = new PIXI.Sprite(t.claw);
                cl.anchor.set(0.35, 0.5);
                c.addChild(cl);
                claws.push(cl);
            }

            const body = new PIXI.Sprite(t.crabBody);
            body.anchor.set(0.5, 0.5);
            c.addChild(body);

            const eyes = [];
            for (let i = 0; i < 2; i++) {
                const ey = new PIXI.Sprite(t.eye);
                ey.anchor.set(0.5, 0.5);
                ey.scale.set(0.45, 0.45);
                c.addChild(ey);
                eyes.push(ey);
            }

            this.faunaContainer.addChild(c);
            const entry = { container: c, shadow, legs, arms, claws, body, eyes };
            this._crabPool.push(entry);
            return entry;
        }

        _getPooledFishSprites(idx) {
            if (idx < this._fishPool.length) return this._fishPool[idx];
            const t = this._sharedTextures;
            const c = new PIXI.Container();

            const shadows = [];
            for (let i = 0; i < 5; i++) {
                const s = new PIXI.Sprite(t.shadow);
                s.anchor.set(0.5, 0.5);
                c.addChild(s);
                shadows.push(s);
            }
            const tailShadow = new PIXI.Sprite(t.tail);
            tailShadow.anchor.set(0.9, 0.5);
            tailShadow.tint = 0x020617;
            c.addChild(tailShadow);

            const fins = [];
            for (let i = 0; i < 2; i++) {
                const f = new PIXI.Sprite(t.fin);
                f.anchor.set(0.1, 0.6);
                c.addChild(f);
                fins.push(f);
            }

            const tail = new PIXI.Sprite(t.tail);
            tail.anchor.set(0.9, 0.5);
            c.addChild(tail);

            const segs = [];
            for (let i = 0; i < 6; i++) {
                const seg = new PIXI.Sprite(t.fishSeg);
                seg.anchor.set(0.5, 0.5);
                c.addChild(seg);
                segs.push(seg);
            }

            const headCap = new PIXI.Sprite(t.fishSeg);
            headCap.anchor.set(0.5, 0.5);
            c.addChild(headCap);

            const eye = new PIXI.Sprite(t.eye);
            eye.anchor.set(0.5, 0.5);
            c.addChild(eye);

            this.faunaContainer.addChild(c);
            const entry = { container: c, shadows, tailShadow, fins, tail, segs, headCap, eye };
            this._fishPool.push(entry);
            return entry;
        }

        _renderFaunaSprites(viewL, viewR, viewT, viewB) {
            const enabled = (typeof faunaEnabled !== 'undefined' && faunaEnabled);
            this.faunaContainer.visible = enabled;
            if (!enabled) return;

            let crabIdx = 0;
            if (typeof faunaCrabsEnabled !== 'undefined' && faunaCrabsEnabled && typeof envCrabs !== 'undefined' && envCrabs) {
                for (let i = 0; i < envCrabs.length; i++) {
                    const crab = envCrabs[i];
                    if (crab.x < viewL || crab.x > viewR || crab.y < viewT || crab.y > viewB) continue;

                    const entry = this._getPooledCrabSprites(crabIdx++);
                    entry.container.visible = true;
                    const sz = crab.size;
                    const crabCol = hexToNumber(crab.color, 0xd97706);
                    const cosF = Math.cos(crab.facingAngle);
                    const sinF = Math.sin(crab.facingAngle);
                    const perpX = -sinF;
                    const perpY = cosF;

                    entry.shadow.position.set(crab.x + 4, crab.y + 4);
                    entry.shadow.rotation = crab.facingAngle;
                    entry.shadow.scale.set((sz * 1.35) / 14, (sz * 0.95) / 10);

                    entry.body.position.set(crab.x, crab.y);
                    entry.body.rotation = crab.facingAngle;
                    entry.body.tint = crabCol;
                    entry.body.scale.set((sz * 0.95) / 16, (sz * 0.70) / 12);

                    let legPtr = 0;
                    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
                        const side = sideIdx === 0 ? -1 : 1;
                        for (let l = 0; l < 3; l++) {
                            const along = (l - 1) * 0.45 * sz;
                            const hipX = crab.x + cosF * along + perpX * (side * sz * 0.62);
                            const hipY = crab.y + sinF * along + perpY * (side * sz * 0.62);
                            const phase = (crab.legPhase || 0) + l * 1.5 + (side === 1 ? Math.PI : 0);
                            const lift = Math.max(0, Math.sin(phase)) * 4.5;
                            const reach = Math.cos(phase) * (sz * 0.55);
                            const footX = hipX + perpX * (side * sz * 0.95) + cosF * reach;
                            const footY = hipY + perpY * (side * sz * 0.95) + sinF * reach - lift;
                            const kneeX = (hipX + footX) * 0.5 + perpX * (side * 5.5) + cosF * 2.0;
                            const kneeY = (hipY + footY) * 0.5 - 6.5;

                            const sp1 = entry.legs[legPtr++];
                            const d1x = kneeX - hipX, d1y = kneeY - hipY;
                            sp1.position.set(hipX, hipY);
                            sp1.rotation = Math.atan2(d1y, d1x);
                            sp1.scale.set(Math.sqrt(d1x * d1x + d1y * d1y) / 16, 0.7);
                            sp1.tint = crabCol;

                            const sp2 = entry.legs[legPtr++];
                            const d2x = footX - kneeX, d2y = footY - kneeY;
                            sp2.position.set(kneeX, kneeY);
                            sp2.rotation = Math.atan2(d2y, d2x);
                            sp2.scale.set(Math.sqrt(d2x * d2x + d2y * d2y) / 16, 0.48);
                            sp2.tint = 0x0f172a;
                        }

                        const shX = crab.x + cosF * (sz * 0.65) + perpX * (side * sz * 0.55);
                        const shY = crab.y + sinF * (sz * 0.65) + perpY * (side * sz * 0.55);
                        const elX = shX + cosF * (sz * 0.45) + perpX * (side * sz * 0.35);
                        const elY = shY + sinF * (sz * 0.45) + perpY * (side * sz * 0.35);
                        const armSp = entry.arms[sideIdx];
                        armSp.position.set(shX, shY);
                        armSp.rotation = Math.atan2(elY - shY, elX - shX);
                        armSp.scale.set(Math.sqrt(elX - shX * elX - shX + elY - shY * elY - shY) / 16, 0.65);
                        armSp.tint = crabCol;

                        const clSp = entry.claws[sideIdx];
                        clSp.position.set(elX, elY);
                        clSp.rotation = crab.facingAngle + side * (0.12 + Math.sin(crab.pincerCycle || 0) * 0.14);
                        const clScale = (sz * 0.38) / 6;
                        clSp.scale.set(clScale, clScale);
                        clSp.tint = crabCol;

                        const eyeX = crab.x + cosF * (sz * 0.65 + 3.5) + perpX * (side * 4.0);
                        const eyeY = crab.y + sinF * (sz * 0.65 + 3.5) + perpY * (side * 4.0);
                        entry.eyes[sideIdx].position.set(eyeX, eyeY);
                    }
                }
            }
            for (let i = crabIdx; i < this._crabPool.length; i++) {
                this._crabPool[i].container.visible = false;
            }

            let fishIdx = 0;
            if (typeof faunaFishEnabled !== 'undefined' && faunaFishEnabled && typeof envFish !== 'undefined' && envFish) {
                for (let i = 0; i < envFish.length; i++) {
                    const fish = envFish[i];
                    if (!fish || fish.isDead || !fish.spine || fish.spine.length === 0) continue;
                    const head = fish.spine[0];
                    if (head.x < viewL || head.x > viewR || head.y < viewT || head.y > viewB) continue;

                    const entry = this._getPooledFishSprites(fishIdx++);
                    entry.container.visible = true;
                    const spine = fish.spine;
                    const spineLen = spine.length;
                    const tailNode = spine[spineLen - 1];
                    const fDepth = (fish.depth !== undefined) ? fish.depth : 1.0;
                    const shadOffX = 4.0 * fDepth;
                    const shadOffY = 5.5 * fDepth;
                    const shadAlpha = Math.max(0.12, Math.min(0.38, 0.28 / Math.sqrt(fDepth)));
                    const bodyCol = hexToNumber(fish.palette.body, 0x38bdf8);
                    const finCol = hexToNumber(fish.palette.fin, 0x0284c7);
                    const headCol = hexToNumber(fish.palette.head, 0x0284c7);

                    for (let s = 0; s < 5; s++) {
                        const sh = entry.shadows[s];
                        const sp = entry.segs[s];
                        if (s < spineLen) {
                            const node = spine[s];
                            const sc = node.radius / 10;
                            sh.visible = true;
                            sh.position.set(node.x + shadOffX, node.y + shadOffY);
                            sh.scale.set(sc * 0.8, sc * 0.8);
                            sh.alpha = shadAlpha;

                            sp.visible = true;
                            sp.position.set(node.x, node.y);
                            sp.scale.set(sc, sc);
                            sp.tint = bodyCol;
                        } else {
                            sh.visible = false;
                            sp.visible = false;
                        }
                    }

                    // Snout tip disc
                    const snoutX = head.x + Math.cos(head.angle) * (head.radius * 0.85);
                    const snoutY = head.y + Math.sin(head.angle) * (head.radius * 0.85);
                    const snoutSp = entry.segs[5];
                    snoutSp.visible = true;
                    snoutSp.position.set(snoutX, snoutY);
                    snoutSp.scale.set((head.radius * 0.58) / 10, (head.radius * 0.58) / 10);
                    snoutSp.tint = bodyCol;

                    entry.headCap.position.set(head.x, head.y);
                    entry.headCap.scale.set((head.radius * 0.90) / 10, (head.radius * 0.90) / 10);
                    entry.headCap.tint = headCol;

                    const tailScale = (head.radius * 2.5) / 18;
                    const tailBeatAmp = (fish.evadeState === 'FLEE_DART') ? 0.22 : (fish.evadeState === 'STALLED' ? 0.04 : 0.12);
                    const tailVisualRot = tailNode.angle + Math.sin(fish.tailPhase || 0) * tailBeatAmp;
                    entry.tail.position.set(tailNode.x, tailNode.y);
                    entry.tail.rotation = tailVisualRot;
                    entry.tail.scale.set(tailScale, tailScale);
                    entry.tail.tint = finCol;

                    entry.tailShadow.position.set(tailNode.x + shadOffX, tailNode.y + shadOffY);
                    entry.tailShadow.rotation = tailVisualRot;
                    entry.tailShadow.scale.set(tailScale, tailScale);
                    entry.tailShadow.alpha = shadAlpha * 0.85;

                    const pecLenScale = (head.radius * 2.1) / 16;
                    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
                        const side = sideIdx === 0 ? -1 : 1;
                        const fin = entry.fins[sideIdx];
                        fin.position.set(head.x, head.y);
                        fin.rotation = head.angle + Math.PI + (side * 0.65);
                        fin.scale.set(pecLenScale, side * pecLenScale);
                        fin.tint = finCol;
                    }

                    const eyeDist = head.radius * 0.58;
                    entry.eye.position.set(
                        head.x + Math.cos(head.angle + 0.62) * eyeDist,
                        head.y + Math.sin(head.angle + 0.62) * eyeDist
                    );
                    entry.eye.scale.set(0.55, 0.55);
                }
            }
            for (let i = fishIdx; i < this._fishPool.length; i++) {
                this._fishPool[i].container.visible = false;
            }
            if (this._squidRenderer && typeof this._squidRenderer.renderSquids === 'function') {
                this._squidRenderer.renderSquids(viewL, viewR, viewT, viewB);
            }
        }

        updateFauna(camera, width, height) {
            if (!this.faunaGraphics) return;
            const pad = 140;
            const viewL = camera.x - pad;
            const viewR = camera.x + width + pad;
            const viewT = camera.y - pad;
            const viewB = camera.y + height + pad;

            if (this._ensureFaunaSprites()) {
                this.faunaGraphics.clear();
                this.faunaGraphics.visible = false;
                this._renderFaunaSprites(viewL, viewR, viewT, viewB);
                return;
            }
            if (this._squidRenderer) {
                if (!this.faunaContainer && this.faunaGraphics && this.faunaGraphics.parent) {
                    this.faunaContainer = new PIXI.Container();
                    this.faunaGraphics.parent.addChild(this.faunaContainer);
                }
                if (this.faunaContainer) {
                    this._squidRenderer.setParentContainer(this.faunaContainer);
                    this._squidRenderer.renderSquids(viewL, viewR, viewT, viewB);
                }
            }

            this.faunaGraphics.clear();
            if (typeof faunaEnabled === 'undefined' || !faunaEnabled) {
                this.faunaGraphics.visible = false;
                return;
            }
            this.faunaGraphics.visible = true;

            // 1. Mechanical Physics Crabs (Articulated 2-Segment IK Walking Legs)
            if (typeof faunaCrabsEnabled !== 'undefined' && faunaCrabsEnabled && typeof envCrabs !== 'undefined' && envCrabs) {
                for (let i = 0; i < envCrabs.length; i++) {
                    const crab = envCrabs[i];
                    if (crab.x < viewL || crab.x > viewR || crab.y < viewT || crab.y > viewB) continue;

                    const sz = crab.size;
                    const crabCol = hexToNumber(crab.color, 0xd97706);
                    const darkCol = 0x0f172a;

                    // Contact shadow
                    this.faunaGraphics.lineStyle(0);
                    this.faunaGraphics.beginFill(0x020617, 0.35);
                    this.faunaGraphics.drawEllipse(crab.x + 4, crab.y + 4, sz * 1.35, sz * 0.95);
                    this.faunaGraphics.endFill();

                    const cosF = Math.cos(crab.facingAngle);
                    const sinF = Math.sin(crab.facingAngle);
                    const perpX = -sinF;
                    const perpY = cosF;

                    // 6 Articulated Mechanical 2-Segment IK Physics Legs
                    const legPairs = [-0.45, 0.0, 0.45];
                    for (let side of [-1, 1]) {
                        for (let l = 0; l < 3; l++) {
                            const along = legPairs[l] * sz;
                            const hipX = crab.x + cosF * along + perpX * (side * sz * 0.62);
                            const hipY = crab.y + sinF * along + perpY * (side * sz * 0.62);

                            // Step phase offset
                            const phase = (crab.legPhase || 0) + l * 1.5 + (side === 1 ? Math.PI : 0);
                            const lift = Math.max(0, Math.sin(phase)) * 4.5;
                            const reach = Math.cos(phase) * (sz * 0.55);

                            const footTargetX = hipX + perpX * (side * sz * 0.95) + cosF * reach;
                            const footTargetY = hipY + perpY * (side * sz * 0.95) + sinF * reach - lift;

                            // 2-Segment IK Knee calculation
                            const midX = (hipX + footTargetX) * 0.5;
                            const midY = (hipY + footTargetY) * 0.5;
                            const kneeX = midX + perpX * (side * 5.5) + cosF * 2.0;
                            const kneeY = midY - 6.5; // Knee arches upward mechanically

                            // Segment 1: Upper mechanical armature
                            this.faunaGraphics.lineStyle(2.8, crabCol, 0.95);
                            this.faunaGraphics.moveTo(hipX, hipY);
                            this.faunaGraphics.lineTo(kneeX, kneeY);

                            // Knee joint rivet
                            this.faunaGraphics.lineStyle(0);
                            this.faunaGraphics.beginFill(darkCol, 1.0);
                            this.faunaGraphics.drawCircle(kneeX, kneeY, 1.6);
                            this.faunaGraphics.endFill();

                            // Segment 2: Lower piston
                            this.faunaGraphics.lineStyle(1.8, darkCol, 1.0);
                            this.faunaGraphics.moveTo(kneeX, kneeY);
                            this.faunaGraphics.lineTo(footTargetX, footTargetY);
                        }
                    }

                    // Reinforced Mechanical Carapace
                    this.faunaGraphics.lineStyle(1.8, darkCol, 1.0);
                    this.faunaGraphics.beginFill(crabCol, 0.95);
                    this.faunaGraphics.drawEllipse(crab.x, crab.y, sz * 0.95, sz * 0.70);
                    this.faunaGraphics.endFill();

                    // Armor chitin crest lines
                    this.faunaGraphics.lineStyle(1.2, 0xffffff, 0.35);
                    this.faunaGraphics.drawEllipse(crab.x, crab.y, sz * 0.50, sz * 0.35);

                    // Mechanical Pincers (Articulated Chelae with snapping dactyl)
                    const pincerSnap = Math.sin(crab.pincerCycle || 0) * 3.5;
                    for (let s of [-1, 1]) {
                        const shoulderX = crab.x + cosF * (sz * 0.65) + perpX * (s * sz * 0.55);
                        const shoulderY = crab.y + sinF * (sz * 0.65) + perpY * (s * sz * 0.55);
                        const elbowX = shoulderX + cosF * (sz * 0.45) + perpX * (s * sz * 0.35);
                        const elbowY = shoulderY + sinF * (sz * 0.45) + perpY * (s * sz * 0.35);

                        this.faunaGraphics.lineStyle(2.4, crabCol, 1.0);
                        this.faunaGraphics.moveTo(shoulderX, shoulderY);
                        this.faunaGraphics.lineTo(elbowX, elbowY);

                        // Propodus claw bulb
                        this.faunaGraphics.lineStyle(1.4, darkCol, 1.0);
                        this.faunaGraphics.beginFill(crabCol, 1.0);
                        this.faunaGraphics.drawCircle(elbowX, elbowY, sz * 0.35);
                        this.faunaGraphics.endFill();

                        // Snapping claw tips
                        const tipX = elbowX + cosF * (sz * 0.50);
                        const tipY = elbowY + sinF * (sz * 0.50);
                        this.faunaGraphics.lineStyle(1.6, darkCol, 1.0);
                        this.faunaGraphics.moveTo(elbowX, elbowY);
                        this.faunaGraphics.lineTo(tipX + perpX * (s * 3.0), tipY + perpY * (s * 3.0));
                        this.faunaGraphics.moveTo(elbowX, elbowY);
                        this.faunaGraphics.lineTo(tipX - perpX * (s * (pincerSnap + 1.0)), tipY - perpY * (s * (pincerSnap + 1.0)));
                    }

                    // Directional Eye Stalks
                    for (let s of [-1, 1]) {
                        const eyeRootX = crab.x + cosF * (sz * 0.65) + perpX * (s * 4.0);
                        const eyeRootY = crab.y + sinF * (sz * 0.65) + perpY * (s * 4.0);
                        const eyeTipX = eyeRootX + cosF * 3.5;
                        const eyeTipY = eyeRootY + sinF * 3.5;

                        this.faunaGraphics.lineStyle(1.4, darkCol, 1.0);
                        this.faunaGraphics.moveTo(eyeRootX, eyeRootY);
                        this.faunaGraphics.lineTo(eyeTipX, eyeTipY);

                        this.faunaGraphics.lineStyle(0);
                        this.faunaGraphics.beginFill(0x020617, 1.0);
                        this.faunaGraphics.drawCircle(eyeTipX, eyeTipY, 1.8);
                        this.faunaGraphics.endFill();
                    }
                }
            }

            // 2. Realistic Tropical Fish (Hydrodynamic Hull, Fluttering Forked Tail & Sclera Eyes)
            if (typeof faunaFishEnabled !== 'undefined' && faunaFishEnabled && typeof envFish !== 'undefined' && envFish) {
                for (let i = 0; i < envFish.length; i++) {
                    const fish = envFish[i];
                    if (!fish || fish.isDead || !fish.spine || fish.spine.length === 0) continue;
                    const head = fish.spine[0];
                    const tailNode = fish.spine[fish.spine.length - 1];
                    if (head.x < viewL || head.x > viewR || head.y < viewT || head.y > viewB) continue;

                    const fDepth = (fish.depth !== undefined) ? fish.depth : 1.0;
                    const shadOffX = 4.0 * fDepth;
                    const shadOffY = 5.5 * fDepth;
                    const shadAlpha = Math.max(0.12, Math.min(0.38, 0.28 / Math.sqrt(fDepth)));

                    const spine = fish.spine;
                    const spineLen = spine.length;
                    const snoutDist = head.radius * 1.35;
                    const snoutX = head.x + Math.cos(head.angle) * snoutDist;
                    const snoutY = head.y + Math.sin(head.angle) * snoutDist;

                    // Compute smooth forward tangents and perpendicular normals along spine
                    this._leftFlank.length = spineLen;
                    this._rightFlank.length = spineLen;
                    for (let s = 0; s < spineLen; s++) {
                        const node = spine[s];
                        let tx, ty;
                        if (s === 0) {
                            tx = Math.cos(head.angle);
                            ty = Math.sin(head.angle);
                        } else if (s === spineLen - 1) {
                            tx = spine[s - 1].x - node.x;
                            ty = spine[s - 1].y - node.y;
                        } else {
                            tx = spine[s - 1].x - spine[s + 1].x;
                            ty = spine[s - 1].y - spine[s + 1].y;
                        }
                        const tLen = Math.sqrt(tx * tx + ty * ty) || 1;
                        tx /= tLen;
                        ty /= tLen;
                        const r = node.radius;
                        if (!this._leftFlank[s]) this._leftFlank[s] = { x: 0, y: 0 };
                        if (!this._rightFlank[s]) this._rightFlank[s] = { x: 0, y: 0 };
                        this._leftFlank[s].x = node.x - ty * r;
                        this._leftFlank[s].y = node.y + tx * r;
                        this._rightFlank[s].x = node.x + ty * r;
                        this._rightFlank[s].y = node.y - tx * r;
                    }

                    // 1. Unified Sea-Floor Cast Shadow (Cohesive silhouette)
                    this.faunaGraphics.lineStyle(0);
                    this.faunaGraphics.beginFill(0x020617, shadAlpha);
                    this.faunaGraphics.moveTo(snoutX + shadOffX, snoutY + shadOffY);
                    for (let s = 0; s < spineLen; s++) {
                        this.faunaGraphics.lineTo(this._leftFlank[s].x + shadOffX, this._leftFlank[s].y + shadOffY);
                    }
                    this.faunaGraphics.lineTo(tailNode.x + shadOffX, tailNode.y + shadOffY);
                    for (let s = spineLen - 1; s >= 0; s--) {
                        this.faunaGraphics.lineTo(this._rightFlank[s].x + shadOffX, this._rightFlank[s].y + shadOffY);
                    }
                    this.faunaGraphics.closePath();
                    this.faunaGraphics.endFill();

                    // Shadow tail fin
                    const tailFinAng = tailNode.angle;
                    const tailFinLen = head.radius * 2.5;
                    this.faunaGraphics.beginFill(0x020617, shadAlpha * 0.85);
                    this.faunaGraphics.moveTo(tailNode.x + shadOffX, tailNode.y + shadOffY);
                    this.faunaGraphics.lineTo(tailNode.x + shadOffX - Math.cos(tailFinAng - 0.55) * tailFinLen, tailNode.y + shadOffY - Math.sin(tailFinAng - 0.55) * tailFinLen);
                    this.faunaGraphics.lineTo(tailNode.x + shadOffX - Math.cos(tailFinAng) * (tailFinLen * 0.65), tailNode.y + shadOffY - Math.sin(tailFinAng) * (tailFinLen * 0.65));
                    this.faunaGraphics.lineTo(tailNode.x + shadOffX - Math.cos(tailFinAng + 0.55) * tailFinLen, tailNode.y + shadOffY - Math.sin(tailFinAng + 0.55) * tailFinLen);
                    this.faunaGraphics.closePath();
                    this.faunaGraphics.endFill();

                    const bodyCol = hexToNumber(fish.palette.body, 0x38bdf8);
                    const finCol = hexToNumber(fish.palette.fin, 0x0284c7);
                    const headCol = hexToNumber(fish.palette.head, 0x0284c7);
                    const bellyCol = hexToNumber(fish.palette.belly, 0xf0f9ff);

                    // 2. Pectoral Fins (Flanking the head node, swept backward by water drag)
                    const pecNode = fish.spine[0];
                    const pecLen = pecNode.radius * 2.1;
                    for (let side of [-1, 1]) {
                        const pecAng = pecNode.angle + Math.PI + (side * 0.65);
                        this.faunaGraphics.lineStyle(1.2, finCol, 0.85);
                        this.faunaGraphics.beginFill(finCol, 0.70);
                        this.faunaGraphics.moveTo(pecNode.x, pecNode.y);
                        this.faunaGraphics.lineTo(pecNode.x + Math.cos(pecAng) * pecLen, pecNode.y + Math.sin(pecAng) * pecLen);
                        this.faunaGraphics.lineTo(pecNode.x + Math.cos(pecAng + side * 0.3) * (pecLen * 0.6), pecNode.y + Math.sin(pecAng + side * 0.3) * (pecLen * 0.6));
                        this.faunaGraphics.closePath();
                        this.faunaGraphics.endFill();
                    }

                    // 3. Hydrodynamic Body Silhouette with Tapered Curves
                    this.faunaGraphics.lineStyle(1.4, finCol, 0.95);
                    this.faunaGraphics.beginFill(bodyCol, 0.95);
                    this.faunaGraphics.moveTo(snoutX, snoutY);
                    for (let s = 0; s < spineLen; s++) {
                        this.faunaGraphics.lineTo(this._leftFlank[s].x, this._leftFlank[s].y);
                    }
                    this.faunaGraphics.lineTo(tailNode.x, tailNode.y);
                    for (let s = spineLen - 1; s >= 0; s--) {
                        this.faunaGraphics.lineTo(this._rightFlank[s].x, this._rightFlank[s].y);
                    }
                    this.faunaGraphics.closePath();
                    this.faunaGraphics.endFill();

                    // Solid interior spine fill discs (100% gapless core at all bend angles)
                    this.faunaGraphics.lineStyle(0);
                    this.faunaGraphics.beginFill(bodyCol, 0.95);
                    for (let s = 0; s < spineLen; s++) {
                        this.faunaGraphics.drawCircle(spine[s].x, spine[s].y, spine[s].radius * 0.94);
                    }
                    this.faunaGraphics.endFill();

                    // Head Crown Cap
                    this.faunaGraphics.lineStyle(0);
                    this.faunaGraphics.beginFill(headCol, 0.90);
                    this.faunaGraphics.drawCircle(head.x, head.y, head.radius * 0.90);
                    this.faunaGraphics.endFill();

                    // Ventral Light Stripe
                    this.faunaGraphics.lineStyle(1.6, bellyCol, 0.75);
                    this.faunaGraphics.moveTo(head.x, head.y);
                    for (let s = 1; s < fish.spine.length - 1; s++) {
                        this.faunaGraphics.lineTo(fish.spine[s].x, fish.spine[s].y);
                    }

                    // Realistic Forked Caudal Tail Fin (Dual fluttering flukes)
                    this.faunaGraphics.lineStyle(1.4, finCol, 0.95);
                    this.faunaGraphics.beginFill(finCol, 0.85);
                    this.faunaGraphics.moveTo(tailNode.x, tailNode.y);
                    this.faunaGraphics.lineTo(tailNode.x - Math.cos(tailFinAng - 0.55) * tailFinLen, tailNode.y - Math.sin(tailFinAng - 0.55) * tailFinLen);
                    this.faunaGraphics.lineTo(tailNode.x - Math.cos(tailFinAng) * (tailFinLen * 0.65), tailNode.y - Math.sin(tailFinAng) * (tailFinLen * 0.65)); // V-notch
                    this.faunaGraphics.lineTo(tailNode.x - Math.cos(tailFinAng + 0.55) * tailFinLen, tailNode.y - Math.sin(tailFinAng + 0.55) * tailFinLen);
                    this.faunaGraphics.closePath();
                    this.faunaGraphics.endFill();

                    // Realistic Eyes (White sclera, black pupil, specular shine dot)
                    const eyeDist = head.radius * 0.58;
                    const eyeX = head.x + Math.cos(head.angle + 0.62) * eyeDist;
                    const eyeY = head.y + Math.sin(head.angle + 0.62) * eyeDist;
                    this.faunaGraphics.lineStyle(0);
                    this.faunaGraphics.beginFill(0xffffff, 1.0);
                    this.faunaGraphics.drawCircle(eyeX, eyeY, 2.2);
                    this.faunaGraphics.endFill();
                    this.faunaGraphics.beginFill(0x0f172a, 1.0);
                    this.faunaGraphics.drawCircle(eyeX + 0.3, eyeY + 0.3, 1.2);
                    this.faunaGraphics.endFill();
                    this.faunaGraphics.beginFill(0xffffff, 1.0);
                    this.faunaGraphics.drawCircle(eyeX - 0.5, eyeY - 0.5, 0.5);
                    this.faunaGraphics.endFill();
                }
            }
        }

        destroy() {
            if (this._squidRenderer && typeof this._squidRenderer.destroy === 'function') {
                this._squidRenderer.destroy();
                this._squidRenderer = null;
            }
            if (this.faunaContainer) {
                if (this.faunaContainer.parent) this.faunaContainer.parent.removeChild(this.faunaContainer);
                this.faunaContainer.destroy({ children: true, texture: false, baseTexture: false });
                this.faunaContainer = null;
            }
            this._crabPool.length = 0;
            this._fishPool.length = 0;
            if (this._sharedTextures) {
                Object.values(this._sharedTextures).forEach(t => { if (t && typeof t.destroy === 'function') t.destroy(true); });
                this._sharedTextures = null;
            }
            if (this.faunaGraphics) {
                this.faunaGraphics.clear();
            }
        }
    }

    return PixiFaunaManager;
}));
