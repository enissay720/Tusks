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
        this._tuskSwipeTimer = 0;
        this._tuskSwipeDuration = 0;
        this._tuskSwipePhase = 0;
        this._tuskSwipeFreq = 11.5;
        this._tuskSwipeAmp = 0.90;
        this._tuskSwipeDir = 1;
        this._tuskSwipeCooldown = 0.4 + Math.random() * 0.8;
        this._tuskSwipeCrampedCheckTimer = 0;
        this._acroType = null;      // null | 'BARREL_ROLL' | 'SPIN_PIROUETTE' | 'CORKSCREW_FEINT' | 'WHIP_BACKFLIP'
        this._acroTimer = 0;
        this._acroDuration = 0;
        this._acroCooldown = 0.8 + Math.random() * 1.4;
        this._acroSide = (Math.random() < 0.5) ? -1 : 1;
        this._acroBaseAngle = this.angle;
        this._acroRollVisual = 0;   // 0..1 visual roll/flip progress
        this._aiConcussTarget = null;
        this._aiConcussFollowupsLeft = 0;
        this._aiConcussWindowTimer = 0;
        this.dashWindupTimer = 0;
        this.dashWindupDuration = 0;
        this.dashLockedHeading = 0;
        this.retractWindupTimer = 0;
        this.retractWindupDuration = 0;
        this.retractLockedHeading = 0;
        this.dashTelegraphType = 'none'; // 'none' | 'forward' | 'reverse' | 'sideways'
        this.dashTelegraphSide = 0;      // -1 (left) | 0 | 1 (right)
        this.dashTelegraphProgress = 0;  // 0..1 windup continuum
        this.mineScaredProgress = 0;     // 0..1 startled eye reaction near armed Mini Mines
        this._pendingDashDirX = 0;
        this._pendingDashDirY = 0;
        this._hasPendingDashDir = false;
        this.dazeValue = 0;
        this.dazeHoldTimer = 0;
        this.dazeEyeClosure = 0; // 0 = open (<30%), 0..1 = squinting (30..80%), 1 = closed (>=80%)
        this.isDazedFaceActive = false;
        this.isAiDazeLocked = false;
        this.aiToneLossTimer = 0; // >0 when hit with >=40 daze: AI loses muscle tone & stops inputting movement for 0.4..0.8s
        this.disorientTimer = 0;
        this.dazeEffectFadeTimer = 0;
        this.baseMistakeChance = 0.08;
        this.aiMistakeChanceBonus = 0;
        this.aiEffectiveMistakeChance = 0.08;
        this.aiReactionTimeBase = 0.16 + Math.random() * 0.16; // 160-320ms
        this.aiAttentionCap = 3;
        this._aiSimTime = 0;
        this._aiReactionReadyAt = 0;
        this._aiHesitationTimer = 0;
        this._aiMistakeCooldown = 0;
        this._aiMistakeActive = null;
        this._aiMistakeTimer = 0;
        this._aiMistakeAngleOffset = 0;
        this._aiLastMistakeType = null;
        this._aiLastThreatRef = null;
        this._aiLastThreatDash = false;
        this._aiLastThreatVx = 0;
        this._aiLastThreatVy = 0;
        this._aiPerceivedTargetRef = null;
        this._aiPerceivedTargetX = 0;
        this._aiPerceivedTargetY = 0;
        this._aiPerceivedTargetVx = 0;
        this._aiPerceivedTargetVy = 0;
        this._aiPerceivedRefreshAt = 0;
        this._aiSparState = 'SPACING'; // 'SPACING' | 'PROBE' | 'SIDEDASH' | 'BACKSTRAFE' | 'DISENGAGE'
        this._aiSparTimer = 0;
        this._aiSparSide = (Math.random() < 0.5) ? -1 : 1;
        this._aiSparFeintPhase = Math.random() * Math.PI * 2;
        this._aiLastDashWindupAt = -99;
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

        // Modular grabbable item state (Mini Mine, future throwables)
        this.heldItem = null;
        this.heldItemFlipper = null; // 'left' | 'right'
        this.heldItemGrabAnim = 0.0;
        this.heldItemThrowAnim = 0.0;
        this.heldItemThrowFlipper = null;
        this.heldItemThrowAnimTimer = 0.0;
        this.heldItemThrowAnimDuration = 0.55;
        this.heldItemThrowAnimStrength = 0.0;
        this.heldItemCharge = 0.0;
        this.lastThrownItem = null;
        this._prevItemGrabDown = false;
        this._prevLmbGrabDown = false;
        this._prevRtGrabDown = false;
        this._heldItemInputSource = null;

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
            this.heldItemThrowAnimTimer = 0.0;
            this.heldItemThrowAnimStrength = 0.0;
            this.heldItemThrowFlipper = null;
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

        // Grabbable Item Holding Flipper (tick timers here; apply isolated override AFTER all other animations)
        if (this.heldItemGrabAnim > 0) {
            this.heldItemGrabAnim = Math.max(0.0, this.heldItemGrabAnim - dt / 0.24);
        }
        if (this.heldItemThrowAnim > 0) {
            this.heldItemThrowAnim = Math.max(0.0, this.heldItemThrowAnim - dt / 0.30);
        }
        let isolatedFinSide = null;
        let isolatedFinTarget = 1.57;
        let isolatedSpringK = 420;
        let isolatedDampingK = 36;
        if (this.heldItem && this.heldItemFlipper) {
            const holdCharge = Math.max(0.0, Math.min(0.80, this.heldItem.spinCharge !== undefined ? this.heldItem.spinCharge : (this.heldItemCharge || 0.0)));
            const normCharge = holdCharge / 0.80;
            // Starts strictly at T-pose (1.57 rad / 90 deg) and smoothly cocks back purely from charge energy (0..max 0.80)
            isolatedFinSide = this.heldItemFlipper;
            isolatedFinTarget = 1.57 - normCharge * 1.08;
            isolatedSpringK = 460;
            isolatedDampingK = 42;
        } else if (this.isPlayer && !this.heldDodgeball && !(this.heldItemThrowAnimTimer > 0)
            && typeof globalThis !== 'undefined' && globalThis.activeGrabCandidate
            && globalThis.activeGrabCandidate.state === 'idle_world'
            && globalThis.activeGrabCandidate.isGrabCandidate
            && (globalThis.activeGrabCandidate.promptAlpha || 0) > 0.02
            && typeof getWhaleFlipperWorldPos === 'function') {
            // Reach closest flipper out toward the grabbable item while its RT / LMB prompt is rendered
            const cand = globalThis.activeGrabCandidate;
            const lPos = getWhaleFlipperWorldPos(this, 'left');
            const rPos = getWhaleFlipperWorldPos(this, 'right');
            const dL = Math.hypot(cand.x - lPos.x, cand.y - lPos.y);
            const dR = Math.hypot(cand.x - rPos.x, cand.y - rPos.y);
            const reachSide = (dL <= dR) ? 'left' : 'right';
            const sideSign = reachSide === 'left' ? -1 : 1;
            const sock = reachSide === 'left' ? lPos : rPos;
            const toX = cand.x - sock.sockX;
            const toY = cand.y - sock.sockY;
            const toLen = Math.hypot(toX, toY) || 1;
            const fx = Math.cos(this.angle || 0), fy = Math.sin(this.angle || 0);
            const sNx = -fy * sideSign, sNy = fx * sideSign;
            const backComp = -(toX / toLen) * fx - (toY / toLen) * fy;
            const latComp = Math.max(0.05, (toX / toLen) * sNx + (toY / toLen) * sNy);
            const desiredFinAng = Math.atan2(latComp, backComp);
            isolatedFinSide = reachSide;
            isolatedFinTarget = Math.max(0.44, Math.min(2.70, desiredFinAng));
            isolatedSpringK = 360;
            isolatedDampingK = 32;
        } else if (this.heldItemThrowAnimTimer > 0 && this.heldItemThrowFlipper) {
            const animDuration = this.heldItemThrowAnimDuration || 0.55;
            const strength = Math.max(0.0, Math.min(1.0, this.heldItemThrowAnimStrength || 0.0));
            const elapsed = Math.max(0.0, animDuration - this.heldItemThrowAnimTimer);
            const p = Math.max(0.0, Math.min(1.0, elapsed / animDuration));

            this.heldItemThrowAnimTimer = Math.max(0.0, this.heldItemThrowAnimTimer - dt);
            if (this.heldItemThrowAnimTimer <= 0.0) {
                this.heldItemThrowAnimStrength = 0.0;
            }

            if (strength > 0.001) {
                const mode = this.heldItemThrowMode || 'throw';
                const baseOther = (this.heldItemThrowFlipper === 'left') ? targetL : targetR;
                let throwAngle = 1.57;
                if (mode === 'toss_side') {
                    // Gentle outward side flick from T-pose (slight nudge forward -> casual flick back/out -> settle)
                    const windPos = 1.66;
                    const flickPos = 1.12;
                    if (p < 0.24) {
                        const u = p / 0.24;
                        throwAngle = 1.57 + (windPos - 1.57) * (1.0 - Math.pow(1.0 - u, 2));
                    } else if (p < 0.58) {
                        const u = (p - 0.24) / 0.34;
                        const smooth = 0.5 - 0.5 * Math.cos(u * Math.PI);
                        throwAngle = windPos + (flickPos - windPos) * smooth;
                    } else {
                        const u = (p - 0.58) / 0.42;
                        const smooth = u * u * (3.0 - 2.0 * u);
                        throwAngle = flickPos + (baseOther - flickPos) * smooth;
                    }
                    isolatedSpringK = p < 0.58 ? 310 : 220;
                    isolatedDampingK = p < 0.58 ? 26 : 22;
                } else if (mode === 'toss_front') {
                    // Gentle underhand forward toss from T-pose (tiny dip back -> soft push forward -> settle)
                    const windPos = 1.44;
                    const pushPos = 2.08;
                    if (p < 0.24) {
                        const u = p / 0.24;
                        throwAngle = 1.57 + (windPos - 1.57) * (1.0 - Math.pow(1.0 - u, 2));
                    } else if (p < 0.58) {
                        const u = (p - 0.24) / 0.34;
                        const smooth = 0.5 - 0.5 * Math.cos(u * Math.PI);
                        throwAngle = windPos + (pushPos - windPos) * smooth;
                    } else {
                        const u = (p - 0.58) / 0.42;
                        const smooth = u * u * (3.0 - 2.0 * u);
                        throwAngle = pushPos + (baseOther - pushPos) * smooth;
                    }
                    isolatedSpringK = p < 0.58 ? 310 : 220;
                    isolatedDampingK = p < 0.58 ? 26 : 22;
                } else {
                    const startCock = 1.57 - strength * 1.08;
                    const forwardPeak = 1.57 + strength * 1.12;
                    const followSweep = 1.57 - strength * 0.90;
                    if (p < 0.22) {
                        const u = p / 0.22;
                        const easeOut = 1.0 - Math.pow(1.0 - u, 3);
                        throwAngle = startCock + (forwardPeak - startCock) * easeOut;
                    } else if (p < 0.58) {
                        const u = (p - 0.22) / 0.36;
                        const smooth = 0.5 - 0.5 * Math.cos(u * Math.PI);
                        throwAngle = forwardPeak + (followSweep - forwardPeak) * smooth;
                    } else {
                        const u = (p - 0.58) / 0.42;
                        const smooth = u * u * (3.0 - 2.0 * u);
                        throwAngle = followSweep + (baseOther - followSweep) * smooth;
                    }
                    isolatedSpringK = p < 0.58 ? 420 : 260;
                    isolatedDampingK = p < 0.58 ? 28 : 22;
                }
                isolatedFinSide = this.heldItemThrowFlipper;
                isolatedFinTarget = throwAngle;
            }
            if (this.heldItemThrowAnimTimer <= 0.0) {
                this.heldItemThrowFlipper = null;
                this.heldItemThrowMode = null;
            }
        }

        // Diegetic Pre-Dash Telegraph Flipper Sweep (single smoothstep continuum 0..1)
        const telType = this.dashTelegraphType;
        const telProg = Math.max(0.0, Math.min(1.0, Number(this.dashTelegraphProgress) || 0.0));
        if (telType && telType !== 'none' && telProg > 0.001) {
            const ease = telProg * telProg * (3.0 - 2.0 * telProg);
            let goalL = 1.57;
            let goalR = 1.57;
            if (telType === 'forward') {
                // Both flippers sweep outward and angle forward toward the tusk
                goalL = 2.42;
                goalR = 2.42;
            } else if (telType === 'reverse') {
                // Both flippers animate in the opposite direction (swept back toward tail)
                goalL = 0.70;
                goalR = 0.70;
            } else if (telType === 'sideways') {
                // Asymmetric sweep: lead-side flipper flares forward/out; trailing flipper tucks back
                const side = (this.dashTelegraphSide >= 0) ? 1 : -1;
                if (side > 0) {
                    goalR = 2.38;
                    goalL = 0.80;
                } else {
                    goalL = 2.38;
                    goalR = 0.80;
                }
            }
            targetL = targetL * (1.0 - ease) + goalL * ease;
            targetR = targetR * (1.0 - ease) + goalR * ease;
            springK = Math.max(springK, 920);
            dampingK = Math.max(dampingK, 52);
        }

        // Acrobatic Flipper Banking / Whip (when not overridden by dash telegraph)
        const acroType = (!this.isDead && this._acroType) ? this._acroType : null;
        const acroProg = Math.max(0.0, Math.min(1.0, Number(this._acroRollVisual) || 0.0));
        if (acroType && !(telType && telType !== 'none' && telProg > 0.001)) {
            const acroWave = Math.sin(acroProg * Math.PI);
            if (acroType === 'BARREL_ROLL') {
                const bank = (this._acroSide >= 0 ? 1 : -1) * Math.sin(acroProg * Math.PI * 2.0) * 0.72;
                targetL = 1.57 + bank;
                targetR = 1.57 - bank;
                springK = Math.max(springK, 420);
                dampingK = Math.max(dampingK, 26);
            } else if (acroType === 'SPIN_PIROUETTE') {
                const side = (this._acroSide >= 0 ? 1 : -1);
                targetL = 1.57 + side * 0.75 * acroWave;
                targetR = 1.57 - side * 0.75 * acroWave;
                springK = Math.max(springK, 380);
                dampingK = Math.max(dampingK, 24);
            } else if (acroType === 'CORKSCREW_FEINT') {
                const weave = Math.sin(acroProg * Math.PI * 3.0) * 0.52;
                targetL = 1.57 + weave;
                targetR = 1.57 - weave;
                springK = Math.max(springK, 320);
                dampingK = Math.max(dampingK, 22);
            } else if (acroType === 'WHIP_BACKFLIP') {
                const tuck = 0.78 * acroWave;
                targetL = 1.57 + tuck;
                targetR = 1.57 + tuck;
                springK = Math.max(springK, 400);
                dampingK = Math.max(dampingK, 26);
            }
        }

        const springKL = (isolatedFinSide === 'left') ? isolatedSpringK : springK;
        const dampingKL = (isolatedFinSide === 'left') ? isolatedDampingK : dampingK;
        const springKR = (isolatedFinSide === 'right') ? isolatedSpringK : springK;
        const dampingKR = (isolatedFinSide === 'right') ? isolatedDampingK : dampingK;
        if (isolatedFinSide === 'left') targetL = isolatedFinTarget;
        else if (isolatedFinSide === 'right') targetR = isolatedFinTarget;

        const stepCap = (telType && telType !== 'none' && telProg > 0.001) ? 0.008 : 0.016;
        const subSteps = Math.max(1, Math.ceil(dt / stepCap));
        const subDt = dt / subSteps;
        for (let s = 0; s < subSteps; s++) {
            this.finVelLeft = (this.finVelLeft || 0) + (targetL - this.finAngleLeft) * springKL * subDt - (this.finVelLeft || 0) * dampingKL * subDt;
            this.finAngleLeft = (this.finAngleLeft || 0) + this.finVelLeft * subDt;

            this.finVelRight = (this.finVelRight || 0) + (targetR - this.finAngleRight) * springKR * subDt - (this.finVelRight || 0) * dampingKR * subDt;
            this.finAngleRight = (this.finAngleRight || 0) + this.finVelRight * subDt;
        }

        // Safety clamps: guarantees flipper always points safely out into water (between 25° and 155°)
        this.finAngleLeft = Math.max(0.44, Math.min(2.70, this.finAngleLeft));
        this.finAngleRight = Math.max(0.44, Math.min(2.70, this.finAngleRight));
    }

    /**
     * Computes bonus AI mistake probability from the 0..100 daze continuum:
     * +0.2% (+0.002) per 1 point of dazeValue.
     */
    getAiMistakeChanceBonus() {
        const daze = Math.max(0, Math.min(100, Number(this.dazeValue) || 0));
        return daze * 0.002;
    }

    /**
     * Effective AI mistake chance clamped strictly to [0, 1]:
     * clamp(baseMistakeChance + dazeValue * 0.002, 0, 1).
     */
    getEffectiveAiMistakeChance(baseChance) {
        const base = (typeof baseChance === 'number' && Number.isFinite(baseChance))
            ? baseChance
            : ((typeof this.baseMistakeChance === 'number' && Number.isFinite(this.baseMistakeChance)) ? this.baseMistakeChance : 0.08);
        return Math.max(0, Math.min(1, base + this.getAiMistakeChanceBonus()));
    }

    /**
     * Clears all diegetic pre-dash telegraph state.
     */
    clearDashTelegraph() {
        this.dashTelegraphType = 'none';
        this.dashTelegraphSide = 0;
        this.dashTelegraphProgress = 0;
        this._pendingDashDirX = 0;
        this._pendingDashDirY = 0;
        this._hasPendingDashDir = false;
    }

    /**
     * Keeps derived daze threshold flags synchronized with dazeValue:
     * - isDazedFaceActive: true when dazeValue >= 50 (clears when < 50)
     * - isAiDazeLocked: true for AI whales strictly while aiToneLossTimer > 0 (triggered by any hit dealing >= 40 daze)
     * - aiMistakeChanceBonus: dazeValue * 0.002 (+0.2% per daze point)
     */
    _syncDazeFlags() {
        if (this.isDead) {
            this.isDazedFaceActive = false;
            this.isAiDazeLocked = false;
            this.aiToneLossTimer = 0;
            this.aiMistakeChanceBonus = 0;
            this.aiEffectiveMistakeChance = Math.max(0, Math.min(1, Number(this.baseMistakeChance) || 0.08));
            return;
        }
        const daze = Math.max(0, Math.min(100, Number(this.dazeValue) || 0));
        this.dazeValue = daze;
        this.isDazedFaceActive = (daze >= 50);
        this.isAiDazeLocked = (!this.isPlayer && (this.aiToneLossTimer || 0) > 0);
        this.aiMistakeChanceBonus = daze * 0.002;
        this.aiEffectiveMistakeChance = this.getEffectiveAiMistakeChance();
    }

    /**
     * Adds daze to the [0, 100] continuum and extends the hold timer:
     * Baseline 1.0s at dazeValue <= 10, plus 0.15s per 10 points above 10, capped at 80 (2.05s max).
     * Any single hit dealing >= 40 daze causes AI whales to lose all tone for 0.4s..0.8s.
     */
    addDaze(amount) {
        if (this.isDead) return 0;
        const delta = Number(amount) || 0;
        if (delta <= 0) {
            this._syncDazeFlags();
            return this.dazeValue;
        }
        const prev = Math.max(0, Math.min(100, Number(this.dazeValue) || 0));
        const next = Math.max(0, Math.min(100, prev + delta));
        this.dazeValue = next;
        const holdBasis = Math.min(80, next);
        let holdDuration = 1.0 + Math.max(0, (holdBasis - 10) / 10) * 0.15;
        if (next > 50) {
            holdDuration *= 0.85; // 15% shorter hold timer before daze regresses above 50
        }
        this.dazeHoldTimer = Math.max(this.dazeHoldTimer || 0, holdDuration);
        if (!this.isPlayer && delta >= 40) {
            const toneLossDur = 0.4 + Math.random() * 0.4;
            this.aiToneLossTimer = Math.max(this.aiToneLossTimer || 0, toneLossDur);
            this.dashWindupTimer = 0;
            this.retractWindupTimer = 0;
            if (typeof this.clearDashTelegraph === 'function') this.clearDashTelegraph();
        }
        if (next >= 80) {
            this.dazeEyeClosure = 1.0;
        }
        this._syncDazeFlags();
        this.dazeEffectFadeTimer = next / 100.0;
        return next;
    }

    /**
     * Applies hit-sourced daze with the global 20% reduction (x0.80).
     */
    addDazeHit(amount) {
        return this.addDaze((Number(amount) || 0) * 0.80);
    }

    /**
     * Advances daze hold timer and continuum decay (10 points per 0.7s after hold expires).
     */
    updateDaze(dt) {
        const stepDt = (dt > 0) ? dt : 0;
        if (this.isDead) {
            this.clearDaze();
            return;
        }
        const daze = Math.max(0, Math.min(100, Number(this.dazeValue) || 0));
        this.dazeValue = daze;
        if (this.dazeHoldTimer > 0) {
            this.dazeHoldTimer = Math.max(0, this.dazeHoldTimer - stepDt);
        } else if (daze > 0) {
            this.dazeValue = Math.max(0, daze - (10.0 / 0.7) * stepDt);
        }
        if (this.aiToneLossTimer > 0) {
            this.aiToneLossTimer = Math.max(0, this.aiToneLossTimer - stepDt);
        }
        this._syncDazeFlags();
        // Smooth daze eyelid continuum:
        //   < 30%  : open (0.0)
        //   30-80% : progressive squint (0..1)
        //   >= 80% : fully closed (1.0)
        //   falling under 80% : eyes reopen slowly (0.45 / sec)
        const effDaze = this.dazeValue;
        const targetClosure = (effDaze >= 80) ? 1.0 : (effDaze <= 30 ? 0.0 : (effDaze - 30.0) / 50.0);
        const curClosure = Math.max(0.0, Math.min(1.0, Number(this.dazeEyeClosure) || 0.0));
        if (effDaze >= 80) {
            this.dazeEyeClosure = 1.0;
        } else if (targetClosure > curClosure) {
            this.dazeEyeClosure = Math.min(targetClosure, curClosure + stepDt * 3.5);
        } else if (targetClosure < curClosure) {
            this.dazeEyeClosure = Math.max(targetClosure, curClosure - stepDt * 0.45);
        } else {
            this.dazeEyeClosure = targetClosure;
        }
        this.dazeEffectFadeTimer = this.getDazeEffectStrength();
        this.disorientTimer = 0;
    }

    /**
     * Immediately resets all daze continuum state and threshold flags.
     */
    clearDaze() {
        this.dazeValue = 0;
        this.dazeHoldTimer = 0;
        this.dazeEyeClosure = 0;
        this.isDazedFaceActive = false;
        this.isAiDazeLocked = false;
        this.aiToneLossTimer = 0;
        this.aiMistakeChanceBonus = 0;
        this.aiEffectiveMistakeChance = Math.max(0, Math.min(1, Number(this.baseMistakeChance) || 0.08));
        this.disorientTimer = 0;
        this.dazeEffectFadeTimer = 0;
    }

    /**
     * Global daze visual/audio strength (0..1): strictly normalized dazeValue / 100.
     */
    getDazeEffectStrength() {
        if (this.isDead) return 0.0;
        const clamped = Math.max(0, Math.min(100, Number(this.dazeValue) || 0));
        return clamped / 100.0;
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
