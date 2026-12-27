/**
 * js/pixi/pixi_particles_manager.js
 * Advanced particle subsystem using PixiParticles (PIXI.particles.Emitter).
 * Powers GPU-accelerated blood splatters, cavitation bubble wakes, benthic silt plumes,
 * and electric spark blasts with full lifecycle easing, alpha gradients, and physics velocity.
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./pixi_utils'], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./pixi_utils'));
    } else {
        root.PixiParticlesManager = factory(root.PixiUtils);
    }
}(typeof self !== 'undefined' ? self : this, function (PixiUtils) {

    class PixiParticlesManager {
        constructor(particleLayer, fxLayer, dpr = 1) {
            this.particleLayer = particleLayer;
            this.fxLayer = fxLayer;
            this.dpr = dpr;

            this.emitters = [];
            this.bloodEmitter = null;
            this.bubbleEmitter = null;
            this.siltEmitter = null;
            this.sparkEmitter = null;

            this.textures = {
                dot: null,
                bubble: null,
                spark: null
            };

            this.init();
        }

        init() {
            if (typeof PIXI === 'undefined') return;

            this.createTextures();
            this.initEmitters();
        }

        createTextures() {
            if (typeof PIXI === 'undefined' || !PIXI.Graphics) return;

            try {
                const renderer = (this.particleLayer && this.particleLayer.parent && this.particleLayer.parent.renderer)
                    ? this.particleLayer.parent.renderer
                    : null;
                if (!renderer || typeof renderer.generateTexture !== 'function') return;

                // 1. Soft circle texture for blood and silt (explicit 1x resolution, destroy temp Graphics)
                const gDot = new PIXI.Graphics();
                gDot.beginFill(0xffffff, 1.0);
                gDot.drawCircle(8, 8, 8);
                gDot.endFill();
                this.textures.dot = renderer.generateTexture(gDot, { resolution: 1 });
                if (typeof gDot.destroy === 'function') gDot.destroy();

                // 2. Bubble texture (hollow ring with specular highlight)
                const gBubble = new PIXI.Graphics();
                gBubble.lineStyle(2, 0xffffff, 0.85);
                gBubble.drawCircle(8, 8, 7);
                gBubble.beginFill(0xffffff, 0.45);
                gBubble.drawCircle(5, 5, 2.5);
                gBubble.endFill();
                this.textures.bubble = renderer.generateTexture(gBubble, { resolution: 1 });
                if (typeof gBubble.destroy === 'function') gBubble.destroy();

                // 3. Spark diamond texture
                const gSpark = new PIXI.Graphics();
                gSpark.beginFill(0xffffff, 1.0);
                gSpark.drawPolygon([8, 0, 11, 8, 8, 16, 5, 8]);
                gSpark.endFill();
                this.textures.spark = renderer.generateTexture(gSpark, { resolution: 1 });
                if (typeof gSpark.destroy === 'function') gSpark.destroy();
            } catch (e) {
                // Texture generation fallback
            }
        }

        initEmitters() {
            const EmitterClass = (typeof PIXI !== 'undefined' && PIXI.particles && PIXI.particles.Emitter)
                ? PIXI.particles.Emitter
                : null;

            if (!EmitterClass || !this.particleLayer || !this.fxLayer) return;

            const baseTex = this.textures.dot || (PIXI.Texture ? PIXI.Texture.WHITE : null);
            const bubbleTex = this.textures.bubble || baseTex;
            const sparkTex = this.textures.spark || baseTex;

            if (!baseTex) return;

            try {
                // Blood Splatter Burst Emitter
                this.bloodEmitter = new EmitterClass(this.particleLayer, [baseTex], {
                    alpha: { start: 0.95, end: 0 },
                    scale: { start: 0.75, end: 0.15, minimumScaleMultiplier: 0.5 },
                    color: { start: "#dc2626", end: "#450a0a" },
                    speed: { start: 260, end: 40, minimumSpeedMultiplier: 0.2 },
                    startRotation: { min: 0, max: 360 },
                    rotationSpeed: { min: -50, max: 50 },
                    lifetime: { min: 0.4, max: 1.1 },
                    frequency: 0.05,
                    emitterLifetime: 0.001,
                    maxParticles: 400,
                    pos: { x: 0, y: 0 },
                    emit: false
                });
                this.emitters.push(this.bloodEmitter);

                // Cavitation Bubble Emitter
                this.bubbleEmitter = new EmitterClass(this.fxLayer, [bubbleTex], {
                    alpha: { start: 0.85, end: 0 },
                    scale: { start: 0.6, end: 0.2, minimumScaleMultiplier: 0.4 },
                    color: { start: "#e0f2fe", end: "#38bdf8" },
                    speed: { start: 70, end: 15, minimumSpeedMultiplier: 0.5 },
                    startRotation: { min: 0, max: 360 },
                    lifetime: { min: 0.5, max: 1.3 },
                    frequency: 0.04,
                    emitterLifetime: -1,
                    maxParticles: 300,
                    pos: { x: 0, y: 0 },
                    emit: false
                });
                this.emitters.push(this.bubbleEmitter);

                // Benthic Sediment Silt Emitter
                this.siltEmitter = new EmitterClass(this.particleLayer, [baseTex], {
                    alpha: { start: 0.45, end: 0 },
                    scale: { start: 0.8, end: 2.2, minimumScaleMultiplier: 0.6 },
                    color: { start: "#d4a373", end: "#8d6e63" },
                    speed: { start: 40, end: 5, minimumSpeedMultiplier: 0.2 },
                    startRotation: { min: 0, max: 360 },
                    rotationSpeed: { min: -20, max: 20 },
                    lifetime: { min: 1.2, max: 2.4 },
                    frequency: 0.06,
                    emitterLifetime: -1,
                    maxParticles: 250,
                    pos: { x: 0, y: 0 },
                    emit: false
                });
                this.emitters.push(this.siltEmitter);

                // Spark Blast Emitter
                this.sparkEmitter = new EmitterClass(this.fxLayer, [sparkTex], {
                    alpha: { start: 1.0, end: 0 },
                    scale: { start: 0.9, end: 0.1, minimumScaleMultiplier: 0.3 },
                    color: { start: "#fef08a", end: "#0284c7" },
                    speed: { start: 320, end: 80, minimumSpeedMultiplier: 0.3 },
                    startRotation: { min: 0, max: 360 },
                    rotationSpeed: { min: -180, max: 180 },
                    lifetime: { min: 0.2, max: 0.6 },
                    frequency: 0.05,
                    emitterLifetime: 0.001,
                    maxParticles: 200,
                    pos: { x: 0, y: 0 },
                    emit: false
                });
                this.emitters.push(this.sparkEmitter);
            } catch (err) {
                console.warn('[PixiParticlesManager] Emitter initialization fallback:', err);
            }
        }

        emitBlood(x, y, count = 20, colorHex = '#dc2626') {
            if (typeof bloodyEffectEnabled !== 'undefined' && !bloodyEffectEnabled) return;
            if (this.bloodEmitter && typeof this.bloodEmitter.spawnPos !== 'undefined') {
                this.bloodEmitter.spawnPos.x = x;
                this.bloodEmitter.spawnPos.y = y;
                this.bloodEmitter.resetPositionTracking();
                this.bloodEmitter.emit = true;
                const emitCount = Math.min(count, 40);
                for (let i = 0; i < emitCount; i++) {
                    if (typeof this.bloodEmitter.spawnParticle === 'function') {
                        this.bloodEmitter.spawnParticle();
                    }
                }
                this.bloodEmitter.emit = false;
            }
        }

        emitBubbles(x, y, vx = 0, vy = 0) {
            if (typeof bubblesEnabled !== 'undefined' && !bubblesEnabled) return;
            if (this.bubbleEmitter && typeof this.bubbleEmitter.spawnPos !== 'undefined') {
                this.bubbleEmitter.spawnPos.x = x;
                this.bubbleEmitter.spawnPos.y = y;
                if (typeof this.bubbleEmitter.spawnParticle === 'function') {
                    this.bubbleEmitter.spawnParticle();
                }
            }
        }

        emitSilt(x, y, count = 5) {
            if (typeof siltDisturbanceEnabled !== 'undefined' && !siltDisturbanceEnabled) return;
            if (this.siltEmitter && typeof this.siltEmitter.spawnPos !== 'undefined') {
                this.siltEmitter.spawnPos.x = x;
                this.siltEmitter.spawnPos.y = y;
                for (let i = 0; i < count; i++) {
                    if (typeof this.siltEmitter.spawnParticle === 'function') {
                        this.siltEmitter.spawnParticle();
                    }
                }
            }
        }

        emitSparks(x, y, count = 15) {
            if (this.sparkEmitter && typeof this.sparkEmitter.spawnPos !== 'undefined') {
                this.sparkEmitter.spawnPos.x = x;
                this.sparkEmitter.spawnPos.y = y;
                for (let i = 0; i < count; i++) {
                    if (typeof this.sparkEmitter.spawnParticle === 'function') {
                        this.sparkEmitter.spawnParticle();
                    }
                }
            }
        }

        update(dt) {
            for (let i = 0; i < this.emitters.length; i++) {
                const em = this.emitters[i];
                if (!em || typeof em.update !== 'function') continue;
                if (typeof em.particleCount === 'number' && em.particleCount <= 0 && !em.emit) continue;
                em.update(dt);
            }
        }

        destroy() {
            for (let i = 0; i < this.emitters.length; i++) {
                const em = this.emitters[i];
                if (em && typeof em.destroy === 'function') {
                    em.destroy();
                }
            }
            this.emitters = [];
            this.bloodEmitter = null;
            this.bubbleEmitter = null;
            this.siltEmitter = null;
            this.sparkEmitter = null;
        }
    }

    return PixiParticlesManager;
}));
