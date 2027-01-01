// ============================================================================
// WHALE UTILITY AI — EQUIPMENT & TACTICS (js/ai/ai_utility_combat.js)
// Item/weapon actions (SEEK_ITEM, THROW_TRIDENT, THROW_MINI_MINE,
// SHIELD_BLOCK, SHIELD_BASH, MELEE_SWING, FIRE_RUBY_WAND), threat/group/cover
// evaluators & tactical actions (STRATEGIC_RETREAT, COVER_LOS_BREAK,
// KITE_ZONE_CONTROL, BAIT_AND_PUNISH, HIT_AND_RUN, REGROUP).
// ============================================================================

(function (root, AIUtility) {
    'use strict';
    if (!AIUtility || !AIUtility._internal) return;
    var U = AIUtility._internal;
    var curves = U.curves;
    var _normAngle = U._normAngle;
    var _getCachedObstacles = U._getCachedObstacles;
    var _getWeight = U._getWeight;
    var _getSideTelegraphDuration = U._getSideTelegraphDuration;
    var _getReverseTelegraphDuration = U._getReverseTelegraphDuration;
    var _applyAdvMove = U._applyAdvMove;
    var _isAllyUnit = U._isAllyUnit;
    var _canUseTusk = U._canUseTusk;
    var _triggerEvasiveDash = U._triggerEvasiveDash;
    var applyInkCloudAvoidance = U.applyInkCloudAvoidance;
    var _getWeaponClassRange = U._getWeaponClassRange;
    var _selectAiHeldItem = U._selectAiHeldItem;
    var _lowerAiShield = U._lowerAiShield;
    var _equipScratch = U._equipScratch;
    var _threatScratch = U._threatScratch;
    var _groupScratch = U._groupScratch;
    var _coverScratch = U._coverScratch;
    var _evalTmpThreat = U._evalTmpThreat;
    var registerAction = AIUtility.registerAction;

    var extensionHooks = {
        /**
         * Registers grabbable item actions: SEEK_ITEM, THROW_TRIDENT, THROW_MINI_MINE.
         */
        registerItemActions: function (registerFn) {
            // 17. SEEK_ITEM — Seek & pick up nearby unequipped weapons/shields/items/armor clumps
            registerFn({
                id: 'SEEK_ITEM',
                priorityBypass: false,
                minHoldTime: 0.16,
                score: function (ctx) {
                    if (ctx.isInkBlind || ctx.mine.active || ctx.isZombie || !ctx.equip.pickupItem) return 0;
                    var item = ctx.equip.pickupItem;
                    var d = ctx.equip.pickupDist;
                    var hasAnyWeapon = Boolean(ctx.equip.meleeWep || ctx.equip.rubyWand || ctx.equip.trident);
                    // Stop Arena item ping-pong: when already armed and facing an enemy, fight instead of chasing more gear
                    var isThrownRecover = Boolean(item === ctx.bot._aiLastThrownTrident && !hasAnyWeapon);
                    if (hasAnyWeapon && ctx.target && ctx.distToTarget < 460 && d > 95) return 0;
                    // Avoid diving into a lethal close-range clash solely to grab a pickup (unless truly unarmed with no tusk or recovering thrown trident)
                    if (ctx.target && ctx.distToTarget < 190 && d > 110 && (hasAnyWeapon || ctx.canUseTusk) && !isThrownRecover) return 0;
                    if (ctx.dodge.valid && ctx.dodge.critical) return 0;

                    var prox = curves.inverse(d, 40, isThrownRecover ? 820 : 520);
                    var valueBoost = 0.72;
                    if (item.isArmorClump) valueBoost = 0.88;
                    else if (item.isWeapon && !ctx.equip.meleeWep) valueBoost = 1.00;
                    else if (item.isShield && !ctx.equip.shield) valueBoost = 0.88;
                    else if (item.isRubyWand && !ctx.equip.rubyWand) valueBoost = 0.94;
                    else if (item.isTrident) valueBoost = 0.86;
                    else if (item.typeId === 'mini_mine') valueBoost = 0.72;

                    // Urgent boost when unarmed and tusk is unusable (missing tusk or wearing head armor)
                    var urgentArm = (!hasAnyWeapon && !ctx.canUseTusk && (item.isWeapon || item.isRubyWand || item.isTrident)) ? 1.25 : 1.0;
                    return _getWeight('seekItem', 0.72) * urgentArm * (0.55 + 0.45 * prox) * valueBoost;
                },
                execute: function (ctx) {
                    var bot = ctx.bot;
                    var item = ctx.equip.pickupItem;
                    if (!item || item.isDead || item.state !== 'idle_world') return;

                    var ang = Math.atan2(item.y - bot.y, item.x - bot.x);
                    bot.targetAngle = ang;
                    _applyAdvMove(bot, Math.cos(ang), Math.sin(ang), 1.0);
                    if (typeof tryAiGrabItem === 'function') {
                        tryAiGrabItem(bot, item);
                    }
                    applyInkCloudAvoidance(bot, ctx.dt);
                }
            });

            // 18. THROW_TRIDENT — Aggressive mid-to-long range charged throw with shield avoidance & recovery tracking
            registerFn({
                id: 'THROW_TRIDENT',
                priorityBypass: false,
                minHoldTime: 0.14,
                score: function (ctx) {
                    var tr = ctx.equip.trident;
                    if (!tr || !ctx.target || ctx.isInkBlind || !ctx.equip.hasClearLOS) return 0;
                    var d = ctx.distToTarget;
                    if (d < 175 || d > 840) return 0;
                    if (ctx.bot.isStaminaExhausted) return 0;
                    var rangeFit = curves.bell(d, 450, 340);
                    var isCharging = Boolean(tr.isChargingHeld && (tr.spinCharge || 0) > 0.02);
                    // Commit cleanly once charging starts; slight reduction only when target is frontally shielded & not yet charging
                    var shieldFactor = (ctx.threat.isFrontalShielded && !isCharging) ? 0.85 : 1.0;
                    var chargeBonus = isCharging ? 0.25 : 0.0;
                    var dazePenalty = isCharging ? 1.0 : (1.0 - ctx.dazeNorm * 0.24);
                    return _getWeight('throwTrident', 0.92) * shieldFactor * dazePenalty * Math.min(1.12, 0.84 + 0.16 * rangeFit + chargeBonus);
                },
                execute: function (ctx) {
                    var bot = ctx.bot;
                    var tr = ctx.equip.trident;
                    var target = ctx.target;
                    var d = ctx.distToTarget;
                    if (!tr || !target) return;

                    var projSpd = 1250;
                    var lt = Math.min(0.65, d / projSpd);
                    var leadX = (target.x || 0) + (target.vx || 0) * lt;
                    var leadY = (target.y || 0) + (target.vy || 0) * lt;
                    var aimAng = Math.atan2(leadY - bot.y, leadX - bot.x);

                    // Ensure physics & Pixi energy bar track THIS trident while charging
                    _selectAiHeldItem(bot, tr, ctx.equip.tridentSlot || 'right');

                    var dirX = Math.cos(ctx.directAngle), dirY = Math.sin(ctx.directAngle);
                    var side = bot._aiSparSide || 1;
                    var perpX = -dirY * side, perpY = dirX * side;

                    // Try to flank around shields instead of throwing straight into the shield face
                    var shieldBlockedFront = Boolean(ctx.threat.isFrontalShielded);
                    if (shieldBlockedFront) {
                        var shdSide = (target.heldShield && target.heldShield.attachedFlipper === 'left') ? 1 : -1;
                        aimAng = _normAngle(aimAng + shdSide * 0.26);
                        _applyAdvMove(bot, (-dirY * shdSide) * 0.92 + dirX * 0.22, (dirX * shdSide) * 0.92 + dirY * 0.22, 0.95);
                    } else {
                        var radial = (d < 310) ? -0.45 : ((d > 580) ? 0.50 : 0.0);
                        _applyAdvMove(bot, dirX * radial + perpX * 0.65, dirY * radial + perpY * 0.65, 0.85);
                    }
                    var dazeWobble = ctx.dazeNorm > 0 ? (Math.sin((bot.swimPhase || 0) * 4.5) * ctx.dazeNorm * 0.38) : 0;
                    aimAng = _normAngle(aimAng + dazeWobble + ctx.aimErr);
                    bot.targetAngle = aimAng;

                    if (typeof tr.beginCharge === 'function' && !tr.isChargingHeld) {
                        if ((bot._aiWeaponFumbleTimer || 0) > 0) return;
                        if (ctx.dazeNorm > 0.15 && Math.random() < ctx.dazeNorm * 0.18) {
                            bot._aiWeaponFumbleTimer = 0.10 + Math.random() * 0.30 * ctx.dazeNorm;
                            return;
                        }
                        tr.beginCharge();
                    }
                    bot._dbHoldCharge = true;
                    if (typeof tr.stepChargeState === 'function' && !tr._chargeSteppedByCarrier) {
                        tr.stepChargeState(ctx.dt, true, false);
                    }
                    // Keep visible charge bar updating immediately in headless/fast transitions
                    if (typeof bot.dodgeballBarFade === 'number' && tr.isChargingHeld) {
                        bot.dodgeballBarFade = Math.min(1.0, Math.max(bot.dodgeballBarFade, (tr.spinCharge || 0) > 0.01 ? 0.45 : 0.0));
                    }

                    var targetCharge = Math.max(0.26, Math.min(0.75, d / 680) - ctx.dazeNorm * 0.14);
                    var alignTol = 0.36 + ctx.dazeNorm * 0.26;
                    var alignErr = Math.abs(_normAngle(aimAng - (bot.angle || 0)));
                    var canReleasePastShield = !shieldBlockedFront || ((tr.spinCharge || 0) >= 0.72);
                    if ((tr.spinCharge || 0) >= targetCharge && alignErr < alignTol && canReleasePastShield && typeof tr.releaseCharge === 'function') {
                        bot._dbHoldCharge = false;
                        bot._aiLastThrownTrident = tr;
                        tr.releaseCharge(true);
                    }
                }
            });

            // 19. THROW_MINI_MINE — Charged tactical throw with visible energy bar & self-safety margin
            registerFn({
                id: 'THROW_MINI_MINE',
                priorityBypass: false,
                minHoldTime: 0.14,
                score: function (ctx) {
                    var mm = ctx.equip.miniMine;
                    if (!mm || !ctx.target || ctx.isInkBlind) return 0;
                    var d = ctx.distToTarget;
                    // Strict safety margin: never throw a MiniMine point-blank into self
                    if (d < 215 || d > 680) return 0;
                    if (ctx.bot.isStaminaExhausted) return 0;

                    var isCharging = Boolean(mm.isChargingHeld && (mm.spinCharge || 0) > 0.02);
                    var bonus = isCharging ? 0.25 : 0.0;
                    if (ctx.equip.targetRetreating) bonus += 0.12;
                    if (ctx.equip.targetClusteredObs) bonus += 0.10;
                    if (ctx.equip.hasClearLOS) bonus += 0.08;
                    var rangeFit = curves.bell(d, 390, 240);
                    var dazePenalty = isCharging ? 1.0 : (1.0 - ctx.dazeNorm * 0.24);
                    return _getWeight('throwMiniMine', 0.91) * dazePenalty * Math.min(1.12, 0.80 + 0.20 * rangeFit + bonus);
                },
                execute: function (ctx) {
                    var bot = ctx.bot;
                    var mm = ctx.equip.miniMine;
                    var target = ctx.target;
                    var d = ctx.distToTarget;
                    if (!mm || !target || d < 215) return;

                    var lt = Math.min(0.55, d / 920);
                    var leadX = (target.x || 0) + (target.vx || 0) * lt;
                    var leadY = (target.y || 0) + (target.vy || 0) * lt;
                    var dazeWobbleM = ctx.dazeNorm > 0 ? (Math.sin((bot.swimPhase || 0) * 4.5) * ctx.dazeNorm * 0.38) : 0;
                    var aimAng = _normAngle(Math.atan2(leadY - bot.y, leadX - bot.x) + dazeWobbleM + ctx.aimErr);
                    bot.targetAngle = aimAng;

                    // Ensure physics & Pixi energy bar track THIS mini mine while charging
                    _selectAiHeldItem(bot, mm, ctx.equip.miniMineSlot || 'right');

                    var dirX = Math.cos(ctx.directAngle), dirY = Math.sin(ctx.directAngle);
                    var side = bot._aiSparSide || 1;
                    _applyAdvMove(bot, -dirY * side * 0.65 - dirX * 0.25, dirX * side * 0.65 - dirY * 0.25, 0.80);

                    if (typeof mm.beginCharge === 'function' && !mm.isChargingHeld) {
                        if ((bot._aiWeaponFumbleTimer || 0) > 0) return;
                        if (ctx.dazeNorm > 0.15 && Math.random() < ctx.dazeNorm * 0.18) {
                            bot._aiWeaponFumbleTimer = 0.10 + Math.random() * 0.30 * ctx.dazeNorm;
                            return;
                        }
                        mm.beginCharge();
                    }
                    bot._dbHoldCharge = true;
                    if (typeof mm.stepChargeState === 'function' && !mm._chargeSteppedByCarrier) {
                        mm.stepChargeState(ctx.dt, true, false);
                    }
                    if (typeof bot.dodgeballBarFade === 'number' && mm.isChargingHeld) {
                        bot.dodgeballBarFade = Math.min(1.0, Math.max(bot.dodgeballBarFade, (mm.spinCharge || 0) > 0.01 ? 0.45 : 0.0));
                    }

                    var targetCharge = Math.max(0.26, Math.min(0.75, d / 650) - ctx.dazeNorm * 0.14);
                    var alignTolM = 0.36 + ctx.dazeNorm * 0.26;
                    var alignErr = Math.abs(_normAngle(aimAng - (bot.angle || 0)));
                    if ((mm.spinCharge || 0) >= targetCharge && alignErr < alignTolM && typeof mm.releaseCharge === 'function') {
                        bot._dbHoldCharge = false;
                        mm.releaseCharge(true);
                    }
                }
            });
        },

        /**
         * Registers weapon & shield actions: SHIELD_BLOCK, SHIELD_BASH, MELEE_SWING, FIRE_RUBY_WAND.
         */
        registerWeaponActions: function (registerFn) {
            // 20. SHIELD_BLOCK — Raise shield & face incoming threats/projectiles
            registerFn({
                id: 'SHIELD_BLOCK',
                priorityBypass: true,
                minHoldTime: 0.14,
                score: function (ctx) {
                    var shd = ctx.equip.shield;
                    if (!shd || shd.isBroken || ctx.isInkBlind) return 0;
                    if (ctx.equip.shieldBashWinding) return 0; // Let active bash windup finish
                    if (ctx.bot.isStaminaExhausted) return 0;

                    var threatUrgency = 0;
                    if (ctx.equip.projThreat) {
                        threatUrgency = ctx.equip.projUrgent ? 1.00 : 0.90;
                    } else if (ctx.target && !ctx.target.isDead) {
                        var d = ctx.distToTarget;
                        var enemyDash = Boolean(ctx.target.isDashing || (ctx.target.dashWindupTimer || 0) > 0);
                        var enemySwing = Boolean(ctx.target.isWeaponActive || ctx.target.isLeftWeaponActive || ctx.target.isRightWeaponActive);
                        if (enemyDash && d < 360) threatUrgency = 1.00;
                        else if (enemySwing && d < 240) threatUrgency = 0.94;
                        else if (d < 165) threatUrgency = 0.72;
                    }
                    if (threatUrgency <= 0) return 0;
                    return _getWeight('shieldBlock', 0.94) * threatUrgency;
                },
                execute: function (ctx) {
                    var bot = ctx.bot;
                    var shd = ctx.equip.shield;
                    if (!shd) return;

                    var tx = ctx.equip.projThreat ? ctx.equip.projX : (ctx.target ? ctx.target.x : bot.x + Math.cos(bot.angle || 0) * 100);
                    var ty = ctx.equip.projThreat ? ctx.equip.projY : (ctx.target ? ctx.target.y : bot.y + Math.sin(bot.angle || 0) * 100);
                    var angToThreat = Math.atan2(ty - bot.y, tx - bot.x);
                    bot.targetAngle = angToThreat;
                    if (typeof shd.setAiBlockAim === 'function') {
                        shd.setAiBlockAim(bot, tx, ty);
                    }
                    // Hold steady / slight defensive backstep while blocking
                    _applyAdvMove(bot, -Math.cos(angToThreat) * 0.45, -Math.sin(angToThreat) * 0.45, 0.55);
                }
            });

            // 21. SHIELD_BASH — 0.6s-1.0s telegraphed windup, 10s per-whale cooldown
            registerFn({
                id: 'SHIELD_BASH',
                priorityBypass: false,
                minHoldTime: 0.12,
                score: function (ctx) {
                    var shd = ctx.equip.shield;
                    if (!shd || shd.isBroken || !ctx.target || ctx.isInkBlind) return 0;
                    if (ctx.equip.shieldBashWinding) {
                        return _getWeight('shieldBash', 0.93) * 1.15; // Commit cleanly through windup
                    }
                    if (!ctx.equip.shieldBashReady) return 0;
                    if (ctx.distToTarget > 205) return 0;
                    if (typeof shd.canStartBash === 'function' && ctx.bot.isShieldRaised && !shd.canStartBash(ctx.bot)) return 0;
                    if (ctx.bot.isStaminaExhausted) return 0;
                    var prox = curves.inverse(ctx.distToTarget, 60, 205);
                    return _getWeight('shieldBash', 0.93) * (0.90 + 0.12 * prox);
                },
                execute: function (ctx) {
                    var bot = ctx.bot;
                    var shd = ctx.equip.shield;
                    var target = ctx.target;
                    if (!shd || !target) return;

                    if ((shd._aiBashWindupTimer || 0) > 0) {
                        if (typeof shd.updateAiBashWindup === 'function') {
                            shd.updateAiBashWindup(bot, ctx.dt, target, 310);
                        }
                        return;
                    }
                    if (typeof shd.startAiBashWindup === 'function') {
                        shd.startAiBashWindup(bot, target.x, target.y);
                    }
                }
            });

            // 22. MELEE_SWING — Close aggressively & execute telegraphed windup -> driven swing -> recover
            registerFn({
                id: 'MELEE_SWING',
                priorityBypass: false,
                minHoldTime: 0.10,
                score: function (ctx) {
                    // Do not starve active shieldbash windups or ready close-range bashes
                    if (ctx.equip.shieldBashWinding) return 0;
                    if (ctx.equip.shieldBashReady && ctx.distToTarget <= 205 && !ctx.equip.meleeSwinging) return 0;
                    var wep = ctx.equip.meleeWep;
                    if (!wep || !ctx.target || ctx.isInkBlind) return 0;
                    if (ctx.bot.isStaminaExhausted) {
                        if (ctx.equip.meleeSwinging && typeof wep.cancelAiSwing === 'function') wep.cancelAiSwing(ctx.bot);
                        return 0;
                    }
                    if (ctx.equip.meleeSwinging) {
                        return _getWeight('meleeSwing', 0.90) * 1.15; // Complete active windup/execute/recover cleanly
                    }
                    if (ctx.bot._aiActiveWeaponSwing && ctx.bot._aiActiveWeaponSwing !== wep) return 0;

                    var rCfg = _getWeaponClassRange(ctx.equip.meleeKind);
                    var d = ctx.distToTarget;
                    var engageBand = rCfg.maxRange + 150;
                    if (d > engageBand) return 0;
                    var closeBonus = (d <= rCfg.maxRange) ? 0.18 : 0.0;
                    var rangeFit = curves.inverse(d, rCfg.minRange, engageBand);
                    var dazePenalty = 1.0 - ctx.dazeNorm * 0.28;
                    return _getWeight('meleeSwing', 0.90) * dazePenalty * Math.min(1.05, 0.78 + 0.20 * rangeFit + closeBonus);
                },
                execute: function (ctx) {
                    var bot = ctx.bot;
                    // Do not starve active shieldbash windups or ready close-range bashes
                    if (ctx.equip.shieldBashWinding) return 0;
                    if (ctx.equip.shieldBashReady && ctx.distToTarget <= 205 && !ctx.equip.meleeSwinging) return 0;
                    var wep = ctx.equip.meleeWep;
                    var target = ctx.target;
                    if (!wep || !target) return;

                    var rCfg = _getWeaponClassRange(ctx.equip.meleeKind);
                    var d = ctx.distToTarget;
                    var dx = Math.cos(ctx.directAngle), dy = Math.sin(ctx.directAngle);
                    var side = (bot._aiSparSide === -1) ? -1 : 1;
                    var perpX = -dy * side, perpY = dx * side;

                    bot.targetAngle = ctx.leadAngle;

                    if (typeof wep.isAiSwinging === 'function' && wep.isAiSwinging()) {
                        var phase = wep.updateAiSwing(bot, ctx.dt, target.x, target.y);
                        var idealR = (rCfg.minRange + rCfg.maxRange) * 0.42;
                        var radial = (phase === 'execute') ? 0.92 : ((d > idealR + 18) ? 0.72 : ((d < idealR - 20) ? -0.25 : 0.20));
                        _applyAdvMove(bot, dx * radial + perpX * 0.42, dy * radial + perpY * 0.42, 1.0);
                        return;
                    }

                    // Close straight into strike range before starting windup
                    if (d > rCfg.maxRange) {
                        _applyAdvMove(bot, dx * 0.92 + perpX * 0.36, dy * 0.92 + perpY * 0.36, 1.0);
                        return;
                    }

                    if (typeof wep.startAiSwing === 'function') {
                        if ((bot._aiWeaponFumbleTimer || 0) > 0) {
                            _applyAdvMove(bot, dx * 0.35 + perpX * 0.45, dy * 0.35 + perpY * 0.45, 0.70);
                            return;
                        }
                        if (ctx.dazeNorm > 0.15 && Math.random() < ctx.dazeNorm * 0.22) {
                            bot._aiWeaponFumbleTimer = 0.12 + Math.random() * 0.33 * ctx.dazeNorm;
                            _applyAdvMove(bot, dx * 0.25 + perpX * 0.40, dy * 0.25 + perpY * 0.40, 0.65);
                            return;
                        }
                        wep.startAiSwing(bot, ctx.leadAngle + ctx.aimErr, side);
                    }
                    _applyAdvMove(bot, dx * 0.65 + perpX * 0.55, dy * 0.65 + perpY * 0.55, 0.95);
                }
            });

            // 23. FIRE_RUBY_WAND — Ranged spacing, lead prediction & projectile firing
            registerFn({
                id: 'FIRE_RUBY_WAND',
                priorityBypass: false,
                minHoldTime: 0.14,
                score: function (ctx) {
                    var wand = ctx.equip.rubyWand;
                    if (!wand || !ctx.target || ctx.isInkBlind || !ctx.equip.hasClearLOS) return 0;
                    if (typeof wand.aiCanFire === 'function' ? !wand.aiCanFire(ctx.bot) : (wand.shotsLeft <= 0 || wand.windupTimer > 0 || wand.cooldownTimer > 0)) {
                        return 0;
                    }
                    var d = ctx.distToTarget;
                    if (d < 160 || d > 760) return 0;
                    var rangeFit = curves.bell(d, 440, 300);
                    var dazePenalty = 1.0 - ctx.dazeNorm * 0.25;
                    return _getWeight('fireRubyWand', 0.81) * dazePenalty * (0.76 + 0.24 * rangeFit);
                },
                execute: function (ctx) {
                    var bot = ctx.bot;
                    var wand = ctx.equip.rubyWand;
                    var target = ctx.target;
                    var d = ctx.distToTarget;
                    if (!wand || !target) return;

                    var lt = Math.min(0.60, d / 900);
                    var leadX = (target.x || 0) + (target.vx || 0) * lt;
                    var leadY = (target.y || 0) + (target.vy || 0) * lt;
                    var dazeWobbleW = ctx.dazeNorm > 0 ? (Math.sin((bot.swimPhase || 0) * 4.2) * ctx.dazeNorm * 0.36) : 0;
                    var aimAng = _normAngle(Math.atan2(leadY - bot.y, leadX - bot.x) + dazeWobbleW + ctx.aimErr);
                    bot.targetAngle = aimAng;

                    // Hold optimal mid-range kiting distance while aiming wand
                    var dx = Math.cos(ctx.directAngle), dy = Math.sin(ctx.directAngle);
                    var side = bot._aiSparSide || 1;
                    var radial = (d < 340) ? -0.70 : ((d > 540) ? 0.55 : 0.0);
                    _applyAdvMove(bot, dx * radial + (-dy * side) * 0.72, dy * radial + (dx * side) * 0.72, 0.90);

                    var alignErr = Math.abs(_normAngle(aimAng - (bot.angle || 0)));
                    var alignTolW = 0.36 + ctx.dazeNorm * 0.24;
                    if (alignErr < alignTolW && typeof wand.aiFireAt === 'function') {
                        if ((bot._aiWeaponFumbleTimer || 0) > 0) return;
                        if (ctx.dazeNorm > 0.15 && Math.random() < ctx.dazeNorm * 0.20) {
                            bot._aiWeaponFumbleTimer = 0.10 + Math.random() * 0.28 * ctx.dazeNorm;
                            return;
                        }
                        wand.aiFireAt(bot, aimAng);
                    }
                }
            });
        }
    };


    // ------------------------------------------------------------------------
    // Tactics, Item Danger, Group Density & Cover Evaluators (Zero-Allocation)
    // ------------------------------------------------------------------------
    function _getDangerWeight(key, fallback) {
        if (typeof aiItemDangerWeights !== 'undefined' && aiItemDangerWeights && typeof aiItemDangerWeights[key] === 'number') {
            return aiItemDangerWeights[key];
        }
        return fallback;
    }

    function _getTacticalHold() {
        var lo = (typeof aiTacticalHoldMin === 'number' && Number.isFinite(aiTacticalHoldMin)) ? aiTacticalHoldMin : 0.35;
        return Math.max(0.15, lo);
    }

    function evaluateEnemyThreatProfile(bot, target, out) {
        var res = out || _threatScratch;
        res.danger = 1.0;
        res.hasSword = false;
        res.hasAxe = false;
        res.hasMace = false;
        res.hasShield = false;
        res.shieldRaised = false;
        res.shieldBashWinding = false;
        res.weaponPhase = 'idle';
        res.hasTrident = false;
        res.hasRubyWand = false;
        res.hasMiniMine = false;
        res.isRanged = false;
        res.isUnarmed = false;
        res.isVulnerable = false;
        res.isFrontalShielded = false;
        res.preferredStandoff = 165;
        if (!target) return res;

        var left = target.leftFlipperItem || null;
        var right = target.rightFlipperItem || null;
        var hasAnyEquip = false;
        var danger = 0.85;

        for (var s = 0; s < 2; s++) {
            var it = (s === 0) ? right : left;
            if (!it || it.isDead || it.isBroken) continue;
            hasAnyEquip = true;
            if (it.isTrident || it.category === 'trident') {
                res.hasTrident = true;
                res.isRanged = true;
                danger = Math.max(danger, _getDangerWeight('trident', 1.55));
                res.preferredStandoff = Math.max(res.preferredStandoff, 340);
            } else if (it.isRubyWand || it.category === 'wand') {
                if (!it.gemBroken) {
                    res.hasRubyWand = true;
                    res.isRanged = true;
                    danger = Math.max(danger, _getDangerWeight('rubyWand', 1.65));
                    res.preferredStandoff = Math.max(res.preferredStandoff, 410);
                }
            } else if (it.isShield || it.category === 'shield') {
                res.hasShield = true;
                if (target.isShieldRaised) res.shieldRaised = true;
                if ((it._aiBashWindupTimer || 0) > 0 || target._aiShieldBashWindupActive) {
                    res.shieldBashWinding = true;
                    danger = Math.max(danger, _getDangerWeight('shieldBashWindup', 2.10));
                    res.preferredStandoff = Math.max(res.preferredStandoff, 260);
                } else {
                    danger = Math.max(danger, _getDangerWeight('shield', 1.30));
                }
            } else if (it.isWeapon || it.category === 'weapon') {
                if (it.isFlail) {
                    res.hasMace = true;
                    danger = Math.max(danger, _getDangerWeight('mace', 1.75));
                    res.preferredStandoff = Math.max(res.preferredStandoff, 215);
                } else if (it.isAxe) {
                    res.hasAxe = true;
                    danger = Math.max(danger, _getDangerWeight('axe', 1.65));
                    res.preferredStandoff = Math.max(res.preferredStandoff, 210);
                } else {
                    res.hasSword = true;
                    danger = Math.max(danger, _getDangerWeight('sword', 1.35));
                    res.preferredStandoff = Math.max(res.preferredStandoff, 185);
                }
                if (it._aiSwingPhase && it._aiSwingPhase !== 'idle') {
                    res.weaponPhase = it._aiSwingPhase;
                }
            } else if (it.typeId === 'mini_mine' && !it.isExploded) {
                res.hasMiniMine = true;
                res.isRanged = true;
                danger = Math.max(danger, _getDangerWeight('miniMine', 1.85));
                res.preferredStandoff = Math.max(res.preferredStandoff, 290);
            }
        }

        if (!hasAnyEquip && !_canUseTusk(target)) {
            res.isUnarmed = true;
            danger = _getDangerWeight('unarmed', 0.70);
        }

        // Frontal shield cone check relative to observer bot
        if (res.shieldRaised && bot) {
            var angTargetToBot = Math.atan2(bot.y - target.y, bot.x - target.x);
            var relCone = Math.abs(_normAngle(angTargetToBot - (target.angle || 0)));
            if (relCone < 0.92) res.isFrontalShielded = true;
        }

        var daze = Number(target.dazeValue) || 0;
        var lowStam = Boolean(target.isStaminaExhausted || (typeof target.stamina === 'number' && typeof target.staminaMax === 'number' && target.stamina < target.staminaMax * 0.22));
        res.isVulnerable = Boolean(
            res.isUnarmed ||
            lowStam ||
            res.weaponPhase === 'recover' ||
            target.isInked ||
            target.isAiDazeLocked ||
            daze >= 45
        );
        res.danger = danger;
        return res;
    }

    function evaluateGroupThreat(bot, pool, out) {
        var res = out || _groupScratch;
        res.allyCount = 0;
        res.enemyCount = 0;
        res.allyPower = 0;
        res.enemyThreat = 0;
        res.outnumbered = false;
        res.heavyOutnumbered = false;
        res.centroidX = 0;
        res.centroidY = 0;
        res.nearestAlly = null;
        res.nearestAllyDist = Infinity;
        res.allyEngagingTarget = null;
        res.hurtAlly = null;
        res.hurtAllyEnemy = null;
        res.isolatedTarget = null;
        if (!bot) return res;

        var rad = (typeof aiGroupAwarenessRadius === 'number' && aiGroupAwarenessRadius > 0) ? aiGroupAwarenessRadius : 620;
        var radSq = rad * rad;
        var list = (typeof getNearbyEntities === 'function') ? getNearbyEntities(bot.x, bot.y, rad) : pool;
        if (!list || list.length === 0) return res;

        var bx = bot.x, by = bot.y;
        var selfMaxSeg = Math.max(1, Math.floor(bot.maxTargetSegments || 8));
        var selfHp = curves.clamp01(((bot.nodes && bot.nodes.length) ? bot.nodes.length : selfMaxSeg) / selfMaxSeg);
        res.allyPower = 0.65 + 0.35 * selfHp;

        var cxSum = 0, cySum = 0, cWeight = 0;
        var bestIsoScore = -Infinity;
        var hurtAllyBestHp = 0.55;

        var isFFA = (bot.team === 0);
        var closePressureCount = 0;
        var closePressureThreat = 0;

        for (var i = 0; i < list.length; i++) {
            var e = list[i];
            if (!e || e === bot || e.isDead || e.invulnTimer > 0) continue;
            if (e.isSquid && e.isHiding) continue;
            var dx = e.x - bx, dy = e.y - by;
            if (dx > rad || dx < -rad || dy > rad || dy < -rad) continue;
            var dSq = dx * dx + dy * dy;
            if (dSq > radSq) continue;
            var d = Math.sqrt(dSq);

            var maxSeg = Math.max(1, Math.floor(e.maxTargetSegments || 8));
            var hpRatio = curves.clamp01(((e.nodes && e.nodes.length) ? e.nodes.length : maxSeg) / maxSeg);
            var isAlly = _isAllyUnit(bot, e);

            if (isAlly) {
                res.allyCount++;
                res.allyPower += 0.65 + 0.35 * hpRatio;
                if (d < res.nearestAllyDist) {
                    res.nearestAllyDist = d;
                    res.nearestAlly = e;
                }
                if (bot.aiTarget && e.aiTarget === bot.aiTarget) {
                    res.allyEngagingTarget = e;
                }
                if (hpRatio < hurtAllyBestHp) {
                    var chasingEnemy = null;
                    if (e.aiTarget && !e.aiTarget.isDead && !(bot.team !== 0 && e.aiTarget.team === bot.team)) {
                        chasingEnemy = e.aiTarget;
                    } else {
                        var bestEnDSq = 380 * 380;
                        for (var ei = 0; ei < list.length; ei++) {
                            var enCand = list[ei];
                            if (!enCand || enCand === bot || enCand === e || enCand.isDead) continue;
                            if (bot.team !== 0 && enCand.team === bot.team) continue;
                            var edx = enCand.x - e.x, edy = enCand.y - e.y;
                            var edSq = edx * edx + edy * edy;
                            if (edSq < bestEnDSq || enCand.aiTarget === e) {
                                bestEnDSq = edSq;
                                chasingEnemy = enCand;
                                if (enCand.aiTarget === e) break;
                            }
                        }
                    }
                    if (chasingEnemy) {
                        hurtAllyBestHp = hpRatio;
                        res.hurtAlly = e;
                        res.hurtAllyEnemy = chasingEnemy;
                    }
                }
            } else {
                var tp = evaluateEnemyThreatProfile(bot, e, _evalTmpThreat);
                var proxW = 0.45 + 0.55 * (1.0 - (d / rad));
                var w = tp.danger * (0.55 + 0.45 * hpRatio) * proxW;
                res.enemyCount++;
                res.enemyThreat += w;
                cxSum += e.x * w;
                cySum += e.y * w;
                cWeight += w;

                // Only count enemies actively pressuring this whale toward outnumbered/heavyOutnumbered
                if (e.aiTarget === bot || d <= (isFFA ? 320 : 360)) {
                    closePressureCount++;
                    closePressureThreat += w;
                }

                // Opportunistic isolated/vulnerable target candidate
                var isoScore = (tp.isVulnerable ? 0.55 : 0) + (1.0 - hpRatio) * 0.45 - (tp.isFrontalShielded ? 0.45 : 0) - (d / rad) * 0.35;
                if (isoScore > bestIsoScore) {
                    bestIsoScore = isoScore;
                    res.isolatedTarget = e;
                }
            }
        }

        if (cWeight > 1e-4) {
            res.centroidX = cxSum / cWeight;
            res.centroidY = cySum / cWeight;
        }
        var ratio = (typeof aiOutnumberedRatio === 'number' && aiOutnumberedRatio > 0) ? aiOutnumberedRatio : 1.35;
        if (isFFA) {
            // FFA brawls are not everyone-vs-me: require >= 2 enemies actively targeting/crowding close
            res.outnumbered = (closePressureCount >= 2 && closePressureThreat > res.allyPower * (ratio * 1.15));
            res.heavyOutnumbered = (closePressureCount >= 3 && closePressureThreat > res.allyPower * (ratio * 1.75));
        } else {
            res.outnumbered = (closePressureCount >= 2 && closePressureThreat > res.allyPower * ratio);
            res.heavyOutnumbered = (closePressureCount >= 2 && closePressureThreat > res.allyPower * (ratio * 1.45));
        }
        return res;
    }

    function findObstacleCoverPoint(bot, threat, out) {
        var res = out || _coverScratch;
        res.found = false;
        res.obs = null;
        if (!bot || !threat) return res;

        var candObs = _getCachedObstacles(bot.x, bot.y, 460);
        if (!candObs || candObs.length === 0) return res;

        var bestScore = -Infinity;
        for (var i = 0; i < candObs.length; i++) {
            var obs = candObs[i];
            if (!obs || obs.isDead) continue;
            var r = (obs.radius || Math.max(obs.width || 0, obs.height || 0) * 0.5) + 64;
            var dx = obs.x - threat.x;
            var dy = obs.y - threat.y;
            var dLenSq = dx * dx + dy * dy;
            if (dLenSq < 1600) continue;
            var dLen = Math.sqrt(dLenSq);
            var cx = obs.x + (dx / dLen) * r;
            var cy = obs.y + (dy / dLen) * r;
            var tdx = cx - threat.x, tdy = cy - threat.y;
            var distToThreatSq = tdx * tdx + tdy * tdy;
            if (distToThreatSq < 32400) continue;
            var bdx2 = cx - bot.x, bdy2 = cy - bot.y;
            var distToBot = Math.sqrt(bdx2 * bdx2 + bdy2 * bdy2);
            var distToThreat = Math.sqrt(distToThreatSq);
            var score = (460 - distToBot) + distToThreat * 0.18;
            if (score > bestScore) {
                bestScore = score;
                res.found = true;
                res.x = cx;
                res.y = cy;
                res.obs = obs;
            }
        }
        return res;
    }

    // Register tactical positioning & maneuvering actions
    extensionHooks.registerTacticalActions = function (registerFn) {
        var holdDur = _getTacticalHold();

        // 24. STRATEGIC_RETREAT — Consolidated tactical disengage & retreat toward safe XP, gear, or allies
        registerFn({
            id: 'STRATEGIC_RETREAT',
            priorityBypass: false,
            minHoldTime: holdDur,
            score: function (ctx) {
                if (!ctx.isDefault || ctx.isSimple || ctx.isZombie || ctx.isInkBlind) return 0;
                if (ctx.group.enemyCount === 0 && !ctx.target) return 0;
                var hpThresh = (typeof aiRetreatHealthThreshold === 'number') ? aiRetreatHealthThreshold : 0.25;
                var stThresh = (typeof aiRetreatStaminaThreshold === 'number') ? aiRetreatStaminaThreshold : 0.18;
                var lowHp = ctx.healthRatio < hpThresh && ctx.distToTarget < 480;
                var lowStam = ctx.staminaRatio < stThresh && ctx.distToTarget < 300;
                var badMatchup = (!ctx.equip.meleeWep && !ctx.equip.rubyWand && !ctx.equip.trident && !ctx.equip.shield && !ctx.equip.miniMine && ctx.threat.danger >= 1.55 && !ctx.threat.isVulnerable && ctx.distToTarget < 220 && (ctx.healthRatio < 0.45 || ctx.group.outnumbered));
                var trapped = ctx.group.heavyOutnumbered || (ctx.isCramped && ctx.group.outnumbered && ctx.healthRatio < 0.60);
                var activeDisengageTimer = (ctx.bot._aiSparState === 'DISENGAGE' && (ctx.bot._aiSparTimer || 0) > 0);
                var disengage = Boolean(ctx.target && (
                    (ctx.shouldDisengage && (ctx.bot._aiDisengageCooldown || 0) <= 0) ||
                    activeDisengageTimer
                ));
                if (!lowHp && !lowStam && !badMatchup && !trapped && !disengage) return 0;

                var urgency = lowHp ? (0.92 + (hpThresh - ctx.healthRatio) * 0.50) : 0.65;
                if (lowStam) urgency += 0.20;
                if (badMatchup) urgency += 0.22;
                if (trapped) urgency += 0.28;
                if (disengage) urgency += 0.18 + curves.linear(ctx.dazeNorm, 0.35, 0.90) * 0.24;
                return _getWeight('strategicRetreat', 0.86) * Math.min(1.0, urgency);
            },
            execute: function (ctx) {
                var bot = ctx.bot;
                bot.isPrimingFlank = false;
                if (bot._aiSparState === 'DISENGAGE') {
                    bot._aiSparTimer = (bot._aiSparTimer || 0) - ctx.dt;
                    if (bot._aiSparTimer <= 0) {
                        bot._aiSparState = 'SPACING';
                        bot._aiSparTimer = 0;
                    }
                } else if (ctx.shouldDisengage) {
                    bot._aiSparState = 'DISENGAGE';
                    bot._aiSparTimer = 0.25 + Math.random() * 0.14;
                    bot._aiDisengageCooldown = 2.40 + Math.random() * 0.80;
                }
                var awayX = 0, awayY = 0;
                if (ctx.group.enemyCount > 0) {
                    awayX = bot.x - ctx.group.centroidX;
                    awayY = bot.y - ctx.group.centroidY;
                } else if (ctx.target) {
                    awayX = bot.x - ctx.target.x;
                    awayY = bot.y - ctx.target.y;
                }
                var len = Math.sqrt(awayX * awayX + awayY * awayY) || 1;
                var rx = awayX / len, ry = awayY / len;

                // Bias retreat path toward safe XP orbs, unequipped weapons/shields, or nearest ally
                if (ctx.xp.kind === 1 && ctx.xp.target) {
                    rx += Math.cos(ctx.xp.angle) * 0.45;
                    ry += Math.sin(ctx.xp.angle) * 0.45;
                } else if (ctx.equip.pickupItem && !ctx.equip.meleeWep) {
                    var pAng = Math.atan2(ctx.equip.pickupItem.y - bot.y, ctx.equip.pickupItem.x - bot.x);
                    rx += Math.cos(pAng) * 0.42;
                    ry += Math.sin(pAng) * 0.42;
                } else if (ctx.group.nearestAlly) {
                    var aAng = Math.atan2(ctx.group.nearestAlly.y - bot.y, ctx.group.nearestAlly.x - bot.x);
                    rx += Math.cos(aAng) * 0.40;
                    ry += Math.sin(aAng) * 0.40;
                }

                // Wall cushion so retreat never corners the whale
                rx += ctx.wallAvoidX * 1.4;
                ry += ctx.wallAvoidY * 1.4;

                var retreatAng = Math.atan2(ry, rx);
                bot.targetAngle = retreatAng;
                bot.aiState = 2;
                _applyAdvMove(bot, rx, ry, 1.0);

                // Defensive disengage options: raise shield, charge MiniMine deterrent, or evasive dash
                var usedShield = false;
                var usedMiniMine = false;
                if (ctx.equip.shield && ctx.target && ctx.distToTarget < 300 && typeof ctx.equip.shield.setAiBlockAim === 'function') {
                    usedShield = true;
                    ctx.equip.shield.setAiBlockAim(bot, ctx.target.x, ctx.target.y);
                } else if (ctx.equip.miniMine && ctx.target && ctx.distToTarget >= 215 && ctx.distToTarget <= 620) {
                    usedMiniMine = true;
                    var mmR = ctx.equip.miniMine;
                    var ltR = Math.min(0.55, ctx.distToTarget / 920);
                    var leadXR = (ctx.target.x || 0) + (ctx.target.vx || 0) * ltR;
                    var leadYR = (ctx.target.y || 0) + (ctx.target.vy || 0) * ltR;
                    var dazeWobbleR = ctx.dazeNorm > 0 ? (Math.sin((bot.swimPhase || 0) * 4.5) * ctx.dazeNorm * 0.34) : 0;
                    var aimAngR = _normAngle(Math.atan2(leadYR - bot.y, leadXR - bot.x) + dazeWobbleR + ctx.aimErr);
                    // Face pursuer while swimming away along retreat vector (Advanced Movement backpedal throw)
                    bot.targetAngle = aimAngR;
                    if (_selectAiHeldItem(bot, mmR, ctx.equip.miniMineSlot || 'right')) {
                        if (typeof mmR.beginCharge === 'function' && !mmR.isChargingHeld) mmR.beginCharge();
                        bot._dbHoldCharge = true;
                        if (typeof mmR.stepChargeState === 'function' && !mmR._chargeSteppedByCarrier) {
                            mmR.stepChargeState(ctx.dt, true, false);
                        }
                        if (typeof bot.dodgeballBarFade === 'number' && mmR.isChargingHeld) {
                            bot.dodgeballBarFade = Math.min(1.0, Math.max(bot.dodgeballBarFade, (mmR.spinCharge || 0) > 0.01 ? 0.45 : 0.0));
                        }
                        var alignErrR = Math.abs(_normAngle(aimAngR - (bot.angle || 0)));
                        if (typeof mmR.releaseCharge === 'function' && (mmR.spinCharge || 0) >= 0.42 && alignErrR < 0.36) {
                            bot._dbHoldCharge = false;
                            mmR.releaseCharge(true);
                        }
                    }
                } else if (ctx.canWindup && ctx.distToTarget < 240) {
                    var useReverse = Boolean(ctx.shouldDisengage && Math.random() < 0.18);
                    if (useReverse) {
                        var backDirX = -Math.cos(bot.angle || 0);
                        var backDirY = -Math.sin(bot.angle || 0);
                        _triggerEvasiveDash(bot, backDirX, backDirY, _getReverseTelegraphDuration(ctx.dazeNorm), false);
                    } else if (ctx.distToTarget < 210) {
                        _triggerEvasiveDash(bot, Math.cos(retreatAng), Math.sin(retreatAng), _getSideTelegraphDuration(ctx.dazeNorm), false);
                    }
                }
                if (!usedShield && !_equipScratch.shieldBashWinding) {
                    _lowerAiShield(bot);
                }
                if (!usedMiniMine && bot._dbHoldCharge && bot.heldItem && bot.heldItem.typeId === 'mini_mine') {
                    bot._dbHoldCharge = false;
                }
            }
        });

        // 25. COVER_LOS_BREAK — Use obstacles as cover against ranged Trident / Ruby Wand threats
        registerFn({
            id: 'COVER_LOS_BREAK',
            priorityBypass: false,
            minHoldTime: holdDur,
            score: function (ctx) {
                if (!ctx.isDefault || ctx.isSimple || ctx.isZombie || ctx.isInkBlind || !ctx.target) return 0;
                if (!ctx.threat.isRanged || !ctx.cover.found) return 0;
                if (ctx.distToTarget < 260 || ctx.distToTarget > 820) return 0;
                if (ctx.equip.meleeWep && ctx.healthRatio >= 0.45 && ctx.distToTarget < 380) return 0;
                var tgtItem = ctx.target.heldItem;
                var activelyFiring = Boolean(
                    ctx.equip.projThreat ||
                    (tgtItem && ((tgtItem.windupTimer || 0) > 0 || tgtItem.isChargingHeld))
                );
                if (!activelyFiring && ctx.healthRatio >= 0.45) return 0;
                var cdx2 = ctx.cover.x - ctx.bot.x, cdy2 = ctx.cover.y - ctx.bot.y;
                var distToCover = Math.sqrt(cdx2 * cdx2 + cdy2 * cdy2);
                var fit = curves.inverse(distToCover, 40, 420);
                return _getWeight('coverLosBreak', 0.82) * (0.65 + 0.35 * fit);
            },
            execute: function (ctx) {
                var bot = ctx.bot;
                var cAng = Math.atan2(ctx.cover.y - bot.y, ctx.cover.x - bot.x);
                bot.targetAngle = cAng;
                _applyAdvMove(bot, Math.cos(cAng), Math.sin(cAng), 1.0);
                applyInkCloudAvoidance(bot, ctx.dt);
            }
        });

            // 26. KITE_ZONE_CONTROL — Maintain standoff range when ranged gear is NOT ready to fire/throw
            registerFn({
                id: 'KITE_ZONE_CONTROL',
                priorityBypass: false,
                minHoldTime: holdDur,
                score: function (ctx) {
                    if (!ctx.isDefault || ctx.isSimple || ctx.isZombie || ctx.isInkBlind || !ctx.target) return 0;
                    var hasRanged = Boolean(ctx.equip.rubyWand || ctx.equip.trident || ctx.equip.miniMine);
                    if (!hasRanged) return 0;
                    if (ctx.healthRatio >= 0.55 && !ctx.group.outnumbered) return 0;
                    var d = ctx.distToTarget;
                    if (d > 560) return 0;
                    // Yield to active ranged firing/throwing actions whenever they have a clean shot!
                    var wandReady = Boolean(ctx.equip.rubyWand && ctx.equip.hasClearLOS && d >= 160 && d <= 760 &&
                        (typeof ctx.equip.rubyWand.aiCanFire === 'function' ? ctx.equip.rubyWand.aiCanFire(ctx.bot) : (ctx.equip.rubyWand.shotsLeft > 0 && ctx.equip.rubyWand.windupTimer <= 0 && ctx.equip.rubyWand.cooldownTimer <= 0)));
                    var tridentReady = Boolean(ctx.equip.trident && ctx.equip.hasClearLOS && d >= 175 && d <= 840 && !ctx.bot.isStaminaExhausted);
                    var mineReady = Boolean(ctx.equip.miniMine && d >= 215 && d <= 680 && !ctx.bot.isStaminaExhausted);
                    if (wandReady || tridentReady || mineReady) return 0;

                    var closeUrgency = curves.inverse(d, 100, 420);
                    return _getWeight('kiteZoneControl', 0.72) * (0.60 + 0.40 * closeUrgency);
                },
            execute: function (ctx) {
                var bot = ctx.bot;
                var d = ctx.distToTarget;
                var dx = Math.cos(ctx.directAngle), dy = Math.sin(ctx.directAngle);
                var side = bot._aiSparSide || 1;
                var perpX = -dy * side, perpY = dx * side;
                var ideal = ctx.equip.rubyWand ? 430 : (ctx.equip.trident ? 390 : 340);
                var radial = (d < ideal - 60) ? -0.42 : ((d > ideal + 60) ? 0.52 : 0.0);
                bot.targetAngle = ctx.leadAngle;
                _applyAdvMove(bot, dx * radial + perpX * 0.76, dy * radial + perpY * 0.76, 0.95);
            }
        });

        // 27. BAIT_AND_PUNISH — Hover outside weapon reach, evade windup, punish recovery
        registerFn({
            id: 'BAIT_AND_PUNISH',
            priorityBypass: false,
            minHoldTime: holdDur,
            score: function (ctx) {
                if (!ctx.isDefault || ctx.isSimple || ctx.isZombie || ctx.isInkBlind || !ctx.target) return 0;
                var th = ctx.threat;
                if (!th.hasAxe && !th.hasMace && !th.hasSword) return 0;
                if (th.weaponPhase !== 'windup' && th.weaponPhase !== 'recover') return 0;
                var d = ctx.distToTarget;
                if (d < 90 || d > 360) return 0;
                var bonus = (th.weaponPhase === 'recover') ? 0.25 : 0.16;
                return _getWeight('baitAndPunish', 0.75) * Math.min(1.0, 0.72 + bonus);
            },
            execute: function (ctx) {
                var bot = ctx.bot;
                var th = ctx.threat;
                var d = ctx.distToTarget;
                var dx = Math.cos(ctx.directAngle), dy = Math.sin(ctx.directAngle);
                var side = bot._aiSparSide || 1;
                var perpX = -dy * side, perpY = dx * side;

                bot.targetAngle = ctx.leadAngle;
                if (th.weaponPhase === 'recover') {
                    // Punish recovery window aggressively (use weapon swing if armed, dash only if tusk usable)
                    _applyAdvMove(bot, dx * 0.90 + perpX * 0.35, dy * 0.90 + perpY * 0.35, 1.0);
                    if (ctx.canWindup && ctx.canUseTusk && d < 260 && typeof bot.startBotDashWindupInDirection === 'function') {
                        bot.startBotDashWindupInDirection(dx, dy);
                    }
                } else {
                    // Hover just outside weapon standoff & weave laterally to bait swing
                    var standoff = th.preferredStandoff || 200;
                    var radial = (d < standoff - 15) ? -0.68 : ((d > standoff + 35) ? 0.48 : 0.0);
                    _applyAdvMove(bot, dx * radial + perpX * 0.80, dy * radial + perpY * 0.80, 0.92);
                }
            }
        });

        // 28. HIT_AND_RUN — Dart in for quick pressure, reset angle to recover stamina
        registerFn({
            id: 'HIT_AND_RUN',
            priorityBypass: false,
            minHoldTime: holdDur,
            score: function (ctx) {
                if (!ctx.isDefault || ctx.isSimple || ctx.isZombie || ctx.isInkBlind || !ctx.target) return 0;
                if (!ctx.group.outnumbered && ctx.healthRatio >= 0.40) return 0;
                if (ctx.threat.hasAxe || ctx.threat.hasMace || ctx.equip.meleeKind === 'sword' || ctx.group.outnumbered) {
                    return _getWeight('hitAndRun', 0.73) * (ctx.group.outnumbered ? 0.94 : 0.78);
                }
                return 0;
            },
            execute: function (ctx) {
                var bot = ctx.bot;
                var cycle = (bot._aiSimTime || 0) % 1.4;
                var dx = Math.cos(ctx.directAngle), dy = Math.sin(ctx.directAngle);
                var side = bot._aiSparSide || 1;
                var perpX = -dy * side, perpY = dx * side;
                bot.targetAngle = ctx.leadAngle;
                if (cycle < 0.55 && ctx.staminaRatio > 0.30) {
                    _applyAdvMove(bot, dx * 0.75 + perpX * 0.65, dy * 0.75 + perpY * 0.65, 1.0);
                } else {
                    _applyAdvMove(bot, -dx * 0.68 + perpX * 0.74, -dy * 0.68 + perpY * 0.74, 0.96);
                }
            }
        });

        // 29. REGROUP — Support friendly whales / peel enemies chasing hurt allies
        registerFn({
            id: 'REGROUP',
            priorityBypass: false,
            minHoldTime: holdDur,
            score: function (ctx) {
                if (!ctx.isDefault || ctx.isSimple || ctx.isZombie || ctx.isInkBlind) return 0;
                if (ctx.group.hurtAlly && ctx.group.hurtAllyEnemy) {
                    return _getWeight('regroup', 0.71) * 0.96;
                }
                if (ctx.group.outnumbered && ctx.group.nearestAlly && ctx.group.nearestAllyDist > 160) {
                    return _getWeight('regroup', 0.71) * 0.88;
                }
                return 0;
            },
            execute: function (ctx) {
                var bot = ctx.bot;
                if (ctx.group.hurtAlly && ctx.group.hurtAllyEnemy) {
                    var en = ctx.group.hurtAllyEnemy;
                    bot.aiTarget = en;
                    var ang = Math.atan2(en.y - bot.y, en.x - bot.x);
                    bot.targetAngle = ang;
                    _applyAdvMove(bot, Math.cos(ang), Math.sin(ang), 1.0);
                    return;
                }
                if (ctx.group.nearestAlly) {
                    var al = ctx.group.nearestAlly;
                    var aAng = Math.atan2(al.y - bot.y, al.x - bot.x);
                    // Maintain slight spread (~120px) so allies don't clump into mines/AoE
                    var dx = Math.cos(aAng), dy = Math.sin(aAng);
                    var spreadX = -dy * (bot._aiSparSide || 1) * 0.35;
                    var spreadY = dx * (bot._aiSparSide || 1) * 0.35;
                    bot.targetAngle = aAng;
                    _applyAdvMove(bot, dx + spreadX, dy + spreadY, 0.96);
                }
            }
        });
    };


    // Wire extensionHooks onto shared AIUtility object
    AIUtility.extensionHooks.registerItemActions = extensionHooks.registerItemActions;
    AIUtility.extensionHooks.registerWeaponActions = extensionHooks.registerWeaponActions;
    AIUtility.extensionHooks.registerTacticalActions = extensionHooks.registerTacticalActions;

    U.evaluateEnemyThreatProfile = evaluateEnemyThreatProfile;
    U.evaluateGroupThreat = evaluateGroupThreat;
    U.findObstacleCoverPoint = findObstacleCoverPoint;

    // Register item, weapon & tactical actions immediately
    extensionHooks.registerItemActions(registerAction);
    extensionHooks.registerWeaponActions(registerAction);
    extensionHooks.registerTacticalActions(registerAction);
}(typeof self !== 'undefined' ? self : this, typeof AIUtility !== 'undefined' ? AIUtility : (typeof require === 'function' ? require('./aiUtility.js') : null)));
