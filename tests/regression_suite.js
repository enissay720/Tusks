/**
 * tests/regression_suite.js
 * Thin aggregator invoking all domain regression test modules in tests/regression/*.test.js
 * Supports --concise, --quiet (-q), -g <pattern>, -s <id>, and --bail.
 */
const { runRegressionModules } = require('./helpers/vm_harness');

runRegressionModules([
    require('./regression/suites_01_11_physics_ai.test.js'),
    require('./regression/suites_12_16_ui_config.test.js'),
    require('./regression/suites_17_20_sfx.test.js'),
    require('./regression/suites_21_26_factions_decals.test.js'),
    require('./regression/suites_27_31_combat_camera.test.js'),
    require('./regression/suites_32_35_pixi_xp_perf.test.js'),
    require('./regression/suites_36_41_robo_mines_perf.test.js')
], {
    title: 'NARWHALE 1.4.4: AUTOMATED REGRESSION TEST SUITE'
});
