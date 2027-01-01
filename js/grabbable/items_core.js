/**
 * js/grabbable/items_core.js
 * Grabbable items core constants, registry, flipper/grab helpers, raycast & candidate selection.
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
    if (!root._GrabbableNS) root._GrabbableNS = {};
    const _g = root._GrabbableNS;
    _g._viewX = 0;
    _g._viewY = 0;
    _g._viewScale = 1.0;
    _g._hasViewTransform = false;
    _g._nextItemId = 1;
    _g._globalItemTime = 0;

    const GRAB_RANGE_TUSK_MULTIPLIER = 1.4;

    const APPROACH_RANGE_TUSK_MULTIPLIER = 2.6;

    // Milestone 4: All weapons, shields, tridents, armor clumps, and throwables on the ground are grabbable.

    const GRABBABLE_CATEGORIES = ['throwable', 'weapon', 'shield', 'trident', 'armor_clump', 'wand'];


    function isGrabbableCategory(category) {
        return category === 'throwable' || category === 'weapon' || category === 'shield'
            || category === 'trident' || category === 'armor_clump' || category === 'wand';
    }


    function isWeaponCategory(category) {
        return category === 'weapon' || category === 'trident';
    }


    function isShieldCategory(category) {
        return category === 'shield';
    }


    function isArmorClumpCategory(category) {
        return category === 'armor_clump';
    }


    function isGrabbableGroundObject(item) {
        if (!item || item.isDead || item.state !== 'idle_world') return false;
        if (item.isWeapon || item.isShield || item.isTrident || item.isArmorClump || item.isRubyWand) return true;
        return isGrabbableCategory(item.category || 'throwable');
    }

    /**
     * Zero-allocation AI pickup query respecting slot ownership, face-ink blindness,
     * armor clump equipping, and armed/exploding hazard exclusions.
     */
    function findBestGrabbableForAI(whale, maxDist = 520, itemsList = null) {
        if (!whale || whale.isDead || whale.heldDodgeball) return null;
        if ((whale._aiDisarmLockoutTimer || 0) > 0) return null;
        if (typeof whale.getHeadInkEffectStrength === 'function' && whale.getHeadInkEffectStrength() > 0.15) {
            return null;
        }
        const list = itemsList || _getItemsArray();
        if (!list || list.length === 0) return null;

        const hasFreeFlipper = (getFreeFlipperSide(whale) !== null);
        const curArmor = (typeof whale.getTotalArmorHp === 'function')
            ? whale.getTotalArmorHp()
            : ((typeof whale.armorHp === 'number') ? whale.armorHp : 0);
        const hasWeapon = Boolean(whale.heldWeapon);
        const hasShield = Boolean(whale.heldShield);
        const hasWand = Boolean((whale.leftFlipperItem && whale.leftFlipperItem.isRubyWand) || (whale.rightFlipperItem && whale.rightFlipperItem.isRubyWand));
        const lastDisarmed = whale._aiLastDisarmedItem || null;
        if (lastDisarmed && (!isGrabbableGroundObject(lastDisarmed) || lastDisarmed.isBroken || lastDisarmed.isDead || lastDisarmed.isExploded || lastDisarmed.isArmed)) {
            whale._aiLastDisarmedItem = null;
        }
        const trackedDisarmed = whale._aiLastDisarmedItem || null;
        const lastThrownTrident = whale._aiLastThrownTrident || null;
        if (lastThrownTrident && (lastThrownTrident.isBroken || lastThrownTrident.isDead || (lastThrownTrident.carrier && lastThrownTrident.carrier !== whale))) {
            whale._aiLastThrownTrident = null;
        }
        const trackedTrident = (whale._aiLastThrownTrident && isGrabbableGroundObject(whale._aiLastThrownTrident))
            ? whale._aiLastThrownTrident
            : null;
        const SEVERELY_DAMAGED_RATIO = 0.30;

        const effMaxDist = (trackedTrident && !hasWeapon && !hasWand) ? Math.max(maxDist, 820) : maxDist;
        const maxDistSq = effMaxDist * effMaxDist;
        let bestItem = null;
        let bestScore = 0;

        for (let i = 0; i < list.length; i++) {
            const item = list[i];
            if (!isGrabbableGroundObject(item)) continue;
            if (item.isBroken || item.isExploded || item.isArmed) continue;
            if (item.isArmorClump) {
                if (curArmor >= 80) continue;
            } else if (!hasFreeFlipper) {
                continue;
            }
            if (item.isRubyWand && (item.gemBroken || (typeof item.shotsLeft === 'number' && item.shotsLeft <= 0))) continue;

            const itemLimit = (item === trackedTrident) ? effMaxDist : maxDist;
            const dx = item.x - whale.x;
            if (dx > itemLimit || dx < -itemLimit) continue;
            const dy = item.y - whale.y;
            if (dy > itemLimit || dy < -itemLimit) continue;
            const dSq = dx * dx + dy * dy;
            if (dSq > itemLimit * itemLimit || dSq > maxDistSq) continue;

            const d = Math.sqrt(dSq);
            let value = 0.60;
            if (item.isArmorClump) value = (curArmor < 40) ? 0.90 : 0.65;
            else if (item.isRubyWand) value = hasWand ? 0.35 : 0.88;
            else if (item.isShield) value = hasShield ? 0.25 : 0.86;
            else if (item.isTrident) value = 0.84;
            else if (item.isWeapon) value = hasWeapon ? 0.30 : 0.92;
            else if (item.typeId === 'mini_mine') value = 0.68;

            const durRatio = (typeof item.durability === 'number' && typeof item.maxDurability === 'number' && item.maxDurability > 0)
                ? (item.durability / item.maxDurability)
                : 1.0;

            // Bias toward recovering the bot's own knocked-out item unless it is severely damaged
            if (item === trackedDisarmed) {
                if (durRatio >= SEVERELY_DAMAGED_RATIO) {
                    value *= 1.45;
                } else {
                    value *= 0.65;
                }
            } else if (item === trackedTrident && !hasWeapon && durRatio >= SEVERELY_DAMAGED_RATIO) {
                // Mild recovery bias for the bot's own thrown trident when no better weapon is nearby
                value *= 1.06;
            } else if (durRatio < SEVERELY_DAMAGED_RATIO) {
                value *= 0.78;
            }

            const prox = 1.0 - (d / itemLimit);
            const score = value * (0.45 + 0.55 * prox);
            if (score > bestScore) {
                bestScore = score;
                bestItem = item;
            }
        }
        return bestItem;
    }

    /**
     * Attempts to grab/equip an eligible ground item for an AI whale within engine grab range.
     */
    function tryAiGrabItem(whale, item) {
        if (!whale || !item || whale.isDead || whale.heldDodgeball) return false;
        if ((whale._aiDisarmLockoutTimer || 0) > 0) return false;
        if (!isGrabbableGroundObject(item) || item.isBroken || item.isExploded || item.isArmed) return false;
        if (!item.isArmorClump && getFreeFlipperSide(whale) === null) return false;

        const grabRange = (typeof getGrabRangeForWhale === 'function') ? getGrabRangeForWhale(whale) : 72;
        const headEdgePad = (whale.baseWidth || 27.8) * 0.92;
        const itemR = item.radius || MINI_MINE_BASE_RADIUS;
        const maxRange = grabRange + headEdgePad + itemR;
        const dx = item.x - whale.x;
        const dy = item.y - whale.y;
        if (dx * dx + dy * dy > maxRange * maxRange) return false;

        const preferredSide = item.isShield ? 'left' : (item.isWeapon ? 'right' : undefined);
        const side = item.isArmorClump ? undefined : getFreeFlipperSide(whale, preferredSide);
        if (typeof item.grab === 'function') {
            const ok = Boolean(item.grab(whale, side));
            if (ok && whale._aiLastDisarmedItem === item) {
                whale._aiLastDisarmedItem = null;
            }
            if (ok && whale._aiLastThrownTrident === item) {
                whale._aiLastThrownTrident = null;
            }
            return ok;
        }
        return false;
    }


    function getEquipmentScaleForLevel(whaleOrLevel) {
        if (whaleOrLevel && typeof whaleOrLevel === 'object' && typeof whaleOrLevel.getEquipmentScaleForLevel === 'function') {
            return whaleOrLevel.getEquipmentScaleForLevel();
        }
        const rawLvl = (whaleOrLevel && typeof whaleOrLevel === 'object') ? whaleOrLevel.level : whaleOrLevel;
        const lvl = Math.max(1, Math.min(20, Number(rawLvl) || 1));
        const perLv = (typeof advTuskPerLv === 'number' && Number.isFinite(advTuskPerLv)) ? advTuskPerLv : 0.015;
        return 1.0 + (lvl - 1) * perLv;
    }


    function getEquipmentCombatMassFavor(whaleOrLevel) {
        if (whaleOrLevel && typeof whaleOrLevel === 'object' && typeof whaleOrLevel.getEquipmentCombatMassFavor === 'function') {
            return whaleOrLevel.getEquipmentCombatMassFavor();
        }
        const rawLvl = (whaleOrLevel && typeof whaleOrLevel === 'object') ? whaleOrLevel.level : whaleOrLevel;
        const lvl = Math.max(1, Math.min(20, Number(rawLvl) || 1));
        return 1.0 + (lvl - 1) * 0.04;
    }


    function getFreeFlipperSide(whale, preferredSide) {
        if (!whale || whale.isDead || whale.heldDodgeball) return null;
        if (typeof whale.getEmptyFlipperSide === 'function') {
            return whale.getEmptyFlipperSide(preferredSide);
        }
        const canLeft = (typeof whale.isFlipperSevered === 'function') ? !whale.isFlipperSevered('left') : true;
        const canRight = (typeof whale.isFlipperSevered === 'function') ? !whale.isFlipperSevered('right') : true;
        const hasSlotRefs = ('leftFlipperItem' in whale) || ('rightFlipperItem' in whale);
        const leftBusy = hasSlotRefs ? Boolean(whale.leftFlipperItem) : Boolean(whale.heldItem && whale.heldItemFlipper === 'left');
        const rightBusy = hasSlotRefs ? Boolean(whale.rightFlipperItem) : Boolean(whale.heldItem && whale.heldItemFlipper === 'right');
        const leftFree = canLeft && !leftBusy;
        const rightFree = canRight && !rightBusy;
        if (preferredSide === 'left' && leftFree) return 'left';
        if (preferredSide === 'right' && rightFree) return 'right';
        if (leftFree) return 'left';
        if (rightFree) return 'right';
        return null;
    }


    function getClosestFreeFlipperForItem(whale, item) {
        if (!whale || whale.isDead || whale.heldDodgeball || !item) return null;
        const canLeft = (typeof whale.isFlipperSevered === 'function') ? !whale.isFlipperSevered('left') : true;
        const canRight = (typeof whale.isFlipperSevered === 'function') ? !whale.isFlipperSevered('right') : true;
        const hasSlotRefs = ('leftFlipperItem' in whale) || ('rightFlipperItem' in whale);
        const leftBusy = hasSlotRefs ? Boolean(whale.leftFlipperItem) : Boolean(whale.heldItem && whale.heldItemFlipper === 'left');
        const rightBusy = hasSlotRefs ? Boolean(whale.rightFlipperItem) : Boolean(whale.heldItem && whale.heldItemFlipper === 'right');
        const leftFree = canLeft && !leftBusy;
        const rightFree = canRight && !rightBusy;
        if (!leftFree && !rightFree) return null;
        if (leftFree && !rightFree) return 'left';
        if (rightFree && !leftFree) return 'right';
        const leftPos = getWhaleFlipperWorldPos(whale, 'left', _leftFlipperScratch);
        const rightPos = getWhaleFlipperWorldPos(whale, 'right', _rightFlipperScratch);
        const dLeft = Math.sqrt((item.x - leftPos.x) * (item.x - leftPos.x) + (item.y - leftPos.y) * (item.y - leftPos.y));
        const dRight = Math.sqrt((item.x - rightPos.x) * (item.x - rightPos.x) + (item.y - rightPos.y) * (item.y - rightPos.y));
        return (dLeft <= dRight) ? 'left' : 'right';
    }

    const BASE_MINI_MINE_FUSE_SEC = 0.7;

    const MINI_MINE_FUSE_SEC = BASE_MINI_MINE_FUSE_SEC * 0.80; // 20% faster detonation (0.56s)

    const MINI_MINE_POWER_SCALE = 0.7;

    const MINI_MINE_BASE_RADIUS = 16.0;

    const ITEM_STOP_SPEED = 28.0;

    const ITEM_MAX_CHARGE = 0.80;

    const ITEM_CHARGE_SPEED_MULT = 1.10;

    const MINI_MINE_YELLOW_SPEED_THRESHOLD = Math.round(920 * ITEM_CHARGE_SPEED_MULT); // 1012 px/s (yellow speed tier entry)

    const MINI_MINE_INK_BLIND_THRESHOLD = 0.15;

    const ITEM_DEPTH_RISE_RATE = 5.2; // per sec smooth rise toward 0 on pickup

    const ITEM_DEPTH_SINK_RATE = 2.8; // per sec weighty sink toward seafloor on drop

    const ITEM_FALL_DURATION_SEC = 0.68; // per drop smooth underwater fall easing duration

    const ITEM_DEPTH_SNAP_EPS = 0.002;

    const MINIMINE_DEPTH_RISE_RATE = ITEM_DEPTH_RISE_RATE;

    const MINIMINE_DEPTH_SINK_RATE = ITEM_DEPTH_SINK_RATE;

    const MINIMINE_DEPTH_SNAP_EPS = ITEM_DEPTH_SNAP_EPS;

    // Exact whale squid-ink fade & droplet constants (mirrors js/entities/narwhal_physics.js & js/pixi/pixi_whale_details.js)

    const _ITEM_INK_HOLD_DURATION = 4.0;

    const _ITEM_INK_DISSOLVE_DURATION = 1.0;

    const _ITEM_INK_DROPLET_TOTAL = 6;

    const _ITEM_INK_BLOOD_COLORS = ['#09090b', '#0f0714', '#171717'];

    const _ITEM_INK_VARIANTS = [
        [[0.02, 0.00, 0.62, 0], [0.42, -0.34, 0.32, 0], [-0.40, 0.38, 0.30, 0], [0.24, 0.48, 0.26, 0], [-0.36, -0.44, 0.24, 0], [0.68, -0.18, 0.14, 1], [-0.62, 0.22, 0.15, 1]],
        [[0.00, 0.02, 0.44, 0], [0.34, -0.28, 0.36, 0], [-0.34, 0.30, 0.36, 0], [0.58, -0.52, 0.22, 0], [-0.56, 0.50, 0.24, 0], [0.22, 0.34, 0.15, 1], [-0.26, -0.38, 0.14, 1]],
        [[0.05, -0.04, 0.58, 0], [-0.38, -0.26, 0.34, 0], [0.44, 0.28, 0.30, 0], [-0.12, 0.52, 0.28, 0], [0.52, -0.34, 0.20, 1], [-0.56, 0.18, 0.16, 1]],
        [[-0.04, 0.06, 0.56, 0], [0.36, 0.34, 0.32, 0], [-0.42, -0.16, 0.32, 0], [0.18, -0.46, 0.26, 0], [-0.28, 0.50, 0.22, 1], [0.60, -0.06, 0.16, 1]],
        [[0.00, 0.00, 0.60, 0], [0.46, 0.12, 0.28, 0], [-0.44, -0.30, 0.30, 0], [0.08, -0.48, 0.24, 0], [-0.18, 0.46, 0.26, 0], [0.36, -0.44, 0.15, 1], [-0.46, 0.34, 0.15, 1]],
        [[-0.06, -0.02, 0.54, 0], [0.32, -0.36, 0.34, 0], [0.38, 0.28, 0.28, 0], [-0.42, 0.26, 0.32, 0], [-0.32, -0.42, 0.20, 1], [0.12, 0.54, 0.16, 1]]
    ];

    // Exact dodgeball motion-blur & ring-buffer trail constants (30% shorter for mini mine)

    const _ITEM_AFTERIMAGE_DISTS = [12.6, 26.6, 42.0, 60.2];

    const _ITEM_AFTERIMAGE_SCALES = [0.95, 0.88, 0.80, 0.71];

    const _ITEM_AFTERIMAGE_ALPHAS = [0.36, 0.24, 0.14, 0.07];

    const _ITEM_HELD_TRAIL_MAX_LIFE = 0.131;

    const _ITEM_HELD_TRAIL_SLOTS = 16;

    // Exact worldContainer transform synced each frame from renderer_pixi.js

    function setGrabbableViewTransform(vx, vy, scale) {
        _g._viewX = Number.isFinite(vx) ? vx : 0;
        _g._viewY = Number.isFinite(vy) ? vy : 0;
        _g._viewScale = (Number.isFinite(scale) && scale > 0.01) ? scale : 1.0;
        _g._hasViewTransform = true;
    }

    // Zero-allocation scratch objects for hot loops

    const _flipperPosScratch = { x: 0, y: 0, sockX: 0, sockY: 0, angle: 0 };

    const _leftFlipperScratch = { x: 0, y: 0, sockX: 0, sockY: 0, angle: 0 };

    const _rightFlipperScratch = { x: 0, y: 0, sockX: 0, sockY: 0, angle: 0 };

    const _cursorWorldScratch = { x: 0, y: 0, valid: false };

    const _itemCursorRayOptsScratch = {
        obstacles: null,
        mineralDeposits: null,
        includeMineralDeposits: true,
        entities: null,
        balls: null,
        includeBalls: false,
        items: null,
        includeItems: true,
        heldBall: null,
        heldItem: null,
        isSpeedBall: false,
        radius: MINI_MINE_BASE_RADIUS,
        wallInsetPad: 6.0,
        excludeMothership: false,
        ignoreTeammates: false,
        tuskHalfWidthMode: true,
        obstacleFilter: null,
        entityFilter: null,
        ballFilter: null,
        itemFilter: null,
        hitOut: null
    };

    const _itemCursorRayHitScratch = { dist: 0, nx: 0, ny: 0, bounceScale: 0.55, hitType: 'NONE', hitEntity: null };

    const _chainAnchorScratch = { x: 0, y: 0 };

    const _depthVisScratch = { floorDepth: 40, depthRatio: 0.4, groundProgress: 1.0, darken: 0.928, darkenTint: 0xededed, blurAmount: 0.168, warpStrength: 0.26 };

    function _readGrabbableFloorDepthVisuals(item) {
        const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
        const fd = (item && typeof item.getFloorDepth === 'function')
            ? item.getFloorDepth()
            : ((item && typeof item.floorDepth === 'number') ? item.floorDepth : groundDepth);
        if (typeof computeFloorDepthVisuals === 'function') {
            return computeFloorDepthVisuals(fd, _depthVisScratch);
        }
        const clamped = Math.max(0, Math.min(groundDepth, fd));
        const t = clamped * 0.01;
        const darken = 1.0 - 0.18 * t;
        const c = Math.max(0, Math.min(255, Math.round(255 * darken)));
        _depthVisScratch.floorDepth = clamped;
        _depthVisScratch.depthRatio = t;
        _depthVisScratch.groundProgress = clamped / groundDepth;
        _depthVisScratch.darken = darken;
        _depthVisScratch.darkenTint = (c << 16) | (c << 8) | c;
        _depthVisScratch.blurAmount = t * 0.42;
        _depthVisScratch.warpStrength = t * 0.65;
        return _depthVisScratch;
    }


    function _clampItemFloorDepth(value, groundDepth) {
        if (typeof clampFloorDepth === 'function') return clampFloorDepth(value);
        if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
        return value <= 0 ? 0 : (value >= groundDepth ? groundDepth : value);
    }

    function _clampMiniMineFloorDepth(value, groundDepth) {
        return _clampItemFloorDepth(value, groundDepth);
    }

    function _darkenHex(hex, factor) {
        return darkenHexColor(hex, factor);
    }

    // Pooled polygon arrays: PIXI.Graphics.drawPolygon retains array references until flush

    const GRABBABLE_ITEM_TYPES = {};


    function _getItemsArray() {
        if (typeof grabbableItems !== 'undefined' && Array.isArray(grabbableItems)) {
            return grabbableItems;
        }
        if (typeof globalThis !== 'undefined' && Array.isArray(globalThis.grabbableItems)) {
            return globalThis.grabbableItems;
        }
        return null;
    }


    function _getBaseTuskLength(whale) {
        if (!whale) return 58;
        if (typeof whale.tuskLength === 'number' && Number.isFinite(whale.tuskLength) && whale.tuskLength > 10) {
            return whale.tuskLength;
        }
        if (typeof whale.getTuskLine === 'function') {
            const tl = whale.getTuskLine();
            if (tl) {
                const len = Math.sqrt((tl.tipX - tl.baseX) * (tl.tipX - tl.baseX) + (tl.tipY - tl.baseY) * (tl.tipY - tl.baseY));
                if (len > 10) return len;
            }
        }
        return 58;
    }


    function getGrabRangeForWhale(whale) {
        return _getBaseTuskLength(whale) * GRAB_RANGE_TUSK_MULTIPLIER;
    }


    function getApproachRangeForWhale(whale) {
        return _getBaseTuskLength(whale) * APPROACH_RANGE_TUSK_MULTIPLIER;
    }

    /**
     * Computes exact world-space pectoral flipper tip/grip anchor matching js/pixi/pixi_whale_details.js.
     */

    function getWhaleFlipperWorldPos(whale, side, outObj) {
        const out = outObj || { x: 0, y: 0, sockX: 0, sockY: 0, angle: 0 };
        if (!whale) {
            out.x = 0; out.y = 0; out.sockX = 0; out.sockY = 0; out.angle = 0;
            return out;
        }
        const sideSign = (side === 'left' || side === -1) ? -1 : 1;
        const baseWidth = whale.baseWidth || 28;
        const sizeMulti = (typeof finSizeMultiplier !== 'undefined') ? finSizeMultiplier : 1.0;
        const ext = sideSign < 0
            ? (Number.isFinite(whale.finExtensionLeft) ? whale.finExtensionLeft : 1.0)
            : (Number.isFinite(whale.finExtensionRight) ? whale.finExtensionRight : 1.0);
        const finLen = baseWidth * 0.90 * sizeMulti * ext;
        const baseAngle = sideSign < 0
            ? (whale.finAngleLeft !== undefined ? whale.finAngleLeft : 1.57)
            : (whale.finAngleRight !== undefined ? whale.finAngleRight : 1.57);
        const recoilAngle = sideSign < 0
            ? (Number.isFinite(whale.flipperRecoilAngleLeft) ? whale.flipperRecoilAngleLeft : 0)
            : (Number.isFinite(whale.flipperRecoilAngleRight) ? whale.flipperRecoilAngleRight : 0);
        const curAngle = baseAngle + recoilAngle;

        let bodyAng = whale.angle || 0;
        let fNodeX = whale.x || 0;
        let fNodeY = whale.y || 0;
        let fNodeRadius = baseWidth * 0.5;

        if (whale.nodes && whale.nodes.length >= 2) {
            const count = whale.nodes.length;
            const segIdx = (typeof finSegmentIndex !== 'undefined') ? finSegmentIndex : 2;
            const nodeIdx = Math.min(count - 1, Math.max(0, segIdx));
            const fNode = whale.nodes[nodeIdx];
            const headNode = whale.nodes[0];
            const prevNode = whale.nodes[Math.max(0, nodeIdx - 1)];
            const nextNode = whale.nodes[Math.min(count - 1, nodeIdx + 1)];
            const bodyDx = headNode.x - fNode.x;
            const bodyDy = headNode.y - fNode.y;
            const bodyDist = Math.sqrt(bodyDx * bodyDx + bodyDy * bodyDy);
            bodyAng = bodyDist > 0.001
                ? Math.atan2(bodyDy, bodyDx)
                : ((prevNode !== nextNode) ? Math.atan2(prevNode.y - nextNode.y, prevNode.x - nextNode.x) : (whale.angle || 0));
            fNodeX = fNode.x;
            fNodeY = fNode.y;
            fNodeRadius = fNode.radius || fNodeRadius;
        }

        const fxB = Math.cos(bodyAng);
        const fyB = Math.sin(bodyAng);
        const nxB = -fyB;
        const nyB = fxB;
        const finLat = fNodeRadius * 0.78;
        const sockX = fNodeX + nxB * finLat * sideSign;
        const sockY = fNodeY + nyB * finLat * sideSign;
        const sNx = nxB * sideSign;
        const sNy = nyB * sideSign;
        const finAxX = -fxB * Math.cos(curAngle) + sNx * Math.sin(curAngle);
        const finAxY = -fyB * Math.cos(curAngle) + sNy * Math.sin(curAngle);

        const gripDist = finLen * 0.88;
        out.sockX = sockX;
        out.sockY = sockY;
        out.x = sockX + finAxX * gripDist;
        out.y = sockY + finAxY * gripDist;
        out.angle = Math.atan2(finAxY, finAxX);
        return out;
    }

    /**
     * Exact screen -> world cursor mapping using renderer_pixi worldContainer transform
     * when available (matches dynamic zoom & camera lag pixel-for-pixel).
     */

    function _resolveCursorWorld(whale, inp, out) {
        out.valid = false;
        const isGamepad = Boolean(inp && inp.activeDevice === 'gamepad');
        if (isGamepad) {
            const hasStick = Number.isFinite(inp.aimX) && Number.isFinite(inp.aimY) && (inp.aimMag || 0) > 0.05;
            const aimX = hasStick ? inp.aimX : Math.cos(whale ? (whale.angle || 0) : 0);
            const aimY = hasStick ? inp.aimY : Math.sin(whale ? (whale.angle || 0) : 0);
            const aimLen = Math.sqrt(aimX * aimX + aimY * aimY) || 1;
            const aimDist = getGrabRangeForWhale(whale) * 0.72;
            out.x = (whale ? whale.x : 0) + (aimX / aimLen) * aimDist;
            out.y = (whale ? whale.y : 0) + (aimY / aimLen) * aimDist;
            out.valid = true;
            return out;
        }
        if (inp && typeof inp.mouseWorldX === 'number' && Number.isFinite(inp.mouseWorldX) &&
            typeof inp.mouseWorldY === 'number' && Number.isFinite(inp.mouseWorldY)) {
            out.x = inp.mouseWorldX;
            out.y = inp.mouseWorldY;
            out.valid = true;
            return out;
        }
        const mx = (inp && Number.isFinite(inp.mouseX)) ? inp.mouseX : ((typeof mouse !== 'undefined' && mouse && Number.isFinite(mouse.x)) ? mouse.x : NaN);
        const my = (inp && Number.isFinite(inp.mouseY)) ? inp.mouseY : ((typeof mouse !== 'undefined' && mouse && Number.isFinite(mouse.y)) ? mouse.y : NaN);
        if (Number.isFinite(mx) && Number.isFinite(my)) {
            if (_g._hasViewTransform) {
                out.x = (mx - _g._viewX) / _g._viewScale;
                out.y = (my - _g._viewY) / _g._viewScale;
                out.valid = true;
                return out;
            }
            const camX = (typeof camera !== 'undefined' && camera && Number.isFinite(camera.x)) ? camera.x : 0;
            const camY = (typeof camera !== 'undefined' && camera && Number.isFinite(camera.y)) ? camera.y : 0;
            const zoom = (typeof camera !== 'undefined' && camera && Number.isFinite(camera.zoom) && camera.zoom > 0.01) ? camera.zoom : 1.0;
            out.x = mx / zoom + camX;
            out.y = my / zoom + camY;
            out.valid = true;
        }
        return out;
    }

    /**
     * Build zero-allocation collision filter options for a throwable grabbable item's aim cursor.
     * Mirrors actual GrabbableItem/MiniMine collision rules and supports optional per-type overrides:
     *   GRABBABLE_ITEM_TYPES[item.type].cursorCollisionConfig
     */

    function getGrabbableItemCursorCollisionConfig(item, shooter, optOut) {
        const out = optOut || _itemCursorRayOptsScratch;
        const typeDef = (item && item.type && GRABBABLE_ITEM_TYPES[item.type]) ? GRABBABLE_ITEM_TYPES[item.type] : null;
        const customCfg = (typeDef && typeDef.cursorCollisionConfig && typeof typeDef.cursorCollisionConfig === 'object')
            ? typeDef.cursorCollisionConfig
            : null;
        const rawCharge = (item && typeof item.spinCharge === 'number') ? item.spinCharge : 0;
        const telem = (typeof computeDodgeballChargeTelemetry === 'function')
            ? computeDodgeballChargeTelemetry(rawCharge)
            : null;
        const fastThreshold = (item && item.typeId === 'mini_mine')
            ? MINI_MINE_YELLOW_SPEED_THRESHOLD
            : ((typeof DODGEBALL_SPEEDBALL_THRESHOLD !== 'undefined') ? DODGEBALL_SPEEDBALL_THRESHOLD : 1400);
        const isFastThrow = Boolean(
            telem
                ? ((item && item.typeId === 'mini_mine' && (telem.tier === 'YELLOW' || telem.tier === 'RED')) || telem.isSpeedBall || (telem.projectedSpeed || 0) >= fastThreshold)
                : false
        );

        out.obstacles = null;
        out.mineralDeposits = null;
        out.includeMineralDeposits = (customCfg && customCfg.includeMineralDeposits !== undefined) ? Boolean(customCfg.includeMineralDeposits) : true;
        out.entities = null;
        out.balls = null;
        out.includeBalls = (customCfg && customCfg.includeBalls !== undefined) ? Boolean(customCfg.includeBalls) : false;
        out.items = _getItemsArray();
        out.includeItems = (customCfg && customCfg.includeItems !== undefined) ? Boolean(customCfg.includeItems) : true;
        out.heldBall = (shooter && shooter.heldDodgeball) ? shooter.heldDodgeball : null;
        out.heldItem = item || null;
        out.isSpeedBall = isFastThrow;
        out.radius = (item && typeof item.radius === 'number' && item.radius >= 0) ? item.radius : MINI_MINE_BASE_RADIUS;
        out.wallInsetPad = (customCfg && typeof customCfg.wallInsetPad === 'number') ? customCfg.wallInsetPad : 6.0;
        out.excludeMothership = (customCfg && customCfg.excludeMothership !== undefined) ? Boolean(customCfg.excludeMothership) : false;
        out.ignoreTeammates = (customCfg && customCfg.ignoreTeammates !== undefined) ? Boolean(customCfg.ignoreTeammates) : false;
        out.tuskHalfWidthMode = (customCfg && customCfg.tuskHalfWidthMode !== undefined) ? Boolean(customCfg.tuskHalfWidthMode) : true;
        out.obstacleFilter = (customCfg && typeof customCfg.obstacleFilter === 'function') ? customCfg.obstacleFilter : null;
        out.entityFilter = (customCfg && typeof customCfg.entityFilter === 'function') ? customCfg.entityFilter : null;
        out.ballFilter = (customCfg && typeof customCfg.ballFilter === 'function') ? customCfg.ballFilter : null;
        out.itemFilter = (customCfg && typeof customCfg.itemFilter === 'function') ? customCfg.itemFilter : null;
        out.hitOut = null;
        return out;
    }

    /**
     * Cast an aim cursor ray for a held throwable grabbable item using the shared castAimRay helper.
     * Cleanly handles dropped, thrown, or destroyed items without retaining entity references.
     */

    function castGrabbableItemAimRay(startX, startY, dirX, dirY, maxDist, shooter, item, optHitOut) {
        const hitOut = optHitOut || _itemCursorRayHitScratch;
        hitOut.dist = maxDist;
        hitOut.nx = 0;
        hitOut.ny = 0;
        hitOut.bounceScale = 0.55;
        hitOut.hitType = 'NONE';
        hitOut.hitEntity = null;

        if (!item || item.isDead || item.isExploded || (shooter && item.carrier && item.carrier !== shooter)) {
            return Math.max(0, maxDist || 0);
        }

        const fnCast = (typeof castAimRay === 'function')
            ? castAimRay
            : ((typeof globalThis !== 'undefined' && typeof globalThis.castAimRay === 'function') ? globalThis.castAimRay : null);
        if (!fnCast) {
            return Math.max(0, maxDist || 0);
        }

        const cfg = getGrabbableItemCursorCollisionConfig(item, shooter, _itemCursorRayOptsScratch);
        cfg.hitOut = hitOut;
        const dist = fnCast(startX, startY, dirX, dirY, maxDist, shooter, cfg);
        cfg.heldItem = null;
        cfg.heldBall = null;
        cfg.hitOut = null;
        return dist;
    }

    /**
     * Selects the active grabbable candidate within `1.4` tusk lengths of `whale`.
     * - Mouse (`kbm`): requires cursor within item vicinity; ties broken by closest to cursor.
     * - Controller (`gamepad`): favors eligible item closest to controller aim direction / cursor.
     */

    function selectGrabbableCandidate(whale, itemsList, inpOverride) {
        if (!whale || whale.isDead || whale.heldDodgeball) return null;
        const hasFreeFlipper = (getFreeFlipperSide(whale) !== null);
        const list = itemsList || _getItemsArray();
        if (!list || list.length === 0) return null;

        const inp = inpOverride !== undefined
            ? inpOverride
            : ((typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null);
        const grabRange = getGrabRangeForWhale(whale);
        const headEdgePad = (whale.baseWidth || 27.8) * 0.92;
        const maxCenterDist = grabRange + headEdgePad;
        const isGamepad = Boolean(inp && inp.activeDevice === 'gamepad');
        const cur = _resolveCursorWorld(whale, inp, _cursorWorldScratch);

        let bestItem = null;
        let bestScore = Infinity;

        for (let i = 0; i < list.length; i++) {
            const item = list[i];
            if (!isGrabbableGroundObject(item)) continue;
            // Armor clumps equip directly onto the body, even when both flippers are occupied
            if (!hasFreeFlipper && !item.isArmorClump) continue;

            const dx = item.x - whale.x;
            const dy = item.y - whale.y;
            const itemR = item.radius || MINI_MINE_BASE_RADIUS;
            const effRange = maxCenterDist + itemR;
            if (dx > effRange || dx < -effRange || dy > effRange || dy < -effRange) continue;
            const distToWhale = Math.sqrt(dx * dx + dy * dy);
            if (distToWhale > effRange) continue;

            if (isGamepad) {
                const hasStick = inp && Number.isFinite(inp.aimX) && (inp.aimMag || 0) > 0.05;
                const aimX = hasStick ? inp.aimX : Math.cos(whale.angle || 0);
                const aimY = hasStick ? inp.aimY : Math.sin(whale.angle || 0);
                const aimLen = Math.sqrt(aimX * aimX + aimY * aimY) || 1;
                const dLen = distToWhale || 1;
                const alignDot = (dx * (aimX / aimLen) + dy * (aimY / aimLen)) / dLen;
                const aimDist = cur.valid ? Math.sqrt((item.x - cur.x) * (item.x - cur.x) + (item.y - cur.y) * (item.y - cur.y)) : distToWhale;
                const score = aimDist * 0.65 + (1.0 - alignDot) * 120.0;
                if (score < bestScore) {
                    bestScore = score;
                    bestItem = item;
                }
            } else {
                if (!cur.valid) continue;
                const cursorDist = Math.sqrt((item.x - cur.x) * (item.x - cur.x) + (item.y - cur.y) * (item.y - cur.y));
                const vicinityRadius = Math.max(125, (item.radius || 16) * 5.5);
                if (cursorDist > vicinityRadius) continue;
                if (cursorDist < bestScore) {
                    bestScore = cursorDist;
                    bestItem = item;
                }
            }
        }
        return bestItem;
    }

    /**
     * Ultra-fast zero-WASM Verlet short chain with `ignoredEntity` self-collision exclusion.
     * Replaces per-mine `new rapier.World()` so spawning any number of Mini Mines takes < 0.05ms!
     */

    function _createShortVerletChain(nodeCount, segLen) {
        const nodes = [];
        for (let i = 0; i < nodeCount; i++) {
            nodes.push({ x: 0, y: 0, oldX: 0, oldY: 0, vx: 0, vy: 0, pinned: i === 0 });
        }
        return {
            nodes,
            restDist: segLen,
            ignoredEntity: null,
            isVerletOnly: true,
            setIgnoredEntity(ent) { this.ignoredEntity = ent || null; },
            resetChain(ax, ay, dx = 0.6, dy = 0.8, sLen = segLen) {
                const len = Math.sqrt(dx * dx + dy * dy) || 1;
                const ux = dx / len, uy = dy / len;
                for (let i = 0; i < this.nodes.length; i++) {
                    const n = this.nodes[i];
                    n.x = ax + ux * sLen * i;
                    n.y = ay + uy * sLen * i;
                    n.oldX = n.x; n.oldY = n.y;
                    n.vx = 0; n.vy = 0;
                }
            },
            stepFreeChain(dt, ax, ay, avx = 0, avy = 0, sLen = segLen, optEntities = null, optObstacles = null) {
                const safeDt = (dt > 0) ? Math.min(0.05, dt) : 0.016;
                const nArr = this.nodes;
                const nLen = nArr.length;
                nArr[0].x = ax; nArr[0].y = ay;
                nArr[0].oldX = ax; nArr[0].oldY = ay;
                const drag = Math.exp(-4.2 * safeDt);
                const driftX = (Math.sin(_g._globalItemTime * 1.9 + ay * 0.01) * 14.0 - avx * 0.018) * safeDt;
                const driftY = (36.0 * safeDt + Math.cos(_g._globalItemTime * 1.6 + ax * 0.01) * 10.0 - avy * 0.018) * safeDt;
                for (let i = 1; i < nLen; i++) {
                    const n = nArr[i];
                    const dx = (n.x - n.oldX) * drag;
                    const dy = (n.y - n.oldY) * drag;
                    n.oldX = n.x; n.oldY = n.y;
                    n.x += dx + driftX;
                    n.y += dy + driftY;
                }
                // Distance relaxation constraints (3 passes keep chain taut & silky smooth)
                for (let it = 0; it < 3; it++) {
                    nArr[0].x = ax; nArr[0].y = ay;
                    for (let i = 0; i < nLen - 1; i++) {
                        const a = nArr[i], b = nArr[i + 1];
                        const ddx = b.x - a.x, ddy = b.y - a.y;
                        const d = Math.sqrt(ddx * ddx + ddy * ddy) || 0.0001;
                        const diff = (d - sLen) / d;
                        if (i === 0) {
                            b.x -= ddx * diff;
                            b.y -= ddy * diff;
                        } else {
                            a.x += ddx * diff * 0.5;
                            a.y += ddy * diff * 0.5;
                            b.x -= ddx * diff * 0.5;
                            b.y -= ddy * diff * 0.5;
                        }
                    }
                }
                // Entity collisions strictly skipping this.ignoredEntity (holding whale)
                const ignored = this.ignoredEntity;
                if (optEntities && optEntities.length > 0) {
                    for (let i = 1; i < nLen; i++) {
                        const n = nArr[i];
                        for (let e = 0; e < optEntities.length; e++) {
                            const ent = optEntities[e];
                            if (!ent || ent === ignored || ent.isDead) continue;
                            const hitR = (ent.radius || ent.baseWidth || 22) * 0.65;
                            const dx = n.x - ent.x;
                            if (dx > hitR || dx < -hitR) continue;
                            const dy = n.y - ent.y;
                            if (dy > hitR || dy < -hitR) continue;
                            const d = Math.sqrt(dx * dx + dy * dy);
                            if (d > 0.001 && d < hitR) {
                                const push = (hitR - d) / d;
                                n.x += dx * push;
                                n.y += dy * push;
                            }
                        }
                    }
                }
                if (optObstacles && optObstacles.length > 0) {
                    for (let i = 1; i < nLen; i++) {
                        const n = nArr[i];
                        for (let o = 0; o < optObstacles.length; o++) {
                            const obs = optObstacles[o];
                            if (!obs) continue;
                            if (typeof obs.resolveCircleCollision === 'function') {
                                const hit = obs.resolveCircleCollision(n.x, n.y, 3.0);
                                if (hit && hit.overlap > 0) {
                                    n.x += hit.nx * hit.overlap;
                                    n.y += hit.ny * hit.overlap;
                                }
                                continue;
                            }
                            const hitR = (obs.radius || 40) + 3.0;
                            const dx = n.x - obs.x;
                            if (dx > hitR || dx < -hitR) continue;
                            const dy = n.y - obs.y;
                            if (dy > hitR || dy < -hitR) continue;
                            const d = Math.sqrt(dx * dx + dy * dy);
                            if (d > 0.001 && d < hitR) {
                                const push = (hitR - d) / d;
                                n.x += dx * push;
                                n.y += dy * push;
                            }
                        }
                    }
                }
                const invDt = 1.0 / safeDt;
                for (let i = 1; i < nLen; i++) {
                    const n = nArr[i];
                    n.vx = (n.x - n.oldX) * invDt;
                    n.vy = (n.y - n.oldY) * invDt;
                }
            },
            destroy() {}
        };
    }

    /**
     * Base GrabbableItem class supporting lifecycle:
     * 'idle_world' -> 'held' -> 'charging' -> 'projectile' -> ('armed' | 'idle_world')
     */

    function registerGrabbableItemType(def) {
        if (!def || !def.id) return null;
        const cat = def.category || 'throwable';
        GRABBABLE_ITEM_TYPES[def.id] = {
            id: def.id,
            label: def.label || def.id,
            category: cat,
            isWeapon: Boolean(def.isWeapon || isWeaponCategory(cat)),
            isShield: Boolean(def.isShield || isShieldCategory(cat)),
            isTrident: Boolean(def.isTrident || cat === 'trident'),
            isArmorClump: Boolean(def.isArmorClump || isArmorClumpCategory(cat)),
            scalesWithLevel: (def.scalesWithLevel !== undefined) ? Boolean(def.scalesWithLevel) : Boolean(isWeaponCategory(cat) || isShieldCategory(cat)),
            mass: (typeof def.mass === 'number' && Number.isFinite(def.mass)) ? def.mass : 1.0,
            description: def.description || '',
            create: def.create
        };
        return GRABBABLE_ITEM_TYPES[def.id];
    }


    function getGrabbableItemTypes() {
        const out = [];
        for (const k in GRABBABLE_ITEM_TYPES) {
            if (Object.prototype.hasOwnProperty.call(GRABBABLE_ITEM_TYPES, k)) {
                out.push(GRABBABLE_ITEM_TYPES[k]);
            }
        }
        return out;
    }


    function spawnGrabbableItem(typeId, x, y) {
        const def = GRABBABLE_ITEM_TYPES[typeId];
        if (!def || typeof def.create !== 'function') return null;
        const item = def.create(x, y);
        const list = _getItemsArray();
        if (list) list.push(item);
        return item;
    }


    // Share internals across @grabbable submodules
    _g.isWeaponCategory = isWeaponCategory;
    _g.isShieldCategory = isShieldCategory;
    _g.isArmorClumpCategory = isArmorClumpCategory;
    _g.isGrabbableGroundObject = isGrabbableGroundObject;
    _g.getEquipmentScaleForLevel = getEquipmentScaleForLevel;
    _g.getEquipmentCombatMassFavor = getEquipmentCombatMassFavor;
    _g.getFreeFlipperSide = getFreeFlipperSide;
    _g.getClosestFreeFlipperForItem = getClosestFreeFlipperForItem;
    _g.MINI_MINE_FUSE_SEC = MINI_MINE_FUSE_SEC;
    _g.MINI_MINE_POWER_SCALE = MINI_MINE_POWER_SCALE;
    _g.MINI_MINE_BASE_RADIUS = MINI_MINE_BASE_RADIUS;
    _g.ITEM_STOP_SPEED = ITEM_STOP_SPEED;
    _g.ITEM_MAX_CHARGE = ITEM_MAX_CHARGE;
    _g.ITEM_CHARGE_SPEED_MULT = ITEM_CHARGE_SPEED_MULT;
    _g.MINI_MINE_YELLOW_SPEED_THRESHOLD = MINI_MINE_YELLOW_SPEED_THRESHOLD;
    _g.MINI_MINE_INK_BLIND_THRESHOLD = MINI_MINE_INK_BLIND_THRESHOLD;
    _g._ITEM_INK_HOLD_DURATION = _ITEM_INK_HOLD_DURATION;
    _g._ITEM_INK_DISSOLVE_DURATION = _ITEM_INK_DISSOLVE_DURATION;
    _g._ITEM_INK_DROPLET_TOTAL = _ITEM_INK_DROPLET_TOTAL;
    _g._ITEM_INK_BLOOD_COLORS = _ITEM_INK_BLOOD_COLORS;
    _g._ITEM_INK_VARIANTS = _ITEM_INK_VARIANTS;
    _g._ITEM_AFTERIMAGE_DISTS = _ITEM_AFTERIMAGE_DISTS;
    _g._ITEM_AFTERIMAGE_SCALES = _ITEM_AFTERIMAGE_SCALES;
    _g._ITEM_AFTERIMAGE_ALPHAS = _ITEM_AFTERIMAGE_ALPHAS;
    _g._ITEM_HELD_TRAIL_MAX_LIFE = _ITEM_HELD_TRAIL_MAX_LIFE;
    _g._ITEM_HELD_TRAIL_SLOTS = _ITEM_HELD_TRAIL_SLOTS;
    _g._flipperPosScratch = _flipperPosScratch;
    _g._leftFlipperScratch = _leftFlipperScratch;
    _g._rightFlipperScratch = _rightFlipperScratch;
    _g._chainAnchorScratch = _chainAnchorScratch;
    _g._readGrabbableFloorDepthVisuals = _readGrabbableFloorDepthVisuals;
    _g.ITEM_DEPTH_RISE_RATE = ITEM_DEPTH_RISE_RATE;
    _g.ITEM_DEPTH_SINK_RATE = ITEM_DEPTH_SINK_RATE;
    _g.ITEM_FALL_DURATION_SEC = ITEM_FALL_DURATION_SEC;
    _g.ITEM_DEPTH_SNAP_EPS = ITEM_DEPTH_SNAP_EPS;
    _g._clampItemFloorDepth = _clampItemFloorDepth;
    _g.MINIMINE_DEPTH_RISE_RATE = MINIMINE_DEPTH_RISE_RATE;
    _g.MINIMINE_DEPTH_SINK_RATE = MINIMINE_DEPTH_SINK_RATE;
    _g.MINIMINE_DEPTH_SNAP_EPS = MINIMINE_DEPTH_SNAP_EPS;
    _g._clampMiniMineFloorDepth = _clampMiniMineFloorDepth;
    _g._darkenHex = _darkenHex;
    _g._getItemsArray = _getItemsArray;
    _g.getApproachRangeForWhale = getApproachRangeForWhale;
    _g.getWhaleFlipperWorldPos = getWhaleFlipperWorldPos;
    _g.selectGrabbableCandidate = selectGrabbableCandidate;
    _g._createShortVerletChain = _createShortVerletChain;
    _g.registerGrabbableItemType = registerGrabbableItemType;
    _g.spawnGrabbableItem = spawnGrabbableItem;

    // Public global exports
    root.GRAB_RANGE_TUSK_MULTIPLIER = GRAB_RANGE_TUSK_MULTIPLIER;
    root.GRABBABLE_CATEGORIES = GRABBABLE_CATEGORIES;
    root.isGrabbableCategory = isGrabbableCategory;
    root.isWeaponCategory = isWeaponCategory;
    root.isShieldCategory = isShieldCategory;
    root.isArmorClumpCategory = isArmorClumpCategory;
    root.isGrabbableGroundObject = isGrabbableGroundObject;
    root.findBestGrabbableForAI = findBestGrabbableForAI;
    root.tryAiGrabItem = tryAiGrabItem;
    root.getEquipmentScaleForLevel = getEquipmentScaleForLevel;
    root.getEquipmentCombatMassFavor = getEquipmentCombatMassFavor;
    root.getFreeFlipperSide = getFreeFlipperSide;
    root.getClosestFreeFlipperForItem = getClosestFreeFlipperForItem;
    root.MINI_MINE_FUSE_SEC = MINI_MINE_FUSE_SEC;
    root.MINI_MINE_POWER_SCALE = MINI_MINE_POWER_SCALE;
    root.ITEM_MAX_CHARGE = ITEM_MAX_CHARGE;
    root.ITEM_CHARGE_SPEED_MULT = ITEM_CHARGE_SPEED_MULT;
    root.MINI_MINE_YELLOW_SPEED_THRESHOLD = MINI_MINE_YELLOW_SPEED_THRESHOLD;
    root.setGrabbableViewTransform = setGrabbableViewTransform;
    root.GRABBABLE_ITEM_TYPES = GRABBABLE_ITEM_TYPES;
    root.getGrabRangeForWhale = getGrabRangeForWhale;
    root.getApproachRangeForWhale = getApproachRangeForWhale;
    root.getWhaleFlipperWorldPos = getWhaleFlipperWorldPos;
    root.getGrabbableItemCursorCollisionConfig = getGrabbableItemCursorCollisionConfig;
    root.castGrabbableItemAimRay = castGrabbableItemAimRay;
    root.selectGrabbableCandidate = selectGrabbableCandidate;
    root.registerGrabbableItemType = registerGrabbableItemType;
    root.getGrabbableItemTypes = getGrabbableItemTypes;
    root.spawnGrabbableItem = spawnGrabbableItem;
    root.activeGrabCandidate = null;

    return {
        isWeaponCategory,
        isShieldCategory,
        isArmorClumpCategory,
        isGrabbableGroundObject,
        findBestGrabbableForAI,
        tryAiGrabItem,
        getEquipmentScaleForLevel,
        getEquipmentCombatMassFavor,
        getFreeFlipperSide,
        getClosestFreeFlipperForItem,
        MINI_MINE_FUSE_SEC,
        MINI_MINE_POWER_SCALE,
        MINI_MINE_BASE_RADIUS,
        ITEM_STOP_SPEED,
        ITEM_MAX_CHARGE,
        ITEM_CHARGE_SPEED_MULT,
        MINI_MINE_YELLOW_SPEED_THRESHOLD,
        MINI_MINE_INK_BLIND_THRESHOLD,
        _ITEM_INK_HOLD_DURATION,
        _ITEM_INK_DISSOLVE_DURATION,
        _ITEM_INK_DROPLET_TOTAL,
        _ITEM_INK_BLOOD_COLORS,
        _ITEM_INK_VARIANTS,
        _ITEM_AFTERIMAGE_DISTS,
        _ITEM_AFTERIMAGE_SCALES,
        _ITEM_AFTERIMAGE_ALPHAS,
        _ITEM_HELD_TRAIL_MAX_LIFE,
        _ITEM_HELD_TRAIL_SLOTS,
        _flipperPosScratch,
        _leftFlipperScratch,
        _rightFlipperScratch,
        _chainAnchorScratch,
        _readGrabbableFloorDepthVisuals,
        ITEM_DEPTH_RISE_RATE,
        ITEM_DEPTH_SINK_RATE,
        ITEM_FALL_DURATION_SEC,
        ITEM_DEPTH_SNAP_EPS,
        _clampItemFloorDepth,
        _darkenHex,
        _getItemsArray,
        getApproachRangeForWhale,
        getWhaleFlipperWorldPos,
        selectGrabbableCandidate,
        _createShortVerletChain,
        registerGrabbableItemType,
        spawnGrabbableItem,
        GRAB_RANGE_TUSK_MULTIPLIER,
        GRABBABLE_CATEGORIES,
        isGrabbableCategory,
        setGrabbableViewTransform,
        GRABBABLE_ITEM_TYPES,
        getGrabRangeForWhale,
        getGrabbableItemCursorCollisionConfig,
        castGrabbableItemAimRay,
        getGrabbableItemTypes
    };
}));
