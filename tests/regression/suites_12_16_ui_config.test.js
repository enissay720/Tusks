const { runRegressionModules, createRegressionSandbox } = require('../helpers/vm_harness');

function registerSuites(ctx) {
    const { vm, sandbox, assert, assertEqual, assertWithin, fs, path, rootDir, jsDir, mockCtx, canvasCalls, dummyElem, getMockElement } = ctx;
    console.log('\n[Suite 12: UI Themes & Bootup Preferences Wizard]');
    const themeTests = vm.runInContext(`
      // 1. Universal Cobblestone & Sea UI Theme enforcement
      applyUITheme('pretty');
      const isPrettyActive = (uiTheme === 'pretty');
      
      applyUITheme('classic');
      const isPrettyEnforced = (uiTheme === 'pretty');

      // 2. Ground Theme switching
      applyGroundTheme('sand');
      const isSandFloorActive = (arenaTheme === 'sand_light');

      applyGroundTheme('blank');
      const isBlankFloorActive = (arenaTheme === 'default');

      // 3. Effects Theme toggling
      applyEffectsTheme(false);
      const effectsDisabled = (!siltDisturbanceEnabled && !dashBubblesEnabled);

      applyEffectsTheme(true);
      const effectsEnabled = (siltDisturbanceEnabled && dashBubblesEnabled);

      ({
        isPrettyActive,
        isPrettyEnforced,
        isSandFloorActive,
        isBlankFloorActive,
        effectsDisabled,
        effectsEnabled
      });
    `, sandbox);

    assert(themeTests.isPrettyActive, 'applyUITheme("pretty") activates the pretty mossy cobblestone theme');
    assert(themeTests.isPrettyEnforced, 'applyUITheme enforces pretty cobblestone/sea theme universally');
    assert(themeTests.isSandFloorActive, 'applyGroundTheme("sand") activates the sand seabed floor');
    assert(themeTests.isBlankFloorActive, 'applyGroundTheme("blank") activates the minimalist oceanic grid floor');
    assert(themeTests.effectsDisabled, 'applyEffectsTheme(false) disables silt disturbance and bubble streams');
    assert(themeTests.effectsEnabled, 'applyEffectsTheme(true) enables silt disturbance and bubble streams');

    // --- SUITE 13: Config Registry, Default Config, Revert to Default & Theme Persistence ---
    console.log('\n[Suite 13: Config Registry, Default Config, Revert to Default & Theme Persistence]');
    const configTests = vm.runInContext(`
      const ConfigRegistry = window.ConfigRegistry;
      // 1. Export contains theme variables
      const exported = ConfigRegistry.exportAll();
      const hasUITheme = exported.variables.uiTheme !== undefined;
      const hasArenaTheme = exported.variables.arenaTheme !== undefined;
      const hasDecor = exported.variables.ambientDecorEnabled !== undefined;
      const hasAiDiff = exported.variables.aiDifficulty !== undefined;

      // 2. Import applies theme and AI difficulty
      ConfigRegistry.importAll({
        variables: {
          uiTheme: 'pretty',
          arenaTheme: 'sand_dark',
          aiDifficulty: 'simple'
        }
      });
      const importAppliedUI = (uiTheme === 'pretty');
      const importAppliedArena = (arenaTheme === 'sand_dark');
      const importAppliedAiDiff = (aiDifficulty === 'simple');

      // 3. Reset to Defaults restores baseline values
      const defaultPayload = ConfigRegistry.resetToDefaults();
      const resetUI = (uiTheme === 'pretty');
      const resetArena = (arenaTheme === 'sand_light');
      const resetAiDiff = (aiDifficulty === 'advanced');
      const resetHasVersion = (defaultPayload.version === '1.4.4');

      // 4. AI Difficulty synchronization
      let aiSyncWorks = false;
      if (typeof updateAiDifficulty === 'function') {
        updateAiDifficulty('simple');
        const syncSimple = (aiDifficulty === 'simple');
        updateAiDifficulty('advanced');
        const syncAdv = (aiDifficulty === 'advanced');
        aiSyncWorks = syncSimple && syncAdv;
      }

      ({
        hasUITheme,
        hasArenaTheme,
        hasDecor,
        hasAiDiff,
        importAppliedUI,
        importAppliedArena,
        importAppliedAiDiff,
        resetUI,
        resetArena,
        resetAiDiff,
        resetHasVersion,
        aiSyncWorks
      });
    `, sandbox);

    assert(configTests.hasUITheme && configTests.hasArenaTheme && configTests.hasDecor && configTests.hasAiDiff, 'ConfigRegistry.exportAll() includes all Theme menu and AI difficulty options');
    assert(configTests.importAppliedUI && configTests.importAppliedArena && configTests.importAppliedAiDiff, 'ConfigRegistry.importAll() applies theme and AI difficulty configurations');
    assert(configTests.resetUI && configTests.resetArena && configTests.resetAiDiff && configTests.resetHasVersion, 'ConfigRegistry.resetToDefaults() successfully restores baseline default configuration');
    assert(configTests.aiSyncWorks, 'updateAiDifficulty() provides bidirectional synchronization between Main Menu and Settings Menu');

    // 5. Auto-Config Persistence Spec (Bootup Choices, Per-Mode AI, Round-Trip, Corrupted Fallback, Reset)
    // 5a. Bootup Persistence Test (isolated sandbox so shared sandbox state stays clean for later suites)
    const leanSandboxOpts = { includeRapier: false, includePixiScripts: false };
    const bootupSeedSandbox = createRegressionSandbox(leanSandboxOpts).sandbox;
    const bootupSaveData = vm.runInContext(`
      localStorage.clear();
      ConfigRegistry.resetToDefaults();
      applyUITheme('pretty');
      applyMenuBgTheme('dark');
      applyGroundTheme('blank');
      applyEffectsTheme(false);
      applyControlMode('advanced');
      closeBootupWizard();
      Object.assign({}, localStorage._data);
    `, bootupSeedSandbox);
    const bootupReload = createRegressionSandbox({ ...leanSandboxOpts, localStorageData: bootupSaveData }).sandbox;
    const bootupRestored = vm.runInContext(`
      ConfigRegistry.hydrateAutoConfig();
      initBootupWizard();
      const modal = document.getElementById('bootupPreferenceModal');
      ({
        uiTheme,
        menuBgTheme,
        arenaTheme,
        effectsOff: (!siltDisturbanceEnabled && !dashBubblesEnabled && !postDashBubblesEnabled && !deathBubblesEnabled),
        controlMode,
        bootupCompleted: Boolean(ConfigRegistry.autoState && ConfigRegistry.autoState.bootupCompleted),
        modalHidden: Boolean(modal && modal.classList && modal.classList.contains('hidden'))
      });
    `, bootupReload);
    assert(
        bootupRestored.uiTheme === 'pretty' &&
        bootupRestored.menuBgTheme === 'dark' &&
        bootupRestored.arenaTheme === 'default' &&
        bootupRestored.effectsOff &&
        bootupRestored.controlMode === 'advanced' &&
        bootupRestored.bootupCompleted &&
        bootupRestored.modalHidden,
        'Auto-config persists and restores all 5 bootup choices and bootupCompleted=true (suppressing wizard on reload)'
    );

    // 5b. Per-Mode AI Count Test (FFA <-> TDM) & Map Size Persistence
    const perModeAi = vm.runInContext(`
      setGameMode('FFA');
      syncBotsFFA(12);
      setGameMode('TDM');
      syncFriendlyTDM(5);
      syncEnemyTDM(7);
      setMapSize(4800, document.getElementById('btnMapLarge'), false);
      flushAutoConfigSave();

      setGameMode('FFA');
      const ffaRestored = targetCountFFA;
      setGameMode('TDM');
      const tdmFriendlyRestored = targetFriendlyTDM;
      const tdmEnemyRestored = targetEnemyTDM;
      const storedMapSize = ConfigRegistry.autoState.modeState.mapSize;
      ({
        ffaRestored,
        tdmFriendlyRestored,
        tdmEnemyRestored,
        storedMapSize,
        savedRaw: localStorage.getItem('narwhale_auto_config_v1')
      });
    `, bootupReload);
    assert(
        perModeAi.ffaRestored === 12 &&
        perModeAi.tdmFriendlyRestored === 5 &&
        perModeAi.tdmEnemyRestored === 7 &&
        perModeAi.storedMapSize === 'large',
        'Per-mode AI counts restore independently when switching FFA <-> TDM and mapSize persists'
    );

    // 5c. Generic Config Round-Trip Test across fresh sandbox
    const roundTripSeed = vm.runInContext(`
      globalBaseSpeed = 1.75;
      aiDifficulty = 'simple';
      bloodAmountSetting = 42;
      const slSpeedEl = document.getElementById('slSpeed');
      if (slSpeedEl) slSpeedEl.value = '1.75';
      const selAiEl = document.getElementById('selAiDifficulty');
      if (selAiEl) selAiEl.value = 'simple';
      const slBloodEl = document.getElementById('slBloodAmount');
      if (slBloodEl) slBloodEl.value = '42';
      saveAutoConfig({ immediate: true });
      const before = ConfigRegistry.exportAll();
      ({
        storage: Object.assign({}, localStorage._data),
        speed: before.variables.globalBaseSpeed,
        aiDiff: before.variables.aiDifficulty,
        blood: before.variables.bloodAmountSetting
      });
    `, bootupReload);
    const roundTripSandbox = createRegressionSandbox({ ...leanSandboxOpts, localStorageData: roundTripSeed.storage }).sandbox;
    const roundTripAfter = vm.runInContext(`
      ConfigRegistry.hydrateAutoConfig();
      const after = ConfigRegistry.exportAll();
      ({
        speed: after.variables.globalBaseSpeed,
        aiDiff: after.variables.aiDifficulty,
        blood: after.variables.bloodAmountSetting,
        ffaSaved: ConfigRegistry.getModeAiCounts('FFA').bots,
        tdmSaved: ConfigRegistry.getModeAiCounts('TDM'),
        mapSize: ConfigRegistry.autoState.modeState.mapSize
      });
    `, roundTripSandbox);
    assert(
        roundTripAfter.speed === roundTripSeed.speed &&
        roundTripAfter.aiDiff === roundTripSeed.aiDiff &&
        roundTripAfter.blood === roundTripSeed.blood &&
        roundTripAfter.ffaSaved === 12 &&
        roundTripAfter.tdmSaved.friendly === 5 &&
        roundTripAfter.tdmSaved.enemy === 7 &&
        roundTripAfter.mapSize === 'large',
        'Generic ConfigRegistry round-trip restores variables, DOM values, mapSize, and per-mode AI counts across reloads'
    );

    // 5d. Corrupted Storage Fallback Test (invalid JSON & schemaVersion mismatch)
    const corruptSandbox = createRegressionSandbox({
        ...leanSandboxOpts,
        localStorageData: { narwhale_auto_config_v1: '{broken-json:::' }
    }).sandbox;
    const corruptCheck = vm.runInContext(`
      let threw = false;
      let res = null;
      try {
        res = ConfigRegistry.hydrateAutoConfig();
      } catch (e) {
        threw = true;
      }
      const mismatchRaw = JSON.stringify({ schemaVersion: 999, bootupCompleted: true, bootupChoices: { menuBgTheme: 'dark' } });
      localStorage.setItem('narwhale_auto_config_v1', mismatchRaw);
      const resMismatch = ConfigRegistry.hydrateAutoConfig();
      ({
        threw,
        restoredCorrupt: res ? res.restored : null,
        restoredMismatch: resMismatch ? resMismatch.restored : null,
        aiDifficulty,
        menuBgTheme,
        arenaTheme,
        bootupCompleted: Boolean(ConfigRegistry.autoState && ConfigRegistry.autoState.bootupCompleted)
      });
    `, corruptSandbox);
    assert(
        !corruptCheck.threw &&
        corruptCheck.restoredCorrupt === false &&
        corruptCheck.restoredMismatch === false &&
        corruptCheck.aiDifficulty === 'advanced' &&
        corruptCheck.menuBgTheme === 'light' &&
        corruptCheck.arenaTheme === 'sand_light' &&
        corruptCheck.bootupCompleted === false,
        'Corrupted JSON and mismatched schemaVersion fall back cleanly to baseline defaults without throwing'
    );

    // 5d-2. Older poisoned auto-config & <button>.value="false" cheat regression test
    const poisonedAuto = {
        schemaVersion: 1,
        bootupCompleted: true,
        registrySnapshot: {
            variables: {
                cheatInvincible: true,
                cheatInfiniteDashes: 'false',
                aiDifficulty: 'basic'
            },
            domControls: {
                btnCheatInvincible: 'false',
                btnCheatInfDash: true
            }
        }
    };
    const cheatHealSandbox = createRegressionSandbox({
        ...leanSandboxOpts,
        localStorageData: { narwhale_auto_config_v1: JSON.stringify(poisonedAuto) }
    }).sandbox;
    const cheatHealCheck = vm.runInContext(`
      const invBtn = document.getElementById('btnCheatInvincible');
      const infBtn = document.getElementById('btnCheatInfDash');
      if (invBtn) { invBtn.tagName = 'BUTTON'; invBtn.type = 'submit'; invBtn.value = 'false'; }
      if (infBtn) { infBtn.tagName = 'BUTTON'; infBtn.type = 'submit'; infBtn.value = 'false'; }
      ConfigRegistry.hydrateAutoConfig();
      const exported = ConfigRegistry.exportAll();
      const importedStrFalse = ConfigRegistry.importAll({ cheatInvincible: 'false', cheatInfiniteDashes: 'false' });
      ({
        cheatInvincible,
        cheatInfiniteDashes,
        aiDifficulty,
        exportedInv: exported.cheatInvincible,
        exportedInf: exported.cheatInfiniteDashes,
        invLabel: invBtn ? invBtn.innerText : null,
        infLabel: infBtn ? infBtn.innerText : null,
        importedStrFalse
      });
    `, cheatHealSandbox);
    assert(
        cheatHealCheck.cheatInvincible === false &&
        cheatHealCheck.cheatInfiniteDashes === false &&
        cheatHealCheck.exportedInv === false &&
        cheatHealCheck.exportedInf === false &&
        cheatHealCheck.aiDifficulty === 'basic' &&
        (cheatHealCheck.invLabel === null || cheatHealCheck.invLabel === 'God Mode: OFF') &&
        (cheatHealCheck.infLabel === null || cheatHealCheck.infLabel === 'Infinite Dashes: OFF'),
        'Old poisoned configs and <button>.value="false" never turn God Mode or Infinite Dashes ON while preserving other saved settings'
    );

    // 5e. Reset Test & Classic Deprecation Hydration Check
    const legacyClassicReload = createRegressionSandbox({
        ...leanSandboxOpts,
        localStorageData: {
            narwhale_auto_config_v1: JSON.stringify({
                version: '1.4.4',
                bootupCompleted: true,
                bootupChoices: { controlMode: 'classic' },
                registrySnapshot: { variables: { controlMode: 'classic' }, domControls: { selControlMode: 'simple' } }
            })
        }
    }).sandbox;
    const legacyCheck = vm.runInContext(`
      ConfigRegistry.hydrateAutoConfig();
      ({
        controlMode,
        bootupCtrl: ConfigRegistry.autoState.bootupChoices.controlMode,
        advMode: MovementSystem.isAdvancedControlMode()
      });
    `, legacyClassicReload);
    assert(
        legacyCheck.controlMode === 'advanced' &&
        legacyCheck.bootupCtrl === 'advanced' &&
        legacyCheck.advMode === true,
        'Legacy classic/simple configs hydrate strictly to advanced and isAdvancedControlMode() always returns true'
    );

    const resetCheck = vm.runInContext(`
      applyMenuBgTheme('dark');
      applyControlMode('simple');
      closeBootupWizard();
      const beforeReset = localStorage.getItem('narwhale_auto_config_v1');
      ConfigRegistry.resetToDefaults();
      ({
        hadKeyBefore: beforeReset !== null,
        keyAfter: localStorage.getItem('narwhale_auto_config_v1'),
        bootupCompleted: Boolean(ConfigRegistry.autoState && ConfigRegistry.autoState.bootupCompleted),
        menuBgTheme,
        controlMode,
        arenaTheme,
        aiDifficulty
      });
    `, roundTripSandbox);
    assert(
        resetCheck.hadKeyBefore &&
        resetCheck.keyAfter === null &&
        resetCheck.bootupCompleted === false &&
        resetCheck.menuBgTheme === 'light' &&
        resetCheck.controlMode === 'advanced' &&
        resetCheck.arenaTheme === 'sand_light' &&
        resetCheck.aiDifficulty === 'advanced',
        'ConfigRegistry.resetToDefaults() clears narwhale_auto_config_v1, resets bootupCompleted=false, and restores defaults'
    );

    // --- SUITE 14: Sea Obstacles - Disabling, 0.8x-1.2x Scaling & Cannon Concept Geometry ---
    console.log('\n[Suite 14: Sea Obstacles - Disabling, Scaling & Cannon Redesign]');
    const obstacleTests = vm.runInContext(`
      // 1. Turning obstacles 'off'
      obstacleSetting = 'off';
      currentMode = 'FFA';
      generateDeepSeaObstacles();

      const offObstaclesCount = obstacles.length;
      const offNearbyCount = (typeof getNearbyObstacles === 'function') ? getNearbyObstacles(1000, 1000, 1000).length : 0;
      const isHarvest = (typeof currentMode !== 'undefined' && currentMode === 'HARVEST');
      const obstaclesActiveWhenOff = isHarvest || (typeof obstacleSetting === 'undefined' || obstacleSetting !== 'off');

      // 2. Obstacle generation & 0.8x-1.2x scaling
      obstacleSetting = 'dense';
      generateDeepSeaObstacles();
      const denseObstaclesCount = obstacles.length;
      let allScalesInRange = obstacles.length > 0;
      for (let obs of obstacles) {
        if (obs.scale < 0.799 || obs.scale > 1.201) {
          allScalesInRange = false;
          break;
        }
      }

      // Individual constructor default scale test
      const sampleObs = new SeaObstacle('boulder_solid', 200, 200);
      const sampleScaleInRange = sampleObs.scale >= 0.799 && sampleObs.scale <= 1.201;

      // 3. Cannon obstacle geometry and Pixi vector rendering
      const cannonObs = new SeaObstacle('ship_cannon', 600, 600, { scale: 1.0 });
      const cannonWidthCorrect = cannonObs.width === 124;
      const cannonHeightCorrect = cannonObs.height === 72;
      const cannonRadiusCorrect = Math.abs(cannonObs.radius - 124 * 0.48) < 0.1;
      const hasCarriageColor = !!cannonObs.carriageColor;
      const hasBarrelColor = !!cannonObs.barrelColor;

      let cannonDrawSuccess = false;
      try {
        const gMock = { lineStyle: () => {}, beginFill: () => {}, endFill: () => {}, moveTo: () => {}, lineTo: () => {}, bezierCurveTo: () => {}, quadraticCurveTo: () => {}, arc: () => {}, drawCircle: () => {}, drawEllipse: () => {}, drawRect: () => {}, closePath: () => {}, drawPolygon: () => {} };
        cannonObs.drawPixiGeometry(gMock);
        cannonDrawSuccess = true;
      } catch (e) {
        cannonDrawSuccess = false;
      }

      // Restore obstacle setting
      obstacleSetting = 'sparse';
      generateDeepSeaObstacles();

      ({
        offObstaclesCount,
        offNearbyCount,
        obstaclesActiveWhenOff,
        denseObstaclesCount,
        allScalesInRange,
        sampleScaleInRange,
        cannonWidthCorrect,
        cannonHeightCorrect,
        cannonRadiusCorrect,
        hasCarriageColor,
        hasBarrelColor,
        cannonDrawSuccess
      });
    `, sandbox);

    assert(obstacleTests.offObstaclesCount === 0 && obstacleTests.offNearbyCount === 0 && !obstacleTests.obstaclesActiveWhenOff, 'Turning obstacles off clears obstacles list, spatial index, and disables rendering');
    assert(obstacleTests.denseObstaclesCount > 0 && obstacleTests.allScalesInRange && obstacleTests.sampleScaleInRange, 'Obstacles scale strictly within 0.8x to 1.2x of default size');
    assert(obstacleTests.cannonWidthCorrect && obstacleTests.cannonHeightCorrect && obstacleTests.cannonRadiusCorrect, 'Cannon obstacle matches dimensions and stepped carriage geometry from concept art');
    assert(obstacleTests.hasCarriageColor && obstacleTests.hasBarrelColor && obstacleTests.cannonDrawSuccess, 'Redrawn cannon renders stepped carriage and weathered barrel without errors');

    // --- SUITE 15: Single-Narwhal Daze, Harvest Rules, Armada Removal & Gamemode Info Window ---
    console.log('\n[Suite 15: Single-Narwhal Daze, Harvest 5-Deposit Rules & HUD Telemetry]');
    const suite15Tests = vm.runInContext(`
      // 1. Daze Clash Mechanics: exactly 1 whale dazed, dashing immunity unless opponent dashes with higher effVel
      const w1 = new Narwhal(true, 465, 465, "W1", 'DEFAULT', false, 1);
      w1.angle = Math.PI / 4;
      w1.invulnTimer = 0;
      w1.buildInitialSpine();

      const w2 = new Narwhal(false, 535, 465, "W2", 'DEFAULT', false, 2);
      w2.angle = 3 * Math.PI / 4;
      w2.invulnTimer = 0;
      w2.buildInitialSpine();

      w1.vx = 400; w1.vy = 400;
      w2.vx = -100; w2.vy = 100;
      w1.isDashing = true;
      w2.isDashing = false;

      const savedObs15 = obstacles;
      obstacles = [];
      entities = [w1, w2];
      resolveCollisions();

      // W1 was dashing and W2 was not: W1 guaranteed immune, W2 dazed
      const dazeDashImmuneW1 = (w1.dazeValue === 0);
      const dazeDashStunW2 = (w2.dazeValue > 0);
      const dazeExactlyOne1 = ((w1.dazeValue > 0 ? 1 : 0) + (w2.dazeValue > 0 ? 1 : 0) === 1);

      // Both dashing: W1 has higher velocity than W2
      w1.x = 465; w1.y = 465; w1.angle = Math.PI / 4; w1.invulnTimer = 0; w1.angularVelocity = 0; w1.tuskClashFxCooldown = 0; w1.buildInitialSpine();
      w2.x = 535; w2.y = 465; w2.angle = 3 * Math.PI / 4; w2.invulnTimer = 0; w2.angularVelocity = 0; w2.tuskClashFxCooldown = 0; w2.buildInitialSpine();
      w1.vx = 350; w1.vy = 350; w1.isDashing = true; w1.clearDaze();
      w2.vx = -140; w2.vy = 140; w2.isDashing = true; w2.clearDaze();
      entities = [w1, w2];
      resolveCollisions();
      obstacles = savedObs15;
      const dazeHigherSpeedImmune = (w1.dazeValue === 0);
      const dazeLowerSpeedStun = (w2.dazeValue > 0);
      const dazeExactlyOne2 = ((w1.dazeValue > 0 ? 1 : 0) + (w2.dazeValue > 0 ? 1 : 0) === 1);

      // 2. Harvest Rules: 5 deposits default & defeat at 3 lost
      currentMode = 'HARVEST';
      harvestMineralCount = 5;
      harvestDepositsLost = 0;
      isGameOver = false;

      // Simulate 3 deposits destroyed
      harvestDepositsLost = 3;
      triggerHarvestDefeat();
      const harvestDefeatTriggered = isGameOver;

      // 3. Harvest mothership respawn delay configurable
      const defaultRespawnDelay = harvestMothershipRespawnDelay;

      // 4. Mode Telemetry Window update
      currentMode = 'ROBO';
      updateLeaderboard();
      const roboTracked = (hudModeTag && hudModeTag.innerText.includes('Mothership'));

      currentMode = 'FFA';
      updateLeaderboard();
      const ffaTracked = (hudModeTag && hudModeTag.innerText.includes('Free For All'));

      // 5. Check no "Armada" in mothership status
      const fleetStatusText = hudMothershipFleetStatus ? hudMothershipFleetStatus.innerText : '';
      const noArmadaInTimer = !fleetStatusText.toLowerCase().includes('armada');

      ({
        dazeDashImmuneW1,
        dazeDashStunW2,
        dazeExactlyOne1,
        dazeHigherSpeedImmune,
        dazeLowerSpeedStun,
        dazeExactlyOne2,
        harvestDefeatTriggered,
        defaultRespawnDelay,
        roboTracked,
        ffaTracked,
        noArmadaInTimer
      });
    `, sandbox);

    assert(suite15Tests.dazeDashImmuneW1 && suite15Tests.dazeDashStunW2 && suite15Tests.dazeExactlyOne1, 'Dashing narwhal is guaranteed immune to daze when clashing against non-dashing opponent');
    assert(suite15Tests.dazeHigherSpeedImmune && suite15Tests.dazeLowerSpeedStun && suite15Tests.dazeExactlyOne2, 'When both dash, whale with higher total velocity wins clash while opponent is dazed (strictly 1 dazed)');
    assert(suite15Tests.harvestDefeatTriggered, 'Harvest mode triggers defeat when 3 of 5 mineral deposits are destroyed');
    assert(suite15Tests.defaultRespawnDelay === 5.0, 'Harvest mode mothership respawn delay defaults to 5.0s and is configurable');
    assert(suite15Tests.noArmadaInTimer, 'Timer HUD displays Motherships instead of Armada');
    assert(suite15Tests.roboTracked && suite15Tests.ffaTracked, 'Leaderboard replaced with live game mode and match telemetry window');

    // --- SUITE 5: HTML Entry Point & File Integrity ---
    console.log('\n[Suite 5: HTML Entry Point & File Integrity]');
    const indexHtmlPath = path.join(rootDir, 'index.html');
    assert(fs.existsSync(indexHtmlPath), 'index.html exists as the canonical entry point');

    const indexHtml = ctx.indexHtml;
    assert(indexHtml.includes('id="pixiCanvas"') && !indexHtml.includes('id="gameCanvas"'), 'index.html uses pure WebGL pixiCanvas and removes legacy gameCanvas');
    assert(indexHtml.includes('js/main.js'), 'index.html links to modular game scripts');
    assert(!fs.existsSync(path.join(rootDir, '1.4.4.html')), 'Legacy 1.4.4.html successfully cleaned from repository');
    assert(!fs.existsSync(path.join(rootDir, '1.4.4.html.bak')), 'Legacy 1.4.4.html.bak successfully cleaned from repository');

    // UI Overhaul & Bootup Wizard Elements
    assert(indexHtml.includes('id="bootupPreferenceModal"'), 'index.html contains bootup preferences wizard modal');
    assert(indexHtml.includes('id="optThemeLight"') && indexHtml.includes('id="optThemeDark"'), 'Bootup wizard contains Light/Dark Cobblestone selection boxes');
    assert(!indexHtml.includes('id="optUIClassic"'), 'Classic UI bootup option is completely removed');
    assert(indexHtml.includes('id="optGroundSand"') && indexHtml.includes('id="optGroundBlank"'), 'Bootup wizard contains Ground selection boxes');
    assert(indexHtml.includes('id="optEffectsOn"') && indexHtml.includes('id="optEffectsOff"'), 'Bootup wizard contains Effects selection boxes');
    assert(indexHtml.includes('id="selMenuBgTheme"') && !indexHtml.includes('id="selUITheme"'), 'Themes menu contains unified Light/Dark UI variant selector without Classic UI');
    assert(fs.existsSync(path.join(rootDir, 'assets/themes/ui_light_preview.svg')), 'ui_light_preview.svg exists in assets/themes/');
    assert(fs.existsSync(path.join(rootDir, 'assets/themes/ui_dark_preview.svg')), 'ui_dark_preview.svg exists in assets/themes/');
    assert(fs.existsSync(path.join(rootDir, 'assets/themes/cobblestone_light_tile.svg')), 'cobblestone_light_tile.svg exists in assets/themes/');
    assert(fs.existsSync(path.join(rootDir, 'assets/themes/ground_sand.png')), 'ground_sand.png exists in assets/themes/');
    assert(fs.existsSync(path.join(rootDir, 'assets/themes/ground_blank.png')), 'ground_blank.png exists in assets/themes/');
    assert(fs.existsSync(path.join(rootDir, 'assets/themes/effects_on.png')), 'effects_on.png exists in assets/themes/');
    assert(fs.existsSync(path.join(rootDir, 'assets/themes/mossy_cobblestone_tile.svg')), 'mossy_cobblestone_tile.svg exists in assets/themes/');
    assert(fs.existsSync(path.join(rootDir, 'css/pretty-theme.css')), 'css/pretty-theme.css exists');
    assert(fs.existsSync(path.join(rootDir, 'js/lib/tone.min.js')), 'tone.min.js exists locally in js/lib/');
    assert(indexHtml.includes('js/lib/tone.min.js'), 'index.html links to local Tone.js library');

    // Gray screen bug fix assertions
    const prettyCss = fs.readFileSync(path.join(rootDir, 'css/pretty-theme.css'), 'utf8');
    const styleCss = fs.readFileSync(path.join(rootDir, 'css/style.css'), 'utf8');
    assert(prettyCss.includes('#settingsWindow {\n    position: fixed !important;\n}'), 'css/pretty-theme.css enforces position: fixed !important on #settingsWindow');
    assert(styleCss.includes('position: fixed;') && styleCss.includes('inset: 0;') && styleCss.includes('z-index: 0;'), 'css/style.css locks canvas to position: fixed inset: 0 behind UI layer');

    // Main Menu AI Difficulty & Revert to Default button
    assert(indexHtml.includes('id="mmSelAiDifficulty"'), 'Main Menu screen contains AI Difficulty selector (#mmSelAiDifficulty)');
    assert(indexHtml.includes('id="btnResetConfig"'), 'Settings window footer contains Revert to Default button (#btnResetConfig)');

    // Default config file check
    const defaultCfgPath = path.join(rootDir, 'default_config.json');
    assert(fs.existsSync(defaultCfgPath), 'default_config.json exists in root directory');
    const parsedDefaultCfg = JSON.parse(fs.readFileSync(defaultCfgPath, 'utf8'));
    assert(parsedDefaultCfg.version === '1.4.4' && parsedDefaultCfg.variables && parsedDefaultCfg.variables.aiDifficulty === 'advanced', 'default_config.json is valid with advanced AI difficulty baseline');

    // HUD Overhaul, Harvest Tracker, & Armada Removal Assertions
    assert(indexHtml.includes('id="hudHarvestTracker"'), 'index.html contains Harvest Mode mineral deposit defense tracker (#hudHarvestTracker)');
    assert(indexHtml.includes('id="hudGameDataContent"'), 'index.html contains mode-specific game telemetry window (#hudGameDataContent)');
    assert(indexHtml.includes('id="slHarvestMothershipRespawn"'), 'Harvest settings contains mothership respawn delay slider (#slHarvestMothershipRespawn)');
    assert(!indexHtml.toLowerCase().includes('armada'), 'Word "Armada" is completely removed from all index.html menus and titles');
    assert(prettyCss.includes('#hudHarvestTracker') && prettyCss.includes('#hudMissionTimerBox') && prettyCss.includes('#leaderboard'), 'css/pretty-theme.css styles all in-game HUD elements with the pretty theme');

    // --- SUITE 16: Dark & Light Menu Backgrounds, TDM 4v5, FFA 9, and 50% Baseline Ecosystem Density ---
    console.log('\n[Suite 16: Menu Backgrounds, Bot Configurations & 50% Ecosystem Density]');
    const suite16Tests = vm.runInContext(`
      // 1. Menu Background Theme functions
      applyMenuBgTheme('dark');
      const darkApplied = document.body.classList.contains('menu-bg-dark') && !document.body.classList.contains('menu-bg-light');
      const darkVariable = (menuBgTheme === 'dark');

      applyMenuBgTheme('light');
      const lightApplied = document.body.classList.contains('menu-bg-light') && !document.body.classList.contains('menu-bg-dark');
      const lightVariable = (menuBgTheme === 'light');

      // Re-apply dark as baseline
      applyMenuBgTheme('dark');

      // 2. TDM and FFA default bot counts
      const tdmAllyBots = targetFriendlyTDM;
      const tdmEnemyBots = targetEnemyTDM;
      const ffaBotCount = targetCountFFA;

      // 3. 50% baseline density check (new 100%)
      envInitializedSize = 3400;
      decorDensity = 1.0;
      foliageDensity = 1.0;
      faunaDensity = 1.0;
      initEnvironment(3400);

      const pebbleCountAt100 = envPebbles.length;
      const starCountAt100 = envStarfish.length;
      const grassCountAt100 = envGrass.length;
      const kelpCountAt100 = envKelp.length;
      const crabCountAt100 = envCrabs.length;

      const densityHalved = (
        pebbleCountAt100 === 71 &&
        starCountAt100 === 30 &&
        grassCountAt100 === 57 &&
        kelpCountAt100 === 44 &&
        crabCountAt100 === 12
      );

      ({
        darkApplied,
        darkVariable,
        lightApplied,
        lightVariable,
        tdmAllyBots,
        tdmEnemyBots,
        ffaBotCount,
        densityHalved,
        pebbleCountAt100,
        starCountAt100,
        grassCountAt100,
        kelpCountAt100,
        crabCountAt100
      });
    `, sandbox);

    assert(suite16Tests.darkApplied && suite16Tests.darkVariable, 'applyMenuBgTheme("dark") activates menu-bg-dark on body and sets menuBgTheme="dark"');
    assert(suite16Tests.lightApplied && suite16Tests.lightVariable, 'applyMenuBgTheme("light") activates menu-bg-light on body and sets menuBgTheme="light"');
    assert(suite16Tests.tdmAllyBots === 4 && suite16Tests.tdmEnemyBots === 5, 'TDM is auto-configured to have exactly 4 ally and 5 enemy bots');
    assert(suite16Tests.ffaBotCount === 9, 'FFA is auto-configured to have exactly 9 bots');
    assert(suite16Tests.densityHalved, 'Foliage, fauna, and decor baseline generation density is exactly 50% (new 100%)');

    // Verify CSS and default_config.json checks
    assert(indexHtml.includes('id="selMenuBgTheme"'), 'index.html contains UI Variant dropdown in Themes menu');
    assert(styleCss.includes('body.menu-bg-dark') && styleCss.includes('#1e2430'), 'css/style.css contains dark bluish gray (#1e2430) menu background styles');
    assert(styleCss.includes('body.menu-bg-light') && styleCss.includes('#ffffff'), 'css/style.css contains pure white (#ffffff) light menu background styles');
    assert(prettyCss.includes('cobblestone_light_tile.svg') && prettyCss.includes('mossy_cobblestone_tile.svg'), 'css/pretty-theme.css wires both light and dark cobblestone border tiles');
    assert(prettyCss.includes('body.ui-theme-pretty.menu-bg-dark') && prettyCss.includes('#1e2430'), 'css/pretty-theme.css supports dark bluish gray menu background inside pretty frame');
    assert(parsedDefaultCfg.variables.targetCountFFA === 9, 'default_config.json targetCountFFA defaults to 9');
    assert(parsedDefaultCfg.variables.targetFriendlyTDM === 4 && parsedDefaultCfg.variables.targetEnemyTDM === 5, 'default_config.json TDM defaults to 4 ally and 5 enemy bots');
    assert(parsedDefaultCfg.variables.menuBgTheme === 'light', 'default_config.json menuBgTheme defaults to light');
    assert(parsedDefaultCfg.variables.uiTheme === 'pretty', 'default_config.json uiTheme defaults to pretty');

    // Dark Theme White Background Elimination & High-Contrast Readability Checks
    assert(styleCss.includes('body.menu-bg-dark .bootup-choice-card') && styleCss.includes('#242c3b'), 'css/style.css enforces dark slate backgrounds on bootup choice cards');
    assert(styleCss.includes('body.menu-bg-dark #settingsWindow label.bg-white'), 'css/style.css overrides hardcoded white backgrounds on sub-toggle labels');
    assert(styleCss.includes('body.menu-bg-dark .text-blue-900') && styleCss.includes('#7dd3fc'), 'css/style.css maps dark category headers to high-contrast pastel colors in dark mode');
    assert(styleCss.includes('body.menu-bg-dark #settingsWindow .text-gray-500') && styleCss.includes('#94a3b8'), 'css/style.css remaps low-contrast muted gray descriptions to legible slate-400');
    assert(prettyCss.includes('body.ui-theme-pretty.menu-bg-dark .tab-btn.active') && prettyCss.includes('#1e2430'), 'css/pretty-theme.css prevents white active tab background when using dark theme');

    // Performance Tab, FPS Cap Selector & Multi-Framerate Physics Parity
    assert(indexHtml.includes('id="tabBtnPerformance"') && indexHtml.includes('id="tabContentPerformance"'), 'Settings contains dedicated Performance tab');
    assert(indexHtml.includes('id="selFpsCap"'), 'Performance tab contains FPS cap selector (#selFpsCap)');
    assert(parsedDefaultCfg.variables.fpsCap === 120, 'default_config.json fpsCap defaults to 120');

    const parityTests = vm.runInContext(`
      (() => {
        const hasPerfTabId = (typeof allTabIds !== 'undefined' && allTabIds.includes('Performance'));
        const defaultFpsCap = fpsCap;

        function simDashDistance(fps) {
          const w = new Narwhal(false, 1000, 1000, 'ParityBot', 'DEFAULT', false, 1);
          w.isNoAI = true;
          w.angle = 0;
          w.dash();
          const dt = 1 / fps;
          const totalFrames = fps; // 1.0 second total
          for (let f = 0; f < totalFrames; f++) {
            const subSteps = (dt > 0.020) ? Math.min(4, Math.ceil(dt * 60)) : 1;
            const subDt = dt / subSteps;
            for (let s = 0; s < subSteps; s++) w.update(subDt);
          }
          return { x: w.x - 1000, vx: w.vx };
        }

        const r30 = simDashDistance(30);
        const r60 = simDashDistance(60);
        const r120 = simDashDistance(120);

        // Verify XP orb dt-normalized drag parity across 60 vs 120 FPS
        const orb60 = new XpOrb(1000, 1000, 10);
        orb60.vx = 200; orb60.vy = 0; orb60.clumpTimer = 0; orb60.spreadTimer = 0;
        for (let i = 0; i < 60; i++) orb60.update(1 / 60);

        const orb120 = new XpOrb(1000, 1000, 10);
        orb120.vx = 200; orb120.vy = 0; orb120.clumpTimer = 0; orb120.spreadTimer = 0;
        for (let i = 0; i < 120; i++) orb120.update(1 / 120);

        return {
          hasPerfTabId,
          defaultFpsCap,
          diff30vs60: Math.abs(r30.x - r60.x),
          diff120vs60: Math.abs(r120.x - r60.x),
          orbVxDiff: Math.abs(orb120.vx - orb60.vx)
        };
      })()
    `, sandbox);

    assert(parityTests.hasPerfTabId && parityTests.defaultFpsCap === 120, 'allTabIds includes Performance and fpsCap defaults to 120');
    assert(parityTests.diff30vs60 < 5.0 && parityTests.diff120vs60 < 5.0, 'Whale dash + coast physics distance converges across 30, 60, and 120 FPS (' + parityTests.diff120vs60.toFixed(2) + 'px delta)');
    assert(parityTests.orbVxDiff < 0.5, 'dt-normalized particle/orb drag matches across 60 and 120 FPS (' + parityTests.orbVxDiff.toFixed(3) + ' px/s delta)');

    // 3D Hardware Acceleration Detection & Warning Banner
    assert(indexHtml.includes('id="hwAccelWarningBanner"') && indexHtml.includes('id="btnDismissHwAccelWarning"'), 'index.html includes non-blocking 3D acceleration warning banner (#hwAccelWarningBanner)');
    assert(indexHtml.includes('id="perfGpuStatus"') && indexHtml.includes('id="perfGpuRenderer"') && indexHtml.includes('id="perfGpuHint"'), 'Performance tab includes 3D acceleration diagnostics elements');

    const RendererPixiClass = require(path.join(rootDir, 'js/renderer_pixi.js'));
    const makeMockGl = (rendererStr, vendorStr = 'Google Inc.', versionStr = 'WebGL 2.0') => ({
      VERSION: 0x1F02,
      VENDOR: 0x1F00,
      RENDERER: 0x1F01,
      getExtension: (name) => name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246, UNMASKED_VENDOR_WEBGL: 0x9245 } : null,
      getParameter: (param) => {
        if (param === 0x9246 || param === 0x1F01) return rendererStr;
        if (param === 0x9245 || param === 0x1F00) return vendorStr;
        if (param === 0x1F02) return versionStr;
        return '';
      }
    });
    const hwRes = RendererPixiClass.inspectWebGLAcceleration(makeMockGl('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)'), false);
    const swRes = RendererPixiClass.inspectWebGLAcceleration(makeMockGl('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)))'), false);
    const basicRes = RendererPixiClass.inspectWebGLAcceleration(makeMockGl('ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)'), false);

    const hwAccelTests = vm.runInContext(`
      (() => {
        const swRes = ${JSON.stringify(swRes)};
        const bannerEl = document.getElementById('hwAccelWarningBanner');
        const statusEl = document.getElementById('perfGpuStatus');
        const titleEl = document.getElementById('hwAccelWarningTitle');

        bannerEl.classList.add('hidden');
        showHardwareAccelerationWarning(swRes);
        const shownOnSoftware = !bannerEl.classList.contains('hidden');
        const statusTextSoftware = statusEl.innerText;
        const titleSoftware = titleEl.innerText;

        dismissHardwareAccelerationWarning();
        const hiddenAfterDismiss = bannerEl.classList.contains('hidden');
        showHardwareAccelerationWarning(swRes);
        const staysDismissed = bannerEl.classList.contains('hidden');

        return {
          shownOnSoftware,
          statusTextSoftware,
          titleSoftware,
          hiddenAfterDismiss,
          staysDismissed
        };
      })()
    `, sandbox);

    assert(hwRes.hardwareAccelerated === true && hwRes.reason === 'ok' && hwRes.webglVersion === 2, 'Hardware GPU WebGL context passes 3D acceleration check');
    assert(swRes.hardwareAccelerated === false && swRes.isSoftwareRenderer === true && swRes.reason === 'software_renderer', 'SwiftShader software renderer is flagged as non-accelerated');
    assert(basicRes.hardwareAccelerated === false && basicRes.isSoftwareRenderer === true, 'Microsoft Basic Render Driver is flagged as non-accelerated');
    assert(hwAccelTests.shownOnSoftware && hwAccelTests.statusTextSoftware === 'Software Fallback' && hwAccelTests.titleSoftware.includes('Disabled'), 'showHardwareAccelerationWarning displays banner and updates Performance GPU status');
    assert(hwAccelTests.hiddenAfterDismiss && hwAccelTests.staysDismissed, 'dismissHardwareAccelerationWarning hides banner for the rest of the session');

    // Bottom-right Controls Hint Fade (3s hold + 1s fade; reappears only on new menu match)
    assert(indexHtml.includes('id="hudControlsBox"'), 'index.html assigns #hudControlsBox to the bottom-right controls panel');
    const uiModeControlsSrc = fs.readFileSync(path.join(jsDir, 'ui_mode_controls.js'), 'utf8');
    const uiSrc = fs.readFileSync(path.join(jsDir, 'ui.js'), 'utf8');
    assert(
      uiModeControlsSrc.includes('btnStartGame.addEventListener') && uiModeControlsSrc.includes('resetControlsHintForNewMatch()'),
      'btnStartGame click handler resets bottom-right controls hint when starting a match from the menu'
    );
    assert(
      !uiSrc.includes('resetControlsHintForNewMatch'),
      'Victory/GameOver restart handlers in js/ui.js do not re-trigger the bottom-right controls hint'
    );
    const { sandbox: isoHintSandbox } = createRegressionSandbox({ includeRapier: false, includePixiScripts: false });
    const controlsHintTests = vm.runInContext(`
      (() => {
        const box = document.getElementById('hudControlsBox');
        mainMenuScreen.classList.remove('hidden');
        resetControlsHintForNewMatch();
        const opOnMenuPlay = box.style.opacity;

        // Timer must pause while main menu is visible
        updateControlsHintFade(2.0);
        const opWhileInMenu = box.style.opacity;

        // In match: stays visible for 3s, fades over 1s
        mainMenuScreen.classList.add('hidden');
        updateControlsHintFade(3.0);
        const opAt3s = box.style.opacity;

        updateControlsHintFade(0.5);
        const opAt3_5s = box.style.opacity;

        updateControlsHintFade(0.5);
        const opAt4s = box.style.opacity;

        // Restarting mid-session via initGame (not from menu) must NOT reappear
        initGame();
        updateControlsHintFade(0.1);
        const opAfterRestart = box.style.opacity;

        // Starting a new match from the menu DOES make it reappear
        resetControlsHintForNewMatch();
        const opNewMenuMatch = box.style.opacity;

        return { opOnMenuPlay, opWhileInMenu, opAt3s, opAt3_5s, opAt4s, opAfterRestart, opNewMenuMatch };
      })()
    `, isoHintSandbox);
    assert(
      controlsHintTests.opOnMenuPlay === '1' &&
      controlsHintTests.opWhileInMenu === '1' &&
      controlsHintTests.opAt3s === '1' &&
      controlsHintTests.opAt3_5s === '0.5' &&
      controlsHintTests.opAt4s === '0' &&
      controlsHintTests.opAfterRestart === '0' &&
      controlsHintTests.opNewMenuMatch === '1',
      'Bottom-right controls hint holds 3s, fades over 1s, stays hidden on restarts, and reappears only on new menu match'
    );

    const overlayCleanupTests = vm.runInContext(`
      (() => {
        const hudBox = document.getElementById('hudDodgeballCountdownBox');
        const hudText = document.getElementById('hudDodgeballCountdownText');
        const hudSub = document.getElementById('hudDodgeballCountdownSubtext');
        const newRoundEl = document.getElementById('hudDodgeballNewRoundPrompt');
        const controlEl = document.getElementById('hudDodgeballControlPrompt');
        const rosterEl = document.getElementById('hudDodgeballRoster');
        const placementEl = document.getElementById('hudPlacementPrompt');

        setGameMode('DODGEBALL');
        initGame();
        hudBox.classList.remove('hidden');
        hudText.innerText = 'ROUND WON!';
        if (hudSub) hudSub.innerText = 'Team 1 Victory';
        newRoundEl.classList.remove('hidden');
        controlEl.classList.remove('hidden');
        placementEl.classList.remove('hidden');
        isPlacementMode = true;
        dodgeballRoundOverTimer = 1.0;

        setGameMode('HARVEST');
        initGame();
        const clearedAfterModeLoad = (
          hudBox.classList.contains('hidden') &&
          hudText.innerText === '' &&
          (!hudSub || hudSub.innerText === '') &&
          newRoundEl.classList.contains('hidden') &&
          controlEl.classList.contains('hidden') &&
          rosterEl.classList.contains('hidden') &&
          placementEl.classList.contains('hidden') &&
          !isPlacementMode &&
          dodgeballRoundOverTimer === 0
        );

        // Also test direct initGame() after currentMode mutation without setGameMode
        hudBox.classList.remove('hidden');
        hudText.innerText = '3';
        newRoundEl.classList.remove('hidden');
        controlEl.classList.remove('hidden');
        placementEl.classList.remove('hidden');
        isPlacementMode = true;
        currentMode = 'FFA';
        initGame();
        const clearedOnDirectInit = (
          hudBox.classList.contains('hidden') &&
          hudText.innerText === '' &&
          newRoundEl.classList.contains('hidden') &&
          controlEl.classList.contains('hidden') &&
          placementEl.classList.contains('hidden') &&
          !isPlacementMode
        );
        return { clearedAfterModeLoad, clearedOnDirectInit };
      })()
    `, isoHintSandbox);
    assert(
      overlayCleanupTests.clearedAfterModeLoad && overlayCleanupTests.clearedOnDirectInit,
      'Loading into another gamemode via setGameMode + initGame (or direct initGame) hides and clears all Dodgeball and placement text overlays'
    );

    // --- SUITE 17: Faction-Specific Slice Sounds, Metal Ripping & Electricity SFX ---
}

module.exports = registerSuites;
if (require.main === module) runRegressionModules([registerSuites], { title: 'tests/regression/suites_12_16_ui_config.test.js' });
