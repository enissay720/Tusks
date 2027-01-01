/**
 * tests/run_all_tests.js
 * Minimal test runner for Tusks smoke checks.
 * Runs modular PixiJS/manifest validation and the zero-Canvas-2D simulation sanity check.
 */

const { spawn } = require('child_process');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');

const correctnessSuites = [
  {
    name: 'Modular PixiJS Architecture & Manifest Check',
    file: 'tests/test_pixi_modular_batching.js',
    args: []
  },
  {
    name: 'Zero-Canvas2D WebGL Simulation Sanity Check',
    file: 'tests/benchmark.js',
    args: []
  },
  {
    name: 'Whale Utility AI Integration Suite (20 Scenarios)',
    file: 'tests/test_ai_utility.js',
    args: []
  }
];

const totalSuites = correctnessSuites.length;

function runSuiteAsync(suite, index) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const spawnArgs = [...(suite.nodeArgs || []), path.join(rootDir, suite.file), ...suite.args];
    const child = spawn(process.execPath, spawnArgs, {
      cwd: rootDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env
    });

    const stdoutChunks = [];
    const stderrChunks = [];
    child.stdout.on('data', (d) => stdoutChunks.push(d));
    child.stderr.on('data', (d) => stderrChunks.push(d));

    child.on('close', (code) => {
      const durationMs = Date.now() - t0;
      const passed = (code === 0);
      resolve({
        index,
        name: suite.name,
        durationMs,
        status: passed ? 'PASSED' : 'FAILED',
        code,
        stdout: Buffer.concat(stdoutChunks).toString('utf8'),
        stderr: Buffer.concat(stderrChunks).toString('utf8')
      });
    });
  });
}

const quiet = process.argv.includes('--quiet') || process.argv.includes('-q') || process.env.QUIET === '1';

(async () => {
  if (!quiet) {
    console.log('================================================================================');
    console.log('                 TUSKS - UNIFIED TEST RUNNER & SUITE DASHBOARD                ');
    console.log('================================================================================\n');
  }

  const totalStartTime = Date.now();

  // Phase 1: Run isolated correctness suites in parallel for lower wall-clock latency
  if (!quiet) {
    console.log(`>>> Running Correctness Phase (${correctnessSuites.length} suites in parallel)...\n`);
  }
  const phase1Results = await Promise.all(
    correctnessSuites.map((suite, i) => runSuiteAsync(suite, i))
  );

  for (const res of phase1Results) {
    if (!quiet || res.status !== 'PASSED') {
      console.log(`>>> [${res.index + 1}/${totalSuites}]: ${res.name}`);
      if (res.stdout) process.stdout.write(res.stdout);
      if (res.stderr) process.stderr.write(res.stderr);
      console.log(`>>> Completed in ${res.durationMs}ms with status: ${res.status === 'PASSED' ? '\x1b[32mPASSED\x1b[0m' : '\x1b[31mFAILED\x1b[0m'}\n`);
    }
  }

  const suiteResults = phase1Results;
  const overallSuccess = suiteResults.every(r => r.status === 'PASSED');
  const totalWallTime = ((Date.now() - totalStartTime) / 1000).toFixed(2);

  if (quiet && overallSuccess) {
    console.log(`PASS: ${suiteResults.length}/${suiteResults.length} suites passed in ${totalWallTime}s`);
    process.exit(0);
  }

  console.log('================================================================================');
  console.log('                           CONSOLIDATED TEST DASHBOARD                          ');
  console.log('================================================================================');
  console.log(
    'Suite Name'.padEnd(54) +
    'Duration'.padEnd(14) +
    'Status'
  );
  console.log('-'.repeat(80));

  for (let i = 0; i < suiteResults.length; i++) {
    const res = suiteResults[i];
    const idxPrefix = `${i + 1}. `;
    const nameStr = (idxPrefix + res.name).padEnd(54);
    const durStr = `${res.durationMs}ms`.padEnd(14);
    const statusStr = res.status === 'PASSED'
      ? '\x1b[32mPASSED\x1b[0m'
      : `\x1b[31mFAILED (code ${res.code})\x1b[0m`;
    console.log(`${nameStr}${durStr}${statusStr}`);
  }

  console.log('-'.repeat(80));
  const summaryText = overallSuccess
    ? `\x1b[32mALL SUITES PASSED (${suiteResults.length}/${suiteResults.length})\x1b[0m`
    : `\x1b[31mFAILURES ENCOUNTERED (${suiteResults.filter(r => r.status === 'PASSED').length}/${suiteResults.length} Passed)\x1b[0m`;
  console.log(`Total Elapsed Time: ${totalWallTime}s | Final Status: ${summaryText}`);
  console.log('================================================================================\n');

  process.exit(overallSuccess ? 0 : 1);
})();
