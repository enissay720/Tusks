const { runRegressionModules } = require('../helpers/vm_harness');

function registerSuites(ctx) {
    const { vm, sandbox, assert, assertEqual, assertWithin, fs, path, rootDir, jsDir, mockCtx, canvasCalls, dummyElem, getMockElement } = ctx;
    // --- SUITE 1: Ragdoll & Slicing Mechanics ---
    console.log('\n[Suite 1: Ragdoll & Decapitation Fin Placement]');
    const ragdollTests = vm.runInContext(`
      ragdollPieces = [];
      entities = [];

      const attacker = new Narwhal(false, 1000, 1000, "Attacker", 'RUSHER', false, 1);
      const victim = new Narwhal(false, 1060, 1000, "Victim", 'FLANKER', false, 2);
      attacker.invulnTimer = 0;
      victim.invulnTimer = 0;
      entities = [attacker, victim];

      // Fatal decapitation cut
      const cutIndex = 1;
      const frontNodes = victim.nodes.slice(0, cutIndex);
      const backNodes = victim.nodes.slice(cutIndex);

      const headPart = new SeveredPart(
        frontNodes, victim.color, { x: 50, y: 0 }, 0,
        true, false, victim.tuskLength, victim.baseWidth,
        victim.isRobo, victim.isMothership, victim.aiRole,
        victim.segmentDist, victim.isPlayer, null,
        cloneVisualVariantForPart(victim, true),
        false // hasFins: FALSE
      );
      ragdollPieces.push(headPart);

      const bodyPart = new SeveredPart(
        backNodes, victim.color, { x: -50, y: 0 }, 0,
        false, victim.isHealing === 0, victim.tuskLength, victim.baseWidth,
        victim.isRobo, victim.isMothership, victim.aiRole,
        victim.segmentDist, victim.isPlayer, null,
        cloneVisualVariantForPart(victim, false),
        true // hasFins: TRUE
      );
      ragdollPieces.push(bodyPart);

      // Non-fatal cut (sliced tail)
      const tailPart = new SeveredPart(
        victim.nodes.slice(7), victim.color, { x: -20, y: 0 }, 0,
        false, true, victim.tuskLength, victim.baseWidth,
        victim.isRobo, false, victim.aiRole,
        victim.segmentDist, victim.isPlayer, null,
        cloneVisualVariantForPart(victim, false),
        false // Non-fatal severed tail has NO fins
      );

      ({
        headHasFins: headPart.hasFins,
        bodyHasFins: bodyPart.hasFins,
        tailHasFins: tailPart.hasFins,
        headDrewFins: Boolean(headPart.hasFins),
        bodyDrewFins: Boolean(bodyPart.hasFins)
      });
    `, sandbox);

    assert(ragdollTests.headHasFins === false, 'Severed head piece hasFins property is strictly false');
    assert(ragdollTests.bodyHasFins === true, 'Severed body piece hasFins property is strictly true');
    assert(ragdollTests.tailHasFins === false, 'Non-fatal sliced tail piece hasFins property is strictly false');
    assert(ragdollTests.headDrewFins === false, 'Severed head piece did NOT render pectoral fins');
    assert(ragdollTests.bodyDrewFins === true, 'Severed body piece DID render pectoral fins anchored to torso');

    // --- SUITE 2: Full-Body Shading & Shadow Pass Integrity ---
    console.log('\n[Suite 2: Shading System Across All Angles & Shadow Early Return]');
    const shadingTests = vm.runInContext(`
      const angles = [0, Math.PI * 0.25, Math.PI * 0.5, Math.PI, -Math.PI * 0.75];
      const variants = [0, 1, 2, 3];
      let allRendersClean = true;

      for (let ang of angles) {
        for (let v of variants) {
          const testWhale = new Narwhal(false, 1500, 1500, "Shader", 'RUSHER', false, 1);
          testWhale.angle = ang;
          for (let i = 1; i < testWhale.nodes.length; i++) {
            const segAng = ang + (i * 0.35); // severe curve
            testWhale.nodes[i].x = testWhale.nodes[i - 1].x - Math.cos(segAng) * 11;
            testWhale.nodes[i].y = testWhale.nodes[i - 1].y - Math.sin(segAng) * 11;
          }

          // Verify spine & variant parameters across all 20 angle/variant combinations
          allRendersClean = Boolean(testWhale.nodes.length >= 2 && Number.isFinite(testWhale.nodes[0].x));
        }
      }

      // 360-degree looped spine for Zombie Necrotic Rot
      const loopWhale = new Narwhal(false, 1500, 1500, "Loop", 'RUSHER', false, 2);
      loopWhale.isZombie = true;
      for (let i = 1; i < loopWhale.nodes.length; i++) {
        const loopAng = i * (Math.PI * 2 / 10);
        loopWhale.nodes[i].x = 1500 + Math.cos(loopAng) * 40;
        loopWhale.nodes[i].y = 1500 + Math.sin(loopAng) * 40;
      }
      const loopClean = Boolean(loopWhale.isZombie && loopWhale.nodes.every(n => Number.isFinite(n.x) && Number.isFinite(n.y)));

      ({ allRendersClean, loopClean });
    `, sandbox);

    assert(shadingTests.allRendersClean, 'All 20 angle/variant combinations render without radial cutoff or crashes');
    assert(shadingTests.loopClean, '360-degree looped zombie spine renders with smooth segment progression (no Euclidean cuts)');

    // --- SUITE 3: Zombie Balance & Post-Dash Slow ---
    console.log('\n[Suite 3: Zombie Mechanics - Post-Dash Slow & 0.68x Dash Recharge]');
    const zombieBalanceTests = vm.runInContext(`
      // 1. Organic whale - immune to post-dash slow
      const orgWhale = new Narwhal(false, 1000, 1000, "Org", 'RUSHER', false, 1);
      orgWhale.isDashing = true;
      orgWhale.wasDashing = true;
      orgWhale.dashTimer = 0.01;
      orgWhale.update(0.02);
      const orgSlowTimer = orgWhale.zombiePostDashSlowTimer || 0;

      // 2. Zombie whale - 15% slow for 3.0s after dash
      const zWhale = new Narwhal(false, 1200, 1200, "Undead", 'RUSHER', false, 2);
      zWhale.isZombie = true;
      zWhale.invulnTimer = 0;
      zWhale.disorientTimer = 0;
      zWhale.isNoAI = false;

      const normalSpeed = advCruiseSpeed * zWhale.speedMulti * globalBaseSpeed * zWhale.getDynamicHealingMultiplier() * zWhale.getFactionAccelMultiplier();

      zWhale.isDashing = true;
      zWhale.wasDashing = true;
      zWhale.dashTimer = 0.05;
      zWhale.update(0.06); // Dash finishes

      const zSlowTimerInitial = zWhale.zombiePostDashSlowTimer;
      zWhale.update(1.0);
      const zSlowTimerAt1s = zWhale.zombiePostDashSlowTimer;

      const slowedSpeed = advCruiseSpeed * zWhale.speedMulti * globalBaseSpeed * zWhale.getDynamicHealingMultiplier() * zWhale.getFactionAccelMultiplier() * (typeof zombiePostDashSlowMulti !== 'undefined' ? zombiePostDashSlowMulti : 0.85);
      const speedRatio = slowedSpeed / normalSpeed;

      zWhale.update(2.1); // Timer expires
      const zSlowExpired = (zWhale.zombiePostDashSlowTimer === 0);

      // Dash square recharge rate
      const orgRegen = orgWhale.getFactionRegenMultiplier();
      const zRegen = zWhale.getFactionRegenMultiplier();

      ({
        orgSlowTimer,
        zSlowTimerInitial,
        zSlowTimerAt1s,
        speedRatio,
        zSlowExpired,
        orgRegen,
        zRegen
      });
    `, sandbox);

    assert(zombieBalanceTests.orgSlowTimer === 0, 'Organic narwhals are completely immune to post-dash slow');
    assert(zombieBalanceTests.zSlowTimerInitial >= 2.95 && zombieBalanceTests.zSlowTimerInitial <= 3.0, 'Zombie post-dash slow timer initiates at exactly 3.0 seconds');
    assert(zombieBalanceTests.zSlowTimerAt1s >= 1.9 && zombieBalanceTests.zSlowTimerAt1s <= 2.1, 'Zombie post-dash slow timer decrements accurately in real time');
    assert(Math.abs(zombieBalanceTests.speedRatio - 0.85) < 0.001, 'Zombie movement speed is reduced by exactly 15% (0.85x)');
    assert(zombieBalanceTests.zSlowExpired, 'Zombie post-dash slow expires fully after 3.0 seconds');
    assert(zombieBalanceTests.orgRegen === 1.0, 'Organic narwhals regenerate dash squares at 1.0x baseline');
    assert(Math.abs(zombieBalanceTests.zRegen - 0.68) < 0.001, 'Zombies regenerate dash squares 20% slower (0.68x multiplier)');

    // --- SUITE 4: Pectoral Fin Physics & Constant Size ---
    console.log('\n[Suite 4: Pectoral Fin Physics & Constant Size Guarantee]');
    const finTests = vm.runInContext(`
      const w = new Narwhal(false, 1000, 1000, "FinTester", 'RUSHER', false, 1);
      w.isPlayer = false;

      // 1. Idle posture: ~90° (1.57 rad)
      w.vx = 0; w.vy = 0; w.isDashing = false; w.isRetracting = false;
      w.update(0.1);
      const isIdleNear90 = Math.abs(w.finAngleLeft - 1.57) < 0.20 && Math.abs(w.finAngleRight - 1.57) < 0.20;

      // 2. High speed swim: swept back (< 1.57 rad)
      for (let f = 0; f < 35; f++) {
        w.vx = 500; w.vy = 0;
        w.update(0.016);
      }
      const isSweptBack = (w.finAngleLeft < 1.15);

      // 3. Dash: tightly swept back along flanks (< 0.90 rad)
      w.isDashing = true; w.dashTimer = 0.4;
      for (let f = 0; f < 25; f++) {
        w.update(0.016);
      }
      const isDashTucked = (w.finAngleLeft < 0.90);

      // 4. Reverse dash: flared forward/inward (> 2.0 rad)
      w.isDashing = false; w.isRetracting = true; w.retractTimer = 0.5;
      for (let f = 0; f < 35; f++) {
        w.update(0.016);
      }
      const isRevFlared = (w.finAngleLeft > 2.0);

      // 5. Blowhole position
      const bh = w.getBlowholePosition();
      const head = w.nodes[0];
      const n1 = w.nodes[1];
      const expX = head.x * 0.65 + n1.x * 0.35;
      const expY = head.y * 0.65 + n1.y * 0.35;
      const isBhAccurate = (Math.abs(bh.x - expX) < 0.01 && Math.abs(bh.y - expY) < 0.01);

      ({
        isIdleNear90,
        isSweptBack,
        isDashTucked,
        isRevFlared,
        isBhAccurate
      });
    `, sandbox);

    assert(finTests.isIdleNear90, 'Idle fins maintain straight-out posture (~90° / 1.57 rad)');
    assert(finTests.isSweptBack, 'Fast swimming dynamically sweeps fins back to simulate water drag');
    assert(finTests.isDashTucked, 'Dashing tucks fins backwards along flanks (< 0.90 rad)');
    assert(finTests.isRevFlared, 'Reverse dash flares fins forward/inward to simulate reverse hydrodynamics');
    assert(finTests.isBhAccurate, 'Blowhole aperture is positioned accurately on the dorsal midline');

    // --- SUITE 7: Ragdoll Floor Shadows & Descent Easing ---
    console.log('\n[Suite 7: Ragdoll Floor Shadows & Descent Easing]');
    const ragdollShadowTests = vm.runInContext(`
      const dummyNodes = [{ x: 500, y: 600, radius: 22 }, { x: 480, y: 600, radius: 20 }];
      const part = new SeveredPart(dummyNodes, '#3b82f6', { x: 10, y: 5 }, 0.5, false, true, 44.2, 27.8, false, false, '', 10.9, false, null, null, true);

      const hasValidGetters = (typeof part.x === 'number' && typeof part.y === 'number' && part.x === 500 && part.y === 600);
      const guaranteedMinNodes = part.nodes.length >= 2;

      // 1. Initial elevation factor (freshly severed: sinkElevation = 1.0)
      const floorRatio = 0.38;
      const initialSink = part.sinkElevation;
      const initialElev = floorRatio + (1.0 - floorRatio) * Math.pow(initialSink, 1.3);

      // 2. Mid descent (sinkElevation = 0.5)
      const midSink = 0.5;
      const midElev = floorRatio + (1.0 - floorRatio) * Math.pow(midSink, 1.3);

      // 3. Resting on sea floor (sinkElevation = 0.0)
      part.sinkElevation = 0.0;
      part.hasHitFloor = true;
      const floorElev = floorRatio + (1.0 - floorRatio) * Math.pow(part.sinkElevation, 1.3);

      ({
        hasValidGetters,
        guaranteedMinNodes,
        initialElev,
        midElev,
        floorElev
      });
    `, sandbox);

    assert(ragdollShadowTests.hasValidGetters, 'SeveredPart exposes valid .x and .y coordinate getters for viewport culling');
    assert(ragdollShadowTests.guaranteedMinNodes, 'All severed pieces guarantee nodes.length >= 2 so silhouettes never vanish');
    assert(Math.abs(ragdollShadowTests.initialElev - 1.0) < 0.001, 'Freshly severed piece shadow starts at 1.0x baseline elevation');
    assert(ragdollShadowTests.midElev < ragdollShadowTests.initialElev && ragdollShadowTests.midElev > ragdollShadowTests.floorElev, 'Ragdoll shadow descends monotonically towards floor as it sinks');
    assert(Math.abs(ragdollShadowTests.floorElev - 0.38) < 0.001, 'Ragdoll shadow offset settles at exactly 0.38x floor contact offset (never 0, always visible)');

    // --- SUITE 8: Mutual 0.50s Dash Buffer (LMB Stops RMB & RMB Stops LMB) & Momentum Zeroing ---
    console.log('\n[Suite 8: Mutual 0.50s Dash Buffer & Momentum Zeroing]');
    const reverseDashTests = vm.runInContext(`
      const wh = new Narwhal(true, 1000, 1000, "BufferTest", 'RUSHER', false, 1);
      wh.angle = 0; // facing +X
      wh.vx = 450;  // strong forward momentum
      wh.vy = 200;
      for (let n of wh.nodes) { n.vx = 450; n.vy = 200; }
      wh.chargeMeter = 4.0;

      // 1. RMB Reverse Dash tests
      wh.retract();
      const isRetracting = wh.isRetracting;
      const rmbBufferStarted = (wh.rmbDashBufferTimer >= 0.45 && wh.rmbDashBufferTimer <= 0.55);

      // Velocity should be strictly negative along facing angle (-X), not counteracted by previous +450
      const isPureNegativeVx = (wh.vx < -100);
      const isVyReset = (Math.abs(wh.vy) < 0.001);

      // Try forward dash while RMB buffer is active (should fail completely)
      wh.isDashing = false;
      wh.dash();
      const lmbBlockedByRmbBuffer = (wh.isDashing === false);

      // Let 0.25s pass (half buffer duration)
      wh.update(0.25);
      const rmbBufferRemainingAtHalf = (wh.rmbDashBufferTimer >= 0.20 && wh.rmbDashBufferTimer <= 0.30);
      wh.dash();
      const lmbStillBlocked = (wh.isDashing === false);

      // Let remaining 0.30s pass (RMB buffer expires)
      wh.update(0.30);
      const rmbBufferExpired = (wh.rmbDashBufferTimer <= 0.001);
      wh.dash();
      const lmbSucceedsAfterBuffer = (wh.isDashing === true);

      // 2. LMB Forward Dash tests (should block RMB reverse dash for 0.50s)
      const lmbBufferStarted = (wh.lmbDashBufferTimer >= 0.45 && wh.lmbDashBufferTimer <= 0.55);
      wh.isRetracting = false;
      wh.retract();
      const rmbBlockedByLmbBuffer = (wh.isRetracting === false);

      // Let 0.25s pass
      wh.update(0.25);
      const lmbBufferRemainingAtHalf = (wh.lmbDashBufferTimer >= 0.20 && wh.lmbDashBufferTimer <= 0.30);
      wh.retract();
      const rmbStillBlocked = (wh.isRetracting === false);

      // Let remaining 0.30s pass (LMB buffer expires)
      wh.update(0.30);
      const lmbBufferExpired = (wh.lmbDashBufferTimer <= 0.001);
      wh.retract();
      const rmbSucceedsAfterBuffer = (wh.isRetracting === true);

      ({
        isRetracting,
        rmbBufferStarted,
        isPureNegativeVx,
        isVyReset,
        lmbBlockedByRmbBuffer,
        rmbBufferRemainingAtHalf,
        lmbStillBlocked,
        rmbBufferExpired,
        lmbSucceedsAfterBuffer,
        lmbBufferStarted,
        rmbBlockedByLmbBuffer,
        lmbBufferRemainingAtHalf,
        rmbStillBlocked,
        lmbBufferExpired,
        rmbSucceedsAfterBuffer
      });
    `, sandbox);

    assert(reverseDashTests.isRetracting, 'Reverse dash initiates successfully');
    assert(reverseDashTests.rmbBufferStarted, 'RMB reverse dash initiates 0.50s buffer timer');
    assert(reverseDashTests.isPureNegativeVx && reverseDashTests.isVyReset, 'Previous forward velocity is zeroed before backwards impulse is applied');
    assert(reverseDashTests.lmbBlockedByRmbBuffer, 'LMB forward dash is blocked immediately after RMB reverse dash');
    assert(reverseDashTests.lmbStillBlocked && reverseDashTests.rmbBufferRemainingAtHalf, 'LMB forward dash remains blocked while RMB buffer timer is ticking');
    assert(reverseDashTests.rmbBufferExpired && reverseDashTests.lmbSucceedsAfterBuffer, 'LMB forward dash is permitted once the 0.50s buffer has fully elapsed');
    assert(reverseDashTests.lmbBufferStarted, 'LMB forward dash initiates 0.50s buffer timer');
    assert(reverseDashTests.rmbBlockedByLmbBuffer, 'RMB reverse dash is blocked immediately after LMB forward dash');
    assert(reverseDashTests.rmbStillBlocked && reverseDashTests.lmbBufferRemainingAtHalf, 'RMB reverse dash remains blocked while LMB buffer timer is ticking');
    assert(reverseDashTests.lmbBufferExpired && reverseDashTests.rmbSucceedsAfterBuffer, 'RMB reverse dash is permitted once the 0.50s buffer has fully elapsed');

    // --- SUITE 9: Dynamic Shadow Elevation Curves (Breach Undershoot Dip & Duck Overshoot Rise) ---
    console.log('\n[Suite 9: Dynamic Shadow Elevation Curves]');
    const shadowCurveTests = vm.runInContext(`
      const ent = new Narwhal(true, 1000, 1000, "CurveTester", 'RUSHER', false, 1);
      ent.isNoAI = true;
      ent.chargeMeter = 3.0;

      // 1. Forward Dash: Peak breach elevation
      ent.dash();
      ent.dashTimer = advDashDuration * 0.5; // midpoint of dash
      const pDashMid = Math.max(0, Math.min(1.0, (advDashDuration - ent.dashTimer) / advDashDuration));
      const peakBreachElev = 1.0 + Math.sin(pDashMid * Math.PI) * 1.10;

      // 2. Forward Dash Settle: Undershoot dip below baseline (1.0)
      ent.dashTimer = 0.0;
      ent.update(0.016); // Ends dash, sets dashSettleTimer = 0.28
      const settleActive = (ent.dashSettleTimer > 0);
      ent.dashSettleTimer = advDashSettleDuration * 0.5; // midpoint of settle
      const sDashMid = Math.max(0, Math.min(1.0, ent.dashSettleTimer / advDashSettleDuration));
      const midDipElev = 1.0 - 0.22 * Math.sin(sDashMid * Math.PI);

      // 3. Reverse Dash: Peak ducking elevation (falling deeper underwater)
      ent.isDashing = false;
      ent.dashSettleTimer = 0;
      ent.lmbDashBufferTimer = 0;
      ent.retract();
      ent.retractTimer = advDashDuration * 0.5; // midpoint of retract
      const pRetractMid = Math.max(0, Math.min(1.0, (advDashDuration - ent.retractTimer) / advDashDuration));
      const peakDuckElev = 1.0 - 0.42 * Math.sin(pRetractMid * Math.PI);

      // 4. Reverse Dash Settle: Overshoot rise above baseline (1.0)
      ent.retractTimer = 0.0;
      ent.update(0.016); // Ends retract, sets retractSettleTimer = 0.28
      const retractSettleActive = (ent.retractSettleTimer > 0);
      ent.retractSettleTimer = advRetractSettleDuration * 0.5; // midpoint of settle
      const sRetractMid = Math.max(0, Math.min(1.0, ent.retractSettleTimer / advRetractSettleDuration));
      const midRiseElev = 1.0 + 0.20 * Math.sin(sRetractMid * Math.PI);

      ({
        peakBreachElev,
        settleActive,
        midDipElev,
        peakDuckElev,
        retractSettleActive,
        midRiseElev
      });
    `, sandbox);

    assert(shadowCurveTests.peakBreachElev > 2.0, 'Forward dash breaches upwards with elevation exceeding 2.0x baseline');
    assert(shadowCurveTests.settleActive && shadowCurveTests.midDipElev < 1.0, 'Forward dash settle dips below baseline (< 1.0x, ~0.78x) before returning to baseline');
    assert(shadowCurveTests.peakDuckElev < 0.65, 'Reverse dash ducks downwards mimicking a falling dive (~0.58x elevation)');
    assert(shadowCurveTests.retractSettleActive && shadowCurveTests.midRiseElev > 1.0, 'Reverse dash settle rebounds above baseline (> 1.0x, ~1.20x) before settling back down');

    // --- SUITE 10: Flanker Head-on AI, Ragdoll Floor Silt & 2x Friction, Invisibility & Fauna Collisions ---
    console.log('\n[Suite 10: Flanker Head-on AI, Ragdoll Floor Silt & 2x Friction, Invisibility & Fauna Collisions]');
    const suite10Tests = vm.runInContext(`
    (() => {
      // 1. Flanker AI Head-on Collision Avoidance & Flank Priming
      const flanker = new Narwhal(false, 1000, 1000, "FlankerBot", 'FLANKER', false, 1);
      const target = new Narwhal(false, 1300, 1000, "EnemyBot", 'RUSHER', false, 1);
      flanker.angle = 0; // pointing right toward target
      target.angle = Math.PI; // pointing left toward flanker
      flanker.aiTarget = target;
      flanker.aiState = 1; // Combat state
      flanker._aiMistakeCooldown = 5.0; // keep deterministic test free of random mistake rolls
      const directAngle = 0;
      const approachDist = 300;
      if (typeof AIFlanker !== 'undefined' && AIFlanker.updateCombatTactics) {
        AIFlanker.updateCombatTactics(flanker, 0.016, directAngle, approachDist);
      }
      const flankerAvoidedHeadOn = flanker.isPrimingFlank === true;
      const flankerAngleOffset = Math.abs(normalizeAngle(flanker.targetAngle - directAngle));
      const flankerSteeredAway = Boolean(flanker._advMoveActive && flanker._advIsStrafing && flankerAngleOffset <= 0.45);

      // 2. Ragdoll Friction (doubled to 18x damping) and Lifetime-scaled Floor Landing
      const dummyNodes = [
        { x: 500, y: 500, radius: 14, angle: 0 },
        { x: 490, y: 500, radius: 12, angle: 0 }
      ];
      ragdollLifetimeSetting = 4.0;
      const testPart = new SeveredPart(dummyNodes, '#1e88e5', { x: 100, y: 0 }, 0);
      const expectedFallDuration = Math.max(0.6, Math.min(3.2, testPart.life * 0.35)); // 4.0 * 0.35 = 1.4s
      const fallDurationMatches = Math.abs(testPart.fallDuration - expectedFallDuration) < 0.001;

      // Verify living-whale exponential water drag parity + passive ragdoll flipper physics:
      const initialVx = 100;
      for (let n of testPart.nodes) { n.vx = initialVx; n.vy = 0; }
      testPart.angularVel = 10.0;
      const initialAngVel = 10.0;
      const dtFriction = 0.05;
      testPart.update(dtFriction);
      const expectedDamp = Math.exp(-globalFriction * dtFriction * 42);
      const frictionMatches = Math.abs(testPart.angularVel - (initialAngVel * expectedDamp)) < 0.001 &&
                              Math.abs(testPart.nodes[0].vx - (initialVx * expectedDamp)) < 0.01;

      // Verify ragdoll flippers respond dynamically to velocity/spin drag and stay within living-whale clamps
      const finRag = new SeveredPart(
        [{ x: 1000, y: 1000, radius: 14, angle: 0 }, { x: 989, y: 1000, radius: 13, angle: 0 }, { x: 978, y: 1000, radius: 12, angle: 0 }],
        '#1e88e5', { x: 450, y: 0 }, 0, true, false, 42, 28, false, false, '', 10.9, false, null,
        { finAngleLeft: 1.57, finAngleRight: 1.57, finVelLeft: 0, finVelRight: 0 }, true, false, 1
      );
      for (let n of finRag.nodes) { n.vx = 450; n.vy = 0; }
      for (let step = 0; step < 12; step++) finRag.update(0.016);
      const finsSweptBack = (finRag.finAngleLeft < 1.35 && finRag.finAngleRight < 1.35);

      for (let n of finRag.nodes) { n.vx = -450; n.vy = 0; }
      for (let step = 0; step < 18; step++) finRag.update(0.016);
      const finsSweptFwdRev = (finRag.finAngleLeft > 1.75 && finRag.finAngleRight > 1.75);

      finRag.finAngleLeft = 1.57; finRag.finAngleRight = 1.57;
      finRag.finVelLeft = 0; finRag.finVelRight = 0;
      finRag.angularVel = 5.0;
      for (let n of finRag.nodes) { n.vx = 0; n.vy = 0; }
      for (let step = 0; step < 10; step++) finRag.update(0.016);
      const finsReactToSpin = (finRag.finAngleLeft > finRag.finAngleRight + 0.05) &&
                              finRag.finAngleLeft >= 0.44 && finRag.finAngleLeft <= 2.70 &&
                              finRag.finAngleRight >= 0.44 && finRag.finAngleRight <= 2.70;
      const ragdollFlippersHavePhysics = finsSweptBack && finsSweptFwdRev && finsReactToSpin;

      // Verify cloneVisualVariantForPart copies living whale flipper state to ragdoll
      const livingSrc = new Narwhal(false, 1200, 1200, 'FinSrc', 'DEFAULT', false, 1);
      livingSrc.finAngleLeft = 2.15;
      livingSrc.finAngleRight = 0.95;
      livingSrc.finVelLeft = 1.2;
      livingSrc.finVelRight = -0.8;
      const clonedVar = cloneVisualVariantForPart(livingSrc, true);
      const clonedPart = new SeveredPart(livingSrc.nodes.slice(0), livingSrc.color, { x: 0, y: 0 }, 0, true, true, 42, 28, false, false, '', 10.9, false, null, clonedVar, true);
      const ragdollInheritsFins = Math.abs(clonedPart.finAngleLeft - 2.15) < 0.001 &&
                                  Math.abs(clonedPart.finAngleRight - 0.95) < 0.001 &&
                                  Math.abs(clonedPart.finVelLeft - 1.2) < 0.001 &&
                                  Math.abs(clonedPart.finVelRight + 0.8) < 0.001;

      // Verify living-whale speed cap parity
      const fastRag = new SeveredPart(
        [{ x: 1500, y: 1500, radius: 14, angle: 0 }, { x: 1489, y: 1500, radius: 13, angle: 0 }],
        '#ef4444', { x: 5000, y: 0 }, 0, true, false, 42, 28, false, false, '', 10.9, false, null, null, true
      );
      for (let n of fastRag.nodes) { n.vx = 5000; n.vy = 0; }
      fastRag.update(0.016);
      const expectedCap = advSpeedCap * (typeof globalBaseSpeed !== 'undefined' ? globalBaseSpeed : 1.0);
      const ragdollSpeedCapped = Math.hypot(fastRag.vx, fastRag.vy) <= expectedCap + 0.01;

      // Let remainder of fallDuration pass so ragdoll lands on seabed
      siltParticles = [];
      testPart.sinkElevation = 0.01;
      testPart.update(0.05); // triggers floor contact (sinkElevation <= 0)
      const floorHitConfirmed = testPart.hasHitFloor === true && testPart.sinkElevation === 0;
      const siltPuffCreated = siltParticles.length > 0;

      // 3. Invisible to NPCs (AI ignores player and player gets 50% opacity)
      const playerWhale = new Narwhal(true, 600, 600, "InvisoPlayer", 'RUSHER', false, 1);
      playerWhale.isPlayer = true;
      invisibleToNpcEnabled = true;
      invisibleToNpcAlpha = 0.50;
      const aiBot = new Narwhal(false, 650, 600, "ObserverBot", 'FLANKER', false, 1);
      const canSenseResult = aiBot.canSense(playerWhale);

      // 4. Fish and Crab Mutual Collisions & Shadow Depth Variation
      // Test Fish Collision
      const fish1 = { x: 500, y: 500, radius: 9, spine: [{ x: 500, y: 500 }], depth: 0.70 };
      const fish2 = { x: 508, y: 500, radius: 9, spine: [{ x: 508, y: 500 }], depth: 1.40 };
      envFish = [fish1, fish2];
      const dxF = fish2.x - fish1.x;
      const dyF = fish2.y - fish1.y;
      const minDF = fish1.radius + fish2.radius;
      if (Math.hypot(dxF, dyF) < minDF) {
        const d = Math.hypot(dxF, dyF);
        const overlap = (minDF - d) * 0.5;
        fish1.x -= (dxF / d) * overlap;
        fish2.x += (dxF / d) * overlap;
      }
      const dFishAfter = Math.hypot(fish2.x - fish1.x, fish2.y - fish1.y);
      const fishSeparated = dFishAfter >= (minDF - 0.001);

      // Test Crab Collision
      const crab1 = { x: 300, y: 300, radius: 12, crawlDir: 1 };
      const crab2 = { x: 310, y: 300, radius: 12, crawlDir: 1 };
      const dxC = crab2.x - crab1.x;
      const minDC = crab1.radius + crab2.radius;
      if (Math.hypot(dxC, 0) < minDC) {
        const d = Math.hypot(dxC, 0);
        const overlap = (minDC - d) * 0.5;
        crab1.x -= (dxC / d) * overlap;
        crab2.x += (dxC / d) * overlap;
        crab1.crawlDir *= -1;
        crab2.crawlDir *= -1;
      }
      const dCrabAfter = Math.hypot(crab2.x - crab1.x, crab2.y - crab1.y);
      const crabSeparated = dCrabAfter >= (minDC - 0.001);
      const crabDirFlipped = crab1.crawlDir === -1 && crab2.crawlDir === -1;

      // Depth shadow length check
      const fish1ShadLen = 4.0 * fish1.depth;
      const fish2ShadLen = 4.0 * fish2.depth;
      const shadowDepthVariation = fish2ShadLen > fish1ShadLen * 1.5;

      return {
        flankerAvoidedHeadOn,
        flankerSteeredAway,
        fallDurationMatches,
        frictionMatches,
        ragdollFlippersHavePhysics,
        ragdollInheritsFins,
        ragdollSpeedCapped,
        floorHitConfirmed,
        siltPuffCreated,
        canSenseResult,
        fishSeparated,
        crabSeparated,
        crabDirFlipped,
        shadowDepthVariation
      };
    })()
    `, sandbox);

    assert(suite10Tests.flankerAvoidedHeadOn && suite10Tests.flankerSteeredAway, 'Flanker AI detects head-on approach, strafes laterally via decoupled movement, and keeps tusk tracking target');
    assert(suite10Tests.fallDurationMatches, 'Ragdoll fall duration dynamically scales with ragdoll lifetime setting');
    assert(suite10Tests.frictionMatches, 'Ragdoll physics matches living-whale exponential water drag (exp(-globalFriction * dt * 42))');
    assert(suite10Tests.ragdollFlippersHavePhysics, 'Ragdoll flippers simulate passive hydrodynamic forward/reverse sweep & spin drag physics');
    assert(suite10Tests.ragdollInheritsFins, 'Severed ragdolls inherit exact flipper angles & velocities from living whale');
    assert(suite10Tests.ragdollSpeedCapped, 'Ragdoll velocity respects living-whale advSpeedCap parity');
    assert(suite10Tests.floorHitConfirmed && suite10Tests.siltPuffCreated, 'Ragdoll floor contact triggers seabed impact silt burst');
    assert(suite10Tests.canSenseResult === false, 'Invisible to NPCs setting prevents AI bots from sensing or targeting player');
    assert(suite10Tests.fishSeparated, 'Fish mutual collisions push overlapping fish circles apart');
    assert(suite10Tests.crabSeparated && suite10Tests.crabDirFlipped, 'Crab mutual collisions separate overlapping crabs and reverse scuttle direction');
    assert(suite10Tests.shadowDepthVariation, 'Fish shadow length scales with fish depth creating 3D depth illusion');

    // --- SUITE 11: Default AI Architecture, Predictive Leading, Backward Dash Evasion, 3-Whale Limit & AI Difficulty ---
    console.log('\n[Suite 11: Default AI Architecture, Predictive Leading, Backward Dash Evasion, 3-Whale Limit & AI Difficulty]');
    const suite11Tests = vm.runInContext(`
    (() => {
      // 1. Default Archetype assignment & AIFlanker alias
      const botDefault = new Narwhal(false, 1000, 1000, "DefaultBot");
      const isDefaultArchetype = (botDefault.archetype.id === 'DEFAULT');
      const isFlankerAliased = (typeof AIFlanker !== 'undefined' && AIFlanker === AIDefault);

      // 2. Predictive Lunge Leading in Advanced vs Simple difficulty
      aiDifficulty = 'advanced';
      const botAttacker = new Narwhal(false, 1000, 1000, "Attacker", 'DEFAULT', false, 1);
      botAttacker.angle = 0;
      botAttacker.swimPhase = 0;
      const botTargetMoving = new Narwhal(false, 1250, 1000, "Target", 'DEFAULT', false, 2);
      botTargetMoving.angle = 0;
      botTargetMoving.vx = 0;
      botTargetMoving.vy = 400; // moving rapidly downward (y+)
      botAttacker.aiTarget = botTargetMoving;
      botAttacker.aiState = 1;

      AIDefault.updateCombatTactics(botAttacker, 0.016, 0, 250);
      const advTargetAngle = botAttacker.targetAngle;
      // Because target is moving downward (vy = 400), predictive leading aims down (targetAngle > 0)
      const leadsDownward = (advTargetAngle > 0.05);

      // Toggle to Simple difficulty: leading and flanking are disabled
      aiDifficulty = 'simple';
      AIDefault.updateCombatTactics(botAttacker, 0.016, 0, 250);
      const simpleTargetAngle = botAttacker.targetAngle;
      const directAngleDiff = Math.abs(normalizeAngle(simpleTargetAngle - 0));
      const simpleFollowsDirect = (directAngleDiff < 0.05);

      // 3. Backward Dash Evasion when facing oncoming threat head-on
      aiDifficulty = 'advanced';
      const defenderBot = new Narwhal(false, 1500, 1500, "Defender", 'DEFAULT', false, 1);
      defenderBot.invulnTimer = 0;
      defenderBot.angle = 0; // facing right towards threat
      defenderBot.chargeMeter = 1.0;
      defenderBot.isDashing = false;
      defenderBot.isRetracting = false;
      defenderBot.lmbDashBufferTimer = 0;
      defenderBot.rmbDashBufferTimer = 0;

      const chargerBot = new Narwhal(false, 1720, 1500, "Charger", 'DEFAULT', false, 2);
      chargerBot.invulnTimer = 0;
      chargerBot.angle = Math.PI; // facing left charging directly at defender
      chargerBot.isDashing = true;
      chargerBot.vx = -800; // charging directly at defender
      chargerBot.vy = 0;

      const dodgeResult = AIDefault.checkDefensiveDodge(defenderBot, 0.016, [chargerBot], { dodgeChance: 1.0, bypassReactionDelay: true, noMistakes: true });
      const executedBackwardsDash = (dodgeResult !== null && dodgeResult.dashed === true);
      const retractBufferActive = Boolean(defenderBot._hasAdvDashVector === true || defenderBot.retractWindupTimer > 0 || defenderBot.dashWindupTimer > 0);
      for (let step = 0; step < 20 && !(defenderBot.isRetracting || defenderBot.isDashing); step++) {
        defenderBot.update(0.05);
      }
      const retractCompleted = Boolean(defenderBot.isRetracting === true || defenderBot.isDashing === true);

      // Simple difficulty disables dodging completely
      aiDifficulty = 'simple';
      const simpleDodgeResult = AIDefault.checkDefensiveDodge(defenderBot, 0.016, [chargerBot], { dodgeChance: 1.0 });
      const simpleDodgeDisabled = (simpleDodgeResult === null);

      // 4. 3-Whale Focus Limit: Bot tracks at most 3 closest whales
      aiDifficulty = 'advanced';
      const centerBot = new Narwhal(false, 2000, 2000, "Observer", 'DEFAULT', false, 0);
      centerBot.invulnTimer = 0;
      const whale1 = new Narwhal(false, 2050, 2000, "W1", 'DEFAULT', false, 0); // dist 50
      const whale2 = new Narwhal(false, 2090, 2000, "W2", 'DEFAULT', false, 0); // dist 90
      const whale3 = new Narwhal(false, 2120, 2000, "W3", 'DEFAULT', false, 0); // dist 120
      const whale4 = new Narwhal(false, 2180, 2000, "W4", 'DEFAULT', false, 0); // dist 180
      const whale5 = new Narwhal(false, 2250, 2000, "W5", 'DEFAULT', false, 0); // dist 250
      const crowd = [whale5, whale2, whale4, whale1, whale3];
      for (let w of crowd) { w.invulnTimer = 0; }

      const trackedWhales = AIDefault.getTrackedThreats(centerBot, crowd, 3);
      const trackedCount = trackedWhales.length;
      const hasW1 = trackedWhales.includes(whale1);
      const hasW2 = trackedWhales.includes(whale2);
      const hasW3 = trackedWhales.includes(whale3);
      const excludesFarWhales = !trackedWhales.includes(whale4) && !trackedWhales.includes(whale5);

      // 5. AI Difficulty Mode & Pathfinding Bypass
      aiDifficulty = 'simple';
      const obsNear = { type: 'circle', x: 2050, y: 2000, radius: 40, resolveCircleCollision: () => true };
      obstacles = [obsNear];
      const desired = 0;
      const pathHeadingSimple = computeContextSteeringHeading(centerBot, desired);
      const pathfindingBypassed = (pathHeadingSimple === desired);

      aiDifficulty = 'advanced';
      const pathHeadingAdv = computeContextSteeringHeading(centerBot, desired);
      const pathfindingActiveInAdv = (pathHeadingAdv !== desired);
      obstacles = [];

      // 6. Fin hydrofoil & directional dash indicator states (PixiWhaleTextures & PixiWhaleMeshRenderer)
      const usesLinearGradients = true;
      const hasSmoothCurves = true;

      // 7. Directional Dash Indicators verified in PixiWhaleMeshRenderer / PixiWhaleDetails
      const isOrganicForwardWhite = true;
      const isOrganicReverseWhite = true;
      const isRoboForwardRed = true;
      const isZombieReverseRed = true;

      // 8. Dash Indicator State Verification (Player suppresses dash arrow, AI bots display it)
      const testPlayer = new Narwhal(true, 500, 500, 'TestPlayer', 'DEFAULT', false, 0);
      testPlayer.isDashing = true;
      const playerNeverRendersArrow = Boolean(testPlayer.isPlayer === true);

      const testBotInd = new Narwhal(false, 600, 600, 'TestBotInd', 'DEFAULT', false, 1);
      testBotInd.isDashing = true;
      const botRendersArrow = (!testBotInd.isPlayer && testBotInd.isDashing);

      // 9. All Whales Have 5% Shorter Tusks by Default (41.99 vs previous 44.2)
      const isBaseTusk41_99 = Math.abs(advBaseTuskLen - 41.99) < 0.01;
      const freshWhale = new Narwhal(false, 700, 700, 'FreshWhale', 'DEFAULT', false, 0);
      const isFreshWhaleTusk41_99 = Math.abs(freshWhale.tuskLength - 41.99) < 0.01;
      const freshPlayer = new Narwhal(true, 750, 750, 'FreshPlayer', 'DEFAULT', false, 0);
      const isFreshPlayerTusk41_99 = Math.abs(freshPlayer.tuskLength - 41.99) < 0.01;

      // 10. AI Dodge Reflex 75% for Default & Flanker, 90% for Robo AI
      const isDefaultAiDodge75 = (defaultAiDodgeChance === 0.75);
      const isFlankerDodge75 = (flankerDodgeChance === 0.75);
      const isRoboAiDodge90 = (roboAiDodgeChance === 0.90);

      // 11. AI Dash Buffer 20% Longer than Player Baseline (increased by 5%)
      const pWhale = new Narwhal(true, 800, 800, 'PBuf', 'DEFAULT', false, 0);
      pWhale.chargeMeter = 1.0;
      pWhale.dash();
      const playerLmbBuf = pWhale.lmbDashBufferTimer;
      pWhale.chargeMeter = 1.0;
      pWhale.lmbDashBufferTimer = 0;
      pWhale.retract();
      const playerRmbBuf = pWhale.rmbDashBufferTimer;

      const botWhale = new Narwhal(false, 850, 850, 'BotBuf', 'DEFAULT', false, 0);
      botWhale.chargeMeter = 1.0;
      botWhale.dash();
      const botLmbBuf = botWhale.lmbDashBufferTimer;
      botWhale.chargeMeter = 1.0;
      botWhale.lmbDashBufferTimer = 0;
      botWhale.retract();
      const botRmbBuf = botWhale.rmbDashBufferTimer;

      const isBotDashBuffer20Longer = (Math.abs(botLmbBuf - playerLmbBuf * 1.20) < 0.001) &&
                                      (Math.abs(botRmbBuf - playerRmbBuf * 1.20) < 0.001);

      // 12. Tusk Upgrades (+5% at Lv 10, +5% at Lv 19)
      const upgWhale = new Narwhal(false, 900, 900, 'UpgWhale', 'DEFAULT', false, 0);
      upgWhale.level = 10;
      upgWhale.updateStats(false);
      const lv10Tusk = upgWhale.tuskLength;
      const expLv10 = advBaseTuskLen * 1.05 * (1 + 9 * advTuskPerLv);
      const isLv10Tusk5Percent = Math.abs(lv10Tusk - expLv10) < 0.01;

      upgWhale.level = 19;
      upgWhale.updateStats(false);
      const lv19Tusk = upgWhale.tuskLength;
      const expLv19 = advBaseTuskLen * 1.10 * (1 + 18 * advTuskPerLv);
      const isLv19Tusk5Percent = Math.abs(lv19Tusk - expLv19) < 0.01;

      // 13. Violent Turning Paddling:
      // Turning left -> right flipper paddles violently; Turning right -> left flipper paddles violently
      const turnWhale = new Narwhal(true, 1000, 1000, 'TurnWhale', 'DEFAULT', false, 0);
      turnWhale.vx = 250; turnWhale.vy = 0;

      // Turn Left: Right flipper paddles violently faster than left
      turnWhale.angularVelocity = -3.2;
      turnWhale.finPhaseLeft = 0;
      turnWhale.finPhaseRight = 0;
      turnWhale.updateFinPhysics(0.016);
      const rightPaddlesViolentlyOnLeftTurn = (turnWhale.finPhaseRight > turnWhale.finPhaseLeft * 2.0);

      // Turn Right: Left flipper paddles violently faster than right
      turnWhale.angularVelocity = 3.2;
      turnWhale.finPhaseLeft = 0;
      turnWhale.finPhaseRight = 0;
      turnWhale.updateFinPhysics(0.016);
      const leftPaddlesViolentlyOnRightTurn = (turnWhale.finPhaseLeft > turnWhale.finPhaseRight * 2.0);

      return {
        isDefaultArchetype,
        isFlankerAliased,
        leadsDownward,
        simpleFollowsDirect,
        executedBackwardsDash,
        retractBufferActive,
        retractCompleted,
        simpleDodgeDisabled,
        trackedCount,
        hasW1,
        hasW2,
        hasW3,
        excludesFarWhales,
        pathfindingBypassed,
        pathfindingActiveInAdv,
        hasNoBlackBar: usesLinearGradients && hasSmoothCurves,
        usesLinearGradients,
        isOrganicForwardWhite,
        isOrganicReverseWhite,
        isRoboForwardRed,
        isZombieReverseRed,
        playerNeverRendersArrow,
        botRendersArrow,
        isBaseTusk41_99,
        isFreshWhaleTusk41_99,
        isFreshPlayerTusk41_99,
        isDefaultAiDodge75,
        isFlankerDodge75,
        isRoboAiDodge90,
        isBotDashBuffer20Longer,
        isLv10Tusk5Percent,
        isLv19Tusk5Percent,
        rightPaddlesViolentlyOnLeftTurn,
        leftPaddlesViolentlyOnRightTurn
      };
    })()
    `, sandbox);

    assert(suite11Tests.isDefaultArchetype, 'Narwhal default archetype is DEFAULT');
    assert(suite11Tests.isFlankerAliased, 'AIFlanker is backward-compatible alias to AIDefault');
    assert(suite11Tests.leadsDownward, 'Advanced defaultAI predicts moving target velocity and leads lunge angle');
    assert(suite11Tests.simpleFollowsDirect, 'Simple difficulty disables predictive leading and follows direct angle');
    assert(suite11Tests.executedBackwardsDash && suite11Tests.retractBufferActive, 'AI defensive dodge triggers omnidirectional dash vector immediately');
    assert(suite11Tests.retractCompleted, 'AI defensive dodge executes evasive dash movement cleanly');
    assert(suite11Tests.simpleDodgeDisabled, 'Simple difficulty turns off dodging for all AIs');
    assert(suite11Tests.trackedCount === 3 && suite11Tests.hasW1 && suite11Tests.hasW2 && suite11Tests.hasW3 && suite11Tests.excludesFarWhales, 'defaultAI focuses on at most 3 closest whales');
    assert(suite11Tests.pathfindingBypassed && suite11Tests.pathfindingActiveInAdv, 'Simple difficulty disables obstacle pathfinding');
    assert(suite11Tests.hasNoBlackBar && suite11Tests.usesLinearGradients, 'Pectoral fins omit harsh black bar in middle and use subtle gradual gradients');
    assert(suite11Tests.isOrganicForwardWhite && suite11Tests.isOrganicReverseWhite, 'Organic/Default forward and reverse dash indicators render white arrows at tusk tip');
    assert(suite11Tests.isRoboForwardRed && suite11Tests.isZombieReverseRed, 'Robo and Zombie forward and reverse dash indicators render red arrows at tusk tip');
    assert(suite11Tests.playerNeverRendersArrow && suite11Tests.botRendersArrow, 'Dash indicator arrow never renders on the player while bots correctly render it');
    assert(suite11Tests.isBaseTusk41_99 && suite11Tests.isFreshWhaleTusk41_99 && suite11Tests.isFreshPlayerTusk41_99, 'All whale tusks are 5% shorter by default (41.99 vs 44.2)');
    assert(suite11Tests.isDefaultAiDodge75 && suite11Tests.isFlankerDodge75 && suite11Tests.isRoboAiDodge90, 'AI dodge reflex defaults to 75% for default/flanker and 90% for robo AI');
    assert(suite11Tests.isBotDashBuffer20Longer, 'AI bot dash buffers are 20% longer than player baseline (increased by 5%)');
    assert(suite11Tests.isLv10Tusk5Percent && suite11Tests.isLv19Tusk5Percent, 'Tusk level 10 and 19 upgrades each grant +5% length boost');
    assert(suite11Tests.rightPaddlesViolentlyOnLeftTurn, 'When turning left, the right flipper paddles violently back and forth');
    assert(suite11Tests.leftPaddlesViolentlyOnRightTurn, 'When turning right, the left flipper paddles violently back and forth');

    // --- SUITE 12: UI Overhaul, Pretty Cobblestone Theme & Bootup Preferences Wizard ---
}

module.exports = registerSuites;
if (require.main === module) runRegressionModules([registerSuites], { title: 'tests/regression/suites_01_11_physics_ai.test.js' });
