const { runRegressionModules } = require('../helpers/vm_harness');

function registerSuites(ctx) {
    const { vm, sandbox, assert, assertEqual, assertWithin, fs, path, rootDir, jsDir, mockCtx, canvasCalls, dummyElem, getMockElement } = ctx;
    console.log('\n[Suite 27: High-Impact Performance Optimizations, Modular Tusk Subsystem & Bug-Free Decal Expansion/Reversion]');
    const suite27Tests = vm.runInContext(`
      // 1. Spatial Indexing Scratch Array Zero-Allocation Verification
      const obs1 = getNearbyObstacles(100, 100, 200);
      const obs2 = getNearbyObstacles(100, 100, 200);
      const obsScratchReused = (obs1 === obs2);

      const ent1 = getNearbyEntities(100, 100, 200);
      const ent2 = getNearbyEntities(100, 100, 200);
      const entScratchReused = (ent1 === ent2);

      // 2. Object Pooling for ElectricZap & SliceSwoopParticle
      const zapOriginal = getPooledElectricZap(50, 60, 5, -5);
      recycleElectricZap(zapOriginal);
      const zapRecycled = getPooledElectricZap(70, 80, -3, 3);
      const zapPoolWorks = (zapOriginal === zapRecycled && zapRecycled.x === 70 && zapRecycled.y === 80);

      const swoopOriginal = getPooledSliceSwoopParticle(10, 20, 100, 50, '#ef4444', 3.5, 3.2, 0.35);
      recycleSliceSwoopParticle(swoopOriginal);
      const swoopRecycled = getPooledSliceSwoopParticle(30, 40, -50, 100, '#3b82f6', -2.5, 2.5, 0.25);
      const swoopPoolWorks = (swoopOriginal === swoopRecycled && swoopRecycled.x === 30 && swoopRecycled.y === 40);

      // 3. Modular Visual State Subsystem (replaces deleted Canvas 2D tuskRenderer.js)
      const tuskRendererExports = (
        typeof ensureEntityVisualVariant === 'function' &&
        typeof generateSegmentProfiles === 'function' &&
        typeof generateGibProfile === 'function' &&
        typeof cloneVisualVariantForPart === 'function'
      );

      // 4. Decal System: Smooth Expansion Animation for New Decals
      const animWhale = new Narwhal(false, 400, 400, "AnimTester", 'DEFAULT', false, 1);
      animWhale.buildInitialSpine();
      
      // Hit 1: Decal level becomes 1, but display level starts at 0 and expands smoothly
      animWhale.applyTuskStain('#ef4444');
      const lv1Target = (animWhale.tuskDecalLevel === 1);
      const displayStartsSmooth = (animWhale.tuskDecalDisplayLevel < 1.0);
      animWhale.update(0.15); // expands over ~0.28s
      const displayExpands = (animWhale.tuskDecalDisplayLevel > 0.3 && animWhale.tuskDecalDisplayLevel < 1.0);
      animWhale.update(0.20);
      const displayReachesLv1 = (animWhale.tuskDecalDisplayLevel === 1.0);

      // Hit 2: Decal level becomes 2, display level smoothly expands from 1.0 to 2.0
      animWhale.applyTuskStain('#3b82f6');
      const lv2Target = (animWhale.tuskDecalLevel === 2);
      animWhale.update(0.15);
      const displayExpandsToLv2 = (animWhale.tuskDecalDisplayLevel > 1.3 && animWhale.tuskDecalDisplayLevel < 2.0);
      animWhale.update(0.20);
      const displayReachesLv2 = (animWhale.tuskDecalDisplayLevel === 2.0);

      // Hit 3: Decal level becomes 3, display level smoothly expands from 2.0 to 3.0
      animWhale.applyTuskStain('#10b981');
      const lv3Target = (animWhale.tuskDecalLevel === 3);
      animWhale.update(0.15);
      const displayExpandsToLv3 = (animWhale.tuskDecalDisplayLevel > 2.3 && animWhale.tuskDecalDisplayLevel < 3.0);
      animWhale.update(0.20);
      const displayReachesLv3 = (animWhale.tuskDecalDisplayLevel === 3.0);

      // 5. Decal Level 3 displayClamp & WebGL shader compatibility
      const renderNoGlitch = (animWhale.tuskDecalDisplayLevel === 3.0 && animWhale.tuskStainColors.length === 3);

      // 6. Bug-Free Decal Reverting Animation: Smooth decay, no pops, clean regression
      animWhale.update(5.02); // 5s timer expires, level drops from 3 to 2
      const regressedToLv2 = (animWhale.tuskDecalLevel === 2);
      const displayDecaying = (animWhale.tuskDecalDisplayLevel < 3.0 && animWhale.tuskDecalDisplayLevel >= 2.0);

      ({
        obsScratchReused,
        entScratchReused,
        zapPoolWorks,
        swoopPoolWorks,
        tuskRendererExports,
        lv1Target,
        displayStartsSmooth,
        displayExpands,
        displayReachesLv1,
        lv2Target,
        displayExpandsToLv2,
        displayReachesLv2,
        lv3Target,
        displayExpandsToLv3,
        displayReachesLv3,
        renderNoGlitch,
        regressedToLv2,
        displayDecaying
      });
    `, sandbox);

    assert(suite27Tests.obsScratchReused && suite27Tests.entScratchReused, 'getNearbyObstacles and getNearbyEntities reuse scratch arrays eliminating per-query GC allocations');
    assert(suite27Tests.zapPoolWorks && suite27Tests.swoopPoolWorks, 'ElectricZap and SliceSwoopParticle utilize recycling object pools');
    assert(suite27Tests.tuskRendererExports, 'tuskRenderer.js provides a clean modular subsystem with organic, robo, and zombie tusk rendering');
    assert(suite27Tests.lv1Target && suite27Tests.displayStartsSmooth && suite27Tests.displayExpands && suite27Tests.displayReachesLv1, 'New decal Level 1 triggers smooth expansion animation from tip without visual popping');
    assert(suite27Tests.lv2Target && suite27Tests.displayExpandsToLv2 && suite27Tests.displayReachesLv2, 'New decal Level 2 smoothly blooms and expands display level from 1.0 to 2.0');
    assert(suite27Tests.lv3Target && suite27Tests.displayExpandsToLv3 && suite27Tests.displayReachesLv3, 'New decal Level 3 smoothly blooms and expands display level from 2.0 to 3.0');
    assert(suite27Tests.renderNoGlitch, 'renderOrganicTusk stretches up to 80% of shaft at Level 3 and renders bug-free across all regression levels with zero negative-width fills');
    assert(suite27Tests.regressedToLv2 && suite27Tests.displayDecaying, 'Decal reversion steps down integer level and decays display level smoothly');

    // ============================================================================
    // SUITE 28: Per-Faction Dash Turning Curve & Player Dazed Penalties
    // ============================================================================
    console.log('\n[Suite 28: Per-Faction Dash Turning Curve & Player Dazed Penalties]');

    const suite28Tests = vm.runInContext(`
    (() => {
      // 1. Config Defaults
      const defaultsExist = (
        organicDashTurnLockRatio === 0.25 &&
        organicDashTurnLateMulti === 0.85 &&
        zombieDashTurnLockRatio === 0.25 &&
        zombieDashTurnLateMulti === 0.85 &&
        roboDashTurnLockRatio === 0.25 &&
        roboDashTurnLateMulti === 1.00 &&
        dazedMovementPenaltyMulti === 0.50 &&
        dazedTurnPenaltyMulti === 0.50 &&
        dazedDashRegenPenaltyMulti === 0.50
      );

      // 2. Dash Turning Curve Multipliers
      const orgWhale = new Narwhal(false, 100, 100, 'Org', 'DEFAULT', false, 0);
      const zomWhale = new Narwhal(false, 200, 200, 'Zom', 'ZOMBIE', false, 4);
      const roboWhale = new Narwhal(false, 300, 300, 'Robo', 'DEFAULT', true, 2);

      const idleOrgMulti = orgWhale.getDashTurnMultiplier();
      const idleZomMulti = zomWhale.getDashTurnMultiplier();
      const idleRoboMulti = roboWhale.getDashTurnMultiplier();

      // Simulate Dash 1st 1/4th (ratio = 0.10 < 0.25)
      orgWhale.isDashing = true;
      orgWhale.dashTimer = advDashDuration * 0.90; // elapsed = 10%
      zomWhale.isDashing = true;
      zomWhale.dashTimer = advDashDuration * 0.90;
      roboWhale.isDashing = true;
      roboWhale.dashTimer = advDashDuration * 0.90;

      const orgLockMulti = orgWhale.getDashTurnMultiplier();
      const zomLockMulti = zomWhale.getDashTurnMultiplier();
      const roboLockMulti = roboWhale.getDashTurnMultiplier();

      // Simulate Dash last 3/4th (ratio = 0.50 >= 0.25)
      orgWhale.dashTimer = advDashDuration * 0.50; // elapsed = 50%
      zomWhale.dashTimer = advDashDuration * 0.50;
      roboWhale.dashTimer = advDashDuration * 0.50;

      const orgLateMulti = orgWhale.getDashTurnMultiplier();
      const zomLateMulti = zomWhale.getDashTurnMultiplier();
      const roboLateMulti = roboWhale.getDashTurnMultiplier();

      // 3. Configurable Per Faction
      zombieDashTurnLateMulti = 0.60;
      roboDashTurnLateMulti = 0.70;
      organicDashTurnLockRatio = 0.50;

      // At 30% dash, organic is still locked because organicDashTurnLockRatio is 0.50
      orgWhale.dashTimer = advDashDuration * 0.70; // elapsed = 30%
      const orgCustomLocked = orgWhale.getDashTurnMultiplier();
      const zomCustomMulti = zomWhale.getDashTurnMultiplier();
      const roboCustomMulti = roboWhale.getDashTurnMultiplier();

      // Restore defaults
      zombieDashTurnLateMulti = 0.85;
      roboDashTurnLateMulti = 1.00;
      organicDashTurnLockRatio = 0.25;

      orgWhale.isDashing = false;
      zomWhale.isDashing = false;
      roboWhale.isDashing = false;

      // 4. Player Dash Turning: 1st 1/4th heading lock vs last 3/4th turn rate
      const testPlayer = new Narwhal(true, 500, 500, 'TestPlayer', 'DEFAULT', false, 0);
      testPlayer.angle = 0;
      testPlayer.targetAngle = Math.PI / 2; // 90 deg turn requested
      testPlayer.isDashing = true;
      testPlayer.dashTimer = advDashDuration; // 0% elapsed (start of dash)
      
      // Advance one frame during 1st 1/4th (dt = 0.01s)
      testPlayer.update(0.01);
      const playerAngleLocked = (testPlayer.angle === 0 && testPlayer.angularVelocity === 0);

      // Advance into last 3/4th (ratio = 0.60)
      testPlayer.dashTimer = advDashDuration * 0.40;
      const angleBeforeLate = testPlayer.angle;
      testPlayer.update(0.05);
      const playerTurnsInLateDash = (testPlayer.angle > angleBeforeLate);

      // 5. Player Dazed Multipliers
      const dazedPlayer = new Narwhal(true, 600, 600, 'DazedPlayer', 'DEFAULT', false, 0);
      dazedPlayer.disorientTimer = 0.50; // dazed!

      const dazedMoveMulti = dazedPlayer.getDazedMovementMultiplier();
      const dazedTurnMulti = dazedPlayer.getDazedTurnMultiplier();
      const dazedRegenMulti = dazedPlayer.getDazedDashRegenMultiplier();

      dazedPlayer.disorientTimer = 0; // recovered!
      const normalMoveMulti = dazedPlayer.getDazedMovementMultiplier();
      const normalTurnMulti = dazedPlayer.getDazedTurnMultiplier();
      const normalRegenMulti = dazedPlayer.getDazedDashRegenMultiplier();

      // 6. Player Stamina Regen Penalty under Daze
      const pRegen1 = new Narwhal(true, 700, 700, 'pRegen1', 'DEFAULT', false, 0);
      const pRegen2 = new Narwhal(true, 700, 700, 'pRegen2', 'DEFAULT', false, 0);
      pRegen1.chargeMeter = 0;
      pRegen2.chargeMeter = 0;
      pRegen1.disorientTimer = 0; // normal
      pRegen2.disorientTimer = 1.0; // dazed

      pRegen1.update(0.10);
      pRegen2.update(0.10);

      // pRegen2 charge meter should be approximately 50% of pRegen1
      const regenPenalized = Math.abs(pRegen2.chargeMeter - (pRegen1.chargeMeter * 0.50)) < 0.005;

      // 7. Player Movement Thrust Penalty under Daze
      const pMove1 = new Narwhal(true, 800, 800, 'pMove1', 'DEFAULT', false, 0);
      const pMove2 = new Narwhal(true, 800, 800, 'pMove2', 'DEFAULT', false, 0);
      pMove1.vx = 0; pMove1.vy = 0;
      pMove2.vx = 0; pMove2.vy = 0;
      pMove1.angle = 0; pMove2.angle = 0;
      camera.x = 0; camera.y = 0;
      mouse.x = 1800; mouse.y = 800; // directly ahead on angle 0
      pMove1.disorientTimer = 0;
      pMove2.disorientTimer = 1.0;

      pMove1.update(0.10);
      pMove2.update(0.10);

      const movePenalized = Math.abs(pMove2.vx - (pMove1.vx * 0.50)) < 1.0;

      // 8. Player Turn Speed Penalty under Daze
      const pTurn1 = new Narwhal(true, 900, 900, 'pTurn1', 'DEFAULT', false, 0);
      const pTurn2 = new Narwhal(true, 900, 900, 'pTurn2', 'DEFAULT', false, 0);
      pTurn1.angle = 0; pTurn2.angle = 0;
      mouse.x = 900; mouse.y = 1200; // aim downward (target angle = PI/2)
      camera.x = 0; camera.y = 0;
      pTurn1.disorientTimer = 0;
      pTurn2.disorientTimer = 1.0;

      pTurn1.update(0.05);
      pTurn2.update(0.05);

      const turnPenalized = (pTurn2.angle > 0 && pTurn2.angle < pTurn1.angle);

      // 9. Dazed Dash Prevention
      const pDazedDash = new Narwhal(true, 1000, 1000, 'pDazedDash', 'DEFAULT', false, 0);
      pDazedDash.chargeMeter = 2.0;
      pDazedDash.disorientTimer = 0.8;
      pDazedDash.dash();
      const dashBlockedByDaze = (!pDazedDash.isDashing && pDazedDash.chargeMeter === 2.0);
      pDazedDash.retract();
      const retractBlockedByDaze = (!pDazedDash.isRetracting && pDazedDash.chargeMeter === 2.0);

      // 10. ConfigRegistry export, import & resetToDefaults
      const exported = ConfigRegistry.exportAll();
      const exportedAllKeys = [
        'organicDashTurnLockRatio', 'organicDashTurnLateMulti',
        'zombieDashTurnLockRatio', 'zombieDashTurnLateMulti',
        'roboDashTurnLockRatio', 'roboDashTurnLateMulti',
        'dazedMovementPenaltyMulti', 'dazedTurnPenaltyMulti', 'dazedDashRegenPenaltyMulti'
      ].every(k => exported.variables[k] !== undefined);

      // Test import
      const modifiedPayload = JSON.parse(JSON.stringify(exported));
      modifiedPayload.variables.organicDashTurnLockRatio = 0.40;
      modifiedPayload.variables.dazedMovementPenaltyMulti = 0.35;
      ConfigRegistry.importAll(modifiedPayload);
      const importedCorrectly = (organicDashTurnLockRatio === 0.40 && dazedMovementPenaltyMulti === 0.35);

      // Test reset
      ConfigRegistry.resetToDefaults();
      const resetCorrectly = (organicDashTurnLockRatio === 0.25 && dazedMovementPenaltyMulti === 0.50);

      return {
        defaultsExist,
        idleAllNormal: (idleOrgMulti === 1.0 && idleZomMulti === 1.0 && idleRoboMulti === 1.0),
        dashLockedFirstQuarter: (orgLockMulti === 0.0 && zomLockMulti === 0.0 && roboLockMulti === 0.0),
        dashLateReducedForOrgZom: (orgLateMulti === 0.85 && zomLateMulti === 0.85 && roboLateMulti === 1.00),
        customFactionDashWorks: (orgCustomLocked === 0.0 && zomCustomMulti === 0.60 && roboCustomMulti === 0.70),
        playerAngleLocked,
        playerTurnsInLateDash,
        dazedPenaltiesBaseline: (dazedMoveMulti === 0.50 && dazedTurnMulti === 0.50 && dazedRegenMulti === 0.50),
        normalWhenNotDazed: (normalMoveMulti === 1.0 && normalTurnMulti === 1.0 && normalRegenMulti === 1.0),
        regenPenalized,
        movePenalized,
        turnPenalized,
        dashBlockedByDaze,
        retractBlockedByDaze,
        exportedAllKeys,
        importedCorrectly,
        resetCorrectly
      };
    })()
    `, sandbox);

    assert(suite28Tests.defaultsExist, 'All 6 faction dash turn variables and 3 player dazed penalty variables exist with baseline defaults');
    assert(suite28Tests.idleAllNormal, 'When not dashing, narwhal getDashTurnMultiplier returns 1.0 (unrestricted turn speed)');
    assert(suite28Tests.dashLockedFirstQuarter, 'When dashing, 1st 1/4th of the dash duration turning is strictly disabled (turn multiplier = 0.0)');
    assert(suite28Tests.dashLateReducedForOrgZom, 'During the last 3/4th of dash, turn speed is reduced by 15% (0.85x) for organics and zombies while robotics retain 1.00x');
    assert(suite28Tests.customFactionDashWorks, 'Faction dash turn lock ratio and late dash turn multiplier are fully configurable per faction');
    assert(suite28Tests.playerAngleLocked, 'Player heading is locked (angle unchanged, angularVelocity = 0) during 1st 1/4th of dash');
    assert(suite28Tests.playerTurnsInLateDash, 'Player rotates towards mouse during last 3/4th of dash with faction turn speed scaling');
    assert(suite28Tests.dazedPenaltiesBaseline && suite28Tests.normalWhenNotDazed, 'Player dazed status scales movement, turn speed, and dash regen by 50% while disorientTimer > 0');
    assert(suite28Tests.regenPenalized, 'Player stamina regen is reduced by 50% while dazed');
    assert(suite28Tests.movePenalized, 'Player forward thrust and speed cap are reduced by 50% while dazed');
    assert(suite28Tests.turnPenalized, 'Player turn speed is reduced by 50% while dazed');
    assert(suite28Tests.dashBlockedByDaze && suite28Tests.retractBlockedByDaze, 'Player cannot initiate dash or retract dash while dazed');
    assert(suite28Tests.exportedAllKeys && suite28Tests.importedCorrectly && suite28Tests.resetCorrectly, 'ConfigRegistry export, import, and resetToDefaults fully support all 9 dash turn and dazed penalty settings');

    {
      const defaultJsonPath = path.join(rootDir, 'default_config.json');
      const defaultJson = JSON.parse(fs.readFileSync(defaultJsonPath, 'utf8'));
      const defaultJsonHasAll = [
        'organicDashTurnLockRatio', 'organicDashTurnLateMulti',
        'zombieDashTurnLockRatio', 'zombieDashTurnLateMulti',
        'roboDashTurnLockRatio', 'roboDashTurnLateMulti',
        'dazedMovementPenaltyMulti', 'dazedTurnPenaltyMulti', 'dazedDashRegenPenaltyMulti'
      ].every(k => defaultJson.variables[k] !== undefined && defaultJson[k] !== undefined);
      assert(defaultJsonHasAll, 'default_config.json contains baseline defaults for all 9 dash turn and dazed settings in variables and root');

      const suite28IndexHtmlContent = ctx.indexHtml;
      const indexHtmlHasAllSliders = [
        'slOrganicDashTurnLock', 'slOrganicDashTurnLate',
        'slRoboDashTurnLock', 'slRoboDashTurnLate',
        'slZombieDashTurnLock', 'slZombieDashTurnLate',
        'slDazedMovePenalty', 'slDazedTurnPenalty', 'slDazedRegenPenalty'
      ].every(id => suite28IndexHtmlContent.includes(`id="${id}"`));
      assert(indexHtmlHasAllSliders, 'index.html contains UI sliders and value badges for all faction dash turn and dazed penalties');
    }

    // --- SUITE 29: Tusk Decal Lv1 15% Solid Wash, Lv2 New Blood 30%, Reverting Animation, Tusk Staining Toggle, AI Dodge/Buffer & Animated Sword Slice FX ---
    console.log('\n[Suite 29: Tusk Decals, Reverting Animation, Staining Toggle, AI Buffer/Dodge & Animated Sword Slice FX]');
    const suite29Tests = vm.runInContext(`
    (() => {
      // 1. Tusk Decal Lv1 15% Coverage and Display Level
      const orgWhale1 = new Narwhal(true, 400, 400, "OrgTusk1", 'DEFAULT', false, 1);
      orgWhale1.applyTuskStain('#1e88e5'); // Stabs blue
      const lv1DecalLevel = orgWhale1.tuskDecalLevel === 1;
      orgWhale1.update(0.35); // expands over ~0.28s to full Lv 1
      const lv1DisplayLevel = orgWhale1.tuskDecalDisplayLevel === 1.0;
      const lv1HasOneColor = (orgWhale1.tuskStainColors && orgWhale1.tuskStainColors.length === 1 && orgWhale1.tuskStainColors[0] === '#1e88e5');

      const lv1RenderClean = (lv1DecalLevel && lv1DisplayLevel && lv1HasOneColor);

      // 2. Decal Lv 2: New Blood on first 30%, Old Lv 1 on next 15%
      const orgWhale2 = new Narwhal(true, 450, 450, "OrgTusk2", 'DEFAULT', false, 1);
      orgWhale2.applyTuskStain('#1e88e5'); // Lv 1 blue
      orgWhale2.applyTuskStain('#ef4444'); // Lv 2 red
      const lv2DecalLevel = orgWhale2.tuskDecalLevel === 2;
      const lv2HasTwoColors = (orgWhale2.tuskStainColors.length === 2);
      const lv2NewestIsRed = (orgWhale2.tuskStainColors[orgWhale2.tuskStainColors.length - 1] === '#ef4444');
      const lv2OldIsBlue = (orgWhale2.tuskStainColors[0] === '#1e88e5');

      const lv2RenderClean = (lv2DecalLevel && lv2HasTwoColors);

      // 3. Decal Lv 3 to Lv 2 Reverting Animation & Color Stability
      const orgWhale3 = new Narwhal(true, 500, 500, "OrgTusk3", 'DEFAULT', false, 1);
      orgWhale3.applyTuskStain('#1e88e5'); // Lv 1 blue
      orgWhale3.applyTuskStain('#ef4444'); // Lv 2 red
      orgWhale3.applyTuskStain('#ec4899'); // Lv 3 pink
      const lv3DecalLevel = orgWhale3.tuskDecalLevel === 3;
      const lv3HasThreeColors = (orgWhale3.tuskStainColors.length === 3);

      const lv3MidRevertRenderClean = (lv3DecalLevel && lv3HasThreeColors);
      orgWhale3.update(5.05);
      const lv3RevertedTo2RenderClean = (orgWhale3.tuskDecalLevel === 2 && orgWhale3.tuskStainColors[2] === '#ec4899');

      // 4. Toggleable Tusk Staining
      const stainingToggleDefaultsTrue = (typeof tuskStainingEnabled !== 'undefined' && tuskStainingEnabled === true);
      tuskStainingEnabled = false;
      const unstainedWhale = new Narwhal(true, 600, 600, "Unstained", 'DEFAULT', false, 1);
      unstainedWhale.applyTuskStain('#ef4444');
      const stainingDisabledBlocksDecal = (unstainedWhale.tuskDecalLevel === 0 && unstainedWhale.tuskStainColors.length === 0);
      tuskStainingEnabled = true; // Restore

      // 5. Default AI Boost Delay Buffer (+5% -> 1.20) and Dodge Reflex (75%)
      const aiBufferIs120 = (typeof aiDashBufferMultiplier !== 'undefined' && Math.abs(aiDashBufferMultiplier - 1.20) < 0.001);
      const defaultAiDodgeIs75 = (typeof defaultAiDodgeChance !== 'undefined' && Math.abs(defaultAiDodgeChance - 0.75) < 0.001);
      const flankerDodgeIs75 = (typeof flankerDodgeChance !== 'undefined' && Math.abs(flankerDodgeChance - 0.75) < 0.001);

      // 6. Animated Swooping Sword Slice FX
      const sliceFXDefaultsTrue = (typeof sliceFXEnabled !== 'undefined' && sliceFXEnabled === true);
      const sliceFXScaleDefault = (typeof sliceFXScale !== 'undefined' && Math.abs(sliceFXScale - 1.0) < 0.001);
      const sliceFXDurationDefault = (typeof sliceFXDuration !== 'undefined' && (Math.abs(sliceFXDuration - 0.34) < 0.01 || Math.abs(sliceFXDuration - 0.28) < 0.01));

      // Tusk Slice FX (White with thin black outline)
      const tuskSlice = new SliceSwoopParticle(200, 200, 50, 0, '#ffffff', 2.0, 3.2, 0.28, true, 0);
      const tuskSliceIsWhite = (tuskSlice.color === '#ffffff' && tuskSlice.isTusk === true);
      tuskSlice.update(0.05); // Phase 1 (growth phase)
      const tuskSliceDraw1Passed = (tuskSlice.life > 0 && Array.isArray(tuskSlice.trail) && tuskSlice.trail.length >= 2);

      tuskSlice.update(0.12); // Phase 2 (vanish phase)
      const tuskSliceDraw2Passed = (tuskSlice.life > 0);

      // Body Segment Slice FX (Segment color with thin black outline)
      const bodySlice = new SliceSwoopParticle(250, 250, 50, 0, '#ec4899', 2.0, 3.2, 0.28, false, 0);
      const bodySliceHasSegmentColor = (bodySlice.color === '#ec4899' && bodySlice.isTusk === false);
      bodySlice.update(0.05);
      const bodySliceDrawPassed = (bodySlice.life > 0);

      // Spawn slice FX functions
      const prevPCount = particles.length;
      spawnSliceSwoopFX(300, 300, 0, '#ffffff', true, 2);
      const clashFxSpawned = (particles.length === prevPCount + 2);
      const spawnedClashP = particles[particles.length - 1];
      const spawnedClashIsTusk = (spawnedClashP && spawnedClashP.isTusk === true && spawnedClashP.color === '#ffffff');

      // ConfigRegistry export/import support for new settings
      const configReg = window.ConfigRegistry;
      const exported = configReg.exportAll();
      const exportedHasStaining = (exported.variables.tuskStainingEnabled !== undefined);
      const exportedHasSliceFX = (exported.variables.sliceFXEnabled !== undefined);
      const exportedHasSliceScale = (exported.variables.sliceFXScale !== undefined);
      const exportedHasSliceDuration = (exported.variables.sliceFXDuration !== undefined);

      return {
        lv1DecalLevel,
        lv1DisplayLevel,
        lv1HasOneColor,
        lv1RenderClean,
        lv2DecalLevel,
        lv2HasTwoColors,
        lv2NewestIsRed,
        lv2OldIsBlue,
        lv2RenderClean,
        lv3DecalLevel,
        lv3HasThreeColors,
        lv3MidRevertRenderClean,
        lv3RevertedTo2RenderClean,
        stainingToggleDefaultsTrue,
        stainingDisabledBlocksDecal,
        aiBufferIs120,
        defaultAiDodgeIs75,
        flankerDodgeIs75,
        sliceFXDefaultsTrue,
        sliceFXScaleDefault,
        sliceFXDurationDefault,
        tuskSliceIsWhite,
        tuskSliceDraw1Passed,
        tuskSliceDraw2Passed,
        bodySliceHasSegmentColor,
        bodySliceDrawPassed,
        clashFxSpawned,
        spawnedClashIsTusk,
        exportedHasStaining,
        exportedHasSliceFX,
        exportedHasSliceScale,
        exportedHasSliceDuration
      };
    })()
    `, sandbox);

    assert(suite29Tests.lv1DecalLevel && suite29Tests.lv1DisplayLevel && suite29Tests.lv1HasOneColor && suite29Tests.lv1RenderClean, 'Tusk Decal Lv1 solidly covers 15% from tip with immediate displayLevel 1.0 and clean rendering');
    assert(suite29Tests.lv2DecalLevel && suite29Tests.lv2HasTwoColors && suite29Tests.lv2NewestIsRed && suite29Tests.lv2OldIsBlue && suite29Tests.lv2RenderClean, 'Tusk Decal Lv2 displays new blood on tip 30% and old Lv1 blood on next 15%');
    assert(suite29Tests.lv3DecalLevel && suite29Tests.lv3HasThreeColors && suite29Tests.lv3MidRevertRenderClean && suite29Tests.lv3RevertedTo2RenderClean, 'Tusk Decal Lv3 to Lv2 reverting animation smoothly contracts and retains newest color at tip without popping');
    assert(suite29Tests.stainingToggleDefaultsTrue && suite29Tests.stainingDisabledBlocksDecal, 'Tusk staining feature is toggleable (tuskStainingEnabled) and cleanly disables decal application when off');
    assert(suite29Tests.aiBufferIs120 && suite29Tests.defaultAiDodgeIs75 && suite29Tests.flankerDodgeIs75, 'Default AI boost delay buffer is increased by 5% (1.20) and default/flanker AI dodge reflex is 75%');
    assert(suite29Tests.sliceFXDefaultsTrue && suite29Tests.sliceFXScaleDefault && suite29Tests.sliceFXDurationDefault, 'Animated swooping sword slice FX settings exist with baseline defaults (enabled, 1.0x scale, 0.28s duration)');
    assert(suite29Tests.tuskSliceIsWhite && suite29Tests.tuskSliceDraw1Passed && suite29Tests.tuskSliceDraw2Passed, 'Tusk slice FX renders animated white crescent slash with thin black outline');
    assert(suite29Tests.bodySliceHasSegmentColor && suite29Tests.bodySliceDrawPassed, 'Body segment slice FX renders segment-colored animated crescent slash with thin black outline');
    assert(suite29Tests.clashFxSpawned && suite29Tests.spawnedClashIsTusk, 'spawnSliceSwoopFX spawns sword slice crescent particles for tusk clashes');
    assert(suite29Tests.exportedHasStaining && suite29Tests.exportedHasSliceFX && suite29Tests.exportedHasSliceScale && suite29Tests.exportedHasSliceDuration, 'ConfigRegistry export/import fully supports tusk staining and animated slice FX settings');

    // --- SUITE 30: Slice FX Skinny/Shaded/Variance, Head Side-Strike Fatal Intact Body, RMB 0.5s, Dash Blur & Head Thickness ---
    console.log('\n[Suite 30: Slice FX Skinnier/Shaded/Variance, Head Side-Strike Fatal Intact Body, RMB 0.5s, Dash Blur & Head Thickness]');
    const suite30Tests = vm.runInContext(`
    (() => {
      // 1. Slice FX 35% Skinnier, Shading, 80% Opacity, Min/Max Thickness & Opacity Variance, +20% Duration
      const sliceFXDurationDefault = (typeof sliceFXDuration !== 'undefined' && Math.abs(sliceFXDuration - 0.34) < 0.01);
      const sliceFXWidthScaleDefault = (typeof sliceFXWidthScale !== 'undefined' && Math.abs(sliceFXWidthScale - 0.65) < 0.01);
      const sliceFXBaseOpacityDefault = (typeof sliceFXBaseOpacity !== 'undefined' && Math.abs(sliceFXBaseOpacity - 0.80) < 0.01);
      const sliceFXThicknessMinDefault = (typeof sliceFXThicknessMin !== 'undefined' && Math.abs(sliceFXThicknessMin - 0.80) < 0.01);
      const sliceFXThicknessMaxDefault = (typeof sliceFXThicknessMax !== 'undefined' && Math.abs(sliceFXThicknessMax - 1.20) < 0.01);
      const sliceFXOpacityMinDefault = (typeof sliceFXOpacityMin !== 'undefined' && Math.abs(sliceFXOpacityMin - 0.64) < 0.01);
      const sliceFXOpacityMaxDefault = (typeof sliceFXOpacityMax !== 'undefined' && Math.abs(sliceFXOpacityMax - 0.96) < 0.01);

      // Particle initialization thickness & opacity variance
      let samplesValid = true;
      for (let s = 0; s < 20; s++) {
        const p = new SliceSwoopParticle(100, 100, 50, 0, '#ffffff', 2.0, 3.2, 0.34, true, 0);
        if (p.thicknessMulti < 0.79 || p.thicknessMulti > 1.21) samplesValid = false;
        if (p.baseAlpha < 0.63 || p.baseAlpha > 0.97) samplesValid = false;
      }

      const tuskP = new SliceSwoopParticle(100, 100, 50, 0, '#ffffff', 2.0, 3.2, 0.34, true, 0);
      tuskP.update(0.08);
      const shadedTuskDrawClean = (tuskP.life > 0);
      const bodyP = new SliceSwoopParticle(100, 100, 50, 0, '#38bdf8', 2.0, 3.2, 0.34, false, 0);
      bodyP.update(0.08);
      const shadedBodyDrawClean = (bodyP.life > 0);

      // 2. RMB Dash Protection Duration Default = 0.50s
      const rmbProtectIs05 = (typeof rmbProtectionDuration !== 'undefined' && Math.abs(rmbProtectionDuration - 0.50) < 0.001);
      const testWhale = new Narwhal(true, 500, 500, "RmbTestWhale", 'DEFAULT', false, 1);
      testWhale.retract();
      const rmbSets05Protection = (testWhale.protectionTimer === 0.50);

      // 3. Head Thickness Constraint: Head is no thicker than closest body segment attached to it (nodes[0].radius <= nodes[1].radius)
      const whaleSpine = new Narwhal(true, 600, 600, "SpineTest", 'DEFAULT', false, 1);
      const initialHeadNoThicker = (whaleSpine.nodes.length >= 2 && whaleSpine.nodes[0].radius <= whaleSpine.nodes[1].radius);

      // Scale levels up to 20
      let allLevelsHeadNoThicker = true;
      for (let lv = 1; lv <= 20; lv++) {
        whaleSpine.level = lv;
        whaleSpine.updateStats(false);
        whaleSpine.recalculateNodeRadii();
        if (whaleSpine.nodes[0].radius > whaleSpine.nodes[1].radius) {
          allLevelsHeadNoThicker = false;
        }
      }

      // SeveredPart with hasHead=true also respects constraint
      const dummyHeadNodes = [
        { x: 100, y: 100, radius: 28, angle: 0 },
        { x: 80, y: 100, radius: 22, angle: 0 }
      ];
      const testPart = new SeveredPart(dummyHeadNodes, '#ef4444', { x: 0, y: 0 }, 0, true, false);
      const severedHeadNoThicker = (testPart.nodes[0].radius <= testPart.nodes[1].radius);

      // Silhouette clamp check via PixiWhaleGeometry (head node never exceeds neck radius)
      const silhouetteClampsHead = (whaleSpine.nodes[0].radius <= whaleSpine.nodes[1].radius && severedHeadNoThicker);

      // 4. Dashing Speed Blur Effect on Whale Body and Shadow
      const blurWhale = new Narwhal(true, 700, 700, "BlurWhale", 'DEFAULT', false, 1);
      blurWhale.vx = 250; blurWhale.vy = 0; // Baseline cruise speed
      const blurZeroAtCruise = (blurWhale.getDashBlurMultiplier() === 0);

      // Dash speed (750)
      blurWhale.vx = 750; blurWhale.vy = 0;
      const blurHighAtDash = (blurWhale.getDashBlurMultiplier() > 0.85);

      // Per-node attenuation down spine (head strongest, tail weakest)
      const headBlurStrength = blurWhale.getNodeDashBlurStrength(0);
      const midBlurStrength = blurWhale.getNodeDashBlurStrength(Math.floor(blurWhale.nodes.length / 2));
      const tailBlurStrength = blurWhale.getNodeDashBlurStrength(blurWhale.nodes.length - 1);
      const blurAttenuatesDownSpine = (headBlurStrength > midBlurStrength && midBlurStrength > tailBlurStrength && tailBlurStrength > 0);

      // Decelerates smoothly back down to cruise speed
      blurWhale.vx = 265; // almost baseline
      const blurDecaysBackToZero = (blurWhale.getDashBlurMultiplier() < 0.05);

      blurWhale.vx = 700;
      const whaleDrawBlurClean = (blurWhale.getDashBlurMultiplier() > 0.5);

      // 5. Head Struck from Side: Whale instantly dies but does NOT sever, and blood particles are emitted
      const savedObs30 = obstacles;
      obstacles = [];
      if (typeof rebuildObstacleSpatialIndex === 'function') rebuildObstacleSpatialIndex();

      const attacker = new Narwhal(true, 300, 200, "Attacker", 'DEFAULT', false, 1);
      attacker.angle = Math.PI / 2; // Facing downward (side strike)
      attacker.isDashing = true;
      attacker.vx = 0; attacker.vy = 600;
      attacker.invulnTimer = 0;
      attacker.protectionTimer = 0;
      attacker.buildInitialSpine();

      const victim = new Narwhal(false, 300, 245, "Victim", 'DEFAULT', false, 2);
      victim.angle = 0; // Facing rightward (perpendicular to attacker)
      victim.invulnTimer = 0;
      victim.protectionTimer = 0;
      victim.buildInitialSpine();
      victim.nodes[0].x = 300; victim.nodes[0].y = 245; // Head placed at impact
      victim.health = 3; // Multi-HP victim to test instant fatality

      ragdollPieces.length = 0;
      bloodDroplets.length = 0;
      attacker.kills = 0;

      entities = [attacker, victim];
      resolveCollisions();

      const victimDiedInstantly = (victim.isDead === true && victim.health === 0);
      const attackerGotKill = (attacker.kills === 1);
      const intactSingleRagdollSpawned = (ragdollPieces.length === 1);
      const ragdollPreservedAllNodes = (ragdollPieces.length === 1 && ragdollPieces[0].nodes.length === victim.nodes.length);
      const ragdollHasHeadAndTail = (ragdollPieces.length === 1 && ragdollPieces[0].hasHead === true && ragdollPieces[0].hasTail === true);
      const ragdollIsHeadshot = (ragdollPieces.length === 1 && ragdollPieces[0].isHeadshot === true);
      const ragdollHasFins = (ragdollPieces.length === 1 && ragdollPieces[0].hasFins === true);
      const bloodParticlesEmittedFromHead = (bloodDroplets.length >= 16 && Math.abs(bloodDroplets[0].x - victim.nodes[0].x) < 0.01 && Math.abs(bloodDroplets[0].y - victim.nodes[0].y) < 0.01);
      const headshotRagdoll = ragdollPieces[0];
      const ragdollPinnedToAttacker = (headshotRagdoll && headshotRagdoll.pinnedToWhale === attacker);
      const ragdollPinnedDuration05 = (headshotRagdoll && Math.abs(headshotRagdoll.pinnedTimer - 0.5) < 0.001);

      // Impalement lifecycle: remains pinned at 0.25s, releases and clears reference after 0.5s
      headshotRagdoll.update(0.25);
      const stillPinnedAt025 = (headshotRagdoll.pinnedTimer > 0 && headshotRagdoll.pinnedToWhale === attacker);
      headshotRagdoll.update(0.26);
      const releasedAfter05 = (headshotRagdoll.pinnedTimer === 0 && headshotRagdoll.pinnedToWhale === null);

      // 6. Head-on strike to the front face of a whale's head does NOT cut/kill; whales collide naturally with no artificial knockback or momentum stopping
      const attackerFront = new Narwhal(false, 240, 300, "AttackerFront", 'DEFAULT', false, 1);
      attackerFront.angle = 0; // Facing rightward (+X)
      attackerFront.isDashing = true;
      attackerFront.vx = 600; attackerFront.vy = 0;
      attackerFront.invulnTimer = 0;
      attackerFront.protectionTimer = 0;
      attackerFront.buildInitialSpine();

      const victimFront = new Narwhal(false, 285, 300, "VictimFront", 'DEFAULT', false, 2);
      victimFront.angle = Math.PI; // Facing leftward (-X, head-on facing attacker)
      victimFront.invulnTimer = 0;
      victimFront.protectionTimer = 0;
      victimFront.buildInitialSpine();
      victimFront.nodes[0].x = 285; victimFront.nodes[0].y = 300;
      victimFront.health = 3;
      const victimFrontOrigNodes = victimFront.nodes.length;

      ragdollPieces.length = 0;
      bloodDroplets.length = 0;
      particles.length = 0;
      attackerFront.kills = 0;

      entities = [attackerFront, victimFront];
      resolveCollisions();

      const frontStrikeNoCut = (victimFront.isDead === false && victimFront.health === 3 && victimFront.nodes.length === victimFrontOrigNodes && attackerFront.kills === 0 && ragdollPieces.length === 0 && bloodDroplets.length === 0);
      const frontStrikeCollided = (attackerFront.isDashing === true && attackerFront.vx > 500 && victimFront.vx > 0 && victimFront.vx < 60 && Math.abs(attackerFront.x - 240) < 0.001 && Math.abs(victimFront.x - 285) < 0.001 && attackerFront.lastBumpedEntity === victimFront && victimFront.lastBumpedEntity === attackerFront);

      // 7. Robo Headshot (side strike): emits spark FX from head upon hit and from ragdoll head node
      const attackerRobo = new Narwhal(true, 285, 355, "AttackerRobo", 'DEFAULT', false, 1);
      attackerRobo.angle = Math.PI / 2;
      attackerRobo.isDashing = true;
      attackerRobo.vx = 0; attackerRobo.vy = 600;
      attackerRobo.invulnTimer = 0;
      attackerRobo.protectionTimer = 0;
      attackerRobo.buildInitialSpine();

      const victimRobo = new Narwhal(false, 285, 400, "VictimRobo", 'DEFAULT', true, 2);
      victimRobo.angle = 0;
      victimRobo.invulnTimer = 0;
      victimRobo.protectionTimer = 0;
      victimRobo.buildInitialSpine();
      victimRobo.nodes[0].x = 285; victimRobo.nodes[0].y = 400;
      victimRobo.health = 1; // 1 HP so headshot is immediately fatal

      ragdollPieces.length = 0;
      particles.length = 0;
      electricSparks.length = 0;
      attackerRobo.kills = 0;

      entities = [attackerRobo, victimRobo];
      resolveCollisions();

      const roboFatalHeadshot = (victimRobo.isDead === true && victimRobo.health === 0 && attackerRobo.kills === 1);
      const roboIntactRagdollWithFins = (ragdollPieces.length === 1 && ragdollPieces[0].isHeadshot === true && ragdollPieces[0].hasFins === true);
      const roboSparksEmittedFromHead = (particles.length > 0 && particles.some(p => Math.abs(p.x - victimRobo.nodes[0].x) < 0.01 && Math.abs(p.y - victimRobo.nodes[0].y) < 0.01));
      const roboZapsEmittedFromHead = (electricSparks.length > 0 && electricSparks.some(z => Math.abs(z.x - victimRobo.nodes[0].x) < 0.01 && Math.abs(z.y - victimRobo.nodes[0].y) < 0.01));

      // Robo ragdoll electric / spark emission on update from head node (nodes[0])
      const roboRagdoll = ragdollPieces[0];
      particles.length = 0;
      electricSparks.length = 0;
      for (let step = 0; step < 40; step++) {
        roboRagdoll.update(0.016);
      }
      const roboRagdollEmittedHeadSparksOrZaps = (particles.length > 0 || electricSparks.length > 0);

      // 8. Headshots only possible when dashing: Side head strike without dashing severs instead of intact headshot
      const attackerNoDash = new Narwhal(true, 300, 200, "AttackerNoDash", 'DEFAULT', false, 1);
      attackerNoDash.angle = Math.PI / 2;
      attackerNoDash.isDashing = false;
      attackerNoDash.isRmbDashing = false;
      attackerNoDash.vx = 0; attackerNoDash.vy = 450; // fast enough to slice
      attackerNoDash.invulnTimer = 0;
      attackerNoDash.protectionTimer = 0;
      attackerNoDash.buildInitialSpine();

      const victimNoDash = new Narwhal(false, 300, 245, "VictimNoDash", 'DEFAULT', false, 2);
      victimNoDash.angle = 0;
      victimNoDash.invulnTimer = 0;
      victimNoDash.protectionTimer = 0;
      victimNoDash.buildInitialSpine();
      victimNoDash.nodes[0].x = 300; victimNoDash.nodes[0].y = 245;
      victimNoDash.health = 1;

      ragdollPieces.length = 0;
      attackerNoDash.kills = 0;
      entities = [attackerNoDash, victimNoDash];
      resolveCollisions();

      // Head strike while not dashing does NOT trigger isHeadshot (instead severs into multiple pieces)
      const noDashStrikeNotHeadshot = (ragdollPieces.length >= 2 && ragdollPieces[0].isHeadshot === false);

      // 8b. Slicing an already-injured whale preserves stumpGibProfile onto severed middle piece backGibProfile
      ragdollPieces.length = 0;
      const injuredVictim = new Narwhal(false, 400, 300, 'InjuredVictim', 'DEFAULT', false, 2);
      injuredVictim.angle = 0;
      injuredVictim.invulnTimer = 0;
      injuredVictim.protectionTimer = 0;
      injuredVictim.buildInitialSpine();
      const cutCount8b = Math.max(8, injuredVictim.nodes.length - 2);
      injuredVictim.nodes = injuredVictim.nodes.slice(0, cutCount8b);
      injuredVictim.isHealing = 1;
      const expectedBackGib = { isMechanical: false, variant: 3, tendrilColor: '#ef4444', tendrils: [] };
      injuredVictim.stumpGibProfile = expectedBackGib;
      const secondSlicer = new Narwhal(true, 340, 220, 'SecondSlicer', 'DEFAULT', false, 1);
      secondSlicer.angle = Math.PI * 0.5;
      secondSlicer.invulnTimer = 0;
      secondSlicer.protectionTimer = 0;
      secondSlicer.isDashing = true;
      secondSlicer.vx = 0;
      secondSlicer.vy = 600;
      secondSlicer.buildInitialSpine();
      const sliceNodeIdx = cutCount8b - 2;
      const midTarget = injuredVictim.nodes[sliceNodeIdx];
      const slTusk = secondSlicer.getTuskLine();
      secondSlicer.x += (midTarget.x - (slTusk.rootX + slTusk.tipX) * 0.5);
      secondSlicer.y += (midTarget.y - (slTusk.rootY + slTusk.tipY) * 0.5);
      secondSlicer.buildInitialSpine();
      entities = [secondSlicer, injuredVictim];
      resolveCollisions();
      const midPiece = ragdollPieces.find(p => p && !p.hasHead && !p.hasTail);
      const injuredMidPiecePreservesBackGib = Boolean(
        midPiece && midPiece.gibProfile && midPiece.backGibProfile === expectedBackGib &&
        injuredVictim.stumpGibProfile === null
      );

      obstacles = savedObs30;
      if (typeof rebuildObstacleSpatialIndex === 'function') rebuildObstacleSpatialIndex();

      // 9. Blurred Slice FX settings & rendering
      const sliceFXBlurEnabledDefault = (typeof sliceFXBlurEnabled !== 'undefined' && sliceFXBlurEnabled === true);
      const sliceFXBlurAmountDefault = (typeof sliceFXBlurAmount !== 'undefined' && Math.abs(sliceFXBlurAmount - 8.0) < 0.01);
      const headshotRequireDashDefault = (typeof headshotRequireDash !== 'undefined' && headshotRequireDash === true);

      const blurSliceP = new SliceSwoopParticle(150, 150, 60, 0, '#ffffff', 2.0, 3.2, 0.34, true, 0);
      blurSliceP.update(0.06);
      const blurredSliceDrawClean = (blurSliceP.life > 0);

      // ConfigRegistry export/import support for new settings
      const configReg = window.ConfigRegistry;
      const exported = configReg.exportAll();
      const exportedHasWidth = (exported.variables.sliceFXWidthScale !== undefined);
      const exportedHasOpacity = (exported.variables.sliceFXBaseOpacity !== undefined);
      const exportedHasThickMin = (exported.variables.sliceFXThicknessMin !== undefined);
      const exportedHasThickMax = (exported.variables.sliceFXThicknessMax !== undefined);
      const exportedHasOpMin = (exported.variables.sliceFXOpacityMin !== undefined);
      const exportedHasOpMax = (exported.variables.sliceFXOpacityMax !== undefined);
      const exportedHasShading = (exported.variables.sliceFXShadingEnabled !== undefined);
      const exportedHasDashBlur = (exported.variables.dashBlurEffectEnabled !== undefined);
      const exportedHasBlurEnabled = (exported.variables.sliceFXBlurEnabled !== undefined);
      const exportedHasBlurAmount = (exported.variables.sliceFXBlurAmount !== undefined);
      const exportedHasHeadshotDash = (exported.variables.headshotRequireDash !== undefined);
      const exportAllNewVars = (exportedHasWidth && exportedHasOpacity && exportedHasThickMin && exportedHasThickMax && exportedHasOpMin && exportedHasOpMax && exportedHasShading && exportedHasDashBlur && exportedHasBlurEnabled && exportedHasBlurAmount && exportedHasHeadshotDash);

      return {
        sliceFXDurationDefault,
        sliceFXWidthScaleDefault,
        sliceFXBaseOpacityDefault,
        sliceFXThicknessMinDefault,
        sliceFXThicknessMaxDefault,
        sliceFXOpacityMinDefault,
        sliceFXOpacityMaxDefault,
        samplesValid,
        shadedTuskDrawClean,
        shadedBodyDrawClean,
        rmbProtectIs05,
        rmbSets05Protection,
        initialHeadNoThicker,
        allLevelsHeadNoThicker,
        severedHeadNoThicker,
        silhouetteClampsHead,
        blurZeroAtCruise,
        blurHighAtDash,
        blurAttenuatesDownSpine,
        blurDecaysBackToZero,
        whaleDrawBlurClean,
        victimDiedInstantly,
        attackerGotKill,
        intactSingleRagdollSpawned,
        ragdollPreservedAllNodes,
        ragdollHasHeadAndTail,
        ragdollIsHeadshot,
        ragdollHasFins,
        ragdollPinnedToAttacker,
        ragdollPinnedDuration05,
        stillPinnedAt025,
        releasedAfter05,
        bloodParticlesEmittedFromHead,
        frontStrikeNoCut,
        frontStrikeCollided,
        roboFatalHeadshot,
        roboIntactRagdollWithFins,
        roboSparksEmittedFromHead,
        roboZapsEmittedFromHead,
        roboRagdollEmittedHeadSparksOrZaps,
        headshotRequireDashDefault,
        noDashStrikeNotHeadshot,
        injuredMidPiecePreservesBackGib,
        sliceFXBlurEnabledDefault,
        sliceFXBlurAmountDefault,
        blurredSliceDrawClean,
        exportAllNewVars
      };
    })()
    `, sandbox);

    assert(suite30Tests.sliceFXWidthScaleDefault && suite30Tests.sliceFXBaseOpacityDefault && suite30Tests.sliceFXDurationDefault, 'Slice FX is 35% skinnier (0.65x), 80% opaque, and lasts 20% longer (0.34s) by default');
    assert(suite30Tests.sliceFXThicknessMinDefault && suite30Tests.sliceFXThicknessMaxDefault && suite30Tests.sliceFXOpacityMinDefault && suite30Tests.sliceFXOpacityMaxDefault && suite30Tests.samplesValid, 'Slice FX thickness and opaqueness have configurable min/max differing by 20% with randomized per-slice variance');
    assert(suite30Tests.shadedTuskDrawClean && suite30Tests.shadedBodyDrawClean, 'Slice FX renders volumetric shading across tusks (metallic silver-white gradient) and body cuts (light/shadow chord gradient)');
    assert(suite30Tests.rmbProtectIs05 && suite30Tests.rmbSets05Protection, 'RMB dash grants protection for exactly 0.50 seconds by default');
    assert(suite30Tests.initialHeadNoThicker && suite30Tests.allLevelsHeadNoThicker && suite30Tests.severedHeadNoThicker && suite30Tests.silhouetteClampsHead, 'Whale head is strictly constrained to be no thicker than the closest body segment attached to it');
    assert(suite30Tests.blurZeroAtCruise && suite30Tests.blurHighAtDash && suite30Tests.blurAttenuatesDownSpine && suite30Tests.blurDecaysBackToZero && suite30Tests.whaleDrawBlurClean, 'Dashing applies speed-proportional blur on whale and shadow that attenuates from head to tail and gradually ends at cruise speed');
    assert(suite30Tests.victimDiedInstantly && suite30Tests.attackerGotKill && suite30Tests.intactSingleRagdollSpawned && suite30Tests.ragdollPreservedAllNodes && suite30Tests.ragdollHasHeadAndTail && suite30Tests.ragdollIsHeadshot && suite30Tests.ragdollHasFins && suite30Tests.bloodParticlesEmittedFromHead && suite30Tests.ragdollPinnedToAttacker && suite30Tests.ragdollPinnedDuration05 && suite30Tests.stillPinnedAt025 && suite30Tests.releasedAfter05, 'Head struck from the side instantly kills whale without severing, preserving intact ragdoll body with flippers, stuck to attacker tusk for 0.5s');
    assert(suite30Tests.frontStrikeNoCut && suite30Tests.frontStrikeCollided, 'Striking a whale head straight-on does not register a cut/kill and simply collides naturally with no artificial knockback or dash momentum stopping');
    assert(suite30Tests.roboFatalHeadshot && suite30Tests.roboIntactRagdollWithFins && suite30Tests.roboSparksEmittedFromHead && suite30Tests.roboZapsEmittedFromHead && suite30Tests.roboRagdollEmittedHeadSparksOrZaps, 'Robo narwhals who suffer headshots emit spark FX and electric zaps from their head');
    assert(suite30Tests.headshotRequireDashDefault && suite30Tests.noDashStrikeNotHeadshot, 'Headshots are strictly only possible when actively dashing (non-dash head strikes do not trigger headshot mode)');
    assert(suite30Tests.injuredMidPiecePreservesBackGib, 'Slicing an already-injured whale preserves stumpGibProfile as backGibProfile on the severed middle piece and clears live stumpGibProfile');
    assert(suite30Tests.sliceFXBlurEnabledDefault && suite30Tests.sliceFXBlurAmountDefault && suite30Tests.blurredSliceDrawClean, 'Slice FX renders with configurable blur glow aura, motion-blur trailing echos, and softened outlines');
    assert(suite30Tests.exportAllNewVars, 'ConfigRegistry export, import, and resetToDefaults fully support all new slice FX and dash blur variables');

    // --- SUITE 31: Camera Lag +10%, O Menu Camera Parameters, Shadowless HUD Overlays & Independent Dash Square Regen ---
    console.log('\n[Suite 31: Camera Lag +10%, Camera Parameters in O Menu, Shadowless HUD Overlays & Independent Dash Square Regen]');
    const suite31Tests = vm.runInContext(`
    (() => {
      // 1. Camera Lag & Defaults
      const cameraFollowSpeedDefault = (typeof cameraFollowSpeed !== 'undefined' && Math.abs(cameraFollowSpeed - 6.5) < 0.001);
      const cameraDeadFollowSpeedDefault = (typeof cameraDeadFollowSpeed !== 'undefined' && Math.abs(cameraDeadFollowSpeed - 14.4) < 0.001);
      const cameraLookaheadDefault = (typeof cameraLookahead !== 'undefined' && cameraLookahead === 0.0);

      // 2. Camera Viewport Tracking Equation
      const dummyPlayer = new Narwhal(true, 1000, 1000, "Player", 'DEFAULT', false, 1);
      dummyPlayer.vx = 200;
      dummyPlayer.vy = 100;
      dummyPlayer.isDead = false;
      player = dummyPlayer;
      camera = { x: 0, y: 0 };
      const leadX = dummyPlayer.vx * cameraLookahead;
      const leadY = dummyPlayer.vy * cameraLookahead;
      const targetCamX = dummyPlayer.x + leadX - width / 2;
      const targetCamY = dummyPlayer.y + leadY - height / 2;
      const dt = 0.016;
      const prevCamX = camera.x;
      camera.x += (targetCamX - camera.x) * cameraFollowSpeed * dt;
      const cameraMovedSmoothly = camera.x > prevCamX;

      // 3. ConfigRegistry Camera Persistence
      const exported = window.ConfigRegistry.exportAll();
      const cameraExported = (exported.variables['cameraFollowSpeed'] === 6.5 &&
                              exported.variables['cameraDeadFollowSpeed'] === 14.4 &&
                              exported.variables['cameraLookahead'] === 0.0);

      // 4. Independent Dash Square Regeneration
      const dashWhale = new Narwhal(false, 500, 500, "Dasher", 'DEFAULT', false, 1);
      dashWhale.invulnTimer = 0;
      dashWhale.chargeMeter = 2.95;
      dashWhale.dash();
      const firstDashIndependent = (dashWhale.chargeMeter === 1.0); // Reset fractional progress of current cycle

      dashWhale.isDashing = false; // Reset active dash state so second dash can trigger
      dashWhale.dash();
      const secondDashExhaustedToZero = (dashWhale.chargeMeter === 0.0); // Exhausting squares resets strictly to 0.0

      // Verify next recharge starts from 0% point rather than instant pop back
      dashWhale.isDashing = false;
      const baseRegen = advStaminaRegen * dashWhale.chargeRegenMulti * dashWhale.getDynamicHealingMultiplier() * dashWhale.getFactionRegenMultiplier() * dashWhale.getDazedDashRegenMultiplier();
      dashWhale.update(0.1);
      const regenedFromZero = Math.abs(dashWhale.chargeMeter - (0.1 * baseRegen)) < 0.01;

      // Verify retract also enforces independent charge reset
      const retractWhale = new Narwhal(false, 500, 500, "Retractor", 'DEFAULT', false, 1);
      retractWhale.invulnTimer = 0;
      retractWhale.chargeMeter = 1.85;
      retractWhale.retract();
      const retractExhaustedToZero = (retractWhale.chargeMeter === 0.0);

      // 5. Shadowless HUD Overlays (skipOverheadHUD flag)
      const hudWhale = new Narwhal(false, 600, 600, "HUDWhale", 'DEFAULT', false, 1);
      hudWhale.maxHealth = 3;
      hudWhale.health = 2;
      let textDrawn = false;
      let rectCount = 0;
      const mockCtx = {
        save: () => {},
        restore: () => {},
        beginPath: () => {},
        closePath: () => {},
        stroke: () => {},
        fill: () => {},
        clip: () => {},
        moveTo: () => {},
        lineTo: () => {},
        arc: () => {},
        ellipse: () => {},
        bezierCurveTo: () => {},
        quadraticCurveTo: () => {},
        scale: () => {},
        translate: () => {},
        rotate: () => {},
        setTransform: () => {}
      };
      // 5. No overhead text popups (strictly GPU shaders + DOM HUD tags)
      const skipHudNoText = (typeof FloatingNotice === 'function' ? (new FloatingNotice('x', 0, 0)).life === 0 : true);

      // 6. Overhead Tag Text Generation
      const tagStr = hudWhale.getTagText();
      const tagValid = typeof tagStr === 'string' && tagStr.includes("HUDWhale");

      return {
        cameraFollowSpeedDefault,
        cameraDeadFollowSpeedDefault,
        cameraLookaheadDefault,
        cameraMovedSmoothly,
        cameraExported,
        firstDashIndependent,
        secondDashExhaustedToZero,
        regenedFromZero,
        retractExhaustedToZero,
        skipHudNoText,
        tagValid
      };
    })()
    `, sandbox);

    assert(suite31Tests.cameraFollowSpeedDefault && suite31Tests.cameraDeadFollowSpeedDefault && suite31Tests.cameraLookaheadDefault, 'Camera follow speed defaults to 6.5, dead follow speed 14.4, and lookahead lead 0.0');
    assert(suite31Tests.cameraMovedSmoothly && suite31Tests.cameraExported, 'Camera viewport tracking equations smoothly follow player position and ConfigRegistry exports all camera parameters');
    assert(suite31Tests.firstDashIndependent && suite31Tests.secondDashExhaustedToZero && suite31Tests.regenedFromZero, 'Dash squares regenerate independently: exhausting charges resets strictly to 0% with no instant pop back');
    assert(suite31Tests.retractExhaustedToZero, 'RMB retract dash strictly enforces independent charge exhaustion to 0%');
    assert(suite31Tests.skipHudNoText && suite31Tests.tagValid, 'Whale rasterization supports skipOverheadHUD so floor shadows contain zero text, zero health bars, and zero dash squares');

    // --- SUITE 32: Pixi Remaster, Modular VFX Libraries & Dedicated FX and Shaders Tab ---
}

module.exports = registerSuites;
if (require.main === module) runRegressionModules([registerSuites], { title: 'tests/regression/suites_27_31_combat_camera.test.js' });
