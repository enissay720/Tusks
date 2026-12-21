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
        var d = Math.hypot(dx, dy);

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
            var threatSpeed = Math.max(550, Math.hypot(tvx, tvy));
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
            if (Math.hypot(pLeftX - obs.x, pLeftY - obs.y) < obsR) scoreLeft -= 400;
            if (Math.hypot(pRightX - obs.x, pRightY - obs.y) < obsR) scoreRight -= 400;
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
     * Reusable defensive dodge evaluator.
     * If an incoming charge is detected, steers away laterally and times an evasive dash if in danger window.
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
        if (!bot || bot.isDead || bot.disorientTimer > 0) return null;

        var threatAnalysis = this.findMostUrgentCharge(bot, candidateEntities, options);
        if (!threatAnalysis) return null;

        // Decoupled lateral strafe away from incoming threat while tracking escape heading
        var dodgeDx = Math.cos(threatAnalysis.dodgeAngle);
        var dodgeDy = Math.sin(threatAnalysis.dodgeAngle);
        var dAlignDot = (typeof MovementSystem !== 'undefined' && MovementSystem && typeof MovementSystem.computeAlignmentDot === 'function')
            ? MovementSystem.computeAlignmentDot(dodgeDx, dodgeDy, bot.angle || 0)
            : (dodgeDx * Math.cos(bot.angle || 0) + dodgeDy * Math.sin(bot.angle || 0));
        bot._advMoveActive = true;
        bot._advMoveX = dodgeDx;
        bot._advMoveY = dodgeDy;
        bot._advMoveMag = 1.0;
        bot._advMoveAngle = threatAnalysis.dodgeAngle;
        bot._advAlignDot = dAlignDot;
        bot._advSwimAlignMulti = (typeof MovementSystem !== 'undefined' && MovementSystem && typeof MovementSystem.getSwimSpeedMultiplier === 'function')
            ? MovementSystem.getSwimSpeedMultiplier(dAlignDot)
            : 0.72;
        bot._advIsStrafing = (Math.abs(dAlignDot) <= 0.65);
        bot._advIsBacktracking = (dAlignDot < -0.25);

        // Steer laterally towards escape angle
        bot.targetAngle = threatAnalysis.dodgeAngle;

        // Check if within critical timing window to execute defensive dash
        var criticalImpactTime = options.criticalImpactTime || 0.38;
        var criticalDistance = options.criticalDistance || 320;
        var canForwardDash = (bot.chargeMeter >= 1.0 && !bot.isDashing && bot.dashWindupTimer <= 0 && (!bot.retractWindupTimer || bot.retractWindupTimer <= 0) && (!bot.rmbDashBufferTimer || bot.rmbDashBufferTimer <= 0));
        var canBackwardsDash = (bot.chargeMeter >= 1.0 && !bot.isRetracting && (!bot.retractWindupTimer || bot.retractWindupTimer <= 0) && (!bot.dashWindupTimer || bot.dashWindupTimer <= 0) && (!bot.lmbDashBufferTimer || bot.lmbDashBufferTimer <= 0));
        var canAnyDash = canForwardDash || canBackwardsDash;

        var didDash = false;
        var didBackwardsDash = false;
        var shouldTriggerDash = (threatAnalysis.timeToImpact <= criticalImpactTime || threatAnalysis.distance <= criticalDistance);

        if (shouldTriggerDash && canAnyDash) {
            var dodgeChance = (typeof options.dodgeChance === 'number')
                ? options.dodgeChance
                : (bot && bot.isRobo && typeof roboAiDodgeChance !== 'undefined')
                    ? roboAiDodgeChance
                    : ((typeof defaultAiDodgeChance !== 'undefined')
                        ? defaultAiDodgeChance
                        : ((typeof flankerDodgeChance !== 'undefined') ? flankerDodgeChance : 0.90));

            if (Math.random() < dodgeChance) {
                // Determine whether a backward dash is mathematically safer & strategically better
                var threat = threatAnalysis.threat;
                var tuskTipX = threat.x + Math.cos(threat.angle) * (threat.tuskLength || 52) + (threat.vx || 0) * (threatAnalysis.timeToImpact || 0.2);
                var tuskTipY = threat.y + Math.sin(threat.angle) * (threat.tuskLength || 52) + (threat.vy || 0) * (threatAnalysis.timeToImpact || 0.2);

                // Forward dash projection
                var fwdX = bot.x + Math.cos(threatAnalysis.dodgeAngle) * 220;
                var fwdY = bot.y + Math.sin(threatAnalysis.dodgeAngle) * 220;
                var distFwd = Math.hypot(fwdX - tuskTipX, fwdY - tuskTipY);

                // Backward dash projection
                var backX = bot.x - Math.cos(bot.angle) * 220;
                var backY = bot.y - Math.sin(bot.angle) * 220;
                var distBack = Math.hypot(backX - tuskTipX, backY - tuskTipY);

                // Check wall and obstacle clearances for backwards dash
                var margin = 180;
                var arenaSize = (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400);
                var backClearWall = (backX > margin && backX < arenaSize - margin && backY > margin && backY < arenaSize - margin);
                var backClearObs = true;
                var candObs = (typeof getNearbyObstacles === 'function') ? getNearbyObstacles(backX, backY, 120) : (typeof obstacles !== 'undefined' ? obstacles : []);
                for (var o = 0; o < candObs.length; o++) {
                    var obs = candObs[o];
                    var safeR = (obs.radius || 50) + 40;
                    if (Math.hypot(backX - obs.x, backY - obs.y) < safeR) {
                        backClearObs = false;
                        break;
                    }
                }

                // Angle difference: is bot facing towards the oncoming threat?
                var angleThreatToBot = Math.atan2(bot.y - threat.y, bot.x - threat.x);
                var faceThreatDiff = Math.abs(normalizeAngle(bot.angle - (angleThreatToBot + Math.PI)));

                // Backward dash is safer & strategically better if:
                // 1. Bot is facing towards the oncoming attacker (forward dash would rush towards the threat or incur turning delay), OR
                // 2. Backward separation is greater than forward separation and path is clear
                var preferBackwardDash = canBackwardsDash && backClearWall && backClearObs && (faceThreatDiff < 1.15 || distBack >= distFwd);

                if (typeof bot.dashInDirection === 'function') {
                    var isRev = (dAlignDot < -0.25);
                    if (bot.dashInDirection(dodgeDx, dodgeDy)) {
                        didDash = true;
                        didBackwardsDash = isRev;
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
            dashed: didDash,
            backwards: didBackwardsDash,
            threat: threatAnalysis.threat,
            dodgeAngle: threatAnalysis.dodgeAngle,
            timeToImpact: threatAnalysis.timeToImpact,
            distance: threatAnalysis.distance
        };
    }
};

if (typeof window !== 'undefined') window.AIDodging = AIDodging;
if (typeof global !== 'undefined') global.AIDodging = AIDodging;
if (typeof module !== 'undefined' && module.exports) module.exports = AIDodging;
