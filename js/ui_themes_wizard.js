/**
 * js/ui_themes_wizard.js
 * Arena themes, shaders, ecology toggles, ambient audio controls, and Bootup Wizard.
 */

// Bottom-Left Arena Themes, Water Shaders & Ambient Ambiance Controls
const selThemeEl = document.getElementById('selArenaTheme');
if (selThemeEl) {
    selThemeEl.addEventListener('change', (e) => {
        arenaTheme = e.target.value;
    });
}

const selWaterShaderEl = document.getElementById('selWaterShader');
if (selWaterShaderEl) {
    selWaterShaderEl.addEventListener('change', (e) => {
        waterShader = e.target.value;
    });
}

bindAdvSlider('slWaterShaderStrength', 'valWaterShaderStrength', v => waterShaderStrength = v, _fPct);
bindAdvSlider('slWaterShaderSpeed', 'valWaterShaderSpeed', v => waterShaderSpeed = v, _fX1);
bindAdvSlider('slWaterShaderScale', 'valWaterShaderScale', v => waterShaderScale = Math.round(v), _fPx);

const pickerWaterColorEl = document.getElementById('pickerWaterShaderColor');
if (pickerWaterColorEl) {
    pickerWaterColorEl.addEventListener('input', (e) => {
        waterShaderColor = e.target.value;
        const valEl = document.getElementById('valWaterShaderColor');
        if (valEl) valEl.innerText = e.target.value;
    });
}
const cbWaterWarpEl = document.getElementById('cbWaterWarp');
if (cbWaterWarpEl) {
    cbWaterWarpEl.addEventListener('change', (e) => {
        waterWarpEnabled = e.target.checked;
    });
}
bindAdvSlider('slWaterWarpStrength', 'valWaterWarpStrength', v => waterWarpStrength = v, _fPct);
bindAdvSlider('slVignetteIntensity', 'valVignetteIntensity', v => vignetteIntensity = v, _fPct);
bindAdvSlider('slVignetteRadius', 'valVignetteRadius', v => vignetteRadius = v, _fPct);
const pickerVignetteColor = document.getElementById('pickerVignetteColor');
if (pickerVignetteColor) {
    pickerVignetteColor.addEventListener('input', (e) => {
        vignetteColor = e.target.value;
        const valEl = document.getElementById('valVignetteColor');
        if (valEl) valEl.innerText = e.target.value;
    });
}

// 1. Decor Controls (Pebbles & Stars)
const cbDecorMasterEl = document.getElementById('cbThemeDecor');
const subDecorTogglesEl = document.getElementById('subDecorToggles');
if (cbDecorMasterEl) {
    cbDecorMasterEl.addEventListener('change', (e) => {
        ambientDecorEnabled = e.target.checked;
        if (subDecorTogglesEl) {
            subDecorTogglesEl.style.opacity = ambientDecorEnabled ? '1' : '0.4';
            subDecorTogglesEl.style.pointerEvents = ambientDecorEnabled ? 'auto' : 'none';
        }
    });
}
const cbPebblesEl = document.getElementById('cbDecorPebbles');
if (cbPebblesEl) cbPebblesEl.addEventListener('change', (e) => {
    decorPebblesEnabled = e.target.checked;
    if (typeof buildDecorChunks === 'function') buildDecorChunks(ARENA_SIZE);
});
const cbStarsEl = document.getElementById('cbDecorStars');
if (cbStarsEl) cbStarsEl.addEventListener('change', (e) => {
    decorStarsEnabled = e.target.checked;
    if (typeof buildDecorChunks === 'function') buildDecorChunks(ARENA_SIZE);
});
bindAdvSlider('slDecorDensity', 'valDecorDensity', v => {
    decorDensity = v;
    if (typeof initEnvironment === 'function') initEnvironment(ARENA_SIZE);
}, _fPct);

// 2. Foliage Controls (Grass & Kelp)
const cbFoliageMasterEl = document.getElementById('cbThemeFoliage');
const subFoliageTogglesEl = document.getElementById('subFoliageToggles');
if (cbFoliageMasterEl) {
    cbFoliageMasterEl.addEventListener('change', (e) => {
        foliageEnabled = e.target.checked;
        if (!foliageEnabled) {
            if (typeof envGrass !== 'undefined' && Array.isArray(envGrass)) envGrass.length = 0;
            if (typeof envKelp !== 'undefined' && Array.isArray(envKelp)) envKelp.length = 0;
        } else {
            if (typeof initEnvironment === 'function') initEnvironment(ARENA_SIZE);
        }
        if (subFoliageTogglesEl) {
            subFoliageTogglesEl.style.opacity = foliageEnabled ? '1' : '0.4';
            subFoliageTogglesEl.style.pointerEvents = foliageEnabled ? 'auto' : 'none';
        }
    });
}
const cbGrassEl = document.getElementById('cbFoliageGrass');
if (cbGrassEl) {
    cbGrassEl.addEventListener('change', (e) => {
        foliageGrassEnabled = e.target.checked;
        if (!foliageGrassEnabled) {
            if (typeof envGrass !== 'undefined' && Array.isArray(envGrass)) envGrass.length = 0;
        } else if (foliageEnabled && typeof initEnvironment === 'function') {
            initEnvironment(ARENA_SIZE);
        }
    });
}
const cbKelpEl = document.getElementById('cbFoliageKelp');
if (cbKelpEl) {
    cbKelpEl.addEventListener('change', (e) => {
        foliageKelpEnabled = e.target.checked;
        if (!foliageKelpEnabled) {
            if (typeof envKelp !== 'undefined' && Array.isArray(envKelp)) envKelp.length = 0;
        } else if (foliageEnabled && typeof initEnvironment === 'function') {
            initEnvironment(ARENA_SIZE);
        }
    });
}
bindAdvSlider('slFoliageDensity', 'valFoliageDensity', v => {
    foliageDensity = v;
    if (typeof initEnvironment === 'function') initEnvironment(ARENA_SIZE);
}, _fPct);
bindAdvSlider('slFoliageOverWhales', 'valFoliageOverWhales', v => foliageOverWhalesRatio = v, _fPct);

// 3. Fauna Controls (Fish & Crabs)
const cbFaunaMasterEl = document.getElementById('cbThemeFauna');
const subFaunaTogglesEl = document.getElementById('subFaunaToggles');
if (cbFaunaMasterEl) {
    cbFaunaMasterEl.addEventListener('change', (e) => {
        faunaEnabled = e.target.checked;
        if (!faunaEnabled) {
            if (typeof envFish !== 'undefined' && Array.isArray(envFish)) envFish.length = 0;
            if (typeof envCrabs !== 'undefined' && Array.isArray(envCrabs)) envCrabs.length = 0;
            if (typeof envSquids !== 'undefined' && Array.isArray(envSquids)) envSquids.length = 0;
        } else {
            if (typeof initEnvironment === 'function') initEnvironment(ARENA_SIZE);
        }
        if (subFaunaTogglesEl) {
            subFaunaTogglesEl.style.opacity = faunaEnabled ? '1' : '0.4';
            subFaunaTogglesEl.style.pointerEvents = faunaEnabled ? 'auto' : 'none';
        }
    });
}
const cbFishEl = document.getElementById('cbFaunaFish');
if (cbFishEl) {
    cbFishEl.addEventListener('change', (e) => {
        faunaFishEnabled = e.target.checked;
        if (!faunaFishEnabled) {
            if (typeof envFish !== 'undefined' && Array.isArray(envFish)) envFish.length = 0;
        } else if (faunaEnabled && typeof initEnvironment === 'function') {
            initEnvironment(ARENA_SIZE);
        }
    });
}
const cbCrabsEl = document.getElementById('cbFaunaCrabs');
if (cbCrabsEl) {
    cbCrabsEl.addEventListener('change', (e) => {
        faunaCrabsEnabled = e.target.checked;
        if (!faunaCrabsEnabled) {
            if (typeof envCrabs !== 'undefined' && Array.isArray(envCrabs)) envCrabs.length = 0;
        } else if (faunaEnabled && typeof initEnvironment === 'function') {
            initEnvironment(ARENA_SIZE);
        }
    });
}
const cbSquidsEl = document.getElementById('cbFaunaSquids');
if (cbSquidsEl) {
    cbSquidsEl.addEventListener('change', (e) => {
        faunaSquidsEnabled = e.target.checked;
        if (!faunaSquidsEnabled) {
            if (typeof envSquids !== 'undefined' && Array.isArray(envSquids)) envSquids.length = 0;
        } else if (faunaEnabled && typeof initEnvironment === 'function') {
            initEnvironment(ARENA_SIZE);
        }
    });
}
bindAdvSlider('slFaunaDensity', 'valFaunaDensity', v => {
    faunaDensity = v;
    if (typeof initEnvironment === 'function') initEnvironment(ARENA_SIZE);
}, _fPct);

// 4. Ambient Audio Controls (Ocean / Water Soundscape Track) & Dedicated Sound Tab SFX
const cbAmbientMasterEl = document.getElementById('cbThemeAmbientAudio');
const cbSoundAmbientEl = document.getElementById('cbSoundAmbientAudio');
const subAmbientAudioControlsEl = document.getElementById('subAmbientAudioControls');
const subSoundAmbientControlsEl = document.getElementById('subSoundAmbientControls');

function updateAmbientAudioEnabled(enabled) {
    ambientAudioEnabled = enabled;
    if (cbAmbientMasterEl && cbAmbientMasterEl.checked !== enabled) cbAmbientMasterEl.checked = enabled;
    if (cbSoundAmbientEl && cbSoundAmbientEl.checked !== enabled) cbSoundAmbientEl.checked = enabled;
    if (subAmbientAudioControlsEl) {
        subAmbientAudioControlsEl.style.opacity = enabled ? '1' : '0.4';
        subAmbientAudioControlsEl.style.pointerEvents = enabled ? 'auto' : 'none';
    }
    if (subSoundAmbientControlsEl) {
        subSoundAmbientControlsEl.style.opacity = enabled ? '1' : '0.4';
        subSoundAmbientControlsEl.style.pointerEvents = enabled ? 'auto' : 'none';
    }
    if (typeof sfx !== 'undefined' && sfx) {
        if (enabled) sfx.startAmbient();
        else sfx.stopAmbient();
    }
}

if (cbAmbientMasterEl) {
    cbAmbientMasterEl.addEventListener('change', (e) => updateAmbientAudioEnabled(e.target.checked));
}
if (cbSoundAmbientEl) {
    cbSoundAmbientEl.addEventListener('change', (e) => updateAmbientAudioEnabled(e.target.checked));
}

function updateAmbientAudioVolume(v) {
    ambientAudioVolume = v;
    const slAmbient = document.getElementById('slAmbientVolume');
    const valAmbient = document.getElementById('valAmbientVolume');
    const slSoundAmbient = document.getElementById('slSoundAmbientVolume');
    const valSoundAmbient = document.getElementById('valSoundAmbientVolume');
    const formatted = Math.round(v * 100) + '%';
    if (slAmbient && parseFloat(slAmbient.value) !== v) slAmbient.value = v;
    if (valAmbient) valAmbient.innerText = formatted;
    if (slSoundAmbient && parseFloat(slSoundAmbient.value) !== v) slSoundAmbient.value = v;
    if (valSoundAmbient) valSoundAmbient.innerText = formatted;
    if (typeof sfx !== 'undefined' && sfx) {
        sfx.setAmbientVolume(v);
    }
}

bindAdvSlider('slAmbientVolume', 'valAmbientVolume', v => updateAmbientAudioVolume(v), _fPct);
bindAdvSlider('slSoundAmbientVolume', 'valSoundAmbientVolume', v => updateAmbientAudioVolume(v), _fPct);

// Dedicated Sound Tab SFX Sliders
bindAdvSlider('slElectricSfxVolume', 'valElectricSfxVolume', v => electricSfxVolume = v, _fPct);
bindAdvSlider('slElectricSfxChance', 'valElectricSfxChance', v => electricSfxChance = v, _fPct);
bindAdvSlider('slBubbleSfxVolume', 'valBubbleSfxVolume', v => bubbleSfxVolume = v, _fPct);
bindAdvSlider('slBubbleSfxChance', 'valBubbleSfxChance', v => bubbleSfxChance = v, _fPct);
bindAdvSlider('slSwimSfxVolume', 'valSwimSfxVolume', v => swimSfxVolume = v, _fPct);
bindAdvSlider('slRmbProtectionDuration', 'valRmbProtectionDuration', v => rmbProtectionDuration = v, _fSec2);
bindAdvSlider('slDashSfxVolume', 'valDashSfxVolume', v => dashSfxVolume = v, _fPct);
bindAdvSlider('slSiltSfxVolume', 'valSiltSfxVolume', v => siltSfxVolume = v, _fPct);
bindAdvSlider('slDeflectSfxVolume', 'valDeflectSfxVolume', v => deflectSfxVolume = v, _fPct);
bindAdvSlider('slDodgeballSfxVolume', 'valDodgeballSfxVolume', v => dodgeballSfxVolume = v, _fPct);
bindAdvSlider('slRoboVocalVolume', 'valRoboVocalVolume', v => roboVocalVolume = v, _fPct);

const btnToggleThemeMenuEl = document.getElementById('btnToggleThemeMenu');
const themeMenuContentEl = document.getElementById('themeMenuContent');
if (btnToggleThemeMenuEl && themeMenuContentEl) {
    btnToggleThemeMenuEl.addEventListener('click', () => {
        const isCollapsed = themeMenuContentEl.classList.toggle('hidden');
        btnToggleThemeMenuEl.innerText = isCollapsed ? 'Expand ▴' : 'Collapse ▾';
    });
}

// Pectoral Fins Physics & Animation Settings Listeners
const cbFinsEl = document.getElementById('cbFinsEnabled');
if (cbFinsEl) cbFinsEl.addEventListener('change', (e) => finsEnabled = e.target.checked);

const cbFinIdlePaddEl = document.getElementById('cbFinIdlePaddling');
if (cbFinIdlePaddEl) cbFinIdlePaddEl.addEventListener('change', (e) => finIdlePaddlingEnabled = e.target.checked);

const cbFinDragEl = document.getElementById('cbFinFluidDrag');
if (cbFinDragEl) cbFinDragEl.addEventListener('change', (e) => finFluidDragEnabled = e.target.checked);

bindAdvSlider('slFinSize', 'valFinSize', v => finSizeMultiplier = v, _fX2);
bindAdvSlider('slFinSegment', 'valFinSegment', v => finSegmentIndex = Math.round(v), v => 'Node ' + Math.round(v));
bindAdvSlider('slFinPaddleSpeed', 'valFinPaddleSpeed', v => finPaddleSpeed = v, _fX1);
bindAdvSlider('slFinPaddleAmp', 'valFinPaddleAmp', v => finPaddleAmplitude = v, _fX1);
bindAdvSlider('slFinDashAngle', 'valFinDashAngle', v => finDashAngleDeg = v, _fInt + '°');
bindAdvSlider('slFinRetractAngle', 'valFinRetractAngle', v => finRetractAngleDeg = v, _fInt + '°');

// ==========================================================================
// COBBLESTONE & SEA UI THEME (Light & Dark Variants) & BOOTUP WIZARD
// ==========================================================================

function applyUITheme(theme) {
    // All UI uses the Pretty Cobblestone & Sea system; keep uiTheme='pretty'
    uiTheme = 'pretty';
    if (typeof document !== 'undefined' && document.body) {
        document.body.classList.add('ui-theme-pretty');
        document.body.classList.remove('ui-theme-classic');
    }
    const selUI = (typeof document !== 'undefined') ? document.getElementById('selUITheme') : null;
    if (selUI && selUI.value !== uiTheme) {
        selUI.value = uiTheme;
    }
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem('narwhale_ui_theme', uiTheme);
        }
    } catch (e) {}
    if (typeof window !== 'undefined' && window.ConfigRegistry && typeof window.ConfigRegistry.updateBootupChoice === 'function') {
        window.ConfigRegistry.updateBootupChoice('uiTheme', uiTheme, true);
    }
}

function applyMenuBgTheme(theme) {
    menuBgTheme = (theme === 'dark') ? 'dark' : 'light';
    if (typeof document !== 'undefined' && document.body) {
        if (menuBgTheme === 'dark') {
            document.body.classList.add('menu-bg-dark');
            document.body.classList.remove('menu-bg-light');
        } else {
            document.body.classList.add('menu-bg-light');
            document.body.classList.remove('menu-bg-dark');
        }
    }
    const selMenuBg = (typeof document !== 'undefined') ? document.getElementById('selMenuBgTheme') : null;
    if (selMenuBg && selMenuBg.value !== menuBgTheme) {
        selMenuBg.value = menuBgTheme;
    }
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem('narwhale_menu_bg_theme', menuBgTheme);
        }
    } catch (e) {}
    if (typeof window !== 'undefined' && window.ConfigRegistry && typeof window.ConfigRegistry.updateBootupChoice === 'function') {
        window.ConfigRegistry.updateBootupChoice('menuBgTheme', menuBgTheme, true);
    }
}

function applyGroundTheme(theme) {
    if (theme === 'sand') {
        arenaTheme = 'sand_light';
    } else if (theme === 'blank') {
        arenaTheme = 'default';
    } else {
        arenaTheme = theme || 'sand_light';
    }
    const selTheme = (typeof document !== 'undefined') ? document.getElementById('selArenaTheme') : null;
    if (selTheme && selTheme.value !== arenaTheme) {
        selTheme.value = arenaTheme;
    }
    if (typeof rebuildDecorSpatialIndex === 'function') rebuildDecorSpatialIndex();
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem('narwhale_arena_theme', arenaTheme);
        }
    } catch (e) {}
    if (typeof window !== 'undefined' && window.ConfigRegistry && typeof window.ConfigRegistry.updateBootupChoice === 'function') {
        const groundChoice = (theme === 'sand' || theme === 'blank')
            ? theme
            : (typeof window.ConfigRegistry._normalizeGroundChoice === 'function'
                ? window.ConfigRegistry._normalizeGroundChoice(arenaTheme)
                : arenaTheme);
        window.ConfigRegistry.updateBootupChoice('groundTheme', groundChoice, true);
    }
}

function applyEffectsTheme(enabled) {
    const isEnabled = Boolean(enabled);
    siltDisturbanceEnabled = isEnabled;
    dashBubblesEnabled = isEnabled;
    postDashBubblesEnabled = isEnabled;
    deathBubblesEnabled = isEnabled;

    if (typeof document !== 'undefined') {
        const cbSilt = document.getElementById('cbSiltEnabled');
        if (cbSilt) cbSilt.checked = isEnabled;
        const cbDash = document.getElementById('cbDashBubbles');
        if (cbDash) cbDash.checked = isEnabled;
        const cbPost = document.getElementById('cbPostDashBubbles');
        if (cbPost) cbPost.checked = isEnabled;
        const cbDeath = document.getElementById('cbDeathBubbles');
        if (cbDeath) cbDeath.checked = isEnabled;
    }

    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem('narwhale_effects_enabled', isEnabled ? 'true' : 'false');
        }
    } catch (e) {}
    if (typeof window !== 'undefined' && window.ConfigRegistry && typeof window.ConfigRegistry.updateBootupChoice === 'function') {
        window.ConfigRegistry.updateBootupChoice('effectsEnabled', isEnabled, true);
    }
}

function applyControlMode(mode) {
    const nextMode = (mode === 'advanced') ? 'advanced' : 'simple';
    if (typeof controlMode !== 'undefined') {
        controlMode = nextMode;
    } else if (typeof globalThis !== 'undefined') {
        globalThis.controlMode = nextMode;
    }
    if (typeof document !== 'undefined') {
        const selCtrl = document.getElementById('selControlMode');
        if (selCtrl && selCtrl.value !== nextMode) {
            selCtrl.value = nextMode;
        }
    }
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem('narwhale_control_mode', nextMode);
        }
    } catch (e) {}
    if (typeof window !== 'undefined' && window.ConfigRegistry && typeof window.ConfigRegistry.updateBootupChoice === 'function') {
        window.ConfigRegistry.updateBootupChoice('controlMode', nextMode, true);
    }
}

let bootupWizardCurrentStep = 1;

function showBootupWizardStep(step) {
    bootupWizardCurrentStep = step;
    if (typeof document === 'undefined') return;

    const stepUI = document.getElementById('bootupStepUI');
    const stepGround = document.getElementById('bootupStepGround');
    const stepEffects = document.getElementById('bootupStepEffects');
    const stepControls = document.getElementById('bootupStepControls');
    const titleEl = document.getElementById('bootupStepTitle');
    const subTitleEl = document.getElementById('bootupStepSubtitle');
    const btnBack = document.getElementById('btnBootupBack');
    const pill1 = document.getElementById('pillStep1');
    const pill2 = document.getElementById('pillStep2');
    const pill3 = document.getElementById('pillStep3');
    const pill4 = document.getElementById('pillStep4');

    if (!stepUI || !stepGround || !stepEffects) return;

    stepUI.classList.add('hidden');
    stepGround.classList.add('hidden');
    stepEffects.classList.add('hidden');
    if (stepControls) stepControls.classList.add('hidden');

    if (pill1 && pill2 && pill3) {
        pill1.className = (step === 1) ? 'w-7 h-2 rounded-full bg-teal-600 transition-all duration-300' : 'w-2.5 h-2 rounded-full bg-slate-400/50 transition-all duration-300';
        pill2.className = (step === 2) ? 'w-7 h-2 rounded-full bg-amber-600 transition-all duration-300' : 'w-2.5 h-2 rounded-full bg-slate-400/50 transition-all duration-300';
        pill3.className = (step === 3) ? 'w-7 h-2 rounded-full bg-emerald-600 transition-all duration-300' : 'w-2.5 h-2 rounded-full bg-slate-400/50 transition-all duration-300';
        if (pill4) pill4.className = (step === 4) ? 'w-7 h-2 rounded-full bg-sky-600 transition-all duration-300' : 'w-2.5 h-2 rounded-full bg-slate-400/50 transition-all duration-300';
    }

    if (btnBack) {
        if (step > 1) {
            btnBack.classList.remove('hidden');
        } else {
            btnBack.classList.add('hidden');
        }
    }

    if (step === 1) {
        stepUI.classList.remove('hidden');
        if (titleEl) titleEl.innerText = 'Choose UI Variant';
        if (subTitleEl) subTitleEl.innerText = 'Step 1 of 4: Light or Dark Cobblestone';
    } else if (step === 2) {
        stepGround.classList.remove('hidden');
        if (titleEl) titleEl.innerText = 'Choose Arena Ground';
        if (subTitleEl) subTitleEl.innerText = 'Step 2 of 4: Sand Seabed or Clean Grid';
    } else if (step === 3) {
        stepEffects.classList.remove('hidden');
        if (titleEl) titleEl.innerText = 'Choose Visual Effects';
        if (subTitleEl) subTitleEl.innerText = 'Step 3 of 4: Silt Clouds & Wake Bubbles';
    } else if (step === 4 && stepControls) {
        stepControls.classList.remove('hidden');
        if (titleEl) titleEl.innerText = 'Choose Control Mode';
        if (subTitleEl) subTitleEl.innerText = 'Step 4 of 4: Simple Classic or Advanced Twin-Stick';
    }
}

function syncBootupWizardSelections() {
    if (typeof document === 'undefined') return;
    const reg = (typeof window !== 'undefined') ? window.ConfigRegistry : null;
    const choices = (reg && reg.autoState && reg.autoState.bootupChoices) ? reg.autoState.bootupChoices : null;
    const activeMenu = choices ? choices.menuBgTheme : ((typeof menuBgTheme !== 'undefined') ? menuBgTheme : 'light');
    const activeGround = choices ? choices.groundTheme : ((typeof arenaTheme !== 'undefined' && arenaTheme === 'default') ? 'blank' : 'sand');
    const activeEffects = choices ? Boolean(choices.effectsEnabled) : (typeof siltDisturbanceEnabled !== 'undefined' ? Boolean(siltDisturbanceEnabled) : true);
    const activeCtrl = choices ? choices.controlMode : ((typeof controlMode !== 'undefined') ? controlMode : 'simple');

    const mark = (id, selected) => {
        const el = document.getElementById(id);
        if (!el) return;
        if (el.classList) {
            if (selected) el.classList.add('is-selected');
            else el.classList.remove('is-selected');
        }
        if (typeof el.setAttribute === 'function') {
            el.setAttribute('aria-pressed', selected ? 'true' : 'false');
        }
    };
    mark('optThemeLight', activeMenu !== 'dark');
    mark('optThemeDark', activeMenu === 'dark');
    mark('optGroundSand', activeGround !== 'blank');
    mark('optGroundBlank', activeGround === 'blank');
    mark('optEffectsOn', activeEffects);
    mark('optEffectsOff', !activeEffects);
    mark('optControlSimple', activeCtrl !== 'advanced');
    mark('optControlAdvanced', activeCtrl === 'advanced');
}

function openBootupWizard() {
    if (typeof document === 'undefined') return;
    syncBootupWizardSelections();
    const modal = document.getElementById('bootupPreferenceModal');
    if (modal) {
        modal.classList.remove('hidden');
        modal.classList.remove('pointer-events-none');
        modal.style.opacity = '1';
    }
    showBootupWizardStep(1);
}

function closeBootupWizard() {
    if (typeof window !== 'undefined' && window.ConfigRegistry && typeof window.ConfigRegistry.setBootupCompleted === 'function') {
        window.ConfigRegistry.setBootupCompleted(true, true);
    }
    if (typeof document === 'undefined') return;
    const modal = document.getElementById('bootupPreferenceModal');
    if (modal) {
        modal.style.opacity = '0';
        modal.classList.add('pointer-events-none');
        setTimeout(() => modal.classList.add('hidden'), 300);
    }
}

function initBootupWizard() {
    if (typeof document === 'undefined') return;

    if (!initBootupWizard._bound) {
        // 1. Hook choice cards (Light vs Dark Cobblestone & Sea)
        const optThemeLight = document.getElementById('optThemeLight');
        if (optThemeLight) {
            optThemeLight.addEventListener('click', () => {
                applyMenuBgTheme('light');
                showBootupWizardStep(2);
            });
        }

        const optThemeDark = document.getElementById('optThemeDark');
        if (optThemeDark) {
            optThemeDark.addEventListener('click', () => {
                applyMenuBgTheme('dark');
                showBootupWizardStep(2);
            });
        }

        const optGroundSand = document.getElementById('optGroundSand');
        if (optGroundSand) {
            optGroundSand.addEventListener('click', () => {
                applyGroundTheme('sand');
                showBootupWizardStep(3);
            });
        }

        const optGroundBlank = document.getElementById('optGroundBlank');
        if (optGroundBlank) {
            optGroundBlank.addEventListener('click', () => {
                applyGroundTheme('blank');
                showBootupWizardStep(3);
            });
        }

        const optEffectsOn = document.getElementById('optEffectsOn');
        if (optEffectsOn) {
            optEffectsOn.addEventListener('click', () => {
                applyEffectsTheme(true);
                showBootupWizardStep(4);
            });
        }

        const optEffectsOff = document.getElementById('optEffectsOff');
        if (optEffectsOff) {
            optEffectsOff.addEventListener('click', () => {
                applyEffectsTheme(false);
                showBootupWizardStep(4);
            });
        }

        const optControlSimple = document.getElementById('optControlSimple');
        if (optControlSimple) {
            optControlSimple.addEventListener('click', () => {
                applyControlMode('simple');
                closeBootupWizard();
            });
        }

        const optControlAdvanced = document.getElementById('optControlAdvanced');
        if (optControlAdvanced) {
            optControlAdvanced.addEventListener('click', () => {
                applyControlMode('advanced');
                closeBootupWizard();
            });
        }

        const btnBack = document.getElementById('btnBootupBack');
        if (btnBack) {
            btnBack.addEventListener('click', () => {
                if (bootupWizardCurrentStep > 1) {
                    showBootupWizardStep(bootupWizardCurrentStep - 1);
                }
            });
        }

        const btnSkip = document.getElementById('btnBootupSkip');
        if (btnSkip) {
            btnSkip.addEventListener('click', () => {
                closeBootupWizard();
            });
        }

        // Themes menu dropdown & button
        const selUI = document.getElementById('selUITheme');
        if (selUI) {
            selUI.addEventListener('change', (e) => {
                applyUITheme(e.target.value);
            });
        }

        const selMenuBg = document.getElementById('selMenuBgTheme');
        if (selMenuBg) {
            selMenuBg.addEventListener('change', (e) => {
                applyMenuBgTheme(e.target.value);
            });
        }

        const btnOpenWizard = document.getElementById('btnOpenBootupPreferences');
        if (btnOpenWizard) {
            btnOpenWizard.addEventListener('click', () => {
                openBootupWizard();
            });
        }

        initBootupWizard._bound = true;
    }

    // Load saved preferences from ConfigRegistry (auto-config v1), falling back to legacy keys if absent
    const reg = (typeof window !== 'undefined') ? window.ConfigRegistry : null;
    let bootupDone = false;
    if (reg && typeof reg.hydrateAutoConfig === 'function') {
        if (!reg._hydrated) {
            reg.hydrateAutoConfig();
        }
        const prevHydrating = reg._isHydrating;
        reg._isHydrating = true;
        try {
            if (typeof reg.applySavedBootupChoices === 'function') {
                reg.applySavedBootupChoices();
            }
        } finally {
            reg._isHydrating = prevHydrating;
        }
        bootupDone = Boolean(reg.autoState && reg.autoState.bootupCompleted);
    } else {
        applyUITheme('pretty');
        try {
            if (typeof localStorage !== 'undefined') {
                const savedMenuBg = localStorage.getItem('narwhale_menu_bg_theme');
                applyMenuBgTheme(savedMenuBg || 'light');
                const savedArena = localStorage.getItem('narwhale_arena_theme');
                if (savedArena) applyGroundTheme(savedArena);
                const savedEffects = localStorage.getItem('narwhale_effects_enabled');
                if (savedEffects !== null) applyEffectsTheme(savedEffects === 'true');
                const savedControlMode = localStorage.getItem('narwhale_control_mode');
                if (savedControlMode === 'simple' || savedControlMode === 'advanced') applyControlMode(savedControlMode);
            }
        } catch (e) {}
    }

    syncBootupWizardSelections();

    // Only present wizard automatically on boot if user hasn't completed/dismissed it
    const modal = document.getElementById('bootupPreferenceModal');
    if (bootupDone) {
        if (modal) {
            modal.style.opacity = '0';
            if (modal.classList) {
                modal.classList.add('pointer-events-none');
                modal.classList.add('hidden');
            }
        }
    } else {
        openBootupWizard();
    }
}

if (typeof window !== 'undefined') {
    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', () => initBootupWizard());
    } else {
        initBootupWizard();
    }
}



