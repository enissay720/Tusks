/**
 * js/ui_mode_controls.js
 * Game mode switching, map sizing, population slider sync, and menu triggers.
 */

function updateReinforcementHUD() {
    if (!player) return;
    hudReinforceCountText.innerText = `${player.reinforcements} / ${player.maxReinforcements}`;
    hudReinforcePips.innerHTML = '';
    for (let i = 0; i < player.maxReinforcements; i++) {
        const pip = document.createElement('div');
        const activeColor = (currentMode === 'HARVEST') ? 'bg-emerald-600' : 'bg-sky-600';
        pip.className = `w-4 h-2 rounded-sm ${i < player.reinforcements ? activeColor : 'bg-slate-400/40'}`;
        hudReinforcePips.appendChild(pip);
    }
}

function updateSettingsModeGroups() {
    [setGroupFFA, setGroupTDM, setGroupRobo].filter(Boolean).forEach(g => g.classList.add('hidden'));
    if (currentMode === 'FFA' && setGroupFFA) setGroupFFA.classList.remove('hidden');
    else if (currentMode === 'TDM' && setGroupTDM) setGroupTDM.classList.remove('hidden');
    else if (currentMode === 'ROBO' && setGroupRobo) setGroupRobo.classList.remove('hidden');
}

function toggleClassSafe(el, cls, force) {
    if (!el || !el.classList) return;
    if (typeof el.classList.toggle === 'function') {
        el.classList.toggle(cls, force);
    } else {
        if (force) el.classList.add(cls);
        else el.classList.remove(cls);
    }
}

function clearPlacementOverlay() {
    if (typeof isPlacementMode !== 'undefined') isPlacementMode = false;
    if (typeof isDeleteMode !== 'undefined') isDeleteMode = false;
    if (typeof document !== 'undefined' && typeof document.getElementById === 'function') {
        const placementPrompt = document.getElementById('hudPlacementPrompt');
        if (placementPrompt && placementPrompt.classList) placementPrompt.classList.add('hidden');
    }
}

function clearDodgeballOverlays() {
    if (typeof dodgeballCountdownTimer !== 'undefined') dodgeballCountdownTimer = -1.0;
    if (typeof dodgeballRoundOverTimer !== 'undefined') dodgeballRoundOverTimer = 0.0;
    if (typeof dodgeballRoundOverElapsed !== 'undefined') dodgeballRoundOverElapsed = 0.0;
    if (typeof isDodgeballNewRoundReady !== 'undefined') isDodgeballNewRoundReady = false;
    if (typeof dodgeballRoundWinner !== 'undefined') dodgeballRoundWinner = 0;
    if (typeof isDodgeballControlPromptVisible !== 'undefined') isDodgeballControlPromptVisible = false;
    if (typeof dodgeballPromptFlashTimer !== 'undefined') dodgeballPromptFlashTimer = 0.0;
    if (typeof dodgeballLastCountdownCue !== 'undefined') dodgeballLastCountdownCue = '';
    if (typeof dodgeballPendingCountdownCue !== 'undefined') dodgeballPendingCountdownCue = '';

    if (typeof globalThis !== 'undefined') {
        globalThis.isDodgeballNewRoundReady = false;
        globalThis.dodgeballRoundOverElapsed = 0.0;
        globalThis.isDodgeballControlPromptVisible = false;
        globalThis.dodgeballPromptFlashTimer = 0.0;
    }
    if (typeof window !== 'undefined') {
        window.isDodgeballNewRoundReady = false;
        window.dodgeballRoundOverElapsed = 0.0;
        window.isDodgeballControlPromptVisible = false;
        window.dodgeballPromptFlashTimer = 0.0;
    }

    if (typeof document !== 'undefined' && typeof document.getElementById === 'function') {
        const countdownBox = document.getElementById('hudDodgeballCountdownBox');
        if (countdownBox && countdownBox.classList) countdownBox.classList.add('hidden');
        const countdownText = document.getElementById('hudDodgeballCountdownText');
        if (countdownText) countdownText.innerText = '';
        const countdownSubtext = document.getElementById('hudDodgeballCountdownSubtext');
        if (countdownSubtext) countdownSubtext.innerText = '';
        const newRoundPrompt = document.getElementById('hudDodgeballNewRoundPrompt');
        if (newRoundPrompt && newRoundPrompt.classList) newRoundPrompt.classList.add('hidden');
        const controlPrompt = document.getElementById('hudDodgeballControlPrompt');
        if (controlPrompt && controlPrompt.classList) controlPrompt.classList.add('hidden');
        const dbRoster = (typeof hudDodgeballRoster !== 'undefined' && hudDodgeballRoster) ? hudDodgeballRoster : document.getElementById('hudDodgeballRoster');
        if (dbRoster && dbRoster.classList) dbRoster.classList.add('hidden');
    }
}

function updateDodgeballUIState(isDodgeball) {
    // 1. Obstacles
    const selObs = document.getElementById('selObstacles');
    if (selObs) {
        selObs.disabled = isDodgeball;
        const obsContainer = (typeof selObs.closest === 'function' ? (selObs.closest('.stone-card') || selObs.closest('.bg-slate-50')) : null) || selObs.parentElement;
        if (obsContainer) {
            toggleClassSafe(obsContainer, 'opacity-40', isDodgeball);
            toggleClassSafe(obsContainer, 'pointer-events-none', isDodgeball);
        }
    }
    if (isDodgeball) {
        obstacleSetting = 'off';
        obstacles = [];
    } else if (selObs) {
        obstacleSetting = selObs.value;
    }

    // 2. Fauna
    const cbFauna = document.getElementById('cbThemeFauna');
    if (cbFauna) {
        cbFauna.disabled = isDodgeball;
        const faunaContainer = (typeof cbFauna.closest === 'function' ? cbFauna.closest('.border-t') : null) || cbFauna.parentElement;
        if (faunaContainer) {
            toggleClassSafe(faunaContainer, 'opacity-40', isDodgeball);
            toggleClassSafe(faunaContainer, 'pointer-events-none', isDodgeball);
        }
        if (isDodgeball) {
            faunaEnabled = false;
            if (typeof envFish !== 'undefined' && Array.isArray(envFish)) envFish.length = 0;
            if (typeof envCrabs !== 'undefined' && Array.isArray(envCrabs)) envCrabs.length = 0;
            if (typeof envSquids !== 'undefined' && Array.isArray(envSquids)) envSquids.length = 0;
        } else {
            faunaEnabled = cbFauna.checked;
            if (faunaEnabled && typeof initEnvironment === 'function' && typeof envFish !== 'undefined' && envFish.length === 0) {
                initEnvironment(ARENA_SIZE);
            }
        }
    }

    // 3. Foliage
    const cbFoliage = document.getElementById('cbThemeFoliage');
    if (cbFoliage) {
        cbFoliage.disabled = isDodgeball;
        const foliageContainer = (typeof cbFoliage.closest === 'function' ? cbFoliage.closest('.border-t') : null) || cbFoliage.parentElement;
        if (foliageContainer) {
            toggleClassSafe(foliageContainer, 'opacity-40', isDodgeball);
            toggleClassSafe(foliageContainer, 'pointer-events-none', isDodgeball);
        }
        if (isDodgeball) {
            foliageEnabled = false;
            if (typeof envGrass !== 'undefined' && Array.isArray(envGrass)) envGrass.length = 0;
            if (typeof envKelp !== 'undefined' && Array.isArray(envKelp)) envKelp.length = 0;
        } else {
            foliageEnabled = cbFoliage.checked;
            if (foliageEnabled && typeof initEnvironment === 'function' && typeof envGrass !== 'undefined' && envGrass.length === 0) {
                initEnvironment(ARENA_SIZE);
            }
        }
    }

    // 4. Map Size Buttons
    const mapBtns = [btnMapSmall, btnMapMedium, btnMapLarge].filter(Boolean);
    if (isDodgeball) {
        mapBtns.forEach(b => {
            b.disabled = true;
            b.classList.add('opacity-40', 'cursor-not-allowed');
            b.classList.remove('hover:bg-gray-100', 'cursor-pointer');
        });
        if (mapLockNotice) {
            mapLockNotice.classList.remove('hidden');
            mapLockNotice.innerText = 'Locked to Dodgeball Arena (2090x1188)';
        }
    } else if (currentMode !== 'ROBO') {
        mapBtns.forEach(b => {
            b.disabled = false;
            b.classList.remove('opacity-40', 'cursor-not-allowed');
            b.classList.add('cursor-pointer');
        });
        if (mapLockNotice) {
            mapLockNotice.classList.add('hidden');
        }
    }

    // 5. XP orbs removed in dodgeball mode
    if (isDodgeball) {
        if (typeof xpOrbs !== 'undefined' && Array.isArray(xpOrbs)) {
            xpOrbs.length = 0;
        }
    }

    // 6. Dodgeball Whale Icons HUD Roster & Text Overlays
    const dbRoster = (typeof hudDodgeballRoster !== 'undefined' && hudDodgeballRoster) ? hudDodgeballRoster : document.getElementById('hudDodgeballRoster');
    if (isDodgeball) {
        if (dbRoster) {
            dbRoster.classList.remove('hidden');
            if (typeof updateDodgeballWhalesHUD === 'function') {
                updateDodgeballWhalesHUD();
            }
        }
    } else {
        clearDodgeballOverlays();
    }
}

function updateArenaUIState(isArena) {
    const isLocked = Boolean(isArena);
    // 1. Obstacles disabled
    const selObs = document.getElementById('selObstacles');
    if (selObs) {
        selObs.disabled = isLocked;
        const obsContainer = (typeof selObs.closest === 'function' ? (selObs.closest('.stone-card') || selObs.closest('.bg-slate-50')) : null) || selObs.parentElement;
        if (obsContainer) {
            toggleClassSafe(obsContainer, 'opacity-40', isLocked);
            toggleClassSafe(obsContainer, 'pointer-events-none', isLocked);
        }
    }
    if (isLocked) {
        obstacleSetting = 'off';
        obstacles = [];
    } else if (selObs && currentMode !== 'DODGEBALL') {
        obstacleSetting = selObs.value;
    }

    // 2. Fauna disabled
    const cbFauna = document.getElementById('cbThemeFauna');
    if (cbFauna) {
        cbFauna.disabled = isLocked;
        const faunaContainer = (typeof cbFauna.closest === 'function' ? cbFauna.closest('.border-t') : null) || cbFauna.parentElement;
        if (faunaContainer) {
            toggleClassSafe(faunaContainer, 'opacity-40', isLocked);
            toggleClassSafe(faunaContainer, 'pointer-events-none', isLocked);
        }
        if (isLocked) {
            faunaEnabled = false;
            if (typeof envFish !== 'undefined' && Array.isArray(envFish)) envFish.length = 0;
            if (typeof envCrabs !== 'undefined' && Array.isArray(envCrabs)) envCrabs.length = 0;
            if (typeof envSquids !== 'undefined' && Array.isArray(envSquids)) envSquids.length = 0;
        } else if (currentMode !== 'DODGEBALL') {
            faunaEnabled = cbFauna.checked;
        }
    }

    // 3. Foliage disabled
    const cbFoliage = document.getElementById('cbThemeFoliage');
    if (cbFoliage) {
        cbFoliage.disabled = isLocked;
        const foliageContainer = (typeof cbFoliage.closest === 'function' ? cbFoliage.closest('.border-t') : null) || cbFoliage.parentElement;
        if (foliageContainer) {
            toggleClassSafe(foliageContainer, 'opacity-40', isLocked);
            toggleClassSafe(foliageContainer, 'pointer-events-none', isLocked);
        }
        if (isLocked) {
            foliageEnabled = false;
            if (typeof envGrass !== 'undefined' && Array.isArray(envGrass)) envGrass.length = 0;
            if (typeof envKelp !== 'undefined' && Array.isArray(envKelp)) envKelp.length = 0;
        } else if (currentMode !== 'DODGEBALL') {
            foliageEnabled = cbFoliage.checked;
        }
    }

    // 4. Map Size locked to circular Arena
    const mapBtns = [btnMapSmall, btnMapMedium, btnMapLarge].filter(Boolean);
    if (isLocked) {
        const arenaDiam = (typeof ARENA_CIRCLE_DIAMETER !== 'undefined') ? ARENA_CIRCLE_DIAMETER : 2400;
        mapBtns.forEach(b => {
            b.disabled = true;
            b.classList.add('opacity-40', 'cursor-not-allowed');
            b.classList.remove('hover:bg-gray-100', 'cursor-pointer');
        });
        if (mapLockNotice) {
            mapLockNotice.classList.remove('hidden');
            mapLockNotice.innerText = `Locked to Circular Arena (${arenaDiam}x${arenaDiam})`;
        }
    }

    // 5. XP orbs removed in Arena mode
    if (isLocked && typeof xpOrbs !== 'undefined' && Array.isArray(xpOrbs)) {
        xpOrbs.length = 0;
    }
}

function setGameMode(mode) {
    if (mode === 'MOTHERSHIP' || mode === 'ROBO') mode = 'HARVEST';
    currentMode = mode;
    const reg = (typeof window !== 'undefined') ? window.ConfigRegistry : null;
    if (reg && typeof reg.updateModeState === 'function') {
        reg.updateModeState({ currentMode: mode }, true);
    }
    if (reg && typeof reg.getModeAiCounts === 'function') {
        const savedAi = reg.getModeAiCounts(mode);
        const modeKey = String(mode || '').toLowerCase();
        if (savedAi) {
            const prevHydrating = reg._isHydrating;
            reg._isHydrating = true;
            try {
                if (modeKey === 'ffa' && typeof savedAi.bots === 'number') {
                    syncBotsFFA(savedAi.bots);
                } else if (modeKey === 'tdm') {
                    if (typeof savedAi.friendly === 'number') syncFriendlyTDM(savedAi.friendly);
                    if (typeof savedAi.enemy === 'number') syncEnemyTDM(savedAi.enemy);
                }
            } finally {
                reg._isHydrating = prevHydrating;
            }
        }
    }
    clearPlacementOverlay();
    const modeBtns = [btnModeFFA, btnModeTDM, btnModeRobo, btnModeHarvest, btnModeInfection, btnModeDodgeball, btnModeArena].filter(Boolean);
    modeBtns.forEach(btn => {
        btn.className = "stone-btn mode-select-btn py-2 px-1 text-center text-[10px]";
    });

    [mmGroupFFA, mmGroupTDM, mmGroupRobo].filter(Boolean).forEach(g => g.classList.add('hidden'));
    updateSettingsModeGroups();

    if (typeof player !== 'undefined' && player) {
        if (mode === 'TDM') {
            player.color = '#1e88e5'; // In TDM player is always blue
        } else if (!player.isRobo && !player.isZombie) {
            // Globally, player can be any random color
            if (!player.color || player.color === '#1e88e5' || player.color === '#3b82f6') {
                player.color = NARWHAL_COLORS[Math.floor(Math.random() * NARWHAL_COLORS.length)];
            }
        }
        if (mode === 'DODGEBALL') {
            player.jerseyNumber = 1;
            player.jerseyTeam = 1;
            if (player.visualVariant) player.visualVariant.capeType = 0;
        } else if (player.visualVariant) {
            player.visualVariant.capeType = (typeof cosmeticsPlayerCape !== 'undefined') ? cosmeticsPlayerCape : 0;
        }
    }

    if (typeof updateCosmeticsTabState === 'function') {
        updateCosmeticsTabState();
    } else if (typeof window !== 'undefined' && typeof window.updateCosmeticsTabState === 'function') {
        window.updateCosmeticsTabState();
    }

    // Synchronize 'O' menu dropdown: Only display active mode option, locked to prevent switching in 'O' menu
    const selGM = document.getElementById('selGameMode');
    if (selGM) {
        selGM.innerHTML = '';
        const opt = document.createElement('option');
        opt.value = mode;
        opt.textContent = mode === 'HARVEST' ? 'Harvest Mode (Active)' :
                          mode === 'INFECTION' ? 'Infection Outbreak (Active)' :
                          mode === 'FFA' ? 'Free-For-All (Active)' :
                          mode === 'DODGEBALL' ? 'Dodgeball Arena (Active)' :
                          mode === 'ARENA' ? 'Byzantine Arena (Active)' :
                          'Team Deathmatch (Active)';
        opt.selected = true;
        selGM.appendChild(opt);
        selGM.disabled = true;
        selGM.title = "Game mode is locked during match. Change game mode from the Main Menu.";
    }

    // Toggle Modes tab sub-panels dynamically: Only show options for the active mode
    const panelMS = document.getElementById('modePanelMothership');
    const panelHarvest = document.getElementById('modePanelHarvest');
    const panelInfection = document.getElementById('modePanelInfection');
    const panelFFA = document.getElementById('modePanelFFA');
    const panelTDM = document.getElementById('modePanelTDM');
    const obsLockNotice = document.getElementById('modesObstacleLockNotice');

    if (panelMS) panelMS.classList.add('hidden');
    if (panelHarvest) toggleClassSafe(panelHarvest, 'hidden', mode !== 'HARVEST');
    if (panelInfection) toggleClassSafe(panelInfection, 'hidden', mode !== 'INFECTION');
    if (panelFFA) toggleClassSafe(panelFFA, 'hidden', mode !== 'FFA');
    if (panelTDM) toggleClassSafe(panelTDM, 'hidden', mode !== 'TDM');
    if (obsLockNotice) toggleClassSafe(obsLockNotice, 'hidden', mode !== 'HARVEST');

    // Handle Harvest Mode 2% locked obstacle rule
    const selObs = document.getElementById('selObstacles');
    if (selObs && mode !== 'DODGEBALL' && mode !== 'ARENA') {
        if (mode === 'HARVEST') {
            selObs.disabled = true;
            selObs.style.opacity = '0.5';
            selObs.title = "Obstacles locked to 2% coverage in Harvest Mode";
        } else {
            selObs.disabled = false;
            selObs.style.opacity = '';
            selObs.title = "";
        }
    }

    if (mode === 'DODGEBALL') {
        ARENA_WIDTH = 2090;
        ARENA_HEIGHT = 1188; // 5% less wide (2200*0.95) & 10% shorter (1320*0.90)
        ARENA_SIZE = 2090;
        dodgeballLeftTeam = (Math.random() < 0.5) ? 1 : 2;
        dodgeballRightTeam = (dodgeballLeftTeam === 1) ? 2 : 1;
        updateArenaUIState(false);
        updateDodgeballUIState(true);
        if (hudHotlineBox) hudHotlineBox.classList.add('hidden');
        if (hudHotlinePrompt) hudHotlinePrompt.classList.add('hidden');
    } else if (mode === 'ARENA') {
        if (typeof sfx !== 'undefined' && sfx) {
            if (typeof sfx.stopDodgeballWhoosh === 'function') sfx.stopDodgeballWhoosh();
            if (typeof sfx.stopDazeSFX === 'function') sfx.stopDazeSFX();
        }
        const arenaDiam = (typeof ARENA_CIRCLE_DIAMETER !== 'undefined') ? ARENA_CIRCLE_DIAMETER : 2400;
        ARENA_WIDTH = arenaDiam;
        ARENA_HEIGHT = arenaDiam;
        ARENA_SIZE = arenaDiam;
        updateDodgeballUIState(false);
        updateArenaUIState(true);
        if (hudHotlineBox) hudHotlineBox.classList.add('hidden');
        if (hudHotlinePrompt) hudHotlinePrompt.classList.add('hidden');
    } else {
        if (typeof sfx !== 'undefined' && sfx) {
            if (typeof sfx.stopDodgeballWhoosh === 'function') sfx.stopDodgeballWhoosh();
            if (typeof sfx.stopDazeSFX === 'function') sfx.stopDazeSFX();
        }
        ARENA_WIDTH = ARENA_SIZE;
        ARENA_HEIGHT = ARENA_SIZE;
        updateDodgeballUIState(false);
        updateArenaUIState(false);

        if (mode === 'ROBO') {
            if (mapLockNotice) mapLockNotice.classList.remove('hidden');
            [btnMapSmall, btnMapMedium, btnMapLarge].filter(Boolean).forEach(b => {
                b.disabled = true;
                b.classList.add('opacity-40', 'cursor-not-allowed');
                b.classList.remove('hover:bg-gray-100', 'cursor-pointer');
            });
            setMapSize(3400, btnMapMedium, true);
            if (hudHotlineBox) hudHotlineBox.classList.remove('hidden');
            if (hudHotlinePrompt) hudHotlinePrompt.classList.remove('hidden');
        } else if (mode === 'HARVEST') {
            if (mapLockNotice) mapLockNotice.classList.add('hidden');
            [btnMapSmall, btnMapMedium, btnMapLarge].filter(Boolean).forEach(b => {
                b.disabled = false;
                b.classList.remove('opacity-40', 'cursor-not-allowed');
                b.classList.add('cursor-pointer');
            });
            // Reinforcements are spawnable in Mothership and Harvest!
            if (hudHotlineBox) hudHotlineBox.classList.remove('hidden');
            if (hudHotlinePrompt) hudHotlinePrompt.classList.remove('hidden');
        } else {
            if (mapLockNotice) mapLockNotice.classList.add('hidden');
            [btnMapSmall, btnMapMedium, btnMapLarge].filter(Boolean).forEach(b => {
                b.disabled = false;
                b.classList.remove('opacity-40', 'cursor-not-allowed');
                b.classList.add('cursor-pointer');
            });
            if (hudHotlineBox) hudHotlineBox.classList.add('hidden');
            if (hudHotlinePrompt) hudHotlinePrompt.classList.add('hidden');
        }
    }

    if (mode === 'FFA') {
        if (btnModeFFA) btnModeFFA.className = "stone-btn mode-select-btn is-active py-2 px-1 text-center text-[10.5px]";
        if (modeDescription) modeDescription.innerText = "Free For All: Every organic narwhal for itself.";
        if (mmGroupFFA) mmGroupFFA.classList.remove('hidden');
        if (hudModeTag) hudModeTag.innerText = "Free For All";
        if (hudTeamInfo) hudTeamInfo.innerText = "Team 1: Lone Narwhal";
        if (hudMissionTimerBox) hudMissionTimerBox.classList.add('hidden');
        if (hudHarvestTracker) hudHarvestTracker.classList.add('hidden');
        if (hudDodgeballRoster) hudDodgeballRoster.classList.add('hidden');
        if (hudDodgeballControlPrompt) hudDodgeballControlPrompt.classList.add('hidden');
    } else if (mode === 'TDM') {
        if (btnModeTDM) btnModeTDM.className = "stone-btn mode-select-btn is-active py-2 px-1 text-center text-[10.5px]";
        if (modeDescription) modeDescription.innerText = "Team Deathmatch: Blue Allies (Team 1) vs. Red Rivals (Team 2).";
        if (mmGroupTDM) mmGroupTDM.classList.remove('hidden');
        if (hudModeTag) hudModeTag.innerText = "Team Deathmatch";
        if (hudTeamInfo) hudTeamInfo.innerText = "Team 1 (Blue): Defeat the Red Team";
        if (hudMissionTimerBox) hudMissionTimerBox.classList.add('hidden');
        if (hudHarvestTracker) hudHarvestTracker.classList.add('hidden');
        if (hudDodgeballRoster) hudDodgeballRoster.classList.add('hidden');
        if (hudDodgeballControlPrompt) hudDodgeballControlPrompt.classList.add('hidden');
    } else if (mode === 'ROBO') {
        if (btnModeRobo) btnModeRobo.className = "stone-btn mode-select-btn is-active py-2 px-1 text-center text-[10.5px]";
        if (modeDescription) modeDescription.innerText = "Mothership Hunt: Destroy all 3 Titan Motherships and their drone escorts within 2 minutes.";
        if (mmGroupRobo) mmGroupRobo.classList.remove('hidden');
        if (hudModeTag) hudModeTag.innerText = "Mothership Hunt";
        if (hudTeamInfo) hudTeamInfo.innerText = "Target: Destroy all 3 Motherships before time runs out";
        if (hudMissionTimerBox) hudMissionTimerBox.classList.remove('hidden');
        if (hudMothershipFleetStatus) hudMothershipFleetStatus.classList.remove('hidden');
        if (hudHarvestTracker) hudHarvestTracker.classList.add('hidden');
        if (hudDodgeballRoster) hudDodgeballRoster.classList.add('hidden');
        if (hudDodgeballControlPrompt) hudDodgeballControlPrompt.classList.add('hidden');
    } else if (mode === 'HARVEST') {
        if (btnModeHarvest) btnModeHarvest.className = "stone-btn mode-select-btn is-active py-2 px-1 text-center text-[10.5px]";
        if (modeDescription) modeDescription.innerText = "Harvest Mode: Defend mineral deposits, call reinforcements, and repel robotic harvesters.";
        if (hudModeTag) hudModeTag.innerText = "Harvest Defense";
        if (hudTeamInfo) hudTeamInfo.innerText = "Target: Protect at least 3 of 5 mineral deposits";
        if (hudMissionTimerBox) hudMissionTimerBox.classList.add('hidden');
        if (hudHarvestTracker) hudHarvestTracker.classList.remove('hidden');
        if (hudDodgeballRoster) hudDodgeballRoster.classList.add('hidden');
        if (hudDodgeballControlPrompt) hudDodgeballControlPrompt.classList.add('hidden');
    } else if (mode === 'INFECTION') {
        if (btnModeInfection) btnModeInfection.className = "stone-btn mode-select-btn is-active py-2 px-1 text-center text-[10.5px]";
        if (modeDescription) modeDescription.innerText = "Infection Outbreak: Survive the 2-minute outbreak or infect all survivors.";
        if (hudModeTag) hudModeTag.innerText = "Infection Outbreak";
        if (hudTeamInfo) hudTeamInfo.innerText = "Survivors: 16 | Infected: 0";
        if (hudMissionTimerBox) hudMissionTimerBox.classList.remove('hidden');
        if (hudMothershipFleetStatus) hudMothershipFleetStatus.classList.add('hidden');
        if (hudHarvestTracker) hudHarvestTracker.classList.add('hidden');
        if (hudDodgeballRoster) hudDodgeballRoster.classList.add('hidden');
        if (hudDodgeballControlPrompt) hudDodgeballControlPrompt.classList.add('hidden');
    } else if (mode === 'DODGEBALL') {
        if (btnModeDodgeball) btnModeDodgeball.className = "stone-btn mode-select-btn is-active py-2 px-1 text-center text-[10px]";
        if (modeDescription) modeDescription.innerText = "Dodgeball Arena: Team dodgeball in a 2090x1188 court. Blue (Team 1) vs Red (Team 2).";
        if (hudModeTag) hudModeTag.innerText = "Dodgeball Arena";
        const leftName = (dodgeballLeftTeam === 1) ? 'Blue (Team 1)' : 'Red (Team 2)';
        const rightName = (dodgeballRightTeam === 1) ? 'Blue (Team 1)' : 'Red (Team 2)';
        if (hudTeamInfo) hudTeamInfo.innerText = `Court: Left ${leftName} | Right ${rightName}`;
        if (hudMissionTimerBox) hudMissionTimerBox.classList.add('hidden');
        if (hudMothershipFleetStatus) hudMothershipFleetStatus.classList.add('hidden');
        if (hudHarvestTracker) hudHarvestTracker.classList.add('hidden');
        if (hudDodgeballRoster) {
            hudDodgeballRoster.classList.remove('hidden');
            if (typeof updateDodgeballWhalesHUD === 'function') updateDodgeballWhalesHUD();
        }
    } else if (mode === 'ARENA') {
        if (btnModeArena) btnModeArena.className = "stone-btn mode-select-btn is-active py-2 px-1 text-center text-[10px]";
        if (modeDescription) modeDescription.innerText = "Byzantine Arena: Clean circular mosaic arena with randomly spawned weapons, shields, and armor clumps.";
        if (hudModeTag) hudModeTag.innerText = "Byzantine Arena";
        if (hudTeamInfo) hudTeamInfo.innerText = "Circular Mosaic Arena — Armaments Only";
        if (hudMissionTimerBox) hudMissionTimerBox.classList.add('hidden');
        if (hudMothershipFleetStatus) hudMothershipFleetStatus.classList.add('hidden');
        if (hudHarvestTracker) hudHarvestTracker.classList.add('hidden');
        if (hudDodgeballRoster) hudDodgeballRoster.classList.add('hidden');
        if (hudDodgeballControlPrompt) hudDodgeballControlPrompt.classList.add('hidden');
    }
}

if (btnModeFFA) btnModeFFA.addEventListener('click', () => setGameMode('FFA'));
if (btnModeTDM) btnModeTDM.addEventListener('click', () => setGameMode('TDM'));
if (btnModeRobo) btnModeRobo.addEventListener('click', () => setGameMode('ROBO'));
if (btnModeHarvest) btnModeHarvest.addEventListener('click', () => setGameMode('HARVEST'));
if (btnModeInfection) btnModeInfection.addEventListener('click', () => setGameMode('INFECTION'));
if (btnModeDodgeball) btnModeDodgeball.addEventListener('click', () => setGameMode('DODGEBALL'));
if (btnModeArena) btnModeArena.addEventListener('click', () => setGameMode('ARENA'));

function setMapSize(size, activeBtn, isForced = false) {
    if ((currentMode === 'ROBO' || currentMode === 'DODGEBALL' || currentMode === 'ARENA') && !isForced) return;
    ARENA_SIZE = size;
    ARENA_WIDTH = size;
    ARENA_HEIGHT = size;
    [btnMapSmall, btnMapMedium, btnMapLarge].filter(Boolean).forEach(b => {
        b.className = "stone-btn map-select-btn py-2 px-2 text-center";
    });
    if (activeBtn) {
        activeBtn.className = "stone-btn map-select-btn is-active py-2 px-2 text-center";
        if (currentMode === 'ROBO') activeBtn.classList.add('opacity-100');
    }
    if (!isForced && typeof window !== 'undefined' && window.ConfigRegistry && typeof window.ConfigRegistry.updateModeState === 'function') {
        window.ConfigRegistry.updateModeState({ mapSize: size }, true);
    }
}

btnMapSmall.addEventListener('click', () => setMapSize(2200, btnMapSmall));
btnMapMedium.addEventListener('click', () => setMapSize(3400, btnMapMedium));
btnMapLarge.addEventListener('click', () => setMapSize(4800, btnMapLarge));

const mmSlBotsFFA = document.getElementById('mmSlBotsFFA');
const mmValBotsFFA = document.getElementById('mmValBotsFFA');
const setSlBotsFFA = document.getElementById('setSlBotsFFA');
const setValBotsFFA = document.getElementById('setValBotsFFA');
function syncBotsFFA(val) {
    const parsed = parseInt(val, 10);
    if (Number.isNaN(parsed)) return;
    targetCountFFA = parsed;
    if (mmSlBotsFFA) mmSlBotsFFA.value = targetCountFFA;
    if (mmValBotsFFA) mmValBotsFFA.innerText = targetCountFFA;
    if (setSlBotsFFA) setSlBotsFFA.value = targetCountFFA;
    if (setValBotsFFA) setValBotsFFA.innerText = targetCountFFA;
    if (typeof window !== 'undefined' && window.ConfigRegistry && typeof window.ConfigRegistry.updateModeAiCount === 'function') {
        const modeKey = (typeof currentMode === 'string' && currentMode) ? currentMode.toLowerCase() : 'ffa';
        window.ConfigRegistry.updateModeAiCount(modeKey, { bots: targetCountFFA });
    }
}
mmSlBotsFFA.addEventListener('input', (e) => syncBotsFFA(e.target.value));
setSlBotsFFA.addEventListener('input', (e) => syncBotsFFA(e.target.value));

const mmSlFriendlyTDM = document.getElementById('mmSlFriendlyTDM');
const mmValFriendlyTDM = document.getElementById('mmValFriendlyTDM');
const setSlFriendlyTDM = document.getElementById('setSlFriendlyTDM');
const setValFriendlyTDM = document.getElementById('setValFriendlyTDM');
function syncFriendlyTDM(val) {
    const parsed = parseInt(val, 10);
    if (Number.isNaN(parsed)) return;
    targetFriendlyTDM = parsed;
    if (mmSlFriendlyTDM) mmSlFriendlyTDM.value = targetFriendlyTDM;
    if (mmValFriendlyTDM) mmValFriendlyTDM.innerText = targetFriendlyTDM;
    if (setSlFriendlyTDM) setSlFriendlyTDM.value = targetFriendlyTDM;
    if (setValFriendlyTDM) setValFriendlyTDM.innerText = targetFriendlyTDM;
    if (typeof window !== 'undefined' && window.ConfigRegistry && typeof window.ConfigRegistry.updateModeAiCount === 'function') {
        const modeKey = (typeof currentMode === 'string' && currentMode) ? currentMode.toLowerCase() : 'tdm';
        window.ConfigRegistry.updateModeAiCount(modeKey, { friendly: targetFriendlyTDM });
    }
}
mmSlFriendlyTDM.addEventListener('input', (e) => syncFriendlyTDM(e.target.value));
setSlFriendlyTDM.addEventListener('input', (e) => syncFriendlyTDM(e.target.value));

const mmSlEnemyTDM = document.getElementById('mmSlEnemyTDM');
const mmValEnemyTDM = document.getElementById('mmValEnemyTDM');
const setSlEnemyTDM = document.getElementById('setSlEnemyTDM');
const setValEnemyTDM = document.getElementById('setValEnemyTDM');
function syncEnemyTDM(val) {
    const parsed = parseInt(val, 10);
    if (Number.isNaN(parsed)) return;
    targetEnemyTDM = parsed;
    if (mmSlEnemyTDM) mmSlEnemyTDM.value = targetEnemyTDM;
    if (mmValEnemyTDM) mmValEnemyTDM.innerText = targetEnemyTDM;
    if (setSlEnemyTDM) setSlEnemyTDM.value = targetEnemyTDM;
    if (setValEnemyTDM) setValEnemyTDM.innerText = targetEnemyTDM;
    if (typeof window !== 'undefined' && window.ConfigRegistry && typeof window.ConfigRegistry.updateModeAiCount === 'function') {
        const modeKey = (typeof currentMode === 'string' && currentMode) ? currentMode.toLowerCase() : 'tdm';
        window.ConfigRegistry.updateModeAiCount(modeKey, { enemy: targetEnemyTDM });
    }
}
mmSlEnemyTDM.addEventListener('input', (e) => syncEnemyTDM(e.target.value));
setSlEnemyTDM.addEventListener('input', (e) => syncEnemyTDM(e.target.value));

selObstacles.addEventListener('change', (e) => {
    obstacleSetting = e.target.value;
    if (typeof generateDeepSeaObstacles === 'function') {
        generateDeepSeaObstacles();
    }
    if (typeof saveAutoConfig === 'function') {
        saveAutoConfig({ immediate: true });
    }
});

btnStartGame.addEventListener('click', () => {
    sfx.init();
    mainMenuScreen.classList.add('hidden');
    if (typeof resetControlsHintForNewMatch === 'function') {
        resetControlsHintForNewMatch();
    }
    initGame();
});
btnOpenMainMenu.addEventListener('click', () => {
    clearPlacementOverlay();
    mainMenuScreen.classList.remove('hidden');
});
