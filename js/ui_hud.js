/**
 * js/ui_hud.js
 * Screen-space XP bar and Leaderboard/Mode Telemetry HUD updaters.
 */

let _lastLeaderboardKey = '';
let _lastRenderedMissionSec = -1;
let _lastRenderedHarvestLive = -1;
let _lastRenderedHarvestLost = -1;

let _hudXpElCurrent = null;
let _hudXpElNext = null;
let _hudXpElFill = null;
let _lastXpHudKey = '';

function updateXpBarHUD() {
    if (typeof player === 'undefined' || !player) return;
    if (!_hudXpElCurrent || !_hudXpElCurrent.isConnected) {
        _hudXpElCurrent = document.getElementById('hudXpLevelCurrent');
        _hudXpElNext = document.getElementById('hudXpLevelNext');
        _hudXpElFill = document.getElementById('hudXpBarFill');
    }
    const elCurrent = _hudXpElCurrent;
    const elNext = _hudXpElNext;
    const elFill = _hudXpElFill;
    if (!elCurrent || !elNext || !elFill) return;

    const isSquidPlayer = Boolean(player.isSquid);
    const needed = (typeof player.getXpForNextLevel === 'function') ? player.getXpForNextLevel() : 10;
    const curXp = isSquidPlayer ? 0 : (player.xp || 0);
    const targetLen = Math.floor(player.maxTargetSegments || 8);
    const hasMissingSegments = (player.nodes && (player.nodes.length < targetLen)) ? 1 : 0;
    const pct = isSquidPlayer ? 0 : (player.level >= 20 ? 100 : Math.min(100, Math.max(0, (curXp / needed) * 100)));
    const pctTenths = Math.round(pct * 10);
    const key = `${isSquidPlayer ? 1 : 0}|${player.level}|${pctTenths}|${hasMissingSegments}`;
    if (key === _lastXpHudKey) return;
    _lastXpHudKey = key;

    elCurrent.innerText = `Lv ${player.level}`;
    elNext.innerText = (isSquidPlayer || player.level >= 20) ? 'MAX' : `Lv ${player.level + 1}`;
    elFill.style.width = (pctTenths * 0.1) + '%';
    elFill.style.opacity = hasMissingSegments ? '0.65' : '1.0';
}

function updateLeaderboard() {
    if (typeof hudInvulnBadge !== 'undefined' && hudInvulnBadge && typeof player !== 'undefined' && player) {
        if (player.invulnTimer > 0) {
            hudInvulnBadge.classList.remove('hidden');
        } else {
            hudInvulnBadge.classList.add('hidden');
        }
    }

    const gameContent = (typeof hudGameDataContent !== 'undefined' && hudGameDataContent) 
        ? hudGameDataContent 
        : document.getElementById('hudGameDataContent');
    if (!gameContent) return;

    if (currentMode === 'FFA') {
        let liveBots = 0;
        for (let i = 0; i < entities.length; i++) {
            const e = entities[i];
            if (!e.isDead && !e.isPlayer) liveBots++;
        }
        const kills = player ? (player.kills || 0) : 0;
        const level = player ? (player.level || 1) : 1;
        const dirtyKey = `FFA|${liveBots}|${kills}|${level}`;
        if (dirtyKey === _lastLeaderboardKey) return;
        _lastLeaderboardKey = dirtyKey;

        if (typeof hudModeTag !== 'undefined' && hudModeTag) hudModeTag.innerText = "Free For All";
        gameContent.innerHTML = `
            <div class="flex justify-between items-center py-0.5">
                <span class="text-gray-500 font-semibold">Bots Active:</span>
                <span class="font-mono font-bold text-blue-600">${liveBots}</span>
            </div>
            <div class="flex justify-between items-center py-0.5">
                <span class="text-gray-500 font-semibold">Your Kills:</span>
                <span class="font-mono font-bold text-emerald-600">${kills}</span>
            </div>
            <div class="flex justify-between items-center py-0.5">
                <span class="text-gray-500 font-semibold">Your Level:</span>
                <span class="font-mono font-bold text-indigo-600">Lv ${level}</span>
            </div>
        `;
    } else if (currentMode === 'TDM' || currentMode === 'DODGEBALL') {
        let blueAllies = 0, redEnemies = 0;
        for (let i = 0; i < entities.length; i++) {
            const e = entities[i];
            if (!e.isDead) {
                if (e.team === 1) blueAllies++;
                else if (e.team === 2) redEnemies++;
            }
        }
        const kills = player ? (player.kills || 0) : 0;
        const dirtyKey = `${currentMode}|${blueAllies}|${redEnemies}|${kills}`;
        if (dirtyKey === _lastLeaderboardKey) return;
        _lastLeaderboardKey = dirtyKey;

        if (typeof hudModeTag !== 'undefined' && hudModeTag) {
            hudModeTag.innerText = (currentMode === 'DODGEBALL') ? "Dodgeball Arena" : "Team Deathmatch";
        }
        gameContent.innerHTML = `
            <div class="flex justify-between items-center py-0.5">
                <span class="text-sky-600 font-bold">Blue Allies:</span>
                <span class="font-mono font-bold text-sky-600">${blueAllies} Alive</span>
            </div>
            <div class="flex justify-between items-center py-0.5">
                <span class="text-rose-600 font-bold">Red Rivals:</span>
                <span class="font-mono font-bold text-rose-600">${redEnemies} Alive</span>
            </div>
            <div class="flex justify-between items-center py-0.5">
                <span class="text-gray-500 font-semibold">Your Kills:</span>
                <span class="font-mono font-bold text-emerald-600">${kills}</span>
            </div>
        `;
        if (currentMode === 'DODGEBALL' && typeof updateDodgeballWhalesHUD === 'function') {
            updateDodgeballWhalesHUD();
        }
    } else if (currentMode === 'ROBO') {
        let liveMotherships = 0;
        let liveRobos = 0;
        const allMotherships = [];
        for (let i = 0; i < entities.length; i++) {
            const e = entities[i];
            if (e.isMothership && !e.isManual) {
                allMotherships.push(e);
                if (!e.isDead) liveMotherships++;
            } else if (e.isRobo && !e.isDead) {
                liveRobos++;
            }
        }
        const m = Math.floor(missionClock / 60);
        const s = Math.floor(missionClock % 60);
        const clockStr = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
        const msHpSignature = allMotherships.map(ms => ms.isDead ? 'D' : ms.health).join(',');
        const dirtyKey = `ROBO|${liveMotherships}|${clockStr}|${liveRobos}|${msHpSignature}`;
        if (dirtyKey === _lastLeaderboardKey) return;
        _lastLeaderboardKey = dirtyKey;

        if (typeof hudModeTag !== 'undefined' && hudModeTag) hudModeTag.innerText = "Mothership Hunt";
        if (typeof hudMothershipFleetStatus !== 'undefined' && hudMothershipFleetStatus) {
            hudMothershipFleetStatus.innerText = `Motherships: ${liveMotherships} / 3 Remaining`;
        }

        let msRows = '';
        allMotherships.forEach((ms, idx) => {
            const name = `Mothership ${idx + 1}`;
            if (ms.isDead) {
                msRows += `
                    <div class="flex justify-between items-center py-0.5 text-[10px]">
                        <span class="text-gray-400 line-through">${name}</span>
                        <span class="text-rose-500 font-bold">DESTROYED</span>
                    </div>
                `;
            } else {
                const hpPct = Math.round((ms.health / 100) * 100);
                msRows += `
                    <div class="flex justify-between items-center py-0.5 text-[10px]">
                        <span class="text-rose-400 font-bold">${name}</span>
                        <span class="font-mono font-bold text-amber-400">${ms.health} HP (${hpPct}%)</span>
                    </div>
                `;
            }
        });

        gameContent.innerHTML = `
            <div class="flex justify-between items-center py-0.5 border-b border-gray-300/40 pb-1">
                <span class="text-gray-500 font-semibold">Mission Time:</span>
                <span class="font-mono font-bold text-rose-500">${clockStr}</span>
            </div>
            <div class="py-1">
                <div class="text-[10px] uppercase tracking-wider text-gray-500 font-black mb-1">Motherships (${liveMotherships}/3):</div>
                ${msRows}
            </div>
            <div class="flex justify-between items-center pt-1 border-t border-gray-300/40 text-[10px]">
                <span class="text-gray-500 font-semibold">Robowhales Active:</span>
                <span class="font-mono font-bold text-sky-600">${liveRobos}</span>
            </div>
        `;
    } else if (currentMode === 'INFECTION') {
        let liveSurvivors = 0, liveInfected = 0;
        for (let i = 0; i < entities.length; i++) {
            const e = entities[i];
            if (!e.isDead) {
                if (e.isZombie || e.isTransforming) liveInfected++;
                else if (!e.isRobo) liveSurvivors++;
            }
        }
        const roundDuration = (typeof infectionRoundDuration !== 'undefined') ? infectionRoundDuration : 120;
        const timeLeft = Math.max(0, roundDuration - (typeof infectionTimerElapsed !== 'undefined' ? infectionTimerElapsed : 0));
        const m = Math.floor(timeLeft / 60);
        const s = Math.floor(timeLeft % 60);
        const clockStr = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
        const isPlayerZombie = Boolean(player && player.isZombie);
        const dirtyKey = `INF|${clockStr}|${liveSurvivors}|${liveInfected}|${isPlayerZombie}`;
        if (dirtyKey === _lastLeaderboardKey) return;
        _lastLeaderboardKey = dirtyKey;

        if (typeof hudModeTag !== 'undefined' && hudModeTag) hudModeTag.innerText = "Infection Outbreak";

        gameContent.innerHTML = `
            <div class="flex justify-between items-center py-0.5 border-b border-gray-300/40 pb-1">
                <span class="text-gray-500 font-semibold">Outbreak Time:</span>
                <span class="font-mono font-bold text-rose-500">${clockStr}</span>
            </div>
            <div class="flex justify-between items-center py-0.5">
                <span class="text-sky-600 font-bold">Survivors:</span>
                <span class="font-mono font-bold text-sky-600">${liveSurvivors} Alive</span>
            </div>
            <div class="flex justify-between items-center py-0.5">
                <span class="text-emerald-600 font-bold">Infected Horde:</span>
                <span class="font-mono font-bold text-emerald-600">${liveInfected} Active</span>
            </div>
            <div class="flex justify-between items-center pt-1 border-t border-gray-300/40">
                <span class="text-gray-500 font-semibold">Your Status:</span>
                <span class="font-bold ${isPlayerZombie ? 'text-emerald-600' : 'text-sky-600'}">
                    ${isPlayerZombie ? 'Zombie' : 'Survivor'}
                </span>
            </div>
        `;
    } else if (currentMode === 'HARVEST') {
        let liveDeposits = 0;
        for (let d = 0; d < mineralDeposits.length; d++) {
            if (!mineralDeposits[d].isDead) liveDeposits++;
        }
        let liveMothership = null;
        let liveRobos = 0;
        for (let i = 0; i < entities.length; i++) {
            const e = entities[i];
            if (e.isMothership && !e.isDead && !e.isManual) liveMothership = e;
            else if (e.isRobo && !e.isDead) liveRobos++;
        }
        const respawnSec = Math.ceil(harvestMothershipRespawnTimer);
        const msHp = liveMothership ? liveMothership.health : 0;
        const dirtyKey = `HARV|${liveDeposits}|${harvestDepositsLost}|${msHp}|${respawnSec}|${harvestMothershipsKilledCount}|${liveRobos}`;
        if (dirtyKey === _lastLeaderboardKey) return;
        _lastLeaderboardKey = dirtyKey;

        if (typeof hudModeTag !== 'undefined' && hudModeTag) hudModeTag.innerText = "Harvest Defense";

        let msStatusHtml = '';
        if (liveMothership) {
            msStatusHtml = `<span class="text-rose-500 font-bold font-mono">Active (${liveMothership.health} HP)</span>`;
        } else if (harvestMothershipRespawnTimer > 0) {
            msStatusHtml = `<span class="text-amber-500 font-bold font-mono">Down (Respawn: ${respawnSec}s)</span>`;
        } else {
            msStatusHtml = `<span class="text-emerald-500 font-bold">Defeated</span>`;
        }

        gameContent.innerHTML = `
            <div class="flex justify-between items-center py-0.5">
                <span class="text-emerald-700 font-bold">Mineral Deposits:</span>
                <span class="font-mono font-bold text-emerald-600">${liveDeposits} / 5 Active</span>
            </div>
            <div class="flex justify-between items-center py-0.5">
                <span class="text-gray-500 font-semibold">Lost Deposits:</span>
                <span class="font-mono font-bold ${harvestDepositsLost >= 2 ? 'text-rose-500 font-black' : (harvestDepositsLost === 1 ? 'text-amber-500' : 'text-gray-600')}">${harvestDepositsLost} / 3 (Defeat at 3)</span>
            </div>
            <div class="flex justify-between items-center py-0.5 border-t border-gray-300/40 pt-1">
                <span class="text-gray-500 font-semibold">Mothership:</span>
                ${msStatusHtml}
            </div>
            <div class="flex justify-between items-center py-0.5">
                <span class="text-gray-500 font-semibold">Motherships Defeated:</span>
                <span class="font-mono font-bold text-emerald-600">${harvestMothershipsKilledCount}</span>
            </div>
            <div class="flex justify-between items-center pt-1 border-t border-gray-300/40 text-[10px]">
                <span class="text-gray-500 font-semibold">Robowhales Active:</span>
                <span class="font-mono font-bold text-sky-600">${liveRobos}</span>
            </div>
        `;
    }
}

const CONTROLS_HINT_HOLD_SECONDS = 3.0;
const CONTROLS_HINT_FADE_SECONDS = 1.0;
let _hudControlsBoxEl = null;
let _controlsHintElapsed = -1;
let _controlsHintLastAlpha = -1;

function _getHudControlsBox() {
    if (!_hudControlsBoxEl || _hudControlsBoxEl.isConnected === false) {
        _hudControlsBoxEl = (typeof document !== 'undefined') ? document.getElementById('hudControlsBox') : null;
    }
    return _hudControlsBoxEl;
}

function resetControlsHintForNewMatch() {
    _controlsHintElapsed = 0;
    _controlsHintLastAlpha = 1;
    const box = _getHudControlsBox();
    if (box && box.style) {
        box.style.opacity = '1';
    }
}

function updateControlsHintFade(dt) {
    if (_controlsHintElapsed < 0) return;
    if (typeof mainMenuScreen !== 'undefined' && mainMenuScreen && mainMenuScreen.classList && !mainMenuScreen.classList.contains('hidden')) {
        return;
    }
    const box = _getHudControlsBox();
    if (!box || !box.style) return;

    const totalDuration = CONTROLS_HINT_HOLD_SECONDS + CONTROLS_HINT_FADE_SECONDS;
    if (_controlsHintElapsed >= totalDuration) return;

    _controlsHintElapsed += Math.max(0, dt || 0);
    let alpha = 1;
    if (_controlsHintElapsed > CONTROLS_HINT_HOLD_SECONDS) {
        const fadeProgress = (_controlsHintElapsed - CONTROLS_HINT_HOLD_SECONDS) / CONTROLS_HINT_FADE_SECONDS;
        alpha = Math.max(0, 1 - fadeProgress);
    }
    const rounded = (alpha <= 0.001) ? 0 : Math.round(alpha * 1000) / 1000;
    if (rounded !== _controlsHintLastAlpha) {
        _controlsHintLastAlpha = rounded;
        box.style.opacity = String(rounded);
    }
}
