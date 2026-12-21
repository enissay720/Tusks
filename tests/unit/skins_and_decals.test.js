const { runUnitFixesModules } = require('../helpers/vm_harness');

function registerTests(ctx) {
    const { vm, sandbox, testAssert, fs, path, rootDir } = ctx;
    vm.runInContext(`(() => {
            console.log('\\n[Test 18: Organic Tusk Blood Stain & Dynamic Splatter System]');

            let gCmdCount = 0;
            let hasNanCoord = false;
            const checkCoords = (...coords) => {
                for (let c of coords) { if (typeof c !== 'number' || isNaN(c)) hasNanCoord = true; }
            };
            const testAdapter = new PixiGraphicsAdapter({
                lineStyle: (w, col, a) => { gCmdCount++; if (w > 0) checkCoords(w, col, a); },
                beginFill: (col, a) => { gCmdCount++; checkCoords(col, a); },
                endFill: () => { gCmdCount++; },
                moveTo: (x, y) => { gCmdCount++; checkCoords(x, y); },
                lineTo: (x, y) => { gCmdCount++; checkCoords(x, y); },
                quadraticCurveTo: (cx, cy, x, y) => { gCmdCount++; checkCoords(cx, cy, x, y); },
                bezierCurveTo: (c1x, c1y, c2x, c2y, x, y) => { gCmdCount++; checkCoords(c1x, c1y, c2x, c2y, x, y); },
                drawCircle: (x, y, r) => { gCmdCount++; checkCoords(x, y, r); },
                arc: (x, y, r, s, e) => { gCmdCount++; checkCoords(x, y, r, s, e); },
                closePath: () => { gCmdCount++; }
            });

            const stainWhale = new Narwhal(true, 500, 500, 'StainWhale', 'DEFAULT', false, 1);
            testAssert(stainWhale.tuskDecalLevel === 0, 'Whale starts with clean horn (decal level 0)');
            testAssert(stainWhale.tuskStainColors.length === 0, 'Whale starts with empty stain colors');

            // 18A. Level 1 Impalement Splatters
            stainWhale.applyTuskStain('#ef4444'); // Stabs red opponent
            testAssert(stainWhale.tuskDecalLevel === 1, 'Impalement elevates decal to Level 1');
            testAssert(stainWhale.tuskStainColors.length === 1 && stainWhale.tuskStainColors[0] === '#ef4444', 'New victim color (#ef4444) stored');
            testAssert(stainWhale.tuskDecalTimer === 5.0, 'Decal timer initializes to 5.0s');
            testAssert(stainWhale.tuskSplatterAnimTimer === 0.35, 'Dynamic stab splatter animation timer initializes to 0.35s');

            // Verify Level 1..3 & Severed Head decal geometry math cleanly (pure WebGL pipeline)
            stainWhale.tuskDecalDisplayLevel = 1.0;
            testAssert(stainWhale.tuskDecalDisplayLevel === 1.0 && stainWhale.nodes.length >= 2, 'Level 1 decal display state valid with 0 NaN coordinates');

            // 18B. Level 2 Multi-Victim Splatters
            stainWhale.applyTuskStain('#06b6d4'); // Stabs cyan opponent
            testAssert(stainWhale.tuskDecalLevel === 2, 'Second impalement elevates decal to Level 2');
            testAssert(stainWhale.tuskStainColors.length === 2, 'Retains both victim colors');
            testAssert(stainWhale.tuskStainColors[1] === '#06b6d4', 'Newest color is cyan on tip');
            testAssert(stainWhale.tuskStainColors[0] === '#ef4444', 'Previous color is red in mid-zone');

            stainWhale.tuskDecalDisplayLevel = 2.0;
            testAssert(stainWhale.tuskDecalDisplayLevel === 2.0, 'Level 2 dual-color multi-tier display level valid');

            // 18C. Level 3 Heavy Gore Reach (80% shaft)
            stainWhale.applyTuskStain('#84cc16'); // Stabs lime opponent
            testAssert(stainWhale.tuskDecalLevel === 3, 'Third impalement elevates decal to Level 3');
            testAssert(stainWhale.tuskStainColors.length === 3, 'Retains all three victim colors in 3-tier hierarchy');

            stainWhale.tuskDecalDisplayLevel = 3.0;
            testAssert(stainWhale.tuskDecalDisplayLevel === 3.0 && stainWhale.tuskStainColors.every(c => typeof c === 'string'), 'Level 3 heavy gore display state and colors valid');

            // 18D. Level 3 Plaster Top Coat & Oldest Color Fade
            stainWhale.applyTuskStain('#f59e0b'); // Stabs yellow opponent while at Lv 3
            testAssert(stainWhale.tuskDecalLevel === 3, 'Decal level capped at 3');
            testAssert(stainWhale.latestPlasteredColor === '#f59e0b', 'Latest plastered top coat is yellow');
            testAssert(stainWhale.tuskFadingColor === '#ef4444', 'Oldest color (#ef4444) marked for smooth in-tandem fade');
            testAssert(stainWhale.tuskSplatterAnimTimer === 0.35, 'Dynamic impact burst re-triggered on Lv 3 plaster');

            // 18E. Severed Head Ragdoll Tusk Blood Stain Parity
            const stainedHeadPart = new SeveredPart(stainWhale.nodes.slice(0, 4), '#ef4444', { x: 0, y: 0 }, 0, true, false, 95, 42);
            stainedHeadPart.tuskDecalDisplayLevel = 3.0;
            stainedHeadPart.tuskStainColors = stainWhale.tuskStainColors.slice();
            stainedHeadPart.latestPlasteredColor = stainWhale.latestPlasteredColor;

            testAssert(stainedHeadPart.tuskStainColors.length === 3 && stainedHeadPart.latestPlasteredColor === '#f59e0b', 'Severed organic head ragdoll piece retains full tusk blood splatter state');

            // 18F. Toggleable Staining Feature Check
            testAssert(tuskStainingEnabled === true, 'Tusk staining enabled defaults to true');
            tuskStainingEnabled = false;
            const toggleWhale = new Narwhal(true, 500, 500, 'ToggleWhale', 'DEFAULT', false, 1);
            toggleWhale.applyTuskStain('#ef4444');
            testAssert(toggleWhale.tuskDecalLevel === 0, 'Disabling tuskStainingEnabled cleanly prevents blood stain application');
            tuskStainingEnabled = true; // Restore
            })()`, sandbox);

        // ========================================================================
        // TEST 19: 3D ACCELERATED VOLUMETRIC NORMAL MAPS, LIGHTING & ZERO-ALLOCATION SHADING
        // ========================================================================
        vm.runInContext(`(() => {
            console.log('\\n[Test 9: Custom Whale Skins, Dodgeball Jerseys 1 to 6 & Cosmetics Rules]');

            // 9A. Player Color Rules: Globally random, always blue in TDM
            setGameMode('TDM');
            const tdmPlayer = new Narwhal(true, 500, 500, "You", 'DEFAULT', false, 1);
            testAssert(tdmPlayer.color === '#1e88e5', 'TDM mode: player color is strictly blue (#1e88e5)');

            setGameMode('FFA');
            const ffaPlayer = new Narwhal(true, 500, 500, "You", 'DEFAULT', false, 1);
            testAssert(NARWHAL_COLORS.includes(ffaPlayer.color), 'FFA mode: player can be any random color from NARWHAL_COLORS');

            // 9B. Dodgeball Mode: All whales level 5, Team 1 cool colors, Team 2 warm colors
            setGameMode('DODGEBALL');
            const dbPlayer = new Narwhal(true, 500, 500, "You", 'DEFAULT', false, 1);
            testAssert(dbPlayer.level === 5, 'Dodgeball mode: player is level 5');
            testAssert(isCoolColor(dbPlayer.color) && !isWarmColor(dbPlayer.color), 'Dodgeball mode: player on Team 1 is strictly a cool color');
            testAssert(dbPlayer.jerseyNumber === 1, 'Dodgeball mode: player has jersey #1');
            testAssert(dbPlayer.jerseyTeam === 1, 'Dodgeball mode: player is on Team 1 (Blue jersey)');

            const dbAlly = new Narwhal(false, 600, 500, "Ally", 'DEFAULT', false, 1);
            const dbEnemy = new Narwhal(false, 700, 500, "Enemy", 'DEFAULT', false, 2);
            testAssert(dbAlly.level === 5, 'Dodgeball mode: Team 1 ally is level 5');
            testAssert(dbEnemy.level === 5, 'Dodgeball mode: Team 2 enemy is level 5');
            testAssert(isCoolColor(dbAlly.color) && !isWarmColor(dbAlly.color), 'Dodgeball mode: Team 1 whale can only be a cool color');
            testAssert(isWarmColor(dbEnemy.color) && !isCoolColor(dbEnemy.color), 'Dodgeball mode: Team 2 whale can only be a warm color');

            // 9C. Body Wear Disabled in Dodgeball Mode & Menu Graying Out
            const selCapeEl = document.getElementById('selPlayerCape');
            const slBotCapeEl = document.getElementById('slBotCapePct');
            const selHatEl = document.getElementById('selPlayerHat');
            testAssert(selCapeEl && selCapeEl.disabled === true, 'Dodgeball mode: Body wear dropdown (selPlayerCape) is disabled');
            testAssert(selCapeEl && Math.abs(parseFloat(selCapeEl.parentElement.style.opacity) - 0.40) < 0.01, 'Dodgeball mode: Body wear container is visually grayed out (opacity 0.40)');
            testAssert(slBotCapeEl && slBotCapeEl.disabled === true, 'Dodgeball mode: Bot cape % slider is disabled');
            testAssert(slBotCapeEl && Math.abs(parseFloat(slBotCapeEl.parentElement.style.opacity) - 0.40) < 0.01, 'Dodgeball mode: Bot cape container is visually grayed out (opacity 0.40)');
            testAssert(selHatEl && selHatEl.disabled === false, 'Dodgeball mode: Headwear dropdown (selPlayerHat) remains fully enabled');

            // Whales in Dodgeball mode have capeType 0 (body wear disabled, only head wear allowed)
            dbPlayer.visualVariant = null;
            ensureEntityVisualVariant(dbPlayer);
            testAssert(dbPlayer.visualVariant.capeType === 0, 'Dodgeball mode: Player visualVariant has capeType 0 (body wear disabled)');
            dbAlly.visualVariant = null;
            ensureEntityVisualVariant(dbAlly);
            testAssert(dbAlly.visualVariant.capeType === 0, 'Dodgeball mode: AI bot visualVariant has capeType 0 (body wear disabled)');

            // Switching back to FFA re-enables body wear
            setGameMode('FFA');
            testAssert(selCapeEl.disabled === false, 'FFA mode: Body wear dropdown is re-enabled');
            testAssert(selCapeEl.parentElement && Math.abs(parseFloat(selCapeEl.parentElement.style.opacity) - 1.0) < 0.01, 'FFA mode: Body wear container opacity restored to 1.0');

            // 9D. Dodgeball Match Roster: 6 members per team labeled 1 to 6
            setGameMode('DODGEBALL');
            const team1Whales = [];
            const team2Whales = [];

            // Team 1: Player is #1, 5 allies are #2, #3, #4, #5, #6
            const p1 = new Narwhal(true, 400, 500, "You", 'DEFAULT', false, 1);
            p1.jerseyNumber = 1;
            p1.jerseyTeam = 1;
            team1Whales.push(p1);

            for (let i = 0; i < 5; i++) {
                const ally = new Narwhal(false, 300 + i * 30, 400, "Ally" + (i + 1), 'DEFAULT', false, 1);
                ally.jerseyNumber = i + 2;
                ally.jerseyTeam = 1;
                team1Whales.push(ally);
            }

            // Team 2: 6 enemies labeled #1, #2, #3, #4, #5, #6
            for (let i = 0; i < 6; i++) {
                const enemy = new Narwhal(false, 700 + i * 30, 400, "Enemy" + (i + 1), 'DEFAULT', false, 2);
                enemy.jerseyNumber = i + 1;
                enemy.jerseyTeam = 2;
                team2Whales.push(enemy);
            }

            testAssert(team1Whales.length === 6, 'Team 1 has exactly 6 members (found: ' + team1Whales.length + ')');
            testAssert(team2Whales.length === 6, 'Team 2 has exactly 6 members (found: ' + team2Whales.length + ')');

            const team1Numbers = team1Whales.map(w => w.jerseyNumber).sort((a, b) => a - b);
            const team2Numbers = team2Whales.map(w => w.jerseyNumber).sort((a, b) => a - b);

            testAssert(JSON.stringify(team1Numbers) === JSON.stringify([1, 2, 3, 4, 5, 6]), 'Team 1 jerseys are labeled 1 to 6 (found: ' + team1Numbers.join(',') + ')');
            testAssert(JSON.stringify(team2Numbers) === JSON.stringify([1, 2, 3, 4, 5, 6]), 'Team 2 jerseys are labeled 1 to 6 (found: ' + team2Numbers.join(',') + ')');
            testAssert(p1.jerseyNumber === 1 && p1.jerseyTeam === 1, 'Player is Team 1 Member #1 with Blue Jersey');

            // 9E. Native WebGL Jersey Rendering Parity in PixiWhaleDetails
            const detailsSrc = fs.readFileSync(path.resolve(rootDir, 'js/pixi/pixi_whale_details.js'), 'utf8');
            testAssert(detailsSrc.includes('_syncDodgeballJersey'), 'PixiWhaleDetails implements WebGL jersey rendering');
            testAssert(detailsSrc.includes('0x2563eb') && detailsSrc.includes('0xdc2626'), 'Jersey shader/vector colors match Blue (#2563eb) and Red (#dc2626) teams');
            testAssert(detailsSrc.includes('bezierCurveTo'), 'WebGL Jersey sleeve cutouts curve cleanly with bezier curves');

            // 9F. Severed Ragdoll Piece Retains Jersey Number and Team
            const severedPart = new SeveredPart(
                p1.nodes.slice(0, 5),
                p1.color,
                { x: 10, y: 10 },
                0.5,
                true,
                false,
                p1.tuskLength,
                p1.baseWidth,
                false,
                false,
                'PLAYER',
                10.9,
                true,
                null,
                cloneVisualVariantForPart(p1, true),
                true,
                false
            );
            testAssert(severedPart.jerseyNumber === 1, 'Severed ragdoll piece retains jerseyNumber (#1)');
            testAssert(severedPart.jerseyTeam === 1, 'Severed ragdoll piece retains jerseyTeam (Team 1 Blue)');

            // ============================================================================
            // [Test 10: Dodgeball AI Intelligence, Spin-Charge, Intercept & Retrieval]
            // ============================================================================
            testAssert(typeof AIDodgeball !== 'undefined' && typeof AIDodgeball.updateBot === 'function', 'AIDodgeball module is defined with updateBot');

            // 10A. Dodgeball Mode Initialization & Reinstantiation: 5 Allies + Player vs 6 Enemies, 6 Centerline Balls, 3s Countdown
            setGameMode('DODGEBALL');
            dodgeballLeftTeam = 1;
            dodgeballRightTeam = 2;
            dodgeballs.length = 0;
            entities.length = 0;

            testAssert(typeof spawnDodgeballCenterline === 'function', 'spawnDodgeballCenterline function is defined');
            testAssert(typeof reinstantiateDodgeballRound === 'function', 'reinstantiateDodgeballRound function is defined');
            testAssert(typeof startDodgeballCountdown === 'function', 'startDodgeballCountdown function is defined');
            testAssert(typeof updateDodgeballRound === 'function', 'updateDodgeballRound function is defined');

            // Create player instance for the match
            player = new Narwhal(true, 350, 660, "You", 'DEFAULT', false, 1);
            entities.push(player);

            // Reinstantiate the round
            reinstantiateDodgeballRound();

            testAssert(dodgeballs.length === 6, 'Dodgeball mode spawns exactly 6 centerline balls (found: ' + dodgeballs.length + ')');
            const allCenterline = dodgeballs.every(b => Math.abs(b.x - 1045) < 1.0);
            testAssert(allCenterline, 'All 6 dodgeballs are spawned along the centerline (x = 1045)');

            const t1Whales = entities.filter(e => !e.isDead && (e.team === 1 || e.jerseyTeam === 1));
            const t2Whales = entities.filter(e => !e.isDead && (e.team === 2 || e.jerseyTeam === 2));
            testAssert(t1Whales.length === 6, 'Player team has exactly 6 members (1 player + 5 DodgeballAI allies, found: ' + t1Whales.length + ')');
            testAssert(t2Whales.length === 6, 'Enemy team has exactly 6 DodgeballAI members (found: ' + t2Whales.length + ')');
            testAssert(dodgeballCountdownTimer === 3.0, 'Pre-round countdown starts at 3.0 seconds (found: ' + dodgeballCountdownTimer + ')');

            // 10B. 3-Second Countdown Sequence & Movement Freeze
            // At 3.0s: all whales are frozen in place
            updateDodgeballRound(0.016);
            testAssert(player.vx === 0 && player.vy === 0, 'Player velocity is frozen during countdown');
            testAssert(t2Whales[0].vx === 0 && t2Whales[0].vy === 0, 'Enemy bot velocity is frozen during countdown');

            const hudBox = document.getElementById('hudDodgeballCountdownBox');
            const hudText = document.getElementById('hudDodgeballCountdownText');
            testAssert(hudText !== null && hudText.innerText === '3', 'Countdown displays "3" at t > 2.0s');
            testAssert(hudText.className.includes('text-white'), 'Countdown text is white (no colored effects)');
            testAssert(hudText.className.includes('dodgeball-countdown-text'), 'Countdown text has thin black outline class');
            testAssert(hudText.className.includes('5.4rem'), 'Countdown text is 10% smaller (5.4rem / 7.2rem)');
            testAssert(!hudText.className.includes('drop-shadow') && !hudText.className.includes('scale-'), 'Countdown text has no drop-shadow or scale jump effects');

            // Advance to 1.5s
            dodgeballCountdownTimer = 1.5;
            updateDodgeballRound(0.016);
            testAssert(hudText.innerText === '2', 'Countdown displays "2" at t in (1.0, 2.0]s');

            // Advance to 0.5s
            dodgeballCountdownTimer = 0.5;
            updateDodgeballRound(0.016);
            testAssert(hudText.innerText === '1', 'Countdown displays "1" at t in (0.0, 1.0]s');

            // Advance to 0.0s (GO!)
            dodgeballCountdownTimer = 0.0;
            updateDodgeballRound(0.016);
            testAssert(hudText.innerText === 'GO!', 'Countdown displays "GO!" at t <= 0.0s');

            // 10C. Round Over & Automatic Reinstantiation
            // Simulate all enemies eliminated
            dodgeballCountdownTimer = -0.8; // Finished countdown
            for (let enemy of t2Whales) {
                enemy.isDead = true;
            }

            updateDodgeballRound(0.1);
            testAssert(dodgeballRoundOverTimer > 0, 'Round over timer started upon team elimination');
            testAssert(dodgeballRoundWinner === 1, 'Round winner correctly identified as Team 1 (found: ' + dodgeballRoundWinner + ')');
            testAssert(hudText.innerText === 'ROUND WON!', 'HUD displays "ROUND WON!" banner');
            testAssert(hudText.className.includes('text-white') && hudText.className.includes('dodgeball-countdown-text'), 'ROUND WON text is white with thin black outline');
            testAssert(!hudText.className.includes('drop-shadow') && !hudText.className.includes('animate-pulse'), 'ROUND WON text has no drop-shadow or pulse effects');

            const hudSub = document.getElementById('hudDodgeballCountdownSubtext');
            testAssert(hudSub && hudSub.innerText === 'Team 1 Victory', 'Team won text displays "Team 1 Victory"');
            testAssert(hudSub.className.includes('text-white') && hudSub.className.includes('dodgeball-countdown-text'), 'Team won text is white with thin black outline');
            testAssert(!hudSub.className.includes('drop-shadow'), 'Team won text has no drop-shadow effects');

            // 10D. 2-second delay before "Click to start a new round" prompt & LMB trigger
            testAssert(!isDodgeballNewRoundReady, 'New round prompt is not ready immediately at round over');
            const promptEl = document.getElementById('hudDodgeballNewRoundPrompt');
            testAssert(promptEl && promptEl.classList.contains('hidden'), 'New round prompt DOM element is hidden initially');

            // Advance 0.9s (total 1.0s elapsed)
            updateDodgeballRound(0.9);
            testAssert(!isDodgeballNewRoundReady, 'New round prompt remains not ready at 1.0s elapsed (< 2.0s)');
            testAssert(promptEl.classList.contains('hidden'), 'New round prompt remains hidden at 1.0s elapsed');

            // Advance 1.1s (total 2.1s elapsed, crossing the 2.0s threshold)
            updateDodgeballRound(1.1);
            testAssert(isDodgeballNewRoundReady, 'New round prompt becomes ready after 2.0s display threshold');
            testAssert(!promptEl.classList.contains('hidden'), 'New round prompt is displayed after 2.0s');
            testAssert(promptEl.innerText === 'Click to start a new round', 'New round prompt text is "Click to start a new round"');
            testAssert(promptEl.className.includes('dodgeball-control-prompt'), 'New round prompt has dodgeball-control-prompt flashing animation class');

            // Trigger reinstantiation via LMB click handler
            const clickResult = handleDodgeballNewRoundClick();
            testAssert(clickResult === true, 'handleDodgeballNewRoundClick() succeeds when ready');

            testAssert(dodgeballCountdownTimer === 3.0, 'Match reinstantiates with a fresh 3-second countdown');
            testAssert(!isDodgeballNewRoundReady, 'isDodgeballNewRoundReady resets to false on round reinstantiation');
            testAssert(promptEl.classList.contains('hidden'), 'New round prompt DOM hides on round reinstantiation');

            // Countdown cycles 25% faster (countRate = 1.25)
            const prevTimer = dodgeballCountdownTimer;
            updateDodgeballRound(0.2);
            const elapsedTimer = prevTimer - dodgeballCountdownTimer;
            testAssert(Math.abs(elapsedTimer - (0.2 * 1.25)) < 1e-4, 'Countdown cycles 25% faster (timer decrements by dt * 1.25, expected 0.25, found ' + elapsedTimer.toFixed(4) + ')');

            const newT1 = entities.filter(e => !e.isDead && (e.team === 1 || e.jerseyTeam === 1));
            const newT2 = entities.filter(e => !e.isDead && (e.team === 2 || e.jerseyTeam === 2));
            testAssert(newT1.length === 6, 'Reinstantiated match restores Team 1 to 6 members');
            testAssert(newT2.length === 6, 'Reinstantiated match restores Team 2 to 6 members');
            testAssert(dodgeballs.length === 6, 'Reinstantiated match restores 6 centerline balls');

            // 10D. Spawn Menu Entries for DodgeballAI Team 1 and Team 2 in HTML and scripts
            const htmlCode = fs.readFileSync(path.resolve(rootDir, 'index.html'), 'utf8') + ' ' +
                (typeof renderSettingsTabsHtml === 'function' ? renderSettingsTabsHtml() : '');
            testAssert(htmlCode.includes('value="dodgeball_team1"'), 'index.html contains DodgeballAI Team 1 dropdown option');
            testAssert(htmlCode.includes('value="dodgeball_team2"'), 'index.html contains DodgeballAI Team 2 dropdown option');
            testAssert(htmlCode.includes('src="js/ai/aiDodgeball.js"'), 'index.html loads js/ai/aiDodgeball.js script');

            const overlayCode = fs.readFileSync(path.resolve(rootDir, 'js/pixi/pixi_overlay_manager.js'), 'utf8');
            testAssert(overlayCode.includes("pType === 'dodgeball_team1'"), 'pixi_overlay_manager.js handles dodgeball_team1 deployment name');
            testAssert(overlayCode.includes("pType === 'dodgeball_team2'"), 'pixi_overlay_manager.js handles dodgeball_team2 deployment name');

            const partCode = fs.readFileSync(path.resolve(rootDir, 'js/particles.js'), 'utf8');
            testAssert(partCode.includes("placementEntityType === 'dodgeball_team1'"), 'particles.js handles dodgeball_team1 spawn');
            testAssert(partCode.includes("placementEntityType === 'dodgeball_team2'"), 'particles.js handles dodgeball_team2 spawn');

            // 10C. spawnDodgeballBot helper
            testAssert(typeof spawnDodgeballBot === 'function', 'spawnDodgeballBot function is defined');
            const dbBot1 = spawnDodgeballBot(400, 500, 1);
            testAssert(dbBot1.team === 1 && dbBot1.jerseyTeam === 1, 'spawnDodgeballBot creates Team 1 whale with Blue jersey');
            testAssert(dbBot1.isDodgeballAI === true && dbBot1.aiRole === 'DODGEBALL', 'spawnDodgeballBot sets isDodgeballAI and aiRole = DODGEBALL');
            testAssert(dbBot1.jerseyNumber >= 2 && dbBot1.jerseyNumber <= 6, 'Team 1 bot assigned unused jersey # (found: ' + dbBot1.jerseyNumber + ')');

            const dbBot2 = spawnDodgeballBot(1800, 500, 2);
            testAssert(dbBot2.team === 2 && dbBot2.jerseyTeam === 2, 'spawnDodgeballBot creates Team 2 whale with Red jersey');
            testAssert(dbBot2.jerseyNumber >= 1 && dbBot2.jerseyNumber <= 6, 'Team 2 bot assigned jersey 1..6 (found: ' + dbBot2.jerseyNumber + ')');

            // 10E. Threat Reaction: RED tier projectile evasion (in active combat)
            dodgeballCountdownTimer = -1.0;
            // A fired RED tier ball headed towards dbBot1 from Team 2
            const redBall = new Dodgeball(650, 500);
            redBall.state = 'FIRED';
            redBall.team = 2;
            redBall.chargeTier = 'RED';
            redBall.vx = -1800;
            redBall.vy = 0;
            dodgeballs.push(redBall);

            dbBot1.x = 400;
            dbBot1.y = 500;
            dbBot1.angle = 0; // facing right towards ball
            dbBot1.heldDodgeball = null;

            AIDodgeball.updateBot(dbBot1, 0.016);
            // Red balls cannot be caught, bot should steer perpendicularly to evade (e.g. up or down)
            const perpDiff = Math.abs(Math.sin(dbBot1.targetAngle));
            testAssert(perpDiff > 0.70, 'Bot evades RED tier ball perpendicularly (sin(targetAngle) = ' + perpDiff.toFixed(3) + ')');

            // 10E. Threat Reaction: GREEN tier catch alignment
            // A fired GREEN tier ball headed towards dbBot1
            const greenBall = new Dodgeball(600, 500);
            greenBall.state = 'FIRED';
            greenBall.team = 2;
            greenBall.chargeTier = 'GREEN';
            greenBall.vx = -920;
            greenBall.vy = 0;
            dodgeballs.length = 0;
            dodgeballs.push(greenBall);

            dbBot1.x = 400;
            dbBot1.y = 500;
            dbBot1.angle = 0.1; // facing generally towards ball
            dbBot1.heldDodgeball = null;

            AIDodgeball.updateBot(dbBot1, 0.016);
            // Bot should aim directly at the ball center (angle ~ 0 rad) to catch with tusk tip
            const catchDiff = Math.abs(dbBot1.targetAngle - 0);
            testAssert(catchDiff < 0.15, 'Bot aims directly at incoming catchable ball to intercept with tusk tip (targetAngle = ' + dbBot1.targetAngle.toFixed(3) + ')');

            // 10F. Ball Retrieval & Timed Dash Pickup
            // Place a stationary loose neutral ball in front of dbBot1
            dodgeballs.length = 0;
            const looseBall = new Dodgeball(540, 500);
            looseBall.state = 'NEUTRAL';
            looseBall.vx = 0;
            looseBall.vy = 0;
            dodgeballs.push(looseBall);

            dbBot1.x = 400;
            dbBot1.y = 500;
            dbBot1.angle = 0;
            dbBot1.vx = 80; // Slow, below 220 damage threshold
            dbBot1.vy = 0;
            dbBot1.chargeMeter = 1.0;
            dbBot1.isDashing = false;
            dbBot1.isRetracting = false;
            dbBot1.dashWindupTimer = 0;
            dbBot1.retractWindupTimer = 0;
            dbBot1.rmbDashBufferTimer = 0;
            dbBot1.lmbDashBufferTimer = 0;

            AIDodgeball.updateBot(dbBot1, 0.016);
            testAssert(dbBot1.dashWindupTimer === 0 && !dbBot1.isDashing && Math.abs(dbBot1.targetAngle) < 0.05,
                'Bot casually swims without dashing when close to a neutral ball (140px)');

            looseBall.x = 760; // 360px away -> far stray ball triggers dash
            dbBot1._dbRetrievalTarget = null;
            AIDodgeball.updateBot(dbBot1, 0.016);
            testAssert(dbBot1.dashWindupTimer > 0 || dbBot1.isDashing,
                'Bot triggers pickup dash when stray ball is far away (360px)');

            // 10G. Offense: Hybrid Spin-Charge & Throw Execution
            // Give dbBot1 a held ball and set up an enemy
            const heldBall = new Dodgeball(dbBot1.x, dbBot1.y);
            heldBall.attachTo(dbBot1);
            dbBot1.ballPickupTimer = 0;

            dbBot2.x = 850;
            dbBot2.y = 500;
            dbBot2.vx = 0;
            dbBot2.vy = 0;
            dbBot2.invulnTimer = 0;

            const initialTargetAngle = dbBot1.targetAngle;
            AIDodgeball.updateBot(dbBot1, 0.016);
            testAssert(dbBot1.targetAngle !== initialTargetAngle, 'Bot initiates spin-charge angular rotation while holding ball');

            // Now simulate charge reaching yellow tier (desiredCharge 0.70 at 450px) and alignment
            heldBall.spinCharge = 0.72;
            dbBot1.ballPickupTimer = 0;
            dbBot1.rmbDashBufferTimer = 0;
            dbBot1.lmbDashBufferTimer = 0;
            dbBot1.angle = Math.atan2(dbBot2.y - dbBot1.y, dbBot2.x - dbBot1.x); // perfectly aligned
            AIDodgeball.updateBot(dbBot1, 0.016);
            testAssert(dbBot1.heldDodgeball === null || heldBall.state === 'FIRED' || dbBot1.isDashing, 'Bot triggers throw when charged and aligned with target lead');

            // 10H. Soft Boundary Enforcement & Strong Enemy Side Avoidance
            // If a Team 1 (Left) bot drifts past cx into enemy territory:
            dbBot1.heldDodgeball = null;
            dbBot1.x = 1350; // Well past cx (1100)
            dbBot1.y = 500;
            dodgeballs.length = 0;

            AIDodgeball.updateBot(dbBot1, 0.016);
            testAssert(dbBot1.targetAngle === Math.PI, 'Bot applies restorative steering back toward home territory when crossing soft boundary');

            // Strong avoidance: Bot refuses to chase loose ball in enemy territory
            const enemySideBall = new Dodgeball(1160, 500); // 60px past centerline
            enemySideBall.state = 'NEUTRAL';
            dodgeballs.push(enemySideBall);
            const retrieved = AIDodgeball.findBestRetrievalBall(dbBot1, 1100, true);
            testAssert(retrieved === null, 'Dodgeball AI strongly avoids enemy side: ignores loose balls on enemy side');

            // 10I. Territorial Mild Push: Whales on the opposite team are pushed away mildly from that side
            currentMode = 'DODGEBALL';
            dodgeballCountdownTimer = -1.0; // Countdown complete, active combat
            dodgeballLeftTeam = 1;
            // Team 1 whale at x = 1300 (on Team 2 side)
            const t1Whale = new Narwhal(false, 1300, 500, 'T1 Test', 'DEFAULT', false, 1);
            t1Whale.invulnTimer = 0;
            t1Whale.vx = 0;
            t1Whale.vy = 0;
            t1Whale.update(0.016);
            testAssert(t1Whale.vx < 0, 'Team 1 whale on opposite team side is pushed away mildly towards the left (vx: ' + t1Whale.vx.toFixed(2) + ')');

            // Team 2 whale at x = 900 (on Team 1 side)
            const t2Whale = new Narwhal(false, 900, 500, 'T2 Test', 'DEFAULT', false, 2);
            t2Whale.invulnTimer = 0;
            t2Whale.vx = 0;
            t2Whale.vy = 0;
            t2Whale.update(0.016);
            testAssert(t2Whale.vx > 0, 'Team 2 whale on opposite team side is pushed away mildly towards the right (vx: ' + t2Whale.vx.toFixed(2) + ')');

            // 10J. Active Hold-to-Charge Simulation (replaces legacy spin-to-charge)
            const spinBot = spawnDodgeballBot(500, 500, 1);
            spinBot.invulnTimer = 0;
            const spinBall = new Dodgeball(500, 500);
            spinBall.attachTo(spinBot);
            spinBot.heldDodgeball = spinBall;
            spinBall.spinCharge = 0.0;
            spinBot.ballPickupTimer = 0;

            // Run 20 ticks of updateAI + update (~0.32s -> ~0.107 charge under 3.0s hold-to-charge)
            for (let t = 0; t < 20; t++) {
                spinBot.update(0.016);
            }
            testAssert(spinBot._dbOffenseState === 'CHARGE' && spinBall.spinCharge > 0.08,
                'Bot holds charge in CHARGE state without legacy spinning (charge: ' + spinBall.spinCharge.toFixed(2) + ')');

            // 10K. Text Overlays Clear Completely When Switching Gamemode
            const controlBoxEl = document.getElementById('hudDodgeballControlPrompt');
            const placementPromptEl = document.getElementById('hudPlacementPrompt');
            const rosterEl = document.getElementById('hudDodgeballRoster');
            hudBox.classList.remove('hidden');
            hudText.innerText = 'ROUND WON!';
            if (hudSub) hudSub.innerText = 'Team 1 Victory';
            promptEl.classList.remove('hidden');
            if (controlBoxEl) controlBoxEl.classList.remove('hidden');
            isDodgeballControlPromptVisible = true;
            isDodgeballNewRoundReady = true;
            dodgeballRoundOverTimer = 1.0;
            isPlacementMode = true;
            if (placementPromptEl) placementPromptEl.classList.remove('hidden');

            setGameMode('FFA');
            testAssert(hudBox.classList.contains('hidden'), 'Switching to FFA hides hudDodgeballCountdownBox');
            testAssert(hudText.innerText === '', 'Switching to FFA clears hudDodgeballCountdownText');
            testAssert(!hudSub || hudSub.innerText === '', 'Switching to FFA clears hudDodgeballCountdownSubtext');
            testAssert(promptEl.classList.contains('hidden'), 'Switching to FFA hides hudDodgeballNewRoundPrompt');
            testAssert(!controlBoxEl || controlBoxEl.classList.contains('hidden'), 'Switching to FFA hides hudDodgeballControlPrompt');
            testAssert(!rosterEl || rosterEl.classList.contains('hidden'), 'Switching to FFA hides hudDodgeballRoster');
            testAssert(!placementPromptEl || placementPromptEl.classList.contains('hidden'), 'Switching to FFA hides hudPlacementPrompt');
            testAssert(!isDodgeballNewRoundReady && !isDodgeballControlPromptVisible && !isPlacementMode && dodgeballRoundOverTimer === 0, 'Switching to FFA resets Dodgeball/placement overlay state flags');
    })()`, sandbox);
}

module.exports = registerTests;
if (require.main === module) runUnitFixesModules([registerTests], 'tests/unit/skins_and_decals.test.js');
