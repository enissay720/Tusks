---
name: narwhale-dev-workflow
description: >-
  Project runbook for navigating, editing, adding settings/modules, and running
  scoped Node/Edge browser tests in Narwhale 1.4.4 cleanly on Windows PowerShell.
---

# Narwhale Development & Verification Workflow

## 1. Fast Code Location (Low Token Cost)
1. Read `ARCHITECTURE_INDEX.md` (~120 lines) to identify the exact file and primary symbols.
2. Search with `js/lib/` excluded (`.rgignore` handles default ripgrep exclusion).
3. Inspect only narrow 30–80 line slices (`StartLine` / `EndLine`).

## 2. Adding or Splitting Runtime Modules (`js/`)
Whenever adding, removing, or moving a `js/*.js` script:
1. Cut on verified symbol anchors (never stale line numbers) and carry over any closure-local constants/helpers; avoid hoisted `var` inside UMD factory closures.
2. Keep one-off refactor scripts inside the artifact `scratch/` directory, never the workspace root.
3. Update `js/script_manifest.js` (`MODULE_GROUPS`, `getFullSimScripts`, `getUnitFixScripts`, and `getIndexHtmlScripts`), matching `<script src="js/...">` tags in `index.html`, and `hotFilesNoBlur` in `tests/performance_suite.js` if extracting hot render paths.
4. Syntax-check first-party JS (`Get-ChildItem js -Recurse -File -Filter '*.js' | Where-Object { $_.FullName -notmatch '\\js\\lib\\' } | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit 1 } }`), regenerate `ARCHITECTURE_INDEX.md` (`npm run arch:index`), and run `node tests/test_pixi_modular_batching.js`.

## 3. Adding or Testing Settings UI Controls
1. Settings tabs are mounted into `#settingsTabsMount` by `js/settings_ui.js` (`_r` / `_c` helpers + `renderSettingsTabsHtml()`), loaded before `js/config.js`.
2. Register config keys via `ConfigRegistry.register(...)` in `js/config.js` and sync `default_config.json` (`resetToDefaults()` derives defaults directly from `R.register`).
3. Any Node test asserting Settings markup must check `ctx.indexHtml` or `renderSettingsTabsHtml()` (since static tabs are no longer in `index.html`).

## 4. Windows PowerShell & Scoped Test Execution
* Use `;` (with `if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }`) instead of `&&` when chaining PowerShell commands.
* For multi-line inline Node checks, pipe a single-quoted here-string (`@' ... '@ | node -`) rather than escaped `node -e "..."` strings.
* **Iterative domain checks** (1-line pass output):
  * `node tests/unit/dodgeball_fx_and_corpses.test.js --quiet`
  * `node tests/regression/suites_32_35_pixi_xp_perf.test.js --quiet`
  * `npm run test:quiet`
* **Final delivery gate**:
  * `node tests/run_all_tests.js` (spawns `performance_suite.js` with `--expose-gc`)
  * `node tests/check_browser_runtime.js` (for DOM, shader, or Pixi WebGL changes — inspect stdout/stderr for `[BROWSER EXCEPTION]` even if exit code is `0`)

## 5. Classic Movement Deprecation Rule
* **DO NOT** write, branch, or maintain functionality for **Classic Movement** in any new feature, bugfix, or refactor.
* Assume Advanced Movement (`isAdvancedControlMode() === true`) is the sole supported control scheme.
* Do not re-introduce movement-mode selection UI or fallback logic for classic controls.
