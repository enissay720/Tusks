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

function applyWhaleLoadout(bot, loadoutOpts = null) {
    if (!bot || !loadoutOpts || bot.isMothership) return bot;
    if (loadoutOpts.hasTusk === false) {
        bot.hasTusk = false;
        bot.tuskLength = 0;
        bot._tuskCacheValid = false;
    } else if (loadoutOpts.hasTusk === true && bot.hasTusk === false) {
        bot.hasTusk = true;
        if (typeof bot.updateStats === 'function') bot.updateStats(false);
        bot._tuskCacheValid = false;
    }
    if (loadoutOpts.armored === true) {
        const defaultMaxHp = (typeof Narwhal !== 'undefined' && Number.isFinite(Narwhal.ARMOR_MAX_HP)) ? Narwhal.ARMOR_MAX_HP : 100;
        if (typeof ensureEntityArmorSlots === 'function') {
            ensureEntityArmorSlots(bot);
            if (Array.isArray(bot.segmentArmor)) {
                for (let i = 0; i < bot.segmentArmor.length; i++) {
                    const slot = bot.segmentArmor[i];
                    if (!slot) continue;
                    const maxHp = (slot.maxHp > 0) ? slot.maxHp : defaultMaxHp;
                    slot.maxHp = maxHp;
                    slot.hp = maxHp;
                    slot.wearRatio = 0;
                    slot.damageFlash = 0;
                }
            }
            if (bot.flipperArmor) {
                if (bot.flipperArmor.left) {
                    const lMax = (bot.flipperArmor.left.maxHp > 0) ? bot.flipperArmor.left.maxHp : defaultMaxHp;
                    bot.flipperArmor.left.maxHp = lMax;
                    bot.flipperArmor.left.hp = lMax;
                    bot.flipperArmor.left.wearRatio = 0;
                    bot.flipperArmor.left.damageFlash = 0;
                }
                if (bot.flipperArmor.right) {
                    const rMax = (bot.flipperArmor.right.maxHp > 0) ? bot.flipperArmor.right.maxHp : defaultMaxHp;
                    bot.flipperArmor.right.maxHp = rMax;
                    bot.flipperArmor.right.hp = rMax;
                    bot.flipperArmor.right.wearRatio = 0;
                    bot.flipperArmor.right.damageFlash = 0;
                }
            }
            if (typeof syncEntityArmorSummary === 'function') syncEntityArmorSummary(bot);
        } else if (typeof bot.equipArmorClump === 'function') {
            bot.equipArmorClump(defaultMaxHp);
        }
    }
    if (typeof spawnGrabbableItem === 'function') {
        const equipSide = (side, typeId) => {
            if (!typeId || typeId === 'none') return;
            const item = spawnGrabbableItem(typeId, bot.x, bot.y);
            if (item && typeof item.grab === 'function') {
                item.grab(bot, side);
            }
        };
        equipSide('left', loadoutOpts.leftFlipperItem);
        equipSide('right', loadoutOpts.rightFlipperItem);
    }
    return bot;
}
if (typeof window !== 'undefined') window.applyWhaleLoadout = applyWhaleLoadout;

function spawnBotAt(x, y, team = 0, isManual = false, forcedLevel = null, loadoutOpts = null) {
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

    if (loadoutOpts) {
        applyWhaleLoadout(bot, loadoutOpts);
    }

    entities.push(bot);
    return bot;
}

function spawnDodgeballBot(x, y, team = 1, loadoutOpts = null) {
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
    if (loadoutOpts) {
        applyWhaleLoadout(bot, loadoutOpts);
    }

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

const ARENA_ARMAMENT_TYPES = ['sword', 'axe', 'mace', 'trident', 'javelin', 'shield', 'armor_clump'];

function spawnArenaArmaments(totalCount = 16) {
    if (typeof currentMode !== 'undefined' && currentMode !== 'ARENA') return 0;
    if (typeof spawnGrabbableItem !== 'function') return 0;

    const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 2400));
    const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : (typeof ARENA_SIZE !== 'undefined' ? ARENA_SIZE : 2400));
    const cx = arenaW * 0.5;
    const cy = arenaH * 0.5;
    const outerR = Math.min(arenaW, arenaH) * 0.5;
    const minCenterDist = 180;
    const maxSpawnR = Math.max(minCenterDist + 80, outerR - 180);
    const minSpacingSq = 115 * 115;

    const count = Math.max(ARENA_ARMAMENT_TYPES.length, Math.floor(totalCount));
    const spawnedPositions = [];
    let spawned = 0;

    for (let i = 0; i < count; i++) {
        // Guarantee at least one of every armament type before random extras
        const typeId = (i < ARENA_ARMAMENT_TYPES.length)
            ? ARENA_ARMAMENT_TYPES[i]
            : ARENA_ARMAMENT_TYPES[Math.floor(Math.random() * ARENA_ARMAMENT_TYPES.length)];

        let sx = cx;
        let sy = cy;
        let placed = false;
        for (let attempt = 0; attempt < 28; attempt++) {
            const ang = Math.random() * Math.PI * 2;
            // Uniform area sampling within the annulus [minCenterDist, maxSpawnR]
            const rMinSq = minCenterDist * minCenterDist;
            const rMaxSq = maxSpawnR * maxSpawnR;
            const r = Math.sqrt(rMinSq + Math.random() * (rMaxSq - rMinSq));
            const tx = cx + Math.cos(ang) * r;
            const ty = cy + Math.sin(ang) * r;

            let clear = true;
            for (let j = 0; j < spawnedPositions.length; j++) {
                const dx = tx - spawnedPositions[j].x;
                const dy = ty - spawnedPositions[j].y;
                if (dx * dx + dy * dy < minSpacingSq) {
                    clear = false;
                    break;
                }
            }
            if (clear) {
                sx = tx;
                sy = ty;
                placed = true;
                break;
            }
        }
        if (!placed) {
            const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
            const r = minCenterDist + Math.random() * (maxSpawnR - minCenterDist);
            sx = cx + Math.cos(ang) * r;
            sy = cy + Math.sin(ang) * r;
        }

        const item = spawnGrabbableItem(typeId, sx, sy);
        if (item) {
            item.angle = Math.random() * Math.PI * 2;
            spawnedPositions.push({ x: sx, y: sy });
            spawned++;
        }
    }
    return spawned;
}
if (typeof window !== 'undefined') {
    window.ARENA_ARMAMENT_TYPES = ARENA_ARMAMENT_TYPES;
    window.spawnArenaArmaments = spawnArenaArmaments;
}
if (typeof globalThis !== 'undefined') {
    globalThis.ARENA_ARMAMENT_TYPES = ARENA_ARMAMENT_TYPES;
    globalThis.spawnArenaArmaments = spawnArenaArmaments;
}

