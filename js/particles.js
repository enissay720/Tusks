// Reinforcements & Interactive Input/Placement Handlers
window.addEventListener('mousemove', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
});
window.addEventListener('touchmove', (e) => {
    if (e.touches.length > 0) {
        mouse.x = e.touches[0].clientX;
        mouse.y = e.touches[0].clientY;
    }
}, { passive: true });

function createReinforcementAI(ax, ay) {
    const rName = FRIENDLY_NAMES[Math.floor(Math.random() * FRIENDLY_NAMES.length)];
    const isHarvest = (currentMode === 'HARVEST');
    const ally = new Narwhal(false, ax, ay, rName, 'DEFAULT', false, 1);
    ally.color = NARWHAL_COLORS[Math.floor(Math.random() * NARWHAL_COLORS.length)];
    ally.archetype = AI_ARCHETYPES.DEFAULT || AI_ARCHETYPES.FLANKER;
    ally.aiRole = isHarvest ? 'REINFORCEMENT_HARVEST' : 'REINFORCEMENT';
    ally.isReinforcementAI = true;

    // Lifespan: In Harvest mode defaults to 60s, otherwise advReinforceLifespan (30s)
    const lifespan = isHarvest ? harvestReinforceLifespan : advReinforceLifespan;
    ally.despawnTimer = lifespan;
    ally.maxDespawnTimer = lifespan;
    ally.fadeAlpha = 1.0;
    ally.invulnTimer = advSpawnInvuln;
    ally.isManual = true;

    // Global Rule: Across all game modes, reinforcements dynamically spawn matching player level
    ally.level = (player && !player.isDead) ? player.level : 1;
    ally.updateStats(false);
    ally.buildInitialSpine();

    entities.push(ally);
    return ally;
}

function triggerReinforcementCall() {
    // Reinforcements are strictly spawnable in Mothership (ROBO) and Harvest modes
    if (currentMode !== 'ROBO' && currentMode !== 'HARVEST') {
        return;
    }
    if (!player || player.isDead) return;

    player.maxReinforcements = advMaxReinforce;
    if (player.reinforcements > 0) {
        player.reinforcements--;
        updateReinforcementHUD();
        sfx.playReinforce();

        const spawnAngle = Math.random() * Math.PI * 2;
        const spawnDist = 130 + Math.random() * 50;
        const ax = Math.max(80, Math.min(ARENA_SIZE - 80, player.x + Math.cos(spawnAngle) * spawnDist));
        const ay = Math.max(80, Math.min(ARENA_SIZE - 80, player.y + Math.sin(spawnAngle) * spawnDist));

        createReinforcementAI(ax, ay);
    }
}

window.addEventListener('mousedown', (e) => {
    sfx.init();
    if (settingsWindow.contains(e.target) || mainMenuScreen.contains(e.target) || (!victoryScreen.classList.contains('hidden') && victoryModal.contains(e.target)) || (!gameOverScreen.classList.contains('hidden') && gameOverModal.contains(e.target))) {
        return;
    }

    if (isPlacementMode) {
        if (e.button === 0) {
            const wc = (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.worldContainer) ? rendererPixi.worldContainer : null;
            const spawnX = (wc && wc.scale && wc.scale.x > 0.01) ? ((mouse.x - wc.x) / wc.scale.x) : (mouse.x + camera.x);
            const spawnY = (wc && wc.scale && wc.scale.y > 0.01) ? ((mouse.y - wc.y) / wc.scale.y) : (mouse.y + camera.y);

            const spawnLv = (typeof placementEntityLevel !== 'undefined' && Number.isFinite(placementEntityLevel))
                ? Math.min(20, Math.max(1, Math.round(placementEntityLevel)))
                : 1;
            const spawnNoAI = Boolean(typeof placementEntityNoAI !== 'undefined' && placementEntityNoAI);
            const spawnLoadoutOpts = {
                hasTusk: (typeof placementWhaleHasTusk === 'undefined') ? true : Boolean(placementWhaleHasTusk),
                armored: (typeof placementWhaleArmored === 'undefined') ? false : Boolean(placementWhaleArmored),
                leftFlipperItem: (typeof placementWhaleLeftItem === 'string' && placementWhaleLeftItem) ? placementWhaleLeftItem : 'none',
                rightFlipperItem: (typeof placementWhaleRightItem === 'string' && placementWhaleRightItem) ? placementWhaleRightItem : 'none'
            };
            const applySpawnWhaleOpts = (whale, applyLevel = true, applyLoadout = true) => {
                if (!whale) return whale;
                if (applyLevel && typeof whale.setLevel === 'function') {
                    whale.setLevel(spawnLv, true);
                    if (typeof whale.buildInitialSpine === 'function') whale.buildInitialSpine();
                }
                if (applyLoadout && !whale.isMothership && typeof applyWhaleLoadout === 'function') {
                    applyWhaleLoadout(whale, spawnLoadoutOpts);
                }
                if (spawnNoAI) {
                    whale.isNoAI = true;
                    whale.invulnTimer = 0;
                }
                return whale;
            };

            if (typeof isDeleteMode !== 'undefined' && isDeleteMode) {
                if (typeof deleteEntityAt === 'function') {
                    deleteEntityAt(spawnX, spawnY);
                }
                return;
            }

            if (typeof placementEntityType === 'string' && placementEntityType.startsWith('obs_')) {
                const obsType = placementEntityType.slice(4);
                if (typeof spawnObstacleAt === 'function') {
                    spawnObstacleAt(obsType, spawnX, spawnY);
                }
                return;
            }

            const isGrabbablePlacement = (placementEntityType === 'mini_mine') ||
                (typeof GRABBABLE_ITEM_TYPES !== 'undefined' && GRABBABLE_ITEM_TYPES && Boolean(GRABBABLE_ITEM_TYPES[placementEntityType]));
            if (isGrabbablePlacement && typeof grabbableItems !== 'undefined' && Array.isArray(grabbableItems) && grabbableItems.length > 0 && !e.shiftKey) {
                for (let gi = 0; gi < grabbableItems.length; gi++) {
                    const gItem = grabbableItems[gi];
                    if (!gItem || gItem.isDead || gItem.state !== 'idle_world') continue;
                    const hitR = Math.max(40, (gItem.radius || 16) * 2.4);
                    const gdx = gItem.x - spawnX;
                    const gdy = gItem.y - spawnY;
                    if (gdx <= hitR && gdx >= -hitR && gdy <= hitR && gdy >= -hitR && Math.hypot(gdx, gdy) <= hitR) {
                        isPlacementMode = false;
                        if (typeof player !== 'undefined' && player && !player.isDead && !player.heldItem && !player.heldDodgeball && typeof tryPlayerGrabActiveItem === 'function') {
                            tryPlayerGrabActiveItem(player, { activeDevice: 'kbm', mouseWorldX: spawnX, mouseWorldY: spawnY });
                        }
                        return;
                    }
                }
            }

            if (placementEntityType === 'mineral') {
                spawnMineralDeposit(spawnX, spawnY);
            } else if (placementEntityType === 'mine') {
                if (typeof spawnNavalMine === 'function') spawnNavalMine(spawnX, spawnY);
            } else if (placementEntityType === 'mini_mine') {
                if (typeof spawnMiniMine === 'function') spawnMiniMine(spawnX, spawnY);
                else if (typeof spawnGrabbableItem === 'function') spawnGrabbableItem('mini_mine', spawnX, spawnY);
            } else if (typeof GRABBABLE_ITEM_TYPES !== 'undefined' && GRABBABLE_ITEM_TYPES && GRABBABLE_ITEM_TYPES[placementEntityType] && typeof spawnGrabbableItem === 'function') {
                spawnGrabbableItem(placementEntityType, spawnX, spawnY);
            } else if (placementEntityType === 'dodgeball') {
                if (typeof spawnDodgeball === 'function') spawnDodgeball(spawnX, spawnY);
            } else if (placementEntityType === 'dodgeball_team1') {
                if (typeof spawnDodgeballBot === 'function') applySpawnWhaleOpts(spawnDodgeballBot(spawnX, spawnY, 1));
            } else if (placementEntityType === 'dodgeball_team2') {
                if (typeof spawnDodgeballBot === 'function') applySpawnWhaleOpts(spawnDodgeballBot(spawnX, spawnY, 2));
            } else if (placementEntityType === 'mothership') {
                applySpawnWhaleOpts(spawnMothershipWithEscorts(spawnX, spawnY, true), false, false);
            } else if (placementEntityType === 'robowhale') {
                const robo = new Narwhal(false, spawnX, spawnY, "ROBOWHALE", 'ROBO', true, 3);
                robo.tier = 1;
                robo.invulnTimer = advSpawnInvuln;
                robo.isManual = true;
                applySpawnWhaleOpts(robo);
                entities.push(robo);
            } else if (placementEntityType === 'robowhale_t2') {
                const robo = new Narwhal(false, spawnX, spawnY, "ROBOWHALE T2", 'ROBO', true, 3);
                robo.tier = 2;
                robo.level = 10;
                robo.health = 2;
                robo.maxHealth = 2;
                robo.invulnTimer = advSpawnInvuln;
                robo.isManual = true;
                robo.updateStats(false);
                robo.buildInitialSpine();
                applySpawnWhaleOpts(robo, false);
                entities.push(robo);
            } else if (placementEntityType === 'robowhale_t3') {
                const robo = new Narwhal(false, spawnX, spawnY, "ROBOWHALE T3", 'ROBO', true, 3);
                robo.tier = 3;
                robo.level = 20;
                robo.health = 3;
                robo.maxHealth = 3;
                robo.invulnTimer = advSpawnInvuln;
                robo.isManual = true;
                robo.updateStats(false);
                robo.buildInitialSpine();
                applySpawnWhaleOpts(robo, false);
                entities.push(robo);
            } else if (placementEntityType === 'reinforcement') {
                applySpawnWhaleOpts(createReinforcementAI(spawnX, spawnY));
            } else if (placementEntityType === 'friendly') {
                const allyName = FRIENDLY_NAMES[Math.floor(Math.random() * FRIENDLY_NAMES.length)];
                const ally = new Narwhal(false, spawnX, spawnY, allyName, rollWeightedArchetype(), false, 1);
                ally.color = FRIENDLY_BLUES[Math.floor(Math.random() * FRIENDLY_BLUES.length)];
                ally.invulnTimer = advSpawnInvuln;
                ally.isManual = true;
                applySpawnWhaleOpts(ally);
                entities.push(ally);
            } else if (placementEntityType === 'enemy') {
                const enemyName = ENEMY_NAMES[Math.floor(Math.random() * ENEMY_NAMES.length)];
                const enemy = new Narwhal(false, spawnX, spawnY, enemyName, rollWeightedArchetype(), false, 2);
                enemy.color = ENEMY_REDS[Math.floor(Math.random() * ENEMY_REDS.length)];
                enemy.invulnTimer = advSpawnInvuln;
                enemy.isManual = true;
                applySpawnWhaleOpts(enemy);
                entities.push(enemy);
            } else if (placementEntityType === 'zombie') {
                applySpawnWhaleOpts(spawnZombieAt(spawnX, spawnY, true, spawnLv), false);
            } else if (placementEntityType === 'squid') {
                if (typeof spawnSquid === 'function') {
                    spawnSquid(spawnX, spawnY, {
                        isManual: true,
                        level: spawnLv,
                        hasAI: !spawnNoAI,
                        locomotionEnabled: !spawnNoAI,
                        canGrabFauna: !spawnNoAI,
                        invulnTimer: spawnNoAI ? 0 : undefined
                    });
                }
            } else {
                applySpawnWhaleOpts(spawnBotAt(spawnX, spawnY, 0, true, spawnLv, spawnLoadoutOpts), false, false);
            }
            return;
        } else if (e.button === 2) {
            isPlacementMode = false;
            if (typeof isDeleteMode !== 'undefined') isDeleteMode = false;
            return;
        }
    }

    // DODGEBALL MODE ONLY: When round is over and 2s delay has passed, left click starts a new round
    if (e.button === 0) {
        const isDodgeball = (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') || (typeof isDodgeballMode === 'function' && isDodgeballMode());
        if (isDodgeball) {
            const ready = (typeof isDodgeballNewRoundReady !== 'undefined' && isDodgeballNewRoundReady) || (typeof window !== 'undefined' && window.isDodgeballNewRoundReady);
            if (ready) {
                const fnNewRound = (typeof handleDodgeballNewRoundClick === 'function')
                    ? handleDodgeballNewRoundClick
                    : (typeof window !== 'undefined' && typeof window.handleDodgeballNewRoundClick === 'function'
                        ? window.handleDodgeballNewRoundClick
                        : null);
                if (fnNewRound && fnNewRound()) {
                    isInputDashing = false;
                    return;
                }
            }
            const roundOverTimer = (typeof dodgeballRoundOverTimer === 'number') ? dodgeballRoundOverTimer : (typeof window !== 'undefined' && typeof window.dodgeballRoundOverTimer === 'number' ? window.dodgeballRoundOverTimer : 0);
            if (roundOverTimer > 0) {
                isInputDashing = false;
                return;
            }
        }
    }

    // DODGEBALL MODE ONLY: When dead, left click to control a random bot on your team
    if (e.button === 0 && !isGameOver && player && player.isDead) {
        if ((typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') || (typeof isDodgeballMode === 'function' && isDodgeballMode())) {
            const fnControl = (typeof controlRandomTeammateBot === 'function')
                ? controlRandomTeammateBot
                : (typeof window !== 'undefined' && typeof window.controlRandomTeammateBot === 'function'
                    ? window.controlRandomTeammateBot
                    : null);
            if (fnControl) {
                const controlled = fnControl();
                if (controlled) {
                    isInputDashing = false;
                    return;
                }
            }
        }
    }

    // LMB and RMB no longer trigger dash / reverse-dash (dash is Space / RB).
});

window.addEventListener('mouseup', () => {
    // Mouse button releases do not alter keyboard Space/Shift dash flags.
});
window.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
    sfx.init();
    if (e.code === 'Escape') {
        if (isPlacementMode) {
            isPlacementMode = false;
            if (typeof isDeleteMode !== 'undefined') isDeleteMode = false;
            return;
        }
        if (isSettingsOpen()) { closeSettingsMenu(); return; }
    }
    if (e.code === 'KeyP') triggerReinforcementCall();
    if (e.code === 'Space' && !isGameOver && !isPlacementMode && (!player || !player.isDead)) {
        if (!player || player.rmbDashBufferTimer <= 0) {
            isInputDashing = true;
            isInputRetracting = false;
        }
    }
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && (!player || !player.isDead)) {
        if (!player || player.lmbDashBufferTimer <= 0) {
            isInputRetracting = true;
            isInputDashing = false;
        }
    }
    if (e.code === 'KeyO') toggleSettingsMenu();
});
window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') isInputDashing = false;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') isInputRetracting = false;
});

