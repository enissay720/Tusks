// ============================================================================
// SQUID UTILITY AI MODULE (js/ai/aiSquid.js)
// Lightweight zero-allocation Utility AI for autonomous squids:
// - Staggered 0.25s-0.40s decision cadence with +0.12 active-action inertia
// - Normalized [0.0, 1.0] action scoring:
//   PATROL, HUNT_AMBUSH, FLEE_BOOST, HIDE_OBSTACLE, INK_ESCAPE
// - Geometric cover pathfinding & shadow-side obstacle clinging
// - Strategic post-orientation ink screen deployment
// ============================================================================

(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        const mod = factory();
        root.AISquid = mod;
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const ACTIONS = {
        PATROL: 'PATROL',
        HUNT_AMBUSH: 'HUNT_AMBUSH',
        COLLECT_XP: 'COLLECT_XP',
        FLEE_BOOST: 'FLEE_BOOST',
        HIDE_OBSTACLE: 'HIDE_OBSTACLE',
        INK_ESCAPE: 'INK_ESCAPE'
    };

    const INERTIA_BONUS = 0.12;
    const PATROL_BASELINE = 0.20;
    const MIN_INK_FOR_SCREEN = 0.35;
    // Whale sightline reduced by 20% (760 * 0.8 = 608)
    const WHALE_SIGHTLINE_DIST = 760 * 0.8;
    const WHALE_THREAT_NEAR = 160 * 0.8;
    const WHALE_THREAT_SPAN = 520 * 0.8;
    // Max cloud travel distance ~ 604.8 / 2.85 ~= 212px at 1x scale; 1.1x ~ 235px + whale reach
    const MAX_INK_EFFECTIVE_RANGE = 235;

    const _normAngle = (a) => (typeof normalizeAngle === 'function')
        ? normalizeAngle(a)
        : Math.atan2(Math.sin(a), Math.cos(a));

    const _rayHitCircle = (ox, oy, dx, dy, cx, cy, r) => {
        if (typeof rayIntersectCircle === 'function') {
            return rayIntersectCircle(ox, oy, dx, dy, cx, cy, r);
        }
        const fx = ox - cx;
        const fy = oy - cy;
        const b = 2 * (fx * dx + fy * dy);
        const c = (fx * fx + fy * fy) - r * r;
        const disc = b * b - 4 * c;
        if (disc < 0) return Infinity;
        const s = Math.sqrt(disc);
        const t1 = (-b - s) * 0.5;
        const t2 = (-b + s) * 0.5;
        if (t1 >= 0) return t1;
        if (t2 >= 0) return t2;
        return Infinity;
    };

    function _getObstacleRadius(obs) {
        if (!obs) return 45;
        if (typeof obs.radius === 'number' && obs.radius > 0) return obs.radius;
        const w = obs.width || 0;
        const h = obs.height || 0;
        return Math.max(24, Math.max(w, h) * 0.48);
    }

    function _getObstacleList(x, y, radius, explicitObstacles) {
        if (explicitObstacles && explicitObstacles.length > 0) return explicitObstacles;
        if (typeof getNearbyObstacles === 'function') return getNearbyObstacles(x, y, radius);
        if (typeof obstacles !== 'undefined' && obstacles) return obstacles;
        return null;
    }

    function _getEntityList(x, y, radius, explicitEntities) {
        if (explicitEntities && explicitEntities.length > 0) return explicitEntities;
        // Read live `entities` directly so threat detection never sees a stale or empty spatial index
        if (typeof entities !== 'undefined' && entities) return entities;
        if (typeof getNearbyEntities === 'function') return getNearbyEntities(x, y, radius);
        return null;
    }

    /**
     * Initializes flat scalar AI state fields directly on the squid instance (zero allocations per frame).
     */
    function ensureState(squid) {
        if (!squid) return;
        if (squid.aiState === undefined) squid.aiState = ACTIONS.PATROL;
        if (typeof squid.aiTargetX !== 'number') squid.aiTargetX = squid.x || 0;
        if (typeof squid.aiTargetY !== 'number') squid.aiTargetY = squid.y || 0;
        if (squid.aiTarget === undefined) squid.aiTarget = null;
        if (squid.aiCoverObstacle === undefined) squid.aiCoverObstacle = null;
        if (typeof squid.aiDecisionTimer !== 'number') squid.aiDecisionTimer = Math.random() * 0.32;
        if (typeof squid.aiPatrolAngle !== 'number') squid.aiPatrolAngle = squid.angle || 0;
        if (typeof squid.aiPatrolTimer !== 'number') squid.aiPatrolTimer = 0;
        if (typeof squid.aiInkBurstTimer !== 'number') squid.aiInkBurstTimer = 0;
        if (typeof squid.aiInkBurstDuration !== 'number') squid.aiInkBurstDuration = 0.70;
        if (typeof squid.aiInkCooldown !== 'number') squid.aiInkCooldown = 0;
        if (typeof squid.aiBoostTimer !== 'number') squid.aiBoostTimer = 0;
        if (typeof squid.aiHuntDashCooldown !== 'number') squid.aiHuntDashCooldown = 0;
        if (typeof squid.aiMoveAngle !== 'number') squid.aiMoveAngle = squid.angle || 0;
        if (typeof squid.aiScorePatrol !== 'number') squid.aiScorePatrol = PATROL_BASELINE;
        if (typeof squid.aiScoreHunt !== 'number') squid.aiScoreHunt = 0;
        if (typeof squid.aiScoreXp !== 'number') squid.aiScoreXp = 0;
        if (typeof squid.aiScoreFlee !== 'number') squid.aiScoreFlee = 0;
        if (typeof squid.aiScoreHide !== 'number') squid.aiScoreHide = 0;
        if (typeof squid.aiScoreInk !== 'number') squid.aiScoreInk = 0;
        if (typeof squid._aiInkSprayedThisBurst !== 'boolean') squid._aiInkSprayedThisBurst = false;
        if (typeof squid._aiObsAvoidSide !== 'number') squid._aiObsAvoidSide = 1;
    }

    /**
     * Computes shadow-side cover coordinates behind `obs` relative to `threatX, threatY`.
     * Stores result into `squid.aiCoverX` / `squid.aiCoverY` (zero-alloc scalar output).
     */
    function computeCoverPoint(squid, obs, threatX, threatY) {
        const sc = squid.scale || 1.0;
        const obsR = _getObstacleRadius(obs);
        const sqR = squid.radius || (16 * sc);
        let ux = obs.x - threatX;
        let uy = obs.y - threatY;
        const len = Math.sqrt(ux * ux + uy * uy);
        if (len > 0.001) {
            ux /= len;
            uy /= len;
        } else {
            ux = Math.cos(squid.angle || 0);
            uy = Math.sin(squid.angle || 0);
        }
        const offset = obsR + sqR + 10 * sc;
        squid._aiCoverX = obs.x + ux * offset;
        squid._aiCoverY = obs.y + uy * offset;
        return offset;
    }

    /**
     * Applies smooth tangential obstacle steering so squids slip past SeaObstacles cleanly.
     * Skips `ignoredObstacle` (used during HIDE_OBSTACLE so squid can hug its cover rock).
     */
    function steerAroundObstacles(squid, desiredAngle, obsList, ignoredObstacle, arenaBound) {
        const bx = squid.x;
        const by = squid.y;
        const sc = squid.scale || 1.0;
        const sqR = squid.radius || (16 * sc);
        let dirX = Math.cos(desiredAngle);
        let dirY = Math.sin(desiredAngle);

        // Arena wall safety bias
        const maxArena = (typeof arenaBound === 'number' && arenaBound > 0)
            ? arenaBound
            : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400);
        const margin = 240;
        let avoidX = 0;
        let avoidY = 0;
        if (bx < margin) avoidX += ((margin - bx) / margin) * 1.4;
        else if (bx > maxArena - margin) avoidX -= ((bx - (maxArena - margin)) / margin) * 1.4;
        if (by < margin) avoidY += ((margin - by) / margin) * 1.4;
        else if (by > maxArena - margin) avoidY -= ((by - (maxArena - margin)) / margin) * 1.4;

        if (obsList && obsList.length > 0) {
            const lookDist = 115 * sc;
            for (let i = 0; i < obsList.length; i++) {
                const obs = obsList[i];
                if (!obs || obs === ignoredObstacle || obs.isDead) continue;
                const obsR = _getObstacleRadius(obs);
                const safeR = obsR + sqR + 34 * sc;
                const dx = bx - obs.x;
                if (dx > safeR + lookDist || dx < -(safeR + lookDist)) continue;
                const dy = by - obs.y;
                if (dy > safeR + lookDist || dy < -(safeR + lookDist)) continue;

                const dSq = dx * dx + dy * dy;
                if (dSq < safeR * safeR && dSq > 0.001) {
                    const d = Math.sqrt(dSq);
                    const invD = 1.0 / d;
                    const nx = dx * invD;
                    const ny = dy * invD;
                    const push = (safeR - d) / safeR;
                    // Tangential slip + gentle radial push
                    const cross = dirX * ny - dirY * nx;
                    const side = (cross >= 0) ? 1 : -1;
                    avoidX += (nx * 0.75 - ny * side * 0.95) * push * 1.8;
                    avoidY += (ny * 0.75 + nx * side * 0.95) * push * 1.8;
                } else {
                    const hitT = _rayHitCircle(bx, by, dirX, dirY, obs.x, obs.y, obsR + sqR + 18 * sc);
                    if (hitT < lookDist) {
                        const tx = bx + dirX * hitT - obs.x;
                        const ty = by + dirY * hitT - obs.y;
                        const tLen = Math.sqrt(tx * tx + ty * ty) || 1;
                        const nx = tx / tLen;
                        const ny = ty / tLen;
                        const cross = dirX * (obs.y - by) - dirY * (obs.x - bx);
                        const side = (cross >= 0) ? -1 : 1;
                        const urgency = 1.0 - (hitT / lookDist);
                        avoidX += (-dirY * side * 1.2 + nx * 0.45) * urgency * 1.35;
                        avoidY += (dirX * side * 1.2 + ny * 0.45) * urgency * 1.35;
                    }
                }
            }
        }

        if (avoidX !== 0 || avoidY !== 0) {
            return Math.atan2(dirY + avoidY, dirX + avoidX);
        }
        return desiredAngle;
    }

    /**
     * Evaluates sensory inputs and updates Utility AI scores + active action commitment.
     */
    function evaluateUtility(squid, arenaBound, opts) {
        ensureState(squid);
        const sc = squid.scale || 1.0;
        const bx = squid.x;
        const by = squid.y;
        const maxArena = (typeof arenaBound === 'number' && arenaBound > 0)
            ? arenaBound
            : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400);

        const candEntities = _getEntityList(bx, by, WHALE_SIGHTLINE_DIST, opts && opts.candidateEntities);
        const candObstacles = _getObstacleList(bx, by, 620, opts && opts.obstacles);

        // 1. Scan closest Whale threat
        let threat = null;
        let threatDistSq = WHALE_SIGHTLINE_DIST * WHALE_SIGHTLINE_DIST;
        if (candEntities && candEntities.length > 0) {
            for (let i = 0; i < candEntities.length; i++) {
                const other = candEntities[i];
                if (!other || other === squid || other.isDead || other.isSquid) continue;
                if (other.isPlayer && typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled) continue;
                if (squid.team !== 0 && squid.team === other.team) continue;
                const dx = other.x - bx;
                if (dx > WHALE_SIGHTLINE_DIST || dx < -WHALE_SIGHTLINE_DIST) continue;
                const dy = other.y - by;
                if (dy > WHALE_SIGHTLINE_DIST || dy < -WHALE_SIGHTLINE_DIST) continue;
                const d2 = dx * dx + dy * dy;
                if (d2 < threatDistSq) {
                    threatDistSq = d2;
                    threat = other;
                }
            }
        }

        const threatDist = threat ? Math.sqrt(threatDistSq) : Infinity;
        let whaleThreat = 0;
        let pursuitFactor = 0;
        let whaleUrgency = 0;
        let leadDistanceFactor = 0;
        let fleeRelevance = 0;
        let inkRelevance = 0;

        if (threat) {
            whaleThreat = Math.max(0, Math.min(1.0, 1.0 - (threatDist - WHALE_THREAT_NEAR) / WHALE_THREAT_SPAN));
            const toSquidX = (bx - threat.x) / Math.max(1, threatDist);
            const toSquidY = (by - threat.y) / Math.max(1, threatDist);
            const wAngle = (typeof threat.angle === 'number') ? threat.angle : 0;
            const facingDot = Math.cos(wAngle) * toSquidX + Math.sin(wAngle) * toSquidY;
            const isCharging = Boolean(threat.isDashing || threat.isBoosting || (threat.dashWindupTimer || 0) > 0);
            if (isCharging && facingDot > 0.25) {
                pursuitFactor = 1.0;
            } else if (facingDot > 0.45) {
                pursuitFactor = 0.72 + 0.28 * ((facingDot - 0.45) / 0.55);
            } else if (threatDist < 260) {
                pursuitFactor = 0.78;
            } else {
                pursuitFactor = 0.28;
            }
            // Scale urgency, flee, and ink desire by whether the whale is actually approaching/pursuing
            fleeRelevance = 0.45 + 0.55 * pursuitFactor;
            inkRelevance = 0.35 + 0.65 * pursuitFactor;
            whaleUrgency = Math.max(0, Math.min(1.0, whaleThreat * (0.18 + 0.82 * pursuitFactor)));
            // Keep FLEE_BOOST viable even at close range (< 220px) so startled squids still boost away when approached
            leadDistanceFactor = Math.max(0.65, Math.min(1.0, 0.65 + 0.35 * ((threatDist - 150) / 260)));
        }

        // 2. Scan closest Prey (fish or crab)
        let bestPrey = null;
        let bestPreyDistSq = (640 * sc) * (640 * sc);
        const fishEnabled = (typeof faunaEnabled === 'undefined' || faunaEnabled) && (typeof faunaFishEnabled === 'undefined' || faunaFishEnabled);
        const crabsEnabled = (typeof faunaEnabled === 'undefined' || faunaEnabled) && (typeof faunaCrabsEnabled === 'undefined' || faunaCrabsEnabled);
        const scanPreyR = 640 * sc;

        if (fishEnabled && typeof envFish !== 'undefined' && envFish && envFish.length > 0) {
            for (let i = 0; i < envFish.length; i++) {
                const f = envFish[i];
                if (!f || f.isDead || (f._grabbedBySquid && f._grabbedBySquid !== squid)) continue;
                const fx = (f.spine && f.spine[0]) ? f.spine[0].x : f.x;
                const fy = (f.spine && f.spine[0]) ? f.spine[0].y : f.y;
                if (fx < 0 || fx > maxArena || fy < 0 || fy > maxArena) continue;
                const dx = fx - bx;
                if (dx > scanPreyR || dx < -scanPreyR) continue;
                const dy = fy - by;
                if (dy > scanPreyR || dy < -scanPreyR) continue;
                const d2 = dx * dx + dy * dy;
                if (d2 < bestPreyDistSq) {
                    bestPreyDistSq = d2;
                    bestPrey = f;
                }
            }
        }
        if (crabsEnabled && typeof envCrabs !== 'undefined' && envCrabs && envCrabs.length > 0) {
            for (let i = 0; i < envCrabs.length; i++) {
                const c = envCrabs[i];
                if (!c || c.isDead || (c._grabbedBySquid && c._grabbedBySquid !== squid)) continue;
                if (c.x < 0 || c.x > maxArena || c.y < 0 || c.y > maxArena) continue;
                const dx = c.x - bx;
                if (dx > scanPreyR || dx < -scanPreyR) continue;
                const dy = c.y - by;
                if (dy > scanPreyR || dy < -scanPreyR) continue;
                const d2 = dx * dx + dy * dy;
                if (d2 < bestPreyDistSq) {
                    bestPreyDistSq = d2;
                    bestPrey = c;
                }
            }
        }

        const preyDist = bestPrey ? Math.sqrt(bestPreyDistSq) : Infinity;
        const preyProximity = bestPrey ? Math.max(0.25, Math.min(1.0, 1.0 - (preyDist / (700 * sc)))) : 0;
        const hasIntactArm = (typeof squid._hasIntactArm === 'function' && squid._hasIntactArm()) ? 1.0 : 0.0;

        // 2b. Scan closest XP orb (so squids scoop up dropped orbs & orbs from prey they eat)
        let bestOrb = null;
        const scanXpR = 680 * sc;
        let bestOrbDistSq = scanXpR * scanXpR;
        if (typeof xpOrbs !== 'undefined' && xpOrbs && xpOrbs.length > 0) {
            for (let i = 0; i < xpOrbs.length; i++) {
                const orb = xpOrbs[i];
                if (!orb || orb.life <= 0) continue;
                const ox = orb.x;
                const oy = orb.y;
                if (ox < 0 || ox > maxArena || oy < 0 || oy > maxArena) continue;
                const dx = ox - bx;
                if (dx > scanXpR || dx < -scanXpR) continue;
                const dy = oy - by;
                if (dy > scanXpR || dy < -scanXpR) continue;
                const d2 = dx * dx + dy * dy;
                if (d2 < bestOrbDistSq) {
                    bestOrbDistSq = d2;
                    bestOrb = orb;
                }
            }
        }
        const orbDist = bestOrb ? Math.sqrt(bestOrbDistSq) : Infinity;
        const xpProximity = bestOrb ? Math.max(0.25, Math.min(1.0, 1.0 - (orbDist / (740 * sc)))) : 0;

        // 3. Scan nearest Cover Obstacle
        let bestObs = null;
        let bestObsScoreDist = Infinity;
        const refThreatX = threat ? threat.x : (bx - Math.cos(squid.angle || 0) * 200);
        const refThreatY = threat ? threat.y : (by - Math.sin(squid.angle || 0) * 200);
        if (candObstacles && candObstacles.length > 0) {
            for (let i = 0; i < candObstacles.length; i++) {
                const obs = candObstacles[i];
                if (!obs || obs.isDead) continue;
                const dx = obs.x - bx;
                if (dx > 620 || dx < -620) continue;
                const dy = obs.y - by;
                if (dy > 620 || dy < -620) continue;
                const d2 = dx * dx + dy * dy;
                if (d2 > 620 * 620) continue;
                computeCoverPoint(squid, obs, refThreatX, refThreatY);
                const dCover = Math.sqrt((squid._aiCoverX - bx) * (squid._aiCoverX - bx) + (squid._aiCoverY - by) * (squid._aiCoverY - by));
                if (dCover < bestObsScoreDist) {
                    bestObsScoreDist = dCover;
                    bestObs = obs;
                }
            }
        }

        const coverAvailability = bestObs ? Math.max(0.20, Math.min(1.0, 1.0 - (bestObsScoreDist / 620))) : 0;

        // 4. Boost & Ink readiness
        const maxFuel = (typeof squid.maxFuel === 'number' && squid.maxFuel > 0) ? squid.maxFuel : 112;
        const fuel = (typeof squid.fuel === 'number') ? squid.fuel : maxFuel;
        const hasBoostCharge = (!squid.isBoostLocked && fuel >= maxFuel * (squid.boostResumeRatio || 0.35))
            ? Math.max(0.35, Math.min(1.0, fuel / maxFuel))
            : 0;

        const prevAction = squid.aiState || ACTIONS.PATROL;
        const maxInk = (typeof squid.maxInk === 'number' && squid.maxInk > 0) ? squid.maxInk : 0.70;
        const curInk = (typeof squid.ink === 'number') ? squid.ink : maxInk;
        const idealInkRange = (MAX_INK_EFFECTIVE_RANGE + 45) * sc;
        const inkRangeLimit = (MAX_INK_EFFECTIVE_RANGE * 1.45) * sc + 65;
        const isNotActivelyBoosting = (!squid.isBoosting && !squid.isReorienting);
        const inkReady = (
            squid.inkSacIntact !== false &&
            curInk >= MIN_INK_FOR_SCREEN &&
            (squid.aiInkCooldown || 0) <= 0 &&
            (isNotActivelyBoosting || prevAction === ACTIONS.INK_ESCAPE)
        );
        const inInkRange = (threat && threatDist <= inkRangeLimit && inkReady)
            ? ((threatDist <= idealInkRange)
                ? 1.0
                : Math.max(0.45, Math.min(1.0, 1.0 - (threatDist - idealInkRange) / Math.max(60, inkRangeLimit - idealInkRange))))
            : 0;
        const hasInk = inkReady ? Math.max(0.75, Math.min(1.0, 0.65 + 0.35 * (curInk / maxInk))) : 0;

        // 5. Compute [0.0, 1.0] action utilities
        const inkDone = (prevAction === ACTIONS.INK_ESCAPE && (squid._aiInkSprayedThisBurst && squid.aiInkBurstTimer <= 0));
        const inkActiveCommit = (prevAction === ACTIONS.INK_ESCAPE && !inkDone && inkReady && threat && threatDist <= inkRangeLimit + 80);

        const isThreatChargingClose = Boolean(
            threat &&
            (threat.isDashing || threat.isBoosting || (threat.dashWindupTimer || 0) > 0) &&
            threatDist < 420 &&
            pursuitFactor >= 0.99
        );
        const safeStrikeBonus = (bestPrey && hasIntactArm > 0 && threatDist > 260 && !isThreatChargingClose && preyDist < 240 * sc)
            ? Math.max(0, Math.min(0.18, (1.0 - preyDist / (240 * sc)) * 0.18))
            : 0;
        const safeXpBonus = (bestOrb && threatDist > 240 && !isThreatChargingClose && orbDist < 280 * sc)
            ? Math.max(0, Math.min(0.22, (1.0 - orbDist / (280 * sc)) * 0.22))
            : 0;

        const sPatrol = PATROL_BASELINE;
        const sHunt = bestPrey ? Math.max(0, Math.min(1.0, (preyProximity * (1.0 - whaleUrgency) + safeStrikeBonus) * hasIntactArm)) : 0;
        const sCollectXp = bestOrb ? Math.max(0, Math.min(1.0, Math.min(1.0, xpProximity + 0.12) * (1.0 - whaleUrgency) + safeXpBonus)) : 0;
        const sFlee = threat ? Math.max(0, Math.min(1.0, whaleThreat * leadDistanceFactor * hasBoostCharge * fleeRelevance)) : 0;
        const canHide = !((squid.hideCooldown || 0) > 0);
        const sHide = (threat && canHide) ? Math.max(0, Math.min(1.0, whaleThreat * pursuitFactor * coverAvailability)) : 0;
        const sInk = (threat && !inkDone) ? Math.max(0, Math.min(1.0, whaleThreat * inInkRange * hasInk * inkRelevance)) : 0;

        squid.aiScorePatrol = sPatrol;
        squid.aiScoreHunt = sHunt;
        squid.aiScoreXp = sCollectXp;
        squid.aiScoreFlee = sFlee;
        squid.aiScoreHide = sHide;
        squid.aiScoreInk = sInk;

        const ePatrol = sPatrol + (prevAction === ACTIONS.PATROL ? INERTIA_BONUS : 0);
        const eHunt = sHunt + (prevAction === ACTIONS.HUNT_AMBUSH ? INERTIA_BONUS : 0);
        const eXp = sCollectXp + (prevAction === ACTIONS.COLLECT_XP ? INERTIA_BONUS : 0);
        const eFlee = sFlee + (prevAction === ACTIONS.FLEE_BOOST ? (squid.isReorienting ? 0.30 : INERTIA_BONUS) : 0);
        const eHide = sHide + (prevAction === ACTIONS.HIDE_OBSTACLE ? INERTIA_BONUS : 0);
        const eInk = sInk + (inkActiveCommit ? 0.32 : 0);

        let chosen = ACTIONS.PATROL;
        let bestScore = ePatrol;

        if (squid.isHiding && squid.isHideSettled && squid.hideTarget && !squid.hideTarget.isDead) {
            chosen = ACTIONS.HIDE_OBSTACLE;
        } else {
            if (eHunt > bestScore) { bestScore = eHunt; chosen = ACTIONS.HUNT_AMBUSH; }
            if (eXp > bestScore) { bestScore = eXp; chosen = ACTIONS.COLLECT_XP; }
            if (eFlee > bestScore) { bestScore = eFlee; chosen = ACTIONS.FLEE_BOOST; }
            if (eHide > bestScore) { bestScore = eHide; chosen = ACTIONS.HIDE_OBSTACLE; }
            if (eInk > bestScore) { bestScore = eInk; chosen = ACTIONS.INK_ESCAPE; }
        }

        const changed = (chosen !== prevAction);
        squid.aiState = chosen;

        if (chosen === ACTIONS.HUNT_AMBUSH && bestPrey) {
            squid.aiTarget = bestPrey;
            squid.aiTargetX = (bestPrey.spine && bestPrey.spine[0]) ? bestPrey.spine[0].x : bestPrey.x;
            squid.aiTargetY = (bestPrey.spine && bestPrey.spine[0]) ? bestPrey.spine[0].y : bestPrey.y;
            squid.aiCoverObstacle = bestObs;
        } else if (chosen === ACTIONS.COLLECT_XP && bestOrb) {
            squid.aiTarget = bestOrb;
            squid.aiTargetX = bestOrb.x;
            squid.aiTargetY = bestOrb.y;
            squid.aiCoverObstacle = bestObs;
        } else if (chosen === ACTIONS.HIDE_OBSTACLE) {
            squid.aiTarget = threat;
            squid.aiCoverObstacle = bestObs;
            if (threat) {
                squid.aiTargetX = threat.x;
                squid.aiTargetY = threat.y;
            }
        } else if (chosen === ACTIONS.FLEE_BOOST || chosen === ACTIONS.INK_ESCAPE) {
            squid.aiTarget = threat;
            squid.aiCoverObstacle = bestObs;
            if (threat) {
                squid.aiTargetX = threat.x;
                squid.aiTargetY = threat.y;
            }
            if (changed && chosen === ACTIONS.INK_ESCAPE) {
                squid.aiInkBurstDuration = 0.5 + Math.random() * 0.4; // 0.5s - 0.9s burst
                squid.aiInkBurstTimer = squid.aiInkBurstDuration;
                squid._aiInkSprayedThisBurst = false;
            }
        } else {
            squid.aiTarget = null;
            squid.aiCoverObstacle = bestObs;
        }

        return chosen;
    }

    /**
     * Per-frame steering & action execution for autonomous AI squids.
     */
    function update(squid, dt, arenaBound, activeObstacles, opts) {
        if (!squid || squid.isDead || squid.isPlayer || !squid.hasAI) return;
        const stepDt = (dt > 0 && dt < 0.2) ? dt : 0.016;
        ensureState(squid);

        const maxArena = (typeof arenaBound === 'number' && arenaBound > 0)
            ? arenaBound
            : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400);
        const sc = squid.scale || 1.0;

        if (squid.aiInkCooldown > 0) {
            squid.aiInkCooldown = Math.max(0, squid.aiInkCooldown - stepDt);
        }
        if (squid.aiHuntDashCooldown > 0) {
            squid.aiHuntDashCooldown = Math.max(0, squid.aiHuntDashCooldown - stepDt);
        }

        // Check if current action needs immediate re-scoring (player turned invisible, finished ink burst, or target vanished)
        let forceRescore = false;
        if (squid.aiTarget && squid.aiTarget.isPlayer && typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled) {
            squid.aiTarget = null;
            squid.wantsInk = false;
            squid.wantsBoost = false;
            squid.aiBoostTimer = 0;
            forceRescore = true;
        }
        if (squid.aiState === ACTIONS.INK_ESCAPE) {
            if (squid.inkState === 'SPRAYING') {
                squid._aiInkSprayedThisBurst = true;
                squid.aiInkBurstTimer = Math.max(0, squid.aiInkBurstTimer - stepDt);
            }
            const outOfInk = (squid.ink < 0.10);
            if ((squid._aiInkSprayedThisBurst && squid.aiInkBurstTimer <= 0) || outOfInk) {
                squid.wantsInk = false;
                squid.aiInkCooldown = 2.6;
                forceRescore = true;
            }
        } else if (squid.aiState === ACTIONS.HUNT_AMBUSH) {
            const t = squid.aiTarget;
            if (!t || t.isDead || (t._grabbedBySquid && t._grabbedBySquid !== squid)) {
                forceRescore = true;
            }
        } else if (squid.aiState === ACTIONS.COLLECT_XP) {
            const orb = squid.aiTarget;
            if (!orb || orb.life <= 0) {
                forceRescore = true;
            }
        } else if ((squid.aiState === ACTIONS.FLEE_BOOST || squid.aiState === ACTIONS.HIDE_OBSTACLE) && (!squid.aiTarget || squid.aiTarget.isDead)) {
            forceRescore = true;
        }

        squid.aiDecisionTimer -= stepDt;
        if (forceRescore || squid.aiDecisionTimer <= 0) {
            squid.aiDecisionTimer = 0.25 + Math.random() * 0.15;
            evaluateUtility(squid, maxArena, opts);
        }

        const obsList = _getObstacleList(squid.x, squid.y, 420, activeObstacles || (opts && opts.obstacles));
        const action = squid.aiState;

        if (action === ACTIONS.PATROL) {
            if (squid.isHiding && typeof squid.exitHideState === 'function') squid.exitHideState();
            squid.wantsInk = false;
            squid.wantsBoost = false;
            squid.aiBoostTimer = 0;

            squid.aiPatrolTimer -= stepDt;
            const dToWp = Math.sqrt((squid.aiTargetX - squid.x) * (squid.aiTargetX - squid.x) + (squid.aiTargetY - squid.y) * (squid.aiTargetY - squid.y));
            if (squid.aiPatrolTimer <= 0 || dToWp < 90) {
                squid.aiPatrolTimer = 2.0 + Math.random() * 2.2;
                const center = maxArena * 0.5;
                // Bias away from dead center when patrolling; hug nearby obstacle edge if available
                if (squid.aiCoverObstacle && Math.random() < 0.45) {
                    const obs = squid.aiCoverObstacle;
                    const orbitAng = Math.atan2(squid.y - obs.y, squid.x - obs.x) + (Math.random() < 0.5 ? 1.1 : -1.1);
                    const orbitR = _getObstacleRadius(obs) + (squid.radius || 16) + 55 * sc;
                    squid.aiTargetX = Math.max(260, Math.min(maxArena - 260, obs.x + Math.cos(orbitAng) * orbitR));
                    squid.aiTargetY = Math.max(260, Math.min(maxArena - 260, obs.y + Math.sin(orbitAng) * orbitR));
                } else {
                    const awayCenter = Math.atan2(squid.y - center, squid.x - center);
                    const distCenter = Math.sqrt((squid.x - center) * (squid.x - center) + (squid.y - center) * (squid.y - center));
                    const baseAng = (distCenter < maxArena * 0.18)
                        ? awayCenter + (Math.random() - 0.5) * 1.2
                        : (squid.aiPatrolAngle + (Math.random() - 0.5) * 1.6);
                    squid.aiPatrolAngle = _normAngle(baseAng);
                    const stepDist = 280 + Math.random() * 240;
                    squid.aiTargetX = Math.max(280, Math.min(maxArena - 280, squid.x + Math.cos(squid.aiPatrolAngle) * stepDist));
                    squid.aiTargetY = Math.max(280, Math.min(maxArena - 280, squid.y + Math.sin(squid.aiPatrolAngle) * stepDist));
                }
            }

            const rawAng = Math.atan2(squid.aiTargetY - squid.y, squid.aiTargetX - squid.x);
            const steered = steerAroundObstacles(squid, rawAng, obsList, null, maxArena);
            squid.aiMoveAngle = steered;
            squid.targetAngle = steered;
            return;
        }

        if (action === ACTIONS.HUNT_AMBUSH) {
            if (squid.isHiding && typeof squid.exitHideState === 'function') squid.exitHideState();
            squid.wantsInk = false;

            const prey = squid.aiTarget;
            if (!prey || prey.isDead) {
                squid.wantsBoost = false;
                squid.aiBoostTimer = 0;
                return;
            }
            const px = (prey.spine && prey.spine[0]) ? prey.spine[0].x : prey.x;
            const py = (prey.spine && prey.spine[0]) ? prey.spine[0].y : prey.y;
            squid.aiTargetX = px;
            squid.aiTargetY = py;

            const dxP = px - squid.x;
            const dyP = py - squid.y;
            const dPrey = Math.sqrt(dxP * dxP + dyP * dyP);
            const directAng = Math.atan2(dyP, dxP);
            let aimAng = directAng;
            let losBlocked = false;

            // Check if a SeaObstacle sits between squid and prey -> route via flank cover edge first
            if (obsList && obsList.length > 0 && dPrey > 40) {
                const ux = dxP / dPrey;
                const uy = dyP / dPrey;
                let closestHitT = dPrey;
                let blockingObs = null;
                for (let i = 0; i < obsList.length; i++) {
                    const obs = obsList[i];
                    if (!obs || obs.isDead) continue;
                    const obsR = _getObstacleRadius(obs);
                    const hitT = _rayHitCircle(squid.x, squid.y, ux, uy, obs.x, obs.y, obsR + (squid.radius || 16) + 12 * sc);
                    if (hitT < closestHitT) {
                        closestHitT = hitT;
                        blockingObs = obs;
                    }
                }
                if (blockingObs) {
                    losBlocked = true;
                    const obsR = _getObstacleRadius(blockingObs);
                    const cross = ux * (blockingObs.y - squid.y) - uy * (blockingObs.x - squid.x);
                    const flankSide = (cross >= 0) ? -1 : 1;
                    const flankAng = directAng + flankSide * (Math.PI * 0.5);
                    const flankR = obsR + (squid.radius || 16) + 28 * sc;
                    const flankX = blockingObs.x + Math.cos(flankAng) * flankR;
                    const flankY = blockingObs.y + Math.sin(flankAng) * flankR;
                    aimAng = Math.atan2(flankY - squid.y, flankX - squid.x);
                }
            }

            const grabReach = 68 * sc;
            const isGrabbingOrEating = Boolean(squid._grabState && squid._grabState.active);
            if (isGrabbingOrEating) {
                // Hold oral-first while pulling/consuming so the squid doesn't flip away from its own meal & XP orbs
                squid.wantsBoost = false;
                squid.aiBoostTimer = 0;
            } else if (!losBlocked && dPrey > grabReach * 1.15 && dPrey < 320 * sc && (squid.aiHuntDashCooldown || 0) <= 0 && !squid.isBoostLocked && !squid.isBoosting && !squid._flippedForDash && squid.fuel >= squid.maxFuel * 0.45) {
                if (typeof squid.dash === 'function' && squid.dash(1.05)) {
                    squid.aiHuntDashCooldown = 1.65;
                }
            } else if (dPrey <= grabReach * 1.15 || losBlocked) {
                squid.wantsBoost = false;
                squid.aiBoostTimer = 0;
            }

            const steered = steerAroundObstacles(squid, aimAng, obsList, null, maxArena);
            squid.aiMoveAngle = steered;
            if (!squid.isBoosting && !squid.isReorienting) {
                squid.targetAngle = steered;
            }
            return;
        }

        if (action === ACTIONS.COLLECT_XP) {
            if (squid.isHiding && typeof squid.exitHideState === 'function') squid.exitHideState();
            squid.wantsInk = false;
            squid.wantsBoost = false;
            squid.aiBoostTimer = 0;

            const orb = squid.aiTarget;
            if (!orb || orb.life <= 0) return;
            squid.aiTargetX = orb.x;
            squid.aiTargetY = orb.y;

            const rawAng = Math.atan2(orb.y - squid.y, orb.x - squid.x);
            const steered = steerAroundObstacles(squid, rawAng, obsList, null, maxArena);
            squid.aiMoveAngle = steered;
            if (!squid.isBoosting && !squid.isReorienting) {
                squid.targetAngle = steered;
            }
            return;
        }

        if (action === ACTIONS.FLEE_BOOST) {
            if (squid.isHiding && typeof squid.exitHideState === 'function') squid.exitHideState();
            squid.wantsInk = false;

            const threat = squid.aiTarget;
            const tx = threat ? threat.x : squid.aiTargetX;
            const ty = threat ? threat.y : squid.aiTargetY;
            let escapeX = squid.x - tx;
            let escapeY = squid.y - ty;
            const eLen = Math.sqrt(escapeX * escapeX + escapeY * escapeY);
            if (eLen > 0.001) {
                escapeX /= eLen;
                escapeY /= eLen;
            } else {
                escapeX = Math.cos(squid.angle || 0);
                escapeY = Math.sin(squid.angle || 0);
            }

            // Bias escape away from arena corners/edges
            const cornerPad = 340;
            if (squid.x < cornerPad) escapeX += ((cornerPad - squid.x) / cornerPad) * 1.25;
            else if (squid.x > maxArena - cornerPad) escapeX -= ((squid.x - (maxArena - cornerPad)) / cornerPad) * 1.25;
            if (squid.y < cornerPad) escapeY += ((cornerPad - squid.y) / cornerPad) * 1.25;
            else if (squid.y > maxArena - cornerPad) escapeY -= ((squid.y - (maxArena - cornerPad)) / cornerPad) * 1.25;

            const rawEscapeAng = Math.atan2(escapeY, escapeX);
            const steered = steerAroundObstacles(squid, rawEscapeAng, obsList, null, maxArena);
            squid.aiMoveAngle = steered;
            if (!squid.isBoostLocked && squid.fuel >= squid.maxFuel * 0.35) {
                if (typeof squid.dash === 'function') squid.dash(1.05);
            }
            if (!squid.isBoosting && !squid.isReorienting) {
                squid.targetAngle = steered;
            }
            return;
        }

        if (action === ACTIONS.HIDE_OBSTACLE) {
            squid.wantsInk = false;
            if (squid.isHiding) {
                squid.wantsBoost = false;
                squid.aiBoostTimer = 0;
                return;
            }
            const obs = squid.aiCoverObstacle;
            const threat = squid.aiTarget;
            if (!obs || obs.isDead) {
                // Fallback to open flee if no obstacle exists
                const fallbackAng = threat ? Math.atan2(squid.y - threat.y, squid.x - threat.x) : squid.aiMoveAngle;
                squid.aiMoveAngle = steerAroundObstacles(squid, fallbackAng, obsList, null, maxArena);
                if (!squid.isBoosting && !squid.isReorienting) squid.targetAngle = squid.aiMoveAngle;
                return;
            }

            const tx = threat ? threat.x : squid.aiTargetX;
            const ty = threat ? threat.y : squid.aiTargetY;
            computeCoverPoint(squid, obs, tx, ty);
            const coverX = squid._aiCoverX;
            const coverY = squid._aiCoverY;
            squid.aiTargetX = coverX;
            squid.aiTargetY = coverY;

            const dxC = coverX - squid.x;
            const dyC = coverY - squid.y;
            const dCover = Math.sqrt(dxC * dxC + dyC * dyC);
            const obsR = _getObstacleRadius(obs);

            // Check if direct path to cover point crosses through the anchor obstacle
            let routeAng = Math.atan2(dyC, dxC);
            let blockedBySelfObs = false;
            if (dCover > 15) {
                const ux = dxC / dCover;
                const uy = dyC / dCover;
                const hitT = _rayHitCircle(squid.x, squid.y, ux, uy, obs.x, obs.y, obsR + (squid.radius || 16) * 0.7);
                if (hitT < dCover * 0.85) {
                    blockedBySelfObs = true;
                    const cross = ux * (obs.y - squid.y) - uy * (obs.x - squid.x);
                    const side = (cross >= 0) ? -1 : 1;
                    const tangentAng = Math.atan2(squid.y - obs.y, squid.x - obs.x) + side * 1.15;
                    const ringR = obsR + (squid.radius || 16) + 22 * sc;
                    const wpX = obs.x + Math.cos(tangentAng) * ringR;
                    const wpY = obs.y + Math.sin(tangentAng) * ringR;
                    routeAng = Math.atan2(wpY - squid.y, wpX - squid.x);
                }
            }

            // Switch repulsion OFF for chosen anchor obstacle once clear of its front face
            const steered = steerAroundObstacles(squid, routeAng, obsList, blockedBySelfObs ? null : obs, maxArena);
            squid.aiMoveAngle = steered;

            const threatDist = threat ? Math.sqrt((threat.x - squid.x) * (threat.x - squid.x) + (threat.y - squid.y) * (threat.y - squid.y)) : 999;
            if (dCover > 95 * sc && threatDist < 380 && !squid.isBoostLocked && squid.fuel >= squid.maxFuel * 0.40 && !squid.isBoosting) {
                if (typeof squid.dash === 'function') squid.dash(0.75);
            } else if (dCover <= 75 * sc) {
                squid.wantsBoost = false;
                squid.aiBoostTimer = 0;
            }

            if (dCover <= 58 * sc && !squid.isBoosting && !squid.isReorienting) {
                if (typeof squid.enterHideState === 'function') {
                    squid.enterHideState(obs);
                }
                // Watch outward away from obstacle toward potential approaches
                squid.targetAngle = Math.atan2(coverY - obs.y, coverX - obs.x);
            } else if (!squid.isBoosting && !squid.isReorienting) {
                squid.targetAngle = steered;
            }
            return;
        }

        if (action === ACTIONS.INK_ESCAPE) {
            if (squid.isHiding && typeof squid.exitHideState === 'function') squid.exitHideState();
            squid.wantsBoost = false;
            squid.aiBoostTimer = 0;

            const threat = squid.aiTarget;
            if (!threat || threat.isDead) {
                squid.wantsInk = false;
                return;
            }

            const toWhaleAng = Math.atan2(threat.y - squid.y, threat.x - squid.x);
            squid.aiMoveAngle = toWhaleAng;
            squid.targetAngle = toWhaleAng;

            // Never fire mid-boost; rotate toward pursuing whale and begin priming once facing within cone
            if (!squid.isBoosting && !squid.isReorienting && !squid._flippedForDash) {
                const aimDiff = Math.abs(_normAngle((squid.angle || 0) - toWhaleAng));
                if (aimDiff <= 1.25 && typeof squid.canShootInk === 'function' && squid.canShootInk()) {
                    squid.wantsInk = true;
                }
            } else {
                squid.wantsInk = false;
            }
        }
    }

    return {
        ACTIONS,
        INERTIA_BONUS,
        PATROL_BASELINE,
        MIN_INK_FOR_SCREEN,
        ensureState,
        computeCoverPoint,
        steerAroundObstacles,
        evaluateUtility,
        update
    };
}));
