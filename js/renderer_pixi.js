/**
 * renderer_pixi.js - Hybrid Raster-to-Texture PixiJS WebGL Master Orchestrator
 * Tusks - High-Throughput Modular Architecture Edition
 *
 * Modular Subsystems:
 * - PixiFloorManager: Arena floor chunk baking, seamless themes & boundary borders
 * - PixiPropManager: Static obstacles, kelp/sea grass foliage & decor chunks (with active reconciliation)
 * - PixiFaunaManager: Realistic tropical fish kinematics & mechanical 2-segment IK physics crabs
 * - PixiEntityManager: Whale 3D Z-elevation, dash blur, shadow projection & ragdoll chunk reconciliation
 * - PixiVFXManager: High-throughput GPU ParticleContainers for blood droplets & bubbles, fractal electricity & slice FX
 * - PixiOverlayManager: 3 Native water shaders, smooth radial depth vignette & world UI text
 */

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([
            './pixi/pixi_utils',
            './pixi/pixi_floor_manager',
            './pixi/pixi_prop_manager',
            './pixi/pixi_fauna_manager',
            './pixi/pixi_entity_manager',
            './pixi/pixi_vfx_manager',
            './pixi/pixi_overlay_manager',
            './pixi/pixi_viewport_manager',
            './pixi/pixi_cull_manager',
            './pixi/pixi_particles_manager'
        ], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(
            require('./pixi/pixi_utils'),
            require('./pixi/pixi_floor_manager'),
            require('./pixi/pixi_prop_manager'),
            require('./pixi/pixi_fauna_manager'),
            require('./pixi/pixi_entity_manager'),
            require('./pixi/pixi_vfx_manager'),
            require('./pixi/pixi_overlay_manager'),
            require('./pixi/pixi_viewport_manager'),
            require('./pixi/pixi_cull_manager'),
            require('./pixi/pixi_particles_manager')
        );
    } else {
        root.RendererPixi = factory(
            root.PixiUtils,
            root.PixiFloorManager,
            root.PixiPropManager,
            root.PixiFaunaManager,
            root.PixiEntityManager,
            root.PixiVFXManager,
            root.PixiOverlayManager,
            root.PixiViewportManager,
            root.PixiCullManager,
            root.PixiParticlesManager
        );
    }
}(typeof self !== 'undefined' ? self : this, function (
    PixiUtils,
    PixiFloorManager,
    PixiPropManager,
    PixiFaunaManager,
    PixiEntityManager,
    PixiVFXManager,
    PixiOverlayManager,
    PixiViewportManager,
    PixiCullManager,
    PixiParticlesManager
) {

    class RendererPixi {
        static isSoftwareRendererString(glInfo) {
            if (!glInfo || typeof glInfo !== 'string') return false;
            return /SwiftShader|Basic Render|llvmpipe|softpipe|Software Adapter|Apple Software|Microsoft Basic|WARP/i.test(glInfo);
        }

        static _releaseProbeContext(gl) {
            if (!gl || typeof gl.getExtension !== 'function') return;
            try {
                const loseExt = gl.getExtension('WEBGL_lose_context');
                if (loseExt && typeof loseExt.loseContext === 'function') {
                    loseExt.loseContext();
                }
            } catch (e) {}
        }

        static probeMajorPerformanceCaveat() {
            try {
                if (typeof document === 'undefined' || !document.createElement) return false;
                const probeCanvas = document.createElement('canvas');
                if (!probeCanvas || typeof probeCanvas.getContext !== 'function') return false;
                const strictOpts = { failIfMajorPerformanceCaveat: true };
                const strictGl = probeCanvas.getContext('webgl2', strictOpts) || probeCanvas.getContext('webgl', strictOpts);
                if (strictGl) {
                    RendererPixi._releaseProbeContext(strictGl);
                    return false;
                }
                const relaxedGl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl') || probeCanvas.getContext('experimental-webgl');
                if (relaxedGl) {
                    RendererPixi._releaseProbeContext(relaxedGl);
                    return true;
                }
            } catch (e) {}
            return false;
        }

        static inspectWebGLAcceleration(gl, probeCaveat = true) {
            let vendor = '';
            let renderer = '';
            let webglVersion = 0;

            if (gl) {
                try {
                    const verStr = (typeof gl.getParameter === 'function' && gl.VERSION !== undefined) ? String(gl.getParameter(gl.VERSION) || '') : '';
                    webglVersion = /WebGL\s*2/i.test(verStr) || (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) ? 2 : 1;
                } catch (e) {
                    webglVersion = 1;
                }
                try {
                    const dbgExt = (typeof gl.getExtension === 'function') ? gl.getExtension('WEBGL_debug_renderer_info') : null;
                    if (dbgExt && typeof gl.getParameter === 'function') {
                        renderer = gl.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL) || '';
                        vendor = gl.getParameter(dbgExt.UNMASKED_VENDOR_WEBGL) || '';
                    }
                    if (!renderer && typeof gl.getParameter === 'function' && gl.RENDERER !== undefined) {
                        renderer = gl.getParameter(gl.RENDERER) || '';
                    }
                    if (!vendor && typeof gl.getParameter === 'function' && gl.VENDOR !== undefined) {
                        vendor = gl.getParameter(gl.VENDOR) || '';
                    }
                } catch (e) {}
            }

            const isSoftwareRenderer = RendererPixi.isSoftwareRendererString(renderer);
            const hasMajorPerfCaveat = probeCaveat ? RendererPixi.probeMajorPerformanceCaveat() : false;
            const hardwareAccelerated = Boolean(gl) && !isSoftwareRenderer && !hasMajorPerfCaveat;
            const reason = !gl
                ? 'webgl_unavailable'
                : (isSoftwareRenderer ? 'software_renderer' : (hasMajorPerfCaveat ? 'major_performance_caveat' : 'ok'));

            return {
                hardwareAccelerated,
                isSoftwareRenderer,
                hasMajorPerfCaveat,
                vendor: vendor || 'Unknown',
                renderer: renderer || 'Unknown',
                webglVersion,
                reason
            };
        }

        static isIntegratedOrLaptop(glInfo = null) {
            if (glInfo && typeof glInfo === 'string') {
                if (/Intel|UHD|HD Graphics|Iris|Xe|Vega|Radeon\(TM\) Graphics|Radeon Graphics|Adreno|Mali|PowerVR|Apple GPU|Apple M\d/i.test(glInfo) || RendererPixi.isSoftwareRendererString(glInfo)) {
                    return true;
                }
            }
            if (typeof navigator !== 'undefined') {
                if (/Mobi|Android|iPhone|iPad|Tablet/i.test(navigator.userAgent)) return true;
                if (typeof navigator.getBattery === 'function') return true;
                if (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) return true;
                if (navigator.deviceMemory && navigator.deviceMemory <= 4) return true;
            }
            try {
                if (typeof document !== 'undefined' && document.createElement) {
                    const probeCanvas = document.createElement('canvas');
                    const gl = probeCanvas.getContext('webgl') || probeCanvas.getContext('experimental-webgl');
                    if (gl) {
                        const dbgExt = gl.getExtension('WEBGL_debug_renderer_info');
                        if (dbgExt) {
                            const rendererStr = gl.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL) || '';
                            if (/Intel|UHD|HD Graphics|Iris|Xe|Vega|Radeon\(TM\) Graphics|Radeon Graphics|Adreno|Mali|PowerVR|Apple GPU|Apple M\d/i.test(rendererStr) || RendererPixi.isSoftwareRendererString(rendererStr)) {
                                RendererPixi._releaseProbeContext(gl);
                                return true;
                            }
                        }
                        RendererPixi._releaseProbeContext(gl);
                    }
                }
            } catch (e) {}
            return false;
        }

        constructor() {
            this.app = null;
            this.pixiCanvas = null;
            this.isActive = false;
            this.dpr = 1;
            this.width = 0;
            this.height = 0;

            // Scene Graph Root and Order-Preserving Layers
            this.worldContainer = null;
            this.environmentLayer = null;
            this.floorLayer = null;
            this.propShadowLayer = null;
            this.propLayer = null;
            this.foliageLayer = null;
            this.movingObjectsLayer = null;
            this.shadowLayer = null;
            this.ambientLayer = null;
            this.ragdollLayer = null;
            this.whaleLayer = null;
            this.foliageForegroundLayer = null;
            this.particleLayer = null;
            this.fxLayer = null;
            this.worldUiLayer = null;
            this.screenOverlayLayer = null;

            // Hardware-Accelerated Vector Graphics Nodes
            this.borderGraphics = null;
            this.shadowGraphics = null;
            this.foliageGraphics = null;
            this.foliageForegroundGraphics = null;
            this.faunaGraphics = null;
            this.particleGraphics = null;
            this.bloodGraphics = null;
            this.bubbleGraphics = null;
            this.electricGraphics = null;
            this.antennaGraphics = null;
            this.siltGraphics = null;
            this.xpOrbGraphics = null;
            this.projectileGraphics = null;
            this.overlayGraphics = null;
            this.projectileShadowContainer = null;
            this.projectileSpriteContainer = null;
            this.grabbableShadowGraphics = null;
            this.grabbableFloorGraphics = null;
            this.grabbableGlowContainer = null;
            this.grabbableGraphics = null;
            this.reticleSpriteContainer = null;

            // Modular Subsystem Managers
            this.floorManager = null;
            this.propManager = null;
            this.faunaManager = null;
            this.entityManager = null;
            this.vfxManager = null;
            this.overlayManager = null;
            this.viewportManager = null;
            this.cullManager = null;
            this.particlesManager = null;
            this.gpuStatus = null;
            this._contextLostBound = false;
        }

        getGpuStatus() {
            return this.gpuStatus;
        }

        _notifyGpuAccelerationStatus() {
            if (!this.gpuStatus) return;
            if (typeof window !== 'undefined') {
                window.gpuAccelerationStatus = this.gpuStatus;
            }
            if (typeof syncGpuDiagnosticsUI === 'function') {
                syncGpuDiagnosticsUI(this.gpuStatus);
            }
            if (!this.gpuStatus.hardwareAccelerated && this.gpuStatus.reason !== 'webgl_unavailable' && typeof showHardwareAccelerationWarning === 'function') {
                showHardwareAccelerationWarning(this.gpuStatus);
            }
        }

        init() {
            if (typeof PIXI === 'undefined' || typeof document === 'undefined') {
                this.isActive = false;
                return false;
            }

            try {
                let pixiCanvas = document.getElementById('pixiCanvas');
                if (!pixiCanvas) {
                    pixiCanvas = document.createElement('canvas');
                    pixiCanvas.id = 'pixiCanvas';
                    pixiCanvas.style.cssText = 'display:block;position:fixed;inset:0;width:100vw;height:100vh;z-index:0;pointer-events:none;';
                    document.body.appendChild(pixiCanvas);
                }
                this.pixiCanvas = pixiCanvas;

                const isIntegratedOrLaptop = RendererPixi.isIntegratedOrLaptop();
                this._isIntegrated = isIntegratedOrLaptop;
                // Global 1x Resolution Standard:
                // The game strictly renders at 1x resolution globally no matter what (DPR clamped to 1.0 across all hardware/platforms)
                this.dpr = 1.0;
                this.width = window.innerWidth;
                this.height = window.innerHeight;

                let bgHex = 0xedd99d;
                if (typeof arenaTheme !== 'undefined') {
                    if (arenaTheme === 'sand_dark') bgHex = 0xb78c4d;
                    else if (arenaTheme === 'deep_sea') bgHex = 0x081a2e;
                    else if (arenaTheme === 'abyss') bgHex = 0x020617;
                    else if (arenaTheme === 'grid_debug') bgHex = 0xc4c4c4;
                }

                this.app = new PIXI.Application({
                    view: this.pixiCanvas,
                    width: this.width,
                    height: this.height,
                    resolution: this.dpr,
                    autoDensity: true,
                    backgroundColor: bgHex,
                    powerPreference: 'high-performance',
                    // Single master gameLoop drives rendering at display refresh rate (60/120Hz+);
                    // disable Pixi's internal ticker to prevent a duplicate render() pass each frame.
                    autoStart: false,
                    // Disable 4x MSAA backbuffer allocation: worldContainer is rendered into a non-multisampled
                    // post-processing FBO, so canvas MSAA is purely wasted fill-rate & resolve overhead in Edge/D3D11.
                    antialias: false
                });
                if (this.app && this.app.ticker && typeof this.app.ticker.stop === 'function') {
                    this.app.ticker.stop();
                }

                if (PixiUtils && typeof PixiUtils.setRenderer === 'function' && this.app && this.app.renderer) {
                    PixiUtils.setRenderer(this.app.renderer);
                }

                if (this.app && this.app.renderer && this.app.renderer.gl) {
                    const gl = this.app.renderer.gl;
                    this.gpuStatus = RendererPixi.inspectWebGLAcceleration(gl, true);
                    console.log(`[RendererPixi] GPU Context: ${this.gpuStatus.vendor} - ${this.gpuStatus.renderer} (WebGL${this.gpuStatus.webglVersion || 1}, HW Accel: ${this.gpuStatus.hardwareAccelerated})`);
                    if (!this.gpuStatus.hardwareAccelerated) {
                        console.warn(`[RendererPixi] Notice: 3D hardware acceleration degraded (${this.gpuStatus.reason}). Verify hardware acceleration is enabled in your browser settings.`);
                    }
                    if (RendererPixi.isIntegratedOrLaptop(this.gpuStatus.renderer)) {
                        this._isIntegrated = true;
                    }
                    // Global 1x Resolution Standard: ensure DPR and renderer resolution are strictly 1.0 globally
                    if (this.dpr !== 1.0) {
                        this.dpr = 1.0;
                    }
                    if (this.app && this.app.renderer && this.app.renderer.resolution !== 1.0) {
                        this.app.renderer.resolution = 1.0;
                        this.app.renderer.resize(this.width, this.height);
                    }
                } else {
                    this.gpuStatus = RendererPixi.inspectWebGLAcceleration(null, true);
                }

                if (this.pixiCanvas && typeof this.pixiCanvas.addEventListener === 'function' && !this._contextLostBound) {
                    this._contextLostBound = true;
                    this.pixiCanvas.addEventListener('webglcontextlost', (e) => {
                        if (e && typeof e.preventDefault === 'function') e.preventDefault();
                        this.gpuStatus = Object.assign({}, this.gpuStatus || {}, {
                            hardwareAccelerated: false,
                            reason: 'context_lost'
                        });
                        console.warn('[RendererPixi] WebGL context lost! 3D hardware acceleration interrupted.');
                        this._notifyGpuAccelerationStatus();
                    });
                }

                // Construct Root Scene Graph & Layer Hierarchy
                this.worldContainer = new PIXI.Container();
                if (this.app && this.app.screen) {
                    this.worldContainer.filterArea = this.app.screen;
                }
                this.environmentLayer = new PIXI.Container();
                this.floorLayer = new PIXI.Container();
                this.propShadowLayer = new PIXI.Container();
                this.propLayer = new PIXI.Container();
                this.foliageLayer = new PIXI.Container();
                this.movingObjectsLayer = new PIXI.Container();
                this.shadowLayer = new PIXI.Container();
                this.ambientLayer = new PIXI.Container();
                this.ragdollLayer = new PIXI.Container();
                this.whaleLayer = new PIXI.Container();
                this.foliageForegroundLayer = new PIXI.Container();
                this.particleLayer = new PIXI.Container();
                this.fxLayer = new PIXI.Container();
                this.worldUiLayer = new PIXI.Container();
                this.screenOverlayLayer = new PIXI.Container();

                // Append layers to worldContainer matching strict painter's draw order
                this.environmentLayer.addChild(this.floorLayer);
                this.environmentLayer.addChild(this.propShadowLayer);
                this.environmentLayer.addChild(this.propLayer);
                this.environmentLayer.addChild(this.foliageLayer);
                this.worldContainer.addChild(this.environmentLayer);
                this.movingObjectsLayer.addChild(this.shadowLayer);
                this.movingObjectsLayer.addChild(this.ambientLayer);
                this.movingObjectsLayer.addChild(this.ragdollLayer);
                this.movingObjectsLayer.addChild(this.whaleLayer);
                this.movingObjectsLayer.addChild(this.particleLayer);
                this.movingObjectsLayer.addChild(this.fxLayer);
                this.worldContainer.addChild(this.movingObjectsLayer);
                this.extrusionLayer = new PIXI.Container();
                this.worldContainer.addChild(this.extrusionLayer);
                this.worldContainer.addChild(this.foliageForegroundLayer);
                this.worldContainer.addChild(this.worldUiLayer);

                this.app.stage.addChild(this.worldContainer);
                this.app.stage.addChild(this.screenOverlayLayer);

                // Hardware-Accelerated Batched Vector Graphics Nodes
                this.borderGraphics = new PIXI.Graphics();
                this.floorLayer.addChild(this.borderGraphics);

                this.shadowGraphics = new PIXI.Graphics();
                this.shadowLayer.addChild(this.shadowGraphics);
                this.projectileShadowContainer = new PIXI.Container();
                this.shadowLayer.addChild(this.projectileShadowContainer);
                if (PixiUtils && typeof PixiUtils.createSpritePool === 'function') {
                    this.shadowGraphics._projShadowPool = PixiUtils.createSpritePool(this.projectileShadowContainer);
                }
                this.grabbableShadowGraphics = new PIXI.Graphics();
                this.shadowLayer.addChild(this.grabbableShadowGraphics);

                this.foliageGraphics = new PIXI.Graphics();
                this.foliageLayer.addChild(this.foliageGraphics);

                this.foliageForegroundGraphics = new PIXI.Graphics();
                this.foliageForegroundLayer.addChild(this.foliageForegroundGraphics);

                this.faunaGraphics = new PIXI.Graphics();
                this.ambientLayer.addChild(this.faunaGraphics);

                this.particleGraphics = new PIXI.Graphics();
                this.particleLayer.addChild(this.particleGraphics);

                this.bloodGraphics = new PIXI.Graphics();
                this.particleLayer.addChild(this.bloodGraphics);

                this.bubbleGraphics = new PIXI.Graphics();
                this.fxLayer.addChild(this.bubbleGraphics);

                this.electricGraphics = new PIXI.Graphics();
                this.fxLayer.addChild(this.electricGraphics);

                this.antennaGraphics = new PIXI.Graphics();
                this.fxLayer.addChild(this.antennaGraphics);

                this.slashGraphics = new PIXI.Graphics();
                this.fxLayer.addChild(this.slashGraphics);

                this.siltGraphics = new PIXI.Graphics();
                this.particleLayer.addChild(this.siltGraphics);

                this.xpOrbGraphics = new PIXI.Graphics();
                this.particleLayer.addChild(this.xpOrbGraphics);

                this.projectileGraphics = new PIXI.Graphics();
                this.fxLayer.addChild(this.projectileGraphics);
                this.projectileSpriteContainer = new PIXI.Container();
                this.fxLayer.addChild(this.projectileSpriteContainer);
                if (PixiUtils && typeof PixiUtils.createSpritePool === 'function') {
                    this.projectileGraphics._projSpritePool = PixiUtils.createSpritePool(this.projectileSpriteContainer);
                }
                this.grabbableGlowContainer = new PIXI.Container();
                this.ragdollLayer.addChild(this.grabbableGlowContainer);
                this.grabbableFloorGraphics = new PIXI.Graphics();
                this.ragdollLayer.addChild(this.grabbableFloorGraphics);
                this.grabbableGraphics = new PIXI.Graphics();
                this.fxLayer.addChild(this.grabbableGraphics);
                if (PixiUtils && typeof PixiUtils.createSpritePool === 'function') {
                    this.grabbableGraphics._glowPool = PixiUtils.createSpritePool(this.grabbableGlowContainer);
                }

                this.overlayGraphics = new PIXI.Graphics();
                this.screenOverlayLayer.addChild(this.overlayGraphics);
                this.reticleSpriteContainer = new PIXI.Container();
                this.screenOverlayLayer.addChild(this.reticleSpriteContainer);
                if (PixiUtils && typeof PixiUtils.createSpritePool === 'function') {
                    this.overlayGraphics._reticleSpritePool = PixiUtils.createSpritePool(this.reticleSpriteContainer);
                }

                // Instantiate Modular Subsystem Managers
                const FloorMgr = (typeof PixiFloorManager === 'function') ? PixiFloorManager : (typeof root !== 'undefined' ? root.PixiFloorManager : null);
                const PropMgr = (typeof PixiPropManager === 'function') ? PixiPropManager : (typeof root !== 'undefined' ? root.PixiPropManager : null);
                const FaunaMgr = (typeof PixiFaunaManager === 'function') ? PixiFaunaManager : (typeof root !== 'undefined' ? root.PixiFaunaManager : null);
                const EntityMgr = (typeof PixiEntityManager === 'function') ? PixiEntityManager : (typeof root !== 'undefined' ? root.PixiEntityManager : null);
                const VFXMgr = (typeof PixiVFXManager === 'function') ? PixiVFXManager : (typeof root !== 'undefined' ? root.PixiVFXManager : null);
                const OverlayMgr = (typeof PixiOverlayManager === 'function') ? PixiOverlayManager : (typeof root !== 'undefined' ? root.PixiOverlayManager : null);
                const ViewportMgr = (typeof PixiViewportManager === 'function') ? PixiViewportManager : (typeof root !== 'undefined' ? root.PixiViewportManager : null);
                const CullMgr = (typeof PixiCullManager === 'function') ? PixiCullManager : (typeof root !== 'undefined' ? root.PixiCullManager : null);
                const ParticlesMgr = (typeof PixiParticlesManager === 'function') ? PixiParticlesManager : (typeof root !== 'undefined' ? root.PixiParticlesManager : null);

                if (FloorMgr) {
                    this.floorManager = new FloorMgr(this.app, this.floorLayer, this.borderGraphics, this.dpr);
                }
                if (PropMgr) {
                    this.propManager = new PropMgr(this.propLayer, this.foliageGraphics, this.foliageForegroundGraphics, this.dpr, this.propShadowLayer, this.app);
                    if (typeof this.propManager.setExtrusionLayer === 'function') {
                        this.propManager.setExtrusionLayer(this.extrusionLayer);
                    }
                }
                if (FaunaMgr) {
                    this.faunaManager = new FaunaMgr(this.faunaGraphics, this.dpr);
                }
                if (EntityMgr) {
                    this.entityManager = new EntityMgr(this.whaleLayer, this.shadowLayer, this.ragdollLayer, this.particleGraphics, this.dpr);
                }
                if (VFXMgr) {
                    this.vfxManager = new VFXMgr(this.particleLayer, this.fxLayer, {
                        particleGraphics: this.particleGraphics,
                        bloodGraphics: this.bloodGraphics,
                        bubbleGraphics: this.bubbleGraphics,
                        electricGraphics: this.electricGraphics,
                        antennaGraphics: this.antennaGraphics,
                        slashGraphics: this.slashGraphics,
                        siltGraphics: this.siltGraphics
                    }, this.dpr);
                }
                if (OverlayMgr) {
                    this.overlayManager = new OverlayMgr(this.screenOverlayLayer, this.worldUiLayer, this.shadowGraphics, this.overlayGraphics, this.worldContainer, this.dpr);
                    this.overlayManager.resize(this.width, this.height);
                }
                if (ViewportMgr) {
                    this.viewportManager = new ViewportMgr(this.app, this.worldContainer, this.dpr);
                }
                if (CullMgr) {
                    this.cullManager = new CullMgr(300);
                    this.cullManager.addContainer(this.propLayer);
                    this.cullManager.addContainer(this.propShadowLayer);
                    this.cullManager.addContainer(this.ragdollLayer);
                }
                if (ParticlesMgr) {
                    this.particlesManager = new ParticlesMgr(this.particleLayer, this.fxLayer, this.dpr);
                }

                // Initial arena floor bake
                if (this.floorManager) {
                    this.floorManager.rebuildFloor();
                    if (this.overlayManager && typeof this.overlayManager.setFloorWaterIntegrated === 'function') {
                        this.overlayManager.setFloorWaterIntegrated(typeof this.floorManager.hasWaterShader === 'function' && this.floorManager.hasWaterShader());
                    }
                }

                this.isActive = true;
                this._notifyGpuAccelerationStatus();

                console.log(`[RendererPixi] Pure PixiJS WebGL Engine Active (DPR: ${this.dpr}, GPU-Batched Particles Enabled)`);
                return true;
            } catch (err) {
                console.error('[RendererPixi] WebGL initialization failed (WebGL is required):', err);
                this.isActive = false;
                this.gpuStatus = RendererPixi.inspectWebGLAcceleration(null, false);
                this._notifyGpuAccelerationStatus();
                if (typeof document !== 'undefined') {
                    const errOverlay = document.getElementById('webglErrorOverlay');
                    if (errOverlay && errOverlay.classList) {
                        errOverlay.classList.remove('hidden');
                    }
                }
                return false;
            }
        }

        resize(w, h) {
            this.width = w;
            this.height = h;
            // Global 1x Resolution Standard:
            // The game strictly renders at 1x resolution globally no matter what (DPR clamped to 1.0 across all hardware/platforms)
            const newDpr = 1.0;
            if (newDpr !== this.dpr) {
                this.dpr = newDpr;
                if (this.app && this.app.renderer) {
                    this.app.renderer.resolution = newDpr;
                }
                if (this.entityManager && typeof this.entityManager.setDpr === 'function') this.entityManager.setDpr(newDpr);
                if (this.propManager && typeof this.propManager.setDpr === 'function') this.propManager.setDpr(newDpr);
                if (this.faunaManager && typeof this.faunaManager.setDpr === 'function') this.faunaManager.setDpr(newDpr);
                if (this.viewportManager && typeof this.viewportManager.setDpr === 'function') this.viewportManager.setDpr(newDpr);
                if (this.overlayManager && typeof this.overlayManager.setDpr === 'function') this.overlayManager.setDpr(newDpr);
                if (this.vfxManager && typeof this.vfxManager.setDpr === 'function') this.vfxManager.setDpr(newDpr);
            }
            if (this.app && this.app.renderer) {
                if (this.app.renderer.resolution !== 1.0) {
                    this.app.renderer.resolution = 1.0;
                }
                this.app.renderer.resize(w, h);
            }
            if (this.worldContainer && this.app && this.app.screen) {
                this.worldContainer.filterArea = this.app.screen;
            }
            if (this.overlayManager) {
                this.overlayManager.resize(w, h);
            }
            if (this.viewportManager) {
                this.viewportManager.resize(w, h);
            }
        }

        render(camera, width, height, dt = 0.016) {
            if (!this.isActive || !this.app) return;

            // 0. Dynamic Camera Viewport Sync (Lag, Lead, Dynamic Zoom & Shake via pixi-viewport & GSAP)
            if (this.viewportManager) {
                const activePlayer = (typeof player !== 'undefined' && player)
                    ? player
                    : ((typeof entities !== 'undefined' && entities) ? (entities.find(e => e.isPlayer) || entities[0]) : null);
                const isDead = activePlayer ? Boolean(activePlayer.isDead) : false;
                const ragdollPiece = (typeof playerHeadRagdoll !== 'undefined' && playerHeadRagdoll) ? playerHeadRagdoll : null;
                this.viewportManager.updateCamera(camera, width, height, dt, activePlayer, isDead, ragdollPiece, false);
            } else {
                this.worldContainer.position.set(-camera.x, -camera.y);
            }

            // 0b. 2D Spatial-Hash Frustum Culling via pixi-cull
            if (this.cullManager) {
                this.cullManager.cull(camera, width, height);
            }

            // Check dynamic arena resize, theme, mode or team side changes
            const currentTheme = (typeof arenaTheme !== 'undefined') ? arenaTheme : 'sand_light';
            const currentArenaW = (typeof ARENA_WIDTH !== 'undefined') ? ARENA_WIDTH : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400);
            const currentArenaH = (typeof ARENA_HEIGHT !== 'undefined') ? ARENA_HEIGHT : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400);
            const curMode = (typeof currentMode !== 'undefined') ? currentMode : 'FFA';
            const curLeftTeam = (typeof dodgeballLeftTeam !== 'undefined') ? dodgeballLeftTeam : 1;
            if (this.floorManager && (
                this.floorManager.currentFloorTheme !== currentTheme || 
                this.floorManager.currentFloorArenaWidth !== currentArenaW ||
                this.floorManager.currentFloorArenaHeight !== currentArenaH ||
                this.floorManager.currentFloorMode !== curMode ||
                this.floorManager.currentFloorLeftTeam !== curLeftTeam
            )) {
                this.floorManager.rebuildFloor();
                if (this.overlayManager && typeof this.overlayManager.setFloorWaterIntegrated === 'function') {
                    this.overlayManager.setFloorWaterIntegrated(typeof this.floorManager.hasWaterShader === 'function' && this.floorManager.hasWaterShader());
                }
            }

            // 1. Props & Obstacles (includes radial extrusion rendered above whales)
            if (this.propManager) {
                const activePForProps = (typeof player !== 'undefined' && player) ? player : null;
                this.propManager.updateProps(camera, width, height, dt, activePForProps, this.worldContainer);
                this.propManager.updateFoliage(camera, width, height);
            }

            // 2. Realistic Fish & Mechanical IK Crabs
            if (this.faunaManager) {
                this.faunaManager.updateFauna(camera, width, height);
            }

            // 3. Dynamic Point Lights & Bloom (Angler fish & mothership beacons)
            if (this.overlayManager) {
                this.overlayManager.updatePointLights(camera, width, height);
            }

            // 3b. Harpoon, Rope & Dodgeball Ground Shadows (elevation and seabed floor contact)
            if (this.shadowGraphics) {
                const shadPool = this.shadowGraphics._projShadowPool;
                if (shadPool && PixiUtils && PixiUtils.beginSpritePool) PixiUtils.beginSpritePool(shadPool);
                if (typeof projectileManager !== 'undefined' && projectileManager && typeof projectileManager.renderPixiShadows === 'function') {
                    projectileManager.renderPixiShadows(this.shadowGraphics, camera, width, height);
                }
                if (typeof renderPixiDodgeballShadows === 'function') {
                    renderPixiDodgeballShadows(this.shadowGraphics, camera, width, height);
                }
                if (shadPool && PixiUtils && PixiUtils.endSpritePool) PixiUtils.endSpritePool(shadPool);
            }
            if (this.grabbableShadowGraphics && typeof renderPixiGrabbableItemShadows === 'function') {
                renderPixiGrabbableItemShadows(this.grabbableShadowGraphics, camera, width, height);
            }

            // 4. Severed Ragdoll Pieces (with floor descent shadows & unified floorDepth shaders)
            const viewScale = (this.worldContainer && this.worldContainer.scale) ? this.worldContainer.scale.x : 1.0;
            const viewX = this.worldContainer ? this.worldContainer.x : -(camera ? camera.x : 0);
            const viewY = this.worldContainer ? this.worldContainer.y : -(camera ? camera.y : 0);
            if (this.entityManager) {
                if (this.entityManager.ragdollManager && typeof this.entityManager.ragdollManager.setViewTransform === 'function') {
                    this.entityManager.ragdollManager.setViewTransform(viewX, viewY, viewScale);
                }
                this.entityManager.updateRagdolls(camera, width, height);
                // 5. Live Narwhals (3D Z-Elevation & Speed-Proportional Dash Blur)
                this.entityManager.updateWhales(camera, width, height);
            }

            // 5b. Pulsating Minecraft-style XP Orbs & Dead Fish Corpses
            if (this.xpOrbGraphics && typeof renderPixiXpOrbs === 'function') {
                renderPixiXpOrbs(this.xpOrbGraphics, camera, width, height);
            }

            // 5c. Modular Projectiles (Airborne Harpoons, Single-Flue Barbs & Braided Rope Tethers) & Dodgeballs
            if (this.projectileGraphics) {
                const projPool = this.projectileGraphics._projSpritePool;
                if (projPool && PixiUtils && PixiUtils.beginSpritePool) PixiUtils.beginSpritePool(projPool);
                if (typeof projectileManager !== 'undefined' && projectileManager && typeof projectileManager.renderPixi === 'function') {
                    projectileManager.renderPixi(this.projectileGraphics, camera, width, height);
                } else if (this.projectileGraphics._hasVectorContent) {
                    this.projectileGraphics.clear();
                    this.projectileGraphics._hasVectorContent = false;
                }
                if (typeof setDodgeballViewTransform === 'function') {
                    setDodgeballViewTransform(viewX, viewY, viewScale);
                }
                if (typeof setGrabbableViewTransform === 'function') {
                    setGrabbableViewTransform(viewX, viewY, viewScale);
                }
                if (typeof renderPixiDodgeballs === 'function') {
                    renderPixiDodgeballs(this.projectileGraphics, camera, width, height);
                }
                if (projPool && PixiUtils && PixiUtils.endSpritePool) PixiUtils.endSpritePool(projPool);
            }
            if (this.grabbableGraphics && typeof renderPixiGrabbableItems === 'function') {
                const glowPool = this.grabbableGraphics._glowPool;
                if (this.grabbableGlowContainer) this.grabbableGlowContainer.visible = true;
                if (glowPool && PixiUtils && PixiUtils.beginSpritePool) PixiUtils.beginSpritePool(glowPool);
                renderPixiGrabbableItems(this.grabbableGraphics, camera, width, height, this.grabbableFloorGraphics);
                if (glowPool && PixiUtils && PixiUtils.endSpritePool) PixiUtils.endSpritePool(glowPool);
            }

            // 6. GPU-Batched Particles (Blood Droplets, Bubbles, Lightning Arcs & Slice FX)
            if (this.vfxManager) {
                this.vfxManager.updateParticles(camera, width, height);
            }

            // 6b. PixiParticles Emitter Streaming (Blood Splatters, Cavitation Bubbles, Silt & Sparks)
            if (this.particlesManager) {
                this.particlesManager.update(dt);
            }

            // 7. World UI Floating Combat Notices & Moving-Object Daze Distance Blur
            if (this.overlayManager) {
                this.overlayManager.updateWorldUi();
                const activeP = (typeof player !== 'undefined' && player && !player.isDead) ? player : null;
                const wcScale = (this.worldContainer && this.worldContainer.scale) ? this.worldContainer.scale.x : 1.0;
                const wcX = this.worldContainer ? this.worldContainer.x : -(camera ? camera.x : 0);
                const wcY = this.worldContainer ? this.worldContainer.y : -(camera ? camera.y : 0);
                const pScreenX = activeP ? (activeP.x * wcScale + wcX) : (width * 0.5);
                const pScreenY = activeP ? (activeP.y * wcScale + wcY) : (height * 0.5);

                // 8. Screen Overlays, Water Shaders, Smooth Radial Depth Vignette & Head-Ink Blotches
                this.overlayManager.updateScreenOverlay(width, height, dt, pScreenX, pScreenY);

                if (typeof this.overlayManager.updateDazeBlur === 'function') {
                    const blurStrength = (typeof this.overlayManager.getActiveUnfocusedBlurStrength === 'function')
                        ? this.overlayManager.getActiveUnfocusedBlurStrength()
                        : ((typeof this.overlayManager.getActiveDazeStrength === 'function')
                            ? this.overlayManager.getActiveDazeStrength()
                            : 0.0);
                    const entityBlur = (typeof entityBlurAmount === 'number')
                        ? entityBlurAmount
                        : (this.overlayManager.entityBlurStrength !== undefined ? this.overlayManager.entityBlurStrength : 0.0);
                    this.overlayManager.updateDazeBlur(
                        this.movingObjectsLayer,
                        width,
                        height,
                        pScreenX,
                        pScreenY,
                        blurStrength,
                        this.app ? this.app.screen : null,
                        entityBlur
                    );
                }
                if (typeof this.overlayManager.updateEnvironmentBlur === 'function') {
                    const envBlur = (typeof environmentBlurAmount === 'number')
                        ? environmentBlurAmount
                        : (this.overlayManager.environmentBlurStrength !== undefined ? this.overlayManager.environmentBlurStrength : 0.0);
                    const hasFgFoliage = (typeof foliageEnabled === 'undefined' || foliageEnabled) &&
                        this.foliageForegroundGraphics && this.foliageForegroundGraphics.visible !== false;
                    this.overlayManager.updateEnvironmentBlur(
                        this.environmentLayer,
                        hasFgFoliage ? this.foliageForegroundLayer : null,
                        envBlur,
                        this.app ? this.app.screen : null
                    );
                    if (!hasFgFoliage && this.foliageForegroundLayer && this.foliageForegroundLayer.filters !== null) {
                        this.foliageForegroundLayer.filters = null;
                        this.foliageForegroundLayer.filterArea = null;
                    }
                }
                if (typeof this.overlayManager.updateFloorDepth === 'function') {
                    const floorWaterIntegrated = Boolean(this.floorManager && typeof this.floorManager.hasWaterShader === 'function' && this.floorManager.hasWaterShader());
                    if (!floorWaterIntegrated) {
                        const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
                        const screenArea = this.app ? this.app.screen : null;
                        this.overlayManager.updateFloorDepth(this.floorLayer, groundDepth, screenArea, width, height);
                    } else if (this.floorLayer && this.floorLayer.filters !== null && this.floorLayer.filters !== undefined) {
                        this.floorLayer.filters = null;
                        this.floorLayer.filterArea = null;
                    }
                    // Static seabed shadows/decor skip full-screen FBO blur/ripple pass for 2x saved screen-space FBOs
                    if (this.propShadowLayer && this.propShadowLayer.filters !== null && this.propShadowLayer.filters !== undefined) {
                        this.propShadowLayer.filters = null;
                        this.propShadowLayer.filterArea = null;
                    }
                }

                // 8b. Modular Projectile Screen Reticle (Harpoon Whale & Dodgeball Aim Reticle)
                if (this.overlayGraphics) {
                    const retPool = this.overlayGraphics._reticleSpritePool;
                    if (retPool && PixiUtils && PixiUtils.beginSpritePool) PixiUtils.beginSpritePool(retPool);
                    // Precompute controller indicator state so Dodgeball's dashed trajectory clips cleanly to the live console cursor
                    const preCtrlState = (this.overlayManager && typeof this.overlayManager.computeControllerIndicatorState === 'function')
                        ? this.overlayManager.computeControllerIndicatorState(camera, width, height, null, dt, pScreenX, pScreenY, wcScale)
                        : null;
                    if (typeof projectileManager !== 'undefined' && projectileManager && typeof projectileManager.renderPixiReticle === 'function') {
                        projectileManager.renderPixiReticle(this.overlayGraphics, camera, width, height);
                    } else if (typeof renderPixiDodgeballReticle === 'function') {
                        renderPixiDodgeballReticle(this.overlayGraphics, camera, width, height);
                    }
                    if (this.overlayManager && typeof this.overlayManager.renderControllerIndicators === 'function') {
                        this.overlayManager.renderControllerIndicators(this.overlayGraphics, camera, width, height, dt, pScreenX, pScreenY, wcScale, preCtrlState);
                    }
                    if (retPool && PixiUtils && PixiUtils.endSpritePool) PixiUtils.endSpritePool(retPool);
                }
            }

            if (this.floorManager && typeof this.floorManager.updateWaterShader === 'function') {
                this.floorManager.updateWaterShader(this.overlayManager ? this.overlayManager.internalTime : 0, width, height, this.worldContainer, camera);
            }

            // GPU Render Tick
            this.app.render();
        }

        destroy() {
            if (this.floorManager) this.floorManager.destroy();
            if (this.propManager) this.propManager.destroy();
            if (this.faunaManager) this.faunaManager.destroy();
            if (this.entityManager) this.entityManager.destroy();
            if (this.vfxManager) this.vfxManager.destroy();
            if (this.overlayManager) this.overlayManager.destroy();
            if (this.viewportManager) this.viewportManager.destroy();
            if (this.cullManager) this.cullManager.destroy();
            if (this.particlesManager) this.particlesManager.destroy();
            if (this.xpOrbGraphics) {
                this.xpOrbGraphics.destroy();
                this.xpOrbGraphics = null;
            }
            if (this.shadowGraphics && this.shadowGraphics._projShadowPool && PixiUtils && PixiUtils.destroySpritePool) {
                PixiUtils.destroySpritePool(this.shadowGraphics._projShadowPool);
                this.shadowGraphics._projShadowPool = null;
            }
            if (this.projectileGraphics) {
                if (this.projectileGraphics._projSpritePool && PixiUtils && PixiUtils.destroySpritePool) {
                    PixiUtils.destroySpritePool(this.projectileGraphics._projSpritePool);
                    this.projectileGraphics._projSpritePool = null;
                }
                if (this.fxLayer && typeof this.fxLayer.removeChild === 'function') {
                    this.fxLayer.removeChild(this.projectileGraphics);
                }
                this.projectileGraphics.destroy();
                this.projectileGraphics = null;
            }
            if (this.grabbableShadowGraphics) {
                if (this.shadowLayer && typeof this.shadowLayer.removeChild === 'function') {
                    this.shadowLayer.removeChild(this.grabbableShadowGraphics);
                }
                this.grabbableShadowGraphics.destroy();
                this.grabbableShadowGraphics = null;
            }
            if (this.grabbableFloorGraphics) {
                this.grabbableFloorGraphics.filters = null;
                this.grabbableFloorGraphics.filterArea = null;
                if (this.ragdollLayer && typeof this.ragdollLayer.removeChild === 'function') {
                    this.ragdollLayer.removeChild(this.grabbableFloorGraphics);
                }
                this.grabbableFloorGraphics.destroy();
                this.grabbableFloorGraphics = null;
            }
            if (this.grabbableGraphics) {
                if (this.grabbableGraphics._glowPool && PixiUtils && PixiUtils.destroySpritePool) {
                    PixiUtils.destroySpritePool(this.grabbableGraphics._glowPool);
                    this.grabbableGraphics._glowPool = null;
                }
                if (this.fxLayer && typeof this.fxLayer.removeChild === 'function') {
                    this.fxLayer.removeChild(this.grabbableGraphics);
                }
                this.grabbableGraphics.destroy();
                this.grabbableGraphics = null;
            }
            if (this.grabbableGlowContainer) {
                if (this.ragdollLayer && typeof this.ragdollLayer.removeChild === 'function') {
                    this.ragdollLayer.removeChild(this.grabbableGlowContainer);
                }
                this.grabbableGlowContainer.destroy();
                this.grabbableGlowContainer = null;
            }
            if (this.overlayGraphics && this.overlayGraphics._reticleSpritePool && PixiUtils && PixiUtils.destroySpritePool) {
                PixiUtils.destroySpritePool(this.overlayGraphics._reticleSpritePool);
                this.overlayGraphics._reticleSpritePool = null;
            }

            if (this.environmentLayer) {
                this.environmentLayer.filters = null;
                this.environmentLayer.filterArea = null;
                this.environmentLayer = null;
            }
            if (this.foliageForegroundLayer) {
                this.foliageForegroundLayer.filters = null;
                this.foliageForegroundLayer.filterArea = null;
            }
            if (this.movingObjectsLayer) {
                this.movingObjectsLayer.filters = null;
                this.movingObjectsLayer.filterArea = null;
                this.movingObjectsLayer = null;
            }
            if (this.app) {
                this.app.destroy(true, { children: true, texture: true, baseTexture: true });
                this.app = null;
            }
            if (PixiUtils && typeof PixiUtils.setRenderer === 'function') {
                PixiUtils.setRenderer(null);
            }
            this.isActive = false;
        }
    }

    return RendererPixi;
}));
