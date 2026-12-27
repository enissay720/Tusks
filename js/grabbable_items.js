/**
 * js/grabbable_items.js
 * Modular Grabbable Items framework (starting with throwables) and Mini Mine (`mini_mine`).
 * Reuses Dodgeball charge state/telemetry, Naval Mine blast pipeline & chain link art style,
 * and pooled ShrapnelFX. Zero-WASM instant Verlet chain (zero spawn lag), zero-allocation hot
 * loops, pure PixiJS WebGL rendering (zero Canvas 2D, zero PIXI.Text).
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        const m = factory();
        root.GRABBABLE_ITEM_TYPES = m.GRABBABLE_ITEM_TYPES;
        root.GRABBABLE_CATEGORIES = m.GRABBABLE_CATEGORIES;
        root.isGrabbableCategory = m.isGrabbableCategory;
        root.isWeaponCategory = m.isWeaponCategory;
        root.isShieldCategory = m.isShieldCategory;
        root.isArmorClumpCategory = m.isArmorClumpCategory;
        root.isGrabbableGroundObject = m.isGrabbableGroundObject;
        root.getEquipmentScaleForLevel = m.getEquipmentScaleForLevel;
        root.getEquipmentCombatMassFavor = m.getEquipmentCombatMassFavor;
        root.getFreeFlipperSide = m.getFreeFlipperSide;
        root.getClosestFreeFlipperForItem = m.getClosestFreeFlipperForItem;
        root.registerGrabbableItemType = m.registerGrabbableItemType;
        root.getGrabbableItemTypes = m.getGrabbableItemTypes;
        root.GrabbableItem = m.GrabbableItem;
        root.MiniMine = m.MiniMine;
        root.spawnGrabbableItem = m.spawnGrabbableItem;
        root.spawnMiniMine = m.spawnMiniMine;
        root.getWhaleFlipperWorldPos = m.getWhaleFlipperWorldPos;
        root.getGrabRangeForWhale = m.getGrabRangeForWhale;
        root.getApproachRangeForWhale = m.getApproachRangeForWhale;
        root.setGrabbableViewTransform = m.setGrabbableViewTransform;
        root.getGrabbableItemCursorCollisionConfig = m.getGrabbableItemCursorCollisionConfig;
        root.castGrabbableItemAimRay = m.castGrabbableItemAimRay;
        root.selectGrabbableCandidate = m.selectGrabbableCandidate;
        root.tryPlayerGrabActiveItem = m.tryPlayerGrabActiveItem;
        root.updateGrabbableItems = m.updateGrabbableItems;
        root.renderPixiGrabbableItemShadows = m.renderPixiGrabbableItemShadows;
        root.renderPixiGrabbableItems = m.renderPixiGrabbableItems;
        root.activeGrabCandidate = null;
        root.MINI_MINE_FUSE_SEC = m.MINI_MINE_FUSE_SEC;
        root.MINI_MINE_POWER_SCALE = m.MINI_MINE_POWER_SCALE;
        root.MINI_MINE_YELLOW_SPEED_THRESHOLD = m.MINI_MINE_YELLOW_SPEED_THRESHOLD;
        root.GRAB_RANGE_TUSK_MULTIPLIER = m.GRAB_RANGE_TUSK_MULTIPLIER;
        root.ITEM_MAX_CHARGE = m.ITEM_MAX_CHARGE;
        root.ITEM_CHARGE_SPEED_MULT = m.ITEM_CHARGE_SPEED_MULT;
        root.DEFAULT_WHALE_BODY_LENGTH = m.DEFAULT_WHALE_BODY_LENGTH;
        root.WEAPON_ARCHETYPES = m.WEAPON_ARCHETYPES;
        root.getWhaleBodyLength = m.getWhaleBodyLength;
        root.MatterFlailChain = m.MatterFlailChain;
        root.WeaponItem = m.WeaponItem;
        root.SwordWeapon = m.SwordWeapon;
        root.AxeWeapon = m.AxeWeapon;
        root.MaceFlailWeapon = m.MaceFlailWeapon;
        root.TridentWeapon = m.TridentWeapon;
        root.JavelinWeapon = m.JavelinWeapon;
        root.spawnSword = m.spawnSword;
        root.spawnAxe = m.spawnAxe;
        root.spawnMace = m.spawnMace;
        root.spawnFlail = m.spawnFlail;
        root.spawnTrident = m.spawnTrident;
        root.spawnJavelin = m.spawnJavelin;
        root.getWeaponSegmentLine = m.getWeaponSegmentLine;
        root.SHIELD_CONFIG = m.SHIELD_CONFIG;
        root.ShieldItem = m.ShieldItem;
        root.spawnShield = m.spawnShield;
        root.getShieldSegmentLine = m.getShieldSegmentLine;
        root.ARMOR_CLUMP_CONFIG = m.ARMOR_CLUMP_CONFIG;
        root.ArmorClumpItem = m.ArmorClumpItem;
        root.spawnArmorClump = m.spawnArmorClump;
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const GRAB_RANGE_TUSK_MULTIPLIER = 1.4;
    const APPROACH_RANGE_TUSK_MULTIPLIER = 2.6;

    // Milestone 4: All weapons, shields, tridents/javelins, armor clumps, and throwables on the ground are grabbable.
    const GRABBABLE_CATEGORIES = ['throwable', 'weapon', 'shield', 'trident', 'javelin', 'armor_clump'];

    function isGrabbableCategory(category) {
        return category === 'throwable' || category === 'weapon' || category === 'shield'
            || category === 'trident' || category === 'javelin' || category === 'armor_clump';
    }

    function isWeaponCategory(category) {
        return category === 'weapon' || category === 'trident' || category === 'javelin';
    }

    function isShieldCategory(category) {
        return category === 'shield';
    }

    function isArmorClumpCategory(category) {
        return category === 'armor_clump';
    }

    function isGrabbableGroundObject(item) {
        if (!item || item.isDead || item.state !== 'idle_world') return false;
        if (item.isWeapon || item.isShield || item.isTrident || item.isJavelin || item.isArmorClump) return true;
        return isGrabbableCategory(item.category || 'throwable');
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
    let _viewX = 0;
    let _viewY = 0;
    let _viewScale = 1.0;
    let _hasViewTransform = false;

    function setGrabbableViewTransform(vx, vy, scale) {
        _viewX = Number.isFinite(vx) ? vx : 0;
        _viewY = Number.isFinite(vy) ? vy : 0;
        _viewScale = (Number.isFinite(scale) && scale > 0.01) ? scale : 1.0;
        _hasViewTransform = true;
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
    let _floorBoundsRect = null;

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

    function _darkenHex(hex, factor) {
        if (typeof darkenHexColor === 'function') return darkenHexColor(hex, factor);
        if (factor >= 0.999) return hex;
        const f = Math.max(0, Math.min(1, factor));
        const r = Math.min(255, Math.max(0, Math.round(((hex >> 16) & 255) * f)));
        const g = Math.min(255, Math.max(0, Math.round(((hex >> 8) & 255) * f)));
        const bl = Math.min(255, Math.max(0, Math.round((hex & 255) * f)));
        return (r << 16) | (g << 8) | bl;
    }

    // Pooled polygon arrays: PIXI.Graphics.drawPolygon retains array references until flush
    const _polyPool = [];
    let _polyCursor = 0;
    function _acquirePoly() {
        let arr = _polyPool[_polyCursor++];
        if (!arr) {
            arr = [];
            _polyPool.push(arr);
        }
        arr.length = 0;
        return arr;
    }

    function _fillCapsulePoly(cx, cy, ux, uy, nx, ny, hL, R, out) {
        const c2x = cx + ux * hL;
        const c2y = cy + uy * hL;
        const c1x = cx - ux * hL;
        const c1y = cy - uy * hL;
        const d = 0.7071 * R;
        out.length = 20;
        out[0]  = c2x + nx * R;        out[1]  = c2y + ny * R;
        out[2]  = c2x + (nx + ux) * d; out[3]  = c2y + (ny + uy) * d;
        out[4]  = c2x + ux * R;        out[5]  = c2y + uy * R;
        out[6]  = c2x + (-nx + ux) * d;out[7]  = c2y + (-ny + uy) * d;
        out[8]  = c2x - nx * R;        out[9]  = c2y - ny * R;
        out[10] = c1x - nx * R;        out[11] = c1y - ny * R;
        out[12] = c1x + (-nx - ux) * d;out[13] = c1y + (-ny - uy) * d;
        out[14] = c1x - ux * R;        out[15] = c1y - uy * R;
        out[16] = c1x + (nx - ux) * d; out[17] = c1y + (ny - uy) * d;
        out[18] = c1x + nx * R;        out[19] = c1y + ny * R;
        return out;
    }

    // Cached radial glow texture for silky-smooth zero-edge iridescent & golden glows
    let _glowTexCache = null;
    function _getRadialGlowTexture() {
        if (_glowTexCache) return _glowTexCache;
        if (typeof PixiUtils !== 'undefined' && PixiUtils && typeof PixiUtils.createRadialTexture === 'function') {
            _glowTexCache = PixiUtils.createRadialTexture(96, [
                [0.00, 255, 255, 255, 1.00],
                [0.32, 255, 255, 255, 0.52],
                [0.65, 255, 255, 255, 0.14],
                [1.00, 255, 255, 255, 0.00]
            ]);
        }
        return _glowTexCache;
    }

    function _drawSoftRadialHalo(g, cx, cy, maxRadius, colorHex, peakAlpha) {
        if (peakAlpha <= 0.004 || maxRadius <= 1) return;
        const glowPool = g && g._glowPool;
        const glowTex = glowPool ? _getRadialGlowTexture() : null;
        if (glowPool && glowTex && typeof PixiUtils !== 'undefined' && PixiUtils.acquirePooledSprite) {
            const sp = PixiUtils.acquirePooledSprite(glowPool, glowTex);
            if (sp) {
                if (sp.anchor && typeof sp.anchor.set === 'function') sp.anchor.set(0.5, 0.5);
                sp.position.set(cx, cy);
                const scale = (maxRadius * 2.0) / (glowTex.width || 96);
                sp.scale.set(scale, scale);
                sp.tint = colorHex;
                sp.alpha = Math.min(1.0, peakAlpha * 0.72);
                return;
            }
        }
        // Fallback for headless mock Graphics without sprite pool
        g.lineStyle(0);
        const stops = 5;
        for (let k = stops; k >= 1; k--) {
            const frac = k / stops;
            const r = maxRadius * frac;
            const falloff = (1.0 - frac * 0.86);
            const a = peakAlpha * (falloff * falloff) * 0.36;
            if (a > 0.003) {
                g.beginFill(colorHex, a);
                g.drawCircle(cx, cy, r);
                g.endFill();
            }
        }
    }

    const GRABBABLE_ITEM_TYPES = {};

    let _nextItemId = 1;
    let _globalItemTime = 0;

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
            if (_hasViewTransform) {
                out.x = (mx - _viewX) / _viewScale;
                out.y = (my - _viewY) / _viewScale;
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
                const driftX = (Math.sin(_globalItemTime * 1.9 + ay * 0.01) * 14.0 - avx * 0.018) * safeDt;
                const driftY = (36.0 * safeDt + Math.cos(_globalItemTime * 1.6 + ax * 0.01) * 10.0 - avy * 0.018) * safeDt;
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
    class GrabbableItem {
        constructor(x = 0, y = 0, opts = {}) {
            this.id = _nextItemId++;
            this.typeId = opts.typeId || 'item';
            this.category = opts.category || 'throwable';
            this.x = x;
            this.y = y;
            this.vx = 0;
            this.vy = 0;
            this.baseRadius = opts.baseRadius || opts.radius || MINI_MINE_BASE_RADIUS;
            this.radius = this.baseRadius;
            this.isWeapon = Boolean(opts.isWeapon || isWeaponCategory(this.category));
            this.isShield = Boolean(opts.isShield || isShieldCategory(this.category));
            this.isTrident = Boolean(opts.isTrident || this.category === 'trident');
            this.isJavelin = Boolean(opts.isJavelin || this.category === 'javelin');
            this.isArmorClump = Boolean(opts.isArmorClump || isArmorClumpCategory(this.category));
            this.scalesWithLevel = (opts.scalesWithLevel !== undefined) ? Boolean(opts.scalesWithLevel) : Boolean(this.isWeapon || this.isShield);
            this.levelScale = 1.0;
            this.wielderLevel = 1;
            this.baseMass = (typeof opts.mass === 'number' && Number.isFinite(opts.mass)) ? opts.mass : 1.0;
            this.combatMassFavor = 1.0;
            this.effectiveMass = this.baseMass;
            this.state = 'idle_world';
            this.floorDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            this.elevation = 0.0;
            this.isDead = false;

            this.seed = Math.random() * 1000.0;
            this.phaseOffset = Math.random() * Math.PI * 2;
            this.angle = (opts.angle !== undefined) ? opts.angle : (Math.random() * 0.45 - 0.22);
            this.angularVel = 0;
            this.bobOffset = 0;
            this.glowIntensity = 0.30;
            this.isApproached = false;
            this.isGrabCandidate = false;
            this.promptFlipperSide = null;
            this.outlineAlpha = 0.0;
            this.promptAlpha = 0.0;
            this.siltTimer = 0.0;
            this.wasHighElev = false;
            this.tuskScrapeCooldown = 0.0;
            this._tuskPingCooldown = 0.0;
            this._obsScrapeCooldown = 0.0;
            this._obsPingCooldown = 0.0;

            this.carrier = null;
            this.attachedFlipper = null;
            this.thrower = null;
            this.selfGraceTimer = 0.0;
            this.grabSettleProgress = 1.0;

            this.spinCharge = 0.0;
            this.chargeTier = 'GREEN';
            this.isChargingHeld = false;
            this.chargeHoldElapsed = 0.0;
            this.isCancelDecaying = false;
            this.cancelDecayStartCharge = 0.0;
            this.cancelDecayElapsed = 0.0;
            this.chargeDepleted = false;
            this._suppressReleaseThrow = false;
            this._chargeSteppedByCarrier = false;
            this.lastThrowCharge = 0.0;

            // Squid ink splotch state (matches whale 4s hold + 1s slide-off dissolve + 6 black ink droplets)
            this.inkSlot = {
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
            this.isInked = false;
            this.wearSeed = Math.random();
            this.wearProfile = (typeof createEquipmentWearProfile === 'function')
                ? createEquipmentWearProfile(this.maxDurability || 100, this.wearSeed)
                : { maxDurability: this.maxDurability || 100, durability: this.durability !== undefined ? this.durability : 100, wearRatio: 0, scratchCount: 0, dentCount: 0, crackLevel: 0, seed: this.wearSeed, inkSlot: this.inkSlot };
            if (this.wearProfile) this.wearProfile.inkSlot = this.inkSlot;

            // Zero-allocation dodgeball-parity motion-blur & trail ring buffer
            this._trailX = new Float32Array(_ITEM_HELD_TRAIL_SLOTS);
            this._trailY = new Float32Array(_ITEM_HELD_TRAIL_SLOTS);
            this._trailAge = new Float32Array(_ITEM_HELD_TRAIL_SLOTS);
            this._trailAge.fill(99.0);
            this._trailHead = 0;
            this._trailEmitAccum = 0.0;
            this._trailActive = false;
        }

        getWearRatio() {
            const maxD = (typeof this.maxDurability === 'number' && this.maxDurability > 0) ? this.maxDurability : 0;
            if (maxD <= 0) return 0;
            const curD = (typeof this.durability === 'number' && Number.isFinite(this.durability)) ? this.durability : maxD;
            return Math.max(0, Math.min(1, 1 - curD / maxD));
        }

        _syncWearProfile() {
            const maxD = (typeof this.maxDurability === 'number' && this.maxDurability > 0) ? this.maxDurability : 100;
            const curD = (typeof this.durability === 'number' && Number.isFinite(this.durability)) ? this.durability : maxD;
            if (typeof syncEquipmentWearProfile === 'function' && this.wearProfile) {
                syncEquipmentWearProfile(this.wearProfile, curD, maxD);
            } else if (this.wearProfile) {
                const wear = Math.max(0, Math.min(1, 1 - curD / maxD));
                this.wearProfile.maxDurability = maxD;
                this.wearProfile.durability = curD;
                this.wearProfile.wearRatio = wear;
                this.wearProfile.scratchCount = wear > 0.12 ? Math.min(5, Math.floor((wear - 0.12) * 7) + 1) : 0;
                this.wearProfile.dentCount = wear > 0.35 ? Math.min(3, Math.floor((wear - 0.35) * 5) + 1) : 0;
                this.wearProfile.crackLevel = wear > 0.60 ? (wear > 0.82 ? 2 : 1) : 0;
            }
        }

        _emitShatterSparks(count = 14) {
            if (typeof particles === 'undefined' || !particles) return;
            const spawnFn = (typeof getPooledSpark === 'function')
                ? getPooledSpark
                : (typeof Spark === 'function' ? (sx, sy, vx, vy, c) => new Spark(sx, sy, vx, vy, c) : null);
            if (!spawnFn) return;
            for (let i = 0; i < count; i++) {
                const ang = Math.random() * Math.PI * 2;
                const spd = 85 + Math.random() * 210;
                const col = (i % 3 === 0) ? '#f8fafc' : ((i % 3 === 1) ? '#94a3b8' : '#cbd5e1');
                particles.push(spawnFn(this.x, this.y, Math.cos(ang) * spd, Math.sin(ang) * spd, col));
            }
        }

        applyInk(inkParticle) {
            if (this.isDead) return false;
            const slot = this.inkSlot;
            if (!slot.active || slot.dissolveTimer > 0) {
                slot.variant = Math.floor(Math.random() * _ITEM_INK_VARIANTS.length);
                slot.seed = Math.random();
                slot.angleOffset = (Math.random() - 0.5) * 0.90;
                const fx = Math.cos(this.angle || 0);
                const fy = Math.sin(this.angle || 0);
                const nx = -fy, ny = fx;
                if (inkParticle) {
                    const sideDot = (inkParticle.x - this.x) * nx + (inkParticle.y - this.y) * ny;
                    slot.slideDir = (Math.abs(sideDot) > 0.5) ? (sideDot >= 0 ? 1 : -1) : (Math.random() < 0.5 ? -1 : 1);
                } else {
                    slot.slideDir = Math.random() < 0.5 ? -1 : 1;
                }
            }
            slot.active = true;
            slot.holdTimer = _ITEM_INK_HOLD_DURATION;
            slot.dissolveTimer = 0;
            slot.bleedSpawned = false;
            slot.bleedEmittedCount = 0;
            this.isInked = true;
            return true;
        }

        updateInk(dt) {
            const slot = this.inkSlot;
            if (!slot || !slot.active) {
                this.isInked = false;
                return;
            }
            if (this.isDead) {
                slot.active = false;
                slot.holdTimer = 0;
                slot.dissolveTimer = 0;
                this.isInked = false;
                return;
            }
            if (slot.holdTimer > 0) {
                slot.holdTimer -= dt;
                if (slot.holdTimer <= 0) {
                    slot.dissolveTimer = Math.max(1e-5, -slot.holdTimer);
                    slot.holdTimer = 0;
                }
            } else {
                slot.dissolveTimer += dt;
            }

            if (slot.holdTimer <= 0 && slot.dissolveTimer > 0 && !slot.bleedSpawned) {
                const dissolveP = Math.min(1.0, slot.dissolveTimer / _ITEM_INK_DISSOLVE_DURATION);
                const targetEmitted = Math.min(_ITEM_INK_DROPLET_TOTAL, Math.floor(dissolveP * _ITEM_INK_DROPLET_TOTAL + 1e-6));
                let emitted = slot.bleedEmittedCount || 0;
                while (emitted < targetEmitted) {
                    const stepP = (emitted + 1) / _ITEM_INK_DROPLET_TOTAL;
                    if ((typeof bloodyEffectEnabled === 'undefined' || bloodyEffectEnabled) &&
                        typeof bloodDroplets !== 'undefined' && bloodDroplets &&
                        (typeof getPooledBloodDroplet === 'function' || typeof BloodDroplet === 'function')) {
                        const dp = Math.min(dissolveP, stepP);
                        const fx = Math.cos(this.angle || 0), fy = Math.sin(this.angle || 0);
                        const nx = -fy, ny = fx;
                        const nr = this.radius || MINI_MINE_BASE_RADIUS;
                        const slideSign = slot.slideDir || 1;
                        const slideEase = dp * dp;
                        const bx = this.x - fx * (nr * (0.20 + 0.85 * slideEase)) + nx * (slideSign * nr * (0.22 + 0.55 * slideEase));
                        const by = this.y - fy * (nr * (0.20 + 0.85 * slideEase)) + ny * (slideSign * nr * (0.22 + 0.55 * slideEase));
                        const washBack = 36 + Math.random() * 54;
                        const washLat = (24 + Math.random() * 44) * slideSign;
                        const dvx = -fx * washBack + nx * washLat + (Math.random() - 0.5) * 34 + (this.vx || 0) * 0.25;
                        const dvy = -fy * washBack + ny * washLat + (Math.random() - 0.5) * 34 + (this.vy || 0) * 0.25;
                        const jx = bx + (Math.random() - 0.5) * (nr * 0.45);
                        const jy = by + (Math.random() - 0.5) * (nr * 0.45);
                        const col = _ITEM_INK_BLOOD_COLORS[emitted % _ITEM_INK_BLOOD_COLORS.length];
                        const drop = (typeof getPooledBloodDroplet === 'function')
                            ? getPooledBloodDroplet(jx, jy, dvx, dvy, col)
                            : new BloodDroplet(jx, jy, dvx, dvy, col);
                        drop.size = (2.1 + Math.random() * 2.2) * (1.0 - 0.30 * Math.max(0, Math.min(1, dp)));
                        bloodDroplets.push(drop);
                    }
                    emitted++;
                }
                slot.bleedEmittedCount = emitted;
                if (emitted >= _ITEM_INK_DROPLET_TOTAL) slot.bleedSpawned = true;
            }

            if (slot.holdTimer <= 0 && slot.dissolveTimer >= _ITEM_INK_DISSOLVE_DURATION) {
                slot.active = false;
                slot.holdTimer = 0;
                slot.dissolveTimer = 0;
                slot.bleedSpawned = true;
                slot.bleedEmittedCount = _ITEM_INK_DROPLET_TOTAL;
                this.isInked = false;
            } else {
                this.isInked = true;
            }
        }

        updateTrail(dt) {
            const ages = this._trailAge;
            if (!ages) return;
            let anyAlive = false;
            for (let k = 0; k < _ITEM_HELD_TRAIL_SLOTS; k++) {
                if (ages[k] < _ITEM_HELD_TRAIL_MAX_LIFE) {
                    ages[k] += dt;
                    if (ages[k] < _ITEM_HELD_TRAIL_MAX_LIFE) anyAlive = true;
                }
            }
            const spd = Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0));
            const shouldEmit = Boolean(
                (this.state === 'projectile' && spd > 220) ||
                (this.isCarried() && (this.spinCharge || 0) > 0.50 && (this.isChargingHeld || this.isCancelDecaying))
            );
            if (shouldEmit) {
                this._trailEmitAccum += dt;
                if (this._trailEmitAccum >= 0.012) {
                    this._trailEmitAccum = 0.0;
                    const nextHead = (this._trailHead + 1) & 15;
                    this._trailHead = nextHead;
                    this._trailX[nextHead] = this.x;
                    this._trailY[nextHead] = this.y;
                    ages[nextHead] = 0.0;
                    anyAlive = true;
                }
            } else {
                this._trailEmitAccum = 0.0;
            }
            this._trailActive = anyAlive;
        }

        isCarried() {
            return (this.state === 'held' || this.state === 'charging') && Boolean(this.carrier);
        }

        getElevation() {
            if (this.isCarried()) return 0.38;
            if (this.state === 'projectile') {
                const spd = Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0));
                if (spd < 15) return 0.0;
                const norm = Math.max(0, Math.min(1.0, (spd - 15) / 1200));
                return norm * norm * (3.0 - 2.0 * norm);
            }
            return 0.0;
        }
        getShadowElevation() {
            if (this.isCarried() || this.state === 'projectile') return this.getElevation();
            const spd = Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0));
            if (spd < 15) return 0.0;
            const norm = Math.max(0, Math.min(1.0, (spd - 15) / 950));
            return (norm * norm * (3.0 - 2.0 * norm)) * 0.72;
        }
        getFloorDepth() {
            const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            let depth = groundDepth;
            if (this.isCarried()) {
                depth = 0;
            } else if (this.state === 'projectile') {
                const elev = Math.max(0, Math.min(1.0, this.getElevation()));
                depth = (1.0 - elev) * groundDepth;
            } else {
                const shElev = Math.max(0, this.getShadowElevation());
                const norm = Math.max(0, Math.min(1.0, shElev / 0.72));
                depth = (1.0 - norm) * groundDepth;
            }
            this.floorDepth = depth <= 0 ? 0 : (depth >= groundDepth ? groundDepth : depth);
            return this.floorDepth;
        }
        syncFloorDepth() {
            this.elevation = this.getElevation();
            return this.getFloorDepth();
        }
        getSpinCharge() { return this.spinCharge || 0.0; }
        getMaxCharge() { return ITEM_MAX_CHARGE; }
        isStationary() {
            if (this.isCarried() || this.state === 'projectile') return false;
            if (this.state !== 'idle_world') return false;
            const threshold = (typeof DODGEBALL_STATIONARY_SPEED_THRESHOLD !== 'undefined') ? DODGEBALL_STATIONARY_SPEED_THRESHOLD : 40;
            return Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0)) <= threshold;
        }
        isFastMoving() {
            if (this.isCarried()) return false;
            const spd = Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0));
            return (this.state === 'projectile' && spd >= 240) || spd >= 420;
        }

        _sampleNoise(t) {
            return Math.sin(t * 1.13 + this.phaseOffset) * 0.55 + Math.sin(t * 2.41 + this.seed) * 0.45;
        }

        syncScaleToWielder(whale) {
            if (!whale) {
                this.levelScale = 1.0;
                this.wielderLevel = 1;
                this.combatMassFavor = 1.0;
                this.effectiveMass = this.baseMass || 1.0;
                if (this.baseRadius) this.radius = this.baseRadius;
                return 1.0;
            }
            const lvl = Math.max(1, Math.min(20, Number(whale.level) || 1));
            this.wielderLevel = lvl;
            const favor = getEquipmentCombatMassFavor(whale);
            this.combatMassFavor = favor;
            this.effectiveMass = (this.baseMass || 1.0) * favor;
            if (this.scalesWithLevel || this.isWeapon || this.isShield) {
                const sc = getEquipmentScaleForLevel(whale);
                this.levelScale = sc;
                this.radius = (this.baseRadius || this.radius || MINI_MINE_BASE_RADIUS) * sc;
                return sc;
            }
            this.levelScale = 1.0;
            return 1.0;
        }

        grab(whale, forcedSide) {
            if (!whale || whale.isDead || this.isDead || !isGrabbableGroundObject(this)) return false;
            if (whale.heldDodgeball) return false;

            const canLeft = (typeof whale.isFlipperSevered === 'function') ? !whale.isFlipperSevered('left') : true;
            const canRight = (typeof whale.isFlipperSevered === 'function') ? !whale.isFlipperSevered('right') : true;
            const hasSlotRefs = ('leftFlipperItem' in whale) || ('rightFlipperItem' in whale);
            const leftFree = canLeft && !(hasSlotRefs ? whale.leftFlipperItem : (whale.heldItem && whale.heldItemFlipper === 'left'));
            const rightFree = canRight && !(hasSlotRefs ? whale.rightFlipperItem : (whale.heldItem && whale.heldItemFlipper === 'right'));
            if (!leftFree && !rightFree) return false;

            let chosenFlipper;
            if (forcedSide === 'left') {
                if (!leftFree) return false;
                chosenFlipper = 'left';
            } else if (forcedSide === 'right') {
                if (!rightFree) return false;
                chosenFlipper = 'right';
            } else if (leftFree && !rightFree) {
                chosenFlipper = 'left';
            } else if (rightFree && !leftFree) {
                chosenFlipper = 'right';
            } else {
                const leftPos = getWhaleFlipperWorldPos(whale, 'left', _leftFlipperScratch);
                const rightPos = getWhaleFlipperWorldPos(whale, 'right', _rightFlipperScratch);
                const dLeft = Math.sqrt((this.x - leftPos.x) * (this.x - leftPos.x) + (this.y - leftPos.y) * (this.y - leftPos.y));
                const dRight = Math.sqrt((this.x - rightPos.x) * (this.x - rightPos.x) + (this.y - rightPos.y) * (this.y - rightPos.y));
                chosenFlipper = (dLeft <= dRight) ? 'left' : 'right';
            }

            this.carrier = whale;
            this.attachedFlipper = chosenFlipper;
            this.state = 'held';
            this.isApproached = false;
            this.isGrabCandidate = false;
            this.promptFlipperSide = null;
            this.grabSettleProgress = 0.0;
            this.elevation = 0.38;
            this.floorDepth = 0;
            this.vx = 0;
            this.vy = 0;
            this.spinCharge = 0.0;
            this.chargeTier = 'GREEN';
            this.isChargingHeld = false;
            this.chargeHoldElapsed = 0.0;
            this.isCancelDecaying = false;
            this.chargeDepleted = false;
            this._suppressReleaseThrow = false;
            this.syncScaleToWielder(whale);

            if (typeof whale.setFlipperItem === 'function') {
                whale.setFlipperItem(chosenFlipper, this);
            } else {
                if (chosenFlipper === 'left') whale.leftFlipperItem = this;
                else whale.rightFlipperItem = this;
                whale.heldItem = this;
                whale.heldItemFlipper = chosenFlipper;
            }
            whale.heldItemGrabAnim = 1.0;
            whale.heldItemCharge = 0.0;
            if (whale.isPlayer) {
                whale.requireNewClickToThrow = true;
            }
            if (typeof syncHeldItemCursorVariant === 'function' && !this.isWeapon && !this.isShield) {
                syncHeldItemCursorVariant(true);
            }
            return true;
        }

        beginCharge() {
            if (!this.isCarried() || this.isCancelDecaying || this.chargeDepleted) return false;
            if (!this.isChargingHeld) {
                this.isChargingHeld = true;
                this.chargeHoldElapsed = 0.0;
            }
            this.state = 'charging';
            return true;
        }

        cancelCharge() {
            if (!this.isCarried() || this.isCancelDecaying) return false;
            const curCharge = Math.max(0, Math.min(1.0, this.spinCharge || 0));
            if (curCharge <= 0.0001 && !this.isChargingHeld) return false;
            this.isCancelDecaying = true;
            this.cancelDecayStartCharge = curCharge;
            this.cancelDecayElapsed = 0.0;
            this.isChargingHeld = false;
            this.chargeHoldElapsed = 0.0;
            this._suppressReleaseThrow = true;
            this.state = 'held';
            return true;
        }

        stepChargeState(dt, isHoldActive, cancelTriggered = false) {
            if (!this.isCarried()) return;
            const safeDt = (typeof dt === 'number' && dt > 0) ? dt : 0;
            const baseChargeDur = (typeof DODGEBALL_CHARGE_DURATION_SEC !== 'undefined') ? DODGEBALL_CHARGE_DURATION_SEC : 2.5;
            const chargeDur = baseChargeDur / ITEM_CHARGE_SPEED_MULT;
            const maxCharge = ITEM_MAX_CHARGE;
            const timeToMax = chargeDur * maxCharge;
            const overholdStart = (typeof DODGEBALL_OVERHOLD_START_SEC !== 'undefined') ? DODGEBALL_OVERHOLD_START_SEC : 5.0;
            const overholdDecayDur = (typeof DODGEBALL_OVERHOLD_DECAY_DURATION_SEC !== 'undefined') ? DODGEBALL_OVERHOLD_DECAY_DURATION_SEC : 2.0;
            const cancelDecayDur = (typeof DODGEBALL_CANCEL_DECAY_DURATION_SEC !== 'undefined') ? DODGEBALL_CANCEL_DECAY_DURATION_SEC : 0.2;

            if (cancelTriggered && !this.isCancelDecaying && ((this.spinCharge || 0) > 0.0001 || this.isChargingHeld)) {
                this.cancelCharge();
            }

            if (this.isCancelDecaying) {
                this.cancelDecayElapsed += safeDt;
                const ratio = cancelDecayDur > 0 ? Math.min(1.0, this.cancelDecayElapsed / cancelDecayDur) : 1.0;
                this.spinCharge = Math.max(0.0, this.cancelDecayStartCharge * (1.0 - ratio));
                if (ratio >= 1.0 - 1e-6 || this.spinCharge <= 0.0001) {
                    this.spinCharge = 0.0;
                    this.isCancelDecaying = false;
                    this.cancelDecayStartCharge = 0.0;
                    this.cancelDecayElapsed = 0.0;
                    this.chargeHoldElapsed = 0.0;
                    this.chargeDepleted = Boolean(isHoldActive);
                    this._suppressReleaseThrow = true;
                    this.state = 'held';
                }
            } else if (isHoldActive) {
                if (!this.chargeDepleted) {
                    if (!this.isChargingHeld && this.chargeHoldElapsed <= 0 && (this.spinCharge || 0) > 0.0001) {
                        this.chargeHoldElapsed = Math.min(timeToMax, this.spinCharge * chargeDur);
                    }
                    this.isChargingHeld = true;
                    this.state = 'charging';
                    this.chargeHoldElapsed += safeDt;
                    if (this.chargeHoldElapsed <= timeToMax) {
                        this.spinCharge = Math.min(maxCharge, this.chargeHoldElapsed / chargeDur);
                    } else if (this.chargeHoldElapsed <= overholdStart) {
                        this.spinCharge = maxCharge;
                    } else if (this.chargeHoldElapsed < overholdStart + overholdDecayDur) {
                        const overT = this.chargeHoldElapsed - overholdStart;
                        this.spinCharge = Math.max(0.0, maxCharge * (1.0 - overT / overholdDecayDur));
                    } else {
                        this.spinCharge = 0.0;
                        this.chargeDepleted = true;
                        this.isChargingHeld = false;
                        this._suppressReleaseThrow = true;
                        this.state = 'held';
                    }
                }
            } else {
                this.isChargingHeld = false;
                this.chargeHoldElapsed = 0.0;
                this.chargeDepleted = false;
                this.state = 'held';
                if (!this._chargeSteppedByCarrier) {
                    this._suppressReleaseThrow = false;
                }
            }

            const c = Math.max(0, Math.min(maxCharge, this.spinCharge || 0));
            this.spinCharge = c;
            const cNorm = maxCharge > 0 ? (c / maxCharge) : 0;
            this.chargeTier = (cNorm <= 0.50) ? 'GREEN' : (cNorm <= 0.80 ? 'YELLOW' : 'RED');
            if (this.carrier) {
                this.carrier.heldItemCharge = c;
            }
        }

        releaseCharge(shouldLaunch = true) {
            if (!this.isCarried()) return false;
            this.isChargingHeld = false;
            this.chargeHoldElapsed = 0.0;
            if (this.isCancelDecaying || this.chargeDepleted || this._suppressReleaseThrow) {
                this.chargeDepleted = false;
                if (!this.isCancelDecaying) {
                    this._suppressReleaseThrow = false;
                }
                this.state = 'held';
                return false;
            }
            if (!shouldLaunch || !this.carrier) return false;
            return this.launch();
        }

        launch() {
            if (!this.isCarried() || !this.carrier) return false;
            const carrier = this.carrier;
            const charge = Math.max(0, Math.min(1.0, this.spinCharge || 0));
            const aimAngle = (carrier.angle !== undefined) ? carrier.angle : 0;

            if (charge <= 0.06) {
                const sideSign = (this.attachedFlipper === 'left') ? -1 : 1;
                const isSideToss = Math.random() < 0.5;
                const tossAngle = isSideToss
                    ? (aimAngle + sideSign * (1.05 + Math.random() * 0.45))
                    : (aimAngle + sideSign * (0.08 + Math.random() * 0.24) * (Math.random() < 0.7 ? 1 : -1));
                const tossSpeed = isSideToss
                    ? (185 + Math.random() * 75)
                    : (215 + Math.random() * 80);

                const tossFlipper = this.attachedFlipper;
                const cvx = carrier.vx || 0;
                const cvy = carrier.vy || 0;

                this.thrower = carrier;
                this.selfGraceTimer = 0.24;
                this.lastThrowCharge = 0.0;
                carrier.lastDodgeballCharge = 0.0;
                carrier.lastThrownDodgeball = null;
                carrier.lastThrownItem = this;
                if (typeof carrier.setFlipperItem === 'function' && tossFlipper) {
                    carrier.setFlipperItem(tossFlipper, null);
                } else {
                    if (tossFlipper === 'left' && carrier.leftFlipperItem === this) carrier.leftFlipperItem = null;
                    if (tossFlipper === 'right' && carrier.rightFlipperItem === this) carrier.rightFlipperItem = null;
                    carrier.heldItem = null;
                    carrier.heldItemFlipper = null;
                }
                carrier.heldItemCharge = 0.0;
                carrier.heldItemThrowAnim = 0.55;
                carrier.heldItemThrowFlipper = tossFlipper;
                carrier.heldItemThrowMode = isSideToss ? 'toss_side' : 'toss_front';
                carrier.heldItemThrowAnimDuration = 0.36;
                carrier.heldItemThrowAnimTimer = 0.36;
                carrier.heldItemThrowAnimStrength = 0.38;

                this.carrier = null;
                this.attachedFlipper = null;
                this.state = 'idle_world';
                this.vx = Math.cos(tossAngle) * tossSpeed + cvx * 0.42;
                this.vy = Math.sin(tossAngle) * tossSpeed + cvy * 0.42;
                this.angularVel = (isSideToss ? -sideSign : sideSign) * (2.2 + Math.random() * 2.0);
                this.elevation = 0.14;
                this.floorDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
                this.syncFloorDepth();
                this.spinCharge = 0.0;
                this.isChargingHeld = false;
                this.chargeHoldElapsed = 0.0;
                this.isCancelDecaying = false;
                this.chargeDepleted = false;
                this._suppressReleaseThrow = false;

                if (typeof syncHeldItemCursorVariant === 'function') {
                    syncHeldItemCursorVariant(false);
                }
                return true;
            }

            const telem = (typeof computeDodgeballChargeTelemetry === 'function')
                ? computeDodgeballChargeTelemetry(charge)
                : { projectedSpeed: 920 + charge * 1360 };
            const rawMass = (typeof this.baseMass === 'number' && Number.isFinite(this.baseMass) && this.baseMass > 0) ? this.baseMass : 1.0;
            const massSpeedScale = Math.max(0.75, Math.min(1.15, 1.0 / Math.sqrt(rawMass)));
            const launchSpeed = (telem.projectedSpeed || 920) * massSpeedScale;

            const launchFlipper = this.attachedFlipper;
            this.thrower = carrier;
            this.selfGraceTimer = 0.24;
            this.lastThrowCharge = charge;
            carrier.lastDodgeballCharge = charge;
            carrier.lastThrownDodgeball = null;
            carrier.lastThrownItem = this;
            if (typeof carrier.setFlipperItem === 'function' && launchFlipper) {
                carrier.setFlipperItem(launchFlipper, null);
            } else {
                if (launchFlipper === 'left' && carrier.leftFlipperItem === this) carrier.leftFlipperItem = null;
                if (launchFlipper === 'right' && carrier.rightFlipperItem === this) carrier.rightFlipperItem = null;
                carrier.heldItem = null;
                carrier.heldItemFlipper = null;
            }
            carrier.heldItemCharge = 0.0;
            carrier.heldItemThrowAnim = 1.0;
            carrier.heldItemThrowFlipper = this.attachedFlipper;
            carrier.heldItemThrowMode = 'throw';
            carrier.heldItemThrowAnimDuration = 0.55;
            carrier.heldItemThrowAnimTimer = carrier.heldItemThrowAnimDuration;
            carrier.heldItemThrowAnimStrength = Math.max(0.25, charge);

            this.carrier = null;
            this.attachedFlipper = null;
            this.state = 'projectile';
            this.vx = Math.cos(aimAngle) * launchSpeed + (carrier.vx || 0) * 0.22;
            this.vy = Math.sin(aimAngle) * launchSpeed + (carrier.vy || 0) * 0.22;
            this.angularVel = (Math.random() < 0.5 ? -1 : 1) * (2.5 + charge * 8.0);
            this.elevation = 0.42;
            this.floorDepth = 0.58;
            this.spinCharge = 0.0;
            this.isChargingHeld = false;
            this.chargeHoldElapsed = 0.0;
            this.isCancelDecaying = false;
            this.chargeDepleted = false;
            this._suppressReleaseThrow = false;

            if (typeof syncHeldItemCursorVariant === 'function') {
                syncHeldItemCursorVariant(false);
            }
            return true;
        }

        drop(impX = 0, impY = 0) {
            const droppedFlipper = this.attachedFlipper;
            if (this.carrier) {
                const c = this.carrier;
                if (droppedFlipper && typeof c.setFlipperItem === 'function') {
                    if (c.getFlipperItem(droppedFlipper) === this) c.setFlipperItem(droppedFlipper, null);
                } else {
                    if (c.leftFlipperItem === this) c.leftFlipperItem = null;
                    if (c.rightFlipperItem === this) c.rightFlipperItem = null;
                    if (c.heldItem === this) {
                        c.heldItem = null;
                        c.heldItemFlipper = null;
                        c.heldItemCharge = 0.0;
                    }
                }
            }
            this.carrier = null;
            this.attachedFlipper = null;
            this.syncScaleToWielder(null);
            this.vx = impX;
            this.vy = impY;
            this.state = 'idle_world';
            this.elevation = 0.0;
            this.floorDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            this.syncFloorDepth();
            this.spinCharge = 0.0;
            this.isChargingHeld = false;
            this.chargeHoldElapsed = 0.0;
            this.isCancelDecaying = false;
            this.chargeDepleted = false;
            this._suppressReleaseThrow = false;
            if (typeof syncHeldItemCursorVariant === 'function') {
                syncHeldItemCursorVariant(false);
            }
        }

        updateIdleWake(dt) {
            const t = _globalItemTime + this.phaseOffset;
            const whooshWave = Math.sin(t * 0.72) * 0.36 + Math.sin(t * 1.91 + this.seed) * 0.22;
            const noiseWave = this._sampleNoise(t * 0.42) * 0.28;
            this.angularVel = whooshWave + noiseWave;
            this.angle += this.angularVel * dt;

            const bobPrimary = Math.sin(t * 1.05) * 0.5 + 0.5;
            const bobAsym = Math.pow(bobPrimary, 1.45);
            const bobRipple = Math.sin(t * 2.18 + this.seed * 0.7) * 0.14;
            this.bobOffset = (bobAsym * 1.6) + bobRipple * 0.8;
            this.elevation = 0.0;

            this.glowIntensity = 0.24 + 0.14 * (0.5 + 0.5 * Math.sin(t * 1.4 + this.seed * 0.3));

            const drag = Math.exp(-4.5 * dt);
            this.vx *= drag;
            this.vy *= drag;
            this.x += this.vx * dt;
            this.y += this.vy * dt;
            this._resolveIdleCollisions(dt);
            this._clampToArenaBounds(0.5);
            this.syncFloorDepth();
        }

        _resolveStaticObjectCollisions(restitution = 0.52, spinScale = 0.004) {
            const itemR = this.radius || MINI_MINE_BASE_RADIUS;
            const resolveOneList = (objList, fallbackRad) => {
                if (!objList || objList.length === 0) return;
                for (let o = 0; o < objList.length; o++) {
                    const obj = objList[o];
                    if (!obj || obj.isDead) continue;
                    let nx = 0, ny = 0, overlap = 0;
                    if (typeof obj.resolveCircleCollision === 'function') {
                        const hit = obj.resolveCircleCollision(this.x, this.y, itemR);
                        if (!hit || hit.overlap <= 0) continue;
                        nx = hit.nx;
                        ny = hit.ny;
                        overlap = hit.overlap;
                    } else {
                        const oRad = (obj.radius || fallbackRad) + itemR;
                        const dx = this.x - obj.x;
                        if (dx > oRad || dx < -oRad) continue;
                        const dy = this.y - obj.y;
                        if (dy > oRad || dy < -oRad) continue;
                        const d = Math.sqrt(dx * dx + dy * dy);
                        if (d >= oRad) continue;
                        nx = (d > 0.001) ? (dx / d) : 1;
                        ny = (d > 0.001) ? (dy / d) : 0;
                        overlap = oRad - d;
                    }
                    this.x += nx * overlap;
                    this.y += ny * overlap;
                    const vn = this.vx * nx + this.vy * ny;
                    if (vn < 0) {
                        const obsImpactSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                        const bounce = 1.0 + restitution;
                        this.vx -= bounce * vn * nx;
                        this.vy -= bounce * vn * ny;
                        // Slight tangential friction + realistic impact spin
                        const vt = this.vx * (-ny) + this.vy * nx;
                        this.vx -= (-ny) * vt * 0.14;
                        this.vy -= nx * vt * 0.14;
                        this.angularVel += vt * spinScale;

                        // Dodgeball-parity wall/obstacle scrape FX & ping across all obstacles (walls, ships, rocks, mineral deposits)
                        const hitX = this.x - nx * itemR;
                        const hitY = this.y - ny * itemR;
                        if (this._obsPingCooldown <= 0 && obsImpactSpd > 45 && typeof sfx !== 'undefined' && sfx && typeof sfx.playDodgeballPingAt === 'function') {
                            this._obsPingCooldown = 0.08;
                            sfx.playDodgeballPingAt(hitX, hitY, 'wall', obsImpactSpd);
                        }
                        if (this._obsScrapeCooldown <= 0 && obsImpactSpd > 85 && typeof spawnDodgeballScrapeFX === 'function') {
                            this._obsScrapeCooldown = 0.08;
                            const sprayAng = Math.atan2(this.vy + ny * obsImpactSpd * 0.65, this.vx + nx * obsImpactSpd * 0.65);
                            spawnDodgeballScrapeFX(hitX, hitY, sprayAng, obsImpactSpd, 0.95);
                        }
                    }
                }
            };
            if (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) {
                resolveOneList(obstacles, 44);
            }
            if (typeof mineralDeposits !== 'undefined' && Array.isArray(mineralDeposits)) {
                resolveOneList(mineralDeposits, 36);
            }
        }

        _resolveItemToItemCollisions(restitution = 0.55) {
            const list = _getItemsArray();
            if (!list || list.length <= 1) return;
            const itemR = this.radius || MINI_MINE_BASE_RADIUS;
            const selfIsMiniMine = (this.typeId === 'mini_mine');
            const selfFast = this.isFastMoving();
            const selfStat = this.isStationary();
            const selfSpd = selfIsMiniMine ? Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0)) : 0;
            for (let j = 0; j < list.length; j++) {
                const other = list[j];
                if (!other || other === this || other.isDead || other.isCarried()) continue;
                const otherStat = (typeof other.isStationary === 'function') ? other.isStationary() : false;
                const otherIsMiniMine = (other.typeId === 'mini_mine');
                if (selfIsMiniMine || otherIsMiniMine) {
                    // Yellow-speed pass-over rule: moving MiniMine passes over stationary MiniMine
                    // only at or above yellow speed; below yellow speed it collides and bounces.
                    const selfYellow = selfIsMiniMine
                        ? (!this.isCarried() && selfSpd >= MINI_MINE_YELLOW_SPEED_THRESHOLD)
                        : selfFast;
                    const otherYellow = otherIsMiniMine
                        ? (!(typeof other.isCarried === 'function' && other.isCarried()) && Math.sqrt((other.vx || 0) * (other.vx || 0) + (other.vy || 0) * (other.vy || 0)) >= MINI_MINE_YELLOW_SPEED_THRESHOLD)
                        : ((typeof other.isFastMoving === 'function') ? other.isFastMoving() : false);
                    if ((selfYellow && otherStat) || (otherYellow && selfStat)) continue;
                } else {
                    // Mirror Dodgeball speedball rule: fast-moving items pass cleanly past stationary grabbable items
                    const otherFast = (typeof other.isFastMoving === 'function') ? other.isFastMoving() : false;
                    if ((selfFast && otherStat) || (otherFast && selfStat)) continue;
                }
                const minDist = itemR + (other.radius || MINI_MINE_BASE_RADIUS);
                const dx = this.x - other.x;
                if (dx > minDist || dx < -minDist) continue;
                const dy = this.y - other.y;
                if (dy > minDist || dy < -minDist) continue;
                const d = Math.sqrt(dx * dx + dy * dy);
                if (d < minDist) {
                    const nx = (d > 0.001) ? (dx / d) : 1;
                    const ny = (d > 0.001) ? (dy / d) : 0;
                    const half = (minDist - d) * 0.5;
                    this.x += nx * half;
                    this.y += ny * half;
                    other.x -= nx * half;
                    other.y -= ny * half;
                    const relVn = (other.vx - this.vx) * nx + (other.vy - this.vy) * ny;
                    if (relVn > 0) {
                        const imp = relVn * (0.5 * (1.0 + restitution));
                        this.vx += nx * imp;
                        this.vy += ny * imp;
                        other.vx -= nx * imp;
                        other.vy -= ny * imp;
                    }
                }
            }
        }

        _resolveIdleCollisions(dt) {
            const itemR = this.radius || MINI_MINE_BASE_RADIUS;

            // 1. Entity push collisions (whales + spine body nodes gently push idle mines on the floor)
            if (typeof entities !== 'undefined' && Array.isArray(entities)) {
                for (let i = 0; i < entities.length; i++) {
                    const ent = entities[i];
                    if (!ent || ent.isDead) continue;

                    const evx = ent.vx || 0;
                    const evy = ent.vy || 0;

                    if (ent.nodes && ent.nodes.length > 0) {
                        for (let n = 0; n < ent.nodes.length; n++) {
                            const node = ent.nodes[n];
                            if (!node) continue;
                            const nodeR = node.radius || ((ent.baseWidth || 26) * 0.48);
                            const minDist = itemR + nodeR;
                            const dx = this.x - node.x;
                            if (dx > minDist || dx < -minDist) continue;
                            const dy = this.y - node.y;
                            if (dy > minDist || dy < -minDist) continue;
                            const d = Math.sqrt(dx * dx + dy * dy);
                            if (d < minDist) {
                                const nx = (d > 0.001) ? (dx / d) : Math.cos(ent.angle || 0);
                                const ny = (d > 0.001) ? (dy / d) : Math.sin(ent.angle || 0);
                                const overlap = minDist - d;
                                this.x += nx * overlap;
                                this.y += ny * overlap;

                                const rvx = evx - this.vx;
                                const rvy = evy - this.vy;
                                const vn = rvx * nx + rvy * ny;
                                if (vn > 0) {
                                    this.vx += nx * vn * 0.92;
                                    this.vy += ny * vn * 0.92;
                                } else {
                                    const nudge = Math.min(220, overlap * 5.5);
                                    this.vx += nx * nudge;
                                    this.vy += ny * nudge;
                                }
                                const vt = rvx * (-ny) + rvy * nx;
                                this.angularVel += vt * 0.003 * (dt || 0.016) * 60;
                                const spd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                                if (spd > 560) {
                                    const inv = 560 / spd;
                                    this.vx *= inv;
                                    this.vy *= inv;
                                }
                            }
                        }
                    } else {
                        const entR = (ent.radius || (ent.baseWidth || 26) * 0.52);
                        const minDist = itemR + entR;
                        const dx = this.x - ent.x;
                        if (dx > minDist || dx < -minDist) continue;
                        const dy = this.y - ent.y;
                        if (dy > minDist || dy < -minDist) continue;
                        const d = Math.sqrt(dx * dx + dy * dy);
                        if (d < minDist) {
                            const nx = (d > 0.001) ? (dx / d) : Math.cos(ent.angle || 0);
                            const ny = (d > 0.001) ? (dy / d) : Math.sin(ent.angle || 0);
                            const overlap = minDist - d;
                            this.x += nx * overlap;
                            this.y += ny * overlap;
                            const vn = (evx - this.vx) * nx + (evy - this.vy) * ny;
                            if (vn > 0) {
                                this.vx += nx * vn * 0.92;
                                this.vy += ny * vn * 0.92;
                            }
                        }
                    }
                }
            }

            // 2. Item-to-item separation so pushed mines spread out naturally
            this._resolveItemToItemCollisions(0.10);

            // 3. Tusk deflection & dodgeball-parity scrape FX
            this._checkTuskCollisions(false, false);

            // 4. Static obstacle (including walls/ships) + mineral deposit push-out
            this._resolveStaticObjectCollisions(0.35, 0.0025);
        }

        _updateSiltFX(dt) {
            if (this.isCarried()) {
                this.siltTimer = 0.0;
                return;
            }
            const elev = (typeof this.getElevation === 'function') ? this.getElevation() : (this.elevation || 0);
            const curSpd = Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0));
            const siltOn = (typeof siltDisturbanceEnabled !== 'undefined' && siltDisturbanceEnabled);

            if (elev < 0.26 && curSpd > 28) {
                this.siltTimer = (this.siltTimer || 0) + dt;
                const interval = Math.max(0.05, 0.14 - (curSpd / 1200) * 0.08);
                if (this.siltTimer >= interval) {
                    this.siltTimer = 0;
                    if (siltOn && typeof spawnSiltBurst === 'function') {
                        const rollAng = Math.atan2(this.vy, this.vx);
                        const count = Math.min(3, Math.max(1, Math.round(curSpd / 100)));
                        spawnSiltBurst(this.x, this.y, count, rollAng + Math.PI, Math.PI * 0.7, 0.35, false, this.vx * 0.2, this.vy * 0.2);
                    }
                }
            } else {
                this.siltTimer = 0;
            }

            if (this.wasHighElev && elev <= 0.15) {
                if (curSpd > 40 && siltOn && typeof spawnSiltBurst === 'function') {
                    spawnSiltBurst(this.x, this.y, 4, null, Math.PI * 2, 0.45, false, this.vx * 0.2, this.vy * 0.2);
                }
                this.wasHighElev = false;
            } else if (elev > 0.30) {
                this.wasHighElev = true;
            }
        }

        _checkTuskCollisions(allowArmOnHit = false, allowSelfGrace = false) {
            if (typeof entities === 'undefined' || !Array.isArray(entities)) return false;
            const itemR = this.radius || MINI_MINE_BASE_RADIUS;
            let hitAny = false;

            for (let i = 0; i < entities.length; i++) {
                const ent = entities[i];
                if (!ent || ent.isDead || ent === this.carrier) continue;
                if (allowSelfGrace && ent === this.thrower && this.selfGraceTimer > 0) continue;
                if (typeof ent.getTuskLine !== 'function') continue;

                const tusk = ent.getTuskLine();
                if (!tusk || tusk.isDummy) continue;
                const rX = (tusk.rootX !== undefined) ? tusk.rootX : tusk.tipX;
                const rY = (tusk.rootY !== undefined) ? tusk.rootY : tusk.tipY;

                const halfW = Math.max(3.0, (tusk.baseWidth || ent.baseWidth || 26) * 0.16);
                const hitR = itemR + halfW;
                const minX = (rX < tusk.tipX ? rX : tusk.tipX) - hitR;
                const maxX = (rX > tusk.tipX ? rX : tusk.tipX) + hitR;
                if (this.x < minX || this.x > maxX) continue;
                const minY = (rY < tusk.tipY ? rY : tusk.tipY) - hitR;
                const maxY = (rY > tusk.tipY ? rY : tusk.tipY) + hitR;
                if (this.y < minY || this.y > maxY) continue;

                const dSeg = (typeof distToSegment === 'function')
                    ? distToSegment(this.x, this.y, rX, rY, tusk.tipX, tusk.tipY)
                    : Math.sqrt((this.x - tusk.tipX) * (this.x - tusk.tipX) + (this.y - tusk.tipY) * (this.y - tusk.tipY));
                const tipReach = Math.max(halfW + 1.5, 7.0);
                const dTip = Math.sqrt((this.x - tusk.tipX) * (this.x - tusk.tipX) + (this.y - tusk.tipY) * (this.y - tusk.tipY));
                if (dSeg >= hitR && dTip >= itemR + tipReach) continue;

                // Closest point on tusk segment for accurate contact normal & scrape origin
                const sdx = tusk.tipX - rX;
                const sdy = tusk.tipY - rY;
                const lenSq = sdx * sdx + sdy * sdy;
                let tSeg = 1.0;
                if (lenSq > 0.0001) {
                    tSeg = ((this.x - rX) * sdx + (this.y - rY) * sdy) / lenSq;
                    if (tSeg < 0) tSeg = 0;
                    else if (tSeg > 1) tSeg = 1;
                }
                const cpx = rX + sdx * tSeg;
                const cpy = rY + sdy * tSeg;
                const ox = this.x - cpx;
                const oy = this.y - cpy;
                const od = Math.sqrt(ox * ox + oy * oy);
                const nx = (od > 0.001) ? (ox / od) : Math.cos(ent.angle || 0);
                const ny = (od > 0.001) ? (oy / od) : Math.sin(ent.angle || 0);

                // Push strictly outside tusk hit radius
                const sepDist = (dTip < itemR + tipReach && dSeg >= hitR) ? (itemR + tipReach) : hitR;
                if (od < sepDist) {
                    const overlap = sepDist - od;
                    this.x += nx * overlap;
                    this.y += ny * overlap;
                }

                const preVx = this.vx || 0;
                const preVy = this.vy || 0;
                const incSpd = Math.sqrt(preVx * preVx + preVy * preVy);
                const evx = ent.vx || 0;
                const evy = ent.vy || 0;
                const entSpd = Math.sqrt(evx * evx + evy * evy);
                const rvx = preVx - evx;
                const rvy = preVy - evy;
                const relSpd = Math.sqrt(rvx * rvx + rvy * rvy);
                const relVn = rvx * nx + rvy * ny;

                if (relVn < 0) {
                    const bounce = 1.0 + 0.68;
                    this.vx = preVx - bounce * relVn * nx;
                    this.vy = preVy - bounce * relVn * ny;
                    const vt = rvx * (-ny) + rvy * nx;
                    this.angularVel += vt * 0.009;
                } else {
                    const whack = Math.max(120, entSpd * 0.85);
                    this.vx = preVx + nx * whack;
                    this.vy = preVy + ny * whack;
                }
                // Extra lunge impulse when tusk owner is dashing/retracting/boosting
                if (ent.isDashing || ent.isRetracting || ent.isBoosting) {
                    const dashBoost = Math.max(220, entSpd * 0.65);
                    this.vx += nx * dashBoost;
                    this.vy += ny * dashBoost;
                }

                const bumpAng = allowArmOnHit
                    ? Math.atan2(this.vy, this.vx)
                    : Math.atan2(this.y - cpy, this.x - cpx);
                const scrapeSpread = allowArmOnHit ? 1.0 : 0.95;
                const fxSpeed = Math.max(incSpd, entSpd, 140);
                if (this._tuskPingCooldown <= 0 && relSpd > 40 && typeof sfx !== 'undefined' && sfx && typeof sfx.playDodgeballPingAt === 'function') {
                    this._tuskPingCooldown = 0.08;
                    sfx.playDodgeballPingAt(cpx, cpy, 'whale', Math.max(relSpd, entSpd), { isTusk: true });
                }
                if (typeof trySpawnTuskBallScrapeFX === 'function') {
                    trySpawnTuskBallScrapeFX(this, ent, cpx, cpy, bumpAng, fxSpeed, scrapeSpread, Math.max(incSpd, relSpd));
                }

                hitAny = true;
                if (allowArmOnHit && typeof this.recessProngAndArm === 'function') {
                    this.recessProngAndArm(Math.atan2(-ny, -nx));
                    this.vx *= 0.72;
                    this.vy *= 0.72;
                    return true;
                }
            }
            return hitAny;
        }

        _clampToArenaBounds(restitution = 0.55) {
            const arenaW = (typeof ARENA_WIDTH !== 'undefined') ? ARENA_WIDTH : 2090;
            const arenaH = (typeof ARENA_HEIGHT !== 'undefined') ? ARENA_HEIGHT : 1188;
            const itemR = this.radius || MINI_MINE_BASE_RADIUS;
            const pad = itemR + 6;
            const preBorderSpd = Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0));
            let hitBorder = false;
            let wallNormX = 0;
            let wallNormY = 0;
            let wallHitX = this.x;
            let wallHitY = this.y;

            if (typeof isCircularArenaMode === 'function' && isCircularArenaMode() && typeof clampPointToCircularArena === 'function') {
                if (clampPointToCircularArena(this.x, this.y, this.vx || 0, this.vy || 0, pad, restitution, arenaW, arenaH)) {
                    const cHit = _circularArenaHitScratch;
                    this.x = cHit.x;
                    this.y = cHit.y;
                    this.vx = cHit.vx;
                    this.vy = cHit.vy;
                    wallNormX = cHit.nx;
                    wallNormY = cHit.ny;
                    wallHitX = cHit.hitX;
                    wallHitY = cHit.hitY;
                    hitBorder = true;
                }
            } else {
                if (this.x < pad) {
                    this.x = pad;
                    if (this.vx < 0) {
                        this.vx = -this.vx * restitution;
                        wallNormX = 1;
                        wallHitX = pad - itemR;
                        hitBorder = true;
                    }
                } else if (this.x > arenaW - pad) {
                    this.x = arenaW - pad;
                    if (this.vx > 0) {
                        this.vx = -this.vx * restitution;
                        wallNormX = -1;
                        wallHitX = arenaW - pad + itemR;
                        hitBorder = true;
                    }
                }
                if (this.y < pad) {
                    this.y = pad;
                    if (this.vy < 0) {
                        this.vy = -this.vy * restitution;
                        wallNormY = 1;
                        wallHitY = pad - itemR;
                        hitBorder = true;
                    }
                } else if (this.y > arenaH - pad) {
                    this.y = arenaH - pad;
                    if (this.vy > 0) {
                        this.vy = -this.vy * restitution;
                        wallNormY = -1;
                        wallHitY = arenaH - pad + itemR;
                        hitBorder = true;
                    }
                }
            }

            if (hitBorder) {
                if (this._obsPingCooldown <= 0 && preBorderSpd > 45 && typeof sfx !== 'undefined' && sfx && typeof sfx.playDodgeballPingAt === 'function') {
                    this._obsPingCooldown = 0.08;
                    sfx.playDodgeballPingAt(wallHitX, wallHitY, 'wall', preBorderSpd);
                }
                if (this._obsScrapeCooldown <= 0 && preBorderSpd > 85 && typeof spawnDodgeballScrapeFX === 'function') {
                    this._obsScrapeCooldown = 0.08;
                    const sprayAng = Math.atan2(this.vy + wallNormY * preBorderSpd * 0.65, this.vx + wallNormX * preBorderSpd * 0.65);
                    spawnDodgeballScrapeFX(wallHitX, wallHitY, sprayAng, preBorderSpd, 0.95);
                }
            }
        }

        _updateHeldAttachment(dt) {
            const c = this.carrier;
            if (!c || c.isDead || (typeof c.isFlipperSevered === 'function' && c.isFlipperSevered(this.attachedFlipper || 'right'))) {
                this.drop(0, 0);
                return;
            }
            this.syncScaleToWielder(c);
            const flipPos = getWhaleFlipperWorldPos(c, this.attachedFlipper || 'right', _flipperPosScratch);
            this.grabSettleProgress = Math.min(1.0, this.grabSettleProgress + dt / 0.16);
            const ease = this.grabSettleProgress * this.grabSettleProgress * (3.0 - 2.0 * this.grabSettleProgress);
            this.x = this.x + (flipPos.x - this.x) * Math.min(1.0, ease * 0.55 + 0.45);
            this.y = this.y + (flipPos.y - this.y) * Math.min(1.0, ease * 0.55 + 0.45);
            this.vx = c.vx || 0;
            this.vy = c.vy || 0;
            this.angle = flipPos.angle;
            this.elevation = 0.38;
            this.floorDepth = 0;
        }

        update(dt) {
            if (this.isDead) return;
            const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
            if (this.selfGraceTimer > 0) this.selfGraceTimer = Math.max(0, this.selfGraceTimer - safeDt);
            if (this.tuskScrapeCooldown > 0) this.tuskScrapeCooldown = Math.max(0, this.tuskScrapeCooldown - safeDt);
            if (this._tuskPingCooldown > 0) this._tuskPingCooldown = Math.max(0, this._tuskPingCooldown - safeDt);
            if (this._obsScrapeCooldown > 0) this._obsScrapeCooldown = Math.max(0, this._obsScrapeCooldown - safeDt);
            if (this._obsPingCooldown > 0) this._obsPingCooldown = Math.max(0, this._obsPingCooldown - safeDt);

            if (this.state === 'idle_world') {
                this.updateIdleWake(safeDt);
            } else if (this.state === 'held' || this.state === 'charging') {
                this._updateHeldAttachment(safeDt);
            } else if (this.state === 'projectile') {
                this.updateProjectile(safeDt);
            }
            this._updateSiltFX(safeDt);
            this.updateInk(safeDt);
            this.updateTrail(safeDt);

            const targetOut = (this.state === 'idle_world' && (this.isApproached || this.isGrabCandidate)) ? 1.0 : 0.0;
            this.outlineAlpha += (targetOut - this.outlineAlpha) * Math.min(1.0, safeDt * 14.0);
            const targetPrompt = (this.state === 'idle_world' && this.isGrabCandidate) ? 1.0 : 0.0;
            this.promptAlpha += (targetPrompt - this.promptAlpha) * Math.min(1.0, safeDt * 16.0);
        }

        updateProjectile(dt) {
            const drag = Math.exp(-1.18 * dt);
            this.vx *= drag;
            this.vy *= drag;
            this.x += this.vx * dt;
            this.y += this.vy * dt;
            this.angle += this.angularVel * dt;
            this.angularVel *= Math.exp(-1.6 * dt);
            this._clampToArenaBounds(0.60);

            const spd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
            this.elevation = Math.max(0.0, Math.min(0.42, (spd / 950) * 0.42));
            this.floorDepth = 1.0 - this.elevation * 0.7;

            if (spd <= ITEM_STOP_SPEED) {
                this.vx = 0;
                this.vy = 0;
                this.state = 'idle_world';
                this.floorDepth = 1.0;
                this.elevation = 0.0;
                this.thrower = null;
            }
        }
    }

    /**
     * Mini Mine (`mini_mine`): throwable compact mine matching the concept art in the game's
     * machined steel vector art style. Zero-WASM Verlet short chain, 6 spring-physics prongs
     * (4 perimeter horns + 2 foreshortened face horns), 0.56s armed fuse (20% faster), 0.7x blast power,
     * pooled shrapnelFx, and dud re-grab rule.
     */
    class MiniMine extends GrabbableItem {
        constructor(x = 0, y = 0) {
            super(x, y, { typeId: 'mini_mine', category: 'throwable', radius: MINI_MINE_BASE_RADIUS, angle: 0.0 });
            this.powerScale = MINI_MINE_POWER_SCALE;
            this.fuseDuration = MINI_MINE_FUSE_SEC;
            this.fuseTimer = 0.0;
            this.isArmed = false;
            this.isExploded = false;
            this.hasRecessedProng = false;
            this.pulseFactor = 0.0;
            this.prevVx = 0;
            this.prevVy = 0;

            // 6 animated contact prongs matching the concept sketch silhouette
            this.prongs = [
                { angle: -2.52, baseLen: 9.2, isFace: false, recess: 0, recessVel: 0, stiffness: 190, damping: 14.0, isTriggered: false }, // top-left
                { angle:  2.42, baseLen: 9.0, isFace: false, recess: 0, recessVel: 0, stiffness: 205, damping: 15.0, isTriggered: false }, // bottom-left
                { angle:  0.04, baseLen: 9.4, isFace: false, recess: 0, recessVel: 0, stiffness: 185, damping: 13.5, isTriggered: false }, // right
                { angle:  1.72, baseLen: 6.2, isFace: false, recess: 0, recessVel: 0, stiffness: 195, damping: 14.5, isTriggered: false }, // bottom stub
                { angle: -0.62, baseLen: 6.4, isFace: true,  recess: 0, recessVel: 0, stiffness: 215, damping: 16.0, isTriggered: false }, // upper-right face prong
                { angle:  0.66, baseLen: 5.8, isFace: true,  recess: 0, recessVel: 0, stiffness: 200, damping: 15.0, isTriggered: false }  // lower-right face prong
            ];

            // Instant zero-WASM Verlet short chain (5 nodes = 4 chunky legible interlocking links + ring)
            this.chainSegLen = 4.6;
            this.chain = _createShortVerletChain(5, this.chainSegLen);
            const anchor = this._getChainAnchor(_chainAnchorScratch);
            this.chain.resetChain(anchor.x, anchor.y, 0.72, 0.69, this.chainSegLen);
        }

        isFastMoving() {
            if (this.isCarried()) return false;
            return Math.sqrt((this.vx || 0) * (this.vx || 0) + (this.vy || 0) * (this.vy || 0)) >= MINI_MINE_YELLOW_SPEED_THRESHOLD;
        }

        _getChainAnchor(out) {
            const chainAng = this.angle + 1.02;
            out.x = this.x + Math.cos(chainAng) * (this.radius * 0.90);
            out.y = this.y + Math.sin(chainAng) * (this.radius * 0.90);
            return out;
        }

        recessProngAndArm(hitAngle) {
            if (this.isExploded) return -1;
            let bestIdx = 0;
            let bestDiff = Infinity;
            for (let i = 0; i < this.prongs.length; i++) {
                const pAng = this.angle + this.prongs[i].angle;
                const diff = Math.abs(Math.atan2(Math.sin(pAng - hitAngle), Math.cos(pAng - hitAngle)));
                if (diff < bestDiff) {
                    bestDiff = diff;
                    bestIdx = i;
                }
            }
            const pr = this.prongs[bestIdx];
            pr.recess = 0.78;
            pr.recessVel = 0;
            pr.isTriggered = true;
            this.hasRecessedProng = true;

            if (!this.isArmed) {
                this.isArmed = true;
                this.state = 'armed';
                this.fuseTimer = this.fuseDuration;
                this.pulseFactor = 1.0;
                if (typeof sfx !== 'undefined' && sfx && typeof sfx.playNavalMineArm === 'function') {
                    sfx.playNavalMineArm(this.x, this.y);
                }
            }
            return bestIdx;
        }

        _updateProngSprings(dt) {
            const invDt = 1.0 / Math.max(0.008, dt);
            const accX = (this.vx - this.prevVx) * invDt;
            const accY = (this.vy - this.prevVy) * invDt;
            this.prevVx = this.vx;
            this.prevVy = this.vy;

            for (let i = 0; i < this.prongs.length; i++) {
                const pr = this.prongs[i];
                const target = pr.isTriggered ? 0.78 : 0.0;
                const worldAng = this.angle + pr.angle;
                const accProj = (accX * Math.cos(worldAng) + accY * Math.sin(worldAng)) * 0.00018;
                const springForce = (target - pr.recess) * pr.stiffness - pr.recessVel * pr.damping;
                pr.recessVel += (springForce + accProj) * dt;
                pr.recess = Math.max(0.0, Math.min(0.92, pr.recess + pr.recessVel * dt));
            }
        }

        _updateChain(dt) {
            if (!this.chain) return;
            this.chain.setIgnoredEntity(this.isCarried() ? this.carrier : null);
            const anchor = this._getChainAnchor(_chainAnchorScratch);
            const ents = (typeof entities !== 'undefined' && Array.isArray(entities)) ? entities : null;
            const obs = (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) ? obstacles : null;
            this.chain.stepFreeChain(dt, anchor.x, anchor.y, this.vx, this.vy, this.chainSegLen, ents, obs);
        }

        _resolveEntityCollisions(allowArmOnHit = false, allowSelfGrace = false, restitution = 0.42) {
            const hasEnts = (typeof entities !== 'undefined' && Array.isArray(entities) && entities.length > 0);
            const hasSquids = (typeof envSquids !== 'undefined' && Array.isArray(envSquids) && envSquids.length > 0);
            if (!hasEnts && !hasSquids) return false;
            const itemR = this.radius || MINI_MINE_BASE_RADIUS;
            const armPad = allowArmOnHit ? 6.0 : 0.0;
            const mineMass = Math.max(0.2, this.effectiveMass || this.baseMass || 1.0);
            const invMineMass = 1.0 / mineMass;
            let hitAny = false;
            let armedNow = false;

            const resolveSquidCircle = (sq, nodeRef, cx, cy, cRad, isArmSeg) => {
                const pad = isArmSeg ? 0.0 : armPad;
                const minDist = itemR + pad + cRad;
                const dx = this.x - cx;
                if (dx > minDist || dx < -minDist) return false;
                const dy = this.y - cy;
                if (dy > minDist || dy < -minDist) return false;
                const d2 = dx * dx + dy * dy;
                if (d2 >= minDist * minDist) return false;
                const d = Math.sqrt(d2);

                const nx = (d > 0.001) ? (dx / d) : (Math.cos(Math.atan2(this.vy || 0, this.vx || 1)) * -1);
                const ny = (d > 0.001) ? (dy / d) : (Math.sin(Math.atan2(this.vy || 0, this.vx || 1)) * -1);

                const sqScale = sq.scale || ((typeof Squid !== 'undefined' && typeof Squid.getScaleForLevel === 'function') ? Squid.getScaleForLevel(sq.level) : 1.0);
                const sqMass = Math.max(0.2, sq.mass || (1.4 * sqScale));
                const invSqMass = 1.0 / sqMass;
                const invSum = invMineMass + invSqMass;
                const mineShare = invMineMass / invSum;
                const sqShare = invSqMass / invSum;

                const solidDist = itemR + cRad;
                if (d < solidDist) {
                    const overlap = solidDist - d;
                    this.x += nx * overlap * mineShare;
                    this.y += ny * overlap * mineShare;
                    if (nodeRef) {
                        const nodeFrac = isArmSeg ? 0.75 : 0.65;
                        const bodyFrac = 1.0 - nodeFrac;
                        nodeRef.x -= nx * overlap * sqShare * nodeFrac;
                        nodeRef.y -= ny * overlap * sqShare * nodeFrac;
                        sq.x -= nx * overlap * sqShare * bodyFrac;
                        sq.y -= ny * overlap * sqShare * bodyFrac;
                    } else {
                        sq.x -= nx * overlap * sqShare;
                        sq.y -= ny * overlap * sqShare;
                    }
                }

                const svx = (nodeRef && typeof nodeRef.vx === 'number') ? nodeRef.vx : (sq.vx || 0);
                const svy = (nodeRef && typeof nodeRef.vy === 'number') ? nodeRef.vy : (sq.vy || 0);
                const rvx = this.vx - svx;
                const rvy = this.vy - svy;
                const vn = rvx * nx + rvy * ny;
                const vt = rvx * (-ny) + rvy * nx;
                const sqRest = isArmSeg ? (restitution * 0.65) : restitution;

                if (vn < 0) {
                    const imp = -(1.0 + sqRest) * vn / invSum;
                    this.vx += imp * invMineMass * nx;
                    this.vy += imp * invMineMass * ny;
                    this.vx -= (-ny) * vt * 0.18;
                    this.vy -= nx * vt * 0.18;
                    this.angularVel += vt * 0.006;

                    const sqImp = imp * invSqMass * (isArmSeg ? 0.45 : 1.0);
                    sq.vx = (sq.vx || 0) - nx * sqImp * (isArmSeg ? 0.35 : 1.0);
                    sq.vy = (sq.vy || 0) - ny * sqImp * (isArmSeg ? 0.35 : 1.0);
                    if (nodeRef) {
                        nodeRef.vx = (nodeRef.vx || 0) - nx * sqImp * 0.65;
                        nodeRef.vy = (nodeRef.vy || 0) - ny * sqImp * 0.65;
                    }
                } else if (d < solidDist) {
                    const push = Math.min(180, (solidDist - d) * 4.5);
                    this.vx += nx * push * mineShare;
                    this.vy += ny * push * mineShare;
                    sq.vx = (sq.vx || 0) - nx * push * sqShare;
                    sq.vy = (sq.vy || 0) - ny * push * sqShare;
                }

                sq.frightIntensity = Math.max(sq.frightIntensity || 0, 0.85);
                hitAny = true;

                // Arm/prong trigger when struck with sufficient impact speed
                if (!isArmSeg && allowArmOnHit && !armedNow && (vn < -40 || Math.sqrt(rvx * rvx + rvy * rvy) >= 85)) {
                    armedNow = true;
                    this.recessProngAndArm(Math.atan2(-ny, -nx));
                    this.vx *= 0.55;
                    this.vy *= 0.55;
                }
                return true;
            };

            const resolveOneSquid = (sq) => {
                if (!sq || sq.isDead) return false;
                if (allowSelfGrace && sq === this.thrower && this.selfGraceTimer > 0) return false;
                const sqScale = sq.scale || 1.0;
                const headR = sq.radius || (16 * sqScale);
                const pad = itemR + armPad + headR + 12;
                if (sq._bbMinX !== undefined) {
                    if (this.x < sq._bbMinX - pad || this.x > sq._bbMaxX + pad || this.y < sq._bbMinY - pad || this.y > sq._bbMaxY + pad) {
                        return false;
                    }
                } else {
                    const rough = 120 * sqScale + pad;
                    if (Math.abs(this.x - sq.x) > rough || Math.abs(this.y - sq.y) > rough) return false;
                }

                if (resolveSquidCircle(sq, null, sq.x, sq.y, headR, false) && allowArmOnHit && armedNow) {
                    return true;
                }
                const mNodes = sq.mantleNodes;
                if (mNodes && mNodes.length > 0) {
                    for (let m = 0; m < mNodes.length; m++) {
                        const mn = mNodes[m];
                        if (!mn) continue;
                        if (resolveSquidCircle(sq, mn, mn.x, mn.y, mn.radius || (12 * sqScale), false) && allowArmOnHit && armedNow) {
                            return true;
                        }
                    }
                }
                const arms = sq.arms;
                if (arms && arms.length > 0) {
                    for (let a = 0; a < arms.length; a++) {
                        const segs = arms[a] && arms[a].segments;
                        if (!segs) continue;
                        for (let s = 0; s < segs.length; s++) {
                            const seg = segs[s];
                            if (!seg) continue;
                            resolveSquidCircle(sq, seg, seg.x, seg.y, seg.radius || (4 * sqScale), true);
                        }
                    }
                }
                return false;
            };

            if (hasEnts) {
                for (let i = 0; i < entities.length; i++) {
                    const ent = entities[i];
                    if (!ent || ent.isDead) continue;
                    if (allowSelfGrace && ent === this.thrower && this.selfGraceTimer > 0) continue;

                    if (ent.isSquid) {
                        if (resolveOneSquid(ent)) return true;
                        continue;
                    }

                    const evx = ent.vx || 0;
                    const evy = ent.vy || 0;

                    const resolveCircle = (cx, cy, cRad, nodeRef) => {
                        const minDist = itemR + armPad + cRad;
                        const dx = this.x - cx;
                        if (dx > minDist || dx < -minDist) return false;
                        const dy = this.y - cy;
                        if (dy > minDist || dy < -minDist) return false;
                        const d = Math.sqrt(dx * dx + dy * dy);
                        if (d >= minDist) return false;

                        const nx = (d > 0.001) ? (dx / d) : (Math.cos(Math.atan2(this.vy || 0, this.vx || 1)) * -1);
                        const ny = (d > 0.001) ? (dy / d) : (Math.sin(Math.atan2(this.vy || 0, this.vx || 1)) * -1);
                        // Physically push mine strictly outside solid body radius (no clipping!)
                        const solidDist = itemR + cRad;
                        if (d < solidDist) {
                            const overlap = solidDist - d;
                            this.x += nx * overlap;
                            this.y += ny * overlap;
                        }

                        const rvx = this.vx - evx;
                        const rvy = this.vy - evy;
                        const vn = rvx * nx + rvy * ny;
                        const vt = rvx * (-ny) + rvy * nx;
                        if (vn < 0) {
                            const bounce = 1.0 + restitution;
                            this.vx -= bounce * vn * nx;
                            this.vy -= bounce * vn * ny;
                            // Damp tangential slide & add physical glancing spin
                            this.vx -= (-ny) * vt * 0.22;
                            this.vy -= nx * vt * 0.22;
                            this.angularVel += vt * 0.006;

                            // Light physical thud impulse onto struck entity
                            if (allowArmOnHit && !armedNow) {
                                const knock = Math.min(280, -vn * 0.24);
                                ent.vx = (ent.vx || 0) - nx * knock;
                                ent.vy = (ent.vy || 0) - ny * knock;
                                if (nodeRef) {
                                    nodeRef.vx = (nodeRef.vx || 0) - nx * knock * 0.35;
                                    nodeRef.vy = (nodeRef.vy || 0) - ny * knock * 0.35;
                                }
                            }
                        } else if (d < solidDist) {
                            const push = Math.min(200, (solidDist - d) * 5.0);
                            this.vx += nx * push;
                            this.vy += ny * push;
                        }

                        hitAny = true;
                        if (allowArmOnHit && !armedNow) {
                            armedNow = true;
                            // Recess the prong pointing INTO the struck entity (-nx, -ny)
                            this.recessProngAndArm(Math.atan2(-ny, -nx));
                            this.vx *= 0.55;
                            this.vy *= 0.55;
                        }
                        return true;
                    };

                    if (ent.nodes && ent.nodes.length > 0) {
                        for (let n = 0; n < ent.nodes.length; n++) {
                            const node = ent.nodes[n];
                            if (!node) continue;
                            const nodeR = node.radius || ((ent.baseWidth || 26) * 0.48);
                            if (resolveCircle(node.x, node.y, nodeR, node) && allowArmOnHit && armedNow) {
                                return true;
                            }
                        }
                    } else {
                        const entR = (ent.radius || (ent.baseWidth || 26) * 0.52);
                        if (resolveCircle(ent.x, ent.y, entR, null) && allowArmOnHit && armedNow) {
                            return true;
                        }
                    }
                }
            }

            if (hasSquids) {
                for (let s = 0; s < envSquids.length; s++) {
                    const sq = envSquids[s];
                    if (!sq || sq.isDead) continue;
                    if (hasEnts && entities.indexOf(sq) !== -1) continue;
                    if (resolveOneSquid(sq)) return true;
                }
            }
            return hitAny;
        }

        _checkEntityContacts() {
            return this._resolveEntityCollisions(true, true, 0.42);
        }

        _checkObstacleBounces() {
            this._resolveStaticObjectCollisions(0.55, 0.005);
        }

        updateProjectile(dt) {
            const drag = Math.exp(-1.18 * dt);
            this.vx *= drag;
            this.vy *= drag;
            this.angularVel *= Math.exp(-1.6 * dt);

            // Swept substepping prevents fast throws from tunneling through whales, walls, or rocks
            const totalSpd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
            const maxStep = Math.max(6.0, (this.radius || MINI_MINE_BASE_RADIUS) * 0.55);
            const subSteps = Math.max(1, Math.min(8, Math.ceil((totalSpd * dt) / maxStep)));
            const subDt = dt / subSteps;

            for (let s = 0; s < subSteps; s++) {
                this.x += this.vx * subDt;
                this.y += this.vy * subDt;
                this.angle += this.angularVel * subDt;
                this._clampToArenaBounds(0.62);
                this._resolveStaticObjectCollisions(0.55, 0.005);
                this._resolveItemToItemCollisions(0.55);
                if (this._checkTuskCollisions(true, true)) {
                    this._resolveStaticObjectCollisions(0.45, 0.003);
                    this._resolveItemToItemCollisions(0.35);
                    this._clampToArenaBounds(0.5);
                    this.syncFloorDepth();
                    return;
                }
                if (this._resolveEntityCollisions(true, true, 0.42)) {
                    // Push cleanly clear of any obstacle/item if arm bounce tucked mine into a wall
                    this._resolveStaticObjectCollisions(0.45, 0.003);
                    this._resolveItemToItemCollisions(0.35);
                    this._clampToArenaBounds(0.5);
                    this.syncFloorDepth();
                    return;
                }
            }

            const spd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
            this.syncFloorDepth();

            if (spd <= ITEM_STOP_SPEED && !this.hasRecessedProng) {
                this.vx = 0;
                this.vy = 0;
                this.state = 'idle_world';
                this.elevation = 0.0;
                this.floorDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
                this.thrower = null;
            }
        }

        update(dt) {
            if (this.isDead || this.isExploded) return;
            const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;

            if (this.state === 'armed') {
                if (this.tuskScrapeCooldown > 0) this.tuskScrapeCooldown = Math.max(0, this.tuskScrapeCooldown - safeDt);
                if (this._tuskPingCooldown > 0) this._tuskPingCooldown = Math.max(0, this._tuskPingCooldown - safeDt);
                if (this._obsScrapeCooldown > 0) this._obsScrapeCooldown = Math.max(0, this._obsScrapeCooldown - safeDt);
                if (this._obsPingCooldown > 0) this._obsPingCooldown = Math.max(0, this._obsPingCooldown - safeDt);
                const drag = Math.exp(-3.4 * safeDt);
                this.vx *= drag;
                this.vy *= drag;
                this.angularVel *= Math.exp(-2.8 * safeDt);

                // Substepped solid physics while armed so the activated mine NEVER clips into whales, walls, rocks, tusks, or other mines
                const spd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                const maxStep = Math.max(8.0, (this.radius || MINI_MINE_BASE_RADIUS) * 0.70);
                const subSteps = Math.max(1, Math.min(4, Math.ceil((spd * safeDt) / maxStep)));
                const subDt = safeDt / subSteps;
                for (let s = 0; s < subSteps; s++) {
                    this.x += this.vx * subDt;
                    this.y += this.vy * subDt;
                    this.angle += this.angularVel * subDt;
                    this._clampToArenaBounds(0.5);
                    this._resolveStaticObjectCollisions(0.45, 0.004);
                    this._resolveItemToItemCollisions(0.40);
                    this._checkTuskCollisions(false, false);
                    this._resolveEntityCollisions(false, false, 0.45);
                    this._resolveStaticObjectCollisions(0.45, 0.004);
                    this._clampToArenaBounds(0.5);
                }

                this.syncFloorDepth();
                this._updateSiltFX(safeDt);
                this.fuseTimer = Math.max(0.0, this.fuseTimer - safeDt);
                const progress = 1.0 - (this.fuseTimer / Math.max(0.001, this.fuseDuration));
                const blinkFreq = 4.0 + progress * 16.0;
                this.pulseFactor = 0.5 + 0.5 * Math.sin(progress * Math.PI * 2 * blinkFreq * this.fuseDuration);
                if (this.fuseTimer <= 0.0) {
                    this.explode();
                    return;
                }
            } else {
                super.update(safeDt);
            }

            this._updateProngSprings(safeDt);
            this._updateChain(safeDt);
            if (this.state === 'armed') {
                this.updateInk(safeDt);
                this.updateTrail(safeDt);
            }
        }

        explode() {
            if (this.isExploded) return;
            this.isExploded = true;
            this.isDead = true;
            this.pulseFactor = 0.0;

            const baseRadius = (typeof NAVAL_MINE_BLAST_RADIUS !== 'undefined') ? NAVAL_MINE_BLAST_RADIUS : 680;
            const scaledRadius = baseRadius * this.powerScale;
            if (typeof executeNavalMineBlast === 'function') {
                executeNavalMineBlast(this.x, this.y, {
                    powerScale: this.powerScale,
                    blastRadius: scaledRadius,
                    emitShrapnel: true,
                    noKillEntity: this.thrower || null,
                    throwerTeam: this.thrower ? (this.thrower.team || 0) : 0,
                    dazeRadius: scaledRadius * 1.45,
                    maxDaze: 65
                });
            } else if (typeof spawnShrapnelFX === 'function') {
                spawnShrapnelFX(this.x, this.y, 18, this.powerScale);
            }
            if (this.carrier) {
                const c = this.carrier;
                if (typeof c.setFlipperItem === 'function' && this.attachedFlipper && c.getFlipperItem(this.attachedFlipper) === this) {
                    c.setFlipperItem(this.attachedFlipper, null);
                } else {
                    if (c.leftFlipperItem === this) c.leftFlipperItem = null;
                    if (c.rightFlipperItem === this) c.rightFlipperItem = null;
                    if (c.heldItem === this) {
                        c.heldItem = null;
                        c.heldItemFlipper = null;
                    }
                }
            }
            this.carrier = null;
            this.attachedFlipper = null;
        }
    }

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
            isJavelin: Boolean(def.isJavelin || cat === 'javelin'),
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

    function spawnMiniMine(x, y) {
        return spawnGrabbableItem('mini_mine', x, y);
    }

    registerGrabbableItemType({
        id: 'mini_mine',
        label: 'Mini Mine',
        category: 'throwable',
        description: 'Compact physics-prong mine (0.7s fuse, 0.7x blast)',
        create: (x, y) => new MiniMine(x, y)
    });

    // ========================================================================
    // Milestone 5 — Weapon Archetypes & In-House Matter.js Flail Chain Physics
    // (No weapon impact FX in this milestone; strictly NO Rapier2D for flail!)
    // ========================================================================

    const DEFAULT_WHALE_BODY_LENGTH = 120.0;
    const _weaponLineScratch = { rootX: 0, rootY: 0, tipX: 0, tipY: 0, dirX: 1, dirY: 0, length: 0, radius: 6 };
    const _flailAnchorScratch = { x: 0, y: 0, sockX: 0, sockY: 0, angle: 0 };

    function getWhaleBodyLength(whale) {
        if (!whale) return DEFAULT_WHALE_BODY_LENGTH;
        if (typeof whale.getBodyLength === 'function') {
            const custom = whale.getBodyLength();
            if (typeof custom === 'number' && Number.isFinite(custom) && custom > 10) return custom;
        }
        if (whale.nodes && whale.nodes.length >= 2) {
            let sum = 0;
            for (let i = 0; i < whale.nodes.length - 1; i++) {
                const a = whale.nodes[i];
                const b = whale.nodes[i + 1];
                if (a && b) sum += Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y));
            }
            if (sum > 10) return sum;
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
            maxDurability: 100,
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
            armorDamageMult: 0.55,
            shieldDamageMult: 0.50,
            weaponBreakMult: 0.55,
            armorBreakMult: 0.45,
            shieldBreakMult: 0.45,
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
            lengthRatio: 0.66, // 10% longer haft for heavier leverage and reach
            physicsMode: 'rigid_flipper',
            mass: 1.98,
            baseRadius: 11.5,
            maxDurability: 120,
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
            armorDamageMult: 0.90,
            shieldDamageMult: 0.85,
            weaponBreakMult: 1.15,
            armorBreakMult: 1.15,
            shieldBreakMult: 1.10,
            stabDamageMult: 0.0, // straight-on pokes deal zero damage — must swing sideways
            canImpale: false,
            impaleKillsUnarmored: false,
            canSlash: true,
            canSliceExposed: true,
            canBashHeadOn: false,
            canBypassShieldOnFlank: false,
            aoeRadius: 16,
            multiSegmentHits: false,
            flipperSpringK: 820,
            flipperDampingK: 44,
            gripRatio: 0.14,
            comRatio: 0.78, // distinctly top-heavy head far from the grip
            holdOutwardAngle: 0.54,
            swingInertia: 1.45,
            inertia: 2.31,
            swingTorque: 51.48, // +10% from 46.8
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
            lengthRatio: 0.70, // 7-link chain length is 70% of whale length (0.10 per link)
            physicsMode: 'matter_js_flail',
            mass: 2.85,
            baseRadius: 13.5,
            maxDurability: 150,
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
            hitSpeedMin: 95,
            hitSpeedMax: 680,
            maxAffectedSegments: 3,
            secondaryMult: 1 / 3,
            impaleSpeedThreshold: 9999,
            minStrikeSpeed: 95,
            armorDamageMult: 1.65,
            shieldDamageMult: 1.85,
            weaponBreakMult: 2.25,
            armorBreakMult: 2.15,
            shieldBreakMult: 2.35,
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
    let _nextMatterBodyId = 1;
    let _nextMatterConstraintId = 1;

    class MatterFlailChain {
        constructor(linkCount = 6, chainLength = 72, headRadius = 13.5, headMass = 4.2) {
            this.engineType = 'in-house-matter-js';
            this.usesRapier = false;
            this.linkCount = Math.max(2, linkCount | 0);
            this.totalLength = Math.max(12, Number(chainLength) || 72);
            this.segmentLength = this.totalLength / this.linkCount;
            this.headRadius = Math.max(6, Number(headRadius) || 13.5);
            this.headMass = Math.max(1.0, Number(headMass) || 4.2);
            this.ignoredEntity = null;
            this.positionIterations = 10;
            this.velocityIterations = 2;
            this.gravity = { x: 0, y: 0 };

            this.bodies = [];
            this.constraints = [];
            // View mirroring Matter body positions so existing _drawInterlockingChain renders directly
            this.nodes = [];

            const count = this.linkCount + 1;
            for (let i = 0; i < count; i++) {
                const isAnchor = (i === 0);
                const isHead = (i === count - 1);
                const mass = isAnchor ? Infinity : (isHead ? this.headMass : 0.35);
                const body = {
                    id: _nextMatterBodyId++,
                    label: isAnchor ? 'flail_anchor' : (isHead ? 'flail_head' : 'flail_link'),
                    position: { x: 0, y: 0 },
                    positionPrev: { x: 0, y: 0 },
                    velocity: { x: 0, y: 0 },
                    force: { x: 0, y: 0 },
                    angle: 0,
                    angularVelocity: 0,
                    mass,
                    inverseMass: isAnchor ? 0 : (1.0 / mass),
                    frictionAir: isHead ? 0.011 : 0.018,
                    restitution: isHead ? 0.35 : 0.15,
                    circleRadius: isHead ? this.headRadius : 3.2,
                    isStatic: isAnchor,
                    x: 0,
                    y: 0
                };
                this.bodies.push(body);
                this.nodes.push(body);
            }

            this.anchorBody = this.bodies[0];
            this.headBody = this.bodies[count - 1];

            for (let i = 0; i < count - 1; i++) {
                const bA = this.bodies[i];
                const bB = this.bodies[i + 1];
                this.constraints.push({
                    id: _nextMatterConstraintId++,
                    label: 'flail_chain_constraint',
                    bodyA: bA,
                    bodyB: bB,
                    pointA: { x: 0, y: 0 },
                    pointB: { x: 0, y: 0 },
                    length: this.segmentLength,
                    stiffness: 0.96,
                    damping: 0.08
                });
            }

            this.world = {
                bodies: this.bodies,
                constraints: this.constraints,
                gravity: this.gravity
            };
            this.engine = {
                type: 'in-house-matter-js',
                world: this.world,
                positionIterations: this.positionIterations,
                velocityIterations: this.velocityIterations,
                update: (deltaMs) => this.update(deltaMs)
            };
        }

        setIgnoredEntity(ent) {
            this.ignoredEntity = ent || null;
        }

        setChainLength(chainLength) {
            const clamped = Math.max(12, Number(chainLength) || this.totalLength);
            this.totalLength = clamped;
            this.segmentLength = clamped / this.linkCount;
            for (let i = 0; i < this.constraints.length; i++) {
                this.constraints[i].length = this.segmentLength;
            }
        }

        resetChain(ax, ay, dirX = 1, dirY = 0, chainLength = this.totalLength) {
            this.setChainLength(chainLength);
            const len = Math.sqrt(dirX * dirX + dirY * dirY) || 1;
            const ux = dirX / len;
            const uy = dirY / len;
            const sLen = this.segmentLength;
            for (let i = 0; i < this.bodies.length; i++) {
                const b = this.bodies[i];
                const px = ax + ux * sLen * i;
                const py = ay + uy * sLen * i;
                b.position.x = px;
                b.position.y = py;
                b.positionPrev.x = px;
                b.positionPrev.y = py;
                b.x = px;
                b.y = py;
                b.velocity.x = 0;
                b.velocity.y = 0;
                b.force.x = 0;
                b.force.y = 0;
                b.angle = Math.atan2(uy, ux);
                b.angularVelocity = 0;
            }
        }

        _solveConstraints() {
            const constraints = this.constraints;
            const cLen = constraints.length;
            for (let iter = 0; iter < this.positionIterations; iter++) {
                for (let i = 0; i < cLen; i++) {
                    const c = constraints[i];
                    const bA = c.bodyA;
                    const bB = c.bodyB;
                    const dx = bB.position.x - bA.position.x;
                    const dy = bB.position.y - bA.position.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    if (dist < 1e-6) continue;
                    const wSum = bA.inverseMass + bB.inverseMass;
                    if (wSum <= 0) continue;
                    const diff = (dist - c.length) / dist;
                    const stiffness = c.stiffness;
                    const corrX = dx * diff * stiffness;
                    const corrY = dy * diff * stiffness;
                    if (!bA.isStatic) {
                        const shareA = bA.inverseMass / wSum;
                        bA.position.x += corrX * shareA;
                        bA.position.y += corrY * shareA;
                    }
                    if (!bB.isStatic) {
                        const shareB = bB.inverseMass / wSum;
                        bB.position.x -= corrX * shareB;
                        bB.position.y -= corrY * shareB;
                    }
                }
            }
        }

        _resolveWorldCollisions(optEntities, optObstacles) {
            const arenaW = (typeof ARENA_WIDTH !== 'undefined') ? ARENA_WIDTH : 2200;
            const arenaH = (typeof ARENA_HEIGHT !== 'undefined') ? ARENA_HEIGHT : 2200;
            const bodies = this.bodies;
            const bLen = bodies.length;
            const ignored = this.ignoredEntity;

            for (let i = 1; i < bLen; i++) {
                const b = bodies[i];
                const r = b.circleRadius;
                if (typeof isCircularArenaMode === 'function' && isCircularArenaMode() && typeof clampPointToCircularArena === 'function') {
                    if (clampPointToCircularArena(b.position.x, b.position.y, 0, 0, r, 0.0, arenaW, arenaH)) {
                        b.position.x = _circularArenaHitScratch.x;
                        b.position.y = _circularArenaHitScratch.y;
                    }
                } else {
                    if (b.position.x < r) b.position.x = r;
                    else if (b.position.x > arenaW - r) b.position.x = arenaW - r;
                    if (b.position.y < r) b.position.y = r;
                    else if (b.position.y > arenaH - r) b.position.y = arenaH - r;
                }

                if (optObstacles && optObstacles.length > 0) {
                    for (let o = 0; o < optObstacles.length; o++) {
                        const obs = optObstacles[o];
                        if (!obs) continue;
                        if (typeof obs.resolveCircleCollision === 'function') {
                            const hit = obs.resolveCircleCollision(b.position.x, b.position.y, r);
                            if (hit && hit.overlap > 0) {
                                b.position.x += hit.nx * hit.overlap;
                                b.position.y += hit.ny * hit.overlap;
                            }
                            continue;
                        }
                        const hitR = (obs.radius || 40) + r;
                        const dx = b.position.x - obs.x;
                        if (dx > hitR || dx < -hitR) continue;
                        const dy = b.position.y - obs.y;
                        if (dy > hitR || dy < -hitR) continue;
                        const d = Math.sqrt(dx * dx + dy * dy);
                        if (d > 0.001 && d < hitR) {
                            const push = (hitR - d) / d;
                            b.position.x += dx * push;
                            b.position.y += dy * push;
                        }
                    }
                }

                // Soft deflection against ALL spine segments of non-carrier entities for chain links; head strike damage happens in collision_combat.js
                if (i < bLen - 1 && optEntities && optEntities.length > 0) {
                    const bx = b.position.x;
                    const by = b.position.y;
                    for (let e = 0; e < optEntities.length; e++) {
                        const ent = optEntities[e];
                        if (!ent || ent === ignored || ent.isDead) continue;
                        if (ent._bbMinX !== undefined) {
                            if (bx + r < ent._bbMinX || bx - r > ent._bbMaxX || by + r < ent._bbMinY || by - r > ent._bbMaxY) continue;
                        } else {
                            const maxReach = (ent.baseWidth || 28) * 2.5 + 140 + r;
                            if (Math.abs(bx - ent.x) > maxReach || Math.abs(by - ent.y) > maxReach) continue;
                        }
                        const nodes = ent.nodes;
                        if (nodes && nodes.length > 0) {
                            for (let n = 0; n < nodes.length; n++) {
                                const nd = nodes[n];
                                const hitR = (nd.radius || 14) + r;
                                const dx = b.position.x - nd.x;
                                if (dx > hitR || dx < -hitR) continue;
                                const dy = b.position.y - nd.y;
                                if (dy > hitR || dy < -hitR) continue;
                                const d = Math.sqrt(dx * dx + dy * dy);
                                if (d > 0.001 && d < hitR) {
                                    const push = (hitR - d) / d;
                                    b.position.x += dx * push;
                                    b.position.y += dy * push;
                                }
                            }
                        } else {
                            const hitR = (ent.baseWidth || 24) * 0.55 + r;
                            const dx = b.position.x - ent.x;
                            if (dx > hitR || dx < -hitR) continue;
                            const dy = b.position.y - ent.y;
                            if (dy > hitR || dy < -hitR) continue;
                            const d = Math.sqrt(dx * dx + dy * dy);
                            if (d > 0.001 && d < hitR) {
                                const push = (hitR - d) / d;
                                b.position.x += dx * push;
                                b.position.y += dy * push;
                            }
                        }
                    }
                }
            }
        }

        update(deltaMs = 16.6667, extraAirDrag = 0) {
            const safeDt = Math.max(0.001, Math.min(0.05, (Number(deltaMs) || 16.6667) * 0.001));
            const dtSq = safeDt * safeDt;
            const invDt = 1.0 / safeDt;
            const bodies = this.bodies;
            const bLen = bodies.length;
            const airScale = safeDt / 0.0166667;
            const addDrag = (typeof extraAirDrag === 'number' && extraAirDrag > 0) ? extraAirDrag : 0;

            // Matter.Body.update Verlet step
            for (let i = 1; i < bLen; i++) {
                const b = bodies[i];
                const effAir = addDrag > 0 ? Math.min(0.45, b.frictionAir + addDrag) : b.frictionAir;
                const damp = Math.max(0.0, Math.min(1.0, Math.pow(1.0 - effAir, airScale)));
                const vxPrev = (b.position.x - b.positionPrev.x) * damp;
                const vyPrev = (b.position.y - b.positionPrev.y) * damp;
                const ax = (b.force.x + this.gravity.x * b.mass) * b.inverseMass;
                const ay = (b.force.y + this.gravity.y * b.mass) * b.inverseMass;
                b.positionPrev.x = b.position.x;
                b.positionPrev.y = b.position.y;
                b.position.x += vxPrev + ax * dtSq;
                b.position.y += vyPrev + ay * dtSq;
                b.force.x = 0;
                b.force.y = 0;
            }

            this._solveConstraints();

            // Sync derived velocities, angles, and node mirror coordinates
            for (let i = 0; i < bLen; i++) {
                const b = bodies[i];
                if (i > 0) {
                    const prevB = bodies[i - 1];
                    b.velocity.x = (b.position.x - b.positionPrev.x) * invDt;
                    b.velocity.y = (b.position.y - b.positionPrev.y) * invDt;
                    const sdx = b.position.x - prevB.position.x;
                    const sdy = b.position.y - prevB.position.y;
                    if (sdx * sdx + sdy * sdy > 0.0001) {
                        b.angle = Math.atan2(sdy, sdx);
                    }
                }
                b.x = b.position.x;
                b.y = b.position.y;
            }
        }

        step(dt, ax, ay, avx = 0, avy = 0, chainLength = this.totalLength, optEntities = null, optObstacles = null, whipForceX = 0, whipForceY = 0, passiveSpinDrag = 0) {
            const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.0166667;
            if (Math.abs(chainLength - this.totalLength) > 0.25) {
                this.setChainLength(chainLength);
            }
            const spinDrag = (typeof passiveSpinDrag === 'number' && passiveSpinDrag > 0) ? passiveSpinDrag : 0;

            // Pin anchor body to flipper grip (never detaches visually)
            const anchor = this.anchorBody;
            anchor.positionPrev.x = anchor.position.x;
            anchor.positionPrev.y = anchor.position.y;
            anchor.position.x = ax;
            anchor.position.y = ay;
            anchor.velocity.x = avx;
            anchor.velocity.y = avy;
            anchor.x = ax;
            anchor.y = ay;

            // Apply subtle carrier whip/centrifugal drive force on the heavy mace head
            const head = this.headBody;
            if (whipForceX !== 0 || whipForceY !== 0) {
                head.force.x += whipForceX;
                head.force.y += whipForceY;
            }

            // Matter.js-style update + collision resolve + second projection pass for stiff chain
            this.update(safeDt * 1000.0, spinDrag * 0.5);
            this._resolveWorldCollisions(optEntities, optObstacles);
            this._solveConstraints();

            // Hard radial leash so high-speed spins stay taut without rubber-band stretching past chain length
            const hBody = this.headBody;
            const hdx = hBody.position.x - ax;
            const hdy = hBody.position.y - ay;
            const hDist = Math.sqrt(hdx * hdx + hdy * hdy);
            const maxLen = this.totalLength * 1.02;
            if (hDist > maxLen && hDist > 1e-6) {
                const scaleBack = maxLen / hDist;
                hBody.position.x = ax + hdx * scaleBack;
                hBody.position.y = ay + hdy * scaleBack;
            }

            const invDt = 1.0 / safeDt;
            const relDamp = spinDrag > 0 ? Math.exp(-spinDrag * 60.0 * safeDt) : 1.0;
            for (let i = 1; i < this.bodies.length; i++) {
                const b = this.bodies[i];
                const prevB = this.bodies[i - 1];
                let bvx = (b.position.x - b.positionPrev.x) * invDt;
                let bvy = (b.position.y - b.positionPrev.y) * invDt;
                if (relDamp < 1.0) {
                    // Bleed excess velocity induced by passive torso rotation relative to attenuated anchor feed (avx, avy)
                    bvx = avx + (bvx - avx) * relDamp;
                    bvy = avy + (bvy - avy) * relDamp;
                    b.positionPrev.x = b.position.x - bvx * safeDt;
                    b.positionPrev.y = b.position.y - bvy * safeDt;
                }
                b.velocity.x = bvx;
                b.velocity.y = bvy;
                const sdx = b.position.x - prevB.position.x;
                const sdy = b.position.y - prevB.position.y;
                if (sdx * sdx + sdy * sdy > 0.0001) {
                    b.angle = Math.atan2(sdy, sdx);
                }
                b.x = b.position.x;
                b.y = b.position.y;
            }
        }

        getHeadSpeed() {
            return Math.sqrt((this.headBody.velocity.x) * (this.headBody.velocity.x) + (this.headBody.velocity.y) * (this.headBody.velocity.y));
        }

        destroy() {
            this.ignoredEntity = null;
        }
    }

    const _wristSlackOutScratch = {
        overflowRatio: 0,
        slackSaturated: false,
        pressure: 0,
        appliedDelta: 0,
        overflowDelta: 0,
        tauSign: 0
    };

    function getWeaponSegmentLine(item, outObj) {
        const out = outObj || _weaponLineScratch;
        if (!item) {
            out.rootX = 0; out.rootY = 0; out.tipX = 0; out.tipY = 0;
            out.dirX = 1; out.dirY = 0; out.length = 0; out.radius = 6;
            return out;
        }
        if (item.isFlail && item.chain && item.chain.anchorBody && item.chain.headBody) {
            const a = item.chain.anchorBody.position;
            const h = item.chain.headBody.position;
            const dx = h.x - a.x;
            const dy = h.y - a.y;
            const len = Math.sqrt(dx * dx + dy * dy);
            out.rootX = a.x;
            out.rootY = a.y;
            out.tipX = h.x;
            out.tipY = h.y;
            out.dirX = len > 0.001 ? dx / len : Math.cos(item.angle || 0);
            out.dirY = len > 0.001 ? dy / len : Math.sin(item.angle || 0);
            out.length = len;
            out.radius = item.chain.headBody.circleRadius || item.radius || 13.5;
            return out;
        }
        const len = Math.max(12, item.worldLength || item.baseWorldLength || 72);
        const ang = item.angle || 0;
        const ux = Math.cos(ang);
        const uy = Math.sin(ang);
        const rx = item.rootX !== undefined ? item.rootX : item.x;
        const ry = item.rootY !== undefined ? item.rootY : item.y;
        out.rootX = rx;
        out.rootY = ry;
        out.tipX = rx + ux * len;
        out.tipY = ry + uy * len;
        out.dirX = ux;
        out.dirY = uy;
        out.length = len;
        out.radius = item.radius || 8;
        return out;
    }

    /**
     * Base WeaponItem extending GrabbableItem with level-scaled proportions,
     * durability, stamina costs, and combat archetype modifiers.
     */
    class WeaponItem extends GrabbableItem {
        constructor(x = 0, y = 0, archetypeId = 'sword') {
            const arch = WEAPON_ARCHETYPES[archetypeId] || WEAPON_ARCHETYPES.sword;
            super(x, y, {
                typeId: arch.id,
                category: arch.category,
                baseRadius: arch.baseRadius,
                isWeapon: true,
                isTrident: arch.id === 'trident',
                isJavelin: arch.id === 'javelin',
                scalesWithLevel: true,
                mass: arch.mass
            });
            this.archetype = arch;
            this.weaponType = arch.id;
            this.label = arch.label;
            this.physicsMode = arch.physicsMode;
            this.lengthRatio = arch.lengthRatio;
            this.baseWorldLength = DEFAULT_WHALE_BODY_LENGTH * this.lengthRatio;
            this.worldLength = this.baseWorldLength;
            this.rootX = x - this.worldLength * 0.5;
            this.rootY = y;
            this.tipX = x + this.worldLength * 0.5;
            this.tipY = y;

            this.maxDurability = arch.maxDurability;
            this.durability = arch.maxDurability;
            this.isBroken = false;

            this.staminaCostPerSec = arch.staminaCostPerSec;
            this.strikeStaminaCost = arch.strikeStaminaCost;
            this.clashStaminaCost = arch.clashStaminaCost;
            this.throwStaminaCost = arch.throwStaminaCost;

            this.turnMultiplier = arch.turnMultiplier;
            this.mobilityMultiplier = arch.mobilityMultiplier;
            this.rotationalForceMult = arch.rotationalForceMult;
            this.knockbackMult = arch.knockbackMult;
            this.concussiveMult = arch.concussiveMult;
            this.clashForceMult = arch.clashForceMult;

            this.baseDamage = arch.baseDamage;
            this.slashBaseDamage = arch.slashBaseDamage;
            this.slashMaxDamage = arch.slashMaxDamage;
            this.stabBaseDamage = arch.stabBaseDamage;
            this.stabDmgMin = (typeof arch.stabDmgMin === 'number') ? arch.stabDmgMin : arch.stabBaseDamage;
            this.stabDmgMax = (typeof arch.stabDmgMax === 'number') ? arch.stabDmgMax : arch.stabBaseDamage;
            this.clashDmgMin = (typeof arch.clashDmgMin === 'number') ? arch.clashDmgMin : 20;
            this.clashDmgMax = (typeof arch.clashDmgMax === 'number') ? arch.clashDmgMax : 50;
            this.slashDmgMin = (typeof arch.slashDmgMin === 'number') ? arch.slashDmgMin : arch.slashBaseDamage;
            this.slashDmgMax = (typeof arch.slashDmgMax === 'number') ? arch.slashDmgMax : arch.slashMaxDamage;
            this.hitDmgMin = (typeof arch.hitDmgMin === 'number') ? arch.hitDmgMin : arch.baseDamage;
            this.hitDmgMax = (typeof arch.hitDmgMax === 'number') ? arch.hitDmgMax : arch.baseDamage;
            this.slashNeighborMult = (typeof arch.slashNeighborMult === 'number') ? arch.slashNeighborMult : 0.5;
            this.maxDirectSegments = (typeof arch.maxDirectSegments === 'number') ? arch.maxDirectSegments : 2;
            this.splashFirstMult = (typeof arch.splashFirstMult === 'number') ? arch.splashFirstMult : 0.25;
            this.splashSecondMult = (typeof arch.splashSecondMult === 'number') ? arch.splashSecondMult : 0.125;
            this.maxAffectedSegments = (typeof arch.maxAffectedSegments === 'number') ? arch.maxAffectedSegments : 3;
            this.secondaryMult = (typeof arch.secondaryMult === 'number') ? arch.secondaryMult : (1 / 3);
            this.sliceClipMin = (typeof arch.sliceClipMin === 'number') ? arch.sliceClipMin : (1 / 6);
            this.sliceClipMax = (typeof arch.sliceClipMax === 'number') ? arch.sliceClipMax : (1 / 2);
            this.stabSpeedMin = (typeof arch.stabSpeedMin === 'number') ? arch.stabSpeedMin : (arch.impaleSpeedThreshold || 190);
            this.stabSpeedMax = (typeof arch.stabSpeedMax === 'number') ? arch.stabSpeedMax : 680;
            this.clashSpeedMin = (typeof arch.clashSpeedMin === 'number') ? arch.clashSpeedMin : (arch.minStrikeSpeed || 70);
            this.clashSpeedMax = (typeof arch.clashSpeedMax === 'number') ? arch.clashSpeedMax : 520;
            this.slashSpeedMin = (typeof arch.slashSpeedMin === 'number') ? arch.slashSpeedMin : (arch.minStrikeSpeed || 110);
            this.slashSpeedMax = (typeof arch.slashSpeedMax === 'number') ? arch.slashSpeedMax : 680;
            this.hitSpeedMin = (typeof arch.hitSpeedMin === 'number') ? arch.hitSpeedMin : (arch.minStrikeSpeed || 95);
            this.hitSpeedMax = (typeof arch.hitSpeedMax === 'number') ? arch.hitSpeedMax : 680;
            this.sliceMinSpeed = (typeof arch.sliceMinSpeed === 'number') ? arch.sliceMinSpeed : 110;
            this.sliceMinStrength = (typeof arch.sliceMinStrength === 'number') ? arch.sliceMinStrength : 0.0;
            this.sliceDurationMin = (typeof arch.sliceDurationMin === 'number') ? arch.sliceDurationMin : 0.08;
            this.sliceDurationMax = (typeof arch.sliceDurationMax === 'number') ? arch.sliceDurationMax : 0.18;
            this.impaleSpeedThreshold = arch.impaleSpeedThreshold;
            this.minStrikeSpeed = arch.minStrikeSpeed;

            this.armorDamageMult = arch.armorDamageMult;
            this.shieldDamageMult = arch.shieldDamageMult;
            this.weaponBreakMult = arch.weaponBreakMult;
            this.armorBreakMult = arch.armorBreakMult;
            this.shieldBreakMult = arch.shieldBreakMult;
            this.stabDamageMult = arch.stabDamageMult;

            this.canImpale = arch.canImpale;
            this.impaleKillsUnarmored = arch.impaleKillsUnarmored;
            this.canSlash = arch.canSlash;
            this.canSliceExposed = arch.canSliceExposed;
            this.canBashHeadOn = arch.canBashHeadOn;
            this.canBypassShieldOnFlank = arch.canBypassShieldOnFlank;
            this.shieldBypassArcDot = arch.shieldBypassArcDot || 0.42;
            this.aoeRadius = arch.aoeRadius || 0;
            this.multiSegmentHits = Boolean(arch.multiSegmentHits);
            this.flipperSpringK = arch.flipperSpringK || 900;
            this.flipperDampingK = arch.flipperDampingK || 46;
            this.gripRatio = (typeof arch.gripRatio === 'number') ? arch.gripRatio : 0.18;
            this.comRatio = (typeof arch.comRatio === 'number') ? arch.comRatio : 0.45;
            this.holdOutwardAngle = (typeof arch.holdOutwardAngle === 'number') ? arch.holdOutwardAngle : 0.52;
            this.swingInertia = arch.swingInertia || 0.75;
            this.inertia = (typeof arch.inertia === 'number') ? arch.inertia : Math.max(0.4, this.swingInertia);
            this.swingTorque = (typeof arch.swingTorque === 'number') ? arch.swingTorque : 26.0;
            this.maxAngularVel = (typeof arch.maxAngularVel === 'number') ? arch.maxAngularVel : (arch.maxSwingAngVel || 12.5);
            this.angularDamping = (typeof arch.angularDamping === 'number') ? arch.angularDamping : 4.0;
            this.clashRestitution = (typeof arch.clashRestitution === 'number') ? arch.clashRestitution : 0.18;
            this.followThroughCarry = (typeof arch.followThroughCarry === 'number') ? arch.followThroughCarry : 0.35;
            this.armTorqueK = arch.armTorqueK || 80;
            this.armLinDamp = arch.armLinDamp || 9.0;
            this.armWaterDrag = arch.armWaterDrag || 2.0;
            this.maxArmAngVel = arch.maxArmAngVel || 12.0;
            this.whaleRecoilScale = arch.whaleRecoilScale || 0.25;
            this.wristSpringK = arch.wristSpringK || 92;
            this.wristDampK = arch.wristDampK || 9.5;
            this.wristWaterDrag = arch.wristWaterDrag || 1.8;
            // Two-stage compliant wrist slack state (weapon-in-flipper pivot)
            this.wristSlackAngle = 0;
            this.wristSlackVel = 0;
            this.wristPressure = 0;
            this.wristMaxSlackRad = (typeof arch.wristMaxSlackRad === 'number')
                ? arch.wristMaxSlackRad
                : ((arch.category === 'trident' || arch.category === 'javelin') ? 1.22 : (arch.id === 'mace' ? 0.95 : 1.05));
            this.wristGripStiffness = (typeof arch.wristGripStiffness === 'number')
                ? arch.wristGripStiffness
                : (arch.id === 'axe' ? 196 : (arch.id === 'mace' ? 169 : (arch.id === 'trident' ? 361 : (arch.id === 'javelin' ? 576 : 484))));
            this.wristGripDamping = (typeof arch.wristGripDamping === 'number')
                ? arch.wristGripDamping
                : (2.0 * Math.sqrt(this.wristGripStiffness));
            this.wristPressureDecay = (typeof arch.wristPressureDecay === 'number')
                ? arch.wristPressureDecay
                : 14.0;
            this._baseGripWorldAngle = this.angle;
            this._prevBaseSwingAngle = this.angle;
            this._wristSlackHoldTimer = 0;
            this._wristLastTauSign = 0;
            this.clashRecoilTimer = 0;
            this.clashRecoilDuration = 0.11;
            this._wristSlackFromClash = false;
            this._lastKnockbackWasDynamic = false;
            this.maxSwingAngVel = arch.maxSwingAngVel || 14.0;
            this.gripAccelScale = (typeof arch.gripAccelScale === 'number') ? arch.gripAccelScale : 0.004;
            this.headDragScale = (typeof arch.headDragScale === 'number') ? arch.headDragScale : 0.010;
            this.swingAngle = this.angle;
            this.swingAngVel = 0;
            this._prevSwingAngVel = 0;
            this.inertiaLinPullScale = (typeof arch.inertiaLinPullScale === 'number') ? arch.inertiaLinPullScale : 0;
            this.inertiaBodySpinScale = (typeof arch.inertiaBodySpinScale === 'number') ? arch.inertiaBodySpinScale : 0;
            this.bodyPullFactor = (typeof arch.bodyPullFactor === 'number') ? arch.bodyPullFactor : 0.30;
            this._lastSwingTau = 0;
            this._lastSwingDeltaL = 0;
            this._pendingBodyPullTau = 0;
            this._prevGripX = x;
            this._prevGripY = y;
            this._prevGripVx = 0;
            this._prevGripVy = 0;
            this._gripRelVx = 0;
            this._gripRelVy = 0;
            this._isCockBackAimActive = false;
            this._cockBackBlend = 0;
            this._smoothedCbTargetAng = null;
            this._cbCursorGripFade = 0;
            this._hasSwingInit = false;

            this.prevTipX = this.tipX;
            this.prevTipY = this.tipY;
            this.tipVx = 0;
            this.tipVy = 0;
            this.tipSpeed = 0;
            this._hitPairCooldowns = new WeakMap();
            this._globalTimeAtHit = 0;
            // Sword slice clip-through state (mirrors tuskImpaleState pattern, zero per-frame allocations)
            this.activeSliceTarget = null;
            this.activeSliceSegments = [];
            this.sliceClipFraction = 0;
            this.sliceTimer = 0;
            this.sliceDuration = 0;
            this.sliceEntryX = 0;
            this.sliceEntryY = 0;
            this.sliceNormalX = 0;
            this.sliceNormalY = 0;
        }

        /**
         * Enters the sword slice clip-through state for specific hurt bare-flesh segments.
         * Suppresses solid-wall deflection on those segments up to sliceClipFraction while active.
         */
        startSlice(victim, segIndices, segCount, clipFraction, duration, hitX, hitY, nx, ny) {
            if (!victim || victim.isDead || !victim.nodes || victim.nodes.length === 0 || !segIndices || segCount <= 0) {
                return false;
            }
            const cMin = (typeof this.sliceClipMin === 'number') ? this.sliceClipMin : (1 / 6);
            const cMax = (typeof this.sliceClipMax === 'number') ? this.sliceClipMax : (1 / 2);
            const clampedClip = Math.max(cMin, Math.min(cMax, (typeof clipFraction === 'number' && Number.isFinite(clipFraction)) ? clipFraction : cMin));
            const dur = (typeof duration === 'number' && duration > 0) ? duration : 0.12;
            const totalNodes = victim.nodes.length;

            this.activeSliceTarget = victim;
            this.activeSliceSegments.length = 0;
            for (let i = 0; i < segCount; i++) {
                const idx = segIndices[i] | 0;
                if (idx >= 0 && idx < totalNodes) {
                    let dup = false;
                    for (let j = 0; j < this.activeSliceSegments.length; j++) {
                        if (this.activeSliceSegments[j] === idx) {
                            dup = true;
                            break;
                        }
                    }
                    if (!dup) this.activeSliceSegments.push(idx);
                }
            }
            if (this.activeSliceSegments.length === 0) {
                this.clearSlice();
                return false;
            }
            this.sliceClipFraction = clampedClip;
            this.sliceTimer = dur;
            this.sliceDuration = dur;
            this.sliceEntryX = (typeof hitX === 'number' && Number.isFinite(hitX)) ? hitX : this.tipX;
            this.sliceEntryY = (typeof hitY === 'number' && Number.isFinite(hitY)) ? hitY : this.tipY;
            this.sliceNormalX = (typeof nx === 'number' && Number.isFinite(nx)) ? nx : 0;
            this.sliceNormalY = (typeof ny === 'number' && Number.isFinite(ny)) ? ny : 0;
            return true;
        }

        /**
         * Releases any active sword slice clip-through state without allocating.
         */
        clearSlice() {
            this.activeSliceTarget = null;
            if (this.activeSliceSegments) {
                this.activeSliceSegments.length = 0;
            }
            this.sliceClipFraction = 0;
            this.sliceTimer = 0;
            this.sliceDuration = 0;
            this.sliceEntryX = 0;
            this.sliceEntryY = 0;
            this.sliceNormalX = 0;
            this.sliceNormalY = 0;
        }

        /**
         * Checks whether this weapon is actively slicing a specific victim segment.
         */
        isSlicingSegment(victim, segIndex) {
            if (this.sliceTimer <= 0 || this.activeSliceTarget !== victim || !this.activeSliceSegments) return false;
            const segs = this.activeSliceSegments;
            for (let i = 0; i < segs.length; i++) {
                if (segs[i] === segIndex) return true;
            }
            return false;
        }

        /**
         * Advances active sword slice timer and clears cleanly on expiration, invalid target, or exit past segment bounds.
         */
        _updateSliceState(dt) {
            if (this.sliceTimer <= 0 || !this.activeSliceTarget) return;
            const target = this.activeSliceTarget;
            if (this.isDead || this.state !== 'held' || target.isDead || !target.nodes || target.nodes.length === 0) {
                this.clearSlice();
                return;
            }
            this.sliceTimer -= dt;
            if (this.sliceTimer <= 0) {
                this.clearSlice();
                return;
            }
            // Check if blade segment completely cleared all sliced segment bounds (with small exit margin)
            const segs = this.activeSliceSegments;
            const nodes = target.nodes;
            const bladeR = Math.max(6, this.radius || 7.5);
            const r1x = this.rootX;
            const r1y = this.rootY;
            const dx = this.tipX - r1x;
            const dy = this.tipY - r1y;
            const segLenSq = dx * dx + dy * dy;
            let anyNear = false;
            for (let i = 0; i < segs.length; i++) {
                const idx = segs[i];
                if (idx < 0 || idx >= nodes.length) continue;
                const nd = nodes[idx];
                const padR = (nd.radius || 14) + bladeR + 10;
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
                this.clearSlice();
            }
        }

        canHitTarget(target, cooldownSec = 0.28) {
            if (!target) return false;
            const last = this._hitPairCooldowns.get(target);
            if (last !== undefined && (_globalItemTime - last) < cooldownSec) return false;
            return true;
        }

        recordHitTarget(target) {
            if (!target) return;
            this._hitPairCooldowns.set(target, _globalItemTime);
        }

        syncScaleToWielder(whale) {
            const sc = super.syncScaleToWielder(whale);
            const bodyLen = getWhaleBodyLength(whale);
            this.baseWorldLength = DEFAULT_WHALE_BODY_LENGTH * this.lengthRatio;
            this.worldLength = bodyLen * this.lengthRatio;
            this.radius = (this.baseRadius || 8) * sc;
            return sc;
        }

        applyDurabilityDamage(amount) {
            if (this.isBroken || !(amount > 0)) return false;
            this.durability = Math.max(0, this.durability - amount);
            this._syncWearProfile();
            if (this.durability <= 0) {
                this.breakWeapon();
                return true;
            }
            return false;
        }

        breakWeapon() {
            if (this.isBroken) return;
            this.isBroken = true;
            this.durability = 0;
            this._syncWearProfile();
            this.clearSlice();
            this._emitShatterSparks(14);
            if (typeof sfx !== 'undefined' && sfx && typeof sfx.playMetalRipAt === 'function') {
                sfx.playMetalRipAt(this.x, this.y);
            }
            if (this.carrier) {
                this.drop((this.carrier.vx || 0) * -0.25, (this.carrier.vy || 0) * -0.25);
            }
            this.isDead = true;
            if (typeof GameEvents !== 'undefined') {
                GameEvents.emit('weapon:broken', { weapon: this, weaponType: this.weaponType });
            }
        }

        getSegmentLine(outObj) {
            return getWeaponSegmentLine(this, outObj);
        }

        _computeBodyAngleAtFlipper(whale) {
            if (!whale) return 0;
            if (whale.nodes && whale.nodes.length >= 2) {
                const count = whale.nodes.length;
                const segIdx = (typeof finSegmentIndex !== 'undefined') ? finSegmentIndex : 2;
                const nodeIdx = Math.min(count - 1, Math.max(0, segIdx));
                const fNode = whale.nodes[nodeIdx];
                const headNode = whale.nodes[0];
                const dx = headNode.x - fNode.x;
                const dy = headNode.y - fNode.y;
                if (dx * dx + dy * dy > 0.0001) return Math.atan2(dy, dx);
            }
            return whale.angle || 0;
        }

        _isArmActiveForCarrier(whale) {
            if (!whale || !whale.isWeaponActive || whale.isShieldRaised) return false;
            const side = this.attachedFlipper || 'right';
            if (side === 'left' && whale.isLeftWeaponActive !== undefined) return Boolean(whale.isLeftWeaponActive);
            if (side === 'right' && whale.isRightWeaponActive !== undefined) return Boolean(whale.isRightWeaponActive);
            return true;
        }

        _computeCursorAimAngle(whale, gx, gy, fallbackAngle) {
            const maxRear = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.MAX_REAR_FLIPPER_ARC_RAD))
                ? Narwhal.MAX_REAR_FLIPPER_ARC_RAD
                : 2.40;
            const faceAngle = whale ? this._computeBodyAngleAtFlipper(whale) : fallbackAngle;
            const TWO_PI = Math.PI * 2;
            let rawCursorAngle = null;
            if (whale && whale.weaponCursorWorldX !== null && whale.weaponCursorWorldX !== undefined && whale.weaponCursorWorldY !== null && whale.weaponCursorWorldY !== undefined) {
                const dx = whale.weaponCursorWorldX - gx;
                const dy = whale.weaponCursorWorldY - gy;
                if (dx * dx + dy * dy > 1.0) rawCursorAngle = Math.atan2(dy, dx);
            } else if (whale && whale.hasWeaponAimDir) {
                const ax = whale.weaponAimDirX || 0;
                const ay = whale.weaponAimDirY || 0;
                if (ax * ax + ay * ay > 0.0025) rawCursorAngle = Math.atan2(ay, ax);
            }
            if (rawCursorAngle === null) return fallbackAngle;
            let deltaCursor = rawCursorAngle - faceAngle;
            while (deltaCursor > Math.PI) deltaCursor -= TWO_PI;
            while (deltaCursor < -Math.PI) deltaCursor += TWO_PI;
            if (Math.abs(deltaCursor) > maxRear) {
                // Cursor is in the red dashed invalid wedge behind the tail:
                // nullify aim input and default straight along the face heading.
                return faceAngle;
            }
            return rawCursorAngle;
        }

        _stepWristInertia(targetWorldAng, gripVx, gripVy, gripAx, gripAy, dt) {
            const safeDt = (dt > 0.0001) ? Math.min(0.05, dt) : 0.016;
            const subSteps = Math.max(1, Math.ceil(safeDt / 0.008));
            const subDt = safeDt / subSteps;
            const rawInertia = Math.max(0.35, Number(this.inertia) || Number(this.swingInertia) || 1.1);
            const massFavor = (this.carrier) ? Math.max(0.8, getEquipmentCombatMassFavor(this.carrier)) : 1.0;
            // Higher-level wielder handles weapon inertia more authoritatively; level 1 => exact rawInertia
            const iEff = rawInertia / Math.max(0.85, 0.55 + 0.45 * massFavor);
            const pressure = Math.max(0, Math.min(1.0, Number(this.wristPressure) || 0));
            let recoilRecScale = 1.0;
            if ((this.clashRecoilTimer || 0) > 0) {
                const recDur = Math.max(0.01, Number(this.clashRecoilDuration) || 0.11);
                const recT = Math.max(0, Math.min(1.0, 1.0 - this.clashRecoilTimer / recDur));
                recoilRecScale = 0.2 + 0.8 * recT;
            }
            const gripRecoveryScale = (1.0 + (0.08 - 1.0) * pressure) * recoilRecScale;
            const tauMax = Math.max(6.0, (Number(this.swingTorque) || 26.0)) * gripRecoveryScale;
            const kP = Math.max(40.0, Number(this.wristSpringK) || (tauMax * 4.2)) * gripRecoveryScale;
            const kD = Math.max(4.0, (Number(this.wristDampK) || (2.0 * Math.sqrt(kP * iEff) * 0.46)));
            const angDamp = Math.max(0.5, Number(this.angularDamping) || 4.0);
            const maxV = Math.max(3.0, Number(this.maxAngularVel) || Number(this.maxSwingAngVel) || 12.5);
            const omegaRef = Math.max(1.5, maxV * 0.45);
            const leverArm = Math.max(0.05, (this.comRatio !== undefined ? this.comRatio : 0.45) - (this.gripRatio !== undefined ? this.gripRatio : 0.18));
            const accelScale = (this.gripAccelScale !== undefined) ? this.gripAccelScale : 0.004;
            const headDragScale = (this.headDragScale !== undefined) ? this.headDragScale : 0.010;
            const effMass = Math.max(0.6, this.effectiveMass || this.baseMass || 1.0);
            const clampedAx = Math.max(-2800, Math.min(2800, gripAx || 0));
            const clampedAy = Math.max(-2800, Math.min(2800, gripAy || 0));
            const TWO_PI = Math.PI * 2;

            let ang = Number.isFinite(this.swingAngle) ? this.swingAngle : targetWorldAng;
            let vel = Number.isFinite(this.swingAngVel) ? this.swingAngVel : 0;
            const startVel = vel;
            let tauSum = 0;

            // Three-phase torque-driven angular momentum model:
            // 1) Ease-in windup via bounded muscle torque
            // 2) Mid-swing momentum buildup via smoothstep(0, omegaRef, |vel|) when accelerating with motion
            // 3) Smooth deceleration & exponential water drag near target (natural reversal turnaround weight)
            for (let s = 0; s < subSteps; s++) {
                let err = targetWorldAng - ang;
                while (err > Math.PI) err -= TWO_PI;
                while (err < -Math.PI) err += TWO_PI;

                const perpX = -Math.sin(ang);
                const perpY = Math.cos(ang);
                const latGripVel = (gripVx || 0) * perpX + (gripVy || 0) * perpY;
                const latGripAcc = clampedAx * perpX + clampedAy * perpY;
                const accelLagTorque = -latGripAcc * leverArm * effMass * accelScale;
                const velDragTorque = -latGripVel * leverArm * headDragScale;

                let tauDrive = kP * err - kD * vel;
                if (tauDrive > tauMax) tauDrive = tauMax;
                else if (tauDrive < -tauMax) tauDrive = -tauMax;

                // Mid-swing momentum buildup when driving in the same direction as existing spin
                let momentumScale = 1.0;
                if (err * vel > 0) {
                    const sNorm = Math.min(1.0, Math.abs(vel) / omegaRef);
                    const momentumGain = sNorm * sNorm * (3.0 - 2.0 * sNorm);
                    momentumScale = 0.62 + 0.63 * momentumGain;
                } else if (Math.abs(vel) < 0.8 && Math.abs(err) > 0.12) {
                    // Initial breakaway windup feel from near-rest
                    const sNorm = Math.min(1.0, Math.abs(vel) / omegaRef);
                    momentumScale = 0.62 + 0.38 * (sNorm * sNorm * (3.0 - 2.0 * sNorm));
                }

                const netTau = tauDrive * momentumScale + accelLagTorque + velDragTorque;
                tauSum += netTau;
                const alpha = netTau / iEff;
                vel += alpha * subDt;

                // Exponential water drag stronger near target to glide smoothly without snapping
                const absErr = Math.abs(err);
                const eNorm = absErr <= 0.05 ? 0 : (absErr >= 0.45 ? 1 : (absErr - 0.05) / 0.40);
                const nearTarget = 1.0 - (eNorm * eNorm * (3.0 - 2.0 * eNorm));
                vel *= Math.exp(-angDamp * (0.28 + 0.92 * nearTarget) * subDt);

                if (vel > maxV) vel = maxV;
                else if (vel < -maxV) vel = -maxV;
                ang += vel * subDt;
                while (ang > Math.PI) ang -= TWO_PI;
                while (ang < -Math.PI) ang += TWO_PI;
            }
            const tauSwing = tauSum / subSteps;
            const deltaL = iEff * (vel - startVel);
            const pullFactor = Math.max(0, Number(this.bodyPullFactor) || 0);
            const I_REF_BODY = 1827.0;
            const pullTauMax = 65.0 * I_REF_BODY;
            // Follow-through pull: active swing torque + angular momentum carry (I_w * omega_w)
            let tauPull = pullFactor * (iEff * tauSwing * 220.0 + iEff * vel * 5000.0);
            if (tauPull > pullTauMax) tauPull = pullTauMax;
            else if (tauPull < -pullTauMax) tauPull = -pullTauMax;
            this._lastSwingTau = tauSwing;
            this._lastSwingDeltaL = deltaL;
            this._pendingBodyPullTau = tauPull;
            this.swingAngle = ang;
            this.swingAngVel = vel;
            return ang;
        }

        /**
         * Applies a clash rotational velocity impulse through damped angular integration (wristSlackVel)
         * instead of overwriting wristSlackAngle in a single frame. Preserves player swing direction
         * while briefly softening recovery torque via clashRecoilTimer (~0.08-0.14s).
         */
        applyAngularImpulse(dOmega, options) {
            if (!Number.isFinite(dOmega) || Math.abs(dOmega) < 1e-5) return 0;
            const rawI = Math.max(0.35, Number(this.inertia) || Number(this.swingInertia) || 1.1);
            const maxClashDOmega = Math.max(6.0, Math.min(18.0, 16.0 / Math.sqrt(rawI)));
            const clampedStep = Math.max(-maxClashDOmega, Math.min(maxClashDOmega, dOmega));
            const maxSlackVel = Math.max(8.0, (Number(this.maxAngularVel) || Number(this.maxSwingAngVel) || 14.0) * 1.25);

            const prevSlackVel = Number.isFinite(this.wristSlackVel) ? this.wristSlackVel : 0;
            const nextSlackVel = Math.max(-maxSlackVel, Math.min(maxSlackVel, prevSlackVel + clampedStep));
            this.wristSlackVel = nextSlackVel;

            // Only cancel the weapon swing velocity component driving INTO the contact; never wipe swing state
            const curSwing = Number.isFinite(this.swingAngVel) ? this.swingAngVel : 0;
            if (curSwing * clampedStep < 0) {
                const rem = (Math.abs(clampedStep) >= Math.abs(curSwing)) ? 0 : (curSwing + clampedStep);
                this.swingAngVel = rem;
                this._prevSwingAngVel = rem;
            }

            const impNorm = Math.min(1.0, Math.abs(clampedStep) / Math.max(1.0, maxClashDOmega));
            const recoilDur = 0.08 + 0.06 * impNorm;
            if ((this.clashRecoilTimer || 0) <= 0 || recoilDur > (this.clashRecoilDuration || 0.11)) {
                this.clashRecoilDuration = recoilDur;
            }
            this.clashRecoilTimer = Math.max(this.clashRecoilTimer || 0, recoilDur);
            this._wristSlackHoldTimer = 0;
            this._wristSlackFromClash = true;
            this._lastKnockbackWasDynamic = !(options && options.isStatic);
            return nextSlackVel - prevSlackVel;
        }

        _stepWristSlackRecovery(dt) {
            const safeDt = (dt > 0.0001) ? Math.min(0.05, dt) : 0.016;
            let slack = Number.isFinite(this.wristSlackAngle) ? this.wristSlackAngle : 0;
            let vel = Number.isFinite(this.wristSlackVel) ? this.wristSlackVel : 0;
            let pressure = Math.max(0, Math.min(1.0, Number(this.wristPressure) || 0));
            let holdT = Math.max(0, Number(this._wristSlackHoldTimer) || 0);
            let recoilT = Math.max(0, Number(this.clashRecoilTimer) || 0);
            const recoilDur = Math.max(0.01, Number(this.clashRecoilDuration) || 0.11);
            const maxSlack = Math.max(0.2, Number(this.wristMaxSlackRad) || 1.05);
            const baseK = Math.max(40, Number(this.wristGripStiffness) || 361);
            const baseD = Math.max(6, Number(this.wristGripDamping) || (2.0 * Math.sqrt(baseK)));
            const decayK = Math.max(1.0, Number(this.wristPressureDecay) || 14.0);

            if (recoilT > 0) {
                recoilT = Math.max(0, recoilT - safeDt);
                this.clashRecoilTimer = recoilT;
            }
            if (holdT > 0) {
                holdT = Math.max(0, holdT - safeDt);
                this._wristSlackHoldTimer = holdT;
            }

            if (holdT <= 0 && recoilT <= 0 && pressure <= 0.0005 && Math.abs(slack) <= 0.0005 && Math.abs(vel) <= 0.0005) {
                this.wristPressure = 0;
                this.wristSlackAngle = 0;
                this.wristSlackVel = 0;
                this._wristLastTauSign = 0;
                this._wristSlackFromClash = false;
                return 0;
            }

            // While actively pinned/sliding along a contact skin, bleed off bounce velocity and
            // hold the current tucked angle steady instead of pumping into the wall every frame.
            if (holdT > 0) {
                vel *= Math.exp(-32.0 * safeDt);
                this.wristSlackVel = Math.abs(vel) < 0.002 ? 0 : vel;
                this.wristPressure = Math.max(pressure, 0.85);
                return slack;
            }

            const subSteps = Math.max(1, Math.ceil(safeDt / 0.005));
            const subDt = safeDt / subSteps;
            const decayStep = Math.exp(-decayK * subDt);
            const fromClash = Boolean(this._wristSlackFromClash);
            const hydroDragStep = fromClash ? Math.exp(-5.0 * subDt) : 1.0;
            for (let s = 0; s < subSteps; s++) {
                pressure *= decayStep;
                const recT = recoilT > 0 ? Math.max(0, Math.min(1.0, 1.0 - recoilT / recoilDur)) : 1.0;
                const recoilScale = 0.2 + 0.8 * recT;
                const gripRecoveryScale = (1.0 + (0.04 - 1.0) * pressure) * recoilScale;
                const kEff = baseK * gripRecoveryScale;
                // Maintain at least critical damping as recovery stiffness scales down under pressure/recoil
                const dEff = Math.max(baseD * (0.65 + 0.35 * gripRecoveryScale), 2.15 * Math.sqrt(kEff));
                const acc = -kEff * slack - dEff * vel;
                vel = (vel + acc * subDt) * hydroDragStep;
                slack += vel * subDt;
                if (slack > maxSlack) {
                    slack = maxSlack;
                    if (vel > 0) vel = 0;
                } else if (slack < -maxSlack) {
                    slack = -maxSlack;
                    if (vel < 0) vel = 0;
                }
            }
            if (pressure < 0.001) pressure = 0;
            if (pressure === 0 && recoilT <= 0 && Math.abs(slack) < 0.0005 && Math.abs(vel) < 0.002) {
                slack = 0;
                vel = 0;
                this._wristLastTauSign = 0;
                this._wristSlackFromClash = false;
            }
            this.wristPressure = pressure;
            this.wristSlackAngle = slack;
            this.wristSlackVel = vel;
            return slack;
        }

        /**
         * Rapidly clears obstacle hold/pressure when pulling away from or sliding along a wall.
         */
        releaseObstacleContactHold(decayFactor = 0.25) {
            const d = Math.max(0, Math.min(1.0, Number(decayFactor)));
            this._wristSlackHoldTimer = 0;
            this.wristPressure = (this.wristPressure || 0) * d;
            if (this.wristPressure < 0.02) {
                this.wristPressure = 0;
                this._wristLastTauSign = 0;
            }
        }

        /**
         * Clamps a held rigid weapon's world angle against the symmetrical rear flipper boundary
         * (MAX_REAR_FLIPPER_ARC_RAD from nose). Transfers blocked dynamic knockback angular velocity
         * into rotating the wielder's body instead of folding the weapon backward into the tail.
         */
        _clampWeaponRearArc(whale, bodyAng, candWorldAng, safeDt) {
            if (this.isFlail || !whale) return candWorldAng;
            const maxRear = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.MAX_REAR_FLIPPER_ARC_RAD))
                ? Narwhal.MAX_REAR_FLIPPER_ARC_RAD
                : 2.40;
            const sideSign = (this.attachedFlipper === 'left') ? -1 : 1;
            const TWO_PI = Math.PI * 2;
            const baseAng = Number.isFinite(this._baseGripWorldAngle) ? this._baseGripWorldAngle : candWorldAng;
            let baseRel = baseAng - bodyAng;
            while (baseRel > Math.PI) baseRel -= TWO_PI;
            while (baseRel < -Math.PI) baseRel += TWO_PI;
            let deltaFromBase = candWorldAng - baseAng;
            while (deltaFromBase > Math.PI) deltaFromBase -= TWO_PI;
            while (deltaFromBase < -Math.PI) deltaFromBase += TWO_PI;
            let rel = candWorldAng - bodyAng;
            while (rel > Math.PI) rel -= TWO_PI;
            while (rel < -Math.PI) rel += TWO_PI;
            const signedRel = sideSign * (baseRel + deltaFromBase);

            let clamped = false;
            let pushDir = 0;
            let targetRel = rel;
            if (signedRel > maxRear && sideSign * deltaFromBase >= -0.001) {
                clamped = true;
                pushDir = sideSign;
                targetRel = sideSign * maxRear;
            } else if (Math.abs(rel) > maxRear) {
                clamped = true;
                pushDir = rel >= 0 ? 1 : -1;
                targetRel = pushDir * maxRear;
            }
            if (!clamped) return candWorldAng;

            let clampedWorldAng = bodyAng + targetRel;
            while (clampedWorldAng > Math.PI) clampedWorldAng -= TWO_PI;
            while (clampedWorldAng < -Math.PI) clampedWorldAng += TWO_PI;

            // Keep wristSlackAngle consistent with the clamped boundary so hidden overflow doesn't linger
            let angCorrection = clampedWorldAng - candWorldAng;
            while (angCorrection > Math.PI) angCorrection -= TWO_PI;
            while (angCorrection < -Math.PI) angCorrection += TWO_PI;
            const curSlack = Number.isFinite(this.wristSlackAngle) ? this.wristSlackAngle : 0;
            const maxSlack = Math.max(0.2, Number(this.wristMaxSlackRad) || 1.05);
            this.wristSlackAngle = Math.max(-maxSlack, Math.min(maxSlack, curSlack + angCorrection));

            const curSlackVel = Number.isFinite(this.wristSlackVel) ? this.wristSlackVel : 0;
            const omegaOverflow = (curSlackVel * pushDir > 0) ? Math.abs(curSlackVel) : 0;
            if (curSlackVel * pushDir > 0) {
                this.wristSlackVel = 0;
            }
            const curSwingVel = Number.isFinite(this.swingAngVel) ? this.swingAngVel : 0;
            if (curSwingVel * pushDir > 0) {
                this.swingAngVel = 0;
            }

            const hasKnockbackMomentum = Boolean(this._wristSlackFromClash || this._lastKnockbackWasDynamic || (this.clashRecoilTimer || 0) > 0);
            if (omegaOverflow > 0.05 && hasKnockbackMomentum && !whale.isMothership && typeof whale.applyBodyTorque === 'function') {
                const wLen = Math.max(12, this.worldLength || this.baseWorldLength || 72);
                const wIn = Math.max(0.35, Number(this.inertia) || Number(this.swingInertia) || 1.1);
                const iWepPhys = Math.max(280, wIn * (wLen * 0.48) * (wLen * 0.48));
                const kTransfer = 0.55;
                const dtStep = (safeDt > 0.0001 && safeDt <= 0.05) ? safeDt : 0.016;
                let tauOverflow = (pushDir * omegaOverflow * iWepPhys * kTransfer) / dtStep;
                if (!this._lastKnockbackWasDynamic) {
                    const bodyI = (typeof whale.getBodyInertia === 'function') ? whale.getBodyInertia() : 1827;
                    const maxStaticTau = (0.45 * bodyI) / dtStep;
                    if (tauOverflow > maxStaticTau) tauOverflow = maxStaticTau;
                    else if (tauOverflow < -maxStaticTau) tauOverflow = -maxStaticTau;
                }
                whale.applyBodyTorque(tauOverflow, dtStep, 12.0, 'knockback');
            }
            return clampedWorldAng;
        }

        /**
         * Refreshes the resting contact-skin hold without moving the weapon, preventing
         * bounce-off / pull-back limit-cycle jitter when sliding along an obstacle surface.
         */
        holdWristSlackContact(minPressure = 0.88, holdSec = 0.05) {
            if (this.state !== 'held' || !this.carrier) return;
            const rawH = (typeof holdSec === 'number' && Number.isFinite(holdSec)) ? holdSec : 0.05;
            if (rawH <= 0 || (this._isArmActiveForCarrier(this.carrier) && !this.isThrownWeapon)) return;
            const p = Math.max(0, Math.min(1.0, Number(minPressure) || 0.88));
            if (p > (this.wristPressure || 0)) this.wristPressure = p;
            const h = Math.max(0.008, Math.min(0.12, rawH));
            if (h > (this._wristSlackHoldTimer || 0)) this._wristSlackHoldTimer = h;
            this.wristSlackVel = 0;
        }

        /**
         * Stage A: Pivots a held weapon around its flipper grip point to yield out of contact
         * penetration along the obstacle/body contour before escalating overflow to the shoulder joint.
         */
        applyWristContactDeflection(hitX, hitY, pushNx, pushNy, overlap, approachSpd, pressureOverride, outObj, options) {
            const out = outObj || _wristSlackOutScratch;
            out.overflowRatio = 0;
            out.slackSaturated = false;
            out.pressure = this.wristPressure || 0;
            out.appliedDelta = 0;
            out.overflowDelta = 0;
            out.tauSign = 0;
            if (this.state !== 'held' || !this.carrier) return out;
            const armActive = this._isArmActiveForCarrier(this.carrier) && !this.isThrownWeapon;
            const pullingAway = Boolean(options && options.pullingAway);
            const isStatic = Boolean(options && options.isStatic);
            const optHoldSec = (options && typeof options.holdSec === 'number' && Number.isFinite(options.holdSec))
                ? options.holdSec
                : (armActive ? 0 : 0.055);
            if (isStatic) this._lastKnockbackWasDynamic = false;

            const side = this.attachedFlipper || 'right';
            const sideSign = (side === 'left') ? -1 : 1;
            const gx = Number.isFinite(this.x) ? this.x : 0;
            const gy = Number.isFinite(this.y) ? this.y : 0;
            const rx = hitX - gx;
            const ry = hitY - gy;
            const rLen = Math.sqrt(rx * rx + ry * ry);
            const tau = rx * pushNy - ry * pushNx;
            const minTau = Math.max(8, rLen * 0.22);
            // Latch contact polarity for the entire duration of sustained contact so the weapon
            // can never vault/flip back and forth across a wall normal or corner sample.
            const prevSign = this._wristLastTauSign || 0;
            let tauSign;
            if (prevSign !== 0 && ((this._wristSlackHoldTimer || 0) > 0 || (this.wristPressure || 0) >= 0.12)) {
                tauSign = prevSign;
            } else {
                tauSign = (Math.abs(tau) >= minTau * 0.35) ? (tau >= 0 ? 1 : -1) : sideSign;
            }
            const effTau = Math.max(minTau, Math.abs(tau));

            const maxSlack = Math.max(0.2, Number(this.wristMaxSlackRad) || 1.05);
            const curSlack = Number.isFinite(this.wristSlackAngle) ? this.wristSlackAngle : 0;
            const safeOverlap = Math.max(0, Number(overlap) || 0);
            const safeSpd = Math.max(0, Number(approachSpd) || 0);

            // Smooth minimal angular deflection (capped per step to prevent violent angle jumps)
            const reqMag = Math.min(0.16, safeOverlap > 0.01 ? (safeOverlap / effTau) : 0);
            const desiredDelta = tauSign * reqMag;

            let nextSlack = curSlack + desiredDelta;
            let overflowDelta = 0;
            if (nextSlack > maxSlack) {
                overflowDelta = nextSlack - maxSlack;
                nextSlack = maxSlack;
            } else if (nextSlack < -maxSlack) {
                overflowDelta = nextSlack + maxSlack;
                nextSlack = -maxSlack;
            }
            const appliedDelta = nextSlack - curSlack;

            // Accumulate normalized contact pressure [0..1] from depth & approach speed
            const depthLoad = Math.min(1.0, safeOverlap / 8.0);
            const spdLoad = Math.min(1.0, safeSpd / 240.0);
            const ovLoad = (typeof pressureOverride === 'number' && Number.isFinite(pressureOverride))
                ? Math.max(0, Math.min(1.0, pressureOverride))
                : 0;
            const addedPressure = Math.max(ovLoad, Math.min(1.0, depthLoad * 0.72 + spdLoad * 0.45 + (safeOverlap > 0.10 ? 0.35 : 0)));
            const newPressure = Math.max(this.wristPressure || 0, addedPressure);

            this.wristSlackAngle = nextSlack;
            if (pullingAway) {
                this._wristSlackHoldTimer = 0;
                this.wristPressure = Math.min(0.20, (this.wristPressure || 0) * 0.35);
            } else {
                this.wristPressure = Math.min(1.0, newPressure);
                this._wristLastTauSign = tauSign;
                // Latch a short contact hold only for non-active/idle weapons; active swings never freeze-lock
                if (safeOverlap > 0.05 && optHoldSec > 0) {
                    this._wristSlackHoldTimer = Math.max(this._wristSlackHoldTimer || 0, optHoldSec);
                    this.wristSlackVel = 0;
                    this.swingAngVel = (this.swingAngVel || 0) * Math.max(0.15, 1.0 - Math.min(0.85, this.wristPressure * 0.72));
                } else {
                    if (optHoldSec <= 0) this._wristSlackHoldTimer = 0;
                    this.wristSlackVel = (this.wristSlackVel || 0) * 0.25;
                    this.swingAngVel = (this.swingAngVel || 0) * Math.max(0.45, 1.0 - addedPressure * 0.45);
                }
            }

            // Immediately sync rigid weapon segment so rendering & downstream checks see the deflected pose
            const slackSaturated = Math.abs(nextSlack) >= 0.80 * maxSlack;
            const overflowRatio = Math.min(1.0, Math.abs(overflowDelta) / 0.25 + (slackSaturated ? Math.max(0, (Math.abs(nextSlack) / maxSlack - 0.80) / 0.20) : 0));
            if (Math.abs(appliedDelta) > 1e-5) {
                let newAng = (Number.isFinite(this._baseGripWorldAngle) ? this._baseGripWorldAngle : (this.angle || 0)) + nextSlack;
                while (newAng > Math.PI) newAng -= Math.PI * 2;
                while (newAng < -Math.PI) newAng += Math.PI * 2;
                if (!this.isFlail && this.carrier) {
                    const bodyAng = this._computeBodyAngleAtFlipper(this.carrier);
                    newAng = this._clampWeaponRearArc(this.carrier, bodyAng, newAng, 0.016);
                }
                this.angle = newAng;
                this.swingAngle = newAng;
                if (!this.isFlail) {
                    const ux = Math.cos(newAng);
                    const uy = Math.sin(newAng);
                    const len = Math.max(12, this.worldLength || this.baseWorldLength || 72);
                    const gripOff = len * (this.gripRatio !== undefined ? this.gripRatio : 0.18);
                    this.rootX = gx - ux * gripOff;
                    this.rootY = gy - uy * gripOff;
                    this.tipX = this.rootX + ux * len;
                    this.tipY = this.rootY + uy * len;
                }
            }

            out.overflowRatio = overflowRatio;
            out.slackSaturated = slackSaturated;
            out.pressure = this.wristPressure;
            out.appliedDelta = appliedDelta;
            out.overflowDelta = overflowDelta;
            out.tauSign = tauSign;
            return out;
        }

        grab(whale, forcedSide) {
            const ok = super.grab(whale, forcedSide);
            if (ok && whale) {
                const side = this.attachedFlipper || 'right';
                const sideSign = (side === 'left') ? -1 : 1;
                const bodyAng = this._computeBodyAngleAtFlipper(whale);
                const restAng = bodyAng + sideSign * (this.holdOutwardAngle || 0.52);
                const fp = getWhaleFlipperWorldPos(whale, side, _flailAnchorScratch);
                this.swingAngle = restAng;
                this.swingAngVel = 0;
                this.wristSlackAngle = 0;
                this.wristSlackVel = 0;
                this.wristPressure = 0;
                this._wristSlackHoldTimer = 0;
                this._wristLastTauSign = 0;
                this.clashRecoilTimer = 0;
                this.clashRecoilDuration = 0.11;
                this._wristSlackFromClash = false;
                this._lastKnockbackWasDynamic = false;
                this._baseGripWorldAngle = restAng;
                this._prevBaseSwingAngle = restAng;
                this._prevGripX = fp.x;
                this._prevGripY = fp.y;
                this._prevGripVx = whale.vx || 0;
                this._prevGripVy = whale.vy || 0;
                this._hasSwingInit = true;
            }
            return ok;
        }

        _syncWorldSegmentFromCenter() {
            if (this.isFlail) return;
            const len = Math.max(12, this.worldLength || this.baseWorldLength || 72);
            const half = len * 0.5;
            const ux = Math.cos(this.angle || 0);
            const uy = Math.sin(this.angle || 0);
            this.rootX = this.x - ux * half;
            this.rootY = this.y - uy * half;
            this.tipX = this.x + ux * half;
            this.tipY = this.y + uy * half;
            this.prevTipX = this.tipX;
            this.prevTipY = this.tipY;
            this.tipVx = 0;
            this.tipVy = 0;
            this.tipSpeed = 0;
        }

        update(dt) {
            super.update(dt);
            if (!this.isDead && this.state === 'idle_world' && !this.isFlail) {
                this._syncWorldSegmentFromCenter();
            }
        }

        drop(impX = 0, impY = 0) {
            this.clearSlice();
            this._hasSwingInit = false;
            this._prevGripVx = 0;
            this._prevGripVy = 0;
            this._gripRelVx = 0;
            this._gripRelVy = 0;
            this._isCockBackAimActive = false;
            this._cockBackBlend = 0;
            this._smoothedCbTargetAng = null;
            this._cbCursorGripFade = 0;
            this.wristSlackAngle = 0;
            this.wristSlackVel = 0;
            this.wristPressure = 0;
            this._wristSlackHoldTimer = 0;
            this._wristLastTauSign = 0;
            this.clashRecoilTimer = 0;
            this.clashRecoilDuration = 0.11;
            this._wristSlackFromClash = false;
            this._lastKnockbackWasDynamic = false;
            this.angularVel = (this.swingAngVel || 0) * 0.45;
            this.swingAngVel = 0;
            super.drop(impX, impY);
            if (!this.isFlail) {
                this._syncWorldSegmentFromCenter();
            }
        }

        _updateHeldAttachment(dt) {
            const c = this.carrier;
            if (!c || c.isDead || (typeof c.isFlipperSevered === 'function' && c.isFlipperSevered(this.attachedFlipper || 'right'))) {
                this.drop(0, 0);
                return;
            }
            this.syncScaleToWielder(c);
            const side = this.attachedFlipper || 'right';
            const sideSign = (side === 'left') ? -1 : 1;
            const flipPos = getWhaleFlipperWorldPos(c, side, _flailAnchorScratch);
            const bodyAng = this._computeBodyAngleAtFlipper(c);
            const restAng = bodyAng + sideSign * (this.holdOutwardAngle || 0.52);
            const safeDt = dt > 0.0001 ? dt : 0.016;
            const armActive = this._isArmActiveForCarrier(c) && !this.isThrownWeapon;
            const cockBackActive = Boolean(armActive && !this.isFlail
                && (side === 'left' ? c._leftFlipperCockBackActive : c._rightFlipperCockBackActive));
            this._isCockBackAimActive = cockBackActive;
            // Read the smooth, inertia-driven cock-back blend from Narwhal (zero single-frame snapping).
            if (armActive && !this.isFlail) {
                const rawBlend = side === 'left' ? c._leftFlipperCockBackBlend : c._rightFlipperCockBackBlend;
                if (Number.isFinite(rawBlend)) {
                    this._cockBackBlend = Math.max(0.0, Math.min(1.0, rawBlend));
                } else {
                    this._cockBackBlend = Math.max(0.0, (this._cockBackBlend || 0) - safeDt * 4.5);
                }
            } else if (!armActive) {
                this._cockBackBlend = Math.max(0.0, (this._cockBackBlend || 0) - safeDt * 6.0);
            }
            // Unified continuous swing + cock-back aiming with boundary smoothing & recovery:
            // - Outside the cock-back region (cbBlend === 0), weapon rides flipPos.angle across the full swing arc.
            // - Inside the cock-back region, smooth grip-proximity fade, rear-wedge latch parity, and
            //   rate-limited angular recovery eliminate twitching near the grip, R_max, or ±135°/137.5° boundaries.
            const followT = side === 'left' ? (c._leftWepFollowTimer || 0) : (c._rightWepFollowTimer || 0);
            const TWO_PI_CB = Math.PI * 2;
            const slotRearNull = (side === 'left') ? Boolean(c.isLeftFlipperAimNull) : Boolean(c.isRightFlipperAimNull);
            let targetWorldAng = restAng;
            if (armActive) {
                const cbBlend = (!this.isFlail) ? (this._cockBackBlend || 0) : 0;
                if (cbBlend > 0.001 && !this.isFlail) {
                    let cursorAng = flipPos.angle;
                    let gripFade = 0;
                    if (slotRearNull) {
                        // Match carrier's latched rear-wedge nullification cleanly (no 137.5° vs 0° fighting)
                        cursorAng = bodyAng;
                        gripFade = 1.0;
                    } else if (c.weaponCursorWorldX !== null && c.weaponCursorWorldX !== undefined
                        && c.weaponCursorWorldY !== null && c.weaponCursorWorldY !== undefined) {
                        const gdx = c.weaponCursorWorldX - flipPos.x;
                        const gdy = c.weaponCursorWorldY - flipPos.y;
                        const gDist = Math.sqrt(gdx * gdx + gdy * gdy);
                        // Smooth radial fade around the weapon grip (12px -> 44px) stops helicopter-spin jitter
                        if (gDist > 12.0) {
                            const fRaw = Math.max(0.0, Math.min(1.0, (gDist - 12.0) / 32.0));
                            gripFade = fRaw * fRaw * (3.0 - 2.0 * fRaw);
                            cursorAng = this._computeCursorAimAngle(c, flipPos.x, flipPos.y, bodyAng);
                        }
                    } else if (c.hasWeaponAimDir) {
                        cursorAng = this._computeCursorAimAngle(c, flipPos.x, flipPos.y, bodyAng);
                        gripFade = 1.0;
                    }
                    const effBlend = cbBlend * gripFade;
                    this._cbCursorGripFade = gripFade;
                    let rawTarget = flipPos.angle;
                    if (effBlend >= 0.999) {
                        rawTarget = cursorAng;
                    } else if (effBlend > 0.001) {
                        let dCb = cursorAng - flipPos.angle;
                        while (dCb > Math.PI) dCb -= TWO_PI_CB;
                        while (dCb < -Math.PI) dCb += TWO_PI_CB;
                        rawTarget = flipPos.angle + dCb * effBlend;
                    }
                    // Smooth recovery filter: absorbs sudden jumps at boundaries without lagging steady aiming
                    if (!Number.isFinite(this._smoothedCbTargetAng)) {
                        this._smoothedCbTargetAng = flipPos.angle;
                    }
                    let dSmooth = rawTarget - this._smoothedCbTargetAng;
                    while (dSmooth > Math.PI) dSmooth -= TWO_PI_CB;
                    while (dSmooth < -Math.PI) dSmooth += TWO_PI_CB;
                    // Stronger damping when crossing boundary transition zones (0 < effBlend < 0.95) or on large jumps
                    const inTransition = (effBlend > 0.005 && effBlend < 0.95) || Math.abs(dSmooth) > 0.35;
                    const tauFilter = inTransition ? 0.045 : 0.018;
                    const alphaFilter = 1.0 - Math.exp(-safeDt / tauFilter);
                    let stepAng = dSmooth * alphaFilter;
                    const maxStep = (inTransition ? 14.0 : 24.0) * safeDt;
                    if (stepAng > maxStep) stepAng = maxStep;
                    else if (stepAng < -maxStep) stepAng = -maxStep;
                    let nextSmoothed = this._smoothedCbTargetAng + stepAng;
                    while (nextSmoothed > Math.PI) nextSmoothed -= TWO_PI_CB;
                    while (nextSmoothed < -Math.PI) nextSmoothed += TWO_PI_CB;
                    this._smoothedCbTargetAng = nextSmoothed;
                    targetWorldAng = nextSmoothed;
                } else {
                    this._cbCursorGripFade = 0;
                    // Smoothly recover back to flipPos.angle after exiting cock-back instead of snapping
                    if (Number.isFinite(this._smoothedCbTargetAng)) {
                        let dRec = flipPos.angle - this._smoothedCbTargetAng;
                        while (dRec > Math.PI) dRec -= TWO_PI_CB;
                        while (dRec < -Math.PI) dRec += TWO_PI_CB;
                        if (Math.abs(dRec) > 0.015) {
                            const maxRec = 18.0 * safeDt;
                            const stepRec = dRec * (1.0 - Math.exp(-safeDt / 0.032));
                            let nextRec = this._smoothedCbTargetAng + Math.max(-maxRec, Math.min(maxRec, stepRec));
                            while (nextRec > Math.PI) nextRec -= TWO_PI_CB;
                            while (nextRec < -Math.PI) nextRec += TWO_PI_CB;
                            this._smoothedCbTargetAng = nextRec;
                            targetWorldAng = nextRec;
                        } else {
                            this._smoothedCbTargetAng = null;
                            targetWorldAng = flipPos.angle;
                        }
                    } else {
                        targetWorldAng = flipPos.angle;
                    }
                }
            } else if (followT > 0.001) {
                this._smoothedCbTargetAng = null;
                this._cbCursorGripFade = 0;
                const ftNorm = Math.min(1.0, followT / 0.28);
                let dAng = flipPos.angle - restAng;
                while (dAng > Math.PI) dAng -= Math.PI * 2;
                while (dAng < -Math.PI) dAng += Math.PI * 2;
                targetWorldAng = restAng + dAng * ftNorm;
            } else {
                this._smoothedCbTargetAng = null;
                this._cbCursorGripFade = 0;
            }

            if (!this._hasSwingInit) {
                this.swingAngle = restAng;
                this.swingAngVel = 0;
                this._prevGripX = flipPos.x;
                this._prevGripY = flipPos.y;
                this._prevGripVx = c.vx || 0;
                this._prevGripVy = c.vy || 0;
                this._gripRelVx = 0;
                this._gripRelVy = 0;
                this._hasSwingInit = true;
            }
            const cbFeedScale = 1.0 - (this._cockBackBlend || 0) * 0.70;
            const gripVx = (flipPos.x - this._prevGripX) / safeDt;
            const gripVy = (flipPos.y - this._prevGripY) / safeDt;
            const gripAx = ((gripVx - this._prevGripVx) / safeDt) * cbFeedScale;
            const gripAy = ((gripVy - this._prevGripVy) / safeDt) * cbFeedScale;
            this._prevGripX = flipPos.x;
            this._prevGripY = flipPos.y;
            this._prevGripVx = gripVx;
            this._prevGripVy = gripVy;
            this._gripRelVx = gripVx - (c.vx || 0);
            this._gripRelVy = gripVy - (c.vy || 0);

            this.grabSettleProgress = Math.min(1.0, this.grabSettleProgress + safeDt / 0.14);
            // Stage A + C: Apply compliant wrist slack offset & pressure-gated critically damped recovery
            const slackAng = this._stepWristSlackRecovery(safeDt);
            const prevBaseAng = Number.isFinite(this._prevBaseSwingAngle) ? this._prevBaseSwingAngle : targetWorldAng;
            this._baseGripWorldAngle = targetWorldAng;
            this._prevBaseSwingAngle = targetWorldAng;
            let dBaseSwing = targetWorldAng - prevBaseAng;
            while (dBaseSwing > Math.PI) dBaseSwing -= Math.PI * 2;
            while (dBaseSwing < -Math.PI) dBaseSwing += Math.PI * 2;

            const prevSwingAngVel = this._prevSwingAngVel || 0;
            let ang = targetWorldAng + slackAng;
            const underContact = (this._wristSlackHoldTimer || 0) > 0 || (this.wristPressure || 0) > 0.25;
            if (!underContact && !this.isFlail) {
                // Layer subtle torque-driven wrist whip & follow-through lag behind the flipper arm
                const wristAng = this._stepWristInertia(targetWorldAng, gripVx, gripVy, gripAx, gripAy, safeDt);
                let lagErr = wristAng - targetWorldAng;
                while (lagErr > Math.PI) lagErr -= Math.PI * 2;
                while (lagErr < -Math.PI) lagErr += Math.PI * 2;
                const maxLag = this.isAxe ? 0.36 : 0.28;
                if (lagErr > maxLag) lagErr = maxLag;
                else if (lagErr < -maxLag) lagErr = -maxLag;
                ang = targetWorldAng + lagErr + slackAng;
                this.swingAngle = targetWorldAng + lagErr;
                this._prevSwingAngVel = this.swingAngVel;
            } else {
                while (ang > Math.PI) ang -= Math.PI * 2;
                while (ang < -Math.PI) ang += Math.PI * 2;
                this.swingAngle = ang;
                // Track arm-driven angular velocity separately so passive wall slack never triggers whip/inertia self-propulsion
                this.swingAngVel = Math.max(-24, Math.min(24, dBaseSwing / safeDt));
                this._prevSwingAngVel = this.swingAngVel;
            }
            while (ang > Math.PI) ang -= Math.PI * 2;
            while (ang < -Math.PI) ang += Math.PI * 2;
            ang = this._clampWeaponRearArc(c, bodyAng, ang, safeDt);
            const ux = Math.cos(ang);
            const uy = Math.sin(ang);
            const gripOff = this.worldLength * (this.gripRatio !== undefined ? this.gripRatio : 0.18);

            this.prevTipX = this.tipX;
            this.prevTipY = this.tipY;
            this.rootX = flipPos.x - ux * gripOff;
            this.rootY = flipPos.y - uy * gripOff;
            this.x = flipPos.x;
            this.y = flipPos.y;
            this.tipX = this.rootX + ux * this.worldLength;
            this.tipY = this.rootY + uy * this.worldLength;
            this.vx = c.vx || 0;
            this.vy = c.vy || 0;
            this.angle = ang;
            this.elevation = 0.36;
            this.floorDepth = 0;
            const tipDx = this.tipX - this.prevTipX;
            const tipDy = this.tipY - this.prevTipY;
            this.tipVx = tipDx / safeDt;
            this.tipVy = tipDy / safeDt;
            this.tipSpeed = Math.sqrt((this.tipVx) * (this.tipVx) + (this.tipVy) * (this.tipVy));
            this._updateSliceState(safeDt);

            // Rigid-weapon inertia feedback (Sword < Trident/Javelin < Axe < Mace/Flail):
            // 1) Centrifugal linear pull for rigid bladed weapons
            // 2) Follow-through rotational swing pull coupled through bodyPullFactor & I_body
            // Both are gated by wristPressure so scraping an obstacle never spin-launches the whale,
            // and softened inside cock-back to prevent self-sustaining boundary feedback oscillation.
            const inertiaScaleGate = Math.max(0.0, 1.0 - (this.wristPressure || 0) * 1.15)
                * (1.0 - (this._cockBackBlend || 0) * 0.65);
            const isSwingActive = Boolean(armActive || followT > 0.001 || Math.abs(this.swingAngVel) > 0.35);
            if (!underContact && !this.isFlail && inertiaScaleGate > 0.05 && !c.isMothership && isSwingActive) {
                if (this.isSword || this.isAxe) {
                    const linBase = this.inertiaLinPullScale * inertiaScaleGate;
                    if (linBase > 0) {
                        const wMass = Math.max(0.4, this.effectiveMass || this.baseMass || 1.0);
                        const comRatio = (typeof this.comRatio === 'number') ? this.comRatio : 0.45;
                        const gripRatio = (typeof this.gripRatio === 'number') ? this.gripRatio : 0.14;
                        const rCom = Math.max(8, this.worldLength * Math.max(0.15, comRatio - gripRatio));
                        const omega = this.swingAngVel;
                        const alpha = Math.max(-80, Math.min(80, (omega - prevSwingAngVel) / safeDt));
                        const tx = -uy;
                        const ty = ux;
                        const unitScale = 2.6;
                        const centForce = Math.min(12000, wMass * omega * omega * rCom * unitScale);
                        const tangReact = Math.max(-8000, Math.min(8000, -wMass * alpha * rCom * unitScale * 0.30));
                        const pullFx = ux * centForce + tx * tangReact;
                        const pullFy = uy * centForce + ty * tangReact;
                        const whaleDensity = (typeof c.getDensity === 'function') ? Math.max(0.75, Math.min(2.0, c.getDensity())) : 1.0;

                        const maxLinDv = (this.isAxe ? 180 : 120) * safeDt;
                        let dvx = pullFx * (linBase / whaleDensity) * safeDt;
                        let dvy = pullFy * (linBase / whaleDensity) * safeDt;
                        const dvMag = Math.sqrt(dvx * dvx + dvy * dvy);
                        if (dvMag > maxLinDv && dvMag > 1e-6) {
                            const s = maxLinDv / dvMag;
                            dvx *= s;
                            dvy *= s;
                        }
                        c.vx = (c.vx || 0) + dvx;
                        c.vy = (c.vy || 0) + dvy;
                    }
                }
                const pullTau = (this._pendingBodyPullTau || 0) * inertiaScaleGate;
                if (pullTau !== 0 && typeof c.applyBodyTorque === 'function') {
                    c.applyBodyTorque(pullTau, safeDt, 12.0, 'swing');
                }
                // Weapon-swing hydrodynamic oar/paddle propulsion (strictly gated by wristPressure & class scale)
                if ((this.wristPressure || 0) >= 0.15) {
                    c._swingPropulsionBlocked = true;
                } else if (pullTau !== 0 && typeof c.queueSwingPropulsion === 'function') {
                    const wLenProp = Math.max(12, this.worldLength || this.baseWorldLength || 72);
                    const wInProp = Math.max(0.35, Number(this.inertia) || Number(this.swingInertia) || 1.1);
                    const iWepProp = Math.max(180, wInProp * (wLenProp * 0.48) * (wLenProp * 0.48));
                    const iBodyProp = (typeof c.getBodyInertia === 'function') ? c.getBodyInertia() : 1827;
                    const inertiaRatio = Math.max(0.05, Math.min(1.5, iWepProp / Math.max(600, iBodyProp)));
                    const classScale = this.isAxe ? 1.0 : (this.isSword ? 0.35 : 0.55);
                    let relAng = this.angle - bodyAng;
                    while (relAng > Math.PI) relAng -= Math.PI * 2;
                    while (relAng < -Math.PI) relAng += Math.PI * 2;
                    // On right flank (sin > 0), +omega sweeps aft; on left flank (sin < 0), -omega sweeps aft
                    const aftSweepRate = Math.sin(relAng) * (this.swingAngVel || 0);
                    const fwdDv = aftSweepRate > 0 ? Math.min(10.0, aftSweepRate) * 26.0 * classScale * inertiaScaleGate * safeDt : 0;
                    const latSign = pullTau > 0 ? -1 : 1; // counter-drift opposite blade sweep torque
                    const latDv = latSign * Math.min(8.0, Math.abs(this.swingAngVel || 0)) * 10.0 * classScale * inertiaScaleGate * safeDt;
                    if (fwdDv > 0 || latDv !== 0) {
                        c.queueSwingPropulsion(fwdDv, latDv, inertiaRatio);
                    }
                }
            } else if (underContact || (this.wristPressure || 0) >= 0.15) {
                c._swingPropulsionBlocked = true;
            }
            this._pendingBodyPullTau = 0;
        }
    }

    class SwordWeapon extends WeaponItem {
        constructor(x = 0, y = 0) {
            super(x, y, 'sword');
            this.isSword = true;
        }
    }

    class AxeWeapon extends WeaponItem {
        constructor(x = 0, y = 0) {
            super(x, y, 'axe');
            this.isAxe = true;
        }
    }

    class MaceFlailWeapon extends WeaponItem {
        constructor(x = 0, y = 0) {
            super(x, y, 'mace');
            this.isMace = true;
            this.isFlail = true;
            this.engineType = 'in-house-matter-js';
            this.usesRapier = false;
            const maceArch = WEAPON_ARCHETYPES.mace || {};
            const headMass = Number(maceArch.headMass) || 5.04;
            this.flailBodySpinTransfer = (typeof maceArch.flailBodySpinTransfer === 'number') ? maceArch.flailBodySpinTransfer : 0.18;
            this.inertiaLinPullScale = (typeof maceArch.inertiaLinPullScale === 'number') ? maceArch.inertiaLinPullScale : 0.032;
            this.inertiaBodySpinScale = (typeof maceArch.inertiaBodySpinScale === 'number') ? maceArch.inertiaBodySpinScale : 0.075;
            this.inertiaFlipperPullScale = (typeof maceArch.inertiaFlipperPullScale === 'number') ? maceArch.inertiaFlipperPullScale : 0.16;
            this.chain = new MatterFlailChain(7, this.worldLength, this.radius, headMass);
            this.chain.resetChain(x, y, Math.cos(this.angle || 0), Math.sin(this.angle || 0), this.worldLength);
            this.matterChain = this.chain;
            this.tipX = this.chain.headBody.position.x;
            this.tipY = this.chain.headBody.position.y;
            this.prevTipX = this.tipX;
            this.prevTipY = this.tipY;
        }

        grab(whale, forcedSide) {
            const ok = super.grab(whale, forcedSide);
            if (ok && this.chain) {
                this.chain.setIgnoredEntity(whale);
                const flipPos = getWhaleFlipperWorldPos(whale, this.attachedFlipper || 'right', _flailAnchorScratch);
                this.chain.resetChain(flipPos.x, flipPos.y, Math.cos(flipPos.angle), Math.sin(flipPos.angle), this.worldLength);
            }
            return ok;
        }

        drop(impX = 0, impY = 0) {
            super.drop(impX, impY);
            this.rootX = this.x;
            this.rootY = this.y;
            if (this.chain) this.chain.setIgnoredEntity(null);
        }

        _updateHeldAttachment(dt) {
            const c = this.carrier;
            if (!c || c.isDead || (typeof c.isFlipperSevered === 'function' && c.isFlipperSevered(this.attachedFlipper || 'right'))) {
                this.drop(0, 0);
                return;
            }
            this.syncScaleToWielder(c);
            const side = this.attachedFlipper || 'right';
            const sideSign = (side === 'left') ? -1 : 1;
            const flipPos = getWhaleFlipperWorldPos(c, side, _flailAnchorScratch);
            const bodyAng = this._computeBodyAngleAtFlipper(c);
            const restAng = bodyAng + sideSign * (this.holdOutwardAngle || 0.56);
            const armActive = this._isArmActiveForCarrier(c);
            // Follow the arm's actual world-space direction while swinging so arm + weapon move coherently as one chain
            // (the wrist pendulum adds top-heavy lag/whip behind the lagging arm rather than decoupling from it)
            const targetWorldAng = armActive ? flipPos.angle : restAng;

            const safeDt = dt > 0.0001 ? dt : 0.016;
            if (!this._hasSwingInit) {
                this.swingAngle = restAng;
                this.swingAngVel = 0;
                this._prevGripX = flipPos.x;
                this._prevGripY = flipPos.y;
                this._prevGripVx = c.vx || 0;
                this._prevGripVy = c.vy || 0;
                this._hasSwingInit = true;
            }
            const gripVx = (flipPos.x - this._prevGripX) / safeDt;
            const gripVy = (flipPos.y - this._prevGripY) / safeDt;
            const gripAx = (gripVx - this._prevGripVx) / safeDt;
            const gripAy = (gripVy - this._prevGripVy) / safeDt;
            this._prevGripX = flipPos.x;
            this._prevGripY = flipPos.y;
            this._prevGripVx = gripVx;
            this._prevGripVy = gripVy;

            // Stage A + C on the handle/grip segment only; Matter.js chain carries the ball/links
            const slackAng = this._stepWristSlackRecovery(safeDt);
            const prevBaseAng = Number.isFinite(this._prevBaseSwingAngle) ? this._prevBaseSwingAngle : targetWorldAng;
            this._baseGripWorldAngle = targetWorldAng;
            this._prevBaseSwingAngle = targetWorldAng;
            let dSwing = targetWorldAng - prevBaseAng;
            while (dSwing > Math.PI) dSwing -= Math.PI * 2;
            while (dSwing < -Math.PI) dSwing += Math.PI * 2;
            let handleAng = targetWorldAng + slackAng;
            while (handleAng > Math.PI) handleAng -= Math.PI * 2;
            while (handleAng < -Math.PI) handleAng += Math.PI * 2;
            this.swingAngle = handleAng;
            this.swingAngVel = Math.max(-24, Math.min(24, dSwing / safeDt));
            this.rootX = flipPos.x;
            this.rootY = flipPos.y;
            this.x = flipPos.x;
            this.y = flipPos.y;
            this.vx = c.vx || 0;
            this.vy = c.vy || 0;
            this.angle = handleAng;
            this.elevation = 0.34;
            this.floorDepth = 0;

            const head = this.chain.headBody;
            this.prevTipX = head.position.x;
            this.prevTipY = head.position.y;

            // Decompose flipper anchor velocity into linear swimming + passive body-spin components
            const vLinX = c.vx || 0;
            const vLinY = c.vy || 0;
            const bodyOmega = Number.isFinite(c.bodyAngVel)
                ? c.bodyAngVel
                : (Number.isFinite(c.angularVelocity) ? c.angularVelocity : 0);
            const rFlipX = flipPos.x - (c.x || 0);
            const rFlipY = flipPos.y - (c.y || 0);
            const vSpinX = -bodyOmega * rFlipY;
            const vSpinY = bodyOmega * rFlipX;
            const spinTransfer = armActive
                ? 1.0
                : Math.max(0.0, Math.min(1.0, (typeof this.flailBodySpinTransfer === 'number') ? this.flailBodySpinTransfer : 0.18));
            const chainInVx = vLinX + spinTransfer * vSpinX;
            const chainInVy = vLinY + spinTransfer * vSpinY;
            // Light rotational water drag when body spins rapidly and the holding flipper is inactive
            const passiveSpinDrag = (!armActive && Math.abs(bodyOmega) > 0.25)
                ? Math.min(0.14, (Math.abs(bodyOmega) - 0.25) * 0.022)
                : 0;

            // Real 360° whip drive force from arm + handle inertia & whale turning
            // NOTE: armWorld = bodyAng + sideSign * (PI - finAngle) => d(armWorld)/d(finAngle) = -sideSign
            // When the flipper is inactive, attenuate passive body-spin contribution so spinning in place
            // cannot whip the heavy chain around as a zero-effort blender.
            let whipFx = 0;
            let whipFy = 0;
            const armVel = (side === 'left') ? (c.finVelLeft || 0) : (c.finVelRight || 0);
            const armWorldVel = -armVel * sideSign;
            const effSwingVel = armActive ? (this.swingAngVel || 0) : ((this.swingAngVel || 0) * spinTransfer);
            const effBodySpinVel = bodyOmega * spinTransfer;
            const angVel = effSwingVel * 0.65 + armWorldVel * 0.55 + effBodySpinVel * 0.75;
            const dx = head.position.x - flipPos.x;
            const dy = head.position.y - flipPos.y;
            const dLen = Math.sqrt(dx * dx + dy * dy) || 1;
            const rx = dx / dLen;
            const ry = dy / dLen;
            const tx = -ry;
            const ty = rx;
            const headMassScale = Math.max(0.6, (this.chain.headMass || 4.2) / 4.2);

            if (Math.abs(angVel) > 0.10) {
                const maxDrive = armActive ? 16562 : 12740; // +30% active cap (12740 -> 16562)
                const drive = Math.max(-maxDrive, Math.min(maxDrive, angVel * (armActive ? 1943.5 : 546))) * headMassScale;
                whipFx += tx * drive;
                whipFy += ty * drive;
            }
            if (armActive) {
                // Keep heavy ball orbiting tangentially toward cursor angle rather than cutting across the whale
                const headAng = Math.atan2(dy, dx);
                let angErr = targetWorldAng - headAng;
                while (angErr > Math.PI) angErr -= Math.PI * 2;
                while (angErr < -Math.PI) angErr += Math.PI * 2;
                const tangPull = Math.max(-11492, Math.min(11492, angErr * 5746)) * headMassScale; // +30% from 4420 / 8840
                whipFx += tx * tangPull;
                whipFy += ty * tangPull;

                // Gentle outward tension keeps the chain taut and prevents collapse during tight reversals without stretching links
                const headSpdSq = (head.velocity.x || 0) * (head.velocity.x || 0) + (head.velocity.y || 0) * (head.velocity.y || 0);
                const centBoost = Math.max(260, Math.min(950, Math.abs(angVel) * 90 + headSpdSq * 0.0012)) * headMassScale;
                whipFx += rx * centBoost;
                whipFy += ry * centBoost;
            }

            const ents = (typeof entities !== 'undefined' && Array.isArray(entities)) ? entities : null;
            const obs = (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) ? obstacles : null;
            this.chain.setIgnoredEntity(c);
            this.chain.headRadius = this.radius;
            this.chain.headBody.circleRadius = this.radius;
            this.chain.step(safeDt, flipPos.x, flipPos.y, chainInVx, chainInVy, this.worldLength, ents, obs, whipFx, whipFy, passiveSpinDrag);

            // Dynamic inertia feedback: taut orbiting ball + inertial whip reaction dynamically pull & swing
            // both the holding flipper and the whale body in proportion to the ball's real momentum/inertia,
            // smoothly bounded so swings feel weighty, fair, and fun without uncontrollable death-spins.
            if (!c.isMothership) {
                const hVx = head.velocity.x || 0;
                const hVy = head.velocity.y || 0;
                const cVx = c.vx || 0;
                const cVy = c.vy || 0;
                const rdx = head.position.x - flipPos.x;
                const rdy = head.position.y - flipPos.y;
                const rLen = Math.sqrt(rdx * rdx + rdy * rdy) || 1;
                const rux = rdx / rLen;
                const ruy = rdy / rLen;
                const tux = -ruy;
                const tuy = rux;
                const chainLen = Math.max(24, this.chain.totalLength || this.worldLength || 72);
                const extRatio = rLen / chainLen;
                // Smoothly engages only once the chain approaches tautness (slack chain = free light wrist)
                let tautFactor = (extRatio - 0.72) / 0.24;
                if (tautFactor < 0) tautFactor = 0;
                else if (tautFactor > 1) tautFactor = 1;
                tautFactor = tautFactor * tautFactor * (3 - 2 * tautFactor);

                const relVt = (hVx - cVx) * tux + (hVy - cVy) * tuy;
                const headMassNow = Number(this.chain.headMass) || 5.04;
                // Real centripetal chain tension: T = m * v_t^2 / r
                const centTension = Math.min(18000, (headMassNow * relVt * relVt) / Math.max(24, rLen)) * tautFactor;
                const pullFx = rux * centTension - whipFx * 0.26;
                const pullFy = ruy * centTension - whipFy * 0.26;

                if (pullFx !== 0 || pullFy !== 0) {
                    const whaleDensity = (typeof c.getDensity === 'function') ? Math.max(0.75, Math.min(2.0, c.getDensity())) : 1.0;
                    const massRatio = Math.min(2.0, (this.effectiveMass || this.baseMass || 2.85) / 2.85);

                    // 1. Linear centripetal counter-pull on carrier (whale and ball orbit shared center of mass)
                    const linScale = (typeof this.inertiaLinPullScale === 'number' ? this.inertiaLinPullScale : 0.032) * massRatio / whaleDensity;
                    const maxLinDv = 260 * safeDt;
                    let dvx = pullFx * linScale * safeDt;
                    let dvy = pullFy * linScale * safeDt;
                    const dvMag = Math.sqrt(dvx * dvx + dvy * dvy);
                    if (dvMag > maxLinDv && dvMag > 1e-6) {
                        const s = maxLinDv / dvMag;
                        dvx *= s;
                        dvy *= s;
                    }
                    c.vx = cVx + dvx;
                    c.vy = cVy + dvy;

                    // 2. Dynamic body rotation proportional to ball inertia & lever arm (routed to 'swing' bucket)
                    let appliedSwingDa = 0;
                    if (typeof c.applyCollisionTorque === 'function') {
                        const bodySpinScale = (typeof this.inertiaBodySpinScale === 'number' ? this.inertiaBodySpinScale : 0.075) * massRatio * safeDt;
                        const prevSwingW = Number.isFinite(c.omegaSwing) ? c.omegaSwing : 0;
                        c.applyCollisionTorque(flipPos.x, flipPos.y, pullFx, pullFy, bodySpinScale, 'swing');
                        const maxSpinStep = 5.2 * safeDt;
                        let da = (Number.isFinite(c.omegaSwing) ? c.omegaSwing : 0) - prevSwingW;
                        if (da > maxSpinStep) {
                            da = maxSpinStep;
                            c.omegaSwing = prevSwingW + maxSpinStep;
                            if (typeof c._syncAngularVelocity === 'function') c._syncAngularVelocity(12.0);
                        } else if (da < -maxSpinStep) {
                            da = -maxSpinStep;
                            c.omegaSwing = prevSwingW - maxSpinStep;
                            if (typeof c._syncAngularVelocity === 'function') c._syncAngularVelocity(12.0);
                        }
                        appliedSwingDa = da;
                    }

                    // Flail hydrodynamic grip-socket propulsion (head drag stays decoupled per flailBodySpinTransfer)
                    if ((this.wristPressure || 0) >= 0.15) {
                        c._swingPropulsionBlocked = true;
                    } else if (tautFactor > 0.1 && typeof c.queueSwingPropulsion === 'function') {
                        const iWepFlail = Math.max(240, headMassNow * chainLen * chainLen * 0.25);
                        const iBodyFlail = (typeof c.getBodyInertia === 'function') ? c.getBodyInertia() : 1827;
                        const inertiaRatioF = Math.max(0.08, Math.min(1.5, iWepFlail / Math.max(600, iBodyFlail)));
                        const flailClassScale = 1.25;
                        const headWorldAng = Math.atan2(rdy, rdx);
                        let relHeadAng = headWorldAng - (c.angle || 0);
                        while (relHeadAng > Math.PI) relHeadAng -= Math.PI * 2;
                        while (relHeadAng < -Math.PI) relHeadAng += Math.PI * 2;
                        const relHeadOmega = relVt / Math.max(24, rLen);
                        const aftHeadSweep = Math.sin(relHeadAng) * relHeadOmega * tautFactor;
                        const fwdDvF = aftHeadSweep > 0 ? Math.min(10.0, aftHeadSweep) * 26.0 * flailClassScale * safeDt : 0;
                        const headTorqueSign = appliedSwingDa > 0 ? -1 : (appliedSwingDa < 0 ? 1 : 0);
                        const latDvF = headTorqueSign * Math.min(8.0, Math.abs(relHeadOmega)) * 10.0 * flailClassScale * tautFactor * safeDt;
                        if (fwdDvF > 0 || latDvF !== 0) {
                            c.queueSwingPropulsion(fwdDvF, latDvF, inertiaRatioF);
                        }
                    }

                    // 3. Dynamic flipper torque: lagging ball resists swing; fast orbiting ball whips flipper forward
                    if (typeof c.applyFlipperCollisionTorque === 'function') {
                        const flipPullScale = (typeof this.inertiaFlipperPullScale === 'number' ? this.inertiaFlipperPullScale : 0.16) * massRatio * safeDt;
                        const prevFv = (side === 'left') ? (c.finVelLeft || 0) : (c.finVelRight || 0);
                        const prevFa = (side === 'left') ? (c.finAngleLeft !== undefined ? c.finAngleLeft : 1.57) : (c.finAngleRight !== undefined ? c.finAngleRight : 1.57);
                        c.applyFlipperCollisionTorque(side, flipPos.x, flipPos.y, pullFx, pullFy, flipPullScale);
                        const maxFlipStep = 7.5 * safeDt;
                        const _wrapFa = (typeof normalizeAngle === 'function') ? normalizeAngle : (a) => a;
                        if (side === 'left') {
                            const df = (c.finVelLeft || 0) - prevFv;
                            if (df > maxFlipStep || df < -maxFlipStep) {
                                const clampedStep = df > 0 ? maxFlipStep : -maxFlipStep;
                                const nextFv = prevFv + clampedStep;
                                const candFa = _wrapFa(prevFa + clampedStep * 0.012);
                                if (typeof c._clampFlipperRearArcAndTransfer === 'function') {
                                    const rearRes = c._clampFlipperRearArcAndTransfer('left', prevFa, candFa, nextFv, true, false, safeDt);
                                    c.finAngleLeft = rearRes.angle;
                                    c.finVelLeft = (rearRes.clamped && nextFv * rearRes.clampSign < 0) ? 0 : nextFv;
                                } else {
                                    c.finAngleLeft = candFa;
                                    c.finVelLeft = nextFv;
                                }
                            }
                        } else {
                            const df = (c.finVelRight || 0) - prevFv;
                            if (df > maxFlipStep || df < -maxFlipStep) {
                                const clampedStep = df > 0 ? maxFlipStep : -maxFlipStep;
                                const nextFv = prevFv + clampedStep;
                                const candFa = _wrapFa(prevFa + clampedStep * 0.012);
                                if (typeof c._clampFlipperRearArcAndTransfer === 'function') {
                                    const rearRes = c._clampFlipperRearArcAndTransfer('right', prevFa, candFa, nextFv, true, false, safeDt);
                                    c.finAngleRight = rearRes.angle;
                                    c.finVelRight = (rearRes.clamped && nextFv * rearRes.clampSign < 0) ? 0 : nextFv;
                                } else {
                                    c.finAngleRight = candFa;
                                    c.finVelRight = nextFv;
                                }
                            }
                        }
                    }
                }
            }

            this.tipX = head.position.x;
            this.tipY = head.position.y;
            this.tipSpeed = Math.sqrt((head.velocity.x) * (head.velocity.x) + (head.velocity.y) * (head.velocity.y));
        }

        update(dt) {
            super.update(dt);
            if (!this.isDead && this.state === 'idle_world' && this.chain) {
                const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
                this.chain.setIgnoredEntity(null);
                const obs = (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) ? obstacles : null;
                this.chain.step(safeDt, this.x, this.y, this.vx || 0, this.vy || 0, this.worldLength, null, obs, 0, 0);
                this.rootX = this.x;
                this.rootY = this.y;
                this.tipX = this.chain.headBody.position.x;
                this.tipY = this.chain.headBody.position.y;
                this.tipSpeed = this.chain.getHeadSpeed();
            }
        }
    }

    class ThrownWeaponItem extends WeaponItem {
        constructor(x = 0, y = 0, archetypeId = 'trident') {
            super(x, y, archetypeId);
            const arch = WEAPON_ARCHETYPES[archetypeId] || WEAPON_ARCHETYPES.trident;
            this.type = archetypeId.toUpperCase();
            this.isThrownWeapon = true;
            this.armorPenetrationSpeedThreshold = arch.armorPenetrationSpeedThreshold || 650;
            this.armorPenetrationChargeThreshold = arch.armorPenetrationChargeThreshold || 0.42;
            this.armorPenetrationDamageMult = arch.armorPenetrationDamageMult || 1.2;
            this.lastThrowSpeed = 0;
            this.lastThrowForce = 0;
            this.lastThrowerLevel = 1;
            this.hasPenetratedArmor = false;
            this._projHitWhales = new WeakSet();
            this._registeredInProjectileMgr = false;
        }

        deactivate() {
            this.vx = 0;
            this.vy = 0;
            this.state = 'idle_world';
            this.elevation = 0.0;
            this.floorDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
            this.thrower = null;
            this._unregisterFromProjectileMgr();
        }

        _registerInProjectileMgr() {
            const pm = (typeof projectileManager !== 'undefined' && projectileManager)
                ? projectileManager
                : ((typeof globalThis !== 'undefined' && globalThis.projectileManager) ? globalThis.projectileManager : null);
            if (pm && typeof pm.register === 'function') {
                pm.register(this);
                this._registeredInProjectileMgr = true;
            }
        }

        _unregisterFromProjectileMgr() {
            const pm = (typeof projectileManager !== 'undefined' && projectileManager)
                ? projectileManager
                : ((typeof globalThis !== 'undefined' && globalThis.projectileManager) ? globalThis.projectileManager : null);
            if (pm && typeof pm.unregister === 'function' && this._registeredInProjectileMgr) {
                pm.unregister(this);
                this._registeredInProjectileMgr = false;
            }
        }

        launch() {
            if (!this.isCarried() || !this.carrier) return false;
            const carrier = this.carrier;
            const charge = Math.max(0, Math.min(1.0, this.spinCharge || 0));
            // Enforce throw stamina cost when throwing Trident / Javelin (unless infinite dashes cheat)
            const hasCheat = Boolean(carrier.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes);
            if (!hasCheat && this.throwStaminaCost > 0) {
                if (typeof carrier.canUseStaminaAbility === 'function' && !carrier.canUseStaminaAbility()) {
                    return false;
                }
                if (typeof carrier.consumeStamina === 'function') {
                    carrier.consumeStamina(this.throwStaminaCost);
                }
            }
            this.lastThrowerLevel = Math.max(1, Math.min(20, Number(carrier.level) || 1));
            this.lastThrowCharge = charge;
            this._projHitWhales = new WeakSet();
            this.hasPenetratedArmor = false;
            const ok = super.launch();
            if (ok && this.state === 'projectile') {
                this.lastThrowSpeed = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
                this.lastThrowForce = this.lastThrowSpeed * (this.effectiveMass || this.baseMass || 1.0);
                this.angle = Math.atan2(this.vy, this.vx);
                this.angularVel = 0; // flight aligned cleanly along ballistic trajectory
                this.rootX = this.x - Math.cos(this.angle) * this.worldLength * 0.5;
                this.rootY = this.y - Math.sin(this.angle) * this.worldLength * 0.5;
                this.tipX = this.x + Math.cos(this.angle) * this.worldLength * 0.5;
                this.tipY = this.y + Math.sin(this.angle) * this.worldLength * 0.5;
                this._registerInProjectileMgr();
            }
            return ok;
        }

        update(dt, optObstacles) {
            // When registered in ProjectileManager, ballistic flight update is driven by projectiles.js
            if (this.state === 'projectile' && this._registeredInProjectileMgr && optObstacles === undefined) {
                const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
                if (this.selfGraceTimer > 0) this.selfGraceTimer = Math.max(0, this.selfGraceTimer - safeDt);
                this.updateInk(safeDt);
                this.updateTrail(safeDt);
                return;
            }
            super.update(dt);
        }

        updateProjectile(dt) {
            const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
            const drag = Math.exp(-0.85 * safeDt);
            this.vx *= drag;
            this.vy *= drag;
            this.x += this.vx * safeDt;
            this.y += this.vy * safeDt;
            const spd = Math.sqrt((this.vx) * (this.vx) + (this.vy) * (this.vy));
            if (spd > 20) {
                this.angle = Math.atan2(this.vy, this.vx);
            }
            this._clampToArenaBounds(0.45);
            const ux = Math.cos(this.angle || 0);
            const uy = Math.sin(this.angle || 0);
            this.rootX = this.x - ux * this.worldLength * 0.5;
            this.rootY = this.y - uy * this.worldLength * 0.5;
            this.tipX = this.x + ux * this.worldLength * 0.5;
            this.tipY = this.y + uy * this.worldLength * 0.5;
            this.elevation = Math.max(0.0, Math.min(0.46, (spd / 1100) * 0.46));
            this.floorDepth = 1.0 - this.elevation * 0.7;

            if (spd <= ITEM_STOP_SPEED) {
                this.deactivate();
            }
        }
    }

    class TridentWeapon extends ThrownWeaponItem {
        constructor(x = 0, y = 0) {
            super(x, y, 'trident');
            this.isTrident = true;
            this.type = 'TRIDENT';
        }
    }

    class JavelinWeapon extends ThrownWeaponItem {
        constructor(x = 0, y = 0) {
            super(x, y, 'javelin');
            this.isJavelin = true;
            this.type = 'JAVELIN';
        }
    }

    const _shieldLineScratch = {
        rootX: 0, rootY: 0, tipX: 0, tipY: 0,
        dirX: 0, dirY: 1, normalX: 1, normalY: 0,
        length: 72, radius: 36, thickness: 12
    };

    const SHIELD_CONFIG = {
        id: 'shield',
        label: 'Shield',
        category: 'shield',
        lengthRatio: 0.60,              // 60% of wielder's body length
        handleReachRatio: 0.20,         // handle extends shield reach by +20% when activated
        mass: 1.45,
        baseThickness: 12.0,
        maxDurability: 200,
        raiseStaminaDrainPerSec: 6.0,   // slow stamina drain while raised
        parryWindowSec: 0.12,           // 120 ms parry window on raise (only at 100% stamina)
        parryGlowDurationSec: 1.0,      // 1.0 s yellow flashing glow on parry
        parryReflectRatio: 0.80,        // 80% of incoming force reflected back to attacker
        bashDurationSec: 0.28,          // offensive shield bash duration
        bashMinStamina: 45.0,           // high stamina required to activate bash
        bashStaminaCost: 22.0,          // stamina spent when activating bash
        bashConcussDaze: 65.0,          // direct face hit daze (addDazeHit -> +52 daze, triggers dazed face + AI tone loss)
        bashVsShieldStaminaDmg: 0.0,    // taking hits on raised shield no longer depletes stamina
        bashVsShieldKnockback: 540.0,   // considerable knockback against opposing raised shield
        blockKnockbackMult: 0.40,       // raised shield reduces incoming knockback by 60%
        blastForceMult: 0.30,           // raised shield reduces directional blast force by 70%
        blastDazeMult: 0.25,            // raised shield reduces directional blast daze by 75%
        blastStaminaBase: 0.0,          // taking hits/blasts on raised shield no longer depletes stamina
        staminaDmgMin: { sword: 8, tusk: 8, axe: 18, mace: 34, projectile: 12 }, // retained for shield durability scaling
        staminaDmgMax: { sword: 20, tusk: 20, axe: 38, mace: 68, projectile: 28 },
        turnMultiplier: 0.96,
        mobilityMultiplier: 0.95,
        swingTorque: 31.2               // +20% angular acceleration over default 26.0
    };

    function getShieldSegmentLine(item, outObj) {
        const out = outObj || _shieldLineScratch;
        if (!item) {
            out.rootX = 0; out.rootY = 0; out.tipX = 0; out.tipY = 0;
            out.dirX = 0; out.dirY = 1; out.normalX = 1; out.normalY = 0;
            out.length = 0; out.radius = 0; out.thickness = 12;
            return out;
        }
        const len = Math.max(20, item.worldLength || item.baseWorldLength || 72);
        const halfLen = len * 0.5;
        const ang = item.faceAngle !== undefined ? item.faceAngle : (item.angle || 0);
        const nx = Math.cos(ang);
        const ny = Math.sin(ang);
        const tx = -ny;
        const ty = nx;
        const cx = item.x || 0;
        const cy = item.y || 0;
        out.rootX = cx - tx * halfLen;
        out.rootY = cy - ty * halfLen;
        out.tipX = cx + tx * halfLen;
        out.tipY = cy + ty * halfLen;
        out.dirX = tx;
        out.dirY = ty;
        out.normalX = nx;
        out.normalY = ny;
        out.length = len;
        out.radius = halfLen;
        out.thickness = item.thickness || SHIELD_CONFIG.baseThickness;
        return out;
    }

    /**
     * Flipper-mounted Shield item (Milestone 6):
     * - Scales to 60% of the wielder's body length.
     * - Stamina-backed blocking with 120 ms parry window (only if stamina is at 100% when raised).
     * - 1.0 s yellow flashing glow cue on successful parry.
     * - Offensive-only Shield Bash that disarms enemy flippers and concusses on direct face hits.
     */
    class ShieldItem extends GrabbableItem {
        constructor(x = 0, y = 0) {
            const initLen = DEFAULT_WHALE_BODY_LENGTH * SHIELD_CONFIG.lengthRatio;
            super(x, y, {
                type: 'SHIELD',
                itemType: 'shield',
                category: 'shield',
                isShield: true,
                scalesWithLevel: true,
                radius: initLen * 0.5,
                baseMass: SHIELD_CONFIG.mass
            });
            this.lengthRatio = SHIELD_CONFIG.lengthRatio;
            this.baseWorldLength = initLen;
            this.worldLength = initLen;
            this.thickness = SHIELD_CONFIG.baseThickness;
            this.maxDurability = SHIELD_CONFIG.maxDurability;
            this.durability = SHIELD_CONFIG.maxDurability;
            this.isBroken = false;
            this._syncWearProfile();
            this.turnMultiplier = SHIELD_CONFIG.turnMultiplier;
            this.mobilityMultiplier = SHIELD_CONFIG.mobilityMultiplier;
            this.swingTorque = SHIELD_CONFIG.swingTorque;
            this.raiseStaminaDrainPerSec = SHIELD_CONFIG.raiseStaminaDrainPerSec;
            this.parryWindowSec = SHIELD_CONFIG.parryWindowSec;
            this.parryGlowDuration = SHIELD_CONFIG.parryGlowDurationSec;
            this.parryReflectRatio = SHIELD_CONFIG.parryReflectRatio;
            this.parryTimer = 0.0;
            this.parryGlowTimer = 0.0;
            this.isRaised = false;
            this._wasRaised = false;
            this.isBashing = false;
            this.bashTimer = 0.0;
            this._guardBlend = 0.0;
            this._hasPoseInit = false;
            this.handleExtension = 0.0;
            this.gripX = x;
            this.gripY = y;
            this.wristSlackAngle = 0.0;
            this.wristSlackVel = 0.0;
            this.wristPressure = 0.0;
            this.wristMaxSlackRad = 1.05;
            this.wristGripStiffness = 361;
            this.wristGripDamping = 2.0 * Math.sqrt(361);
            this.wristPressureDecay = 14.0;
            this._wristSlackHoldTimer = 0.0;
            this._wristLastTauSign = 0;
            this._wristSlackFromClash = false;
            this._lastKnockbackWasDynamic = false;
            this.clashRecoilTimer = 0.0;
            this.clashRecoilDuration = 0.11;
            this.faceAngle = this.angle || 0;
            this._baseFaceAngle = this.faceAngle;
            this.normalX = Math.cos(this.faceAngle);
            this.normalY = Math.sin(this.faceAngle);
            this.rootX = x;
            this.rootY = y - initLen * 0.5;
            this.tipX = x;
            this.tipY = y + initLen * 0.5;
            this._bashHitRefs = [null, null, null, null, null, null, null, null];
            this._bashHitTimers = [0, 0, 0, 0, 0, 0, 0, 0];
            this._bashHitWriteIdx = 0;
        }

        syncScaleToWielder(whale) {
            const sc = super.syncScaleToWielder(whale);
            const bodyLen = getWhaleBodyLength(whale);
            this.baseWorldLength = DEFAULT_WHALE_BODY_LENGTH * this.lengthRatio;
            this.worldLength = bodyLen * this.lengthRatio;
            this.thickness = SHIELD_CONFIG.baseThickness * Math.max(0.75, Math.min(1.5, sc));
            this.radius = this.worldLength * 0.5;
            return sc;
        }

        getSegmentLine(outObj) {
            return getShieldSegmentLine(this, outObj);
        }

        onRaised(whale) {
            const wasRaised = this._wasRaised;
            this.isRaised = true;
            this._wasRaised = true;
            if (!wasRaised && !this.isBashing && !this.isBroken && !this.isDead) {
                const maxS = (whale && typeof whale.staminaMax === 'number' && whale.staminaMax > 0) ? whale.staminaMax : 200;
                const curS = (whale && typeof whale.stamina === 'number') ? whale.stamina : maxS;
                if (curS >= maxS - 0.01) {
                    this.parryTimer = this.parryWindowSec;
                } else {
                    this.parryTimer = 0.0;
                }
            }
        }

        onLowered() {
            this.isRaised = false;
            this._wasRaised = false;
            this.parryTimer = 0.0;
        }

        cancelParry() {
            this.parryTimer = 0.0;
        }

        isParryActive() {
            return Boolean(this.isRaised && !this.isBashing && !this.isBroken && !this.isDead && this.parryTimer > 0);
        }

        triggerParryGlow(duration) {
            const dur = (typeof duration === 'number' && duration > 0) ? duration : SHIELD_CONFIG.parryGlowDurationSec;
            this.parryGlowDuration = dur;
            this.parryGlowTimer = Math.max(this.parryGlowTimer || 0, dur);
        }

        canStartBash(whale) {
            if (!whale || this.isBroken || this.isDead || !this.isRaised || this.isBashing) return false;
            const inf = Boolean(whale.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes);
            if (inf) return true;
            if (whale.isStaminaExhausted) return false;
            const maxS = (typeof whale.staminaMax === 'number' && whale.staminaMax > 0) ? whale.staminaMax : 200;
            const curS = (typeof whale.stamina === 'number') ? whale.stamina : maxS;
            return curS >= SHIELD_CONFIG.bashMinStamina;
        }

        startBash(whale) {
            this.cancelParry();
            this.isBashing = true;
            this.bashTimer = SHIELD_CONFIG.bashDurationSec;
            for (let i = 0; i < this._bashHitRefs.length; i++) {
                this._bashHitRefs[i] = null;
                this._bashHitTimers[i] = 0;
            }
            if (whale && typeof whale.consumeStamina === 'function') {
                const inf = Boolean(whale.isPlayer && typeof cheatInfiniteDashes !== 'undefined' && cheatInfiniteDashes);
                if (!inf) whale.consumeStamina(SHIELD_CONFIG.bashStaminaCost);
            }
        }

        endBash() {
            this.isBashing = false;
            this.bashTimer = 0.0;
        }

        canBashHitTarget(target) {
            if (!target) return false;
            for (let i = 0; i < this._bashHitRefs.length; i++) {
                if (this._bashHitRefs[i] === target && this._bashHitTimers[i] > 0) return false;
            }
            return true;
        }

        recordBashHitTarget(target, cooldown = 0.35) {
            if (!target) return;
            const idx = this._bashHitWriteIdx % this._bashHitRefs.length;
            this._bashHitRefs[idx] = target;
            this._bashHitTimers[idx] = cooldown;
            this._bashHitWriteIdx = (idx + 1) % this._bashHitRefs.length;
        }

        applyDurabilityDamage(amount) {
            if (this.isBroken || !(amount > 0)) return false;
            this.durability = Math.max(0, this.durability - amount);
            this._syncWearProfile();
            if (this.durability <= 0) {
                this.breakShield();
                return true;
            }
            return false;
        }

        breakShield() {
            if (this.isBroken) return;
            this.isBroken = true;
            this.durability = 0;
            this._syncWearProfile();
            if (this.isBashing) this.endBash();
            this.onLowered();
            this._emitShatterSparks(16);
            if (typeof sfx !== 'undefined' && sfx && typeof sfx.playMetalRipAt === 'function') {
                sfx.playMetalRipAt(this.x, this.y);
            }
            if (this.carrier) {
                this.drop((this.carrier.vx || 0) * -0.25, (this.carrier.vy || 0) * -0.25);
            }
            this.isDead = true;
            if (typeof GameEvents !== 'undefined') {
                GameEvents.emit('shield:broken', { shield: this });
            }
        }

        _isArmActiveForCarrier(whale) {
            return Boolean(whale && whale.isShieldRaised && !whale.isWeaponActive && !this.isBroken && !this.isDead);
        }

        _stepWristSlackRecovery(dt) {
            return WeaponItem.prototype._stepWristSlackRecovery.call(this, dt);
        }

        holdWristSlackContact(minPressure = 0.88, holdSec = 0.05) {
            return WeaponItem.prototype.holdWristSlackContact.call(this, minPressure, holdSec);
        }

        releaseObstacleContactHold(decayFactor = 0.25) {
            return WeaponItem.prototype.releaseObstacleContactHold.call(this, decayFactor);
        }

        applyWristContactDeflection(hitX, hitY, pushNx, pushNy, overlap, approachSpd, pressureOverride, outObj, options) {
            const out = outObj || _wristSlackOutScratch;
            out.overflowRatio = 0;
            out.slackSaturated = false;
            out.pressure = this.wristPressure || 0;
            out.appliedDelta = 0;
            out.overflowDelta = 0;
            out.tauSign = 0;
            if (this.state !== 'held' || !this.carrier) return out;
            const armActive = this._isArmActiveForCarrier(this.carrier);
            const pullingAway = Boolean(options && options.pullingAway);
            const isStatic = Boolean(options && options.isStatic);
            const optHoldSec = (options && typeof options.holdSec === 'number' && Number.isFinite(options.holdSec))
                ? options.holdSec
                : (armActive ? 0 : 0.055);
            if (isStatic) this._lastKnockbackWasDynamic = false;

            const side = this.attachedFlipper || 'left';
            const sideSign = (side === 'left') ? -1 : 1;
            const useGripPivot = (this.state === 'held' && Number.isFinite(this.gripX) && Number.isFinite(this.gripY));
            const gx = useGripPivot ? this.gripX : (Number.isFinite(this.x) ? this.x : 0);
            const gy = useGripPivot ? this.gripY : (Number.isFinite(this.y) ? this.y : 0);
            const rx = hitX - gx;
            const ry = hitY - gy;
            const rLen = Math.sqrt(rx * rx + ry * ry);
            const tau = rx * pushNy - ry * pushNx;
            const minTau = Math.max(8, rLen * 0.22);
            const prevSign = this._wristLastTauSign || 0;
            const tauSign = (prevSign !== 0 && ((this._wristSlackHoldTimer || 0) > 0 || (this.wristPressure || 0) >= 0.12))
                ? prevSign
                : ((Math.abs(tau) >= minTau * 0.35) ? (tau >= 0 ? 1 : -1) : sideSign);
            const effTau = Math.max(minTau, Math.abs(tau));

            const maxSlack = Math.max(0.2, Number(this.wristMaxSlackRad) || 1.05);
            const curSlack = Number.isFinite(this.wristSlackAngle) ? this.wristSlackAngle : 0;
            const safeOverlap = Math.max(0, Number(overlap) || 0);
            const safeSpd = Math.max(0, Number(approachSpd) || 0);
            const reqMag = Math.min(0.16, safeOverlap > 0.01 ? (safeOverlap / effTau) : 0);
            const desiredDelta = tauSign * reqMag;

            let nextSlack = curSlack + desiredDelta;
            let overflowDelta = 0;
            if (nextSlack > maxSlack) {
                overflowDelta = nextSlack - maxSlack;
                nextSlack = maxSlack;
            } else if (nextSlack < -maxSlack) {
                overflowDelta = nextSlack + maxSlack;
                nextSlack = -maxSlack;
            }
            const appliedDelta = nextSlack - curSlack;

            const depthLoad = Math.min(1.0, safeOverlap / 8.0);
            const spdLoad = Math.min(1.0, safeSpd / 240.0);
            const ovLoad = (typeof pressureOverride === 'number' && Number.isFinite(pressureOverride))
                ? Math.max(0, Math.min(1.0, pressureOverride)) : 0;
            const addedPressure = Math.max(ovLoad, Math.min(1.0, depthLoad * 0.72 + spdLoad * 0.45 + (safeOverlap > 0.10 ? 0.35 : 0)));
            const newPressure = Math.max(this.wristPressure || 0, addedPressure);

            this.wristSlackAngle = nextSlack;
            if (pullingAway) {
                this._wristSlackHoldTimer = 0;
                this.wristPressure = Math.min(0.20, (this.wristPressure || 0) * 0.35);
            } else {
                this.wristPressure = Math.min(1.0, newPressure);
                this._wristLastTauSign = tauSign;
                if (safeOverlap > 0.05 && optHoldSec > 0) {
                    this._wristSlackHoldTimer = Math.max(this._wristSlackHoldTimer || 0, optHoldSec);
                    this.wristSlackVel = 0;
                } else {
                    if (optHoldSec <= 0) this._wristSlackHoldTimer = 0;
                    this.wristSlackVel = (this.wristSlackVel || 0) * 0.25;
                }
            }

            const slackSaturated = Math.abs(nextSlack) >= 0.80 * maxSlack;
            const overflowRatio = Math.min(1.0, Math.abs(overflowDelta) / 0.25 + (slackSaturated ? Math.max(0, (Math.abs(nextSlack) / maxSlack - 0.80) / 0.20) : 0));
            if (Math.abs(appliedDelta) > 1e-5) {
                let newAng = (Number.isFinite(this._baseFaceAngle) ? this._baseFaceAngle : (this.faceAngle || 0)) + nextSlack;
                while (newAng > Math.PI) newAng -= Math.PI * 2;
                while (newAng < -Math.PI) newAng += Math.PI * 2;
                if (this.carrier) {
                    const bodyAng = this._computeBodyAngleAtFlipper(this.carrier);
                    newAng = this._clampShieldRearArc(this.carrier, bodyAng, newAng);
                }
                this.faceAngle = newAng;
                this.angle = newAng;
                if (this.state === 'held' && Number.isFinite(this.gripX) && Number.isFinite(this.gripY)) {
                    const hExt = this.handleExtension || 0;
                    this.x = this.gripX + Math.cos(newAng) * hExt;
                    this.y = this.gripY + Math.sin(newAng) * hExt;
                }
                this._syncEndpointsFromPose();
            }

            out.overflowRatio = overflowRatio;
            out.slackSaturated = slackSaturated;
            out.pressure = this.wristPressure;
            out.appliedDelta = appliedDelta;
            out.overflowDelta = overflowDelta;
            out.tauSign = tauSign;
            return out;
        }

        grab(whale, side) {
            const ok = super.grab(whale, side);
            if (ok) {
                this.syncScaleToWielder(whale);
                this.onLowered();
                this.endBash();
                this.outlineAlpha = 0.0;
                this.promptAlpha = 0.0;
                this._guardBlend = 0.0;
                this._hasPoseInit = false;
                this.handleExtension = 0.0;
                this.gripX = this.x;
                this.gripY = this.y;
                this.wristSlackAngle = 0.0;
                this.wristSlackVel = 0.0;
                this.wristPressure = 0.0;
                this._wristSlackHoldTimer = 0.0;
                this._wristLastTauSign = 0;
                this._wristSlackFromClash = false;
                this._lastKnockbackWasDynamic = false;
                this.clashRecoilTimer = 0.0;
                this.angularVel = 0.0;
            }
            return ok;
        }

        drop(impX = 0, impY = 0) {
            this.onLowered();
            this.endBash();
            this.parryGlowTimer = 0.0;
            this._guardBlend = 0.0;
            this._hasPoseInit = false;
            this.handleExtension = 0.0;
            this.gripX = this.x;
            this.gripY = this.y;
            this.wristSlackAngle = 0.0;
            this.wristSlackVel = 0.0;
            this.wristPressure = 0.0;
            this._wristSlackHoldTimer = 0.0;
            this._wristLastTauSign = 0;
            this._wristSlackFromClash = false;
            this._lastKnockbackWasDynamic = false;
            this.clashRecoilTimer = 0.0;
            return super.drop(impX, impY);
        }

        _computeBodyAngleAtFlipper(whale) {
            if (!whale) return 0;
            if (whale.nodes && whale.nodes.length >= 2) {
                const count = whale.nodes.length;
                const segIdx = (typeof finSegmentIndex !== 'undefined') ? finSegmentIndex : 2;
                const nodeIdx = Math.min(count - 1, Math.max(0, segIdx));
                const fNode = whale.nodes[nodeIdx];
                const headNode = whale.nodes[0];
                const dx = headNode.x - fNode.x;
                const dy = headNode.y - fNode.y;
                if (dx * dx + dy * dy > 0.0001) return Math.atan2(dy, dx);
            }
            return whale.angle || 0;
        }

        _clampShieldRearArc(whale, bodyAng, candWorldAng) {
            if (!whale) return candWorldAng;
            const maxRear = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.MAX_REAR_FLIPPER_ARC_RAD))
                ? Narwhal.MAX_REAR_FLIPPER_ARC_RAD
                : 2.40;
            const sideSign = (this.attachedFlipper === 'right') ? 1 : -1;
            const TWO_PI = Math.PI * 2;
            const baseAng = Number.isFinite(this._baseFaceAngle) ? this._baseFaceAngle : candWorldAng;
            let baseRel = baseAng - bodyAng;
            while (baseRel > Math.PI) baseRel -= TWO_PI;
            while (baseRel < -Math.PI) baseRel += TWO_PI;
            let deltaFromBase = candWorldAng - baseAng;
            while (deltaFromBase > Math.PI) deltaFromBase -= TWO_PI;
            while (deltaFromBase < -Math.PI) deltaFromBase += TWO_PI;
            let rel = candWorldAng - bodyAng;
            while (rel > Math.PI) rel -= TWO_PI;
            while (rel < -Math.PI) rel += TWO_PI;
            const signedRel = sideSign * (baseRel + deltaFromBase);

            let clamped = false;
            let pushDir = 0;
            let targetRel = rel;
            if (signedRel > maxRear && sideSign * deltaFromBase >= -0.001) {
                clamped = true;
                pushDir = sideSign;
                targetRel = sideSign * maxRear;
            } else if (Math.abs(rel) > maxRear) {
                clamped = true;
                pushDir = rel >= 0 ? 1 : -1;
                targetRel = pushDir * maxRear;
            }
            if (!clamped) return candWorldAng;

            let clampedWorldAng = bodyAng + targetRel;
            while (clampedWorldAng > Math.PI) clampedWorldAng -= TWO_PI;
            while (clampedWorldAng < -Math.PI) clampedWorldAng += TWO_PI;
            let angCorrection = clampedWorldAng - candWorldAng;
            while (angCorrection > Math.PI) angCorrection -= TWO_PI;
            while (angCorrection < -Math.PI) angCorrection += TWO_PI;
            const curSlack = Number.isFinite(this.wristSlackAngle) ? this.wristSlackAngle : 0;
            const maxSlack = Math.max(0.2, Number(this.wristMaxSlackRad) || 1.05);
            this.wristSlackAngle = Math.max(-maxSlack, Math.min(maxSlack, curSlack + angCorrection));
            const curSlackVel = Number.isFinite(this.wristSlackVel) ? this.wristSlackVel : 0;
            if (curSlackVel * pushDir > 0) this.wristSlackVel = 0;
            return clampedWorldAng;
        }

        _syncEndpointsFromPose() {
            const halfLen = (this.worldLength || this.baseWorldLength) * 0.5;
            const nx = Math.cos(this.faceAngle);
            const ny = Math.sin(this.faceAngle);
            const tx = -ny;
            const ty = nx;
            this.normalX = nx;
            this.normalY = ny;
            this.rootX = this.x - tx * halfLen;
            this.rootY = this.y - ty * halfLen;
            this.tipX = this.x + tx * halfLen;
            this.tipY = this.y + ty * halfLen;
        }

        update(dt) {
            const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
            if (this.parryGlowTimer > 0) {
                this.parryGlowTimer = Math.max(0.0, this.parryGlowTimer - safeDt);
            }
            if (this.bashTimer > 0) {
                this.bashTimer = Math.max(0.0, this.bashTimer - safeDt);
                if (this.bashTimer <= 0.0) this.isBashing = false;
            }
            for (let i = 0; i < this._bashHitTimers.length; i++) {
                if (this._bashHitTimers[i] > 0) {
                    this._bashHitTimers[i] = Math.max(0.0, this._bashHitTimers[i] - safeDt);
                    if (this._bashHitTimers[i] <= 0.0) this._bashHitRefs[i] = null;
                }
            }

            if (this.state === 'held' && this.carrier && !this.carrier.isDead) {
                const c = this.carrier;
                const side = this.attachedFlipper || 'left';
                const raisedNow = Boolean(c.isShieldRaised && !c.isWeaponActive && !this.isBroken);
                if (raisedNow && !this._wasRaised) {
                    this.onRaised(c);
                } else if (!raisedNow && this._wasRaised) {
                    this.onLowered();
                } else {
                    this.isRaised = raisedNow;
                }
                const bashingNow = Boolean(this.isBashing || (c.isShieldBashing && (c.shieldBashTimer || 0) > 0));
                if (bashingNow && this.parryTimer > 0) {
                    this.cancelParry();
                }
                if (this.parryTimer > 0) {
                    if (this.isRaised && !bashingNow) {
                        this.parryTimer = Math.max(0.0, this.parryTimer - safeDt);
                    } else {
                        this.parryTimer = 0.0;
                    }
                }

                this.syncScaleToWielder(c);
                const bodyAng = this._computeBodyAngleAtFlipper(c);
                const sideSign = (side === 'left') ? -1 : 1;

                // Always anchored to the carrying flipper; flipper itself pivots around holding the shield handle
                let flipX = c.x;
                let flipY = c.y;
                let sockX = c.x;
                let sockY = c.y;
                let flipAng = bodyAng + sideSign * (Math.PI * 0.50);
                if (typeof getWhaleFlipperWorldPos === 'function') {
                    const fp = getWhaleFlipperWorldPos(c, side, _flipperPosScratch);
                    flipX = fp.x;
                    flipY = fp.y;
                    sockX = Number.isFinite(fp.sockX) ? fp.sockX : c.x;
                    sockY = Number.isFinite(fp.sockY) ? fp.sockY : c.y;
                    if (Number.isFinite(fp.angle)) flipAng = fp.angle;
                } else {
                    const bfx = Math.cos(bodyAng), bfy = Math.sin(bodyAng);
                    flipX = c.x + (-bfy * sideSign) * 24;
                    flipY = c.y + (bfx * sideSign) * 24;
                }
                const restFaceAng = bodyAng + sideSign * (Math.PI * 0.50);

                // When raised/bashing, shield stays rigidly straight/perpendicular to the flipper arm (never pivots in wrist)
                const guardFaceAng = flipAng;

                // Smoothly blend orientation between lowered flank carry and raised flipper-locked pose
                const targetBlend = (raisedNow || bashingNow) ? 1.0 : 0.0;
                if (!this._hasPoseInit) {
                    this._guardBlend = targetBlend;
                    this._hasPoseInit = true;
                } else {
                    const blendRate = bashingNow ? 26.0 : (raisedNow ? 20.0 : 14.0);
                    this._guardBlend += (targetBlend - this._guardBlend) * (1.0 - Math.exp(-blendRate * safeDt));
                }
                const b = Math.max(0.0, Math.min(1.0, this._guardBlend));

                // Rigidly braced orientation in open water + weapon-parity compliant wrist slack on obstacle contact
                let angDiff = guardFaceAng - restFaceAng;
                while (angDiff > Math.PI) angDiff -= Math.PI * 2;
                while (angDiff < -Math.PI) angDiff += Math.PI * 2;
                let baseFaceAng = restFaceAng + angDiff * b;
                while (baseFaceAng > Math.PI) baseFaceAng -= Math.PI * 2;
                while (baseFaceAng < -Math.PI) baseFaceAng += Math.PI * 2;
                this._baseFaceAngle = baseFaceAng;

                const slackAng = this._stepWristSlackRecovery(safeDt);
                let nextFaceAng = baseFaceAng + slackAng;
                while (nextFaceAng > Math.PI) nextFaceAng -= Math.PI * 2;
                while (nextFaceAng < -Math.PI) nextFaceAng += Math.PI * 2;
                nextFaceAng = this._clampShieldRearArc(c, bodyAng, nextFaceAng);

                const flipReach = Math.sqrt((flipX - sockX) * (flipX - sockX) + (flipY - sockY) * (flipY - sockY));
                const handleReachRatio = (SHIELD_CONFIG && typeof SHIELD_CONFIG.handleReachRatio === 'number')
                    ? SHIELD_CONFIG.handleReachRatio
                    : 0.20;
                const handleExt = flipReach * handleReachRatio * b;

                this.gripX = flipX;
                this.gripY = flipY;
                this.handleExtension = handleExt;
                this.x = flipX + Math.cos(nextFaceAng) * handleExt;
                this.y = flipY + Math.sin(nextFaceAng) * handleExt;
                this.faceAngle = nextFaceAng;
                this.angle = nextFaceAng;
                this.angularVel = 0.0;

                this.vx = c.vx || 0;
                this.vy = c.vy || 0;
                this.elevation = 0.36;
                this.floorDepth = 0.0;
                this.outlineAlpha = 0.0;
                this.promptAlpha = 0.0;
                this._syncEndpointsFromPose();
                this.updateInk(safeDt);
                return;
            }

            if (this._wasRaised || this.isRaised) this.onLowered();
            if (this.isBashing) this.endBash();
            this.handleExtension = 0.0;
            super.update(safeDt);
            this.gripX = this.x;
            this.gripY = this.y;
            this.faceAngle = this.angle || 0;
            this._syncEndpointsFromPose();
        }
    }

    const ARMOR_CLUMP_CONFIG = {
        maxHp: 100,
        baseRadius: 24,
        mass: 1.4
    };

    class ArmorClumpItem extends GrabbableItem {
        constructor(x = 0, y = 0, armorHp = ARMOR_CLUMP_CONFIG.maxHp) {
            const clampedHp = Math.max(0, Math.min(ARMOR_CLUMP_CONFIG.maxHp,
                (typeof armorHp === 'number' && Number.isFinite(armorHp)) ? armorHp : ARMOR_CLUMP_CONFIG.maxHp));
            super(x, y, {
                category: 'armor_clump',
                isArmorClump: true,
                radius: ARMOR_CLUMP_CONFIG.baseRadius,
                baseMass: ARMOR_CLUMP_CONFIG.mass
            });
            this.armorHp = clampedHp;
            this.maxDurability = ARMOR_CLUMP_CONFIG.maxHp;
            this.durability = clampedHp;
            this.isBroken = (clampedHp <= 0);
            this._syncWearProfile();
            // Deterministic cluster of whale armor pieces for ground rendering
            const baseSeed = this.wearSeed || Math.random();
            this.clumpPieces = [
                { ox: -10, oy: -6, rot: -0.45 + (baseSeed - 0.5) * 0.3, w: 22, h: 11, kind: 'shoulder' },
                { ox: 10, oy: -5, rot: 0.52 + (baseSeed - 0.5) * 0.3, w: 20, h: 10, kind: 'plate' },
                { ox: 0, oy: 7, rot: 0.12 + (baseSeed - 0.5) * 0.25, w: 24, h: 12, kind: 'chest' },
                { ox: -13, oy: 7, rot: -1.1 + (baseSeed - 0.5) * 0.2, w: 14, h: 8, kind: 'flipper' },
                { ox: 13, oy: 6, rot: 1.05 + (baseSeed - 0.5) * 0.2, w: 14, h: 8, kind: 'flipper' }
            ];
        }

        applyDurabilityDamage(amount) {
            if (this.isBroken || !(amount > 0)) return false;
            this.durability = Math.max(0, this.durability - amount);
            this.armorHp = this.durability;
            this._syncWearProfile();
            if (this.durability <= 0) {
                this.isBroken = true;
                this._emitShatterSparks(12);
                this.isDead = true;
                if (typeof GameEvents !== 'undefined') {
                    GameEvents.emit('armor:clump_shattered', { item: this });
                }
                return true;
            }
            return false;
        }

        grab(whale) {
            if (!whale || whale.isDead || this.isDead || this.isBroken) return false;
            const equipHp = Math.max(0, Math.min(ARMOR_CLUMP_CONFIG.maxHp, this.armorHp !== undefined ? this.armorHp : this.durability));
            if (typeof whale.equipArmorClump === 'function') {
                whale.equipArmorClump(equipHp);
            } else {
                const maxHp = ARMOR_CLUMP_CONFIG.maxHp;
                const nodeLen = (whale.nodes && whale.nodes.length) ? whale.nodes.length : 0;
                if (!Array.isArray(whale.segmentArmor)) whale.segmentArmor = [];
                whale.segmentArmor.length = nodeLen;
                for (let i = 0; i < nodeLen; i++) {
                    whale.segmentArmor[i] = { hp: equipHp, maxHp, wearRatio: 1 - equipHp / maxHp, damageFlash: 0, seed: Math.random(), inkSlot: { active: false, holdTimer: 0, dissolveTimer: 0, variant: 0, seed: 0, angleOffset: 0, slideDir: 1, bleedSpawned: false, bleedEmittedCount: 0 } };
                }
                whale.flipperArmor = {
                    left: { hp: equipHp, maxHp, wearRatio: 1 - equipHp / maxHp, damageFlash: 0, seed: Math.random(), inkSlot: { active: false, holdTimer: 0, dissolveTimer: 0, variant: 0, seed: 0, angleOffset: 0, slideDir: -1, bleedSpawned: false, bleedEmittedCount: 0 } },
                    right: { hp: equipHp, maxHp, wearRatio: 1 - equipHp / maxHp, damageFlash: 0, seed: Math.random(), inkSlot: { active: false, holdTimer: 0, dissolveTimer: 0, variant: 0, seed: 0, angleOffset: 0, slideDir: 1, bleedSpawned: false, bleedEmittedCount: 0 } }
                };
                whale.hasArmor = equipHp > 0;
                whale.isArmored = equipHp > 0;
                whale.armor = equipHp;
            }
            if (typeof sfx !== 'undefined' && sfx && typeof sfx.playClashAt === 'function') {
                sfx.playClashAt(whale.x, whale.y);
            }
            this._emitShatterSparks(6);
            this.isApproached = false;
            this.isGrabCandidate = false;
            this.promptAlpha = 0;
            this.outlineAlpha = 0;
            this.isDead = true;
            if (typeof GameEvents !== 'undefined') {
                GameEvents.emit('armor:equipped', { whale, hp: equipHp, item: this });
            }
            return true;
        }

        update(dt) {
            const safeDt = (typeof dt === 'number' && dt > 0) ? Math.min(0.05, dt) : 0.016;
            super.update(safeDt);
        }
    }

    function spawnShield(x, y) { return spawnGrabbableItem('shield', x, y); }
    function spawnArmorClump(x, y, hp) {
        const list = _getItemsArray();
        const item = new ArmorClumpItem(x, y, hp);
        if (list) list.push(item);
        return item;
    }

    function spawnSword(x, y) { return spawnGrabbableItem('sword', x, y); }
    function spawnAxe(x, y) { return spawnGrabbableItem('axe', x, y); }
    function spawnMace(x, y) { return spawnGrabbableItem('mace', x, y); }
    function spawnFlail(x, y) { return spawnGrabbableItem('mace', x, y); }
    function spawnTrident(x, y) { return spawnGrabbableItem('trident', x, y); }
    function spawnJavelin(x, y) { return spawnGrabbableItem('javelin', x, y); }

    registerGrabbableItemType({
        id: 'sword',
        label: 'Sword',
        category: 'weapon',
        mass: WEAPON_ARCHETYPES.sword.mass,
        description: '75% whale length, +10% turn bonus, lethal unarmored impale',
        create: (x, y) => new SwordWeapon(x, y)
    });
    registerGrabbableItemType({
        id: 'axe',
        label: 'Axe',
        category: 'weapon',
        mass: WEAPON_ARCHETYPES.axe.mass,
        description: '66% whale length, top-heavy bash/slice, slight turn/mobility penalty',
        create: (x, y) => new AxeWeapon(x, y)
    });
    registerGrabbableItemType({
        id: 'mace',
        label: 'Mace / Flail',
        category: 'weapon',
        mass: WEAPON_ARCHETYPES.mace.mass,
        description: '70% chain length (7 links, in-house Matter.js physics), immense knockback & shield bypass',
        create: (x, y) => new MaceFlailWeapon(x, y)
    });
    registerGrabbableItemType({
        id: 'trident',
        label: 'Trident',
        category: 'trident',
        mass: WEAPON_ARCHETYPES.trident.mass,
        description: 'Throwable grabbable projectile; high-force throw may penetrate armor',
        create: (x, y) => new TridentWeapon(x, y)
    });
    registerGrabbableItemType({
        id: 'javelin',
        label: 'Javelin',
        category: 'javelin',
        mass: WEAPON_ARCHETYPES.javelin.mass,
        description: 'Throwable grabbable projectile; high-force throw may penetrate armor',
        create: (x, y) => new JavelinWeapon(x, y)
    });
    registerGrabbableItemType({
        id: 'shield',
        label: 'Shield',
        category: 'shield',
        mass: SHIELD_CONFIG.mass,
        description: '60% whale length, stamina-backed block, ink deflection, bash disarm & 120ms parry',
        create: (x, y) => new ShieldItem(x, y)
    });
    registerGrabbableItemType({
        id: 'armor_clump',
        label: 'Armor Clump',
        category: 'armor_clump',
        isArmorClump: true,
        scalesWithLevel: false,
        mass: ARMOR_CLUMP_CONFIG.mass,
        description: 'Equips 0-100 HP forged armor onto every body segment and both flippers',
        create: (x, y) => new ArmorClumpItem(x, y, ARMOR_CLUMP_CONFIG.maxHp)
    });

    // Shared zero-allocation progressive wear-and-tear renderer (scratches, dents, cracks)
    function _drawEquipmentWearGfx(targetG, cx, cy, dirX, dirY, normX, normY, halfLen, halfW, wearRatio, seed, dk) {
        if (!(wearRatio > 0.12)) return;
        const s = (typeof seed === 'number' && Number.isFinite(seed)) ? seed : 0.37;
        const len = Math.max(6, halfLen);
        const wid = Math.max(3, halfW);

        // Tier 1: Fine surface scratches (> 0.12 wear)
        const scAlpha = Math.min(0.85, 0.28 + (wearRatio - 0.12) * 0.85);
        const scCount = Math.min(5, Math.floor((wearRatio - 0.12) * 7) + 1);
        targetG.lineStyle(Math.max(0.85, Math.min(1.4, wid * 0.14)), _darkenHex(0x0f172a, dk), scAlpha);
        for (let i = 0; i < scCount; i++) {
            const p = Math.sin((s + i * 1.73) * 19.37);
            const q = Math.cos((s + i * 2.41) * 13.11);
            const sx = cx + dirX * (p * len * 0.65) + normX * (q * wid * 0.55);
            const sy = cy + dirY * (p * len * 0.65) + normY * (q * wid * 0.55);
            const scL = Math.max(3.5, wid * (0.55 + Math.abs(q) * 0.5));
            const slX = dirX * 0.65 + normX * (i % 2 === 0 ? 0.76 : -0.76);
            const slY = dirY * 0.65 + normY * (i % 2 === 0 ? 0.76 : -0.76);
            targetG.moveTo(sx - slX * scL * 0.5, sy - slY * scL * 0.5);
            targetG.lineTo(sx + slX * scL * 0.5, sy + slY * scL * 0.5);
        }

        // Tier 2: Concave impact dents (> 0.35 wear)
        if (wearRatio > 0.35) {
            const dentCount = Math.min(3, Math.floor((wearRatio - 0.35) * 5) + 1);
            const dentAlpha = Math.min(0.72, 0.32 + (wearRatio - 0.35) * 0.7);
            targetG.lineStyle(0);
            targetG.beginFill(_darkenHex(0x1e293b, dk), dentAlpha);
            for (let d = 0; d < dentCount; d++) {
                const dp = Math.cos((s + d * 3.17) * 11.43);
                const dq = Math.sin((s + d * 1.91) * 17.89);
                const dx = cx + dirX * (dp * len * 0.55) + normX * (dq * wid * 0.42);
                const dy = cy + dirY * (dp * len * 0.55) + normY * (dq * wid * 0.42);
                targetG.drawCircle(dx, dy, Math.max(1.8, Math.min(wid * 0.42, 4.2)));
            }
            targetG.endFill();
        }

        // Tier 3: Jagged structural fracture cracks (> 0.60 wear)
        if (wearRatio > 0.60) {
            const crackAlpha = Math.min(0.95, 0.62 + (wearRatio - 0.60) * 0.85);
            const crackW = (wearRatio > 0.82) ? 1.85 : 1.35;
            const cracks = (wearRatio > 0.82) ? 2 : 1;
            targetG.lineStyle(crackW, _darkenHex(0x020617, dk), crackAlpha);
            for (let c = 0; c < cracks; c++) {
                const cp = (c === 0) ? Math.sin(s * 23.1) * 0.35 : -Math.cos(s * 17.7) * 0.42;
                const kx = cx + dirX * (cp * len * 0.7);
                const ky = cy + dirY * (cp * len * 0.7);
                targetG.moveTo(kx - normX * wid * 0.85, ky - normY * wid * 0.85);
                targetG.lineTo(kx + dirX * (wid * 0.35) - normX * wid * 0.25, ky + dirY * (wid * 0.35) - normY * wid * 0.25);
                targetG.lineTo(kx - dirX * (wid * 0.25) + normX * wid * 0.30, ky - dirY * (wid * 0.25) + normY * wid * 0.30);
                targetG.lineTo(kx + normX * wid * 0.85, ky + normY * wid * 0.85);
            }
        }
    }

    // Shared zero-allocation squid ink decal renderer for weapons, shields & armor clumps
    function _drawEquipmentInkSplotchGfx(targetG, slot, ax, ay, fx, fy, nx, ny, radius, dk) {
        if (!slot || !slot.active) return;
        const dissolveP = (slot.holdTimer <= 0 && slot.dissolveTimer > 0)
            ? Math.max(0, Math.min(1.0, slot.dissolveTimer / _ITEM_INK_DISSOLVE_DURATION))
            : 0.0;
        const fadeAlpha = 1.0 - dissolveP * dissolveP * (3.0 - 2.0 * dissolveP);
        if (fadeAlpha <= 0.01) return;
        const slideEase = dissolveP * dissolveP;
        const slideSign = slot.slideDir || 1;
        const seed = slot.seed || 0;
        const rotAng = slot.angleOffset || 0;
        const cosR = Math.cos(rotAng), sinR = Math.sin(rotAng);
        const r = Math.max(5.0, radius);
        const baseScale = 0.88 + seed * 0.22;
        const mainShrink = 1.0 - 0.62 * Math.pow(dissolveP, 1.3);
        const satShrink = 1.0 - 0.86 * dissolveP;
        const baseAx = -fx * (r * 0.85 * slideEase) + nx * (slideSign * r * 0.55 * slideEase);
        const baseAy = -fy * (r * 0.85 * slideEase) + ny * (slideSign * r * 0.55 * slideEase);
        const spec = _ITEM_INK_VARIANTS[(slot.variant | 0) % _ITEM_INK_VARIANTS.length];

        targetG.lineStyle(0);
        targetG.beginFill(_darkenHex(0x2e1065, dk), 0.44 * fadeAlpha);
        for (let li = 0; li < spec.length; li++) {
            const lb = spec[li];
            const la = lb[0] * cosR - (lb[1] * slideSign) * sinR;
            const ll = lb[0] * sinR + (lb[1] * slideSign) * cosR;
            const stretch = lb[3] ? (1.0 + slideEase * 0.7) : 1.0;
            const shrink = lb[3] ? Math.max(0.05, satShrink) : mainShrink;
            const px = ax + baseAx * stretch + fx * (la * r * baseScale) + nx * (ll * r * baseScale);
            const py = ay + baseAy * stretch + fy * (la * r * baseScale) + ny * (ll * r * baseScale);
            targetG.drawCircle(px, py, Math.max(0.8, lb[2] * r * baseScale * shrink * 1.12));
        }
        targetG.endFill();

        targetG.beginFill(_darkenHex(0x060310, dk), 0.92 * fadeAlpha);
        for (let li = 0; li < spec.length; li++) {
            const lb = spec[li];
            const la = lb[0] * cosR - (lb[1] * slideSign) * sinR;
            const ll = lb[0] * sinR + (lb[1] * slideSign) * cosR;
            const stretch = lb[3] ? (1.0 + slideEase * 0.7) : 1.0;
            const shrink = lb[3] ? Math.max(0.05, satShrink) : mainShrink;
            const px = ax + baseAx * stretch + fx * (la * r * baseScale) + nx * (ll * r * baseScale);
            const py = ay + baseAy * stretch + fy * (la * r * baseScale) + ny * (ll * r * baseScale);
            targetG.drawCircle(px, py, Math.max(0.6, lb[2] * r * baseScale * shrink));
        }
        targetG.endFill();
    }

    function _renderArmorClumpPixi(targetG, item, ix, iy, elev, dk, renderScale, glowAlpha) {
        const pieces = item.clumpPieces;
        const wearRatio = (typeof item.getWearRatio === 'function') ? item.getWearRatio() : 0;
        const steelFill = _darkenHex(0x64748b, dk);
        const steelLight = _darkenHex(0x94a3b8, dk);
        const rimCol = _darkenHex(0x0f172a, dk);
        const rivetCol = _darkenHex(0xe2e8f0, dk);
        const baseRot = item.angle || 0;
        const cosB = Math.cos(baseRot), sinB = Math.sin(baseRot);

        if (pieces && pieces.length > 0) {
            if (glowAlpha > 0.02) {
                targetG.lineStyle(5.0, 0xffffff, glowAlpha);
                targetG.drawCircle(ix, iy, (item.radius || ARMOR_CLUMP_CONFIG.baseRadius) * renderScale + 2.5);
            }
            for (let i = 0; i < pieces.length; i++) {
                const p = pieces[i];
                const px = ix + (p.ox * cosB - p.oy * sinB) * renderScale;
                const py = iy + (p.ox * sinB + p.oy * cosB) * renderScale;
                const ang = baseRot + p.rot;
                const dx = Math.cos(ang), dy = Math.sin(ang);
                const nx = -dy, ny = dx;
                const hw = p.w * 0.5 * renderScale;
                const hh = p.h * 0.5 * renderScale;
                const poly = _acquirePoly();
                poly.push(
                    px - dx * hw + nx * (hh * 0.85), py - dy * hw + ny * (hh * 0.85),
                    px + dx * (hw * 0.92) + nx * (hh * 1.05), py + dy * (hw * 0.92) + ny * (hh * 1.05),
                    px + dx * hw - nx * (hh * 0.80), py + dy * hw - ny * (hh * 0.80),
                    px - dx * (hw * 0.88) - nx * (hh * 1.0), py - dy * (hw * 0.88) - ny * (hh * 1.0)
                );
                targetG.lineStyle(1.8, rimCol, 1.0);
                targetG.beginFill(i === 2 ? steelLight : steelFill, 1.0);
                targetG.drawPolygon(poly);
                targetG.endFill();

                // Center ridge highlight & corner rivets
                targetG.lineStyle(1.2, _darkenHex(0xcbd5e1, dk), 0.72);
                targetG.moveTo(px - dx * hw * 0.65, py - dy * hw * 0.65);
                targetG.lineTo(px + dx * hw * 0.65, py + dy * hw * 0.65);
                targetG.lineStyle(0);
                targetG.beginFill(rivetCol, 0.90);
                targetG.drawCircle(px - dx * hw * 0.55 - nx * hh * 0.45, py - dy * hw * 0.55 - ny * hh * 0.45, Math.max(1.0, 1.3 * renderScale));
                targetG.drawCircle(px + dx * hw * 0.55 + nx * hh * 0.45, py + dy * hw * 0.55 + ny * hh * 0.45, Math.max(1.0, 1.3 * renderScale));
                targetG.endFill();
            }
        }
        if (wearRatio > 0.12) {
            _drawEquipmentWearGfx(targetG, ix, iy, cosB, sinB, -sinB, cosB, (item.radius || 22) * renderScale, (item.radius || 22) * 0.75 * renderScale, wearRatio, item.wearSeed, dk);
        }
        if (item.inkSlot && item.inkSlot.active) {
            _drawEquipmentInkSplotchGfx(targetG, item.inkSlot, ix, iy, cosB, sinB, -sinB, cosB, (item.radius || 22) * 0.75 * renderScale, dk);
        }
        if (elev > 1e9) return;
    }

    function _renderShieldItemPixi(targetG, item, ix, iy, elev, dk, renderScale, glowAlpha) {
        const line = getShieldSegmentLine(item, _shieldLineScratch);
        const offX = -3.0 * elev;
        const offY = -7.0 * elev;
        const cx = ix;
        const cy = iy;
        const nx = line.normalX;
        const ny = line.normalY;
        const tx = line.dirX;
        const ty = line.dirY;
        const halfLen = Math.max(12, line.length * 0.5) * renderScale;
        const thick = Math.max(7, (item.thickness || SHIELD_CONFIG.baseThickness) * renderScale);
        const curveBulge = thick * 0.72;

        // Check yellow 1/3s parry flash (matches reverse-dash flash cadence & tint)
        const parryFlashing = Boolean(
            (item.parryGlowTimer || 0) > 0
            && (Math.floor(Date.now() / 333.33) % 2 === 0)
        );
        const bashGlowing = Boolean(item.isBashing);

        // Compute curved kite/tower shield outer polygon
        const backPts = 5;
        const poly = _acquirePoly();
        for (let i = 0; i <= backPts; i++) {
            const u = -1 + (2 * i) / backPts;
            const bow = (1 - u * u) * curveBulge;
            poly.push(
                cx + tx * (u * halfLen) + nx * (thick * 0.45 + bow),
                cy + ty * (u * halfLen) + ny * (thick * 0.45 + bow)
            );
        }
        for (let i = backPts; i >= 0; i--) {
            const u = -1 + (2 * i) / backPts;
            const bow = (1 - u * u) * (curveBulge * 0.55);
            poly.push(
                cx + tx * (u * halfLen * 0.90) - nx * (thick * 0.55 - bow),
                cy + ty * (u * halfLen * 0.90) - ny * (thick * 0.55 - bow)
            );
        }

        // Shield handle geometry: extends from flipper grip behind the shield to the curved back face
        const isHeld = Boolean(item.state === 'held' && item.carrier && !item.carrier.isDead);
        const rawHandleExt = isHeld ? Math.max(0, Number(item.handleExtension) || 0) : 0;
        const guardBlend = isHeld ? Math.max(0, Math.min(1, Number(item._guardBlend) || 0)) : 0;
        const baseHandleStub = Math.max(7.5, thick * 0.72) * renderScale;
        const handleLen = isHeld
            ? Math.max(rawHandleExt * renderScale, baseHandleStub * (1.0 - guardBlend * 0.25))
            : baseHandleStub;
        const shaftW = Math.max(3.6, thick * 0.34);
        const gripBarHalf = Math.max(5.5, thick * 0.56);
        const gripX = cx - nx * handleLen;
        const gripY = cy - ny * handleLen;
        const mountX = cx + nx * (thick * 0.08);
        const mountY = cy + ny * (thick * 0.08);
        const gBarX1 = gripX - tx * gripBarHalf;
        const gBarY1 = gripY - ty * gripBarHalf;
        const gBarX2 = gripX + tx * gripBarHalf;
        const gBarY2 = gripY + ty * gripBarHalf;

        // Ground proximity outline or active parry/bash highlight border (handle + shield)
        if (parryFlashing) {
            targetG.lineStyle(shaftW + 7.5, 0xfef08a, 0.92);
            targetG.moveTo(gripX, gripY);
            targetG.lineTo(mountX, mountY);
            targetG.moveTo(gBarX1, gBarY1);
            targetG.lineTo(gBarX2, gBarY2);
            targetG.lineStyle(thick * 0.75 + 7.5, 0xfef08a, 0.92);
            targetG.drawPolygon(poly);
        } else if (bashGlowing) {
            targetG.lineStyle(shaftW + 5.0, 0xfbbf24, 0.72);
            targetG.moveTo(gripX, gripY);
            targetG.lineTo(mountX, mountY);
            targetG.moveTo(gBarX1, gBarY1);
            targetG.lineTo(gBarX2, gBarY2);
            targetG.lineStyle(thick * 0.55 + 5.0, 0xfbbf24, 0.72);
            targetG.drawPolygon(poly);
        } else if (glowAlpha > 0.02) {
            targetG.lineStyle(shaftW + 4.5, 0xffffff, glowAlpha);
            targetG.moveTo(gripX, gripY);
            targetG.lineTo(mountX, mountY);
            targetG.moveTo(gBarX1, gBarY1);
            targetG.lineTo(gBarX2, gBarY2);
            targetG.lineStyle(thick * 0.45 + 4.5, 0xffffff, glowAlpha);
            targetG.drawPolygon(poly);
        }

        // Dark outer iron rim
        const rimCol = parryFlashing ? 0xfef08a : _darkenHex(0x0f172a, dk);
        const steelCol = parryFlashing ? 0xfde047 : _darkenHex(0x64748b, dk);
        const woodCol = parryFlashing ? 0xfef9c3 : _darkenHex(0x7c4a24, dk);
        const handleWoodCol = parryFlashing ? 0xfef9c3 : _darkenHex(0x5c371c, dk);
        const gripWrapCol = parryFlashing ? 0xfde047 : _darkenHex(0x334155, dk);
        const bossCol = parryFlashing ? 0xffffff : (bashGlowing ? 0xfbbf24 : _darkenHex(0xcbd5e1, dk));

        // Draw handle behind shield body (outline -> wood shaft -> iron collar -> leather T-grip)
        targetG.lineStyle(shaftW + 3.0, rimCol, 1.0);
        targetG.moveTo(gripX, gripY);
        targetG.lineTo(mountX, mountY);
        targetG.lineStyle(shaftW + 2.8, rimCol, 1.0);
        targetG.moveTo(gBarX1, gBarY1);
        targetG.lineTo(gBarX2, gBarY2);

        targetG.lineStyle(shaftW, handleWoodCol, 1.0);
        targetG.moveTo(gripX, gripY);
        targetG.lineTo(mountX, mountY);

        const collarDist = Math.min(handleLen * 0.42, thick * 0.30);
        const collarX = cx - nx * collarDist;
        const collarY = cy - ny * collarDist;
        targetG.lineStyle(shaftW + 1.4, steelCol, 1.0);
        targetG.moveTo(collarX - nx * 1.1, collarY - ny * 1.1);
        targetG.lineTo(collarX + nx * 1.1, collarY + ny * 1.1);

        targetG.lineStyle(Math.max(2.6, shaftW * 0.92), gripWrapCol, 1.0);
        targetG.moveTo(gBarX1, gBarY1);
        targetG.lineTo(gBarX2, gBarY2);

        targetG.lineStyle(2.4, rimCol, 1.0);
        targetG.beginFill(woodCol, 1.0);
        targetG.drawPolygon(poly);
        targetG.endFill();

        // Steel front plate bevel along the outer curved arc
        targetG.lineStyle(3.2 * Math.min(1.3, renderScale), steelCol, 0.95);
        for (let i = 0; i <= backPts; i++) {
            const u = -1 + (2 * i) / backPts;
            const bow = (1 - u * u) * curveBulge;
            const px = cx + tx * (u * halfLen * 0.96) + nx * (thick * 0.36 + bow * 0.92);
            const py = cy + ty * (u * halfLen * 0.96) + ny * (thick * 0.36 + bow * 0.92);
            if (i === 0) targetG.moveTo(px, py);
            else targetG.lineTo(px, py);
        }

        // Reinforced center boss + cross rivet strap
        const bossX = cx + nx * (thick * 0.25 + curveBulge * 0.55);
        const bossY = cy + ny * (thick * 0.25 + curveBulge * 0.55);
        targetG.lineStyle(1.5, _darkenHex(0x0f172a, dk), 0.95);
        targetG.beginFill(bossCol, 1.0);
        targetG.drawCircle(bossX, bossY, Math.max(4.0, thick * 0.48));
        targetG.endFill();

        // Progressive wear-and-tear (scratches, dents, cracks) reflecting remaining integrity
        const shdWear = (typeof item.getWearRatio === 'function') ? item.getWearRatio() : 0;
        if (shdWear > 0.12) {
            _drawEquipmentWearGfx(targetG, cx + nx * (thick * 0.25), cy + ny * (thick * 0.25), tx, ty, nx, ny, halfLen * 0.85, thick * 0.65, shdWear, item.wearSeed, dk);
        }
        // Squid ink decal on shield face
        if (item.inkSlot && item.inkSlot.active) {
            _drawEquipmentInkSplotchGfx(targetG, item.inkSlot, cx + nx * (thick * 0.28 + curveBulge * 0.35), cy + ny * (thick * 0.28 + curveBulge * 0.35), tx, ty, nx, ny, Math.max(9, thick * 1.15), dk);
        }

        // Suppress unused-var lint for offX/offY
        if (offX > 1e9 && offY > 1e9) return;
    }

    function _renderWeaponItemPixi(targetG, item, ix, iy, elev, dk, renderScale, glowAlpha) {
        const line = getWeaponSegmentLine(item, _weaponLineScratch);
        const offX = -3.0 * elev;
        const offY = -7.0 * elev;
        const rx = (item.isFlail ? line.rootX : line.rootX) + offX;
        const ry = (item.isFlail ? line.rootY : line.rootY) + offY;
        const tx = line.tipX + offX;
        const ty = line.tipY + offY;
        const ux = line.dirX;
        const uy = line.dirY;
        const nx = -uy;
        const ny = ux;
        const len = Math.max(12, line.length);
        const sc = renderScale * (item.levelScale || 1.0);

        if (item.isFlail && item.chain && item.chain.nodes && item.chain.nodes.length >= 2) {
            if (glowAlpha > 0.02) {
                _drawInterlockingChainOutline(targetG, item.chain.nodes, 0, 0xffffff, glowAlpha, 2.2);
                targetG.lineStyle(0);
                targetG.beginFill(0xffffff, glowAlpha);
                targetG.drawCircle(tx, ty, (item.radius || 13.5) * renderScale + 3.0);
                targetG.endFill();
            }
            // Handle grip
            targetG.lineStyle(7.5 * Math.min(1.3, sc), _darkenHex(0x090d16, dk), 1.0);
            targetG.moveTo(rx - ux * 10, ry - uy * 10);
            targetG.lineTo(rx + ux * 8, ry + uy * 8);
            targetG.lineStyle(4.2 * Math.min(1.3, sc), _darkenHex(0x5c4033, dk), 1.0);
            targetG.moveTo(rx - ux * 10, ry - uy * 10);
            targetG.lineTo(rx + ux * 8, ry + uy * 8);
            // In-house Matter.js chain
            _drawInterlockingChain(targetG, item.chain.nodes, 0);
            // Spiked mace ball head
            const hr = (item.radius || 13.5) * renderScale;
            targetG.lineStyle(1.6, _darkenHex(0x090d16, dk), 1.0);
            targetG.beginFill(_darkenHex(0x475569, dk), 1.0);
            for (let s = 0; s < 6; s++) {
                const sa = item.chain.headBody.angle + (s * Math.PI * 2) / 6;
                const sdx = Math.cos(sa), sdy = Math.sin(sa);
                const p = _acquirePoly();
                p.push(
                    tx - sdy * 3.0, ty + sdx * 3.0,
                    tx + sdx * (hr + 6.5 * renderScale), ty + sdy * (hr + 6.5 * renderScale),
                    tx + sdy * 3.0, ty - sdx * 3.0
                );
                targetG.drawPolygon(p);
            }
            targetG.drawCircle(tx, ty, hr);
            targetG.endFill();
            targetG.lineStyle(0);
            targetG.beginFill(_darkenHex(0x94a3b8, dk), 0.72);
            targetG.drawCircle(tx - hr * 0.28, ty - hr * 0.28, hr * 0.36);
            targetG.endFill();
            const flailWear = (typeof item.getWearRatio === 'function') ? item.getWearRatio() : 0;
            if (flailWear > 0.12) {
                _drawEquipmentWearGfx(targetG, tx, ty, ux, uy, nx, ny, hr * 0.75, hr * 0.75, flailWear, item.wearSeed, dk);
            }
            if (item.inkSlot && item.inkSlot.active) {
                _drawEquipmentInkSplotchGfx(targetG, item.inkSlot, tx, ty, ux, uy, nx, ny, hr * 0.95, dk);
            }
            return;
        }

        if (item.isSword) {
            const bw = 5.4 * Math.min(1.4, sc);
            const guardPosX = rx + ux * (len * 0.16);
            const guardPosY = ry + uy * (len * 0.16);
            if (glowAlpha > 0.02) {
                targetG.lineStyle(bw * 2.6 + 4.5, 0xffffff, glowAlpha);
                targetG.moveTo(rx, ry);
                targetG.lineTo(tx, ty);
            }
            // Grip
            targetG.lineStyle(bw * 1.15, _darkenHex(0x090d16, dk), 1.0);
            targetG.moveTo(rx, ry);
            targetG.lineTo(guardPosX, guardPosY);
            targetG.lineStyle(bw * 0.65, _darkenHex(0x78350f, dk), 1.0);
            targetG.moveTo(rx, ry);
            targetG.lineTo(guardPosX, guardPosY);
            // Tapered blade polygon
            targetG.lineStyle(1.4, _darkenHex(0x0f172a, dk), 1.0);
            targetG.beginFill(_darkenHex(0xcbd5e1, dk), 1.0);
            const bp = _acquirePoly();
            bp.push(
                guardPosX + nx * bw, guardPosY + ny * bw,
                rx + ux * (len * 0.84) + nx * (bw * 0.72), ry + uy * (len * 0.84) + ny * (bw * 0.72),
                tx, ty,
                rx + ux * (len * 0.84) - nx * (bw * 0.72), ry + uy * (len * 0.84) - ny * (bw * 0.72),
                guardPosX - nx * bw, guardPosY - ny * bw
            );
            targetG.drawPolygon(bp);
            targetG.endFill();
            // Crossguard
            targetG.lineStyle(4.2, _darkenHex(0x0f172a, dk), 1.0);
            targetG.moveTo(guardPosX - nx * (bw * 2.2), guardPosY - ny * (bw * 2.2));
            targetG.lineTo(guardPosX + nx * (bw * 2.2), guardPosY + ny * (bw * 2.2));
            targetG.lineStyle(2.2, _darkenHex(0xf59e0b, dk), 1.0);
            targetG.moveTo(guardPosX - nx * (bw * 2.0), guardPosY - ny * (bw * 2.0));
            targetG.lineTo(guardPosX + nx * (bw * 2.0), guardPosY + ny * (bw * 2.0));
            const swordWear = (typeof item.getWearRatio === 'function') ? item.getWearRatio() : 0;
            if (swordWear > 0.12) {
                _drawEquipmentWearGfx(targetG, rx + ux * (len * 0.54), ry + uy * (len * 0.54), ux, uy, nx, ny, len * 0.34, bw * 0.9, swordWear, item.wearSeed, dk);
            }
            if (item.inkSlot && item.inkSlot.active) {
                _drawEquipmentInkSplotchGfx(targetG, item.inkSlot, rx + ux * (len * 0.56), ry + uy * (len * 0.56), ux, uy, nx, ny, Math.max(7.5, bw * 1.45), dk);
            }
            return;
        }

        if (item.isAxe) {
            const hw = 4.2 * Math.min(1.4, sc);
            const headBaseX = rx + ux * (len * 0.78);
            const headBaseY = ry + uy * (len * 0.78);
            if (glowAlpha > 0.02) {
                targetG.lineStyle(hw * 3.0 + 4.5, 0xffffff, glowAlpha);
                targetG.moveTo(rx, ry);
                targetG.lineTo(tx, ty);
            }
            // Haft
            targetG.lineStyle(hw * 1.45, _darkenHex(0x0f172a, dk), 1.0);
            targetG.moveTo(rx, ry);
            targetG.lineTo(tx, ty);
            targetG.lineStyle(hw * 0.90, _darkenHex(0x713f12, dk), 1.0);
            targetG.moveTo(rx, ry);
            targetG.lineTo(tx, ty);
            // Broad top-heavy double-edged axe head
            const bladeW = 18.8 * Math.min(1.4, sc);
            const bladeH = 15.2 * Math.min(1.4, sc);
            targetG.lineStyle(1.4, _darkenHex(0x0f172a, dk), 1.0);
            targetG.beginFill(_darkenHex(0x94a3b8, dk), 1.0);
            const ap = _acquirePoly();
            ap.push(
                headBaseX - ux * (bladeH * 0.2), headBaseY - uy * (bladeH * 0.2),
                headBaseX + ux * (bladeH * 0.95) + nx * bladeW, headBaseY + uy * (bladeH * 0.95) + ny * bladeW,
                headBaseX + ux * (bladeH * 1.35) + nx * (bladeW * 0.65), headBaseY + uy * (bladeH * 1.35) + ny * (bladeW * 0.65),
                headBaseX + ux * (bladeH * 0.65), headBaseY + uy * (bladeH * 0.65),
                headBaseX + ux * (bladeH * 1.35) - nx * (bladeW * 0.65), headBaseY + uy * (bladeH * 1.35) - ny * (bladeW * 0.65),
                headBaseX + ux * (bladeH * 0.95) - nx * bladeW, headBaseY + uy * (bladeH * 0.95) - ny * bladeW
            );
            targetG.drawPolygon(ap);
            targetG.endFill();
            const axeWear = (typeof item.getWearRatio === 'function') ? item.getWearRatio() : 0;
            if (axeWear > 0.12) {
                _drawEquipmentWearGfx(targetG, headBaseX + ux * (bladeH * 0.65), headBaseY + uy * (bladeH * 0.65), ux, uy, nx, ny, bladeH * 0.75, bladeW * 0.78, axeWear, item.wearSeed, dk);
            }
            if (item.inkSlot && item.inkSlot.active) {
                _drawEquipmentInkSplotchGfx(targetG, item.inkSlot, headBaseX + ux * (bladeH * 0.65), headBaseY + uy * (bladeH * 0.65), ux, uy, nx, ny, Math.max(9.0, bladeW * 0.68), dk);
            }
            return;
        }

        // Trident / Javelin shaft & head
        const sw = 3.2 * Math.min(1.3, sc);
        const startX = rx;
        const startY = ry;
        if (glowAlpha > 0.02) {
            targetG.lineStyle(sw * 2.8 + 4.0, 0xffffff, glowAlpha);
            targetG.moveTo(startX, startY);
            targetG.lineTo(tx, ty);
        }
        targetG.lineStyle(sw * 1.7, _darkenHex(0x0f172a, dk), 1.0);
        targetG.moveTo(startX, startY);
        targetG.lineTo(tx, ty);
        targetG.lineStyle(sw * 0.95, _darkenHex(item.isTrident ? 0x0e7490 : 0x78350f, dk), 1.0);
        targetG.moveTo(startX, startY);
        targetG.lineTo(tx, ty);

        targetG.lineStyle(1.2, _darkenHex(0x0f172a, dk), 1.0);
        targetG.beginFill(_darkenHex(item.isTrident ? 0x67e8f9 : 0xe2e8f0, dk), 1.0);
        const hLen = 13.0 * Math.min(1.35, sc);
        const tp = _acquirePoly();
        tp.push(
            tx - ux * hLen + nx * 4.5, ty - uy * hLen + ny * 4.5,
            tx + ux * 3.0, ty + uy * 3.0,
            tx - ux * hLen - nx * 4.5, ty - uy * hLen - ny * 4.5
        );
        targetG.drawPolygon(tp);
        targetG.endFill();

        if (item.isTrident) {
            const forkX = tx - ux * hLen;
            const forkY = ty - uy * hLen;
            const spread = 8.5 * Math.min(1.35, sc);
            targetG.lineStyle(2.6, _darkenHex(0x67e8f9, dk), 1.0);
            targetG.moveTo(forkX + nx * spread, forkY + ny * spread);
            targetG.lineTo(tx + nx * spread, ty + ny * spread);
            targetG.moveTo(forkX - nx * spread, forkY - ny * spread);
            targetG.lineTo(tx - nx * spread, ty - ny * spread);
            targetG.moveTo(forkX - nx * spread, forkY - ny * spread);
            targetG.lineTo(forkX + nx * spread, forkY + ny * spread);
        }
        const projWear = (typeof item.getWearRatio === 'function') ? item.getWearRatio() : 0;
        if (projWear > 0.12) {
            _drawEquipmentWearGfx(targetG, rx + ux * (len * 0.62), ry + uy * (len * 0.62), ux, uy, nx, ny, len * 0.30, Math.max(4.0, sw * 1.4), projWear, item.wearSeed, dk);
        }
        if (item.inkSlot && item.inkSlot.active) {
            _drawEquipmentInkSplotchGfx(targetG, item.inkSlot, tx - ux * (hLen * 0.65), ty - uy * (hLen * 0.65), ux, uy, nx, ny, Math.max(7.0, hLen * 0.62), dk);
        }
    }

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
        _globalItemTime += safeDt;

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

    // ========================================================================
    // High-Craft Vector Art Rendering (matches naval mine + concept art sketch)
    // ========================================================================
    function _offWhiteGlowHex(t) {
        const s = 0.5 + 0.5 * Math.sin(t * 2.2);
        const r = Math.round(244 + s * 9);
        const g = Math.round(243 + (0.5 + 0.5 * Math.sin(t * 2.7 + 0.8)) * 9);
        const b = Math.round(234 + (0.5 + 0.5 * Math.sin(t * 3.1 + 1.9)) * 11);
        return (r << 16) | (g << 8) | b;
    }

    function _iridescentIdleHex(t) {
        const s = 0.5 + 0.5 * Math.sin(t * 1.45);
        const r = Math.round(112 + s * 108);
        const g = Math.round(205 + (0.5 + 0.5 * Math.sin(t * 1.9 + 1.4)) * 42);
        const b = Math.round(225 + (0.5 + 0.5 * Math.sin(t * 2.3 + 2.8)) * 30);
        return (r << 16) | (g << 8) | b;
    }

    function _drawInterlockingChainOutline(g, nodes, bobY, colorHex, alpha, padPx) {
        const count = nodes.length;
        const pad = padPx || 2.6;
        g.lineStyle(0);
        g.beginFill(colorHex, alpha);
        for (let i = 0; i < count - 1; i++) {
            const l1 = nodes[i];
            const l2 = nodes[i + 1];
            const lift1 = bobY * Math.max(0, 1.0 - i / (count - 1));
            const lift2 = bobY * Math.max(0, 1.0 - (i + 1) / (count - 1));
            const x1 = l1.x, y1 = l1.y + lift1;
            const x2 = l2.x, y2 = l2.y + lift2;
            const midX = (x1 + x2) * 0.5;
            const midY = (y1 + y2) * 0.5;
            const dx = x2 - x1;
            const dy = y2 - y1;
            const segLen = Math.sqrt(dx * dx + dy * dy) || 0.001;
            const ux = dx / segLen;
            const uy = dy / segLen;
            const nx = -uy;
            const ny = ux;
            const hLOut = (i % 2 === 0) ? Math.max(2.0, segLen * 0.36) : Math.max(2.6, segLen * 0.48);
            const rOut = ((i % 2 === 0) ? 2.9 : 1.75) + pad;
            const outer = _acquirePoly();
            _fillCapsulePoly(midX, midY, ux, uy, nx, ny, hLOut, rOut, outer);
            g.drawPolygon(outer);
        }
        const last = nodes[count - 1];
        g.drawCircle(last.x, last.y, 4.1 + pad);
        g.endFill();
    }

    function _drawInterlockingChain(g, nodes, bobY) {
        const count = nodes.length;
        for (let i = 0; i < count - 1; i++) {
            const l1 = nodes[i];
            const l2 = nodes[i + 1];
            const lift1 = bobY * Math.max(0, 1.0 - i / (count - 1));
            const lift2 = bobY * Math.max(0, 1.0 - (i + 1) / (count - 1));
            const x1 = l1.x, y1 = l1.y + lift1;
            const x2 = l2.x, y2 = l2.y + lift2;
            const midX = (x1 + x2) * 0.5;
            const midY = (y1 + y2) * 0.5;
            const dx = x2 - x1;
            const dy = y2 - y1;
            const segLen = Math.sqrt(dx * dx + dy * dy) || 0.001;
            const ux = dx / segLen;
            const uy = dy / segLen;
            const nx = -uy;
            const ny = ux;

            if (i % 2 === 0) {
                // Face-on forged steel oval link (matching js/naval/mine_render.js)
                const hLOut = Math.max(2.0, segLen * 0.36);
                const rOut = 2.9;
                const outer = _acquirePoly();
                _fillCapsulePoly(midX, midY, ux, uy, nx, ny, hLOut, rOut, outer);
                g.lineStyle(1.3, 0x090d16, 1.0);
                g.beginFill(0x475569, 1.0);
                g.drawPolygon(outer);
                g.endFill();

                const hLIn = Math.max(1.2, segLen * 0.21);
                const rIn = 1.3;
                const inner = _acquirePoly();
                _fillCapsulePoly(midX, midY, ux, uy, nx, ny, hLIn, rIn, inner);
                g.lineStyle(0.9, 0x090d16, 0.95);
                g.beginFill(0x0b1220, 1.0);
                g.drawPolygon(inner);
                g.endFill();

                g.lineStyle(0.9, 0xcbd5e1, 0.85);
                g.moveTo(midX - ux * hLOut + nx * 2.1, midY - uy * hLOut + ny * 2.1);
                g.lineTo(midX + ux * hLOut + nx * 2.1, midY + uy * hLOut + ny * 2.1);
            } else {
                // Edge-on interlocking cylindrical link bar
                const hL = Math.max(2.6, segLen * 0.48);
                const rBar = 1.75;
                const bar = _acquirePoly();
                _fillCapsulePoly(midX, midY, ux, uy, nx, ny, hL, rBar, bar);
                g.lineStyle(1.2, 0x090d16, 1.0);
                g.beginFill(0x64748b, 1.0);
                g.drawPolygon(bar);
                g.endFill();

                g.lineStyle(1.0, 0xe2e8f0, 0.90);
                g.moveTo(midX - ux * (hL * 0.72), midY - uy * (hL * 0.72));
                g.lineTo(midX + ux * (hL * 0.72), midY + uy * (hL * 0.72));
            }
        }
        // Terminal hollow anchor shackle ring (distinctive silhouette from sketch)
        const last = nodes[count - 1];
        g.lineStyle(1.5, 0x090d16, 1.0);
        g.beginFill(0x64748b, 1.0);
        g.drawCircle(last.x, last.y, 4.1);
        g.endFill();
        g.lineStyle(1.1, 0x090d16, 0.95);
        g.beginFill(0x0b1220, 0.92);
        g.drawCircle(last.x, last.y, 2.0);
        g.endFill();
        g.lineStyle(0.9, 0xe2e8f0, 0.85);
        g.drawCircle(last.x - 0.7, last.y - 0.9, 2.9);
        g.lineStyle(0);
    }

    function _drawDiegeticPromptGraphic(g, x, y, isGamepad, alpha, flipperSide) {
        if (alpha <= 0.02) return;
        const isRight = (flipperSide === 'right');
        const px = x + 44;
        const py = y - 16;

        // Subtle soft dark drop shadow behind icon for instant ocean-water readability
        g.lineStyle(0);
        if (isGamepad) {
            g.beginFill(0x020617, alpha * 0.32);
            g.drawRoundedRect(px - 12, py - 11, 28, 26, 8);
            g.endFill();

            // Molded LT/RT trigger bumper silhouette (mirrored horizontally for left vs right)
            const s = isRight ? 1 : -1;
            const trig = _acquirePoly();
            trig.push(
                px - 11 * s, py - 9,
                px + 8 * s,  py - 13,
                px + 14 * s, py - 3,
                px + 12 * s, py + 11,
                px - 9 * s,  py + 12,
                px - 14 * s, py + 2
            );
            g.lineStyle(1.9, 0x090d16, alpha);
            g.beginFill(0xf1f5f9, alpha * 0.96);
            g.drawPolygon(trig);
            g.endFill();

            // Top shoulder amber accent bar
            const lip = _acquirePoly();
            lip.push(
                px - 10 * s, py - 8,
                px + 7 * s,  py - 12,
                px + 11 * s, py - 4,
                px - 9 * s,  py - 1
            );
            g.lineStyle(0);
            g.beginFill(0xfacc15, alpha * 0.94);
            g.drawPolygon(lip);
            g.endFill();

            // Inner bevel shading line
            g.lineStyle(1.2, 0x64748b, alpha * 0.85);
            g.moveTo(px - 9 * s, py - 1);
            g.lineTo(px + 11 * s, py - 4);

            // Clean crisp "LT" / "RT" vector glyphs (zero PIXI.Text)
            g.lineStyle(1.8, 0x090d16, alpha);
            if (isRight) {
                // R
                g.moveTo(px - 6.5, py + 8); g.lineTo(px - 6.5, py + 0.5);
                g.lineTo(px - 2.0, py + 0.5); g.lineTo(px - 1.2, py + 2.2);
                g.lineTo(px - 2.0, py + 4.0); g.lineTo(px - 6.5, py + 4.0);
                g.moveTo(px - 3.6, py + 4.0); g.lineTo(px - 1.0, py + 8);
            } else {
                // L
                g.moveTo(px - 6.2, py + 0.5); g.lineTo(px - 6.2, py + 8);
                g.lineTo(px - 1.4, py + 8);
            }
            // T
            g.moveTo(px + 1.5, py + 0.5); g.lineTo(px + 8.5, py + 0.5);
            g.moveTo(px + 5.0, py + 0.5); g.lineTo(px + 5.0, py + 8);
        } else {
            g.beginFill(0x020617, alpha * 0.32);
            g.drawRoundedRect(px - 9, py - 13, 22, 30, 9);
            g.endFill();

            // Crisp top-down curved mouse cord tail
            g.lineStyle(1.6, 0x090d16, alpha * 0.88);
            g.moveTo(px, py + 14);
            g.lineTo(px + 2.5, py + 18);
            g.lineTo(px + 0.5, py + 22);
            g.lineTo(px + 3.0, py + 25);

            // Clean rounded mouse shell
            g.lineStyle(1.9, 0x090d16, alpha);
            g.beginFill(0xf8fafc, alpha * 0.96);
            g.drawRoundedRect(px - 10.5, py - 14.5, 21, 29, 9);
            g.endFill();

            // Lower grip soft shadow tint
            const palm = _acquirePoly();
            palm.push(
                px - 9.5, py + 1,
                px + 9.5, py + 1,
                px + 9.5, py + 7,
                px + 5.5, py + 13.5,
                px - 5.5, py + 13.5,
                px - 9.5, py + 7
            );
            g.lineStyle(0);
            g.beginFill(0xe2e8f0, alpha * 0.72);
            g.drawPolygon(palm);
            g.endFill();

            // Highlighted golden Left (LMB) or Right (RMB) Mouse Button quadrant
            const btnPoly = _acquirePoly();
            if (isRight) {
                btnPoly.push(
                    px + 0.5, py - 1.5,
                    px + 0.5, py - 13.5,
                    px + 5.5, py - 13.2,
                    px + 9.5, py - 7.5,
                    px + 9.5, py - 1.5
                );
            } else {
                btnPoly.push(
                    px - 9.5, py - 1.5,
                    px - 9.5, py - 7.5,
                    px - 5.5, py - 13.2,
                    px - 0.5, py - 13.5,
                    px - 0.5, py - 1.5
                );
            }
            g.beginFill(0xfacc15, alpha * 0.96);
            g.drawPolygon(btnPoly);
            g.endFill();

            // Dividing seams + scroll wheel pill
            g.lineStyle(1.5, 0x090d16, alpha);
            g.moveTo(px, py - 14.2); g.lineTo(px, py - 1.2);
            g.moveTo(px - 10.2, py - 1.2); g.lineTo(px + 10.2, py - 1.2);
            g.beginFill(0x334155, alpha);
            g.drawRoundedRect(px - 1.5, py - 10.5, 3.0, 5.8, 1.4);
            g.endFill();

            // Tiny crisp "LMB" / "RMB" badge glyph strip at bottom of mouse body
            g.lineStyle(1.4, 0x090d16, alpha * 0.92);
            if (isRight) {
                // R
                g.moveTo(px - 6.8, py + 9.2); g.lineTo(px - 6.8, py + 3.8); g.lineTo(px - 4.4, py + 3.8);
                g.lineTo(px - 3.8, py + 5.0); g.lineTo(px - 4.4, py + 6.4); g.lineTo(px - 6.8, py + 6.4);
                g.moveTo(px - 5.1, py + 6.4); g.lineTo(px - 3.7, py + 9.2);
            } else {
                // L
                g.moveTo(px - 6.8, py + 3.8); g.lineTo(px - 6.8, py + 9.2); g.lineTo(px - 4.0, py + 9.2);
            }
            // M
            g.moveTo(px - 2.4, py + 9.2); g.lineTo(px - 2.4, py + 3.8); g.lineTo(px - 0.4, py + 6.8);
            g.lineTo(px + 1.6, py + 3.8); g.lineTo(px + 1.6, py + 9.2);
            // B
            g.moveTo(px + 3.3, py + 9.2); g.lineTo(px + 3.3, py + 3.8); g.lineTo(px + 5.8, py + 3.8);
            g.lineTo(px + 6.5, py + 5.0); g.lineTo(px + 5.8, py + 6.3); g.lineTo(px + 3.3, py + 6.3);
            g.moveTo(px + 5.8, py + 6.3); g.lineTo(px + 6.6, py + 7.7); g.lineTo(px + 5.8, py + 9.2); g.lineTo(px + 3.3, py + 9.2);
        }
        g.lineStyle(0);
    }

    function renderPixiGrabbableItemShadows(g, camera, width, height) {
        if (!g) return;
        const list = _getItemsArray();
        if (!list || list.length === 0) {
            if (g._hasVectorContent && typeof g.clear === 'function') {
                g.clear();
                g._hasVectorContent = false;
            }
            return;
        }
        if (typeof g.clear === 'function') {
            g.clear();
        }
        g._hasVectorContent = true;
        const camX = (camera && camera.x !== undefined) ? camera.x : 0;
        const camY = (camera && camera.y !== undefined) ? camera.y : 0;
        const pad = 140;
        const vL = camX - pad, vR = camX + (width || 1920) + pad;
        const vT = camY - pad, vB = camY + (height || 1080) + pad;
        const gOpacity = (typeof globalShadowOpacity !== 'undefined' ? globalShadowOpacity : 0.45);

        g.lineStyle(0);
        for (let i = 0; i < list.length; i++) {
            const item = list[i];
            if (!item || item.isDead) continue;
            if (item.x < vL || item.x > vR || item.y < vT || item.y > vB) continue;
            // Exact dodgeball seabed contact shadow geometry & opacity curve
            const elev = (typeof item.getShadowElevation === 'function') ? item.getShadowElevation() : (item.elevation || 0);
            const depthVis = _readGrabbableFloorDepthVisuals(item);
            const r = item.radius || MINI_MINE_BASE_RADIUS;
            const shadOffX = 1.0 + 32.0 * elev;
            const shadOffY = 3.5 + 44.0 * elev;
            const radX = r * (1.02 + 0.38 * elev);
            const radY = r * (0.62 + 0.32 * elev);
            const shAlpha = Math.max(0.12, Math.min(0.58, 0.46 * (1.0 - 0.45 * elev) * (1.0 + 0.08 * depthVis.groundProgress) * (gOpacity / 0.45)));

            if (item.isShield) {
                const line = getShieldSegmentLine(item, _shieldLineScratch);
                const hLen = (item.state === 'held') ? Math.max(0, Number(item.handleExtension) || 0) : 0;
                if (hLen > 1.0) {
                    g.lineStyle(Math.max(4, (item.thickness || 12) * 0.48), 0x0f172a, shAlpha * 0.72);
                    g.moveTo(item.x - line.normalX * hLen + shadOffX, item.y - line.normalY * hLen + shadOffY);
                    g.lineTo(item.x + shadOffX, item.y + shadOffY);
                }
                g.lineStyle(Math.max(8, (item.thickness || 12) * 1.15), 0x0f172a, shAlpha * 0.85);
                g.moveTo(line.rootX + shadOffX, line.rootY + shadOffY);
                g.lineTo(line.tipX + shadOffX, line.tipY + shadOffY);
                g.lineStyle(0);
                continue;
            }

            if (item.isWeapon || item.isTrident || item.isJavelin) {
                const line = getWeaponSegmentLine(item, _weaponLineScratch);
                const srx = line.rootX + shadOffX;
                const sry = line.rootY + shadOffY;
                const stx = line.tipX + shadOffX;
                const sty = line.tipY + shadOffY;
                g.lineStyle(Math.max(4.5, r * 0.85), 0x0f172a, shAlpha * 0.85);
                g.moveTo(srx, sry);
                g.lineTo(stx, sty);
                g.lineStyle(0);
                g.beginFill(0x0f172a, shAlpha);
                if (item.isFlail) {
                    g.drawCircle(stx, sty, r * 0.95);
                } else if (item.isAxe) {
                    const hx = srx + line.dirX * (line.length * 0.82);
                    const hy = sry + line.dirY * (line.length * 0.82);
                    g.drawCircle(hx, hy, Math.max(12, r * 1.45));
                }
                g.endFill();
                continue;
            }

            g.beginFill(0x0f172a, shAlpha);
            if (typeof g.drawEllipse === 'function') {
                g.drawEllipse(item.x + shadOffX, item.y + shadOffY, radX, radY);
            } else {
                g.drawCircle(item.x + shadOffX, item.y + shadOffY, radX * 0.85);
            }
            if (item.prongs) {
                for (let p = 0; p < item.prongs.length; p++) {
                    const pr = item.prongs[p];
                    if (pr.isFace) continue;
                    const ang = item.angle + pr.angle;
                    const pLen = pr.baseLen * (1.0 - pr.recess * 0.65);
                    g.drawCircle(item.x + shadOffX + Math.cos(ang) * (r + pLen * 0.82), item.y + shadOffY + Math.sin(ang) * (r + pLen * 0.62), 2.8);
                }
            }
            g.endFill();
        }
    }

    function renderPixiGrabbableItems(g, camera, width, height, floorGOpt) {
        if (!g) return;
        const list = _getItemsArray();
        const floorG = floorGOpt || null;
        if (!list || list.length === 0) {
            if (g._hasVectorContent && typeof g.clear === 'function') {
                g.clear();
                g._hasVectorContent = false;
            }
            if (floorG) {
                if (floorG._hasVectorContent && typeof floorG.clear === 'function') {
                    floorG.clear();
                    floorG._hasVectorContent = false;
                }
                if (floorG.filters !== null && floorG.filters !== undefined) {
                    floorG.filters = null;
                    floorG.filterArea = null;
                }
                floorG.visible = false;
            }
            return;
        }
        if (typeof g.clear === 'function') {
            g.clear();
        }
        g._hasVectorContent = true;
        if (floorG) {
            if (typeof floorG.clear === 'function') floorG.clear();
            floorG._hasVectorContent = false;
        }
        _polyCursor = 0;

        const viewW = width || 1920;
        const viewH = height || 1080;
        const camX = (camera && camera.x !== undefined) ? camera.x : 0;
        const camY = (camera && camera.y !== undefined) ? camera.y : 0;
        const pad = 180;
        const vL = camX - pad, vR = camX + viewW + pad;
        const vT = camY - pad, vB = camY + viewH + pad;
        const inp = (typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null;
        const isGamepad = Boolean(inp && inp.activeDevice === 'gamepad');
        const groundDepth = (typeof FLOOR_DEPTH_GROUND !== 'undefined') ? FLOOR_DEPTH_GROUND : 40;
        const DepthFilterCls = (typeof FloorDepthFilter === 'function')
            ? FloorDepthFilter
            : ((typeof globalThis !== 'undefined' && typeof globalThis.FloorDepthFilter === 'function') ? globalThis.FloorDepthFilter : null);
        const nowSec = (typeof performance !== 'undefined' && performance.now ? performance.now() * 0.001 : Date.now() * 0.001);
        const warpStrengthCfg = (typeof waterWarpStrength !== 'undefined') ? waterWarpStrength : 0.50;
        const warpSpeedCfg = (typeof waterWarpSpeed !== 'undefined') ? waterWarpSpeed : 1.0;
        const warpFreqCfg = (typeof waterWarpFrequency !== 'undefined') ? waterWarpFrequency : 1.0;
        const viewScale = _hasViewTransform ? _viewScale : 1.0;
        const viewX = _hasViewTransform ? _viewX : -camX;
        const viewY = _hasViewTransform ? _viewY : -camY;

        let fMinX = Infinity, fMinY = Infinity, fMaxX = -Infinity, fMaxY = -Infinity;
        let hasFloorItem = false;

        for (let i = 0; i < list.length; i++) {
            const item = list[i];
            if (!item || item.isDead) continue;
            if (item.x < vL || item.x > vR || item.y < vT || item.y > vB) continue;

            const depthVis = _readGrabbableFloorDepthVisuals(item);
            const elev = (typeof item.getShadowElevation === 'function' && item.isCarried())
                ? item.getShadowElevation()
                : ((typeof item.getElevation === 'function') ? item.getElevation() : (item.elevation || 0));
            const useFloorLayer = Boolean(floorG && !item.isCarried() && depthVis.floorDepth >= groundDepth * 0.35);
            const targetG = useFloorLayer ? floorG : g;
            const shaderHandlesDarken = Boolean(useFloorLayer && DepthFilterCls && typeof DepthFilterCls.getSharedBucket === 'function');
            const dk = shaderHandlesDarken ? 1.0 : depthVis.darken;

            const renderScale = 1.0 + 0.14 * elev;
            const bobY = 0;
            const ix = item.x - 3.0 * elev;
            const iy = item.y - 7.0 * elev;
            const r = (item.radius || MINI_MINE_BASE_RADIUS) * renderScale;
            const glowAlpha = Math.max(0, Math.min(1, item.outlineAlpha || 0));

            const isWep = Boolean(item.isWeapon || item.isTrident || item.isJavelin);
            const isShd = Boolean(item.isShield);
            if (useFloorLayer) {
                floorG._hasVectorContent = true;
                hasFloorItem = true;
                let wx1 = ix - (r + 22);
                let wy1 = iy - (r + 22);
                let wx2 = ix + (r + 22);
                let wy2 = iy + (r + 22);
                if (isWep || isShd) {
                    const wLine = isShd ? getShieldSegmentLine(item, _shieldLineScratch) : getWeaponSegmentLine(item, _weaponLineScratch);
                    const offX = -3.0 * elev;
                    const offY = -7.0 * elev;
                    const wPad = Math.max(r + 24, isShd ? 36 : (item.isAxe ? 38 : (item.isFlail ? r + 28 : 26)));
                    const lx1 = (wLine.rootX < wLine.tipX ? wLine.rootX : wLine.tipX) + offX - wPad;
                    const ly1 = (wLine.rootY < wLine.tipY ? wLine.rootY : wLine.tipY) + offY - wPad;
                    const lx2 = (wLine.rootX > wLine.tipX ? wLine.rootX : wLine.tipX) + offX + wPad;
                    const ly2 = (wLine.rootY > wLine.tipY ? wLine.rootY : wLine.tipY) + offY + wPad;
                    if (lx1 < wx1) wx1 = lx1;
                    if (ly1 < wy1) wy1 = ly1;
                    if (lx2 > wx2) wx2 = lx2;
                    if (ly2 > wy2) wy2 = ly2;
                }
                const sx1 = wx1 * viewScale + viewX;
                const sy1 = wy1 * viewScale + viewY;
                const sx2 = wx2 * viewScale + viewX;
                const sy2 = wy2 * viewScale + viewY;
                if (sx1 < fMinX) fMinX = sx1;
                if (sy1 < fMinY) fMinY = sy1;
                if (sx2 > fMaxX) fMaxX = sx2;
                if (sy2 > fMaxY) fMaxY = sy2;
            }

            if (isShd) {
                const shdGlowAlpha = (item.state === 'idle_world') ? glowAlpha : 0.0;
                _renderShieldItemPixi(targetG, item, ix, iy, elev, dk, renderScale, shdGlowAlpha);
                if (typeof targetG.lineStyle === 'function') targetG.lineStyle(0);
                if (item.state === 'idle_world' && item.promptAlpha > 0.02) {
                    _drawDiegeticPromptGraphic(g, ix, iy, isGamepad, item.promptAlpha, item.promptFlipperSide);
                }
                continue;
            }

            if (isWep) {
                _renderWeaponItemPixi(targetG, item, ix, iy, elev, dk, renderScale, glowAlpha);
                if (typeof targetG.lineStyle === 'function') targetG.lineStyle(0);
                if (item.promptAlpha > 0.02) {
                    _drawDiegeticPromptGraphic(g, ix, iy, isGamepad, item.promptAlpha, item.promptFlipperSide);
                }
                continue;
            }

            if (item.isArmorClump) {
                _renderArmorClumpPixi(targetG, item, ix, iy, elev, dk, renderScale, glowAlpha);
                if (typeof targetG.lineStyle === 'function') targetG.lineStyle(0);
                if (item.promptAlpha > 0.02) {
                    _drawDiegeticPromptGraphic(g, ix, iy, isGamepad, item.promptAlpha, item.promptFlipperSide);
                }
                continue;
            }

            // 1. Basic crisp white whole-silhouette outline when close (no glow, no halos, no motes)
            if (glowAlpha > 0.02) {
                const outlineCol = 0xffffff;
                if (item.chain && item.chain.nodes && item.chain.nodes.length >= 2) {
                    _drawInterlockingChainOutline(targetG, item.chain.nodes, bobY, outlineCol, glowAlpha, 2.4);
                }
                targetG.lineStyle(0);
                targetG.beginFill(outlineCol, glowAlpha);
                if (item.prongs) {
                    for (let pIdx = 0; pIdx < item.prongs.length; pIdx++) {
                        const pr = item.prongs[pIdx];
                        if (pr.isFace) continue;
                        const pAng = item.angle + pr.angle;
                        const curLen = pr.baseLen * renderScale * (1.0 - pr.recess * 0.65);
                        const cA = Math.cos(pAng), sA = Math.sin(pAng);
                        const nX = -sA, nY = cA;
                        const bx = ix + cA * (r - 2.5), by = iy + sA * (r - 2.5);
                        const tx = ix + cA * (r + curLen), ty = iy + sA * (r + curLen);
                        const gPoly = _acquirePoly();
                        gPoly.push(
                            bx + nX * 5.4, by + nY * 5.4,
                            tx + nX * 4.4, ty + nY * 4.4,
                            tx - nX * 4.4, ty - nY * 4.4,
                            bx - nX * 5.4, by - nY * 5.4
                        );
                        targetG.drawPolygon(gPoly);
                        targetG.drawCircle(bx + cA * 1.4, by + sA * 1.4, 5.8);
                        targetG.drawCircle(tx, ty, 4.8);
                    }
                }
                targetG.drawCircle(ix, iy, r + 2.8);
                targetG.endFill();
            }

            // 2b. Dodgeball-parity Motion Blur Afterimages & Curved Trail FX (fast throws + high-charge holds)
            if (item.state === 'projectile') {
                const spd = Math.sqrt((item.vx || 0) * (item.vx || 0) + (item.vy || 0) * (item.vy || 0));
                if (spd >= 420) {
                    const dirX = item.vx / spd;
                    const dirY = item.vy / spd;
                    const blurMulti = Math.min(1.45, Math.max(0.45, (spd - 750) / 1050));
                    for (let gi = 3; gi >= 0; gi--) {
                        const gScale = _ITEM_AFTERIMAGE_SCALES[gi];
                        const gx = ix - dirX * _ITEM_AFTERIMAGE_DISTS[gi] * blurMulti;
                        const gy = iy - dirY * _ITEM_AFTERIMAGE_DISTS[gi] * blurMulti;
                        const ga = _ITEM_AFTERIMAGE_ALPHAS[gi];
                        targetG.lineStyle(1.4, _darkenHex(0x090d16, dk), ga * 0.72);
                        targetG.beginFill(_darkenHex(0x6f7b89, dk), ga);
                        targetG.drawCircle(gx, gy, r * gScale);
                        targetG.endFill();
                    }
                }
            }
            if (item._trailActive && item._trailAge) {
                const head = item._trailHead || 0;
                const ages = item._trailAge;
                const xs = item._trailX;
                const ys = item._trailY;
                const offX = -3.0 * elev;
                const offY = -7.0 * elev;
                for (let k = _ITEM_HELD_TRAIL_SLOTS - 1; k >= 0; k--) {
                    const idx = (head - k + _ITEM_HELD_TRAIL_SLOTS) & 15;
                    const age = ages[idx];
                    if (age >= _ITEM_HELD_TRAIL_MAX_LIFE) continue;
                    const hx = xs[idx];
                    const hy = ys[idx];
                    if (Math.abs(hx - item.x) < 1.5 && Math.abs(hy - item.y) < 1.5) continue;
                    const life = 1.0 - age / _ITEM_HELD_TRAIL_MAX_LIFE;
                    const gScale = 0.56 + 0.42 * life;
                    targetG.lineStyle(1.2, _darkenHex(0x090d16, dk), 0.28 * life * life);
                    targetG.beginFill(_darkenHex(0x6f7b89, dk), 0.36 * life * life);
                    targetG.drawCircle(hx + offX, hy + offY, r * gScale);
                    targetG.endFill();
                }
            }

            // 3. Interlocking forged steel short chain (reusing naval/mine_render.js link style!)
            if (item.chain && item.chain.nodes && item.chain.nodes.length >= 2) {
                _drawInterlockingChain(targetG, item.chain.nodes, bobY);
            }

            // 4. Perimeter Contact Prongs (normal forged steel look even when armed/recessed!)
            if (item.prongs) {
                for (let pIdx = 0; pIdx < item.prongs.length; pIdx++) {
                    const pr = item.prongs[pIdx];
                    if (pr.isFace) continue;
                    const pAng = item.angle + pr.angle;
                    const curLen = pr.baseLen * renderScale * (1.0 - pr.recess * 0.65);
                    const cA = Math.cos(pAng), sA = Math.sin(pAng);
                    const nX = -sA, nY = cA;
                    const bx = ix + cA * (r - 2.5), by = iy + sA * (r - 2.5);
                    const tx = ix + cA * (r + curLen), ty = iy + sA * (r + curLen);

                    // Tapered steel shaft
                    const shaft = _acquirePoly();
                    shaft.push(
                        bx + nX * 3.4, by + nY * 3.4,
                        tx + nX * 2.4, ty + nY * 2.4,
                        tx - nX * 2.4, ty - nY * 2.4,
                        bx - nX * 3.4, by - nY * 3.4
                    );
                    targetG.lineStyle(1.6, _darkenHex(0x090d16, dk), 1.0);
                    targetG.beginFill(_darkenHex(0x5c6878, dk), 1.0);
                    targetG.drawPolygon(shaft);
                    targetG.endFill();

                    // Metallic specular streak down leading side of horn (faded on seabed just like dodgeball!)
                    targetG.lineStyle(1.0, _darkenHex(0xcbd5e1, dk), 0.80 * (1.0 - 0.55 * depthVis.depthRatio));
                    targetG.moveTo(bx + nX * 1.1, by + nY * 1.1);
                    targetG.lineTo(tx + nX * 0.8, ty + nY * 0.8);

                    // Flared collar ring seated on mine hull
                    targetG.lineStyle(1.3, _darkenHex(0x090d16, dk), 1.0);
                    targetG.beginFill(_darkenHex(0x475569, dk), 1.0);
                    targetG.drawCircle(bx + cA * 1.4, by + sA * 1.4, 3.8);
                    targetG.endFill();

                    // Armored rounded tip cap
                    targetG.lineStyle(1.3, _darkenHex(0x090d16, dk), 1.0);
                    targetG.beginFill(_darkenHex(0x7c8a9b, dk), 1.0);
                    targetG.drawCircle(tx, ty, 2.75);
                    targetG.endFill();
                }
            }

            // 5. Spherical Machined Steel Casing (always keeps normal steel look even when armed!)
            targetG.lineStyle(2.1, _darkenHex(0x090d16, dk), 1.0);
            targetG.beginFill(_darkenHex(0x6f7b89, dk), 1.0);
            targetG.drawCircle(ix, iy, r);
            targetG.endFill();

            // Lower-right volumetric shadow crescent (classic Tusks cel-shaded steel volume)
            targetG.lineStyle(0);
            targetG.beginFill(_darkenHex(0x45505e, dk), 0.72);
            targetG.drawCircle(ix + r * 0.16, iy + r * 0.18, r * 0.78);
            targetG.endFill();
            // Re-stamp upper-left lit dome over shadow offset for clean sharp terminator arc
            targetG.beginFill(_darkenHex(0x7f8c9b, dk), 0.94);
            targetG.drawCircle(ix - r * 0.09, iy - r * 0.10, r * 0.74);
            targetG.endFill();

            // Subtle riveted naval seam ring (echoes the game's big naval mine!)
            targetG.lineStyle(1.1, _darkenHex(0x334155, dk), 0.55);
            targetG.drawCircle(ix, iy, r * 0.68);
            targetG.lineStyle(0);
            targetG.beginFill(_darkenHex(0xcbd5e1, dk), 0.65 * (1.0 - 0.40 * depthVis.depthRatio));
            for (let rv = 0; rv < 6; rv++) {
                const rAng = item.angle + (rv / 6) * Math.PI * 2;
                targetG.drawCircle(ix + Math.cos(rAng) * (r * 0.68), iy + Math.sin(rAng) * (r * 0.68), 1.05);
            }
            targetG.endFill();

            // Crisp curved specular steel glint on top-left (fades by 65% on seabed matching dodgeballs!)
            targetG.beginFill(_darkenHex(0xe2e8f0, dk), 0.36 * (1.0 - 0.65 * depthVis.depthRatio));
            targetG.drawEllipse(ix - r * 0.30, iy - r * 0.32, r * 0.34, r * 0.20);
            targetG.endFill();

            // Subtle concave crater dents (matching the concept sketch!)
            const dentAng1 = item.angle - 1.95;
            const d1x = ix + Math.cos(dentAng1) * (r * 0.36);
            const d1y = iy + Math.sin(dentAng1) * (r * 0.36);
            targetG.lineStyle(1.0, _darkenHex(0x090d16, dk), 0.55);
            targetG.beginFill(_darkenHex(0x4b5563, dk), 0.65);
            targetG.drawCircle(d1x, d1y, 3.1);
            targetG.endFill();
            targetG.lineStyle(0);
            targetG.beginFill(_darkenHex(0xb6c2cf, dk), 0.38 * (1.0 - 0.55 * depthVis.depthRatio));
            targetG.drawCircle(d1x + 0.9, d1y + 0.9, 1.3);
            targetG.endFill();

            // 6. Foreshortened 3D Face Perspective Prongs (normal steel look even when armed/recessed!)
            if (item.prongs) {
                for (let pIdx = 0; pIdx < item.prongs.length; pIdx++) {
                    const pr = item.prongs[pIdx];
                    if (!pr.isFace) continue;
                    const pAng = item.angle + pr.angle;
                    const recScale = 1.0 - pr.recess * 0.55;
                    const cA = Math.cos(pAng), sA = Math.sin(pAng);
                    const baseR = r * 0.42;
                    const tipOffset = 3.2 * renderScale * recScale;
                    const bx = ix + cA * baseR, by = iy + sA * baseR;
                    const tx = bx + cA * tipOffset, ty = by + sA * tipOffset;

                    // Recessed dark socket ring
                    targetG.lineStyle(1.1, _darkenHex(0x090d16, dk), 0.95);
                    targetG.beginFill(_darkenHex(0x334155, dk), 1.0);
                    targetG.drawCircle(bx, by, 3.7);
                    targetG.endFill();

                    // Angled mini cylinder body
                    targetG.lineStyle(4.2, _darkenHex(0x090d16, dk), 1.0);
                    targetG.moveTo(bx, by); targetG.lineTo(tx, ty);
                    targetG.lineStyle(2.4, _darkenHex(0x5c6878, dk), 1.0);
                    targetG.moveTo(bx, by); targetG.lineTo(tx, ty);

                    // Rounded tip cap facing viewer
                    targetG.lineStyle(1.2, _darkenHex(0x090d16, dk), 1.0);
                    targetG.beginFill(_darkenHex(0x94a3b8, dk), 1.0);
                    targetG.drawCircle(tx, ty, 2.35 * recScale);
                    targetG.endFill();
                }
            }

            // 6b. Squid Ink Splotch & 1s Slide-Off Dissolve Animation (identical to whales!)
            if (item.inkSlot && item.inkSlot.active) {
                const slot = item.inkSlot;
                const dissolveP = (slot.holdTimer <= 0 && slot.dissolveTimer > 0)
                    ? Math.max(0, Math.min(1.0, slot.dissolveTimer / _ITEM_INK_DISSOLVE_DURATION))
                    : 0.0;
                const slideEase = dissolveP * dissolveP;
                const fadeAlpha = 1.0 - dissolveP * dissolveP * (3.0 - 2.0 * dissolveP);
                if (fadeAlpha > 0.01) {
                    const fx = Math.cos(item.angle || 0), fy = Math.sin(item.angle || 0);
                    const nx = -fy, ny = fx;
                    const slideSign = slot.slideDir || 1;
                    const seed = slot.seed || 0;
                    const rotAng = slot.angleOffset || 0;
                    const cosR = Math.cos(rotAng), sinR = Math.sin(rotAng);
                    const baseScale = 0.90 + seed * 0.22;
                    const mainShrink = 1.0 - 0.62 * Math.pow(dissolveP, 1.3);
                    const satShrink = 1.0 - 0.86 * dissolveP;
                    const baseAx = -fx * (r * 1.15 * slideEase) + nx * (slideSign * r * 0.68 * slideEase)
                        + fx * ((seed - 0.5) * r * 0.24);
                    const baseAy = -fy * (r * 1.15 * slideEase) + ny * (slideSign * r * 0.68 * slideEase)
                        + fy * ((seed - 0.5) * r * 0.24);
                    const spec = _ITEM_INK_VARIANTS[(slot.variant | 0) % _ITEM_INK_VARIANTS.length];

                    targetG.lineStyle(0);
                    targetG.beginFill(_darkenHex(0x2e1065, dk), 0.42 * fadeAlpha);
                    for (let li = 0; li < spec.length; li++) {
                        const lb = spec[li];
                        const la = lb[0] * cosR - (lb[1] * slideSign) * sinR;
                        const ll = lb[0] * sinR + (lb[1] * slideSign) * cosR;
                        const stretch = lb[3] ? (1.0 + slideEase * 0.7) : 1.0;
                        const shrink = lb[3] ? Math.max(0.05, satShrink) : mainShrink;
                        const px = ix + baseAx * stretch + fx * (la * r * baseScale) + nx * (ll * r * baseScale);
                        const py = iy + baseAy * stretch + fy * (la * r * baseScale) + ny * (ll * r * baseScale);
                        targetG.drawCircle(px, py, Math.max(0.8, lb[2] * r * baseScale * shrink * 1.12));
                    }
                    targetG.endFill();

                    targetG.beginFill(_darkenHex(0x060310, dk), 0.92 * fadeAlpha);
                    for (let li = 0; li < spec.length; li++) {
                        const lb = spec[li];
                        const la = lb[0] * cosR - (lb[1] * slideSign) * sinR;
                        const ll = lb[0] * sinR + (lb[1] * slideSign) * cosR;
                        const stretch = lb[3] ? (1.0 + slideEase * 0.7) : 1.0;
                        const shrink = lb[3] ? Math.max(0.05, satShrink) : mainShrink;
                        const px = ix + baseAx * stretch + fx * (la * r * baseScale) + nx * (ll * r * baseScale);
                        const py = iy + baseAy * stretch + fy * (la * r * baseScale) + ny * (ll * r * baseScale);
                        targetG.drawCircle(px, py, Math.max(0.6, lb[2] * r * baseScale * shrink));
                    }
                    targetG.endFill();

                    if (dissolveP > 0.04 && dissolveP < 0.94) {
                        const trailAlpha = fadeAlpha * 0.65 * Math.sin(dissolveP * Math.PI);
                        targetG.beginFill(_darkenHex(0x090514, dk), trailAlpha);
                        targetG.drawCircle(ix + baseAx * 0.45 - fx * (r * 0.35), iy + baseAy * 0.45 - fy * (r * 0.35), Math.max(1.0, r * 0.22 * (1.0 - dissolveP)));
                        targetG.drawCircle(ix + baseAx * 0.20 + nx * (slideSign * r * 0.22), iy + baseAy * 0.20 + ny * (slideSign * r * 0.22), Math.max(0.8, r * 0.15 * (1.0 - dissolveP)));
                        targetG.endFill();
                    }
                }
            }

            // 7. Crisp diegetic LMB/LT (left flipper) or RMB/RT (right flipper) prompt next to active grab candidate
            if (item.promptAlpha > 0.02) {
                _drawDiegeticPromptGraphic(g, ix, iy, isGamepad, item.promptAlpha, item.promptFlipperSide);
            }
        }
        g.lineStyle(0);
        if (floorG) {
            floorG.lineStyle(0);
            floorG.visible = hasFloorItem;
            if (hasFloorItem && DepthFilterCls && typeof DepthFilterCls.getSharedBucket === 'function' && typeof PIXI !== 'undefined' && PIXI.Rectangle) {
                const depthBucket = DepthFilterCls.getSharedBucket(groundDepth, nowSec, warpStrengthCfg, warpSpeedCfg, warpFreqCfg, viewW, viewH);
                if (depthBucket && depthBucket.filterArray) {
                    const rx = Math.max(0, Math.floor(fMinX));
                    const ry = Math.max(0, Math.floor(fMinY));
                    const rr = Math.min(viewW, Math.ceil(fMaxX));
                    const rb = Math.min(viewH, Math.ceil(fMaxY));
                    const rw = Math.max(16, rr - rx);
                    const rh = Math.max(16, rb - ry);
                    if (!_floorBoundsRect) _floorBoundsRect = new PIXI.Rectangle(rx, ry, rw, rh);
                    else {
                        _floorBoundsRect.x = rx;
                        _floorBoundsRect.y = ry;
                        _floorBoundsRect.width = rw;
                        _floorBoundsRect.height = rh;
                    }
                    floorG.filterArea = _floorBoundsRect;
                    floorG.filters = depthBucket.filterArray;
                } else if (floorG.filters !== null) {
                    floorG.filters = null;
                    floorG.filterArea = null;
                }
            } else if (floorG.filters !== null && floorG.filters !== undefined) {
                floorG.filters = null;
                floorG.filterArea = null;
            }
        }
    }

    return {
        GRABBABLE_ITEM_TYPES,
        GRABBABLE_CATEGORIES,
        isGrabbableCategory,
        isWeaponCategory,
        isShieldCategory,
        isArmorClumpCategory,
        isGrabbableGroundObject,
        getEquipmentScaleForLevel,
        getEquipmentCombatMassFavor,
        getFreeFlipperSide,
        getClosestFreeFlipperForItem,
        registerGrabbableItemType,
        getGrabbableItemTypes,
        GrabbableItem,
        MiniMine,
        spawnGrabbableItem,
        spawnMiniMine,
        getWhaleFlipperWorldPos,
        getGrabRangeForWhale,
        getApproachRangeForWhale,
        setGrabbableViewTransform,
        getGrabbableItemCursorCollisionConfig,
        castGrabbableItemAimRay,
        selectGrabbableCandidate,
        tryPlayerGrabActiveItem,
        updateGrabbableItems,
        renderPixiGrabbableItemShadows,
        renderPixiGrabbableItems,
        MINI_MINE_FUSE_SEC,
        MINI_MINE_POWER_SCALE,
        MINI_MINE_YELLOW_SPEED_THRESHOLD,
        GRAB_RANGE_TUSK_MULTIPLIER,
        ITEM_MAX_CHARGE,
        ITEM_CHARGE_SPEED_MULT,
        DEFAULT_WHALE_BODY_LENGTH,
        WEAPON_ARCHETYPES,
        getWhaleBodyLength,
        MatterFlailChain,
        WeaponItem,
        SwordWeapon,
        AxeWeapon,
        MaceFlailWeapon,
        TridentWeapon,
        JavelinWeapon,
        spawnSword,
        spawnAxe,
        spawnMace,
        spawnFlail,
        spawnTrident,
        spawnJavelin,
        getWeaponSegmentLine,
        SHIELD_CONFIG,
        ShieldItem,
        spawnShield,
        getShieldSegmentLine,
        ARMOR_CLUMP_CONFIG,
        ArmorClumpItem,
        spawnArmorClump
    };
}));
