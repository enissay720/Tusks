// Projectile Base & Harpoon Physics State Machine
/**
 * Tusks - Modular Projectile Engine
 * Debuting with the Harpoon Robowhale disembodied tusk & rope tether system.
 * Designed for zero-allocation tick loops, modular extensibility, and PixiJS WebGL rendering.
 */

// Global constant: Harpoon range is calibrated to 3.5 Level-1 Whales (~567px)
// (1 Lv1 whale ≈ 11 segments * 10.9px spacing + 42px tusk ≈ 161.89px; 3.5 whales ≈ 567px)
const HARPOON_RANGE_WHALE_LENGTH = 162.0;
const HARPOON_DEFAULT_MAX_RANGE = HARPOON_RANGE_WHALE_LENGTH * 3.5; // 567px (3.5 whales long)
const HARPOON_DEFAULT_SPEED = 1246.875; // Baseline launch velocity (5% faster, was 1187.5)

/**
 * Base Projectile Class
 * Highly extensible base for future projectiles (torpedoes, depth charges, energy bolts).
 */
class Projectile {
    constructor(shooter) {
        this.shooter = shooter || null;
        this.x = 0;
        this.y = 0;
        this.vx = 0;
        this.vy = 0;
        this.angle = 0;
        this.active = false;
        this.life = 0;
        this.maxLife = 5.0;
        this.type = 'GENERIC';
    }

    init(x, y, vx, vy, angle) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.angle = angle;
        this.active = true;
        this.life = 0;
        return this;
    }

    update(dt) {
        if (!this.active) return;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.life += dt;
        if (this.life >= this.maxLife) {
            this.deactivate();
        }
    }

    deactivate() {
        this.active = false;
    }
}

/**
 * Dynamic Rope Tether
 * Multi-node tether physics powered by Rapier2D WebAssembly (js/rapier_rope.js).
 * Provides deterministic XPBD distance constraints, continuous obstacle wrapping, and catenary sag.
 */
var RopeTether = (typeof RapierRopeTether !== 'undefined') ? RapierRopeTether : (typeof globalThis !== 'undefined' && globalThis.RapierRopeTether ? globalThis.RapierRopeTether : null);

/**
 * Harpoon Projectile
 * Disembodied tusk with mass, momentum, deflection, and attachment mechanics.
 */
class HarpoonProjectile extends Projectile {
    constructor(shooter) {
        super(shooter);
        this.type = 'HARPOON';
        this.length = 44.0;
        this.width = 12.0;
        this.state = 'DOCKED'; // 'DOCKED', 'FLYING', 'ATTACHED', 'RETRACTING', 'DEFLECTED'
        this.isDocked = true;
        this.tether = new RopeTether(14);

        this.maxRange = HARPOON_DEFAULT_MAX_RANGE; // ~567px (3.5 whales long)
        this.distanceTraveled = 0;
        this.baseSpeed = HARPOON_DEFAULT_SPEED;
        this.speed = HARPOON_DEFAULT_SPEED; // 5% faster launch velocity (1246.875)
        this.retractSpeed = 930.0; // 25% slower reel-in return speed (was 1240, originally 1550)

        // Lodged in obstacle tracking & pierced entities
        this.isLodgedInObstacle = false;
        this.lodgedObstacle = null;
        this.isUnanchored = false;
        this.isAnchored = false;
        this._piercedWhales = [];
        this._scrapedObsSet = new Set();
        this._scrapedWhaleSet = new Set();

        // Attached target references
        this.attachedWhale = null;
        this.attachedSegIndex = 0;
        this.attachedUb = 0.5;
        this.attachedLocalX = 0;
        this.attachedLocalY = 0;
        this.attachedRelAngle = 0;

        // Collision endpoints (cached to avoid object creations on sweeps)
        this.rootX = 0;
        this.rootY = 0;
        this.tipX = 0;
        this.tipY = 0;

        this.angularVel = 0;
        this._snoutPos = { x: 0, y: 0 };

        // 3D Elevation, Dropping Illusion & Floor Contact Silt Simulation
        this.elevation = 1.0;
        this.isDropping = false;
        this.dropProgress = 0.0;
        this._dropStartElev = 1.0;
        this.hasHitFloor = false;
        this.flightBubbleAccum = 0.0;

        // 3-Line Cursor Reticle & Shot Animation Telemetry
        this.reticleExpandTimer = 0.0;
        this.reticleFlashTimer = 0.0;
        this.reticleFlashElapsed = 0.0;

        // Collision FX rate limit cooldown for unanchored collisions (max 3/sec)
        this.collisionFxTimer = 0.0;
    }

    getSnoutPosition() {
        if (!this.shooter) {
            this._snoutPos.x = 0;
            this._snoutPos.y = 0;
            return this._snoutPos;
        }
        const snoutDist = (this.shooter.baseWidth || 28) * 0.95;
        this._snoutPos.x = this.shooter.x + Math.cos(this.shooter.angle) * snoutDist;
        this._snoutPos.y = this.shooter.y + Math.sin(this.shooter.angle) * snoutDist;
        return this._snoutPos;
    }

    fire() {
        if (!this.shooter || this.shooter.isDead || !this.isDocked) return;
        if (typeof this.shooter.canUseStaminaAbility === 'function' && !this.shooter.canUseStaminaAbility()) return;
        if (typeof this.shooter.consumeStamina === 'function') {
            this.shooter.consumeStamina(20);
        }
        const snout = this.getSnoutPosition();
        this.x = snout.x;
        this.y = snout.y;
        let fireAngle = this.shooter.angle;
        if (this.shooter.isPlayer) {
            const inp = (typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null;
            if (inp && (inp.aimMag || 0) > 0.001 && Number.isFinite(inp.aimAngle)) {
                fireAngle = inp.aimAngle;
            }
        }
        this.angle = fireAngle;
        this.speed = this.baseSpeed || HARPOON_DEFAULT_SPEED;
        this.vx = Math.cos(this.angle) * this.speed;
        this.vy = Math.sin(this.angle) * this.speed;
        this.state = 'FLYING';
        this.isDocked = false;
        this.distanceTraveled = 0;
        this.attachedWhale = null;
        this.isLodgedInObstacle = false;
        this.lodgedObstacle = null;
        this.isUnanchored = false;
        this.isAnchored = false;
        this._piercedWhales.length = 0;
        if (this._scrapedObsSet) this._scrapedObsSet.clear();
        if (this._scrapedWhaleSet) this._scrapedWhaleSet.clear();
        this.angularVel = 0;
        this.collisionFxTimer = 0.0;

        // Reset elevation & drop physics on launch
        this.elevation = 1.0;
        this.isDropping = false;
        this.dropProgress = 0.0;
        this._dropStartElev = 1.0;
        this.hasHitFloor = false;
        this.flightBubbleAccum = 0.0;

        // 3-Line aim reticle: trigger outward expansion for 0.4s (20% faster) and 2Hz flash for 1.5s
        if (this.shooter && this.shooter.isPlayer) {
            this.reticleExpandTimer = 0.40;
            this.reticleFlashTimer = 1.5;
            this.reticleFlashElapsed = 0.0;
        }

        // Calculate initial root and tip endpoints
        this.rootX = this.x - Math.cos(this.angle) * 20.0;
        this.rootY = this.y - Math.sin(this.angle) * 20.0;
        this.tipX = this.x + Math.cos(this.angle) * 31.0;
        this.tipY = this.y + Math.sin(this.angle) * 31.0;

        // Initialize rope line straight from snout to root
        this.tether.reset(snout.x, snout.y, this.rootX, this.rootY);

        // 3 to 6 bubbles emitted at the shaft when firing a harpoon
        if (typeof bubbleParticles !== 'undefined' && Array.isArray(bubbleParticles)) {
            const shaftBubbleCount = 3 + Math.floor(Math.random() * 4); // 3, 4, 5, or 6
            const fnBubble = (typeof getPooledBubbleParticle === 'function')
                ? getPooledBubbleParticle
                : (typeof BubbleParticle === 'function' ? ((bx, by, bvx, bvy) => new BubbleParticle(bx, by, bvx, bvy)) : null);
            if (fnBubble) {
                const cosA = Math.cos(this.angle);
                const sinA = Math.sin(this.angle);
                for (let b = 0; b < shaftBubbleCount; b++) {
                    const shaftOffset = -(6.0 + Math.random() * 16.0); // along wooden shaft behind tip
                    const perpOffset = (Math.random() - 0.5) * 4.0;
                    const bx = this.x + cosA * shaftOffset - sinA * perpOffset;
                    const by = this.y + sinA * shaftOffset + cosA * perpOffset;
                    const bVx = -cosA * (50 + Math.random() * 70) + (Math.random() - 0.5) * 30;
                    const bVy = -sinA * (50 + Math.random() * 70) - (20 + Math.random() * 30);
                    bubbleParticles.push(fnBubble(bx, by, bVx, bVy, 120));
                }
            }
        }

        // Sound effect
        if (typeof sfx !== 'undefined' && sfx) {
            if (typeof sfx.playWaterDashAt === 'function') sfx.playWaterDashAt(this.x, this.y);
            else if (typeof sfx.playWaterDash === 'function') sfx.playWaterDash();
        }

        // Noticeable physical recoil impulse on shooter whale
        if (this.shooter) {
            const recoilMulti = (typeof combatRecoilMulti !== 'undefined') ? combatRecoilMulti : 1.0;
            const recoilImpulse = 240.0 * recoilMulti;
            const recoilPush = 9.0 * recoilMulti;
            const cosA = Math.cos(this.angle);
            const sinA = Math.sin(this.angle);

            this.shooter.vx -= cosA * recoilImpulse;
            this.shooter.vy -= sinA * recoilImpulse;
            this.shooter.x -= cosA * recoilPush;
            this.shooter.y -= sinA * recoilPush;
        }
    }

    canRetract() {
        if (this.isDocked) return false;
        if (this.state === 'RETRACTING') return false;

        // Anchored to an obstacle
        if ((this.isLodgedInObstacle && this.isAnchored) || this.state === 'ANCHORED') return true;

        // Unanchored state (reached max distance or floating unanchored)
        if (this.isUnanchored || this.state === 'UNANCHORED' || this.state === 'DRIFTING') return true;

        // Reached max distance boundary from shooter
        const snout = this.getSnoutPosition();
        const distFromShooter = Math.sqrt((this.x - snout.x) * (this.x - snout.x) + (this.y - snout.y) * (this.y - snout.y));
        if (distFromShooter >= this.maxRange || this.distanceTraveled >= this.maxRange) return true;

        // Tethered to an attached victim
        if (this.state === 'ATTACHED' && this.attachedWhale) return true;

        // In-flight (including going through / piercing whales): CANNOT retract!
        return false;
    }

    retract(force = false) {
        if (this.isDocked) return false;
        if (!force && !this.canRetract()) return false;
        this.state = 'RETRACTING';
        this.isLodgedInObstacle = false;
        this.lodgedObstacle = null;
        this.isUnanchored = false;
        this.isAnchored = false;
        this._piercedWhales.length = 0;
        if (this._scrapedObsSet) this._scrapedObsSet.clear();
        if (this._scrapedWhaleSet) this._scrapedWhaleSet.clear();
        this.speed = this.baseSpeed || HARPOON_DEFAULT_SPEED;

        // Lift off floor on retract
        this.isDropping = false;
        this.hasHitFloor = false;
        this.elevation = Math.min(1.0, this.elevation + 0.35);

        if (this.attachedWhale) {
            this.detach();
        }
        return true;
    }

    dock() {
        this.state = 'DOCKED';
        this.isDocked = true;
        this.attachedWhale = null;
        this.isAnchoredToWhale = false;
        this.isReeling = false;
        this.isAtShaft = false;
        this.hasStruckTusk = false;
        this.elevation = 1.0;
        this.isDropping = false;
        this.dropProgress = 0.0;
        this._dropStartElev = 1.0;
        this.hasHitFloor = false;
        this.flightBubbleAccum = 0.0;
        this.reticleExpandTimer = 0.0;
        this.reticleFlashTimer = 0.0;
        this.reticleFlashElapsed = 0.0;
        this.collisionFxTimer = 0.0;
        this.isLodgedInObstacle = false;
        this.lodgedObstacle = null;
        this.isUnanchored = false;
        this.isAnchored = false;
        this._piercedWhales.length = 0;
        if (this._scrapedObsSet) this._scrapedObsSet.clear();
        if (this._scrapedWhaleSet) this._scrapedWhaleSet.clear();
        this.speed = this.baseSpeed || HARPOON_DEFAULT_SPEED;
        this.vx = 0;
        this.vy = 0;
        this.angularVel = 0;
        this.distanceTraveled = 0;
    }

    attach(victim, segIndex, ub = 0.5) {
        if (!victim) return;
        if (victim.isDead && !victim.nodes) return;
        if (victim.hasBurstIntoOrbs || (victim.life !== undefined && victim.life <= 0)) return;
        this.attachedWhale = victim;
        this.attachedSegIndex = segIndex;
        this.attachedUb = ub;
        this.state = 'ATTACHED';
        this.isDocked = false;
        this.isAnchored = true; // Anchored to victim whale
        this.isAnchoredToWhale = true;
        this.isReeling = true;
        this.isAtShaft = false;
        this.isUnanchored = false;
        this.isDropping = false;
        this.hasHitFloor = false;
        this.vx = 0;
        this.vy = 0;

        // Store offset in node's rotated local frame so skin-embedded harpoon rotates cleanly with the segment
        const n0 = (victim.nodes && victim.nodes[segIndex]) ? victim.nodes[segIndex] : (victim.nodes && victim.nodes[0] ? victim.nodes[0] : victim);
        const refAng = (typeof n0.angle === 'number' && Number.isFinite(n0.angle)) ? n0.angle : (victim.angle || 0);
        const dx = this.x - n0.x;
        const dy = this.y - n0.y;
        const c = Math.cos(refAng);
        const s = Math.sin(refAng);
        this.attachedLocalX = dx * c + dy * s;
        this.attachedLocalY = -dx * s + dy * c;
        this.attachedRelAngle = this.angle - refAng;
        const cosH = Math.cos(this.angle);
        const sinH = Math.sin(this.angle);
        this.rootX = this.x - cosH * 20.0;
        this.rootY = this.y - sinH * 20.0;
        this.tipX = this.x + cosH * 31.0;
        this.tipY = this.y + sinH * 31.0;

        // Trigger speared whale panic thrashing for 2 seconds
        if (typeof victim.harpoonThrashTimer === 'number') {
            victim.harpoonThrashTimer = 2.0;
        }

        // Play impale / damaged SFX
        if (typeof victim.emitStateSound === 'function') {
            victim.emitStateSound('damaged');
        } else if (typeof sfx !== 'undefined' && sfx && typeof sfx.playSliceAt === 'function') {
            sfx.playSliceAt(this.x, this.y);
        }
    }

    detach() {
        if (this.attachedWhale) {
            // Elastic Snapback when severed/detached under high tension
            const snout = this.getSnoutPosition();
            const dx = snout.x - this.x;
            const dy = snout.y - this.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist > this.maxRange * 0.40 && this.tether) {
                const dirX = dx / (dist || 1);
                const dirY = dy / (dist || 1);
                const tensionIntensity = Math.min(1.8, dist / (this.maxRange * 0.65));
                this.tether.triggerSnapback(dirX, dirY, tensionIntensity);
                if (typeof sfx !== 'undefined' && sfx) {
                    if (typeof sfx.playTuskLockAt === 'function') sfx.playTuskLockAt(this.x, this.y);
                    else if (typeof sfx.playTuskLock === 'function') sfx.playTuskLock();
                }
            }
        }
        this.attachedWhale = null;
        this.isAnchoredToWhale = false;
        this.isReeling = false;
        this.isAtShaft = false;
        this.isAnchored = false;
    }

    deflect(normalX, normalY, clashX, clashY, tuskColor = null) {
        this.state = 'DEFLECTED';
        this.isUnanchored = true;
        this.isAnchored = false;
        this.isAnchoredToWhale = false;
        this.isReeling = false;
        this.isAtShaft = false;
        this.hasStruckTusk = true;

        // Falling down illusion: ricocheting harpoon left unanchored sinks to the seabed floor!
        this._dropStartElev = Math.max(0.0, Math.min(1.0, Number.isFinite(this.elevation) ? this.elevation : 1.0));
        this.isDropping = true;
        this.dropProgress = 0.0;
        this.hasHitFloor = false;

        const curSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy)) || this.speed;
        const dot = this.vx * normalX + this.vy * normalY;
        this.vx = (this.vx - 2.0 * dot * normalX) * 0.65;
        this.vy = (this.vy - 2.0 * dot * normalY) * 0.65;
        this.angularVel = (Math.random() - 0.5) * 14.0;

        // Deflecting harpoon dazes the shooter!
        if (this.shooter && !this.shooter.isDead) {
            if (typeof this.shooter.addDazeHit === 'function') this.shooter.addDazeHit(50);
            else if (typeof this.shooter.addDaze === 'function') this.shooter.addDaze(50 * 0.80);
            if (typeof this.shooter.triggerReflexBlink === 'function') {
                this.shooter.triggerReflexBlink(0.3);
            }
        }

        // Tusk Clash Sound & Spark FX
        if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
            sfx.playClashAt(clashX, clashY);
        }
        if (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.particlesManager) {
            rendererPixi.particlesManager.emitSparks(clashX, clashY, 18);
        }
        if (typeof spawnHarpoonImpactFX === 'function') {
            const hitColor = tuskColor || '#ece3d4';
            spawnHarpoonImpactFX(clashX, clashY, Math.atan2(normalY, normalX), hitColor, true);
        }
    }

    update(dt, obstacles) {
        // Advance 3-line aim reticle animation timers
        if (this.reticleExpandTimer > 0) {
            this.reticleExpandTimer = Math.max(0, this.reticleExpandTimer - dt);
        }
        if (this.reticleFlashTimer > 0) {
            this.reticleFlashTimer = Math.max(0, this.reticleFlashTimer - dt);
            this.reticleFlashElapsed += dt;
        } else {
            this.reticleFlashElapsed = 0.0;
        }

        // Collision FX rate limit cooldown for unanchored collisions (max 3/sec)
        if (this.collisionFxTimer > 0) {
            this.collisionFxTimer = Math.max(0, this.collisionFxTimer - dt);
        }

        // Cache previous tip coordinates for swept continuous collision
        this.prevTipX = this.tipX || this.x;
        this.prevTipY = this.tipY || this.y;

        const snout = this.getSnoutPosition();
        const arenaBound = (typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400;
        const boundPad = 25.0;

        if (this.isDocked) {
            // Rigidly attached to shooter snout as a tusk
            this.x = snout.x;
            this.y = snout.y;
            this.angle = this.shooter.angle;
            this.vx = this.shooter.vx || 0;
            this.vy = this.shooter.vy || 0;
            this.rootX = this.x;
            this.rootY = this.y;
            this.tipX = this.x + Math.cos(this.angle) * this.length;
            this.tipY = this.y + Math.sin(this.angle) * this.length;
            return;
        }

        // --- Active States ---

        if (this.state === 'FLYING') {
            this.x += this.vx * dt;
            this.y += this.vy * dt;
            const stepDist = Math.hypot(this.vx * dt, this.vy * dt);
            this.distanceTraveled += stepDist;

            // In-flight bubbles: ~2 bubbles a second while flying before max length or anchor
            this.flightBubbleAccum = (this.flightBubbleAccum || 0) + dt;
            if (this.flightBubbleAccum >= 0.5) {
                this.flightBubbleAccum -= 0.5;
                if (typeof bubbleParticles !== 'undefined' && Array.isArray(bubbleParticles)) {
                    const fnBubble = (typeof getPooledBubbleParticle === 'function')
                        ? getPooledBubbleParticle
                        : (typeof BubbleParticle === 'function' ? ((bx, by, bvx, bvy) => new BubbleParticle(bx, by, bvx, bvy)) : null);
                    if (fnBubble) {
                        const cosA = Math.cos(this.angle);
                        const sinA = Math.sin(this.angle);
                        const bx = this.x - cosA * 10 + (Math.random() - 0.5) * 4;
                        const by = this.y - sinA * 10 + (Math.random() - 0.5) * 4;
                        const bVx = -cosA * 35 + (Math.random() - 0.5) * 20;
                        const bVy = -sinA * 35 - (20 + Math.random() * 20);
                        bubbleParticles.push(fnBubble(bx, by, bVx, bVy, 75));
                    }
                }
            }

            // Harpoon tip is forward along direction of travel
            this.angle = Math.atan2(this.vy, this.vx);

            // Water resistance drag (dt-normalized for 60/120Hz+ parity)
            const waterDrag = Math.pow(0.992, (dt || 0.016) * 60);
            this.vx *= waterDrag;
            this.vy *= waterDrag;

            // Map boundary check: harpoon collides with map boundary
            const hitCircularWall = (typeof isCircularArenaMode === 'function' && isCircularArenaMode() && typeof clampPointToCircularArena === 'function')
                ? clampPointToCircularArena(this.x, this.y, this.vx, this.vy, boundPad, 0.0, arenaBound, arenaBound)
                : false;
            const hitRectWall = (!hitCircularWall && !(typeof isCircularArenaMode === 'function' && isCircularArenaMode()))
                && (this.x < boundPad || this.x > arenaBound - boundPad || this.y < boundPad || this.y > arenaBound - boundPad);
            if (hitCircularWall || hitRectWall) {
                if (hitCircularWall) {
                    this.x = _circularArenaHitScratch.x;
                    this.y = _circularArenaHitScratch.y;
                } else {
                    this.x = Math.max(boundPad, Math.min(arenaBound - boundPad, this.x));
                    this.y = Math.max(boundPad, Math.min(arenaBound - boundPad, this.y));
                }
                this.vx = 0;
                this.vy = 0;
                this.state = 'DRIFTING';
                if (typeof sfx !== 'undefined' && sfx) {
                    if (typeof sfx.playTuskLockAt === 'function') sfx.playTuskLockAt(this.x, this.y);
                    else if (typeof sfx.playTuskLock === 'function') sfx.playTuskLock();
                }
                if (typeof particles !== 'undefined' && typeof _spawnSpark === 'function') {
                    for (let s = 0; s < 4; s++) {
                        particles.push(_spawnSpark(this.x, this.y, (Math.random() - 0.5) * 80, (Math.random() - 0.5) * 80, '#facc15'));
                    }
                }
            }

            // Check if harpoon reached its maximum range (3.5 whales long ~567px)
            const distFromShooter = Math.sqrt((this.x - snout.x) * (this.x - snout.x) + (this.y - snout.y) * (this.y - snout.y));
            if (distFromShooter >= this.maxRange || this.distanceTraveled >= this.maxRange) {
                // Reached max range without hitting anything: stop accelerating and enter unanchored state
                this.state = 'UNANCHORED';
                this.isUnanchored = true;
                this.isAnchored = false;
                const dirX = (this.x - snout.x) / (distFromShooter || 1);
                const dirY = (this.y - snout.y) / (distFromShooter || 1);
                this.x = snout.x + dirX * this.maxRange;
                this.y = snout.y + dirY * this.maxRange;
                // Reached max range: stops accelerating forward and begins dropping to seabed
                this.vx = 0;
                this.vy = 0;

                // Give the illusion that it is dropping to the seabed floor!
                this._dropStartElev = Math.max(0.0, Math.min(1.0, Number.isFinite(this.elevation) ? this.elevation : 1.0));
                this.isDropping = true;
                this.dropProgress = 0.0;
                this.hasHitFloor = false;
            }
        } else if (this.state === 'ATTACHED') {
            const isRagdoll = Boolean(typeof SeveredPart !== 'undefined' && this.attachedWhale instanceof SeveredPart);
            const isTargetDead = !this.attachedWhale ||
                (!isRagdoll && this.attachedWhale.isDead) ||
                (isRagdoll && (this.attachedWhale.hasBurstIntoOrbs || (this.attachedWhale.life !== undefined && this.attachedWhale.life <= 0))) ||
                !this.attachedWhale.nodes || this.attachedWhale.nodes.length === 0;
            if (isTargetDead) {
                // Victim dead/gone: dislodge and drift unanchored until manually retracted
                this.detach();
                this.state = 'UNANCHORED';
                this.isUnanchored = true;
                this.isAnchored = false;
                this._dropStartElev = Math.max(0.0, Math.min(1.0, Number.isFinite(this.elevation) ? this.elevation : 1.0));
                this.isDropping = true;
                this.dropProgress = 0.0;
                this.hasHitFloor = false;
                this.vx = (this.shooter ? this.shooter.vx : 0);
                this.vy = (this.shooter ? this.shooter.vy : 0);
            } else {
                const totalTargetNodes = (this.attachedWhale.nodes ? this.attachedWhale.nodes.length : 0);
                const segIdx = Math.max(0, Math.min(this.attachedSegIndex, totalTargetNodes - 1));
                const node = (this.attachedWhale.nodes && this.attachedWhale.nodes[segIdx])
                    ? this.attachedWhale.nodes[segIdx]
                    : this.attachedWhale;
                const refAng = (typeof node.angle === 'number' && Number.isFinite(node.angle))
                    ? node.angle
                    : (this.attachedWhale.angle || 0);
                const c = Math.cos(refAng);
                const s = Math.sin(refAng);
                this.x = node.x + this.attachedLocalX * c - this.attachedLocalY * s;
                this.y = node.y + this.attachedLocalX * s + this.attachedLocalY * c;
                this.angle = refAng + this.attachedRelAngle;

                // Active Winch Reeling: The whale is slowly reeled into the shaft of the harpoon whale!
                const dx = snout.x - this.x;
                const dy = snout.y - this.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const dirX = dx / (dist || 1);
                const dirY = dy / (dist || 1);
                const shaftDockDist = 36.0;
                const reelSpeed = (typeof harpoonReelSpeed !== 'undefined' ? harpoonReelSpeed : 160.0);

                if (dist > shaftDockDist) {
                    this.isReeling = true;
                    this.isAtShaft = false;

                    // 1. Reel in the tether line deployed length
                    if (this.tether) {
                        const curLen = this.tether.deployedLength || dist;
                        this.tether.deployedLength = Math.max(shaftDockDist, curLen - reelSpeed * dt);
                    }

                    // 2. Physical displacement: slowly pull the victim towards the snout shaft
                    const pullStep = Math.min(dist - shaftDockDist, reelSpeed * dt);
                    const pX = dirX * pullStep;
                    const pY = dirY * pullStep;

                    if (this.attachedWhale.nodes) {
                        for (let n = 0; n < this.attachedWhale.nodes.length; n++) {
                            this.attachedWhale.nodes[n].x += pX;
                            this.attachedWhale.nodes[n].y += pY;
                        }
                    }
                    if (!isRagdoll && typeof this.attachedWhale.x === 'number') {
                        this.attachedWhale.x += pX;
                        this.attachedWhale.y += pY;
                    }
                    this.x += pX;
                    this.y += pY;

                    const postDist = Math.sqrt((snout.x - this.x) * (snout.x - this.x) + (snout.y - this.y) * (snout.y - this.y));
                    if (postDist <= shaftDockDist + 0.05) {
                        this.isReeling = false;
                        this.isAtShaft = true;
                        if (this.tether) {
                            this.tether.deployedLength = shaftDockDist;
                        }
                    }

                    // 3. Dynamic tug-of-war tether tension & reeling impulse
                    const tensionThreshold = Math.min(this.maxRange * 0.55, (this.tether.deployedLength || this.maxRange) * 0.85);
                    const stretchRatio = dist > tensionThreshold ? Math.min(1.0, (dist - tensionThreshold) / (this.maxRange - tensionThreshold + 1)) : 0;
                    const pullForce = (380.0 + reelSpeed + stretchRatio * 320.0) * dt;
                    const pullX = dirX * pullForce;
                    const pullY = dirY * pullForce;

                    const isCorpseTarget = Boolean(
                        this.attachedWhale.isDead ||
                        !this.attachedWhale.nodes ||
                        isRagdoll
                    );
                    const targetWeight = isCorpseTarget ? 0.85 : 0.52;
                    const shooterWeight = isCorpseTarget ? 0.12 : 0.38;

                    if (this.attachedWhale.nodes) {
                        const tLen = this.attachedWhale.nodes.length;
                        for (let n = 0; n < tLen; n++) {
                            const tn = this.attachedWhale.nodes[n];
                            if (tn.vx !== undefined) tn.vx += pullX * (targetWeight * 0.9);
                            if (tn.vy !== undefined) tn.vy += pullY * (targetWeight * 0.9);
                        }
                    }
                    if (!isRagdoll && this.attachedWhale.vx !== undefined) {
                        this.attachedWhale.vx += pullX * targetWeight;
                        this.attachedWhale.vy += pullY * targetWeight;
                    }
                    if (this.shooter && this.shooter.vx !== undefined && !this.shooter.isDead) {
                        this.shooter.vx -= pullX * shooterWeight;
                        this.shooter.vy -= pullY * shooterWeight;
                    }

                    // Emit occasional winch cavitation bubbles
                    if (Math.random() < 0.20 && typeof createBubble === 'function') {
                        createBubble(this.x, this.y, 1);
                    }
                } else {
                    // Reeled all the way into the shaft of the harpoon whale!
                    this.isReeling = false;
                    this.isAtShaft = true;
                    if (this.tether) {
                        this.tether.deployedLength = shaftDockDist;
                    }

                    // Hold victim securely against the snout shaft
                    const clampedX = snout.x - dirX * shaftDockDist;
                    const clampedY = snout.y - dirY * shaftDockDist;
                    const cX = clampedX - this.x;
                    const cY = clampedY - this.y;
                    this.x = clampedX;
                    this.y = clampedY;
                    if (this.attachedWhale.nodes) {
                        for (let n = 0; n < this.attachedWhale.nodes.length; n++) {
                            this.attachedWhale.nodes[n].x += cX;
                            this.attachedWhale.nodes[n].y += cY;
                        }
                    }
                    if (!isRagdoll && typeof this.attachedWhale.x === 'number') {
                        this.attachedWhale.x += cX;
                        this.attachedWhale.y += cY;
                    }

                    // Cancel outward escape velocity
                    if (!isRagdoll && this.attachedWhale.vx !== undefined) {
                        const awayDot = (this.attachedWhale.vx || 0) * (-dirX) + (this.attachedWhale.vy || 0) * (-dirY);
                        if (awayDot > 0) {
                            this.attachedWhale.vx += dirX * awayDot;
                            this.attachedWhale.vy += dirY * awayDot;
                        }
                    }
                }
            }
        } else if (this.state === 'RETRACTING') {
            this.isDropping = false;
            this.hasHitFloor = false;
            this.elevation = Math.min(1.0, this.elevation + dt * 4.0);

            // Re-dock when close to snout
            const directDist = Math.sqrt((snout.x - this.x) * (snout.x - this.x) + (snout.y - this.y) * (snout.y - this.y));
            if (directDist < 32.0) {
                this.dock();
                if (typeof sfx !== 'undefined' && sfx) {
                    if (typeof sfx.playTuskLockAt === 'function') sfx.playTuskLockAt(this.x, this.y);
                    else if (typeof sfx.playTuskLock === 'function') sfx.playTuskLock();
                }
                return;
            }

            // Rope-following retraction: the rope itself is retracted back into the shaft, and harpoon follows the rope into the shaft
            let reeledIn = false;
            if (this.tether && typeof this.tether.retractStep === 'function') {
                reeledIn = this.tether.retractStep(dt, this.retractSpeed, snout.x, snout.y, this);
            } else {
                const dx = snout.x - this.x;
                const dy = snout.y - this.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < 32.0) {
                    reeledIn = true;
                } else {
                    const dirX = dx / dist;
                    const dirY = dy / dist;
                    this.vx = dirX * this.retractSpeed;
                    this.vy = dirY * this.retractSpeed;
                    this.x += this.vx * dt;
                    this.y += this.vy * dt;
                    this.angle = Math.atan2(this.vy, this.vx);
                }
            }

            if (reeledIn) {
                this.dock();
                if (typeof sfx !== 'undefined' && sfx) {
                    if (typeof sfx.playTuskLockAt === 'function') sfx.playTuskLockAt(this.x, this.y);
                    else if (typeof sfx.playTuskLock === 'function') sfx.playTuskLock();
                }
                return;
            }
        } else if (this.state === 'DEFLECTED') {
            this.x += this.vx * dt;
            this.y += this.vy * dt;
            this.angle += this.angularVel * dt;
            const deflDamp = Math.pow(0.94, (dt || 0.016) * 60);
            this.vx *= deflDamp;
            this.vy *= deflDamp;
            this.angularVel *= deflDamp;

            // When deflection tumble settles, floats in water unanchored and continues dropping to seabed floor
            if (Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy)) < 40) {
                this.state = 'UNANCHORED';
                this.isUnanchored = true;
                this.isAnchored = false;
                this.vx = 0;
                this.vy = 0;
                this.angularVel = 0;
                if (!this.hasHitFloor) {
                    if (!this.isDropping) {
                        this._dropStartElev = Math.max(0.0, Math.min(1.0, Number.isFinite(this.elevation) ? this.elevation : 1.0));
                        this.dropProgress = 0.0;
                    }
                    this.isDropping = true;
                }
            }
        } else if (this.state === 'ANCHORED' || this.isLodgedInObstacle) {
            // Firmly embedded in arena obstacle: strictly pinned in place until manually retracted
            this.isDropping = false;
            this.hasHitFloor = false;
            this.vx = 0;
            this.vy = 0;
            this.angularVel = 0;
            if (this.lodgedObstacle && this.lodgedObstacle.x !== undefined && this.lodgedObstacle.y !== undefined && this.lodgedRelX !== undefined) {
                this.x = this.lodgedObstacle.x + this.lodgedRelX;
                this.y = this.lodgedObstacle.y + this.lodgedRelY;
            } else if (this.lodgedX !== undefined && this.lodgedY !== undefined) {
                this.x = this.lodgedX;
                this.y = this.lodgedY;
            }
            if (this.lodgedAngle !== undefined) {
                this.angle = this.lodgedAngle;
            }
        } else if (this.state === 'UNANCHORED' || this.state === 'DRIFTING') {
            // Dynamic Physics & Water Flow for Unanchored Harpoon:
            // 1. Water drag damping
            const waterDrag = Math.exp(-2.2 * dt);
            this.vx *= waterDrag;
            this.vy *= waterDrag;
            this.angularVel *= Math.exp(-3.5 * dt);

            // 2. Tether tension coupling:
            // When whale swims or rope is pulled, tension pulls the unanchored harpoon from its root end (connected to rope)
            let pullDirX = 0;
            let pullDirY = 0;
            let hasTensionPull = false;

            if (this.tether && this.tether.nodes && this.tether.nodes.length >= 2) {
                const prevNode = this.tether.nodes[this.tether.nodes.length - 2];
                const rDx = prevNode.x - this.rootX;
                const rDy = prevNode.y - this.rootY;
                const rDist = Math.sqrt(rDx * rDx + rDy * rDy);
                const restSeg = (this.tether.deployedLength || this.maxRange) / (this.tether.nodeCount - 1);
                if (rDist > restSeg) {
                    const excess = rDist - restSeg;
                    const tensionForce = Math.min(1200.0, excess * 280.0) * dt;
                    const ndx = rDx / (rDist || 1);
                    const ndy = rDy / (rDist || 1);
                    this.vx += ndx * tensionForce;
                    this.vy += ndy * tensionForce;
                    pullDirX = ndx;
                    pullDirY = ndy;
                    hasTensionPull = true;
                }
            }

            // 3. Taut distance check from shooter
            const curDx = this.x - snout.x;
            const curDy = this.y - snout.y;
            const curDist = Math.sqrt(curDx * curDx + curDy * curDy);
            if (curDist >= this.maxRange) {
                const dirX = curDx / (curDist || 1);
                const dirY = curDy / (curDist || 1);
                this.x = snout.x + dirX * this.maxRange;
                this.y = snout.y + dirY * this.maxRange;
                const sVx = (this.shooter && !this.shooter.isDead) ? (this.shooter.vx || 0) : 0;
                const sVy = (this.shooter && !this.shooter.isDead) ? (this.shooter.vy || 0) : 0;
                const shooterSpd = Math.sqrt(sVx * sVx + sVy * sVy);
                if (shooterSpd > 10) {
                    this.vx = sVx * 0.92;
                    this.vy = sVy * 0.92;
                }
            }

            this.x += this.vx * dt;
            this.y += this.vy * dt;
            this.angle += this.angularVel * dt;

            // 4. Hydrodynamic Weather-Vaning:
            // The unanchored harpoon is dragged from the root end (connected to the rope).
            // Water drag causes the harpoon to align so the sharp end (tip) trails behind, facing AWAY from the rope!
            const curSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
            if (hasTensionPull) {
                // Tension pull from rope: sharp tip faces away from pull direction
                const targetAngle = Math.atan2(-pullDirY, -pullDirX);
                let diff = targetAngle - this.angle;
                while (diff < -Math.PI) diff += Math.PI * 2;
                while (diff > Math.PI) diff -= Math.PI * 2;
                this.angle += diff * Math.min(1.0, 9.0 * dt);
            } else if (curSpd > 15.0) {
                // Dragged through water: root leads along motion vector, sharp tip faces away from velocity
                const targetAngle = Math.atan2(-this.vy, -this.vx);
                let diff = targetAngle - this.angle;
                while (diff < -Math.PI) diff += Math.PI * 2;
                while (diff > Math.PI) diff -= Math.PI * 2;
                this.angle += diff * Math.min(1.0, 8.0 * dt);
            }
        }

        // Dropping illusion & seabed floor contact silt FX
        if (this.isDropping) {
            this.dropProgress = Math.min(1.0, this.dropProgress + dt / 0.65);
            const u = Math.pow(this.dropProgress, 1.2);
            const rem = 1.0 - (u * u * (3.0 - 2.0 * u));
            const startE = (typeof this._dropStartElev === 'number' && Number.isFinite(this._dropStartElev)) ? this._dropStartElev : 1.0;
            this.elevation = Math.max(0.0, startE * rem);
            if (this.dropProgress >= 1.0 && !this.hasHitFloor) {
                this.hasHitFloor = true;
                this.elevation = 0.0;
                if (typeof spawnSiltBurst === 'function') {
                    const puffCount = (typeof siltAmount !== 'undefined') ? Math.max(3, Math.round(siltAmount * 0.8)) : 8;
                    spawnSiltBurst(this.x + Math.cos(this.angle) * 15, this.y + Math.sin(this.angle) * 15, puffCount, null, Math.PI * 2, 0.9);
                }
            }
        }

        // TAUT ROPE CONSTRAINT (Rope never extends beyond maxRange):
        const curDx = this.x - snout.x;
        const curDy = this.y - snout.y;
        const curDist = Math.sqrt(curDx * curDx + curDy * curDy);
        if (curDist >= this.maxRange) {
            if (this.state === 'ATTACHED') {
                this.detach();
                this.state = 'UNANCHORED';
                this.isUnanchored = true;
                this.isAnchored = false;
                const dirX = curDx / (curDist || 1);
                const dirY = curDy / (curDist || 1);
                this.x = snout.x + dirX * this.maxRange;
                this.y = snout.y + dirY * this.maxRange;
                this.angle = Math.atan2(dirY, dirX);
            } else if (this.state === 'ANCHORED' || this.isLodgedInObstacle) {
                // When anchored to an obstacle, harpoon stays anchored!
                // Taut rope restrains shooter from swimming further away
                if (this.shooter && !this.shooter.isDead) {
                    const pullDirX = (this.x - snout.x) / (curDist || 1);
                    const pullDirY = (this.y - snout.y) / (curDist || 1);
                    const excess = curDist - this.maxRange;
                    if (excess > 0) {
                        if (this.shooter.nodes && this.shooter.nodes[0]) {
                            this.shooter.nodes[0].x += pullDirX * excess;
                            this.shooter.nodes[0].y += pullDirY * excess;
                        }
                        this.shooter.x += pullDirX * excess;
                        this.shooter.y += pullDirY * excess;
                        if (this.shooter.vx !== undefined) {
                            const awayDot = this.shooter.vx * (-pullDirX) + this.shooter.vy * (-pullDirY);
                            if (awayDot > 0) {
                                this.shooter.vx += pullDirX * awayDot;
                                this.shooter.vy += pullDirY * awayDot;
                            }
                        }
                    }
                }
            } else if (this.state === 'UNANCHORED' || this.state === 'DRIFTING') {
                const dirX = curDx / (curDist || 1);
                const dirY = curDy / (curDist || 1);
                this.x = snout.x + dirX * this.maxRange;
                this.y = snout.y + dirY * this.maxRange;
                // Sharp tip faces away from rope (dirX, dirY points outward from snout to harpoon)
                this.angle = Math.atan2(dirY, dirX);
                this.vx = (this.shooter ? this.shooter.vx : 0);
                this.vy = (this.shooter ? this.shooter.vy : 0);
            }
        }

        // Universal map boundary containment: harpoon can NEVER go across map boundary
        if (typeof isCircularArenaMode === 'function' && isCircularArenaMode() && typeof clampPointToCircularArena === 'function') {
            if (clampPointToCircularArena(this.x, this.y, 0, 0, boundPad, 0.0, arenaBound, arenaBound)) {
                this.x = _circularArenaHitScratch.x;
                this.y = _circularArenaHitScratch.y;
            }
        } else {
            this.x = Math.max(boundPad, Math.min(arenaBound - boundPad, this.x));
            this.y = Math.max(boundPad, Math.min(arenaBound - boundPad, this.y));
        }

        // Update endpoints
        this.rootX = this.x - Math.cos(this.angle) * 20.0;
        this.rootY = this.y - Math.sin(this.angle) * 20.0;
        this.tipX = this.x + Math.cos(this.angle) * 31.0;
        this.tipY = this.y + Math.sin(this.angle) * 31.0;

        // Hard map boundary clamp for tip and root
        const tipMargin = 4.0;
        if (typeof isCircularArenaMode === 'function' && isCircularArenaMode() && typeof clampPointToCircularArena === 'function') {
            if (clampPointToCircularArena(this.tipX, this.tipY, 0, 0, tipMargin, 0.0, arenaBound, arenaBound)) {
                this.x += (_circularArenaHitScratch.x - this.tipX);
                this.y += (_circularArenaHitScratch.y - this.tipY);
                this.tipX = _circularArenaHitScratch.x;
                this.tipY = _circularArenaHitScratch.y;
            }
            if (clampPointToCircularArena(this.rootX, this.rootY, 0, 0, tipMargin, 0.0, arenaBound, arenaBound)) {
                this.x += (_circularArenaHitScratch.x - this.rootX);
                this.y += (_circularArenaHitScratch.y - this.rootY);
                this.rootX = _circularArenaHitScratch.x;
                this.rootY = _circularArenaHitScratch.y;
            }
        } else {
            if (this.tipX < tipMargin) { this.x += (tipMargin - this.tipX); this.tipX = tipMargin; }
            else if (this.tipX > arenaBound - tipMargin) { this.x -= (this.tipX - (arenaBound - tipMargin)); this.tipX = arenaBound - tipMargin; }
            if (this.tipY < tipMargin) { this.y += (tipMargin - this.tipY); this.tipY = tipMargin; }
            else if (this.tipY > arenaBound - tipMargin) { this.y -= (this.tipY - (arenaBound - tipMargin)); this.tipY = arenaBound - tipMargin; }

            if (this.rootX < tipMargin) { this.x += (tipMargin - this.rootX); this.rootX = tipMargin; }
            else if (this.rootX > arenaBound - tipMargin) { this.x -= (this.rootX - (arenaBound - tipMargin)); this.rootX = arenaBound - tipMargin; }
            if (this.rootY < tipMargin) { this.y += (tipMargin - this.rootY); this.rootY = tipMargin; }
            else if (this.rootY > arenaBound - tipMargin) { this.y -= (this.rootY - (arenaBound - tipMargin)); this.rootY = arenaBound - tipMargin; }
        }

        // Update rope tether physics (when not retracting, as retractStep handles tether retraction)
        if (this.state !== 'RETRACTING') {
            const sVx = (this.shooter && !this.shooter.isDead) ? (this.shooter.vx || 0) : 0;
            const sVy = (this.shooter && !this.shooter.isDead) ? (this.shooter.vy || 0) : 0;
            const thrashT = (this.attachedWhale && typeof this.attachedWhale.harpoonThrashTimer === 'number')
                ? this.attachedWhale.harpoonThrashTimer
                : 0;
            this.tether.update(dt, snout.x, snout.y, this.rootX, this.rootY, obstacles, sVx, sVy, thrashT);
        }
    }
}
