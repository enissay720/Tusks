/**
 * js/movement.js
 * Pure, zero-allocation movement & alignment helpers for Advanced (Twin-Stick) Mode.
 * Consumes normalized InputState from js/input.js only — never touches hardware APIs or DOM listeners.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    if (root) {
        root.MovementSystem = api;
    }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
    'use strict';

    const DEFAULT_SWIM_STRAFE_MULTI = 0.72;
    const DEFAULT_SWIM_BACKTRACK_MULTI = 0.48;
    const DEFAULT_DASH_STRAFE_MULTI = 1.0;
    const DEFAULT_DASH_BACKTRACK_MULTI = 1.0;

    const _intentScratch = {
        active: false,
        moveX: 0,
        moveY: 0,
        moveMag: 0,
        moveAngle: 0,
        hasMove: false,
        hasAim: false,
        aimAngle: 0,
        alignDot: 1,
        swimAlignMulti: 1,
        dashAlignMulti: 1,
        shouldRotateInPlace: false,
        shouldRealignToMove: false,
        isStrafing: false,
        isBacktracking: false,
        isPivoting: false,
        isClassicSteer: false,
        dashPressed: false,
        dashJustPressed: false,
        primaryPressed: false,
        secondaryPressed: false
    };

    function isAdvancedControlMode() {
        // Classic movement is officially deprecated; Advanced Movement is the sole supported control scheme.
        return true;
    }

    function _isHoldingWeapon(whale) {
        if (!whale || whale.heldDodgeball) return false;
        const isWep = (it) => Boolean(it && !it.isDead && !it.isBroken && (it.isWeapon || it.category === 'weapon' || it.category === 'trident' || it.category === 'javelin'));
        return isWep(whale.leftFlipperItem) || isWep(whale.rightFlipperItem) || isWep(whale.heldWeapon);
    }

    function _isHoldingShieldOrThrowable(whale) {
        if (!whale) return false;
        if (whale.heldDodgeball) return true;
        if (whale.heldShield && !whale.heldShield.isDead && !whale.heldShield.isBroken) return true;
        if (whale.heldItem && !whale.heldItem.isDead && !whale.heldItem.isBroken) return true;
        const isShdOrThrow = (it) => {
            if (!it || it.isDead || it.isBroken) return false;
            if (it.isShield || it.category === 'shield') return true;
            if (it.isTrident || it.isJavelin || it.category === 'trident' || it.category === 'javelin') return true;
            const isMelee = Boolean((it.isWeapon || it.category === 'weapon') && !it.isTrident && !it.isJavelin);
            return !isMelee;
        };
        return isShdOrThrow(whale.leftFlipperItem) || isShdOrThrow(whale.rightFlipperItem);
    }

    /**
     * Dot product between normalized travel vector (moveX, moveY) and facing angle.
     * Clamped strictly to [-1, 1].
     */
    function computeAlignmentDot(moveX, moveY, facingAngle) {
        const len = Math.hypot(moveX, moveY);
        if (len <= 1e-6) return 1.0;
        const fx = Math.cos(facingAngle || 0);
        const fy = Math.sin(facingAngle || 0);
        const dot = (moveX / len) * fx + (moveY / len) * fy;
        if (dot > 1) return 1;
        if (dot < -1) return -1;
        return dot;
    }

    /**
     * Continuous, smooth mapping of alignment dot product a ∈ [-1, 1]:
     *   a =  1.0 -> fwdMulti (default 1.0)
     *   a =  0.0 -> strafeMulti
     *   a = -1.0 -> backMulti
     */
    function computeAlignmentMultiplier(alignDot, fwdMulti, strafeMulti, backMulti) {
        const a = Math.max(-1, Math.min(1, Number.isFinite(alignDot) ? alignDot : 1));
        const fwd = Number.isFinite(fwdMulti) ? fwdMulti : 1.0;
        const str = Number.isFinite(strafeMulti) ? strafeMulti : DEFAULT_SWIM_STRAFE_MULTI;
        const back = Number.isFinite(backMulti) ? backMulti : DEFAULT_SWIM_BACKTRACK_MULTI;
        if (a >= 0) {
            return str + (fwd - str) * a;
        }
        return str + (str - back) * a;
    }

    function getDazePenaltyMultiplier(whaleOrDazeValue) {
        const raw = (typeof whaleOrDazeValue === 'number')
            ? whaleOrDazeValue
            : (whaleOrDazeValue ? (whaleOrDazeValue.dazeValue || 0) : 0);
        const clamped = Math.max(0, Math.min(100, Number(raw) || 0));
        return Math.max(0.0, 1.0 - clamped * 0.005);
    }

    function getSwimSpeedMultiplier(alignDot, whale) {
        let strafe = (typeof advSwimStrafeMulti === 'number') ? advSwimStrafeMulti : DEFAULT_SWIM_STRAFE_MULTI;
        let back = (typeof advSwimBacktrackMulti === 'number') ? advSwimBacktrackMulti : DEFAULT_SWIM_BACKTRACK_MULTI;
        // Normal swimming and active melee weapon use cap the off-facing speed penalty at 20% max (0.80x floor),
        // while shields and throwable items keep the full existing penalty curve.
        const isMeleeActivelyEngaged = Boolean(whale && whale.isWeaponActive && !whale.isShieldRaised && !whale._isActivatingNonWeaponFlipper);
        if (whale && (isMeleeActivelyEngaged || !_isHoldingShieldOrThrowable(whale))) {
            const maxPenalty = 1.0 - back;
            if (maxPenalty > 0.20) {
                const scale = 0.20 / maxPenalty;
                strafe = 1.0 - (1.0 - strafe) * scale;
                back = 0.80;
            }
        }
        return computeAlignmentMultiplier(alignDot, 1.0, strafe, back);
    }

    function getDashMultiplier(alignDot) {
        // Universal dash rework: remove all facing-relative directional speed/distance penalties.
        void alignDot;
        return 1.0;
    }

    /**
     * Evaluates the current player movement intent from a normalized InputState object.
     * Reuses a pre-allocated scratch object when `out` is omitted.
     */
    function resolvePlayerMovementIntent(whale, inputState, out) {
        const res = out || _intentScratch;
        const inp = inputState || ((typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null);

        if (!whale || !whale.isPlayer || !inp || !isAdvancedControlMode()) {
            res.active = false;
            res.moveX = 0;
            res.moveY = 0;
            res.moveMag = 0;
            res.moveAngle = whale ? (whale.angle || 0) : 0;
            res.hasMove = false;
            res.hasAim = false;
            res.aimAngle = whale ? (whale.angle || 0) : 0;
            res.alignDot = 1;
            res.swimAlignMulti = 1;
            res.dashAlignMulti = 1;
            res.shouldRotateInPlace = false;
            res.shouldRealignToMove = false;
            res.isStrafing = false;
            res.isBacktracking = false;
            res.isPivoting = false;
            res.isClassicSteer = false;
            res.dashPressed = false;
            res.dashJustPressed = false;
            res.primaryPressed = false;
            res.secondaryPressed = false;
            return res;
        }

        const moveMag = Math.max(0, Math.min(1, inp.moveMag || 0));
        const hasMove = moveMag > 0.001;
        const aimMag = Math.max(0, Math.min(1, inp.aimMag || 0));
        const hasAim = aimMag > 0.001;
        const holdingWeapon = _isHoldingWeapon(whale);
        const isKbmMouseAim = Boolean(
            !holdingWeapon && !hasAim && inp.activeDevice === 'kbm'
            && typeof InputManager !== 'undefined' && InputManager
            && typeof InputManager.isMouseAimActive === 'function' && InputManager.isMouseAimActive()
            && (Boolean(whale.heldDodgeball) || inp.cursorAlpha === undefined || inp.cursorAlpha > 0.0)
        );
        // When holding a weapon (and not a dodgeball), keep normal forward steering (no strafing/backtracking)
        // so the cursor / Right Stick freely aims the weapon arm in 360 degrees independently.
        const hasTwinStickAim = Boolean(!holdingWeapon && (hasAim || isKbmMouseAim));

        res.active = true;
        res.moveX = hasMove ? inp.moveX : 0;
        res.moveY = hasMove ? inp.moveY : 0;
        res.moveMag = hasMove ? moveMag : 0;
        res.moveAngle = hasMove ? (inp.moveAngle !== undefined ? inp.moveAngle : Math.atan2(res.moveY, res.moveX)) : (whale.angle || 0);
        res.hasMove = hasMove;
        res.hasAim = hasAim;
        res.aimAngle = hasAim ? (inp.aimAngle !== undefined ? inp.aimAngle : Math.atan2(inp.aimY, inp.aimX)) : (whale.angle || 0);

        // When only Left Stick is held (no Right Stick / mouse aim), behave strictly like classic forward steering:
        // zero strafing, zero backtracking, full 1.0x swim/dash multipliers.
        const isClassicSteer = Boolean(hasMove && !hasTwinStickAim);
        const facingAngle = whale.angle || 0;
        const alignDot = (hasMove && hasTwinStickAim) ? computeAlignmentDot(res.moveX, res.moveY, facingAngle) : 1.0;

        res.alignDot = alignDot;
        res.swimAlignMulti = (hasMove && hasTwinStickAim) ? getSwimSpeedMultiplier(alignDot, whale) : 1.0;
        res.dashAlignMulti = (hasMove && hasTwinStickAim) ? getDashMultiplier(alignDot) : 1.0;
        res.shouldRotateInPlace = (!hasMove && hasAim);
        res.shouldRealignToMove = isClassicSteer;
        res.isClassicSteer = isClassicSteer;
        res.isBacktracking = (hasMove && hasTwinStickAim && alignDot < -0.25);
        res.isStrafing = (hasMove && hasTwinStickAim && Math.abs(alignDot) <= 0.65);
        res.isPivoting = res.shouldRotateInPlace;
        res.dashPressed = Boolean(inp.dashPressed);
        res.dashJustPressed = Boolean(inp.dashJustPressed);
        res.primaryPressed = Boolean(inp.primaryPressed);
        res.secondaryPressed = Boolean(inp.secondaryPressed);
        return res;
    }

    /**
     * Resolves dash direction vector for player in Advanced mode:
     * - Neutral left stick: classic full-strength (1.0x) forward dash along facingAngle.
     * - Left Stick only (no Right Stick / mouse aim):
     *   full-strength (1.0x) forward dash strictly along moveAngle (no strafe penalty, no auto-reverse dash),
     *   even while the whale is still reorienting after releasing the Right Stick.
     * - Twin-stick (Left Stick + Right Stick / mouse aim):
     *   dashes along moveAngle with alignment-scaled multiplier (forward = full, strafe = lateral hop, reverse = full reverse burst).
     */
    function getDashVector(whale, inputState, out) {
        const res = out || { dirX: 1, dirY: 0, alignDot: 1, multi: 1 };
        const facing = whale ? (whale.angle || 0) : 0;
        const inp = inputState || ((typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null);

        if (!whale || !whale.isPlayer || !isAdvancedControlMode() || !inp || (inp.moveMag || 0) <= 0.001) {
            res.dirX = Math.cos(facing);
            res.dirY = Math.sin(facing);
            res.alignDot = 1.0;
            res.multi = 1.0;
            return res;
        }

        const hasAim = Boolean((inp.aimMag || 0) > 0.001);
        const holdingWeapon = _isHoldingWeapon(whale);
        const isKbmMouseAim = Boolean(
            !holdingWeapon && !hasAim && inp.activeDevice === 'kbm'
            && typeof InputManager !== 'undefined' && InputManager
            && typeof InputManager.isMouseAimActive === 'function' && InputManager.isMouseAimActive()
            && (Boolean(whale.heldDodgeball) || inp.cursorAlpha === undefined || inp.cursorAlpha > 0.0)
        );
        const hasTwinStickAim = Boolean(!holdingWeapon && (hasAim || isKbmMouseAim));

        const len = Math.hypot(inp.moveX, inp.moveY);
        const mx = len > 1e-6 ? inp.moveX / len : Math.cos(facing);
        const my = len > 1e-6 ? inp.moveY / len : Math.sin(facing);
        if (!hasTwinStickAim) {
            res.dirX = mx;
            res.dirY = my;
            res.alignDot = 1.0;
            res.multi = 1.0;
            return res;
        }

        const alignDot = computeAlignmentDot(mx, my, facing);
        res.dirX = mx;
        res.dirY = my;
        res.alignDot = alignDot;
        res.multi = getDashMultiplier(alignDot);
        return res;
    }

    return {
        DEFAULT_SWIM_STRAFE_MULTI,
        DEFAULT_SWIM_BACKTRACK_MULTI,
        DEFAULT_DASH_STRAFE_MULTI,
        DEFAULT_DASH_BACKTRACK_MULTI,
        isAdvancedControlMode,
        computeAlignmentDot,
        computeAlignmentMultiplier,
        getSwimSpeedMultiplier,
        getDashMultiplier,
        getDazePenaltyMultiplier,
        resolvePlayerMovementIntent,
        getDashVector
    };
}));
