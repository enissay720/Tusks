// Dodgeball Spawning, Countdown, Round Loop & Bot Possession
/**
 * Spawn a new Dodgeball at world coordinates
 */
function spawnDodgeball(x = 1000, y = 1000) {
    const ball = new Dodgeball(x, y);
    dodgeballs.push(ball);
    return ball;
}

/**
 * Spawn 6 dodgeballs evenly along the centerline (x = 1100)
 */
function spawnDodgeballCenterline(arenaW = 2090, arenaH = 1188) {
    const cx = arenaW / 2;
    const ballCount = 6;
    const spacing = (arenaH - 360) / (ballCount - 1);
    for (let i = 0; i < ballCount; i++) {
        const by = 180 + i * spacing;
        spawnDodgeball(cx, by);
    }
}

/**
 * Spawn a DodgeballAI bot for Team 1 or Team 2 with custom jersey
 */
function spawnDodgeballBot(x, y, team = 1) {
    const isTeam1 = (team === 1);
    const names = isTeam1 ? (typeof FRIENDLY_NAMES !== 'undefined' ? FRIENDLY_NAMES : ['Blue Whale'])
                           : (typeof ENEMY_NAMES !== 'undefined' ? ENEMY_NAMES : ['Red Whale']);
    const name = names[Math.floor(Math.random() * names.length)];
    const coolList = (typeof DODGEBALL_COOL_COLORS !== 'undefined') ? DODGEBALL_COOL_COLORS : (typeof COOL_COLORS !== 'undefined' ? COOL_COLORS : ['#1e88e5', '#00acc1', '#00897b', '#43a047', '#5e35b1', '#7cb342']);
    const warmList = (typeof DODGEBALL_WARM_COLORS !== 'undefined') ? DODGEBALL_WARM_COLORS : (typeof WARM_COLORS !== 'undefined' ? WARM_COLORS : ['#e53935', '#d81b60', '#fdd835', '#fb8c00', '#6d4c41']);
    const color = isTeam1 
        ? coolList[Math.floor(Math.random() * coolList.length)]
        : warmList[Math.floor(Math.random() * warmList.length)];

    if (typeof Narwhal === 'undefined') return null;
    const bot = new Narwhal(false, x, y, name, 'DEFAULT', false, team);
    bot.level = 5;
    bot.color = color;
    bot.isDodgeballAI = true;
    bot.aiRole = 'DODGEBALL';
    bot.jerseyTeam = team;
    bot.isManual = true;
    bot.invulnTimer = (typeof advSpawnInvuln !== 'undefined' ? advSpawnInvuln : 3.0);
    bot.updateStats(false);
    bot.buildInitialSpine();

    // Assign lowest unused jersey number 1..6 for this team among active entities
    const used = new Set();
    const list = (typeof entities !== 'undefined') ? entities : [];
    for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e && !e.isDead && (e.jerseyTeam === team || e.team === team) && e.jerseyNumber) {
            used.add(e.jerseyNumber);
        }
    }
    const startNum = isTeam1 ? 2 : 1;
    for (let num = startNum; num <= 6; num++) {
        if (!used.has(num)) {
            bot.jerseyNumber = num;
            break;
        }
    }
    if (!bot.jerseyNumber) bot.jerseyNumber = isTeam1 ? (2 + Math.floor(Math.random() * 5)) : (1 + Math.floor(Math.random() * 6));

    const leftTeam = (typeof dodgeballLeftTeam !== 'undefined') ? dodgeballLeftTeam : 1;
    bot.angle = (team === leftTeam) ? 0 : Math.PI;

    bot.buildInitialSpine();
    list.push(bot);
    return bot;
}

let dodgeballLastCountdownCue = '';
let dodgeballPendingCountdownCue = '';

function _syncDodgeballCountdownCueSFX(cue) {
    if (!cue) {
        dodgeballLastCountdownCue = '';
        dodgeballPendingCountdownCue = '';
        return;
    }
    if (cue !== dodgeballLastCountdownCue) {
        dodgeballLastCountdownCue = cue;
        dodgeballPendingCountdownCue = cue;
    }
    if (!dodgeballPendingCountdownCue || typeof sfx === 'undefined' || !sfx) return;

    let played = true;
    if (dodgeballPendingCountdownCue === 'GO!') {
        if (typeof sfx.playDodgeballWhistle === 'function') {
            played = sfx.playDodgeballWhistle();
        }
    } else if (typeof sfx.playDodgeballCountdownDing === 'function') {
        const step = Number(dodgeballPendingCountdownCue);
        played = sfx.playDodgeballCountdownDing(Number.isFinite(step) ? step : 3);
    }
    if (played !== false) {
        dodgeballPendingCountdownCue = '';
    }
}

/**
 * Start the 3-second round countdown ("3, 2, 1... GO!")
 */
function startDodgeballCountdown() {
    dodgeballCountdownTimer = 3.0;
    dodgeballLastCountdownCue = '';
    dodgeballPendingCountdownCue = '';
    dodgeballRoundOverTimer = 0.0;
    dodgeballRoundOverElapsed = 0.0;
    isDodgeballNewRoundReady = false;
    if (typeof globalThis !== 'undefined') {
        globalThis.isDodgeballNewRoundReady = false;
        globalThis.dodgeballRoundOverElapsed = 0.0;
    }
    if (typeof window !== 'undefined') {
        window.isDodgeballNewRoundReady = false;
        window.dodgeballRoundOverElapsed = 0.0;
    }
    if (typeof document !== 'undefined') {
        const newRoundPrompt = document.getElementById('hudDodgeballNewRoundPrompt');
        if (newRoundPrompt) newRoundPrompt.classList.add('hidden');
    }
    dodgeballRoundWinner = 0;
    if (typeof dodgeballEliminatedTeam1 !== 'undefined' && dodgeballEliminatedTeam1) dodgeballEliminatedTeam1.length = 0;
    if (typeof dodgeballEliminatedTeam2 !== 'undefined' && dodgeballEliminatedTeam2) dodgeballEliminatedTeam2.length = 0;
    if (typeof resetDodgeballTeammateOpacity === 'function') resetDodgeballTeammateOpacity();
    const list = (typeof entities !== 'undefined') ? entities : [];
    for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (b && b.isDodgeballAI) {
            b._dbOpeningDashPending = true;
            b._dbOpeningSwimOnly = false;
            b._dbOpeningPhaseTimer = 0;
            b._dbHasTouchedBallThisRound = false;
            b._dbRetrievalTarget = null;
        }
    }
    updateDodgeballCountdownHUD();
}

/**
 * Reinstantiate the Dodgeball Match / Round:
 * - Spawns 6 dodgeballs along the centerline (x = 1100).
 * - Resets player to Team 1 starting position.
 * - Spawns 5 ally DodgeballAI bots on Team 1 (jerseys #2..#6).
 * - Spawns 6 enemy DodgeballAI bots on Team 2 (jerseys #1..#6).
 * - Starts the countdown.
 */
function reinstantiateDodgeballRound() {
    dodgeballRoundOverTimer = 0.0;
    dodgeballRoundOverElapsed = 0.0;
    isDodgeballNewRoundReady = false;
    if (typeof globalThis !== 'undefined') {
        globalThis.isDodgeballNewRoundReady = false;
        globalThis.dodgeballRoundOverElapsed = 0.0;
    }
    if (typeof window !== 'undefined') {
        window.isDodgeballNewRoundReady = false;
        window.dodgeballRoundOverElapsed = 0.0;
    }
    dodgeballRoundWinner = 0;
    if (typeof dodgeballEliminatedTeam1 !== 'undefined' && dodgeballEliminatedTeam1) dodgeballEliminatedTeam1.length = 0;
    if (typeof dodgeballEliminatedTeam2 !== 'undefined' && dodgeballEliminatedTeam2) dodgeballEliminatedTeam2.length = 0;
    if (typeof resetDodgeballTeammateOpacity === 'function') resetDodgeballTeammateOpacity();
    dodgeballCameraPanTimer = 0.0;
    dodgeballPromptFlashTimer = 0.0;
    isDodgeballControlPromptVisible = false;
    if (typeof document !== 'undefined') {
        const promptBox = document.getElementById('hudDodgeballControlPrompt');
        if (promptBox) promptBox.classList.add('hidden');
        const newRoundPrompt = document.getElementById('hudDodgeballNewRoundPrompt');
        if (newRoundPrompt) newRoundPrompt.classList.add('hidden');
    }

    // Clear corpses, ragdolls, particles, dropped items, and XP orbs (XP removed in dodgeball mode)
    if (typeof sfx !== 'undefined' && sfx) {
        if (typeof sfx.stopDodgeballWhoosh === 'function') sfx.stopDodgeballWhoosh();
        if (typeof sfx.stopDazeSFX === 'function') sfx.stopDazeSFX();
    }
    if (typeof ragdollPieces !== 'undefined' && ragdollPieces) ragdollPieces.length = 0;
    if (typeof deadFishCorpses !== 'undefined' && deadFishCorpses) deadFishCorpses.length = 0;
    if (typeof particles !== 'undefined' && particles) particles.length = 0;
    if (typeof bloodDroplets !== 'undefined' && bloodDroplets) bloodDroplets.length = 0;
    if (typeof xpOrbs !== 'undefined' && xpOrbs) xpOrbs.length = 0;

    // Clear and spawn 6 centerline balls
    if (typeof dodgeballs !== 'undefined' && dodgeballs) dodgeballs.length = 0;
    const arenaW = (typeof ARENA_WIDTH !== 'undefined' ? ARENA_WIDTH : 2090);
    const arenaH = (typeof ARENA_HEIGHT !== 'undefined' ? ARENA_HEIGHT : 1188);
    spawnDodgeballCenterline(arenaW, arenaH);

    // Clear existing entities
    const list = (typeof entities !== 'undefined') ? entities : [];
    list.length = 0;

    const leftTeam = (typeof dodgeballLeftTeam !== 'undefined') ? dodgeballLeftTeam : 1;
    const t1Side = (leftTeam === 1) ? 'left' : 'right';
    const t2Side = (leftTeam === 2) ? 'left' : 'right';

    const pSpawnX = (t1Side === 'left') ? 350 : (arenaW - 350);
    const pSpawnY = arenaH / 2;
    const pFacingAngle = (t1Side === 'left') ? 0 : Math.PI;

    // Player setup (Team 1, Jersey #1)
    if (typeof player !== 'undefined' && player) {
        player.x = pSpawnX;
        player.y = pSpawnY;
        player.vx = 0;
        player.vy = 0;
        player.angle = pFacingAngle;
        player.targetAngle = pFacingAngle;
        player.isDead = false;
        player.health = player.maxHealth || 1;
        player.chargeMeter = player.maxCharges || 1;
        player.isDashing = false;
        player.isBoosting = false;
        player.isRetracting = false;
        player.dashWindupTimer = 0;
        player.retractWindupTimer = 0;
        if (typeof player.clearDaze === 'function') player.clearDaze();
        else player.disorientTimer = 0;
        player.invulnTimer = 3.0;
        player.heldDodgeball = null;
        player.dodgeballBarFade = 0;
        player.isDodgeballCharging = false;
        player.dodgeballChargeHoldTimer = 0;
        player._lastDbAnchorX = undefined;
        player._lastDbAnchorY = undefined;
        player.dodgeballDenyShakeTimer = 0;
        player.dodgeballDenyShakeElapsed = 0;
        player.dodgeballThrowAnimTimer = 0;
        player.dodgeballThrowAnimStrength = 0;
        player.team = 1;
        player.jerseyTeam = 1;
        player.jerseyNumber = 1;
        player.level = 5;
        const coolList = (typeof DODGEBALL_COOL_COLORS !== 'undefined') ? DODGEBALL_COOL_COLORS : (typeof COOL_COLORS !== 'undefined' ? COOL_COLORS : ['#1e88e5', '#00acc1', '#00897b', '#43a047', '#5e35b1', '#7cb342']);
        if (typeof isCoolColor === 'function' ? !isCoolColor(player.color) : !coolList.includes(player.color)) {
            player.color = coolList[Math.floor(Math.random() * coolList.length)];
        }
        player.updateStats(false);
        player.buildInitialSpine();
        if (typeof levelDisplay !== 'undefined' && levelDisplay) {
            levelDisplay.innerText = player.level.toString();
        }
        list.push(player);
    }

    // 5 DodgeballAI bots on Player's Team (Team 1, Jerseys #2, #3, #4, #5, #6)
    const allyCount = 5;
    const allySpacing = (arenaH - 360) / (allyCount - 1);
    for (let i = 0; i < allyCount; i++) {
        const ax = (t1Side === 'left') ? (220 + (i % 2) * 80) : (arenaW - 220 - (i % 2) * 80);
        const ay = 180 + i * allySpacing;
        const b = spawnDodgeballBot(ax, ay, 1);
        if (b) {
            b.angle = pFacingAngle;
            b.targetAngle = pFacingAngle;
            b.jerseyNumber = i + 2;
            b.jerseyTeam = 1;
        }
    }

    // 6 DodgeballAI bots on Enemy Team (Team 2, Jerseys #1, #2, #3, #4, #5, #6)
    const enemyCount = 6;
    const enemyFacingAngle = (t2Side === 'left') ? 0 : Math.PI;
    const enemySpacing = (arenaH - 360) / (enemyCount - 1);
    for (let i = 0; i < enemyCount; i++) {
        const ex = (t2Side === 'left') ? (220 + (i % 2) * 80) : (arenaW - 220 - (i % 2) * 80);
        const ey = 180 + i * enemySpacing;
        const b = spawnDodgeballBot(ex, ey, 2);
        if (b) {
            b.angle = enemyFacingAngle;
            b.targetAngle = enemyFacingAngle;
            b.jerseyNumber = i + 1;
            b.jerseyTeam = 2;
        }
    }

    // Reset camera if in browser
    if (typeof camera !== 'undefined' && player) {
        const w = (typeof width !== 'undefined') ? width : 1920;
        const h = (typeof height !== 'undefined') ? height : 1080;
        camera.x = player.x - w / 2;
        camera.y = player.y - h / 2;
    }

    startDodgeballCountdown();
    updateDodgeballWhalesHUD();
}

/**
 * Update Dodgeball Round state, countdown timer, freeze logic, victory/defeat check, and reinstantiation.
 */
function updateDodgeballRound(dt) {
    // 1. Tick countdown timer (cycling 25% faster)
    if (typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer > -0.8) {
        const countRate = (typeof DODGEBALL_COUNTDOWN_RATE !== 'undefined' ? DODGEBALL_COUNTDOWN_RATE : 1.25);
        dodgeballCountdownTimer -= dt * countRate;

        // While countdown > 0: freeze all whales in position
        if (dodgeballCountdownTimer > 0) {
            if (typeof player !== 'undefined' && player) {
                player.vx = 0;
                player.vy = 0;
                player.isDashing = false;
                player.dashWindupTimer = 0;
            }
            const list = (typeof entities !== 'undefined') ? entities : [];
            for (let i = 0; i < list.length; i++) {
                const e = list[i];
                if (e && !e.isDead) {
                    e.vx = 0;
                    e.vy = 0;
                    e.isDashing = false;
                    e.dashWindupTimer = 0;
                }
            }
            if (typeof isInputDashing !== 'undefined') isInputDashing = false;
        }
    }

    // 2. Active Combat & Elimination Check (only after countdown has completed)
    if (typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer <= 0) {
        const list = (typeof entities !== 'undefined') ? entities : [];
        let liveTeam1 = 0;
        let liveTeam2 = 0;

        for (let i = 0; i < list.length; i++) {
            const e = list[i];
            if (!e || e.isDead) continue;
            const t = e.jerseyTeam || e.team;
            if (t === 1) liveTeam1++;
            else if (t === 2) liveTeam2++;
        }

        // Check if either team is wiped out
        if (liveTeam1 === 0 || liveTeam2 === 0) {
            if (dodgeballRoundOverTimer <= 0) {
                dodgeballRoundOverTimer = 1.0;
                dodgeballRoundOverElapsed = 0.0;
                isDodgeballNewRoundReady = false;
                dodgeballRoundWinner = (liveTeam1 > 0 ? 1 : (liveTeam2 > 0 ? 2 : 0));
            } else {
                dodgeballRoundOverElapsed = (dodgeballRoundOverElapsed || 0) + dt;
                dodgeballPromptFlashTimer = (dodgeballPromptFlashTimer || 0) + dt;
                if (dodgeballRoundOverElapsed >= 2.0) {
                    isDodgeballNewRoundReady = true;
                }
            }
            if (typeof globalThis !== 'undefined') {
                globalThis.dodgeballRoundOverElapsed = dodgeballRoundOverElapsed;
                globalThis.isDodgeballNewRoundReady = isDodgeballNewRoundReady;
                globalThis.dodgeballPromptFlashTimer = dodgeballPromptFlashTimer;
            }
            if (typeof window !== 'undefined') {
                window.dodgeballRoundOverElapsed = dodgeballRoundOverElapsed;
                window.isDodgeballNewRoundReady = isDodgeballNewRoundReady;
                window.dodgeballPromptFlashTimer = dodgeballPromptFlashTimer;
            }
        }
    }

    // 3. Handle controller 'A' presses matching LMB clicks on Dodgeball prompts
    _tryHandleDodgeballGamepadA();

    // 4. Update DOM HUD
    updateDodgeballCountdownHUD();
    updateDodgeballWhalesHUD();
    updateDodgeballControlPrompt(dt);
}

function _isDodgeballControllerDetected() {
    return Boolean(
        typeof InputManager !== 'undefined' && InputManager
        && InputManager.state && InputManager.state.connected
    );
}

function _buildDodgeballPadAPromptHtml(suffix, restText) {
    return (
        '<span class="dodgeball-pad-a-socket" aria-label="A button">' +
        '<svg class="dodgeball-pad-a-btn" viewBox="0 0 40 40" width="34" height="34" role="img" aria-hidden="true">' +
        '<defs>' +
        `<linearGradient id="dbPadARim${suffix}" x1="0" y1="0" x2="0" y2="1">` +
        '<stop offset="0%" stop-color="#3f6212"/>' +
        '<stop offset="55%" stop-color="#14532d"/>' +
        '<stop offset="100%" stop-color="#052e16"/>' +
        '</linearGradient>' +
        `<radialGradient id="dbPadAFace${suffix}" cx="50%" cy="32%" r="72%">` +
        '<stop offset="0%" stop-color="#4ade80"/>' +
        '<stop offset="48%" stop-color="#22c55e"/>' +
        '<stop offset="85%" stop-color="#15803d"/>' +
        '<stop offset="100%" stop-color="#14532d"/>' +
        '</radialGradient>' +
        `<linearGradient id="dbPadAGloss${suffix}" x1="0" y1="0" x2="0" y2="1">` +
        '<stop offset="0%" stop-color="#ffffff" stop-opacity="0.46"/>' +
        '<stop offset="100%" stop-color="#ffffff" stop-opacity="0.04"/>' +
        '</linearGradient>' +
        `<linearGradient id="dbPadAGlyph${suffix}" x1="0" y1="0" x2="0" y2="1">` +
        '<stop offset="0%" stop-color="#ecfccb"/>' +
        '<stop offset="45%" stop-color="#bef264"/>' +
        '<stop offset="100%" stop-color="#84cc16"/>' +
        '</linearGradient>' +
        '</defs>' +
        `<circle cx="20" cy="20" r="19.0" fill="url(#dbPadARim${suffix})" stroke="#141820" stroke-width="1.2"/>` +
        `<circle cx="20" cy="19.5" r="15.4" fill="url(#dbPadAFace${suffix})" stroke="#14532d" stroke-width="1"/>` +
        `<path d="M 6.5 18 C 7.5 8.5, 13.5 4.6, 20 4.6 C 26.5 4.6, 32.5 8.5, 33.5 18 C 28.5 13.4, 24.4 11.7, 20 11.7 C 15.6 11.7, 11.5 13.4, 6.5 18 Z" fill="url(#dbPadAGloss${suffix})"/>` +
        '<path d="M 16.4 11.5 L 23.6 11.5 L 30.2 30.4 L 24.4 30.4 L 23.0 26.0 L 17.0 26.0 L 15.6 30.4 L 9.8 30.4 Z M 18.2 21.8 L 21.8 21.8 L 20.0 16.0 Z" fill="#052e16" fill-opacity="0.58" fill-rule="evenodd"/>' +
        `<path d="M 16.4 9.7 L 23.6 9.7 L 30.2 28.6 L 24.4 28.6 L 23.0 24.2 L 17.0 24.2 L 15.6 28.6 L 9.8 28.6 Z M 18.2 20.0 L 21.8 20.0 L 20.0 14.2 Z" fill="url(#dbPadAGlyph${suffix})" fill-rule="evenodd" stroke="#0d2614" stroke-width="0.95" stroke-linejoin="round"/>` +
        '</svg>' +
        '</span>' +
        `<span class="dodgeball-prompt-flash-text">${restText}</span>`
    );
}

function _syncDodgeballPromptContent(el, isCtrl, suffix, restText, kbmClass, padClass) {
    if (!el) return;
    const mode = isCtrl ? 'pad' : 'kbm';
    if (el._dbPromptMode === mode) return;
    el._dbPromptMode = mode;
    if (isCtrl) {
        el.innerHTML = _buildDodgeballPadAPromptHtml(suffix, restText);
        el.className = padClass;
    } else {
        el.innerText = 'Click ' + restText;
        el.className = kbmClass;
    }
}

function _tryHandleDodgeballGamepadA() {
    const inp = (typeof InputManager !== 'undefined' && InputManager && InputManager.state) ? InputManager.state : null;
    if (!inp || !inp.connected || !inp.aJustPressed) return false;
    if (typeof isSettingsOpen === 'function' && isSettingsOpen()) return false;

    // 1. Round Over -> start a new round (matches LMB click)
    if (typeof dodgeballRoundOverTimer === 'number' && dodgeballRoundOverTimer > 0) {
        if (typeof isDodgeballNewRoundReady !== 'undefined' && isDodgeballNewRoundReady && typeof handleDodgeballNewRoundClick === 'function') {
            if (handleDodgeballNewRoundClick()) {
                if (typeof isInputDashing !== 'undefined') isInputDashing = false;
                return true;
            }
        }
        return false;
    }

    // 2. Player dead during active round -> control a random teammate bot (matches LMB click)
    if (!(typeof isGameOver !== 'undefined' && isGameOver)
        && !(typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer > 0)
        && typeof player !== 'undefined' && player && player.isDead
        && typeof controlRandomTeammateBot === 'function') {
        const controlled = controlRandomTeammateBot();
        if (controlled) {
            // Brief dash lockout so holding 'A' through the takeover doesn't immediately burn a dash
            controlled.rmbDashBufferTimer = Math.max(controlled.rmbDashBufferTimer || 0, 0.25);
            if (typeof isInputDashing !== 'undefined') isInputDashing = false;
            return true;
        }
    }
    return false;
}

/**
 * Update the screen-space countdown and round-over DOM overlay
 */
function updateDodgeballCountdownHUD() {
    const isDodgeball = (typeof currentMode === 'undefined' || currentMode === 'DODGEBALL');
    const isRoundOver = (typeof dodgeballRoundOverTimer === 'number' && dodgeballRoundOverTimer > 0);
    const activeCue = (!isDodgeball || isRoundOver || typeof dodgeballCountdownTimer !== 'number' || dodgeballCountdownTimer <= -0.7)
        ? ''
        : (dodgeballCountdownTimer > 2.0 ? '3'
            : (dodgeballCountdownTimer > 1.0 ? '2'
                : (dodgeballCountdownTimer > 0.0 ? '1' : 'GO!')));
    _syncDodgeballCountdownCueSFX(activeCue);

    if (typeof document === 'undefined') return;
    const box = document.getElementById('hudDodgeballCountdownBox');
    const text = document.getElementById('hudDodgeballCountdownText');
    const subtext = document.getElementById('hudDodgeballCountdownSubtext');
    if (!box || !text) return;

    if (!isDodgeball) {
        box.classList.add('hidden');
        text.innerText = '';
        if (subtext) subtext.innerText = '';
        const newRoundPrompt = document.getElementById('hudDodgeballNewRoundPrompt');
        if (newRoundPrompt) newRoundPrompt.classList.add('hidden');
        return;
    }

    // Round Over Banner
    if (isRoundOver) {
        box.classList.remove('hidden');
        const roundTextClass = "font-black text-[3.375rem] md:text-[5.4rem] tracking-wider text-white dodgeball-countdown-text";
        const subtextClass = "text-xl md:text-2xl font-black uppercase tracking-widest mt-3 text-white dodgeball-countdown-text";

        if (dodgeballRoundWinner === 1) {
            text.innerText = "ROUND WON!";
            text.className = roundTextClass;
            if (subtext) {
                subtext.innerText = "Team 1 Victory";
                subtext.className = subtextClass;
            }
        } else if (dodgeballRoundWinner === 2) {
            text.innerText = "ROUND LOST!";
            text.className = roundTextClass;
            if (subtext) {
                subtext.innerText = "Team 2 Victory";
                subtext.className = subtextClass;
            }
        } else {
            text.innerText = "ROUND OVER";
            text.className = roundTextClass;
            if (subtext) {
                subtext.innerText = "";
                subtext.className = subtextClass;
            }
        }

        const newRoundPrompt = document.getElementById('hudDodgeballNewRoundPrompt');
        if (newRoundPrompt) {
            if (typeof isDodgeballNewRoundReady !== 'undefined' && isDodgeballNewRoundReady) {
                const isCtrl = _isDodgeballControllerDetected();
                _syncDodgeballPromptContent(
                    newRoundPrompt,
                    isCtrl,
                    'New',
                    'to start a new round',
                    'dodgeball-control-prompt text-2xl md:text-3xl font-black tracking-wide text-white mt-6',
                    'dodgeball-control-prompt-pad text-2xl md:text-3xl font-black tracking-wide text-white mt-6'
                );
                newRoundPrompt.classList.remove('hidden');
            } else {
                newRoundPrompt.classList.add('hidden');
            }
        }
        return;
    }

    const newRoundPrompt = document.getElementById('hudDodgeballNewRoundPrompt');
    if (newRoundPrompt) newRoundPrompt.classList.add('hidden');

    // Active Countdown: "3, 2, 1... GO!"
    if (typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer > -0.7) {
        box.classList.remove('hidden');
        if (subtext) subtext.innerText = "";

        if (dodgeballCountdownTimer > 2.0) {
            text.innerText = "3";
            text.className = "font-black text-[5.4rem] md:text-[7.2rem] tracking-wider text-white dodgeball-countdown-text";
        } else if (dodgeballCountdownTimer > 1.0) {
            text.innerText = "2";
            text.className = "font-black text-[5.4rem] md:text-[7.2rem] tracking-wider text-white dodgeball-countdown-text";
        } else if (dodgeballCountdownTimer > 0.0) {
            text.innerText = "1";
            text.className = "font-black text-[5.4rem] md:text-[7.2rem] tracking-wider text-white dodgeball-countdown-text";
        } else {
            text.innerText = "GO!";
            text.className = "font-black text-[5.4rem] md:text-[7.2rem] tracking-widest text-white dodgeball-countdown-text";
        }
        return;
    }

    // Hidden during normal combat
    box.classList.add('hidden');
}

if (typeof DODGEBALL_PROMPT_FLASH_INTERVAL === 'undefined') globalThis.DODGEBALL_PROMPT_FLASH_INTERVAL = 0.7; // Prompt flashes every 0.7 seconds
isDodgeballControlPromptVisible = false;
dodgeballPromptFlashTimer = 0.0;

/**
 * Update the screen-space flashing "Click to control a bot" death prompt in Dodgeball mode.
 * "When dying, there will be medium sized plain white text with a thin black outline that flashes every .7 seconds that reads : "Click to control a bot"."
 */
function updateDodgeballControlPrompt(dt) {
    if (typeof currentMode !== 'undefined' && currentMode !== 'DODGEBALL') {
        isDodgeballControlPromptVisible = false;
        dodgeballPromptFlashTimer = 0.0;
        if (typeof globalThis !== 'undefined') {
            globalThis.isDodgeballControlPromptVisible = false;
            globalThis.dodgeballPromptFlashTimer = 0.0;
        }
        if (typeof window !== 'undefined') {
            window.isDodgeballControlPromptVisible = false;
            window.dodgeballPromptFlashTimer = 0.0;
        }
        if (typeof document !== 'undefined') {
            const promptBox = document.getElementById('hudDodgeballControlPrompt');
            if (promptBox) promptBox.classList.add('hidden');
        }
        return;
    }

    // Must not be game over, round over, or active initial countdown
    if ((typeof isGameOver !== 'undefined' && isGameOver) ||
        (typeof dodgeballRoundOverTimer === 'number' && dodgeballRoundOverTimer > 0) ||
        (typeof dodgeballCountdownTimer === 'number' && dodgeballCountdownTimer > 0)) {
        isDodgeballControlPromptVisible = false;
        dodgeballPromptFlashTimer = 0.0;
        if (typeof globalThis !== 'undefined') {
            globalThis.isDodgeballControlPromptVisible = false;
            globalThis.dodgeballPromptFlashTimer = 0.0;
        }
        if (typeof window !== 'undefined') {
            window.isDodgeballControlPromptVisible = false;
            window.dodgeballPromptFlashTimer = 0.0;
        }
        if (typeof document !== 'undefined') {
            const promptBox = document.getElementById('hudDodgeballControlPrompt');
            if (promptBox) promptBox.classList.add('hidden');
        }
        return;
    }

    // Active only when player is dead and has alive teammate bots
    const isDead = Boolean(typeof player !== 'undefined' && player && player.isDead);
    let hasLiveTeammate = false;
    if (isDead) {
        const playerTeam = (player.jerseyTeam || player.team || 1);
        const list = (typeof entities !== 'undefined') ? entities : [];
        for (let i = 0; i < list.length; i++) {
            const ent = list[i];
            if (!ent || ent.isDead || ent.isPlayer) continue;
            if ((ent.jerseyTeam || ent.team) === playerTeam) {
                hasLiveTeammate = true;
                break;
            }
        }
    }

    if (isDead && hasLiveTeammate) {
        dodgeballPromptFlashTimer += (typeof dt === 'number' ? dt : 0.016);
        isDodgeballControlPromptVisible = true;
        if (typeof globalThis !== 'undefined') {
            globalThis.isDodgeballControlPromptVisible = true;
            globalThis.dodgeballPromptFlashTimer = dodgeballPromptFlashTimer;
        }
        if (typeof window !== 'undefined') {
            window.isDodgeballControlPromptVisible = true;
            window.dodgeballPromptFlashTimer = dodgeballPromptFlashTimer;
        }
        if (typeof document !== 'undefined') {
            const promptBox = document.getElementById('hudDodgeballControlPrompt');
            const promptTextEl = document.getElementById('hudDodgeballControlPromptText');
            if (promptTextEl) {
                _syncDodgeballPromptContent(
                    promptTextEl,
                    _isDodgeballControllerDetected(),
                    'Ctrl',
                    'to control a bot',
                    'dodgeball-control-prompt text-2xl md:text-3xl font-black tracking-wide text-white',
                    'dodgeball-control-prompt-pad text-2xl md:text-3xl font-black tracking-wide text-white'
                );
            }
            if (promptBox) {
                promptBox.classList.remove('hidden');
            }
        }
    } else {
        isDodgeballControlPromptVisible = false;
        dodgeballPromptFlashTimer = 0.0;
        if (typeof globalThis !== 'undefined') {
            globalThis.isDodgeballControlPromptVisible = false;
            globalThis.dodgeballPromptFlashTimer = 0.0;
        }
        if (typeof window !== 'undefined') {
            window.isDodgeballControlPromptVisible = false;
            window.dodgeballPromptFlashTimer = 0.0;
        }
        if (typeof document !== 'undefined') {
            const promptBox = document.getElementById('hudDodgeballControlPrompt');
            if (promptBox) {
                promptBox.classList.add('hidden');
            }
        }
    }
}

/**
 * DODGEBALL MODE ONLY: When dead, left click to control a random bot on your team.
 * After taking control:
 * - 1 second invincibility (invulnTimer = 1.0)
 * - Camera smoothly pans to the position of the bot that the player is now in control of
 * - Returns the newly controlled whale, or null if transfer could not occur.
 */
function controlRandomTeammateBot() {
    if (typeof currentMode !== 'undefined' && currentMode !== 'DODGEBALL') return null;
    if (typeof isGameOver !== 'undefined' && isGameOver) return null;
    if (typeof dodgeballRoundOverTimer === 'number' && dodgeballRoundOverTimer > 0) return null;
    if (typeof player === 'undefined' || !player || !player.isDead) return null;

    const playerTeam = (player.jerseyTeam || player.team || 1);
    const list = (typeof entities !== 'undefined') ? entities : [];
    const candidates = [];

    for (let i = 0; i < list.length; i++) {
        const ent = list[i];
        if (!ent || ent.isDead || ent.isPlayer) continue;
        const t = ent.jerseyTeam || ent.team;
        if (t === playerTeam) {
            candidates.push(ent);
        }
    }

    if (candidates.length === 0) return null;

    // Pick a random living teammate bot
    const chosenBot = candidates[Math.floor(Math.random() * candidates.length)];

    // Clean up old dead player reference
    const oldPlayer = player;
    if (oldPlayer) {
        oldPlayer.isPlayer = false;
        const oldIdx = list.indexOf(oldPlayer);
        if (oldIdx !== -1) {
            list.splice(oldIdx, 1);
        }
    }

    // Configure chosen bot as the active player
    chosenBot.isPlayer = true;
    chosenBot.aiRole = 'PLAYER';
    chosenBot.isDodgeballAI = false;
    chosenBot.aiTarget = null;
    chosenBot.eyeTarget = null;
    chosenBot._dbRetrievalTarget = null;
    chosenBot._dbOffenseTarget = null;
    chosenBot._dbOffenseState = null;
    chosenBot.isDashing = false;
    chosenBot.isBoosting = false;
    chosenBot.isRetracting = false;
    chosenBot.dashWindupTimer = 0;
    chosenBot.retractWindupTimer = 0;
    chosenBot.lmbDashBufferTimer = 0;
    chosenBot.rmbDashBufferTimer = 0;
    chosenBot.requireNewClickToThrow = true;
    chosenBot.justRespawned = false; // Essential: camera does not snap, pans smoothly

    // Invincibility for 1 second
    chosenBot.invulnTimer = 1.0;
    chosenBot.dodgeballPossessInvulnTimer = 1.0;

    // Smooth camera panning timer (1 second transition)
    dodgeballCameraPanTimer = 1.0;
    if (typeof window !== 'undefined') window.dodgeballCameraPanTimer = 1.0;
    if (typeof globalThis !== 'undefined') globalThis.dodgeballCameraPanTimer = 1.0;

    // Reset click/dash inputs so click doesn't trigger immediate dash/throw
    if (typeof isInputDashing !== 'undefined') isInputDashing = false;
    if (typeof isInputRetracting !== 'undefined') isInputRetracting = false;

    // Clear severed head ragdoll tracking
    if (typeof playerHeadRagdoll !== 'undefined') playerHeadRagdoll = null;

    // Assign global player reference
    player = chosenBot;
    if (typeof window !== 'undefined') window.player = chosenBot;
    if (typeof globalThis !== 'undefined') globalThis.player = chosenBot;

    // Audio feedback
    if (typeof sfx !== 'undefined' && sfx) {
        if (typeof sfx.playRespawn === 'function') sfx.playRespawn();
        else if (typeof sfx.playDash === 'function') sfx.playDash();
    }

    // Immediately update HUD & prompt
    isDodgeballControlPromptVisible = false;
    dodgeballPromptFlashTimer = 0.0;
    if (typeof globalThis !== 'undefined') {
        globalThis.isDodgeballControlPromptVisible = false;
        globalThis.dodgeballPromptFlashTimer = 0.0;
    }
    if (typeof window !== 'undefined') {
        window.isDodgeballControlPromptVisible = false;
        window.dodgeballPromptFlashTimer = 0.0;
    }
    if (typeof document !== 'undefined') {
        const promptBox = document.getElementById('hudDodgeballControlPrompt');
        if (promptBox) promptBox.classList.add('hidden');
    }

    updateDodgeballWhalesHUD();

    return chosenBot;
}

/**
 * Record an eliminated whale on its team's LIFO stack
 */
