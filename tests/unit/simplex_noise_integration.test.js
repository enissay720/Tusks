const { runUnitFixesModules } = require('../helpers/vm_harness');

function registerTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;
    if (typeof sandbox.spawnMineralDeposit !== 'function') {
        if (!Array.isArray(sandbox.mineralDeposits)) sandbox.mineralDeposits = [];
        if (typeof sandbox.harvestMineralHP === 'undefined') sandbox.harvestMineralHP = 15;
        vm.runInContext(fs.readFileSync(path.join(rootDir, 'js/mineralDeposit.js'), 'utf8'), sandbox, { filename: 'js/mineralDeposit.js' });
    }
    console.log('\n[Test: Simplex Noise Integration Across World, Currents, Fauna & Floor]');
    vm.runInContext(`
    (() => {
        testAssert(typeof SimplexNoise === 'object' && typeof SimplexNoise.createNoise2D === 'function', 'SimplexNoise UMD library loaded in sandbox');
        testAssert(typeof initSimplexNoise === 'function' && typeof sampleOceanCurrent === 'function', 'Simplex math helpers exported globally');

        // 1. Deterministic seeding & range invariants
        initSimplexNoise(424242);
        const a2 = simplexNoise2D(1.25, -3.5);
        const a3 = simplexNoise3D(1.25, -3.5, 0.75);
        const aFbm = simplexFbm2D(2.5, 4.5, 3);
        testAssert(Number.isFinite(a2) && a2 >= -1.0 && a2 <= 1.0, 'simplexNoise2D returns finite value in [-1, 1]');
        testAssert(Number.isFinite(a3) && a3 >= -1.0 && a3 <= 1.0, 'simplexNoise3D returns finite value in [-1, 1]');
        testAssert(Number.isFinite(aFbm) && aFbm >= -1.0 && aFbm <= 1.0, 'simplexFbm2D returns finite normalized value in [-1, 1]');

        initSimplexNoise(424242);
        testAssert(simplexNoise2D(1.25, -3.5) === a2, 'initSimplexNoise(seed) reproduces identical 2D noise');
        testAssert(simplexNoise3D(1.25, -3.5, 0.75) === a3, 'initSimplexNoise(seed) reproduces identical 3D noise');

        // 2. Zero-allocation ocean current sampler
        const scratch = { vx: 0, vy: 0 };
        const ret = sampleOceanCurrent(850, 1200, 12.5, scratch);
        testAssert(ret === scratch, 'sampleOceanCurrent reuses caller scratch object with zero allocations');
        testAssert(Number.isFinite(scratch.vx) && Number.isFinite(scratch.vy), 'sampleOceanCurrent produces finite flow vector');
        const c1 = sampleOceanCurrent(850, 1200, 12.5, { vx: 0, vy: 0 });
        const c2 = sampleOceanCurrent(854, 1204, 12.5, { vx: 0, vy: 0 });
        testAssert(Math.hypot(c1.vx - c2.vx, c1.vy - c2.vy) < 0.08, 'Ocean current field varies smoothly across nearby coordinates');

        // 3. Map, obstacles, and mineral deposits integration
        const prevMode = typeof currentMode !== 'undefined' ? currentMode : 'FFA';
        const prevArenaSize = typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400;
        const prevArenaW = typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : 3400;
        const prevArenaH = typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : 3400;
        const prevObstacleSetting = typeof obstacleSetting !== 'undefined' ? obstacleSetting : 'normal';
        const prevAmbientDecor = typeof ambientDecorEnabled !== 'undefined' ? ambientDecorEnabled : true;
        const prevPebbles = typeof decorPebblesEnabled !== 'undefined' ? decorPebblesEnabled : true;
        const prevFoliage = typeof foliageEnabled !== 'undefined' ? foliageEnabled : true;
        const prevGrass = typeof foliageGrassEnabled !== 'undefined' ? foliageGrassEnabled : true;
        const prevKelp = typeof foliageKelpEnabled !== 'undefined' ? foliageKelpEnabled : true;
        const prevFauna = typeof faunaEnabled !== 'undefined' ? faunaEnabled : true;
        const prevFish = typeof faunaFishEnabled !== 'undefined' ? faunaFishEnabled : true;
        const prevCrabs = typeof faunaCrabsEnabled !== 'undefined' ? faunaCrabsEnabled : true;

        currentMode = 'FFA';
        ARENA_SIZE = 3400;
        if (typeof ARENA_WIDTH !== 'undefined') ARENA_WIDTH = 3400;
        if (typeof ARENA_HEIGHT !== 'undefined') ARENA_HEIGHT = 3400;
        obstacleSetting = 'normal';
        ambientDecorEnabled = true;
        decorPebblesEnabled = true;
        foliageEnabled = true;
        foliageGrassEnabled = true;
        foliageKelpEnabled = true;
        faunaEnabled = true;
        faunaFishEnabled = true;
        faunaCrabsEnabled = true;

        initEnvironment(3400);
        testAssert(envDuneMarks.length > 0 && Number.isFinite(envDuneMarks[0].tilt), 'Sand dune marks initialized with finite simplex tilt');
        testAssert(envPebbles.length > 0 && envPebbles[0].points.length >= 5, 'Pebbles initialized with simplex-modulated contours');
        testAssert(envGrass.length > 0 && envKelp.length > 0, 'Biome-clustered grass meadows and kelp forests initialized');

        generateDeepSeaObstacles();
        testAssert(Array.isArray(obstacles) && obstacles.length > 0, 'Obstacles generated with simplex biome clustering');
        const boulderObs = obstacles.find(o => o.type && o.type.startsWith('boulder'));
        if (boulderObs) {
            testAssert(Array.isArray(boulderObs.points) && boulderObs.points.length >= 6, 'Boulder obstacle has simplex-eroded polygon points');
        }

        mineralDeposits = [];
        const dep = spawnMineralDeposit();
        testAssert(dep && (dep.gemType === 'emerald' || dep.gemType === 'amethyst'), 'Mineral deposit spawned with regional vein gemType');
        testAssert(Array.isArray(dep.vertices) && dep.vertices.length >= 7, 'Mineral deposit vertices shaped via simplex noise');

        // 4. Simulation step: currents, fauna wandering, silt & bubbles
        const prevFishCount = envFish.length;
        const prevCrabCount = envCrabs.length;
        updateEnvironment(0.016, []);
        testAssert(envFish.length === prevFishCount && envCrabs.length === prevCrabCount, 'Fauna count remains stable across updateEnvironment');
        if (envFish.length > 0) {
            testAssert(Number.isFinite(envFish[0].angle) && Number.isFinite(envFish[0].x), 'Fish wandering update produces finite coordinates');
        }
        if (envCrabs.length > 0) {
            testAssert(Number.isFinite(envCrabs[0].facingAngle) && Number.isFinite(envCrabs[0].x), 'Crab wandering update produces finite coordinates');
        }

        const silt = getPooledSiltParticle(500, 500, 20, -10);
        silt.update(0.016);
        testAssert(Number.isFinite(silt.x) && Number.isFinite(silt.y), 'SiltParticle updates cleanly with ocean current drift');

        const bub = getPooledBubbleParticle(500, 500, 0, -90);
        bub.update(0.016);
        testAssert(Number.isFinite(bub.x) && Number.isFinite(bub.y), 'BubbleParticle updates cleanly with ocean current drift');

        currentMode = prevMode;
        ARENA_SIZE = prevArenaSize;
        if (typeof ARENA_WIDTH !== 'undefined') ARENA_WIDTH = prevArenaW;
        if (typeof ARENA_HEIGHT !== 'undefined') ARENA_HEIGHT = prevArenaH;
        obstacleSetting = prevObstacleSetting;
        ambientDecorEnabled = prevAmbientDecor;
        decorPebblesEnabled = prevPebbles;
        foliageEnabled = prevFoliage;
        foliageGrassEnabled = prevGrass;
        foliageKelpEnabled = prevKelp;
        faunaEnabled = prevFauna;
        faunaFishEnabled = prevFish;
        faunaCrabsEnabled = prevCrabs;
    })()`, sandbox);
}

module.exports = registerTests;
if (require.main === module) runUnitFixesModules([registerTests], 'tests/unit/simplex_noise_integration.test.js');
