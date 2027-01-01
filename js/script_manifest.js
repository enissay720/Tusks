/**
 * js/script_manifest.js
 * Single source of truth for Tusks module load ordering across index.html and Node test harnesses.
 * When splitting large files into domain submodules, update MODULE_GROUPS here once so all
 * test runners stay automatically synchronized.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.NarwhaleScriptManifest = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const MODULE_GROUPS = {
        narwhal: [
            'entities/narwhal_core.js',
            'entities/narwhal_factions.js',
            'entities/narwhal_stats.js',
            'entities/narwhal_combat.js',
            'entities/narwhal_physics.js',
            'entities/narwhal_ai.js',
            'entities/narwhal_visual_state.js',
            'entities/narwhal_hud.js',
            'narwhal.js'
        ],
        dodgeball: [
            'dodgeball/dodgeball_helpers.js',
            'dodgeball/dodgeball_entity.js',
            'dodgeball/dodgeball_spawns.js',
            'dodgeball/dodgeball_mode.js',
            'dodgeball.js',
            'dodgeball/dodgeball_reticle.js'
        ],
        particles: [
            'particles/particle_pools.js',
            'particles/particle_bubbles.js',
            'particles.js',
            'particles/particle_combat_fx.js',
            'particles/particle_harpoon_fx.js',
            'particles/particle_dodgeball_fx.js'
        ],
        environment: [
            'environment/env_init.js',
            'environment/env_sim.js'
        ],
        projectiles: [
            'projectiles/harpoon_entity.js',
            'projectiles/harpoon_render.js',
            'projectiles/projectile_damage.js',
            'projectiles.js'
        ],
        sfx: [
            'sfx/sfx_core.js',
            'sfx/sfx_combat.js',
            'sfx/sfx_ambient_factions.js',
            'sfx/sfx_dodgeball.js',
            'sfx.js'
        ],
        naval: [
            'naval/mine_blast.js',
            'naval/mine_render.js',
            'navalMine.js'
        ],
        aiUtility: [
            'ai/aiUtility.js',
            'ai/ai_utility_scanners.js',
            'ai/ai_utility_actions.js',
            'ai/ai_utility_combat.js'
        ],
        aiDodgeball: [
            'ai/ai_dodgeball_defense.js',
            'ai/ai_dodgeball_offense.js',
            'ai/aiDodgeball.js'
        ],
        collisions: [
            'collisions/collision_obstacles.js',
            'collisions/collision_combat_helpers.js',
            'collisions/collision_combat_shields.js',
            'collisions/collision_combat_tusk.js',
            'collisions/collision_combat.js',
            'collisions.js'
        ],
        ragdolls: [
            'ragdolls.js',
            'ragdolls_swim_exit.js'
        ],
        grabbable: [
            'grabbable/items_core.js',
            'grabbable/item_base.js',
            'grabbable/item_mini_mine.js',
            'grabbable/weapon_archetypes.js',
            'grabbable/item_weapons.js',
            'grabbable/item_flail.js',
            'grabbable/item_shield_armor.js',
            'grabbable/item_debris.js',
            'grabbable/item_ruby_wand.js',
            'grabbable/items_render.js',
            'grabbable_items.js'
        ]
    };

    const LIB_SCRIPTS = [
        'lib/pixi.min.js',
        'lib/pixi-filters.min.js',
        'lib/pixi-particles.min.js',
        'lib/pixi-viewport.min.js',
        'lib/pixi-cull.min.js',
        'lib/gsap.min.js',
        'lib/flatbush.min.js',
        'lib/rbush.min.js',
        'lib/tone.min.js',
        'lib/rapier2d.js',
        'lib/simplex-noise.min.js'
    ];

    const PIXI_RENDER_SCRIPTS = [
        'pixi/pixi_utils.js',
        'pixi/pixi_volumetric_shader.js',
        'pixi/pixi_floor_manager.js',
        'pixi/pixi_prop_lighting_shader.js',
        'pixi/pixi_radial_extrusion.js',
        'pixi/pixi_prop_manager.js',
        'pixi/pixi_squid_renderer.js',
        'pixi/pixi_fauna_manager.js',
        'pixi/pixi_ragdoll_manager.js',
        'pixi/pixi_whale_textures.js',
        'pixi/pixi_whale_geometry.js',
        'pixi/pixi_whale_ghosts.js',
        'pixi/pixi_whale_details.js',
        'pixi/pixi_whale_mesh_renderer.js',
        'pixi/pixi_entity_manager.js',
        'pixi/pixi_particle_streamer.js',
        'pixi/pixi_combat_vfx_manager.js',
        'pixi/pixi_slash_ribbon_manager.js',
        'pixi/pixi_vfx_manager.js',
        'pixi/pixi_overlay_manager.js',
        'pixi/pixi_viewport_manager.js',
        'pixi/pixi_cull_manager.js',
        'pixi/pixi_particles_manager.js',
        'renderer_pixi.js'
    ];

    function expandScriptTokens(tokens) {
        const out = [];
        for (let i = 0; i < tokens.length; i++) {
            const t = tokens[i];
            if (typeof t === 'string' && t.charCodeAt(0) === 64) { // '@'
                const key = t.slice(1);
                const group = MODULE_GROUPS[key];
                if (!group) throw new Error(`[ScriptManifest] Unknown module group: ${t}`);
                for (let g = 0; g < group.length; g++) out.push(group[g]);
            } else {
                out.push(t);
            }
        }
        return out;
    }

    function getFullSimScripts(opts = {}) {
        const includeRapier = Boolean(opts.includeRapier);
        const includeLegacyWrappers = Boolean(opts.includeLegacyWrappers);
        const includePixiRenderer = Boolean(opts.includePixiRenderer);

        const tokens = [
            'math.js',
            'lib/simplex-noise.min.js',
            'lib/flatbush.min.js',
            'lib/rbush.min.js',
            'spatial.js',
            'event_bus.js',
            'input.js',
            'movement.js'
        ];
        tokens.push(
            'settings_ui.js',
            'config.js',
            'ui_mode_controls.js',
            '@sfx',
            '@environment',
            'obstacles.js',
            'mineralDeposit.js',
            '@naval',
            '@dodgeball',
            '@grabbable'
        );
        if (includeRapier) {
            tokens.push('lib/rapier2d.js', 'rapier_rope.js');
        }
        tokens.push(
            '@projectiles',
            '@ragdolls',
            '@particles',
            'xpOrbs.js',
            'fauna/fauna_combat.js',
            'entities/squid_core.js',
            'fauna/squid_combat.js'
        );
        tokens.push(
            '@collisions',
            '@aiUtility',
            'ai/aiSquid.js',
            '@aiDodgeball',
            '@narwhal',
            'ui.js',
            'ui_themes_wizard.js'
        );
        if (includePixiRenderer) {
            tokens.push('renderer_pixi.js');
        }
        tokens.push('spawners.js', 'ui_hud.js', 'world_update.js', 'main.js');
        return expandScriptTokens(tokens);
    }

    function getUnitFixScripts() {
        return expandScriptTokens([
            'settings_ui.js',
            'config.js',
            'ui_mode_controls.js',
            'math.js',
            'lib/simplex-noise.min.js',
            'event_bus.js',
            'input.js',
            'movement.js',
            'ui.js',
            'ui_themes_wizard.js',
            '@particles',
            'pixi/pixi_volumetric_shader.js',
            '@ragdolls',
            'xpOrbs.js',
            'fauna/fauna_combat.js',
            'entities/squid_core.js',
            'fauna/squid_combat.js',
            '@aiUtility',
            'ai/aiSquid.js',
            '@narwhal',
            '@collisions',
            'lib/rapier2d.js',
            'rapier_rope.js',
            '@projectiles',
            '@naval',
            '@dodgeball',
            '@grabbable',
            '@aiDodgeball',
            'obstacles.js',
            '@environment',
            'pixi/pixi_prop_lighting_shader.js',
            'pixi/pixi_radial_extrusion.js',
            'pixi/pixi_prop_manager.js'
        ]);
    }

    function getIndexHtmlScripts() {
        return expandScriptTokens([
            'math.js',
            ...LIB_SCRIPTS,
            'spatial.js',
            'event_bus.js',
            'input.js',
            'movement.js',
            '@sfx',
            'settings_ui.js',
            'config.js',
            'ui_mode_controls.js',
            '@environment',
            'ui.js',
            'ui_themes_wizard.js',
            'obstacles.js',
            '@particles',
            '@ragdolls',
            'xpOrbs.js',
            'fauna/fauna_combat.js',
            'entities/squid_core.js',
            'fauna/squid_combat.js',
            'mineralDeposit.js',
            '@naval',
            '@dodgeball',
            'rapier_rope.js',
            '@grabbable',
            '@projectiles',
            '@aiUtility',
            'ai/aiSquid.js',
            '@aiDodgeball',
            '@narwhal',
            '@collisions',
            ...PIXI_RENDER_SCRIPTS,
            'spawners.js',
            'ui_hud.js',
            'world_update.js',
            'main.js'
        ]);
    }

    return {
        MODULE_GROUPS,
        LIB_SCRIPTS,
        PIXI_RENDER_SCRIPTS,
        expandScriptTokens,
        getFullSimScripts,
        getUnitFixScripts,
        getIndexHtmlScripts
    };
}));
