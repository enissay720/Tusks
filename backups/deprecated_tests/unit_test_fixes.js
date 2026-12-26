/**
 * tests/unit_test_fixes.js
 * Thin aggregator invoking all domain unit test modules in tests/unit/*.test.js
 * Supports --concise, --quiet (-q), -g <pattern>, -s <id>, and --bail.
 */
const { runUnitFixesModules } = require('./helpers/vm_harness');

runUnitFixesModules([
    require('./unit/whales_and_fauna.test.js'),
    require('./unit/harpoon_core.test.js'),
    require('./unit/harpoon_fx_and_physics.test.js'),
    require('./unit/pixi_shaders_and_geometry.test.js'),
    require('./unit/skins_and_decals.test.js'),
    require('./unit/dodgeball_core.test.js'),
    require('./unit/dodgeball_ai_positioning.test.js'),
    require('./unit/dodgeball_gameplay.test.js'),
    require('./unit/dodgeball_reticle_and_catch.test.js'),
    require('./unit/dodgeball_fx_and_corpses.test.js'),
    require('./unit/simplex_noise_integration.test.js'),
    require('./unit/advanced_movement_system.test.js'),
    require('./unit/squid_creature.test.js'),
    require('./unit/tusk_combat_fx_and_physics.test.js'),
    require('./unit/daze_continuum.test.js'),
    require('./unit/advanced_ai_rework.test.js'),
    require('./unit/segment_flipper_health_regrowth.test.js'),
    require('./unit/universal_stamina_dash.test.js')
]);
