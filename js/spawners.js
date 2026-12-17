/**
 * js/spawners.js
 * Whale, Dodgeball bot, Mothership, and Zombie entity spawners.
 */

function spawnMothershipWithEscorts(x, y, isManual = false) {
    const ms = new Narwhal(false, x, y, "MOTHERSHIP", 'DRIFTER', false, 3);
    ms.setupMothership();
    ms.invulnTimer = advSpawnInvuln;
    ms.isManual = isManual;
    entities.push(ms);

    const initEscorts = Math.min(advMothershipInitEscorts, advMothershipActiveCap);
    for (let i = 0; i < initEscorts; i++) {
        const angle = (i * (Math.PI * 2 / Math.max(1, initEscorts)));
        const rX = ms.x + Math.cos(angle) * 190;
        const rY = ms.y + Math.sin(angle) * 190;
        const drone = new Narwhal(false, rX, rY, "ROBOWHALE", 'ROBO', true, 3);
        drone.aiRole = 'ROBO_DEFEND';
        drone.targetMothership = ms;
        drone.parentMothership = ms;
        drone.invulnTimer = advSpawnInvuln;
        drone.isManual = isManual;
        entities.push(drone);
        ms.totalRobosSpawned++;
    }
    return ms;
}

function spawnBotAt(x, y, team = 0, isManual = false, forcedLevel = null) {
    let name = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
    let isRobo = false;
    let archetypeKey = 'DEFAULT';

    if (team === 1) {
        name = FRIENDLY_NAMES[Math.floor(Math.random() * FRIENDLY_NAMES.length)];
    } else if (team === 2) {
        name = ENEMY_NAMES[Math.floor(Math.random() * ENEMY_NAMES.length)];
    } else if (team === 3) {
        if (currentMode !== 'HARVEST' && !isManual) {
            team = 0;
            name = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
            archetypeKey = 'DEFAULT';
            isRobo = false;
        } else {
            name = 'ROBOWHALE';
            isRobo = true;
            archetypeKey = 'ROBO';
        }
    } else if (team === 4) {
        name = 'UNDEAD ZOMBIE';
        archetypeKey = 'ZOMBIE';
    }

    const bot = new Narwhal(false, x, y, name, archetypeKey, isRobo, team);
    bot.isManual = isManual;
    bot.invulnTimer = advSpawnInvuln;
    if (team === 4) {
        bot.makeZombie(false);
    }

    if (!isRobo) {
        if (typeof forcedLevel === 'number' && Number.isFinite(forcedLevel)) {
            bot.level = Math.min(20, Math.max(1, Math.round(forcedLevel)));
            bot.updateStats(false);
        } else if (!isManual && (currentMode === 'FFA' || currentMode === 'TDM')) {
            bot.level = 1 + Math.floor(Math.random() * 20); // Naturally spawned narwhals randomly level 1 to 20
            bot.updateStats(false);
        } else {
            const bonusLvs = Math.floor(Math.random() * 6);
            for (let i = 0; i < bonusLvs; i++) {
                if (bot.level < 20) {
                    bot.level++;
                    bot.updateStats(false);
                }
            }
        }
    } else if (typeof forcedLevel === 'number' && Number.isFinite(forcedLevel)) {
        bot.setLevel(forcedLevel, true);
    }



    bot.buildInitialSpine();

    if (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL' && !isRobo && team !== 4) {
        if (!bot.jerseyTeam) bot.jerseyTeam = team || 1;
        if (!bot.jerseyNumber) {
            const used = new Set();
            if (typeof entities !== 'undefined') {
                for (let i = 0; i < entities.length; i++) {
                    const e = entities[i];
                    if (e && !e.isDead && (e.jerseyTeam === bot.jerseyTeam || e.team === bot.jerseyTeam) && e.jerseyNumber) {
                        used.add(e.jerseyNumber);
                    }
                }
            }
            for (let num = 1; num <= 6; num++) {
                if (!used.has(num)) {
                    bot.jerseyNumber = num;
                    break;
                }
            }
            if (!bot.jerseyNumber) bot.jerseyNumber = 1 + Math.floor(Math.random() * 6);
        }
    }

    entities.push(bot);
    return bot;
}

function spawnDodgeballBot(x, y, team = 1) {
    const isTeam1 = (team === 1);
    const names = isTeam1 ? FRIENDLY_NAMES : ENEMY_NAMES;
    const name = names[Math.floor(Math.random() * names.length)];
    const colors = isTeam1 ? FRIENDLY_BLUES : ENEMY_REDS;
    const color = colors[Math.floor(Math.random() * colors.length)];

    const bot = new Narwhal(false, x, y, name, 'DEFAULT', false, team);
    bot.color = color;
    bot.isDodgeballAI = true;
    bot.aiRole = 'DODGEBALL';
    bot.jerseyTeam = team;
    bot.isManual = true;
    bot.invulnTimer = advSpawnInvuln;

    // Assign lowest unused jersey number 1..6 for this team
    const used = new Set();
    if (typeof entities !== 'undefined') {
        for (let i = 0; i < entities.length; i++) {
            const e = entities[i];
            if (e && !e.isDead && (e.jerseyTeam === team || e.team === team) && e.jerseyNumber) {
                used.add(e.jerseyNumber);
            }
        }
    }
    const startNum = isTeam1 ? 2 : 1;
    for (let num = startNum; num <= 6; num++) {
        if (!used.has(num)) {
            bot.jerseyNumber = num;
            break;
        }
    }
    if (!bot.jerseyNumber) bot.jerseyNumber = 1 + Math.floor(Math.random() * 6);

    const leftTeam = (typeof dodgeballLeftTeam !== 'undefined') ? dodgeballLeftTeam : 1;
    bot.angle = (team === leftTeam) ? 0 : Math.PI;

    bot.buildInitialSpine();
    entities.push(bot);
    return bot;
}
if (typeof window !== 'undefined') window.spawnDodgeballBot = spawnDodgeballBot;

function spawnBot(team = 0) {
    let x, y;
    if (player && !player.isDead) {
        const viewExtent = Math.hypot(width / 2, height / 2);
        const innerRadius = 0.75 * viewExtent;
        const outerRadius = 1.05 * viewExtent;
        const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        let attempts = 0;
        let valid = false;

        while (attempts < 25 && !valid) {
            attempts++;
            const ang = Math.random() * Math.PI * 2;
            const rad = innerRadius + Math.random() * (outerRadius - innerRadius);
            x = player.x + Math.cos(ang) * rad;
            y = player.y + Math.sin(ang) * rad;
            if (x >= 180 && x <= arenaW - 180 && y >= 180 && y <= arenaH - 180) valid = true;
        }
        if (!valid) {
            x = 180 + Math.random() * (arenaW - 360);
            y = 180 + Math.random() * (arenaH - 360);
        }
    } else {
        const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        x = 180 + Math.random() * (arenaW - 360);
        y = 180 + Math.random() * (arenaH - 360);
    }
    spawnBotAt(x, y, team, false);
}

function spawnZombieAt(x, y, isManual = false, level = 1) {
    const zombie = new Narwhal(false, x, y, "UNDEAD ZOMBIE", 'ZOMBIE', false, 4);
    zombie.isManual = isManual;
    zombie.level = level;
    zombie.invulnTimer = advSpawnInvuln;
    zombie.makeZombie(false);
    zombie.updateStats(false);
    zombie.buildInitialSpine();
    entities.push(zombie);
    spawnSporeBurst(x, y, 20);
    return zombie;
}

function spawnZombieAtRandomSafe(level = 1) {
    let x, y;
    if (player && !player.isDead) {
        const viewExtent = Math.hypot(width / 2, height / 2);
        const innerRadius = 0.85 * viewExtent;
        const outerRadius = 1.25 * viewExtent;
        const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        let attempts = 0;
        let valid = false;
        while (attempts < 25 && !valid) {
            attempts++;
            const ang = Math.random() * Math.PI * 2;
            const rad = innerRadius + Math.random() * (outerRadius - innerRadius);
            x = player.x + Math.cos(ang) * rad;
            y = player.y + Math.sin(ang) * rad;
            if (x >= 180 && x <= arenaW - 180 && y >= 180 && y <= arenaH - 180) valid = true;
        }
        if (!valid) {
            x = 180 + Math.random() * (arenaW - 360);
            y = 180 + Math.random() * (arenaH - 360);
        }
    } else {
        const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 3400));
        x = 180 + Math.random() * (arenaW - 360);
        y = 180 + Math.random() * (arenaH - 360);
    }
    return spawnZombieAt(x, y, false, level);
}

