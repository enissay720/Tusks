// Environment Globals, Decor Chunks & Arena Initialization
/**
 * environment.js - Arena Themes, Water Shaders, Ambient Decor, Foliage & Fauna
 * Tusks
 *
 * Implements:
 * - Themes: Light Sand, Dark Sand, Dark Sea Floor, Classic Oceanic
 * - Water Shader: Simple Caustics with Strength, Speed, and Scale controls
 * - Decor: Pebbles & Sea Stars (low shadows, no collision)
 * - Foliage: Sea Grass & Kelp (multiple variants & sizes, speed-reactive physics)
 * - Fauna: Multi-node Spine Schooling Fish & Animated Benthic Crabs (translucent, low shadows, obstacle collision, whale avoidance)
 */

// 1. Global Theme & Shader Settings
let arenaTheme = 'sand_light';         // 'sand_light' (Default), 'sand_dark', 'dark_sea_floor', 'default'
let waterShader = 'caustics_vibrant';  // 'caustics_vibrant' (Default), 'deep_abyssal', 'bioluminescent', 'simple', 'none'
let waterShaderStrength = 1.0;         // 0.1 to 2.0 (Shader Opacity / Intensity)
let waterShaderSpeed = 1.0;            // 0.2 to 3.0 (Animation Velocity)
let waterShaderScale = 160;            // 80 to 320 (Caustic Ripple Band Spacing)
let waterShaderColor = '#38bdf8';      // Water effect primary color tint
let vignetteIntensity = 0.40;          // 0.0 to 1.0 (Screen edge depth vignette intensity)
let vignetteRadius = 0.85;             // 0.4 to 1.6 (Vignette shader radius / reach)
let vignetteColor = '#020617';         // Vignette shader depth color tint

// 2. Decor Settings (Pebbles & Sea Stars)
let ambientDecorEnabled = true;        // Master Decor Toggle
let decorPebblesEnabled = true;        // Small Smooth Pebbles
let decorStarsEnabled = true;          // Multi-colored Sea Stars
let decorDensity = 1.0;                // 0.1 to 2.0 (Spawn multiplier)

// 3. Foliage Settings (Sea Grass & Kelp)
let foliageEnabled = true;             // Master Foliage Toggle
let foliageGrassEnabled = true;        // Multi-variant Sea Grass
let foliageKelpEnabled = true;         // Multi-variant Segmented Kelp
let foliageDensity = 1.0;              // 0.1 to 2.0 (Spawn multiplier)

// 4. Fauna Settings (Fish, Crabs & Squids)
let faunaEnabled = true;               // Master Fauna Toggle
let faunaFishEnabled = true;           // Multi-segment Spine Schooling Fish
let faunaCrabsEnabled = true;          // Animated Scuttling Crabs
let faunaSquidsEnabled = true;         // Physics-based Severable Squids
let faunaDensity = 1.0;                // 0.1 to 2.0 (Spawn multiplier)

// Legacy alias compatibility
let ambientDecorRocks = true;
let ambientDecorKelp = true;
let ambientFishEnabled = true;
let ambientCrabsEnabled = true;

// Entity storage arrays
let envPebbles = [];
let envStarfish = [];
let envGrass = [];
let envKelp = [];
let envFish = [];
let envCrabs = [];
let envSquids = [];
let envDuneMarks = [];

// Scratch buffers and caches to eliminate GC churn
const _fishLeftPts = [];
const _fishRightPts = [];
let _cachedVigGrad = null;
let _cachedVigW = 0;
let _cachedVigH = 0;
let _cachedVigStrength = -1;
let _cachedVigTheme = '';

let envInitializedSize = 0;
let envWaterShaderTime = 0;
let envDecorChunks = [];

/**
 * Spatial-chunks static pebbles and sea stars into pure vector metadata chunks (Zero Canvas 2D).
 */
function buildDecorChunks(arenaSize) {
    envDecorChunks = [];
    const chunkSize = 850;
    const cols = Math.ceil(arenaSize / chunkSize);
    const rows = Math.ceil(arenaSize / chunkSize);

    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const chunkX = c * chunkSize;
            const chunkY = r * chunkSize;
            const pad = 40;
            const minX = chunkX - pad;
            const maxX = chunkX + chunkSize + pad;
            const minY = chunkY - pad;
            const maxY = chunkY + chunkSize + pad;

            const pebblesInChunk = envPebbles.filter(p => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY);
            const starsInChunk = envStarfish.filter(s => s.x >= minX && s.x <= maxX && s.y >= minY && s.y <= maxY);

            if (pebblesInChunk.length === 0 && starsInChunk.length === 0) continue;

            envDecorChunks.push({
                x: chunkX,
                y: chunkY,
                width: chunkSize,
                height: chunkSize,
                pebbles: pebblesInChunk,
                stars: starsInChunk
            });
        }
    }
}

let envInitialized = false;
let envInitializedMode = '';

const _biomeCoordScratch = { x: 0, y: 0, n: 0 };

function _sampleBiomeCoord(margin, usableSize, scale, offsetX, offsetY, maxTries = 5) {
    const hasNoise = (typeof simplexNoise2D === 'function');
    let bestX = margin + Math.random() * usableSize;
    let bestY = margin + Math.random() * usableSize;
    let bestN = hasNoise ? simplexNoise2D((bestX + offsetX) * scale, (bestY + offsetY) * scale) : 0;
    if (hasNoise && bestN < 0.12) {
        for (let t = 1; t < maxTries; t++) {
            const cx = margin + Math.random() * usableSize;
            const cy = margin + Math.random() * usableSize;
            const cn = simplexNoise2D((cx + offsetX) * scale, (cy + offsetY) * scale);
            if (cn > bestN) {
                bestX = cx;
                bestY = cy;
                bestN = cn;
                if (bestN >= 0.25) break;
            }
        }
    }
    _biomeCoordScratch.x = bestX;
    _biomeCoordScratch.y = bestY;
    _biomeCoordScratch.n = bestN;
    return _biomeCoordScratch;
}

function getNaturalSquidCountForMapSize(arenaSize) {
    if (typeof currentMode !== 'undefined' && (currentMode === 'DODGEBALL' || currentMode === 'ARENA')) return 0;
    const sz = arenaSize || (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
    if (sz >= 4200) return 3; // Large map (4800)
    if (sz >= 2800) return 2; // Medium map (3400)
    return 1;                 // Small map (2200)
}

/**
 * Initializes or regenerates the entire environmental ecosystem
 */
function initEnvironment(arenaSize) {
    envInitialized = true;
    envInitializedMode = (typeof currentMode !== 'undefined') ? currentMode : 'FFA';
    envInitializedSize = arenaSize || (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (ARENA_SIZE || 3400));
    if (typeof currentMode !== 'undefined' && (currentMode === 'DODGEBALL' || currentMode === 'ARENA')) {
        envDuneMarks = [];
        envPebbles = [];
        envStarfish = [];
        envGrass = [];
        envKelp = [];
        envFish = [];
        envCrabs = [];
        envSquids = [];
        if (typeof squidRespawnQueue !== 'undefined' && Array.isArray(squidRespawnQueue)) {
            squidRespawnQueue.length = 0;
        }
        buildDecorChunks(envInitializedSize);
        return;
    }
    if (typeof initSimplexNoise === 'function') {
        const seedArg = (typeof worldNoiseSeed !== 'undefined' && worldNoiseSeed !== null) ? worldNoiseSeed : null;
        initSimplexNoise(seedArg);
    }
    const hasSimplex = (typeof simplexNoise2D === 'function');
    const size = envInitializedSize;
    const margin = 140;
    const usableSize = size - margin * 2;

    // --- 1. Procedural Sand Dune Marks for Sand Themes ---
    envDuneMarks = [];
    const duneCellSize = 340;
    const cellsX = Math.ceil(size / duneCellSize);
    const cellsY = Math.ceil(size / duneCellSize);
    for (let cx = 0; cx < cellsX; cx++) {
        for (let cy = 0; cy < cellsY; cy++) {
            const markCount = 1 + Math.floor(Math.random() * 2);
            for (let m = 0; m < markCount; m++) {
                const mx = cx * duneCellSize + 40 + Math.random() * (duneCellSize - 80);
                const my = cy * duneCellSize + 40 + Math.random() * (duneCellSize - 80);
                const duneNoise = hasSimplex ? simplexNoise2D(mx * 0.0016, my * 0.0016) : 0;
                envDuneMarks.push({
                    x: mx,
                    y: my,
                    len: 24 + ((duneNoise + 1) * 0.5) * 24,
                    tilt: duneNoise * 0.35 + (Math.random() - 0.5) * 0.12
                });
            }
        }
    }

    // --- 2. DECOR: Pebbles (Smooth stones - 50% baseline as new 100%) ---
    envPebbles = [];
    if (ambientDecorEnabled && decorPebblesEnabled) {
        const pebbleCount = Math.floor(size * 0.021 * decorDensity);
        const pebblePalettes = ['#78716c', '#a8a29e', '#57534e', '#d6d3d1', '#71717a', '#52525b'];
        for (let i = 0; i < pebbleCount; i++) {
            const sample = _sampleBiomeCoord(margin, usableSize, 0.0018, 0, 0, 4);
            const px = sample.x;
            const py = sample.y;
            const radius = 6 + Math.random() * 14;
            const sides = 5 + Math.floor(Math.random() * 3);
            const points = [];
            for (let s = 0; s < sides; s++) {
                const ang = (s / sides) * Math.PI * 2;
                const nMod = hasSimplex
                    ? (0.82 + ((simplexNoise2D(Math.cos(ang) * 1.3 + px * 0.015, Math.sin(ang) * 1.3 + py * 0.015) + 1) * 0.5) * 0.36)
                    : (0.8 + Math.random() * 0.4);
                const distVar = radius * nMod;
                points.push({ x: Math.cos(ang) * distVar, y: Math.sin(ang) * distVar });
            }
            envPebbles.push({
                x: px,
                y: py,
                radius,
                points,
                color: pebblePalettes[Math.floor(Math.random() * pebblePalettes.length)],
                angle: Math.random() * Math.PI * 2
            });
        }
    }

    // --- 3. DECOR: Sea Stars (Starfish - 50% baseline as new 100%) ---
    envStarfish = [];
    if (ambientDecorEnabled && decorStarsEnabled) {
        const starCount = Math.floor(size * 0.009 * decorDensity);
        const starPalettes = [
            '#f97316', '#ef4444', '#ec4899', '#8b5cf6', '#06b6d4', '#eab308', '#14b8a6', '#f43f5e'
        ];
        for (let i = 0; i < starCount; i++) {
            const sample = _sampleBiomeCoord(margin, usableSize, 0.0018, 520, -340, 4);
            const sx = sample.x;
            const sy = sample.y;
            envStarfish.push({
                x: sx,
                y: sy,
                radius: 10 + Math.random() * 12,
                rotation: Math.random() * Math.PI * 2,
                color: starPalettes[Math.floor(Math.random() * starPalettes.length)]
            });
        }
    }

    // --- 4. FOLIAGE: Sea Grass (Multiple variants & sizes - 50% baseline as new 100%) ---
    envGrass = [];
    if (foliageEnabled && foliageGrassEnabled) {
        const grassClusterCount = Math.floor(size * 0.017 * foliageDensity);
        const grassColors = ['#15803d', '#166534', '#22c55e', '#65a30d', '#4d7c0f', '#047857'];
        for (let i = 0; i < grassClusterCount; i++) {
            const sample = _sampleBiomeCoord(margin, usableSize, 0.0015, -1200, 800, 5);
            const gx = sample.x;
            const gy = sample.y;
            const meadowFactor = (sample.n + 1) * 0.5;
            // Variants: 0 = Meadow tuft, 1 = Ribbon blades, 2 = Fan cluster
            const variant = Math.floor(Math.random() * 3);
            // Sizes: small, medium, tall (taller inside lush meadow centers)
            const sizeCategory = Math.min(0.99, Math.random() * 0.75 + meadowFactor * 0.25);
            const baseHeight = sizeCategory < 0.35 ? (22 + Math.random() * 14) : (sizeCategory < 0.75 ? (42 + Math.random() * 20) : (68 + Math.random() * 24));
            const bladeCount = variant === 0 ? (5 + Math.floor(Math.random() * 4)) : (variant === 1 ? (3 + Math.floor(Math.random() * 3)) : (4 + Math.floor(Math.random() * 3)));
            const blades = [];

            for (let b = 0; b < bladeCount; b++) {
                const spread = variant === 2 ? -0.85 + (b / Math.max(1, bladeCount - 1)) * 1.7 : -0.5 + (b / Math.max(1, bladeCount - 1)) * 1.0;
                const h = baseHeight * (0.8 + Math.random() * 0.4);
                blades.push({
                    length: h,
                    baseAngle: -Math.PI / 2 + spread,
                    currAngle: -Math.PI / 2 + spread,
                    swayOffset: Math.random() * Math.PI * 2,
                    color: grassColors[Math.floor(Math.random() * grassColors.length)],
                    width: 2.5 + Math.random() * 2.2,
                    dispX: 0,
                    dispY: 0
                });
            }

            envGrass.push({
                x: gx,
                y: gy,
                variant,
                blades,
                swaySpeed: 1.2 + Math.random() * 0.8
            });
        }
    }

    // --- 5. FOLIAGE: Kelp (Multiple variants & sizes with multi-node spring chains - 50% baseline as new 100%) ---
    envKelp = [];
    if (foliageEnabled && foliageKelpEnabled) {
        const kelpCount = Math.floor(size * 0.013 * foliageDensity);
        for (let i = 0; i < kelpCount; i++) {
            const sample = _sampleBiomeCoord(margin, usableSize, 0.0014, 1700, -900, 5);
            const kx = sample.x;
            const ky = sample.y;
            const forestFactor = (sample.n + 1) * 0.5;
            // Variants: 0 = Leafy stalk, 1 = Branching fronds, 2 = Bull kelp canopy
            const variant = Math.floor(Math.random() * 3);
            const sizeRoll = Math.min(0.99, Math.random() * 0.75 + forestFactor * 0.25);
            const nodeCount = sizeRoll < 0.35 ? (6 + Math.floor(Math.random() * 2)) : (sizeRoll < 0.75 ? (8 + Math.floor(Math.random() * 3)) : (11 + Math.floor(Math.random() * 3)));
            const segDist = sizeRoll < 0.35 ? (16 + Math.random() * 5) : (sizeRoll < 0.75 ? (22 + Math.random() * 6) : (27 + Math.random() * 7));

            const nodes = [];
            for (let n = 0; n < nodeCount; n++) {
                nodes.push({
                    x: kx,
                    y: ky - n * segDist,
                    vx: 0,
                    vy: 0,
                    leafSide: n % 2 === 0 ? 1 : -1,
                    leafSize: 14 + (1.0 - n / nodeCount) * 16,
                    isCanopy: (variant === 2 && n >= nodeCount - 2)
                });
            }

            envKelp.push({
                x: kx,
                y: ky,
                variant,
                segDist,
                nodes,
                swaySpeed: 1.0 + Math.random() * 0.6,
                swayAmp: 8 + Math.random() * 10,
                swayPhase: Math.random() * Math.PI * 2,
                stemColor: Math.random() < 0.5 ? '#15803d' : '#166534',
                leafColor: Math.random() < 0.5 ? '#22c55e' : '#84cc16'
            });
        }
    }

    // --- 6. FAUNA: Fish (Multi-node spine body physics like whales - 50% baseline as new 100%) ---
    envFish = [];
    if (faunaEnabled && faunaFishEnabled) {
        const fishSchoolCount = Math.max(1, Math.floor((6 + Math.floor(size / 550)) * 0.5 * faunaDensity));
        const fishPalettes = [
            { name: 'Azure Minnow', head: '#38bdf8', body: '#0284c7', belly: '#e0f2fe', fin: '#0369a1' },
            { name: 'Gold Tang', head: '#f59e0b', body: '#d97706', belly: '#fef3c7', fin: '#b45309' },
            { name: 'Coral Betta', head: '#fb7185', body: '#e11d48', belly: '#ffe4e6', fin: '#be123c' },
            { name: 'Amethyst Tetra', head: '#c084fc', body: '#9333ea', belly: '#f3e8ff', fin: '#7e22ce' },
            { name: 'Teal Damselfish', head: '#2dd4bf', body: '#0f766e', belly: '#ccfbf1', fin: '#115e59' },
            { name: 'Lime Guppy', head: '#a3e635', body: '#65a30d', belly: '#ecfccb', fin: '#4d7c0f' },
            { name: 'Sunset Chromis', head: '#fb923c', body: '#ea580c', belly: '#ffedd5', fin: '#c2410c' }
        ];

        for (let s = 0; s < fishSchoolCount; s++) {
            const schoolX = margin + Math.random() * usableSize;
            const schoolY = margin + Math.random() * usableSize;
            const pal = fishPalettes[s % fishPalettes.length];
            const fishInSchool = 4 + Math.floor(Math.random() * 5);

            for (let f = 0; f < fishInSchool; f++) {
                const fx = schoolX + (Math.random() - 0.5) * 120;
                const fy = schoolY + (Math.random() - 0.5) * 120;
                const initAngle = Math.random() * Math.PI * 2;
                const spineCount = 5; // Head + 3 body segments + tail root
                const segSpacing = 7 + Math.random() * 3;
                const spine = [];

                for (let sp = 0; sp < spineCount; sp++) {
                    spine.push({
                        x: fx - Math.cos(initAngle) * (sp * segSpacing),
                        y: fy - Math.sin(initAngle) * (sp * segSpacing),
                        angle: initAngle,
                        radius: (spineCount - sp * 0.6) * 1.8
                    });
                }

                envFish.push({
                    x: fx,
                    y: fy,
                    vx: Math.cos(initAngle) * 50,
                    vy: Math.sin(initAngle) * 50,
                    angle: initAngle,
                    targetAngle: initAngle,
                    baseCruiseSpeed: 45 + Math.random() * 25,
                    currSpeed: 45,
                    schoolId: s,
                    palette: pal,
                    segSpacing,
                    spine,
                    radius: 9,
                    depth: 0.55 + Math.random() * 0.95,
                    tailPhase: Math.random() * Math.PI * 2,
                    frightIntensity: 0,
                    wiggleRate: 6.0,
                    evadeState: 'CALM',
                    evadeTimer: 0,
                    noticeCooldown: 0,
                    stallCooldown: 0,
                    escapeSpeedMult: 1.0
                });
            }
        }
    }

    // --- 7. FAUNA: Crabs (Animated scuttling seabed crawlers - 50% baseline as new 100%) ---
    envCrabs = [];
    if (faunaEnabled && faunaCrabsEnabled) {
        const crabCount = Math.floor((12 + size / 260) * 0.5 * faunaDensity);
        const crabPalettes = [
            '#c2410c', '#ea580c', '#0f766e', '#0369a1', '#7c2d12', '#9f1239', '#4d7c0f', '#581c87'
        ];
        for (let i = 0; i < crabCount; i++) {
            const cx = margin + Math.random() * usableSize;
            const cy = margin + Math.random() * usableSize;
            const facing = Math.random() * Math.PI * 2;
            envCrabs.push({
                x: cx,
                y: cy,
                vx: 0,
                vy: 0,
                facingAngle: facing,
                targetFacing: facing,
                crawlDir: Math.random() < 0.5 ? 1 : -1,
                color: crabPalettes[Math.floor(Math.random() * crabPalettes.length)],
                size: 11 + Math.random() * 6,
                radius: 12,
                walkTimer: 1 + Math.random() * 3,
                isWalking: Math.random() < 0.5,
                pincerCycle: Math.random() * Math.PI * 2,
                legPhase: Math.random() * Math.PI * 2,
                panicTimer: 0
            });
        }
    }

    // --- 8. FAUNA: Squids (Small: 1, Medium: 2, Large: 3 across all modes except Dodgeball) ---
    envSquids = [];
    if (typeof squidRespawnQueue !== 'undefined' && Array.isArray(squidRespawnQueue)) {
        squidRespawnQueue.length = 0;
    }
    if (faunaEnabled && faunaSquidsEnabled && typeof spawnSquid === 'function') {
        const squidTargetCount = getNaturalSquidCountForMapSize(size);
        const sqMargin = Math.min(200, size * 0.15);
        const sqUsable = Math.max(100, size - sqMargin * 2);
        const obsList = (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) ? obstacles : null;
        for (let i = 0; i < squidTargetCount; i++) {
            let sx = sqMargin + Math.random() * sqUsable;
            let sy = sqMargin + Math.random() * sqUsable;
            for (let attempt = 0; attempt < 12; attempt++) {
                const cx = sqMargin + Math.random() * sqUsable;
                const cy = sqMargin + Math.random() * sqUsable;
                if (Math.hypot(cx - size * 0.5, cy - size * 0.5) < 280) continue;
                let blocked = false;
                if (obsList) {
                    for (let o = 0; o < obsList.length; o++) {
                        const obs = obsList[o];
                        if (!obs) continue;
                        const minR = (obs.radius || 40) + 45;
                        if (Math.hypot(cx - obs.x, cy - obs.y) < minR) {
                            blocked = true;
                            break;
                        }
                    }
                }
                sx = cx;
                sy = cy;
                if (!blocked) break;
            }
            spawnSquid(sx, sy, {
                isManual: false,
                hasAI: true,
                locomotionEnabled: true,
                canGrabFauna: true
            });
        }
    }

    // Group fish by schoolId for O(1) local school cohesion
    const schoolGroups = {};
    for (let i = 0; i < envFish.length; i++) {
        const f = envFish[i];
        if (!schoolGroups[f.schoolId]) schoolGroups[f.schoolId] = [];
        schoolGroups[f.schoolId].push(f);
    }
    for (let i = 0; i < envFish.length; i++) {
        envFish[i].schoolMembers = schoolGroups[envFish[i].schoolId] || [];
    }

    // Pre-render static ambient decorations into chunk tiles
    buildDecorChunks(size);
}

// Module-level zero-allocation scratch arrays for physics loops
const _liveWhalesScratch = [];
const _candWhalesScratch = [];
const _envOrbScratch = [];
const _envFishQueryScratch = [];

/**
 * Updates physics for Foliage, Schooling Fish (whale spine solver), and Crabs
 */
