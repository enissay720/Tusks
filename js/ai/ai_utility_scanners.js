// ============================================================================
// WHALE UTILITY AI — SCANNERS & SENSORS (js/ai/ai_utility_scanners.js)
// Predictive dodge, mine evacuation, ink threats, zombie/XP scanners,
// approach angle scoring, cramped/disengage checks & equipment helpers.
// ============================================================================

(function (root, AIUtility) {
    'use strict';
    if (!AIUtility || !AIUtility._internal) return;
    var U = AIUtility._internal;
    var TWO_PI = Math.PI * 2;
    var HALF_PI = Math.PI * 0.5;
    var curves = U.curves;
    var _normAngle = U._normAngle;
    var _lerpAng = U._lerpAng;
    var _getCachedObstacles = U._getCachedObstacles;
    var _RANGE_MACE = U._RANGE_MACE;
    var _RANGE_AXE = U._RANGE_AXE;
    var _RANGE_SWORD = U._RANGE_SWORD;
    var _arenaW = U._arenaW;
    var _arenaH = U._arenaH;
    var _isCircularArena = U._isCircularArena;
    var _isOutsideArenaMargin = U._isOutsideArenaMargin;
    var _isHeadingIntoWall = U._isHeadingIntoWall;
    var _getEntityList = U._getEntityList;
    var _isSimpleDifficulty = U._isSimpleDifficulty;
    var _isDodgingEnabled = U._isDodgingEnabled;
    var _getZombieFightBackLimit = U._getZombieFightBackLimit;
    var _isAllyUnit = U._isAllyUnit;
    var _canStartWindup = U._canStartWindup;
    var _syncSimTime = U._syncSimTime;
    var _angleOffsets = U._angleOffsets;
    var _angleScoreScratch = U._angleScoreScratch;
    var _mineScratch = U._mineScratch;
    var _dodgeScratch = U._dodgeScratch;
    var _xpScratch = U._xpScratch;
    var _zombieScratch = U._zombieScratch;
    var _inkScratch = U._inkScratch;

    // Folded Predictive Dodging (from legacy aiDodging.js)
    // Computes lateral vs. reverse evasion with 0.2s-0.4s telegraphs
    // ------------------------------------------------------------------------
    function calculateBestDodgeAngle(bot, threatToBotAngle) {
        var leftAngle = _normAngle(threatToBotAngle + HALF_PI);
        var rightAngle = _normAngle(threatToBotAngle - HALF_PI);
        var lookDist = 180;
        var pLeftX = bot.x + Math.cos(leftAngle) * lookDist;
        var pLeftY = bot.y + Math.sin(leftAngle) * lookDist;
        var pRightX = bot.x + Math.cos(rightAngle) * lookDist;
        var pRightY = bot.y + Math.sin(rightAngle) * lookDist;

        var scoreLeft = 0;
        var scoreRight = 0;
        var margin = 240;

        if (_isOutsideArenaMargin(pLeftX, pLeftY, margin)) scoreLeft -= 600;
        if (_isOutsideArenaMargin(pRightX, pRightY, margin)) scoreRight -= 600;

        var candObs = _getCachedObstacles(bot.x, bot.y, 300);
        if (candObs) {
            for (var i = 0; i < candObs.length; i++) {
                var obs = candObs[i];
                if (!obs || obs.isDead) continue;
                var obsR = (obs.radius || Math.max(obs.width || 0, obs.height || 0) * 0.5) + 60;
                var obsRSq = obsR * obsR;
                var ldx = pLeftX - obs.x, ldy = pLeftY - obs.y;
                if (ldx * ldx + ldy * ldy < obsRSq) scoreLeft -= 400;
                var rdx = pRightX - obs.x, rdy = pRightY - obs.y;
                if (rdx * rdx + rdy * rdy < obsRSq) scoreRight -= 400;
            }
        }

        var leftDiff = Math.abs(_normAngle(leftAngle - (bot.angle || 0)));
        var rightDiff = Math.abs(_normAngle(rightAngle - (bot.angle || 0)));
        scoreLeft += (Math.PI - leftDiff) * 150;
        scoreRight += (Math.PI - rightDiff) * 150;

        return (scoreLeft >= scoreRight) ? leftAngle : rightAngle;
    }

    function _checkDodgeReactionDelay(bot, threat, isBurst, dt, bypass) {
        if (!bot || !threat || bypass) return true;
        _syncSimTime(bot, dt);
        var tvx = (typeof threat.vx === 'number') ? threat.vx : 0;
        var tvy = (typeof threat.vy === 'number') ? threat.vy : 0;
        var prevVx = bot._aiLastThreatVx || 0;
        var prevVy = bot._aiLastThreatVy || 0;
        var prevSpd = Math.sqrt(prevVx * prevVx + prevVy * prevVy);
        var curSpd = Math.sqrt(tvx * tvx + tvy * tvy);
        var velFlipped = false;
        if (prevSpd > 80 && curSpd > 80) {
            if ((prevVx * tvx + prevVy * tvy) / (prevSpd * curSpd) < 0.25) velFlipped = true;
        }
        var isNewEvent = (threat !== bot._aiLastThreatRef) || (isBurst && !bot._aiLastThreatDash) || velFlipped;
        if (isNewEvent) {
            var baseDelay = (typeof bot.aiReactionTimeBase === 'number' && Number.isFinite(bot.aiReactionTimeBase))
                ? bot.aiReactionTimeBase
                : 0.22;
            var daze = Math.max(0, Math.min(100, Number(bot.dazeValue) || 0));
            bot._aiReactionReadyAt = bot._aiSimTime + baseDelay * (1.0 + daze * 0.004);
            bot._aiLastThreatRef = threat;
        }
        bot._aiLastThreatDash = isBurst;
        bot._aiLastThreatVx = tvx;
        bot._aiLastThreatVy = tvy;
        return (bot._aiSimTime >= (bot._aiReactionReadyAt || 0));
    }

    function _scanIncomingCharge(bot, list, dt, maxDist, maxTti, critTti, critDist, bypassDelay) {
        var out = _dodgeScratch;
        out.valid = false;
        out.threat = null;
        out.distance = Infinity;
        out.timeToImpact = Infinity;
        out.isDashing = false;
        out.isWindingUp = false;
        out.closingSpeed = 0;
        out.preferReverse = false;
        out.critical = false;
        out.delayed = false;
        out.mistake = null;

        if (!list || _isSimpleDifficulty() || !_isDodgingEnabled() || bot.isDead || bot.isAiDazeLocked) {
            return out;
        }

        var bx = bot.x, by = bot.y;
        var bvx = bot.vx || 0, bvy = bot.vy || 0;
        var bestTti = Infinity;
        var bestThreat = null;
        var bestD = Infinity;
        var bestIsDash = false;
        var bestIsWindup = false;
        var bestClosing = 0;
        var bestAngToBot = 0;

        for (var i = 0; i < list.length; i++) {
            var threat = list[i];
            if (!threat || threat === bot || threat.isDead || threat.invulnTimer > 0) continue;
            if (_isAllyUnit(bot, threat)) continue;
            if (typeof bot.canSense === 'function' && !bot.canSense(threat)) continue;

            var dx = bx - threat.x;
            if (dx > maxDist || dx < -maxDist) continue;
            var dy = by - threat.y;
            if (dy > maxDist || dy < -maxDist) continue;

            var dSq = dx * dx + dy * dy;
            if (dSq > maxDist * maxDist || dSq < 1) continue;
            var d = Math.sqrt(dSq);

            var angleToBot = Math.atan2(dy, dx);
            var threatHeading = (typeof threat.angle === 'number') ? threat.angle : 0;
            var headingDiff = Math.abs(_normAngle(threatHeading - angleToBot));
            var isDashing = Boolean(threat.isDashing);
            var isWindingUp = Boolean(threat.dashWindupTimer && threat.dashWindupTimer > 0);
            var maxAngleDiff = (isDashing || isWindingUp) ? 0.66 : 0.45;
            if (headingDiff > maxAngleDiff) continue;

            var tvx = threat.vx || 0;
            var tvy = threat.vy || 0;
            var closingSpeed = ((tvx - bvx) * dx + (tvy - bvy) * dy) / d;
            if (!isDashing && !isWindingUp && closingSpeed <= 240) continue;

            var tti;
            if (isDashing) {
                var threatSpd = Math.max(550, Math.sqrt(tvx * tvx + tvy * tvy));
                tti = d / threatSpd;
            } else if (isWindingUp) {
                tti = threat.dashWindupTimer + (d / 780);
            } else {
                tti = d / Math.max(150, closingSpeed);
            }
            if (tti > maxTti || tti >= bestTti) continue;

            bestTti = tti;
            bestThreat = threat;
            bestD = d;
            bestIsDash = isDashing;
            bestIsWindup = isWindingUp;
            bestClosing = closingSpeed;
            bestAngToBot = angleToBot;
        }

        if (!bestThreat) {
            bot._aiLastThreatDash = false;
            return out;
        }

        var dodgeAngle = calculateBestDodgeAngle(bot, bestAngToBot);
        var dodgeDx = Math.cos(dodgeAngle);
        var dodgeDy = Math.sin(dodgeAngle);
        var botAng = bot.angle || 0;
        var backDx = -Math.cos(botAng);
        var backDy = -Math.sin(botAng);

        out.valid = true;
        out.threat = bestThreat;
        out.distance = bestD;
        out.timeToImpact = bestTti;
        out.isDashing = bestIsDash;
        out.isWindingUp = bestIsWindup;
        out.closingSpeed = bestClosing;
        out.dodgeAngle = dodgeAngle;
        out.dodgeDx = dodgeDx;
        out.dodgeDy = dodgeDy;
        out.backDx = backDx;
        out.backDy = backDy;
        out.delayed = !_checkDodgeReactionDelay(bot, bestThreat, bestIsDash || bestIsWindup, dt, bypassDelay);

        var inProbe = (bot._aiSparState === 'PROBE' && bestTti > 0.20 && !bypassDelay);
        out.critical = !inProbe && (bestTti <= critTti || bestD <= critDist);

        // Determine whether reverse or lateral side dash offers better clearance
        var tuskTipX = bestThreat.x + Math.cos(bestThreat.angle || 0) * (bestThreat.tuskLength || 52) + (bestThreat.vx || 0) * Math.min(0.25, bestTti);
        var tuskTipY = bestThreat.y + Math.sin(bestThreat.angle || 0) * (bestThreat.tuskLength || 52) + (bestThreat.vy || 0) * Math.min(0.25, bestTti);
        var latX = bx + dodgeDx * 220;
        var latY = by + dodgeDy * 220;
        var latDx = latX - tuskTipX, latDy = latY - tuskTipY;
        var distLat = Math.sqrt(latDx * latDx + latDy * latDy);
        var backX = bx + backDx * 220;
        var backY = by + backDy * 220;
        var bkDx = backX - tuskTipX, bkDy = backY - tuskTipY;
        var distBack = Math.sqrt(bkDx * bkDx + bkDy * bkDy);

        var margin = 180;
        var backClearWall = !_isOutsideArenaMargin(backX, backY, margin);
        var backClearObs = true;
        var candObs = _getCachedObstacles(backX, backY, 120);
        if (candObs) {
            for (var o = 0; o < candObs.length; o++) {
                var obs = candObs[o];
                if (!obs || obs.isDead) continue;
                var safeR = (obs.radius || 50) + 40;
                var odx = backX - obs.x, ody = backY - obs.y;
                if (odx * odx + ody * ody < safeR * safeR) {
                    backClearObs = false;
                    break;
                }
            }
        }
        var faceThreatDiff = Math.abs(_normAngle(botAng - (bestAngToBot + Math.PI)));
        out.preferReverse = (backClearWall && backClearObs && faceThreatDiff < 0.70 && distBack > distLat + 55);
        return out;
    }

    function _triggerEvasiveDash(bot, dx, dy, windupOverride, instantDash) {
        if (!bot || bot.isDead || bot.isAiDazeLocked) return false;
        if (!bot.isPlayer && !instantDash && typeof bot.startBotDashWindupInDirection === 'function') {
            var opts = (typeof windupOverride === 'number') ? { windup: windupOverride } : undefined;
            if (bot.startBotDashWindupInDirection(dx, dy, opts)) {
                bot.lastDodgeTime = (typeof performance !== 'undefined' ? performance.now() : Date.now());
                bot.isDodging = true;
                return true;
            }
        } else if (typeof bot.dashInDirection === 'function') {
            if (bot.dashInDirection(dx, dy)) {
                bot.lastDodgeTime = (typeof performance !== 'undefined' ? performance.now() : Date.now());
                bot.isDodging = true;
                return true;
            }
        }
        return false;
    }

    // ------------------------------------------------------------------------
    // Environmental & Hazard Scanners (Zero-Allocation)
    // ------------------------------------------------------------------------
    function _scanArmedMines(bot) {
        var out = _mineScratch;
        out.active = false;
        out.sawNaval = false;
        out.sawMini = false;
        out.emergencyDash = false;
        out.minDist = Infinity;
        out.fleeVx = 0;
        out.fleeVy = 0;
        out.fleeAngle = bot.targetAngle || bot.angle || 0;

        var hasNaval = (typeof navalMines !== 'undefined' && navalMines && navalMines.length > 0);
        var hasItems = (typeof grabbableItems !== 'undefined' && grabbableItems && grabbableItems.length > 0);
        if (!hasNaval && !hasItems) return out;

        var bx = bot.x, by = bot.y;
        var threatRadius = 720;
        var threatRadiusSq = threatRadius * threatRadius;
        var miniThreatRadius = 600;
        var miniThreatRadiusSq = miniThreatRadius * miniThreatRadius;
        var headInkStrength = (typeof bot.getHeadInkEffectStrength === 'function') ? bot.getHeadInkEffectStrength() : 0.0;
        var isInkBlind = headInkStrength > 0.15;
        var fleeVx = 0, fleeVy = 0, armedCount = 0;

        if (hasNaval) {
            for (var i = 0; i < navalMines.length; i++) {
                var mine = navalMines[i];
                if (!mine || !mine.isArmed || mine.isDead || mine.isExploded) continue;
                var dx = bx - mine.x;
                var dy = by - mine.y;
                if (Math.abs(dx) >= threatRadius || Math.abs(dy) >= threatRadius) continue;
                var dSq = dx * dx + dy * dy;
                if (dSq < threatRadiusSq) {
                    var d = Math.sqrt(dSq);
                    if (d < out.minDist) out.minDist = d;
                    if (d < 480) out.emergencyDash = true;
                    var weight = (threatRadius - d) / threatRadius;
                    var invD = d > 0.001 ? (1.0 / d) : 1.0;
                    fleeVx += dx * invD * weight;
                    fleeVy += dy * invD * weight;
                    armedCount++;
                    out.sawNaval = true;
                }
            }
        }

        // Inked-face whales cannot detect MiniMines (no fleeing or steering away)
        if (hasItems && !isInkBlind) {
            for (var j = 0; j < grabbableItems.length; j++) {
                var item = grabbableItems[j];
                if (!item || item.isDead || item.isExploded) continue;
                if (!item.isArmed && item.state !== 'armed') continue;
                var gdx = bx - item.x;
                var gdy = by - item.y;
                if (gdx >= miniThreatRadius || gdx <= -miniThreatRadius || gdy >= miniThreatRadius || gdy <= -miniThreatRadius) continue;
                var gdSq = gdx * gdx + gdy * gdy;
                if (gdSq < miniThreatRadiusSq) {
                    var gd = Math.sqrt(gdSq);
                    if (gd < out.minDist) out.minDist = gd;
                    // Strictly swim-only fear for MiniMines — never set emergencyDash here
                    var gWeight = (miniThreatRadius - gd) / miniThreatRadius;
                    var gInvD = gd > 0.001 ? (1.0 / gd) : 1.0;
                    fleeVx += gdx * gInvD * gWeight;
                    fleeVy += gdy * gInvD * gWeight;
                    armedCount++;
                    out.sawMini = true;
                }
            }
        }

        if (armedCount === 0) return out;

        var wallMargin = 260;
        var arenaW = _arenaW();
        var arenaH = _arenaH();
        if (bx < wallMargin) fleeVx += (wallMargin - bx) / wallMargin * 1.5;
        else if (bx > arenaW - wallMargin) fleeVx -= (bx - (arenaW - wallMargin)) / wallMargin * 1.5;
        if (by < wallMargin) fleeVy += (wallMargin - by) / wallMargin * 1.5;
        else if (by > arenaH - wallMargin) fleeVy -= (by - (arenaH - wallMargin)) / wallMargin * 1.5;

        out.active = true;
        out.fleeVx = fleeVx;
        out.fleeVy = fleeVy;
        if (fleeVx * fleeVx + fleeVy * fleeVy > 1e-6) {
            out.fleeAngle = Math.atan2(fleeVy, fleeVx);
        }
        return out;
    }

    function checkMineEvacuation(bot, dt) {
        var m = _scanArmedMines(bot);
        if (!m.active) {
            bot._isEvacuatingMine = false;
            bot._isScaredOfMiniMine = false;
            return false;
        }
        bot._isEvacuatingMine = true;
        bot._isScaredOfMiniMine = m.sawMini;
        bot.aiState = 2;
        bot.aiTarget = null;
        bot.targetAngle = m.fleeAngle;

        // Emergency omnidirectional dash ONLY for armed NavalMines (strictly swim-only for MiniMines)
        if (m.sawNaval && m.emergencyDash && _canStartWindup(bot)) {
            if (typeof bot.dashInDirection === 'function' && !bot.isRobo) {
                bot.dashInDirection(Math.cos(m.fleeAngle), Math.sin(m.fleeAngle));
            } else {
                var angleDiff = Math.abs(_normAngle(m.fleeAngle - (bot.angle || 0)));
                if (angleDiff < 1.05 && typeof bot.startBotDashWindup === 'function') {
                    bot.startBotDashWindup();
                }
            }
        }
        return true;
    }

    function applyIdleMineAvoidance(bot) {
        if (!bot || typeof navalMines === 'undefined' || !navalMines || navalMines.length === 0) return;
        if ((bot.dashWindupTimer || 0) > 0 || bot.isDashing) return;

        var avoidDist = 115;
        var avoidDistSq = avoidDist * avoidDist;
        var bx = bot.x, by = bot.y;
        var margin = 220;
        var arenaW = _arenaW();
        var arenaH = _arenaH();

        for (var i = 0; i < navalMines.length; i++) {
            var mine = navalMines[i];
            if (!mine || mine.isArmed || mine.isDead || mine.isExploded) continue;
            var dx = mine.x - bx;
            var dy = mine.y - by;
            if (Math.abs(dx) >= avoidDist || Math.abs(dy) >= avoidDist) continue;
            var dSq = dx * dx + dy * dy;
            if (dSq >= avoidDistSq) continue;
            var d = Math.sqrt(dSq);
            if (d < 1) continue;

            if (d < 80) {
                var awayAng = Math.atan2(by - mine.y, bx - mine.x);
                var pushFactor = Math.min(0.85, (80 - d) / 40 + 0.45);
                bot.targetAngle = _lerpAng(bot.targetAngle, awayAng, pushFactor);
            } else {
                var angToMine = Math.atan2(dy, dx);
                var relBearing = _normAngle(angToMine - bot.targetAngle);
                if (Math.abs(relBearing) < 1.45) {
                    var dForward = d * Math.cos(relBearing);
                    var dPerp = Math.abs(d * Math.sin(relBearing));
                    if (dForward > 0 && dPerp < 72) {
                        var divertSide = relBearing >= 0 ? -1 : 1;
                        var testAng = bot.targetAngle + divertSide * 0.8;
                        if (_isHeadingIntoWall(bx, by, Math.cos(testAng), Math.sin(testAng), margin)) {
                            divertSide = -divertSide;
                        }
                        var clearanceDeficit = (72 - dPerp) / 72;
                        bot.targetAngle = _normAngle(bot.targetAngle + divertSide * (0.45 + clearanceDeficit * 0.75));
                    }
                }
            }
        }
    }

    function _scanInkThreats(bot) {
        var out = _inkScratch;
        out.primingFound = false;
        out.hasCloud = false;
        out.cloudNearAhead = false;
        out.cloudAvoidX = 0;
        out.cloudAvoidY = 0;

        if (!bot || bot.isDead || bot.isPlayer || bot.isZombie || bot.isInked) return out;

        if (typeof bot._inkAvoidTimer === 'number' && bot._inkAvoidTimer > 0) {
            out.primingFound = true;
            out.evadeAngle = bot._inkAvoidAngle;
            return out;
        }

        // 1. Check nearby squids priming ink
        var bx = bot.x, by = bot.y;
        var detectRangeSq = 540 * 540;
        var noticeChance = _isSimpleDifficulty() ? 0.25 : 0.60;
        var arenaW = _arenaW();
        var arenaH = _arenaH();
        var margin = 220;

        var listA = (typeof entities !== 'undefined') ? entities : null;
        var listB = (typeof envSquids !== 'undefined') ? envSquids : null;

        for (var pass = 0; pass < 2 && !out.primingFound; pass++) {
            var pool = pass === 0 ? listA : listB;
            if (!pool || pool.length === 0) continue;
            for (var i = 0; i < pool.length; i++) {
                var sq = pool[i];
                if (!sq || !sq.isSquid || sq.isDead || sq.isHiding || sq.invulnTimer > 0) continue;
                if (sq.inkState !== 'PRIMING') continue;
                if (sq.isPlayer && typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled) continue;
                if (bot.team !== 0 && bot.team === sq.team) continue;

                var dx = bx - sq.x;
                var dy = by - sq.y;
                var dSq = dx * dx + dy * dy;
                if (dSq > detectRangeSq) continue;
                if (typeof bot.canSense === 'function' && !bot.canSense(sq)) continue;

                var sx = (typeof sq.inkSiphonX === 'number') ? sq.inkSiphonX : sq.x;
                var sy = (typeof sq.inkSiphonY === 'number') ? sq.inkSiphonY : sq.y;
                var sAng = (typeof sq.inkSiphonAngle === 'number') ? sq.inkSiphonAngle : (sq.angle || 0);
                var angFromSiphon = Math.atan2(by - sy, bx - sx);
                var relAim = _normAngle(angFromSiphon - sAng);
                var absRelAim = Math.abs(relAim);
                if (absRelAim > 0.90 && dSq > 220 * 220) continue;

                var primeSeq = sq._inkPrimeSeq || 0;
                if (bot._inkAvoidRolledSquid === sq && bot._inkAvoidRolledSeq === primeSeq) continue;
                bot._inkAvoidRolledSquid = sq;
                bot._inkAvoidRolledSeq = primeSeq;

                if (Math.random() < noticeChance) {
                    var evadeAng;
                    if (dSq < 250 * 250 || absRelAim < 0.35) {
                        var needTurnBias = (Math.abs(_normAngle((bot.angle || 0) - angFromSiphon)) > 1.8)
                            ? ((Math.sin(bot.swimPhase || 0) >= 0 ? 1 : -1) * 0.35)
                            : 0;
                        evadeAng = _normAngle(angFromSiphon + needTurnBias);
                    } else {
                        var side = (relAim >= 0) ? 1 : -1;
                        evadeAng = _normAngle(sAng + side * 1.45);
                        if (_isHeadingIntoWall(bx, by, Math.cos(evadeAng), Math.sin(evadeAng), margin)) {
                            side = -side;
                            evadeAng = _normAngle(sAng + side * 1.45);
                        }
                    }
                    bot._inkAvoidTimer = 0.65;
                    bot._inkAvoidAngle = evadeAng;
                    out.primingFound = true;
                    out.evadeAngle = evadeAng;
                    break;
                }
            }
        }
        return out;
    }

    function applyInkCloudAvoidance(bot, dt, candidateInkClouds) {
        if (!bot || bot.isDead || bot.isPlayer || bot.isZombie || bot.isInked) return false;
        var pool = candidateInkClouds || (typeof inkParticles !== 'undefined' ? inkParticles : null);
        if (!pool || pool.length === 0) return false;

        var bx = bot.x, by = bot.y;
        var baseHeading = (typeof bot.targetAngle === 'number') ? bot.targetAngle : (bot.angle || 0);
        var desX = Math.cos(baseHeading);
        var desY = Math.sin(baseHeading);
        var avoidX = 0, avoidY = 0;
        var nearAhead = false;

        for (var i = 0; i < pool.length; i++) {
            var ip = pool[i];
            if (!ip || ip.life <= 0 || ip.alpha <= 0.12 || ip.kind === 'streak') continue;
            var cloudR = (typeof ip.radius === 'number' && ip.radius > 0) ? ip.radius : 18;
            var lookR = 155 + cloudR * 1.65;
            var dx = bx - ip.x;
            if (dx > lookR || dx < -lookR) continue;
            var dy = by - ip.y;
            if (dy > lookR || dy < -lookR) continue;
            var dSq = dx * dx + dy * dy;
            if (dSq > lookR * lookR) continue;

            var radWeight = 0.65 + Math.min(2.0, cloudR / 22.0);
            if (dSq < 1e-4) {
                var side = (Math.sin(bot.swimPhase || 0) >= 0) ? 1 : -1;
                avoidX += -desY * side * 2.2 * radWeight;
                avoidY += desX * side * 2.2 * radWeight;
                nearAhead = true;
                continue;
            }
            var d = Math.sqrt(dSq);
            var prox = 1.0 - (d / lookR);
            var alphaScale = (typeof ip.alpha === 'number') ? Math.max(0.35, Math.min(1.0, ip.alpha)) : 1.0;
            var weight = prox * (0.7 + 1.6 * prox) * radWeight * alphaScale;
            var invD = 1.0 / d;
            var awayX = dx * invD;
            var awayY = dy * invD;
            avoidX += awayX * weight;
            avoidY += awayY * weight;
            if (d < 130 + cloudR && (awayX * desX + awayY * desY) < -0.25) nearAhead = true;
        }

        if (avoidX === 0 && avoidY === 0) return false;
        var magSq = avoidX * avoidX + avoidY * avoidY;
        if (magSq > 1e-6) {
            var mag = Math.sqrt(magSq);
            var normDot = (avoidX * desX + avoidY * desY) / mag;
            if (normDot < -0.78) {
                var cross = avoidX * desY - avoidY * desX;
                var tSide = (Math.abs(cross) > 0.05) ? (cross >= 0 ? 1 : -1) : ((Math.sin(bot.swimPhase || 0) >= 0) ? 1 : -1);
                avoidX += -desY * tSide * mag * 0.75;
                avoidY += desX * tSide * mag * 0.75;
            }
        }

        var margin = 220;
        var arenaW = _arenaW();
        var arenaH = _arenaH();
        var steerX = desX + avoidX;
        var steerY = desY + avoidY;
        if (_isCircularArena()) {
            if (_isHeadingIntoWall(bx, by, steerX, steerY, margin)) {
                var icx = arenaW * 0.5 - bx;
                var icy = arenaH * 0.5 - by;
                var icLen = Math.sqrt(icx * icx + icy * icy) || 1;
                steerX += (icx / icLen) * 1.2;
                steerY += (icy / icLen) * 1.2;
            }
        } else {
            if ((bx < margin && steerX < 0) || (bx > arenaW - margin && steerX > 0)) steerX = -steerX * 0.5;
            if ((by < margin && steerY < 0) || (by > arenaH - margin && steerY > 0)) steerY = -steerY * 0.5;
        }

        bot.targetAngle = Math.atan2(steerY, steerX);
        if (nearAhead && (bot.dashWindupTimer || 0) > 0) bot.dashWindupTimer = 0;
        return true;
    }

    function _scanZombieThreat(bot, trackedThreats, dt) {
        var out = _zombieScratch;
        out.closest = null;
        out.dist = Infinity;
        out.shouldFlee = false;
        if (!bot || bot.isZombie || !trackedThreats) return out;

        var closestZombie = null;
        var minDist = 480;
        var minDistSq = minDist * minDist;
        for (var i = 0; i < trackedThreats.length; i++) {
            var other = trackedThreats[i];
            if (!other || other.isDead) continue;
            if (other.isZombie || other.isTransforming) {
                var zdx = bot.x - other.x;
                if (zdx >= minDist || zdx <= -minDist) continue;
                var zdy = bot.y - other.y;
                if (zdy >= minDist || zdy <= -minDist) continue;
                var zdSq = zdx * zdx + zdy * zdy;
                if (zdSq < minDistSq) {
                    minDistSq = zdSq;
                    minDist = Math.sqrt(zdSq);
                    closestZombie = other;
                }
            }
        }

        var limit = _getZombieFightBackLimit();
        if (closestZombie) {
            bot.zombieChasedTimer = (bot.zombieChasedTimer || 0) + dt;
            out.closest = closestZombie;
            out.dist = minDist;
            out.shouldFlee = (bot.zombieChasedTimer < limit);
        } else {
            bot.zombieChasedTimer = Math.max(0, (bot.zombieChasedTimer || 0) - dt * 1.5);
        }
        return out;
    }

    function _scanXpOpportunity(bot, orbRange, corpseRange, fishRange) {
        var out = _xpScratch;
        out.kind = 0;
        out.target = null;
        out.dist = Infinity;
        out.angle = 0;

        var bx = bot.x, by = bot.y;

        // 1. XP orbs
        if (typeof xpOrbs !== 'undefined' && xpOrbs && xpOrbs.length > 0) {
            var bestOrb = null;
            var minOrbD = orbRange;
            var minOrbDSq = orbRange * orbRange;
            for (var i = 0; i < xpOrbs.length; i++) {
                var orb = xpOrbs[i];
                if (!orb || orb.life <= 0) continue;
                var odx = orb.x - bx;
                if (Math.abs(odx) > minOrbD) continue;
                var ody = orb.y - by;
                if (Math.abs(ody) > minOrbD) continue;
                var dSq = odx * odx + ody * ody;
                if (dSq < minOrbDSq) {
                    minOrbDSq = dSq;
                    minOrbD = Math.sqrt(dSq);
                    bestOrb = orb;
                }
            }
            if (bestOrb) {
                out.kind = 1;
                out.target = bestOrb;
                out.dist = minOrbD;
                out.angle = Math.atan2(bestOrb.y - by, bestOrb.x - bx);
                return out;
            }
        }

        // 2. Corpses waiting to burst into XP orbs
        var bestCorpse = null;
        var minCorpseD = corpseRange;
        var minCorpseDSq = corpseRange * corpseRange;
        if (typeof ragdollPieces !== 'undefined' && ragdollPieces && ragdollPieces.length > 0) {
            for (var r = 0; r < ragdollPieces.length; r++) {
                var piece = ragdollPieces[r];
                if (!piece || piece.life <= 0 || piece.hasBurstIntoOrbs) continue;
                var pdx = piece.x - bx;
                if (Math.abs(pdx) > minCorpseD) continue;
                var pdy = piece.y - by;
                if (Math.abs(pdy) > minCorpseD) continue;
                var pSq = pdx * pdx + pdy * pdy;
                if (pSq < minCorpseDSq) {
                    minCorpseDSq = pSq;
                    minCorpseD = Math.sqrt(pSq);
                    bestCorpse = piece;
                }
            }
        }
        if (typeof deadFishCorpses !== 'undefined' && deadFishCorpses && deadFishCorpses.length > 0) {
            for (var df = 0; df < deadFishCorpses.length; df++) {
                var fc = deadFishCorpses[df];
                if (!fc || fc.life <= 0) continue;
                var fcdx = fc.x - bx;
                if (Math.abs(fcdx) > minCorpseD) continue;
                var fcdy = fc.y - by;
                if (Math.abs(fcdy) > minCorpseD) continue;
                var fcSq = fcdx * fcdx + fcdy * fcdy;
                if (fcSq < minCorpseDSq) {
                    minCorpseDSq = fcSq;
                    minCorpseD = Math.sqrt(fcSq);
                    bestCorpse = fc;
                }
            }
        }
        if (bestCorpse) {
            out.kind = 2;
            out.target = bestCorpse;
            out.dist = minCorpseD;
            out.angle = Math.atan2(bestCorpse.y - by, bestCorpse.x - bx);
            return out;
        }

        // 3. Live fish
        if (typeof envFish !== 'undefined' && envFish && envFish.length > 0) {
            var bestFish = null;
            var minFishD = fishRange;
            var minFishDSq = fishRange * fishRange;
            for (var f = 0; f < envFish.length; f++) {
                var fish = envFish[f];
                if (!fish || fish.isDead) continue;
                var fdx = fish.x - bx;
                if (Math.abs(fdx) > minFishD) continue;
                var fdy = fish.y - by;
                if (Math.abs(fdy) > minFishD) continue;
                var fSq = fdx * fdx + fdy * fdy;
                if (fSq < minFishDSq) {
                    minFishDSq = fSq;
                    minFishD = Math.sqrt(fSq);
                    bestFish = fish;
                }
            }
            if (bestFish) {
                out.kind = 3;
                out.target = bestFish;
                out.dist = minFishD;
                out.angle = Math.atan2(bestFish.y - by, bestFish.x - bx);
                return out;
            }
        }

        return out;
    }

    // ------------------------------------------------------------------------
    // Tactical Scoring Helpers (zero allocations)
    // ------------------------------------------------------------------------
    function evaluateApproachAngles(bot, target, d, trackedThreats, isTunnelVision) {
        var out = _angleScoreScratch;
        var directAng = Math.atan2((target.y || 0) - (bot.y || 0), (target.x || 0) - (bot.x || 0));
        var targetAng = target.angle || 0;
        var botAng = bot.angle || 0;
        var lookDist = 175;
        var margin = 240;
        var arenaW = _arenaW();
        var arenaH = _arenaH();
        var candObs = _getCachedObstacles(bot.x, bot.y, 260);
        var hasMines = (typeof navalMines !== 'undefined' && navalMines && navalMines.length > 0);
        var hasGrabbables = (typeof grabbableItems !== 'undefined' && grabbableItems && grabbableItems.length > 0);
        var isInkBlind = (typeof bot.getHeadInkEffectStrength === 'function' && bot.getHeadInkEffectStrength() > 0.15);
        var hasMs = (typeof MovementSystem !== 'undefined' && MovementSystem);

        var bestScore = -Infinity;
        var bestAng = directAng;
        var bestMx = Math.cos(directAng);
        var bestMy = Math.sin(directAng);
        var bestAlign = 1;

        for (var i = 0; i < _angleOffsets.length; i++) {
            var candAng = _normAngle(directAng + _angleOffsets[i]);
            var mx = Math.cos(candAng);
            var my = Math.sin(candAng);
            var px = bot.x + mx * lookDist;
            var py = bot.y + my * lookDist;
            var score = 0;

            var angFromTarget = Math.atan2(py - target.y, px - target.x);
            var relFromTarget = Math.abs(_normAngle(angFromTarget - targetAng));
            if (relFromTarget >= 0.87 && relFromTarget <= 2.27) score += 160;
            else if (relFromTarget < 0.55) score -= 60;
            else if (relFromTarget > 2.45) score += 100;

            var ndx = px - target.x, ndy = py - target.y;
            var nextDist = Math.sqrt(ndx * ndx + ndy * ndy);
            score -= Math.abs(nextDist - 155) * 0.50;

            if (_isOutsideArenaMargin(px, py, margin)) score -= 420;

            if (candObs && candObs.length > 0) {
                for (var oi = 0; oi < candObs.length; oi++) {
                    var obs = candObs[oi];
                    if (!obs || obs.isDead) continue;
                    var obsR = (obs.radius || Math.max(obs.width || 0, obs.height || 0) * 0.5) + 55;
                    var odx = px - obs.x, ody = py - obs.y;
                    if (odx * odx + ody * ody < obsR * obsR) score -= 360;
                }
            }

            if ((hasMines || hasGrabbables) && !isTunnelVision) {
                if (hasMines) {
                    for (var mi = 0; mi < navalMines.length; mi++) {
                        var mine = navalMines[mi];
                        if (!mine || mine.isDead || mine.exploded) continue;
                        var mdx = px - mine.x, mdy = py - mine.y;
                        if (mdx * mdx + mdy * mdy < 160 * 160) score -= mine.isArmed ? 700 : 220;
                    }
                }
                if (hasGrabbables && !isInkBlind) {
                    for (var gi = 0; gi < grabbableItems.length; gi++) {
                        var gItem = grabbableItems[gi];
                        if (!gItem || gItem.isDead || gItem.isExploded) continue;
                        if (!gItem.isArmed && gItem.state !== 'armed') continue;
                        var gdx = px - gItem.x, gdy = py - gItem.y;
                        if (gdx * gdx + gdy * gdy < 160 * 160) score -= 700;
                    }
                }
            }

            if (trackedThreats && trackedThreats.length > 1 && !isTunnelVision) {
                for (var ti = 0; ti < trackedThreats.length; ti++) {
                    var other = trackedThreats[ti];
                    if (!other || other === target || other === bot || other.isDead) continue;
                    var tdx = px - other.x, tdy = py - other.y;
                    var tdSq = tdx * tdx + tdy * tdy;
                    if (tdSq < 190 * 190) score -= (190 - Math.sqrt(tdSq)) * 0.55;
                }
            }

            var align = (hasMs && typeof MovementSystem.computeAlignmentDot === 'function')
                ? MovementSystem.computeAlignmentDot(mx, my, botAng)
                : (mx * Math.cos(botAng) + my * Math.sin(botAng));
            var swimMulti = (hasMs && typeof MovementSystem.getSwimSpeedMultiplier === 'function')
                ? MovementSystem.getSwimSpeedMultiplier(align)
                : 0.78;
            score += swimMulti * 45;

            if (score > bestScore) {
                bestScore = score;
                bestAng = candAng;
                bestMx = mx;
                bestMy = my;
                bestAlign = align;
            }
        }

        out.angle = bestAng;
        out.score = bestScore;
        out.moveX = bestMx;
        out.moveY = bestMy;
        out.alignDot = bestAlign;
        return out;
    }

    function isCrampedOrCornered(bot, trackedThreats) {
        if (!bot) return false;
        var margin = 280;
        var cornerMargin = 340;
        var arenaW = _arenaW();
        var arenaH = _arenaH();
        if (_isOutsideArenaMargin(bot.x, bot.y, margin)) return true;
        if (!_isCircularArena() && (bot.x < cornerMargin || bot.x > arenaW - cornerMargin) && (bot.y < cornerMargin || bot.y > arenaH - cornerMargin)) return true;

        var candObs = _getCachedObstacles(bot.x, bot.y, 190);
        if (candObs && candObs.length > 0) {
            for (var oi = 0; oi < candObs.length; oi++) {
                var obs = candObs[oi];
                if (!obs || obs.isDead) continue;
                var obsR = (obs.radius || Math.max(obs.width || 0, obs.height || 0) * 0.5) + 115;
                var odx = bot.x - obs.x, ody = bot.y - obs.y;
                if (odx * odx + ody * ody < obsR * obsR) return true;
            }
        }

        if (trackedThreats && trackedThreats.length >= 2) {
            var closeThreats = 0;
            for (var ti = 0; ti < trackedThreats.length; ti++) {
                var th = trackedThreats[ti];
                if (!th || th === bot || th.isDead) continue;
                var tdx = bot.x - th.x, tdy = bot.y - th.y;
                if (tdx * tdx + tdy * tdy < 290 * 290) closeThreats++;
            }
            if (closeThreats >= 2) return true;
        }

        if (typeof navalMines !== 'undefined' && navalMines && navalMines.length > 0) {
            for (var mi = 0; mi < navalMines.length; mi++) {
                var mine = navalMines[mi];
                if (!mine || mine.isDead || mine.exploded) continue;
                var mdx = bot.x - mine.x, mdy = bot.y - mine.y;
                if (mdx * mdx + mdy * mdy < 210 * 210) return true;
            }
        }
        var isInkBlind = (typeof bot.getHeadInkEffectStrength === 'function' && bot.getHeadInkEffectStrength() > 0.15);
        if (!isInkBlind && typeof grabbableItems !== 'undefined' && grabbableItems && grabbableItems.length > 0) {
            for (var gi = 0; gi < grabbableItems.length; gi++) {
                var gItem = grabbableItems[gi];
                if (!gItem || gItem.isDead || gItem.isExploded) continue;
                if (!gItem.isArmed && gItem.state !== 'armed') continue;
                var gdx = bot.x - gItem.x, gdy = bot.y - gItem.y;
                if (gdx * gdx + gdy * gdy < 210 * 210) return true;
            }
        }
        return false;
    }

    function _evaluateDisengageNeed(bot, target, d, trackedThreats, isTunnelVision) {
        if (!bot || !target) return false;
        // Only trigger tactical disengage in extreme danger (severe daze near lock);
        // normal dash exchanges, crowds, and wall fights are handled by dodge/block/combat/heavyOutnumbered.
        if ((bot.dazeValue || 0) >= 65) return true;
        return false;
    }


    // ------------------------------------------------------------------------
    // Equipment, Line-of-Sight & Projectile Helpers (Zero-Allocation)
    // ------------------------------------------------------------------------
    function _hasClearLineOfSight(bx, by, tx, ty) {
        var dx = tx - bx;
        var dy = ty - by;
        var segLenSq = dx * dx + dy * dy;
        if (segLenSq < 1) return true;
        var candObs = _getCachedObstacles((bx + tx) * 0.5, (by + ty) * 0.5, Math.sqrt(segLenSq) * 0.6 + 100);
        if (!candObs || candObs.length === 0) return true;

        for (var i = 0; i < candObs.length; i++) {
            var obs = candObs[i];
            if (!obs || obs.isDead) continue;
            var r = (obs.radius || Math.max(obs.width || 0, obs.height || 0) * 0.5) + 8;
            var t = ((obs.x - bx) * dx + (obs.y - by) * dy) / segLenSq;
            if (t <= 0 || t >= 1) continue;
            var cx = bx + dx * t - obs.x;
            var cy = by + dy * t - obs.y;
            if (cx * cx + cy * cy < r * r) return false;
        }
        return true;
    }

    function _scanIncomingProjectile(bot, eq) {
        eq.projThreat = null;
        eq.projUrgent = false;
        var bx = bot.x, by = bot.y;
        var bestDSq = 420 * 420;

        if (typeof grabbableItems !== 'undefined' && grabbableItems && grabbableItems.length > 0) {
            for (var i = 0; i < grabbableItems.length; i++) {
                var it = grabbableItems[i];
                if (!it || it.isDead || it.state !== 'projectile' || it.thrower === bot) continue;
                var dx = bx - it.x, dy = by - it.y;
                if (dx > 420 || dx < -420 || dy > 420 || dy < -420) continue;
                var dSq = dx * dx + dy * dy;
                if (dSq >= bestDSq || dSq < 1) continue;
                var vx = it.vx || 0, vy = it.vy || 0;
                var spdSq = vx * vx + vy * vy;
                if (spdSq < 160 * 160) continue;
                var dot = (vx * dx + vy * dy) / Math.sqrt(spdSq * dSq);
                if (dot > 0.65) {
                    bestDSq = dSq;
                    eq.projThreat = it;
                    eq.projX = it.x;
                    eq.projY = it.y;
                    eq.projUrgent = (dSq < 260 * 260);
                }
            }
        }
    }

    function _scanEquipmentContext(bot, eq, target, distToTarget, isInkBlind, mineActive) {
        eq.meleeWep = null;
        eq.meleeSlot = null;
        eq.meleeKind = null;
        eq.meleeSwinging = false;
        eq.shield = null;
        eq.shieldSlot = null;
        eq.shieldBashWinding = false;
        eq.shieldBashReady = false;
        eq.trident = null;
        eq.tridentSlot = null;
        eq.miniMine = null;
        eq.miniMineSlot = null;
        eq.rubyWand = null;
        eq.rubyWandSlot = null;
        eq.pickupItem = null;
        eq.pickupDist = Infinity;
        eq.hasClearLOS = true;
        eq.targetClusteredObs = false;
        eq.targetRetreating = false;

        var left = bot.leftFlipperItem || null;
        var right = bot.rightFlipperItem || null;
        for (var s = 0; s < 2; s++) {
            var it = (s === 0) ? right : left;
            var slot = (s === 0) ? 'right' : 'left';
            if (!it || it.isDead || it.isBroken) continue;
            if (it.isTrident || it.category === 'trident') {
                if (!eq.trident) { eq.trident = it; eq.tridentSlot = slot; }
            } else if (it.isRubyWand || it.category === 'wand') {
                if (!eq.rubyWand && !it.gemBroken) { eq.rubyWand = it; eq.rubyWandSlot = slot; }
            } else if (it.isShield || it.category === 'shield') {
                if (!eq.shield) {
                    eq.shield = it;
                    eq.shieldSlot = slot;
                    eq.shieldBashWinding = Boolean((it._aiBashWindupTimer || 0) > 0);
                    eq.shieldBashReady = ((bot._aiShieldBashCooldown || 0) <= 0 && !it.isBashing && !eq.shieldBashWinding);
                }
            } else if (it.isWeapon || it.category === 'weapon') {
                if (!eq.meleeWep) {
                    eq.meleeWep = it;
                    eq.meleeSlot = slot;
                    eq.meleeKind = it.isFlail ? 'mace' : (it.isAxe ? 'axe' : 'sword');
                    eq.meleeSwinging = (typeof it.isAiSwinging === 'function') ? it.isAiSwinging() : false;
                }
            } else if (it.typeId === 'mini_mine' && !it.isArmed && !it.isExploded) {
                if (!eq.miniMine) { eq.miniMine = it; eq.miniMineSlot = slot; }
            }
        }

        // Incoming projectile check for shield blocking
        if (eq.shield && !isInkBlind) {
            _scanIncomingProjectile(bot, eq);
        } else {
            eq.projThreat = null;
            eq.projUrgent = false;
        }

        // Target LOS & tactical positioning flags (for trident, mini mine, ruby wand)
        if (target && (eq.trident || eq.rubyWand || eq.miniMine)) {
            eq.hasClearLOS = _hasClearLineOfSight(bot.x, bot.y, target.x, target.y);
            if (eq.miniMine) {
                var tvx = target.vx || 0, tvy = target.vy || 0;
                var toTx = target.x - bot.x, toTy = target.y - bot.y;
                var dLen = Math.max(1, distToTarget);
                eq.targetRetreating = ((tvx * toTx + tvy * toTy) / dLen) > 95;
                var nearObs = _getCachedObstacles(target.x, target.y, 170);
                eq.targetClusteredObs = Boolean(nearObs && nearObs.length > 0);
            }
        }

        // Ground pickup query (strictly suppressed when face-inked or evacuating an armed mine)
        if (!isInkBlind && !mineActive && typeof findBestGrabbableForAI === 'function') {
            var best = findBestGrabbableForAI(bot, 520);
            if (best) {
                eq.pickupItem = best;
                var bdx = best.x - bot.x, bdy = best.y - bot.y;
                eq.pickupDist = Math.sqrt(bdx * bdx + bdy * bdy);
            }
        }
    }

    function _getWeaponClassRange(kind) {
        if (typeof aiWeaponSwingConfig !== 'undefined' && aiWeaponSwingConfig && aiWeaponSwingConfig[kind]) {
            return aiWeaponSwingConfig[kind];
        }
        if (kind === 'mace') return _RANGE_MACE;
        if (kind === 'axe') return _RANGE_AXE;
        return _RANGE_SWORD;
    }

    function _selectAiHeldItem(bot, item, slotFallback) {
        if (!bot || !item || item.isDead || item.carrier !== bot) return false;
        if (bot.heldItem !== item && bot._dbHoldCharge) {
            bot._dbHoldCharge = false;
        }
        bot.heldItem = item;
        bot.heldItemFlipper = item.attachedFlipper || slotFallback || ((bot.leftFlipperItem === item) ? 'left' : 'right');
        return true;
    }

    function _lowerAiShield(bot) {
        if (!bot || !bot.isShieldRaised || bot.isShieldBashing) return;
        if (typeof bot.setActiveEquipmentAction === 'function') {
            if (bot.activeEquipmentAction === 'shield' || (!bot.isWeaponActive && !bot.isLeftWeaponActive && !bot.isRightWeaponActive)) {
                bot.setActiveEquipmentAction(null);
                return;
            }
        }
        bot.isShieldRaised = false;
        if (bot.heldShield && typeof bot.heldShield.onLowered === 'function') {
            bot.heldShield.onLowered();
        }
    }

    function _cancelActiveWeaponOrBash(bot) {
        if (!bot) return;
        var l = bot.leftFlipperItem, r = bot.rightFlipperItem;
        if (l && typeof l.cancelAiSwing === 'function' && l._aiSwingPhase && l._aiSwingPhase !== 'idle') l.cancelAiSwing(bot);
        if (r && typeof r.cancelAiSwing === 'function' && r._aiSwingPhase && r._aiSwingPhase !== 'idle') r.cancelAiSwing(bot);
        if (l && typeof l.cancelAiBashWindup === 'function' && (l._aiBashWindupTimer || 0) > 0) l.cancelAiBashWindup(bot);
        if (r && typeof r.cancelAiBashWindup === 'function' && (r._aiBashWindupTimer || 0) > 0) r.cancelAiBashWindup(bot);
    }

    // ------------------------------------------------------------------------
    // Item & Weapon Action Extensions (registered cleanly via extensionHooks)
    // ------------------------------------------------------------------------

    U.calculateBestDodgeAngle = calculateBestDodgeAngle;
    U._scanIncomingCharge = _scanIncomingCharge;
    U._triggerEvasiveDash = _triggerEvasiveDash;
    U._scanArmedMines = _scanArmedMines;
    U.checkMineEvacuation = checkMineEvacuation;
    U.applyIdleMineAvoidance = applyIdleMineAvoidance;
    U._scanInkThreats = _scanInkThreats;
    U.applyInkCloudAvoidance = applyInkCloudAvoidance;
    U._scanZombieThreat = _scanZombieThreat;
    U._scanXpOpportunity = _scanXpOpportunity;
    U.evaluateApproachAngles = evaluateApproachAngles;
    U.isCrampedOrCornered = isCrampedOrCornered;
    U._evaluateDisengageNeed = _evaluateDisengageNeed;
    U._hasClearLineOfSight = _hasClearLineOfSight;
    U._scanIncomingProjectile = _scanIncomingProjectile;
    U._scanEquipmentContext = _scanEquipmentContext;
    U._getWeaponClassRange = _getWeaponClassRange;
    U._selectAiHeldItem = _selectAiHeldItem;
    U._lowerAiShield = _lowerAiShield;
    U._cancelActiveWeaponOrBash = _cancelActiveWeaponOrBash;
}(typeof self !== 'undefined' ? self : this, typeof AIUtility !== 'undefined' ? AIUtility : (typeof require === 'function' ? require('./aiUtility.js') : null)));
