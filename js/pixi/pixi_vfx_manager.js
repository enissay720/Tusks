/**
 * js/pixi/pixi_vfx_manager.js
 * Modular VFX Coordinator for Native PixiJS WebGL.
 * Orchestrates GPU particle streaming, vector combat FX, and tusk slash ribbons.
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([
            './pixi_utils',
            './pixi_particle_streamer',
            './pixi_combat_vfx_manager',
            './pixi_slash_ribbon_manager'
        ], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(
            require('./pixi_utils'),
            require('./pixi_particle_streamer'),
            require('./pixi_combat_vfx_manager'),
            require('./pixi_slash_ribbon_manager')
        );
    } else {
        root.PixiVFXManager = factory(
            root.PixiUtils,
            root.PixiParticleStreamer,
            root.PixiCombatVfxManager,
            root.PixiSlashRibbonManager
        );
    }
}(typeof self !== 'undefined' ? self : this, function (PixiUtils, PixiParticleStreamer, PixiCombatVfxManager, PixiSlashRibbonManager) {

    class PixiVFXManager {
        constructor(particleLayer, fxLayer, graphicsNodes = {}, dpr = 1) {
            this.particleLayer = particleLayer;
            this.fxLayer = fxLayer;
            this.dpr = dpr;

            // Initialize Sub-Managers
            const StreamerClass = PixiParticleStreamer || (typeof root !== 'undefined' && root.PixiParticleStreamer);
            const CombatClass = PixiCombatVfxManager || (typeof root !== 'undefined' && root.PixiCombatVfxManager);
            const SlashClass = PixiSlashRibbonManager || (typeof root !== 'undefined' && root.PixiSlashRibbonManager);

            this.particleStreamer = StreamerClass ? new StreamerClass(particleLayer, fxLayer, graphicsNodes, dpr) : null;
            this.combatVfxManager = CombatClass ? new CombatClass(graphicsNodes) : null;
            this.slashRibbonManager = SlashClass ? new SlashClass(fxLayer, graphicsNodes.slashGraphics) : null;
        }

        setDpr(dpr) {
            this.dpr = dpr;
            if (this.particleStreamer && typeof this.particleStreamer.setDpr === 'function') {
                this.particleStreamer.setDpr(dpr);
            }
        }

        // Backward-compatible accessors for GPU ParticleContainers & Sprite Pools
        get bloodContainer() { return this.particleStreamer ? this.particleStreamer.bloodContainer : null; }
        set bloodContainer(v) { if (this.particleStreamer) this.particleStreamer.bloodContainer = v; }

        get bubbleContainer() { return this.particleStreamer ? this.particleStreamer.bubbleContainer : null; }
        set bubbleContainer(v) { if (this.particleStreamer) this.particleStreamer.bubbleContainer = v; }

        get siltContainer() { return this.particleStreamer ? this.particleStreamer.siltContainer : null; }
        set siltContainer(v) { if (this.particleStreamer) this.particleStreamer.siltContainer = v; }

        get inkContainer() { return this.particleStreamer ? this.particleStreamer.inkContainer : null; }
        set inkContainer(v) { if (this.particleStreamer) this.particleStreamer.inkContainer = v; }

        get bloodSprites() { return this.particleStreamer ? this.particleStreamer.bloodSprites : []; }
        get bubbleSprites() { return this.particleStreamer ? this.particleStreamer.bubbleSprites : []; }
        get siltSprites() { return this.particleStreamer ? this.particleStreamer.siltSprites : []; }
        get inkSprites() { return this.particleStreamer ? this.particleStreamer.inkSprites : []; }

        // Backward-compatible accessors for Pre-baked Atlas Textures
        get bloodSmearTexture() { return this.particleStreamer ? this.particleStreamer.bloodSmearTexture : null; }
        get bloodDotTexture() { return this.particleStreamer ? this.particleStreamer.bloodDotTexture : null; }
        get bubbleTexture() { return this.particleStreamer ? this.particleStreamer.bubbleTexture : null; }
        get bubblePopTexture() { return this.particleStreamer ? this.particleStreamer.bubblePopTexture : null; }
        get siltCoarseTexture() { return this.particleStreamer ? this.particleStreamer.siltCoarseTexture : null; }
        get siltVortexTexture() { return this.particleStreamer ? this.particleStreamer.siltVortexTexture : null; }
        get siltClumpTexture() { return this.particleStreamer ? this.particleStreamer.siltClumpTexture : null; }
        get siltCloudTexture() { return this.particleStreamer ? this.particleStreamer.siltCloudTexture : null; }

        // Backward-compatible accessors for Slash Ribbon Graphics & Spline Samples
        get slashGraphics() { return this.slashRibbonManager ? this.slashRibbonManager.slashGraphics : null; }
        set slashGraphics(v) { if (this.slashRibbonManager) this.slashRibbonManager.slashGraphics = v; }

        get _slashSampleTips() { return this.slashRibbonManager ? this.slashRibbonManager._slashSampleTips : []; }
        get _slashSampleRoots() { return this.slashRibbonManager ? this.slashRibbonManager._slashSampleRoots : []; }
        get _slashSampleSlips() { return this.slashRibbonManager ? this.slashRibbonManager._slashSampleSlips : []; }
        get _slashSampleRazors() { return this.slashRibbonManager ? this.slashRibbonManager._slashSampleRazors : []; }
        get _slashSampleAlphas() { return this.slashRibbonManager ? this.slashRibbonManager._slashSampleAlphas : []; }
        get _slashSampleT() { return this.slashRibbonManager ? this.slashRibbonManager._slashSampleT : []; }

        initGPUParticles() {
            if (this.particleStreamer && typeof this.particleStreamer.initGPUParticles === 'function') {
                this.particleStreamer.initGPUParticles();
            }
        }

        bakeTextures() {
            if (this.particleStreamer && typeof this.particleStreamer.bakeTextures === 'function') {
                this.particleStreamer.bakeTextures();
            }
        }

        updateParticles(camera, width, height) {
            const pad = 140;
            const viewL = camera.x - pad;
            const viewR = camera.x + width + pad;
            const viewT = camera.y - pad;
            const viewB = camera.y + height + pad;

            // 1. GPU-batched blood droplets
            if (this.particleStreamer) {
                this.particleStreamer.updateBloodParticles(camera, width, height, viewL, viewR, viewT, viewB);
                this.particleStreamer.updateBubbleParticles(camera, width, height, viewL, viewR, viewT, viewB);
            }

            // 2. Vector combat FX (Tusk clash strike Nike swoosh, sword slice ribbons, sparks, electric channels, antenna rays)
            if (this.combatVfxManager) {
                this.combatVfxManager.updateCombatParticles(camera, width, height, viewL, viewR, viewT, viewB);
                this.combatVfxManager.updateElectricSparks(camera, width, height, viewL, viewR, viewT, viewB);
                this.combatVfxManager.updateAntennaRays(camera, width, height);
            }

            // 3. GPU-batched benthic sediment silt disturbances & swirling Squid ink plumes
            if (this.particleStreamer) {
                this.particleStreamer.updateSiltParticles(camera, width, height, viewL, viewR, viewT, viewB);
                if (typeof this.particleStreamer.updateInkParticles === 'function') {
                    this.particleStreamer.updateInkParticles(camera, width, height, viewL, viewR, viewT, viewB);
                }
            }

            // 4. Native PixiJS Tusk Slipstream Ribbon & Motion Trailing Afterimages
            if (this.slashRibbonManager) {
                this.slashRibbonManager.updateSlashRibbons(camera, width, height);
            }
        }

        updateSlashRibbons(camera, width, height) {
            if (this.slashRibbonManager) {
                this.slashRibbonManager.updateSlashRibbons(camera, width, height);
            }
        }

        destroy() {
            if (this.slashRibbonManager) this.slashRibbonManager.destroy();
            if (this.particleStreamer) this.particleStreamer.destroy();
            if (this.combatVfxManager) this.combatVfxManager.destroy();
        }
    }

    return PixiVFXManager;
}));
