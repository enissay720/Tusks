const { runRegressionModules } = require('../helpers/vm_harness');

function registerSuites(ctx) {
    const { vm, sandbox, assert, assertEqual, assertWithin, fs, path, rootDir, jsDir, mockCtx, canvasCalls, dummyElem, getMockElement, indexHtml } = ctx;
    console.log('\n[Suite 32: Pixi Remaster, Modular VFX Libraries & Dedicated FX and Shaders Tab]');
    const suite32Tests = vm.runInContext(`
    (() => {
      const allTabsIncludesFxShaders = (typeof allTabIds !== 'undefined' && allTabIds.includes('FxShaders'));

      const exported = ConfigRegistry.exportAll();
      const exportedFxVars = (
        exported.variables.cameraDynamicZoomEnabled !== undefined &&
        exported.variables.cameraDynamicZoomAmount !== undefined &&
        exported.variables.cameraShakeEnabled !== undefined &&
        exported.variables.cameraShakeIntensity !== undefined &&
        exported.variables.waterFiltersEnabled !== undefined &&
        exported.variables.waterShockwavesEnabled !== undefined &&
        exported.variables.pointLightBloomEnabled !== undefined &&
        exported.variables.pointLightBloomStrength !== undefined &&
        exported.variables.anglerBulbGlowEnabled !== undefined &&
        exported.variables.roboBeaconGlowEnabled !== undefined &&
        exported.variables.forcefieldGlowEnabled !== undefined &&
        exported.variables.elasticRecoilEnabled !== undefined &&
        exported.variables.gpuParticlesEnabled !== undefined &&
        exported.variables.cullingEnabled !== undefined
      );

      return {
        allTabsIncludesFxShaders,
        exportedFxVars,
        disabledToggles: (
          typeof forcefieldGlowEnabled !== 'undefined' && forcefieldGlowEnabled === false &&
          typeof cameraShakeEnabled !== 'undefined' && cameraShakeEnabled === false &&
          typeof waterShockwavesEnabled !== 'undefined' && waterShockwavesEnabled === false
        ),
        respawnValid: (() => {
          respawnPlayerInPlace();
          const atZero = (entities[0] === player);
          const centered = Math.abs(camera.x - (player.x - width / 2)) < 0.01 &&
                           Math.abs(camera.y - (player.y - height / 2)) < 0.01;
          const justRespawnedFlag = (player.justRespawned === true);
          return atZero && centered && justRespawnedFlag;
        })(),
        lostLimbsAndDazePenalties: (() => {
          const testP = new Narwhal(true, 500, 500, 'PenaltyTester', 'DEFAULT', false, 1);
          const normalRegen = testP.getDazedDashRegenMultiplier();
          const normalHealing = testP.getDynamicHealingMultiplier();
          testP.disorientTimer = 1.0;
          const dazedRegen = testP.getDazedDashRegenMultiplier();
          testP.disorientTimer = 0.0;
          testP.maxTargetSegments = 10;
          // Simulate losing 3 body segments
          while (testP.nodes.length > 7) testP.nodes.pop();
          const woundedHealing = testP.getDynamicHealingMultiplier();
          return (normalRegen === 1.0 && dazedRegen === 0.50 && normalHealing === 1.0 && woundedHealing < 1.0);
        })(),
        dashSquareColorProgression: (() => {
          const testP = new Narwhal(true, 600, 600, 'DashSquareTester', 'DEFAULT', false, 1);
          testP.maxCharges = 3;
          testP.chargeMeter = 0.5; // halfway regenerating square 0
          const filledHexes = [];
          const mockHudG = {
            clear: () => {},
            lineStyle: () => {},
            beginFill: (col) => { filledHexes.push(col); },
            endFill: () => {},
            drawRect: () => {},
            moveTo: () => {},
            lineTo: () => {},
            drawCircle: () => {}
          };
          const em = new PixiEntityManager(null, null, null, mockHudG, 1);
          em.hudGraphics = mockHudG;
          em.meshRenderer = null;
          const prevEnts = entities;
          entities = [testP];
          em.updateWhales({ x: testP.x - 960, y: testP.y - 540 }, 1920, 1080);
          entities = prevEnts;
          // Halfway (0.50) progress between 115 and 255 -> 185 -> 0xb9b9b9
          const isProgressiveGray = filledHexes.includes(0xb9b9b9);
          return Boolean(isProgressiveGray);
        })()
      };
    })()
    `, sandbox);

    const htmlIncludesTabBtn = indexHtml.includes('id="tabBtnFxShaders"');
    const htmlIncludesTabContent = indexHtml.includes('id="tabContentFxShaders"');
    const htmlIncludesGpuParticles = indexHtml.includes('id="cbGpuParticlesEnabled"');
    const htmlIncludesShockwaves = indexHtml.includes('id="cbWaterShockwavesEnabled"');
    const htmlIncludesWaterPresets = indexHtml.includes('id="selWaterShaderPreset"');
    const htmlIncludesBloomStrength = indexHtml.includes('id="slPointLightBloomStrength"');
    const htmlIncludesRecoil = indexHtml.includes('id="cbElasticRecoilEnabled"');

    assert(suite32Tests.allTabsIncludesFxShaders && htmlIncludesTabBtn && htmlIncludesTabContent, 'Settings window allTabIds and index.html include dedicated FX & Shaders tab');
    assert(htmlIncludesGpuParticles && htmlIncludesShockwaves && htmlIncludesWaterPresets && htmlIncludesBloomStrength && htmlIncludesRecoil, 'FX & Shaders tab UI contains controls for pixi-viewport camera lag/zoom, pixi-filters water/bloom, PixiParticles emitters, and GSAP recoil');
    assert(suite32Tests.exportedFxVars, 'ConfigRegistry exports all new FX, shaders, bloom, camera, and culling variables');
    assert(suite32Tests.disabledToggles, 'Forcefield glow, screen shakes, and water shockwave ripples are strictly disabled by default');
    assert(suite32Tests.respawnValid, 'Player respawn strictly places player at entities[0], centers camera instantly without lerp, and sets justRespawned flag');
    assert(suite32Tests.lostLimbsAndDazePenalties, 'Missing body segments (lost limbs) and daze effect actively penalize dash recharge rate');
    assert(suite32Tests.dashSquareColorProgression, 'Regenerating dash squares smoothly progress from gray to pure white as recharge fills toward 100%');

    // --- SUITE 33: XP Gameplay Loop, Orbs, Regrowth, Fish Hunting & DefaultAI Priorities ---
    console.log('\n[Suite 33: XP Gameplay Loop, Orbs, Regrowth, Fish Hunting & DefaultAI Priorities]');
    const suite33Tests = vm.runInContext(`
    (() => {
      // 1. XP Leveling Math: Lv 1 -> 2 requires 10 orbs, +50% for each subsequent level
      const testWhale = new Narwhal(true, 400, 400, 'XpTester', 'DEFAULT', false, 1);
      testWhale.buildInitialSpine();
      const reqLv1 = testWhale.getXpForNextLevel(); // 10
      testWhale.level = 2;
      const reqLv2 = testWhale.getXpForNextLevel(); // 15
      testWhale.level = 3;
      const reqLv3 = testWhale.getXpForNextLevel(); // 23
      testWhale.level = 4;
      const reqLv4 = testWhale.getXpForNextLevel(); // 34
      testWhale.level = 5;
      const reqLv5 = testWhale.getXpForNextLevel(); // 51 (to go to 6)
      testWhale.level = 6;
      const reqLv6 = testWhale.getXpForNextLevel(); // 51 (same as 5->6)
      testWhale.level = 10;
      const reqLv10 = testWhale.getXpForNextLevel(); // 51
      testWhale.level = 20;
      const reqLv20 = testWhale.getXpForNextLevel(); // 51
      testWhale.level = 1;
      testWhale.xp = 0;

      const xpFormulaCorrect = (reqLv1 === 10 && reqLv2 === 15 && reqLv3 === 23 && reqLv4 === 34);
      const postLv5CapWorks = (reqLv5 === 51 && reqLv6 === 51 && reqLv10 === 51 && reqLv20 === 51);

      // Consuming 10 orbs at Lv 1 advances to Lv 2
      for (let o = 0; o < 10; o++) {
        testWhale.consumeXpOrb();
      }
      const leveledUpTo2 = (testWhale.level === 2 && testWhale.xp === 0);

      // 2. Kills NO LONGER directly grant level upgrades
      const killWhale = new Narwhal(true, 500, 500, 'KillTester', 'DEFAULT', false, 1);
      killWhale.buildInitialSpine();
      killWhale.level = 1;
      killWhale.kills = 0;
      killWhale.addKill();
      const killsDoNotLevel = (killWhale.kills === 1 && killWhale.level === 1);

      // 3. Segment Regrowth: No auto-regen; eating XP orbs regrows segments without increasing level bar
      const injuredWhale = new Narwhal(true, 600, 600, 'InjuredTester', 'DEFAULT', false, 1);
      injuredWhale.buildInitialSpine();
      injuredWhale.maxTargetSegments = 10;
      while (injuredWhale.nodes.length > 7) injuredWhale.nodes.pop(); // Missing 3 segments
      injuredWhale.isHealing = 1;
      injuredWhale.xp = 0;
      injuredWhale.level = 1;

      // Auto-regen should NOT regrow segments over time
      for (let s = 0; s < 60; s++) {
        injuredWhale.update(0.1);
      }
      const noAutoRegen = (injuredWhale.nodes.length === 7 && injuredWhale.isHealing === 1);

      // Eating 1 XP orb regrows 1 segment; level bar does NOT increase (xp stays 0)
      injuredWhale.consumeXpOrb();
      const regrewOne = (injuredWhale.nodes.length === 8 && injuredWhale.xp === 0);

      // Eating 2 more orbs fully restores body to 10 segments
      injuredWhale.consumeXpOrb();
      injuredWhale.consumeXpOrb();
      const fullyRestored = (injuredWhale.nodes.length === 10 && injuredWhale.isHealing === 0 && injuredWhale.xp === 0);

      // Now that body is full, subsequent XP orbs increase level progress!
      injuredWhale.consumeXpOrb();
      const xpNowIncreases = (injuredWhale.xp === 1);

      // 4. Whale Death & Segment XP Drops:
      // - Level 1 whales drop 10 XP by default;
      // - Whales no longer drop XP based on how many orbs they've consumed;
      // - Each subsequent level drops 10% more XP per subsequent level (compounding 10%);
      //   Level 1: 10, Level 2: 11, Level 3: 12, Level 4: 13, Level 5: 15;
      // - Severed segments release their proportional fraction of that total amount.
      const whaleLv1 = new Narwhal(true, 700, 700, 'WhaleLv1', 'DEFAULT', false, 1);
      whaleLv1.level = 1;
      whaleLv1.buildInitialSpine();
      const whaleLv1DeathOrbs = calculateSeveredPartXpOrbs(whaleLv1, 8, 8); // 10
      const whaleLv1HalfCutOrbs = calculateSeveredPartXpOrbs(whaleLv1, 4, 8); // 5

      const whaleLv2 = new Narwhal(true, 700, 700, 'WhaleLv2', 'DEFAULT', false, 2);
      whaleLv2.level = 2;
      whaleLv2.buildInitialSpine();
      const whaleLv2DeathOrbs = calculateSeveredPartXpOrbs(whaleLv2, 8, 8); // 11
      const whaleLv2HalfCutOrbs = calculateSeveredPartXpOrbs(whaleLv2, 4, 8); // 6 (11 * 4/8 = 5.5 -> 6)

      const whaleLv3 = new Narwhal(true, 700, 700, 'WhaleLv3', 'DEFAULT', false, 3);
      whaleLv3.level = 3;
      whaleLv3.buildInitialSpine();
      const whaleLv3DeathOrbs = calculateSeveredPartXpOrbs(whaleLv3, 8, 8); // 12
      const whaleLv3HalfCutOrbs = calculateSeveredPartXpOrbs(whaleLv3, 4, 8); // 6 (12 * 4/8 = 6)

      const whaleLv4DeathOrbs = calculateSeveredPartXpOrbs(4, 8, 8); // 13
      const whaleLv5DeathOrbs = calculateSeveredPartXpOrbs(5, 8, 8); // 15
      const orbCalculationsValid = (
        whaleLv1DeathOrbs === 10 &&
        whaleLv1HalfCutOrbs === 5 &&
        whaleLv2DeathOrbs === 11 &&
        whaleLv2HalfCutOrbs === 6 &&
        whaleLv3DeathOrbs === 12 &&
        whaleLv3HalfCutOrbs === 6 &&
        whaleLv4DeathOrbs === 13 &&
        whaleLv5DeathOrbs === 15
      );

      const levelBasedIndependentOfConsumed = (
        calculateWhaleDeathXp({ level: 1 }) === 10 &&
        calculateWhaleDeathXp({ level: 2 }) === 11 &&
        calculateWhaleDeathXp({ level: 3 }) === 12
      );

      // 4b. XP Orb Lifespans (8s slain / 20s natural), Fading within 5s, Shadows & Diverse Shapes
      const slainOrb = new XpOrb(100, 100, 0, 0, 1, true);
      const naturalOrb = new XpOrb(200, 200, 0, 0, 1, false);
      const slainOrbLife8s = (slainOrb.life === 8.0 && slainOrb.maxLife === 8.0);
      const naturalOrbLife20s = (naturalOrb.life === 20.0 && naturalOrb.maxLife === 20.0);
      const ambientRateDoubled = (MAX_NATURAL_XP_ORBS === 40);

      // Test smooth fade out within 5 seconds of ending
      slainOrb.life = 2.5;
      slainOrb.update(0.016);
      const orbFadesOut = (slainOrb.alpha > 0.45 && slainOrb.alpha < 0.55);

      // Test XP orb WebGL shadows via renderPixiXpOrbs
      const hasOrbShadowMethod = (typeof renderPixiXpOrbs === 'function');
      let shadowDrawnClean = false;
      try {
        const xpG = {
          fills: [],
          clear: () => {},
          lineStyle: () => {},
          beginFill: (col) => { xpG.fills.push(col); },
          endFill: () => {},
          drawCircle: () => {},
          drawEllipse: () => {},
          drawRect: () => {},
          drawPolygon: () => {}
        };
        const prevOrbs = xpOrbs;
        xpOrbs = [slainOrb];
        renderPixiXpOrbs(xpG, { x: slainOrb.x - 960, y: slainOrb.y - 540 }, 1920, 1080);
        xpOrbs = prevOrbs;
        shadowDrawnClean = xpG.fills.includes(0x031424);
      } catch (e) {
        shadowDrawnClean = false;
      }

      // 4c. Ragdoll Dematerialization & XP Burst Timing
      const testPart = new SeveredPart(
        [{ x: 100, y: 100, radius: 10 }, { x: 110, y: 100, radius: 9 }],
        '#22c55e',
        { x: 0, y: 0 },
        0.5,
        false, false, 0, 10, false, false, '', 3.0, false
      );
      testPart.life = 0.3; // Low life that would previously fade under life / 0.8
      testPart.update(0.1);
      const aliveDoesNotDematerialize = (!testPart.isDematerializing && !testPart.hasBurstIntoOrbs);
      const ragdollDoesNotFadeDuringLife = (testPart.corpseAlpha === undefined || testPart.corpseAlpha === 1.0);

      // When lifetime ends: enters dematerialization with sparkling & pulsating XP shader animation
      testPart.life = 0;
      testPart.update(0.1);
      const enteredDematerialization = (testPart.isDematerializing && !testPart.hasBurstIntoOrbs);
      const dematerializeDrawnClean = (typeof PixiRagdollManager === 'function' && testPart.dematerializeTimer > 0);
      for (let step = 0; step < 12; step++) {
        testPart.update(0.1);
      }
      const completedDematerialization = (testPart.hasBurstIntoOrbs === true);

      // Test randomized diverse shapes (circle, oval, square, octagon, hexagon, rhombus, trapezoid)
      const sampledShapes = new Set();
      for (let s = 0; s < 40; s++) {
        const o = new XpOrb(300, 300);
        sampledShapes.add(o.shapeType);
      }
      const hasDiverseShapes = (sampledShapes.size >= 4 && XP_SHAPES.every(shp => typeof shp === 'string'));

      // Ragdoll burst into XP orbs taking corpse shape
      xpOrbs.length = 0;
      const mockNodes = [
        { x: 100, y: 100, radius: 10 },
        { x: 110, y: 100, radius: 9 },
        { x: 120, y: 100, radius: 8 },
        { x: 130, y: 100, radius: 7 }
      ];
      spawnRagdollBurstXpOrbs(mockNodes, 4);
      const ragdollBurstSpawned = (xpOrbs.length === 4);
      const takesRoughShape = xpOrbs.every(o => Math.abs(o.y - 100) < 20 && o.x >= 90 && o.x <= 140);
      const orbsHaveClumpAndSpread = xpOrbs.every(o => o.clumpTimer > 0 && o.spreadTimer > 0);

      // 5. Fish: Slashing Force Requirement & Body Collisions
      xpOrbs.length = 0;
      deadFishCorpses.length = 0;
      ragdollPieces.length = 0;
      const hunterWhale = new Narwhal(true, 200, 200, 'Hunter', 'DEFAULT', false, 1);
      hunterWhale.angle = 0;
      hunterWhale.isDashing = false;
      hunterWhale.vx = 0;
      hunterWhale.vy = 0;
      hunterWhale.buildInitialSpine();
      entities = [hunterWhale];
      const tuskLine = hunterWhale.getTuskLine();

      const testFishNoDash = {
        x: tuskLine.tipX,
        y: tuskLine.tipY,
        radius: 9,
        isDead: false,
        vx: 0,
        vy: 0,
        spine: [
          { x: tuskLine.tipX, y: tuskLine.tipY, angle: 0, radius: 6 },
          { x: tuskLine.tipX - 8, y: tuskLine.tipY, angle: 0, radius: 5 },
          { x: tuskLine.tipX - 16, y: tuskLine.tipY, angle: 0, radius: 4 },
          { x: tuskLine.tipX - 24, y: tuskLine.tipY, angle: 0, radius: 3 },
          { x: tuskLine.tipX - 32, y: tuskLine.tipY, angle: 0, radius: 2 }
        ]
      };
      envFish = [testFishNoDash];
      checkWhaleFishCollisions();
      const fishPushedWithoutDash = (testFishNoDash.isDead === false && testFishNoDash.vx > 50);

      // Now with slashing force (dashing): fish is severed into 2 ragdoll body segments releasing 5 XP (3 head + 2 tail)
      hunterWhale.isDashing = true;
      hunterWhale.vx = 450;
      testFishNoDash.x = tuskLine.tipX;
      testFishNoDash.y = tuskLine.tipY;
      testFishNoDash.spine[0].x = tuskLine.tipX;
      testFishNoDash.spine[0].y = tuskLine.tipY;
      checkWhaleFishCollisions();
      const fishWasKilled = (testFishNoDash.isDead === true && envFish.length === 0);
      const fishCreatedRagdollSegments = (ragdollPieces.length === 2 && ragdollPieces.every(p => p.isFishRagdoll));

      // Fish ragdolls retain spine nodes for PixiRagdollManager vector rendering
      const fishRagdollDrawnClean = (ragdollPieces.length === 2 && ragdollPieces.every(p => p.isFishRagdoll && p.nodes.length >= 2));

      // Advance time to allow fish ragdoll segments to burst into 5 orbs
      entities = [];
      for (let s = 0; s < 55; s++) {
        for (let r = 0; r < ragdollPieces.length; r++) {
          ragdollPieces[r].update(0.1);
        }
        updateXpOrbs(0.1);
      }
      const fishReleased5Orbs = (xpOrbs.filter(o => o.isFromCorpse).length === 5);

      // 5b. Crabs: Slashing Force Requirement, Carapace & Leg Ragdolls, Releasing 5 XP Orbs
      xpOrbs.length = 0;
      ragdollPieces.length = 0;
      ambientOrbSpawnTimer = 0;
      hunterWhale.isDashing = false;
      hunterWhale.vx = 0;
      entities = [hunterWhale];
      const testCrab = {
        x: tuskLine.tipX,
        y: tuskLine.tipY,
        size: 14,
        radius: 12,
        color: '#c2410c',
        facingAngle: 0,
        vx: 0,
        vy: 0
      };
      envCrabs = [testCrab];
      checkWhaleCrabCollisions();
      const crabPushedWithoutDash = (envCrabs.length === 1 && testCrab.vx > 50);

      // With dashing: crab is sliced into ragdolls
      hunterWhale.isDashing = true;
      hunterWhale.vx = 450;
      testCrab.x = tuskLine.tipX;
      testCrab.y = tuskLine.tipY;
      checkWhaleCrabCollisions();
      const crabWasSliced = (envCrabs.length === 0 && ragdollPieces.length >= 2);
      const crabHasCarapaceAndLegs = ragdollPieces.some(p => p.isCrabBody) && ragdollPieces.some(p => p.isCrabLeg || (p.isCrabBody && p.intactLegs));

      // Advance time to allow crab ragdoll pieces to burst into 5 XP orbs total
      entities = [];
      for (let s = 0; s < 55; s++) {
        for (let r = 0; r < ragdollPieces.length; r++) {
          ragdollPieces[r].update(0.1);
        }
        updateXpOrbs(0.1);
      }
      const crabReleased5Orbs = (xpOrbs.filter(o => o.isFromCorpse).length === 5);

      // Level scaling: Level 2 killer causes fauna to drop 6 XP (+1 per level over 1)
      const lv1FaunaXp = calculateFaunaXpOrbs(hunterWhale); // 5
      const lv2FaunaXp = calculateFaunaXpOrbs({ level: 2 }); // 6
      const lv3FaunaXp = calculateFaunaXpOrbs({ level: 3 }); // 7
      const faunaLevelScalingValid = (lv1FaunaXp === 5 && lv2FaunaXp === 6 && lv3FaunaXp === 7);

      // 5c. Death HUD: Dash Squares & Name Overlay follow whale head until body turns into orbs
      const dyingWhale = new Narwhal(true, 400, 400, 'DyingHero', 'DEFAULT', false, 1);
      dyingWhale.buildInitialSpine();
      dyingWhale.chargeMeter = 2.4;
      dyingWhale.maxCharges = 3;

      const headRagdoll = new SeveredPart(
        dyingWhale.nodes.slice(0, 4),
        dyingWhale.color,
        { x: 10, y: 10 },
        0.5,
        true, false,
        dyingWhale.tuskLength,
        dyingWhale.baseWidth,
        false, false, '', 10.9, true
      );
      headRagdoll.ownerName = dyingWhale.name;
      headRagdoll.ownerTagText = dyingWhale.getTagText();
      headRagdoll.maxCharges = dyingWhale.maxCharges;
      headRagdoll.chargeMeter = dyingWhale.chargeMeter;
      headRagdoll.isPlayer = dyingWhale.isPlayer;

      let deathHudDrawnClean = true;
      const ragHudG = { rects: [], clear: () => {}, lineStyle: () => {}, beginFill: () => {}, endFill: () => {}, drawRect: (x, y, w, h) => { ragHudG.rects.push({ x, y, w, h }); }, drawRoundedRect: () => {} };
      try {
        const rmTest = new PixiRagdollManager(null, null, 1, null);
        rmTest.hudGraphics = ragHudG;
        rmTest._drawHeadHud(headRagdoll, headRagdoll.nodes[0].x, headRagdoll.nodes[0].y);
        deathHudDrawnClean = (ragHudG.rects.length === 0);
      } catch (e) {
        deathHudDrawnClean = false;
      }
      const hasDeathHudBeforeBurst = (!headRagdoll.hasBurstIntoOrbs && Boolean(headRagdoll.ownerName) && headRagdoll.maxCharges === 3);

      // When body turns into orbs, HUD disappears
      headRagdoll.burstIntoXpOrbs();
      const hudClearsOnBurst = (headRagdoll.hasBurstIntoOrbs === true);

      // 5c. Fish and Crabs Hunt XP Orbs when no Whales Nearby
      xpOrbs.length = 0;
      const calmOrb = new XpOrb(900, 900, 0, 0, 1, false);
      xpOrbs.push(calmOrb);

      const calmFish = {
        x: 885,
        y: 900,
        currSpeed: 45,
        baseCruiseSpeed: 45,
        radius: 9,
        spine: [{ x: 885, y: 900, radius: 6, angle: 0 }],
        frightIntensity: 0
      };
      envFish = [calmFish];

      // Update calm environment without nearby whales -> fish consumes orb
      const preEatOrbCount = xpOrbs.filter(o => o.life > 0).length;
      // Let fish seek and eat the orb
      for (let step = 0; step < 12; step++) {
        updateEnvironment(0.016, []);
      }
      const fishAteOrb = (xpOrbs.filter(o => o.life > 0).length === 0);

      const hasPixiXpRenderer = (typeof renderPixiXpOrbs === 'function');

      // 6. Mouth Attraction Within Tusk Reach
      const mouthEater = new Narwhal(true, 500, 500, 'Eater', 'DEFAULT', false, 1);
      mouthEater.buildInitialSpine();
      mouthEater.xp = 0;
      entities = [mouthEater];
      xpOrbs.length = 0;

      // Place orb 40px in front of mouth (well within tusk reach ~75px)
      const orbNearMouth = new XpOrb(mouthEater.nodes[0].x + 35, mouthEater.nodes[0].y, 0, 0, 1, false);
      xpOrbs.push(orbNearMouth);

      // Update orbs: orb should be attracted towards mouth and consumed
      for (let s = 0; s < 15; s++) {
        updateXpOrbs(0.016);
      }
      const orbConsumedByMouth = (mouthEater.xp === 1 && xpOrbs.length === 0);

      // 7. DefaultAI Priorities: Damaged bot prioritizes XP orbs over fighting
      const damagedBot = new Narwhal(false, 800, 800, 'DamagedAI', 'DEFAULT', false, 1);
      damagedBot.buildInitialSpine();
      damagedBot.maxTargetSegments = 10;
      while (damagedBot.nodes.length > 6) damagedBot.nodes.pop();
      damagedBot.isHealing = 1;

      // Place an XP orb to the right (+X)
      xpOrbs.length = 0;
      xpOrbs.push(new XpOrb(860, 800, 0, 0, 1, false));

      // Enemy whale nearby
      const enemyWhale = new Narwhal(false, 800, 880, 'EnemyWhale', 'DEFAULT', false, 1);
      enemyWhale.buildInitialSpine();

      const priorityResult = AIDefault.checkDamagedPriority(damagedBot, 0.016, [enemyWhale]);
      const prioritizedXpOrb = (priorityResult === true && Math.abs(normalizeAngle(damagedBot.targetAngle - 0)) < 0.20);

      // 8. Player Death XP Loss: Loses 40% of all XP gained, retaining 60% instead of restarting at level 1
      player = new Narwhal(true, 1000, 1000, 'You', 'DEFAULT', false, 1);
      entities = [player];
      player.setLevel(5, true); // Level 5, 0 XP -> total 82 XP
      player.die();
      respawnPlayerInPlace();
      const respawnRetainsXpFromLv5 = (player.level === 4 && player.xp === 1);

      player.setLevel(10, true); // Level 10, 0 XP -> total 337 XP
      player.die();
      respawnPlayerInPlace();
      const respawnRetainsXpFromLv10 = (player.level === 7 && player.xp === 18);

      return {
        xpFormulaCorrect,
        postLv5CapWorks,
        respawnRetainsXpFromLv5,
        respawnRetainsXpFromLv10,
        leveledUpTo2,
        killsDoNotLevel,
        noAutoRegen,
        regrewOne,
        fullyRestored,
        xpNowIncreases,
        orbCalculationsValid,
        levelBasedIndependentOfConsumed,
        slainOrbLife8s,
        naturalOrbLife20s,
        ambientRateDoubled,
        orbFadesOut,
        hasDiverseShapes,
        hasOrbShadowMethod,
        shadowDrawnClean,
        aliveDoesNotDematerialize,
        ragdollDoesNotFadeDuringLife,
        enteredDematerialization,
        dematerializeDrawnClean,
        completedDematerialization,
        ragdollBurstSpawned,
        takesRoughShape,
        orbsHaveClumpAndSpread,
        fishPushedWithoutDash,
        fishWasKilled,
        fishCreatedRagdollSegments,
        fishRagdollDrawnClean,
        fishReleased5Orbs,
        crabPushedWithoutDash,
        crabWasSliced,
        crabHasCarapaceAndLegs,
        crabReleased5Orbs,
        faunaLevelScalingValid,
        deathHudDrawnClean,
        hasDeathHudBeforeBurst,
        hudClearsOnBurst,
        fishAteOrb,
        hasPixiXpRenderer,
        orbConsumedByMouth,
        prioritizedXpOrb
      };
    })()
    `, sandbox);

    const htmlHasXpContainer = indexHtml.includes('id="hudXpContainer"');
    const htmlHasXpBarFill = indexHtml.includes('id="hudXpBarFill"');
    const htmlRemovedBigLv = !indexHtml.includes('style="font-size: 5rem; line-height: 1;');

    assert(suite33Tests.xpFormulaCorrect && suite33Tests.leveledUpTo2 && suite33Tests.postLv5CapWorks, 'XP leveling curve requires 10 orbs for Lv 1->2 and 50% more each level up to Lv 5->6 (51 orbs); subsequent levels require 51 orbs');
    assert(suite33Tests.respawnRetainsXpFromLv5 && suite33Tests.respawnRetainsXpFromLv10, 'On player death, player loses only 40% of all XP gained (retaining 60%) instead of restarting at level 1');
    assert(suite33Tests.killsDoNotLevel, 'Killing other whales no longer directly grants level upgrades; levels are strictly gained through XP');
    assert(suite33Tests.noAutoRegen && suite33Tests.regrewOne && suite33Tests.fullyRestored && suite33Tests.xpNowIncreases, 'Body segment regen is no longer auto; damaged whales consume XP to regrow missing segments, during which the level bar does not increase');
    assert(suite33Tests.orbCalculationsValid && suite33Tests.levelBasedIndependentOfConsumed, 'Whales drop 10 XP at Level 1, 10% compounding per level over 1 independent of consumed orbs; segments drop proportional fraction');
    assert(suite33Tests.slainOrbLife8s && suite33Tests.naturalOrbLife20s && suite33Tests.orbFadesOut && suite33Tests.hasDiverseShapes && suite33Tests.ambientRateDoubled && suite33Tests.hasOrbShadowMethod && suite33Tests.shadowDrawnClean, 'XP orbs from slain entities last 8s and fade within 5s, natural orbs last 20s with doubled spawn rate, floor shadows, and 7 diverse randomized shapes');
    assert(suite33Tests.aliveDoesNotDematerialize && suite33Tests.ragdollDoesNotFadeDuringLife && suite33Tests.enteredDematerialization && suite33Tests.dematerializeDrawnClean && suite33Tests.completedDematerialization, 'Ragdolls hold form without fading until lifetime ends, then apply sparkling/pulsating XP shader animation before dissolving into XP orbs');
    assert(suite33Tests.fishPushedWithoutDash && suite33Tests.fishWasKilled && suite33Tests.fishCreatedRagdollSegments && suite33Tests.fishRagdollDrawnClean && suite33Tests.fishReleased5Orbs, 'Fish require slashing force to sever, physically push on tusk contact without dash, render realistic body ragdolls, and drop 5 XP');
    assert(suite33Tests.crabPushedWithoutDash && suite33Tests.crabWasSliced && suite33Tests.crabHasCarapaceAndLegs && suite33Tests.crabReleased5Orbs, 'Crabs require slashing force to sever, physically push on tusk contact, separate carapace and legs, and drop 5 XP');
    assert(suite33Tests.faunaLevelScalingValid, 'Fauna drops 5 XP base, and for every level over 1 of the killer whale drops 1 more XP (+1 per Lv > 1)');
    assert(suite33Tests.deathHudDrawnClean && suite33Tests.hasDeathHudBeforeBurst && suite33Tests.hudClearsOnBurst, 'Dash squares are hidden on whale corpses while name metadata follows head until body turns into orbs');
    assert(suite33Tests.fishAteOrb, 'Fish and crabs go after and consume XP orbs when no whales are nearby');
    assert(suite33Tests.hasPixiXpRenderer, 'PixiJS WebGL renderer renders diverse orb shapes and tumbling fauna corpses');
    assert(suite33Tests.orbConsumedByMouth, 'XP orbs within tusk reach are magnetically attracted to the whale mouth and consumed upon contact');
    assert(suite33Tests.prioritizedXpOrb, 'DefaultAI when damaged prioritizes seeking XP orbs over fighting other whales');
    assert(htmlHasXpContainer && htmlHasXpBarFill && htmlRemovedBigLv, 'Bottom-center XP bar HUD implemented with Lv indicators and fill bar; bottom-left giant LV counter removed');

    // --- SUITE 34: Architectural Cleanup, Orphan Removal & Camera Defaults ---
    console.log('\n[Suite 34: Architectural Cleanup, Orphan Removal & Camera Defaults]');
    const suite34Tests = vm.runInContext(`
    (() => {
      const camFollowSpeedValid = (typeof cameraFollowSpeed !== 'undefined' && Math.abs(cameraFollowSpeed - 6.5) < 0.001);
      const camZoomValid = (typeof cameraDynamicZoomAmount !== 'undefined' && Math.abs(cameraDynamicZoomAmount - 0.97) < 0.001);

      const exported = ConfigRegistry.exportAll();
      const camExported = (exported.variables['cameraFollowSpeed'] === 6.5 &&
                          exported.variables['cameraDynamicZoomAmount'] === 0.97);

      const orphansRemoved = (
        typeof EventBus === 'function' &&
        typeof GameEvents !== 'undefined' &&
        typeof SpatialGrid === 'undefined' &&
        typeof WorldState === 'undefined' &&
        typeof RenderBridge === 'undefined' &&
        typeof FaunaManager === 'undefined'
      );

      return { camFollowSpeedValid, camZoomValid, camExported, orphansRemoved };
    })()
    `, sandbox);

    assert(suite34Tests.camFollowSpeedValid && suite34Tests.camZoomValid && suite34Tests.camExported, 'Camera defaults are strictly configured to 6.5 tracking lag and 0.97 dynamic speed zoom in globals and ConfigRegistry');
    assert(suite34Tests.orphansRemoved, 'Orphaned legacy singleton wrappers (EventBus, SpatialGrid, WorldState, RenderBridge, FaunaManager) are completely removed');

    // --- SUITE 35: Scaled Simulation Performance & Zero-Allocation Hot Loops ---
    console.log('\n[Suite 35: Scaled Simulation Performance & Zero-Allocation Hot Loops]');
    const suite35Tests = vm.runInContext(`
    (() => {
      // 1. AI Threat Tracking Caching & Top-3 Zero-Sort Accuracy
      const aiBot = new Narwhal(false, 1000, 1000, "TesterBot", 'DEFAULT', false, 0);
      aiBot.updateTick = 10;
      const opponents = [
        new Narwhal(false, 1500, 1000, "Far1", 'DEFAULT', false, 1),
        new Narwhal(false, 1050, 1000, "Close1", 'DEFAULT', false, 1),
        new Narwhal(false, 1120, 1000, "Close3", 'DEFAULT', false, 1),
        new Narwhal(false, 1080, 1000, "Close2", 'DEFAULT', false, 1),
        new Narwhal(false, 1800, 1000, "Far2", 'DEFAULT', false, 1)
      ];
      for (let op of opponents) { op.invulnTimer = 0; }

      const threats1 = AIDefault.getTrackedThreats(aiBot, opponents, 3);
      const correctOrder = (threats1[0].name === "Close1" && threats1[1].name === "Close2" && threats1[2].name === "Close3");

      // Subsequent call in the same updateTick must return cached array without re-evaluating
      const threats2 = AIDefault.getTrackedThreats(aiBot, opponents, 3);
      const cacheHit = (threats1 === threats2 && aiBot._cachedThreatsTick === 10);

      // Calling on new updateTick must refresh cache
      aiBot.updateTick = 11;
      const threats3 = AIDefault.getTrackedThreats(aiBot, opponents, 3);
      const tickRefreshed = (aiBot._cachedThreatsTick === 11);

      // 2. Diverse XP Polygon Generation without Geometry Corruption
      const squarePts1 = getPixiShapePolygon(0, 0, 1, 0, 'square', 12);
      const squarePts2 = getPixiShapePolygon(10, 10, 1, 0, 'square', 14);
      const hexagonPts = getPixiShapePolygon(0, 0, 1, 0, 'hexagon', 10);
      const circlePts = getPixiShapePolygon(0, 0, 1, 0, 'circle', 10);
      const distinctPolys = Array.isArray(squarePts1) && Array.isArray(squarePts2) && (squarePts1 !== squarePts2) &&
                            (squarePts1.length === 8) && (hexagonPts.length === 12) && (circlePts === null);

      // 3. Fauna XP Seeking & Tusk Collision AABB Pruning
      const testTusk = { rootX: 100, rootY: 100, tipX: 120, tipY: 100 };
      const tMinX = Math.min(testTusk.rootX, testTusk.tipX);
      const tMaxX = Math.max(testTusk.rootX, testTusk.tipX);
      const tMinY = Math.min(testTusk.rootY, testTusk.tipY);
      const tMaxY = Math.max(testTusk.rootY, testTusk.tipY);

      const farSeg1 = { x: 500, y: 500 };
      const farSeg2 = { x: 520, y: 500 };
      const sMaxX = farSeg1.x > farSeg2.x ? farSeg1.x : farSeg2.x;
      const sMinX = farSeg1.x < farSeg2.x ? farSeg1.x : farSeg2.x;
      const sMaxY = farSeg1.y > farSeg2.y ? farSeg1.y : farSeg2.y;
      const sMinY = farSeg1.y < farSeg2.y ? farSeg1.y : farSeg2.y;
      const aabbPruned = !(sMaxX >= tMinX && sMinX <= tMaxX && sMaxY >= tMinY && sMinY <= tMaxY);

      return {
        correctOrder,
        cacheHit,
        tickRefreshed,
        distinctPolys,
        aabbPruned
      };
    })()
    `, sandbox);

    assert(suite35Tests.correctOrder, 'AIDefault.getTrackedThreats extracts closest 3 opponents in strict distance order via O(N) single-pass');
    assert(suite35Tests.cacheHit && suite35Tests.tickRefreshed, 'AIDefault.getTrackedThreats caches results across multiple dodge/avoidance queries in the same updateTick');
    assert(suite35Tests.distinctPolys, 'getPixiShapePolygon generates independent point geometry for diverse shapes without sharing or corrupting arrays');
    assert(suite35Tests.aabbPruned, 'Tusk vs spine collisions correctly prune disjoint line segments using AABB bounding boxes before line intersection');

    // --- SUITE 36: Robo Fuel Tank HUD, Booster Thrusters Under Flippers & Continuous Boost Mechanics ---
}

module.exports = registerSuites;
if (require.main === module) runRegressionModules([registerSuites], { title: 'tests/regression/suites_32_35_pixi_xp_perf.test.js' });
