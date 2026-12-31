// Dodgeball Eliminations, Reinstatements, HUD & Ball-vs-Ball Collisions
function recordDodgeballElimination(victim) {
    if (!victim) return;
    const isDodgeball = (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') || (typeof isDodgeballMode === 'function' && isDodgeballMode());
    if (!isDodgeball) return;

    const team = victim.jerseyTeam || victim.team || 1;
    const list = (team === 1) ? dodgeballEliminatedTeam1 : dodgeballEliminatedTeam2;
    if (!list) return;

    // Prevent duplicate consecutive entries
    if (list.length === 0 || list[list.length - 1] !== victim) {
        list.push(victim);
    }
}

/**
 * Retrieve the most recently eliminated teammate for the given team (LIFO)
 */
function getNextEliminatedTeammate(team) {
    const list = (team === 1) ? dodgeballEliminatedTeam1 : dodgeballEliminatedTeam2;
    if (!list) return null;
    while (list.length > 0) {
        const candidate = list.pop();
        if (candidate && candidate.isDead) {
            return candidate;
        }
    }
    return null;
}

/**
 * DODGEBALL: Catching a possessed ball reinstates your last eliminated teammate.
 * Pops the most recently eliminated teammate from the catcher's team eliminated stack,
 * restores their health, gives them invulnerability, places them at a safe back court position,
 * and adds them back to active entities.
 *
 * @param {Narwhal|number} catcher - The catching whale or team number (1 or 2)
 * @returns {Narwhal|null} The reinstated teammate, or null if all teammates are already alive
 */
function reinstateLastEliminatedTeammate(catcher) {
    if (!catcher) return null;
    if (typeof dodgeballRoundOverTimer === 'number' && dodgeballRoundOverTimer > 0) return null;

    const team = (typeof catcher === 'number') ? catcher : (catcher.jerseyTeam || catcher.team || 1);
    const list = (team === 1) ? dodgeballEliminatedTeam1 : dodgeballEliminatedTeam2;
    if (!list) return null;

    const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : 2090);
    const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : 1188);
    const leftTeam = (typeof dodgeballLeftTeam !== 'undefined') ? dodgeballLeftTeam : 1;
    const teamSide = (team === leftTeam) ? 'left' : 'right';
    const facingAngle = (teamSide === 'left') ? 0 : Math.PI;

    const spawnX = (teamSide === 'left') ? (220 + Math.random() * 120) : (arenaW - 220 - Math.random() * 120);
    const spawnY = 200 + Math.random() * (arenaH - 400);

    let whaleToReinstate = getNextEliminatedTeammate(team);

    // Fallback 1: Any dead whale in entities belonging to this team
    if (!whaleToReinstate) {
        const entList = (typeof entities !== 'undefined') ? entities : [];
        for (let i = entList.length - 1; i >= 0; i--) {
            const e = entList[i];
            if (e && e.isDead && (e.jerseyTeam === team || e.team === team)) {
                whaleToReinstate = e;
                break;
            }
        }
    }

    // Fallback 2: Check if any jersey 1..6 is currently unassigned to living whales
    if (!whaleToReinstate) {
        const entList = (typeof entities !== 'undefined') ? entities : [];
        const liveJerseys = new Set();
        for (let i = 0; i < entList.length; i++) {
            const e = entList[i];
            if (e && !e.isDead && (e.jerseyTeam === team || e.team === team) && e.jerseyNumber) {
                liveJerseys.add(e.jerseyNumber);
            }
        }
        if (liveJerseys.size >= 6) {
            // All 6 teammates already alive on this team!
            return null;
        }
        for (let num = 1; num <= 6; num++) {
            if (!liveJerseys.has(num)) {
                const bot = spawnDodgeballBot(spawnX, spawnY, team);
                if (bot) {
                    bot.jerseyNumber = num;
                    bot.jerseyTeam = team;
                    bot.angle = facingAngle;
                    bot.targetAngle = facingAngle;
                    bot.invulnTimer = 2.0;
                    bot.dodgeballPossessInvulnTimer = 2.0;
                    updateDodgeballWhalesHUD();
                    return bot;
                }
            }
        }
        return null;
    }

    // Revive the eliminated teammate
    whaleToReinstate.isDead = false;
    whaleToReinstate.health = whaleToReinstate.maxHealth || 1;
    whaleToReinstate.x = spawnX;
    whaleToReinstate.y = spawnY;
    whaleToReinstate.vx = 0;
    whaleToReinstate.vy = 0;
    whaleToReinstate.angle = facingAngle;
    whaleToReinstate.targetAngle = facingAngle;
    whaleToReinstate.invulnTimer = 2.0;
    whaleToReinstate.dodgeballPossessInvulnTimer = 2.0;
    if (typeof whaleToReinstate.clearDaze === 'function') whaleToReinstate.clearDaze();
    else whaleToReinstate.disorientTimer = 0;
    whaleToReinstate.dashWindupTimer = 0;
    whaleToReinstate.isDashing = false;
    whaleToReinstate.isBoosting = false;
    whaleToReinstate.isRetracting = false;
    whaleToReinstate.heldDodgeball = null;
    whaleToReinstate.dodgeballBarFade = 0;
    whaleToReinstate.isDodgeballCharging = false;
    whaleToReinstate.dodgeballChargeHoldTimer = 0;
    whaleToReinstate._lastDbAnchorX = undefined;
    whaleToReinstate._lastDbAnchorY = undefined;
    whaleToReinstate.dodgeballThrowAnimTimer = 0;
    whaleToReinstate.dodgeballThrowAnimStrength = 0;
    whaleToReinstate.level = 5;

    if (!whaleToReinstate.isPlayer) {
        whaleToReinstate.isDodgeballAI = true;
        whaleToReinstate.aiRole = 'DODGEBALL';
        whaleToReinstate.aiTarget = null;
        whaleToReinstate.eyeTarget = null;
        whaleToReinstate._dbRetrievalTarget = null;
        whaleToReinstate._dbOffenseTarget = null;
        whaleToReinstate._dbOffenseState = null;
    } else {
        // Player was revived: hide control prompt and re-lock camera target
        if (typeof isDodgeballControlPromptVisible !== 'undefined') {
            isDodgeballControlPromptVisible = false;
        }
        if (typeof window !== 'undefined') {
            window.isDodgeballControlPromptVisible = false;
        }
        if (typeof document !== 'undefined') {
            const promptBox = document.getElementById('hudDodgeballControlPrompt');
            if (promptBox) promptBox.classList.add('hidden');
        }
        if (typeof camera !== 'undefined' && camera) {
            camera.target = whaleToReinstate;
        }
    }

    whaleToReinstate.updateStats(false);
    whaleToReinstate.buildInitialSpine();

    const entList = (typeof entities !== 'undefined') ? entities : [];
    if (!entList.includes(whaleToReinstate)) {
        entList.push(whaleToReinstate);
    }

    // SFX & Visual cavitation burst
    if (typeof sfx !== 'undefined' && typeof sfx.playSpawnAt === 'function') {
        sfx.playSpawnAt(spawnX, spawnY);
    } else if (typeof sfx !== 'undefined' && typeof sfx.playSplashAt === 'function') {
        sfx.playSplashAt(spawnX, spawnY);
    }

    if (typeof bubbleParticles !== 'undefined' && typeof BubbleParticle === 'function') {
        for (let i = 0; i < 8; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 30 + Math.random() * 80;
            bubbleParticles.push(new BubbleParticle(spawnX, spawnY, Math.cos(ang) * spd, Math.sin(ang) * spd, 0.7));
        }
    }

    updateDodgeballWhalesHUD();
    return whaleToReinstate;
}

/**
 * Handle Left Click (LMB) to start a new round after round over.
 * "Once the round is over and the team won text has been displayed for 2 seconds,
 * there will be text with the same formatting and size and flashing behaviour as the
 * "click to control bot" text, this text will read "Click to start a new round",
 * once the player LMB, A new round will start"
 */
function handleDodgeballNewRoundClick() {
    if (typeof isDodgeballNewRoundReady !== 'undefined' && !isDodgeballNewRoundReady) {
        return false;
    }
    if (typeof dodgeballRoundOverTimer !== 'number' || dodgeballRoundOverTimer <= 0) {
        return false;
    }
    reinstantiateDodgeballRound();
    return true;
}

var WHALE_ICON_BLUE = "assets/themes/whale_icon_blue.svg";
var WHALE_ICON_RED = "assets/themes/whale_icon_red.svg";
var WHALE_ICON_DEAD = "assets/themes/whale_icon_dead_hud.svg";

/**
 * Update the top HUD whale indicator icons showing remaining living whales for Team 1 and Team 2.
 * Whale indicator icons are 80% opaque as specified in design standards.
 */
function updateDodgeballWhalesHUD() {
    if (typeof document === 'undefined') return;
    const roster = document.getElementById('hudDodgeballRoster');
    if (!roster) return;

    if (typeof currentMode !== 'undefined' && currentMode !== 'DODGEBALL') {
        roster.classList.add('hidden');
        return;
    }
    roster.classList.remove('hidden');

    const team1El = document.getElementById('hudDodgeballTeam1');
    const team2El = document.getElementById('hudDodgeballTeam2');
    if (!team1El || !team2El) return;

    const list = (typeof entities !== 'undefined') ? entities : [];
    const t1Alive = [false, false, false, false, false, false];
    const t2Alive = [false, false, false, false, false, false];

    // 1. Check player status
    if (typeof player !== 'undefined' && player) {
        const pTeam = player.jerseyTeam || player.team || 1;
        const pNum = player.jerseyNumber || 1;
        const isAlive = !player.isDead && (typeof player.health !== 'number' || player.health > 0);
        if (pTeam === 1 && pNum >= 1 && pNum <= 6) {
            t1Alive[pNum - 1] = isAlive;
        } else if (pTeam === 2 && pNum >= 1 && pNum <= 6) {
            t2Alive[pNum - 1] = isAlive;
        }
    }

    // 2. Check bot entities
    for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (!e || e.isPlayer) continue;
        const team = e.jerseyTeam || e.team;
        const num = e.jerseyNumber;
        const isAlive = !e.isDead && (typeof e.health !== 'number' || e.health > 0);
        if (!isAlive) continue;

        if (team === 1) {
            if (num >= 1 && num <= 6 && !t1Alive[num - 1]) {
                t1Alive[num - 1] = true;
            } else {
                const emptyIdx = t1Alive.indexOf(false);
                if (emptyIdx !== -1) t1Alive[emptyIdx] = true;
            }
        } else if (team === 2) {
            if (num >= 1 && num <= 6 && !t2Alive[num - 1]) {
                t2Alive[num - 1] = true;
            } else {
                const emptyIdx = t2Alive.indexOf(false);
                if (emptyIdx !== -1) t2Alive[emptyIdx] = true;
            }
        }
    }

    // 3. Dirty key caching to prevent layout thrashing on hot 60 FPS update loops
    const dirtyKey = t1Alive.map(b => b ? '1' : '0').join('') + '-' + t2Alive.map(b => b ? '1' : '0').join('');
    if (roster._lastWhalesDirtyKey === dirtyKey) return;
    roster._lastWhalesDirtyKey = dirtyKey;

    // 4. Render Team 1 (Blue Allies) whale indicators (80% opaque)
    let t1Html = '';
    for (let i = 0; i < 6; i++) {
        const alive = t1Alive[i];
        const iconSrc = alive ? WHALE_ICON_BLUE : WHALE_ICON_DEAD;
        const statusLabel = alive ? 'Alive' : 'Eliminated';
        t1Html += `<img src="${iconSrc}" alt="Blue Whale #${i + 1} (${statusLabel})" title="Blue #${i + 1} (${statusLabel})" class="w-[54px] h-[46px] object-contain select-none pointer-events-none transition-all duration-150" style="opacity: 0.8;" />`;
    }
    team1El.innerHTML = t1Html;

    // 5. Render Team 2 (Red Rivals) whale indicators (80% opaque)
    let t2Html = '';
    for (let i = 0; i < 6; i++) {
        const alive = t2Alive[i];
        const iconSrc = alive ? WHALE_ICON_RED : WHALE_ICON_DEAD;
        const statusLabel = alive ? 'Alive' : 'Eliminated';
        t2Html += `<img src="${iconSrc}" alt="Red Whale #${i + 1} (${statusLabel})" title="Red #${i + 1} (${statusLabel})" class="w-[54px] h-[46px] object-contain select-none pointer-events-none transition-all duration-150" style="opacity: 0.8;" />`;
    }
    team2El.innerHTML = t2Html;
}

/**
 * Resolve Dodgeball-to-Dodgeball circle collisions
 */
function resolveBallCollisions() {
    const len = dodgeballs.length;
    if (len < 2) return;

    for (let i = 0; i < len; i++) {
        const b1 = dodgeballs[i];
        if (!b1 || b1.isDead || !b1.active) continue;

        for (let j = i + 1; j < len; j++) {
            const b2 = dodgeballs[j];
            if (!b2 || b2.isDead || !b2.active) continue;

            const minDist = b1.radius + b2.radius;
            const dx = b2.x - b1.x;
            if (Math.abs(dx) >= minDist) continue;
            const dy = b2.y - b1.y;
            if (Math.abs(dy) >= minDist) continue;
            const distSq = dx * dx + dy * dy;

            if (distSq < minDist * minDist && distSq > 0.0001) {
                const d = Math.sqrt(distSq);
                const nx = dx / d;
                const ny = dy / d;
                const overlap = minDist - d;

                if (b1.state === 'CARRIED' || b2.state === 'CARRIED') {
                    if (b1.state === 'CARRIED' && b2.state === 'CARRIED') {
                        continue;
                    }
                    const carried = (b1.state === 'CARRIED') ? b1 : b2;
                    const other = (b1.state === 'CARRIED') ? b2 : b1;
                    if (other.state === 'NEUTRAL') {
                        // Carrier whale holding a ball hits an idle ball: knock the idle ball!
                        const sign = (b1.state === 'CARRIED') ? 1 : -1;
                        knockIdleDodgeball(
                            other,
                            carried.carrier,
                            nx * sign,
                            ny * sign,
                            carried.x,
                            carried.y,
                            minDist + 6,
                            (b1.x + b2.x) * 0.5,
                            (b1.y + b2.y) * 0.5,
                            true
                        );
                    }
                    continue;
                }

                // "Speedballs dont collide with stationary balls"
                const b1IsSpeed = Boolean(b1.isSpeedBall || b1.speedBall);
                const b2IsSpeed = Boolean(b2.isSpeedBall || b2.speedBall);
                const b1IsStat = Boolean(b1.isStationary || b1.stationary);
                const b2IsStat = Boolean(b2.isStationary || b2.stationary);

                if ((b1IsSpeed && b2IsStat) || (b2IsSpeed && b1IsStat)) {
                    continue;
                }

                // Free dodgeballs collision response
                b1.x -= nx * overlap * 0.5;
                b1.y -= ny * overlap * 0.5;
                b2.x += nx * overlap * 0.5;
                b2.y += ny * overlap * 0.5;

                const rvx = b2.vx - b1.vx;
                const rvy = b2.vy - b1.vy;
                const velAlongNormal = rvx * nx + rvy * ny;

                if (velAlongNormal < 0) {
                    const preColSpd = Math.max(Math.abs(velAlongNormal), Math.hypot(b1.vx, b1.vy), Math.hypot(b2.vx, b2.vy));
                    const restitution = 0.85;
                    const impulseMag = -(1 + restitution) * velAlongNormal * 0.5;
                    b1.vx -= impulseMag * nx;
                    b1.vy -= impulseMag * ny;
                    b2.vx += impulseMag * nx;
                    b2.vy += impulseMag * ny;

                    const tmpSpin = b1.spinSpeed;
                    b1.spinSpeed = -b2.spinSpeed * 0.75;
                    b2.spinSpeed = -tmpSpin * 0.75;
                    if (b1.state === 'FIRED') b1.revertToNeutralOnImpact();
                    if (b2.state === 'FIRED') b2.revertToNeutralOnImpact();

                    if (Math.abs(velAlongNormal) > 45) {
                        const hitMidX = (b1.x + b2.x) * 0.5;
                        const hitMidY = (b1.y + b2.y) * 0.5;
                        if (typeof sfx !== 'undefined' && sfx) {
                            if (typeof sfx.playDodgeballPingAt === 'function') {
                                sfx.playDodgeballPingAt(hitMidX, hitMidY, 'ball', preColSpd);
                            } else if (typeof sfx.playClashAt === 'function') {
                                sfx.playClashAt(hitMidX, hitMidY);
                            }
                        }
                        if (Math.abs(velAlongNormal) > 80) {
                            if (typeof spawnDodgeballScrapeFX === 'function') {
                                spawnDodgeballScrapeFX(hitMidX, hitMidY, Math.atan2(ny, nx), preColSpd, Math.PI * 0.85);
                            }
                            if (typeof bubbleParticles !== 'undefined' && typeof BubbleParticle === 'function') {
                                bubbleParticles.push(new BubbleParticle(
                                    hitMidX, hitMidY,
                                    (Math.random() - 0.5) * 80, (Math.random() - 0.5) * 80,
                                    0.5
                                ));
                            }
                        }
                    }
                }
            }
        }
    }
}

/**
 * Update all active dodgeballs
 */
function updateDodgeballs(dt) {
    const p = (typeof player !== 'undefined' && player) ? player : null;
    if (p) {
        if (p.dodgeballReticleExpandTimer > 0) {
            p.dodgeballReticleExpandTimer = Math.max(0, p.dodgeballReticleExpandTimer - dt);
        }
        if ((p.isDead || !p.heldDodgeball) && typeof syncDodgeballSystemCursor === 'function') {
            syncDodgeballSystemCursor(false);
        }
    } else if (typeof syncDodgeballSystemCursor === 'function') {
        syncDodgeballSystemCursor(false);
    }

    if (typeof updateDodgeballTeammateOpacity === 'function') {
        updateDodgeballTeammateOpacity(dt, false);
    }

    if (!dodgeballs || dodgeballs.length === 0) {
        if (typeof sfx !== 'undefined' && sfx && typeof sfx.stopDodgeballWhoosh === 'function') {
            sfx.stopDodgeballWhoosh();
        }
        return;
    }
    for (let i = dodgeballs.length - 1; i >= 0; i--) {
        const ball = dodgeballs[i];
        if (ball.isDead) {
            dodgeballs.splice(i, 1);
            continue;
        }
        ball.update(dt);
    }
    resolveBallCollisions();
    if (typeof sfx !== 'undefined' && sfx && typeof sfx.updateDodgeballWhoosh === 'function') {
        sfx.updateDodgeballWhoosh(dodgeballs, dt);
    }
}

/**
 * Draw shadows in Canvas 2D
 */
