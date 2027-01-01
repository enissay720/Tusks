const _f1 = v => v.toFixed(1);
const _f2 = v => v.toFixed(2);
const _fPct = v => Math.round(v * 100) + "%";
const _fPct1 = v => Math.round(v) + "%";
const _fInt = v => Math.round(v);
const _fSec1 = v => v.toFixed(1) + "s";
const _fSec2 = v => v.toFixed(2) + "s";
const _fSecInt = v => Math.round(v) + "s";
const _fX2 = v => v.toFixed(2) + "x";
const _fX1 = v => v.toFixed(1) + "x";
const _fPx = v => Math.round(v) + "px";
const _bindCheck = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("change", e => {
        fn(e.target.checked);
        if (typeof saveAutoConfig === 'function') saveAutoConfig();
    });
};
const _bindChecks = (pairs) => { for (let i = 0; i < pairs.length; i++) _bindCheck(pairs[i][0], pairs[i][1]); };

let isDraggingSettings = false;
let dragOffsetX = 0;
let dragOffsetY = 0;

function isSettingsOpen() { return !settingsWindow.classList.contains('hidden'); }
function openSettingsMenu() {
    updateSettingsModeGroups();
    if (typeof syncSpawnItemOptions === 'function') syncSpawnItemOptions();
    settingsWindow.classList.remove('hidden');
    if (typeof player !== 'undefined' && player && hudInvulnBadge) {
        hudInvulnBadge.classList.remove('hidden');
    }
}
function closeSettingsMenu() {
    settingsWindow.classList.add('hidden');
    if (hudInvulnBadge) {
        hudInvulnBadge.classList.add('hidden');
    }
}
function toggleSettingsMenu() {
    if (isSettingsOpen()) closeSettingsMenu();
    else openSettingsMenu();
}

btnSettingsToggle.addEventListener('click', toggleSettingsMenu);
const btnMmOpenSettings = document.getElementById('btnMmOpenSettings');
if (btnMmOpenSettings) {
    btnMmOpenSettings.addEventListener('click', () => {
        openSettingsMenu();
    });
}
closeSettingsBtn.addEventListener('click', closeSettingsMenu);
closeSettingsX.addEventListener('click', closeSettingsMenu);

settingsHeader.addEventListener('mousedown', (e) => {
    isDraggingSettings = true;
    dragOffsetX = e.clientX - settingsWindow.offsetLeft;
    dragOffsetY = e.clientY - settingsWindow.offsetTop;
});
window.addEventListener('mousemove', (e) => {
    if (isDraggingSettings) {
        let newX = Math.max(0, Math.min(window.innerWidth - 80, e.clientX - dragOffsetX));
        let newY = Math.max(0, Math.min(window.innerHeight - 80, e.clientY - dragOffsetY));
        settingsWindow.style.left = newX + 'px';
        settingsWindow.style.top = newY + 'px';
    }
});
window.addEventListener('mouseup', () => { isDraggingSettings = false; });

// Unified 11-Tab Navigation (including Movement, Sound, FX & Shaders, and Performance)
const allTabIds = ['Physics', 'Movement', 'Ragdolls', 'Particles', 'Spawn', 'Combat', 'Cosmetics', 'Modes', 'Sound', 'FxShaders', 'Performance'];
function activateSettingsTab(tabId) {
    const btn = document.getElementById('tabBtn' + tabId);
    const content = document.getElementById('tabContent' + tabId);
    if (!btn || !content) return;
    allTabIds.forEach(otherId => {
        const b = document.getElementById('tabBtn' + otherId);
        const c = document.getElementById('tabContent' + otherId);
        if (b && c) {
            b.classList.remove('active');
            b.classList.add('text-gray-500');
            c.classList.add('hidden');
        }
    });
    btn.classList.add('active');
    btn.classList.remove('text-gray-500');
    content.classList.remove('hidden');
    if (tabId === 'Cosmetics' && typeof updateCosmeticsTabState === 'function') {
        updateCosmeticsTabState();
    }
}
allTabIds.forEach(tabId => {
    const btn = document.getElementById('tabBtn' + tabId);
    const content = document.getElementById('tabContent' + tabId);
    if (btn && content) {
        btn.addEventListener('click', () => activateSettingsTab(tabId));
    }
});

function lightenColor(color, percent) {
    if (color.startsWith('#')) {
        let num = parseInt(color.slice(1), 16);
        let r = Math.min(255, Math.floor((num >> 16) + (255 - (num >> 16)) * percent));
        let g = Math.min(255, Math.floor(((num >> 8) & 0x00FF) + (255 - ((num >> 8) & 0x00FF)) * percent));
        let b = Math.min(255, Math.floor((num & 0x0000FF) + (255 - (num & 0x0000FF)) * percent));
        return `rgb(${r},${g},${b})`;
    }
    return color;
}

function bindAdvSlider(id, valId, setter, formatter) {
    const el = document.getElementById(id);
    const vEl = document.getElementById(valId);
    if (!el || !vEl) return;
    el.addEventListener('input', (e) => {
        const v = parseFloat(e.target.value);
        setter(v);
        vEl.innerText = formatter(v);
        if (typeof saveAutoConfig === 'function') saveAutoConfig();
    });
}

function refreshAllLiveEntitiesStats() {
    for (let ent of entities) {
        if (!ent.isDead) {
            if (ent.isMothership) {
                ent.speedMulti = advMothershipSpeed;
                ent.maxTotalRobosSpawned = advMothershipActiveCap;
            } else {
                ent.segmentDist = advSegmentSpacing;
                ent.updateStats(false);
            }
            if (ent.isPlayer) {
                ent.maxReinforcements = advMaxReinforce;
                ent.reinforcements = Math.min(ent.reinforcements, ent.maxReinforcements);
                updateReinforcementHUD();
            }
        }
    }
}

// Bind Sliders & Cheats directly
[
    { id: 'btnCheatSetLv1', lv: 1 },
    { id: 'btnCheatSetLv5', lv: 5 },
    { id: 'btnCheatSetLv10', lv: 10 },
    { id: 'btnCheatSetLv15', lv: 15 },
    { id: 'btnCheatSetLv20', lv: 20 }
].forEach(({ id, lv }) => {
    const el = document.getElementById(id);
    if (el) {
        el.addEventListener('click', () => {
            if (player && !player.isDead) player.setLevel(lv, true);
        });
    }
});
document.getElementById('btnCheatInvincible').addEventListener('click', () => {
    cheatInvincible = !cheatInvincible;
    const btn = document.getElementById('btnCheatInvincible');
    btn.innerText = `God Mode: ${cheatInvincible ? 'ON' : 'OFF'}`;
    btn.className = cheatInvincible 
        ? "stone-btn-amber w-full py-1.5 px-2 text-center"
        : "stone-btn w-full py-1.5 px-2 text-center";
});
document.getElementById('btnCheatInfDash').addEventListener('click', () => {
    cheatInfiniteDashes = !cheatInfiniteDashes;
    const btn = document.getElementById('btnCheatInfDash');
    btn.innerText = `Infinite Dashes: ${cheatInfiniteDashes ? 'ON' : 'OFF'}`;
    btn.className = cheatInfiniteDashes
        ? "stone-btn-amber w-full py-1.5 px-2 text-center"
        : "stone-btn w-full py-1.5 px-2 text-center";
});
document.getElementById('btnCheatReinforce').addEventListener('click', () => {
    if (player) {
        player.reinforcements = player.maxReinforcements;
        updateReinforcementHUD();
    }
});

bindAdvSlider('slSpeed', 'valSpeed', v => globalBaseSpeed = v, _f1);
bindAdvSlider('slFriction', 'valFriction', v => globalFriction = v, _f2);
bindAdvSlider('slBounce', 'valBounce', v => globalBounce = v, _f1);

const elSelControlMode = document.getElementById('selControlMode');
if (elSelControlMode) {
    elSelControlMode.addEventListener('change', () => {
        if (typeof applyControlMode === 'function') {
            applyControlMode('advanced');
        } else {
            controlMode = 'advanced';
            try {
                if (typeof localStorage !== 'undefined') localStorage.setItem('narwhale_control_mode', 'advanced');
            } catch (err) {}
        }
    });
}
bindAdvSlider('slAdvSwimStrafe', 'valAdvSwimStrafe', v => advSwimStrafeMulti = v, _fX2);
bindAdvSlider('slAdvSwimBacktrack', 'valAdvSwimBacktrack', v => advSwimBacktrackMulti = v, _fX2);
bindAdvSlider('slAdvDashStrafe', 'valAdvDashStrafe', v => advDashStrafeMulti = v, _fX2);
bindAdvSlider('slAdvDashBacktrack', 'valAdvDashBacktrack', v => advDashBacktrackMulti = v, _fX2);

const elCbControllerCursor = document.getElementById('cbControllerCursor');
if (elCbControllerCursor) {
    elCbControllerCursor.addEventListener('change', (e) => {
        controllerCursorEnabled = Boolean(e.target.checked);
    });
}
const elCbLeftStickArrow = document.getElementById('cbLeftStickArrow');
if (elCbLeftStickArrow) {
    elCbLeftStickArrow.addEventListener('change', (e) => {
        leftStickArrowEnabled = Boolean(e.target.checked);
    });
}
const elCbCustomMouseCursor = document.getElementById('cbCustomMouseCursor');
if (elCbCustomMouseCursor) {
    elCbCustomMouseCursor.addEventListener('change', (e) => {
        customMouseCursorEnabled = Boolean(e.target.checked);
    });
}
bindAdvSlider('slMouseAimIdleTimeout', 'valMouseAimIdleTimeout', v => mouseAimIdleTimeout = v, v => v.toFixed(3) + 's');
bindAdvSlider('slMouseAimIdleTimeoutDb', 'valMouseAimIdleTimeoutDb', v => mouseAimIdleTimeoutDodgeball = v, _fSec2);
bindAdvSlider('slMouseIdleDelay', 'valMouseIdleDelay', v => mouseIdleDelaySec = v, _fSec2);
bindAdvSlider('slMouseFadeOut', 'valMouseFadeOut', v => mouseFadeOutSec = v, _fSec2);
bindAdvSlider('slMouseFadeIn', 'valMouseFadeIn', v => mouseFadeInSec = v, _fSec2);
bindAdvSlider('slMouseClickDarken', 'valMouseClickDarken', v => mouseClickDarkenFactor = v, _fX2);
bindAdvSlider('slWasdSmoothRate', 'valWasdSmoothRate', v => wasdSmoothRate = v, v => v.toFixed(1) + '/s');
bindAdvSlider('slGamepadMoveDz', 'valGamepadMoveDz', v => {
    gamepadMoveDeadzone = v;
    if (typeof InputManager !== 'undefined' && InputManager && typeof InputManager.setDeadzones === 'function') {
        InputManager.setDeadzones(gamepadMoveDeadzone, gamepadAimDeadzone);
    }
}, _f2);
bindAdvSlider('slGamepadAimDz', 'valGamepadAimDz', v => {
    gamepadAimDeadzone = v;
    if (typeof InputManager !== 'undefined' && InputManager && typeof InputManager.setDeadzones === 'function') {
        InputManager.setDeadzones(gamepadMoveDeadzone, gamepadAimDeadzone);
    }
}, _f2);

// Tab 1 Advanced Sliders
bindAdvSlider('slAdvCruise', 'valAdvCruise', v => advCruiseSpeed = v, _fInt);
bindAdvSlider('slAdvSwimThrust', 'valAdvSwimThrust', v => advSwimThrust = v, _fInt);
bindAdvSlider('slAdvDashImp', 'valAdvDashImp', v => advDashImpulse = v, _fInt);
bindAdvSlider('slAdvDashThrust', 'valAdvDashThrust', v => advDashThrust = v, _fInt);
bindAdvSlider('slAdvDashDur', 'valAdvDashDur', v => advDashDuration = v, _fSec2);
bindAdvSlider('slAdvStamRegen', 'valAdvStamRegen', v => advStaminaRegen = v, _f2 + '/s');
bindAdvSlider('slAdvRetractBonus', 'valAdvRetractBonus', v => advRetractBonus = v, _fX2);
bindAdvSlider('slLmbDashBuffer', 'valLmbDashBuffer', v => lmbDashBufferDuration = v, _fSec2);
bindAdvSlider('slRmbDashBuffer', 'valRmbDashBuffer', v => rmbDashBufferDuration = v, _fSec2);
bindAdvSlider('slAdvDashSettle', 'valAdvDashSettle', v => { advDashSettleDuration = v; advRetractSettleDuration = v; }, _fSec2);
bindAdvSlider('slAdvSpeedCap', 'valAdvSpeedCap', v => advSpeedCap = v, _fInt);
bindAdvSlider('slAdvTurnNorm', 'valAdvTurnNorm', v => advTurnSpeedNormal = v, _f1);
bindAdvSlider('slAdvTurnDash', 'valAdvTurnDash', v => advTurnSpeedDash = v, _f1);
bindAdvSlider('slAdvSpineBend', 'valAdvSpineBend', v => advMaxSpineBend = v, _f2 + ' rad');
bindAdvSlider('slAdvAggro', 'valAdvAggro', v => advAggroLimit = Math.round(v), _fInt + ' Bots');
bindAdvSlider('slAdvClashStun', 'valAdvClashStun', v => advClashStun = v, _fSec2);
bindAdvSlider('slAdvVisDist', 'valAdvVisDist', v => advVisionDist = v, _fPx);
bindAdvSlider('slAdvVisCone', 'valAdvVisCone', v => advVisionCone = v, v => v >= 360 ? '360° (Omni)' : Math.round(v) + '°');
document.getElementById('cbAiPathfinding').addEventListener('change', (e) => aiPathfindingEnabled = e.target.checked);
bindAdvSlider('slAiLookahead', 'valAiLookahead', v => aiPathLookahead = v, _fPx);

document.getElementById('cbDynamicShadows').addEventListener('change', (e) => dynamicShadowsEnabled = e.target.checked);
document.getElementById('cbPointLightBloom').addEventListener('change', (e) => pointLightBloomEnabled = e.target.checked);
document.getElementById('cbPointLightShadows').addEventListener('change', (e) => dynamicPointLightShadowsEnabled = e.target.checked);
bindAdvSlider('slShadowOpacity', 'valShadowOpacity', v => globalShadowOpacity = v, _fPct);
bindAdvSlider('slLightRadius', 'valLightRadius', v => pointLightRadius = v, _fPx);

document.getElementById('cbBubbleShadow').addEventListener('change', (e) => clashBubbleShadowsEnabled = e.target.checked);
document.getElementById('cbBubblePrematurePop').addEventListener('change', (e) => clashBubblePrematurePopEnabled = e.target.checked);
document.getElementById('cbBubblePopFX').addEventListener('change', (e) => clashBubblePopFXEnabled = e.target.checked);
bindAdvSlider('slBubbleAmount', 'valBubbleAmount', v => clashBubbleAmount = Math.round(v), _fInt);
bindAdvSlider('slBubbleLife', 'valBubbleLife', v => clashBubbleLifetime = v, _fSec1);
bindAdvSlider('slBubbleRise', 'valBubbleRise', v => clashBubbleRiseSpeed = v, _fInt + 'px/s');
bindAdvSlider('slBubbleWobble', 'valBubbleWobble', v => clashBubbleWobble = v, _fInt);

document.getElementById('cbDashBubbles').addEventListener('change', (e) => dashBubblesEnabled = e.target.checked);
bindAdvSlider('slDashBubbleDensity', 'valDashBubbleDensity', v => dashBubbleDensity = v, _fPct1);
bindAdvSlider('slDashBubbleDur', 'valDashBubbleDur', v => dashBubbleDurationRatio = v / 100, _fPct1);
bindAdvSlider('slDashBubblePop', 'valDashBubblePop', v => dashBubblePrematurePopChance = v, _fPct1);

document.getElementById('cbPostDashBubbles').addEventListener('change', (e) => postDashBubblesEnabled = e.target.checked);
bindAdvSlider('slPostDashDur', 'valPostDashDur', v => postDashBubbleDuration = v, _fSec1);
bindAdvSlider('slPostDashRate', 'valPostDashRate', v => postDashBubbleFrequency = v, _f1 + '/s');

document.getElementById('cbDeathBubbles').addEventListener('change', (e) => deathBubblesEnabled = e.target.checked);
bindAdvSlider('slDeathBubbleDur', 'valDeathBubbleDur', v => deathBubbleDuration = v, _fSec1);
bindAdvSlider('slDeathBubbleRate', 'valDeathBubbleRate', v => deathBubbleFrequency = v, _f1 + '/s');
bindAdvSlider('slAdvMaxReinf', 'valAdvMaxReinf', v => { advMaxReinforce = Math.round(v); refreshAllLiveEntitiesStats(); }, _fInt);
bindAdvSlider('slAdvKillsReinf', 'valAdvKillsReinf', v => advKillsPerReinforce = Math.round(v), _fInt);
bindAdvSlider('slAdvReinfLife', 'valAdvReinfLife', v => advReinforceLifespan = v, _fSecInt);

// Tab 2 Ragdolls
document.getElementById('cbRagdoll').addEventListener('change', (e) => ragdollCollisionsOn = e.target.checked);
bindAdvSlider('slRagdollLife', 'valRagdollLife', v => ragdollLifetimeSetting = v, _fSec1);
bindAdvSlider('slRagdollSpin', 'valRagdollSpin', v => ragdollSpinSetting = v, _fX1);
bindAdvSlider('slAdvRagIters', 'valAdvRagIters', v => advRagdollConstraintIters = Math.round(v), _fInt + ' Passes');

const syncSubGibsOpacity = () => {
    const sub = document.getElementById('subGibsToggles');
    if (sub) {
        sub.style.opacity = gibsGlobalEnabled ? '1' : '0.45';
        sub.style.pointerEvents = gibsGlobalEnabled ? 'auto' : 'none';
    }
};
document.getElementById('cbGibsGlobal').addEventListener('change', (e) => {
    gibsGlobalEnabled = e.target.checked;
    syncSubGibsOpacity();
});
document.getElementById('cbGibsPlayer').addEventListener('change', (e) => gibsPlayerEnabled = e.target.checked);
document.getElementById('cbGibsNarwhals').addEventListener('change', (e) => gibsNarwhalsEnabled = e.target.checked);
document.getElementById('cbGibsBosses').addEventListener('change', (e) => gibsBossesEnabled = e.target.checked);
document.getElementById('cbGibsRobos').addEventListener('change', (e) => gibsRobowhalesEnabled = e.target.checked);

// Tab 3 Particles
document.getElementById('cbBloodyEffect').addEventListener('change', (e) => bloodyEffectEnabled = e.target.checked);
document.getElementById('cbBloodCollision').addEventListener('change', (e) => bloodCollisionsOn = e.target.checked);
bindAdvSlider('slBloodAmount', 'valBloodAmount', v => bloodAmountSetting = Math.round(v), _fInt);
bindAdvSlider('slBloodDecay', 'valBloodDecay', v => bloodDecaySetting = v, _fSec1);
document.getElementById('cbElectricEffect').addEventListener('change', (e) => electricEffectEnabled = e.target.checked);
bindAdvSlider('slElectricAmount', 'valElectricAmount', v => electricAmountSetting = Math.round(v), _fInt);
bindAdvSlider('slElectricLife', 'valElectricLife', v => electricLifetimeSetting = v, _fSec1);

// Animated Swooping Sword Slice FX
const elCbSlice = document.getElementById('cbSliceFXEnabled');
if (elCbSlice) elCbSlice.addEventListener('change', (e) => sliceFXEnabled = e.target.checked);
bindAdvSlider('slSliceFXScale', 'valSliceFXScale', v => sliceFXScale = v, _fX1);
bindAdvSlider('slSliceFXDuration', 'valSliceFXDuration', v => sliceFXDuration = v, _fSec2);
bindAdvSlider('slSliceFXWidthScale', 'valSliceFXWidthScale', v => sliceFXWidthScale = v, _fX2);
bindAdvSlider('slSliceFXBaseOpacity', 'valSliceFXBaseOpacity', v => sliceFXBaseOpacity = v, _fPct);
const elCbSliceBlur = document.getElementById('cbSliceFXBlurEnabled');
if (elCbSliceBlur) elCbSliceBlur.addEventListener('change', (e) => sliceFXBlurEnabled = e.target.checked);
bindAdvSlider('slSliceFXBlurAmount', 'valSliceFXBlurAmount', v => sliceFXBlurAmount = v, _fPx);

// Tusk Clash Strike Slash FX
const elCbTuskClash = document.getElementById('cbTuskClashFXEnabled');
if (elCbTuskClash) elCbTuskClash.addEventListener('change', (e) => tuskClashFXEnabled = e.target.checked);
bindAdvSlider('slTuskClashFXDuration', 'valTuskClashFXDuration', v => tuskClashFXDuration = v, _fSec2);
bindAdvSlider('slTuskClashFXLengthScale', 'valTuskClashFXLengthScale', v => tuskClashFXLengthScale = v, _fX2);
bindAdvSlider('slTuskClashFXWidthScale', 'valTuskClashFXWidthScale', v => tuskClashFXWidthScale = v, _fX2);

// Camera & Viewport Parameters (pixi-viewport & GSAP)
bindAdvSlider('slCameraFollowSpeed', 'valCameraFollowSpeed', v => cameraFollowSpeed = v, _f1);
bindAdvSlider('slCameraLookahead', 'valCameraLookahead', v => cameraLookahead = v, _fSec2);
bindAdvSlider('slCameraDeadFollowSpeed', 'valCameraDeadFollowSpeed', v => cameraDeadFollowSpeed = v, _f1);
bindAdvSlider('slCameraDynamicZoomAmount', 'valCameraDynamicZoomAmount', v => cameraDynamicZoomAmount = v, _fX2);
bindAdvSlider('slCameraShakeIntensity', 'valCameraShakeIntensity', v => cameraShakeIntensity = v, _fX1);
const elCbCamZoom = document.getElementById('cbCameraDynamicZoom');
if (elCbCamZoom) elCbCamZoom.addEventListener('change', (e) => cameraDynamicZoomEnabled = e.target.checked);
const elCbCamShake = document.getElementById('cbCameraShakeEnabled');
if (elCbCamShake) elCbCamShake.addEventListener('change', (e) => cameraShakeEnabled = e.target.checked);

// Water Shaders & Refraction (pixi-filters)
const elSelWaterPreset = document.getElementById('selWaterShaderPreset');
if (elSelWaterPreset) elSelWaterPreset.addEventListener('change', (e) => waterShader = e.target.value);
bindAdvSlider('slWaterShaderStrength', 'valWaterShaderStrength', v => waterShaderStrength = v, _fX1);
bindAdvSlider('slWaterWarpStrength', 'valWaterWarpStrength', v => waterWarpStrength = v, _fPct);
const elCbWaterWarp = document.getElementById('cbWaterWarpEnabled');
if (elCbWaterWarp) elCbWaterWarp.addEventListener('change', (e) => waterWarpEnabled = e.target.checked);
const elCbWaterShock = document.getElementById('cbWaterShockwavesEnabled');
if (elCbWaterShock) elCbWaterShock.addEventListener('change', (e) => waterShockwavesEnabled = e.target.checked);
const elCbWaterFilters = document.getElementById('cbWaterFiltersEnabled');
if (elCbWaterFilters) elCbWaterFilters.addEventListener('change', (e) => waterFiltersEnabled = e.target.checked);

// Layer Depth Blur (Single-Pass GLSL)
bindAdvSlider('slEntityBlurAmount', 'valEntityBlurAmount', v => entityBlurAmount = v, _fPct);
bindAdvSlider('slEnvironmentBlurAmount', 'valEnvironmentBlurAmount', v => environmentBlurAmount = v, _fPct);

// Bioluminescent Lighting & Bloom (pixi-filters GlowFilter)
bindAdvSlider('slPointLightBloomStrength', 'valPointLightBloomStrength', v => pointLightBloomStrength = v, _fX2);
const elCbBloom = document.getElementById('cbPointLightBloomEnabled');
if (elCbBloom) elCbBloom.addEventListener('change', (e) => pointLightBloomEnabled = e.target.checked);
const elCbForcefieldGlow = document.getElementById('cbForcefieldGlowEnabled');
if (elCbForcefieldGlow) elCbForcefieldGlow.addEventListener('change', (e) => forcefieldGlowEnabled = e.target.checked);
const elCbAnglerGlow = document.getElementById('cbAnglerBulbGlowEnabled');
if (elCbAnglerGlow) elCbAnglerGlow.addEventListener('change', (e) => anglerBulbGlowEnabled = e.target.checked);
const elCbRoboGlow = document.getElementById('cbRoboBeaconGlowEnabled');
if (elCbRoboGlow) elCbRoboGlow.addEventListener('change', (e) => roboBeaconGlowEnabled = e.target.checked);

// Combat FX & Motion Easing (GSAP)
const elCbElasticRecoil = document.getElementById('cbElasticRecoilEnabled');
if (elCbElasticRecoil) elCbElasticRecoil.addEventListener('change', (e) => elasticRecoilEnabled = e.target.checked);

// GPU Particles & Culling (PixiParticles & pixi-cull)
const elCbGpuParticles = document.getElementById('cbGpuParticlesEnabled');
if (elCbGpuParticles) elCbGpuParticles.addEventListener('change', (e) => gpuParticlesEnabled = e.target.checked);
const elCbCulling = document.getElementById('cbCullingEnabled');
if (elCbCulling) elCbCulling.addEventListener('change', (e) => cullingEnabled = e.target.checked);

// Tab 10 Performance & Frame Rate Cap
const elSelFpsCap = document.getElementById('selFpsCap');
function updatePerfCapReadout() {
    const budgetEl = document.getElementById('perfTargetBudgetMs');
    if (!budgetEl) return;
    const cap = (typeof fpsCap !== 'undefined') ? fpsCap : 120;
    budgetEl.innerText = cap > 0 ? (1000 / cap).toFixed(2) + ' ms' : 'Display Hz';
}
if (elSelFpsCap) {
    elSelFpsCap.addEventListener('change', (e) => {
        const parsed = parseInt(e.target.value, 10);
        fpsCap = Number.isFinite(parsed) && parsed >= 0 ? parsed : 120;
        if (typeof window !== 'undefined') window.fpsCap = fpsCap;
        updatePerfCapReadout();
    });
}
if (typeof window !== 'undefined') window.updatePerfCapReadout = updatePerfCapReadout;
updatePerfCapReadout();

// Ground Silt / Mud Disturbance
const elCbSilt = document.getElementById('cbSiltEnabled');
if (elCbSilt) elCbSilt.addEventListener('change', (e) => siltDisturbanceEnabled = e.target.checked);
const elCbSiltDashStart = document.getElementById('cbSiltDashStart');
if (elCbSiltDashStart) elCbSiltDashStart.addEventListener('change', (e) => siltTriggerDashStart = e.target.checked);
const elCbSiltDashEnd = document.getElementById('cbSiltDashEnd');
if (elCbSiltDashEnd) elCbSiltDashEnd.addEventListener('change', (e) => siltTriggerDashEnd = e.target.checked);
const elCbSiltSharpTurn = document.getElementById('cbSiltSharpTurn');
if (elCbSiltSharpTurn) elCbSiltSharpTurn.addEventListener('change', (e) => siltTriggerSharpTurn = e.target.checked);
const elCbSiltRagdollFloor = document.getElementById('cbSiltRagdollFloor');
if (elCbSiltRagdollFloor) elCbSiltRagdollFloor.addEventListener('change', (e) => siltTriggerRagdollFloor = e.target.checked);

bindAdvSlider('slSiltAmount', 'valSiltAmount', v => siltAmount = Math.round(v), _fInt);
bindAdvSlider('slSiltLife', 'valSiltLife', v => siltLifetime = v, _fSec1);
bindAdvSlider('slSiltSize', 'valSiltSize', v => siltBaseSize = Math.round(v), _fPx);
bindAdvSlider('slSiltSpread', 'valSiltSpread', v => siltSpreadSpeed = Math.round(v), _fInt + 'px/s');

// Tab 4 Spawn
const selSpawnEntityEl = document.getElementById('selSpawnEntity');
const spawnEntityLevelWrap = document.getElementById('spawnEntityLevelWrap');
const spawnEntityLevelHeader = document.getElementById('spawnEntityLevelHeader');
const lblSpawnEntityLevel = document.getElementById('lblSpawnEntityLevel');
const slSpawnEntityLevel = document.getElementById('slSpawnEntityLevel');
const valSpawnEntityLevel = document.getElementById('valSpawnEntityLevel');
const btnSpawnNoAIEl = document.getElementById('btnSpawnNoAI');
const spawnWhaleLoadoutWrap = document.getElementById('spawnWhaleLoadoutWrap');
const chkSpawnWhaleTuskEl = document.getElementById('chkSpawnWhaleTusk');
const chkSpawnWhaleArmoredEl = document.getElementById('chkSpawnWhaleArmored');
const selSpawnLeftFlipperEl = document.getElementById('selSpawnLeftFlipper');
const selSpawnRightFlipperEl = document.getElementById('selSpawnRightFlipper');
const LEVEL_SPAWN_TYPES = {
    ffa: 'Whale',
    friendly: 'Whale',
    reinforcement: 'Whale',
    enemy: 'Whale',
    robowhale: 'Whale',
    dodgeball_team1: 'Whale',
    dodgeball_team2: 'Whale',
    zombie: 'Whale',
    squid: 'Squid'
};
const WHALE_LOADOUT_SPAWN_TYPES = {
    ffa: true,
    friendly: true,
    reinforcement: true,
    enemy: true,
    robowhale: true,
    robowhale_t2: true,
    robowhale_t3: true,
    dodgeball_team1: true,
    dodgeball_team2: true,
    zombie: true
};
const NOAI_CAPABLE_SPAWN_TYPES = {
    ffa: true,
    friendly: true,
    reinforcement: true,
    enemy: true,
    robowhale: true,
    robowhale_t2: true,
    robowhale_t3: true,
    mothership: true,
    dodgeball_team1: true,
    dodgeball_team2: true,
    zombie: true,
    squid: true
};
const syncSpawnNoAIButton = () => {
    if (!btnSpawnNoAIEl) return;
    const active = Boolean(typeof placementEntityNoAI !== 'undefined' && placementEntityNoAI);
    if (typeof btnSpawnNoAIEl.setAttribute === 'function') {
        btnSpawnNoAIEl.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
    btnSpawnNoAIEl.textContent = active ? 'No AI: ON' : 'No AI';
    const isHidden = (btnSpawnNoAIEl.classList && btnSpawnNoAIEl.classList.contains('hidden'));
    if (active) {
        btnSpawnNoAIEl.className = 'px-2.5 py-1 rounded-md border border-amber-500 bg-amber-500 text-[10px] font-extrabold text-white uppercase tracking-wide whitespace-nowrap shadow-sm hover:bg-amber-600 transition cursor-pointer';
    } else {
        btnSpawnNoAIEl.className = 'px-2.5 py-1 rounded-md border border-gray-300 bg-white text-[10px] font-extrabold text-gray-700 uppercase tracking-wide whitespace-nowrap hover:bg-gray-100 transition cursor-pointer';
    }
    if (isHidden && btnSpawnNoAIEl.classList) btnSpawnNoAIEl.classList.add('hidden');
};
const _setHiddenSafe = (el, hidden) => {
    if (!el || !el.classList) return;
    if (hidden) el.classList.add('hidden');
    else el.classList.remove('hidden');
};
const syncSpawnEntityLevelVisibility = (entityType) => {
    const kind = LEVEL_SPAWN_TYPES[entityType];
    const hasNoAIToggle = Boolean(NOAI_CAPABLE_SPAWN_TYPES[entityType]);
    const isWhaleLoadout = Boolean(WHALE_LOADOUT_SPAWN_TYPES[entityType]);
    if (spawnEntityLevelWrap) {
        if (kind || hasNoAIToggle) {
            spawnEntityLevelWrap.classList.remove('hidden');
            _setHiddenSafe(spawnEntityLevelHeader, !kind);
            _setHiddenSafe(slSpawnEntityLevel, !kind);
            if (lblSpawnEntityLevel && kind) lblSpawnEntityLevel.innerText = kind + ' Level (1 - 20)';
            _setHiddenSafe(btnSpawnNoAIEl, !hasNoAIToggle);
        } else {
            spawnEntityLevelWrap.classList.add('hidden');
        }
    }
    _setHiddenSafe(spawnWhaleLoadoutWrap, !isWhaleLoadout);
};
if (chkSpawnWhaleTuskEl) {
    chkSpawnWhaleTuskEl.checked = (typeof placementWhaleHasTusk === 'undefined') ? true : Boolean(placementWhaleHasTusk);
    chkSpawnWhaleTuskEl.addEventListener('change', (e) => {
        placementWhaleHasTusk = Boolean(e.target.checked);
    });
}
if (chkSpawnWhaleArmoredEl) {
    chkSpawnWhaleArmoredEl.checked = (typeof placementWhaleArmored === 'undefined') ? false : Boolean(placementWhaleArmored);
    chkSpawnWhaleArmoredEl.addEventListener('change', (e) => {
        placementWhaleArmored = Boolean(e.target.checked);
    });
}
if (selSpawnLeftFlipperEl) {
    selSpawnLeftFlipperEl.addEventListener('change', (e) => {
        placementWhaleLeftItem = e.target.value || 'none';
    });
}
if (selSpawnRightFlipperEl) {
    selSpawnRightFlipperEl.addEventListener('change', (e) => {
        placementWhaleRightItem = e.target.value || 'none';
    });
}
if (btnSpawnNoAIEl) {
    syncSpawnNoAIButton();
    btnSpawnNoAIEl.addEventListener('click', () => {
        placementEntityNoAI = !Boolean(typeof placementEntityNoAI !== 'undefined' && placementEntityNoAI);
        syncSpawnNoAIButton();
    });
}
if (selSpawnEntityEl) {
    syncSpawnEntityLevelVisibility(selSpawnEntityEl.value);
    selSpawnEntityEl.addEventListener('change', (e) => {
        placementEntityType = e.target.value;
        syncSpawnEntityLevelVisibility(placementEntityType);
    });
}
if (slSpawnEntityLevel) {
    slSpawnEntityLevel.addEventListener('input', (e) => {
        const lv = Math.min(20, Math.max(1, Math.round(parseFloat(e.target.value) || 1)));
        placementEntityLevel = lv;
        if (valSpawnEntityLevel) valSpawnEntityLevel.innerText = 'Lv ' + lv;
    });
}
document.getElementById('btnSpawnEntity').addEventListener('click', () => {
    placementEntityType = document.getElementById('selSpawnEntity').value;
    syncSpawnEntityLevelVisibility(placementEntityType);
    if (typeof isDeleteMode !== 'undefined') isDeleteMode = false;
    isPlacementMode = true;
});
const btnDeleteModeEl = document.getElementById('btnDeleteMode');
if (btnDeleteModeEl) {
    btnDeleteModeEl.addEventListener('click', () => {
        if (typeof isDeleteMode !== 'undefined') isDeleteMode = true;
        isPlacementMode = true;
        if (typeof closeSettingsMenu === 'function') closeSettingsMenu();
    });
}

// Tab 4 Spawn — Grabbable Items subsection
const _escapeSpawnOptHtml = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
let _lastSpawnItemsSignature = '';
function _populateFlipperSelect(selEl, registeredItems, sig) {
    if (!selEl || typeof selEl.innerHTML !== 'string') return;
    const expectedCount = registeredItems.length + 1;
    if (sig === selEl._lastLoadoutItemsSig && selEl.options && selEl.options.length === expectedCount) return;
    const prevValue = selEl.value || 'none';
    let hasPrev = (prevValue === 'none');
    let optsHtml = '<option value="none">None</option>';
    for (let i = 0; i < registeredItems.length; i++) {
        const it = registeredItems[i];
        if (!it) continue;
        if (it.id === prevValue) hasPrev = true;
        optsHtml += `<option value="${_escapeSpawnOptHtml(it.id)}">${_escapeSpawnOptHtml(it.label || it.id)}</option>`;
    }
    selEl.innerHTML = optsHtml;
    selEl._lastLoadoutItemsSig = sig;
    selEl.value = hasPrev ? prevValue : 'none';
}

function syncSpawnItemOptions() {
    if (typeof getGrabbableItemTypes !== 'function') return;
    const registeredItems = getGrabbableItemTypes();
    if (!registeredItems || registeredItems.length === 0) return;
    const sig = registeredItems.map(it => `${it.id}|${it.label}|${it.description || ''}`).join(';;');

    const selEl = document.getElementById('selSpawnItem');
    if (selEl && typeof selEl.innerHTML === 'string') {
        if (sig !== _lastSpawnItemsSignature || !selEl.options || selEl.options.length !== registeredItems.length) {
            const prevValue = selEl.value;
            let hasPrev = false;
            selEl.innerHTML = registeredItems
                .map(it => {
                    if (it.id === prevValue) hasPrev = true;
                    const desc = it.description ? ` (${it.description})` : '';
                    return `<option value="${_escapeSpawnOptHtml(it.id)}">${_escapeSpawnOptHtml(it.label + desc)}</option>`;
                })
                .join('');
            _lastSpawnItemsSignature = sig;
            if (hasPrev) {
                selEl.value = prevValue;
            } else if (registeredItems[0]) {
                selEl.value = registeredItems[0].id;
            }
        }
    }

    const leftFlipEl = document.getElementById('selSpawnLeftFlipper');
    const rightFlipEl = document.getElementById('selSpawnRightFlipper');
    _populateFlipperSelect(leftFlipEl, registeredItems, sig);
    _populateFlipperSelect(rightFlipEl, registeredItems, sig);
    if (leftFlipEl && typeof placementWhaleLeftItem === 'string') {
        if (leftFlipEl.value !== placementWhaleLeftItem && Array.from(leftFlipEl.options || []).some(o => o.value === placementWhaleLeftItem)) {
            leftFlipEl.value = placementWhaleLeftItem;
        }
    }
    if (rightFlipEl && typeof placementWhaleRightItem === 'string') {
        if (rightFlipEl.value !== placementWhaleRightItem && Array.from(rightFlipEl.options || []).some(o => o.value === placementWhaleRightItem)) {
            rightFlipEl.value = placementWhaleRightItem;
        }
    }
}
const selSpawnItemEl = document.getElementById('selSpawnItem');
const btnSpawnItemEl = document.getElementById('btnSpawnItem');
syncSpawnItemOptions();
if (btnSpawnItemEl) {
    btnSpawnItemEl.addEventListener('click', () => {
        const activeSel = document.getElementById('selSpawnItem') || selSpawnItemEl;
        placementEntityType = (activeSel && activeSel.value) ? activeSel.value : 'mini_mine';
        syncSpawnEntityLevelVisibility(placementEntityType);
        if (typeof isDeleteMode !== 'undefined') isDeleteMode = false;
        isPlacementMode = true;
        if (typeof closeSettingsMenu === 'function') closeSettingsMenu();
    });
}

// Tab 4 Spawn — Obstacles subsection
const selSpawnObstacleEl = document.getElementById('selSpawnObstacle');
const btnSpawnObstacleEl = document.getElementById('btnSpawnObstacle');
if (btnSpawnObstacleEl) {
    btnSpawnObstacleEl.addEventListener('click', () => {
        const activeSel = document.getElementById('selSpawnObstacle') || selSpawnObstacleEl;
        placementEntityType = (activeSel && activeSel.value) ? activeSel.value : 'obs_test_pillar';
        syncSpawnEntityLevelVisibility(placementEntityType);
        if (typeof isDeleteMode !== 'undefined') isDeleteMode = false;
        isPlacementMode = true;
        if (typeof closeSettingsMenu === 'function') closeSettingsMenu();
    });
}

// Tab 5 Combat
bindAdvSlider('slRespawnTime', 'valRespawnTime', v => playerRespawnDelaySetting = v, _fSec1);
bindAdvSlider('slSliceSpeed', 'valSliceSpeed', v => sliceSpeedThresholdSetting = v, _fInt);
bindAdvSlider('slAdvSliceAngle', 'valAdvSliceAngle', v => advMinSliceAngleDeg = v, _fInt + '°');
bindAdvSlider('slAdvSlowSeg', 'valAdvSlowSeg', v => advSlowPerMissingSeg = v, _fPct);
bindAdvSlider('slAdvIntegrity', 'valAdvIntegrity', v => advIntegrityDeathThreshold = v, _fPct);
bindAdvSlider('slAdvRoboStun', 'valAdvRoboStun', v => advRoboClashStun = v, _fSec2);
bindAdvSlider('slAdvRoboAngler', 'valAdvRoboAngler', v => advRoboAnglerChance = v, _fPct1);
bindAdvSlider('slAdvActiveCap', 'valAdvActiveCap', v => {
    advMothershipActiveCap = Math.round(v);
    advMothershipDronePool = advMothershipActiveCap;
}, _fInt + ' Live');
bindAdvSlider('slAdvSliceDrag', 'valAdvSliceDrag', v => advSliceMomentumPenalty = v / 100, _fPct1);
bindAdvSlider('slAdvProtDur', 'valAdvProtDur', v => advProtectionDuration = v, _fSec2);
bindAdvSlider('slDazedSpeed', 'valDazedSpeed', v => dazedStarOrbitSpeed = v, _fX1);
bindAdvSlider('slDazedScale', 'valDazedScale', v => dazedStarScale = v, _fPx);
bindAdvSlider('slDazedMovePenalty', 'valDazedMovePenalty', v => dazedMovementPenaltyMulti = v, _fX2);
bindAdvSlider('slDazedTurnPenalty', 'valDazedTurnPenalty', v => dazedTurnPenaltyMulti = v, _fX2);
bindAdvSlider('slDazedRegenPenalty', 'valDazedRegenPenalty', v => dazedDashRegenPenaltyMulti = v, _fX2);
document.getElementById('cbAdvProtFlash').addEventListener('change', (e) => advProtectionFlashEnabled = e.target.checked);
const elCbHeadshotDash = document.getElementById('cbHeadshotRequireDash');
if (elCbHeadshotDash) elCbHeadshotDash.addEventListener('change', (e) => headshotRequireDash = e.target.checked);
bindAdvSlider('slRecoilMulti', 'valRecoilMulti', v => combatRecoilMulti = v, _fX1);

// Density & Mass Scaling Slider Bindings
bindAdvSlider('slDensityKnockback', 'valDensityKnockback', v => densityKnockbackMulti = v, _fX1);
bindAdvSlider('slDensityThreshold', 'valDensityThreshold', v => densityDazeBaseThreshold = v, _fInt);
bindAdvSlider('slDensityDazeReduc', 'valDensityDazeReduc', v => densityDazeDurationMulti = v, _fX1);
bindAdvSlider('slDensitySegWeight', 'valDensitySegWeight', v => densitySegmentWeight = v, _fPct);
const cbDensitySysEl = document.getElementById('cbDensitySystem');
if (cbDensitySysEl) {
    cbDensitySysEl.addEventListener('change', (e) => densitySystemEnabled = e.target.checked);
}


bindAdvSlider('slAdvFatalCut', 'valAdvFatalCut', v => advFatalCutPercent = v, _fPct);
bindAdvSlider('slRegrowOrganic', 'valRegrowOrganic', v => advRegrowOrganic = v, _fSec1);
bindAdvSlider('slRegrowRobo', 'valRegrowRobo', v => advRegrowRobo = v, _fSec1);
bindAdvSlider('slRegrowUndead', 'valRegrowUndead', v => advRegrowUndead = v, _fSec1);
bindAdvSlider('slUndeadStumpChance', 'valUndeadStumpChance', v => undeadStumpChance = v, _fPct1);
const cbUndeadIntegEl = document.getElementById('cbUndeadIgnoreIntegrityPenalty');
if (cbUndeadIntegEl) {
    cbUndeadIntegEl.addEventListener('change', (e) => undeadIgnoreIntegrity = e.target.checked);
}

// Faction Mobility & Archetype Modifiers
bindAdvSlider('slOrganicTurnSpeed', 'valOrganicTurnSpeed', v => organicTurnSpeedMulti = v, _fX2);
bindAdvSlider('slOrganicAccel', 'valOrganicAccel', v => organicAccelMulti = v, _fX2);
bindAdvSlider('slOrganicDashTurnLock', 'valOrganicDashTurnLock', v => organicDashTurnLockRatio = v, _fPct);
bindAdvSlider('slOrganicDashTurnLate', 'valOrganicDashTurnLate', v => organicDashTurnLateMulti = v, _fX2);
bindAdvSlider('slRoboTurnSpeed', 'valRoboTurnSpeed', v => roboTurnSpeedMulti = v, _fX2);
bindAdvSlider('slRoboAccel', 'valRoboAccel', v => roboAccelMulti = v, _fX2);
bindAdvSlider('slRoboDashTurnLock', 'valRoboDashTurnLock', v => roboDashTurnLockRatio = v, _fPct);
bindAdvSlider('slRoboDashTurnLate', 'valRoboDashTurnLate', v => roboDashTurnLateMulti = v, _fX2);
bindAdvSlider('slZombieTurnSpeed', 'valZombieTurnSpeed', v => zombieTurnSpeedMulti = v, _fX2);
bindAdvSlider('slZombieAccel', 'valZombieAccel', v => zombieAccelMulti = v, _fX2);
bindAdvSlider('slZombieDashSpeed', 'valZombieDashSpeed', v => zombieDashSpeedMulti = v, _fX2);
bindAdvSlider('slZombieRegen', 'valZombieRegen', v => zombieRegenMulti = v, _fX2);
bindAdvSlider('slZombieDashTurnLock', 'valZombieDashTurnLock', v => zombieDashTurnLockRatio = v, _fPct);
bindAdvSlider('slZombieDashTurnLate', 'valZombieDashTurnLate', v => zombieDashTurnLateMulti = v, _fX2);
bindAdvSlider('slFlankerZombieFightBackTime', 'valFlankerZombieFightBackTime', v => flankerZombieFightBackTime = v, _fSec1);
const cbAiDodgingEl = document.getElementById('cbAiDodging');
if (cbAiDodgingEl) {
    cbAiDodgingEl.addEventListener('change', (e) => aiDodgingEnabled = e.target.checked);
}
bindAdvSlider('slFlankerDodgeChance', 'valFlankerDodgeChance', v => { flankerDodgeChance = v; defaultAiDodgeChance = v; }, _fPct);
bindAdvSlider('slDefaultAiDodgeChance', 'valDefaultAiDodgeChance', v => { defaultAiDodgeChance = v; flankerDodgeChance = v; }, _fPct);
bindAdvSlider('slRoboAiDodgeChance', 'valRoboAiDodgeChance', v => roboAiDodgeChance = v, _fPct);
bindAdvSlider('slAiDashBufferMultiplier', 'valAiDashBufferMultiplier', v => aiDashBufferMultiplier = v, _fPct);
bindAdvSlider('slAdvRegrowOrg', 'valAdvRegrowOrg', v => advRegrowOrganic = v, _fSec2);
bindAdvSlider('slAdvRegrowRobo', 'valAdvRegrowRobo', v => advRegrowRobo = v, _fSec2);
bindAdvSlider('slAdvWoundOrg', 'valAdvWoundOrg', v => advWoundedPenaltyOrg = v, _fPct);
bindAdvSlider('slAdvWoundRobo', 'valAdvWoundRobo', v => advWoundedPenaltyRobo = v, _fPct);
bindAdvSlider('slAdvBaseTusk', 'valAdvBaseTusk', v => { advBaseTuskLen = v; refreshAllLiveEntitiesStats(); }, v => v % 1 === 0 ? Math.round(v) : v.toFixed(1));
bindAdvSlider('slAdvBaseWidth', 'valAdvBaseWidth', v => { advBaseBodyWidth = v; refreshAllLiveEntitiesStats(); }, _f1);
bindAdvSlider('slAdvBaseSegs', 'valAdvBaseSegs', v => { advBaseSegments = v; refreshAllLiveEntitiesStats(); }, _fInt);
bindAdvSlider('slAdvSegSpace', 'valAdvSegSpace', v => { advSegmentSpacing = v; refreshAllLiveEntitiesStats(); }, _f1);
bindAdvSlider('slAdvSpawnInvuln', 'valAdvSpawnInvuln', v => advSpawnInvuln = v, _fSec1);
bindAdvSlider('slAdvSpdLv', 'valAdvSpdLv', v => { advSpeedPerLv = v; refreshAllLiveEntitiesStats(); }, v => (v * 100).toFixed(1) + '%');
bindAdvSlider('slAdvRegenLv', 'valAdvRegenLv', v => { advRegenPerLv = v; refreshAllLiveEntitiesStats(); }, v => (v * 100).toFixed(1) + '%');
bindAdvSlider('slAdvLenLv', 'valAdvLenLv', v => { advLengthPerLv = v; refreshAllLiveEntitiesStats(); }, v => (v * 100).toFixed(1) + '%');
bindAdvSlider('slAdvWidLv', 'valAdvWidLv', v => { advWidthPerLv = v; refreshAllLiveEntitiesStats(); }, v => (v * 100).toFixed(1) + '%');
bindAdvSlider('slAdvTuskLv', 'valAdvTuskLv', v => { advTuskPerLv = v; refreshAllLiveEntitiesStats(); }, v => (v * 100).toFixed(1) + '%');
bindAdvSlider('slAdvCharge2Lv', 'valAdvCharge2Lv', v => { advCharge2Lv = v; refreshAllLiveEntitiesStats(); }, v => 'Lv ' + Math.round(v));
bindAdvSlider('slAdvCharge3Lv', 'valAdvCharge3Lv', v => { advCharge3Lv = v; refreshAllLiveEntitiesStats(); }, v => 'Lv ' + Math.round(v));

bindAdvSlider('slAdvMsHP', 'valAdvMsHP', v => {
    advMothershipHP = Math.round(v);
    for (let e of entities) if (e.isMothership && !e.isDead) { e.maxHealth = advMothershipHP; e.health = Math.min(e.health, e.maxHealth); }
}, _fInt + ' HP');
bindAdvSlider('slAdvMsGrace', 'valAdvMsGrace', v => advMothershipGrace = v, _fSec1);
bindAdvSlider('slAdvMsRecoil', 'valAdvMsRecoil', v => advMothershipRecoil = v, _fInt);
bindAdvSlider('slAdvMsSpeed', 'valAdvMsSpeed', v => { advMothershipSpeed = v; refreshAllLiveEntitiesStats(); }, _fX2);
bindAdvSlider('slAdvMsAlertRad', 'valAdvMsAlertRad', v => advMothershipAlertRad = v, _fPx);
bindAdvSlider('slAdvMsPool', 'valAdvMsPool', v => { advMothershipDronePool = Math.round(v); refreshAllLiveEntitiesStats(); }, _fInt);
bindAdvSlider('slAdvMsEscorts', 'valAdvMsEscorts', v => advMothershipInitEscorts = Math.round(v), _fInt);
bindAdvSlider('slAdvMsUrgent', 'valAdvMsUrgent', v => advMothershipUrgentFab = v, _fSec1);
bindAdvSlider('slAdvMsStd', 'valAdvMsStd', v => advMothershipStdFab = v, _fSec1);
bindAdvSlider('slAdvMissionClock', 'valAdvMissionClock', v => { advMissionDuration = v; if (isMissionActive) missionClock = v; }, _fSecInt);

// Tab 6 Cosmetics
const selPlayerModelEl = document.getElementById('selPlayerModel');
if (selPlayerModelEl) {
    selPlayerModelEl.addEventListener('change', (e) => {
        applyPlayerModel(e.target.value);
    });
}
function updateCosmeticsTabState() {
    const isDodgeball = (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL');
    const selCape = document.getElementById('selPlayerCape');
    const slBotCape = document.getElementById('slBotCapePct');

    if (selCape) {
        selCape.disabled = isDodgeball;
        const container = selCape.parentElement || (typeof selCape.closest === 'function' ? selCape.closest('div') : null) || selCape;
        if (container && container.style) {
            container.style.opacity = isDodgeball ? '0.40' : '1.0';
            container.style.pointerEvents = isDodgeball ? 'none' : '';
            container.style.cursor = isDodgeball ? 'not-allowed' : '';
            container.title = isDodgeball ? 'Body wear is disabled in Dodgeball Mode (jerseys are worn instead)' : '';
        }
    }
    if (slBotCape) {
        slBotCape.disabled = isDodgeball;
        const container = slBotCape.parentElement || (typeof slBotCape.closest === 'function' ? slBotCape.closest('div') : null) || slBotCape;
        if (container && container.style) {
            container.style.opacity = isDodgeball ? '0.40' : '1.0';
            container.style.pointerEvents = isDodgeball ? 'none' : '';
            container.style.cursor = isDodgeball ? 'not-allowed' : '';
            container.title = isDodgeball ? 'AI body wear is disabled in Dodgeball Mode' : '';
        }
    }
}
if (typeof window !== 'undefined') window.updateCosmeticsTabState = updateCosmeticsTabState;

document.getElementById('selPlayerHat').addEventListener('change', (e) => {
    cosmeticsPlayerHat = parseInt(e.target.value, 10);
    if (player && player.visualVariant) player.visualVariant.hatType = cosmeticsPlayerHat;
});
document.getElementById('selPlayerCape').addEventListener('change', (e) => {
    cosmeticsPlayerCape = parseInt(e.target.value, 10);
    if (player && player.visualVariant) {
        player.visualVariant.capeType = (typeof currentMode !== 'undefined' && currentMode === 'DODGEBALL') ? 0 : cosmeticsPlayerCape;
    }
});
document.getElementById('cbCosmDecals').addEventListener('change', (e) => cosmeticsOrganicDecals = e.target.checked);
document.getElementById('cbCosmScars').addEventListener('change', (e) => cosmeticsOrganicScars = e.target.checked);
document.getElementById('cbCosmClothes').addEventListener('change', (e) => cosmeticsOrganicClothes = e.target.checked);
const elCbTuskStaining = document.getElementById('cbTuskStaining');
if (elCbTuskStaining) elCbTuskStaining.addEventListener('change', (e) => tuskStainingEnabled = e.target.checked);
bindAdvSlider('slBotHatPct', 'valBotHatPct', v => cosmeticsBotHatChance = v, _fPct1);
bindAdvSlider('slBotCapePct', 'valBotCapePct', v => cosmeticsBotCapeChance = v, _fPct1);
document.getElementById('cbRagdollKeepCosmetics').addEventListener('change', (e) => ragdollKeepCosmeticsEnabled = e.target.checked);
const cbMechShadingEl = document.getElementById('cbMechanicalSmoothShading');
if (cbMechShadingEl) {
    cbMechShadingEl.addEventListener('change', (e) => mechSmoothShadingEnabled = e.target.checked);
}
const cbInvisibleEl = document.getElementById('cbInvisibleToNpc');
if (cbInvisibleEl) {
    cbInvisibleEl.checked = invisibleToNpcEnabled;
    cbInvisibleEl.addEventListener('change', (e) => invisibleToNpcEnabled = e.target.checked);
}
bindAdvSlider('slInvisibleToNpcAlpha', 'valInvisibleToNpcAlpha', v => invisibleToNpcAlpha = v / 100, _fPct1);

// Tab 7 Modes - Mode Selector (Read-only/locked in 'O' menu) & Mode Rules
const selGMEl = document.getElementById('selGameMode');
if (selGMEl) {
    selGMEl.disabled = true;
}
const selAiDiffEl = document.getElementById('selAiDifficulty');
const mmSelAiDiffEl = document.getElementById('mmSelAiDifficulty');

function updateAiDifficulty(val) {
    aiDifficulty = val;
    if (typeof window !== 'undefined') window.aiDifficulty = val;
    if (selAiDiffEl && selAiDiffEl.value !== val) selAiDiffEl.value = val;
    if (mmSelAiDiffEl && mmSelAiDiffEl.value !== val) mmSelAiDiffEl.value = val;
    if (typeof saveAutoConfig === 'function') saveAutoConfig();
}
if (typeof window !== 'undefined') window.updateAiDifficulty = updateAiDifficulty;

if (selAiDiffEl) {
    selAiDiffEl.value = (typeof aiDifficulty !== 'undefined') ? aiDifficulty : 'advanced';
    selAiDiffEl.addEventListener('change', (e) => {
        updateAiDifficulty(e.target.value);
    });
}
if (mmSelAiDiffEl) {
    mmSelAiDiffEl.value = (typeof aiDifficulty !== 'undefined') ? aiDifficulty : 'advanced';
    mmSelAiDiffEl.addEventListener('change', (e) => {
        updateAiDifficulty(e.target.value);
    });
}
bindAdvSlider('slMineralCount', 'valMineralCount', v => harvestMineralCount = Math.round(v), _fInt);
bindAdvSlider('slMineralHP', 'valMineralHP', v => harvestMineralHP = Math.round(v), _fInt + ' HP');
bindAdvSlider('slHarvestMinLifespan', 'valHarvestMinLifespan', v => harvestReinforceLifespan = v, _fSecInt);
bindAdvSlider('slHarvestMothershipRespawn', 'valHarvestMothershipRespawn', v => harvestMothershipRespawnDelay = v, _fSec1);
const cbReinfLvlEl = document.getElementById('cbReinforceMatchLevel');
if (cbReinfLvlEl) {
    cbReinfLvlEl.addEventListener('change', (e) => reinforceMatchPlayerLevel = e.target.checked);
}
bindAdvSlider('slHarvestStabInterval', 'valHarvestStabInterval', v => harvestStabInterval = v, _fSec1);
bindAdvSlider('slHarvestScanRadius', 'valHarvestScanRadius', v => harvestScanRadius = v, _fPx);
bindAdvSlider('slMineralGrace', 'valMineralGrace', v => harvestMineralGrace = v, _fSec1);
bindAdvSlider('slMineralRecoil', 'valMineralRecoil', v => harvestMineralRecoil = Math.round(v), _fInt);
const cbRoboMineEl = document.getElementById('cbOnlyRobotsHarvest');
if (cbRoboMineEl) {
    cbRoboMineEl.addEventListener('change', (e) => harvestOnlyRobosMine = e.target.checked);
}

// Infection Mode Settings
bindAdvSlider('slInfectionRoundDuration', 'valInfectionRoundDuration', v => infectionRoundDuration = Math.round(v), _fSecInt);
bindAdvSlider('slInfectionStartGrace', 'valInfectionStartGrace', v => infectionStartGrace = Math.round(v), _fSecInt);
bindAdvSlider('slOrganicFixedLevel', 'valOrganicFixedLevel', v => organicFixedLevel = Math.round(v), v => 'Lv ' + Math.round(v));
bindAdvSlider('slZombieMidUpgradeTime', 'valZombieMidUpgradeTime', v => zombieMidUpgradeTime = Math.round(v), _fSecInt);
bindAdvSlider('slZombieMidLevel', 'valZombieMidLevel', v => zombieMidLevel = Math.round(v), v => 'Lv ' + Math.round(v));
bindAdvSlider('slZombieLateUpgradeTime', 'valZombieLateUpgradeTime', v => zombieLateUpgradeTime = Math.round(v), _fSecInt);
bindAdvSlider('slZombieLateLevel', 'valZombieLateLevel', v => zombieLateLevel = Math.round(v), v => 'Lv ' + Math.round(v));
bindAdvSlider('slZombieFastRespawn', 'valZombieFastRespawn', v => zombieFastRespawnTime = v, _fSec1);
bindAdvSlider('slZombieSlowRespawn', 'valZombieSlowRespawn', v => zombieSlowRespawnTime = v, _fSec1);
bindAdvSlider('slZombieFastThreshold', 'valZombieFastThreshold', v => zombieFastRespawnThreshold = Math.round(v), _fInt + ' Zombies');

document.getElementById('restartBtn').addEventListener('click', () => initGame());
btnVictoryRestart.addEventListener('click', () => initGame());

// 3D Hardware Acceleration Warning & GPU Diagnostics UI
let _hwAccelWarningDismissed = false;

function syncGpuDiagnosticsUI(status) {
    if (typeof document === 'undefined' || !status) return;
    const statusEl = document.getElementById('perfGpuStatus');
    const rendererEl = document.getElementById('perfGpuRenderer');
    const hintEl = document.getElementById('perfGpuHint');

    if (statusEl) {
        if (status.reason === 'sustained_low_fps') {
            statusEl.innerText = `Low FPS (${status.measuredFps || '?'} FPS)`;
            statusEl.className = 'font-mono font-black text-xs text-amber-600';
        } else if (status.hardwareAccelerated) {
            statusEl.innerText = 'Active (Hardware)';
            statusEl.className = 'font-mono font-black text-xs text-emerald-600';
        } else if (status.reason === 'webgl_unavailable') {
            statusEl.innerText = 'WebGL Unavailable';
            statusEl.className = 'font-mono font-black text-xs text-rose-600';
        } else if (status.reason === 'context_lost') {
            statusEl.innerText = 'Context Lost';
            statusEl.className = 'font-mono font-black text-xs text-rose-600';
        } else {
            statusEl.innerText = 'Software Fallback';
            statusEl.className = 'font-mono font-black text-xs text-amber-600';
        }
    }

    if (rendererEl) {
        const verTag = status.webglVersion ? ` (WebGL${status.webglVersion})` : '';
        rendererEl.innerText = status.reason === 'webgl_unavailable'
            ? 'GPU Context: WebGL unavailable'
            : `GPU: ${status.renderer || 'Unknown'}${verTag}`;
    }

    if (hintEl && hintEl.classList) {
        if (status.hardwareAccelerated && status.reason !== 'sustained_low_fps') {
            hintEl.classList.add('hidden');
        } else {
            hintEl.innerText = status.reason === 'sustained_low_fps'
                ? 'Active FPS is low despite GPU acceleration. Check browser Efficiency/Battery Saver mode, ANGLE backend (edge://flags/#use-angle), or FX & Shaders.'
                : 'Enable "Use graphics acceleration when available" in browser system settings (e.g. edge://settings/system or chrome://settings/system) and restart your browser.';
            hintEl.classList.remove('hidden');
        }
    }
}

function showHardwareAccelerationWarning(status) {
    if (!status) return;
    syncGpuDiagnosticsUI(status);
    if (_hwAccelWarningDismissed || typeof document === 'undefined') return;

    const banner = document.getElementById('hwAccelWarningBanner');
    if (!banner || !banner.classList) return;
    const titleEl = document.getElementById('hwAccelWarningTitle');
    const textEl = document.getElementById('hwAccelWarningText');
    const detailEl = document.getElementById('hwAccelWarningDetail');

    if (status.reason === 'sustained_low_fps') {
        if (titleEl) titleEl.innerText = 'Low Frame Rate Detected';
        if (textEl) {
            textEl.innerText = `Game is averaging ${status.measuredFps || 'low'} FPS while active. Check browser Efficiency/Battery Saver mode, ANGLE backend (edge://flags/#use-angle or chrome://flags/#use-angle), or disable heavy shaders in FX & Shaders.`;
        }
    } else if (status.reason === 'context_lost') {
        if (titleEl) titleEl.innerText = '3D Graphics Context Lost';
        if (textEl) {
            textEl.innerText = 'The browser lost its WebGL 3D acceleration context (GPU driver reset or crash). Reload the page or restart your browser.';
        }
    } else {
        if (titleEl) titleEl.innerText = '3D Hardware Acceleration Disabled';
        if (textEl) {
            textEl.innerText = 'Your browser is running WebGL in software mode (CPU fallback), which causes low FPS (~24 FPS) and heavy lag during visual effects. Enable graphics acceleration in browser settings (e.g. edge://settings/system or chrome://settings/system) and restart your browser.';
        }
    }

    if (detailEl) {
        detailEl.innerText = `Detected: ${status.renderer || 'Software Rasterizer'} (${status.reason || 'degraded'})`;
    }
    banner.classList.remove('hidden');
}

function dismissHardwareAccelerationWarning() {
    _hwAccelWarningDismissed = true;
    if (typeof document === 'undefined') return;
    const banner = document.getElementById('hwAccelWarningBanner');
    if (banner && banner.classList) banner.classList.add('hidden');
}

if (typeof document !== 'undefined') {
    const btnDismissHw = document.getElementById('btnDismissHwAccelWarning');
    if (btnDismissHw) {
        btnDismissHw.addEventListener('click', dismissHardwareAccelerationWarning);
    }
    const btnOpenPerfHw = document.getElementById('btnHwAccelOpenPerf');
    if (btnOpenPerfHw) {
        btnOpenPerfHw.addEventListener('click', () => {
            openSettingsMenu();
            activateSettingsTab('Performance');
        });
    }
    if (typeof window !== 'undefined' && window.gpuAccelerationStatus) {
        syncGpuDiagnosticsUI(window.gpuAccelerationStatus);
    }
}

if (typeof window !== 'undefined') {
    window.syncGpuDiagnosticsUI = syncGpuDiagnosticsUI;
    window.showHardwareAccelerationWarning = showHardwareAccelerationWarning;
    window.dismissHardwareAccelerationWarning = dismissHardwareAccelerationWarning;
}

