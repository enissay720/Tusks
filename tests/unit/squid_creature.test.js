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

        // 3. Prepared Ink Shooting & Hiding Hooks (Not active yet)
        testAssert(sqA.inkSacCapacity === 100 && sqA.inkSacCharge === 100 && sqA.inkSacIntact === true, 'Squid ink sac state prepared');
        testAssert(sqA.isShootingInk === false && sqA.isHiding === false && sqA.camoAlpha === 1.0, 'Ink shooting and hiding are inactive by default');
        testAssert(sqA.canShootInk() === false && sqA.shootInk() === null && sqA.enterHideState() === false, 'Ink shooting and hiding stubs are safe no-ops');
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
        const lv1OrbNeed = sqDef.getXpForNextLevel();
        for (let oi = 0; oi < lv1OrbNeed; oi++) sqDef.consumeXpOrb();
        testAssert(sqDef.level === 2 && sqDef.scale > 0.9, 'Squid levels up via consumeXpOrb and grows larger');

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
        entities = [];

        // 9. Playable Squid Cosmetic, Pulsed Wake Locomotion (~0.8x Whale Distance), Level Scaling & LMB Dash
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
        testAssert(player.maxCharges >= 1 && player.chargeMeter >= 1.0, 'Playable Squid has dash square charge state');

        // Dash on LMB press
        isInputDashing = true;
        const preDashSpd = Math.hypot(player.vx, player.vy);
        camera.x = 0; camera.y = 0;
        mouse.x = player.x + 500; mouse.y = player.y;
        player.angle = 0;
        player.update(0.016, 0, 10000, []);
        const postDashSpd = Math.hypot(player.vx, player.vy);
        testAssert(player.isDashing === true && player.chargeMeter < 1.0 && postDashSpd > preDashSpd + 200, 'Pressing LMB triggers Squid dash, consumes dash square charge, and accelerates forward');
        isInputDashing = false;

        // Switching back to ORGANIC restores Narwhal cleanly
        applyPlayerModel('ORGANIC');
        testAssert(player && !player.isSquid && player instanceof Narwhal && player.level === 4 && player.xp === 3, 'Switching back from SQUID to ORGANIC restores Narwhal cleanly');

        // Pulsed wake locomotion (~1s burst, slow between strokes, ~0.8x whale distance across levels)
        const measureTravel = (ent, durationSec) => {
            const dt = 1 / 60;
            const steps = Math.round(durationSec / dt);
            const startX = ent.x;
            let minSpd = Infinity;
            let maxSpd = 0;
            camera.x = 0; camera.y = 0;
            for (let i = 0; i < steps; i++) {
                mouse.x = ent.x + 2000;
                mouse.y = ent.y;
                ent.update(dt, i * dt, 3400, []);
                if (i >= 60) {
                    const spd = Math.hypot(ent.vx, ent.vy);
                    if (spd < minSpd) minSpd = spd;
                    if (spd > maxSpd) maxSpd = spd;
                }
            }
            return { dist: ent.x - startX, minSpd, maxSpd };
        };

        // Level 1 comparison (smooth ~1.5s wake cycle, 50% weaker surge, ~0.7x whale distance)
        const wLv1 = new Narwhal(true, 400, 1000, 'WhaleLv1', 'DEFAULT', false, 1);
        wLv1.angle = 0; wLv1.targetAngle = 0; wLv1.invulnTimer = 0;
        const sLv1 = new Squid(400, 1200, { isPlayer: true, level: 1, angle: 0 });
        const w1Res = measureTravel(wLv1, 10);
        const s1Res = measureTravel(sLv1, 10);
        const ratioLv1 = s1Res.dist / Math.max(1, w1Res.dist);
        const p1 = Object.assign({}, sLv1._computeLocomotionProfile());
        testAssert(Math.abs((1.0 / p1.pulseFreq) - 1.5) < 0.02, 'Lv1 Squid wake cycle period is ~1.5s (got ' + (1.0 / p1.pulseFreq).toFixed(3) + 's)');
        testAssert(p1.pulseDeltaV < 210, 'Lv1 Squid wake thrust impulse is ~50% weaker & smoother (got ' + p1.pulseDeltaV.toFixed(1) + ')');
        testAssert(s1Res.maxSpd > s1Res.minSpd * 1.45 && s1Res.maxSpd < s1Res.minSpd * 3.5, 'Lv1 Squid locomotion pulses smoothly in wakes without severe spikes');
        testAssert(ratioLv1 >= 0.64 && ratioLv1 <= 0.76, 'Lv1 Squid covers ~0.7x distance of Lv1 whale over 10s (got ' + ratioLv1.toFixed(3) + ')');

        // Level 15 comparison (faster animation & more thrust)
        const wLv15 = new Narwhal(true, 400, 1400, 'WhaleLv15', 'DEFAULT', false, 1);
        wLv15.setLevel(15, true); wLv15.buildInitialSpine(); wLv15.angle = 0; wLv15.targetAngle = 0; wLv15.invulnTimer = 0;
        const sLv15 = new Squid(400, 1600, { isPlayer: true, level: 15, angle: 0 });
        const p15 = Object.assign({}, sLv15._computeLocomotionProfile());
        const w15Res = measureTravel(wLv15, 10);
        const s15Res = measureTravel(sLv15, 10);
        const ratioLv15 = s15Res.dist / Math.max(1, w15Res.dist);
        testAssert(p15.pulseFreq > p1.pulseFreq && p15.pulseDeltaV > p1.pulseDeltaV, 'Higher-level Squid has faster animation pulse frequency and stronger thrust');
        testAssert(s15Res.dist > s1Res.dist, 'Higher-level Squid covers more distance than Lv1 Squid');
        testAssert(ratioLv15 >= 0.64 && ratioLv15 <= 0.76, 'Lv15 Squid covers ~0.7x distance of Lv15 whale over 10s (got ' + ratioLv15.toFixed(3) + ')');

        // Independent arm/tentacle thrusting & dynamic turning animation
        const sqAnim = new Squid(500, 500, { isPlayer: true, level: 3, angle: 0 });
        sqAnim.swimPulsePhase = 0.08;
        for (let i = 0; i < 8; i++) {
            mouse.x = sqAnim.x + 1000; mouse.y = sqAnim.y;
            sqAnim.update(0.016, i * 0.016, 5000, []);
        }
        const armRecoveryAng = sqAnim.arms[0].segments[2].angle;
        sqAnim.swimPulsePhase = 0.30;
        for (let i = 0; i < 10; i++) {
            mouse.x = sqAnim.x + 1000; mouse.y = sqAnim.y;
            sqAnim.update(0.016, i * 0.016, 5000, []);
        }
        const armStrokeAng = sqAnim.arms[0].segments[2].angle;
        testAssert(Math.abs(normalizeAngle(armStrokeAng - armRecoveryAng)) > 0.25, 'Arms flap distinctly between recovery flare and power thrust stroke');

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

        // 10. Squid Arm Grab, Pull to Base, Instant Kill (No Ragdoll) & 0.255s XP Conversion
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
        testAssert(sqGrab._grabState.phase === 'CONSUMING' && Math.abs(sqGrab._grabState.consumeDuration - 0.255) < 1e-6, 'Base touch starts 0.255s XP conversion timer');
        testAssert(xpOrbs.length === 0, 'XP orbs do not spawn before 0.255s conversion finishes');

        // Advance ~0.255s to finish conversion
        for (let step = 0; step < 18; step++) {
            mouse.x = sqGrab.x + 600; mouse.y = sqGrab.y;
            sqGrab.update(0.016, step * 0.016, 5000, []);
        }
        testAssert(sqGrab._grabState.active === false && xpOrbs.length >= 3, 'Grabbed fish converts into XP orbs in ~0.255s at Squid base');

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

        // Restore global state
        applyPlayerModel(origModelType || 'ORGANIC');
        player = origPlayer;
        camera.x = origCamX; camera.y = origCamY;
        mouse.x = origMouseX; mouse.y = origMouseY;
        isInputDashing = origInputDash;
        ragdollPieces = [];
        envSquids = [];
        entities = [];
    })()`, sandbox);
}

module.exports = registerTests;
if (require.main === module) runUnitFixesModules([registerTests], 'tests/unit/squid_creature.test.js');
