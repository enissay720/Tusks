const { runUnitFixesModules } = require('../helpers/vm_harness');

function registerTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;

    console.log('\n[Test: Squid Anatomy, Physics, Severing, Natural Coloration & Ink/Hide Hooks]');
    const settingsUiCode = fs.readFileSync(path.join(rootDir, 'js', 'settings_ui.js'), 'utf8');
    const uiBox = { globalThis: {} };
    uiBox.globalThis = uiBox;
    vm.runInNewContext(settingsUiCode, uiBox);
    const tabsHtml = (typeof uiBox.renderSettingsTabsHtml === 'function') ? uiBox.renderSettingsTabsHtml() : '';
    testAssert(tabsHtml.includes('id="spawnEntityLevelWrap"') && tabsHtml.includes('id="slSpawnEntityLevel"'), 'Spawn menu renders shared Entity Level slider (1-20) for whales and squids');
    testAssert(tabsHtml.includes('id="selPlayerModel"') && tabsHtml.includes('value="SQUID"'), 'Cosmetics tab includes playable Squid option in Player Model selector');
    vm.runInContext(`(() => {
        setGameMode('FFA');
        faunaEnabled = true;
        faunaSquidsEnabled = true;

        // 1. Anatomy & Natural Coloration
        testAssert(typeof Squid === 'function', 'Squid class is defined');
        testAssert(Array.isArray(SQUID_PALETTES) && SQUID_PALETTES.length >= 5, 'SQUID_PALETTES provides natural squid colorations');

        const sqA = new Squid(600, 600, { paletteIndex: 0, scale: 1.0, angle: 0 });
        const sqB = new Squid(900, 600, { paletteIndex: 3, scale: 1.0, angle: 0 });
        testAssert(sqA.palette.mantle !== sqB.palette.mantle, 'Different natural squid palettes produce varied coloration');

        testAssert(sqA.hasFin === true, 'Squid spawns with intact fin');
        testAssert(sqA.mantleNodes.length === 4, 'Squid mantle has 4 severable portions');
        testAssert(sqA.eyes.length === 2, 'Squid main body has 2 eyes');
        testAssert(sqA.arms.length === 5, 'Squid has 5 arms');
        for (let a = 0; a < sqA.arms.length; a++) {
            testAssert(sqA.arms[a].segments.length === 5, 'Arm ' + a + ' has 5 physics segments');
        }
        testAssert(sqA.tentacles.length === 2, 'Squid has 2 tentacles');
        for (let t = 0; t < sqA.tentacles.length; t++) {
            testAssert(sqA.tentacles[t].segments.length === 7, 'Tentacle ' + t + ' has 7 physics segments');
            testAssert(sqA.tentacles[t].hasClub === true && sqA.tentacles[t].segments[6].isClub === true, 'Tentacle ' + t + ' ends with severable main club end part');
        }

        // 2. No AI & Pure Physics (Arms and tentacles do NOT collide with each other)
        testAssert(sqA.hasAI === false, 'Squid has no AI right now');
        const sqIso = new Squid(600, 600, { paletteIndex: 0, scale: 1.0, angle: 0 });
        sqA.arms[0].segments[4].x = 640; sqA.arms[0].segments[4].y = 600;
        sqA.arms[1].segments[4].x = 640; sqA.arms[1].segments[4].y = 600;
        sqA.tentacles[0].segments[6].x = 640; sqA.tentacles[0].segments[6].y = 600;
        sqIso.arms[0].segments[4].x = 640; sqIso.arms[0].segments[4].y = 600;
        sqIso.arms[1].segments[4].x = 900; sqIso.arms[1].segments[4].y = 900;
        sqIso.tentacles[0].segments[6].x = 900; sqIso.tentacles[0].segments[6].y = 900;

        sqA.update(0.016, 0, 3400, []);
        sqIso.update(0.016, 0, 3400, []);
        testAssert(Number.isFinite(sqA.x) && Number.isFinite(sqA.y), 'Squid physics update produces finite coordinates');
        const dArmVsIso = Math.hypot(sqA.arms[0].segments[4].x - sqIso.arms[0].segments[4].x, sqA.arms[0].segments[4].y - sqIso.arms[0].segments[4].y);
        testAssert(dArmVsIso < 1e-9, 'Arms and tentacles do not collide/repel each other');

        // 3. Active Ink Jet Stream & Prepared Hiding Hooks
        testAssert(sqA.inkSacCapacity === 100 && sqA.inkSacCharge === 100 && sqA.inkSacIntact === true, 'Squid ink sac state prepared');
        testAssert(sqA.isShootingInk === false && sqA.isHiding === false && sqA.camoAlpha === 1.0, 'Ink shooting and hiding are inactive by default');
        testAssert(sqA.canShootInk() === true && sqA.ink === 1.0 && sqA.inkState === 'IDLE' && sqA.enterHideState() === false, 'Forward idle squid can shoot ink and hide stub remains deferred');
        testAssert(Number.isFinite(sqA.inkSiphonSocket.x) && Number.isFinite(sqA.inkSiphonSocket.y), 'Ink siphon socket transform is tracked');

        // 4. Fin & Sub-lethal Mantle Severing + Tentacle Club & Arm Severing
        ragdollPieces = [];
        envSquids = [sqA];
        const dummyAttacker = { angle: 0.4, vx: 400, vy: 0 };

        const finCut = sliceSquidFin(sqA, dummyAttacker);
        testAssert(finCut === true && sqA.hasFin === false && sqA.isDead === false, 'Fin can be cut independently while squid survives');
        testAssert(ragdollPieces.length === 1 && ragdollPieces[0].isSquidFin === true, 'Severed fin spawns a squid fin ragdoll');

        // Cutting 1 of 4 mantle portions (25% removed) leaves squid alive
        sliceSquidMantle(sqA, 3, dummyAttacker);
        testAssert(sqA.mantleNodes.length === 3 && sqA.isDead === false, 'Mantle portion 4 severed (3 portions remain, squid survives <50% cut)');

        // Tentacle main end part (club) & Arm severing while squid is alive
        const tent0 = sqA.tentacles[0];
        const clubCut = sliceSquidLimb(sqA, tent0, 6, dummyAttacker);
        testAssert(clubCut === true && tent0.segments.length === 6 && tent0.hasClub === false, 'Tentacle main end part (segment 7 club) can be severed');
        const clubRag = ragdollPieces[ragdollPieces.length - 1];
        testAssert(clubRag.isSquidRagdoll === true && clubRag.isSquidTentacle === true && clubRag.hasSquidClub === true, 'Severed tentacle club ragdoll carries club flag');

        const arm0 = sqA.arms[0];
        const armCut = sliceSquidLimb(sqA, arm0, 3, dummyAttacker);
        testAssert(armCut === true && arm0.segments.length === 3, 'Arm segments can be severed cleanly');

        // 5. Lethal >= 50% Mantle Cuts (incremental 3 -> 2, direct 4 -> 2, direct 4 -> 0)
        const ragsBeforeHalfCut = ragdollPieces.length;
        sliceSquidMantle(sqA, 2, dummyAttacker);
        testAssert(sqA.mantleNodes.length === 2 && sqA.isDead === true && envSquids.indexOf(sqA) === -1, 'Cutting a 2nd mantle portion (>=50% total cut off) kills the squid');
        testAssert(ragdollPieces.length === ragsBeforeHalfCut + 2, 'Fatal half-mantle cut spawns both severed mantle ragdoll and dead body ragdoll');

        // Single deep cut at portion 2 (removes portions 2 & 3 -> half of mantle cut off)
        const sqHalf = new Squid(750, 750, { isManual: true, angle: 0 });
        envSquids = [sqHalf];
        ragdollPieces = [];
        sliceSquidMantle(sqHalf, 2, dummyAttacker);
        testAssert(sqHalf.isDead === true && sqHalf.mantleNodes.length === 2 && envSquids.length === 0, 'Single cut removing half the mantle (4 -> 2) kills squid immediately');
        testAssert(ragdollPieces.length === 2 && ragdollPieces[0].isSquidMantle === true && ragdollPieces[0].hasSquidFin === true, 'Direct half-mantle cut detaches 2-portion mantle with fin');
        testAssert(ragdollPieces[1].isSquidBody === true && ragdollPieces[1].squidMantleCount === 2, 'Dead body ragdoll from half-mantle cut retains remaining 2 mantle portions');

        // Full mantle cut at portion 0 (removes all 4 portions -> inkSacIntact = false and kills cleanly)
        const sqFull = new Squid(850, 850, { isManual: true, angle: 0 });
        envSquids = [sqFull];
        ragdollPieces = [];
        sliceSquidMantle(sqFull, 0, dummyAttacker);
        testAssert(sqFull.isDead === true && sqFull.mantleNodes.length === 0 && sqFull.inkSacIntact === false, 'Cutting all 4 mantle portions marks inkSacIntact false and kills squid');
        testAssert(ragdollPieces.length === 2 && ragdollPieces[1].isSquidBody === true && ragdollPieces[1].squidMantleCount === 0, 'Full mantle cut spawns 0-mantle dead body ragdoll cleanly');
        ragdollPieces[1].update(0.016);
        testAssert(Number.isFinite(ragdollPieces[1].nodes[0].x) && Number.isFinite(ragdollPieces[1].squidArms[0].segments[4].x), '0-mantle dead squid body ragdoll simulates finite coordinates');

        // 6. Tusk Collision Detection & Fatal Main Body Kill
        const sqC = new Squid(1200, 1290, { isManual: true, angle: 0 });
        envSquids = [sqC];
        const hunter = new Narwhal(true, 1130, 1200, 'SquidHunter', 'DEFAULT', false, 1);
        hunter.isDashing = true;
        hunter.vx = 500;
        hunter.angle = 0;
        entities = [hunter];

        // Position tentacle 1 club directly at the hunter's actual tusk tip
        const hunterTusk = hunter.getTuskLine();
        const t1Club = sqC.tentacles[1].segments[6];
        t1Club.x = hunterTusk.tipX;
        t1Club.y = hunterTusk.tipY;
        sqC.updateBoundingBox();
        checkWhaleSquidCollisions();
        testAssert(sqC.tentacles[1].hasClub === false && sqC.isDead === false, 'Whale tusk collision severs tentacle club end part');

        // Now kill main body and verify arms & tentacles remain attached and simulated on ragdoll
        killSquidWithTusk(sqC, hunter);
        testAssert(sqC.isDead === true && envSquids.length === 0, 'Main body strike kills squid and removes from envSquids');
        const deadBodyRag = ragdollPieces[ragdollPieces.length - 1];
        testAssert(deadBodyRag.isSquidRagdoll === true && deadBodyRag.isSquidBody === true, 'Killed squid spawns squid main body ragdoll');
        testAssert(Array.isArray(deadBodyRag.squidArms) && deadBodyRag.squidArms.length === 5, 'Dead squid ragdoll preserves all 5 arms');
        testAssert(Array.isArray(deadBodyRag.squidTentacles) && deadBodyRag.squidTentacles.length === 2, 'Dead squid ragdoll preserves both tentacles');
        const initialBodyElev = deadBodyRag.sinkElevation;
        deadBodyRag.update(0.25);
        testAssert(Number.isFinite(deadBodyRag.squidArms[0].segments[4].x) && Number.isFinite(deadBodyRag.squidTentacles[0].segments[6].x), 'Dead squid ragdoll updates attached arms and tentacles physically');
        testAssert(deadBodyRag.sinkElevation < initialBodyElev && deadBodyRag.sinkElevation > 0, 'Squid ragdoll sinkElevation descends smoothly over time');
        for (let step = 0; step < 30; step++) deadBodyRag.update(0.05);
        testAssert(deadBodyRag.hasHitFloor === true && deadBodyRag.sinkElevation === 0, 'Squid ragdoll reaches seabed floor (hasHitFloor = true, sinkElevation = 0)');
        if (typeof PixiRagdollManager !== 'undefined' && typeof PixiRagdollManager.computeSinkTransform === 'function') {
            const topSink = PixiRagdollManager.computeSinkTransform({ isSquidRagdoll: true, sinkElevation: 1.0 }, 1.0);
            const midSink = PixiRagdollManager.computeSinkTransform({ isSquidRagdoll: true, sinkElevation: 0.5 }, 1.0);
            const botSink = PixiRagdollManager.computeSinkTransform({ isSquidRagdoll: true, sinkElevation: 0.0 }, 1.0);
            const whaleMidSink = PixiRagdollManager.computeSinkTransform({ isSquidRagdoll: false, sinkElevation: 0.5 }, 1.0);
            const whaleBotSink = PixiRagdollManager.computeSinkTransform({ isSquidRagdoll: false, sinkElevation: 0.0 }, 1.0);
            testAssert(topSink.zScale === 1.0 && midSink.zScale < 1.0 && Math.abs(botSink.zScale - 0.85) < 1e-6, 'Squid ragdoll zScale shrinks progressively (1.0 -> 0.85) toward ocean floor');
            testAssert(Math.abs(whaleMidSink.zScale - midSink.zScale) < 1e-6 && Math.abs(whaleBotSink.zScale - 0.85) < 1e-6, 'Whale ragdoll falling shrink illusion matches squid (1.0 -> 0.85)');
            testAssert(topSink.shadZScale > midSink.shadZScale && midSink.shadZScale > botSink.shadZScale && Math.abs(botSink.shadZScale - 0.85) < 1e-6, 'Shadow scale shrinks in lockstep with ragdoll');
            testAssert(topSink.offY > midSink.offY && midSink.offY > botSink.offY && botSink.pieceShadAlpha > topSink.pieceShadAlpha, 'Shadow converges inward and darkens on floor contact');
            testAssert(botSink.offX >= 1.5 && botSink.offX <= 2.6 && botSink.offY >= 2.0 && botSink.offY <= 3.2 && whaleBotSink.offY === botSink.offY, 'Floor shadow offsets for both squids and whales are short (~2px) yet clearly visible on seabed');
        }

        // 7. Squid Levels (1..20), Level 1 Default Scale (0.9) & Proportional Size Scaling
        const sqDef = new Squid(400, 400);
        const sqLv1 = new Squid(400, 400, { level: 1 });
        const sqLv10 = new Squid(400, 400, { level: 10 });
        const sqLv20 = new Squid(400, 400, { level: 20 });
        testAssert(sqDef.level === 1 && Math.abs(sqDef.scale - 0.9) < 1e-6, 'Default squid spawns at Level 1 with smallest scale (0.9)');
        testAssert(Math.abs(sqLv1.scale - 0.9) < 1e-6 && sqLv1.radius < sqLv10.radius && sqLv10.radius < sqLv20.radius, 'Squid size scales monotonically with level (1 -> 10 -> 20)');
        testAssert(sqLv20.mantleNodes[0].radius > sqLv1.mantleNodes[0].radius && sqLv20.finSpan > sqLv1.finSpan, 'Mantle and fin scale cleanly with squid level');
        testAssert(sqLv20.arms[0].segments[0].segLen > sqLv1.arms[0].segments[0].segLen && sqLv20.tentacles[0].segments[6].radius > sqLv1.tentacles[0].segments[6].radius, 'Arms and tentacles scale cleanly with squid level');

        // setLevel / consumeXpOrb preserves severed state while rescaling
        sliceSquidFin(sqLv1, dummyAttacker);
        sqLv1.setLevel(12);
        testAssert(sqLv1.level === 12 && sqLv1.hasFin === false && sqLv1.scale > 0.9, 'setLevel updates squid level & size while preserving severed state');
        // Squids do not level up via levelUp() or consumeXpOrb(), while injured player squids can still regrow parts
        const lv1OrbNeed = sqDef.getXpForNextLevel();
        const leveledDirect = sqDef.levelUp();
        for (let oi = 0; oi < lv1OrbNeed * 2; oi++) sqDef.consumeXpOrb();
        testAssert(leveledDirect === false && sqDef.level === 1 && sqDef.xp === 0 && Math.abs(sqDef.scale - 0.9) < 1e-6, 'Squid does not level up via levelUp() or consumeXpOrb()');

        const sqRegrow = new Squid(400, 400, { isPlayer: true });
        sliceSquidFin(sqRegrow, dummyAttacker);
        testAssert(sqRegrow.hasFin === false, 'Player squid loses fin when sliced');
        sqRegrow.consumeXpOrb();
        testAssert(sqRegrow.hasFin === true && sqRegrow.level === 1, 'Injured player squid still regrows missing part via consumeXpOrb without leveling up');

        // Spawn Menu Level Slider & Whale Level Spawning
        entities = [];
        const leveledWhale = new Narwhal(false, 500, 500, 'Lv14Spawn', 'DEFAULT', false, 0);
        leveledWhale.setLevel(14, true);
        leveledWhale.buildInitialSpine();
        testAssert(leveledWhale.level === 14 && leveledWhale.nodes.length >= 13, 'Whale setLevel(14, true) + buildInitialSpine produces level-scaled whale');
        if (typeof spawnBotAt === 'function') {
            const lv14Bot = spawnBotAt(500, 500, 0, true, 14);
            const lv12Zombie = spawnZombieAt(650, 650, true, 12);
            testAssert(lv14Bot && lv14Bot.level === 14 && lv14Bot.nodes.length >= 13, 'Manual whale spawn accepts forced level from Spawn menu');
            testAssert(lv12Zombie && lv12Zombie.level === 12, 'Manual zombie spawn accepts forced level from Spawn menu');
        }
        entities = [];

        // 8. Squids Do Not Spawn Naturally; Manual Spawn Only + Dodgeball Purge
        setGameMode('FFA');
        faunaEnabled = true;
        faunaSquidsEnabled = true;
        initEnvironment(3400);
        testAssert(envSquids.length === 0, 'FFA initEnvironment does NOT spawn squids naturally');

        const manualSq = spawnSquid(500, 500, { isManual: true });
        testAssert(envSquids.length === 1 && envSquids[0] === manualSq, 'Manual spawnSquid spawns squid on demand');

        setGameMode('DODGEBALL');
        initEnvironment(2200);
        testAssert(envSquids.length === 0, 'Dodgeball mode purges envSquids');
        setGameMode('FFA');
        ARENA_SIZE = 3400;
        ARENA_WIDTH = 3400;
        ARENA_HEIGHT = 3400;
        faunaEnabled = true;
        faunaSquidsEnabled = true;
        ragdollPieces = [];
        envSquids = [];
        envFish = [];
        envCrabs = [];
        entities = [];

        // 9. Playable Squid Energy Bar (Robo Fuel Tank Mechanics), Smooth Locomotion & 0.5s LMB Mantle-First Boost
        const origPlayer = player;
        const origCamX = camera.x;
        const origCamY = camera.y;
        const origMouseX = mouse.x;
        const origMouseY = mouse.y;
        const origInputDash = isInputDashing;
        const origModelType = playerModelType;

        player = new Narwhal(true, 600, 600, 'You', 'DEFAULT', false, 1);
        player.setLevel(4, true);
        player.xp = 3;
        entities = [player];
        applyPlayerModel('SQUID');
        testAssert(player && player.isSquid === true && player.isPlayer === true, 'applyPlayerModel("SQUID") converts player into playable Squid');
        testAssert(player.level === 4 && player.xp === 3 && entities.indexOf(player) !== -1, 'Switching to Squid preserves level, XP, and entities registration');
        testAssert(player.maxFuel === 112 && player.fuel === 112 && player.boostDrainRate > 0 && player.dash() === false, 'Playable Squid initializes 1.6x fuel energy bar (112) and disables burst dash()');

        // Press & hold LMB -> 0.5s reorientation flipping mantle end toward cursor, NO fuel drain during turn, then drains once boosting starts
        isInputDashing = true;
        camera.x = 0; camera.y = 0;
        mouse.x = player.x + 800; mouse.y = player.y;
        player.angle = 0;
        player.update(0.016, 0, 10000, []);
        testAssert(player.isDashing === false && player.isBoosting === true && player.isReorienting === true, 'Holding LMB activates boost & 0.5s reorientation without burst dash');
        testAssert(player.fuel === 112 && Math.abs(player.reorientDuration - 0.5) < 1e-6, 'Holding LMB does NOT deplete energy bar during 0.5s turning animation');

        // Finish remaining ~0.484s of 0.5s reorientation (31 * 0.016s = 0.496s total > 0.5s) -> still no drain until reorientation completes
        for (let i = 0; i < 30; i++) {
            mouse.x = player.x + 800; mouse.y = player.y;
            player.update(0.016, (i + 1) * 0.016, 10000, []);
        }
        testAssert(player.isReorienting === true && player.fuel === 112, 'Fuel stays at 112 throughout the 0.5s reorientation turn');
        mouse.x = player.x + 800; mouse.y = player.y;
        player.update(0.016, 31 * 0.016, 10000, []);
        const mantleFaceAngle = normalizeAngle(player.angle + Math.PI);
        testAssert(player.isReorienting === false && Math.abs(mantleFaceAngle) < 0.08, 'After 0.5s reorientation, end of Squid mantle faces cursor (angle + PI ~ 0)');
        // Next tick of actual boosting depletes fuel
        mouse.x = player.x + 800; mouse.y = player.y;
        player.update(0.05, 0.56, 10000, []);
        testAssert(player.fuel < 112, 'Fuel depletes once Squid finishes turning animation and actually starts boosting');

        // Release LMB -> boost stops, energy bar stays visible & recharges, then fades out 1.0s after reaching 100% with no LMB
        isInputDashing = false;
        const fuelBeforeRech = player.fuel;
        player.update(0.1, 0.6, 10000, []);
        testAssert(player.isBoosting === false && player.fuel > fuelBeforeRech && player.tankFade > 0.9, 'Releasing LMB stops boosting and recharges energy bar while keeping it visible');

        // Depleting active boost to 0 locks boost until meter recharges to boostResumeRatio (35%)
        player._mantleBoostActive = true;
        player.isReorienting = false;
        player.isBoostLocked = false;
        player.fuel = 1.0;
        isInputDashing = true;
        mouse.x = player.x + 800; mouse.y = player.y;
        player.update(0.05, 0.7, 10000, []);
        testAssert(player.fuel === 0 && player.isBoostLocked === true && player.isBoosting === false, 'Depleting Squid energy bar to 0 locks boost until threshold recharge');

        // Holding LMB while below 35% threshold stays locked; unlocks once meter reaches 35%
        player.fuel = player.maxFuel * 0.25;
        player.update(0.05, 0.75, 10000, []);
        testAssert(player.isBoostLocked === true && player.isBoosting === false, 'Boost remains locked while below 35% threshold line');
        player.fuel = player.maxFuel * 0.36;
        player.update(0.05, 0.80, 10000, []);
        testAssert(player.isBoostLocked === false && player.isBoosting === true, 'Boost unlocks and activates once meter reaches 35% threshold line');

        // Fades after 1.0s of recharging to 100% and no LMB
        isInputDashing = false;
        player.fuel = player.maxFuel;
        player.isBoostLocked = false;
        player.isBoosting = false;
        player.isReorienting = false;
        player._mantleBoostActive = false;
        player.boostIdleTimer = 0;
        player.tankFade = 1.0;
        for (let i = 0; i < 10; i++) player.update(0.09, 0.9 + i * 0.09, 10000, []);
        testAssert(player.tankFade === 1.0, 'Squid boost bar remains visible during the first 1.0s at 100% with no LMB');
        for (let i = 0; i < 6; i++) player.update(0.08, 1.8 + i * 0.08, 10000, []);
        testAssert(player.tankFade < 0.9, 'Squid boost bar fades out after 1.0s at 100% with no LMB');
        player.tankFade = 1.0;
        player.boostIdleTimer = 0;

        // Switching back to ORGANIC restores Narwhal cleanly
        applyPlayerModel('ORGANIC');
        testAssert(player && !player.isSquid && player instanceof Narwhal && player.level === 4 && player.xp === 3, 'Switching back from SQUID to ORGANIC restores Narwhal cleanly');

        // Smooth normal locomotion (same ~0.7x whale distance, smooth rate) vs 50% faster wake-paddling boost
        const measureTravel = (ent, durationSec, holdBoost) => {
            const dt = 1 / 60;
            const steps = Math.round(durationSec / dt);
            const startX = ent.x;
            let minSpd = Infinity;
            let maxSpd = 0;
            const origDashFlag = isInputDashing;
            isInputDashing = Boolean(holdBoost);
            camera.x = 0; camera.y = 0;
            for (let i = 0; i < steps; i++) {
                if (holdBoost && ent.isSquid) {
                    ent.fuel = ent.maxFuel; // Hold infinite fuel for steady-state boost speed comparison
                    ent.boostLockoutTimer = 0;
                }
                mouse.x = ent.x + 2000;
                mouse.y = ent.y;
                ent.update(dt, i * dt, 10000, []);
                if (i >= 180) {
                    const spd = Math.hypot(ent.vx, ent.vy);
                    if (spd < minSpd) minSpd = spd;
                    if (spd > maxSpd) maxSpd = spd;
                }
            }
            isInputDashing = origDashFlag;
            return { dist: ent.x - startX, minSpd, maxSpd };
        };

        // Level 1 comparison (very subtle wakes on normal locomotion at ~0.7x whale distance)
        const wLv1 = new Narwhal(true, 400, 1000, 'WhaleLv1', 'DEFAULT', false, 1);
        wLv1.angle = 0; wLv1.targetAngle = 0; wLv1.invulnTimer = 0;
        const sLv1 = new Squid(400, 1200, { isPlayer: true, level: 1, angle: 0 });
        const w1Res = measureTravel(wLv1, 10, false);
        const s1Res = measureTravel(sLv1, 10, false);
        const ratioLv1 = s1Res.dist / Math.max(1, w1Res.dist);
        const p1 = Object.assign({}, sLv1._computeLocomotionProfile());
        const normSpread = s1Res.maxSpd - s1Res.minSpd;
        testAssert(normSpread >= 5.0 && normSpread <= 28.0, 'Lv1 Squid normal locomotion has very subtle wakes (spread=' + normSpread.toFixed(2) + ')');
        testAssert(ratioLv1 >= 0.64 && ratioLv1 <= 0.76, 'Lv1 Squid normal locomotion covers ~0.7x distance of Lv1 whale over 10s (got ' + ratioLv1.toFixed(3) + ')');

        // Boosting Lv1 Squid uses twice-as-frequent jet-propulsion wakes (~0.75s cycle) with no speed cap and 50% stronger thrust
        const sLv1Boost = new Squid(400, 1200, { isPlayer: true, level: 1, angle: 0 });
        const s1BoostRes = measureTravel(sLv1Boost, 10, true);
        const boostVsNormalRatio = s1BoostRes.dist / Math.max(1, s1Res.dist);
        const normalAvgSpd = (s1Res.minSpd + s1Res.maxSpd) * 0.5;
        const boostPeakRatio = s1BoostRes.maxSpd / Math.max(1, normalAvgSpd);
        const boostMinRatio = s1BoostRes.minSpd / Math.max(1, normalAvgSpd);
        testAssert(Math.abs(p1.pulseFreq - (2.0 / 1.5)) < 1e-6, 'Lv1 Squid boost wakes are twice as frequent (pulseFreq=' + p1.pulseFreq.toFixed(3) + ' Hz)');
        testAssert(s1BoostRes.maxSpd > s1BoostRes.minSpd * 1.40 && boostMinRatio > 2.0, 'Boosting Squid delivers strong momentum pushes that carry over smoothly (maxSpd=' + s1BoostRes.maxSpd.toFixed(1) + ', minSpd=' + s1BoostRes.minSpd.toFixed(1) + ')');
        testAssert(boostPeakRatio > 3.1 && p1.boostMaxSpeed === Infinity, 'Boost has no speed cap and reaches >3.1x base speed with 50% stronger thrusts (got ' + boostPeakRatio.toFixed(3) + 'x)');
        testAssert(boostVsNormalRatio >= 2.50, 'Boosting Squid maintains high uncapped average speed across smooth wakes (got ' + boostVsNormalRatio.toFixed(3) + 'x)');

        // Level 15 comparison (faster animation & scales distance cleanly)
        const wLv15 = new Narwhal(true, 400, 1400, 'WhaleLv15', 'DEFAULT', false, 1);
        wLv15.setLevel(15, true); wLv15.buildInitialSpine(); wLv15.angle = 0; wLv15.targetAngle = 0; wLv15.invulnTimer = 0;
        const sLv15 = new Squid(400, 1600, { isPlayer: true, level: 15, angle: 0 });
        const p15 = Object.assign({}, sLv15._computeLocomotionProfile());
        const w15Res = measureTravel(wLv15, 10, false);
        const s15Res = measureTravel(sLv15, 10, false);
        const ratioLv15 = s15Res.dist / Math.max(1, w15Res.dist);
        testAssert(p15.normalAnimFreq > p1.normalAnimFreq && p15.targetAvgSpeed > p1.targetAvgSpeed, 'Higher-level Squid has faster locomotion animation and higher speed');
        testAssert(s15Res.dist > s1Res.dist, 'Higher-level Squid covers more distance than Lv1 Squid');
        testAssert(ratioLv15 >= 0.64 && ratioLv15 <= 0.76, 'Lv15 Squid covers ~0.7x distance of Lv15 whale over 10s (got ' + ratioLv15.toFixed(3) + ')');

        // Normal locomotion animation vs Boost wake paddling animation vs 0.5s Reorientation animation
        const sqAnim = new Squid(500, 500, { isPlayer: true, level: 3, angle: 0 });
        isInputDashing = false;
        sqAnim._normalSwimPhase = 0.25;
        for (let i = 0; i < 6; i++) {
            mouse.x = sqAnim.x + 1000; mouse.y = sqAnim.y;
            sqAnim.update(0.016, i * 0.016, 5000, []);
        }
        const armNormA = sqAnim.arms[0].segments[2].angle;
        sqAnim._normalSwimPhase = 0.75;
        for (let i = 0; i < 10; i++) {
            mouse.x = sqAnim.x + 1000; mouse.y = sqAnim.y;
            sqAnim.update(0.016, i * 0.016, 5000, []);
        }
        const armNormB = sqAnim.arms[0].segments[2].angle;
        testAssert(Math.abs(normalizeAngle(armNormB - armNormA)) > 0.12, 'Normal squid locomotion animates arms smoothly across its cycle');

        // Boost jet-propulsion thrust animation (arms flare outward on intake, then snap inward along trailing jet)
        const sqBoostAnim = new Squid(500, 500, { isPlayer: true, level: 3, angle: Math.PI });
        sqBoostAnim._mantleBoostActive = true;
        sqBoostAnim.isReorienting = false;
        sqBoostAnim.swimPulsePhase = 0.04;
        isInputDashing = true;
        for (let i = 0; i < 7; i++) {
            mouse.x = sqBoostAnim.x + 1000; mouse.y = sqBoostAnim.y;
            sqBoostAnim.update(0.016, i * 0.016, 5000, []);
        }
        const armBoostRecovery = sqBoostAnim.arms[0].segments[2].angle;
        const relRecovery = Math.abs(normalizeAngle(armBoostRecovery - sqBoostAnim.angle));
        sqBoostAnim.swimPulsePhase = 0.25;
        for (let i = 0; i < 11; i++) {
            mouse.x = sqBoostAnim.x + 1000; mouse.y = sqBoostAnim.y;
            sqBoostAnim.update(0.016, i * 0.016, 5000, []);
        }
        const armBoostStroke = sqBoostAnim.arms[0].segments[2].angle;
        const relStroke = Math.abs(normalizeAngle(armBoostStroke - sqBoostAnim.angle));
        isInputDashing = false;
        testAssert(Math.abs(normalizeAngle(armBoostStroke - armBoostRecovery)) > 0.35 && relStroke < relRecovery - 0.30, 'Jet propulsion snaps appendages inward toward trailing jet stream from intake flare (relRecovery=' + relRecovery.toFixed(2) + ', relStroke=' + relStroke.toFixed(2) + ')');

        // Squid rectangular energy bar HUD rendering (PixiEntityManager)
        if (typeof PixiEntityManager === 'function') {
            const hudCalls = [];
            const mockGfx = {
                visible: true,
                clear() {},
                lineStyle(w, c, a) { hudCalls.push({ op: 'lineStyle', w, c, a }); },
                beginFill(c, a) { hudCalls.push({ op: 'beginFill', c, a }); },
                endFill() {},
                drawRect(x, y, w, h) { hudCalls.push({ op: 'rect', x, y, w, h }); },
                drawRoundedRect(x, y, w, h, r) { hudCalls.push({ op: 'roundRect', x, y, w, h, r }); },
                drawPolygon(pts) { hudCalls.push({ op: 'poly', len: pts ? pts.length : 0 }); },
                moveTo(x, y) { hudCalls.push({ op: 'moveTo', x, y }); },
                lineTo(x, y) { hudCalls.push({ op: 'lineTo', x, y }); },
                drawCircle() {}
            };
            const emSq = new PixiEntityManager(null, null, null, null, 1);
            emSq.hudGraphics = mockGfx;
            const sqHud = new Squid(700, 700, { isPlayer: true, level: 1, angle: 0 });
            sqHud.tankFade = 1.0;
            sqHud.inkBarFade = 1.0;
            entities = [sqHud];
            emSq.updateWhales({ x: sqHud.x - 960, y: sqHud.y - 540 }, 1920, 1080);
            const inkBarRect = hudCalls.find(c => c.op === 'rect' && c.x > sqHud.x && Math.abs(c.w - 12.6) < 0.05 && Math.abs(c.h - 39.6) < 0.05);
            const pairedBoostBarRect = hudCalls.find(c => c.op === 'rect' && c.w === 6 && c.h === 44);
            const hasIndigoInkFill85 = hudCalls.some(c => c.op === 'beginFill' && c.c === 0x070312 && Math.abs(c.a - 0.85) < 1e-6);
            const hasStructure90 = hudCalls.some(c => c.op === 'beginFill' && c.c === 0x111827 && Math.abs(c.a - 0.90) < 1e-6) &&
                hudCalls.some(c => c.op === 'lineStyle' && c.c === 0x000000 && Math.abs(c.a - 0.90) < 1e-6);
            const hasInkElbowHose = hudCalls.some(c => c.op === 'poly' && c.len > 10) &&
                hudCalls.some(c => c.op === 'beginFill' && c.c === 0x0f172a && Math.abs(c.a - 0.90) < 1e-6);
            const hasDashSquare = hudCalls.some(c => c.op === 'rect' && c.w === 10 && c.h === 10);
            const hasRoboRoundTank = hudCalls.some(c => c.op === 'roundRect' && c.h === 38);
            const has90OpacityFill = hudCalls.some(c => c.op === 'beginFill' && c.c === 0xffffff && Math.abs(c.a - 0.90) < 1e-6);
            const boostX = pairedBoostBarRect ? pairedBoostBarRect.x : -1;
            const fullHasNoBoostThreshLine = !hudCalls.some(c => c.op === 'moveTo' && Math.abs(c.x - boostX) < 0.05);
            testAssert(Boolean(inkBarRect && pairedBoostBarRect) && pairedBoostBarRect.x > (inkBarRect.x + inkBarRect.w) && hasIndigoInkFill85 && hasStructure90 && hasInkElbowHose && !hasDashSquare && !hasRoboRoundTank, 'Squid renders Ink bar (12.6x39.6) with dashing bar positioned to its right');
            testAssert(has90OpacityFill && fullHasNoBoostThreshLine, 'Squid boost bar renders at 90% opacity and hides threshold line at 100%');

            // Recharging / locked boost & recharging ink shimmer + peristaltic hose flow + solo dock & dead hide check
            hudCalls.length = 0;
            sqHud.fuel = sqHud.maxFuel * 0.20;
            sqHud.isBoostLocked = true;
            sqHud.boostLockoutTimer = 1.5;
            sqHud.ink = 0.45;
            sqHud._inkDisplayRatio = 0.45;
            sqHud._inkRechargePhase = 0.35;
            sqHud._inkFlowDir = 1;
            sqHud._inkFlowPhase = 0.40;
            emSq.updateWhales({ x: sqHud.x - 960, y: sqHud.y - 540 }, 1920, 1080);
            const hasSemiTransBg = hudCalls.some(c => c.op === 'beginFill' && c.c === 0x4b5563 && c.a > 0.2 && c.a < 0.45);
            const noFlashOutline = !hudCalls.some(c => c.op === 'lineStyle' && (c.c === 0xef4444 || c.c === 0xfacc15));
            const expectedLineY = sqHud.y - 22 + 44 * (1 - 0.35);
            const hasThreshLine = hudCalls.some(c => c.op === 'moveTo' && Math.abs(c.x - boostX) < 0.05 && Math.abs(c.y - expectedLineY) < 0.1) &&
                hudCalls.some(c => c.op === 'lineStyle' && c.w === 1.0);
            const hasInkRechargeShimmer = hudCalls.some(c => c.op === 'beginFill' && c.c === 0x581c87);
            const hasHoseRefillPulse = hudCalls.some(c => c.op === 'lineStyle' && c.c === 0x7e22ce && Math.abs(c.a - 0.90 * 0.85) < 0.02);
            testAssert(hasSemiTransBg && noFlashOutline && hasThreshLine && hasInkRechargeShimmer && hasHoseRefillPulse, 'Recharging Squid shows right-side boost threshold line, rising ink refill bar, and hose peristaltic flow pulse');

            // When ink bar is hidden (dashing bar alone), dashing bar sits at the exact Ink bar X slot (sqHud.x + 36)
            hudCalls.length = 0;
            sqHud.inkBarFade = 0;
            emSq.updateWhales({ x: sqHud.x - 960, y: sqHud.y - 540 }, 1920, 1080);
            const soloBoostBarRect = hudCalls.find(c => c.op === 'rect' && c.w === 6 && c.h === 44);
            const soloHasNoInkBar = !hudCalls.some(c => c.op === 'rect' && Math.abs(c.w - 12.6) < 0.05 && Math.abs(c.h - 39.6) < 0.05);
            testAssert(Boolean(soloBoostBarRect) && soloHasNoInkBar && Math.abs(soloBoostBarRect.x - inkBarRect.x) < 1e-6, 'Solo Squid dashing bar aligns to exact Ink bar X position when Ink bar is not rendering');

            hudCalls.length = 0;
            sqHud.inkBarFade = 1.0;
            sqHud.isDead = true;
            emSq.updateWhales({ x: sqHud.x - 960, y: sqHud.y - 540 }, 1920, 1080);
            testAssert(hudCalls.length === 0, 'Both Boost and Ink HUD bars are hidden when Squid is dead');
        }

        // Dynamic turning: left (outside) vs right (inside) appendages articulate asymmetrically
        const sqTurn = new Squid(500, 500, { isPlayer: true, level: 3, angle: 0 });
        for (let i = 0; i < 8; i++) {
            mouse.x = sqTurn.x; mouse.y = sqTurn.y + 800; // hard right turn (+PI/2)
            sqTurn.update(0.016, i * 0.016, 5000, []);
        }
        const leftRel = Math.abs(normalizeAngle(sqTurn.arms[0].segments[4].angle - sqTurn.angle));
        const rightRel = Math.abs(normalizeAngle(sqTurn.arms[4].segments[4].angle - sqTurn.angle));
        const leftTentRel = Math.abs(normalizeAngle(sqTurn.tentacles[0].segments[6].angle - sqTurn.angle));
        const rightTentRel = Math.abs(normalizeAngle(sqTurn.tentacles[1].segments[6].angle - sqTurn.angle));
        testAssert(Math.abs(leftRel - rightRel) > 0.08 || Math.abs(leftTentRel - rightTentRel) > 0.08, 'Dynamic turning articulates left and right arms/tentacles independently');

        // Combat kill & respawn parity for playable Squid
        applyPlayerModel('SQUID');
        const enemyKiller = new Narwhal(false, player.x - 40, player.y, 'Killer', 'DEFAULT', false, 2);
        enemyKiller.isDashing = true;
        entities = [player, enemyKiller];
        ragdollPieces = [];
        killSquidWithTusk(player, enemyKiller);
        testAssert(player.isDead === true && playerHeadRagdoll && playerHeadRagdoll.isSquidBody === true, 'Killing playable Squid sets isDead and tracks playerHeadRagdoll');
        respawnPlayerInPlace();
        testAssert(player && !player.isDead && player.isSquid === true && entities.indexOf(player) !== -1, 'respawnPlayerInPlace respawns player as Squid');

        // 10. Squid Arm Grab, Pull to Base, Instant Kill (No Ragdoll), 30% Slower Eat (~0.364s) & Pre-Grab Primed Arm State
        faunaEnabled = true;
        faunaFishEnabled = true;
        faunaCrabsEnabled = true;
        ragdollPieces = [];
        deadFishCorpses = [];
        xpOrbs = [];
        envCrabs = [];
        envFish = [];

        const sqGrab = new Squid(800, 800, { isPlayer: true, level: 2, angle: 0 });
        const preyFish = {
            x: 848, y: 808, angle: Math.PI, targetAngle: Math.PI,
            radius: 8, segSpacing: 8, baseCruiseSpeed: 50, currSpeed: 50,
            tailPhase: 0, wiggleRate: 5, frightIntensity: 0, isDead: false,
            palette: { head: '#38bdf8', body: '#0284c7', fin: '#0369a1' },
            spine: [
                { x: 848, y: 808, radius: 8, angle: Math.PI },
                { x: 856, y: 808, radius: 7, angle: Math.PI },
                { x: 864, y: 808, radius: 6, angle: Math.PI },
                { x: 872, y: 808, radius: 5, angle: Math.PI }
            ]
        };
        envFish.push(preyFish);

        camera.x = 0; camera.y = 0;
        mouse.x = sqGrab.x + 600; mouse.y = sqGrab.y;
        sqGrab.update(0.016, 0, 5000, []);
        testAssert(sqGrab._grabState.active === true && sqGrab._grabState.phase === 'PULLING' && preyFish._grabbedBySquid === sqGrab, 'Squid arms grab nearby fish and begin pulling');

        const grabStartDist = Math.hypot(preyFish.x - sqGrab.getOralBasePosition().x, preyFish.y - sqGrab.getOralBasePosition().y);
        sqGrab.update(0.032, 0.032, 5000, []);
        if (sqGrab._grabState.phase === 'PULLING') {
            const pulledDist = Math.hypot(preyFish.x - sqGrab.getOralBasePosition().x, preyFish.y - sqGrab.getOralBasePosition().y);
            testAssert(pulledDist < grabStartDist, 'Arms pull grabbed fish toward Squid oral base');
        } else {
            testAssert(sqGrab._grabState.phase === 'CONSUMING', 'Fish pulled all the way to Squid oral base');
        }

        // Advance until fish touches base and enters CONSUMING
        let guardSteps = 0;
        while (sqGrab._grabState.active && sqGrab._grabState.phase === 'PULLING' && guardSteps < 40) {
            mouse.x = sqGrab.x + 600; mouse.y = sqGrab.y;
            sqGrab.update(0.016, guardSteps * 0.016, 5000, []);
            guardSteps++;
        }
        testAssert(preyFish.isDead === true && envFish.length === 0, 'Fish is killed upon touching Squid base');
        testAssert(ragdollPieces.length === 0 && deadFishCorpses.length === 0, 'Squid kill does NOT spawn fauna ragdoll or wait for corpse disintegration');
        testAssert(sqGrab._grabState.phase === 'CONSUMING' && Math.abs(sqGrab._grabState.consumeDuration - (0.255 / 0.7)) < 1e-6, 'Base touch starts 30% slower (~0.364s) XP conversion timer');
        testAssert(xpOrbs.length === 0, 'XP orbs do not spawn before conversion finishes');

        // At 0.288s (18 steps), conversion must NOT be finished yet (30% slower than 0.255s)
        for (let step = 0; step < 18; step++) {
            mouse.x = sqGrab.x + 600; mouse.y = sqGrab.y;
            sqGrab.update(0.016, step * 0.016, 5000, []);
        }
        testAssert(sqGrab._grabState.active === true && sqGrab._grabState.phase === 'CONSUMING' && xpOrbs.length === 0, 'Eat/consume animation is still active at 0.288s (30% slower)');

        // Advance remaining steps (~0.384s total) to finish conversion
        for (let step = 18; step < 25; step++) {
            mouse.x = sqGrab.x + 600; mouse.y = sqGrab.y;
            sqGrab.update(0.016, step * 0.016, 5000, []);
        }
        testAssert(sqGrab._grabState.active === false && xpOrbs.length >= 3, 'Grabbed fish converts into XP orbs after ~0.364s (30% slower) at Squid base');

        // Pre-grab PRIMED arm state: D_grab < d <= D_grab + L_arm smoothly flares & coils arms; relaxes when out of range; skips when no intact arms
        const sqPrime = new Squid(900, 900, { isPlayer: true, level: 2, angle: 0 });
        const sqPrimeBase = sqPrime.getOralBasePosition();
        const grabR = 68 * sqPrime.scale;
        const armL = sqPrime._getMaxIntactArmLength();
        const primeFish = {
            x: sqPrimeBase.x + grabR + armL * 0.55, y: sqPrimeBase.y + 12,
            angle: Math.PI, targetAngle: Math.PI, radius: 8, segSpacing: 8,
            baseCruiseSpeed: 50, currSpeed: 50, tailPhase: 0, wiggleRate: 5,
            frightIntensity: 0, isDead: false,
            spine: [{ x: sqPrimeBase.x + grabR + armL * 0.55, y: sqPrimeBase.y + 12, radius: 8, angle: Math.PI }]
        };
        envFish = [primeFish];
        const idleArm0Ang = sqPrime.arms[0].segments[1].angle;
        for (let step = 0; step < 20; step++) {
            mouse.x = sqPrime.x + 600; mouse.y = sqPrime.y;
            sqPrime.update(0.016, step * 0.016, 5000, []);
        }
        const primedArm0Ang = sqPrime.arms[0].segments[1].angle;
        testAssert(sqPrime._grabState.active === false && sqPrime.primedTarget !== null && sqPrime.armPrimeBlend > 0.85, 'Squid enters PRIMED state smoothly when fauna is between D_grab and D_grab + L_arm');
        testAssert(Math.abs(normalizeAngle(primedArm0Ang - idleArm0Ang)) > 0.15, 'PRIMED state visibly flares & coils arms toward approach target');

        // Move fauna outside D_grab + L_arm -> primedTarget clears and armPrimeBlend relaxes smoothly back to 0
        primeFish.x = sqPrimeBase.x + grabR + armL + 40;
        primeFish.spine[0].x = primeFish.x;
        sqPrime.update(0.016, 0.35, 5000, []);
        const midRelaxBlend = sqPrime.armPrimeBlend;
        testAssert(sqPrime.primedTarget === null && midRelaxBlend > 0 && midRelaxBlend < 0.99, 'Leaving primed zone smoothly relaxes armPrimeBlend instead of snapping');
        for (let step = 0; step < 60; step++) {
            mouse.x = sqPrime.x + 600; mouse.y = sqPrime.y;
            sqPrime.update(0.025, 0.4 + step * 0.025, 5000, []);
        }
        testAssert(sqPrime.armPrimeBlend === 0, 'armPrimeBlend relaxes cleanly back to 0.0 when fauna stays out of range');

        // Guard: no primed animation when Squid has no intact arms
        primeFish.x = sqPrimeBase.x + grabR + armL * 0.5;
        primeFish.spine[0].x = primeFish.x;
        for (let a = 0; a < sqPrime.arms.length; a++) sqPrime.arms[a].segments.length = 0;
        sqPrime.update(0.016, 2.0, 5000, []);
        testAssert(sqPrime.primedTarget === null && sqPrime.armPrimeBlend === 0, 'Squid with no intact arms does NOT enter PRIMED state');
        envFish = [];

        // Verify crabs also get grabbed, killed without ragdoll, and converted to XP in ~0.255s
        xpOrbs = [];
        ragdollPieces = [];
        const preyCrab = {
            x: sqGrab.getOralBasePosition().x + 36, y: sqGrab.getOralBasePosition().y,
            vx: 0, vy: 0, facingAngle: 0, targetFacing: 0, crawlDir: 1,
            color: '#c2410c', size: 12, radius: 12, legPhase: 0, pincerCycle: 0, panicTimer: 0, isDead: false
        };
        envCrabs.push(preyCrab);
        for (let step = 0; step < 45; step++) {
            mouse.x = sqGrab.x + 600; mouse.y = sqGrab.y;
            sqGrab.update(0.016, step * 0.016, 5000, []);
        }
        testAssert(preyCrab.isDead === true && envCrabs.length === 0 && ragdollPieces.length === 0 && xpOrbs.length >= 4, 'Squid grabs nearby crab, pulls to base, kills without ragdoll, and converts to XP in ~0.255s');
        xpOrbs = [];
        envCrabs = [];
        envFish = [];

        // 11. Whale Pupil Tracking & Blinking Parity on Squid
        const sqEye = new Squid(500, 500, { isPlayer: true, level: 2, angle: 0 });
        camera.x = 0; camera.y = 0;
        mouse.x = 500; mouse.y = 900; // Looking straight down (+Y)
        sqEye.update(0.016, 0, 5000, []);
        testAssert(sqEye.pupilOffsetY > 0.8 && Math.abs(sqEye.pupilOffsetX) < 0.25, 'Player Squid pupils track cursor dynamically');

        mouse.x = 900; mouse.y = 500; // Looking right (+X)
        sqEye.update(0.016, 0.016, 5000, []);
        testAssert(sqEye.pupilOffsetX > 0.8 && Math.abs(sqEye.pupilOffsetY) < 0.25, 'Player Squid pupils shift horizontally toward updated cursor');

        // Natural / reflex blinking
        sqEye.triggerReflexBlink(0.16);
        testAssert(sqEye.isBlinking === true && sqEye.blinkDuration === 0.16, 'Squid triggerReflexBlink activates blink cycle');
        sqEye.update(0.08, 0.1, 5000, []);
        testAssert(sqEye.isBlinking === true && sqEye.blinkElapsed > 0, 'Squid blink progresses over dt');
        sqEye.update(0.09, 0.2, 5000, []);
        testAssert(sqEye.isBlinking === false && sqEye.blinkTimer >= 5.0, 'Squid blink completes and resets blinkTimer');

        // Expression helpers (injured / dash)
        testAssert(sqEye.isInjured() === false, 'Intact Squid reports isInjured() === false');
        sqEye.hasFin = false;
        testAssert(sqEye.isInjured() === true, 'Squid with severed fin reports isInjured() === true for CRY eyes');

        // 12. Ink Jet Stream Ability: Input Gating, 0.4s Priming, Velocity Damp, Parted Arms, Pooled Ink Shader & Fallback
        inkParticles = [];
        const sqInk = new Squid(800, 800, { isPlayer: true, level: 2, angle: 0 });
        player = sqInk;
        entities = [sqInk];
        camera.x = 0; camera.y = 0;
        mouse.x = sqInk.x + 600; mouse.y = sqInk.y;

        // Blocked while boosting or still oriented backwards recovering from dash
        isInputDashing = true;
        isInputRetracting = false;
        sqInk.update(0.05, 0, 5000, []);
        testAssert(sqInk.isReorienting === true && sqInk._flippedForDash === true && sqInk.canShootInk() === false, 'canShootInk() is false during mantle-first boost/reorient');

        isInputDashing = false;
        // Simulate mid-boost flipped orientation just released
        sqInk.angle = Math.PI;
        sqInk.targetAngle = 0;
        sqInk._flippedForDash = true;
        isInputRetracting = true;
        sqInk.update(0.016, 0.05, 5000, []);
        testAssert(sqInk.canShootInk() === false && sqInk.inkState === 'IDLE', 'RMB ink waits until dash backward orientation rotates back to default forward');

        // Rotate forward -> RMB enters PRIMING, halts thrust so velocity damps, and parts center/side arms
        for (let r = 0; r < 50 && sqInk._flippedForDash; r++) {
            mouse.x = sqInk.x + 600; mouse.y = sqInk.y;
            sqInk.update(0.025, 0.1 + r * 0.025, 5000, []);
        }
        testAssert(sqInk._flippedForDash === false && sqInk.canShootInk() === true, 'Once forward orientation returns, canShootInk() becomes true');
        isInputRetracting = false;
        for (let st = 0; st < 70; st++) {
            mouse.x = sqInk.x + 600; mouse.y = sqInk.y;
            sqInk.update(0.02, 1.0 + st * 0.02, 5000, []); // settle forward idle appendages cleanly
        }
        sqInk.inkState = 'IDLE';
        sqInk.inkPrimeTimer = 0;
        sqInk.inkPrimeBlend = 0;
        sqInk.vx = 240; sqInk.vy = 0;
        const speedBeforePrime = Math.hypot(sqInk.vx, sqInk.vy);
        isInputRetracting = true;
        for (let p = 0; p < 16; p++) {
            mouse.x = sqInk.x + 600; mouse.y = sqInk.y;
            sqInk.update(0.02, 2.5 + p * 0.02, 5000, []); // 0.32s < 0.4s
        }
        const speedDuringPrime = Math.hypot(sqInk.vx, sqInk.vy);
        const arm1Rel = normalizeAngle(sqInk.arms[1].segments[2].angle - sqInk.angle);
        const arm2Rel = normalizeAngle(sqInk.arms[2].segments[2].angle - sqInk.angle);
        const arm3Rel = normalizeAngle(sqInk.arms[3].segments[2].angle - sqInk.angle);
        testAssert(sqInk.inkState === 'PRIMING' && sqInk.inkPrimeTimer > 0.25 && sqInk.inkPrimeTimer < 0.40 && inkParticles.length === 0, 'During first 0.4s of RMB hold, squid stays in PRIMING without spraying yet');
        testAssert(speedDuringPrime < speedBeforePrime, 'During 0.4s priming, squid stops generating swim thrust so velocity damps naturally');
        testAssert(sqInk.inkPrimeBlend > 0.7 && arm1Rel < -0.80 && arm2Rel > 0.50 && arm3Rel > 0.80, 'Priming sequence parts/flares appendages outward to open central ink channel');

        // Releasing RMB early cancels priming back to IDLE
        isInputRetracting = false;
        sqInk.update(0.016, 1.8, 5000, []);
        testAssert(sqInk.inkState === 'IDLE' && sqInk.inkPrimeTimer === 0 && inkParticles.length === 0, 'Releasing RMB before 0.4s cancels PRIMING cleanly back to IDLE');

        // Complete full 0.4s prime -> transitions to SPRAYING, drains ink, emits rapid ink jet stream forward
        isInputRetracting = true;
        for (let s = 0; s < 35; s++) {
            sqInk.update(0.02, 2.0 + s * 0.02, 5000, []); // 0.70s total
        }
        testAssert(sqInk.inkState === 'SPRAYING' && sqInk.isShootingInk === true && sqInk.ink < 0.96 && inkParticles.length >= 4, 'After 0.4s prime, squid enters SPRAYING, drains ink, and emits rapid ink cloud stream');
        const firstInk = inkParticles.find(p => p.kind === 'cloud') || inkParticles[0];
        const hasStreakDash = inkParticles.some(p => p.kind === 'streak');
        const inkInitRadius = firstInk.radius;
        const inkInitSpd = Math.hypot(firstInk.vx, firstInk.vy);
        testAssert(firstInk.kind === 'cloud' && hasStreakDash && firstInk.vx > 100 && Math.abs(firstInk.y - sqInk.y) < 60, 'Ink jet emits distinct cartoon clouds and nozzle jet streak dashes forward');

        // Triggering LMB boost interrupts ink stream back to IDLE
        isInputDashing = true;
        sqInk.update(0.016, 2.8, 5000, []);
        testAssert(sqInk.inkState === 'IDLE' && sqInk.isShootingInk === false, 'Triggering boost cancels SPRAYING back to IDLE');
        isInputDashing = false;
        isInputRetracting = false;
        sqInk._flippedForDash = false;

        // Ink refills passively in IDLE
        const drainedInk = sqInk.ink;
        for (let rf = 0; rf < 20; rf++) {
            sqInk.update(0.05, 3.0 + rf * 0.05, 5000, []);
        }
        testAssert(sqInk.ink > drainedInk, 'Ink refills passively over time in IDLE');

        // Pooled ink cloud expansion, strong drag deceleration, linger (+0.3-0.7s) & varying fade out (0.5-1.0s)
        testAssert(firstInk.maxLife >= 1.75 && firstInk.maxLife <= 2.70 && firstInk.fadeDur >= 0.50 && firstInk.fadeDur <= 1.0, 'Ink clouds linger 0.3-0.7s longer (1.75-2.70s) with varying 0.5-1.0s fade duration');
        for (let dtStep = 0; dtStep < 27; dtStep++) firstInk.update(0.04); // +1.08s mid-dispersal
        const midSpd = Math.hypot(firstInk.vx, firstInk.vy);
        testAssert(midSpd < inkInitSpd * 0.25 && firstInk.radius >= inkInitRadius * 2.4 && firstInk.alpha > 0, 'Ink puff strongly decelerates via water drag and grows steadily into larger cartoon cloud');
        for (let dtStep = 0; dtStep < 45; dtStep++) firstInk.update(0.04); // fades out by ~2.88s
        testAssert(firstInk.life <= 0 && firstInk.alpha === 0, 'Ink cloud smoothly fades to 0 alpha at end of life');

        inkParticles = [];
        for (let k = 0; k < 210; k++) {
            sqInk.shootInk({ speed: 500 });
        }
        testAssert(inkParticles.length <= 180, 'Ink cloud pool enforces fixed capacity cap by recycling oldest puffs (no unbound arrays)');

        // PixiParticleStreamer: Watery Ink Shader tight filterArea & open-water/FX-off fallback
        if (typeof PixiParticleStreamer === 'function') {
            const hadGlobalPixi = (typeof PIXI !== 'undefined');
            const origPixiRef = hadGlobalPixi ? PIXI : undefined;
            const restoreProps = [];
            const ensureProp = (obj, key, val) => {
                restoreProps.push([obj, key, Object.prototype.hasOwnProperty.call(obj, key), obj[key]]);
                obj[key] = val;
            };
            if (!hadGlobalPixi) {
                globalThis.PIXI = {};
            }
            if (!PIXI.Texture) {
                ensureProp(PIXI, 'Texture', { WHITE: { valid: true } });
            } else if (!PIXI.Texture.WHITE) {
                ensureProp(PIXI.Texture, 'WHITE', { valid: true });
            }
            if (!PIXI.Graphics) {
                ensureProp(PIXI, 'Graphics', function MockGraphics() { return {}; });
            }
            if (typeof PIXI.Container !== 'function') {
                ensureProp(PIXI, 'Container', class MockContainer {
                    constructor() { this.children = []; this.filters = null; this.filterArea = null; this.parent = null; }
                    addChild(c) { this.children.push(c); if (c) c.parent = this; return c; }
                    destroy() { this.children.length = 0; }
                });
            }
            if (typeof PIXI.Sprite !== 'function') {
                ensureProp(PIXI, 'Sprite', class MockSprite {
                    constructor(tex) {
                        this.texture = tex;
                        this.visible = true;
                        this.alpha = 1;
                        this.rotation = 0;
                        this.tint = 0xffffff;
                        this.anchor = { x: 0, y: 0, set(ax, ay) { this.x = ax; this.y = (ay !== undefined ? ay : ax); } };
                        this.position = { x: 0, y: 0, set(px, py) { this.x = px; this.y = py; } };
                        this.scale = { x: 1, y: 1, set(sx, sy) { this.x = sx; this.y = (sy !== undefined ? sy : sx); } };
                    }
                });
            }
            if (typeof PIXI.Filter !== 'function') {
                ensureProp(PIXI, 'Filter', class MockInkFilter {
                    constructor(v, f, u) { this.vertexSrc = v; this.fragmentSrc = f; this.uniforms = u || {}; }
                    destroy() {}
                });
            }
            if (typeof PIXI.Rectangle !== 'function') {
                ensureProp(PIXI, 'Rectangle', class MockInkRect {
                    constructor(x, y, w, h) { this.x = x || 0; this.y = y || 0; this.width = w || 0; this.height = h || 0; }
                });
            }

            const mockLayer = { parent: null, addChild() {}, children: [] };
            const streamer = new PixiParticleStreamer(mockLayer, mockLayer, {}, 1);
            const origWaterFilters = waterFiltersEnabled;
            waterFiltersEnabled = true;
            inkParticles = [spawnInkCloudParticle(500, 500, 100, 0, 12, 2.0)];
            streamer.updateInkParticles({ x: 0, y: 0 }, 1280, 720, -100, 1380, -100, 820);
            const shaderOnActive = Boolean(streamer.inkContainer && streamer.inkContainer.filters && streamer.inkContainer.filterArea && streamer.inkContainer.filterArea.width < 1280);

            waterFiltersEnabled = false;
            streamer.updateInkParticles({ x: 0, y: 0 }, 1280, 720, -100, 1380, -100, 820);
            const fxDisabledFallback = Boolean(streamer.inkContainer && streamer.inkContainer.filters === null && streamer.inkContainer.filterArea === null && streamer.inkSprites[0] && streamer.inkSprites[0].visible === true);

            waterFiltersEnabled = true;
            inkParticles = [];
            streamer.updateInkParticles({ x: 0, y: 0 }, 1280, 720, -100, 1380, -100, 820);
            const openWaterBypass = Boolean(streamer.inkContainer && streamer.inkContainer.filters === null && streamer.inkContainer.filterArea === null);
            waterFiltersEnabled = origWaterFilters;

            testAssert(shaderOnActive, 'PixiParticleStreamer binds tight screen-space filterArea around visible ink clouds when FX shaders enabled');
            testAssert(fxDisabledFallback, 'Disabling FX waterFiltersEnabled cleanly falls back to simple pooled radial sprites without filters');
            testAssert(openWaterBypass, 'Open water with zero visible ink clears filters and filterArea completely');
            streamer.destroy();

            if (!hadGlobalPixi) {
                delete globalThis.PIXI;
            } else {
                for (let rp = restoreProps.length - 1; rp >= 0; rp--) {
                    const [obj, key, hadOwn, prevVal] = restoreProps[rp];
                    if (hadOwn) obj[key] = prevVal;
                    else delete obj[key];
                }
                if (origPixiRef !== PIXI) globalThis.PIXI = origPixiRef;
            }
        }
        inkParticles = [];

        // 13. Ink Segment Splotching, Variations, 4s Hold -> 1s Slide/Dissolve -> Black Blood FX,
        //     Head Inked Status Effect, DefaultAI Focus Loss / Shake-Off, and Pre-Ink Avoidance
        {
            const victim = new Narwhal(false, 1200, 1200, 'InkVictim', 'DEFAULT', false, 0);
            victim.invulnTimer = 0;
            victim.angle = 0;
            victim.targetAngle = 0;
            victim.buildInitialSpine();
            const otherWhale = new Narwhal(false, 1340, 1200, 'OtherTarget', 'DEFAULT', false, 0);
            otherWhale.invulnTimer = 0;
            const inkSquid = new Squid(1020, 1200, { isPlayer: false, level: 2, angle: 0 });
            inkSquid.invulnTimer = 0;
            entities = [victim, otherWhale, inkSquid];
            bloodDroplets = [];

            // Colliding ink cloud on tail segments 7 & 8 splotches ONLY those segments cleanly and varies patterns
            const segA = victim.nodes[7];
            const segB = victim.nodes[8];
            inkParticles = [
                new InkCloudParticle(segA.x, segA.y, 0, 0, 10, 1.5, 'cloud', 0),
                new InkCloudParticle(segB.x, segB.y, 0, 0, 10, 1.5, 'cloud', 1)
            ];
            resolveCollisions();
            testAssert(
                Boolean(victim.inkedSegments[7] && victim.inkedSegments[7].active && victim.inkedSegments[8] && victim.inkedSegments[8].active) &&
                (!victim.inkedSegments[0] || !victim.inkedSegments[0].active) &&
                victim.isInked === false,
                'Ink cloud collision splotches hit body segments cleanly without falsely triggering head-inked status'
            );
            testAssert(
                victim.inkedSegments[7].variant !== victim.inkedSegments[8].variant,
                'Adjacent inked whale segments receive distinct splotch variations'
            );

            // Verify PixiWhaleDetails renders segment ink splotches during hold & 1s slide/dissolve phase
            if (typeof PixiWhaleMeshRenderer === 'function') {
                const detailCalls = [];
                const mkGfx = () => ({
                    visible: false,
                    _hasBodyFxContent: false,
                    _hasFxContent: false,
                    clear() { detailCalls.push('clear'); },
                    lineStyle() {},
                    beginFill(c, a) { detailCalls.push({ op: 'beginFill', c, a }); },
                    endFill() {},
                    drawCircle(x, y, r) { detailCalls.push({ op: 'circle', x, y, r }); },
                    moveTo() {},
                    lineTo() {},
                    quadraticCurveTo() {},
                    bezierCurveTo() {},
                    closePath() {}
                });
                const mockWr = {
                    finFillTexture: null, hatTextures: null, hatZombieTextures: null,
                    glowDiscTexture: null, eyeWhiteTexture: null, eyePupilTexture: null,
                    roboHeadFillTextures: null, roboHeadFrameTextures: null
                };
                if (typeof root !== 'undefined' && typeof _attachPixiWhaleDetails === 'function') {
                    _attachPixiWhaleDetails(PixiWhaleMeshRenderer);
                }
                const mockNg = {
                    bodyFxGfx: mkGfx(), fxGfx: mkGfx(), jerseyGfx: null, jerseyNumSprite: null,
                    blowhole: { visible: false }, tusk: { visible: false }, tuskDecalGfx: null,
                    eyeWL: { visible: false, position: { set() {} }, scale: { set() {} } },
                    eyeWR: { visible: false, position: { set() {} }, scale: { set() {} } },
                    pupL: { visible: false, position: { set() {} }, scale: { set() {} } },
                    pupR: { visible: false, position: { set() {} }, scale: { set() {} } },
                    hatSprite: { visible: false }, stalkGlowSprite: { visible: false },
                    shadWingGfx: null, finLFill: { visible: false }, finLRim: { visible: false },
                    finRFill: { visible: false }, finRRim: { visible: false }
                };
                const workN = victim.nodes.map(n => ({ x: n.x - victim.x, y: n.y - victim.y, radius: n.radius }));
                const tangs = workN.map((n, idx) => {
                    const p = idx > 0 ? workN[idx - 1] : null;
                    const nx = p ? p.x - n.x : 1, ny = p ? p.y - n.y : 0;
                    const l = Math.hypot(nx, ny) || 1;
                    return { tx: nx / l, ty: ny / l };
                });
                PixiWhaleMeshRenderer.prototype._syncBodyDetails.call(mockWr, mockNg, victim, workN, tangs, workN, workN, workN.length, 0x38bdf8);
                const holdCircles = detailCalls.filter(c => c.op === 'circle');
                testAssert(mockNg.bodyFxGfx.visible === true && holdCircles.length >= 6 && detailCalls.some(c => c.op === 'beginFill' && c.c === 0x060310 && Math.abs(c.a - 0.92) < 0.05), 'PixiWhaleDetails draws dark indigo-black ink splotches on inked segments');

                // Mid-slide/dissolve (~4.5s total -> dissolveP = 0.5): blotches shift & fade smoothly
                victim.updateSegmentInk(4.5);
                detailCalls.length = 0;
                PixiWhaleMeshRenderer.prototype._syncBodyDetails.call(mockWr, mockNg, victim, workN, tangs, workN, workN, workN.length, 0x38bdf8);
                const midDissolveFill = detailCalls.find(c => c.op === 'beginFill' && c.c === 0x060310);
                testAssert(victim.inkedSegments[7].holdTimer === 0 && victim.inkedSegments[7].dissolveTimer > 0.4 && Boolean(midDissolveFill && midDissolveFill.a < 0.65), 'After 4s hold, ink enters 1s slide-off & dissolve animation with fading opacity');

                // Finishing the 1s dissolve (total >= 5.0s) clears ink and emits black blood FX
                bloodDroplets = [];
                victim.updateSegmentInk(0.6);
                const hasBlackBlood = bloodDroplets.length >= 6 && bloodDroplets.every(d => d && (d.color === '#09090b' || d.color === '#0f0714' || d.color === '#171717'));
                testAssert(!victim.inkedSegments[7].active && !victim.inkedSegments[8].active && hasBlackBlood, 'Completing the 1s ink slide/dissolve clears splotches and creates black blood FX');
            }

            // Head Inked Status Effect + DefaultAI focus loss & side-to-side shake-off
            victim.aiTarget = inkSquid;
            victim.aiState = 1;
            const headNode = victim.nodes[0];
            inkParticles = [new InkCloudParticle(headNode.x, headNode.y, 0, 0, 12, 1.5, 'cloud', 0)];
            resolveCollisions();
            testAssert(victim.isInked === true && victim.inkedTimer > 4.9 && victim.aiTarget === null && victim.aiState === 0, 'Head ink collision applies inked status effect and drops DefaultAI target focus');
            testAssert(victim.canSense(inkSquid) === false && victim.canSense(otherWhale) === false, 'Inked whale loses sensing of squids and all other entities while head is inked');

            const shakeAngles = [];
            for (let f = 0; f < 45; f++) {
                victim.updateAI(0.016);
                shakeAngles.push(victim.targetAngle);
            }
            let minAngDelta = Infinity, maxAngDelta = -Infinity;
            for (let i = 0; i < shakeAngles.length; i++) {
                const d = normalizeAngle(shakeAngles[i] - (victim._inkShakeBaseAngle || 0));
                if (d < minAngDelta) minAngDelta = d;
                if (d > maxAngDelta) maxAngDelta = d;
            }
            testAssert(victim.aiTarget === null && maxAngDelta > 0.45 && minAngDelta < -0.45, 'Inked DefaultAI swims around without targeting anyone and turns side to side to shake ink off');

            // Clearing head ink restores normal sensing and AI targeting
            victim.updateSegmentInk(5.2);
            testAssert(victim.isInked === false && victim.inkedTimer === 0 && victim.canSense(otherWhale) === true, 'Clearing head ink after 4s hold + 1s slide/dissolve removes inked status effect');

            // Pre-ink Avoidance: DefaultAI noticing a priming squid (inkState === PRIMING)
            const scout = new Narwhal(false, 1260, 1200, 'InkScout', 'DEFAULT', false, 0);
            scout.invulnTimer = 0;
            scout.angle = Math.PI; // Facing directly toward the priming squid
            scout.targetAngle = Math.PI;
            scout.aiTarget = inkSquid;
            scout.dashWindupTimer = 0.12;
            inkSquid.x = 1000; inkSquid.y = 1200; inkSquid.angle = 0;
            inkSquid.prepareInkSiphonTransform();
            inkSquid.inkState = 'PRIMING';
            inkSquid._inkPrimeSeq = 1;
            entities = [scout, inkSquid];

            // Verify 0% roll does not evade and consumes that sequence roll once
            const missed = AIDefault.checkSquidInkAvoidance(scout, 0.016, { chance: 0.0 });
            const dupRoll = AIDefault.checkSquidInkAvoidance(scout, 0.016, { chance: 1.0 });
            // Advance to next prime sequence and verify successful detection turns head / course-corrects
            inkSquid._inkPrimeSeq = 2;
            const noticed = AIDefault.checkSquidInkAvoidance(scout, 0.016, { chance: 1.0 });
            const turnedAwayFromSquid = Math.abs(normalizeAngle(scout.targetAngle - 0)) < 1.1; // Heading away from squid (+x) instead of PI (-x)
            testAssert(missed === false && dupRoll === false && noticed === true && turnedAwayFromSquid && scout.dashWindupTimer === 0, 'DefaultAI rolls once per squid prime windup and turns head around / cancels lunge when noticing imminent ink');
        }

        // Restore global state
        applyPlayerModel(origModelType || 'ORGANIC');
        player = origPlayer;
        camera.x = origCamX; camera.y = origCamY;
        mouse.x = origMouseX; mouse.y = origMouseY;
        isInputDashing = origInputDash;
        isInputRetracting = false;
        inkParticles = [];
        ragdollPieces = [];
        envSquids = [];
        envFish = [];
        envCrabs = [];
        entities = [];
    })()`, sandbox);
}

module.exports = registerTests;
if (require.main === module) runUnitFixesModules([registerTests], 'tests/unit/squid_creature.test.js');
