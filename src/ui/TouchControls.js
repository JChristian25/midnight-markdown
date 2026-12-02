import { DASH_FLARE_CONFIG, DRAFT_CONFIG, HUD_ICONS } from '../config/catalog.js';
import { EVENTS } from '../state/events.js';

const STICK_MAX_RADIUS = 46;
const STICK_DEADZONE = 0.12;
const COMPACT_VIEWPORT_MAX_W = 900;
const COMPACT_VIEWPORT_MAX_H = 520;

const TOUCH_MEDIA_QUERIES = [
  '(pointer: coarse)',
  '(any-pointer: coarse)',
  '(hover: none)',
];

/**
 * Evaluates current browser/viewport signals to determine whether touch controls
 * should appear automatically when touchControlsMode === 'auto'.
 */
export function detectTouchEnvironment() {
  if (typeof window === 'undefined') return false;

  const hasCoarseMedia = TOUCH_MEDIA_QUERIES.some((q) => {
    try {
      return Boolean(window.matchMedia?.(q)?.matches);
    } catch {
      return false;
    }
  });

  const hasTouchApi =
    'ontouchstart' in window ||
    (typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) > 0);

  const w = Number(window.innerWidth) || 0;
  const h = Number(window.innerHeight) || 0;
  const isCompactViewport =
    (w > 0 && w <= COMPACT_VIEWPORT_MAX_W) ||
    (h > 0 && h <= COMPACT_VIEWPORT_MAX_H);

  return Boolean(hasCoarseMedia || hasTouchApi || isCompactViewport);
}

/**
 * Floating dual-zone mobile/touch controller mounted in #hud-root:
 * Left floating virtual thumbstick + Right Flash Dash / Spin / Pause buttons.
 * Uses resilient window-level pointer tracking, TouchEvent fallbacks, multi-touch
 * isolation, and live responsive/touch detection.
 */
export class TouchControls {
  /**
   * @param {{ root: HTMLElement, runState: import('../state/runState.js').RunState, bus: import('../state/events.js').EventBus }} options
   */
  constructor({ root, runState, bus }) {
    this.root = root;
    this.runState = runState;
    this.bus = bus;

    this._touchCapable = detectTouchEnvironment();
    this._seenTouchGesture = false;
    this._overrideVisible = null;
    this._activePointerId = null;
    this._activeTouchId = null;
    this._activeStickRadius = STICK_MAX_RADIUS;
    this._windowTracking = false;
    this._originX = 0;
    this._originY = 0;
    this._dashCooldownMs = 0;
    this._dashCooldownMaxMs = DASH_FLARE_CONFIG.cooldownMs;
    this._lastVirtual = { moveX: 0, moveY: 0 };
    this._lastButtonTapAt = new Map();
    this._pressTimers = new Set();

    this.el = document.createElement('div');
    this.el.className = 'touch-controls-layer';
    this.el.dataset.testid = 'touch-controls';
    this.el.hidden = true;
    this._buildDom();

    this._onPointerDown = (event) => {
      if (this._activePointerId !== null || this._activeTouchId !== null) return;
      if (event.pointerType === 'mouse' && event.button !== undefined && event.button !== 0) {
        return;
      }
      const rect = this._stickZone.getBoundingClientRect();
      const rawX = event.clientX - rect.left;
      const rawY = event.clientY - rect.top;

      this._activePointerId = event.pointerId ?? 1;
      this._beginStick(rawX, rawY, rect);
      try {
        this._stickZone.setPointerCapture?.(this._activePointerId);
      } catch {
        // Ignore capture failures on Safari/WebViews; window listeners handle tracking
      }
      this._attachWindowPointerListeners();
      event.preventDefault?.();
      event.stopPropagation?.();
    };

    this._onPointerMove = (event) => {
      const pid = event.pointerId ?? 1;
      if (this._activePointerId === null || pid !== this._activePointerId) return;
      const rect = this._stickZone.getBoundingClientRect();
      this._updateStickFromPoint(event.clientX - rect.left, event.clientY - rect.top);
      event.preventDefault?.();
    };

    this._onPointerEnd = (event) => {
      const pid = event.pointerId ?? 1;
      if (this._activePointerId === null || pid !== this._activePointerId) return;
      this._releaseStick();
    };

    this._onTouchStart = (event) => {
      if (this._activePointerId !== null) {
        // Prevent iOS Safari scroll/zoom while PointerEvents already own this stick finger
        event.preventDefault?.();
        event.stopPropagation?.();
        return;
      }
      if (this._activeTouchId !== null) return;
      const touch = event.changedTouches?.[0];
      if (!touch) return;
      const rect = this._stickZone.getBoundingClientRect();
      const rawX = touch.clientX - rect.left;
      const rawY = touch.clientY - rect.top;
      this._activeTouchId = touch.identifier;
      this._beginStick(rawX, rawY, rect);
      event.preventDefault?.();
      event.stopPropagation?.();
    };

    this._onTouchMove = (event) => {
      if (this._activePointerId === null && this._activeTouchId === null) return;
      event.preventDefault?.();
      if (this._activeTouchId === null) return;
      const touch = this._findTouchById(event.changedTouches, this._activeTouchId) ||
        this._findTouchById(event.touches, this._activeTouchId);
      if (!touch) return;
      const rect = this._stickZone.getBoundingClientRect();
      this._updateStickFromPoint(touch.clientX - rect.left, touch.clientY - rect.top);
    };

    this._onTouchEnd = (event) => {
      if (this._activeTouchId === null) return;
      const ended = this._findTouchById(event.changedTouches, this._activeTouchId);
      if (ended) {
        this._releaseStick();
      }
    };

    this._triggerAction = (action) => {
      if (action === 'dash') {
        if (this._dashCooldownMs <= 0) {
          this.bus?.emit(EVENTS.DASH_FLARE_REQUESTED);
        }
      } else if (action === 'spin') {
        if (!this._spinBtn.disabled) {
          this.bus?.emit(EVENTS.MANUAL_SPIN_REQUESTED);
        }
      } else if (action === 'pause') {
        this.runState?.pauseRun();
      }
    };

    this._markBtnPressed = (btn) => {
      if (!btn || btn.disabled) return;
      btn.classList.add('is-pressed');
      if (typeof setTimeout === 'function') {
        const timerId = setTimeout(() => {
          this._pressTimers.delete(timerId);
          btn.classList.remove('is-pressed');
        }, 160);
        this._pressTimers.add(timerId);
      }
    };

    this._onButtonRelease = (event) => {
      const btn = event.target?.closest?.('[data-touch-action]');
      if (btn) {
        btn.classList.remove('is-pressed');
      } else if (this._actionsCluster) {
        for (const el of this._actionsCluster.querySelectorAll('.touch-btn.is-pressed')) {
          el.classList.remove('is-pressed');
        }
      }
    };

    this._onButtonPointerDown = (event) => {
      const btn = event.target?.closest?.('[data-touch-action]');
      if (!btn || btn.disabled) return;
      const action = btn.dataset.touchAction;
      this._lastButtonTapAt.set(action, Date.now());
      this._markBtnPressed(btn);
      this._triggerAction(action);
      event.preventDefault?.();
      event.stopPropagation?.();
    };

    this._onButtonTouchStart = (event) => {
      const btn = event.target?.closest?.('[data-touch-action]');
      if (!btn || btn.disabled) return;
      const action = btn.dataset.touchAction;
      const last = this._lastButtonTapAt.get(action) || 0;
      event.preventDefault?.();
      event.stopPropagation?.();
      if (Date.now() - last < 380) return;
      this._lastButtonTapAt.set(action, Date.now());
      this._markBtnPressed(btn);
      this._triggerAction(action);
    };

    this._onButtonClick = (event) => {
      const btn = event.target?.closest?.('[data-touch-action]');
      if (!btn || btn.disabled) return;
      const action = btn.dataset.touchAction;
      const last = this._lastButtonTapAt.get(action) || 0;
      if (Date.now() - last < 380) return;
      this._lastButtonTapAt.set(action, Date.now());
      this._markBtnPressed(btn);
      this._triggerAction(action);
    };

    this._onEnvChange = () => {
      this._refreshEnvironment();
    };

    this._onGlobalTouchDetect = (event) => {
      if (event.type === 'pointerdown' && event.pointerType !== 'touch') {
        return;
      }
      if (!this._seenTouchGesture) {
        this._seenTouchGesture = true;
        this.render(this.runState.getSnapshot());
      }
    };

    this._onWindowBlur = () => {
      this._releaseStick();
    };

    this._onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        this._releaseStick();
      }
    };

    this._stickZone.addEventListener('pointerdown', this._onPointerDown);
    this._stickZone.addEventListener('pointermove', this._onPointerMove);
    this._stickZone.addEventListener('pointerup', this._onPointerEnd);
    this._stickZone.addEventListener('pointercancel', this._onPointerEnd);
    this._stickZone.addEventListener('touchstart', this._onTouchStart, { passive: false });
    this._stickZone.addEventListener('touchmove', this._onTouchMove, { passive: false });
    this._stickZone.addEventListener('touchend', this._onTouchEnd, { passive: false });
    this._stickZone.addEventListener('touchcancel', this._onTouchEnd, { passive: false });

    this._actionsCluster.addEventListener('pointerdown', this._onButtonPointerDown);
    this._actionsCluster.addEventListener('pointerup', this._onButtonRelease);
    this._actionsCluster.addEventListener('pointercancel', this._onButtonRelease);
    this._actionsCluster.addEventListener('touchstart', this._onButtonTouchStart, { passive: false });
    this._actionsCluster.addEventListener('touchend', this._onButtonRelease, { passive: false });
    this._actionsCluster.addEventListener('touchcancel', this._onButtonRelease, { passive: false });
    this._actionsCluster.addEventListener('click', this._onButtonClick);

    this._mediaCleanups = [];
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._onEnvChange);
      window.addEventListener('orientationchange', this._onEnvChange);
      window.addEventListener('blur', this._onWindowBlur);
      window.addEventListener('touchstart', this._onGlobalTouchDetect, { capture: true, passive: true });
      window.addEventListener('pointerdown', this._onGlobalTouchDetect, { capture: true, passive: true });

      for (const query of TOUCH_MEDIA_QUERIES) {
        const mql = window.matchMedia?.(query);
        if (!mql) continue;
        if (typeof mql.addEventListener === 'function') {
          mql.addEventListener('change', this._onEnvChange);
          this._mediaCleanups.push(() => mql.removeEventListener('change', this._onEnvChange));
        } else if (typeof mql.addListener === 'function') {
          mql.addListener(this._onEnvChange);
          this._mediaCleanups.push(() => mql.removeListener(this._onEnvChange));
        }
      }
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibilityChange);
    }

    this._unsubs = [
      this.bus.on(EVENTS.STATE_CHANGED, (state) => {
        this.render(state);
      }),
      this.bus.on(EVENTS.WAVE_TICK, (payload) => {
        if (typeof payload?.dashCooldownMs === 'number') {
          this._dashCooldownMs = Math.max(0, payload.dashCooldownMs);
        }
        if (typeof payload?.dashCooldownMaxMs === 'number' && payload.dashCooldownMaxMs > 0) {
          this._dashCooldownMaxMs = payload.dashCooldownMaxMs;
        }
        this._syncDashButton();
      }),
      this.bus.on(EVENTS.DASH_FLARE_TRIGGERED, (payload) => {
        const cd = Number(payload?.cooldownMs) || DASH_FLARE_CONFIG.cooldownMs;
        this._dashCooldownMaxMs = Math.max(1, cd);
        this._dashCooldownMs = cd;
        this._syncDashButton();
      }),
      this.bus.on('ui:touch_preview_toggle', (val) => {
        this.togglePreview(val);
      }),
      this.bus.on(EVENTS.START_NEW_RUN, () => {
        this._dashCooldownMs = 0;
        this._dashCooldownMaxMs = DASH_FLARE_CONFIG.cooldownMs;
        this._releaseStick();
        this._syncDashButton();
      }),
      this.bus.on(EVENTS.RESET_TO_TITLE, () => {
        this._dashCooldownMs = 0;
        this._dashCooldownMaxMs = DASH_FLARE_CONFIG.cooldownMs;
        this._releaseStick();
        this._syncDashButton();
      }),
    ];

    this.render(this.runState.getSnapshot());
  }

  _buildDom() {
    this.el.innerHTML = `
      <div class="touch-stick-zone" data-testid="touch-stick-zone">
        <div class="touch-stick-base" data-touch-stick-base>
          <div class="touch-stick-nub" data-touch-stick-nub></div>
        </div>
      </div>

      <div class="touch-actions-cluster" data-touch-actions>
        <button
          type="button"
          class="touch-btn touch-btn--pause"
          data-touch-action="pause"
          data-testid="touch-pause-btn"
          aria-label="Pause Game"
        >
          ||
        </button>
        <button
          type="button"
          class="touch-btn touch-btn--spin"
          data-touch-action="spin"
          data-testid="touch-spin-btn"
          aria-label="Spin Checkout Roulette"
        >
          <span>SPIN</span>
          <small>${DRAFT_CONFIG.manualSpinCost}cr</small>
        </button>
        <button
          type="button"
          class="touch-btn touch-btn--dash is-ready"
          data-touch-action="dash"
          data-testid="touch-dash-btn"
          aria-label="Emergency Flash Dash"
        >
          <span class="touch-dash-sweep" aria-hidden="true"></span>
          <img class="touch-dash-icon-img" src="${HUD_ICONS.flashDash}" alt="" aria-hidden="true" />
          <span class="touch-dash-text" data-touch-dash-label>FLASH</span>
        </button>
      </div>
    `;

    this._stickZone = this.el.querySelector('[data-testid="touch-stick-zone"]');
    this._stickBase = this.el.querySelector('[data-touch-stick-base]');
    this._stickNub = this.el.querySelector('[data-touch-stick-nub]');
    this._actionsCluster = this.el.querySelector('[data-touch-actions]');
    this._dashBtn = this.el.querySelector('[data-testid="touch-dash-btn"]');
    this._dashLabel = this.el.querySelector('[data-touch-dash-label]');
    this._spinBtn = this.el.querySelector('[data-testid="touch-spin-btn"]');
  }

  _findTouchById(touchList, id) {
    if (!touchList || id === null || id === undefined) return null;
    for (let i = 0; i < touchList.length; i += 1) {
      const t = touchList[i];
      if (t && t.identifier === id) return t;
    }
    return null;
  }

  _refreshEnvironment() {
    const nextCapable = detectTouchEnvironment();
    if (nextCapable !== this._touchCapable) {
      this._touchCapable = nextCapable;
      this.render(this.runState.getSnapshot());
    }
  }

  _attachWindowPointerListeners() {
    if (this._windowTracking || typeof window === 'undefined') return;
    this._windowTracking = true;
    window.addEventListener('pointermove', this._onPointerMove, { passive: false });
    window.addEventListener('pointerup', this._onPointerEnd);
    window.addEventListener('pointercancel', this._onPointerEnd);
  }

  _detachWindowPointerListeners() {
    if (!this._windowTracking || typeof window === 'undefined') return;
    this._windowTracking = false;
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerEnd);
    window.removeEventListener('pointercancel', this._onPointerEnd);
  }

  _beginStick(rawX, rawY, rect) {
    const width = Number(rect?.width) || 180;
    const height = Number(rect?.height) || 180;
    const minDim = Math.min(width, height);
    const stickRadius = Math.max(28, Math.min(STICK_MAX_RADIUS, Math.round(minDim * 0.28)));
    this._activeStickRadius = stickRadius;

    const pad = Math.min(Math.round(minDim * 0.42), stickRadius + 8);
    const cx = Math.max(pad, Math.min(Math.max(pad, width - pad), rawX));
    const cy = Math.max(pad, Math.min(Math.max(pad, height - pad), rawY));

    this._originX = cx;
    this._originY = cy;
    this._stickBase.style.left = `${cx}px`;
    this._stickBase.style.top = `${cy}px`;
    this._stickBase.classList.add('is-active');
    this._updateStickFromPoint(rawX, rawY);
  }

  togglePreview(forceState) {
    const snapshot = this.runState?.getSnapshot?.() || {};
    const mode = snapshot.touchControlsMode || 'auto';
    let nextBool;
    if (typeof forceState === 'boolean') {
      nextBool = forceState;
    } else {
      const currentEnabled =
        mode === 'on'
          ? true
          : mode === 'off'
            ? false
            : this._overrideVisible ?? (this._touchCapable || this._seenTouchGesture);
      nextBool = !currentEnabled;
    }

    if (typeof this.runState?.setTouchControlsMode === 'function') {
      this._overrideVisible = null;
      this.runState.setTouchControlsMode(nextBool ? 'on' : 'off');
      return;
    }

    this._overrideVisible = nextBool;
    this.render(snapshot);
  }

  _updateStickFromPoint(px, py) {
    const dx = px - this._originX;
    const dy = py - this._originY;
    const dist = Math.hypot(dx, dy);
    const maxRadius = this._activeStickRadius || STICK_MAX_RADIUS;

    if (dist <= 0.001) {
      this._stickNub.style.transform = 'translate(-50%, -50%)';
      this._emitVirtual(0, 0);
      return;
    }

    const clampedDist = Math.min(maxRadius, dist);
    const nx = dx / dist;
    const ny = dy / dist;
    const nubX = nx * clampedDist;
    const nubY = ny * clampedDist;
    this._stickNub.style.transform = `translate(calc(-50% + ${nubX.toFixed(1)}px), calc(-50% + ${nubY.toFixed(1)}px))`;

    const rawMag = clampedDist / maxRadius;
    if (rawMag <= STICK_DEADZONE) {
      this._emitVirtual(0, 0);
      return;
    }
    const scaled = (rawMag - STICK_DEADZONE) / (1 - STICK_DEADZONE);
    this._emitVirtual(Number((nx * scaled).toFixed(3)), Number((ny * scaled).toFixed(3)));
  }

  _emitVirtual(moveX, moveY) {
    if (this._lastVirtual.moveX === moveX && this._lastVirtual.moveY === moveY) {
      return;
    }
    this._lastVirtual = { moveX, moveY };
    this.bus?.emit(EVENTS.VIRTUAL_INPUT, { moveX, moveY });
  }

  _releaseStick() {
    const pid = this._activePointerId;
    this._activePointerId = null;
    this._activeTouchId = null;
    this._detachWindowPointerListeners();
    if (pid !== null && pid !== undefined) {
      try {
        if (this._stickZone?.hasPointerCapture?.(pid)) {
          this._stickZone.releasePointerCapture(pid);
        }
      } catch {
        // Ignore release errors when pointer already left element
      }
    }
    if (this._stickBase) {
      this._stickBase.classList.remove('is-active');
      this._stickBase.style.left = '';
      this._stickBase.style.top = '';
    }
    if (this._stickNub) {
      this._stickNub.style.transform = 'translate(-50%, -50%)';
    }
    this._emitVirtual(0, 0);
  }

  _syncDashButton() {
    if (!this._dashBtn) return;
    const maxMs = Math.max(1, this._dashCooldownMaxMs || DASH_FLARE_CONFIG.cooldownMs);
    const cdMs = Math.max(0, this._dashCooldownMs || 0);
    const ready = cdMs <= 0;
    const pct = ready ? 100 : Math.max(0, Math.min(100, ((maxMs - cdMs) / maxMs) * 100));

    this._dashBtn.classList.toggle('is-ready', ready);
    this._dashBtn.disabled = !ready;
    this._dashBtn.style.setProperty('--dash-pct', `${pct.toFixed(1)}%`);
    if (this._dashLabel) {
      this._dashLabel.textContent = ready ? 'FLASH' : `${(cdMs / 1000).toFixed(1)}s`;
    }
  }

  render(state = this.runState.getSnapshot()) {
    const mode = state?.touchControlsMode || 'auto';
    let enabled;
    if (mode === 'on') {
      enabled = true;
    } else if (mode === 'off') {
      enabled = false;
    } else if (this._overrideVisible !== null) {
      enabled = this._overrideVisible;
    } else {
      enabled = this._touchCapable || this._seenTouchGesture;
    }

    const visible = Boolean(enabled && state?.phase === 'combat');

    this.el.dataset.touchMode = mode;
    this.root?.classList?.toggle('has-touch-controls', visible);

    if (!visible) {
      this._releaseStick();
      this.el.hidden = true;
      this.el.classList.remove('is-visible');
      if (this.el.parentNode) {
        this.el.remove();
      }
      return;
    }

    if (!this.el.parentNode && this.root) {
      this.root.appendChild(this.el);
    }
    this.el.hidden = false;
    this.el.classList.add('is-visible');

    const canSpin = (state.credits ?? 0) >= DRAFT_CONFIG.manualSpinCost;
    if (this._spinBtn) {
      this._spinBtn.disabled = !canSpin;
      this._spinBtn.classList.toggle('is-ready', canSpin);
    }
    this._syncDashButton();
  }

  destroy() {
    this._releaseStick();
    for (const timerId of this._pressTimers) {
      clearTimeout?.(timerId);
    }
    this._pressTimers.clear();
    this.root?.classList?.remove('has-touch-controls');

    for (const unsub of this._unsubs) {
      unsub();
    }
    this._unsubs = [];

    for (const cleanup of this._mediaCleanups) {
      cleanup();
    }
    this._mediaCleanups = [];

    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this._onEnvChange);
      window.removeEventListener('orientationchange', this._onEnvChange);
      window.removeEventListener('blur', this._onWindowBlur);
      window.removeEventListener('touchstart', this._onGlobalTouchDetect, { capture: true });
      window.removeEventListener('pointerdown', this._onGlobalTouchDetect, { capture: true });
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisibilityChange);
    }

    this._stickZone.removeEventListener('pointerdown', this._onPointerDown);
    this._stickZone.removeEventListener('pointermove', this._onPointerMove);
    this._stickZone.removeEventListener('pointerup', this._onPointerEnd);
    this._stickZone.removeEventListener('pointercancel', this._onPointerEnd);
    this._stickZone.removeEventListener('touchstart', this._onTouchStart);
    this._stickZone.removeEventListener('touchmove', this._onTouchMove);
    this._stickZone.removeEventListener('touchend', this._onTouchEnd);
    this._stickZone.removeEventListener('touchcancel', this._onTouchEnd);

    this._actionsCluster.removeEventListener('pointerdown', this._onButtonPointerDown);
    this._actionsCluster.removeEventListener('pointerup', this._onButtonRelease);
    this._actionsCluster.removeEventListener('pointercancel', this._onButtonRelease);
    this._actionsCluster.removeEventListener('touchstart', this._onButtonTouchStart);
    this._actionsCluster.removeEventListener('touchend', this._onButtonRelease);
    this._actionsCluster.removeEventListener('touchcancel', this._onButtonRelease);
    this._actionsCluster.removeEventListener('click', this._onButtonClick);
    this.el.remove();
  }
}
