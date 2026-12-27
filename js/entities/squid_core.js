/**
 * js/entities/squid_core.js
 * Physics-based Squid creature with:
 * - Main body (head) with 2 protruding eyes
 * - 4-portion severable conical mantle
 * - Cuttable apex fin (attached to mantle portion 4)
 * - 5 arms (5 physics segments each) and 2 tentacles (7 physics segments each, severable club end)
 * - Natural squid coloration palettes & chromatophore speckles
 * - Prepared (unimplemented) hooks & state for future ink shooting and hiding features
 * - Zero AI (purely physics-driven) & zero arm/tentacle self-collision
 */
(function (root, factory) {
    const mod = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = mod;
    }
    if (root) {
        root.SQUID_PALETTES = mod.SQUID_PALETTES;
        root.pickNaturalSquidPalette = mod.pickNaturalSquidPalette;
        root.Squid = mod.Squid;
        root.spawnSquid = mod.spawnSquid;
        root.updateSquids = mod.updateSquids;
        if (!Array.isArray(root.envSquids)) root.envSquids = [];
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    function _sqFallbackNormAngle(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }

    // Natural squid species-inspired coloration palettes
    const SQUID_PALETTES = [
        {
            name: 'Crimson Reef Squid',
            mantle: '#c2413b',
            mantleShade: '#8c2824',
            fin: '#d95b52',
            head: '#d6685e',
            arm: '#e2887d',
            sucker: '#f7d6cf',
            speckle: '#661816',
            eyeSclera: '#fef3c7',
            pupil: '#0f172a',
            bloodColor: '#3b82f6'
        },
        {
            name: 'Humboldt Humboldt-Red',
            mantle: '#b83b1d',
            mantleShade: '#7f2410',
            fin: '#d4512b',
            head: '#cf6648',
            arm: '#de8366',
            sucker: '#fae5dc',
            speckle: '#541608',
            eyeSclera: '#f8fafc',
            pupil: '#090d16',
            bloodColor: '#2563eb'
        },
        {
            name: 'Opalescent Market Squid',
            mantle: '#b9c6d6',
            mantleShade: '#8295ad',
            fin: '#cad6e6',
            head: '#ced7e2',
            arm: '#dde3ec',
            sucker: '#ffffff',
            speckle: '#a23b6c',
            eyeSclera: '#f1f5f9',
            pupil: '#0f172a',
            bloodColor: '#60a5fa'
        },
        {
            name: 'Caribbean Reef Iridescent',
            mantle: '#9c6221',
            mantleShade: '#694012',
            fin: '#1a8b82',
            head: '#b57b38',
            arm: '#c99352',
            sucker: '#fef3c7',
            speckle: '#422006',
            eyeSclera: '#ecfeff',
            pupil: '#0f172a',
            bloodColor: '#38bdf8'
        },
        {
            name: 'Midnight Indigo Squid',
            mantle: '#3b3780',
            mantleShade: '#232054',
            fin: '#524da3',
            head: '#585199',
            arm: '#756db8',
            sucker: '#e0e7ff',
            speckle: '#171438',
            eyeSclera: '#e2e8f0',
            pupil: '#020617',
            bloodColor: '#4f46e5'
        },
        {
            name: 'Roseate Pelagic Squid',
            mantle: '#cf486a',
            mantleShade: '#912945',
            fin: '#e36484',
            head: '#df728d',
            arm: '#ea93a8',
            sucker: '#ffe4e6',
            speckle: '#63122a',
            eyeSclera: '#fff1f2',
            pupil: '#0f172a',
            bloodColor: '#3b82f6'
        },
        {
            name: 'Olive Sepia Squid',
            mantle: '#6d7833',
            mantleShade: '#48521e',
            fin: '#869445',
            head: '#88914d',
            arm: '#a4ad6a',
            sucker: '#fef9c3',
            speckle: '#362c16',
            eyeSclera: '#fefce8',
            pupil: '#0f172a',
            bloodColor: '#0ea5e9'
        }
    ];

    function _shiftHexColor(hex, delta) {
        if (typeof hex !== 'string' || hex.charCodeAt(0) !== 35 || hex.length !== 7) return hex;
        const r = Math.max(0, Math.min(255, parseInt(hex.slice(1, 3), 16) + delta));
        const g = Math.max(0, Math.min(255, parseInt(hex.slice(3, 5), 16) + delta));
        const b = Math.max(0, Math.min(255, parseInt(hex.slice(5, 7), 16) + delta));
        const toHex = (n) => (n < 16 ? '0' : '') + n.toString(16);
        return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
    }

    function pickNaturalSquidPalette(seedIdx) {
        const idx = (typeof seedIdx === 'number' && seedIdx >= 0)
            ? (Math.floor(seedIdx) % SQUID_PALETTES.length)
            : Math.floor(Math.random() * SQUID_PALETTES.length);
        const base = SQUID_PALETTES[idx];
        const toneJitter = Math.round((Math.random() - 0.5) * 18);
        return {
            name: base.name,
            mantle: _shiftHexColor(base.mantle, toneJitter),
            mantleShade: _shiftHexColor(base.mantleShade, toneJitter),
            fin: _shiftHexColor(base.fin, toneJitter),
            head: _shiftHexColor(base.head, toneJitter),
            arm: _shiftHexColor(base.arm, toneJitter),
            sucker: base.sucker,
            speckle: base.speckle,
            eyeSclera: base.eyeSclera,
            pupil: base.pupil,
            bloodColor: base.bloodColor
        };
    }

    // Zero-allocation scratch objects for hot physics ticks
    const _squidCurrentScratch = { vx: 0, vy: 0 };
    const _squidLocoScratch = {
        pulseFreq: 1.0,
        normalAnimFreq: 0.85,
        dragRate: 2.75,
        boostDragRate: 1.05,
        targetAvgSpeed: 140,
        boostAvgSpeed: 305,
        boostMaxSpeed: 350,
        slowCruiseSpeed: 137,
        pulseDeltaV: 132,
        normalSlowCruiseSpeed: 112,
        normalPulseDeltaV: 54,
        gSpeed: 1.0
    };
    const _squidFinSegsScratch = [
        { x1: 0, y1: 0, x2: 0, y2: 0, side: -1 },
        { x1: 0, y1: 0, x2: 0, y2: 0, side: 1 }
    ];

    function _squidStrokeCumul(u) {
        if (u <= 0.20) return 0.0;
        if (u >= 0.54) return 1.0;
        const s = (u - 0.20) / 0.34;
        return 0.5 * (1.0 - Math.cos(Math.PI * s));
    }

    function _squidNormalWakeCumul(u) {
        const clamped = Math.max(0, Math.min(1.0, u));
        return clamped - Math.sin(clamped * Math.PI * 2.0) / (Math.PI * 2.0);
    }

    const SQUID_BASE_SCALE = 0.9;
    const SQUID_MAX_LEVEL = 20;
    const SQUID_FUEL_CAPACITY_MULTI = 1.6;
    const SQUID_EAT_ANIM_SPEED_SCALE = 0.7;
    const SQUID_CONSUME_BASE_DURATION = 0.255;
    const SQUID_CONSUME_DURATION = SQUID_CONSUME_BASE_DURATION / SQUID_EAT_ANIM_SPEED_SCALE;
    const SQUID_INK_PRIME_DURATION = 0.4;
    const SQUID_INK_MAX_CAPACITY = 0.70;
    const SQUID_INK_MIN_TO_FIRE = 0.12 * SQUID_INK_MAX_CAPACITY;
    const SQUID_INK_REFILL_RATE = 0.14;
    const SQUID_INK_DRAIN_RATE = 0.38;
    const SQUID_INK_EMIT_INTERVAL = 0.095;
    const SQUID_INK_MAX_JET_SPEED = 576 * 1.05;
    const SQUID_ORAL_FACING_THRESHOLD = 0.25;
    const SQUID_MANTLE_RADII = [17.5, 16.0, 12.8, 7.2];

    class Squid {
        static getScaleForLevel(level) {
            const lvlClamped = Math.min(SQUID_MAX_LEVEL, Math.max(1, Math.round(level || 1)));
            const bonus = lvlClamped - 1;
            const perLv = (typeof advLengthPerLv !== 'undefined') ? advLengthPerLv : 0.020;
            return SQUID_BASE_SCALE * (1.0 + bonus * perLv);
        }

        static getXpForLevel(lvl) {
            if (typeof Narwhal !== 'undefined' && typeof Narwhal.getXpForLevel === 'function') {
                return Narwhal.getXpForLevel(lvl);
            }
            const effectiveLevel = Math.min(5, Math.max(1, Math.round(lvl || 1)));
            return Math.max(10, Math.round(10 * Math.pow(1.5, effectiveLevel - 1)));
        }

        constructor(x, y, opts = {}) {
            this.x = x || 0;
            this.y = y || 0;
            this.vx = opts.vx || 0;
            this.vy = opts.vy || 0;
            this.angle = (typeof opts.angle === 'number') ? opts.angle : (Math.random() * Math.PI * 2);
            this.angularVel = opts.angularVel || 0;

            this.level = Math.min(SQUID_MAX_LEVEL, Math.max(1, Math.round((opts.level !== undefined) ? opts.level : 1)));
            this.xp = Math.max(0, Math.round(opts.xp || 0));
            this.totalXpConsumed = 0;

            this.scale = (typeof opts.scale === 'number') ? opts.scale : Squid.getScaleForLevel(this.level);
            this.radius = 16 * this.scale; // Main body (head) radius
            this.baseWidth = 18 * this.scale;
            this.mass = 1.4 * this.scale;
            this.depth = (typeof opts.depth === 'number') ? opts.depth : (0.85 + Math.random() * 0.35);
            this.floorDepth = 0; // Unified depth-illusion coordinate (0 = active play plane, 100 = seabed)

            // Playable & entity-interface state (ambient fauna squids keep hasAI = false unless spawned with AI/isManual)
            this.isSquid = true;
            this.hasAI = (opts.hasAI !== undefined) ? Boolean(opts.hasAI) : Boolean(!this.isPlayer && opts.isManual);
            this.isPlayer = Boolean(opts.isPlayer);
            this.isManual = Boolean(opts.isManual || this.isPlayer);
            this.team = (opts.team !== undefined) ? opts.team : 0;
            this.name = opts.name || (this.isPlayer ? 'You' : 'Squid');
            this.isDead = false;
            this.frightIntensity = 0;
            this.kills = opts.kills || 0;
            this.health = 1;
            this.maxHealth = 1;
            this.tuskLength = 0;
            this.maxTargetSegments = 5; // 1 head + 4 mantle portions
            this.invulnTimer = (opts.invulnTimer !== undefined) ? opts.invulnTimer : 0;
            this.protectionTimer = 0;
            this.hitGraceTimer = 0;
            this.disorientTimer = 0;
            this.dazeEffectFadeTimer = 0;
            this.bumpMemoryTimer = 0;
            this.lastBumpedEntity = null;
            this.mineralHitCooldown = 0;
            this.retainedDeathXp = 0;
            this.reinforcements = (opts.reinforcements !== undefined) ? opts.reinforcements : 2;
            this.maxReinforcements = (typeof advMaxReinforce !== 'undefined') ? advMaxReinforce : 3;
            this.killsTowardsReinforce = opts.killsTowardsReinforce || 0;

            const lvlBonus = this.level - 1;
            this.speedMulti = 1.0 + lvlBonus * ((typeof advSpeedPerLv !== 'undefined') ? advSpeedPerLv : 0.015);
            this.chargeRegenMulti = 1.0 + lvlBonus * ((typeof advRegenPerLv !== 'undefined') ? advRegenPerLv : 0.015);

            // Energy bar (Robo-style fuel tank mechanics with 1.6x squid capacity) & boost reorientation state
            this.maxCharges = 1;
            const baseFuelCap = ((typeof roboBaseFuelCapacity !== 'undefined') ? roboBaseFuelCapacity : 70) * SQUID_FUEL_CAPACITY_MULTI;
            this.maxFuel = (opts.maxFuel !== undefined) ? opts.maxFuel : baseFuelCap;
            if (opts.fuel !== undefined) {
                this.fuel = Math.min(this.maxFuel, Math.max(0, opts.fuel));
            } else if (opts.chargeMeter !== undefined) {
                this.fuel = Math.min(this.maxFuel, Math.max(0, opts.chargeMeter)) * this.maxFuel;
            } else {
                this.fuel = this.maxFuel;
            }
            this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;
            this.boostDrainRate = (typeof roboBoostDrainRate !== 'undefined') ? roboBoostDrainRate : 35;
            this.boostRechargeRate = (typeof roboBoostRechargeRate !== 'undefined') ? roboBoostRechargeRate : 19.6;
            this.boostResumeRatio = 0.35;
            this.isBoostLocked = false;
            this.isBoosting = false;
            this.boostLockoutTimer = 0;
            this.boostIdleTimer = 0;
            this.tankFade = 1.0;
            this.isReorienting = false;
            this.reorientTimer = 0;
            this.reorientDuration = 0.5;
            this._reorientStartAngle = this.angle;
            this._reorientDir = 1;
            this._mantleBoostActive = false;
            this.isDashing = false;
            this.dashTimer = 0;
            this.dashSettleTimer = 0;
            this.isRetracting = false;
            this.retractTimer = 0;
            this.retractSettleTimer = 0;
            this.lmbDashBufferTimer = 0;
            this.rmbDashBufferTimer = 0;

            // Smooth normal locomotion & boost wake-paddling animation state
            this.targetAngle = this.angle;
            this.locomotionEnabled = (opts.locomotionEnabled !== undefined) ? Boolean(opts.locomotionEnabled) : Boolean(this.isPlayer || this.hasAI);
            this.canGrabFauna = (opts.canGrabFauna !== undefined) ? Boolean(opts.canGrabFauna) : Boolean(this.isPlayer || this.locomotionEnabled || this.hasAI);
            this.wantsBoost = false;
            this.aiState = 'PATROL';
            this.aiTargetX = this.x;
            this.aiTargetY = this.y;
            this.aiTarget = null;
            this.aiCoverObstacle = null;
            this.aiDecisionTimer = Math.random() * 0.32;
            this.aiPatrolAngle = this.angle;
            this.aiPatrolTimer = 0;
            this.aiInkBurstTimer = 0;
            this.aiInkBurstDuration = 0.70;
            this.aiInkCooldown = 0;
            this.aiBoostTimer = 0;
            this.aiMoveAngle = this.angle;
            this.aiScorePatrol = 0.20;
            this.aiScoreHunt = 0;
            this.aiScoreFlee = 0;
            this.aiScoreHide = 0;
            this.aiScoreInk = 0;
            this._aiCoverX = this.x;
            this._aiCoverY = this.y;
            this._aiInkSprayedThisBurst = false;
            this.swimPulsePhase = (typeof opts.swimPulsePhase === 'number') ? opts.swimPulsePhase : 0;
            this._normalSwimPhase = (typeof opts.normalSwimPhase === 'number') ? opts.normalSwimPhase : 0;
            this._turnEffort = 0;
            this._strokeIntensity = 0;
            this._mantleBreath = 1.0;
            this._flapFxAccum = 0.055;
            this._flapLimbCursor = 0;
            this.siltTurnAccum = 0;
            this.lastAngle = this.angle;

            // Whale-parity dynamic pupil tracking & blinking system
            this.blinkTimer = 5.0 + Math.random() * 5.0;
            this.blinkDuration = 0.14;
            this.blinkElapsed = 0;
            this.isBlinking = false;
            this.pupilOffsetX = Math.cos(this.angle) * 1.3;
            this.pupilOffsetY = Math.sin(this.angle) * 1.3;
            this.hurtExprTimer = 0;
            this.eyeExpr = 'NEUTRAL';
            this.eyeScaleX = 1.0;
            this.eyeScaleY = 1.0;
            this.eyeSlant = 0.0;
            this.eyePupilScale = 1.0;
            this.eyePupilOffsetMul = 1.0;
            this.eyeUpperLid = 0.0;
            this.eyeLowerLid = 0.0;
            this.eyeJitter = 0.0;
            this._tuskLine = { rootX: this.x, rootY: this.y, tipX: this.x, tipY: this.y, isDummy: true };
            this._oralBaseScratch = { x: this.x, y: this.y };
            this._primedTargetScratch = { x: this.x, y: this.y };
            this.primedTarget = null;
            this.armPrimeBlend = 0;
            this.mantleBrushTimer = 0;
            this.mantleBrushDuration = 0.42;
            this.mantleBrushTarget = null;
            this._mantleBrushSide = 1;
            this.postBoostEatBlend = 0;
            this._postBoostWasActive = false;
            this._postBoostReorientTimer = 0;
            this._primePhase = 0;
            this._grabState = {
                active: false,
                phase: 'IDLE',
                target: null,
                kind: null,
                elapsed: 0,
                consumeTimer: 0,
                consumeDuration: SQUID_CONSUME_DURATION,
                targetX: this.x,
                targetY: this.y,
                preyColor: '#38bdf8',
                preyHeadColor: '#0284c7',
                preyRadius: 8,
                xpCount: 3
            };
            this.visualVariant = { hatType: 0, capeType: 0, faceDecal: 0, scars: [] };

            // Natural coloration & chromatophore speckle seed
            this.palette = opts.palette || pickNaturalSquidPalette(opts.paletteIndex);
            this.color = (this.palette && this.palette.mantle) ? this.palette.mantle : '#c2413b';
            this.speckleSeed = (typeof opts.speckleSeed === 'number') ? opts.speckleSeed : Math.floor(Math.random() * 10000);
            this.chromatophoreSpots = this._buildChromatophoreSpots();

            // 1. Main Body Eyes (left & right protruding eyes)
            this.eyes = [
                { side: -1, x: this.x, y: this.y, radius: 4.6 * this.scale },
                { side: 1, x: this.x, y: this.y, radius: 4.6 * this.scale }
            ];

            // 2. Mantle (4 severable portions extending backward from head along angle + PI)
            this.maxMantlePortions = 4;
            this.mantleSegDist = 14.5 * this.scale;
            this.mantleNodes = [];
            this._buildInitialMantle();

            // 3. Fins (2 cuttable lateral triangular wing fins attached to mantle portion 3 / apex)
            this.hasFinLeft = true;
            this.hasFinRight = true;
            this.hasFin = true;
            this.finSpan = 26 * this.scale;
            this.finLength = 22 * this.scale;

            // 4. Arms (5 arms, 5 physics segments each) & Tentacles (2 tentacles, 7 physics segments each)
            //    Arms and tentacles do NOT collide with each other.
            this.arms = [];
            this.tentacles = [];
            this._buildInitialAppendages();

            // Broadphase AABB cache
            this._bbMinX = this.x - 90;
            this._bbMaxX = this.x + 90;
            this._bbMinY = this.y - 90;
            this._bbMaxY = this.y + 90;

            // =========================================================================
            // ACTIVE INK JET STREAM & PREPARED HIDING STATE
            // =========================================================================
            this.maxInk = (typeof opts.maxInk === 'number') ? Math.max(0.1, opts.maxInk) : SQUID_INK_MAX_CAPACITY;
            this.ink = (typeof opts.ink === 'number') ? Math.max(0, Math.min(this.maxInk, opts.ink)) : this.maxInk;
            this.inkRefillRate = (typeof opts.inkRefillRate === 'number') ? opts.inkRefillRate : SQUID_INK_REFILL_RATE;
            this.inkDrainRate = (typeof opts.inkDrainRate === 'number') ? opts.inkDrainRate : SQUID_INK_DRAIN_RATE;
            this.inkState = 'IDLE';        // 'IDLE' | 'PRIMING' | 'SPRAYING'
            this.inkPrimeTimer = 0;        // Counts up to 0.4s
            this.inkPrimeBlend = 0;        // 0..1 smooth appendage parting interpolation
            this.inkEmitAccum = 0;         // Accumulator for rapid cloud spawning
            this.inkBarFade = 1.0;
            this._inkIdleTimer = 0;
            this._inkRechargePhase = 0;
            this._inkFlowDir = 0;
            this._inkFlowPhase = 0;
            this._inkPrimeSeq = 0;
            this._inkDisplayRatio = this.ink / this.maxInk;
            this._flippedForDash = false;
            this.wantsInk = false;

            this.inkSacCapacity = 100;
            this.inkSacCharge = Math.round((this.ink / this.maxInk) * 100);
            this.inkSacIntact = true;

            // Player Ink Tank glass crack state machine ('NONE' | 'PENDING' | 'CRACKING' | 'CRACKED' | 'FIXING')
            this._inkCrackState = 'NONE';
            this._inkCrackVariant = 0;
            this._inkCrackProgress = 0.0;
            this._inkCrackAnimTimer = 0.0;
            this._inkCrackFormDuration = 0.36;
            this._inkCrackFixDuration = 0.42;
            this._inkCrackSoundPlayed = false;
            this._inkCrackFixSoundPlayed = false;
            this.inkCooldown = 0;
            this.inkSiphonSocket = { x: this.x, y: this.y, angle: this.angle };
            this.isShootingInk = false;
            this.inkCloudRef = null;

            this.isHiding = false;
            this.hideTarget = null;
            this.hideTimer = 0;
            this.hideDigDuration = 0.55;
            this.hideDigTimer = 0;
            this.isHideSettled = false;
            this.hideAnchorX = this.x;
            this.hideAnchorY = this.y;
            this.hideCooldown = 0;
            this._hideSiltStage = 0;
            this.camoAlpha = 1.0;
            this.chromatophoreState = 'NEUTRAL';

            this._headNode = { x: this.x, y: this.y, radius: this.radius, angle: this.angle, vx: this.vx, vy: this.vy };
            this.nodes = [this._headNode];
            this._syncEyePositions();
            this._syncBodyNodes();
            this.prepareInkSiphonTransform();
            this.updateBoundingBox();
        }

        _buildChromatophoreSpots() {
            const spots = [];
            let s = (this.speckleSeed + 137) | 0;
            const nextRand = () => {
                s = (s * 1664525 + 1013904223) | 0;
                return ((s >>> 0) / 4294967296);
            };
            // Spots indexed per mantle portion (0..3) so severed mantle portions keep their exact pattern
            for (let m = 0; m < 4; m++) {
                const count = 4 + Math.floor(nextRand() * 3);
                for (let k = 0; k < count; k++) {
                    const baseR = 1.2 + nextRand() * 1.7;
                    spots.push({
                        portionIndex: m,
                        along: nextRand(),
                        lat: (nextRand() - 0.5) * 1.35,
                        baseR,
                        r: baseR * this.scale
                    });
                }
            }
            return spots;
        }

        getXpForNextLevel() {
            return Squid.getXpForLevel(this.level);
        }

        _applyScale(newScale) {
            const sc = Math.max(0.4, newScale);
            this.scale = sc;
            this.radius = 16 * sc;
            this.baseWidth = 18 * sc;
            this.mass = 1.4 * sc;
            this.mantleSegDist = 14.5 * sc;
            this.finSpan = 26 * sc;
            this.finLength = 22 * sc;
            const lvlBonus = Math.max(0, (this.level || 1) - 1);
            this.speedMulti = 1.0 + lvlBonus * ((typeof advSpeedPerLv !== 'undefined') ? advSpeedPerLv : 0.015);
            this.chargeRegenMulti = 1.0 + lvlBonus * ((typeof advRegenPerLv !== 'undefined') ? advRegenPerLv : 0.015);

            if (this.eyes) {
                for (let i = 0; i < this.eyes.length; i++) {
                    this.eyes[i].radius = 4.6 * sc;
                }
            }
            if (this.mantleNodes) {
                for (let i = 0; i < this.mantleNodes.length; i++) {
                    const mn = this.mantleNodes[i];
                    const pIdx = (mn.portionIndex !== undefined) ? mn.portionIndex : i;
                    const baseRad = SQUID_MANTLE_RADII[pIdx] || 10.0;
                    mn.radius = baseRad * sc;
                }
            }
            if (this.chromatophoreSpots) {
                for (let i = 0; i < this.chromatophoreSpots.length; i++) {
                    const sp = this.chromatophoreSpots[i];
                    if (sp.baseR === undefined) sp.baseR = sp.r / Math.max(0.4, sc);
                    sp.r = sp.baseR * sc;
                }
            }
            if (this.arms) {
                const armSegLen = 9.5 * sc;
                const armMountDist = 11.5 * sc;
                for (let a = 0; a < this.arms.length; a++) {
                    const arm = this.arms[a];
                    arm.mountDist = armMountDist;
                    const maxSeg = arm.maxSegments || 5;
                    for (let s = 0; s < arm.segments.length; s++) {
                        const seg = arm.segments[s];
                        const sIdx = (seg.index !== undefined) ? seg.index : s;
                        const taper = 1.0 - (sIdx / maxSeg) * 0.62;
                        seg.segLen = armSegLen;
                        seg.radius = Math.max(1.8 * sc, 4.4 * sc * taper);
                    }
                }
            }
            if (this.tentacles) {
                const tentSegLen = 11.0 * sc;
                const tentMountDist = 12.0 * sc;
                for (let t = 0; t < this.tentacles.length; t++) {
                    const tent = this.tentacles[t];
                    tent.mountDist = tentMountDist;
                    for (let s = 0; s < tent.segments.length; s++) {
                        const seg = tent.segments[s];
                        const isClub = Boolean(seg.isClub);
                        seg.segLen = isClub ? (13.0 * sc) : tentSegLen;
                        seg.radius = isClub ? (6.8 * sc) : (2.7 * sc);
                    }
                }
            }

            this._syncEyePositions();
            this._syncBodyNodes();
            this.prepareInkSiphonTransform();
            this.updateBoundingBox();
        }

        _syncBodyNodes() {
            if (!this._headNode) {
                this._headNode = { x: this.x, y: this.y, radius: this.radius, angle: this.angle, vx: this.vx, vy: this.vy };
            }
            const hn = this._headNode;
            hn.x = this.x;
            hn.y = this.y;
            hn.radius = this.radius;
            hn.angle = this.angle;
            hn.vx = this.vx;
            hn.vy = this.vy;

            if (!this.nodes) this.nodes = [hn];
            const mLen = this.mantleNodes ? this.mantleNodes.length : 0;
            this.nodes.length = 1 + mLen;
            this.nodes[0] = hn;
            for (let i = 0; i < mLen; i++) {
                this.nodes[i + 1] = this.mantleNodes[i];
            }
        }

        _syncFuelCapacity() {
            const baseFuelCap = ((typeof roboBaseFuelCapacity !== 'undefined') ? roboBaseFuelCapacity : 70) * SQUID_FUEL_CAPACITY_MULTI;
            let fuelCapMulti = 1.0;
            const c2Lv = (typeof advCharge2Lv !== 'undefined') ? advCharge2Lv : 5;
            const c3Lv = (typeof advCharge3Lv !== 'undefined') ? advCharge3Lv : 20;
            const lvlClamped = Math.min(SQUID_MAX_LEVEL, Math.max(1, Math.round(this.level || 1)));
            if (lvlClamped >= c2Lv) fuelCapMulti *= 1.10;
            if (lvlClamped >= c3Lv) fuelCapMulti *= 1.10;
            const newMaxFuel = Math.round(baseFuelCap * fuelCapMulti * 10) / 10;
            const oldMaxFuel = this.maxFuel || baseFuelCap;
            this.maxFuel = newMaxFuel;
            if (this.maxFuel > oldMaxFuel) {
                this.fuel = Math.min(this.maxFuel, (typeof this.fuel === 'number' ? this.fuel : oldMaxFuel) + (this.maxFuel - oldMaxFuel));
            } else if (typeof this.fuel !== 'number') {
                this.fuel = this.maxFuel;
            } else {
                this.fuel = Math.min(this.fuel, this.maxFuel);
            }
            this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;
        }

        updateStats() {
            this.level = Math.min(SQUID_MAX_LEVEL, Math.max(1, Math.round(this.level || 1)));
            this._applyScale(Squid.getScaleForLevel(this.level));
            this._syncFuelCapacity();
        }

        setLevel(targetLevel) {
            const clamped = Math.min(SQUID_MAX_LEVEL, Math.max(1, Math.round(targetLevel || 1)));
            this.level = clamped;
            this.xp = 0;
            this.updateStats();
            if (this.isPlayer && typeof levelDisplay !== 'undefined' && levelDisplay) {
                levelDisplay.innerText = this.level === 20 ? '20 (MAX)' : String(this.level);
            }
        }

        levelUp() {
            // Squids do not level up
            return false;
        }

        _regrowOneMissingPart() {
            const sc = this.scale;
            if (this.mantleNodes.length < this.maxMantlePortions) {
                const idx = this.mantleNodes.length;
                const prev = idx === 0 ? this : this.mantleNodes[idx - 1];
                const backAng = (prev.angle !== undefined ? prev.angle : this.angle) + Math.PI;
                const step = idx === 0 ? (13.0 * sc) : this.mantleSegDist;
                this.mantleNodes.push({
                    portionIndex: idx,
                    x: prev.x + Math.cos(backAng) * step,
                    y: prev.y + Math.sin(backAng) * step,
                    vx: this.vx,
                    vy: this.vy,
                    angle: prev.angle !== undefined ? prev.angle : this.angle,
                    radius: (SQUID_MANTLE_RADII[idx] || 10.0) * sc
                });
                if (this.mantleNodes.length >= 2) this.inkSacIntact = true;
                if (this.mantleNodes.length >= (this.maxMantlePortions || 4)) {
                    this._onMantleHealed();
                }
                this._syncBodyNodes();
                return true;
            }
            if (this.mantleNodes.length >= 4) {
                if (!this.hasFinLeft) {
                    this.hasFinLeft = true;
                    this._syncHasFinFlag();
                    return true;
                }
                if (!this.hasFinRight) {
                    this.hasFinRight = true;
                    this._syncHasFinFlag();
                    return true;
                }
                if (!this.hasFin) {
                    this.hasFinLeft = true;
                    this.hasFinRight = true;
                    this._syncHasFinFlag();
                    return true;
                }
            }
            for (let a = 0; a < this.arms.length; a++) {
                const arm = this.arms[a];
                if (arm.segments.length < arm.maxSegments) {
                    const sIdx = arm.segments.length;
                    const mountWorldAng = this.angle + arm.mountAngle;
                    const prev = sIdx === 0
                        ? { x: this.x + Math.cos(mountWorldAng) * arm.mountDist, y: this.y + Math.sin(mountWorldAng) * arm.mountDist, angle: mountWorldAng }
                        : arm.segments[sIdx - 1];
                    const segLen = 9.5 * sc;
                    const segAng = prev.angle + arm.curlBias;
                    const taper = 1.0 - (sIdx / arm.maxSegments) * 0.62;
                    arm.segments.push({
                        index: sIdx,
                        x: prev.x + Math.cos(segAng) * segLen,
                        y: prev.y + Math.sin(segAng) * segLen,
                        vx: this.vx,
                        vy: this.vy,
                        angle: segAng,
                        segLen,
                        radius: Math.max(1.8 * sc, 4.4 * sc * taper),
                        isClub: false
                    });
                    return true;
                }
            }
            for (let t = 0; t < this.tentacles.length; t++) {
                const tent = this.tentacles[t];
                if (tent.segments.length < tent.maxSegments) {
                    const sIdx = tent.segments.length;
                    const mountWorldAng = this.angle + tent.mountAngle;
                    const prev = sIdx === 0
                        ? { x: this.x + Math.cos(mountWorldAng) * tent.mountDist, y: this.y + Math.sin(mountWorldAng) * tent.mountDist, angle: mountWorldAng }
                        : tent.segments[sIdx - 1];
                    const isClub = (sIdx === tent.maxSegments - 1);
                    const segLen = isClub ? (13.0 * sc) : (11.0 * sc);
                    const segAng = prev.angle + (sIdx < 5 ? tent.curlBias : -tent.curlBias * 1.3);
                    tent.segments.push({
                        index: sIdx,
                        x: prev.x + Math.cos(segAng) * segLen,
                        y: prev.y + Math.sin(segAng) * segLen,
                        vx: this.vx,
                        vy: this.vy,
                        angle: segAng,
                        segLen,
                        radius: isClub ? (6.8 * sc) : (2.7 * sc),
                        isClub
                    });
                    if (isClub) tent.hasClub = true;
                    return true;
                }
            }
            return false;
        }

        consumeXpOrb() {
            if (this.isDead) return false;
            if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return false;
            this.totalXpConsumed = (this.totalXpConsumed || 0) + 1;
            if (this.isPlayer && this._regrowOneMissingPart()) {
                return true;
            }
            // Squids do not accumulate XP or level up
            return true;
        }

        getMaxCharges() {
            return 1;
        }

        getTotalXpGained() {
            if (typeof Narwhal !== 'undefined' && typeof Narwhal.getTotalXpForState === 'function') {
                return Narwhal.getTotalXpForState(this.level, this.xp);
            }
            let total = 0;
            const curLvl = Math.max(1, Math.min(SQUID_MAX_LEVEL, Math.floor(this.level || 1)));
            for (let l = 1; l < curLvl; l++) {
                total += Squid.getXpForLevel(l);
            }
            return total + Math.max(0, this.xp || 0);
        }

        getTuskLine() {
            if (!this._tuskLine) {
                this._tuskLine = { rootX: this.x, rootY: this.y, tipX: this.x, tipY: this.y, isDummy: true };
            }
            this._tuskLine.rootX = this.x;
            this._tuskLine.rootY = this.y;
            this._tuskLine.tipX = this.x;
            this._tuskLine.tipY = this.y;
            this._tuskLine.isDummy = true;
            return this._tuskLine;
        }

        getBodyIntegrityRatio() {
            const mLen = this.mantleNodes ? this.mantleNodes.length : 0;
            return Math.min(1.0, (1 + mLen) / (this.maxTargetSegments || 5));
        }

        getDensity() {
            if (typeof densitySystemEnabled !== 'undefined' && !densitySystemEnabled) return 1.0;
            const scale = (typeof densityMassScale !== 'undefined') ? densityMassScale : 1.0;
            return Math.max(0.25, 0.85 * this.scale * scale);
        }

        getDashBlurMultiplier() {
            if (typeof dashBlurEffectEnabled !== 'undefined' && !dashBlurEffectEnabled) return 0;
            const curSpeed = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
            const prof = this._computeLocomotionProfile();
            const baseThreshold = Math.max(180, (prof.targetAvgSpeed || 165) * 1.18);
            if (this.isBoosting && !this.isReorienting) {
                return Math.max(0.55, Math.min(1.0, curSpeed / 420));
            }
            if (curSpeed <= baseThreshold) return 0;
            return Math.max(0, Math.min(0.65, (curSpeed - baseThreshold) / 300));
        }

        getTagText() {
            const integrityPct = Math.round(this.getBodyIntegrityRatio() * 100);
            const showInt = (typeof advShowIntegrityHUD !== 'undefined') ? advShowIntegrityHUD : false;
            const integritySuffix = (showInt && integrityPct < 100) ? ` [${integrityPct}% Body]` : '';
            if (this.isPlayer) {
                const base = (typeof currentMode !== 'undefined' && currentMode === 'TDM') ? 'You [Team 1]' : 'You';
                return base + integritySuffix;
            }
            return `${this.name} (Lv ${this.level})${integritySuffix}`;
        }

        updateSpine(_dt) {
            this._syncBodyNodes();
        }

        triggerReflexBlink(duration = 0.16) {
            if (!this.isBlinking || this.blinkElapsed > this.blinkDuration * 0.5) {
                this.isBlinking = true;
                this.blinkElapsed = 0;
                this.blinkDuration = duration;
            }
        }

        _syncHasFinFlag() {
            this.hasFin = Boolean(this.hasFinLeft || this.hasFinRight);
        }

        getCutArmCount() {
            if (!this.arms) return 0;
            let cut = 0;
            for (let i = 0; i < this.arms.length; i++) {
                const arm = this.arms[i];
                if (arm && arm.segments && arm.segments.length < arm.maxSegments) cut++;
            }
            return cut;
        }

        getCutTentacleCount() {
            if (!this.tentacles) return 0;
            let cut = 0;
            for (let i = 0; i < this.tentacles.length; i++) {
                const tent = this.tentacles[i];
                if (tent && tent.segments && tent.segments.length < tent.maxSegments) cut++;
            }
            return cut;
        }

        getArmMobilityMultiplier() {
            return Math.max(0.20, 1.0 - 0.10 * this.getCutArmCount());
        }

        getTentacleTurnMultiplier() {
            return Math.max(0.20, 1.0 - 0.10 * this.getCutTentacleCount());
        }

        isMantleDamaged() {
            const maxM = this.maxMantlePortions || 4;
            return Boolean(this.mantleNodes && this.mantleNodes.length < maxM);
        }

        getEffectiveMaxInk() {
            const baseMax = (typeof this.maxInk === 'number' && this.maxInk > 0) ? this.maxInk : SQUID_INK_MAX_CAPACITY;
            return this.isMantleDamaged() ? (baseMax * 0.50) : baseMax;
        }

        getEffectiveInkRefillRate() {
            const baseRate = (typeof this.inkRefillRate === 'number') ? this.inkRefillRate : SQUID_INK_REFILL_RATE;
            return this.isMantleDamaged() ? (baseRate * 0.60) : baseRate;
        }

        _onMantleDamaged() {
            const effMax = this.getEffectiveMaxInk();
            if (typeof this.ink === 'number' && this.ink > effMax) {
                this.ink = effMax;
                const baseMax = (typeof this.maxInk === 'number' && this.maxInk > 0) ? this.maxInk : SQUID_INK_MAX_CAPACITY;
                this._inkDisplayRatio = Math.min(this._inkDisplayRatio || 0, this.ink / baseMax);
                this.inkSacCharge = Math.round((this.ink / baseMax) * 100);
            }
            if (!this.isPlayer || this.isDead) return;
            if (this._inkCrackState === 'NONE' || this._inkCrackState === 'FIXING') {
                this._inkCrackVariant = Math.floor(Math.random() * 6);
                this._inkCrackAnimTimer = 0.0;
                this._inkCrackFixSoundPlayed = false;
                const tankVisible = ((this.inkBarFade || 0) > 0.02);
                if (tankVisible) {
                    this._inkCrackState = 'CRACKING';
                    this._inkCrackProgress = 0.0;
                    this._inkCrackSoundPlayed = true;
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playGlassCrack === 'function') {
                        sfx.playGlassCrack(0.85);
                    }
                } else {
                    this._inkCrackState = 'PENDING';
                    this._inkCrackProgress = 0.0;
                    this._inkCrackSoundPlayed = false;
                }
            }
        }

        _onMantleHealed() {
            if (!this.isPlayer) {
                this._inkCrackState = 'NONE';
                this._inkCrackProgress = 0.0;
                this._inkCrackAnimTimer = 0.0;
                return;
            }
            const tankVisible = ((this.inkBarFade || 0) > 0.02);
            if (this._inkCrackState === 'CRACKED' || this._inkCrackState === 'CRACKING') {
                if (tankVisible) {
                    this._inkCrackState = 'FIXING';
                    this._inkCrackProgress = 1.0;
                    this._inkCrackAnimTimer = 0.0;
                    this._inkCrackFixSoundPlayed = true;
                    if (typeof sfx !== 'undefined' && sfx && typeof sfx.playGlassFix === 'function') {
                        sfx.playGlassFix(0.85);
                    }
                } else {
                    this._inkCrackState = 'NONE';
                    this._inkCrackProgress = 0.0;
                    this._inkCrackAnimTimer = 0.0;
                    this._inkCrackSoundPlayed = false;
                    this._inkCrackFixSoundPlayed = false;
                }
            } else if (this._inkCrackState === 'PENDING') {
                this._inkCrackState = 'NONE';
                this._inkCrackProgress = 0.0;
                this._inkCrackAnimTimer = 0.0;
                this._inkCrackSoundPlayed = false;
                this._inkCrackFixSoundPlayed = false;
            }
        }

        isInjured() {
            if ((this.mantleNodes && this.mantleNodes.length < (this.maxMantlePortions || 4)) || !this.hasFinLeft || !this.hasFinRight || !this.hasFin) {
                return true;
            }
            if (this.arms) {
                for (let a = 0; a < this.arms.length; a++) {
                    if (this.arms[a].segments.length < this.arms[a].maxSegments) return true;
                }
            }
            if (this.tentacles) {
                for (let t = 0; t < this.tentacles.length; t++) {
                    if (this.tentacles[t].segments.length < this.tentacles[t].maxSegments) return true;
                }
            }
            return false;
        }

        isDashTowardsWhale() {
            if (!this.isBoosting && !this.isDashing) return false;
            const moveAng = (this.isBoosting && this._mantleBoostActive) ? (this.angle + Math.PI) : this.angle;
            const normAngle = (typeof normalizeAngle === 'function')
                ? normalizeAngle
                : (a) => Math.atan2(Math.sin(a), Math.cos(a));
            if (typeof entities !== 'undefined' && entities) {
                const hidePlayer = (!this.isPlayer && typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled);
                for (let i = 0; i < entities.length; i++) {
                    const e = entities[i];
                    if (e === this || !e || e.isDead) continue;
                    if (hidePlayer && e.isPlayer) continue;
                    const dx = e.x - this.x;
                    const dy = e.y - this.y;
                    if (dx * dx + dy * dy < 422500) {
                        const targetAng = Math.atan2(dy, dx);
                        if (Math.abs(normAngle(moveAng - targetAng)) < 0.9) return true;
                    }
                }
            }
            return false;
        }

        _updateEyeAndPupilState(dt) {
            // Natural & reflex blinking
            if (this.isBlinking) {
                this.blinkElapsed += dt;
                if (this.blinkElapsed >= this.blinkDuration) {
                    this.isBlinking = false;
                    this.blinkElapsed = 0;
                    this.blinkTimer = 5.0 + Math.random() * 5.0;
                }
            } else {
                this.blinkTimer -= dt;
                if (this.blinkTimer <= 0) {
                    this.isBlinking = true;
                    this.blinkElapsed = 0;
                    this.blinkDuration = 0.14;
                }
            }

            // Smoothly animated eye expression state machine
            const stepDt = (dt > 0 && dt < 0.2) ? dt : 0.016;
            if (this.hurtExprTimer > 0) this.hurtExprTimer = Math.max(0, this.hurtExprTimer - stepDt);

            let targetExpr = 'NEUTRAL';
            if (this.hurtExprTimer > 0) {
                targetExpr = 'HURT';
            } else if (this.disorientTimer > 0) {
                targetExpr = 'DAZED';
            } else if (this.aiState === 'FLEE_BOOST' || (this.frightIntensity || 0) > 0.30 || (this.isHiding && !this.isHideSettled)) {
                targetExpr = 'FLEEING';
            } else if (this.inkState === 'PRIMING' || this.inkState === 'SPRAYING' || this.isShootingInk) {
                targetExpr = 'INKING';
            } else if (this.isDashing || this.isBoosting) {
                targetExpr = 'DASH';
            } else if (typeof this.isInjured === 'function' && this.isInjured()) {
                targetExpr = 'HURT';
            }
            this.eyeExpr = targetExpr;

            let tSx = 1.0, tSy = 1.0, tSlant = 0.0, tPup = 1.0, tOff = 1.0, tUl = 0.0, tLl = 0.0, tJit = 0.0;
            if (targetExpr === 'INKING') {
                tSx = 1.06; tSy = 0.78; tSlant = 0.42; tPup = 0.80; tOff = 1.05; tUl = 0.42; tLl = 0.14; tJit = 0.08;
            } else if (targetExpr === 'FLEEING') {
                tSx = 1.16; tSy = 1.22; tSlant = -0.30; tPup = 0.58; tOff = 1.15; tUl = 0.0; tLl = 0.04; tJit = 0.42;
            } else if (targetExpr === 'HURT') {
                tSx = 1.08; tSy = 0.72; tSlant = -0.52; tPup = 0.68; tOff = 0.65; tUl = 0.48; tLl = 0.38; tJit = 0.75;
            } else if (targetExpr === 'DAZED') {
                tSx = 1.02; tSy = 0.92; tSlant = 0.18; tPup = 0.74; tOff = 0.50; tUl = 0.15; tLl = 0.10; tJit = 0.30;
            } else if (targetExpr === 'DASH') {
                tSx = 1.04; tSy = 0.88; tSlant = 0.28; tPup = 0.95; tOff = 0.90; tUl = 0.22; tLl = 0.06; tJit = 0.0;
            }

            const eyeLerp = 1.0 - Math.exp(-10.5 * stepDt);
            this.eyeScaleX = (this.eyeScaleX === undefined ? 1.0 : this.eyeScaleX) + (tSx - (this.eyeScaleX === undefined ? 1.0 : this.eyeScaleX)) * eyeLerp;
            this.eyeScaleY = (this.eyeScaleY === undefined ? 1.0 : this.eyeScaleY) + (tSy - (this.eyeScaleY === undefined ? 1.0 : this.eyeScaleY)) * eyeLerp;
            this.eyeSlant = (this.eyeSlant || 0) + (tSlant - (this.eyeSlant || 0)) * eyeLerp;
            this.eyePupilScale = (this.eyePupilScale === undefined ? 1.0 : this.eyePupilScale) + (tPup - (this.eyePupilScale === undefined ? 1.0 : this.eyePupilScale)) * eyeLerp;
            this.eyePupilOffsetMul = (this.eyePupilOffsetMul === undefined ? 1.0 : this.eyePupilOffsetMul) + (tOff - (this.eyePupilOffsetMul === undefined ? 1.0 : this.eyePupilOffsetMul)) * eyeLerp;
            this.eyeUpperLid = (this.eyeUpperLid || 0) + (tUl - (this.eyeUpperLid || 0)) * eyeLerp;
            this.eyeLowerLid = (this.eyeLowerLid || 0) + (tLl - (this.eyeLowerLid || 0)) * eyeLerp;
            this.eyeJitter = (this.eyeJitter || 0) + (tJit - (this.eyeJitter || 0)) * eyeLerp;

            // Dynamic pupil tracking: cursor for player, grabbed prey or closest entity for non-player
            let targetX = 0;
            let targetY = 0;
            let hasTarget = false;

            if (this.isPlayer) {
                if (typeof mouse !== 'undefined' && typeof camera !== 'undefined') {
                    const zoom = (camera.zoom && Math.abs(camera.zoom - 1.0) > 0.002) ? camera.zoom : 1.0;
                    if (zoom !== 1.0 && typeof width === 'number' && typeof height === 'number' && width > 0 && height > 0) {
                        const cx = width * 0.5;
                        const cy = height * 0.5;
                        targetX = camera.x + cx + (mouse.x - cx) / zoom;
                        targetY = camera.y + cy + (mouse.y - cy) / zoom;
                    } else {
                        targetX = mouse.x + camera.x;
                        targetY = mouse.y + camera.y;
                    }
                    hasTarget = true;
                }
            } else {
                let focus = (this._grabState && this._grabState.active && this._grabState.target && !this._grabState.target.isDead)
                    ? this._grabState.target
                    : null;
                if (!focus && typeof entities !== 'undefined' && entities) {
                    const hidePlayer = (typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled);
                    let minDistSq = 1e9;
                    for (let i = 0; i < entities.length; i++) {
                        const other = entities[i];
                        if (!other || other === this || other.isDead) continue;
                        if (hidePlayer && other.isPlayer) continue;
                        const d2 = (other.x - this.x) * (other.x - this.x) + (other.y - this.y) * (other.y - this.y);
                        if (d2 < minDistSq) {
                            minDistSq = d2;
                            focus = other;
                        }
                    }
                }
                if (focus) {
                    targetX = focus.x;
                    targetY = focus.y;
                    hasTarget = true;
                }
            }

            if (hasTarget) {
                const dx = targetX - this.x;
                const dy = targetY - this.y;
                const d = Math.sqrt(dx * dx + dy * dy);
                if (d > 1.0) {
                    const maxShift = 1.85 * Math.max(0.85, this.scale || 1.0);
                    const shift = Math.min(maxShift, d * 0.04);
                    this.pupilOffsetX = (dx / d) * shift;
                    this.pupilOffsetY = (dy / d) * shift;
                } else {
                    this.pupilOffsetX = Math.cos(this.angle) * 1.3;
                    this.pupilOffsetY = Math.sin(this.angle) * 1.3;
                }
            } else {
                this.pupilOffsetX = Math.cos(this.angle) * 1.3;
                this.pupilOffsetY = Math.sin(this.angle) * 1.3;
            }
        }

        addKill() {
            this.kills = (this.kills || 0) + 1;
            if ((this.isPlayer) && (typeof currentMode !== 'undefined') && (currentMode === 'HARVEST' || currentMode === 'ROBO')) {
                this.maxReinforcements = (typeof advMaxReinforce !== 'undefined') ? advMaxReinforce : 3;
                this.killsTowardsReinforce = (this.killsTowardsReinforce || 0) + 1;
                const reqKills = (typeof advKillsPerReinforce !== 'undefined') ? advKillsPerReinforce : 3;
                if (this.killsTowardsReinforce >= reqKills) {
                    this.killsTowardsReinforce = 0;
                    if (this.reinforcements < this.maxReinforcements && typeof updateReinforcementHUD === 'function') {
                        this.reinforcements++;
                        updateReinforcementHUD();
                    }
                }
            }
        }

        dash(durationOrOpts) {
            // Player squid uses manual LMB hold boost instead of burst dash()
            if (this.isPlayer || !this.hasAI) return false;
            if (this.isDead || this.disorientTimer > 0 || this.isBoostLocked || (this.fuel || 0) <= 0) return false;
            const dur = (typeof durationOrOpts === 'number' && durationOrOpts > 0)
                ? durationOrOpts
                : ((durationOrOpts && typeof durationOrOpts.duration === 'number' && durationOrOpts.duration > 0) ? durationOrOpts.duration : 0.90);
            if (this.isHiding) this.exitHideState();
            this.wantsBoost = true;
            this.aiBoostTimer = Math.max(this.aiBoostTimer || 0, dur);
            return true;
        }

        retract() {}

        die() {
            if (this.isDead) return;
            this.isDead = true;
            this._releaseFaunaGrab();
            this.retainedDeathXp = Math.round(this.getTotalXpGained() * 0.60);
            this.isDashing = false;
            this.isBoosting = false;
            this.wantsBoost = false;
            this.aiBoostTimer = 0;
            this.isReorienting = false;
            this._mantleBoostActive = false;
            this._flippedForDash = false;
            this.reorientTimer = 0;
            this.mantleBrushTimer = 0;
            this.mantleBrushTarget = null;
            this.postBoostEatBlend = 0;
            this._postBoostWasActive = false;
            this._postBoostReorientTimer = 0;
            this.exitHideState();
            this.inkState = 'IDLE';
            this.inkPrimeTimer = 0;
            this.inkPrimeBlend = 0;
            this.inkEmitAccum = 0;
            this.isShootingInk = false;
            this.wantsInk = false;
            this.inkBarFade = 0;
            this._inkFlowDir = 0;
            this._inkFlowPhase = 0;
            this.isRetracting = false;
            this.dashTimer = 0;
            this.disorientTimer = 0;
            this.dazeEffectFadeTimer = 0;
            if (this.isPlayer) {
                if (typeof isInputDashing !== 'undefined') isInputDashing = false;
                if (typeof isInputRetracting !== 'undefined') isInputRetracting = false;
                if (typeof playerDeathTimer !== 'undefined') {
                    playerDeathTimer = (typeof playerRespawnDelaySetting !== 'undefined') ? playerRespawnDelaySetting : 2.5;
                }
                if (typeof sfx !== 'undefined' && sfx) {
                    if (typeof sfx.stopSwimming === 'function') sfx.stopSwimming();
                    if (typeof sfx.stopDazeSFX === 'function') sfx.stopDazeSFX();
                }
            }
        }

        getOralBasePosition() {
            if (!this._oralBaseScratch) this._oralBaseScratch = { x: this.x, y: this.y };
            const baseDist = this.radius * 0.72;
            this._oralBaseScratch.x = this.x + Math.cos(this.angle) * baseDist;
            this._oralBaseScratch.y = this.y + Math.sin(this.angle) * baseDist;
            return this._oralBaseScratch;
        }

        _hasIntactArm() {
            if (!this.arms) return false;
            for (let a = 0; a < this.arms.length; a++) {
                if (this.arms[a] && this.arms[a].segments && this.arms[a].segments.length > 0) return true;
            }
            return false;
        }

        _getMaxIntactArmLength() {
            if (!this.arms) return 0;
            let maxLen = 0;
            for (let a = 0; a < this.arms.length; a++) {
                const arm = this.arms[a];
                if (!arm || !arm.segments || arm.segments.length === 0) continue;
                let armLen = 0;
                for (let s = 0; s < arm.segments.length; s++) {
                    armLen += arm.segments[s].segLen || 0;
                }
                if (armLen > maxLen) maxLen = armLen;
            }
            return maxLen;
        }

        _releaseFaunaGrab() {
            const gs = this._grabState;
            if (!gs) return;
            if (gs.target && gs.target._grabbedBySquid === this) {
                gs.target._grabbedBySquid = null;
            }
            gs.active = false;
            gs.phase = 'IDLE';
            gs.target = null;
            gs.kind = null;
            gs.elapsed = 0;
            gs.consumeTimer = 0;
        }

        _killGrabbedFaunaAtBase(target, kind, baseX, baseY) {
            const gs = this._grabState;
            target.isDead = true;
            if (target._grabbedBySquid === this) target._grabbedBySquid = null;

            if (kind === 'fish') {
                if (typeof envFish !== 'undefined' && Array.isArray(envFish)) {
                    const fIdx = envFish.indexOf(target);
                    if (fIdx !== -1) envFish.splice(fIdx, 1);
                }
                if (target.schoolMembers && Array.isArray(target.schoolMembers)) {
                    const sIdx = target.schoolMembers.indexOf(target);
                    if (sIdx !== -1) target.schoolMembers.splice(sIdx, 1);
                }
                if (typeof queueFishRespawn === 'function') queueFishRespawn(target);
                gs.preyColor = (target.palette && target.palette.body) ? target.palette.body : '#38bdf8';
                gs.preyHeadColor = (target.palette && target.palette.head) ? target.palette.head : '#0284c7';
                gs.preyRadius = target.radius || 9;
            } else {
                if (typeof envCrabs !== 'undefined' && Array.isArray(envCrabs)) {
                    const cIdx = envCrabs.indexOf(target);
                    if (cIdx !== -1) envCrabs.splice(cIdx, 1);
                }
                if (typeof queueCrabRespawn === 'function') queueCrabRespawn(target);
                gs.preyColor = target.color || '#c2410c';
                gs.preyHeadColor = gs.preyColor;
                gs.preyRadius = (target.size || 12) * 0.85;
            }

            gs.xpCount = (typeof calculateFaunaXpOrbs === 'function')
                ? calculateFaunaXpOrbs(this)
                : (kind === 'crab' ? 4 : 3);

            if (typeof bloodyEffectEnabled !== 'undefined' && bloodyEffectEnabled && typeof bloodDroplets !== 'undefined' && Array.isArray(bloodDroplets)) {
                const bloodCol = gs.preyColor || '#ef4444';
                for (let b = 0; b < 5; b++) {
                    const ang = this.angle + (Math.random() - 0.5) * 1.8;
                    const spd = 35 + Math.random() * 80;
                    const drop = (typeof getPooledBloodDroplet === 'function')
                        ? getPooledBloodDroplet(baseX, baseY, Math.cos(ang) * spd, Math.sin(ang) * spd, bloodCol)
                        : (typeof BloodDroplet === 'function' ? new BloodDroplet(baseX, baseY, Math.cos(ang) * spd, Math.sin(ang) * spd, bloodCol) : null);
                    if (drop) bloodDroplets.push(drop);
                }
            }
            if (typeof sfx !== 'undefined' && sfx) {
                if (typeof sfx.playBiteSFXAt === 'function') sfx.playBiteSFXAt(baseX, baseY);
                else if (typeof sfx.playBiteSFX === 'function') sfx.playBiteSFX();
            }

            gs.phase = 'CONSUMING';
            gs.consumeDuration = SQUID_CONSUME_DURATION;
            gs.consumeTimer = SQUID_CONSUME_DURATION;
            gs.target = null;
            gs.targetX = baseX;
            gs.targetY = baseY;
        }

        _spawnGrabbedFaunaXp(baseX, baseY, count) {
            if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') return;
            if (typeof XpOrb !== 'function' || typeof xpOrbs === 'undefined' || !Array.isArray(xpOrbs)) return;
            const orbCount = Math.max(1, count || 3);
            for (let i = 0; i < orbCount; i++) {
                const ang = (i / orbCount) * Math.PI * 2 + Math.random() * 0.4;
                const spd = 18 + Math.random() * 22;
                const orb = new XpOrb(
                    baseX + (Math.random() - 0.5) * 6,
                    baseY + (Math.random() - 0.5) * 6,
                    Math.cos(ang) * spd + this.vx * 0.25,
                    Math.sin(ang) * spd + this.vy * 0.25,
                    1,
                    true
                );
                orb.clumpTimer = 0.05;
                orb.spreadTimer = 0.08;
                xpOrbs.push(orb);
            }
        }

        _detectMantleFaunaBrush(dt) {
            if (this.mantleBrushTimer > 0) {
                this.mantleBrushTimer = Math.max(0, this.mantleBrushTimer - dt);
            }
            if (!(this.isBoosting || this.isReorienting || this._flippedForDash)) return;
            if (!this.mantleNodes || this.mantleNodes.length === 0) return;
            if (typeof faunaEnabled !== 'undefined' && !faunaEnabled) return;

            const mDirX = -Math.cos(this.angle);
            const mDirY = -Math.sin(this.angle);
            const pad = 10 * this.scale;

            if ((typeof faunaFishEnabled === 'undefined' || faunaFishEnabled) && typeof envFish !== 'undefined' && envFish && envFish.length > 0) {
                for (let i = 0; i < envFish.length; i++) {
                    const f = envFish[i];
                    if (!f || f.isDead || (f._grabbedBySquid && !f._grabbedBySquid.isDead)) continue;
                    const fx = (f.spine && f.spine[0]) ? f.spine[0].x : f.x;
                    const fy = (f.spine && f.spine[0]) ? f.spine[0].y : f.y;
                    const fr = f.radius || 8;
                    for (let m = 0; m < this.mantleNodes.length; m++) {
                        const mn = this.mantleNodes[m];
                        const brushR = (mn.radius || 12) + fr + pad;
                        const dx = fx - mn.x;
                        if (dx > brushR || dx < -brushR) continue;
                        const dy = fy - mn.y;
                        if (dy > brushR || dy < -brushR) continue;
                        if (dx * dx + dy * dy <= brushR * brushR) {
                            const cross = mDirX * (fy - this.y) - mDirY * (fx - this.x);
                            const side = (cross >= 0) ? 1 : -1;
                            const isFresh = (this.mantleBrushTarget !== f || this.mantleBrushTimer <= 0.12);
                            this._mantleBrushSide = side;
                            this.mantleBrushTarget = f;
                            this.mantleBrushTimer = this.mantleBrushDuration || 0.42;
                            this.postBoostEatBlend = Math.max(this.postBoostEatBlend || 0, 0.35);
                            if (isFresh) {
                                const latX = -mDirY * (-side);
                                const latY = mDirX * (-side);
                                mn.vx += latX * 75 * this.scale;
                                mn.vy += latY * 75 * this.scale;
                                f.frightIntensity = Math.max(f.frightIntensity || 0, 0.75);
                            }
                            return;
                        }
                    }
                }
            }

            if ((typeof faunaCrabsEnabled === 'undefined' || faunaCrabsEnabled) && typeof envCrabs !== 'undefined' && envCrabs && envCrabs.length > 0) {
                for (let i = 0; i < envCrabs.length; i++) {
                    const c = envCrabs[i];
                    if (!c || c.isDead || (c._grabbedBySquid && !c._grabbedBySquid.isDead)) continue;
                    const cr = c.radius || 12;
                    for (let m = 0; m < this.mantleNodes.length; m++) {
                        const mn = this.mantleNodes[m];
                        const brushR = (mn.radius || 12) + cr + pad;
                        const dx = c.x - mn.x;
                        if (dx > brushR || dx < -brushR) continue;
                        const dy = c.y - mn.y;
                        if (dy > brushR || dy < -brushR) continue;
                        if (dx * dx + dy * dy <= brushR * brushR) {
                            const cross = mDirX * (c.y - this.y) - mDirY * (c.x - this.x);
                            const side = (cross >= 0) ? 1 : -1;
                            const isFresh = (this.mantleBrushTarget !== c || this.mantleBrushTimer <= 0.12);
                            this._mantleBrushSide = side;
                            this.mantleBrushTarget = c;
                            this.mantleBrushTimer = this.mantleBrushDuration || 0.42;
                            this.postBoostEatBlend = Math.max(this.postBoostEatBlend || 0, 0.35);
                            if (isFresh) {
                                const latX = -mDirY * (-side);
                                const latY = mDirX * (-side);
                                mn.vx += latX * 75 * this.scale;
                                mn.vy += latY * 75 * this.scale;
                                c.panicTimer = Math.max(c.panicTimer || 0, 1.0);
                            }
                            return;
                        }
                    }
                }
            }
        }

        _updateFaunaGrab(dt) {
            const gs = this._grabState;
            if (!gs) return;
            if (!this.canGrabFauna || this.isDead) {
                if (gs.active) this._releaseFaunaGrab();
                this.primedTarget = null;
                this.armPrimeBlend = 0;
                this.mantleBrushTimer = 0;
                this.mantleBrushTarget = null;
                this.postBoostEatBlend = 0;
                return;
            }

            const base = this.getOralBasePosition();
            const baseX = base.x;
            const baseY = base.y;

            if (gs.active) {
                this.primedTarget = null;
                this.armPrimeBlend = 0;
                this.postBoostEatBlend = Math.max(0, (this.postBoostEatBlend || 0) * (1.0 - Math.min(1.0, 10.0 * dt)));
                if (this.postBoostEatBlend < 0.001) this.postBoostEatBlend = 0;
                if (gs.phase === 'PULLING') {
                    const target = gs.target;
                    if (!target || target.isDead || !this._hasIntactArm()) {
                        this._releaseFaunaGrab();
                        return;
                    }
                    gs.elapsed += dt * SQUID_EAT_ANIM_SPEED_SCALE;

                    const hasSpine = Boolean(target.spine && target.spine.length > 0);
                    let tx = hasSpine ? target.spine[0].x : target.x;
                    let ty = hasSpine ? target.spine[0].y : target.y;

                    const dx = baseX - tx;
                    const dy = baseY - ty;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    const pullSpd = (360 + gs.elapsed * 240) * this.scale * SQUID_EAT_ANIM_SPEED_SCALE;
                    const step = Math.min(dist, pullSpd * dt);
                    const nx = dist > 0.0001 ? dx / dist : 0;
                    const ny = dist > 0.0001 ? dy / dist : 0;

                    tx += this.vx * dt + nx * step;
                    ty += this.vy * dt + ny * step;
                    target.x = tx;
                    target.y = ty;
                    if (hasSpine) {
                        const head = target.spine[0];
                        head.x = tx;
                        head.y = ty;
                        const pullAng = Math.atan2(baseY - ty, baseX - tx);
                        if (dist > 1) {
                            target.angle = pullAng;
                            head.angle = pullAng;
                        }
                        target.tailPhase = (target.tailPhase || 0) + dt * 18.0 * SQUID_EAT_ANIM_SPEED_SCALE;
                        const spacing = target.segSpacing || 8;
                        for (let s = 1; s < target.spine.length; s++) {
                            const prev = target.spine[s - 1];
                            const curr = target.spine[s];
                            const sdx = curr.x - prev.x;
                            const sdy = curr.y - prev.y;
                            const sd = Math.sqrt(sdx * sdx + sdy * sdy) || 1;
                            const wiggle = Math.sin(target.tailPhase - s * 0.9) * 2.5;
                            curr.x = prev.x + (sdx / sd) * spacing + (-sdy / sd) * wiggle * 0.25;
                            curr.y = prev.y + (sdy / sd) * spacing + (sdx / sd) * wiggle * 0.25;
                            curr.angle = Math.atan2(prev.y - curr.y, prev.x - curr.x);
                        }
                    } else {
                        target.vx = 0;
                        target.vy = 0;
                        target.legPhase = (target.legPhase || 0) + dt * 18.0 * SQUID_EAT_ANIM_SPEED_SCALE;
                        target.pincerCycle = (target.pincerCycle || 0) + dt * 14.0 * SQUID_EAT_ANIM_SPEED_SCALE;
                    }

                    gs.targetX = tx;
                    gs.targetY = ty;
                    const remainDist = Math.sqrt((baseX - tx) * (baseX - tx) + (baseY - ty) * (baseY - ty));
                    const touchDist = this.radius * 0.72 + (target.radius || 9) * 0.55;
                    if (remainDist <= touchDist || gs.elapsed >= 0.45) {
                        this._killGrabbedFaunaAtBase(target, gs.kind, baseX, baseY);
                    }
                    return;
                }

                if (gs.phase === 'CONSUMING') {
                    gs.targetX = baseX;
                    gs.targetY = baseY;
                    gs.consumeTimer -= dt;
                    if (gs.consumeTimer <= 0) {
                        this._spawnGrabbedFaunaXp(baseX, baseY, gs.xpCount);
                        gs.active = false;
                        gs.phase = 'IDLE';
                        gs.target = null;
                        gs.consumeTimer = 0;
                    }
                    return;
                }
            }

            this._detectMantleFaunaBrush(dt);

            const hasBrushContinuity = Boolean(
                this._hasIntactArm() &&
                (this.mantleBrushTimer > 0 || (this.mantleBrushTarget && !this.mantleBrushTarget.isDead && (this.isBoosting || this.isReorienting || this._flippedForDash || this._postBoostReorientTimer > 0)))
            );

            if (!this._hasIntactArm() || this.isBoosting || this.isReorienting) {
                this.primedTarget = null;
                const blendOut = 1.0 - Math.exp(-8.0 * dt);
                this.armPrimeBlend = (this._hasIntactArm() && this.armPrimeBlend > 0.001)
                    ? Math.max(0, this.armPrimeBlend * (1.0 - blendOut))
                    : 0;
                if (this.armPrimeBlend < 0.001) this.armPrimeBlend = 0;

                if (hasBrushContinuity) {
                    const contUp = 1.0 - Math.exp(-9.0 * dt);
                    this.postBoostEatBlend = Math.min(0.65, (this.postBoostEatBlend || 0) + (0.65 - (this.postBoostEatBlend || 0)) * contUp);
                } else {
                    this.postBoostEatBlend = Math.max(0, (this.postBoostEatBlend || 0) * (1.0 - blendOut));
                    if (this.postBoostEatBlend < 0.001) this.postBoostEatBlend = 0;
                }
                return;
            }
            if (typeof faunaEnabled !== 'undefined' && !faunaEnabled) {
                this.primedTarget = null;
                this.armPrimeBlend = Math.max(0, (this.armPrimeBlend || 0) * (1.0 - Math.min(1.0, 8.0 * dt)));
                if (this.armPrimeBlend < 0.001) this.armPrimeBlend = 0;
                this.postBoostEatBlend = Math.max(0, (this.postBoostEatBlend || 0) * (1.0 - Math.min(1.0, 8.0 * dt)));
                if (this.postBoostEatBlend < 0.001) this.postBoostEatBlend = 0;
                return;
            }

            const grabReach = 68 * this.scale;
            const grabReachSq = grabReach * grabReach;
            const armLen = this._getMaxIntactArmLength();
            const primeReach = grabReach + armLen;
            const primeReachSq = primeReach * primeReach;
            const arenaMaxX = (typeof ARENA_WIDTH !== 'undefined') ? ARENA_WIDTH : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400);
            const arenaMaxY = (typeof ARENA_HEIGHT !== 'undefined') ? ARENA_HEIGHT : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400);
            const oralCos = Math.cos(this.angle);
            const oralSin = Math.sin(this.angle);

            let bestTarget = null;
            let bestKind = null;
            let bestD2 = grabReachSq;
            let bestX = 0;
            let bestY = 0;

            let hasPrime = false;
            let bestPrimeD2 = primeReachSq;
            let bestPrimeX = 0;
            let bestPrimeY = 0;

            if ((typeof faunaFishEnabled === 'undefined' || faunaFishEnabled) && typeof envFish !== 'undefined' && envFish && envFish.length > 0) {
                for (let i = 0; i < envFish.length; i++) {
                    const f = envFish[i];
                    if (!f || f.isDead || (f._grabbedBySquid && !f._grabbedBySquid.isDead)) continue;
                    const fx = (f.spine && f.spine[0]) ? f.spine[0].x : f.x;
                    const fy = (f.spine && f.spine[0]) ? f.spine[0].y : f.y;
                    if (fx < 0 || fx > arenaMaxX || fy < 0 || fy > arenaMaxY) continue;
                    const dx = fx - baseX;
                    if (dx > primeReach || dx < -primeReach) continue;
                    const dy = fy - baseY;
                    if (dy > primeReach || dy < -primeReach) continue;
                    const d2 = dx * dx + dy * dy;
                    if (d2 > primeReachSq) continue;

                    // Strict oral-facing gate: reject prey when mantle side faces the prey
                    const hdx = fx - this.x;
                    const hdy = fy - this.y;
                    const hDist = Math.sqrt(hdx * hdx + hdy * hdy);
                    const dotOral = (hDist > 0.0001) ? ((oralCos * hdx + oralSin * hdy) / hDist) : (this._flippedForDash ? -1 : 1);
                    if (dotOral < SQUID_ORAL_FACING_THRESHOLD) continue;

                    if (d2 <= bestD2) {
                        bestD2 = d2;
                        bestTarget = f;
                        bestKind = 'fish';
                        bestX = fx;
                        bestY = fy;
                    } else if (d2 <= bestPrimeD2) {
                        hasPrime = true;
                        bestPrimeD2 = d2;
                        bestPrimeX = fx;
                        bestPrimeY = fy;
                    }
                }
            }

            if ((typeof faunaCrabsEnabled === 'undefined' || faunaCrabsEnabled) && typeof envCrabs !== 'undefined' && envCrabs && envCrabs.length > 0) {
                for (let i = 0; i < envCrabs.length; i++) {
                    const c = envCrabs[i];
                    if (!c || c.isDead || (c._grabbedBySquid && !c._grabbedBySquid.isDead)) continue;
                    if (c.x < 0 || c.x > arenaMaxX || c.y < 0 || c.y > arenaMaxY) continue;
                    const dx = c.x - baseX;
                    if (dx > primeReach || dx < -primeReach) continue;
                    const dy = c.y - baseY;
                    if (dy > primeReach || dy < -primeReach) continue;
                    const d2 = dx * dx + dy * dy;
                    if (d2 > primeReachSq) continue;

                    // Strict oral-facing gate: reject prey when mantle side faces the prey
                    const hdx = c.x - this.x;
                    const hdy = c.y - this.y;
                    const hDist = Math.sqrt(hdx * hdx + hdy * hdy);
                    const dotOral = (hDist > 0.0001) ? ((oralCos * hdx + oralSin * hdy) / hDist) : (this._flippedForDash ? -1 : 1);
                    if (dotOral < SQUID_ORAL_FACING_THRESHOLD) continue;

                    if (d2 <= bestD2) {
                        bestD2 = d2;
                        bestTarget = c;
                        bestKind = 'crab';
                        bestX = c.x;
                        bestY = c.y;
                    } else if (d2 <= bestPrimeD2) {
                        hasPrime = true;
                        bestPrimeD2 = d2;
                        bestPrimeX = c.x;
                        bestPrimeY = c.y;
                    }
                }
            }

            if (bestTarget) {
                this.primedTarget = null;
                this.armPrimeBlend = 0;
                this.mantleBrushTimer = 0;
                this.mantleBrushTarget = null;
                gs.active = true;
                gs.phase = 'PULLING';
                gs.target = bestTarget;
                gs.kind = bestKind;
                gs.elapsed = 0;
                gs.targetX = bestX;
                gs.targetY = bestY;
                bestTarget._grabbedBySquid = this;
                if (bestKind === 'fish') bestTarget.frightIntensity = 1.0;
                else bestTarget.panicTimer = 1.5;
            } else if (hasPrime) {
                if (!this._primedTargetScratch) this._primedTargetScratch = { x: bestPrimeX, y: bestPrimeY };
                this._primedTargetScratch.x = bestPrimeX;
                this._primedTargetScratch.y = bestPrimeY;
                this.primedTarget = this._primedTargetScratch;
                const blendIn = 1.0 - Math.exp(-10.0 * dt);
                this.armPrimeBlend = Math.min(1.0, (this.armPrimeBlend || 0) + (1.0 - (this.armPrimeBlend || 0)) * blendIn);
                this._primePhase = ((this._primePhase || 0) + dt * 9.0) % (Math.PI * 2.0);
                if (hasBrushContinuity) {
                    const contIn = 1.0 - Math.exp(-10.0 * dt);
                    this.postBoostEatBlend = Math.min(1.0, (this.postBoostEatBlend || 0) + (1.0 - (this.postBoostEatBlend || 0)) * contIn);
                } else {
                    const contOut = 1.0 - Math.exp(-8.0 * dt);
                    this.postBoostEatBlend = Math.max(0, (this.postBoostEatBlend || 0) * (1.0 - contOut));
                    if (this.postBoostEatBlend < 0.001) this.postBoostEatBlend = 0;
                }
            } else {
                this.primedTarget = null;
                const blendOut = 1.0 - Math.exp(-8.0 * dt);
                this.armPrimeBlend = Math.max(0, (this.armPrimeBlend || 0) * (1.0 - blendOut));
                if (this.armPrimeBlend < 0.001) this.armPrimeBlend = 0;

                if (hasBrushContinuity) {
                    const contIn = 1.0 - Math.exp(-12.0 * dt);
                    this.postBoostEatBlend = Math.min(1.0, (this.postBoostEatBlend || 0) + (1.0 - (this.postBoostEatBlend || 0)) * contIn);
                    this._primePhase = ((this._primePhase || 0) + dt * 9.0) % (Math.PI * 2.0);
                } else {
                    this.postBoostEatBlend = Math.max(0, (this.postBoostEatBlend || 0) * (1.0 - blendOut));
                    if (this.postBoostEatBlend < 0.001) {
                        this.postBoostEatBlend = 0;
                        if (this.mantleBrushTimer <= 0) this.mantleBrushTarget = null;
                    }
                }
            }
        }

        _computeLocomotionProfile() {
            const lvl = Math.min(SQUID_MAX_LEVEL, Math.max(1, this.level || 1));
            const bonus = lvl - 1;
            const speedPerLv = (typeof advSpeedPerLv !== 'undefined') ? advSpeedPerLv : 0.015;
            const regenPerLv = (typeof advRegenPerLv !== 'undefined') ? advRegenPerLv : 0.015;
            this.speedMulti = 1.0 + bonus * speedPerLv;
            this.chargeRegenMulti = 1.0 + bonus * regenPerLv;

            const gSpeed = (typeof globalBaseSpeed !== 'undefined') ? globalBaseSpeed : 1.0;
            const gFriction = Math.max(0.01, (typeof globalFriction !== 'undefined') ? globalFriction : 0.05);
            const whaleAccel = (typeof organicAccelMulti !== 'undefined') ? organicAccelMulti : 0.95;
            const whaleThrust = (typeof advSwimThrust !== 'undefined') ? advSwimThrust : 440;
            const whaleCruise = (typeof advCruiseSpeed !== 'undefined') ? advCruiseSpeed : 250;

            const whaleDragRate = Math.max(0.2, gFriction * 42);
            const whaleSteadyThrustSpd = (whaleThrust * whaleAccel * this.speedMulti * gSpeed) / whaleDragRate;
            const whaleMaxCruiseSpd = whaleCruise * this.speedMulti * gSpeed * whaleAccel;
            const whaleSteadySpeed = Math.min(whaleMaxCruiseSpd, whaleSteadyThrustSpd);

            const armMobMulti = this.getArmMobilityMultiplier();
            // Normal locomotion: very subtle wakes averaging 0.70x same-level whale speed (reduced 10% per cut arm)
            const targetAvgSpeed = 0.70 * whaleSteadySpeed * armMobMulti;
            // Boosting locomotion: uncapped twice-as-frequent jet-propulsion wakes (~0.75s cycle at Lv1),
            // low boost drag so strong momentum thrusts carry smoothly into the next
            const boostAvgSpeed = 2.04 * targetAvgSpeed;
            const pulseFreq = (2.0 / 1.5) * (1.0 + bonus * 0.012);
            const normalAnimFreq = 0.85 * (1.0 + bonus * 0.010);
            const dragRate = 1.65 * (gFriction / 0.05);
            const boostDragRate = 1.05 * (gFriction / 0.05);
            const slowCruiseSpeed = 0.25 * boostAvgSpeed;
            const pulseDeltaV = (Math.max(0, boostAvgSpeed - slowCruiseSpeed) * boostDragRate / pulseFreq) * 1.50;
            const normalSlowCruiseSpeed = 0.80 * targetAvgSpeed;
            const normalPulseDeltaV = Math.max(0, targetAvgSpeed - normalSlowCruiseSpeed) * dragRate / normalAnimFreq;

            _squidLocoScratch.pulseFreq = pulseFreq;
            _squidLocoScratch.normalAnimFreq = normalAnimFreq;
            _squidLocoScratch.dragRate = dragRate;
            _squidLocoScratch.boostDragRate = boostDragRate;
            _squidLocoScratch.targetAvgSpeed = targetAvgSpeed;
            _squidLocoScratch.boostAvgSpeed = boostAvgSpeed;
            _squidLocoScratch.boostMaxSpeed = Infinity;
            _squidLocoScratch.slowCruiseSpeed = slowCruiseSpeed;
            _squidLocoScratch.pulseDeltaV = pulseDeltaV;
            _squidLocoScratch.normalSlowCruiseSpeed = normalSlowCruiseSpeed;
            _squidLocoScratch.normalPulseDeltaV = normalPulseDeltaV;
            _squidLocoScratch.gSpeed = gSpeed;
            return _squidLocoScratch;
        }

        _buildInitialMantle() {
            this.mantleNodes.length = 0;
            const backCos = -Math.cos(this.angle);
            const backSin = -Math.sin(this.angle);
            const headOffset = 13.0 * this.scale;

            for (let i = 0; i < this.maxMantlePortions; i++) {
                const d = headOffset + i * this.mantleSegDist;
                this.mantleNodes.push({
                    portionIndex: i,
                    x: this.x + backCos * d,
                    y: this.y + backSin * d,
                    vx: this.vx,
                    vy: this.vy,
                    angle: this.angle,
                    radius: SQUID_MANTLE_RADII[i] * this.scale
                });
            }
        }

        _buildInitialAppendages() {
            this.arms.length = 0;
            this.tentacles.length = 0;

            // 5 Arms across the front oral rim, each with 5 segments
            const armCount = 5;
            const armSegCount = 5;
            const armAngles = [-0.66, -0.33, 0.0, 0.33, 0.66];
            const armCurls = [-0.14, -0.07, 0.0, 0.07, 0.14];
            const armSegLen = 9.5 * this.scale;
            const armMountDist = 11.5 * this.scale;

            for (let a = 0; a < armCount; a++) {
                const mountAngle = armAngles[a];
                const worldAng = this.angle + mountAngle;
                const ax = this.x + Math.cos(worldAng) * armMountDist;
                const ay = this.y + Math.sin(worldAng) * armMountDist;
                const segments = [];

                let prevX = ax;
                let prevY = ay;
                let segAng = worldAng;
                for (let s = 0; s < armSegCount; s++) {
                    segAng += armCurls[a];
                    const sx = prevX + Math.cos(segAng) * armSegLen;
                    const sy = prevY + Math.sin(segAng) * armSegLen;
                    const taper = 1.0 - (s / armSegCount) * 0.62;
                    segments.push({
                        index: s,
                        x: sx,
                        y: sy,
                        vx: this.vx,
                        vy: this.vy,
                        angle: segAng,
                        segLen: armSegLen,
                        radius: Math.max(1.8 * this.scale, 4.4 * this.scale * taper),
                        isClub: false
                    });
                    prevX = sx;
                    prevY = sy;
                }

                this.arms.push({
                    id: `arm_${a}`,
                    slotIndex: a,
                    isTentacle: false,
                    maxSegments: armSegCount,
                    mountAngle,
                    mountDist: armMountDist,
                    curlBias: armCurls[a],
                    hasClub: false,
                    segments
                });
            }

            // 2 Tentacles on outer left & right flanks, each with 7 segments (segment 6 is widened club end)
            const tentacleCount = 2;
            const tentacleSegCount = 7;
            const tentacleAngles = [-1.05, 1.05];
            const tentacleCurls = [-0.10, 0.10];
            const tentacleSegLen = 11.0 * this.scale;
            const tentacleMountDist = 12.0 * this.scale;

            for (let t = 0; t < tentacleCount; t++) {
                const mountAngle = tentacleAngles[t];
                const worldAng = this.angle + mountAngle;
                const tx = this.x + Math.cos(worldAng) * tentacleMountDist;
                const ty = this.y + Math.sin(worldAng) * tentacleMountDist;
                const segments = [];

                let prevX = tx;
                let prevY = ty;
                let segAng = worldAng;
                for (let s = 0; s < tentacleSegCount; s++) {
                    segAng += (s < 5 ? tentacleCurls[t] : -tentacleCurls[t] * 1.3);
                    const isClub = (s === tentacleSegCount - 1);
                    const stepLen = isClub ? (13.0 * this.scale) : tentacleSegLen;
                    const sx = prevX + Math.cos(segAng) * stepLen;
                    const sy = prevY + Math.sin(segAng) * stepLen;
                    segments.push({
                        index: s,
                        x: sx,
                        y: sy,
                        vx: this.vx,
                        vy: this.vy,
                        angle: segAng,
                        segLen: stepLen,
                        radius: isClub ? (6.8 * this.scale) : (2.7 * this.scale),
                        isClub
                    });
                    prevX = sx;
                    prevY = sy;
                }

                this.tentacles.push({
                    id: `tentacle_${t}`,
                    slotIndex: t,
                    isTentacle: true,
                    maxSegments: tentacleSegCount,
                    mountAngle,
                    mountDist: tentacleMountDist,
                    curlBias: tentacleCurls[t],
                    hasClub: true,
                    segments
                });
            }
        }

        _syncEyePositions() {
            const fwdX = Math.cos(this.angle);
            const fwdY = Math.sin(this.angle);
            const rightX = -fwdY;
            const rightY = fwdX;
            const eyeFwd = 4.5 * this.scale;
            const eyeLat = 12.2 * this.scale;

            for (let i = 0; i < this.eyes.length; i++) {
                const eye = this.eyes[i];
                eye.x = this.x + fwdX * eyeFwd + rightX * (eye.side * eyeLat);
                eye.y = this.y + fwdY * eyeFwd + rightY * (eye.side * eyeLat);
            }
        }

        /**
         * Returns the two world-space hit segments representing the left and right fin wings,
         * or null if both fins have been cut or mantle portion 3 is missing.
         */
        getFinHitSegments() {
            if (this.mantleNodes.length < 4 || (!this.hasFinLeft && !this.hasFinRight)) return null;
            const apex = this.mantleNodes[3];
            const prev = this.mantleNodes[2];
            const ax = apex.x;
            const ay = apex.y;
            const dirX = Math.cos(apex.angle);
            const dirY = Math.sin(apex.angle);
            const latX = -dirY;
            const latY = dirX;

            const baseX = (prev.x + ax) * 0.5 - dirX * (2.0 * this.scale);
            const baseY = (prev.y + ay) * 0.5 - dirY * (2.0 * this.scale);

            for (let i = 0; i < 2; i++) {
                const side = i === 0 ? -1 : 1;
                const tipX = baseX - dirX * (this.finLength * 0.35) + latX * (side * this.finSpan);
                const tipY = baseY - dirY * (this.finLength * 0.35) + latY * (side * this.finSpan);
                const seg = _squidFinSegsScratch[i];
                seg.x1 = (baseX + ax) * 0.5;
                seg.y1 = (baseY + ay) * 0.5;
                seg.x2 = tipX;
                seg.y2 = tipY;
                seg.side = side;
                seg.intact = (side < 0) ? Boolean(this.hasFinLeft) : Boolean(this.hasFinRight);
            }
            return _squidFinSegsScratch;
        }

        // =====================================================================
        // INK JET STREAM & PREPARED HIDING INTERFACE
        // =====================================================================

        /**
         * Updates the world-space siphon/oral nozzle socket at the anterior opening
         * between parted arms so the ink jet shoots forward along the aim heading.
         */
        prepareInkSiphonTransform() {
            const nozzleDist = this.radius * 0.78;
            this.inkSiphonSocket.x = this.x + Math.cos(this.angle) * nozzleDist;
            this.inkSiphonSocket.y = this.y + Math.sin(this.angle) * nozzleDist;
            this.inkSiphonSocket.angle = this.angle;
            return this.inkSiphonSocket;
        }

        /**
         * Returns true only when alive, ink reserve meets minimum threshold,
         * not boosting/dashing, not oriented backwards from dash orientation,
         * and not actively eating/grabbing fauna.
         */
        canShootInk() {
            if (this.isDead || this.inkSacIntact === false) return false;
            if ((this.ink || 0) < SQUID_INK_MIN_TO_FIRE) return false;
            if (this.isBoosting || this.isReorienting || this._mantleBoostActive || this.isDashing) return false;
            if (this._grabState && this._grabState.active) return false;

            const normAngle = (typeof normalizeAngle === 'function')
                ? normalizeAngle
                : (a) => Math.atan2(Math.sin(a), Math.cos(a));
            const forwardAng = (typeof this.targetAngle === 'number') ? this.targetAngle : this.angle;
            const angDiff = Math.abs(normAngle(this.angle - forwardAng));
            if (this._flippedForDash) {
                if (angDiff > 0.35) return false;
            } else if (angDiff > 2.1) {
                return false;
            }
            return true;
        }

        /**
         * Spawns a pressurized ink cloud puff from the anterior siphon/oral socket.
         */
        shootInk(opts) {
            if (this.isDead || this.inkSacIntact === false) return null;
            if (typeof inkParticles === 'undefined' || !Array.isArray(inkParticles)) return null;

            const sock = this.prepareInkSiphonTransform();
            let baseAng = (opts && typeof opts.angle === 'number') ? opts.angle : sock.angle;
            if ((!opts || typeof opts.angle !== 'number') && this.isPlayer && typeof MovementSystem !== 'undefined' && MovementSystem && MovementSystem.isAdvancedControlMode()) {
                const inp = (typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null;
                if (inp && (inp.aimMag || 0) > 0.001 && Number.isFinite(inp.aimAngle)) {
                    baseAng = inp.aimAngle;
                }
            }
            const coneSpread = (opts && typeof opts.spread === 'number') ? opts.spread : 0.46;
            const sc = this.scale || 1.0;

            // Alternate slight left/right stagger so emitted cartoon clouds stay distinct & independent
            this._inkCloudStep = ((this._inkCloudStep || 0) + 1) | 0;
            const sideBias = (this._inkCloudStep % 2 === 0 ? 1 : -1) * (0.06 + Math.random() * 0.16);
            const ang = baseAng + sideBias + (Math.random() - 0.5) * (coneSpread * 0.55);
            const jetSpeed = ((opts && typeof opts.speed === 'number') ? opts.speed : (SQUID_INK_MAX_JET_SPEED * (0.80 + Math.random() * 0.20))) * sc;
            const latX = -Math.sin(baseAng);
            const latY = Math.cos(baseAng);
            const sx = sock.x + latX * sideBias * 26 * sc;
            const sy = sock.y + latY * sideBias * 26 * sc;
            const vx = Math.cos(ang) * jetSpeed + (this.vx || 0) * 0.22;
            const vy = Math.sin(ang) * jetSpeed + (this.vy || 0) * 0.22;
            const damagedMantle = this.isMantleDamaged();
            const baseRadius = (8.5 + Math.random() * 2.5) * sc * (damagedMantle ? 0.84 : 1.0);
            const maxLife = 1.75 + Math.random() * 0.95; // 0.3s - 0.7s longer linger range (1.75s - 2.70s)
            const variant = this._inkCloudStep % 3;

            let puff = null;
            if (typeof spawnInkCloudParticle === 'function') {
                puff = spawnInkCloudParticle(sx, sy, vx, vy, baseRadius, maxLife, 'cloud', variant);
                // Companion cartoon nozzle speed streak matching the ink jet lines (sputters less when mantle is cut)
                if (!damagedMantle || (this._inkCloudStep % 2 === 0)) {
                    const stAng = baseAng + (Math.random() - 0.5) * 0.34;
                    const stSpd = (588 + Math.random() * 158) * 1.05 * sc;
                    spawnInkCloudParticle(
                        sock.x + Math.cos(stAng) * 4 * sc,
                        sock.y + Math.sin(stAng) * 4 * sc,
                        Math.cos(stAng) * stSpd,
                        Math.sin(stAng) * stSpd,
                        (11 + Math.random() * 4) * sc,
                        0.24 + Math.random() * 0.10,
                        'streak',
                        0
                    );
                }
            } else if (typeof InkCloudParticle === 'function') {
                puff = new InkCloudParticle(sx, sy, vx, vy, baseRadius, maxLife, 'cloud', variant);
                inkParticles.push(puff);
            }
            return puff;
        }

        _getLevel10TuskLength() {
            const baseLen = (typeof advBaseTuskLen === 'number' && advBaseTuskLen > 0) ? advBaseTuskLen : 41.99;
            const perLv = (typeof advTuskPerLv === 'number' && advTuskPerLv >= 0) ? advTuskPerLv : 0.015;
            return baseLen * 1.05 * (1.0 + 9 * perLv);
        }

        /** Enters hiding/camouflage state anchored to an obstacle or cover target with silt-digging animation. */
        enterHideState(target) {
            if (!target || this.isDead) return false;
            if ((this.hideCooldown || 0) > 0) return false;
            if (this.isHiding && this.hideTarget === target) return true;
            this.isHiding = true;
            this.hideTarget = target;
            this.hideTimer = 0;
            this.hideDigDuration = 0.55;
            this.hideDigTimer = 0;
            this.isHideSettled = false;
            this.hideAnchorX = this.x;
            this.hideAnchorY = this.y;
            this._hideSiltStage = 1;
            this.vx = 0;
            this.vy = 0;
            this.angularVel = 0;
            this.chromatophoreState = 'CAMO';
            if (typeof spawnSiltBurst === 'function' && (typeof siltDisturbanceEnabled === 'undefined' || siltDisturbanceEnabled)) {
                const baseAmt = (typeof siltAmount !== 'undefined') ? siltAmount : 10;
                const digAmt = Math.max(4, Math.min(12, Math.round(baseAmt * 0.85)));
                spawnSiltBurst(this.x, this.y, digAmt, null, Math.PI * 2, 0.85, false, 0, 0);
            }
            return true;
        }

        /** Exits hiding/camouflage state cleanly. */
        exitHideState() {
            this.isHiding = false;
            this.hideTarget = null;
            this.hideTimer = 0;
            this.hideDigTimer = 0;
            this.isHideSettled = false;
            this._hideSiltStage = 0;
            this.camoAlpha = 1.0;
            this.chromatophoreState = 'NEUTRAL';
        }

        /**
         * Updates the 3-state Ink Jet Stream state machine (IDLE / PRIMING / SPRAYING),
         * passive ink refill, rapid jet emission, and ink bar fade/animation state.
         */
        updateInkAndHideState(dt, holdingRmb) {
            const stepDt = (dt > 0 && dt < 0.2) ? dt : 0.016;
            this.prepareInkSiphonTransform();
            if (this.isDead) {
                this.inkState = 'IDLE';
                this.inkPrimeTimer = 0;
                this.inkPrimeBlend = 0;
                this.inkEmitAccum = 0;
                this.isShootingInk = false;
                this.inkBarFade = 0;
            this._inkFlowDir = 0;
            this._inkFlowPhase = 0;
                return;
            }

            if (typeof this.maxInk !== 'number' || this.maxInk <= 0) this.maxInk = SQUID_INK_MAX_CAPACITY;
            if (typeof this.ink !== 'number') this.ink = this.maxInk;
            if (typeof this.inkRefillRate !== 'number') this.inkRefillRate = SQUID_INK_REFILL_RATE;
            if (typeof this.inkDrainRate !== 'number') this.inkDrainRate = SQUID_INK_DRAIN_RATE;
            if (this.inkBarFade === undefined) this.inkBarFade = 1.0;
            if (this._inkIdleTimer === undefined) this._inkIdleTimer = 0;
            if (this._inkRechargePhase === undefined) this._inkRechargePhase = 0;
            if (this._inkFlowDir === undefined) this._inkFlowDir = 0;
            if (this._inkFlowPhase === undefined) this._inkFlowPhase = 0;
            if (this._inkDisplayRatio === undefined) this._inkDisplayRatio = this.ink / this.maxInk;
            const prevInk = this.ink;

            const wantsInk = (holdingRmb !== undefined)
                ? Boolean(holdingRmb || this.wantsInk)
                : Boolean((this.isPlayer && typeof isInputRetracting !== 'undefined' && isInputRetracting) || this.wantsInk);
            const isGrabbing = Boolean(this._grabState && this._grabState.active);
            const isBoostBusy = Boolean(this.isBoosting || this.isReorienting || this._mantleBoostActive || this.isDashing || this._flippedForDash);

            if (isBoostBusy || isGrabbing) {
                this.inkState = 'IDLE';
                this.inkPrimeTimer = 0;
                this.inkEmitAccum = 0;
                this.isShootingInk = false;
            }

            if (this.inkState === 'PRIMING') {
                if (!wantsInk || !this.canShootInk()) {
                    this.inkState = 'IDLE';
                    this.inkPrimeTimer = 0;
                    this.inkEmitAccum = 0;
                    this.isShootingInk = false;
                } else {
                    this.inkPrimeTimer += stepDt;
                    const pNorm = Math.max(0, Math.min(1.0, this.inkPrimeTimer / 0.34));
                    this.inkPrimeBlend = pNorm * pNorm * (3.0 - 2.0 * pNorm);
                    this.isShootingInk = false;
                    if (this.inkPrimeTimer >= SQUID_INK_PRIME_DURATION) {
                        this.inkState = 'SPRAYING';
                        this.inkPrimeTimer = SQUID_INK_PRIME_DURATION;
                        this.inkPrimeBlend = 1.0;
                        this.inkEmitAccum = SQUID_INK_EMIT_INTERVAL;
                        this.isShootingInk = true;
                    }
                }
            }

            const effMaxInk = this.getEffectiveMaxInk();
            const effRefillRate = this.getEffectiveInkRefillRate();
            const effEmitInterval = this.isMantleDamaged() ? (SQUID_INK_EMIT_INTERVAL * 1.75) : SQUID_INK_EMIT_INTERVAL;
            if (this.ink > effMaxInk) {
                this.ink = effMaxInk;
            }

            if (this.inkState === 'SPRAYING') {
                if (!wantsInk || this.ink <= 0 || isBoostBusy || isGrabbing || this.inkSacIntact === false) {
                    this.inkState = 'IDLE';
                    this.inkPrimeTimer = 0;
                    this.inkEmitAccum = 0;
                    this.isShootingInk = false;
                } else {
                    this.inkPrimeBlend = 1.0;
                    this.isShootingInk = true;
                    this.ink = Math.max(0, this.ink - this.inkDrainRate * stepDt);
                    this.inkEmitAccum += stepDt;
                    let emitLoops = 0;
                    while (this.inkEmitAccum >= effEmitInterval && emitLoops < 3) {
                        this.inkEmitAccum -= effEmitInterval;
                        this.shootInk();
                        emitLoops++;
                    }
                    if (this.ink <= 0) {
                        this.ink = 0;
                        this.inkState = 'IDLE';
                        this.inkPrimeTimer = 0;
                        this.inkEmitAccum = 0;
                        this.isShootingInk = false;
                    }
                }
            } else if (this.inkState === 'IDLE') {
                if (this.ink < effMaxInk) {
                    this.ink = Math.min(effMaxInk, this.ink + effRefillRate * stepDt);
                }
                if (wantsInk && this.canShootInk()) {
                    this.inkState = 'PRIMING';
                    this._inkPrimeSeq = ((this._inkPrimeSeq || 0) + 1) | 0;
                    this.inkPrimeTimer = 0;
                    this.inkEmitAccum = 0;
                    this.isShootingInk = false;
                } else {
                    const relaxOut = 1.0 - Math.exp(-10.0 * stepDt);
                    this.inkPrimeBlend = Math.max(0, (this.inkPrimeBlend || 0) * (1.0 - relaxOut));
                    if (this.inkPrimeBlend < 0.001) this.inkPrimeBlend = 0;
                }
            }

            this.inkSacCharge = Math.round((this.ink / this.maxInk) * 100);
            const targetInkRatio = Math.max(0, Math.min(1.0, this.ink / this.maxInk));
            this._inkDisplayRatio += (targetInkRatio - this._inkDisplayRatio) * Math.min(1.0, stepDt * 18.0);
            const inkDelta = this.ink - prevInk;
            const isRefilling = (this.inkState !== 'SPRAYING' && this.inkState !== 'PRIMING' && this.ink > 0.0005 && this.ink < effMaxInk - 0.0005 && (inkDelta > 0 || effRefillRate > 0));
            if (isRefilling) {
                this._inkFlowDir = 1;
                this._inkFlowPhase = ((this._inkFlowPhase || 0) + stepDt * 2.2) % 1.0;
                this._inkRechargePhase = (this._inkRechargePhase + stepDt * 1.45) % 1.0;
            } else {
                this._inkFlowDir = 0;
                this._inkRechargePhase = (this._inkRechargePhase + stepDt * 0.45) % 1.0;
            }

            const isInkFull = (this.ink >= effMaxInk - 0.005);
            if (this.inkState !== 'IDLE' || wantsInk || !isInkFull || this._inkCrackState === 'FIXING') {
                this._inkIdleTimer = 0;
                this.inkBarFade = Math.min(1.0, this.inkBarFade + stepDt / 0.45);
            } else {
                this._inkIdleTimer += stepDt;
                if (this._inkIdleTimer > 1.2) {
                    const fadeDt = Math.min(stepDt, this._inkIdleTimer - 1.2);
                    this.inkBarFade = Math.max(0, this.inkBarFade - fadeDt / 1.0);
                }
            }

            // Advance player ink tank glass crack form / heal animation
            const tankVisible = (this.inkBarFade > 0.02);
            if (this.isPlayer) {
                if (this._inkCrackState === 'PENDING' && tankVisible) {
                    this._inkCrackState = 'CRACKING';
                    this._inkCrackProgress = 0.0;
                    this._inkCrackAnimTimer = 0.0;
                    if (!this._inkCrackSoundPlayed) {
                        this._inkCrackSoundPlayed = true;
                        if (typeof sfx !== 'undefined' && sfx && typeof sfx.playGlassCrack === 'function') {
                            sfx.playGlassCrack(0.85);
                        }
                    }
                } else if (this._inkCrackState === 'CRACKING') {
                    this._inkCrackAnimTimer += stepDt;
                    const t = Math.min(1.0, this._inkCrackAnimTimer / Math.max(0.05, this._inkCrackFormDuration || 0.36));
                    this._inkCrackProgress = t;
                    if (t >= 1.0) {
                        this._inkCrackState = 'CRACKED';
                        this._inkCrackProgress = 1.0;
                    }
                } else if (this._inkCrackState === 'FIXING') {
                    this._inkCrackAnimTimer += stepDt;
                    const t = Math.min(1.0, this._inkCrackAnimTimer / Math.max(0.05, this._inkCrackFixDuration || 0.42));
                    this._inkCrackProgress = 1.0 - t;
                    if (t >= 1.0) {
                        this._inkCrackState = 'NONE';
                        this._inkCrackProgress = 0.0;
                        this._inkCrackSoundPlayed = false;
                        this._inkCrackFixSoundPlayed = false;
                    }
                }
            }

            if (this.hideCooldown > 0) {
                this.hideCooldown = Math.max(0, this.hideCooldown - stepDt);
            }

            if (this.isHiding) {
                if (this.isDead || this.isBoosting || this.isShootingInk || !this.hideTarget || this.hideTarget.isDead) {
                    this.exitHideState();
                } else {
                    // Check if any whale crosses the level-10 tusk-length proximity trigger to flush the squid out
                    let flushedByWhale = null;
                    if (typeof entities !== 'undefined' && entities && entities.length > 0) {
                        const triggerR = this._getLevel10TuskLength();
                        const triggerRSq = triggerR * triggerR;
                        const hidePlayer = (!this.isPlayer && typeof invisibleToNpcEnabled !== 'undefined' && invisibleToNpcEnabled);
                        for (let ei = 0; ei < entities.length; ei++) {
                            const other = entities[ei];
                            if (!other || other === this || other.isDead || other.isSquid) continue;
                            if (hidePlayer && other.isPlayer) continue;
                            const dx = other.x - this.x;
                            if (dx > triggerR || dx < -triggerR) continue;
                            const dy = other.y - this.y;
                            if (dy > triggerR || dy < -triggerR) continue;
                            if (dx * dx + dy * dy <= triggerRSq) {
                                flushedByWhale = other;
                                break;
                            }
                        }
                    }

                    if (flushedByWhale) {
                        this.exitHideState();
                        this.hideCooldown = 3.0;
                        this.frightIntensity = 1.0;
                        this.aiState = 'FLEE_BOOST';
                        this.aiTarget = flushedByWhale;
                        this.aiDecisionTimer = 0.65;
                        if (typeof this.dash === 'function') this.dash(1.05);
                    } else {
                        this.hideTimer = (this.hideTimer || 0) + stepDt;
                        const digDur = (typeof this.hideDigDuration === 'number' && this.hideDigDuration > 0.05) ? this.hideDigDuration : 0.55;
                        if (!this.isHideSettled) {
                            this.hideDigTimer = (this.hideDigTimer || 0) + stepDt;
                            if (typeof spawnSiltBurst === 'function' && (typeof siltDisturbanceEnabled === 'undefined' || siltDisturbanceEnabled)) {
                                const baseAmt = (typeof siltAmount !== 'undefined') ? siltAmount : 10;
                                const puffAmt = Math.max(2, Math.min(6, Math.round(baseAmt * 0.40)));
                                if (this._hideSiltStage === 1 && this.hideDigTimer >= digDur * 0.35) {
                                    this._hideSiltStage = 2;
                                    spawnSiltBurst(this.x, this.y, puffAmt, null, Math.PI * 2, 0.70, false, 0, 0);
                                } else if (this._hideSiltStage === 2 && this.hideDigTimer >= digDur * 0.70) {
                                    this._hideSiltStage = 3;
                                    spawnSiltBurst(this.x, this.y, puffAmt, null, Math.PI * 2, 0.60, false, 0, 0);
                                }
                            }
                            if (this.hideDigTimer >= digDur) {
                                this.isHideSettled = true;
                            }
                        }
                        const targetCamo = this.isHideSettled ? 0.11 : 0.38;
                        const curCamo = (typeof this.camoAlpha === 'number') ? this.camoAlpha : 1.0;
                        this.camoAlpha = curCamo + (targetCamo - curCamo) * Math.min(1.0, stepDt * (this.isHideSettled ? 5.5 : 4.2));
                    }
                }
            } else if (typeof this.camoAlpha === 'number' && this.camoAlpha < 0.999) {
                this.camoAlpha += (1.0 - this.camoAlpha) * Math.min(1.0, stepDt * 6.0);
                if (this.camoAlpha > 0.999) this.camoAlpha = 1.0;
            }
        }

        updateBoundingBox() {
            const pad = 20 * this.scale;
            let minX = this.x - this.radius - pad;
            let maxX = this.x + this.radius + pad;
            let minY = this.y - this.radius - pad;
            let maxY = this.y + this.radius + pad;

            for (let i = 0; i < this.mantleNodes.length; i++) {
                const mn = this.mantleNodes[i];
                const r = mn.radius + (i === 3 && (this.hasFinLeft || this.hasFinRight || this.hasFin) ? this.finSpan : pad);
                if (mn.x - r < minX) minX = mn.x - r;
                if (mn.x + r > maxX) maxX = mn.x + r;
                if (mn.y - r < minY) minY = mn.y - r;
                if (mn.y + r > maxY) maxY = mn.y + r;
            }

            for (let a = 0; a < this.arms.length; a++) {
                const segs = this.arms[a].segments;
                for (let s = 0; s < segs.length; s++) {
                    const sn = segs[s];
                    const r = sn.radius + 8;
                    if (sn.x - r < minX) minX = sn.x - r;
                    if (sn.x + r > maxX) maxX = sn.x + r;
                    if (sn.y - r < minY) minY = sn.y - r;
                    if (sn.y + r > maxY) maxY = sn.y + r;
                }
            }

            for (let t = 0; t < this.tentacles.length; t++) {
                const segs = this.tentacles[t].segments;
                for (let s = 0; s < segs.length; s++) {
                    const sn = segs[s];
                    const r = sn.radius + 8;
                    if (sn.x - r < minX) minX = sn.x - r;
                    if (sn.x + r > maxX) maxX = sn.x + r;
                    if (sn.y - r < minY) minY = sn.y - r;
                    if (sn.y + r > maxY) maxY = sn.y + r;
                }
            }

            this._bbMinX = minX;
            this._bbMaxX = maxX;
            this._bbMinY = minY;
            this._bbMaxY = maxY;
        }

        _updateMantlePhysics(dt, d60) {
            const mLen = this.mantleNodes.length;
            if (mLen === 0) return;

            const damp = Math.pow(0.92, d60);
            const headOffset = 13.0 * this.scale;
            const normAngle = (typeof normalizeAngle === 'function')
                ? normalizeAngle
                : (a) => Math.atan2(Math.sin(a), Math.cos(a));
            const breath = (this._mantleBreath !== undefined) ? this._mantleBreath : 1.0;
            const brushDur = Math.max(0.01, this.mantleBrushDuration || 0.42);
            const brushP = (this.mantleBrushTimer > 0) ? Math.max(0, Math.min(1.0, this.mantleBrushTimer / brushDur)) : 0;
            const brushArc = (brushP > 0) ? (Math.sin(brushP * Math.PI) * (this._mantleBrushSide || 1) * 0.24) : 0;

            for (let i = 0; i < mLen; i++) {
                const mn = this.mantleNodes[i];
                const pIdx = (mn.portionIndex !== undefined) ? mn.portionIndex : i;
                mn.radius = (SQUID_MANTLE_RADII[pIdx] || 10.0) * this.scale * breath;
                mn.vx *= damp;
                mn.vy *= damp;
                mn.x += mn.vx * dt;
                mn.y += mn.vy * dt;

                const anchorX = (i === 0) ? this.x : this.mantleNodes[i - 1].x;
                const anchorY = (i === 0) ? this.y : this.mantleNodes[i - 1].y;
                const anchorAng = (i === 0) ? this.angle : this.mantleNodes[i - 1].angle;
                const targetDist = (i === 0) ? headOffset : this.mantleSegDist;

                const dx = mn.x - anchorX;
                const dy = mn.y - anchorY;
                let curBackAng = (dx * dx + dy * dy > 0.0001) ? Math.atan2(dy, dx) : (anchorAng + Math.PI);
                const idealBackAng = anchorAng + Math.PI + brushArc * ((i + 1) / mLen);
                const angDiff = normAngle(idealBackAng - curBackAng);

                // Firm conical mantle muscle stiffness (flexes under impact, returns smoothly)
                const stiff = (i === 0) ? 16.0 : 12.0;
                curBackAng += angDiff * Math.min(1.0, stiff * dt);

                const newX = anchorX + Math.cos(curBackAng) * targetDist;
                const newY = anchorY + Math.sin(curBackAng) * targetDist;
                mn.vx += (newX - mn.x) * 8.0;
                mn.vy += (newY - mn.y) * 8.0;
                mn.x = newX;
                mn.y = newY;
                mn.angle = normAngle(curBackAng + Math.PI);
            }
        }

        /**
         * Updates an arm (5 segments) or tentacle (7 segments) with Verlet/distance constraints,
         * independent locomotion thrusting (recovery flare -> power sweep -> streamline glide),
         * and dynamic asymmetric turning articulation.
         * Arms and tentacles explicitly do NOT collide with each other.
         */
        _updateLimbChain(limb, dt, d60, arenaBound, activeObstacles, preDamp = null) {
            const segs = limb.segments;
            const len = segs.length;
            if (len === 0) return;

            const damp = (preDamp !== null) ? preDamp : Math.pow((this.isBoosting && !this.isReorienting) ? 0.84 : 0.90, d60);
            const isLocomoting = Boolean(this.isPlayer || this.locomotionEnabled || this.isBoosting || this.isReorienting);
            const isBoostJetting = Boolean(this.isBoosting && !this.isReorienting);
            const sideSign = limb.mountAngle < -0.05 ? -1 : (limb.mountAngle > 0.05 ? 1 : 0);
            const normAngle = (typeof normalizeAngle === 'function') ? normalizeAngle : _sqFallbackNormAngle;

            let dynamicMountOff = 0;
            let dynamicCurlOff = 0;
            let waveAmp = 0;
            let wavePhase = 0;
            let pullMulti = 1.0;
            let grabOverride = false;
            let grabGoalX = 0;
            let grabGoalY = 0;
            let grabRootAng = this.angle + limb.mountAngle;

            const gs = this._grabState;
            if (!limb.isTentacle && gs && gs.active) {
                grabOverride = true;
                const slot = limb.slotIndex || 0;
                const base = this.getOralBasePosition();
                const goalX = gs.phase === 'CONSUMING' ? base.x : gs.targetX;
                const goalY = gs.phase === 'CONSUMING' ? base.y : gs.targetY;
                const rootBaseX = this.x + Math.cos(this.angle + limb.mountAngle) * limb.mountDist;
                const rootBaseY = this.y + Math.sin(this.angle + limb.mountAngle) * limb.mountDist;
                const toGoalAng = Math.atan2(goalY - rootBaseY, goalX - rootBaseX);
                const claspSign = sideSign !== 0 ? -sideSign : 0; // Left arms curl right (+), right arms curl left (-)
                if (gs.phase === 'PULLING') {
                    grabRootAng = toGoalAng + sideSign * 0.34;
                    dynamicCurlOff = claspSign * 0.24 - limb.curlBias * 0.6;
                    pullMulti = 3.6;
                } else {
                    grabRootAng = toGoalAng + sideSign * 0.52;
                    dynamicCurlOff = claspSign * 0.38 - limb.curlBias * 0.8;
                    pullMulti = 3.8;
                }
                const perpX = -Math.sin(toGoalAng);
                const perpY = Math.cos(toGoalAng);
                const claspSpread = (slot - 2) * (gs.phase === 'CONSUMING' ? 2.8 : 4.2) * this.scale;
                grabGoalX = goalX + perpX * claspSpread;
                grabGoalY = goalY + perpY * claspSpread;
            } else if (isLocomoting) {
                const slot = limb.slotIndex || 0;
                // Slight stagger so every arm and tentacle moves organically and independently
                const phaseOff = limb.isTentacle ? (0.03 + slot * 0.045) : (slot * 0.025);
                const u = (this.swimPulsePhase + phaseOff) % 1.0;
                const turn = this._turnEffort || 0; // -1 left, +1 right

                if (this.isReorienting) {
                    // 0.5s flip/reorientation paddling animation to swing mantle end toward cursor
                    const dur = Math.max(0.001, this.reorientDuration || 0.5);
                    const p = Math.max(0, Math.min(1.0, 1.0 - ((this.reorientTimer || 0) / dur)));
                    const dir = this._reorientDir || 1;
                    const arc = Math.sin(p * Math.PI);
                    if (sideSign !== 0) {
                        const sameSide = sideSign * dir;
                        if (sameSide < 0) {
                            // Outside appendages paddle vigorously to flip body 180°
                            const rowOsc = Math.sin(p * Math.PI * 2.5);
                            dynamicMountOff += sideSign * (0.55 * arc + 0.65 * rowOsc);
                            dynamicCurlOff += -sideSign * 0.26 * arc;
                            waveAmp = 0.26 * arc;
                            wavePhase = p * Math.PI * 5.0 + slot * 0.8;
                            pullMulti = 2.8;
                        } else {
                            // Inside appendages flare out as pivot rudder then streamline
                            dynamicMountOff += sideSign * 0.85 * arc;
                            dynamicCurlOff += sideSign * 0.22 * arc;
                            waveAmp = 0.12 * arc;
                            wavePhase = p * Math.PI * 3.0;
                            pullMulti = 2.6;
                        }
                    } else {
                        dynamicMountOff += dir * 0.65 * arc;
                        dynamicCurlOff += dir * 0.18 * arc;
                        waveAmp = 0.18 * arc;
                        wavePhase = p * Math.PI * 4.0;
                        pullMulti = 2.5;
                    }
                } else if (this.isBoosting) {
                    // Jet Propulsion Thrust System (active only while boosting):
                    // 1) Intake flare outward -> 2) Brisk inward jet-snap thrust -> 3) Streamlined high-speed glide
                    if (sideSign !== 0) {
                        const openAmp = limb.isTentacle ? 0.62 : 0.50;
                        const startOff = sideSign * openAmp;
                        const thrustOff = -limb.mountAngle * 0.85;
                        if (u < 0.20) {
                            // Intake / cocking: flare outward to scoop water as mantle expands
                            const p = u / 0.20;
                            const ease = Math.sin(p * Math.PI * 0.5);
                            dynamicMountOff += startOff * ease;
                            dynamicCurlOff += sideSign * 0.12 * ease;
                            waveAmp = 0.07;
                            wavePhase = p * Math.PI + slot * 0.4;
                            pullMulti = 2.2;
                        } else if (u < 0.54) {
                            // Jet thrust: snap appendages inward into the trailing jet plume with base-to-tip whip wave
                            const p = (u - 0.20) / 0.34;
                            const snap = 0.5 * (1.0 - Math.cos(p * Math.PI));
                            dynamicMountOff += startOff + (thrustOff - startOff) * snap;
                            dynamicCurlOff += sideSign * 0.12 * (1.0 - snap) - limb.curlBias * (1.35 * snap);
                            waveAmp = limb.isTentacle ? 0.24 : 0.16;
                            wavePhase = p * Math.PI * 2.2 + slot * 0.35;
                            pullMulti = 3.4;
                        } else {
                            // Streamlined glide: hold tucked behind squid on carried momentum, then relax cleanly for next intake
                            const p = (u - 0.54) / 0.46;
                            const relax = (p < 0.45) ? 1.0 : (0.5 * (1.0 + Math.cos(((p - 0.45) / 0.55) * Math.PI)));
                            dynamicMountOff += thrustOff * relax;
                            dynamicCurlOff += -limb.curlBias * (1.35 * relax);
                            waveAmp = limb.isTentacle ? 0.09 : 0.06;
                            wavePhase = u * Math.PI * 2.5 + slot * 0.6;
                            pullMulti = 2.1;
                        }
                    } else {
                        // Center arm (arm_2): high-energy jet-stream whip during thrust, sleek trail during glide
                        const inThrust = (u >= 0.20 && u < 0.54);
                        dynamicMountOff += Math.sin(u * Math.PI * 2.0) * (inThrust ? 0.18 : 0.06);
                        waveAmp = inThrust ? 0.28 : 0.08;
                        wavePhase = u * Math.PI * 4.5;
                        pullMulti = inThrust ? 3.0 : 1.9;
                    }

                    // Dynamic Independent Turning Steering while boosting
                    if (Math.abs(turn) > 0.02) {
                        if (sideSign !== 0) {
                            const sameSide = sideSign * turn; // >0: inside pivot rudder, <0: outside rowing paddle
                            if (sameSide > 0) {
                                dynamicMountOff += sideSign * 0.68 * sameSide;
                                dynamicCurlOff += sideSign * 0.18 * sameSide;
                                pullMulti = Math.max(pullMulti, 2.3);
                            } else {
                                const outMag = -sameSide;
                                const rowOsc = Math.sin(this.swimPulsePhase * Math.PI * 4.0 + slot * 1.15);
                                dynamicMountOff += sideSign * (0.30 + 0.48 * rowOsc) * outMag;
                                dynamicCurlOff += -sideSign * 0.12 * outMag;
                                waveAmp += 0.16 * outMag;
                                pullMulti = Math.max(pullMulti, 2.5);
                            }
                        } else {
                            dynamicMountOff += turn * 0.46;
                            dynamicCurlOff += turn * 0.10;
                            pullMulti = Math.max(pullMulti, 2.2);
                        }
                    }
                } else {
                    // Normal Smooth Locomotion Animation (calm rhythmic undulation & trailing sway)
                    const normPhaseOff = limb.isTentacle ? (0.06 + slot * 0.05) : (slot * 0.04);
                    const nPhase = ((this._normalSwimPhase || 0) + normPhaseOff) * Math.PI * 2.0;
                    if (sideSign !== 0) {
                        dynamicMountOff += sideSign * (0.06 + 0.28 * Math.sin(nPhase));
                        dynamicCurlOff += sideSign * 0.12 * Math.cos(nPhase);
                    } else {
                        dynamicMountOff += Math.sin(nPhase) * 0.14;
                    }
                    waveAmp = limb.isTentacle ? 0.28 : 0.20;
                    wavePhase = nPhase + slot * 0.55;
                    pullMulti = 1.95;

                    // Dynamic Independent Turning Steering during normal cruise
                    if (Math.abs(turn) > 0.02) {
                        if (sideSign !== 0) {
                            const sameSide = sideSign * turn;
                            if (sameSide > 0) {
                                dynamicMountOff += sideSign * 0.56 * sameSide;
                                dynamicCurlOff += sideSign * 0.14 * sameSide;
                                pullMulti = Math.max(pullMulti, 2.2);
                            } else {
                                const outMag = -sameSide;
                                const rowOsc = Math.sin(nPhase * 2.0 + slot * 1.15);
                                dynamicMountOff += sideSign * (0.24 + 0.36 * rowOsc) * outMag;
                                dynamicCurlOff += -sideSign * 0.10 * outMag;
                                waveAmp += 0.12 * outMag;
                                pullMulti = Math.max(pullMulti, 2.35);
                            }
                        } else {
                            dynamicMountOff += turn * 0.42;
                            dynamicCurlOff += turn * 0.09;
                            pullMulti = Math.max(pullMulti, 2.1);
                        }
                    }
                }
            }

            // Boost-to-eat continuity anticipation blend: sweeps trailing arms around as squid decelerates & reorients toward brushed prey
            const contBlend = (!limb.isTentacle && !grabOverride && (this.postBoostEatBlend || 0) > 0.001) ? this.postBoostEatBlend : 0;
            if (contBlend > 0) {
                const slot = limb.slotIndex || 0;
                const outerFactor = Math.abs(slot - 2) * 0.45;
                const bt = (this.mantleBrushTarget && !this.mantleBrushTarget.isDead) ? this.mantleBrushTarget : null;
                const aimWorldAng = bt
                    ? Math.atan2(((bt.spine && bt.spine[0]) ? bt.spine[0].y : bt.y) - this.y, ((bt.spine && bt.spine[0]) ? bt.spine[0].x : bt.x) - this.x)
                    : (this.angle + (this._mantleBrushSide || 1) * 0.85);
                const relAim = Math.max(-1.25, Math.min(1.25, normAngle(aimWorldAng - this.angle)));
                const contMountOff = relAim * 0.48 + sideSign * (0.28 + 0.16 * outerFactor);
                const contCurlOff = -limb.curlBias * 0.30 + sideSign * 0.12;
                const contWaveAmp = 0.085;
                const contWavePhase = (this._primePhase || 0) + slot * 0.95;

                dynamicMountOff += (contMountOff - dynamicMountOff) * contBlend;
                dynamicCurlOff += (contCurlOff - dynamicCurlOff) * contBlend;
                waveAmp += (contWaveAmp - waveAmp) * contBlend;
                wavePhase += normAngle(contWavePhase - wavePhase) * contBlend;
                pullMulti += (2.65 - pullMulti) * contBlend;
            }

            // Pre-grab PRIMED arm blend: flare arms toward nearby fauna, coil distal tips back with subtle tension sway
            const primeBlend = (!limb.isTentacle && !grabOverride && this.armPrimeBlend > 0.001) ? this.armPrimeBlend : 0;
            if (primeBlend > 0) {
                const slot = limb.slotIndex || 0;
                const outerFactor = Math.abs(slot - 2) * 0.5;
                const pt = this.primedTarget || this._primedTargetScratch;
                const aimWorldAng = pt ? Math.atan2(pt.y - this.y, pt.x - this.x) : this.angle;
                const relAim = Math.max(-1.05, Math.min(1.05, normAngle(aimWorldAng - this.angle)));
                const primeMountOff = relAim * 0.55 + sideSign * (0.30 + 0.18 * outerFactor);
                const primeCurlOff = -limb.curlBias * 0.35 + sideSign * 0.14;
                const primeWaveAmp = 0.075;
                const primeWavePhase = (this._primePhase || 0) + slot * 1.1;

                dynamicMountOff += (primeMountOff - dynamicMountOff) * primeBlend;
                dynamicCurlOff += (primeCurlOff - dynamicCurlOff) * primeBlend;
                waveAmp += (primeWaveAmp - waveAmp) * primeBlend;
                wavePhase += normAngle(primeWavePhase - wavePhase) * primeBlend;
                pullMulti += (2.75 - pullMulti) * primeBlend;
            }

            // Ink Jet Stream parting pose: flare arms & tentacles wide outward to open a central channel for the stream
            const inkPartBlend = (!grabOverride && !this.isBoosting && !this.isReorienting && (this.inkPrimeBlend || 0) > 0.001)
                ? this.inkPrimeBlend
                : 0;
            if (inkPartBlend > 0) {
                const slot = limb.slotIndex || 0;
                const isSpraying = (this.inkState === 'SPRAYING');
                let partMountOff, partCurlOff;
                if (limb.isTentacle) {
                    partMountOff = sideSign * 0.42;
                    partCurlOff = sideSign * 0.14 - limb.curlBias * 0.35;
                } else if (sideSign !== 0) {
                    const innerExtra = (slot === 1 || slot === 3) ? 0.68 : 0.52;
                    partMountOff = sideSign * innerExtra;
                    partCurlOff = sideSign * 0.22 - limb.curlBias * 0.45;
                } else {
                    // Center arm_2 parts aside so center siphon jet lane stays completely clear
                    partMountOff = 0.95;
                    partCurlOff = 0.24;
                }
                const partWaveAmp = isSpraying ? 0.085 : 0.035;
                const partWavePhase = ((this._inkRechargePhase || 0) * Math.PI * 16.0) + slot * 0.9;
                dynamicMountOff += (partMountOff - dynamicMountOff) * inkPartBlend;
                dynamicCurlOff += (partCurlOff - dynamicCurlOff) * inkPartBlend;
                waveAmp += (partWaveAmp - waveAmp) * inkPartBlend;
                wavePhase += normAngle(partWavePhase - wavePhase) * inkPartBlend;
                pullMulti += (3.25 - pullMulti) * inkPartBlend;
            }

            const mountWorldAng = grabOverride ? grabRootAng : (this.angle + limb.mountAngle + dynamicMountOff);
            const rootX = this.x + Math.cos(mountWorldAng) * limb.mountDist;
            const rootY = this.y + Math.sin(mountWorldAng) * limb.mountDist;

            let prevX = rootX;
            let prevY = rootY;
            let prevAng = mountWorldAng;

            for (let s = 0; s < len; s++) {
                const seg = segs[s];
                seg.vx *= damp;
                seg.vy *= damp;
                if (isLocomoting || grabOverride || primeBlend > 0) {
                    const velFollow = isBoostJetting ? 0.94 : 0.72;
                    seg.x += this.vx * dt * velFollow;
                    seg.y += this.vy * dt * velFollow;
                }

                // Blend natural forward posture from squid's head frame with local chain angle
                // so arms & tentacles stay fanned naturally while flexing physically under motion.
                const baseCurl = limb.isTentacle
                    ? (s < 5 ? limb.curlBias : -limb.curlBias * 1.25)
                    : limb.curlBias;
                const primeTipCoil = (primeBlend > 0)
                    ? ((s >= 2) ? (-sideSign * 0.24 + (sideSign === 0 ? 0.18 : 0)) * primeBlend : (sideSign * 0.10 * primeBlend))
                    : 0;
                const curl = baseCurl + dynamicCurlOff + primeTipCoil;
                const waveAng = waveAmp > 0 ? (Math.sin(wavePhase - s * 0.68) * waveAmp * ((s + 1) / len)) : 0;
                const frameAng = mountWorldAng + (s + 1) * curl + waveAng;
                const guideBlend = grabOverride ? 0.78 : (isBoostJetting ? 0.92 : (inkPartBlend > 0 ? (0.68 + 0.20 * inkPartBlend) : (primeBlend > 0 ? (0.68 + 0.14 * primeBlend) : (isLocomoting ? 0.68 : 0.35))));
                const guidedAng = prevAng + normAngle(frameAng - prevAng) * guideBlend + curl * 0.65;
                const pullStrength = (limb.isTentacle ? 4.4 : 6.2) * pullMulti;
                let idealX = prevX + Math.cos(guidedAng) * seg.segLen;
                let idealY = prevY + Math.sin(guidedAng) * seg.segLen;

                if (grabOverride && s >= 1) {
                    const latchFrac = (s + 1) / len;
                    idealX += (grabGoalX - idealX) * (0.45 * latchFrac);
                    idealY += (grabGoalY - idealY) * (0.45 * latchFrac);
                }

                seg.vx += (idealX - seg.x) * pullStrength * dt * 60 * 0.08;
                seg.vy += (idealY - seg.y) * pullStrength * dt * 60 * 0.08;

                seg.x += seg.vx * dt;
                seg.y += seg.vy * dt;

                if (isBoostJetting || inkPartBlend > 0.05) {
                    // Responsive base-to-tip kinematic assist so jet propulsion & ink parting respond snappily while keeping tip lag
                    const tipTaper = 1.0 - (s / len) * 0.25;
                    const assistStrength = isBoostJetting
                        ? (limb.isTentacle ? 0.38 : 0.46)
                        : (0.42 * inkPartBlend);
                    const jetAssist = assistStrength * tipTaper * Math.min(1.5, d60);
                    seg.x += (idealX - seg.x) * Math.min(0.75, jetAssist);
                    seg.y += (idealY - seg.y) * Math.min(0.75, jetAssist);
                }

                // Obstacle deflection for limb segments (uses pre-queried per-squid candidates; never limb-to-limb!)
                if (activeObstacles && activeObstacles.length > 0) {
                    const cand = activeObstacles;
                    for (let o = 0; o < cand.length; o++) {
                        const obs = cand[o];
                        if (obs && typeof obs.resolveCircleCollision === 'function') {
                            const col = obs.resolveCircleCollision(seg.x, seg.y, seg.radius);
                            if (col) {
                                seg.x += col.nx * col.overlap;
                                seg.y += col.ny * col.overlap;
                            }
                        }
                    }
                }

                // Distance constraint back to previous segment / oral root
                const dx = seg.x - prevX;
                const dy = seg.y - prevY;
                const d = Math.sqrt(dx * dx + dy * dy);
                if (d > 0.0001) {
                    const invD = 1.0 / d;
                    const corrX = prevX + dx * invD * seg.segLen;
                    const corrY = prevY + dy * invD * seg.segLen;
                    const blend = 0.88;
                    seg.x += (corrX - seg.x) * blend;
                    seg.y += (corrY - seg.y) * blend;
                    seg.angle = normAngle(Math.atan2(seg.y - prevY, seg.x - prevX));
                } else {
                    seg.x = prevX + Math.cos(prevAng) * seg.segLen;
                    seg.y = prevY + Math.sin(prevAng) * seg.segLen;
                    seg.angle = prevAng;
                }

                // Arena wall clamp
                if (seg.x < 20) seg.x = 20;
                else if (seg.x > arenaBound - 20) seg.x = arenaBound - 20;
                if (seg.y < 20) seg.y = 20;
                else if (seg.y > arenaBound - 20) seg.y = arenaBound - 20;

                prevX = seg.x;
                prevY = seg.y;
                prevAng = seg.angle;
            }
        }

        update(dt, time, arenaBound, activeObstacles) {
            if (this.isDead) return;
            const stepDt = (dt > 0 && dt < 0.1) ? dt : 0.016;
            const d60 = stepDt * 60;
            const simTime = (time !== undefined) ? time : ((typeof envWaterShaderTime !== 'undefined') ? envWaterShaderTime : 0);
            const maxBoundX = (arenaBound !== undefined) ? arenaBound : ((typeof ARENA_WIDTH !== 'undefined') ? ARENA_WIDTH : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400));
            const maxBoundY = (arenaBound !== undefined) ? arenaBound : ((typeof ARENA_HEIGHT !== 'undefined') ? ARENA_HEIGHT : ((typeof ARENA_SIZE !== 'undefined') ? ARENA_SIZE : 3400));
            const obsList = (activeObstacles !== undefined) ? activeObstacles : ((typeof obstacles !== 'undefined') ? obstacles : null);
            const normAngle = (typeof normalizeAngle === 'function')
                ? normalizeAngle
                : (a) => Math.atan2(Math.sin(a), Math.cos(a));

            if (this.frightIntensity > 0) {
                this.frightIntensity = Math.max(0, this.frightIntensity - stepDt * 0.5);
            }
            if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - stepDt);
            if (this.hitGraceTimer > 0) this.hitGraceTimer = Math.max(0, this.hitGraceTimer - stepDt);
            if (this.protectionTimer > 0) this.protectionTimer = Math.max(0, this.protectionTimer - stepDt);
            if (this.bumpMemoryTimer > 0) {
                this.bumpMemoryTimer = Math.max(0, this.bumpMemoryTimer - stepDt);
                if (this.bumpMemoryTimer <= 0) this.lastBumpedEntity = null;
            }
            if (this.disorientTimer > 0) {
                this.disorientTimer = Math.max(0, this.disorientTimer - stepDt);
                this.dazeEffectFadeTimer = 1.0;
            } else if (this.dazeEffectFadeTimer > 0) {
                this.dazeEffectFadeTimer = Math.max(0, this.dazeEffectFadeTimer - stepDt);
            }
            if (this.lmbDashBufferTimer > 0) this.lmbDashBufferTimer = Math.max(0, this.lmbDashBufferTimer - stepDt);
            if (this.rmbDashBufferTimer > 0) this.rmbDashBufferTimer = Math.max(0, this.rmbDashBufferTimer - stepDt);
            if (this.dashSettleTimer > 0) this.dashSettleTimer = Math.max(0, this.dashSettleTimer - stepDt);
            if (this.tankFade === undefined) this.tankFade = 1.0;
            if (this.boostIdleTimer === undefined) this.boostIdleTimer = 0;
            if (this.boostLockoutTimer === undefined) this.boostLockoutTimer = 0;
            if (typeof this.boostResumeRatio !== 'number') this.boostResumeRatio = 0.35;
            if (this.isBoostLocked === undefined) this.isBoostLocked = false;
            if (typeof this.maxFuel !== 'number' || typeof this.fuel !== 'number') {
                this._syncFuelCapacity();
            }

            const isCountdownFrozen = (typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer > 0 && typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL');
            const infDash = Boolean(this.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes);
            const dazedRegenMulti = (this.disorientTimer > 0)
                ? ((typeof dazedDashRegenPenaltyMulti !== 'undefined') ? dazedDashRegenPenaltyMulti : 0.50)
                : 1.0;
            const resumeFuelThreshold = this.maxFuel * this.boostResumeRatio;

            if (infDash || this.fuel >= resumeFuelThreshold - 1e-6) {
                this.isBoostLocked = false;
                this.boostLockoutTimer = 0;
            } else if (!this._mantleBoostActive) {
                this.isBoostLocked = true;
            }

            if (this.hasAI && !this.isPlayer && !this.isDead) {
                if (this.aiBoostTimer > 0) {
                    this.aiBoostTimer = Math.max(0, this.aiBoostTimer - stepDt);
                    if (this.aiBoostTimer <= 0) this.wantsBoost = false;
                }
                if (typeof AISquid !== 'undefined' && typeof AISquid.update === 'function') {
                    AISquid.update(this, stepDt, maxBoundX, obsList);
                }
            }

            const _sqInp = (this.isPlayer && typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null;
            const _sqAdvMode = Boolean(this.isPlayer && _sqInp && typeof MovementSystem !== 'undefined' && MovementSystem && MovementSystem.isAdvancedControlMode());

            let cursorAngle = (this.hasAI && !this.isPlayer && typeof this.aiMoveAngle === 'number') ? this.aiMoveAngle : this.targetAngle;
            if (_sqAdvMode) {
                const _sqHasMouseHist = Boolean(_sqInp && _sqInp.mouseX !== null);
                const _sqMouseAimOk = _sqHasMouseHist
                    ? Boolean(_sqInp.activeDevice === 'kbm' && typeof InputManager !== 'undefined' && InputManager && typeof InputManager.isMouseAimActive === 'function' && InputManager.isMouseAimActive())
                    : Boolean(!(_sqInp.activeDevice === 'gamepad' && _sqInp.connected));
                if ((_sqInp.aimMag || 0) > 0.001) {
                    cursorAngle = _sqInp.aimAngle;
                } else if (_sqMouseAimOk && typeof mouse !== 'undefined' && typeof camera !== 'undefined') {
                    const worldMouseX = mouse.x + camera.x;
                    const worldMouseY = mouse.y + camera.y;
                    cursorAngle = Math.atan2(worldMouseY - this.y, worldMouseX - this.x);
                } else if ((_sqInp.moveMag || 0) > 0.001) {
                    cursorAngle = _sqInp.moveAngle;
                } else {
                    cursorAngle = this.angle;
                }
            } else if (this.isPlayer && typeof mouse !== 'undefined' && typeof camera !== 'undefined') {
                const worldMouseX = mouse.x + camera.x;
                const worldMouseY = mouse.y + camera.y;
                cursorAngle = Math.atan2(worldMouseY - this.y, worldMouseX - this.x);
            }

            // Player LT / LMB hold boost & RT / RMB shoot ink + AI boost + 0.5s mantle-first reorientation
            const holdingLmb = _sqAdvMode
                ? Boolean((typeof isInputDashing !== 'undefined' && isInputDashing) || _sqInp.dashPressed)
                : Boolean(this.isPlayer && typeof isInputDashing !== 'undefined' && isInputDashing);
            const holdingRmb = Boolean(!isCountdownFrozen && (
                (_sqAdvMode && (_sqInp.primaryPressed || _sqInp.secondaryPressed)) ||
                (this.isPlayer && typeof isInputRetracting !== 'undefined' && isInputRetracting) ||
                this.wantsInk
            ));
            const aiWantsBoost = Boolean(!this.isPlayer && this.hasAI && (this.wantsBoost || (this.aiBoostTimer || 0) > 0));
            const wantsBoost = Boolean(
                !isCountdownFrozen &&
                !this.isDead &&
                this.disorientTimer <= 0 &&
                !this.isBoostLocked &&
                (infDash || this.fuel > 0) &&
                ((this.isPlayer && holdingLmb && this.rmbDashBufferTimer <= 0) || aiWantsBoost)
            );

            if (wantsBoost) {
                this.isBoosting = true;
                this.isDashing = false;
                this._flippedForDash = true;
                this._postBoostWasActive = true;
                this._postBoostReorientTimer = 0.55;
                if (this.inkState !== 'IDLE') {
                    this.inkState = 'IDLE';
                    this.inkPrimeTimer = 0;
                    this.inkEmitAccum = 0;
                    this.isShootingInk = false;
                }
                if (!this._mantleBoostActive) {
                    this._mantleBoostActive = true;
                    this.isReorienting = true;
                    this.reorientDuration = 0.5;
                    this.reorientTimer = 0.5;
                    this._reorientStartAngle = this.angle;
                    const goalHeadAngle = normAngle(cursorAngle + Math.PI);
                    const rawDelta = normAngle(goalHeadAngle - this.angle);
                    if (Math.abs(rawDelta) > Math.PI - 0.25) {
                        this._reorientDir = (Math.abs(this._turnEffort || 0) > 0.05) ? (this._turnEffort > 0 ? 1 : -1) : 1;
                    } else {
                        this._reorientDir = (rawDelta >= 0) ? 1 : -1;
                    }
                }
                this.targetAngle = normAngle(cursorAngle + Math.PI);

                let boostDt = stepDt;
                if (this.isReorienting) {
                    const prevReorient = Math.max(0, this.reorientTimer || 0);
                    this.reorientTimer = Math.max(0, prevReorient - stepDt);
                    if (this.reorientTimer <= 1e-9) {
                        this.isReorienting = false;
                        this.reorientTimer = 0;
                        this.swimPulsePhase = 0.05; // Enter wake boost paddling cleanly with recovery flare
                        boostDt = Math.max(0, stepDt - prevReorient);
                        if (boostDt < 1e-9) boostDt = 0;
                    } else {
                        boostDt = 0;
                    }
                }

                if (!infDash) {
                    // Only deplete fuel once the 0.5s turning animation finishes and actual boosting starts
                    if (!this.isReorienting && boostDt > 0) {
                        const drainRate = (typeof this.boostDrainRate === 'number') ? this.boostDrainRate : ((typeof roboBoostDrainRate !== 'undefined') ? roboBoostDrainRate : 35);
                        this.fuel = Math.max(0, this.fuel - drainRate * boostDt);
                        this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;
                        if (this.fuel <= 0) {
                            this.fuel = 0;
                            this.isBoostLocked = true;
                            const baseRech = (typeof this.boostRechargeRate === 'number') ? this.boostRechargeRate : ((typeof roboBoostRechargeRate !== 'undefined') ? roboBoostRechargeRate : 19.6);
                            const regen = Math.max(0.1, baseRech * this.chargeRegenMulti * dazedRegenMulti);
                            this.boostLockoutTimer = resumeFuelThreshold / regen;
                            this.isBoosting = false;
                            this.isReorienting = false;
                            this._mantleBoostActive = false;
                            this.reorientTimer = 0;
                        }
                    }
                } else {
                    this.fuel = this.maxFuel;
                    this.chargeMeter = this.maxCharges;
                }
            } else {
                this.isBoosting = false;
                this.isDashing = false;
                this.isReorienting = false;
                this._mantleBoostActive = false;
                this.reorientTimer = 0;
                if (this._postBoostReorientTimer > 0) {
                    this._postBoostReorientTimer = Math.max(0, this._postBoostReorientTimer - stepDt);
                }
                if (!this._flippedForDash && this._postBoostReorientTimer <= 0) {
                    this._postBoostWasActive = false;
                }
                if (this.isPlayer) {
                    this.targetAngle = cursorAngle;
                }
                if (infDash) {
                    this.fuel = this.maxFuel;
                    this.chargeMeter = this.maxCharges;
                    this.isBoostLocked = false;
                    this.boostLockoutTimer = 0;
                } else {
                    const baseRech = (typeof this.boostRechargeRate === 'number') ? this.boostRechargeRate : ((typeof roboBoostRechargeRate !== 'undefined') ? roboBoostRechargeRate : 19.6);
                    const regen = baseRech * this.chargeRegenMulti * dazedRegenMulti;
                    if (this.fuel < this.maxFuel) {
                        this.fuel = Math.min(this.maxFuel, this.fuel + stepDt * regen);
                        this.chargeMeter = (this.fuel / this.maxFuel) * this.maxCharges;
                    }
                    if (this.fuel >= resumeFuelThreshold - 1e-6) {
                        this.isBoostLocked = false;
                        this.boostLockoutTimer = 0;
                    } else {
                        this.isBoostLocked = true;
                        this.boostLockoutTimer = (resumeFuelThreshold - this.fuel) / Math.max(0.1, regen);
                    }
                }
            }

            // Squid energy bar fade: stay visible while boosting/reorienting/locked/holding LMB/recharging; fade after 1.0s at 100% with no LMB
            const isFuelFull = (this.fuel >= this.maxFuel - 0.05);
            if (this.isBoosting || this.isReorienting || this.isBoostLocked || holdingLmb || !isFuelFull) {
                this.boostIdleTimer = 0;
                this.tankFade = Math.min(1.0, this.tankFade + stepDt / 0.75);
            } else {
                this.boostIdleTimer += stepDt;
                if (this.boostIdleTimer > 1.0) {
                    const activeFadeDt = Math.min(stepDt, this.boostIdleTimer - 1.0);
                    this.tankFade = Math.max(0.0, this.tankFade - activeFadeDt / 1.0);
                }
            }

            if (this.isPlayer || this.locomotionEnabled) {
                // Steering / 0.5s flip rotation
                const dazedTurnMulti = (this.disorientTimer > 0)
                    ? ((typeof dazedTurnPenaltyMulti !== 'undefined') ? dazedTurnPenaltyMulti : 0.50)
                    : 1.0;
                const prevAng = this.angle;

                if (this.isReorienting) {
                    const dur = Math.max(0.001, this.reorientDuration || 0.5);
                    const progress = Math.max(0, Math.min(1.0, 1.0 - (this.reorientTimer / dur)));
                    const ease = progress * progress * (3.0 - 2.0 * progress);
                    const goalHeadAngle = normAngle(cursorAngle + Math.PI);
                    let totalTurn = normAngle(goalHeadAngle - this._reorientStartAngle);
                    if (Math.abs(totalTurn) > Math.PI - 0.25 && totalTurn * (this._reorientDir || 1) < 0) {
                        totalTurn = (this._reorientDir || 1) * (Math.PI * 2 - Math.abs(totalTurn));
                    }
                    this.angle = normAngle(this._reorientStartAngle + totalTurn * ease);
                    this.angularVel = (stepDt > 0.0001) ? (normAngle(this.angle - prevAng) / stepDt) : 0;
                    const flipEffort = (this._reorientDir || 1) * Math.sin(progress * Math.PI);
                    this._turnEffort += (flipEffort - this._turnEffort) * Math.min(1.0, 14.0 * stepDt);
                } else {
                    if (Math.abs(normAngle(this.angle - cursorAngle)) <= 0.35) {
                        this._flippedForDash = false;
                    }
                    const turnDiff = normAngle(this.targetAngle - this.angle);
                    const turnSpeed = ((typeof advTurnSpeedNormal !== 'undefined') ? advTurnSpeedNormal : 6.0) * 0.92 * dazedTurnMulti * this.getTentacleTurnMultiplier();
                    const turnAlpha = 1.0 - Math.exp(-turnSpeed * stepDt);
                    this.angle = normAngle(this.angle + turnDiff * turnAlpha);
                    this.angularVel = (stepDt > 0.0001) ? (normAngle(this.angle - prevAng) / stepDt) : 0;

                    const rawTurnEffort = Math.max(-1.0, Math.min(1.0, turnDiff / 0.85));
                    this._turnEffort += (rawTurnEffort - this._turnEffort) * Math.min(1.0, 10.0 * stepDt);
                }

                // Update Ink Jet Stream state before locomotion profile so PRIMING/SPRAYING halts swim thrust immediately
                this.updateInkAndHideState(stepDt, holdingRmb);
                const isInkChanneling = (this.inkState === 'PRIMING' || this.inkState === 'SPRAYING');

                const prof = this._computeLocomotionProfile();
                const dazedMoveMulti = (this.disorientTimer > 0)
                    ? ((typeof dazedMovementPenaltyMulti !== 'undefined') ? dazedMovementPenaltyMulti : 0.50)
                    : 1.0;

                // Advance animation phases: wake boost paddling ONLY while boosting; normal locomotion uses subtle wake cycle
                let dF = 0;
                let dNormF = 0;
                if (this.isBoosting && !this.isReorienting) {
                    const oldPhase = this.swimPulsePhase;
                    const rawNew = oldPhase + prof.pulseFreq * stepDt;
                    if (rawNew < 1.0) {
                        dF = _squidStrokeCumul(rawNew) - _squidStrokeCumul(oldPhase);
                        this.swimPulsePhase = rawNew;
                    } else {
                        const wraps = Math.floor(rawNew);
                        const rem = rawNew - wraps;
                        dF = (1.0 - _squidStrokeCumul(oldPhase)) + Math.max(0, wraps - 1) + _squidStrokeCumul(rem);
                        this.swimPulsePhase = rem;
                    }

                    // Mantle breathing/jet contraction synced to jet propulsion stroke phase
                    if (this.swimPulsePhase < 0.20) {
                        this._mantleBreath = 1.0 + 0.065 * Math.sin((this.swimPulsePhase / 0.20) * Math.PI);
                        this._strokeIntensity = 0;
                    } else if (this.swimPulsePhase < 0.54) {
                        const sp = (this.swimPulsePhase - 0.20) / 0.34;
                        this._mantleBreath = 1.0 - 0.11 * Math.sin(sp * Math.PI);
                        this._strokeIntensity = Math.sin(sp * Math.PI);
                    } else {
                        this._mantleBreath = 1.0;
                        this._strokeIntensity = 0;
                    }
                } else if (isInkChanneling) {
                    // During 0.4s ink priming & spraying: brace mantle without generating swim thrust
                    this._mantleBreath = (this.inkState === 'PRIMING')
                        ? (1.0 + 0.045 * (this.inkPrimeBlend || 0))
                        : (1.0 - 0.03 * Math.sin((this._inkRechargePhase || 0) * Math.PI * 4.0));
                    this._strokeIntensity = 0;
                } else {
                    const oldNPhase = this._normalSwimPhase || 0;
                    const rawNNew = oldNPhase + prof.normalAnimFreq * stepDt;
                    if (rawNNew < 1.0) {
                        dNormF = _squidNormalWakeCumul(rawNNew) - _squidNormalWakeCumul(oldNPhase);
                        this._normalSwimPhase = rawNNew;
                    } else {
                        const wraps = Math.floor(rawNNew);
                        const rem = rawNNew - wraps;
                        dNormF = (1.0 - _squidNormalWakeCumul(oldNPhase)) + Math.max(0, wraps - 1) + _squidNormalWakeCumul(rem);
                        this._normalSwimPhase = rem;
                    }
                    this._mantleBreath = 1.0 + 0.025 * Math.sin(this._normalSwimPhase * Math.PI * 2.0);
                    this._strokeIntensity = 0;
                }

                if (isCountdownFrozen) {
                    this.vx = 0;
                    this.vy = 0;
                    this.isDashing = false;
                    this.isBoosting = false;
                    this.isReorienting = false;
                    this._mantleBoostActive = false;
                } else if (this.isReorienting) {
                    // During 0.5s reorientation: pivot smoothly toward cursor, then ramp into mantle-first boost
                    const dur = Math.max(0.001, this.reorientDuration || 0.5);
                    const p = Math.max(0, Math.min(1.0, 1.0 - (this.reorientTimer / dur)));
                    if (p < 0.5) {
                        const pivotAccel = prof.targetAvgSpeed * 0.45 * prof.dragRate * dazedMoveMulti;
                        this.vx += Math.cos(cursorAngle) * pivotAccel * stepDt;
                        this.vy += Math.sin(cursorAngle) * pivotAccel * stepDt;
                    } else {
                        const ramp = (p - 0.5) / 0.5;
                        const spdTarget = prof.targetAvgSpeed + (prof.boostAvgSpeed - prof.targetAvgSpeed) * ramp;
                        const rampAccel = spdTarget * prof.dragRate * dazedMoveMulti;
                        const moveAng = this.angle + Math.PI;
                        this.vx += Math.cos(moveAng) * rampAccel * stepDt;
                        this.vy += Math.sin(moveAng) * rampAccel * stepDt;
                    }
                } else if (this.isBoosting) {
                    // Mantle-first jet-propulsion wake boost (carries momentum smoothly up to 2.5x base speed)
                    const moveAng = this.angle + Math.PI;
                    const cosM = Math.cos(moveAng);
                    const sinM = Math.sin(moveAng);
                    const slowAccel = prof.slowCruiseSpeed * prof.boostDragRate * dazedMoveMulti;
                    this.vx += cosM * slowAccel * stepDt;
                    this.vy += sinM * slowAccel * stepDt;

                    if (dF > 0) {
                        const pulseVel = prof.pulseDeltaV * dazedMoveMulti * dF;
                        this.vx += cosM * pulseVel;
                        this.vy += sinM * pulseVel;
                    }
                } else if (isInkChanneling) {
                    // Priming / spraying ink stops swim thrust generation so existing velocity damps naturally
                } else if (this.isHiding) {
                    // Locked in place while hiding: brief digging wriggle during burrow, completely stationary once settled
                    this.vx = 0;
                    this.vy = 0;
                    this.angularVel = 0;
                    if (typeof this.hideAnchorX === 'number' && typeof this.hideAnchorY === 'number') {
                        this.x = this.hideAnchorX;
                        this.y = this.hideAnchorY;
                    }
                    if (!this.isHideSettled) {
                        const digP = (this.hideDigTimer || 0) / Math.max(0.05, this.hideDigDuration || 0.55);
                        const digWiggle = Math.sin(digP * Math.PI * 6.0) * (1.0 - digP) * 0.24;
                        this.angle = normAngle((typeof this.targetAngle === 'number' ? this.targetAngle : this.angle) + digWiggle);
                    }
                } else if (_sqAdvMode) {
                    // Advanced Mode squid locomotion: on-demand drift; Left Stick only steers forward classically (no strafe)
                    if ((_sqInp.moveMag || 0) > 0.001) {
                        const mvMag = Math.max(0, Math.min(1, _sqInp.moveMag));
                        const hasSqAim = Boolean((_sqInp.aimMag || 0) > 0.001);
                        const dirX = hasSqAim ? _sqInp.moveX : Math.cos(this.angle);
                        const dirY = hasSqAim ? _sqInp.moveY : Math.sin(this.angle);
                        const alignMulti = hasSqAim
                            ? MovementSystem.getSwimSpeedMultiplier(MovementSystem.computeAlignmentDot(_sqInp.moveX, _sqInp.moveY, this.angle))
                            : 1.0;
                        const normalSlowAccel = prof.normalSlowCruiseSpeed * prof.dragRate * dazedMoveMulti * mvMag * alignMulti;
                        this.vx += dirX * normalSlowAccel * stepDt;
                        this.vy += dirY * normalSlowAccel * stepDt;
                        if (dNormF > 0) {
                            const normPulseVel = prof.normalPulseDeltaV * dazedMoveMulti * dNormF * mvMag * alignMulti;
                            this.vx += dirX * normPulseVel;
                            this.vy += dirY * normPulseVel;
                        }
                    }
                    // When moveMag == 0, apply zero swim thrust so water drag brings the squid smoothly to idle drift
                } else {
                    // Normal squid locomotion: very subtle rhythmic wakes, same 0.70x whale average speed
                    const cosA = Math.cos(this.angle);
                    const sinA = Math.sin(this.angle);
                    const normalSlowAccel = prof.normalSlowCruiseSpeed * prof.dragRate * dazedMoveMulti;
                    this.vx += cosA * normalSlowAccel * stepDt;
                    this.vy += sinA * normalSlowAccel * stepDt;

                    if (dNormF > 0) {
                        const normPulseVel = prof.normalPulseDeltaV * dazedMoveMulti * dNormF;
                        this.vx += cosA * normPulseVel;
                        this.vy += sinA * normPulseVel;
                    }
                }

                // Water drag calibrated for smooth glide carryover during boost & subtle normal wakes
                const activeDragRate = (this.isBoosting && !this.isReorienting) ? prof.boostDragRate : prof.dragRate;
                const linDamp = Math.exp(-activeDragRate * stepDt);
                this.vx *= linDamp;
                this.vy *= linDamp;

                // Speed cap parity (no speed limit while actively boosting)
                if (!(this.isBoosting && !this.isReorienting)) {
                    const baseSpeedCap = ((typeof advSpeedCap !== 'undefined') ? advSpeedCap : 680) * this.speedMulti * prof.gSpeed * dazedMoveMulti * this.getArmMobilityMultiplier();
                    const postSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                    if (postSpd > baseSpeedCap) {
                        const invS = baseSpeedCap / postSpd;
                        this.vx *= invS;
                        this.vy *= invS;
                    }
                }

                // Violent-turn seabed silt disturbance (parity with whale sharp-turn silt FX)
                const prevSiltAngle = (this.lastAngle !== undefined) ? this.lastAngle : this.angle;
                const turnAngleDelta = Math.abs(normAngle(this.angle - prevSiltAngle));
                if (
                    typeof siltDisturbanceEnabled !== 'undefined' && siltDisturbanceEnabled &&
                    (typeof siltTriggerSharpTurn === 'undefined' || siltTriggerSharpTurn) &&
                    typeof spawnSiltBurst === 'function' &&
                    stepDt > 0.0001 && !this.isDead
                ) {
                    const angularSpeed = turnAngleDelta / stepDt;
                    const curSpeed = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                    const turnThresh = (typeof siltTurnThreshold !== 'undefined') ? siltTurnThreshold : 3.6;
                    if (angularSpeed >= turnThresh && (curSpeed > 45 * this.scale || this.isReorienting)) {
                        this.siltTurnAccum = (this.siltTurnAccum || 0) + stepDt;
                        if (this.siltTurnAccum >= 0.08) {
                            this.siltTurnAccum = 0;
                            const turnSign = Math.sign(normAngle(this.angle - prevSiltAngle)) || 1;
                            const skidAngle = this.angle + Math.PI + turnSign * 0.6;
                            const emitNode = (this.mantleNodes && this.mantleNodes.length > 0)
                                ? this.mantleNodes[this.mantleNodes.length - 1]
                                : this;
                            const baseAmt = (typeof siltAmount !== 'undefined') ? siltAmount : 10;
                            const count = Math.max(2, Math.floor(baseAmt * 0.35));
                            const isBoostTurn = Boolean(this.isBoosting || this.isReorienting);
                            spawnSiltBurst(emitNode.x, emitNode.y, count, skidAngle, 0.75, 0.75, isBoostTurn, this.vx, this.vy);
                        }
                    } else {
                        this.siltTurnAccum = 0;
                    }
                }
                this.lastAngle = this.angle;

                // Appendage-flap silt & bubble FX while boosting (thrust stroke only; replaces old siphon jet bubbles)
                if (this.isBoosting && !this.isReorienting && this._strokeIntensity > 0.25 && !this.isDead) {
                    const flapInterval = 0.055;
                    this._flapFxAccum = (this._flapFxAccum || 0) + stepDt;
                    if (this._flapFxAccum >= flapInterval) {
                        this._flapFxAccum -= flapInterval;
                        const backAng = this.angle; // moving mantle-first (angle + PI), so flap wash kicks backward along angle
                        const cosBack = Math.cos(backAng);
                        const sinBack = Math.sin(backAng);
                        const cosPerp = -sinBack;
                        const sinPerp = cosBack;
                        const canSilt = (typeof siltDisturbanceEnabled !== 'undefined' && siltDisturbanceEnabled && typeof spawnSiltBurst === 'function');
                        const canBubble = (
                            (typeof dashBubblesEnabled === 'undefined' || dashBubblesEnabled) &&
                            typeof bubbleParticles !== 'undefined' && Array.isArray(bubbleParticles) &&
                            (typeof getPooledBubbleParticle === 'function' || typeof BubbleParticle === 'function')
                        );
                        if (canSilt || canBubble) {
                            const rise = (typeof clashBubbleRiseSpeed !== 'undefined') ? -clashBubbleRiseSpeed * 0.60 : -20;
                            const baseAmt = (typeof siltAmount !== 'undefined') ? siltAmount : 10;
                            const flapSiltCount = Math.max(1, Math.min(3, Math.floor(baseAmt * 0.22)));
                            const cursor = this._flapLimbCursor = ((this._flapLimbCursor || 0) + 1) & 255;
                            const pick = cursor % 3;

                            let lx = 0, ly = 0, hasL = false;
                            let rx = 0, ry = 0, hasR = false;
                            const arms = this.arms;
                            const tents = this.tentacles;

                            for (let side = 0; side < 2; side++) {
                                const wantLeft = (side === 0);
                                let chosen = null;
                                if (pick === 0 && tents && tents.length >= 2) {
                                    const t = wantLeft ? tents[0] : tents[1];
                                    if (t && t.segments && t.segments.length >= 2) chosen = t;
                                }
                                if (!chosen && arms && arms.length >= 5) {
                                    const aIdx = wantLeft ? ((pick % 2 === 0) ? 0 : 1) : ((pick % 2 === 0) ? 4 : 3);
                                    const a = arms[aIdx];
                                    if (a && a.segments && a.segments.length >= 2) chosen = a;
                                }
                                if (!chosen && tents && tents.length >= 2) {
                                    const t = wantLeft ? tents[0] : tents[1];
                                    if (t && t.segments && t.segments.length >= 2) chosen = t;
                                }
                                if (!chosen && arms && arms.length > 0) {
                                    for (let ai = 0; ai < arms.length; ai++) {
                                        const a = arms[ai];
                                        if (!a || !a.segments || a.segments.length < 2) continue;
                                        const segEnd = a.segments[a.segments.length - 1];
                                        const relPerp = (segEnd.x - this.x) * cosPerp + (segEnd.y - this.y) * sinPerp;
                                        if (wantLeft ? relPerp <= 0 : relPerp >= 0) { chosen = a; break; }
                                    }
                                }
                                if (chosen) {
                                    const segs = chosen.segments;
                                    const tip = segs[Math.max(1, segs.length - 2)];
                                    if (wantLeft) { lx = tip.x; ly = tip.y; hasL = true; }
                                    else { rx = tip.x; ry = tip.y; hasR = true; }
                                }
                            }

                            if (hasL) {
                                if (canSilt) spawnSiltBurst(lx, ly, flapSiltCount, backAng - 0.25, 0.70, 0.65, true, this.vx, this.vy);
                                if (canBubble) {
                                    const spd = 75 + Math.random() * 50;
                                    const vxB = cosBack * spd - cosPerp * (14 + Math.random() * 14);
                                    const vyB = rise + sinBack * spd * 0.5 - sinPerp * (14 + Math.random() * 14);
                                    bubbleParticles.push((typeof getPooledBubbleParticle === 'function')
                                        ? getPooledBubbleParticle(lx, ly, vxB, vyB, 0, true)
                                        : new BubbleParticle(lx, ly, vxB, vyB, 0, true));
                                }
                            }
                            if (hasR) {
                                if (canSilt) spawnSiltBurst(rx, ry, flapSiltCount, backAng + 0.25, 0.70, 0.65, true, this.vx, this.vy);
                                if (canBubble) {
                                    const spd = 75 + Math.random() * 50;
                                    const vxB = cosBack * spd + cosPerp * (14 + Math.random() * 14);
                                    const vyB = rise + sinBack * spd * 0.5 + sinPerp * (14 + Math.random() * 14);
                                    bubbleParticles.push((typeof getPooledBubbleParticle === 'function')
                                        ? getPooledBubbleParticle(rx, ry, vxB, vyB, 0, true)
                                        : new BubbleParticle(rx, ry, vxB, vyB, 0, true));
                                }
                            }
                        }
                    }
                } else {
                    this._flapFxAccum = 0.055;
                }
            } else {
                this._mantleBreath = 1.0;
                this._strokeIntensity = 0;
                // Gentle passive ocean current drift (ambient non-player squids)
                if (typeof sampleOceanCurrent === 'function') {
                    sampleOceanCurrent(this.x, this.y, simTime, _squidCurrentScratch);
                    this.vx += _squidCurrentScratch.vx * 14.0 * stepDt;
                    this.vy += _squidCurrentScratch.vy * 14.0 * stepDt;
                }

                // Water drag on main body
                const linDamp = Math.pow(0.955, d60);
                const angDamp = Math.pow(0.92, d60);
                this.vx *= linDamp;
                this.vy *= linDamp;
                this.angularVel *= angDamp;
                this.angle += this.angularVel * stepDt;
                this.angle = normAngle(this.angle);
            }

            if (!this.isHiding) {
                this.x += this.vx * stepDt;
                this.y += this.vy * stepDt;
            }

            // Obstacle collisions on main body & intact mantle nodes
            if (!this.isHiding && obsList && obsList.length > 0) {
                const cand = (typeof getNearbyObstacles === 'function')
                    ? getNearbyObstacles(this.x, this.y, this.radius + 90)
                    : obsList;
                for (let o = 0; o < cand.length; o++) {
                    const obs = cand[o];
                    if (!obs || typeof obs.resolveCircleCollision !== 'function') continue;
                    const col = obs.resolveCircleCollision(this.x, this.y, this.radius);
                    if (col) {
                        this.x += col.nx * col.overlap;
                        this.y += col.ny * col.overlap;
                        const dot = this.vx * col.nx + this.vy * col.ny;
                        if (dot < 0) {
                            const bounce = (this.isHiding && obs === this.aiCoverObstacle) ? 1.0 : 1.45;
                            this.vx -= bounce * dot * col.nx;
                            this.vy -= bounce * dot * col.ny;
                        }
                    }
                    for (let m = 0; m < this.mantleNodes.length; m++) {
                        const mn = this.mantleNodes[m];
                        const mCol = obs.resolveCircleCollision(mn.x, mn.y, mn.radius);
                        if (mCol) {
                            mn.x += mCol.nx * mCol.overlap * 0.6;
                            mn.y += mCol.ny * mCol.overlap * 0.6;
                            this.x += mCol.nx * mCol.overlap * 0.4;
                            this.y += mCol.ny * mCol.overlap * 0.4;
                        }
                    }
                }
            }

            // Arena boundary bounce
            const pad = this.isPlayer ? (this.baseWidth + 10) : 75;
            if (typeof isCircularArenaMode === 'function' && isCircularArenaMode() && typeof clampPointToCircularArena === 'function') {
                if (clampPointToCircularArena(this.x, this.y, this.vx, this.vy, pad, 0.6, maxBoundX, maxBoundY)) {
                    this.x = _circularArenaHitScratch.x;
                    this.y = _circularArenaHitScratch.y;
                    this.vx = _circularArenaHitScratch.vx;
                    this.vy = _circularArenaHitScratch.vy;
                }
            } else {
                if (this.x < pad) { this.x = pad; this.vx = Math.abs(this.vx) * 0.6; }
                else if (this.x > maxBoundX - pad) { this.x = maxBoundX - pad; this.vx = -Math.abs(this.vx) * 0.6; }
                if (this.y < pad) { this.y = pad; this.vy = Math.abs(this.vy) * 0.6; }
                else if (this.y > maxBoundY - pad) { this.y = maxBoundY - pad; this.vy = -Math.abs(this.vy) * 0.6; }
            }

            // Solve mantle chain (4 severable portions)
            this._updateMantlePhysics(stepDt, d60);

            // Grab nearby fauna with arms, pull to oral base, kill & convert to XP in 0.255s
            this._updateFaunaGrab(stepDt);

            // Solve 5 arms (5 segments each) & 2 tentacles (7 segments each)
            // Note: Arms and tentacles do NOT collide with each other.
            const limbBound = Math.max(maxBoundX, maxBoundY);
            const limbDamp = Math.pow((this.isBoosting && !this.isReorienting) ? 0.84 : 0.90, d60);
            const limbObsCand = (obsList && obsList.length > 0 && typeof getNearbyObstacles === 'function')
                ? getNearbyObstacles(this.x, this.y, 260 * (this.scale || 1) + 80)
                : obsList;
            for (let a = 0; a < this.arms.length; a++) {
                this._updateLimbChain(this.arms[a], stepDt, d60, limbBound, limbObsCand, limbDamp);
            }
            for (let t = 0; t < this.tentacles.length; t++) {
                this._updateLimbChain(this.tentacles[t], stepDt, d60, limbBound, limbObsCand, limbDamp);
            }

            this._syncEyePositions();
            this._updateEyeAndPupilState(stepDt);
            this._syncBodyNodes();
            if (!(this.isPlayer || this.locomotionEnabled)) {
                this.updateInkAndHideState(stepDt, false);
            } else {
                this.prepareInkSiphonTransform();
            }
            this.updateBoundingBox();

            if (this.isPlayer && !this.isDead && typeof sfx !== 'undefined' && sfx) {
                const postDragSpeed = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                const baseCruise = (typeof advCruiseSpeed !== 'undefined') ? advCruiseSpeed : 250;
                if (typeof sfx.updateAmbientMotion === 'function') {
                    sfx.updateAmbientMotion(postDragSpeed / baseCruise);
                }
                if (typeof sfx.updateSwimming === 'function') {
                    const isBoostSwim = Boolean(this.isBoosting && !this.isReorienting);
                    const swimPhaseRad = isBoostSwim ? (this.swimPulsePhase * Math.PI * 2) : ((this._normalSwimPhase || 0) * Math.PI * 2);
                    sfx.updateSwimming(postDragSpeed, isBoostSwim, swimPhaseRad);
                }
                if (typeof sfx.updateDazeSFX === 'function') {
                    const dazeStrength = (this.disorientTimer > 0) ? 1.0 : Math.max(0, Math.min(1.0, this.dazeEffectFadeTimer || 0));
                    sfx.updateDazeSFX(dazeStrength, stepDt);
                }
            }
        }
    }

    function spawnSquid(x, y, opts = {}) {
        const list = (typeof envSquids !== 'undefined' && Array.isArray(envSquids))
            ? envSquids
            : ((typeof globalThis !== 'undefined' && Array.isArray(globalThis.envSquids)) ? globalThis.envSquids : null);
        const sq = new Squid(x, y, opts);
        if (list) list.push(sq);
        return sq;
    }

    function updateSquids(dt, time, arenaBound, activeObstacles) {
        const list = (typeof envSquids !== 'undefined' && Array.isArray(envSquids))
            ? envSquids
            : ((typeof globalThis !== 'undefined' && Array.isArray(globalThis.envSquids)) ? globalThis.envSquids : null);
        if (!list || list.length === 0) return;
        for (let i = list.length - 1; i >= 0; i--) {
            const sq = list[i];
            if (!sq || sq.isDead) {
                list.splice(i, 1);
                continue;
            }
            if (typeof sq.update === 'function') {
                sq.update(dt, time, arenaBound, activeObstacles);
            }
        }
    }

    return {
        SQUID_PALETTES,
        pickNaturalSquidPalette,
        Squid,
        spawnSquid,
        updateSquids
    };
}));
