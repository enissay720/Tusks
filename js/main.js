function initGame() {
    entities = [];
    ragdollPieces = [];
    particles = [];
    bloodDroplets = [];
    electricSparks = [];
    antennaRays = [];
    floatingTexts = [];
    if (typeof clearPlacementOverlay === 'function') clearPlacementOverlay();
    if (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.overlayManager && typeof rendererPixi.overlayManager.updateWorldUi === 'function') {
        rendererPixi.overlayManager.updateWorldUi();
    }
    bubbleParticles = [];
    siltParticles = [];
    inkParticles = [];
    mineralDeposits = [];
    navalMines = [];
    if (typeof grabbableItems !== 'undefined' && grabbableItems) grabbableItems.length = 0;
    zombieRespawnQueue = [];
    if (typeof dodgeballs !== 'undefined' && dodgeballs) dodgeballs.length = 0;
    if (typeof xpOrbs !== 'undefined' && xpOrbs) xpOrbs.length = 0;
    if (typeof deadFishCorpses !== 'undefined' && deadFishCorpses) deadFishCorpses.length = 0;
    // XP and naval mines are removed in Arena mode (and XP is removed in Dodgeball mode)
    if (currentMode !== 'DODGEBALL' && currentMode !== 'ARENA' && typeof spawnAmbientNaturalXpOrbs === 'function') spawnAmbientNaturalXpOrbs(8);
    if (currentMode !== 'ARENA' && typeof spawnAmbientNavalMines === 'function') spawnAmbientNavalMines(5);
    playerDeathTimer = 0;
    playerHeadRagdoll = null;
    lastTime = 0;

    if (currentMode === 'DODGEBALL') {
        ARENA_WIDTH = 2090;
        ARENA_HEIGHT = 1188;
        ARENA_SIZE = 2090;
        dodgeballLeftTeam = (Math.random() < 0.5) ? 1 : 2;
        dodgeballRightTeam = (dodgeballLeftTeam === 1) ? 2 : 1;
        obstacles = [];
        faunaEnabled = false;
        foliageEnabled = false;
        if (typeof updateArenaUIState === 'function') {
            updateArenaUIState(false);
        }
        if (typeof updateDodgeballUIState === 'function') {
            updateDodgeballUIState(true);
        }
    } else if (currentMode === 'ARENA') {
        if (typeof clearDodgeballOverlays === 'function') clearDodgeballOverlays();
        const arenaDiam = (typeof ARENA_CIRCLE_DIAMETER !== 'undefined') ? ARENA_CIRCLE_DIAMETER : 2400;
        ARENA_WIDTH = arenaDiam;
        ARENA_HEIGHT = arenaDiam;
        ARENA_SIZE = arenaDiam;
        obstacles = [];
        faunaEnabled = false;
        foliageEnabled = false;
        if (typeof updateDodgeballUIState === 'function') {
            updateDodgeballUIState(false);
        }
        if (typeof updateArenaUIState === 'function') {
            updateArenaUIState(true);
        }
    } else {
        if (typeof clearDodgeballOverlays === 'function') {
            clearDodgeballOverlays();
        }
        if (typeof updateArenaUIState === 'function') {
            updateArenaUIState(false);
        }
    }

    generateDeepSeaObstacles();
    if (typeof initEnvironment === 'function') {
        initEnvironment(ARENA_SIZE);
    }
    if (typeof sfx !== 'undefined' && sfx && typeof sfx.startAmbient === 'function') {
        sfx.startAmbient();
    }

    const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (ARENA_SIZE || 3400));
    const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (ARENA_SIZE || 3400));
    let spawnX = arenaW / 2;
    let spawnY = arenaH / 2;
    let spawnAngle = 0;

    if (currentMode === 'DODGEBALL') {
        const isLeft = (dodgeballLeftTeam === 1);
        spawnX = isLeft ? 450 : arenaW - 450;
        spawnY = arenaH / 2;
        spawnAngle = isLeft ? 0 : Math.PI;
    }

    player = new Narwhal(true, spawnX, spawnY, "You", 'DEFAULT', false, 1);
    if (currentMode === 'DODGEBALL') {
        player.jerseyNumber = 1;
        player.jerseyTeam = 1;
        player.level = 5;
        const coolList = (typeof DODGEBALL_COOL_COLORS !== 'undefined') ? DODGEBALL_COOL_COLORS : (typeof COOL_COLORS !== 'undefined' ? COOL_COLORS : ['#1e88e5', '#00acc1', '#00897b', '#43a047', '#5e35b1', '#7cb342']);
        if (typeof isCoolColor === 'function' ? !isCoolColor(player.color) : !coolList.includes(player.color)) {
            player.color = coolList[Math.floor(Math.random() * coolList.length)];
        }
        player.updateStats(false);
        player.buildInitialSpine();
    }
    player.angle = spawnAngle;
    player.reinforcements = 2;
    player.maxReinforcements = advMaxReinforce;
    player.invulnTimer = advSpawnInvuln;
    entities.push(player);
    updateReinforcementHUD();

    if (currentMode === 'FFA') {
        for (let i = 0; i < targetCountFFA; i++) spawnBot(0);
        isMissionActive = false;
        hudHotlineBox.classList.add('hidden');
        hudHotlinePrompt.classList.add('hidden');
        hudMissionTimerBox.classList.add('hidden');
        if (typeof hudHarvestTracker !== 'undefined' && hudHarvestTracker) hudHarvestTracker.classList.add('hidden');
    } else if (currentMode === 'TDM') {
        for (let i = 0; i < targetFriendlyTDM; i++) spawnBot(1);
        for (let i = 0; i < targetEnemyTDM; i++) spawnBot(2);
        isMissionActive = false;
        hudHotlineBox.classList.add('hidden');
        hudHotlinePrompt.classList.add('hidden');
        hudMissionTimerBox.classList.add('hidden');
        if (typeof hudHarvestTracker !== 'undefined' && hudHarvestTracker) hudHarvestTracker.classList.add('hidden');
    } else if (currentMode === 'ROBO') {
        isMissionActive = true;
        missionClock = advMissionDuration;
        hudHotlineBox.classList.remove('hidden');
        hudHotlinePrompt.classList.remove('hidden');
        hudMissionTimerBox.classList.remove('hidden');
        if (typeof hudMothershipFleetStatus !== 'undefined' && hudMothershipFleetStatus) hudMothershipFleetStatus.classList.remove('hidden');
        if (typeof hudHarvestTracker !== 'undefined' && hudHarvestTracker) hudHarvestTracker.classList.add('hidden');

        const sparsePositions = [
            { x: ARENA_SIZE * 0.78, y: ARENA_SIZE * 0.24 },
            { x: ARENA_SIZE * 0.22, y: ARENA_SIZE * 0.38 },
            { x: ARENA_SIZE * 0.60, y: ARENA_SIZE * 0.82 }
        ];

        sparsePositions.forEach(pos => {
            spawnMothershipWithEscorts(pos.x, pos.y, false);
        });

        for (let i = 0; i < 2; i++) {
            spawnBotAt(player.x + (i === 0 ? 140 : -140), player.y + 120, 1, false);
        }
    } else if (currentMode === 'HARVEST') {
        isMissionActive = false;
        hudHotlineBox.classList.remove('hidden');
        hudHotlinePrompt.classList.remove('hidden');
        hudMissionTimerBox.classList.add('hidden');
        if (typeof hudHarvestTracker !== 'undefined' && hudHarvestTracker) hudHarvestTracker.classList.remove('hidden');

        harvestDepositsLost = 0;
        harvestMothershipsKilledCount = 0;
        harvestMothershipRespawnTimer = 0;

        mineralDeposits = [];
        navalMines = [];
        if (typeof grabbableItems !== 'undefined' && grabbableItems) grabbableItems.length = 0;
        if (typeof spawnAmbientNavalMines === 'function') spawnAmbientNavalMines(4);
        const minCount = Math.max(2, Math.min(20, harvestMineralCount));
        for (let i = 0; i < minCount; i++) {
            spawnMineralDeposit();
        }

        spawnMothershipWithEscorts(ARENA_SIZE * 0.68, ARENA_SIZE * 0.32, false);
        for (let i = 0; i < 3; i++) {
            const rx = 320 + Math.random() * (ARENA_SIZE - 640);
            const ry = 320 + Math.random() * (ARENA_SIZE - 640);
            const robo = new Narwhal(false, rx, ry, "ROBOWHALE", 'ROBO', true, 3);
            robo.invulnTimer = advSpawnInvuln;
            entities.push(robo);
        }

        for (let i = 0; i < 2; i++) {
            spawnBotAt(player.x + (i === 0 ? 140 : -140), player.y + 120, 1, false);
        }
    } else if (currentMode === 'INFECTION') {
        isMissionActive = false;
        infectionTimerElapsed = 0;
        patientZeroSelected = false;
        zombiePhase = 1;
        hudHotlineBox.classList.add('hidden');
        hudHotlinePrompt.classList.add('hidden');
        hudMissionTimerBox.classList.remove('hidden');
        if (typeof hudMothershipFleetStatus !== 'undefined' && hudMothershipFleetStatus) hudMothershipFleetStatus.classList.add('hidden');
        if (typeof hudHarvestTracker !== 'undefined' && hudHarvestTracker) hudHarvestTracker.classList.add('hidden');

        player.level = organicFixedLevel;
        player.updateStats(false);
        player.buildInitialSpine();

        if (typeof playerModelType !== 'undefined') {
            if (playerModelType === 'HARPOON') {
                player.makeHarpoonRobo();
            } else if (playerModelType === 'HARPOON') {
        player.makeHarpoonRobo();
    } else if (playerModelType === 'ROBO') {
                player.makeRobo();
            } else if (playerModelType === 'ZOMBIE') {
                player.makeZombie(true);
                patientZeroSelected = true;
            } else {
                player.team = 1;
            }
        } else {
            player.team = 1;
        }

        const botCount = 15;
        for (let i = 0; i < botCount; i++) {
            const bx = 220 + Math.random() * (ARENA_SIZE - 440);
            const by = 220 + Math.random() * (ARENA_SIZE - 440);
            const bName = FRIENDLY_NAMES[Math.floor(Math.random() * FRIENDLY_NAMES.length)];
            const b = new Narwhal(false, bx, by, bName, 'DEFAULT', false, 1);
            b.level = organicFixedLevel;
            b.updateStats(false);
            b.buildInitialSpine();
            b.invulnTimer = advSpawnInvuln;
            entities.push(b);
        }
    } else if (currentMode === 'DODGEBALL') {
        isMissionActive = false;
        hudHotlineBox.classList.add('hidden');
        hudHotlinePrompt.classList.add('hidden');
        hudMissionTimerBox.classList.add('hidden');
        if (typeof hudHarvestTracker !== 'undefined' && hudHarvestTracker) hudHarvestTracker.classList.add('hidden');
        const dbRoster = document.getElementById('hudDodgeballRoster');
        if (dbRoster) dbRoster.classList.remove('hidden');

        if (typeof reinstantiateDodgeballRound === 'function') {
            reinstantiateDodgeballRound();
        }
        if (typeof updateDodgeballWhalesHUD === 'function') {
            updateDodgeballWhalesHUD();
        }
    } else if (currentMode === 'ARENA') {
        isMissionActive = false;
        hudHotlineBox.classList.add('hidden');
        hudHotlinePrompt.classList.add('hidden');
        hudMissionTimerBox.classList.add('hidden');
        if (typeof hudHarvestTracker !== 'undefined' && hudHarvestTracker) hudHarvestTracker.classList.add('hidden');
        if (typeof hudDodgeballRoster !== 'undefined' && hudDodgeballRoster) hudDodgeballRoster.classList.add('hidden');
        if (typeof hudDodgeballControlPrompt !== 'undefined' && hudDodgeballControlPrompt) hudDodgeballControlPrompt.classList.add('hidden');
        if (typeof spawnArenaArmaments === 'function') {
            spawnArenaArmaments(16);
        }
    }

    if (typeof playerModelType !== 'undefined') {
        if (playerModelType === 'HARPOON') {
            player.makeHarpoonRobo();
        } else if (playerModelType === 'ROBO') {
            player.makeRobo();
        } else if (currentMode !== 'INFECTION' && playerModelType === 'ZOMBIE') {
            player.makeZombie(false);
            player.team = 4;
        } else if (currentMode !== 'INFECTION' && currentMode !== 'DODGEBALL' && playerModelType === 'SQUID') {
            if (typeof applyPlayerModel === 'function') applyPlayerModel('SQUID');
        }
    }

    isGameOver = false;
    isInputDashing = false;
    isInputRetracting = false;

    gameOverScreen.classList.add('hidden');
    gameOverScreen.style.opacity = '0';
    gameOverModal.classList.replace('scale-100', 'scale-90');

    victoryScreen.classList.add('hidden');
    victoryScreen.style.opacity = '0';
    victoryModal.classList.replace('scale-100', 'scale-90');

    if (typeof levelDisplay !== 'undefined' && levelDisplay) {
        levelDisplay.innerText = player.level.toString();
    }
    camera.x = player.x - width / 2;
    camera.y = player.y - height / 2;
}


let rendererPixi = null;
let _fpsAccumFrames = 0;
let _fpsLastReadoutTime = 0;
let _lowFpsConsecutiveWindows = 0;
let _lowFpsWarningShown = false;
let _lastRafTimestamp = 0;
let _smoothedRafPeriodMs = 8.33;
let _fpsNextRenderTime = 0;

function _stepPhysicsSubstep(subDt) {
    globalThis._simStepTick = (globalThis._simStepTick || 0) + 1;
    if (typeof InputManager !== 'undefined' && InputManager && typeof InputManager.poll === 'function') {
        InputManager.poll(subDt);
    }
    for (let i = entities.length - 1; i >= 0; i--) {
        const ent = entities[i];
        if (ent.mineralHitCooldown > 0) ent.mineralHitCooldown -= subDt;
        ent.update(subDt);
        if (ent.isDead && !ent.isPlayer) entities.splice(i, 1);
    }

    if (mineralDeposits && mineralDeposits.length > 0) {
        for (let i = mineralDeposits.length - 1; i >= 0; i--) {
            const dep = mineralDeposits[i];
            dep.update(subDt);
            if (dep.isDead) {
                if (currentMode === 'HARVEST') {
                    harvestDepositsLost++;
                    if (harvestDepositsLost >= 3 && !isGameOver) {
                        triggerHarvestDefeat();
                    }
                }
                mineralDeposits.splice(i, 1);
            }
        }
    }

    resolveCollisions();
    updateWorldParticlesAndEntities(subDt);
}

function gameLoop(timestamp) {
    if (!lastTime || timestamp < lastTime) {
        lastTime = timestamp;
        _lastRafTimestamp = timestamp;
        _fpsNextRenderTime = timestamp;
    }
    if (_lastRafTimestamp > 0 && timestamp > _lastRafTimestamp) {
        const rawRafStep = timestamp - _lastRafTimestamp;
        if (rawRafStep >= 2.0 && rawRafStep <= 100.0) {
            _smoothedRafPeriodMs += (rawRafStep - _smoothedRafPeriodMs) * 0.15;
        }
    }
    _lastRafTimestamp = timestamp;

    const rawElapsedMs = timestamp - lastTime;
    const activeFpsCap = (typeof fpsCap !== 'undefined') ? fpsCap : 120;
    if (activeFpsCap > 0) {
        const targetIntervalMs = 1000 / activeFpsCap;
        // Skip vsync frames only when display refresh genuinely exceeds target FPS, avoiding
        // compositor-jitter drops on 120Hz or half-rate 72 FPS chopping on 144Hz panels.
        if (targetIntervalMs > _smoothedRafPeriodMs * 1.35) {
            if (timestamp + 1.5 < _fpsNextRenderTime) {
                requestAnimationFrame(gameLoop);
                return;
            }
            if (_fpsNextRenderTime <= 0 || timestamp - _fpsNextRenderTime > targetIntervalMs * 2.0) {
                _fpsNextRenderTime = timestamp + targetIntervalMs;
            } else {
                _fpsNextRenderTime += targetIntervalMs;
            }
        } else {
            _fpsNextRenderTime = 0;
        }
    } else {
        _fpsNextRenderTime = 0;
    }
    const dt = Math.max(0, Math.min(rawElapsedMs / 1000, 0.05));
    lastTime = timestamp;

    // Live FPS readout when Settings Performance tab is open
    _fpsAccumFrames++;
    if (!_fpsLastReadoutTime) _fpsLastReadoutTime = timestamp;
    const readoutDelta = timestamp - _fpsLastReadoutTime;
    if (readoutDelta >= 400) {
        const measuredFps = Math.round((_fpsAccumFrames * 1000) / Math.max(1, readoutDelta));
        _fpsAccumFrames = 0;
        _fpsLastReadoutTime = timestamp;
        if (typeof isSettingsOpen === 'function' && isSettingsOpen() && typeof document !== 'undefined') {
            const elFps = document.getElementById('perfLiveFps');
            const elMs = document.getElementById('perfLiveFrameMs');
            if (elFps) elFps.innerText = measuredFps + ' FPS';
            if (elMs && dt > 0) elMs.innerText = (dt * 1000).toFixed(2) + ' ms';
        }
        // Runtime sustained low-FPS guard: catch browser throttling / broken ANGLE backends
        // even when software rasterizer strings weren't reported at startup.
        const isTabVisible = (typeof document === 'undefined') || document.visibilityState === 'visible';
        const capAllows60 = (activeFpsCap === 0 || activeFpsCap > 30);
        if (isTabVisible && capAllows60 && readoutDelta <= 1200 && measuredFps > 0 && measuredFps <= 27) {
            _lowFpsConsecutiveWindows++;
            if (_lowFpsConsecutiveWindows >= 8 && !_lowFpsWarningShown &&
                rendererPixi && rendererPixi.gpuStatus && rendererPixi.gpuStatus.hardwareAccelerated &&
                typeof showHardwareAccelerationWarning === 'function') {
                _lowFpsWarningShown = true;
                showHardwareAccelerationWarning(Object.assign({}, rendererPixi.gpuStatus, {
                    reason: 'sustained_low_fps',
                    measuredFps
                }));
            }
        } else {
            _lowFpsConsecutiveWindows = 0;
        }
    }

    if (isMissionActive && !isGameOver) {
        missionClock -= dt;
        if (missionClock <= 0) {
            missionClock = 0;
            triggerDefeatTimeout();
        }
        const m = Math.floor(missionClock / 60);
        const s = Math.floor(missionClock % 60);
        const clockSec = m * 60 + s;
        if (clockSec !== _lastRenderedMissionSec && typeof hudMissionTimerText !== 'undefined' && hudMissionTimerText) {
            _lastRenderedMissionSec = clockSec;
            hudMissionTimerText.innerText = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
        }
    }

    if (currentMode === 'HARVEST' && !isGameOver) {
        if (harvestMothershipRespawnTimer > 0) {
            harvestMothershipRespawnTimer -= dt;
            if (harvestMothershipRespawnTimer <= 0) {
                harvestMothershipRespawnTimer = 0;
                const rx = 320 + Math.random() * (ARENA_SIZE - 640);
                const ry = 320 + Math.random() * (ARENA_SIZE - 640);
                spawnMothershipWithEscorts(rx, ry, false);
            }
        }
        if (typeof hudHarvestTracker !== 'undefined' && hudHarvestTracker) {
            let liveCount = 0;
            for (let d = 0; d < mineralDeposits.length; d++) {
                if (!mineralDeposits[d].isDead) liveCount++;
            }
            if (liveCount !== _lastRenderedHarvestLive || harvestDepositsLost !== _lastRenderedHarvestLost) {
                _lastRenderedHarvestLive = liveCount;
                _lastRenderedHarvestLost = harvestDepositsLost;
                if (typeof hudHarvestDepositCount !== 'undefined' && hudHarvestDepositCount) {
                    hudHarvestDepositCount.innerText = `${liveCount} / 5 Protected`;
                }
                if (typeof hudHarvestLostCount !== 'undefined' && hudHarvestLostCount) {
                    hudHarvestLostCount.innerText = `Lost: ${harvestDepositsLost} / 3 (Defeat at 3)`;
                    hudHarvestLostCount.className = harvestDepositsLost >= 2
                        ? "text-[10px] font-mono text-rose-400 font-black animate-pulse mt-1"
                        : (harvestDepositsLost === 1 ? "text-[10px] font-mono text-amber-300 font-bold mt-1" : "text-[10px] font-mono text-emerald-300 font-bold mt-1");
                }
            }
        }
    }




    if (!isGameOver) {
        let hasActiveMothership = false;
        for (let eIdx = 0; eIdx < entities.length; eIdx++) {
            const e = entities[eIdx];
            if (e.isMothership && !e.isDead) {
                e._liveRoboCountTemp = 0;
                hasActiveMothership = true;
            }
        }
        if (hasActiveMothership) {
            for (let eIdx = 0; eIdx < entities.length; eIdx++) {
                const e = entities[eIdx];
                if (e.isRobo && !e.isDead && e.parentMothership && !e.parentMothership.isDead) {
                    e.parentMothership._liveRoboCountTemp = (e.parentMothership._liveRoboCountTemp || 0) + 1;
                }
            }
            for (let eIdx = 0; eIdx < entities.length; eIdx++) {
                const ms = entities[eIdx];
                if (!ms.isMothership || ms.isDead) continue;
                ms.totalRobosSpawned = ms._liveRoboCountTemp || 0;
                ms.maxTotalRobosSpawned = advMothershipActiveCap;

                if (ms.isAlert && ms.totalRobosSpawned < ms.maxTotalRobosSpawned) {
                    if (ms.droneSpawnerTimer === undefined) ms.droneSpawnerTimer = 0;
                    ms.droneSpawnerTimer += dt;
                    const requiredInterval = (ms.totalRobosSpawned < 3) ? advMothershipUrgentFab : advMothershipStdFab;
                    if (ms.droneSpawnerTimer >= requiredInterval) {
                        ms.droneSpawnerTimer = 0;
                        const angle = Math.random() * Math.PI * 2;
                        const dX = ms.x + Math.cos(angle) * (ms.baseWidth * 1.5 + 40);
                        const dY = ms.y + Math.sin(angle) * (ms.baseWidth * 1.5 + 40);

                        const drone = new Narwhal(false, dX, dY, "ROBOWHALE", 'ROBO', true, 3);
                        drone.invulnTimer = advSpawnInvuln + 1.0;
                        drone.parentMothership = ms;
                        drone.targetMothership = ms;
                        drone.isManual = ms.isManual;
                        entities.push(drone);
                        ms.totalRobosSpawned++;
                    }
                } else {
                    ms.droneSpawnerTimer = 0;
                }
            }
        }
    }




    // Sub-step physics at low frame rates (< 50 FPS, e.g. 30 FPS cap) so collisions,
    // dash arcs, and spine bending match 60-240 FPS identically; 1 step at >= 50 FPS.
    const subSteps = (dt > 0.020) ? Math.min(4, Math.ceil(dt * 60)) : 1;
    const subDt = dt / subSteps;
    for (let s = 0; s < subSteps; s++) {
        _stepPhysicsSubstep(subDt);
    }
    if (currentMode === 'FFA') {
        let naturalFFA = 0;
        for (let i = 0; i < entities.length; i++) {
            const e = entities[i];
            if (!e.isDead && !e.isPlayer && !e.isManual && !e.isReinforcementAI && e.team === 0) naturalFFA++;
        }
        if (naturalFFA < targetCountFFA) spawnBot(0);
        else if (naturalFFA > targetCountFFA) {
            const idx = entities.findIndex(e => !e.isDead && !e.isPlayer && !e.isManual && !e.isReinforcementAI && e.team === 0);
            if (idx !== -1) entities.splice(idx, 1);
        }
    } else if (currentMode === 'TDM') {
        let naturalFriendly = 0;
        let naturalEnemy = 0;
        for (let i = 0; i < entities.length; i++) {
            const e = entities[i];
            if (!e.isDead && !e.isPlayer && !e.isManual && !e.isReinforcementAI) {
                if (e.team === 1) naturalFriendly++;
                else if (e.team === 2) naturalEnemy++;
            }
        }
        if (naturalFriendly < targetFriendlyTDM) spawnBot(1);
        else if (naturalFriendly > targetFriendlyTDM) {
            const idx = entities.findIndex(e => !e.isDead && !e.isPlayer && !e.isManual && !e.isReinforcementAI && e.team === 1);
            if (idx !== -1) entities.splice(idx, 1);
        }

        if (naturalEnemy < targetEnemyTDM) spawnBot(2);
        else if (naturalEnemy > targetEnemyTDM) {
            const idx = entities.findIndex(e => !e.isDead && !e.isPlayer && !e.isManual && !e.isReinforcementAI && e.team === 2);
            if (idx !== -1) entities.splice(idx, 1);
        }
    } else if (currentMode === 'INFECTION') {
        if (!isGameOver) {
            infectionTimerElapsed += dt;
            const timeLeft = Math.max(0, infectionRoundDuration - infectionTimerElapsed);
            const m = Math.floor(timeLeft / 60);
            const s = Math.floor(timeLeft % 60);
            hudMissionTimerText.innerText = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;

            // Inception Phase: Pick Patient Zero at infectionStartGrace
            if (!patientZeroSelected) {
                if (infectionTimerElapsed >= infectionStartGrace) {
                    const candidates = entities.filter(e => !e.isDead && !e.isRobo && !e.isZombie && !e.isTransforming);
                    if (candidates.length > 0) {
                        const zero = candidates[Math.floor(Math.random() * candidates.length)];
                        zero.level = 1;
                        zero.updateStats(false);
                        zero.buildInitialSpine();
                        zero.makeZombie(true);
                        zero.team = 4;
                        spawnSporeBurst(zero.x, zero.y, 40);
                    }
                    patientZeroSelected = true;
                }
            }

            // Phase 2: Mid-game horde upgrade at zombieMidUpgradeTime (default 60s)
            if (infectionTimerElapsed >= zombieMidUpgradeTime && zombiePhase < 2) {
                zombiePhase = 2;
                entities.forEach(e => {
                    if (e.isZombie && !e.isDead && e.level < zombieMidLevel) {
                        e.level = zombieMidLevel;
                        e.updateStats(false);
                        e.buildInitialSpine();
                        spawnSporeBurst(e.x, e.y, 25);
                    }
                });
            }

            // Phase 3: Late-game apex horde upgrade at zombieLateUpgradeTime (default 90s)
            if (infectionTimerElapsed >= zombieLateUpgradeTime && zombiePhase < 3) {
                zombiePhase = 3;
                entities.forEach(e => {
                    if (e.isZombie && !e.isDead && e.level < zombieLateLevel) {
                        e.level = zombieLateLevel;
                        e.updateStats(false);
                        e.buildInitialSpine();
                        spawnSporeBurst(e.x, e.y, 35);
                    }
                });
            }

            // Dynamic Zombie Respawn Queue Tick
            for (let i = zombieRespawnQueue.length - 1; i >= 0; i--) {
                const entry = zombieRespawnQueue[i];
                entry.timer -= dt;
                if (entry.timer <= 0) {
                    zombieRespawnQueue.splice(i, 1);
                    let lvl = entry.level || 1;
                    if (zombiePhase === 3) lvl = Math.max(lvl, zombieLateLevel);
                    else if (zombiePhase === 2) lvl = Math.max(lvl, zombieMidLevel);
                    spawnZombieAtRandomSafe(lvl);
                }
            }

            // Victory & Defeat condition checks
            if (patientZeroSelected) {
                let liveSurvivors = 0;
                for (let i = 0; i < entities.length; i++) {
                    const e = entities[i];
                    if (!e.isDead && !e.isZombie && !e.isRobo && !e.isTransforming) liveSurvivors++;
                }
                if (timeLeft <= 0) {
                    if (liveSurvivors > 0) {
                        triggerInfectionSurvivorWin();
                    } else {
                        triggerInfectionZombiesWin();
                    }
                } else if (liveSurvivors === 0) {
                    triggerInfectionZombiesWin();
                }
            }
        }
    } else if (currentMode === 'DODGEBALL') {
        if (typeof updateDodgeballRound === 'function') {
            updateDodgeballRound(dt);
        }
    }




    // Smooth camera lookahead for dodgeball carrier:
    // "the lookahead is now only 5%, and the camera slowly pans to the new lookahead value and pans out once the ball is shot or the player is killed."
    const isPlayerHoldingBall = Boolean(player && !player.isDead && player.heldDodgeball);
    if (typeof dodgeballCameraLookaheadFactor === 'undefined') {
        dodgeballCameraLookaheadFactor = 0.0;
    }
    if (isPlayerHoldingBall) {
        // Slowly pans to the new lookahead value
        dodgeballCameraLookaheadFactor += (1.0 - dodgeballCameraLookaheadFactor) * Math.min(1.0, 1.2 * dt);
    } else {
        // Slowly pans out once the ball is shot or the player is killed
        dodgeballCameraLookaheadFactor += (0.0 - dodgeballCameraLookaheadFactor) * Math.min(1.0, 1.2 * dt);
        if (dodgeballCameraLookaheadFactor < 0.0005) dodgeballCameraLookaheadFactor = 0.0;
    }
    if (typeof window !== 'undefined') {
        window.dodgeballCameraLookaheadFactor = dodgeballCameraLookaheadFactor;
    }

    if (player && !player.isDead) {
        if (player.justRespawned) {
            player.justRespawned = false;
            camera.x = player.x - width / 2;
            camera.y = player.y - height / 2;
        } else {
            const leadX = (player.vx || 0) * (typeof cameraLookahead !== 'undefined' ? cameraLookahead : 0);
            const leadY = (player.vy || 0) * (typeof cameraLookahead !== 'undefined' ? cameraLookahead : 0);

            // 5% screen lookahead along player's facing direction while holding ball
            let dbLookaheadX = 0;
            let dbLookaheadY = 0;
            if (dodgeballCameraLookaheadFactor > 0.0001) {
                dbLookaheadX = Math.cos(player.angle) * (width * 0.05) * dodgeballCameraLookaheadFactor;
                dbLookaheadY = Math.sin(player.angle) * (height * 0.05) * dodgeballCameraLookaheadFactor;
            }

            const targetCamX = player.x + leadX + dbLookaheadX - width / 2;
            const targetCamY = player.y + leadY + dbLookaheadY - height / 2;
            let followSpeed = (typeof cameraFollowSpeed !== 'undefined') ? cameraFollowSpeed : 6.5;
            if (typeof dodgeballCameraPanTimer === 'number' && dodgeballCameraPanTimer > 0) {
                dodgeballCameraPanTimer = Math.max(0, dodgeballCameraPanTimer - dt);
                followSpeed = 5.2; // Smooth cinematic pan to newly possessed teammate bot
            }
            const camStep = Math.min(1.0, followSpeed * dt);
            camera.x += (targetCamX - camera.x) * camStep;
            camera.y += (targetCamY - camera.y) * camStep;
        }
    } else if (player && player.isDead && !isGameOver) {
        if (playerHeadRagdoll && playerHeadRagdoll.nodes && playerHeadRagdoll.nodes.length > 0) {
            const headNode = playerHeadRagdoll.nodes[0];

            // Smoothly pan out residual lookahead offset if player was killed while holding ball
            let dbDeadLookaheadX = 0;
            let dbDeadLookaheadY = 0;
            if (dodgeballCameraLookaheadFactor > 0.0001) {
                dbDeadLookaheadX = Math.cos(player.angle) * (width * 0.05) * dodgeballCameraLookaheadFactor;
                dbDeadLookaheadY = Math.sin(player.angle) * (height * 0.05) * dodgeballCameraLookaheadFactor;
            }

            const targetCamX = headNode.x + dbDeadLookaheadX - width / 2;
            const targetCamY = headNode.y + dbDeadLookaheadY - height / 2;
            const deadFollowSpeed = (typeof cameraDeadFollowSpeed !== 'undefined') ? cameraDeadFollowSpeed : 14.4;
            const deadCamStep = Math.min(1.0, deadFollowSpeed * dt);
            camera.x += (targetCamX - camera.x) * deadCamStep;
            camera.y += (targetCamY - camera.y) * deadCamStep;
        }
        if (currentMode !== 'DODGEBALL') {
            playerDeathTimer -= dt;
            if (playerDeathTimer <= 0) {
                respawnPlayerInPlace();
            }
        }
    }

    if (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.isActive) {
        rendererPixi.render(camera, width, height, dt);
    }

    updateXpBarHUD();
    if (typeof updateControlsHintFade === 'function') {
        updateControlsHintFade(dt);
    }
    requestAnimationFrame(gameLoop);
}

setInterval(updateLeaderboard, 350);

function startApplication() {
    resize();
    // 1. Ensure settings DOM is mounted & discovered before hydration
    if (typeof mountSettingsTabsUI === 'function') {
        mountSettingsTabsUI();
    }
    if (typeof syncSpawnItemOptions === 'function') {
        syncSpawnItemOptions();
    }
    const reg = (typeof window !== 'undefined') ? window.ConfigRegistry : null;
    if (reg && typeof reg.discoverDOMInputs === 'function') {
        reg.discoverDOMInputs();
    }

    // 2–5. Hydrate versioned auto-config (merged over defaults) and restore bootup/mode state
    let hydratedMode = currentMode || 'HARVEST';
    try {
        if (reg && typeof reg.hydrateAutoConfig === 'function') {
            const result = reg.hydrateAutoConfig();
            const state = result && result.state;
            if (state && state.modeState) {
                if (state.modeState.currentMode) {
                    hydratedMode = state.modeState.currentMode;
                }
                const prevHydrating = reg._isHydrating;
                reg._isHydrating = true;
                try {
                    if (typeof reg.applySavedBootupChoices === 'function') {
                        reg.applySavedBootupChoices();
                    }
                    if (state.modeState.mapSize && typeof setMapSize === 'function' && hydratedMode !== 'ROBO' && hydratedMode !== 'DODGEBALL') {
                        const sz = reg._labelToMapSize(state.modeState.mapSize);
                        const btnMap = (sz === 2200) ? btnMapSmall : (sz === 4800 ? btnMapLarge : btnMapMedium);
                        setMapSize(sz, btnMap, false);
                    }
                    setGameMode(hydratedMode);
                } finally {
                    reg._isHydrating = prevHydrating;
                }
            } else {
                setGameMode(hydratedMode);
            }
        } else {
            setGameMode(hydratedMode);
        }
    } catch (e) {
        console.warn('LocalStorage auto-restore skipped:', e);
        setGameMode(currentMode || 'HARVEST');
    }

    // Initialize Hybrid PixiJS WebGL Renderer
    if (typeof RendererPixi === 'function') {
        rendererPixi = new RendererPixi();
        rendererPixi.init();
        window.rendererPixi = rendererPixi;
    }

    // 6. Initialize bootup wizard (respects saved bootupCompleted flag)
    if (typeof initBootupWizard === 'function') {
        initBootupWizard();
    }
    requestAnimationFrame(gameLoop);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startApplication);
} else {
    startApplication();
}

// ConfigRegistry, variable bindings, and export/import handlers are maintained in js/config.js