const { runRegressionModules } = require('../helpers/vm_harness');

function registerSuites(ctx) {
    const { vm, sandbox, assert, assertEqual, assertWithin, fs, path, rootDir, jsDir, mockCtx, canvasCalls, dummyElem, getMockElement, indexHtml, parsedDefaultCfg } = ctx;
    console.log('\n[Suite 17: Faction-Specific Slice Sounds, Metal Ripping & Electricity SFX]');
    const suite17Tests = vm.runInContext(`
      // 1. SoundFX API Completeness
      const sfxHasMeaty = (typeof sfx.playMeatySlice === 'function' && typeof sfx.playMeatySliceAt === 'function');
      const sfxHasMetal = (typeof sfx.playMetalRip === 'function' && typeof sfx.playMetalRipAt === 'function');
      const sfxHasZap = (typeof sfx.playElectricZap === 'function' && typeof sfx.playElectricZapAt === 'function');

      // Spy tracking
      let meatySliceCalls = 0;
      let metalRipCalls = 0;
      let electricZapCalls = 0;

      const origMeaty = sfx.playMeatySliceAt;
      const origMetal = sfx.playMetalRipAt;
      const origZap = sfx.playElectricZapAt;

      sfx.playMeatySliceAt = function(x, y, isFatal) { meatySliceCalls++; };
      sfx.playMetalRipAt = function(x, y, isFatal) { metalRipCalls++; };
      sfx.playElectricZapAt = function(x, y, scale) { electricZapCalls++; };

      const prevObstacles = obstacles;
      obstacles = [];

      // 2. Slicing an Organic Narwhal
      const attacker1 = new Narwhal(true, 480, 500, "Attacker1", 'DEFAULT', false, 1);
      attacker1.isDashing = true;
      attacker1.vx = 400; attacker1.vy = 0;
      attacker1.angle = 0;
      attacker1.invulnTimer = 0;
      attacker1.protectionTimer = 0;
      attacker1.buildInitialSpine();

      const organicVictim = new Narwhal(false, 515, 510, "OrganicVictim", 'DEFAULT', false, 2);
      organicVictim.angle = Math.PI / 2;
      organicVictim.isDashing = false;
      organicVictim.invulnTimer = 0;
      organicVictim.protectionTimer = 0;
      organicVictim.buildInitialSpine();

      entities = [attacker1, organicVictim];
      meatySliceCalls = 0;
      metalRipCalls = 0;
      electricZapCalls = 0;
      resolveCollisions();
      const organicSlicedWithMeaty = (meatySliceCalls > 0 && metalRipCalls === 0);

      // 3. Slicing a Robo Narwhal
      const attacker2 = new Narwhal(true, 480, 500, "Attacker2", 'DEFAULT', false, 1);
      attacker2.isDashing = true;
      attacker2.vx = 400; attacker2.vy = 0;
      attacker2.angle = 0;
      attacker2.invulnTimer = 0;
      attacker2.protectionTimer = 0;
      attacker2.buildInitialSpine();

      const roboVictim = new Narwhal(false, 515, 510, "RoboVictim", 'DEFAULT', false, 2);
      roboVictim.isRobo = true;
      roboVictim.angle = Math.PI / 2;
      roboVictim.isDashing = false;
      roboVictim.invulnTimer = 0;
      roboVictim.protectionTimer = 0;
      roboVictim.buildInitialSpine();

      entities = [attacker2, roboVictim];
      electricEffectEnabled = true;
      meatySliceCalls = 0;
      metalRipCalls = 0;
      electricZapCalls = 0;
      resolveCollisions();
      const roboSlicedWithMetalRip = (metalRipCalls > 0 && meatySliceCalls === 0);
      const roboSliceTriggeredZap = (electricZapCalls > 0);

      // 4. Fatal Kill on Organic Narwhal
      const deadOrganic = new Narwhal(false, 300, 300, "DeadOrg", 'DEFAULT', false, 1);
      deadOrganic.isDead = false;
      meatySliceCalls = 0;
      metalRipCalls = 0;
      deadOrganic.die();
      const organicKillPlayedMeaty = (meatySliceCalls > 0 && metalRipCalls === 0);

      // 5. Fatal Kill on Robo Narwhal
      const deadRobo = new Narwhal(false, 350, 350, "DeadRobo", 'DEFAULT', false, 1);
      deadRobo.isRobo = true;
      deadRobo.isDead = false;
      meatySliceCalls = 0;
      metalRipCalls = 0;
      deadRobo.die();
      const roboKillPlayedMetalRip = (metalRipCalls > 0 && meatySliceCalls === 0);

      // 6. Kill Jingle Elimination Check
      let jingleTriggered = false;
      const origPlayLevelUp = sfx.playLevelUp;
      sfx.playLevelUp = function() { jingleTriggered = true; };
      const levelingPlayer = new Narwhal(true, 400, 400, "Leveler", 'DEFAULT', false, 1);
      levelingPlayer.addKill();
      const killJingleEliminated = !jingleTriggered;
      sfx.playLevelUp = origPlayLevelUp;

      // 7. Ambient Ocean Track API & Lifecycle (No chords, pure simulated ocean with bubble popping)
      const ambientApiComplete = (
        typeof sfx.startAmbient === 'function' &&
        typeof sfx.stopAmbient === 'function' &&
        typeof sfx.setAmbientVolume === 'function' &&
        typeof sfx.updateAmbientMotion === 'function' &&
        typeof sfx.startAmbientBubbles === 'function' &&
        typeof sfx.triggerAmbientBubble === 'function' &&
        typeof sfx.stopAmbientBubbles === 'function'
      );

      const oceanAmbienceHasNoChords = (typeof sfx.ambientChimeSynth === 'undefined' || sfx.ambientChimeSynth === null);

      sfx.startAmbient();
      const ambientStarted = (sfx.ambientActive === true);
      const bubblesScheduled = (sfx.ambientBubbleTimer !== null);
      sfx.setAmbientVolume(0.40);
      const ambientVolumeSet = Math.abs(sfx.ambientVolume - 0.40) < 0.001;
      sfx.updateAmbientMotion(1.2);
      sfx.stopAmbient();
      const ambientStopped = (sfx.ambientActive === false && sfx.ambientBubbleTimer === null);

      // 8. Dynamic Pitch Swimming SFX
      const sfxHasSwimming = (typeof sfx.updateSwimming === 'function' && typeof sfx.stopSwimming === 'function');
      sfx.updateSwimming(0);
      const swimMutedAtZero = (sfx.currentSwimVol === 0);
      sfx.updateSwimming(70);
      const pitchSlow = sfx.currentSwimPitch;
      sfx.updateSwimming(220);
      const pitchCruise = sfx.currentSwimPitch;
      sfx.updateSwimming(600, true);
      const pitchDash = sfx.currentSwimPitch;
      const swimPitchScalesWithSpeed = (pitchSlow >= 65 && pitchCruise > pitchSlow && pitchDash > pitchCruise);
      sfx.stopSwimming();
      const swimStopped = (sfx.currentSwimVol === 0);

      // 9. Body Collisions & Rubbing SFX
      const sfxHasBodySounds = (
        typeof sfx.playBodyBump === 'function' &&
        typeof sfx.playBodyBumpAt === 'function' &&
        typeof sfx.playBodyRub === 'function' &&
        typeof sfx.playBodyRubAt === 'function'
      );

      let bodyBumpCalls = 0;
      let bodyRubCalls = 0;
      const origBump = sfx.playBodyBumpAt;
      const origRub = sfx.playBodyRubAt;
      sfx.playBodyBumpAt = function(x, y, spd, isRobo) { bodyBumpCalls++; };
      sfx.playBodyRubAt = function(x, y, spd, isRobo) { bodyRubCalls++; };

      // Whale-to-whale high speed bump
      const b1 = new Narwhal(false, 600, 600, "Bumper1", 'DEFAULT', false, 1);
      b1.angle = -Math.PI / 2;
      b1.vx = 220; b1.vy = 0;
      b1.buildInitialSpine();
      const b2 = new Narwhal(false, 620, 600, "Bumper2", 'DEFAULT', false, 2);
      b2.angle = -Math.PI / 2;
      b2.vx = -220; b2.vy = 0;
      b2.buildInitialSpine();
      entities = [b1, b2];
      bodyBumpCalls = 0;
      bodyRubCalls = 0;
      resolveCollisions();
      const bodyBumpTriggeredOnImpact = (bodyBumpCalls > 0);

      // Whale-to-whale rubbing friction
      const r1 = new Narwhal(false, 700, 700, "Rubber1", 'DEFAULT', false, 1);
      r1.angle = -Math.PI / 2;
      r1.vx = 28; r1.vy = 0;
      r1.buildInitialSpine();
      const r2 = new Narwhal(false, 715, 700, "Rubber2", 'DEFAULT', false, 2);
      r2.angle = -Math.PI / 2;
      r2.vx = 0; r2.vy = 0;
      r2.buildInitialSpine();
      entities = [r1, r2];
      bodyBumpCalls = 0;
      bodyRubCalls = 0;
      resolveCollisions();
      const bodyRubTriggeredOnFriction = (bodyRubCalls > 0);

      // 10. Non-musical Electric Sparks & AC Arc Discharge
      let sparksFired = false;
      try {
        sfx.playElectricZap(1.0);
        sparksFired = true;
      } catch (e) {
        sparksFired = false;
      }

      // 11. Bubble FX SFX (Spawn & Pop)
      const sfxHasBubbleFX = (
        typeof sfx.playBubbleSpawn === 'function' &&
        typeof sfx.playBubbleSpawnAt === 'function' &&
        typeof sfx.playBubblePop === 'function' &&
        typeof sfx.playBubblePopAt === 'function'
      );

      let bubbleSpawnCalls = 0;
      let bubblePopCalls = 0;
      const origBubbleSpawn = sfx.playBubbleSpawnAt;
      const origBubblePop = sfx.playBubblePopAt;
      sfx.playBubbleSpawnAt = function(x, y, r) { bubbleSpawnCalls++; };
      sfx.playBubblePopAt = function(x, y, r) { bubblePopCalls++; };

      // Create bubble particle (set chance to 1.0 temporarily to verify deterministic callback invocation)
      const prevBubbleChance = bubbleSfxChance;
      bubbleSfxChance = 1.0;
      bubbleSpawnCalls = 0;
      bubblePopCalls = 0;
      const bParticle = new BubbleParticle(200, 200, 5, -20);
      const bubbleSpawnedAudio = (bubbleSpawnCalls > 0);

      // Pop bubble particle
      bParticle.triggerPop();
      const bubblePoppedAudio = (bubblePopCalls > 0);
      bubbleParticles = [];
      bubbleSfxChance = prevBubbleChance;

      // 12. Bass Drone Elimination Verification
      sfx.startAmbientNative();
      const nativeHasNoBassOsc = (!sfx.nativeOsc1 && !sfx.nativeOsc2);
      const toneHasNoBassOsc = (!sfx.ambientDroneOsc1 && !sfx.ambientDroneOsc2);
      sfx.stopAmbientNative();

      // Restore mocks
      sfx.playMeatySliceAt = origMeaty;
      sfx.playMetalRipAt = origMetal;
      sfx.playElectricZapAt = origZap;
      sfx.playBodyBumpAt = origBump;
      sfx.playBodyRubAt = origRub;
      sfx.playBubbleSpawnAt = origBubbleSpawn;
      sfx.playBubblePopAt = origBubblePop;
      obstacles = prevObstacles;

      ({
        sfxHasMeaty,
        sfxHasMetal,
        sfxHasZap,
        organicSlicedWithMeaty,
        roboSlicedWithMetalRip,
        roboSliceTriggeredZap,
        organicKillPlayedMeaty,
        roboKillPlayedMetalRip,
        killJingleEliminated,
        ambientApiComplete,
        oceanAmbienceHasNoChords,
        ambientStarted,
        bubblesScheduled,
        ambientVolumeSet,
        ambientStopped,
        sfxHasSwimming,
        swimMutedAtZero,
        swimPitchScalesWithSpeed,
        swimStopped,
        sfxHasBodySounds,
        bodyBumpTriggeredOnImpact,
        bodyRubTriggeredOnFriction,
        sparksFired,
        sfxHasBubbleFX,
        bubbleSpawnedAudio,
        bubblePoppedAudio,
        nativeHasNoBassOsc,
        toneHasNoBassOsc
      });
    `, sandbox);

    assert(suite17Tests.sfxHasMeaty && suite17Tests.sfxHasMetal && suite17Tests.sfxHasZap, 'SoundFX exposes playMeatySlice, playMetalRip, and playElectricZap with spatial wrappers');
    assert(suite17Tests.organicSlicedWithMeaty, 'Slicing an organic or zombie narwhal triggers the meaty slice sound effect');
    assert(suite17Tests.roboSlicedWithMetalRip, 'Slicing a robo narwhal triggers the metallic ripping sound effect');
    assert(suite17Tests.roboSliceTriggeredZap, 'Electric spark effect on robo slice triggers electricity sfx');
    assert(suite17Tests.organicKillPlayedMeaty, 'Killing an organic narwhal triggers visceral meaty death sound');
    assert(suite17Tests.roboKillPlayedMetalRip, 'Killing a robo narwhal triggers metallic ripping destruction sound');
    assert(suite17Tests.killJingleEliminated, 'Major arpeggio jingle on whale kill is completely removed');
    assert(suite17Tests.ambientApiComplete, 'SoundFX exposes startAmbient, stopAmbient, setAmbientVolume, and updateAmbientMotion');
    assert(suite17Tests.ambientStarted && suite17Tests.ambientStopped && suite17Tests.ambientVolumeSet, 'Ambient ocean track lifecycle starts, adjusts volume, and stops cleanly');
    assert(suite17Tests.oceanAmbienceHasNoChords && suite17Tests.bubblesScheduled, 'Ocean background track plays pure water soundscape with sporadic bubble pops and no musical chords');
    assert(suite17Tests.nativeHasNoBassOsc && suite17Tests.toneHasNoBassOsc, 'Ambient ocean track completely removes low bass drone oscillators (55Hz and 82.4Hz)');
    assert(suite17Tests.sparksFired, 'Electric SFX produces chaotic spark discharge bursts without melodic notes');
    assert(suite17Tests.sfxHasBubbleFX, 'SoundFX exposes playBubbleSpawn and playBubblePop with radius scaling and spatial positioning');
    assert(suite17Tests.bubbleSpawnedAudio, 'Bubble particle creation triggers playBubbleSpawnAt sound effect');
    assert(suite17Tests.bubblePoppedAudio, 'Bubble particle popping triggers playBubblePopAt sound effect');
    assert(suite17Tests.sfxHasSwimming && suite17Tests.swimMutedAtZero && suite17Tests.swimPitchScalesWithSpeed && suite17Tests.swimStopped, 'Swimming SFX dynamically scales pitch higher with whale speed and mutes when stationary');
    assert(suite17Tests.sfxHasBodySounds && suite17Tests.bodyBumpTriggeredOnImpact && suite17Tests.bodyRubTriggeredOnFriction, 'Body-to-body collisions trigger blunt impact thuds and overlapping movement triggers rubbing friction SFX');
    assert(indexHtml.includes('id="cbThemeAmbientAudio"') && indexHtml.includes('id="slAmbientVolume"'), 'index.html contains Ambient Ocean Track toggle and volume slider');
    assert(parsedDefaultCfg.variables.ambientAudioEnabled === true && parsedDefaultCfg.variables.ambientAudioVolume === 0.65, 'default_config.json contains ambientAudioEnabled and ambientAudioVolume');

    // --- SUITE 18: Dedicated Sound Tab, Audio Balance Gating & RMB Protection ---
    console.log('\n[Suite 18: Dedicated Sound Tab, SFX Gating & RMB Dash Protection]');
    const suite18Tests = vm.runInContext(`
    (() => {
      // 1. Config baseline values
      const defaultElectricVol = (electricSfxVolume === 0.70);
      const defaultElectricChance = (electricSfxChance === 0.50);
      const defaultBubbleVol = (bubbleSfxVolume === 0.50);
      const defaultBubbleChance = (bubbleSfxChance === 0.50);
      const defaultSwimVol = (swimSfxVolume === 1.0);
      const defaultRmbProtect = (rmbProtectionDuration === 0.50 || rmbProtectionDuration === 0.75);

      // 2. Electric SFX Gating & Volume
      let electricZapCalls = 0;
      const origElectricZap = sfx.playElectricZap;
      sfx.playElectricZap = function(vol) { electricZapCalls++; };

      // Stochastic test over 300 calls (nominal 50% = 150; bounded [90, 210])
      electricZapCalls = 0;
      for (let i = 0; i < 300; i++) {
        sfx.playElectricZapAt(100, 100, 1.0);
      }
      const electric50PctGateActive = (electricZapCalls >= 90 && electricZapCalls <= 210);

      // Zero chance mutes completely
      electricSfxChance = 0.0;
      electricZapCalls = 0;
      for (let i = 0; i < 50; i++) sfx.playElectricZapAt(100, 100, 1.0);
      const electricZeroChanceMutes = (electricZapCalls === 0);

      // 100% chance triggers all
      electricSfxChance = 1.0;
      electricZapCalls = 0;
      for (let i = 0; i < 50; i++) sfx.playElectricZapAt(100, 100, 1.0);
      const electricFullChanceFiresAll = (electricZapCalls === 50);

      // Bypass chance argument
      electricSfxChance = 0.0;
      electricZapCalls = 0;
      sfx.playElectricZapAt(100, 100, 1.0, true);
      const electricBypassFires = (electricZapCalls === 1);

      sfx.playElectricZap = origElectricZap;
      electricSfxChance = 0.50;

      // 3. Bubble SFX Gating & Volume
      let bubbleSpawnAtCalls = 0;
      let bubblePopAtCalls = 0;
      const origSpawnAt = sfx.playBubbleSpawnAt;
      const origPopAt = sfx.playBubblePopAt;
      sfx.playBubbleSpawnAt = function(x, y, r) { bubbleSpawnAtCalls++; };
      sfx.playBubblePopAt = function(x, y, r) { bubblePopAtCalls++; };

      bubbleSfxChance = 0.50;
      bubbleSpawnAtCalls = 0;
      for (let i = 0; i < 300; i++) {
        new BubbleParticle(300, 300, 4, -10);
      }
      const bubble50PctSpawnActive = (bubbleSpawnAtCalls >= 90 && bubbleSpawnAtCalls <= 210);

      // Zero chance mutes bubble sound
      bubbleSfxChance = 0.0;
      bubbleSpawnAtCalls = 0;
      for (let i = 0; i < 50; i++) new BubbleParticle(300, 300, 4, -10);
      const bubbleZeroChanceMutes = (bubbleSpawnAtCalls === 0);

      sfx.playBubbleSpawnAt = origSpawnAt;
      sfx.playBubblePopAt = origPopAt;
      bubbleSfxChance = 0.50;
      bubbleParticles = [];

      // 4. RMB Dash Parity & Protection
      const testWhale = new Narwhal(true, 500, 500, "RmbHero", 'DEFAULT', false, 1);
      testWhale.buildInitialSpine();

      let dashSfxCalled = false;
      const origPlayDash = sfx.playDash;
      sfx.playDash = function() { dashSfxCalled = true; };

      // Trigger RMB retract dash
      dashSfxCalled = false;
      siltParticles = [];
      testWhale.retract();

      const rmbDashTriggeredAudio = dashSfxCalled;
      const rmbHasNoProtectionTimer = (testWhale.protectionTimer === 0);
      const rmbSpawnedStartSilt = (siltParticles.length > 0);

      // During retract update: flank and wake cavitation bubbles
      bubbleParticles = [];
      for (let f = 0; f < 6; f++) {
        testWhale.update(0.016);
      }
      const rmbSpawnedBubbles = (bubbleParticles.length > 0);

      // Finish retract: triggers end silt puff and post-dash bubble stream
      testWhale.retractTimer = 0.001;
      siltParticles = [];
      testWhale.update(0.016); // elapses retractTimer
      const rmbHasPostDashStream = (testWhale.postDashBubbleTimer > 0);
      const rmbSpawnedEndSilt = (siltParticles.length > 0);

      sfx.playDash = origPlayDash;

      // 5. Combat Collision: Protection Deflects Attacks
      const attacker = new Narwhal(true, 480, 500, "Attacker", 'DEFAULT', false, 1);
      attacker.isDashing = true;
      attacker.vx = 400; attacker.vy = 0;
      attacker.angle = 0;
      attacker.invulnTimer = 0;
      attacker.protectionTimer = 0;
      attacker.buildInitialSpine();

      const victim = new Narwhal(false, 515, 510, "ProtectedVictim", 'DEFAULT', false, 2);
      victim.angle = Math.PI / 2;
      victim.isDashing = false;
      victim.invulnTimer = 0;
      victim.protectionTimer = 0.75;
      victim.buildInitialSpine();
      const initVictimSegments = victim.segments ? victim.segments.length : 3;

      entities = [attacker, victim];
      resolveCollisions();
      const victimProtectedFromSlice = ((victim.segments ? victim.segments.length : 3) === initVictimSegments && !victim.isDead);

      // 6. UI Synchronization & Sound Tab
      let soundTabActiveInAllTabs = false;
      if (typeof allTabIds !== 'undefined') {
        soundTabActiveInAllTabs = allTabIds.includes('Sound');
      }

      // Bidirectional Ambient Sync
      const cbTheme = document.getElementById('cbThemeAmbientAudio');
      const cbSound = document.getElementById('cbSoundAmbientAudio');
      let syncToggleWorks = false;
      if (cbTheme && cbSound && typeof updateAmbientAudioEnabled === 'function') {
        updateAmbientAudioEnabled(false);
        const syncOff = (!ambientAudioEnabled && !cbTheme.checked && !cbSound.checked);
        updateAmbientAudioEnabled(true);
        const syncOn = (ambientAudioEnabled && cbTheme.checked && cbSound.checked);
        syncToggleWorks = syncOff && syncOn;
      }

      const slAmbient = document.getElementById('slAmbientVolume');
      const slSoundAmbient = document.getElementById('slSoundAmbientVolume');
      let syncVolumeWorks = false;
      if (slAmbient && slSoundAmbient && typeof updateAmbientAudioVolume === 'function') {
        updateAmbientAudioVolume(0.40);
        const sync40 = (ambientAudioVolume === 0.40 && parseFloat(slAmbient.value) === 0.40 && parseFloat(slSoundAmbient.value) === 0.40);
        updateAmbientAudioVolume(0.65);
        const sync65 = (ambientAudioVolume === 0.65 && parseFloat(slAmbient.value) === 0.65 && parseFloat(slSoundAmbient.value) === 0.65);
        syncVolumeWorks = sync40 && sync65;
      }

      // 7. ConfigRegistry Export / Import for new sound settings
      const soundExport = window.ConfigRegistry.exportAll();
      const exportHasAllSoundVars = (
        soundExport.variables.electricSfxVolume === 0.70 &&
        soundExport.variables.electricSfxChance === 0.50 &&
        soundExport.variables.bubbleSfxVolume === 0.50 &&
        soundExport.variables.bubbleSfxChance === 0.50 &&
        soundExport.variables.swimSfxVolume === 1.0 &&
        (soundExport.variables.rmbProtectionDuration === 0.50 || soundExport.variables.rmbProtectionDuration === 0.75)
      );

      window.ConfigRegistry.importAll({
        variables: {
          electricSfxVolume: 0.35,
          electricSfxChance: 0.25,
          bubbleSfxVolume: 0.20,
          bubbleSfxChance: 0.80,
          swimSfxVolume: 0.85,
          rmbProtectionDuration: 1.25
        }
      });

      const importAppliedSound = (
        electricSfxVolume === 0.35 &&
        electricSfxChance === 0.25 &&
        bubbleSfxVolume === 0.20 &&
        bubbleSfxChance === 0.80 &&
        swimSfxVolume === 0.85 &&
        rmbProtectionDuration === 1.25
      );

      // Restore defaults
      window.ConfigRegistry.resetToDefaults();
      const resetRestoredSound = (
        electricSfxVolume === 0.70 &&
        electricSfxChance === 0.50 &&
        bubbleSfxVolume === 0.50 &&
        bubbleSfxChance === 0.50 &&
        swimSfxVolume === 1.0 &&
        (rmbProtectionDuration === 0.50 || rmbProtectionDuration === 0.75)
      );

      return {
        defaultElectricVol,
        defaultElectricChance,
        defaultBubbleVol,
        defaultBubbleChance,
        defaultSwimVol,
        defaultRmbProtect,
        electric50PctGateActive,
        electricZeroChanceMutes,
        electricFullChanceFiresAll,
        electricBypassFires,
        bubble50PctSpawnActive,
        bubbleZeroChanceMutes,
        rmbDashTriggeredAudio,
        rmbHasNoProtectionTimer,
        rmbSpawnedStartSilt,
        rmbSpawnedBubbles,
        rmbHasPostDashStream,
        rmbSpawnedEndSilt,
        victimProtectedFromSlice,
        soundTabActiveInAllTabs,
        syncToggleWorks,
        syncVolumeWorks,
        exportHasAllSoundVars,
        importAppliedSound,
        resetRestoredSound,
        soundExportVars: soundExport.variables
      };
    })()
    `, sandbox);

    assert(suite18Tests.defaultElectricVol && suite18Tests.defaultElectricChance, 'Electric SFX defaults to 30% quieter (0.70) and 50% trigger chance');
    assert(suite18Tests.electric50PctGateActive, 'Electric SFX enforces 50% trigger chance gate under normal playback');
    assert(suite18Tests.electricZeroChanceMutes && suite18Tests.electricFullChanceFiresAll && suite18Tests.electricBypassFires, 'Electric SFX chance gate can be configured from 0% to 100% or bypassed for tests');
    assert(suite18Tests.defaultBubbleVol && suite18Tests.defaultBubbleChance, 'Bubble SFX defaults to 50% quieter (0.50) and 50% trigger chance');
    assert(suite18Tests.bubble50PctSpawnActive && suite18Tests.bubbleZeroChanceMutes, 'Bubble particle creation and popping respects 50% chance gating');
    assert(suite18Tests.defaultRmbProtect && suite18Tests.rmbHasNoProtectionTimer, 'RMB dash no longer grants invincibility/protectionTimer (default rmbProtectionDuration preserved for shields)');
    assert(suite18Tests.rmbDashTriggeredAudio && suite18Tests.rmbSpawnedStartSilt, 'RMB dash creates same start visual silt burst and dash audio surge as LMB dash');
    assert(suite18Tests.rmbSpawnedBubbles, 'RMB dash creates active flank and wake cavitation bubbles along reverse movement path');
    assert(suite18Tests.rmbSpawnedEndSilt && suite18Tests.rmbHasPostDashStream, 'RMB dash finish creates end silt puff and post-dash blowhole stream');
    assert(suite18Tests.victimProtectedFromSlice, 'Active protection timer prevents slices, cuts, and damage during collision resolution');
    assert(suite18Tests.soundTabActiveInAllTabs, 'Settings window allTabIds includes Sound tab');
    assert(suite18Tests.syncToggleWorks && suite18Tests.syncVolumeWorks, 'Themes menu and Sound tab provide bidirectional synchronization for ambient audio');
    assert(suite18Tests.exportHasAllSoundVars && suite18Tests.importAppliedSound && suite18Tests.resetRestoredSound, 'ConfigRegistry export, import, and resetToDefaults support all sound and RMB protection variables');
    assert(indexHtml.includes('id="tabBtnSound"') && indexHtml.includes('id="tabContentSound"'), 'index.html contains dedicated Sound tab button and content container');
    assert(indexHtml.includes('id="slElectricSfxVolume"') && indexHtml.includes('id="slElectricSfxChance"'), 'index.html contains electric SFX volume and chance sliders');
    assert(indexHtml.includes('id="slBubbleSfxVolume"') && indexHtml.includes('id="slBubbleSfxChance"'), 'index.html contains bubble SFX volume and chance sliders');
    assert(indexHtml.includes('id="slRmbProtectionDuration"'), 'index.html contains RMB protection duration slider');
    assert(parsedDefaultCfg.variables.electricSfxVolume === 0.7 && parsedDefaultCfg.variables.electricSfxChance === 0.5, 'default_config.json contains baseline electric SFX configuration');
    assert(parsedDefaultCfg.variables.bubbleSfxVolume === 0.5 && parsedDefaultCfg.variables.bubbleSfxChance === 0.5, 'default_config.json contains baseline bubble SFX configuration');
    assert(parsedDefaultCfg.variables.swimSfxVolume === 1.0 && (parsedDefaultCfg.variables.rmbProtectionDuration === 0.5 || parsedDefaultCfg.variables.rmbProtectionDuration === 0.50 || parsedDefaultCfg.variables.rmbProtectionDuration === 0.75), 'default_config.json contains swimming SFX and RMB protection duration');

    // --- SUITE 19: Seabed Silt Ground Disturbance, Mystical Protection Deflection & Water Displacement Dash SFX ---
    console.log('\n[Suite 19: Seabed Silt SFX, Mystical Protection Deflection & Water Displacement Dash]');
    const suite19Tests = vm.runInContext(`
    (() => {
      // 1. Water Displacement Dash SFX
      const dashMethodsExist = (typeof sfx.playDash === 'function' && typeof sfx.playDashAt === 'function');
      const defaultDashVol = (dashSfxVolume === 0.85);

      let capturedDashVol = null;
      const origPlayDash = sfx.playDash;
      sfx.playDash = function(vol = 1.0) {
        capturedDashVol = vol * dashSfxVolume;
      };

      // Trigger player dash
      const dashWhale = new Narwhal(true, 500, 500, "Dasher", 'DEFAULT', false, 1);
      dashWhale.buildInitialSpine();
      dashWhale.dash();
      const dashTriggeredAudio = (capturedDashVol !== null && capturedDashVol > 0);
      sfx.playDash = origPlayDash;

      // Verify Tone or native synthesis components for low muffled displacement (no high-frequency 1400Hz opening)
      const hasDisplacementComponents = (sfx.dashDisplacementFilter !== undefined || sfx.useTone === false);

      // 2. Seabed Silt Ground Disturbance SFX
      const siltMethodsExist = (typeof sfx.playSiltDisturbance === 'function' && typeof sfx.playSiltDisturbanceAt === 'function');
      const defaultSiltVol = (siltSfxVolume === 0.25);

      let siltDisturbanceTriggered = false;
      let siltCountReceived = 0;
      const origSiltDisturbanceAt = sfx.playSiltDisturbanceAt;
      sfx.playSiltDisturbanceAt = function(x, y, count, speedMulti, isDash) {
        if (!isDash) {
          siltDisturbanceTriggered = true;
          siltCountReceived = count;
        }
      };

      // Calling spawnSiltBurst should trigger playSiltDisturbanceAt when not dashing
      siltParticles = [];
      spawnSiltBurst(600, 600, 12, 0, Math.PI, 1.2, false);
      const siltBurstPlayedAudio = siltDisturbanceTriggered && (siltCountReceived === 12);

      // Calling spawnSiltBurst with isDash=true should NOT play audio
      let dashSiltPlayedAudio = false;
      sfx.playSiltDisturbanceAt = function(x, y, count, speedMulti, isDash) {
        if (!isDash) dashSiltPlayedAudio = true;
      };
      spawnSiltBurst(600, 600, 12, 0, Math.PI, 1.2, true);
      const siltSilencedOnDash = !dashSiltPlayedAudio;
      sfx.playSiltDisturbanceAt = origSiltDisturbanceAt;

      // 3. Mystical Protection & Invulnerability Strike SFX
      const deflectMethodsExist = (typeof sfx.playProtectionDeflect === 'function' && typeof sfx.playProtectionDeflectAt === 'function');
      const defaultDeflectVol = (deflectSfxVolume === 0.60);

      let deflectCalls = 0;
      const origDeflectAt = sfx.playProtectionDeflectAt;
      sfx.playProtectionDeflectAt = function(x, y) {
        deflectCalls++;
      };

      // Case A: Attacker strikes whale with active protectionTimer (e.g. from RMB dash)
      const atkA = new Narwhal(true, 480, 500, "AttackerA", 'DEFAULT', false, 1);
      atkA.isDashing = true;
      atkA.vx = 400; atkA.vy = 0;
      atkA.angle = 0;
      atkA.buildInitialSpine();

      const vicA = new Narwhal(false, 515, 510, "ProtectedVic", 'DEFAULT', false, 2);
      vicA.angle = Math.PI / 2;
      vicA.protectionTimer = 0.75;
      vicA.invulnTimer = 0;
      vicA.buildInitialSpine();

      const savedObs19 = obstacles;
      obstacles = [];
      entities = [atkA, vicA];
      resolveCollisions();
      const deflectFiredOnProtection = (deflectCalls > 0);

      // Case B: Attacker strikes whale with active invulnTimer (invulnerability)
      deflectCalls = 0;
      const atkB = new Narwhal(true, 480, 500, "AttackerB", 'DEFAULT', false, 3);
      atkB.isDashing = true;
      atkB.vx = 400; atkB.vy = 0;
      atkB.angle = 0;
      atkB.buildInitialSpine();

      const vicB = new Narwhal(false, 515, 510, "InvulnVic", 'DEFAULT', false, 4);
      vicB.angle = Math.PI / 2;
      vicB.protectionTimer = 0;
      vicB.invulnTimer = 1.5;
      vicB.buildInitialSpine();

      entities = [atkB, vicB];
      resolveCollisions();
      obstacles = savedObs19;
      const deflectFiredOnInvuln = (deflectCalls > 0);
      sfx.playProtectionDeflectAt = origDeflectAt;

      // 4. ConfigRegistry Export / Import & Defaults
      const exportData = window.ConfigRegistry.exportAll();
      const hasExportVars = (
        exportData.variables.dashSfxVolume === 0.85 &&
        exportData.variables.siltSfxVolume === 0.25 &&
        exportData.variables.deflectSfxVolume === 0.60
      );

      window.ConfigRegistry.importAll({
        variables: {
          dashSfxVolume: 0.45,
          siltSfxVolume: 0.35,
          deflectSfxVolume: 0.25
        }
      });

      const importApplied = (
        dashSfxVolume === 0.45 &&
        siltSfxVolume === 0.35 &&
        deflectSfxVolume === 0.25
      );

      window.ConfigRegistry.resetToDefaults();
      const resetRestored = (
        dashSfxVolume === 0.85 &&
        siltSfxVolume === 0.25 &&
        deflectSfxVolume === 0.60
      );

      // 5. RMB Dash Does NOT Produce Retract / Collision Thud
      let retractCalled = false;
      const origPlayRetract = sfx.playRetract;
      sfx.playRetract = function() { retractCalled = true; };

      const testRmbWhale = new Narwhal(true, 500, 500, "RmbNoThud", 'DEFAULT', false, 1);
      testRmbWhale.buildInitialSpine();
      testRmbWhale.retract();
      const rmbDidNotCallRetractThud = !retractCalled;
      sfx.playRetract = origPlayRetract;

      const hasSmoothDashSynth = (sfx.dashFluidSwell !== undefined || sfx.useTone === false);

      return {
        dashMethodsExist,
        defaultDashVol,
        dashTriggeredAudio,
        hasDisplacementComponents,
        hasSmoothDashSynth,
        siltMethodsExist,
        defaultSiltVol,
        siltBurstPlayedAudio,
        siltSilencedOnDash,
        deflectMethodsExist,
        defaultDeflectVol,
        deflectFiredOnProtection,
        deflectFiredOnInvuln,
        hasExportVars,
        importApplied,
        resetRestored,
        rmbDidNotCallRetractThud
      };
    })()
    `, sandbox);

    assert(suite19Tests.dashMethodsExist && suite19Tests.defaultDashVol && suite19Tests.dashTriggeredAudio, 'Low muffled water displacement dash SFX replaces old dash sound and scales with dashSfxVolume');
    assert(suite19Tests.hasDisplacementComponents && suite19Tests.hasSmoothDashSynth, 'Dash SFX uses smooth hydrodynamic fluid swell without percussive thud kick');
    assert(suite19Tests.rmbDidNotCallRetractThud, 'RMB dash produces pure smooth dash audio and does NOT produce collision thud SFX');
    assert(suite19Tests.siltMethodsExist && suite19Tests.defaultSiltVol && suite19Tests.siltBurstPlayedAudio && suite19Tests.siltSilencedOnDash, 'Seabed silt disturbance SFX triggers low muffled sand audio upon particle burst and is silenced when dashing');
    assert(suite19Tests.deflectMethodsExist && suite19Tests.defaultDeflectVol, 'Mystical protection deflection SFX exposes playProtectionDeflect and defaults to 0.60');
    assert(suite19Tests.deflectFiredOnProtection && suite19Tests.deflectFiredOnInvuln, 'Tusk strike against protected or invulnerable narwhal triggers muffled mystical deflection SFX');
    assert(suite19Tests.hasExportVars && suite19Tests.importApplied && suite19Tests.resetRestored, 'ConfigRegistry export, import, and resetToDefaults support dash, silt, and deflect SFX variables');
    assert(indexHtml.includes('id="tabContentCombat"') && indexHtml.slice(indexHtml.indexOf('id="tabContentCombat"'), indexHtml.indexOf('id="tabContentCosmetics"')).includes('id="slRmbProtectionDuration"'), 'RMB Dash & Protection option is placed inside Combat tab');
    assert(!indexHtml.slice(indexHtml.indexOf('id="tabContentSound"')).includes('id="slRmbProtectionDuration"'), 'RMB option is removed from Sound tab');
    assert(indexHtml.includes('id="slDashSfxVolume"') && indexHtml.includes('id="valDashSfxVolume"'), 'index.html contains water displacement dash SFX slider in Sound tab');
    assert(indexHtml.includes('id="slSiltSfxVolume"') && indexHtml.includes('id="valSiltSfxVolume"'), 'index.html contains seabed sand/silt ground disturbance SFX slider in Sound tab');
    assert(indexHtml.includes('id="slDeflectSfxVolume"') && indexHtml.includes('id="valDeflectSfxVolume"'), 'index.html contains mystical protection deflection SFX slider in Sound tab');
    // --- SUITE 20: Tusk-on-Robo Clash SFX, Living Segment Electric Gating, Blade-on-Flesh Slice & Modular Robo State Vocalizations ---
    console.log('\n[Suite 20: Tusk-on-Robo Clash SFX, Living Segment Electric Gating, Blade Slice & Robo State Vocalizations]');
    const suite20Tests = vm.runInContext(`
    (() => {
      // 1. Tusk-on-Robo-Tusk Clash: Electric SFX ALWAYS plays (bypassChance = true)
      electricEffectEnabled = true;
      electricSfxChance = 0.0; // even at 0% random chance, clash must ALWAYS fire
      let electricZapCalls = 0;
      let electricBypassFlags = [];
      const origZapAt = sfx.playElectricZapAt;
      sfx.playElectricZapAt = function(x, y, scale, bypassChance) {
        electricZapCalls++;
        electricBypassFlags.push(bypassChance);
      };

      const orgA = new Narwhal(true, 475, 465, "OrgA", 'DEFAULT', false, 1);
      orgA.isDashing = true;
      orgA.angle = Math.PI / 4;
      orgA.invulnTimer = 0;
      orgA.buildInitialSpine();

      const roboB = new Narwhal(false, 525, 465, "RoboB", 'DEFAULT', false, 2);
      roboB.isRobo = true;
      roboB.isDashing = true;
      roboB.angle = 3 * Math.PI / 4;
      roboB.invulnTimer = 0;
      roboB.buildInitialSpine();

      const savedObs = obstacles;
      obstacles = [];
      entities = [orgA, roboB];
      electricZapCalls = 0;
      electricBypassFlags = [];
      resolveCollisions();
      obstacles = savedObs;
      const clashAlwaysZaps = (electricZapCalls > 0 && electricBypassFlags.includes(true));

      // 2. Dead Severed Ragdolls NEVER Play Electric SFX
      electricZapCalls = 0;
      const deadSeveredPart = new SeveredPart(
        [{ x: 300, y: 300, radius: 10 }, { x: 310, y: 300, radius: 9 }],
        '#38bdf8',
        { x: 0, y: 0 },
        0,
        false,
        false,
        42,
        28,
        true, // isRobo
        false
      );
      deadSeveredPart.electricTimer = 5.0;
      for (let step = 0; step < 20; step++) {
        deadSeveredPart.update(0.1);
      }
      const ragdollDoesNotZap = (electricZapCalls === 0);

      // 3. Living Robo Healing Segment Plays Electric SFX
      electricSfxChance = 1.0;
      electricZapCalls = 0;
      const livingRoboHealing = new Narwhal(false, 400, 400, "LivingRobo", 'DEFAULT', false, 1);
      livingRoboHealing.isRobo = true;
      livingRoboHealing.isDead = false;
      livingRoboHealing.invulnTimer = 0;
      livingRoboHealing.buildInitialSpine();
      livingRoboHealing.nodes = livingRoboHealing.nodes.slice(0, 6); // truncated tail, healing wound!
      livingRoboHealing.isHealing = 1;
      for (let step = 0; step < 50; step++) {
        livingRoboHealing.update(0.05);
      }
      const livingRoboHealingZaps = (electricZapCalls > 0);

      sfx.playElectricZapAt = origZapAt;
      electricSfxChance = 0.50;

      // 4. Blade Slicing Through Flesh Transients
      const origUseTone = sfx.useTone;
      sfx.useTone = true;
      let bladeCutCount = 0;
      let bladeIncisionNoiseCount = 0;
      let meatySquelchCount = 0;
      let meatyThudCount = 0;

      const origCut = sfx.bladeCutSynth;
      const origIncNoise = sfx.bladeIncisionNoise;
      const origSquelch = sfx.meatySquelch;
      const origThud = sfx.meatyThud;

      sfx.bladeCutSynth = { triggerAttackRelease: () => { bladeCutCount++; } };
      sfx.bladeIncisionNoise = { triggerAttackRelease: () => { bladeIncisionNoiseCount++; } };
      sfx.meatySquelch = { triggerAttackRelease: () => { meatySquelchCount++; } };
      sfx.meatyThud = { triggerAttackRelease: () => { meatyThudCount++; } };

      sfx.playMeatySlice(1.0, false);
      const bladeIncisionTriggers = (bladeCutCount > 0 && bladeIncisionNoiseCount > 0 && meatySquelchCount > 0 && meatyThudCount > 0);

      sfx.bladeCutSynth = origCut;
      sfx.bladeIncisionNoise = origIncNoise;
      sfx.meatySquelch = origSquelch;
      sfx.meatyThud = origThud;
      sfx.useTone = origUseTone;

      // 5. Modular Faction Vocalization Registry & Dispatch
      const hasProfiles = Boolean(sfx.factionSoundProfiles && sfx.factionSoundProfiles.robo && sfx.factionSoundProfiles.organic && sfx.factionSoundProfiles.zombie);
      let customHandlerCalls = 0;
      sfx.registerFactionSoundProfile('organic', {
        testVocal: () => { customHandlerCalls++; return true; }
      });
      const modularDispatchWorks = (sfx.playFactionStateSound('organic', 'testVocal') === true && customHandlerCalls === 1);

      const testOrganicWhale = new Narwhal(false, 100, 100, "TestWhale", 'DEFAULT', false, 1);
      testOrganicWhale.isRobo = false;
      testOrganicWhale.isZombie = false;
      testOrganicWhale.emitStateSound('testVocal');
      const narwhalEmitStateSoundWorks = (customHandlerCalls === 2);

      // 6. Robo State Vocalizations: Player Detection Alarm (Iterates 3x)
      let alarmPulseCount = 0;
      const origAlarmSynth = sfx.roboAlarmSynth;
      const origUseToneAlarm = sfx.useTone;
      sfx.useTone = true;
      sfx.roboAlarmSynth = { triggerAttackRelease: () => { alarmPulseCount++; } };
      sfx.playRoboAlarm(1.0);
      const alarmIterates3x = (alarmPulseCount === 3);
      sfx.roboAlarmSynth = origAlarmSynth;
      sfx.useTone = origUseToneAlarm;

      // AI bot player detection trigger
      let roboAlarmCalls = 0;
      const origPlayRoboAlarmAt = sfx.playRoboAlarmAt;
      sfx.playRoboAlarmAt = () => { roboAlarmCalls++; };

      const roboBot = new Narwhal(false, 300, 300, "RoboBot", 'DEFAULT', false, 1);
      roboBot.isRobo = true;
      roboBot.isPlayer = false;
      roboBot.buildInitialSpine();

      const humanPlayer = new Narwhal(true, 350, 300, "Human", 'DEFAULT', false, 2);
      humanPlayer.isPlayer = true;
      humanPlayer.buildInitialSpine();

      roboBot.lastPlayerAlertTime = 0;
      roboBot.checkPlayerDetection(humanPlayer);
      const playerDetectionFiresAlarm = (roboAlarmCalls === 1);

      // Throttled cooldown: second call immediately within 4.5s does not spam
      roboBot.checkPlayerDetection(humanPlayer);
      const playerDetectionThrottled = (roboAlarmCalls === 1);

      sfx.playRoboAlarmAt = origPlayRoboAlarmAt;

      // 7. Robo State Vocalizations: Dash Windup Robotic Howl
      let roboHowlCalls = 0;
      const origPlayRoboHowlAt = sfx.playRoboHowlAt;
      sfx.playRoboHowlAt = () => { roboHowlCalls++; };

      const roboDasher = new Narwhal(false, 200, 200, "RoboDasher", 'DEFAULT', false, 1);
      roboDasher.isRobo = true;
      roboDasher.chargeMeter = 2.0;
      roboDasher.dashWindupTimer = 0;
      roboDasher.isDashing = false;
      roboDasher.startBotDashWindup();
      const dashWindupFiresHowl = (roboHowlCalls === 1);

      sfx.playRoboHowlAt = origPlayRoboHowlAt;

      // 8. Robo State Vocalizations: Damaged Hydraulic Press Cry
      let roboCryCalls = 0;
      const origPlayRoboCryAt = sfx.playRoboHydraulicCryAt;
      sfx.playRoboHydraulicCryAt = () => { roboCryCalls++; };

      const roboHurt = new Narwhal(false, 250, 250, "RoboHurt", 'DEFAULT', false, 1);
      roboHurt.isRobo = true;
      roboHurt.onDamaged();
      const damagedFiresCry = (roboCryCalls === 1);

      sfx.playRoboHydraulicCryAt = origPlayRoboCryAt;

      // 9. Robo State Vocalizations: Death Hydraulic Press Croak
      let roboCroakCalls = 0;
      const origPlayRoboCroakAt = sfx.playRoboDeathCroakAt;
      sfx.playRoboDeathCroakAt = () => { roboCroakCalls++; };

      const roboDying = new Narwhal(false, 280, 280, "RoboDying", 'DEFAULT', false, 1);
      roboDying.isRobo = true;
      roboDying.isDead = false;
      roboDying.die();
      const deathFiresCroak = (roboCroakCalls === 1);

      sfx.playRoboDeathCroakAt = origPlayRoboCroakAt;

      // 10. ConfigRegistry export, import & defaults for Robo Vocalizations
      const exported = ConfigRegistry.exportAll();
      const hasRoboVocalVars = (
        'roboVocalVolume' in exported.variables &&
        'roboVocalAlarmEnabled' in exported.variables &&
        'roboVocalHowlEnabled' in exported.variables &&
        'roboVocalDamageEnabled' in exported.variables &&
        'roboVocalDeathEnabled' in exported.variables
      );

      ConfigRegistry.importAll({
        variables: {
          roboVocalVolume: 0.45,
          roboVocalAlarmEnabled: false,
          roboVocalHowlEnabled: false,
          roboVocalDamageEnabled: false,
          roboVocalDeathEnabled: false
        }
      });
      const roboImportApplied = (
        roboVocalVolume === 0.45 &&
        roboVocalAlarmEnabled === false &&
        roboVocalHowlEnabled === false &&
        roboVocalDamageEnabled === false &&
        roboVocalDeathEnabled === false
      );

      ConfigRegistry.resetToDefaults();
      const roboResetRestored = (
        roboVocalVolume === 0.80 &&
        roboVocalAlarmEnabled === true &&
        roboVocalHowlEnabled === true &&
        roboVocalDamageEnabled === true &&
        roboVocalDeathEnabled === true
      );

      return {
        clashAlwaysZaps,
        ragdollDoesNotZap,
        livingRoboHealingZaps,
        bladeIncisionTriggers,
        hasProfiles,
        modularDispatchWorks,
        narwhalEmitStateSoundWorks,
        alarmIterates3x,
        playerDetectionFiresAlarm,
        playerDetectionThrottled,
        dashWindupFiresHowl,
        damagedFiresCry,
        deathFiresCroak,
        hasRoboVocalVars,
        roboImportApplied,
        roboResetRestored
      };
    })()
    `, sandbox);

    assert(suite20Tests.clashAlwaysZaps, 'Electric SFX always plays (100% chance bypass) when a tusk strikes a robo tusk');
    assert(suite20Tests.ragdollDoesNotZap && suite20Tests.livingRoboHealingZaps, 'Electric SFX only plays from fx generating from a segment from a living robo (silent on dead ragdolls)');
    assert(suite20Tests.bladeIncisionTriggers, 'Organic segment slice sounds like a blade slicing through flesh with incision transients');
    assert(suite20Tests.hasProfiles && suite20Tests.modularDispatchWorks && suite20Tests.narwhalEmitStateSoundWorks, 'Modular faction state vocalization system allows registering and dispatching state sounds cleanly');
    assert(suite20Tests.alarmIterates3x && suite20Tests.playerDetectionFiresAlarm && suite20Tests.playerDetectionThrottled, 'Robo player detection plays low muffled mechanical alarm iterating 3 times with alert throttling');
    assert(suite20Tests.dashWindupFiresHowl, 'Robo plays mechanical robotic howl sound when about to dash (dash windup telegraph)');
    assert(suite20Tests.damagedFiresCry, 'Robo plays mechanical robotic cry akin to a hydraulic press when damaged');
    assert(suite20Tests.deathFiresCroak, 'Robo plays mechanical death croak akin to a hydraulic press when destroyed');
    assert(suite20Tests.hasRoboVocalVars && suite20Tests.roboImportApplied && suite20Tests.roboResetRestored, 'ConfigRegistry export, import, and resetToDefaults support all robo vocalization variables');
    assert(indexHtml.includes('id="slRoboVocalVolume"') && indexHtml.includes('id="valRoboVocalVolume"'), 'index.html contains Robo Vocalization Volume slider in Sound tab');
    assert(indexHtml.includes('id="cbRoboVocalAlarm"') && indexHtml.includes('id="cbRoboVocalHowl"') && indexHtml.includes('id="cbRoboVocalDamage"') && indexHtml.includes('id="cbRoboVocalDeath"'), 'index.html contains toggles for all 4 robo state sounds in Sound tab');
    assert(parsedDefaultCfg.variables.roboVocalVolume === 0.8 && parsedDefaultCfg.variables.roboVocalAlarmEnabled === true && parsedDefaultCfg.variables.roboVocalHowlEnabled === true && parsedDefaultCfg.variables.roboVocalDamageEnabled === true && parsedDefaultCfg.variables.roboVocalDeathEnabled === true, 'default_config.json contains baseline configurations for all robo vocal settings');

    // --- SUITE 20b: Dodgeball Ping & Whoosh SFX, No-Slice Guarantee & Global Spatial Attenuation ---
    console.log('\n[Suite 20b: Dodgeball SFX, Flying Whoosh, No-Slice & Global Spatial Attenuation]');
    const suite20bTests = vm.runInContext(`
    (() => {
      const prevMode = currentMode;
      const prevPlayer = player;
      const prevEntities = entities;
      const prevObstacles = obstacles;
      const prevDodgeballs = dodgeballs;
      const prevArenaW = (typeof ARENA_WIDTH !== 'undefined') ? ARENA_WIDTH : 2200;
      const prevArenaH = (typeof ARENA_HEIGHT !== 'undefined') ? ARENA_HEIGHT : 1320;
      const prevCamX = camera.x;
      const prevCamY = camera.y;

      currentMode = 'DODGEBALL';
      ARENA_WIDTH = 2200;
      ARENA_HEIGHT = 1320;

      // 1. Global Spatial Attenuation Curve & Dead-Player Camera Fallback
      const listenerHero = new Narwhal(true, 500, 500, "Listener", 'DEFAULT', false, 1);
      listenerHero.isDead = false;
      player = listenerHero;

      const volNear = sfx.getSpatialVolume(540, 500);
      const volMid = sfx.getSpatialVolume(1000, 500);
      const volTail = sfx.getSpatialVolume(1900, 500);
      const volFar = sfx.getSpatialVolume(2800, 500);
      const spatialSmoothCurve = (
        volNear === 1.0 &&
        volMid < volNear && volMid > volTail &&
        volTail > 0 && volTail < 0.35 &&
        volFar === 0
      );

      // Dead listener falls back to camera center
      listenerHero.isDead = true;
      const viewW = (typeof width !== 'undefined') ? width : 1200;
      const viewH = (typeof height !== 'undefined') ? height : 800;
      camera.x = 1400 - viewW * 0.5;
      camera.y = 900 - viewH * 0.5;
      const deadCamVol = sfx.getSpatialVolume(1400, 900);
      const deadCamFarVol = sfx.getSpatialVolume(200, 200);
      const deadCameraFallbackWorks = (deadCamVol === 1.0 && deadCamFarVol < 0.4);
      listenerHero.isDead = false;

      // 2. Dodgeball Ping Acoustic Profile Differentiation & Speed Scaling
      const profBallSlow = sfx._computeDodgeballPingProfile('ball', 200);
      const profBallFast = sfx._computeDodgeballPingProfile('ball', 2100);
      const profWallFast = sfx._computeDodgeballPingProfile('wall', 2100);
      const profWhaleFast = sfx._computeDodgeballPingProfile('whale', 2100);
      const profSubThreshold = sfx._computeDodgeballPingProfile('wall', 20);

      const surfaceTimbresDiffer = (
        profBallFast.f0 > profWhaleFast.f0 &&
        profWhaleFast.f0 > profWallFast.f0 &&
        profBallFast.subGain === 0 &&
        profWallFast.subGain > 0 &&
        profWhaleFast.subGain > 0
      );
      const speedScalesPing = (
        profSubThreshold === null &&
        profBallFast.f0 > profBallSlow.f0 &&
        profBallFast.speedGain > profBallSlow.speedGain &&
        profBallFast.decay > profBallSlow.decay
      );

      // 3. Collision Wiring: Ball-vs-Ball, Ball-vs-Wall, Ball-vs-Obstacle, Ball-vs-Whale & No-Slice Guarantee
      const pingCalls = [];
      const throwCalls = [];
      let sliceCallsInDodgeball = 0;

      const origPingAt = sfx.playDodgeballPingAt;
      const origThrowAt = sfx.playDodgeballThrowAt;
      const origMeaty = sfx.playMeatySlice;
      const origMetal = sfx.playMetalRip;
      const origMeatyAt = sfx.playMeatySliceAt;
      const origMetalAt = sfx.playMetalRipAt;

      sfx.playDodgeballPingAt = function(x, y, surface, speed, opts) {
        pingCalls.push({ x, y, surface, speed, opts });
      };
      sfx.playDodgeballThrowAt = function(x, y, speed) {
        throwCalls.push({ x, y, speed });
      };
      sfx.playMeatySlice = function() { sliceCallsInDodgeball++; };
      sfx.playMetalRip = function() { sliceCallsInDodgeball++; };
      sfx.playMeatySliceAt = function() { sliceCallsInDodgeball++; };
      sfx.playMetalRipAt = function() { sliceCallsInDodgeball++; };

      // 3a. Wall bounce ping
      obstacles = [];
      entities = [];
      const wallBall = new Dodgeball(10, 400);
      wallBall.state = 'FIRED';
      wallBall.vx = -1400;
      wallBall.vy = 0;
      wallBall.update(0.016);
      const wallPingFired = pingCalls.some(c => c.surface === 'wall' && c.speed >= 1300);

      // 3b. Obstacle bounce ping
      pingCalls.length = 0;
      obstacles = [{ x: 600, y: 600, radius: 50 }];
      const obsBall = new Dodgeball(535, 600);
      obsBall.state = 'FIRED';
      obsBall.vx = 950;
      obsBall.vy = 0;
      obsBall.update(0.016);
      const obsPingFired = pingCalls.some(c => c.surface === 'wall' && c.speed >= 900);
      obstacles = [];

      // 3c. Ball-vs-Ball ping
      pingCalls.length = 0;
      const b1 = new Dodgeball(800, 500);
      const b2 = new Dodgeball(830, 500);
      b1.state = 'FIRED'; b1.vx = 700; b1.vy = 0;
      b2.state = 'FIRED'; b2.vx = -650; b2.vy = 0;
      dodgeballs = [b1, b2];
      resolveBallCollisions();
      const ballVsBallPingFired = pingCalls.some(c => c.surface === 'ball' && c.speed >= 700);

      // 3d. Ball-vs-Whale headshot elimination: whale ping fires, slice FX NEVER plays
      pingCalls.length = 0;
      sliceCallsInDodgeball = 0;
      const victim = new Narwhal(false, 1000, 600, "TargetWhale", 'DEFAULT', false, 2);
      victim.team = 2;
      victim.jerseyTeam = 2;
      victim.angle = Math.PI / 2;
      victim.invulnTimer = 0;
      victim.dodgeballPossessInvulnTimer = 0;
      victim.buildInitialSpine();
      entities = [listenerHero, victim];

      const killerBall = new Dodgeball(970, 565);
      killerBall.state = 'FIRED';
      killerBall.team = 1;
      killerBall.thrower = listenerHero;
      killerBall.throwerGraceTimer = 0;
      killerBall.vx = 1850;
      killerBall.vy = 0;
      killerBall.update(0.016);

      const whalePingFiredOnKill = pingCalls.some(c => c.surface === 'whale' && c.speed >= 1800);
      const noSliceOnDodgeballKill = (sliceCallsInDodgeball === 0 && victim.isDead === true);

      // Restore slice spy and verify defense-in-depth inside real playMeatySlice/playMetalRip
      sfx.playMeatySlice = origMeaty;
      sfx.playMetalRip = origMetal;
      sfx.playMeatySliceAt = origMeatyAt;
      sfx.playMetalRipAt = origMetalAt;
      const prevSliceTime = sfx.lastMeatySliceTime;
      const prevMetalTime = sfx.lastMetalRipTime;
      sfx.playMeatySliceAt(500, 500, true);
      sfx.playMetalRipAt(500, 500, true);
      const defenseInDepthBlockedSlice = (sfx.lastMeatySliceTime === prevSliceTime && sfx.lastMetalRipTime === prevMetalTime);

      // 3e. Ball Launch uses spatial playDodgeballThrowAt
      throwCalls.length = 0;
      const throwBall = new Dodgeball(500, 500);
      throwBall.attachTo(listenerHero);
      throwBall.spinCharge = 0.95;
      throwBall.launch();
      const throwUsedSpatialHook = (throwCalls.length === 1 && throwCalls[0].speed > 1500);

      sfx.playDodgeballPingAt = origPingAt;
      sfx.playDodgeballThrowAt = origThrowAt;

      // 4. Flying Dodgeball Whoosh: Near vs Far & Touchdown Mute
      const flyBall = new Dodgeball(580, 500);
      flyBall.state = 'FIRED';
      flyBall.vx = 1600;
      flyBall.vy = 0;
      flyBall.hasTouchedGround = false;
      dodgeballs = [flyBall];

      sfx.updateDodgeballWhoosh(dodgeballs, 0.016);
      const nearActive = sfx.activeWhooshCount;
      const nearGain = sfx.lastWhooshPeakGain;
      const nearFreq = sfx.lastWhooshPeakFreq;

      flyBall.x = 1800; // Far from player at (500, 500)
      sfx.updateDodgeballWhoosh(dodgeballs, 0.016);
      const farGain = sfx.lastWhooshPeakGain;
      const farFreq = sfx.lastWhooshPeakFreq;

      sfx.stopDodgeballWhoosh();
      const stoppedCount = sfx.activeWhooshCount;
      const stoppedGain = sfx.lastWhooshPeakGain;

      const whooshProximityWorks = (
        nearActive === 1 &&
        nearGain > 0 &&
        nearGain > farGain &&
        nearFreq > farFreq &&
        stoppedCount === 0 &&
        stoppedGain === 0
      );

      // 5. Settings & Config Registry Integration for dodgeballSfxVolume
      const exportedDb = ConfigRegistry.exportAll();
      const hasDodgeballSfxVar = ('dodgeballSfxVolume' in exportedDb.variables);
      ConfigRegistry.importAll({ variables: { dodgeballSfxVolume: 0.45 } });
      const dbImportApplied = (dodgeballSfxVolume === 0.45);
      ConfigRegistry.resetToDefaults();
      const dbResetRestored = (dodgeballSfxVolume === 0.90);

      // 6. Dodgeball Countdown SFX (3, 2, 1 Energetic Ding & GO! Referee Whistle)
      currentMode = 'DODGEBALL';
      const prevTimerDb = (typeof dodgeballCountdownTimer !== 'undefined') ? dodgeballCountdownTimer : -1;
      const prevRoundOverDb = (typeof dodgeballRoundOverTimer !== 'undefined') ? dodgeballRoundOverTimer : 0;
      const t1Sample = new Narwhal(false, 400, 500, 'T1', 'DEFAULT', false, 1);
      const t2Sample = new Narwhal(false, 1800, 500, 'T2', 'DEFAULT', false, 2);
      entities = [t1Sample, t2Sample];
      const origDingFn = sfx.playDodgeballCountdownDing;
      const origWhistleFn = sfx.playDodgeballWhistle;
      const cueLog = [];
      sfx.playDodgeballCountdownDing = function(step) {
        cueLog.push('ding:' + step);
        return origDingFn.call(this, step);
      };
      sfx.playDodgeballWhistle = function() {
        cueLog.push('whistle');
        return origWhistleFn.call(this);
      };
      startDodgeballCountdown(); // triggers '3'
      updateDodgeballRound(0.016); // still '3', should not duplicate
      dodgeballCountdownTimer = 1.5;
      updateDodgeballRound(0.016); // triggers '2'
      dodgeballCountdownTimer = 0.5;
      updateDodgeballRound(0.016); // triggers '1'
      dodgeballCountdownTimer = 0.0;
      updateDodgeballRound(0.016); // triggers 'GO!'
      updateDodgeballRound(0.016); // still 'GO!', should not duplicate
      sfx.playDodgeballCountdownDing = origDingFn;
      sfx.playDodgeballWhistle = origWhistleFn;
      const metaWhistle = sfx._lastDodgeballCountdownCue ? { ...sfx._lastDodgeballCountdownCue } : null;
      sfx.playDodgeballCountdownDing(3);
      const metaDing3 = sfx._lastDodgeballCountdownCue ? { ...sfx._lastDodgeballCountdownCue } : null;
      sfx.playDodgeballCountdownDing(1);
      const metaDing1 = sfx._lastDodgeballCountdownCue ? { ...sfx._lastDodgeballCountdownCue } : null;
      dodgeballCountdownTimer = prevTimerDb;
      dodgeballRoundOverTimer = prevRoundOverDb;
      const expectedDingGain = 0.90 * 0.75;
      const expectedWhistleGain = 0.90 * 0.70;
      const countdownSfxCorrect = (
        cueLog.length === 4 &&
        cueLog[0] === 'ding:3' &&
        cueLog[1] === 'ding:2' &&
        cueLog[2] === 'ding:1' &&
        cueLog[3] === 'whistle' &&
        metaDing3 && metaDing3.type === 'ding' &&
        Math.abs(metaDing3.gain - expectedDingGain) < 1e-6 &&
        metaDing1 && metaDing1.type === 'ding' && metaDing1.freq > metaDing3.freq &&
        Math.abs(metaDing1.gain - expectedDingGain) < 1e-6 &&
        metaWhistle && metaWhistle.type === 'whistle' && metaWhistle.trillHz > 0 &&
        Math.abs(metaWhistle.gain - expectedWhistleGain) < 1e-6
      );

      // Restore globals
      currentMode = prevMode;
      player = prevPlayer;
      entities = prevEntities;
      obstacles = prevObstacles;
      dodgeballs = prevDodgeballs;
      ARENA_WIDTH = prevArenaW;
      ARENA_HEIGHT = prevArenaH;
      camera.x = prevCamX;
      camera.y = prevCamY;

      return {
        spatialSmoothCurve,
        deadCameraFallbackWorks,
        surfaceTimbresDiffer,
        speedScalesPing,
        wallPingFired,
        obsPingFired,
        ballVsBallPingFired,
        whalePingFiredOnKill,
        noSliceOnDodgeballKill,
        defenseInDepthBlockedSlice,
        throwUsedSpatialHook,
        whooshProximityWorks,
        hasDodgeballSfxVar,
        dbImportApplied,
        dbResetRestored,
        countdownSfxCorrect
      };
    })()
    `, sandbox);

    assert(suite20bTests.spatialSmoothCurve && suite20bTests.deadCameraFallbackWorks, 'Global spatial attenuation scales smoothly with distance and falls back to camera center when player is dead');
    assert(suite20bTests.surfaceTimbresDiffer && suite20bTests.speedScalesPing, 'Dodgeball ping profiles differ distinctly across ball, wall, and whale surfaces and scale pitch/gain/decay with speed');
    assert(suite20bTests.wallPingFired && suite20bTests.obsPingFired && suite20bTests.ballVsBallPingFired && suite20bTests.whalePingFiredOnKill, 'Dodgeball collisions trigger surface-specific ping SFX for wall, obstacle, ball-vs-ball, and whale impacts');
    assert(suite20bTests.noSliceOnDodgeballKill && suite20bTests.defenseInDepthBlockedSlice, 'Slice FX never plays in Dodgeball mode and is completely replaced by the dodgeball ping');
    assert(suite20bTests.throwUsedSpatialHook, 'Dodgeball launch uses spatial throw SFX hook');
    assert(suite20bTests.whooshProximityWorks, 'Flying dodgeball whoosh scales stronger and brighter when closer to the player and mutes on stop');
    assert(suite20bTests.hasDodgeballSfxVar && suite20bTests.dbImportApplied && suite20bTests.dbResetRestored, 'ConfigRegistry supports dodgeballSfxVolume export, import, and resetToDefaults');
    assert(suite20bTests.countdownSfxCorrect, 'Dodgeball 3-2-1 countdown plays ascending energetic dings once per step and GO! plays referee whistle');
    const tailwindCss = fs.readFileSync(path.resolve(rootDir, 'css/tailwind.min.css'), 'utf8');
    assert(tailwindCss.includes('3.375rem') && tailwindCss.includes('md\\:text-\\[5\\.4rem\\]'), 'tailwind.min.css includes Dodgeball round-over banner font sizes (3.375rem / md:5.4rem)');
    assert(indexHtml.includes('id="slDodgeballSfxVolume"') && indexHtml.includes('id="valDodgeballSfxVolume"'), 'Settings UI includes Dodgeball SFX volume slider in Sound tab');
    assert(parsedDefaultCfg.variables.dodgeballSfxVolume === 0.9, 'default_config.json includes baseline dodgeballSfxVolume');

    // --- SUITE 20c: Global Daze Effects (+40% Vignette, Distance Blur, Ringing Ear & Stars SFX, 1s Fadeout, 3s/5s Dodgeball Tusk Daze) ---
    console.log('\n[Suite 20c: Global Daze Effects & Dodgeball 3s/5s Tusk Daze]');
    const suite20cTests = vm.runInContext(`
    (() => {
      const prevMode = currentMode;
      const prevPlayer = player;
      const prevEntities = entities;
      const prevDodgeballs = dodgeballs;
      const prevObstacles = obstacles;

      currentMode = 'DODGEBALL';
      obstacles = [];

      // 1. Dodgeball Normal Tusk Daze (3.0s) vs SpeedBall Tusk Daze (5.0s)
      const pDazed = new Narwhal(true, 800, 500, "DazeHero", 'DEFAULT', false, 1);
      pDazed.team = 1;
      pDazed.jerseyTeam = 1;
      pDazed.angle = Math.PI; // Facing left
      pDazed.vx = 0; pDazed.vy = 0;
      pDazed.invulnTimer = 0;
      pDazed.dodgeballPossessInvulnTimer = 0;
      pDazed.disorientTimer = 0;
      pDazed.dazeEffectFadeTimer = 0;
      pDazed.buildInitialSpine();
      player = pDazed;
      entities = [pDazed];

      // Normal flying ball (920 px/s < 1400 speedball threshold) hits tusk shaft from side (cannot catch -> 3.0s daze)
      pDazed.angle = Math.PI * 0.5; // Facing down
      pDazed.buildInitialSpine();
      const tuskLine1 = pDazed.getTuskLine();
      const midTuskY = (tuskLine1.rootY + tuskLine1.tipY) * 0.5;
      const normBall = new Dodgeball(tuskLine1.rootX - 18, midTuskY);
      normBall.state = 'FIRED';
      normBall.team = 2;
      normBall.vx = 920;
      normBall.vy = 0;
      normBall.isSpeedBall = false;
      normBall.update(0.016);
      const normalTuskDaze3s = (Math.abs(pDazed.dazeValue - 48) < 0.001);

      // SpeedBall (1900 px/s >= 1400) hits tusk -> heavy daze (85 * 0.80 = 68)
      pDazed.clearDaze();
      pDazed.angle = Math.PI;
      pDazed.buildInitialSpine();
      const tuskLine2 = pDazed.getTuskLine();
      const spdBall = new Dodgeball(tuskLine2.tipX - 10, tuskLine2.tipY);
      spdBall.state = 'FIRED';
      spdBall.team = 2;
      spdBall.vx = 1900;
      spdBall.vy = 0;
      spdBall.update(0.016);
      const speedballTuskDaze5s = (Math.abs(pDazed.dazeValue - 68) < 0.001 && pDazed.isDazedFaceActive === true);

      // 2. Continuum hold + decay (10 pts/s) & Audio Drive
      pDazed.clearDaze();
      pDazed.addDaze(100); // hold = 5.5s, strength = 1.0
      pDazed.update(0.03); // still held at 100
      const fullWhileDazed = (pDazed.getDazeEffectStrength() === 1.0 && sfx.dazeFactor === 1.0);

      pDazed.dazeHoldTimer = 0;
      pDazed.update(0.03); // just started decaying
      const fadeStartsAtOne = (pDazed.dazeValue < 100 && pDazed.getDazeEffectStrength() > 0.99);

      pDazed.dazeValue = 50; pDazed.dazeHoldTimer = 0;
      pDazed.update(0.016);
      const fadeHalfway = (Math.abs(pDazed.getDazeEffectStrength() - 0.50) < 0.01 && Math.abs(sfx.dazeFactor - 0.50) < 0.01);

      pDazed.dazeValue = 0; pDazed.dazeHoldTimer = 0;
      pDazed.update(0.016);
      const fadeCompleteZero = (pDazed.getDazeEffectStrength() === 0.0 && sfx.dazeFactor === 0.0);

      // 3. Death immediately clears daze and silences daze SFX
      pDazed.addDaze(80);
      pDazed.update(0.016);
      const activeBeforeDeath = (Math.abs(sfx.dazeFactor - 0.80) < 0.01);
      pDazed.die();
      const clearedOnDeath = (pDazed.dazeValue === 0 && pDazed.getDazeEffectStrength() === 0 && sfx.dazeFactor === 0);
      const noStarWhooshSfx = (sfx.dazeStarWhooshNoise === undefined && sfx.dazeStarChime === undefined);

      // Restore globals
      currentMode = prevMode;
      player = prevPlayer;
      entities = prevEntities;
      dodgeballs = prevDodgeballs;
      obstacles = prevObstacles;

      return {
        normalTuskDaze3s,
        speedballTuskDaze5s,
        fullWhileDazed,
        fadeStartsAtOne,
        fadeHalfway,
        fadeCompleteZero,
        activeBeforeDeath,
        clearedOnDeath,
        noStarWhooshSfx
      };
    })()
    `, sandbox);

    assert(suite20cTests.normalTuskDaze3s, 'Normal flying dodgeball hitting whale tusk inflicts 3.0 seconds of daze');
    assert(suite20cTests.speedballTuskDaze5s, 'SpeedBall hitting whale tusk inflicts 5.0 seconds of daze');
    assert(suite20cTests.fullWhileDazed && suite20cTests.fadeStartsAtOne && suite20cTests.fadeHalfway && suite20cTests.fadeCompleteZero, 'Global daze visual & audio strength holds at 1.0 during daze and fades cleanly to 0.0 over 1.0 second after daze ends');
    assert(suite20cTests.activeBeforeDeath && suite20cTests.clearedOnDeath && suite20cTests.noStarWhooshSfx, 'Daze ear ringing SFX activates during daze, silences on death, and has no star whoosh SFX');

    // --- SUITE 21: Sword Flesh Slice SFX, Organic Fluke & Flippers, Zombie Mutation Convulsions ---
}

module.exports = registerSuites;
if (require.main === module) runRegressionModules([registerSuites], { title: 'tests/regression/suites_17_20_sfx.test.js' });
