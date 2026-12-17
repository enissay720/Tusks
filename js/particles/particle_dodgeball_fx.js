/**
 * js/particles/particle_dodgeball_fx.js
 * Pooled Dodgeball hit-whale erratic star burst particles.
 */

// Pooled Dodgeball Hit-Whale Star FX: 3-5 smaller yellow stars (~half dodgeball size)
// that shoot out, stay anchored to emission vicinity while slowly following the whale's body,
// fly erratically in their vicinity, and shrink/fade out in staggered orders over 1-2s.
const _dodgeballHitStarPool = [];
const _hitStarLifeScratch = [1.1, 1.3, 1.5, 1.7, 1.9];

function _fillStarPolygonFlat(flatArr, cx, cy, outerR, innerR, rot) {
    const spikes = 5;
    for (let i = 0; i < spikes * 2; i++) {
        const r = (i % 2 === 0) ? outerR : innerR;
        const a = rot + (i * Math.PI) / spikes - Math.PI * 0.5;
        flatArr[i * 2] = cx + Math.cos(a) * r;
        flatArr[i * 2 + 1] = cy + Math.sin(a) * r;
    }
}

class DodgeballHitStarFX {
    constructor() {
        this.isDodgeballHitStar = true;
        this.x = 0;
        this.y = 0;
        this.anchorX = 0;
        this.anchorY = 0;
        this.relX = 0;
        this.relY = 0;
        this.homeX = 0;
        this.homeY = 0;
        this.vx = 0;
        this.vy = 0;
        this.followTarget = null;
        this.life = 0;
        this.maxLife = 1.5;
        this.fadeDuration = 0.55;
        this.outerR = 10.5;
        this.innerR = 4.6;
        this.rot = 0;
        this.rotVel = 0;
        this.erraticTimer = 0.08;
        this.erraticAng = 0;
        this._flutterFreq = 12.0;
        this._flutterPhase = 0;
        this.alpha = 1.0;
        this.scale = 1.0;
        this._outerPts = new Array(20);
        this._innerPts = new Array(20);
    }

    init(x, y, vx, vy, homeX, homeY, lifeDuration, outerR, rot, rotVel, followTarget) {
        this.isDodgeballHitStar = true;
        this.anchorX = x;
        this.anchorY = y;
        this.relX = 0;
        this.relY = 0;
        this.x = x;
        this.y = y;
        this.homeX = homeX;
        this.homeY = homeY;
        this.vx = vx;
        this.vy = vy;
        this.followTarget = followTarget || null;
        this.maxLife = Math.max(1.0, Math.min(2.0, lifeDuration || 1.5));
        this.life = this.maxLife;
        this.fadeDuration = Math.min(this.maxLife * 0.65, 0.44 + Math.random() * 0.26);
        this.outerR = outerR || 10.5;
        this.innerR = this.outerR * 0.44;
        this.rot = rot || 0;
        this.rotVel = rotVel || 3.0;
        this.erraticTimer = 0.04 + Math.random() * 0.08;
        this.erraticAng = Math.random() * Math.PI * 2;
        this._flutterFreq = 11.0 + Math.random() * 7.0;
        this._flutterPhase = Math.random() * Math.PI * 2;
        this.alpha = 1.0;
        this.scale = 1.0;
    }

    update(dt) {
        this.life -= dt;
        if (this.life <= 0) {
            this.alpha = 0;
            this.scale = 0;
            return;
        }

        // Stay anchored near world emission position while slowly following the whale's body
        const target = this.followTarget;
        if (target && !target.hasBurstIntoOrbs) {
            const tx = (target.nodes && target.nodes[0]) ? target.nodes[0].x : target.x;
            const ty = (target.nodes && target.nodes[0]) ? target.nodes[0].y : target.y;
            if (Number.isFinite(tx) && Number.isFinite(ty)) {
                const followK = Math.min(1.0, 0.525 * dt);
                this.anchorX += (tx - this.anchorX) * followK;
                this.anchorY += (ty - this.anchorY) * followK;
            }
        }

        // Erratic vicinity darting (sudden randomized jukes + erratic flutter)
        this.erraticTimer -= dt;
        if (this.erraticTimer <= 0) {
            this.erraticTimer = 0.06 + Math.random() * 0.11;
            this.erraticAng += Math.PI * (0.55 + Math.random() * 0.90) * (Math.random() < 0.5 ? 1 : -1);
            const jukeSpd = 120 + Math.random() * 110;
            this.vx += Math.cos(this.erraticAng) * jukeSpd;
            this.vy += Math.sin(this.erraticAng) * jukeSpd;
            this.rotVel += (Math.random() - 0.5) * 9.0;
            this.rotVel = Math.max(-10.0, Math.min(10.0, this.rotVel));
        }

        const fAng = this.life * this._flutterFreq + this._flutterPhase;
        this.vx += ((this.homeX - this.relX) * 6.5 + Math.cos(fAng) * 260) * dt;
        this.vy += ((this.homeY - this.relY) * 6.5 + Math.sin(fAng * 1.37) * 260) * dt;
        const damp = Math.exp(-4.4 * dt);
        this.vx *= damp;
        this.vy *= damp;
        this.relX += this.vx * dt;
        this.relY += this.vy * dt;

        const relDist = Math.hypot(this.relX, this.relY);
        if (relDist > 68) {
            const inv = 68 / relDist;
            this.relX *= inv;
            this.relY *= inv;
        }

        this.x = this.anchorX + this.relX;
        this.y = this.anchorY + this.relY;
        this.rot += this.rotVel * dt;

        if (this.life <= this.fadeDuration && this.fadeDuration > 0.001) {
            const f = Math.max(0, Math.min(1.0, this.life / this.fadeDuration));
            this.alpha = f;
            this.scale = Math.max(0.05, f);
        } else {
            this.alpha = 1.0;
            this.scale = 1.0;
        }
    }

    drawPixi(graphics) {
        if (!graphics || this.life <= 0 || this.alpha <= 0.01 || this.scale <= 0.01) return;
        const outR = this.outerR * this.scale;
        const inR = this.innerR * this.scale;
        _fillStarPolygonFlat(this._outerPts, this.x, this.y, outR, inR, this.rot);
        _fillStarPolygonFlat(this._innerPts, this.x, this.y, outR * 0.52, inR * 0.52, this.rot);

        graphics.lineStyle(0);
        graphics.beginFill(0xfef08a, 0.22 * this.alpha);
        graphics.drawCircle(this.x, this.y, outR * 1.18);
        graphics.endFill();

        graphics.lineStyle(Math.max(1.0, 1.8 * this.scale), 0xca8a04, 0.92 * this.alpha);
        graphics.beginFill(0xfde047, 0.98 * this.alpha);
        graphics.drawPolygon(this._outerPts);
        graphics.endFill();

        graphics.lineStyle(0);
        graphics.beginFill(0xfefce8, 0.90 * this.alpha);
        graphics.drawPolygon(this._innerPts);
        graphics.endFill();
    }
}

function getPooledDodgeballHitStarFX(x, y, vx, vy, homeX, homeY, lifeDuration, outerR, rot, rotVel, followTarget) {
    let pt = _dodgeballHitStarPool.pop();
    if (!pt) pt = new DodgeballHitStarFX();
    pt.init(x, y, vx, vy, homeX, homeY, lifeDuration, outerR, rot, rotVel, followTarget);
    return pt;
}

function recycleDodgeballHitStarFX(pt) {
    if (pt && _dodgeballHitStarPool.length < 300) {
        pt.followTarget = null;
        _dodgeballHitStarPool.push(pt);
    }
}

function spawnDodgeballHitStarsFX(x, y, impactAng = 0, followTarget = null) {
    const partList = (typeof particles !== 'undefined') ? particles : null;
    if (!partList) return 0;

    const count = 3 + Math.floor(Math.random() * 3); // 3 to 5 stars
    for (let i = 0; i < count; i++) {
        const slot = (i + 0.25 + Math.random() * 0.5) / count;
        _hitStarLifeScratch[i] = Math.max(1.02, Math.min(1.98, 1.0 + slot * 0.96));
    }
    // Shuffle lifetimes so stars fade out in randomized different orders between 1s and 2s
    for (let i = count - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = _hitStarLifeScratch[i];
        _hitStarLifeScratch[i] = _hitStarLifeScratch[j];
        _hitStarLifeScratch[j] = tmp;
    }

    const baseAng = Number.isFinite(impactAng) ? impactAng : 0;
    const baseRadius = (typeof DODGEBALL_BASE_RADIUS === 'number') ? DODGEBALL_BASE_RADIUS : 21.0;

    for (let i = 0; i < count; i++) {
        const radialAng = baseAng + (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.55;
        const shootSpd = 125 + Math.random() * 85;
        const homeDist = 20 + Math.random() * 24;
        const homeX = Math.cos(radialAng) * homeDist;
        const homeY = Math.sin(radialAng) * homeDist;
        // Smaller stars ~half the size of the dodgeball (diameter ~21px -> outerR ~10.5px)
        const outerR = baseRadius * (0.44 + Math.random() * 0.14);
        const rot = Math.random() * Math.PI * 2;
        const rotVel = (Math.random() < 0.5 ? -1 : 1) * (3.0 + Math.random() * 4.5);

        partList.push(getPooledDodgeballHitStarFX(
            x, y,
            Math.cos(radialAng) * shootSpd,
            Math.sin(radialAng) * shootSpd,
            homeX, homeY,
            _hitStarLifeScratch[i],
            outerR, rot, rotVel, followTarget
        ));
    }
    return count;
}

if (typeof window !== 'undefined') {
    window.DodgeballHitStarFX = DodgeballHitStarFX;
    window.getPooledDodgeballHitStarFX = getPooledDodgeballHitStarFX;
    window.recycleDodgeballHitStarFX = recycleDodgeballHitStarFX;
    window.spawnDodgeballHitStarsFX = spawnDodgeballHitStarsFX;
}
if (typeof globalThis !== 'undefined') {
    globalThis.DodgeballHitStarFX = DodgeballHitStarFX;
    globalThis.getPooledDodgeballHitStarFX = getPooledDodgeballHitStarFX;
    globalThis.recycleDodgeballHitStarFX = recycleDodgeballHitStarFX;
    globalThis.spawnDodgeballHitStarsFX = spawnDodgeballHitStarsFX;
}
