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
        root.selectGrabbableCandidate = m.selectGrabbableCandidate;
        root.tryPlayerGrabActiveItem = m.tryPlayerGrabActiveItem;
        root.updateGrabbableItems = m.updateGrabbableItems;
        root.renderPixiGrabbableItemShadows = m.renderPixiGrabbableItemShadows;
        root.renderPixiGrabbableItems = m.renderPixiGrabbableItems;
        root.activeGrabCandidate = null;
        root.MINI_MINE_FUSE_SEC = m.MINI_MINE_FUSE_SEC;
        root.MINI_MINE_POWER_SCALE = m.MINI_MINE_POWER_SCALE;
        root.GRAB_RANGE_TUSK_MULTIPLIER = m.GRAB_RANGE_TUSK_MULTIPLIER;
        root.ITEM_MAX_CHARGE = m.ITEM_MAX_CHARGE;
        root.ITEM_CHARGE_SPEED_MULT = m.ITEM_CHARGE_SPEED_MULT;
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const GRAB_RANGE_TUSK_MULTIPLIER = 1.4;
    const APPROACH_RANGE_TUSK_MULTIPLIER = 2.6;
    const MINI_MINE_FUSE_SEC = 0.7;
    const MINI_MINE_POWER_SCALE = 0.7;
    const MINI_MINE_BASE_RADIUS = 16.0;
    const ITEM_STOP_SPEED = 28.0;
    const ITEM_MAX_CHARGE = 0.80;
    const ITEM_CHARGE_SPEED_MULT = 1.10;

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
                const len = Math.hypot(tl.tipX - tl.baseX, tl.tipY - tl.baseY);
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
        const finLen = baseWidth * 0.90 * sizeMulti;
        const curAngle = sideSign < 0
            ? (whale.finAngleLeft !== undefined ? whale.finAngleLeft : 1.57)
            : (whale.finAngleRight !== undefined ? whale.finAngleRight : 1.57);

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
            const bodyDist = Math.hypot(bodyDx, bodyDy);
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
            const aimLen = Math.hypot(aimX, aimY) || 1;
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
     * Selects the active grabbable candidate within `1.4` tusk lengths of `whale`.
     * - Mouse (`kbm`): requires cursor within item vicinity; ties broken by closest to cursor.
     * - Controller (`gamepad`): favors eligible item closest to controller aim direction / cursor.
     */
    function selectGrabbableCandidate(whale, itemsList, inpOverride) {
        if (!whale || whale.isDead || whale.heldItem || whale.heldDodgeball) return null;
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
            if (!item || item.isDead || item.state !== 'idle_world') continue;

            const dx = item.x - whale.x;
            const dy = item.y - whale.y;
            const itemR = item.radius || MINI_MINE_BASE_RADIUS;
            const effRange = maxCenterDist + itemR;
            if (dx > effRange || dx < -effRange || dy > effRange || dy < -effRange) continue;
            const distToWhale = Math.hypot(dx, dy);
            if (distToWhale > effRange) continue;

            if (isGamepad) {
                const hasStick = inp && Number.isFinite(inp.aimX) && (inp.aimMag || 0) > 0.05;
                const aimX = hasStick ? inp.aimX : Math.cos(whale.angle || 0);
                const aimY = hasStick ? inp.aimY : Math.sin(whale.angle || 0);
                const aimLen = Math.hypot(aimX, aimY) || 1;
                const dLen = distToWhale || 1;
                const alignDot = (dx * (aimX / aimLen) + dy * (aimY / aimLen)) / dLen;
                const aimDist = cur.valid ? Math.hypot(item.x - cur.x, item.y - cur.y) : distToWhale;
                const score = aimDist * 0.65 + (1.0 - alignDot) * 120.0;
                if (score < bestScore) {
                    bestScore = score;
                    bestItem = item;
                }
            } else {
                if (!cur.valid) continue;
                const cursorDist = Math.hypot(item.x - cur.x, item.y - cur.y);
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
                const len = Math.hypot(dx, dy) || 1;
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
                        const d = Math.hypot(ddx, ddy) || 0.0001;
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
                            const d = Math.hypot(dx, dy);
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
                            const d = Math.hypot(dx, dy);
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
            this.radius = opts.radius || MINI_MINE_BASE_RADIUS;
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

            // Zero-allocation dodgeball-parity motion-blur & trail ring buffer
            this._trailX = new Float32Array(_ITEM_HELD_TRAIL_SLOTS);
            this._trailY = new Float32Array(_ITEM_HELD_TRAIL_SLOTS);
            this._trailAge = new Float32Array(_ITEM_HELD_TRAIL_SLOTS);
            this._trailAge.fill(99.0);
            this._trailHead = 0;
            this._trailEmitAccum = 0.0;
            this._trailActive = false;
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
            const spd = Math.hypot(this.vx || 0, this.vy || 0);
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
                const spd = Math.hypot(this.vx || 0, this.vy || 0);
                if (spd < 15) return 0.0;
                const norm = Math.max(0, Math.min(1.0, (spd - 15) / 1200));
                return norm * norm * (3.0 - 2.0 * norm);
            }
            return 0.0;
        }
        getShadowElevation() {
            if (this.isCarried() || this.state === 'projectile') return this.getElevation();
            const spd = Math.hypot(this.vx || 0, this.vy || 0);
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
            return Math.hypot(this.vx || 0, this.vy || 0) <= threshold;
        }
        isFastMoving() {
            if (this.isCarried()) return false;
            const spd = Math.hypot(this.vx || 0, this.vy || 0);
            return (this.state === 'projectile' && spd >= 240) || spd >= 420;
        }

        _sampleNoise(t) {
            return Math.sin(t * 1.13 + this.phaseOffset) * 0.55 + Math.sin(t * 2.41 + this.seed) * 0.45;
        }

        grab(whale) {
            if (!whale || whale.isDead || this.isDead || this.state !== 'idle_world') return false;
            if (whale.heldItem || whale.heldDodgeball) return false;

            const leftPos = getWhaleFlipperWorldPos(whale, 'left', _leftFlipperScratch);
            const rightPos = getWhaleFlipperWorldPos(whale, 'right', _rightFlipperScratch);
            const dLeft = Math.hypot(this.x - leftPos.x, this.y - leftPos.y);
            const dRight = Math.hypot(this.x - rightPos.x, this.y - rightPos.y);
            const chosenFlipper = (dLeft <= dRight) ? 'left' : 'right';

            this.carrier = whale;
            this.attachedFlipper = chosenFlipper;
            this.state = 'held';
            this.isApproached = false;
            this.isGrabCandidate = false;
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

            whale.heldItem = this;
            whale.heldItemFlipper = chosenFlipper;
            whale.heldItemGrabAnim = 1.0;
            whale.heldItemCharge = 0.0;
            if (whale.isPlayer) {
                whale.requireNewClickToThrow = true;
            }
            if (typeof syncHeldItemCursorVariant === 'function') {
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
                carrier.heldItem = null;
                carrier.heldItemFlipper = null;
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
            const launchSpeed = telem.projectedSpeed || 920;

            this.thrower = carrier;
            this.selfGraceTimer = 0.24;
            this.lastThrowCharge = charge;
            carrier.lastDodgeballCharge = charge;
            carrier.lastThrownDodgeball = null;
            carrier.lastThrownItem = this;
            carrier.heldItem = null;
            carrier.heldItemFlipper = null;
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
            if (this.carrier) {
                const c = this.carrier;
                if (c.heldItem === this) {
                    c.heldItem = null;
                    c.heldItemFlipper = null;
                    c.heldItemCharge = 0.0;
                }
            }
            this.carrier = null;
            this.attachedFlipper = null;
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
                        const d = Math.hypot(dx, dy);
                        if (d >= oRad) continue;
                        nx = (d > 0.001) ? (dx / d) : 1;
                        ny = (d > 0.001) ? (dy / d) : 0;
                        overlap = oRad - d;
                    }
                    this.x += nx * overlap;
                    this.y += ny * overlap;
                    const vn = this.vx * nx + this.vy * ny;
                    if (vn < 0) {
                        const obsImpactSpd = Math.hypot(this.vx, this.vy);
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
            const selfFast = this.isFastMoving();
            const selfStat = this.isStationary();
            for (let j = 0; j < list.length; j++) {
                const other = list[j];
                if (!other || other === this || other.isDead || other.isCarried()) continue;
                // Mirror Dodgeball speedball rule: fast-moving mines pass cleanly past stationary grabbable items
                const otherFast = (typeof other.isFastMoving === 'function') ? other.isFastMoving() : false;
                const otherStat = (typeof other.isStationary === 'function') ? other.isStationary() : false;
                if ((selfFast && otherStat) || (otherFast && selfStat)) continue;
                const minDist = itemR + (other.radius || MINI_MINE_BASE_RADIUS);
                const dx = this.x - other.x;
                if (dx > minDist || dx < -minDist) continue;
                const dy = this.y - other.y;
                if (dy > minDist || dy < -minDist) continue;
                const d = Math.hypot(dx, dy);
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
                            const d = Math.hypot(dx, dy);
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
                                const spd = Math.hypot(this.vx, this.vy);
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
                        const d = Math.hypot(dx, dy);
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
            const curSpd = Math.hypot(this.vx || 0, this.vy || 0);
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
                    : Math.hypot(this.x - tusk.tipX, this.y - tusk.tipY);
                const tipReach = Math.max(halfW + 1.5, 7.0);
                const dTip = Math.hypot(this.x - tusk.tipX, this.y - tusk.tipY);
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
                const od = Math.hypot(ox, oy);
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
                const incSpd = Math.hypot(preVx, preVy);
                const evx = ent.vx || 0;
                const evy = ent.vy || 0;
                const entSpd = Math.hypot(evx, evy);
                const rvx = preVx - evx;
                const rvy = preVy - evy;
                const relSpd = Math.hypot(rvx, rvy);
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
            const preBorderSpd = Math.hypot(this.vx || 0, this.vy || 0);
            let hitBorder = false;
            let wallNormX = 0;
            let wallNormY = 0;
            let wallHitX = this.x;
            let wallHitY = this.y;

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
            if (!c || c.isDead) {
                this.drop(0, 0);
                return;
            }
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

            const spd = Math.hypot(this.vx, this.vy);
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
     * (4 perimeter horns + 2 foreshortened face horns), 0.7s armed fuse, 0.5x blast power,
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
            if (typeof entities === 'undefined' || !Array.isArray(entities)) return false;
            const itemR = this.radius || MINI_MINE_BASE_RADIUS;
            const armPad = allowArmOnHit ? 6.0 : 0.0;
            let hitAny = false;
            let armedNow = false;

            for (let i = 0; i < entities.length; i++) {
                const ent = entities[i];
                if (!ent || ent.isDead) continue;
                if (allowSelfGrace && ent === this.thrower && this.selfGraceTimer > 0) continue;

                const evx = ent.vx || 0;
                const evy = ent.vy || 0;

                const resolveCircle = (cx, cy, cRad, nodeRef) => {
                    const minDist = itemR + armPad + cRad;
                    const dx = this.x - cx;
                    if (dx > minDist || dx < -minDist) return false;
                    const dy = this.y - cy;
                    if (dy > minDist || dy < -minDist) return false;
                    const d = Math.hypot(dx, dy);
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
            const totalSpd = Math.hypot(this.vx, this.vy);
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

            const spd = Math.hypot(this.vx, this.vy);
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
                const spd = Math.hypot(this.vx, this.vy);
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
            if (this.carrier && this.carrier.heldItem === this) {
                this.carrier.heldItem = null;
                this.carrier.heldItemFlipper = null;
            }
            this.carrier = null;
        }
    }

    function registerGrabbableItemType(def) {
        if (!def || !def.id) return null;
        GRABBABLE_ITEM_TYPES[def.id] = {
            id: def.id,
            label: def.label || def.id,
            category: def.category || 'throwable',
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

    function tryPlayerGrabActiveItem(whale, inpOverride) {
        if (!whale || whale.isDead || whale.heldItem || whale.heldDodgeball) return false;
        const cand = selectGrabbableCandidate(whale, _getItemsArray(), inpOverride);
        if (!cand) return false;
        return cand.grab(whale);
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
            if (armedCount > 0) {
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
                item.isApproached = (dx <= aR && dx >= -aR && dy <= aR && dy >= -aR && Math.hypot(dx, dy) <= aR);
                item.isGrabCandidate = (item === activeCand);
            } else {
                item.isApproached = false;
                item.isGrabCandidate = false;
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
            const segLen = Math.hypot(dx, dy) || 0.001;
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
            const segLen = Math.hypot(dx, dy) || 0.001;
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

    function _drawDiegeticPromptGraphic(g, x, y, isGamepad, alpha) {
        if (alpha <= 0.02) return;
        const px = x + 44;
        const py = y - 16;

        // Subtle soft dark drop shadow behind icon for instant ocean-water readability
        g.lineStyle(0);
        if (isGamepad) {
            g.beginFill(0x020617, alpha * 0.32);
            g.drawRoundedRect(px - 12, py - 11, 28, 26, 8);
            g.endFill();

            // Molded RT trigger bumper silhouette matching concept art
            const trig = _acquirePoly();
            trig.push(
                px - 11, py - 9,
                px + 8,  py - 13,
                px + 14, py - 3,
                px + 12, py + 11,
                px - 9,  py + 12,
                px - 14, py + 2
            );
            g.lineStyle(1.9, 0x090d16, alpha);
            g.beginFill(0xf1f5f9, alpha * 0.96);
            g.drawPolygon(trig);
            g.endFill();

            // Top shoulder amber accent bar
            const lip = _acquirePoly();
            lip.push(
                px - 10, py - 8,
                px + 7,  py - 12,
                px + 11, py - 4,
                px - 9,  py - 1
            );
            g.lineStyle(0);
            g.beginFill(0xfacc15, alpha * 0.94);
            g.drawPolygon(lip);
            g.endFill();

            // Inner bevel shading line
            g.lineStyle(1.2, 0x64748b, alpha * 0.85);
            g.moveTo(px - 9, py - 1);
            g.lineTo(px + 11, py - 4);

            // Clean crisp "RT" vector glyphs (zero PIXI.Text)
            g.lineStyle(1.8, 0x090d16, alpha);
            // R
            g.moveTo(px - 6.5, py + 8); g.lineTo(px - 6.5, py + 0.5);
            g.lineTo(px - 2.0, py + 0.5); g.lineTo(px - 1.2, py + 2.2);
            g.lineTo(px - 2.0, py + 4.0); g.lineTo(px - 6.5, py + 4.0);
            g.moveTo(px - 3.6, py + 4.0); g.lineTo(px - 1.0, py + 8);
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

            // Highlighted golden Left Mouse Button quadrant
            const lmbPoly = _acquirePoly();
            lmbPoly.push(
                px - 9.5, py - 1.5,
                px - 9.5, py - 7.5,
                px - 5.5, py - 13.2,
                px - 0.5, py - 13.5,
                px - 0.5, py - 1.5
            );
            g.beginFill(0xfacc15, alpha * 0.96);
            g.drawPolygon(lmbPoly);
            g.endFill();

            // Dividing seams + scroll wheel pill
            g.lineStyle(1.5, 0x090d16, alpha);
            g.moveTo(px, py - 14.2); g.lineTo(px, py - 1.2);
            g.moveTo(px - 10.2, py - 1.2); g.lineTo(px + 10.2, py - 1.2);
            g.beginFill(0x334155, alpha);
            g.drawRoundedRect(px - 1.5, py - 10.5, 3.0, 5.8, 1.4);
            g.endFill();

            // Tiny crisp "LMB" badge glyph strip at bottom of mouse body
            g.lineStyle(1.4, 0x090d16, alpha * 0.92);
            // L
            g.moveTo(px - 6.8, py + 3.8); g.lineTo(px - 6.8, py + 9.2); g.lineTo(px - 4.0, py + 9.2);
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

            if (useFloorLayer) {
                floorG._hasVectorContent = true;
                hasFloorItem = true;
                const fPad = r + 22;
                const sx1 = (ix - fPad) * viewScale + viewX;
                const sy1 = (iy - fPad) * viewScale + viewY;
                const sx2 = (ix + fPad) * viewScale + viewX;
                const sy2 = (iy + fPad) * viewScale + viewY;
                if (sx1 < fMinX) fMinX = sx1;
                if (sy1 < fMinY) fMinY = sy1;
                if (sx2 > fMaxX) fMaxX = sx2;
                if (sy2 > fMaxY) fMaxY = sy2;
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
                const spd = Math.hypot(item.vx || 0, item.vy || 0);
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

            // 7. Crisp diegetic LMB / RT prompt directly next to active grab candidate (always crisp unfiltered on g!)
            if (item.promptAlpha > 0.02) {
                _drawDiegeticPromptGraphic(g, ix, iy, isGamepad, item.promptAlpha);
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
        selectGrabbableCandidate,
        tryPlayerGrabActiveItem,
        updateGrabbableItems,
        renderPixiGrabbableItemShadows,
        renderPixiGrabbableItems,
        MINI_MINE_FUSE_SEC,
        MINI_MINE_POWER_SCALE,
        GRAB_RANGE_TUSK_MULTIPLIER,
        ITEM_MAX_CHARGE,
        ITEM_CHARGE_SPEED_MULT
    };
}));
