/**
 * js/grabbable_items.js
 * Grabbable items update loop, grab trigger & public export facade.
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
    const {
        getFreeFlipperSide,
        getClosestFreeFlipperForItem,
        MINI_MINE_BASE_RADIUS,
        MINI_MINE_INK_BLIND_THRESHOLD,
        _getItemsArray,
        getApproachRangeForWhale,
        selectGrabbableCandidate
    } = _g;

    function tryPlayerGrabActiveItem(whale, inpOverride, requiredSide) {
        if (!whale || whale.isDead || whale.heldDodgeball) return false;
        const cand = selectGrabbableCandidate(whale, _getItemsArray(), inpOverride);
        if (!cand) return false;
        if (cand.isArmorClump) {
            return cand.grab(whale);
        }
        if (getFreeFlipperSide(whale) === null) return false;
        if (typeof whale.hasUsableFlipper === 'function' && !whale.hasUsableFlipper()) return false;
        const targetSide = getClosestFreeFlipperForItem(whale, cand);
        if (!targetSide) return false;
        if (requiredSide === 'left' || requiredSide === 'right') {
            if (targetSide !== requiredSide) return false;
        }
        return cand.grab(whale, targetSide);
    }


    let _anyWhaleMineScared = false;

    const _armedMiniMinesScratch = [];

    const _MINI_MINE_SCARED_RADIUS = 600.0;

    const _MINI_MINE_SCARED_RADIUS_SQ = _MINI_MINE_SCARED_RADIUS * _MINI_MINE_SCARED_RADIUS;


    function _updateWhaleMineScaredEyes(dt, list) {
        _armedMiniMinesScratch.length = 0;
        if (list && list.length > 0) {
            for (let i = 0; i < list.length; i++) {
                const it = list[i];
                if (!it || it.isDead || it.isExploded) continue;
                if (it.isArmed || it.state === 'armed') {
                    _armedMiniMinesScratch.push(it);
                }
            }
        }
        const armedCount = _armedMiniMinesScratch.length;
        if (armedCount === 0 && !_anyWhaleMineScared) return;
        if (typeof entities === 'undefined' || !Array.isArray(entities) || entities.length === 0) {
            _armedMiniMinesScratch.length = 0;
            _anyWhaleMineScared = false;
            return;
        }

        let stillScared = false;
        const rampUp = dt * 12.0;
        const rampDown = dt * 6.0;
        for (let i = 0; i < entities.length; i++) {
            const ent = entities[i];
            if (!ent) continue;
            if (ent.isDead) {
                ent.mineScaredProgress = 0.0;
                continue;
            }
            let nearArmed = false;
            const headInk = (typeof ent.getHeadInkEffectStrength === 'function') ? ent.getHeadInkEffectStrength() : 0.0;
            const isInkBlind = headInk > MINI_MINE_INK_BLIND_THRESHOLD;
            if (armedCount > 0 && !isInkBlind) {
                const ex = ent.x;
                const ey = ent.y;
                for (let j = 0; j < armedCount; j++) {
                    const m = _armedMiniMinesScratch[j];
                    const dx = ex - m.x;
                    if (dx >= _MINI_MINE_SCARED_RADIUS || dx <= -_MINI_MINE_SCARED_RADIUS) continue;
                    const dy = ey - m.y;
                    if (dy >= _MINI_MINE_SCARED_RADIUS || dy <= -_MINI_MINE_SCARED_RADIUS) continue;
                    if (dx * dx + dy * dy < _MINI_MINE_SCARED_RADIUS_SQ) {
                        nearArmed = true;
                        break;
                    }
                }
            }
            const cur = ent.mineScaredProgress || 0.0;
            if (nearArmed) {
                const next = Math.min(1.0, cur + rampUp);
                ent.mineScaredProgress = next;
                stillScared = true;
            } else if (cur > 0.001) {
                const next = Math.max(0.0, cur - rampDown);
                ent.mineScaredProgress = next;
                if (next > 0.001) stillScared = true;
            } else {
                ent.mineScaredProgress = 0.0;
            }
        }
        _armedMiniMinesScratch.length = 0;
        _anyWhaleMineScared = stillScared;
    }


    function updateGrabbableItems(dt) {
        const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
        _g._globalItemTime += safeDt;

        const list = _getItemsArray();
        if (!list || list.length === 0) {
            if (typeof root !== 'undefined') root.activeGrabCandidate = null;
            if (typeof globalThis !== 'undefined') globalThis.activeGrabCandidate = null;
            if (_anyWhaleMineScared) _updateWhaleMineScaredEyes(safeDt, null);
            return;
        }

        const p = (typeof player !== 'undefined' && player && !player.isDead) ? player : null;
        const menuOpenNow = (typeof isSettingsOpen === 'function' && isSettingsOpen());
        const approachRange = p ? (getApproachRangeForWhale(p) + (p.baseWidth || 27.8) * 0.92) : 0;
        const activeCand = (p && !menuOpenNow) ? selectGrabbableCandidate(p, list) : null;

        if (typeof root !== 'undefined') root.activeGrabCandidate = activeCand;
        if (typeof globalThis !== 'undefined') globalThis.activeGrabCandidate = activeCand;

        let write = 0;
        for (let i = 0; i < list.length; i++) {
            const item = list[i];
            if (!item || item.isDead) continue;

            if (p && item.state === 'idle_world') {
                const dx = item.x - p.x;
                const dy = item.y - p.y;
                const aR = approachRange + (item.radius || MINI_MINE_BASE_RADIUS);
                item.isApproached = (dx <= aR && dx >= -aR && dy <= aR && dy >= -aR && Math.sqrt(dx * dx + dy * dy) <= aR);
                item.isGrabCandidate = (item === activeCand);
                item.promptFlipperSide = (item === activeCand) ? getClosestFreeFlipperForItem(p, item) : null;
            } else {
                item.isApproached = false;
                item.isGrabCandidate = false;
                item.promptFlipperSide = null;
            }

            item.update(safeDt);
            if (!item.isDead) {
                list[write++] = item;
            }
        }
        list.length = write;
        _updateWhaleMineScaredEyes(safeDt, list);
    }

    root.tryPlayerGrabActiveItem = tryPlayerGrabActiveItem;
    root.updateGrabbableItems = updateGrabbableItems;
    if (typeof root.activeGrabCandidate === 'undefined') root.activeGrabCandidate = null;

    return {
        GRABBABLE_ITEM_TYPES: root.GRABBABLE_ITEM_TYPES,
        GRABBABLE_CATEGORIES: root.GRABBABLE_CATEGORIES,
        isGrabbableCategory: root.isGrabbableCategory,
        isWeaponCategory: root.isWeaponCategory,
        isShieldCategory: root.isShieldCategory,
        isArmorClumpCategory: root.isArmorClumpCategory,
        isGrabbableGroundObject: root.isGrabbableGroundObject,
        getEquipmentScaleForLevel: root.getEquipmentScaleForLevel,
        getEquipmentCombatMassFavor: root.getEquipmentCombatMassFavor,
        getFreeFlipperSide: root.getFreeFlipperSide,
        getClosestFreeFlipperForItem: root.getClosestFreeFlipperForItem,
        registerGrabbableItemType: root.registerGrabbableItemType,
        getGrabbableItemTypes: root.getGrabbableItemTypes,
        GrabbableItem: root.GrabbableItem,
        MiniMine: root.MiniMine,
        spawnGrabbableItem: root.spawnGrabbableItem,
        spawnMiniMine: root.spawnMiniMine,
        getWhaleFlipperWorldPos: root.getWhaleFlipperWorldPos,
        getGrabRangeForWhale: root.getGrabRangeForWhale,
        getApproachRangeForWhale: root.getApproachRangeForWhale,
        setGrabbableViewTransform: root.setGrabbableViewTransform,
        getGrabbableItemCursorCollisionConfig: root.getGrabbableItemCursorCollisionConfig,
        castGrabbableItemAimRay: root.castGrabbableItemAimRay,
        selectGrabbableCandidate: root.selectGrabbableCandidate,
        tryPlayerGrabActiveItem: root.tryPlayerGrabActiveItem,
        updateGrabbableItems: root.updateGrabbableItems,
        renderPixiGrabbableItemShadows: root.renderPixiGrabbableItemShadows,
        renderPixiGrabbableItems: root.renderPixiGrabbableItems,
        MINI_MINE_FUSE_SEC: root.MINI_MINE_FUSE_SEC,
        MINI_MINE_POWER_SCALE: root.MINI_MINE_POWER_SCALE,
        MINI_MINE_YELLOW_SPEED_THRESHOLD: root.MINI_MINE_YELLOW_SPEED_THRESHOLD,
        GRAB_RANGE_TUSK_MULTIPLIER: root.GRAB_RANGE_TUSK_MULTIPLIER,
        ITEM_MAX_CHARGE: root.ITEM_MAX_CHARGE,
        ITEM_CHARGE_SPEED_MULT: root.ITEM_CHARGE_SPEED_MULT,
        DEFAULT_WHALE_BODY_LENGTH: root.DEFAULT_WHALE_BODY_LENGTH,
        WEAPON_ARCHETYPES: root.WEAPON_ARCHETYPES,
        getWhaleBodyLength: root.getWhaleBodyLength,
        MatterFlailChain: root.MatterFlailChain,
        WeaponItem: root.WeaponItem,
        SwordWeapon: root.SwordWeapon,
        AxeWeapon: root.AxeWeapon,
        MaceFlailWeapon: root.MaceFlailWeapon,
        TridentWeapon: root.TridentWeapon,
        JavelinWeapon: root.JavelinWeapon,
        spawnSword: root.spawnSword,
        spawnAxe: root.spawnAxe,
        spawnMace: root.spawnMace,
        spawnFlail: root.spawnFlail,
        spawnTrident: root.spawnTrident,
        spawnJavelin: root.spawnJavelin,
        getWeaponSegmentLine: root.getWeaponSegmentLine,
        SHIELD_CONFIG: root.SHIELD_CONFIG,
        ShieldItem: root.ShieldItem,
        spawnShield: root.spawnShield,
        getShieldSegmentLine: root.getShieldSegmentLine,
        ARMOR_CLUMP_CONFIG: root.ARMOR_CLUMP_CONFIG,
        ArmorClumpItem: root.ArmorClumpItem,
        spawnArmorClump: root.spawnArmorClump
    };
}));
