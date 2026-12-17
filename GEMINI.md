# Narwhale Development Guidelines

## Rendering Architecture
- **PixiJS (WebGL) Exclusive for Visuals**: Target PixiJS WebGL for all graphics, shaders, visual effects, filters, particles, and rendering polish.
- **Zero Canvas 2D Architecture**: Strictly 100% Pure PixiJS WebGL architecture with zero Canvas 2D (`#gameCanvas`, `getContext('2d')`, `OffscreenCanvas`, `PIXI.Text` 2D canvas text, or dual `.draw(ctx)` fallbacks).
- **Zero-Allocation Manager Caching**: Pixi rendering managers (`pixi_entity_manager.js`, `pixi_prop_manager.js`, `pixi_ragdoll_manager.js`) must never allocate `new Set()` or iterator objects (`.entries()`) on hot per-frame update cycles. Reusable instance sets (`this._seenSet.clear()`) must be used for visible/alive object pruning.

## Low-End Hardware & Integrated GPU Optimization Standards
- **Global 1x Resolution (DPR 1.0 Standard)**: The game strictly renders at 1x resolution globally no matter what (`devicePixelRatio` and Pixi backbuffer resolution strictly clamp to `1.0` across all hardware, discrete GPUs, integrated GPUs, laptops, and high-DPI displays). Never allocate > 1.0 DPR render targets or backbuffers globally to eliminate fill-rate and memory bus saturation.
- **Nested FBO Scissoring & Open-Water Bypass**: Never assign full-screen viewport bounds (`0, 0, width, height`) to intermediate container filters (e.g. `propLayer`). Always compute tight screen-space bounding boxes enclosing only visible geometry (`filterArea = _clampedRect`), and completely decouple filters (`layer.filters = null; layer.filterArea = null;`) when zero target entities are visible.
- **Pure GPU Procedural Textures**: Generate reusable procedural textures strictly on GPU via `PixiUtils.createRadialTexture`, `PixiUtils.createSolidTexture`, `PixiUtils.bakeGraphicsTexture`, `PIXI.Texture.fromBuffer`, and `PIXI.RenderTexture` rather than HTML5 2D canvases or `OffscreenCanvas`. Always initialize explicit target dimensions (`width`, `height`, `resolution: 1`) on every `RenderTexture` allocation.
- **Node.js 21+ Global Navigator Mocking Invariant**: In unit, regression, and performance test suites running under Node.js 21+, `global.navigator` is a read-only getter on `globalThis`. Never mock via direct assignment (`global.navigator = ...`); always use `Object.defineProperty(global, 'navigator', { value: ..., configurable: true })` to prevent silent mocking failures.

## Shader & Visual FX Design Standards
- **Pure Energy & Fluid Aesthetics**: Avoid 8-bit, blocky, quantized, or pixelated effects (avoid `floor()` noise coordinates and hard jagged cutouts).
- **Continuous Plasma & Bloom**: When entities dissolve or transform, use smooth Hermite cubic noise, multi-octave Fractional Brownian Motion (fBm), incandescent core heating, smoothstep vaporization thresholds, and continuous-wave optical sparkle flares.
- **Palette Integrity**: Always preserve signature rhythmic color pulsations and glowing palettes (e.g., XP orb emerald, lime, and gold).

## Visual Feedback & UI Design Standards
- **No Overhead Entity Text Popups**: Never author or render floating text popups or overhead text labels hovering above whales, mines, obstacles, or entities in world space (e.g., "Shielded", "Armed", "+1 HP", "+Speed", "Deposit Lost"). All combat feedback, shielding, state changes, and impacts must be conveyed purely through fluid WebGL shaders, luminous visual effects, audio cues, and dedicated screen-space HUD telemetry.
- **Robo Fuel Tank Telemetry**: The fuel tank overlay for Robos must only fade out when fully replenished (at 100% fuel) after the 2.0s idle threshold. While fuel is recharging (< 100%), the tank must remain visible.

## Organic Whale Eye & Facial Expression Standards
- **Borderless Eye Shapes Without Outlines**: Organic whale eyes must remain completely borderless without dark outer stroke outlines (`lineStyle()`), detached floating eyebrow lines, or internal eyelid cut lines slicing through the eyeball.
- **Shape-Morphing Sclera Geometry**: Facial expressions must be conveyed strictly through the silhouette geometry of the filled white sclera (`NORMAL` round circle, `DAZED` drooping half-circle dome, `ATTACK_DASH` aggressive inward-slanted polygon, `NEUTRAL_DASH` narrowed horizontal slit, `RMB_DASH` asymmetric alert slit, `CRY` sad arched dome), dynamic clamped pupil tracking, bloodshot capillary veins, and radiant cyan tear streams.

## Simulation & Physics Loop Performance Standards
- **AABB Broadphase Pruning Before Heavy Geometry**: Always prune line-segment intersection, distance calculations, and collision tests with coarse Axis-Aligned Bounding Box (AABB) or Manhattan delta rejections before calculating expensive `Math.hypot()`, square roots, trigonometric functions, or segment intersections.
- **Zero-Allocation Inner Tick Loops**: Do not allocate temporary objects or arrays (`.sort()`, `filter()`, `map()`, `new Array()`, `[]`, or inline closures) inside hot per-frame entity update loops (AI targeting, fauna collision, XP orb collection, particle generation). Use reusable static scratch arrays, typed arrays, or direct index tracking.
- **Per-Frame Caching for Redundant Queries**: Cache expensive spatial or threat queries per tick (e.g., AI threat lists queried across multiple dodge/targeting subroutines) using tick timestamps/counters (`bot.updateTick`) rather than recomputing multiple times within the same frame.
- **Spatial Index Lifecycle & Zero Rebuild Duplication**: Dynamic spatial indices (such as RBush) must never be reconstructed multiple times per frame or instantiated with `new` on hot tick loops. Reuse instance collections via `.clear()` and bulk-load pre-allocated scratch pools.
- **Offscreen Fauna Boids & Kinematics Culling**: Offscreen fauna (ambient fish and crabs) must bypass expensive boids schooling algorithms, predator sensing, and food searches, utilizing simplified linear translation outside the active viewport.
- **Full 60 FPS Visual Parity**: All visible whales must maintain full 60 FPS rasterization and spine animation updates without interleaving or frame skipping, ensuring bot physics and body kinematics look identical in smoothness to the player.

## AI Navigation & Hazard Differentiation Standards
- **Idle vs Armed Hazard Differentiation**:
  - *Idle Hazards (e.g. unactivated naval mines)*: Apply subtle tangential steering deflection in the lookahead cone without overriding macro tasks (combat engagement, mineral deposit harvesting, defender orbits, or wandering). Never trigger panic flee or clear `aiTarget`.
  - *Activated Lethal Hazards (e.g. armed mines with ticking fuse)*: Immediately overrule macro tasks: set `aiState = 2` (flee), clear `aiTarget`, steer outward away from blast radius, and execute emergency evasive dash sprint if within critical proximity and charges/fuel are available.

## Architecture & Codebase Integrity
- **No Orphaned Wrappers or Redundant Fallbacks**: Do not reintroduce uncalled singleton wrappers (`world.js`, `render_bridge.js`, `spatial_grid.js`, `fauna_manager.js`) or duplicate math utilities across files. Use centralized `js/math.js` (including color helpers) and retain `js/event_bus.js` (`GameEvents`), which is actively emitted by combat/projectile modules.
- **Manifest, HTML, Audit & Index Lockstep**: Whenever adding, removing, renaming, splitting, or reordering any file in `js/`, update `js/script_manifest.js` (`MODULE_GROUPS`, `getFullSimScripts`, `getUnitFixScripts`, `getIndexHtmlScripts`), sync `<script>` tags in `index.html`, update `hotFilesNoBlur` in `tests/performance_suite.js` when extracting hot renderers, and run `npm run arch:index` to refresh `ARCHITECTURE_INDEX.md` (verified by `tests/test_pixi_modular_batching.js`).
- **UMD & Submodule Scoping Invariant**: Never declare `var GlobalName = ... require(...) ...` inside UMD factory IIFEs (function-scoped `var` hoisting shadows `globalThis` in browser/VM builds); pass dependencies as factory arguments and explicitly copy or share closure constants/helpers (`MAX_SPINE_NODES`, `hexToNumber`, `_normalizeAngle`) across split extension files.
- **Schema-Rendered Settings UI**: Settings tabs inside `#settingsWindow` are mounted at runtime by `js/settings_ui.js` (`renderSettingsTabsHtml()`). Automated tests asserting Settings DOM IDs or attributes must inspect rendered HTML (`ctx.indexHtml` / `renderSettingsTabsHtml()`), not raw `index.html` alone.
- **Isolated Test State & GC Determinism**: New tests in `tests/unit/*.test.js` or `tests/regression/*.test.js` must initialize their own mode, `player`, `entities`, and viewport globals cleanly for standalone execution. Run `tests/performance_suite.js` via `npm run test:perf` (`--expose-gc`) or `node tests/run_all_tests.js` so `Audit 8` measures true retained heap growth rather than uncollected V8 nursery buffers.

## Developer & AI Efficiency Standards
- **Index-First Navigation & Vendor Exclusion**: Check `ARCHITECTURE_INDEX.md` before grepping `js/` or `tests/`, and ensure text searches exclude `js/lib/` (`.rgignore`).
- **Scoped & Quiet Test Execution**: Never run full verbose suites during iterative debugging. Prefer running the relevant domain test file directly with `--quiet` (e.g. `node tests/unit/dodgeball_fx_and_corpses.test.js --quiet`) or `--concise -g <id>`, using `node tests/run_all_tests.js` (`+ node tests/check_browser_runtime.js` for UI/render edits) for final verification.
- **Narrow Line-Range File Inspection**: Never execute full-file reads on files exceeding 200 lines (`js/config.js`, `js/main.js`, `js/pixi/pixi_entity_manager.js`, `js/tuskRenderer.js`, etc.). Locate symbols first via `ARCHITECTURE_INDEX.md` or targeted search, then read only the contiguous 30–80 line block via `StartLine`/`EndLine`.
- **Surgical In-Place Edits**: Always apply modifications using narrow, exact targets via string replacement (`edit_file`). Never rewrite whole files (`write_file`) for localized changes.
- **Terse Explanations & Hyperlinked References**: Maintain concise responses. Avoid reprinting large blocks of unchanged boilerplate code; reference exact line ranges using clickable markdown links ([`file.js`](file:///...#L1-L10)).
- **Active Context Hygiene**: Suggest or trigger `/compact` immediately after resolving image- or screenshot-dependent tasks to purge heavy vision tokens from active context.
- **Clarification Before Speculative Deep Work**: If user intent or requirements are unclear, ambiguous, or prompted without explicit instructions, never speculate or embark on time-consuming, complex, or game-changing visual/mechanical modifications. Stop and ask the user directly for clarification first.


