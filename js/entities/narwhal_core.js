const _CONTEXT_WHISKERS = [
    { offset: 0 },
    { offset: -0.52 },
    { offset: 0.52 },
    { offset: -1.05 },
    { offset: 1.05 }
];

function _finNormAng(a) {
    if (typeof normalizeAngle === 'function') return normalizeAngle(a);
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
}

function _isMeleeCapableItem(it) {
    return Boolean(it && !it.isDead && !it.isBroken && (it.isWeapon || it.category === 'weapon')
        && !it.isTrident && !it.isJavelin && it.category !== 'trident' && it.category !== 'javelin');
}

function _toNoseAng(rawA) {
    const a = _finNormAng(rawA);
    if (Math.abs(a) < REAR_FLIPPER_MIN_FIN_ANGLE) {
        return (a >= 0) ? -MAX_REAR_FLIPPER_ARC_RAD : MAX_REAR_FLIPPER_ARC_RAD;
    }
    return (a >= 0) ? (a - Math.PI) : (a + Math.PI);
}

function _flipperArcErr(fromAng, toAng) {
    return _toNoseAng(toAng) - _toNoseAng(fromAng);
}

function _calcCbWeightFactor(w) {
    if (!w) return 1.0;
    const mass = Math.max(0.5, Number(w.effectiveMass) || Number(w.baseMass) || 1.0);
    const comDist = Math.max(0.15, (Number(w.comRatio) || 0.35) - (Number(w.gripRatio) || 0.14));
    return 1.0 + Math.max(0.0, comDist - 0.20) * 0.90 + Math.max(0.0, Math.sqrt(mass) - 1.0) * 0.35;
}

let _lastFinSubDt = -1;
let _cachedFlipPressureDecay = 1.0;
let _cachedFlipHoldBleed = 1.0;
let _lastFinDt = -1;
let _cachedFinBlockDecay = 1.0;

function _computeWeaponArmTarget360(ent, finBodyAng, slotSide, wepItem, targetExt) {
    const sideSign = (slotSide === 'left') ? -1 : 1;
    const fx = Math.cos(finBodyAng);
    const fy = Math.sin(finBodyAng);
    let dirX = fx;
    let dirY = fy;
    let hasRawAim = false;
    let hasExplicitCursor = false;
    let cursorDist = 0;
    if (ent.weaponCursorWorldX !== null && ent.weaponCursorWorldX !== undefined
        && ent.weaponCursorWorldY !== null && ent.weaponCursorWorldY !== undefined) {
        let sockX = ent.x;
        let sockY = ent.y;
        if (typeof getWhaleFlipperWorldPos === 'function') {
            if (!ent._flipPosTargetScratch) ent._flipPosTargetScratch = { x: 0, y: 0, sockX: 0, sockY: 0, angle: 0 };
            const fp = getWhaleFlipperWorldPos(ent, slotSide, ent._flipPosTargetScratch);
            sockX = fp.sockX;
            sockY = fp.sockY;
        }
        const dx = ent.weaponCursorWorldX - sockX;
        const dy = ent.weaponCursorWorldY - sockY;
        const dLen = Math.sqrt(dx * dx + dy * dy);
        hasExplicitCursor = true;
        cursorDist = dLen;
        if (dLen > 8.0) {
            const rdx = dx / dLen;
            const rdy = dy / dLen;
            const sRaw = Math.max(0.0, Math.min(1.0, (dLen - 8.0) / 24.0));
            const sW = sRaw * sRaw * (3.0 - 2.0 * sRaw);
            const bx = fx + (rdx - fx) * sW;
            const by = fy + (rdy - fy) * sW;
            const bLen = Math.sqrt(bx * bx + by * by);
            if (bLen > 0.001) {
                dirX = bx / bLen;
                dirY = by / bLen;
            } else {
                dirX = fx;
                dirY = fy;
            }
            hasRawAim = true;
        } else {
            dirX = fx;
            dirY = fy;
            hasRawAim = true;
        }
    } else if (ent.hasWeaponAimDir) {
        const ax = ent.weaponAimDirX || 0;
        const ay = ent.weaponAimDirY || 0;
        const aLen = Math.sqrt(ax * ax + ay * ay);
        if (aLen > 0.001) {
            dirX = ax / aLen;
            dirY = ay / aLen;
            hasRawAim = true;
        }
    }
    let isAimInputNull = false;
    let cursorNoseRaw = WEAPON_FLIPPER_MIN_NOSE_RAD;
    let cockBackActive = false;
    let cockBackAlphaTarget = 0;
    let cockBackBlendTarget = 0;
    const prevRearNull = (slotSide === 'left') ? Boolean(ent._leftFlipperRearNullLatch) : Boolean(ent._rightFlipperRearNullLatch);
    const prevCbLatched = (slotSide === 'left') ? Boolean(ent._leftFlipperCbLatched) : Boolean(ent._rightFlipperCbLatched);
    if (hasRawAim) {
        const rawCursorAngle = Math.atan2(dirY, dirX);
        const deltaCursor = _finNormAng(rawCursorAngle - finBodyAng);
        const absDelta = Math.abs(deltaCursor);
        const rearNullThresh = prevRearNull ? (MAX_REAR_FLIPPER_ARC_RAD - 0.16) : MAX_REAR_FLIPPER_ARC_RAD;
        if (absDelta > rearNullThresh) {
            isAimInputNull = true;
            cursorNoseRaw = WEAPON_FLIPPER_MIN_NOSE_RAD;
        } else {
            let cursorNose = sideSign * deltaCursor;
            if (hasExplicitCursor && cursorDist <= 8.0) cursorNose = 0;
            cursorNoseRaw = Math.max(-MAX_REAR_FLIPPER_ARC_RAD, Math.min(MAX_REAR_FLIPPER_ARC_RAD, cursorNose));
            const cbAngLimit = prevCbLatched ? (WEAPON_FLIPPER_MAX_NOSE_RAD - 0.06) : WEAPON_FLIPPER_MAX_NOSE_RAD;
            if (hasExplicitCursor && wepItem && !wepItem.isFlail && absDelta <= cbAngLimit) {
                const sizeMulti = (typeof finSizeMultiplier !== 'undefined') ? finSizeMultiplier : 1.0;
                const extVal = (Number.isFinite(targetExt) && targetExt > 0) ? targetExt : 1.38;
                const Lf = Math.max(8, (ent.baseWidth || 28) * 0.90 * sizeMulti * extVal * 0.88);
                const wLen = Math.max(12, wepItem.worldLength || wepItem.baseWorldLength || 72);
                const wGripOff = wLen * (wepItem.gripRatio !== undefined ? wepItem.gripRatio : 0.18);
                const Lw = Math.max(12, wLen - wGripOff);
                const maxReach = Lf + Lw;
                const cbDistLimit = prevCbLatched ? (maxReach + 4.0) : maxReach;
                if (cursorDist < cbDistLimit) {
                    const dMin = Math.max(8, Math.abs(Lw - Lf));
                    const dEff = Math.max(dMin, Math.min(maxReach, cursorDist));
                    const rawCosA = (Lf * Lf + dEff * dEff - Lw * Lw) / (2.0 * Lf * dEff);
                    const cosA = Math.max(-1.0, Math.min(1.0, rawCosA));
                    cockBackAlphaTarget = Math.min(WEAPON_FLIPPER_MAX_NOSE_RAD, Math.acos(cosA));
                    const bDistRaw = Math.max(0.0, Math.min(1.0, (maxReach - cursorDist) / Math.max(18.0, maxReach * 0.22)));
                    const bDist = bDistRaw * bDistRaw * (3.0 - 2.0 * bDistRaw);
                    const bAngRaw = Math.max(0.0, Math.min(1.0, (WEAPON_FLIPPER_MAX_NOSE_RAD - absDelta) / 0.40));
                    const bAng = bAngRaw * bAngRaw * (3.0 - 2.0 * bAngRaw);
                    const bInnerRaw = Math.max(0.0, Math.min(1.0, (cursorDist - 8.0) / 14.0));
                    const bInner = 0.35 + 0.65 * (bInnerRaw * bInnerRaw * (3.0 - 2.0 * bInnerRaw));
                    cockBackBlendTarget = bDist * bAng * bInner;
                    cockBackActive = cockBackBlendTarget > 0.005;
                }
            }
        }
    }
    const curAlpha = (slotSide === 'left')
        ? (Number.isFinite(ent._leftFlipperCockBackAlpha) ? ent._leftFlipperCockBackAlpha : 0)
        : (Number.isFinite(ent._rightFlipperCockBackAlpha) ? ent._rightFlipperCockBackAlpha : 0);
    const curBlend = (slotSide === 'left')
        ? (Number.isFinite(ent._leftFlipperCockBackBlend) ? ent._leftFlipperCockBackBlend : 0)
        : (Number.isFinite(ent._rightFlipperCockBackBlend) ? ent._rightFlipperCockBackBlend : 0);
    const cbNoseNow = Math.max(WEAPON_FLIPPER_MIN_NOSE_RAD, Math.min(WEAPON_FLIPPER_MAX_NOSE_RAD, cursorNoseRaw + curAlpha));
    const targetNose = cursorNoseRaw + (cbNoseNow - cursorNoseRaw) * curBlend;
    const targetLocalAng = _finNormAng(Math.PI - targetNose);
    if (slotSide === 'left') {
        ent.isLeftFlipperAimNull = isAimInputNull;
        ent._leftFlipperRearNullLatch = isAimInputNull;
        ent._leftFlipperCbLatched = cockBackActive;
        ent._leftFlipperCockBackActive = cockBackActive;
        ent._leftFlipperCockBackAlphaTarget = cockBackAlphaTarget;
        ent._leftFlipperCockBackBlendTarget = cockBackBlendTarget;
        ent._leftFlipperCursorNoseTarget = cursorNoseRaw;
    } else {
        ent.isRightFlipperAimNull = isAimInputNull;
        ent._rightFlipperRearNullLatch = isAimInputNull;
        ent._rightFlipperCbLatched = cockBackActive;
        ent._rightFlipperCockBackActive = cockBackActive;
        ent._rightFlipperCockBackAlphaTarget = cockBackAlphaTarget;
        ent._rightFlipperCockBackBlendTarget = cockBackBlendTarget;
        ent._rightFlipperCursorNoseTarget = cursorNoseRaw;
    }
    return targetLocalAng;
}

// Context Steering & Narwhal Core Class (Constructor, Blowhole, Fin Physics)
function computeContextSteeringHeading(ent, desiredAngle) {
    if (!aiPathfindingEnabled || obstacles.length === 0 || (typeof aiDifficulty !== 'undefined' && aiDifficulty === 'simple')) return desiredAngle;

    const curSpeed = Math.sqrt(ent.vx * ent.vx + ent.vy * ent.vy);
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

    const whiskers = _CONTEXT_WHISKERS;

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

const MAX_REAR_FLIPPER_ARC_RAD = 2.40; // ~137.5° from nose (~47.5° aft of lateral), tunable
const REAR_FLIPPER_MIN_FIN_ANGLE = Math.PI - MAX_REAR_FLIPPER_ARC_RAD; // ~0.7416 rad from straight aft
// Anatomical weapon-flipper pivot arc during cock-back: 0° straight forward along nose (finAngle = π)
// to 135° (90° lateral + 45° backwards, finAngle = π/4) for deeper cock-back & zone flexibility.
const WEAPON_FLIPPER_MIN_NOSE_RAD = 0.0;
const WEAPON_FLIPPER_MAX_NOSE_RAD = Math.PI * 0.75; // 135° (90° lateral + 45° aft)
const WEAPON_FLIPPER_MIN_FIN_ANGLE = Math.PI - WEAPON_FLIPPER_MAX_NOSE_RAD; // Math.PI / 4 (~0.7854 rad)
const WEAPON_FLIPPER_MAX_FIN_ANGLE = Math.PI - WEAPON_FLIPPER_MIN_NOSE_RAD; // Math.PI (~3.1416 rad)
const REAR_FLIPPER_TURN_TRANSFER_K = 0.55; // fraction of blocked rear-arc angular momentum transferred to body turn
const REAR_FLIPPER_STATIC_MAX_DV = 0.45; // rad/s cap on static wall overflow turn to prevent spin-launch

// Body rotation-to-movement propulsion transfer constants
const TURN_PROPULSION_FWD_GAIN = 18.0;      // px/s^2 per rad/s of effective turn effort
const TURN_PROPULSION_LAT_GAIN = 10.0;      // subtle sideways carve drift
const TURN_PROPULSION_MIN_OMEGA = 0.65;     // deadzone (rad/s) against micro-jitter
const TURN_PROPULSION_MAX_SPEED_ADD = 95;   // hard cap (px/s) on turn-induced speed bonus
const TURN_PROPULSION_COOLDOWN_DECAY = 5.5; // per-second decay when not turning
const TURN_PROPULSION_REF_OMEGA = 6.0;      // saturation reference (rad/s) for effective turn speed

// Weapon swing & knockback coupling constants
const MAX_SWING_CARVE_SPEED = 65;           // cap (px/s) preventing wiggle-dash exploits
const SWING_MIN_IMPULSE_THRESHOLD = 0.35;   // ignore tiny wrist adjustments (rad/s)
const KB_CURVE_DRIFT_GAIN = 0.42;           // lateral slip factor from omegaKnockback
const KB_STEER_SUPPRESS_THRESHOLD = 2.0;    // rad/s above which steering carve softens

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
        this.bodyAngVel = 0;
        this.omegaSteer = 0;
        this.omegaSwing = 0;
        this.omegaKnockback = 0;
        this._turnPropulsionBonus = 0;
        this._swingCarveSpeed = 0;
        this._pendingSwingFwd = 0;
        this._pendingSwingLat = 0;
        this._pendingSwingActive = false;
        this._swingPropulsionBlocked = false;
        this.bodyInertia = 1827;
        this.turnTorqueMax = 62.0 * 1827;
        this.turnStiffness = 64.0 * 1827;
        this.turnDamping = 10.6 * 1827;
        this.turnWaterDrag = 3.2;
        this._impactSpinVel = 0;
        this.swimPhase = Math.random() * 10;
        this.invulnTimer = advSpawnInvuln;

        this.baseWidth = advBaseBodyWidth;
        this.maxTargetSegments = advBaseSegments;
        this.segmentDist = advSegmentSpacing;
        this.speedMulti = 1.0;
        this.chargeRegenMulti = 1.0;
        this.hasTusk = true;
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
        this.inkedFlippers = null;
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
        this.tuskParryTimer = 0;
        this.tuskParryDuration = 0.12;
        this.tuskParryFlashTimer = 0;
        this.tuskParryFlashDuration = 0.24;
        this.tuskHurtCooldown = 0;
        this.tuskImpaleTimer = 0;
        this.tuskImpaleState = {
            active: false,
            victim: null,
            segIndex: 0,
            ub: 0.5,
            timer: 0,
            duration: 0,
            offsetX: 0,
            offsetY: 0,
            maxSlack: 48
        };
        // Tusk slice clip-through state (mirrors WeaponItem's sword slice tracking, zero per-frame allocations)
        this.tuskSliceClipMin = 1 / 6;
        this.tuskSliceClipMax = 1 / 2;
        this.activeTuskSliceTarget = null;
        this.activeTuskSliceSegments = [];
        this.tuskSliceClipFraction = 0;
        this.tuskSliceTimer = 0;
        this.tuskSliceDuration = 0;
        this.tuskSliceEntryX = 0;
        this.tuskSliceEntryY = 0;
        this.tuskSliceNormalX = 0;
        this.tuskSliceNormalY = 0;
        // Pre-allocated zero-allocation debounce ring buffers for tusk-to-segment (32 slots) and parry pairs (4 slots)
        this._tuskSegHitVictim = [
            null, null, null, null, null, null, null, null,
            null, null, null, null, null, null, null, null,
            null, null, null, null, null, null, null, null,
            null, null, null, null, null, null, null, null
        ];
        this._tuskSegHitKey = [
            0, 0, 0, 0, 0, 0, 0, 0,
            0, 0, 0, 0, 0, 0, 0, 0,
            0, 0, 0, 0, 0, 0, 0, 0,
            0, 0, 0, 0, 0, 0, 0, 0
        ];
        this._tuskSegHitTimer = [
            0, 0, 0, 0, 0, 0, 0, 0,
            0, 0, 0, 0, 0, 0, 0, 0,
            0, 0, 0, 0, 0, 0, 0, 0,
            0, 0, 0, 0, 0, 0, 0, 0
        ];
        this._tuskSegHitWriteIdx = 0;
        this._tuskParryHitRefs = [null, null, null, null];
        this._tuskParryHitTimers = [0, 0, 0, 0];
        this._tuskParryHitWriteIdx = 0;
        // 80 ms counter-hit buffer: tracks attackers who just landed a valid hit on this whale
        this._counterHitLockFrom = [null, null, null, null];
        this._counterHitLockTimer = [0, 0, 0, 0];
        this._counterHitLockWriteIdx = 0;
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
        // Universal Shared Stamina Bar (0-200) across all gamemodes
        this.staminaMax = 200;
        this.stamina = 200;
        this.staminaRegenRate = 25.0; // units per second passive recovery when no draining action is active
        this.staminaExhaustionThreshold = 15; // Must recover to >= 15 before weapons/shields unlock
        this.isStaminaExhausted = false;
        this._staminaDrainedThisTick = false;
        this.nearMissFlashTimer = 0;
        this.nearMissFlashDuration = 0.50;
        this._nearMissRefs = [null, null, null, null];
        this._nearMissTimers = [0, 0, 0, 0];
        this._nearMissWriteIdx = 0;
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
        this.finExtensionLeft = 1.0;
        this.finExtensionRight = 1.0;
        this.finExtensionVelLeft = 0.0;
        this.finExtensionVelRight = 0.0;
        // Finite flipper strength contact-block & shoulder-yield state (updated by collision_combat / collision_obstacles)
        this._leftFlipBlockDir = 0;
        this._leftFlipBlockResist = 0;
        this._leftFlipPressure = 0;
        this._leftFlipYieldAngle = 0;
        this._leftFlipYieldVel = 0;
        this._leftFlipHoldTimer = 0;
        this._rightFlipBlockDir = 0;
        this._rightFlipBlockResist = 0;
        this._rightFlipPressure = 0;
        this._rightFlipYieldAngle = 0;
        this._rightFlipYieldVel = 0;
        this._rightFlipHoldTimer = 0;
        // Damped spring-loaded flipper recoil state (per-side scalars, zero allocation)
        this.flipperRecoilAngleLeft = 0;
        this.flipperRecoilAngleRight = 0;
        this.flipperRecoilVelLeft = 0;
        this.flipperRecoilVelRight = 0;
        this.flipperSpringKLeft = 240;
        this.flipperSpringKRight = 240;
        this.flipperSpringDampLeft = 32;
        this.flipperSpringDampRight = 32;
        this._leftFlipperCockBackActive = false;
        this._rightFlipperCockBackActive = false;
        this._leftFlipperCockBackAlpha = 0;
        this._rightFlipperCockBackAlpha = 0;
        this._leftFlipperCockBackAlphaVel = 0;
        this._rightFlipperCockBackAlphaVel = 0;
        this._leftFlipperCockBackAlphaTarget = 0;
        this._rightFlipperCockBackAlphaTarget = 0;
        this._leftFlipperCockBackBlend = 0;
        this._rightFlipperCockBackBlend = 0;
        this._leftFlipperCockBackBlendVel = 0;
        this._rightFlipperCockBackBlendVel = 0;
        this._leftFlipperCockBackBlendTarget = 0;
        this._rightFlipperCockBackBlendTarget = 0;
        this._leftFlipperCursorNoseTarget = 0;
        this._rightFlipperCursorNoseTarget = 0;
        this._leftFlipperRearNullLatch = false;
        this._rightFlipperRearNullLatch = false;
        this._leftFlipperCbLatched = false;
        this._rightFlipperCbLatched = false;
        const initialFlipperPhase = Math.random() * Math.PI * 2;
        this.finPhaseLeft = initialFlipperPhase;
        this.finPhaseRight = initialFlipperPhase + 0.35;
        this.finPhase = initialFlipperPhase;
        // Universal Per-Flipper Health (0-100 HP) & Severed/Stump State
        this.flippers = {
            left: { hp: 100, maxHp: 100, severed: false, regrowAnim: 1.0, damageFlash: 0.0 },
            right: { hp: 100, maxHp: 100, severed: false, regrowAnim: 1.0, damageFlash: 0.0 }
        };
        this._hasActivePartRegrow = false;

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

        // Left / right flipper equipment slots (Milestone 4)
        this.leftFlipperItem = null;
        this.rightFlipperItem = null;
        this.heldWeapon = null;
        this.heldShield = null;
        this.activeEquipmentAction = null; // 'weapon' | 'shield' | null
        this.isWeaponActive = false;
        this.isLeftWeaponActive = false;
        this.isRightWeaponActive = false;
        this.isShieldRaised = false;
        this.isShieldBashing = false;
        this.shieldBashTimer = 0.0;
        this.weaponCursorWorldX = null;
        this.weaponCursorWorldY = null;
        this.weaponAimDirX = 0.0;
        this.weaponAimDirY = 0.0;
        this.hasWeaponAimDir = false;
        this.isLeftFlipperAimNull = false;
        this.isRightFlipperAimNull = false;
        this.isFlipperAimNull = false;
        this.weaponSwingCursorAngle = 1.57;
        this.weaponSwingAngularVel = 0.0;

        // Modular grabbable item state (Mini Mine, throwables, legacy active-item mirror)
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
        this._prevRmbGrabDown = false;
        this._prevLtGrabDown = false;
        this._prevRtGrabDown = false;
        this._prevWeaponHeldDown = false;
        this._prevShieldHeldDown = false;
        this._heldItemInputSource = null;

        this.nodes = [];
        this.updateStats(false);
        if (!this.nodes || this.nodes.length === 0) {
            this.buildInitialSpine();
        }
        ensureEntityVisualVariant(this);
    }

    getFlipperItem(side) {
        if (side === 'left') return this.leftFlipperItem || null;
        if (side === 'right') return this.rightFlipperItem || null;
        return null;
    }

    _syncEquipmentRefs() {
        const lItem = this.leftFlipperItem || null;
        const rItem = this.rightFlipperItem || null;
        const isWep = (it) => Boolean(it && (it.isWeapon || it.category === 'weapon' || it.category === 'trident' || it.category === 'javelin'));
        const isShd = (it) => Boolean(it && (it.isShield || it.category === 'shield'));

        this.heldWeapon = isWep(rItem) ? rItem : (isWep(lItem) ? lItem : null);
        this.heldShield = isShd(lItem) ? lItem : (isShd(rItem) ? rItem : null);

        // Enforce mutual exclusivity if active item was removed
        if (this.activeEquipmentAction === 'weapon' && !this.heldWeapon) {
            this.activeEquipmentAction = null;
            this.isWeaponActive = false;
            this.isLeftWeaponActive = false;
            this.isRightWeaponActive = false;
        }
        if (this.activeEquipmentAction === 'shield' && !this.heldShield) {
            this.activeEquipmentAction = null;
            this.isShieldRaised = false;
            this.isShieldBashing = false;
            this.shieldBashTimer = 0.0;
        }
        if (this.isWeaponActive && this.isShieldRaised) {
            if (this.activeEquipmentAction === 'shield') this.isWeaponActive = false;
            else {
                this.isShieldRaised = false;
                if (this.heldShield && typeof this.heldShield.onLowered === 'function') this.heldShield.onLowered();
            }
        }

        // Maintain legacy single-slot mirror (prefer non-weapon/non-shield throwable if present, else occupied item)
        const isThrow = (it) => Boolean(it && !isWep(it) && !isShd(it));
        if (this.heldItem && (this.heldItem === lItem || this.heldItem === rItem) && isThrow(this.heldItem)) {
            this.heldItemFlipper = (this.heldItem === lItem) ? 'left' : 'right';
        } else if (isThrow(lItem)) {
            this.heldItem = lItem;
            this.heldItemFlipper = 'left';
        } else if (isThrow(rItem)) {
            this.heldItem = rItem;
            this.heldItemFlipper = 'right';
        } else if (rItem) {
            this.heldItem = rItem;
            this.heldItemFlipper = 'right';
        } else if (lItem) {
            this.heldItem = lItem;
            this.heldItemFlipper = 'left';
        } else {
            this.heldItem = null;
            this.heldItemFlipper = null;
            this.heldItemCharge = 0.0;
        }
    }

    setFlipperItem(side, item) {
        if (side !== 'left' && side !== 'right') return false;
        if (side === 'left') this.leftFlipperItem = item || null;
        else this.rightFlipperItem = item || null;
        this._syncEquipmentRefs();
        return true;
    }

    getEmptyFlipperSide(preferredSide) {
        const canLeft = (typeof this.isFlipperSevered === 'function')
            ? !this.isFlipperSevered('left')
            : !(this.flippers && this.flippers.left && (this.flippers.left.severed || this.flippers.left.hp <= 0));
        const canRight = (typeof this.isFlipperSevered === 'function')
            ? !this.isFlipperSevered('right')
            : !(this.flippers && this.flippers.right && (this.flippers.right.severed || this.flippers.right.hp <= 0));
        const leftFree = canLeft && !this.leftFlipperItem;
        const rightFree = canRight && !this.rightFlipperItem;
        if (preferredSide === 'left' && leftFree) return 'left';
        if (preferredSide === 'right' && rightFree) return 'right';
        if (leftFree) return 'left';
        if (rightFree) return 'right';
        return null;
    }

    areBothFlippersOccupied() {
        return this.getEmptyFlipperSide() === null;
    }

    getEquippedWeaponSlot() {
        const isWep = (it) => Boolean(it && (it.isWeapon || it.category === 'weapon' || it.category === 'trident' || it.category === 'javelin'));
        if (isWep(this.rightFlipperItem)) return 'right';
        if (isWep(this.leftFlipperItem)) return 'left';
        return null;
    }

    getEquippedShieldSlot() {
        const isShd = (it) => Boolean(it && (it.isShield || it.category === 'shield'));
        if (isShd(this.leftFlipperItem)) return 'left';
        if (isShd(this.rightFlipperItem)) return 'right';
        return null;
    }

    setActiveEquipmentAction(mode) {
        if (mode === 'weapon' && this.getEquippedWeaponSlot()) {
            const wasShieldRaised = this.isShieldRaised;
            this.activeEquipmentAction = 'weapon';
            this.isWeaponActive = true;
            this.isShieldRaised = false;
            this.isShieldBashing = false;
            this.shieldBashTimer = 0.0;
            if (wasShieldRaised && this.heldShield) {
                if (typeof this.heldShield.onLowered === 'function') this.heldShield.onLowered();
                if (typeof this.heldShield.endBash === 'function') this.heldShield.endBash();
            }
            return 'weapon';
        }
        if (mode === 'shield' && this.getEquippedShieldSlot()) {
            const wasRaised = this.isShieldRaised;
            this.activeEquipmentAction = 'shield';
            this.isShieldRaised = true;
            this.isWeaponActive = false;
            this.isLeftWeaponActive = false;
            this.isRightWeaponActive = false;
            if (!wasRaised && this.heldShield && typeof this.heldShield.onRaised === 'function') {
                this.heldShield.onRaised(this);
            }
            return 'shield';
        }
        const wasShieldRaised = this.isShieldRaised;
        this.activeEquipmentAction = null;
        this.isWeaponActive = false;
        this.isLeftWeaponActive = false;
        this.isRightWeaponActive = false;
        this.isShieldRaised = false;
        if (wasShieldRaised && this.heldShield && typeof this.heldShield.onLowered === 'function') {
            this.heldShield.onLowered();
        }
        if (this.shieldBashTimer <= 0) this.isShieldBashing = false;
        return null;
    }

    isShieldParryActive() {
        if (this.isDead || this.isMothership || !this.isShieldRaised || this.isShieldBashing) return false;
        const shd = this.heldShield;
        if (!shd || shd.isBroken || shd.isDead) return false;
        if (typeof shd.isParryActive === 'function') return shd.isParryActive();
        return Boolean((shd.parryTimer || 0) > 0 && !shd.isBashing);
    }

    getShieldStaminaDrainPerSec() {
        const shd = this.heldShield;
        if (shd && typeof shd.raiseStaminaDrainPerSec === 'number' && shd.raiseStaminaDrainPerSec > 0) {
            return shd.raiseStaminaDrainPerSec;
        }
        return (typeof SHIELD_CONFIG !== 'undefined' && SHIELD_CONFIG && SHIELD_CONFIG.raiseStaminaDrainPerSec > 0)
            ? SHIELD_CONFIG.raiseStaminaDrainPerSec
            : 6.0;
    }

    dropFlipperItem(side, impX, impY) {
        if (side !== 'left' && side !== 'right') return null;
        const item = this.getFlipperItem(side);
        if (!item) return null;
        if (side === 'left') this.leftFlipperItem = null;
        else this.rightFlipperItem = null;
        if (this.heldItem === item) {
            this.heldItem = null;
            this.heldItemFlipper = null;
            this.heldItemCharge = 0.0;
            this._heldItemInputSource = null;
        }
        this._syncEquipmentRefs();
        if (typeof item.drop === 'function') {
            item.drop(impX, impY);
        }
        return item;
    }

    getEquipmentScaleForLevel() {
        const lvl = Math.max(1, Math.min(20, Number(this.level) || 1));
        const perLv = (typeof advTuskPerLv === 'number' && Number.isFinite(advTuskPerLv)) ? advTuskPerLv : 0.015;
        return 1.0 + (lvl - 1) * perLv;
    }

    getEquipmentCombatMassFavor() {
        const lvl = Math.max(1, Math.min(20, Number(this.level) || 1));
        return 1.0 + (lvl - 1) * 0.04;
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
            this.finExtensionLeft = (this.finExtensionLeft || 1.0) + (1.0 - (this.finExtensionLeft || 1.0)) * Math.min(1.0, dt * 8.0);
            this.finExtensionRight = (this.finExtensionRight || 1.0) + (1.0 - (this.finExtensionRight || 1.0)) * Math.min(1.0, dt * 8.0);
            this.finExtensionVelLeft = 0.0;
            this.finExtensionVelRight = 0.0;
            this.flipperRecoilAngleLeft = 0;
            this.flipperRecoilAngleRight = 0;
            this.flipperRecoilVelLeft = 0;
            this.flipperRecoilVelRight = 0;
            this._leftFlipperCockBackActive = false;
            this._rightFlipperCockBackActive = false;
            this._leftFlipperCockBackAlpha = 0;
            this._rightFlipperCockBackAlpha = 0;
            this._leftFlipperCockBackAlphaVel = 0;
            this._rightFlipperCockBackAlphaVel = 0;
            this._leftFlipperCockBackAlphaTarget = 0;
            this._rightFlipperCockBackAlphaTarget = 0;
            this._leftFlipperCockBackBlend = 0;
            this._rightFlipperCockBackBlend = 0;
            this._leftFlipperCockBackBlendVel = 0;
            this._rightFlipperCockBackBlendVel = 0;
            this._leftFlipperCockBackBlendTarget = 0;
            this._rightFlipperCockBackBlendTarget = 0;
            this._leftFlipperCursorNoseTarget = 0;
            this._rightFlipperCursorNoseTarget = 0;
            this._leftFlipperRearNullLatch = false;
            this._rightFlipperRearNullLatch = false;
            this._leftFlipperCbLatched = false;
            this._rightFlipperCbLatched = false;
            this.weaponSwingAngularVel = 0.0;
            return;
        }

        const curSpd = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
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
                    const om = 1.0 - u;
                const easeOut = 1.0 - om * om * om;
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
        let targetExtL = 1.0;
        let targetExtR = 1.0;
        let extSpringKL = 220;
        let extDampingKL = 24;
        let extSpringKR = 220;
        let extDampingKR = 24;
        const leftSevered = Boolean(typeof this.isFlipperSevered === 'function' ? this.isFlipperSevered('left') : (this.flippers && this.flippers.left && (this.flippers.left.severed || this.flippers.left.hp <= 0)));
        const rightSevered = Boolean(typeof this.isFlipperSevered === 'function' ? this.isFlipperSevered('right') : (this.flippers && this.flippers.right && (this.flippers.right.severed || this.flippers.right.hp <= 0)));

        // Auto-drop only the severed flipper's equipment/item
        if (leftSevered && this.leftFlipperItem) {
            this.dropFlipperItem('left');
        }
        if (rightSevered && this.rightFlipperItem) {
            this.dropFlipperItem('right');
        }

        const weaponSlot = this.getEquippedWeaponSlot();
        const shieldSlot = this.getEquippedShieldSlot();
        const equippedWepItem = weaponSlot ? this.getFlipperItem(weaponSlot) : null;
        const weaponIsThrowableProj = Boolean(equippedWepItem && (equippedWepItem.isTrident || equippedWepItem.isJavelin || equippedWepItem.category === 'trident' || equippedWepItem.category === 'javelin'));
        const _isMeleeCapable = _isMeleeCapableItem;
        const leftWepItem = (!leftSevered && _isMeleeCapable(this.leftFlipperItem)) ? this.leftFlipperItem : null;
        const rightWepItem = (!rightSevered && _isMeleeCapable(this.rightFlipperItem)) ? this.rightFlipperItem : null;
        const _lShdCand = (shieldSlot === 'left') ? (this.leftFlipperItem || this.heldShield) : null;
        const _rShdCand = (shieldSlot === 'right') ? (this.rightFlipperItem || this.heldShield) : null;
        const leftShieldItem = (!leftSevered && _lShdCand && !_lShdCand.isBroken && !_lShdCand.isDead) ? _lShdCand : null;
        const rightShieldItem = (!rightSevered && _rShdCand && !_rShdCand.isBroken && !_rShdCand.isDead) ? _rShdCand : null;
        const leftHasExplicitFlag = (this.isLeftWeaponActive !== undefined);
        const rightHasExplicitFlag = (this.isRightWeaponActive !== undefined);
        const leftWeaponActiveNow = Boolean(this.isWeaponActive && !this.isShieldRaised && leftWepItem
            && (leftHasExplicitFlag ? this.isLeftWeaponActive : (weaponSlot === 'left')));
        const rightWeaponActiveNow = Boolean(this.isWeaponActive && !this.isShieldRaised && rightWepItem
            && (rightHasExplicitFlag ? this.isRightWeaponActive : (weaponSlot === 'right')));
        const weaponActiveNow = Boolean(leftWeaponActiveNow || rightWeaponActiveNow);
        const shieldRaisedNow = Boolean(this.isShieldRaised && !this.isWeaponActive && shieldSlot && ((shieldSlot === 'left') ? !leftSevered : !rightSevered));
        const leftShieldActiveNow = Boolean(shieldRaisedNow && shieldSlot === 'left');
        const rightShieldActiveNow = Boolean(shieldRaisedNow && shieldSlot === 'right');
        const leftArmAimNow = Boolean(leftWeaponActiveNow || leftShieldActiveNow);
        const rightArmAimNow = Boolean(rightWeaponActiveNow || rightShieldActiveNow);
        const activeThrowHeld = Boolean(this.heldItem && this.heldItemFlipper && (this.heldItem.isTrident || this.heldItem.isJavelin || this.heldItem.category === 'trident' || this.heldItem.category === 'javelin' || (!this.heldItem.isWeapon && !this.heldItem.isShield && this.heldItem.category !== 'weapon' && this.heldItem.category !== 'shield')));

        // Compute body angle at the flipper node so arm world-space inertia matches getWhaleFlipperWorldPos & rendering
        let finBodyAng = this.angle || 0;
        if (this.nodes && this.nodes.length >= 2) {
            const count = this.nodes.length;
            const segIdx = (typeof finSegmentIndex !== 'undefined') ? finSegmentIndex : 2;
            const nodeIdx = Math.min(count - 1, Math.max(0, segIdx));
            const fNode = this.nodes[nodeIdx];
            const headNode = this.nodes[0];
            const bdx = headNode.x - fNode.x;
            const bdy = headNode.y - fNode.y;
            if (bdx * bdx + bdy * bdy > 0.0001) finBodyAng = Math.atan2(bdy, bdx);
        }
        const _normAngPre = _finNormAng;
        let bodyAngDelta = 0;
        if (Number.isFinite(this._prevFinBodyAng)) {
            bodyAngDelta = _normAngPre(finBodyAng - this._prevFinBodyAng);
            if (bodyAngDelta > 0.5) bodyAngDelta = 0.5;
            else if (bodyAngDelta < -0.5) bodyAngDelta = -0.5;
        }
        this._prevFinBodyAng = finBodyAng;

        // Compute target local flipper angles relative to face heading using hoisted zero-alloc solver:
        let activeLeftArmTarget = 1.57;
        let activeRightArmTarget = 1.57;
        this.isLeftFlipperAimNull = false;
        this.isRightFlipperAimNull = false;
        this._leftFlipperCockBackActive = false;
        this._rightFlipperCockBackActive = false;
        this._leftFlipperCockBackAlphaTarget = 0;
        this._rightFlipperCockBackAlphaTarget = 0;
        this._leftFlipperCockBackBlendTarget = 0;
        this._rightFlipperCockBackBlendTarget = 0;
        if (leftWeaponActiveNow) {
            targetExtL = (leftWepItem && leftWepItem.isFlail) ? 1.24 : 1.38;
            activeLeftArmTarget = _computeWeaponArmTarget360(this, finBodyAng, 'left', leftWepItem, targetExtL);
            this.weaponSwingCursorAngle = activeLeftArmTarget;
            extSpringKL = 460;
            extDampingKL = 30;
        } else if (leftShieldActiveNow) {
            const bashing = Boolean(this.isShieldBashing && this.shieldBashTimer > 0);
            targetExtL = bashing ? 1.69 : 1.56;
            activeLeftArmTarget = _computeWeaponArmTarget360(this, finBodyAng, 'left', null, targetExtL);
            extSpringKL = 560;
            extDampingKL = 32;
        } else {
            this._leftFlipperCursorNoseTarget = WEAPON_FLIPPER_MAX_NOSE_RAD;
        }
        if (rightWeaponActiveNow) {
            targetExtR = (rightWepItem && rightWepItem.isFlail) ? 1.24 : 1.38;
            activeRightArmTarget = _computeWeaponArmTarget360(this, finBodyAng, 'right', rightWepItem, targetExtR);
            this.weaponSwingCursorAngle = activeRightArmTarget;
            extSpringKR = 460;
            extDampingKR = 30;
        } else if (rightShieldActiveNow) {
            const bashing = Boolean(this.isShieldBashing && this.shieldBashTimer > 0);
            targetExtR = bashing ? 1.69 : 1.56;
            activeRightArmTarget = _computeWeaponArmTarget360(this, finBodyAng, 'right', null, targetExtR);
            extSpringKR = 560;
            extDampingKR = 32;
        } else {
            this._rightFlipperCursorNoseTarget = WEAPON_FLIPPER_MAX_NOSE_RAD;
        }
        this.isFlipperAimNull = Boolean(this.isLeftFlipperAimNull || this.isRightFlipperAimNull);

        if (weaponActiveNow || shieldRaisedNow) {
            // Skip lower-priority idle/throw overrides when aiming weapon or shield arm(s)
        } else if (activeThrowHeld) {
            const heldIsSevered = (this.heldItemFlipper === 'left') ? leftSevered : rightSevered;
            if (heldIsSevered) {
                this.dropFlipperItem(this.heldItemFlipper);
            } else {
                const holdCharge = Math.max(0.0, Math.min(0.80, this.heldItem.spinCharge !== undefined ? this.heldItem.spinCharge : (this.heldItemCharge || 0.0)));
                const normCharge = holdCharge / 0.80;
                // Starts strictly at T-pose (1.57 rad / 90 deg) and smoothly cocks back purely from charge energy (0..max 0.80)
                // Scale spring stiffness slightly by held item mass so heavier throwables (e.g. Trident) feel weightier than lighter ones (Javelin)
                const itemMass = Math.max(0.6, Math.min(3.0, Number(this.heldItem.baseMass) || 1.0));
                const massSpringScale = Math.max(0.65, Math.min(1.12, 1.0 / Math.sqrt(itemMass)));
                isolatedFinSide = this.heldItemFlipper;
                isolatedFinTarget = 1.57 - normCharge * 1.08;
                isolatedSpringK = 460 * massSpringScale;
                isolatedDampingK = 42 * (0.9 + 0.1 * itemMass);
            }
        } else if (this.isPlayer && !this.heldDodgeball && !(this.heldItemThrowAnimTimer > 0)
            && !this.areBothFlippersOccupied()
            && !(leftSevered && rightSevered)
            && typeof globalThis !== 'undefined' && globalThis.activeGrabCandidate
            && globalThis.activeGrabCandidate.state === 'idle_world'
            && globalThis.activeGrabCandidate.isGrabCandidate
            && (globalThis.activeGrabCandidate.promptAlpha || 0) > 0.02
            && typeof getWhaleFlipperWorldPos === 'function') {
            // Reach closest FREE usable (non-severed) flipper out toward the grabbable item while its RT / LMB prompt is rendered
            const cand = globalThis.activeGrabCandidate;
            const lPos = (leftSevered || this.leftFlipperItem) ? null : getWhaleFlipperWorldPos(this, 'left');
            const rPos = (rightSevered || this.rightFlipperItem) ? null : getWhaleFlipperWorldPos(this, 'right');
            const dL = lPos ? Math.sqrt((cand.x - lPos.x) * (cand.x - lPos.x) + (cand.y - lPos.y) * (cand.y - lPos.y)) : Infinity;
            const dR = rPos ? Math.sqrt((cand.x - rPos.x) * (cand.x - rPos.x) + (cand.y - rPos.y) * (cand.y - rPos.y)) : Infinity;
            let reachSide = (cand.promptFlipperSide === 'left' || cand.promptFlipperSide === 'right')
                ? cand.promptFlipperSide
                : ((dL <= dR) ? 'left' : 'right');
            if (reachSide === 'left' && !lPos) reachSide = 'right';
            else if (reachSide === 'right' && !rPos) reachSide = 'left';
            const sideSign = reachSide === 'left' ? -1 : 1;
            const sock = reachSide === 'left' ? lPos : rPos;
            if (sock) {
                const toX = cand.x - sock.sockX;
                const toY = cand.y - sock.sockY;
                const toLen = Math.sqrt(toX * toX + toY * toY) || 1;
                const fx = Math.cos(this.angle || 0), fy = Math.sin(this.angle || 0);
                const sNx = -fy * sideSign, sNy = fx * sideSign;
                const backComp = -(toX / toLen) * fx - (toY / toLen) * fy;
                const latComp = Math.max(0.05, (toX / toLen) * sNx + (toY / toLen) * sNy);
                const desiredFinAng = Math.atan2(latComp, backComp);
                isolatedFinSide = reachSide;
                isolatedFinTarget = Math.max(0.44, Math.min(2.70, desiredFinAng));
                isolatedSpringK = 360;
                isolatedDampingK = 32;
            }
        } else if (this.heldItemThrowAnimTimer > 0 && this.heldItemThrowFlipper) {
            const throwIsSevered = (this.heldItemThrowFlipper === 'left') ? leftSevered : rightSevered;
            if (throwIsSevered) {
                this.heldItemThrowAnimTimer = 0.0;
                this.heldItemThrowAnimStrength = 0.0;
                this.heldItemThrowFlipper = null;
                this.heldItemThrowMode = null;
            } else {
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
                        const om = 1.0 - u;
                    throwAngle = 1.57 + (windPos - 1.57) * (1.0 - om * om);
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
                        const om = 1.0 - u;
                    throwAngle = 1.57 + (windPos - 1.57) * (1.0 - om * om);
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
                        const om = 1.0 - u;
                const easeOut = 1.0 - om * om * om;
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

        const stepCap = (weaponActiveNow || leftWepItem || rightWepItem || (telType && telType !== 'none' && telProg > 0.001)) ? 0.008 : 0.016;
        const subSteps = Math.max(1, Math.ceil(dt / stepCap));
        const subDt = dt / subSteps;
        const bodyStep = bodyAngDelta / subSteps;
        const _normAng = _normAngPre;
        // Measure angular error along the valid connected arc through the nose (±PI),
        // never taking the shortest wrap across the forbidden rear wedge around the tail (0).
        if (subDt !== _lastFinSubDt) {
            _lastFinSubDt = subDt;
            _cachedFlipPressureDecay = Math.exp(-12.0 * subDt);
            _cachedFlipHoldBleed = Math.exp(-32.0 * subDt);
        }
        const ARM_SPEED_MULT = 1.20;
        const ARM_ACCEL_MULT = 1.20;
        const ARM_DAMP_MULT = 1.04;
        const leftBlockDir = this._leftFlipBlockDir || 0;
        const leftBlockResist = Math.max(0, Math.min(1, this._leftFlipBlockResist || 0));
        const rightBlockDir = this._rightFlipBlockDir || 0;
        const rightBlockResist = Math.max(0, Math.min(1, this._rightFlipBlockResist || 0));
        let leftPressure = Math.max(0, Math.min(1, this._leftFlipPressure || 0));
        let leftYield = Number.isFinite(this._leftFlipYieldAngle) ? this._leftFlipYieldAngle : 0;
        let leftYieldVel = Number.isFinite(this._leftFlipYieldVel) ? this._leftFlipYieldVel : 0;
        let leftHoldT = Math.max(0, Number(this._leftFlipHoldTimer) || 0);
        let rightPressure = Math.max(0, Math.min(1, this._rightFlipPressure || 0));
        let rightYield = Number.isFinite(this._rightFlipYieldAngle) ? this._rightFlipYieldAngle : 0;
        let rightYieldVel = Number.isFinite(this._rightFlipYieldVel) ? this._rightFlipYieldVel : 0;
        let rightHoldT = Math.max(0, Number(this._rightFlipHoldTimer) || 0);
        const flipPressureDecayStep = _cachedFlipPressureDecay;
        const flipHoldBleed = _cachedFlipHoldBleed;
        const FLIP_YIELD_K = 225.0; // omega_n = 15 rad/s (~0.28s critically damped recovery)
        const FLIP_YIELD_D = 30.0;
        const leftMuscleEff = (!leftSevered && typeof this.getFlipperMuscleEfficiency === 'function')
            ? this.getFlipperMuscleEfficiency('left') : 1.0;
        const rightMuscleEff = (!rightSevered && typeof this.getFlipperMuscleEfficiency === 'function')
            ? this.getFlipperMuscleEfficiency('right') : 1.0;
        const leftFlipStr = (!leftSevered && typeof this.getFlipperStrength === 'function')
            ? this.getFlipperStrength('left') : 1.0;
        const rightFlipStr = (!rightSevered && typeof this.getFlipperStrength === 'function')
            ? this.getFlipperStrength('right') : 1.0;
        const leftSpringKBase = leftWepItem ? Math.max(140, Math.min(480, (Number(leftWepItem.flipperSpringK) || 900) * 0.30)) : 240;
        const rightSpringKBase = rightWepItem ? Math.max(140, Math.min(480, (Number(rightWepItem.flipperSpringK) || 900) * 0.30)) : 240;
        const kRecoilL = Math.max(60, leftSpringKBase * Math.max(0.25, Math.min(1.8, leftFlipStr * leftMuscleEff)));
        const kRecoilR = Math.max(60, rightSpringKBase * Math.max(0.25, Math.min(1.8, rightFlipStr * rightMuscleEff)));
        const cRecoilL = 2.0 * Math.sqrt(kRecoilL) * 1.05;
        const cRecoilR = 2.0 * Math.sqrt(kRecoilR) * 1.05;
        this.flipperSpringKLeft = kRecoilL;
        this.flipperSpringKRight = kRecoilR;
        this.flipperSpringDampLeft = cRecoilL;
        this.flipperSpringDampRight = cRecoilR;
        let recoilAngL = Number.isFinite(this.flipperRecoilAngleLeft) ? this.flipperRecoilAngleLeft : 0;
        let recoilVelL = Number.isFinite(this.flipperRecoilVelLeft) ? this.flipperRecoilVelLeft : 0;
        let recoilAngR = Number.isFinite(this.flipperRecoilAngleRight) ? this.flipperRecoilAngleRight : 0;
        let recoilVelR = Number.isFinite(this.flipperRecoilVelRight) ? this.flipperRecoilVelRight : 0;
        let cbAlphaL = Number.isFinite(this._leftFlipperCockBackAlpha) ? this._leftFlipperCockBackAlpha : 0;
        let cbVelL = Number.isFinite(this._leftFlipperCockBackAlphaVel) ? this._leftFlipperCockBackAlphaVel : 0;
        let cbAlphaTgtL = Number.isFinite(this._leftFlipperCockBackAlphaTarget) ? this._leftFlipperCockBackAlphaTarget : 0;
        let cbBlendL = Number.isFinite(this._leftFlipperCockBackBlend) ? this._leftFlipperCockBackBlend : 0;
        let cbBlendVelL = Number.isFinite(this._leftFlipperCockBackBlendVel) ? this._leftFlipperCockBackBlendVel : 0;
        let cbBlendTgtL = Number.isFinite(this._leftFlipperCockBackBlendTarget) ? this._leftFlipperCockBackBlendTarget : 0;
        let cursorNoseTgtL = Number.isFinite(this._leftFlipperCursorNoseTarget) ? this._leftFlipperCursorNoseTarget : WEAPON_FLIPPER_MAX_NOSE_RAD;
        let cbAlphaR = Number.isFinite(this._rightFlipperCockBackAlpha) ? this._rightFlipperCockBackAlpha : 0;
        let cbVelR = Number.isFinite(this._rightFlipperCockBackAlphaVel) ? this._rightFlipperCockBackAlphaVel : 0;
        let cbAlphaTgtR = Number.isFinite(this._rightFlipperCockBackAlphaTarget) ? this._rightFlipperCockBackAlphaTarget : 0;
        let cbBlendR = Number.isFinite(this._rightFlipperCockBackBlend) ? this._rightFlipperCockBackBlend : 0;
        let cbBlendVelR = Number.isFinite(this._rightFlipperCockBackBlendVel) ? this._rightFlipperCockBackBlendVel : 0;
        let cbBlendTgtR = Number.isFinite(this._rightFlipperCockBackBlendTarget) ? this._rightFlipperCockBackBlendTarget : 0;
        let cursorNoseTgtR = Number.isFinite(this._rightFlipperCursorNoseTarget) ? this._rightFlipperCursorNoseTarget : WEAPON_FLIPPER_MAX_NOSE_RAD;
        const CB_BLEND_K = 144.0; // omega_n = 12 rad/s baseline critically damped entry/exit & recovery
        const wepMassFavor = (leftWepItem || rightWepItem)
            ? (typeof this.getEquipmentCombatMassFavor === 'function' ? Math.max(0.8, this.getEquipmentCombatMassFavor()) : 1.0)
            : 1.0;
        const wepInertiaFavorDiv = Math.max(0.85, 0.55 + 0.45 * wepMassFavor);
        // Weapon weight factor for cock-back pivoting (accounts for mass + top-heavy CoM lever arm; Sword ≈ 1.0, Axe ≈ 1.54)
        const leftCbW = leftWepItem || this.heldShield;
        const rightCbW = rightWepItem || this.heldShield;
        const leftCbWeight = _calcCbWeightFactor(leftCbW);
        const rightCbWeight = _calcCbWeightFactor(rightCbW);
        const leftCbBaseI = (leftCbW ? Math.max(0.35, Number(leftCbW.inertia) || Number(leftCbW.swingInertia) || 1.1) : 1.1) / wepInertiaFavorDiv;
        const rightCbBaseI = (rightCbW ? Math.max(0.35, Number(rightCbW.inertia) || Number(rightCbW.swingInertia) || 1.1) : 1.1) / wepInertiaFavorDiv;
        const leftCbI = leftCbBaseI * leftCbWeight;
        const rightCbI = rightCbBaseI * rightCbWeight;
        const leftCbTau = (leftCbW ? Math.max(6.0, Number(leftCbW.swingTorque) || 26.0) : 26.0) * ARM_ACCEL_MULT * leftMuscleEff;
        const rightCbTau = (rightCbW ? Math.max(6.0, Number(rightCbW.swingTorque) || 26.0) : 26.0) * ARM_ACCEL_MULT * rightMuscleEff;
        const leftCbFollow = leftCbW ? Math.max(0.0, Math.min(0.85, Number(leftCbW.followThroughCarry) || 0.35)) : 0.35;
        const rightCbFollow = rightCbW ? Math.max(0.0, Math.min(0.85, Number(rightCbW.followThroughCarry) || 0.35)) : 0.35;
        const leftCbStiff = Math.max(28.0, (leftCbTau * 3.2) / leftCbI);
        const rightCbStiff = Math.max(28.0, (rightCbTau * 3.2) / rightCbI);
        const leftCbZeta = Math.max(0.68, 0.88 - Math.max(0.0, leftCbFollow - 0.35) * 0.65);
        const rightCbZeta = Math.max(0.68, 0.88 - Math.max(0.0, rightCbFollow - 0.35) * 0.65);
        const leftCbDamp = 2.0 * Math.sqrt(leftCbStiff) * leftCbZeta;
        const rightCbDamp = 2.0 * Math.sqrt(rightCbStiff) * rightCbZeta;
        const leftCbMaxAcc = Math.max(12.0, (leftCbTau * 1.45) / leftCbI);
        const rightCbMaxAcc = Math.max(12.0, (rightCbTau * 1.45) / rightCbI);
        const leftCbDampEnv = (leftCbW ? Math.max(0.5, Number(leftCbW.angularDamping) || 4.0) : 4.0) * ARM_DAMP_MULT;
        const rightCbDampEnv = (rightCbW ? Math.max(0.5, Number(rightCbW.angularDamping) || 4.0) : 4.0) * ARM_DAMP_MULT;
        const leftCbDragExp = Math.exp(-Math.max(0.85, leftCbDampEnv * (0.35 - Math.max(0.0, leftCbFollow - 0.35) * 0.30)) * subDt);
        const rightCbDragExp = Math.exp(-Math.max(0.85, rightCbDampEnv * (0.35 - Math.max(0.0, rightCbFollow - 0.35) * 0.30)) * subDt);
        const leftCbMaxVelLim = Math.max(3.8, (leftCbW ? Math.max(3.0, Number(leftCbW.maxAngularVel) || Number(leftCbW.maxArmAngVel) || 12.5) : 12.5) * ARM_SPEED_MULT * (0.55 + 0.45 * leftMuscleEff) * 0.95);
        const rightCbMaxVelLim = Math.max(3.8, (rightCbW ? Math.max(3.0, Number(rightCbW.maxAngularVel) || Number(rightCbW.maxArmAngVel) || 12.5) : 12.5) * ARM_SPEED_MULT * (0.55 + 0.45 * rightMuscleEff) * 0.95);
        // Scale blend entry/exit stiffness gently by weapon inertia ratio so heavy axes ease in with weight (still zeta=1.0)
        const leftBlendK = CB_BLEND_K / Math.max(1.0, Math.min(2.2, Math.sqrt(leftCbI / 1.1)));
        const rightBlendK = CB_BLEND_K / Math.max(1.0, Math.min(2.2, Math.sqrt(rightCbI / 1.1)));
        const leftBlendD = 2.0 * Math.sqrt(leftBlendK);
        const rightBlendD = 2.0 * Math.sqrt(rightBlendK);
        const leftClampWeapon = Boolean(!leftSevered && (leftArmAimNow || leftWepItem));
        const rightClampWeapon = Boolean(!rightSevered && (rightArmAimNow || rightWepItem));

        for (let s = 0; s < subSteps; s++) {
            const subBodyAng = finBodyAng - bodyAngDelta + bodyStep * (s + 1);
            // Stage C: hold steady during active contact-skin pin; exponentially decay & critically damp once cleared
            if (leftHoldT > 0) {
                leftHoldT = Math.max(0, leftHoldT - subDt);
                leftYieldVel *= flipHoldBleed;
                if (leftPressure < 0.85) leftPressure = 0.85;
            } else if (leftPressure > 0 || Math.abs(leftYield) > 0.0005 || Math.abs(leftYieldVel) > 0.0005) {
                leftPressure *= flipPressureDecayStep;
                const recScaleL = 1.0 + (0.04 - 1.0) * leftPressure;
                const kL = FLIP_YIELD_K * recScaleL;
                const dL = Math.max(FLIP_YIELD_D * (0.65 + 0.35 * recScaleL), 2.15 * Math.sqrt(kL));
                leftYieldVel += (-kL * leftYield - dL * leftYieldVel) * subDt;
                leftYield = Math.max(-1.10, Math.min(1.10, leftYield + leftYieldVel * subDt));
            }
            if (rightHoldT > 0) {
                rightHoldT = Math.max(0, rightHoldT - subDt);
                rightYieldVel *= flipHoldBleed;
                if (rightPressure < 0.85) rightPressure = 0.85;
            } else if (rightPressure > 0 || Math.abs(rightYield) > 0.0005 || Math.abs(rightYieldVel) > 0.0005) {
                rightPressure *= flipPressureDecayStep;
                const recScaleR = 1.0 + (0.04 - 1.0) * rightPressure;
                const kR = FLIP_YIELD_K * recScaleR;
                const dR = Math.max(FLIP_YIELD_D * (0.65 + 0.35 * recScaleR), 2.15 * Math.sqrt(kR));
                rightYieldVel += (-kR * rightYield - dR * rightYieldVel) * subDt;
                rightYield = Math.max(-1.10, Math.min(1.10, rightYield + rightYieldVel * subDt));
            }
            const gripRecL = leftHoldT > 0 ? 0.0 : (1.0 + (0.04 - 1.0) * leftPressure);
            const gripRecR = rightHoldT > 0 ? 0.0 : (1.0 + (0.04 - 1.0) * rightPressure);

            if (leftSevered) {
                this.finVelLeft = 0;
                this.finAngleLeft = 1.57;
                this.finExtensionVelLeft = 0;
                this.finExtensionLeft = 1.0;
                recoilAngL = 0;
                recoilVelL = 0;
                cbAlphaL = 0;
                cbVelL = 0;
                cbBlendL = 0;
                cbBlendVelL = 0;
            } else {
                if (Math.abs(recoilAngL) > 1e-5 || Math.abs(recoilVelL) > 1e-5) {
                    const accRecL = -kRecoilL * recoilAngL - cRecoilL * recoilVelL;
                    recoilVelL += accRecL * subDt;
                    recoilAngL += recoilVelL * subDt;
                    if (recoilAngL > 1.15) { recoilAngL = 1.15; if (recoilVelL > 0) recoilVelL = 0; }
                    else if (recoilAngL < -1.15) { recoilAngL = -1.15; if (recoilVelL < 0) recoilVelL = 0; }
                }
                if (cbBlendTgtL > 0 || cbBlendL > 0.0005 || Math.abs(cbBlendVelL) > 0.0005) {
                    cbBlendVelL += ((cbBlendTgtL - cbBlendL) * leftBlendK - cbBlendVelL * leftBlendD) * subDt;
                    cbBlendL += cbBlendVelL * subDt;
                    if (cbBlendL < 0) { cbBlendL = 0; if (cbBlendVelL < 0) cbBlendVelL = 0; }
                    else if (cbBlendL > 1) { cbBlendL = 1; if (cbBlendVelL > 0) cbBlendVelL = 0; }
                }
                if (cbAlphaTgtL > 0 || cbAlphaL > 0.0005 || Math.abs(cbVelL) > 0.0005) {
                    let cbAccL = leftCbStiff * (cbAlphaTgtL - cbAlphaL) - leftCbDamp * cbVelL;
                    if (cbAccL > leftCbMaxAcc) cbAccL = leftCbMaxAcc;
                    else if (cbAccL < -leftCbMaxAcc) cbAccL = -leftCbMaxAcc;
                    cbVelL += cbAccL * subDt;
                    cbVelL *= leftCbDragExp;
                    if (cbVelL > leftCbMaxVelLim) cbVelL = leftCbMaxVelLim;
                    else if (cbVelL < -leftCbMaxVelLim) cbVelL = -leftCbMaxVelLim;
                    cbAlphaL += cbVelL * subDt;
                    if (cbAlphaL < WEAPON_FLIPPER_MIN_NOSE_RAD) { cbAlphaL = WEAPON_FLIPPER_MIN_NOSE_RAD; if (cbVelL < 0) cbVelL = 0; }
                    else if (cbAlphaL > WEAPON_FLIPPER_MAX_NOSE_RAD) { cbAlphaL = WEAPON_FLIPPER_MAX_NOSE_RAD; if (cbVelL > 0) cbVelL = 0; }
                }
            }
            if (leftSevered) {
                // already zeroed above
            } else if (leftArmAimNow) {
                // Three-phase torque-driven weapon/shield arm: ease-in windup, smoothstep momentum buildup, exponential drag
                const w = leftWepItem || this.heldShield;
                const rawI = Math.max(0.35, Number(w.inertia) || Number(w.swingInertia) || 1.1);
                const iEff = (rawI / wepInertiaFavorDiv) * (1.0 + (leftCbWeight - 1.0) * cbBlendL);
                const tauMax = Math.max(6.0, (Number(w.swingTorque) || 26.0)) * ARM_ACCEL_MULT * leftMuscleEff;
                const angDamp = Math.max(0.5, Number(w.angularDamping) || 4.0) * ARM_DAMP_MULT;
                const followCarry = Math.max(0.0, Math.min(0.85, Number(w.followThroughCarry) || 0.35));
                const maxVel = Math.max(3.0, (Number(w.maxAngularVel) || Number(w.maxArmAngVel) || 12.5)) * ARM_SPEED_MULT * (0.55 + 0.45 * leftMuscleEff);
                const kP = tauMax * 3.8;
                const kD = 2.0 * Math.sqrt(kP * iEff) * 0.48;
                const omegaRef = Math.max(1.5, maxVel * 0.45);
                // Keep arm pointing in the same world direction as the whale torso rotates beneath it
                let angL = _normAng((this.finAngleLeft || 1.57) - bodyStep);
                const cbNoseL = Math.max(WEAPON_FLIPPER_MIN_NOSE_RAD, Math.min(WEAPON_FLIPPER_MAX_NOSE_RAD, cursorNoseTgtL + cbAlphaL));
                const goalNoseL = cursorNoseTgtL + (cbNoseL - cursorNoseTgtL) * cbBlendL;
                const minNoseL = -MAX_REAR_FLIPPER_ARC_RAD * (1.0 - cbBlendL);
                const maxNoseL = MAX_REAR_FLIPPER_ARC_RAD + (WEAPON_FLIPPER_MAX_NOSE_RAD - MAX_REAR_FLIPPER_ARC_RAD) * cbBlendL;
                let goalAngL = _normAng(Math.PI - goalNoseL + leftYield);
                if (Math.abs(leftYield) > 0.005 && Math.abs(goalAngL) < REAR_FLIPPER_MIN_FIN_ANGLE) {
                    goalAngL = (angL >= 0 ? 1 : -1) * REAR_FLIPPER_MIN_FIN_ANGLE;
                }
                const errL = _flipperArcErr(angL, goalAngL);
                const pushIntoL = (leftBlockDir !== 0 && leftBlockResist > 0 && Math.sign(errL) === leftBlockDir);
                const blockScaleL = pushIntoL ? Math.max(0.0, (1.0 - leftBlockResist * 1.15) * gripRecL) : 1.0;
                let vL = this.finVelLeft || 0;
                if (leftBlockDir !== 0 && leftBlockResist > 0 && vL * leftBlockDir > 0) {
                    vL *= Math.max(0.0, 1.0 - leftBlockResist * 0.85);
                }
                let tauDriveL = kP * errL - kD * vL;
                if (tauDriveL > tauMax) tauDriveL = tauMax;
                else if (tauDriveL < -tauMax) tauDriveL = -tauMax;
                tauDriveL *= blockScaleL;
                const startBoostL = Math.max(0, Number(w.startAccelBoost) || 0);
                let momScaleL = 1.0;
                if (errL * vL > 0) {
                    const sN = Math.min(1.0, Math.abs(vL) / omegaRef);
                    const smL = sN * sN * (3.0 - 2.0 * sN);
                    const errFactorL = Math.min(1.0, Math.abs(errL) / 0.35);
                    momScaleL = (0.62 + 0.63 * smL) + startBoostL * (1.0 - smL) * errFactorL;
                } else if (Math.abs(vL) < omegaRef * 0.65 && Math.abs(errL) > 0.12) {
                    const sN = Math.min(1.0, Math.abs(vL) / omegaRef);
                    const smL = sN * sN * (3.0 - 2.0 * sN);
                    const errFactorL = Math.min(1.0, Math.abs(errL) / 0.35);
                    momScaleL = (0.62 + 0.38 * smL) + startBoostL * (1.0 - smL) * errFactorL;
                }
                vL += ((tauDriveL * momScaleL) / iEff) * subDt;
                const absErrL = Math.abs(errL);
                const eNormL = absErrL <= 0.05 ? 0 : (absErrL >= 0.45 ? 1 : (absErrL - 0.05) / 0.40);
                const nearTgtL = 1.0 - (eNormL * eNormL * (3.0 - 2.0 * eNormL));
                vL *= Math.exp(-angDamp * (0.28 + 0.92 * nearTgtL) * subDt);
                vL = Math.max(-maxVel, Math.min(maxVel, vL));
                if (leftBlockDir !== 0 && leftBlockResist >= 0.85 && vL * leftBlockDir > 0) {
                    vL = 0;
                }
                const nextAngL = _normAng(angL + vL * subDt);
                const limL = (cbBlendL > 0.005)
                    ? this._clampWeaponFlipperPivotAndTransfer('left', angL, nextAngL, vL, (this._leftFlipKnockbackTimer || 0) > 0, false, subDt, minNoseL, maxNoseL)
                    : this._clampFlipperRearArcAndTransfer('left', angL, nextAngL, vL, (this._leftFlipKnockbackTimer || 0) > 0, false, subDt);
                if (limL.clamped) {
                    this.finAngleLeft = limL.angle;
                    this.finVelLeft = (vL * limL.clampSign < 0) ? 0 : vL;
                } else {
                    this.finAngleLeft = nextAngL;
                    this.finVelLeft = vL;
                }
                this._leftWepFollowTimer = 0.22 + 0.24 * followCarry;
                const extL = (this.finExtensionLeft !== undefined ? this.finExtensionLeft : 1.0);
                this.finExtensionVelLeft = (this.finExtensionVelLeft || 0) + (targetExtL - extL) * extSpringKL * subDt - (this.finExtensionVelLeft || 0) * extDampingKL * subDt;
                this.finExtensionLeft = Math.max(0.85, Math.min(1.75, extL + this.finExtensionVelLeft * subDt));
            } else if (leftWepItem || leftShieldItem) {
                // Momentum-preserving passive/follow-through arm: coasts proportional to followThroughCarry before gliding to carry pose
                const w = leftWepItem || leftShieldItem;
                const rawI = Math.max(0.35, Number(w.inertia) || Number(w.swingInertia) || 1.1);
                const iEff = rawI / wepInertiaFavorDiv;
                const followCarry = Math.max(0.0, Math.min(0.85, Number(w.followThroughCarry) || 0.35));
                const followDurL = 0.22 + 0.24 * followCarry;
                let ftL = Math.max(0, (this._leftWepFollowTimer || 0) - subDt);
                this._leftWepFollowTimer = ftL;
                const ftNormL = Math.min(1.0, ftL / followDurL);
                const homeBlendL = (1.0 - ftNormL) * (1.0 - ftNormL);
                const tauMax = Math.max(5.0, (Number(w.swingTorque) || 26.0)) * ARM_ACCEL_MULT * leftMuscleEff * gripRecL * (0.15 + 0.85 * homeBlendL);
                const angDamp = Math.max(0.5, Number(w.angularDamping) || 4.0) * (1.0 - followCarry * 0.50 + 0.45 * homeBlendL);
                const kP = tauMax * 3.2 * homeBlendL;
                const kD = 2.0 * Math.sqrt(Math.max(1.0, kP * iEff)) * 0.58;
                const maxVel = Math.max(3.0, (Number(w.maxAngularVel) || Number(w.maxArmAngVel) || 12.5)) * ARM_SPEED_MULT;
                let angL = _normAng((this.finAngleLeft || 1.57) - bodyStep);
                let goalAngL = _normAng(targetL + leftYield);
                if (Math.abs(leftYield) > 0.005 && Math.abs(goalAngL) < REAR_FLIPPER_MIN_FIN_ANGLE) {
                    goalAngL = (angL >= 0 ? 1 : -1) * REAR_FLIPPER_MIN_FIN_ANGLE;
                }
                const errL = _flipperArcErr(angL, goalAngL);
                const pushIntoL = (leftBlockDir !== 0 && leftBlockResist > 0 && Math.sign(errL) === leftBlockDir);
                const blockScaleL = pushIntoL ? Math.max(0.0, 1.0 - leftBlockResist * 1.15) : 1.0;
                let vL = this.finVelLeft || 0;
                if (leftBlockDir !== 0 && leftBlockResist > 0 && vL * leftBlockDir > 0) {
                    vL *= Math.max(0.0, 1.0 - leftBlockResist * 0.85);
                }
                let tauDriveL = kP * errL - kD * vL;
                if (tauDriveL > tauMax) tauDriveL = tauMax;
                else if (tauDriveL < -tauMax) tauDriveL = -tauMax;
                vL += ((tauDriveL * blockScaleL) / iEff) * subDt;
                vL *= Math.exp(-angDamp * subDt);
                vL = Math.max(-maxVel, Math.min(maxVel, vL));
                if (leftBlockDir !== 0 && leftBlockResist >= 0.85 && vL * leftBlockDir > 0) {
                    vL = 0;
                }
                const nextAngL = _normAng(angL + vL * subDt);
                const limL = (cbBlendL > 0.005)
                    ? this._clampWeaponFlipperPivotAndTransfer('left', angL, nextAngL, vL, (this._leftFlipKnockbackTimer || 0) > 0, false, subDt,
                        -MAX_REAR_FLIPPER_ARC_RAD * (1.0 - cbBlendL),
                        MAX_REAR_FLIPPER_ARC_RAD + (WEAPON_FLIPPER_MAX_NOSE_RAD - MAX_REAR_FLIPPER_ARC_RAD) * cbBlendL)
                    : this._clampFlipperRearArcAndTransfer('left', angL, nextAngL, vL, (this._leftFlipKnockbackTimer || 0) > 0, false, subDt);
                if (limL.clamped) {
                    this.finAngleLeft = limL.angle;
                    this.finVelLeft = (vL * limL.clampSign < 0) ? 0 : vL;
                } else {
                    this.finAngleLeft = nextAngL;
                    this.finVelLeft = vL;
                }
                const extL = (this.finExtensionLeft !== undefined ? this.finExtensionLeft : 1.0);
                this.finExtensionVelLeft = (this.finExtensionVelLeft || 0) + (targetExtL - extL) * extSpringKL * subDt - (this.finExtensionVelLeft || 0) * extDampingKL * subDt;
                this.finExtensionLeft = Math.max(0.85, Math.min(1.75, extL + this.finExtensionVelLeft * subDt));
            } else {
                const errL = _normAng(targetL - (this.finAngleLeft || 1.57));
                this.finVelLeft = (this.finVelLeft || 0) + errL * springKL * subDt - (this.finVelLeft || 0) * dampingKL * subDt;
                this.finAngleLeft = _normAng((this.finAngleLeft || 1.57) + this.finVelLeft * subDt);
                const extL = (this.finExtensionLeft !== undefined ? this.finExtensionLeft : 1.0);
                this.finExtensionVelLeft = (this.finExtensionVelLeft || 0) + (targetExtL - extL) * extSpringKL * subDt - (this.finExtensionVelLeft || 0) * extDampingKL * subDt;
                this.finExtensionLeft = Math.max(0.85, Math.min(1.75, extL + this.finExtensionVelLeft * subDt));
            }

            if (rightSevered) {
                this.finVelRight = 0;
                this.finAngleRight = 1.57;
                this.finExtensionVelRight = 0;
                this.finExtensionRight = 1.0;
                recoilAngR = 0;
                recoilVelR = 0;
                cbAlphaR = 0;
                cbVelR = 0;
                cbBlendR = 0;
                cbBlendVelR = 0;
            } else {
                if (Math.abs(recoilAngR) > 1e-5 || Math.abs(recoilVelR) > 1e-5) {
                    const accRecR = -kRecoilR * recoilAngR - cRecoilR * recoilVelR;
                    recoilVelR += accRecR * subDt;
                    recoilAngR += recoilVelR * subDt;
                    if (recoilAngR > 1.15) { recoilAngR = 1.15; if (recoilVelR > 0) recoilVelR = 0; }
                    else if (recoilAngR < -1.15) { recoilAngR = -1.15; if (recoilVelR < 0) recoilVelR = 0; }
                }
                if (cbBlendTgtR > 0 || cbBlendR > 0.0005 || Math.abs(cbBlendVelR) > 0.0005) {
                    cbBlendVelR += ((cbBlendTgtR - cbBlendR) * rightBlendK - cbBlendVelR * rightBlendD) * subDt;
                    cbBlendR += cbBlendVelR * subDt;
                    if (cbBlendR < 0) { cbBlendR = 0; if (cbBlendVelR < 0) cbBlendVelR = 0; }
                    else if (cbBlendR > 1) { cbBlendR = 1; if (cbBlendVelR > 0) cbBlendVelR = 0; }
                }
                if (cbAlphaTgtR > 0 || cbAlphaR > 0.0005 || Math.abs(cbVelR) > 0.0005) {
                    let cbAccR = rightCbStiff * (cbAlphaTgtR - cbAlphaR) - rightCbDamp * cbVelR;
                    if (cbAccR > rightCbMaxAcc) cbAccR = rightCbMaxAcc;
                    else if (cbAccR < -rightCbMaxAcc) cbAccR = -rightCbMaxAcc;
                    cbVelR += cbAccR * subDt;
                    cbVelR *= rightCbDragExp;
                    if (cbVelR > rightCbMaxVelLim) cbVelR = rightCbMaxVelLim;
                    else if (cbVelR < -rightCbMaxVelLim) cbVelR = -rightCbMaxVelLim;
                    cbAlphaR += cbVelR * subDt;
                    if (cbAlphaR < WEAPON_FLIPPER_MIN_NOSE_RAD) { cbAlphaR = WEAPON_FLIPPER_MIN_NOSE_RAD; if (cbVelR < 0) cbVelR = 0; }
                    else if (cbAlphaR > WEAPON_FLIPPER_MAX_NOSE_RAD) { cbAlphaR = WEAPON_FLIPPER_MAX_NOSE_RAD; if (cbVelR > 0) cbVelR = 0; }
                }
            }
            if (rightSevered) {
                // already zeroed above
            } else if (rightArmAimNow) {
                // Three-phase torque-driven weapon/shield arm: ease-in windup, smoothstep momentum buildup, exponential drag
                const w = rightWepItem || this.heldShield;
                const rawI = Math.max(0.35, Number(w.inertia) || Number(w.swingInertia) || 1.1);
                const iEff = (rawI / wepInertiaFavorDiv) * (1.0 + (rightCbWeight - 1.0) * cbBlendR);
                const tauMax = Math.max(6.0, (Number(w.swingTorque) || 26.0)) * ARM_ACCEL_MULT * rightMuscleEff;
                const angDamp = Math.max(0.5, Number(w.angularDamping) || 4.0) * ARM_DAMP_MULT;
                const followCarry = Math.max(0.0, Math.min(0.85, Number(w.followThroughCarry) || 0.35));
                const maxVel = Math.max(3.0, (Number(w.maxAngularVel) || Number(w.maxArmAngVel) || 12.5)) * ARM_SPEED_MULT * (0.55 + 0.45 * rightMuscleEff);
                const kP = tauMax * 3.8;
                const kD = 2.0 * Math.sqrt(kP * iEff) * 0.48;
                const omegaRef = Math.max(1.5, maxVel * 0.45);
                let angR = _normAng((this.finAngleRight || 1.57) + bodyStep);
                const cbNoseR = Math.max(WEAPON_FLIPPER_MIN_NOSE_RAD, Math.min(WEAPON_FLIPPER_MAX_NOSE_RAD, cursorNoseTgtR + cbAlphaR));
                const goalNoseR = cursorNoseTgtR + (cbNoseR - cursorNoseTgtR) * cbBlendR;
                const minNoseR = -MAX_REAR_FLIPPER_ARC_RAD * (1.0 - cbBlendR);
                const maxNoseR = MAX_REAR_FLIPPER_ARC_RAD + (WEAPON_FLIPPER_MAX_NOSE_RAD - MAX_REAR_FLIPPER_ARC_RAD) * cbBlendR;
                let goalAngR = _normAng(Math.PI - goalNoseR + rightYield);
                if (Math.abs(rightYield) > 0.005 && Math.abs(goalAngR) < REAR_FLIPPER_MIN_FIN_ANGLE) {
                    goalAngR = (angR >= 0 ? 1 : -1) * REAR_FLIPPER_MIN_FIN_ANGLE;
                }
                const errR = _flipperArcErr(angR, goalAngR);
                const pushIntoR = (rightBlockDir !== 0 && rightBlockResist > 0 && Math.sign(errR) === rightBlockDir);
                const blockScaleR = pushIntoR ? Math.max(0.0, (1.0 - rightBlockResist * 1.15) * gripRecR) : 1.0;
                let vR = this.finVelRight || 0;
                if (rightBlockDir !== 0 && rightBlockResist > 0 && vR * rightBlockDir > 0) {
                    vR *= Math.max(0.0, 1.0 - rightBlockResist * 0.85);
                }
                let tauDriveR = kP * errR - kD * vR;
                if (tauDriveR > tauMax) tauDriveR = tauMax;
                else if (tauDriveR < -tauMax) tauDriveR = -tauMax;
                tauDriveR *= blockScaleR;
                const startBoostR = Math.max(0, Number(w.startAccelBoost) || 0);
                let momScaleR = 1.0;
                if (errR * vR > 0) {
                    const sN = Math.min(1.0, Math.abs(vR) / omegaRef);
                    const smR = sN * sN * (3.0 - 2.0 * sN);
                    const errFactorR = Math.min(1.0, Math.abs(errR) / 0.35);
                    momScaleR = (0.62 + 0.63 * smR) + startBoostR * (1.0 - smR) * errFactorR;
                } else if (Math.abs(vR) < omegaRef * 0.65 && Math.abs(errR) > 0.12) {
                    const sN = Math.min(1.0, Math.abs(vR) / omegaRef);
                    const smR = sN * sN * (3.0 - 2.0 * sN);
                    const errFactorR = Math.min(1.0, Math.abs(errR) / 0.35);
                    momScaleR = (0.62 + 0.38 * smR) + startBoostR * (1.0 - smR) * errFactorR;
                }
                vR += ((tauDriveR * momScaleR) / iEff) * subDt;
                const absErrR = Math.abs(errR);
                const eNormR = absErrR <= 0.05 ? 0 : (absErrR >= 0.45 ? 1 : (absErrR - 0.05) / 0.40);
                const nearTgtR = 1.0 - (eNormR * eNormR * (3.0 - 2.0 * eNormR));
                vR *= Math.exp(-angDamp * (0.28 + 0.92 * nearTgtR) * subDt);
                vR = Math.max(-maxVel, Math.min(maxVel, vR));
                if (rightBlockDir !== 0 && rightBlockResist >= 0.85 && vR * rightBlockDir > 0) {
                    vR = 0;
                }
                const nextAngR = _normAng(angR + vR * subDt);
                const limR = (cbBlendR > 0.005)
                    ? this._clampWeaponFlipperPivotAndTransfer('right', angR, nextAngR, vR, (this._rightFlipKnockbackTimer || 0) > 0, false, subDt, minNoseR, maxNoseR)
                    : this._clampFlipperRearArcAndTransfer('right', angR, nextAngR, vR, (this._rightFlipKnockbackTimer || 0) > 0, false, subDt);
                if (limR.clamped) {
                    this.finAngleRight = limR.angle;
                    this.finVelRight = (vR * limR.clampSign < 0) ? 0 : vR;
                } else {
                    this.finAngleRight = nextAngR;
                    this.finVelRight = vR;
                }
                this._rightWepFollowTimer = 0.22 + 0.24 * followCarry;
                const extR = (this.finExtensionRight !== undefined ? this.finExtensionRight : 1.0);
                this.finExtensionVelRight = (this.finExtensionVelRight || 0) + (targetExtR - extR) * extSpringKR * subDt - (this.finExtensionVelRight || 0) * extDampingKR * subDt;
                this.finExtensionRight = Math.max(0.85, Math.min(1.75, extR + this.finExtensionVelRight * subDt));
            } else if (rightWepItem || rightShieldItem) {
                // Momentum-preserving passive/follow-through arm: coasts proportional to followThroughCarry before gliding to carry pose
                const w = rightWepItem || rightShieldItem;
                const rawI = Math.max(0.35, Number(w.inertia) || Number(w.swingInertia) || 1.1);
                const iEff = rawI / wepInertiaFavorDiv;
                const followCarry = Math.max(0.0, Math.min(0.85, Number(w.followThroughCarry) || 0.35));
                const followDurR = 0.22 + 0.24 * followCarry;
                let ftR = Math.max(0, (this._rightWepFollowTimer || 0) - subDt);
                this._rightWepFollowTimer = ftR;
                const ftNormR = Math.min(1.0, ftR / followDurR);
                const homeBlendR = (1.0 - ftNormR) * (1.0 - ftNormR);
                const tauMax = Math.max(5.0, (Number(w.swingTorque) || 26.0)) * ARM_ACCEL_MULT * rightMuscleEff * gripRecR * (0.15 + 0.85 * homeBlendR);
                const angDamp = Math.max(0.5, Number(w.angularDamping) || 4.0) * (1.0 - followCarry * 0.50 + 0.45 * homeBlendR);
                const kP = tauMax * 3.2 * homeBlendR;
                const kD = 2.0 * Math.sqrt(Math.max(1.0, kP * iEff)) * 0.58;
                const maxVel = Math.max(3.0, (Number(w.maxAngularVel) || Number(w.maxArmAngVel) || 12.5)) * ARM_SPEED_MULT;
                let angR = _normAng((this.finAngleRight || 1.57) + bodyStep);
                let goalAngR = _normAng(targetR + rightYield);
                if (Math.abs(rightYield) > 0.005 && Math.abs(goalAngR) < REAR_FLIPPER_MIN_FIN_ANGLE) {
                    goalAngR = (angR >= 0 ? 1 : -1) * REAR_FLIPPER_MIN_FIN_ANGLE;
                }
                const errR = _flipperArcErr(angR, goalAngR);
                const pushIntoR = (rightBlockDir !== 0 && rightBlockResist > 0 && Math.sign(errR) === rightBlockDir);
                const blockScaleR = pushIntoR ? Math.max(0.0, 1.0 - rightBlockResist * 1.15) : 1.0;
                let vR = this.finVelRight || 0;
                if (rightBlockDir !== 0 && rightBlockResist > 0 && vR * rightBlockDir > 0) {
                    vR *= Math.max(0.0, 1.0 - rightBlockResist * 0.85);
                }
                let tauDriveR = kP * errR - kD * vR;
                if (tauDriveR > tauMax) tauDriveR = tauMax;
                else if (tauDriveR < -tauMax) tauDriveR = -tauMax;
                vR += ((tauDriveR * blockScaleR) / iEff) * subDt;
                vR *= Math.exp(-angDamp * subDt);
                vR = Math.max(-maxVel, Math.min(maxVel, vR));
                if (rightBlockDir !== 0 && rightBlockResist >= 0.85 && vR * rightBlockDir > 0) {
                    vR = 0;
                }
                const nextAngR = _normAng(angR + vR * subDt);
                const limR = (cbBlendR > 0.005)
                    ? this._clampWeaponFlipperPivotAndTransfer('right', angR, nextAngR, vR, (this._rightFlipKnockbackTimer || 0) > 0, false, subDt,
                        -MAX_REAR_FLIPPER_ARC_RAD * (1.0 - cbBlendR),
                        MAX_REAR_FLIPPER_ARC_RAD + (WEAPON_FLIPPER_MAX_NOSE_RAD - MAX_REAR_FLIPPER_ARC_RAD) * cbBlendR)
                    : this._clampFlipperRearArcAndTransfer('right', angR, nextAngR, vR, (this._rightFlipKnockbackTimer || 0) > 0, false, subDt);
                if (limR.clamped) {
                    this.finAngleRight = limR.angle;
                    this.finVelRight = (vR * limR.clampSign < 0) ? 0 : vR;
                } else {
                    this.finAngleRight = nextAngR;
                    this.finVelRight = vR;
                }
                const extR = (this.finExtensionRight !== undefined ? this.finExtensionRight : 1.0);
                this.finExtensionVelRight = (this.finExtensionVelRight || 0) + (targetExtR - extR) * extSpringKR * subDt - (this.finExtensionVelRight || 0) * extDampingKR * subDt;
                this.finExtensionRight = Math.max(0.85, Math.min(1.75, extR + this.finExtensionVelRight * subDt));
            } else {
                const errR = _normAng(targetR - (this.finAngleRight || 1.57));
                this.finVelRight = (this.finVelRight || 0) + errR * springKR * subDt - (this.finVelRight || 0) * dampingKR * subDt;
                this.finAngleRight = _normAng((this.finAngleRight || 1.57) + this.finVelRight * subDt);
                const extR = (this.finExtensionRight !== undefined ? this.finExtensionRight : 1.0);
                this.finExtensionVelRight = (this.finExtensionVelRight || 0) + (targetExtR - extR) * extSpringKR * subDt - (this.finExtensionVelRight || 0) * extDampingKR * subDt;
                this.finExtensionRight = Math.max(0.85, Math.min(1.75, extR + this.finExtensionVelRight * subDt));
            }

            // Clamp combined flipper angle (base + spring recoil) within the active anatomical arc;
            // the [0°, 135°] pivot limit blends in strictly with cock-back blend (cbBlend: 0 -> full rear arc, 1 -> [0°, 135°]).
            if (!leftSevered && (Math.abs(recoilAngL) > 1e-5 || Math.abs(recoilVelL) > 1e-5)) {
                const baseL = _normAng(this.finAngleLeft !== undefined ? this.finAngleLeft : 1.57);
                const effL = _normAng(baseL + recoilAngL);
                const recLimL = (leftClampWeapon && cbBlendL > 0.005)
                    ? this._clampWeaponFlipperPivotAndTransfer('left', baseL, effL, recoilVelL, true, false, subDt,
                        -MAX_REAR_FLIPPER_ARC_RAD * (1.0 - cbBlendL),
                        MAX_REAR_FLIPPER_ARC_RAD + (WEAPON_FLIPPER_MAX_NOSE_RAD - MAX_REAR_FLIPPER_ARC_RAD) * cbBlendL)
                    : this._clampFlipperRearArcAndTransfer('left', baseL, effL, recoilVelL, true, false, subDt);
                if (recLimL.clamped) {
                    recoilAngL = _normAng(recLimL.angle - baseL);
                    if (recoilVelL * recLimL.clampSign < 0) recoilVelL = 0;
                }
            }
            if (!rightSevered && (Math.abs(recoilAngR) > 1e-5 || Math.abs(recoilVelR) > 1e-5)) {
                const baseR = _normAng(this.finAngleRight !== undefined ? this.finAngleRight : 1.57);
                const effR = _normAng(baseR + recoilAngR);
                const recLimR = (rightClampWeapon && cbBlendR > 0.005)
                    ? this._clampWeaponFlipperPivotAndTransfer('right', baseR, effR, recoilVelR, true, false, subDt,
                        -MAX_REAR_FLIPPER_ARC_RAD * (1.0 - cbBlendR),
                        MAX_REAR_FLIPPER_ARC_RAD + (WEAPON_FLIPPER_MAX_NOSE_RAD - MAX_REAR_FLIPPER_ARC_RAD) * cbBlendR)
                    : this._clampFlipperRearArcAndTransfer('right', baseR, effR, recoilVelR, true, false, subDt);
                if (recLimR.clamped) {
                    recoilAngR = _normAng(recLimR.angle - baseR);
                    if (recoilVelR * recLimR.clampSign < 0) recoilVelR = 0;
                }
            }
        }

        // Persist spring recoil & inertial cock-back state (snap only sub-milliradian dust at rest)
        this.flipperRecoilAngleLeft = (Math.abs(recoilAngL) < 0.0005 && Math.abs(recoilVelL) < 0.002) ? 0 : recoilAngL;
        this.flipperRecoilVelLeft = (this.flipperRecoilAngleLeft === 0) ? 0 : recoilVelL;
        this.flipperRecoilAngleRight = (Math.abs(recoilAngR) < 0.0005 && Math.abs(recoilVelR) < 0.002) ? 0 : recoilAngR;
        this.flipperRecoilVelRight = (this.flipperRecoilAngleRight === 0) ? 0 : recoilVelR;
        this._leftFlipperCockBackAlpha = (cbAlphaL < 0.0005 && Math.abs(cbVelL) < 0.002) ? 0 : cbAlphaL;
        this._leftFlipperCockBackAlphaVel = (this._leftFlipperCockBackAlpha === 0) ? 0 : cbVelL;
        this._leftFlipperCockBackBlend = (cbBlendL < 0.0005 && Math.abs(cbBlendVelL) < 0.002) ? 0 : cbBlendL;
        this._leftFlipperCockBackBlendVel = (this._leftFlipperCockBackBlend === 0) ? 0 : cbBlendVelL;
        this._rightFlipperCockBackAlpha = (cbAlphaR < 0.0005 && Math.abs(cbVelR) < 0.002) ? 0 : cbAlphaR;
        this._rightFlipperCockBackAlphaVel = (this._rightFlipperCockBackAlpha === 0) ? 0 : cbVelR;
        this._rightFlipperCockBackBlend = (cbBlendR < 0.0005 && Math.abs(cbBlendVelR) < 0.002) ? 0 : cbBlendR;
        this._rightFlipperCockBackBlendVel = (this._rightFlipperCockBackBlend === 0) ? 0 : cbBlendVelR;

        // Persist decayed pressure & yield state (exponential decay, zero single-frame snap)
        if (dt !== _lastFinDt) {
            _lastFinDt = dt;
            _cachedFinBlockDecay = Math.exp(-12.0 * dt);
        }
        const blockDecay = _cachedFinBlockDecay;
        this._leftFlipHoldTimer = leftHoldT < 0.001 ? 0 : leftHoldT;
        this._leftFlipPressure = leftPressure < 0.002 ? 0 : leftPressure;
        this._leftFlipYieldAngle = (leftPressure === 0 && Math.abs(leftYield) < 0.001 && Math.abs(leftYieldVel) < 0.002) ? 0 : leftYield;
        this._leftFlipYieldVel = (this._leftFlipYieldAngle === 0) ? 0 : leftYieldVel;
        if (leftHoldT <= 0) {
            this._leftFlipBlockResist *= blockDecay;
            if (this._leftFlipBlockResist < 0.02) { this._leftFlipBlockResist = 0; this._leftFlipBlockDir = 0; }
        }

        this._rightFlipHoldTimer = rightHoldT < 0.001 ? 0 : rightHoldT;
        this._rightFlipPressure = rightPressure < 0.002 ? 0 : rightPressure;
        this._rightFlipYieldAngle = (rightPressure === 0 && Math.abs(rightYield) < 0.001 && Math.abs(rightYieldVel) < 0.002) ? 0 : rightYield;
        this._rightFlipYieldVel = (this._rightFlipYieldAngle === 0) ? 0 : rightYieldVel;
        if (rightHoldT <= 0) {
            this._rightFlipBlockResist *= blockDecay;
            if (this._rightFlipBlockResist < 0.02) { this._rightFlipBlockResist = 0; this._rightFlipBlockDir = 0; }
        }
        if ((this._leftFlipKnockbackTimer || 0) > 0) {
            this._leftFlipKnockbackTimer = Math.max(0, this._leftFlipKnockbackTimer - dt);
        }
        if ((this._rightFlipKnockbackTimer || 0) > 0) {
            this._rightFlipKnockbackTimer = Math.max(0, this._rightFlipKnockbackTimer - dt);
        }

        // Only clamp idle/swimming flippers (never clamp active 360° weapon/shield arms, and let released arms glide smoothly home!)
        if (!leftArmAimNow && !leftWepItem) {
            this.finAngleLeft = Math.max(0.44, Math.min(2.70, this.finAngleLeft));
        }
        if (!rightArmAimNow && !rightWepItem) {
            this.finAngleRight = Math.max(0.44, Math.min(2.70, this.finAngleRight));
        }
        this.weaponSwingAngularVel = weaponActiveNow
            ? (leftWeaponActiveNow && rightWeaponActiveNow
                ? (Math.abs(this.finVelLeft || 0) >= Math.abs(this.finVelRight || 0) ? (this.finVelLeft || 0) : (this.finVelRight || 0))
                : (leftWeaponActiveNow ? (this.finVelLeft || 0) : (this.finVelRight || 0)))
            : 0.0;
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
     * Computes effective rotational inertia I_body scaling with whale size, segment count, and density.
     * Updates and returns this.bodyInertia.
     */
    getBodyInertia() {
        const mass = (typeof this.getDensity === 'function') ? this.getDensity() : 1.0;
        const segCount = (this.nodes && this.nodes.length > 0) ? this.nodes.length : (this.maxTargetSegments || 11);
        const segDist = this.segmentDist || 10.9;
        const bodyLen = Math.max(40, segCount * segDist * 0.55);
        const inertia = Math.max(600, mass * bodyLen * bodyLen * 0.42);
        this.bodyInertia = inertia;
        return inertia;
    }

    /**
     * Recomputes total angular velocity from the three independent source-tagged buckets
     * (steering, weapon swing reaction, external knockback) and mirrors to legacy fields.
     */
    _syncAngularVelocity(maxSpin = 12.0) {
        const wSteer = Number.isFinite(this.omegaSteer) ? this.omegaSteer : 0;
        const wSwing = Number.isFinite(this.omegaSwing) ? this.omegaSwing : 0;
        const wKb = Number.isFinite(this.omegaKnockback) ? this.omegaKnockback : 0;
        let total = wSteer + wSwing + wKb;
        if (total > maxSpin) total = maxSpin;
        else if (total < -maxSpin) total = -maxSpin;
        this.angularVelocity = total;
        this.bodyAngVel = total;
        return total;
    }

    /**
     * Queues a weapon-swing hydrodynamic propulsion impulse (aft oar surge + lateral recoil)
     * to be integrated during the physics substep. Zero allocations.
     */
    queueSwingPropulsion(fwdDv, latDv, inertiaRatio = 0.25) {
        if (this.isDead || this.isMothership || this._swingPropulsionBlocked) return;
        const ratio = Math.max(0.05, Math.min(1.5, Number.isFinite(inertiaRatio) ? inertiaRatio : 0.25));
        if (Number.isFinite(fwdDv) && fwdDv > 0) {
            this._pendingSwingFwd = (this._pendingSwingFwd || 0) + fwdDv * ratio;
        }
        if (Number.isFinite(latDv) && latDv !== 0) {
            this._pendingSwingLat = (this._pendingSwingLat || 0) + latDv * ratio;
        }
        this._pendingSwingActive = true;
    }

    /**
     * Routes a rotational torque impulse (weapon swing pull, steering, external torque)
     * through the whale's source-tagged angular velocity buckets and unified total.
     */
    applyBodyTorque(torque, dt, maxSpin = 12.0, source = 'knockback') {
        if (this.isDead || this.isMothership || !Number.isFinite(torque) || !Number.isFinite(dt) || dt <= 0) return 0;
        const inertia = this.getBodyInertia();
        const dAngVel = (torque / inertia) * dt;
        let prevBucket = 0;
        let nextBucket = 0;
        if (source === 'steer') {
            prevBucket = Number.isFinite(this.omegaSteer) ? this.omegaSteer : 0;
            nextBucket = Math.max(-maxSpin, Math.min(maxSpin, prevBucket + dAngVel));
            this.omegaSteer = nextBucket;
        } else if (source === 'swing') {
            prevBucket = Number.isFinite(this.omegaSwing) ? this.omegaSwing : 0;
            nextBucket = Math.max(-maxSpin, Math.min(maxSpin, prevBucket + dAngVel));
            this.omegaSwing = nextBucket;
        } else {
            prevBucket = Number.isFinite(this.omegaKnockback) ? this.omegaKnockback : 0;
            nextBucket = Math.max(-maxSpin, Math.min(maxSpin, prevBucket + dAngVel));
            this.omegaKnockback = nextBucket;
        }
        this._syncAngularVelocity(maxSpin);
        return nextBucket - prevBucket;
    }

    /**
     * Applies an off-center collision torque impulse so impacts (including on no-AI/passive whales)
     * rotate and tilt the head and propagate organically down the trailing spine chain.
     * Defaults to the 'knockback' bucket (curved lateral slip only, never forward thrust).
     */
    applyCollisionTorque(hitX, hitY, forceX, forceY, scale = 1.0, source = 'knockback') {
        if (this.isDead || this.isMothership) return 0;
        const rx = hitX - this.x;
        const ry = hitY - this.y;
        const torque = rx * forceY - ry * forceX;
        if (torque === 0) return 0;

        const inertia = this.getBodyInertia();
        const dAngVel = (torque / inertia) * scale;
        const maxSpin = 12.0;

        let prevBucket = 0;
        let nextBucket = 0;
        if (source === 'steer') {
            prevBucket = Number.isFinite(this.omegaSteer) ? this.omegaSteer : 0;
            nextBucket = Math.max(-maxSpin, Math.min(maxSpin, prevBucket + dAngVel));
            this.omegaSteer = nextBucket;
        } else if (source === 'swing') {
            prevBucket = Number.isFinite(this.omegaSwing) ? this.omegaSwing : 0;
            nextBucket = Math.max(-maxSpin, Math.min(maxSpin, prevBucket + dAngVel));
            this.omegaSwing = nextBucket;
        } else {
            prevBucket = Number.isFinite(this.omegaKnockback) ? this.omegaKnockback : 0;
            nextBucket = Math.max(-maxSpin, Math.min(maxSpin, prevBucket + dAngVel));
            this.omegaKnockback = nextBucket;
        }
        this._syncAngularVelocity(maxSpin);
        return nextBucket - prevBucket;
    }

    /**
     * Muscle efficiency multiplier (0..1) for a flipper based on stamina, daze, flipper HP, and healing state.
     * Healthy & rested flippers return 1.0 so baseline feel is untouched; exhausted/dazed/injured flippers weaken.
     */
    getFlipperMuscleEfficiency(side) {
        if (this.isDead) return 0.0;
        const slot = (side === 'left' || side === -1) ? 'left' : 'right';
        if (typeof this.isFlipperSevered === 'function' && this.isFlipperSevered(slot)) return 0.0;
        const infDash = (this.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes);
        let stamMult = 1.0;
        if (!infDash && typeof this.stamina === 'number') {
            const maxS = (typeof this.staminaMax === 'number' && this.staminaMax > 0) ? this.staminaMax : 200;
            const sRatio = Math.max(0.0, Math.min(1.0, this.stamina / maxS));
            stamMult = this.isStaminaExhausted ? 0.35 : (0.50 + 0.50 * Math.sqrt(sRatio));
        }
        const dazeMult = (typeof this.getDazedTurnMultiplier === 'function')
            ? Math.max(0.25, this.getDazedTurnMultiplier())
            : Math.max(0.25, 1.0 - Math.max(0, Math.min(100, Number(this.dazeValue) || 0)) * 0.005);
        let hpMult = 1.0;
        if (typeof this.getFlipperState === 'function') {
            const fs = this.getFlipperState(slot);
            if (fs && fs.maxHp > 0 && typeof fs.hp === 'number') {
                hpMult = 0.45 + 0.55 * Math.max(0.0, Math.min(1.0, fs.hp / fs.maxHp));
            }
        }
        const healMult = (typeof this.getDynamicHealingMultiplier === 'function')
            ? Math.max(0.60, Math.min(1.0, this.getDynamicHealingMultiplier()))
            : 1.0;
        return Math.max(0.20, Math.min(1.0, stamMult * dazeMult * hpMult * healMult));
    }

    /**
     * Finite physical push strength for a flipper, derived from body density/mass and current muscle efficiency.
     */
    getFlipperStrength(side) {
        if (this.isDead) return 0.0;
        const eff = this.getFlipperMuscleEfficiency(side);
        if (eff <= 0) return 0.0;
        const dens = (typeof this.getDensity === 'function') ? Math.max(0.25, this.getDensity()) : 1.0;
        return Math.pow(dens, 0.70) * eff;
    }

    /**
     * Registers a physical contact blocker against a flipper in finAngle space (`blockDir` = -1 or +1).
     * `resistRatio` in [0, 1]: 1.0 = immovable rock/mothership, 0.5 = equal-strength whale.
     * Optional `pressureLoad` in [0, 1] feeds the unified normalized flipper pressure field.
     */
    registerFlipperBlock(side, blockDir, resistRatio, pressureLoad) {
        if (this.isDead || !blockDir) return;
        const slot = (side === 'left' || side === -1) ? 'left' : 'right';
        const dir = blockDir > 0 ? 1 : -1;
        const r = Math.max(0.0, Math.min(1.0, Number(resistRatio) || 0));
        const p = (typeof pressureLoad === 'number' && Number.isFinite(pressureLoad))
            ? Math.max(0.0, Math.min(1.0, pressureLoad))
            : r;
        if (r <= 0.01 && p <= 0.01) return;
        if (slot === 'left') {
            if ((this._leftFlipHoldTimer || 0) <= 0 || this._leftFlipBlockDir === 0) {
                if (r >= (this._leftFlipBlockResist || 0) || this._leftFlipBlockDir === 0) {
                    this._leftFlipBlockDir = dir;
                    this._leftFlipBlockResist = r;
                }
            }
            if (p > (this._leftFlipPressure || 0)) {
                this._leftFlipPressure = p;
            }
        } else {
            if ((this._rightFlipHoldTimer || 0) <= 0 || this._rightFlipBlockDir === 0) {
                if (r >= (this._rightFlipBlockResist || 0) || this._rightFlipBlockDir === 0) {
                    this._rightFlipBlockDir = dir;
                    this._rightFlipBlockResist = r;
                }
            }
            if (p > (this._rightFlipPressure || 0)) {
                this._rightFlipPressure = p;
            }
        }
    }

    /**
     * Enforces the blended weapon-flipper pivot arc (defaults to [0°, 90°] from nose when fully inside
     * the cock-back region; smoothly widens back to [-MAX_REAR, +MAX_REAR] as cock-back blends out).
     * Transfers blocked knockback angular velocity cleanly into body turn.
     */
    _clampWeaponFlipperPivotAndTransfer(side, prevAngle, candAngle, excessFinVel, transferToBody = false, isStaticContact = false, dtStep = 0.016, minNoseRad = WEAPON_FLIPPER_MIN_NOSE_RAD, maxNoseRad = WEAPON_FLIPPER_MAX_NOSE_RAD) {
        if (!this._rearArcScratch) this._rearArcScratch = { angle: 0, clamped: false, overflowRad: 0, clampSign: 0 };
        const out = this._rearArcScratch;
        const _norm = (typeof normalizeAngle === 'function')
            ? normalizeAngle
            : (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
        const a = _norm(Number.isFinite(candAngle) ? candAngle : 1.57);
        const nose = (a >= 0) ? (Math.PI - a) : -(Math.PI + a);
        if (nose >= minNoseRad && nose <= maxNoseRad) {
            out.angle = a;
            out.clamped = false;
            out.overflowRad = 0;
            out.clampSign = 0;
            return out;
        }
        let clamped = _norm(Math.PI - maxNoseRad);
        let overflowRad = 0;
        let clampSign = 1; // +1 blocks negative finVel (aft), -1 blocks positive finVel (cross-nose)
        if (nose > maxNoseRad) {
            clamped = _norm(Math.PI - maxNoseRad);
            overflowRad = nose - maxNoseRad;
            clampSign = 1;
        } else {
            clamped = _norm(Math.PI - minNoseRad);
            overflowRad = minNoseRad - nose;
            clampSign = -1;
        }
        out.angle = clamped;
        out.clamped = true;
        out.overflowRad = overflowRad;
        out.clampSign = clampSign;

        if (transferToBody && !this.isDead && !this.isMothership && Number.isFinite(excessFinVel) && excessFinVel * clampSign < 0) {
            const slot = (side === 'left' || side === -1) ? 'left' : 'right';
            const sideSign = (slot === 'left') ? -1 : 1;
            const omegaOverflow = Math.abs(excessFinVel);
            if (omegaOverflow > 0.05) {
                const held = (slot === 'left') ? this.leftFlipperItem : this.rightFlipperItem;
                const wLen = held ? Math.max(12, held.worldLength || held.baseWorldLength || 72) : 48;
                const wIn = held
                    ? Math.max(0.35, Number(held.inertia) || Number(held.swingInertia) || 1.1)
                    : 0.45;
                const iWepPhys = Math.max(280, wIn * (wLen * 0.48) * (wLen * 0.48));
                // armWorld = bodyAng + sideSign * (PI - finAngle) => d(armWorld)/d(finAngle) = -sideSign
                const worldTurnSign = -sideSign * (excessFinVel >= 0 ? 1 : -1);
                const safeDt = (dtStep > 0.0001 && dtStep <= 0.05) ? dtStep : 0.016;
                let tauOverflow = (worldTurnSign * omegaOverflow * iWepPhys * REAR_FLIPPER_TURN_TRANSFER_K) / safeDt;
                if (isStaticContact) {
                    const maxStaticTau = (REAR_FLIPPER_STATIC_MAX_DV * this.getBodyInertia()) / safeDt;
                    if (tauOverflow > maxStaticTau) tauOverflow = maxStaticTau;
                    else if (tauOverflow < -maxStaticTau) tauOverflow = -maxStaticTau;
                }
                this.applyBodyTorque(tauOverflow, safeDt, 12.0, 'knockback');
            }
        }
        return out;
    }

    /**
     * Enforces the symmetrical rear flipper boundary (MAX_REAR_FLIPPER_ARC_RAD from nose).
     * When a flipper angle is driven past REAR_FLIPPER_MIN_FIN_ANGLE into the rear flank/tail zone,
     * clamps it strictly at the boundary and transfers blocked knockback angular velocity into body turn.
     */
    _clampFlipperRearArcAndTransfer(side, prevAngle, candAngle, excessFinVel, transferToBody = false, isStaticContact = false, dtStep = 0.016) {
        if (!this._rearArcScratch) this._rearArcScratch = { angle: 0, clamped: false, overflowRad: 0, clampSign: 0 };
        const out = this._rearArcScratch;
        const _norm = (typeof normalizeAngle === 'function')
            ? normalizeAngle
            : (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
        const a = _norm(Number.isFinite(candAngle) ? candAngle : 1.57);
        const p = _norm(Number.isFinite(prevAngle) ? prevAngle : 1.57);
        if (Math.abs(a) >= REAR_FLIPPER_MIN_FIN_ANGLE) {
            out.angle = a;
            out.clamped = false;
            out.overflowRad = 0;
            out.clampSign = 0;
            return out;
        }
        const clampSign = (Math.abs(p) >= 0.05) ? (p >= 0 ? 1 : -1) : 1;
        const clamped = clampSign * REAR_FLIPPER_MIN_FIN_ANGLE;
        const overflowRad = Math.max(0, (clamped - a) * clampSign);
        out.angle = clamped;
        out.clamped = true;
        out.overflowRad = overflowRad;
        out.clampSign = clampSign;

        if (transferToBody && !this.isDead && !this.isMothership && Number.isFinite(excessFinVel) && excessFinVel * clampSign < 0) {
            const slot = (side === 'left' || side === -1) ? 'left' : 'right';
            const sideSign = (slot === 'left') ? -1 : 1;
            const omegaOverflow = Math.abs(excessFinVel);
            if (omegaOverflow > 0.05) {
                const held = (slot === 'left') ? this.leftFlipperItem : this.rightFlipperItem;
                const wLen = held ? Math.max(12, held.worldLength || held.baseWorldLength || 72) : 48;
                const wIn = held
                    ? Math.max(0.35, Number(held.inertia) || Number(held.swingInertia) || 1.1)
                    : 0.45;
                const iWepPhys = Math.max(280, wIn * (wLen * 0.48) * (wLen * 0.48));
                // armWorld = bodyAng + sideSign * (PI - finAngle) => d(armWorld)/d(finAngle) = -sideSign
                const worldTurnSign = -sideSign * (excessFinVel >= 0 ? 1 : -1);
                const safeDt = (dtStep > 0.0001 && dtStep <= 0.05) ? dtStep : 0.016;
                let tauOverflow = (worldTurnSign * omegaOverflow * iWepPhys * REAR_FLIPPER_TURN_TRANSFER_K) / safeDt;
                if (isStaticContact) {
                    const maxStaticTau = (REAR_FLIPPER_STATIC_MAX_DV * this.getBodyInertia()) / safeDt;
                    if (tauOverflow > maxStaticTau) tauOverflow = maxStaticTau;
                    else if (tauOverflow < -maxStaticTau) tauOverflow = -maxStaticTau;
                }
                this.applyBodyTorque(tauOverflow, safeDt, 12.0, 'knockback');
            }
        }
        return out;
    }

    /**
     * Rapidly clears contact-skin hold and pressure on a flipper when pulling away from an obstacle.
     */
    releaseFlipperContactHold(side, decayFactor = 0.25) {
        const slot = (side === 'left' || side === -1) ? 'left' : 'right';
        const d = Math.max(0, Math.min(1.0, Number(decayFactor)));
        if (slot === 'left') {
            this._leftFlipHoldTimer = 0;
            this._leftFlipPressure = (this._leftFlipPressure || 0) * d;
            if (this._leftFlipPressure < 0.02) this._leftFlipPressure = 0;
            this._leftFlipBlockDir = 0;
            this._leftFlipBlockResist = 0;
            this._leftFlipYieldVel = 0;
        } else {
            this._rightFlipHoldTimer = 0;
            this._rightFlipPressure = (this._rightFlipPressure || 0) * d;
            if (this._rightFlipPressure < 0.02) this._rightFlipPressure = 0;
            this._rightFlipBlockDir = 0;
            this._rightFlipBlockResist = 0;
            this._rightFlipYieldVel = 0;
        }
    }

    /**
     * Smooth, non-bouncing Stage B shoulder yield for static obstacle pressing.
     * Adjusts yield offset & flipper angle directly without injecting spring-fighting velocity spikes.
     */
    applyFlipperStaticYield(side, yieldDeltaRad, blockDir, pressureLoad, holdSec = 0.055) {
        if (this.isDead || this.isMothership) return;
        const slot = (side === 'left' || side === -1) ? 'left' : 'right';
        if (typeof this.isFlipperSevered === 'function' && this.isFlipperSevered(slot)) return;
        const FLIP_ARC_MIN = REAR_FLIPPER_MIN_FIN_ANGLE;
        const FLIP_ARC_MAX = Math.PI - 0.32;
        const _norm = (typeof normalizeAngle === 'function')
            ? normalizeAngle
            : (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
        const dAng = Math.max(-0.08, Math.min(0.08, Number(yieldDeltaRad) || 0));
        const p = Math.max(0.0, Math.min(1.0, Number(pressureLoad) || 0.90));
        const rawH = (typeof holdSec === 'number' && Number.isFinite(holdSec)) ? holdSec : 0.055;
        const h = Math.max(0.0, Math.min(0.12, rawH));
        if (slot === 'left') {
            // Keep shoulder block polarity latched while actively held against a wall
            const latchedDir = ((this._leftFlipHoldTimer || 0) > 0 && (this._leftFlipBlockDir || 0) !== 0)
                ? this._leftFlipBlockDir
                : (blockDir ? (blockDir > 0 ? 1 : -1) : 0);
            if (latchedDir !== 0) {
                this._leftFlipBlockDir = latchedDir;
                this._leftFlipBlockResist = 1.0;
            }
            const signedAng = (latchedDir !== 0) ? (-latchedDir * Math.abs(dAng)) : dAng;
            if (h > 0) {
                this._leftFlipPressure = Math.max(this._leftFlipPressure || 0, p);
                this._leftFlipHoldTimer = Math.max(this._leftFlipHoldTimer || 0, h);
            }
            this._leftFlipYieldVel = 0;
            this.finVelLeft = 0;
            if (Math.abs(signedAng) > 1e-5) {
                const curA = (this.finAngleLeft !== undefined ? this.finAngleLeft : 1.57);
                const nextA = _norm(curA + signedAng);
                const cbBlendNowL = Number.isFinite(this._leftFlipperCockBackBlend) ? this._leftFlipperCockBackBlend : 0;
                const useCbLimL = Boolean(cbBlendNowL > 0.005 && this.leftFlipperItem && !this.leftFlipperItem.isDead && !this.leftFlipperItem.isBroken
                    && (this.leftFlipperItem.isWeapon || this.leftFlipperItem.category === 'weapon')
                    && !this.leftFlipperItem.isTrident && !this.leftFlipperItem.isJavelin
                    && this.leftFlipperItem.category !== 'trident' && this.leftFlipperItem.category !== 'javelin');
                const rearRes = useCbLimL
                    ? this._clampWeaponFlipperPivotAndTransfer('left', curA, nextA, 0, false, true, 0.016,
                        -MAX_REAR_FLIPPER_ARC_RAD * (1.0 - cbBlendNowL),
                        MAX_REAR_FLIPPER_ARC_RAD + (WEAPON_FLIPPER_MAX_NOSE_RAD - MAX_REAR_FLIPPER_ARC_RAD) * cbBlendNowL)
                    : this._clampFlipperRearArcAndTransfer('left', curA, nextA, 0, false, true);
                const clampedA = rearRes.clamped ? rearRes.angle : ((!useCbLimL && nextA > FLIP_ARC_MAX && nextA < Math.PI) ? FLIP_ARC_MAX : nextA);
                const applied = clampedA - curA;
                this.finAngleLeft = clampedA;
                this._leftFlipYieldAngle = Math.max(-1.10, Math.min(1.10, (this._leftFlipYieldAngle || 0) + applied));
            }
            if (this.leftFlipperItem) this._leftWepFollowTimer = Math.max(this._leftWepFollowTimer || 0, 0.16);
        } else {
            const latchedDir = ((this._rightFlipHoldTimer || 0) > 0 && (this._rightFlipBlockDir || 0) !== 0)
                ? this._rightFlipBlockDir
                : (blockDir ? (blockDir > 0 ? 1 : -1) : 0);
            if (latchedDir !== 0) {
                this._rightFlipBlockDir = latchedDir;
                this._rightFlipBlockResist = 1.0;
            }
            const signedAng = (latchedDir !== 0) ? (-latchedDir * Math.abs(dAng)) : dAng;
            if (h > 0) {
                this._rightFlipPressure = Math.max(this._rightFlipPressure || 0, p);
                this._rightFlipHoldTimer = Math.max(this._rightFlipHoldTimer || 0, h);
            }
            this._rightFlipYieldVel = 0;
            this.finVelRight = 0;
            if (Math.abs(signedAng) > 1e-5) {
                const curA = (this.finAngleRight !== undefined ? this.finAngleRight : 1.57);
                const nextA = _norm(curA + signedAng);
                const cbBlendNowR = Number.isFinite(this._rightFlipperCockBackBlend) ? this._rightFlipperCockBackBlend : 0;
                const useCbLimR = Boolean(cbBlendNowR > 0.005 && this.rightFlipperItem && !this.rightFlipperItem.isDead && !this.rightFlipperItem.isBroken
                    && (this.rightFlipperItem.isWeapon || this.rightFlipperItem.category === 'weapon')
                    && !this.rightFlipperItem.isTrident && !this.rightFlipperItem.isJavelin
                    && this.rightFlipperItem.category !== 'trident' && this.rightFlipperItem.category !== 'javelin');
                const rearRes = useCbLimR
                    ? this._clampWeaponFlipperPivotAndTransfer('right', curA, nextA, 0, false, true, 0.016,
                        -MAX_REAR_FLIPPER_ARC_RAD * (1.0 - cbBlendNowR),
                        MAX_REAR_FLIPPER_ARC_RAD + (WEAPON_FLIPPER_MAX_NOSE_RAD - MAX_REAR_FLIPPER_ARC_RAD) * cbBlendNowR)
                    : this._clampFlipperRearArcAndTransfer('right', curA, nextA, 0, false, true);
                const clampedA = rearRes.clamped ? rearRes.angle : ((!useCbLimR && nextA > FLIP_ARC_MAX && nextA < Math.PI) ? FLIP_ARC_MAX : nextA);
                const applied = clampedA - curA;
                this.finAngleRight = clampedA;
                this._rightFlipYieldAngle = Math.max(-1.10, Math.min(1.10, (this._rightFlipYieldAngle || 0) + applied));
            }
            if (this.rightFlipperItem) this._rightWepFollowTimer = Math.max(this._rightWepFollowTimer || 0, 0.16);
        }
    }

    /**
     * Refreshes the resting contact-skin hold on a flipper shoulder joint without moving it.
     */
    holdFlipperContact(side, blockDir, minPressure = 0.90, holdSec = 0.055) {
        if (this.isDead || this.isMothership) return;
        const rawH = (typeof holdSec === 'number' && Number.isFinite(holdSec)) ? holdSec : 0.055;
        if (rawH <= 0) return;
        const slot = (side === 'left' || side === -1) ? 'left' : 'right';
        const p = Math.max(0.0, Math.min(1.0, Number(minPressure) || 0.90));
        const h = Math.max(0.008, Math.min(0.12, rawH));
        if (slot === 'left') {
            if ((this._leftFlipHoldTimer || 0) <= 0 || (this._leftFlipBlockDir || 0) === 0) {
                if (blockDir) {
                    this._leftFlipBlockDir = blockDir > 0 ? 1 : -1;
                    this._leftFlipBlockResist = 1.0;
                }
            }
            if (p > (this._leftFlipPressure || 0)) this._leftFlipPressure = p;
            if (h > (this._leftFlipHoldTimer || 0)) this._leftFlipHoldTimer = h;
            this._leftFlipYieldVel = 0;
            if ((this._leftFlipBlockDir || 0) !== 0 && (this.finVelLeft || 0) * this._leftFlipBlockDir > 0) this.finVelLeft = 0;
        } else {
            if ((this._rightFlipHoldTimer || 0) <= 0 || (this._rightFlipBlockDir || 0) === 0) {
                if (blockDir) {
                    this._rightFlipBlockDir = blockDir > 0 ? 1 : -1;
                    this._rightFlipBlockResist = 1.0;
                }
            }
            if (p > (this._rightFlipPressure || 0)) this._rightFlipPressure = p;
            if (h > (this._rightFlipHoldTimer || 0)) this._rightFlipHoldTimer = h;
            this._rightFlipYieldVel = 0;
            if ((this._rightFlipBlockDir || 0) !== 0 && (this.finVelRight || 0) * this._rightFlipBlockDir > 0) this.finVelRight = 0;
        }
    }

    /**
     * Applies dynamic rotational knockback / Stage B shoulder yield directly to a flipper
     * using the 2D cross product around the flipper's shoulder socket, gated by finite flipper
     * strength and clamped within the anatomical rear arc (transferring excess momentum to body turn).
     */
    applyFlipperCollisionTorque(side, hitX, hitY, forceX, forceY, scale = 1.0) {
        if (this.isDead || this.isMothership) return;
        const slot = (side === 'left' || side === -1) ? 'left' : 'right';
        if (typeof this.isFlipperSevered === 'function' && this.isFlipperSevered(slot)) return;
        const sideSign = (slot === 'left') ? -1 : 1;
        let sockX = this.x;
        let sockY = this.y;
        let gripX = this.x;
        let gripY = this.y;
        if (typeof getWhaleFlipperWorldPos === 'function') {
            if (!this._flipTorqueScratch) this._flipTorqueScratch = { x: 0, y: 0, sockX: 0, sockY: 0, angle: 0 };
            const fp = getWhaleFlipperWorldPos(this, slot, this._flipTorqueScratch);
            sockX = fp.sockX;
            sockY = fp.sockY;
            gripX = fp.x;
            gripY = fp.y;
        }
        const rx = hitX - sockX;
        const ry = hitY - sockY;
        let torque = rx * forceY - ry * forceX;

        // Axial compression fallback: when a strike drives straight down the flipper shaft into the shoulder
        // (e.g. head-on frontal joust hit), convert the axial push into backward spring give so the flipper
        // pivots smoothly instead of locking rigidly.
        const sgx = gripX - sockX;
        const sgy = gripY - sockY;
        const sgLen = Math.hypot(sgx, sgy);
        const fMag = Math.hypot(forceX, forceY);
        const _norm = (typeof normalizeAngle === 'function')
            ? normalizeAngle
            : (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
        const baseCurA = _norm(slot === 'left'
            ? (this.finAngleLeft !== undefined ? this.finAngleLeft : 1.57)
            : (this.finAngleRight !== undefined ? this.finAngleRight : 1.57));
        const curRecoilA = (slot === 'left')
            ? (Number.isFinite(this.flipperRecoilAngleLeft) ? this.flipperRecoilAngleLeft : 0)
            : (Number.isFinite(this.flipperRecoilAngleRight) ? this.flipperRecoilAngleRight : 0);
        const curA = _norm(baseCurA + curRecoilA);
        // Near dead-forward (±PI), always fold backward onto this flipper's own anatomical flank (clampSign = +1)
        // rather than flipping polarity across the ±PI branch cut.
        const clampSign = (Math.abs(baseCurA) >= Math.PI - 0.10 || Math.abs(baseCurA) < 0.05) ? 1 : (baseCurA >= 0 ? 1 : -1);

        let axialBiasDVel = 0;
        if (sgLen > 2.0 && fMag > 0.01) {
            const axialPush = -(forceX * (sgx / sgLen) + forceY * (sgy / sgLen));
            if (axialPush > 0) {
                const minShoulderLever = Math.max(18, sgLen * 0.85);
                const torqueFrac = Math.min(1.0, Math.abs(torque) / Math.max(1, fMag * minShoulderLever));
                axialBiasDVel = -clampSign * axialPush * minShoulderLever * (1.0 - torqueFrac);
            }
        }
        if (torque === 0 && axialBiasDVel === 0) return;

        // Gate torque feedback by finite flipper strength so whipping a weapon cannot spin-launch the joint
        const flipStr = this.getFlipperStrength(slot);
        const muscleEff = this.getFlipperMuscleEfficiency(slot);
        const maxTorque = Math.max(4500, (14000 + flipStr * 12000) * Math.max(0.35, muscleEff));
        if (torque > maxTorque) torque = maxTorque;
        else if (torque < -maxTorque) torque = -maxTorque;

        const held = (slot === 'left') ? this.leftFlipperItem : this.rightFlipperItem;
        const cbBlendNow = (slot === 'left')
            ? (Number.isFinite(this._leftFlipperCockBackBlend) ? this._leftFlipperCockBackBlend : 0)
            : (Number.isFinite(this._rightFlipperCockBackBlend) ? this._rightFlipperCockBackBlend : 0);
        const isWeaponPivot = Boolean(cbBlendNow > 0.005 && held && !held.isDead && !held.isBroken
            && (held.isWeapon || held.category === 'weapon')
            && !held.isTrident && !held.isJavelin && held.category !== 'trident' && held.category !== 'javelin');
        const effMinNose = isWeaponPivot ? (-MAX_REAR_FLIPPER_ARC_RAD * (1.0 - cbBlendNow)) : -MAX_REAR_FLIPPER_ARC_RAD;
        const effMaxNose = isWeaponPivot ? (MAX_REAR_FLIPPER_ARC_RAD + (WEAPON_FLIPPER_MAX_NOSE_RAD - MAX_REAR_FLIPPER_ARC_RAD) * cbBlendNow) : MAX_REAR_FLIPPER_ARC_RAD;
        const minPivotFinAng = isWeaponPivot ? _norm(Math.PI - effMaxNose) : REAR_FLIPPER_MIN_FIN_ANGLE;
        const itemInertia = (held && Number.isFinite(held.inertia))
            ? Math.max(0.4, held.inertia)
            : ((held && Number.isFinite(held.swingInertia))
                ? Math.max(0.35, held.swingInertia)
                : ((held && Number.isFinite(held.baseMass)) ? Math.max(0.35, held.baseMass * 0.65) : 0.45));
        const bodyScale = (typeof this.getDensity === 'function') ? Math.max(0.75, Math.min(1.5, Math.sqrt(this.getDensity()))) : 1.0;
        const inertia = Math.max(900, itemInertia * 1150 * bodyScale);
        // armWorld = bodyAng + sideSign * (PI - finAngle) => d(armWorld)/d(finAngle) = -sideSign
        let dFinVel = (((-sideSign) * (torque / inertia)) + (axialBiasDVel / inertia)) * scale;
        if (dFinVel > 14) dFinVel = 14;
        else if (dFinVel < -14) dFinVel = -14;
        const normPressure = Math.min(1.0, (Math.abs(torque) + Math.abs(axialBiasDVel)) / Math.max(1, maxTorque * 0.85));
        const curNose = (curA >= 0) ? (Math.PI - curA) : -(Math.PI + curA);
        const atRearLimit = isWeaponPivot ? (curNose >= effMaxNose - 0.02) : (Math.abs(curA) <= minPivotFinAng + 0.02);
        const atFwdLimit = isWeaponPivot && (curNose <= effMinNose + 0.02);
        const pushesIntoRear = atRearLimit && (dFinVel * clampSign < 0);
        const pushesIntoFwd = atFwdLimit && (dFinVel > 0);
        if (isWeaponPivot) {
            const limNow = this._clampWeaponFlipperPivotAndTransfer(slot, baseCurA, curA, 0, false, false, 0.016, effMinNose, effMaxNose);
            if (limNow.clamped) {
                if (slot === 'left') this.flipperRecoilAngleLeft = _norm(limNow.angle - baseCurA);
                else this.flipperRecoilAngleRight = _norm(limNow.angle - baseCurA);
            }
        } else if (Math.abs(curA) < minPivotFinAng) {
            const clampedNow = clampSign * minPivotFinAng;
            if (slot === 'left') {
                this.flipperRecoilAngleLeft = _norm(clampedNow - baseCurA);
            } else {
                this.flipperRecoilAngleRight = _norm(clampedNow - baseCurA);
            }
        }
        if (pushesIntoRear || pushesIntoFwd) {
            const candOver = pushesIntoFwd ? _norm(Math.PI - (effMinNose - 0.05)) : _norm(curA + dFinVel * 0.016);
            if (isWeaponPivot) {
                this._clampWeaponFlipperPivotAndTransfer(slot, baseCurA, candOver, dFinVel, true, false, 0.016, effMinNose, effMaxNose);
            } else {
                this._clampFlipperRearArcAndTransfer(slot, baseCurA, candOver, dFinVel, true, false, 0.016);
            }
            dFinVel = 0;
            const blockSign = pushesIntoFwd ? -1 : clampSign;
            if (slot === 'left') {
                if ((this.flipperRecoilVelLeft || 0) * blockSign < 0) this.flipperRecoilVelLeft = 0;
                if ((this.finVelLeft || 0) * blockSign < 0) this.finVelLeft = 0;
            } else {
                if ((this.flipperRecoilVelRight || 0) * blockSign < 0) this.flipperRecoilVelRight = 0;
                if ((this.finVelRight || 0) * blockSign < 0) this.finVelRight = 0;
            }
        }
        // Route crisp impact give into the damped flipper recoil spring (75%) with a light arm follow-through nudge (25%)
        const dRecoilVel = dFinVel * 0.78;
        const dArmVel = dFinVel * 0.22;
        if (slot === 'left') {
            this.flipperRecoilVelLeft = Math.max(-16, Math.min(16, (this.flipperRecoilVelLeft || 0) + dRecoilVel));
            this.finVelLeft = Math.max(-18, Math.min(18, (this.finVelLeft || 0) + dArmVel));
            this._leftFlipYieldVel = Math.max(-8, Math.min(8, (this._leftFlipYieldVel || 0) * 0.5 + dArmVel * 0.35));
            this._leftFlipPressure = Math.max(this._leftFlipPressure || 0, normPressure * 0.55);
            this._leftFlipKnockbackTimer = Math.max(this._leftFlipKnockbackTimer || 0, 0.14);
            if (held) this._leftWepFollowTimer = Math.max(this._leftWepFollowTimer || 0, 0.22);
        } else {
            this.flipperRecoilVelRight = Math.max(-16, Math.min(16, (this.flipperRecoilVelRight || 0) + dRecoilVel));
            this.finVelRight = Math.max(-18, Math.min(18, (this.finVelRight || 0) + dArmVel));
            this._rightFlipYieldVel = Math.max(-8, Math.min(8, (this._rightFlipYieldVel || 0) * 0.5 + dArmVel * 0.35));
            this._rightFlipPressure = Math.max(this._rightFlipPressure || 0, normPressure * 0.55);
            this._rightFlipKnockbackTimer = Math.max(this._rightFlipKnockbackTimer || 0, 0.14);
            if (held) this._rightWepFollowTimer = Math.max(this._rightWepFollowTimer || 0, 0.22);
        }
    }

    /**
     * Synchronizes exhaustion lockout hysteresis:
     * - Hitting 0% latches exhaustion lockout (isStaminaExhausted = true).
     * - Lockout clears only once stamina recovers to >= staminaExhaustionThreshold (15%).
     */
    syncStaminaExhaustion() {
        const maxS = (typeof this.staminaMax === 'number' && this.staminaMax > 0) ? this.staminaMax : 200;
        if (this.isRobo && typeof this.maxFuel === 'number' && this.maxFuel > 0 && typeof this.fuel === 'number') {
            if (this._lastSyncedRoboFuel !== undefined && this.fuel !== this._lastSyncedRoboFuel) {
                this.stamina = (this.fuel / this.maxFuel) * maxS;
                this._lastSyncedRoboFuel = this.fuel;
            }
        }
        const cur = (typeof this.stamina === 'number') ? this.stamina : maxS;
        const clamped = Math.max(0, Math.min(maxS, cur));
        this.stamina = clamped;
        if (this.isRobo && typeof this.maxFuel === 'number' && this.maxFuel > 0) {
            this._lastSyncedRoboFuel = this.fuel;
        }
        const threshold = (typeof this.staminaExhaustionThreshold === 'number') ? this.staminaExhaustionThreshold : 15;
        if (clamped <= 0) {
            this.isStaminaExhausted = true;
        } else if (this.isStaminaExhausted && clamped >= threshold) {
            this.isStaminaExhausted = false;
        }
        return this.isStaminaExhausted;
    }

    /**
     * Returns true if weapons/shields (and stamina-gated abilities) may activate.
     */
    canUseStaminaAbility() {
        this.syncStaminaExhaustion();
        if (this.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes) {
            return true;
        }
        return !this.isStaminaExhausted && this.stamina > 0;
    }

    /**
     * Deducts from the universal shared stamina pool (0-100%) and latches exhaustion at 0%.
     */
    consumeStamina(amount) {
        const amt = Math.max(0, Number(amount) || 0);
        if (amt <= 0) return this.stamina;
        this._staminaDrainedThisTick = true;
        if (this.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes) {
            return this.stamina;
        }
        const maxS = (typeof this.staminaMax === 'number' && this.staminaMax > 0) ? this.staminaMax : 200;
        const cur = (typeof this.stamina === 'number') ? this.stamina : maxS;
        this.stamina = Math.max(0, cur - amt);
        if (this.isRobo && typeof this.maxFuel === 'number' && this.maxFuel > 0) {
            this.fuel = Math.max(0, Math.min(this.maxFuel, (this.stamina / maxS) * this.maxFuel));
            this._lastSyncedRoboFuel = this.fuel;
            this.chargeMeter = (this.fuel / this.maxFuel) * (this.maxCharges || 3);
        }
        if (this.stamina <= 0) {
            this.stamina = 0;
            this.isStaminaExhausted = true;
            if (this.isRobo) {
                this.isRoboProtecting = false;
                this.protectionTimer = 0;
            }
        }
        return this.stamina;
    }

    /**
     * Grants stamina back to the universal pool (0-100%) and clears exhaustion at >= 15%.
     */
    grantStamina(amount) {
        const amt = Math.max(0, Number(amount) || 0);
        if (amt <= 0) return this.stamina;
        const maxS = (typeof this.staminaMax === 'number' && this.staminaMax > 0) ? this.staminaMax : 200;
        const cur = (typeof this.stamina === 'number') ? this.stamina : maxS;
        this.stamina = Math.min(maxS, cur + amt);
        if (this.isRobo && typeof this.maxFuel === 'number' && this.maxFuel > 0) {
            this.fuel = Math.max(0, Math.min(this.maxFuel, (this.stamina / maxS) * this.maxFuel));
            this._lastSyncedRoboFuel = this.fuel;
            this.chargeMeter = (this.fuel / this.maxFuel) * (this.maxCharges || 3);
        }
        this.syncStaminaExhaustion();
        return this.stamina;
    }

    /**
     * Advances near-miss visual flash timer and per-threat dedup timers (zero allocations).
     */
    updateNearMissTimers(dt) {
        const stepDt = (dt > 0) ? dt : 0;
        if (this.nearMissFlashTimer > 0) {
            this.nearMissFlashTimer = Math.max(0, this.nearMissFlashTimer - stepDt);
        }
        const timers = this._nearMissTimers;
        const refs = this._nearMissRefs;
        if (timers && refs) {
            for (let i = 0; i < timers.length; i++) {
                if (timers[i] > 0) {
                    timers[i] -= stepDt;
                    if (timers[i] <= 0) {
                        timers[i] = 0;
                        refs[i] = null;
                    }
                }
            }
        }
    }

    /**
     * Awards stamina and triggers the yellow flashing glow for a near-miss dodge.
     * Does NOT grant invincibility or protectionTimer.
     */
    triggerNearMissDodge(source, refundAmount = 25, flashDuration = 0.50) {
        if (this.isDead) return false;
        const refs = this._nearMissRefs;
        const timers = this._nearMissTimers;
        if (source && refs && timers) {
            for (let i = 0; i < refs.length; i++) {
                if (refs[i] === source && timers[i] > 0) {
                    return false;
                }
            }
            const idx = (this._nearMissWriteIdx || 0) % refs.length;
            refs[idx] = source;
            timers[idx] = 0.50;
            this._nearMissWriteIdx = (idx + 1) % refs.length;
        }
        const refund = (typeof refundAmount === 'number') ? refundAmount : 25;
        this.grantStamina(refund);
        const dur = (typeof flashDuration === 'number' && flashDuration > 0) ? flashDuration : (this.nearMissFlashDuration || 0.50);
        this.nearMissFlashTimer = Math.max(this.nearMissFlashTimer || 0, dur);
        return true;
    }

    /**
     * Activates the 120 ms tusk dash parry window at the start of a forward tusk dash.
     */
    startTuskDashParry(duration = 0.12) {
        if (this.isDead || this.isMothership) return;
        const dur = (typeof duration === 'number' && duration > 0) ? duration : (this.tuskParryDuration || 0.12);
        this.tuskParryTimer = Math.max(this.tuskParryTimer || 0, dur);
    }

    /**
     * Returns true while the tusk is inside its initial 120 ms dash parry window.
     */
    isTuskParryActive() {
        return Boolean(!this.isDead && !this.isMothership && (this.tuskParryTimer || 0) > 0);
    }

    /**
     * Triggers a brief additive flash strictly on this whale's tusk after successfully parrying.
     */
    triggerTuskParryFlash(duration = 0.24) {
        if (this.isDead || this.isMothership) return;
        const dur = (typeof duration === 'number' && duration > 0) ? duration : (this.tuskParryFlashDuration || 0.24);
        this.tuskParryFlashDuration = dur;
        this.tuskParryFlashTimer = Math.max(this.tuskParryFlashTimer || 0, dur);
    }

    /**
     * Records a brief sticking impalement on direct stab while normal body-to-body collision runs for knockback.
     */
    startTuskImpalement(victim, segIndex, ub, hitX, hitY, duration = 0.16) {
        if (!victim || victim.isDead || !victim.nodes || victim.nodes.length === 0) return false;
        const st = this.tuskImpaleState;
        if (!st) return false;
        const clampedIdx = Math.max(0, Math.min(victim.nodes.length - 1, segIndex | 0));
        const clampedUb = Math.max(0, Math.min(1, (typeof ub === 'number' && Number.isFinite(ub)) ? ub : 0.5));
        const nodeA = victim.nodes[clampedIdx];
        const nodeB = victim.nodes[Math.min(victim.nodes.length - 1, clampedIdx + 1)] || nodeA;
        const anchorX = nodeA.x + (nodeB.x - nodeA.x) * clampedUb;
        const anchorY = nodeA.y + (nodeB.y - nodeA.y) * clampedUb;
        const dur = (typeof duration === 'number' && duration > 0) ? duration : 0.16;

        st.active = true;
        st.victim = victim;
        st.segIndex = clampedIdx;
        st.ub = clampedUb;
        st.timer = dur;
        st.duration = dur;
        st.offsetX = (typeof hitX === 'number' && Number.isFinite(hitX)) ? (hitX - anchorX) : 0;
        st.offsetY = (typeof hitY === 'number' && Number.isFinite(hitY)) ? (hitY - anchorY) : 0;
        st.maxSlack = Math.max(36, (victim.baseWidth || 28) * 1.9);
        this.tuskImpaleTimer = dur;
        return true;
    }

    /**
     * Releases any active tusk impalement stick state without allocating.
     */
    clearTuskImpalement() {
        const st = this.tuskImpaleState;
        if (st) {
            st.active = false;
            st.victim = null;
            st.timer = 0;
            st.duration = 0;
            st.offsetX = 0;
            st.offsetY = 0;
        }
        this.tuskImpaleTimer = 0;
    }

    /**
     * Softly tethers the attacker's tusk tip to the victim's impaled spine segment during the stick window.
     * Normal alive-to-alive body-to-body collision in resolveCollisions() still executes every frame for knockback.
     */
    applyTuskImpalementConstraint(dt) {
        const st = this.tuskImpaleState;
        if (!st || !st.active) return;
        const victim = st.victim;
        if (this.isDead || !victim || victim.isDead || !victim.nodes || st.segIndex >= victim.nodes.length || st.timer <= 0) {
            this.clearTuskImpalement();
            return;
        }
        const nodeA = victim.nodes[st.segIndex];
        const nodeB = victim.nodes[Math.min(victim.nodes.length - 1, st.segIndex + 1)] || nodeA;
        const anchorX = nodeA.x + (nodeB.x - nodeA.x) * st.ub + st.offsetX;
        const anchorY = nodeA.y + (nodeB.y - nodeA.y) * st.ub + st.offsetY;

        const tusk = (typeof this.getTuskLine === 'function') ? this.getTuskLine() : null;
        if (!tusk || tusk.isDummy) {
            this.clearTuskImpalement();
            return;
        }
        const dx = anchorX - tusk.tipX;
        const dy = anchorY - tusk.tipY;
        const distSq = dx * dx + dy * dy;
        const maxSlack = st.maxSlack || 48;
        if (distSq > maxSlack * maxSlack) {
            // Knockback separated whales beyond tusk stick slack — pop free cleanly
            this.clearTuskImpalement();
            return;
        }
        if (distSq > 0.25) {
            const stepDt = (dt > 0 && dt < 0.1) ? dt : 0.016;
            const pull = Math.min(0.45, stepDt * 18.0);
            const hasDens = (typeof densitySystemEnabled !== 'undefined' && densitySystemEnabled);
            const mA = (hasDens && typeof this.getDensity === 'function') ? this.getDensity() : 1.0;
            const mV = (hasDens && typeof victim.getDensity === 'function') ? victim.getDensity() : 1.0;
            const totM = Math.max(0.001, mA + mV);
            const weightA = mV / totM;
            const weightV = mA / totM;
            this.x += dx * pull * weightA;
            this.y += dy * pull * weightA;
            victim.x -= dx * pull * weightV;
            victim.y -= dy * pull * weightV;
            // Action/reaction velocity coupling along the stick tether so the stabber carries momentum into the victim
            const relVx = (victim.vx || 0) - (this.vx || 0);
            const relVy = (victim.vy || 0) - (this.vy || 0);
            const damp = Math.min(0.28, stepDt * 10.0);
            this.vx = (this.vx || 0) + relVx * damp * weightA;
            this.vy = (this.vy || 0) + relVy * damp * weightA;
            victim.vx = (victim.vx || 0) - relVx * damp * weightV;
            victim.vy = (victim.vy || 0) - relVy * damp * weightV;
            this._tuskCacheValid = false;
        }
    }

    /**
     * Checks whether a given (victim, segKey) slot is off debounce cooldown.
     * segKey: segment index >= 0, -1 for whole-victim stab, -10 left flipper, -11 right flipper.
     */
    canHitTuskSegment(victim, segKey) {
        const refs = this._tuskSegHitVictim;
        const keys = this._tuskSegHitKey;
        const timers = this._tuskSegHitTimer;
        if (!victim || !refs || !keys || !timers) return true;
        for (let i = 0; i < refs.length; i++) {
            if (refs[i] === victim && keys[i] === segKey && timers[i] > 0) {
                return false;
            }
        }
        return true;
    }

    /**
     * Enters the tusk slice clip-through state for struck body segments (>= 0),
     * shield contacts (-1), or weapon/tusk clash follow-through (-2).
     * Mirrors WeaponItem.startSlice with zero per-frame allocations.
     */
    startTuskSlice(victim, segIndices, segCount, clipFraction, duration, hitX, hitY, nx, ny) {
        if (!victim || victim.isDead || !segIndices || segCount <= 0) {
            return false;
        }
        const totalNodes = (victim.nodes && victim.nodes.length) ? victim.nodes.length : 0;
        const cMin = (typeof this.tuskSliceClipMin === 'number') ? this.tuskSliceClipMin : (1 / 6);
        const cMax = (typeof this.tuskSliceClipMax === 'number') ? this.tuskSliceClipMax : (1 / 2);
        const clampedClip = Math.max(cMin, Math.min(cMax, (typeof clipFraction === 'number' && Number.isFinite(clipFraction)) ? clipFraction : cMin));
        const dur = (typeof duration === 'number' && duration > 0) ? duration : 0.12;

        if (this.activeTuskSliceTarget !== victim) {
            this.activeTuskSliceSegments.length = 0;
        }
        this.activeTuskSliceTarget = victim;
        for (let i = 0; i < segCount; i++) {
            const idx = segIndices[i] | 0;
            const validBody = (idx >= 0 && idx < totalNodes);
            const validSentinel = (idx === -1 || idx === -2);
            if (!validBody && !validSentinel) continue;
            let dup = false;
            for (let j = 0; j < this.activeTuskSliceSegments.length; j++) {
                if (this.activeTuskSliceSegments[j] === idx) {
                    dup = true;
                    break;
                }
            }
            if (!dup) this.activeTuskSliceSegments.push(idx);
        }
        if (this.activeTuskSliceSegments.length === 0) {
            this.clearTuskSlice();
            return false;
        }
        this.tuskSliceClipFraction = Math.max(this.tuskSliceClipFraction || 0, clampedClip);
        this.tuskSliceTimer = Math.max(this.tuskSliceTimer || 0, dur);
        this.tuskSliceDuration = Math.max(this.tuskSliceDuration || 0, dur);
        const tuskLine = (typeof this.getTuskLine === 'function') ? this.getTuskLine() : null;
        this.tuskSliceEntryX = (typeof hitX === 'number' && Number.isFinite(hitX)) ? hitX : (tuskLine ? tuskLine.tipX : this.x);
        this.tuskSliceEntryY = (typeof hitY === 'number' && Number.isFinite(hitY)) ? hitY : (tuskLine ? tuskLine.tipY : this.y);
        this.tuskSliceNormalX = (typeof nx === 'number' && Number.isFinite(nx)) ? nx : 0;
        this.tuskSliceNormalY = (typeof ny === 'number' && Number.isFinite(ny)) ? ny : 0;
        return true;
    }

    /**
     * Releases any active tusk slice clip-through state without allocating.
     */
    clearTuskSlice() {
        this.activeTuskSliceTarget = null;
        if (this.activeTuskSliceSegments) {
            this.activeTuskSliceSegments.length = 0;
        }
        this.tuskSliceClipFraction = 0;
        this.tuskSliceTimer = 0;
        this.tuskSliceDuration = 0;
        this.tuskSliceEntryX = 0;
        this.tuskSliceEntryY = 0;
        this.tuskSliceNormalX = 0;
        this.tuskSliceNormalY = 0;
    }

    /**
     * Checks whether this whale's tusk is actively slicing/clipping a victim segment
     * (or sentinel: -1 shield, -2 clash).
     */
    isTuskSlicingSegment(victim, segIndex) {
        if (this.tuskSliceTimer <= 0 || this.activeTuskSliceTarget !== victim || !this.activeTuskSliceSegments) return false;
        const segs = this.activeTuskSliceSegments;
        for (let i = 0; i < segs.length; i++) {
            if (segs[i] === segIndex) return true;
        }
        return false;
    }

    /**
     * Advances active tusk slice timer and clears cleanly on expiration, invalid target,
     * or once the tusk completely exits all sliced body segments.
     */
    _updateTuskSliceState(dt) {
        if (this.tuskSliceTimer <= 0 || !this.activeTuskSliceTarget) return;
        const target = this.activeTuskSliceTarget;
        if (this.isDead || target.isDead) {
            this.clearTuskSlice();
            return;
        }
        this.tuskSliceTimer -= dt;
        if (this.tuskSliceTimer <= 0) {
            this.clearTuskSlice();
            return;
        }
        const segs = this.activeTuskSliceSegments;
        let hasSentinel = false;
        let hasBodySeg = false;
        for (let i = 0; i < segs.length; i++) {
            if (segs[i] < 0) {
                hasSentinel = true;
                break;
            }
            hasBodySeg = true;
        }
        if (hasSentinel || !hasBodySeg) return;
        const nodes = target.nodes;
        if (!nodes || nodes.length === 0) {
            this.clearTuskSlice();
            return;
        }
        const tusk = (typeof this.getTuskLine === 'function') ? this.getTuskLine() : null;
        if (!tusk || tusk.isDummy) {
            this.clearTuskSlice();
            return;
        }
        const r1x = tusk.rootX;
        const r1y = tusk.rootY;
        const dx = tusk.tipX - r1x;
        const dy = tusk.tipY - r1y;
        const segLenSq = dx * dx + dy * dy;
        let anyNear = false;
        for (let i = 0; i < segs.length; i++) {
            const idx = segs[i];
            if (idx < 0 || idx >= nodes.length) continue;
            const nd = nodes[idx];
            const padR = (nd.radius || 14) + 16;
            let t = 0;
            if (segLenSq > 1e-6) {
                t = ((nd.x - r1x) * dx + (nd.y - r1y) * dy) / segLenSq;
                if (t < 0) t = 0;
                else if (t > 1) t = 1;
            }
            const cx = r1x + dx * t;
            const cy = r1y + dy * t;
            const ex = nd.x - cx;
            const ey = nd.y - cy;
            if (ex * ex + ey * ey <= padR * padR) {
                anyNear = true;
                break;
            }
        }
        if (!anyNear) {
            this.clearTuskSlice();
        }
    }

    /**
     * Records a hit debounce entry for (victim, segKey) inside the fixed 32-slot ring buffer.
     */
    recordTuskSegmentHit(victim, segKey, cooldown = 0.20) {
        const refs = this._tuskSegHitVictim;
        const keys = this._tuskSegHitKey;
        const timers = this._tuskSegHitTimer;
        if (!victim || !refs || !keys || !timers) return;
        for (let i = 0; i < refs.length; i++) {
            if (refs[i] === victim && keys[i] === segKey) {
                timers[i] = Math.max(timers[i], cooldown);
                return;
            }
        }
        const idx = (this._tuskSegHitWriteIdx || 0) % refs.length;
        refs[idx] = victim;
        keys[idx] = segKey;
        timers[idx] = cooldown;
        this._tuskSegHitWriteIdx = (idx + 1) % refs.length;
    }

    /**
     * Per-pair parry debounce so a parrying whale can still parry MULTIPLE opposing tusks in 120 ms.
     */
    canParryTuskPair(other) {
        const refs = this._tuskParryHitRefs;
        const timers = this._tuskParryHitTimers;
        if (!other || !refs || !timers) return true;
        for (let i = 0; i < refs.length; i++) {
            if (refs[i] === other && timers[i] > 0) {
                return false;
            }
        }
        return true;
    }

    recordTuskParryPair(other, cooldown = 0.20) {
        const refs = this._tuskParryHitRefs;
        const timers = this._tuskParryHitTimers;
        if (!other || !refs || !timers) return;
        for (let i = 0; i < refs.length; i++) {
            if (refs[i] === other) {
                timers[i] = Math.max(timers[i], cooldown);
                return;
            }
        }
        const idx = (this._tuskParryHitWriteIdx || 0) % refs.length;
        refs[idx] = other;
        timers[idx] = cooldown;
        this._tuskParryHitWriteIdx = (idx + 1) % refs.length;
    }

    /**
     * Records an 80 ms counter-hit lockout on this whale against the attacker who just hit it.
     */
    recordCounterHitLock(attacker, duration = 0.08) {
        const refs = this._counterHitLockFrom;
        const timers = this._counterHitLockTimer;
        if (!attacker || !refs || !timers) return;
        const dur = (typeof duration === 'number' && duration > 0) ? duration : 0.08;
        for (let i = 0; i < refs.length; i++) {
            if (refs[i] === attacker) {
                timers[i] = Math.max(timers[i], dur);
                return;
            }
        }
        const idx = (this._counterHitLockWriteIdx || 0) % refs.length;
        refs[idx] = attacker;
        timers[idx] = dur;
        this._counterHitLockWriteIdx = (idx + 1) % refs.length;
    }

    /**
     * Returns true if this whale was validly hit by `target` within the last 80 ms.
     */
    isCounterHitLockedBy(target) {
        const refs = this._counterHitLockFrom;
        const timers = this._counterHitLockTimer;
        if (!target || !refs || !timers) return false;
        for (let i = 0; i < refs.length; i++) {
            if (refs[i] === target && timers[i] > 0) {
                return true;
            }
        }
        return false;
    }

    /**
     * Advances tusk dash parry timer, impalement stick timer, and debounce ring buffers (zero allocations).
     */
    updateTuskCombatTimers(dt) {
        const stepDt = (dt > 0) ? dt : 0;
        if (this.tuskParryTimer > 0) {
            this.tuskParryTimer = Math.max(0, this.tuskParryTimer - stepDt);
        }
        if (this.tuskParryFlashTimer > 0) {
            this.tuskParryFlashTimer = Math.max(0, this.tuskParryFlashTimer - stepDt);
        }
        if (this.tuskHurtCooldown > 0) {
            this.tuskHurtCooldown = Math.max(0, this.tuskHurtCooldown - stepDt);
        }
        const st = this.tuskImpaleState;
        if (st && st.active) {
            st.timer -= stepDt;
            this.tuskImpaleTimer = Math.max(0, st.timer);
            if (this.isDead || !st.victim || st.victim.isDead || !st.victim.nodes || st.segIndex >= st.victim.nodes.length || st.timer <= 0) {
                this.clearTuskImpalement();
            }
        } else if (this.tuskImpaleTimer > 0) {
            this.tuskImpaleTimer = Math.max(0, this.tuskImpaleTimer - stepDt);
        }
        this._updateTuskSliceState(stepDt);

        const segRefs = this._tuskSegHitVictim;
        const segTimers = this._tuskSegHitTimer;
        if (segRefs && segTimers) {
            for (let i = 0; i < segTimers.length; i++) {
                if (segTimers[i] > 0) {
                    segTimers[i] -= stepDt;
                    if (segTimers[i] <= 0) {
                        segTimers[i] = 0;
                        segRefs[i] = null;
                    }
                }
            }
        }

        const pRefs = this._tuskParryHitRefs;
        const pTimers = this._tuskParryHitTimers;
        if (pRefs && pTimers) {
            for (let i = 0; i < pTimers.length; i++) {
                if (pTimers[i] > 0) {
                    pTimers[i] -= stepDt;
                    if (pTimers[i] <= 0) {
                        pTimers[i] = 0;
                        pRefs[i] = null;
                    }
                }
            }
        }

        const cRefs = this._counterHitLockFrom;
        const cTimers = this._counterHitLockTimer;
        if (cRefs && cTimers) {
            for (let i = 0; i < cTimers.length; i++) {
                if (cTimers[i] > 0) {
                    cTimers[i] -= stepDt;
                    if (cTimers[i] <= 0) {
                        cTimers[i] = 0;
                        cRefs[i] = null;
                    }
                }
            }
        }
    }

}

Narwhal.MAX_REAR_FLIPPER_ARC_RAD = MAX_REAR_FLIPPER_ARC_RAD;
Narwhal.REAR_FLIPPER_MIN_FIN_ANGLE = REAR_FLIPPER_MIN_FIN_ANGLE;
Narwhal.WEAPON_FLIPPER_MIN_NOSE_RAD = WEAPON_FLIPPER_MIN_NOSE_RAD;
Narwhal.WEAPON_FLIPPER_MAX_NOSE_RAD = WEAPON_FLIPPER_MAX_NOSE_RAD;
Narwhal.WEAPON_FLIPPER_MIN_FIN_ANGLE = WEAPON_FLIPPER_MIN_FIN_ANGLE;
Narwhal.WEAPON_FLIPPER_MAX_FIN_ANGLE = WEAPON_FLIPPER_MAX_FIN_ANGLE;
Narwhal.TURN_PROPULSION_FWD_GAIN = TURN_PROPULSION_FWD_GAIN;
Narwhal.TURN_PROPULSION_LAT_GAIN = TURN_PROPULSION_LAT_GAIN;
Narwhal.TURN_PROPULSION_MIN_OMEGA = TURN_PROPULSION_MIN_OMEGA;
Narwhal.TURN_PROPULSION_MAX_SPEED_ADD = TURN_PROPULSION_MAX_SPEED_ADD;
Narwhal.TURN_PROPULSION_COOLDOWN_DECAY = TURN_PROPULSION_COOLDOWN_DECAY;
Narwhal.TURN_PROPULSION_REF_OMEGA = TURN_PROPULSION_REF_OMEGA;
Narwhal.MAX_SWING_CARVE_SPEED = MAX_SWING_CARVE_SPEED;
Narwhal.SWING_MIN_IMPULSE_THRESHOLD = SWING_MIN_IMPULSE_THRESHOLD;
Narwhal.KB_CURVE_DRIFT_GAIN = KB_CURVE_DRIFT_GAIN;
Narwhal.KB_STEER_SUPPRESS_THRESHOLD = KB_STEER_SUPPRESS_THRESHOLD;
