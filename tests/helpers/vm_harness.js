/**
 * tests/helpers/vm_harness.js
 * Shared headless DOM/Canvas2D mocks, VM sandbox loader, and CLI suite runner
 * for both unit_test_fixes and regression_suite domain files.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const rootDir = path.resolve(__dirname, '..', '..');
const jsDir = path.join(rootDir, 'js');
const manifest = require('../../js/script_manifest.js');

const _compiledScriptCache = new Map();
function runCachedScript(relPath, sandbox) {
    let cached = _compiledScriptCache.get(relPath);
    if (!cached) {
        const fullPath = path.join(jsDir, relPath);
        if (!fs.existsSync(fullPath)) throw new Error(`Required module file not found: ${fullPath}`);
        const source = fs.readFileSync(fullPath, 'utf8');
        cached = new vm.Script(source, { filename: 'js/' + relPath });
        _compiledScriptCache.set(relPath, cached);
    }
    if (relPath === 'rapier_rope.js' && sandbox.console && typeof sandbox.console.warn === 'function') {
        const prevWarn = sandbox.console.warn;
        sandbox.console.warn = (...args) => {
            if (typeof args[0] === 'string' && args[0].includes('[RapierRopePhysics] RAPIER library not loaded')) return;
            prevWarn.apply(sandbox.console, args);
        };
        try {
            return cached.runInContext(sandbox);
        } finally {
            sandbox.console.warn = prevWarn;
        }
    }
    return cached.runInContext(sandbox);
}

class MockElement {
    constructor(id = '') {
        this.id = id;
        this.style = {};
        this.dataset = {};
        this._classSet = new Set();
        this.classList = {
            add: (...cls) => cls.forEach(c => this._classSet.add(c)),
            remove: (...cls) => cls.forEach(c => this._classSet.delete(c)),
            contains: (c) => this._classSet.has(c),
            toggle: (c, force) => {
                if (force !== undefined) {
                    if (force) this._classSet.add(c); else this._classSet.delete(c);
                    return force;
                }
                if (this._classSet.has(c)) { this._classSet.delete(c); return false; }
                this._classSet.add(c);
                return true;
            },
            replace: (o, n) => { this._classSet.delete(o); this._classSet.add(n); }
        };
        this._innerText = '';
        this.value = '1.0';
        this.checked = true;
        this.disabled = false;
        this._parent = null;
        this.width = 1920;
        this.height = 1080;
    }
    get parentElement() {
        if (!this._parent) this._parent = new MockElement((this.id || 'elem') + '-parent');
        return this._parent;
    }
    set parentElement(val) { this._parent = val; }
    get className() { return Array.from(this._classSet).join(' '); }
    set className(val) {
        this._classSet.clear();
        if (typeof val === 'string') val.split(/\s+/).filter(Boolean).forEach(c => this._classSet.add(c));
    }
    get innerText() { return this._innerText; }
    set innerText(val) { this._innerText = String(val); }
    get textContent() { return this._innerText; }
    set textContent(val) { this._innerText = String(val); }
    get innerHTML() { return this._innerHTML || ''; }
    set innerHTML(val) { this._innerHTML = String(val); }
    getContext() { return null; }
    addEventListener() {}
    removeEventListener() {}
    dispatchEvent() { return true; }
    appendChild() {}
    removeChild() {}
    querySelectorAll() { return []; }
    closest() { return this.parentElement; }
}

class MockEvent {
    constructor(type, opts) {
        this.type = type;
        this.bubbles = opts && opts.bubbles;
    }
}

function parseCliFlags(argv = process.argv.slice(2)) {
    const isQuiet = argv.includes('--quiet') || argv.includes('-q');
    const isConcise = !isQuiet && argv.includes('--concise');
    const isBail = argv.includes('--bail');
    let targetSuites = null;
    let targetGrep = null;
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--suite' || arg === '-s' || arg === '--test' || arg === '-t') {
            const val = argv[++i];
            if (val) targetSuites = new Set(val.split(',').map(s => s.trim().toLowerCase()));
        } else if (arg.startsWith('--suite=') || arg.startsWith('--test=')) {
            const val = arg.split('=')[1];
            if (val) targetSuites = new Set(val.split(',').map(s => s.trim().toLowerCase()));
        } else if (arg === '--grep' || arg === '-g') {
            const val = argv[++i];
            if (val) targetGrep = new RegExp(val, 'i');
        } else if (arg.startsWith('--grep=')) {
            targetGrep = new RegExp(arg.slice(7), 'i');
        } else if (!arg.startsWith('-') && !targetGrep && !targetSuites) {
            targetGrep = new RegExp(arg, 'i');
        }
    }
    return { isConcise, isQuiet, isBail, targetSuites, targetGrep };
}

function createUnitFixSandbox(opts = {}) {
    const elemRegistry = new Map();
    function getElem(id) {
        if (!id) return new MockElement();
        if (!elemRegistry.has(id)) elemRegistry.set(id, new MockElement(id));
        return elemRegistry.get(id);
    }
    const sandbox = {
        console,
        window: { addEventListener: () => {}, removeEventListener: () => {} },
        global: {},
        self: {},
        document: {
            getElementById: (id) => getElem(id),
            querySelector: (sel) => getElem(sel ? sel.replace(/^[#.]/, '') : ''),
            querySelectorAll: () => [],
            createElement: () => new MockElement(),
            body: new MockElement('body'),
            addEventListener: () => {}
        },
        Math,
        Date,
        WebAssembly: typeof WebAssembly !== 'undefined' ? WebAssembly : undefined,
        TextEncoder: typeof TextEncoder !== 'undefined' ? TextEncoder : undefined,
        TextDecoder: typeof TextDecoder !== 'undefined' ? TextDecoder : undefined,
        performance: { now: () => 1000 },
        setTimeout: () => {},
        clearTimeout: () => {},
        dodgeballCameraPanTimer: 0.0,
        dodgeballPromptFlashTimer: 0.0,
        isDodgeballControlPromptVisible: false,
        dodgeballRoundOverElapsed: 0.0,
        isDodgeballNewRoundReady: false,
        dodgeballEliminatedTeam1: [],
        dodgeballEliminatedTeam2: [],
        DODGEBALL_COUNTDOWN_RATE: 1.25,
        DODGEBALL_RETICLE_MAX_RANGE: Infinity,
        DODGEBALL_PROMPT_FLASH_INTERVAL: 0.7,
        advReinforceLifespan: 100.0,
        ragdollLifetimeSetting: 10.0,
        ragdollSpinSetting: 1.0,
        bloodDurationSetting: 3.0,
        bloodAmountSetting: 10,
        electricLifetimeSetting: 1.0,
        deathBubbleDuration: 3.0,
        deathBubbleFrequency: 1.5,
        deathBubblesEnabled: true,
        bloodyEffectEnabled: true,
        electricEffectEnabled: true,
        finsEnabled: true,
        finSegmentIndex: 2,
        finSizeMultiplier: 1.0,
        globalFriction: 0.05,
        globalBaseSpeed: 1.0,
        advCruiseSpeed: 300,
        advSwimThrust: 450,
        advDashThrust: 900,
        roboBaseFuelCapacity: 70,
        roboBoostDrainRate: 35,
        roboBoostRechargeRate: 19.6,
        cheatInfiniteDashes: false,
        ragdollKeepCosmeticsEnabled: false,
        ragdollPieces: [],
        bloodDroplets: [],
        bubbleParticles: [],
        xpOrbs: [],
        envFish: [],
        envCrabs: [],
        envSquids: [],
        squidRespawnQueue: [],
        obstacles: [],
        entities: [],
        mouse: { x: 0, y: 0 },
        camera: { x: 0, y: 0, zoom: 1 }
    };
    sandbox.global = sandbox;
    sandbox.self = sandbox;
    sandbox.window = sandbox;
    sandbox.addEventListener = () => {};
    sandbox.removeEventListener = () => {};
    sandbox.fs = fs;
    sandbox.path = path;
    sandbox.rootDir = rootDir;
    sandbox.__dirname = path.join(rootDir, 'tests');

    vm.createContext(sandbox);
    const includeRapier = opts.includeRapier === true;
    const includePixiScripts = opts.includePixiScripts !== false;
    const unitScriptList = manifest.getUnitFixScripts().filter(rel => includeRapier || rel !== 'lib/rapier2d.js');
    if (includePixiScripts) {
        const loadedUnitSet = new Set(unitScriptList);
        for (const rel of manifest.PIXI_RENDER_SCRIPTS) {
            if (rel === 'renderer_pixi.js' || loadedUnitSet.has(rel)) continue;
            unitScriptList.push(rel);
            loadedUnitSet.add(rel);
        }
    }
    for (const rel of unitScriptList) {
        runCachedScript(rel, sandbox);
    }
    vm.runInContext(`
        if (typeof width === 'undefined') width = 1920;
        if (typeof height === 'undefined') height = 1080;
        if (typeof camera !== 'undefined' && camera && !camera.zoom) camera.zoom = 1;
        if (typeof mouse !== 'undefined' && mouse) {
            if (!Number.isFinite(mouse.x)) mouse.x = 960;
            if (!Number.isFinite(mouse.y)) mouse.y = 540;
        }
    `, sandbox);
    return sandbox;
}

function createRegressionSandbox(opts = {}) {
    const canvasCalls = [];
    const mockCtx = null;
    const _mockClassSet = new Set();
    const dummyElem = {
        getContext: () => null,
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => true,
        appendChild: () => {},
        removeChild: () => {},
        querySelectorAll: () => [],
        classList: {
            add: (...cls) => cls.forEach(c => _mockClassSet.add(c)),
            remove: (...cls) => cls.forEach(c => _mockClassSet.delete(c)),
            contains: (c) => _mockClassSet.has(c),
            toggle: (c) => _mockClassSet.has(c) ? _mockClassSet.delete(c) : _mockClassSet.add(c),
            replace: (o, n) => { _mockClassSet.delete(o); _mockClassSet.add(n); }
        },
        style: {},
        dataset: {},
        value: '0.68',
        width: 1920,
        height: 1080
    };
    const _mockElements = new Map();
    function getMockElement(id) {
        if (!id) return dummyElem;
        if (!_mockElements.has(id)) {
            const classSet = new Set();
            _mockElements.set(id, {
                id,
                getContext: () => null,
                addEventListener: () => {},
                removeEventListener: () => {},
                dispatchEvent: () => true,
                appendChild: () => {},
                removeChild: () => {},
                querySelectorAll: () => [],
                classList: {
                    add: (...cls) => cls.forEach(c => classSet.add(c)),
                    remove: (...cls) => cls.forEach(c => classSet.delete(c)),
                    contains: (c) => classSet.has(c),
                    toggle: (c) => classSet.has(c) ? classSet.delete(c) : classSet.add(c),
                    replace: (o, n) => { classSet.delete(o); classSet.add(n); }
                },
                style: {},
                dataset: {},
                value: undefined,
                checked: true,
                innerText: '',
                innerHTML: '',
                width: 1920,
                height: 1080
            });
        }
        return _mockElements.get(id);
    }

    const sandbox = {
        window: {
            addEventListener: () => {},
            removeEventListener: () => {},
            innerWidth: 1920,
            innerHeight: 1080,
            localStorage: {
                _data: opts.localStorageData ? Object.assign({}, opts.localStorageData) : {},
                getItem(k) { return this._data[k] !== undefined ? this._data[k] : null; },
                setItem(k, v) { this._data[k] = String(v); },
                removeItem(k) { delete this._data[k]; },
                clear() { this._data = {}; }
            }
        },
        document: {
            getElementById: (id) => getMockElement(id),
            addEventListener: () => {},
            createElement: (tag) => getMockElement(tag),
            body: dummyElem
        },
        Event: MockEvent,
        Math,
        parseInt,
        parseFloat,
        isNaN,
        isFinite,
        Date,
        Array,
        Object,
        Set,
        Map,
        performance: { now: () => Date.now() },
        console,
        setTimeout: () => {},
        clearTimeout: () => {},
        setInterval: () => {},
        requestAnimationFrame: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        WebAssembly: typeof WebAssembly !== 'undefined' ? WebAssembly : undefined,
        TextEncoder: typeof TextEncoder !== 'undefined' ? TextEncoder : undefined,
        TextDecoder: typeof TextDecoder !== 'undefined' ? TextDecoder : undefined,
        fs,
        path,
        rootDir,
        jsDir,
        mockCtx,
        canvasCalls
    };
    sandbox.localStorage = sandbox.window.localStorage;
    sandbox.global = sandbox;
    sandbox.self = sandbox;
    sandbox.window.document = sandbox.document;
    sandbox.window.Event = MockEvent;
    const rawRunInContext = vm.runInContext;
    sandbox.window.eval = (code) => rawRunInContext(code, sandbox);
    vm.createContext(sandbox);

    const scripts = manifest.getFullSimScripts({
        includeRapier: opts.includeRapier === true,
        includeLegacyWrappers: opts.includeLegacyWrappers !== false,
        includePixiRenderer: false
    });
    if (opts.includePixiScripts !== false) {
        const loadedRegSet = new Set(scripts);
        for (const rel of manifest.PIXI_RENDER_SCRIPTS) {
            if (rel === 'renderer_pixi.js' || loadedRegSet.has(rel)) continue;
            scripts.push(rel);
            loadedRegSet.add(rel);
        }
    }
    for (const s of scripts) {
        runCachedScript(s, sandbox);
    }
    if (sandbox.window && sandbox.window.ConfigRegistry) sandbox.ConfigRegistry = sandbox.window.ConfigRegistry;
    if (sandbox.ConfigRegistry && sandbox.ConfigRegistry.bindings) {
        for (const [k, meta] of sandbox.ConfigRegistry.bindings.entries()) {
            if (!(k in sandbox)) sandbox[k] = meta.defaultValue;
            if (sandbox.window && !(k in sandbox.window)) sandbox.window[k] = meta.defaultValue;
        }
    }
    return { sandbox, mockCtx, canvasCalls, dummyElem, getMockElement };
}

function runUnitFixesModules(modules, label = 'SPECIFIC FIXES & ENHANCEMENTS VERIFICATION SUITE') {
    const { isConcise, isQuiet, isBail, targetSuites, targetGrep } = parseCliFlags();
    const originalConsoleLog = console.log;
    if (!isQuiet) {
        originalConsoleLog('================================================================');
        originalConsoleLog(`RUNNING ${label}`);
        originalConsoleLog('================================================================');
    }

    const sandbox = createUnitFixSandbox();
    let passedTests = 0;
    let failedTests = 0;
    let totalSkippedSuites = 0;
    let totalExecutedSuites = 0;
    let activeSuiteName = null;
    let activeSuitePasses = 0;
    let activeSuiteFails = 0;
    let isSkippingCurrentSuite = false;
    const suiteHeaderRegex = /\[Test\s+([0-9a-zA-Z]+):\s*([^\]]+)\]/gi;

    function matchesSuiteFilter(suiteId, suiteTitle, fullHeader) {
        if (targetSuites && !targetSuites.has(suiteId) && !targetSuites.has(suiteId.replace(/[^0-9]/g, ''))) return false;
        if (targetGrep && !targetGrep.test(suiteTitle) && !targetGrep.test(suiteId) && !targetGrep.test(fullHeader)) return false;
        return true;
    }

    function countAndCheckBlockHeaders(code) {
        if (!targetSuites && !targetGrep) return { shouldRun: true, headerCount: 0 };
        suiteHeaderRegex.lastIndex = 0;
        let match;
        let headerCount = 0;
        let anyMatch = false;
        while ((match = suiteHeaderRegex.exec(code)) !== null) {
            headerCount++;
            if (matchesSuiteFilter(match[1].toLowerCase(), match[2].trim(), match[0])) anyMatch = true;
        }
        return { shouldRun: headerCount > 0 ? anyMatch : !isSkippingCurrentSuite, headerCount };
    }

    const originalRunInContext = vm.runInContext;
    function flushActiveSuiteSummary() {
        if (activeSuiteName && !isSkippingCurrentSuite && isConcise) {
            if (activeSuiteFails > 0) {
                originalConsoleLog(`  FAIL: ${activeSuiteFails} failed, ${activeSuitePasses} passed`);
            } else if (activeSuitePasses > 0) {
                originalConsoleLog(`  PASS: ${activeSuitePasses} tests passed`);
            }
        }
    }

    const testLogger = function (...args) {
        const first = args[0];
        if (typeof first === 'string' && /^\s*\[Test\s+([0-9a-zA-Z]+):\s*([^\]]+)\]/i.test(first)) {
            const match = first.match(/\[Test\s+([0-9a-zA-Z]+):\s*([^\]]+)\]/i);
            const suiteId = match ? match[1].toLowerCase() : '';
            const suiteTitle = match ? match[2].trim() : first.trim();
            flushActiveSuiteSummary();
            if (!matchesSuiteFilter(suiteId, suiteTitle, first)) {
                isSkippingCurrentSuite = true;
                totalSkippedSuites++;
                return;
            }
            isSkippingCurrentSuite = false;
            totalExecutedSuites++;
            activeSuiteName = first.trim();
            activeSuitePasses = 0;
            activeSuiteFails = 0;
            if (!isQuiet) originalConsoleLog('\n' + first.trim());
            return;
        }
        if (!isSkippingCurrentSuite && !isQuiet) originalConsoleLog.apply(console, args);
    };

    console.log = testLogger;
    const wrappedVm = Object.assign({}, vm, {
        runInContext(code, ctx, options) {
            const check = countAndCheckBlockHeaders(code);
            if (!check.shouldRun) {
                flushActiveSuiteSummary();
                activeSuiteName = null;
                totalSkippedSuites += check.headerCount;
                return undefined;
            }
            return originalRunInContext.call(vm, code, ctx, options);
        }
    });

    function testAssert(cond, msg) {
        if (isSkippingCurrentSuite) return;
        if (cond) {
            passedTests++;
            activeSuitePasses++;
            if (!isConcise && !isQuiet) originalConsoleLog(`  PASS: ${msg}`);
        } else {
            failedTests++;
            activeSuiteFails++;
            console.error(`  FAIL: ${msg}`);
            if (isBail) process.exit(1);
        }
    }

    sandbox.testAssert = testAssert;
    sandbox.console = { ...console, log: testLogger };

    const ctx = {
        vm: wrappedVm,
        sandbox,
        testAssert,
        fs,
        path,
        rootDir,
        __dirname: path.join(rootDir, 'tests')
    };
    for (const registerFn of modules) {
        registerFn(ctx);
    }

    flushActiveSuiteSummary();
    console.log = originalConsoleLog;

    const filterInfo = (totalSkippedSuites > 0) ? ` (Filtered: ${totalExecutedSuites} executed, ${totalSkippedSuites} skipped)` : '';
    if (isQuiet && failedTests === 0) {
        originalConsoleLog(`PASS: ${passedTests} Passed, 0 Failed${filterInfo}`);
    } else {
        originalConsoleLog(`\nTEST SUMMARY: ${passedTests} Passed, ${failedTests} Failed${filterInfo}`);
        originalConsoleLog('================================================================');
    }
    if (failedTests > 0) process.exit(1);
}

function runRegressionModules(modules, opts = {}) {
    const { isConcise, isQuiet, isBail, targetSuites, targetGrep } = parseCliFlags();
    const originalConsoleLog = console.log;
    if (!isQuiet) {
        originalConsoleLog('================================================================');
        originalConsoleLog(opts.title || 'TUSKS: AUTOMATED REGRESSION TEST SUITE');
        originalConsoleLog('================================================================\n');
    }

    const { sandbox, mockCtx, canvasCalls, dummyElem, getMockElement } = createRegressionSandbox(opts);
    const noopProxy = new Proxy({}, {
        get: (target, prop) => (prop === 'then' ? undefined : true)
    });

    let totalPassed = 0;
    let totalFailed = 0;
    let totalExecutedSuites = 0;
    let totalSkippedSuites = 0;
    let activeSuiteName = null;
    let activeSuiteId = null;
    let activeSuitePasses = 0;
    let activeSuiteFails = 0;
    let isSkippingCurrentSuite = false;
    const failedDetails = [];
    const suiteResults = [];
    const originalRunInContext = vm.runInContext;

    function resetTestState() {
        originalRunInContext(`
            if (typeof entities !== 'undefined' && Array.isArray(entities)) entities = [];
            if (typeof ragdollPieces !== 'undefined' && Array.isArray(ragdollPieces)) ragdollPieces.length = 0;
            if (typeof xpOrbs !== 'undefined' && Array.isArray(xpOrbs)) xpOrbs.length = 0;
            if (typeof particles !== 'undefined' && Array.isArray(particles)) particles.length = 0;
            if (typeof bloodDroplets !== 'undefined' && Array.isArray(bloodDroplets)) bloodDroplets.length = 0;
            if (typeof electricSparks !== 'undefined' && Array.isArray(electricSparks)) electricSparks.length = 0;
            if (typeof bubbleParticles !== 'undefined' && Array.isArray(bubbleParticles)) bubbleParticles.length = 0;
            if (typeof isInputDashing !== 'undefined') isInputDashing = false;
            if (typeof isInputRetracting !== 'undefined') isInputRetracting = false;
            if (typeof player !== 'undefined') player = null;
        `, sandbox);
    }

    console.log = function (...args) {
        const first = args[0];
        if (typeof first === 'string' && first.startsWith('\n[Suite')) {
            const match = first.match(/\n?\[Suite\s+(\d+|[A-Z0-9_-]+):\s*([^\]]+)\]/i);
            const suiteId = match ? match[1].toLowerCase() : '';
            const suiteTitle = match ? match[2].trim() : first.trim();
            if (activeSuiteName && !isSkippingCurrentSuite) {
                if (isConcise) {
                    if (activeSuiteFails > 0) originalConsoleLog(`  \x1b[31mFAIL: ${activeSuiteFails} failed, ${activeSuitePasses} passed\x1b[0m`);
                    else if (activeSuitePasses > 0) originalConsoleLog(`  \x1b[32mPASS: ${activeSuitePasses} tests passed\x1b[0m`);
                }
                suiteResults.push({ id: activeSuiteId, name: activeSuiteName, passed: activeSuitePasses, failed: activeSuiteFails });
            }
            let shouldRun = true;
            if (targetSuites && !targetSuites.has(suiteId)) shouldRun = false;
            if (targetGrep && !targetGrep.test(suiteTitle) && !targetGrep.test(suiteId) && !targetGrep.test(first)) shouldRun = false;
            if (!shouldRun) {
                isSkippingCurrentSuite = true;
                totalSkippedSuites++;
                return;
            }
            isSkippingCurrentSuite = false;
            totalExecutedSuites++;
            activeSuiteName = first.trim();
            activeSuiteId = suiteId;
            activeSuitePasses = 0;
            activeSuiteFails = 0;
            resetTestState();
            if (!isQuiet) originalConsoleLog(first);
            return;
        }
        if (!isSkippingCurrentSuite && !isQuiet) originalConsoleLog.apply(console, args);
    };

    const wrappedVm = Object.assign({}, vm, {
        runInContext(code, ctx, options) {
            if (isSkippingCurrentSuite) return noopProxy;
            try {
                return originalRunInContext.call(vm, code, ctx, options);
            } catch (err) {
                totalFailed++;
                activeSuiteFails++;
                const errMsg = `Suite Exception in ${activeSuiteName}: ${err.message}`;
                console.error(`  \x1b[31m${errMsg}\x1b[0m`);
                failedDetails.push({ suite: activeSuiteName, message: errMsg });
                if (isBail) throw err;
                return noopProxy;
            }
        }
    });

    function assert(condition, message) {
        if (isSkippingCurrentSuite) return;
        if (!condition) {
            totalFailed++;
            activeSuiteFails++;
            const failMsg = `FAIL: ${message}`;
            console.error(`  \x1b[31m${failMsg}\x1b[0m`);
            failedDetails.push({ suite: activeSuiteName, message });
            if (isBail) throw new Error(`Regression Assertion Failed: ${message}`);
        } else {
            totalPassed++;
            activeSuitePasses++;
            if (!isConcise && !isQuiet) originalConsoleLog(`  \x1b[32mPASS:\x1b[0m ${message}`);
        }
    }
    function assertEqual(actual, expected, message) {
        if (actual !== expected) assert(false, `${message} -> Expected: ${JSON.stringify(expected)} | Actual: ${JSON.stringify(actual)}`);
        else assert(true, message);
    }
    function assertWithin(actual, min, max, message) {
        if (!(typeof actual === 'number' && actual >= min && actual <= max)) assert(false, `${message} -> Expected within [${min}, ${max}] | Actual: ${actual}`);
        else assert(true, message);
    }
    sandbox.assert = assert;
    sandbox.assertEqual = assertEqual;
    sandbox.assertWithin = assertWithin;

    let _cachedHtml = null;
    let _cachedDefaultCfg = null;
    const ctx = {
        vm: wrappedVm,
        sandbox,
        assert,
        assertEqual,
        assertWithin,
        fs,
        path,
        rootDir,
        jsDir,
        mockCtx,
        canvasCalls,
        dummyElem,
        getMockElement,
        get indexHtml() {
            if (_cachedHtml === null) {
                const rawHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
                const renderFn = sandbox.renderSettingsTabsHtml || (sandbox.window && sandbox.window.renderSettingsTabsHtml);
                const renderedTabs = (typeof renderFn === 'function') ? renderFn() : '';
                _cachedHtml = rawHtml + '\n' + renderedTabs;
            }
            return _cachedHtml;
        },
        get parsedDefaultCfg() {
            if (_cachedDefaultCfg === null) _cachedDefaultCfg = JSON.parse(fs.readFileSync(path.join(rootDir, 'default_config.json'), 'utf8'));
            return _cachedDefaultCfg;
        }
    };
    for (const registerFn of modules) {
        registerFn(ctx);
    }

    if (activeSuiteName && !isSkippingCurrentSuite) {
        if (isConcise) {
            if (activeSuiteFails > 0) originalConsoleLog(`  \x1b[31mFAIL: ${activeSuiteFails} failed, ${activeSuitePasses} passed\x1b[0m`);
            else if (activeSuitePasses > 0) originalConsoleLog(`  \x1b[32mPASS: ${activeSuitePasses} tests passed\x1b[0m`);
        }
        suiteResults.push({ id: activeSuiteId, name: activeSuiteName, passed: activeSuitePasses, failed: activeSuiteFails });
    }
    console.log = originalConsoleLog;

    const skipText = totalSkippedSuites > 0 ? `, ${totalSkippedSuites} Skipped` : '';
    if (isQuiet && totalFailed === 0) {
        originalConsoleLog(`PASS: ${totalPassed} Assertions Passed in ${totalExecutedSuites} Suites${skipText}`);
    } else {
        originalConsoleLog('\n================================================================');
        if (totalFailed === 0) {
            originalConsoleLog(`\x1b[32mALL AUTOMATED REGRESSION TESTS PASSED!\x1b[0m (${totalPassed} Assertions Passed in ${totalExecutedSuites} Suites${skipText})`);
        } else {
            originalConsoleLog(`\x1b[31mREGRESSION TEST SUITE COMPLETED WITH FAILURES!\x1b[0m`);
            originalConsoleLog(`  - Assertions: ${totalPassed} Passed, ${totalFailed} Failed (${totalExecutedSuites} Suites Executed)`);
            originalConsoleLog('  - Failure Breakdown:');
            for (const item of failedDetails) originalConsoleLog(`    * [${item.suite}]: ${item.message}`);
        }
        originalConsoleLog('================================================================\n');
    }
    process.exit(totalFailed > 0 ? 1 : 0);
}

module.exports = {
    rootDir,
    jsDir,
    manifest,
    MockElement,
    parseCliFlags,
    createUnitFixSandbox,
    createRegressionSandbox,
    runUnitFixesModules,
    runRegressionModules
};
