/**
 * tests/harness/mock_environment.js
 * Centralized Headless DOM & PixiJS WebGL Mock Environment.
 * Shared across regression, modular Pixi, performance, and benchmark suites.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

class MockElement {
  constructor(id = '', tag = 'div') {
    this.id = id;
    this.tagName = tag.toUpperCase();
    this.style = {};
    this.dataset = {};
    this._classSet = new Set();
    this.classList = {
      add: (...cls) => cls.forEach(c => this._classSet.add(c)),
      remove: (...cls) => cls.forEach(c => this._classSet.delete(c)),
      contains: (c) => this._classSet.has(c),
      toggle: (c) => this._classSet.has(c) ? (this._classSet.delete(c), false) : (this._classSet.add(c), true),
      replace: (o, n) => { this._classSet.delete(o); this._classSet.add(n); }
    };
    this.value = '1.0';
    this.checked = true;
    this.innerText = '';
    this.innerHTML = '';
    this.width = 1920;
    this.height = 1080;
  }

  getContext(type) {
    return null;
  }
  addEventListener() {}
  removeEventListener() {}
  dispatchEvent() { return true; }
  appendChild() {}
  removeChild() {}
  querySelectorAll() { return []; }
}

function createHeadlessSandbox(options = {}) {
  const elements = new Map();

  function getElement(id) {
    if (!id) return new MockElement('', 'div');
    if (!elements.has(id)) {
      elements.set(id, new MockElement(id, 'div'));
    }
    return elements.get(id);
  }

  class MockEvent {
    constructor(type, opts) {
      this.type = type;
      this.bubbles = opts && opts.bubbles;
    }
  }

  const sandbox = {
    window: {
      innerWidth: 1920,
      innerHeight: 1080,
      devicePixelRatio: 1,
      addEventListener: () => {},
      removeEventListener: () => {},
      localStorage: {
        _data: {},
        getItem(k) { return this._data[k] !== undefined ? this._data[k] : null; },
        setItem(k, v) { this._data[k] = String(v); },
        removeItem(k) { delete this._data[k]; },
        clear() { this._data = {}; }
      }
    },
    document: {
      getElementById: (id) => getElement(id),
      createElement: (tag) => new MockElement('', tag),
      addEventListener: () => {},
      body: getElement('body')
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
    setInterval: () => {},
    requestAnimationFrame: () => {}
  };

  sandbox.window.document = sandbox.document;
  sandbox.window.Event = MockEvent;
  sandbox.window.eval = (code) => vm.runInContext(code, sandbox);

  vm.createContext(sandbox);
  return { sandbox, getElement };
}

module.exports = {
  MockElement,
  createHeadlessSandbox
};
