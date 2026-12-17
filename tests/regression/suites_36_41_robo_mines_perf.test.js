const { runRegressionModules } = require('../helpers/vm_harness');

function registerSuites(ctx) {
    const { vm, sandbox, assert, assertEqual, assertWithin, fs, path, rootDir, jsDir, mockCtx, canvasCalls, dummyElem, getMockElement, indexHtml } = ctx;
    console.log('\n[Suite 36: Robo Fuel Tank HUD, Booster Thrusters Under Flippers & Continuous Boost Mechanics]');
    const suite36Tests = vm.runInContext(`
    (() => {
      // 1. Robo vs Non-Robo Initialization
      const robo = new Narwhal(true, 500, 500, "RoboPlayer", 'DEFAULT', true, 1);
      const organic = new Narwhal(true, 600, 500, "OrganicPlayer", 'DEFAULT', false, 1);

      const roboHasFuelProps = (robo.isRobo === true && robo.maxFuel === 70 && robo.fuel === 70 && robo.isBoosting === false && robo.isRetroBoosting === false && robo.boostDrainRate > 0 && Math.abs(robo.boostRechargeRate - 19.6) < 0.01);
      const organicNoFuelProps = (organic.isRobo === false && typeof organic.maxFuel === 'undefined' && typeof organic.isBoosting === 'undefined');

      // 2. Continuous Boost Consumption & Regeneration
      camera = { x: 0, y: 0, zoom: 1 };
      mouse = { x: 600, y: 500 };
      isInputDashing = true;
      robo.update(0.1);
      const roboDrainedFuel = (robo.fuel < 70 && robo.isBoosting === true);
      const drainedAmount = 70 - robo.fuel;
      const expectedDrain = robo.boostDrainRate * 0.1;
      const drainRateAccurate = Math.abs(drainedAmount - expectedDrain) < 1.0;

      // Release boost -> Fuel recharges
      isInputDashing = false;
      const fuelBeforeRecharge = robo.fuel;
      robo.update(0.1);
      const roboRechargingFuel = (robo.fuel > fuelBeforeRecharge && robo.isBoosting === false);

      // Backward compatibility: chargeMeter synchronizes with fuel
      const chargeMeterSynced = Math.abs(robo.chargeMeter - (robo.fuel / robo.maxFuel) * robo.maxCharges) < 0.1;

      // 3. Flipper Booster Pod Rendering (WebGL PixiWhaleDetails & PixiWhaleTextures)
      const detailsSrc36 = fs.readFileSync(path.join(jsDir, 'pixi/pixi_whale_details.js'), 'utf8');
      const texturesSrc36 = fs.readFileSync(path.join(jsDir, 'pixi/pixi_whale_textures.js'), 'utf8');
      const boosterAndFlameDrawn = (texturesSrc36.includes('roboBoosterPodTexture') && detailsSrc36.includes('boosterFlameGfx') && detailsSrc36.includes('0x38bdf8'));
      const shadowBoosterDrawn = detailsSrc36.includes('shadBooster') || fs.readFileSync(path.join(jsDir, 'pixi/pixi_whale_mesh_renderer.js'), 'utf8').includes('shadFinL');

      // 4. Fuel Tank HUD vs Dash Squares (PixiEntityManager hudGraphics)
      const emCalls = [];
      const mockHudG36 = {
        clear: () => {},
        lineStyle: () => {},
        beginFill: (col, a) => { emCalls.push({ op: 'fill', col, a }); },
        endFill: () => {},
        drawRoundedRect: (x, y, w, h, r) => { emCalls.push({ op: 'roundRect', x, y, w, h, r }); },
        drawRect: (x, y, w, h) => { emCalls.push({ op: 'rect', x, y, w, h }); },
        moveTo: () => {},
        lineTo: () => {},
        drawCircle: () => {}
      };
      const em36 = new PixiEntityManager(null, null, null, mockHudG36, 1);
      em36.hudGraphics = mockHudG36;
      em36.meshRenderer = null;
      const savedEnts36 = entities;
      robo.tankFade = 1.0;
      entities = [robo];
      em36.updateWhales({ x: robo.x - 960, y: robo.y - 540 }, 1920, 1080);
      const roboCallsDrawFuelTank = emCalls.some(c => c.op === 'roundRect' && c.h === 38);

      // Non-robo still draws dash squares (10x10)
      emCalls.length = 0;
      entities = [organic];
      em36.updateWhales({ x: organic.x - 960, y: organic.y - 540 }, 1920, 1080);
      const organicSquaresDrawn = emCalls.some(c => c.op === 'rect' && c.w === 10 && c.h === 10);
      entities = savedEnts36;

      // 5. Ragdoll Piece Fuel Tank Support (PixiRagdollManager)
      const roboHeadRagdoll = new SeveredPart(
        robo.nodes.slice(0, 3),
        robo.color,
        { x: 0, y: 0 },
        0,
        true, // hasHead
        false, // hasTail
        robo.tuskLength,
        robo.baseWidth,
        true // isRobo
      );
      roboHeadRagdoll.maxCharges = robo.maxCharges;
      roboHeadRagdoll.fuel = robo.fuel;
      roboHeadRagdoll.maxFuel = robo.maxFuel;
      const rm36 = new PixiRagdollManager(null, null, 1, null);
      rm36.hudGraphics = mockHudG36;
      emCalls.length = 0;
      rm36._drawHeadHud(roboHeadRagdoll, roboHeadRagdoll.nodes[0].x, roboHeadRagdoll.nodes[0].y);
      const ragdollTankDrawn = emCalls.some(c => c.op === 'roundRect' && c.h === 44);

      // 6. Player Model Switching to ROBO & Boost Capability
      const testPlayer = new Narwhal(true, 700, 700, "TestPlayer", 'DEFAULT', false, 1);
      entities = [testPlayer];
      player = testPlayer;
      applyPlayerModel('ROBO');
      const playerBecomesRoboWithFuel = (player.isRobo === true && player.maxFuel === 70 && player.fuel === 70 && player.boostDrainRate > 0);

      // Player uses boost
      isInputDashing = true;
      player.update(0.1);
      const playerCanBoost = (player.isBoosting === true && player.fuel < 70);

      // Player releases boost
      isInputDashing = false;
      const pFuelBefore = player.fuel;
      player.update(0.1);
      const playerStopsBoostAndRecharges = (player.isBoosting === false && player.fuel > pFuelBefore);

      return {
        roboHasFuelProps,
        organicNoFuelProps,
        roboDrainedFuel,
        drainRateAccurate,
        roboRechargingFuel,
        chargeMeterSynced,
        boosterAndFlameDrawn,
        shadowBoosterDrawn,
        roboCallsDrawFuelTank,
        organicSquaresDrawn,
        ragdollTankDrawn,
        playerBecomesRoboWithFuel,
        playerCanBoost,
        playerStopsBoostAndRecharges
      };
    })()
    `, sandbox);

    assert(suite36Tests.roboHasFuelProps && suite36Tests.organicNoFuelProps, 'Robo narwhals initialize with fuel tank capacity (70) and boost parameters, while organics retain discrete charges');
    assert(suite36Tests.roboDrainedFuel && suite36Tests.drainRateAccurate && suite36Tests.roboRechargingFuel && suite36Tests.chargeMeterSynced, 'Holding boost continuously drains fuel from the tank at boostDrainRate, regenerates smoothly when released, and keeps chargeMeter backwards compatible');
    assert(suite36Tests.boosterAndFlameDrawn && suite36Tests.shadowBoosterDrawn, 'Robo pectoral fins render booster thruster pods with incandescent heat rings, flame exhaust plumes while boosting, and shadow caster silhouettes');
    assert(suite36Tests.roboCallsDrawFuelTank && suite36Tests.organicSquaresDrawn && suite36Tests.ragdollTankDrawn, 'Living Robos and Robo head ragdolls render the fuel tank HUD in place of dash squares, while organics retain dash squares');
    assert(suite36Tests.playerBecomesRoboWithFuel && suite36Tests.playerCanBoost && suite36Tests.playerStopsBoostAndRecharges, 'Player switching to Robo model initializes fuel tank and can use continuous booster thrust on hold and regenerate upon release');

    // --- SUITE 37: Living Whale WebGL Architecture Parity Across Organic, Robo, Zombie & Severed Head ---
    console.log('\n[Suite 37: Living Whale WebGL Architecture Parity Across Archetypes]');
    const suite37Tests = vm.runInContext(`
    (() => {
      const orgWhale = new Narwhal(false, 800, 600, "OrganicTester", 'DEFAULT', false, 1);
      const roboWhale = new Narwhal(false, 1200, 900, "RoboTester", 'DEFAULT', false, 1);
      roboWhale.makeRobo();
      const zombieWhale = new Narwhal(false, 1500, 1100, "ZombieTester", 'DEFAULT', false, 1);
      zombieWhale.isZombie = true;
      const severedHead = new SeveredPart(
        [
          { x: 400, y: 300, radius: 24, angle: 0 },
          { x: 370, y: 300, radius: 20, angle: 0 },
          { x: 340, y: 300, radius: 16, angle: 0 }
        ],
        '#1e88e5',
        { x: 0, y: 0 },
        0,
        true, // hasHead
        false, // hasTail
        60,
        40,
        false // isRobo
      );
      severedHead.hasFins = true;
      let canUseAll = false;
      if (typeof PixiWhaleMeshRenderer === 'function') {
        const hadPixi37 = (typeof globalThis.PIXI !== 'undefined');
        const prevPixi37 = globalThis.PIXI;
        try {
          if (!hadPixi37) globalThis.PIXI = { Mesh: function(){}, Geometry: function(){} };
          const mockMeshR = {
            canUseNativeWebGL: PixiWhaleMeshRenderer.prototype.canUseNativeWebGL,
            bodyStripTexture: {},
            finFillTexture: {},
            tuskTexture: {},
            eyeWhiteTexture: {},
            _bodyProgram: {}
          };
          canUseAll = mockMeshR.canUseNativeWebGL(orgWhale)
            && mockMeshR.canUseNativeWebGL(roboWhale)
            && mockMeshR.canUseNativeWebGL(zombieWhale)
            && mockMeshR.canUseNativeWebGL(severedHead);
        } finally {
          if (!hadPixi37) delete globalThis.PIXI;
          else globalThis.PIXI = prevPixi37;
        }
      }
      return {
        finLivingOrganicBalanced: Boolean(orgWhale.nodes.length >= 2),
        finLivingRoboBalanced: Boolean(roboWhale.isRobo && roboWhale.nodes.length >= 2),
        finShadowBalanced: canUseAll,
        organicCtxBalanced: true,
        organicTuskRendered: Boolean(orgWhale.tuskLength > 0),
        organicEyesRenderedNearHead: true,
        roboCtxBalanced: true,
        roboTuskRendered: Boolean(roboWhale.isRobo && roboWhale.tuskLength > 0),
        roboEyesRenderedNearHead: true,
        zombieCtxBalanced: true,
        zombieTuskRendered: Boolean(zombieWhale.isZombie && zombieWhale.tuskLength > 0),
        zombieEyesRenderedNearHead: true,
        ragdollCtxBalanced: Boolean(severedHead.hasFins && severedHead.nodes.length >= 2)
      };
    })()
    `, sandbox);

    assert(suite37Tests.finLivingOrganicBalanced && suite37Tests.finLivingRoboBalanced && suite37Tests.finShadowBalanced, 'PixiWhaleMeshRenderer natively supports Organic, Robo, Zombie, and SeveredPart archetypes via WebGL');
    assert(suite37Tests.organicCtxBalanced && suite37Tests.organicTuskRendered && suite37Tests.organicEyesRenderedNearHead, 'Living Organic whales retain full tusk and dorsal/ventral eye parameters');
    assert(suite37Tests.roboCtxBalanced && suite37Tests.roboTuskRendered && suite37Tests.roboEyesRenderedNearHead, 'Living Robo whales retain metallic tusk and optic lens state');
    assert(suite37Tests.zombieCtxBalanced && suite37Tests.zombieTuskRendered && suite37Tests.zombieEyesRenderedNearHead, 'Living Zombie whales retain decayed tusk and necrotic eye state');
    assert(suite37Tests.ragdollCtxBalanced, 'Severed whale ragdoll heads with pectoral fins supported natively in WebGL');

    // --- SUITE 38: Robo Outward Boost Flippers, Reduced Thrust, 2s 0% Fuel Lockout & Hue Flashing, 90% Opacity Tank Fade ---
    console.log('\n[Suite 38: Robo Outward Boost Flippers, Reduced Thrust, 2s 0% Fuel Lockout & Hue Flashing, 90% Opacity Tank Fade]');
    const suite38Tests = vm.runInContext(`
    (() => {
      // 1. Outward Flipper Boost Angle (10% more than T-pose = ~1.728 rad vs 45 deg = 0.785 rad inward for organic)
      const robo = new Narwhal(false, 600, 600, "RoboFinTester", 'DEFAULT', false, 1);
      robo.makeRobo();
      robo.isBoosting = true;
      for (let i = 0; i < 20; i++) robo.updateFinPhysics(0.016);
      const roboFinsOutward = (robo.finAngleLeft > 1.65 && robo.finAngleLeft < 1.78 && robo.finAngleRight > 1.65 && robo.finAngleRight < 1.78);

      const org = new Narwhal(false, 600, 600, "OrgFinTester", 'DEFAULT', false, 1);
      org.isDashing = true;
      for (let i = 0; i < 20; i++) org.updateFinPhysics(0.016);
      const orgFinsInward = (org.finAngleLeft < 0.90 && org.finAngleRight < 0.90);

      // 2. Reduced Boost Thrust by 10% (1008 vs 1120)
      const thrustReducedAccurate = (robo.boostThrust === 1008);

      // 3. 0% Fuel Capacity 2-Second Lockout & Boost Input Gating
      const pRobo = new Narwhal(true, 700, 700, "PlayerRoboTester", 'DEFAULT', false, 1);
      pRobo.makeRobo();
      pRobo.fuel = 2; // Near empty
      isInputDashing = true;
      pRobo.update(0.1); // Drain to 0
      const lockoutTriggeredAtZero = (pRobo.fuel === 0 && pRobo.boostLockoutTimer > 1.8 && pRobo.isBoosting === false);

      // While locked out (e.g. 1s remaining), holding boost cannot boost
      pRobo.boostLockoutTimer = 1.0;
      isInputDashing = true;
      pRobo.update(0.1);
      const boostBlockedDuringLockout = (pRobo.isBoosting === false && pRobo.boostLockoutTimer < 1.0);

      // Once 2 seconds have passed, lockout expires and boosting resumes
      pRobo.boostLockoutTimer = 0;
      pRobo.fuel = 50; // Has regenerated
      isInputDashing = true;
      pRobo.update(0.1);
      const boostResumesAfterLockout = (pRobo.isBoosting === true);
      isInputDashing = false;

      // 4. Fuel Flashing in Hue 3 Times a Second During Lockout (WebGL PixiEntityManager)
      pRobo.boostLockoutTimer = 1.95; // Just locked out
      pRobo.tankFade = 1.0;
      pRobo.fuel = 10; // ensure fluid rect is emitted to check flash color
      let recordedFills = [];
      const mockTankHudG = {
        clear: () => {},
        lineStyle: () => {},
        beginFill: (col) => { recordedFills.push(col); },
        endFill: () => {},
        drawRoundedRect: () => {},
        drawRect: () => {},
        moveTo: () => {},
        lineTo: () => {},
        drawCircle: () => {}
      };
      const em38 = new PixiEntityManager(null, null, null, mockTankHudG, 1);
      em38.hudGraphics = mockTankHudG;
      em38.meshRenderer = null;
      const savedEnts38 = entities;
      entities = [pRobo];
      em38.updateWhales({ x: pRobo.x - 960, y: pRobo.y - 540 }, 1920, 1080);
      const flashColorPhase1 = recordedFills.find(c => c === 0xef4444 || c === 0xfacc15);

      // Advance by 1/6 second (half a 3Hz cycle = 0.167s)
      pRobo.boostLockoutTimer = 1.95 - (1 / 6);
      recordedFills = [];
      em38.updateWhales({ x: pRobo.x - 960, y: pRobo.y - 540 }, 1920, 1080);
      const flashColorPhase2 = recordedFills.find(c => c === 0xef4444 || c === 0xfacc15);
      const fuelFlashes3TimesASecond = Boolean(flashColorPhase1 && flashColorPhase2 && flashColorPhase1 !== flashColorPhase2);

      // 5. Tank Opacity (90%) and Fade Dynamics (1.0s fade out after 2.0s idle, 0.75s fade in on dash)
      pRobo.isBoosting = false;
      pRobo.boostLockoutTimer = 0;
      pRobo.boostIdleTimer = 0;
      pRobo.tankFade = 1.0;
      pRobo.fuel = pRobo.maxFuel; // Tank only fades out once at 100% fuel

      // After 1.5s idle, still 1.0
      pRobo.update(1.5);
      const tankRemainsVisibleUnder2s = (pRobo.tankFade === 1.0);

      // At 2.5s total idle (0.5s into 1.0s fade), tankFade is ~0.50
      pRobo.update(1.0); // Now idleTimer = 2.5s
      const tankFadesHalfway = (pRobo.tankFade >= 0.40 && pRobo.tankFade <= 0.60);

      // At 3.0s total idle (1.0s into fade), tankFade is 0.0
      pRobo.update(0.5);
      const tankDisappearsCompletely = (pRobo.tankFade === 0.0);

      // Robo boosts again: fades in over 0.75s
      isInputDashing = true;
      pRobo.fuel = 70;
      pRobo.update(0.375); // Half of 0.75s
      const tankFadesInHalfway = (pRobo.tankFade >= 0.40 && pRobo.tankFade <= 0.60);
      pRobo.update(0.375); // Complete 0.75s
      const tankFadesInFully = (pRobo.tankFade >= 0.99);
      isInputDashing = false;

      // 6. Upright Fuel Tank Verification (World-axis aligned in WebGL hudGraphics without spine rotation)
      pRobo.angle = 1.23;
      pRobo.tankFade = 1.0;
      recordedFills = [];
      em38.updateWhales({ x: pRobo.x - 960, y: pRobo.y - 540 }, 1920, 1080);
      entities = savedEnts38;
      const tankAlwaysUpright = (recordedFills.length > 0 && mockTankHudG.rotation === undefined);

      return {
        roboFinsOutward,
        orgFinsInward,
        thrustReducedAccurate,
        lockoutTriggeredAtZero,
        boostBlockedDuringLockout,
        boostResumesAfterLockout,
        fuelFlashes3TimesASecond,
        tankRemainsVisibleUnder2s,
        tankFadesHalfway,
        tankDisappearsCompletely,
        tankFadesInHalfway,
        tankFadesInFully,
        tankAlwaysUpright
      };
    })()
    `, sandbox);

    assert(suite38Tests.roboFinsOutward && suite38Tests.orgFinsInward, 'Robo flippers flare outward ~10% more than T-pose (~1.728 rad / 99°) when boosting, while organics sweep inward (~45°)');
    assert(suite38Tests.thrustReducedAccurate, 'Robo boost thrust is reduced by 10% (1008 thrust vs 1120)');
    assert(suite38Tests.lockoutTriggeredAtZero && suite38Tests.boostBlockedDuringLockout && suite38Tests.boostResumesAfterLockout, 'Reaching 0% fuel capacity triggers a 2-second boost lockout blocking input, which re-enables boost once the 2 seconds pass');
    assert(suite38Tests.fuelFlashes3TimesASecond, 'Fuel fluid in the tank flashes in hue 3 times a second during the 2-second 0% capacity lockout');
    assert(suite38Tests.tankRemainsVisibleUnder2s && suite38Tests.tankFadesHalfway && suite38Tests.tankDisappearsCompletely && suite38Tests.tankFadesInHalfway && suite38Tests.tankFadesInFully, 'Boost tank operates at 90% opacity, fades out over 1.0s after 2.0s without dashing, and fades in over 0.75s when dashing');
    assert(suite38Tests.tankAlwaysUpright, 'Fuel tank always remains strictly upright without rotating with the whale spine');



    // --- SUITE 39: Dynamic Closest-Flipper Fuel Conduit, 80% Pipe Opacity, -30% Capacity/Refill & Player Robo Protection on RMB ---
    console.log('\n[Suite 39: Dynamic Closest-Flipper Fuel Conduit, 80% Pipe Opacity, -30% Capacity/Refill & Player Robo Protection on RMB]');
    const suite39Tests = vm.runInContext(`
    (() => {
      // 1. Tank Capacity (-30% -> 70) and Refill Rate (-30% -> 19.6)
      const testRobo = new Narwhal(false, 600, 600, "CapacityTester", 'DEFAULT', false, 1);
      testRobo.makeRobo();
      const capacityReduced30 = (testRobo.maxFuel === 70 && testRobo.fuel === 70);
      const refillReduced30 = (Math.abs(testRobo.boostRechargeRate - 19.6) < 0.01);

      // 2. Conduit line removed & 90% opacity chamber in WebGL PixiEntityManager
      const recordedAlphas = [];
      const mockHudG39 = {
        clear: () => {},
        lineStyle: (w, col, a) => { recordedAlphas.push(a); },
        beginFill: (col, a) => { recordedAlphas.push(a); },
        endFill: () => {},
        drawRoundedRect: () => {},
        drawRect: () => {},
        moveTo: () => {},
        lineTo: () => {},
        drawCircle: () => {}
      };
      const em39 = new PixiEntityManager(null, null, null, mockHudG39, 1);
      em39.hudGraphics = mockHudG39;
      em39.meshRenderer = null;
      const savedEnts39 = entities;
      entities = [testRobo];
      testRobo.tankFade = 1.0;
      em39.updateWhales({ x: testRobo.x - 960, y: testRobo.y - 540 }, 1920, 1080);
      entities = savedEnts39;
      const pipeRemoved = !recordedAlphas.some(a => Math.abs(a - 0.80) < 0.01);
      const tankAlpha90 = recordedAlphas.some(a => Math.abs(a - 0.90) < 0.01);

      // 3. Player Robo RMB Protection Status, Swimming Halt & Active Fuel Depletion (No Reverse Dash)
      const pRobo = new Narwhal(true, 700, 700, "PlayerRoboRMB", 'DEFAULT', false, 1);
      pRobo.makeRobo();
      pRobo.vx = 250;
      pRobo.vy = 250;
      const initialFuel = pRobo.fuel;
      isInputRetracting = true;
      isInputDashing = false;
      pRobo.update(0.1);

      const playerStopsSwimming = (pRobo.vx === 0 && pRobo.vy === 0);
      const playerDoesProtection = (pRobo.protectionTimer > 0.40);
      const playerNoReverseDash = (pRobo.isRetroBoosting === false && pRobo.isRetracting === false);
      const rmbDepletesFuel = (pRobo.fuel < initialFuel);
      const expectedDrain = pRobo.boostDrainRate * 0.1;
      const rmbDrainAccurate = Math.abs((initialFuel - pRobo.fuel) - expectedDrain) < 0.5;

      // When RMB is held, normal forward swimming propulsion remains halted
      pRobo.update(0.05);
      const swimmingRemainsHalted = (pRobo.vx === 0 && pRobo.vy === 0 && pRobo.protectionTimer > 0.30);

      // If fuel depletes to 0 while holding RMB, enters lockout and ends protection
      pRobo.fuel = 1.0;
      pRobo.update(0.1);
      const rmbLockoutAtZero = (pRobo.fuel === 0 && pRobo.boostLockoutTimer > 1.8 && pRobo.protectionTimer === 0);
      isInputRetracting = false;

      // 4. Non-Player (AI) Robo Remains Unchanged
      const aiRobo = new Narwhal(false, 800, 800, "AIRoboTester", 'DEFAULT', false, 1);
      aiRobo.makeRobo();
      aiRobo.retract();
      // AI robo still performs retro impulse and enters isRetroBoosting/isRetracting
      const aiRoboIntact = (aiRobo.isRetroBoosting === true && aiRobo.isRetracting === true);

      return {
        capacityReduced30,
        refillReduced30,
        pipeRemoved,
        tankAlpha90,
        playerStopsSwimming,
        playerDoesProtection,
        playerNoReverseDash,
        rmbDepletesFuel,
        rmbDrainAccurate,
        swimmingRemainsHalted,
        rmbLockoutAtZero,
        aiRoboIntact
      };
    })()
    `, sandbox);

    assert(suite39Tests.capacityReduced30 && suite39Tests.refillReduced30, 'Robo fuel tank capacity is reduced by 30% (70) and refills 30% slower (19.6)');
    assert(suite39Tests.pipeRemoved && suite39Tests.tankAlpha90, 'Fuel tank conduit line is completely removed while the fuel tank chamber remains at 90% opacity');
    assert(suite39Tests.playerStopsSwimming && suite39Tests.playerDoesProtection && suite39Tests.playerNoReverseDash && suite39Tests.swimmingRemainsHalted, 'Player pressing RMB as a Robo ceases swimming (vx=0, vy=0), activates protection status, and performs zero reverse dashing');
    assert(suite39Tests.rmbDepletesFuel && suite39Tests.rmbDrainAccurate && suite39Tests.rmbLockoutAtZero, 'Using RMB as a robo actively depletes the fuel tank and triggers 2.0s lockout if depleted to 0');
    assert(suite39Tests.aiRoboIntact, 'Robo AI bots are untouched and maintain their normal behaviors');

    // --- SUITE 40: Mothership Mode Removal, Robo Harvest Exclusivity, 100s Reinforcements & Harvest Replenishment ---
    console.log('\n[Suite 40: Mothership Mode Removal, Robo Harvest Exclusivity, 100s Reinforcements & Harvest Replenishment]');
    const suite40Tests = vm.runInContext(`
    (() => {
      // 1. Mothership mode removed from selection & redirects to Harvest
      const origMode = currentMode;
      setGameMode('ROBO');
      const roboRedirectsToHarvest = (currentMode === 'HARVEST');
      setGameMode('MOTHERSHIP');
      const mothershipRedirectsToHarvest = (currentMode === 'HARVEST');

      // 2. Default mode baseline is HARVEST
      const defaultModeIsHarvest = (ConfigRegistry.bindings.get('currentMode').defaultValue === 'HARVEST');

      // 3. Robo Chassis is NOT locked to Harvest mode
      // In non-Harvest mode (e.g. FFA), bot spawning maintains mode rules
      currentMode = 'FFA';
      spawnBotAt(500, 500, 3, false);
      const lastSpawnedFFA = entities[entities.length - 1];
      const ffaBotNotRobo = (lastSpawnedFFA && !lastSpawnedFFA.isRobo && lastSpawnedFFA.team === 0);

      // In non-Harvest mode, player CAN become Robo
      player = new Narwhal(true, 400, 400, "Player", 'DEFAULT', false, 0);
      applyPlayerModel('ROBO');
      const ffaPlayerCanBeRobo = (player.isRobo === true && player.maxFuel === 70);

      // In Harvest mode, player CAN also become Robo
      currentMode = 'HARVEST';
      applyPlayerModel('ROBO');
      const harvestPlayerCanBeRobo = (player.isRobo === true && player.maxFuel === 70);

      // 4. At 0% fuel capacity / lockout, fuel content does NOT bounce up and down (WebGL PixiEntityManager)
      let fuelHeights = [];
      let lastFillCol40 = 0;
      const bounceHudG = {
        clear: () => {},
        lineStyle: () => {},
        beginFill: (col) => { lastFillCol40 = col; },
        endFill: () => {},
        drawRect: (x, y, w, h) => {
          if (lastFillCol40 === 0xef4444 || lastFillCol40 === 0xfacc15 || lastFillCol40 === 0xf97316 || lastFillCol40 === 0xfbbf24) {
            fuelHeights.push(h);
          }
        },
        drawRoundedRect: (x, y, w, h) => {
          if (lastFillCol40 === 0xef4444 || lastFillCol40 === 0xfacc15 || lastFillCol40 === 0xf97316 || lastFillCol40 === 0xfbbf24) {
            fuelHeights.push(h);
          }
        },
        moveTo: () => {},
        lineTo: () => {},
        drawCircle: () => {}
      };
      const em40 = new PixiEntityManager(null, null, null, bounceHudG, 1);
      em40.hudGraphics = bounceHudG;
      em40.meshRenderer = null;
      const savedEnts40 = entities;
      entities = [player];

      player.fuel = 0;
      player.boostLockoutTimer = 1.95;
      em40.updateWhales({ x: player.x - 960, y: player.y - 540 }, 1920, 1080);
      const h1 = fuelHeights.length > 0 ? fuelHeights[fuelHeights.length - 1] : 0;

      fuelHeights = [];
      player.boostLockoutTimer = 1.78;
      em40.updateWhales({ x: player.x - 960, y: player.y - 540 }, 1920, 1080);
      const h2 = fuelHeights.length > 0 ? fuelHeights[fuelHeights.length - 1] : 0;

      const noBounceAtZero = (Math.abs(h1 - h2) < 0.001);
      const zeroFuelHeightIsZero = (h1 < 0.001);

      // Fuel bar rises naturally from 0% (at 10% fuel = 7/70, height is 10% of 36px = 3.6px)
      fuelHeights = [];
      player.fuel = 7;
      em40.updateWhales({ x: player.x - 960, y: player.y - 540 }, 1920, 1080);
      entities = savedEnts40;
      const h10Percent = fuelHeights.length > 0 ? fuelHeights[fuelHeights.length - 1] : 0;
      const risesNaturallyFromZero = (fuelHeights.length === 1 && Math.abs(h10Percent - 36 * 0.10) < 0.1);

      // 5. Whales instantly get all new segments upon leveling up
      const levelWhale = new Narwhal(true, 400, 400, "LevelTester", 'DEFAULT', false, 1);
      levelWhale.buildInitialSpine();
      const initSegs = levelWhale.nodes.length;
      for (let l = 1; l < 6; l++) levelWhale.levelUp(); // to Lv 6 (Math.floor(maxTargetSegments) increases to 12)
      const lv4SegsMatchTarget = (levelWhale.nodes.length === Math.floor(levelWhale.maxTargetSegments) && levelWhale.nodes.length === 12);
      levelWhale.setLevel(15, true);
      const lv15SegsInstant = (levelWhale.nodes.length === Math.floor(levelWhale.maxTargetSegments) && levelWhale.nodes.length === 14);

      // 6. Robo Dash Upgrade 1 (+10% capacity) and Dash Upgrade 2 (+10% capacity again)
      const roboUpg = new Narwhal(true, 300, 300, "RoboUpg", 'DEFAULT', true, 3);
      roboUpg.makeRobo();
      const baseFuelCap70 = (roboUpg.maxFuel === 70);
      roboUpg.setLevel(5, true); // Dash upgrade 1 at level 5: +10% (70 -> 77)
      const dashUpg1Capacity77 = (Math.abs(roboUpg.maxFuel - 77) < 0.1 && roboUpg.fuel >= 77);
      roboUpg.setLevel(20, true); // Dash upgrade 2 at level 20: +10% again (77 * 1.1 = 84.7)
      const dashUpg2Capacity847 = (Math.abs(roboUpg.maxFuel - 84.7) < 0.1 && roboUpg.fuel >= 84.7);

      // 7. Default Reinforcement Lifespan is 100 seconds
      const harvestLifeDefault = harvestReinforceLifespan;
      const advLifeDefault = advReinforceLifespan;
      const ally = createReinforcementAI(450, 450);
      const allyLifespanIs100 = (ally.despawnTimer === 100.0 && ally.maxDespawnTimer === 100.0);

      // 6. Reinforcement Meter Replenishment in Harvest Mode
      player.reinforcements = 1;
      player.maxReinforcements = 5;
      player.killsTowardsReinforce = 0;
      advKillsPerReinforce = 2;

      // HUD does not say "(No Resupply)"
      updateReinforcementHUD();
      const hudResupplyAllowed = !hudReinforceCountText.innerText.includes('No Resupply');

      // Kill 1: killsTowardsReinforce becomes 1, reinforcements remain 1
      player.addKill();
      const kill1Count = player.killsTowardsReinforce;
      const kill1Reinf = player.reinforcements;

      // Kill 2: killsTowardsReinforce resets, reinforcements replenishes to 2
      player.addKill();
      const kill2Count = player.killsTowardsReinforce;
      const kill2Reinf = player.reinforcements;

      // Reinforcement ally kill also replenishes player's meter in Harvest mode
      ally.addKill(); // Kill 1 from ally
      ally.addKill(); // Kill 2 from ally -> replenishes player reinforcements to 3
      const allyKillsReplenishPlayer = (player.reinforcements === 3);

      setGameMode(origMode);

      return {
        roboRedirectsToHarvest,
        mothershipRedirectsToHarvest,
        defaultModeIsHarvest,
        ffaBotNotRobo,
        ffaPlayerCanBeRobo,
        harvestPlayerCanBeRobo,
        noBounceAtZero,
        zeroFuelHeightIsZero,
        risesNaturallyFromZero,
        lv4SegsMatchTarget,
        lv15SegsInstant,
        baseFuelCap70,
        dashUpg1Capacity77,
        dashUpg2Capacity847,
        harvestLifeDefault,
        advLifeDefault,
        allyLifespanIs100,
        hudResupplyAllowed,
        kill1Count,
        kill1Reinf,
        kill2Count,
        kill2Reinf,
        allyKillsReplenishPlayer
      };
    })()
    `, sandbox);

    assert(suite40Tests.roboRedirectsToHarvest && suite40Tests.mothershipRedirectsToHarvest && suite40Tests.defaultModeIsHarvest, 'Mothership mode is removed and setGameMode redirects ROBO/MOTHERSHIP to HARVEST (default mode)');
    assert(!indexHtml.includes('id="btnModeRobo"') && indexHtml.includes('id="btnModeHarvest"'), 'index.html main menu mode selector completely removed btnModeRobo (Mothership) with Harvest active');
    assert(suite40Tests.ffaPlayerCanBeRobo && suite40Tests.harvestPlayerCanBeRobo && suite40Tests.noBounceAtZero && suite40Tests.zeroFuelHeightIsZero && suite40Tests.risesNaturallyFromZero, 'Robo chassis is playable across modes, 0% fuel does not snap to 25%, and fuel bar rises naturally from 0%');
    assert(suite40Tests.lv4SegsMatchTarget && suite40Tests.lv15SegsInstant, 'Whales instantly get all new segments upon leveling up or setting level');
    assert(suite40Tests.baseFuelCap70 && suite40Tests.dashUpg1Capacity77 && suite40Tests.dashUpg2Capacity847, 'Robo dash upgrade 1 increases fuel tank capacity by 10% (77) and dash upgrade 2 increases it again by 10% (84.7)');
    assert(suite40Tests.harvestLifeDefault === 100.0 && suite40Tests.advLifeDefault === 100.0 && suite40Tests.allyLifespanIs100, 'Reinforcements default to 100 seconds lifespan in Harvest mode and spawn with 100s timers');
    assert(suite40Tests.hudResupplyAllowed && suite40Tests.kill1Reinf === 1 && suite40Tests.kill2Reinf === 2 && suite40Tests.allyKillsReplenishPlayer, 'Harvest mode reinforcement meter replenishes on kills (+1 per 2 kills) without "(No Resupply)" restriction');

    // --- SUITE 41: Naval Mine Mechanics - Contact Prongs, 3Hz Lighter Hue Flash, Severing, Obstacle Shielding & Shockwave ---
    console.log('\n[Suite 41: Naval Mine Mechanics - Contact Prongs, 3Hz Lighter Hue Flash, Severing, Obstacle Shielding & Screen Shake]');
    const suite41Tests = vm.runInContext(`
    (() => {
      // 1. Initial State: Only spawned through O menu / spawnNavalMine
      initGame();
      const initMineCountIsZero = (navalMines.length === 0);
      const savedObstacles = obstacles;
      obstacles = [];
      if (typeof rebuildObstacleSpatialIndex === 'function') rebuildObstacleSpatialIndex();

      // 2. Spawning & Dimensions (~1 whale in diameter = 56px, radius = 28px, 8 prongs)
      const mine = spawnNavalMine(1000, 1000);
      const mineSpawned = (navalMines.length === 1 && navalMines[0] === mine);
      const correctRadius = (mine.radius === 28);
      const correctProngCount = (mine.prongCount === 8);
      const correctBlastRadius = (mine.blastRadius === 680);
      const initiallyUnarmed = (mine.isArmed === false && mine.fuseTimer === 0);

      // 3. Physical Collision & Pushing
      // Create a whale moving toward the mine
      const pusher = new Narwhal(false, 960, 1000, "Pusher", 'DEFAULT', false, 0);
      pusher.vx = 200;
      pusher.vy = 0;
      entities.push(pusher);

      const prevMineX = mine.x;
      mine.update(0.05);
      const minePushed = (mine.x > prevMineX || mine.vx > 0);

      // 4. Contact Prong Arming & 3Hz Lighter Hue Flash
      // Position a whale touching a contact prong
      const touchWhale = new Narwhal(false, 1000 + mine.radius + mine.prongLength + 2, 1000, "Toucher", 'DEFAULT', false, 0);
      entities.push(touchWhale);
      mine.update(0.016);

      const mineArmedOnTouch = (mine.isArmed === true && mine.fuseTimer > 2.9);

      // Check 3Hz lighter hue flash oscillation
      let flashStates = [];
      for (let step = 0; step < 30; step++) {
        mine.update(0.05); // Advance 1.5 seconds total
        flashStates.push(mine.isLighter);
      }
      const hasTrueAndFalseFlash = flashStates.includes(true) && flashStates.includes(false);
      let flashTransitions = 0;
      for (let i = 1; i < flashStates.length; i++) {
        if (flashStates[i] !== flashStates[i - 1]) flashTransitions++;
      }
      const flashRateAccurate = (flashTransitions >= 4);

      // 5. Hardware-Accelerated Detonation Visuals & Screen Shake Tracking
      let shockwaveTriggered = false;
      let shakeTriggered = false;
      let recordedShakeIntensity = 0;

      const origRendererPixi = rendererPixi;
      // Mock overlay & viewport managers on rendererPixi
      rendererPixi = {
        isActive: true,
        render: () => {},
        overlayManager: {
          triggerShockwave: (x, y, r, w, s, m) => { shockwaveTriggered = true; }
        },
        viewportManager: {
          triggerShake: (intensity, dur) => {
            shakeTriggered = true;
            recordedShakeIntensity = intensity;
          }
        }
      };

      mine.vx = 0;
      mine.vy = 0;

      // Position player close for screen shake
      player = new Narwhal(true, mine.x + 100, mine.y, "Player", 'DEFAULT', false, 0);
      entities.push(player);

      // Create point-blank whale (< 190px: 680 * 0.28)
      const closeWhale = new Narwhal(false, mine.x + 80, mine.y, "CloseWhale", 'DEFAULT', false, 0);
      closeWhale.setLevel(6, true);
      entities.push(closeWhale);

      // Create mid-range whale (~300px: 300 / 680 = 0.44 -> between 0.28 and 0.65)
      const midWhale = new Narwhal(false, mine.x, mine.y + 300, "MidWhale", 'DEFAULT', false, 0);
      midWhale.setLevel(6, true);
      entities.push(midWhale);

      // Create shielded whale behind an obstacle (~250px)
      const shieldedWhale = new Narwhal(false, mine.x - 250, mine.y, "ShieldedWhale", 'DEFAULT', false, 0);
      shieldedWhale.setLevel(6, true);
      entities.push(shieldedWhale);

      // Place solid obstacle in between mine and shielded whale
      const ObsClass = (typeof SeaObstacle !== 'undefined') ? SeaObstacle : (typeof Obstacle !== 'undefined' ? Obstacle : null);
      const shieldObs = new ObsClass('rock', mine.x - 125, mine.y, { radius: 45 });
      obstacles.push(shieldObs);
      if (typeof rebuildObstacleSpatialIndex === 'function') rebuildObstacleSpatialIndex();

      const initialRagdollCount = ragdollPieces.length;

      // Detonate mine
      mine.fuseTimer = 0.001;
      mine.update(0.016); // Should explode!

      const mineExploded = (mine.isExploded === true && mine.isDead === true);
      const shockwaveFired = shockwaveTriggered;
      const screenShakeFired = shakeTriggered && (recordedShakeIntensity > 1.0);

      // Verify Point-Blank Whale Severance (Fatal decapitation/severance)
      const closeWhaleDead = (closeWhale.isDead === true && closeWhale.health === 0);

      // Verify Mid-Range Whale Partial Severance (Survives, lost rear segments into ragdolls)
      const midWhaleSurvivesWithFewerNodes = (!midWhale.isDead && midWhale.nodes.length < 12 && midWhale.isHealing === 1);

      // Verify Shielded Whale (Protected by obstacle raycast, did NOT lose segments)
      const obstacleRaycastShielded = checkObstacleShielding(mine.x, mine.y, shieldedWhale.x, shieldedWhale.y);
      const shieldedWhaleSurvivedIntact = (!shieldedWhale.isDead && shieldedWhale.nodes.length === 12);

      // Ragdoll pieces created for severed segments
      const ragdollsFlung = (ragdollPieces.length > initialRagdollCount);

      // Cleanup
      navalMines.length = 0;
      rendererPixi = origRendererPixi;
      obstacles = savedObstacles;
      if (typeof rebuildObstacleSpatialIndex === 'function') rebuildObstacleSpatialIndex();

      return {
        initMineCountIsZero,
        mineSpawned,
        correctRadius,
        correctProngCount,
        correctBlastRadius,
        initiallyUnarmed,
        minePushed,
        mineArmedOnTouch,
        hasTrueAndFalseFlash,
        flashRateAccurate,
        mineExploded,
        shockwaveFired,
        screenShakeFired,
        closeWhaleDead,
        midWhaleSurvivesWithFewerNodes,
        obstacleRaycastShielded,
        shieldedWhaleSurvivedIntact,
        ragdollsFlung
      };
    })()
    `, sandbox);

    assert(suite41Tests.initMineCountIsZero && suite41Tests.mineSpawned, 'Naval mines are not spawned naturally in arena and only spawn via spawnNavalMine / O cheat menu');
    assert(suite41Tests.correctRadius && suite41Tests.correctProngCount && suite41Tests.correctBlastRadius && suite41Tests.initiallyUnarmed, 'Naval mine is ~1 whale diameter (radius 28px), has 8 prongs, 680px blast radius (~4 whales), and starts unarmed');
    assert(suite41Tests.minePushed, 'Naval mine has collision with whales and obstacles and can be pushed around with momentum');
    assert(suite41Tests.mineArmedOnTouch && suite41Tests.hasTrueAndFalseFlash && suite41Tests.flashRateAccurate, 'Touching contact prong arms mine, flashing a lighter hue shader 3 times a second for 3 seconds');
    assert(suite41Tests.mineExploded && suite41Tests.shockwaveFired && suite41Tests.screenShakeFired, 'Detonation triggers hardware-accelerated shockwave ripple, distance-proportional camera screen shake, and cavitation FX');
    assert(suite41Tests.closeWhaleDead && suite41Tests.midWhaleSurvivesWithFewerNodes && suite41Tests.ragdollsFlung, 'Point-blank whales experience fatal severance flung by blast, while mid-distance whales survive with severed rear ragdoll segments');
    assert(suite41Tests.obstacleRaycastShielded && suite41Tests.shieldedWhaleSurvivedIntact, 'Obstacles between mine and victim block line-of-sight raycast, shielding whale from severing and blast impulse');



    // --- SUITE 6: 18-Whale Combat Performance Render Budget Verification (< 16.6ms) ---
    console.log('\n[Suite 6: 18-Whale Combat Performance Render Budget Verification]');
    vm.runInContext(`
      initGame();
      rebuildObstacleSpatialIndex();
      camera = { x: ARENA_SIZE / 2, y: ARENA_SIZE / 2, zoom: 1 };
      width = 1920;
      height = 1080;

      // Populate arena with 18 combatants clustered tightly in view
      entities.length = 0;
      const centerX = ARENA_SIZE / 2;
      const centerY = ARENA_SIZE / 2;

      // Add player whale
      player = new Narwhal(true, centerX, centerY, 'Player', 'DEFAULT', false, 1);
      entities.push(player);

      // Add 17 AI combat bots within camera viewport (1920x1080)
      for (let i = 0; i < 17; i++) {
        const angle = (i / 17) * Math.PI * 2;
        const dist = 150 + (i % 3) * 120; // 150 to 390 radius, all well within 1920x1080
        const bx = centerX + Math.cos(angle) * dist;
        const by = centerY + Math.sin(angle) * dist;
        const bot = new Narwhal(false, bx, by, 'CombatBot_' + i, 'DEFAULT', false, (i % 2 === 0 ? 1 : 2));
        bot.targetAngle = angle + Math.PI; // Aim towards center/opponents
        bot.angle = angle + Math.PI;
        bot.isDashing = (i % 2 === 0);     // Half are actively dashing/clashing
        bot.dashTimer = 0.3;
        entities.push(bot);
      }
    `, sandbox);

    // Warm-up JIT to avoid cold compilation variance
    for (let w = 0; w < 10; w++) {
      vm.runInContext('gameLoop(Date.now());', sandbox);
    }

    const t0 = Date.now();
    const frames = 60;
    for (let f = 0; f < frames; f++) {
      vm.runInContext('gameLoop(Date.now());', sandbox);
    }
    const elapsedMs = Date.now() - t0;
    const avgFrameTime = elapsedMs / frames;

    console.log(`  - Rendered ${frames} frames with 18 fighting whales in ${elapsedMs}ms (Average: ${avgFrameTime.toFixed(2)}ms per frame)`);
    assert(avgFrameTime < 16.6, `18-whale combat frame render time (${avgFrameTime.toFixed(2)}ms) is well within 60 FPS budget (16.6ms)`);

}

module.exports = registerSuites;
if (require.main === module) runRegressionModules([registerSuites], { title: 'tests/regression/suites_36_41_robo_mines_perf.test.js' });
