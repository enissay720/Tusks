# Automatic Configuration & Preferences Persistence Spec

## 1. Objective
Ensure the game automatically remembers **every** user configuration choice across browser sessions via `localStorage`, eliminating the need to manually re-select options on every launch or re-export JSON configs. Specifically, this covers:

1. **Bootup Preferences Wizard (Initial Main Menu Choices):** UI theme, menu background theme, ground theme, effects toggle, and control mode.
2. **Per-Level / Per-Mode AI Counts:** Bot counts for FFA, Friendly/Enemy TDM, and any other mode-specific AI sliders.
3. **All Registry & DOM Config Controls:** Every variable and DOM input discovered by `ConfigRegistry` in `js/config.js` (and mirrored in `default_config.json`).

---

## 2. Existing Architecture Integration Points
Based on `tusks_codebase_audit.log`, the codebase already has centralized config and UI modules we should extend rather than duplicating logic:

| File | Relevant Symbols | Role in Persistence |
| :--- | :--- | :--- |
| `js/config.js` | `register()`, `discoverDOMInputs()`, `exportAll()`, `importAll(cfg)`, `resetToDefaults()` | Source of truth for serializing and restoring all variables, `domControls`, and `currentMode`. |
| `js/ui_themes_wizard.js` | `applyUITheme()`, `applyMenuBgTheme()`, `applyGroundTheme()`, `applyEffectsTheme()`, `applyControlMode()`, `initBootupWizard()`, `closeBootupWizard()` | Handles initial bootup menu selections and applies visual/control themes. |
| `js/ui_mode_controls.js` | `setGameMode(mode)`, `setMapSize(size, activeBtn, isForced)`, `syncBotsFFA(val)`, `syncFriendlyTDM(val)`, `syncEnemyTDM(val)` | Manages active mode, map size, and AI count sliders per mode/level. |
| `js/ui.js` | `updateAiDifficulty(val)`, `bindAdvSlider()`, `_bindCheck()`, `_bindChecks()` | Handles general settings tab controls and AI difficulty. |
| `js/main.js` | `initGame()`, `startApplication()` | Orchestrates startup sequence; must hydrate saved state *before* initializing the bootup wizard or spawning the first match. |
| `js/settings_ui.js` | `mountSettingsTabsUI()` | Renders the settings DOM inputs so `discoverDOMInputs()` can bind to them. |

---

## 3. Storage Schema (`localStorage`)
Store a single versioned JSON payload under a dedicated key (e.g., `narwhale_auto_config_v1`) to keep reads/writes atomic and avoid key sprawl.

```json
{
  "schemaVersion": 1,
  "updatedAt": 1734729165000,
  "bootupCompleted": true,
  "bootupChoices": {
    "uiTheme": "pretty",
    "menuBgTheme": "sand",
    "groundTheme": "sand",
    "effectsEnabled": true,
    "controlMode": "advanced"
  },
  "modeState": {
    "currentMode": "tdm",
    "mapSize": "medium",
    "aiByMode": {
      "ffa": { "bots": 8 },
      "tdm": { "friendly": 4, "enemy": 5 },
      "dodgeball": { "friendly": 3, "enemy": 3 },
      "harvest": { "bots": 6 },
      "infection": { "bots": 8 }
    }
  },
  "registrySnapshot": {
    "variables": {},
    "domControls": {}
  }
}
```

### Design Rules
* **Safe Fallback & Versioning:** Wrap all `localStorage.getItem` / `setItem` / `JSON.parse` calls in `try/catch` (handles private browsing, quota errors, or corrupted JSON). If `schemaVersion` mismatches or parsing fails, fall back cleanly to `default_config.json`.
* **Merge, Don't Overwrite:** On load, merge saved keys on top of `default_config.json` defaults so newly added config variables in future updates still receive their default values.

---

## 4. Core Requirements

### A. Remember Initial Main Menu / Bootup Wizard Choices
* Whenever any of the following setters in `js/ui_themes_wizard.js` is called, update `bootupChoices` and trigger a save:
  * `applyUITheme(theme)`
  * `applyMenuBgTheme(theme)`
  * `applyGroundTheme(theme)`
  * `applyEffectsTheme(enabled)`
  * `applyControlMode(mode)`
* When the user finishes or closes the wizard via `closeBootupWizard()`, persist `bootupCompleted: true`.
* On subsequent app boots in `initBootupWizard()` (`js/ui_themes_wizard.js`):
  * Automatically apply the saved `bootupChoices` immediately so there is no flash of the default theme.
  * Keep the wizard pre-populated with those saved choices if the user manually re-opens it via `openBootupWizard()`.
  * Do **not** force the wizard modal on boot if `bootupCompleted === true` (optional setting in Settings UI if users want to re-run it).

### B. Remember AI Count Choices Per Level / Mode
* Extend `js/ui_mode_controls.js` so `syncBotsFFA(val)`, `syncFriendlyTDM(val)`, and `syncEnemyTDM(val)` write to `modeState.aiByMode[currentMode]` (in addition to updating the live UI/config) and schedule a save.
* When `setGameMode(mode)` is called:
  1. Update `currentMode`.
  2. Look up `modeState.aiByMode[mode]`.
  3. If saved counts exist for that mode, restore them into the DOM sliders and simulation variables via the existing sync helpers (without overwriting the saved values with defaults).
* Likewise, persist `mapSize` inside `setMapSize(size, activeBtn, isForced)` whenever `!isForced`.

### C. Automatically Remember Every Config Choice
* Leverage `ConfigRegistry.exportAll()` and `ConfigRegistry.importAll(cfg)` in `js/config.js` as the universal serialization layer:
  * **Auto-Save Hook:** Attach a debounced `saveAutoConfig()` (e.g., `150ms–250ms` debounce) to:
    * Delegated `input` and `change` events on the mounted settings container (`mountSettingsTabsUI()`).
    * `bindAdvSlider()`, `_bindCheck()`, `_bindChecks()`, and `updateAiDifficulty()` in `js/ui.js`.
    * Theme, mode, map size, and AI count setters listed above.
  * **Flush on Exit:** Register a `beforeunload` (and `visibilitychange` when `document.hidden`) listener to immediately flush any pending debounced save so rapid changes right before closing the tab are never lost.
  * **Reset Behavior:** Update `ConfigRegistry.resetToDefaults()` to clear `narwhale_auto_config_v1` (or overwrite it with defaults and set `bootupCompleted: false` if a full reset is intended) and re-sync all DOM elements.

---

## 5. Startup Hydration Order (`js/main.js`)
To prevent race conditions between `default_config.json`, DOM inputs, and Pixi/theme initialization:

1. **Mount Settings DOM:** Ensure `mountSettingsTabsUI()` and `ConfigRegistry.discoverDOMInputs()` have run so all element IDs exist.
2. **Load Defaults:** Load baseline defaults from `default_config.json`.
3. **Hydrate `localStorage`:** Read `narwhale_auto_config_v1` and merge over defaults.
4. **Apply `importAll()`:** Call `ConfigRegistry.importAll(snapshot)` so all variables and DOM controls reflect saved values (guarding against triggering an unnecessary save loop during hydration with an `_isHydrating` flag).
5. **Apply Bootup Choices & Mode State:** Apply saved themes/control mode (`applyUITheme`, `applyMenuBgTheme`, `applyGroundTheme`, `applyEffectsTheme`, `applyControlMode`), then restore `currentMode`, `mapSize`, and `aiByMode[currentMode]`.
6. **Initialize Game:** Proceed with `initGame()` and `initBootupWizard()`.

---

## 6. Verification & Test Plan
Extend existing regression coverage in `tests/regression/suites_12_16_ui_config.test.js` (Suite 13: *Config Registry, Default Config, Revert to Default & Theme Persistence*) using the mock `localStorage` already provided in `tests/helpers/vm_harness.js`:

1. **Bootup Persistence Test:** Call `applyUITheme`, `applyMenuBgTheme`, `applyGroundTheme`, `applyEffectsTheme`, `applyControlMode`, and `closeBootupWizard()`. Reload context and assert all five choices and `bootupCompleted: true` are restored.
2. **Per-Mode AI Count Test:** Set `ffa` bots to `12`, switch to `tdm`, set friendly to `5` and enemy to `7`, switch back to `ffa` and assert bots restore to `12`, then switch back to `tdm` and assert `5` / `7`.
3. **Generic Config Round-Trip Test:** Mutate arbitrary registered variables/DOM controls via `exportAll()` / `saveAutoConfig()`, re-create the sandbox with the same `localStorage`, hydrate, and verify `exportAll()` matches the saved values.
4. **Corrupted Storage Fallback Test:** Seed invalid JSON into `narwhale_auto_config_v1`, hydrate, and assert no exception is thrown and `default_config.json` values remain intact.
5. **Reset Test:** Call `ConfigRegistry.resetToDefaults()` and assert `localStorage` is cleared/reset and UI controls revert to default values.