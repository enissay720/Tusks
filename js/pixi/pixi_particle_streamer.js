/**
 * js/pixi/pixi_particle_streamer.js
 * Manages GPU ParticleContainer batching, pre-baked atlas textures, and zero-allocation sprite streaming:
 * - Blood droplet smears and dots (4,000 capacity GPU container)
 * - Cavitation bubbles and pop burst shockwaves (2,000 capacity GPU container)
 * - Benthic sediment silt disturbances (coarse grain, vortex eddy, clump, fine cloud - 1,500 capacity GPU container)
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./pixi_utils'], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./pixi_utils'));
    } else {
        root.PixiParticleStreamer = factory(root.PixiUtils);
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

    class PixiParticleStreamer {
        constructor(particleLayer, fxLayer, graphicsNodes = {}, dpr = 1) {
            this.particleLayer = particleLayer;
            this.fxLayer = fxLayer;
            this.dpr = dpr;

            // Fallback vector graphics nodes
            this.bloodGraphics = graphicsNodes.bloodGraphics || null;
            this.bubbleGraphics = graphicsNodes.bubbleGraphics || null;
            this.siltGraphics = graphicsNodes.siltGraphics || null;

            // GPU Particle Containers & Pools
            this.bloodContainer = null;
            this.bubbleContainer = null;
            this.siltContainer = null;
            this.bloodSprites = [];
            this.bubbleSprites = [];
            this.siltSprites = [];

            // Pre-baked Atlas Textures
            this.bloodSmearTexture = null;
            this.bloodDotTexture = null;
            this.bubbleTexture = null;
            this.bubblePopTexture = null;
            this.siltCoarseTexture = null;
            this.siltVortexTexture = null;
            this.siltClumpTexture = null;
            this.siltCloudTexture = null;

            this.initGPUParticles();
        }

        setDpr(dpr) {
            this.dpr = dpr;
        }

        initGPUParticles() {
            if (typeof PIXI === 'undefined' || !this.particleLayer || !this.fxLayer) return;

            try {
                this.bakeTextures();

                // 1. Blood Droplet ParticleContainer (4,000 capacity, GPU-batched transforms & tints)
                if (typeof PIXI.ParticleContainer === 'function') {
                    this.bloodContainer = new PIXI.ParticleContainer(4000, {
                        position: true,
                        scale: true,
                        rotation: true,
                        alpha: true,
                        tint: true
                    });
                    this.particleLayer.addChild(this.bloodContainer);

                    // 2. Bubble ParticleContainer (2,000 capacity)
                    this.bubbleContainer = new PIXI.ParticleContainer(2000, {
                        position: true,
                        scale: true,
                        rotation: true,
                        alpha: true,
                        tint: true
                    });
                    this.fxLayer.addChild(this.bubbleContainer);

                    // 3. Silt ParticleContainer (1,500 capacity, GPU-batched benthic sediment)
                    this.siltContainer = new PIXI.ParticleContainer(1500, {
                        position: true,
                        scale: true,
                        rotation: true,
                        alpha: true,
                        tint: true
                    });
                    this.particleLayer.addChild(this.siltContainer);
                }
            } catch (err) {
                console.warn('[PixiParticleStreamer] ParticleContainer initialization fallback:', err);
                this.bloodContainer = null;
                this.bubbleContainer = null;
                this.siltContainer = null;
            }
        }

        bakeTextures() {
            if (typeof PIXI === 'undefined' || !PIXI.Graphics) return;

            const utils = (typeof PixiUtils !== 'undefined' && PixiUtils) ? PixiUtils : (typeof root !== 'undefined' ? root.PixiUtils : null);
            const fallbackWhite = (utils && typeof utils.getFallbackWhiteTexture === 'function') ? utils.getFallbackWhiteTexture() : (PIXI.Texture ? PIXI.Texture.WHITE : null);
            const renderer = (utils && typeof utils.getRenderer === 'function') ? utils.getRenderer() : null;

            if (!renderer || typeof renderer.render !== 'function' || !PIXI.RenderTexture || !PIXI.Container) {
                this.bloodSmearTexture = fallbackWhite;
                this.bloodDotTexture = fallbackWhite;
                this.bubbleTexture = fallbackWhite;
                this.bubblePopTexture = fallbackWhite;
                this.siltCoarseTexture = fallbackWhite;
                this.siltVortexTexture = (utils && typeof utils.createRadialTexture === 'function')
                    ? utils.createRadialTexture(128, [[0, 255, 255, 255, 0.75], [0.5, 255, 255, 255, 0.35], [1, 255, 255, 255, 0]])
                    : fallbackWhite;
                this.siltClumpTexture = (utils && typeof utils.createRadialTexture === 'function')
                    ? utils.createRadialTexture(128, [[0, 255, 255, 255, 0.95], [0.45, 255, 255, 255, 0.65], [0.8, 255, 255, 255, 0.25], [1, 255, 255, 255, 0]])
                    : fallbackWhite;
                this.siltCloudTexture = (utils && typeof utils.createRadialTexture === 'function')
                    ? utils.createRadialTexture(128, [[0, 255, 255, 255, 0.70], [0.5, 255, 255, 255, 0.30], [1, 255, 255, 255, 0]])
                    : fallbackWhite;
                return;
            }

            // A. Blood Atlas Texture (128x64: Smear + Dot via PIXI.Graphics -> RenderTexture)
            const bloodG = new PIXI.Graphics();
            bloodG.beginFill(0xffffff, 1.0);
            bloodG.arc(16, 16, 12, Math.PI * 0.5, Math.PI * 1.5, false);
            bloodG.lineTo(58, 16);
            bloodG.closePath();
            bloodG.endFill();
            bloodG.beginFill(0xffffff, 1.0);
            bloodG.drawCircle(80, 16, 14);
            bloodG.endFill();
            const bloodBase = PIXI.RenderTexture.create({ width: 128, height: 64, resolution: 1 });
            renderer.render(bloodG, { renderTexture: bloodBase, clear: true });
            bloodG.destroy();
            this.bloodSmearTexture = new PIXI.Texture(bloodBase.baseTexture, new PIXI.Rectangle(0, 0, 64, 32));
            this.bloodDotTexture = new PIXI.Texture(bloodBase.baseTexture, new PIXI.Rectangle(64, 0, 32, 32));

            // B. Bubble Atlas Texture (128x64: Normal Bubble + Cavitation Burst)
            const bubG = new PIXI.Graphics();
            bubG.beginFill(0x38bdf8, 0.16);
            bubG.drawCircle(32, 32, 28);
            bubG.endFill();
            bubG.lineStyle(3.2, 0x7dd3fc, 0.90);
            bubG.drawCircle(32, 32, 27);
            bubG.lineStyle(1.8, 0xe0f2fe, 0.55);
            bubG.drawCircle(32, 32, 23);
            bubG.lineStyle(0);
            bubG.beginFill(0xffffff, 0.95);
            bubG.drawCircle(22, 22, 7.5);
            bubG.endFill();
            bubG.beginFill(0xbae6fd, 0.55);
            bubG.drawCircle(41, 41, 4.2);
            bubG.endFill();

            bubG.lineStyle(3.5, 0xbae6fd, 0.95);
            bubG.drawCircle(96, 32, 27);
            bubG.lineStyle(0);
            bubG.beginFill(0xffffff, 0.45);
            bubG.drawCircle(96, 32, 16);
            bubG.endFill();

            const bubBase = PIXI.RenderTexture.create({ width: 128, height: 64, resolution: 1 });
            renderer.render(bubG, { renderTexture: bubBase, clear: true });
            bubG.destroy();
            this.bubbleTexture = new PIXI.Texture(bubBase.baseTexture, new PIXI.Rectangle(0, 0, 64, 64));
            this.bubblePopTexture = new PIXI.Texture(bubBase.baseTexture, new PIXI.Rectangle(64, 0, 64, 64));

            // C. Silt Atlas Texture (256x256 containing 4 benthic archetypes via RenderTexture + RGBA buffers)
            const siltContainer = new PIXI.Container();
            const coarseG = new PIXI.Graphics();
            coarseG.beginFill(0xffffff, 1.0);
            const coarseGrains = [
                { x: 64, y: 64, r: 9 }, { x: 44, y: 52, r: 7 }, { x: 84, y: 54, r: 8 },
                { x: 48, y: 80, r: 7.5 }, { x: 78, y: 78, r: 8.5 }, { x: 62, y: 38, r: 6 }
            ];
            for (let g = 0; g < coarseGrains.length; g++) coarseG.drawCircle(coarseGrains[g].x, coarseGrains[g].y, coarseGrains[g].r);
            coarseG.endFill();
            siltContainer.addChild(coarseG);

            const radialV = utils.createRadialTexture(128, [[0, 255, 255, 255, 0.75], [0.5, 255, 255, 255, 0.35], [1, 255, 255, 255, 0]]);
            const spV = new PIXI.Sprite(radialV); spV.position.set(128, 0);
            const arcV = new PIXI.Graphics();
            arcV.lineStyle(4.2, 0xffffff, 0.90);
            arcV.arc(192, 64, 34, 0, Math.PI * 1.35);

            const radialC = utils.createRadialTexture(128, [[0, 255, 255, 255, 0.95], [0.45, 255, 255, 255, 0.65], [0.8, 255, 255, 255, 0.25], [1, 255, 255, 255, 0]]);
            const spC = new PIXI.Sprite(radialC); spC.position.set(0, 128);

            const radialF = utils.createRadialTexture(128, [[0, 255, 255, 255, 0.70], [0.5, 255, 255, 255, 0.30], [1, 255, 255, 255, 0]]);
            const spF = new PIXI.Sprite(radialF); spF.position.set(128, 128);

            siltContainer.addChild(spV, arcV, spC, spF);
            const siltBase = PIXI.RenderTexture.create({ width: 256, height: 256, resolution: 1 });
            renderer.render(siltContainer, { renderTexture: siltBase, clear: true });
            siltContainer.destroy({ children: true, texture: true, baseTexture: true });

            this.siltCoarseTexture = new PIXI.Texture(siltBase.baseTexture, new PIXI.Rectangle(0, 0, 128, 128));
            this.siltVortexTexture = new PIXI.Texture(siltBase.baseTexture, new PIXI.Rectangle(128, 0, 128, 128));
            this.siltClumpTexture = new PIXI.Texture(siltBase.baseTexture, new PIXI.Rectangle(0, 128, 128, 128));
            this.siltCloudTexture = new PIXI.Texture(siltBase.baseTexture, new PIXI.Rectangle(128, 128, 128, 128));
        }

        updateBloodParticles(camera, width, height, viewL, viewR, viewT, viewB) {
            if (this.bloodContainer && typeof bloodyEffectEnabled !== 'undefined' && bloodyEffectEnabled && typeof bloodDroplets !== 'undefined' && bloodDroplets) {
                let activeCount = 0;
                const totalDrops = bloodDroplets.length;

                for (let i = 0; i < totalDrops; i++) {
                    const drop = bloodDroplets[i];
                    if (drop.life <= 0 || drop.x < viewL || drop.x > viewR || drop.y < viewT || drop.y > viewB) continue;

                    let sp = this.bloodSprites[activeCount];
                    if (!sp) {
                        sp = new PIXI.Sprite(this.bloodSmearTexture);
                        this.bloodContainer.addChild(sp);
                        this.bloodSprites.push(sp);
                    }

                    sp.visible = true;
                    sp.position.set(drop.x, drop.y);

                    const col = hexToNumber(drop.color, 0xef4444);
                    const alpha = Math.max(0, Math.min(1.0, drop.life / 0.7));
                    sp.alpha = alpha;
                    sp.tint = col;

                    const spd = Math.hypot(drop.vx, drop.vy);
                    if (spd > 15) {
                        sp.texture = this.bloodSmearTexture;
                        sp.anchor.set(0.25, 0.5);
                        sp.rotation = Math.atan2(drop.vy, drop.vx);
                        const smearScale = 1.0 + Math.min(spd * 0.008, 3.2);
                        const baseScale = (drop.size / 14);
                        sp.scale.set(baseScale * smearScale, baseScale * Math.max(0.45, 1.0 - spd * 0.0015));
                    } else {
                        sp.texture = this.bloodDotTexture;
                        sp.anchor.set(0.5, 0.5);
                        sp.rotation = 0;
                        const baseScale = (drop.size / 14);
                        sp.scale.set(baseScale, baseScale);
                    }

                    activeCount++;
                }

                // Hide unused pooled sprites
                for (let k = activeCount; k < this.bloodSprites.length; k++) {
                    const sp = this.bloodSprites[k];
                    sp.visible = false;
                    sp.alpha = 0;
                    sp.scale.set(0, 0);
                    sp.position.set(-9999, -9999);
                }
            } else if (this.bloodGraphics) {
                this.bloodGraphics.clear();
                if (typeof bloodyEffectEnabled !== 'undefined' && bloodyEffectEnabled && typeof bloodDroplets !== 'undefined' && bloodDroplets) {
                    this.bloodGraphics.lineStyle(0);
                    for (let i = 0; i < bloodDroplets.length; i++) {
                        const drop = bloodDroplets[i];
                        if (drop.life <= 0 || drop.x < viewL || drop.x > viewR || drop.y < viewT || drop.y > viewB) continue;
                        const col = hexToNumber(drop.color, 0xef4444);
                        const alpha = Math.max(0, Math.min(1.0, drop.life / 0.7));
                        this.bloodGraphics.beginFill(col, alpha);
                        this.bloodGraphics.drawCircle(drop.x, drop.y, drop.size);
                        this.bloodGraphics.endFill();
                    }
                }
            }
        }

        updateBubbleParticles(camera, width, height, viewL, viewR, viewT, viewB) {
            if (this.bubbleContainer && typeof bubbleParticles !== 'undefined' && bubbleParticles) {
                let activeCount = 0;
                const totalBubbles = bubbleParticles.length;

                for (let i = 0; i < totalBubbles; i++) {
                    const b = bubbleParticles[i];
                    if (b.dead || b.x < viewL || b.x > viewR || b.y < viewT || b.y > viewB) continue;

                    let sp = this.bubbleSprites[activeCount];
                    if (!sp) {
                        sp = new PIXI.Sprite(this.bubbleTexture);
                        sp.anchor.set(0.5, 0.5);
                        this.bubbleContainer.addChild(sp);
                        this.bubbleSprites.push(sp);
                    }

                    sp.visible = true;
                    sp.position.set(b.x, b.y);

                    if (b.isPopping) {
                        if (typeof clashBubblePopFXEnabled !== 'undefined' && !clashBubblePopFXEnabled) continue;
                        const progress = 1.0 - Math.max(0, b.popTimer / b.popMaxTimer);
                        const fadeAlpha = Math.max(0, 1.0 - progress);
                        const ruptureRadius = b.radius * (1.0 + progress * 0.75);

                        sp.texture = this.bubblePopTexture;
                        sp.rotation = progress * 1.5;
                        const baseScale = ruptureRadius / 28;
                        sp.scale.set(baseScale, baseScale);
                        sp.alpha = 0.90 * fadeAlpha;
                        sp.tint = 0xbae6fd;
                    } else {
                        const alpha = Math.max(0, Math.min(1.0, b.life / 0.8));
                        const wobble = Math.sin(b.life * 14 + b.x * 0.05) * 0.12;
                        const baseScale = b.radius / 28;

                        sp.texture = this.bubbleTexture;
                        sp.rotation = 0;
                        sp.scale.set(baseScale * (1.0 + wobble), baseScale * (1.0 - wobble));
                        sp.alpha = alpha;
                        sp.tint = 0xffffff;
                    }

                    activeCount++;
                }

                // Hide unused pooled sprites
                for (let k = activeCount; k < this.bubbleSprites.length; k++) {
                    const sp = this.bubbleSprites[k];
                    sp.visible = false;
                    sp.alpha = 0;
                    sp.scale.set(0, 0);
                    sp.position.set(-9999, -9999);
                }
            } else if (this.bubbleGraphics) {
                this.bubbleGraphics.clear();
            }
        }

        updateSiltParticles(camera, width, height, viewL, viewR, viewT, viewB) {
            if (this.siltContainer && typeof siltDisturbanceEnabled !== 'undefined' && siltDisturbanceEnabled && typeof siltParticles !== 'undefined' && siltParticles) {
                let activeCount = 0;
                const totalSilt = siltParticles.length;

                for (let i = 0; i < totalSilt; i++) {
                    const sp = siltParticles[i];
                    if (sp.life <= 0 || sp.x < viewL || sp.x > viewR || sp.y < viewT || sp.y > viewB) continue;

                    let sprite = this.siltSprites[activeCount];
                    if (!sprite) {
                        sprite = new PIXI.Sprite(this.siltCloudTexture);
                        sprite.anchor.set(0.5, 0.5);
                        this.siltContainer.addChild(sprite);
                        this.siltSprites.push(sprite);
                    }

                    if (sp.type === 'coarse_grain') {
                        sprite.texture = this.siltCoarseTexture;
                    } else if (sp.type === 'vortex_eddy') {
                        sprite.texture = this.siltVortexTexture;
                    } else if (sp.type === 'sandy_clump') {
                        sprite.texture = this.siltClumpTexture;
                    } else {
                        sprite.texture = this.siltCloudTexture;
                    }

                    const lifeFrac = Math.max(0, sp.life / sp.maxLife);
                    const fadeIn = Math.min(1.0, (1.0 - lifeFrac) / 0.10);
                    const alpha = Math.max(0, Math.min(1.0, sp.baseAlpha * fadeIn * Math.pow(lifeFrac, 0.75)));
                    const col = hexToNumber(sp.color, 0x6b543d);

                    sprite.visible = true;
                    sprite.position.set(sp.x, sp.y);
                    sprite.rotation = sp.rotation || 0;
                    const scaleVal = (sp.radius / 54);
                    sprite.scale.set(scaleVal, scaleVal);
                    sprite.alpha = alpha;
                    sprite.tint = col;

                    activeCount++;
                }

                // Hide unused pooled sprites
                for (let k = activeCount; k < this.siltSprites.length; k++) {
                    const sprite = this.siltSprites[k];
                    sprite.visible = false;
                    sprite.alpha = 0;
                    sprite.scale.set(0, 0);
                    sprite.position.set(-9999, -9999);
                }
            } else if (this.siltGraphics) {
                this.siltGraphics.clear();
                if (typeof siltDisturbanceEnabled !== 'undefined' && siltDisturbanceEnabled && typeof siltParticles !== 'undefined' && siltParticles) {
                    for (let i = 0; i < siltParticles.length; i++) {
                        const sp = siltParticles[i];
                        if (sp.life <= 0 || sp.x < viewL || sp.x > viewR || sp.y < viewT || sp.y > viewB) continue;

                        const lifeFrac = Math.max(0, sp.life / sp.maxLife);
                        const fadeIn = Math.min(1.0, (1.0 - lifeFrac) / 0.10);
                        const alpha = Math.max(0, Math.min(1.0, sp.baseAlpha * fadeIn * Math.pow(lifeFrac, 0.75)));
                        const col = hexToNumber(sp.color, 0x6b543d);

                        this.siltGraphics.lineStyle(0);

                        if (sp.type === 'coarse_grain') {
                            this.siltGraphics.beginFill(col, alpha * 0.95);
                            const grainCount = sp.grainCount || 5;
                            for (let g = 0; g < grainCount; g++) {
                                const offX = (Math.cos(sp.rotation + g * 1.3) * sp.radius * 0.65);
                                const offY = (Math.sin(sp.rotation + g * 1.3) * sp.radius * 0.65);
                                this.siltGraphics.drawCircle(sp.x + offX, sp.y + offY, Math.max(1.0, sp.radius * 0.16));
                            }
                            this.siltGraphics.endFill();
                        } else if (sp.type === 'vortex_eddy') {
                            this.siltGraphics.beginFill(col, alpha * 0.55);
                            this.siltGraphics.drawEllipse(sp.x, sp.y, sp.radius, sp.radius * 0.75);
                            this.siltGraphics.endFill();

                            this.siltGraphics.lineStyle(1.8, col, alpha * 0.85);
                            const vRot = sp.rotation;
                            this.siltGraphics.moveTo(sp.x + Math.cos(vRot) * sp.radius * 0.8, sp.y + Math.sin(vRot) * sp.radius * 0.8);
                            this.siltGraphics.quadraticCurveTo(
                                sp.x + Math.cos(vRot + 1.2) * sp.radius * 1.1,
                                sp.y + Math.sin(vRot + 1.2) * sp.radius * 1.1,
                                sp.x + Math.cos(vRot + 2.5) * sp.radius * 0.4,
                                sp.y + Math.sin(vRot + 2.5) * sp.radius * 0.4
                            );
                            this.siltGraphics.lineStyle(0);
                        } else if (sp.type === 'sandy_clump') {
                            this.siltGraphics.beginFill(col, alpha * 0.70);
                            this.siltGraphics.drawEllipse(sp.x, sp.y, sp.radius, sp.radius * 0.82);
                            this.siltGraphics.endFill();

                            this.siltGraphics.beginFill(0x271c13, alpha * 0.45);
                            this.siltGraphics.drawCircle(sp.x, sp.y, sp.radius * 0.42);
                            this.siltGraphics.endFill();
                        } else {
                            this.siltGraphics.beginFill(col, alpha * 0.65);
                            this.siltGraphics.drawEllipse(sp.x, sp.y, sp.radius, sp.radius * 0.84);
                            this.siltGraphics.endFill();
                        }
                    }
                }
            }
        }

        destroy() {
            if (this.bloodContainer) {
                this.bloodContainer.destroy({ children: true, texture: false, baseTexture: false });
                this.bloodContainer = null;
            }
            if (this.bubbleContainer) {
                this.bubbleContainer.destroy({ children: true, texture: false, baseTexture: false });
                this.bubbleContainer = null;
            }
            if (this.siltContainer) {
                this.siltContainer.destroy({ children: true, texture: false, baseTexture: false });
                this.siltContainer = null;
            }
            this.bloodSprites = [];
            this.bubbleSprites = [];
            this.siltSprites = [];

            if (this.bloodSmearTexture) this.bloodSmearTexture.destroy(true);
            if (this.bloodDotTexture) this.bloodDotTexture.destroy(true);
            if (this.bubbleTexture) this.bubbleTexture.destroy(true);
            if (this.bubblePopTexture) this.bubblePopTexture.destroy(true);
            if (this.siltCoarseTexture) this.siltCoarseTexture.destroy(true);
            if (this.siltVortexTexture) this.siltVortexTexture.destroy(true);
            if (this.siltClumpTexture) this.siltClumpTexture.destroy(true);
            if (this.siltCloudTexture) this.siltCloudTexture.destroy(true);
        }
    }

    return PixiParticleStreamer;
}));
