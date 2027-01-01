// ============================================================================
// WHALE UTILITY AI CORE (js/ai/aiUtility.js)
// Decoupled consideration-and-scoring brain for Narwhals.
//
// Split layout (loaded in order via js/script_manifest.js & index.html):
//   1. ai/aiUtility.js          — Core kernel, curves, perception, registry & loop
//   2. ai/ai_utility_scanners.js — Dodge, mine, ink, zombie, XP & equipment sensors
//   3. ai/ai_utility_actions.js  — Core 15 whale actions (INK_BLIND .. ROAM)
//   4. ai/ai_utility_combat.js   — Item/weapon/tactical actions & threat evaluators
//
// Note: Does NOT touch Dodgeball AI (aiDodgeball*.js) or Squid AI (aiSquid.js).
// ============================================================================

(function (root, factory) {
    'use strict';
    var instance = factory(root);
    if (typeof module === 'object' && module.exports) {
        module.exports = instance;
    }
    if (root) {
        root.AIUtility = instance;
    }
    if (typeof globalThis !== 'undefined') {
        globalThis.AIUtility = instance;
    }
}(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    var TWO_PI = Math.PI * 2;
    var HALF_PI = Math.PI * 0.5;

    // ------------------------------------------------------------------------
    // Normalized Consideration Curves (all pure, allocation-free, 0..1)
    // ------------------------------------------------------------------------
    var curves = {
        clamp01: function (v) {
            return v <= 0 ? 0 : (v >= 1 ? 1 : v);
        },
        linear: function (v, minVal, maxVal) {
            if (maxVal === minVal) return v >= maxVal ? 1 : 0;
            var t = (v - minVal) / (maxVal - minVal);
            return t <= 0 ? 0 : (t >= 1 ? 1 : t);
        },
        inverse: function (v, minVal, maxVal) {
            if (maxVal === minVal) return v <= minVal ? 1 : 0;
            var t = (maxVal - v) / (maxVal - minVal);
            return t <= 0 ? 0 : (t >= 1 ? 1 : t);
        },
        smoothstep: function (v, edge0, edge1) {
            var t = curves.linear(v, edge0, edge1);
            return t * t * (3 - 2 * t);
        },
        quadratic: function (v) {
            var t = curves.clamp01(v);
            return t * t;
        },
        bell: function (v, center, halfWidth) {
            if (halfWidth <= 0) return 0;
            var d = Math.abs(v - center) / halfWidth;
            if (d >= 1) return 0;
            var inv = 1 - d;
            return inv * inv * (3 - 2 * inv);
        }
    };

    // ------------------------------------------------------------------------
    // Safe global / helper accessors (zero-allocation)
    // ------------------------------------------------------------------------
    function _normAngle(a) {
        if (typeof normalizeAngle === 'function') return normalizeAngle(a);
        while (a > Math.PI) a -= TWO_PI;
        while (a < -Math.PI) a += TWO_PI;
        return a;
    }

    function _lerpAng(a, b, t) {
        if (typeof lerpAngle === 'function') return lerpAngle(a, b, t);
        return _normAngle(a + _normAngle(b - a) * t);
    }

    // Per-tick obstacle query cache (invalidated at start of _populateContext)
    var _tickObsCache = { valid: false, x: 0, y: 0, r: 0, list: null };

    function _getCachedObstacles(x, y, radius) {
        if (typeof getNearbyObstacles !== 'function') {
            return (typeof obstacles !== 'undefined') ? obstacles : null;
        }
        if (_tickObsCache.valid) {
            var cdx = x - _tickObsCache.x;
            var cdy = y - _tickObsCache.y;
            var allow = _tickObsCache.r - radius;
            if (allow >= 0 && (cdx * cdx + cdy * cdy) <= allow * allow) {
                return _tickObsCache.list;
            }
        }
        var qRad = Math.max(radius, 480);
        var list = getNearbyObstacles(x, y, qRad);
        _tickObsCache.valid = true;
        _tickObsCache.x = x;
        _tickObsCache.y = y;
        _tickObsCache.r = qRad;
        _tickObsCache.list = list;
        return list;
    }

    var _RANGE_MACE = { minRange: 55, maxRange: 175 };
    var _RANGE_AXE = { minRange: 60, maxRange: 185 };
    var _RANGE_SWORD = { minRange: 65, maxRange: 195 };

    function _arenaW() {
        if (typeof ARENA_WIDTH !== 'undefined') return ARENA_WIDTH;
        if (typeof ARENA_SIZE !== 'undefined') return ARENA_SIZE;
        return 3400;
    }

    function _arenaH() {
        if (typeof ARENA_HEIGHT !== 'undefined') return ARENA_HEIGHT;
        if (typeof ARENA_SIZE !== 'undefined') return ARENA_SIZE;
        return 3400;
    }

    function _isCircularArena() {
        return (typeof currentMode !== 'undefined' && currentMode === 'ARENA');
    }

    function _getArenaCircleRadius() {
        var w = _arenaW(), h = _arenaH();
        var d = (typeof ARENA_CIRCLE_DIAMETER !== 'undefined' && ARENA_CIRCLE_DIAMETER > 0)
            ? ARENA_CIRCLE_DIAMETER
            : Math.min(w, h);
        return d * 0.5;
    }

    function _isOutsideArenaMargin(x, y, margin) {
        var w = _arenaW(), h = _arenaH();
        if (_isCircularArena()) {
            var acx = w * 0.5, acy = h * 0.5;
            var safeRad = Math.max(200, _getArenaCircleRadius() - margin);
            var dx = x - acx, dy = y - acy;
            return (dx * dx + dy * dy) > safeRad * safeRad;
        }
        return (x < margin || x > w - margin || y < margin || y > h - margin);
    }

    function _isHeadingIntoWall(x, y, dirX, dirY, margin) {
        var w = _arenaW(), h = _arenaH();
        if (_isCircularArena()) {
            var acx = w * 0.5, acy = h * 0.5;
            var safeRad = Math.max(200, _getArenaCircleRadius() - margin);
            var dx = x - acx, dy = y - acy;
            return (dx * dx + dy * dy) > safeRad * safeRad && (dx * dirX + dy * dirY) > 0;
        }
        return (x < margin && dirX < 0) || (x > w - margin && dirX > 0) ||
               (y < margin && dirY < 0) || (y > h - margin && dirY > 0);
    }

    function _getWeight(key, fallback) {
        if (typeof aiUtilityWeights !== 'undefined' && aiUtilityWeights && typeof aiUtilityWeights[key] === 'number') {
            return aiUtilityWeights[key];
        }
        return fallback;
    }

    function _getHysteresisBonus() {
        if (typeof aiUtilityHysteresisBonus === 'number' && Number.isFinite(aiUtilityHysteresisBonus)) {
            return Math.max(0, aiUtilityHysteresisBonus);
        }
        return 0.14;
    }

    function _getDecisionInterval() {
        if (typeof aiUtilityDecisionInterval === 'number' && Number.isFinite(aiUtilityDecisionInterval)) {
            return Math.max(0.02, aiUtilityDecisionInterval);
        }
        return 0.10;
    }

    function _getSideTelegraphDuration(dazeNorm) {
        var lo = (typeof aiSideDashTelegraphMin === 'number' && Number.isFinite(aiSideDashTelegraphMin)) ? aiSideDashTelegraphMin : 0.20;
        var hi = (typeof aiSideDashTelegraphMax === 'number' && Number.isFinite(aiSideDashTelegraphMax)) ? aiSideDashTelegraphMax : 0.40;
        if (hi < lo) { var tmp = lo; lo = hi; hi = tmp; }
        var t = Math.max(0, Math.min(1, Math.random() * 0.75 + (dazeNorm || 0) * 0.25));
        return lo + (hi - lo) * t;
    }

    function _getReverseTelegraphDuration(dazeNorm) {
        var lo = (typeof aiReverseDashTelegraphMin === 'number' && Number.isFinite(aiReverseDashTelegraphMin)) ? aiReverseDashTelegraphMin : 0.20;
        var hi = (typeof aiReverseDashTelegraphMax === 'number' && Number.isFinite(aiReverseDashTelegraphMax)) ? aiReverseDashTelegraphMax : 0.40;
        if (hi < lo) { var tmp = lo; lo = hi; hi = tmp; }
        var t = Math.max(0, Math.min(1, Math.random() * 0.75 + (dazeNorm || 0) * 0.25));
        return lo + (hi - lo) * t;
    }

    function _getEntityList(override) {
        if (override) return override;
        if (typeof entities !== 'undefined' && entities) return entities;
        return null;
    }

    function _isSimpleDifficulty() {
        return (typeof aiDifficulty !== 'undefined' && aiDifficulty === 'simple');
    }

    function _isDodgingEnabled() {
        return (typeof aiDodgingEnabled === 'undefined' || Boolean(aiDodgingEnabled));
    }

    function _getZombieFightBackLimit() {
        if (typeof defaultAiZombieFightBackTime !== 'undefined') return defaultAiZombieFightBackTime;
        if (typeof flankerZombieFightBackTime !== 'undefined') return flankerZombieFightBackTime;
        return 5.0;
    }

    function _isDefaultArchetype(bot) {
        if (!bot || !bot.archetype) return false;
        return (bot.archetype.id === 'DEFAULT' || bot.archetype.id === 'FLANKER');
    }

    function _isAllyUnit(bot, other) {
        if (!bot || !other || other === bot) return false;
        // Keep inLoveOwner and fellow devotees treated as protected allies
        if (typeof areInLoveProtected === 'function' && areInLoveProtected(bot, other)) return true;
        // Otherwise, inLove whales can fight anyone including their original team
        if (typeof areFriendlyNonHostile === 'function') return areFriendlyNonHostile(bot, other);
        if (bot.team === 0 || bot.team !== other.team) return false;
        var aLove = Boolean(bot.inLoveTimer > 0 && bot.inLoveOwner && !bot.inLoveOwner.isDead);
        var bLove = Boolean(other.inLoveTimer > 0 && other.inLoveOwner && !other.inLoveOwner.isDead);
        return !(aLove || bLove);
    }

    function _canUseTusk(ent) {
        if (!ent || ent.isMothership || ent.hasTusk === false) return false;
        if (typeof ent.tuskLength === 'number' && !(ent.tuskLength > 0)) return false;
        if (typeof ent.hasHeadArmor === 'function' && ent.hasHeadArmor()) return false;
        if (Array.isArray(ent.segmentArmor) && ent.segmentArmor[0] && ent.segmentArmor[0].hp > 0) return false;
        if (ent.isHarpoonWhale && ent.harpoon && !ent.harpoon.isDocked) return false;
        return true;
    }

    function _hasCharges(bot) {
        if (bot.isRobo) {
            return ((bot.fuel !== undefined ? bot.fuel : (bot.chargeMeter || 0) * 33.3) > 5);
        }
        return ((bot.chargeMeter || 0) >= 1.0);
    }

    function _canStartWindup(bot) {
        return (
            _hasCharges(bot) &&
            !bot.isDashing &&
            !bot.isRetracting &&
            !bot.isBoosting &&
            (bot.dashWindupTimer || 0) <= 0 &&
            (bot.retractWindupTimer || 0) <= 0 &&
            !bot.isAiDazeLocked &&
            !bot.isDead
        );
    }

    function _applyAdvMove(bot, moveX, moveY, mag) {
        var len = Math.sqrt(moveX * moveX + moveY * moveY);
        var ang = bot.angle || 0;
        var nx = len > 1e-6 ? moveX / len : Math.cos(ang);
        var ny = len > 1e-6 ? moveY / len : Math.sin(ang);
        var m = (typeof mag === 'number') ? (mag < 0 ? 0 : (mag > 1 ? 1 : mag)) : 1.0;
        var hasMs = (typeof MovementSystem !== 'undefined' && MovementSystem);
        var alignDot = (hasMs && typeof MovementSystem.computeAlignmentDot === 'function')
            ? MovementSystem.computeAlignmentDot(nx, ny, ang)
            : (nx * Math.cos(ang) + ny * Math.sin(ang));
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
    }

    function _syncSimTime(bot, dt) {
        var stepDt = (dt > 0 && dt < 0.25) ? dt : 0.016;
        if (typeof bot.updateTick !== 'number' || bot._aiSimTick !== bot.updateTick) {
            bot._aiSimTime = (bot._aiSimTime || 0) + stepDt;
            if (typeof bot.updateTick === 'number') bot._aiSimTick = bot.updateTick;
        }
        return stepDt;
    }

    // ------------------------------------------------------------------------
    // Pre-allocated Scratch Buffers (Zero-Allocation Hot Loops)
    // ------------------------------------------------------------------------
    var _angleOffsets = [0, 0.785398, -0.785398, 1.570796, -1.570796, 2.356194, -2.356194, Math.PI];
    var _angleScoreScratch = { angle: 0, score: 0, moveX: 1, moveY: 0, alignDot: 1 };
    var _validTargetsScratch = [];
    var _cmpOriginX = 0;
    var _cmpOriginY = 0;

    function _cmpDistSqToOrigin(a, b) {
        var dax = a.x - _cmpOriginX;
        var day = a.y - _cmpOriginY;
        var dbx = b.x - _cmpOriginX;
        var dby = b.y - _cmpOriginY;
        return (dax * dax + day * day) - (dbx * dbx + dby * dby);
    }

    var _mineScratch = {
        active: false,
        sawNaval: false,
        sawMini: false,
        emergencyDash: false,
        minDist: Infinity,
        fleeVx: 0,
        fleeVy: 0,
        fleeAngle: 0
    };

    var _dodgeScratch = {
        valid: false,
        threat: null,
        distance: Infinity,
        timeToImpact: Infinity,
        isDashing: false,
        isWindingUp: false,
        closingSpeed: 0,
        dodgeAngle: 0,
        dodgeDx: 0,
        dodgeDy: 0,
        backDx: 0,
        backDy: 0,
        preferReverse: false,
        critical: false,
        delayed: false,
        mistake: null
    };

    var _xpScratch = {
        kind: 0, // 0=none, 1=orb, 2=corpse, 3=fish
        target: null,
        dist: Infinity,
        angle: 0
    };

    var _zombieScratch = {
        closest: null,
        dist: Infinity,
        shouldFlee: false
    };

    var _inkScratch = {
        primingFound: false,
        evadeAngle: 0,
        cloudAvoidX: 0,
        cloudAvoidY: 0,
        hasCloud: false,
        cloudNearAhead: false
    };

    // Zero-allocation scratch buffer for weapons, shields, throwables, wands & ground pickups
    var _equipScratch = {
        meleeWep: null,
        meleeSlot: null,
        meleeKind: null, // 'sword' | 'axe' | 'mace'
        meleeSwinging: false,
        shield: null,
        shieldSlot: null,
        shieldBashWinding: false,
        shieldBashReady: false,
        trident: null,
        tridentSlot: null,
        miniMine: null,
        miniMineSlot: null,
        rubyWand: null,
        rubyWandSlot: null,
        pickupItem: null,
        pickupDist: Infinity,
        hasClearLOS: true,
        projThreat: null,
        projX: 0,
        projY: 0,
        projUrgent: false,
        targetClusteredObs: false,
        targetRetreating: false
    };

    // Zero-allocation scratch buffers for enemy item danger, group density & cover
    var _threatScratch = {
        danger: 1.0,
        hasSword: false,
        hasAxe: false,
        hasMace: false,
        hasShield: false,
        shieldRaised: false,
        shieldBashWinding: false,
        weaponPhase: 'idle', // 'idle' | 'windup' | 'execute' | 'recover'
        hasTrident: false,
        hasRubyWand: false,
        hasMiniMine: false,
        isRanged: false,
        isUnarmed: false,
        isVulnerable: false,
        isFrontalShielded: false,
        preferredStandoff: 165
    };

    var _groupScratch = {
        allyCount: 0,
        enemyCount: 0,
        allyPower: 1.0,
        enemyThreat: 0.0,
        outnumbered: false,
        heavyOutnumbered: false,
        centroidX: 0,
        centroidY: 0,
        nearestAlly: null,
        nearestAllyDist: Infinity,
        allyEngagingTarget: null,
        hurtAlly: null,
        hurtAllyEnemy: null,
        isolatedTarget: null
    };

    var _coverScratch = {
        found: false,
        x: 0,
        y: 0,
        obs: null
    };

    var _evalTmpThreat = {
        danger: 1.0, hasSword: false, hasAxe: false, hasMace: false,
        hasShield: false, shieldRaised: false, shieldBashWinding: false,
        weaponPhase: 'idle', hasTrident: false, hasRubyWand: false,
        hasMiniMine: false, isRanged: false, isUnarmed: false,
        isVulnerable: false, isFrontalShielded: false, preferredStandoff: 165
    };

    // Reusable per-tick context passed to every registered action evaluator
    var _ctx = {
        bot: null,
        dt: 0.016,
        pool: null,
        target: null,
        distToTarget: Infinity,
        directAngle: 0,
        leadAngle: 0,
        pTx: 0,
        pTy: 0,
        pVx: 0,
        pVy: 0,
        leadTime: 0,
        trackedThreats: null,
        isSimple: false,
        isDefault: false,
        isRobo: false,
        isZombie: false,
        isInkBlind: false,
        isDamaged: false,
        isCramped: false,
        isMutualHeadOn: false,
        dazeNorm: 0,
        staminaRatio: 1,
        healthRatio: 1,
        nearWall: false,
        wallAvoidX: 0,
        wallAvoidY: 0,
        hasCharges: false,
        canWindup: false,
        canUseTusk: true,
        shouldDisengage: false,
        activeMistake: null,
        isTunnelVision: false,
        aimErr: 0,
        mine: _mineScratch,
        dodge: _dodgeScratch,
        xp: _xpScratch,
        zombie: _zombieScratch,
        ink: _inkScratch,
        equip: _equipScratch,
        threat: _threatScratch,
        group: _groupScratch,
        cover: _coverScratch,
        lastActionId: null,
        lastActionTime: 0
    };

    // Registered candidate actions & reusable score buffer
    var _actions = [];
    var _actionScores = [];

    // ------------------------------------------------------------------------
    // Humanization & Perception Helpers
    // ------------------------------------------------------------------------
    function getEffectiveMistakeChance(bot, baseChance) {
        if (bot && typeof bot.getEffectiveAiMistakeChance === 'function') {
            return bot.getEffectiveAiMistakeChance(baseChance);
        }
        var base = (typeof baseChance === 'number' && Number.isFinite(baseChance))
            ? baseChance
            : ((bot && typeof bot.baseMistakeChance === 'number') ? bot.baseMistakeChance : 0.08);
        var daze = bot ? Math.max(0, Math.min(100, Number(bot.dazeValue) || 0)) : 0;
        return curves.clamp01(base + daze * 0.002);
    }

    function rollMistake(bot, baseChance) {
        if (Math.random() >= getEffectiveMistakeChance(bot, baseChance)) return null;
        var r = Math.random();
        var kind;
        if (r < 0.22) kind = 'overcommit';
        else if (r < 0.44) kind = 'misread';
        else if (r < 0.66) kind = 'hesitate';
        else if (r < 0.84) kind = 'tunnel';
        else kind = 'panic_reverse';
        if (bot) bot._aiLastMistakeType = kind;
        return kind;
    }

    function updatePerception(bot, target, dt) {
        var stepDt = _syncSimTime(bot, dt);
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
            return stepDt;
        }

        if (bot._aiSimTime >= (bot._aiPerceivedRefreshAt || 0)) {
            bot._aiPerceivedTargetX = tx;
            bot._aiPerceivedTargetY = ty;
            bot._aiPerceivedTargetVx = tvx;
            bot._aiPerceivedTargetVy = tvy;
            var baseDelay = (typeof bot.aiReactionTimeBase === 'number') ? bot.aiReactionTimeBase : 0.22;
            var daze = Math.max(0, Math.min(100, Number(bot.dazeValue) || 0));
            bot._aiPerceivedRefreshAt = bot._aiSimTime + baseDelay * (1.0 + daze * 0.004);
        }
        return stepDt;
    }

    // ------------------------------------------------------------------------
    // Threat Tracking (single-pass top-3 zero-allocation cache)
    // ------------------------------------------------------------------------
    function getTrackedThreats(bot, candidateEntities, maxCount) {
        maxCount = (typeof maxCount === 'number' && maxCount > 0) ? maxCount : 3;
        var list = _getEntityList(candidateEntities);
        if (!list) return _validTargetsScratch;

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
            var b0 = null, d0 = Infinity;
            var b1 = null, d1 = Infinity;
            var b2 = null, d2 = Infinity;

            for (var i = 0; i < list.length; i++) {
                var other = list[i];
                if (!other || other === bot || other.isDead || other.invulnTimer > 0) continue;
                if (other.isSquid && other.isHiding) continue;
                if (other.isPlayer && typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled) continue;
                if (_isAllyUnit(bot, other)) continue;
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
            var valid = _validTargetsScratch;
            valid.length = 0;
            for (var j = 0; j < list.length; j++) {
                var cand = list[j];
                if (!cand || cand === bot || cand.isDead || cand.invulnTimer > 0) continue;
                if (cand.isSquid && cand.isHiding) continue;
                if (cand.isPlayer && typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled) continue;
                if (_isAllyUnit(bot, cand)) continue;
                if (bot && typeof bot.canSense === 'function' && !bot.canSense(cand)) continue;
                valid.push(cand);
            }
            if (valid.length > maxCount) {
                _cmpOriginX = bx;
                _cmpOriginY = by;
                valid.sort(_cmpDistSqToOrigin);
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
    }

    // ------------------------------------------------------------------------

    // ------------------------------------------------------------------------
    // Action Registry (decoupled so future item/weapon actions can plug in)
    // ------------------------------------------------------------------------
    function registerAction(def) {
        if (!def || !def.id || typeof def.score !== 'function' || typeof def.execute !== 'function') {
            return false;
        }
        for (var i = 0; i < _actions.length; i++) {
            if (_actions[i].id === def.id) {
                _actions[i] = def;
                return true;
            }
        }
        _actions.push(def);
        _actionScores.push(0);
        return true;
    }

    // ------------------------------------------------------------------------
    // Built-In Candidate Actions (Non-Item, Non-Weapon Feature Parity)
    // ------------------------------------------------------------------------


    // Shared internal bus populated by sibling submodules (zero-alloc direct refs)
    var _internal = {
        curves: curves,
        _normAngle: _normAngle,
        _lerpAng: _lerpAng,
        _getCachedObstacles: _getCachedObstacles,
        _RANGE_MACE: _RANGE_MACE,
        _RANGE_AXE: _RANGE_AXE,
        _RANGE_SWORD: _RANGE_SWORD,
        _arenaW: _arenaW,
        _arenaH: _arenaH,
        _isCircularArena: _isCircularArena,
        _getArenaCircleRadius: _getArenaCircleRadius,
        _isOutsideArenaMargin: _isOutsideArenaMargin,
        _isHeadingIntoWall: _isHeadingIntoWall,
        _getWeight: _getWeight,
        _getHysteresisBonus: _getHysteresisBonus,
        _getDecisionInterval: _getDecisionInterval,
        _getSideTelegraphDuration: _getSideTelegraphDuration,
        _getReverseTelegraphDuration: _getReverseTelegraphDuration,
        _getEntityList: _getEntityList,
        _isSimpleDifficulty: _isSimpleDifficulty,
        _isDodgingEnabled: _isDodgingEnabled,
        _getZombieFightBackLimit: _getZombieFightBackLimit,
        _isDefaultArchetype: _isDefaultArchetype,
        _isAllyUnit: _isAllyUnit,
        _canUseTusk: _canUseTusk,
        _hasCharges: _hasCharges,
        _canStartWindup: _canStartWindup,
        _applyAdvMove: _applyAdvMove,
        _syncSimTime: _syncSimTime,
        _angleOffsets: _angleOffsets,
        _angleScoreScratch: _angleScoreScratch,
        _validTargetsScratch: _validTargetsScratch,
        _mineScratch: _mineScratch,
        _dodgeScratch: _dodgeScratch,
        _xpScratch: _xpScratch,
        _zombieScratch: _zombieScratch,
        _inkScratch: _inkScratch,
        _equipScratch: _equipScratch,
        _threatScratch: _threatScratch,
        _groupScratch: _groupScratch,
        _coverScratch: _coverScratch,
        _evalTmpThreat: _evalTmpThreat,
        _ctx: _ctx,
        getEffectiveMistakeChance: getEffectiveMistakeChance,
        rollMistake: rollMistake,
        updatePerception: updatePerception,
        getTrackedThreats: getTrackedThreats,
        registerAction: registerAction,
        // Populated by ai_utility_scanners.js & ai_utility_combat.js:
        calculateBestDodgeAngle: null,
        _scanIncomingCharge: null,
        _triggerEvasiveDash: null,
        _scanArmedMines: null,
        checkMineEvacuation: null,
        applyIdleMineAvoidance: null,
        _scanInkThreats: null,
        applyInkCloudAvoidance: null,
        _scanZombieThreat: null,
        _scanXpOpportunity: null,
        evaluateApproachAngles: null,
        isCrampedOrCornered: null,
        _evaluateDisengageNeed: null,
        _hasClearLineOfSight: null,
        _scanIncomingProjectile: null,
        _scanEquipmentContext: null,
        _getWeaponClassRange: null,
        _selectAiHeldItem: null,
        _lowerAiShield: null,
        _cancelActiveWeaponOrBash: null,
        evaluateEnemyThreatProfile: null,
        evaluateGroupThreat: null,
        findObstacleCoverPoint: null
    };

    // Thin forwarders so core loop & callers stay clean after splitting
    function _scanArmedMines(bot) { return _internal._scanArmedMines(bot); }
    function _scanInkThreats(bot) { return _internal._scanInkThreats(bot); }
    function _scanZombieThreat(bot, tt, dt) { return _internal._scanZombieThreat(bot, tt, dt); }
    function _scanIncomingCharge(bot, list, dt, md, mt, ct, cd, bd) { return _internal._scanIncomingCharge(bot, list, dt, md, mt, ct, cd, bd); }
    function _scanXpOpportunity(bot, o, c, f) { return _internal._scanXpOpportunity(bot, o, c, f); }
    function _evaluateDisengageNeed(bot, target, d, tt, tv) { return _internal._evaluateDisengageNeed(bot, target, d, tt, tv); }
    function isCrampedOrCornered(bot, tt) { return _internal.isCrampedOrCornered(bot, tt); }
    function evaluateApproachAngles(bot, target, d, tt, tv) { return _internal.evaluateApproachAngles(bot, target, d, tt, tv); }
    function _scanEquipmentContext(bot, eq, t, d, ib, ma) { return _internal._scanEquipmentContext(bot, eq, t, d, ib, ma); }
    function evaluateEnemyThreatProfile(bot, t, out) { return _internal.evaluateEnemyThreatProfile(bot, t, out); }
    function evaluateGroupThreat(bot, pool, out) { return _internal.evaluateGroupThreat(bot, pool, out); }
    function findObstacleCoverPoint(bot, th, out) { return _internal.findObstacleCoverPoint(bot, th, out); }
    function _cancelActiveWeaponOrBash(bot) { return _internal._cancelActiveWeaponOrBash(bot); }
    function _lowerAiShield(bot) { return _internal._lowerAiShield(bot); }
    function _triggerEvasiveDash(bot, dx, dy, wo, id) { return _internal._triggerEvasiveDash(bot, dx, dy, wo, id); }
    function checkMineEvacuation(bot, dt) { return _internal.checkMineEvacuation(bot, dt); }
    function applyIdleMineAvoidance(bot) { return _internal.applyIdleMineAvoidance(bot); }
    function applyInkCloudAvoidance(bot, dt, c) { return _internal.applyInkCloudAvoidance(bot, dt, c); }

    var extensionHooks = {
        registerItemActions: null,
        registerWeaponActions: null,
        registerTacticalActions: null
    };

    // ------------------------------------------------------------------------
    // Acrobatic Trigger Helper
    // ------------------------------------------------------------------------
    function triggerAcrobaticManeuver(bot, type, directAngleToEnemy, side) {
        if (!bot || bot.isDead || bot.isAiDazeLocked) return false;
        var dur = (type === 'SPIN_PIROUETTE') ? 0.52
            : (type === 'CORKSCREW_FEINT') ? 0.62
            : (type === 'WHIP_BACKFLIP') ? 0.44
            : 0.48;
        bot._acroType = type;
        bot._acroDuration = dur;
        bot._acroTimer = dur;
        bot._acroSide = (side === -1 || side === 1) ? side : ((Math.random() < 0.5) ? -1 : 1);
        bot._acroBaseAngle = (typeof directAngleToEnemy === 'number' && Number.isFinite(directAngleToEnemy)) ? directAngleToEnemy : (bot.angle || 0);
        bot._acroRollVisual = 0.0;
        return true;
    }

    // ------------------------------------------------------------------------
    // Context Builder & Core Decision Loop (Zero-Allocation)
    // ------------------------------------------------------------------------
    function _syncTargetKinematics(ctx, bot, target, stepDt, skipMistakeRoll) {
        var dx = target.x - bot.x;
        var dy = target.y - bot.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        ctx.distToTarget = d;
        ctx.directAngle = Math.atan2(dy, dx);

        if (ctx.isDefault && !ctx.isSimple && !ctx.isZombie) {
            updatePerception(bot, target, stepDt);
            ctx.pTx = (typeof bot._aiPerceivedTargetX === 'number') ? bot._aiPerceivedTargetX : target.x;
            ctx.pTy = (typeof bot._aiPerceivedTargetY === 'number') ? bot._aiPerceivedTargetY : target.y;
            ctx.pVx = (typeof bot._aiPerceivedTargetVx === 'number') ? bot._aiPerceivedTargetVx : (target.vx || 0);
            ctx.pVy = (typeof bot._aiPerceivedTargetVy === 'number') ? bot._aiPerceivedTargetVy : (target.vy || 0);
            var dashSpd = (typeof advDashThrust !== 'undefined' ? advDashThrust : 1040) * 0.85;
            ctx.leadTime = Math.min(0.40, Math.max(0.06, d / Math.max(300, dashSpd)));
            ctx.leadAngle = Math.atan2((ctx.pTy + ctx.pVy * ctx.leadTime) - bot.y, (ctx.pTx + ctx.pVx * ctx.leadTime) - bot.x);

            if (!skipMistakeRoll && bot._aiMistakeCooldown <= 0 && !bot._aiMistakeActive) {
                var rolled = rollMistake(bot);
                if (rolled) {
                    bot._aiMistakeActive = rolled;
                    bot._aiMistakeTimer = (rolled === 'tunnel') ? 0.90 : 0.45;
                    bot._aiMistakeCooldown = 0.75 + Math.random() * 0.55;
                    if (rolled === 'hesitate') bot._aiHesitationTimer = 0.18 + Math.random() * 0.22;
                    else if (rolled === 'misread') bot._aiMistakeAngleOffset = (Math.random() < 0.5 ? -1 : 1) * (0.22 + Math.random() * 0.22);
                } else {
                    bot._aiMistakeCooldown = 0.35 + Math.random() * 0.25;
                }
            }
            ctx.activeMistake = bot._aiMistakeActive || null;
            ctx.isTunnelVision = (ctx.activeMistake === 'tunnel');
            ctx.aimErr = (ctx.activeMistake === 'misread') ? (bot._aiMistakeAngleOffset || 0) : 0;

            var angTargetToBot = Math.atan2(bot.y - target.y, bot.x - target.x);
            var targetPointing = Math.abs(_normAngle((target.angle || 0) - angTargetToBot));
            var botPointing = Math.abs(_normAngle((bot.angle || 0) - ctx.directAngle));
            ctx.isMutualHeadOn = (targetPointing < 0.60 && botPointing < 0.60);
            ctx.shouldDisengage = _evaluateDisengageNeed(bot, target, d, ctx.trackedThreats, ctx.isTunnelVision);
            ctx.isCramped = isCrampedOrCornered(bot, ctx.trackedThreats);
        } else {
            ctx.leadAngle = ctx.directAngle;
            ctx.pTx = target.x;
            ctx.pTy = target.y;
            ctx.pVx = target.vx || 0;
            ctx.pVy = target.vy || 0;
            ctx.leadTime = 0;
            ctx.activeMistake = null;
            ctx.isTunnelVision = false;
            ctx.aimErr = 0;
            ctx.isMutualHeadOn = false;
            ctx.shouldDisengage = false;
            ctx.isCramped = false;
        }
    }

    function _populateContext(bot, dt, pool) {
        var stepDt = _syncSimTime(bot, dt);
        // Invalidate per-tick obstacle query cache so every bot sees fresh geometry
        _tickObsCache.valid = false;
        var ctx = _ctx;
        ctx.bot = bot;
        ctx.dt = stepDt;
        ctx.pool = pool;
        ctx.isSimple = _isSimpleDifficulty();
        ctx.isDefault = _isDefaultArchetype(bot);
        ctx.isRobo = Boolean(bot.isRobo);
        ctx.isZombie = Boolean(bot.isZombie || (bot.archetype && bot.archetype.id === 'ZOMBIE'));
        ctx.dazeNorm = curves.clamp01((Number(bot.dazeValue) || 0) / 100);
        ctx.hasCharges = _hasCharges(bot);
        ctx.canWindup = _canStartWindup(bot);
        ctx.canUseTusk = _canUseTusk(bot);
        if (bot.isRobo) {
            ctx.staminaRatio = curves.clamp01((bot.fuel !== undefined ? bot.fuel : 0) / 70);
        } else if (typeof bot.stamina === 'number' && typeof bot.staminaMax === 'number' && bot.staminaMax > 0) {
            ctx.staminaRatio = curves.clamp01(bot.stamina / bot.staminaMax);
        } else {
            ctx.staminaRatio = curves.clamp01((bot.chargeMeter || 0) / Math.max(1, bot.maxCharges || 3));
        }
        var maxSegs = Math.max(1, Math.floor(bot.maxTargetSegments || 8));
        var curSegs = (bot.nodes && bot.nodes.length) ? bot.nodes.length : maxSegs;
        ctx.healthRatio = curves.clamp01(curSegs / maxSegs);
        ctx.isDamaged = (bot.isHealing === 1) || (curSegs < maxSegs);
        var headInk = (typeof bot.getHeadInkEffectStrength === 'function') ? bot.getHeadInkEffectStrength() : 0;
        ctx.isInkBlind = headInk > 0.15;

        // Tick down auxiliary timers
        if ((bot._inkAvoidTimer || 0) > 0) bot._inkAvoidTimer = Math.max(0, bot._inkAvoidTimer - stepDt);
        if ((bot._aiDisarmLockoutTimer || 0) > 0) bot._aiDisarmLockoutTimer = Math.max(0, bot._aiDisarmLockoutTimer - stepDt);
        if ((bot._aiShieldBashCooldown || 0) > 0) bot._aiShieldBashCooldown = Math.max(0, bot._aiShieldBashCooldown - stepDt);
        if ((bot._tuskSwipeCooldown || 0) > 0) bot._tuskSwipeCooldown = Math.max(0, bot._tuskSwipeCooldown - stepDt);
        if ((bot._tuskSwipeCrampedCheckTimer || 0) > 0) bot._tuskSwipeCrampedCheckTimer = Math.max(0, bot._tuskSwipeCrampedCheckTimer - stepDt);
        if ((bot._acroCooldown || 0) > 0) bot._acroCooldown = Math.max(0, bot._acroCooldown - stepDt);
        if ((bot._aiDisengageCooldown || 0) > 0) bot._aiDisengageCooldown = Math.max(0, bot._aiDisengageCooldown - stepDt);
        if ((bot._aiHesitationTimer || 0) > 0) bot._aiHesitationTimer = Math.max(0, bot._aiHesitationTimer - stepDt);
        if ((bot._aiWeaponFumbleTimer || 0) > 0) bot._aiWeaponFumbleTimer = Math.max(0, bot._aiWeaponFumbleTimer - stepDt);
        if ((bot._aiMistakeTimer || 0) > 0) {
            bot._aiMistakeTimer = Math.max(0, bot._aiMistakeTimer - stepDt);
            if (bot._aiMistakeTimer <= 0) {
                bot._aiMistakeActive = null;
                bot._aiMistakeAngleOffset = 0;
            }
        }
        bot._aiMistakeCooldown = Math.max(0, (bot._aiMistakeCooldown || 0) - stepDt);

        // Arena wall proximity (supports both circular ARENA mode and rectangular modes)
        var margin = 260;
        var arenaW = _arenaW();
        var arenaH = _arenaH();
        ctx.wallAvoidX = 0;
        ctx.wallAvoidY = 0;
        if (_isCircularArena()) {
            var acx = arenaW * 0.5;
            var acy = arenaH * 0.5;
            var aRad = _getArenaCircleRadius();
            var safeRad = Math.max(200, aRad - margin);
            var wdx = bot.x - acx;
            var wdy = bot.y - acy;
            var wDistSq = wdx * wdx + wdy * wdy;
            if (wDistSq > safeRad * safeRad && wDistSq > 1) {
                var wDist = Math.sqrt(wDistSq);
                var push = (wDist - safeRad) / margin;
                ctx.wallAvoidX = -(wdx / wDist) * push;
                ctx.wallAvoidY = -(wdy / wDist) * push;
            }
        } else {
            if (bot.x < margin) ctx.wallAvoidX += (margin - bot.x) / margin;
            else if (bot.x > arenaW - margin) ctx.wallAvoidX -= (bot.x - (arenaW - margin)) / margin;
            if (bot.y < margin) ctx.wallAvoidY += (margin - bot.y) / margin;
            else if (bot.y > arenaH - margin) ctx.wallAvoidY -= (bot.y - (arenaH - margin)) / margin;
        }
        ctx.nearWall = (ctx.wallAvoidX !== 0 || ctx.wallAvoidY !== 0);
        ctx.wallUrgency = ctx.nearWall ? Math.min(1.0, Math.sqrt(ctx.wallAvoidX * ctx.wallAvoidX + ctx.wallAvoidY * ctx.wallAvoidY)) : 0;

        // Tracked threats (attention cap)
        var cap = (typeof bot.aiAttentionCap === 'number' && bot.aiAttentionCap > 0) ? bot.aiAttentionCap : 3;
        ctx.trackedThreats = (ctx.isDefault && !ctx.isZombie) ? getTrackedThreats(bot, pool, cap) : null;

        // Hazard scanners
        _scanArmedMines(bot);
        _scanInkThreats(bot);
        _scanZombieThreat(bot, ctx.trackedThreats, stepDt);
        _scanIncomingCharge(bot, ctx.trackedThreats || pool, stepDt, 380, 0.48, 0.32, 240, false);

        // XP recovery / ambient search
        if (ctx.isDefault && !ctx.isZombie && !bot.isInked) {
            if (ctx.isDamaged) _scanXpOpportunity(bot, 950, 450, 650);
            else if (!bot.aiTarget) _scanXpOpportunity(bot, 450, 320, 380);
            else { _xpScratch.kind = 0; _xpScratch.target = null; }
        } else {
            _xpScratch.kind = 0;
            _xpScratch.target = null;
        }

        // Target & perception kinematics
        var target = (bot.aiTarget && !bot.aiTarget.isDead) ? bot.aiTarget : null;
        if (target && target.isSquid && target.isHiding) {
            bot.aiTarget = null;
            bot.aiState = 0;
            target = null;
        }
        ctx.target = target;
        ctx.isMutualHeadOn = false;
        ctx.shouldDisengage = false;
        ctx.isCramped = false;

        if (target) {
            _syncTargetKinematics(ctx, bot, target, stepDt, false);
        } else {
            ctx.distToTarget = Infinity;
            ctx.directAngle = bot.angle || 0;
            ctx.leadAngle = ctx.directAngle;
            ctx.activeMistake = null;
            ctx.isTunnelVision = false;
            ctx.aimErr = 0;
        }

        // Clean up mine flags when no armed mine is active
        if (!ctx.mine.active) {
            bot._isEvacuatingMine = false;
            bot._isScaredOfMiniMine = false;
        }

        // Populate weapon, shield, throwable, wand & ground pickup context (zero-alloc)
        _scanEquipmentContext(bot, _equipScratch, ctx.target, ctx.distToTarget, ctx.isInkBlind, ctx.mine.active);

        // Tactical threat profile, group density, cover & opportunistic target switching
        // Strictly suppressed when face-inked (inked whales lose long-range threat reading)
        if ((bot._aiTargetSwitchCooldown || 0) > 0) {
            bot._aiTargetSwitchCooldown = Math.max(0, bot._aiTargetSwitchCooldown - stepDt);
        }
        if (!ctx.isInkBlind && !ctx.isSimple && ctx.isDefault && !ctx.isZombie) {
            evaluateGroupThreat(bot, pool, _groupScratch);
            evaluateEnemyThreatProfile(bot, ctx.target, _threatScratch);
            if (ctx.target && _threatScratch.isRanged) {
                findObstacleCoverPoint(bot, ctx.target, _coverScratch);
            } else {
                _coverScratch.found = false;
            }
            // Opportunistic target switch toward isolated/vulnerable enemy when current target is shielded/high-danger
            if (ctx.target && _groupScratch.isolatedTarget && _groupScratch.isolatedTarget !== ctx.target &&
                (_threatScratch.isFrontalShielded || _threatScratch.danger >= 1.65) &&
                (bot._aiTargetSwitchCooldown || 0) <= 0 &&
                !_equipScratch.meleeSwinging && !_equipScratch.shieldBashWinding) {
                var iso = _groupScratch.isolatedTarget;
                var isoTp = evaluateEnemyThreatProfile(bot, iso, _evalTmpThreat);
                if (isoTp.isVulnerable && !isoTp.isFrontalShielded) {
                    bot.aiTarget = iso;
                    ctx.target = iso;
                    _syncTargetKinematics(ctx, bot, iso, stepDt, true);
                    evaluateEnemyThreatProfile(bot, iso, _threatScratch);
                    if (_threatScratch.isRanged) {
                        findObstacleCoverPoint(bot, iso, _coverScratch);
                    } else {
                        _coverScratch.found = false;
                    }
                    bot._aiTargetSwitchCooldown = 1.25;
                }
            }
        } else {
            _threatScratch.danger = 1.0;
            _threatScratch.isRanged = false;
            _threatScratch.isFrontalShielded = false;
            _threatScratch.isVulnerable = false;
            _threatScratch.shieldRaised = false;
            _threatScratch.shieldBashWinding = false;
            _threatScratch.weaponPhase = 'idle';
            _groupScratch.allyCount = 0;
            _groupScratch.enemyCount = 0;
            _groupScratch.outnumbered = false;
            _groupScratch.heavyOutnumbered = false;
            _groupScratch.nearestAlly = null;
            _groupScratch.allyEngagingTarget = null;
            _groupScratch.hurtAlly = null;
            _groupScratch.hurtAllyEnemy = null;
            _groupScratch.isolatedTarget = null;
            _coverScratch.found = false;
        }

        return ctx;
    }

    /**
     * Evaluates all registered Utility AI actions and selects the highest-scoring
     * action with configurable hysteresis / inertia bonus.
     */
    function evaluateActions(bot, dt, candidateEntities) {
        var pool = _getEntityList(candidateEntities);
        var ctx = _populateContext(bot, dt, pool);
        var hysteresis = _getHysteresisBonus();
        var prevId = bot._aiUtilityAction || null;
        var prevHold = bot._aiUtilityHoldTimer || 0;

        var bestAction = null;
        var bestScore = -1;
        var prevAction = null;
        var prevScore = 0;

        for (var i = 0; i < _actions.length; i++) {
            var act = _actions[i];
            var s = act.score(ctx);
            if (!Number.isFinite(s) || s <= 0) {
                _actionScores[i] = 0;
                continue;
            }
            if (act.id === prevId) {
                prevAction = act;
                prevScore = s;
                s += hysteresis;
            }
            _actionScores[i] = s;
            if (s > bestScore) {
                bestScore = s;
                bestAction = act;
            }
        }

        // Respect minimum hold time for non-bypass actions to eliminate oscillation
        if (prevAction && prevScore > 0 && prevHold > 0 && bestAction && !bestAction.priorityBypass && bestAction.id !== prevId) {
            bestAction = prevAction;
        }

        return bestAction;
    }

    /**
     * Executes one full Utility AI tick for a whale.
     * Returns the chosen action ID string (or null if skipped).
     */
    function updateBot(bot, dt, candidateEntities) {
        if (!bot || bot.isDead || bot.isNoAI || bot.isAiDazeLocked) return null;

        var stepDt = _syncSimTime(bot, dt);
        if ((bot._aiUtilityHoldTimer || 0) > 0) {
            bot._aiUtilityHoldTimer = Math.max(0, bot._aiUtilityHoldTimer - stepDt);
        }

        var chosen = evaluateActions(bot, stepDt, candidateEntities);
        if (!chosen) return null;

        if (chosen.id !== bot._aiUtilityAction) {
            bot._aiUtilityAction = chosen.id;
            bot._aiUtilityHoldTimer = (typeof chosen.minHoldTime === 'number') ? chosen.minHoldTime : _getDecisionInterval();
            bot._aiUtilitySwitchCount = (bot._aiUtilitySwitchCount || 0) + 1;
        }

        if (bot.isStaminaExhausted) {
            _cancelActiveWeaponOrBash(bot);
            _lowerAiShield(bot);
            bot._dbHoldCharge = false;
            bot._rubyLeadAimAngle = undefined;
        }
        if (chosen.id !== 'THROW_TRIDENT' && chosen.id !== 'THROW_MINI_MINE' && chosen.id !== 'STRATEGIC_RETREAT' &&
            bot._dbHoldCharge && bot.heldItem &&
            (bot.heldItem.isTrident || bot.heldItem.category === 'trident' || bot.heldItem.typeId === 'mini_mine')) {
            bot._dbHoldCharge = false;
        }
        if (chosen.id !== 'SHIELD_BLOCK' && chosen.id !== 'SHIELD_BASH' && chosen.id !== 'STRATEGIC_RETREAT' &&
            !_equipScratch.shieldBashWinding) {
            _lowerAiShield(bot);
        }
        if (chosen.id !== 'FIRE_RUBY_WAND' && !bot._rubyWindupActive && bot._rubyLeadAimAngle !== undefined) {
            bot._rubyLeadAimAngle = undefined;
        }
        if (chosen.id === 'INK_BLIND' || chosen.id === 'FLEE_MINE' || chosen.id === 'AVOID_INK' || chosen.id === 'AVOID_BOUNDARY') {
            _cancelActiveWeaponOrBash(bot);
            _lowerAiShield(bot);
            bot._dbHoldCharge = false;
            bot._rubyLeadAimAngle = undefined;
        }
        chosen.execute(_ctx);

        // Apply gentle idle naval mine deflection without overriding macro AI
        if (chosen.id !== 'FLEE_MINE' && chosen.id !== 'INK_BLIND') {
            applyIdleMineAvoidance(bot);
        }

        return chosen.id;
    }

    /**
     * Standalone dodging API kept clean for external callers & tests.
     */
    function evaluateAndDodge(bot, candidateEntities, dt, options) {
        options = options || {};
        if (!bot || bot.isDead || bot.isAiDazeLocked) return null;
        if (_isSimpleDifficulty() || !_isDodgingEnabled()) return null;

        var list = _getEntityList(candidateEntities);
        var dg = _scanIncomingCharge(
            bot,
            list,
            dt,
            options.maxDetectionDist || 380,
            options.maxTimeToImpact || 0.48,
            options.criticalImpactTime || 0.32,
            options.criticalDistance || 240,
            Boolean(options.bypassReactionDelay)
        );
        if (!dg.valid) return null;
        if (dg.delayed) {
            return {
                dodged: false,
                delayed: true,
                dashed: false,
                backwards: false,
                sideways: false,
                threat: dg.threat,
                dodgeAngle: dg.dodgeAngle,
                timeToImpact: dg.timeToImpact,
                distance: dg.distance
            };
        }

        var dazeNorm = curves.clamp01((Number(bot.dazeValue) || 0) / 100);
        var effMistake = getEffectiveMistakeChance(bot, options.baseMistakeChance);
        var rolled = null;
        if (!options.noMistakes && Math.random() < effMistake) {
            var mr = Math.random();
            if (mr < 0.34) rolled = 'panic_reverse';
            else if (mr < 0.67) rolled = 'misread';
            else rolled = 'hesitate';
            bot._aiLastMistakeType = rolled;
        }

        var preferRev = (rolled === 'panic_reverse') || dg.preferReverse;
        var dx = preferRev ? dg.backDx : Math.cos(dg.dodgeAngle);
        var dy = preferRev ? dg.backDy : Math.sin(dg.dodgeAngle);
        if (rolled === 'misread' && !preferRev) {
            var mAng = _normAngle(dg.dodgeAngle + (Math.random() < 0.5 ? -1 : 1) * (0.28 + Math.random() * 0.18));
            dx = Math.cos(mAng);
            dy = Math.sin(mAng);
        }
        _applyAdvMove(bot, dx, dy, 1.0);
        bot.targetAngle = preferRev ? dg.dodgeAngle : Math.atan2(dy, dx);

        var didDash = false;
        var dodgeChance = (typeof options.dodgeChance === 'number')
            ? options.dodgeChance
            : ((typeof defaultAiDodgeChance !== 'undefined') ? Math.min(defaultAiDodgeChance, 0.58) : 0.55);

        if (dg.critical && _canStartWindup(bot) && rolled !== 'hesitate' && Math.random() < dodgeChance) {
            var wDur = preferRev ? _getReverseTelegraphDuration(dazeNorm) : _getSideTelegraphDuration(dazeNorm);
            didDash = _triggerEvasiveDash(bot, dx, dy, wDur, Boolean(options.instantDash));
        }

        return {
            dodged: true,
            delayed: false,
            dashed: didDash,
            backwards: didDash && (bot.dashTelegraphType === 'reverse'),
            sideways: didDash && (bot.dashTelegraphType === 'sideways'),
            mistake: rolled,
            telegraphType: bot.dashTelegraphType || 'none',
            telegraphSide: bot.dashTelegraphSide || 0,
            threat: dg.threat,
            dodgeAngle: dg.dodgeAngle,
            timeToImpact: dg.timeToImpact,
            distance: dg.distance
        };
    }

    return {
        curves: curves,
        extensionHooks: extensionHooks,
        _internal: _internal,
        registerAction: registerAction,
        getActionCount: function () { return _actions.length; },
        getActionIds: function () {
            var ids = [];
            for (var i = 0; i < _actions.length; i++) ids.push(_actions[i].id);
            return ids;
        },
        getEffectiveMistakeChance: getEffectiveMistakeChance,
        rollMistake: rollMistake,
        updatePerception: updatePerception,
        getTrackedThreats: getTrackedThreats,
        evaluateApproachAngles: evaluateApproachAngles,
        evaluateEnemyThreatProfile: evaluateEnemyThreatProfile,
        evaluateGroupThreat: evaluateGroupThreat,
        findObstacleCoverPoint: findObstacleCoverPoint,
        isCrampedOrCornered: isCrampedOrCornered,
        checkMineEvacuation: checkMineEvacuation,
        applyIdleMineAvoidance: applyIdleMineAvoidance,
        applyInkCloudAvoidance: applyInkCloudAvoidance,
        triggerAcrobaticManeuver: triggerAcrobaticManeuver,
        evaluateAndDodge: evaluateAndDodge,
        evaluateActions: evaluateActions,
        updateBot: updateBot
    };
}));
