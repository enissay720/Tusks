const levelDisplay = document.getElementById('levelDisplay');
const leaderboardList = document.getElementById('leaderboardList');
const gameOverScreen = document.getElementById('gameOverScreen');
const gameOverModal = document.getElementById('gameOverModal');
const gameOverTitle = document.getElementById('gameOverTitle');
const finalStats = document.getElementById('finalStats');
const victoryScreen = document.getElementById('victoryScreen');
const victoryModal = document.getElementById('victoryModal');
const victoryStats = document.getElementById('victoryStats');
const btnVictoryRestart = document.getElementById('btnVictoryRestart');
const hudModeTag = document.getElementById('hudModeTag');
const hudInvulnBadge = document.getElementById('hudInvulnBadge');
const hudTeamInfo = document.getElementById('hudTeamInfo');
const hudHotlineBox = document.getElementById('hudHotlineBox');
const hudHotlinePrompt = document.getElementById('hudHotlinePrompt');
const hudMothershipFleetStatus = document.getElementById('hudMothershipFleetStatus');
const hudMissionTimerBox = document.getElementById('hudMissionTimerBox');
const hudMissionTimerText = document.getElementById('hudMissionTimerText');
const hudReinforceCountText = document.getElementById('hudReinforceCountText');
const hudReinforcePips = document.getElementById('hudReinforcePips');
const hudHarvestTracker = document.getElementById('hudHarvestTracker');
const hudHarvestDepositCount = document.getElementById('hudHarvestDepositCount');
const hudHarvestLostCount = document.getElementById('hudHarvestLostCount');
const hudDodgeballRoster = document.getElementById('hudDodgeballRoster');
const hudDodgeballControlPrompt = document.getElementById('hudDodgeballControlPrompt');
const hudGameDataContent = document.getElementById('hudGameDataContent');
const mainMenuScreen = document.getElementById('mainMenuScreen');
const btnStartGame = document.getElementById('btnStartGame');
const btnOpenMainMenu = document.getElementById('btnOpenMainMenu');
const modeDescription = document.getElementById('modeDescription');
const btnModeFFA = document.getElementById('btnModeFFA');
const btnModeTDM = document.getElementById('btnModeTDM');
const btnModeRobo = document.getElementById('btnModeRobo');
const btnModeHarvest = document.getElementById('btnModeHarvest');
const btnModeInfection = document.getElementById('btnModeInfection');
const btnModeDodgeball = document.getElementById('btnModeDodgeball');
const btnModeArena = document.getElementById('btnModeArena');
const selGameMode = document.getElementById('selGameMode');

// Infection Mode Globals
let infectionRoundDuration = 120.0;
let infectionStartGrace = 5.0;
let organicFixedLevel = 5;
let zombieMidUpgradeTime = 60.0;
let zombieMidLevel = 5;
let zombieLateUpgradeTime = 90.0;
let zombieLateLevel = 10;
let infectionTimerElapsed = 0;
let patientZeroSelected = false;
let zombiePhase = 1;
let zombieFastRespawnTime = 1.0;
let zombieSlowRespawnTime = 5.0;
let zombieFastRespawnThreshold = 5;
let zombieRespawnQueue = [];

// Tri-Faction Cellular & Mechanical Regeneration
let advRegrowOrganic = 4.0;
let advRegrowRobo = 5.5;
let advRegrowUndead = 3.0;
let undeadStumpChance = 40;
let undeadIgnoreIntegrity = false;

// Player Chassis / Race Model Customization
let playerModelType = 'ORGANIC'; // 'ORGANIC', 'ROBO', 'HARPOON', 'ZOMBIE', 'SQUID'
let invisibleToNpcEnabled = false;
let invisibleToNpcAlpha = 0.50; // 50% translucent when invisible

// Harvest Mode & Mechanical Aesthetics Globals
let harvestReinforceLifespan = 100.0;
let reinforceMatchPlayerLevel = true;
let harvestMineralCount = 5;
let harvestMineralHP = 15;
let harvestStabInterval = 3.0;
let harvestScanRadius = 850;
let harvestMineralGrace = 0.8;
let harvestMineralRecoil = 450;
let harvestOnlyRobosMine = false;
let harvestMothershipRespawnDelay = 5.0;
let harvestMothershipRespawnTimer = 0;
let harvestDepositsLost = 0;
let harvestMothershipsKilledCount = 0;
let mechSmoothShadingEnabled = true;
let mineralDeposits = [];
let navalMines = [];
let grabbableItems = [];

// Pectoral Fins Physics & Animation Settings
let finsEnabled = true;
let finSizeMultiplier = 1.0;
let finSegmentIndex = 2;
let finIdlePaddlingEnabled = true;
let finPaddleSpeed = 1.0;
let finPaddleAmplitude = 1.0;
let finFluidDragEnabled = true;
let finDashAngleDeg = 45;
let finRetractAngleDeg = 135;
const mmGroupFFA = document.getElementById('mmGroupFFA');
const mmGroupTDM = document.getElementById('mmGroupTDM');
const mmGroupRobo = document.getElementById('mmGroupRobo');
const setGroupFFA = document.getElementById('setGroupFFA');
const setGroupTDM = document.getElementById('setGroupTDM');
const setGroupRobo = document.getElementById('setGroupRobo');
const mapLockNotice = document.getElementById('mapLockNotice');
const btnMapSmall = document.getElementById('btnMapSmall');
const btnMapMedium = document.getElementById('btnMapMedium');
const btnMapLarge = document.getElementById('btnMapLarge');
const selObstacles = document.getElementById('selObstacles');
const settingsWindow = document.getElementById('settingsWindow');
const settingsHeader = document.getElementById('settingsHeader');
const btnSettingsToggle = document.getElementById('btnSettingsToggle');
const closeSettingsBtn = document.getElementById('closeSettingsBtn');
const closeSettingsX = document.getElementById('closeSettingsX');

// Core Mode & Map Configuration
let currentMode = 'HARVEST'; // 'HARVEST', 'FFA', 'TDM', 'INFECTION', 'DODGEBALL', 'ARENA'
const ARENA_CIRCLE_DIAMETER = 2400;
let ARENA_SIZE = 3400;
let ARENA_WIDTH = 3400;
let ARENA_HEIGHT = 3400;
let dodgeballLeftTeam = 1; // 1 = Blue on left, 2 = Red on left (50/50 flip)
let dodgeballRightTeam = 2;
let dodgeballCountdownTimer = 0.0;
let dodgeballRoundOverTimer = 0.0;
var dodgeballRoundOverElapsed = 0.0;
var isDodgeballNewRoundReady = false;
let DODGEBALL_COUNTDOWN_RATE = 1.25; // 3, 2, 1 countdown cycles 25% faster
let dodgeballRoundWinner = 0; // 0 = none, 1 = Team 1, 2 = Team 2
var dodgeballEliminatedTeam1 = []; // LIFO eliminated teammates stack for Team 1
var dodgeballEliminatedTeam2 = []; // LIFO eliminated teammates stack for Team 2
let dodgeballCameraPanTimer = 0.0; // Smooth camera pan to possessed teammate bot
let dodgeballPromptFlashTimer = 0.0; // 0.7s flash cycle timer for "Click to control a bot"
let isDodgeballControlPromptVisible = false;
let DODGEBALL_PROMPT_FLASH_INTERVAL = 0.7;
const GRID_CELL = 90;
let obstacleSetting = 'sparse'; // 'off', 'sparse', 'dense'
let obstacles = [];
let missionClock = 120.0;
let isMissionActive = false;
let targetCountFFA = 9;
let targetFriendlyTDM = 4;
let targetEnemyTDM = 5;

const NARWHAL_COLORS = [
    '#e53935', '#d81b60', '#8e24aa', '#5e35b1',
    '#1e88e5', '#00acc1', '#00897b', '#43a047',
    '#7cb342', '#fdd835', '#fb8c00', '#6d4c41'
];
const FRIENDLY_BLUES = ['#1e88e5', '#0284c7', '#38bdf8', '#2563eb', '#60a5fa', '#0369a1'];
const ENEMY_REDS = ['#ef4444', '#dc2626', '#b91c1c', '#e11d48', '#991b1b', '#f43f5e', '#c026d3'];
const DODGEBALL_COOL_COLORS = [
    '#1e88e5', '#00acc1', '#00897b', '#43a047', '#5e35b1', '#7cb342'
];
const DODGEBALL_WARM_COLORS = [
    '#e53935', '#d81b60', '#fdd835', '#fb8c00', '#6d4c41'
];
const COOL_COLORS = DODGEBALL_COOL_COLORS;
const WARM_COLORS = DODGEBALL_WARM_COLORS;
const DODGEBALL_CHARGE_HOLD_DURATION = 0.5;
const DODGEBALL_CHARGE_DURATION_SEC = 2.5;          // 0 -> 1 in 2.5s
const DODGEBALL_OVERHOLD_START_SEC = 5.0;           // begins depleting at 5.0s total hold
const DODGEBALL_OVERHOLD_DECAY_DURATION_SEC = 2.0;  // 1 -> 0 over 2.0s (depleted at 7.0s)
const DODGEBALL_CANCEL_DECAY_DURATION_SEC = 0.2;    // current -> 0 over 0.2s on LB / Mouse 4
const DODGEBALL_SPEEDBALL_THRESHOLD = 1400;
const DODGEBALL_SPEEDBALL_DROP_THRESHOLD = DODGEBALL_SPEEDBALL_THRESHOLD;
const DODGEBALL_STATIONARY_SPEED_THRESHOLD = 40; // Max speed (px/s) for a neutral ball to be considered stationary
const DODGEBALL_WINDUP_FADE_SPEED_THRESHOLD = 220; // Max speed (px/s) for slow/stationary dodgeballs to fade while winding up
const DODGEBALL_WINDUP_FADE_HYSTERESIS = 40; // Hysteresis band (px/s) above fade threshold to prevent alpha flicker
const DODGEBALL_IMPULSE_FACTOR = 0.35; // Proportional impulse multiplier applied to whales on dodgeball contact
const DODGEBALL_RETICLE_MAX_RANGE = Infinity; // Aim reticle maximum projection range (limitless)
let dodgeballReticleEnabled = true;   // 3-line cursor-following aim reticle for dodgeball carrier

function isCoolColor(hex) {
    if (DODGEBALL_COOL_COLORS.includes(hex)) return true;
    if (DODGEBALL_WARM_COLORS.includes(hex)) return false;
    const rgb = hexToRgb(hex);
    const r = rgb.r / 255, g = rgb.g / 255, b = rgb.b / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0;
    if (max !== min) {
        const d = max - min;
        switch (max) {
            case r: h = (g - b) / d + (g < b ? 6 : 0); break;
            case g: h = (b - r) / d + 2; break;
            case b: h = (r - g) / d + 4; break;
        }
        h *= 60;
    }
    return h > 75 && h < 320;
}

function isWarmColor(hex) {
    if (DODGEBALL_WARM_COLORS.includes(hex)) return true;
    if (DODGEBALL_COOL_COLORS.includes(hex)) return false;
    return !isCoolColor(hex);
}

if (typeof globalThis !== 'undefined') {
    globalThis.DODGEBALL_COOL_COLORS = DODGEBALL_COOL_COLORS;
    globalThis.DODGEBALL_WARM_COLORS = DODGEBALL_WARM_COLORS;
    globalThis.COOL_COLORS = COOL_COLORS;
    globalThis.WARM_COLORS = WARM_COLORS;
    globalThis.DODGEBALL_CHARGE_HOLD_DURATION = DODGEBALL_CHARGE_HOLD_DURATION;
    globalThis.DODGEBALL_CHARGE_DURATION_SEC = DODGEBALL_CHARGE_DURATION_SEC;
    globalThis.DODGEBALL_OVERHOLD_START_SEC = DODGEBALL_OVERHOLD_START_SEC;
    globalThis.DODGEBALL_OVERHOLD_DECAY_DURATION_SEC = DODGEBALL_OVERHOLD_DECAY_DURATION_SEC;
    globalThis.DODGEBALL_CANCEL_DECAY_DURATION_SEC = DODGEBALL_CANCEL_DECAY_DURATION_SEC;
    globalThis.DODGEBALL_SPEEDBALL_THRESHOLD = DODGEBALL_SPEEDBALL_THRESHOLD;
    globalThis.DODGEBALL_SPEEDBALL_DROP_THRESHOLD = DODGEBALL_SPEEDBALL_DROP_THRESHOLD;
    globalThis.DODGEBALL_STATIONARY_SPEED_THRESHOLD = DODGEBALL_STATIONARY_SPEED_THRESHOLD;
    globalThis.DODGEBALL_WINDUP_FADE_SPEED_THRESHOLD = DODGEBALL_WINDUP_FADE_SPEED_THRESHOLD;
    globalThis.DODGEBALL_WINDUP_FADE_HYSTERESIS = DODGEBALL_WINDUP_FADE_HYSTERESIS;
    globalThis.DODGEBALL_IMPULSE_FACTOR = DODGEBALL_IMPULSE_FACTOR;
    globalThis.DODGEBALL_RETICLE_MAX_RANGE = DODGEBALL_RETICLE_MAX_RANGE;
globalThis.ARENA_CIRCLE_DIAMETER = ARENA_CIRCLE_DIAMETER;
    globalThis.dodgeballReticleEnabled = dodgeballReticleEnabled;
    globalThis.dodgeballEliminatedTeam1 = dodgeballEliminatedTeam1;
    globalThis.dodgeballEliminatedTeam2 = dodgeballEliminatedTeam2;
    globalThis.isCoolColor = isCoolColor;
    globalThis.isWarmColor = isWarmColor;
}
const BOT_NAMES = ["Narwhaly", "Slicer", "Spike", "Dash", "Aqua", "Finn", "Moby", "Stabby", "Tusk", "Blade", "Razor", "Piercer", "Drift", "Ghost", "Nemo", "Titan", "Viper", "Echo", "Glider", "Slash"];
const FRIENDLY_NAMES = ["Ally", "Bluey", "Mate", "Companion", "Guardian", "Fin", "Pal", "Tide", "Echo", "Wave"];
const ENEMY_NAMES = ["Crimson", "Scarlet", "Reaper", "Bloodfin", "Carnage", "Bane", "Rogue", "Dread", "Fang"];

const AI_ARCHETYPES = {
    DEFAULT: { id: 'DEFAULT', label: 'Default', dashChance: 0.75, jitter: 0.04, windup: 0.14, engageDist: 340 },
    FLANKER: { id: 'DEFAULT', label: 'Default', dashChance: 0.75, jitter: 0.04, windup: 0.14, engageDist: 340 },
    ZOMBIE: { id: 'ZOMBIE', label: 'Zombie', speedMod: 1.10, regenMod: 1.0, dashChance: 0.05, flankWeight: 0.0, jitter: 0.02, windup: 0.06, engageDist: 380 }
};

const ZOMBIE_PALETTES = [
    { name: 'Rotting Flesh', dorsal: '#15803d', belly: '#166534', eye: '#0f172a', viscera: '#f472b6', meat: '#be185d' },
    { name: 'Toxic Olive', dorsal: '#14532d', belly: '#4d7c0f', eye: '#0f172a', viscera: '#f472b6', meat: '#be185d' },
    { name: 'Slime Mold', dorsal: '#166534', belly: '#65a30d', eye: '#0f172a', viscera: '#f472b6', meat: '#be185d' },
    { name: 'Deep Swamp', dorsal: '#052e16', belly: '#15803d', eye: '#0f172a', viscera: '#f472b6', meat: '#be185d' }
];

// hexToRgb, rgbToHex, lerpColor moved to js/math.js

// Physics, Ragdoll, Cheats & Particles Settings
let globalBaseSpeed = 1.0;
let globalFriction = 0.05;
let globalBounce = 1.0;
let ragdollCollisionsOn = false;
let ragdollLifetimeSetting = 1.0;
let ragdollSpinSetting = 1.0;
let cheatInvincible = false;
let cheatInfiniteDashes = false;
let bloodyEffectEnabled = true;
let bloodCollisionsOn = true;
let bloodAmountSetting = 18;
let bloodDecaySetting = 3.0;
let bloodDurationSetting = 2.0;
let electricEffectEnabled = true;
let electricAmountSetting = 6;
let electricLifetimeSetting = 1.0;
let ambientAudioEnabled = true;
let ambientAudioVolume = 0.65;
let electricSfxVolume = 0.70; // 30% quieter
let electricSfxChance = 0.50; // only half of individual electric fx will create sfx
let bubbleSfxVolume = 0.50; // 50% quieter
let bubbleSfxChance = 0.50; // 50% chance of creating bubble sfx
let swimSfxVolume = 1.0;
let rmbProtectionDuration = 0.50; // 0.50 seconds of protection on RMB dash
let dashSfxVolume = 0.85; // Low muffled water displacement dash SFX
let siltSfxVolume = 0.25; // Seabed sand & silt ground disturbance SFX (default 25%)
let deflectSfxVolume = 0.60; // Muffled mystical protection/invulnerability strike SFX
let dodgeballSfxVolume = 0.90; // Dodgeball ping & flight whoosh SFX volume
let roboVocalVolume = 0.80; // Modular Faction Robo State SFX Volume
let roboVocalAlarmEnabled = true; // Mechanical alarm iterated 3 times on player detection
let roboVocalHowlEnabled = true; // Mechanical robotic howl before dash
let roboVocalDamageEnabled = true; // Hydraulic press cry on damage
let roboVocalDeathEnabled = true; // Hydraulic press death croak on death

// Placement / Spawn Mode state
let isPlacementMode = false;
let isDeleteMode = false;
let placementEntityType = 'ffa';
let placementEntityLevel = 1;
let placementEntityNoAI = false;
let placementWhaleHasTusk = true;
let placementWhaleArmored = false;
let placementWhaleLeftItem = 'none';
let placementWhaleRightItem = 'none';

// Radial Extrusion (GTA 2 diorama illusion — pure render metadata, world units)
let extrusionCamHeight = 520;       // Virtual camera height H_cam in world units
let extrusionMaxScale = 1.22;       // Max projection scale clamp (1.12–1.25 target)
let extrusionOcclusionAlpha = 0.30; // Whole-pillar alpha when player overlaps projected hull
let extrusionFadeSpeed = 14.0;      // Snappy fade-in/out lerp speed (1/s)

// Combat & Precision Slicing Globals
let playerRespawnDelaySetting = 1.0;
let sliceSpeedThresholdSetting = 220;
let advIntegrityDeathThreshold = 0.35;
let advShowIntegrityHUD = true;
let advSlowPerMissingSeg = 0.07;
let advMinSliceAngleDeg = 25;
let advSliceMomentumPenalty = 0.15;
let headshotMomentumPenalty = 0.30;
let headshotPinDuration = 0.50;      // Impalement duration (in seconds) that victim remains stuck on tusk after fatal headshot
let advProtectionDuration = 0.50;
let advProtectionFlashEnabled = true;
let dazedStarIconEnabled = true;
let dazedStarOrbitSpeed = 4.2;
let dazedStarScale = 12;

// Advanced Hydrodynamics & Movement
let advCruiseSpeed = 250;
let advSwimThrust = 440;
let advDashImpulse = 440;
let advDashThrust = 1040;
let advDashDuration = 0.35;
let advDashSettleDuration = 0.28;
let advRetractSettleDuration = 0.28;
let lmbDashBufferDuration = 0.50; // 0.50s buffer after LMB preventing RMB dash
let rmbDashBufferDuration = 0.50; // 0.50s buffer after RMB preventing LMB dash
let aiDashBufferMultiplier = 1.20; // AI bots have 20% longer dash buffer than player baseline (configurable, 5% increase)
let advStaminaRegen = 0.72;
let advRetractBonus = 1.25;
let advTurnSpeedNormal = 5.4;
let advTurnSpeedDash = 7.2;
let advSpeedCap = 680;
let advMaxSpineBend = 0.42;

// Player Control Mode & Twin-Stick Alignment Multipliers (Classic movement deprecated; always 'advanced')
let controlMode = 'advanced';
let advSwimStrafeMulti = 0.72;
let advSwimBacktrackMulti = 0.48;
let advDashStrafeMulti = 1.0;
let advDashBacktrackMulti = 1.0;
let controllerCursorEnabled = true;
let leftStickArrowEnabled = true;
let customMouseCursorEnabled = true;
let mouseAimIdleTimeout = 0.355;
let mouseAimIdleTimeoutDodgeball = 2.0;
let mouseIdleDelaySec = 0.5;
let mouseFadeOutSec = 0.5;
let mouseFadeInSec = 0.1;
let mouseClickDarkenFactor = 0.80;
let wasdSmoothRate = 16.0;
let gamepadMoveDeadzone = 0.16;
let gamepadAimDeadzone = 0.18;

// Advanced AI, Difficulty & Hotline
let aiDifficulty = 'advanced'; // 'advanced', 'simple'
let advAggroLimit = 3;
let advVisionDist = 820;
let advVisionCone = 360;
let aiDodgingEnabled = true;
let defaultAiDodgeChance = 0.75;
let flankerDodgeChance = 0.75;
let roboAiDodgeChance = 0.90;
let defaultAiZombieFightBackTime = 5.0;
let flankerZombieFightBackTime = 5.0;
let advFlankerWeight = 60;
let advClashStun = 0.38;
let advRoboClashStun = 0.45;
let advMaxReinforce = 5;
let advKillsPerReinforce = 2;
let advReinforceLifespan = 100.0;

// Utility AI Decision Tuning & Dash Telegraph Bounds (0.2s - 0.4s for side/reverse)
let aiSideDashTelegraphMin = 0.20;
let aiSideDashTelegraphMax = 0.40;
let aiReverseDashTelegraphMin = 0.20;
let aiReverseDashTelegraphMax = 0.40;
let aiUtilityHysteresisBonus = 0.14;
let aiUtilityDecisionInterval = 0.10;
let aiShieldBashWindupMin = 0.60;
let aiShieldBashWindupMax = 1.00;
let aiShieldBashCooldown = 10.0;
let aiWeaponSwingConfig = {
    sword: { windupMin: 0.24, windupMax: 0.34, executeDur: 0.20, recoverDur: 0.14, minRange: 65, maxRange: 195 },
    axe:   { windupMin: 0.36, windupMax: 0.48, executeDur: 0.24, recoverDur: 0.18, minRange: 60, maxRange: 185 },
    mace:  { windupMin: 0.42, windupMax: 0.56, executeDur: 0.28, recoverDur: 0.22, minRange: 55, maxRange: 175 }
};
let aiItemDangerWeights = {
    sword: 1.35,
    axe: 1.65,
    mace: 1.75,
    shield: 1.30,
    shieldBashWindup: 2.10,
    trident: 1.55,
    rubyWand: 1.65,
    miniMine: 1.85,
    unarmed: 0.70
};
let aiGroupAwarenessRadius = 620;
let aiOutnumberedRatio = 1.55;
let aiRetreatHealthThreshold = 0.25;
let aiRetreatStaminaThreshold = 0.18;
let aiFlankArcPreference = 1.15;
let aiTacticalHoldMin = 0.35;
let aiTacticalHoldMax = 0.70;
let aiUtilityWeights = {
    inkBlind: 1.00,
    fleeMine: 1.00,
    avoidInk: 0.96,
    sideDashEvade: 0.95,
    reverseDashEvade: 0.94,
    shieldBlock: 0.94,
    fleeZombie: 0.90,
    avoidBoundary: 0.88,
    shieldBash: 0.93,
    strategicRetreat: 0.86,
    seekXp: 0.84,
    coverLosBreak: 0.82,
    fireRubyWand: 0.89,
    meleeSwing: 0.90,
    kiteZoneControl: 0.72,
    throwTrident: 0.92,
    retreat: 0.78,
    throwMiniMine: 0.91,
    concussiveFollowup: 0.76,
    baitAndPunish: 0.75,
    tuskSwipe: 0.74,
    hitAndRun: 0.73,
    seekItem: 0.72,
    acrobatics: 0.72,
    regroup: 0.71,
    lunge: 0.70,
    flank: 0.64,
    approach: 0.58,
    roam: 0.30
};

// Advanced Anatomy, Healing & Leveling
let advFatalCutPercent = 0.50;
let advWoundedPenaltyOrg = 0.75;
let advWoundedPenaltyRobo = 0.06;
let advBaseTuskLen = 41.99; // 5% shorter by default (41.99 vs baseline 44.2)
let uiTheme = 'pretty'; // Universal Cobblestone & Sea UI
let menuBgTheme = 'light'; // 'light' (Limestone & Sea, default) or 'dark' (Deep-Sea Cobblestone)
let fpsCap = 120; // Frame rate cap in FPS (0 = uncapped display refresh)
let advBaseBodyWidth = 27.8;
let advBaseSegments = 11;
let advSegmentSpacing = 10.9;
let advSpawnInvuln = 2.0;
let advSpeedPerLv = 0.015;
let advRegenPerLv = 0.015;
let advLengthPerLv = 0.020;
let advWidthPerLv = 0.010;
let advTuskPerLv = 0.015;
let advCharge2Lv = 5;
let advCharge3Lv = 20;
let roboBaseFuelCapacity = 70;

// Tri-Faction (Organic, Robotic, Undead) Mobility, Turn Speed & Dash Multipliers
let organicTurnSpeedMulti = 0.95;   // 5% slower turn speed than original
let organicAccelMulti = 0.95;       // 5% slower acceleration than original
let roboTurnSpeedMulti = 1.10;      // 10% higher turn speed than original
let roboAccelMulti = 1.10;          // 10% higher acceleration than original
let zombieTurnSpeedMulti = 0.85;    // 15% slower turn speed than original
let zombieAccelMulti = 0.85;        // 15% slower acceleration than original
let zombieDashSpeedMulti = 0.85;    // 15% slower dash speed than original
let zombieRegenMulti = 0.68;        // 20% slower dash charge and segment regrowth (0.85 * 0.80 = 0.68)
let zombieTuskLengthMulti = 0.80;   // Zombie tusks are 20% shorter
let zombiePostDashSlowDuration = 3.0; // 3 seconds post-dash slow duration
let zombiePostDashSlowMulti = 0.85;   // 15% slower movement speed during post-dash fatigue

// Dash Turning Curve (1st 1/4th disabled, last 3/4th reduced by 15% for organics & zombies, configurable per faction)
let organicDashTurnLockRatio = 0.25;  // 1st 1/4th of dash turning is disabled (0.0 - 1.0)
let organicDashTurnLateMulti = 0.85;  // Last 3/4th of dash turn speed reduced by 15% (0.85x)
let zombieDashTurnLockRatio = 0.25;   // 1st 1/4th of dash turning is disabled (0.0 - 1.0)
let zombieDashTurnLateMulti = 0.85;   // Last 3/4th of dash turn speed reduced by 15% (0.85x)
let roboDashTurnLockRatio = 0.25;     // 1st 1/4th of dash turning is disabled (0.0 - 1.0)
let roboDashTurnLateMulti = 1.00;     // Full turn speed in late dash for robotics (1.00x)

// Player Dazed Penalties (50% movement speed, 50% turn speed, 50% dash stamina regen penalty)
let dazedMovementPenaltyMulti = 0.50;  // 50% movement speed while dazed
let dazedTurnPenaltyMulti = 0.50;      // 50% turn speed while dazed
let dazedDashRegenPenaltyMulti = 0.50; // 50% dash stamina recharge while dazed

// Advanced Mothership Boss & Drones
let advMothershipHP = 10;
let advMothershipGrace = 1.0;
let advMothershipRecoil = 500;
let advMothershipSpeed = 0.80;
let advMothershipAlertRad = 600;
let advMothershipActiveCap = 6;
let advMothershipDronePool = 6;
let advMothershipInitEscorts = 3;
let advMothershipUrgentFab = 1.0;
let advMothershipStdFab = 5.0;
let advMissionDuration = 120.0;
let advRoboAnglerChance = 75;
let advRoboAnglerSize = 5.8;

// v1.4.5 AI Pathfinding & Dynamic Shadows Globals
let aiPathfindingEnabled = true;
let aiPathLookahead = 240;
let dynamicShadowsEnabled = true;
let whaleVolumetricShadingEnabled = true; // 3D Accelerated Volumetric Normal-Mapped Lighting on Whale Bodies & Flippers
let prop3DParallaxEnabled = true;       // 3D Perspective Parallax Depth for Static Obstacles & Kelp Canopy
let propNormalMappingEnabled = true;    // Single-Pass Volumetric Normal Mapping & Sun Lighting for Props
let propLightingReliefStrength = 1.0;   // Height Relief multiplier for Obstacle Normal Mapping
let pointLightBloomEnabled = true;
let dynamicPointLightShadowsEnabled = true;
let globalShadowOpacity = 0.22;
let pointLightRadius = 650;

// Tusk Clash Bubble FX Globals
let clashBubbleAmount = 10;
let clashBubbleLifetime = 2.0;
let clashBubbleRiseSpeed = 65;
let clashBubbleWobble = 24;
let clashBubbleShadowsEnabled = true;
let clashBubbleShadowOpacity = 0.18;
let clashBubblePrematurePopEnabled = true;
let clashBubblePopFXEnabled = true;

// Dashing & Death Bubble Stream Globals
let dashBubblesEnabled = true;
let dashBubbleDensity = 50; // 50% default (half as many bubbles)
let dashBubbleDurationRatio = 0.50; // 50% default (only for 1/2 duration)
let dashBubblePrematurePopChance = 35; // 35% premature pop default

let postDashBubblesEnabled = true;
let postDashBubbleDuration = 1.0; // 1.0s
let postDashBubbleFrequency = 4.5; // 4.5/s default (halved frequency)

let deathBubblesEnabled = true;
let deathBubbleDuration = 3.0; // 3.0s
let deathBubbleFrequency = 8.0; // 8.0/s

// Ground Silt / Mud Disturbance Globals
let siltDisturbanceEnabled = true;
let siltAmount = 10;
let siltLifetime = 1.8;
let siltBaseSize = 14;
let siltSpreadSpeed = 55;
let siltTriggerDashStart = true;
let siltTriggerDashEnd = true;
let siltTriggerSharpTurn = true;
let siltTriggerRagdollFloor = true;
let siltTurnThreshold = 3.6;

// Dynamic Combat Recoil Multiplier
let combatRecoilMulti = 1.0;

// Density & Mass Scaling (Size & Segment Knockback / Daze Poise)
let densitySystemEnabled = true;
let densityKnockbackMulti = 1.0;
let densityDazeBaseThreshold = 160;
let densityDazeDurationMulti = 1.0;
let densitySegmentWeight = 0.65;
let densityMassScale = 1.0;

// Ragdoll Constraint passes & Gibs Toggles
let advRagdollConstraintIters = 3;
let gibsGlobalEnabled = true;
let gibsPlayerEnabled = true;
let gibsNarwhalsEnabled = true;
let gibsBossesEnabled = true;
let gibsRobowhalesEnabled = true;

// Cosmetics & Persistence
let cosmeticsOrganicDecals = true;
let cosmeticsOrganicScars = true;
let cosmeticsOrganicClothes = true;
let tuskStainingEnabled = true;     // Toggleable Organic Tusk Blood Staining & Decals
let tuskSlashRibbonEnabled = true;  // Toggleable Tusk Slipstream Crescent Ribbon FX
let tuskSlashWhipThreshold = 460;   // Instantaneous tusk tip speed threshold (px/s) for whip activation
let tuskSlashMaxWidth = 26;         // Max width (px) of outer ice-cyan slipstream ribbon
let tuskSlashRazorWidth = 9;        // Max width (px) of inner pure white razor edge
let sliceFXEnabled = true;          // Toggleable Animated Swooping Sword Slice FX
let sliceFXScale = 1.0;             // Size scale of swooping slice FX
let sliceFXDuration = 0.34;         // Animation duration of swooping slice FX (20% longer than 0.28s)
let sliceFXWidthScale = 0.65;       // 35% skinnier crescent thickness by default (0.65x)
let sliceFXBaseOpacity = 0.80;      // 80% opaque by default
let sliceFXThicknessMin = 0.80;     // Differ 20% min thickness multiplier (0.80x)
let sliceFXThicknessMax = 1.20;     // Differ 20% max thickness multiplier (1.20x)
let sliceFXOpacityMin = 0.64;       // Differ 20% min opacity multiplier (0.80 * 0.80)
let sliceFXOpacityMax = 0.96;       // Differ 20% max opacity multiplier (0.80 * 1.20)
let sliceFXShadingEnabled = true;   // Volumetric shading gradient across blade
let sliceFXBlurEnabled = true;      // Gaussian shadow aura and motion-blur trailing echos on slice FX
let sliceFXBlurAmount = 8.0;        // Blur radius in px for slice FX
let tuskClashFXEnabled = true;       // Toggleable Tusk Clash Strike Slash FX
let tuskClashFXDuration = 0.75;      // Animation duration of tusk clash slash FX (0.75s default)
let tuskClashFXLengthScale = 0.95;   // Length scale of tusk clash slash FX (5% shorter default)
let tuskClashFXWidthScale = 0.85;    // Thickness scale of tusk clash slash FX (15% thinner default)
let harpoonScrapeFXEnabled = true;   // Debris particles moving in harpoon direction when scraping tusk/obstacle
let harpoonImpactFXEnabled = true;   // Direct collision impact FX on tusk or obstacle anchors (80% opacity)
let harpoonMotionBlurEnabled = true;  // Speed-proportional motion blur for flying harpoon and rope tether
let harpoonShadowEnabled = true;      // Dynamic elevation and seabed contact shadows for harpoon and rope
let harpoonReticleEnabled = true;     // 3-line cursor-following aim reticle for harpoon whale
let harpoonReelSpeed = 160;           // Speed (px/s) at which anchored whales are reeled into the shaft
let headshotRequireDash = true;     // Headshots are only possible when actively dashing
let dashBlurEffectEnabled = true;   // Speed-proportional motion blur on dashing whales and their shadows
let cosmeticsPlayerHat = 0;
let cosmeticsPlayerCape = 0;
let cosmeticsBotHatChance = 35;
let cosmeticsBotCapeChance = 25;
let ragdollKeepCosmeticsEnabled = true;

// Camera & Viewport Parameters
let cameraFollowSpeed = 6.5;       // Camera tracking responsiveness (6.5 default lag)
let cameraDeadFollowSpeed = 14.4;   // Death camera tracking responsiveness (14.4 = 10% smoother than 16.0)
let cameraLookahead = 0.0;         // Velocity lookahead lead in seconds
let cameraDynamicZoomEnabled = true; // Smooth dynamic FOV expansion during high-speed dashes
let cameraDynamicZoomAmount = 0.97; // Target zoom scale during dash (0.97 = 3% FOV expansion)
let cameraShakeEnabled = false;      // GSAP-damped screen shake on impacts (Disabled by default)
let cameraShakeIntensity = 1.0;     // Global multiplier for screen-shake damping

// Water Shaders & Refraction (pixi-filters)
let waterFiltersEnabled = true;     // PixiFilters water color and depth adjustment
let waterShockwavesEnabled = false;  // ShockwaveFilter fluid ripples on tusk clashes (Disabled by default)
let waterWarpEnabled = true;         // Light Warp / Refraction enabled by default
let waterWarpStrength = 0.50;        // 50% default (re-scaled: 50% equals original 10% distortion)
let waterWarpSpeed = 1.0;
let waterWarpFrequency = 1.0;
let entityBlurAmount = 0.0;         // Steady soft blur on moving entities (0% default; configurable in FX & Shaders)
let environmentBlurAmount = 0.0;    // Steady soft blur on terrain, props & foliage (0% default; configurable in FX & Shaders)

// Bioluminescent Lighting & Bloom (pixi-filters GlowFilter)
let pointLightBloomStrength = 0.85; // Light bloom multiplier
let anglerBulbGlowEnabled = true;   // Angler lure bioluminescent glow
let roboBeaconGlowEnabled = true;   // Robot optics & antenna beacon glow
let forcefieldGlowEnabled = false;   // Mystical protection / active shield GlowFilter (Disabled by default)

// Combat FX & Motion Easing (GSAP)
let elasticRecoilEnabled = true;    // GSAP elastic ease recoil kickback on clashes

// GPU Particles & Spatial Culling (PixiParticles & pixi-cull)
let gpuParticlesEnabled = true;     // PixiParticles hardware emitter streaming
let cullingEnabled = true;          // 2D Spatial-Hash frustum culling

// Runtime Entity Containers
let width = window.innerWidth;
let height = window.innerHeight;
let camera = { x: 0, y: 0 };
let dodgeballCameraLookaheadFactor = 0.0; // Dynamic 5% camera lookahead factor while holding a dodgeball
let mouse = { x: width / 2, y: height / 2 };
let isInputDashing = false;
let isInputRetracting = false;
let entities = [];
let ragdollPieces = [];
let particles = [];
let bloodDroplets = [];
let bubbleParticles = [];
let siltParticles = [];
let inkParticles = [];
let electricSparks = [];
let antennaRays = [];
let floatingTexts = [];
let player = null;
let lastTime = 0;
let isGameOver = false;
let playerDeathTimer = 0;
let playerHeadRagdoll = null;

function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    if (typeof rendererPixi !== 'undefined' && rendererPixi && typeof rendererPixi.resize === 'function') {
        rendererPixi.resize(width, height);
    }
}
window.addEventListener('resize', resize);
resize();

function rollWeightedArchetype() {
    return 'DEFAULT';
}

// Universal Dynamic Config Engine (Clean Integrated Registry)
window.ConfigRegistry = {
    version: '1.4.4',
    AUTO_CONFIG_KEY: 'narwhale_auto_config_v1',
    SCHEMA_VERSION: 1,
    SAVE_DEBOUNCE_MS: 180,
    bindings: new Map(),
    _isHydrating: false,
    _saveTimer: null,
    _savePending: false,
    _lifecycleBound: false,
    _hydrated: false,
    autoState: null,

    _getStorage() {
        try {
            if (typeof localStorage !== 'undefined' && localStorage) return localStorage;
            if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
        } catch (e) {}
        return null;
    },

    _parseBool(val) {
        if (typeof val === 'boolean') return val;
        if (typeof val === 'string') {
            const s = val.trim().toLowerCase();
            if (s === 'false' || s === '0' || s === '' || s === 'off' || s === 'no' || s === 'null' || s === 'undefined') {
                return false;
            }
            return true;
        }
        return Boolean(val);
    },

    _isButtonElement(el) {
        if (!el) return false;
        const tag = (typeof el.tagName === 'string') ? el.tagName.toUpperCase() : '';
        if (tag === 'BUTTON') return true;
        const t = (typeof el.type === 'string') ? el.type.toLowerCase() : '';
        return t === 'button' || t === 'submit' || t === 'reset';
    },

    _syncCheatToggleButtons() {
        const readVar = (name) => {
            try {
                if (typeof window !== 'undefined' && typeof window.eval === 'function') {
                    return Boolean(window.eval(name));
                }
                return Boolean((1, eval)(name));
            } catch (e) {
                return Boolean(typeof window !== 'undefined' && window[name]);
            }
        };
        if (typeof document === 'undefined' || !document.getElementById) return;
        const invBtn = document.getElementById('btnCheatInvincible');
        if (invBtn) {
            const on = readVar('cheatInvincible');
            invBtn.innerText = `God Mode: ${on ? 'ON' : 'OFF'}`;
            invBtn.className = on
                ? 'stone-btn-amber w-full py-1.5 px-2 text-center'
                : 'stone-btn w-full py-1.5 px-2 text-center';
        }
        const infBtn = document.getElementById('btnCheatInfDash');
        if (infBtn) {
            const on = readVar('cheatInfiniteDashes');
            infBtn.innerText = `Infinite Dashes: ${on ? 'ON' : 'OFF'}`;
            infBtn.className = on
                ? 'stone-btn-amber w-full py-1.5 px-2 text-center'
                : 'stone-btn w-full py-1.5 px-2 text-center';
        }
    },

    _mapSizeToLabel(size) {
        if (size === 'small' || size === 'medium' || size === 'large') return size;
        const n = Number(size);
        if (n === 2200) return 'small';
        if (n === 4800) return 'large';
        return 'medium';
    },

    _labelToMapSize(label) {
        if (typeof label === 'number' && !Number.isNaN(label) && label > 0) return label;
        if (label === 'small') return 2200;
        if (label === 'large') return 4800;
        return 3400;
    },

    _normalizeGroundChoice(theme) {
        if (theme === 'sand' || theme === 'sand_light') return 'sand';
        if (theme === 'blank' || theme === 'default') return 'blank';
        return theme || 'sand';
    },

    getDefaultPayload() {
        const defaultPayload = {
            version: this.version,
            timestamp: new Date().toISOString(),
            variables: {},
            domControls: {}
        };

        for (const [varName, meta] of this.bindings.entries()) {
            defaultPayload.variables[varName] = meta.defaultValue;
            defaultPayload[varName] = meta.defaultValue;
            if (meta.elementId) {
                const uiVal = (meta.transform && meta.transform.toUI) ? meta.transform.toUI(meta.defaultValue) : meta.defaultValue;
                defaultPayload.domControls[meta.elementId] = uiVal;
            }
        }

        // Non-primary mirror controls (all primary defaults are derived from R.register above)
        defaultPayload.domControls['mmSelAiDifficulty'] = 'advanced';
        return defaultPayload;
    },

    getDefaultAutoState() {
        const getDef = (k, fallback) => this.bindings.has(k) ? this.bindings.get(k).defaultValue : fallback;
        return {
            schemaVersion: this.SCHEMA_VERSION,
            updatedAt: 0,
            bootupCompleted: false,
            bootupChoices: {
                uiTheme: getDef('uiTheme', 'pretty'),
                menuBgTheme: getDef('menuBgTheme', 'light'),
                groundTheme: this._normalizeGroundChoice(getDef('arenaTheme', 'sand_light')),
                effectsEnabled: Boolean(getDef('siltDisturbanceEnabled', true) && getDef('dashBubblesEnabled', true)),
                controlMode: getDef('controlMode', 'advanced')
            },
            modeState: {
                currentMode: getDef('currentMode', 'HARVEST'),
                mapSize: this._mapSizeToLabel(getDef('ARENA_SIZE', 3400)),
                aiByMode: {
                    ffa: { bots: getDef('targetCountFFA', 9) },
                    tdm: { friendly: getDef('targetFriendlyTDM', 4), enemy: getDef('targetEnemyTDM', 5) },
                    dodgeball: { friendly: 3, enemy: 3 },
                    harvest: { bots: 6 },
                    infection: { bots: 8 }
                }
            },
            registrySnapshot: {
                variables: {},
                domControls: {}
            }
        };
    },

    ensureAutoState() {
        if (!this.autoState || typeof this.autoState !== 'object') {
            this.autoState = this.getDefaultAutoState();
        }
        if (!this.autoState.bootupChoices) {
            this.autoState.bootupChoices = this.getDefaultAutoState().bootupChoices;
        }
        if (!this.autoState.modeState) {
            this.autoState.modeState = this.getDefaultAutoState().modeState;
        }
        if (!this.autoState.modeState.aiByMode) {
            this.autoState.modeState.aiByMode = this.getDefaultAutoState().modeState.aiByMode;
        }
        return this.autoState;
    },

    bindAutoSaveLifecycle() {
        if (this._lifecycleBound) return;
        this._lifecycleBound = true;
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('beforeunload', () => {
                if (this._savePending) this.flushAutoConfigSave();
            });
        }
        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            document.addEventListener('visibilitychange', () => {
                if (document.hidden && this._savePending) this.flushAutoConfigSave();
            });
        }
    },

    loadAutoConfigRaw() {
        const storage = this._getStorage();
        if (!storage) return null;
        try {
            const raw = storage.getItem(this.AUTO_CONFIG_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
            if (parsed.schemaVersion !== this.SCHEMA_VERSION) return null;
            return parsed;
        } catch (e) {
            return null;
        }
    },

    buildAutoConfigPayload() {
        const state = this.ensureAutoState();
        const snapshot = this.exportAll();
        const aiCopy = {};
        const srcAi = state.modeState.aiByMode || {};
        const aiKeys = Object.keys(srcAi);
        for (let i = 0; i < aiKeys.length; i++) {
            const k = aiKeys[i];
            if (srcAi[k] && typeof srcAi[k] === 'object') {
                aiCopy[k] = Object.assign({}, srcAi[k]);
            }
        }
        return {
            schemaVersion: this.SCHEMA_VERSION,
            updatedAt: Date.now(),
            bootupCompleted: Boolean(state.bootupCompleted),
            bootupChoices: Object.assign({}, state.bootupChoices),
            modeState: {
                currentMode: state.modeState.currentMode,
                mapSize: state.modeState.mapSize,
                aiByMode: aiCopy
            },
            registrySnapshot: {
                variables: snapshot.variables || {},
                domControls: snapshot.domControls || {}
            }
        };
    },

    flushAutoConfigSave() {
        if (this._saveTimer !== null) {
            if (typeof clearTimeout === 'function') {
                clearTimeout(this._saveTimer);
            }
            this._saveTimer = null;
        }
        this._savePending = false;
        const storage = this._getStorage();
        if (!storage) return null;
        try {
            const payload = this.buildAutoConfigPayload();
            this.autoState.updatedAt = payload.updatedAt;
            this.autoState.registrySnapshot = payload.registrySnapshot;
            storage.setItem(this.AUTO_CONFIG_KEY, JSON.stringify(payload));
            return payload;
        } catch (e) {
            return null;
        }
    },

    saveAutoConfig(opts) {
        if (this._isHydrating && !(opts && opts.force)) return false;
        this.bindAutoSaveLifecycle();
        this._savePending = true;
        if (opts && opts.immediate) {
            this.flushAutoConfigSave();
            return true;
        }
        if (this._saveTimer !== null && typeof clearTimeout === 'function') {
            clearTimeout(this._saveTimer);
            this._saveTimer = null;
        }
        if (typeof setTimeout === 'function') {
            this._saveTimer = setTimeout(() => {
                this._saveTimer = null;
                this.flushAutoConfigSave();
            }, this.SAVE_DEBOUNCE_MS);
        }
        return true;
    },

    updateBootupChoice(key, value, immediate = true) {
        if (this._isHydrating) return;
        const state = this.ensureAutoState();
        state.bootupChoices[key] = value;
        this.saveAutoConfig({ immediate: Boolean(immediate) });
    },

    setBootupCompleted(completed, immediate = true) {
        if (this._isHydrating) return;
        const state = this.ensureAutoState();
        state.bootupCompleted = Boolean(completed);
        this.saveAutoConfig({ immediate: Boolean(immediate) });
    },

    updateModeAiCount(mode, counts, immediate = false) {
        if (this._isHydrating || !counts || typeof counts !== 'object') return;
        const state = this.ensureAutoState();
        const modeKey = String(mode || 'ffa').toLowerCase();
        if (!state.modeState.aiByMode[modeKey] || typeof state.modeState.aiByMode[modeKey] !== 'object') {
            state.modeState.aiByMode[modeKey] = {};
        }
        const target = state.modeState.aiByMode[modeKey];
        const keys = Object.keys(counts);
        for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            const n = Number(counts[k]);
            if (!Number.isNaN(n)) target[k] = Math.round(n);
        }
        this.saveAutoConfig({ immediate: Boolean(immediate) });
    },

    getModeAiCounts(mode) {
        const state = this.ensureAutoState();
        const modeKey = String(mode || '').toLowerCase();
        const entry = state.modeState.aiByMode[modeKey];
        return (entry && typeof entry === 'object') ? entry : null;
    },

    updateModeState(patch, immediate = true) {
        if (this._isHydrating || !patch || typeof patch !== 'object') return;
        const state = this.ensureAutoState();
        if (patch.currentMode !== undefined && patch.currentMode !== null) {
            state.modeState.currentMode = String(patch.currentMode);
        }
        if (patch.mapSize !== undefined && patch.mapSize !== null) {
            state.modeState.mapSize = this._mapSizeToLabel(patch.mapSize);
        }
        this.saveAutoConfig({ immediate: Boolean(immediate) });
    },

    applySavedBootupChoices() {
        const state = this.ensureAutoState();
        const c = state.bootupChoices;
        if (!c) return;
        if (typeof applyUITheme === 'function' && c.uiTheme !== undefined) {
            applyUITheme(c.uiTheme);
        }
        if (typeof applyMenuBgTheme === 'function' && c.menuBgTheme !== undefined) {
            applyMenuBgTheme(c.menuBgTheme);
        }
        if (typeof applyGroundTheme === 'function' && c.groundTheme !== undefined) {
            applyGroundTheme(c.groundTheme);
        }
        if (typeof applyEffectsTheme === 'function' && c.effectsEnabled !== undefined) {
            applyEffectsTheme(Boolean(c.effectsEnabled));
        }
        if (typeof applyControlMode === 'function' && c.controlMode !== undefined) {
            applyControlMode(c.controlMode);
        }
    },

    hydrateAutoConfig() {
        this.bindAutoSaveLifecycle();
        const defaults = this.getDefaultPayload();
        const defaultState = this.getDefaultAutoState();
        const saved = this.loadAutoConfigRaw();

        if (!saved) {
            this.autoState = defaultState;
            this._hydrated = true;
            return { restored: false, state: this.autoState };
        }

        const mergedState = defaultState;
        const mergedPayload = {
            version: defaults.version,
            timestamp: defaults.timestamp,
            variables: Object.assign({}, defaults.variables),
            domControls: Object.assign({}, defaults.domControls)
        };

        mergedState.updatedAt = Number(saved.updatedAt) || 0;
        mergedState.bootupCompleted = Boolean(saved.bootupCompleted);
        if (saved.bootupChoices && typeof saved.bootupChoices === 'object') {
            Object.assign(mergedState.bootupChoices, saved.bootupChoices);
        }
        if (saved.modeState && typeof saved.modeState === 'object') {
            if (typeof saved.modeState.currentMode === 'string' && saved.modeState.currentMode) {
                mergedState.modeState.currentMode = saved.modeState.currentMode;
            }
            if (saved.modeState.mapSize !== undefined && saved.modeState.mapSize !== null) {
                mergedState.modeState.mapSize = this._mapSizeToLabel(saved.modeState.mapSize);
            }
            if (saved.modeState.aiByMode && typeof saved.modeState.aiByMode === 'object') {
                const aiKeys = Object.keys(saved.modeState.aiByMode);
                for (let i = 0; i < aiKeys.length; i++) {
                    const k = aiKeys[i];
                    const val = saved.modeState.aiByMode[k];
                    if (val && typeof val === 'object') {
                        mergedState.modeState.aiByMode[k] = Object.assign({}, mergedState.modeState.aiByMode[k], val);
                    }
                }
            }
        }
        if (saved.registrySnapshot && typeof saved.registrySnapshot === 'object') {
            if (saved.registrySnapshot.variables && typeof saved.registrySnapshot.variables === 'object') {
                Object.assign(mergedPayload.variables, saved.registrySnapshot.variables);
            }
            if (saved.registrySnapshot.domControls && typeof saved.registrySnapshot.domControls === 'object') {
                Object.assign(mergedPayload.domControls, saved.registrySnapshot.domControls);
            }
            mergedState.registrySnapshot = {
                variables: Object.assign({}, mergedPayload.variables),
                domControls: Object.assign({}, mergedPayload.domControls)
            };
        }

        // Prevent default domControls entries from clobbering bound variables synced in Loop 1 of importAll()
        for (const [, meta] of this.bindings.entries()) {
            if (meta.elementId && mergedPayload.variables[meta.varName] !== undefined) {
                const savedDom = saved && saved.registrySnapshot && saved.registrySnapshot.domControls;
                if (!savedDom || savedDom[meta.elementId] === undefined) {
                    delete mergedPayload.domControls[meta.elementId];
                }
            }
        }

        // Heal older auto-configs where <button>.value = false coerced to "false" -> Boolean("false") === true
        // and never auto-enable player cheats across reloads/updates.
        mergedPayload.variables.cheatInvincible = false;
        mergedPayload.variables.cheatInfiniteDashes = false;
        mergedPayload.cheatInvincible = false;
        mergedPayload.cheatInfiniteDashes = false;
        delete mergedPayload.domControls.btnCheatInvincible;
        delete mergedPayload.domControls.btnCheatInfDash;
        if (mergedState.registrySnapshot && mergedState.registrySnapshot.variables) {
            mergedState.registrySnapshot.variables.cheatInvincible = false;
            mergedState.registrySnapshot.variables.cheatInfiniteDashes = false;
        }
        if (mergedState.registrySnapshot && mergedState.registrySnapshot.domControls) {
            delete mergedState.registrySnapshot.domControls.btnCheatInvincible;
            delete mergedState.registrySnapshot.domControls.btnCheatInfDash;
        }

        // Classic movement is officially deprecated: always hydrate controlMode to 'advanced'.
        if (mergedState.bootupChoices) {
            mergedState.bootupChoices.controlMode = 'advanced';
        }
        mergedPayload.variables.controlMode = 'advanced';
        mergedPayload.controlMode = 'advanced';
        if (mergedPayload.domControls && mergedPayload.domControls.selControlMode !== undefined) {
            mergedPayload.domControls.selControlMode = 'advanced';
        }
        if (mergedState.registrySnapshot && mergedState.registrySnapshot.variables) {
            mergedState.registrySnapshot.variables.controlMode = 'advanced';
        }
        if (mergedState.registrySnapshot && mergedState.registrySnapshot.domControls && mergedState.registrySnapshot.domControls.selControlMode !== undefined) {
            mergedState.registrySnapshot.domControls.selControlMode = 'advanced';
        }

        const prevHydrating = this._isHydrating;
        this._isHydrating = true;
        try {
            this.autoState = mergedState;
            this.importAll(mergedPayload);
            if (saved && saved.bootupChoices) {
                this.applySavedBootupChoices();
            }
            this._hydrated = true;
        } finally {
            this._isHydrating = prevHydrating;
        }

        return { restored: true, state: this.autoState };
    },

    register(varName, elementId, defaultValue, type = 'float', transform = null) {
        this.bindings.set(varName, { varName, elementId, defaultValue, type, transform });
        if (elementId) {
            const el = document.getElementById(elementId);
            if (el) { if (!el.dataset) el.dataset = {}; if (!el.dataset.config) el.dataset.config = varName; }
        }
    },

    discoverDOMInputs() {
        const containerIds = ['settingsWindow', 'themeMenuPanel', 'mainMenuScreen'];
        containerIds.forEach(id => {
            const container = document.getElementById(id);
            if (!container || !container.querySelectorAll) return;
            const inputs = container.querySelectorAll('input[type="range"], input[type="checkbox"], input[type="number"], select');
            inputs.forEach(el => {
                if (!el.id || el.id === 'fileImportConfig') return;
                let alreadyBound = false;
                for (let b of this.bindings.values()) {
                    if (b.elementId === el.id) { alreadyBound = true; break; }
                }
                if (!alreadyBound) {
                    if (!el.dataset) el.dataset = {};
                    if (!el.dataset.config) el.dataset.config = el.id;
                }
            });
        });
    },

    exportAll() {
        this.discoverDOMInputs();
        const payload = {
            version: this.version,
            timestamp: new Date().toISOString(),
            variables: {},
            domControls: {}
        };

        for (const [varName, meta] of this.bindings.entries()) {
            let currentVal;
            if (meta.elementId) {
                const el = document.getElementById(meta.elementId);
                if (el && !this._isButtonElement(el)) {
                    const rawUI = el.type === 'checkbox' ? Boolean(el.checked) : (el.type === 'range' || el.type === 'number' ? parseFloat(el.value) : el.value);
                    if (rawUI !== undefined && rawUI !== null && !Number.isNaN(rawUI)) {
                        currentVal = (meta.transform && meta.transform.fromUI) ? meta.transform.fromUI(rawUI) : rawUI;
                    }
                }
            }
            if (currentVal === undefined) {
                try {
                    if (typeof window !== 'undefined' && typeof window.eval === 'function') {
                        currentVal = window.eval(varName);
                    } else {
                        currentVal = (1, eval)(varName);
                    }
                } catch (e) {
                    try { currentVal = (typeof window !== 'undefined') ? window[varName] : undefined; } catch (err) {}
                }
            }
            if (currentVal === undefined) currentVal = meta.defaultValue;
            if (currentVal !== undefined && currentVal !== null) {
                if (meta.type === 'bool') currentVal = this._parseBool(currentVal);
                else if (meta.type === 'int') {
                    const n = Number(currentVal);
                    if (!Number.isNaN(n)) currentVal = Math.round(n);
                } else if (meta.type === 'float') {
                    const n = Number(currentVal);
                    if (!Number.isNaN(n)) currentVal = n;
                } else if (meta.type === 'string') currentVal = String(currentVal);
            }
            payload[varName] = currentVal;
            payload.variables[varName] = currentVal;
        }

        const containerIds = ['settingsWindow', 'themeMenuPanel', 'mainMenuScreen'];
        containerIds.forEach(id => {
            const container = document.getElementById(id);
            if (!container || !container.querySelectorAll) return;
            const inputs = container.querySelectorAll('input[type="range"], input[type="checkbox"], input[type="number"], select');
            inputs.forEach(el => {
                if (!el.id || el.id === 'fileImportConfig') return;
                const val = el.type === 'checkbox' ? Boolean(el.checked) : (el.type === 'range' || el.type === 'number' ? parseFloat(el.value) : el.value);
                payload.domControls[el.id] = val;
                const configKey = (el.dataset && el.dataset.config) ? el.dataset.config : el.id;
                if (payload[configKey] === undefined) {
                    payload[configKey] = val;
                }
                if (payload.variables[configKey] === undefined) {
                    payload.variables[configKey] = val;
                }
            });
        });
        return payload;
    },

    importAll(cfg) {
        if (!cfg || typeof cfg !== 'object') return false;
        this.discoverDOMInputs();

        const varsSource = cfg.variables || cfg;
        const domSource = cfg.domControls || {};

        const dispatchDomEvent = (el, type) => {
            if (!el || typeof el.dispatchEvent !== 'function') return;
            try {
                const ev = (typeof Event !== 'undefined') ? new Event(type, { bubbles: true }) : { type: type, bubbles: true };
                el.dispatchEvent(ev);
            } catch (e) {}
        };

        const syncElement = (el, uiValue) => {
            if (!el || uiValue === undefined || uiValue === null) return;
            if (this._isButtonElement(el)) return;
            if (el.type === 'checkbox') {
                el.checked = this._parseBool(uiValue);
                dispatchDomEvent(el, 'input');
                dispatchDomEvent(el, 'change');
            } else {
                el.value = uiValue;
                dispatchDomEvent(el, 'input');
                dispatchDomEvent(el, 'change');
            }
        };

        for (const [varName, meta] of this.bindings.entries()) {
            let incomingVal = varsSource[varName] !== undefined ? varsSource[varName] : cfg[varName];
            if (incomingVal === undefined && meta.elementId && domSource[meta.elementId] !== undefined) {
                const rawDOM = domSource[meta.elementId];
                incomingVal = (meta.transform && meta.transform.fromUI) ? meta.transform.fromUI(rawDOM) : rawDOM;
            }
            if (incomingVal === undefined) continue;

            if (meta.type === 'bool') incomingVal = this._parseBool(incomingVal);
            else if (meta.type === 'int') incomingVal = Math.round(Number(incomingVal));
            else if (meta.type === 'float') incomingVal = Number(incomingVal);
            else if (meta.type === 'string') incomingVal = String(incomingVal);

            try {
                const ser = typeof incomingVal === 'string' ? JSON.stringify(incomingVal) : incomingVal;
                if (typeof window !== 'undefined' && typeof window.eval === 'function') {
                    window.eval(`${varName} = ${ser}`);
                } else {
                    (1, eval)(`${varName} = ${ser}`);
                }
            } catch (e) {
                if (typeof window !== 'undefined') window[varName] = incomingVal;
            }

            if (meta.elementId) {
                const el = document.getElementById(meta.elementId);
                if (el) {
                    const uiVal = (meta.transform && meta.transform.toUI) ? meta.transform.toUI(incomingVal) : incomingVal;
                    syncElement(el, uiVal);
                }
            }
        }

        for (const [domId, domVal] of Object.entries(domSource)) {
            const el = document.getElementById(domId);
            if (el) syncElement(el, domVal);
        }

        const cfgEls = document.querySelectorAll ? document.querySelectorAll('[data-config]') : [];
        cfgEls.forEach(el => {
            const key = el.dataset.config;
            if (cfg[key] !== undefined && !this.bindings.has(key)) {
                syncElement(el, cfg[key]);
                try {
                    const ser = typeof cfg[key] === 'string' ? JSON.stringify(cfg[key]) : cfg[key];
                    if (typeof window !== 'undefined' && typeof window.eval === 'function') {
                        window.eval(`${key} = ${ser}`);
                    } else {
                        (1, eval)(`${key} = ${ser}`);
                    }
                } catch (e) {
                    if (typeof window !== 'undefined') window[key] = cfg[key];
                }
            }
        });

        if (typeof updatePerfCapReadout === 'function') {
            updatePerfCapReadout();
        }
        this._syncCheatToggleButtons();

        // UI & Ground Theme synchronization (Cobblestone & Sea UI is universal)
        if (varsSource.uiTheme !== undefined || domSource.selUITheme !== undefined) {
            const activeUITheme = varsSource.uiTheme !== undefined ? varsSource.uiTheme : domSource.selUITheme;
            if (typeof applyUITheme === 'function') {
                applyUITheme(activeUITheme);
            } else if (typeof document !== 'undefined' && document.body) {
                document.body.classList.add('ui-theme-pretty');
                document.body.classList.remove('ui-theme-classic');
            }
        }

        if (varsSource.menuBgTheme !== undefined || domSource.selMenuBgTheme !== undefined) {
            const activeMenuBgTheme = varsSource.menuBgTheme !== undefined ? varsSource.menuBgTheme : domSource.selMenuBgTheme;
            if (typeof applyMenuBgTheme === 'function') {
                applyMenuBgTheme(activeMenuBgTheme);
            } else if (typeof document !== 'undefined' && document.body) {
                if (activeMenuBgTheme === 'dark') {
                    document.body.classList.add('menu-bg-dark');
                    document.body.classList.remove('menu-bg-light');
                } else {
                    document.body.classList.add('menu-bg-light');
                    document.body.classList.remove('menu-bg-dark');
                }
            }
        }

        if (varsSource.arenaTheme !== undefined || domSource.selArenaTheme !== undefined) {
            const activeArenaTheme = varsSource.arenaTheme !== undefined ? varsSource.arenaTheme : domSource.selArenaTheme;
            if (typeof applyGroundTheme === 'function') {
                applyGroundTheme(activeArenaTheme);
            } else {
                try {
                    if (typeof window !== 'undefined' && typeof window.eval === 'function') {
                        window.eval(`arenaTheme = ${JSON.stringify(activeArenaTheme)}`);
                    } else {
                        (1, eval)(`arenaTheme = ${JSON.stringify(activeArenaTheme)}`);
                    }
                } catch (e) {
                    if (typeof window !== 'undefined') window.arenaTheme = activeArenaTheme;
                }
                if (typeof rebuildDecorSpatialIndex === 'function') rebuildDecorSpatialIndex();
            }
        }

        if (varsSource.aiDifficulty !== undefined || domSource.selAiDifficulty !== undefined || domSource.mmSelAiDifficulty !== undefined) {
            const diff = varsSource.aiDifficulty || domSource.selAiDifficulty || domSource.mmSelAiDifficulty || 'advanced';
            if (typeof updateAiDifficulty === 'function') {
                updateAiDifficulty(diff);
            } else {
                try {
                    if (typeof window !== 'undefined' && typeof window.eval === 'function') {
                        window.eval(`aiDifficulty = ${JSON.stringify(diff)}`);
                    } else {
                        (1, eval)(`aiDifficulty = ${JSON.stringify(diff)}`);
                    }
                } catch (e) {
                    if (typeof window !== 'undefined') window.aiDifficulty = diff;
                }
                const el1 = document.getElementById('selAiDifficulty');
                if (el1) el1.value = diff;
                const el2 = document.getElementById('mmSelAiDifficulty');
                if (el2) el2.value = diff;
            }
        }

        if (varsSource.obstacleSetting !== undefined || domSource.selObstacles !== undefined) {
            const obsVal = varsSource.obstacleSetting || domSource.selObstacles || 'sparse';
            try {
                if (typeof window !== 'undefined' && typeof window.eval === 'function') {
                    window.eval(`obstacleSetting = ${JSON.stringify(obsVal)}`);
                } else {
                    (1, eval)(`obstacleSetting = ${JSON.stringify(obsVal)}`);
                }
            } catch (e) {
                if (typeof window !== 'undefined') window.obstacleSetting = obsVal;
            }
            const elObs = document.getElementById('selObstacles');
            if (elObs && elObs.value !== obsVal) elObs.value = obsVal;
            if (typeof generateDeepSeaObstacles === 'function') {
                generateDeepSeaObstacles();
            }
        }

        // Theme Menu visual sub-panel synchronization
        if (typeof ambientDecorEnabled !== 'undefined') {
            const subDecor = document.getElementById('subDecorToggles');
            if (subDecor) {
                subDecor.style.opacity = ambientDecorEnabled ? '1' : '0.4';
                subDecor.style.pointerEvents = ambientDecorEnabled ? 'auto' : 'none';
            }
        }
        if (typeof foliageEnabled !== 'undefined') {
            const subFoliage = document.getElementById('subFoliageToggles');
            if (subFoliage) {
                subFoliage.style.opacity = foliageEnabled ? '1' : '0.4';
                subFoliage.style.pointerEvents = foliageEnabled ? 'auto' : 'none';
            }
        }
        if (typeof faunaEnabled !== 'undefined') {
            const subFauna = document.getElementById('subFaunaToggles');
            if (subFauna) {
                subFauna.style.opacity = faunaEnabled ? '1' : '0.4';
                subFauna.style.pointerEvents = faunaEnabled ? 'auto' : 'none';
            }
        }
        if (typeof waterShader !== 'undefined') {
            const subWater = document.getElementById('subWaterShaderSliders');
            if (subWater) {
                subWater.style.display = (waterShader === 'none') ? 'none' : 'block';
            }
        }
        if (typeof buildDecorChunks === 'function' && typeof ARENA_SIZE !== 'undefined') {
            buildDecorChunks(ARENA_SIZE);
        }
        if (typeof initEnvironment === 'function' && typeof ARENA_SIZE !== 'undefined') {
            initEnvironment(ARENA_SIZE);
        }

        try {
            if (typeof player !== 'undefined' && player && player.visualVariant) {
                if (typeof cosmeticsPlayerHat !== 'undefined') player.visualVariant.hatType = cosmeticsPlayerHat;
                if (typeof cosmeticsPlayerCape !== 'undefined') player.visualVariant.capeType = cosmeticsPlayerCape;
            }
            if (typeof advMothershipActiveCap !== 'undefined') advMothershipDronePool = advMothershipActiveCap;
            if (typeof InputManager !== 'undefined' && InputManager && typeof InputManager.setDeadzones === 'function') {
                InputManager.setDeadzones(gamepadMoveDeadzone, gamepadAimDeadzone);
            }
            if (typeof refreshAllLiveEntitiesStats === 'function') refreshAllLiveEntitiesStats();
        } catch (e) {}

        return true;
    },

    resetToDefaults() {
        if (this._saveTimer !== null) {
            if (typeof clearTimeout === 'function') clearTimeout(this._saveTimer);
            this._saveTimer = null;
        }
        this._savePending = false;

        const defaultPayload = this.getDefaultPayload();
        const prevHydrating = this._isHydrating;
        this._isHydrating = true;
        try {
            this.importAll(defaultPayload);
            this.autoState = this.getDefaultAutoState();
            this._hydrated = true;
        } finally {
            this._isHydrating = prevHydrating;
        }

        const storage = this._getStorage();
        if (storage) {
            try {
                if (typeof storage.removeItem === 'function') {
                    storage.removeItem(this.AUTO_CONFIG_KEY);
                }
                storage.setItem('narwhal_config', JSON.stringify(defaultPayload));
                storage.setItem('narwhale_ui_theme', 'pretty');
                storage.setItem('narwhale_menu_bg_theme', 'light');
                storage.setItem('narwhale_arena_theme', 'sand_light');
                storage.setItem('narwhale_effects_enabled', 'true');
                storage.setItem('narwhale_control_mode', 'advanced');
            } catch (e) {}
        }

        return defaultPayload;
    }
};

function saveAutoConfig(opts) {
    const reg = (typeof window !== 'undefined') ? window.ConfigRegistry : null;
    return reg ? reg.saveAutoConfig(opts) : false;
}
function flushAutoConfigSave() {
    const reg = (typeof window !== 'undefined') ? window.ConfigRegistry : null;
    return reg ? reg.flushAutoConfigSave() : null;
}
function hydrateAutoConfig() {
    const reg = (typeof window !== 'undefined') ? window.ConfigRegistry : null;
    return reg ? reg.hydrateAutoConfig() : null;
}
if (typeof window !== 'undefined') {
    window.saveAutoConfig = saveAutoConfig;
    window.flushAutoConfigSave = flushAutoConfigSave;
    window.hydrateAutoConfig = hydrateAutoConfig;
}

// Register all engine variables with the ConfigRegistry
const R = window.ConfigRegistry;
R.register('currentMode', 'selGameMode', 'HARVEST', 'string');
R.register('harvestReinforceLifespan', 'slHarvestMinLifespan', 100.0, 'float');
R.register('reinforceMatchPlayerLevel', 'cbReinforceMatchLevel', true, 'bool');
R.register('harvestMineralCount', 'slMineralCount', 5, 'int');
R.register('harvestMothershipRespawnDelay', 'slHarvestMothershipRespawn', 5.0, 'float');
R.register('harvestMineralHP', 'slMineralHP', 15, 'int');
R.register('harvestStabInterval', 'slHarvestStabInterval', 3.0, 'float');
R.register('harvestScanRadius', 'slHarvestScanRadius', 850, 'float');
R.register('harvestMineralGrace', 'slMineralGrace', 0.8, 'float');
R.register('harvestMineralRecoil', 'slMineralRecoil', 450, 'int');
R.register('harvestOnlyRobosMine', 'cbOnlyRobotsHarvest', false, 'bool');
R.register('mechSmoothShadingEnabled', 'cbMechanicalSmoothShading', true, 'bool');
R.register('ARENA_SIZE', 'btnMapMedium', 3400, 'int');
R.register('obstacleSetting', 'selObstacles', 'sparse', 'string');
R.register('targetCountFFA', 'setSlBotsFFA', 9, 'int');
R.register('targetFriendlyTDM', 'setSlFriendlyTDM', 4, 'int');
R.register('targetEnemyTDM', 'setSlEnemyTDM', 5, 'int');
R.register('menuBgTheme', 'selMenuBgTheme', 'light', 'string');
R.register('globalBaseSpeed', 'slSpeed', 1.0, 'float');
R.register('globalFriction', 'slFriction', 0.05, 'float');
R.register('globalBounce', 'slBounce', 1.0, 'float');
R.register('ragdollCollisionsOn', 'cbRagdoll', false, 'bool');
R.register('ragdollLifetimeSetting', 'slRagdollLife', 1.0, 'float');
R.register('ragdollSpinSetting', 'slRagdollSpin', 1.0, 'float');
R.register('cheatInvincible', 'btnCheatInvincible', false, 'bool');
R.register('cheatInfiniteDashes', 'btnCheatInfDash', false, 'bool');
R.register('bloodyEffectEnabled', 'cbBloodyEffect', true, 'bool');
R.register('bloodCollisionsOn', 'cbBloodCollision', true, 'bool');
R.register('bloodAmountSetting', 'slBloodAmount', 18, 'int');
R.register('bloodDecaySetting', 'slBloodDecay', 3.0, 'float');
R.register('electricEffectEnabled', 'cbElectricEffect', true, 'bool');
R.register('electricAmountSetting', 'slElectricAmount', 6, 'int');
R.register('electricLifetimeSetting', 'slElectricLife', 1.0, 'float');

R.register('advCruiseSpeed', 'slAdvCruise', 250, 'float');
R.register('advSwimThrust', 'slAdvSwimThrust', 440, 'float');
R.register('advDashImpulse', 'slAdvDashImp', 440, 'float');
R.register('advDashThrust', 'slAdvDashThrust', 1040, 'float');
R.register('advDashDuration', 'slAdvDashDur', 0.35, 'float');
R.register('advStaminaRegen', 'slAdvStamRegen', 0.72, 'float');
R.register('advRetractBonus', 'slAdvRetractBonus', 1.25, 'float');
R.register('lmbDashBufferDuration', 'slLmbDashBuffer', 0.50, 'float');
R.register('rmbDashBufferDuration', 'slRmbDashBuffer', 0.50, 'float');
R.register('aiDashBufferMultiplier', 'slAiDashBufferMultiplier', 1.20, 'float', {
    toUI: val => Math.round((val <= 1.0 ? val * 100 : val * 100)),
    fromUI: uiVal => (uiVal > 1.0 ? uiVal / 100 : uiVal)
});
R.register('advTurnSpeedNormal', 'slAdvTurnNorm', 5.4, 'float');
R.register('advTurnSpeedDash', 'slAdvTurnDash', 7.2, 'float');
R.register('advSpeedCap', 'slAdvSpeedCap', 680, 'float');
R.register('advMaxSpineBend', 'slAdvSpineBend', 0.42, 'float');
R.register('controlMode', 'selControlMode', 'advanced', 'string');
R.register('advSwimStrafeMulti', 'slAdvSwimStrafe', 0.72, 'float');
R.register('advSwimBacktrackMulti', 'slAdvSwimBacktrack', 0.48, 'float');
R.register('advDashStrafeMulti', 'slAdvDashStrafe', 1.0, 'float');
R.register('advDashBacktrackMulti', 'slAdvDashBacktrack', 1.0, 'float');
R.register('controllerCursorEnabled', 'cbControllerCursor', true, 'bool');
R.register('leftStickArrowEnabled', 'cbLeftStickArrow', true, 'bool');
R.register('customMouseCursorEnabled', 'cbCustomMouseCursor', true, 'bool');
R.register('mouseAimIdleTimeout', 'slMouseAimIdleTimeout', 0.355, 'float');
R.register('mouseAimIdleTimeoutDodgeball', 'slMouseAimIdleTimeoutDb', 2.0, 'float');
R.register('mouseIdleDelaySec', 'slMouseIdleDelay', 0.5, 'float');
R.register('mouseFadeOutSec', 'slMouseFadeOut', 0.5, 'float');
R.register('mouseFadeInSec', 'slMouseFadeIn', 0.1, 'float');
R.register('mouseClickDarkenFactor', 'slMouseClickDarken', 0.80, 'float');
R.register('wasdSmoothRate', 'slWasdSmoothRate', 16.0, 'float');
R.register('gamepadMoveDeadzone', 'slGamepadMoveDz', 0.16, 'float');
R.register('gamepadAimDeadzone', 'slGamepadAimDz', 0.18, 'float');
R.register('advAggroLimit', 'slAdvAggro', 3, 'int');
R.register('advVisionDist', 'slAdvVisDist', 820, 'float');
R.register('advVisionCone', 'slAdvVisCone', 360, 'float');
R.register('aiPathfindingEnabled', 'cbAiPathfinding', true, 'bool');
R.register('aiPathLookahead', 'slAiLookahead', 240, 'float');
R.register('dynamicShadowsEnabled', 'cbDynamicShadows', true, 'bool');
R.register('pointLightBloomEnabled', 'cbPointLightBloom', true, 'bool');
R.register('dynamicPointLightShadowsEnabled', 'cbPointLightShadows', true, 'bool');
R.register('globalShadowOpacity', 'slShadowOpacity', 0.22, 'float');
R.register('pointLightRadius', 'slLightRadius', 650, 'float');

R.register('clashBubbleAmount', 'slBubbleAmount', 10, 'int');
R.register('clashBubbleLifetime', 'slBubbleLife', 2.0, 'float');
R.register('clashBubbleRiseSpeed', 'slBubbleRise', 65, 'float');
R.register('clashBubbleWobble', 'slBubbleWobble', 24, 'float');
R.register('clashBubbleShadowsEnabled', 'cbBubbleShadow', true, 'bool');
R.register('clashBubblePrematurePopEnabled', 'cbBubblePrematurePop', true, 'bool');
R.register('clashBubblePopFXEnabled', 'cbBubblePopFX', true, 'bool');
R.register('dashBubblesEnabled', 'cbDashBubbles', true, 'bool');
R.register('dashBubbleDensity', 'slDashBubbleDensity', 50, 'float');
R.register('dashBubbleDurationRatio', 'slDashBubbleDur', 0.50, 'float', {
    toUI: val => Math.round((val <= 1.0 ? val * 100 : val)),
    fromUI: uiVal => (uiVal > 1.0 ? uiVal / 100 : uiVal)
});
R.register('dashBubblePrematurePopChance', 'slDashBubblePop', 35, 'float');
R.register('postDashBubblesEnabled', 'cbPostDashBubbles', true, 'bool');
R.register('postDashBubbleDuration', 'slPostDashDur', 1.0, 'float');
R.register('postDashBubbleFrequency', 'slPostDashRate', 4.5, 'float');
R.register('deathBubblesEnabled', 'cbDeathBubbles', true, 'bool');
R.register('deathBubbleDuration', 'slDeathBubbleDur', 3.0, 'float');
R.register('deathBubbleFrequency', 'slDeathBubbleRate', 8.0, 'float');
R.register('siltDisturbanceEnabled', 'cbSiltEnabled', true, 'bool');
R.register('siltAmount', 'slSiltAmount', 10, 'int');
R.register('siltLifetime', 'slSiltLife', 1.8, 'float');
R.register('siltBaseSize', 'slSiltSize', 14, 'int');
R.register('siltSpreadSpeed', 'slSiltSpread', 55, 'int');
R.register('siltTriggerDashStart', 'cbSiltDashStart', true, 'bool');
R.register('siltTriggerDashEnd', 'cbSiltDashEnd', true, 'bool');
R.register('siltTriggerSharpTurn', 'cbSiltSharpTurn', true, 'bool');
R.register('siltTriggerRagdollFloor', 'cbSiltRagdollFloor', true, 'bool');

R.register('arenaTheme', 'selArenaTheme', 'sand_light', 'string');
R.register('uiTheme', 'selUITheme', 'pretty', 'string');
R.register('fpsCap', 'selFpsCap', 120, 'int');
R.register('waterShader', 'selWaterShaderPreset', 'caustics_vibrant', 'string');
R.register('waterShaderStrength', 'slWaterShaderStrength', 1.0, 'float');
R.register('waterShaderSpeed', 'slWaterShaderSpeed', 1.0, 'float');
R.register('waterShaderScale', 'slWaterShaderScale', 160, 'int');
R.register('waterShaderColor', 'pickerWaterShaderColor', '#38bdf8', 'string');
R.register('waterWarpEnabled', 'cbWaterWarpEnabled', true, 'bool');
R.register('waterWarpStrength', 'slWaterWarpStrength', 0.50, 'float');
R.register('waterWarpSpeed', 'slWaterWarpSpeed', 1.0, 'float');
R.register('waterWarpFrequency', 'slWaterWarpFrequency', 1.0, 'float');
R.register('vignetteIntensity', 'slVignetteIntensity', 0.40, 'float');
R.register('vignetteRadius', 'slVignetteRadius', 0.85, 'float');
R.register('vignetteColor', 'pickerVignetteColor', '#020617', 'string');

R.register('ambientDecorEnabled', 'cbThemeDecor', true, 'bool');
R.register('decorPebblesEnabled', 'cbDecorPebbles', true, 'bool');
R.register('decorStarsEnabled', 'cbDecorStars', true, 'bool');
R.register('decorDensity', 'slDecorDensity', 1.0, 'float');

R.register('foliageEnabled', 'cbThemeFoliage', true, 'bool');
R.register('foliageGrassEnabled', 'cbFoliageGrass', true, 'bool');
R.register('foliageKelpEnabled', 'cbFoliageKelp', true, 'bool');
R.register('foliageDensity', 'slFoliageDensity', 1.0, 'float');
R.register('foliageOverWhalesRatio', 'slFoliageOverWhales', 0.35, 'float');

R.register('faunaEnabled', 'cbThemeFauna', true, 'bool');
R.register('faunaFishEnabled', 'cbFaunaFish', true, 'bool');
R.register('faunaCrabsEnabled', 'cbFaunaCrabs', true, 'bool');
R.register('faunaSquidsEnabled', 'cbFaunaSquids', true, 'bool');
R.register('faunaDensity', 'slFaunaDensity', 1.0, 'float');

R.register('ambientAudioEnabled', 'cbThemeAmbientAudio', true, 'bool');
R.register('ambientAudioVolume', 'slAmbientVolume', 0.65, 'float');
R.register('electricSfxVolume', 'slElectricSfxVolume', 0.70, 'float');
R.register('electricSfxChance', 'slElectricSfxChance', 0.50, 'float');
R.register('bubbleSfxVolume', 'slBubbleSfxVolume', 0.50, 'float');
R.register('bubbleSfxChance', 'slBubbleSfxChance', 0.50, 'float');
R.register('swimSfxVolume', 'slSwimSfxVolume', 1.0, 'float');
R.register('rmbProtectionDuration', 'slRmbProtectionDuration', 0.50, 'float');
R.register('dashSfxVolume', 'slDashSfxVolume', 0.85, 'float');
R.register('siltSfxVolume', 'slSiltSfxVolume', 0.25, 'float');
R.register('deflectSfxVolume', 'slDeflectSfxVolume', 0.60, 'float');
R.register('dodgeballSfxVolume', 'slDodgeballSfxVolume', 0.90, 'float');
R.register('roboVocalVolume', 'slRoboVocalVolume', 0.80, 'float');
R.register('roboVocalAlarmEnabled', 'cbRoboVocalAlarm', true, 'bool');
R.register('roboVocalHowlEnabled', 'cbRoboVocalHowl', true, 'bool');
R.register('roboVocalDamageEnabled', 'cbRoboVocalDamage', true, 'bool');
R.register('roboVocalDeathEnabled', 'cbRoboVocalDeath', true, 'bool');
R.register('advClashStun', 'slAdvClashStun', 0.38, 'float');
R.register('advRoboClashStun', 'slAdvRoboStun', 0.45, 'float');
R.register('advMaxReinforce', 'slAdvMaxReinf', 5, 'int');
R.register('advKillsPerReinforce', 'slAdvKillsReinf', 2, 'int');
R.register('advReinforceLifespan', 'slAdvReinfLife', 100.0, 'float');

R.register('playerRespawnDelaySetting', 'slRespawnTime', 1.0, 'float');
R.register('sliceSpeedThresholdSetting', 'slSliceSpeed', 220, 'float');
R.register('advMinSliceAngleDeg', 'slAdvSliceAngle', 25, 'float');
R.register('advSlowPerMissingSeg', 'slAdvSlowSeg', 0.07, 'float');
R.register('advIntegrityDeathThreshold', 'slAdvIntegrity', 0.35, 'float');
R.register('advShowIntegrityHUD', null, true, 'bool');
R.register('advSliceMomentumPenalty', 'slAdvSliceDrag', 0.15, 'float', {
    toUI: val => Math.round((val <= 1.0 ? val * 100 : val)),
    fromUI: uiVal => (uiVal > 1.0 ? uiVal / 100 : uiVal)
});
R.register('headshotMomentumPenalty', null, 0.30, 'float');
R.register('headshotPinDuration', null, 0.50, 'float');
R.register('advProtectionDuration', 'slAdvProtDur', 0.50, 'float');
R.register('advProtectionFlashEnabled', 'cbAdvProtFlash', true, 'bool');
R.register('dazedStarIconEnabled', 'cbDazedIcon', true, 'bool');
R.register('dazedStarOrbitSpeed', 'slDazedSpeed', 4.2, 'float');
R.register('dazedStarScale', 'slDazedScale', 12, 'int');
R.register('dazedMovementPenaltyMulti', 'slDazedMovePenalty', 0.50, 'float');
R.register('dazedTurnPenaltyMulti', 'slDazedTurnPenalty', 0.50, 'float');
R.register('dazedDashRegenPenaltyMulti', 'slDazedRegenPenalty', 0.50, 'float');
R.register('combatRecoilMulti', 'slRecoilMulti', 1.0, 'float');

R.register('densitySystemEnabled', 'cbDensitySystem', true, 'bool');
R.register('densityKnockbackMulti', 'slDensityKnockback', 1.0, 'float');
R.register('densityDazeBaseThreshold', 'slDensityThreshold', 160, 'float');
R.register('densityDazeDurationMulti', 'slDensityDazeReduc', 1.0, 'float');
R.register('densitySegmentWeight', 'slDensitySegWeight', 0.65, 'float');

R.register('advFatalCutPercent', 'slAdvFatalCut', 0.50, 'float');
R.register('advRegrowOrganic', 'slRegrowOrganic', 4.0, 'float');
R.register('advRegrowRobo', 'slRegrowRobo', 5.5, 'float');
R.register('advRegrowUndead', 'slRegrowUndead', 3.0, 'float');
R.register('undeadStumpChance', 'slUndeadStumpChance', 40, 'int');
R.register('undeadIgnoreIntegrity', 'cbUndeadIgnoreIntegrityPenalty', false, 'bool');

R.register('organicTurnSpeedMulti', 'slOrganicTurnSpeed', 0.95, 'float');
R.register('organicAccelMulti', 'slOrganicAccel', 0.95, 'float');
R.register('organicDashTurnLockRatio', 'slOrganicDashTurnLock', 0.25, 'float');
R.register('organicDashTurnLateMulti', 'slOrganicDashTurnLate', 0.85, 'float');
R.register('roboTurnSpeedMulti', 'slRoboTurnSpeed', 1.10, 'float');
R.register('roboAccelMulti', 'slRoboAccel', 1.10, 'float');
R.register('roboDashTurnLockRatio', 'slRoboDashTurnLock', 0.25, 'float');
R.register('roboDashTurnLateMulti', 'slRoboDashTurnLate', 1.00, 'float');
R.register('zombieTurnSpeedMulti', 'slZombieTurnSpeed', 0.85, 'float');
R.register('zombieAccelMulti', 'slZombieAccel', 0.85, 'float');
R.register('zombieDashSpeedMulti', 'slZombieDashSpeed', 0.85, 'float');
R.register('zombieRegenMulti', 'slZombieRegen', 0.68, 'float');
R.register('zombieTuskLengthMulti', 'slZombieTuskLength', 0.80, 'float');
R.register('zombieDashTurnLockRatio', 'slZombieDashTurnLock', 0.25, 'float');
R.register('zombieDashTurnLateMulti', 'slZombieDashTurnLate', 0.85, 'float');
R.register('aiDifficulty', 'selAiDifficulty', 'advanced', 'string');
R.register('defaultAiZombieFightBackTime', 'slDefaultAiZombieFightBackTime', 5.0, 'float');
R.register('flankerZombieFightBackTime', 'slFlankerZombieFightBackTime', 5.0, 'float');
R.register('aiDodgingEnabled', 'cbAiDodging', true, 'bool');
R.register('defaultAiDodgeChance', 'slDefaultAiDodgeChance', 0.75, 'float', {
    toUI: val => Math.round((val <= 1.0 ? val * 100 : val)),
    fromUI: uiVal => (uiVal > 1.0 ? uiVal / 100 : uiVal)
});
R.register('flankerDodgeChance', 'slFlankerDodgeChance', 0.75, 'float', {
    toUI: val => Math.round((val <= 1.0 ? val * 100 : val)),
    fromUI: uiVal => (uiVal > 1.0 ? uiVal / 100 : uiVal)
});
R.register('roboAiDodgeChance', 'slRoboAiDodgeChance', 0.90, 'float', {
    toUI: val => Math.round((val <= 1.0 ? val * 100 : val)),
    fromUI: uiVal => (uiVal > 1.0 ? uiVal / 100 : uiVal)
});

R.register('finsEnabled', 'cbFinsEnabled', true, 'bool');
R.register('finSizeMultiplier', 'slFinSize', 1.0, 'float');
R.register('finSegmentIndex', 'slFinSegment', 2, 'int');
R.register('finIdlePaddlingEnabled', 'cbFinIdlePaddling', true, 'bool');
R.register('finPaddleSpeed', 'slFinPaddleSpeed', 1.0, 'float');
R.register('finPaddleAmplitude', 'slFinPaddleAmp', 1.0, 'float');
R.register('finFluidDragEnabled', 'cbFinFluidDrag', true, 'bool');
R.register('finDashAngleDeg', 'slFinDashAngle', 45, 'float');
R.register('finRetractAngleDeg', 'slFinRetractAngle', 135, 'float');

R.register('infectionRoundDuration', 'slInfectionRoundDuration', 120, 'int');
R.register('infectionStartGrace', 'slInfectionStartGrace', 5, 'int');
R.register('organicFixedLevel', 'slOrganicFixedLevel', 5, 'int');
R.register('zombieMidUpgradeTime', 'slZombieMidUpgradeTime', 60, 'int');
R.register('zombieMidLevel', 'slZombieMidLevel', 5, 'int');
R.register('zombieLateUpgradeTime', 'slZombieLateUpgradeTime', 90, 'int');
R.register('zombieLateLevel', 'slZombieLateLevel', 10, 'int');
R.register('zombieFastRespawnTime', 'slZombieFastRespawn', 1.0, 'float');
R.register('zombieSlowRespawnTime', 'slZombieSlowRespawn', 5.0, 'float');
R.register('zombieFastRespawnThreshold', 'slZombieFastThreshold', 5, 'int');

R.register('playerModelType', 'selPlayerModel', 'ORGANIC', 'string');
R.register('advWoundedPenaltyOrg', 'slAdvWoundOrg', 0.75, 'float');
R.register('advWoundedPenaltyRobo', 'slAdvWoundRobo', 0.06, 'float');
R.register('advBaseTuskLen', 'slAdvBaseTusk', 41.99, 'float');
R.register('advBaseBodyWidth', 'slAdvBaseWidth', 27.8, 'float');
R.register('advBaseSegments', 'slAdvBaseSegs', 11, 'int');
R.register('advSegmentSpacing', 'slAdvSegSpace', 10.9, 'float');
R.register('advSpawnInvuln', 'slAdvSpawnInvuln', 2.0, 'float');
R.register('advSpeedPerLv', 'slAdvSpdLv', 0.015, 'float');
R.register('advRegenPerLv', 'slAdvRegenLv', 0.015, 'float');
R.register('advLengthPerLv', 'slAdvLenLv', 0.020, 'float');
R.register('advWidthPerLv', 'slAdvWidLv', 0.010, 'float');
R.register('advTuskPerLv', 'slAdvTuskLv', 0.015, 'float');
R.register('advCharge2Lv', 'slAdvCharge2Lv', 5, 'int');
R.register('advCharge3Lv', 'slAdvCharge3Lv', 20, 'int');
R.register('roboBaseFuelCapacity', null, 70, 'float');

R.register('advMothershipHP', 'slAdvMsHP', 10, 'int');
R.register('advMothershipGrace', 'slAdvMsGrace', 1.0, 'float');
R.register('advMothershipRecoil', 'slAdvMsRecoil', 500, 'float');
R.register('advMothershipSpeed', 'slAdvMsSpeed', 0.80, 'float');
R.register('advMothershipAlertRad', 'slAdvMsAlertRad', 600, 'float');
R.register('advMothershipActiveCap', 'slAdvActiveCap', 6, 'int');
R.register('advMothershipDronePool', 'slAdvActiveCap', 6, 'int');
R.register('advMothershipInitEscorts', 'slAdvMsEscorts', 3, 'int');
R.register('advMothershipUrgentFab', 'slAdvMsUrgent', 1.0, 'float');
R.register('advMothershipStdFab', 'slAdvMsStd', 5.0, 'float');
R.register('advMissionDuration', 'slAdvMissionClock', 120.0, 'float');
R.register('advRoboAnglerChance', 'slAdvRoboAngler', 75, 'float');
R.register('advRoboAnglerSize', null, 5.8, 'float');

R.register('advRagdollConstraintIters', 'slAdvRagIters', 3, 'int');
R.register('gibsGlobalEnabled', 'cbGibsGlobal', true, 'bool');
R.register('gibsPlayerEnabled', 'cbGibsPlayer', true, 'bool');
R.register('gibsNarwhalsEnabled', 'cbGibsNarwhals', true, 'bool');
R.register('gibsBossesEnabled', 'cbGibsBosses', true, 'bool');
R.register('gibsRobowhalesEnabled', 'cbGibsRobos', true, 'bool');

R.register('cosmeticsOrganicDecals', 'cbCosmDecals', true, 'bool');
R.register('cosmeticsOrganicScars', 'cbCosmScars', true, 'bool');
R.register('cosmeticsOrganicClothes', 'cbCosmClothes', true, 'bool');
R.register('tuskStainingEnabled', 'cbTuskStaining', true, 'bool');
R.register('tuskSlashRibbonEnabled', 'cbTuskSlashRibbon', true, 'bool');
R.register('tuskSlashWhipThreshold', 'slTuskSlashWhipThreshold', 460, 'float');
R.register('tuskSlashMaxWidth', 'slTuskSlashMaxWidth', 26, 'float');
R.register('tuskSlashRazorWidth', 'slTuskSlashRazorWidth', 9, 'float');
R.register('sliceFXEnabled', 'cbSliceFXEnabled', true, 'bool');
R.register('sliceFXScale', 'slSliceFXScale', 1.0, 'float');
R.register('sliceFXDuration', 'slSliceFXDuration', 0.34, 'float');
R.register('sliceFXWidthScale', 'slSliceFXWidthScale', 0.65, 'float');
R.register('sliceFXBaseOpacity', 'slSliceFXBaseOpacity', 0.80, 'float');
R.register('sliceFXThicknessMin', 'slSliceFXThicknessMin', 0.80, 'float');
R.register('sliceFXThicknessMax', 'slSliceFXThicknessMax', 1.20, 'float');
R.register('sliceFXOpacityMin', 'slSliceFXOpacityMin', 0.64, 'float');
R.register('sliceFXOpacityMax', 'slSliceFXOpacityMax', 0.96, 'float');
R.register('sliceFXShadingEnabled', 'cbSliceFXShading', true, 'bool');
R.register('sliceFXBlurEnabled', 'cbSliceFXBlurEnabled', true, 'bool');
R.register('sliceFXBlurAmount', 'slSliceFXBlurAmount', 8.0, 'float');
R.register('tuskClashFXEnabled', 'cbTuskClashFXEnabled', true, 'bool');
R.register('tuskClashFXDuration', 'slTuskClashFXDuration', 0.75, 'float');
R.register('tuskClashFXLengthScale', 'slTuskClashFXLengthScale', 0.95, 'float');
R.register('tuskClashFXWidthScale', 'slTuskClashFXWidthScale', 0.85, 'float');
R.register('harpoonScrapeFXEnabled', 'cbHarpoonScrapeFX', true, 'bool');
R.register('harpoonImpactFXEnabled', 'cbHarpoonImpactFX', true, 'bool');
R.register('harpoonMotionBlurEnabled', 'cbHarpoonMotionBlur', true, 'bool');
R.register('harpoonShadowEnabled', 'cbHarpoonShadow', true, 'bool');
R.register('harpoonReticleEnabled', 'cbHarpoonReticle', true, 'bool');
R.register('harpoonReelSpeed', 'slHarpoonReelSpeed', 160, 'float');
R.register('cameraFollowSpeed', 'slCameraFollowSpeed', 6.5, 'float');
R.register('cameraDeadFollowSpeed', 'slCameraDeadFollowSpeed', 14.4, 'float');
R.register('cameraLookahead', 'slCameraLookahead', 0.0, 'float');
R.register('cameraDynamicZoomEnabled', 'cbCameraDynamicZoom', true, 'bool');
R.register('cameraDynamicZoomAmount', 'slCameraDynamicZoomAmount', 0.97, 'float');
R.register('cameraShakeEnabled', 'cbCameraShakeEnabled', false, 'bool');
R.register('cameraShakeIntensity', 'slCameraShakeIntensity', 1.0, 'float');
R.register('waterFiltersEnabled', 'cbWaterFiltersEnabled', true, 'bool');
R.register('waterShockwavesEnabled', 'cbWaterShockwavesEnabled', false, 'bool');
R.register('entityBlurAmount', 'slEntityBlurAmount', 0.0, 'float');
R.register('environmentBlurAmount', 'slEnvironmentBlurAmount', 0.0, 'float');
R.register('pointLightBloomStrength', 'slPointLightBloomStrength', 0.85, 'float');
R.register('anglerBulbGlowEnabled', 'cbAnglerBulbGlowEnabled', true, 'bool');
R.register('roboBeaconGlowEnabled', 'cbRoboBeaconGlowEnabled', true, 'bool');
R.register('forcefieldGlowEnabled', 'cbForcefieldGlowEnabled', false, 'bool');
R.register('whaleVolumetricShadingEnabled', 'cbWhaleVolumetricShading', true, 'bool');
R.register('prop3DParallaxEnabled', 'cbProp3DParallax', true, 'bool');
R.register('propNormalMappingEnabled', 'cbPropNormalMapping', true, 'bool');
R.register('propLightingReliefStrength', 'slPropLightingRelief', 1.0, 'float');
R.register('elasticRecoilEnabled', 'cbElasticRecoilEnabled', true, 'bool');
R.register('gpuParticlesEnabled', 'cbGpuParticlesEnabled', true, 'bool');
R.register('cullingEnabled', 'cbCullingEnabled', true, 'bool');
R.register('headshotRequireDash', 'cbHeadshotRequireDash', true, 'bool');
R.register('dashBlurEffectEnabled', 'cbDashBlurEffect', true, 'bool');
R.register('cosmeticsPlayerHat', 'selPlayerHat', 0, 'int');
R.register('cosmeticsPlayerCape', 'selPlayerCape', 0, 'int');
R.register('cosmeticsBotHatChance', 'slBotHatPct', 35, 'float');
R.register('cosmeticsBotCapeChance', 'slBotCapePct', 25, 'float');
R.register('ragdollKeepCosmeticsEnabled', 'cbRagdollKeepCosmetics', true, 'bool');
R.register('invisibleToNpcEnabled', 'cbInvisibleToNpc', false, 'bool');
R.register('invisibleToNpcAlpha', 'slInvisibleToNpcAlpha', 0.50, 'float');
R.discoverDOMInputs();

// Save & Import Config File Handlers
const btnExport = document.getElementById('btnExportConfig');
const btnImport = document.getElementById('btnImportConfig');
const fileInput = document.getElementById('fileImportConfig');
const btnReset = document.getElementById('btnResetConfig');

if (btnExport) {
    btnExport.addEventListener('click', (e) => {
        e.preventDefault();
        const configPayload = window.ConfigRegistry.exportAll();
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem('narwhal_config', JSON.stringify(configPayload));
            }
        } catch (err) {}
        const blob = new Blob([JSON.stringify(configPayload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'narwhal_config.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        const orig = btnExport.innerHTML;
        btnExport.innerText = "✓ Saved!";
        setTimeout(() => { btnExport.innerHTML = orig; }, 1600);
    });
}

if (btnImport && fileInput) {
    btnImport.addEventListener('click', (e) => {
        e.preventDefault();
        fileInput.value = '';
        fileInput.click();
    });
    fileInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
            try {
                const parsed = JSON.parse(ev.target.result);
                const ok = window.ConfigRegistry.importAll(parsed);
                if (ok) {
                    try {
                        if (typeof localStorage !== 'undefined') {
                            localStorage.setItem('narwhal_config', JSON.stringify(parsed));
                        }
                        if (typeof window.ConfigRegistry.saveAutoConfig === 'function') {
                            window.ConfigRegistry.saveAutoConfig({ immediate: true });
                        }
                    } catch (err) {}
                    if (btnImport) {
                        const orig = btnImport.innerHTML;
                        btnImport.innerText = "✓ Loaded!";
                        setTimeout(() => { btnImport.innerHTML = orig; }, 1600);
                    }
                }
            } catch (err) {
                console.error("Failed to parse Narwhal config JSON:", err);
            }
        };
        reader.readAsText(file);
    });
}

if (btnReset) {
    btnReset.addEventListener('click', (e) => {
        e.preventDefault();
        window.ConfigRegistry.resetToDefaults();
        const orig = btnReset.innerHTML;
        btnReset.innerText = "✓ Reverted!";
        setTimeout(() => { btnReset.innerHTML = orig; }, 1600);
    });
}

