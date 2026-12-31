// ============================================================================
// AI DEFAULT MODULE (js/ai/aiDefault.js)
// Core Tactical AI Behavior for Narwhals
// Supports: Predictive Lunge Leading, Evasive Backward & Forward Dodging,
// 3-Whale Focus Limit, Difficulty Scaling (Simple vs Advanced), & Zombie Avoidance
// ============================================================================

var AIDefault = {
    // Zero-allocation scratch objects for approach angle scoring & movement vectors
    _angleScoreScratch: { angle: 0, score: 0, moveX: 1, moveY: 0, alignDot: 1 },
    _angleOffsets: [0, 0.785398, -0.785398, 1.570796, -1.570796, 2.356194, -2.356194, Math.PI],
    _validTargetsScratch: [],
    _cmpOriginX: 0,
    _cmpOriginY: 0,
    _cmpDistSqToOrigin: function(a, b) {
        var bx = AIDefault._cmpOriginX;
        var by = AIDefault._cmpOriginY;
        var dax = a.x - bx;
        var day = a.y - by;
        var dbx = b.x - bx;
        var dby = b.y - by;
        return (dax * dax + day * day) - (dbx * dbx + dby * dby);
    },
    _aiEquipScratch: {
        leftWep: null,
        rightWep: null,
        primaryWep: null,
        primarySlot: null,
        thrownItem: null,
        thrownSlot: null,
        shield: null,
        shieldSlot: null,
        hasMelee: false,
        hasDualMelee: false,
        hasThrown: false,
        hasShield: false
    },
    _aiThreatScratch: {
        detected: false,
        threatX: 0,
        threatY: 0,
        threatDist: Infinity,
        threatEnt: null,
        isProjectile: false,
        isUrgent: false
    },

    /**
     * Computes effective AI mistake probability from daze continuum:
     * clamp(baseMistakeChance + dazeValue * 0.002, 0, 1).
     */
    getEffectiveMistakeChance: function(bot, baseChance) {
        if (bot && typeof bot.getEffectiveAiMistakeChance === 'function') {
            return bot.getEffectiveAiMistakeChance(baseChance);
        }
        var base = (typeof baseChance === 'number' && Number.isFinite(baseChance))
            ? baseChance
            : ((bot && typeof bot.baseMistakeChance === 'number') ? bot.baseMistakeChance : 0.08);
        var daze = bot ? Math.max(0, Math.min(100, Number(bot.dazeValue) || 0)) : 0;
        return Math.max(0, Math.min(1, base + daze * 0.002));
    },

    /**
     * Rolls for a believable human-like mistake against effectiveMistakeChance.
     * Returns null or one of: 'overcommit' | 'misread' | 'hesitate' | 'tunnel' | 'panic_reverse'.
     */
    rollMistake: function(bot, baseChance) {
        var chance = this.getEffectiveMistakeChance(bot, baseChance);
        if (Math.random() >= chance) return null;
        var r = Math.random();
        var kind;
        if (r < 0.22) kind = 'overcommit';
        else if (r < 0.44) kind = 'misread';
        else if (r < 0.66) kind = 'hesitate';
        else if (r < 0.84) kind = 'tunnel';
        else kind = 'panic_reverse';
        if (bot) bot._aiLastMistakeType = kind;
        return kind;
    },

    /**
     * Updates a bot's perception buffer with human reaction time (160-320ms base, slower when dazed).
     * First sight of a target initializes immediately so leading works without a blank startup frame.
     */
    updatePerception: function(bot, target, dt) {
        var stepDt = (dt > 0 && dt < 0.25) ? dt : 0.016;
        if (typeof bot.updateTick !== 'number' || bot._aiSimTick !== bot.updateTick) {
            bot._aiSimTime = (bot._aiSimTime || 0) + stepDt;
            if (typeof bot.updateTick === 'number') bot._aiSimTick = bot.updateTick;
        }
        var tx = target.x || 0;
        var ty = target.y || 0;
        var tvx = target.vx || 0;
        var tvy = target.vy || 0;

        if (bot._aiPerceivedTargetRef !== target) {
            bot._aiPerceivedTargetRef = target;
            bot._aiPerceivedTargetX = tx;
            bot._aiPerceivedTargetY = ty;
            bot._aiPerceivedTargetVx = tvx;
            bot._aiPerceivedTargetVy = tvy;
            var initDelay = (typeof bot.aiReactionTimeBase === 'number') ? bot.aiReactionTimeBase : 0.22;
            bot._aiPerceivedRefreshAt = bot._aiSimTime + initDelay;
            return;
        }

        if (bot._aiSimTime >= (bot._aiPerceivedRefreshAt || 0)) {
            bot._aiPerceivedTargetX = tx;
            bot._aiPerceivedTargetY = ty;
            bot._aiPerceivedTargetVx = tvx;
            bot._aiPerceivedTargetVy = tvy;
            var baseDelay = (typeof bot.aiReactionTimeBase === 'number') ? bot.aiReactionTimeBase : 0.22;
            var daze = Math.max(0, Math.min(100, Number(bot.dazeValue) || 0));
            var dazeSlow = 1.0 + daze * 0.004;
            bot._aiPerceivedRefreshAt = bot._aiSimTime + baseDelay * dazeSlow;
        }
    },

    /**
     * Shared Advanced Movement vector application helper reusing MovementSystem alignment physics.
     */
    applyAdvMove: function(bot, moveX, moveY, mag) {
        var len = Math.sqrt(moveX * moveX + moveY * moveY);
        var nx = len > 1e-6 ? moveX / len : Math.cos(bot.angle || 0);
        var ny = len > 1e-6 ? moveY / len : Math.sin(bot.angle || 0);
        var m = (typeof mag === 'number') ? Math.max(0, Math.min(1, mag)) : 1.0;
        var hasMs = (typeof MovementSystem !== 'undefined' && MovementSystem);
        var alignDot = (hasMs && typeof MovementSystem.computeAlignmentDot === 'function')
            ? MovementSystem.computeAlignmentDot(nx, ny, bot.angle || 0)
            : (nx * Math.cos(bot.angle || 0) + ny * Math.sin(bot.angle || 0));
        var swimMulti = (hasMs && typeof MovementSystem.getSwimSpeedMultiplier === 'function')
            ? MovementSystem.getSwimSpeedMultiplier(alignDot)
            : 0.78;
        bot._advMoveActive = true;
        bot._advMoveX = nx;
        bot._advMoveY = ny;
        bot._advMoveMag = m;
        bot._advMoveAngle = Math.atan2(ny, nx);
        bot._advAlignDot = alignDot;
        bot._advSwimAlignMulti = swimMulti;
        bot._advIsStrafing = (Math.abs(alignDot) <= 0.65);
        bot._advIsBacktracking = (alignDot < -0.25);
        return alignDot;
    },

    /**
     * Scores 8 candidate movement directions relative to the target, favoring flank/side-body
     * exposure, clear obstacle/border lanes, and separation from secondary nearby threats.
     * Reuses a pre-allocated scratch object (zero allocations).
     */
    evaluateApproachAngles: function(bot, target, d, trackedThreats, isTunnelVision) {
        var out = this._angleScoreScratch;
        var directAng = Math.atan2((target.y || 0) - (bot.y || 0), (target.x || 0) - (bot.x || 0));
        var targetAng = target.angle || 0;
        var botAng = bot.angle || 0;
        var lookDist = 175;
        var margin = 240;
        var arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        var arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        var candObs = (typeof getNearbyObstacles === 'function') ? getNearbyObstacles(bot.x, bot.y, 260) : (typeof obstacles !== 'undefined' ? obstacles : null);
        var hasMines = (typeof navalMines !== 'undefined' && navalMines && navalMines.length > 0);
        var hasGrabbables = (typeof grabbableItems !== 'undefined' && grabbableItems && grabbableItems.length > 0);
        var isInkBlind = (typeof bot.getHeadInkEffectStrength === 'function' && bot.getHeadInkEffectStrength() > 0.15);
        var hasMs = (typeof MovementSystem !== 'undefined' && MovementSystem);

        var bestScore = -Infinity;
        var bestAng = directAng;
        var bestMx = Math.cos(directAng);
        var bestMy = Math.sin(directAng);
        var bestAlign = 1;

        var offsets = this._angleOffsets;
        for (var i = 0; i < offsets.length; i++) {
            var candAng = normalizeAngle(directAng + offsets[i]);
            var mx = Math.cos(candAng);
            var my = Math.sin(candAng);
            var px = bot.x + mx * lookDist;
            var py = bot.y + my * lookDist;
            var score = 0;

            // Evaluate resulting angle relative to target facing: favor flank / side exposure while staying willing to challenge
            var angFromTarget = Math.atan2(py - target.y, px - target.x);
            var relFromTarget = Math.abs(normalizeAngle(angFromTarget - targetAng));
            if (relFromTarget >= 0.87 && relFromTarget <= 2.27) {
                score += 160; // flank / side-body bonus
            } else if (relFromTarget < 0.55) {
                score -= 60; // mild head-on tusk clash penalty (still willing to contest)
            } else if (relFromTarget > 2.45) {
                score += 100; // rear exposure bonus
            }

            // Aggressive close-quarters sparring distance (~140..180px)
            var nextDist = Math.sqrt((px - target.x) * (px - target.x) + (py - target.y) * (py - target.y));
            var distErr = Math.abs(nextDist - 155);
            score -= distErr * 0.50;

            // Arena border clearance penalty
            if (px < margin || px > arenaW - margin || py < margin || py > arenaH - margin) {
                score -= 420;
            }

            // Obstacle clearance penalty
            if (candObs && candObs.length > 0) {
                for (var oi = 0; oi < candObs.length; oi++) {
                    var obs = candObs[oi];
                    if (!obs || obs.isDead) continue;
                    var obsR = (obs.radius || Math.max(obs.width || 0, obs.height || 0) * 0.5) + 55;
                    var odx = px - obs.x;
                    var ody = py - obs.y;
                    if (odx * odx + ody * ody < obsR * obsR) score -= 360;
                }
            }

            // Mine clearance penalty (skip when tunnel-visioned by a mistake)
            if ((hasMines || hasGrabbables) && !isTunnelVision) {
                if (hasMines) {
                    for (var mi = 0; mi < navalMines.length; mi++) {
                        var mine = navalMines[mi];
                        if (!mine || mine.isDead || mine.exploded) continue;
                        var mdx = px - mine.x;
                        var mdy = py - mine.y;
                        if (mdx * mdx + mdy * mdy < 160 * 160) score -= mine.isArmed ? 700 : 220;
                    }
                }
                if (hasGrabbables && !isInkBlind) {
                    for (var gi = 0; gi < grabbableItems.length; gi++) {
                        var gItem = grabbableItems[gi];
                        if (!gItem || gItem.isDead || gItem.isExploded) continue;
                        if (!gItem.isArmed && gItem.state !== 'armed') continue;
                        var gdx = px - gItem.x;
                        var gdy = py - gItem.y;
                        if (gdx * gdx + gdy * gdy < 160 * 160) score -= 700;
                    }
                }
            }

            // Lightly steer away from crowding secondary threats without fleeing FFA brawls
            if (trackedThreats && trackedThreats.length > 1 && !isTunnelVision) {
                for (var ti = 0; ti < trackedThreats.length; ti++) {
                    var other = trackedThreats[ti];
                    if (!other || other === target || other === bot || other.isDead) continue;
                    var tdx = px - other.x;
                    var tdy = py - other.y;
                    var tdSq = tdx * tdx + tdy * tdy;
                    if (tdSq < 190 * 190) score -= (190 - Math.sqrt(tdSq)) * 0.55;
                }
            }

            // Slight swim-speed efficiency tie-breaker via MovementSystem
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
    },

    /**
     * Checks whether the bot should disengage / backstrafe from a bad situation:
     * - Outnumbered in close range (>= 2 threats within 360px)
     * - High dazeValue (>= 50)
     * - Trapped near arena borders or obstacles/mines
     * - Low dash charges while opponent is lunging / telegraphing
     */
    evaluateDisengageNeed: function(bot, target, d, trackedThreats, isTunnelVision) {
        if (!bot || !target) return false;
        // High daze prompts defensive reset/backstrafe
        if ((bot.dazeValue || 0) >= 50) return true;

        // Low charges while opponent is actively telegraphing or dashing close
        var targetAggressive = Boolean((target.dashWindupTimer && target.dashWindupTimer > 0) || target.isDashing);
        if ((bot.chargeMeter || 0) < 1.0 && targetAggressive && d < 320) return true;

        // Outnumbered in close range (ignored during tunnel-vision mistake)
        if (!isTunnelVision && trackedThreats && trackedThreats.length >= 2) {
            var closeCount = 0;
            for (var i = 0; i < trackedThreats.length; i++) {
                var th = trackedThreats[i];
                if (!th || th === bot || th.isDead) continue;
                var dx = th.x - bot.x;
                var dy = th.y - bot.y;
                if (dx * dx + dy * dy < 280 * 280) closeCount++;
            }
            if (closeCount >= 2) return true;
        }

        // Trapped near arena border with opponent close
        var margin = 160;
        var arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        var arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        var nearWall = (bot.x < margin || bot.x > arenaW - margin || bot.y < margin || bot.y > arenaH - margin);
        if (nearWall && d < 220) return true;

        return false;
    },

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
                if (other.isSquid && other.isHiding) continue;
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
            // General fallback for arbitrary maxCount (zero-allocation scratch buffer + static comparator)
            var valid = this._validTargetsScratch;
            valid.length = 0;
            for (var j = 0; j < list.length; j++) {
                var cand = list[j];
                if (!cand || cand === bot || cand.isDead || cand.invulnTimer > 0) continue;
                if (cand.isSquid && cand.isHiding) continue;
                if (cand.isPlayer && typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled) continue;
                if (bot && bot.team !== 0 && bot.team === cand.team) continue;
                if (bot && typeof bot.canSense === 'function' && !bot.canSense(cand)) continue;
                valid.push(cand);
            }
            if (valid.length > maxCount) {
                AIDefault._cmpOriginX = bx;
                AIDefault._cmpOriginY = by;
                valid.sort(AIDefault._cmpDistSqToOrigin);
                valid.length = maxCount;
            }
            for (var k = 0; k < valid.length; k++) {
                result.push(valid[k]);
            }
            valid.length = 0;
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

        // Deal with at most attentionCap whales at once (default 3)
        var cap = (bot && typeof bot.aiAttentionCap === 'number' && bot.aiAttentionCap > 0) ? bot.aiAttentionCap : 3;
        var trackedThreats = this.getTrackedThreats(bot, candidateEntities, cap);
        if (trackedThreats.length === 0) return null;

        var dodgeChance = (typeof options.dodgeChance === 'number')
            ? options.dodgeChance
            : (bot && bot.isRobo && typeof roboAiDodgeChance !== 'undefined')
                ? roboAiDodgeChance
                : ((typeof defaultAiDodgeChance !== 'undefined')
                    ? Math.min(defaultAiDodgeChance, 0.58)
                    : 0.55);

        return dodger.evaluateAndDodge(bot, trackedThreats, dt, {
            dodgeChance: dodgeChance,
            maxDetectionDist: options.maxDetectionDist || 380,
            criticalImpactTime: options.criticalImpactTime || 0.32,
            criticalDistance: options.criticalDistance || 240,
            bypassReactionDelay: Boolean(options.bypassReactionDelay),
            instantDash: Boolean(options.instantDash),
            noMistakes: Boolean(options.noMistakes),
            baseMistakeChance: options.baseMistakeChance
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
                var d = Math.sqrt((bot.x - other.x) * (bot.x - other.x) + (bot.y - other.y) * (bot.y - other.y));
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
     * Tactical Combat Steering, Active Sparring Loop, Backstrafing, Lateral Dashing & Disengage.
     * Simple difficulty disables leading, flanking, sparring, and head-on slipping (direct pursuit).
     * Advanced difficulty enables velocity leading, angle scoring, sparring states, and human mistakes.
     */
    updateCombatTactics: function(bot, dt, directAngleToEnemy, d) {
        var target = bot.aiTarget;
        if (!target || target.isDead || bot.isAiDazeLocked) return;

        var stepDt = (dt > 0 && dt < 0.25) ? dt : 0.016;
        var isSimple = (typeof aiDifficulty !== 'undefined' && aiDifficulty === 'simple');

        // Simple Difficulty: Straightforward pursuit, no leading, no flanking, no head-on slip, no tusk swipe
        if (isSimple) {
            bot.isPrimingFlank = false;
            bot._tuskSwipeTimer = 0;
            bot.targetAngle = directAngleToEnemy + (bot.aiAimJitter || 0);
            var simpleHeadingDiff = Math.abs(normalizeAngle(bot.targetAngle - bot.angle));
            if (d < (bot.archetype ? bot.archetype.engageDist : 340) && simpleHeadingDiff < 0.45 && Math.random() < 0.60 && !bot.isDashing && bot.dashWindupTimer <= 0 && bot.chargeMeter >= 1.0) {
                bot.startBotDashWindup();
            }
            return;
        }

        // Update perception buffer (160-320ms base reaction delay, slower when dazed)
        this.updatePerception(bot, target, stepDt);
        var pTx = (typeof bot._aiPerceivedTargetX === 'number') ? bot._aiPerceivedTargetX : target.x;
        var pTy = (typeof bot._aiPerceivedTargetY === 'number') ? bot._aiPerceivedTargetY : target.y;
        var pVx = (typeof bot._aiPerceivedTargetVx === 'number') ? bot._aiPerceivedTargetVx : (target.vx || 0);
        var pVy = (typeof bot._aiPerceivedTargetVy === 'number') ? bot._aiPerceivedTargetVy : (target.vy || 0);

        var isTargetZombie = Boolean(target.isZombie || target.isTransforming);

        // Predictive Lead Calculation using perceived velocity
        var dashSpeed = (typeof advDashThrust !== 'undefined' ? advDashThrust : 1040) * 0.85;
        var leadTime = Math.min(0.40, Math.max(0.06, d / Math.max(300, dashSpeed)));
        var leadTargetX = pTx + pVx * leadTime;
        var leadTargetY = pTy + pVy * leadTime;
        var leadAngle = Math.atan2(leadTargetY - bot.y, leadTargetX - bot.x);

        // Occasional close-quarters side-to-side tusk sword swipe (40% likely when cramped/cornered)
        // Skilled AI weapon & shield combat (swords, axes, flails, thrown weapons, shields)
        if (!target.isMothership && typeof this.updateWeaponAndShieldCombat === 'function') {
            if (this.updateWeaponAndShieldCombat(bot, stepDt, directAngleToEnemy, leadAngle, d, target)) {
                return;
            }
        }

        // Tuskless unarmed whale avoids bare-tusk lunge spam
        if (bot.hasTusk === false && !target.isMothership) {
            var evadeR = 230;
            var eDirX = Math.cos(directAngleToEnemy);
            var eDirY = Math.sin(directAngleToEnemy);
            if (!bot._aiSparSide) bot._aiSparSide = (Math.sin(bot.swimPhase || 0) >= 0 ? 1 : -1);
            var ePerpX = -eDirY * bot._aiSparSide;
            var ePerpY = eDirX * bot._aiSparSide;
            var eRadial = (d < evadeR) ? -0.65 : ((d > evadeR + 120) ? 0.45 : 0.0);
            bot.targetAngle = leadAngle;
            this.applyAdvMove(bot, eDirX * eRadial + ePerpX * 0.85, eDirY * eRadial + ePerpY * 0.85, 0.95);
            return;
        }

        var isCramped = (!isTargetZombie && !target.isMothership && typeof this.isCrampedOrCornered === 'function')
            ? this.isCrampedOrCornered(bot, target, d)
            : false;
        if (!isTargetZombie && !target.isMothership && typeof this.updateTuskSwipe === 'function') {
            if (this.updateTuskSwipe(bot, stepDt, directAngleToEnemy, leadAngle, d, target, isCramped)) {
                return;
            }
        } else if (bot._tuskSwipeTimer > 0) {
            bot._tuskSwipeTimer = 0;
        }

        // Follow-up concussive strike pursuit when AI detects it has dazed the opponent
        if (!isTargetZombie && !target.isMothership && typeof this.updateConcussiveFollowup === 'function') {
            if (this.updateConcussiveFollowup(bot, stepDt, directAngleToEnemy, leadAngle, d, target)) {
                return;
            }
        }

        // Acrobatic rolls, pirouettes, corkscrew feints & backflip dodges for Advanced AI
        if (!isTargetZombie && !target.isMothership && typeof this.updateAcrobatics === 'function') {
            if (this.updateAcrobatics(bot, stepDt, directAngleToEnemy, leadAngle, d, target, isCramped)) {
                return;
            }
        } else if (bot._acroType) {
            bot._acroType = null;
            bot._acroTimer = 0;
            bot._acroRollVisual = 0;
        }

        if (isTargetZombie) {
            // Defensive Zombie Tactics (unchanged semantics with directional windups)
            var angleZombieToMe = Math.atan2(bot.y - target.y, bot.x - target.x);
            var zombieAimDiff = Math.abs(normalizeAngle(target.angle - angleZombieToMe));
            var isZombieChargingMe = zombieAimDiff < (60 * Math.PI / 180);

            var spineIdx = Math.min(target.nodes.length - 1, Math.max(2, Math.floor(target.nodes.length * 0.55)));
            var targetNode = target.nodes[spineIdx] || target;
            var perpDir = (Math.sin(bot.swimPhase) >= 0 ? 1 : -1) * (Math.PI / 2);
            var flankAimX = targetNode.x + pVx * (leadTime * 0.6) + Math.cos(target.angle + perpDir) * 125;
            var flankAimY = targetNode.y + pVy * (leadTime * 0.6) + Math.sin(target.angle + perpDir) * 125;
            var relApproachAngle = Math.abs(normalizeAngle(directAngleToEnemy - target.angle));

            if (isZombieChargingMe && d < 340) {
                var dodgeSide = (Math.sin(bot.swimPhase) >= 0 ? 1 : -1) * 1.55;
                var dodgeAng = target.angle + dodgeSide;
                this.applyAdvMove(bot, Math.cos(dodgeAng), Math.sin(dodgeAng), 1.0);
                bot.targetAngle = leadAngle;
                if (d < 210 && bot.chargeMeter >= 1.0 && !bot.isDashing && bot.dashWindupTimer <= 0 && Math.random() < 0.40) {
                    if (typeof bot.startBotDashWindupInDirection === 'function') {
                        bot.startBotDashWindupInDirection(Math.cos(dodgeAng), Math.sin(dodgeAng));
                    } else {
                        bot.startBotDashWindup();
                    }
                }
            } else {
                bot.targetAngle = Math.atan2(flankAimY - bot.y, flankAimX - bot.x) + (bot.aiAimJitter || 0);
                if (relApproachAngle >= (50 * Math.PI / 180) && relApproachAngle <= (140 * Math.PI / 180)) {
                    var headingDiffZ = Math.abs(normalizeAngle(bot.targetAngle - bot.angle));
                    if (d < 330 && headingDiffZ < 0.40 && Math.random() < 0.65 && !bot.isDashing && bot.dashWindupTimer <= 0 && bot.chargeMeter >= 1.0) {
                        bot.startBotDashWindup();
                    }
                }
            }
            return;
        }

        // Advance active mistake / hesitation timers
        if ((bot._aiHesitationTimer || 0) > 0) {
            bot._aiHesitationTimer = Math.max(0, bot._aiHesitationTimer - stepDt);
        }
        if ((bot._aiMistakeTimer || 0) > 0) {
            bot._aiMistakeTimer = Math.max(0, bot._aiMistakeTimer - stepDt);
            if (bot._aiMistakeTimer <= 0) {
                bot._aiMistakeActive = null;
                bot._aiMistakeAngleOffset = 0;
            }
        }
        bot._aiMistakeCooldown = Math.max(0, (bot._aiMistakeCooldown || 0) - stepDt);

        // Periodic mistake roll scaled by dazeValue * 0.002
        if (bot._aiMistakeCooldown <= 0 && !bot._aiMistakeActive) {
            var rolled = this.rollMistake(bot);
            if (rolled) {
                bot._aiMistakeActive = rolled;
                bot._aiMistakeTimer = (rolled === 'tunnel') ? 0.90 : 0.45;
                bot._aiMistakeCooldown = 0.75 + Math.random() * 0.55;
                if (rolled === 'hesitate') {
                    bot._aiHesitationTimer = 0.18 + Math.random() * 0.22;
                } else if (rolled === 'misread') {
                    bot._aiMistakeAngleOffset = (Math.random() < 0.5 ? -1 : 1) * (0.22 + Math.random() * 0.22);
                }
            } else {
                bot._aiMistakeCooldown = 0.35 + Math.random() * 0.25;
            }
        }

        var activeMistake = bot._aiMistakeActive || null;
        var isTunnelVision = (activeMistake === 'tunnel');
        var aimErr = (activeMistake === 'misread') ? (bot._aiMistakeAngleOffset || 0) : 0;

        // Track limited threats (attention bandwidth cap)
        var attentionCap = (typeof bot.aiAttentionCap === 'number') ? bot.aiAttentionCap : 3;
        var trackedThreats = (typeof this.getTrackedThreats === 'function')
            ? this.getTrackedThreats(bot, (typeof entities !== 'undefined' ? entities : []), attentionCap)
            : null;

        // Evaluate disengage condition
        var shouldDisengage = this.evaluateDisengageNeed(bot, target, d, trackedThreats, isTunnelVision);

        // Mutual head-on check
        var angleTargetToBot = Math.atan2(bot.y - target.y, bot.x - target.x);
        var targetPointingAtBot = Math.abs(normalizeAngle((target.angle || 0) - angleTargetToBot));
        var botPointingAtTarget = Math.abs(normalizeAngle((bot.angle || 0) - directAngleToEnemy));
        var isMutualHeadOn = (targetPointingAtBot < 0.60) && (botPointingAtTarget < 0.60);

        // Update sparring state machine timers & aggressive transitions
        bot._aiSparTimer = (bot._aiSparTimer || 0) - stepDt;
        bot._aiDisengageCooldown = Math.max(0, (bot._aiDisengageCooldown || 0) - stepDt);
        bot._aiSparFeintPhase = (bot._aiSparFeintPhase || 0) + stepDt * 3.8;
        if (!bot._aiSparSide) bot._aiSparSide = (Math.sin(bot.swimPhase || 0) >= 0 ? 1 : -1);

        var curState = bot._aiSparState || 'SPACING';
        if (shouldDisengage && curState !== 'DISENGAGE' && bot._aiDisengageCooldown <= 0) {
            curState = 'DISENGAGE';
            bot._aiSparTimer = 0.25 + Math.random() * 0.14;
            bot._aiDisengageCooldown = 1.45 + Math.random() * 0.65;
        } else if (curState === 'DISENGAGE' && bot._aiSparTimer <= 0) {
            curState = 'PROBE';
            bot._aiSparTimer = 0.50 + Math.random() * 0.35;
        } else if (bot._aiSparTimer <= 0) {
            bot._aiSparSide = (Math.random() < 0.45) ? -bot._aiSparSide : bot._aiSparSide;
            if (activeMistake === 'overcommit' && d < 420) {
                curState = 'PROBE';
                bot._aiSparTimer = 0.45 + Math.random() * 0.30;
            } else if (isMutualHeadOn && d < 360) {
                var rHo = Math.random();
                if (rHo < 0.46) curState = 'PROBE';
                else if (rHo < 0.76) curState = 'SIDEDASH';
                else if (rHo < 0.90) curState = 'SPACING';
                else curState = 'BACKSTRAFE';
                bot._aiSparTimer = 0.32 + Math.random() * 0.34;
            } else if (d < 175) {
                var rClose = Math.random();
                if (rClose < 0.50) curState = 'PROBE';
                else if (rClose < 0.75) curState = 'SIDEDASH';
                else curState = 'BACKSTRAFE';
                bot._aiSparTimer = 0.28 + Math.random() * 0.28;
            } else if (d < 340) {
                var rMid = Math.random();
                if (rMid < 0.62) curState = 'PROBE';
                else if (rMid < 0.80) curState = 'SPACING';
                else if (rMid < 0.92) curState = 'SIDEDASH';
                else curState = 'BACKSTRAFE';
                bot._aiSparTimer = 0.40 + Math.random() * 0.45;
            } else {
                curState = (Math.random() < 0.72) ? 'PROBE' : 'SPACING';
                bot._aiSparTimer = 0.45 + Math.random() * 0.45;
            }
        }
        bot._aiSparState = curState;

        // If hesitating from a human mistake roll, briefly coast/hold angle before committing
        if ((bot._aiHesitationTimer || 0) > 0) {
            bot.isPrimingFlank = false;
            bot.targetAngle = leadAngle + aimErr;
            this.applyAdvMove(bot, Math.cos(bot.angle || 0), Math.sin(bot.angle || 0), 0.15);
            return;
        }

        // Scored approach vector (zero allocations)
        var bestApproach = this.evaluateApproachAngles(bot, target, d, trackedThreats, isTunnelVision);
        var dirToX = Math.cos(directAngleToEnemy);
        var dirToY = Math.sin(directAngleToEnemy);
        var perpX = -dirToY * bot._aiSparSide;
        var perpY = dirToX * bot._aiSparSide;
        var canWindup = (bot.chargeMeter >= 1.0 && !bot.isDashing && !bot.isRetracting && bot.dashWindupTimer <= 0 && (!bot.retractWindupTimer || bot.retractWindupTimer <= 0));
        var dashChance = (bot.archetype && typeof bot.archetype.dashChance === 'number') ? bot.archetype.dashChance : 0.75;
        var engageDist = (bot.archetype && typeof bot.archetype.engageDist === 'number') ? bot.archetype.engageDist : 340;
        var moveX = bestApproach.moveX;
        var moveY = bestApproach.moveY;
        var moveMag = 1.0;

        if (curState === 'DISENGAGE') {
            // Brief tactical backstrafe reset while keeping tusk aimed aggressively at opponent
            moveX = -dirToX * 0.65 + perpX * 0.76;
            moveY = -dirToY * 0.65 + perpY * 0.76;
            moveMag = 1.0;
            bot.isPrimingFlank = false;
            bot.targetAngle = leadAngle + aimErr;
            this.applyAdvMove(bot, moveX, moveY, moveMag);

            if (canWindup && d < 240 && Math.random() < 0.18) {
                var backDirX = -Math.cos(bot.angle || 0);
                var backDirY = -Math.sin(bot.angle || 0);
                if (typeof bot.startBotDashWindupInDirection === 'function') {
                    bot.startBotDashWindupInDirection(backDirX, backDirY);
                } else if (typeof bot.startBotRetractWindup === 'function') {
                    bot.startBotRetractWindup();
                }
            }
            return;
        }

        if (curState === 'BACKSTRAFE') {
            // Short diagonal backstrafe off centerline to bait a lunge before counter-attacking
            var feintWeave = Math.sin(bot._aiSparFeintPhase) * 0.22;
            moveX = -dirToX * 0.45 + perpX * (0.88 + feintWeave);
            moveY = -dirToY * 0.45 + perpY * (0.88 + feintWeave);
            moveMag = 0.96;
            bot.isPrimingFlank = true;
            bot.targetAngle = leadAngle + aimErr;
            this.applyAdvMove(bot, moveX, moveY, moveMag);

            if (canWindup && activeMistake === 'panic_reverse' && d < 260) {
                if (typeof bot.startBotDashWindupInDirection === 'function') {
                    bot.startBotDashWindupInDirection(-Math.cos(bot.angle || 0), -Math.sin(bot.angle || 0));
                }
            }
            return;
        }

        if (curState === 'SIDEDASH') {
            // Aggressive lateral flank-cut relative to target to open a strike angle
            if (d < 155) {
                moveX = perpX * 0.92 - dirToX * 0.36;
                moveY = perpY * 0.92 - dirToY * 0.36;
            } else {
                moveX = perpX * 0.85 + dirToX * 0.48;
                moveY = perpY * 0.85 + dirToY * 0.48;
            }
            bot.isPrimingFlank = true;
            bot.targetAngle = leadAngle + bot._aiSparSide * 0.14 + aimErr;
            this.applyAdvMove(bot, moveX, moveY, 1.0);

            if (canWindup && d < 320) {
                if (activeMistake === 'panic_reverse') {
                    if (typeof bot.startBotDashWindupInDirection === 'function') {
                        bot.startBotDashWindupInDirection(-Math.cos(bot.angle || 0), -Math.sin(bot.angle || 0));
                    }
                } else {
                    var sdAng = Math.atan2(perpY, perpX) + aimErr;
                    if (typeof bot.startBotDashWindupInDirection === 'function') {
                        bot.startBotDashWindupInDirection(Math.cos(sdAng), Math.sin(sdAng));
                    } else if (typeof bot.dashInDirection === 'function') {
                        bot.dashInDirection(Math.cos(sdAng), Math.sin(sdAng));
                    }
                }
            }
            return;
        }

        if (curState === 'PROBE') {
            // Aggressive probing thrust / flank lunge along scored approach or lead angle
            var spineIdxP = Math.min(target.nodes.length - 1, Math.floor(target.nodes.length * 0.60));
            var targetNodeP = target.nodes[spineIdxP] || target;
            var flankAimXP = targetNodeP.x + pVx * (leadTime * 0.65) + Math.cos(target.angle + bot._aiSparSide * Math.PI * 0.5) * 48;
            var flankAimYP = targetNodeP.y + pVy * (leadTime * 0.65) + Math.sin(target.angle + bot._aiSparSide * Math.PI * 0.5) * 48;
            if (isMutualHeadOn && d < 360 && activeMistake !== 'overcommit') {
                // Step off the opponent's tusk centerline while closing aggressively at a diagonal flank cut
                moveX = dirToX * 0.56 + perpX * 0.82;
                moveY = dirToY * 0.56 + perpY * 0.82;
            } else {
                var probeAng = (activeMistake === 'overcommit' || d > 260) ? leadAngle : Math.atan2(flankAimYP - bot.y, flankAimXP - bot.x);
                moveX = Math.cos(probeAng);
                moveY = Math.sin(probeAng);
            }
            bot.isPrimingFlank = isMutualHeadOn;
            bot.targetAngle = leadAngle + (bot.aiAimJitter || 0) + aimErr;
            this.applyAdvMove(bot, moveX, moveY, 1.0);

            var headingDiffP = Math.abs(normalizeAngle(bot.targetAngle - (bot.angle || 0)));
            var relApproachP = Math.abs(normalizeAngle(directAngleToEnemy - (target.angle || 0)));
            var isFlankAngle = (relApproachP >= (35 * Math.PI / 180) && relApproachP <= (145 * Math.PI / 180));
            var lungeProb = (isFlankAngle || activeMistake === 'overcommit') ? dashChance : (dashChance * 0.72);
            if (canWindup && d < engageDist && headingDiffP < 0.62 && Math.random() < lungeProb) {
                if (typeof bot.startBotDashWindupInDirection === 'function') {
                    bot.startBotDashWindupInDirection(Math.cos(bot.angle || 0), Math.sin(bot.angle || 0));
                } else {
                    bot.startBotDashWindup();
                }
            }
            return;
        }

        // Default: SPACING / pressing forward into duel range with subtle lateral weave
        bot.isPrimingFlank = isMutualHeadOn;
        var weave = Math.sin(bot._aiSparFeintPhase) * 0.28;
        if (isMutualHeadOn && d < 480) {
            moveX = perpX * 0.84 + dirToX * 0.34;
            moveY = perpY * 0.84 + dirToY * 0.34;
        } else {
            moveX = bestApproach.moveX + dirToX * 0.45 + perpX * weave;
            moveY = bestApproach.moveY + dirToY * 0.45 + perpY * weave;
        }
        bot.targetAngle = leadAngle + (bot.aiAimJitter || 0) + aimErr;
        this.applyAdvMove(bot, moveX, moveY, 1.0);

        if (d < 290 && canWindup && Math.random() < (isMutualHeadOn ? 0.55 : 0.40)) {
            if (isMutualHeadOn && Math.random() < 0.55) {
                if (typeof bot.startBotDashWindupInDirection === 'function') {
                    bot.startBotDashWindupInDirection(perpX, perpY);
                } else {
                    bot.startBotDashWindup();
                }
            } else if (typeof bot.startBotDashWindupInDirection === 'function') {
                bot.startBotDashWindupInDirection(Math.cos(bot.angle || 0), Math.sin(bot.angle || 0));
            } else {
                bot.startBotDashWindup();
            }
        }
    },

    /**
     * Detects cramped or cornered close-quarters situations where escape is restricted:
     * near arena walls/corners, boxed by obstacles, surrounded by nearby threats, or near mines.
     */
    isCrampedOrCornered: function(bot, target, d) {
        if (!bot) return false;
        var margin = 280;
        var cornerMargin = 340;
        var arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        var arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        var nearX = (bot.x < margin || bot.x > arenaW - margin);
        var nearY = (bot.y < margin || bot.y > arenaH - margin);
        if (nearX || nearY) return true;
        if ((bot.x < cornerMargin || bot.x > arenaW - cornerMargin) && (bot.y < cornerMargin || bot.y > arenaH - cornerMargin)) {
            return true;
        }

        // Boxed in by a nearby SeaObstacle
        var candObs = (typeof getNearbyObstacles === 'function') ? getNearbyObstacles(bot.x, bot.y, 190) : (typeof obstacles !== 'undefined' ? obstacles : null);
        if (candObs && candObs.length > 0) {
            for (var oi = 0; oi < candObs.length; oi++) {
                var obs = candObs[oi];
                if (!obs || obs.isDead) continue;
                var obsR = (obs.radius || Math.max(obs.width || 0, obs.height || 0) * 0.5) + 115;
                var odx = bot.x - obs.x;
                var ody = bot.y - obs.y;
                if (odx * odx + ody * ody < obsR * obsR) return true;
            }
        }

        // Crowded / surrounded by multiple close threats
        var cap = (typeof bot.aiAttentionCap === 'number' && bot.aiAttentionCap > 0) ? bot.aiAttentionCap : 3;
        var threats = (typeof this.getTrackedThreats === 'function')
            ? this.getTrackedThreats(bot, (typeof entities !== 'undefined' ? entities : []), cap)
            : null;
        if (threats && threats.length >= 2) {
            var closeThreats = 0;
            for (var ti = 0; ti < threats.length; ti++) {
                var th = threats[ti];
                if (!th || th === bot || th.isDead) continue;
                var tdx = bot.x - th.x;
                var tdy = bot.y - th.y;
                if (tdx * tdx + tdy * tdy < 290 * 290) closeThreats++;
            }
            if (closeThreats >= 2) return true;
        }

        // Hemmed in by nearby naval mines or armed mini mines
        if (typeof navalMines !== 'undefined' && navalMines && navalMines.length > 0) {
            for (var mi = 0; mi < navalMines.length; mi++) {
                var mine = navalMines[mi];
                if (!mine || mine.isDead || mine.exploded) continue;
                var mdx = bot.x - mine.x;
                var mdy = bot.y - mine.y;
                if (mdx * mdx + mdy * mdy < 210 * 210) return true;
            }
        }
        var isInkBlind = (typeof bot.getHeadInkEffectStrength === 'function' && bot.getHeadInkEffectStrength() > 0.15);
        if (!isInkBlind && typeof grabbableItems !== 'undefined' && grabbableItems && grabbableItems.length > 0) {
            for (var gi = 0; gi < grabbableItems.length; gi++) {
                var gItem = grabbableItems[gi];
                if (!gItem || gItem.isDead || gItem.isExploded) continue;
                if (!gItem.isArmed && gItem.state !== 'armed') continue;
                var gdx = bot.x - gItem.x;
                var gdy = bot.y - gItem.y;
                if (gdx * gdx + gdy * gdy < 210 * 210) return true;
            }
        }
        return false;
    },

    /**
     * When an Advanced AI detects a dazed opponent (either one it concussed in a tusk clash
     * OR another visibly dazed whale >= 30% daze), it stays aware of incoming third-party threats
     * and commits 1-2 tight-circling concussive follow-up strikes (alternating sword sweeps and
     * short tusk bashes into the opponent's tusk) before switching to body-slice finishing once
     * stunned (>= 80 / tone-lost) or after completing its follow-ups.
     *
     * @returns {boolean} True when actively executing a concussive follow-up strike this tick.
     */
    updateConcussiveFollowup: function(bot, dt, directAngleToEnemy, leadAngle, d, target) {
        if (!bot || !target || target.isDead || target.isMothership) {
            if (bot) {
                bot._aiConcussTarget = null;
                bot._aiConcussFollowupsLeft = 0;
                bot._aiConcussWindowTimer = 0;
            }
            return false;
        }
        var stepDt = (dt > 0 && dt < 0.25) ? dt : 0.016;
        if (bot.isAiDazeLocked || bot.isInked || bot.isZombie || bot.isRobo) {
            bot._aiConcussFollowupsLeft = 0;
            bot._aiConcussWindowTimer = 0;
            return false;
        }

        // Clear stale combo if target changed
        if (bot._aiConcussTarget && bot._aiConcussTarget !== target) {
            bot._aiConcussTarget = null;
            bot._aiConcussFollowupsLeft = 0;
            bot._aiConcussWindowTimer = 0;
        }

        if ((bot._aiConcussWindowTimer || 0) > 0) {
            bot._aiConcussWindowTimer = Math.max(0, bot._aiConcussWindowTimer - stepDt);
            if (bot._aiConcussWindowTimer <= 0) {
                bot._aiConcussFollowupsLeft = 0;
            }
        }

        // Maintain awareness of OTHER whales (not just the concussed target) unless tunnel-visioned
        var isTunnelVision = (bot._aiMistakeActive === 'tunnel');
        var cap = (typeof bot.aiAttentionCap === 'number' && bot.aiAttentionCap > 0) ? bot.aiAttentionCap : 3;
        var threats = (typeof this.getTrackedThreats === 'function')
            ? this.getTrackedThreats(bot, (typeof entities !== 'undefined' ? entities : []), cap)
            : null;
        var thirdPartyAlert = false;
        if (!isTunnelVision && threats && threats.length > 0) {
            for (var ti = 0; ti < threats.length; ti++) {
                var other = threats[ti];
                if (!other || other === bot || other === target || other.isDead) continue;
                var odx = other.x - bot.x;
                var ody = other.y - bot.y;
                var odSq = odx * odx + ody * ody;
                var otherAggressive = Boolean(other.isDashing || (other.dashWindupTimer && other.dashWindupTimer > 0));
                if (odSq < 220 * 220 || (otherAggressive && odSq < 340 * 340)) {
                    thirdPartyAlert = true;
                    break;
                }
            }
        }
        // Peel out of single-target concussive tunnel if another whale is rushing in closely
        if (thirdPartyAlert) {
            bot._aiConcussFollowupsLeft = 0;
            bot._aiConcussWindowTimer = 0;
            bot._aiConcussTarget = null;
            return false;
        }

        // If target is already deeply dazed (>=80) or tone-lost, transition straight into body-finish PROBE
        var targetDaze = Math.max(0, Math.min(100, Number(target.dazeValue) || 0));
        if (bot._aiConcussTarget === target && (targetDaze >= 80 || target.isAiDazeLocked)) {
            bot._aiConcussFollowupsLeft = 0;
            bot._aiConcussWindowTimer = 0;
            bot._aiSparState = 'PROBE';
            bot._aiSparTimer = Math.max(bot._aiSparTimer || 0, 0.55);
            return false;
        }

        // Visually sense ANY dazed whale (30..79), even if another whale or hazard caused the daze
        if (bot._aiConcussTarget !== target && (target.isDazedFaceActive || targetDaze >= 30) && targetDaze < 80 && d < 500) {
            bot._aiConcussTarget = target;
            bot._aiConcussFollowupsLeft = (targetDaze >= 50) ? 1 : 2;
            bot._aiConcussWindowTimer = 2.6;
            bot._aiConcussStyle = (Math.random() < 0.5) ? 'SWEEP' : 'BASH';
            bot._aiConcussStyleTimer = 0.45 + Math.random() * 0.35;
            bot._aiConcussSweepPhase = 0;
        }

        if (bot._aiConcussTarget !== target || (bot._aiConcussFollowupsLeft || 0) <= 0 || (bot._aiConcussWindowTimer || 0) <= 0) {
            return false;
        }
        if (d > 520) {
            bot._aiConcussFollowupsLeft = 0;
            bot._aiConcussWindowTimer = 0;
            return false;
        }

        // Alternate between tight sweeping tusk arcs and short tusk bashes
        bot._aiConcussStyleTimer = (bot._aiConcussStyleTimer || 0) - stepDt;
        if (!bot._aiConcussStyle || bot._aiConcussStyleTimer <= 0) {
            bot._aiConcussStyle = (bot._aiConcussStyle === 'SWEEP') ? 'BASH' : 'SWEEP';
            bot._aiConcussStyleTimer = 0.40 + Math.random() * 0.35;
        }

        // Aim at opponent's velocity-led tusk/head clash zone
        var headNode = (target.nodes && target.nodes[0]) ? target.nodes[0] : target;
        var tAng = target.angle || 0;
        var tLen = target.tuskLength || 42;
        var aimLeadX = headNode.x + Math.cos(tAng) * (tLen * 0.45) + (target.vx || 0) * Math.min(0.28, d / 900);
        var aimLeadY = headNode.y + Math.sin(tAng) * (tLen * 0.45) + (target.vy || 0) * Math.min(0.28, d / 900);
        var aimErr = (bot._aiMistakeActive === 'misread') ? (bot._aiMistakeAngleOffset || 0) : 0;
        var clashAimAngle = Math.atan2(aimLeadY - bot.y, aimLeadX - bot.x) + aimErr;

        // Tightly circle / stay close around the concussed whale at tusk-clash distance
        var botRad = (bot.nodes && bot.nodes[0] && bot.nodes[0].radius) ? bot.nodes[0].radius : 14;
        var tgtRad = (headNode && headNode.radius) ? headNode.radius : 14;
        var tuskReach = (bot.hasTusk === false ? 0 : (bot.tuskLength || 52)) + botRad + tgtRad;
        var tightOrbitR = Math.max(85, tuskReach * 1.15);
        var dirX = Math.cos(directAngleToEnemy);
        var dirY = Math.sin(directAngleToEnemy);
        var orbitSide = bot._aiSparSide || 1;
        var perpX = -dirY * orbitSide;
        var perpY = dirX * orbitSide;
        var radialPull = Math.max(-0.55, Math.min(0.95, (d - tightOrbitR) / 65));
        var moveX = dirX * radialPull + perpX * 0.86;
        var moveY = dirY * radialPull + perpY * 0.86;

        bot.isPrimingFlank = false;
        bot._aiSparState = 'PROBE';

        if (bot._aiConcussStyle === 'SWEEP') {
            // Fast back-and-forth rotational energy-driven tusk slice right across the concussed whale's tusk/head
            bot._aiConcussSweepPhase = (bot._aiConcussSweepPhase || 0) + stepDt * 15.5;
            var sWave = Math.sin(bot._aiConcussSweepPhase) * orbitSide;
            var shaped = (sWave >= 0 ? 1 : -1) * Math.pow(Math.abs(sWave), 0.55);
            bot.targetAngle = normalizeAngle(clashAimAngle + shaped * 0.92);
            var sweepDeriv = Math.cos(bot._aiConcussSweepPhase) * orbitSide;
            bot.angularVelocity = (bot.angularVelocity || 0) + sweepDeriv * 22.0 * stepDt;
            this.applyAdvMove(bot, moveX, moveY, 0.94);
        } else {
            // Short, snappy bash straight into the concussed whale's tusk while staying tight
            bot.targetAngle = normalizeAngle(clashAimAngle);
            if (d > tightOrbitR + 20) {
                moveX = Math.cos(clashAimAngle) * 0.85 + perpX * 0.35;
                moveY = Math.sin(clashAimAngle) * 0.85 + perpY * 0.35;
            }
            this.applyAdvMove(bot, moveX, moveY, 1.0);

            var canWindup = (bot.chargeMeter >= 1.0 && !bot.isDashing && !bot.isRetracting && bot.dashWindupTimer <= 0 && (!bot.retractWindupTimer || bot.retractWindupTimer <= 0));
            var headingDiff = Math.abs(normalizeAngle(bot.targetAngle - (bot.angle || 0)));
            var engageDist = (bot.archetype && typeof bot.archetype.engageDist === 'number') ? bot.archetype.engageDist : 340;
            if (canWindup && d < engageDist + 40 && headingDiff < 0.55) {
                if (typeof bot.startBotDashWindupInDirection === 'function') {
                    bot.startBotDashWindupInDirection(Math.cos(bot.angle || 0), Math.sin(bot.angle || 0));
                } else {
                    bot.startBotDashWindup();
                }
            }
        }
        return true;
    },

    /**
     * Triggers a specific acrobatic maneuver deterministically.
     * Types: 'BARREL_ROLL' | 'SPIN_PIROUETTE' | 'CORKSCREW_FEINT' | 'WHIP_BACKFLIP'.
     */
    triggerAcrobaticManeuver: function(bot, type, directAngleToEnemy, side) {
        if (!bot || bot.isDead || bot.isAiDazeLocked) return false;
        var dur = (type === 'SPIN_PIROUETTE') ? 0.52
            : (type === 'CORKSCREW_FEINT') ? 0.62
            : (type === 'WHIP_BACKFLIP') ? 0.44
            : 0.48; // BARREL_ROLL
        bot._acroType = type;
        bot._acroDuration = dur;
        bot._acroTimer = dur;
        bot._acroSide = (side === -1 || side === 1) ? side : ((Math.random() < 0.5) ? -1 : 1);
        bot._acroBaseAngle = (typeof directAngleToEnemy === 'number' && Number.isFinite(directAngleToEnemy)) ? directAngleToEnemy : (bot.angle || 0);
        bot._acroRollVisual = 0.0;
        return true;
    },

    /**
     * Advanced AI acrobatic skillset: barrel rolls, 360° tusk-whipping pirouettes,
     * corkscrew feints, and whip backflip dodges.
     */
    updateAcrobatics: function(bot, dt, directAngleToEnemy, leadAngle, d, target, isCramped) {
        if (!bot || !target || target.isDead || target.isMothership) {
            if (bot) { bot._acroType = null; bot._acroTimer = 0; bot._acroRollVisual = 0; }
            return false;
        }
        var stepDt = (dt > 0 && dt < 0.2) ? dt : 0.016;
        if (bot.isAiDazeLocked || bot.isInked || bot.isZombie || bot.isRobo || bot.dashWindupTimer > 0 || (bot.retractWindupTimer || 0) > 0) {
            if (bot._acroType) { bot._acroType = null; bot._acroTimer = 0; bot._acroRollVisual = 0; }
            return false;
        }

        if ((bot._acroCooldown || 0) > 0) {
            bot._acroCooldown = Math.max(0, bot._acroCooldown - stepDt);
        }

        var activeType = bot._acroType || null;
        if (!activeType) {
            if ((bot._acroCooldown || 0) > 0 || d > 420) return false;
            var enemyAggressive = Boolean((target.dashWindupTimer && target.dashWindupTimer > 0) || target.isDashing);
            var triggerRate = enemyAggressive ? 0.95 : (isCramped ? 0.72 : 0.36);
            if (Math.random() >= Math.min(1.0, triggerRate * stepDt)) return false;

            var chosen = 'BARREL_ROLL';
            var r = Math.random();
            if (enemyAggressive && d < 320) {
                chosen = (r < 0.55) ? 'BARREL_ROLL' : 'WHIP_BACKFLIP';
            } else if (isCramped || d < 185) {
                chosen = (r < 0.48) ? 'SPIN_PIROUETTE' : ((r < 0.80) ? 'BARREL_ROLL' : 'WHIP_BACKFLIP');
            } else {
                chosen = (r < 0.46) ? 'CORKSCREW_FEINT' : ((r < 0.78) ? 'BARREL_ROLL' : 'SPIN_PIROUETTE');
            }
            this.triggerAcrobaticManeuver(bot, chosen, directAngleToEnemy);
            activeType = bot._acroType;
        }

        bot._acroTimer = (bot._acroTimer || 0) - stepDt;
        var dur = Math.max(0.05, bot._acroDuration || 0.48);
        var p = Math.max(0.0, Math.min(1.0, 1.0 - (Math.max(0, bot._acroTimer) / dur)));
        bot._acroRollVisual = p;

        if (bot._acroTimer <= 0) {
            bot._acroType = null;
            bot._acroTimer = 0;
            bot._acroRollVisual = 0;
            bot._acroCooldown = isCramped ? (1.6 + Math.random() * 1.2) : (2.6 + Math.random() * 2.2);
            return false;
        }

        var dirX = Math.cos(directAngleToEnemy);
        var dirY = Math.sin(directAngleToEnemy);
        var side = bot._acroSide || 1;
        var perpX = -dirY * side;
        var perpY = dirX * side;
        var moveX = perpX;
        var moveY = perpY;
        var moveMag = 1.0;

        if (activeType === 'BARREL_ROLL') {
            var arcBias = Math.cos(p * Math.PI) * 0.42;
            moveX = perpX * 0.90 + dirX * arcBias;
            moveY = perpY * 0.90 + dirY * arcBias;
            bot.targetAngle = leadAngle;
            if (p < 0.16 && bot.chargeMeter >= 1.0 && !bot.isDashing && !bot.isRetracting && typeof bot.dashInDirection === 'function') {
                bot.dashInDirection(perpX, perpY);
            }
        } else if (activeType === 'SPIN_PIROUETTE') {
            bot.targetAngle = normalizeAngle(bot._acroBaseAngle + side * (p * Math.PI * 2.0));
            moveX = perpX * 0.85 + dirX * 0.35;
            moveY = perpY * 0.85 + dirY * 0.35;
        } else if (activeType === 'CORKSCREW_FEINT') {
            var sWeave = Math.sin(p * Math.PI * 2.5);
            moveX = dirX * 0.52 + perpX * sWeave * 0.95;
            moveY = dirY * 0.52 + perpY * sWeave * 0.95;
            bot.targetAngle = normalizeAngle(leadAngle + sWeave * 0.32);
            if (p > 0.72 && bot.chargeMeter >= 1.0 && !bot.isDashing && !bot.isRetracting && typeof bot.startBotDashWindupInDirection === 'function') {
                bot.startBotDashWindupInDirection(Math.cos(leadAngle), Math.sin(leadAngle));
            }
        } else if (activeType === 'WHIP_BACKFLIP') {
            moveX = -dirX * 0.74 + perpX * 0.67;
            moveY = -dirY * 0.74 + perpY * 0.67;
            bot.targetAngle = leadAngle;
            if (p < 0.18 && bot.chargeMeter >= 1.0 && !bot.isDashing && !bot.isRetracting && typeof bot.dashInDirection === 'function') {
                bot.dashInDirection(moveX, moveY);
            }
        }

        bot.isPrimingFlank = true;
        this.applyAdvMove(bot, moveX, moveY, moveMag);
        return true;
    },

    /**
     * Uncommon close-quarters sword-like side-to-side tusk swipe for Advanced AI.
     * Oscillates bot.targetAngle sharply across the enemy while combining full
     * omnidirectional footwork (strafe, backstrafe, advance/retreat cuts),
     * angle-aware hazard/border avoidance, and rare opportunistic lateral/reverse dashes.
     * Approximately 40% likely to trigger when cramped or cornered at close quarters.
     *
     * @returns {boolean} True when an active tusk swipe controlled steering/movement this tick.
     */
    updateTuskSwipe: function(bot, dt, directAngleToEnemy, leadAngle, d, target, isCramped) {
        if (!bot || !target || target.isDead || target.isMothership) {
            if (bot) bot._tuskSwipeTimer = 0;
            return false;
        }
        var stepDt = (dt > 0 && dt < 0.2) ? dt : 0.016;
        if (bot.isDashing || bot.isRetracting || bot.dashWindupTimer > 0 || (bot.retractWindupTimer || 0) > 0 || bot.isAiDazeLocked || bot.isInked || bot.isZombie) {
            if (bot._tuskSwipeTimer > 0) bot._tuskSwipeTimer = 0;
            return false;
        }

        var botRad = (bot.nodes && bot.nodes[0] && bot.nodes[0].radius) ? bot.nodes[0].radius : 14;
        var tgtRad = (target.nodes && target.nodes[0] && target.nodes[0].radius) ? target.nodes[0].radius : 14;
        var tuskReach = (bot.hasTusk === false ? 0 : (bot.tuskLength || 52)) + botRad + tgtRad;
        var enterDist = Math.max(155, tuskReach * 2.05);
        var exitDist = Math.max(210, tuskReach * 2.75);

        if ((bot._tuskSwipeCooldown || 0) > 0) {
            bot._tuskSwipeCooldown = Math.max(0, bot._tuskSwipeCooldown - stepDt);
        }
        if ((bot._tuskSwipeCrampedCheckTimer || 0) > 0) {
            bot._tuskSwipeCrampedCheckTimer = Math.max(0, bot._tuskSwipeCrampedCheckTimer - stepDt);
        }

        var crampedFlag = (typeof isCramped === 'boolean')
            ? isCramped
            : (typeof this.isCrampedOrCornered === 'function' ? this.isCrampedOrCornered(bot, target, d) : false);

        var activeTimer = bot._tuskSwipeTimer || 0;
        if (activeTimer <= 0) {
            if (d <= enterDist && (bot._tuskSwipeCooldown || 0) <= 0) {
                var aimDiff = Math.abs(normalizeAngle(directAngleToEnemy - (bot.angle || 0)));
                var shouldStartSwipe = false;
                if (aimDiff < 1.15) {
                    if (crampedFlag) {
                        if ((bot._tuskSwipeCrampedCheckTimer || 0) <= 0) {
                            bot._tuskSwipeCrampedCheckTimer = 0.50 + Math.random() * 0.20;
                            shouldStartSwipe = (Math.random() < 0.40);
                        }
                    } else {
                        shouldStartSwipe = (Math.random() < Math.min(1.0, 0.38 * stepDt));
                    }
                }
                if (shouldStartSwipe) {
                    var dur = 0.55 + Math.random() * 0.40;
                    bot._tuskSwipeDuration = dur;
                    bot._tuskSwipeTimer = dur;
                    bot._tuskSwipePhase = 0;
                    bot._tuskSwipeFreq = 14.5 + Math.random() * 3.5;
                    bot._tuskSwipeAmp = 0.92 + Math.random() * 0.22;
                    bot._tuskSwipeDir = (Math.random() < 0.5) ? 1 : -1;
                    bot._tuskSwipeFootwork = 'STRAFE';
                    bot._tuskSwipeFootworkTimer = 0.22 + Math.random() * 0.16;
                    activeTimer = dur;
                }
            }
            if (activeTimer <= 0) return false;
        } else if (d > exitDist) {
            bot._tuskSwipeTimer = 0;
            bot._tuskSwipeCooldown = 2.4 + Math.random() * 2.0;
            return false;
        }

        // Advance active sword-swipe arc (sharpened sine waveform snaps swiftly across target center)
        bot._tuskSwipeTimer = activeTimer - stepDt;
        if (bot._tuskSwipeTimer <= 0) {
            bot._tuskSwipeTimer = 0;
            bot._tuskSwipeCooldown = crampedFlag ? (2.2 + Math.random() * 1.2) : (3.6 + Math.random() * 3.0);
            return false;
        }

        var dazeFactor = Math.max(0, Math.min(100, Number(bot.dazeValue) || 0)) / 100.0;
        var freqScale = 1.0 - dazeFactor * 0.22;
        var effFreq = (bot._tuskSwipeFreq || 15.5) * freqScale;
        bot._tuskSwipePhase = (bot._tuskSwipePhase || 0) + effFreq * stepDt;
        var rawWave = Math.sin(bot._tuskSwipePhase) * (bot._tuskSwipeDir || 1);
        var shapedWave = (rawWave >= 0 ? 1 : -1) * Math.pow(Math.abs(rawWave), 0.55);
        var slashOffset = shapedWave * (bot._tuskSwipeAmp || 1.00);
        var aimErr = (bot._aiMistakeActive === 'misread') ? (bot._aiMistakeAngleOffset || 0) : 0;
        var centerAngle = (typeof leadAngle === 'number' && Number.isFinite(leadAngle)) ? leadAngle : directAngleToEnemy;
        bot.targetAngle = normalizeAngle(centerAngle + slashOffset + aimErr);
        // Inject rotational whip energy along the sweep derivative so slices carry real tuskRotForce momentum
        var waveDeriv = Math.cos(bot._tuskSwipePhase) * (bot._tuskSwipeDir || 1);
        bot.angularVelocity = (bot.angularVelocity || 0) + waveDeriv * (24.0 * freqScale) * stepDt;
        bot.isPrimingFlank = false;

        // Tactical omnidirectional footwork switching (strafe, backstrafe, advance/retreat flank-cuts)
        bot._tuskSwipeFootworkTimer = (bot._tuskSwipeFootworkTimer || 0) - stepDt;
        if (bot._tuskSwipeFootworkTimer <= 0) {
            bot._tuskSwipeFootworkTimer = 0.22 + Math.random() * 0.20;
            var rFw = Math.random();
            var targetAggressive = Boolean((target.dashWindupTimer && target.dashWindupTimer > 0) || target.isDashing);
            if (targetAggressive && d < tuskReach * 1.65) {
                bot._tuskSwipeFootwork = 'BACKSTRAFE';
            } else if (d > tuskReach * 1.35) {
                bot._tuskSwipeFootwork = (rFw < 0.65) ? 'ADVANCE_CUT' : 'STRAFE';
            } else if (d < tuskReach * 0.90) {
                bot._tuskSwipeFootwork = (rFw < 0.60) ? 'BACKSTRAFE' : 'RETREAT_CUT';
            } else if (rFw < 0.40) {
                bot._tuskSwipeFootwork = 'STRAFE';
            } else if (rFw < 0.65) {
                bot._tuskSwipeFootwork = 'BACKSTRAFE';
            } else if (rFw < 0.85) {
                bot._tuskSwipeFootwork = 'ADVANCE_CUT';
            } else {
                bot._tuskSwipeFootwork = 'RETREAT_CUT';
            }
            if (Math.random() < 0.35) bot._tuskSwipeDir = -(bot._tuskSwipeDir || 1);
        }

        // Compose omnidirectional movement vector guided by hazard/wall-aware approach scoring
        var dirX = Math.cos(directAngleToEnemy);
        var dirY = Math.sin(directAngleToEnemy);
        var sideSign = bot._tuskSwipeDir || 1;
        var perpX = -dirY * sideSign;
        var perpY = dirX * sideSign;
        var fwMode = bot._tuskSwipeFootwork || 'STRAFE';
        var desiredDist = Math.max(85, tuskReach * 1.15);
        var moveX, moveY, moveMag;

        if (fwMode === 'BACKSTRAFE') {
            moveX = -dirX * 0.56 + perpX * 0.82;
            moveY = -dirY * 0.56 + perpY * 0.82;
            moveMag = 0.92;
        } else if (fwMode === 'ADVANCE_CUT') {
            moveX = dirX * 0.62 + perpX * 0.78;
            moveY = dirY * 0.62 + perpY * 0.78;
            moveMag = 0.95;
        } else if (fwMode === 'RETREAT_CUT') {
            moveX = -dirX * 0.72 + perpX * 0.68;
            moveY = -dirY * 0.72 + perpY * 0.68;
            moveMag = 0.90;
        } else {
            var radialBias = (d > desiredDist + 18) ? 0.45 : ((d < desiredDist - 18) ? -0.45 : 0.0);
            moveX = dirX * radialBias + perpX * 0.86;
            moveY = dirY * radialBias + perpY * 0.86;
            moveMag = 0.88;
        }

        // Blend mildly with obstacle/wall/mine-aware approach angle so sweeps never drive blindly into hazards
        var cap = (typeof bot.aiAttentionCap === 'number' && bot.aiAttentionCap > 0) ? bot.aiAttentionCap : 3;
        var threats = (typeof this.getTrackedThreats === 'function')
            ? this.getTrackedThreats(bot, (typeof entities !== 'undefined' ? entities : []), cap)
            : null;
        var safeApproach = this.evaluateApproachAngles(bot, target, d, threats, bot._aiMistakeActive === 'tunnel');
        if (safeApproach && safeApproach.score > -200) {
            moveX = moveX * 0.78 + safeApproach.moveX * 0.22;
            moveY = moveY * 0.78 + safeApproach.moveY * 0.22;
        }

        this.applyAdvMove(bot, moveX, moveY, moveMag);

        // Occasional tactical omnidirectional dash during sword sweep (lateral flank-cut, backstep, or lunge)
        if (bot.chargeMeter >= 1.0 && Math.random() < Math.min(1.0, 0.35 * stepDt)) {
            var targetLunge = Boolean((target.dashWindupTimer && target.dashWindupTimer > 0) || target.isDashing);
            var dashDx = perpX;
            var dashDy = perpY;
            if (targetLunge && d < tuskReach * 1.75) {
                dashDx = -Math.cos(bot.angle || 0);
                dashDy = -Math.sin(bot.angle || 0);
            } else if (fwMode === 'ADVANCE_CUT') {
                dashDx = dirX * 0.55 + perpX * 0.83;
                dashDy = dirY * 0.55 + perpY * 0.83;
            }
            if (typeof bot.startBotDashWindupInDirection === 'function') {
                bot.startBotDashWindupInDirection(dashDx, dashDy);
            } else if (typeof bot.dashInDirection === 'function') {
                bot.dashInDirection(dashDx, dashDy);
            }
        }

        return true;
    },

    /**
     * Classifies items currently held in a whale's left/right flippers without allocating.
     */
    getHeldEquipmentInfo: function(bot) {
        var info = this._aiEquipScratch;
        info.leftWep = null;
        info.rightWep = null;
        info.primaryWep = null;
        info.primarySlot = null;
        info.thrownItem = null;
        info.thrownSlot = null;
        info.shield = null;
        info.shieldSlot = null;
        info.hasMelee = false;
        info.hasDualMelee = false;
        info.hasThrown = false;
        info.hasShield = false;
        if (!bot) return info;

        var leftSevered = (typeof bot.isFlipperSevered === 'function') ? bot.isFlipperSevered('left') : false;
        var rightSevered = (typeof bot.isFlipperSevered === 'function') ? bot.isFlipperSevered('right') : false;
        var lIt = leftSevered ? null : (bot.leftFlipperItem || null);
        var rIt = rightSevered ? null : (bot.rightFlipperItem || null);

        var isThrown = function(it) {
            return Boolean(it && !it.isDead && !it.isBroken && (it.isThrownWeapon || it.isTrident || it.category === 'trident'));
        };
        var isMelee = function(it) {
            return Boolean(it && !it.isDead && !it.isBroken && (it.isWeapon || it.category === 'weapon') && !isThrown(it));
        };
        var isShd = function(it) {
            return Boolean(it && !it.isDead && !it.isBroken && (it.isShield || it.category === 'shield'));
        };

        if (isMelee(lIt)) info.leftWep = lIt;
        if (isMelee(rIt)) info.rightWep = rIt;
        if (info.rightWep) {
            info.primaryWep = info.rightWep;
            info.primarySlot = 'right';
        } else if (info.leftWep) {
            info.primaryWep = info.leftWep;
            info.primarySlot = 'left';
        }
        info.hasMelee = Boolean(info.primaryWep);
        info.hasDualMelee = Boolean(info.leftWep && info.rightWep);

        if (isThrown(rIt)) {
            info.thrownItem = rIt;
            info.thrownSlot = 'right';
        } else if (isThrown(lIt)) {
            info.thrownItem = lIt;
            info.thrownSlot = 'left';
        }
        info.hasThrown = Boolean(info.thrownItem);

        if (isShd(lIt)) {
            info.shield = lIt;
            info.shieldSlot = 'left';
        } else if (isShd(rIt)) {
            info.shield = rIt;
            info.shieldSlot = 'right';
        }
        info.hasShield = Boolean(info.shield);
        return info;
    },

    /**
     * Cleanly lowers held shield, clears active weapon flags, and cancels any throw charge.
     */
    lowerEquipmentAndCancelThrow: function(bot) {
        if (!bot) return;
        if (typeof bot.setActiveEquipmentAction === 'function') {
            if (bot.isWeaponActive || bot.isShieldRaised || bot.activeEquipmentAction) {
                bot.setActiveEquipmentAction(null);
            }
        }
        bot.isLeftWeaponActive = false;
        bot.isRightWeaponActive = false;
        var held = bot.heldItem;
        if (held && held.isChargingHeld && typeof held.cancelCharge === 'function') {
            held.cancelCharge();
        }
    },

    /**
     * Zero-allocation incoming threat detector for shield blocking.
     * Detects enemy lunging tusks, swinging active weapons, and incoming thrown projectiles/harpoons.
     */
    detectIncomingEquipmentThreat: function(bot, target, isInkBlind) {
        var out = this._aiThreatScratch;
        out.detected = false;
        out.threatX = 0;
        out.threatY = 0;
        out.threatDist = Infinity;
        out.threatEnt = null;
        out.isProjectile = false;
        out.isUrgent = false;
        if (!bot || bot.isDead || isInkBlind) return out;

        var bx = bot.x;
        var by = bot.y;
        var bestScore = -1;
        var scanRange = 360;

        // 1. Scan nearby enemy whales for lunging tusks or active weapon swings
        var entList = (typeof entities !== 'undefined' && entities) ? entities : null;
        if (entList) {
            for (var i = 0; i < entList.length; i++) {
                var e = entList[i];
                if (!e || e === bot || e.isDead || e.isMothership) continue;
                if (bot.team !== 0 && e.team === bot.team) continue;
                var dx = e.x - bx;
                var dy = e.y - by;
                if (dx > scanRange || dx < -scanRange || dy > scanRange || dy < -scanRange) continue;
                var dist = Math.sqrt(dx * dx + dy * dy);
                if (dist > scanRange || dist < 1) continue;

                var toBotX = -dx / dist;
                var toBotY = -dy / dist;
                var eCos = Math.cos(e.angle || 0);
                var eSin = Math.sin(e.angle || 0);
                var facingDot = eCos * toBotX + eSin * toBotY;
                var relVelTowards = (e.vx || 0) * toBotX + (e.vy || 0) * toBotY;

                var threateningTusk = false;
                if (e.hasTusk !== false && (e.tuskLength || 0) > 0) {
                    var eTuskReach = (e.tuskLength || 48) + (e.baseWidth || 28) * 1.4 + (bot.baseWidth || 28) * 1.1;
                    var isLunging = Boolean(e.isDashing || (e.dashWindupTimer && e.dashWindupTimer > 0) || relVelTowards > 230);
                    if (isLunging && dist < Math.max(250, eTuskReach * 1.9) && facingDot > 0.35) {
                        threateningTusk = true;
                    }
                }

                var threateningWep = false;
                var wepX = e.x;
                var wepY = e.y;
                if (e.isWeaponActive && !e.isShieldRaised) {
                    var lW = (e.isLeftWeaponActive !== false && e.leftFlipperItem && e.leftFlipperItem.isWeapon) ? e.leftFlipperItem : null;
                    var rW = (e.isRightWeaponActive !== false && e.rightFlipperItem && e.rightFlipperItem.isWeapon) ? e.rightFlipperItem : null;
                    var actW = rW || lW;
                    if (actW) {
                        var wx = (actW.tipX !== undefined) ? actW.tipX : e.x;
                        var wy = (actW.tipY !== undefined) ? actW.tipY : e.y;
                        var wReach = Math.max(95, (actW.worldLength || 72) * 1.55 + (bot.baseWidth || 28) * 1.4);
                        if (dist < wReach + 90 || Math.sqrt((wx - bx) * (wx - bx) + (wy - by) * (wy - by)) < wReach) {
                            threateningWep = true;
                            wepX = wx;
                            wepY = wy;
                        }
                    }
                }

                if (threateningTusk || threateningWep) {
                    var score = (threateningWep ? 240 : 190) + Math.max(0, scanRange - dist) + (e === target ? 40 : 0);
                    if (score > bestScore) {
                        bestScore = score;
                        out.detected = true;
                        out.threatX = threateningWep ? wepX : e.x;
                        out.threatY = threateningWep ? wepY : e.y;
                        out.threatDist = dist;
                        out.threatEnt = e;
                        out.isProjectile = false;
                        out.isUrgent = Boolean(e.isDashing || threateningWep || dist < 170);
                    }
                }
            }
        }

        // 2. Scan incoming thrown projectiles (tridents, etc.)
        var itemPool = (typeof grabbableItems !== 'undefined' && grabbableItems) ? grabbableItems : null;
        if (itemPool) {
            var projRange = 460;
            for (var j = 0; j < itemPool.length; j++) {
                var it = itemPool[j];
                if (!it || it.isDead || it.state !== 'projectile') continue;
                if (it.thrower === bot) continue;
                if (it.thrower && bot.team !== 0 && it.thrower.team === bot.team) continue;
                var pdx = bx - it.x;
                var pdy = by - it.y;
                if (pdx > projRange || pdx < -projRange || pdy > projRange || pdy < -projRange) continue;
                var pvx = it.vx || 0;
                var pvy = it.vy || 0;
                var pSpd = Math.sqrt(pvx * pvx + pvy * pvy);
                if (pSpd < 160) continue;
                var pDist = Math.sqrt(pdx * pdx + pdy * pdy);
                if (pDist < 1 || pDist > projRange) continue;
                var approachDot = (pvx * pdx + pvy * pdy) / (pSpd * pDist);
                if (approachDot < 0.72) continue;
                var perpDist = Math.abs(pvx * pdy - pvy * pdx) / pSpd;
                if (perpDist > (bot.baseWidth || 28) * 2.8 + 26) continue;
                var pScore = 360 + (projRange - pDist);
                if (pScore > bestScore) {
                    bestScore = pScore;
                    out.detected = true;
                    out.threatX = it.x;
                    out.threatY = it.y;
                    out.threatDist = pDist;
                    out.threatEnt = it.thrower || null;
                    out.isProjectile = true;
                    out.isUrgent = true;
                }
            }
        }

        // 3. Scan active harpoons/projectiles in projectiles list
        var projPool = (typeof projectiles !== 'undefined' && projectiles) ? projectiles : null;
        if (projPool) {
            var hRange = 480;
            for (var k = 0; k < projPool.length; k++) {
                var pr = projPool[k];
                if (!pr || pr.isDead) continue;
                if (pr.owner === bot || pr.shooter === bot || pr.thrower === bot) continue;
                var owner = pr.owner || pr.shooter || pr.thrower || null;
                if (owner && bot.team !== 0 && owner.team === bot.team) continue;
                var hdx = bx - pr.x;
                var hdy = by - pr.y;
                if (hdx > hRange || hdx < -hRange || hdy > hRange || hdy < -hRange) continue;
                var hvx = pr.vx || 0;
                var hvy = pr.vy || 0;
                var hSpd = Math.sqrt(hvx * hvx + hvy * hvy);
                if (hSpd < 140) continue;
                var hDist = Math.sqrt(hdx * hdx + hdy * hdy);
                if (hDist < 1 || hDist > hRange) continue;
                var hDot = (hvx * hdx + hvy * hdy) / (hSpd * hDist);
                if (hDot < 0.72) continue;
                var hPerp = Math.abs(hvx * hdy - hvy * hdx) / hSpd;
                if (hPerp > (bot.baseWidth || 28) * 2.8 + 26) continue;
                var hScore = 370 + (hRange - hDist);
                if (hScore > bestScore) {
                    bestScore = hScore;
                    out.detected = true;
                    out.threatX = pr.x;
                    out.threatY = pr.y;
                    out.threatDist = hDist;
                    out.threatEnt = owner;
                    out.isProjectile = true;
                    out.isUrgent = true;
                }
            }
        }
        return out;
    },

    /**
     * Checks whether a thrown weapon has an unobstructed line of sight to (tx, ty).
     */
    hasClearThrowLOS: function(bot, target, tx, ty) {
        var sx = bot.x;
        var sy = bot.y;
        var dx = tx - sx;
        var dy = ty - sy;
        var segLenSq = dx * dx + dy * dy;
        if (segLenSq < 1) return false;
        var invLenSq = 1.0 / segLenSq;

        var obsList = (typeof getNearbyObstacles === 'function')
            ? getNearbyObstacles((sx + tx) * 0.5, (sy + ty) * 0.5, Math.sqrt(segLenSq) * 0.5 + 80)
            : (typeof obstacles !== 'undefined' ? obstacles : null);
        if (obsList) {
            for (var i = 0; i < obsList.length; i++) {
                var obs = obsList[i];
                if (!obs || obs.isDead) continue;
                var t = ((obs.x - sx) * dx + (obs.y - sy) * dy) * invLenSq;
                if (t <= 0.05 || t >= 0.95) continue;
                var px = sx + dx * t;
                var py = sy + dy * t;
                var r = (obs.radius || Math.max(obs.width || 0, obs.height || 0) * 0.5) + 14;
                var ox = obs.x - px;
                var oy = obs.y - py;
                if (ox * ox + oy * oy < r * r) return false;
            }
        }

        if (bot.team !== 0 && typeof entities !== 'undefined' && entities) {
            for (var j = 0; j < entities.length; j++) {
                var other = entities[j];
                if (!other || other === bot || other === target || other.isDead || other.team !== bot.team) continue;
                var ot = ((other.x - sx) * dx + (other.y - sy) * dy) * invLenSq;
                if (ot <= 0.08 || ot >= 0.92) continue;
                var qx = sx + dx * ot;
                var qy = sy + dy * ot;
                var rr = (other.baseWidth || 28) * 1.15;
                var rx = other.x - qx;
                var ry = other.y - qy;
                if (rx * rx + ry * ry < rr * rr) return false;
            }
        }
        return true;
    },

    /**
     * Keeps AI equipment clean when wandering / unarmed / inked / out of combat.
     */
    updateEquipmentIdleOrGuard: function(bot, dt) {
        if (!bot) return false;
        var stepDt = (dt > 0 && dt < 0.2) ? dt : 0.016;
        var info = this.getHeldEquipmentInfo(bot);
        if (!info.hasMelee && !info.hasThrown && !info.hasShield) return false;

        var isInkBlind = (typeof bot.getHeadInkEffectStrength === 'function' && bot.getHeadInkEffectStrength() > 0.15);
        if (bot.isDead || bot.isNoAI || bot.isAiDazeLocked || isInkBlind) {
            this.lowerEquipmentAndCancelThrow(bot);
            return false;
        }

        bot._aiShieldRestTimer = Math.max(0, (bot._aiShieldRestTimer || 0) - stepDt);
        bot._aiShieldBashCooldown = Math.max(0, (bot._aiShieldBashCooldown || 0) - stepDt);

        if (info.hasShield) {
            var staminaMax = Math.max(1, bot.staminaMax || 200);
            var staminaRatio = (typeof bot.stamina === 'number' ? bot.stamina : staminaMax) / staminaMax;
            var threat = this.detectIncomingEquipmentThreat(bot, null, isInkBlind);
            if (threat.detected && staminaRatio > 0.18 && !bot.isStaminaExhausted && bot._aiShieldRestTimer <= 0) {
                var ang = Math.atan2(threat.threatY - bot.y, threat.threatX - bot.x);
                bot.weaponCursorWorldX = bot.x + Math.cos(ang) * 150;
                bot.weaponCursorWorldY = bot.y + Math.sin(ang) * 150;
                bot.targetAngle = ang;
                if (typeof bot.setActiveEquipmentAction === 'function') bot.setActiveEquipmentAction('shield');
                return true;
            }
            if (staminaRatio <= 0.18 || bot.isStaminaExhausted) {
                bot._aiShieldRestTimer = 0.75;
            }
        }
        this.lowerEquipmentAndCancelThrow(bot);
        return false;
    },

    /**
     * Full weapon & shield combat driver routed exclusively through native Narwhal flipper gates:
     * setActiveEquipmentAction('weapon' | 'shield' | null), isLeftWeaponActive / isRightWeaponActive,
     * and weaponCursorWorldX / Y inside FLIPPER_MAX_REAR_ARC_RAD.
     */
    updateWeaponAndShieldCombat: function(bot, dt, directAngleToEnemy, leadAngle, d, target) {
        if (!bot || !target || target.isDead) return false;
        var info = this.getHeldEquipmentInfo(bot);
        if (!info.hasMelee && !info.hasThrown && !info.hasShield) return false;

        var stepDt = (dt > 0 && dt < 0.2) ? dt : 0.016;
        var isInkBlind = (typeof bot.getHeadInkEffectStrength === 'function' && bot.getHeadInkEffectStrength() > 0.15);
        var isSimple = (typeof aiDifficulty !== 'undefined' && aiDifficulty === 'simple');
        var mistakeBase = isSimple ? 0.22 : 0.06;
        var mistakeChance = this.getEffectiveMistakeChance(bot, mistakeBase);
        var maxRearArc = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.MAX_REAR_FLIPPER_ARC_RAD))
            ? (Narwhal.MAX_REAR_FLIPPER_ARC_RAD - 0.18)
            : 2.18;
        var bodyAng = bot.angle || 0;
        var clampAimAng = function(desired) {
            var rel = normalizeAngle(desired - bodyAng);
            if (rel > maxRearArc) rel = maxRearArc;
            else if (rel < -maxRearArc) rel = -maxRearArc;
            return bodyAng + rel;
        };

        var staminaMax = Math.max(1, bot.staminaMax || 200);
        var staminaCur = (typeof bot.stamina === 'number') ? bot.stamina : staminaMax;
        var staminaRatio = staminaCur / staminaMax;

        bot._aiShieldRestTimer = Math.max(0, (bot._aiShieldRestTimer || 0) - stepDt);
        bot._aiShieldBashCooldown = Math.max(0, (bot._aiShieldBashCooldown || 0) - stepDt);
        bot._aiWepTimer = Math.max(0, (bot._aiWepTimer || 0) - stepDt);
        bot._aiWepDualTimer = Math.max(0, (bot._aiWepDualTimer || 0) - stepDt);
        bot._aiMistakeReactTimer = Math.max(0, (bot._aiMistakeReactTimer || 0) - stepDt);
        if (!bot._aiSparSide) bot._aiSparSide = (Math.sin(bot.swimPhase || 0) >= 0 ? 1 : -1);

        var dirX = Math.cos(directAngleToEnemy);
        var dirY = Math.sin(directAngleToEnemy);
        var perpX = -dirY * bot._aiSparSide;
        var perpY = dirX * bot._aiSparSide;

        // 1. Thrown weapon logic (Trident) when no melee weapon is active in close range
        var meleeReach = info.hasMelee ? Math.max(58, info.primaryWep.worldLength || info.primaryWep.baseWorldLength || 76) : 0;
        var wantsThrownNow = Boolean(info.hasThrown && (!info.hasMelee || d > meleeReach * 1.95));
        if (wantsThrownNow) {
            var tItem = info.thrownItem;
            var tSpd = 760;
            var tLead = Math.min(0.65, d / tSpd);
            var tx = target.x + (target.vx || 0) * tLead;
            var ty = target.y + (target.vy || 0) * tLead;
            var aimAng = Math.atan2(ty - bot.y, tx - bot.x);
            var headingErr = Math.abs(normalizeAngle(aimAng - bodyAng));
            var clearLos = !isInkBlind && this.hasClearThrowLOS(bot, target, tx, ty);
            var inThrowRange = (d >= 200 && d <= 760);

            bot.targetAngle = aimAng;
            bot.weaponCursorWorldX = tx;
            bot.weaponCursorWorldY = ty;

            // Keep spacing at medium-long range while lining up throw
            var throwRadial = (d < 290) ? -0.65 : ((d > 580) ? 0.65 : 0.0);
            this.applyAdvMove(bot, dirX * throwRadial + perpX * 0.65, dirY * throwRadial + perpY * 0.65, 0.90);

            if (inThrowRange && clearLos && !bot.isStaminaExhausted && staminaRatio > 0.25) {
                if (typeof bot.setActiveEquipmentAction === 'function' && bot.isShieldRaised) {
                    bot.setActiveEquipmentAction(null);
                }
                if (!tItem.isChargingHeld && typeof tItem.beginCharge === 'function') {
                    tItem.beginCharge();
                }
                var chargeVal = Number(tItem.spinCharge) || 0;
                var targetCharge = isSimple ? 0.42 : 0.56;
                if (chargeVal >= targetCharge && headingErr < (isSimple ? 0.34 : 0.22)) {
                    if (typeof tItem.releaseCharge === 'function') tItem.releaseCharge(true);
                    else if (typeof bot.throwHeldItem === 'function') bot.throwHeldItem();
                }
            } else if (tItem.isChargingHeld && typeof tItem.cancelCharge === 'function') {
                tItem.cancelCharge();
            }
            return true;
        } else if (info.hasThrown && info.thrownItem.isChargingHeld && typeof info.thrownItem.cancelCharge === 'function') {
            info.thrownItem.cancelCharge();
        }

        // 2. Shield Threat Detection & Guard Decision
        var threat = info.hasShield ? this.detectIncomingEquipmentThreat(bot, target, isInkBlind) : null;
        if (info.hasShield && (staminaRatio <= 0.16 || bot.isStaminaExhausted)) {
            bot._aiShieldRestTimer = 0.85;
        }
        var canRaiseShield = Boolean(info.hasShield && staminaRatio > 0.18 && !bot.isStaminaExhausted && bot._aiShieldRestTimer <= 0);
        var shieldMistakeDrop = Boolean(canRaiseShield && !isInkBlind && bot._aiMistakeReactTimer <= 0 && Math.random() < mistakeChance * stepDt * 0.9);
        if (shieldMistakeDrop) {
            bot._aiMistakeReactTimer = 0.28 + Math.random() * 0.20;
        }

        var shouldRaiseShield = false;
        if (canRaiseShield && threat && threat.detected && bot._aiMistakeReactTimer <= 0) {
            if (!info.hasMelee) {
                shouldRaiseShield = true;
            } else if (threat.isProjectile || threat.isUrgent) {
                shouldRaiseShield = true;
            } else if (d > meleeReach * 1.45) {
                shouldRaiseShield = true;
            }
        }

        if (shouldRaiseShield) {
            var shd = info.shield;
            var thAng = Math.atan2(threat.threatY - bot.y, threat.threatX - bot.x);
            var clampedThAng = clampAimAng(thAng);
            bot.targetAngle = thAng;
            bot.weaponCursorWorldX = bot.x + Math.cos(clampedThAng) * 160;
            bot.weaponCursorWorldY = bot.y + Math.sin(clampedThAng) * 160;
            if (typeof bot.setActiveEquipmentAction === 'function') {
                bot.setActiveEquipmentAction('shield');
            }
            bot.isLeftWeaponActive = false;
            bot.isRightWeaponActive = false;

            // Opportunistic Shield Bash when an enemy presses straight into the raised shield
            var shdReach = (shd.worldLength || shd.baseWorldLength || 60);
            if (!isInkBlind && !threat.isProjectile && threat.threatDist < shdReach + 62 && staminaRatio > 0.48
                && bot._aiShieldBashCooldown <= 0 && typeof shd.canStartBash === 'function' && shd.canStartBash(bot)) {
                shd.startBash(bot);
                bot.isShieldBashing = true;
                bot.shieldBashTimer = shd.bashTimer || 0.28;
                bot._aiShieldBashCooldown = 1.65 + Math.random() * 0.9;
                if (typeof bot.dashInDirection === 'function') {
                    bot.dashInDirection(Math.cos(thAng), Math.sin(thAng), true);
                }
            }

            // Maintain strong guard footwork facing threat
            var gRadial = (d < 115) ? -0.35 : ((d > 220) ? 0.50 : 0.0);
            this.applyAdvMove(bot, dirX * gRadial + perpX * 0.58, dirY * gRadial + perpY * 0.58, 0.85);
            return true;
        }

        // 3. Shield-only whale (no melee weapon, no immediate threat): lower shield to recover stamina and space carefully
        if (!info.hasMelee) {
            this.lowerEquipmentAndCancelThrow(bot);
            if (bot.hasTusk === false) {
                var sRadial = (d < 190) ? -0.55 : ((d > 300) ? 0.45 : 0.0);
                bot.targetAngle = leadAngle;
                this.applyAdvMove(bot, dirX * sRadial + perpX * 0.84, dirY * sRadial + perpY * 0.84, 0.92);
                return true;
            }
            return false;
        }

        // 4. Melee Weapon Mastery (Sword, Axe, Flail/Mace) + Dual-Wield Coordination
        if (staminaRatio <= 0.12 || bot.isStaminaExhausted) {
            this.lowerEquipmentAndCancelThrow(bot);
            bot.targetAngle = leadAngle;
            this.applyAdvMove(bot, -dirX * 0.55 + perpX * 0.82, -dirY * 0.55 + perpY * 0.82, 0.95);
            return true;
        }

        // Determine active weapon slot(s) for dual-wield or single-wield
        var activeSlot = info.primarySlot;
        var activeWep = info.primaryWep;
        var dualBoth = false;
        if (info.hasDualMelee) {
            var crossToTarget = Math.cos(bodyAng) * dirY - Math.sin(bodyAng) * dirX; // >0 target is on right side
            if (bot._aiWepDualTimer <= 0) {
                bot._aiWepLeadSlot = (crossToTarget >= 0) ? 'right' : 'left';
                bot._aiWepDualTimer = 0.55 + Math.random() * 0.35;
            }
            activeSlot = (bot._aiWepLeadSlot === 'left') ? 'left' : 'right';
            activeWep = (activeSlot === 'left') ? info.leftWep : info.rightWep;
            if (d < meleeReach * 1.45 && bot._aiWepDualTimer < 0.22 && !isSimple) {
                dualBoth = true;
            }
        }

        var sideSign = (activeSlot === 'left') ? -1 : 1;
        var wepLen = Math.max(52, activeWep.worldLength || activeWep.baseWorldLength || 76);
        var aimErr = isInkBlind ? ((Math.sin((bot._aiSimTime || 0) * 9.0) * 0.55)) : ((bot._aiMistakeActive === 'misread') ? (bot._aiMistakeAngleOffset || 0) : 0);
        var targetCenterAng = leadAngle + aimErr;

        // Compute ideal spacing & cursor motion per weapon archetype
        var idealMinDist = wepLen * 1.0;
        var idealMaxDist = wepLen * 1.6;
        var engageWeaponDist = wepLen * 2.55;
        var cursorAng = targetCenterAng;
        var cursorDist = wepLen * 1.52;
        var moveX = dirX;
        var moveY = dirY;
        var moveMag = 1.0;
        var wantWeaponActive = (d <= engageWeaponDist);

        if (activeWep.isFlail || activeWep.isMace) {
            // FLAIL / MACE: Medium range (~1.2x-2.0x chain reach).
            // Broad active side-to-side flipper swings combined with lateral swimming to whip head speed!
            idealMinDist = wepLen * 1.2;
            idealMaxDist = wepLen * 2.0;
            var flailRate = isInkBlind ? 4.4 : (isSimple ? 5.2 : 6.9);
            bot._aiWepPhase = (bot._aiWepPhase || 0) + stepDt * flailRate;
            var fWave = Math.sin(bot._aiWepPhase);
            if (bot._aiWepTimer <= 0) {
                bot._aiSparSide = -bot._aiSparSide;
                bot._aiWepTimer = 1.15 + Math.random() * 0.70;
            }
            cursorAng = clampAimAng(targetCenterAng + fWave * 1.42);
            cursorDist = wepLen * 1.72;
            var fDesired = wepLen * 1.58;
            var fRadial = Math.max(-0.55, Math.min(0.85, (d - fDesired) / 68));
            moveX = dirX * fRadial + perpX * 0.92;
            moveY = dirY * fRadial + perpY * 0.92;
            moveMag = 0.98;
            bot.targetAngle = normalizeAngle(targetCenterAng + fWave * 0.14);
        } else if (activeWep.isAxe) {
            // AXE: Close range (~0.9x-1.4x haft reach).
            // Heavy committed arcs: outer windup -> single full-speed cleave -> brief recover (no micro-wiggles).
            idealMinDist = wepLen * 0.9;
            idealMaxDist = wepLen * 1.4;
            if (!bot._aiWepStyle || (bot._aiWepStyle !== 'AXE_WINDUP' && bot._aiWepStyle !== 'AXE_CLEAVE' && bot._aiWepStyle !== 'AXE_RECOVER')) {
                bot._aiWepStyle = 'AXE_WINDUP';
                bot._aiWepTimer = 0.34;
                bot._aiWepDur = 0.34;
                bot._aiWepSwingSide = sideSign;
            }
            if (bot._aiWepTimer <= 0) {
                if (bot._aiWepStyle === 'AXE_WINDUP') {
                    bot._aiWepStyle = 'AXE_CLEAVE';
                    bot._aiWepDur = isInkBlind ? 0.44 : 0.34;
                    bot._aiWepTimer = bot._aiWepDur;
                } else if (bot._aiWepStyle === 'AXE_CLEAVE') {
                    bot._aiWepStyle = 'AXE_RECOVER';
                    bot._aiWepDur = 0.18;
                    bot._aiWepTimer = bot._aiWepDur;
                } else {
                    bot._aiWepStyle = 'AXE_WINDUP';
                    bot._aiWepDur = isSimple ? 0.42 : 0.32;
                    bot._aiWepTimer = bot._aiWepDur;
                    bot._aiWepSwingSide = -bot._aiWepSwingSide;
                }
            }
            var aProg = Math.max(0, Math.min(1, 1.0 - (bot._aiWepTimer / Math.max(0.05, bot._aiWepDur || 0.32))));
            var aSwingSign = bot._aiWepSwingSide || sideSign;
            if (bot._aiWepStyle === 'AXE_WINDUP') {
                cursorAng = clampAimAng(targetCenterAng + aSwingSign * (0.85 + 0.50 * aProg));
                cursorDist = wepLen * 1.56;
            } else if (bot._aiWepStyle === 'AXE_CLEAVE') {
                var cleaveOff = aSwingSign * 1.35 + (-aSwingSign * 2.40) * aProg;
                cursorAng = clampAimAng(targetCenterAng + cleaveOff);
                cursorDist = wepLen * 1.58;
            } else {
                cursorAng = clampAimAng(targetCenterAng - aSwingSign * 0.65);
                cursorDist = wepLen * 1.44;
                wantWeaponActive = (d <= wepLen * 1.7);
            }
            var aDesired = wepLen * 1.15;
            var aRadial = Math.max(-0.50, Math.min(0.95, (d - aDesired) / 55));
            moveX = dirX * aRadial + perpX * 0.68;
            moveY = dirY * aRadial + perpY * 0.68;
            moveMag = 0.96;
            bot.targetAngle = targetCenterAng;
        } else {
            // SWORD (default melee weapon): Close-Medium range (~1.0x-1.6x blade reach).
            // Mixes wide lateral arc SLASH sweeps with straight cock-back -> forward THRUST jousts.
            idealMinDist = wepLen * 1.0;
            idealMaxDist = wepLen * 1.6;
            if (!bot._aiWepStyle || (bot._aiWepStyle !== 'SWORD_SLASH' && bot._aiWepStyle !== 'SWORD_COCK' && bot._aiWepStyle !== 'SWORD_THRUST')) {
                bot._aiWepStyle = 'SWORD_SLASH';
                bot._aiWepDur = 0.72;
                bot._aiWepTimer = 0.72;
                bot._aiWepSwingSide = sideSign;
            }
            if (bot._aiWepTimer <= 0) {
                if (bot._aiWepStyle === 'SWORD_SLASH') {
                    var doThrust = (!isSimple && Math.random() < 0.45) || (Math.random() < 0.25);
                    if (doThrust) {
                        bot._aiWepStyle = 'SWORD_COCK';
                        bot._aiWepDur = 0.18;
                        bot._aiWepTimer = 0.18;
                    } else {
                        bot._aiWepStyle = 'SWORD_SLASH';
                        bot._aiWepDur = 0.65 + Math.random() * 0.25;
                        bot._aiWepTimer = bot._aiWepDur;
                        bot._aiWepSwingSide = -bot._aiWepSwingSide;
                    }
                } else if (bot._aiWepStyle === 'SWORD_COCK') {
                    bot._aiWepStyle = 'SWORD_THRUST';
                    bot._aiWepDur = 0.26;
                    bot._aiWepTimer = 0.26;
                } else {
                    bot._aiWepStyle = 'SWORD_SLASH';
                    bot._aiWepDur = 0.70 + Math.random() * 0.25;
                    bot._aiWepTimer = bot._aiWepDur;
                    bot._aiWepSwingSide = -bot._aiWepSwingSide;
                }
            }
            var sProg = Math.max(0, Math.min(1, 1.0 - (bot._aiWepTimer / Math.max(0.05, bot._aiWepDur || 0.65))));
            if (bot._aiWepStyle === 'SWORD_COCK') {
                // Pull cursor inside green cock-back region (d < Lf + Lw)
                cursorAng = clampAimAng(targetCenterAng);
                cursorDist = Math.max(24, wepLen * 0.42);
            } else if (bot._aiWepStyle === 'SWORD_THRUST') {
                // Snap straight forward through target bare flesh
                cursorAng = clampAimAng(targetCenterAng);
                cursorDist = wepLen * 2.15;
            } else {
                // Wide lateral slash arc sweeping cleanly across front/flanks
                var swSign = bot._aiWepSwingSide || sideSign;
                var sweepWave = Math.sin(sProg * Math.PI * 2.0) * swSign;
                cursorAng = clampAimAng(targetCenterAng + sweepWave * 1.12);
                cursorDist = wepLen * 1.54;
            }
            var sDesired = wepLen * 1.30;
            var sRadial = Math.max(-0.55, Math.min(0.95, (d - sDesired) / 60));
            moveX = dirX * sRadial + perpX * 0.78;
            moveY = dirY * sRadial + perpY * 0.78;
            moveMag = 0.96;
            bot.targetAngle = targetCenterAng;
        }

        // Write desired cursor target strictly inside green perimeter; physics drives arm inertia organically
        bot.weaponCursorWorldX = bot.x + Math.cos(cursorAng) * cursorDist;
        bot.weaponCursorWorldY = bot.y + Math.sin(cursorAng) * cursorDist;

        if (wantWeaponActive && Math.random() >= mistakeChance * stepDt * 0.4) {
            if (typeof bot.setActiveEquipmentAction === 'function') {
                bot.setActiveEquipmentAction('weapon');
            }
            bot.isLeftWeaponActive = Boolean(dualBoth ? info.leftWep : (activeSlot === 'left'));
            bot.isRightWeaponActive = Boolean(dualBoth ? info.rightWep : (activeSlot === 'right'));
        } else {
            this.lowerEquipmentAndCancelThrow(bot);
        }

        bot.isPrimingFlank = false;
        this.applyAdvMove(bot, moveX, moveY, moveMag);

        // Occasional closing dash when sword thrusting or closing gap outside weapon reach
        if (bot.chargeMeter >= 1.0 && !bot.isDashing && !bot.isRetracting && bot.dashWindupTimer <= 0 && !isInkBlind) {
            if (bot._aiWepStyle === 'SWORD_THRUST' && d > wepLen * 1.2 && d < wepLen * 2.6 && Math.random() < 0.35) {
                if (typeof bot.startBotDashWindupInDirection === 'function') {
                    bot.startBotDashWindupInDirection(dirX, dirY);
                }
            } else if (d > idealMaxDist + 135 && Math.random() < 0.04) {
                if (typeof bot.startBotDashWindupInDirection === 'function') {
                    bot.startBotDashWindupInDirection(dirX, dirY);
                }
            }
        }
        return true;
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
                if (!sq || !sq.isSquid || sq.isDead || sq.isHiding || (sq.invulnTimer > 0)) continue;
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
