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
    const _squidLocoScratch = { pulseFreq: 1.0, dragRate: 2.75, slowCruiseSpeed: 25, pulseDeltaV: 365, gSpeed: 1.0 };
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

    const SQUID_BASE_SCALE = 0.9;
    const SQUID_MAX_LEVEL = 20;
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

            // Playable & entity-interface state (ambient fauna squids keep hasAI = false)
            this.isSquid = true;
            this.hasAI = false;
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

            // Dash square & dash state
            this.maxCharges = 1;
            this.chargeMeter = (opts.chargeMeter !== undefined) ? opts.chargeMeter : 1.0;
            this.isDashing = false;
            this.dashTimer = 0;
            this.dashSettleTimer = 0;
            this.isRetracting = false;
            this.retractTimer = 0;
            this.retractSettleTimer = 0;
            this.lmbDashBufferTimer = 0;
            this.rmbDashBufferTimer = 0;

            // Pulsed wake locomotion & dynamic turning animation state
            this.targetAngle = this.angle;
            this.locomotionEnabled = (opts.locomotionEnabled !== undefined) ? Boolean(opts.locomotionEnabled) : this.isPlayer;
            this.canGrabFauna = (opts.canGrabFauna !== undefined) ? Boolean(opts.canGrabFauna) : Boolean(opts.isPlayer || opts.locomotionEnabled);
            this.swimPulsePhase = (typeof opts.swimPulsePhase === 'number') ? opts.swimPulsePhase : 0;
            this._turnEffort = 0;
            this._strokeIntensity = 0;
            this._mantleBreath = 1.0;
            this._wakeBubbleAccum = 0;

            // Whale-parity dynamic pupil tracking & blinking system
            this.blinkTimer = 5.0 + Math.random() * 5.0;
            this.blinkDuration = 0.14;
            this.blinkElapsed = 0;
            this.isBlinking = false;
            this.pupilOffsetX = Math.cos(this.angle) * 1.3;
            this.pupilOffsetY = Math.sin(this.angle) * 1.3;
            this._tuskLine = { rootX: this.x, rootY: this.y, tipX: this.x, tipY: this.y, isDummy: true };
            this._oralBaseScratch = { x: this.x, y: this.y };
            this._grabState = {
                active: false,
                phase: 'IDLE',
                target: null,
                kind: null,
                elapsed: 0,
                consumeTimer: 0,
                consumeDuration: 0.255,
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

            // 3. Fin (cuttable lateral triangular wing fin attached to mantle portion 3 / apex)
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
            // PREPARED INK SHOOTING & HIDING STATE (Hooks only — NOT implemented yet)
            // =========================================================================
            this.inkSacCapacity = 100;
            this.inkSacCharge = 100;
            this.inkSacIntact = true;
            this.inkCooldown = 0;
            this.inkSiphonSocket = { x: this.x, y: this.y, angle: this.angle };
            this.isShootingInk = false;
            this.inkCloudRef = null;

            this.isHiding = false;
            this.hideTarget = null;
            this.hideTimer = 0;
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

        updateStats() {
            this.level = Math.min(SQUID_MAX_LEVEL, Math.max(1, Math.round(this.level || 1)));
            this._applyScale(Squid.getScaleForLevel(this.level));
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
            if (this.level >= SQUID_MAX_LEVEL) return false;
            this.level++;
            this.updateStats();
            if (this.isPlayer && typeof levelDisplay !== 'undefined' && levelDisplay) {
                levelDisplay.innerText = this.level === 20 ? '20 (MAX)' : String(this.level);
            }
            return true;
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
                this._syncBodyNodes();
                return true;
            }
            if (!this.hasFin && this.mantleNodes.length >= 4) {
                this.hasFin = true;
                return true;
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
            if (this.level < SQUID_MAX_LEVEL) {
                this.xp = (this.xp || 0) + 1;
                const needed = this.getXpForNextLevel();
                if (this.xp >= needed) {
                    this.xp -= needed;
                    this.levelUp();
                }
            }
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
            const curSpeed = Math.hypot(this.vx, this.vy);
            const prof = this._computeLocomotionProfile();
            const baseThreshold = Math.max(180, prof.pulseDeltaV * 0.72);
            if (this.isDashing) {
                return Math.max(0.70, Math.min(1.0, curSpeed / 560));
            }
            if (curSpeed <= baseThreshold) return 0;
            return Math.max(0, Math.min(0.65, (curSpeed - baseThreshold) / 360));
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

        isInjured() {
            if ((this.mantleNodes && this.mantleNodes.length < (this.maxMantlePortions || 4)) || !this.hasFin) {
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
            if (!this.isDashing) return false;
            if (typeof entities !== 'undefined' && entities) {
                for (let i = 0; i < entities.length; i++) {
                    const e = entities[i];
                    if (e === this || !e || e.isDead) continue;
                    const dx = e.x - this.x;
                    const dy = e.y - this.y;
                    if (dx * dx + dy * dy < 422500) {
                        const targetAng = Math.atan2(dy, dx);
                        let angleDiff = Math.abs(this.angle - targetAng);
                        while (angleDiff > Math.PI) angleDiff = Math.abs(angleDiff - Math.PI * 2);
                        if (angleDiff < 0.9) return true;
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
                    let minDistSq = 1e9;
                    for (let i = 0; i < entities.length; i++) {
                        const other = entities[i];
                        if (!other || other === this || other.isDead) continue;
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
                const d = Math.hypot(dx, dy);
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

        dash() {
            if (this.isDead || this.isDashing || this.disorientTimer > 0) return false;
            if (typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer > 0 && typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') {
                return false;
            }
            const infDash = Boolean(this.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes);
            if (!infDash && this.chargeMeter < 1.0) return false;

            if (!infDash) {
                const availableCharges = Math.floor(this.chargeMeter);
                this.chargeMeter = (availableCharges <= 1) ? 0.0 : (availableCharges - 1.0);
            }

            const dashDur = (typeof advDashDuration !== 'undefined') ? advDashDuration : 0.35;
            this.isDashing = true;
            this.dashTimer = dashDur;
            this.dashSettleTimer = 0;
            this.lmbDashBufferTimer = (typeof lmbDashBufferDuration !== 'undefined') ? lmbDashBufferDuration : 0.50;

            const baseImp = (typeof advDashImpulse !== 'undefined') ? advDashImpulse : 440;
            const gSpeed = (typeof globalBaseSpeed !== 'undefined') ? globalBaseSpeed : 1.0;
            const dazedMulti = (this.disorientTimer > 0) ? ((typeof dazedMovementPenaltyMulti !== 'undefined') ? dazedMovementPenaltyMulti : 0.50) : 1.0;
            const dashImpulse = baseImp * 0.90 * this.speedMulti * gSpeed * dazedMulti;
            this.vx += Math.cos(this.angle) * dashImpulse;
            this.vy += Math.sin(this.angle) * dashImpulse;

            if (typeof siltDisturbanceEnabled !== 'undefined' && siltDisturbanceEnabled && typeof siltTriggerDashStart !== 'undefined' && siltTriggerDashStart && typeof spawnSiltBurst === 'function') {
                const wakePos = this.inkSiphonSocket || this;
                spawnSiltBurst(wakePos.x, wakePos.y, (typeof siltAmount !== 'undefined' ? siltAmount : 8), this.angle + Math.PI, Math.PI * 0.85, 1.15, true, this.vx, this.vy);
            }

            if (this.isPlayer && typeof sfx !== 'undefined' && sfx && typeof sfx.playDash === 'function') {
                sfx.playDash();
            }
            return true;
        }

        retract() {}

        die() {
            if (this.isDead) return;
            this.isDead = true;
            this._releaseFaunaGrab();
            this.retainedDeathXp = Math.round(this.getTotalXpGained() * 0.60);
            this.isDashing = false;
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
            gs.consumeDuration = 0.255;
            gs.consumeTimer = 0.255;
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

        _updateFaunaGrab(dt) {
            const gs = this._grabState;
            if (!gs) return;
            if (!this.canGrabFauna || this.isDead) {
                if (gs.active) this._releaseFaunaGrab();
                return;
            }

            const base = this.getOralBasePosition();
            const baseX = base.x;
            const baseY = base.y;

            if (gs.active) {
                if (gs.phase === 'PULLING') {
                    const target = gs.target;
                    if (!target || target.isDead || !this._hasIntactArm()) {
                        this._releaseFaunaGrab();
                        return;
                    }
                    gs.elapsed += dt;

                    const hasSpine = Boolean(target.spine && target.spine.length > 0);
                    let tx = hasSpine ? target.spine[0].x : target.x;
                    let ty = hasSpine ? target.spine[0].y : target.y;

                    const dx = baseX - tx;
                    const dy = baseY - ty;
                    const dist = Math.hypot(dx, dy);
                    const pullSpd = (360 + gs.elapsed * 240) * this.scale;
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
                        target.tailPhase = (target.tailPhase || 0) + dt * 18.0;
                        const spacing = target.segSpacing || 8;
                        for (let s = 1; s < target.spine.length; s++) {
                            const prev = target.spine[s - 1];
                            const curr = target.spine[s];
                            const sdx = curr.x - prev.x;
                            const sdy = curr.y - prev.y;
                            const sd = Math.hypot(sdx, sdy) || 1;
                            const wiggle = Math.sin(target.tailPhase - s * 0.9) * 2.5;
                            curr.x = prev.x + (sdx / sd) * spacing + (-sdy / sd) * wiggle * 0.25;
                            curr.y = prev.y + (sdy / sd) * spacing + (sdx / sd) * wiggle * 0.25;
                            curr.angle = Math.atan2(prev.y - curr.y, prev.x - curr.x);
                        }
                    } else {
                        target.vx = 0;
                        target.vy = 0;
                        target.legPhase = (target.legPhase || 0) + dt * 18.0;
                        target.pincerCycle = (target.pincerCycle || 0) + dt * 14.0;
                    }

                    gs.targetX = tx;
                    gs.targetY = ty;
                    const remainDist = Math.hypot(baseX - tx, baseY - ty);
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

            if (!this._hasIntactArm()) return;
            if (typeof faunaEnabled !== 'undefined' && !faunaEnabled) return;

            const grabReach = 68 * this.scale;
            const grabReachSq = grabReach * grabReach;
            const closeRingSq = (this.radius * 2.15) * (this.radius * 2.15);
            const normAngle = (typeof normalizeAngle === 'function')
                ? normalizeAngle
                : (a) => Math.atan2(Math.sin(a), Math.cos(a));

            let bestTarget = null;
            let bestKind = null;
            let bestD2 = grabReachSq;
            let bestX = 0;
            let bestY = 0;

            if ((typeof faunaFishEnabled === 'undefined' || faunaFishEnabled) && typeof envFish !== 'undefined' && envFish && envFish.length > 0) {
                for (let i = 0; i < envFish.length; i++) {
                    const f = envFish[i];
                    if (!f || f.isDead || (f._grabbedBySquid && !f._grabbedBySquid.isDead)) continue;
                    const fx = (f.spine && f.spine[0]) ? f.spine[0].x : f.x;
                    const fy = (f.spine && f.spine[0]) ? f.spine[0].y : f.y;
                    const dx = fx - baseX;
                    if (dx > grabReach || dx < -grabReach) continue;
                    const dy = fy - baseY;
                    if (dy > grabReach || dy < -grabReach) continue;
                    const d2 = dx * dx + dy * dy;
                    if (d2 >= bestD2) continue;
                    if (d2 > closeRingSq && Math.abs(normAngle(Math.atan2(fy - this.y, fx - this.x) - this.angle)) > 1.95) continue;
                    bestD2 = d2;
                    bestTarget = f;
                    bestKind = 'fish';
                    bestX = fx;
                    bestY = fy;
                }
            }

            if ((typeof faunaCrabsEnabled === 'undefined' || faunaCrabsEnabled) && typeof envCrabs !== 'undefined' && envCrabs && envCrabs.length > 0) {
                for (let i = 0; i < envCrabs.length; i++) {
                    const c = envCrabs[i];
                    if (!c || c.isDead || (c._grabbedBySquid && !c._grabbedBySquid.isDead)) continue;
                    const dx = c.x - baseX;
                    if (dx > grabReach || dx < -grabReach) continue;
                    const dy = c.y - baseY;
                    if (dy > grabReach || dy < -grabReach) continue;
                    const d2 = dx * dx + dy * dy;
                    if (d2 >= bestD2) continue;
                    if (d2 > closeRingSq && Math.abs(normAngle(Math.atan2(c.y - this.y, c.x - this.x) - this.angle)) > 1.95) continue;
                    bestD2 = d2;
                    bestTarget = c;
                    bestKind = 'crab';
                    bestX = c.x;
                    bestY = c.y;
                }
            }

            if (bestTarget) {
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

            // Target average speed = 0.70x same-level whale over a set duration
            const targetAvgSpeed = 0.70 * whaleSteadySpeed;
            // Wake cycle = ~1.5s at Lv1 (0.667 Hz), faster at higher levels
            const pulseFreq = (1.0 / 1.5) * (1.0 + bonus * 0.012);
            const dragRate = 1.65 * (gFriction / 0.05);
            const slowCruiseSpeed = 0.46 * targetAvgSpeed;
            const pulseDeltaV = Math.max(0, targetAvgSpeed - slowCruiseSpeed) * dragRate / pulseFreq;

            _squidLocoScratch.pulseFreq = pulseFreq;
            _squidLocoScratch.dragRate = dragRate;
            _squidLocoScratch.slowCruiseSpeed = slowCruiseSpeed;
            _squidLocoScratch.pulseDeltaV = pulseDeltaV;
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
         * or null if the fin has been cut or mantle portion 3 is missing.
         */
        getFinHitSegments() {
            if (!this.hasFin || this.mantleNodes.length < 4) return null;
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
            }
            return _squidFinSegsScratch;
        }

        // =====================================================================
        // PREPARED INK SHOOTING & HIDING INTERFACE (Hooks only — unimplemented)
        // =====================================================================

        /**
         * Updates the world-space siphon/funnel socket at the ventral collar of the mantle
         * so a future ink-shooting system knows where ink jets originate.
         */
        prepareInkSiphonTransform() {
            const backAngle = this.angle + Math.PI;
            const collarDist = 9.0 * this.scale;
            this.inkSiphonSocket.x = this.x + Math.cos(backAngle) * collarDist;
            this.inkSiphonSocket.y = this.y + Math.sin(backAngle) * collarDist;
            this.inkSiphonSocket.angle = backAngle;
            return this.inkSiphonSocket;
        }

        /** Future hook: returns whether the squid is ready to shoot ink (not active yet). */
        canShootInk() {
            return false;
        }

        /** Future hook: spawns/fires an ink cloud or jet (unimplemented by design). */
        shootInk(_opts) {
            return null;
        }

        /** Future hook: enters hiding/camouflage inside an ink cloud or cover (unimplemented). */
        enterHideState(_target) {
            return false;
        }

        /** Future hook: exits hiding/camouflage state (unimplemented). */
        exitHideState() {
            this.isHiding = false;
            this.hideTarget = null;
            this.camoAlpha = 1.0;
        }

        /** Future hook: per-tick update for ink cooldown & hiding timer (transform only for now). */
        updateInkAndHideState(_dt) {
            this.prepareInkSiphonTransform();
        }

        updateBoundingBox() {
            const pad = 20 * this.scale;
            let minX = this.x - this.radius - pad;
            let maxX = this.x + this.radius + pad;
            let minY = this.y - this.radius - pad;
            let maxY = this.y + this.radius + pad;

            for (let i = 0; i < this.mantleNodes.length; i++) {
                const mn = this.mantleNodes[i];
                const r = mn.radius + (i === 3 && this.hasFin ? this.finSpan : pad);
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
                const idealBackAng = anchorAng + Math.PI;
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
        _updateLimbChain(limb, dt, d60, arenaBound, activeObstacles) {
            const segs = limb.segments;
            const len = segs.length;
            if (len === 0) return;

            const damp = Math.pow(0.90, d60);
            const isLocomoting = Boolean(this.isPlayer || this.locomotionEnabled || this.isDashing);
            const sideSign = limb.mountAngle < -0.05 ? -1 : (limb.mountAngle > 0.05 ? 1 : 0);
            const normAngle = (typeof normalizeAngle === 'function')
                ? normalizeAngle
                : (a) => Math.atan2(Math.sin(a), Math.cos(a));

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

                if (this.isDashing) {
                    const dashDur = (typeof advDashDuration !== 'undefined' && advDashDuration > 0) ? advDashDuration : 0.35;
                    const dashAge = Math.max(0, dashDur - (this.dashTimer || 0));
                    if (dashAge < 0.085) {
                        // Explosive initial jet flap backward
                        const pSnap = dashAge / 0.085;
                        dynamicMountOff += sideSign * (limb.isTentacle ? 1.65 : 1.42) * pSnap;
                        dynamicCurlOff += sideSign * 0.14 * pSnap;
                    } else {
                        // Tight streamlined torpedo cone during high-speed dash
                        dynamicMountOff += -sideSign * Math.abs(limb.mountAngle) * 0.56;
                        dynamicCurlOff += -limb.curlBias * 0.65;
                    }
                    waveAmp = 0.08;
                    wavePhase = dashAge * 26.0 + slot * 1.3;
                    pullMulti = 2.8;
                } else {
                    // 1. Smooth Pulsed Propulsion Flapping (~1.5s cycle at Lv1, faster at higher level)
                    if (sideSign !== 0) {
                        const openAmp = limb.isTentacle ? 0.54 : 0.44;
                        const sweepAmp = limb.isTentacle ? 1.42 : 1.22;
                        if (u < 0.20) {
                            // Recovery: flare outward smoothly to scoop water
                            const p = u / 0.20;
                            const ease = Math.sin(p * Math.PI * 0.5);
                            dynamicMountOff += sideSign * openAmp * ease;
                            dynamicCurlOff += -sideSign * 0.08 * ease;
                            pullMulti = 1.85;
                        } else if (u < 0.54) {
                            // Power stroke: smooth sweeping thrust backward to propel squid
                            const p = (u - 0.20) / 0.34;
                            const snap = 0.5 * (1.0 - Math.cos(p * Math.PI));
                            dynamicMountOff += sideSign * (openAmp + (sweepAmp - openAmp) * snap);
                            dynamicCurlOff += sideSign * 0.13 * Math.sin(p * Math.PI);
                            waveAmp = limb.isTentacle ? 0.20 : 0.14;
                            wavePhase = p * Math.PI * 1.4 + slot * 0.5;
                            pullMulti = 2.45;
                        } else {
                            // Glide & streamline recovery back to ready pose
                            const p = (u - 0.54) / 0.46;
                            const relax = 1.0 - 0.5 * (1.0 - Math.cos(p * Math.PI));
                            dynamicMountOff += sideSign * sweepAmp * relax - sideSign * 0.12 * Math.sin(p * Math.PI);
                            waveAmp = 0.06;
                            wavePhase = u * Math.PI * 2.0 + slot * 0.7;
                            pullMulti = 1.55;
                        }
                    } else {
                        // Center arm (arm_2): sinuous undulating propulsion ripple
                        dynamicMountOff += Math.sin(u * Math.PI * 2.0) * 0.16;
                        waveAmp = (u >= 0.20 && u < 0.56) ? 0.20 : 0.08;
                        wavePhase = u * Math.PI * 4.0;
                        pullMulti = (u >= 0.20 && u < 0.56) ? 2.15 : 1.60;
                    }

                    // 2. Dynamic Independent Turning Steering
                    if (Math.abs(turn) > 0.02) {
                        if (sideSign !== 0) {
                            const sameSide = sideSign * turn; // >0: inside pivot rudder, <0: outside rowing paddle
                            if (sameSide > 0) {
                                // Inside appendages flare out as pivot rudder/brake
                                dynamicMountOff += sideSign * 0.68 * sameSide;
                                dynamicCurlOff += sideSign * 0.18 * sameSide;
                                pullMulti = Math.max(pullMulti, 2.3);
                            } else {
                                // Outside appendages paddle vigorously to pull head around turn
                                const outMag = -sameSide;
                                const rowOsc = Math.sin(this.swimPulsePhase * Math.PI * 4.0 + slot * 1.15);
                                dynamicMountOff += sideSign * (0.30 + 0.48 * rowOsc) * outMag;
                                dynamicCurlOff += -sideSign * 0.12 * outMag;
                                waveAmp += 0.16 * outMag;
                                pullMulti = Math.max(pullMulti, 2.5);
                            }
                        } else {
                            // Center arm leads into the turn
                            dynamicMountOff += turn * 0.46;
                            dynamicCurlOff += turn * 0.10;
                            pullMulti = Math.max(pullMulti, 2.2);
                        }
                    }
                }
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
                if (isLocomoting || grabOverride) {
                    seg.x += this.vx * dt * 0.72;
                    seg.y += this.vy * dt * 0.72;
                }

                // Blend natural forward posture from squid's head frame with local chain angle
                // so arms & tentacles stay fanned naturally while flexing physically under motion.
                const baseCurl = limb.isTentacle
                    ? (s < 5 ? limb.curlBias : -limb.curlBias * 1.25)
                    : limb.curlBias;
                const curl = baseCurl + dynamicCurlOff;
                const waveAng = waveAmp > 0 ? (Math.sin(wavePhase - s * 0.68) * waveAmp * ((s + 1) / len)) : 0;
                const frameAng = mountWorldAng + (s + 1) * curl + waveAng;
                const guideBlend = grabOverride ? 0.78 : (isLocomoting ? 0.68 : 0.35);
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

                // Obstacle deflection for limb segments (never limb-to-limb!)
                if (activeObstacles && activeObstacles.length > 0) {
                    const cand = (typeof getNearbyObstacles === 'function')
                        ? getNearbyObstacles(seg.x, seg.y, seg.radius + 40)
                        : activeObstacles;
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
                const d = Math.hypot(dx, dy);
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

            // Dash charge regeneration (1 dash square)
            const infDash = Boolean(this.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes);
            if (infDash) {
                this.chargeMeter = this.maxCharges;
            } else if (this.chargeMeter < this.maxCharges) {
                const baseRegen = (typeof advStaminaRegen !== 'undefined') ? advStaminaRegen : 0.45;
                const dazedRegenMulti = (this.disorientTimer > 0)
                    ? ((typeof dazedDashRegenPenaltyMulti !== 'undefined') ? dazedDashRegenPenaltyMulti : 0.50)
                    : 1.0;
                this.chargeMeter = Math.min(this.maxCharges, this.chargeMeter + stepDt * baseRegen * this.chargeRegenMulti * dazedRegenMulti);
            }

            // Player mouse steering & LMB dash trigger
            if (this.isPlayer) {
                if (typeof mouse !== 'undefined' && typeof camera !== 'undefined') {
                    const worldMouseX = mouse.x + camera.x;
                    const worldMouseY = mouse.y + camera.y;
                    this.targetAngle = Math.atan2(worldMouseY - this.y, worldMouseX - this.x);
                }
                if (typeof isInputDashing !== 'undefined' && isInputDashing && this.rmbDashBufferTimer <= 0) {
                    this.dash();
                }
            }

            if (this.isDashing) {
                this.dashTimer -= stepDt;
                if (this.dashTimer <= 0) {
                    this.isDashing = false;
                    this.dashTimer = 0;
                    this.dashSettleTimer = (typeof advDashSettleDuration !== 'undefined') ? advDashSettleDuration : 0.28;
                    if (typeof siltDisturbanceEnabled !== 'undefined' && siltDisturbanceEnabled && typeof siltTriggerDashEnd !== 'undefined' && siltTriggerDashEnd && typeof spawnSiltBurst === 'function') {
                        spawnSiltBurst(this.x, this.y, Math.round((typeof siltAmount !== 'undefined' ? siltAmount : 8) * 0.8), null, Math.PI * 2, 0.9, true, this.vx, this.vy);
                    }
                }
            }

            const isCountdownFrozen = (typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer > 0 && typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL');

            if (this.isPlayer || this.locomotionEnabled) {
                // Dynamic smooth turning toward targetAngle
                const turnDiff = normAngle(this.targetAngle - this.angle);
                const dazedTurnMulti = (this.disorientTimer > 0)
                    ? ((typeof dazedTurnPenaltyMulti !== 'undefined') ? dazedTurnPenaltyMulti : 0.50)
                    : 1.0;
                const dashDur = (typeof advDashDuration !== 'undefined' && advDashDuration > 0) ? advDashDuration : 0.35;
                const dashTurnLock = this.isDashing ? (this.dashTimer > dashDur * 0.72 ? 0.20 : 0.85) : 1.0;
                const turnSpeed = ((typeof advTurnSpeedNormal !== 'undefined') ? advTurnSpeedNormal : 6.0) * 0.92 * dazedTurnMulti * dashTurnLock;
                const prevAng = this.angle;
                const turnAlpha = 1.0 - Math.exp(-turnSpeed * stepDt);
                this.angle = normAngle(this.angle + turnDiff * turnAlpha);
                this.angularVel = (stepDt > 0.0001) ? (normAngle(this.angle - prevAng) / stepDt) : 0;

                const rawTurnEffort = Math.max(-1.0, Math.min(1.0, turnDiff / 0.85));
                this._turnEffort += (rawTurnEffort - this._turnEffort) * Math.min(1.0, 10.0 * stepDt);

                // Pulsed wake propulsion (~1.0s cycle at Lv1, faster & stronger at higher levels, ~0.8x whale distance)
                const prof = this._computeLocomotionProfile();
                const dazedMoveMulti = (this.disorientTimer > 0)
                    ? ((typeof dazedMovementPenaltyMulti !== 'undefined') ? dazedMovementPenaltyMulti : 0.50)
                    : 1.0;

                const oldPhase = this.swimPulsePhase;
                const rawNew = oldPhase + prof.pulseFreq * stepDt;
                let dF = 0;
                if (rawNew < 1.0) {
                    dF = _squidStrokeCumul(rawNew) - _squidStrokeCumul(oldPhase);
                    this.swimPulsePhase = rawNew;
                } else {
                    const wraps = Math.floor(rawNew);
                    const rem = rawNew - wraps;
                    dF = (1.0 - _squidStrokeCumul(oldPhase)) + Math.max(0, wraps - 1) + _squidStrokeCumul(rem);
                    this.swimPulsePhase = rem;
                }

                // Mantle breathing/jet contraction synced to smooth 1.5s stroke phase
                if (this.swimPulsePhase < 0.20) {
                    this._mantleBreath = 1.0 + 0.05 * Math.sin((this.swimPulsePhase / 0.20) * Math.PI);
                    this._strokeIntensity = 0;
                } else if (this.swimPulsePhase < 0.54) {
                    const sp = (this.swimPulsePhase - 0.20) / 0.34;
                    this._mantleBreath = 1.0 - 0.075 * Math.sin(sp * Math.PI);
                    this._strokeIntensity = Math.sin(sp * Math.PI);
                } else {
                    this._mantleBreath = 1.0;
                    this._strokeIntensity = 0;
                }

                if (isCountdownFrozen) {
                    this.vx = 0;
                    this.vy = 0;
                    this.isDashing = false;
                } else {
                    const cosA = Math.cos(this.angle);
                    const sinA = Math.sin(this.angle);
                    // Slow baseline drift between appendage beats + dynamic pulse thrust during stroke
                    const slowAccel = prof.slowCruiseSpeed * prof.dragRate * dazedMoveMulti;
                    this.vx += cosA * slowAccel * stepDt;
                    this.vy += sinA * slowAccel * stepDt;

                    if (dF > 0) {
                        const pulseVel = prof.pulseDeltaV * dazedMoveMulti * dF;
                        this.vx += cosA * pulseVel;
                        this.vy += sinA * pulseVel;
                    }

                    if (this.isDashing) {
                        const dashThrust = ((typeof advDashThrust !== 'undefined') ? advDashThrust : 1040) * 0.72 * this.speedMulti * prof.gSpeed * dazedMoveMulti;
                        this.vx += cosA * dashThrust * stepDt;
                        this.vy += sinA * dashThrust * stepDt;
                    }
                }

                // Water drag calibrated for crisp pulse-and-glide wakes
                const linDamp = Math.exp(-prof.dragRate * stepDt);
                this.vx *= linDamp;
                this.vy *= linDamp;

                // Speed cap parity
                const speedCap = ((typeof advSpeedCap !== 'undefined') ? advSpeedCap : 680) * this.speedMulti * prof.gSpeed * dazedMoveMulti;
                const postSpd = Math.hypot(this.vx, this.vy);
                if (postSpd > speedCap) {
                    const invS = speedCap / postSpd;
                    this.vx *= invS;
                    this.vy *= invS;
                }

                // Jet wake & dash bubbles from siphon
                if ((this._strokeIntensity > 0.35 || this.isDashing) && typeof bubbleParticles !== 'undefined' && Array.isArray(bubbleParticles) && typeof BubbleParticle === 'function') {
                    this._wakeBubbleAccum = (this._wakeBubbleAccum || 0) + stepDt;
                    const interval = this.isDashing ? 0.032 : 0.065;
                    if (this._wakeBubbleAccum >= interval) {
                        this._wakeBubbleAccum -= interval;
                        const wake = this.inkSiphonSocket || this;
                        const backAng = this.angle + Math.PI;
                        const spd = (this.isDashing ? 75 : 42) + Math.random() * 35;
                        const rise = (typeof clashBubbleRiseSpeed !== 'undefined') ? -clashBubbleRiseSpeed * 0.65 : -22;
                        const bp = (typeof getPooledBubbleParticle === 'function')
                            ? getPooledBubbleParticle(wake.x + (Math.random() - 0.5) * 6, wake.y + (Math.random() - 0.5) * 6, Math.cos(backAng) * spd, rise + Math.sin(backAng) * spd * 0.5, 0, this.isDashing)
                            : new BubbleParticle(wake.x + (Math.random() - 0.5) * 6, wake.y + (Math.random() - 0.5) * 6, Math.cos(backAng) * spd, rise + Math.sin(backAng) * spd * 0.5, 0, this.isDashing);
                        bubbleParticles.push(bp);
                    }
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

            this.x += this.vx * stepDt;
            this.y += this.vy * stepDt;

            // Obstacle collisions on main body & intact mantle nodes
            if (obsList && obsList.length > 0) {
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
                            this.vx -= 1.45 * dot * col.nx;
                            this.vy -= 1.45 * dot * col.ny;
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
            if (this.x < pad) { this.x = pad; this.vx = Math.abs(this.vx) * 0.6; }
            else if (this.x > maxBoundX - pad) { this.x = maxBoundX - pad; this.vx = -Math.abs(this.vx) * 0.6; }
            if (this.y < pad) { this.y = pad; this.vy = Math.abs(this.vy) * 0.6; }
            else if (this.y > maxBoundY - pad) { this.y = maxBoundY - pad; this.vy = -Math.abs(this.vy) * 0.6; }

            // Solve mantle chain (4 severable portions)
            this._updateMantlePhysics(stepDt, d60);

            // Grab nearby fauna with arms, pull to oral base, kill & convert to XP in 0.255s
            this._updateFaunaGrab(stepDt);

            // Solve 5 arms (5 segments each) & 2 tentacles (7 segments each)
            // Note: Arms and tentacles do NOT collide with each other.
            const limbBound = Math.max(maxBoundX, maxBoundY);
            for (let a = 0; a < this.arms.length; a++) {
                this._updateLimbChain(this.arms[a], stepDt, d60, limbBound, obsList);
            }
            for (let t = 0; t < this.tentacles.length; t++) {
                this._updateLimbChain(this.tentacles[t], stepDt, d60, limbBound, obsList);
            }

            this._syncEyePositions();
            this._updateEyeAndPupilState(stepDt);
            this._syncBodyNodes();
            this.prepareInkSiphonTransform();
            this.updateInkAndHideState(stepDt);
            this.updateBoundingBox();

            if (this.isPlayer && !this.isDead && typeof sfx !== 'undefined' && sfx) {
                const postDragSpeed = Math.hypot(this.vx, this.vy);
                const baseCruise = (typeof advCruiseSpeed !== 'undefined') ? advCruiseSpeed : 250;
                if (typeof sfx.updateAmbientMotion === 'function') {
                    sfx.updateAmbientMotion(postDragSpeed / baseCruise);
                }
                if (typeof sfx.updateSwimming === 'function') {
                    sfx.updateSwimming(postDragSpeed, this.isDashing, this.swimPulsePhase * Math.PI * 2);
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
