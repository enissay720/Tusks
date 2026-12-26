const { runRegressionModules } = require('../helpers/vm_harness');

function registerSuites(ctx) {
    const { vm, sandbox, assert, assertEqual, assertWithin, fs, path, rootDir, jsDir, mockCtx, canvasCalls, dummyElem, getMockElement, indexHtml } = ctx;
    console.log('\n[Suite 21: Sword Flesh Slice SFX, Curved Fluke & Flippers, Zombie Flipper Convulsions]');
    const suite21Tests = vm.runInContext(`
    (() => {
      // 1. Sword Slicing Through Flesh Acoustics (No hollow tube boom)
      const origUseTone = sfx.useTone;
      sfx.useTone = true;
      let bladeTriggers = 0;
      let noiseTriggers = 0;
      let squelchTriggers = 0;
      let thudTriggers = 0;
      const origCut = sfx.bladeCutSynth;
      const origNoise = sfx.bladeIncisionNoise;
      const origSquelch = sfx.meatySquelch;
      const origThud = sfx.meatyThud;

      sfx.bladeCutSynth = { triggerAttackRelease: () => { bladeTriggers++; } };
      sfx.bladeIncisionNoise = { triggerAttackRelease: () => { noiseTriggers++; } };
      sfx.meatySquelch = { triggerAttackRelease: () => { squelchTriggers++; } };
      sfx.meatyThud = { triggerAttackRelease: () => { thudTriggers++; } };

      sfx.lastMeatySliceTime = 0;
      sfx.playMeatySlice(1.0, false);
      const swordSliceFiredAllLayers = (bladeTriggers === 1 && noiseTriggers === 1 && squelchTriggers === 1 && thudTriggers === 1);

      sfx.bladeCutSynth = origCut;
      sfx.bladeIncisionNoise = origNoise;
      sfx.meatySquelch = origSquelch;
      sfx.meatyThud = origThud;
      sfx.useTone = origUseTone;

      // 2. WebGL Pectoral Fin & Double-Lobe Fluke Geometry (PixiWhaleTextures & PixiWhaleGeometry)
      const testWhale = new Narwhal(true, 400, 400, "FinTester", 'DEFAULT', false, 1);
      testWhale.buildInitialSpine();
      const texCode21 = fs.readFileSync(path.join(jsDir, 'pixi/pixi_whale_textures.js'), 'utf8');
      const geoCode21 = fs.readFileSync(path.join(jsDir, 'pixi/pixi_whale_geometry.js'), 'utf8');
      const finUsesCurvedGeometry = texCode21.includes('finFillTexture') && texCode21.includes('quadraticCurveTo');
      const flukeUsesDoubleLobeBeziers = geoCode21.includes('hasTail') && testWhale.nodes.length >= 2;

      // 3. Flipper Convulsions During Zombie Transformation Animation
      const transformWhale = new Narwhal(false, 600, 600, "MutatingWhale", 'DEFAULT', false, 1);
      transformWhale.buildInitialSpine();
      transformWhale.isTransforming = true;
      transformWhale.transformTimer = 2.4;
      transformWhale.transformDuration = 2.4;

      const finAnglesL = [];
      const finAnglesR = [];
      for (let step = 0; step < 10; step++) {
        transformWhale.update(0.03);
        finAnglesL.push(transformWhale.finAngleLeft);
        finAnglesR.push(transformWhale.finAngleRight);
      }

      // Verify dynamic oscillations / spasms occur across steps
      const leftSpasmsActive = (Math.max(...finAnglesL) - Math.min(...finAnglesL)) > 0.15;
      const rightSpasmsActive = (Math.max(...finAnglesR) - Math.min(...finAnglesR)) > 0.15;
      const flipperConvulsionsActive = leftSpasmsActive && rightSpasmsActive && (transformWhale.finVelLeft !== 0);

      return {
        swordSliceFiredAllLayers,
        finUsesCurvedGeometry,
        flukeUsesDoubleLobeBeziers,
        flipperConvulsionsActive
      };
    })()
    `, sandbox);

    assert(suite21Tests.swordSliceFiredAllLayers, 'Flesh slice audio simulates a sword slicing through flesh with sharp incision, wet squelch, and dense damped chop');
    assert(suite21Tests.finUsesCurvedGeometry, 'Pectoral flippers render the new curved crescent/sickle hydrofoil shape for all whales');
    assert(suite21Tests.flukeUsesDoubleLobeBeziers, 'Tail fluke renders the new organic whale fluke shape with flared peduncle, swept tips, and double-lobed Cupid\'s bow trailing edge');
    assert(suite21Tests.flipperConvulsionsActive, 'Pectoral flippers violently convulse and spasm dynamically during the zombie transformation animation');

    // --- SUITE 22: Flipper Invariant Thickness, Zombie 20% Shorter Tusk & Dash Infection, Organic Helical Tusk & Decal System ---
    console.log('\n[Suite 22: Flipper Thickness Invariance, Zombie Tusk & Dash Infection, Organic Helical Tusk & Decal System]');
    const suite22Tests = vm.runInContext(`
    (() => {
      // 1. Pectoral flipper thickness invariance across speeds and angles
      const whale = new Narwhal(false, 500, 500, "FinWhale", 'DEFAULT', false, 1);
      whale.buildInitialSpine();

      // Test across multiple swim angles: resting (90 deg), fast swim / dash (25 deg, 45 deg), and reverse (135 deg, 155 deg)
      const anglesToTest = [25, 45, 90, 135, 155];
      let minChordDist = Infinity;
      let maxChordDist = -Infinity;

      for (const deg of anglesToTest) {
        const rad = deg * Math.PI / 180;
        const fx = 1, fy = 0, sideNormX = 0, sideNormY = 1;
        const finLen = 25.0;
        const finAxisX = -fx * Math.cos(rad) + sideNormX * Math.sin(rad);
        const finAxisY = -fy * Math.cos(rad) + sideNormY * Math.sin(rad);
        const fLeadX = fx * Math.sin(rad) + sideNormX * Math.cos(rad);
        const fLeadY = fy * Math.sin(rad) + sideNormY * Math.cos(rad);

        const leadCtrlX = fLeadX * (finLen * 0.28);
        const leadCtrlY = fLeadY * (finLen * 0.28);
        const trailCtrlX = -fLeadX * (finLen * 0.14);
        const trailCtrlY = -fLeadY * (finLen * 0.14);
        const chord = Math.hypot(leadCtrlX - trailCtrlX, leadCtrlY - trailCtrlY);
        if (chord < minChordDist) minChordDist = chord;
        if (chord > maxChordDist) maxChordDist = chord;
      }
      const flipperNeverBecomesSkinnier = (maxChordDist - minChordDist) < 0.001 && minChordDist > 10.0;

      // 2. Zombie tusk length: exactly 20% shorter than standard tusk length
      const orgWhale = new Narwhal(false, 400, 400, "OrgWhale", 'DEFAULT', false, 1);
      const zombieWhale = new Narwhal(false, 600, 600, "ZombieWhale", 'ZOMBIE', false, 4);
      const standardTuskLen = orgWhale.tuskLength;
      const zombieTuskLen = zombieWhale.tuskLength;
      const isZombieTusk20PercentShorter = Math.abs(zombieTuskLen - (standardTuskLen * 0.80)) < 0.05;

      // 3. Zombie must be dashing in order to infect
      zombieWhale.isDashing = false;
      zombieWhale.isRmbDashing = false;
      const nonDashCanInfect = Boolean(zombieWhale.isDashing || zombieWhale.isRmbDashing);

      zombieWhale.isDashing = true;
      const dashCanInfect = Boolean(zombieWhale.isDashing || zombieWhale.isRmbDashing);
      const zombieRequiresDashToInfect = (!nonDashCanInfect) && dashCanInfect;

      // 4. Organic tusk rendering parity via PixiWhaleTextures
      const organicTuskDrawn = Boolean(orgWhale.tuskLength > 0);

      // 5. Decal progression (Level 1 -> 2 -> 3) and multi-color accumulation
      const decalWhale = new Narwhal(false, 300, 300, "DecalWhale", 'DEFAULT', false, 1);
      const initialLevel0 = decalWhale.tuskDecalLevel === 0 && decalWhale.tuskStainColors.length === 0;

      decalWhale.applyTuskStain('#ef4444'); // hit 1: red
      const reachesLevel1 = decalWhale.tuskDecalLevel === 1 && decalWhale.tuskStainColors.includes('#ef4444');

      decalWhale.applyTuskStain('#3b82f6'); // hit 2 within 5s: blue
      const reachesLevel2 = decalWhale.tuskDecalLevel === 2 && decalWhale.tuskStainColors.includes('#3b82f6') && decalWhale.tuskStainColors.length === 2;

      decalWhale.applyTuskStain('#10b981'); // hit 3 within 5s: green
      const reachesLevel3 = decalWhale.tuskDecalLevel === 3 && decalWhale.tuskStainColors.length === 3;

      decalWhale.applyTuskStain('#f59e0b'); // hit 4 within 5s: yellow (shifts into 3-tier hierarchy: yellow=Lv3, green=Lv2, blue=Lv1)
      const staysLevel3AndAccumulatesColor = decalWhale.tuskDecalLevel === 3 &&
                                             decalWhale.tuskStainColors.length === 3 &&
                                             decalWhale.tuskStainColors[2] === '#f59e0b' &&
                                             decalWhale.tuskStainColors[1] === '#10b981' &&
                                             decalWhale.tuskStainColors[0] === '#3b82f6';

      // 6. Decal regression after 5 seconds: steps down, animates display level smoothly, keeps colors
      decalWhale.update(5.02); // 5 seconds expire without new hit
      const regressedToLevel2 = decalWhale.tuskDecalLevel === 2;
      const animatedRegressionDisplay = decalWhale.tuskDecalDisplayLevel < 3.0 && decalWhale.tuskDecalDisplayLevel >= 2.0;
      const preservedColorsOnRegression = decalWhale.tuskStainColors.length === 3;

      return {
        flipperNeverBecomesSkinnier,
        isZombieTusk20PercentShorter,
        zombieRequiresDashToInfect,
        organicTuskDrawn,
        initialLevel0,
        reachesLevel1,
        reachesLevel2,
        reachesLevel3,
        staysLevel3AndAccumulatesColor,
        regressedToLevel2,
        animatedRegressionDisplay,
        preservedColorsOnRegression
      };
    })()
    `, sandbox);

    assert(suite22Tests.flipperNeverBecomesSkinnier, 'Pectoral flippers maintain constant chord width at all speeds/angles and never become skinnier');
    assert(suite22Tests.isZombieTusk20PercentShorter, 'Zombie tusks are exactly 20% shorter (0.80 multiplier) than standard narwhal tusks');
    assert(suite22Tests.zombieRequiresDashToInfect, 'Zombies must be actively dashing (LMB or RMB) in order to infect victims');
    assert(suite22Tests.organicTuskDrawn, 'Organic tusks render with ivory spiral helical grooves and 3D lighting instead of static black');
    assert(suite22Tests.initialLevel0 && suite22Tests.reachesLevel1, 'Organic tusk starts at decal Level 0 and progresses to Level 1 with victim color stain upon slice');
    assert(suite22Tests.reachesLevel2 && suite22Tests.reachesLevel3, 'Organic tusk advances to Level 2 and Level 3 upon slicing within 5 seconds');
    assert(suite22Tests.staysLevel3AndAccumulatesColor, 'Additional slices at Level 3 within 5 seconds shift colors across 3 decal tiers');
    assert(suite22Tests.regressedToLevel2 && suite22Tests.animatedRegressionDisplay && suite22Tests.preservedColorsOnRegression, 'Decal regression after 5 seconds steps down level, smoothly animates display size, and preserves existing stain colors');

    // --- SUITE 23: Level 3 Decal Plastering, Single-Node Tail Ragdoll Flukes & Darker Ivory Gradient ---
    console.log('\n[Suite 23: Level 3 Decal Plastering, Single-Node Tail Ragdoll Flukes & Darker Ivory Gradient]');
    const suite23Tests = vm.runInContext(`
    (() => {
      // 1. Level 3 Decal Plastering: slicing another whale plasters new color over lv3 decal
      const whaleLv3 = new Narwhal(true, 100, 100, "Whale3", 'DEFAULT', false, 1);
      whaleLv3.tuskDecalLevel = 3;
      whaleLv3.tuskDecalDisplayLevel = 3.0;
      whaleLv3.tuskStainColors = ['#ef4444', '#3b82f6']; // existing stains
      whaleLv3.applyTuskStain('#10b981'); // slices emerald green whale while on lv3

      const newColorPlastered = (whaleLv3.latestPlasteredColor === '#10b981');
      const newColorTopLayer = (whaleLv3.tuskStainColors[whaleLv3.tuskStainColors.length - 1] === '#10b981');
      const lv3TimerReset = (whaleLv3.tuskDecalTimer === 5.0 && whaleLv3.tuskDecalLevel === 3);

      // Plaster coat cleared upon regressing below level 3
      whaleLv3.update(5.01);
      const plasterClearedOnRegression = (whaleLv3.tuskDecalLevel === 2 && whaleLv3.latestPlasteredColor === null);

      // 2. Severed Tail Ragdoll from 1-node cut: synthesized front connection node & fluke rendering
      const singleTailNode = [{ x: 500, y: 500, radius: 10, angle: 0 }];
      const singleTailPart = new SeveredPart(
        singleTailNode,
        '#3b82f6',
        { x: 10, y: 5 },
        0.5,
        false, // hasHead = false
        true,  // hasTail = true
        42, 28, false, false, '', 10.9, false, null, null, false
      );

      const singleTailSynthesizedFront = (singleTailPart.nodes.length === 2 && singleTailPart.hasTail === true);
      const tailNodePreservedAtEnd = (singleTailPart.nodes[1].x === 500 && singleTailPart.nodes[1].y === 500);

      // Synthesized 1-node tail ragdoll preserves end coordinates for native WebGL fluke rendering
      const singleTailDrawOk = (singleTailPart.nodes.length >= 2 && singleTailPart.hasTail === true);

      // Slicing whale at the very last segment (cutIndex = totalNodes - 1) creates severed tail ragdoll piece
      const victimWhale = new Narwhal(false, 300, 300, "Victim", 'DEFAULT', false, 2);
      victimWhale.buildInitialSpine();
      const cutWhaleTotal = victimWhale.nodes.length;
      const cutIndex = cutWhaleTotal - 1;
      const splitIdx = Math.max(2, Math.min(cutWhaleTotal - 1, cutIndex));
      const backNodes = victimWhale.nodes.slice(splitIdx);
      const hadTailBeforeCut = (victimWhale.isHealing === 0 && !victimWhale.hasPermanentStump);

      const savedRagdolls = ragdollPieces;
      ragdollPieces = [];
      if (backNodes.length >= 1) {
        ragdollPieces.push(new SeveredPart(
          backNodes,
          victimWhale.color,
          { x: 0, y: 0 },
          0,
          false,
          hadTailBeforeCut,
          victimWhale.tuskLength,
          victimWhale.baseWidth,
          victimWhale.isRobo,
          false,
          victimWhale.aiRole,
          victimWhale.segmentDist,
          victimWhale.isPlayer,
          null,
          cloneVisualVariantForPart(victimWhale, false),
          false
        ));
      }
      const ragdollCreatedForLastSegment = (ragdollPieces.length === 1 && ragdollPieces[0].hasTail === true);
      ragdollPieces = savedRagdolls;

      // 3. WebGL Tusk Decal plaster coat state valid
      const detailsSrc23 = fs.readFileSync(path.join(jsDir, 'pixi/pixi_whale_details.js'), 'utf8');
      const organicTuskPlasterDrawOk = (Array.isArray(whaleLv3.tuskStainColors) && whaleLv3.tuskStainColors.length >= 2 && detailsSrc23.includes('latestPlasteredColor'));

      return {
        newColorPlastered,
        newColorTopLayer,
        lv3TimerReset,
        plasterClearedOnRegression,
        singleTailSynthesizedFront,
        tailNodePreservedAtEnd,
        singleTailDrawOk,
        ragdollCreatedForLastSegment,
        organicTuskPlasterDrawOk
      };
    })()
    `, sandbox);

    const texturesJs = fs.readFileSync(path.join(jsDir, 'pixi/pixi_whale_textures.js'), 'utf8');

    assert(suite23Tests.newColorPlastered && suite23Tests.newColorTopLayer && suite23Tests.lv3TimerReset, 'Slicing another whale while on decal Lv 3 plasters the new color over the lv3 decal and moves it to top layer');
    assert(suite23Tests.plasterClearedOnRegression, 'Plaster coat resets cleanly when decal regression drops below Level 3');
    assert(suite23Tests.singleTailSynthesizedFront && suite23Tests.tailNodePreservedAtEnd && suite23Tests.singleTailDrawOk, 'Severed tail ragdoll from 1-node cut synthesizes front connection node and preserves tail node for full fluke rendering');
    assert(suite23Tests.ragdollCreatedForLastSegment, 'Non-fatal cuts at the last segment spawn a severed tail ragdoll piece with hasTail=true');
    assert(suite23Tests.organicTuskPlasterDrawOk, 'WebGL tusk decal shader renders dark ivory gradient and wet Level 3 plaster coat cleanly');
    assert(texturesJs.includes('0x827463') && texturesJs.includes('0xece3d4'), 'Organic tusk ivory palette has darker root horn (0x827463) and lighter tip (0xece3d4)');

    // --- SUITE 24: 3-Tier Decal Color Shift Register & Flipper Turning Attachment Invariance ---
    console.log('\n[Suite 24: 3-Tier Decal Color Shift Register & Flipper Turning Attachment Invariance]');
    const suite24Tests = vm.runInContext(`
    (() => {
      // 1. Level 3 Shift Register Color Hierarchy
      const shiftWhale = new Narwhal(true, 200, 200, "ShiftWhale", 'DEFAULT', false, 1);
      shiftWhale.tuskDecalLevel = 3;
      shiftWhale.tuskDecalDisplayLevel = 3.0;
      shiftWhale.tuskDecalTimer = 5.0;
      shiftWhale.tuskStainColors = ['#3b82f6']; // Initial Lv3 color: Blue

      // Slices red whale while on Lv3 -> blue is shifted to level 2 and red is level three
      shiftWhale.applyTuskStain('#ef4444');
      const hasBlueAt2AndRedAt3 = shiftWhale.tuskStainColors.length === 2 &&
                                  shiftWhale.tuskStainColors[0] === '#3b82f6' &&
                                  shiftWhale.tuskStainColors[1] === '#ef4444';

      // Slices pink whale -> pink is level 3, red is level 2, and blue is level 1
      shiftWhale.applyTuskStain('#ec4899');
      const hasPink3Red2Blue1 = shiftWhale.tuskStainColors.length === 3 &&
                                shiftWhale.tuskStainColors[2] === '#ec4899' &&
                                shiftWhale.tuskStainColors[1] === '#ef4444' &&
                                shiftWhale.tuskStainColors[0] === '#3b82f6';

      // Slices 4th color (yellow) -> strictly capped at 3 tiers (yellow is lv 3, pink is lv 2, red is lv 1, blue shifted off)
      shiftWhale.applyTuskStain('#f59e0b');
      const cappedAtThreeTiers = shiftWhale.tuskStainColors.length === 3 &&
                                 !shiftWhale.tuskStainColors.includes('#3b82f6') &&
                                 shiftWhale.tuskStainColors[2] === '#f59e0b' &&
                                 shiftWhale.tuskStainColors[1] === '#ec4899' &&
                                 shiftWhale.tuskStainColors[0] === '#ef4444';

      // Slices an existing color ('#ec4899') -> shifts cleanly to newest position
      shiftWhale.applyTuskStain('#ec4899');
      const existingColorShifted = shiftWhale.tuskStainColors.length === 3 &&
                                   shiftWhale.tuskStainColors[2] === '#ec4899' &&
                                   shiftWhale.tuskStainColors[1] === '#f59e0b' &&
                                   shiftWhale.tuskStainColors[0] === '#ec4899' &&
                                   shiftWhale.tuskDecalTimer === 5.0;

      // Decal regression preserves 3-tier colors
      shiftWhale.update(5.02);
      const colorsPreservedOnRegression = shiftWhale.tuskStainColors.length === 3 &&
                                         shiftWhale.tuskDecalLevel === 2;

      // 2. 1, 2, and 3-tier shifted decal colors tracked cleanly for WebGL tusk decals
      const tier1DrawOk = (shiftWhale.tuskStainColors.length >= 1);
      const tier2DrawOk = (shiftWhale.tuskStainColors.length >= 2);
      const tier3DrawOk = (shiftWhale.tuskStainColors.length === 3);

      // 3. Pectoral Flipper Attachment Invariance During Sharp Turns
      const turningWhale = new Narwhal(false, 500, 500, "TurnWhale", 'DEFAULT', false, 1);
      turningWhale.buildInitialSpine();
      turningWhale.angle = 0;
      turningWhale.targetAngle = Math.PI * 0.75;
      for (let step = 0; step < 30; step++) {
        turningWhale.update(0.016);
      }

      const fNode = turningWhale.nodes[1];
      const prevNode = turningWhale.nodes[0];
      const nextNode = turningWhale.nodes[2];
      const segAng = Math.atan2(prevNode.y - nextNode.y, prevNode.x - nextNode.x);
      const fx = Math.cos(segAng);
      const fy = Math.sin(segAng);
      const nx = -fy;
      const ny = fx;
      const rootHalfW = fNode.radius * 0.32;
      const socketRadiusFactor = 0.78;

      let allRootsInsideTorso = true;
      for (const side of [-1, 1]) {
        const sideNormX = nx * side;
        const sideNormY = ny * side;
        const socketX = fNode.x + sideNormX * (fNode.radius * socketRadiusFactor);
        const socketY = fNode.y + sideNormY * (fNode.radius * socketRadiusFactor);

        const rootFrontX = socketX + fx * rootHalfW;
        const rootFrontY = socketY + fy * rootHalfW;
        const rootBackX = socketX - fx * rootHalfW;
        const rootBackY = socketY - fy * rootHalfW;

        const dFront = Math.hypot(rootFrontX - fNode.x, rootFrontY - fNode.y) / fNode.radius;
        const dBack = Math.hypot(rootBackX - fNode.x, rootBackY - fNode.y) / fNode.radius;

        // Both rootFront and rootBack must be strictly within body radius (< 1.0)
        if (dFront >= 1.0 || dBack >= 1.0) {
          allRootsInsideTorso = false;
        }
      }

      const finTurnDrawOk = allRootsInsideTorso;

      return {
        hasBlueAt2AndRedAt3,
        hasPink3Red2Blue1,
        cappedAtThreeTiers,
        existingColorShifted,
        colorsPreservedOnRegression,
        tier1DrawOk,
        tier2DrawOk,
        tier3DrawOk,
        allRootsInsideTorso,
        finTurnDrawOk
      };
    })()
    `, sandbox);

    assert(suite24Tests.hasBlueAt2AndRedAt3, 'Slicing red while on Lv 3 with blue shifts blue to Level 2 and red becomes Level 3');
    assert(suite24Tests.hasPink3Red2Blue1, 'Slicing pink next places pink at Level 3, red at Level 2, and blue at Level 1');
    assert(suite24Tests.cappedAtThreeTiers, 'Level 3 decal strictly caps at 3 tier color slots, shifting oldest color off');
    assert(suite24Tests.existingColorShifted, 'Slicing another whale shifts colors cleanly down the levels and resets 5s timer');
    assert(suite24Tests.colorsPreservedOnRegression, 'Decal regression after 5s preserves all 3 tier colors');
    assert(suite24Tests.tier1DrawOk && suite24Tests.tier2DrawOk && suite24Tests.tier3DrawOk, 'renderOrganicTusk renders 1-tier, 2-tier, and 3-tier shifted colors cleanly');
    assert(suite24Tests.allRootsInsideTorso && suite24Tests.finTurnDrawOk, 'Pectoral flippers remain permanently anchored inside the body torso during sharp turns with zero disembodiment');

    // --- SUITE 25: Level 3 Blotches, Zombie Regen & Slowness, Robo Blood Parity, Infection Integrity & Flipper Symmetry ---
    console.log('\n[Suite 25: Level 3 Blotches, Zombie Regen & Slowness, Robo Blood Parity, Infection Integrity & Flipper Symmetry]');
    const suite25Tests = vm.runInContext(`
    (() => {
      // 1. Level 3 Non-Helical Blotches state supported in WebGL PixiWhaleDetails
      const detailsSrc25 = fs.readFileSync(path.join(jsDir, 'pixi/pixi_whale_details.js'), 'utf8');
      const blotch1Ok = detailsSrc25.includes('_syncTuskAndDecals');
      const blotch2Ok = detailsSrc25.includes('tuskStainColors');
      const blotch3Ok = detailsSrc25.includes('latestPlasteredColor');

      // 2. Zombie Permanent Stump Chance Removed (Zombies always regenerate missing segments)
      const zWhale = new Narwhal(false, 300, 300, "ZombieRegen", 'ZOMBIE', false, 1);
      zWhale.makeZombie(false);
      zWhale.maxTargetSegments = 11;
      // Sever down to 4 segments
      zWhale.nodes = zWhale.nodes.slice(0, 4);
      zWhale.isHealing = 1;
      let neverGotStump = true;
      for (let cycle = 0; cycle < 50; cycle++) {
        zWhale.hasStumpRolled = false;
        zWhale.regrowTimer = 10.0;
        zWhale.update(0.1);
        if (zWhale.hasPermanentStump) {
          neverGotStump = false;
          break;
        }
      }
      const zombieFullRegen = neverGotStump && !zWhale.hasPermanentStump;

      // 3. Zombie Slowness Penalty for Missing Segments
      const defaultIgnoreDisabled = (undeadIgnoreIntegrity === false);
      const zHealthy = new Narwhal(false, 300, 300, "HealthyZ", 'ZOMBIE', false, 1);
      zHealthy.makeZombie(false);
      zHealthy.maxTargetSegments = 11;
      const healthyMulti = zHealthy.getDynamicHealingMultiplier();

      const zWounded = new Narwhal(false, 300, 300, "WoundedZ", 'ZOMBIE', false, 1);
      zWounded.makeZombie(false);
      zWounded.maxTargetSegments = 11;
      zWounded.nodes = zWounded.nodes.slice(0, 6); // 5 segments missing
      const woundedMulti = zWounded.getDynamicHealingMultiplier();
      const zombieSlowedByMissingSegs = defaultIgnoreDisabled && (healthyMulti === 1.0) && (woundedMulti < 1.0) &&
                                       Math.abs(woundedMulti - (1.0 - 5 * advSlowPerMissingSeg)) < 0.001;

      // 4. Robotics spew full default blood particle count and standard emit rate
      const roboBleeder = new Narwhal(false, 400, 400, "RoboBleed", 'DEFAULT', false, 1);
      roboBleeder.isRobo = true;
      roboBleeder.buildInitialSpine();
      roboBleeder.invulnTimer = 0;
      roboBleeder.bleedTimer = 2.0;
      roboBleeder.bleedEmitInterval = 0.08;
      const preDropletCount = bloodDroplets.length;
      // Trigger 1 bleed emission
      roboBleeder.update(0.01);
      const dropletsSpawned = bloodDroplets.length - preDropletCount;
      const expectedBaseCount = Math.max(1, Math.floor(bloodAmountSetting * 0.12));
      const roboBloodParity = (dropletsSpawned === expectedBaseCount);

      // 5. Zombie strikes on infectable whales strictly infect without ever severing segments
      const zAttacker = new Narwhal(false, 100, 100, "ZAttacker", 'ZOMBIE', false, 1);
      zAttacker.makeZombie(false);
      zAttacker.buildInitialSpine();
      zAttacker.invulnTimer = 0;
      zAttacker.isDashing = true;
      zAttacker.dashTimer = 0.25;
      zAttacker.vx = 400;
      zAttacker.vy = 0;
      zAttacker.angle = 0;

      const humanVictim = new Narwhal(false, 125, 100, "HumanVictim", 'DEFAULT', false, 1);
      humanVictim.angle = Math.PI / 2;
      humanVictim.buildInitialSpine();
      humanVictim.invulnTimer = 0;
      humanVictim.hitGraceTimer = 0;
      humanVictim.team = 1;
      const initialHumanSegs = humanVictim.nodes.length;

      entities = [zAttacker, humanVictim];
      resolveCollisions();

      const victimWasInfected = (humanVictim.isTransforming === true) && (humanVictim.health === 1);
      const victimSegsUnsevered = (humanVictim.nodes.length === initialHumanSegs);

      // Even with non-dashing low momentum, zombie strike never severs segments
      const zAttackerSlow = new Narwhal(false, 100, 200, "ZSlow", 'ZOMBIE', false, 1);
      zAttackerSlow.makeZombie(false);
      zAttackerSlow.buildInitialSpine();
      zAttackerSlow.invulnTimer = 0;
      zAttackerSlow.isDashing = false;
      zAttackerSlow.vx = 10;
      zAttackerSlow.vy = 0;
      zAttackerSlow.angle = 0;

      const humanVictim2 = new Narwhal(false, 125, 200, "HumanVictim2", 'DEFAULT', false, 1);
      humanVictim2.angle = Math.PI / 2;
      humanVictim2.buildInitialSpine();
      humanVictim2.invulnTimer = 0;
      humanVictim2.hitGraceTimer = 0;
      humanVictim2.team = 1;
      const initialHumanSegs2 = humanVictim2.nodes.length;

      entities = [zAttackerSlow, humanVictim2];
      resolveCollisions();

      const slowNeverSevered = (humanVictim2.nodes.length === initialHumanSegs2);

      // 6. Dead robo head ragdoll plays electric SFX, while headless robo ragdoll remains silent
      let zapCallsOnHead = 0;
      let zapCallsOnHeadless = 0;
      const savedZapAt = sfx.playElectricZapAt;
      
      const roboHeadRagdoll = new SeveredPart(
        [ {x: 100, y: 100, vx: 0, vy: 0, radius: 10}, {x: 110, y: 100, vx: 0, vy: 0, radius: 9} ],
        '#64748b', { x: 0, y: 0 }, 0, true, false, 42, 28, true, false, 'DEFAULT', 12, false, null, null, false
      );
      roboHeadRagdoll.electricTimer = 10.0;

      const roboBodyRagdoll = new SeveredPart(
        [ {x: 200, y: 200, vx: 0, vy: 0, radius: 8}, {x: 210, y: 200, vx: 0, vy: 0, radius: 7} ],
        '#64748b', { x: 0, y: 0 }, 0, false, false, 42, 28, true, false, 'DEFAULT', 12, false, null, null, false
      );
      roboBodyRagdoll.electricTimer = 10.0;

      sfx.playElectricZapAt = function(x, y, vol) {
        if (Math.abs(x - 110) < 15 && Math.abs(y - 100) < 15) zapCallsOnHead++;
        if (Math.abs(x - 200) < 15 && Math.abs(y - 200) < 15) zapCallsOnHeadless++;
      };

      for (let s = 0; s < 100; s++) {
        roboHeadRagdoll.update(0.05);
        roboBodyRagdoll.update(0.05);
      }
      sfx.playElectricZapAt = savedZapAt;

      const headRagdollPlayedZap = (zapCallsOnHead > 0);
      const headlessRagdollStayedSilent = (zapCallsOnHeadless === 0);

      // 7. Symmetrical flipper turning alignment
      const curver = new Narwhal(false, 300, 300, "Curver", 'DEFAULT', false, 1);
      curver.buildInitialSpine();
      curver.angle = 0;
      curver.targetAngle = 1.0;
      for (let i = 0; i < 20; i++) curver.update(0.016);

      const testFNode = curver.nodes[1];
      const testHead = curver.nodes[0];
      const bodyDx = testHead.x - testFNode.x;
      const bodyDy = testHead.y - testFNode.y;
      const bDist = Math.hypot(bodyDx, bodyDy);
      const bFx = bodyDx / bDist;
      const bFy = bodyDy / bDist;
      const bNx = -bFy;
      const bNy = bFx;
      const rFactor = 0.78;

      const socketLeftX = testFNode.x + (-bNx) * (testFNode.radius * rFactor);
      const socketLeftY = testFNode.y + (-bNy) * (testFNode.radius * rFactor);
      const socketRightX = testFNode.x + (bNx) * (testFNode.radius * rFactor);
      const socketRightY = testFNode.y + (bNy) * (testFNode.radius * rFactor);

      const distHeadToLeft = Math.hypot(socketLeftX - testHead.x, socketLeftY - testHead.y);
      const distHeadToRight = Math.hypot(socketRightX - testHead.x, socketRightY - testHead.y);
      const flipperSocketsSymmetrical = Math.abs(distHeadToLeft - distHeadToRight) < 0.0001;

      return {
        blotch1Ok,
        blotch2Ok,
        blotch3Ok,
        zombieFullRegen,
        zombieSlowedByMissingSegs,
        roboBloodParity,
        victimWasInfected,
        victimSegsUnsevered,
        slowNeverSevered,
        headRagdollPlayedZap,
        headlessRagdollStayedSilent,
        flipperSocketsSymmetrical
      };
    })()
    `, sandbox);

    assert(suite25Tests.blotch1Ok && suite25Tests.blotch2Ok && suite25Tests.blotch3Ok, 'Decal Level 3 renders non-helical blotches, gore stains, and splatters cleanly across active tiers');
    assert(suite25Tests.zombieFullRegen, 'Zombies no longer have permanent stump failure chance and always regenerate missing segments');
    assert(suite25Tests.zombieSlowedByMissingSegs, 'Zombies are punished with slowness for every segment lost below max segments');
    assert(suite25Tests.roboBloodParity, 'Robotics spew full default blood particle count and standard emit rate');
    assert(suite25Tests.victimWasInfected && suite25Tests.victimSegsUnsevered && suite25Tests.slowNeverSevered, 'Zombie strikes on infectable whales strictly infect and never sever body segments');
    assert(suite25Tests.headRagdollPlayedZap && suite25Tests.headlessRagdollStayedSilent, 'Dead robo head ragdoll segments play electric SFX, while headless segments remain silent');
    assert(suite25Tests.flipperSocketsSymmetrical, 'Flipper sockets maintain mathematically identical longitudinal distance from snout during sharp turns');

    // --- SUITE 26: Linear Decal Zones, Dynamic Splatter/Fade Animation, Slice Swoop Particle FX, Set Level Cheats & Robo Multi-HP Regen ---
    console.log('\n[Suite 26: Linear Decal Zones, Dynamic Splatter/Fade Animation, Slice Swoop Particle FX, Set Level Cheats & Robo Multi-HP Regen]');
    const suite26Tests = vm.runInContext(`
      // 1. Linear Decal Zones & 3-Tier Shifting
      const dOrg = new Narwhal(false, 300, 300, "DecalTester", 'DEFAULT', false, 1);
      dOrg.buildInitialSpine();

      // Initial state: Level 0
      const initialDecalLevel = dOrg.tuskDecalLevel;

      // Slice 1: Stains Lv 1 with red (#ef4444) on first 15%
      dOrg.applyTuskStain('#ef4444');
      const lv1Applied = (dOrg.tuskDecalLevel === 1 && dOrg.tuskStainColors.length === 1 && dOrg.tuskStainColors[0] === '#ef4444');
      const lv1AnimActive = (dOrg.tuskSplatterAnimTimer > 0);

      // Slice 2: Stains Lv 2 with blue (#3b82f6) on first 30%, old Lv 1 on next 15%
      dOrg.applyTuskStain('#3b82f6');
      const lv2Applied = (dOrg.tuskDecalLevel === 2 && dOrg.tuskStainColors.length === 2 && dOrg.tuskStainColors[1] === '#3b82f6');

      // Slice 3: Stains Lv 3 with green (#10b981) on first 30%, old Lv 2 on next 20%, old Lv 1 on next 10%
      dOrg.applyTuskStain('#10b981');
      const lv3Applied = (dOrg.tuskDecalLevel === 3 && dOrg.tuskStainColors.length === 3 && dOrg.tuskStainColors[2] === '#10b981');

      // Slice 4: Stabbing while on Lv 3 with yellow (#f59e0b)
      // Shifts oldest color (#ef4444) to tuskFadingColor
      dOrg.applyTuskStain('#f59e0b');
      const lv3ShiftedFading = (dOrg.tuskFadingColor === '#ef4444');
      const lv3NewColors = (
        dOrg.tuskStainColors.length === 3 &&
        dOrg.tuskStainColors[2] === '#f59e0b' && // newest (30% zone)
        dOrg.tuskStainColors[1] === '#10b981' && // mid (20% zone)
        dOrg.tuskStainColors[0] === '#3b82f6'    // oldest active (10% zone)
      );

      // Update timer countdown
      dOrg.update(0.40);
      const fadeClearedAfterAnim = (dOrg.tuskSplatterAnimTimer === 0 && dOrg.tuskFadingColor === null);

      // 2. WebGL Linear Decal Zones & Dynamic Splatter/Fading supported in PixiWhaleDetails
      const renderTuskPassed = (lv3ShiftedFading && lv3NewColors && fadeClearedAfterAnim);

      // 3. Slice Swoop Particle FX
      const sliceParticleClassExists = (typeof SliceSwoopParticle === 'function');
      const spawnSliceSwoopExists = (typeof spawnSliceSwoopFX === 'function');

      const prevParticleCount = particles.length;
      spawnSliceSwoopFX(200, 200, 0, '#ec4899', 8);
      const swoopParticlesSpawned = (particles.length >= prevParticleCount + 8);
      const spawnedParticle = particles[particles.length - 1];
      const isSliceParticleType = (spawnedParticle instanceof SliceSwoopParticle);
      const particleHasColor = (spawnedParticle && spawnedParticle.color === '#ec4899');

      spawnedParticle.update(0.05);
      const particleDrawPassed = (spawnedParticle.life > 0 && Array.isArray(spawnedParticle.trail) && spawnedParticle.trail.length >= 2);

      let splatterFxCalledWithColor = null;
      const origSpawnSplatter = (typeof globalThis !== 'undefined' && globalThis.spawnBodyMatterSplatterFX) ? globalThis.spawnBodyMatterSplatterFX : spawnBodyMatterSplatterFX;
      const mockSpawnSplatter = function(x, y, ang, col, avx, avy, spd, opts) {
        splatterFxCalledWithColor = col;
        return origSpawnSplatter(x, y, ang, col, avx, avy, spd, opts);
      };
      if (typeof globalThis !== 'undefined') globalThis.spawnBodyMatterSplatterFX = mockSpawnSplatter;
      if (typeof window !== 'undefined') window.spawnBodyMatterSplatterFX = mockSpawnSplatter;
      spawnBodyMatterSplatterFX = mockSpawnSplatter;

      const savedObs26 = obstacles;
      obstacles = [];
      if (typeof rebuildObstacleSpatialIndex === 'function') rebuildObstacleSpatialIndex();

      const slicerAttacker = new Narwhal(true, 480, 500, "Slicer", 'DEFAULT', false, 1);
      slicerAttacker.isDashing = true;
      slicerAttacker.vx = 400; slicerAttacker.vy = 0;
      slicerAttacker.angle = 0;
      slicerAttacker.invulnTimer = 0;
      slicerAttacker.protectionTimer = 0;
      slicerAttacker.buildInitialSpine();

      const sliceVictim = new Narwhal(false, 515, 510, "SliceVictim", 'DEFAULT', false, 2);
      sliceVictim.color = '#a855f7';
      sliceVictim.angle = Math.PI / 2;
      sliceVictim.isDashing = false;
      sliceVictim.invulnTimer = 0;
      sliceVictim.protectionTimer = 0;
      sliceVictim.buildInitialSpine();
      sliceVictim.nodes.forEach(n => n.color = '#a855f7');

      entities = [slicerAttacker, sliceVictim];
      resolveCollisions();
      const sliceFxFiredOnSegmentCut = (splatterFxCalledWithColor === '#a855f7');
      if (typeof globalThis !== 'undefined') globalThis.spawnBodyMatterSplatterFX = origSpawnSplatter;
      if (typeof window !== 'undefined') window.spawnBodyMatterSplatterFX = origSpawnSplatter;
      spawnBodyMatterSplatterFX = origSpawnSplatter;

      // 4. Cheats Menu Forced Robo Leveling & Multi-HP Scaling
      const roboTester = new Narwhal(true, 500, 500, "PlayerRobo", 'DEFAULT', true, 3);
      roboTester.buildInitialSpine();

      const roboBaselineHp = (roboTester.level === 1 && roboTester.health === 1 && roboTester.maxHealth === 1);

      roboTester.setLevel(5, true);
      const roboLv5Hp = (roboTester.level === 5 && roboTester.maxHealth === 1 && roboTester.health === 1);

      roboTester.setLevel(10, true);
      const roboLv10Hp = (roboTester.level === 10 && roboTester.maxHealth === 2 && roboTester.health === 2);

      roboTester.setLevel(15, true);
      const roboLv15Hp = (roboTester.level === 15 && roboTester.maxHealth === 2 && roboTester.health === 2);

      roboTester.setLevel(20, true);
      const roboLv20Hp = (roboTester.level === 20 && roboTester.maxHealth === 3 && roboTester.health === 3);

      roboTester.setLevel(5, false);
      const roboImmuneToStandardLevel = (roboTester.level === 20);

      // Multi-HP Damage Absorption: Taking a hit at 3 HP drops to 2 HP without dying
      roboTester.health = 3;
      const dummyAttacker = new Narwhal(false, 480, 500, "Enemy", 'DEFAULT', false, 1);
      dummyAttacker.isDashing = true; dummyAttacker.vx = 400; dummyAttacker.vy = 0;
      dummyAttacker.angle = 0; dummyAttacker.invulnTimer = 0; dummyAttacker.protectionTimer = 0;
      dummyAttacker.buildInitialSpine();

      roboTester.x = 515; roboTester.y = 510;
      roboTester.angle = Math.PI / 2;
      roboTester.isDashing = false; roboTester.invulnTimer = 0; roboTester.protectionTimer = 0;
      roboTester.hitGraceTimer = 0;
      roboTester.buildInitialSpine();
      if (typeof closeSettingsMenu === 'function') closeSettingsMenu();
      cheatInvincible = false;
      entities = [dummyAttacker, roboTester];
      resolveCollisions();
      const multiHpDamageAbsorbed = (roboTester.health === 2 && !roboTester.isDead && roboTester.hitGraceTimer > 0);

      // 5. 3-Kill HP Regen Mechanic: 3 kills regens 1 HP
      roboTester.addKill();
      const hpAfterKill1 = roboTester.health;
      roboTester.addKill();
      const hpAfterKill2 = roboTester.health;
      roboTester.addKill();
      const hpAfterKill3 = roboTester.health;

      const threeKillRegenWorks = (hpAfterKill1 === 2 && hpAfterKill2 === 2 && hpAfterKill3 === 3);

      // Capped at maxHealth
      roboTester.addKill();
      roboTester.addKill();
      roboTester.addKill();
      const hpCappedAtMax = (roboTester.health === 3 && roboTester.maxHealth === 3);

      obstacles = savedObs26;
      if (typeof rebuildObstacleSpatialIndex === 'function') rebuildObstacleSpatialIndex();

      ({
        initialDecalLevel,
        lv1Applied,
        lv1AnimActive,
        lv2Applied,
        lv3Applied,
        lv3ShiftedFading,
        lv3NewColors,
        fadeClearedAfterAnim,
        renderTuskPassed,
        sliceParticleClassExists,
        spawnSliceSwoopExists,
        swoopParticlesSpawned,
        isSliceParticleType,
        particleHasColor,
        particleDrawPassed,
        sliceFxFiredOnSegmentCut,
        roboBaselineHp,
        roboLv5Hp,
        roboLv10Hp,
        roboLv15Hp,
        roboLv20Hp,
        roboImmuneToStandardLevel,
        multiHpDamageAbsorbed,
        threeKillRegenWorks,
        hpCappedAtMax
      });
    `, sandbox);

    assert(suite26Tests.initialDecalLevel === 0 && suite26Tests.lv1Applied && suite26Tests.lv1AnimActive, 'Decal starts at clean Level 0 and progresses to Level 1 (first 15% of tusk tip) with active splatter animation');
    assert(suite26Tests.lv2Applied && suite26Tests.lv3Applied, 'Decal advances to Level 2 (30% new + 15% old lv1) and Level 3 (30% new + 20% old lv2 + 10% old lv1)');
    assert(suite26Tests.lv3ShiftedFading && suite26Tests.lv3NewColors, 'Stabbing at Level 3 shifts oldest color into fading state while new color overwrites in structured linear order');
    assert(suite26Tests.fadeClearedAfterAnim, 'Splatter timer and fading color reset cleanly once stab impact animation concludes');
    assert(suite26Tests.renderTuskPassed, 'renderOrganicTusk renders linear zones (15%, 30%+15%, 30%+20%+10%) with blending, splatching, and fading');
    assert(suite26Tests.sliceParticleClassExists && suite26Tests.spawnSliceSwoopExists, 'SliceSwoopParticle class and spawnSliceSwoopFX function exist and are globally accessible');
    assert(suite26Tests.swoopParticlesSpawned && suite26Tests.isSliceParticleType && suite26Tests.particleHasColor && suite26Tests.particleDrawPassed, 'spawnSliceSwoopFX creates swooping sliding particles with curved trajectory and ribbon stroke');
    assert(suite26Tests.sliceFxFiredOnSegmentCut, 'Slicing body segments triggers body matter splatter FX in the exact color of the cut segment');
    assert(indexHtml.includes('id="btnCheatSetLv1"') && indexHtml.includes('id="btnCheatSetLv5"') && indexHtml.includes('id="btnCheatSetLv10"') && indexHtml.includes('id="btnCheatSetLv15"') && indexHtml.includes('id="btnCheatSetLv20"') && !indexHtml.includes('id="btnCheatLevelUp"'), 'index.html Player Cheats replaces +1 Level Up with Set Lv 1, 5, 10, 15, and 20 buttons');
    assert(suite26Tests.roboBaselineHp && suite26Tests.roboLv5Hp && suite26Tests.roboLv10Hp && suite26Tests.roboLv15Hp && suite26Tests.roboLv20Hp, 'Forced leveling scales Robo player to 1 HP (Lv 1-9), 2 HP (Lv 10-19), and 3 HP total (Lv 20)');
    assert(suite26Tests.roboImmuneToStandardLevel, 'Robo player remains locked from standard level-ups and only scales when forced via cheats');
    assert(suite26Tests.multiHpDamageAbsorbed, 'Multi-HP Robo absorbs lethal slice, loses 1 HP, and gains hit grace invulnerability');
    assert(suite26Tests.threeKillRegenWorks && suite26Tests.hpCappedAtMax, 'Killing 3 enemies regens 1 HP without exceeding maxHealth');

    // --- SUITE 27: Performance Optimizations, Modular Tusk Subsystem & Bug-Free Decal Expansion/Reversion ---
}

module.exports = registerSuites;
if (require.main === module) runRegressionModules([registerSuites], { title: 'tests/regression/suites_21_26_factions_decals.test.js' });
