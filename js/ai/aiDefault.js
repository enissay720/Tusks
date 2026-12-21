// ============================================================================
// AI DEFAULT MODULE (js/ai/aiDefault.js)
// Core Tactical AI Behavior for Narwhals
// Supports: Predictive Lunge Leading, Evasive Backward & Forward Dodging,
// 3-Whale Focus Limit, Difficulty Scaling (Simple vs Advanced), & Zombie Avoidance
// ============================================================================

var AIDefault = {
    /**
     * Filters candidate entities down to at most 3 nearby opponent whales (including player).
     * Enforces the cognitive limit: defaultAI can only deal with 3 other whales at once.
     * 
     * @param {Object} bot - The assessing narwhal.
     * @param {Array} [candidateEntities] - Pool of entities.
     * @param {number} [maxCount=3] - Maximum number of whales the bot can track.
     * @returns {Array} List of up to 3 closest valid opponent whales.
     */
    getTrackedThreats: function(bot, candidateEntities, maxCount) {
        maxCount = (typeof maxCount === 'number') ? maxCount : 3;
        var list = candidateEntities || (typeof entities !== 'undefined' ? entities : []);

        // Per-frame cache hit: avoids recomputing during the same tick across dodge/zombie/retaliation subroutines
        if (bot && typeof bot.updateTick === 'number' && bot.updateTick > 0 &&
            bot._cachedThreatsTick === bot.updateTick &&
            bot._cachedThreatsMaxCount === maxCount &&
            bot._cachedThreatsPool === list &&
            bot._cachedThreats) {
            return bot._cachedThreats;
        }

        var bx = bot ? bot.x : 0;
        var by = bot ? bot.y : 0;
        var result = (bot && bot._cachedThreats) ? bot._cachedThreats : [];
        result.length = 0;

        if (maxCount === 3) {
            // High-efficiency single-pass top-3 selection (zero allocations, no .sort() churn)
            var b0 = null, d0 = Infinity;
            var b1 = null, d1 = Infinity;
            var b2 = null, d2 = Infinity;

            for (var i = 0; i < list.length; i++) {
                var other = list[i];
                if (!other || other === bot || other.isDead || other.invulnTimer > 0) continue;
                // Respect NPC invisibility
                if (other.isPlayer && typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled) continue;
                // Respect team alignment
                if (bot && bot.team !== 0 && bot.team === other.team) continue;
                // Respect vision sensing if available
                if (bot && typeof bot.canSense === 'function' && !bot.canSense(other)) continue;

                var dx = other.x - bx;
                var dy = other.y - by;
                var dSq = dx * dx + dy * dy;

                if (dSq < d0) {
                    b2 = b1; d2 = d1;
                    b1 = b0; d1 = d0;
                    b0 = other; d0 = dSq;
                } else if (dSq < d1) {
                    b2 = b1; d2 = d1;
                    b1 = other; d1 = dSq;
                } else if (dSq < d2) {
                    b2 = other; d2 = dSq;
                }
            }

            if (b0) result.push(b0);
            if (b1) result.push(b1);
            if (b2) result.push(b2);
        } else {
            // General fallback for arbitrary maxCount
            var valid = [];
            for (var j = 0; j < list.length; j++) {
                var cand = list[j];
                if (!cand || cand === bot || cand.isDead || cand.invulnTimer > 0) continue;
                if (cand.isPlayer && typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled) continue;
                if (bot && bot.team !== 0 && bot.team === cand.team) continue;
                if (bot && typeof bot.canSense === 'function' && !bot.canSense(cand)) continue;
                valid.push(cand);
            }
            if (valid.length > maxCount) {
                valid.sort(function(a, b) {
                    var dax = a.x - bx;
                    var day = a.y - by;
                    var dbx = b.x - bx;
                    var dby = b.y - by;
                    return (dax * dax + day * day) - (dbx * dbx + dby * dby);
                });
                valid.length = maxCount;
            }
            for (var k = 0; k < valid.length; k++) {
                result.push(valid[k]);
            }
        }

        if (bot) {
            bot._cachedThreats = result;
            if (typeof bot.updateTick === 'number') {
                bot._cachedThreatsTick = bot.updateTick;
                bot._cachedThreatsMaxCount = maxCount;
                bot._cachedThreatsPool = list;
            }
        }

        return result;
    },

    /**
     * Top-priority defensive reaction check using modular AIDodging.
     * Detects incoming charges and triggers either evasive backward or forward dashes.
     * Restricted to dealing with at most 3 whales at once.
     * 
     * @param {Object} bot - The defending narwhal.
     * @param {number} dt - Frame delta time.
     * @param {Array} [candidateEntities] - Entity pool.
     * @param {Object} [options] - Tuning options.
     * @returns {Object|null} Result of dodge if triggered.
     */
    checkDefensiveDodge: function(bot, dt, candidateEntities, options) {
        options = options || {};
        // Simple difficulty turns off all dodging
        if (typeof aiDifficulty !== 'undefined' && aiDifficulty === 'simple') return null;
        if (typeof aiDodgingEnabled !== 'undefined' && !aiDodgingEnabled) return null;

        var dodger = (typeof AIDodging !== 'undefined') ? AIDodging : (typeof window !== 'undefined' ? window.AIDodging : null);
        if (!dodger) return null;

        // Deal with at most 3 whales at once
        var trackedThreats = this.getTrackedThreats(bot, candidateEntities, 3);
        if (trackedThreats.length === 0) return null;

        var dodgeChance = (typeof options.dodgeChance === 'number')
            ? options.dodgeChance
            : (bot && bot.isRobo && typeof roboAiDodgeChance !== 'undefined')
                ? roboAiDodgeChance
                : ((typeof defaultAiDodgeChance !== 'undefined')
                    ? defaultAiDodgeChance
                    : ((typeof flankerDodgeChance !== 'undefined') ? flankerDodgeChance : 0.90));

        return dodger.evaluateAndDodge(bot, trackedThreats, dt, {
            dodgeChance: dodgeChance,
            maxDetectionDist: options.maxDetectionDist || 440,
            criticalImpactTime: options.criticalImpactTime || 0.38,
            criticalDistance: options.criticalDistance || 300
        });
    },

    /**
     * Evaluates zombie threats: avoids zombies for the first 5 seconds, then retaliates.
     * 
     * @param {Object} bot - The defending narwhal.
     * @param {number} dt - Frame delta time.
     * @param {Array} [candidateEntities] - Entity pool.
     * @returns {boolean} True if actively avoiding a zombie (skips standard target pursuit).
     */
    checkZombieAvoidance: function(bot, dt, candidateEntities) {
        if (bot.isZombie) return false;

        var tracked = this.getTrackedThreats(bot, candidateEntities, 3);
        var closestZombie = null;
        var minDistZombie = 480;

        for (var i = 0; i < tracked.length; i++) {
            var other = tracked[i];
            if (!other.isDead && (other.isZombie || other.isTransforming)) {
                var d = Math.hypot(bot.x - other.x, bot.y - other.y);
                if (d < minDistZombie) {
                    minDistZombie = d;
                    closestZombie = other;
                }
            }
        }

        var fightBackLimit = (typeof defaultAiZombieFightBackTime !== 'undefined')
            ? defaultAiZombieFightBackTime
            : ((typeof flankerZombieFightBackTime !== 'undefined') ? flankerZombieFightBackTime : 5.0);

        if (closestZombie) {
            bot.zombieChasedTimer = (bot.zombieChasedTimer || 0) + dt;

            if (bot.zombieChasedTimer < fightBackLimit) {
                // Avoids zombies: actively flee!
                bot.aiTarget = null;
                bot.aiState = 2; // Flee state
                var awayAng = Math.atan2(bot.y - closestZombie.y, bot.x - closestZombie.x);
                bot.targetAngle = awayAng;

                // Dash away if zombie is pressing too close
                if (minDistZombie < 220 && bot.chargeMeter >= 1.0 && !bot.isDashing && bot.dashWindupTimer <= 0) {
                    bot.startBotDashWindup();
                }
                return true;
            } else {
                // Chased for >= 5s: stands ground and fights back!
                bot.aiTarget = closestZombie;
                bot.aiState = 1; // Combat state
                return false;
            }
        } else {
            bot.zombieChasedTimer = Math.max(0, (bot.zombieChasedTimer || 0) - dt * 1.5);
            return false;
        }
    },

    /**
     * Checks if the bot is damaged (missing segments or healing).
     * If damaged, DefaultAI always prioritizes searching for XP orbs, waiting for
     * corpse bursts, or hunting fish over fighting other whales, UNLESS a whale
     * is directly charging at it (in which case it rolls the dodge dice to evade).
     */
    checkDamagedPriority: function(bot, dt, candidateEntities) {
        var targetLen = Math.floor(bot.maxTargetSegments || 8);
        var isDamaged = (bot.isHealing === 1) || (bot.nodes && bot.nodes.length < targetLen);
        if (!isDamaged) return false;

        // Unless a whale is directly charging at it: roll dodge dice to see if it will dodge
        var dodge = this.checkDefensiveDodge(bot, dt, candidateEntities);
        if (dodge && dodge.dashed) {
            return true; // Successfully rolled dice and performed evasive dodge!
        }

        // Damaged: strictly prioritize XP orbs over fighting!
        bot.aiTarget = null;

        // 1. Search for closest XP orb in sensing range (up to 950px, optimized bounding-box & squared distance)
        var closestOrb = null;
        var minOrbDist = 950;
        var minOrbDistSq = minOrbDist * minOrbDist;
        if (typeof xpOrbs !== 'undefined' && xpOrbs && xpOrbs.length > 0) {
            for (var i = 0; i < xpOrbs.length; i++) {
                var orb = xpOrbs[i];
                if (!orb || orb.life <= 0) continue;
                var odx = orb.x - bot.x;
                if (Math.abs(odx) > minOrbDist) continue;
                var ody = orb.y - bot.y;
                if (Math.abs(ody) > minOrbDist) continue;
                var dOrbSq = odx * odx + ody * ody;
                if (dOrbSq < minOrbDistSq) {
                    minOrbDistSq = dOrbSq;
                    minOrbDist = Math.sqrt(dOrbSq);
                    closestOrb = orb;
                }
            }
        }

        if (closestOrb) {
            bot.targetAngle = Math.atan2(closestOrb.y - bot.y, closestOrb.x - bot.x);
            bot.aiState = 4; // Prioritizing XP orbs
            if (minOrbDist < 160 && bot.chargeMeter >= 1.0 && !bot.isDashing && bot.dashWindupTimer <= 0 && Math.random() < 0.25) {
                bot.startBotDashWindup();
            }
            return true;
        }

        // 2. Check for corpses (whale ragdolls or fish) waiting to burst into orbs nearby
        var closestCorpse = null;
        var minCorpseDist = 450;
        var minCorpseDistSq = minCorpseDist * minCorpseDist;
        if (typeof ragdollPieces !== 'undefined' && ragdollPieces) {
            for (var r = 0; r < ragdollPieces.length; r++) {
                var piece = ragdollPieces[r];
                if (!piece || piece.life <= 0 || piece.hasBurstIntoOrbs) continue;
                var pdx = piece.x - bot.x;
                if (Math.abs(pdx) > minCorpseDist) continue;
                var pdy = piece.y - bot.y;
                if (Math.abs(pdy) > minCorpseDist) continue;
                var dPieceSq = pdx * pdx + pdy * pdy;
                if (dPieceSq < minCorpseDistSq) {
                    minCorpseDistSq = dPieceSq;
                    minCorpseDist = Math.sqrt(dPieceSq);
                    closestCorpse = piece;
                }
            }
        }
        if (typeof deadFishCorpses !== 'undefined' && deadFishCorpses) {
            for (var df = 0; df < deadFishCorpses.length; df++) {
                var fc = deadFishCorpses[df];
                if (!fc || fc.life <= 0) continue;
                var fcdx = fc.x - bot.x;
                if (Math.abs(fcdx) > minCorpseDist) continue;
                var fcdy = fc.y - bot.y;
                if (Math.abs(fcdy) > minCorpseDist) continue;
                var dFcSq = fcdx * fcdx + fcdy * fcdy;
                if (dFcSq < minCorpseDistSq) {
                    minCorpseDistSq = dFcSq;
                    minCorpseDist = Math.sqrt(dFcSq);
                    closestCorpse = fc;
                }
            }
        }

        if (closestCorpse) {
            var curAng = Math.atan2(bot.y - closestCorpse.y, bot.x - closestCorpse.x);
            var nextAng = curAng + 1.2 * dt;
            var circleX = closestCorpse.x + Math.cos(nextAng) * 65;
            var circleY = closestCorpse.y + Math.sin(nextAng) * 65;
            bot.targetAngle = Math.atan2(circleY - bot.y, circleX - bot.x);
            bot.aiState = 5; // Waiting for corpse to burst
            return true;
        }

        // 3. Hunt live fish to release 3 XP orbs
        var closestFish = null;
        var minFishDist = 650;
        var minFishDistSq = minFishDist * minFishDist;
        if (typeof envFish !== 'undefined' && envFish) {
            for (var f = 0; f < envFish.length; f++) {
                var fish = envFish[f];
                if (!fish || fish.isDead) continue;
                var fdx = fish.x - bot.x;
                if (Math.abs(fdx) > minFishDist) continue;
                var fdy = fish.y - bot.y;
                if (Math.abs(fdy) > minFishDist) continue;
                var dFishSq = fdx * fdx + fdy * fdy;
                if (dFishSq < minFishDistSq) {
                    minFishDistSq = dFishSq;
                    minFishDist = Math.sqrt(dFishSq);
                    closestFish = fish;
                }
            }
        }

        if (closestFish) {
            bot.targetAngle = Math.atan2(closestFish.y - bot.y, closestFish.x - bot.x);
            bot.aiState = 6; // Hunting fish
            if (minFishDist < 160 && bot.chargeMeter >= 1.0 && !bot.isDashing && bot.dashWindupTimer <= 0 && Math.random() < 0.40) {
                bot.startBotDashWindup();
            }
            return true;
        }

        return true;
    },

    /**
     * DefaultAI wandering behavior: wanders around searching for XP orbs and hunts fish,
     * waiting for their bodies to turn into XP orbs.
     */
    updateWanderOrHunt: function(bot, dt) {
        // 1. Nearby XP orbs within 450px (Optimized bounding box & squared distance)
        var closestOrb = null;
        var minOrbDist = 450;
        var minOrbDistSq = minOrbDist * minOrbDist;
        if (typeof xpOrbs !== 'undefined' && xpOrbs) {
            for (var i = 0; i < xpOrbs.length; i++) {
                var orb = xpOrbs[i];
                if (!orb || orb.life <= 0) continue;
                var odx = orb.x - bot.x;
                if (Math.abs(odx) > minOrbDist) continue;
                var ody = orb.y - bot.y;
                if (Math.abs(ody) > minOrbDist) continue;
                var dOrbSq = odx * odx + ody * ody;
                if (dOrbSq < minOrbDistSq) {
                    minOrbDistSq = dOrbSq;
                    minOrbDist = Math.sqrt(dOrbSq);
                    closestOrb = orb;
                }
            }
        }
        if (closestOrb) {
            bot.targetAngle = Math.atan2(closestOrb.y - bot.y, closestOrb.x - bot.x);
            return true;
        }

        // 2. Dead fish/corpses nearby waiting to burst into orbs
        var closestCorpse = null;
        var minCorpseDist = 320;
        var minCorpseDistSq = minCorpseDist * minCorpseDist;
        if (typeof deadFishCorpses !== 'undefined' && deadFishCorpses) {
            for (var df = 0; df < deadFishCorpses.length; df++) {
                var fc = deadFishCorpses[df];
                if (!fc || fc.life <= 0) continue;
                var fcdx = fc.x - bot.x;
                if (Math.abs(fcdx) > minCorpseDist) continue;
                var fcdy = fc.y - bot.y;
                if (Math.abs(fcdy) > minCorpseDist) continue;
                var dFcSq = fcdx * fcdx + fcdy * fcdy;
                if (dFcSq < minCorpseDistSq) {
                    minCorpseDistSq = dFcSq;
                    minCorpseDist = Math.sqrt(dFcSq);
                    closestCorpse = fc;
                }
            }
        }
        if (closestCorpse) {
            bot.targetAngle = Math.atan2(closestCorpse.y - bot.y, closestCorpse.x - bot.x);
            return true;
        }

        // 3. Hunt fish within 380px
        var closestFish = null;
        var minFishDist = 380;
        var minFishDistSq = minFishDist * minFishDist;
        if (typeof envFish !== 'undefined' && envFish) {
            for (var f = 0; f < envFish.length; f++) {
                var fish = envFish[f];
                if (!fish || fish.isDead) continue;
                var fdx = fish.x - bot.x;
                if (Math.abs(fdx) > minFishDist) continue;
                var fdy = fish.y - bot.y;
                if (Math.abs(fdy) > minFishDist) continue;
                var dFishSq = fdx * fdx + fdy * fdy;
                if (dFishSq < minFishDistSq) {
                    minFishDistSq = dFishSq;
                    minFishDist = Math.sqrt(dFishSq);
                    closestFish = fish;
                }
            }
        }
        if (closestFish) {
            bot.targetAngle = Math.atan2(closestFish.y - bot.y, closestFish.x - bot.x);
            if (minFishDist < 160 && bot.chargeMeter >= 1.0 && !bot.isDashing && bot.dashWindupTimer <= 0 && Math.random() < 0.35) {
                bot.startBotDashWindup();
            }
            return true;
        }

        return false;
    },

    /**
     * Tactical Combat Steering, Head-on Avoidance & Predictive Lunge Leading.
     * Simple difficulty disables leading, flanking, and head-on slipping (direct pursuit).
     * Advanced difficulty enables predictive velocity leading, mid-spine flanking, and head-on evasion.
     * 
     * @param {Object} bot - The attacking narwhal.
     * @param {number} dt - Frame delta time.
     * @param {number} directAngleToEnemy - Direct heading to enemy.
     * @param {number} d - Distance to enemy.
     */
    updateCombatTactics: function(bot, dt, directAngleToEnemy, d) {
        var target = bot.aiTarget;
        if (!target || target.isDead) return;

        var isSimple = (typeof aiDifficulty !== 'undefined' && aiDifficulty === 'simple');

        // Simple Difficulty: Straightforward pursuit, no leading, no flanking, no head-on slip
        if (isSimple) {
            bot.isPrimingFlank = false;
            bot.targetAngle = directAngleToEnemy + (bot.aiAimJitter || 0);
            var simpleHeadingDiff = Math.abs(normalizeAngle(bot.targetAngle - bot.angle));
            if (d < (bot.archetype ? bot.archetype.engageDist : 340) && simpleHeadingDiff < 0.45 && Math.random() < 0.60 && !bot.isDashing && bot.dashWindupTimer <= 0 && bot.chargeMeter >= 1.0) {
                bot.startBotDashWindup();
            }
            return;
        }

        // Advanced Difficulty: Predictive Leading & Tactical Flanking
        var isTargetZombie = Boolean(target.isZombie || target.isTransforming);

        // Predictive Lead Calculation:
        // Calculates where the target will be when the lunge arrives based on target velocity
        var dashSpeed = (typeof advDashThrust !== 'undefined' ? advDashThrust : 1040) * 0.85;
        var leadTime = Math.min(0.40, Math.max(0.06, d / Math.max(300, dashSpeed)));
        var targetVx = target.vx || 0;
        var targetVy = target.vy || 0;
        var leadTargetX = target.x + targetVx * leadTime;
        var leadTargetY = target.y + targetVy * leadTime;
        var leadAngle = Math.atan2(leadTargetY - bot.y, leadTargetX - bot.x);

        if (isTargetZombie) {
            // Defensive Zombie Tactics
            var angleZombieToMe = Math.atan2(bot.y - target.y, bot.x - target.x);
            var zombieAimDiff = Math.abs(normalizeAngle(target.angle - angleZombieToMe));
            var isZombieChargingMe = zombieAimDiff < (60 * Math.PI / 180);

            var spineIdx = Math.min(target.nodes.length - 1, Math.max(2, Math.floor(target.nodes.length * 0.55)));
            var targetNode = target.nodes[spineIdx] || target;
            var perpDir = (Math.sin(bot.swimPhase) >= 0 ? 1 : -1) * (Math.PI / 2);
            var flankAimX = targetNode.x + targetVx * (leadTime * 0.6) + Math.cos(target.angle + perpDir) * 125;
            var flankAimY = targetNode.y + targetVy * (leadTime * 0.6) + Math.sin(target.angle + perpDir) * 125;
            var relApproachAngle = Math.abs(normalizeAngle(directAngleToEnemy - target.angle));

            if (isZombieChargingMe && d < 340) {
                var dodgeSide = (Math.sin(bot.swimPhase) >= 0 ? 1 : -1) * 1.55;
                bot.targetAngle = target.angle + dodgeSide;

                if (d < 210 && bot.chargeMeter >= 1.0 && !bot.isDashing && bot.dashWindupTimer <= 0 && Math.random() < 0.40) {
                    bot.startBotDashWindup();
                }
            } else {
                bot.targetAngle = Math.atan2(flankAimY - bot.y, flankAimX - bot.x) + (bot.aiAimJitter || 0);

                if (relApproachAngle >= (50 * Math.PI / 180) && relApproachAngle <= (140 * Math.PI / 180)) {
                    var headingDiff = Math.abs(normalizeAngle(bot.targetAngle - bot.angle));
                    if (d < 330 && headingDiff < 0.40 && Math.random() < 0.65 && !bot.isDashing && bot.dashWindupTimer <= 0 && bot.chargeMeter >= 1.0) {
                        bot.startBotDashWindup();
                    }
                }
            }
        } else {
            // Standard Opponent Tactics: Mutual Head-On Slip & Predictive Flank Lunge
            var spineIdx = Math.min(target.nodes.length - 1, Math.floor(target.nodes.length * 0.65));
            var targetNode = target.nodes[spineIdx] || target;
            var perpDir = (Math.sin(bot.swimPhase) >= 0 ? 1 : -1) * (Math.PI / 2);
            var flankAimX = targetNode.x + targetVx * (leadTime * 0.65) + Math.cos(target.angle + perpDir) * 75;
            var flankAimY = targetNode.y + targetVy * (leadTime * 0.65) + Math.sin(target.angle + perpDir) * 75;
            var relApproachAngle = Math.abs(normalizeAngle(directAngleToEnemy - target.angle));

            // Mutual head-on approach check
            var angleTargetToBot = Math.atan2(bot.y - target.y, bot.x - target.x);
            var targetPointingAtBot = Math.abs(normalizeAngle(target.angle - angleTargetToBot));
            var botPointingAtTarget = Math.abs(normalizeAngle(bot.angle - directAngleToEnemy));
            var isMutualHeadOn = (targetPointingAtBot < 0.60) && (botPointingAtTarget < 0.60);

            if (isMutualHeadOn && d < 480 && !target.isMothership) {
                // Decoupled aim & movement: keep tusk tracking leadAngle while strafing laterally / backpedaling
                var flankSide = (Math.sin(bot.swimPhase) >= 0 ? 1 : -1);
                var strafeAng = directAngleToEnemy + flankSide * (Math.PI * 0.5);
                var moveX = Math.cos(strafeAng);
                var moveY = Math.sin(strafeAng);
                if (d < 165) {
                    moveX -= Math.cos(directAngleToEnemy) * 0.55;
                    moveY -= Math.sin(directAngleToEnemy) * 0.55;
                    var mLen = Math.hypot(moveX, moveY) || 1;
                    moveX /= mLen;
                    moveY /= mLen;
                }
                var alignDot = (typeof MovementSystem !== 'undefined' && MovementSystem && typeof MovementSystem.computeAlignmentDot === 'function')
                    ? MovementSystem.computeAlignmentDot(moveX, moveY, bot.angle || 0)
                    : (moveX * Math.cos(bot.angle || 0) + moveY * Math.sin(bot.angle || 0));
                bot._advMoveActive = true;
                bot._advMoveX = moveX;
                bot._advMoveY = moveY;
                bot._advMoveMag = 1.0;
                bot._advMoveAngle = Math.atan2(moveY, moveX);
                bot._advAlignDot = alignDot;
                bot._advSwimAlignMulti = (typeof MovementSystem !== 'undefined' && MovementSystem && typeof MovementSystem.getSwimSpeedMultiplier === 'function')
                    ? MovementSystem.getSwimSpeedMultiplier(alignDot)
                    : 0.72;
                bot._advIsStrafing = (Math.abs(alignDot) <= 0.65);
                bot._advIsBacktracking = (alignDot < -0.25);

                bot.targetAngle = leadAngle + flankSide * 0.18;
                bot.isPrimingFlank = true;
                if (d < 240 && bot.chargeMeter >= 1.0 && !bot.isDashing && bot.dashWindupTimer <= 0 && Math.random() < 0.70) {
                    if (typeof bot.dashInDirection === 'function') {
                        bot.dashInDirection(moveX, moveY);
                    } else {
                        bot.startBotDashWindup();
                    }
                }
            } else {
                bot.isPrimingFlank = false;
                var orbitAngle = Math.atan2(flankAimY - bot.y, flankAimX - bot.x);
                var flankMoveX = Math.cos(orbitAngle);
                var flankMoveY = Math.sin(orbitAngle);
                var fAlignDot = (typeof MovementSystem !== 'undefined' && MovementSystem && typeof MovementSystem.computeAlignmentDot === 'function')
                    ? MovementSystem.computeAlignmentDot(flankMoveX, flankMoveY, bot.angle || 0)
                    : (flankMoveX * Math.cos(bot.angle || 0) + flankMoveY * Math.sin(bot.angle || 0));
                bot._advMoveActive = true;
                bot._advMoveX = flankMoveX;
                bot._advMoveY = flankMoveY;
                bot._advMoveMag = 1.0;
                bot._advMoveAngle = orbitAngle;
                bot._advAlignDot = fAlignDot;
                bot._advSwimAlignMulti = (typeof MovementSystem !== 'undefined' && MovementSystem && typeof MovementSystem.getSwimSpeedMultiplier === 'function')
                    ? MovementSystem.getSwimSpeedMultiplier(fAlignDot)
                    : 0.85;
                bot._advIsStrafing = (Math.abs(fAlignDot) <= 0.65);
                bot._advIsBacktracking = (fAlignDot < -0.25);

                bot.targetAngle = leadAngle + (bot.aiAimJitter || 0);
                if (relApproachAngle >= (45 * Math.PI / 180) && relApproachAngle <= (135 * Math.PI / 180)) {
                    var headingDiff = Math.abs(normalizeAngle(bot.targetAngle - bot.angle));
                    var dashChance = (bot.archetype && typeof bot.archetype.dashChance === 'number') ? bot.archetype.dashChance : 0.75;
                    var engageDist = (bot.archetype && typeof bot.archetype.engageDist === 'number') ? bot.archetype.engageDist : 340;
                    if (d < engageDist && headingDiff < 0.45 && Math.random() < dashChance && bot.chargeMeter >= 1.0 && !bot.isDashing && bot.dashWindupTimer <= 0) {
                        if (typeof bot.dashInDirection === 'function') {
                            bot.dashInDirection(flankMoveX, flankMoveY);
                        } else {
                            bot.startBotDashWindup();
                        }
                    }
                }
            }
        }
    },

    /**
     * Inked status reaction for DefaultAI when head (segment 0) is coated in squid ink:
     * drops focus on the squid and all other entities, swims around, and turns side-to-side
     * to shake the ink off until it slides and dissolves away.
     */
    updateInkedBehavior: function(bot, dt) {
        if (!bot || !bot.isInked) return false;
        const stepDt = (dt > 0 && dt < 0.2) ? dt : 0.016;

        bot.aiTarget = null;
        bot.aiState = 0;
        bot.isPrimingFlank = false;
        bot._cachedThreatsTick = -1;
        if (bot.dashWindupTimer > 0) bot.dashWindupTimer = 0;

        if (typeof bot._inkShakeBaseAngle !== 'number') {
            bot._inkShakeBaseAngle = bot.angle || 0;
        }
        bot._inkShakePhase = (bot._inkShakePhase || 0) + stepDt * 7.6;
        bot._inkShakeWanderTimer = (bot._inkShakeWanderTimer || 0) - stepDt;
        if (bot._inkShakeWanderTimer <= 0) {
            bot._inkShakeWanderTimer = 0.50 + Math.random() * 0.45;
            bot._inkShakeBaseAngle = normalizeAngle(bot._inkShakeBaseAngle + (Math.random() - 0.5) * 1.5);
        }

        // Keep wandering swim-shake away from arena borders and obstacles
        const margin = 260;
        const maxArenaX = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        const maxArenaY = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        let avoidX = 0;
        let avoidY = 0;
        if (bot.x < margin) avoidX += (margin - bot.x) / margin;
        else if (bot.x > maxArenaX - margin) avoidX -= (bot.x - (maxArenaX - margin)) / margin;
        if (bot.y < margin) avoidY += (margin - bot.y) / margin;
        else if (bot.y > maxArenaY - margin) avoidY -= (bot.y - (maxArenaY - margin)) / margin;

        const obsList = (typeof getNearbyObstacles === 'function')
            ? getNearbyObstacles(bot.x, bot.y, 200)
            : (typeof obstacles !== 'undefined' ? obstacles : null);
        if (obsList && obsList.length > 0) {
            for (let i = 0; i < obsList.length; i++) {
                const obs = obsList[i];
                if (!obs || obs.isDead) continue;
                const dx = bot.x - obs.x;
                const dy = bot.y - obs.y;
                const dSq = dx * dx + dy * dy;
                const safeR = (obs.radius || Math.max(obs.width || 0, obs.height || 0) * 0.55) + 95;
                if (dSq < safeR * safeR && dSq > 1) {
                    const d = Math.sqrt(dSq);
                    const push = (safeR - d) / safeR;
                    avoidX += (dx / d) * push * 1.4;
                    avoidY += (dy / d) * push * 1.4;
                }
            }
        }

        if (avoidX !== 0 || avoidY !== 0) {
            const awayWallAng = Math.atan2(avoidY, avoidX);
            const diff = normalizeAngle(awayWallAng - bot._inkShakeBaseAngle);
            bot._inkShakeBaseAngle = normalizeAngle(bot._inkShakeBaseAngle + diff * Math.min(1.0, stepDt * 6.0));
        }

        bot.targetAngle = normalizeAngle(bot._inkShakeBaseAngle + Math.sin(bot._inkShakePhase) * 0.95);
        return true;
    },

    /**
     * Scans nearby squids preparing to ink (`inkState === 'PRIMING'`). Once per prime windup,
     * DefaultAI rolls a chance to notice and turn its head around / steer off the siphon's firing line.
     */
    checkSquidInkAvoidance: function(bot, dt, options) {
        if (!bot || bot.isDead || bot.isPlayer || bot.isZombie || bot.isInked) return false;
        if (typeof bot._inkAvoidTimer === 'number' && bot._inkAvoidTimer > 0) {
            bot.targetAngle = bot._inkAvoidAngle;
            return true;
        }

        const candFromOpts = (options && options.candidateSquids) ? options.candidateSquids : null;
        const listA = candFromOpts || (typeof entities !== 'undefined' ? entities : null);
        const listB = (!candFromOpts && typeof envSquids !== 'undefined') ? envSquids : null;

        const bx = bot.x, by = bot.y;
        const detectRangeSq = 540 * 540;
        const noticeChance = (options && typeof options.chance === 'number')
            ? options.chance
            : ((typeof aiDifficulty !== 'undefined' && aiDifficulty === 'simple') ? 0.25 : 0.60);

        const maxArenaX = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        const maxArenaY = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        const margin = 220;

        for (let pass = 0; pass < 2; pass++) {
            const pool = pass === 0 ? listA : listB;
            if (!pool || pool.length === 0) continue;

            for (let i = 0; i < pool.length; i++) {
                const sq = pool[i];
                if (!sq || !sq.isSquid || sq.isDead || (sq.invulnTimer > 0)) continue;
                if (sq.inkState !== 'PRIMING') continue;
                if (sq.isPlayer && typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled) continue;
                if (bot.team !== 0 && bot.team === sq.team) continue;

                const dx = bx - sq.x;
                const dy = by - sq.y;
                const dSq = dx * dx + dy * dy;
                if (dSq > detectRangeSq) continue;
                if (typeof bot.canSense === 'function' && !bot.canSense(sq)) continue;

                const sx = (typeof sq.inkSiphonX === 'number') ? sq.inkSiphonX : sq.x;
                const sy = (typeof sq.inkSiphonY === 'number') ? sq.inkSiphonY : sq.y;
                const sAng = (typeof sq.inkSiphonAngle === 'number') ? sq.inkSiphonAngle : (sq.angle || 0);
                const angFromSiphon = Math.atan2(by - sy, bx - sx);
                const relAim = normalizeAngle(angFromSiphon - sAng);
                const absRelAim = Math.abs(relAim);

                if (absRelAim > 0.90 && dSq > 220 * 220) continue;

                const primeSeq = sq._inkPrimeSeq || 0;
                if (bot._inkAvoidRolledSquid === sq && bot._inkAvoidRolledSeq === primeSeq) continue;
                bot._inkAvoidRolledSquid = sq;
                bot._inkAvoidRolledSeq = primeSeq;

                if (Math.random() < noticeChance) {
                    let evadeAng;
                    if (dSq < 250 * 250 || absRelAim < 0.35) {
                        const awayAng = angFromSiphon;
                        const needTurnBias = (Math.abs(normalizeAngle((bot.angle || 0) - awayAng)) > 1.8)
                            ? ((Math.sin(bot.swimPhase || 0) >= 0 ? 1 : -1) * 0.35)
                            : 0;
                        evadeAng = normalizeAngle(awayAng + needTurnBias);
                    } else {
                        let side = (relAim >= 0) ? 1 : -1;
                        evadeAng = normalizeAngle(sAng + side * 1.45);
                        if ((bx < margin && Math.cos(evadeAng) < 0) ||
                            (bx > maxArenaX - margin && Math.cos(evadeAng) > 0) ||
                            (by < margin && Math.sin(evadeAng) < 0) ||
                            (by > maxArenaY - margin && Math.sin(evadeAng) > 0)) {
                            side = -side;
                            evadeAng = normalizeAngle(sAng + side * 1.45);
                        }
                    }

                    if (bot.dashWindupTimer > 0) bot.dashWindupTimer = 0;
                    bot._inkAvoidTimer = 0.65;
                    bot._inkAvoidAngle = evadeAng;
                    bot.targetAngle = evadeAng;
                    return true;
                }
            }
        }
        return false;
    },

    /**
     * Zero-allocation steering avoidance around active squid ink clouds in `inkParticles`.
     * Blends proximity- and radius-weighted repulsion into `bot.targetAngle` so DefaultAI
     * whales route around ink plumes instead of charging straight through them.
     */
    applyInkCloudAvoidance: function(bot, dt, candidateInkClouds) {
        if (!bot || bot.isDead || bot.isPlayer || bot.isZombie || bot.isInked) return false;
        var pool = candidateInkClouds || (typeof inkParticles !== 'undefined' ? inkParticles : null);
        if (!pool || pool.length === 0) return false;

        var bx = bot.x;
        var by = bot.y;
        var baseHeading = (typeof bot.targetAngle === 'number') ? bot.targetAngle : (bot.angle || 0);
        var desX = Math.cos(baseHeading);
        var desY = Math.sin(baseHeading);
        var avoidX = 0;
        var avoidY = 0;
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
            var lookRSq = lookR * lookR;
            if (dSq > lookRSq) continue;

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

            if (d < 130 + cloudR && (awayX * desX + awayY * desY) < -0.25) {
                nearAhead = true;
            }
        }

        if (avoidX === 0 && avoidY === 0) return false;

        var avoidMagSq = avoidX * avoidX + avoidY * avoidY;
        if (avoidMagSq > 1e-6) {
            var avoidMag = Math.sqrt(avoidMagSq);
            var normDot = (avoidX * desX + avoidY * desY) / avoidMag;
            if (normDot < -0.78) {
                var cross = avoidX * desY - avoidY * desX;
                var tangentSide = (Math.abs(cross) > 0.05) ? (cross >= 0 ? 1 : -1) : ((Math.sin(bot.swimPhase || 0) >= 0) ? 1 : -1);
                avoidX += -desY * tangentSide * avoidMag * 0.75;
                avoidY += desX * tangentSide * avoidMag * 0.75;
            }
        }

        var margin = 220;
        var maxArenaX = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        var maxArenaY = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        var steerX = desX + avoidX;
        var steerY = desY + avoidY;
        if ((bx < margin && steerX < 0) || (bx > maxArenaX - margin && steerX > 0)) steerX = -steerX * 0.5;
        if ((by < margin && steerY < 0) || (by > maxArenaY - margin && steerY > 0)) steerY = -steerY * 0.5;

        bot.targetAngle = Math.atan2(steerY, steerX);
        if (nearAhead && bot.dashWindupTimer > 0) {
            bot.dashWindupTimer = 0;
        }
        return true;
    }
};

// Aliases for full backward compatibility
var AIFlanker = AIDefault;

if (typeof window !== 'undefined') {
    window.AIDefault = AIDefault;
    window.AIFlanker = AIDefault;
}
if (typeof global !== 'undefined') {
    global.AIDefault = AIDefault;
    global.AIFlanker = AIDefault;
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = AIDefault;
}
