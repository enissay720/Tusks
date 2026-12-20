# Advanced Movement Mode: Custom KB/Mouse Cursor, WASD Smoothing & Controller Reticle Spec

## 1. Objective

Upgrade the keyboard/mouse experience and controller dodgeball reticle in **Advanced Movement Mode** so that:

1. **Custom In-Game Mouse Cursor:** Replaces the default OS cursor during active gameplay with a custom vector/sprite cursor styled after the **left-stick directional arrow** (cel-outlined, whale-color-matched), shaped like a standard mouse pointer at Windows cursor size, and darkening slightly on click.
2. **Idle Mouse Auto-Fade & Single-Input Fallback:** While `WASD` is actively pressed and the mouse hasn't moved for `0.5s`, the custom cursor fades out over `0.5s`. While hidden/faded out, the game treats the mouse as absent—matching controller "left-stick-only" movement/aim behavior. Moving the mouse fades it back in over `0.1s`.
3. **Fast WASD Directional Smoothing:** Smooths discrete 8-direction `WASD` input into fluid analog-like steering vectors (fast interpolation so it stays snappy, not sluggish).
4. **Controller Dodgeball Reticle Screen Clamping:** Ensures the dodgeball reticle in Advanced Movement Mode never leaves the visible screen bounds when using a controller.

---

## 2. Existing Architecture Integration Points

Based on `tusks_codebase_audit_2.log`, these changes integrate directly into existing input, movement, rendering, and reticle modules:

| File | Relevant Symbols | Role in Update |
| :--- | :--- | :--- |
| `js/input.js` | `InputState`, `_onMouseMove()`, `_onKeyDown()`, `_onKeyUp()`, `poll()`, `isMouseAimActive()` | Track mouse idle timer, cursor alpha/fade state, mouse button press state, and smoothed WASD vector. |
| `js/movement.js` | `isAdvancedControlMode()`, `resolvePlayerMovementIntent()`, `getDashVector()` | Consume the smoothed WASD vector and honor the faded-out mouse state as "no mouse aim" (left-stick-only fallback). |
| `js/pixi/pixi_overlay_manager.js` | `_ensureControllerIndicatorTextures()`, `_resolveWhaleArrowColorHex()`, `renderControllerIndicators()` | Reuse arrow color/outline styling to render the custom in-game mouse cursor with click-darken tinting and opacity. |
| `js/dodgeball/dodgeball_reticle.js` | `syncDodgeballSystemCursor()`, `getDodgeballReticleState()`, `_fillCursorArrowPoly()`, `renderPixiDodgeballReticle()` | Hide OS cursor when custom cursor is active; clamp controller reticle screen coordinates inside viewport bounds. |
| `tests/unit/advanced_movement_system.test.js` | `registerTests()` | Add unit coverage for mouse idle fade, mouse-absent fallback, WASD smoothing, and reticle screen clamping. |
| `tests/unit/dodgeball_reticle_and_catch.test.js` | `registerTests()` | Add unit coverage confirming controller dodgeball reticle never exits screen bounds. |

---

## 3. Feature Specifications

### A. Custom In-Game Mouse Cursor

* **Activation Scope:** Active during gameplay when `isAdvancedControlMode()` is `true` and UI modals/menus are closed (restore standard OS `default` cursor when settings menu, bootup wizard, or overlays are open).
* **OS Cursor Suppression:** Set canvas cursor style to `none` (extending `syncDodgeballSystemCursor()` or a shared cursor visibility helper in `js/pixi/pixi_overlay_manager.js`).
* **Visual Design:**
  * Matches the styling of the **left-stick direction arrow** (matching player whale color via `_resolveWhaleArrowColorHex(p)` with cel outline/border for contrast).
  * Shaped as a crisp **pointer / mouse cursor** silhouette with hotspot at the tip `(0, 0)`.
  * Sized to match a standard **Windows cursor** (approx. `18px–22px` height in CSS/logical pixels, scaled appropriately by DPR).
* **Click Feedback:**
  * Track primary/secondary mouse button state (`mouseDown`) in `InputState`.
  * While clicked, **darken the cursor hue/brightness slightly** (e.g., `~18%–22%` darker fill tint or luminance shift) and restore immediately on `mouseup` / `blur`.

### B. Mouse Idle Auto-Fade & "No Mouse" Fallback

#### State Timings
| Parameter | Value | Description |
| :--- | :--- | :--- |
| `MOUSE_IDLE_DELAY_SEC` | `0.5s` | Time without mouse movement while `WASD` is held before fading begins. |
| `MOUSE_FADE_OUT_SEC` | `0.5s` | Duration for cursor alpha to transition from `1.0` to `0.0`. |
| `MOUSE_FADE_IN_SEC` | `0.1s` | Duration for cursor alpha to transition back to `1.0` when the mouse moves. |

#### Behavior Rules
1. **Triggering Fade-Out:**
   * Increment `mouseIdleTimer` every frame when `mouseMovedThisFrame` is `false`.
   * If **any `WASD` key is held** and `mouseIdleTimer >= 0.5`, linearly decrease `cursorAlpha` at rate `dt / 0.5` down to `0.0`.
   * If `WASD` is released before fade completes, pause/hold or gently keep current state; if the mouse moves at any point, immediately reset `mouseIdleTimer = 0` and trigger fade-in.
2. **Triggering Fade-In:**
   * Whenever `_onMouseMove()` registers real pointer movement (`|dx| + |dy| > 0`), set `mouseIdleTimer = 0` and ramp `cursorAlpha` up at rate `dt / 0.1` to `1.0`.
3. **Mouse-Absent Fallback Logic:**
   * Update `isMouseAimActive()` in `js/input.js` to return `false` when `cursorAlpha <= 0.0` (or when `mouseIdleTimer >= 1.0` during active `WASD` input).
   * In `resolvePlayerMovementIntent()` (`js/movement.js`), when `isMouseAimActive()` is `false`, bypass mouse aim completely—the whale steers and faces purely along the smoothed `WASD` vector, matching controller **left-stick-only** behavior.

### C. Fast WASD Directional Smoothing

* **Problem:** Raw `WASD` keys snap immediately between 8 static angles ($0^\circ, 45^\circ, 90^\circ, \dots$), feeling rigid compared to analog stick steering.
* **Solution:** Maintain a smoothed keyboard movement vector `(smoothKeyX, smoothKeyY)` in `js/input.js`:
  * Compute raw target vector `(rawKeyX, rawKeyY)` normalized to length `1` (or `0` when no keys are held).
  * Interpolate quickly toward the target using frame-rate-independent exponential smoothing:
    $$\alpha = 1 - e^{-k \cdot \Delta t}$$
    with a snappy smoothing rate (e.g., $k \approx 18\text{–}24\text{ s}^{-1}$, settling ~95% in `~0.12s–0.16s`).
  * Smooth the **direction angle** via shortest-arc angular lerp (`lerpAngle` from `js/math.js`) when transitioning between held directions, while snapping cleanly to `0` once magnitude drops below a tiny epsilon (`< 0.01`) so the whale doesn't drift after keys are released.
* **Integration:**
  * Feed `(smoothKeyX, smoothKeyY)` into `InputState` during `poll()` when in Advanced Movement Mode so `resolvePlayerMovementIntent()` and `getDashVector()` both benefit automatically without altering controller analog stick curves.

### D. Controller Dodgeball Reticle Screen Clamping

* **Problem:** In Dodgeball under Advanced Movement Mode with a controller, the projected reticle position can drift off-screen near viewport edges or at high zoom.
* **Solution:** In `getDodgeballReticleState()` / `renderPixiDodgeballReticle()` (`js/dodgeball/dodgeball_reticle.js`):
  * When controller aim is active (and `isAdvancedControlMode()` is `true`), project the reticle's world position into **screen space**.
  * Clamp the screen coordinates inside a safe viewport margin (e.g., `margin = Math.max(16, reticleRadius)`):
    * `screenX = clamp(screenX, margin, width - margin)`
    * `screenY = clamp(screenY, margin, height - margin)`
  * Convert the clamped screen position back to world coordinates (if needed for rendering layers or dashed trajectory endpoint alignment) so the reticle sprite **always remains fully visible inside the screen**.

---

## 4. Verification & Test Plan

1. **Cursor Fade Timing (`tests/unit/advanced_movement_system.test.js`):**
   * Hold `W` with no mouse movement for `0.49s` $\rightarrow$ assert `cursorAlpha === 1.0`.
   * Advance to `0.75s` total $\rightarrow$ assert `cursorAlpha ≈ 0.5`.
   * Advance to `1.0s` total $\rightarrow$ assert `cursorAlpha === 0.0` and `isMouseAimActive() === false`.
   * Emit a mouse move event and advance `0.05s` $\rightarrow$ assert `cursorAlpha ≈ 0.5`; advance `0.1s` $\rightarrow$ assert `cursorAlpha === 1.0` and `isMouseAimActive() === true`.
2. **Mouse-Absent Fallback:**
   * Verify `resolvePlayerMovementIntent()` matches left-stick-only facing/movement once `cursorAlpha === 0.0` even if the last mouse coordinate was in the opposite direction.
3. **Click Darken State:**
   * Verify `mouseDown` toggles on `mousedown`/`mouseup`/`blur` and switches cursor render tint to the darkened variant.
4. **WASD Directional Smoothing:**
   * Transition from `D` (`0°`) to `W` (`-90°`); verify intermediate ticks produce angles strictly between `0°` and `-90°` and converge within `~0.16s`.
5. **Controller Reticle Clamping (`tests/unit/dodgeball_reticle_and_catch.test.js`):**
   * Place player near each viewport edge and aim outward with a mock gamepad; assert final rendered reticle `(screenX, screenY)` stays strictly within `[margin, width - margin]` and `[margin, height - margin]`.