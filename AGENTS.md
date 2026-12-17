# Tusks Agent & Development Guide

## Navigation & Token Efficiency
- **Index first**: Read `ARCHITECTURE_INDEX.md` (~128 lines) to locate modules and symbols before searching `js/` or `tests/`. Exclude `js/lib/` (`.rgignore` / `:!js/lib`).
- **Narrow reads**: Never read files > 200 lines in full. Locate the symbol first, then read a 30–80 line range (`StartLine`/`EndLine`).
- **Surgical edits**: Modify files in place with targeted replacements; never rewrite whole files for localized changes.
- **Scoped tests first**: Iterate with `--quiet` or `--concise -g <id>` (e.g., `node tests/unit/dodgeball_fx_and_corpses.test.js --quiet`). Run `node tests/run_all_tests.js` (+ `node tests/check_browser_runtime.js` for UI/render/shader changes) only as the final gate.
- **Windows PowerShell**: Use `;` (checking `$LASTEXITCODE` / `$?`) instead of `&&` or `||`.
- **Context hygiene**: Run or recommend `/compact` after image- or screenshot-heavy debugging.

## Architecture & Module Lockstep
- **When adding, removing, renaming, or splitting `js/` files**:
  1. Update `js/script_manifest.js` (`MODULE_GROUPS`, `getFullSimScripts`, `getUnitFixScripts`, `getIndexHtmlScripts`).
  2. Sync `<script>` tags in `index.html`.
  3. Update `hotFilesNoBlur` in `tests/performance_suite.js` if extracting hot render paths.
  4. Run `npm run arch:index` to refresh `ARCHITECTURE_INDEX.md` (verified by `tests/test_pixi_modular_batching.js`).
- **UMD scoping**: Never declare `var GlobalName = ...` inside UMD factory IIFEs; pass dependencies as factory arguments and share constants/helpers explicitly across split files.
- **No duplicate/orphaned utilities**: Keep shared math and color helpers in `js/math.js` and retain `js/event_bus.js` (`GameEvents`). Do not reintroduce uncalled singleton wrappers.
- **Schema-rendered Settings UI**: Settings tabs inside `#settingsWindow` mount at runtime via `js/settings_ui.js` (`renderSettingsTabsHtml()`). Tests asserting Settings DOM IDs or attributes must inspect rendered HTML (`ctx.indexHtml` / `renderSettingsTabsHtml()`), not raw `index.html`.

## Rendering & GPU Standards
- **100% Pure PixiJS WebGL**: Zero Canvas 2D (`#gameCanvas`, `getContext('2d')`, `OffscreenCanvas`, `PIXI.Text`, or dual `.draw(ctx)` fallbacks).
- **Global 1x DPR**: Clamp `devicePixelRatio` and Pixi backbuffer resolution to `1.0` across all displays and GPUs.
- **Tight FBO scissoring & open-water bypass**: Never assign full-screen bounds to container filters (`propLayer`). Compute tight screen-space `filterArea` bounds around visible geometry, and set `layer.filters = null; layer.filterArea = null;` when zero target entities are visible.
- **GPU procedural textures**: Generate textures via `PixiUtils` (`createRadialTexture`, `createSolidTexture`, `bakeGraphicsTexture`), `PIXI.Texture.fromBuffer`, or `PIXI.RenderTexture` with explicit `width`, `height`, and `resolution: 1`.
- **Visual & UI standards**:
  - Use smooth continuous shaders/fBm/plasma/bloom (no blocky `floor()` quantization).
  - Never render overhead floating text popups above entities in world space; convey feedback via shaders, VFX, audio, and screen-space HUD.
  - Keep Robo fuel tank HUD visible while recharging (< 100%); fade out only at 100% after the 2.0s idle threshold.
  - Keep organic whale eyes borderless (`NORMAL`, `DAZED`, `ATTACK_DASH`, `NEUTRAL_DASH`, `RMB_DASH`, `CRY`) without stroke outlines, detached eyebrows, or internal eyelid cut lines.

## Simulation, AI & Test Invariants
- **Zero-allocation hot loops**: Never allocate `new Set()`, `.entries()`, `.sort()`, `.filter()`, `.map()`, `[]`, or inline closures inside per-frame entity update or Pixi manager loops. Reuse scratch arrays and sets (`this._seenSet.clear()`).
- **Broadphase & caching**: Prune collisions with AABB/Manhattan checks before `Math.hypot()` or segment intersections; cache per-tick AI queries (`bot.updateTick`); reuse spatial indices via `.clear()`; cull offscreen fauna boids; keep 60 FPS visual/spine parity for visible whales.
- **Hazard differentiation**: Idle mines apply gentle tangential deflection without overriding macro AI tasks; armed mines immediately trigger `aiState = 2` (flee), clear `aiTarget`, and dash away when critical.
- **Node 21+ `navigator` mocking**: Mock via `Object.defineProperty(global, 'navigator', { value: ..., configurable: true })`, never direct `global.navigator = ...`.
- **Isolated tests & GC determinism**: Initialize standalone state in `tests/unit/*.test.js` and `tests/regression/*.test.js`; run `tests/performance_suite.js` via `npm run test:perf` (`--expose-gc`) or `node tests/run_all_tests.js`.
