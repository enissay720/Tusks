// ============================================================================
// AI DODGEBALL MODULE (js/ai/aiDodgeball.js)
// Specialized Tactical AI for Dodgeball Matches
// 
// Architecture & Capabilities:
// 1. Threat Analysis: Evaluates incoming FIRED balls, detects collision corridors,
//    distinguishes RED uncatchable power shots (requiring immediate evasive dash)
//    from GREEN/YELLOW shots (attempting tusk-tip interception catch or deflection).
// 2. Offense & Spin-Charging: Executes hybrid spin-charging (rapid pivot for Yellow snap-shots,
//    tight spiral vortex for Red power cannon), applies 1st-order predictive lead aiming,
//    and triggers dash release when aligned.
// 3. Ball Retrieval: Coordinates team ball claiming, pursues loose/neutral balls,
//    dashes when a stray ball is far away to reach it faster, and swims casually when close.
// 4. Soft Boundary & Court Zoning: Respects team territory across centerline (x = 1100),
//    allows soft crossing (~120px) to contest loose balls, applies teammate separation,
//    and distributes into tactical vertical lanes.
// ============================================================================

(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.AIDodgeball = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {

    // Pre-allocated static scratch objects for zero-allocation hot loops (AGENTS.md standard)
    const _scratchTelem = {
        charge: 0,
        tier: 'GREEN',
        projectedSpeed: 920,
        isSpeedBall: false,
        flightRange: 462.5,
        dashStrength: 0
    };

    const AIDodgeball = {
        // Tuning Constants
        SOFT_CENTERLINE_CROSS_MARGIN: 0,   // Strict centerline: never target loose balls on enemy side
        PICKUP_DASH_MIN_DISTANCE: 280,     // Distance >= threshold triggers sprint dash; closer balls are casually swum to
        WALL_BALL_MARGIN: 95,              // Margin within outer arena boundary considered "next to the walls"
        WALL_RETRIEVAL_MIN_DISTANCE: 70,   // Min distance where whale is jammed on top of ball/wall
        WALL_RETRIEVAL_ADEQUATE_DIST: 160, // Adequate reposition distance to prime and dash
        OPTIMAL_SHOOTING_LINE_OFFSET: 140, // 1 whale length (~140px) from centerline
        COURT_BUFFER_RATIO: 0.15,          // 15% exclusion buffer from back of court and midline
        CATCH_MAX_HEADING_DIFF: 1.10,      // Max heading diff (~63 deg) to attempt tusk-tip catch
        AIM_ALIGN_THRESHOLD: 0.38,         // Heading alignment tolerance to fire (radians)
        TEAMMATE_SEPARATION_DIST: 220,     // Desired buffer between friendly whales to slowly avoid clumping
        BALL_DRAG_RATE: 1.11245,           // Effective continuous drag k for 0.98163^(60*dt)
        BALL_GROUND_TOUCH_SPEED: 405.5,    // Speed below which fired ball drops to elev <= 0.15 & turns neutral

        /**
         * Calculate probability of initiating an evasive dodge in time based on incoming ball speed.
         * Faster balls give whales less reaction time, yielding lower dodge probability.
         *
         * @param {number} ballSpeed - Velocity magnitude of incoming ball (px/s).
         * @returns {number} Probability between 0.95 (slowest ~400 px/s) and 0.42 (fastest >= 2400 px/s).
         */
        getDodgeChanceForSpeed: function(ballSpeed) {
            const minSpd = 400;
            const maxSpd = 2400;
            const spd = (typeof ballSpeed === 'number' && !isNaN(ballSpeed)) ? ballSpeed : minSpd;
            const clamped = Math.max(minSpd, Math.min(maxSpd, spd));
            const t = (clamped - minSpd) / (maxSpd - minSpd);
            return 0.95 - 0.53 * t;
        },

        /**
         * Zero-allocation ballistic telemetry for a carried ball (or hypothetical spinCharge).
         * Mirrors computeDodgeballChargeTelemetry() and Dodgeball.prototype.launch().
         */
        getEffectiveChargeTelemetry: function(ball, optChargeOverride) {
            const raw = (typeof optChargeOverride === 'number')
                ? optChargeOverride
                : (ball ? (ball.spinCharge || 0) : 0);
            const charge = Math.max(0, Math.min(1.0, raw));
            let tier = 'GREEN';
            let projectedSpeed = 920;
            let dashStrength = 0;

            if (charge <= 0.50) {
                tier = 'GREEN';
                projectedSpeed = 920;
                dashStrength = (charge / 0.50) * 0.25;
            } else if (charge <= 0.80) {
                const ratio = (charge - 0.50) / 0.30;
                tier = 'YELLOW';
                projectedSpeed = (920 + ratio * (1500 - 920)) * 1.10;
                dashStrength = 0.25 + ratio * 0.25;
            } else {
                const ratio = (charge - 0.80) / 0.20;
                tier = 'RED';
                projectedSpeed = (1500 + ratio * (2280 - 1500)) * 1.10;
                dashStrength = 0.50 + ratio * 0.25;
            }

            const speedThreshold = (typeof DODGEBALL_SPEEDBALL_THRESHOLD !== 'undefined') ? DODGEBALL_SPEEDBALL_THRESHOLD : 1400;
            const isSpeedBall = (projectedSpeed >= speedThreshold);
            const flightRange = Math.max(0, (projectedSpeed - this.BALL_GROUND_TOUCH_SPEED) / this.BALL_DRAG_RATE);

            _scratchTelem.charge = charge;
            _scratchTelem.tier = tier;
            _scratchTelem.projectedSpeed = projectedSpeed;
            _scratchTelem.isSpeedBall = isSpeedBall;
            _scratchTelem.flightRange = flightRange;
            _scratchTelem.dashStrength = dashStrength;
            return _scratchTelem;
        },

        /**
         * Deterministic reticle rock angle offset in radians for the current shot.
         * Matches Dodgeball.prototype.getAimRockAngle without invoking Math.random fallback.
         */
        getDeterministicRockAngle: function(ball, optCharge) {
            if (!ball) return 0.0;
            if (ball._rockAngleOverride !== undefined) return ball._rockAngleOverride;
            const charge = (typeof optCharge === 'number')
                ? Math.max(0, Math.min(1.0, optCharge))
                : Math.max(0, Math.min(1.0, ball.spinCharge || 0));
            if (charge <= 0.50) return 0.0;
            const isRed = (charge > 0.80);
            const maxPenalty = isRed
                ? ((typeof DODGEBALL_RED_ACCURACY_PENALTY !== 'undefined') ? DODGEBALL_RED_ACCURACY_PENALTY : 0.08)
                : ((typeof DODGEBALL_YELLOW_ACCURACY_PENALTY !== 'undefined') ? DODGEBALL_YELLOW_ACCURACY_PENALTY : 0.05);
            if (ball.reticleRockPhase !== undefined && (ball.reticleRockPhase !== 0.0 || (ball.reticleRockElapsed !== undefined && ball.reticleRockElapsed > 0))) {
                return maxPenalty * Math.sin(ball.reticleRockPhase);
            }
            return 0.0;
        },

        /**
         * Remaining airborne travel distance before a fired dodgeball slows to ground touchdown (elev <= 0.15)
         * and automatically reverts to NEUTRAL.
         */
        getBallRemainingRange: function(ball, speed) {
            if (!ball || (ball.hasTouchedGround && ball.state !== 'FIRED')) return 0;
            const spd = (typeof speed === 'number') ? speed : Math.hypot(ball.vx || 0, ball.vy || 0);
            if (spd <= this.BALL_GROUND_TOUCH_SPEED) return 0;
            return (spd - this.BALL_GROUND_TOUCH_SPEED) / this.BALL_DRAG_RATE;
        },

        /**
         * Count currently eliminated teammates waiting in the reinstatement LIFO stack.
         */
        getEliminatedAllyCount: function(team) {
            if (team === 1 && typeof dodgeballEliminatedTeam1 !== 'undefined' && dodgeballEliminatedTeam1) {
                return dodgeballEliminatedTeam1.length;
            }
            if (team === 2 && typeof dodgeballEliminatedTeam2 !== 'undefined' && dodgeballEliminatedTeam2) {
                return dodgeballEliminatedTeam2.length;
            }
            return 0;
        },

        /**
         * Check if a dodgeball is resting or moving close to the outer arena perimeter walls.
         */
        isBallNearWall: function(ball, arenaW, arenaH, margin) {
            if (!ball) return false;
            const m = (typeof margin === 'number') ? margin : this.WALL_BALL_MARGIN;
            return (ball.x < m || ball.x > arenaW - m || ball.y < m || ball.y > arenaH - m);
        },

        /**
         * Main per-frame AI update for a dodgeball bot.
         *
         * @param {Object} bot - The narwhal bot instance.
         * @param {number} dt - Frame delta time in seconds.
         */
        updateBot: function(bot, dt) {
            if (!bot || bot.isDead || bot.isNoAI || bot.disorientTimer > 0) return;

            // While pre-round countdown is active, freeze bots in starting positions
            if (typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer > 0) {
                bot.vx = 0;
                bot.vy = 0;
                bot.isDashing = false;
                bot.dashWindupTimer = 0;
                return;
            }

            const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 2090));
            const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 1188));
            const cx = arenaW / 2;

            const leftTeam = (typeof dodgeballLeftTeam !== 'undefined') ? dodgeballLeftTeam : 1;
            const myTeam = bot.team || bot.jerseyTeam || 1;
            const isHomeLeft = (myTeam === leftTeam);

            bot._dbOpeningPhaseTimer = (bot._dbOpeningPhaseTimer || 0) + dt;
            if (bot.heldDodgeball) {
                bot._dbHasTouchedBallThisRound = true;
                bot._dbOpeningDashPending = false;
                bot._dbOpeningSwimOnly = false;
            } else if (bot._dbOpeningSwimOnly && (bot._dbHasTouchedBallThisRound || bot._dbOpeningPhaseTimer >= 3.5)) {
                bot._dbOpeningSwimOnly = false;
            }

            // 1. HIGHEST PRIORITY: Incoming Airborne Projectile Defense (Evade, Deflect, or Tusk-Tip Catch)
            const threat = this.evaluateIncomingProjectiles(bot);
            if (threat) {
                bot._dbRetrievalTarget = null;
                bot.eyeTarget = threat.ball;
                bot.aiTarget = null;
                const isSpeed = Boolean(threat.ball.isSpeedBall || threat.ball.speedBall);
                if (isSpeed || threat.hasSecondarySpeedThreat) {
                    // Speedballs cannot be caught and daze/disarm on tusk hit -> EVADE!
                    this.executeEvasiveDodge(bot, threat.ball, dt, arenaW, arenaH, cx, isHomeLeft, threat);
                    this.applyTeammateAvoidance(bot, dt);
                    return;
                } else if (!bot.heldDodgeball && this.canAttemptCatch(bot, threat)) {
                    // Catchable GREEN / YELLOW tier: Tusk-tip interception counter-kills thrower & reinstates ally
                    this.executeTuskCatch(bot, threat.ball, dt);
                    return;
                } else if (bot.heldDodgeball) {
                    // Holding a ball: facing head-on deflects non-speedball harmlessly at 90%; otherwise evade
                    if (threat.headingDiff < 0.60) {
                        bot.targetAngle = threat.angleToBall;
                        return;
                    } else {
                        this.executeEvasiveDodge(bot, threat.ball, dt, arenaW, arenaH, cx, isHomeLeft, threat);
                        this.applyTeammateAvoidance(bot, dt);
                        return;
                    }
                } else {
                    // Cannot align tusk tip safely -> EVADE
                    this.executeEvasiveDodge(bot, threat.ball, dt, arenaW, arenaH, cx, isHomeLeft, threat);
                    this.applyTeammateAvoidance(bot, dt);
                    return;
                }
            } else {
                bot._dbThreatBall = null;
                bot._dbWillInitiateDodge = false;
                bot._dbDodgeReactTimer = 0;
            }

            // 2. OFFENSE: Bot is currently holding a dodgeball
            if (bot.heldDodgeball) {
                bot._dbWallPickupState = null;
                bot._dbWallPickupTimer = 0;
                bot._dbRetrievalTarget = null;

                // While carrying/charging, remain alert to close aimed enemies preparing a Speedball at us
                const armedAimThreat = this.detectIncomingEnemyAimThreat(bot, dt, arenaW, arenaH, cx, isHomeLeft);
                if (armedAimThreat && armedAimThreat.isUrgent && armedAimThreat.distance < 480) {
                    // Tactical charge cancel (0.2s drain back to held state) + lateral strafe away from enemy firing line
                    const perpX = -Math.sin(armedAimThreat.aimAngle) * armedAimThreat.sideSign;
                    const perpY = Math.cos(armedAimThreat.aimAngle) * armedAimThreat.sideSign;
                    const cBall = bot.heldDodgeball;
                    if (cBall && ((cBall.spinCharge || 0) > 0.05 || cBall.isChargingHeld) && !cBall.isCancelDecaying) {
                        bot._dbCancelCharge = true;
                        bot._dbHoldCharge = false;
                        bot._dbOffenseState = 'CHARGE';
                        bot._dbChargeTimer = 0.0;
                    }
                    const pAlignDot = (typeof MovementSystem !== 'undefined' && MovementSystem && typeof MovementSystem.computeAlignmentDot === 'function')
                        ? MovementSystem.computeAlignmentDot(perpX, perpY, bot.angle || 0)
                        : (perpX * Math.cos(bot.angle || 0) + perpY * Math.sin(bot.angle || 0));
                    bot._advMoveActive = true;
                    bot._advMoveX = perpX;
                    bot._advMoveY = perpY;
                    bot._advMoveMag = 1.0;
                    bot._advMoveAngle = Math.atan2(perpY, perpX);
                    bot._advAlignDot = pAlignDot;
                    bot._advSwimAlignMulti = (typeof MovementSystem !== 'undefined' && MovementSystem && typeof MovementSystem.getSwimSpeedMultiplier === 'function')
                        ? MovementSystem.getSwimSpeedMultiplier(pAlignDot)
                        : 0.72;
                    bot._advIsStrafing = (Math.abs(pAlignDot) <= 0.65);
                    bot.vx += perpX * 260 * dt;
                    bot.vy += perpY * 260 * dt;
                }

                this.updateOffense(bot, dt, arenaW, arenaH, cx, isHomeLeft);
                this.applyTeammateAvoidance(bot, dt);
                return;
            } else {
                bot._dbOffenseState = null;
                bot._dbHoldCharge = false;
                bot._dbCancelCharge = false;
                bot._dbBlockedChargeTimer = 0.0;
                bot._dbRetreatingFromCenterline = false;
            }

            // 2b. VICINITY CATCH: Unarmed bot goes after balls slow enough to be caught in its vicinity
            const vicinityCatch = (typeof this.findVicinityCatchableBall === 'function')
                ? this.findVicinityCatchableBall(bot, arenaW, arenaH, cx, isHomeLeft)
                : null;
            if (vicinityCatch) {
                bot._dbRetrievalTarget = vicinityCatch;
                bot.eyeTarget = vicinityCatch;
                bot.aiTarget = null;
                if (typeof this.executeVicinityBallIntercept === 'function') {
                    this.executeVicinityBallIntercept(bot, vicinityCatch, dt, cx, isHomeLeft);
                }
                this.applyTeammateAvoidance(bot, dt);
                return;
            }

            // 3. THREAT ANTICIPATION: Unarmed bot weaving side-to-side out of aimed enemy corridor
            const aimThreat = this.detectIncomingEnemyAimThreat(bot, dt, arenaW, arenaH, cx, isHomeLeft);
            if (aimThreat) {
                bot._dbRetrievalTarget = null;
                bot.eyeTarget = aimThreat.enemy;
                bot.aiTarget = null;
                this.executeAvoidanceFromEnemyAim(bot, aimThreat, dt, arenaW, arenaH, cx, isHomeLeft);
                this.applyTeammateAvoidance(bot, dt);
                return;
            }

            // 3b. ARMED FACING ENEMY: Slowly weave side-to-side away from an enemy holding a ball and facing our direction
            const armedFacing = (typeof this.detectArmedFacingEnemy === 'function')
                ? this.detectArmedFacingEnemy(bot, 1150)
                : null;

            // 4. BALL RETRIEVAL: Unarmed bot pursuing best unclaimed home-side neutral/loose ball
            const targetBall = this.findBestRetrievalBall(bot, cx, isHomeLeft);
            if (targetBall) {
                bot._dbRetrievalTarget = targetBall;
                bot.eyeTarget = targetBall;
                bot.aiTarget = null;
                this.executeBallRetrieval(bot, targetBall, dt, cx, isHomeLeft);
                if (armedFacing && typeof this.applySlowRetreatFromArmedEnemy === 'function') {
                    this.applySlowRetreatFromArmedEnemy(bot, armedFacing, dt, arenaW, arenaH, cx, isHomeLeft, 0.38);
                }
                this.applyTeammateAvoidance(bot, dt);
                return;
            } else {
                bot._dbWallPickupState = null;
                bot._dbWallPickupTimer = 0;
                bot._dbRetrievalTarget = null;
                bot._dbOrbitBreakTimer = 0;
                bot._dbOrbitBreakElapsed = 0;
                bot._dbOrbitStuckTimer = 0;
                bot._dbChaseTurnAccum = 0;
                bot._dbPrevChaseHeadingDiff = undefined;
            }

            // Opening round start: if a teammate already claimed all midline balls, still dash once toward the midline
            if (bot._dbOpeningDashPending && !bot.isDashing && bot.dashWindupTimer <= 0) {
                const midAngle = isHomeLeft ? 0 : Math.PI;
                bot.targetAngle = midAngle;
                bot.eyeTarget = this.selectBestOffensiveTarget(bot);
                bot.aiTarget = null;
                const distToMid = Math.abs(cx - bot.x);
                if (distToMid > 240 && typeof bot.startBotDashWindup === 'function') {
                    bot.startBotDashWindup();
                }
                bot._dbOpeningDashPending = false;
                bot._dbOpeningSwimOnly = true;
                this.applyTeammateAvoidance(bot, dt);
                return;
            }

            if (armedFacing && typeof this.applySlowRetreatFromArmedEnemy === 'function') {
                bot.eyeTarget = armedFacing.enemy;
                bot.aiTarget = null;
                this.applySlowRetreatFromArmedEnemy(bot, armedFacing, dt, arenaW, arenaH, cx, isHomeLeft, 1.0);
                this.applyTeammateAvoidance(bot, dt);
                return;
            }

            // 5. DEFAULT: Court Zoning, Vertical Lane Spacing, and Ready Stance
            bot.eyeTarget = this.selectBestOffensiveTarget(bot);
            bot.aiTarget = null;
            this.updateCourtZoning(bot, dt, arenaW, arenaH, cx, isHomeLeft);
            this.applyTeammateAvoidance(bot, dt);
        },

        /**
         * Scan for incoming fired balls on a collision course with this bot.
         * Zero allocations; evaluates closest point of approach and time to impact.
         */
        updateCourtZoning: function(bot, dt, arenaW, arenaH, cx, isHomeLeft) {
            // Anchor depth deep on home side (at least ~450px from centerline)
            const baseAnchorX = isHomeLeft ? (cx - 450) : (cx + 450);

            // Vertical lane based on jersey number (1 to 6)
            const jNum = bot.jerseyNumber || 1;
            const laneStep = (arenaH - 360) / 6;
            const targetAnchorY = 180 + ((jNum - 0.5) % 6) * laneStep;

            // Separation repulsion from nearby friendly bots
            let sepX = 0;
            let sepY = 0;
            const list = (typeof entities !== 'undefined') ? entities : [];
            for (let i = 0; i < list.length; i++) {
                const other = list[i];
                if (!other || other === bot || other.isDead || other.team !== bot.team) continue;
                const odx = bot.x - other.x;
                const ody = bot.y - other.y;
                const od = Math.hypot(odx, ody);
                if (od > 0 && od < this.TEAMMATE_SEPARATION_DIST) {
                    const force = (this.TEAMMATE_SEPARATION_DIST - od) / this.TEAMMATE_SEPARATION_DIST;
                    sepX += (odx / od) * force * 160;
                    sepY += (ody / od) * force * 160;
                }
            }

            const desiredX = baseAnchorX + sepX;
            const desiredY = targetAnchorY + sepY;

            // Face forward across the court toward the opposing side
            const homeFacingAngle = isHomeLeft ? 0 : Math.PI;

            // If distant from anchor, steer towards anchor point; otherwise face opponent side
            const distToAnchor = Math.hypot(desiredX - bot.x, desiredY - bot.y);
            if (distToAnchor > 140) {
                bot.targetAngle = Math.atan2(desiredY - bot.y, desiredX - bot.x);
            } else {
                bot.targetAngle = homeFacingAngle;
            }

            this.applySoftBoundaryConstrain(bot, cx, isHomeLeft, dt, arenaW, arenaH);
        },

        /**
         * Keep bot constrained within its team court half and out of the 15% outer rim of the arena
         * (aka the back of the court on each side, as well as the outer arena rims).
         */
        applySoftBoundaryConstrain: function(bot, cx, isHomeLeft, dt, arenaW, arenaH) {
            const w = (typeof arenaW === 'number') ? arenaW : (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 2090));
            const h = (typeof arenaH === 'number') ? arenaH : (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 1188));
            const center = (typeof cx === 'number') ? cx : (w / 2);
            const courtSpan = isHomeLeft ? center : (w - center);
            const buffer = courtSpan * this.COURT_BUFFER_RATIO; // 165px

            // 1. STRONG AVOIDANCE TO ENEMY TERRITORY:
            if (isHomeLeft) {
                if (bot.x > center) {
                    // Crossed into enemy territory: emergency retreat!
                    bot.targetAngle = Math.PI;
                    if (bot.vx > 0) bot.vx *= 0.5;
                    bot.vx -= 450 * dt;
                } else if (bot.x > center - 160) {
                    // Proactive repulsion: steer away from enemy side
                    const proximity = (bot.x - (center - 160)) / 160;
                    const avoidAngle = (bot.y < h / 2) ? (Math.PI * 0.82) : (-Math.PI * 0.82);
                    bot.targetAngle = this.normalizeAngle(this.lerpAngle(bot.targetAngle, avoidAngle, proximity * 0.85));
                    bot.vx -= 280 * proximity * dt;
                }
            } else {
                if (bot.x < center) {
                    // Crossed into enemy territory: emergency retreat!
                    bot.targetAngle = 0;
                    if (bot.vx < 0) bot.vx *= 0.5;
                    bot.vx += 450 * dt;
                } else if (bot.x < center + 160) {
                    // Proactive repulsion: steer away from enemy side
                    const proximity = ((center + 160) - bot.x) / 160;
                    const avoidAngle = (bot.y < h / 2) ? (Math.PI * 0.18) : (-Math.PI * 0.18);
                    bot.targetAngle = this.normalizeAngle(this.lerpAngle(bot.targetAngle, avoidAngle, proximity * 0.85));
                    bot.vx += 280 * proximity * dt;
                }
            }

            // 2. AVOIDANCE TO 15% OUTER RIM (aka the back of the court on each side)
            if (isHomeLeft) {
                if (bot.x < buffer) {
                    // Inside the 15% outer rim / back of the court: steer forward into court & strong propulsion
                    const depth = buffer - bot.x;
                    bot.targetAngle = this.lerpAngle(bot.targetAngle, 0, Math.min(1.0, 0.70 + (depth / buffer) * 0.30));
                    if (bot.vx < 0) bot.vx *= 0.5;
                    bot.vx += (360 + Math.min(320, depth * 2.0)) * dt;
                } else if (bot.x < buffer + 80) {
                    // Proactive repulsion near the outer rim buffer
                    const proximity = ((buffer + 80) - bot.x) / 80;
                    const avoidAngle = (bot.y < h / 2) ? (Math.PI * 0.15) : (-Math.PI * 0.15);
                    bot.targetAngle = this.normalizeAngle(this.lerpAngle(bot.targetAngle, avoidAngle, proximity * 0.70));
                    bot.vx += 240 * proximity * dt;
                }
            } else {
                if (bot.x > w - buffer) {
                    // Inside the 15% outer rim / back of the court: steer forward into court & strong propulsion
                    const depth = bot.x - (w - buffer);
                    bot.targetAngle = this.lerpAngle(bot.targetAngle, Math.PI, Math.min(1.0, 0.70 + (depth / buffer) * 0.30));
                    if (bot.vx > 0) bot.vx *= 0.5;
                    bot.vx -= (360 + Math.min(320, depth * 2.0)) * dt;
                } else if (bot.x > w - buffer - 80) {
                    // Proactive repulsion near the outer rim buffer
                    const proximity = (bot.x - (w - buffer - 80)) / 80;
                    const avoidAngle = (bot.y < h / 2) ? (Math.PI * 0.85) : (-Math.PI * 0.85);
                    bot.targetAngle = this.normalizeAngle(this.lerpAngle(bot.targetAngle, avoidAngle, proximity * 0.70));
                    bot.vx -= 240 * proximity * dt;
                }
            }

            // 3. OUTER ARENA RIM IN Y (15% outer rim top and bottom of arena)
            const rimH = h * this.COURT_BUFFER_RATIO; // 198px
            if (bot.y < rimH) {
                const depthY = rimH - bot.y;
                bot.targetAngle = this.lerpAngle(bot.targetAngle, Math.PI / 2, Math.min(1.0, 0.70 + (depthY / rimH) * 0.30));
                if (bot.vy < 0) bot.vy *= 0.5;
                bot.vy += (300 + Math.min(250, depthY * 2.0)) * dt;
            } else if (bot.y < rimH + 60) {
                const proximityY = ((rimH + 60) - bot.y) / 60;
                bot.vy += 180 * proximityY * dt;
            } else if (bot.y > h - rimH) {
                const depthY = bot.y - (h - rimH);
                bot.targetAngle = this.lerpAngle(bot.targetAngle, -Math.PI / 2, Math.min(1.0, 0.70 + (depthY / rimH) * 0.30));
                if (bot.vy > 0) bot.vy *= 0.5;
                bot.vy -= (300 + Math.min(250, depthY * 2.0)) * dt;
            } else if (bot.y > h - rimH - 60) {
                const proximityY = (bot.y - (h - rimH - 60)) / 60;
                bot.vy -= 180 * proximityY * dt;
            }
        },

        /**
         * Check if a position is within the preferred shooting zone:
         * "anywhere thats not within 15% of the back of the court or the midline"
         * 
         * @param {number} x - X coordinate to test
         * @param {number} cx - Arena centerline X coordinate
         * @param {number} arenaW - Total arena width
         * @param {boolean} isHomeLeft - True if bot's home half is on the left
         * @returns {boolean} True if within preferred shooting zone
         */
        isInPreferredShootingZone: function(x, cx, arenaW, isHomeLeft) {
            const courtSpan = isHomeLeft ? cx : (arenaW - cx);
            const buffer = courtSpan * this.COURT_BUFFER_RATIO;
            if (isHomeLeft) {
                return (x >= buffer && x <= (cx - buffer));
            } else {
                return (x >= (cx + buffer) && x <= (arenaW - buffer));
            }
        },

        /**
         * Check if a position X is within the 15% back of the court on the team's side:
         * "the 15% outer rim of the arena (aka the back of the court on each side)"
         */
        isInBackOfCourt: function(x, arenaW, isHomeLeft) {
            const w = (typeof arenaW === 'number') ? arenaW : (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : 2090);
            const cx = w / 2;
            const courtSpan = isHomeLeft ? cx : (w - cx);
            const buffer = courtSpan * this.COURT_BUFFER_RATIO;
            return isHomeLeft ? (x < buffer) : (x > w - buffer);
        },

        /**
         * Check if a coordinate (x, y) is within the 15% outer rim of the arena
         * (back of the court on each side or the top/bottom outer margins of the arena).
         */
        isInOuterRim: function(x, y, arenaW, arenaH, isHomeLeft) {
            const w = (typeof arenaW === 'number') ? arenaW : (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : 2090);
            const h = (typeof arenaH === 'number') ? arenaH : (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : 1188);
            const inBack = this.isInBackOfCourt(x, w, isHomeLeft);
            const rimY = h * this.COURT_BUFFER_RATIO;
            const inRimY = (y < rimY || y > h - rimY);
            return inBack || inRimY;
        },

        /**
         * Get bounding coordinates for outer rim and interior play area.
         */
        getOuterRimBounds: function(arenaW, arenaH, cx, isHomeLeft) {
            const w = (typeof arenaW === 'number') ? arenaW : (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : 2090);
            const h = (typeof arenaH === 'number') ? arenaH : (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : 1188);
            const center = (typeof cx === 'number') ? cx : (w / 2);
            const courtSpan = isHomeLeft ? center : (w - center);
            const bufferX = courtSpan * this.COURT_BUFFER_RATIO;
            const bufferY = h * this.COURT_BUFFER_RATIO;
            return {
                bufferX: bufferX,
                bufferY: bufferY,
                backX: isHomeLeft ? bufferX : (w - bufferX),
                minPlayX: isHomeLeft ? bufferX : (center + bufferX),
                maxPlayX: isHomeLeft ? (center - bufferX) : (w - bufferX),
                minPlayY: bufferY,
                maxPlayY: h - bufferY
            };
        },

        /**
         * Apply steering and velocity impulses to keep the bot out of the 15% outer rim.
         */
        applyOuterRimAvoidance: function(bot, arenaW, arenaH, cx, isHomeLeft, dt) {
            this.applySoftBoundaryConstrain(bot, cx, isHomeLeft, dt, arenaW, arenaH);
        },

        /**
         * Get the bounds [minX, maxX] of the preferred shooting zone
         */
        getPreferredShootingBounds: function(cx, arenaW, isHomeLeft) {
            const courtSpan = isHomeLeft ? cx : (arenaW - cx);
            const buffer = courtSpan * this.COURT_BUFFER_RATIO;
            if (isHomeLeft) {
                return { minX: buffer, maxX: cx - buffer };
            } else {
                return { minX: cx + buffer, maxX: arenaW - buffer };
            }
        },

        /**
         * Helper: Evaluate clearance to arena walls.
         */
        getWallClearance: function(x, y, arenaW, arenaH) {
            const dLeft = x;
            const dRight = arenaW - x;
            const dTop = y;
            const dBottom = arenaH - y;
            return Math.min(dLeft, dRight, dTop, dBottom);
        },

        lerpAngle: function(a, b, t) { return (typeof lerpAngle === "function") ? lerpAngle(a, b, t) : a + this.normalizeAngle(b - a) * t; },
        normalizeAngle: function(ang) { if (typeof normalizeAngle === "function") return normalizeAngle(ang); while (ang > Math.PI) ang -= Math.PI * 2; while (ang < -Math.PI) ang += Math.PI * 2; return ang; }
    };
    if (typeof require === "function" && typeof module === "object" && module.exports) {
        require("./ai_dodgeball_defense.js")(AIDodgeball);
        require("./ai_dodgeball_offense.js")(AIDodgeball);
    } else {
        const g = (typeof self !== "undefined" ? self : this);
        if (typeof g._attachAIDodgeballDefense === "function") g._attachAIDodgeballDefense(AIDodgeball);
        if (typeof g._attachAIDodgeballOffense === "function") g._attachAIDodgeballOffense(AIDodgeball);
    }
    return AIDodgeball;
}));