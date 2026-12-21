// Context Steering & Narwhal Core Class (Constructor, Blowhole, Fin Physics)
function computeContextSteeringHeading(ent, desiredAngle) {
    if (!aiPathfindingEnabled || obstacles.length === 0 || (typeof aiDifficulty !== 'undefined' && aiDifficulty === 'simple')) return desiredAngle;

    const curSpeed = Math.hypot(ent.vx, ent.vy);
    const lookahead = Math.max(120, Math.min(380, aiPathLookahead + curSpeed * 0.35));
    const bodyR = ent.baseWidth * 0.55;

    let nearestObs = null;
    let nearestDist = Infinity;
    const candidates = (typeof getNearbyObstacles === 'function') ? getNearbyObstacles(ent.x, ent.y, lookahead + 120) : obstacles;
    for (let obs of candidates) {
        const obsR = (obs.type === 'wall' || obs.type === 'ship') ? Math.max(obs.width, obs.height) * 0.55 : obs.radius;
        const d = dist(ent.x, ent.y, obs.x, obs.y) - obsR;
        if (d < lookahead && d < nearestDist) {
            nearestDist = d;
            nearestObs = obs;
        }
    }

    if (!nearestObs) return desiredAngle;

    const whiskers = [
        { offset: 0 },
        { offset: -0.52 },
        { offset: 0.52 },
        { offset: -1.05 },
        { offset: 1.05 }
    ];

    let centerCollides = false;
    let bestClearAngle = desiredAngle;

    for (let w of whiskers) {
        const ang = desiredAngle + w.offset;
        const testD = nearestDist < 50 ? (lookahead * 0.45) : lookahead;
        const tx = ent.x + Math.cos(ang) * testD;
        const ty = ent.y + Math.sin(ang) * testD;

        const hit = nearestObs.resolveCircleCollision(tx, ty, bodyR);
        if (hit) {
            if (w.offset === 0) centerCollides = true;
        } else {
            if (centerCollides) {
                bestClearAngle = ang;
                break;
            }
        }
    }

    if (centerCollides) {
        const normalAng = Math.atan2(ent.y - nearestObs.y, ent.x - nearestObs.x);
        const tangentSign = Math.sin(bestClearAngle - normalAng) >= 0 ? 1 : -1;
        const tangentAng = normalAng + tangentSign * (Math.PI / 2);
        return lerpAngle(bestClearAngle, tangentAng, 0.45);
    }

    return desiredAngle;
}

class Narwhal {
    constructor(isPlayer, x, y, name, archetypeKey = 'DEFAULT', isRobo = false, team = 0) {
        this.isPlayer = isPlayer;
        this.isRobo = isRobo;
        this.name = name;
        this.team = team;
        this.isManual = false;
        this.isNoAI = false;
        this.tier = isRobo ? 1 : 0;

        this.isReinforcementAI = false;
        this.despawnTimer = null;
        this.maxDespawnTimer = advReinforceLifespan;
        this.fadeAlpha = 1.0;
        this.floorDepth = 0; // Unified depth-illusion coordinate (0 = active play plane, 100 = seabed)
        this._isEvacuatingMine = false;

        this.health = 1;
        this.maxHealth = 1;
        this.hitGraceTimer = 0;
        this.protectionTimer = 0;

        this.isMothership = false;
        this.isAlert = false;
        this.alertPulseTimer = 0;
        this.antennaNodes = [];
        this.parentMothership = null;
        this.droneSpawnerTimer = 0;
        this.totalRobosSpawned = 0;
        this.maxTotalRobosSpawned = advMothershipActiveCap;

        this.isZombie = false;
        this.isPatientZero = false;
        this.isTransforming = false;
        this.transformTimer = 0;
        this.transformDuration = 2.4;
        this.transformOriginalColor = null;
        this.zombieProfile = null;
        this.hasStumpRolled = false;
        this.hasPermanentStump = false;
        this.visceraNodes = [];

        this.level = 1;
        this.kills = 0;
        this.isDead = false;
        this.deathFaceVariant = Math.floor(Math.random() * 4);

        this.reinforcements = 2;
        this.maxReinforcements = advMaxReinforce;
        this.killsTowardsReinforce = 0;
        this.fastRechargePool = 0;

        this.x = x;
        this.y = y;
        this.vx = 0;
        this.vy = 0;
        this.angle = Math.random() * Math.PI * 2;
        this.targetAngle = this.angle;
        this.angularVelocity = 0;
        this._impactSpinVel = 0;
        this.swimPhase = Math.random() * 10;
        this.invulnTimer = advSpawnInvuln;

        this.baseWidth = advBaseBodyWidth;
        this.maxTargetSegments = advBaseSegments;
        this.segmentDist = advSegmentSpacing;
        this.speedMulti = 1.0;
        this.chargeRegenMulti = 1.0;
        this.tuskLength = advBaseTuskLen;
        this.zombieTuskStyle = Math.floor(Math.random() * 6);
        this.nodes = [];

        // Organic Tusk Decal System (v1 slight tip, v2 moderate, v3 severe + multi-color stains)
        this.tuskDecalLevel = 0;           // 0: clean, 1: slight, 2: moderate, 3: severe
        this.tuskDecalDisplayLevel = 0.0;  // smoothly animated level for regression
        this.tuskDecalTimer = 0.0;         // 5.0 seconds per level
        this.tuskStainColors = [];         // array of stain color strings
        this.latestPlasteredColor = null;  // fresh wet top coat plastered over lv3 decal
        this.tuskSplatterAnimTimer = 0.0;  // dynamic blood splatter impact animation timer (~0.35s)
        this.tuskFadingColor = null;       // oldest shifted-out color fading in tandem at Lv 3
        this.killsTowardsHpRegen = 0;      // 3 kills regens 1 HP mechanic

        // Per-segment Squid Ink Splotch & Head Inked Status State
        this.inkedSegments = [];
        this.isInked = false;
        this.inkedTimer = 0.0;
        this._hasActiveInk = false;
        this._inkShakePhase = 0.0;
        this._inkShakeBaseAngle = this.angle;
        this._inkShakeWanderTimer = 0.0;
        this._inkAvoidRolledSquid = null;
        this._inkAvoidRolledSeq = -1;
        this._inkAvoidTimer = 0.0;
        this._inkAvoidAngle = this.angle;

        // Tusk Slipstream Crescent Ribbon Tracking (Ring Buffer)
        this.slashHistory = [];
        this.prevTipX = 0;
        this.prevTipY = 0;
        this.tipSpeed = 0;
        this.clashSurgeTimer = 0;
        this.tuskClashFxCooldown = 0;
        this.hitstopFrames = 0;

        // Modular Projectile & Harpoon Whale Architecture
        this.isHarpoonWhale = false;
        this.harpoonMode = 'SHOOT'; // 'SHOOT' or 'BOOST'
        this.harpoon = null;
        this.harpoonThrashTimer = 0; // Active for 2 seconds when speared by a harpoon
        this.harpoonThrashElapsed = 0;
        this.damagedCutIndex = null; // Projectile damage: tracks intact segment boundary (segments >= damagedCutIndex are damaged tissue)
        this._prevRmbDown = false;
        this._prevLmbDown = false;
        this.jerseyNumber = null;
        this.jerseyTeam = null;

        if (this.team === 4 || archetypeKey === 'ZOMBIE') {
            this.makeZombie(false);
        } else if (this.isRobo) {
            this.color = '#888d96';
            this.name = name || 'ROBOWHALE';
            this.team = 3;
            this.archetype = { id: 'ROBO', label: 'Robo', dashChance: 0.88, jitter: 0.02, windup: 0.08, engageDist: 380 };
            this.aiRole = 'ROBO';
        } else if (typeof currentMode !== 'undefined' && currentMode === 'TDM') {
            if (this.team === 1) {
                this.color = isPlayer ? '#1e88e5' : FRIENDLY_BLUES[Math.floor(Math.random() * FRIENDLY_BLUES.length)];
                this.archetype = AI_ARCHETYPES[archetypeKey] || AI_ARCHETYPES.DEFAULT || AI_ARCHETYPES.FLANKER;
                this.aiRole = isPlayer ? 'PLAYER' : 'ALLY';
            } else if (this.team === 2) {
                this.color = ENEMY_REDS[Math.floor(Math.random() * ENEMY_REDS.length)];
                this.archetype = AI_ARCHETYPES[archetypeKey] || AI_ARCHETYPES.DEFAULT || AI_ARCHETYPES.FLANKER;
                this.aiRole = 'ENEMY';
            } else {
                this.color = isPlayer ? '#1e88e5' : NARWHAL_COLORS[Math.floor(Math.random() * NARWHAL_COLORS.length)];
                this.archetype = AI_ARCHETYPES[archetypeKey] || AI_ARCHETYPES.DEFAULT || AI_ARCHETYPES.FLANKER;
                this.aiRole = 'FFA';
            }
        } else if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') {
            this.level = 5;
            const coolList = (typeof DODGEBALL_COOL_COLORS !== 'undefined') ? DODGEBALL_COOL_COLORS : (typeof COOL_COLORS !== 'undefined' ? COOL_COLORS : ['#1e88e5', '#00acc1', '#00897b', '#43a047', '#5e35b1', '#7cb342']);
            const warmList = (typeof DODGEBALL_WARM_COLORS !== 'undefined') ? DODGEBALL_WARM_COLORS : (typeof WARM_COLORS !== 'undefined' ? WARM_COLORS : ['#e53935', '#d81b60', '#fdd835', '#fb8c00', '#6d4c41']);
            const whaleTeam = (this.team === 1 || this.team === 2) ? this.team : (isPlayer ? 1 : 2);
            this.color = (whaleTeam === 1) 
                ? coolList[Math.floor(Math.random() * coolList.length)]
                : warmList[Math.floor(Math.random() * warmList.length)];
            this.archetype = AI_ARCHETYPES[archetypeKey] || AI_ARCHETYPES.DEFAULT || AI_ARCHETYPES.FLANKER;
            this.aiRole = (this.team === 1) ? (isPlayer ? 'PLAYER' : 'ALLY') : 'ENEMY';
            this.jerseyTeam = this.team;
            if (isPlayer) this.jerseyNumber = 1;
        } else {
            // Globally, player can be any random color (except in TDM where it is always blue)
            this.color = NARWHAL_COLORS[Math.floor(Math.random() * NARWHAL_COLORS.length)];
            this.archetype = AI_ARCHETYPES[archetypeKey] || AI_ARCHETYPES.DEFAULT || AI_ARCHETYPES.FLANKER;
            this.aiRole = isPlayer ? 'PLAYER' : (this.team === 1 ? 'ALLY' : (this.team === 2 ? 'ENEMY' : 'FFA'));
        }

        this.isHealing = 0;
        this.regrowTimer = 0;
        this.xp = 0;
        this.totalXpConsumed = 0;
        this.bleedTimer = 0;
        this.bleedEmitInterval = 0;

        // Dynamic Facial Expressions & Blinking System
        this.blinkTimer = 5.0 + Math.random() * 5.0;
        this.blinkDuration = 0.14;
        this.blinkElapsed = 0;
        this.isBlinking = false;
        this.pupilOffsetX = Math.cos(this.angle) * 1.3;
        this.pupilOffsetY = Math.sin(this.angle) * 1.3;

        this.maxCharges = this.isRobo ? 3 : 1;
        this.chargeMeter = this.maxCharges;
        if (this.isRobo) {
            this.makeRobo();
        }
        this.isDashing = false;
        this.wasDashing = false;
        this.dashTimer = 0;
        this.dashSettleTimer = 0;
        this.zombiePostDashSlowTimer = 0;
        this.isRetracting = false;
        this.retractTimer = 0;
        this.retractSettleTimer = 0;
        this.lmbDashBufferTimer = 0;
        this.rmbDashBufferTimer = 0;

        this.aiTimer = 0.35 + Math.random() * 0.35;
        this.aiState = 0;
        this.aiTarget = null;
        this.eyeTarget = null;
        this.dodgeballTeammateAlpha = 1.0;
        this.aiAimJitter = 0;
        this.dashWindupTimer = 0;
        this.dashLockedHeading = 0;
        this.retractWindupTimer = 0;
        this.retractLockedHeading = 0;
        this.disorientTimer = 0;
        this.dazeEffectFadeTimer = 0;
        this.inkDisorientCooldown = 0;
        this.bumpMemoryTimer = 0;
        this.lastBumpedEntity = null;

        // Dynamic Bubble FX Timers
        this.dashBubbleAccum = 0;
        this.postDashBubbleTimer = 0;
        this.postDashAccum = 0;
        this.deathBubbleTimer = 0;
        this.deathBubbleAccum = 0;

        // Ground Silt / Mud Disturbance Tracking
        this.lastAngle = this.angle;
        this.siltTurnAccum = 0;
        this.zombieChasedTimer = 0;

        // Modular Faction State Vocalization Tracking
        this.lastPlayerAlertTime = 0;
        this.hasHowledForDash = false;

        // Pectoral Fin / Flipper Physics & State (defaults to idle straight-out angle 1.57 rad / 90°)
        this.finAngleLeft = 1.57;
        this.finAngleRight = 1.57;
        this.finVelLeft = 0;
        this.finVelRight = 0;
        const initialFlipperPhase = Math.random() * Math.PI * 2;
        this.finPhaseLeft = initialFlipperPhase;
        this.finPhaseRight = initialFlipperPhase + 0.35;
        this.finPhase = initialFlipperPhase;

        // Dodgeball attachment, spin charging, and HUD energy gauge state
        this.heldDodgeball = null;
        this.dodgeballReticleExpandTimer = 0.0;
        this.dodgeballReticleFlashTimer = 0.0;
        this.dodgeballReticleFlashElapsed = 0.0;
        this.lastThrownDodgeball = null;
        this.dodgeballBarFade = 0.0;
        this.isDodgeballCharging = false;
        this.dodgeballChargeHoldTimer = 0.0;
        this._dbHoldCharge = false;
        this._dbCancelCharge = false;
        this.lastDodgeballAngle = this.angle;
        this.lastDodgeballCharge = 0.0;
        this._lastTrackedDbCharge = 0.0;
        this._dbHudAnimElapsed = 0.0;
        this._lastDbAnchorX = undefined;
        this._lastDbAnchorY = undefined;
        this._lastDbAnchorR = undefined;
        this.ballPickupTimer = 0.0;
        this.requireNewClickToThrow = false;
        this.dodgeballDenyShakeTimer = 0.0;
        this.dodgeballDenyShakeElapsed = 0.0;
        this.dodgeballThrowAnimTimer = 0.0;
        this.dodgeballThrowAnimDuration = 0.55;
        this.dodgeballThrowAnimStrength = 0.0;

        this.nodes = [];
        this.updateStats(false);
        if (!this.nodes || this.nodes.length === 0) {
            this.buildInitialSpine();
        }
        ensureEntityVisualVariant(this);
    }

    getBlowholePosition() {
        if (!this.nodes || this.nodes.length === 0) {
            return { x: this.x, y: this.y, angle: this.angle };
        }
        const head = this.nodes[0];
        const n1 = this.nodes[1] || head;
        const bhX = head.x * 0.65 + n1.x * 0.35;
        const bhY = head.y * 0.65 + n1.y * 0.35;
        const spineAng = Math.atan2(head.y - n1.y, head.x - n1.x);
        return { x: bhX, y: bhY, angle: spineAng };
    }

    updateFinPhysics(dt) {
        if (!this.nodes || this.nodes.length < 2) return;

        // If dead, fins gently relax to resting neutral position (90 deg / 1.57 rad) with viscous damping
        if (this.isDead) {
            this.dodgeballThrowAnimTimer = 0.0;
            this.dodgeballThrowAnimStrength = 0.0;
            const targetRest = 1.57;
            this.finVelLeft = (this.finVelLeft || 0) + (targetRest - this.finAngleLeft) * 45 * dt - (this.finVelLeft || 0) * 12 * dt;
            this.finAngleLeft = (this.finAngleLeft || 0) + this.finVelLeft * dt;
            this.finVelRight = (this.finVelRight || 0) + (targetRest - this.finAngleRight) * 45 * dt - (this.finVelRight || 0) * 12 * dt;
            this.finAngleRight = (this.finAngleRight || 0) + this.finVelRight * dt;
            this.finAngleLeft = Math.max(0.44, Math.min(2.70, this.finAngleLeft));
            this.finAngleRight = Math.max(0.44, Math.min(2.70, this.finAngleRight));
            return;
        }

        const curSpd = Math.hypot(this.vx, this.vy);
        const paddleSpeedMulti = (typeof finPaddleSpeed !== 'undefined') ? finPaddleSpeed : 1.0;
        const isAdvFin = Boolean(this.isPlayer && this._advMoveActive);
        const advMoveMag = isAdvFin ? Math.max(0, Math.min(1, this._advMoveMag || 0)) : 1.0;
        const advAlign = isAdvFin ? (this._advAlignDot !== undefined ? this._advAlignDot : 1.0) : 1.0;
        const advIsPivoting = Boolean(isAdvFin && this._advIsPivoting);
        const advIsBacktrack = Boolean(isAdvFin && advMoveMag > 0.01 && advAlign < -0.2);
        const advIsStrafe = Boolean(isAdvFin && advMoveMag > 0.01 && Math.abs(advAlign) <= 0.65);

        let baseFreq = (this.isDashing ? 10 : (2.6 + Math.min(4.5, curSpd * 0.014))) * paddleSpeedMulti;
        if (isAdvFin && !this.isDashing) {
            const activity = Math.max(advMoveMag, Math.min(1.0, curSpd / 280));
            baseFreq = (1.1 + activity * 2.2 + Math.min(3.8, curSpd * 0.012)) * paddleSpeedMulti;
            if (advIsPivoting) {
                baseFreq = Math.max(baseFreq, 4.4 * paddleSpeedMulti);
            }
        }

        // Turning dynamics:
        // When turning LEFT -> RIGHT flipper paddles violently forwards and backwards; LEFT flipper acts as pivot/drag brake
        // When turning RIGHT -> LEFT flipper paddles violently forwards and backwards; RIGHT flipper acts as pivot/drag brake
        const turnRate = (this.angularVelocity || 0);
        const normTurn = Math.max(-1.0, Math.min(1.0, turnRate / 3.2)); // >0: turning right, <0: turning left

        let freqL = baseFreq;
        let freqR = baseFreq;
        let violentSweepAmpL = 0;
        let violentSweepAmpR = 0;

        if (normTurn > 0.04) {
            // Turning RIGHT: Left flipper paddles VIOLENTLY back and forth; right flipper acts as inside pivot/drag rudder
            const turnRight = normTurn;
            freqL = baseFreq * (1.0 + turnRight * 2.5); // rapid paddling flutter up to 3.5x
            freqR = baseFreq * Math.max(0.12, 1.0 - turnRight * 0.88); // inside flipper slows down
            violentSweepAmpL = turnRight * 0.48; // massive +0.48 rad back-and-forth excursion
        } else if (normTurn < -0.04) {
            // Turning LEFT: Right flipper paddles VIOLENTLY back and forth; left flipper acts as inside pivot/drag rudder
            const turnLeft = -normTurn;
            freqR = baseFreq * (1.0 + turnLeft * 2.5); // rapid paddling flutter up to 3.5x
            freqL = baseFreq * Math.max(0.12, 1.0 - turnLeft * 0.88); // inside flipper slows down
            violentSweepAmpR = turnLeft * 0.48; // massive +0.48 rad back-and-forth excursion
        }

        this.finPhaseLeft = (this.finPhaseLeft !== undefined ? this.finPhaseLeft : (this.finPhase || 0)) + dt * freqL;
        this.finPhaseRight = (this.finPhaseRight !== undefined ? this.finPhaseRight : ((this.finPhase || 0) + 0.35)) + dt * freqR;
        this.finPhase = this.finPhaseLeft;

        // Configurable dash & retract sweep angles (in radians)
        const dashAngleRad = ((typeof finDashAngleDeg !== 'undefined' ? finDashAngleDeg : 45) * Math.PI) / 180;
        const retractAngleRad = ((typeof finRetractAngleDeg !== 'undefined' ? finRetractAngleDeg : 135) * Math.PI) / 180;

        // Speed ratio: 0 when idle/stationary, scales up to 1.0 at cruise/dash
        const speedRatio = Math.min(1.0, curSpd / 550);

        // Fluid drag speed reaction: idle is straight out (90° / 1.57 rad); sweeps smoothly back towards dash angle
        const useFluidDrag = (typeof finFluidDragEnabled === 'undefined') || finFluidDragEnabled;
        const swimBaseAngle = useFluidDrag
            ? (1.57 - speedRatio * (1.57 - dashAngleRad))
            : 1.57;

        let targetL = swimBaseAngle;
        let targetR = swimBaseAngle;

        if (this.isRobo && this.isBoosting) {
            // Robo boosting: flippers flare outward about 10% more than T-pose (99° / 1.728 rad) instead of tucking inward
            const roboBoostAngle = 1.5708 * 1.10;
            const dashTurnL = (normTurn > 0.04) ? Math.sin(this.finPhaseLeft) * violentSweepAmpL * 0.4 : 0;
            const dashTurnR = (normTurn < -0.04) ? Math.sin(this.finPhaseRight) * violentSweepAmpR * 0.4 : 0;
            targetL = roboBoostAngle + Math.sin(this.finPhaseLeft * 2.0) * 0.02 + dashTurnL;
            targetR = roboBoostAngle + Math.sin(this.finPhaseRight * 2.0) * 0.02 + dashTurnR;
        } else if (this.isDashing) {
            // Dashing hydrodynamics: flippers sweep back at configured angle with steering adjustment
            const dashTurnL = (normTurn > 0.04) ? Math.sin(this.finPhaseLeft) * violentSweepAmpL * 0.6 : 0;
            const dashTurnR = (normTurn < -0.04) ? Math.sin(this.finPhaseRight) * violentSweepAmpR * 0.6 : 0;
            targetL = dashAngleRad + Math.sin(this.finPhaseLeft * 1.5) * 0.02 + dashTurnL;
            targetR = dashAngleRad + Math.sin(this.finPhaseRight * 1.5) * 0.02 + dashTurnR;
        } else if (this.isRetracting) {
            // Reverse dash hydrodynamics: water drag pushes flippers forward/inward along flanks (default 135° / 2.356 rad)
            targetL = retractAngleRad + Math.sin(this.finPhaseLeft * 1.3) * 0.03;
            targetR = retractAngleRad + Math.sin(this.finPhaseRight * 1.3) * 0.03;
        } else {
            // Pronounced back-and-forth aquatic paddling motion
            const useIdlePaddling = (typeof finIdlePaddlingEnabled === 'undefined') || finIdlePaddlingEnabled;
            const paddleAmpMulti = (typeof finPaddleAmplitude !== 'undefined') ? finPaddleAmplitude : 1.0;
            const basePaddleAmp = useIdlePaddling ? ((0.18 + 0.18 * speedRatio) * paddleAmpMulti) : 0;

            // Inside flipper amplitude diminishes into a stabilizing rudder posture while turning
            // Outside flipper expands into violent back-and-forth steering propulsion
            let ampL = basePaddleAmp;
            let ampR = basePaddleAmp;
            if (normTurn > 0.04) {
                ampR = basePaddleAmp * Math.max(0.18, 1.0 - normTurn * 0.82);
                ampL = (basePaddleAmp + violentSweepAmpL) * (1.0 + normTurn * 0.5);
            } else if (normTurn < -0.04) {
                const turnLeft = -normTurn;
                ampL = basePaddleAmp * Math.max(0.18, 1.0 - turnLeft * 0.82);
                ampR = (basePaddleAmp + violentSweepAmpR) * (1.0 + turnLeft * 0.5);
            }

            // Dynamic violent back-and-forth stroke: active power sweep backward and forward recovery reach
            let paddleSweepL = Math.sin(this.finPhaseLeft) * ampL - (0.24 * speedRatio);
            let paddleSweepR = Math.sin(this.finPhaseRight) * ampR - (0.24 * speedRatio);

            // Hydrodynamic steering drag: inside flipper tucks backward towards flank, outside flipper pushes out
            const turnDrag = useFluidDrag
                ? Math.max(-0.22, Math.min(0.22, turnRate * 0.06))
                : 0;

            targetL = swimBaseAngle + paddleSweepL + turnDrag;
            targetR = swimBaseAngle + paddleSweepR - turnDrag;

            if (isAdvFin) {
                if (advIsPivoting) {
                    // Pivot in place (Right Stick only): opposite-phase rowing between left and right flippers
                    const pivotAmp = (0.34 + 0.24 * Math.abs(normTurn)) * paddleAmpMulti;
                    const pivotWave = Math.sin(this.finPhaseLeft);
                    targetL = 1.57 + pivotWave * pivotAmp + turnDrag;
                    targetR = 1.57 - pivotWave * pivotAmp - turnDrag;
                } else if (advIsBacktrack) {
                    // Backtracking: reverse sculling angle angled forward to push water against travel
                    const backBlend = Math.min(1.0, Math.max(0.0, (-advAlign - 0.15) / 0.85)) * advMoveMag;
                    const scullBase = swimBaseAngle + (Math.min(retractAngleRad, 2.20) - swimBaseAngle) * (0.68 * backBlend);
                    const scullSweep = Math.sin(this.finPhaseLeft) * (ampL * 1.15);
                    targetL = scullBase + scullSweep + turnDrag;
                    targetR = scullBase + Math.sin(this.finPhaseRight) * (ampR * 1.15) - turnDrag;
                } else if (advIsStrafe) {
                    // Side strafe: asymmetric outer/inner flipper feathering and wider lateral sweep
                    const fx = Math.cos(this.angle || 0);
                    const fy = Math.sin(this.angle || 0);
                    const latDot = (-fy) * (this._advMoveX || 0) + fx * (this._advMoveY || 0);
                    const strafeWeight = (1.0 - Math.min(1.0, Math.abs(advAlign))) * advMoveMag;
                    const widen = 0.28 * strafeWeight;
                    const asym = latDot * 0.30 * strafeWeight;
                    targetL = 1.57 + Math.sin(this.finPhaseLeft) * (ampL + widen) + asym + turnDrag;
                    targetR = 1.57 + Math.sin(this.finPhaseRight) * (ampR + widen) - asym - turnDrag;
                } else if (advMoveMag < 0.05 && curSpd < 40) {
                    // Idle drift: gently relax close to neutral 90° with minimal breathing flutter
                    const idleBreath = Math.sin(this.finPhaseLeft) * (0.06 * paddleAmpMulti);
                    targetL = 1.57 + idleBreath;
                    targetR = 1.57 + idleBreath;
                }
            }
        }

        // Physical spring-damper integration with substepping for numerical stability
        let springK = 180;
        let dampingK = 18;

        // Dodgeball Flipper Throw Animation (0.55 seconds total, strength scaled by spin charge)
        if (this.dodgeballThrowAnimTimer > 0) {
            const animDuration = this.dodgeballThrowAnimDuration || 0.55;
            const strength = Math.max(0.0, Math.min(1.0, this.dodgeballThrowAnimStrength || 0.0));
            const elapsed = Math.max(0.0, animDuration - this.dodgeballThrowAnimTimer);
            const p = Math.max(0.0, Math.min(1.0, elapsed / animDuration));

            this.dodgeballThrowAnimTimer = Math.max(0.0, this.dodgeballThrowAnimTimer - dt);
            if (this.dodgeballThrowAnimTimer <= 0.0) {
                this.dodgeballThrowAnimStrength = 0.0;
            }

            if (strength > 0.001) {
                // Phase 1 [0.00, 0.22]: Whip both flippers forward toward tusk to heave/throw the ball
                // Phase 2 [0.22, 0.58]: Power follow-through sweep backward behind neutral
                // Phase 3 [0.58, 1.00]: Smooth cubic ease-out back to normal swimming flipper posture
                const forwardPeak = 1.57 + strength * 1.12;
                const followSweep = 1.57 - strength * 0.90;
                let throwAngle = 1.57;
                let throwBlend = 1.0;

                if (p < 0.22) {
                    const u = p / 0.22;
                    const easeOut = 1.0 - Math.pow(1.0 - u, 3);
                    throwAngle = 1.57 + (forwardPeak - 1.57) * easeOut;
                    throwBlend = 1.0;
                } else if (p < 0.58) {
                    const u = (p - 0.22) / 0.36;
                    const smooth = 0.5 - 0.5 * Math.cos(u * Math.PI);
                    throwAngle = forwardPeak + (followSweep - forwardPeak) * smooth;
                    throwBlend = 1.0;
                } else {
                    const u = (p - 0.58) / 0.42;
                    const smooth = u * u * (3.0 - 2.0 * u);
                    throwAngle = followSweep;
                    throwBlend = 1.0 - smooth;
                }

                targetL = targetL * (1.0 - throwBlend) + throwAngle * throwBlend;
                targetR = targetR * (1.0 - throwBlend) + throwAngle * throwBlend;
                if (p < 0.58) {
                    springK = 380;
                    dampingK = 26;
                }
            }
        }

        const subSteps = Math.max(1, Math.ceil(dt / 0.016));
        const subDt = dt / subSteps;
        for (let s = 0; s < subSteps; s++) {
            this.finVelLeft = (this.finVelLeft || 0) + (targetL - this.finAngleLeft) * springK * subDt - (this.finVelLeft || 0) * dampingK * subDt;
            this.finAngleLeft = (this.finAngleLeft || 0) + this.finVelLeft * subDt;

            this.finVelRight = (this.finVelRight || 0) + (targetR - this.finAngleRight) * springK * subDt - (this.finVelRight || 0) * dampingK * subDt;
            this.finAngleRight = (this.finAngleRight || 0) + this.finVelRight * subDt;
        }

        // Safety clamps: guarantees flipper always points safely out into water (between 25° and 155°)
        this.finAngleLeft = Math.max(0.44, Math.min(2.70, this.finAngleLeft));
        this.finAngleRight = Math.max(0.44, Math.min(2.70, this.finAngleRight));
    }

    /**
     * Global daze visual/audio strength (0..1): 1.0 while disorientTimer > 0,
     * fading smoothly to 0.0 over 1.0 second starting when disorientTimer ends.
     */
    getDazeEffectStrength() {
        if (this.isDead) return 0.0;
        if (this.disorientTimer > 0) return 1.0;
        return Math.max(0.0, Math.min(1.0, this.dazeEffectFadeTimer || 0.0));
    }

    /**
     * Normalized strength (0..1) of Squid head-ink overlay when playing as a living whale.
     * 1.0 during hold, smoothly fading out over the 1.0s dissolve/evaporate phase.
     */
    getHeadInkEffectStrength() {
        if (this.isDead || this.isSquid) return 0.0;
        const headSlot = (this.inkedSegments && this.inkedSegments.length > 0) ? this.inkedSegments[0] : null;
        if (!headSlot || !headSlot.active) return 0.0;
        if (headSlot.holdTimer > 0) return 1.0;
        const dissolveP = Math.max(0.0, Math.min(1.0, (headSlot.dissolveTimer || 0) / 1.0));
        return Math.max(0.0, 1.0 - dissolveP * dissolveP * (3.0 - 2.0 * dissolveP));
    }

    /**
     * Applies an off-center collision torque impulse so impacts (including on no-AI/passive whales)
     * rotate and tilt the head and propagate organically down the trailing spine chain.
     */
    applyCollisionTorque(hitX, hitY, forceX, forceY, scale = 1.0) {
        if (this.isDead || this.isMothership) return;
        const rx = hitX - this.x;
        const ry = hitY - this.y;
        const torque = rx * forceY - ry * forceX;
        if (torque === 0) return;

        const mass = (typeof this.getDensity === 'function') ? this.getDensity() : 1.0;
        const bodyLen = Math.max(40, (this.nodes ? this.nodes.length : 11) * (this.segmentDist || 12) * 0.55);
        const inertia = Math.max(600, mass * bodyLen * bodyLen * 0.42);
        const dAngVel = (torque / inertia) * scale;
        const maxSpin = 12.0;

        this.angularVelocity = Math.max(-maxSpin, Math.min(maxSpin, (this.angularVelocity || 0) + dAngVel));
        if (this.isPlayer) {
            this._impactSpinVel = Math.max(-maxSpin, Math.min(maxSpin, (this._impactSpinVel || 0) + dAngVel));
        }
    }

}
