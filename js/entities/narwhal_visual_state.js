/**
 * js/entities/narwhal_visual_state.js
 * Pure simulation visual state, gib profile generation, segment profile LUTs,
 * visual variant assignment, robo angler stalk kinematics, and severed-part cloning.
 * Zero Canvas 2D dependencies.
 */
(function (root) {
    'use strict';

    function shouldShowGibsFor(isPlayer, isRobo, isMothership) {
        if (typeof gibsGlobalEnabled !== 'undefined' && !gibsGlobalEnabled) return false;
        if (isMothership) return typeof gibsBossesEnabled !== 'undefined' ? gibsBossesEnabled : true;
        if (isRobo) return typeof gibsRobowhalesEnabled !== 'undefined' ? gibsRobowhalesEnabled : true;
        if (isPlayer) return typeof gibsPlayerEnabled !== 'undefined' ? gibsPlayerEnabled : true;
        return typeof gibsNarwhalsEnabled !== 'undefined' ? gibsNarwhalsEnabled : true;
    }

    function generateGibProfile(isRobo, isMothership, bodyColor, isZombie = false) {
        if (isZombie) {
            const spineLength = 18 + Math.random() * 8;
            const ribCount = 3 + Math.floor(Math.random() * 2);
            const gutLoops = [];
            const numLoops = 2 + Math.floor(Math.random() * 2);
            for (let i = 0; i < numLoops; i++) {
                gutLoops.push({
                    offsetRatio: -0.65 + (i / Math.max(1, numLoops - 1)) * 1.3,
                    len: 16 + Math.random() * 16,
                    curl: (i % 2 === 0 ? 1 : -1) * (10 + Math.random() * 12),
                    curl2: (i % 2 === 0 ? -1 : 1) * (8 + Math.random() * 10),
                    phase: Math.random() * Math.PI * 2,
                    thickness: 3.2 + Math.random() * 1.6
                });
            }
            const droplets = [];
            for (let i = 0; i < 4; i++) {
                droplets.push({
                    distRatio: 0.25 + Math.random() * 0.65,
                    lateral: (Math.random() - 0.5) * 12,
                    r: 1.5 + Math.random() * 1.5
                });
            }
            return { isMechanical: false, isZombie: true, spineLength, ribCount, gutLoops, droplets };
        } else if (isRobo || isMothership) {
            const variant = isMothership ? (Math.random() < 0.55 ? 0 : 5) : Math.floor(Math.random() * 6);
            const wirePalette = ['#ef4444', '#2563eb', '#16a34a', '#facc15'];
            const wires = [];
            const wireCount = isMothership ? 7 : (3 + Math.floor(Math.random() * 3));
            for (let i = 0; i < wireCount; i++) {
                wires.push({
                    offsetRatio: -0.75 + (i / Math.max(1, wireCount - 1)) * 1.5 + (Math.random() - 0.5) * 0.15,
                    len: (isMothership ? 18 : 10) + Math.random() * (isMothership ? 18 : 11),
                    color: wirePalette[i % wirePalette.length],
                    kink1: (Math.random() - 0.5) * 7,
                    kink2: (Math.random() - 0.5) * 8,
                    phase: Math.random() * Math.PI * 2
                });
            }
            return { isMechanical: true, variant, scale: isMothership ? 1.55 : 1.0, wires };
        } else {
            const variant = Math.floor(Math.random() * 4);
            const tendrils = [];
            const tendrilCount = 3 + Math.floor(Math.random() * 3);
            for (let i = 0; i < tendrilCount; i++) {
                tendrils.push({
                    offsetRatio: -0.78 + (i / Math.max(1, tendrilCount - 1)) * 1.56,
                    len: 9 + Math.random() * 11,
                    curl: (Math.random() - 0.5) * 8,
                    phase: Math.random() * Math.PI * 2
                });
            }
            return { isMechanical: false, variant, tendrilColor: bodyColor || '#0284c7', tendrils };
        }
    }

    function generateSegmentProfiles(count, isZombie, isRobo, isMothership) {
        if (typeof generateSegmentProfilesCached === 'function') {
            return generateSegmentProfilesCached(count, isZombie, isRobo, isMothership);
        }
        const profiles = [];
        for (let i = 0; i < count; i++) {
            const t = i / Math.max(1, count - 1);
            if (isZombie) {
                profiles.push({
                    index: i,
                    dorsalDarken: 0.12 + t * 0.38,
                    bellyDarken: 0.08 + t * 0.28,
                    hasRib: (i >= 1 && i <= 3),
                    wrinkleOffset: (Math.random() - 0.5) * 3
                });
            } else if (isRobo || isMothership) {
                profiles.push({
                    index: i,
                    plateHue: (i % 2 === 0) ? 0.06 : -0.06,
                    seamHighlight: 0.24 + (1 - t) * 0.08,
                    seamShadow: 0.38 + t * 0.08,
                    hasLed: (i > 0 && i < count - 1 && i % 2 === 1)
                });
            } else {
                profiles.push({
                    index: i,
                    dorsalDepth: 0.14 + Math.sin(t * Math.PI) * 0.08,
                    ventralLight: 0.14 + Math.sin(t * Math.PI) * 0.06,
                    hasMuscleContour: (i >= 2 && i <= 6 && i % 2 === 0),
                    sheenIntensity: 0.22 * (1.0 - t * 0.45)
                });
            }
        }
        return profiles;
    }

    function ensureEntityVisualVariant(ent) {
        if (ent.visualVariant) return;
        const isDodgeball = (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL');
        if (ent.isZombie) {
            ent.visualVariant = {
                faceDecal: ent.isPlayer ? 0 : Math.floor(Math.random() * 5),
                shadingVariant: 0,
                scars: [],
                hatType: ent.isPlayer ? cosmeticsPlayerHat : (Math.random() * 100 < cosmeticsBotHatChance ? (1 + Math.floor(Math.random() * 4)) : 0),
                capeType: isDodgeball ? 0 : (ent.isPlayer ? cosmeticsPlayerCape : (Math.random() * 100 < cosmeticsBotCapeChance ? (1 + Math.floor(Math.random() * 3)) : 0)),
                hasTailBand: Math.random() < 0.45,
                isZombie: true,
                zombieProfile: ent.zombieProfile,
                zombieTuskStyle: ent.zombieTuskStyle !== undefined ? ent.zombieTuskStyle : 0,
                jerseyNumber: ent.jerseyNumber !== undefined ? ent.jerseyNumber : null,
                jerseyTeam: ent.jerseyTeam !== undefined ? ent.jerseyTeam : null
            };
        } else if (ent.isRobo) {
            const headStyle = Math.floor(Math.random() * 4);
            const hasAngler = Math.random() < ((typeof advRoboAnglerChance !== 'undefined' ? advRoboAnglerChance : 35) / 100);
            const anglerNodes = [];
            const backDir = ent.angle + Math.PI;
            for (let i = 0; i < 3; i++) {
                anglerNodes.push({
                    x: ent.x + Math.cos(backDir) * (8 + i * 9),
                    y: ent.y + Math.sin(backDir) * (8 + i * 9),
                    vx: 0,
                    vy: 0
                });
            }
            ent.visualVariant = {
                roboHeadStyle: headStyle,
                hasAngler: hasAngler,
                anglerNodes: anglerNodes,
                isAnglerActive: false,
                jerseyNumber: ent.jerseyNumber !== undefined ? ent.jerseyNumber : null,
                jerseyTeam: ent.jerseyTeam !== undefined ? ent.jerseyTeam : null
            };
        } else if (!ent.isMothership) {
            const scars = [];
            const numScars = Math.floor(Math.random() * 3);
            for (let s = 0; s < numScars; s++) {
                scars.push({
                    segRatio: 0.20 + Math.random() * 0.55,
                    latOffset: (Math.random() - 0.5) * 0.7,
                    tilt: (Math.random() - 0.5) * 0.9,
                    len: 7 + Math.random() * 8
                });
            }
            ent.visualVariant = {
                faceDecal: ent.isPlayer ? 0 : Math.floor(Math.random() * 5),
                shadingVariant: Math.floor(Math.random() * 4),
                scars: scars,
                hatType: ent.isPlayer ? cosmeticsPlayerHat : (Math.random() * 100 < cosmeticsBotHatChance ? (1 + Math.floor(Math.random() * 4)) : 0),
                capeType: isDodgeball ? 0 : (ent.isPlayer ? cosmeticsPlayerCape : (Math.random() * 100 < cosmeticsBotCapeChance ? (1 + Math.floor(Math.random() * 3)) : 0)),
                hasTailBand: Math.random() < 0.45,
                jerseyNumber: ent.jerseyNumber !== undefined ? ent.jerseyNumber : null,
                jerseyTeam: ent.jerseyTeam !== undefined ? ent.jerseyTeam : null
            };
        } else {
            ent.visualVariant = {};
        }
        if (!ent.segmentProfiles && ent.nodes && ent.nodes.length > 0) {
            ent.segmentProfiles = generateSegmentProfiles(ent.nodes.length, Boolean(ent.isZombie), Boolean(ent.isRobo), Boolean(ent.isMothership));
        }
        if (ent.visualVariant) {
            ent.visualVariant.segmentProfiles = ent.segmentProfiles || null;
        }
    }

    function updateRoboAnglerStalk(ent, dt) {
        ensureEntityVisualVariant(ent);
        const vv = ent.visualVariant;
        if (!vv || !vv.hasAngler || !vv.anglerNodes || vv.anglerNodes.length === 0) return;
        vv.isAnglerActive = Boolean(ent.aiTarget && !ent.aiTarget.isDead);

        const head = ent.nodes[0] || { x: ent.x, y: ent.y, radius: ent.baseWidth };
        const n2 = ent.nodes[2] || ent.nodes[ent.nodes.length - 1] || head;
        const backAng = Math.atan2(n2.y - head.y, n2.x - head.x);

        vv.anglerNodes[0].x = head.x + Math.cos(backAng) * (head.radius * 0.25);
        vv.anglerNodes[0].y = head.y + Math.sin(backAng) * (head.radius * 0.25);

        const segLen = 9.0;
        const stalkDamp = Math.pow(0.84, (dt || 0.016) * 60);
        for (let i = 1; i < vv.anglerNodes.length; i++) {
            const prev = vv.anglerNodes[i - 1];
            const curr = vv.anglerNodes[i];
            curr.x += curr.vx * dt;
            curr.y += curr.vy * dt;
            curr.vx *= stalkDamp;
            curr.vy *= stalkDamp;

            const spineRef = ent.nodes[Math.min(ent.nodes.length - 1, i)] || n2;
            curr.vx += (spineRef.x - curr.x) * 20 * dt;
            curr.vy += (spineRef.y - curr.y) * 20 * dt;

            const dx = curr.x - prev.x;
            const dy = curr.y - prev.y;
            const d = Math.hypot(dx, dy);
            if (d > 0.001) {
                const diff = (d - segLen) / d;
                curr.x -= dx * diff * 0.88;
                curr.y -= dy * diff * 0.88;
            }
        }
    }

    function _createInkDecalSlot() {
        return {
            active: false,
            holdTimer: 0,
            dissolveTimer: 0,
            variant: 0,
            seed: 0,
            angleOffset: 0,
            slideDir: 1,
            bleedSpawned: false,
            bleedEmittedCount: 0
        };
    }

    function createEquipmentWearProfile(maxDurability = 100, seedOpt) {
        const maxD = (typeof maxDurability === 'number' && Number.isFinite(maxDurability) && maxDurability > 0)
            ? maxDurability
            : 100;
        const seed = (typeof seedOpt === 'number' && Number.isFinite(seedOpt)) ? seedOpt : Math.random();
        return {
            maxDurability: maxD,
            durability: maxD,
            wearRatio: 0,
            scratchCount: 0,
            dentCount: 0,
            crackLevel: 0,
            seed: seed,
            inkSlot: _createInkDecalSlot()
        };
    }

    function syncEquipmentWearProfile(profile, durability, maxDurability) {
        if (!profile) return null;
        const maxD = (typeof maxDurability === 'number' && Number.isFinite(maxDurability) && maxDurability > 0)
            ? maxDurability
            : (profile.maxDurability || 100);
        const curD = (typeof durability === 'number' && Number.isFinite(durability))
            ? Math.max(0, Math.min(maxD, durability))
            : 0;
        profile.maxDurability = maxD;
        profile.durability = curD;
        const wear = Math.max(0, Math.min(1, 1 - curD / maxD));
        profile.wearRatio = wear;
        profile.scratchCount = wear > 0.12 ? Math.min(5, Math.floor((wear - 0.12) * 7) + 1) : 0;
        profile.dentCount = wear > 0.35 ? Math.min(3, Math.floor((wear - 0.35) * 5) + 1) : 0;
        profile.crackLevel = wear > 0.60 ? (wear > 0.82 ? 2 : 1) : 0;
        return profile;
    }

    const BODY_ARMOR_MAX_HP = 100;
    const HEAD_ARMOR_MAX_HP = 150;

    function createArmorSlot(hp = 0, maxHp = BODY_ARMOR_MAX_HP, seedOpt) {
        const maxVal = (typeof maxHp === 'number' && Number.isFinite(maxHp) && maxHp > 0) ? maxHp : BODY_ARMOR_MAX_HP;
        const curVal = (typeof hp === 'number' && Number.isFinite(hp)) ? Math.max(0, Math.min(maxVal, hp)) : 0;
        const wear = maxVal > 0 ? Math.max(0, Math.min(1, 1 - curVal / maxVal)) : 1;
        return {
            hp: curVal,
            maxHp: maxVal,
            wearRatio: wear,
            damageFlash: 0,
            seed: (typeof seedOpt === 'number' && Number.isFinite(seedOpt)) ? seedOpt : Math.random(),
            inkSlot: _createInkDecalSlot()
        };
    }

    function ensureEntityArmorSlots(ent) {
        if (!ent) return null;
        const nodeLen = (ent.nodes && ent.nodes.length) ? ent.nodes.length : 0;
        if (!Array.isArray(ent.segmentArmor)) {
            ent.segmentArmor = [];
        }
        while (ent.segmentArmor.length < nodeLen) {
            const idx = ent.segmentArmor.length;
            ent.segmentArmor.push(createArmorSlot(0, idx === 0 ? HEAD_ARMOR_MAX_HP : BODY_ARMOR_MAX_HP));
        }
        if (ent.segmentArmor.length > nodeLen && nodeLen > 0) {
            ent.segmentArmor.length = nodeLen;
        }
        if (!ent.flipperArmor) {
            ent.flipperArmor = {
                left: createArmorSlot(0, BODY_ARMOR_MAX_HP),
                right: createArmorSlot(0, BODY_ARMOR_MAX_HP)
            };
        } else {
            if (!ent.flipperArmor.left) ent.flipperArmor.left = createArmorSlot(0, BODY_ARMOR_MAX_HP);
            if (!ent.flipperArmor.right) ent.flipperArmor.right = createArmorSlot(0, BODY_ARMOR_MAX_HP);
        }
        return ent.segmentArmor;
    }

    function syncEntityArmorSummary(ent) {
        if (!ent) return false;
        let totalHp = 0;
        let activeCount = 0;
        let anyInk = false;
        const segArr = ent.segmentArmor;
        if (Array.isArray(segArr)) {
            for (let i = 0; i < segArr.length; i++) {
                const a = segArr[i];
                if (!a) continue;
                if (a.hp > 0) {
                    totalHp += a.hp;
                    activeCount++;
                    if (a.inkSlot && a.inkSlot.active) anyInk = true;
                }
                a.wearRatio = a.maxHp > 0 ? Math.max(0, Math.min(1, 1 - a.hp / a.maxHp)) : 1;
            }
        }
        const fa = ent.flipperArmor;
        if (fa) {
            const lf = fa.left;
            const rf = fa.right;
            if (lf) {
                if (lf.hp > 0) {
                    totalHp += lf.hp;
                    activeCount++;
                    if (lf.inkSlot && lf.inkSlot.active) anyInk = true;
                }
                lf.wearRatio = lf.maxHp > 0 ? Math.max(0, Math.min(1, 1 - lf.hp / lf.maxHp)) : 1;
            }
            if (rf) {
                if (rf.hp > 0) {
                    totalHp += rf.hp;
                    activeCount++;
                    if (rf.inkSlot && rf.inkSlot.active) anyInk = true;
                }
                rf.wearRatio = rf.maxHp > 0 ? Math.max(0, Math.min(1, 1 - rf.hp / rf.maxHp)) : 1;
            }
        }
        const hasAny = activeCount > 0;
        ent.hasArmor = hasAny;
        ent.isArmored = hasAny;
        ent.armor = hasAny ? (totalHp / activeCount) : 0;
        ent._hasActiveArmorInk = anyInk;
        return hasAny;
    }

    function _cloneInkSlot(s) {
        if (!s || !s.active) return _createInkDecalSlot();
        return {
            active: true,
            holdTimer: s.holdTimer,
            dissolveTimer: s.dissolveTimer,
            variant: s.variant || 0,
            seed: s.seed || 0,
            angleOffset: s.angleOffset || 0,
            slideDir: s.slideDir || 1,
            bleedSpawned: true,
            bleedEmittedCount: 6
        };
    }

    function _cloneArmorSlot(a) {
        if (!a || !(a.hp > 0)) return createArmorSlot(0, a && a.maxHp ? a.maxHp : 100);
        return {
            hp: a.hp,
            maxHp: a.maxHp || 100,
            wearRatio: a.maxHp > 0 ? Math.max(0, Math.min(1, 1 - a.hp / a.maxHp)) : 1,
            damageFlash: 0,
            seed: a.seed || 0,
            inkSlot: _cloneInkSlot(a.inkSlot)
        };
    }

    function cloneVisualVariantForPart(victim, hasHead, startNodeIndex = 0) {
        ensureEntityVisualVariant(victim);
        const src = victim.visualVariant || {};
        const isVictimInjured = Boolean(
            victim.wasInjured ||
            (typeof victim.isInjured === 'boolean' ? victim.isInjured : false) ||
            victim.isHurt ||
            victim.isHealing === 1 ||
            (typeof victim.maxHealth === 'number' && victim.maxHealth > 1 && victim.health < victim.maxHealth) ||
            (typeof victim.maxTargetSegments === 'number' && victim.nodes && victim.nodes.length < Math.floor(victim.maxTargetSegments)) ||
            (typeof victim.isInjured === 'function' ? victim.isInjured() : false)
        );
        let clonedInkedSegments = null;
        if (victim && victim.inkedSegments && victim.inkedSegments.length > 0) {
            const srcInk = victim.inkedSegments;
            const startIdx = Math.max(0, startNodeIndex | 0);
            let anyActive = false;
            for (let i = startIdx; i < srcInk.length; i++) {
                if (srcInk[i] && srcInk[i].active) { anyActive = true; break; }
            }
            if (anyActive) {
                clonedInkedSegments = [];
                for (let i = startIdx; i < srcInk.length; i++) {
                    const s = srcInk[i];
                    clonedInkedSegments.push(s && s.active ? {
                        active: true,
                        holdTimer: s.holdTimer,
                        dissolveTimer: s.dissolveTimer,
                        variant: s.variant || 0,
                        seed: s.seed || 0,
                        angleOffset: s.angleOffset || 0,
                        slideDir: s.slideDir || 1,
                        bleedSpawned: true
                    } : {
                        active: false,
                        holdTimer: 0,
                        dissolveTimer: 0,
                        variant: 0,
                        seed: 0,
                        angleOffset: 0,
                        slideDir: 1,
                        bleedSpawned: true
                    });
                }
            }
        }
        let clonedInkedFlippers = null;
        if (victim && victim.inkedFlippers) {
            const lf = victim.inkedFlippers.left;
            const rf = victim.inkedFlippers.right;
            if ((lf && lf.active) || (rf && rf.active)) {
                clonedInkedFlippers = {
                    left: (lf && lf.active) ? {
                        active: true, holdTimer: lf.holdTimer, dissolveTimer: lf.dissolveTimer,
                        variant: lf.variant || 0, seed: lf.seed || 0, angleOffset: lf.angleOffset || 0,
                        slideDir: lf.slideDir || 1, bleedSpawned: true, bleedEmittedCount: 6
                    } : { active: false, holdTimer: 0, dissolveTimer: 0, variant: 0, seed: 0, angleOffset: 0, slideDir: 1, bleedSpawned: true, bleedEmittedCount: 6 },
                    right: (rf && rf.active) ? {
                        active: true, holdTimer: rf.holdTimer, dissolveTimer: rf.dissolveTimer,
                        variant: rf.variant || 0, seed: rf.seed || 0, angleOffset: rf.angleOffset || 0,
                        slideDir: rf.slideDir || 1, bleedSpawned: true, bleedEmittedCount: 6
                    } : { active: false, holdTimer: 0, dissolveTimer: 0, variant: 0, seed: 0, angleOffset: 0, slideDir: 1, bleedSpawned: true, bleedEmittedCount: 6 }
                };
            }
        }
        const liveDaze = Math.max(0, Math.min(100, Number(victim.dazeValue) || 0));
        const deathDaze = Math.max(0, Math.min(100, Number(victim._deathDazeValue) || 0));
        const dazeAtDeath = (victim.isDead && liveDaze <= 0 && deathDaze > 0) ? deathDaze : liveDaze;
        const dazeCloseAtDeath = (victim.isDead && liveDaze <= 0 && typeof victim._deathDazeEyeClosure === 'number')
            ? Math.max(0, Math.min(1, victim._deathDazeEyeClosure))
            : ((typeof victim.dazeEyeClosure === 'number')
                ? Math.max(0, Math.min(1, victim.dazeEyeClosure))
                : (dazeAtDeath >= 80 ? 1.0 : (dazeAtDeath <= 30 ? 0.0 : (dazeAtDeath - 30.0) / 50.0)));
        const wasDazedFaceAtDeath = Boolean(
            (victim.isDead && liveDaze <= 0 ? victim._deathWasDazedFace : victim.isDazedFaceActive) ||
            dazeAtDeath >= 50
        );
        let clonedSegmentArmor = null;
        if (victim && Array.isArray(victim.segmentArmor) && victim.segmentArmor.length > 0) {
            const startIdx = Math.max(0, startNodeIndex | 0);
            let anyArm = false;
            for (let i = startIdx; i < victim.segmentArmor.length; i++) {
                if (victim.segmentArmor[i] && victim.segmentArmor[i].hp > 0) { anyArm = true; break; }
            }
            if (anyArm) {
                clonedSegmentArmor = [];
                for (let i = startIdx; i < victim.segmentArmor.length; i++) {
                    clonedSegmentArmor.push(_cloneArmorSlot(victim.segmentArmor[i]));
                }
            }
        }
        let clonedFlipperArmor = null;
        if (victim && victim.flipperArmor) {
            const la = victim.flipperArmor.left;
            const ra = victim.flipperArmor.right;
            if ((la && la.hp > 0) || (ra && ra.hp > 0)) {
                clonedFlipperArmor = {
                    left: _cloneArmorSlot(la),
                    right: _cloneArmorSlot(ra)
                };
            }
        }
        const cloned = {
            wasInjured: isVictimInjured,
            roboHeadStyle: src.roboHeadStyle !== undefined ? src.roboHeadStyle : 0,
            hasAngler: Boolean(hasHead && src.hasAngler),
            isAnglerActive: Boolean(src.isAnglerActive),
            faceDecal: src.faceDecal || 0,
            shadingVariant: src.shadingVariant !== undefined ? src.shadingVariant : 0,
            hatType: hasHead ? (src.hatType || 0) : 0,
            capeType: src.capeType || 0,
            hasTailBand: src.hasTailBand || false,
            scars: src.scars ? src.scars.map(s => ({ ...s })) : [],
            anglerNodes: null,
            mothershipAntennaNodes: null,
            mothershipAlert: Boolean(victim.isAlert),
            isZombie: Boolean(victim.isZombie),
            zombieProfile: victim.zombieProfile || null,
            zombieTuskStyle: victim.zombieTuskStyle !== undefined ? victim.zombieTuskStyle : (src.zombieTuskStyle !== undefined ? src.zombieTuskStyle : 0),
            hasTusk: (victim.hasTusk !== false),
            tuskDecalDisplayLevel: victim.tuskDecalDisplayLevel || 0,
            tuskStainColors: victim.tuskStainColors ? [...victim.tuskStainColors] : [],
            latestPlasteredColor: victim.latestPlasteredColor || null,
            jerseyNumber: victim.jerseyNumber !== undefined ? victim.jerseyNumber : (src.jerseyNumber !== undefined ? src.jerseyNumber : null),
            jerseyTeam: victim.jerseyTeam !== undefined ? victim.jerseyTeam : (src.jerseyTeam !== undefined ? src.jerseyTeam : (victim.team || 1)),
            finAngleLeft: (typeof victim.finAngleLeft === 'number') ? victim.finAngleLeft : 1.57,
            finAngleRight: (typeof victim.finAngleRight === 'number') ? victim.finAngleRight : 1.57,
            finVelLeft: (typeof victim.finVelLeft === 'number') ? victim.finVelLeft : 0,
            finVelRight: (typeof victim.finVelRight === 'number') ? victim.finVelRight : 0,
            dazeValueAtDeath: hasHead ? dazeAtDeath : 0,
            dazeEyeClosure: hasHead ? dazeCloseAtDeath : 0,
            hasDazedEyes: hasHead ? Boolean(wasDazedFaceAtDeath || dazeCloseAtDeath > 0.01) : false,
            inkedSegments: clonedInkedSegments,
            inkedFlippers: clonedInkedFlippers,
            segmentArmor: clonedSegmentArmor,
            flipperArmor: clonedFlipperArmor,
            damagedCutIndex: (typeof victim.damagedCutIndex === 'number' && Number.isFinite(victim.damagedCutIndex))
                ? (victim.damagedCutIndex - Math.max(0, startNodeIndex | 0))
                : null,
            flippers: (victim.flippers ? {
                left: victim.flippers.left ? {
                    hp: (typeof victim.flippers.left.hp === 'number' && Number.isFinite(victim.flippers.left.hp)) ? victim.flippers.left.hp : 100,
                    maxHp: (typeof victim.flippers.left.maxHp === 'number' && victim.flippers.left.maxHp > 0) ? victim.flippers.left.maxHp : 100,
                    severed: Boolean(victim.flippers.left.severed || victim.flippers.left.hp <= 0),
                    regrowAnim: 1.0,
                    damageFlash: 0.0
                } : null,
                right: victim.flippers.right ? {
                    hp: (typeof victim.flippers.right.hp === 'number' && Number.isFinite(victim.flippers.right.hp)) ? victim.flippers.right.hp : 100,
                    maxHp: (typeof victim.flippers.right.maxHp === 'number' && victim.flippers.right.maxHp > 0) ? victim.flippers.right.maxHp : 100,
                    severed: Boolean(victim.flippers.right.severed || victim.flippers.right.hp <= 0),
                    regrowAnim: 1.0,
                    damageFlash: 0.0
                } : null
            } : null)
        };

        if (hasHead && victim.isRobo && src.hasAngler && src.anglerNodes && src.anglerNodes.length > 0) {
            cloned.anglerNodes = src.anglerNodes.map(n => ({
                x: n.x,
                y: n.y,
                vx: (n.vx || 0) + victim.vx * 0.4,
                vy: (n.vy || 0) + victim.vy * 0.4
            }));
        }

        if (hasHead && victim.isMothership && victim.antennaNodes && victim.antennaNodes.length > 0) {
            cloned.mothershipAntennaNodes = victim.antennaNodes.map(n => ({
                x: n.x,
                y: n.y,
                vx: (n.vx || 0) + victim.vx * 0.4,
                vy: (n.vy || 0) + victim.vy * 0.4
            }));
        }
        return cloned;
    }

    const exportsObj = {
        shouldShowGibsFor,
        generateGibProfile,
        generateSegmentProfiles,
        ensureEntityVisualVariant,
        updateRoboAnglerStalk,
        createEquipmentWearProfile,
        syncEquipmentWearProfile,
        createArmorSlot,
        ensureEntityArmorSlots,
        syncEntityArmorSummary,
        cloneVisualVariantForPart
    };

    if (typeof window !== 'undefined') Object.assign(window, exportsObj);
    if (typeof globalThis !== 'undefined') Object.assign(globalThis, exportsObj);
    if (root && root !== globalThis) Object.assign(root, exportsObj);
    if (typeof module === 'object' && module.exports) module.exports = exportsObj;
}(typeof self !== 'undefined' ? self : this));
