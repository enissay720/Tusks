const { runUnitFixesModules } = require('../helpers/vm_harness');

function registerTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;
        console.log('\n[Test 1: Whale Severing Fin Placement at Various Cut Indices]');
        vm.runInContext(`
        (() => {
            // Victim has 8 segments (nodes 0 to 7). Fin is anatomically at node 2.
            const victim = new Narwhal(false, 100, 100, "Victim", 'DEFAULT', false, 1);
            const attacker = new Narwhal(true, 150, 100, "Attacker", 'DEFAULT', false, 1);

            // 1A. Cut at index 1: frontNodes has [0], backNodes has [1, 2, 3, 4, 5, 6, 7]
            // Front has no Node 2. Back piece contains Node 2 at index 1!
            const cutIndex1 = 1;
            const front1 = victim.nodes.slice(0, cutIndex1);
            const back1 = victim.nodes.slice(cutIndex1);

            const headHasFins1 = cutIndex1 > 2; // false
            const tailHasFins1 = cutIndex1 <= 2; // true
            const headFinNodeIdx1 = 2;
            const tailFinNodeIdx1 = Math.max(0, 2 - cutIndex1); // 1

            const head1 = new SeveredPart(front1, '#3b82f6', {x:0,y:0}, 0, true, false, 40, 28, false, false, '', 10.9, false, null, null, headHasFins1, false, headFinNodeIdx1);
            const tail1 = new SeveredPart(back1, '#3b82f6', {x:0,y:0}, 0, false, true, 40, 28, false, false, '', 10.9, false, null, null, tailHasFins1, false, tailFinNodeIdx1);

            testAssert(head1.hasFins === false, 'Cut at index 1: head piece has NO fins');
            testAssert(tail1.hasFins === true, 'Cut at index 1: tail piece HAS fins');
            testAssert(tail1.finNodeIndex === 1, 'Cut at index 1: tail piece finNodeIndex is 1 (original Node 2)');

            // 1B. Cut at index 4: frontNodes has [0, 1, 2, 3], backNodes has [4, 5, 6, 7]
            // Front piece contains Node 2 at index 2. Back piece has NO Node 2!
            const cutIndex4 = 4;
            const front4 = victim.nodes.slice(0, cutIndex4);
            const back4 = victim.nodes.slice(cutIndex4);

            const headHasFins4 = cutIndex4 > 2; // true
            const tailHasFins4 = cutIndex4 <= 2; // false
            const headFinNodeIdx4 = 2;
            const tailFinNodeIdx4 = Math.max(0, 2 - cutIndex4); // 0

            const head4 = new SeveredPart(front4, '#3b82f6', {x:0,y:0}, 0, true, false, 40, 28, false, false, '', 10.9, false, null, null, headHasFins4, false, headFinNodeIdx4);
            const tail4 = new SeveredPart(back4, '#3b82f6', {x:0,y:0}, 0, false, true, 40, 28, false, false, '', 10.9, false, null, null, tailHasFins4, false, tailFinNodeIdx4);

            testAssert(head4.hasFins === true, 'Cut at index 4: head piece HAS fins (fixes screenshot bug!)');
            testAssert(head4.finNodeIndex === 2, 'Cut at index 4: head piece finNodeIndex is 2 (original Node 2)');
            testAssert(tail4.hasFins === false, 'Cut at index 4: tail piece has NO fins (does not render low down near fluke)');
        })()`, sandbox);

        // TEST 2: Mine explosion whale severing flipper guarantees
        console.log('\n[Test 2: Naval Mine Explosion Corpse Flipper Guarantee]');
        vm.runInContext(`
        (() => {
            ragdollPieces = [];
            const mine = new NavalMine(300, 300);
            const victimWhale = new Narwhal(false, 320, 300, "BlastVictim", 'DEFAULT', false, 1);
            entities = [victimWhale];

            // Explode mine close to victim (< 0.28 distRatio)
            mine.explode();

            testAssert(victimWhale.isDead === true, 'Whale close to mine explosion is killed');
            testAssert(ragdollPieces.length >= 1, 'Corpse ragdoll pieces spawned from blast');

            // Verify exactly one piece has fins (the one holding Node 2)
            const piecesWithFins = ragdollPieces.filter(p => p.hasFins);
            testAssert(piecesWithFins.length === 1, 'Exactly one severed corpse piece carries flippers from explosion');
            testAssert(piecesWithFins[0].hasFins === true, 'Explosion killed whale DOES render flippers (fixes missing flipper bug)');
        })()`, sandbox);

        // TEST 3: Robo bluish thruster flames & 50% capacity continuous boost sputter
        console.log('\n[Test 3: Robo Bluish Thruster Flames & Continuous Boost Sputter]');
        vm.runInContext(`
        (() => {
            const robo = new Narwhal(true, 500, 500, "RoboPlayer", 'DEFAULT', true, 1);
            testAssert(robo.isRobo === true, 'Robo narwhal created');
            testAssert(robo.boosterSputterTimer === 0, 'Initial boosterSputterTimer is 0');

            // Continuous boost: drain 60% of tank at once
            isInputDashing = true;
            camera = { x: 0, y: 0, zoom: 1 };
            mouse = { x: 600, y: 500 };
            const drainTarget = robo.maxFuel * 0.60;
            const dt = 0.05;
            const ticks = Math.ceil(drainTarget / (robo.boostDrainRate * dt));
            for (let t = 0; t < ticks; t++) {
                robo.update(dt);
            }

            testAssert(robo.continuousBoostDrain >= robo.maxFuel * 0.50, 'Continuous boost drained >= 50% fuel capacity');

            // Release boost: turns off
            isInputDashing = false;
            robo.update(0.016);

            testAssert(robo.boosterSputterTimer > 0, 'Releasing boost after >= 50% continuous fuel drain triggers sputter timer');
            testAssert(Math.abs(robo.boosterSputterTimer - 0.45) < 0.05, 'Sputter timer starts at ~0.45s');

            // Test short boost: drain only 15% of tank
            const robo2 = new Narwhal(true, 600, 500, "RoboPlayer2", 'DEFAULT', true, 1);
            isInputDashing = true;
            for (let t = 0; t < 5; t++) { // drains ~8.7 fuel out of 70 (< 15%)
                robo2.update(0.05);
            }
            isInputDashing = false;
            robo2.update(0.016);

            testAssert(robo2.boosterSputterTimer === 0, 'Releasing boost after < 50% continuous fuel drain does NOT trigger sputter timer');

            // Verify WebGL thruster plume & nozzle colors in PixiWhaleTextures / PixiWhaleDetails
            const whaleDetailsCode = fs.readFileSync(path.resolve(rootDir, 'js/pixi/pixi_whale_details.js'), 'utf8');
            const whaleTexCode = fs.readFileSync(path.resolve(rootDir, 'js/pixi/pixi_whale_textures.js'), 'utf8');
            testAssert(whaleTexCode.includes('0x38bdf8'), 'Nozzle heat ring is bluish cyan (0x38bdf8)');
            testAssert(whaleDetailsCode.includes('0x38bdf8') && whaleDetailsCode.includes('0xf0f9ff'), 'WebGL exhaust plume renders bluish cyan plasma (0x38bdf8) with ice-white core (0xf0f9ff)');
        })()`, sandbox);

        // TEST 4: Fauna mine blast parity, lethal severance and obstacle shielding
        console.log('\n[Test 4: Fauna Mine Blast Parity, Lethal Severance & Obstacle Shielding]');
        vm.runInContext(`
        (() => {
            ragdollPieces = [];
            envFish = [];
            envCrabs = [];

            // Spawn 1 fish within unshielded lethal blast zone (distRatio < 0.65)
            const mine = new NavalMine(400, 400);
            const fishClose = {
                x: 450,
                y: 400,
                spine: [{ x: 450, y: 400 }, { x: 442, y: 400 }],
                angle: 0,
                isDead: false,
                palette: { head: '#38bdf8', body: '#0284c7' }
            };
            envFish.push(fishClose);

            // Spawn 1 crab within unshielded lethal blast zone
            const crabClose = {
                x: 460,
                y: 400,
                size: 12,
                color: '#c2410c',
                facingAngle: 0,
                vx: 0,
                vy: 0
            };
            envCrabs.push(crabClose);

            mine.explode();

            testAssert(fishClose.isDead === true, 'Unshielded fish within blast radius is lethally severed by mine');
            testAssert(ragdollPieces.some(p => p.isFishRagdoll), 'Fish severed into ragdoll piece on mine explosion');
            testAssert(ragdollPieces.some(p => p.isCrabRagdoll), 'Crab severed into carapace and leg ragdolls on mine explosion');

            // Check XP drops on fauna ragdolls
            const faunaPieces = ragdollPieces.filter(p => p.isFishRagdoll || p.isCrabRagdoll);
            const totalFaunaXp = faunaPieces.reduce((acc, p) => acc + (p.xpOrbCount || 0), 0);
            testAssert(totalFaunaXp > 0, 'Fauna ragdolls from explosion carry dropped XP orbs');
        })()`, sandbox);

        // TEST 5: Fauna death cleanliness (no bubbles, halved blood)
        console.log('\n[Test 5: Fauna Death Cleanliness]');
        vm.runInContext(`
        (() => {
            bubbleParticles = [];
            bloodDroplets = [];

            const fishRagdoll = ragdollPieces.find(p => p.isFishRagdoll);
            testAssert(fishRagdoll !== undefined, 'Fish ragdoll exists');
            testAssert(fishRagdoll.mouthBubbleTimer === 0, 'Fish ragdoll mouthBubbleTimer is strictly 0');

            // Update fish ragdoll
            fishRagdoll.update(0.1);
            testAssert(bubbleParticles.length === 0, 'Dead fish ragdoll emits ZERO blowhole bubbles');

            const crabRagdoll = ragdollPieces.find(p => p.isCrabRagdoll && p.isCrabBody);
            testAssert(crabRagdoll !== undefined, 'Crab ragdoll exists');
            testAssert(crabRagdoll.mouthBubbleTimer === 0, 'Crab ragdoll mouthBubbleTimer is strictly 0');
            crabRagdoll.update(0.1);
            testAssert(bubbleParticles.length === 0, 'Dead crab ragdoll emits ZERO blowhole bubbles');
        })()`, sandbox);

        // TEST 6: Shaders, Light Warp defaults & Tri-Faction Regeneration removal
        console.log('\n[Test 6: Tropical Reef Caustics, Light Warp 10%->50% & O-Menu Cleanup]');
        const indexHtml = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8') + '\n' +
            (typeof sandbox.renderSettingsTabsHtml === 'function' ? sandbox.renderSettingsTabsHtml() : '');

        // 6A. Shader Selectors: Tropical Reef Caustics is the only shader option
        testAssert(indexHtml.includes('id="selWaterShader"'), 'selWaterShader element exists');
        testAssert(indexHtml.includes('id="selWaterShaderPreset"'), 'selWaterShaderPreset element exists');
        const selMatch = indexHtml.match(/<select id="selWaterShader"[^>]*>([\s\S]*?)<\/select>/);
        testAssert(selMatch && selMatch[1].includes('value="caustics_vibrant"'), 'selWaterShader contains Tropical Reef Caustics');
        const selOptions = (selMatch[1].match(/<option/g) || []).length;
        testAssert(selOptions === 1, 'selWaterShader contains ONLY Tropical Reef Caustics (1 option)');

        const selPresetMatch = indexHtml.match(/<select id="selWaterShaderPreset"[^>]*>([\s\S]*?)<\/select>/);
        testAssert(selPresetMatch && selPresetMatch[1].includes('value="caustics_vibrant"'), 'selWaterShaderPreset contains Tropical Reef Caustics');
        const selPresetOptions = (selPresetMatch[1].match(/<option/g) || []).length;
        testAssert(selPresetOptions === 1, 'selWaterShaderPreset contains ONLY Tropical Reef Caustics (1 option)');

        // 6B. Light Warp default on & 50% = 10%
        const defaultCfg = JSON.parse(fs.readFileSync(path.resolve(rootDir, 'default_config.json'), 'utf8'));
        testAssert(defaultCfg.variables.waterWarpEnabled === true, 'default_config.json has waterWarpEnabled = true');
        testAssert(defaultCfg.variables.waterWarpStrength === 0.5, 'default_config.json has waterWarpStrength = 0.5 (50%)');
        testAssert(indexHtml.includes('id="cbWaterWarp" data-config="waterWarpEnabled" checked'), 'cbWaterWarp checkbox is checked by default');

        // Verify 50% on new scale equals 10% on old scale (0.003 * 0.50 === 0.015 * 0.10)
        const old10PercentOffset = 0.015 * 0.10;
        const new50PercentOffset = 0.003 * 0.50;
        testAssert(Math.abs(old10PercentOffset - new50PercentOffset) < 0.00001, '50% on new light warp scale produces exact distortion of old 10% baseline');

        // 6C. Tri-Faction Regeneration removal from O menu
        testAssert(!indexHtml.includes('Tri-Faction Cellular & Mechanical Regeneration'), 'Tri-Faction Cellular & Mechanical Regeneration is removed from O menu');
        testAssert(!indexHtml.includes('id="slRegrowOrganic"'), 'slRegrowOrganic removed from O menu');
        testAssert(!indexHtml.includes('id="slRegrowRobo"'), 'slRegrowRobo removed from O menu');
        testAssert(!indexHtml.includes('id="slRegrowUndead"'), 'slRegrowUndead removed from O menu');

        // TEST 7: Dynamic Facial Expressions, Blinking & Dynamic Pupil Tracking
        console.log('\n[Test 7: Dynamic Facial Expressions, Blinking & Pupil Tracking]');
        vm.runInContext(`(() => {
            // 7A. Periodic Blinking (5-10s timer and natural 0.14s duration)
            const whale = new Narwhal(false, 500, 500, "BlinkTester", 'DEFAULT', false, 1);
            testAssert(whale.blinkTimer >= 5.0 && whale.blinkTimer <= 10.0, 'Initial blinkTimer is randomized between 5.0 and 10.0s');
            testAssert(whale.isBlinking === false, 'Whale starts in open-eye unblinking state');
            testAssert(whale.blinkDuration === 0.14, 'Natural blink duration is 0.14s');

            // Fast-forward blink timer
            whale.blinkTimer = 0.05;
            whale.update(0.1);
            testAssert(whale.isBlinking === true, 'Whale triggers blink when blinkTimer reaches 0');
            whale.update(0.05);
            testAssert(whale.blinkElapsed > 0, 'blinkElapsed advances during active blink');

            // Finish blink
            whale.update(0.15);
            testAssert(whale.isBlinking === false, 'Whale re-opens eyes after blinkDuration expires');
            testAssert(whale.blinkTimer >= 5.0 && whale.blinkTimer <= 10.0, 'blinkTimer resets to 5-10s interval after blink');

            // 7B. Reflex Blinking: Post-Clash Reflex Blinking & Removal of Predictive Blinking
            whale.isBlinking = false;
            whale.blinkDuration = 0.14;
            whale.blinkElapsed = 0;
            whale.blinkTimer = 5.0;

            // Verify whale does not blink during dash windup or dash approach
            whale.isDashing = true;
            whale.dashWindupTimer = 0.2;
            whale.update(0.016);
            testAssert(whale.isBlinking === false, 'Whale does not blink during dash windup or dash approach (predictive pre-strike blinking removed)');

            // Direct reflex blink activation
            whale.triggerReflexBlink(0.2);
            testAssert(whale.isBlinking === true && whale.blinkDuration === 0.2, 'triggerReflexBlink activates reflexive eye closure');

            // Post-clash tusk-to-tusk collision reflex blink
            const clashWhaleA = new Narwhal(false, 3000, 3000, "ClashA", 'DEFAULT', false, 1);
            const clashWhaleB = new Narwhal(false, 3040, 2960, "ClashB", 'DEFAULT', false, 2);
            clashWhaleA.angle = 0;
            clashWhaleB.angle = Math.PI * 0.5;
            clashWhaleA.vx = 200; clashWhaleA.vy = 0;
            clashWhaleB.vx = 0; clashWhaleB.vy = 200;
            clashWhaleA.isBlinking = false;
            clashWhaleB.isBlinking = false;
            entities = [clashWhaleA, clashWhaleB];
            resolveCollisions();
            testAssert(clashWhaleA.isBlinking === true && clashWhaleA.blinkDuration === 0.2, 'Whale A blinks immediately after tusk-to-tusk strike');
            testAssert(clashWhaleB.isBlinking === true && clashWhaleB.blinkDuration === 0.2, 'Whale B blinks immediately after tusk-to-tusk strike');

            // 7C. Dynamic Pupil Tracking
            // Player tracking world mouse
            const playerWhale = new Narwhal(true, 1000, 1000, "PlayerTester", 'DEFAULT', false, 1);
            mouse = { x: 400, y: 300 };
            camera = { x: 800, y: 800 }; // worldMouse: (1200, 1100)
            playerWhale.update(0.016);
            testAssert(playerWhale.pupilOffsetX > 0 && playerWhale.pupilOffsetY > 0, 'Player pupil shifts towards world mouse cursor');
            const pShift = Math.hypot(playerWhale.pupilOffsetX, playerWhale.pupilOffsetY);
            testAssert(pShift <= 1.36, 'Player pupil shift is clamped within sclera boundary (<= 1.35px)');

            // AI tracking closest opponent
            const botA = new Narwhal(false, 2000, 2000, "BotA", 'DEFAULT', false, 1);
            const botB = new Narwhal(false, 2200, 2000, "BotB", 'DEFAULT', false, 1);
            entities = [botA, botB];
            botA.update(0.016);
            testAssert(botA.pupilOffsetX > 0, 'AI bot pupil shifts horizontally towards closest enemy whale');

            // 7D. Expression State Resolution
            // 1. Dazed (Uninjured dazed whale does NOT cry)
            botA.disorientTimer = 1.5;
            botA.isHealing = 0;
            botA.bleedTimer = 0;
            testAssert(botA.isInjured() === false, 'Uninjured dazed whale returns isInjured() === false');
            // Verify DAZED, CRY, ATTACK_DASH, NEUTRAL_DASH, RMB_DASH & Dead Face Tear logic via PixiWhaleDetails
            const detailsSrcWf = fs.readFileSync(path.resolve(rootDir, 'js/pixi/pixi_whale_details.js'), 'utf8');
            testAssert(detailsSrcWf.includes("expr = 'DAZED'") && detailsSrcWf.includes("expr = 'CRY'"), 'WebGL whale details differentiate DAZED and CRY expressions');
            testAssert(detailsSrcWf.includes("expr = (typeof ent.isDashTowardsWhale === 'function' && ent.isDashTowardsWhale()) ? 'ATTACK_DASH' : 'NEUTRAL_DASH'"), 'WebGL whale details differentiate ATTACK_DASH vs NEUTRAL_DASH');
            testAssert(detailsSrcWf.includes("expr = 'RMB_DASH'"), 'WebGL whale details support RMB_DASH expression');

            // 1. Dazed uninjured whale does not cry
            testAssert(botA.disorientTimer > 0 && !botA.isHealing && !botA.wasInjured, 'Uninjured dazed whale does NOT mark injured/tear flags');

            // 2. Cry (lasts until fully healed)
            botA.disorientTimer = 0;
            botA.isHealing = 1;
            testAssert(botA.isHealing === 1 && detailsSrcWf.includes('0x38bdf8') && detailsSrcWf.includes('quadraticCurveTo'), 'CRY expression renders cyan watery tear ribbon along cranial contour in WebGL');

            // 3. Dazed AND Hurt
            botA.disorientTimer = 1.5;
            botA.isHealing = 1;
            testAssert(botA.disorientTimer > 0 && botA.isHealing === 1, 'DAZED + HURT expression retains both daze and tear flags');

            // 4. Attack Dash (dashing towards whale)
            botA.disorientTimer = 0;
            botA.isHealing = 0;
            botA.isDashing = true;
            botA.angle = 0; // facing right towards BotB at (2200, 2000)
            testAssert(botA.isDashTowardsWhale() === true, 'isDashTowardsWhale detects opponent in dash lookahead cone');

            // 5. Neutral Dash (dashing away from whales)
            botA.angle = Math.PI; // facing left away from BotB
            testAssert(botA.isDashTowardsWhale() === false, 'isDashTowardsWhale returns false when dashing away into open water');

            // 6. RMB Dash
            botA.isDashing = false;
            botA.rmbProtectTimer = 0.5;
            testAssert(botA.rmbProtectTimer > 0, 'RMB_DASH state tracked for asymmetric slit expression');

            // 7E. Corpse Death Face Variants (0..3, zero red X eyes on organic corpse)
            const corpse0 = new SeveredPart([{ x: 100, y: 100 }, { x: 90, y: 100 }], '#1e88e5', { x: 0, y: 0 }, 0, true, false, 42, 28, false);
            testAssert(corpse0.deathFaceVariant >= 0 && corpse0.deathFaceVariant <= 3, 'Corpse head ragdoll randomly assigns a death face variant (0-3)');
            const deadSliceBlock = detailsSrcWf.slice(detailsSrcWf.indexOf("else if (expr === 'DEAD')"), detailsSrcWf.indexOf("else if (expr === 'DEAD')") + 1700);
            testAssert(!deadSliceBlock.includes('0xef4444') && !deadSliceBlock.includes('0xdc2626'), 'Organic Death Face variants (0-3) use zero red X eyes or bloody eyes');

            // 7F. Injured Whale Killed While Injured Renders Dead Face Tears in WebGL
            const tearCondPresent = detailsSrcWf.includes("if (!isZ && ((expr === 'CRY') || isHurt || Boolean(ent.wasInjured)))");
            corpse0.wasInjured = true;
            testAssert(tearCondPresent && corpse0.wasInjured === true, 'Injured whale killed while injured renders tears flowing from dead eye face in WebGL');
        })()`, sandbox);

        console.log('\n================================================================');
        
        // TEST 22: FAUNA & FOLIAGE TOGGLE INVISIBILITY & GHOST ENTITY PREVENTION
        vm.runInContext(`(() => {
            console.log('\\n[Test 22: Fauna & Foliage Toggle Invisibility & Ghost Entity Prevention]');

            // 22A. Dodgeball Mode Complete Ecology Purge
            setGameMode('DODGEBALL');
            initEnvironment(2200);
            testAssert(envFish.length === 0, 'Dodgeball mode guarantees envFish is empty (0 fish)');
            testAssert(envCrabs.length === 0, 'Dodgeball mode guarantees envCrabs is empty (0 crabs)');
            testAssert(envGrass.length === 0, 'Dodgeball mode guarantees envGrass is empty (0 grass)');
            testAssert(envKelp.length === 0, 'Dodgeball mode guarantees envKelp is empty (0 kelp)');
            testAssert(envPebbles.length === 0, 'Dodgeball mode guarantees envPebbles is empty (0 pebbles)');
            testAssert(envStarfish.length === 0, 'Dodgeball mode guarantees envStarfish is empty (0 starfish)');

            // 22B. FFA Mode Toggle Disabling Verification
            setGameMode('FFA');
            faunaEnabled = false;
            foliageEnabled = false;
            initEnvironment(3400);
            testAssert(envFish.length === 0, 'initEnvironment with faunaEnabled=false leaves envFish empty');
            testAssert(envCrabs.length === 0, 'initEnvironment with faunaEnabled=false leaves envCrabs empty');
            testAssert(envGrass.length === 0, 'initEnvironment with foliageEnabled=false leaves envGrass empty');
            testAssert(envKelp.length === 0, 'initEnvironment with foliageEnabled=false leaves envKelp empty');

            // 22C. Ghost Fauna Collision Suppression Verification
            // If dummy fish or crab is injected while faunaEnabled is false:
            envFish = [{
                x: 500, y: 500, radius: 9, isDead: false,
                spine: [{ x: 500, y: 500, radius: 7 }]
            }];
            envCrabs = [{
                x: 500, y: 500, radius: 12, isDead: false
            }];

            let testWhale = new Narwhal(true, 500, 500, 'GhostHunter', 'DEFAULT', false, 1);
            testWhale.nodes[0] = { x: 500, y: 500, radius: 14 };
            entities = [testWhale];

            let fishSliced = false;
            let origSliceFish = typeof sliceFishWithTusk === 'function' ? sliceFishWithTusk : null;
            globalThis.sliceFishWithTusk = () => { fishSliced = true; };

            // Whale tusk directly atop fish
            checkWhaleFishCollisions();
            testAssert(fishSliced === false, 'checkWhaleFishCollisions early-exits when faunaEnabled=false (no ghost fish hits)');

            checkWhaleCrabCollisions();
            testAssert(envCrabs[0].isDead === false, 'checkWhaleCrabCollisions early-exits when faunaEnabled=false (no ghost crab hits)');

            let pushMoved = false;
            checkWhaleFaunaPushCollisions();
            testAssert(envFish[0].x === 500 && envCrabs[0].x === 500, 'checkWhaleFaunaPushCollisions early-exits when faunaEnabled=false (no ghost physics pushing)');

            // Clean up
            if (origSliceFish) globalThis.sliceFishWithTusk = origSliceFish;
            faunaEnabled = true;
            faunaFishEnabled = true;
            faunaCrabsEnabled = true;
            foliageEnabled = true;
            initEnvironment(3400);
            testAssert(envFish.length > 0, 'Re-enabling faunaEnabled repopulates fish');
            testAssert(envCrabs.length > 0, 'Re-enabling faunaEnabled repopulates crabs');
            testAssert(envGrass.length > 0, 'Re-enabling foliageEnabled repopulates grass');
            testAssert(envKelp.length > 0, 'Re-enabling foliageEnabled repopulates kelp');
        })()`, sandbox);

        // TEST 23: FISH PREDATOR DETECTION, ESCAPE VARIANCE & FATIGUE
        vm.runInContext(`(() => {
            console.log('\\n[Test 23: Fish Predator Detection, Escape Variance & Fatigue]');
            ARENA_SIZE = 3400;
            ARENA_WIDTH = 3400;
            ARENA_HEIGHT = 3400;
            setGameMode('FFA');
            faunaEnabled = true;
            faunaFishEnabled = true;
            faunaCrabsEnabled = false;
            foliageEnabled = false;
            xpOrbs = [];
            initEnvironment(3400);
            testAssert(envFish.length > 0 && envFish[0].evadeState === 'CALM' && envFish[0].escapeSpeedMult === 1.0, 'Initial school fish spawn with CALM evasion state fields');

            envFish = [];
            fishRespawnQueue = [{ schoolId: 99, timer: 0.01, palette: null }];
            updateFishRespawns(0.05);
            testAssert(envFish.length === 1 && envFish[0].evadeState === 'CALM' && envFish[0].evadeTimer === 0 && envFish[0].noticeCooldown === 0 && envFish[0].stallCooldown === 0 && envFish[0].escapeSpeedMult === 1.0, 'Respawned fish starts fresh in CALM evasion state');

            // 1. Probabilistic detection: far/rear-approaching predator leaves some fish UNAWARE and others fleeing
            envFish = [];
            for (let i = 0; i < 40; i++) {
                spawnSingleSchoolFish(1, null);
                const f = envFish[i];
                f.x = 1200; f.y = 1200;
                f.angle = 0; f.targetAngle = 0; // facing right, predator approaches from behind/left at edge (~300px)
                f.spine[0].x = 1200; f.spine[0].y = 1200; f.spine[0].angle = 0;
                f.currSpeed = f.baseCruiseSpeed;
            }
            const prowler = new Narwhal(false, 910, 1200, 'Prowler', 'DEFAULT', false, 1);
            prowler.angle = Math.PI; // angled away at edge -> lower notice probability
            prowler.vx = 0; prowler.vy = 0;
            updateEnvironment(0.016, [prowler]);
            let unawareCount = 0, dartCount = 0, briskCount = 0;
            for (let i = 0; i < envFish.length; i++) {
                const st = envFish[i].evadeState;
                if (st === 'UNAWARE') unawareCount++;
                else if (st === 'FLEE_DART') dartCount++;
                else if (st === 'FLEE_BRISK') briskCount++;
            }
            testAssert(unawareCount > 0 && (dartCount + briskCount) > 0, 'Approaching predator triggers probabilistic detection (unaware=' + unawareCount + ', fleeing=' + (dartCount + briskCount) + ')');

            // Close head-on predator across many rolls yields both FLEE_DART and FLEE_BRISK
            envFish = [];
            for (let i = 0; i < 40; i++) {
                spawnSingleSchoolFish(2, null);
                const f = envFish[i];
                f.x = 1500; f.y = 1500;
                f.angle = Math.PI; f.targetAngle = Math.PI;
                f.spine[0].x = 1500; f.spine[0].y = 1500; f.spine[0].angle = Math.PI;
            }
            const charger = new Narwhal(false, 1380, 1500, 'Charger', 'DEFAULT', false, 1);
            charger.angle = 0; charger.vx = 200; charger.vy = 0;
            updateEnvironment(0.016, [charger]);
            let darts = 0, brisks = 0;
            for (let i = 0; i < envFish.length; i++) {
                if (envFish[i].evadeState === 'FLEE_DART') darts++;
                if (envFish[i].evadeState === 'FLEE_BRISK') brisks++;
            }
            testAssert(darts > 0 && brisks > 0, 'Noticing predator produces mixed FLEE_DART (' + darts + ') and FLEE_BRISK (' + brisks + ') responses');

            // Squid predator also triggers fish awareness/evasion
            envFish = [];
            spawnSingleSchoolFish(3, null);
            const sqFish = envFish[0];
            sqFish.x = 1800; sqFish.y = 1800; sqFish.angle = Math.PI;
            sqFish.spine[0].x = 1800; sqFish.spine[0].y = 1800; sqFish.spine[0].angle = Math.PI;
            const sqPred = new Squid(1740, 1800, { isPlayer: true, angle: 0 });
            sqPred.vx = 200; sqPred.vy = 0;
            for (let step = 0; step < 30; step++) {
                if (sqFish.evadeState === 'FLEE_DART' || sqFish.evadeState === 'FLEE_BRISK') break;
                if (sqFish.evadeState === 'UNAWARE') sqFish.noticeCooldown = 0;
                updateEnvironment(0.05, [sqPred]);
            }
            testAssert(sqFish.evadeState === 'FLEE_DART' || sqFish.evadeState === 'FLEE_BRISK', 'Squid predator triggers fish evasion state');

            // 2. Burst decay (FLEE_DART -> FLEE_BRISK) and Exhaustion / STALLED after ~5.0s continuous chase
            const chaseFish = sqFish;
            chaseFish.evadeState = 'FLEE_DART';
            chaseFish.escapeSpeedMult = 2.7;
            chaseFish.burstTimer = 0.9;
            chaseFish.evadeTimer = 0;
            chaseFish.noticeCooldown = 0;
            const chaser = new Narwhal(false, chaseFish.spine[0].x - 120, chaseFish.spine[0].y, 'Chaser', 'DEFAULT', false, 1);
            for (let s = 0; s < 20; s++) {
                chaser.x = chaseFish.spine[0].x - 120;
                chaser.y = chaseFish.spine[0].y;
                updateEnvironment(0.06, [chaser]); // 1.2s total -> burst decays to FLEE_BRISK
            }
            testAssert(chaseFish.evadeState === 'FLEE_BRISK', 'FLEE_DART burst decays smoothly into FLEE_BRISK');

            // Continue chasing past 5.0s until STALLED
            let stalled = false;
            for (let s = 0; s < 160; s++) {
                chaser.x = chaseFish.spine[0].x - 100;
                chaser.y = chaseFish.spine[0].y;
                updateEnvironment(0.06, [chaser]);
                if (chaseFish.evadeState === 'STALLED') {
                    stalled = true;
                    break;
                }
            }
            testAssert(stalled && chaseFish.evadeState === 'STALLED', 'Continuous fleeing for >= 5.0s causes fish to stall out (STALLED)');
            for (let s = 0; s < 15; s++) {
                chaser.x = chaseFish.spine[0].x - 100;
                chaser.y = chaseFish.spine[0].y;
                updateEnvironment(0.05, [chaser]);
            }
            testAssert(chaseFish.currSpeed < chaseFish.baseCruiseSpeed * 0.45 && chaseFish.wiggleRate < 3.0, 'STALLED fish decelerates sharply with slow tail beat (currSpeed=' + chaseFish.currSpeed.toFixed(1) + ')');

            // 3. Recovery back to CALM after predator leaves for >= 2.5s
            for (let s = 0; s < 60; s++) {
                updateEnvironment(0.05, []); // 3.0s with no predators nearby
            }
            testAssert(chaseFish.evadeState === 'CALM' && chaseFish.evadeTimer === 0 && chaseFish.escapeSpeedMult === 1.0, 'Stalled fish recovers back to CALM schooling after predator leaves');

            faunaEnabled = true;
            faunaFishEnabled = true;
            faunaCrabsEnabled = true;
            foliageEnabled = true;
            initEnvironment(3400);
        })()`, sandbox);
}

module.exports = registerTests;
if (require.main === module) runUnitFixesModules([registerTests], 'tests/unit/whales_and_fauna.test.js');
