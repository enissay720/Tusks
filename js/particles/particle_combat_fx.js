// Combat Slice Swoop & Tusk Clash Strike FX
class SliceSwoopParticle {
    constructor(x, y, vx, vy, color, curveRate = 3.5, size = 3.2, life = 0.28, isTusk = false, cutAngle = null, impactSpeed = 0) {
        this.trail = [];
        this.init(x, y, vx, vy, color, curveRate, size, life, isTusk, cutAngle, impactSpeed);
    }
    init(x, y, vx, vy, color, curveRate = 3.5, size = 3.2, life = 0.34, isTusk = false, cutAngle = null, impactSpeed = 0) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.color = color || '#ef4444';
        this.curveRate = curveRate;
        this.size = size;
        this.life = life;
        this.maxLife = Math.max(0.01, life);
        this.isTusk = (isTusk === true) || (this.color === '#ffffff');
        this.angle = (cutAngle !== null && cutAngle !== undefined) ? cutAngle : Math.atan2(vy, vx);
        this.impactSpeed = impactSpeed || (Math.hypot(vx, vy) * 4);
        this.trail.length = 0;
        this.trail.push({ x, y });
        this.maxTrail = 6;

        // Configurable thickness variance (differs ±20% around baseline by default: [0.80, 1.20])
        const minThick = (typeof sliceFXThicknessMin !== 'undefined' ? sliceFXThicknessMin : 0.80);
        const maxThick = (typeof sliceFXThicknessMax !== 'undefined' ? sliceFXThicknessMax : 1.20);
        this.thicknessMulti = minThick + Math.random() * Math.max(0, maxThick - minThick);

        // Configurable opacity variance (differs ±20% around baseline 0.80 by default: [0.64, 0.96])
        const minOp = (typeof sliceFXOpacityMin !== 'undefined' ? sliceFXOpacityMin : 0.64);
        const maxOp = (typeof sliceFXOpacityMax !== 'undefined' ? sliceFXOpacityMax : 0.96);
        this.baseAlpha = minOp + Math.random() * Math.max(0, maxOp - minOp);

        return this;
    }
    update(dt) {
        const speed = Math.hypot(this.vx, this.vy);
        let curAngle = Math.atan2(this.vy, this.vx);
        curAngle += this.curveRate * dt;
        const damping = Math.max(0, 1.0 - 2.2 * dt);
        this.vx = Math.cos(curAngle) * speed * damping;
        this.vy = Math.sin(curAngle) * speed * damping;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.angle = curAngle;
        this.trail.unshift({ x: this.x, y: this.y });
        if (this.trail.length > this.maxTrail) this.trail.pop();
        this.life -= dt;
    }
}

function spawnSliceSwoopFX(x, y, cutAngle, color, isTusk = false, count = 2, impactSpeed = 0) {
    if (typeof sliceFXEnabled !== 'undefined' && !sliceFXEnabled) return;
    if (typeof particles === 'undefined' || !particles) return;

    let tuskFlag = false;
    let particleCount = 2;

    if (typeof isTusk === 'boolean') {
        tuskFlag = isTusk;
        particleCount = (typeof count === 'number' && count > 0) ? count : 2;
    } else if (typeof isTusk === 'number') {
        // Backwards compatibility where 5th arg was count (e.g. Suite 26 test with count = 8)
        particleCount = isTusk;
        tuskFlag = (color === '#ffffff');
    }

    const col = tuskFlag ? '#ffffff' : (color || '#ef4444');
    const baseDuration = (typeof sliceFXDuration !== 'undefined' ? sliceFXDuration : 0.34);
    const baseScale = (typeof sliceFXScale !== 'undefined' ? sliceFXScale : 1.0);

    for (let i = 0; i < particleCount; i++) {
        const dir = (i % 2 === 0 ? 1 : -1);
        const angSpread = (particleCount > 1) ? ((i - (particleCount - 1) / 2) * 0.15) : 0;
        const curAngle = (cutAngle || 0) + angSpread;
        const speed = 60 + Math.random() * 40;
        const vx = Math.cos(curAngle) * speed;
        const vy = Math.sin(curAngle) * speed;
        const curveRate = dir * (1.8 + Math.random() * 1.5);
        const size = 3.2 * baseScale;
        const life = baseDuration * (0.9 + Math.random() * 0.2);

        const swoop = (typeof getPooledSliceSwoopParticle === 'function')
            ? getPooledSliceSwoopParticle(x, y, vx, vy, col, curveRate, size, life, tuskFlag, curAngle)
            : new SliceSwoopParticle(x, y, vx, vy, col, curveRate, size, life, tuskFlag, curAngle);
        swoop.impactSpeed = impactSpeed || 320;
        particles.push(swoop);
    }
}

/**
 * TuskClashStrikeFX - Dedicated Tusk-to-Tusk Collision Strike FX
 * Animates a curved crescent blade through 2 distinct visual phases (total lifetime: 1.25 seconds):
 * - Phase 1 (Creation, 0.0s to 0.42s): sweeps into existence from left to right,
 *   growing from a sharp lead tip into the full crescent blade with a thin black outline.
 * - Apex Hold (0.42s to 0.50s): full crescent blade at peak luminance.
 * - Phase 2 (Fade, 0.50s to 1.25s): erodes from left to right, decaying from the tail
 *   towards the head tip until only a sharp shard dissolves away.
 * Exactly 1 crescent spawned per collision strike.
 */
class TuskClashStrikeFX {
    constructor(x, y, angle = 0, impactSpeed = 300) {
        this.x = x;
        this.y = y;
        this.baseAngle = angle;
        this.angle = angle;
        this.impactSpeed = impactSpeed;
        const duration = (typeof tuskClashFXDuration !== 'undefined' ? tuskClashFXDuration : 0.75);
        this.life = duration;
        this.maxLife = duration;
        this.isTuskClashStrike = true;
        this.curveDir = Math.random() < 0.5 ? 1 : -1;

        // Subtle water drift in collision normal direction with drag damping
        const driftSpeed = 12 + Math.min(18, (impactSpeed / 300) * 12);
        this.vx = Math.cos(angle) * driftSpeed;
        this.vy = Math.sin(angle) * driftSpeed;

        const speedScale = 0.85 + Math.min(0.40, (impactSpeed / 450) * 0.40);
        const lengthScale = (typeof tuskClashFXLengthScale !== 'undefined' ? tuskClashFXLengthScale : 0.95);
        const widthScale = (typeof tuskClashFXWidthScale !== 'undefined' ? tuskClashFXWidthScale : 0.85);

        this.radius = 52.0 * speedScale * lengthScale;
        this.maxThickness = 13.5 * speedScale * widthScale;
        this.arcSpan = 1.85 * lengthScale;

        this.history = [{ x: this.x, y: this.y, angle: this.angle, alpha: 0.90 }];
    }

    getAnimationRange() {
        const progress = Math.max(0, Math.min(1.0, 1.0 - (this.life / this.maxLife)));
        let uMin = 0.0;
        let uMax = 1.0;
        let alpha = 0.88;

        if (progress <= 0.42) {
            // Phase 1: Creation (sweeps from tail u=0 to head u=1)
            const t1 = progress / 0.42;
            const ease1 = Math.sin(t1 * Math.PI * 0.5); // Snappy growth
            uMin = 0.0;
            uMax = Math.max(0.04, ease1);
            alpha = 0.90;
        } else if (progress <= 0.50) {
            // Apex hold (full crescent blade)
            uMin = 0.0;
            uMax = 1.0;
            alpha = 0.90;
        } else {
            // Phase 2: Fade (decay/erosion from tail u=0 -> 1 while head stays at 1)
            const t2 = (progress - 0.50) / 0.50;
            const ease2 = Math.pow(t2, 1.35); // Smooth tail erosion
            uMin = Math.min(0.98, ease2);
            uMax = 1.0;
            alpha = Math.max(0, 0.90 * Math.pow(1.0 - t2, 1.25));
        }

        return { uMin, uMax, alpha };
    }

    getPolygonPoints(uMin, uMax, steps = 24) {
        if (!this._ptsPool) this._ptsPool = [];
        const pts = this._ptsPool;
        let ptCount = 0;
        const R = this.radius;
        const maxW = this.maxThickness;
        const span = this.arcSpan * this.curveDir;
        const cosA = Math.cos(this.angle);
        const sinA = Math.sin(this.angle);

        // 1. Outer convex edge: u goes from uMin to uMax
        for (let i = 0; i <= steps; i++) {
            const u = uMin + (i / steps) * (uMax - uMin);
            const phi = -Math.PI * 0.5 + (u - 0.5) * span;
            const w = maxW * Math.sin(Math.pow(u, 0.85) * Math.PI);
            const rCur = R + w * 0.5;
            const lx = Math.cos(phi) * rCur;
            const ly = Math.sin(phi) * rCur + R;
            let pt = pts[ptCount];
            if (!pt) { pt = { x: 0, y: 0 }; pts[ptCount] = pt; }
            pt.x = this.x + lx * cosA - ly * sinA;
            pt.y = this.y + lx * sinA + ly * cosA;
            ptCount++;
        }

        // 2. Inner concave edge: u goes from uMax back down to uMin
        for (let i = steps; i >= 0; i--) {
            const u = uMin + (i / steps) * (uMax - uMin);
            const phi = -Math.PI * 0.5 + (u - 0.5) * span;
            const w = maxW * Math.sin(Math.pow(u, 0.85) * Math.PI);
            const rCur = R - w * 0.5;
            const lx = Math.cos(phi) * rCur;
            const ly = Math.sin(phi) * rCur + R;
            let pt = pts[ptCount];
            if (!pt) { pt = { x: 0, y: 0 }; pts[ptCount] = pt; }
            pt.x = this.x + lx * cosA - ly * sinA;
            pt.y = this.y + lx * sinA + ly * cosA;
            ptCount++;
        }
        pts.length = ptCount;

        return pts;
    }

    update(dt) {
        this.life -= dt;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.vx *= Math.max(0, 1.0 - 2.5 * dt);
        this.vy *= Math.max(0, 1.0 - 2.5 * dt);

        const progress = Math.max(0, Math.min(1.0, 1.0 - (this.life / this.maxLife)));
        const rotOffset = Math.sin(progress * Math.PI * 0.5) * 0.18 * this.curveDir;
        this.angle = this.baseAngle + rotOffset;

        const anim = this.getAnimationRange();
        this.history[0] = { x: this.x, y: this.y, angle: this.angle, alpha: anim.alpha };
    }
}

function spawnTuskClashStrikeFX(x, y, angle = 0, impactSpeed = 300) {
    if (typeof particles === 'undefined' || !particles) return;
    if (typeof tuskClashFXEnabled !== 'undefined' && !tuskClashFXEnabled) return;
    // Debounce proximity check: do not spawn duplicate if another clash strike was created within 30px in the last 0.30s
    for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        if (pt && pt.isTuskClashStrike && (pt.maxLife - pt.life < 0.30) && Math.hypot(pt.x - x, pt.y - y) < 30) {
            return;
        }
    }
    const strike = new TuskClashStrikeFX(x, y, angle, impactSpeed);
    particles.push(strike);
}

function parseColorToNumber(c, fallback = 0xffffff) {
    if (typeof c === 'number') return c;
    if (typeof c === 'string') {
        if (c.charCodeAt(0) === 35) {
            if (c.length === 7) return parseInt(c.substring(1), 16);
            if (c.length === 4) return parseInt(c[1] + c[1] + c[2] + c[2] + c[3] + c[3], 16);
        }
    }
    return fallback;
}

function adjustColor(num, factor) {
    const r = Math.min(255, Math.max(0, Math.round(((num >> 16) & 0xff) * factor)));
    const g = Math.min(255, Math.max(0, Math.round(((num >> 8) & 0xff) * factor)));
    const b = Math.min(255, Math.max(0, Math.round((num & 0xff) * factor)));
    return (r << 16) | (g << 8) | b;
}

/**
 * HarpoonScrapeFX
 * Emitted when a harpoon scrapes a tusk or obstacle without directly impacting.
 * Renders many little fast-moving bits of debris (elongated shards and crumb particulate)
 * moving forward in the direction of the harpoon with 80% opacity.
 */
