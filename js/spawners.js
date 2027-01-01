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

// spawnDodgeballBot lives canonically in js/dodgeball/dodgeball_spawns.js.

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

const ARENA_ARMAMENT_TYPES = ['sword', 'axe', 'mace', 'trident', 'ruby_wand', 'shield', 'armor_clump'];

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

function spawnObstacleAt(type, x, y, options = {}) {
    if (typeof SeaObstacle !== 'function' || typeof obstacles === 'undefined' || !Array.isArray(obstacles)) return null;
    const isExactScale = (type === 'test_pillar' || type === 'jagged_boulder');
    const opts = Object.assign({
        isManual: true,
        scale: isExactScale ? 1.0 : (0.85 + Math.random() * 0.3),
        angle: type === 'test_pillar' ? 0 : (Math.random() * Math.PI * 2)
    }, options);
    const obs = new SeaObstacle(type, x, y, opts);
    obstacles.push(obs);
    if (typeof rebuildObstacleSpatialIndex === 'function') {
        rebuildObstacleSpatialIndex();
    }
    return obs;
}

function _clearWhaleItemRefs(targetItem) {
    if (typeof entities === 'undefined' || !Array.isArray(entities)) return;
    for (let i = 0; i < entities.length; i++) {
        const w = entities[i];
        if (!w) continue;
        if (w.heldItem === targetItem) w.heldItem = null;
        if (w.leftFlipperItem === targetItem) w.leftFlipperItem = null;
        if (w.rightFlipperItem === targetItem) w.rightFlipperItem = null;
    }
}

function _removeDecorFromChunks(propArrName, prop) {
    if (typeof envDecorChunks === 'undefined' || !Array.isArray(envDecorChunks)) return;
    for (let i = 0; i < envDecorChunks.length; i++) {
        const ch = envDecorChunks[i];
        if (!ch || !Array.isArray(ch[propArrName])) continue;
        const idx = ch[propArrName].indexOf(prop);
        if (idx >= 0) ch[propArrName].splice(idx, 1);
    }
    const pm = (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.propManager) ? rendererPixi.propManager : null;
    if (pm && typeof pm.invalidateDecorChunkAt === 'function') {
        pm.invalidateDecorChunkAt(prop.x, prop.y);
    }
}

/**
 * Universal Delete Mode entity remover.
 * Removes the topmost entity under world coordinate (wx, wy) cleanly from
 * simulation arrays, physics/spatial indices, and Pixi rendering caches.
 */
function deleteEntityAt(wx, wy) {
    const pm = (typeof rendererPixi !== 'undefined' && rendererPixi && rendererPixi.propManager) ? rendererPixi.propManager : null;

    // 1. Grabbable items (weapons, shields, armor clumps, ruby wand, mini mines)
    if (typeof grabbableItems !== 'undefined' && Array.isArray(grabbableItems)) {
        for (let i = grabbableItems.length - 1; i >= 0; i--) {
            const it = grabbableItems[i];
            if (!it) continue;
            const hitR = Math.max(28, (it.radius || 16) * 1.65);
            const dx = it.x - wx, dy = it.y - wy;
            if (Math.abs(dx) <= hitR && Math.abs(dy) <= hitR && Math.hypot(dx, dy) <= hitR) {
                it.isDead = true;
                _clearWhaleItemRefs(it);
                if (typeof it.destroy === 'function') { try { it.destroy(); } catch (e) {} }
                if (it.flailChain && typeof it.flailChain.destroy === 'function') { try { it.flailChain.destroy(); } catch (e) {} }
                grabbableItems.splice(i, 1);
                return { deleted: true, kind: 'item', entity: it };
            }
        }
    }

    // 2. Dodgeballs
    if (typeof dodgeballs !== 'undefined' && Array.isArray(dodgeballs)) {
        for (let i = dodgeballs.length - 1; i >= 0; i--) {
            const b = dodgeballs[i];
            if (!b) continue;
            const hitR = Math.max(28, (b.radius || 18) * 1.5);
            const dx = b.x - wx, dy = b.y - wy;
            if (Math.abs(dx) <= hitR && Math.abs(dy) <= hitR && Math.hypot(dx, dy) <= hitR) {
                if (typeof entities !== 'undefined' && Array.isArray(entities)) {
                    for (let w = 0; w < entities.length; w++) {
                        if (entities[w] && entities[w].heldDodgeball === b) entities[w].heldDodgeball = null;
                    }
                }
                dodgeballs.splice(i, 1);
                return { deleted: true, kind: 'dodgeball', entity: b };
            }
        }
    }

    // 3. Naval Mines
    if (typeof navalMines !== 'undefined' && Array.isArray(navalMines)) {
        for (let i = navalMines.length - 1; i >= 0; i--) {
            const m = navalMines[i];
            if (!m) continue;
            const hitR = Math.max(38, (m.radius || 28) * 1.35);
            const dx = m.x - wx, dy = m.y - wy;
            if (Math.abs(dx) <= hitR && Math.abs(dy) <= hitR && Math.hypot(dx, dy) <= hitR) {
                m.isDead = true;
                navalMines.splice(i, 1);
                return { deleted: true, kind: 'mine', entity: m };
            }
        }
    }

    // 4. Mineral Deposits
    if (typeof mineralDeposits !== 'undefined' && Array.isArray(mineralDeposits)) {
        for (let i = mineralDeposits.length - 1; i >= 0; i--) {
            const d = mineralDeposits[i];
            if (!d) continue;
            const hitR = Math.max(38, (d.radius || 32) * 1.25);
            const dx = d.x - wx, dy = d.y - wy;
            if (Math.abs(dx) <= hitR && Math.abs(dy) <= hitR && Math.hypot(dx, dy) <= hitR) {
                d.isDead = true;
                mineralDeposits.splice(i, 1);
                return { deleted: true, kind: 'mineral', entity: d };
            }
        }
    }

    // 5. Whales (non-player — preserves player camera & controls)
    if (typeof entities !== 'undefined' && Array.isArray(entities)) {
        for (let i = entities.length - 1; i >= 0; i--) {
            const ent = entities[i];
            if (!ent || ent.isPlayer) continue;
            let hit = false;
            if (ent.nodes && ent.nodes.length > 0) {
                for (let n = 0; n < ent.nodes.length; n++) {
                    const nd = ent.nodes[n];
                    const nr = (nd.radius || 18) + 12;
                    if (Math.abs(nd.x - wx) <= nr && Math.abs(nd.y - wy) <= nr && Math.hypot(nd.x - wx, nd.y - wy) <= nr) {
                        hit = true;
                        break;
                    }
                }
            } else {
                const hr = (ent.baseWidth || 28) * 1.4;
                hit = Math.hypot(ent.x - wx, ent.y - wy) <= hr;
            }
            if (hit) {
                ent.isDead = true;
                if (ent.heldItem) {
                    if (typeof ent.heldItem.drop === 'function') ent.heldItem.drop();
                    else { ent.heldItem.state = 'idle_world'; ent.heldItem.holder = null; }
                    ent.heldItem = null;
                }
                if (ent.leftFlipperItem) { ent.leftFlipperItem.holder = null; ent.leftFlipperItem.state = 'idle_world'; ent.leftFlipperItem = null; }
                if (ent.rightFlipperItem) { ent.rightFlipperItem.holder = null; ent.rightFlipperItem.state = 'idle_world'; ent.rightFlipperItem = null; }
                if (ent.heldDodgeball) { ent.heldDodgeball.holder = null; ent.heldDodgeball = null; }
                entities.splice(i, 1);
                return { deleted: true, kind: 'whale', entity: ent };
            }
        }
    }

    // 6. Fauna: Squids
    if (typeof envSquids !== 'undefined' && Array.isArray(envSquids)) {
        for (let i = envSquids.length - 1; i >= 0; i--) {
            const sq = envSquids[i];
            if (!sq) continue;
            const hitR = Math.max(32, (sq.radius || sq.mantleRadius || 24) * 1.6);
            if (Math.hypot((sq.x || 0) - wx, (sq.y || 0) - wy) <= hitR) {
                sq.isDead = true;
                envSquids.splice(i, 1);
                return { deleted: true, kind: 'squid', entity: sq };
            }
        }
    }

    // 7. Fauna: Ambient Fish
    if (typeof envFish !== 'undefined' && Array.isArray(envFish)) {
        for (let i = envFish.length - 1; i >= 0; i--) {
            const f = envFish[i];
            if (!f) continue;
            const hitR = Math.max(24, (f.size || f.radius || 12) * 2.2);
            if (Math.hypot(f.x - wx, f.y - wy) <= hitR) {
                envFish.splice(i, 1);
                return { deleted: true, kind: 'fish', entity: f };
            }
        }
    }

    // 8. Fauna: Ambient Crabs
    if (typeof envCrabs !== 'undefined' && Array.isArray(envCrabs)) {
        for (let i = envCrabs.length - 1; i >= 0; i--) {
            const c = envCrabs[i];
            if (!c) continue;
            const hitR = Math.max(28, (c.size || c.radius || 16) * 1.9);
            if (Math.hypot(c.x - wx, c.y - wy) <= hitR) {
                envCrabs.splice(i, 1);
                return { deleted: true, kind: 'crab', entity: c };
            }
        }
    }

    // 9. Obstacles (including extruded test pillar — hit either z = 0 base or leaning roof area)
    if (typeof obstacles !== 'undefined' && Array.isArray(obstacles)) {
        const re = (pm && pm.radialExtrusion) ? pm.radialExtrusion : null;
        for (let i = obstacles.length - 1; i >= 0; i--) {
            const obs = obstacles[i];
            if (!obs) continue;
            let hit = (typeof obs.resolveCircleCollision === 'function')
                ? Boolean(obs.resolveCircleCollision(wx, wy, 14))
                : (Math.hypot(obs.x - wx, obs.y - wy) <= (obs.radius || 50) + 14);
            if (!hit && re && re.isExtrudedObstacle(obs)) {
                const entry = re.entries ? re.entries.get(obs) : null;
                if (entry && entry.bodyContainer && entry.bodyContainer.visible && typeof camera !== 'undefined' && camera && typeof width === 'number' && typeof height === 'number') {
                    const camCX = camera.x + width * 0.5;
                    const camCY = camera.y + height * 0.5;
                    const hCam = (typeof extrusionCamHeight !== 'undefined') ? extrusionCamHeight : 520;
                    const maxS = (typeof extrusionMaxScale !== 'undefined') ? extrusionMaxScale : 1.22;
                    const d = Math.hypot(obs.x - camCX, obs.y - camCY);
                    const sc = (typeof re.constructor.computeClampedScale === 'function')
                        ? re.constructor.computeClampedScale(obs.extrusionHeight, hCam, maxS, d, obs.extrusionHeight * 1.9)
                        : 1.0;
                    const topX = camCX + (obs.x - camCX) * sc;
                    const topY = camCY + (obs.y - camCY) * sc;
                    const topR = Math.max(obs.width || 60, obs.height || 60) * 0.65 * sc;
                    if (Math.hypot(topX - wx, topY - wy) <= topR) hit = true;
                }
            }
            if (hit) {
                obstacles.splice(i, 1);
                if (obs.cachedTexture && typeof obs.cachedTexture.destroy === 'function') {
                    obs.cachedTexture.destroy(true);
                    obs.cachedTexture = null;
                }
                if (typeof rebuildObstacleSpatialIndex === 'function') {
                    rebuildObstacleSpatialIndex();
                }
                return { deleted: true, kind: 'obstacle', entity: obs };
            }
        }
    }

    // 10. Foliage: Kelp
    if (typeof envKelp !== 'undefined' && Array.isArray(envKelp)) {
        for (let i = envKelp.length - 1; i >= 0; i--) {
            const kelp = envKelp[i];
            if (!kelp || !kelp.nodes) continue;
            let hit = false;
            for (let n = 0; n < kelp.nodes.length; n++) {
                const nd = kelp.nodes[n];
                if (Math.hypot(nd.x - wx, nd.y - wy) <= 30) { hit = true; break; }
            }
            if (hit) {
                envKelp.splice(i, 1);
                if (pm && typeof pm.removeKelpSprite === 'function') pm.removeKelpSprite(kelp);
                return { deleted: true, kind: 'kelp', entity: kelp };
            }
        }
    }

    // 11. Foliage: Sea Grass
    if (typeof envGrass !== 'undefined' && Array.isArray(envGrass)) {
        for (let i = envGrass.length - 1; i >= 0; i--) {
            const grass = envGrass[i];
            if (!grass) continue;
            if (Math.hypot(grass.x - wx, grass.y - wy) <= 34) {
                envGrass.splice(i, 1);
                if (pm && typeof pm.removeGrassSprite === 'function') pm.removeGrassSprite(grass);
                return { deleted: true, kind: 'grass', entity: grass };
            }
        }
    }

    // 12. Decor Props: Starfish & Pebbles
    if (typeof envStarfish !== 'undefined' && Array.isArray(envStarfish)) {
        for (let i = envStarfish.length - 1; i >= 0; i--) {
            const st = envStarfish[i];
            if (!st) continue;
            if (Math.hypot(st.x - wx, st.y - wy) <= Math.max(24, (st.radius || 14) * 1.6)) {
                envStarfish.splice(i, 1);
                _removeDecorFromChunks('stars', st);
                return { deleted: true, kind: 'starfish', entity: st };
            }
        }
    }
    if (typeof envPebbles !== 'undefined' && Array.isArray(envPebbles)) {
        for (let i = envPebbles.length - 1; i >= 0; i--) {
            const pb = envPebbles[i];
            if (!pb) continue;
            if (Math.hypot(pb.x - wx, pb.y - wy) <= Math.max(22, (pb.radius || 12) * 1.6)) {
                envPebbles.splice(i, 1);
                _removeDecorFromChunks('pebbles', pb);
                return { deleted: true, kind: 'pebble', entity: pb };
            }
        }
    }

    return { deleted: false };
}

if (typeof window !== 'undefined') {
    window.ARENA_ARMAMENT_TYPES = ARENA_ARMAMENT_TYPES;
    window.spawnArenaArmaments = spawnArenaArmaments;
    window.spawnObstacleAt = spawnObstacleAt;
    window.deleteEntityAt = deleteEntityAt;
}
if (typeof globalThis !== 'undefined') {
    globalThis.ARENA_ARMAMENT_TYPES = ARENA_ARMAMENT_TYPES;
    globalThis.spawnArenaArmaments = spawnArenaArmaments;
    globalThis.spawnObstacleAt = spawnObstacleAt;
    globalThis.deleteEntityAt = deleteEntityAt;
}

