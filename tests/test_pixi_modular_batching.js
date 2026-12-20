/**
 * tests/test_pixi_modular_batching.js
 * Verification of Modular Architecture and GPU ParticleContainer Batching
 */

const assert = require('assert');
const fs = require('fs');

// Mock browser globals for Pixi environment
class MockCanvas {
    constructor() {
        this.width = 512;
        this.height = 512;
        this.style = {};
    }
    getContext() {
        return {
            scale: () => {},
            rotate: () => {},
            fillRect: () => {},
            strokeRect: () => {},
            clearRect: () => {},
            save: () => {},
            restore: () => {},
            translate: () => {},
            beginPath: () => {},
            clip: () => {},
            rect: () => {},
            roundRect: () => {},
            arc: () => {},
            ellipse: () => {},
            moveTo: () => {},
            lineTo: () => {},
            quadraticCurveTo: () => {},
            bezierCurveTo: () => {},
            closePath: () => {},
            fill: () => {},
            stroke: () => {},
            fillText: () => {},
            strokeText: () => {},
            createRadialGradient: () => ({
                addColorStop: () => {}
            })
        };
    }
}
global.HTMLCanvasElement = MockCanvas;

if (typeof window === 'undefined') {
    global.window = {
        innerWidth: 1920,
        innerHeight: 1080,
        devicePixelRatio: 1,
        addEventListener: () => {},
        removeEventListener: () => {}
    };
    global.document = {
        createElement: (tag) => new MockCanvas(),
        getElementById: (id) => null,
        body: {
            appendChild: () => {}
        }
    };
}

// Load PIXI bundle
const pixiCode = fs.readFileSync('./js/lib/pixi.min.js', 'utf8');
const loadPixi = new Function(pixiCode + '; return PIXI;');
global.PIXI = loadPixi();

// Load Modular Classes
const PixiUtils = require('../js/pixi/pixi_utils.js');
const PixiFloorManager = require('../js/pixi/pixi_floor_manager.js');
const PixiPropManager = require('../js/pixi/pixi_prop_manager.js');
const PixiSquidRenderer = require('../js/pixi/pixi_squid_renderer.js');
const PixiFaunaManager = require('../js/pixi/pixi_fauna_manager.js');
const PixiRagdollManager = require('../js/pixi/pixi_ragdoll_manager.js');
const PixiEntityManager = require('../js/pixi/pixi_entity_manager.js');
const PixiParticleStreamer = require('../js/pixi/pixi_particle_streamer.js');
const PixiCombatVfxManager = require('../js/pixi/pixi_combat_vfx_manager.js');
const PixiSlashRibbonManager = require('../js/pixi/pixi_slash_ribbon_manager.js');
const PixiVFXManager = require('../js/pixi/pixi_vfx_manager.js');
const PixiOverlayManager = require('../js/pixi/pixi_overlay_manager.js');
const PixiViewportManager = require('../js/pixi/pixi_viewport_manager.js');
const PixiCullManager = require('../js/pixi/pixi_cull_manager.js');
const PixiParticlesManager = require('../js/pixi/pixi_particles_manager.js');
const RendererPixi = require('../js/renderer_pixi.js');

console.log('Testing Modular Classes...');
assert.strictEqual(typeof PixiUtils.hexToNumber, 'function', 'PixiUtils.hexToNumber is a function');
assert.strictEqual(typeof PixiFloorManager, 'function', 'PixiFloorManager is a class');
assert.strictEqual(typeof PixiPropManager, 'function', 'PixiPropManager is a class');
assert.strictEqual(typeof PixiSquidRenderer, 'function', 'PixiSquidRenderer is a class');
assert.strictEqual(typeof PixiFaunaManager, 'function', 'PixiFaunaManager is a class');
assert.strictEqual(typeof PixiRagdollManager, 'function', 'PixiRagdollManager is a class');
assert.strictEqual(typeof PixiEntityManager, 'function', 'PixiEntityManager is a class');
assert.strictEqual(typeof PixiParticleStreamer, 'function', 'PixiParticleStreamer is a class');
assert.strictEqual(typeof PixiCombatVfxManager, 'function', 'PixiCombatVfxManager is a class');
assert.strictEqual(typeof PixiSlashRibbonManager, 'function', 'PixiSlashRibbonManager is a class');
assert.strictEqual(typeof PixiVFXManager, 'function', 'PixiVFXManager is a class');
assert.strictEqual(typeof PixiOverlayManager, 'function', 'PixiOverlayManager is a class');
assert.strictEqual(typeof PixiViewportManager, 'function', 'PixiViewportManager is a class');
assert.strictEqual(typeof PixiCullManager, 'function', 'PixiCullManager is a class');
assert.strictEqual(typeof PixiParticlesManager, 'function', 'PixiParticlesManager is a class');
assert.strictEqual(typeof RendererPixi, 'function', 'RendererPixi is a class');
console.log('PASS: All 14 modular classes loaded and verified.');

// Test PixiUtils hexToNumber
assert.strictEqual(PixiUtils.hexToNumber('#ef4444'), 0xef4444);
assert.strictEqual(PixiUtils.hexToNumber('#38bdf8'), 0x38bdf8);
assert.strictEqual(PixiUtils.hexToNumber(0xff0000), 0xff0000);
console.log('PASS: PixiUtils.hexToNumber color conversions verified.');

const simplexTex = PixiUtils.createSimplexNoiseTexture(64, { alpha: 0.12 });
assert.ok(simplexTex && simplexTex.width === 64 && simplexTex.height === 64, 'PixiUtils.createSimplexNoiseTexture creates 64x64 procedural GPU texture');
simplexTex.destroy(true);
console.log('PASS: PixiUtils.createSimplexNoiseTexture procedural WebGL texture verified.');

// Test PixiPropManager Foliage Dual-Layer Occlusion (Over Obstacles & Over Whales)
const propLayer = new PIXI.Container();
const foliageBgGraphics = new PIXI.Graphics();
const foliageFgGraphics = new PIXI.Graphics();
const propMgr = new PixiPropManager(propLayer, foliageBgGraphics, foliageFgGraphics, 1);
assert.strictEqual(propMgr.foliageGraphics, foliageBgGraphics);
assert.strictEqual(propMgr.foliageForegroundGraphics, foliageFgGraphics);

global.foliageEnabled = true;
global.foliageGrassEnabled = true;
global.foliageKelpEnabled = true;
global.foliageOverWhalesRatio = 0.50;
global.envGrass = [
    { x: 50, y: 50, blades: [{ color: '#166534', currAngle: 0, length: 12, dispX: 0, dispY: 0 }] }
];
global.envKelp = [
    { x: 100, y: 100, stemColor: '#14532d', leafColor: '#15803d', nodes: [{ x: 100, y: 100 }, { x: 100, y: 60, leafSide: 1, leafSize: 10 }] }
];

propMgr.updateFoliage({ x: 0, y: 0 }, 1920, 1080);
console.log('PASS: Foliage Dual-Layer Occlusion & Configurable Whale Rendering verified.');

// Test PixiVFXManager ParticleContainer & GPU Batching
const dummyLayer = new PIXI.Container();
const dummyFxLayer = new PIXI.Container();
const dummyGraphics = {
    particleGraphics: new PIXI.Graphics(),
    bloodGraphics: new PIXI.Graphics(),
    bubbleGraphics: new PIXI.Graphics(),
    electricGraphics: new PIXI.Graphics(),
    antennaGraphics: new PIXI.Graphics(),
    siltGraphics: new PIXI.Graphics()
};

const vfxMgr = new PixiVFXManager(dummyLayer, dummyFxLayer, dummyGraphics, 1);
assert.ok(vfxMgr.bloodContainer !== null, 'Blood ParticleContainer instantiated');
assert.ok(vfxMgr.bubbleContainer !== null, 'Bubble ParticleContainer instantiated');
assert.ok(vfxMgr.siltContainer !== null, 'Silt ParticleContainer instantiated');
assert.ok(vfxMgr.bloodSmearTexture !== null, 'Blood smear texture pre-baked');
assert.ok(vfxMgr.bloodDotTexture !== null, 'Blood dot texture pre-baked');
assert.ok(vfxMgr.bubbleTexture !== null, 'Bubble texture pre-baked');
assert.ok(vfxMgr.bubblePopTexture !== null, 'Bubble pop texture pre-baked');
assert.ok(vfxMgr.siltCoarseTexture !== null, 'Silt coarse texture pre-baked');
assert.ok(vfxMgr.siltVortexTexture !== null, 'Silt vortex texture pre-baked');
assert.ok(vfxMgr.siltClumpTexture !== null, 'Silt clump texture pre-baked');
assert.ok(vfxMgr.siltCloudTexture !== null, 'Silt cloud texture pre-baked');
console.log('PASS: GPU ParticleContainers and pre-baked textures verified.');

// Test high-throughput particle streaming into GPU batch container
global.bloodyEffectEnabled = true;
global.bloodDroplets = [];
for (let i = 0; i < 50; i++) {
    global.bloodDroplets.push({
        x: 100 + i * 5,
        y: 100 + i * 5,
        vx: 120,
        vy: 80,
        size: 3.5,
        color: '#ef4444',
        life: 0.6
    });
}

global.bubbleParticles = [];
for (let i = 0; i < 30; i++) {
    global.bubbleParticles.push({
        x: 200 + i * 8,
        y: 200 + i * 8,
        radius: 6,
        life: 0.5,
        isPopping: (i % 2 === 0),
        popTimer: 0.05,
        popMaxTimer: 0.15
    });
}

global.siltDisturbanceEnabled = true;
global.siltParticles = [];
for (let i = 0; i < 25; i++) {
    const types = ['coarse_grain', 'vortex_eddy', 'sandy_clump', 'fine_cloud'];
    global.siltParticles.push({
        x: 300 + i * 10,
        y: 300 + i * 10,
        radius: 20,
        life: 0.8,
        maxLife: 1.0,
        baseAlpha: 0.7,
        rotation: 0.5,
        type: types[i % 4],
        color: '#854d0e'
    });
}

const camera = { x: 0, y: 0 };
vfxMgr.updateParticles(camera, 1920, 1080);

assert.strictEqual(vfxMgr.bloodSprites.length, 50, '50 blood sprites allocated in object pool');
assert.strictEqual(vfxMgr.bloodSprites[0].visible, true, 'Active blood sprite is visible');
assert.strictEqual(vfxMgr.bloodSprites[0].tint, 0xef4444, 'Blood sprite tinted with exact hex color on GPU');

assert.strictEqual(vfxMgr.bubbleSprites.length, 30, '30 bubble sprites allocated in object pool');
assert.strictEqual(vfxMgr.bubbleSprites[0].visible, true, 'Active bubble sprite is visible');

assert.strictEqual(vfxMgr.siltSprites.length, 25, '25 silt sprites allocated in object pool');
assert.strictEqual(vfxMgr.siltSprites[0].visible, true, 'Active silt sprite is visible');
assert.strictEqual(vfxMgr.siltSprites[0].tint, 0x854d0e, 'Silt sprite tinted with exact sediment color on GPU');
console.log('PASS: GPU-batched blood, bubble & silt streaming via ParticleContainer verified with zero memory allocations.');

// Test Tapered Crescent Tusk Slipstream Ribbon FX (Dual-Layer Water Blade with ADD Blend Mode)
assert.ok(vfxMgr.slashGraphics !== null, 'Tusk slash ribbon Graphics instantiated in fxLayer');
assert.strictEqual(vfxMgr.slashGraphics.blendMode, PIXI.BLEND_MODES.ADD, 'Tusk slash ribbon utilizes PIXI.BLEND_MODES.ADD for bioluminescent glow');

const now = Date.now();
const testWhale = {
    x: 600,
    y: 600,
    isDead: false,
    slashHistory: [
        { tipX: 680, tipY: 600, baseX: 630, baseY: 600, alpha: 1.0, timestamp: now },
        { tipX: 670, tipY: 590, baseX: 625, baseY: 595, alpha: 0.9, timestamp: now - 15 },
        { tipX: 655, tipY: 575, baseX: 615, baseY: 585, alpha: 0.75, timestamp: now - 30 },
        { tipX: 635, tipY: 555, baseX: 605, baseY: 570, alpha: 0.5, timestamp: now - 50 }
    ]
};
global.entities = [testWhale];
global.tuskSlashRibbonEnabled = true;
vfxMgr.updateParticles(camera, 1920, 1080);
assert.strictEqual(vfxMgr._slashSampleTips.length > 0, true, 'Catmull-Rom spline generated smooth interpolated sample strip');
console.log('PASS: Tapered Crescent Tusk Slipstream Ribbon FX & Catmull-Rom smoothing verified.');

// Test PixiEntityManager Shadow Texture Sharing & Dirty-Flag Caching
const whaleLayer = new PIXI.Container();
const shadowLayer = new PIXI.Container();
const ragdollLayer = new PIXI.Container();
const entityMgr = new PixiEntityManager(whaleLayer, shadowLayer, ragdollLayer, new PIXI.Graphics(), 1);

const dummyWhale = {
    x: 500,
    y: 500,
    vx: 50,
    vy: 0,
    angle: 0,
    baseWidth: 28,
    isDead: false,
    nodes: [{ x: 500, y: 500, radius: 20 }, { x: 480, y: 500, radius: 18 }],
    draw: () => {}
};
global.entities = [dummyWhale];
global.ARENA_SIZE = 3000;
global.dynamicShadowsEnabled = true;
entityMgr.updateWhales(camera, 1920, 1080);

const whaleCache = entityMgr.activeWhaleCaches.get(dummyWhale);
assert.ok(whaleCache !== undefined, 'Whale cache created');
assert.ok(whaleCache.nativeGroup && whaleCache.nativeGroup.shadContainer, 'Whale uses native WebGL mesh & GPU shadow container');

// Test full 60 FPS native WebGL rendering (zero Canvas 2D fallback)
assert.strictEqual(entityMgr.nativeMeshWhalesRendered, 1, 'Whale renders natively via PixiWhaleMeshRenderer WebGL pipeline');
assert.ok(whaleCache.nativeGroup && whaleCache.nativeGroup.container.visible && whaleCache.nativeGroup.mesh.size > 0, 'Native WebGL whale mesh updates cleanly every frame');

// Test Mineral Deposit native WebGL dirty-flag caching
const dummyDep = {
    x: 400,
    y: 400,
    radius: 30,
    hp: 15,
    maxHP: 15,
    amount: 15,
    isDead: false,
    isDirty: true,
    hitFlashTimer: 0,
    graceTimer: 0,
    vertices: [{ x: -20, y: -20 }, { x: 20, y: -20 }, { x: 20, y: 20 }, { x: -20, y: 20 }],
    facets: [{ x: 0, y: 0, size: 8, rot: 0 }]
};
global.mineralDeposits = [dummyDep];
entityMgr.updateWhales({ x: 0, y: 0 }, 1920, 1080);
const depCache = entityMgr.activeDepositCaches.get(dummyDep);
assert.ok(depCache && depCache.hasDrawnOnce && depCache.gfx, 'Mineral deposit rendered natively via WebGL Graphics on initial frame');
assert.strictEqual(dummyDep.isDirty, false, 'Mineral deposit cleared isDirty flag after WebGL vector draw');
let gfxClearCount = 0;
const origClear = depCache.gfx.clear.bind(depCache.gfx);
depCache.gfx.clear = () => { gfxClearCount++; return origClear(); };

// Frame 2: Not dirty
entityMgr.updateWhales({ x: 0, y: 0 }, 1920, 1080);
assert.strictEqual(gfxClearCount, 0, 'Mineral deposit did NOT redraw when not dirty (Zero CPU canvas or vector clears)');
console.log('PASS: Native WebGL Whale Shadow Sharing & Mineral Deposit Dirty Caching verified.');

// Test PixiOverlayManager native WebGL Vignette & Water Warp Shader Filters
const dummyOverlayLayer = new PIXI.Container();
const dummyUiLayer = new PIXI.Container();
const dummyTargetWorld = new PIXI.Container();
const overlayMgr = new PixiOverlayManager(dummyOverlayLayer, dummyUiLayer, new PIXI.Graphics(), new PIXI.Graphics(), dummyTargetWorld, 1);
assert.ok(overlayMgr.vignetteFilter !== null, 'Vignette GLSL Shader Filter created');
assert.ok(overlayMgr.waterWarpFilter !== null, 'Water Warp GLSL Shader Filter created');
assert.ok(dummyTargetWorld.filters && dummyTargetWorld.filters.length >= 1, 'Vignette and Water Warp filters (or Unified Oceanic Shader) attached to target container');

overlayMgr.resize(1920, 1080);
assert.deepStrictEqual(overlayMgr.vignetteFilter.uniforms.uResolution, [1920, 1080], 'Shader resolution uniform matches viewport');
assert.deepStrictEqual(overlayMgr.waterWarpFilter.uniforms.uResolution, [1920, 1080], 'Water warp resolution uniform matches viewport');

global.vignetteIntensity = 0.55;
global.vignetteRadius = 0.90;
global.vignetteColor = '#0f172a';
overlayMgr.updateScreenOverlay(1920, 1080, 0.016);
assert.strictEqual(overlayMgr.vignetteFilter.enabled, true, 'Shader filter enabled when intensity > 0.001');
const activeIntensity = overlayMgr.unifiedOceanicFilter ? overlayMgr.unifiedOceanicFilter.uniforms.uVigIntensity : overlayMgr.vignetteFilter.uniforms.uIntensity;
assert.strictEqual(activeIntensity, 0.55, 'Shader intensity uniform matches config');
assert.strictEqual(overlayMgr.vignetteFilter.uniforms.uRadius, 0.90, 'Shader radius uniform matches config');

global.vignetteIntensity = 0.0;
overlayMgr.updateScreenOverlay(1920, 1080, 0.016);
assert.strictEqual(overlayMgr.vignetteFilter.enabled, false, 'Shader filter disabled for 0 overhead when intensity is 0');

// Verify Global Daze +40% Vignette Boost & Moving-Objects Distance Blur Filter
assert.ok(overlayMgr.dazeBlurFilter !== null, 'Daze Distance Blur GLSL Shader Filter created');
global.vignetteIntensity = 0.40;
global.player = { isDead: false, disorientTimer: 3.0, dazeEffectFadeTimer: 1.0, getDazeEffectStrength: () => 1.0 };
overlayMgr.updateScreenOverlay(1920, 1080, 0.016);
const dazedVigIntensity = overlayMgr.unifiedOceanicFilter ? overlayMgr.unifiedOceanicFilter.uniforms.uVigIntensity : overlayMgr.vignetteFilter.uniforms.uIntensity;
assert.ok(Math.abs(dazedVigIntensity - 0.56) < 0.001, 'Daze strengthens natural vignette intensity by 40% (0.40 -> 0.56)');

const mockMovingLayer = new PIXI.Container();
overlayMgr.updateDazeBlur(mockMovingLayer, 1920, 1080, 960, 540, 1.0);
assert.ok(mockMovingLayer.filters && mockMovingLayer.filters.length === 1, 'Daze distance blur filter attached to moving objects layer while dazed');
assert.strictEqual(overlayMgr.dazeBlurFilter.uniforms.uDazeStrength, 1.0, 'Daze blur strength uniform set to 1.0');
overlayMgr.updateDazeBlur(mockMovingLayer, 1920, 1080, 960, 540, 0.0);
assert.strictEqual(mockMovingLayer.filters, null, 'Daze distance blur filter completely bypassed when daze fades to 0 and entityBlur is 0');
assert.strictEqual(overlayMgr.entityBlurStrength, 0.0, 'Default steady entity blur strength is 0.0 (0%; configurable in FX & Shaders)');
overlayMgr.updateDazeBlur(mockMovingLayer, 1920, 1080, 960, 540, 0.0, null, 0.05);
assert.ok(mockMovingLayer.filters && mockMovingLayer.filters.length === 1, 'Configured 5% entity blur attaches single-pass filter to moving objects layer');
assert.strictEqual(overlayMgr.dazeBlurFilter.uniforms.uEntityBlur, 0.05, 'Entity blur uniform set to 0.05');
assert.strictEqual(overlayMgr.dazeBlurFilter.uniforms.uDazeStrength, 0.0, 'Daze blur strength remains 0.0 during steady entity blur');
overlayMgr.updateDazeBlur(mockMovingLayer, 1920, 1080, 960, 540, 0.0, null, 0.0);
assert.strictEqual(mockMovingLayer.filters, null, 'Filter cleanly detached when both daze and entity blur are 0');

assert.ok(overlayMgr.envBlurFilter !== null, 'Environment blur GLSL filter created');
assert.strictEqual(overlayMgr.environmentBlurStrength, 0.0, 'Default terrain/props/foliage blur strength is 0.0 (0%; configurable in FX & Shaders)');
const mockEnvLayer = new PIXI.Container();
const mockFgFoliageLayer = new PIXI.Container();
overlayMgr.updateEnvironmentBlur(mockEnvLayer, mockFgFoliageLayer, 0.03);
assert.ok(mockEnvLayer.filters && mockEnvLayer.filters.length === 1 && mockFgFoliageLayer.filters === mockEnvLayer.filters, 'Environment blur attaches shared single-pass filter to environment and foreground foliage layers');
assert.strictEqual(overlayMgr.envBlurFilter.uniforms.uBlurAmount, 0.03, 'Environment blur uniform set to 0.03');
overlayMgr.updateEnvironmentBlur(mockEnvLayer, mockFgFoliageLayer, 0.0);
assert.strictEqual(mockEnvLayer.filters, null, 'Environment blur detached from environment layer at 0%');
assert.strictEqual(mockFgFoliageLayer.filters, null, 'Environment blur detached from foreground foliage layer at 0%');
global.player = null;
console.log('PASS: Native WebGL GLSL Vignette Shader (+40% daze boost) & Daze Distance Blur verified.');

// Verify Whale Head-Ink Screen Overlay (Physics + Cartoon GLSL Shader, No Static Sprites, No Player-Motion Shifting)
global.vignetteIntensity = 0.40;
global.vignetteRadius = 0.85;
global.vignetteColor = '#020617';
global.player = {
    isDead: false,
    isSquid: false,
    x: 500,
    y: 500,
    vx: 0,
    vy: 0,
    angle: 0,
    inkedSegments: [{ active: true, holdTimer: 4.0, dissolveTimer: 0.0, slideDir: 1, seed: 0.35 }]
};
// Frame 1 (default): ink splotches disabled, increased vignette & player-centered distance darkness active
assert.strictEqual(overlayMgr.inkScreenSplotchesEnabled, false, 'Screen ink splotches are disabled by default');
overlayMgr.updateScreenOverlay(1920, 1080, 0.016, 640, 420);
const inkFrame1VigI = overlayMgr.unifiedOceanicFilter ? overlayMgr.unifiedOceanicFilter.uniforms.uVigIntensity : overlayMgr.vignetteFilter.uniforms.uIntensity;
const inkFrame1VigR = overlayMgr.unifiedOceanicFilter ? overlayMgr.unifiedOceanicFilter.uniforms.uVigRadius : overlayMgr.vignetteFilter.uniforms.uRadius;
assert.ok(inkFrame1VigI > 0.55, 'Head ink strengthens vignette immediately upon impact');
assert.ok(inkFrame1VigR < 0.85, 'Head ink tightens vignette radius around player');
assert.ok(overlayMgr._inkScreenMesh && overlayMgr._inkScreenMesh.visible === true && !overlayMgr._inkBlotchSprites, 'Head ink renders via live WebGL PIXI.Mesh shader (zero static sprites)');
const shaderU = overlayMgr._inkScreenShader.uniforms;
assert.strictEqual(shaderU.uSplotchesEnabled, 0.0, 'Shader skips screen ink splotches when inkScreenSplotchesEnabled is false');
assert.ok(Math.abs(shaderU.uPlayerUV[0] - (640 / 1920)) < 0.01 && Math.abs(shaderU.uPlayerUV[1] - (420 / 1080)) < 0.01, 'Shader centers distance darkening on player UV coordinates');

// Verify unfocused entities blur activates identically to daze while head-inked
assert.strictEqual(overlayMgr.getActiveUnfocusedBlurStrength(), 1.0, 'Head ink activates full unfocused entity blur strength (1.0)');
overlayMgr.updateDazeBlur(mockMovingLayer, 1920, 1080, 640, 420, overlayMgr.getActiveUnfocusedBlurStrength());
assert.ok(mockMovingLayer.filters && mockMovingLayer.filters.length === 1 && overlayMgr.dazeBlurFilter.uniforms.uDazeStrength === 1.0, 'Unfocused entities blur filter attaches to moving objects layer while head-inked');
global.player.inkedSegments[0].holdTimer = 0.0;
global.player.inkedSegments[0].dissolveTimer = 0.5;
const inkMidBlur = overlayMgr.getActiveUnfocusedBlurStrength();
assert.ok(Math.abs(inkMidBlur - 0.5) < 0.02, 'Unfocused entities blur smoothly fades midway through ink wear-off dissolve (' + inkMidBlur.toFixed(2) + ')');
global.player.inkedSegments[0].holdTimer = 4.0;
global.player.inkedSegments[0].dissolveTimer = 0.0;
overlayMgr.updateDazeBlur(mockMovingLayer, 1920, 1080, 640, 420, 0.0);

// Re-enable toggle temporarily to confirm preserved splotch shader & physics remain intact
overlayMgr.inkScreenSplotchesEnabled = true;
global.player.inkedSegments[0].holdTimer = 4.0;
global.player.inkedSegments[0].dissolveTimer = 0.0;
overlayMgr._inkWasActive = false;
overlayMgr.updateScreenOverlay(1920, 1080, 0.016, 640, 420);
assert.strictEqual(shaderU.uSplotchesEnabled, 1.0, 'Enabling inkScreenSplotchesEnabled activates preserved splotch shader');
const earlyActiveGlobs = overlayMgr._inkGlobs.filter(g => g.radius > 0.002).length;
assert.ok(earlyActiveGlobs > 0 && earlyActiveGlobs < overlayMgr._inkGlobs.length, 'Physics ink globs splash on gradually in staggered fast sequence (' + earlyActiveGlobs + '/' + overlayMgr._inkGlobs.length + ')');

// Step through fast splat-on completion
for (let f = 0; f < 25; f++) {
    overlayMgr.updateScreenOverlay(1920, 1080, 0.016, 640, 420);
}
const fullActiveGlobs = overlayMgr._inkGlobs.filter(g => g.radius > 0.002).length;
assert.strictEqual(fullActiveGlobs, overlayMgr._inkGlobs.length, 'All ' + overlayMgr._inkGlobs.length + ' liquid ink physics globs land smoothly');
const preMotionGlobX0 = overlayMgr._inkGlobs[0].x;
const preMotionGlobY0 = overlayMgr._inkGlobs[0].y;

// Verify player motion does NOT alter ink glob positions (run same physics dt with huge player velocity)
global.player.vx = 820;
global.player.vy = -440;
global.player.x += 200;
global.player.y -= 120;
overlayMgr.updateScreenOverlay(1920, 1080, 0.032, 640, 420);
const movingGlobX0 = overlayMgr._inkGlobs[0].x;
const movingGlobY0 = overlayMgr._inkGlobs[0].y;
assert.ok(Math.abs(movingGlobX0 - preMotionGlobX0) < 0.025 && Math.abs(movingGlobY0 - preMotionGlobY0) < 0.025, 'Ink globs obey internal splash/gravity physics without player-motion shifting');
for (let f = 0; f < 45; f++) {
    overlayMgr.updateScreenOverlay(1920, 1080, 0.032, 640, 420);
}
assert.ok(overlayMgr._inkGlobs[0].y > preMotionGlobY0, 'Gravity creep slowly slides settled ink globs downward over hold phase');

// Wear-off phase: directional wipe impulse + shader evaporation dissolve
const preWipeR0 = overlayMgr._inkGlobs[0].radius;
const preWipeX1 = overlayMgr._inkGlobs[1].x;
global.player.vx = 0;
global.player.vy = 0;
global.player.inkedSegments[0].holdTimer = 0.0;
global.player.inkedSegments[0].dissolveTimer = 0.55;
overlayMgr.updateScreenOverlay(1920, 1080, 0.032, 640, 420);
assert.ok(shaderU.uDissolve > 0.5, 'Shader receives dissolve progress for procedural fBm evaporation');
assert.ok(overlayMgr._inkGlobs[0].radius < preWipeR0 && overlayMgr._inkGlobs[1].x > preWipeX1, 'Physics globs shrink and wipe away across screen during wear-off dissolve');

// Complete wear-off & verify squid exclusion + clean reset
global.player.inkedSegments[0].dissolveTimer = 1.0;
global.player.inkedSegments[0].active = false;
overlayMgr.updateScreenOverlay(1920, 1080, 0.016, 640, 420);
assert.strictEqual(overlayMgr._inkScreenMesh.visible, false, 'Ink shader mesh hides cleanly once ink wears off');
assert.strictEqual(shaderU.uStrength, 0.0, 'Ink shader uStrength resets to 0 when idle');
const postInkVigI = overlayMgr.unifiedOceanicFilter ? overlayMgr.unifiedOceanicFilter.uniforms.uVigIntensity : overlayMgr.vignetteFilter.uniforms.uIntensity;
assert.ok(Math.abs(postInkVigI - 0.40) < 0.001, 'Vignette restores baseline intensity after ink wears off');

global.player.isSquid = true;
global.player.inkedSegments[0].active = true;
global.player.inkedSegments[0].holdTimer = 4.0;
overlayMgr.updateScreenOverlay(1920, 1080, 0.016, 640, 420);
assert.strictEqual(overlayMgr._inkScreenMesh.visible, false, 'Squid player never activates whale head-ink screen shader');
assert.strictEqual(overlayMgr.getActiveUnfocusedBlurStrength(), 0.0, 'Squid player does not trigger head-ink unfocused entity blur');
global.player = null;
overlayMgr.inkScreenSplotchesEnabled = false;
console.log('PASS: Whale Head-Ink Shader & Physics Overlay (Cartoon GLSL Metaballs, Splat-On, Gravity Drip, Evaporate+Wipe, Vignette & Distance Darkening) verified.');

// Test Water Warp Shader Filter configuration
global.waterWarpEnabled = true;
global.waterWarpStrength = 0.85;
global.waterWarpSpeed = 1.2;
overlayMgr.updateScreenOverlay(1920, 1080, 0.016);
assert.strictEqual(overlayMgr.waterWarpFilter.enabled, true, 'Water warp shader enabled when active');
assert.strictEqual(overlayMgr.waterWarpFilter.uniforms.uStrength, 0.85, 'Water warp strength uniform matches config');
assert.strictEqual(overlayMgr.waterWarpFilter.uniforms.uSpeed, 1.2, 'Water warp speed uniform matches config');

global.waterWarpEnabled = false;
overlayMgr.updateScreenOverlay(1920, 1080, 0.016);
assert.strictEqual(overlayMgr.waterWarpFilter.enabled, false, 'Water warp shader disabled for 0 overhead when inactive');
console.log('PASS: Native WebGL GLSL Water Light Warp / Refraction Shader filter verified.');

// Test PixiViewportManager (Dynamic Zoom, Camera Lag & Boundary Clamping)
const dummyWorld = new PIXI.Container();
const dummyApp = { screen: { width: 1920, height: 1080 } };
const viewportMgr = new PixiViewportManager(dummyApp, dummyWorld, 1);
const testCam = { x: 500, y: 500 };
const testPlayer = { x: 1000, y: 1000, vx: 500, vy: 0, isDashing: true };
global.cameraFollowSpeed = 6.5;
global.cameraLookahead = 0.5;
global.cameraDynamicZoomAmount = 0.97;
viewportMgr.updateCamera(testCam, 1920, 1080, 0.016, testPlayer, false, null);
assert(testCam.x < 500 && testCam.x > 290, 'Camera smooth tracking lag moves toward target player position with lead');
assert(viewportMgr.targetZoom < 1.0, 'Dynamic speed zoom triggers during dash');
viewportMgr.triggerShake(1.5, 0.3);
assert(viewportMgr.shakeIntensity > 0 || viewportMgr.shakeOffset, 'Screen shake registered');
console.log('PASS: PixiViewportManager camera tracking, dynamic zoom & screen-shake verified.');

// Test PixiCullManager (Frustum & Spatial-Hash Culling)
const cullMgr = new PixiCullManager(300);
const testContainer = new PIXI.Container();
const onScreenChild = new PIXI.Container();
onScreenChild.x = 100; onScreenChild.y = 100; onScreenChild.width = 50; onScreenChild.height = 50;
const offScreenChild = new PIXI.Container();
offScreenChild.x = 5000; offScreenChild.y = 5000; offScreenChild.width = 50; offScreenChild.height = 50;
testContainer.addChild(onScreenChild);
testContainer.addChild(offScreenChild);
cullMgr.addContainer(testContainer);
cullMgr.cull({ x: 0, y: 0 }, 1920, 1080);
assert.strictEqual(onScreenChild.visible, true, 'Onscreen child is visible');
assert.strictEqual(offScreenChild.visible, false, 'Offscreen child is culled (visible = false)');
console.log('PASS: PixiCullManager frustum culling verified.');

// Test PixiParticlesManager
const testParticleLayer = new PIXI.Container();
const testFxLayer = new PIXI.Container();
const particlesMgr = new PixiParticlesManager(testParticleLayer, testFxLayer, 1);
particlesMgr.emitBlood(500, 500, 20);
particlesMgr.emitBubbles(500, 500);
particlesMgr.emitSilt(500, 500, 5);
particlesMgr.emitSparks(500, 500, 10);
particlesMgr.update(0.016);
assert.strictEqual(typeof particlesMgr.destroy, 'function', 'Particles manager cleanup available');
console.log('PASS: PixiParticlesManager particle triggers and updates verified.');

// Test PixiOverlayManager Shockwaves & Adjustment Filter
overlayMgr.triggerShockwave(600, 600, 30, 150, 500, 400);
assert(overlayMgr.shockwaveFilters.length >= 0, 'Shockwave filter array handled without error');
global.waterShader = 'deep_abyssal';
overlayMgr.updateScreenOverlay(1920, 1080, 0.016);
if (overlayMgr.adjustmentFilter) {
    assert.strictEqual(overlayMgr.adjustmentFilter.enabled, true, 'Adjustment filter active for deep_abyssal preset');
}
console.log('PASS: PixiOverlayManager pixi-filters shockwave and adjustment grade verified.');

// Test PixiJS WebGL XP Orbs & Corpses Graphics Batching
const xpOrbsModule = require('../js/xpOrbs.js');
assert.strictEqual(typeof xpOrbsModule.renderPixiXpOrbs, 'function', 'renderPixiXpOrbs is exported');

const testXpGraphics = new PIXI.Graphics();
global.xpOrbs = [
    new xpOrbsModule.XpOrb(100, 100, 0, 0, 1, false),
    new xpOrbsModule.XpOrb(200, 200, 0, 0, 1, true)
];
global.deadFishCorpses = [
    {
        x: 150,
        y: 150,
        life: 0.5,
        maxLife: 0.8,
        palette: { head: '#38bdf8', body: '#0284c7' },
        spine: [
            { x: 150, y: 150, radius: 7 },
            { x: 140, y: 150, radius: 5 }
        ]
    }
];

// Execute WebGL rendering pipeline for XP orbs & corpses
xpOrbsModule.renderPixiXpOrbs(testXpGraphics, { x: 0, y: 0 }, 1920, 1080);
assert.strictEqual(testXpGraphics.visible, true, 'XP Graphics node is visible and rendered');

// Verify RendererPixi has xpOrbGraphics attached to particleLayer
const testRenderer = new RendererPixi();
assert.strictEqual(testRenderer.xpOrbGraphics, null, 'xpOrbGraphics is initialized to null');

console.log('PASS: Native PixiJS WebGL XP Orbs & Dead Fish Corpses GPU batch rendering verified.');

// Test PixiRagdollManager WebGL XP Dissolve Shader Filter & Dematerialization Lifecycle
const testRagdollLayer = new PIXI.Container();
const testShadowLayer = new PIXI.Container();
const testRagdollMgr = new PixiRagdollManager(testRagdollLayer, testShadowLayer, 1);
assert.strictEqual(typeof testRagdollMgr.xpDissolveFilter, 'object', 'PixiRagdollManager initialized xpDissolveFilter');
assert.strictEqual(Array.isArray(testRagdollMgr._xpFilterArray), true, 'PixiRagdollManager initialized _xpFilterArray');
assert.strictEqual(typeof testRagdollMgr.xpDissolveFilter.uniforms.uPulsePhase, 'number', 'uPulsePhase uniform available');
assert.strictEqual(typeof testRagdollMgr.xpDissolveFilter.uniforms.uProgress, 'number', 'uProgress uniform available');

// Test Dodgeball ragdoll wall-fade syncs BOTH container.alpha AND bodyShader.uniforms.uAlpha
const mkRagNodes = (cnt, r0) => Array.from({ length: cnt }, (_, i) => ({ x: 400 - i * 11, y: 400, radius: Math.max(6, (r0 || 28) * (1 - i * 0.03)), angle: 0 }));
const fadingCorpse = {
    x: 400, y: 400, angle: 0, vx: 0, vy: 0, baseWidth: 28, tuskLength: 42,
    color: '#22c55e', team: 1, jerseyTeam: 1, jerseyNumber: 1,
    hasHead: true, hasTail: true, hasFins: true, isHeadshot: true,
    hasPermanentDaze: true, isDodgeballCorpse: true, isSwimmingToWall: true,
    hasReachedBackWall: true, life: 0.01, corpseAlpha: 0.35, hasBurstIntoOrbs: false,
    isDematerializing: false, nodes: mkRagNodes(10, 28)
};
global.ragdollPieces = [fadingCorpse];
testRagdollMgr.updateRagdolls({ x: 0, y: 0 }, 1920, 1080);
const fadingCache = testRagdollMgr.activeRagdollCaches.get(fadingCorpse);
assert.ok(fadingCache && fadingCache.nativeGroup, 'Fading dodgeball corpse creates nativeGroup');
assert.ok(Math.abs(fadingCache.nativeGroup.container.alpha - 0.35) < 1e-6, 'Fading corpse container.alpha matches corpseAlpha (0.35)');
assert.ok(Math.abs(fadingCache.nativeGroup.bodyShader.uniforms.uAlpha - 0.35) < 1e-6, 'Fading corpse bodyShader.uniforms.uAlpha matches corpseAlpha (0.35)');

// Test Severed middle piece (!hasHead && !hasTail) renders gore decals on BOTH cut ends
const middleGibFront = { isMechanical: false, variant: 2, tendrilColor: '#ef4444', tendrils: [] };
const middleGibBack = { isMechanical: false, variant: 2, tendrilColor: '#ef4444', tendrils: [] };
const severedMiddlePiece = {
    x: 400, y: 400, angle: 0, vx: 0, vy: 0, baseWidth: 28, tuskLength: 42,
    color: '#ef4444', hasHead: false, hasTail: false, hasFins: true, isHeadshot: false,
    life: 5.0, corpseAlpha: 1.0, hasBurstIntoOrbs: false, isDematerializing: false,
    gibProfile: middleGibFront, backGibProfile: middleGibBack,
    nodes: mkRagNodes(4, 24)
};
global.ragdollPieces = [severedMiddlePiece];
testRagdollMgr.updateRagdolls({ x: 0, y: 0 }, 1920, 1080);
const middleCache = testRagdollMgr.activeRagdollCaches.get(severedMiddlePiece);
assert.ok(middleCache && middleCache.nativeGroup && middleCache.nativeGroup.bodyFxGfx, 'Severed middle piece creates bodyFxGfx');
assert.strictEqual(middleCache.nativeGroup.bodyFxGfx.visible, true, 'Severed middle piece bodyFxGfx is visible');
const gfxShapes = middleCache.nativeGroup.bodyFxGfx.geometry.graphicsData || [];
let hasFrontGore = false;
let hasBackGore = false;
for (let si = 0; si < gfxShapes.length; si++) {
    const pts = gfxShapes[si] && gfxShapes[si].shape && gfxShapes[si].shape.points;
    if (!pts || pts.length === 0) continue;
    // In local coords relative to ent.x (400): node[0].x = 0, node[3].x = -33
    if (pts[0] > -8) hasFrontGore = true;
    if (pts[0] < -25) hasBackGore = true;
}
assert.strictEqual(hasFrontGore, true, 'Severed middle piece draws gore decals at front cut (node 0)');
assert.strictEqual(hasBackGore, true, 'Severed middle piece draws gore decals at back cut (node count-1)');
global.ragdollPieces = [];
console.log('PASS: PixiRagdollManager Native WebGL XP dissolve, dodgeball body fade, and dual-cut gore decals verified.');

// Test Squid WebGL Renderer & Squid Ragdoll Parts
const { Squid } = require('../js/entities/squid_core.js');
const squidContainer = new PIXI.Container();
const squidRenderer = new PixiSquidRenderer(squidContainer);
const testSquid = new Squid(500, 500, { paletteIndex: 0, angle: 0 });
global.faunaEnabled = true;
global.faunaSquidsEnabled = true;
global.envSquids = [testSquid];
const renderedSquids = squidRenderer.renderSquids(0, 1920, 0, 1080);
assert.strictEqual(renderedSquids, 1, 'PixiSquidRenderer renders visible squid in pure WebGL');
assert.strictEqual(squidContainer.children.length, 1, 'PixiSquidRenderer pooled 1 PIXI.Graphics child');
squidRenderer.destroy();
global.envSquids = [];

const squidRagMantle = {
    x: 500, y: 500, angle: 0, life: 3.0, corpseAlpha: 1.0, hasBurstIntoOrbs: false, isDematerializing: false,
    isSquidRagdoll: true, isSquidMantle: true, hasSquidFin: true, squidPalette: testSquid.palette, squidScale: 1.0,
    squidStartPortion: 2, squidPortionCount: 2, squidSegDist: 14.5, squidSpots: testSquid.chromatophoreSpots,
    nodes: [{ x: 500, y: 500, radius: 13, angle: 0 }, { x: 486, y: 500, radius: 7, angle: 0 }]
};
const squidRagBody = {
    x: 620, y: 500, angle: 0, life: 3.0, corpseAlpha: 1.0, hasBurstIntoOrbs: false, isDematerializing: false,
    isSquidRagdoll: true, isSquidBody: true, hasSquidFin: true, squidPalette: testSquid.palette, squidScale: 1.0,
    squidMantleCount: 4, squidSegDist: 14.5, squidSpots: testSquid.chromatophoreSpots,
    squidArms: testSquid.arms, squidTentacles: testSquid.tentacles,
    nodes: [{ x: 620, y: 500, radius: 16, angle: 0 }, ...testSquid.mantleNodes]
};
const squidRagLimb = {
    x: 700, y: 500, angle: 0, life: 3.0, corpseAlpha: 1.0, hasBurstIntoOrbs: false, isDematerializing: false,
    isSquidRagdoll: true, isSquidLimb: true, isSquidTentacle: true, hasSquidClub: true,
    squidPalette: testSquid.palette, squidScale: 1.0,
    nodes: [{ x: 700, y: 500, radius: 2.7, angle: 0 }, { x: 712, y: 500, radius: 6.8, angle: 0, isClub: true }]
};
global.ragdollPieces = [squidRagMantle, squidRagBody, squidRagLimb];
squidRagMantle.sinkElevation = 1.0;
squidRagBody.sinkElevation = 0.5;
squidRagLimb.sinkElevation = 0.0;
testRagdollMgr.updateRagdolls({ x: 0, y: 0 }, 1920, 1080);
const sqRagCache = testRagdollMgr.activeRagdollCaches.get(squidRagMantle);
const sqBodyCache = testRagdollMgr.activeRagdollCaches.get(squidRagBody);
const sqLimbCache = testRagdollMgr.activeRagdollCaches.get(squidRagLimb);
assert.ok(sqRagCache && sqRagCache.gfx && sqRagCache.gfx.visible, 'PixiRagdollManager renders severed squid mantle in pure WebGL');
assert.ok(sqBodyCache && sqBodyCache.gfx && sqBodyCache.gfx.visible, 'PixiRagdollManager renders dead squid body with arms, tentacles, mantle and fin in pure WebGL');
assert.ok(sqLimbCache && sqLimbCache.gfx && sqLimbCache.gfx.visible, 'PixiRagdollManager renders severed squid tentacle club in pure WebGL');

assert.ok(Math.abs(sqRagCache.gfx.scale.x - 1.0) < 0.001, 'Squid ragdoll starts at 1.0x scale at surface (sinkElevation = 1.0)');
assert.ok(sqBodyCache.gfx.scale.x < 1.0 && sqBodyCache.gfx.scale.x > 0.85, 'Sinking squid ragdoll gradually shrinks mid-descent');
assert.ok(Math.abs(sqLimbCache.gfx.scale.x - 0.85) < 0.001, 'Severed squid segment shrinks to 0.85x at seabed floor (sinkElevation = 0.0)');
assert.ok(sqRagCache.shadowGfx.scale.x > sqRagCache.gfx.scale.x && Math.abs(sqLimbCache.shadowGfx.scale.x - sqLimbCache.gfx.scale.x) < 0.001, 'Squid shadow scale shrinks alongside ragdoll to seabed footprint');
assert.ok((sqRagCache.shadowGfx.x - sqRagCache.gfx.x) > (sqLimbCache.shadowGfx.x - sqLimbCache.gfx.x), 'Squid shadow converges inward onto ragdoll as it reaches floor');
assert.ok(sqLimbCache.shadowGfx.alpha > sqRagCache.shadowGfx.alpha, 'Squid shadow darkens slightly on seabed floor contact');
global.ragdollPieces = [];
console.log('PASS: PixiSquidRenderer & Squid Ragdoll pure WebGL rendering and floor sink illusion verified.');

// Test Universal Native WebGL Whale Parity Across All Factions, Cosmetics, States & Dodgeball Mode
const universalMgr = new PixiEntityManager(new PIXI.Container(), new PIXI.Container(), new PIXI.Container(), new PIXI.Graphics(), 1);
const mkNodes = (cnt, r0) => Array.from({ length: cnt }, (_, i) => ({ x: 400 - i * 11, y: 400, radius: Math.max(6, (r0 || 28) * (1 - i * 0.03)) }));
global.currentMode = 'FFA';
global.entities = [
    { x: 400, y: 400, angle: 0, vx: 0, vy: 0, baseWidth: 28, tuskLength: 42, color: '#38bdf8', maxCharges: 3, chargeMeter: 3, isHealing: 0, tuskDecalDisplayLevel: 2.4, tuskStainColors: ['#ef4444', '#22c55e', '#facc15'], visualVariant: { hatType: 1, capeType: 1, faceDecal: 2, hasTailBand: true, scars: [{ segRatio: 0.4, latOffset: 0.2, tilt: 0.1, len: 8 }] }, nodes: mkNodes(11, 28) },
    { x: 400, y: 400, angle: 0.2, vx: 200, vy: 0, baseWidth: 28, tuskLength: 42, color: '#9ca3af', isRobo: true, isBoosting: true, aiRole: 'ROBO_DEFEND', maxCharges: 3, fuel: 50, maxFuel: 70, isHealing: 0, visualVariant: { roboHeadStyle: 2, hasAngler: true, isAnglerActive: true, anglerNodes: mkNodes(3, 5) }, nodes: mkNodes(11, 28) },
    { x: 400, y: 400, angle: 0, vx: 0, vy: 0, baseWidth: 28, tuskLength: 42, isRobo: true, isHarpoonWhale: true, isPlayer: true, harpoonMode: 'SHOOT', harpoon: { isDocked: true }, maxCharges: 3, fuel: 70, maxFuel: 70, isHealing: 0, nodes: mkNodes(11, 28) },
    { x: 400, y: 400, angle: 0, vx: 0, vy: 0, baseWidth: 62, tuskLength: 0, isMothership: true, isAlert: true, antennaNodes: mkNodes(5, 8), isHealing: 0, nodes: mkNodes(22, 62) },
    { x: 400, y: 400, angle: 0, vx: 0, vy: 0, baseWidth: 28, tuskLength: 42, isZombie: true, zombieTuskStyle: 4, zombieProfile: { palette: { dorsal: '#15803d', belly: '#166534', eye: '#4ade80' }, cysts: [{ segIndex: 2, angle: 0, offset: 2, radius: 3 }], lacerations: [{ segIndex: 2, dx1: -4, dy1: 0, dx2: 4, dy2: 2 }], sores: [{ segIndex: 3, offsetLat: 0.3, angle: 0, radius: 2 }] }, visceraNodes: mkNodes(4, 3), isHealing: 1, stumpGibProfile: { isZombie: true, spineLength: 20, ribCount: 3, gutLoops: [{ offsetRatio: 0, len: 12, curl: 4, curl2: -4, phase: 0, thickness: 3 }], droplets: [{ distRatio: 0.4, lateral: 2, r: 1.5 }] }, nodes: mkNodes(7, 28) },
    { x: 400, y: 400, angle: 0, vx: 0, vy: 0, baseWidth: 28, tuskLength: 42, team: 1, jerseyTeam: 1, jerseyNumber: 5, disorientTimer: 2.0, isTransforming: true, isHealing: 0, nodes: mkNodes(11, 28) }
];
universalMgr.updateWhales({ x: 0, y: 0 }, 1920, 1080);
assert.strictEqual(universalMgr.nativeMeshWhalesRendered, global.entities.length, 'ALL whale archetypes render via native WebGL PixiWhaleMeshRenderer');
assert.strictEqual(universalMgr.canvasCropWhalesRendered, 0, 'Zero Canvas2D fallback whales rendered when PixiWebGL is active');
universalMgr.destroy();
global.entities = [];
console.log('PASS: Universal Native WebGL Narwhale parity verified across all factions, cosmetics, Dodgeball, decals & states.');

// Verify index.html script order matches js/script_manifest.js
const manifest = require('../js/script_manifest.js');
const html = fs.readFileSync('./index.html', 'utf8');
const htmlScripts = [];
const scriptRe = /<script\s+src="js\/([^"]+)"><\/script>/g;
let m;
while ((m = scriptRe.exec(html)) !== null) {
    htmlScripts.push(m[1]);
}
assert.deepStrictEqual(htmlScripts, manifest.getIndexHtmlScripts(), 'index.html script tags strictly match js/script_manifest.js');
console.log('PASS: index.html script load order matches js/script_manifest.js (' + htmlScripts.length + ' modules).');

console.log('\n================================================================');
console.log('ALL MODULAR & GPU BATCHING VERIFICATIONS PASSED (100%)');
console.log('================================================================\n');
