// Bubble Particle Physics & Spatial Interaction Hash
const _bubbleCurrentScratch = { vx: 0, vy: 0 };

class BubbleParticle {
    constructor(x, y, vx, vy, impactVelocity = 0, isDash = false) {
        this.shards = [];
        this.init(x, y, vx, vy, impactVelocity, isDash);
    }
    init(x, y, vx, vy, impactVelocity = 0, isDash = false) {
        this.x = x;
        this.y = y;
        const riseSpd = (typeof clashBubbleRiseSpeed !== 'undefined') ? clashBubbleRiseSpeed : 120;
        const bubbleLife = (typeof clashBubbleLifetime !== 'undefined') ? clashBubbleLifetime : 1.2;
        const wobble = (typeof clashBubbleWobble !== 'undefined') ? clashBubbleWobble : 16;
        this.vx = vx || (Math.random() - 0.5) * 40;
        this.vy = vy || -(riseSpd * (0.7 + Math.random() * 0.6));
        this.radius = 3.5 + Math.random() * 5.0;
        this.baseRadius = this.radius;
        this.life = bubbleLife * (0.75 + Math.random() * 0.5);
        this.maxLife = this.life;
        this.phase = Math.random() * Math.PI * 2;
        this.wobbleSpeed = 3.5 + Math.random() * 3.0;
        this.wobbleAmp = (wobble * 0.5) * (0.6 + Math.random() * 0.8);
        this.impactVelocity = impactVelocity;

        // Premature popping logic
        this.isPrematurePop = false;
        this.prematurePopTime = 0;
        this.isPopping = false;
        this.popTimer = 0;
        this.popMaxTimer = 0.15;
        this.dead = false;
        if (this.shards) this.shards.length = 0;
        else this.shards = [];

        if (typeof clashBubblePrematurePopEnabled !== 'undefined' && clashBubblePrematurePopEnabled) {
            let popChance = 0;
            if (isDash) {
                popChance = Math.max(0, Math.min(1.0, (typeof dashBubblePrematurePopChance !== 'undefined' ? dashBubblePrematurePopChance : 25) / 100));
            } else if (impactVelocity > 0) {
                popChance = Math.min(0.85, 0.08 + (impactVelocity / 750) * 0.72);
            }
            if (popChance > 0 && Math.random() < popChance) {
                this.isPrematurePop = true;
                this.prematurePopTime = Math.min(this.life * 0.85, 0.04 + Math.random() * 0.38);
            }
        }

        // Trigger bubble creation bloop SFX (50% chance by default)
        const bubbleChance = (typeof bubbleSfxChance !== 'undefined') ? bubbleSfxChance : 0.50;
        if (Math.random() < bubbleChance) {
            if (typeof sfx !== 'undefined' && sfx && typeof sfx.playBubbleSpawnAt === 'function') {
                sfx.playBubbleSpawnAt(this.x, this.y, this.radius);
            }
        }
        return this;
    }

    triggerPop() {
        if (this.isPopping || this.dead) return;
        this.isPopping = true;
        this.popTimer = this.popMaxTimer;

        // Trigger bubble burst transient pop SFX (50% chance by default)
        const bubbleChance = (typeof bubbleSfxChance !== 'undefined') ? bubbleSfxChance : 0.50;
        if (Math.random() < bubbleChance) {
            if (typeof sfx !== 'undefined' && sfx && typeof sfx.playBubblePopAt === 'function') {
                sfx.playBubblePopAt(this.x, this.y, this.radius);
            }
        }

        if (clashBubblePopFXEnabled) {
            const shardCount = 3 + Math.floor(Math.random() * 3);
            while (this.shards.length < shardCount) {
                this.shards.push({ x: 0, y: 0, vx: 0, vy: 0, r: 0 });
            }
            this.shards.length = shardCount;
            for (let s = 0; s < shardCount; s++) {
                const angle = (s / shardCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
                const spd = (this.radius * 6.0) * (0.7 + Math.random() * 0.6);
                const sh = this.shards[s];
                sh.x = 0;
                sh.y = 0;
                sh.vx = Math.cos(angle) * spd + this.vx * 0.25;
                sh.vy = Math.sin(angle) * spd + this.vy * 0.25;
                sh.r = Math.max(0.8, this.radius * 0.22 * (0.6 + Math.random() * 0.6));
            }
        }
    }

    update(dt) {
        if (this.dead) return;

        if (this.isPopping) {
            this.popTimer -= dt;
            const shardLen = this.shards.length;
            if (shardLen > 0) {
                const damp = Math.exp(-globalFriction * dt * 18);
                for (let sIdx = 0; sIdx < shardLen; sIdx++) {
                    const s = this.shards[sIdx];
                    s.x += s.vx * dt;
                    s.y += s.vy * dt;
                    s.vx *= damp;
                    s.vy *= damp;
                }
            }
            if (this.popTimer <= 0) {
                this.dead = true;
            }
            return;
        }

        this.phase += this.wobbleSpeed * dt;
        let flowDriftX = 0;
        let flowDriftY = 0;
        if (typeof sampleOceanCurrent === 'function') {
            const t = (typeof envWaterShaderTime !== 'undefined') ? envWaterShaderTime : 0;
            sampleOceanCurrent(this.x, this.y, t, _bubbleCurrentScratch);
            flowDriftX = _bubbleCurrentScratch.vx * 24;
            flowDriftY = _bubbleCurrentScratch.vy * 10;
        }
        this.x += (this.vx + Math.sin(this.phase) * this.wobbleAmp + flowDriftX) * dt;
        this.y += (this.vy + flowDriftY) * dt;
        this.vy -= (clashBubbleRiseSpeed * 0.12) * dt;
        this.vx *= Math.exp(-globalFriction * dt * 25);
        this.radius += dt * 0.5;
        this.life -= dt;

        if (this.isPrematurePop && (this.maxLife - this.life) >= this.prematurePopTime) {
            this.triggerPop();
            return;
        }

        if (this.life <= 0) {
            if (clashBubblePopFXEnabled) {
                this.triggerPop();
            } else {
                const bubbleChance = (typeof bubbleSfxChance !== 'undefined') ? bubbleSfxChance : 0.50;
                if (Math.random() < bubbleChance && typeof sfx !== 'undefined' && sfx && typeof sfx.playBubblePopAt === 'function') {
                    sfx.playBubblePopAt(this.x, this.y, this.radius);
                }
                this.dead = true;
            }
        }
    }
}

// Reusable Spatial Grid Pool for O(N) Bubble-to-Bubble Physics
const _bubbleCellMap = new Map();
const _bubbleCellPool = [];
const _activeBubbleCells = [];
const _bubbleNeighborKeys = [0, 0, 0, 0];

function _resolveBubblePair(a, b, dt) {
    const dx = b.x - a.x;
    if (dx > 48.0 || dx < -48.0) return;
    const dy = b.y - a.y;
    if (dy > 48.0 || dy < -48.0) return;

    const minDist = a.radius + b.radius;
    const attractDist = minDist * 2.8;
    if (dx > attractDist || dx < -attractDist || dy > attractDist || dy < -attractDist) return;

    const distSq = dx * dx + dy * dy;
    const minDistSq = minDist * minDist;

    if (distSq < minDistSq && distSq > 0.0001) {
        // 1. Elastic Physical Collision Repulsion (bubbles maintain volume & bounce off each other)
        const d = Math.sqrt(distSq);
        const invD = 1.0 / d;
        const overlap = (minDist - d);
        const nx = dx * invD;
        const ny = dy * invD;
        const push = overlap * 0.45;

        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;

        const relVelX = b.vx - a.vx;
        const relVelY = b.vy - a.vy;
        const normDot = relVelX * nx + relVelY * ny;
        if (normDot < 0) {
            const impulse = normDot * 0.55;
            a.vx += nx * impulse;
            a.vy += ny * impulse;
            b.vx -= nx * impulse;
            b.vy -= ny * impulse;
        }
    } else if (distSq < attractDist * attractDist) {
        // 2. Coalescence Surface Tension Attraction (attracts nearby bubbles into natural clusters)
        const d = Math.sqrt(distSq);
        const invD = 1.0 / d;
        const nx = dx * invD;
        const ny = dy * invD;
        const force = (1.0 - (d - minDist) / (1.8 * minDist)) * (28.0 * dt);

        a.vx += nx * force;
        a.vy += ny * force;
        b.vx -= nx * force;
        b.vy -= ny * force;
    }
}

// Bubble-to-Bubble Interaction Physics: Mutual collisions (repulsion) & Surface Tension attraction
function updateBubbleInteractions(dt) {
    if (typeof bubbleParticles === 'undefined' || !bubbleParticles) return;
    const count = bubbleParticles.length;
    if (count < 2) return;

    if (count <= 24) {
        // Fast path for small particle counts without grid hashing overhead
        for (let i = 0; i < count; i++) {
            const a = bubbleParticles[i];
            if (a.dead || a.isPopping) continue;
            for (let j = i + 1; j < count; j++) {
                const b = bubbleParticles[j];
                if (b.dead || b.isPopping) continue;
                _resolveBubblePair(a, b, dt);
            }
        }
        return;
    }

    // High particle count: O(N) Spatial Hash Grid (Cell size 40px) with zero allocations
    const CELL_SIZE = 40;
    const INV_CELL = 0.025; // 1.0 / 40
    _bubbleCellMap.clear();
    for (let c = 0; c < _activeBubbleCells.length; c++) {
        const arr = _activeBubbleCells[c];
        arr.length = 0;
        _bubbleCellPool.push(arr);
    }
    _activeBubbleCells.length = 0;

    for (let i = 0; i < count; i++) {
        const b = bubbleParticles[i];
        if (b.dead || b.isPopping) continue;
        const cx = Math.floor(b.x * INV_CELL);
        const cy = Math.floor(b.y * INV_CELL);
        const key = (cx * 73856093) ^ (cy * 19349663);
        let cell = _bubbleCellMap.get(key);
        if (!cell) {
            cell = _bubbleCellPool.length > 0 ? _bubbleCellPool.pop() : [];
            _bubbleCellMap.set(key, cell);
            _activeBubbleCells.push(cell);
            cell.cx = cx;
            cell.cy = cy;
        }
        cell.push(b);
    }

    // Process intra-cell and neighbor cell interactions
    for (let c = 0; c < _activeBubbleCells.length; c++) {
        const cell = _activeBubbleCells[c];
        const cellLen = cell.length;
        for (let i = 0; i < cellLen; i++) {
            const a = cell[i];
            for (let j = i + 1; j < cellLen; j++) {
                _resolveBubblePair(a, cell[j], dt);
            }
        }

        const cx = cell.cx;
        const cy = cell.cy;
        const cx1 = (cx + 1) * 73856093;
        const cx0 = cx * 73856093;
        const cxM1 = (cx - 1) * 73856093;
        const cy0 = cy * 19349663;
        const cy1 = (cy + 1) * 19349663;

        _bubbleNeighborKeys[0] = cx1 ^ cy0;
        _bubbleNeighborKeys[1] = cx1 ^ cy1;
        _bubbleNeighborKeys[2] = cx0 ^ cy1;
        _bubbleNeighborKeys[3] = cxM1 ^ cy1;

        for (let n = 0; n < 4; n++) {
            const nCell = _bubbleCellMap.get(_bubbleNeighborKeys[n]);
            if (nCell) {
                const nLen = nCell.length;
                for (let i = 0; i < cellLen; i++) {
                    const a = cell[i];
                    for (let j = 0; j < nLen; j++) {
                        _resolveBubblePair(a, nCell[j], dt);
                    }
                }
            }
        }
    }
}

