/**
 * js/input.js
 * Isolated hardware input polling (Gamepad API + KB/M tracking), radial deadzones,
 * stick normalization, connect/disconnect handling, and zero-allocation InputState.
 * Never imports physics, rendering, or AI modules.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    if (root) {
        root.InputManager = api;
        root.InputState = api.state;
    }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
    'use strict';

    const DEFAULT_MOVE_DEADZONE = 0.16;
    const DEFAULT_AIM_DEADZONE = 0.18;
    const MOUSE_IDLE_DELAY_SEC = 0.5;
    const MOUSE_FADE_OUT_SEC = 0.5;
    const MOUSE_FADE_IN_SEC = 0.1;
    const MOUSE_AIM_IDLE_TIMEOUT_SEC = 0.355;
    const MOUSE_AIM_IDLE_TIMEOUT_DODGEBALL_SEC = 2.0;
    const WASD_SMOOTH_RATE = 16.0;
    const WASD_SNAP_EPS = 0.01;

    function _cfgNum(val, fallback, minVal) {
        const n = (typeof val === 'number' && Number.isFinite(val)) ? val : fallback;
        return n < minVal ? minVal : n;
    }

    // Single pre-allocated output state updated in place every frame (zero GC).
    const InputState = {
        moveX: 0,
        moveY: 0,
        moveMag: 0,
        moveAngle: 0,

        aimX: 0,
        aimY: 0,
        aimMag: 0,
        aimAngle: 0,

        dashPressed: false,
        dashJustPressed: false,
        aPressed: false,
        aJustPressed: false,
        primaryPressed: false,
        secondaryPressed: false,
        rtPressed: false,
        rtJustPressed: false,
        ltPressed: false,
        ltJustPressed: false,
        rbPressed: false,
        rbJustPressed: false,
        l3Pressed: false,
        l3JustPressed: false,
        r3Pressed: false,
        r3JustPressed: false,
        rsbPressed: false,
        rsbJustPressed: false,
        lbPressed: false,
        lmbPressed: false,
        lmbJustPressed: false,
        rmbPressed: false,
        rmbJustPressed: false,
        mouse4Pressed: false,
        weaponPressed: false,
        weaponJustPressed: false,
        shieldPressed: false,
        shieldJustPressed: false,
        dropLeftPressed: false,
        dropLeftJustPressed: false,
        dropRightPressed: false,
        dropRightJustPressed: false,
        leftFlipperPressed: false,
        leftFlipperJustPressed: false,
        rightFlipperPressed: false,
        rightFlipperJustPressed: false,
        chargePressed: false,
        chargeJustPressed: false,
        chargeJustReleased: false,
        cancelChargePressed: false,
        cancelChargeJustPressed: false,

        mouseDown: false,
        cursorAlpha: 1.0,
        mouseIdleTimer: 0,
        mouseX: null,
        mouseY: null,

        activeDevice: 'kbm', // 'gamepad' | 'kbm'
        connected: false
    };

    const _lsScratch = { x: 0, y: 0, mag: 0 };
    const _rsScratch = { x: 0, y: 0, mag: 0 };
    const _keys = {
        up: false,
        down: false,
        left: false,
        right: false,
        dash: false,
        secondary: false,
        dropLeft: false,
        dropRight: false
    };

    let _moveDeadzone = DEFAULT_MOVE_DEADZONE;
    let _aimDeadzone = DEFAULT_AIM_DEADZONE;
    let _prevDashPressed = false;
    let _prevAPressed = false;
    let _prevChargePressed = false;
    let _prevCancelChargePressed = false;
    let _prevRtPressed = false;
    let _prevLtPressed = false;
    let _prevRbPressed = false;
    let _prevL3Pressed = false;
    let _prevR3Pressed = false;
    let _prevRsbPressed = false;
    let _prevWeaponPressed = false;
    let _prevShieldPressed = false;
    let _prevDropLeftPressed = false;
    let _prevDropRightPressed = false;
    let _prevLeftFlipperPressed = false;
    let _prevRightFlipperPressed = false;
    let _lmbTapLatched = false;
    let _rmbTapLatched = false;
    let _rtTapLatched = false;
    let _ltTapLatched = false;
    let _activeGamepadIndex = -1;
    let _eventsAttached = false;
    let _lastKbmActivityTime = 0;
    let _mouseAimActive = false;
    let _lastMouseX = null;
    let _lastMouseY = null;
    let _mouseIdleTimer = 0;
    let _cursorAlpha = 1.0;
    let _mouseMovedThisFrame = false;
    let _mouseFadingIn = false;
    let _mouseDown = false;
    let _mouseButtonsMask = 0;
    let _smoothKeyX = 0;
    let _smoothKeyY = 0;
    let _smoothKeyMag = 0;
    let _smoothKeyAngle = 0;
    let _lastPollTimeMs = 0;

    function _getNowMs() {
        if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
            return performance.now();
        }
        return Date.now();
    }

    /**
     * Radial deadzone with smooth linear rescaling from [deadzone..1] -> [0..1].
     * Writes into caller-supplied scratch object to avoid allocations.
     */
    function applyRadialDeadzone(rawX, rawY, deadzone, out) {
        const x = Number.isFinite(rawX) ? rawX : 0;
        const y = Number.isFinite(rawY) ? rawY : 0;
        const dz = Math.max(0, Math.min(0.95, Number.isFinite(deadzone) ? deadzone : DEFAULT_MOVE_DEADZONE));
        const len = Math.hypot(x, y);

        if (len <= dz || len <= 1e-6) {
            out.x = 0;
            out.y = 0;
            out.mag = 0;
            return out;
        }

        const clampedLen = len > 1 ? 1 : len;
        const scaledMag = (clampedLen - dz) / (1 - dz);
        const inv = 1 / len;
        out.x = x * inv * scaledMag;
        out.y = y * inv * scaledMag;
        out.mag = scaledMag > 1 ? 1 : scaledMag;
        return out;
    }

    function _isButtonPressed(pad, idx) {
        if (!pad || !pad.buttons || idx >= pad.buttons.length) return false;
        const btn = pad.buttons[idx];
        if (!btn) return false;
        return Boolean(btn.pressed || (typeof btn.value === 'number' && btn.value > 0.35));
    }

    function _readGamepads() {
        if (typeof navigator === 'undefined' || !navigator || typeof navigator.getGamepads !== 'function') {
            return null;
        }
        try {
            return navigator.getGamepads();
        } catch (err) {
            return null;
        }
    }

    function getConnectedGamepad() {
        const pads = _readGamepads();
        if (!pads) return null;

        if (_activeGamepadIndex >= 0 && _activeGamepadIndex < pads.length) {
            const preferred = pads[_activeGamepadIndex];
            if (preferred && preferred.connected !== false) {
                return preferred;
            }
        }

        for (let i = 0; i < pads.length; i++) {
            const pad = pads[i];
            if (pad && pad.connected !== false) {
                _activeGamepadIndex = (typeof pad.index === 'number') ? pad.index : i;
                return pad;
            }
        }

        _activeGamepadIndex = -1;
        return null;
    }

    function _onGamepadConnected(e) {
        const pad = e && e.gamepad ? e.gamepad : null;
        if (pad && typeof pad.index === 'number') {
            _activeGamepadIndex = pad.index;
        }
        InputState.connected = true;
        InputState.activeDevice = 'gamepad';
    }

    function _onGamepadDisconnected(e) {
        const pad = e && e.gamepad ? e.gamepad : null;
        if (pad && pad.index === _activeGamepadIndex) {
            _activeGamepadIndex = -1;
        }
        const nextPad = getConnectedGamepad();
        InputState.connected = Boolean(nextPad);
        if (!InputState.connected) {
            InputState.activeDevice = 'kbm';
        }
    }

    function _setKeyState(code, isDown) {
        let matched = true;
        if (code === 'KeyW' || code === 'ArrowUp') _keys.up = isDown;
        else if (code === 'KeyS' || code === 'ArrowDown') _keys.down = isDown;
        else if (code === 'KeyA' || code === 'ArrowLeft') _keys.left = isDown;
        else if (code === 'KeyD' || code === 'ArrowRight') _keys.right = isDown;
        else if (code === 'Space') _keys.dash = isDown;
        else if (code === 'ShiftLeft' || code === 'ShiftRight') _keys.secondary = isDown;
        else if (code === 'KeyQ') _keys.dropLeft = isDown;
        else if (code === 'KeyE') _keys.dropRight = isDown;
        else matched = false;

        if (matched && isDown) {
            _lastKbmActivityTime = _getNowMs();
            if (!InputState.connected) {
                InputState.activeDevice = 'kbm';
            }
        }
    }

    function _onKeyDown(e) {
        if (!e || !e.code) return;
        const tag = e.target && e.target.tagName ? e.target.tagName : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        _setKeyState(e.code, true);
    }

    function _onKeyUp(e) {
        if (!e || !e.code) return;
        _setKeyState(e.code, false);
    }

    function _onMouseMove(e) {
        if (!e) return;
        const cx = typeof e.clientX === 'number' ? e.clientX : null;
        const cy = typeof e.clientY === 'number' ? e.clientY : null;
        if (cx !== null && cy !== null) {
            const dx = (_lastMouseX !== null) ? Math.abs(cx - _lastMouseX) : Math.abs(e.movementX || 0);
            const dy = (_lastMouseY !== null) ? Math.abs(cy - _lastMouseY) : Math.abs(e.movementY || 0);
            const isFirstMove = (_lastMouseX === null && (cx !== 0 || cy !== 0));
            if ((dx + dy > 0) || isFirstMove) {
                _mouseAimActive = true;
                _mouseIdleTimer = 0;
                _mouseMovedThisFrame = true;
                _mouseFadingIn = true;
                _lastKbmActivityTime = _getNowMs();
            }
            _lastMouseX = cx;
            _lastMouseY = cy;
            InputState.mouseX = cx;
            InputState.mouseY = cy;
        }
    }

    function _syncMouseButtonState(e, isDown) {
        if (e && typeof e.buttons === 'number') {
            _mouseButtonsMask = e.buttons & 0x0F;
        } else {
            const btn = (e && typeof e.button === 'number') ? e.button : 0;
            // DOM MouseEvent: button 0=LMB(0x01), 1=MMB(0x04), 2=RMB(0x02), 3=Mouse4(0x08)
            const bit = (btn === 0) ? 0x01 : (btn === 2 ? 0x02 : (btn === 1 ? 0x04 : (btn === 3 ? 0x08 : 0)));
            if (bit) {
                if (isDown) _mouseButtonsMask |= bit;
                else _mouseButtonsMask &= ~bit;
            }
        }
        _mouseDown = (_mouseButtonsMask & 0x07) !== 0;
        InputState.mouseDown = _mouseDown;
        InputState.lmbPressed = (_mouseButtonsMask & 0x01) !== 0;
        InputState.rmbPressed = (_mouseButtonsMask & 0x02) !== 0;
        InputState.mouse4Pressed = (_mouseButtonsMask & 0x08) !== 0;
    }

    function _onMouseDown(e) {
        if (e && e.button === 3 && typeof e.preventDefault === 'function') {
            e.preventDefault();
        }
        if (e && typeof e.clientX === 'number' && typeof e.clientY === 'number') {
            _lastMouseX = e.clientX;
            _lastMouseY = e.clientY;
            InputState.mouseX = e.clientX;
            InputState.mouseY = e.clientY;
        }
        _syncMouseButtonState(e, true);
        if (e && e.button === 0) {
            _lmbTapLatched = true;
        } else if (e && e.button === 2) {
            _rmbTapLatched = true;
        }
        _lastKbmActivityTime = _getNowMs();
    }

    function _onMouseUp(e) {
        _syncMouseButtonState(e, false);
    }

    function _onWindowBlur() {
        _keys.up = false;
        _keys.down = false;
        _keys.left = false;
        _keys.right = false;
        _keys.dash = false;
        _keys.secondary = false;
        _keys.dropLeft = false;
        _keys.dropRight = false;
        _mouseButtonsMask = 0;
        _mouseDown = false;
        InputState.mouseDown = false;
        InputState.lmbPressed = false;
        InputState.lmbJustPressed = false;
        InputState.rmbPressed = false;
        InputState.rmbJustPressed = false;
        InputState.mouse4Pressed = false;
        InputState.rtPressed = false;
        InputState.rtJustPressed = false;
        InputState.ltPressed = false;
        InputState.ltJustPressed = false;
        InputState.rbPressed = false;
        InputState.rbJustPressed = false;
        InputState.l3Pressed = false;
        InputState.l3JustPressed = false;
        InputState.r3Pressed = false;
        InputState.r3JustPressed = false;
        InputState.rsbPressed = false;
        InputState.rsbJustPressed = false;
        InputState.lbPressed = false;
        InputState.weaponPressed = false;
        InputState.weaponJustPressed = false;
        InputState.shieldPressed = false;
        InputState.shieldJustPressed = false;
        InputState.dropLeftPressed = false;
        InputState.dropLeftJustPressed = false;
        InputState.dropRightPressed = false;
        InputState.dropRightJustPressed = false;
        InputState.leftFlipperPressed = false;
        InputState.leftFlipperJustPressed = false;
        InputState.rightFlipperPressed = false;
        InputState.rightFlipperJustPressed = false;
        InputState.chargePressed = false;
        InputState.chargeJustPressed = false;
        InputState.chargeJustReleased = false;
        InputState.cancelChargePressed = false;
        InputState.cancelChargeJustPressed = false;
        _prevChargePressed = false;
        _prevCancelChargePressed = false;
        _prevRtPressed = false;
        _prevLtPressed = false;
        _prevRbPressed = false;
        _prevL3Pressed = false;
        _prevR3Pressed = false;
        _prevRsbPressed = false;
        _prevWeaponPressed = false;
        _prevShieldPressed = false;
        _prevDropLeftPressed = false;
        _prevDropRightPressed = false;
        _prevLeftFlipperPressed = false;
        _prevRightFlipperPressed = false;
        _lmbTapLatched = false;
        _rmbTapLatched = false;
        _rtTapLatched = false;
        _ltTapLatched = false;
    }

    function attachEvents() {
        if (_eventsAttached) return;
        if (typeof window === 'undefined' || !window || typeof window.addEventListener !== 'function') return;
        window.addEventListener('gamepadconnected', _onGamepadConnected);
        window.addEventListener('gamepaddisconnected', _onGamepadDisconnected);
        window.addEventListener('keydown', _onKeyDown);
        window.addEventListener('keyup', _onKeyUp);
        window.addEventListener('mousemove', _onMouseMove);
        window.addEventListener('mousedown', _onMouseDown);
        window.addEventListener('mouseup', _onMouseUp);
        window.addEventListener('blur', _onWindowBlur);
        _eventsAttached = true;
    }

    function detachEvents() {
        if (!_eventsAttached) return;
        if (typeof window === 'undefined' || !window || typeof window.removeEventListener !== 'function') return;
        window.removeEventListener('gamepadconnected', _onGamepadConnected);
        window.removeEventListener('gamepaddisconnected', _onGamepadDisconnected);
        window.removeEventListener('keydown', _onKeyDown);
        window.removeEventListener('keyup', _onKeyUp);
        window.removeEventListener('mousemove', _onMouseMove);
        window.removeEventListener('mousedown', _onMouseDown);
        window.removeEventListener('mouseup', _onMouseUp);
        window.removeEventListener('blur', _onWindowBlur);
        _eventsAttached = false;
    }

    function setDeadzones(moveDz, aimDz) {
        if (typeof moveDz === 'number' && Number.isFinite(moveDz)) {
            _moveDeadzone = Math.max(0, Math.min(0.95, moveDz));
        }
        if (typeof aimDz === 'number' && Number.isFinite(aimDz)) {
            _aimDeadzone = Math.max(0, Math.min(0.95, aimDz));
        }
    }

    function getDeadzones() {
        return { move: _moveDeadzone, aim: _aimDeadzone };
    }

    function reset() {
        InputState.moveX = 0;
        InputState.moveY = 0;
        InputState.moveMag = 0;
        InputState.moveAngle = 0;
        InputState.aimX = 0;
        InputState.aimY = 0;
        InputState.aimMag = 0;
        InputState.aimAngle = 0;
        InputState.dashPressed = false;
        InputState.dashJustPressed = false;
        InputState.aPressed = false;
        InputState.aJustPressed = false;
        InputState.primaryPressed = false;
        InputState.secondaryPressed = false;
        InputState.rtPressed = false;
        InputState.rtJustPressed = false;
        InputState.ltPressed = false;
        InputState.ltJustPressed = false;
        InputState.rbPressed = false;
        InputState.rbJustPressed = false;
        InputState.l3Pressed = false;
        InputState.l3JustPressed = false;
        InputState.r3Pressed = false;
        InputState.r3JustPressed = false;
        InputState.rsbPressed = false;
        InputState.rsbJustPressed = false;
        InputState.lbPressed = false;
        InputState.lmbPressed = false;
        InputState.lmbJustPressed = false;
        InputState.rmbPressed = false;
        InputState.rmbJustPressed = false;
        InputState.mouse4Pressed = false;
        InputState.weaponPressed = false;
        InputState.weaponJustPressed = false;
        InputState.shieldPressed = false;
        InputState.shieldJustPressed = false;
        InputState.dropLeftPressed = false;
        InputState.dropLeftJustPressed = false;
        InputState.dropRightPressed = false;
        InputState.dropRightJustPressed = false;
        InputState.leftFlipperPressed = false;
        InputState.leftFlipperJustPressed = false;
        InputState.rightFlipperPressed = false;
        InputState.rightFlipperJustPressed = false;
        InputState.chargePressed = false;
        InputState.chargeJustPressed = false;
        InputState.chargeJustReleased = false;
        InputState.cancelChargePressed = false;
        InputState.cancelChargeJustPressed = false;
        _prevDashPressed = false;
        _prevAPressed = false;
        _prevChargePressed = false;
        _prevCancelChargePressed = false;
        _prevRtPressed = false;
        _prevLtPressed = false;
        _prevRbPressed = false;
        _prevL3Pressed = false;
        _prevR3Pressed = false;
        _prevRsbPressed = false;
        _prevWeaponPressed = false;
        _prevShieldPressed = false;
        _prevDropLeftPressed = false;
        _prevDropRightPressed = false;
        _prevLeftFlipperPressed = false;
        _prevRightFlipperPressed = false;
        _lmbTapLatched = false;
        _rmbTapLatched = false;
        _rtTapLatched = false;
        _ltTapLatched = false;
        _mouseAimActive = false;
        _lastMouseX = null;
        _lastMouseY = null;
        _mouseIdleTimer = 0;
        _cursorAlpha = 1.0;
        _mouseMovedThisFrame = false;
        _mouseFadingIn = false;
        _smoothKeyX = 0;
        _smoothKeyY = 0;
        _smoothKeyMag = 0;
        _smoothKeyAngle = 0;
        _lastPollTimeMs = 0;
        InputState.cursorAlpha = 1.0;
        InputState.mouseIdleTimer = 0;
        InputState.mouseX = null;
        InputState.mouseY = null;
        _onWindowBlur();
    }

    function _lerpAngleShortest(a, b, t) {
        if (typeof lerpAngle === 'function') {
            return lerpAngle(a, b, t);
        }
        let d = b - a;
        while (d < -Math.PI) d += Math.PI * 2;
        while (d > Math.PI) d -= Math.PI * 2;
        return a + d * t;
    }

    /**
     * Polls connected gamepad and optional KB/M state, updating the single
     * pre-allocated InputState object in place with zero heap allocations.
     */
    function poll(dtOverride) {
        const nowMs = _getNowMs();
        let dt = 0;
        if (typeof dtOverride === 'number' && Number.isFinite(dtOverride) && dtOverride >= 0) {
            dt = dtOverride;
            _lastPollTimeMs = nowMs;
        } else if (_lastPollTimeMs > 0 && nowMs >= _lastPollTimeMs) {
            dt = Math.min(0.1, (nowMs - _lastPollTimeMs) / 1000);
            _lastPollTimeMs = nowMs;
        } else {
            _lastPollTimeMs = nowMs;
        }

        const pad = getConnectedGamepad();
        InputState.connected = Boolean(pad);

        let rawMoveX = 0;
        let rawMoveY = 0;
        let rawAimX = 0;
        let rawAimY = 0;
        let padDash = false;
        let padA = false;
        let padRt = false;
        let padLt = false;
        let padRb = false;
        let padLb = false;
        let padL3 = false;
        let padR3 = false;
        let padPrimary = false;
        let padSecondary = false;
        let hasPadInput = false;

        if (pad) {
            const axes = pad.axes;
            if (axes && axes.length >= 2) {
                rawMoveX = axes[0] || 0;
                rawMoveY = axes[1] || 0;
            }
            if (axes && axes.length >= 4) {
                rawAimX = axes[2] || 0;
                rawAimY = axes[3] || 0;
            }

            applyRadialDeadzone(rawMoveX, rawMoveY, _moveDeadzone, _lsScratch);
            applyRadialDeadzone(rawAimX, rawAimY, _aimDeadzone, _rsScratch);

            padA = _isButtonPressed(pad, 0); // A button (UI confirm / legacy dash)
            padLb = _isButtonPressed(pad, 4); // LB (Left Bumper) -> Cancel dodgeball charge / dash
            padRb = _isButtonPressed(pad, 5); // RB (Right Bumper) -> Dash (or Shield Bash when shield raised)
            padLt = _isButtonPressed(pad, 6); // LT (Left Trigger) -> Left flipper action (same functionality as RT; NO dash)
            padRt = _isButtonPressed(pad, 7); // RT (Right Trigger) -> Right flipper action (same functionality as LT; NO dash)
            padL3 = _isButtonPressed(pad, 10); // L3 (Left Joycon Button) -> Drop Left Flipper Item
            padR3 = _isButtonPressed(pad, 11); // R3 (Right Joycon Button) -> Drop Right Flipper Item
            padDash = padRb || padLb || padA;
            padPrimary = padRt || padLt;
            padSecondary = _isButtonPressed(pad, 1) || _isButtonPressed(pad, 2);

            hasPadInput = (_lsScratch.mag > 0 || _rsScratch.mag > 0 || padDash || padPrimary || padSecondary || padL3 || padR3);
            if (hasPadInput) {
                InputState.activeDevice = 'gamepad';
                _mouseAimActive = false;
            }
        } else {
            _lsScratch.x = 0;
            _lsScratch.y = 0;
            _lsScratch.mag = 0;
            _rsScratch.x = 0;
            _rsScratch.y = 0;
            _rsScratch.mag = 0;
        }

        const kbmMoveX = (_keys.right ? 1 : 0) - (_keys.left ? 1 : 0);
        const kbmMoveY = (_keys.down ? 1 : 0) - (_keys.up ? 1 : 0);
        const hasKbmMove = (kbmMoveX !== 0 || kbmMoveY !== 0);
        const kbmDash = Boolean(_keys.dash || (typeof isInputDashing !== 'undefined' && isInputDashing));
        const kbmSecondary = Boolean(_keys.secondary || (typeof isInputRetracting !== 'undefined' && isInputRetracting));

        // Update custom mouse idle fade-out / fade-in state
        if (_mouseMovedThisFrame) {
            _mouseIdleTimer = 0;
            _mouseFadingIn = true;
            _mouseMovedThisFrame = false;
        } else if (dt > 0) {
            _mouseIdleTimer += dt;
        }

        const idleDelaySec = (typeof mouseIdleDelaySec !== 'undefined') ? _cfgNum(mouseIdleDelaySec, MOUSE_IDLE_DELAY_SEC, 0) : MOUSE_IDLE_DELAY_SEC;
        const fadeOutSec = (typeof mouseFadeOutSec !== 'undefined') ? _cfgNum(mouseFadeOutSec, MOUSE_FADE_OUT_SEC, 0.01) : MOUSE_FADE_OUT_SEC;
        const fadeInSec = (typeof mouseFadeInSec !== 'undefined') ? _cfgNum(mouseFadeInSec, MOUSE_FADE_IN_SEC, 0.01) : MOUSE_FADE_IN_SEC;

        if (_mouseFadingIn) {
            if (dt > 0) {
                _cursorAlpha = Math.min(1.0, _cursorAlpha + dt / fadeInSec);
            }
            if (_cursorAlpha >= 1.0 - 1e-6) {
                _cursorAlpha = 1.0;
                _mouseFadingIn = false;
            }
        } else if (hasKbmMove && _mouseIdleTimer >= idleDelaySec && dt > 0) {
            const prevTimer = _mouseIdleTimer - dt;
            const effectiveFadeStart = prevTimer > idleDelaySec ? prevTimer : idleDelaySec;
            const fadeDt = _mouseIdleTimer - effectiveFadeStart;
            if (fadeDt > 0) {
                _cursorAlpha = Math.max(0.0, _cursorAlpha - fadeDt / fadeOutSec);
                if (_cursorAlpha <= 1e-6) _cursorAlpha = 0.0;
            }
        }

        InputState.cursorAlpha = _cursorAlpha;
        InputState.mouseIdleTimer = _mouseIdleTimer;
        InputState.mouseDown = _mouseDown;

        if (!pad || (!hasPadInput && (hasKbmMove || kbmDash || kbmSecondary || _keys.dropLeft || _keys.dropRight))) {
            if (!pad) {
                InputState.activeDevice = 'kbm';
            } else if (_lastKbmActivityTime > 0) {
                InputState.activeDevice = 'kbm';
            }
        }

        const isAdvMode = (typeof MovementSystem !== 'undefined' && MovementSystem && typeof MovementSystem.isAdvancedControlMode === 'function')
            ? MovementSystem.isAdvancedControlMode()
            : (typeof controlMode !== 'undefined' && controlMode === 'advanced');

        if (InputState.activeDevice === 'gamepad' && pad) {
            InputState.moveX = _lsScratch.x;
            InputState.moveY = _lsScratch.y;
            InputState.moveMag = _lsScratch.mag;
            if (_lsScratch.mag > 0) {
                InputState.moveAngle = Math.atan2(_lsScratch.y, _lsScratch.x);
            }

            InputState.aimX = _rsScratch.x;
            InputState.aimY = _rsScratch.y;
            InputState.aimMag = _rsScratch.mag;
            if (_rsScratch.mag > 0) {
                InputState.aimAngle = Math.atan2(_rsScratch.y, _rsScratch.x);
            }

            InputState.dashPressed = padDash;
            InputState.primaryPressed = padPrimary;
            InputState.secondaryPressed = padSecondary;
            _smoothKeyX = 0;
            _smoothKeyY = 0;
            _smoothKeyMag = 0;
        } else {
            if (isAdvMode) {
                const smoothRate = (typeof wasdSmoothRate !== 'undefined') ? _cfgNum(wasdSmoothRate, WASD_SMOOTH_RATE, 1) : WASD_SMOOTH_RATE;
                const alpha = (dt > 0) ? (1 - Math.exp(-smoothRate * dt)) : 1.0;
                if (hasKbmMove) {
                    const targetAngle = Math.atan2(kbmMoveY, kbmMoveX);
                    if (_smoothKeyMag <= WASD_SNAP_EPS) {
                        _smoothKeyAngle = targetAngle;
                        _smoothKeyMag = 1.0;
                    } else {
                        _smoothKeyAngle = _lerpAngleShortest(_smoothKeyAngle, targetAngle, alpha);
                        _smoothKeyMag += (1.0 - _smoothKeyMag) * alpha;
                        if (_smoothKeyMag > 0.9999) _smoothKeyMag = 1.0;
                    }
                    _smoothKeyX = Math.cos(_smoothKeyAngle) * _smoothKeyMag;
                    _smoothKeyY = Math.sin(_smoothKeyAngle) * _smoothKeyMag;
                } else {
                    _smoothKeyMag *= (1 - alpha);
                    if (_smoothKeyMag < WASD_SNAP_EPS) {
                        _smoothKeyMag = 0;
                        _smoothKeyX = 0;
                        _smoothKeyY = 0;
                    } else {
                        _smoothKeyX = Math.cos(_smoothKeyAngle) * _smoothKeyMag;
                        _smoothKeyY = Math.sin(_smoothKeyAngle) * _smoothKeyMag;
                    }
                }
                InputState.moveX = _smoothKeyX;
                InputState.moveY = _smoothKeyY;
                InputState.moveMag = _smoothKeyMag;
                if (_smoothKeyMag > 0) {
                    InputState.moveAngle = Math.atan2(_smoothKeyY, _smoothKeyX);
                }
            } else if (hasKbmMove) {
                const len = Math.hypot(kbmMoveX, kbmMoveY);
                InputState.moveX = kbmMoveX / len;
                InputState.moveY = kbmMoveY / len;
                InputState.moveMag = 1;
                InputState.moveAngle = Math.atan2(InputState.moveY, InputState.moveX);
            } else {
                InputState.moveX = 0;
                InputState.moveY = 0;
                InputState.moveMag = 0;
            }

            // Mouse aim fallback is resolved against entity world position by consumers when aimMag === 0
            InputState.aimX = _rsScratch.x;
            InputState.aimY = _rsScratch.y;
            InputState.aimMag = _rsScratch.mag;
            if (_rsScratch.mag > 0) {
                InputState.aimAngle = Math.atan2(_rsScratch.y, _rsScratch.x);
            }

            InputState.dashPressed = kbmDash;
            InputState.primaryPressed = kbmDash;
            InputState.secondaryPressed = kbmSecondary;
        }

        const rtNow = Boolean(pad && padRt);
        InputState.rtPressed = rtNow;
        InputState.rtJustPressed = Boolean((rtNow && !_prevRtPressed) || _rtTapLatched);
        _prevRtPressed = rtNow;
        _rtTapLatched = false;
        const ltNow = Boolean(pad && padLt);
        InputState.ltPressed = ltNow;
        InputState.ltJustPressed = Boolean((ltNow && !_prevLtPressed) || _ltTapLatched);
        _prevLtPressed = ltNow;
        _ltTapLatched = false;
        const rbNow = Boolean(pad && padRb);
        InputState.rbPressed = rbNow;
        InputState.rbJustPressed = Boolean(rbNow && !_prevRbPressed);
        _prevRbPressed = rbNow;
        const l3Now = Boolean(pad && padL3);
        InputState.l3Pressed = l3Now;
        InputState.l3JustPressed = Boolean(l3Now && !_prevL3Pressed);
        _prevL3Pressed = l3Now;
        const r3Now = Boolean(pad && padR3);
        InputState.r3Pressed = r3Now;
        InputState.r3JustPressed = Boolean(r3Now && !_prevR3Pressed);
        _prevR3Pressed = r3Now;
        // Preserve rsb* aliases pointing at R3 (button 11)
        InputState.rsbPressed = r3Now;
        InputState.rsbJustPressed = InputState.r3JustPressed;
        _prevRsbPressed = r3Now;
        InputState.lbPressed = Boolean(pad && padLb);
        const lmbNow = (_mouseButtonsMask & 0x01) !== 0;
        InputState.lmbPressed = lmbNow;
        InputState.lmbJustPressed = Boolean(_lmbTapLatched);
        _lmbTapLatched = false;
        const rmbNow = (_mouseButtonsMask & 0x02) !== 0;
        InputState.rmbPressed = rmbNow;
        InputState.rmbJustPressed = Boolean(_rmbTapLatched);
        _rmbTapLatched = false;
        InputState.mouse4Pressed = (_mouseButtonsMask & 0x08) !== 0;

        // Symmetric flipper trigger pairs (NO dash functionality on LT/RT/LMB/RMB):
        // Left Flipper: LMB / LT, Right Flipper: RMB / RT
        const leftFlipNow = Boolean(lmbNow || ltNow);
        InputState.leftFlipperPressed = leftFlipNow;
        InputState.leftFlipperJustPressed = Boolean((leftFlipNow && !_prevLeftFlipperPressed) || InputState.lmbJustPressed || InputState.ltJustPressed);
        _prevLeftFlipperPressed = leftFlipNow;

        const rightFlipNow = Boolean(rmbNow || rtNow);
        InputState.rightFlipperPressed = rightFlipNow;
        InputState.rightFlipperJustPressed = Boolean((rightFlipNow && !_prevRightFlipperPressed) || InputState.rmbJustPressed || InputState.rtJustPressed);
        _prevRightFlipperPressed = rightFlipNow;

        // Weapon/Shield aliases mirror symmetric pairs; actual flipper-item routing happens per equipped slot
        const weaponNow = Boolean(leftFlipNow || rightFlipNow);
        InputState.weaponPressed = weaponNow;
        InputState.weaponJustPressed = Boolean((weaponNow && !_prevWeaponPressed) || InputState.leftFlipperJustPressed || InputState.rightFlipperJustPressed);
        _prevWeaponPressed = weaponNow;

        const shieldNow = Boolean(rightFlipNow || leftFlipNow);
        InputState.shieldPressed = shieldNow;
        InputState.shieldJustPressed = Boolean((shieldNow && !_prevShieldPressed) || InputState.rightFlipperJustPressed || InputState.leftFlipperJustPressed);
        _prevShieldPressed = shieldNow;

        const dropLeftNow = Boolean(_keys.dropLeft || l3Now);
        InputState.dropLeftPressed = dropLeftNow;
        InputState.dropLeftJustPressed = Boolean(dropLeftNow && !_prevDropLeftPressed);
        _prevDropLeftPressed = dropLeftNow;

        const dropRightNow = Boolean(_keys.dropRight || r3Now);
        InputState.dropRightPressed = dropRightNow;
        InputState.dropRightJustPressed = Boolean(dropRightNow && !_prevDropRightPressed);
        _prevDropRightPressed = dropRightNow;

        // LT has same functionality as RT, RMB has same functionality as LMB
        InputState.chargePressed = (InputState.activeDevice === 'gamepad' && pad)
            ? Boolean(InputState.rtPressed || InputState.ltPressed)
            : Boolean(InputState.lmbPressed || InputState.rmbPressed);
        InputState.chargeJustPressed = Boolean(InputState.chargePressed && !_prevChargePressed);
        InputState.chargeJustReleased = Boolean(!InputState.chargePressed && _prevChargePressed);
        _prevChargePressed = InputState.chargePressed;
        InputState.cancelChargePressed = Boolean(InputState.lbPressed || InputState.mouse4Pressed);
        InputState.cancelChargeJustPressed = Boolean(InputState.cancelChargePressed && !_prevCancelChargePressed);
        _prevCancelChargePressed = InputState.cancelChargePressed;

        InputState.aPressed = Boolean(pad && padA);
        InputState.aJustPressed = Boolean(InputState.aPressed && !_prevAPressed);
        _prevAPressed = InputState.aPressed;

        InputState.dashJustPressed = Boolean(InputState.dashPressed && !_prevDashPressed);
        _prevDashPressed = InputState.dashPressed;

        return InputState;
    }

    function isMouseAimActive() {
        if (!_mouseAimActive) return false;
        const hasPlayer = Boolean(typeof player !== 'undefined' && player && player.isPlayer && !player.isDead);
        const _heldIsWeaponOnly = Boolean(hasPlayer && !player.heldDodgeball && (
            (player.heldWeapon && !player.heldWeapon.isDead && !player.heldWeapon.isBroken)
            || (player.heldItem && (player.heldItem.isWeapon || player.heldItem.category === 'weapon' || player.heldItem.category === 'trident' || player.heldItem.category === 'javelin'))
        ));
        const holdingDodgeball = Boolean(hasPlayer && (player.heldDodgeball || (player.heldItem && !_heldIsWeaponOnly)));
        if (holdingDodgeball) {
            const dbTimeout = (typeof mouseAimIdleTimeoutDodgeball !== 'undefined') ? _cfgNum(mouseAimIdleTimeoutDodgeball, MOUSE_AIM_IDLE_TIMEOUT_DODGEBALL_SEC, 0) : MOUSE_AIM_IDLE_TIMEOUT_DODGEBALL_SEC;
            return _mouseIdleTimer < dbTimeout - 1e-9;
        }
        if (_cursorAlpha <= 0.0) return false;
        const idleTimeout = (typeof mouseAimIdleTimeout !== 'undefined') ? _cfgNum(mouseAimIdleTimeout, MOUSE_AIM_IDLE_TIMEOUT_SEC, 0) : MOUSE_AIM_IDLE_TIMEOUT_SEC;
        if (_mouseIdleTimer >= idleTimeout - 1e-9) return false;
        return true;
    }

    attachEvents();

    return {
        state: InputState,
        DEFAULT_MOVE_DEADZONE,
        DEFAULT_AIM_DEADZONE,
        MOUSE_IDLE_DELAY_SEC,
        MOUSE_FADE_OUT_SEC,
        MOUSE_FADE_IN_SEC,
        MOUSE_AIM_IDLE_TIMEOUT_SEC,
        MOUSE_AIM_IDLE_TIMEOUT_DODGEBALL_SEC,
        WASD_SMOOTH_RATE,
        applyRadialDeadzone,
        getConnectedGamepad,
        setDeadzones,
        getDeadzones,
        isMouseAimActive,
        attachEvents,
        detachEvents,
        reset,
        poll
    };
}));
