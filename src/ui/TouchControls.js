import { DASH_FLARE_CONFIG, DRAFT_CONFIG, HUD_ICONS } from '../config/catalog.js';
import { EVENTS } from '../state/events.js';

const STICK_MAX_RADIUS = 46;
const STICK_DEADZONE = 0.12;

function detectTouchCapability() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(pointer: coarse)')?.matches ||
      'ontouchstart' in window ||
      (typeof navigator !== 'undefined' && (navigator.maxTouchPoints || 0) > 0)
  );
}

/**
 * Floating dual-zone mobile/touch controller mounted in #hud-root:
 * Left floating virtual thumbstick + Right Flash Dash / Spin / Pause buttons.
 */
export class TouchControls {
  /**
   * @param {{ root: HTMLElement, runState: import('../state/runState.js').RunState, bus: import('../state/events.js').EventBus }} options
   */
  constructor({ root, runState, bus }) {
    this.root = root;
    this.runState = runState;
    this.bus = bus;

    this._touchCapable = detectTouchCapability();
    this._overrideVisible = null;
    this._activePointerId = null;
    this._originX = 0;
    this._originY = 0;
    this._dashCooldownMs = 0;
    this._dashCooldownMaxMs = DASH_FLARE_CONFIG.cooldownMs;
    this._lastVirtual = { moveX: 0, moveY: 0 };
    this._lastButtonTapAt = new Map();

    this.el = document.createElement('div');
    this.el.className = 'touch-controls-layer';
    this.el.dataset.testid = 'touch-controls';
    this.el.hidden = true;
    this._buildDom();

    this._onPointerDown = (event) => {
      if (this._activePointerId !== null) return;
      if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') {
        // Still allow mouse drag when touch preview is explicitly enabled
      }
      const rect = this._stickZone.getBoundingClientRect();
      const rawX = event.clientX - rect.left;
      const rawY = event.clientY - rect.top;
      const pad = 52;
      const cx = Math.max(pad, Math.min(Math.max(pad, rect.width - pad), rawX));
      const cy = Math.max(pad, Math.min(Math.max(pad, rect.height - pad), rawY));

      this._activePointerId = event.pointerId ?? 1;
      this._originX = cx;
      this._originY = cy;
      this._stickBase.style.left = `${cx}px`;
      this._stickBase.style.top = `${cy}px`;
      this._stickBase.classList.add('is-active');
      this._stickZone.setPointerCapture?.(event.pointerId);
      this._updateStickFromPoint(rawX, rawY);
      event.preventDefault?.();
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

    this._onButtonPointerDown = (event) => {
      const btn = event.target.closest('[data-touch-action]');
      if (!btn || btn.disabled) return;
      const action = btn.dataset.touchAction;
      this._lastButtonTapAt.set(action, Date.now());
      this._triggerAction(action);
      event.preventDefault?.();
      event.stopPropagation?.();
    };

    this._onButtonClick = (event) => {
      const btn = event.target.closest('[data-touch-action]');
      if (!btn || btn.disabled) return;
      const action = btn.dataset.touchAction;
      const last = this._lastButtonTapAt.get(action) || 0;
      if (Date.now() - last < 360) return;
      this._triggerAction(action);
    };

    this._stickZone.addEventListener('pointerdown', this._onPointerDown);
    this._stickZone.addEventListener('pointermove', this._onPointerMove);
    this._stickZone.addEventListener('pointerup', this._onPointerEnd);
    this._stickZone.addEventListener('pointercancel', this._onPointerEnd);
    this._actionsCluster.addEventListener('pointerdown', this._onButtonPointerDown);
    this._actionsCluster.addEventListener('click', this._onButtonClick);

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

  togglePreview(forceState) {
    this._overrideVisible =
      typeof forceState === 'boolean'
        ? forceState
        : !(this._overrideVisible ?? this._touchCapable);
    this.render(this.runState.getSnapshot());
  }

  _updateStickFromPoint(px, py) {
    const dx = px - this._originX;
    const dy = py - this._originY;
    const dist = Math.hypot(dx, dy);

    if (dist <= 0.001) {
      this._stickNub.style.transform = 'translate(-50%, -50%)';
      this._emitVirtual(0, 0);
      return;
    }

    const clampedDist = Math.min(STICK_MAX_RADIUS, dist);
    const nx = dx / dist;
    const ny = dy / dist;
    const nubX = nx * clampedDist;
    const nubY = ny * clampedDist;
    this._stickNub.style.transform = `translate(calc(-50% + ${nubX.toFixed(1)}px), calc(-50% + ${nubY.toFixed(1)}px))`;

    const rawMag = clampedDist / STICK_MAX_RADIUS;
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
    this._activePointerId = null;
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
    const enabled = this._overrideVisible !== null ? this._overrideVisible : this._touchCapable;
    const visible = Boolean(enabled && state.phase === 'combat');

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
    this.root?.classList?.remove('has-touch-controls');
    for (const unsub of this._unsubs) {
      unsub();
    }
    this._unsubs = [];
    this._stickZone.removeEventListener('pointerdown', this._onPointerDown);
    this._stickZone.removeEventListener('pointermove', this._onPointerMove);
    this._stickZone.removeEventListener('pointerup', this._onPointerEnd);
    this._stickZone.removeEventListener('pointercancel', this._onPointerEnd);
    this._actionsCluster.removeEventListener('pointerdown', this._onButtonPointerDown);
    this._actionsCluster.removeEventListener('click', this._onButtonClick);
    this.el.remove();
  }
}
