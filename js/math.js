/**
 * math.js - High-Performance Mathematical & Geometric Utilities
 * Tusks
 *
 * Core vector, distance, angle normalization, and intersection algorithms.
 * Loaded first to ensure universal availability across all game modules.
 */

var distSq = (x1, y1, x2, y2) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    return dx * dx + dy * dy;
};

var dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

var angleBetween = (x1, y1, x2, y2) => Math.atan2(y2 - y1, x2 - x1);

function normalizeAngle(a) {
    while (a < -Math.PI) a += Math.PI * 2;
    while (a > Math.PI) a -= Math.PI * 2;
    return a;
}

function lerpAngle(a, b, t) {
    return a + normalizeAngle(b - a) * t;
}

function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 0.0001) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
    const projX = x1 + t * dx;
    const projY = y1 + t * dy;
    return Math.hypot(px - projX, py - projY);
}

// Reusable scratch object for line intersection to eliminate GC allocations
var _scratchLineIntersect = { x: 0, y: 0, ua: 0, ub: 0 };

function lineIntersectScratch(x1, y1, x2, y2, x3, y3, x4, y4, out) {
    const target = out || _scratchLineIntersect;
    const denom = (y4 - y3) * (x2 - x1) - (x4 - x3) * (y2 - y1);
    if (Math.abs(denom) < 0.000001) return null;
    const ua = ((x4 - x3) * (y1 - y3) - (y4 - y3) * (x1 - x3)) / denom;
    const ub = ((x2 - x1) * (y1 - y3) - (y2 - y1) * (x1 - x3)) / denom;
    if (ua >= 0 && ua <= 1 && ub >= 0 && ub <= 1) {
        target.x = x1 + ua * (x2 - x1);
        target.y = y1 + ua * (y2 - y1);
        target.ua = ua;
        target.ub = ub;
        return target;
    }
    return null;
}

function lineIntersect(x1, y1, x2, y2, x3, y3, x4, y4) {
    const denom = (y4 - y3) * (x2 - x1) - (x4 - x3) * (y2 - y1);
    if (Math.abs(denom) < 0.000001) return null;
    const ua = ((x4 - x3) * (y1 - y3) - (y4 - y3) * (x1 - x3)) / denom;
    const ub = ((x2 - x1) * (y1 - y3) - (y2 - y1) * (x1 - x3)) / denom;
    if (ua >= 0 && ua <= 1 && ub >= 0 && ub <= 1) {
        return { x: x1 + ua * (x2 - x1), y: y1 + ua * (y2 - y1), ua, ub };
    }
    return null;
}

function rayIntersectCircle(x0, y0, dirX, dirY, cx, cy, r) {
    const vx = cx - x0;
    const vy = cy - y0;
    const tProj = vx * dirX + vy * dirY;
    if (tProj < -r) return -1;
    const dPerpSq = (vx * vx + vy * vy) - (tProj * tProj);
    const rSq = r * r;
    if (dPerpSq > rSq) return -1;
    const dHalf = Math.sqrt(Math.max(0, rSq - dPerpSq));
    const t1 = tProj - dHalf;
    if (t1 > 0) return t1;
    const t2 = tProj + dHalf;
    if (t2 > 0) return 0;
    return -1;
}

function rayIntersectOBB(x0, y0, dirX, dirY, bx, by, bAngle, w, h) {
    const cos = Math.cos(-bAngle);
    const sin = Math.sin(-bAngle);
    const dx = x0 - bx;
    const dy = y0 - by;
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const ldirX = dirX * cos - dirY * sin;
    const ldirY = dirX * sin + dirY * cos;

    const halfW = w * 0.5;
    const halfH = h * 0.5;

    let tMin = -Infinity;
    let tMax = Infinity;

    if (Math.abs(ldirX) > 1e-6) {
        let t1 = (-halfW - lx) / ldirX;
        let t2 = (halfW - lx) / ldirX;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return -1;
    } else {
        if (lx < -halfW || lx > halfW) return -1;
    }

    if (Math.abs(ldirY) > 1e-6) {
        let t1 = (-halfH - ly) / ldirY;
        let t2 = (halfH - ly) / ldirY;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tMin) tMin = t1;
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return -1;
    } else {
        if (ly < -halfH || ly > halfH) return -1;
    }

    if (tMax < 0) return -1;
    if (tMin > 0) return tMin;
    return 0;
}

function rayIntersectSegment(x0, y0, dirX, dirY, ax, ay, bx, by) {
    const ex = bx - ax;
    const ey = by - ay;
    const det = dirX * ey - dirY * ex;
    if (Math.abs(det) < 1e-6) return -1;

    const wx = ax - x0;
    const wy = ay - y0;

    const t = (wx * ey - wy * ex) / det;
    const s = (wx * dirY - wy * dirX) / det;

    if (t >= 0 && s >= 0 && s <= 1.0) {
        return t;
    }
    return -1;
}

// Expose globals across window and globalThis
if (typeof window !== 'undefined') {
    window.distSq = distSq;
    window.dist = dist;
    window.angleBetween = angleBetween;
    window.normalizeAngle = normalizeAngle;
    window.lerpAngle = lerpAngle;
    window.distToSegment = distToSegment;
    window.lineIntersect = lineIntersect;
    window.lineIntersectScratch = lineIntersectScratch;
    window._scratchLineIntersect = _scratchLineIntersect;
    window.rayIntersectCircle = rayIntersectCircle;
    window._rayIntersectCircle = rayIntersectCircle;
    window.rayIntersectOBB = rayIntersectOBB;
    window._rayIntersectOBB = rayIntersectOBB;
    window.rayIntersectSegment = rayIntersectSegment;
    window._rayIntersectSegment = rayIntersectSegment;
    window.darkenHexColor = darkenHexColor;
    window.adjustHexColor = adjustHexColor;
    window.mixHexColor = mixHexColor;
    window.catmullRom = catmullRom;
}
function hexToRgb(hex) {
    if (typeof hex !== 'string' || !hex.startsWith('#')) return { r: 128, g: 128, b: 128 };
    let c = hex.slice(1);
    if (c.length === 3) c = c.split('').map(x => x + x).join('');
    const num = parseInt(c, 16);
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}
function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map(x => {
        const h = Math.max(0, Math.min(255, Math.round(x))).toString(16);
        return h.length === 1 ? '0' + h : h;
    }).join('');
}
function lerpColor(c1, c2, t) {
    const rgb1 = hexToRgb(c1);
    const rgb2 = hexToRgb(c2);
    const clampedT = Math.max(0, Math.min(1, t));
    return rgbToHex(
        rgb1.r + (rgb2.r - rgb1.r) * clampedT,
        rgb1.g + (rgb2.g - rgb1.g) * clampedT,
        rgb1.b + (rgb2.b - rgb1.b) * clampedT
    );
}
function createSeededRng(seed) {
    let s = (Number(seed) || 1337) >>> 0;
    if (s === 0) s = 0x6d2b79f5;
    return function () {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

var _simplexSeed = 1337;
var _simplexNoise2D = null;
var _simplexNoise3D = null;
var _flowNoise3DX = null;
var _flowNoise3DY = null;
var _oceanCurrentScratch = { vx: 0, vy: 0 };

function _resolveSimplexLib() {
    if (typeof SimplexNoise !== 'undefined' && SimplexNoise) return SimplexNoise;
    if (typeof globalThis !== 'undefined' && globalThis.SimplexNoise) return globalThis.SimplexNoise;
    if (typeof require === 'function') {
        try { return require('./lib/simplex-noise.min.js'); } catch (e) {}
    }
    return null;
}

function initSimplexNoise(seed) {
    const nextSeed = (seed !== undefined && seed !== null)
        ? ((Number(seed) >>> 0) || 1)
        : (((Date.now() ^ ((Math.random() * 0xffffffff) >>> 0)) >>> 0) || 1);
    _simplexSeed = nextSeed;
    const lib = _resolveSimplexLib();
    if (lib && typeof lib.createNoise2D === 'function' && typeof lib.createNoise3D === 'function') {
        _simplexNoise2D = lib.createNoise2D(createSeededRng(nextSeed));
        _simplexNoise3D = lib.createNoise3D(createSeededRng(nextSeed ^ 0x9e3779b9));
        _flowNoise3DX = lib.createNoise3D(createSeededRng(nextSeed ^ 0x85ebca6b));
        _flowNoise3DY = lib.createNoise3D(createSeededRng(nextSeed ^ 0xc2b2ae35));
    } else {
        const sOff = (nextSeed % 1024) * 0.137;
        _simplexNoise2D = (x, y) => Math.sin(x * 1.13 + sOff) * Math.cos(y * 1.07 - sOff);
        _simplexNoise3D = (x, y, z) => Math.sin(x * 1.13 + z * 0.71 + sOff) * Math.cos(y * 1.07 - z * 0.53);
        _flowNoise3DX = _simplexNoise3D;
        _flowNoise3DY = (x, y, z) => Math.cos(x * 0.97 - z * 0.61 + sOff) * Math.sin(y * 1.21 + z * 0.43);
    }
    return _simplexSeed;
}

function _ensureSimplexNoise() {
    if (!_simplexNoise2D) initSimplexNoise(_simplexSeed);
}

function simplexNoise2D(x, y) {
    _ensureSimplexNoise();
    return _simplexNoise2D(x, y);
}

function simplexNoise3D(x, y, z) {
    _ensureSimplexNoise();
    return _simplexNoise3D(x, y, z);
}

function simplexFbm2D(x, y, octaves = 2, lacunarity = 2.0, gain = 0.5) {
    _ensureSimplexNoise();
    let sum = 0;
    let amp = 1.0;
    let freq = 1.0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
        sum += _simplexNoise2D(x * freq, y * freq) * amp;
        norm += amp;
        freq *= lacunarity;
        amp *= gain;
    }
    return norm > 0 ? (sum / norm) : 0;
}

function sampleOceanCurrent(x, y, time = 0, out = null) {
    _ensureSimplexNoise();
    const target = out || _oceanCurrentScratch;
    const scale = 0.0011;
    const t = time * 0.085;
    target.vx = _flowNoise3DX(x * scale, y * scale, t);
    target.vy = _flowNoise3DY(x * scale, y * scale, t);
    return target;
}

// Unified floorDepth depth-illusion constants & zero-allocation helpers (0 = active play plane, 40 = seabed / ground plane)
var FLOOR_DEPTH_GROUND = 40;
var FLOOR_DEPTH_MAX = 40;
var _floorDepthVisualsScratch = {
    floorDepth: 0,
    depthRatio: 0,
    groundProgress: 0,
    darken: 1.0,
    darkenTint: 0xffffff,
    blurAmount: 0.0,
    warpStrength: 0.0
};

function clampFloorDepth(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
    return value <= 0 ? 0 : (value >= FLOOR_DEPTH_MAX ? FLOOR_DEPTH_MAX : value);
}

function floorDepthToRatio(floorDepth) {
    // Optical shader attenuation ratio (0.0 at active play plane, 0.40 at ground plane)
    return clampFloorDepth(floorDepth) * 0.01;
}

function floorDepthToGroundProgress(floorDepth) {
    // Shadow/scale settling progress (0.0 at active play plane, 1.0 on ground at floorDepth = 40)
    return clampFloorDepth(floorDepth) / FLOOR_DEPTH_GROUND;
}

function darkenHexColor(hex, factor) {
    const f = (factor <= 0) ? 0 : (factor >= 1 ? 1 : factor);
    const r = Math.min(255, Math.max(0, Math.round(((hex >> 16) & 255) * f)));
    const g = Math.min(255, Math.max(0, Math.round(((hex >> 8) & 255) * f)));
    const b = Math.min(255, Math.max(0, Math.round((hex & 255) * f)));
    return (r << 16) | (g << 8) | b;
}

function adjustHexColor(hex, factor) {
    const r = Math.min(255, Math.max(0, Math.round(((hex >> 16) & 0xff) * factor)));
    const g = Math.min(255, Math.max(0, Math.round(((hex >> 8) & 0xff) * factor)));
    const b = Math.min(255, Math.max(0, Math.round((hex & 0xff) * factor)));
    return (r << 16) | (g << 8) | b;
}

function mixHexColor(aHex, bHex, t) {
    const ar = (aHex >> 16) & 0xff, ag = (aHex >> 8) & 0xff, ab = aHex & 0xff;
    const br = (bHex >> 16) & 0xff, bg = (bHex >> 8) & 0xff, bb = bHex & 0xff;
    const r = Math.min(255, Math.max(0, Math.round(ar + (br - ar) * t)));
    const g = Math.min(255, Math.max(0, Math.round(ag + (bg - ag) * t)));
    const b = Math.min(255, Math.max(0, Math.round(ab + (bb - ab) * t)));
    return (r << 16) | (g << 8) | b;
}

function catmullRom(p0, p1, p2, p3, u) {
    const u2 = u * u;
    const u3 = u2 * u;
    return 0.5 * (
        (2 * p1) +
        (-p0 + p2) * u +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * u3
    );
}

function computeFloorDepthVisuals(floorDepth, out) {
    const dst = out || _floorDepthVisualsScratch;
    const fd = clampFloorDepth(floorDepth);
    const t = fd * 0.01;
    const groundProgress = fd / FLOOR_DEPTH_GROUND;
    const darken = 1.0 - 0.18 * t;
    const r = Math.min(255, Math.max(0, Math.round(255 * darken * (1.0 - 0.04 * t))));
    const g = Math.min(255, Math.max(0, Math.round(255 * darken * (1.0 - 0.01 * t))));
    const b = Math.min(255, Math.max(0, Math.round(255 * darken * Math.min(1.0, 1.0 + 0.03 * t))));
    dst.floorDepth = fd;
    dst.depthRatio = t;
    dst.groundProgress = groundProgress;
    dst.darken = darken;
    dst.darkenTint = (r << 16) | (g << 8) | b;
    dst.blurAmount = t * 0.42;
    dst.warpStrength = t * 0.65;
    return dst;
}

// Shared zero-allocation circular Arena boundary helper
const _circularArenaHitScratch = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    nx: 0,
    ny: 0,
    hitX: 0,
    hitY: 0,
    dist: 0,
    maxR: 0
};

function isCircularArenaMode() {
    return (typeof currentMode !== 'undefined' && currentMode === 'ARENA');
}

function getCircularArenaBounds(arenaW, arenaH, pad = 0) {
    const w = (arenaW !== undefined) ? arenaW : ((typeof ARENA_WIDTH !== 'undefined') ? ARENA_WIDTH : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 2400));
    const h = (arenaH !== undefined) ? arenaH : ((typeof ARENA_HEIGHT !== 'undefined') ? ARENA_HEIGHT : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 2400));
    _circularArenaHitScratch.dist = Math.min(w, h) * 0.5;
    _circularArenaHitScratch.maxR = Math.max(10, _circularArenaHitScratch.dist - pad);
    _circularArenaHitScratch.x = w * 0.5;
    _circularArenaHitScratch.y = h * 0.5;
    return _circularArenaHitScratch;
}

function clampPointToCircularArena(x, y, vx, vy, pad, restitution, arenaW, arenaH, out = _circularArenaHitScratch) {
    const w = (arenaW !== undefined) ? arenaW : ((typeof ARENA_WIDTH !== 'undefined') ? ARENA_WIDTH : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 2400));
    const h = (arenaH !== undefined) ? arenaH : ((typeof ARENA_HEIGHT !== 'undefined') ? ARENA_HEIGHT : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 2400));
    const cx = w * 0.5;
    const cy = h * 0.5;
    const outerR = Math.min(w, h) * 0.5;
    const maxR = Math.max(10, outerR - (pad || 0));
    const dx = x - cx;
    const dy = y - cy;
    const dSq = dx * dx + dy * dy;
    if (dSq <= maxR * maxR) return false;

    const d = Math.sqrt(dSq) || 0.0001;
    const ux = dx / d; // outward unit vector
    const uy = dy / d;
    const nx = -ux;    // inward wall normal
    const ny = -uy;
    const rest = (restitution !== undefined) ? restitution : 0.5;
    let nvx = vx || 0;
    let nvy = vy || 0;
    const dot = nvx * nx + nvy * ny;
    if (dot < 0) {
        nvx -= (1.0 + rest) * dot * nx;
        nvy -= (1.0 + rest) * dot * ny;
    }

    out.x = cx + ux * maxR;
    out.y = cy + uy * maxR;
    out.vx = nvx;
    out.vy = nvy;
    out.nx = nx;
    out.ny = ny;
    out.hitX = cx + ux * outerR;
    out.hitY = cy + uy * outerR;
    out.dist = d;
    out.maxR = maxR;
    return true;
}

if (typeof window !== 'undefined') {
    window.FLOOR_DEPTH_GROUND = FLOOR_DEPTH_GROUND;
    window.isCircularArenaMode = isCircularArenaMode;
    window.getCircularArenaBounds = getCircularArenaBounds;
    window.clampPointToCircularArena = clampPointToCircularArena;
    window.FLOOR_DEPTH_MAX = FLOOR_DEPTH_MAX;
    window.clampFloorDepth = clampFloorDepth;
    window.floorDepthToRatio = floorDepthToRatio;
    window.floorDepthToGroundProgress = floorDepthToGroundProgress;
    window.darkenHexColor = darkenHexColor;
    window.computeFloorDepthVisuals = computeFloorDepthVisuals;
    window.hexToRgb = hexToRgb;
    window.rgbToHex = rgbToHex;
    window.lerpColor = lerpColor;
    window.createSeededRng = createSeededRng;
    window.initSimplexNoise = initSimplexNoise;
    window.simplexNoise2D = simplexNoise2D;
    window.simplexNoise3D = simplexNoise3D;
    window.simplexFbm2D = simplexFbm2D;
    window.sampleOceanCurrent = sampleOceanCurrent;
}
if (typeof globalThis !== 'undefined') {
    globalThis.FLOOR_DEPTH_GROUND = FLOOR_DEPTH_GROUND;
    globalThis.FLOOR_DEPTH_MAX = FLOOR_DEPTH_MAX;
    globalThis.clampFloorDepth = clampFloorDepth;
    globalThis.floorDepthToRatio = floorDepthToRatio;
    globalThis.floorDepthToGroundProgress = floorDepthToGroundProgress;
    globalThis.darkenHexColor = darkenHexColor;
    globalThis.computeFloorDepthVisuals = computeFloorDepthVisuals;
    globalThis.hexToRgb = hexToRgb;
    globalThis.rgbToHex = rgbToHex;
    globalThis.lerpColor = lerpColor;
    globalThis.createSeededRng = createSeededRng;
    globalThis.initSimplexNoise = initSimplexNoise;
    globalThis.simplexNoise2D = simplexNoise2D;
    globalThis.simplexNoise3D = simplexNoise3D;
    globalThis.simplexFbm2D = simplexFbm2D;
    globalThis.sampleOceanCurrent = sampleOceanCurrent;
    globalThis.distSq = distSq;
    globalThis.dist = dist;
    globalThis.angleBetween = angleBetween;
    globalThis.normalizeAngle = normalizeAngle;
    globalThis.lerpAngle = lerpAngle;
    globalThis.distToSegment = distToSegment;
    globalThis.lineIntersect = lineIntersect;
    globalThis.lineIntersectScratch = lineIntersectScratch;
    globalThis._scratchLineIntersect = _scratchLineIntersect;
    globalThis.rayIntersectCircle = rayIntersectCircle;
    globalThis._rayIntersectCircle = rayIntersectCircle;
    globalThis.rayIntersectOBB = rayIntersectOBB;
    globalThis._rayIntersectOBB = rayIntersectOBB;
    globalThis.rayIntersectSegment = rayIntersectSegment;
    globalThis._rayIntersectSegment = rayIntersectSegment;
    globalThis.darkenHexColor = darkenHexColor;
    globalThis.adjustHexColor = adjustHexColor;
    globalThis.mixHexColor = mixHexColor;
    globalThis.catmullRom = catmullRom;
    globalThis.isCircularArenaMode = isCircularArenaMode;
    globalThis.getCircularArenaBounds = getCircularArenaBounds;
    globalThis.clampPointToCircularArena = clampPointToCircularArena;
    globalThis._circularArenaHitScratch = _circularArenaHitScratch;
}
