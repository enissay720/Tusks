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
 * Precomputed unit shapes for Bash FX and Clash FX middle burst variants.
 * Zero-allocation static vertex arrays matching concept art silhouettes.
 */
const _CLASH_MID_VARIANTS = [
    // Variant 0: Asymmetric multi-pointed jagged star burst (left sketch)
    [
        [0.08, -1.00], [0.34, -0.44], [0.96, -0.32], [0.56, 0.14],
        [0.74, 0.78], [0.16, 0.56], [-0.26, 0.96], [-0.46, 0.34],
        [-0.98, 0.18], [-0.54, -0.22], [-0.66, -0.76], [-0.12, -0.50]
    ],
    // Variant 1: Spade / arrow / flame peak (middle sketch)
    [
        [0.00, -1.08], [0.46, -0.28], [0.94, 0.20], [0.56, 0.44],
        [0.24, 0.78], [0.00, 1.00], [-0.28, 0.72], [-0.58, 0.42],
        [-0.92, 0.16], [-0.44, -0.30]
    ],
    // Variant 2: Compact faceted diamond / rhombus (right sketch)
    [
        [0.02, -0.96], [0.58, -0.22], [0.90, 0.12], [0.42, 0.62],
        [-0.04, 0.94], [-0.54, 0.52], [-0.88, 0.06], [-0.48, -0.38]
    ]
];

const _BASH_CENTER_VERTS = [
    // Oriented with +X along spike tip direction; bold forked/fishtail base matching concept art
    [1.00, 0.00],
    [0.60, 0.09],
    [0.24, 0.17],
    [-0.12, 0.27],
    [-0.42, 0.42],
    [-0.64, 0.46],
    [-0.60, 0.26],
    [-0.40, 0.10],
    [-0.32, 0.00],
    [-0.40, -0.10],
    [-0.60, -0.26],
    [-0.64, -0.46],
    [-0.42, -0.42],
    [-0.12, -0.27],
    [0.24, -0.17],
    [0.60, -0.09]
];

/**
 * Selects the tusk-on-tusk combat FX category & variant from impact physics and angle.
 * - High rotational force -> 'slice' (multi-variant by angle + random chance)
 * - Low to moderate rotational force + nearly perpendicular -> 'bash'
 * - Low to moderate rotational force + non-perpendicular converging -> 'clash' (random middle variant)
 */
function selectTuskCombatFXType(dirAX, dirAY, dirBX, dirBY, rotForceA, rotForceB, totalEnergy, cutThreshold) {
    const absDot = Math.abs(dirAX * dirBX + dirAY * dirBY); // 0 = perpendicular (90 deg), 1 = parallel (0/180 deg)
    const maxRot = Math.max(rotForceA || 1.0, rotForceB || 1.0);
    // Allow some rotational force during bash/clash (reserve slice for strong rotational whip)
    const rotSliceThreshold = 1.95;
    const perpDotThreshold = 0.44; // ~64 deg - 90 deg -> Bash FX

    let fxType = 'clash';
    let variant = Math.floor(Math.random() * 3);

    if (maxRot >= rotSliceThreshold) {
        fxType = 'slice';
        // Angle-weighted variant selection with random chance roll
        const roll = Math.random();
        if (absDot < 0.38) {
            variant = (roll < 0.55) ? 2 : (roll < 0.85 ? 1 : 0);
        } else if (absDot < 0.72) {
            variant = (roll < 0.50) ? 1 : (roll < 0.80 ? 0 : 2);
        } else {
            variant = (roll < 0.55) ? 0 : (roll < 0.85 ? 1 : 2);
        }
    } else if (absDot <= perpDotThreshold) {
        fxType = 'bash';
        variant = 0;
    } else {
        fxType = 'clash';
        variant = Math.floor(Math.random() * _CLASH_MID_VARIANTS.length);
    }

    // Power scaling: current Tusk Slice FX size is strictly the 1.0x ceiling
    const safeThresh = Math.max(1, cutThreshold || 220);
    const maxRefEnergy = safeThresh * 2.6;
    const rawRatio = (totalEnergy || safeThresh) / maxRefEnergy;
    const powerScale = Math.max(0.42, Math.min(1.0, rawRatio));
    const fxIntensity = Math.max(0.0, Math.min(1.0, (powerScale - 0.42) / (1.0 - 0.42)));
    const dazeGain = (10 + fxIntensity * 70) * 0.80;

    return { fxType, variant, powerScale, fxIntensity, dazeGain };
}

/**
 * TuskClashStrikeFX - Dedicated Tusk-to-Tusk Combat FX Suite
 * Supports 3 distinct FX categories scaled by impact power (capped at 1.0x baseline Slice size):
 *   - 'slice': Sweeping curved crescent blade (3 angle/chance variants)
 *   - 'clash': Symmetrical opposing crescent wings + random middle burst (3 variants), decay 20% longer than creation
 *   - 'bash':  Impact-aligned forked-base central spike + flanking vertical streaks
 */
class TuskClashStrikeFX {
    constructor(x, y, angle = 0, impactSpeed = 300, options = null) {
        const opts = options || {};
        this.x = x;
        this.y = y;
        this.baseAngle = angle;
        this.angle = angle;
        this.impactSpeed = impactSpeed;
        this.fxType = opts.fxType || 'slice';
        this.variant = (opts.variant !== undefined) ? opts.variant : 0;
        const duration = (opts.duration !== undefined)
            ? Math.max(0.12, opts.duration)
            : (typeof tuskClashFXDuration !== 'undefined' ? tuskClashFXDuration : 0.75);
        this.life = duration;
        this.maxLife = duration;
        this.isTuskClashStrike = true;
        this.isSegmentCutFX = Boolean(opts.isSegmentCutFX);
        this.alphaScale = (opts.alphaScale !== undefined) ? Math.max(0.05, Math.min(1.0, opts.alphaScale)) : 1.0;
        this.tintColor = (opts.tintColor !== undefined && opts.tintColor !== null) ? opts.tintColor : null;
        this.tintStrength = (opts.tintStrength !== undefined) ? Math.max(0, Math.min(1.0, opts.tintStrength)) : (this.tintColor !== null ? 0.30 : 0.0);
        this.curveDir = (opts.curveDir !== undefined) ? opts.curveDir : (Math.random() < 0.5 ? 1 : -1);

        // Power scaling capped strictly at 1.0x (baseline Tusk Slice FX size is the max cap)
        const computedPower = (opts.powerScale !== undefined)
            ? opts.powerScale
            : (0.45 + Math.min(0.55, (impactSpeed / 560) * 0.55));
        this.powerScale = Math.max(0.42, Math.min(1.0, computedPower));

        // Subtle water drift in collision/impact direction with drag damping
        const driftSpeed = (this.fxType === 'bash')
            ? (18 + Math.min(22, (impactSpeed / 300) * 14))
            : (12 + Math.min(18, (impactSpeed / 300) * 12));
        this.vx = Math.cos(angle) * driftSpeed;
        this.vy = Math.sin(angle) * driftSpeed;

        const lengthScale = (typeof tuskClashFXLengthScale !== 'undefined' ? tuskClashFXLengthScale : 0.95);
        const widthScale = (typeof tuskClashFXWidthScale !== 'undefined' ? tuskClashFXWidthScale : 0.85);

        // Climax size baseline matches Tusk Slice FX capped at 1.0x
        this.radius = 52.0 * this.powerScale * lengthScale;
        this.maxThickness = 13.5 * this.powerScale * widthScale;
        this.arcSpan = ((this.fxType === 'slice' && this.variant === 2) ? 2.05 : 1.85) * lengthScale;
        this.climaxSpan = 46.0 * this.powerScale * lengthScale; // Half-width for Clash & half-length for Bash

        this._ptsPool = [];
        this._auxPtsPool = [];
        this._multiPolys = [[], [], []];
        this._multiPartAlphas = [1.0, 1.0, 1.0];
        this.history = [{ x: this.x, y: this.y, angle: this.angle, alpha: 0.90 }];
    }

    getAnimationRange() {
        const progress = Math.max(0, Math.min(1.0, 1.0 - (this.life / this.maxLife)));
        let uMin = 0.0;
        let uMax = 1.0;
        let alpha = 0.90;

        if (this.fxType === 'clash') {
            // Clash FX: Decay is EXACTLY 20% longer than Creation (creation = 1/2.2, decay = 1.2/2.2)
            const creationFrac = 1.0 / 2.2;
            if (progress <= creationFrac) {
                const t1 = progress / creationFrac;
                uMin = 0.0;
                uMax = Math.max(0.05, Math.sin(t1 * Math.PI * 0.5));
                alpha = 0.92;
            } else {
                const t2 = (progress - creationFrac) / (1.0 - creationFrac);
                uMin = Math.min(0.98, Math.pow(t2, 1.15));
                uMax = 1.0;
                alpha = Math.max(0, 0.92 * Math.pow(1.0 - t2, 1.15));
            }
            alpha *= this.alphaScale;
            return { uMin, uMax, alpha, phase: progress <= creationFrac ? 'create' : 'decay', progress };
        }

        if (this.fxType === 'bash') {
            // Bash FX: Snappy creation (0..0.44), quick peak hold (0.44..0.52), fading shrink (0.52..1.0)
            if (progress <= 0.44) {
                const t1 = progress / 0.44;
                uMin = 0.0;
                uMax = Math.max(0.06, Math.sin(t1 * Math.PI * 0.5));
                alpha = 0.92;
            } else if (progress <= 0.52) {
                uMin = 0.0;
                uMax = 1.0;
                alpha = 0.92;
            } else {
                const t2 = (progress - 0.52) / 0.48;
                uMin = Math.min(0.98, Math.pow(t2, 1.2));
                uMax = 1.0;
                alpha = Math.max(0, 0.92 * Math.pow(1.0 - t2, 1.25));
            }
            alpha *= this.alphaScale;
            return { uMin, uMax, alpha, phase: progress <= 0.52 ? 'create' : 'decay', progress };
        }

        // Default Tusk Slice FX (2-phase traveling crescent)
        if (progress <= 0.42) {
            const t1 = progress / 0.42;
            const ease1 = Math.sin(t1 * Math.PI * 0.5);
            uMin = 0.0;
            uMax = Math.max(0.04, ease1);
            alpha = 0.90;
        } else if (progress <= 0.50) {
            uMin = 0.0;
            uMax = 1.0;
            alpha = 0.90;
        } else {
            const t2 = (progress - 0.50) / 0.50;
            const ease2 = Math.pow(t2, 1.35);
            uMin = Math.min(0.98, ease2);
            uMax = 1.0;
            alpha = Math.max(0, 0.90 * Math.pow(1.0 - t2, 1.25));
        }

        alpha *= this.alphaScale;
        return { uMin, uMax, alpha, phase: progress <= 0.50 ? 'create' : 'decay', progress };
    }

    _pushLocalPt(pool, idx, lx, ly, cosA, sinA) {
        let pt = pool[idx];
        if (!pt) { pt = { x: 0, y: 0 }; pool[idx] = pt; }
        pt.x = this.x + lx * cosA - ly * sinA;
        pt.y = this.y + lx * sinA + ly * cosA;
        return idx + 1;
    }

    getPolygonPoints(uMin, uMax, steps = 24, radiusOffset = 0, thickMulti = 1.0, targetPool = null) {
        const pts = targetPool || this._ptsPool;
        let ptCount = 0;
        const R = this.radius + radiusOffset;
        const maxW = this.maxThickness * thickMulti;
        const span = this.arcSpan * this.curveDir;
        const cosA = Math.cos(this.angle);
        const sinA = Math.sin(this.angle);
        const taperExp = (this.variant === 2) ? 0.65 : 0.85;

        // 1. Outer convex edge: u goes from uMin to uMax
        for (let i = 0; i <= steps; i++) {
            const u = uMin + (i / steps) * (uMax - uMin);
            const phi = -Math.PI * 0.5 + (u - 0.5) * span;
            const w = maxW * Math.sin(Math.pow(u, taperExp) * Math.PI);
            const rCur = R + w * 0.5;
            const lx = Math.cos(phi) * rCur;
            const ly = Math.sin(phi) * rCur + R;
            ptCount = this._pushLocalPt(pts, ptCount, lx, ly, cosA, sinA);
        }

        // 2. Inner concave edge: u goes from uMax back down to uMin
        for (let i = steps; i >= 0; i--) {
            const u = uMin + (i / steps) * (uMax - uMin);
            const phi = -Math.PI * 0.5 + (u - 0.5) * span;
            const w = maxW * Math.sin(Math.pow(u, taperExp) * Math.PI);
            const rCur = R - w * 0.5;
            const lx = Math.cos(phi) * rCur;
            const ly = Math.sin(phi) * rCur + R;
            ptCount = this._pushLocalPt(pts, ptCount, lx, ly, cosA, sinA);
        }
        pts.length = ptCount;
        return pts;
    }

    /**
     * Generates zero-allocation world-space polygon arrays for Clash FX (3 parts: left wing, right wing, middle burst)
     * and Bash FX (3 parts: forked-base central spike, left flanking blade, right flanking blade).
     */
    getMultiPartPolygons() {
        const progress = Math.max(0, Math.min(1.0, 1.0 - (this.life / this.maxLife)));
        const cosA = Math.cos(this.angle);
        const sinA = Math.sin(this.angle);
        const S = this.climaxSpan;
        const polys = this._multiPolys;
        const partAlphas = this._multiPartAlphas;
        polys[0].length = 0;
        polys[1].length = 0;
        polys[2].length = 0;
        const basePeakAlpha = 0.92 * this.alphaScale;
        partAlphas[0] = basePeakAlpha;
        partAlphas[1] = basePeakAlpha;
        partAlphas[2] = basePeakAlpha;

        if (this.fxType === 'clash') {
            // Creation = 1/2.2, Decay = 1.2/2.2 (decay is 20% longer than creation)
            // Outer wings render from inner end (u=0 -> u=1), fade away from inner end as a trail,
            // and decay 1.8x faster than the middle burst (done at t = 1/1.8 ≈ 0.556).
            const creationFrac = 1.0 / 2.2;
            let wingUMin = 0;
            let wingUMax = 1;
            let wingThick = 1;
            let wingGap = 0.28;
            let wingCurl = 1;
            let midScale = 1;
            let outerAlpha = basePeakAlpha;
            let midAlpha = basePeakAlpha;

            if (progress <= creationFrac) {
                const t = progress / creationFrac;
                const e = Math.sin(t * Math.PI * 0.5);
                wingUMin = 0.0;
                wingUMax = Math.max(0.20, e);
                wingThick = 0.58 + 0.42 * e;
                wingGap = 0.24 + 0.04 * e;
                wingCurl = 0.55 + 0.45 * e;
                const tMid = Math.max(0, (t - 0.10) / 0.90);
                midScale = 0.22 + 0.78 * Math.sin(tMid * Math.PI * 0.5);
                outerAlpha = basePeakAlpha;
                midAlpha = basePeakAlpha;
            } else {
                const t = (progress - creationFrac) / (1.0 - creationFrac);
                // Middle burst decays over full t in [0, 1]
                midScale = Math.max(0.10, Math.pow(1.0 - t, 1.15));
                midAlpha = Math.max(0, basePeakAlpha * Math.pow(1.0 - t, 1.15));
                // Outer wings decay 1.8x faster than middle (20% faster than 1.5x -> complete at t = 1/1.8) with fading trail from inner end
                const outerT = Math.min(1.0, t * 1.8);
                wingUMin = Math.min(0.90, Math.pow(outerT, 1.08));
                wingUMax = 1.0;
                wingThick = Math.max(0.20, 1.0 - 0.65 * outerT);
                wingGap = 0.28 + 0.14 * outerT;
                wingCurl = Math.max(0.35, 1.0 - 0.35 * outerT);
                outerAlpha = (outerT >= 1.0) ? 0.0 : Math.max(0, basePeakAlpha * Math.pow(1.0 - outerT, 1.15));
            }
            partAlphas[0] = outerAlpha;
            partAlphas[1] = outerAlpha;
            partAlphas[2] = midAlpha;

            // Build Left & Right upward-curving trailing crescent wings (polys[0], polys[1])
            const wSteps = 10;
            const wingSpan = wingUMax - wingUMin;
            const xStart = S * wingGap;
            const xMaxSpan = S * 0.88;
            const baseHalfW = Math.max(2.6, 8.6 * this.powerScale) * wingThick;
            const liftMax = S * 0.44 * wingCurl;
            for (let side = 0; side < 2; side++) {
                const sign = (side === 0) ? -1 : 1;
                const out = polys[side];
                let idx = 0;

                // Lower/outer curve from trailing start (uMin) -> leading outer tip (uMax)
                for (let k = 0; k <= wSteps; k++) {
                    const v = k / wSteps;
                    const u = wingUMin + wingSpan * v;
                    const lx = sign * (xStart + xMaxSpan * u);
                    const curveY = -Math.pow(u, 1.45) * liftMax;
                    const halfW = baseHalfW * Math.sin(Math.pow(v, 0.72) * Math.PI);
                    idx = this._pushLocalPt(out, idx, lx, curveY + halfW, cosA, sinA);
                }
                // Upper/inner curve from leading outer tip (uMax) -> trailing start (uMin)
                for (let k = wSteps; k >= 0; k--) {
                    const v = k / wSteps;
                    const u = wingUMin + wingSpan * v;
                    const lx = sign * (xStart + xMaxSpan * u);
                    const curveY = -Math.pow(u, 1.45) * liftMax;
                    const halfW = baseHalfW * Math.sin(Math.pow(v, 0.72) * Math.PI);
                    idx = this._pushLocalPt(out, idx, lx, curveY - halfW, cosA, sinA);
                }
                out.length = idx;
            }

            // Build randomly selected Middle Burst variant (polys[2])
            const midVerts = _CLASH_MID_VARIANTS[this.variant % _CLASH_MID_VARIANTS.length];
            const outMid = polys[2];
            const midR = S * 0.25 * midScale;
            let idx = 0;
            for (let k = 0; k < midVerts.length; k++) {
                const v = midVerts[k];
                idx = this._pushLocalPt(outMid, idx, v[0] * midR, v[1] * midR, cosA, sinA);
            }
            outMid.length = idx;
            return polys;
        }

        if (this.fxType === 'bash') {
            // Bash FX oriented along struck tusk (+X = tall spike tip, forked base near -X)
            // Outer flanking blades render as a fading trail from their base end (u=0 -> u=1)
            // and decay 1.8x faster than the center spike (done at t = 1/1.8 ≈ 0.556).
            let hScale = 1.0;
            let wScale = 1.0;
            let sideUMin = 0.0;
            let sideUMax = 1.0;
            let sideThick = 1.0;
            let sideOffset = S * 0.44;
            let outerAlpha = basePeakAlpha;
            let midAlpha = basePeakAlpha;

            if (progress <= 0.44) {
                const t = progress / 0.44;
                const e = Math.sin(t * Math.PI * 0.5);
                hScale = 0.24 + 0.76 * e;
                wScale = 0.62 + 0.38 * e;
                sideUMin = 0.0;
                sideUMax = Math.max(0.20, e);
                sideThick = 0.58 + 0.42 * e;
                sideOffset = S * (0.34 + 0.10 * e);
            } else if (progress <= 0.52) {
                hScale = 1.0;
                wScale = 1.0;
                sideUMin = 0.0;
                sideUMax = 1.0;
                sideThick = 1.0;
                sideOffset = S * 0.44;
            } else {
                const t = (progress - 0.52) / 0.48;
                // Center spike decays over full t in [0, 1]
                const eH = 1.0 - Math.pow(t, 1.2);
                const eW = 1.0 - Math.pow(t, 0.95);
                hScale = Math.max(0.14, eH);
                wScale = Math.max(0.20, eW);
                midAlpha = Math.max(0, basePeakAlpha * Math.pow(1.0 - t, 1.25));
                // Outer blades decay 1.8x faster than center (20% faster than 1.5x -> complete at t = 1/1.8) with fading trail from base end
                const outerT = Math.min(1.0, t * 1.8);
                sideUMin = Math.min(0.90, Math.pow(outerT, 1.08));
                sideUMax = 1.0;
                sideThick = Math.max(0.20, 1.0 - 0.65 * outerT);
                sideOffset = S * (0.44 + 0.04 * outerT);
                outerAlpha = (outerT >= 1.0) ? 0.0 : Math.max(0, basePeakAlpha * Math.pow(1.0 - outerT, 1.15));
            }
            partAlphas[0] = midAlpha;
            partAlphas[1] = outerAlpha;
            partAlphas[2] = outerAlpha;

            // Center bold forked-base spike (polys[0])
            const outC = polys[0];
            let idxC = 0;
            const spikeLen = S * 0.92 * hScale;
            const spikeW = S * 0.56 * wScale;
            for (let k = 0; k < _BASH_CENTER_VERTS.length; k++) {
                const v = _BASH_CENTER_VERTS[k];
                idxC = this._pushLocalPt(outC, idxC, v[0] * spikeLen, v[1] * spikeW, cosA, sinA);
            }
            outC.length = idxC;

            // Left & right outward-bowed trailing flanking blades (polys[1], polys[2])
            const fSteps = 8;
            const xBase = -S * 0.48;
            const xTip = S * 0.72;
            const sideSpan = sideUMax - sideUMin;
            const maxHalfT = Math.max(2.2, 6.2 * this.powerScale) * sideThick;
            for (let side = 0; side < 2; side++) {
                const sign = (side === 0) ? -1 : 1;
                const outS = polys[side + 1];
                let idxS = 0;
                for (let k = 0; k <= fSteps; k++) {
                    const v = k / fSteps;
                    const u = sideUMin + sideSpan * v;
                    const lx = xBase + (xTip - xBase) * u;
                    const bow = Math.sin(u * Math.PI) * S * 0.06;
                    const halfT = maxHalfT * Math.sin(Math.pow(v, 0.72) * Math.PI);
                    idxS = this._pushLocalPt(outS, idxS, lx, sign * (sideOffset + bow + halfT), cosA, sinA);
                }
                for (let k = fSteps; k >= 0; k--) {
                    const v = k / fSteps;
                    const u = sideUMin + sideSpan * v;
                    const lx = xBase + (xTip - xBase) * u;
                    const bow = Math.sin(u * Math.PI) * S * 0.06;
                    const halfT = maxHalfT * Math.sin(Math.pow(v, 0.72) * Math.PI);
                    idxS = this._pushLocalPt(outS, idxS, lx, sign * (sideOffset + bow - halfT), cosA, sinA);
                }
                outS.length = idxS;
            }
            return polys;
        }

        return polys;
    }

    update(dt) {
        this.life -= dt;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.vx *= Math.max(0, 1.0 - 2.5 * dt);
        this.vy *= Math.max(0, 1.0 - 2.5 * dt);

        if (this.fxType === 'slice') {
            const progress = Math.max(0, Math.min(1.0, 1.0 - (this.life / this.maxLife)));
            const rotOffset = Math.sin(progress * Math.PI * 0.5) * 0.18 * this.curveDir;
            this.angle = this.baseAngle + rotOffset;
        }

        const anim = this.getAnimationRange();
        this.history[0] = { x: this.x, y: this.y, angle: this.angle, alpha: anim.alpha };
    }
}

function spawnTuskClashStrikeFX(x, y, angle = 0, impactSpeed = 300, options = null) {
    if (typeof particles === 'undefined' || !particles) return null;
    if (typeof tuskClashFXEnabled !== 'undefined' && !tuskClashFXEnabled) return null;
    const isSegCut = Boolean(options && options.isSegmentCutFX);
    // Debounce proximity check: do not spawn duplicate of same category within 30px in the last 0.30s
    for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        if (pt && pt.isTuskClashStrike && Boolean(pt.isSegmentCutFX) === isSegCut && (pt.maxLife - pt.life < 0.30) && Math.hypot(pt.x - x, pt.y - y) < 30) {
            return null;
        }
    }
    const strike = new TuskClashStrikeFX(x, y, angle, impactSpeed, options);
    particles.push(strike);
    return strike;
}

/**
 * Spawns a slightly more transparent, segment-color-tinted Bash, Slice (slash), or Clash FX
 * when cutting a body segment, reusing selectTuskCombatFXType & TuskClashStrikeFX.
 */
function spawnSegmentCutCombatFX(x, y, attackerAngle, targetDirX, targetDirY, rotForceA, rotForceB, impactSpeed, segmentColor, cutThreshold = 220, fallbackAngle = null) {
    if (typeof spawnTuskClashStrikeFX !== 'function') return null;
    const dirAX = Math.cos(attackerAngle || 0);
    const dirAY = Math.sin(attackerAngle || 0);
    const tLen = Math.hypot(targetDirX || 0, targetDirY || 0);
    const dirBX = tLen > 0.001 ? (targetDirX / tLen) : -dirAY;
    const dirBY = tLen > 0.001 ? (targetDirY / tLen) : dirAX;
    const safeThresh = Math.max(1, cutThreshold || 220);
    const fxChoice = (typeof selectTuskCombatFXType === 'function')
        ? selectTuskCombatFXType(dirAX, dirAY, dirBX, dirBY, rotForceA, rotForceB, impactSpeed, safeThresh)
        : { fxType: 'slice', variant: 0, powerScale: Math.max(0.42, Math.min(1.0, (impactSpeed || safeThresh) / (safeThresh * 2.6))) };

    let fxAngle = (fallbackAngle !== null && fallbackAngle !== undefined)
        ? fallbackAngle
        : ((attackerAngle || 0) + Math.PI * 0.5);
    if (fxChoice.fxType === 'bash') {
        fxAngle = Math.atan2(dirBY, dirBX);
    } else if (fxChoice.fxType === 'clash') {
        const bisX = dirAX + dirBX;
        const bisY = dirAY + dirBY;
        const bisLen = Math.hypot(bisX, bisY);
        if (bisLen > 0.05) {
            fxAngle = Math.atan2(bisY, bisX) + Math.PI * 0.5;
        }
    }

    return spawnTuskClashStrikeFX(x, y, fxAngle, impactSpeed, {
        fxType: fxChoice.fxType,
        variant: fxChoice.variant,
        powerScale: fxChoice.powerScale,
        alphaScale: 0.65,
        tintColor: segmentColor || null,
        tintStrength: segmentColor ? 0.30 : 0.0,
        isSegmentCutFX: true
    });
}

/**
 * Spawns a physics-driven cluster of irregular organic or mechanical body matter splatter chunks
 * inheriting the sliced body segment color and flying along the slice tangent + impact momentum.
 */
function spawnBodyMatterSplatterFX(x, y, sliceAngle, color, attackerVx = 0, attackerVy = 0, impactSpeed = 300, options = null) {
    if (typeof particles === 'undefined' || !particles) return 0;
    const opts = options || {};
    const isMechanical = Boolean(opts.isMechanical);
    const count = (opts.count !== undefined) ? opts.count : (isMechanical ? 14 : 16);
    const col = color || (isMechanical ? '#64748b' : '#ef4444');
    const baseSpeed = Math.max(80, Math.min(520, impactSpeed || 280));
    const momentumCarry = isMechanical ? 0.32 : 0.26;
    const tangentBase = (sliceAngle !== undefined && sliceAngle !== null) ? sliceAngle : 0;

    let spawned = 0;
    for (let i = 0; i < count; i++) {
        // Fan particles outward around slice tangent + impact momentum with organic jitter
        const spread = (Math.random() - 0.5) * 1.95;
        const ang = tangentBase + spread;
        const spd = (0.30 + Math.random() * 0.90) * (baseSpeed * 0.68);
        const vx = Math.cos(ang) * spd + attackerVx * momentumCarry;
        const vy = Math.sin(ang) * spd + attackerVy * momentumCarry;
        const endingMode = (Math.random() < 0.50) ? 'drop_fade' : 'fade';
        const size = isMechanical ? (3.2 + Math.random() * 3.8) : (3.4 + Math.random() * 4.6);

        const chunkOpts = {
            isMechanical,
            size,
            endingMode,
            canCollide: Math.random() < 0.65
        };

        const chunk = (typeof getPooledBodyMatterSplatter === 'function')
            ? getPooledBodyMatterSplatter(
                x + (Math.random() - 0.5) * 10,
                y + (Math.random() - 0.5) * 10,
                vx,
                vy,
                col,
                chunkOpts
            )
            : null;
        if (chunk) {
            particles.push(chunk);
            spawned++;
        }
    }
    return spawned;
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
