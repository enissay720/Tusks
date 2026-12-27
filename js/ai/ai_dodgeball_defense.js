/**
 * js/ai/ai_dodgeball_defense.js
 * Incoming ball threat evaluation (full spine + range cutoff), tusk-tip catch intercept,
 * directional RMB/LMB evasion, enemy aim anticipation, and teammate separation.
 */
(function (root) {
    'use strict';
    const _scratchThreat = {
        ball: null,
        ballSpeed: 0,
        timeToImpact: 0,
        distance: 0,
        cpaDist: 0,
        angleToBall: 0,
        headingDiff: 0,
        hasSecondarySpeedThreat: false
    };
    const _scratchAimThreat = {
        enemy: null,
        distance: 0,
        forwardProj: 0,
        lateralDist: 0,
        aimAngle: 0,
        sideSign: 1,
        isUrgent: false
    };
    const _scratchArmedFacing = {
        enemy: null,
        distance: 0,
        dotFacing: 0,
        awayX: 0,
        awayY: 0,
        sideSign: 1
    };

    function _applyWeaveAimAvoidance(AI, bot, aimAngle, sideSign, lateralDist, dt, arenaW, arenaH, cx, isHomeLeft, speedScale) {
        if (typeof bot._dbEvadePhase !== 'number') {
            bot._dbEvadePhase = ((bot.jerseyNumber || 1) - 1) * 1.35;
        }
        bot._dbEvadePhase += dt * 3.0;

        // Choose side-to-side sign with better clearance when directly in the firing lane,
        // then weave side to side rather than retreating toward the back of the court
        const perpAngle1 = AI.normalizeAngle(aimAngle + sideSign * (Math.PI / 2));
        const perpAngle2 = AI.normalizeAngle(aimAngle - sideSign * (Math.PI / 2));
        let useSign = sideSign;
        const p1x = bot.x + Math.cos(perpAngle1) * 180;
        const p1y = bot.y + Math.sin(perpAngle1) * 180;
        const p2x = bot.x + Math.cos(perpAngle2) * 180;
        const p2y = bot.y + Math.sin(perpAngle2) * 180;
        const c1 = AI.getWallClearance(p1x, p1y, arenaW, arenaH) - (AI.isInOuterRim(p1x, p1y, arenaW, arenaH, isHomeLeft) ? 400 : 0);
        const c2 = AI.getWallClearance(p2x, p2y, arenaW, arenaH) - (AI.isInOuterRim(p2x, p2y, arenaW, arenaH, isHomeLeft) ? 400 : 0);
        if (lateralDist < 28 && c2 > c1 + 250) {
            useSign = -sideSign;
        }

        const basePerpX = -Math.sin(aimAngle) * useSign;
        const basePerpY = Math.cos(aimAngle) * useSign;

        // Smooth side-to-side oscillation once clear of tight center corridor, biased away from top/bottom rims
        const laneUrgency = (lateralDist < 120) ? 1.0 : Math.cos(bot._dbEvadePhase);
        let latWeight = (lateralDist < 120) ? 1.0 : (0.55 + 0.45 * laneUrgency);
        if (Math.abs(latWeight) < 0.35) latWeight = (laneUrgency >= 0 ? 0.35 : -0.35);

        let dirX = basePerpX * latWeight;
        let dirY = basePerpY * latWeight;

        // Keep side-to-side weave away from top/bottom 15% rim
        const rimH = arenaH * AI.COURT_BUFFER_RATIO;
        if (bot.y < rimH + 50 && dirY < 0) dirY = -dirY;
        else if (bot.y > arenaH - rimH - 50 && dirY > 0) dirY = -dirY;

        // Slight forwards and backwards weave along court X axis around mid-court (never retreating to back wall)
        const courtFwdX = isHomeLeft ? 1 : -1;
        const courtSpan = isHomeLeft ? cx : (arenaW - cx);
        const midCourtX = isHomeLeft ? (cx * 0.58) : (cx + courtSpan * 0.42);
        const midPull = Math.max(-0.25, Math.min(0.35, ((midCourtX - bot.x) * courtFwdX) / Math.max(120, courtSpan * 0.35)));
        const fwdBackOsc = Math.sin(bot._dbEvadePhase * 0.85) * 0.28 + midPull;
        dirX += courtFwdX * fwdBackOsc;

        const mag = Math.sqrt(dirX * dirX + dirY * dirY) || 1;
        dirX /= mag;
        dirY /= mag;

        // Decoupled lateral strafe vector so bots can weave perpendicular while keeping aim on threat
        const wAlignDot = (typeof MovementSystem !== 'undefined' && MovementSystem && typeof MovementSystem.computeAlignmentDot === 'function')
            ? MovementSystem.computeAlignmentDot(dirX, dirY, bot.angle || 0)
            : (dirX * Math.cos(bot.angle || 0) + dirY * Math.sin(bot.angle || 0));
        bot._advMoveActive = true;
        bot._advMoveX = dirX;
        bot._advMoveY = dirY;
        bot._advMoveMag = Math.max(0.35, Math.min(1.0, speedScale));
        bot._advMoveAngle = Math.atan2(dirY, dirX);
        bot._advAlignDot = wAlignDot;
        bot._advSwimAlignMulti = (typeof MovementSystem !== 'undefined' && MovementSystem && typeof MovementSystem.getSwimSpeedMultiplier === 'function')
            ? MovementSystem.getSwimSpeedMultiplier(wAlignDot)
            : 0.72;
        bot._advIsStrafing = (Math.abs(wAlignDot) <= 0.65);
        bot._advIsBacktracking = (wAlignDot < -0.25);

        const accel = (speedScale >= 1.0 ? 340 : 185 * speedScale) * dt;
        bot.vx += dirX * accel;
        bot.vy += dirY * accel;

        if (speedScale < 1.0 && speedScale >= 0.85 && !bot.isDashing) {
            const maxSlowSpd = 175;
            const spd = Math.sqrt((bot.vx || 0) * (bot.vx || 0) + (bot.vy || 0) * (bot.vy || 0));
            if (spd > maxSlowSpd) {
                const damp = maxSlowSpd / spd;
                bot.vx = bot.vx + (bot.vx * damp - bot.vx) * Math.min(1.0, 6.0 * dt);
                bot.vy = bot.vy + (bot.vy * damp - bot.vy) * Math.min(1.0, 6.0 * dt);
            }
        }

        if (speedScale >= 0.85) {
            const evadeAngle = Math.atan2(dirY, dirX);
            bot.targetAngle = (speedScale < 1.0)
                ? AI.lerpAngle(bot.targetAngle, evadeAngle, Math.min(1.0, 0.35 + 3.0 * dt))
                : evadeAngle;
            AI.applySoftBoundaryConstrain(bot, cx, isHomeLeft, dt, arenaW, arenaH);
        }
    }

    function attach(AI) {
        Object.assign(AI, {
        /**
         * Scan for incoming fired balls on a collision course with ANY node of this bot's spine.
         * Accounts for wall/obstacle neutral-reversion and ground touchdown range cutoff (elev <= 0.15).
         */
        evaluateIncomingProjectiles: function(bot) {
            const ballList = (typeof dodgeballs !== 'undefined') ? dodgeballs : null;
            if (!ballList || ballList.length === 0) return null;

            const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 2090));
            const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 1188));
            const obsList = (typeof obstacles !== 'undefined' && obstacles && obstacles.length > 0) ? obstacles : null;
            const nodes = (bot.nodes && bot.nodes.length > 0) ? bot.nodes : null;
            const head = nodes ? nodes[0] : bot;
            const myTeam = bot.jerseyTeam || bot.team || 0;

            let closestBall = null;
            let closestSpeed = 0;
            let closestDist = 0;
            let closestCpa = 0;
            let closestAngle = 0;
            let closestHeadingDiff = 0;
            let minTimeToImpact = Infinity;
            let minSpeedTimeToImpact = Infinity;
            let threatCount = 0;

            for (let i = 0; i < ballList.length; i++) {
                const b = ballList[i];
                if (!b || b.state !== 'FIRED' || b.isDead || b.active === false) continue;
                const bTeam = b.team || 0;
                if (bTeam === myTeam && bTeam !== 0) continue;

                const bvx = b.vx || 0;
                const bvy = b.vy || 0;
                const bSpd = Math.sqrt(bvx * bvx + bvy * bvy);
                if (bSpd < 100) continue;

                // Broadphase distance check against head
                const dxHead = head.x - b.x;
                const dyHead = head.y - b.y;
                const distHead = Math.sqrt(dxHead * dxHead + dyHead * dyHead);
                if (distHead > 1050) continue;

                // Range cutoff check: fired balls turn neutral upon ground touchdown (~405.5 px/s cutoff)
                const remainingRange = (typeof this.getBallRemainingRange === 'function')
                    ? this.getBallRemainingRange(b, bSpd)
                    : Math.max(0, (bSpd - 405.5) / 1.11245);
                if (remainingRange <= 0) continue;

                const ux = bvx / bSpd;
                const uy = bvy / bSpd;
                const bRad = b.radius || 21;

                // Find minimum CPA & closest longitudinal projection across ALL spine nodes
                let bestNodeClosing = 0;
                let bestNodeCpa = Infinity;
                let bestNodeDist = distHead;
                let hitCorridor = false;

                if (nodes) {
                    const corridorPad = bRad + 24;
                    for (let n = 0; n < nodes.length; n++) {
                        const node = nodes[n];
                        const nx = node.x + (node.vx || bot.vx || 0) * 0.10 - b.x;
                        const ny = node.y + (node.vy || bot.vy || 0) * 0.10 - b.y;
                        const closing = nx * ux + ny * uy;
                        if (closing <= 0) continue;
                        const cpa = Math.abs(nx * uy - ny * ux);
                        const nodeCorridor = (node.radius || bot.baseWidth || 28) + corridorPad;
                        if (cpa <= nodeCorridor) {
                            hitCorridor = true;
                            if (cpa < bestNodeCpa) {
                                bestNodeCpa = cpa;
                                bestNodeClosing = closing;
                                bestNodeDist = Math.sqrt((node.x - b.x) * (node.x - b.x) + (node.y - b.y) * (node.y - b.y));
                            }
                        }
                    }
                } else {
                    const dotClosing = dxHead * ux + dyHead * uy;
                    if (dotClosing > 0) {
                        const cpaDist = Math.abs(dxHead * uy - dyHead * ux);
                        const collisionCorridor = (bot.baseWidth || 30) + bRad + 24;
                        if (cpaDist <= collisionCorridor) {
                            hitCorridor = true;
                            bestNodeCpa = cpaDist;
                            bestNodeClosing = dotClosing;
                            bestNodeDist = distHead;
                        }
                    }
                }

                if (!hitCorridor || bestNodeClosing <= 0) continue;

                // Ground touchdown check: if fired ball hits floor before reaching the bot, it poses no threat
                if (bestNodeClosing > remainingRange + 28) continue;

                // Wall impact check: fired balls turn neutral upon hitting any boundary wall
                const wallMargin = bRad + 8;
                let distToWall = Infinity;
                if (ux < -0.001) {
                    const d = (wallMargin - b.x) / ux;
                    if (d > 0 && d < distToWall) distToWall = d;
                } else if (ux > 0.001) {
                    const d = ((arenaW - wallMargin) - b.x) / ux;
                    if (d > 0 && d < distToWall) distToWall = d;
                }
                if (uy < -0.001) {
                    const d = (wallMargin - b.y) / uy;
                    if (d > 0 && d < distToWall) distToWall = d;
                } else if (uy > 0.001) {
                    const d = ((arenaH - wallMargin) - b.y) / uy;
                    if (d > 0 && d < distToWall) distToWall = d;
                }
                if (distToWall < bestNodeClosing - 15) continue;

                // Obstacle impact check: balls turn neutral upon striking boulders/obstacles
                if (obsList) {
                    let blockedByObs = false;
                    for (let o = 0; o < obsList.length; o++) {
                        const obs = obsList[o];
                        if (!obs) continue;
                        const ox = obs.x - b.x;
                        const oy = obs.y - b.y;
                        const proj = ox * ux + oy * uy;
                        if (proj > 0 && proj < bestNodeClosing - 10) {
                            const oRad = (obs.radius || 50) + bRad;
                            const obsCpa = Math.abs(ox * uy - oy * ux);
                            if (obsCpa < oRad) {
                                blockedByObs = true;
                                break;
                            }
                        }
                    }
                    if (blockedByObs) continue;
                }

                // Effective TTI accounting gently for aerodynamic slowdown
                const avgSpd = Math.max(420, bSpd - 0.5 * this.BALL_DRAG_RATE * bestNodeClosing * 0.45);
                const timeToImpact = bestNodeClosing / avgSpd;

                if (timeToImpact > 0 && timeToImpact < 1.05) {
                    threatCount++;
                    const isSpeed = Boolean(b.isSpeedBall || b.speedBall);
                    if (isSpeed && timeToImpact < minSpeedTimeToImpact) {
                        minSpeedTimeToImpact = timeToImpact;
                    }
                    if (timeToImpact < minTimeToImpact) {
                        minTimeToImpact = timeToImpact;
                        closestBall = b;
                        closestSpeed = bSpd;
                        closestDist = bestNodeDist;
                        closestCpa = bestNodeCpa;
                        closestAngle = Math.atan2(b.y - bot.y, b.x - bot.x);
                        closestHeadingDiff = Math.abs(this.normalizeAngle(bot.angle - closestAngle));
                    }
                }
            }

            if (closestBall) {
                _scratchThreat.ball = closestBall;
                _scratchThreat.ballSpeed = closestSpeed;
                _scratchThreat.timeToImpact = minTimeToImpact;
                _scratchThreat.distance = closestDist;
                _scratchThreat.cpaDist = closestCpa;
                _scratchThreat.angleToBall = closestAngle;
                _scratchThreat.headingDiff = closestHeadingDiff;
                _scratchThreat.hasSecondarySpeedThreat = (threatCount > 1 && minSpeedTimeToImpact < 0.75 && !(closestBall.isSpeedBall || closestBall.speedBall));
                return _scratchThreat;
            }

            return null;
        },

        /**
         * Determines if the bot can safely turn and intercept a catchable fired ball on its tusk tip.
         * Higher comeback urgency when teammates are eliminated (catching reinstates an ally + counter-kills thrower).
         */
        canAttemptCatch: function(bot, threat) {
            if (!bot || bot.heldDodgeball || bot.isAiDazeLocked) return false;
            if (!threat || !threat.ball) return false;
            if (threat.ball.isSpeedBall || threat.ball.speedBall) return false;
            if (threat.hasSecondarySpeedThreat) return false;

            const turnRate = (typeof bot.turnSpeed === 'number') ? bot.turnSpeed : 5.5;
            const timeToTurn = threat.headingDiff / turnRate;
            const myTeam = bot.jerseyTeam || bot.team || 1;
            const elimCount = (typeof this.getEliminatedAllyCount === 'function') ? this.getEliminatedAllyCount(myTeam) : 0;

            // Slightly wider catch readiness when teammates are eliminated (big comeback value)
            const timeFactor = elimCount > 0 ? 0.96 : 0.88;
            const maxDiff = elimCount > 0 ? Math.min(1.22, this.CATCH_MAX_HEADING_DIFF + 0.12) : this.CATCH_MAX_HEADING_DIFF;

            // Only catch if ball flight line passes close enough to front arc for tusk tip interception
            if (threat.cpaDist > 68 && threat.timeToImpact < 0.25) return false;
            return (timeToTurn < threat.timeToImpact * timeFactor) && (threat.headingDiff <= maxDiff);
        },

        /**
         * Execute a precision tusk-tip catch of an incoming catchable projectile.
         * Aligns tusk tip onto the incoming ball's path (satisfying dotFacing >= 0.70 and dTip <= r + 14).
         */
        executeTuskCatch: function(bot, ball, dt) {
            const bvx = ball.vx || 0;
            const bvy = ball.vy || 0;
            const bSpd = Math.sqrt(bvx * bvx + bvy * bvy);
            const dx = ball.x - bot.x;
            const dy = ball.y - bot.y;
            const dist = Math.sqrt(dx * dx + dy * dy);

            // Predict short lookahead so tusk tip tracks moving projectile cleanly
            const leadT = bSpd > 50 ? Math.min(0.14, dist / bSpd * 0.35) : 0.0;
            const predBallX = ball.x + bvx * leadT;
            const predBallY = ball.y + bvy * leadT;
            const angleToBall = Math.atan2(predBallY - bot.y, predBallX - bot.x);
            bot.targetAngle = angleToBall;

            // Compute lateral offset of the incoming shot line relative to our tusk tip so we step into the shot
            const tuskLen = (bot.tuskLength || 42) + ((bot.nodes && bot.nodes[0] && bot.nodes[0].radius) ? bot.nodes[0].radius * 0.85 : 22);
            const tuskTipX = bot.x + Math.cos(angleToBall) * tuskLen;
            const tuskTipY = bot.y + Math.sin(angleToBall) * tuskLen;

            if (bSpd > 100) {
                const ux = bvx / bSpd;
                const uy = bvy / bSpd;
                const toTipX = tuskTipX - ball.x;
                const toTipY = tuskTipY - ball.y;
                const proj = Math.max(0, toTipX * ux + toTipY * uy);
                const closestOnRayX = ball.x + ux * proj;
                const closestOnRayY = ball.y + uy * proj;
                const latErrX = closestOnRayX - tuskTipX;
                const latErrY = closestOnRayY - tuskTipY;
                const latErr = Math.sqrt(latErrX * latErrX + latErrY * latErrY);
                if (latErr > 4 && latErr < 95) {
                    const stepForce = Math.min(260, latErr * 4.5) * dt;
                    bot.vx += (latErrX / latErr) * stepForce;
                    bot.vy += (latErrY / latErr) * stepForce;
                }
            } else if (dist > 120) {
                bot.vx += Math.cos(angleToBall) * 60 * dt;
                bot.vy += Math.sin(angleToBall) * 60 * dt;
            }
        },

        /**
         * Find a catchable (non-speedBall, slow enough to intercept safely) FIRED dodgeball
         * passing in the unarmed bot's vicinity on or entering home court.
         */
        findVicinityCatchableBall: function(bot, arenaW, arenaH, cx, isHomeLeft) {
            if (!bot || bot.isDead || bot.heldDodgeball || bot.isAiDazeLocked) return null;
            const ballList = (typeof dodgeballs !== 'undefined') ? dodgeballs : null;
            if (!ballList || ballList.length === 0) return null;

            const speedThreshold = (typeof DODGEBALL_SPEEDBALL_THRESHOLD !== 'undefined') ? DODGEBALL_SPEEDBALL_THRESHOLD : 1400;
            const maxCatchSpd = Math.min(speedThreshold - 120, 1180);
            const myTeam = bot.jerseyTeam || bot.team || 0;
            const turnRate = (typeof bot.turnSpeed === 'number' && bot.turnSpeed > 0.5) ? bot.turnSpeed : 5.5;

            let bestBall = null;
            let bestScore = Infinity;

            for (let i = 0; i < ballList.length; i++) {
                const b = ballList[i];
                if (!b || b.isDead || b.active === false || b.state !== 'FIRED') continue;
                if (b.isSpeedBall || b.speedBall) continue;
                if (b._dropper === bot && b._dropperGraceTimer > 0) continue;

                const bvx = b.vx || 0;
                const bvy = b.vy || 0;
                const bSpd = Math.sqrt(bvx * bvx + bvy * bvy);
                if (bSpd < 60 || bSpd > maxCatchSpd) continue;

                // Stay on home court side (allow only balls close to centerline heading onto home side)
                if (typeof isHomeLeft === 'boolean' && typeof cx === 'number') {
                    const homeInward = isHomeLeft ? (bvx < -40) : (bvx > 40);
                    const crossPad = homeInward ? 80 : 40;
                    if (isHomeLeft && b.x > cx + crossPad) continue;
                    if (!isHomeLeft && b.x < cx - crossPad) continue;
                }

                const dist = Math.sqrt((b.x - bot.x) * (b.x - bot.x) + (b.y - bot.y) * (b.y - bot.y));
                if (dist > 460) continue;

                const ux = bvx / bSpd;
                const uy = bvy / bSpd;
                const toBotX = bot.x - b.x;
                const toBotY = bot.y - b.y;
                const proj = toBotX * ux + toBotY * uy;
                if (proj < -65) continue; // Already flying well past away from bot

                const remainingRange = (typeof this.getBallRemainingRange === 'function')
                    ? this.getBallRemainingRange(b, bSpd)
                    : Math.max(0, (bSpd - this.BALL_GROUND_TOUCH_SPEED) / this.BALL_DRAG_RATE);
                if (bSpd > 420 && proj > remainingRange + 45) continue;

                const cpa = Math.abs(toBotX * uy - toBotY * ux);
                if (cpa > 340) continue;

                if (typeof this.isBallClaimedByCloserAlly === 'function' && this.isBallClaimedByCloserAlly(b, bot)) {
                    continue;
                }

                const angleToBall = Math.atan2(b.y - bot.y, b.x - bot.x);
                const turnDiff = Math.abs(this.normalizeAngle(bot.angle - angleToBall));
                const turnTime = turnDiff / turnRate;
                const timeToPass = (proj > 0) ? (proj / Math.max(220, bSpd)) : (dist / 420);
                const bTeam = b.team || 0;
                const isEnemyShot = (bTeam !== myTeam || bTeam === 0);

                // Don't swim sideways into an enemy throw if unable to orient tusk tip toward it in time
                if (isEnemyShot && bSpd > 620 && turnTime > timeToPass + 0.06) {
                    continue;
                }

                const score = dist + cpa * 0.45 + turnDiff * 80 - (isEnemyShot ? 110 : 0);
                if (score < bestScore) {
                    bestScore = score;
                    bestBall = b;
                }
            }

            return bestBall;
        },

        /**
         * Steer, swim, or dash-lunge onto a nearby catchable ball's path to intercept it with the tusk tip.
         */
        executeVicinityBallIntercept: function(bot, ball, dt, cx, isHomeLeft) {
            if (!bot || !ball) return;
            const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 2090));
            const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 1188));
            const bvx = ball.vx || 0;
            const bvy = ball.vy || 0;
            const bSpd = Math.sqrt(bvx * bvx + bvy * bvy);
            const dist = Math.sqrt((ball.x - bot.x) * (ball.x - bot.x) + (ball.y - bot.y) * (ball.y - bot.y));

            const leadT = bSpd > 80 ? Math.min(0.24, (dist / Math.max(320, bSpd + 220)) * 0.70) : 0.0;
            let predX = ball.x + bvx * leadT;
            let predY = ball.y + bvy * leadT;
            if (typeof isHomeLeft === 'boolean' && typeof cx === 'number') {
                predX = isHomeLeft ? Math.min(cx + 25, predX) : Math.max(cx - 25, predX);
            }
            predX = Math.max(40, Math.min(arenaW - 40, predX));
            predY = Math.max(40, Math.min(arenaH - 40, predY));

            const aimAngle = Math.atan2(predY - bot.y, predX - bot.x);
            bot.targetAngle = aimAngle;

            const headingDiff = Math.abs(this.normalizeAngle(bot.angle - aimAngle));
            if (headingDiff < 0.90) {
                const thrust = (dist > 140 ? 310 : 220) * dt;
                bot.vx += Math.cos(aimAngle) * thrust;
                bot.vy += Math.sin(aimAngle) * thrust;
            }

            const hasCharges = bot.isRobo
                ? ((bot.fuel !== undefined ? bot.fuel : bot.chargeMeter * 33.3) > 5)
                : (bot.chargeMeter >= 1.0 || bot.chargeMeter === undefined);
            const projX = bot.x + Math.cos(aimAngle) * 200;
            const crossesCenterRisk = (typeof cx === 'number' && typeof isHomeLeft === 'boolean') &&
                (isHomeLeft ? (projX > cx + 15) : (projX < cx - 15));

            if (!crossesCenterRisk && hasCharges && dist >= 165 && dist <= 430 && headingDiff < 0.34 &&
                !bot.isDashing && !bot.isRetracting && (!bot.dashWindupTimer || bot.dashWindupTimer <= 0) && (!bot.retractWindupTimer || bot.retractWindupTimer <= 0)) {
                if (typeof bot.startBotDashWindup === 'function') {
                    bot.startBotDashWindup();
                } else if (typeof bot.dash === 'function') {
                    bot.dash();
                }
            }
        },

        /**
         * Execute an evasive perpendicular dodge (reverse RMB or forward LMB dash) away from an incoming projectile.
         */
        executeEvasiveDodge: function(bot, ball, dt, arenaW, arenaH, cx, isHomeLeft, threat = null, shouldInitiateDodge = true) {
            if (typeof threat === 'boolean') {
                const tmp = shouldInitiateDodge;
                shouldInitiateDodge = threat;
                threat = (typeof tmp === 'object') ? tmp : null;
            }

            const bvx = ball.vx || 1;
            const bvy = ball.vy || 0;
            const bSpd = Math.sqrt(bvx * bvx + bvy * bvy);
            const ballHeading = Math.atan2(bvy, bvx);

            // Two perpendicular escape vectors relative to ball velocity
            const perp1 = this.normalizeAngle(ballHeading + Math.PI / 2);
            const perp2 = this.normalizeAngle(ballHeading - Math.PI / 2);

            let dist1 = this.getWallClearance(bot.x + Math.cos(perp1) * 200, bot.y + Math.sin(perp1) * 200, arenaW, arenaH);
            let dist2 = this.getWallClearance(bot.x + Math.cos(perp2) * 200, bot.y + Math.sin(perp2) * 200, arenaW, arenaH);

            if (typeof isHomeLeft === 'boolean') {
                if (isHomeLeft) {
                    if (Math.cos(perp1) > 0.05) dist1 -= 600;
                    if (Math.cos(perp2) > 0.05) dist2 -= 600;
                } else {
                    if (Math.cos(perp1) < -0.05) dist1 -= 600;
                    if (Math.cos(perp2) < -0.05) dist2 -= 600;
                }
            }

            const p1x = bot.x + Math.cos(perp1) * 200;
            const p1y = bot.y + Math.sin(perp1) * 200;
            const p2x = bot.x + Math.cos(perp2) * 200;
            const p2y = bot.y + Math.sin(perp2) * 200;

            if (this.isInOuterRim(p1x, p1y, arenaW, arenaH, isHomeLeft)) dist1 -= 500;
            if (this.isInOuterRim(p2x, p2y, arenaW, arenaH, isHomeLeft)) dist2 -= 500;
            if (bot.heldDodgeball) {
                // Ball carriers strongly avoid dodging toward perimeter walls so they don't hit walls with the ball
                if (this.getWallClearance(p1x, p1y, arenaW, arenaH) < 160) dist1 -= 450;
                if (this.getWallClearance(p2x, p2y, arenaW, arenaH) < 160) dist2 -= 450;
            }

            const d = threat ? threat.distance : Math.sqrt((bot.x - ball.x) * (bot.x - ball.x) + (bot.y - ball.y) * (bot.y - ball.y));
            const tti = threat ? threat.timeToImpact : (bSpd > 0 ? d / bSpd : 1.0);

            // Bonus toward whichever perpendicular matches the bot's current body offset from the shot line
            const sinOff = ((bot.x - ball.x) * Math.sin(ballHeading) - (bot.y - ball.y) * Math.cos(ballHeading));
            if (sinOff < -6) dist1 += 60;
            else if (sinOff > 6) dist2 += 60;

            // Per-threat decision caching: faster balls leave less time to react, plus reaction & style variance
            if (bot._dbThreatBall !== ball) {
                bot._dbThreatBall = ball;
                if (typeof bot._dbReflexSkill !== 'number') {
                    bot._dbReflexSkill = 0.88 + Math.random() * 0.26;
                }
                const baseChance = this.getDodgeChanceForSpeed(bSpd);
                const spdNorm = Math.max(0, Math.min(1, (bSpd - 400) / 2000));
                const ttiScale = Math.max(0.82, Math.min(1.12, 0.85 + tti * 0.40));
                const dodgeChance = Math.max(0.18, Math.min(0.96, baseChance * ttiScale * bot._dbReflexSkill));
                bot._dbDodgeChance = dodgeChance;
                bot._dbWillInitiateDodge = (Math.random() < dodgeChance);
                // Keep reaction delay brief enough to dodge medium shots visibly, while tight enough that fast shots can beat windup
                bot._dbDodgeReactTimer = ((0.005 + 0.055 * spdNorm) + Math.random() * 0.085) / bot._dbReflexSkill;
                bot._dbDodgeAngleJitter = (Math.random() - 0.5) * 0.56;
                bot._dbDodgeSideFlip = (Math.random() < 0.30) ? -1 : 1;
                bot._dbDodgeSwimScale = 0.78 + Math.random() * 0.50;
                const basePerp = (dist1 >= dist2) ? perp1 : perp2;
                const fwdCos = Math.cos(bot.angle - basePerp);
                // Unarmed bots forward dodge frequently, especially when nose already faces toward the escape side
                bot._dbDodgeForwardPref = (!bot.heldDodgeball) && (Math.random() < (fwdCos > 0.20 ? 0.65 : 0.42));
            } else if (bot._dbDodgeReactTimer > 0) {
                bot._dbDodgeReactTimer = Math.max(0, bot._dbDodgeReactTimer - dt);
            }

            let chosenPerp = (dist1 >= dist2) ? perp1 : perp2;
            if (Math.abs(dist1 - dist2) < 180 && bot._dbDodgeSideFlip === -1) {
                chosenPerp = (dist1 >= dist2) ? perp2 : perp1;
            }
            const bestDodgeAngle = this.normalizeAngle(chosenPerp + (bot._dbDodgeAngleJitter || 0));
            bot.targetAngle = bestDodgeAngle;

            // Active decoupled lateral strafe out of corridor (tempered prior to reaction completion)
            const reacted = (!bot._dbDodgeReactTimer || bot._dbDodgeReactTimer <= 0);
            const swimScale = (bot._dbDodgeSwimScale || 1.0) * (reacted ? 1.0 : 0.45);
            const evDirX = Math.cos(bestDodgeAngle);
            const evDirY = Math.sin(bestDodgeAngle);
            const evAlignDot = (typeof MovementSystem !== 'undefined' && MovementSystem && typeof MovementSystem.computeAlignmentDot === 'function')
                ? MovementSystem.computeAlignmentDot(evDirX, evDirY, bot.angle || 0)
                : (evDirX * Math.cos(bot.angle || 0) + evDirY * Math.sin(bot.angle || 0));
            bot._advMoveActive = true;
            bot._advMoveX = evDirX;
            bot._advMoveY = evDirY;
            bot._advMoveMag = Math.max(0.4, Math.min(1.0, swimScale));
            bot._advMoveAngle = bestDodgeAngle;
            bot._advAlignDot = evAlignDot;
            bot._advSwimAlignMulti = (typeof MovementSystem !== 'undefined' && MovementSystem && typeof MovementSystem.getSwimSpeedMultiplier === 'function')
                ? MovementSystem.getSwimSpeedMultiplier(evAlignDot)
                : 0.72;
            bot._advIsStrafing = (Math.abs(evAlignDot) <= 0.65);
            bot._advIsBacktracking = (evAlignDot < -0.25);

            bot.vx += evDirX * 220 * swimScale * dt;
            bot.vy += evDirY * 220 * swimScale * dt;

            const allowDodge = (shouldInitiateDodge !== false) && Boolean(bot._dbWillInitiateDodge) && reacted;

            if (allowDodge) {
                const canBackwardsDash = (bot.chargeMeter >= 1.0 && !bot.isRetracting && (!bot.retractWindupTimer || bot.retractWindupTimer <= 0) && (!bot.dashWindupTimer || bot.dashWindupTimer <= 0) && (!bot.lmbDashBufferTimer || bot.lmbDashBufferTimer <= 0));
                const canForwardDash = (bot.chargeMeter >= 1.0 && !bot.isDashing && !bot.heldDodgeball && (!bot.dashWindupTimer || bot.dashWindupTimer <= 0) && (!bot.retractWindupTimer || bot.retractWindupTimer <= 0) && (!bot.rmbDashBufferTimer || bot.rmbDashBufferTimer <= 0));

                if (d <= 560 || tti <= 0.60) {
                    if ((canForwardDash || canBackwardsDash) && typeof bot.dashInDirection === 'function') {
                        // Omnidirectional perpendicular dash-dodge out of incoming ball trajectory
                        bot.dashInDirection(evDirX, evDirY, Boolean(bot.heldDodgeball));
                    } else if (canBackwardsDash) {
                        if (typeof bot.retract === 'function') bot.retract();
                    } else if (canForwardDash) {
                        if (typeof bot.dash === 'function') bot.dash();
                    }
                }
            }
        },

        /**
         * Predict if a close-by enemy whale holding a ball is aiming into this bot's corridor.
         * Zero-allocation via static _scratchAimThreat.
         */
        detectIncomingEnemyAimThreat: function(bot, dt, arenaW, arenaH, cx, isHomeLeft) {
            if (!bot || bot.isDead || bot.isAiDazeLocked) return null;
            const list = (typeof entities !== 'undefined') ? entities : [];
            const myTeam = bot.jerseyTeam || bot.team || 0;

            let closestEnemy = null;
            let closestDist = Infinity;
            let bestFwd = 0;
            let bestLat = 0;
            let bestAim = 0;
            let bestSign = 1;
            let bestUrgent = false;

            for (let i = 0; i < list.length; i++) {
                const enemy = list[i];
                if (!enemy || enemy === bot || enemy.isDead || !enemy.heldDodgeball) continue;
                const enemyTeam = enemy.jerseyTeam || enemy.team || 0;
                if (enemyTeam === myTeam && myTeam !== 0) continue;

                const dx = bot.x - enemy.x;
                const dy = bot.y - enemy.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < 50 || dist > 980) continue;

                const aimAngle = enemy.angle;
                const cosA = Math.cos(aimAngle);
                const sinA = Math.sin(aimAngle);

                const forwardProj = dx * cosA + dy * sinA;
                if (forwardProj < 40 || forwardProj > 900) continue;

                const charge = enemy.heldDodgeball.spinCharge || 0;
                const isChargedShot = (charge >= 0.50);
                // Account for ball flight range: uncharged green shots cannot reach > 480px
                const maxThreatRange = isChargedShot ? 920 : 480;
                if (forwardProj > maxThreatRange) continue;

                const lateralDist = Math.abs(dx * sinA - dy * cosA);
                const corridor = isChargedShot ? 155 : 130;

                if (lateralDist < corridor) {
                    const isPrimed = (charge > 0.15) || (enemy._dbOffenseState === 'AIM') || (dist < 420);
                    if (isPrimed && dist < closestDist) {
                        closestDist = dist;
                        closestEnemy = enemy;
                        bestFwd = forwardProj;
                        bestLat = lateralDist;
                        bestAim = aimAngle;
                        const crossProduct = dx * sinA - dy * cosA;
                        bestSign = (crossProduct <= 0) ? 1 : -1;
                        bestUrgent = (charge >= 0.45) || (enemy._dbOffenseState === 'AIM');
                    }
                }
            }

            if (closestEnemy) {
                _scratchAimThreat.enemy = closestEnemy;
                _scratchAimThreat.distance = closestDist;
                _scratchAimThreat.forwardProj = bestFwd;
                _scratchAimThreat.lateralDist = bestLat;
                _scratchAimThreat.aimAngle = bestAim;
                _scratchAimThreat.sideSign = bestSign;
                _scratchAimThreat.isUrgent = bestUrgent;
                return _scratchAimThreat;
            }

            return null;
        },

        /**
         * Execute evasive swimming side-to-side and slightly forwards/backwards away from an
         * anticipated enemy shot trajectory (never retreating toward the back of the court).
         */
        executeAvoidanceFromEnemyAim: function(bot, threat, dt, arenaW, arenaH, cx, isHomeLeft) {
            _applyWeaveAimAvoidance(this, bot, threat.aimAngle, threat.sideSign, threat.lateralDist, dt, arenaW, arenaH, cx, isHomeLeft, 1.0);
        },

        /**
         * Detect any enemy whale holding a dodgeball and facing toward this bot's general direction.
         * Zero-allocation via static _scratchArmedFacing.
         */
        detectArmedFacingEnemy: function(bot, maxRange = 1150) {
            if (!bot || bot.isDead || bot.isAiDazeLocked) return null;
            const list = (typeof entities !== 'undefined') ? entities : [];
            const myTeam = bot.jerseyTeam || bot.team || 0;

            let closestEnemy = null;
            let closestDist = Infinity;
            let bestDot = 0;
            let bestAwayX = 0;
            let bestAwayY = 0;
            let bestSide = 1;

            for (let i = 0; i < list.length; i++) {
                const enemy = list[i];
                if (!enemy || enemy === bot || enemy.isDead || !enemy.heldDodgeball) continue;
                const enemyTeam = enemy.jerseyTeam || enemy.team || 0;
                if (enemyTeam === myTeam && myTeam !== 0) continue;

                const dx = bot.x - enemy.x;
                const dy = bot.y - enemy.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < 40 || dist > maxRange) continue;

                const ux = dx / dist;
                const uy = dy / dist;
                const cosA = Math.cos(enemy.angle);
                const sinA = Math.sin(enemy.angle);
                const dotFacing = cosA * ux + sinA * uy;

                if (dotFacing >= 0.72 && dist < closestDist) {
                    closestDist = dist;
                    closestEnemy = enemy;
                    bestDot = dotFacing;
                    bestAwayX = ux;
                    bestAwayY = uy;
                    const cross = dx * sinA - dy * cosA;
                    bestSide = (cross <= 0) ? 1 : -1;
                }
            }

            if (closestEnemy) {
                _scratchArmedFacing.enemy = closestEnemy;
                _scratchArmedFacing.distance = closestDist;
                _scratchArmedFacing.dotFacing = bestDot;
                _scratchArmedFacing.awayX = bestAwayX;
                _scratchArmedFacing.awayY = bestAwayY;
                _scratchArmedFacing.sideSign = bestSide;
                return _scratchArmedFacing;
            }
            return null;
        },

        /**
         * Weave side-to-side and slightly forwards/backwards when an armed enemy is facing this bot's direction.
         */
        applySlowRetreatFromArmedEnemy: function(bot, armedThreat, dt, arenaW, arenaH, cx, isHomeLeft, scale = 1.0) {
            if (!bot || !armedThreat || !armedThreat.enemy) return;
            const enemy = armedThreat.enemy;
            const latDist = armedThreat.distance * Math.sqrt(Math.max(0, 1.0 - armedThreat.dotFacing * armedThreat.dotFacing));
            _applyWeaveAimAvoidance(this, bot, enemy.angle, armedThreat.sideSign, latDist, dt, arenaW, arenaH, cx, isHomeLeft, scale * 0.92);
        },

        /**
         * Slowly avoid clumping with friendly teammates via gentle separation drift.
         */
        applyTeammateAvoidance: function(bot, dt) {
            if (!bot || bot.isDead) return;
            const list = (typeof entities !== 'undefined') ? entities : [];
            const myTeam = bot.jerseyTeam || bot.team;
            if (!myTeam) return;

            const sepDist = Math.max(220, this.TEAMMATE_SEPARATION_DIST || 220);
            const isCommittedAimOrPickup = Boolean(bot._dbOffenseState === 'AIM' || bot._dbOffenseState === 'SPIN' || bot._dbRetrievalTarget);
            let sepVx = 0;
            let sepVy = 0;
            let nearestDist = Infinity;
            let nearestDx = 0;
            let nearestDy = 0;

            for (let i = 0; i < list.length; i++) {
                const ally = list[i];
                if (!ally || ally === bot || ally.isDead) continue;
                const allyTeam = ally.jerseyTeam || ally.team;
                if (allyTeam !== myTeam) continue;

                const dx = bot.x - ally.x;
                const dy = bot.y - ally.y;
                const d = Math.sqrt(dx * dx + dy * dy);

                if (d > 0 && d < sepDist) {
                    const force = (sepDist - d) / sepDist;
                    const smoothForce = force * (0.45 + 0.55 * force);
                    const push = smoothForce * 135 * dt;
                    sepVx += (dx / d) * push;
                    sepVy += (dy / d) * push;

                    if (d < nearestDist) {
                        nearestDist = d;
                        nearestDx = dx;
                        nearestDy = dy;
                    }
                }
            }

            if (sepVx !== 0 || sepVy !== 0) {
                bot.vx += sepVx;
                bot.vy += sepVy;
                if (!isCommittedAimOrPickup && nearestDist < 110) {
                    const awayAngle = Math.atan2(nearestDy, nearestDx);
                    bot.targetAngle = this.lerpAngle(bot.targetAngle, awayAngle, 0.05);
                }
            }
        }
        });
    }
    if (typeof module === 'object' && module.exports) module.exports = attach;
    else if (root.AIDodgeball) attach(root.AIDodgeball);
    else root._attachAIDodgeballDefense = attach;
}(typeof self !== 'undefined' ? self : this));
