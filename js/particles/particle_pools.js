// Particle Object Pools, Sparks, Blood, Electric Zaps & Silt
let _ppLastSpinDt = -1;
let _ppSpinDamp = 1.0;
let _ppInkStreakDrag = 1.0;
let _ppInkPuffDrag = 1.0;
let _ppShrapnelDrag = 1.0;
let _ppLastSparkD60 = -1;
let _ppSparkDamp = 0.94;
let _ppLastBloodKey = -1;
let _ppBloodDrag = 1.0;
class FloatingNotice {
    // Overhead text popups above entities are permanently disabled
    constructor(text, x, y, color = '#f59e0b', life = 1.6, anchorEntity = null) {
        this.text = text;
        this.x = x;
        this.y = y;
        this.color = color;
        this.life = 0;
        this.maxLife = 0;
        this.anchor = null;
    }
    update(dt) {
        this.life = 0;
    }
}

// ============================================================================
// PARTICLE OBJECT POOLING SYSTEM
// Recycles high-frequency particle allocations to eliminate GC scavenge pauses
// ============================================================================
const _sparkPool = [];
const _bubblePool = [];
const _siltPool = [];
const _bloodPool = [];
const _electricZapPool = [];
const _sliceSwoopPool = [];
const _inkCloudPool = [];
const _matterSplatterPool = [];
const MATTER_SPLATTER_MAX_POOL = 240;
const _shrapnelPool = [];
const SHRAPNEL_MAX_POOL = 180;
const INK_CLOUD_MAX_PARTICLES = 180;
const _inkCurrentScratch = { vx: 0, vy: 0 };

function recycleSpark(spark) {
    if (spark instanceof Spark && _sparkPool.length < 300) _sparkPool.push(spark);
}

function getPooledSpark(x, y, vx, vy, color = '#ffffff') {
    if (_sparkPool.length > 0) {
        const s = _sparkPool.pop();
        s.init(x, y, vx, vy, color);
        return s;
    }
    return new Spark(x, y, vx, vy, color);
}

function recycleBubbleParticle(b) {
    if (_bubblePool.length < 250) _bubblePool.push(b);
}

function getPooledBubbleParticle(x, y, vx, vy, impactVelocity = 0, isDash = false) {
    if (_bubblePool.length > 0) {
        const b = _bubblePool.pop();
        b.init(x, y, vx, vy, impactVelocity, isDash);
        return b;
    }
    return new BubbleParticle(x, y, vx, vy, impactVelocity, isDash);
}

function recycleSiltParticle(s) {
    if (_siltPool.length < 200) _siltPool.push(s);
}

function recycleInkCloudParticle(p) {
    if (p) {
        if (p._inkCheckedEnts) p._inkCheckedEnts.length = 0;
        p._inkCheckedCount = 0;
        p.inkedSegmentCount = 0;
        if (_inkCloudPool.length < INK_CLOUD_MAX_PARTICLES) _inkCloudPool.push(p);
    }
}

function getPooledInkCloudParticle(x, y, vx, vy, baseRadius = 9.0, maxLife = 1.7, kind = 'cloud', variant = 0) {
    if (_inkCloudPool.length > 0) {
        const p = _inkCloudPool.pop();
        p.init(x, y, vx, vy, baseRadius, maxLife, kind, variant);
        return p;
    }
    return new InkCloudParticle(x, y, vx, vy, baseRadius, maxLife, kind, variant);
}

function spawnInkCloudParticle(x, y, vx, vy, baseRadius = 9.0, maxLife = 1.7, kind = 'cloud', variant = 0) {
    if (typeof inkParticles === 'undefined' || !Array.isArray(inkParticles)) return null;
    let p = null;
    if (inkParticles.length >= INK_CLOUD_MAX_PARTICLES) {
        p = inkParticles.shift();
        if (p && typeof p.init === 'function') p.init(x, y, vx, vy, baseRadius, maxLife, kind, variant);
    } else {
        p = getPooledInkCloudParticle(x, y, vx, vy, baseRadius, maxLife, kind, variant);
    }
    if (p) inkParticles.push(p);
    return p;
}

function getPooledSiltParticle(x, y, vx, vy, options = {}) {
    if (_siltPool.length > 0) {
        const s = _siltPool.pop();
        s.init(x, y, vx, vy, options);
        return s;
    }
    return new SiltParticle(x, y, vx, vy, options);
}

function recycleBloodDroplet(b) {
    if (_bloodPool.length < 200) _bloodPool.push(b);
}

function getPooledBloodDroplet(x, y, vx, vy, color) {
    if (_bloodPool.length > 0) {
        const b = _bloodPool.pop();
        b.init(x, y, vx, vy, color);
        return b;
    }
    return new BloodDroplet(x, y, vx, vy, color);
}

function recycleElectricZap(zap) {
    if (zap instanceof ElectricZap && _electricZapPool.length < 200) _electricZapPool.push(zap);
}

function getPooledElectricZap(x, y, vx, vy) {
    if (_electricZapPool.length > 0) {
        const ez = _electricZapPool.pop();
        ez.init(x, y, vx, vy);
        return ez;
    }
    return new ElectricZap(x, y, vx, vy);
}

function recycleSliceSwoopParticle(p) {
    if (p instanceof SliceSwoopParticle && _sliceSwoopPool.length < 150) _sliceSwoopPool.push(p);
}

function getPooledSliceSwoopParticle(x, y, vx, vy, color, curveRate, size, life, isTusk = false, cutAngle = null) {
    if (_sliceSwoopPool.length > 0) {
        const sp = _sliceSwoopPool.pop();
        sp.init(x, y, vx, vy, color, curveRate, size, life, isTusk, cutAngle);
        return sp;
    }
    return new SliceSwoopParticle(x, y, vx, vy, color, curveRate, size, life, isTusk, cutAngle);
}

function recycleBodyMatterSplatter(p) {
    if (p && p.isMatterSplatter && _matterSplatterPool.length < MATTER_SPLATTER_MAX_POOL) {
        _matterSplatterPool.push(p);
    }
}

function getPooledBodyMatterSplatter(x, y, vx, vy, color, opts) {
    if (_matterSplatterPool.length > 0) {
        const sp = _matterSplatterPool.pop();
        sp.init(x, y, vx, vy, color, opts);
        return sp;
    }
    return new BodyMatterSplatterParticle(x, y, vx, vy, color, opts);
}

/**
 * BodyMatterSplatterParticle
 * Physics-driven irregular organic/mechanical body matter chunk ejected when a whale segment is sliced.
 * Supports obstacle & entity collisions (probabilistic per particle) and two endings:
 *   - 'fade': smoothly dissolves in open water as velocity decays / lifetime expires
 *   - 'drop_fade': settles onto the seabed layer, holds briefly, then fades out
 */
class BodyMatterSplatterParticle {
    constructor(x, y, vx, vy, color, opts) {
        this.init(x, y, vx, vy, color, opts);
    }
    init(x, y, vx, vy, color, opts) {
        const o = opts || {};
        this.isMatterSplatter = true;
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.color = color || '#ef4444';
        this.isMechanical = Boolean(o.isMechanical);
        this.size = (o.size !== undefined) ? o.size : (3.6 + Math.random() * 4.4);
        this.angle = (o.angle !== undefined) ? o.angle : (Math.random() * Math.PI * 2);
        this.spin = (o.spin !== undefined) ? o.spin : ((Math.random() - 0.5) * 9.0);
        // 0..3 organic irregular blobs/chunks, 4..5 mechanical plate/shard chunks
        this.shapeVariant = (o.shapeVariant !== undefined)
            ? o.shapeVariant
            : (this.isMechanical ? (4 + (Math.floor(Math.random() * 2))) : Math.floor(Math.random() * 4));
        this.endingMode = o.endingMode || (Math.random() < 0.5 ? 'drop_fade' : 'fade');
        this.canCollide = (o.canCollide !== undefined) ? Boolean(o.canCollide) : (Math.random() < 0.65);

        const baseLife = (this.endingMode === 'drop_fade')
            ? (1.65 + Math.random() * 1.15)
            : (0.75 + Math.random() * 0.65);
        this.maxLife = (o.life !== undefined) ? Math.max(0.05, o.life) : baseLife;
        this.life = this.maxLife;
        this.fadeDur = Math.min(this.maxLife * 0.45, (this.endingMode === 'drop_fade') ? 0.55 : 0.42);
        this.settleDelay = (this.endingMode === 'drop_fade') ? (0.45 + Math.random() * 0.35) : 0;
        this.settleProgress = 0; // 0 = water column, 1 = resting on seabed
        this.settled = false;
        this.sinkSpeed = 16 + Math.random() * 14;
        this.dragFactor = this.isMechanical ? 2.4 : 3.2;
        this.alpha = 0.96;
        this.entityHitCooldown = 0;
        return this;
    }
    update(dt) {
        const stepDt = (dt > 0) ? dt : 0.016;
        this.life -= stepDt;
        if (this.entityHitCooldown > 0) {
            this.entityHitCooldown = Math.max(0, this.entityHitCooldown - stepDt);
        }

        if (!this.settled) {
            this.x += this.vx * stepDt;
            this.y += this.vy * stepDt;
            const drag = Math.exp(-this.dragFactor * stepDt);
            this.vx *= drag;
            this.vy *= drag;
            this.angle += this.spin * stepDt;
            if (stepDt !== _ppLastSpinDt) {
                _ppLastSpinDt = stepDt;
                _ppSpinDamp = Math.exp(-2.2 * stepDt);
                _ppInkStreakDrag = Math.exp(-4.2 * stepDt);
                _ppInkPuffDrag = Math.exp(-2.85 * stepDt);
                _ppShrapnelDrag = Math.exp(-3.4 * stepDt);
            }
            this.spin *= _ppSpinDamp;

            if (this.endingMode === 'drop_fade') {
                const elapsed = this.maxLife - Math.max(0, this.life);
                if (elapsed >= this.settleDelay * 0.25) {
                    const sinkDenom = Math.max(0.25, this.maxLife - this.fadeDur - this.settleDelay * 0.25);
                    this.settleProgress = Math.min(1.0, this.settleProgress + stepDt / sinkDenom);
                    this.y += this.sinkSpeed * (1.0 - this.settleProgress * 0.65) * stepDt;
                    if (this.settleProgress >= 1.0) {
                        this.settled = true;
                        this.vx = 0;
                        this.vy = 0;
                        this.spin = 0;
                    }
                }
            }

            // Sea obstacle collisions (probabilistic per particle)
            if (this.canCollide && typeof obstacles !== 'undefined' && obstacles && obstacles.length > 0) {
                const candObs = (typeof getNearbyObstacles === 'function')
                    ? getNearbyObstacles(this.x, this.y, this.size + 60)
                    : obstacles;
                for (let oIdx = 0; oIdx < candObs.length; oIdx++) {
                    const obs = candObs[oIdx];
                    if (!obs || typeof obs.resolveCircleCollision !== 'function') continue;
                    const hit = obs.resolveCircleCollision(this.x, this.y, this.size * 0.7);
                    if (hit) {
                        this.x += hit.nx * hit.overlap;
                        this.y += hit.ny * hit.overlap;
                        const dot = this.vx * hit.nx + this.vy * hit.ny;
                        if (dot < 0) {
                            const bounce = this.isMechanical ? 1.55 : 1.25;
                            const retain = this.isMechanical ? 0.62 : 0.42;
                            this.vx = (this.vx - bounce * dot * hit.nx) * retain;
                            this.vy = (this.vy - bounce * dot * hit.ny) * retain;
                            this.spin = -this.spin * 0.6;
                        }
                        break;
                    }
                }
            }
        }

        // Smooth fade-out at end of lifetime
        const rem = Math.max(0, this.life);
        if (rem < this.fadeDur && this.fadeDur > 0.001) {
            const t = rem / this.fadeDur;
            this.alpha = 0.96 * t * t;
        } else {
            this.alpha = 0.96;
        }
    }
}

class Spark {
    constructor(x, y, vx, vy, color = '#ffffff') {
        this.init(x, y, vx, vy, color);
    }
    init(x, y, vx, vy, color = '#ffffff') {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.color = color;
        this.life = 1.0;
        this.decay = 2.8 + Math.random() * 2.0;
        this.size = 2 + Math.random() * 2.5;
        return this;
    }
    update(dt) {
        const d60 = (dt || 0.016) * 60;
        if (d60 !== _ppLastSparkD60) {
            _ppLastSparkD60 = d60;
            _ppSparkDamp = Math.pow(0.94, d60);
        }
        const damp = _ppSparkDamp;
        this.x += this.vx * d60;
        this.y += this.vy * d60;
        this.vx *= damp;
        this.vy *= damp;
        this.life -= this.decay * dt;
    }
}

function spawnSporeBurst(x, y, count = 20) {
    const sporeColors = ['#22c55e', '#4ade80', '#15803d', '#84cc16', '#a3e635'];
    for (let i = 0; i < count; i++) {
        const spd = 30 + Math.random() * 120;
        const ang = Math.random() * Math.PI * 2;
        const col = sporeColors[Math.floor(Math.random() * sporeColors.length)];
        const spark = getPooledSpark(x, y, Math.cos(ang) * (spd / 60), Math.sin(ang) * (spd / 60), col);
        spark.decay = 1.2 + Math.random() * 1.5;
        spark.size = 2.0 + Math.random() * 3.0;
        particles.push(spark);
    }
}

class BloodDroplet {
    constructor(x, y, vx, vy, color) {
        this.init(x, y, vx, vy, color);
    }
    init(x, y, vx, vy, color) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.color = color;
        this.life = (typeof bloodDecaySetting !== 'undefined') ? bloodDecaySetting : 3.0;
        this.size = 2.4 + Math.random() * 2.6;
        return this;
    }
    update(dt) {
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        const bKey = dt * globalFriction;
        if (bKey !== _ppLastBloodKey) {
            _ppLastBloodKey = bKey;
            _ppBloodDrag = Math.exp(-bKey * 38);
        }
        const drag = _ppBloodDrag;
        this.vx *= drag;
        this.vy *= drag;

        if (bloodCollisionsOn && obstacles.length > 0) {
            const candObs = (typeof getNearbyObstacles === 'function') ? getNearbyObstacles(this.x, this.y, this.size + 60) : obstacles;
            for (let oIdx = 0; oIdx < candObs.length; oIdx++) {
                const obs = candObs[oIdx];
                const hit = obs.resolveCircleCollision(this.x, this.y, this.size);
                if (hit) {
                    this.x += hit.nx * hit.overlap;
                    this.y += hit.ny * hit.overlap;
                    const dot = this.vx * hit.nx + this.vy * hit.ny;
                    this.vx = (this.vx - 1.5 * dot * hit.nx) * 0.6;
                    this.vy = (this.vy - 1.5 * dot * hit.ny) * 0.6;
                    break;
                }
            }
        }
        this.life -= dt;
    }
}

class ElectricZap {
    constructor(x, y, vx, vy) {
        this.points = [];
        this.init(x, y, vx, vy);
    }
    init(x, y, vx, vy) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        const baseLife = (typeof electricLifetimeSetting !== 'undefined') ? electricLifetimeSetting : 0.22;
        this.life = baseLife * (0.65 + Math.random() * 0.45);
        this.maxLife = this.life;
        this.color = Math.random() < 0.82 ? '#facc15' : '#fde047';
        const segs = 2 + (Math.random() < 0.45 ? 1 : 0);
        const totalPoints = segs + 1;
        while (this.points.length < totalPoints) {
            this.points.push({ x: 0, y: 0 });
        }
        this.points.length = totalPoints;
        this.points[0].x = 0;
        this.points[0].y = 0;

        let cx = 0, cy = 0;
        let baseAng = Math.random() * Math.PI * 2;
        for (let i = 1; i <= segs; i++) {
            const len = 6 + Math.random() * 7;
            baseAng += (i % 2 === 0 ? 1 : -1) * (0.9 + Math.random() * 0.5);
            cx += Math.cos(baseAng) * len;
            cy += Math.sin(baseAng) * len;
            this.points[i].x = cx;
            this.points[i].y = cy;
        }
        return this;
    }
    update(dt) {
        const damp = Math.pow(0.92, (dt || 0.016) * 60);
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.vx *= damp;
        this.vy *= damp;
        this.life -= dt;
    }
}



class AntennaRayParticle {
    constructor(x, y, angle) {
        this.x = x;
        this.y = y;
        this.angle = angle;
        this.speed = 120 + Math.random() * 80;
        this.length = 14 + Math.random() * 16;
        this.life = 0.35 + Math.random() * 0.2;
        this.maxLife = this.life;
    }
    update(dt) {
        this.x += Math.cos(this.angle) * this.speed * dt;
        this.y += Math.sin(this.angle) * this.speed * dt;
        this.life -= dt;
    }
}

// Ground Silt / Mud Disturbance System
const SILT_COLORS = [
    '#3b2d1f', '#4a3828', '#5c4733', '#6b543d',
    '#7a6245', '#8c7253', '#635d4c', '#545041'
];
const SAND_LIGHT_SILT_COLORS = [
    '#e2b76b', '#d5a356', '#eac47f', '#c89648', '#f0d196', '#b88235', '#deb66f', '#caa05a'
];
const SAND_DARK_SILT_COLORS = [
    '#b38644', '#9c6f32', '#c5964f', '#8a5e24', '#774e1c', '#a67b3b', '#966e33'
];
const _siltCurrentScratch = { vx: 0, vy: 0 };

class SiltParticle {
    constructor(x, y, vx, vy, options = {}) {
        this.init(x, y, vx, vy, options);
    }
    init(x, y, vx, vy, options = {}) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        const bSize = (typeof siltBaseSize !== 'undefined') ? siltBaseSize : 18;
        const sLife = (typeof siltLifetime !== 'undefined') ? siltLifetime : 1.2;
        this.baseRadius = options.size || (bSize * (0.65 + Math.random() * 0.7));
        this.radius = this.baseRadius * 0.45;
        this.maxRadius = this.baseRadius * (1.6 + Math.random() * 0.7);
        // Short, realistic lifetime: silt clouds linger briefly then settle
        this.life = options.life || (sLife * (0.65 + Math.random() * 0.45));
        this.maxLife = this.life;

        // Distinct Sandy & Grainy Texture Types: coarse_grain, vortex_eddy, sandy_clump, fine_cloud
        const rType = Math.random();
        if (options.type) {
            this.type = options.type;
        } else if (rType < 0.28) {
            this.type = 'coarse_grain';
        } else if (rType < 0.52) {
            this.type = 'vortex_eddy';
        } else if (rType < 0.76) {
            this.type = 'sandy_clump';
        } else {
            this.type = 'fine_cloud';
        }

        this.grainCount = 4 + Math.floor(Math.random() * 5);
        this.vortexSpeed = (Math.random() < 0.5 ? 1 : -1) * (4.2 + Math.random() * 4.8);

        if (options.color) {
            this.color = options.color;
        } else if (typeof arenaTheme !== 'undefined' && arenaTheme === 'sand_light') {
            this.color = SAND_LIGHT_SILT_COLORS[Math.floor(Math.random() * SAND_LIGHT_SILT_COLORS.length)];
        } else if (typeof arenaTheme !== 'undefined' && arenaTheme === 'sand_dark') {
            this.color = SAND_DARK_SILT_COLORS[Math.floor(Math.random() * SAND_DARK_SILT_COLORS.length)];
        } else {
            this.color = SILT_COLORS[Math.floor(Math.random() * SILT_COLORS.length)];
        }

        this.baseAlpha = 0.32 + Math.random() * 0.24;
        this.rotation = Math.random() * Math.PI * 2;
        this.rotSpeed = (Math.random() - 0.5) * 1.6;
        this.hasDenseCore = Math.random() < 0.4;
        return this;
    }

    update(dt) {
        this.x += this.vx * dt;
        this.y += this.vy * dt;

        // Vortex swirling dynamics: eddies orbit and spin as they expand
        if (this.type === 'vortex_eddy') {
            this.rotation += this.vortexSpeed * dt;
            this.vx += Math.cos(this.rotation) * 22 * dt;
            this.vy += Math.sin(this.rotation) * 22 * dt;
        } else {
            this.rotation += this.rotSpeed * dt;
        }

        // Fluid drag dampens velocity over time + gentle ambient ocean current drift
        if (typeof sampleOceanCurrent === 'function') {
            const t = (typeof envWaterShaderTime !== 'undefined') ? envWaterShaderTime : 0;
            sampleOceanCurrent(this.x, this.y, t, _siltCurrentScratch);
            this.vx += _siltCurrentScratch.vx * 18 * dt;
            this.vy += _siltCurrentScratch.vy * 18 * dt;
        }
        const drag = Math.exp(-globalFriction * dt * 38);
        this.vx *= drag;
        this.vy *= drag;

        // Collision with Obstacles: Deflects tangentially along obstacle boundaries
        if (typeof obstacles !== 'undefined' && obstacles && obstacles.length > 0) {
            const candObs = (typeof getNearbyObstacles === 'function') ? getNearbyObstacles(this.x, this.y, this.radius + 50) : obstacles;
            for (let i = 0; i < candObs.length; i++) {
                const obs = candObs[i];
                const hit = obs.resolveCircleCollision(this.x, this.y, this.radius * 0.65);
                if (hit) {
                    this.x += hit.nx * hit.overlap;
                    this.y += hit.ny * hit.overlap;
                    const dot = this.vx * hit.nx + this.vy * hit.ny;
                    this.vx = (this.vx - 1.4 * dot * hit.nx) * 0.55;
                    this.vy = (this.vy - 1.4 * dot * hit.ny) * 0.55;
                    break;
                }
            }
        }

        // Billowing expansion curve
        const progress = 1.0 - Math.max(0, this.life / this.maxLife);
        this.radius = this.baseRadius * 0.45 + (this.maxRadius - this.baseRadius * 0.45) * Math.sin(progress * Math.PI * 0.5);
        this.life -= dt;
    }
}

function spawnSiltBurst(x, y, count = siltAmount, baseAngle = null, spreadCone = Math.PI * 2, speedMulti = 1.0, isDash = false, whaleVx = 0, whaleVy = 0) {
    if (!siltDisturbanceEnabled || count <= 0) return;

    if (!isDash && typeof sfx !== 'undefined' && sfx && typeof sfx.playSiltDisturbanceAt === 'function') {
        sfx.playSiltDisturbanceAt(x, y, count, speedMulti, isDash);
    }

    const actualCount = Math.min(24, Math.max(1, count));
    for (let i = 0; i < actualCount; i++) {
        let ang;
        if (baseAngle !== null) {
            ang = baseAngle + (Math.random() - 0.5) * spreadCone;
        } else if (whaleVx !== 0 || whaleVy !== 0) {
            ang = Math.atan2(whaleVy, whaleVx) + (Math.random() - 0.5) * 1.2;
        } else {
            ang = Math.random() * Math.PI * 2;
        }

        // Variable cloud movement: some move less, some move slightly varying directions
        const cloudSpeedFactor = (0.25 + Math.random() * 0.95) * speedMulti;
        const spd = siltSpreadSpeed * cloudSpeedFactor;
        const vx = Math.cos(ang) * spd + whaleVx * 0.22;
        const vy = Math.sin(ang) * spd + whaleVy * 0.22;

        const offsetDist = Math.random() * (siltBaseSize * 0.75);
        const offsetAng = Math.random() * Math.PI * 2;
        const px = x + Math.cos(offsetAng) * offsetDist;
        const py = y + Math.sin(offsetAng) * offsetDist;

        siltParticles.push(getPooledSiltParticle(px, py, vx, vy));
    }
}

class InkCloudParticle {
    constructor(x, y, vx, vy, baseRadius = 9.0, maxLife = 1.7, kind = 'cloud', variant = 0) {
        this.init(x, y, vx, vy, baseRadius, maxLife, kind, variant);
    }

    init(x, y, vx, vy, baseRadius = 9.0, maxLife = 1.7, kind = 'cloud', variant = 0) {
        this.x = x || 0;
        this.y = y || 0;
        this.vx = vx || 0;
        this.vy = vy || 0;
        this.kind = (kind === 'streak') ? 'streak' : 'cloud';
        this.variant = (variant | 0) % 3;
        this.startRadius = (typeof baseRadius === 'number' && baseRadius > 0) ? baseRadius : 9.0;
        this.radius = this.startRadius;
        if (this.kind === 'streak') {
            this.expandMult = 1.45;
            this.maxLife = (typeof maxLife === 'number' && maxLife > 0.05) ? maxLife : 0.28;
            this.baseAlpha = 0.90;
            this.alpha = this.baseAlpha;
            this.rotation = Math.atan2(this.vy, this.vx);
            this.rotSpeed = (Math.random() - 0.5) * 0.4;
        } else {
            this.expandMult = 3.2 + Math.random() * 1.4; // Classic puff growth 3.2x - 4.6x
            this.maxLife = (typeof maxLife === 'number' && maxLife > 0.1) ? maxLife : (1.75 + Math.random() * 0.95);
            this.fadeDur = Math.min(this.maxLife * 0.75, 0.50 + Math.random() * 0.50); // Varying 0.5s - 1.0s fade out
            this.baseAlpha = 0.92 + Math.random() * 0.06;
            this.alpha = this.baseAlpha * 0.65;
            this.rotation = Math.random() * Math.PI * 2;
            this.rotSpeed = (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * 1.4);
        }
        this.maxRadius = this.startRadius * this.expandMult;
        this.life = this.maxLife;
        this.wobblePhase = Math.random() * Math.PI * 2;
        this.wobbleFreq = 3.0 + Math.random() * 2.2;
        this.curlSign = Math.random() < 0.5 ? -1 : 1;
        this.seed = Math.random() * 100.0;
        this.inkedSegmentCount = 0;
        if (!this._inkCheckedEnts) this._inkCheckedEnts = [];
        if (!this._inkCheckedParts) this._inkCheckedParts = [];
        this._inkCheckedEnts.length = 0;
        this._inkCheckedParts.length = 0;
        this._inkCheckedCount = 0;
        return this;
    }

    getInkChance() {
        const maxL = (this.maxLife > 0.001) ? this.maxLife : 1.0;
        const elapsedRatio = Math.max(0, Math.min(1.0, (maxL - Math.max(0, this.life)) / maxL));
        if (elapsedRatio < 0.25) return 0.70;
        if (elapsedRatio < 0.50) return 0.50;
        if (elapsedRatio < 0.75) return 0.40;
        return 0.30;
    }

    hasCheckedInkTarget(ent, partId) {
        const n = this._inkCheckedCount || 0;
        const ents = this._inkCheckedEnts;
        const parts = this._inkCheckedParts;
        for (let i = 0; i < n; i++) {
            if (ents[i] === ent && parts[i] === partId) return true;
        }
        return false;
    }

    markInkTargetChecked(ent, partId) {
        const idx = this._inkCheckedCount || 0;
        if (!this._inkCheckedEnts) this._inkCheckedEnts = [];
        if (!this._inkCheckedParts) this._inkCheckedParts = [];
        this._inkCheckedEnts[idx] = ent;
        this._inkCheckedParts[idx] = partId;
        this._inkCheckedCount = idx + 1;
    }

    update(dt) {
        const stepDt = (dt > 0 && dt < 0.2) ? dt : 0.016;
        this.x += this.vx * stepDt;
        this.y += this.vy * stepDt;

        if (this.kind === 'streak') {
            this.rotation = Math.atan2(this.vy, this.vx);
            if (stepDt !== _ppLastSpinDt) {
                _ppLastSpinDt = stepDt;
                _ppSpinDamp = Math.exp(-2.2 * stepDt);
                _ppInkStreakDrag = Math.exp(-4.2 * stepDt);
                _ppInkPuffDrag = Math.exp(-2.85 * stepDt);
                _ppShrapnelDrag = Math.exp(-3.4 * stepDt);
            }
            const sDrag = _ppInkStreakDrag;
            this.vx *= sDrag;
            this.vy *= sDrag;
            this.life -= stepDt;
            const p = Math.max(0, Math.min(1.0, 1.0 - (this.life / Math.max(0.001, this.maxLife))));
            this.radius = this.startRadius * (1.0 + (this.expandMult - 1.0) * p);
            this.alpha = Math.max(0, this.baseAlpha * (1.0 - p * p));
            return;
        }

        // Gentle puff tumble and slight underwater drift
        this.wobblePhase += this.wobbleFreq * stepDt;
        this.rotation += this.rotSpeed * stepDt;
        this.vx += Math.cos(this.wobblePhase + this.seed) * 14.0 * stepDt;
        this.vy += Math.sin(this.wobblePhase * 0.85 - this.seed) * 14.0 * stepDt;

        if (typeof sampleOceanCurrent === 'function') {
            const t = (typeof envWaterShaderTime !== 'undefined') ? envWaterShaderTime : 0;
            sampleOceanCurrent(this.x, this.y, t, _inkCurrentScratch);
            this.vx += _inkCurrentScratch.vx * 10.0 * stepDt;
            this.vy += _inkCurrentScratch.vy * 10.0 * stepDt;
        }

        // Strong water drag decelerates puff burst cleanly so distinct clouds linger and grow
        if (stepDt !== _ppLastSpinDt) {
            _ppLastSpinDt = stepDt;
            _ppSpinDamp = Math.exp(-2.2 * stepDt);
            _ppInkStreakDrag = Math.exp(-4.2 * stepDt);
            _ppInkPuffDrag = Math.exp(-2.85 * stepDt);
            _ppShrapnelDrag = Math.exp(-3.4 * stepDt);
        }
        const drag = _ppInkPuffDrag;
        this.vx *= drag;
        this.vy *= drag;

        // Tangential deflection against solid underwater obstacles
        if (typeof obstacles !== 'undefined' && obstacles && obstacles.length > 0) {
            const candObs = (typeof getNearbyObstacles === 'function') ? getNearbyObstacles(this.x, this.y, this.radius + 48) : obstacles;
            for (let i = 0; i < candObs.length; i++) {
                const obs = candObs[i];
                if (!obs || typeof obs.resolveCircleCollision !== 'function') continue;
                const hit = obs.resolveCircleCollision(this.x, this.y, this.radius * 0.55);
                if (hit) {
                    this.x += hit.nx * hit.overlap;
                    this.y += hit.ny * hit.overlap;
                    const dot = this.vx * hit.nx + this.vy * hit.ny;
                    if (dot < 0) {
                        this.vx = (this.vx - 1.35 * dot * hit.nx) * 0.65;
                        this.vy = (this.vy - 1.35 * dot * hit.ny) * 0.65;
                    }
                    break;
                }
            }
        }

        this.life -= stepDt;
        const p = Math.max(0, Math.min(1.0, 1.0 - (this.life / Math.max(0.001, this.maxLife))));
        // Classic cartoon smoke expansion: inflates briskly then settles at full puffy size
        const om = 1.0 - p;
        const expandT = 1.0 - om * om;
        this.radius = this.startRadius * (1.0 + (this.expandMult - 1.0) * expandT);

        // Quick pop-in, lingering cartoon puff hold, then varying 0.5s-1.0s smooth fade out to 0
        const elapsed = this.maxLife - Math.max(0, this.life);
        const fadeIn = Math.min(1.0, 0.65 + 0.35 * (elapsed / 0.08));
        const fDur = (this.fadeDur > 0.01) ? this.fadeDur : (this.maxLife * 0.55);
        let fadeOut = 1.0;
        if (this.life < fDur) {
            const outT = 1.0 - (Math.max(0, this.life) / fDur);
            fadeOut = 1.0 - outT * outT * (3.0 - 2.0 * outT);
        }
        this.alpha = Math.max(0, Math.min(1.0, this.baseAlpha * fadeIn * fadeOut));
    }
}

// ============================================================================
// SHRAPNEL FX POOL (Mini Mine & scaled blast metallic debris)
// ============================================================================
class ShrapnelFX {
    constructor(x = 0, y = 0, vx = 0, vy = 0, size = 4.5, maxLife = 0.72, color = '#475569') {
        this.isShrapnelFX = true;
        this.init(x, y, vx, vy, size, maxLife, color);
    }

    init(x, y, vx, vy, size = 4.5, maxLife = 0.72, color = '#475569') {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.size = size;
        this.life = maxLife;
        this.maxLife = maxLife;
        this.angle = Math.random() * Math.PI * 2;
        this.spin = (Math.random() - 0.5) * 20.0;
        this.color = color;
        this.variant = Math.floor(Math.random() * 4);
        this.alpha = 1.0;
        return this;
    }

    update(dt) {
        const stepDt = (dt > 0 && dt < 0.2) ? dt : 0.016;
        this.x += this.vx * stepDt;
        this.y += this.vy * stepDt;
        this.angle += this.spin * stepDt;
        if (stepDt !== _ppLastSpinDt) {
            _ppLastSpinDt = stepDt;
            _ppSpinDamp = Math.exp(-2.2 * stepDt);
            _ppInkStreakDrag = Math.exp(-4.2 * stepDt);
            _ppInkPuffDrag = Math.exp(-2.85 * stepDt);
            _ppShrapnelDrag = Math.exp(-3.4 * stepDt);
        }
        const drag = _ppShrapnelDrag;
        this.vx *= drag;
        this.vy *= drag;
        this.spin *= _ppSpinDamp;
        this.life -= stepDt;
        const t = Math.max(0, Math.min(1.0, this.life / Math.max(0.001, this.maxLife)));
        this.alpha = t * t * (3.0 - 2.0 * t);
    }
}

function recycleShrapnelFX(p) {
    if (p && _shrapnelPool.length < SHRAPNEL_MAX_POOL) _shrapnelPool.push(p);
}

function getPooledShrapnelFX(x, y, vx, vy, size = 4.5, maxLife = 0.72, color = '#475569') {
    if (_shrapnelPool.length > 0) {
        const p = _shrapnelPool.pop();
        p.init(x, y, vx, vy, size, maxLife, color);
        return p;
    }
    return new ShrapnelFX(x, y, vx, vy, size, maxLife, color);
}

function spawnShrapnelFX(x, y, count = 18, powerScale = 0.5) {
    if (typeof particles === 'undefined' || !Array.isArray(particles)) return 0;
    const pScale = Math.max(0.2, Math.min(2.0, powerScale || 0.5));
    const n = Math.max(1, Math.min(64, Math.round(count || 18)));
    const palette = ['#334155', '#475569', '#64748b', '#94a3b8', '#1e293b'];
    for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
        const spd = (190 + Math.random() * 440) * (0.65 + 0.35 * pScale);
        const size = (3.0 + Math.random() * 4.5) * (0.8 + 0.25 * pScale);
        const life = 0.42 + Math.random() * 0.46;
        const col = palette[i % palette.length];
        particles.push(getPooledShrapnelFX(
            x + Math.cos(ang) * (4 + Math.random() * 8),
            y + Math.sin(ang) * (4 + Math.random() * 8),
            Math.cos(ang) * spd,
            Math.sin(ang) * spd,
            size,
            life,
            col
        ));
    }
    return n;
}

