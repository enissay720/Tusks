/**
 * js/ai/ai_dodgeball_offense.js
 * Physics-aware dodgeball offense (dynamic target charge, ground-range cutoff, reticle rock compensation,
 * invuln filtering, speedball bypass, self-dash safety) and wall/centerline-safe ball retrieval.
 */
(function (root) {
    'use strict';
    const _scratchTrajectory = {
        aimAngle: 0,
        isBlocked: false
    };
    const _lateralOffsets = [0, 130, -130, 240, -240];

    function _getRayWallDistance(x, y, ux, uy, wallMargin, arenaW, arenaH) {
        if ((x <= wallMargin && ux <= 0.001) || (x >= arenaW - wallMargin && ux >= -0.001) ||
            (y <= wallMargin && uy <= 0.001) || (y >= arenaH - wallMargin && uy >= -0.001)) {
            return 0;
        }
        let distToWall = Infinity;
        if (ux < -0.001) {
            const d = (wallMargin - x) / ux;
            if (d >= 0 && d < distToWall) distToWall = d;
        } else if (ux > 0.001) {
            const d = ((arenaW - wallMargin) - x) / ux;
            if (d >= 0 && d < distToWall) distToWall = d;
        }
        if (uy < -0.001) {
            const d = (wallMargin - y) / uy;
            if (d >= 0 && d < distToWall) distToWall = d;
        } else if (uy > 0.001) {
            const d = ((arenaH - wallMargin) - y) / uy;
            if (d >= 0 && d < distToWall) distToWall = d;
        }
        return distToWall;
    }

    function _applyOffenseTerritory(AI, bot, dt, arenaW, arenaH, cx, isHomeLeft, forceScale) {
        const courtSpan = isHomeLeft ? cx : (arenaW - cx);
        const buffer = courtSpan * AI.COURT_BUFFER_RATIO;
        const isWithinCenter = isHomeLeft ? (bot.x > cx - buffer) : (bot.x < cx + buffer);

        if (isHomeLeft) {
            if (bot.x < buffer) {
                bot._dbRetreatingFromCenterline = false;
                bot.vx += 360 * dt;
            } else if (bot._dbRetreatingFromCenterline || isWithinCenter) {
                if (bot.vx > 0) bot.vx *= Math.pow(0.70, dt * 60);
                bot.vx -= 540 * forceScale * dt;
            } else if (bot.x > cx) {
                if (bot.vx > 0) bot.vx *= Math.pow(0.65, dt * 60);
                bot.vx -= 540 * forceScale * dt;
            }
        } else {
            if (bot.x > arenaW - buffer) {
                bot._dbRetreatingFromCenterline = false;
                bot.vx -= 360 * dt;
            } else if (bot._dbRetreatingFromCenterline || isWithinCenter) {
                if (bot.vx < 0) bot.vx *= Math.pow(0.70, dt * 60);
                bot.vx += 540 * forceScale * dt;
            } else if (bot.x < cx) {
                if (bot.vx < 0) bot.vx *= Math.pow(0.65, dt * 60);
                bot.vx += 540 * forceScale * dt;
            }
        }

        const rimH = arenaH * AI.COURT_BUFFER_RATIO;
        if (bot.y < rimH) {
            bot.vy += 320 * dt;
        } else if (bot.y > arenaH - rimH) {
            bot.vy -= 320 * dt;
        }

        // Proactive tusk/ball perimeter wall avoidance so ball carriers don't jam held balls into walls
        const tuskReach = (bot.tuskLength || 60) + 32;
        const tipX = bot.x + Math.cos(bot.angle) * tuskReach;
        const tipY = bot.y + Math.sin(bot.angle) * tuskReach;
        const wallPad = 95;
        if (tipY < wallPad || bot.y < wallPad) {
            bot.vy += 340 * dt;
            if (bot._dbOffenseState !== 'SPIN' && Math.sin(bot.targetAngle) < 0) {
                bot.targetAngle = Math.atan2(Math.abs(Math.sin(bot.targetAngle)) + 0.35, Math.cos(bot.targetAngle));
            }
        } else if (tipY > arenaH - wallPad || bot.y > arenaH - wallPad) {
            bot.vy -= 340 * dt;
            if (bot._dbOffenseState !== 'SPIN' && Math.sin(bot.targetAngle) > 0) {
                bot.targetAngle = Math.atan2(-Math.abs(Math.sin(bot.targetAngle)) - 0.35, Math.cos(bot.targetAngle));
            }
        }
        if (tipX < wallPad || bot.x < wallPad) {
            bot.vx += 340 * dt;
        } else if (tipX > arenaW - wallPad || bot.x > arenaW - wallPad) {
            bot.vx -= 340 * dt;
        }
    }

    function attach(AI) {
        Object.assign(AI, {
        /**
         * Determine ideal spinCharge target based on best target range, daze status, and lane blockers.
         */
        computeDesiredShotCharge: function(bot, target, arenaW, arenaH) {
            if (!target) return 0.76;
            const dist = Math.sqrt((target.x - bot.x) * (target.x - bot.x) + (target.y - bot.y) * (target.y - bot.y));
            const greenBlocked = this.isShotTrajectoryBlocked(bot.x, bot.y, target.x, target.y, bot, arenaW, arenaH, false);
            const speedBlocked = this.isShotTrajectoryBlocked(bot.x, bot.y, target.x, target.y, bot, arenaW, arenaH, true);

            // If non-speedball lane is blocked by ally/stray ball (but clear for speedBall), MUST charge >= speedBall threshold (~0.74+)
            if (greenBlocked && !speedBlocked) {
                if (dist > 1050) return 0.88;
                return Math.max(0.75, Math.min(0.88, 0.72 + (dist - 400) / 3600));
            }

            // Close stunned / close open target: fast low-Green snap shot (> 0 charge so it throws cleanly with 0% rock penalty)
            if (dist < 410 && (target.isAiDazeLocked || (target.dazeValue || 0) >= 50 || (bot._dbOffenseState === 'AIM' && (bot.heldDodgeball ? bot.heldDodgeball.spinCharge : 0) < 0.25))) {
                return 0.15;
            }

            // Long range (> 1050px): Red cannon ensures speed (~1900-2250 px/s) reaches target well above 405.5 touchdown cutoff
            if (dist > 1050) {
                return Math.min(0.93, 0.82 + (dist - 1050) / 4500);
            }

            // Mid-range (410..1050px): scale smoothly from Yellow into Speedball threshold so ball reaches reliably
            if (dist < 560 && (target.isAiDazeLocked || (target.dazeValue || 0) >= 50)) {
                return 0.56;
            }
            return Math.max(0.73, Math.min(0.84, 0.70 + (dist - 400) / 4500));
        },

        updateOffense: function(bot, dt, arenaW, arenaH, cx, isHomeLeft) {
            const ball = bot.heldDodgeball;
            if (!ball) {
                bot._dbOffenseState = null;
                bot._dbRetreatingFromCenterline = false;
                bot._dbPickupX = undefined;
                return;
            }

            const courtSpan = isHomeLeft ? cx : (arenaW - cx);
            const buffer = courtSpan * this.COURT_BUFFER_RATIO;

            // Centerline 15% proximity check
            const isWithinCenterline15 = isHomeLeft ? (bot.x > cx - buffer) : (bot.x < cx + buffer);
            const wasPickedNearCenterline = (bot._dbPickupX !== undefined)
                ? (isHomeLeft ? bot._dbPickupX > cx - buffer : bot._dbPickupX < cx + buffer)
                : isWithinCenterline15;

            // Initialize Offense Hold-to-Charge & Aim State Machine (legacy spin-to-charge removed)
            if (!bot._dbOffenseState || bot._dbOffenseState === 'SPIN') {
                bot._dbOffenseState = 'CHARGE';
                bot._dbChargeTimer = 0.0;
                bot._dbAimTimer = 0.0;
                bot._dbBlockedChargeTimer = 0.0;
                const initTarget = this.selectBestOffensiveTarget(bot);
                bot._dbTargetCharge = this.computeDesiredShotCharge(bot, initTarget, arenaW, arenaH);
                bot._dbRetreatingFromCenterline = Boolean(isWithinCenterline15 || wasPickedNearCenterline);
            }

            // Update centerline retreat status: clears once bot is out of that 15% closeness
            if (bot._dbRetreatingFromCenterline) {
                const stillNearCenterline = isHomeLeft ? (bot.x > cx - buffer) : (bot.x < cx + buffer);
                if (!stillNearCenterline) {
                    bot._dbRetreatingFromCenterline = false;
                    bot._dbPickupX = undefined;
                }
            } else if (isWithinCenterline15) {
                bot._dbRetreatingFromCenterline = true;
            }

            const target = this.selectBestOffensiveTarget(bot);
            bot.eyeTarget = target || null;
            bot.aiTarget = target || null;
            if (target) {
                const dynamicWant = this.computeDesiredShotCharge(bot, target, arenaW, arenaH);
                // Raise target charge if target moved deeper or lane requires Speedball
                bot._dbTargetCharge = Math.max(bot._dbTargetCharge || 0, dynamicWant);
            }

            const overholdGuardSec = 4.55; // Hard release/cancel window strictly before 5.0s overhold depletion
            const holdElapsed = (typeof ball.chargeHoldElapsed === 'number') ? ball.chargeHoldElapsed : (bot._dbChargeTimer || 0);
            const currentCharge = Math.max(0, Math.min(1.0, ball.spinCharge || 0));
            const curTelem = this.getEffectiveChargeTelemetry(ball, currentCharge);
            const targetIsInvuln = Boolean(target && (target.invulnTimer > 0 || target.dodgeballPossessInvulnTimer > 0));

            // 1. STATE: 'CHARGE' (Hold-to-charge over 3.0s window while continuously tracking target — zero spinning)
            if (bot._dbOffenseState === 'CHARGE') {
                bot._dbChargeTimer = (bot._dbChargeTimer || 0) + dt;
                const reqCharge = Math.max(0.18, (bot._dbTargetCharge !== undefined) ? bot._dbTargetCharge : 0.74);
                const targetDist = target ? Math.sqrt((target.x - bot.x) * (target.x - bot.x) + (target.y - bot.y) * (target.y - bot.y)) : 600;
                const rangeSufficient = (curTelem.flightRange >= targetDist * 1.12);

                // Continuously track & aim at target while holding charge
                if (target) {
                    const trackTraj = this.findClearShotTrajectory(bot, target, arenaW, arenaH, cx, isHomeLeft, curTelem.projectedSpeed);
                    const rockAng = this.getDeterministicRockAngle(ball, currentCharge);
                    bot.targetAngle = this.normalizeAngle(trackTraj.aimAngle - rockAng * 0.75);

                    if (trackTraj.isBlocked || targetIsInvuln) {
                        bot._dbBlockedChargeTimer = (bot._dbBlockedChargeTimer || 0) + dt;
                    } else {
                        bot._dbBlockedChargeTimer = 0.0;
                    }
                } else {
                    bot._dbBlockedChargeTimer = (bot._dbBlockedChargeTimer || 0) + dt;
                }

                // Tactical charge cancel (LB / Mouse 4 equivalent): abort before wasting shot or hitting overhold decay
                if ((targetIsInvuln || bot._dbBlockedChargeTimer >= 0.35 || holdElapsed >= overholdGuardSec) && currentCharge > 0.05 && !ball.isCancelDecaying) {
                    bot._dbHoldCharge = false;
                    bot._dbCancelCharge = true;
                    bot._dbChargeTimer = 0.0;
                    bot._dbBlockedChargeTimer = 0.0;
                    if (target && !bot._dbRetreatingFromCenterline) {
                        this.steerTowardGoodShootingAngle(bot, target, dt, arenaW, arenaH, cx, isHomeLeft, curTelem.isSpeedBall, curTelem.flightRange);
                    }
                    _applyOffenseTerritory(this, bot, dt, arenaW, arenaH, cx, isHomeLeft, 1.0);
                    return;
                }

                // Hold charge button while waiting for desired charge level (unless currently in 0.2s cancel decay)
                if (!ball.isCancelDecaying && !ball.chargeDepleted) {
                    bot._dbHoldCharge = true;
                } else {
                    bot._dbHoldCharge = false;
                }

                const readyToAim = !targetIsInvuln && !ball.isCancelDecaying && currentCharge > 0.01 && (
                    currentCharge >= reqCharge ||
                    (currentCharge >= 0.70 && rangeSufficient) ||
                    (reqCharge <= 0.25 && currentCharge >= 0.15 && rangeSufficient) ||
                    (holdElapsed >= 3.25 && rangeSufficient)
                );

                if (readyToAim) {
                    bot._dbOffenseState = 'AIM';
                    bot._dbAimTimer = 0.0;
                } else {
                    if (target && !bot._dbRetreatingFromCenterline) {
                        this.steerTowardGoodShootingAngle(bot, target, dt, arenaW, arenaH, cx, isHomeLeft, curTelem.isSpeedBall, curTelem.flightRange);
                    }
                    _applyOffenseTerritory(this, bot, dt, arenaW, arenaH, cx, isHomeLeft, 1.0);
                    return;
                }
            }

            // 2. STATE: 'AIM' (Ballistic lead aiming, rock compensation, clear lane search & release/cancel before 5.0s)
            if (bot._dbOffenseState === 'AIM') {
                bot._dbAimTimer = (bot._dbAimTimer || 0) + dt;
                const telem = curTelem;

                _applyOffenseTerritory(this, bot, dt, arenaW, arenaH, cx, isHomeLeft, 0.94);

                const targetDist = target ? Math.sqrt((target.x - bot.x) * (target.x - bot.x) + (target.y - bot.y) * (target.y - bot.y)) : 600;
                const greenLaneBlocked = target ? this.isShotTrajectoryBlocked(bot.x, bot.y, target.x, target.y, bot, arenaW, arenaH, false) : false;
                const speedLaneClear = target ? !this.isShotTrajectoryBlocked(bot.x, bot.y, target.x, target.y, bot, arenaW, arenaH, true) : false;

                // Keep holding trigger while finalizing aim before 5.0s overhold start
                bot._dbHoldCharge = Boolean(!ball.isCancelDecaying && !ball.chargeDepleted && holdElapsed < overholdGuardSec);

                // Re-enter CHARGE if shot cannot reach target before floor touchdown OR needs Speedball to bypass blockers
                const shortRangeForTarget = target && (telem.flightRange < Math.min(1820, targetDist * 1.06));
                const needSpeedBypass = Boolean(target && !telem.isSpeedBall && greenLaneBlocked && speedLaneClear);
                if (!bot._dbRetreatingFromCenterline && (shortRangeForTarget || needSpeedBypass || currentCharge <= 0.01)) {
                    bot._dbTargetCharge = this.computeDesiredShotCharge(bot, target, arenaW, arenaH);
                    bot._dbOffenseState = 'CHARGE';
                    bot._dbChargeTimer = 0.0;
                    return;
                }

                // Cancel charge cleanly if target becomes invulnerable while we're holding high charge
                if (targetIsInvuln) {
                    if (target) {
                        bot.targetAngle = Math.atan2(target.y - bot.y, target.x - bot.x);
                    }
                    if (holdElapsed >= 3.8 || currentCharge >= 0.85) {
                        bot._dbHoldCharge = false;
                        bot._dbCancelCharge = true;
                        bot._dbOffenseState = 'CHARGE';
                        bot._dbChargeTimer = 0.0;
                    }
                    return;
                }

                // Find unobstructed lead shot using actual current projectile speed
                const trajectory = this.findClearShotTrajectory(bot, target, arenaW, arenaH, cx, isHomeLeft, telem.projectedSpeed);
                const desiredAimAngle = trajectory.aimAngle;
                const isTrajectoryBlocked = trajectory.isBlocked;

                // Track sustained blocked lane -> tactical charge cancel
                if (isTrajectoryBlocked) {
                    bot._dbBlockedChargeTimer = (bot._dbBlockedChargeTimer || 0) + dt;
                } else {
                    bot._dbBlockedChargeTimer = 0.0;
                }

                // Account for Yellow (5%) / Red (8%) reticle rocking phase
                const rockAngle = this.getDeterministicRockAngle(ball, currentCharge);
                bot.targetAngle = this.normalizeAngle(desiredAimAngle - rockAngle * 0.75);

                const actualShotAngle = this.normalizeAngle(bot.angle + rockAngle);
                const actualShotError = Math.abs(this.normalizeAngle(actualShotAngle - desiredAimAngle));
                const rawHeadingDiff = Math.abs(this.normalizeAngle(bot.angle - desiredAimAngle));

                const inPreferredZone = this.isInPreferredShootingZone(bot.x, cx, arenaW, isHomeLeft);
                const isStillNearCenterline = isHomeLeft ? (bot.x > cx - buffer) : (bot.x < cx + buffer);

                // Post-throw self-dash safety check: avoid crossing centerline AND avoid throwing/lunging ball into arena walls
                let launchCrossesCenterSafe = true;
                if (telem.dashStrength >= 0.45) {
                    const projectedEndX = bot.x + Math.cos(bot.angle) * (telem.dashStrength * 180);
                    if ((isHomeLeft && projectedEndX > cx - 10) || (!isHomeLeft && projectedEndX < cx + 10)) {
                        launchCrossesCenterSafe = false;
                    }
                }

                const tuskReach = (bot.tuskLength || 60) + ((bot.nodes && bot.nodes[0]) ? (bot.nodes[0].radius || 22) * 0.85 : 20);
                const tipX = bot.x + Math.cos(bot.angle) * tuskReach;
                const tipY = bot.y + Math.sin(bot.angle) * tuskReach;
                const shotWallDist = _getRayWallDistance(tipX, tipY, Math.cos(actualShotAngle), Math.sin(actualShotAngle), 48, arenaW, arenaH);
                const lungeWallMargin = 54 + (telem.dashStrength || 0) * 140;
                const launchWallSafe = (tipX > 52 && tipX < arenaW - 52 && tipY > 52 && tipY < arenaH - 52) &&
                    (shotWallDist >= Math.min(targetDist + 90, 260)) &&
                    (bot.x + Math.cos(bot.angle) * (tuskReach + lungeWallMargin * 0.4) > 48) &&
                    (bot.x + Math.cos(bot.angle) * (tuskReach + lungeWallMargin * 0.4) < arenaW - 48) &&
                    (bot.y + Math.sin(bot.angle) * (tuskReach + lungeWallMargin * 0.4) > 48) &&
                    (bot.y + Math.sin(bot.angle) * (tuskReach + lungeWallMargin * 0.4) < arenaH - 48);

                // Hard cancel before 5.0s overhold decay if lane blocked or unsafe
                if ((isTrajectoryBlocked && bot._dbBlockedChargeTimer >= 0.30) || (holdElapsed >= overholdGuardSec && (isTrajectoryBlocked || !launchCrossesCenterSafe || !launchWallSafe))) {
                    bot._dbHoldCharge = false;
                    bot._dbCancelCharge = true;
                    bot._dbOffenseState = 'CHARGE';
                    bot._dbChargeTimer = 0.0;
                    bot._dbBlockedChargeTimer = 0.0;
                    return;
                }

                // Cannot fire while retreating from centerline, within 15% of centerline, trajectory blocked, or aimed into wall
                let canFire = false;
                if (!bot._dbRetreatingFromCenterline && !isStillNearCenterline && !isTrajectoryBlocked && target && launchCrossesCenterSafe && launchWallSafe && currentCharge > 0.01) {
                    const alignTol = (targetDist > 900) ? 0.22 : this.AIM_ALIGN_THRESHOLD;
                    const errToCheck = (Math.abs(rockAngle) > 0.001) ? actualShotError : rawHeadingDiff;
                    if (holdElapsed >= overholdGuardSec) {
                        canFire = true; // Hard release before 5.0s overhold depletion
                    } else if (inPreferredZone) {
                        canFire = (errToCheck < alignTol) || (errToCheck < 0.34 && bot._dbAimTimer > 0.42);
                    } else {
                        canFire = (errToCheck < alignTol && bot._dbAimTimer > 0.22) || (errToCheck < 0.35 && bot._dbAimTimer > 0.50);
                    }
                }

                // Actively swim toward an open, well-angled firing lane on the target
                if (target && !bot._dbRetreatingFromCenterline) {
                    this.steerTowardGoodShootingAngle(bot, target, dt, arenaW, arenaH, cx, isHomeLeft, telem.isSpeedBall, telem.flightRange);
                }
                if (!launchCrossesCenterSafe && !bot._dbRetreatingFromCenterline) {
                    bot.vx += (isHomeLeft ? -260 : 260) * dt;
                }

                if (canFire && bot.ballPickupTimer <= 0) {
                    bot._dbHoldCharge = false;
                    bot._dbCancelCharge = false;
                    bot.dashWindupTimer = 0;
                    bot.startBotDashWindup();
                    bot._dbOffenseState = null;
                    bot._dbChargeTimer = 0.0;
                    bot._dbBlockedChargeTimer = 0.0;
                    bot._dbRetreatingFromCenterline = false;
                    bot._dbPickupX = undefined;
                    return;
                }
            }
        },

        /**
         * Select the highest priority opposing player to target with a throw.
         * Skips or heavily deprioritizes enemies with active invulnTimer or dodgeballPossessInvulnTimer.
         */
        selectBestOffensiveTarget: function(bot) {
            const list = (typeof entities !== 'undefined') ? entities : [];
            const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 2090));
            const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 1188));
            const myTeam = bot.jerseyTeam || bot.team || 0;
            const held = bot.heldDodgeball || null;
            const charge = held ? (held.spinCharge || 0) : 0;
            const telem = this.getEffectiveChargeTelemetry(held, charge);

            let bestVulnerableTarget = null;
            let bestVulnerableScore = -Infinity;
            let fallbackInvulnTarget = null;
            let fallbackInvulnScore = -Infinity;

            for (let i = 0; i < list.length; i++) {
                const other = list[i];
                if (!other || other === bot || other.isDead) continue;
                const otherTeam = other.jerseyTeam || other.team || 0;
                if (otherTeam === myTeam && myTeam !== 0) continue;

                const isInvuln = (other.invulnTimer > 0) || (other.dodgeballPossessInvulnTimer > 0);
                const d = Math.sqrt((other.x - bot.x) * (other.x - bot.x) + (other.y - bot.y) * (other.y - bot.y));
                let score = 2000 - d;

                // Evaluate lane clearance under current charge and potential Speedball charge
                const blockedNow = this.isShotTrajectoryBlocked(bot.x, bot.y, other.x, other.y, bot, arenaW, arenaH, telem.isSpeedBall);
                const blockedAsSpeed = blockedNow ? this.isShotTrajectoryBlocked(bot.x, bot.y, other.x, other.y, bot, arenaW, arenaH, true) : false;

                if (!blockedNow) {
                    score += 800;
                } else if (!blockedAsSpeed) {
                    score += 350; // Achievable via Speedball charge
                } else {
                    score -= 3000; // Wall / teammate / enemy body screen in the way
                }

                // Target state priorities
                if (other.isAiDazeLocked || (other.dazeValue || 0) >= 50) score += 700; // Dazed targets cannot catch or dodge cleanly!
                if (other.heldDodgeball) {
                    score += 550;
                    if ((other.heldDodgeball.spinCharge || 0) >= 0.50) score += 250; // Urgent threat charging shot
                }
                if (other.isPlayer) score += 120;

                // Slight penalty if beyond max achievable Red cannon range (~1890px)
                if (d > 1750) score -= 900;

                if (isInvuln) {
                    if (score > fallbackInvulnScore) {
                        fallbackInvulnScore = score;
                        fallbackInvulnTarget = other;
                    }
                } else {
                    if (score > bestVulnerableScore) {
                        bestVulnerableScore = score;
                        bestVulnerableTarget = other;
                    }
                }
            }

            return bestVulnerableTarget || fallbackInvulnTarget;
        },

        /**
         * Find the most suitable loose or neutral ball for this bot to retrieve.
         * Never selects balls across enemy territory and avoids contention with teammates.
         */
        findBestRetrievalBall: function(bot, cx, isHomeLeft) {
            const ballList = (typeof dodgeballs !== 'undefined') ? dodgeballs : null;
            if (!ballList || ballList.length === 0) return null;

            const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 2090));
            const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 1188));
            let bestBall = null;
            let minScore = Infinity;

            for (let i = 0; i < ballList.length; i++) {
                const b = ballList[i];
                if (!b || b.state === 'CARRIED' || b.isDead || b.active === false) continue;

                const bSpd = Math.sqrt((b.vx || 0) * (b.vx || 0) + (b.vy || 0) * (b.vy || 0));
                // Fast fired balls are threats, not stationary/loose pickup balls
                if (b.state === 'FIRED' && bSpd > 220) continue;

                // Strictly remain on home side (+-18px along centerline rack)
                if (isHomeLeft && b.x > cx + this.SOFT_CENTERLINE_CROSS_MARGIN) continue;
                if (!isHomeLeft && b.x < cx - this.SOFT_CENTERLINE_CROSS_MARGIN) continue;

                const dist = Math.sqrt((b.x - bot.x) * (b.x - bot.x) + (b.y - bot.y) * (b.y - bot.y));
                let score = dist;

                // Mild preference for balls rolling inward onto home side rather than rolling away toward centerline
                if (bSpd > 30) {
                    const movingHome = isHomeLeft ? (b.vx < 0) : (b.vx > 0);
                    if (movingHome) score -= 60;
                }

                // Strongly deprioritize balls in 15% outer rim
                if (this.isInOuterRim(b.x, b.y, arenaW, arenaH, isHomeLeft)) {
                    score += 700;
                }

                // Leave balls alone when another teammate is already going for them
                if (this.isBallClaimedByCloserAlly(b, bot)) {
                    continue;
                }

                if (score < minScore) {
                    minScore = score;
                    bestBall = b;
                }
            }

            return bestBall;
        },

        /**
         * Check if another teammate is already going after this ball.
         */
        isBallClaimedByCloserAlly: function(ball, bot) {
            const list = (typeof entities !== 'undefined') ? entities : [];
            const myDist = Math.sqrt((ball.x - bot.x) * (ball.x - bot.x) + (ball.y - bot.y) * (ball.y - bot.y));
            const myTeam = bot.jerseyTeam || bot.team;

            for (let i = 0; i < list.length; i++) {
                const ally = list[i];
                if (!ally || ally === bot || ally.isDead) continue;
                const allyTeam = ally.jerseyTeam || ally.team;
                if (allyTeam !== myTeam) continue;
                if (ally.heldDodgeball || ally.isAiDazeLocked) continue;

                if (ally._dbRetrievalTarget === ball) {
                    return true;
                }

                const allyDist = Math.sqrt((ball.x - ally.x) * (ball.x - ally.x) + (ball.y - ally.y) * (ball.y - ally.y));
                const toBallAngle = Math.atan2(ball.y - ally.y, ball.x - ally.x);
                const headingDiff = Math.abs(this.normalizeAngle(ally.angle - toBallAngle));
                if (allyDist < myDist - 25 && headingDiff < 1.35) {
                    return true;
                }
                const allyTowardSpd = (ally.vx || 0) * Math.cos(toBallAngle) + (ally.vy || 0) * Math.sin(toBallAngle);
                if (allyTowardSpd > 45 && headingDiff < 1.0 && allyDist < myDist + 80) {
                    return true;
                }
            }
            return false;
        },

        isBallContestedByAlly: function(ball, bot) {
            return this.isBallClaimedByCloserAlly(ball, bot);
        },

        /**
         * Execute approach toward a loose ball: dash to close large gaps faster when far away,
         * and casually swim toward the ball when already close.
         */
        executeBallRetrieval: function(bot, ball, dt, cx, isHomeLeft) {
            if (typeof isHomeLeft === 'boolean' && typeof cx === 'number') {
                if (isHomeLeft && bot.x > cx + 8 && ball.x > cx) {
                    bot.targetAngle = Math.PI;
                    bot.vx -= 320 * dt;
                    return;
                }
                if (!isHomeLeft && bot.x < cx - 8 && ball.x < cx) {
                    bot.targetAngle = 0;
                    bot.vx += 320 * dt;
                    return;
                }
            }

            const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 2090));
            const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 1188));
            const courtSpan = isHomeLeft ? cx : (arenaW - cx);
            const buffer = courtSpan * this.COURT_BUFFER_RATIO;
            const rimH = arenaH * this.COURT_BUFFER_RATIO;

            const isBallInLeftRim = (ball.x < buffer);
            const isBallInRightRim = (ball.x > arenaW - buffer);
            const isBallInTopRim = (ball.y < rimH);
            const isBallInBottomRim = (ball.y > arenaH - rimH);

            if (isHomeLeft && bot.x < buffer && !isBallInLeftRim) {
                if (bot.vx < 0) bot.vx *= 0.5;
                bot.vx += 280 * dt;
            } else if (!isHomeLeft && bot.x > arenaW - buffer && !isBallInRightRim) {
                if (bot.vx > 0) bot.vx *= 0.5;
                bot.vx -= 280 * dt;
            }
            if (bot.y < rimH && !isBallInTopRim) {
                if (bot.vy < 0) bot.vy *= 0.5;
                bot.vy += 240 * dt;
            } else if (bot.y > arenaH - rimH && !isBallInBottomRim) {
                if (bot.vy > 0) bot.vy *= 0.5;
                bot.vy -= 240 * dt;
            }

            if (bot._dbTrackedRetrievalBall !== ball) {
                bot._dbTrackedRetrievalBall = ball;
                bot._dbWallPickupState = null;
                bot._dbWallPickupTimer = 0;
                bot._dbOrbitBreakTimer = 0;
                bot._dbOrbitBreakElapsed = 0;
                bot._dbOrbitBreakTargetDist = 152;
                bot._dbOrbitStuckTimer = 0;
                bot._dbChaseTurnAccum = 0;
                bot._dbLastChaseAngle = bot.angle;
                bot._dbPrevChaseHeadingDiff = undefined;
            }
            bot._dbRetrievalTarget = ball;

            const dist = Math.sqrt((ball.x - bot.x) * (ball.x - bot.x) + (ball.y - bot.y) * (ball.y - bot.y));
            const isNearWall = this.isBallNearWall(ball, arenaW, arenaH);

            // Wall Retrieval State Machine: SWIM_AWAY -> PRIME -> DASH
            if (isNearWall) {
                if (!bot._dbWallPickupState && !bot.isDashing && bot.dashWindupTimer <= 0 && dist < this.WALL_RETRIEVAL_MIN_DISTANCE) {
                    bot._dbWallPickupState = 'SWIM_AWAY';
                    bot._dbWallPickupTimer = 0.0;
                }

                if (bot._dbWallPickupState === 'SWIM_AWAY') {
                    bot._dbWallPickupTimer = (bot._dbWallPickupTimer || 0) + dt;
                    let awayX = bot.x - ball.x;
                    let awayY = bot.y - ball.y;
                    const d = Math.sqrt(awayX * awayX + awayY * awayY);
                    if (d > 0.001) {
                        awayX /= d;
                        awayY /= d;
                    } else {
                        awayX = (arenaW * 0.5) - ball.x;
                        awayY = (arenaH * 0.5) - ball.y;
                        const dC = Math.sqrt(awayX * awayX + awayY * awayY);
                        if (dC > 0.001) {
                            awayX /= dC;
                            awayY /= dC;
                        } else {
                            awayX = 0;
                            awayY = -1;
                        }
                    }

                    const wallPush = 1.6;
                    if (ball.x < this.WALL_BALL_MARGIN) awayX += wallPush;
                    else if (ball.x > arenaW - this.WALL_BALL_MARGIN) awayX -= wallPush;
                    if (ball.y < this.WALL_BALL_MARGIN) awayY += wallPush;
                    else if (ball.y > arenaH - this.WALL_BALL_MARGIN) awayY -= wallPush;

                    if (isHomeLeft && bot.x > cx - 60) awayX -= 1.8;
                    else if (!isHomeLeft && bot.x < cx + 60) awayX += 1.8;

                    const awayAngle = Math.atan2(awayY, awayX);
                    bot.targetAngle = awayAngle;

                    if (ball.x < this.WALL_BALL_MARGIN && bot.vx < 0) bot.vx *= 0.5;
                    if (ball.x > arenaW - this.WALL_BALL_MARGIN && bot.vx > 0) bot.vx *= 0.5;
                    if (ball.y < this.WALL_BALL_MARGIN && bot.vy < 0) bot.vy *= 0.5;
                    if (ball.y > arenaH - this.WALL_BALL_MARGIN && bot.vy > 0) bot.vy *= 0.5;

                    bot.vx += Math.cos(awayAngle) * 380 * dt;
                    bot.vy += Math.sin(awayAngle) * 380 * dt;

                    const minWallPad = 95;
                    const isClearOfWall = (bot.x >= minWallPad && bot.x <= arenaW - minWallPad &&
                                           bot.y >= minWallPad && bot.y <= arenaH - minWallPad);

                    if ((dist >= this.WALL_RETRIEVAL_ADEQUATE_DIST && isClearOfWall) || bot._dbWallPickupTimer > 1.25) {
                        bot._dbWallPickupState = 'PRIME';
                        bot._dbWallPickupTimer = 0.0;
                    }
                    return;
                }

                if (bot._dbWallPickupState === 'PRIME') {
                    bot._dbWallPickupTimer = (bot._dbWallPickupTimer || 0) + dt;
                    const angleToBall = Math.atan2(ball.y - bot.y, ball.x - bot.x);
                    const hDiffSigned = this.normalizeAngle(bot.angle - angleToBall);
                    const headingDiff = Math.abs(hDiffSigned);

                    if (dist < this.WALL_RETRIEVAL_MIN_DISTANCE - 15 || (dist < 130 && headingDiff > 0.65 && bot._dbWallPickupTimer > 0.45)) {
                        bot._dbWallPickupState = 'SWIM_AWAY';
                        bot._dbWallPickupTimer = 0.0;
                        return;
                    }

                    // Oversteer gently on medium offsets to counter crab-slip turning lag cleanly
                    const lead = (headingDiff > 0.14 && headingDiff < 1.15) ? (-hDiffSigned * 0.45) : 0;
                    bot.targetAngle = this.normalizeAngle(angleToBall + lead);

                    const hasCharges = bot.isRobo
                        ? ((bot.fuel !== undefined ? bot.fuel : bot.chargeMeter * 33.3) > 5)
                        : (bot.chargeMeter >= 1.0 || bot.chargeMeter === undefined);

                    const primeAllowedDiff = Math.max(0.14, Math.min(0.22, 28 / Math.max(50, dist)));
                    const isAligned = (headingDiff < primeAllowedDiff) || (bot._dbWallPickupTimer > 0.85 && headingDiff < 0.20);

                    if (isAligned && dist >= 50) {
                        bot._dbWallPickupState = null;
                        bot._dbWallPickupTimer = 0.0;
                        // Only dash out of wall prime if still far away (and not in opening swim-only phase)
                        if (!bot._dbOpeningSwimOnly && dist >= this.PICKUP_DASH_MIN_DISTANCE && hasCharges && !bot.isDashing && bot.dashWindupTimer <= 0) {
                            bot.startBotDashWindup();
                        }
                        return;
                    }

                    if (bot._dbWallPickupTimer > 1.2) {
                        bot._dbWallPickupState = null;
                        bot._dbWallPickupTimer = 0.0;
                    }
                    return;
                }
            } else {
                bot._dbWallPickupState = null;
                bot._dbWallPickupTimer = 0.0;
            }

            // Lead slightly if loose ball has residual glide velocity
            const targetX = ball.x + (ball.vx || 0) * 0.12;
            const targetY = ball.y + (ball.vy || 0) * 0.12;
            const angleToBall = Math.atan2(targetY - bot.y, targetX - bot.x);
            const hDiffSigned = this.normalizeAngle(bot.angle - angleToBall);
            const headingDiff = Math.abs(hDiffSigned);

            const stepTurn = (bot._dbLastChaseAngle !== undefined) ? Math.abs(this.normalizeAngle(bot.angle - bot._dbLastChaseAngle)) : 0;
            bot._dbLastChaseAngle = bot.angle;
            bot._dbChaseTurnAccum = (bot._dbChaseTurnAccum || 0) + stepTurn;

            // Steer strictly with real narwhal turning & swim physics (no in-place braking).
            // If stuck orbiting inside the turning circle next to a ball, swim cleanly out until adequate runway is gained.
            if (bot._dbOrbitBreakTimer > 0) {
                bot._dbOrbitBreakElapsed = (bot._dbOrbitBreakElapsed || 0) + dt;
                bot._dbOrbitBreakTimer = Math.max(0, bot._dbOrbitBreakTimer - dt);
                const reqDist = bot._dbOrbitBreakTargetDist || 152;
                if (dist >= reqDist && bot._dbOrbitBreakElapsed >= 0.22) {
                    bot._dbOrbitBreakTimer = 0;
                    bot._dbOrbitBreakElapsed = 0;
                    bot._dbOrbitStuckTimer = 0;
                    bot._dbChaseTurnAccum = 0;
                } else {
                    const awaySign = (bot._dbOrbitBreakSign === -1) ? -1 : 1;
                    const baseOutAngle = angleToBall + awaySign * Math.PI * 0.68;
                    let ex = Math.cos(baseOutAngle);
                    let ey = Math.sin(baseOutAngle);
                    if (bot.x < 130) ex += 1.4;
                    else if (bot.x > arenaW - 130) ex -= 1.4;
                    if (bot.y < 130) ey += 1.4;
                    else if (bot.y > arenaH - 130) ey -= 1.4;
                    if (typeof isHomeLeft === 'boolean' && typeof cx === 'number') {
                        if (isHomeLeft && bot.x > cx - 100) ex -= 1.4;
                        else if (!isHomeLeft && bot.x < cx + 100) ex += 1.4;
                    }
                    bot.targetAngle = Math.atan2(ey, ex);
                    return;
                }
            }

            const hDiffPrev = (bot._dbPrevChaseHeadingDiff !== undefined) ? bot._dbPrevChaseHeadingDiff : headingDiff;
            bot._dbPrevChaseHeadingDiff = headingDiff;
            const headingShrinkRate = dt > 0.0001 ? ((hDiffPrev - headingDiff) / dt) : 0;

            const botSpd = Math.sqrt((bot.vx || 0) * (bot.vx || 0) + (bot.vy || 0) * (bot.vy || 0));
            const radialCloseVel = (bot.vx || 0) * Math.cos(angleToBall) + (bot.vy || 0) * Math.sin(angleToBall);
            const isMisaligned = (headingDiff > 0.42 && radialCloseVel < botSpd * 0.78);
            const isOrbitingClose = (dist < 125 && isMisaligned && headingShrinkRate < 1.25);
            const isExcessiveSpin = (dist < 210 && isMisaligned && bot._dbChaseTurnAccum > Math.PI * 1.45);

            if (!bot.isDashing && bot.dashWindupTimer <= 0 && (isOrbitingClose || isExcessiveSpin)) {
                bot._dbOrbitStuckTimer = (bot._dbOrbitStuckTimer || 0) + dt;
                if (isExcessiveSpin || bot._dbOrbitStuckTimer >= 0.55) {
                    bot._dbOrbitStuckTimer = 0;
                    bot._dbOrbitBreakElapsed = 0;
                    bot._dbOrbitBreakTimer = 0.85;
                    bot._dbOrbitBreakTargetDist = isExcessiveSpin ? 180 : 152;
                    bot._dbChaseTurnAccum = 0;
                    bot._dbPrevChaseHeadingDiff = undefined;
                    bot._dbOrbitBreakSign = (Math.abs(hDiffSigned) > 0.08)
                        ? (hDiffSigned > 0 ? 1 : -1)
                        : ((bot.angularVelocity || 0) >= 0 ? -1 : 1);
                    const baseOutAngle = angleToBall + bot._dbOrbitBreakSign * Math.PI * 0.68;
                    bot.targetAngle = this.normalizeAngle(baseOutAngle);
                    return;
                }
            } else {
                bot._dbOrbitStuckTimer = Math.max(0, (bot._dbOrbitStuckTimer || 0) - dt * 2.0);
            }

            // Proportional-slip oversteer at close/medium range so turning catches up before entering a limit cycle
            const leadAngle = (dist < 185 && headingDiff > 0.12 && headingDiff < 1.05) ? (-hDiffSigned * 0.48) : 0;
            bot.targetAngle = this.normalizeAngle(angleToBall + leadAngle);

            // Dash into far-away stray ball when aligned to reach it faster; during opening rush after the 1st dash, swim instead
            const allowedApproachDiff = Math.max(0.22, Math.min(0.35, 70 / Math.max(50, dist)));
            if (!bot._dbOpeningSwimOnly && dist >= this.PICKUP_DASH_MIN_DISTANCE && headingDiff < allowedApproachDiff) {
                const hasCharges = bot.isRobo
                    ? ((bot.fuel !== undefined ? bot.fuel : bot.chargeMeter * 33.3) > 5)
                    : (bot.chargeMeter >= 1.0 || bot.chargeMeter === undefined);

                // Skip dashing if lunging straight across the centerline deep into enemy court
                const projectedDashX = bot.x + Math.cos(angleToBall) * 200;
                const crossesCenterRisk = (typeof cx === 'number') && (isHomeLeft ? (projectedDashX > cx + 10) : (projectedDashX < cx - 10));

                if (!crossesCenterRisk && !bot.isDashing && bot.dashWindupTimer <= 0 && hasCharges) {
                    if (bot._dbOpeningDashPending) {
                        bot._dbOpeningDashPending = false;
                        bot._dbOpeningSwimOnly = true;
                    }
                    bot.startBotDashWindup();
                }
            }
        },

        /**
         * Pathfind an unobstructed shot trajectory toward the target using actual launch speed.
         * Zero-allocation via static _scratchTrajectory.
         *
         * @returns {Object} { aimAngle: number, isBlocked: boolean }
         */
        findClearShotTrajectory: function(bot, target, arenaW, arenaH, cx, isHomeLeft, optProjectileSpeed) {
            if (!target) {
                const targetX = isHomeLeft ? (cx + 400) : (cx - 400);
                const aimAngle = Math.atan2((arenaH / 2) - bot.y, targetX - bot.x);
                _scratchTrajectory.aimAngle = aimAngle;
                _scratchTrajectory.isBlocked = this.isShotTrajectoryBlocked(bot.x, bot.y, targetX, arenaH / 2, bot, arenaW, arenaH);
                return _scratchTrajectory;
            }

            const distToTarget = Math.sqrt((target.x - bot.x) * (target.x - bot.x) + (target.y - bot.y) * (target.y - bot.y));
            const ballSpeed = (typeof optProjectileSpeed === 'number' && optProjectileSpeed > 100) ? optProjectileSpeed : 1350;
            // Average flight velocity accounting for drag
            const effSpeed = Math.max(480, ballSpeed - 0.5 * this.BALL_DRAG_RATE * distToTarget * 0.45);
            const flightTime = Math.max(0.04, Math.min(1.15, distToTarget / effSpeed));
            const predX = Math.max(60, Math.min(arenaW - 60, target.x + (target.vx || 0) * flightTime * 0.88));
            const predY = Math.max(60, Math.min(arenaH - 60, target.y + (target.vy || 0) * flightTime * 0.88));

            const directAngle = Math.atan2(predY - bot.y, predX - bot.x);
            if (!this.isShotTrajectoryBlocked(bot.x, bot.y, predX, predY, bot, arenaW, arenaH)) {
                _scratchTrajectory.aimAngle = directAngle;
                _scratchTrajectory.isBlocked = false;
                return _scratchTrajectory;
            }

            const offsets = [0.09, -0.09, 0.16, -0.16, 0.24, -0.24];
            for (let i = 0; i < offsets.length; i++) {
                const testAngle = this.normalizeAngle(directAngle + offsets[i]);
                const testDestX = bot.x + Math.cos(testAngle) * distToTarget;
                const testDestY = bot.y + Math.sin(testAngle) * distToTarget;

                if (testDestX < 50 || testDestX > arenaW - 50 || testDestY < 50 || testDestY > arenaH - 50) {
                    continue;
                }

                if (!this.isShotTrajectoryBlocked(bot.x, bot.y, testDestX, testDestY, bot, arenaW, arenaH)) {
                    _scratchTrajectory.aimAngle = testAngle;
                    _scratchTrajectory.isBlocked = false;
                    return _scratchTrajectory;
                }
            }

            _scratchTrajectory.aimAngle = directAngle;
            _scratchTrajectory.isBlocked = true;
            return _scratchTrajectory;
        },

        /**
         * Verify if a proposed throw trajectory is blocked by court walls, obstacles, teammates, or stray balls.
         * Respects speedBall bypass (teammates and stationary neutral balls ignored when launching >= 1400 px/s).
         */
        /**
         * Steer an armed bot smoothly toward an unobstructed, well-angled firing position
         * relative to its current target (zero per-frame allocations).
         */
        steerTowardGoodShootingAngle: function(bot, target, dt, arenaW, arenaH, cx, isHomeLeft, assumeSpeedBall, flightRange) {
            if (!bot || !target) return false;
            const courtSpan = isHomeLeft ? cx : (arenaW - cx);
            const bufX = courtSpan * this.COURT_BUFFER_RATIO;
            const bufY = arenaH * this.COURT_BUFFER_RATIO;
            const minPlayX = isHomeLeft ? bufX : (cx + bufX);
            const maxPlayX = isHomeLeft ? (cx - bufX) : (arenaW - bufX);
            const minPlayY = bufY;
            const maxPlayY = arenaH - bufY;

            const curDist = Math.sqrt((target.x - bot.x) * (target.x - bot.x) + (target.y - bot.y) * (target.y - bot.y));
            const maxEffRange = (typeof flightRange === 'number' && flightRange > 200) ? flightRange * 0.88 : 900;
            const idealForwardX = isHomeLeft ? (cx - bufX * 1.45) : (cx + bufX * 1.45);
            const stepForward = (curDist > maxEffRange) ? 0.35 : 0.0;
            const baseCandX = Math.max(minPlayX, Math.min(maxPlayX, bot.x + (idealForwardX - bot.x) * stepForward));

            const curBlocked = this.isShotTrajectoryBlocked(bot.x, bot.y, target.x, target.y, bot, arenaW, arenaH, assumeSpeedBall);
            const entitiesList = (typeof entities !== 'undefined') ? entities : [];
            const myTeam = bot.jerseyTeam || bot.team || 0;

            let bestX = bot.x;
            let bestY = bot.y;
            let bestScore = -Infinity;
            let currentScore = 0;

            for (let k = 0; k < _lateralOffsets.length; k++) {
                const candX = (k === 0 && !curBlocked && curDist <= maxEffRange) ? Math.max(minPlayX, Math.min(maxPlayX, bot.x)) : baseCandX;
                const candY = Math.max(minPlayY, Math.min(maxPlayY, bot.y + _lateralOffsets[k]));
                const dTarget = Math.sqrt((target.x - candX) * (target.x - candX) + (target.y - candY) * (target.y - candY));

                const blocked = this.isShotTrajectoryBlocked(candX, candY, target.x, target.y, bot, arenaW, arenaH, assumeSpeedBall);
                const blockedAsSpeed = blocked ? this.isShotTrajectoryBlocked(candX, candY, target.x, target.y, bot, arenaW, arenaH, true) : false;

                let score = 0;
                if (!blocked) score += 1200;
                else if (!blockedAsSpeed) score += 350;
                else score -= 1200;

                // Favor cleaner cross-court firing angle (not jammed steeply against top/bottom walls)
                const shotAng = Math.atan2(target.y - candY, target.x - candX);
                score += 220 * (1.0 - Math.abs(Math.sin(shotAng)));

                // Favor comfortable effective range
                if (dTarget <= maxEffRange) score += 260;
                else score -= (dTarget - maxEffRange) * 0.8;

                // Penalize spots crowded by teammates
                for (let e = 0; e < entitiesList.length; e++) {
                    const ally = entitiesList[e];
                    if (!ally || ally === bot || ally.isDead) continue;
                    if ((ally.jerseyTeam || ally.team || 0) !== myTeam) continue;
                    const ad = Math.sqrt((candX - ally.x) * (candX - ally.x) + (candY - ally.y) * (candY - ally.y));
                    if (ad < 150) score -= (150 - ad) * 1.8;
                }

                // Small travel cost so bot holds a steady lane once already well-angled
                const moveDist = Math.sqrt((candX - bot.x) * (candX - bot.x) + (candY - bot.y) * (candY - bot.y));
                score -= moveDist * 0.45;

                if (k === 0) currentScore = score;
                if (score > bestScore) {
                    bestScore = score;
                    bestX = candX;
                    bestY = candY;
                }
            }

            const dx = bestX - bot.x;
            const dy = bestY - bot.y;
            const dMove = Math.sqrt(dx * dx + dy * dy);
            if (dMove > 18 && (curBlocked || bestScore > currentScore + 75)) {
                const thrust = 260 * dt;
                bot.vx += (dx / dMove) * thrust;
                bot.vy += (dy / dMove) * thrust;
                return true;
            }
            return false;
        },

        isShotTrajectoryBlocked: function(fromX, fromY, toX, toY, shooterBot, arenaW, arenaH, optAssumeSpeedBall) {
            const w = (typeof arenaW === 'number') ? arenaW : (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 2090));
            const h = (typeof arenaH === 'number') ? arenaH : (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 1188));

            const dx = toX - fromX;
            const dy = toY - fromY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < 10) return false;

            const ux = dx / dist;
            const uy = dy / dist;

            // 1. WALL COLLISION CHECK (keep margin >= ball radius + 27px so shots never clip arena walls)
            const distToWall = _getRayWallDistance(fromX, fromY, ux, uy, 48, w, h);
            if (distToWall < dist - 15 || distToWall < 95) {
                return true;
            }

            // 1b. SOLID OBSTACLES CHECK (if any boulders exist in mode)
            if (typeof obstacles !== 'undefined' && obstacles && obstacles.length > 0) {
                for (let o = 0; o < obstacles.length; o++) {
                    const obs = obstacles[o];
                    if (!obs) continue;
                    const ox = obs.x - fromX;
                    const oy = obs.y - fromY;
                    const proj = ox * ux + oy * uy;
                    if (proj > 0 && proj < dist - 10) {
                        const oRad = (obs.radius || 50) + 21;
                        if (Math.abs(ox * uy - oy * ux) < oRad) return true;
                    }
                }
            }

            let willBeSpeedBall = false;
            if (typeof optAssumeSpeedBall === 'boolean') {
                willBeSpeedBall = optAssumeSpeedBall;
            } else if (shooterBot && shooterBot.heldDodgeball) {
                const held = shooterBot.heldDodgeball;
                const telem = this.getEffectiveChargeTelemetry(held);
                willBeSpeedBall = Boolean(held.isSpeedBall || held.speedBall || telem.isSpeedBall || (typeof shooterBot.getDodgeballLaunchSpeed === 'function' && shooterBot.getDodgeballLaunchSpeed() >= 1400));
            }

            // 2. TEAMMATE COLLISION CHECK (bypassed when launched as speedBall)
            if (!willBeSpeedBall) {
                const entitiesList = (typeof entities !== 'undefined') ? entities : [];
                const myTeam = shooterBot ? (shooterBot.jerseyTeam || shooterBot.team) : 0;
                const teammateClearanceSq = 46 * 46;

                for (let i = 0; i < entitiesList.length; i++) {
                    const other = entitiesList[i];
                    if (!other || other === shooterBot || other.isDead) continue;
                    const otherTeam = other.jerseyTeam || other.team;
                    if (otherTeam !== myTeam || myTeam === 0) continue;

                    const ox = other.x - fromX;
                    const oy = other.y - fromY;
                    const t = (ox * dx + oy * dy) / (dist * dist);
                    if (t > 0.04 && t < 0.98) {
                        const px = fromX + t * dx;
                        const py = fromY + t * dy;
                        const perpDistSq = (other.x - px) * (other.x - px) + (other.y - py) * (other.y - py);
                        if (perpDistSq < teammateClearanceSq) {
                            return true;
                        }
                    }
                }
            }

            // 3. STRAY BALLS COLLISION CHECK (stationary neutral balls bypassed when speedBall)
            const ballList = (typeof dodgeballs !== 'undefined') ? dodgeballs : [];
            const strayBallClearanceSq = 32 * 32;

            for (let i = 0; i < ballList.length; i++) {
                const b = ballList[i];
                if (!b || b.isDead || b.state === 'CARRIED') continue;
                if (shooterBot && b === shooterBot.heldDodgeball) continue;

                if (willBeSpeedBall) {
                    const isStationary = Boolean(b.isStationary || b.stationary || (Math.sqrt((b.vx || 0) * (b.vx || 0) + (b.vy || 0) * (b.vy || 0)) <= (typeof DODGEBALL_STATIONARY_SPEED_THRESHOLD !== 'undefined' ? DODGEBALL_STATIONARY_SPEED_THRESHOLD : 40)));
                    if (isStationary) {
                        continue;
                    }
                }

                const bx = b.x - fromX;
                const by = b.y - fromY;
                const t = (bx * dx + by * dy) / (dist * dist);
                if (t > 0.05 && t < 0.95) {
                    const px = fromX + t * dx;
                    const py = fromY + t * dy;
                    const perpDistSq = (b.x - px) * (b.x - px) + (b.y - py) * (b.y - py);
                    if (perpDistSq < strayBallClearanceSq) {
                        return true;
                    }
                }
            }

            return false;
        }
        });
    }
    if (typeof module === 'object' && module.exports) module.exports = attach;
    else if (root.AIDodgeball) attach(root.AIDodgeball);
    else root._attachAIDodgeballOffense = attach;
}(typeof self !== 'undefined' ? self : this));
