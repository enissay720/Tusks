/**
 * js/grabbable/weapon_archetypes.js
 * Weapon archetypes table & whale body length helper.
 * Part of the @grabbable module group (split from js/grabbable_items.js).
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : root));
    } else {
        factory(root);
    }
}(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this), function (root) {
    'use strict';
    const _g = root._GrabbableNS;

    const DEFAULT_WHALE_BODY_LENGTH = 120.0;

    function getWhaleBodyLength(whale) {
        if (!whale) return DEFAULT_WHALE_BODY_LENGTH;
        if (typeof whale.getBodyLength === 'function') {
            const custom = whale.getBodyLength();
            if (typeof custom === 'number' && Number.isFinite(custom) && custom > 10) return custom;
        }
        const segCount = Math.max(2, Number(whale.maxTargetSegments) || (typeof advBaseSegments !== 'undefined' ? advBaseSegments : 11));
        const segDist = Math.max(4, Number(whale.segmentDist) || (typeof advSegmentSpacing !== 'undefined' ? advSegmentSpacing : 12));
        return (segCount - 1) * segDist;
    }


    const WEAPON_ARCHETYPES = {
        sword: {
            id: 'sword',
            label: 'Sword',
            category: 'weapon',
            lengthRatio: 0.75,
            physicsMode: 'rigid_flipper',
            mass: 1.0,
            baseRadius: 7.5,
            maxDurability: 150,
            staminaCostPerSec: 4.0,
            strikeStaminaCost: 6.0,
            clashStaminaCost: 5.0,
            throwStaminaCost: 0.0,
            turnMultiplier: 1.10, // +10% turning bonus
            mobilityMultiplier: 0.96, // light held blade drag
            rotationalForceMult: 1.55,
            knockbackMult: 0.45,
            concussiveMult: 0.40,
            clashForceMult: 0.85,
            baseDamage: 30,
            slashBaseDamage: 30,
            slashMaxDamage: 70,
            stabBaseDamage: 50,
            stabDmgMin: 50,
            stabDmgMax: 150,
            clashDmgMin: 20,
            clashDmgMax: 50,
            slashDmgMin: 30,
            slashDmgMax: 70,
            slashNeighborMult: 0.5,
            sliceClipMin: 1 / 6,
            sliceClipMax: 1 / 2,
            stabSpeedMin: 190,
            stabSpeedMax: 680,
            clashSpeedMin: 70,
            clashSpeedMax: 520,
            slashSpeedMin: 110,
            slashSpeedMax: 680,
            sliceMinSpeed: 110,
            sliceMinStrength: 0.0,
            sliceDurationMin: 0.08,
            sliceDurationMax: 0.18,
            impaleSpeedThreshold: 190,
            minStrikeSpeed: 70,
            armorDamageMult: 0.70,
            shieldDamageMult: 0.70,
            weaponDamageMult: 1.0,
            weaponBreakMult: 0.55,
            armorBreakMult: 1.0,
            shieldBreakMult: 1.0,
            armorSlashMaxDmg: 40,
            armorStabMaxDmg: 100,
            armorClashMaxDmg: 20,
            stabDamageMult: 1.0,
            canImpale: true,
            impaleKillsUnarmored: true,
            canSlash: true,
            canSliceExposed: true,
            canBashHeadOn: false,
            canBypassShieldOnFlank: false,
            aoeRadius: 0,
            multiSegmentHits: false,
            flipperSpringK: 1060,
            flipperDampingK: 48,
            gripRatio: 0.14,
            comRatio: 0.34,
            holdOutwardAngle: 0.52,
            swingInertia: 0.62,
            inertia: 1.1,
            swingTorque: 47.0,
            startAccelBoost: 0.45,
            maxAngularVel: 12.5,
            angularDamping: 4.2,
            clashRestitution: 0.18,
            followThroughCarry: 0.35,
            armTorqueK: 92,
            armLinDamp: 6.4,
            armWaterDrag: 1.3,
            maxArmAngVel: 15.0,
            whaleRecoilScale: 0.24,
            wristSpringK: 128,
            wristDampK: 9.2,
            wristWaterDrag: 1.2,
            wristMaxSlackRad: 1.05,
            wristGripStiffness: 484,
            wristGripDamping: 44.0,
            wristPressureDecay: 14.0,
            maxSwingAngVel: 17.5,
            gripAccelScale: 0.0035,
            headDragScale: 0.008,
            inertiaLinPullScale: 0.014,
            inertiaBodySpinScale: 0.032,
            bodyPullFactor: 0.28
        },
        axe: {
            id: 'axe',
            label: 'Axe',
            category: 'weapon',
            lengthRatio: 0.792, // +20% longer haft (from 0.66)
            physicsMode: 'rigid_flipper',
            mass: 1.98,
            baseRadius: 12.65, // +10% bigger (from 11.5)
            maxDurability: 225,
            staminaCostPerSec: 8.1, // -10% from 9.0
            strikeStaminaCost: 12.6, // -10% from 14.0
            clashStaminaCost: 10.8, // -10% from 12.0
            throwStaminaCost: 0.0,
            turnMultiplier: 1.0, // no hardcoded turn penalty
            mobilityMultiplier: 0.91, // noticeable heavy axe drag
            rotationalForceMult: 1.25,
            knockbackMult: 1.40,
            concussiveMult: 1.30,
            clashForceMult: 1.35,
            baseDamage: 40,
            slashBaseDamage: 40,
            slashMaxDamage: 150,
            stabBaseDamage: 0,
            slashDmgMin: 40,
            slashDmgMax: 150,
            slashSpeedMin: 85,
            slashSpeedMax: 650,
            maxDirectSegments: 2,
            splashFirstMult: 0.25,
            splashSecondMult: 0.125,
            sliceClipMin: 1 / 12,
            sliceClipMax: 1 / 4,
            sliceDurationMin: 0.04,
            sliceDurationMax: 0.09,
            impaleSpeedThreshold: 260,
            minStrikeSpeed: 85,
            armorDamageMult: 0.80, // 80% of normal damage to armor
            shieldDamageMult: 0.80, // 80% of normal damage to shields
            weaponDamageMult: 1.15, // +15% weapon clash bonus
            weaponBreakMult: 1.15,
            armorBreakMult: 1.0,
            shieldBreakMult: 1.0,
            armorStrikeMaxDmg: 40,
            stabDamageMult: 0.0, // straight-on pokes deal zero damage — must swing sideways
            canImpale: false,
            impaleKillsUnarmored: false,
            canSlash: true,
            canSliceExposed: true,
            canBashHeadOn: false,
            canBypassShieldOnFlank: false,
            aoeRadius: 17.6, // +10% bigger (from 16)
            multiSegmentHits: false,
            flipperSpringK: 820,
            flipperDampingK: 44,
            gripRatio: 0.14,
            comRatio: 0.78, // distinctly top-heavy head far from the grip
            holdOutwardAngle: 0.54,
            swingInertia: 1.45,
            inertia: 2.31,
            swingTorque: 51.48, // +10% from 46.8
            startAccelBoost: 1.20,
            maxAngularVel: 10.12, // +10% from 9.2
            angularDamping: 3.1,
            clashRestitution: 0.14,
            followThroughCarry: 0.50,
            armTorqueK: 129.8, // +10% from 118
            armLinDamp: 4.4,
            armWaterDrag: 1.15,
            maxArmAngVel: 15.0,
            whaleRecoilScale: 0.68,
            wristSpringK: 107.8, // +10% from 98
            wristDampK: 4.2,
            wristWaterDrag: 1.10,
            wristMaxSlackRad: 1.05,
            wristGripStiffness: 196,
            wristGripDamping: 28.0,
            wristPressureDecay: 12.0,
            maxSwingAngVel: 18.0,
            gripAccelScale: 0.0085,
            headDragScale: 0.016,
            inertiaLinPullScale: 0.022,
            inertiaBodySpinScale: 0.052,
            bodyPullFactor: 0.495 // -10% from 0.55
        },
        mace: {
            id: 'mace',
            label: 'Mace / Flail',
            category: 'weapon',
            lengthRatio: 0.60, // 6-link chain length is 60% of whale length (0.10 per link)
            physicsMode: 'matter_js_flail',
            mass: 2.85,
            baseRadius: 13.5,
            maxDurability: 250,
            staminaCostPerSec: 20.0, // immense stamina cost
            strikeStaminaCost: 28.0,
            clashStaminaCost: 24.0,
            throwStaminaCost: 0.0,
            turnMultiplier: 0.84, // heavy and slow
            mobilityMultiplier: 0.82,
            rotationalForceMult: 0.75,
            knockbackMult: 2.65,
            concussiveMult: 2.50,
            clashForceMult: 2.40,
            baseDamage: 30,
            slashBaseDamage: 0,
            slashMaxDamage: 0,
            stabBaseDamage: 0,
            hitDmgMin: 30,
            hitDmgMax: 200,
            hitSpeedMin: 123.5, // +30% speed requirement (from 95)
            hitSpeedMax: 884,   // +30% speed requirement (from 680)
            maxAffectedSegments: 3,
            secondaryMult: 1 / 3,
            impaleSpeedThreshold: 9999,
            minStrikeSpeed: 95,
            armorDamageMult: 0.80, // 80% of normal damage to armor
            shieldDamageMult: 0.80, // 80% of normal damage to shields
            weaponDamageMult: 1.30, // +30% weapon clash bonus
            weaponBreakMult: 2.25,
            armorBreakMult: 1.0,
            shieldBreakMult: 1.0,
            armorStrikeMaxDmg: 50,
            stabDamageMult: 0.0,
            canImpale: false,
            impaleKillsUnarmored: false,
            canSlash: false,
            canSliceExposed: false,
            canBashHeadOn: false,
            canBypassShieldOnFlank: true,
            shieldBypassArcDot: 0.42, // swings wrapping around frontal guard bypass shield
            aoeRadius: 42,
            multiSegmentHits: true,
            flipperSpringK: 520,
            flipperDampingK: 38,
            gripRatio: 0.16,
            holdOutwardAngle: 0.56,
            swingInertia: 1.66,
            inertia: 2.8,
            swingTorque: 51.09, // +30% from 39.3
            maxAngularVel: 7.6,
            angularDamping: 2.6,
            clashRestitution: 0.12,
            followThroughCarry: 0.60,
            armTorqueK: 145.6, // +30% from 112
            armLinDamp: 3.45,
            armWaterDrag: 0.86,
            maxArmAngVel: 12.6,
            headMass: 5.04,
            flailBodySpinTransfer: 0.18,
            inertiaLinPullScale: 0.032,
            inertiaBodySpinScale: 0.075,
            inertiaFlipperPullScale: 0.16,
            whaleRecoilScale: 0.65,
            wristSpringK: 42,
            wristDampK: 5.4,
            wristWaterDrag: 3.0,
            wristMaxSlackRad: 0.95,
            wristGripStiffness: 169,
            wristGripDamping: 26.0,
            wristPressureDecay: 12.0,
            maxSwingAngVel: 9.0,
            bodyPullFactor: 0.65
        },
        trident: {
            id: 'trident',
            label: 'Trident',
            category: 'trident',
            lengthRatio: 0.62,
            physicsMode: 'ballistic_projectile',
            mass: 1.15,
            baseRadius: 9.0,
            maxDurability: 90,
            staminaCostPerSec: 0.0,
            strikeStaminaCost: 8.0,
            clashStaminaCost: 8.0,
            throwStaminaCost: 18.0,
            turnMultiplier: 0.95,
            mobilityMultiplier: 0.94,
            rotationalForceMult: 1.0,
            knockbackMult: 1.05,
            concussiveMult: 0.85,
            clashForceMult: 0.90,
            baseDamage: 52,
            slashBaseDamage: 24,
            slashMaxDamage: 52,
            stabBaseDamage: 68,
            impaleSpeedThreshold: 220,
            minStrikeSpeed: 80,
            armorDamageMult: 0.55,
            shieldDamageMult: 0.55,
            weaponBreakMult: 0.65,
            armorBreakMult: 0.85,
            shieldBreakMult: 0.60,
            stabDamageMult: 1.0,
            canImpale: false,
            impaleKillsUnarmored: false,
            canSlash: false,
            canSliceExposed: false,
            canBashHeadOn: false,
            canBypassShieldOnFlank: false,
            aoeRadius: 0,
            multiSegmentHits: false,
            armorPenetrationSpeedThreshold: 680,
            armorPenetrationChargeThreshold: 0.45,
            armorPenetrationDamageMult: 1.20,
            gripRatio: 0.42,
            holdOutwardAngle: 0.50,
            swingInertia: 0.72,
            inertia: 1.3,
            swingTorque: 42.0,
            maxAngularVel: 11.2,
            angularDamping: 3.8,
            clashRestitution: 0.20,
            followThroughCarry: 0.38,
            armTorqueK: 82,
            armLinDamp: 9.0,
            armWaterDrag: 2.0,
            maxArmAngVel: 12.0,
            whaleRecoilScale: 0.28,
            wristSpringK: 92,
            wristDampK: 10.2,
            wristWaterDrag: 1.8,
            wristMaxSlackRad: 1.22,
            wristGripStiffness: 361,
            wristGripDamping: 38.0,
            wristPressureDecay: 14.0,
            maxSwingAngVel: 13.5,
            bodyPullFactor: 0.36
        },
        javelin: {
            id: 'javelin',
            label: 'Javelin',
            category: 'javelin',
            lengthRatio: 0.66,
            physicsMode: 'ballistic_projectile',
            mass: 0.95,
            baseRadius: 6.5,
            maxDurability: 80,
            staminaCostPerSec: 0.0,
            strikeStaminaCost: 6.0,
            clashStaminaCost: 6.0,
            throwStaminaCost: 15.0,
            turnMultiplier: 0.98,
            mobilityMultiplier: 0.96,
            rotationalForceMult: 1.0,
            knockbackMult: 0.90,
            concussiveMult: 0.70,
            clashForceMult: 0.75,
            baseDamage: 46,
            slashBaseDamage: 20,
            slashMaxDamage: 44,
            stabBaseDamage: 72,
            impaleSpeedThreshold: 200,
            minStrikeSpeed: 75,
            armorDamageMult: 0.50,
            shieldDamageMult: 0.50,
            weaponBreakMult: 0.55,
            armorBreakMult: 0.80,
            shieldBreakMult: 0.50,
            stabDamageMult: 1.0,
            canImpale: false,
            impaleKillsUnarmored: false,
            canSlash: false,
            canSliceExposed: false,
            canBashHeadOn: false,
            canBypassShieldOnFlank: false,
            aoeRadius: 0,
            multiSegmentHits: false,
            armorPenetrationSpeedThreshold: 620,
            armorPenetrationChargeThreshold: 0.40,
            armorPenetrationDamageMult: 1.30,
            gripRatio: 0.42,
            holdOutwardAngle: 0.50,
            swingInertia: 0.54,
            inertia: 0.92,
            swingTorque: 50.4,
            maxAngularVel: 13.5,
            angularDamping: 4.5,
            clashRestitution: 0.20,
            followThroughCarry: 0.30,
            armTorqueK: 104,
            armLinDamp: 10.2,
            armWaterDrag: 1.6,
            maxArmAngVel: 15.0,
            whaleRecoilScale: 0.18,
            wristSpringK: 124,
            wristDampK: 12.2,
            wristWaterDrag: 1.4,
            wristMaxSlackRad: 1.22,
            wristGripStiffness: 576,
            wristGripDamping: 48.0,
            wristPressureDecay: 15.0,
            maxSwingAngVel: 17.5,
            bodyPullFactor: 0.36
        }
    };

    /**
     * In-house Matter.js-compatible rigid-body + distance-constraint chain physics solver
     * for Mace / Flail weapons. Strictly does NOT use js/rapier_rope.js or Rapier2D.
     * Pre-allocates bodies, constraints, and node views for zero-allocation hot loops.
     */

    // Share internals across @grabbable submodules
    _g.DEFAULT_WHALE_BODY_LENGTH = DEFAULT_WHALE_BODY_LENGTH;
    _g.getWhaleBodyLength = getWhaleBodyLength;
    _g.WEAPON_ARCHETYPES = WEAPON_ARCHETYPES;

    // Public global exports
    root.DEFAULT_WHALE_BODY_LENGTH = DEFAULT_WHALE_BODY_LENGTH;
    root.getWhaleBodyLength = getWhaleBodyLength;
    root.WEAPON_ARCHETYPES = WEAPON_ARCHETYPES;

    return {
        DEFAULT_WHALE_BODY_LENGTH,
        getWhaleBodyLength,
        WEAPON_ARCHETYPES
    };
}));
