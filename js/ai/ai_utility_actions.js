// ============================================================================
// WHALE UTILITY AI — CORE ACTIONS (js/ai/ai_utility_actions.js)
// Core 15 whale actions: INK_BLIND, FLEE_MINE, AVOID_INK, SIDE_DASH_EVADE,
// REVERSE_DASH_EVADE, FLEE_ZOMBIE, AVOID_BOUNDARY, SEEK_XP,
// CONCUSSIVE_FOLLOWUP, TUSK_SWIPE, ACROBATICS, LUNGE, FLANK, APPROACH, ROAM.
// ============================================================================

(function (root, AIUtility) {
    'use strict';
    if (!AIUtility || !AIUtility._internal) return;
    var U = AIUtility._internal;
    var TWO_PI = Math.PI * 2;
    var HALF_PI = Math.PI * 0.5;
    var curves = U.curves;
    var _normAngle = U._normAngle;
    var _getCachedObstacles = U._getCachedObstacles;
    var _getWeight = U._getWeight;
    var _getSideTelegraphDuration = U._getSideTelegraphDuration;
    var _getReverseTelegraphDuration = U._getReverseTelegraphDuration;
    var _canStartWindup = U._canStartWindup;
    var _applyAdvMove = U._applyAdvMove;
    var _triggerEvasiveDash = U._triggerEvasiveDash;
    var _isAllyUnit = U._isAllyUnit;
    var getEffectiveMistakeChance = U.getEffectiveMistakeChance;
    var applyInkCloudAvoidance = U.applyInkCloudAvoidance;
    var evaluateApproachAngles = U.evaluateApproachAngles;
    var triggerAcrobaticManeuver = AIUtility.triggerAcrobaticManeuver;
    var registerAction = AIUtility.registerAction;

    // 1. INK_BLIND — Disoriented swim-shake away from walls & obstacles
    registerAction({
        id: 'INK_BLIND',
        priorityBypass: true,
        minHoldTime: 0.0,
        score: function (ctx) {
            return (ctx.bot.isInked && !ctx.isZombie) ? _getWeight('inkBlind', 1.00) : 0;
        },
        execute: function (ctx) {
            var bot = ctx.bot;
            var stepDt = ctx.dt;
            bot.aiTarget = null;
            bot.aiState = 0;
            bot.isPrimingFlank = false;
            bot._cachedThreatsTick = -1;
            if ((bot.dashWindupTimer || 0) > 0) bot.dashWindupTimer = 0;

            if (typeof bot._inkShakeBaseAngle !== 'number') bot._inkShakeBaseAngle = bot.angle || 0;
            bot._inkShakePhase = (bot._inkShakePhase || 0) + stepDt * 7.6;
            bot._inkShakeWanderTimer = (bot._inkShakeWanderTimer || 0) - stepDt;
            if (bot._inkShakeWanderTimer <= 0) {
                bot._inkShakeWanderTimer = 0.50 + Math.random() * 0.45;
                bot._inkShakeBaseAngle = _normAngle(bot._inkShakeBaseAngle + (Math.random() - 0.5) * 1.5);
            }

            var avoidX = ctx.wallAvoidX;
            var avoidY = ctx.wallAvoidY;
            var obsList = _getCachedObstacles(bot.x, bot.y, 200);
            if (obsList && obsList.length > 0) {
                for (var i = 0; i < obsList.length; i++) {
                    var obs = obsList[i];
                    if (!obs || obs.isDead) continue;
                    var dx = bot.x - obs.x, dy = bot.y - obs.y;
                    var dSq = dx * dx + dy * dy;
                    var safeR = (obs.radius || Math.max(obs.width || 0, obs.height || 0) * 0.55) + 95;
                    if (dSq < safeR * safeR && dSq > 1) {
                        var d = Math.sqrt(dSq);
                        var push = (safeR - d) / safeR;
                        avoidX += (dx / d) * push * 1.4;
                        avoidY += (dy / d) * push * 1.4;
                    }
                }
            }
            if (avoidX !== 0 || avoidY !== 0) {
                var awayAng = Math.atan2(avoidY, avoidX);
                var diff = _normAngle(awayAng - bot._inkShakeBaseAngle);
                bot._inkShakeBaseAngle = _normAngle(bot._inkShakeBaseAngle + diff * Math.min(1.0, stepDt * 6.0));
            }
            bot.targetAngle = _normAngle(bot._inkShakeBaseAngle + Math.sin(bot._inkShakePhase) * 0.95);
        }
    });

    // 2. FLEE_MINE — Armed NavalMine dash escape / Armed MiniMine swim-only scare
    registerAction({
        id: 'FLEE_MINE',
        priorityBypass: true,
        minHoldTime: 0.0,
        score: function (ctx) {
            if (!ctx.mine.active) return 0;
            if (!ctx.isRobo && !ctx.isDefault) return 0;
            var prox = curves.inverse(ctx.mine.minDist, 60, 720);
            return _getWeight('fleeMine', 1.00) * (0.85 + 0.15 * prox);
        },
        execute: function (ctx) {
            var bot = ctx.bot;
            var m = ctx.mine;
            bot._isEvacuatingMine = true;
            bot._isScaredOfMiniMine = m.sawMini;
            bot.aiState = 2;
            bot.aiTarget = null;
            bot.targetAngle = m.fleeAngle;

            // NavalMines may trigger an emergency dash; MiniMines are strictly swim-only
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
        }
    });

    // 3. AVOID_INK — Evade priming squid siphons
    registerAction({
        id: 'AVOID_INK',
        priorityBypass: true,
        minHoldTime: 0.0,
        score: function (ctx) {
            if (!ctx.isDefault || ctx.isZombie || ctx.bot.isInked || !ctx.ink.primingFound) return 0;
            return _getWeight('avoidInk', 0.96);
        },
        execute: function (ctx) {
            var bot = ctx.bot;
            if ((bot.dashWindupTimer || 0) > 0) bot.dashWindupTimer = 0;
            bot.targetAngle = ctx.ink.evadeAngle;
            applyInkCloudAvoidance(bot, ctx.dt);
        }
    });

    // 4. SIDE_DASH_EVADE — Lateral perpendicular evasion (0.2s-0.4s sideways telegraph)
    registerAction({
        id: 'SIDE_DASH_EVADE',
        priorityBypass: true,
        minHoldTime: 0.0,
        score: function (ctx) {
            if (!ctx.isDefault || ctx.isZombie || ctx.bot.isInked || ctx.isSimple) return 0;
            if (!ctx.canWindup) return 0;
            var dg = ctx.dodge;
            var th = ctx.threat;
            // High-priority evade on enemy shieldbash windup (0.6-1.0s) or close axe/mace windup
            var enemyHeavyWindup = Boolean(ctx.target && ctx.distToTarget < 250 && (th.shieldBashWinding || ((th.hasAxe || th.hasMace) && th.weaponPhase === 'windup')));
            if (enemyHeavyWindup && !dg.preferReverse) {
                return _getWeight('sideDashEvade', 0.94) * 0.97;
            }
            if (!dg.valid || dg.delayed || !dg.critical || dg.preferReverse) return 0;
            var urgency = curves.inverse(dg.timeToImpact, 0.05, 0.48);
            var distFactor = curves.inverse(dg.distance, 60, 380);
            return _getWeight('sideDashEvade', 0.94) * (0.60 + 0.25 * urgency + 0.15 * distFactor);
        },
        execute: function (ctx) {
            var bot = ctx.bot;
            var dg = ctx.dodge;
            var effMistake = getEffectiveMistakeChance(bot);
            var rolled = null;
            if (Math.random() < effMistake) {
                var mr = Math.random();
                if (mr < 0.34) rolled = 'panic_reverse';
                else if (mr < 0.67) rolled = 'misread';
                else rolled = 'hesitate';
                bot._aiLastMistakeType = rolled;
            }
            var dAng = dg.dodgeAngle;
            if (rolled === 'misread') {
                dAng = _normAngle(dAng + (Math.random() < 0.5 ? -1 : 1) * (0.28 + Math.random() * 0.18));
            }
            var dx = (rolled === 'panic_reverse') ? dg.backDx : Math.cos(dAng);
            var dy = (rolled === 'panic_reverse') ? dg.backDy : Math.sin(dAng);
            _applyAdvMove(bot, dx, dy, 1.0);
            bot.targetAngle = (rolled === 'panic_reverse') ? (bot.angle || 0) : dAng;

            var dodgeChance = (typeof defaultAiDodgeChance !== 'undefined')
                ? Math.min(defaultAiDodgeChance, 0.58)
                : 0.55;
            if (rolled !== 'hesitate' && Math.random() < dodgeChance) {
                var wDur = (rolled === 'panic_reverse')
                    ? _getReverseTelegraphDuration(ctx.dazeNorm)
                    : _getSideTelegraphDuration(ctx.dazeNorm);
                _triggerEvasiveDash(bot, dx, dy, wDur, false);
            }
        }
    });

    // 5. REVERSE_DASH_EVADE — Rear retreat dash (0.2s-0.4s reverse telegraph)
    registerAction({
        id: 'REVERSE_DASH_EVADE',
        priorityBypass: true,
        minHoldTime: 0.0,
        score: function (ctx) {
            if (!ctx.isDefault || ctx.isZombie || ctx.bot.isInked || ctx.isSimple) return 0;
            if (!ctx.canWindup) return 0;
            var dg = ctx.dodge;
            var th = ctx.threat;
            var enemyHeavyWindup = Boolean(ctx.target && ctx.distToTarget < 250 && (th.shieldBashWinding || ((th.hasAxe || th.hasMace) && th.weaponPhase === 'windup')));
            if (enemyHeavyWindup && dg.preferReverse) {
                return _getWeight('reverseDashEvade', 0.92) * 0.96;
            }
            if (!dg.valid || dg.delayed || !dg.critical || !dg.preferReverse) return 0;
            var urgency = curves.inverse(dg.timeToImpact, 0.05, 0.48);
            var distFactor = curves.inverse(dg.distance, 60, 380);
            return _getWeight('reverseDashEvade', 0.92) * (0.60 + 0.25 * urgency + 0.15 * distFactor);
        },
        execute: function (ctx) {
            var bot = ctx.bot;
            var dg = ctx.dodge;
            var effMistake = getEffectiveMistakeChance(bot);
            var hesitate = (Math.random() < effMistake * 0.33);
            if (hesitate) bot._aiLastMistakeType = 'hesitate';

            _applyAdvMove(bot, dg.backDx, dg.backDy, 1.0);
            bot.targetAngle = dg.dodgeAngle;

            var dodgeChance = (typeof defaultAiDodgeChance !== 'undefined')
                ? Math.min(defaultAiDodgeChance, 0.58)
                : 0.55;
            if (!hesitate && Math.random() < dodgeChance) {
                _triggerEvasiveDash(bot, dg.backDx, dg.backDy, _getReverseTelegraphDuration(ctx.dazeNorm), false);
            }
        }
    });

    // 6. FLEE_ZOMBIE — Avoid undead/transforming whales until fight-back limit (5s)
    registerAction({
        id: 'FLEE_ZOMBIE',
        priorityBypass: true,
        minHoldTime: 0.12,
        score: function (ctx) {
            if (!ctx.isDefault || ctx.isZombie || ctx.bot.isInked || !ctx.zombie.shouldFlee) return 0;
            var prox = curves.inverse(ctx.zombie.dist, 80, 480);
            return _getWeight('fleeZombie', 0.90) * (0.72 + 0.28 * prox);
        },
        execute: function (ctx) {
            var bot = ctx.bot;
            var z = ctx.zombie.closest;
            if (!z) return;
            bot.aiTarget = null;
            bot.aiState = 2;
            var awayAng = Math.atan2(bot.y - z.y, bot.x - z.x);
            bot.targetAngle = awayAng;
            if (ctx.zombie.dist < 220 && _canStartWindup(bot) && typeof bot.startBotDashWindup === 'function') {
                bot.startBotDashWindup();
            }
            applyInkCloudAvoidance(bot, ctx.dt);
        }
    });

    // 7. AVOID_BOUNDARY — Arena margin clearance steering (yields on soft margin during active commits)
    registerAction({
        id: 'AVOID_BOUNDARY',
        priorityBypass: true,
        minHoldTime: 0.08,
        score: function (ctx) {
            if (!ctx.nearWall || (ctx.bot.dashWindupTimer || 0) > 0) return 0;
            var urgency = ctx.wallUrgency || 0;
            if (urgency < 0.45 && (ctx.equip.meleeSwinging || ctx.equip.shieldBashWinding || ctx.bot._dbHoldCharge)) {
                return 0;
            }
            var baseW = _getWeight('avoidBoundary', 0.88);
            return (urgency >= 0.45) ? Math.max(baseW, 1.08) : (baseW * 0.86);
        },
        execute: function (ctx) {
            var bot = ctx.bot;
            if (ctx.wallAvoidX !== 0 || ctx.wallAvoidY !== 0) {
                bot.targetAngle = Math.atan2(ctx.wallAvoidY, ctx.wallAvoidX);
            }
        }
    });

    // 8. SEEK_XP — Recovery when injured & out of immediate combat, or idle opportunism
    registerAction({
        id: 'SEEK_XP',
        priorityBypass: false,
        minHoldTime: 0.20,
        score: function (ctx) {
            if (!ctx.isDefault || ctx.isZombie || ctx.bot.isInked) return 0;
            if (ctx.xp.kind === 0) return 0;
            var underImmediateThreat = Boolean(ctx.target && ctx.distToTarget < 520);
            if (ctx.isDamaged) {
                // Only divert to XP during active close combat if seriously hurt; otherwise keep fighting!
                if (underImmediateThreat) {
                    if (ctx.healthRatio >= 0.30) return 0;
                    var lowHpFit = (ctx.xp.kind === 1) ? 0.62 : 0.52;
                    return _getWeight('seekXp', 0.84) * lowHpFit;
                }
                var dBoost = (ctx.xp.kind === 1) ? 0.92 : ((ctx.xp.kind === 2) ? 0.86 : 0.80);
                return _getWeight('seekXp', 0.84) * dBoost;
            }
            if (!ctx.target) {
                return _getWeight('seekXp', 0.84) * 0.65;
            }
            return 0;
        },
        execute: function (ctx) {
            var bot = ctx.bot;
            var xp = ctx.xp;
            if (ctx.isDamaged && (!ctx.target || ctx.distToTarget >= 520 || ctx.healthRatio < 0.30)) {
                bot.aiTarget = null;
            }

            if (xp.kind === 1 && xp.target) {
                bot.targetAngle = xp.angle;
                bot.aiState = 4;
                if (xp.dist < 160 && _canStartWindup(bot) && Math.random() < 0.25 && typeof bot.startBotDashWindup === 'function') {
                    bot.startBotDashWindup();
                }
            } else if (xp.kind === 2 && xp.target) {
                var c = xp.target;
                if (ctx.isDamaged) {
                    var curAng = Math.atan2(bot.y - c.y, bot.x - c.x);
                    var nextAng = curAng + 1.2 * ctx.dt;
                    var cx = c.x + Math.cos(nextAng) * 65;
                    var cy = c.y + Math.sin(nextAng) * 65;
                    bot.targetAngle = Math.atan2(cy - bot.y, cx - bot.x);
                    bot.aiState = 5;
                } else {
                    bot.targetAngle = xp.angle;
                }
            } else if (xp.kind === 3 && xp.target) {
                bot.targetAngle = xp.angle;
                if (ctx.isDamaged) bot.aiState = 6;
                var fChance = ctx.isDamaged ? 0.40 : 0.35;
                if (xp.dist < 160 && _canStartWindup(bot) && Math.random() < fChance && typeof bot.startBotDashWindup === 'function') {
                    bot.startBotDashWindup();
                }
            }
            applyInkCloudAvoidance(bot, ctx.dt);
        }
    });

    // 9. (Merged into STRATEGIC_RETREAT below to eliminate duplicate retreat logic)

    // 10. CONCUSSIVE_FOLLOWUP — Tight-circling tusk sweep/bash on dazed opponents (30..79)
    registerAction({
        id: 'CONCUSSIVE_FOLLOWUP',
        priorityBypass: false,
        minHoldTime: 0.16,
        score: function (ctx) {
            if (!ctx.isDefault || ctx.isSimple || ctx.isZombie || ctx.isRobo || !ctx.target || ctx.target.isMothership) return 0;
            if (!ctx.canUseTusk || ctx.bot.isAiDazeLocked || ctx.bot.isInked) return 0;
            var td = Math.max(0, Math.min(100, Number(ctx.target.dazeValue) || 0));
            var activeFollow = (ctx.bot._aiConcussTarget === ctx.target && (ctx.bot._aiConcussFollowupsLeft || 0) > 0 && (ctx.bot._aiConcussWindowTimer || 0) > 0);
            var canStart = ((ctx.target.isDazedFaceActive || td >= 30) && td < 80 && ctx.distToTarget < 500);
            if (!activeFollow && !canStart) return 0;
            if (ctx.distToTarget > 520 || td >= 80 || ctx.target.isAiDazeLocked) return 0;
            return _getWeight('concussiveFollowup', 0.76) * 0.96;
        },
        execute: function (ctx) {
            var bot = ctx.bot;
            var target = ctx.target;
            var d = ctx.distToTarget;
            var stepDt = ctx.dt;

            // Peel off if third-party threat rushes in
            if (!ctx.isTunnelVision && ctx.trackedThreats) {
                for (var ti = 0; ti < ctx.trackedThreats.length; ti++) {
                    var other = ctx.trackedThreats[ti];
                    if (!other || other === bot || other === target || other.isDead) continue;
                    var odx = other.x - bot.x, ody = other.y - bot.y;
                    var odSq = odx * odx + ody * ody;
                    var agg = Boolean(other.isDashing || (other.dashWindupTimer && other.dashWindupTimer > 0));
                    if (odSq < 220 * 220 || (agg && odSq < 340 * 340)) {
                        bot._aiConcussFollowupsLeft = 0;
                        bot._aiConcussWindowTimer = 0;
                        bot._aiConcussTarget = null;
                        return;
                    }
                }
            }

            if (bot._aiConcussTarget !== target) {
                var td = Math.max(0, Math.min(100, Number(target.dazeValue) || 0));
                bot._aiConcussTarget = target;
                bot._aiConcussFollowupsLeft = (td >= 50) ? 1 : 2;
                bot._aiConcussWindowTimer = 2.6;
                bot._aiConcussStyle = (Math.random() < 0.5) ? 'SWEEP' : 'BASH';
                bot._aiConcussStyleTimer = 0.45 + Math.random() * 0.35;
                bot._aiConcussSweepPhase = 0;
            }
            bot._aiConcussWindowTimer = Math.max(0, (bot._aiConcussWindowTimer || 0) - stepDt);
            bot._aiConcussStyleTimer = (bot._aiConcussStyleTimer || 0) - stepDt;
            if (!bot._aiConcussStyle || bot._aiConcussStyleTimer <= 0) {
                bot._aiConcussStyle = (bot._aiConcussStyle === 'SWEEP') ? 'BASH' : 'SWEEP';
                bot._aiConcussStyleTimer = 0.40 + Math.random() * 0.35;
            }

            var headNode = (target.nodes && target.nodes[0]) ? target.nodes[0] : target;
            var tAng = target.angle || 0;
            var tLen = target.tuskLength || 42;
            var aimX = headNode.x + Math.cos(tAng) * (tLen * 0.45) + (target.vx || 0) * Math.min(0.28, d / 900);
            var aimY = headNode.y + Math.sin(tAng) * (tLen * 0.45) + (target.vy || 0) * Math.min(0.28, d / 900);
            var clashAimAngle = Math.atan2(aimY - bot.y, aimX - bot.x) + ctx.aimErr;

            var botRad = (bot.nodes && bot.nodes[0] && bot.nodes[0].radius) ? bot.nodes[0].radius : 14;
            var tgtRad = (headNode && headNode.radius) ? headNode.radius : 14;
            var tuskReach = (bot.tuskLength || 52) + botRad + tgtRad;
            var tightOrbitR = Math.max(85, tuskReach * 1.15);
            var dirX = Math.cos(ctx.directAngle);
            var dirY = Math.sin(ctx.directAngle);
            var side = bot._aiSparSide || 1;
            var perpX = -dirY * side;
            var perpY = dirX * side;
            var radialPull = Math.max(-0.55, Math.min(0.95, (d - tightOrbitR) / 65));
            var moveX = dirX * radialPull + perpX * 0.86;
            var moveY = dirY * radialPull + perpY * 0.86;

            bot.isPrimingFlank = false;
            bot._aiSparState = 'PROBE';

            if (bot._aiConcussStyle === 'SWEEP') {
                bot._aiConcussSweepPhase = (bot._aiConcussSweepPhase || 0) + stepDt * 15.5;
                var sWave = Math.sin(bot._aiConcussSweepPhase) * side;
                var shaped = (sWave >= 0 ? 1 : -1) * Math.pow(Math.abs(sWave), 0.55);
                bot.targetAngle = _normAngle(clashAimAngle + shaped * 0.92);
                bot.angularVelocity = (bot.angularVelocity || 0) + Math.cos(bot._aiConcussSweepPhase) * side * 22.0 * stepDt;
                _applyAdvMove(bot, moveX, moveY, 0.94);
            } else {
                bot.targetAngle = _normAngle(clashAimAngle);
                if (d > tightOrbitR + 20) {
                    moveX = Math.cos(clashAimAngle) * 0.85 + perpX * 0.35;
                    moveY = Math.sin(clashAimAngle) * 0.85 + perpY * 0.35;
                }
                _applyAdvMove(bot, moveX, moveY, 1.0);
                var headingDiff = Math.abs(_normAngle(bot.targetAngle - (bot.angle || 0)));
                var engageDist = (bot.archetype && typeof bot.archetype.engageDist === 'number') ? bot.archetype.engageDist : 340;
                if (ctx.canWindup && d < engageDist + 40 && headingDiff < 0.55) {
                    if (typeof bot.startBotDashWindupInDirection === 'function') {
                        bot.startBotDashWindupInDirection(Math.cos(bot.angle || 0), Math.sin(bot.angle || 0));
                    } else if (typeof bot.startBotDashWindup === 'function') {
                        bot.startBotDashWindup();
                    }
                }
            }
        }
    });

    // 11. TUSK_SWIPE — Close-quarters sword-like side-to-side tusk sweep
    registerAction({
        id: 'TUSK_SWIPE',
        priorityBypass: false,
        minHoldTime: 0.12,
        score: function (ctx) {
            if (!ctx.isDefault || ctx.isSimple || ctx.isZombie || !ctx.target || ctx.target.isMothership) return 0;
            if (ctx.target.isZombie || ctx.target.isTransforming || !ctx.canUseTusk) return 0;
            if (ctx.bot.isDashing || ctx.bot.isRetracting || (ctx.bot.dashWindupTimer || 0) > 0 || (ctx.bot.retractWindupTimer || 0) > 0) return 0;
            if ((ctx.bot._tuskSwipeTimer || 0) > 0) return _getWeight('tuskSwipe', 0.74) * 1.05;
            if ((ctx.bot._tuskSwipeCooldown || 0) > 0) return 0;

            var botRad = (ctx.bot.nodes && ctx.bot.nodes[0] && ctx.bot.nodes[0].radius) ? ctx.bot.nodes[0].radius : 14;
            var tgtRad = (ctx.target.nodes && ctx.target.nodes[0] && ctx.target.nodes[0].radius) ? ctx.target.nodes[0].radius : 14;
            var reach = (ctx.bot.tuskLength || 52) + botRad + tgtRad;
            if (ctx.distToTarget > Math.max(155, reach * 2.05)) return 0;

            var aimDiff = Math.abs(_normAngle(ctx.directAngle - (ctx.bot.angle || 0)));
            if (aimDiff >= 1.15) return 0;

            var trigger = false;
            if (ctx.isCramped) {
                if ((ctx.bot._tuskSwipeCrampedCheckTimer || 0) <= 0) {
                    ctx.bot._tuskSwipeCrampedCheckTimer = 0.50 + Math.random() * 0.20;
                    trigger = (Math.random() < 0.40);
                }
            } else {
                trigger = (Math.random() < Math.min(1.0, 0.38 * ctx.dt));
            }
            if (!trigger) return 0;

            var dur = 0.55 + Math.random() * 0.40;
            ctx.bot._tuskSwipeDuration = dur;
            ctx.bot._tuskSwipeTimer = dur;
            ctx.bot._tuskSwipePhase = 0;
            ctx.bot._tuskSwipeFreq = 14.5 + Math.random() * 3.5;
            ctx.bot._tuskSwipeAmp = 0.92 + Math.random() * 0.22;
            ctx.bot._tuskSwipeDir = (Math.random() < 0.5) ? 1 : -1;
            ctx.bot._tuskSwipeFootwork = 'STRAFE';
            ctx.bot._tuskSwipeFootworkTimer = 0.22 + Math.random() * 0.16;
            return _getWeight('tuskSwipe', 0.74) * 1.02;
        },
        execute: function (ctx) {
            var bot = ctx.bot;
            var target = ctx.target;
            var stepDt = ctx.dt;
            var d = ctx.distToTarget;
            var botRad = (bot.nodes && bot.nodes[0] && bot.nodes[0].radius) ? bot.nodes[0].radius : 14;
            var tgtRad = (target.nodes && target.nodes[0] && target.nodes[0].radius) ? target.nodes[0].radius : 14;
            var tuskReach = (bot.tuskLength || 52) + botRad + tgtRad;
            var exitDist = Math.max(210, tuskReach * 2.75);

            if (d > exitDist) {
                bot._tuskSwipeTimer = 0;
                bot._tuskSwipeCooldown = 2.4 + Math.random() * 2.0;
                return;
            }
            bot._tuskSwipeTimer = (bot._tuskSwipeTimer || 0) - stepDt;
            if (bot._tuskSwipeTimer <= 0) {
                bot._tuskSwipeTimer = 0;
                bot._tuskSwipeCooldown = ctx.isCramped ? (2.2 + Math.random() * 1.2) : (3.6 + Math.random() * 3.0);
                return;
            }

            var freqScale = 1.0 - ctx.dazeNorm * 0.22;
            var effFreq = (bot._tuskSwipeFreq || 15.5) * freqScale;
            bot._tuskSwipePhase = (bot._tuskSwipePhase || 0) + effFreq * stepDt;
            var rawWave = Math.sin(bot._tuskSwipePhase) * (bot._tuskSwipeDir || 1);
            var shapedWave = (rawWave >= 0 ? 1 : -1) * Math.pow(Math.abs(rawWave), 0.55);
            bot.targetAngle = _normAngle(ctx.leadAngle + shapedWave * (bot._tuskSwipeAmp || 1.0) + ctx.aimErr);
            bot.angularVelocity = (bot.angularVelocity || 0) + Math.cos(bot._tuskSwipePhase) * (bot._tuskSwipeDir || 1) * (24.0 * freqScale) * stepDt;
            bot.isPrimingFlank = false;

            bot._tuskSwipeFootworkTimer = (bot._tuskSwipeFootworkTimer || 0) - stepDt;
            if (bot._tuskSwipeFootworkTimer <= 0) {
                bot._tuskSwipeFootworkTimer = 0.22 + Math.random() * 0.20;
                var rFw = Math.random();
                var targetAgg = Boolean((target.dashWindupTimer && target.dashWindupTimer > 0) || target.isDashing);
                if (targetAgg && d < tuskReach * 1.65) bot._tuskSwipeFootwork = 'BACKSTRAFE';
                else if (d > tuskReach * 1.35) bot._tuskSwipeFootwork = (rFw < 0.65) ? 'ADVANCE_CUT' : 'STRAFE';
                else if (d < tuskReach * 0.90) bot._tuskSwipeFootwork = (rFw < 0.60) ? 'BACKSTRAFE' : 'RETREAT_CUT';
                else if (rFw < 0.40) bot._tuskSwipeFootwork = 'STRAFE';
                else if (rFw < 0.65) bot._tuskSwipeFootwork = 'BACKSTRAFE';
                else if (rFw < 0.85) bot._tuskSwipeFootwork = 'ADVANCE_CUT';
                else bot._tuskSwipeFootwork = 'RETREAT_CUT';
                if (Math.random() < 0.35) bot._tuskSwipeDir = -(bot._tuskSwipeDir || 1);
            }

            var dirX = Math.cos(ctx.directAngle);
            var dirY = Math.sin(ctx.directAngle);
            var side = bot._tuskSwipeDir || 1;
            var perpX = -dirY * side;
            var perpY = dirX * side;
            var fw = bot._tuskSwipeFootwork || 'STRAFE';
            var desiredDist = Math.max(85, tuskReach * 1.15);
            var moveX, moveY, moveMag;

            if (fw === 'BACKSTRAFE') {
                moveX = -dirX * 0.56 + perpX * 0.82;
                moveY = -dirY * 0.56 + perpY * 0.82;
                moveMag = 0.92;
            } else if (fw === 'ADVANCE_CUT') {
                moveX = dirX * 0.62 + perpX * 0.78;
                moveY = dirY * 0.62 + perpY * 0.78;
                moveMag = 0.95;
            } else if (fw === 'RETREAT_CUT') {
                moveX = -dirX * 0.72 + perpX * 0.68;
                moveY = -dirY * 0.72 + perpY * 0.68;
                moveMag = 0.90;
            } else {
                var rBias = (d > desiredDist + 18) ? 0.45 : ((d < desiredDist - 18) ? -0.45 : 0.0);
                moveX = dirX * rBias + perpX * 0.86;
                moveY = dirY * rBias + perpY * 0.86;
                moveMag = 0.88;
            }

            var safeApproach = evaluateApproachAngles(bot, target, d, ctx.trackedThreats, ctx.isTunnelVision);
            if (safeApproach && safeApproach.score > -200) {
                moveX = moveX * 0.78 + safeApproach.moveX * 0.22;
                moveY = moveY * 0.78 + safeApproach.moveY * 0.22;
            }
            _applyAdvMove(bot, moveX, moveY, moveMag);

            if (ctx.canWindup && Math.random() < Math.min(1.0, 0.35 * stepDt)) {
                var targetLunge = Boolean((target.dashWindupTimer && target.dashWindupTimer > 0) || target.isDashing);
                var dashDx = perpX, dashDy = perpY;
                var wDur = _getSideTelegraphDuration(ctx.dazeNorm);
                if (targetLunge && d < tuskReach * 1.75) {
                    dashDx = -Math.cos(bot.angle || 0);
                    dashDy = -Math.sin(bot.angle || 0);
                    wDur = _getReverseTelegraphDuration(ctx.dazeNorm);
                } else if (fw === 'ADVANCE_CUT') {
                    dashDx = dirX * 0.55 + perpX * 0.83;
                    dashDy = dirY * 0.55 + perpY * 0.83;
                    wDur = undefined;
                }
                _triggerEvasiveDash(bot, dashDx, dashDy, wDur, false);
            }
        }
    });

    // 12. ACROBATICS — Barrel rolls, spin pirouettes, corkscrew feints, whip backflips
    registerAction({
        id: 'ACROBATICS',
        priorityBypass: false,
        minHoldTime: 0.14,
        score: function (ctx) {
            if (!ctx.isDefault || ctx.isSimple || ctx.isZombie || ctx.isRobo || !ctx.target || ctx.target.isMothership) return 0;
            if (ctx.target.isZombie || ctx.target.isTransforming || !ctx.canUseTusk) return 0;
            if ((ctx.bot.dashWindupTimer || 0) > 0 || (ctx.bot.retractWindupTimer || 0) > 0) return 0;
            if (ctx.bot._acroType) return _getWeight('acrobatics', 0.72) * 1.05;
            if ((ctx.bot._acroCooldown || 0) > 0 || ctx.distToTarget > 420) return 0;
            var enemyAgg = Boolean((ctx.target.dashWindupTimer && ctx.target.dashWindupTimer > 0) || ctx.target.isDashing);
            var rate = enemyAgg ? 0.95 : (ctx.isCramped ? 0.72 : 0.36);
            if (Math.random() >= Math.min(1.0, rate * ctx.dt)) return 0;

            var r = Math.random();
            var chosen = 'BARREL_ROLL';
            if (enemyAgg && ctx.distToTarget < 320) chosen = (r < 0.55) ? 'BARREL_ROLL' : 'WHIP_BACKFLIP';
            else if (ctx.isCramped || ctx.distToTarget < 185) chosen = (r < 0.48) ? 'SPIN_PIROUETTE' : ((r < 0.80) ? 'BARREL_ROLL' : 'WHIP_BACKFLIP');
            else chosen = (r < 0.46) ? 'CORKSCREW_FEINT' : ((r < 0.78) ? 'BARREL_ROLL' : 'SPIN_PIROUETTE');
            triggerAcrobaticManeuver(ctx.bot, chosen, ctx.directAngle);
            return _getWeight('acrobatics', 0.72) * 1.02;
        },
        execute: function (ctx) {
            var bot = ctx.bot;
            var activeType = bot._acroType;
            if (!activeType) return;
            bot._acroTimer = (bot._acroTimer || 0) - ctx.dt;
            var dur = Math.max(0.05, bot._acroDuration || 0.48);
            var p = curves.clamp01(1.0 - (Math.max(0, bot._acroTimer) / dur));
            bot._acroRollVisual = p;
            if (bot._acroTimer <= 0) {
                bot._acroType = null;
                bot._acroTimer = 0;
                bot._acroRollVisual = 0;
                bot._acroCooldown = ctx.isCramped ? (1.6 + Math.random() * 1.2) : (2.6 + Math.random() * 2.2);
                return;
            }
            var dirX = Math.cos(ctx.directAngle);
            var dirY = Math.sin(ctx.directAngle);
            var side = bot._acroSide || 1;
            var perpX = -dirY * side;
            var perpY = dirX * side;
            var moveX = perpX, moveY = perpY;

            if (activeType === 'BARREL_ROLL') {
                var arcBias = Math.cos(p * Math.PI) * 0.42;
                moveX = perpX * 0.90 + dirX * arcBias;
                moveY = perpY * 0.90 + dirY * arcBias;
                bot.targetAngle = ctx.leadAngle;
                if (p < 0.16 && ctx.canWindup && typeof bot.dashInDirection === 'function') {
                    bot.dashInDirection(perpX, perpY);
                }
            } else if (activeType === 'SPIN_PIROUETTE') {
                bot.targetAngle = _normAngle(bot._acroBaseAngle + side * (p * TWO_PI));
                moveX = perpX * 0.85 + dirX * 0.35;
                moveY = perpY * 0.85 + dirY * 0.35;
            } else if (activeType === 'CORKSCREW_FEINT') {
                var sWeave = Math.sin(p * Math.PI * 2.5);
                moveX = dirX * 0.52 + perpX * sWeave * 0.95;
                moveY = dirY * 0.52 + perpY * sWeave * 0.95;
                bot.targetAngle = _normAngle(ctx.leadAngle + sWeave * 0.32);
                if (p > 0.72 && ctx.canWindup && typeof bot.startBotDashWindupInDirection === 'function') {
                    bot.startBotDashWindupInDirection(Math.cos(ctx.leadAngle), Math.sin(ctx.leadAngle));
                }
            } else if (activeType === 'WHIP_BACKFLIP') {
                moveX = -dirX * 0.74 + perpX * 0.67;
                moveY = -dirY * 0.74 + perpY * 0.67;
                bot.targetAngle = ctx.leadAngle;
                if (p < 0.18 && ctx.canWindup && typeof bot.dashInDirection === 'function') {
                    bot.dashInDirection(moveX, moveY);
                }
            }
            bot.isPrimingFlank = true;
            _applyAdvMove(bot, moveX, moveY, 1.0);
        }
    });

    // 13. LUNGE — Aggressive tusk lunge / directional dash when lined up
    registerAction({
        id: 'LUNGE',
        priorityBypass: false,
        minHoldTime: 0.12,
        score: function (ctx) {
            if (!ctx.target || !ctx.canWindup) return 0;
            if (!ctx.isDefault || ctx.isSimple || ctx.isZombie || !ctx.canUseTusk) return 0;
            var engageDist = (ctx.bot.archetype && typeof ctx.bot.archetype.engageDist === 'number') ? ctx.bot.archetype.engageDist : 340;
            if (ctx.distToTarget > engageDist) return 0;
            var headingDiff = Math.abs(_normAngle(ctx.leadAngle - (ctx.bot.angle || 0)));
            if (headingDiff > 0.62) return 0;
            var th = ctx.threat;
            // Avoid suicidal frontal dives into a raised shield, heavy windup, or outnumbered cluster
            if (th.isFrontalShielded && !th.isVulnerable) return _getWeight('lunge', 0.70) * 0.25;
            if ((th.hasAxe || th.hasMace) && th.weaponPhase === 'windup') return _getWeight('lunge', 0.70) * 0.30;
            var outPenalty = ctx.group.outnumbered ? 0.55 : 1.0;
            var alignScore = curves.inverse(headingDiff, 0, 0.62);
            var distScore = curves.bell(ctx.distToTarget, engageDist * 0.55, engageDist * 0.55);
            var targetDazeBonus = ((Number(ctx.target.dazeValue) || 0) >= 80 || ctx.target.isAiDazeLocked) ? 0.22 : 0;
            var vulnBonus = th.isVulnerable ? 0.20 : 0;
            return _getWeight('lunge', 0.70) * outPenalty * Math.min(1.0, 0.45 + 0.30 * alignScore + 0.25 * distScore + targetDazeBonus + vulnBonus);
        },
        execute: function (ctx) {
            var bot = ctx.bot;
            var target = ctx.target;
            var d = ctx.distToTarget;
            bot.isPrimingFlank = false;
            bot._aiSparState = 'PROBE';
            bot.targetAngle = ctx.leadAngle + (bot.aiAimJitter || 0) + ctx.aimErr;
            _applyAdvMove(bot, Math.cos(ctx.leadAngle), Math.sin(ctx.leadAngle), 1.0);

            var relApproach = Math.abs(_normAngle(ctx.directAngle - (target.angle || 0)));
            var isFlank = (relApproach >= (35 * Math.PI / 180) && relApproach <= (145 * Math.PI / 180));
            var dashChance = (bot.archetype && typeof bot.archetype.dashChance === 'number') ? bot.archetype.dashChance : 0.75;
            var lungeProb = (isFlank || ctx.activeMistake === 'overcommit') ? dashChance : (dashChance * 0.72);
            if (ctx.canWindup && d < ((bot.archetype && bot.archetype.engageDist) || 340) && Math.random() < lungeProb) {
                if (typeof bot.startBotDashWindupInDirection === 'function') {
                    bot.startBotDashWindupInDirection(Math.cos(bot.angle || 0), Math.sin(bot.angle || 0));
                } else if (typeof bot.startBotDashWindup === 'function') {
                    bot.startBotDashWindup();
                }
            }
        }
    });

    // 14. FLANK — Scored 8-angle flank approach, head-on slip, lateral weave & sparring
    registerAction({
        id: 'FLANK',
        priorityBypass: false,
        minHoldTime: 0.16,
        score: function (ctx) {
            if (!ctx.target || !ctx.isDefault || ctx.isSimple || ctx.isZombie) return 0;
            if (!ctx.canUseTusk && !ctx.equip.meleeWep && !ctx.equip.rubyWand && !ctx.equip.trident && !ctx.target.isMothership) {
                return _getWeight('flank', 0.64) * 1.05;
            }
            var th = ctx.threat;
            var headOnBoost = ctx.isMutualHeadOn ? 0.16 : 0;
            var shieldFlankBoost = th.shieldRaised ? 0.22 : 0;
            var heavyFlankBoost = (th.hasAxe || th.hasMace) ? 0.14 : 0;
            var pincerBoost = ctx.group.allyEngagingTarget ? 0.12 : 0;
            var distFit = curves.bell(ctx.distToTarget, 220, 320);
            return _getWeight('flank', 0.64) * Math.min(1.15, 0.72 + 0.18 * distFit + headOnBoost + shieldFlankBoost + heavyFlankBoost + pincerBoost);
        },
        execute: function (ctx) {
            var bot = ctx.bot;
            var target = ctx.target;
            var d = ctx.distToTarget;
            var stepDt = ctx.dt;

            // Truly unarmed whale (no tusk or wearing head armor, and no weapon) strafes at safe radius
            if (!ctx.canUseTusk && !ctx.equip.meleeWep && !ctx.equip.rubyWand && !ctx.equip.trident && !target.isMothership) {
                var eDirX = Math.cos(ctx.directAngle);
                var eDirY = Math.sin(ctx.directAngle);
                if (!bot._aiSparSide) bot._aiSparSide = (Math.sin(bot.swimPhase || 0) >= 0 ? 1 : -1);
                var ePerpX = -eDirY * bot._aiSparSide;
                var ePerpY = eDirX * bot._aiSparSide;
                var eRad = (d < 230) ? -0.65 : ((d > 350) ? 0.45 : 0.0);
                bot.targetAngle = ctx.leadAngle;
                _applyAdvMove(bot, eDirX * eRad + ePerpX * 0.85, eDirY * eRad + ePerpY * 0.85, 0.95);
                return;
            }

            // Defensive zombie flanking tactics when fighting back (>= 5s)
            if (target.isZombie || target.isTransforming) {
                var angZToMe = Math.atan2(bot.y - target.y, bot.x - target.x);
                var zAimDiff = Math.abs(_normAngle((target.angle || 0) - angZToMe));
                var zCharging = zAimDiff < (60 * Math.PI / 180);
                var totalNodes = (target.nodes && target.nodes.length) ? target.nodes.length : 1;
                var spineIdx = Math.min(totalNodes - 1, Math.max(0, Math.floor(totalNodes * 0.55)));
                var tNode = (target.nodes && target.nodes[spineIdx]) ? target.nodes[spineIdx] : target;
                var perpD = (Math.sin(bot.swimPhase || 0) >= 0 ? 1 : -1) * HALF_PI;
                var fAimX = tNode.x + ctx.pVx * (ctx.leadTime * 0.6) + Math.cos((target.angle || 0) + perpD) * 125;
                var fAimY = tNode.y + ctx.pVy * (ctx.leadTime * 0.6) + Math.sin((target.angle || 0) + perpD) * 125;

                if (zCharging && d < 340) {
                    var dSide = (Math.sin(bot.swimPhase || 0) >= 0 ? 1 : -1) * 1.55;
                    var dAng = (target.angle || 0) + dSide;
                    _applyAdvMove(bot, Math.cos(dAng), Math.sin(dAng), 1.0);
                    bot.targetAngle = ctx.leadAngle;
                    if (d < 210 && ctx.canWindup && Math.random() < 0.40) {
                        _triggerEvasiveDash(bot, Math.cos(dAng), Math.sin(dAng), _getSideTelegraphDuration(ctx.dazeNorm), false);
                    }
                } else {
                    bot.targetAngle = Math.atan2(fAimY - bot.y, fAimX - bot.x) + (bot.aiAimJitter || 0);
                    var relZ = Math.abs(_normAngle(ctx.directAngle - (target.angle || 0)));
                    if (relZ >= (50 * Math.PI / 180) && relZ <= (140 * Math.PI / 180) && d < 330 && ctx.canWindup) {
                        var hDiffZ = Math.abs(_normAngle(bot.targetAngle - (bot.angle || 0)));
                        if (hDiffZ < 0.40 && Math.random() < 0.65 && typeof bot.startBotDashWindup === 'function') {
                            bot.startBotDashWindup();
                        }
                    }
                }
                return;
            }

            // Hesitation mistake hold
            if ((bot._aiHesitationTimer || 0) > 0) {
                bot.isPrimingFlank = false;
                bot.targetAngle = ctx.leadAngle + ctx.aimErr;
                _applyAdvMove(bot, Math.cos(bot.angle || 0), Math.sin(bot.angle || 0), 0.15);
                return;
            }

            // Sparring state rotation (SIDEDASH / BACKSTRAFE / PROBE / SPACING)
            bot._aiSparTimer = (bot._aiSparTimer || 0) - stepDt;
            bot._aiSparFeintPhase = (bot._aiSparFeintPhase || 0) + stepDt * 3.8;
            if (!bot._aiSparSide) bot._aiSparSide = (Math.sin(bot.swimPhase || 0) >= 0 ? 1 : -1);

            var curState = bot._aiSparState || 'SPACING';
            if (curState === 'DISENGAGE' || bot._aiSparTimer <= 0) {
                bot._aiSparSide = (Math.random() < 0.45) ? -bot._aiSparSide : bot._aiSparSide;
                if (ctx.activeMistake === 'overcommit' && d < 420) {
                    curState = 'PROBE';
                    bot._aiSparTimer = 0.45 + Math.random() * 0.30;
                } else if (ctx.isMutualHeadOn && d < 360) {
                    var rHo = Math.random();
                    if (rHo < 0.46) curState = 'PROBE';
                    else if (rHo < 0.76) curState = 'SIDEDASH';
                    else if (rHo < 0.90) curState = 'SPACING';
                    else curState = 'BACKSTRAFE';
                    bot._aiSparTimer = 0.32 + Math.random() * 0.34;
                } else if (d < 175) {
                    var rCl = Math.random();
                    if (rCl < 0.50) curState = 'PROBE';
                    else if (rCl < 0.75) curState = 'SIDEDASH';
                    else curState = 'BACKSTRAFE';
                    bot._aiSparTimer = 0.28 + Math.random() * 0.28;
                } else if (d < 340) {
                    var rMd = Math.random();
                    if (rMd < 0.62) curState = 'PROBE';
                    else if (rMd < 0.80) curState = 'SPACING';
                    else if (rMd < 0.92) curState = 'SIDEDASH';
                    else curState = 'BACKSTRAFE';
                    bot._aiSparTimer = 0.40 + Math.random() * 0.45;
                } else {
                    curState = (Math.random() < 0.72) ? 'PROBE' : 'SPACING';
                    bot._aiSparTimer = 0.45 + Math.random() * 0.45;
                }
            }
            bot._aiSparState = curState;

            var bestApproach = evaluateApproachAngles(bot, target, d, ctx.trackedThreats, ctx.isTunnelVision);
            var dirToX = Math.cos(ctx.directAngle);
            var dirToY = Math.sin(ctx.directAngle);
            var perpX = -dirToY * bot._aiSparSide;
            var perpY = dirToX * bot._aiSparSide;
            var moveX = bestApproach.moveX;
            var moveY = bestApproach.moveY;

            if (curState === 'BACKSTRAFE') {
                var feint = Math.sin(bot._aiSparFeintPhase) * 0.22;
                moveX = -dirToX * 0.45 + perpX * (0.88 + feint);
                moveY = -dirToY * 0.45 + perpY * (0.88 + feint);
                bot.isPrimingFlank = true;
                bot.targetAngle = ctx.leadAngle + ctx.aimErr;
                _applyAdvMove(bot, moveX, moveY, 0.96);
                if (ctx.canWindup && ctx.activeMistake === 'panic_reverse' && d < 260) {
                    _triggerEvasiveDash(bot, -Math.cos(bot.angle || 0), -Math.sin(bot.angle || 0), _getReverseTelegraphDuration(ctx.dazeNorm), false);
                }
                return;
            }

            if (curState === 'SIDEDASH') {
                if (d < 155) {
                    moveX = perpX * 0.92 - dirToX * 0.36;
                    moveY = perpY * 0.92 - dirToY * 0.36;
                } else {
                    moveX = perpX * 0.85 + dirToX * 0.48;
                    moveY = perpY * 0.85 + dirToY * 0.48;
                }
                bot.isPrimingFlank = true;
                bot.targetAngle = ctx.leadAngle + bot._aiSparSide * 0.14 + ctx.aimErr;
                _applyAdvMove(bot, moveX, moveY, 1.0);
                if (ctx.canWindup && d < 320) {
                    if (ctx.activeMistake === 'panic_reverse') {
                        _triggerEvasiveDash(bot, -Math.cos(bot.angle || 0), -Math.sin(bot.angle || 0), _getReverseTelegraphDuration(ctx.dazeNorm), false);
                    } else {
                        var sdAng = Math.atan2(perpY, perpX) + ctx.aimErr;
                        _triggerEvasiveDash(bot, Math.cos(sdAng), Math.sin(sdAng), _getSideTelegraphDuration(ctx.dazeNorm), false);
                    }
                }
                return;
            }

            // SPACING / PROBE flank weave
            var weave = Math.sin(bot._aiSparFeintPhase) * 0.28;
            if (ctx.isMutualHeadOn && d < 480) {
                moveX = perpX * 0.84 + dirToX * 0.34;
                moveY = perpY * 0.84 + dirToY * 0.34;
            } else {
                moveX = bestApproach.moveX + dirToX * 0.45 + perpX * weave;
                moveY = bestApproach.moveY + dirToY * 0.45 + perpY * weave;
            }
            bot.isPrimingFlank = ctx.isMutualHeadOn;
            bot.targetAngle = ctx.leadAngle + (bot.aiAimJitter || 0) + ctx.aimErr;
            _applyAdvMove(bot, moveX, moveY, 1.0);

            if (d < 290 && ctx.canWindup && ctx.canUseTusk && Math.random() < (ctx.isMutualHeadOn ? 0.55 : 0.40)) {
                if (ctx.isMutualHeadOn && Math.random() < 0.55) {
                    _triggerEvasiveDash(bot, perpX, perpY, _getSideTelegraphDuration(ctx.dazeNorm), false);
                } else if (typeof bot.startBotDashWindupInDirection === 'function') {
                    bot.startBotDashWindupInDirection(Math.cos(bot.angle || 0), Math.sin(bot.angle || 0));
                } else if (typeof bot.startBotDashWindup === 'function') {
                    bot.startBotDashWindup();
                }
            }
        }
    });

    // 15. APPROACH — Direct / velocity-led pursuit (Simple, Robo, Zombie, Drifter)
    registerAction({
        id: 'APPROACH',
        priorityBypass: false,
        minHoldTime: 0.14,
        score: function (ctx) {
            if (!ctx.target) return 0;
            if (ctx.isSimple || ctx.isRobo || ctx.isZombie || !ctx.isDefault) {
                return _getWeight('approach', 0.58) * 1.15;
            }
            return _getWeight('approach', 0.58) * (0.45 + 0.35 * curves.linear(ctx.distToTarget, 260, 720));
        },
        execute: function (ctx) {
            var bot = ctx.bot;
            var target = ctx.target;
            var d = ctx.distToTarget;
            var engageDist = (bot.archetype && typeof bot.archetype.engageDist === 'number') ? bot.archetype.engageDist : 340;
            var dashChance = (bot.archetype && typeof bot.archetype.dashChance === 'number') ? bot.archetype.dashChance : 0.60;

            // Head-on divert for non-default whales (except Mothership)
            var facingDiff = Math.abs(_normAngle((bot.angle || 0) - (target.angle || 0)));
            var isHeadOnClosing = facingDiff > (135 * Math.PI / 180) && d < 320;
            if (isHeadOnClosing && !ctx.isDefault && !target.isMothership && (bot._tuskSwipeTimer || 0) <= 0) {
                var divertSide = (Math.sin(bot.swimPhase || 0) >= 0 ? 1 : -1) * 1.15;
                bot.targetAngle = ctx.directAngle + divertSide;
                return;
            }

            if (ctx.isRobo) {
                if (ctx.isSimple) {
                    bot.targetAngle = ctx.directAngle;
                } else {
                    var leadT = Math.min(0.55, d / 620);
                    bot.targetAngle = Math.atan2((target.y + (target.vy || 0) * leadT) - bot.y, (target.x + (target.vx || 0) * leadT) - bot.x);
                }
                var rDiff = Math.abs(_normAngle(bot.targetAngle - (bot.angle || 0)));
                if (d < engageDist && rDiff < 0.40 && ctx.canUseTusk && Math.random() < dashChance && typeof bot.startBotDashWindup === 'function') {
                    bot.startBotDashWindup();
                }
                return;
            }

            if (ctx.isZombie) {
                var totalNodes = (target.nodes && target.nodes.length) ? target.nodes.length : 1;
                var minSeg = Math.min(2, totalNodes - 1);
                var maxSeg = Math.max(minSeg, totalNodes - 1);
                var segIdx = minSeg + Math.floor((maxSeg - minSeg) * 0.5);
                var tNode = (target.nodes && target.nodes[segIdx]) ? target.nodes[segIdx] : target;
                var dtx = bot.x - tNode.x, dty = bot.y - tNode.y;
                var dT = Math.sqrt(dtx * dtx + dty * dty);
                var lFactor = ctx.isSimple ? 0 : (dT / 450);
                var ix = tNode.x + (target.vx || 0) * lFactor;
                var iy = tNode.y + (target.vy || 0) * lFactor;
                bot.targetAngle = Math.atan2(iy - bot.y, ix - bot.x);
                var zDiff = Math.abs(_normAngle(bot.targetAngle - (bot.angle || 0)));
                if (dT < 380 && zDiff <= (25 * Math.PI / 180) && ctx.canUseTusk && Math.random() < dashChance && typeof bot.startBotDashWindup === 'function') {
                    bot.startBotDashWindup();
                }
                return;
            }

            if (ctx.isSimple && ctx.isDefault) {
                bot.isPrimingFlank = false;
                bot._tuskSwipeTimer = 0;
                bot.targetAngle = ctx.directAngle + (bot.aiAimJitter || 0);
                var sDiff = Math.abs(_normAngle(bot.targetAngle - (bot.angle || 0)));
                if (d < engageDist && sDiff < 0.45 && Math.random() < 0.60 && ctx.canWindup && ctx.canUseTusk && typeof bot.startBotDashWindup === 'function') {
                    bot.startBotDashWindup();
                }
                return;
            }

            bot.targetAngle = ctx.directAngle + (bot.aiAimJitter || 0);
            var gDiff = Math.abs(_normAngle(bot.targetAngle - (bot.angle || 0)));
            if (d < engageDist && gDiff < 0.48 && ctx.canUseTusk && Math.random() < dashChance && typeof bot.startBotDashWindup === 'function') {
                bot.startBotDashWindup();
            }
        }
    });

    // 16. ROAM — Idle wandering fallback
    registerAction({
        id: 'ROAM',
        priorityBypass: false,
        minHoldTime: 0.25,
        score: function () {
            return _getWeight('roam', 0.30);
        },
        execute: function (ctx) {
            var bot = ctx.bot;
            if (Math.random() < 0.03) {
                bot.targetAngle = _normAngle((bot.targetAngle || bot.angle || 0) + (Math.random() - 0.5) * 1.4);
            }
        }
    });

}(typeof self !== 'undefined' ? self : this, typeof AIUtility !== 'undefined' ? AIUtility : (typeof require === 'function' ? require('./aiUtility.js') : null)));
