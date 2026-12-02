import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EVENTS, EventBus } from '../src/state/events.js';
import { RunState } from '../src/state/runState.js';
import { TouchControls, detectTouchEnvironment } from '../src/ui/TouchControls.js';

function createClassList() {
  const set = new Set();
  return {
    add: (...names) => names.forEach((n) => set.add(n)),
    remove: (...names) => names.forEach((n) => set.delete(n)),
    toggle: (name, force) => {
      if (force === undefined) {
        if (set.has(name)) {
          set.delete(name);
          return false;
        }
        set.add(name);
        return true;
      }
      if (force) set.add(name);
      else set.delete(name);
      return Boolean(force);
    },
    contains: (name) => set.has(name),
    _set: set,
  };
}

class MockElement {
  constructor(tagName = 'div') {
    this.tagName = tagName.toUpperCase();
    this.className = '';
    this.dataset = {};
    this.hidden = false;
    this.disabled = false;
    this.style = {
      _vars: new Map(),
      setProperty: (k, v) => {
        this.style._vars.set(k, v);
      },
      getProperty: (k) => this.style._vars.get(k),
    };
    this.classList = createClassList();
    this.parentNode = null;
    this.children = [];
    this._listeners = new Map();
    this._rect = { left: 0, top: 0, width: 200, height: 260 };
    this._innerHTML = '';
    this.textContent = '';
  }

  get innerHTML() {
    return this._innerHTML;
  }

  set innerHTML(val) {
    this._innerHTML = String(val);
    this.children = [];
    if (this.dataset.testid === 'touch-controls') {
      const stickZone = new MockElement('div');
      stickZone.dataset.testid = 'touch-stick-zone';
      const stickBase = new MockElement('div');
      stickBase.dataset.touchStickBase = '';
      const stickNub = new MockElement('div');
      stickNub.dataset.touchStickNub = '';
      stickBase.appendChild(stickNub);
      stickZone.appendChild(stickBase);

      const actionsCluster = new MockElement('div');
      actionsCluster.dataset.touchActions = '';

      const pauseBtn = new MockElement('button');
      pauseBtn.dataset.touchAction = 'pause';
      pauseBtn.dataset.testid = 'touch-pause-btn';
      pauseBtn.className = 'touch-btn touch-btn--pause';

      const spinBtn = new MockElement('button');
      spinBtn.dataset.touchAction = 'spin';
      spinBtn.dataset.testid = 'touch-spin-btn';
      spinBtn.className = 'touch-btn touch-btn--spin';

      const dashBtn = new MockElement('button');
      dashBtn.dataset.touchAction = 'dash';
      dashBtn.dataset.testid = 'touch-dash-btn';
      dashBtn.className = 'touch-btn touch-btn--dash is-ready';
      const dashLabel = new MockElement('span');
      dashLabel.dataset.touchDashLabel = '';
      dashBtn.appendChild(dashLabel);

      actionsCluster.appendChild(pauseBtn);
      actionsCluster.appendChild(spinBtn);
      actionsCluster.appendChild(dashBtn);

      this.appendChild(stickZone);
      this.appendChild(actionsCluster);
    }
  }

  appendChild(child) {
    if (child.parentNode && child.parentNode !== this) {
      child.parentNode.children = child.parentNode.children.filter((c) => c !== child);
    }
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  remove() {
    if (this.parentNode) {
      this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
      this.parentNode = null;
    }
  }

  getBoundingClientRect() {
    return { ...this._rect };
  }

  addEventListener(type, fn, opts) {
    const capture = typeof opts === 'boolean' ? opts : Boolean(opts?.capture);
    const key = `${type}:${capture ? 'c' : 'b'}`;
    if (!this._listeners.has(key)) this._listeners.set(key, new Set());
    this._listeners.get(key).add(fn);
  }

  removeEventListener(type, fn, opts) {
    const capture = typeof opts === 'boolean' ? opts : Boolean(opts?.capture);
    const key = `${type}:${capture ? 'c' : 'b'}`;
    this._listeners.get(key)?.delete(fn);
  }

  dispatchEvent(event) {
    const evt = {
      target: this,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      ...event,
    };
    for (const suffix of ['b', 'c']) {
      const listeners = this._listeners.get(`${evt.type}:${suffix}`);
      if (!listeners) continue;
      for (const fn of [...listeners]) {
        fn(evt);
      }
    }
    return evt;
  }

  closest(selector) {
    let cur = this;
    while (cur) {
      if (selector === '[data-touch-action]' && cur.dataset?.touchAction !== undefined) {
        return cur;
      }
      cur = cur.parentNode;
    }
    return null;
  }

  _walkAll() {
    const out = [];
    for (const ch of this.children) {
      out.push(ch, ...ch._walkAll());
    }
    return out;
  }

  querySelector(selector) {
    const all = this._walkAll();
    if (selector === '[data-testid="touch-stick-zone"]') {
      return all.find((el) => el.dataset.testid === 'touch-stick-zone') || null;
    }
    if (selector === '[data-touch-stick-base]') {
      return all.find((el) => el.dataset.touchStickBase !== undefined) || null;
    }
    if (selector === '[data-touch-stick-nub]') {
      return all.find((el) => el.dataset.touchStickNub !== undefined) || null;
    }
    if (selector === '[data-touch-actions]') {
      return all.find((el) => el.dataset.touchActions !== undefined) || null;
    }
    if (selector === '[data-testid="touch-dash-btn"]') {
      return all.find((el) => el.dataset.testid === 'touch-dash-btn') || null;
    }
    if (selector === '[data-touch-dash-label]') {
      return all.find((el) => el.dataset.touchDashLabel !== undefined) || null;
    }
    if (selector === '[data-testid="touch-spin-btn"]') {
      return all.find((el) => el.dataset.testid === 'touch-spin-btn') || null;
    }
    if (selector === '[data-testid="touch-pause-btn"]') {
      return all.find((el) => el.dataset.testid === 'touch-pause-btn') || null;
    }
    return null;
  }

  querySelectorAll(selector) {
    const all = this._walkAll();
    if (selector === '.touch-btn.is-pressed') {
      return all.filter((el) => el.classList.contains('is-pressed'));
    }
    return [];
  }
}

function setupMockEnv({
  width = 1280,
  height = 800,
  coarse = false,
  anyCoarse = false,
  hoverNone = false,
  maxTouchPoints = 0,
  hasOntouchstart = false,
} = {}) {
  const listeners = new Map();
  const docListeners = new Map();
  const mediaMap = new Map();

  const state = {
    width,
    height,
    coarse,
    anyCoarse,
    hoverNone,
  };

  const getQueryMatches = (q) => {
    if (q === '(pointer: coarse)') return state.coarse;
    if (q === '(any-pointer: coarse)') return state.anyCoarse;
    if (q === '(hover: none)') return state.hoverNone;
    return false;
  };

  const fakeWindow = {
    innerWidth: state.width,
    innerHeight: state.height,
    matchMedia: (q) => {
      if (!mediaMap.has(q)) {
        const mqlListeners = new Set();
        mediaMap.set(q, {
          get matches() {
            return getQueryMatches(q);
          },
          addEventListener: (_type, fn) => mqlListeners.add(fn),
          removeEventListener: (_type, fn) => mqlListeners.delete(fn),
          _emitChange: () => mqlListeners.forEach((fn) => fn({ matches: getQueryMatches(q) })),
        });
      }
      return mediaMap.get(q);
    },
    addEventListener: (type, fn, opts) => {
      const cap = typeof opts === 'boolean' ? opts : Boolean(opts?.capture);
      const key = `${type}:${cap ? 'c' : 'b'}`;
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key).add(fn);
    },
    removeEventListener: (type, fn, opts) => {
      const cap = typeof opts === 'boolean' ? opts : Boolean(opts?.capture);
      const key = `${type}:${cap ? 'c' : 'b'}`;
      listeners.get(key)?.delete(fn);
    },
    _emit: (type, payload = {}) => {
      for (const cap of ['c', 'b']) {
        const set = listeners.get(`${type}:${cap}`);
        if (!set) continue;
        for (const fn of [...set]) {
          fn({ type, preventDefault: vi.fn(), stopPropagation: vi.fn(), ...payload });
        }
      }
    },
    _setSize: (w, h) => {
      state.width = w;
      state.height = h;
      fakeWindow.innerWidth = w;
      fakeWindow.innerHeight = h;
      fakeWindow._emit('resize');
    },
    _setCoarse: (nextCoarse) => {
      state.coarse = nextCoarse;
      mediaMap.get('(pointer: coarse)')?._emitChange();
    },
  };

  if (hasOntouchstart) {
    fakeWindow.ontouchstart = null;
  }

  const fakeDocument = {
    hidden: false,
    activeElement: null,
    createElement: (tag) => new MockElement(tag),
    addEventListener: (type, fn) => {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => {
      docListeners.get(type)?.delete(fn);
    },
    _emit: (type) => {
      const set = docListeners.get(type);
      if (!set) return;
      for (const fn of [...set]) fn({ type });
    },
  };

  const fakeNavigator = { maxTouchPoints };

  globalThis.window = fakeWindow;
  globalThis.document = fakeDocument;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    writable: true,
    value: fakeNavigator,
  });

  return { fakeWindow, fakeDocument, fakeNavigator };
}

describe('TouchControls & mobile touch preferences', () => {
  const origWindow = globalThis.window;
  const origDocument = globalThis.document;
  const origNavigatorDesc = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

  beforeEach(() => {
    setupMockEnv();
  });

  afterEach(() => {
    if (origWindow === undefined) delete globalThis.window;
    else globalThis.window = origWindow;

    if (origDocument === undefined) delete globalThis.document;
    else globalThis.document = origDocument;

    if (origNavigatorDesc) {
      Object.defineProperty(globalThis, 'navigator', origNavigatorDesc);
    }
  });

  it('detects touch & compact mobile environments reactively and respects RunState overrides', () => {
    // Wide non-touch desktop
    expect(detectTouchEnvironment()).toBe(false);

    // Narrow mobile viewport triggers auto detection
    const { fakeWindow } = setupMockEnv({ width: 390, height: 844 });
    expect(detectTouchEnvironment()).toBe(true);

    // Coarse / touch point environments
    setupMockEnv({ width: 1280, height: 800, maxTouchPoints: 5 });
    expect(detectTouchEnvironment()).toBe(true);

    setupMockEnv({ width: 1280, height: 800, anyCoarse: true });
    expect(detectTouchEnvironment()).toBe(true);

    // Start on desktop, resize to phone during combat -> TouchControls appear!
    const env = setupMockEnv({ width: 1280, height: 800 });
    const bus = new EventBus();
    const runState = new RunState(bus);
    const root = new MockElement('div');
    const controls = new TouchControls({ root, runState, bus });

    runState.startRun('cart');
    bus.emit(EVENTS.INTRO_COMPLETED);
    expect(runState.getSnapshot().phase).toBe('combat');
    expect(controls.el.hidden).toBe(true);

    env.fakeWindow._setSize(390, 844);
    expect(controls.el.hidden).toBe(false);
    expect(root.classList.contains('has-touch-controls')).toBe(true);

    // Resizing back to wide desktop hides auto controls unless user tapped/forced ON
    env.fakeWindow._setSize(1280, 800);
    expect(controls.el.hidden).toBe(true);

    // Runtime touch gesture on desktop (e.g., hybrid laptop / late DevTools) activates TouchControls
    env.fakeWindow._emit('pointerdown', { pointerType: 'touch' });
    expect(controls.el.hidden).toBe(false);

    // User preference cycles 'auto' -> 'on' -> 'off' -> 'auto'
    expect(runState.getSnapshot().touchControlsMode).toBe('auto');
    expect(runState.cycleTouchControlsMode()).toBe('on');
    expect(controls.el.hidden).toBe(false);
    expect(runState.cycleTouchControlsMode()).toBe('off');
    expect(controls.el.hidden).toBe(true);
    expect(runState.cycleTouchControlsMode()).toBe('auto');
    expect(controls.el.hidden).toBe(false);

    controls.destroy();
    runState.destroy();
  });

  it('tracks thumbstick via window when setPointerCapture throws and handles simultaneous multi-touch actions', () => {
    const env = setupMockEnv({ width: 390, height: 844, coarse: true, maxTouchPoints: 5 });
    const bus = new EventBus();
    const runState = new RunState(bus);
    const root = new MockElement('div');
    const controls = new TouchControls({ root, runState, bus });

    const virtualInputs = [];
    const dashRequests = [];
    const spinRequests = [];
    bus.on(EVENTS.VIRTUAL_INPUT, (v) => virtualInputs.push(v));
    bus.on(EVENTS.DASH_FLARE_REQUESTED, () => dashRequests.push(true));
    bus.on(EVENTS.MANUAL_SPIN_REQUESTED, () => spinRequests.push(true));

    runState.startRun('cart');
    bus.emit(EVENTS.INTRO_COMPLETED);
    expect(runState.getSnapshot().phase).toBe('combat');
    runState.debugAddCredits(50);

    // Simulate Safari / WebView throwing InvalidStateError on setPointerCapture
    controls._stickZone.setPointerCapture = () => {
      throw new Error('InvalidStateError');
    };
    controls._stickZone.hasPointerCapture = () => false;

    expect(() => {
      controls._stickZone.dispatchEvent({
        type: 'pointerdown',
        pointerId: 7,
        pointerType: 'touch',
        button: 0,
        clientX: 70,
        clientY: 180,
      });
    }).not.toThrow();

    // Drag outside stickZone via window pointermove
    env.fakeWindow._emit('pointermove', {
      pointerId: 7,
      pointerType: 'touch',
      clientX: 160,
      clientY: 180,
    });
    expect(virtualInputs.at(-1).moveX).toBeGreaterThan(0.8);
    expect(virtualInputs.at(-1).moveY).toBe(0);

    // While holding left thumbstick (pointerId 7), tap FLASH with second finger (pointerId 8)
    const dashBtn = controls.el.querySelector('[data-testid="touch-dash-btn"]');
    const spinBtn = controls.el.querySelector('[data-testid="touch-spin-btn"]');
    const pauseBtn = controls.el.querySelector('[data-testid="touch-pause-btn"]');

    controls._actionsCluster.dispatchEvent({
      type: 'pointerdown',
      pointerId: 8,
      pointerType: 'touch',
      target: dashBtn,
    });

    expect(dashRequests).toHaveLength(1);
    // Thumbstick stays active while tapping Flash Dash simultaneously
    expect(controls._activePointerId).toBe(7);
    expect(virtualInputs.at(-1).moveX).toBeGreaterThan(0.8);

    // Releasing finger via window pointerup resets virtual stick cleanly
    env.fakeWindow._emit('pointerup', { pointerId: 7, pointerType: 'touch' });
    expect(virtualInputs.at(-1)).toEqual({ moveX: 0, moveY: 0 });

    // Window blur also releases stick safely to prevent stuck walking
    controls._stickZone.dispatchEvent({
      type: 'pointerdown',
      pointerId: 10,
      pointerType: 'touch',
      button: 0,
      clientX: 70,
      clientY: 180,
    });
    env.fakeWindow._emit('pointermove', { pointerId: 10, clientX: 70, clientY: 90 });
    expect(virtualInputs.at(-1).moveY).toBeLessThan(-0.8);
    env.fakeWindow._emit('blur');
    expect(virtualInputs.at(-1)).toEqual({ moveX: 0, moveY: 0 });

    // TouchEvent fallback works when touchstart arrives without pointerdown
    controls._stickZone.dispatchEvent({
      type: 'touchstart',
      changedTouches: [{ identifier: 42, clientX: 70, clientY: 180 }],
    });
    controls._stickZone.dispatchEvent({
      type: 'touchmove',
      changedTouches: [{ identifier: 42, clientX: 150, clientY: 180 }],
    });
    expect(controls._activeTouchId).toBe(42);
    expect(virtualInputs.at(-1).moveX).toBeGreaterThan(0.8);
    controls._stickZone.dispatchEvent({
      type: 'touchend',
      changedTouches: [{ identifier: 42, clientX: 150, clientY: 180 }],
    });
    expect(controls._activeTouchId).toBeNull();
    expect(virtualInputs.at(-1)).toEqual({ moveX: 0, moveY: 0 });

    // Tapping SPIN triggers manual roulette draft and safely hides/resets stick
    controls._actionsCluster.dispatchEvent({
      type: 'pointerdown',
      pointerId: 9,
      pointerType: 'touch',
      target: spinBtn,
    });
    expect(spinRequests).toHaveLength(1);
    expect(runState.getSnapshot().phase).toBe('draft');
    expect(controls.el.hidden).toBe(true);

    // Selecting draft item returns cleanly to combat with touch controls visible again
    runState.pickDraftChoice(0);
    expect(runState.getSnapshot().phase).toBe('combat');
    expect(controls.el.hidden).toBe(false);

    // Tapping Pause pauses the run
    controls._actionsCluster.dispatchEvent({
      type: 'pointerdown',
      pointerId: 11,
      pointerType: 'touch',
      target: pauseBtn,
    });
    expect(runState.getSnapshot().phase).toBe('paused');

    controls.destroy();
    runState.destroy();
  });
});
