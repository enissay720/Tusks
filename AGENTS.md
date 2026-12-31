# Tusks Agent & Development Guide

> Procedural runbooks (module splits, Settings UI wiring, Windows PowerShell test commands) live in `.agents/skills/narwhale-dev-workflow/SKILL.md`. Read it when adding/splitting modules, modifying Settings tabs, or running verification.

## Navigation & Token Efficiency
- **Index first**: Read `ARCHITECTURE_INDEX.md` (auto-generated via `npm run arch:index`) for file sizes and `Symbol:Line` anchors before searching `js/` or `tests/`. `.rgignore` excludes `js/lib/`, `backups/`, `css/tailwind.min.css`, and `PIXI_VS_CANVAS_AUDIT.txt`.
- **Narrow reads & surgical edits**: Never read files > 200 lines in full; read targeted 30–80 line ranges and edit in place.
- **Reuse before creating**: Check existing helpers, pools, and FX palettes (`js/math.js`, `js/event_bus.js`, `PixiUtils`) before adding new ones.
- **Verification**: Run `npm test` (`tests/run_all_tests.js`). Run `npm run test:browser` (`tests/check_browser_runtime.js`) for UI/render/shader changes. Never add tests or restore `backups/deprecated_tests/` unless asked.
- **Windows PowerShell**: Chain with `;` (checking `$LASTEXITCODE` / `$?`), not `&&` or `||`. Recommend `/compact` after image-heavy debugging.

## Hard Architecture & Rendering Invariants
- **100% Pure PixiJS WebGL**: Zero Canvas 2D (`#gameCanvas`, `getContext('2d')`, `OffscreenCanvas`, `PIXI.Text`, or dual `.draw(ctx)` fallbacks).
- **Global 1x DPR**: Clamp `devicePixelRatio` and Pixi backbuffer resolution to `1.0`.
- **Tight FBO scissoring**: Never assign full-screen bounds to container filters (`propLayer`); compute tight screen-space `filterArea` bounds and set `filters = null; filterArea = null;` when zero target entities are visible.
- **GPU procedural textures**: Use `PixiUtils` (`createRadialTexture`, `createSolidTexture`, `bakeGraphicsTexture`), `PIXI.Texture.fromBuffer`, or `PIXI.RenderTexture` with explicit `width`, `height`, and `resolution: 1`.
- **Visual/FX**: Smooth continuous shaders/fBm/plasma/bloom (no blocky `floor()` quantization). No world-space floating text popups above entities. Follow explicit playback arrows on FX sheets and match existing FX hex palettes unless told otherwise.
- **UMD scoping**: Never declare `var GlobalName = ...` inside UMD factory IIFEs; pass dependencies as factory args.
- **Schema-rendered Settings UI**: Add toggles/sliders in `js/settings_ui.js` (`renderSettingsTabsHtml()`), not raw `index.html`.
- **Module lockstep**: When adding/splitting/removing `js/` files, update `js/script_manifest.js`, sync `<script>` tags in `index.html`, and run `npm run arch:index`.

## Simulation, Input, AI & Test Invariants
- **Input / movement separation**: Polling, deadzones, and device switching stay in `js/input.js`; `js/movement.js` consumes the normalized input state as config-driven multipliers (forward/strafe/reverse via `moveDir · facingDir`).
- **Zero-allocation hot loops**: No `new Set()`, `.entries()`, `.sort()`, `.filter()`, `.map()`, `[]`, or inline closures in per-frame update or Pixi render loops. Reuse scratch arrays/sets (`.clear()`).
- **Broadphase & caching**: Prune with AABB/Manhattan before `Math.hypot()` or segment checks; cache per-tick AI queries (`bot.updateTick`); reuse spatial indices via `.clear()`; cull offscreen fauna boids.
- **Hazard differentiation**: Idle mines gently deflect without overriding macro AI; armed mines immediately trigger `aiState = 2` (flee), clear `aiTarget`, and dash away when critical.
- **Node 21+ `navigator` mock**: Use `Object.defineProperty(global, 'navigator', { value: ..., configurable: true })`.
- **Browser checks**: Use `pathToFileURL`, auto-detect Edge/Chrome, poll CDP `/json` readiness, and exit non-zero on `[BROWSER EXCEPTION]`.

## Classic Movement Deprecation
- **DO NOT** write, branch, or maintain **Classic Movement** in any feature, bugfix, or refactor. Assume Advanced Movement (`isAdvancedControlMode() === true`) is the sole control scheme; do not re-introduce movement-mode UI or fallbacks.
