// Player Respawn, Model Switching & Mode Win/Loss Triggers
function respawnPlayerInPlace() {
    let rx = ARENA_SIZE / 2;
    let ry = ARENA_SIZE / 2;
    if (typeof isCircularArenaMode === 'function' && isCircularArenaMode()) {
        const outerR = Math.min(typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : ARENA_SIZE, typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : ARENA_SIZE) * 0.5;
        const ang = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * Math.max(40, outerR - 220);
        rx = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : ARENA_SIZE) * 0.5 + Math.cos(ang) * r;
        ry = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : ARENA_SIZE) * 0.5 + Math.sin(ang) * r;
    } else {
        let attempts = 0;
        while (attempts < 30) {
            attempts++;
            const tx = 260 + Math.random() * (ARENA_SIZE - 520);
            const ty = 260 + Math.random() * (ARENA_SIZE - 520);
            let safe = true;
            const candObs = (typeof getNearbyObstacles === 'function') ? getNearbyObstacles(tx, ty, 150) : obstacles;
            for (let obs of candObs) {
                if (obs.resolveCircleCollision(tx, ty, 85)) {
                    safe = false;
                    break;
                }
            }
            if (safe) { rx = tx; ry = ty; break; }
        }
    }

    // Retain 60% of all XP gained (lose 40% on death) instead of restarting at level 1
    const oldPlayer = player;
    const wasHarpoonWhale = Boolean((oldPlayer && oldPlayer.isHarpoonWhale) || (typeof playerModelType !== 'undefined' && playerModelType === 'HARPOON'));
    if (oldPlayer && oldPlayer.harpoon && typeof projectileManager !== 'undefined' && projectileManager) {
        projectileManager.unregister(oldPlayer.harpoon);
    }
    let retainedXp = 0;
    if (oldPlayer) {
        if (typeof oldPlayer.retainedDeathXp === 'number') {
            retainedXp = oldPlayer.retainedDeathXp;
        } else if (typeof oldPlayer.getTotalXpGained === 'function') {
            retainedXp = Math.round(oldPlayer.getTotalXpGained() * 0.60);
        } else {
            retainedXp = Math.round(Narwhal.getTotalXpForState(oldPlayer.level, oldPlayer.xp) * 0.60);
        }
    }
    const respawnState = Narwhal.getLevelAndXpFromTotal(retainedXp);

    const oldReinforcements = oldPlayer ? oldPlayer.reinforcements : 2;
    const oldKillsTowards = oldPlayer ? oldPlayer.killsTowardsReinforce : 0;
    const oldIdx = entities.indexOf(oldPlayer);
    if (oldIdx !== -1) entities.splice(oldIdx, 1);

    const wantsSquid = (typeof currentMode === 'undefined' || (currentMode !== 'INFECTION' && currentMode !== 'DODGEBALL')) &&
        ((oldPlayer && oldPlayer.isSquid) || (typeof playerModelType !== 'undefined' && playerModelType === 'SQUID')) &&
        (typeof Squid === 'function');

    if (wantsSquid) {
        const sqTeam = (typeof currentMode !== 'undefined' && currentMode === 'TDM') ? 1 : 0;
        player = new Squid(rx, ry, {
            isPlayer: true,
            isManual: true,
            name: 'You',
            team: sqTeam,
            level: respawnState.level,
            xp: respawnState.xp,
            angle: 0,
            reinforcements: oldReinforcements,
            killsTowardsReinforce: oldKillsTowards,
            invulnTimer: advSpawnInvuln
        });
        player.maxReinforcements = advMaxReinforce;
    } else {
        player = new Narwhal(true, rx, ry, "You", 'DEFAULT', false, 1);
        player.reinforcements = oldReinforcements;
        player.killsTowardsReinforce = oldKillsTowards;
        player.maxReinforcements = advMaxReinforce;

        if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') {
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

        if (currentMode === 'INFECTION') {
            player.makeZombie(false);
            player.team = 4;
            if (typeof zombiePhase !== 'undefined') {
                if (zombiePhase === 3) player.level = zombieLateLevel;
                else if (zombiePhase === 2) player.level = zombieMidLevel;
                else player.level = 1;
            }
            player.updateStats(false);
            player.buildInitialSpine();
        } else if (currentMode === 'DODGEBALL') {
            player.level = 5;
            player.updateStats(false);
            player.buildInitialSpine();
        } else {
            player.setLevel(respawnState.level, true);
            player.xp = respawnState.xp;
            if (wasHarpoonWhale) {
                player.makeHarpoonRobo();
            } else if (typeof playerModelType !== 'undefined') {
                if (playerModelType === 'ROBO') {
                    player.makeRobo();
                } else if (playerModelType === 'ZOMBIE') {
                    player.makeZombie(false);
                    player.team = 4;
                }
            }
        }
    }

    entities.unshift(player);

    playerHeadRagdoll = null;
    playerDeathTimer = 0;
    if (typeof levelDisplay !== 'undefined' && levelDisplay) {
        levelDisplay.innerText = player.level === 20 ? '20 (MAX)' : player.level.toString();
    }
    updateReinforcementHUD();
    if (typeof updateXpBarHUD === 'function') {
        updateXpBarHUD();
    }

    player.justRespawned = true;
    player.vx = 0;
    player.vy = 0;

    // Instantly center camera on the newly respawned player with zero transition lag or lerp
    camera.x = player.x - width / 2;
    camera.y = player.y - height / 2;
    if (typeof rendererPixi !== 'undefined' && rendererPixi) {
        if (rendererPixi.viewportManager) {
            rendererPixi.viewportManager.shakeOffset = { x: 0, y: 0 };
            rendererPixi.viewportManager.currentZoom = 1.0;
            rendererPixi.viewportManager.targetZoom = 1.0;
        }
        if (rendererPixi.worldContainer) {
            rendererPixi.worldContainer.position.set(-camera.x, -camera.y);
            rendererPixi.worldContainer.scale.set(1.0);
        }
    }
}

function applyPlayerModel(modelType) {
    playerModelType = modelType;
    if (!player || player.isDead) return;

    if (modelType === 'SQUID') {
        if (typeof Squid !== 'function') return;
        if (player.isSquid) {
            player.isPlayer = true;
            player.locomotionEnabled = true;
            player.team = (typeof currentMode !== 'undefined' && currentMode === 'TDM') ? 1 : 0;
            return;
        }
        if (player.harpoon && typeof projectileManager !== 'undefined' && projectileManager) {
            projectileManager.unregister(player.harpoon);
        }
        const sqTeam = (typeof currentMode !== 'undefined' && currentMode === 'TDM') ? 1 : 0;
        const sq = new Squid(player.x, player.y, {
            isPlayer: true,
            isManual: true,
            name: 'You',
            team: sqTeam,
            level: player.level || 1,
            xp: player.xp || 0,
            angle: player.angle || 0,
            vx: player.vx || 0,
            vy: player.vy || 0,
            kills: player.kills || 0,
            reinforcements: player.reinforcements,
            killsTowardsReinforce: player.killsTowardsReinforce,
            invulnTimer: player.invulnTimer || 0
        });
        sq.totalXpConsumed = player.totalXpConsumed || 0;
        sq.maxReinforcements = player.maxReinforcements || advMaxReinforce;
        const idx = entities.indexOf(player);
        if (idx !== -1) entities[idx] = sq;
        else entities.unshift(sq);
        player = sq;
        return;
    }

    if (player.isSquid) {
        const oldSq = player;
        const whale = new Narwhal(true, oldSq.x, oldSq.y, "You", 'DEFAULT', false, 1);
        whale.angle = oldSq.angle || 0;
        whale.targetAngle = whale.angle;
        whale.vx = oldSq.vx || 0;
        whale.vy = oldSq.vy || 0;
        whale.kills = oldSq.kills || 0;
        whale.reinforcements = oldSq.reinforcements !== undefined ? oldSq.reinforcements : 2;
        whale.killsTowardsReinforce = oldSq.killsTowardsReinforce || 0;
        whale.maxReinforcements = oldSq.maxReinforcements || advMaxReinforce;
        whale.invulnTimer = oldSq.invulnTimer || 0;
        whale.setLevel(oldSq.level || 1, true);
        whale.xp = oldSq.xp || 0;
        whale.totalXpConsumed = oldSq.totalXpConsumed || 0;
        const idx = entities.indexOf(oldSq);
        if (idx !== -1) entities[idx] = whale;
        else entities.unshift(whale);
        player = whale;
    }

    if (modelType === 'HARPOON') {
        player.makeHarpoonRobo();
    } else if (modelType === 'ROBO') {
        player.isHarpoonWhale = false;
        player.makeRobo();
    } else if (modelType === 'ZOMBIE') {
        player.isHarpoonWhale = false;
        player.isRobo = false;
        player.makeZombie(false);
        player.team = 4;
    } else { // ORGANIC
        player.isHarpoonWhale = false;
        player.isRobo = false;
        player.isZombie = false;
        player.team = (currentMode === 'TDM' ? 1 : (currentMode === 'INFECTION' ? 1 : 0));
        if (currentMode === 'TDM') {
            player.color = '#3b82f6';
        } else if (!player.color || player.color === '#3b82f6' || player.color === '#1e88e5') {
            player.color = NARWHAL_COLORS[Math.floor(Math.random() * NARWHAL_COLORS.length)];
        }
        player.visceraNodes = [];
    }
}

function triggerVictory() {
    isGameOver = true;
    isMissionActive = false;
    const timeLeft = Math.max(0, Math.ceil(missionClock));
    victoryStats.innerText = `All 3 Mothership cores shattered with ${timeLeft}s remaining!`;
    victoryScreen.classList.remove('hidden');
    victoryScreen.style.opacity = '1';
    victoryModal.classList.replace('scale-90', 'scale-100');
}

function triggerDefeatTimeout() {
    isGameOver = true;
    isMissionActive = false;
    gameOverTitle.innerText = "Time Expired!";
    finalStats.innerText = `The Swarm overran the sector! Motherships survived.`;
    gameOverScreen.classList.remove('hidden');
    gameOverScreen.style.opacity = '1';
    gameOverModal.classList.replace('scale-90', 'scale-100');
}

function triggerHarvestDefeat() {
    isGameOver = true;
    isMissionActive = false;
    if (gameOverTitle) gameOverTitle.innerText = "Harvest Defeat!";
    if (finalStats) finalStats.innerText = `3 of 5 mineral deposits were destroyed! The robots plundered the sector.`;
    if (gameOverScreen) {
        gameOverScreen.classList.remove('hidden');
        gameOverScreen.style.opacity = '1';
    }
    if (gameOverModal) gameOverModal.classList.replace('scale-90', 'scale-100');
}

function triggerInfectionSurvivorWin() {
    isGameOver = true;
    isMissionActive = false;
    const vTitle = document.getElementById('victoryTitle');
    if (player && player.isZombie) {
        if (gameOverTitle) gameOverTitle.innerText = "Outbreak Contained!";
        finalStats.innerText = `The survivors outlasted the clock! The horde failed to convert the sector.`;
        gameOverScreen.classList.remove('hidden');
        gameOverScreen.style.opacity = '1';
        gameOverModal.classList.replace('scale-90', 'scale-100');
    } else {
        if (vTitle) vTitle.innerText = "SURVIVORS WIN!";
        victoryStats.innerText = `You outlasted the 2-minute outbreak! Sector secured.`;
        victoryScreen.classList.remove('hidden');
        victoryScreen.style.opacity = '1';
        victoryModal.classList.replace('scale-90', 'scale-100');
    }
}

function triggerInfectionZombiesWin() {
    isGameOver = true;
    isMissionActive = false;
    const vTitle = document.getElementById('victoryTitle');
    if (player && player.isZombie) {
        if (vTitle) vTitle.innerText = "OUTBREAK COMPLETE!";
        victoryStats.innerText = `100% biological conversion achieved! The undead horde reigns supreme.`;
        victoryScreen.classList.remove('hidden');
        victoryScreen.style.opacity = '1';
        victoryModal.classList.replace('scale-90', 'scale-100');
    } else {
        if (gameOverTitle) gameOverTitle.innerText = "Sector Infected!";
        finalStats.innerText = `100% biological conversion achieved! The horde consumed all survivors.`;
        gameOverScreen.classList.remove('hidden');
        gameOverScreen.style.opacity = '1';
        gameOverModal.classList.replace('scale-90', 'scale-100');
    }
}

