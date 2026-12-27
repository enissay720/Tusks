// ============================================================================
// AI DODGING MODULE (js/ai/aiDodging.js)
// Modular Predictive Charge Detection & Evasive Maneuvers for Narwhals
// ============================================================================

var AIDodging = {
    /**
     * Calculate if a specific threat is actively charging or on a collision trajectory towards the bot.
     * 
     * @param {Object} bot - The defending narwhal evaluating incoming threats.
     * @param {Object} threat - The candidate attacking narwhal.
     * @param {Object} [options] - Optional tuning overrides.
     * @returns {Object|null} Threat trajectory analysis or null if not a threat.
     */
    calculateIncomingCharge: function(bot, threat, options) {
        options = options || {};
        if (!threat || threat === bot || threat.isDead || threat.invulnTimer > 0) return null;
        // Check team alignment
        if (bot.team !== 0 && bot.team === threat.team) return null;

        var dx = bot.x - threat.x;
        var dy = bot.y - threat.y;
        var d = Math.sqrt(dx * dx + dy * dy);

        var maxDetectionDist = options.maxDetectionDist || 440;
        if (d > maxDetectionDist || d < 1) return null;

        // Angle from threat directly to defending bot
        var angleToBot = Math.atan2(dy, dx);

        // Threat's current trajectory/facing heading
        var threatHeading = (typeof threat.angle === 'number') ? threat.angle : 0;
        var headingDiff = Math.abs(normalizeAngle(threatHeading - angleToBot));

        // Check if threat is actively dashing, in dash windup, or closing rapidly
        var isDashing = Boolean(threat.isDashing);
        var isWindingUp = Boolean(threat.dashWindupTimer && threat.dashWindupTimer > 0);

        // Relative closing velocity along the line between threat and bot
        var tvx = threat.vx || 0;
        var tvy = threat.vy || 0;
        var bvx = bot.vx || 0;
        var bvy = bot.vy || 0;
        var relVx = tvx - bvx;
        var relVy = tvy - bvy;
        var closingSpeed = (relVx * dx + relVy * dy) / d;

        // Heading tolerances:
        // High tolerance if charging/dashing (~38 deg), stricter if just swimming fast (~26 deg)
        var maxAngleDiff = (isDashing || isWindingUp) ? 0.66 : 0.45;
        if (headingDiff > maxAngleDiff) return null;

        // Must either be dashing, winding up, or closing fast (>240 px/s)
        var isAggressiveClose = (closingSpeed > 240);
        if (!isDashing && !isWindingUp && !isAggressiveClose) return null;

        // Compute estimated time to impact (seconds)
        var timeToImpact = 0;
        if (isDashing) {
            var threatSpeed = Math.max(550, Math.sqrt(tvx * tvx + tvy * tvy));
            timeToImpact = d / threatSpeed;
        } else if (isWindingUp) {
            var remainingWindup = threat.dashWindupTimer;
            timeToImpact = remainingWindup + (d / 780);
        } else {
            timeToImpact = d / Math.max(150, closingSpeed);
        }

        var maxTimeToImpact = options.maxTimeToImpact || 0.48;
        if (timeToImpact > maxTimeToImpact) return null;

        // Calculate lateral escape vectors (perpendicular to threat trajectory)
        var dodgeAngle = this.calculateBestDodgeAngle(bot, threat, angleToBot);

        return {
            isThreat: true,
            threat: threat,
            distance: d,
            timeToImpact: timeToImpact,
            isDashing: isDashing,
            isWindingUp: isWindingUp,
            closingSpeed: closingSpeed,
            dodgeAngle: dodgeAngle
        };
    },

    /**
     * Determines whether dodging to the left (+90 deg) or right (-90 deg) offers safer clearance
     * away from arena boundaries, obstacles, and minimizing unnecessary rotational latency.
     */
    calculateBestDodgeAngle: function(bot, threat, threatToBotAngle) {
        var leftAngle = normalizeAngle(threatToBotAngle + Math.PI / 2);
        var rightAngle = normalizeAngle(threatToBotAngle - Math.PI / 2);

        var lookDist = 180;
        var pLeftX = bot.x + Math.cos(leftAngle) * lookDist;
        var pLeftY = bot.y + Math.sin(leftAngle) * lookDist;
        var pRightX = bot.x + Math.cos(rightAngle) * lookDist;
        var pRightY = bot.y + Math.sin(rightAngle) * lookDist;

        var scoreLeft = 0;
        var scoreRight = 0;

        var margin = 240;
        var arenaSize = (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400);

        // Wall clearance penalty
        if (pLeftX < margin || pLeftX > arenaSize - margin || pLeftY < margin || pLeftY > arenaSize - margin) {
            scoreLeft -= 600;
        }
        if (pRightX < margin || pRightX > arenaSize - margin || pRightY < margin || pRightY > arenaSize - margin) {
            scoreRight -= 600;
        }

        // Obstacle clearance penalty
        var candObs = (typeof getNearbyObstacles === 'function') ? getNearbyObstacles(bot.x, bot.y, 300) : (typeof obstacles !== 'undefined' ? obstacles : []);
        for (var i = 0; i < candObs.length; i++) {
            var obs = candObs[i];
            var obsR = (obs.radius || Math.max(obs.width || 0, obs.height || 0) * 0.5) + 60;
            if (Math.sqrt((pLeftX - obs.x) * (pLeftX - obs.x) + (pLeftY - obs.y) * (pLeftY - obs.y)) < obsR) scoreLeft -= 400;
            if (Math.sqrt((pRightX - obs.x) * (pRightX - obs.x) + (pRightY - obs.y) * (pRightY - obs.y)) < obsR) scoreRight -= 400;
        }

        // Alignment bonus (turn toward the angle closest to current heading to minimize spin delay)
        var leftDiff = Math.abs(normalizeAngle(leftAngle - bot.angle));
        var rightDiff = Math.abs(normalizeAngle(rightAngle - bot.angle));
        scoreLeft += (Math.PI - leftDiff) * 150;
        scoreRight += (Math.PI - rightDiff) * 150;

        return (scoreLeft >= scoreRight) ? leftAngle : rightAngle;
    },

    /**
     * Scans candidate entities around the bot to find the most urgent incoming charge.
     * 
     * @param {Object} bot - The defending narwhal.
     * @param {Array} [candidateEntities] - Entities list to scan (defaults to global entities).
     * @param {Object} [options] - Tuning parameters.
     * @returns {Object|null} Most critical threat analysis.
     */
    findMostUrgentCharge: function(bot, candidateEntities, options) {
        options = options || {};
        var list = candidateEntities || (typeof entities !== 'undefined' ? entities : []);
        var mostUrgent = null;
        var minTimeToImpact = Infinity;

        for (var i = 0; i < list.length; i++) {
            var candidate = list[i];
            if (candidate === bot || candidate.isDead) continue;

            // 360-degree vision radius sensing check
            if (typeof bot.canSense === 'function' && !bot.canSense(candidate)) continue;

            var analysis = this.calculateIncomingCharge(bot, candidate, options);
            if (analysis && analysis.timeToImpact < minTimeToImpact) {
                minTimeToImpact = analysis.timeToImpact;
                mostUrgent = analysis;
            }
        }

        return mostUrgent;
    },

    /**
     * Computes effective mistake chance for dodge decisions:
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
     * Human reaction delay gate (160-320ms base, slower when dazed) before reacting
     * to a newly spotted charge, dash start, or sharp direction flip.
     */
    checkReactionDelay: function(bot, threatAnalysis, dt, options) {
        if (!bot || !threatAnalysis || (options && options.bypassReactionDelay)) return true;
        var stepDt = (dt > 0 && dt < 0.25) ? dt : 0.016;
        if (typeof bot.updateTick !== 'number' || bot._aiSimTick !== bot.updateTick) {
            bot._aiSimTime = (bot._aiSimTime || 0) + stepDt;
            if (typeof bot.updateTick === 'number') bot._aiSimTick = bot.updateTick;
        }

        var threat = threatAnalysis.threat;
        var isBurst = Boolean(threatAnalysis.isDashing || threatAnalysis.isWindingUp);
        var tvx = (threat && typeof threat.vx === 'number') ? threat.vx : 0;
        var tvy = (threat && typeof threat.vy === 'number') ? threat.vy : 0;
        var prevVx = bot._aiLastThreatVx || 0;
        var prevVy = bot._aiLastThreatVy || 0;
        var prevSpd = Math.sqrt(prevVx * prevVx + prevVy * prevVy);
        var curSpd = Math.sqrt(tvx * tvx + tvy * tvy);
        var velFlipped = false;
        if (prevSpd > 80 && curSpd > 80) {
            var dot = (prevVx * tvx + prevVy * tvy) / (prevSpd * curSpd);
            if (dot < 0.25) velFlipped = true;
        }

        var isNewEvent = (threat !== bot._aiLastThreatRef) || (isBurst && !bot._aiLastThreatDash) || velFlipped;
        if (isNewEvent) {
            var baseDelay = (typeof bot.aiReactionTimeBase === 'number' && Number.isFinite(bot.aiReactionTimeBase))
                ? bot.aiReactionTimeBase
                : 0.22;
            var daze = Math.max(0, Math.min(100, Number(bot.dazeValue) || 0));
            var dazeScale = 1.0 + daze * 0.004; // up to ~1.4x slower at max daze
            bot._aiReactionReadyAt = bot._aiSimTime + baseDelay * dazeScale;
            bot._aiLastThreatRef = threat;
            bot._aiLastThreatDash = isBurst;
        } else {
            bot._aiLastThreatDash = isBurst;
        }
        bot._aiLastThreatVx = tvx;
        bot._aiLastThreatVy = tvy;

        return (bot._aiSimTime >= (bot._aiReactionReadyAt || 0));
    },

    /**
     * Reusable defensive dodge evaluator.
     * If an incoming charge is detected, respects human reaction delay & daze-scaled mistakes,
     * steers laterally/backward via MovementSystem, and triggers a diegetic windup dash.
     * 
     * @param {Object} bot - The bot attempting to dodge.
     * @param {Array} [candidateEntities] - List of entities.
     * @param {number} dt - Frame delta time.
     * @param {Object} [options] - Configurable dodge options.
     * @returns {Object|null} Result of dodge action or null if no charge detected.
     */
    evaluateAndDodge: function(bot, candidateEntities, dt, options) {
        options = options || {};
        // Simple difficulty turns off all dodging
        if (typeof aiDifficulty !== 'undefined' && aiDifficulty === 'simple') return null;
        // Respect global AI dodging toggle
        if (typeof aiDodgingEnabled !== 'undefined' && !aiDodgingEnabled) return null;
        if (!bot || bot.isDead || bot.isAiDazeLocked) return null;

        var threatAnalysis = this.findMostUrgentCharge(bot, candidateEntities, options);
        if (!threatAnalysis) {
            bot._aiLastThreatDash = false;
            return null;
        }

        // Enforce human reaction time buffer before committing dodge maneuver
        if (!this.checkReactionDelay(bot, threatAnalysis, dt, options)) {
            return {
                dodged: false,
                delayed: true,
                dashed: false,
                backwards: false,
                sideways: false,
                threat: threatAnalysis.threat,
                dodgeAngle: threatAnalysis.dodgeAngle,
                timeToImpact: threatAnalysis.timeToImpact,
                distance: threatAnalysis.distance
            };
        }

        var hasMs = (typeof MovementSystem !== 'undefined' && MovementSystem);
        var dodgeAngle = threatAnalysis.dodgeAngle;
        var effectiveMistake = this.getEffectiveMistakeChance(bot, options.baseMistakeChance);
        var rolledMistake = null;
        if (!options.noMistakes && Math.random() < effectiveMistake) {
            var mr = Math.random();
            if (mr < 0.34) rolledMistake = 'panic_reverse';
            else if (mr < 0.67) rolledMistake = 'misread';
            else rolledMistake = 'hesitate';
            bot._aiLastMistakeType = rolledMistake;
        }

        if (rolledMistake === 'misread') {
            var errSign = (Math.random() < 0.5) ? -1 : 1;
            dodgeAngle = normalizeAngle(dodgeAngle + errSign * (0.28 + Math.random() * 0.18));
        }

        // Decoupled lateral strafe away from incoming threat while tracking escape heading
        var dodgeDx = Math.cos(dodgeAngle);
        var dodgeDy = Math.sin(dodgeAngle);
        var dAlignDot = (hasMs && typeof MovementSystem.computeAlignmentDot === 'function')
            ? MovementSystem.computeAlignmentDot(dodgeDx, dodgeDy, bot.angle || 0)
            : (dodgeDx * Math.cos(bot.angle || 0) + dodgeDy * Math.sin(bot.angle || 0));
        var dSwimMulti = (hasMs && typeof MovementSystem.getSwimSpeedMultiplier === 'function')
            ? MovementSystem.getSwimSpeedMultiplier(dAlignDot)
            : 0.72;
        bot._advMoveActive = true;
        bot._advMoveX = dodgeDx;
        bot._advMoveY = dodgeDy;
        bot._advMoveMag = 1.0;
        bot._advMoveAngle = dodgeAngle;
        bot._advAlignDot = dAlignDot;
        bot._advSwimAlignMulti = dSwimMulti;
        bot._advIsStrafing = (Math.abs(dAlignDot) <= 0.65);
        bot._advIsBacktracking = (dAlignDot < -0.25);

        // Steer toward facing threat when backstrafing/side-dashing cleanly, else track escape
        bot.targetAngle = dodgeAngle;

        // Check if within critical timing window to execute defensive dash (only for genuinely imminent threats)
        var criticalImpactTime = options.criticalImpactTime || 0.32;
        var criticalDistance = options.criticalDistance || 240;
        var canForwardDash = (bot.chargeMeter >= 1.0 && !bot.isDashing && bot.dashWindupTimer <= 0 && (!bot.retractWindupTimer || bot.retractWindupTimer <= 0) && (!bot.rmbDashBufferTimer || bot.rmbDashBufferTimer <= 0));
        var canBackwardsDash = (bot.chargeMeter >= 1.0 && !bot.isRetracting && (!bot.retractWindupTimer || bot.retractWindupTimer <= 0) && (!bot.dashWindupTimer || bot.dashWindupTimer <= 0) && (!bot.lmbDashBufferTimer || bot.lmbDashBufferTimer <= 0));
        var canAnyDash = canForwardDash || canBackwardsDash;

        var didDash = false;
        var didBackwardsDash = false;
        var didSidewaysDash = false;
        var inAggressiveProbe = (bot._aiSparState === 'PROBE' && threatAnalysis.timeToImpact > 0.20 && !options.bypassReactionDelay);
        var shouldTriggerDash = !inAggressiveProbe && (threatAnalysis.timeToImpact <= criticalImpactTime || threatAnalysis.distance <= criticalDistance);

        if (shouldTriggerDash && canAnyDash && rolledMistake !== 'hesitate') {
            var dodgeChance = (typeof options.dodgeChance === 'number')
                ? options.dodgeChance
                : (bot && bot.isRobo && typeof roboAiDodgeChance !== 'undefined')
                    ? roboAiDodgeChance
                    : ((typeof defaultAiDodgeChance !== 'undefined')
                        ? Math.min(defaultAiDodgeChance, 0.58)
                        : 0.55);

            if (Math.random() < dodgeChance) {
                var threat = threatAnalysis.threat;
                var tuskTipX = threat.x + Math.cos(threat.angle) * (threat.tuskLength || 52) + (threat.vx || 0) * (threatAnalysis.timeToImpact || 0.2);
                var tuskTipY = threat.y + Math.sin(threat.angle) * (threat.tuskLength || 52) + (threat.vy || 0) * (threatAnalysis.timeToImpact || 0.2);

                // Lateral dodge projection
                var latX = bot.x + dodgeDx * 220;
                var latY = bot.y + dodgeDy * 220;
                var distLat = Math.sqrt((latX - tuskTipX) * (latX - tuskTipX) + (latY - tuskTipY) * (latY - tuskTipY));

                // Backward dash projection
                var backDirX = -Math.cos(bot.angle || 0);
                var backDirY = -Math.sin(bot.angle || 0);
                var backX = bot.x + backDirX * 220;
                var backY = bot.y + backDirY * 220;
                var distBack = Math.sqrt((backX - tuskTipX) * (backX - tuskTipX) + (backY - tuskTipY) * (backY - tuskTipY));

                // Check wall and obstacle clearances for backwards dash
                var margin = 180;
                var arenaSize = (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400);
                var backClearWall = (backX > margin && backX < arenaSize - margin && backY > margin && backY < arenaSize - margin);
                var backClearObs = true;
                var candObs = (typeof getNearbyObstacles === 'function') ? getNearbyObstacles(backX, backY, 120) : (typeof obstacles !== 'undefined' ? obstacles : []);
                for (var o = 0; o < candObs.length; o++) {
                    var obs = candObs[o];
                    var safeR = (obs.radius || 50) + 40;
                    if (Math.sqrt((backX - obs.x) * (backX - obs.x) + (backY - obs.y) * (backY - obs.y)) < safeR) {
                        backClearObs = false;
                        break;
                    }
                }

                // Prefer lateral flank-cut; only reverse dash on panic mistake or when clearly safer
                var forcePanicReverse = (rolledMistake === 'panic_reverse' && canBackwardsDash);
                var angleThreatToBot = Math.atan2(bot.y - threat.y, bot.x - threat.x);
                var faceThreatDiff = Math.abs(normalizeAngle((bot.angle || 0) - (angleThreatToBot + Math.PI)));
                var preferBackwardDash = forcePanicReverse || (canBackwardsDash && backClearWall && backClearObs && (faceThreatDiff < 0.70 && distBack > distLat + 55));

                var chosenDx = preferBackwardDash ? backDirX : dodgeDx;
                var chosenDy = preferBackwardDash ? backDirY : dodgeDy;
                var chosenAlign = (hasMs && typeof MovementSystem.computeAlignmentDot === 'function')
                    ? MovementSystem.computeAlignmentDot(chosenDx, chosenDy, bot.angle || 0)
                    : (chosenDx * Math.cos(bot.angle || 0) + chosenDy * Math.sin(bot.angle || 0));

                // Update decoupling fields to match chosen dash vector
                if (preferBackwardDash) {
                    bot._advMoveX = chosenDx;
                    bot._advMoveY = chosenDy;
                    bot._advMoveAngle = Math.atan2(chosenDy, chosenDx);
                    bot._advAlignDot = chosenAlign;
                    bot._advSwimAlignMulti = (hasMs && typeof MovementSystem.getSwimSpeedMultiplier === 'function')
                        ? MovementSystem.getSwimSpeedMultiplier(chosenAlign)
                        : 0.48;
                    bot._advIsStrafing = false;
                    bot._advIsBacktracking = true;
                }

                if (!bot.isPlayer && !options.instantDash && typeof bot.startBotDashWindupInDirection === 'function') {
                    if (bot.startBotDashWindupInDirection(chosenDx, chosenDy)) {
                        didDash = true;
                        didBackwardsDash = (bot.dashTelegraphType === 'reverse');
                        didSidewaysDash = (bot.dashTelegraphType === 'sideways');
                        bot.lastDodgeTime = (typeof performance !== 'undefined' ? performance.now() : Date.now());
                        bot.isDodging = true;
                    }
                } else if (typeof bot.dashInDirection === 'function') {
                    if (bot.dashInDirection(chosenDx, chosenDy)) {
                        didDash = true;
                        didBackwardsDash = (chosenAlign < -0.25);
                        didSidewaysDash = (Math.abs(chosenAlign) <= 0.65);
                        bot.lastDodgeTime = (typeof performance !== 'undefined' ? performance.now() : Date.now());
                        bot.isDodging = true;
                    }
                } else if (preferBackwardDash) {
                    if (!bot.isPlayer && typeof bot.startBotRetractWindup === 'function') {
                        bot.startBotRetractWindup();
                    } else {
                        bot.retract();
                    }
                    didDash = true;
                    didBackwardsDash = true;
                    bot.lastDodgeTime = (typeof performance !== 'undefined' ? performance.now() : Date.now());
                    bot.isDodging = true;
                } else if (canForwardDash) {
                    if (!bot.isPlayer && typeof bot.startBotDashWindup === 'function') {
                        bot.startBotDashWindup();
                    } else {
                        bot.dash();
                    }
                    didDash = true;
                    didBackwardsDash = false;
                    bot.lastDodgeTime = (typeof performance !== 'undefined' ? performance.now() : Date.now());
                    bot.isDodging = true;
                }
            }
        }

        return {
            dodged: true,
            delayed: false,
            dashed: didDash,
            backwards: didBackwardsDash,
            sideways: didSidewaysDash,
            mistake: rolledMistake,
            telegraphType: bot.dashTelegraphType || 'none',
            telegraphSide: bot.dashTelegraphSide || 0,
            threat: threatAnalysis.threat,
            dodgeAngle: dodgeAngle,
            timeToImpact: threatAnalysis.timeToImpact,
            distance: threatAnalysis.distance
        };
    }
};

if (typeof window !== 'undefined') window.AIDodging = AIDodging;
if (typeof global !== 'undefined') global.AIDodging = AIDodging;
if (typeof module !== 'undefined' && module.exports) module.exports = AIDodging;
