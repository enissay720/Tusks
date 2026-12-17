// Benchmark Suite 5: Pure PixiJS WebGL Simulation & Zero-Canvas-2D Audit
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const rootDir = path.resolve(__dirname, '..');
const jsDir = path.join(rootDir, 'js');
const manifest = require('../js/script_manifest.js');

let canvas2dContextRequests = 0;

const dummyElem = {
  getContext: (type) => {
    if (type === '2d') canvas2dContextRequests++;
    return null;
  },
  addEventListener: () => {},
  removeEventListener: () => {},
  appendChild: () => {},
  removeChild: () => {},
  querySelectorAll: () => [],
  classList: { add: () => {}, remove: () => {}, contains: () => false, toggle: () => {}, replace: () => {} },
  style: {},
  dataset: {},
  value: '0.68',
  innerText: '',
  innerHTML: '',
  textContent: '',
  width: 1920,
  height: 1080
};

const sandbox = {
  window: {
    addEventListener: () => {},
    removeEventListener: () => {},
    innerWidth: 1920,
    innerHeight: 1080,
    devicePixelRatio: 1,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  },
  document: {
    getElementById: () => dummyElem,
    addEventListener: () => {},
    createElement: () => dummyElem,
    body: dummyElem
  },
  Math,
  performance: { now: () => Date.now() },
  console,
  setTimeout: () => {},
  setInterval: () => {},
  requestAnimationFrame: () => {},
  addEventListener: () => {},
  removeEventListener: () => {}
};
sandbox.window.document = sandbox.document;
sandbox.window.eval = (code) => vm.runInContext(code, sandbox);

vm.createContext(sandbox);

const scripts = manifest.getFullSimScripts({
  includeRapier: false,
  includeLegacyWrappers: false,
  includePixiRenderer: false
});

for (const s of scripts) {
  vm.runInContext(fs.readFileSync(path.join(jsDir, s), 'utf8'), sandbox);
}

// Initialize game state
vm.runInContext(`
  initGame();
  rebuildObstacleSpatialIndex();
  camera = { x: ARENA_SIZE / 2, y: ARENA_SIZE / 2, zoom: 1 };
  width = 1920;
  height = 1080;
`, sandbox);

// Warmup
for (let i = 0; i < 5; i++) {
  vm.runInContext('gameLoop(Date.now());', sandbox);
}

canvas2dContextRequests = 0;
const numFrames = 60;
const start = Date.now();
for (let i = 0; i < numFrames; i++) {
  vm.runInContext('gameLoop(Date.now());', sandbox);
}
const elapsed = Date.now() - start;

if (canvas2dContextRequests !== 0) {
  throw new Error(`Expected 0 Canvas 2D getContext('2d') calls, got ${canvas2dContextRequests}`);
}

console.log(`${numFrames} simulation frames completed in ${elapsed}ms (Average: ${(elapsed / numFrames).toFixed(2)}ms per frame)`);
console.log(`Zero Canvas 2D calls verified (getContext('2d') requests: ${canvas2dContextRequests})`);

