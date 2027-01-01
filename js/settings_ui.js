/**
 * js/settings_ui.js
 * Schema-assisted renderer for the #settingsWindow 9-tab configuration panels.
 * Extracted from index.html to eliminate ~150 KB of repetitive Tailwind markup
 * while preserving 100% identical DOM IDs, attributes, styles, and bindings.
 */
(function (root) {
    'use strict';

    function _r(label, valId, valText, inputAttrs, flexCls, lblAttrs, valCls) {
        const fc = flexCls || 'flex justify-between mb-1';
        const la = lblAttrs ? ' ' + lblAttrs : ' class="text-gray-700"';
        const vc = valCls || 'text-blue-600 font-mono';
        return `<div><div class="${fc}"><span${la}>${label}</span><span id="${valId}" class="${vc}">${valText}</span></div><input type="range" ${inputAttrs}></div>`;
    }

    function _ds(title) {
        return `<details class="bg-slate-50 rounded-xl border border-slate-300 p-2.5 group"><summary class="text-[11px] font-black uppercase tracking-wider text-slate-800 cursor-pointer select-none flex items-center justify-between"><span>${title}</span><span class="text-[10px] text-slate-500 font-mono group-open:rotate-180 transition-transform">▼</span></summary>`;
    }
    function _c(label, inputAttrs, lblCls, spanAttrs) {
        const lc = lblCls || 'flex items-center justify-between cursor-pointer';
        const sa = spanAttrs ? ' ' + spanAttrs : ' class="text-gray-700"';
        return `<label class="${lc}"><span${sa}>${label}</span><input type="checkbox" ${inputAttrs}></label>`;
    }

    function _renderTabPhysics() {
        return `<!-- Tab 1: Physics & Cheats -->
<div id="tabContentPhysics" class="space-y-3.5">
<div class="bg-blue-50/70 p-2.5 rounded-xl border border-blue-200 space-y-2">
<span class="text-[10px] font-black uppercase tracking-wider text-blue-900 block">Player Cheats</span>
<div class="grid grid-cols-5 gap-1.5">
<button id="btnCheatSetLv1" class="stone-btn-sea py-1.5 px-1 text-center text-[11px] whitespace-nowrap">
Set Lv 1
</button>
<button id="btnCheatSetLv5" class="stone-btn-sea py-1.5 px-1 text-center text-[11px] whitespace-nowrap">
Set Lv 5
</button>
<button id="btnCheatSetLv10" class="stone-btn-sea py-1.5 px-1 text-center text-[11px] whitespace-nowrap">
Set Lv 10
</button>
<button id="btnCheatSetLv15" class="stone-btn-sea py-1.5 px-1 text-center text-[11px] whitespace-nowrap">
Set Lv 15
</button>
<button id="btnCheatSetLv20" class="stone-btn-sea py-1.5 px-1 text-center text-[11px] whitespace-nowrap">
Set Lv 20
</button>
</div>
<button id="btnCheatInvincible" class="stone-btn w-full py-1.5 px-2 text-center">
God Mode: OFF
</button>
<button id="btnCheatInfDash" class="stone-btn w-full py-1.5 px-2 text-center">
Infinite Dashes: OFF
</button>
<button id="btnCheatReinforce" class="stone-btn-sea w-full py-1.5 px-2 text-center">
+5 reinforcmentAI Charges (Hotline)
</button>
</div>
<!-- Active AI Population -->
<div class="bg-gray-50 p-3 rounded-xl border border-gray-200 space-y-2">
<span class="text-[10px] font-black uppercase tracking-wider text-gray-700 block">Active AI Population</span>
<div id="setGroupFFA">
<div class="flex justify-between mb-1">
<span class="text-gray-700">FFA Bots Count</span>
<span id="setValBotsFFA" class="text-blue-600 font-mono">9</span>
</div>
<input type="range" id="setSlBotsFFA" min="0" max="30" value="9" class="w-full cursor-pointer">
</div>
<div id="setGroupTDM" class="hidden space-y-2">
${_r("Friendly Allies (Blue)", "setValFriendlyTDM", "4", "id=\"setSlFriendlyTDM\" min=\"0\" max=\"30\" value=\"4\" class=\"w-full cursor-pointer\"", "", "class=\"text-blue-700\"")}
${_r("Enemy AIs (Red)", "setValEnemyTDM", "5", "id=\"setSlEnemyTDM\" min=\"0\" max=\"30\" value=\"5\" class=\"w-full cursor-pointer accent-red-600\"", "", "class=\"text-red-700\"", "text-red-600 font-mono")}
</div>
<div id="setGroupRobo" class="hidden text-[11px] text-gray-600">
<span class="text-rose-600 font-bold block">Mothership Hunt Mode</span>
<span>3 Titan Cores (Concurrent dynamic drone fabricators).</span>
</div>
</div>
<!-- Base Speed Multiplier -->
${_r("Base Speed Multiplier", "valSpeed", "1.0", "id=\"slSpeed\" min=\"0.5\" max=\"2.5\" step=\"0.1\" value=\"1.0\" class=\"w-full cursor-pointer\"")}
<!-- Inertia / Friction -->
${_r("Inertia (Friction Drag)", "valFriction", "0.05", "id=\"slFriction\" min=\"0.01\" max=\"0.20\" step=\"0.01\" value=\"0.05\" class=\"w-full cursor-pointer\"")}
<!-- Tusk Clash Bounce -->
${_r("Tusk Clash Bounce", "valBounce", "1.0", "id=\"slBounce\" min=\"0.2\" max=\"3.0\" step=\"0.1\" value=\"1.0\" class=\"w-full cursor-pointer\"")}
<!-- Advanced Movement & Hydrodynamics -->
${_ds("Advanced: Movement &amp; Hydrodynamics")}
<div class="mt-3 pt-2.5 border-t border-slate-200 space-y-2.5">
<div class="grid grid-cols-2 gap-2">
${_r("Cruise Speed", "valAdvCruise", "250", "id=\"slAdvCruise\" min=\"100\" max=\"500\" step=\"10\" value=\"250\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
${_r("Swim Thrust", "valAdvSwimThrust", "440", "id=\"slAdvSwimThrust\" min=\"150\" max=\"900\" step=\"20\" value=\"440\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Dash Impulse", "valAdvDashImp", "440", "id=\"slAdvDashImp\" min=\"150\" max=\"900\" step=\"20\" value=\"440\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
${_r("Dash Thrust", "valAdvDashThrust", "1040", "id=\"slAdvDashThrust\" min=\"400\" max=\"2200\" step=\"40\" value=\"1040\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Dash Duration", "valAdvDashDur", "0.35s", "id=\"slAdvDashDur\" min=\"0.10\" max=\"1.00\" step=\"0.05\" value=\"0.35\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
${_r("Stamina Regen", "valAdvStamRegen", "0.72/s", "id=\"slAdvStamRegen\" min=\"0.20\" max=\"2.50\" step=\"0.05\" value=\"0.72\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("RMB Fast Bonus", "valAdvRetractBonus", "1.25x", "id=\"slAdvRetractBonus\" min=\"1.00\" max=\"2.50\" step=\"0.05\" value=\"1.25\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
${_r("Hard Speed Cap", "valAdvSpeedCap", "680", "id=\"slAdvSpeedCap\" min=\"400\" max=\"1400\" step=\"20\" value=\"680\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("LMB Buffer Lock", "valLmbDashBuffer", "0.50s", "id=\"slLmbDashBuffer\" min=\"0.10\" max=\"2.50\" step=\"0.05\" value=\"0.50\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
${_r("RMB Buffer Lock", "valRmbDashBuffer", "0.50s", "id=\"slRmbDashBuffer\" min=\"0.10\" max=\"2.50\" step=\"0.05\" value=\"0.50\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
</div>
${_r("Dash Settle Time", "valAdvDashSettle", "0.28s", "id=\"slAdvDashSettle\" min=\"0.10\" max=\"0.60\" step=\"0.02\" value=\"0.28\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
<div class="grid grid-cols-2 gap-2">
${_r("Turn (Normal)", "valAdvTurnNorm", "5.4", "id=\"slAdvTurnNorm\" min=\"1.5\" max=\"14.0\" step=\"0.2\" value=\"5.4\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
${_r("Turn (Dashing)", "valAdvTurnDash", "7.2", "id=\"slAdvTurnDash\" min=\"1.5\" max=\"16.0\" step=\"0.2\" value=\"7.2\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
</div>
${_r("Max Spine Bend Angle", "valAdvSpineBend", "0.42 rad", "id=\"slAdvSpineBend\" min=\"0.15\" max=\"0.85\" step=\"0.02\" value=\"0.42\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
</div>
</details>
<!-- Advanced AI Brains & Hotline -->
<details class="bg-sky-50/60 rounded-xl border border-sky-300 p-2.5 group">
<summary class="text-[11px] font-black uppercase tracking-wider text-sky-950 cursor-pointer select-none flex items-center justify-between">
<span>Advanced: AI Brains &amp; Hotline [P]</span>
<span class="text-[10px] text-sky-600 font-mono group-open:rotate-180 transition-transform">▼</span>
</summary>
<div class="mt-3 pt-2.5 border-t border-sky-200 space-y-2.5">
<div class="grid grid-cols-2 gap-2">
${_r("FFA Aggro Cap", "valAdvAggro", "3 Bots", "id=\"slAdvAggro\" min=\"1\" max=\"20\" step=\"1\" value=\"3\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5", "", "text-sky-600 font-mono")}
${_r("Clash Stun Time", "valAdvClashStun", "0.38s", "id=\"slAdvClashStun\" min=\"0.05\" max=\"1.50\" step=\"0.05\" value=\"0.38\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5", "", "text-sky-600 font-mono")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("AI Vision Radius", "valAdvVisDist", "820px", "id=\"slAdvVisDist\" min=\"300\" max=\"1800\" step=\"40\" value=\"820\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5", "", "text-sky-600 font-mono")}
${_r("AI Vision Field", "valAdvVisCone", "360° (Omni)", "id=\"slAdvVisCone\" min=\"30\" max=\"360\" step=\"5\" value=\"360\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5", "", "text-sky-600 font-mono")}
</div>
<div class="space-y-2 pt-1 border-t border-sky-200/70">
<div class="flex items-center justify-between">
<div>
<span class="text-gray-800 font-bold text-[11px] block">AI Pathfinding</span>
<span class="text-[10px] text-gray-500 font-normal">Context obstacle & hazard steering</span>
</div>
<input type="checkbox" id="cbAiPathfinding" data-config="aiPathfindingEnabled" checked class="w-4 h-4 accent-sky-600 rounded cursor-pointer">
</div>
${_r("Avoidance Lookahead", "valAiLookahead", "240px", "id=\"slAiLookahead\" data-config=\"aiPathLookahead\" min=\"100\" max=\"450\" step=\"10\" value=\"240\" class=\"w-full cursor-pointer accent-sky-600\"", "flex justify-between mb-0.5", "", "text-sky-600 font-mono")}
</div>
<div class="grid grid-cols-3 gap-1.5">
${_r("Max [P]", "valAdvMaxReinf", "5", "id=\"slAdvMaxReinf\" min=\"1\" max=\"10\" step=\"1\" value=\"5\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5", "", "text-sky-600 font-mono")}
${_r("Kills/[P]", "valAdvKillsReinf", "2", "id=\"slAdvKillsReinf\" min=\"1\" max=\"6\" step=\"1\" value=\"2\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5", "", "text-sky-600 font-mono")}
${_r("[P] Life", "valAdvReinfLife", "100s", "id=\"slAdvReinfLife\" min=\"10\" max=\"180\" step=\"5\" value=\"100\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5", "", "text-sky-600 font-mono")}
</div>
</div>
</details>
<!-- Pectoral Fins Physics & Animation Settings -->
<details id="detailsFinPhysics" class="bg-cyan-50/70 rounded-xl border border-cyan-300 p-2.5 group" open>
<summary class="text-[11px] font-black uppercase tracking-wider text-cyan-950 cursor-pointer select-none flex items-center justify-between">
<span class="flex items-center gap-1.5">
<span>Pectoral Fins: Physics &amp; Animation</span>
</span>
<span class="text-[10px] text-cyan-600 font-mono group-open:rotate-180 transition-transform">▼</span>
</summary>
<div class="mt-3 pt-2.5 border-t border-cyan-200 space-y-2.5">
<div class="space-y-1.5">
${_c("Enable Pectoral Fins Rendering", "id=\"cbFinsEnabled\" data-config=\"finsEnabled\" checked class=\"w-4 h-4 accent-cyan-600 rounded cursor-pointer\"", "flex items-center justify-between text-xs cursor-pointer", "class=\"font-bold text-gray-700\"")}
${_c("Idle Swimming Fin Paddling Animation", "id=\"cbFinIdlePaddling\" data-config=\"finIdlePaddlingEnabled\" checked class=\"w-4 h-4 accent-cyan-600 rounded cursor-pointer\"", "flex items-center justify-between text-xs cursor-pointer", "class=\"font-bold text-gray-700\"")}
${_c("Fluid Drag & Speed Reactive Sweeping", "id=\"cbFinFluidDrag\" data-config=\"finFluidDragEnabled\" checked class=\"w-4 h-4 accent-cyan-600 rounded cursor-pointer\"", "flex items-center justify-between text-xs cursor-pointer", "class=\"font-bold text-gray-700\"")}
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-cyan-100">
${_r("Fin Size Scale", "valFinSize", "1.0x", "id=\"slFinSize\" min=\"0.5\" max=\"2.0\" step=\"0.05\" value=\"1.0\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "", "text-cyan-700 font-mono")}
${_r("Attachment Segment", "valFinSegment", "Node 2", "id=\"slFinSegment\" min=\"1\" max=\"4\" step=\"1\" value=\"2\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "", "text-cyan-700 font-mono")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Paddle Speed", "valFinPaddleSpeed", "1.0x", "id=\"slFinPaddleSpeed\" min=\"0.2\" max=\"3.0\" step=\"0.1\" value=\"1.0\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "", "text-cyan-700 font-mono")}
${_r("Paddle Sway Amplitude", "valFinPaddleAmp", "1.0x", "id=\"slFinPaddleAmp\" min=\"0.0\" max=\"2.5\" step=\"0.1\" value=\"1.0\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "", "text-cyan-700 font-mono")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Dash Swept Angle", "valFinDashAngle", "45°", "id=\"slFinDashAngle\" min=\"25\" max=\"75\" step=\"1\" value=\"45\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "", "text-cyan-700 font-mono")}
${_r("Reverse Dash Angle", "valFinRetractAngle", "135°", "id=\"slFinRetractAngle\" min=\"105\" max=\"160\" step=\"1\" value=\"135\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "", "text-cyan-700 font-mono")}
</div>
</div>
</details>
</div>`;
    }
    function _renderTabRagdolls() {
        return `<!-- Tab 2: Ragdolls -->
<div id="tabContentRagdolls" class="space-y-3.5 hidden">
<div class="bg-rose-50/75 p-3 rounded-xl border border-rose-200 space-y-2.5">
<div class="flex items-center justify-between border-b border-rose-200/80 pb-2">
<div>
<label class="font-black text-rose-950 block text-xs uppercase tracking-wider">Global Segment Gibs</label>
<span class="text-[10px] text-rose-700 font-normal">Protruding bones, tendrils, girders & wires on cuts</span>
</div>
<input type="checkbox" id="cbGibsGlobal" checked class="w-4 h-4 accent-rose-600 cursor-pointer rounded">
</div>
<div id="subGibsToggles" class="grid grid-cols-2 gap-2 pt-0.5 text-[11px]">
${_c("Player", "id=\"cbGibsPlayer\" checked class=\"w-3.5 h-3.5 accent-rose-600 cursor-pointer rounded\"", "flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-rose-200 cursor-pointer", "class=\"font-bold text-gray-800\"")}
${_c("Narwhals", "id=\"cbGibsNarwhals\" checked class=\"w-3.5 h-3.5 accent-rose-600 cursor-pointer rounded\"", "flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-rose-200 cursor-pointer", "class=\"font-bold text-gray-800\"")}
${_c("Bosses", "id=\"cbGibsBosses\" checked class=\"w-3.5 h-3.5 accent-rose-600 cursor-pointer rounded\"", "flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-rose-200 cursor-pointer", "class=\"font-bold text-gray-800\"")}
${_c("Robowhales", "id=\"cbGibsRobos\" checked class=\"w-3.5 h-3.5 accent-rose-600 cursor-pointer rounded\"", "flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-rose-200 cursor-pointer", "class=\"font-bold text-gray-800\"")}
</div>
</div>
<div class="flex items-center justify-between bg-gray-50 p-2.5 rounded-xl border border-gray-200">
<div>
<label class="font-bold text-gray-900 block text-xs">Ragdoll Entity Collisions</label>
<span class="text-[10px] text-gray-500 font-normal">Bump living bodies & tusks (Obstacles always collide)</span>
</div>
<input type="checkbox" id="cbRagdoll" class="w-4 h-4 accent-blue-600 cursor-pointer rounded">
</div>
<div class="bg-gray-50 p-2.5 rounded-xl border border-gray-200">
<div class="flex justify-between mb-1">
<span class="text-gray-800">Ragdoll Lifetime (Decay)</span>
<span id="valRagdollLife" class="text-blue-600 font-mono font-bold">1.0s</span>
</div>
<input type="range" id="slRagdollLife" min="1.0" max="8.0" step="0.5" value="1.0" class="w-full cursor-pointer">
</div>
<div class="bg-gray-50 p-2.5 rounded-xl border border-gray-200">
<div class="flex justify-between mb-1">
<span class="text-gray-800">Tumble Spin Multiplier</span>
<span id="valRagdollSpin" class="text-blue-600 font-mono font-bold">1.0x</span>
</div>
<input type="range" id="slRagdollSpin" min="0.2" max="3.0" step="0.1" value="1.0" class="w-full cursor-pointer">
</div>
${_ds("Advanced: Ragdoll Spine Solver")}
<div class="mt-3 pt-2.5 border-t border-slate-200 space-y-2">
<div><div class="flex justify-between mb-0.5"><span class="text-gray-700">Constraint Solver Passes</span><span id="valAdvRagIters" class="text-blue-600 font-mono">3 Passes</span></div>
                        <input type="range" id="slAdvRagIters" min="1" max="8" step="1" value="3" class="w-full cursor-pointer">
                        <span class="text-[10px] text-gray-500 font-normal block mt-0.5">Higher passes make severed ragdoll spines stiffer on impact</span>
                    </div>
                </div>
            </details>
        </div>
`;
    }

    function _renderTabParticles() {
        return `        <!-- Tab 3: Particles & Shadows -->
        <div id="tabContentParticles" class="space-y-3.5 hidden">
            <!-- Dynamic Shadows & Lighting Card -->
            <div class="bg-indigo-50/70 p-3 rounded-xl border border-indigo-200 space-y-2.5">
                <span class="text-[10px] font-black uppercase tracking-wider text-indigo-950 block">Dynamic Shadows & Angler Lighting</span>
                <div class="flex items-center justify-between">
                    <div>
                        <span class="font-bold text-gray-900 block text-xs">Dynamic Elevation Shadows</span>
                        <span class="text-[10px] text-gray-500 font-normal">Drop shadows with Z-height breach on dash</span>
                    </div>
                    <input type="checkbox" id="cbDynamicShadows" data-config="dynamicShadowsEnabled" checked class="w-4 h-4 accent-indigo-600 rounded cursor-pointer">
                </div>
                <div class="flex items-center justify-between pt-1 border-t border-indigo-200/60">
                    <div>
                        <span class="font-bold text-gray-900 block text-xs">Angler Bulb Light Bloom</span>
                        <span class="text-[10px] text-gray-500 font-normal">Soft radial color glow around active bulbs</span>
                    </div>
                    <input type="checkbox" id="cbPointLightBloom" data-config="pointLightBloomEnabled" checked class="w-4 h-4 accent-indigo-600 rounded cursor-pointer">
                </div>
                <div class="flex items-center justify-between pt-1 border-t border-indigo-200/60">
                    <div>
                        <span class="font-bold text-gray-900 block text-xs">Angler Light Cast Shadows</span>
                        <span class="text-[10px] text-gray-500 font-normal">Cast directional shadow hulls behind obstacles</span>
                    </div>
                    <input type="checkbox" id="cbPointLightShadows" data-config="dynamicPointLightShadowsEnabled" checked class="w-4 h-4 accent-indigo-600 rounded cursor-pointer">
                </div>
                <div class="grid grid-cols-2 gap-2 pt-1 border-t border-indigo-200/60">
                    <div>
                        <div class="flex justify-between mb-0.5"><span class="text-gray-700">Ground Shadow Opacity</span><span id="valShadowOpacity" class="text-indigo-600 font-mono">22%</span></div><input type="range" id="slShadowOpacity" data-config="globalShadowOpacity" min="0.05" max="0.50" step="0.01" value="0.22" class="w-full cursor-pointer accent-indigo-600"></div>
${_r("Point Light Radius", "valLightRadius", "650px", "id=\"slLightRadius\" data-config=\"pointLightRadius\" min=\"300\" max=\"1000\" step=\"25\" value=\"650\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "", "text-indigo-600 font-mono")}
</div>
</div>
<!-- Tusk Collision Bubble FX Card -->
<div class="bg-cyan-50/70 p-3 rounded-xl border border-cyan-200 space-y-2.5">
<span class="text-[10px] font-black uppercase tracking-wider text-cyan-950 block">Tusk Clash Bubble Particles</span>
<div class="flex items-center justify-between">
<div>
<span class="font-bold text-gray-900 block text-xs">Bubble Ground Shadows</span>
<span class="text-[10px] text-gray-500 font-normal">Translucent drop shadow tracking under each rising bubble</span>
</div>
<input type="checkbox" id="cbBubbleShadow" data-config="clashBubbleShadowsEnabled" checked class="w-4 h-4 accent-cyan-600 rounded cursor-pointer">
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-cyan-200/60">
${_r("Bubbles / Clash", "valBubbleAmount", "10", "id=\"slBubbleAmount\" data-config=\"clashBubbleAmount\" min=\"3\" max=\"30\" step=\"1\" value=\"10\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "", "text-cyan-700 font-mono")}
${_r("Bubble Lifetime", "valBubbleLife", "2.0s", "id=\"slBubbleLife\" data-config=\"clashBubbleLifetime\" min=\"0.5\" max=\"4.0\" step=\"0.25\" value=\"2.0\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "", "text-cyan-700 font-mono")}
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-cyan-200/60">
${_r("Rise Speed", "valBubbleRise", "65px/s", "id=\"slBubbleRise\" data-config=\"clashBubbleRiseSpeed\" min=\"20\" max=\"180\" step=\"5\" value=\"65\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "", "text-cyan-700 font-mono")}
${_r("Wobble Sway", "valBubbleWobble", "24", "id=\"slBubbleWobble\" data-config=\"clashBubbleWobble\" min=\"5\" max=\"60\" step=\"2\" value=\"24\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "", "text-cyan-700 font-mono")}
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-cyan-200/60 text-xs">
${_c("Premature Pop", "id=\"cbBubblePrematurePop\" data-config=\"clashBubblePrematurePopEnabled\" checked class=\"w-4 h-4 accent-cyan-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Bubble Pop FX", "id=\"cbBubblePopFX\" data-config=\"clashBubblePopFXEnabled\" checked class=\"w-4 h-4 accent-cyan-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
</div>
</div>
<!-- Dashing & Dead Head Bubble Streams Card -->
<div class="bg-cyan-50/70 p-3 rounded-xl border border-cyan-200 space-y-2.5">
<span class="text-[10px] font-black uppercase tracking-wider text-cyan-950 block">Dash & Dead Head Bubble Streams</span>
<!-- 1. Dashing Bubbles Section -->
<div class="space-y-1.5">
<div class="flex items-center justify-between">
<div>
<span class="font-bold text-gray-900 block text-xs">Dash Bubbles Trail</span>
<span class="text-[10px] text-gray-500 font-normal">Emits from flanks and tail fluke during dashes</span>
</div>
<input type="checkbox" id="cbDashBubbles" data-config="dashBubblesEnabled" checked class="w-4 h-4 accent-cyan-600 rounded cursor-pointer">
</div>
<div class="grid grid-cols-3 gap-2 pt-1 border-t border-cyan-200/60">
${_r("Density", "valDashBubbleDensity", "50%", "id=\"slDashBubbleDensity\" data-config=\"dashBubbleDensity\" min=\"10\" max=\"150\" step=\"5\" value=\"50\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-cyan-700 font-mono text-[10px]")}
${_r("Duration", "valDashBubbleDur", "50%", "id=\"slDashBubbleDur\" data-config=\"dashBubbleDurationRatio\" min=\"10\" max=\"100\" step=\"5\" value=\"50\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-cyan-700 font-mono text-[10px]")}
${_r("Pop Chance", "valDashBubblePop", "35%", "id=\"slDashBubblePop\" data-config=\"dashBubblePrematurePopChance\" min=\"0\" max=\"100\" step=\"5\" value=\"35\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-cyan-700 font-mono text-[10px]")}
</div>
</div>
<!-- 2. Post-Dash Mouth Stream Section -->
<div class="space-y-1.5 pt-2 border-t border-cyan-200/60">
<div class="flex items-center justify-between">
<div>
<span class="font-bold text-gray-900 block text-xs">Post-Dash Mouth Stream</span>
<span class="text-[10px] text-gray-500 font-normal">Bubbles emit gently from mouth after dashing</span>
</div>
<input type="checkbox" id="cbPostDashBubbles" data-config="postDashBubblesEnabled" checked class="w-4 h-4 accent-cyan-600 rounded cursor-pointer">
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-cyan-200/60">
${_r("Duration", "valPostDashDur", "1.0s", "id=\"slPostDashDur\" data-config=\"postDashBubbleDuration\" min=\"0.2\" max=\"3.0\" step=\"0.1\" value=\"1.0\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-cyan-700 font-mono text-[10px]")}
${_r("Frequency", "valPostDashRate", "4.5/s", "id=\"slPostDashRate\" data-config=\"postDashBubbleFrequency\" min=\"1.0\" max=\"12.0\" step=\"0.5\" value=\"4.5\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-cyan-700 font-mono text-[10px]")}
</div>
</div>
<!-- 3. Dead Head Mouth Stream Section -->
<div class="space-y-1.5 pt-2 border-t border-cyan-200/60">
<div class="flex items-center justify-between">
<div>
<span class="font-bold text-gray-900 block text-xs">Dead Head Mouth Stream</span>
<span class="text-[10px] text-gray-500 font-normal">Steady stream of bubbles from dead narwhal mouth</span>
</div>
<input type="checkbox" id="cbDeathBubbles" data-config="deathBubblesEnabled" checked class="w-4 h-4 accent-cyan-600 rounded cursor-pointer">
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-cyan-200/60">
${_r("Duration", "valDeathBubbleDur", "3.0s", "id=\"slDeathBubbleDur\" data-config=\"deathBubbleDuration\" min=\"0.5\" max=\"8.0\" step=\"0.5\" value=\"3.0\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-cyan-700 font-mono text-[10px]")}
${_r("Frequency", "valDeathBubbleRate", "8.0/s", "id=\"slDeathBubbleRate\" data-config=\"deathBubbleFrequency\" min=\"2.0\" max=\"20.0\" step=\"1.0\" value=\"8.0\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-cyan-700 font-mono text-[10px]")}
</div>
</div>
</div>
<!-- Blood Particles -->
<div class="bg-red-50/70 p-2.5 rounded-xl border border-red-200 space-y-2">
<div class="flex items-center justify-between">
<div>
<label class="font-black text-red-950 block text-xs uppercase tracking-wider">"Bloody" Effect Profile</label>
<span class="text-[10px] text-red-600 font-normal">Emits blood droplets upon severance</span>
</div>
<input type="checkbox" id="cbBloodyEffect" checked class="w-4 h-4 accent-red-600 cursor-pointer rounded">
</div>
</div>
<div class="flex items-center justify-between bg-gray-50 p-2.5 rounded-xl border border-gray-200">
<div>
<label class="font-bold text-gray-900 block text-xs">Blood Particle Collisions</label>
<span class="text-[10px] text-gray-500 font-normal">Droplets physically bounce off bodies & obstacles</span>
</div>
<input type="checkbox" id="cbBloodCollision" checked class="w-4 h-4 accent-red-600 cursor-pointer rounded">
</div>
<div class="bg-gray-50 p-2.5 rounded-xl border border-gray-200">
<div class="flex justify-between mb-1">
<span class="text-gray-800">Bleed Amount / Density</span>
<span id="valBloodAmount" class="text-red-600 font-mono font-bold">18</span>
</div>
<input type="range" id="slBloodAmount" min="6" max="45" step="1" value="18" class="w-full cursor-pointer accent-red-600">
</div>
<div class="bg-gray-50 p-2.5 rounded-xl border border-gray-200">
<div class="flex justify-between mb-1">
<span class="text-gray-800">Particle Decay (Lifetime)</span>
<span id="valBloodDecay" class="text-red-600 font-mono font-bold">3.0s</span>
</div>
<input type="range" id="slBloodDecay" min="1.0" max="6.0" step="0.5" value="3.0" class="w-full cursor-pointer accent-red-600">
</div>
<!-- Robowhale / Mothership Electricity Effects -->
<div class="bg-sky-50/70 p-2.5 rounded-xl border border-sky-200 space-y-2 mt-3">
<div class="flex items-center justify-between">
<div>
<label class="font-black text-sky-950 block text-xs uppercase tracking-wider">Robo Electric Arcs FX</label>
<span class="text-[10px] text-sky-700 font-normal">Discharges electricity on robos & motherships</span>
</div>
<input type="checkbox" id="cbElectricEffect" checked class="w-4 h-4 accent-sky-500 cursor-pointer rounded">
</div>
</div>
<div class="bg-gray-50 p-2.5 rounded-xl border border-gray-200">
<div class="flex justify-between mb-1">
<span class="text-gray-800">Electric Density / Amount</span>
<span id="valElectricAmount" class="text-sky-600 font-mono font-bold">6</span>
</div>
<input type="range" id="slElectricAmount" min="1" max="18" step="1" value="6" class="w-full cursor-pointer accent-sky-500">
</div>
<div class="bg-gray-50 p-2.5 rounded-xl border border-gray-200">
<div class="flex justify-between mb-1">
<span class="text-gray-800">Electric Arc Lifetime</span>
<span id="valElectricLife" class="text-sky-600 font-mono font-bold">1.0s</span>
</div>
<input type="range" id="slElectricLife" min="0.2" max="3.0" step="0.1" value="1.0" class="w-full cursor-pointer accent-sky-500">
</div>
<!-- Animated Swooping Sword Slice FX Card -->
<div class="bg-indigo-50/70 p-2.5 rounded-xl border border-indigo-200 space-y-2 mt-3">
<div class="flex items-center justify-between">
<div>
<label class="font-black text-indigo-950 block text-xs uppercase tracking-wider">Animated Sword Slice FX</label>
<span class="text-[10px] text-indigo-700 font-normal">Swooping crescent blade slice on tusks & segment cuts</span>
</div>
<input type="checkbox" id="cbSliceFXEnabled" data-config="sliceFXEnabled" checked class="w-4 h-4 accent-indigo-600 cursor-pointer rounded">
</div>
</div>
<div class="bg-gray-50 p-2.5 rounded-xl border border-gray-200">
<div class="flex justify-between mb-1">
<span class="text-gray-800">Slice Arc Scale</span>
<span id="valSliceFXScale" class="text-indigo-600 font-mono font-bold">1.0x</span>
</div>
<input type="range" id="slSliceFXScale" data-config="sliceFXScale" min="0.4" max="2.5" step="0.1" value="1.0" class="w-full cursor-pointer accent-indigo-600">
</div>
<div class="bg-gray-50 p-2.5 rounded-xl border border-gray-200">
<div class="flex justify-between mb-1">
<span class="text-gray-800">Slice Animation Duration</span>
<span id="valSliceFXDuration" class="text-indigo-600 font-mono font-bold">0.34s</span>
</div>
<input type="range" id="slSliceFXDuration" data-config="sliceFXDuration" min="0.10" max="0.70" step="0.02" value="0.34" class="w-full cursor-pointer accent-indigo-600">
</div>
<div class="grid grid-cols-2 gap-2">
<div class="bg-gray-50 p-2 rounded-xl border border-gray-200">
<div class="flex justify-between mb-0.5">
<span class="text-gray-700 text-[10px]">Blade Width</span>
<span id="valSliceFXWidthScale" class="text-indigo-600 font-mono text-[10px] font-bold">0.65x</span>
</div>
<input type="range" id="slSliceFXWidthScale" data-config="sliceFXWidthScale" min="0.30" max="1.50" step="0.05" value="0.65" class="w-full cursor-pointer accent-indigo-600">
</div>
<div class="bg-gray-50 p-2 rounded-xl border border-gray-200">
<div class="flex justify-between mb-0.5">
<span class="text-gray-700 text-[10px]">Slice Opacity</span>
<span id="valSliceFXBaseOpacity" class="text-indigo-600 font-mono text-[10px] font-bold">80%</span>
</div>
<input type="range" id="slSliceFXBaseOpacity" data-config="sliceFXBaseOpacity" min="0.20" max="1.00" step="0.05" value="0.80" class="w-full cursor-pointer accent-indigo-600">
</div>
</div>
<div class="grid grid-cols-2 gap-2 mt-2">
<div class="bg-gray-50 p-2 rounded-xl border border-gray-200 flex items-center justify-between">
<div>
<span class="text-gray-700 text-[10px] block font-bold">Slice Blur</span>
<span class="text-[9px] text-gray-500">Glow & motion blur</span>
</div>
<input type="checkbox" id="cbSliceFXBlurEnabled" data-config="sliceFXBlurEnabled" checked class="w-4 h-4 accent-indigo-600 cursor-pointer rounded">
</div>
<div class="bg-gray-50 p-2 rounded-xl border border-gray-200">
<div class="flex justify-between mb-0.5">
<span class="text-gray-700 text-[10px]">Blur Radius</span>
<span id="valSliceFXBlurAmount" class="text-indigo-600 font-mono text-[10px] font-bold">8px</span>
</div>
<input type="range" id="slSliceFXBlurAmount" data-config="sliceFXBlurAmount" min="0" max="20" step="1" value="8" class="w-full cursor-pointer accent-indigo-600">
</div>
</div>
<!-- Tusk Clash Strike Slash FX Card -->
<div class="bg-cyan-50/70 p-2.5 rounded-xl border border-cyan-200 space-y-2 mt-3">
<div class="flex items-center justify-between">
<div>
<label class="font-black text-cyan-950 block text-xs uppercase tracking-wider">Tusk Clash Slash FX</label>
<span class="text-[10px] text-cyan-700 font-normal">2-phase animated crescent blade on tusk clashes</span>
</div>
<input type="checkbox" id="cbTuskClashFXEnabled" data-config="tuskClashFXEnabled" checked class="w-4 h-4 accent-cyan-600 cursor-pointer rounded">
</div>
</div>
<div class="bg-gray-50 p-2.5 rounded-xl border border-gray-200">
<div class="flex justify-between mb-1">
<span class="text-gray-800">Animation Duration</span>
<span id="valTuskClashFXDuration" class="text-cyan-600 font-mono font-bold">0.75s</span>
</div>
<input type="range" id="slTuskClashFXDuration" data-config="tuskClashFXDuration" min="0.20" max="2.00" step="0.05" value="0.75" class="w-full cursor-pointer accent-cyan-600">
</div>
<div class="grid grid-cols-2 gap-2">
<div class="bg-gray-50 p-2 rounded-xl border border-gray-200">
<div class="flex justify-between mb-0.5">
<span class="text-gray-700 text-[10px]">Crescent Length</span>
<span id="valTuskClashFXLengthScale" class="text-cyan-600 font-mono text-[10px] font-bold">0.95x</span>
</div>
<input type="range" id="slTuskClashFXLengthScale" data-config="tuskClashFXLengthScale" min="0.40" max="2.00" step="0.05" value="0.95" class="w-full cursor-pointer accent-cyan-600">
</div>
<div class="bg-gray-50 p-2 rounded-xl border border-gray-200">
<div class="flex justify-between mb-0.5">
<span class="text-gray-700 text-[10px]">Blade Thickness</span>
<span id="valTuskClashFXWidthScale" class="text-cyan-600 font-mono text-[10px] font-bold">0.85x</span>
</div>
<input type="range" id="slTuskClashFXWidthScale" data-config="tuskClashFXWidthScale" min="0.30" max="2.00" step="0.05" value="0.85" class="w-full cursor-pointer accent-cyan-600">
</div>
</div>
<!-- Ground Silt / Mud Disturbance Card -->
<div class="bg-amber-50/70 p-3 rounded-xl border border-amber-200 space-y-2.5 mt-3">
<div class="flex items-center justify-between">
<div>
<label class="font-black text-amber-950 block text-xs uppercase tracking-wider">Ground Silt / Mud Disturbance</label>
<span class="text-[10px] text-amber-700 font-normal">Kicks up murky sediment & mud plumes from lake floor</span>
</div>
<input type="checkbox" id="cbSiltEnabled" data-config="siltDisturbanceEnabled" checked class="w-4 h-4 accent-amber-600 rounded cursor-pointer">
</div>
<!-- Sliders Grid -->
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-amber-200/60">
${_r("Puff Density", "valSiltAmount", "10", "id=\"slSiltAmount\" data-config=\"siltAmount\" min=\"3\" max=\"30\" step=\"1\" value=\"10\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-amber-800 font-mono text-[10px]")}
${_r("Cloud Lifetime", "valSiltLife", "1.8s", "id=\"slSiltLife\" data-config=\"siltLifetime\" min=\"0.5\" max=\"4.0\" step=\"0.1\" value=\"1.8\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-amber-800 font-mono text-[10px]")}
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-amber-200/60">
${_r("Puff Radius", "valSiltSize", "14px", "id=\"slSiltSize\" data-config=\"siltBaseSize\" min=\"6\" max=\"32\" step=\"1\" value=\"14\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-amber-800 font-mono text-[10px]")}
${_r("Spread Speed", "valSiltSpread", "55px/s", "id=\"slSiltSpread\" data-config=\"siltSpreadSpeed\" min=\"15\" max=\"140\" step=\"5\" value=\"55\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-amber-800 font-mono text-[10px]")}
</div>
<!-- Trigger Sub-Toggles -->
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-amber-200/60 text-xs">
${_c("Dash Start", "id=\"cbSiltDashStart\" data-config=\"siltTriggerDashStart\" checked class=\"w-3.5 h-3.5 accent-amber-600 rounded cursor-pointer\"", "flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-amber-200 cursor-pointer", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Dash End", "id=\"cbSiltDashEnd\" data-config=\"siltTriggerDashEnd\" checked class=\"w-3.5 h-3.5 accent-amber-600 rounded cursor-pointer\"", "flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-amber-200 cursor-pointer", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Sharp Turn", "id=\"cbSiltSharpTurn\" data-config=\"siltTriggerSharpTurn\" checked class=\"w-3.5 h-3.5 accent-amber-600 rounded cursor-pointer\"", "flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-amber-200 cursor-pointer", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Ragdoll Floor", "id=\"cbSiltRagdollFloor\" data-config=\"siltTriggerRagdollFloor\" checked class=\"w-3.5 h-3.5 accent-amber-600 rounded cursor-pointer\"", "flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-amber-200 cursor-pointer", "class=\"font-bold text-gray-800 text-[11px]\"")}
</div>
</div>
</div>`;
    }

    function _renderTabSpawn() {
        return `<!-- Tab 4: Multi-Spawn Tab -->
<div id="tabContentSpawn" class="space-y-3.5 hidden">
<div class="bg-emerald-50/70 p-3 rounded-xl border border-emerald-200 space-y-2.5">
<div>
<label class="font-black text-emerald-950 block text-xs uppercase tracking-wider mb-0.5">Entity Deployment</label>
<p class="text-[10px] text-gray-600 font-normal">Click Deploy to activate multi-placement mode. Left-click anywhere in arena repeatedly to spawn. Right-click or Esc clears spawn mode.</p>
</div>
<div class="space-y-1">
<label class="text-gray-700 font-bold block text-[11px]">Entity Choice</label>
<select id="selSpawnEntity" class="w-full bg-white border border-gray-300 rounded-lg p-2 text-xs font-bold text-gray-800 cursor-pointer shadow-sm">
<option value="ffa">Random FFA Enemy (Team 0)</option>
<option value="friendly">Friendly AI (Team 1)</option>
<option value="reinforcement">reinforcmentAI (Team 1)</option>
<option value="enemy">Enemy AI (Team 2)</option>
<option value="robowhale">Robowhale (Tier 1 • Team 3)</option>
<option value="robowhale_t2">Tier 2 Robowhale [Lv 10 • 2 HP]</option>
<option value="robowhale_t3">Tier 3 Robowhale [Lv 20 • 3 HP]</option>
<option value="mothership">Mothership Boss (Team 3, Non-Mission)</option>
<option value="mineral">Mineral Deposit (Destructible 15 HP)</option>
<option value="mine">Naval Mine (Explosive • 8 Prongs)</option>
<option value="dodgeball">Dodgeball (Neutral / Team Combat Ball)</option>
<option value="dodgeball_team1">DodgeballAI (Team 1 • Blue)</option>
<option value="dodgeball_team2">DodgeballAI (Team 2 • Red)</option>
<option value="zombie">Undead Zombie (Team 4 • Infected)</option>
<option value="squid">Squid (Utility AI Creature)</option>
</select>
</div>
<div id="spawnEntityLevelWrap" class="pt-1 space-y-1">
<div id="spawnEntityLevelHeader" class="flex justify-between items-center text-[11px] font-bold text-gray-700">
<span id="lblSpawnEntityLevel">Whale Level (1 - 20)</span>
<span id="valSpawnEntityLevel" class="text-emerald-700 font-mono font-bold">Lv 1</span>
</div>
<div class="flex items-center gap-2">
<input type="range" id="slSpawnEntityLevel" min="1" max="20" step="1" value="1" class="flex-1 cursor-pointer accent-emerald-600">
<button type="button" id="btnSpawnNoAI" aria-pressed="false" class="px-2.5 py-1 rounded-md border border-gray-300 bg-white text-[10px] font-extrabold text-gray-700 uppercase tracking-wide whitespace-nowrap hover:bg-gray-100 transition cursor-pointer">No AI</button>
</div>
</div>
<div id="spawnWhaleLoadoutWrap" class="pt-1.5 space-y-2 border-t border-emerald-200/80">
<div class="flex items-center gap-4 text-[11px] font-bold text-gray-700">
<label class="flex items-center gap-1.5 cursor-pointer select-none">
<input type="checkbox" id="chkSpawnWhaleTusk" checked class="cursor-pointer accent-emerald-600">
<span>Tusk</span>
</label>
<label class="flex items-center gap-1.5 cursor-pointer select-none">
<input type="checkbox" id="chkSpawnWhaleArmored" class="cursor-pointer accent-emerald-600">
<span>Armored</span>
</label>
</div>
<div class="grid grid-cols-2 gap-2">
<div class="space-y-0.5">
<label for="selSpawnLeftFlipper" class="text-gray-700 font-bold block text-[10px]">Left Flipper</label>
<select id="selSpawnLeftFlipper" class="w-full bg-white border border-gray-300 rounded-lg p-1.5 text-[11px] font-bold text-gray-800 cursor-pointer shadow-sm">
<option value="none">None</option>
</select>
</div>
<div class="space-y-0.5">
<label for="selSpawnRightFlipper" class="text-gray-700 font-bold block text-[10px]">Right Flipper</label>
<select id="selSpawnRightFlipper" class="w-full bg-white border border-gray-300 rounded-lg p-1.5 text-[11px] font-bold text-gray-800 cursor-pointer shadow-sm">
<option value="none">None</option>
</select>
</div>
</div>
</div>
<button id="btnSpawnEntity" class="stone-btn-moss w-full py-2.5 px-3 text-xs flex items-center justify-center gap-1.5">
<span>Activate Placement Mode</span>
</button>
<button type="button" id="btnDeleteMode" class="w-full py-2 px-3 rounded-lg border-2 border-red-700 bg-red-600 hover:bg-red-700 active:bg-red-800 text-white font-extrabold text-xs uppercase tracking-wide shadow-sm transition cursor-pointer flex items-center justify-center gap-1.5">
<span>Delete Mode (Red Cursor)</span>
</button>
</div>
<div id="spawnItemsSection" class="bg-amber-50/70 p-3 rounded-xl border border-amber-200 space-y-2.5">
<div>
<label class="font-black text-amber-950 block text-xs uppercase tracking-wider mb-0.5">Items</label>
<p class="text-[10px] text-gray-600 font-normal">Grabbable weapons and throwable items spawned at ground level. Grab with LMB (mouse) or RT (controller) within 1.4 tusk lengths.</p>
</div>
<div class="space-y-1">
<label class="text-gray-700 font-bold block text-[11px]">Item Choice</label>
<select id="selSpawnItem" class="w-full bg-white border border-gray-300 rounded-lg p-2 text-xs font-bold text-gray-800 cursor-pointer shadow-sm">
<option value="mini_mine">Mini Mine (Compact physics-prong mine (0.7s fuse, 0.7x blast))</option>
<option value="sword">Sword (75% whale length, +10% turn bonus, lethal unarmored impale)</option>
<option value="axe">Axe (66% whale length, top-heavy bash/slice, slight turn/mobility penalty)</option>
<option value="mace">Mace / Flail (70% chain length, 7 links (in-house Matter.js physics), immense knockback &amp; shield bypass)</option>
<option value="trident">Trident (Throwable grabbable projectile; velocity damage, armor pen, multi-pierce &amp; stick)</option>
<option value="ruby_wand">Ruby Wand (2-shot magical wand; 250ms wind-up bolt applies 15s inLove charm)</option>
<option value="shield">Shield (60% whale length, stamina-backed block, ink deflection &amp; bash disarm)</option>
<option value="armor_clump">Armor Clump (Equips 0-100 HP forged armor onto every body segment and both flippers)</option>
</select>
</div>
<button id="btnSpawnItem" class="stone-btn-moss w-full py-2 px-3 text-xs flex items-center justify-center gap-1.5">
<span>Spawn Selected Item</span>
</button>
</div>
<div id="spawnObstaclesSection" class="bg-slate-50/80 p-3 rounded-xl border border-slate-300 space-y-2.5">
<div>
<label class="font-black text-slate-900 block text-xs uppercase tracking-wider mb-0.5">Obstacles</label>
<p class="text-[10px] text-gray-600 font-normal">Arena obstacles and the 3D radial-extrusion test pillar. Flat z = 0 collision footprint stays visible even when leaning or faded.</p>
</div>
<div class="space-y-1">
<label for="selSpawnObstacle" class="text-gray-700 font-bold block text-[11px]">Obstacle Choice</label>
<select id="selSpawnObstacle" class="w-full bg-white border border-gray-300 rounded-lg p-2 text-xs font-bold text-gray-800 cursor-pointer shadow-sm">
<option value="obs_test_pillar">Test Rectangular Pillar (Radial Extrusion 3D)</option>
<option value="obs_jagged_boulder">Jagged Boulder (Tiered • H: 70)</option>
<option value="obs_boulder_solid">Solid Boulder</option>
<option value="obs_boulder_broken">Broken Boulder (C-Shape)</option>
<option value="obs_boulder_lobed">Lobed Boulder</option>
<option value="obs_boulder_hollow">Hollow Boulder (U-Shape)</option>
<option value="obs_ship_mast">Splintered Ship Mast</option>
<option value="obs_ship_planks">Deck Planks</option>
<option value="obs_ship_anchor">Ship Anchor</option>
<option value="obs_ship_cannon">Naval Cannon</option>
</select>
</div>
<button id="btnSpawnObstacle" class="stone-btn-moss w-full py-2 px-3 text-xs flex items-center justify-center gap-1.5">
<span>Spawn Selected Obstacle</span>
</button>
</div>
</div>`;
    }
    function _renderTabCombat() {
        return `<!-- Tab 5: Combat & Precision Slicing (Clean Unified) -->
<div id="tabContentCombat" class="space-y-3.5 hidden">
<div class="bg-rose-50/70 p-3 rounded-xl border border-rose-200 space-y-2.5">
<span class="text-[10px] font-black uppercase tracking-wider text-rose-950 block">Combat & Respawn Thresholds</span>
<div><div class="flex justify-between mb-1"><span class="text-gray-800">Respawn Camera Delay</span><span id="valRespawnTime" class="text-rose-600 font-mono font-bold">1.0s</span>
                    </div>
                    <input type="range" id="slRespawnTime" min="0.2" max="5.0" step="0.1" value="1.0" class="w-full cursor-pointer accent-rose-600">
                    <span class="text-[10px] text-gray-500 font-normal block mt-0.5">Duration of severed-head POV before auto-respawn</span>
                </div>
                <div class="pt-2 border-t border-rose-200/60">
                    <div class="flex justify-between mb-1">
                        <span class="text-gray-800">Speed Required for Slice</span>
                        <span id="valSliceSpeed" class="text-rose-600 font-mono font-bold">220</span>
                    </div>
                    <input type="range" id="slSliceSpeed" min="50" max="450" step="10" value="220" class="w-full cursor-pointer accent-rose-600">
                    <span class="text-[10px] text-gray-500 font-normal block mt-0.5">Minimum speed needed to slice when not actively dashing</span>
                </div>
            </div>

            <!-- Precision Slicing, Dynamic Slow & Cut Drag -->
            <div class="bg-amber-50/70 p-3 rounded-xl border border-amber-200 space-y-2.5" id="v142CombatBox">
                <span class="text-[10px] font-black uppercase tracking-wider text-amber-950 block">Precision Slicing & Integrity</span>
                <div class="grid grid-cols-2 gap-2">
                    <div>
                        <div class="flex justify-between mb-0.5"><span class="text-gray-800">Min Slice Angle</span><span id="valAdvSliceAngle" class="text-amber-700 font-mono font-bold">25°</span></div><input type="range" id="slAdvSliceAngle" min="0" max="60" step="1" value="25" class="w-full cursor-pointer accent-amber-600"></div>
${_r("Slow / Missing Seg", "valAdvSlowSeg", "7%", "id=\"slAdvSlowSeg\" min=\"0.01\" max=\"0.20\" step=\"0.01\" value=\"0.07\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between mb-0.5", "class=\"text-gray-800\"", "text-amber-700 font-mono font-bold")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Fatal Integrity %", "valAdvIntegrity", "35%", "id=\"slAdvIntegrity\" min=\"0.10\" max=\"0.75\" step=\"0.05\" value=\"0.35\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between mb-0.5", "class=\"text-gray-800\"", "text-amber-700 font-mono font-bold")}
${_r("Robo Clash Stun", "valAdvRoboStun", "0.45s", "id=\"slAdvRoboStun\" min=\"0.05\" max=\"1.50\" step=\"0.05\" value=\"0.45\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between mb-0.5", "class=\"text-gray-800\"", "text-amber-700 font-mono font-bold")}
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-amber-200/70">
${_r("Robo Angler %", "valAdvRoboAngler", "75%", "id=\"slAdvRoboAngler\" min=\"0\" max=\"100\" step=\"5\" value=\"75\" class=\"w-full cursor-pointer accent-rose-600\"", "flex justify-between mb-0.5", "class=\"text-gray-800\"", "text-rose-600 font-mono font-bold")}
${_r("Active Drone Cap", "valAdvActiveCap", "6 Live", "id=\"slAdvActiveCap\" min=\"1\" max=\"16\" step=\"1\" value=\"6\" class=\"w-full cursor-pointer accent-rose-600\"", "flex justify-between mb-0.5", "class=\"text-gray-800\"", "text-rose-600 font-mono font-bold")}
</div>
<div class="pt-2 border-t border-amber-200/70">
<div class="flex justify-between mb-0.5">
<span class="text-gray-800 font-bold">Slicer Momentum Cut Drag %</span>
<span id="valAdvSliceDrag" class="text-amber-700 font-mono font-bold">15%</span>
</div>
<input type="range" id="slAdvSliceDrag" min="0" max="60" step="1" value="15" class="w-full cursor-pointer accent-amber-600">
<span class="text-[10px] text-gray-500 font-normal block mt-0.5">Reduces attacker's current velocity by % upon slicing an enemy</span>
</div>
<div class="pt-2 border-t border-amber-200/70 flex items-center justify-between">
<div>
<span class="text-xs font-bold text-gray-800 block">Headshots Require Dashing</span>
<span class="text-[10px] text-gray-500">Only dashing strikes trigger instant intact-body headshots</span>
</div>
<input type="checkbox" id="cbHeadshotRequireDash" data-config="headshotRequireDash" checked class="w-4 h-4 accent-amber-600 rounded cursor-pointer">
</div>
<div class="pt-2 border-t border-amber-200/70 space-y-2">
<span class="text-[10px] font-black uppercase tracking-wider text-amber-950 block">Protection & Dazed Status Effects</span>
<div class="grid grid-cols-2 gap-2">
${_r("Protection Dur", "valAdvProtDur", "0.50s", "id=\"slAdvProtDur\" data-config=\"advProtectionDuration\" min=\"0.0\" max=\"3.0\" step=\"0.05\" value=\"0.50\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between mb-0.5", "class=\"text-gray-800\"", "text-amber-700 font-mono font-bold")}
<div class="flex items-center justify-between pt-3">
<span class="text-gray-800 font-bold text-[11px]">Yellow 1/3s Flash</span>
<input type="checkbox" id="cbAdvProtFlash" data-config="advProtectionFlashEnabled" checked class="w-4 h-4 accent-amber-600 rounded cursor-pointer">
</div>
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Dazed Star Speed", "valDazedSpeed", "4.2x", "id=\"slDazedSpeed\" data-config=\"dazedStarOrbitSpeed\" min=\"1.0\" max=\"10.0\" step=\"0.2\" value=\"4.2\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between mb-0.5", "class=\"text-gray-800\"", "text-amber-700 font-mono font-bold")}
${_r("Dazed Star Size", "valDazedScale", "12px", "id=\"slDazedScale\" data-config=\"dazedStarScale\" min=\"6\" max=\"24\" step=\"1\" value=\"12\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between mb-0.5", "class=\"text-gray-800\"", "text-amber-700 font-mono font-bold")}
</div>
${_c("Show Animated 3-Star Dazed Icon on Tusk", "id=\"cbDazedIcon\" data-config=\"dazedStarIconEnabled\" checked class=\"w-4 h-4 accent-amber-600 rounded cursor-pointer\"", "flex items-center justify-between text-xs cursor-pointer pt-0.5", "class=\"font-bold text-gray-800\"")}
<div class="pt-2 border-t border-amber-200/70 space-y-1">
<span class="text-[10px] font-black uppercase tracking-wider text-amber-950 block">Player Dazed Status Penalties</span>
<div class="grid grid-cols-3 gap-2">
${_r("Move Spd", "valDazedMovePenalty", "0.50x", "id=\"slDazedMovePenalty\" data-config=\"dazedMovementPenaltyMulti\" min=\"0.10\" max=\"1.00\" step=\"0.05\" value=\"0.50\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between mb-0.5", "class=\"text-gray-800 text-[10px]\"", "text-amber-700 font-mono text-[10px]")}
${_r("Turn Spd", "valDazedTurnPenalty", "0.50x", "id=\"slDazedTurnPenalty\" data-config=\"dazedTurnPenaltyMulti\" min=\"0.10\" max=\"1.00\" step=\"0.05\" value=\"0.50\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between mb-0.5", "class=\"text-gray-800 text-[10px]\"", "text-amber-700 font-mono text-[10px]")}
${_r("Dash Regen", "valDazedRegenPenalty", "0.50x", "id=\"slDazedRegenPenalty\" data-config=\"dazedDashRegenPenaltyMulti\" min=\"0.10\" max=\"1.00\" step=\"0.05\" value=\"0.50\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between mb-0.5", "class=\"text-gray-800 text-[10px]\"", "text-amber-700 font-mono text-[10px]")}
</div>
</div>
<div class="pt-2 border-t border-amber-200/70 space-y-2">
<span class="text-[10px] font-black uppercase tracking-wider text-amber-950 block">Dynamic Clash Recoil & Shock Daze</span>
${_r("Recoil Knockback Multiplier", "valRecoilMulti", "1.0x", "id=\"slRecoilMulti\" data-config=\"combatRecoilMulti\" min=\"0.4\" max=\"2.5\" step=\"0.1\" value=\"1.0\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between mb-0.5", "class=\"text-gray-800 text-xs\"", "text-amber-700 font-mono font-bold")}
</div>
<div class="pt-2 border-t border-amber-200/70 space-y-1.5">
<span class="text-[10px] font-black uppercase tracking-wider text-amber-950 block">RMB Reverse Dash Protection</span>
<p class="text-[10px] text-gray-600 font-normal">RMB reverse dash emits identical start/active/end FX as LMB dash and grants temporary protection.</p>
${_r("RMB Protection Duration", "valRmbProtectionDuration", "0.50s", "id=\"slRmbProtectionDuration\" data-config=\"rmbProtectionDuration\" min=\"0.10\" max=\"2.0\" step=\"0.05\" value=\"0.50\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between font-semibold text-gray-700 mb-0.5", "", "font-mono text-amber-700 font-bold")}
</div>
</div>
</div>
<!-- Density & Mass Scaling (Body Size & Segment Knockback / Daze Poise) -->
<div class="bg-indigo-50/70 p-3 rounded-xl border border-indigo-200 space-y-2.5" id="densityPhysicsBox">
<div class="flex items-center justify-between">
<span class="text-[10px] font-black uppercase tracking-wider text-indigo-950 block">Density & Mass-Ratio Combat Physics</span>
${_c("Enabled", "id=\"cbDensitySystem\" data-config=\"densitySystemEnabled\" checked class=\"w-4 h-4 accent-indigo-600 rounded cursor-pointer\"", "flex items-center gap-1.5 text-xs font-bold text-indigo-900 cursor-pointer")}
</div>
<p class="text-[10px] text-indigo-700/80 leading-tight">Larger & multi-segment narwhals gain physical density: resisting dazes, shrugging off knockback, and launching lighter whales with crushing impact.</p>
<div class="grid grid-cols-2 gap-2">
<div><div class="flex justify-between mb-0.5"><span class="text-gray-800 text-[11px] font-medium">Knockback Transfer</span><span id="valDensityKnockback" class="text-indigo-700 font-mono font-bold text-xs">1.0x</span>
                        </div>
                        <input type="range" id="slDensityKnockback" data-config="densityKnockbackMulti" min="0.2" max="3.0" step="0.1" value="1.0" class="w-full cursor-pointer accent-indigo-600">
                        <span class="text-[9.5px] text-gray-500 block">Heavier whales inflict more recoil velocity</span>
                    </div>
                    <div>
                        <div class="flex justify-between mb-0.5">
                            <span class="text-gray-800 text-[11px] font-medium">Base Daze Threshold</span>
                            <span id="valDensityThreshold" class="text-indigo-700 font-mono font-bold text-xs">160</span>
                        </div>
                        <input type="range" id="slDensityThreshold" data-config="densityDazeBaseThreshold" min="50" max="450" step="10" value="160" class="w-full cursor-pointer accent-indigo-600">
                        <span class="text-[9.5px] text-gray-500 block">Min shock needed to stun; scales with density</span>
                    </div>
                </div>

                <div class="grid grid-cols-2 gap-2 pt-1 border-t border-indigo-200/60">
                    <div>
                        <div class="flex justify-between mb-0.5">
                            <span class="text-gray-800 text-[11px] font-medium">Daze Time Reduction</span>
                            <span id="valDensityDazeReduc" class="text-indigo-700 font-mono font-bold text-xs">1.0x</span>
                        </div>
                        <input type="range" id="slDensityDazeReduc" data-config="densityDazeDurationMulti" min="0.0" max="2.5" step="0.1" value="1.0" class="w-full cursor-pointer accent-indigo-600">
                        <span class="text-[9.5px] text-gray-500 block">How quickly dense whales recover from stuns</span>
                    </div>
                    <div>
                        <div class="flex justify-between mb-0.5">
                            <span class="text-gray-800 text-[11px] font-medium">Segment Weight %</span>
                            <span id="valDensitySegWeight" class="text-indigo-700 font-mono font-bold text-xs">65%</span>
                        </div>
                        <input type="range" id="slDensitySegWeight" data-config="densitySegmentWeight" min="0.1" max="1.0" step="0.05" value="0.65" class="w-full cursor-pointer accent-indigo-600">
                        <span class="text-[9.5px] text-gray-500 block">Contribution of body segments to density</span>
                    </div>
                </div>
            </div>


            <!-- Faction Mobility & Archetype Modifiers -->
            <div class="bg-indigo-50/70 p-3 rounded-xl border border-indigo-200 space-y-2.5">
                <span class="text-[10px] font-black uppercase tracking-wider text-indigo-950 block">Faction Mobility & Archetype Modifiers</span>
                
                <!-- Organic Faction -->
                <div class="grid grid-cols-2 gap-2">
                    <div>
                        <div class="flex justify-between mb-0.5"><span class="text-gray-700 text-[10px]">Organic Turn Speed</span><span id="valOrganicTurnSpeed" class="text-indigo-700 font-mono text-[10px]">0.95x</span></div><input type="range" id="slOrganicTurnSpeed" data-config="organicTurnSpeedMulti" min="0.50" max="1.50" step="0.05" value="0.95" class="w-full cursor-pointer accent-indigo-600"></div>
${_r("Organic Accel", "valOrganicAccel", "0.95x", "id=\"slOrganicAccel\" data-config=\"organicAccelMulti\" min=\"0.50\" max=\"1.50\" step=\"0.05\" value=\"0.95\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-700 font-mono text-[10px]")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Organic Dash Turn Lock", "valOrganicDashTurnLock", "25%", "id=\"slOrganicDashTurnLock\" data-config=\"organicDashTurnLockRatio\" min=\"0.00\" max=\"1.00\" step=\"0.05\" value=\"0.25\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-700 font-mono text-[10px]")}
${_r("Organic Late Turn Multi", "valOrganicDashTurnLate", "0.85x", "id=\"slOrganicDashTurnLate\" data-config=\"organicDashTurnLateMulti\" min=\"0.00\" max=\"1.50\" step=\"0.05\" value=\"0.85\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-700 font-mono text-[10px]")}
</div>
<!-- Robotic Faction -->
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-indigo-200/60">
${_r("Robotic Turn Speed", "valRoboTurnSpeed", "1.10x", "id=\"slRoboTurnSpeed\" data-config=\"roboTurnSpeedMulti\" min=\"0.50\" max=\"1.50\" step=\"0.05\" value=\"1.10\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-700 font-mono text-[10px]")}
${_r("Robotic Accel", "valRoboAccel", "1.10x", "id=\"slRoboAccel\" data-config=\"roboAccelMulti\" min=\"0.50\" max=\"1.50\" step=\"0.05\" value=\"1.10\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-700 font-mono text-[10px]")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Robotic Dash Turn Lock", "valRoboDashTurnLock", "25%", "id=\"slRoboDashTurnLock\" data-config=\"roboDashTurnLockRatio\" min=\"0.00\" max=\"1.00\" step=\"0.05\" value=\"0.25\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-700 font-mono text-[10px]")}
${_r("Robotic Late Turn Multi", "valRoboDashTurnLate", "1.00x", "id=\"slRoboDashTurnLate\" data-config=\"roboDashTurnLateMulti\" min=\"0.00\" max=\"1.50\" step=\"0.05\" value=\"1.00\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-700 font-mono text-[10px]")}
</div>
<!-- Zombie Faction -->
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-indigo-200/60">
${_r("Zombie Turn Speed", "valZombieTurnSpeed", "0.85x", "id=\"slZombieTurnSpeed\" data-config=\"zombieTurnSpeedMulti\" min=\"0.40\" max=\"1.50\" step=\"0.05\" value=\"0.85\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-700 font-mono text-[10px]")}
${_r("Zombie Accel", "valZombieAccel", "0.85x", "id=\"slZombieAccel\" data-config=\"zombieAccelMulti\" min=\"0.40\" max=\"1.50\" step=\"0.05\" value=\"0.85\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-700 font-mono text-[10px]")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Zombie Dash Speed", "valZombieDashSpeed", "0.85x", "id=\"slZombieDashSpeed\" data-config=\"zombieDashSpeedMulti\" min=\"0.40\" max=\"1.50\" step=\"0.05\" value=\"0.85\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-700 font-mono text-[10px]")}
${_r("Zombie Regen Multi", "valZombieRegen", "0.68x", "id=\"slZombieRegen\" data-config=\"zombieRegenMulti\" min=\"0.40\" max=\"1.50\" step=\"0.01\" value=\"0.68\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-700 font-mono text-[10px]")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Zombie Dash Turn Lock", "valZombieDashTurnLock", "25%", "id=\"slZombieDashTurnLock\" data-config=\"zombieDashTurnLockRatio\" min=\"0.00\" max=\"1.00\" step=\"0.05\" value=\"0.25\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-700 font-mono text-[10px]")}
${_r("Zombie Late Turn Multi", "valZombieDashTurnLate", "0.85x", "id=\"slZombieDashTurnLate\" data-config=\"zombieDashTurnLateMulti\" min=\"0.00\" max=\"1.50\" step=\"0.05\" value=\"0.85\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-700 font-mono text-[10px]")}
</div>
<!-- Default AI Zombie Fight-Back Timer -->
<div class="pt-1 border-t border-indigo-200/60">
<div class="flex justify-between mb-0.5"><span class="text-gray-800 text-xs">Default AI Zombie Retaliation Chase Timer</span><span id="valFlankerZombieFightBackTime" class="text-indigo-700 font-mono font-bold">5.0s</span></div>
<input type="range" id="slFlankerZombieFightBackTime" data-config="flankerZombieFightBackTime" min="1.0" max="15.0" step="0.5" value="5.0" class="w-full cursor-pointer accent-indigo-600">
<span class="text-[10px] text-gray-500 font-normal block mt-0.5">Time being chased by a zombie before Default AI stops fleeing and fights back</span>
</div>
<!-- Default AI Predictive Dodging -->
<div class="pt-2 border-t border-indigo-200/60 space-y-2">
<div class="flex items-center justify-between">
<div>
<span class="text-gray-800 font-bold text-[11px] block">AI Defensive Dodging</span>
<span class="text-[10px] text-gray-500 font-normal">Predict incoming charges & time evasive forward/backward dash</span>
</div>
<input type="checkbox" id="cbAiDodging" data-config="aiDodgingEnabled" checked class="w-4 h-4 accent-indigo-600 rounded cursor-pointer">
</div>
${_r("Default AI Dodge Reflex", "valFlankerDodgeChance", "75%", "id=\"slFlankerDodgeChance\" data-config=\"flankerDodgeChance\" min=\"0.10\" max=\"1.00\" step=\"0.05\" value=\"0.75\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-700 font-mono text-[10px]")}
${_r("Robo AI Dodge Reflex", "valRoboAiDodgeChance", "90%", "id=\"slRoboAiDodgeChance\" data-config=\"roboAiDodgeChance\" min=\"0.10\" max=\"1.00\" step=\"0.05\" value=\"0.90\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-700 font-mono text-[10px]")}
${_r("AI Dash Buffer Multiplier", "valAiDashBufferMultiplier", "120%", "id=\"slAiDashBufferMultiplier\" data-config=\"aiDashBufferMultiplier\" min=\"0.50\" max=\"2.50\" step=\"0.05\" value=\"1.20\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-700 font-mono text-[10px]")}
</div>
</div>
<!-- Advanced Slicing, Anatomy & Leveling -->
${_ds("Advanced: Slicing, Anatomy &amp; Leveling")}
<div class="mt-3 pt-2.5 border-t border-slate-200 space-y-2.5">
${_r("Fatal Cut Threshold (%)", "valAdvFatalCut", "50%", "id=\"slAdvFatalCut\" min=\"0.10\" max=\"0.90\" step=\"0.05\" value=\"0.50\" class=\"w-full cursor-pointer accent-rose-600\"", "flex justify-between mb-0.5", "", "text-rose-600 font-mono")}
<div class="grid grid-cols-2 gap-2">
${_r("Regrow (Org)", "valAdvRegrowOrg", "0.45s", "id=\"slAdvRegrowOrg\" min=\"0.10\" max=\"2.00\" step=\"0.05\" value=\"0.45\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
${_r("Regrow (Robo)", "valAdvRegrowRobo", "0.90s", "id=\"slAdvRegrowRobo\" min=\"0.10\" max=\"2.50\" step=\"0.05\" value=\"0.90\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Wound Spd (Org)", "valAdvWoundOrg", "75%", "id=\"slAdvWoundOrg\" min=\"0.10\" max=\"1.00\" step=\"0.05\" value=\"0.75\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
${_r("Wound Spd (Robo)", "valAdvWoundRobo", "6%", "id=\"slAdvWoundRobo\" min=\"0.02\" max=\"1.00\" step=\"0.02\" value=\"0.06\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Base Tusk Len", "valAdvBaseTusk", "41.99", "id=\"slAdvBaseTusk\" min=\"20\" max=\"110\" step=\"0.5\" value=\"41.99\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
${_r("Base Body Width", "valAdvBaseWidth", "27.8", "id=\"slAdvBaseWidth\" min=\"14\" max=\"55\" step=\"0.5\" value=\"27.8\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Base Segments", "valAdvBaseSegs", "11", "id=\"slAdvBaseSegs\" min=\"5\" max=\"24\" step=\"1\" value=\"11\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
${_r("Segment Spacing", "valAdvSegSpace", "10.9", "id=\"slAdvSegSpace\" min=\"6.0\" max=\"18.0\" step=\"0.5\" value=\"10.9\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
</div>
${_r("Spawn Invulnerability", "valAdvSpawnInvuln", "2.0s", "id=\"slAdvSpawnInvuln\" min=\"0.0\" max=\"6.0\" step=\"0.5\" value=\"2.0\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5", "", "text-amber-600 font-mono")}
<div class="pt-2 border-t border-slate-200 font-bold text-[10px] uppercase text-slate-500">Per-Level Scaling & Charge Unlocks</div>
<div class="grid grid-cols-2 gap-2">
${_r("Spd / Lv", "valAdvSpdLv", "1.5%", "id=\"slAdvSpdLv\" min=\"0.0\" max=\"0.05\" step=\"0.005\" value=\"0.015\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
${_r("Regen / Lv", "valAdvRegenLv", "1.5%", "id=\"slAdvRegenLv\" min=\"0.0\" max=\"0.05\" step=\"0.005\" value=\"0.015\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
</div>
<div class="grid grid-cols-3 gap-1.5">
${_r("Len/Lv", "valAdvLenLv", "2.0%", "id=\"slAdvLenLv\" min=\"0.0\" max=\"0.05\" step=\"0.005\" value=\"0.020\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
${_r("Wid/Lv", "valAdvWidLv", "1.0%", "id=\"slAdvWidLv\" min=\"0.0\" max=\"0.04\" step=\"0.005\" value=\"0.010\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
${_r("Tusk/Lv", "valAdvTuskLv", "1.5%", "id=\"slAdvTuskLv\" min=\"0.0\" max=\"0.05\" step=\"0.005\" value=\"0.015\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("2nd Dash Lv", "valAdvCharge2Lv", "Lv 5", "id=\"slAdvCharge2Lv\" min=\"1\" max=\"20\" step=\"1\" value=\"5\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
${_r("3rd Dash Lv", "valAdvCharge3Lv", "Lv 20", "id=\"slAdvCharge3Lv\" min=\"2\" max=\"20\" step=\"1\" value=\"20\" class=\"w-full cursor-pointer\"", "flex justify-between mb-0.5")}
</div>
</div>
</details>
</div>`;
    }
    function _renderTabCosmetics() {
        return `<!-- Tab 6: Cosmetics Tab -->
<div id="tabContentCosmetics" class="space-y-3.5 hidden">
<!-- Player Model Chassis / Race Selector -->
<div class="bg-indigo-50/75 p-3 rounded-xl border border-indigo-200 space-y-2">
<span class="text-[10px] font-black uppercase tracking-wider text-indigo-950 block">Player Model Chassis / Race</span>
<div>
<label class="text-[11px] font-bold text-gray-700 block mb-1">Chassis Architecture</label>
<select id="selPlayerModel" data-config="playerModelType" class="w-full bg-white border border-indigo-200 rounded-lg p-1.5 text-xs font-bold text-gray-800 cursor-pointer shadow-sm">
<option value="ORGANIC">Organic Narwhal (Standard Biological)</option>
<option value="ROBO">Robowhale (Nanite Repair • Infection Immune)</option>
<option value="HARPOON">Harpoon Robowhale (Experimental • Disembodied Tusk)</option>
<option value="ZOMBIE">Undead Zombie (Infectious Tusk • Trailing Viscera)</option>
<option value="SQUID">Squid (Jet-Propelled Cephalopod)</option>
</select>
</div>
</div>
<div class="bg-indigo-50/75 p-3 rounded-xl border border-indigo-200 space-y-2.5">
<span class="text-[10px] font-black uppercase tracking-wider text-indigo-950 block">Player Soft-Body Wardrobe</span>
<div class="grid grid-cols-2 gap-2">
<div>
<label class="text-[11px] font-bold text-gray-700 block mb-1">Headwear (Node 0)</label>
<select id="selPlayerHat" class="w-full bg-white border border-indigo-200 rounded-lg p-1.5 text-xs font-bold text-gray-800 cursor-pointer">
<option value="0">None</option>
<option value="1">Golden Crown</option>
<option value="2">Captain Tricorne</option>
<option value="3">Ninja Headband</option>
<option value="4">Viking Horns</option>
</select>
</div>
<div>
<label class="text-[11px] font-bold text-gray-700 block mb-1">Body Wear (Spine)</label>
<select id="selPlayerCape" class="w-full bg-white border border-indigo-200 rounded-lg p-1.5 text-xs font-bold text-gray-800 cursor-pointer">
<option value="0">None</option>
<option value="1">Flowing Cape</option>
<option value="2">Tactical Harness</option>
<option value="3">Neck Bandana</option>
</select>
</div>
</div>
</div>
<div class="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2">
<span class="text-[10px] font-black uppercase tracking-wider text-slate-800 block">Procedural Decals, Scars & Bot Gear</span>
${_c("Organic Face Decals (Eyepatch / War Paint)", "id=\"cbCosmDecals\" checked class=\"w-4 h-4 accent-indigo-600 rounded cursor-pointer\"", "flex items-center justify-between text-xs cursor-pointer", "class=\"font-bold text-gray-700\"")}
${_c("Spine Battle Scars (Flex with Body)", "id=\"cbCosmScars\" checked class=\"w-4 h-4 accent-indigo-600 rounded cursor-pointer\"", "flex items-center justify-between text-xs cursor-pointer", "class=\"font-bold text-gray-700\"")}
${_c("Soft-Body Clothing & Tail Bands", "id=\"cbCosmClothes\" checked class=\"w-4 h-4 accent-indigo-600 rounded cursor-pointer\"", "flex items-center justify-between text-xs cursor-pointer", "class=\"font-bold text-gray-700\"")}
${_c("Organic Tusk Blood Staining & Decals", "id=\"cbTuskStaining\" data-config=\"tuskStainingEnabled\" checked class=\"w-4 h-4 accent-indigo-600 rounded cursor-pointer\"", "flex items-center justify-between text-xs cursor-pointer", "class=\"font-bold text-gray-700\"")}
<div class="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
${_r("Bot Hat %", "valBotHatPct", "35%", "id=\"slBotHatPct\" min=\"0\" max=\"100\" step=\"5\" value=\"35\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "", "text-indigo-600 font-mono")}
${_r("Bot Cape %", "valBotCapePct", "25%", "id=\"slBotCapePct\" min=\"0\" max=\"100\" step=\"5\" value=\"25\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "", "text-indigo-600 font-mono")}
</div>
${_c("Severed Ragdolls Retain Clothes, Scars & Beacons", "id=\"cbRagdollKeepCosmetics\" checked class=\"w-4 h-4 accent-indigo-600 rounded cursor-pointer\"", "flex items-center justify-between text-xs cursor-pointer pt-2 border-t border-slate-200 mt-1", "class=\"font-bold text-indigo-900\"")}
${_c("Enable Soft Shaded Mech Chassis (No Harsh Outlines)", "id=\"cbMechanicalSmoothShading\" data-config=\"mechSmoothShadingEnabled\" checked class=\"w-4 h-4 accent-indigo-600 rounded cursor-pointer\"", "flex items-center justify-between text-xs cursor-pointer pt-2 border-t border-slate-200 mt-1", "class=\"font-bold text-gray-700\"")}
<div class="pt-2 border-t border-slate-200 mt-1 space-y-2">
${_c("Invisible to NPCs (AI Bots Ignore Player)", "id=\"cbInvisibleToNpc\" class=\"w-4 h-4 accent-indigo-600 rounded cursor-pointer\"", "flex items-center justify-between text-xs cursor-pointer", "class=\"font-bold text-indigo-900\"")}
${_r("Invisibility Translucency", "valInvisibleToNpcAlpha", "50%", "id=\"slInvisibleToNpcAlpha\" min=\"0\" max=\"100\" step=\"5\" value=\"50\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5 text-xs", "", "text-indigo-600 font-mono")}
</div>
</div>
</div>`;
    }
    function _renderTabModes() {
        return `<!-- Tab 7: Modes Tab (Consolidated Game Mode Rules) -->
<div id="tabContentModes" class="space-y-3.5 hidden">
<!-- Mode Selector Card (Locked to Active Mode Options) -->
<div class="bg-indigo-50/70 p-3 rounded-xl border border-indigo-200 space-y-2.5">
<div class="flex justify-between items-center">
<span class="text-[10px] font-black uppercase tracking-wider text-indigo-900 block">Game Mode Rules</span>
</div>
<div>
<label class="block text-gray-700 mb-1 text-[11px] font-bold">Active Game Mode (Change via Main Menu)</label>
<select id="selGameMode" data-config="currentMode" disabled class="w-full bg-gray-100 border border-indigo-300 rounded-lg p-2 text-xs font-bold text-indigo-950 cursor-not-allowed opacity-90 shadow-sm" title="Game mode is locked during match. Change game mode from the Main Menu.">
<option value="HARVEST" selected>Harvest Mode (Active)</option>
<option value="INFECTION">Infection Outbreak (Active)</option>
<option value="FFA">Free-For-All (Active)</option>
<option value="TDM">Team Deathmatch (Active)</option>
<option value="DODGEBALL">Dodgeball Arena (Active)</option>
</select>
</div>
<div id="modesObstacleLockNotice" class="text-[10px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-2 hidden">
<strong>Harvest Mode Active:</strong> Obstacle density is locked to <strong>2%</strong> coverage.
</div>
<div class="pt-2 border-t border-indigo-200/80">
<label class="block text-gray-700 mb-1 text-[11px] font-bold">AI Difficulty</label>
<select id="selAiDifficulty" data-config="aiDifficulty" class="w-full bg-white border border-indigo-300 rounded-lg p-2 text-xs font-bold text-indigo-950 shadow-sm cursor-pointer hover:border-indigo-500 transition-colors">
<option value="advanced" selected>Advanced (Default - Dodging, Leading, Pathfinding & Flanking Enabled)</option>
<option value="simple">Simple (Relaxed - Dodging, Leading, Pathfinding & Flanking Disabled)</option>
</select>
<span class="text-[10px] text-gray-500 font-normal block mt-1">Simple difficulty turns off dodging, predictive leading, obstacle pathfinding, and flanking for all AI narwhals.</span>
</div>
</div>
<!-- Mothership Assault Mode Settings Panel -->
<div id="modePanelMothership" class="bg-rose-50/60 rounded-xl border border-rose-300 p-3 space-y-2.5 hidden">
<div class="flex justify-between items-center pb-1 border-b border-rose-200">
<span class="text-[11px] font-black uppercase tracking-wider text-rose-900">Mothership Assault Mode Rules</span>
</div>
<div class="space-y-2.5">
<div class="grid grid-cols-2 gap-2">
${_r("Boss Max HP", "valAdvMsHP", "10 HP", "id=\"slAdvMsHP\" data-config=\"advMothershipHP\" min=\"1\" max=\"30\" step=\"1\" value=\"10\" class=\"w-full cursor-pointer accent-rose-600\"", "flex justify-between mb-0.5", "", "text-rose-600 font-mono")}
${_r("Hit Grace Shield", "valAdvMsGrace", "1.0s", "id=\"slAdvMsGrace\" data-config=\"advMothershipGrace\" min=\"0.1\" max=\"3.0\" step=\"0.1\" value=\"1.0\" class=\"w-full cursor-pointer accent-rose-600\"", "flex justify-between mb-0.5", "", "text-rose-600 font-mono")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Hit Recoil Force", "valAdvMsRecoil", "500", "id=\"slAdvMsRecoil\" data-config=\"advMothershipRecoil\" min=\"100\" max=\"1000\" step=\"25\" value=\"500\" class=\"w-full cursor-pointer accent-rose-600\"", "flex justify-between mb-0.5", "", "text-rose-600 font-mono")}
${_r("Boss Speed Multi", "valAdvMsSpeed", "0.80x", "id=\"slAdvMsSpeed\" data-config=\"advMothershipSpeed\" min=\"0.20\" max=\"1.60\" step=\"0.05\" value=\"0.80\" class=\"w-full cursor-pointer accent-rose-600\"", "flex justify-between mb-0.5", "", "text-rose-600 font-mono")}
</div>
${_r("Angler Alert Radius", "valAdvMsAlertRad", "600px", "id=\"slAdvMsAlertRad\" data-config=\"advMothershipAlertRad\" min=\"200\" max=\"1400\" step=\"50\" value=\"600\" class=\"w-full cursor-pointer accent-rose-600\"", "flex justify-between mb-0.5", "", "text-rose-600 font-mono")}
<div class="grid grid-cols-2 gap-2">
${_r("Total Drone Pool", "valAdvMsPool", "6", "id=\"slAdvMsPool\" data-config=\"advMothershipDronePool\" min=\"0\" max=\"20\" step=\"1\" value=\"6\" class=\"w-full cursor-pointer accent-rose-600\"", "flex justify-between mb-0.5", "", "text-rose-600 font-mono")}
${_r("Initial Escorts", "valAdvMsEscorts", "3", "id=\"slAdvMsEscorts\" data-config=\"advMothershipInitEscorts\" min=\"0\" max=\"10\" step=\"1\" value=\"3\" class=\"w-full cursor-pointer accent-rose-600\"", "flex justify-between mb-0.5", "", "text-rose-600 font-mono")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Urgent Fab (&lt;3)", "valAdvMsUrgent", "1.0s", "id=\"slAdvMsUrgent\" data-config=\"advMothershipUrgentFab\" min=\"0.3\" max=\"5.0\" step=\"0.1\" value=\"1.0\" class=\"w-full cursor-pointer accent-rose-600\"", "flex justify-between mb-0.5", "", "text-rose-600 font-mono")}
${_r("Std Fab (&ge;3)", "valAdvMsStd", "5.0s", "id=\"slAdvMsStd\" data-config=\"advMothershipStdFab\" min=\"1.0\" max=\"15.0\" step=\"0.5\" value=\"5.0\" class=\"w-full cursor-pointer accent-rose-600\"", "flex justify-between mb-0.5", "", "text-rose-600 font-mono")}
</div>
${_r("Mission Clock Limit", "valAdvMissionClock", "120s", "id=\"slAdvMissionClock\" data-config=\"advMissionDuration\" min=\"30\" max=\"360\" step=\"10\" value=\"120\" class=\"w-full cursor-pointer accent-rose-600\"", "flex justify-between mb-0.5", "", "text-rose-600 font-mono")}
</div>
</div>
<!-- Harvest Mode Settings Panel -->
<div id="modePanelHarvest" class="bg-emerald-50/70 rounded-xl border border-emerald-300 p-3 space-y-2.5 hidden">
<div class="flex justify-between items-center pb-1 border-b border-emerald-200">
<span class="text-[11px] font-black uppercase tracking-wider text-emerald-950">Harvest Mode Rules</span>
</div>
<div class="space-y-2.5">
<div class="grid grid-cols-2 gap-2">
${_r("Mineral Deposits", "valMineralCount", "5", "id=\"slMineralCount\" data-config=\"harvestMineralCount\" min=\"2\" max=\"20\" step=\"1\" value=\"5\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
${_r("Deposit HP", "valMineralHP", "15 HP", "id=\"slMineralHP\" data-config=\"harvestMineralHP\" min=\"5\" max=\"50\" step=\"1\" value=\"15\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Harvest Reinforce Lifespan", "valHarvestMinLifespan", "100.0s", "id=\"slHarvestMinLifespan\" data-config=\"harvestReinforceLifespan\" min=\"10\" max=\"180\" step=\"5\" value=\"100\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
${_r("Mothership Respawn", "valHarvestMothershipRespawn", "5.0s", "id=\"slHarvestMothershipRespawn\" data-config=\"harvestMothershipRespawnDelay\" min=\"1.0\" max=\"30.0\" step=\"1.0\" value=\"5.0\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
</div>
${_c("Reinforcements Match Player Level", "id=\"cbReinforceMatchLevel\" data-config=\"reinforceMatchPlayerLevel\" checked class=\"w-4 h-4 accent-emerald-600 rounded cursor-pointer\"", "flex items-center justify-between text-xs cursor-pointer pt-1 border-t border-emerald-200", "class=\"font-bold text-gray-700\"")}
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-emerald-200">
${_r("Robo Harvest Stab Interval", "valHarvestStabInterval", "3.0s", "id=\"slHarvestStabInterval\" data-config=\"harvestStabInterval\" min=\"1.0\" max=\"6.0\" step=\"0.5\" value=\"3.0\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
${_r("Mineral Detection Radius", "valHarvestScanRadius", "850px", "id=\"slHarvestScanRadius\" data-config=\"harvestScanRadius\" min=\"400\" max=\"1400\" step=\"50\" value=\"850\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-emerald-200">
${_r("Invulnerability Grace", "valMineralGrace", "0.8s", "id=\"slMineralGrace\" data-config=\"harvestMineralGrace\" min=\"0.1\" max=\"3.0\" step=\"0.1\" value=\"0.8\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
${_r("Grace Knockback", "valMineralRecoil", "450", "id=\"slMineralRecoil\" data-config=\"harvestMineralRecoil\" min=\"100\" max=\"1000\" step=\"25\" value=\"450\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
</div>
${_c("Only Robots Can Damage Minerals", "id=\"cbOnlyRobotsHarvest\" data-config=\"harvestOnlyRobosMine\" class=\"w-4 h-4 accent-emerald-600 rounded cursor-pointer\"", "flex items-center justify-between text-xs cursor-pointer pt-1 border-t border-emerald-200", "class=\"font-bold text-gray-700\"")}
</div>
</div>
<!-- Infection Mode Settings Panel -->
<div id="modePanelInfection" class="bg-emerald-50/70 rounded-xl border border-emerald-300 p-3 space-y-2.5 hidden">
<div class="flex justify-between items-center pb-1 border-b border-emerald-200">
<span class="text-[11px] font-black uppercase tracking-wider text-emerald-950">Infection Outbreak Rules</span>
</div>
<div class="space-y-2.5">
<div class="grid grid-cols-2 gap-2">
${_r("Match Duration", "valInfectionRoundDuration", "120s", "id=\"slInfectionRoundDuration\" data-config=\"infectionRoundDuration\" min=\"60\" max=\"300\" step=\"15\" value=\"120\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
${_r("Patient Zero Delay", "valInfectionStartGrace", "5s", "id=\"slInfectionStartGrace\" data-config=\"infectionStartGrace\" min=\"2\" max=\"15\" step=\"1\" value=\"5\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
</div>
${_r("Survivor Level (Locked)", "valOrganicFixedLevel", "Lv 5", "id=\"slOrganicFixedLevel\" data-config=\"organicFixedLevel\" min=\"1\" max=\"10\" step=\"1\" value=\"5\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-emerald-200">
${_r("Zombie Tier 1 Time", "valZombieMidUpgradeTime", "60s", "id=\"slZombieMidUpgradeTime\" data-config=\"zombieMidUpgradeTime\" min=\"20\" max=\"120\" step=\"5\" value=\"60\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
${_r("Zombie Tier 1 Level", "valZombieMidLevel", "Lv 5", "id=\"slZombieMidLevel\" data-config=\"zombieMidLevel\" min=\"2\" max=\"10\" step=\"1\" value=\"5\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-emerald-200">
${_r("Zombie Tier 2 Time", "valZombieLateUpgradeTime", "90s", "id=\"slZombieLateUpgradeTime\" data-config=\"zombieLateUpgradeTime\" min=\"40\" max=\"180\" step=\"5\" value=\"90\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
${_r("Zombie Tier 2 Level", "valZombieLateLevel", "Lv 10", "id=\"slZombieLateLevel\" data-config=\"zombieLateLevel\" min=\"5\" max=\"20\" step=\"1\" value=\"10\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-emerald-200">
${_r("Fast Respawn (&le; Threshold)", "valZombieFastRespawn", "1.0s", "id=\"slZombieFastRespawn\" data-config=\"zombieFastRespawnTime\" min=\"0.5\" max=\"5.0\" step=\"0.5\" value=\"1.0\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
${_r("Slow Respawn (> Threshold)", "valZombieSlowRespawn", "5.0s", "id=\"slZombieSlowRespawn\" data-config=\"zombieSlowRespawnTime\" min=\"1.0\" max=\"15.0\" step=\"0.5\" value=\"5.0\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
</div>
<div class="pt-1 border-t border-emerald-200">
<div class="flex justify-between mb-0.5"><span class="text-gray-700">Fast Respawn Count Threshold</span><span id="valZombieFastThreshold" class="text-emerald-700 font-mono">5 Zombies</span></div>
<input type="range" id="slZombieFastThreshold" data-config="zombieFastRespawnThreshold" min="1" max="15" step="1" value="5" class="w-full cursor-pointer accent-emerald-600">
</div>
</div>
</div>
<!-- FFA & TDM Quick Info Panel -->
<div id="modePanelFFA" class="bg-blue-50/60 rounded-xl border border-blue-200 p-3 space-y-1.5 hidden">
<span class="text-[11px] font-black uppercase tracking-wider text-blue-900 block">Free-For-All Configuration</span>
<p class="text-[10px] text-gray-600 font-normal">Lone wolf organic narwhal skirmish. Reinforcements are disabled in this mode.</p>
</div>
<div id="modePanelTDM" class="bg-sky-50/60 rounded-xl border border-sky-200 p-3 space-y-1.5 hidden">
<span class="text-[11px] font-black uppercase tracking-wider text-sky-900 block">Team Deathmatch Configuration</span>
<p class="text-[10px] text-gray-600 font-normal">Team 1 (Blue) vs. Team 2 (Red). Reinforcements are disabled in this mode.</p>
</div>
</div>`;
    }
    function _renderTabSound() {
        return `<!-- Tab 8: Dedicated Sound & SFX Configurations -->
<div id="tabContentSound" class="space-y-3.5 hidden">
<!-- 1. Ambient Ocean Soundscape -->
<div class="bg-cyan-50/70 p-3 rounded-xl border border-cyan-200 space-y-2.5">
<div class="flex items-center justify-between">
<span class="text-[10px] font-black uppercase tracking-wider text-cyan-900 block">Ambient Ocean Soundscape</span>
<input type="checkbox" id="cbSoundAmbientAudio" data-config="ambientAudioEnabled" checked class="rounded text-cyan-600 cursor-pointer">
</div>
<p class="text-[10px] text-gray-600 font-normal">Rolling oceanic wave swells and Minnaert active bubble pops (bass tone eliminated).</p>
<div id="subSoundAmbientControls" class="space-y-2 pt-1 border-t border-cyan-200">
${_r("Track Volume", "valSoundAmbientVolume", "65%", "id=\"slSoundAmbientVolume\" data-config=\"ambientAudioVolume\" min=\"0\" max=\"1.0\" step=\"0.05\" value=\"0.65\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between font-semibold text-gray-700 mb-0.5", "", "font-mono text-cyan-700")}
</div>
</div>
<!-- 2. Electrical Discharge SFX (Biting AC Arc + Ionization Sizzle) -->
<div class="bg-amber-50/70 p-3 rounded-xl border border-amber-200 space-y-2.5">
<span class="text-[10px] font-black uppercase tracking-wider text-amber-900 block">Electric Arc &amp; Spark Discharge SFX</span>
<p class="text-[10px] text-gray-600 font-normal">120Hz AC frequency-modulated arc synthesis with white noise sizzle crackles (zero woodiness).</p>
<div class="grid grid-cols-2 gap-3 pt-1 border-t border-amber-200">
${_r("Volume (30% Quieter)", "valElectricSfxVolume", "70%", "id=\"slElectricSfxVolume\" data-config=\"electricSfxVolume\" min=\"0\" max=\"1.0\" step=\"0.05\" value=\"0.70\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between font-semibold text-gray-700 mb-0.5", "", "font-mono text-amber-700")}
${_r("Trigger Chance", "valElectricSfxChance", "50%", "id=\"slElectricSfxChance\" data-config=\"electricSfxChance\" min=\"0\" max=\"1.0\" step=\"0.05\" value=\"0.50\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between font-semibold text-gray-700 mb-0.5", "", "font-mono text-amber-700")}
</div>
</div>
<!-- 3. Bubble FX SFX (Spawn Bloop & Burst Pop) -->
<div class="bg-blue-50/70 p-3 rounded-xl border border-blue-200 space-y-2.5">
<span class="text-[10px] font-black uppercase tracking-wider text-blue-900 block">Bubble Creation &amp; Popping SFX</span>
<p class="text-[10px] text-gray-600 font-normal">Dynamic Minnaert resonant bloop upon formation and crisp downward transient pop on burst.</p>
<div class="grid grid-cols-2 gap-3 pt-1 border-t border-blue-200">
${_r("Volume (50% Quieter)", "valBubbleSfxVolume", "50%", "id=\"slBubbleSfxVolume\" data-config=\"bubbleSfxVolume\" min=\"0\" max=\"1.0\" step=\"0.05\" value=\"0.50\" class=\"w-full cursor-pointer accent-blue-600\"", "flex justify-between font-semibold text-gray-700 mb-0.5", "", "font-mono text-blue-700")}
${_r("Trigger Chance", "valBubbleSfxChance", "50%", "id=\"slBubbleSfxChance\" data-config=\"bubbleSfxChance\" min=\"0\" max=\"1.0\" step=\"0.05\" value=\"0.50\" class=\"w-full cursor-pointer accent-blue-600\"", "flex justify-between font-semibold text-gray-700 mb-0.5", "", "font-mono text-blue-700")}
</div>
</div>
<!-- 4. Dynamic Swimming Flow & Fluke Strokes -->
<div class="bg-indigo-50/70 p-3 rounded-xl border border-indigo-200 space-y-2.5">
<span class="text-[10px] font-black uppercase tracking-wider text-indigo-900 block">Dynamic Hydrodynamic Swimming SFX</span>
<p class="text-[10px] text-gray-600 font-normal">Dual-stage fluid flow turbulence and rhythmic fluke swishes scaled continuously with speed.</p>
<div class="pt-1 border-t border-indigo-200">
<div class="flex justify-between font-semibold text-gray-700 mb-0.5">
<span>Swimming Volume</span>
<span id="valSwimSfxVolume" class="font-mono text-indigo-700">100%</span>
</div>
<input type="range" id="slSwimSfxVolume" data-config="swimSfxVolume" min="0" max="1.5" step="0.05" value="1.0" class="w-full cursor-pointer accent-indigo-600">
</div>
</div>
<!-- 5. Low Muffled Water Displacement Dash SFX -->
<div class="bg-teal-50/70 p-3 rounded-xl border border-teal-200 space-y-2.5">
<span class="text-[10px] font-black uppercase tracking-wider text-teal-900 block">Low Muffled Water Displacement Dash SFX</span>
<p class="text-[10px] text-gray-600 font-normal">Deep sub-aquatic mass displacement thud and brown noise fluid surge (replaces old electronic dash).</p>
<div class="pt-1 border-t border-teal-200">
<div class="flex justify-between font-semibold text-gray-700 mb-0.5">
<span>Dash Volume</span>
<span id="valDashSfxVolume" class="font-mono text-teal-700">85%</span>
</div>
<input type="range" id="slDashSfxVolume" data-config="dashSfxVolume" min="0" max="1.5" step="0.05" value="0.85" class="w-full cursor-pointer accent-teal-600">
</div>
</div>
<!-- 7. Seabed Silt & Ground Disturbance SFX -->
<div class="bg-yellow-50/70 p-3 rounded-xl border border-yellow-200 space-y-2.5">
<span class="text-[10px] font-black uppercase tracking-wider text-yellow-900 block">Seabed Sand &amp; Ground Disturbance SFX</span>
<p class="text-[10px] text-gray-600 font-normal">Low muffled ground disturbance and particulate scatter when seabed sand and silt are flung about.</p>
<div class="pt-1 border-t border-yellow-200">
<div class="flex justify-between font-semibold text-gray-700 mb-0.5">
<span>Ground Disturbance Volume</span>
<span id="valSiltSfxVolume" class="font-mono text-yellow-700">25%</span>
</div>
<input type="range" id="slSiltSfxVolume" data-config="siltSfxVolume" min="0" max="1.5" step="0.05" value="0.25" class="w-full cursor-pointer accent-yellow-600">
</div>
</div>
<!-- 8. Mystical Protection & Invulnerability Strike Deflection SFX -->
<div class="bg-purple-50/70 p-3 rounded-xl border border-purple-200 space-y-2.5">
<span class="text-[10px] font-black uppercase tracking-wider text-purple-900 block">Mystical Protection Deflection SFX</span>
<p class="text-[10px] text-gray-600 font-normal">Muffled mystical harmonic ricochet chime when a tusk strikes a protected or invulnerable narwhal.</p>
<div class="pt-1 border-t border-purple-200">
<div class="flex justify-between font-semibold text-gray-700 mb-0.5">
<span>Deflection Volume</span>
<span id="valDeflectSfxVolume" class="font-mono text-purple-700">60%</span>
</div>
<input type="range" id="slDeflectSfxVolume" data-config="deflectSfxVolume" min="0" max="1.5" step="0.05" value="0.60" class="w-full cursor-pointer accent-purple-600">
</div>
</div>
<!-- 9. Modular Faction Vocalizations & Robo State SFX -->
<div class="bg-rose-50/70 p-3 rounded-xl border border-rose-200 space-y-2.5">
<span class="text-[10px] font-black uppercase tracking-wider text-rose-900 block">Modular Robo State Vocalizations (Underwater SFX)</span>
<p class="text-[10px] text-gray-600 font-normal">Low, muffled underwater acoustic telemetry: 3-pulse player detection alarm, harmonic dash windup howl, hydraulic press damage cry, and hydraulic vent death croak.</p>
<div class="pt-1 border-t border-rose-200 space-y-2.5">
${_r("Robo Vocalization Volume", "valRoboVocalVolume", "80%", "id=\"slRoboVocalVolume\" data-config=\"roboVocalVolume\" min=\"0\" max=\"1.5\" step=\"0.05\" value=\"0.80\" class=\"w-full cursor-pointer accent-rose-600\"", "flex justify-between font-semibold text-gray-700 mb-0.5", "", "font-mono text-rose-700")}
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-rose-200/60">
${_c("Player Alarm (3x)", "id=\"cbRoboVocalAlarm\" data-config=\"roboVocalAlarmEnabled\" checked class=\"w-4 h-4 accent-rose-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Dash Windup Howl", "id=\"cbRoboVocalHowl\" data-config=\"roboVocalHowlEnabled\" checked class=\"w-4 h-4 accent-rose-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Hydraulic Cry (Hurt)", "id=\"cbRoboVocalDamage\" data-config=\"roboVocalDamageEnabled\" checked class=\"w-4 h-4 accent-rose-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Death Croak (Vent)", "id=\"cbRoboVocalDeath\" data-config=\"roboVocalDeathEnabled\" checked class=\"w-4 h-4 accent-rose-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
</div>
</div>
</div>
<!-- 10. Dodgeball Ping & Flight Whoosh SFX -->
<div class="bg-orange-50/70 p-3 rounded-xl border border-orange-200 space-y-2.5">
<span class="text-[10px] font-black uppercase tracking-wider text-orange-900 block">Dodgeball Ping &amp; Flight Whoosh SFX</span>
<p class="text-[10px] text-gray-600 font-normal">Speed-scaled rubber ping impacts (distinct for balls, walls, and whales) and proximity-attenuated flight whoosh.</p>
<div class="pt-1 border-t border-orange-200">
${_r("Dodgeball SFX Volume", "valDodgeballSfxVolume", "90%", "id=\"slDodgeballSfxVolume\" data-config=\"dodgeballSfxVolume\" min=\"0\" max=\"1.5\" step=\"0.05\" value=\"0.90\" class=\"w-full cursor-pointer accent-orange-600\"", "flex justify-between font-semibold text-gray-700 mb-0.5", "", "font-mono text-orange-700")}
</div>
</div>
</div>`;
    }
    function _renderTabFxShaders() {
        return `<!-- Tab 9: FX & Shaders (pixi-viewport, pixi-filters, pixi-particles, pixi-cull, GSAP) -->
<div id="tabContentFxShaders" class="space-y-3.5 hidden">
<!-- 1. Camera & Viewport Parameters Card (pixi-viewport & GSAP) -->
<div class="bg-indigo-50/70 p-3 rounded-xl border border-indigo-200 space-y-2.5">
<div>
<label class="font-black text-indigo-950 block text-xs uppercase tracking-wider">Camera &amp; Viewport (pixi-viewport &amp; GSAP)</label>
<span class="text-[10px] text-indigo-700 font-normal">Tracking lag delay, velocity lookahead, dynamic speed zoom &amp; impact screen shake</span>
</div>
<div class="space-y-2">
<div><div class="flex justify-between mb-0.5"><span class="text-gray-700 text-[10px]">Camera Tracking Lag (Follow Speed)</span><span id="valCameraFollowSpeed" class="text-indigo-600 font-mono text-[10px] font-bold">6.5</span>
                        </div>
                        <input type="range" id="slCameraFollowSpeed" data-config="cameraFollowSpeed" min="2.0" max="18.0" step="0.1" value="6.5" class="w-full cursor-pointer accent-indigo-600">
                        <span class="text-[9px] text-gray-400 block -mt-0.5">Lower = more pronounced trailing lag; Higher = tighter snap</span>
                    </div>
                    <div class="grid grid-cols-2 gap-2 pt-1 border-t border-indigo-200/60">
                        <div>
                            <div class="flex justify-between mb-0.5">
                                <span class="text-gray-700 text-[10px]">Lookahead Lead</span>
                                <span id="valCameraLookahead" class="text-indigo-600 font-mono text-[10px]">0.00s</span></div><input type="range" id="slCameraLookahead" data-config="cameraLookahead" min="0.0" max="1.5" step="0.05" value="0.0" class="w-full cursor-pointer accent-indigo-600"></div>
${_r("Death Cam Speed", "valCameraDeadFollowSpeed", "14.4", "id=\"slCameraDeadFollowSpeed\" data-config=\"cameraDeadFollowSpeed\" min=\"4.0\" max=\"25.0\" step=\"0.5\" value=\"14.4\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-600 font-mono text-[10px]")}
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-indigo-200/60">
${_r("Dynamic Speed Zoom", "valCameraDynamicZoomAmount", "0.97x", "id=\"slCameraDynamicZoomAmount\" data-config=\"cameraDynamicZoomAmount\" min=\"0.75\" max=\"1.0\" step=\"0.01\" value=\"0.97\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-600 font-mono text-[10px]")}
${_r("Screen Shake Intensity", "valCameraShakeIntensity", "1.0x", "id=\"slCameraShakeIntensity\" data-config=\"cameraShakeIntensity\" min=\"0.0\" max=\"2.5\" step=\"0.1\" value=\"1.0\" class=\"w-full cursor-pointer accent-indigo-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-indigo-600 font-mono text-[10px]")}
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-indigo-200/60">
${_c("Enable Dynamic Zoom", "id=\"cbCameraDynamicZoom\" data-config=\"cameraDynamicZoomEnabled\" checked class=\"w-4 h-4 accent-indigo-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Enable Screen Shake", "id=\"cbCameraShakeEnabled\" data-config=\"cameraShakeEnabled\" class=\"w-4 h-4 accent-indigo-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
</div>
</div>
</div>
<!-- 2. Water Shaders & Refraction Card (pixi-filters) -->
<div class="bg-cyan-50/70 p-3 rounded-xl border border-cyan-200 space-y-2.5">
<div>
<label class="font-black text-cyan-950 block text-xs uppercase tracking-wider">Water Shaders &amp; Refraction (pixi-filters)</label>
<span class="text-[10px] text-cyan-700 font-normal">Fluid refraction shockwaves, caustic ripples &amp; underwater optical warp</span>
</div>
<div class="space-y-2">
<div class="grid grid-cols-2 gap-2">
<div>
<span class="text-gray-700 text-[10px] block mb-0.5">Water Shader Preset</span>
<select id="selWaterShaderPreset" data-config="waterShader" class="w-full bg-white border border-cyan-300 rounded-lg p-1.5 text-xs font-semibold text-gray-800 cursor-pointer">
<option value="caustics_vibrant" selected>Tropical Reef Caustics (PixiJS)</option>
</select>
</div>
${_r("Shader Intensity", "valWaterShaderStrength", "1.0x", "id=\"slWaterShaderStrength\" data-config=\"waterShaderStrength\" min=\"0.0\" max=\"2.0\" step=\"0.05\" value=\"1.0\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-cyan-700 font-mono text-[10px]")}
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-cyan-200/60">
${_r("Harmonic Warp Strength", "valWaterWarpStrength", "50%", "id=\"slWaterWarpStrength\" data-config=\"waterWarpStrength\" min=\"0.0\" max=\"1.0\" step=\"0.05\" value=\"0.5\" class=\"w-full cursor-pointer accent-cyan-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-cyan-700 font-mono text-[10px]")}
<div class="flex flex-col justify-end">
${_c("Harmonic Refraction", "id=\"cbWaterWarpEnabled\" data-config=\"waterWarpEnabled\" checked class=\"w-4 h-4 accent-cyan-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
</div>
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-cyan-200/60">
${_c("Clash Shockwave Ripples", "id=\"cbWaterShockwavesEnabled\" data-config=\"waterShockwavesEnabled\" class=\"w-4 h-4 accent-cyan-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("PixiFilters Color Grading", "id=\"cbWaterFiltersEnabled\" data-config=\"waterFiltersEnabled\" checked class=\"w-4 h-4 accent-cyan-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
</div>
</div>
</div>
<!-- 2b. Layer Depth Blur Card (Single-Pass GLSL) -->
<div class="bg-sky-50/70 p-3 rounded-xl border border-sky-200 space-y-2.5">
<div>
<label class="font-black text-sky-950 block text-xs uppercase tracking-wider">Layer Depth Blur (GLSL)</label>
<span class="text-[10px] text-sky-700 font-normal">Soft single-pass Gaussian blur for moving entities and terrain, props &amp; foliage</span>
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Entity Blur", "valEntityBlurAmount", "0%", "id=\"slEntityBlurAmount\" data-config=\"entityBlurAmount\" min=\"0.0\" max=\"0.25\" step=\"0.01\" value=\"0.0\" class=\"w-full cursor-pointer accent-sky-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-sky-700 font-mono text-[10px] font-bold")}
${_r("Terrain / Props / Foliage", "valEnvironmentBlurAmount", "0%", "id=\"slEnvironmentBlurAmount\" data-config=\"environmentBlurAmount\" min=\"0.0\" max=\"0.25\" step=\"0.01\" value=\"0.0\" class=\"w-full cursor-pointer accent-sky-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-sky-700 font-mono text-[10px] font-bold")}
</div>
</div>
<!-- 3. Bioluminescent Lighting & Bloom Card (pixi-filters GlowFilter) -->
<div class="bg-amber-50/70 p-3 rounded-xl border border-amber-200 space-y-2.5">
<div>
<label class="font-black text-amber-950 block text-xs uppercase tracking-wider">Bioluminescent Lighting &amp; Bloom (pixi-filters GlowFilter)</label>
<span class="text-[10px] text-amber-700 font-normal">Angler lures, robot optics/antennas, dynamic shadow occluders &amp; forcefield glow</span>
</div>
<div class="space-y-2">
${_r("Light Bloom Multiplier", "valPointLightBloomStrength", "0.85x", "id=\"slPointLightBloomStrength\" data-config=\"pointLightBloomStrength\" min=\"0.1\" max=\"2.0\" step=\"0.05\" value=\"0.85\" class=\"w-full cursor-pointer accent-amber-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-amber-700 font-mono text-[10px] font-bold")}
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-amber-200/60">
${_c("Multi-Tier Bloom", "id=\"cbPointLightBloomEnabled\" data-config=\"pointLightBloomEnabled\" checked class=\"w-4 h-4 accent-amber-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Forcefield Shield Glow", "id=\"cbForcefieldGlowEnabled\" data-config=\"forcefieldGlowEnabled\" class=\"w-4 h-4 accent-amber-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Angler Bulb Glow", "id=\"cbAnglerBulbGlowEnabled\" data-config=\"anglerBulbGlowEnabled\" checked class=\"w-4 h-4 accent-amber-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Robo Beacon Glow", "id=\"cbRoboBeaconGlowEnabled\" data-config=\"roboBeaconGlowEnabled\" checked class=\"w-4 h-4 accent-amber-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
</div>
</div>
</div>
<!-- 4. Combat FX & Motion Easing Card (GSAP) -->
<div class="bg-violet-50/70 p-3 rounded-xl border border-violet-200 space-y-2.5">
<div>
<label class="font-black text-violet-950 block text-xs uppercase tracking-wider">Combat FX &amp; Motion Easing (GSAP)</label>
<span class="text-[10px] text-violet-700 font-normal">Elastic tusk bounce recoil, animated crescent blade slash &amp; swooping sword slice</span>
</div>
<div class="space-y-2">
<div class="grid grid-cols-3 gap-2">
${_r("Slash Duration", "valTuskClashFXDuration", "0.75s", "id=\"slTuskClashFXDuration\" data-config=\"tuskClashFXDuration\" min=\"0.2\" max=\"2.0\" step=\"0.05\" value=\"0.75\" class=\"w-full cursor-pointer accent-violet-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-violet-700 font-mono text-[10px]")}
${_r("Slash Length", "valTuskClashFXLengthScale", "95%", "id=\"slTuskClashFXLengthScale\" data-config=\"tuskClashFXLengthScale\" min=\"0.4\" max=\"1.6\" step=\"0.05\" value=\"0.95\" class=\"w-full cursor-pointer accent-violet-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-violet-700 font-mono text-[10px]")}
${_r("Slash Thickness", "valTuskClashFXWidthScale", "85%", "id=\"slTuskClashFXWidthScale\" data-config=\"tuskClashFXWidthScale\" min=\"0.3\" max=\"1.5\" step=\"0.05\" value=\"0.85\" class=\"w-full cursor-pointer accent-violet-600\"", "flex justify-between mb-0.5", "class=\"text-gray-700 text-[10px]\"", "text-violet-700 font-mono text-[10px]")}
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-violet-200/60">
${_c("Elastic Clash Recoil", "id=\"cbElasticRecoilEnabled\" data-config=\"elasticRecoilEnabled\" checked class=\"w-4 h-4 accent-violet-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Tusk Clash Slash FX", "id=\"cbTuskClashFXEnabled\" data-config=\"tuskClashFXEnabled\" checked class=\"w-4 h-4 accent-violet-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Sword Slice Shading", "id=\"cbSliceFXShading\" data-config=\"sliceFXShadingEnabled\" checked class=\"w-4 h-4 accent-violet-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Dash Motion Blur", "id=\"cbDashBlurEffect\" data-config=\"dashBlurEffectEnabled\" checked class=\"w-4 h-4 accent-violet-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Harpoon Scrape FX", "id=\"cbHarpoonScrapeFX\" data-config=\"harpoonScrapeFXEnabled\" checked class=\"w-4 h-4 accent-violet-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Harpoon Impact FX", "id=\"cbHarpoonImpactFX\" data-config=\"harpoonImpactFXEnabled\" checked class=\"w-4 h-4 accent-violet-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Harpoon Motion Blur", "id=\"cbHarpoonMotionBlur\" data-config=\"harpoonMotionBlurEnabled\" checked class=\"w-4 h-4 accent-violet-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Harpoon Shadow", "id=\"cbHarpoonShadow\" data-config=\"harpoonShadowEnabled\" checked class=\"w-4 h-4 accent-violet-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Harpoon Reticle", "id=\"cbHarpoonReticle\" data-config=\"harpoonReticleEnabled\" checked class=\"w-4 h-4 accent-violet-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
</div>
</div>
</div>
<!-- 5. GPU Particles Card (PixiParticles) -->
<div class="bg-emerald-50/70 p-3 rounded-xl border border-emerald-200 space-y-2.5">
<div>
<label class="font-black text-emerald-950 block text-xs uppercase tracking-wider">GPU Particle Emitters (PixiParticles)</label>
<span class="text-[10px] text-emerald-700 font-normal">Hardware GPU batched blood splatters, cavitation bubble wakes &amp; benthic silt plumes</span>
</div>
<div class="space-y-2">
<div class="grid grid-cols-2 gap-2">
${_c("PixiParticles System", "id=\"cbGpuParticlesEnabled\" data-config=\"gpuParticlesEnabled\" checked class=\"w-4 h-4 accent-emerald-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("2D Spatial Culling (pixi-cull)", "id=\"cbCullingEnabled\" data-config=\"cullingEnabled\" checked class=\"w-4 h-4 accent-emerald-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
</div>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-emerald-200/60">
${_c("Blood Splatters", "id=\"cbBloodEnabled\" data-config=\"bloodyEffectEnabled\" checked class=\"w-4 h-4 accent-emerald-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Cavitation Bubbles", "id=\"cbBubblesEnabled\" data-config=\"bubblesEnabled\" checked class=\"w-4 h-4 accent-emerald-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Benthic Silt Plumes", "id=\"cbSiltDisturbanceEnabled\" data-config=\"siltDisturbanceEnabled\" checked class=\"w-4 h-4 accent-emerald-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
${_c("Electric Spark Arcs", "id=\"cbElectricSparksEnabled\" data-config=\"electricEffectEnabled\" checked class=\"w-4 h-4 accent-emerald-600 rounded cursor-pointer\"", "", "class=\"font-bold text-gray-800 text-[11px]\"")}
</div>
</div>
</div>
</div>`;
    }
    function _renderTabPerformance() {
        return `<!-- Tab 10: Performance & Frame Rate Cap -->
<div id="tabContentPerformance" class="space-y-3.5 hidden">
<div class="stone-card p-3 space-y-2.5">
<div>
<label class="font-black block text-xs uppercase tracking-wider">Frame Rate Cap</label>
<span class="text-[10px] stone-muted font-normal">Cap maximum simulation &amp; render rate (cannot exceed monitor refresh rate). Physics &amp; feel stay identical across all frame rates.</span>
</div>
<div>
<select id="selFpsCap" data-config="fpsCap" class="w-full p-2 text-xs cursor-pointer">
<option value="0">Uncapped (Display Refresh)</option>
<option value="30">30 FPS</option>
<option value="60">60 FPS</option>
<option value="90">90 FPS</option>
<option value="120" selected>120 FPS (Default)</option>
<option value="144">144 FPS</option>
<option value="165">165 FPS</option>
<option value="240">240 FPS</option>
</select>
</div>
<div class="grid grid-cols-3 gap-2 pt-2 border-t border-slate-400/35 text-[11px]">
<div class="stone-subcard p-2 text-center">
<span class="block text-[9px] uppercase tracking-wider stone-muted">Live FPS</span>
<span id="perfLiveFps" class="font-mono font-black text-sm">--</span>
</div>
<div class="stone-subcard p-2 text-center">
<span class="block text-[9px] uppercase tracking-wider stone-muted">Frame Step</span>
<span id="perfLiveFrameMs" class="font-mono font-black text-sm">--</span>
</div>
<div class="stone-subcard p-2 text-center">
<span class="block text-[9px] uppercase tracking-wider stone-muted">Cap Budget</span>
<span id="perfTargetBudgetMs" class="font-mono font-black text-sm">8.33 ms</span>
</div>
</div>
<div class="pt-2 border-t border-slate-400/35 space-y-1 text-[11px]">
<div class="flex items-center justify-between gap-2">
<span class="text-[10px] uppercase tracking-wider font-bold stone-muted">3D Acceleration</span>
<span id="perfGpuStatus" class="font-mono font-black text-xs">Checking...</span>
</div>
<div id="perfGpuRenderer" class="text-[10px] font-mono stone-muted truncate">GPU Context: Pending...</div>
<p id="perfGpuHint" class="hidden text-[10px] text-amber-700 font-semibold leading-snug">Enable "Use graphics acceleration when available" in browser system settings and restart your browser.</p>
</div>
</div>
<div class="stone-card p-3 space-y-1.5">
<span class="font-black block text-[11px] uppercase tracking-wider">Framerate Parity Architecture</span>
<p class="text-[10.5px] stone-muted leading-snug">Velocity drag, particle decay, emitter rates, and spine kinematics are time-normalized against <code>dt</code>, with automatic physics substepping below 60 Hz so 30 FPS feels identical to 120+ FPS.</p>
<p class="text-[10.5px] stone-muted leading-snug">Render backbuffer stays locked at 1.0x resolution with single-pass loop pacing (Pixi ticker disabled) for consistent low-latency frames.</p>
</div>
</div>`;
    }
    function _renderTabMovement() {
        return `<!-- Tab 11: Movement (Advanced Controls, Mouse Cursor, WASD Smoothing & Controller) -->
<div id="tabContentMovement" class="space-y-3.5 hidden">
<div class="bg-emerald-50/70 p-2.5 rounded-xl border border-emerald-200 space-y-2">
<div class="flex items-center justify-between gap-2">
<label for="selControlMode" class="text-[11px] font-black uppercase tracking-wider text-emerald-950">Player Controls</label>
<select id="selControlMode" data-config="controlMode" class="text-xs font-bold bg-white border border-emerald-300 rounded-lg px-2 py-1 text-emerald-900 cursor-pointer">
<option value="advanced" selected>Advanced (Twin-Stick)</option>
</select>
</div>
<p class="text-[10px] text-emerald-900/80 leading-snug">Advanced Twin-Stick is the active control scheme for players and AI bots: on-demand Left Stick / WASD travel, Right Stick / mouse aim, strafing, reverse dash, and hold-to-charge Dodgeball.</p>
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-emerald-200/70">
${_r("Strafe Swim", "valAdvSwimStrafe", "0.72x", "id=\"slAdvSwimStrafe\" min=\"0.3\" max=\"1.0\" step=\"0.02\" value=\"0.72\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
${_r("Reverse Swim", "valAdvSwimBacktrack", "0.48x", "id=\"slAdvSwimBacktrack\" min=\"0.2\" max=\"0.9\" step=\"0.02\" value=\"0.48\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Strafe Dash", "valAdvDashStrafe", "0.68x", "id=\"slAdvDashStrafe\" min=\"0.3\" max=\"1.0\" step=\"0.02\" value=\"0.68\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
${_r("Reverse Dash", "valAdvDashBacktrack", "1.00x", "id=\"slAdvDashBacktrack\" min=\"0.2\" max=\"1.0\" step=\"0.02\" value=\"1.00\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
</div>
</div>
<div class="stone-card p-3 space-y-2.5">
<span class="font-black block text-[11px] uppercase tracking-wider">Advanced Mouse Aim &amp; Cursor</span>
${_c("Custom In-Game Mouse Cursor", "id=\"cbCustomMouseCursor\" data-config=\"customMouseCursorEnabled\" checked class=\"w-4 h-4 accent-emerald-600 rounded cursor-pointer\"", "flex items-center justify-between text-xs cursor-pointer", "class=\"font-bold text-gray-800\"")}
<div class="grid grid-cols-2 gap-2 pt-1 border-t border-slate-400/35">
${_r("Ignore Mouse After", "valMouseAimIdleTimeout", "0.355s", "id=\"slMouseAimIdleTimeout\" min=\"0.05\" max=\"2.00\" step=\"0.005\" value=\"0.355\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
${_r("Ignore (Dodgeball)", "valMouseAimIdleTimeoutDb", "2.00s", "id=\"slMouseAimIdleTimeoutDb\" min=\"0.10\" max=\"5.00\" step=\"0.05\" value=\"2.00\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Cursor Idle Delay", "valMouseIdleDelay", "0.50s", "id=\"slMouseIdleDelay\" min=\"0.00\" max=\"3.00\" step=\"0.05\" value=\"0.50\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
${_r("Cursor Fade Out", "valMouseFadeOut", "0.50s", "id=\"slMouseFadeOut\" min=\"0.05\" max=\"2.00\" step=\"0.05\" value=\"0.50\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
</div>
<div class="grid grid-cols-2 gap-2">
${_r("Cursor Fade In", "valMouseFadeIn", "0.10s", "id=\"slMouseFadeIn\" min=\"0.02\" max=\"1.00\" step=\"0.02\" value=\"0.10\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
${_r("Click Darken Tint", "valMouseClickDarken", "0.80x", "id=\"slMouseClickDarken\" min=\"0.50\" max=\"1.00\" step=\"0.02\" value=\"0.80\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
</div>
<p class="text-[10px] stone-muted leading-snug">After the ignore timeout with no mouse movement, the whale steers strictly with WASD (matching controller Left Stick only). Custom mouse fades out automatically when a dodgeball or harpoon reticle is shown.</p>
</div>
<div class="stone-card p-3 space-y-2.5">
<span class="font-black block text-[11px] uppercase tracking-wider">Keyboard &amp; Controller</span>
${_r("WASD Smoothing Rate", "valWasdSmoothRate", "16.0/s", "id=\"slWasdSmoothRate\" min=\"4.0\" max=\"40.0\" step=\"0.5\" value=\"16.0\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
<div class="grid grid-cols-2 gap-2">
${_r("Left Stick Deadzone", "valGamepadMoveDz", "0.16", "id=\"slGamepadMoveDz\" min=\"0.00\" max=\"0.50\" step=\"0.01\" value=\"0.16\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
${_r("Right Stick Deadzone", "valGamepadAimDz", "0.18", "id=\"slGamepadAimDz\" min=\"0.00\" max=\"0.50\" step=\"0.01\" value=\"0.18\" class=\"w-full cursor-pointer accent-emerald-600\"", "flex justify-between mb-0.5", "", "text-emerald-700 font-mono")}
</div>
<div class="pt-1.5 border-t border-slate-400/35 space-y-1.5">
${_c("Terraria-Style Melee Controller Cursor", "id=\"cbControllerCursor\" data-config=\"controllerCursorEnabled\" checked class=\"w-4 h-4 accent-emerald-600 rounded cursor-pointer\"", "flex items-center justify-between text-xs cursor-pointer", "class=\"font-bold text-gray-800\"")}
${_c("Left Stick Direction Arrow", "id=\"cbLeftStickArrow\" data-config=\"leftStickArrowEnabled\" checked class=\"w-4 h-4 accent-emerald-600 rounded cursor-pointer\"", "flex items-center justify-between text-xs cursor-pointer", "class=\"font-bold text-gray-800\"")}
</div>
</div>
</div>
</div>`;
    }

    function renderSettingsTabsHtml() {
        return [_renderTabPhysics(), _renderTabRagdolls(), _renderTabParticles(), _renderTabSpawn(), _renderTabCombat(), _renderTabCosmetics(), _renderTabModes(), _renderTabSound(), _renderTabFxShaders(), _renderTabPerformance(), _renderTabMovement()].join('\n');
    }

    function mountSettingsTabsUI() {
        if (typeof document === 'undefined') return;
        const mount = document.getElementById('settingsTabsMount');
        if (mount && !mount._settingsMounted) {
            mount.innerHTML = renderSettingsTabsHtml();
            mount._settingsMounted = true;
        }
        if (mount && !mount._autoConfigBound && typeof mount.addEventListener === 'function') {
            const onSettingChange = () => {
                if (typeof root.saveAutoConfig === 'function') {
                    root.saveAutoConfig();
                }
            };
            mount.addEventListener('input', onSettingChange);
            mount.addEventListener('change', onSettingChange);
            mount._autoConfigBound = true;
        }
    }

    root.renderSettingsTabsHtml = renderSettingsTabsHtml;
    root.mountSettingsTabsUI = mountSettingsTabsUI;
    mountSettingsTabsUI();
}(typeof window !== 'undefined' ? window : globalThis));
