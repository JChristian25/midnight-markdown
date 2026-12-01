import { EVENTS } from '../state/events.js';

/**
 * Collapsible external Debug & Showcase Sidebar mounted outside the main game canvas.
 * Lets testers trigger cutscenes, time-distortion anomalies, eerie Backrooms tiers,
 * supply chests, flanking spawns, bosses, and HUD animations on demand.
 */
export class DebugSidebar {
  /**
   * @param {{ root: HTMLElement, runState: import('../state/runState.js').RunState, bus: import('../state/events.js').EventBus, getScene: () => any }} options
   */
  constructor({ root, runState, bus, getScene }) {
    this.root = root;
    this.runState = runState;
    this.bus = bus;
    this.getScene = getScene;

    this._open =
      typeof window !== 'undefined' &&
      /(?:[?&])debug=(?:1|true)(?:&|$)/i.test(window.location?.search || '');
    this._eerieLevel = 0;
    this._timeLoopCount = 0;

    this.el = document.createElement('div');
    this.el.className = this._open ? 'dbg-sidebar is-open' : 'dbg-sidebar';
    this.el.dataset.screen = 'debug-sidebar';
    this._buildDom();

    this._onClick = (event) => {
      const btn = event.target.closest('[data-dbg-action]');
      if (!btn) return;
      const action = btn.dataset.dbgAction;
      this._handleAction(action, btn.dataset);
    };

    this._onKeyDown = (event) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'F9' || event.key === '`') {
        event.preventDefault();
        this._toggleOpen();
      }
    };

    this.el.addEventListener('click', this._onClick);
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown);
    }

    this._unsubs = [
      this.bus.on(EVENTS.STATE_CHANGED, () => this._syncTelemetry()),
      this.bus.on(EVENTS.WAVE_TICK, (payload) => {
        if (typeof payload?.eerieLevel === 'number') {
          this._eerieLevel = payload.eerieLevel;
        }
        if (typeof payload?.timeLoopCount === 'number') {
          this._timeLoopCount = payload.timeLoopCount;
        }
        this._syncTelemetry();
      }),
      this.bus.on(EVENTS.EERIE_UPDATED, (payload) => {
        this._eerieLevel = payload?.eerieLevel ?? 0;
        if (typeof payload?.loopCount === 'number') {
          this._timeLoopCount = payload.loopCount;
        }
        this._syncTelemetry();
      }),
    ];

    this.root.appendChild(this.el);
    this._syncTelemetry();
  }

  _buildDom() {
    this.el.innerHTML = `
      <button
        type="button"
        class="dbg-toggle-tab"
        data-dbg-action="toggle-sidebar"
        title="Toggle Debug Sidebar [F9 or \`]"
      >
        <span class="dbg-toggle-dot" aria-hidden="true"></span>
        <span data-dbg-toggle-label>${this._open ? 'DBG ›' : '‹ DBG'}</span>
      </button>

      <div class="dbg-panel" aria-label="Debug Showcase Panel">
        <header class="dbg-head">
          <div>
            <span class="dbg-kicker">EXTERNAL TOOLKIT</span>
            <h2 class="dbg-title">DEBUG &amp; CUTSCENES</h2>
          </div>
          <span class="dbg-hotkey">[F9]</span>
        </header>

        <div class="dbg-telemetry" data-dbg-telemetry>
          <span>PHASE: <strong data-dbg-phase>title</strong></span>
          <span>EERIE: <strong data-dbg-eerie>L0</strong></span>
          <span>LOOP: <strong data-dbg-loop>#1</strong></span>
          <span>CHESTS: <strong data-dbg-chests>0</strong></span>
        </div>

        <div class="dbg-scroll">
          <section class="dbg-group">
            <h3 class="dbg-group-title">CUTSCENES &amp; ANIMATIONS</h3>
            <div class="dbg-btn-grid">
              <button type="button" class="dbg-btn dbg-btn--accent" data-dbg-action="play-intro">▶ Play Intro Cutscene</button>
              <button type="button" class="dbg-btn" data-dbg-action="skip-intro">⏭ Skip Cutscene</button>
              <button type="button" class="dbg-btn dbg-btn--danger dbg-btn--full" data-dbg-action="time-distortion">⏱ 06:00 AM → 12:00 AM Distortion</button>
              <button type="button" class="dbg-btn" data-dbg-action="ballast-surge">⚡ Ballast Sparks</button>
              <button type="button" class="dbg-btn" data-dbg-action="flashlight-flicker">🔦 Beam Flicker</button>
              <button type="button" class="dbg-btn dbg-btn--accent" data-dbg-action="dash-flare">⚡ Flash Dash [SPACE]</button>
              <button type="button" class="dbg-btn" data-dbg-action="toggle-touch-preview">📱 Toggle Touch UI</button>
              <button type="button" class="dbg-btn dbg-btn--danger" data-dbg-action="low-hp">🩸 Low HP (20%)</button>
              <button type="button" class="dbg-btn dbg-btn--green" data-dbg-action="full-heal">💚 Full Heal</button>
              <button type="button" class="dbg-btn dbg-btn--full" data-dbg-action="test-toast">🔔 PA Intercom Toast + SFX</button>
            </div>
          </section>

          <section class="dbg-group">
            <h3 class="dbg-group-title">BACKROOMS EERIE LEVEL (ENV + BGM + SFX)</h3>
            <div class="dbg-eerie-row">
              <button type="button" class="dbg-eerie-btn is-active" data-dbg-action="set-eerie" data-level="0">L0</button>
              <button type="button" class="dbg-eerie-btn" data-dbg-action="set-eerie" data-level="1">L1</button>
              <button type="button" class="dbg-eerie-btn" data-dbg-action="set-eerie" data-level="2">L2</button>
              <button type="button" class="dbg-eerie-btn" data-dbg-action="set-eerie" data-level="3">L3</button>
              <button type="button" class="dbg-eerie-btn" data-dbg-action="set-eerie" data-level="4">L4</button>
            </div>
            <button type="button" class="dbg-btn dbg-btn--full" data-dbg-action="eerie-sfx">👻 Play Backrooms Ambience SFX</button>
          </section>

          <section class="dbg-group">
            <h3 class="dbg-group-title">CHESTS, FLANKING &amp; EVENTS</h3>
            <div class="dbg-btn-grid">
              <button type="button" class="dbg-btn dbg-btn--accent" data-dbg-action="spawn-chest">📦 Supply Chest</button>
              <button type="button" class="dbg-btn dbg-btn--accent" data-dbg-action="spawn-jackpot">👑 Jackpot Chest</button>
              <button type="button" class="dbg-btn dbg-btn--danger" data-dbg-action="trigger-fever">🔥 Trigger Fever</button>
              <button type="button" class="dbg-btn dbg-btn--accent" data-dbg-action="spawn-powerup" data-powerup="magnet">🧲 Drop Magnet</button>
              <button type="button" class="dbg-btn dbg-btn--accent" data-dbg-action="spawn-powerup" data-powerup="frenzy">⚡ Drop Frenzy</button>
              <button type="button" class="dbg-btn dbg-btn--full" data-dbg-action="open-draft">🎰 Open Upgrade Roulette</button>
              <button type="button" class="dbg-btn" data-dbg-action="spawn-behind" data-enemy="expired_can">🥫 Can (Behind)</button>
              <button type="button" class="dbg-btn" data-dbg-action="spawn-behind" data-enemy="spoiled_soda">🥤 Soda (Behind)</button>
              <button type="button" class="dbg-btn" data-dbg-action="spawn-behind" data-enemy="frozen_meal">🧊 Frozen Meal</button>
              <button type="button" class="dbg-btn" data-dbg-action="spawn-behind" data-enemy="weeping_mannequin">👁 Mannequin (Behind)</button>
              <button type="button" class="dbg-btn" data-dbg-action="spawn-behind" data-enemy="spill_spitter">🧪 Spitter (Behind)</button>
              <button type="button" class="dbg-btn" data-dbg-action="spawn-floor-mob">❄ Floor Mob</button>
              <button type="button" class="dbg-btn dbg-btn--danger" data-dbg-action="spawn-boss">👹 Mini-Boss</button>
              <button type="button" class="dbg-btn" data-dbg-action="spawn-portal">🌀 Spawn Portal</button>
              <button type="button" class="dbg-btn" data-dbg-action="next-floor">🪜 Next Floor</button>
              <button type="button" class="dbg-btn" data-dbg-action="advance-time">⏩ +20s Clock</button>
              <button type="button" class="dbg-btn" data-dbg-action="add-credits">💰 +100 cr</button>
              <button type="button" class="dbg-btn dbg-btn--full" data-dbg-action="add-stamps">★ +50 Shift Stamps</button>
              <button type="button" class="dbg-btn dbg-btn--full" data-dbg-action="goto-title">⌂ Return to Main Menu</button>
            </div>
          </section>
        </div>
      </div>
    `;

    this._toggleLabelEl = this.el.querySelector('[data-dbg-toggle-label]');
    this._phaseEl = this.el.querySelector('[data-dbg-phase]');
    this._eerieEl = this.el.querySelector('[data-dbg-eerie]');
    this._loopEl = this.el.querySelector('[data-dbg-loop]');
    this._chestsEl = this.el.querySelector('[data-dbg-chests]');
  }

  _toggleOpen() {
    this._open = !this._open;
    this.el.classList.toggle('is-open', this._open);
    if (this._toggleLabelEl) {
      this._toggleLabelEl.textContent = this._open ? 'DBG ›' : '‹ DBG';
    }
  }

  /**
   * Ensures the game is in live combat so combat-only animations/spawns work on a single click.
   */
  _ensureCombat() {
    const snap = this.runState.getSnapshot();
    if (snap.phase === 'title' || snap.phase === 'gameover') {
      const weaponId = snap.lastStarterWeaponId || 'cart';
      this.runState.startRun(weaponId);
      this.runState.skipIntro();
    } else if (snap.phase === 'intro') {
      this.runState.skipIntro();
    } else if (snap.phase === 'paused') {
      this.runState.resumeRun();
    }
  }

  _handleAction(action, dataset = {}) {
    const scene = this.getScene?.();

    if (action === 'toggle-sidebar') {
      this._toggleOpen();
      return;
    }

    if (action === 'play-intro') {
      const snap = this.runState.getSnapshot();
      const weaponId = snap.lastStarterWeaponId || 'cart';
      this.runState.startRun(weaponId);
      this._syncTelemetry();
      return;
    }

    if (action === 'skip-intro') {
      this.runState.skipIntro();
      this._syncTelemetry();
      return;
    }

    if (action === 'goto-title') {
      this.runState.resetToTitle();
      this._syncTelemetry();
      return;
    }

    if (action === 'add-stamps') {
      this.runState.debugAddStamps(50);
      this._syncTelemetry();
      return;
    }

    if (action === 'set-eerie') {
      const lvl = Number(dataset.level || 0);
      this._ensureCombat();
      this._eerieLevel = lvl;
      scene?.debugSetEerieLevel?.(lvl);
      this._syncTelemetry();
      return;
    }

    if (action === 'eerie-sfx') {
      scene?.debugPlayEerieAmbience?.();
      return;
    }

    // Combat-focused actions auto-enter combat cleanly if currently on title/intro
    this._ensureCombat();

    if (action === 'time-distortion') {
      scene?.debugTriggerTimeDistortion?.();
    } else if (action === 'ballast-surge') {
      scene?.debugTriggerBallastSurge?.();
    } else if (action === 'flashlight-flicker') {
      scene?.debugTriggerFlashlightFlicker?.();
    } else if (action === 'dash-flare') {
      scene?.triggerDashFlare?.();
    } else if (action === 'toggle-touch-preview') {
      this.bus.emit('ui:touch_preview_toggle');
    } else if (action === 'low-hp') {
      this.runState.debugSetHpRatio(0.2);
    } else if (action === 'full-heal') {
      this.runState.debugSetHpRatio(1.0);
    } else if (action === 'test-toast') {
      this.bus.emit(EVENTS.ALERT_TOAST, {
        title: 'PA TEST',
        message: 'Cleanup on Aisle 13 — check behind your flashlight beam.',
        tone: 'warning',
      });
    } else if (action === 'spawn-chest') {
      scene?.debugSpawnChest?.(false);
    } else if (action === 'spawn-jackpot') {
      scene?.debugSpawnChest?.(true);
    } else if (action === 'trigger-fever') {
      scene?.debugTriggerFever?.();
    } else if (action === 'spawn-powerup') {
      scene?.debugSpawnPowerup?.(dataset.powerup || 'magnet');
    } else if (action === 'open-draft') {
      this.runState.triggerDebugDraft('level_up');
    } else if (action === 'spawn-behind') {
      scene?.debugSpawnBehindPlayer?.(dataset.enemy || 'expired_can');
    } else if (action === 'spawn-floor-mob') {
      const floorId = this.runState.getSnapshot().floorId;
      const mobId =
        floorId === 'cold_storage'
          ? 'frost_crawler'
          : floorId === 'stockroom'
            ? 'pallet_hauler'
            : floorId === 'deli_bakery'
              ? 'grease_fiend'
              : floorId === 'wet_produce'
                ? 'wet_slinker'
                : floorId === 'checkout_concourse'
                  ? 'receipt_wraith'
                  : 'weeping_mannequin';
      scene?.debugSpawnBehindPlayer?.(mobId);
    } else if (action === 'spawn-boss') {
      scene?.debugSpawnBoss?.('boss_pallet_golem');
    } else if (action === 'spawn-portal') {
      scene?.debugSpawnPortal?.();
    } else if (action === 'next-floor') {
      scene?.debugEnterPortal?.();
    } else if (action === 'advance-time') {
      scene?.debugAdvanceCombatTime?.(20);
    } else if (action === 'add-credits') {
      this.runState.debugAddCredits(100);
    }

    this._syncTelemetry();
  }

  _syncTelemetry() {
    const snap = this.runState.getSnapshot();
    const arena = this.getScene?.()?.getDebugSnapshot?.();
    const eerie = arena?.eerieLevel ?? this._eerieLevel ?? 0;
    const loopNum = (arena?.timeLoopCount ?? this._timeLoopCount ?? 0) + 1;
    const chests = arena?.supplyChestsCount ?? 0;

    if (this._phaseEl) this._phaseEl.textContent = snap.phase || 'title';
    if (this._eerieEl) this._eerieEl.textContent = `L${eerie}`;
    if (this._loopEl) this._loopEl.textContent = `#${loopNum}`;
    if (this._chestsEl) this._chestsEl.textContent = String(chests);

    const eerieBtns = this.el.querySelectorAll('.dbg-eerie-btn');
    for (const btn of eerieBtns) {
      btn.classList.toggle('is-active', Number(btn.dataset.level) === eerie);
    }
  }

  destroy() {
    for (const unsub of this._unsubs) {
      unsub();
    }
    this._unsubs = [];
    this.el.removeEventListener('click', this._onClick);
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown);
    }
    this.el.remove();
  }
}
