/**
 * tests/run_all_tests.js
 * Unified Orchestrator & Dashboard Runner for Narwhale 1.4.4 Test Suites.
 * Runs regression, modular PixiJS batching, performance, and benchmark suites in sequence.
 */

const { spawn } = require('child_process');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const cliArgs = process.argv.slice(2);

const correctnessSuites = [
  {
    name: 'Regression Suite (41 Suites / 358 Assertions)',
    file: 'tests/regression_suite.js',
    args: ['--concise', ...cliArgs]
  },
  {
    name: 'Unit Test Fixes & Enhancements Suite (41 Suites / 1419 Assertions)',
    file: 'tests/unit_test_fixes.js',
    args: ['--concise', ...cliArgs]
  },
  {
    name: 'Modular PixiJS Architecture & GPU Batching',
    file: 'tests/test_pixi_modular_batching.js',
    args: []
  }
];

const timingSuites = [
  {
    name: 'Automated Performance & 60 FPS Headroom Audits',
    file: 'tests/performance_suite.js',
    nodeArgs: ['--expose-gc'],
    args: []
  },
  {
    name: 'Canvas2D Call & Micro-Benchmark Audit',
    file: 'tests/benchmark.js',
    args: []
  }
];

const totalSuites = correctnessSuites.length + timingSuites.length;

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

(async () => {
  console.log('================================================================================');
  console.log('              NARWHALE 1.4.4 - UNIFIED TEST RUNNER & SUITE DASHBOARD            ');
  console.log('================================================================================\n');

  const totalStartTime = Date.now();

  // Phase 1: Run isolated correctness suites in parallel for lower wall-clock latency
  console.log(`>>> Running Correctness Phase (${correctnessSuites.length} suites in parallel)...\n`);
  const phase1Results = await Promise.all(
    correctnessSuites.map((suite, i) => runSuiteAsync(suite, i))
  );

  for (const res of phase1Results) {
    console.log(`>>> [${res.index + 1}/${totalSuites}]: ${res.name}`);
    if (res.stdout) process.stdout.write(res.stdout);
    if (res.stderr) process.stderr.write(res.stderr);
    console.log(`>>> Completed in ${res.durationMs}ms with status: ${res.status === 'PASSED' ? '\x1b[32mPASSED\x1b[0m' : '\x1b[31mFAILED\x1b[0m'}\n`);
  }

  // Phase 2: Run timing-sensitive performance/benchmark suites sequentially to avoid CPU contention
  const phase2Results = [];
  for (let i = 0; i < timingSuites.length; i++) {
    const suite = timingSuites[i];
    const suiteIdx = correctnessSuites.length + i;
    console.log(`>>> Running [${suiteIdx + 1}/${totalSuites}]: ${suite.name}...`);
    const res = await runSuiteAsync(suite, suiteIdx);
    if (res.stdout) process.stdout.write(res.stdout);
    if (res.stderr) process.stderr.write(res.stderr);
    console.log(`>>> Completed in ${res.durationMs}ms with status: ${res.status === 'PASSED' ? '\x1b[32mPASSED\x1b[0m' : '\x1b[31mFAILED\x1b[0m'}\n`);
    phase2Results.push(res);
  }

  const suiteResults = [...phase1Results, ...phase2Results];
  const overallSuccess = suiteResults.every(r => r.status === 'PASSED');
  const totalWallTime = ((Date.now() - totalStartTime) / 1000).toFixed(2);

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
