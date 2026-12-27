// Dodgeball Constants, Color Helpers, Knock & Catch Physics Helpers
var DODGEBALL_BASE_RADIUS = 21.0; // ~0.75x of Level 1 whale head radius (~27.8px)
var dodgeballs = [];
if (typeof DODGEBALL_YELLOW_ACCURACY_PENALTY === 'undefined') globalThis.DODGEBALL_YELLOW_ACCURACY_PENALTY = 0.05;
if (typeof DODGEBALL_RED_ACCURACY_PENALTY === 'undefined') globalThis.DODGEBALL_RED_ACCURACY_PENALTY = 0.08;
if (typeof DODGEBALL_RETICLE_ROCK_FREQ_YELLOW === 'undefined') globalThis.DODGEBALL_RETICLE_ROCK_FREQ_YELLOW = 2.0;
if (typeof DODGEBALL_RETICLE_ROCK_FREQ_RED === 'undefined') globalThis.DODGEBALL_RETICLE_ROCK_FREQ_RED = 2.5;
if (typeof DODGEBALL_RETICLE_SPIN_SPEED === 'undefined') globalThis.DODGEBALL_RETICLE_SPIN_SPEED = 3.6;
if (typeof DODGEBALL_RETICLE_JIGGLE_YELLOW === 'undefined') globalThis.DODGEBALL_RETICLE_JIGGLE_YELLOW = 2.2;
if (typeof DODGEBALL_RETICLE_JIGGLE_RED === 'undefined') globalThis.DODGEBALL_RETICLE_JIGGLE_RED = 2.2 * 1.20;
if (typeof dodgeballRoundOverElapsed === 'undefined') var dodgeballRoundOverElapsed = 0.0;
if (typeof isDodgeballNewRoundReady === 'undefined') var isDodgeballNewRoundReady = false;
if (typeof dodgeballEliminatedTeam1 === 'undefined') var dodgeballEliminatedTeam1 = [];
if (typeof dodgeballEliminatedTeam2 === 'undefined') var dodgeballEliminatedTeam2 = [];

function isCoolColor(hex) {
    if (typeof globalThis !== 'undefined' && typeof globalThis.isCoolColor === 'function' && globalThis.isCoolColor !== isCoolColor) {
        return globalThis.isCoolColor(hex);
    }
    if (DODGEBALL_COOL_COLORS.includes(hex)) return true;
    if (DODGEBALL_WARM_COLORS.includes(hex)) return false;
    if (typeof hexToRgb === 'function') {
        const rgb = hexToRgb(hex);
        const r = rgb.r / 255, g = rgb.g / 255, b = rgb.b / 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        let h = 0;
        if (max !== min) {
            const d = max - min;
            switch (max) {
                case r: h = (g - b) / d + (g < b ? 6 : 0); break;
                case g: h = (b - r) / d + 2; break;
                case b: h = (r - g) / d + 4; break;
            }
            h *= 60;
        }
        return h > 75 && h < 320;
    }
    return false;
}

function isWarmColor(hex) {
    if (typeof globalThis !== 'undefined' && typeof globalThis.isWarmColor === 'function' && globalThis.isWarmColor !== isWarmColor) {
        return globalThis.isWarmColor(hex);
    }
    if (DODGEBALL_WARM_COLORS.includes(hex)) return true;
    if (DODGEBALL_COOL_COLORS.includes(hex)) return false;
    return !isCoolColor(hex);
}

/**
 * Determine if a dodgeball is stationary (at rest or barely moving on the court).
 * Carried and actively fired balls are never stationary.
 */
function isDodgeballStationary(ball) {
    if (!ball || ball.isDead || !ball.active) return false;
    if (typeof ball.isStationary === 'boolean') return ball.isStationary;
    if (ball.state === 'CARRIED' || ball.state === 'FIRED') return false;
    const threshold = (typeof DODGEBALL_STATIONARY_SPEED_THRESHOLD !== 'undefined') ? DODGEBALL_STATIONARY_SPEED_THRESHOLD : 40;
    return Math.sqrt((ball.vx || 0) * (ball.vx || 0) + (ball.vy || 0) * (ball.vy || 0)) <= threshold;
}

// Static cross-hatch seam paths matching playground rubber dodgeball sketch (media_1794082630053_81171b4e.png)
// [x1, y1, cx, cy, x2, y2]
var DODGEBALL_SEAMS = Object.freeze([
    // Group 1: Curved lines sloping top-left to bottom-right
    [-0.85, -0.15, -0.40, 0.40, 0.10, 0.92],
    [-0.65, -0.65, 0.00, 0.05, 0.65, 0.65],
    [-0.15, -0.92, 0.40, -0.40, 0.88, 0.10],
    // Group 2: Crossing curved lines sloping bottom-left to top-right
    [-0.90, 0.10, -0.40, -0.40, 0.15, -0.92],
    [-0.65, 0.65, 0.00, -0.05, 0.65, -0.65],
    [-0.10, 0.92, 0.40, 0.40, 0.88, -0.15]
]);

// Helper: Verify if whale is moving fast enough to inflict damage / slice
function isWhaleFastEnoughToDamage(whale) {
    if (!whale || whale.isDead) return false;
    if (whale.isDashing || whale.isRetracting || whale.isRmbDashing || whale.isBoosting || whale.isRetroBoosting) return true;
    const spd = Math.sqrt((whale.vx || 0) * (whale.vx || 0) + (whale.vy || 0) * (whale.vy || 0));
    const threshold = (typeof sliceSpeedThresholdSetting !== 'undefined' ? sliceSpeedThresholdSetting : 220) *
                      (typeof globalBaseSpeed !== 'undefined' ? globalBaseSpeed : 1.0);
    return spd >= threshold;
}

// Helper: Determine if a whale can catch a dodgeball
// "now A whale can only catch a ball if it is directly facing the ball and the ball hits the tip of the tusk"
// "The rule where whales must be going a certain speed to catch a ball is circumvented if the ball itself is moving and is in the possessed state"
// "If a ball was fired when the bar was red, then whales cannot catch that ball and they will be dazed by that ball if it hits their tusk"
function canWhaleCatchDodgeball(whale, ball) {
    if (!whale || whale.isDead || !ball) return false;
    if (typeof whale.hasUsableFlipper === 'function' && !whale.hasUsableFlipper()) return false;
    if (whale.isAiDazeLocked || (whale.dazeValue || 0) >= 50) return false;
    if (ball._dropper === whale && ball._dropperGraceTimer > 0) return false;

    // A whale already holding a ball cannot catch another ball
    if (whale.heldDodgeball && whale.heldDodgeball !== ball) return false;

    // Whales cannot pick up neutral/loose balls on the enemy team's side of the court
    if (ball.state === 'NEUTRAL' && (isWhaleInEnemyDodgeballSide(whale) || isBallInEnemyDodgeballSide(whale, ball))) {
        return false;
    }

    // "now if a ball is a speedBall it will be unable to be caught"
    if (ball.isSpeedBall || ball.speedBall) return false;

    const tusk = (typeof whale.getTuskLine === 'function') ? whale.getTuskLine() : null;
    if (!tusk || tusk.isDummy) return false;

    // 1. "A whale can only catch a ball if it is directly facing the ball"
    const rootX = tusk.rootX;
    const rootY = tusk.rootY;
    const dx = ball.x - rootX;
    const dy = ball.y - rootY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > 0.001) {
        const dotFacing = Math.cos(whale.angle) * (dx / dist) + Math.sin(whale.angle) * (dy / dist);
        if (dotFacing < 0.70) {
            return false; // Whale is not directly facing the ball
        }
    }

    const ballRad = ball.radius || DODGEBALL_BASE_RADIUS;
    const dTip = Math.sqrt((ball.x - tusk.tipX) * (ball.x - tusk.tipX) + (ball.y - tusk.tipY) * (ball.y - tusk.tipY));
    const dSeg = distToSegment(ball.x, ball.y, tusk.rootX, tusk.rootY, tusk.tipX, tusk.tipY);

    // Check if ball is near an arena wall or is neutral:
    // When a ball is trapped against a boundary wall, the whale's tusk tip often overshoots
    // into or past the wall while the ball rests along the tusk shaft. Rejecting shaft contact
    // near walls makes balls trapped against walls completely uncatchable!
    const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 2090));
    const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 1188));
    const wallMargin = 100;
    const isNearWall = (ball.x < wallMargin || ball.x > arenaW - wallMargin ||
                        ball.y < wallMargin || ball.y > arenaH - wallMargin);

    if (ball.state === 'NEUTRAL' || isNearWall) {
        // For neutral balls or balls near walls: tusk tip contact OR tusk segment stab contact
        if (dTip > ballRad + 18 && dSeg > ballRad + 10) {
            return false;
        }
    } else {
        // 2. For airborne fired balls in open water: "and the ball hits the tip of the tusk"
        const tipTolerance = 14;
        if (dTip > ballRad + tipTolerance) {
            return false; // Ball did not hit the tip of the tusk
        }
        // Also verify the ball is at the tip, not behind it along the shaft
        const projAlongTusk = (ball.x - tusk.tipX) * Math.cos(whale.angle) + (ball.y - tusk.tipY) * Math.sin(whale.angle);
        if (projAlongTusk < -ballRad * 0.70) {
            return false; // Ball is behind the tip along the shaft
        }
    }

    // 3. Speed condition:
    // Stray/neutral balls can be picked up regardless of whale speed!
    if (ball.state === 'NEUTRAL') {
        return true;
    }

    // A. If whale is moving fast enough to inflict damage (dashing or high speed slice), it can catch/stab fired balls
    if (isWhaleFastEnoughToDamage(whale)) return true;

    // B. Check if speed requirement is circumvented:
    // "circumvented if the ball itself is moving and is in the possessed state"
    const ballSpeed = Math.sqrt((ball.vx || 0) * (ball.vx || 0) + (ball.vy || 0) * (ball.vy || 0));
    const isBallMoving = ballSpeed > 35;
    const isBallPossessed = (ball.team !== 0) || (ball.state === 'FIRED');

    if (isBallMoving && isBallPossessed) {
        return true;
    }

    return false;
}

// Helper: Zero-allocation distance from point to segment
function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.sqrt((px - x1) * (px - x1) + (py - y1) * (py - y1));
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

const _DB_NODE_WEIGHTS_SCRATCH = new Float64Array(64);
const _DB_IMPULSE_RESULT_SCRATCH = {
    x: 0,
    y: 0,
    mag: 0,
    hitNodeIndex: -1,
    hitX: 0,
    hitY: 0,
    angularDelta: 0,
    headWeight: 0,
    count: 0,
    weights: _DB_NODE_WEIGHTS_SCRATCH
};

/**
 * Compute localized spine-region falloff weights and rotational torque around the body's
 * center of mass for a dodgeball impact. Only the struck segment and its immediate
 * neighbors receive direct impulse so the whole body doesn't get knocked back uniformly.
 */
function _computeDodgeballRegionImpulse(whale, impX, impY, hitInfoOrX, hitY, hitNodeIndex, isTusk) {
    const res = _DB_IMPULSE_RESULT_SCRATCH;
    res.x = impX;
    res.y = impY;
    res.mag = Math.sqrt(impX * impX + impY * impY);
    res.hitNodeIndex = -1;
    res.hitX = 0;
    res.hitY = 0;
    res.angularDelta = 0;
    res.headWeight = 1.0;
    res.count = 0;

    if (!whale || !whale.nodes || whale.nodes.length === 0) {
        return res;
    }

    let hx = hitInfoOrX;
    let hy = hitY;
    let hIdx = hitNodeIndex;
    let tuskHit = isTusk;
    if (hitInfoOrX !== null && typeof hitInfoOrX === 'object') {
        hx = hitInfoOrX.hitX;
        hy = hitInfoOrX.hitY;
        hIdx = hitInfoOrX.hitNodeIndex;
        tuskHit = Boolean(hitInfoOrX.isTusk);
    }

    const hasHitPoint = (typeof hx === 'number' && Number.isFinite(hx) && typeof hy === 'number' && Number.isFinite(hy));
    const hasHitIdx = (typeof hIdx === 'number' && hIdx >= 0 && hIdx < whale.nodes.length);
    if (!hasHitPoint && !hasHitIdx && !tuskHit) {
        // Legacy/generic caller with no spatial hit info: uniform fallback
        return res;
    }

    const nodes = whale.nodes;
    const count = Math.min(nodes.length, _DB_NODE_WEIGHTS_SCRATCH.length);
    res.count = count;

    if (tuskHit) {
        hIdx = 0;
    } else if (!hasHitIdx) {
        let bestDistSq = Infinity;
        hIdx = 0;
        for (let i = 0; i < count; i++) {
            const dx = hx - nodes[i].x;
            const dy = hy - nodes[i].y;
            const dSq = dx * dx + dy * dy;
            if (dSq < bestDistSq) {
                bestDistSq = dSq;
                hIdx = i;
            }
        }
    }

    if (!hasHitPoint) {
        hx = nodes[hIdx].x;
        hy = nodes[hIdx].y;
    }

    res.hitNodeIndex = hIdx;
    res.hitX = hx;
    res.hitY = hy;

    const segDist = whale.segmentDist || 10.9;
    const regionRadiusPx = Math.max(24, segDist * 2.4);

    let cmX = 0;
    let cmY = 0;
    for (let i = 0; i < count; i++) {
        cmX += nodes[i].x;
        cmY += nodes[i].y;
    }
    cmX /= count;
    cmY /= count;

    let inertia = 0;
    let torque = 0;
    for (let i = 0; i < count; i++) {
        const n = nodes[i];
        const rx = n.x - cmX;
        const ry = n.y - cmY;
        const rad = n.radius || 20;
        inertia += (rx * rx + ry * ry) + 0.5 * rad * rad;

        const d = Math.abs(i - hIdx) * segDist;
        let w = 0;
        if (d < regionRadiusPx) {
            const u = d / regionRadiusPx;
            const t = 1.0 - u * u;
            w = t * t;
        }
        _DB_NODE_WEIGHTS_SCRATCH[i] = w;

        if (w > 0) {
            // Use the actual impact point for the struck node so tusk/flank hits impart accurate lever-arm torque
            const tx = (i === hIdx) ? (hx - cmX) : rx;
            const ty = (i === hIdx) ? (hy - cmY) : ry;
            torque += w * (tx * impY - ty * impX);
        }
    }

    const effInertia = Math.max(inertia, count * 400);
    res.angularDelta = Math.max(-10.0, Math.min(10.0, torque / effInertia));
    res.headWeight = _DB_NODE_WEIGHTS_SCRATCH[0];
    return res;
}

/**
 * Apply an impulse to a whale proportional to the incoming dodgeball's speed.
 * When hit location/segment info is provided, applies localized impulse to the struck
 * segment/region plus rotational torque around the whale's center of mass.
 *
 * @param {Object} whale Target whale entity receiving impulse
 * @param {number} bvx Incoming dodgeball vx
 * @param {number} bvy Incoming dodgeball vy
 * @param {number} [bSpeed] Optional precomputed incoming speed
 * @param {Object|number} [hitInfoOrX] Optional hit info object or hitX coordinate
 * @param {number} [hitY] Optional hitY coordinate
 * @param {number} [hitNodeIndex] Optional struck node index in whale.nodes
 * @param {boolean} [isTusk] Whether the ball struck the whale's tusk
 * @returns {{x: number, y: number, mag: number}} Applied impulse vector and magnitude
 */
function applyDodgeballImpulse(whale, bvx, bvy, bSpeed, hitInfoOrX, hitY, hitNodeIndex, isTusk) {
    if (!whale) return { x: 0, y: 0, mag: 0 };
    const spd = (typeof bSpeed === 'number') ? bSpeed : Math.sqrt((bvx || 0) * (bvx || 0) + (bvy || 0) * (bvy || 0));
    const minSpeedThreshold = (typeof DODGEBALL_STATIONARY_SPEED_THRESHOLD !== 'undefined') ? DODGEBALL_STATIONARY_SPEED_THRESHOLD : 40;
    if (spd <= minSpeedThreshold) return { x: 0, y: 0, mag: 0 };

    const factor = (typeof DODGEBALL_IMPULSE_FACTOR !== 'undefined') ? DODGEBALL_IMPULSE_FACTOR : 0.35;
    const kbMulti = (typeof densityKnockbackMulti !== 'undefined') ? Math.max(0.2, Math.min(2.0, densityKnockbackMulti)) : 1.0;
    const effFactor = factor * kbMulti;

    const impX = bvx * effFactor;
    const impY = bvy * effFactor;

    const region = _computeDodgeballRegionImpulse(whale, impX, impY, hitInfoOrX, hitY, hitNodeIndex, isTusk);
    if (region.count === 0) {
        whale.vx = (whale.vx || 0) + impX;
        whale.vy = (whale.vy || 0) + impY;
        return { x: impX, y: impY, mag: region.mag };
    }

    // Apply head-region fraction to root velocity so tail/mid-body strikes do not shove the whole whale equally
    const headW = region.headWeight;
    if (headW > 0) {
        whale.vx = (whale.vx || 0) + impX * headW;
        whale.vy = (whale.vy || 0) + impY * headW;
    }

    // Bend struck spine segments and apply rotational twist/turn torque
    const nodes = whale.nodes;
    for (let i = 1; i < region.count; i++) {
        const w = region.weights[i];
        if (w > 0) {
            nodes[i].x += impX * w * 0.024;
            nodes[i].y += impY * w * 0.024;
        }
    }

    if (region.angularDelta !== 0) {
        whale.angularVelocity = (whale.angularVelocity || 0) + region.angularDelta;
        const angleNudge = Math.max(-0.35, Math.min(0.35, region.angularDelta * 0.045));
        whale.angle = (typeof normalizeAngle === 'function')
            ? normalizeAngle((whale.angle || 0) + angleNudge)
            : ((whale.angle || 0) + angleNudge);
    }

    return { x: impX, y: impY, mag: region.mag };
}

/**
 * Emit tusk-to-ball brush/scrape FX only when the interaction has high energy
 * (ball has motion or whale is dashing) and rate-limited to max 2x/sec (0.5s cooldown).
 */
function trySpawnTuskBallScrapeFX(ball, whale, hitX, hitY, sprayAng, fxSpeed, spreadRad = 0.95, ballPreSpeed = undefined) {
    if (typeof spawnDodgeballScrapeFX !== 'function') return false;
    const ballSpd = (ballPreSpeed !== undefined) ? ballPreSpeed : (ball ? Math.sqrt((ball.vx || 0) * (ball.vx || 0) + (ball.vy || 0) * (ball.vy || 0)) : 0);
    const ballHasMotion = (ballSpd > 45);
    const whaleIsDashing = Boolean(whale && (whale.isDashing || whale.isRetracting || whale.isBoosting));
    if (!ballHasMotion && !whaleIsDashing) return false;

    if ((ball && ball.tuskScrapeCooldown > 0) || (whale && whale._dbTuskScrapeCooldown > 0)) {
        return false;
    }

    if (ball) ball.tuskScrapeCooldown = 0.5;
    if (whale) whale._dbTuskScrapeCooldown = 0.5;
    spawnDodgeballScrapeFX(hitX, hitY, sprayAng, fxSpeed, spreadRad);
    return true;
}

/**
 * Knock an idle/neutral dodgeball away from a carrier whale without applying forward impulse to the whale.
 */
function knockIdleDodgeball(idleBall, carrier, dirX, dirY, originX, originY, sepDist, sfxX, sfxY, isBallToBall = false) {
    const preIdleSpd = idleBall ? Math.sqrt((idleBall.vx || 0) * (idleBall.vx || 0) + (idleBall.vy || 0) * (idleBall.vy || 0)) : 0;
    let nx = dirX;
    let ny = dirY;
    if (carrier) {
        const cosA = Math.cos(carrier.angle);
        const sinA = Math.sin(carrier.angle);
        if (cosA * nx + sinA * ny < 0.2) {
            nx = cosA;
            ny = sinA;
        }
    }

    idleBall.x = originX + nx * sepDist;
    idleBall.y = originY + ny * sepDist;

    const cSpd = carrier ? Math.sqrt((carrier.vx || 0) * (carrier.vx || 0) + (carrier.vy || 0) * (carrier.vy || 0)) : 0;
    const knockSpeed = Math.max(520, Math.min(1000, 360 + cSpd * 1.25));

    idleBall.vx = nx * knockSpeed;
    idleBall.vy = ny * knockSpeed;
    idleBall.spinSpeed = (Math.random() < 0.5 ? 1 : -1) * 12;
    idleBall.canCounterKillThrower = false;
    idleBall.hasHitBorderOrWhaleOrTusk = true;

    if (typeof sfx !== 'undefined' && sfx) {
        if (typeof sfx.playDodgeballPingAt === 'function') {
            sfx.playDodgeballPingAt(sfxX, sfxY, isBallToBall ? 'ball' : 'whale', knockSpeed, { isTusk: !isBallToBall });
        } else if (typeof sfx.playClashAt === 'function') {
            sfx.playClashAt(sfxX, sfxY);
        }
    }
    trySpawnTuskBallScrapeFX(idleBall, carrier, sfxX, sfxY, Math.atan2(ny, nx), knockSpeed, 0.95, preIdleSpd);
    if (typeof bubbleParticles !== 'undefined') {
        const usePool = (typeof getPooledBubbleParticle === 'function');
        if (usePool || typeof BubbleParticle === 'function') {
            const baseAng = Math.atan2(ny, nx);
            for (let k = 0; k < 4; k++) {
                const pAng = baseAng + (Math.random() - 0.5);
                const pSpd = 40 + Math.random() * 60;
                const pVx = Math.cos(pAng) * pSpd;
                const pVy = Math.sin(pAng) * pSpd;
                bubbleParticles.push(usePool
                    ? getPooledBubbleParticle(idleBall.x, idleBall.y, pVx, pVy, 0.5)
                    : new BubbleParticle(idleBall.x, idleBall.y, pVx, pVy, 0.5));
            }
        }
    }
}

/**
 * Return true if whale currently has active Protected / Invulnerable immunity to dodgeballs
 * (RMB reverse-dash protectionTimer, Robo shield, spawn invulnerability, possession grace, or cheat).
 */
function isWhaleDodgeballProtected(whale) {
    if (!whale) return false;
    if (whale.protectionTimer > 0 || whale.isRoboProtecting) return true;
    if (whale.dodgeballPossessInvulnTimer > 0) return true;
    if (whale.isPlayer && ((whale.invulnTimer > 0) || (typeof cheatInvincible !== 'undefined' && cheatInvincible))) {
        return true;
    }
    return false;
}

// Helper: Execute a clean headshot kill matching collisions.js
function killWhaleWithHeadshot(victim, killer, impactSpeed = 1200, hitX, hitY, hitNodeIndex, ballVx, ballVy, preHitVx, preHitVy) {
    if (!victim || victim.isDead) return;
    if (isWhaleDodgeballProtected(victim)) return;

    if (killer && typeof killer.addKill === 'function') {
        killer.addKill();
    }
    recordDodgeballElimination(victim);
    victim.health = 0;
    victim.die();

    const hadTailBeforeCut = (victim.isHealing === 0 && !victim.hasPermanentStump);
    const killerAng = killer ? killer.angle : (victim.angle + Math.PI);
    const hasRegionHit = (typeof hitNodeIndex === 'number' && hitNodeIndex >= 0 && typeof ballVx === 'number' && typeof ballVy === 'number');
    const baseVx = (typeof preHitVx === 'number') ? preHitVx : (victim.vx || 0);
    const baseVy = (typeof preHitVy === 'number') ? preHitVy : (victim.vy || 0);

    if (typeof SeveredPart === 'function' && typeof ragdollPieces !== 'undefined') {
        const intactBody = new SeveredPart(
            victim.nodes.slice(0),
            victim.color,
            hasRegionHit
                ? { x: baseVx, y: baseVy }
                : {
                    x: baseVx + Math.cos(killerAng) * 60,
                    y: baseVy + Math.sin(killerAng) * 60
                },
            hasRegionHit ? 0 : (Math.random() - 0.5) * 4.5,
            true,
            hadTailBeforeCut,
            victim.tuskLength,
            victim.baseWidth,
            victim.isRobo,
            victim.isMothership,
            victim.aiRole,
            victim.segmentDist,
            victim.isPlayer,
            null,
            (typeof cloneVisualVariantForPart === 'function' ? cloneVisualVariantForPart(victim, true) : null),
            true,  // hasFins: TRUE
            true   // isHeadshot: TRUE
        );
        if (hasRegionHit && intactBody.nodes && intactBody.nodes.length > 0) {
            const factor = (typeof DODGEBALL_IMPULSE_FACTOR !== 'undefined') ? DODGEBALL_IMPULSE_FACTOR : 0.35;
            const kbMulti = (typeof densityKnockbackMulti !== 'undefined') ? Math.max(0.2, Math.min(2.0, densityKnockbackMulti)) : 1.0;
            const effFactor = factor * kbMulti;
            const impX = ballVx * effFactor;
            const impY = ballVy * effFactor;
            const region = _computeDodgeballRegionImpulse(victim, impX, impY, hitX, hitY, hitNodeIndex, false);
            for (let i = 0; i < intactBody.nodes.length; i++) {
                const w = (i < region.count) ? region.weights[i] : 0;
                intactBody.nodes[i].vx = baseVx + impX * w;
                intactBody.nodes[i].vy = baseVy + impY * w;
            }
            const spinSetting = (typeof ragdollSpinSetting !== 'undefined') ? ragdollSpinSetting : 1.0;
            intactBody.angularVel = region.angularDelta * spinSetting;
        }
        intactBody.isHeadshot = true;
        intactBody.hasFins = true;
        intactBody.isDodgeballCorpse = true;
        intactBody.hasPermanentDaze = true;
        intactBody.bleedTimer = 0;
        intactBody.ownerWhale = victim;
        intactBody.ownerName = victim.name;
        intactBody.ownerTagText = (typeof victim.getTagText === 'function') ? victim.getTagText() : (victim.name || '');
        intactBody.chargeMeter = victim.chargeMeter;
        intactBody.maxCharges = victim.maxCharges;
        intactBody.team = victim.team;
        intactBody.isRobo = victim.isRobo;
        intactBody.isPlayer = victim.isPlayer;
        intactBody.jerseyNumber = victim.jerseyNumber;
        intactBody.jerseyTeam = victim.jerseyTeam || victim.team;
        // XP removed in dodgeball mode (ragdolls dissolve without bursting XP orbs)
        intactBody.xpOrbCount = 0;
        ragdollPieces.push(intactBody);

        if (victim.isPlayer && typeof playerHeadRagdoll !== 'undefined') {
            playerHeadRagdoll = intactBody;
        }
    }

    if (typeof GameEvents !== 'undefined') {
        GameEvents.emit('whale:killed', { attacker: killer, victim, isHeadshot: true });
    }

    // Emit Dodgeball Hit Star Burst FX (replaces slash & blood particles in dodgeball)
    const headNode = (victim.nodes && victim.nodes[0]) ? victim.nodes[0] : victim;
    const starTarget = (typeof playerHeadRagdoll !== 'undefined' && playerHeadRagdoll && playerHeadRagdoll.ownerWhale === victim)
        ? playerHeadRagdoll
        : (typeof ragdollPieces !== 'undefined' && ragdollPieces.length > 0 && ragdollPieces[ragdollPieces.length - 1].ownerWhale === victim
            ? ragdollPieces[ragdollPieces.length - 1]
            : victim);
    const fnStars = (typeof globalThis !== 'undefined' && typeof globalThis.spawnDodgeballHitStarsFX === 'function')
        ? globalThis.spawnDodgeballHitStarsFX
        : (typeof window !== 'undefined' && typeof window.spawnDodgeballHitStarsFX === 'function'
            ? window.spawnDodgeballHitStarsFX
            : (typeof spawnDodgeballHitStarsFX === 'function' ? spawnDodgeballHitStarsFX : null));
    if (fnStars) {
        fnStars(headNode.x, headNode.y, killerAng, starTarget);
    }

    // Dodgeball whale-hit ping sound (never slice FX in dodgeball mode)
    const hitSpd = (typeof impactSpeed === 'number' && impactSpeed > 0) ? impactSpeed : 1200;
    if (typeof sfx !== 'undefined' && sfx) {
        if (typeof sfx.playDodgeballPingAt === 'function') {
            sfx.playDodgeballPingAt(headNode.x, headNode.y, 'whale', hitSpd, { isFatal: true });
        } else if (typeof sfx.playClashAt === 'function') {
            sfx.playClashAt(headNode.x, headNode.y);
        }
    }
}

/**
 * Return true when a whale is currently across the centerline on the opposing team's court half.
 */
function isWhaleInEnemyDodgeballSide(whale) {
    if (!whale || (typeof currentMode !== 'undefined' && currentMode !== 'DODGEBALL')) return false;
    const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 2200));
    const cx = arenaW / 2;
    const leftTeam = (typeof dodgeballLeftTeam !== 'undefined') ? dodgeballLeftTeam : 1;
    const myTeam = whale.jerseyTeam || whale.team || (whale.isPlayer ? 1 : 2);
    const isHomeLeft = (myTeam === leftTeam);
    return isHomeLeft ? (whale.x > cx) : (whale.x < cx);
}

/**
 * Return true when a dodgeball's position lies across the centerline on the opposing team's court half.
 */
function isBallInEnemyDodgeballSide(whale, ball) {
    if (!whale || !ball || (typeof currentMode !== 'undefined' && currentMode !== 'DODGEBALL')) return false;
    const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 2200));
    const cx = arenaW / 2;
    const leftTeam = (typeof dodgeballLeftTeam !== 'undefined') ? dodgeballLeftTeam : 1;
    const myTeam = whale.jerseyTeam || whale.team || (whale.isPlayer ? 1 : 2);
    const isHomeLeft = (myTeam === leftTeam);
    return isHomeLeft ? (ball.x > cx) : (ball.x < cx);
}

const _dbTeammateFadeState = {
    alpha: 1.0,
    startAlpha: 1.0,
    targetAlpha: 1.0,
    elapsed: 0.0,
    duration: 0.75,
    tier: 'GREEN',
    shotFadeActive: false,
    _tickedByPlayer: false
};

function _syncEntitiesTeammateAlpha(alphaVal) {
    if (typeof entities === 'undefined' || !entities) return;
    const p = (typeof player !== 'undefined' && player) ? player : null;
    const isDb = (typeof currentMode === 'undefined' || currentMode === 'DODGEBALL');
    const pTeam = (isDb && p) ? (p.jerseyTeam || p.team || 0) : 0;
    for (let i = 0; i < entities.length; i++) {
        const ent = entities[i];
        if (!ent) continue;
        if (!isDb || !p || ent === p || ent.isDead || !pTeam || (ent.jerseyTeam || ent.team || 0) !== pTeam) {
            ent.dodgeballTeammateAlpha = 1.0;
        } else {
            ent.dodgeballTeammateAlpha = alphaVal;
        }
    }
}

function _syncDodgeballsWindupAlpha(windupAlpha, stepDt, forceReset = false) {
    if (typeof dodgeballs === 'undefined' || !dodgeballs || dodgeballs.length === 0) return;
    const p = (typeof player !== 'undefined' && player) ? player : null;
    const slowThresh = (typeof DODGEBALL_WINDUP_FADE_SPEED_THRESHOLD !== 'undefined') ? DODGEBALL_WINDUP_FADE_SPEED_THRESHOLD : 220;
    const hyst = (typeof DODGEBALL_WINDUP_FADE_HYSTERESIS !== 'undefined') ? DODGEBALL_WINDUP_FADE_HYSTERESIS : 40;
    const enterSq = slowThresh * slowThresh;
    const exitSpd = slowThresh + Math.max(0, hyst);
    const exitSq = exitSpd * exitSpd;
    const dtSafe = (typeof stepDt === 'number' && stepDt > 0) ? stepDt : 0;
    const downStep = dtSafe * (0.50 / 0.75);
    const upStep = dtSafe * (0.50 / 0.50);
    const clampedTarget = Math.max(0.0, Math.min(1.0, windupAlpha));

    for (let i = 0; i < dodgeballs.length; i++) {
        const b = dodgeballs[i];
        if (!b) continue;
        if (forceReset) {
            b._windupSlowLatched = false;
            b.windupAlpha = 1.0;
            continue;
        }
        const cur = (typeof b.windupAlpha === 'number' && Number.isFinite(b.windupAlpha)) ? b.windupAlpha : 1.0;
        const isHeldOrDead = Boolean(
            b.isDead
            || b.active === false
            || b.state === 'CARRIED'
            || (p && (b === p.heldDodgeball || b.carrier === p))
        );

        let target = 1.0;
        if (isHeldOrDead) {
            b._windupSlowLatched = false;
            target = 1.0;
        } else {
            const vx = b.vx || 0;
            const vy = b.vy || 0;
            const spdSq = vx * vx + vy * vy;
            const isStat = (typeof b.isStationary === 'boolean') ? b.isStationary : (spdSq <= enterSq);
            if (b._windupSlowLatched) {
                if (!isStat && spdSq > exitSq) b._windupSlowLatched = false;
            } else if (isStat || spdSq <= enterSq) {
                b._windupSlowLatched = true;
            }
            target = b._windupSlowLatched ? clampedTarget : 1.0;
        }

        if (dtSafe <= 0) {
            if (Math.abs(cur - target) <= 0.0001) b.windupAlpha = target;
            else b.windupAlpha = cur;
        } else if (cur < target) {
            b.windupAlpha = Math.min(target, cur + upStep);
        } else if (cur > target) {
            b.windupAlpha = Math.max(target, cur - downStep);
        } else {
            b.windupAlpha = target;
        }
    }
}

function getDodgeballTeammateAlpha() {
    return _dbTeammateFadeState.alpha;
}

function resetDodgeballTeammateOpacity() {
    const s = _dbTeammateFadeState;
    s.alpha = 1.0;
    s.startAlpha = 1.0;
    s.targetAlpha = 1.0;
    s.elapsed = 0.0;
    s.duration = 0.75;
    s.tier = 'GREEN';
    s.shotFadeActive = false;
    s._tickedByPlayer = false;
    _syncEntitiesTeammateAlpha(1.0);
    _syncDodgeballsWindupAlpha(1.0, 0, true);
}

function onPlayerDodgeballShot() {
    const s = _dbTeammateFadeState;
    s.shotFadeActive = true;
    s.tier = 'GREEN';
    if (s.alpha < 0.9999) {
        s.startAlpha = s.alpha;
        s.targetAlpha = 1.0;
        s.elapsed = 0.0;
        s.duration = 0.5;
    } else {
        s.alpha = 1.0;
        s.startAlpha = 1.0;
        s.targetAlpha = 1.0;
        s.elapsed = 0.0;
        s.duration = 0.5;
    }
    _syncEntitiesTeammateAlpha(s.alpha);
    _syncDodgeballsWindupAlpha(s.alpha, 0, false);
}

/**
 * Update teammate & slow/stationary dodgeball opacity driven by the player's held dodgeball charge tier:
 * - Yellow (> 0.50 .. 0.80): 30% transparent (0.70 alpha), fading in within 0.75s
 * - Red (> 0.80): 50% transparent (0.50 alpha), fading in within 0.75s
 * - Dropping back down, shooting, canceling, or ball speeding past threshold: fades back to 1.0 opaque (0.5s)
 */
function updateDodgeballTeammateOpacity(dt, fromPlayerUpdate = false) {
    const s = _dbTeammateFadeState;
    if (fromPlayerUpdate) {
        s._tickedByPlayer = true;
    } else if (s._tickedByPlayer) {
        s._tickedByPlayer = false;
        return s.alpha;
    }

    const isDb = (typeof currentMode === 'undefined' || currentMode === 'DODGEBALL');
    const p = (typeof player !== 'undefined' && player) ? player : null;
    const held = (p && !p.isDead && p.heldDodgeball && !p.heldDodgeball.isDead && p.heldDodgeball.state === 'CARRIED')
        ? p.heldDodgeball
        : null;
    if (!p || (!isDb && !held && s.alpha >= 0.9999)) {
        resetDodgeballTeammateOpacity();
        return 1.0;
    }

    let curTier = 'GREEN';
    let desiredAlpha = 1.0;
    if (held) {
        const charge = Math.max(0, Math.min(1.0, held.spinCharge || 0));
        if (charge > 0.80) {
            curTier = 'RED';
            desiredAlpha = 0.50;
        } else if (charge > 0.50) {
            curTier = 'YELLOW';
            desiredAlpha = 0.70;
        }
        s.shotFadeActive = false;
    }

    if (curTier !== s.tier || Math.abs(desiredAlpha - s.targetAlpha) > 0.0001) {
        s.startAlpha = s.alpha;
        s.targetAlpha = desiredAlpha;
        s.elapsed = 0.0;
        s.duration = (desiredAlpha < s.startAlpha) ? 0.75 : 0.5;
        s.tier = curTier;
    }

    const stepDt = (typeof dt === 'number' && dt > 0) ? dt : 0;
    if (stepDt > 0 && Math.abs(s.alpha - s.targetAlpha) > 0.0001) {
        s.elapsed = Math.min(s.duration, s.elapsed + stepDt);
        const u = s.duration > 0 ? (s.elapsed / s.duration) : 1.0;
        s.alpha = s.startAlpha + (s.targetAlpha - s.startAlpha) * u;
        if (u >= 1.0 - 1e-6) {
            s.alpha = s.targetAlpha;
            s.shotFadeActive = false;
        }
    } else if (Math.abs(s.alpha - s.targetAlpha) <= 0.0001) {
        s.alpha = s.targetAlpha;
        s.shotFadeActive = false;
    }

    _syncEntitiesTeammateAlpha(isDb ? s.alpha : 1.0);
    _syncDodgeballsWindupAlpha(s.alpha, stepDt, false);
    return isDb ? s.alpha : 1.0;
}

