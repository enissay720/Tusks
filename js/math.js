/**
 * math.js - High-Performance Mathematical & Geometric Utilities
 * Narwhale 1.4.4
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
if (typeof window !== 'undefined') {
    window.hexToRgb = hexToRgb;
    window.rgbToHex = rgbToHex;
    window.lerpColor = lerpColor;
}
if (typeof globalThis !== 'undefined') {
    globalThis.hexToRgb = hexToRgb;
    globalThis.rgbToHex = rgbToHex;
    globalThis.lerpColor = lerpColor;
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
}
