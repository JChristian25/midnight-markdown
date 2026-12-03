import {
  COMBO_CONFIG,
  DASH_FLARE_CONFIG,
  DRAFT_CONFIG,
  HUD_ICONS,
  RARITY_CONFIG,
  SKILLS,
  SKILL_IDS,
  SKILL_SPRITES,
  STORE_FLOORS,
  WEAPON_SPRITES,
  formatTime,
  getWeaponDamage,
  getWeaponDisplayName,
} from '../config/catalog.js';
import { EVENTS } from '../state/events.js';
import { canHandleShortcut } from './shared/uiNavigation.js';
import { escapeHtml } from './shared/uiHelpers.js';

const SHIFT_CYCLE_SEC = 108;

/**
 * Converts combat seconds within the current 6-hour shift cycle into a 12:00 AM -> 05:59 AM display string.
 */
function formatShiftClock(combatTimeSec, loopCount = 0) {
  const cycleSec = Math.max(0, Number(combatTimeSec || 0) - loopCount * SHIFT_CYCLE_SEC);
  const progress = Math.max(0, Math.min(0.998, cycleSec / SHIFT_CYCLE_SEC));
  const totalMins = Math.min(359, Math.floor(progress * 360));
  const rawHour = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  const displayHour = rawHour === 0 ? 12 : rawHour;
  return `${String(displayHour).padStart(2, '0')}:${String(mins).padStart(2, '0')} AM`;
}

const SKILL_SHORT_CODES = {
  express_lane: 'SPD',
  thick_apron: 'APR',
  overtime_espresso: 'HASTE',
  barcode_overclock: 'DMG',
  clearance_shockwave: 'PULSE',
  heavy_bumper: 'FORCE',
};

/**
 * Renders the live continuous-survival HUD styled as physical supermarket hardware:
 * Shift Clock & Floor Tag Badge, HP & XP Name-Badge, Center Mini-Boss Warning & Portal
 * Banner, Register LED Credits, SPIN (40 cr) quick-action button, up to 4 Gear Tiles,
 * Skill Chips, BGM & SFX audio toggles, PA intercom toasts, and cinematic Intro Skip pill.
 */
export class HudOverlay {
  /**
   * @param {{ root: HTMLElement, runState: import('../state/runState.js').RunState, bus: import('../state/events.js').EventBus }} options
   */
  constructor({ root, runState, bus }) {
    this.root = root;
    this.runState = runState;
    this.bus = bus;

    this.el = document.createElement('div');
    this.el.className = 'hud-shell';
    this.el.dataset.screen = 'hud';
    this._buildShell();

    this._lastLoadoutKey = '';
    this._lastBuffsKey = '';
    this._lastSfxMuted = null;
    this._lastBgmMuted = null;
    this._radarUserToggled = false;
    this._radarCollapsed = this._shouldDefaultCollapseRadar();
    this._radarBox?.classList.toggle('is-collapsed', this._radarCollapsed);
    this._radarToggleBtn?.setAttribute('aria-expanded', String(!this._radarCollapsed));
    this._lastRadarData = null;
    this._toastTimers = new Set();
    this._timeLoopCount = 0;
    this._eerieLevel = 0;
    this._dashCooldownMs = 0;
    this._dashCooldownMaxMs = DASH_FLARE_CONFIG.cooldownMs;
    this._anomalyTimerIds = new Set();

    this._onSfxClick = () => {
      this.runState.toggleSfx();
    };
    this._onBgmClick = () => {
      this.runState.toggleBgm();
    };
    this._onSpinClick = () => {
      if (!this._spinBtn.disabled) {
        this.bus.emit(EVENTS.MANUAL_SPIN_REQUESTED);
      }
    };
    this._onDashClick = () => {
      if (this._dashCooldownMs <= 0) {
        this.bus.emit(EVENTS.DASH_FLARE_REQUESTED);
      }
    };
    this._onSkipIntroClick = () => {
      this.runState.skipIntro();
    };
    this._onPauseClick = () => {
      this.runState.togglePause();
    };
    this._onWorldAction = (event) => {
      const route = event.target.closest('[data-floor-route]');
      if (route) this.runState.chooseFloorRoute(route.dataset.floorRoute);
      if (event.target.closest('[data-world-action]')) this.runState.useWorldInteraction();
    };
    this.el.addEventListener('click', this._onWorldAction);
    this._onRadarToggleClick = () => {
      this._toggleRadar();
    };
    this._onMapKeyDown = (event) => {
      if (!canHandleShortcut(event, this.el) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (this.runState.phase === 'combat' && (event.key === '1' || event.key === '2')) {
        const choice = [...this.el.querySelectorAll('[data-floor-route]')][Number(event.key) - 1];
        if (choice) {
          event.preventDefault();
          choice.click();
          return;
        }
      }
      if (event.key === 'm' || event.key === 'M') {
        const phase = this.runState.getSnapshot().phase;
        if (phase === 'combat') {
          this._toggleRadar();
        }
      }
    };

    this._sfxBtn.addEventListener('click', this._onSfxClick);
    this._bgmBtn.addEventListener('click', this._onBgmClick);
    this._spinBtn.addEventListener('click', this._onSpinClick);
    this._dashPill?.addEventListener('click', this._onDashClick);
    this._skipIntroBtn.addEventListener('click', this._onSkipIntroClick);
    this._pauseBtn.addEventListener('click', this._onPauseClick);
    this._radarToggleBtn?.addEventListener('click', this._onRadarToggleClick);
    this._onWindowResize = () => {
      if (this._radarUserToggled) return;
      const shouldCollapse = this._shouldDefaultCollapseRadar();
      if (shouldCollapse !== this._radarCollapsed) {
        this._radarCollapsed = shouldCollapse;
        this._radarBox?.classList.toggle('is-collapsed', this._radarCollapsed);
        this._radarToggleBtn?.setAttribute('aria-expanded', String(!this._radarCollapsed));
        if (!this._radarCollapsed && this._lastRadarData) {
          this._drawMinimap(this._lastRadarData);
        }
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onMapKeyDown);
      window.addEventListener('resize', this._onWindowResize);
    }

    this._unsubs = [
      this.bus.on(EVENTS.STATE_CHANGED, (state) => {
        this.render(state);
      }),
      this.bus.on(EVENTS.FLOOR_CHANGED, () => {
        this._clearToasts();
      }),
      this.bus.on(EVENTS.ALERT_TOAST, (payload) => {
        this.showToast(payload);
      }),
      this.bus.on(EVENTS.RADAR_UPDATE, (payload) => {
        this._lastRadarData = payload;
        this._drawMinimap(payload);
      }),
      this.bus.on(EVENTS.INTRO_STARTED, () => {
        this._updateIntroCinema({
          phase: 'arrival',
          camLabel: 'CAM-01 // PUREGOLD ENTRANCE',
          exteriorVisible: true,
          doorOpen: false,
          clockText: '11:58:42 PM',
          speaker: 'CLERK',
          line: 'Puregold Branch #13... still open just before midnight.',
          alert: false,
        });
      }),
      this.bus.on(EVENTS.INTRO_BEAT, (payload) => {
        this._updateIntroCinema(payload);
      }),
      this.bus.on(EVENTS.WAVE_TICK, (payload) => {
        if (typeof payload?.timeLoopCount === 'number') {
          this._timeLoopCount = payload.timeLoopCount;
        }
        if (typeof payload?.eerieLevel === 'number') {
          this._setEerieLevel(payload.eerieLevel);
        }
        if (typeof payload?.dashCooldownMs === 'number') {
          this._dashCooldownMs = Math.max(0, payload.dashCooldownMs);
        }
        if (typeof payload?.dashCooldownMaxMs === 'number' && payload.dashCooldownMaxMs > 0) {
          this._dashCooldownMaxMs = payload.dashCooldownMaxMs;
        }
        this._syncDashPill();
      }),
      this.bus.on(EVENTS.DASH_FLARE_TRIGGERED, (payload) => {
        const cd = Number(payload?.cooldownMs) || DASH_FLARE_CONFIG.cooldownMs;
        this._dashCooldownMaxMs = Math.max(1, cd);
        this._dashCooldownMs = cd;
        this._syncDashPill();
      }),
      this.bus.on(EVENTS.EERIE_UPDATED, (payload) => {
        if (typeof payload?.loopCount === 'number') {
          this._timeLoopCount = payload.loopCount;
        }
        this._setEerieLevel(payload?.eerieLevel ?? 0);
      }),
      this.bus.on(EVENTS.TIME_DISTORTION, (payload) => {
        this._timeLoopCount = Math.max(1, (payload?.loopNumber || 2) - 1);
        this._triggerTimeDistortionOverlay(payload?.loopNumber || 2);
      }),
      this.bus.on(EVENTS.COMBO_UPDATED, (payload) => {
        this._updateComboHud(payload);
      }),
      this.bus.on(EVENTS.FEVER_TRIGGERED, (payload) => {
        this._updateComboHud({
          comboCount: payload?.comboCount ?? 35,
          feverActive: true,
          feverTimerMs: payload?.durationMs ?? COMBO_CONFIG.feverDurationMs,
          feverDurationMs: payload?.durationMs ?? COMBO_CONFIG.feverDurationMs,
        });
      }),
      this.bus.on(EVENTS.START_NEW_RUN, () => {
        this._timeLoopCount = 0;
        this._dashCooldownMs = 0;
        this._dashCooldownMaxMs = DASH_FLARE_CONFIG.cooldownMs;
        this._setEerieLevel(0);
        this._clearTimeAnomaly();
        this._syncDashPill();
        this._resetComboHud();
      }),
      this.bus.on(EVENTS.RESET_TO_TITLE, () => {
        this._timeLoopCount = 0;
        this._dashCooldownMs = 0;
        this._dashCooldownMaxMs = DASH_FLARE_CONFIG.cooldownMs;
        this._setEerieLevel(0);
        this._clearTimeAnomaly();
        this._syncDashPill();
        this._resetComboHud();
      }),
    ];

    this.render(this.runState.getSnapshot());
  }

  /**
   * Builds persistent HUD DOM nodes once so 60fps combat ticks only mutate text/styles in place.
   */
  _buildShell() {
    this.el.innerHTML = `
      <div class="hud-eerie-veil" data-hud-eerie-veil aria-hidden="true"></div>
      <div class="hud-low-hp-vignette" data-testid="low-hp-vignette" aria-hidden="true"></div>
      <div class="hud-fever-aura" data-hud-fever-aura aria-hidden="true"></div>

      <div class="hud-time-anomaly" data-hud-time-anomaly hidden aria-live="assertive">
        <div class="hud-anomaly-slashes" aria-hidden="true">
          <span class="hud-anomaly-slash hud-anomaly-slash--1"></span>
          <span class="hud-anomaly-slash hud-anomaly-slash--2"></span>
        </div>
        <div class="hud-anomaly-cluster">
          <div class="hud-anomaly-spine" aria-hidden="true">
            <span data-hud-anomaly-spine-text>ANOMALY</span>
          </div>
          <div class="hud-anomaly-card">
            <span class="hud-anomaly-kicker" data-hud-anomaly-kicker>06:00 AM REACHED</span>
            <div class="hud-anomaly-clock" data-hud-anomaly-clock>06:00 AM</div>
            <span class="hud-anomaly-sub" data-hud-anomaly-sub>TIME DILATING...</span>
          </div>
        </div>
      </div>

      <div class="hud-topbar" data-hud-topbar>
        <div class="hud-group hud-group--left">
          <div class="hud-namebadge" data-hud-badge role="group" aria-label="Shift status">
            <div class="hud-namebadge-top" data-hud-floor-header>
              <span class="hud-floor-badge" data-testid="hud-floor-badge">1F • MAIN MARKET</span>
              <span class="hud-shift-clock" data-testid="hud-combat-time" title="Survive until 06:00 AM">12:00 AM</span>
            </div>
            <div class="hud-shift-goal-row" data-hud-goal-row>
              <span class="hud-shift-goal-label" data-hud-goal-label>GOAL 06:00 AM</span>
              <span class="hud-threat-badge" data-testid="hud-threat" title="Adaptive Difficulty Multiplier (Time + In-Run Build + Permanent Perks)">THREAT 1.00×</span>
              <span class="hud-shift-elapsed" data-hud-elapsed title="Elapsed shift time">00:00</span>
            </div>

            <div class="hud-hp-body">
              <div class="hud-stat-row">
                <span class="hud-stat-kicker">HP</span>
                <div class="hud-hp-track">
                  <div class="hud-hp-fill" data-hud-hp-fill></div>
                  <div class="hud-hp-segments" aria-hidden="true"></div>
                </div>
                <span class="hud-hp-led" data-testid="hud-hp">100 / 100</span>
              </div>

              <div class="hud-stat-row hud-stat-row--xp">
                <span class="hud-lvl-badge" data-testid="hud-level">LVL 1</span>
                <div class="hud-xp-track">
                  <div class="hud-xp-fill" data-hud-xp-fill></div>
                </div>
                <span class="hud-xp-readout" data-testid="hud-xp">0/45</span>
              </div>
            </div>
          </div>
          <div class="hud-combo-meter" data-testid="hud-combo-meter" hidden>
            <img class="hud-combo-icon" src="${HUD_ICONS.combo}" alt="" aria-hidden="true" />
            <div class="hud-combo-info">
              <div class="hud-combo-top">
                <strong class="hud-combo-count" data-hud-combo-count>×0</strong>
                <span class="hud-combo-tier" data-hud-combo-tier>STREAK</span>
              </div>
              <div class="hud-combo-track">
                <div class="hud-combo-bar" data-hud-combo-bar></div>
              </div>
            </div>
          </div>
        </div>

        <div class="hud-center-stack">
          <div class="hud-boss-banner" data-testid="boss-hp-bar" hidden>
            <div class="hud-boss-top">
              <span class="hud-boss-warn">MINI-BOSS</span>
              <span class="hud-boss-name" data-hud-boss-name>Pallet Golem</span>
              <span class="hud-boss-tagline" data-hud-boss-tagline>BULK WAREHOUSE BRUTE</span>
              <span class="hud-boss-hp-num" data-hud-boss-hp>540 / 540</span>
            </div>
            <div class="hud-boss-track">
              <div class="hud-boss-fill" data-hud-boss-fill></div>
              <div class="hud-hp-segments" aria-hidden="true"></div>
            </div>
          </div>

          <div class="hud-portal-pill" data-testid="hud-portal-badge" hidden>
            <img class="hud-portal-icon" src="/assets/sprites/portal_stairs.png" alt="" aria-hidden="true" />
            <span class="hud-portal-text" data-hud-portal-text>ESCALATOR OPEN</span>
          </div>

          <section class="hud-objective" data-hud-objective aria-label="Shift objective" hidden>
            <div class="hud-objective-heading">
              <strong data-hud-objective-title></strong>
              <span data-hud-objective-state></span>
            </div>
            <p data-hud-objective-detail></p>
            <span class="hud-objective-reward" data-hud-objective-reward hidden></span>
            <div class="hud-objective-progress" data-hud-objective-progress hidden>
              <progress value="0" max="1" aria-label="Work order progress"></progress>
              <span data-hud-objective-count></span>
              <span data-hud-objective-time></span>
            </div>
          </section>
        </div>

        <div class="hud-group hud-group--right">
          <div class="hud-right-top">
            <div class="hud-led-box">
              <img class="hud-led-icon" src="${HUD_ICONS.credits}" alt="" aria-hidden="true" />
              <span class="hud-led-kicker">CR</span>
              <span class="hud-led-val" data-testid="hud-credits">0 cr</span>
            </div>

            <button
              type="button"
              class="tk-btn tk-btn--yellow hud-spin-btn"
              data-testid="hud-spin-btn"
              title="Spend ${DRAFT_CONFIG.manualSpinCost} cr for a Checkout Roulette Spin"
            >
              SPIN (${DRAFT_CONFIG.manualSpinCost} cr)
            </button>

            <div class="hud-gear-row" data-hud-loadout></div>

            <div class="hud-audio-pair">
              <button
                type="button"
                class="hud-bgm-btn"
                data-action="toggle-bgm"
                data-testid="bgm-toggle"
                aria-pressed="false"
                aria-label="Toggle Background Music"
                title="Toggle Background Music"
              >
                <span class="hud-bgm-note" aria-hidden="true">♫</span>
                <span class="hud-sfx-label" data-hud-bgm-label>BGM</span>
              </button>

              <button
                type="button"
                class="hud-sfx-btn"
                data-action="toggle-sfx"
                data-testid="sfx-toggle"
                aria-pressed="false"
                aria-label="Toggle Sound Effects"
                title="Toggle Sound Effects"
              >
                <img
                  class="hud-sfx-icon"
                  src="/assets/sprites/icon_audio_on.png"
                  alt="Audio On"
                  data-hud-sfx-icon
                />
                <span class="hud-sfx-label" data-hud-sfx-label>ON</span>
              </button>

              <button
                type="button"
                class="hud-pause-btn"
                data-action="pause-run"
                data-testid="hud-pause-btn"
                aria-label="Pause Game (ESC)"
                title="Pause Shift [ESC]"
              >
                <span class="hud-pause-bars" aria-hidden="true">||</span>
                <span class="hud-sfx-label">Pause</span>
              </button>
            </div>
          </div>

          <div class="hud-buffs-row" data-hud-buffs></div>
        </div>
      </div>

      <div class="hud-world-actions" data-hud-world-actions hidden></div>
      <div class="hud-toast-stack" data-hud-toasts aria-live="polite"></div>

      <button
        type="button"
        class="hud-dash-pill is-ready"
        data-action="dash-flare"
        data-testid="hud-dash-pill"
        title="Emergency Flash Dash & Strobe Flare [SPACE or SHIFT]"
        hidden
      >
        <span class="hud-dash-fill" data-hud-dash-fill></span>
        <img class="hud-dash-icon-img" src="${HUD_ICONS.flashDash}" alt="" aria-hidden="true" />
        <span class="hud-dash-label" data-hud-dash-label>FLASH DASH [SPACE]</span>
      </button>

      <section class="hud-radar-box" data-testid="hud-minimap" aria-label="Store Radar Map">
        <header class="hud-radar-head">
          <span class="hud-radar-title">
            <span class="hud-radar-dot" aria-hidden="true"></span>
            AISLE MAP
          </span>
          <div class="hud-radar-controls">
            <span class="hud-radar-floor" data-hud-radar-floor>F1</span>
            <button
              type="button"
              class="hud-radar-toggle"
              data-action="toggle-map"
              data-testid="hud-map-toggle"
              title="Toggle Store Radar Map [M]"
              aria-expanded="false"
            >
              Map
            </button>
          </div>
        </header>
        <div class="hud-radar-screen">
          <canvas
            class="hud-radar-canvas"
            width="184"
            height="132"
            data-hud-radar-canvas
          ></canvas>
          <div class="hud-radar-legend" aria-hidden="true">
            <span class="hud-radar-key"><i style="--k:#fef08a"></i>You</span>
            <span class="hud-radar-key"><i style="--k:#a3e635"></i>Mob</span>
            <span class="hud-radar-key"><i style="--k:#facc15"></i>Chest</span>
            <span class="hud-radar-key"><i style="--k:#38bdf8"></i>Exit</span>
            <span class="hud-radar-key"><i style="--k:#f59e0b"></i>Boss</span>
          </div>
        </div>
      </section>

      <div class="hud-cinema" data-hud-cinema hidden aria-live="polite">
        <div class="hud-cinema-exterior" data-hud-cinema-exterior data-testid="hud-cinema-exterior" hidden>
          <div class="hud-ext-backdrop" aria-hidden="true"></div>
          <div class="hud-ext-door-glow" aria-hidden="true"></div>
          <div class="hud-ext-rain" aria-hidden="true"></div>
          <div class="hud-ext-walker" aria-hidden="true">
            <img class="hud-ext-walker-sprite" src="/assets/sprites/clerk_cart.png" alt="" />
          </div>
          <div class="hud-ext-location-tag" aria-hidden="true">
            <span class="hud-ext-brand">PUREGOLD</span>
            <span class="hud-ext-branch">BRANCH #13 · 11:58 PM</span>
          </div>
          <div class="hud-ext-vignette" aria-hidden="true"></div>
        </div>
        <div class="hud-cinema-scan" aria-hidden="true"></div>
        <div class="hud-cinema-bar hud-cinema-bar--top">
          <div class="hud-cinema-cctv">
            <span class="hud-cinema-rec"><i aria-hidden="true"></i>REC</span>
            <span class="hud-cinema-cam" data-hud-cinema-cam>CAM-01 // PUREGOLD ENTRANCE</span>
          </div>
          <span class="hud-cinema-clock" data-hud-cinema-clock>11:58:42 PM</span>
        </div>
        <div class="hud-cinema-bar hud-cinema-bar--bottom">
          <div class="hud-cinema-dialogue" data-hud-cinema-dialogue>
            <span class="hud-cinema-speaker" data-hud-cinema-speaker>CLERK</span>
            <p class="hud-cinema-line" data-hud-cinema-line></p>
          </div>
        </div>
      </div>

      <button
        type="button"
        class="tk-btn tk-btn--paper hud-intro-skip"
        data-action="skip-intro"
        data-testid="skip-intro-btn"
        hidden
      >
        Skip Cutscene [SPACE]
      </button>
    `;

    this._eerieVeil = this.el.querySelector('[data-hud-eerie-veil]');
    this._lowHpVignette = this.el.querySelector('[data-testid="low-hp-vignette"]');
    this._feverAuraEl = this.el.querySelector('[data-hud-fever-aura]');
    this._comboMeterEl = this.el.querySelector('[data-testid="hud-combo-meter"]');
    this._comboCountEl = this.el.querySelector('[data-hud-combo-count]');
    this._comboTierEl = this.el.querySelector('[data-hud-combo-tier]');
    this._comboBarEl = this.el.querySelector('[data-hud-combo-bar]');
    this._anomalyEl = this.el.querySelector('[data-hud-time-anomaly]');
    this._anomalySpineEl = this.el.querySelector('[data-hud-anomaly-spine-text]');
    this._anomalyKickerEl = this.el.querySelector('[data-hud-anomaly-kicker]');
    this._anomalyClockEl = this.el.querySelector('[data-hud-anomaly-clock]');
    this._anomalySubEl = this.el.querySelector('[data-hud-anomaly-sub]');
    this._topbarEl = this.el.querySelector('[data-hud-topbar]');
    this._badgeEl = this.el.querySelector('[data-hud-badge]');
    this._floorBadgeEl = this.el.querySelector('[data-testid="hud-floor-badge"]');
    this._threatBadgeEl = this.el.querySelector('[data-testid="hud-threat"]');
    this._combatTimeEl = this.el.querySelector('[data-testid="hud-combat-time"]');
    this._goalLabelEl = this.el.querySelector('[data-hud-goal-label]');
    this._elapsedEl = this.el.querySelector('[data-hud-elapsed]');
    this._hpText = this.el.querySelector('[data-testid="hud-hp"]');
    this._hpFill = this.el.querySelector('[data-hud-hp-fill]');
    this._lvlEl = this.el.querySelector('[data-testid="hud-level"]');
    this._xpFill = this.el.querySelector('[data-hud-xp-fill]');
    this._xpText = this.el.querySelector('[data-testid="hud-xp"]');

    this._bossBanner = this.el.querySelector('[data-testid="boss-hp-bar"]');
    this._bossNameEl = this.el.querySelector('[data-hud-boss-name]');
    this._bossTaglineEl = this.el.querySelector('[data-hud-boss-tagline]');
    this._bossHpNumEl = this.el.querySelector('[data-hud-boss-hp]');
    this._bossFill = this.el.querySelector('[data-hud-boss-fill]');

    this._portalBadge = this.el.querySelector('[data-testid="hud-portal-badge"]');
    this._portalTextEl = this.el.querySelector('[data-hud-portal-text]');

    this._creditsEl = this.el.querySelector('[data-testid="hud-credits"]');
    this._spinBtn = this.el.querySelector('[data-testid="hud-spin-btn"]');
    this._loadoutEl = this.el.querySelector('[data-hud-loadout]');
    this._buffsEl = this.el.querySelector('[data-hud-buffs]');
    this._bgmBtn = this.el.querySelector('[data-testid="bgm-toggle"]');
    this._bgmLabel = this.el.querySelector('[data-hud-bgm-label]');
    this._sfxBtn = this.el.querySelector('[data-testid="sfx-toggle"]');
    this._sfxIcon = this.el.querySelector('[data-hud-sfx-icon]');
    this._sfxLabel = this.el.querySelector('[data-hud-sfx-label]');
    this._pauseBtn = this.el.querySelector('[data-testid="hud-pause-btn"]');
    this._toastStack = this.el.querySelector('[data-hud-toasts]');
    this._dashPill = this.el.querySelector('[data-testid="hud-dash-pill"]');
    this._dashFillEl = this.el.querySelector('[data-hud-dash-fill]');
    this._dashLabelEl = this.el.querySelector('[data-hud-dash-label]');
    this._radarBox = this.el.querySelector('[data-testid="hud-minimap"]');
    this._radarFloorEl = this.el.querySelector('[data-hud-radar-floor]');
    this._worldActions = this.el.querySelector('[data-hud-world-actions]');
    this._objective = this.el.querySelector('[data-hud-objective]');
    this._objectiveTitle = this.el.querySelector('[data-hud-objective-title]');
    this._objectiveState = this.el.querySelector('[data-hud-objective-state]');
    this._objectiveDetail = this.el.querySelector('[data-hud-objective-detail]');
    this._objectiveReward = this.el.querySelector('[data-hud-objective-reward]');
    this._objectiveProgress = this.el.querySelector('[data-hud-objective-progress]');
    this._objectiveMeter = this._objectiveProgress.querySelector('progress');
    this._objectiveCount = this.el.querySelector('[data-hud-objective-count]');
    this._objectiveTime = this.el.querySelector('[data-hud-objective-time]');
    this._radarToggleBtn = this.el.querySelector('[data-testid="hud-map-toggle"]');
    this._radarCanvas = this.el.querySelector('[data-hud-radar-canvas]');
    this._radarCtx = this._radarCanvas ? this._radarCanvas.getContext('2d') : null;
    this._cinemaEl = this.el.querySelector('[data-hud-cinema]');
    this._cinemaExteriorEl = this.el.querySelector('[data-hud-cinema-exterior]');
    this._cinemaCamEl = this.el.querySelector('[data-hud-cinema-cam]');
    this._cinemaClockEl = this.el.querySelector('[data-hud-cinema-clock]');
    this._cinemaDialogueEl = this.el.querySelector('[data-hud-cinema-dialogue]');
    this._cinemaSpeakerEl = this.el.querySelector('[data-hud-cinema-speaker]');
    this._cinemaLineEl = this.el.querySelector('[data-hud-cinema-line]');
    this._skipIntroBtn = this.el.querySelector('[data-testid="skip-intro-btn"]');
  }

  /**
   * Updates the cinematic letterbox CCTV timestamp & dialogue subtitle strip during the opening cutscene.
   */
  _updateIntroCinema(payload = {}) {
    if (!this._cinemaEl) return;
    if (payload.camLabel && this._cinemaCamEl) {
      this._cinemaCamEl.textContent = payload.camLabel;
    }
    if (payload.clockText && this._cinemaClockEl) {
      this._cinemaClockEl.textContent = payload.clockText;
    }
    if (payload.speaker && this._cinemaSpeakerEl) {
      this._cinemaSpeakerEl.textContent = payload.speaker;
    }
    if (typeof payload.line === 'string' && this._cinemaLineEl) {
      if (this._cinemaLineEl.textContent !== payload.line) {
        this._cinemaLineEl.textContent = payload.line;
        this._cinemaDialogueEl?.classList.remove('is-pop');
        // Reflow to replay subtle line entrance animation
        void this._cinemaDialogueEl?.offsetWidth;
        this._cinemaDialogueEl?.classList.add('is-pop');
      }
    }
    const isArrival = payload.phase === 'arrival' || Boolean(payload.exteriorVisible);
    const showExt =
      typeof payload.exteriorVisible === 'boolean' ? payload.exteriorVisible : isArrival;
    if (this._cinemaExteriorEl) {
      this._cinemaExteriorEl.hidden = !showExt;
      this._cinemaExteriorEl.classList.toggle('is-active', showExt);
      this._cinemaExteriorEl.classList.toggle('is-door-open', Boolean(payload.doorOpen));
    }
    const isAlert = Boolean(payload.alert);
    this._cinemaEl.classList.toggle('is-alert', isAlert);
    this._cinemaEl.dataset.beatPhase = payload.phase || 'closing';
  }

  /**
   * Displays a PA intercom alert banner and fades it out after 3.2s.
   * Visible during intro announcements as well as active combat and draft phases.
   * @param {string | { message?: string, text?: string, title?: string, tone?: string, variant?: string }} payload
   */
  showToast(payload) {
    const state = this.runState.getSnapshot();
    if (
      state.phase !== 'intro' &&
      state.phase !== 'combat' &&
      state.phase !== 'draft'
    ) {
      return;
    }

    const message =
      typeof payload === 'string'
        ? payload
        : payload?.message || payload?.text || payload?.title || '';
    if (!message) return;

    const toast = document.createElement('div');
    const tone = typeof payload === 'object' ? payload?.tone || payload?.variant : '';
    const toneClass =
      tone === 'danger' || tone === 'crimson'
        ? ' is-danger'
        : tone === 'info' || tone === 'cyan'
          ? ' is-info'
          : '';
    toast.className = `hud-toast${toneClass}`;

    const prefix = document.createElement('span');
    prefix.className = 'hud-toast-tag';
    prefix.textContent = 'PA INTERCOM';
    const copy = document.createElement('span');
    copy.textContent = message;
    toast.append(prefix, copy);

    // Replace previous alert cleanly so overlapping boss/portal toasts stay crisp
    this._clearToasts();
    this._toastStack.appendChild(toast);

    const fadeTimer = setTimeout(() => {
      this._toastTimers.delete(fadeTimer);
      toast.classList.add('is-fading');
    }, 2800);

    const removeTimer = setTimeout(() => {
      this._toastTimers.delete(removeTimer);
      toast.remove();
    }, 3200);

    this._toastTimers.add(fadeTimer);
    this._toastTimers.add(removeTimer);
  }

  /**
   * Clears any pending toast animations/timers when exiting a run or changing floors.
   */
  _clearToasts() {
    for (const timerId of this._toastTimers) {
      clearTimeout(timerId);
    }
    this._toastTimers.clear();
    this._toastStack.innerHTML = '';
  }

  /**
   * Updates compact framed square gear slots (up to 4 weapons) only when loadout or damageMult changes.
   */
  _renderLoadout(weapons, damageMultiplier = 1) {
    const dmgKey = Number(damageMultiplier || 1).toFixed(2);
    const key =
      weapons.map((w) => `${w.id}:${w.tier}:${w.rarity}`).join('|') + `@${dmgKey}`;
    if (key === this._lastLoadoutKey) return;
    this._lastLoadoutKey = key;

    this._loadoutEl.innerHTML = weapons
      .map((weapon) => {
        const rarityCfg = RARITY_CONFIG[weapon.rarity] || RARITY_CONFIG.common;
        const isRare = weapon.rarity === 'rare';
        const isRelic = (weapon.tier || 1) >= 3;
        const dmg = Math.round(getWeaponDamage(weapon) * (damageMultiplier || 1));
        const name = getWeaponDisplayName(weapon);
        const spriteSrc = WEAPON_SPRITES[weapon.id] || WEAPON_SPRITES.cart;
        const multLabel = `${rarityCfg.multiplier.toFixed(1)}×`;
        const tierLabel = isRelic ? 'T3 ★' : `T${weapon.tier}`;

        return `
          <div
            class="hud-gear-slot${isRare ? ' is-rare' : ''}${isRelic ? ' is-relic' : ''}"
            data-testid="hud-weapon-${weapon.id}"
            title="${name} · ${isRelic ? 'Tier 3 Relic' : `Tier ${weapon.tier}`} · ${rarityCfg.label} ${multLabel} · ${dmg} DMG"
          >
            <img class="hud-gear-sprite" src="${spriteSrc}" alt="${name}" />
            <span class="hud-gear-tier">${tierLabel}</span>
            <span class="hud-gear-mult${isRare ? ' is-rare' : ''}">${multLabel}</span>
            <span class="hud-gear-dmg">${dmg} DMG</span>
          </div>
        `;
      })
      .join('');
  }

  /**
   * Updates active skill stack chips across all 6 SKILL_IDS only when counts change.
   */
  _renderBuffs(buffs) {
    const key = SKILL_IDS.map((id) => `${id}:${buffs?.[id] ?? 0}`).join('|');
    if (key === this._lastBuffsKey) return;
    this._lastBuffsKey = key;

    const chips = [];
    for (const skillId of SKILL_IDS) {
      const stacks = buffs?.[skillId] ?? 0;
      if (stacks <= 0) continue;
      const def = SKILLS[skillId];
      const code = SKILL_SHORT_CODES[skillId] || def.badge;
      const iconSrc = SKILL_SPRITES[skillId] || '';
      const iconHtml = iconSrc
        ? `<img class="hud-buff-icon" src="${iconSrc}" alt="" aria-hidden="true" />`
        : '';
      chips.push(
        `<span class="hud-buff-chip" data-testid="hud-skill-${skillId}" title="${def.name}: ${def.description}">${iconHtml}<span>${code} ×${stacks}</span></span>`
      );
    }
    this._buffsEl.innerHTML = chips.join('');
  }

  /**
   * Updates the center-top mini-boss warning HP banner and escalator portal proximity pill.
   */
  _renderCenterAlerts(state) {
    const boss = state.activeBoss;
    if (boss) {
      const maxHp = Math.max(1, boss.maxHp || 1);
      const hp = Math.max(0, Math.ceil(boss.hp ?? maxHp));
      const pct = Math.max(0, Math.min(100, (boss.hp / maxHp) * 100));

      this._bossBanner.hidden = false;
      this._bossNameEl.textContent = boss.name || 'Mini-Boss';
      this._bossTaglineEl.textContent = boss.tagline || '';
      this._bossHpNumEl.textContent = `${hp} / ${maxHp}`;
      this._bossFill.style.width = `${pct}%`;
    } else {
      this._bossBanner.hidden = true;
    }

    const portal = state.activePortal;
    if (portal) {
      const targetFloor = portal.floorId ? STORE_FLOORS[portal.floorId] : null;
      const destLabel = targetFloor?.badgeLabel || portal.floorName || 'NEXT FLOOR';
      const timerSuffix =
        typeof portal.remainingSec === 'number'
          ? ` (${Math.ceil(portal.remainingSec)}s)`
          : '';
      this._portalBadge.hidden = false;
      this._portalBadge.classList.toggle('is-nearby', Boolean(portal.nearby));
      this._portalTextEl.textContent = portal.nearby
        ? `STEP ON ESCALATOR → ${destLabel}`
        : `ESCALATOR OPEN → ${destLabel}${timerSuffix}`;
    } else {
      this._portalBadge.hidden = true;
    }
  }

  _syncWorldActions(state) {
    const root = this._worldActions;
    if (!root) return;
    const choices = state.floorRoute?.choices;
    const interaction = state.worldInteraction;
    root.hidden = state.phase !== 'combat' || (!interaction && !choices?.length);
    if (root.hidden) return;
    const signature = JSON.stringify([choices, interaction?.label, interaction?.actionLabel, interaction?.ready]);
    if (signature === this._worldActionSignature) return;
    this._worldActionSignature = signature;
    const selected = document.activeElement?.dataset.floorRoute;
    const interactionFocused = document.activeElement?.hasAttribute('data-world-action');
    root.innerHTML = choices?.length > 0
      ? `<section aria-label="Choose a floor"><strong>Choose an escalator</strong>
        <div class="hud-floor-routes">${choices.map(({ floorId, title, description }, idx) =>
          `<button type="button" data-floor-route="${escapeHtml(floorId)}"><strong>${escapeHtml(title)}</strong>
            <span>${escapeHtml(description)}</span><kbd class="keyboard-hint">${idx + 1}</kbd>
          </button>`).join('')}</div></section>`
      : `<div class="hud-world-interaction"><span>${escapeHtml(interaction.label)}</span>
          <button type="button" data-world-action ${interaction.ready ? '' : 'disabled'}>
            ${escapeHtml(interaction.actionLabel)}
          </button></div>`;
    if (selected) {
      [...root.querySelectorAll('[data-floor-route]')].find((button) =>
        button.dataset.floorRoute === selected)?.focus({ preventScroll: true });
    } else if (interactionFocused) {
      root.querySelector('[data-world-action]:not(:disabled)')?.focus({ preventScroll: true });
    }
  }

  _syncObjective(state) {
    const order = state.workOrder;
    const openingObjective = state.floorId === 'main_market' && state.floorNumber === 1 &&
      !state.checkoutRewardClaimed && !state.activeBoss && !state.activePortal;
    this._objective.hidden = state.phase !== 'combat' ||
      Boolean(state.floorRoute?.choices?.length) || (!order && !openingObjective);
    if (this._objective.hidden) return;

    const status = order?.status || 'optional';
    const statusLabels = {
      optional: 'Optional',
      available: 'Accept at board',
      active: 'In progress',
      complete: 'Complete',
      failed: 'Incomplete',
    };
    const title = order?.title || 'Checkout breaker';
    const detail = order
      ? (status === 'complete' || status === 'failed' ? '' : order.description)
      : 'Freeze the mannequin in Checkout light, then power the escalators to earn a draft.';
    const reward = !order || status === 'failed' ? ''
      : status === 'available' ? `${order.rewardLabel} · ${order.remainingSec}s limit`
      : order.rewardLabel;
    const active = status === 'active';
    const signature = JSON.stringify([title, status, detail, reward]);
    if (signature !== this._objectiveSignature) {
      this._objectiveSignature = signature;
      this._objective.dataset.status = status;
      this._objectiveTitle.textContent = title;
      this._objectiveState.textContent = statusLabels[status];
      this._objectiveDetail.textContent = detail;
      this._objectiveDetail.hidden = !detail;
      this._objectiveReward.textContent = reward;
      this._objectiveReward.hidden = !reward;
      this._objectiveProgress.hidden = !active;
    }

    if (active) {
      const seconds = Math.ceil(order.remainingSec);
      this._objectiveMeter.max = order.target;
      this._objectiveMeter.value = order.progress;
      this._objectiveCount.textContent = `${order.progress}/${order.target}`;
      this._objectiveTime.textContent = `${seconds}s left`;
      this._objectiveProgress.classList.toggle('is-urgent', seconds <= 10);
    }
  }

  /**
   * Syncs HUD visibility, audio toggles, intro skip button, and metrics to RunState.
   */
  render(state = this.runState.getSnapshot()) {
    this._syncWorldActions(state);
    const isIntro =
      state.phase === 'intro' ||
      (state.phase === 'paused' && state.pausedFromPhase === 'intro');
    const isActiveOverlay =
      state.phase === 'combat' ||
      state.phase === 'draft' ||
      state.phase === 'paused';
    if (!isIntro && !isActiveOverlay) {
      this._resetVignette();
      this._resetComboHud();
      if (this._dashPill) {
        this._dashPill.hidden = true;
      }
      if (this._radarBox) {
        this._radarBox.hidden = true;
      }
      if (this._cinemaEl) {
        this._cinemaEl.hidden = true;
      }
      if (this.el.parentNode) {
        this._clearToasts();
        this.el.remove();
      }
      return;
    }

    if (!this.el.parentNode) {
      this.root.appendChild(this.el);
    }

    this.el.classList.toggle('is-intro', isIntro);
    this._topbarEl.hidden = isIntro;
    if (this._cinemaEl) {
      this._cinemaEl.hidden = !isIntro;
    }
    this._skipIntroBtn.hidden = !isIntro;
    if (this._dashPill) {
      this._dashPill.hidden = isIntro || state.phase !== 'combat';
    }
    if (this._radarBox) {
      this._radarBox.hidden = isIntro || state.phase === 'draft';
    }

    if (isIntro) {
      this._resetVignette();
      this._resetComboHud();
      return;
    }
    this._syncDashPill();
    this.el.classList.toggle('is-fever', Boolean(state.feverActive));
    this._feverAuraEl?.classList.toggle('is-active', Boolean(state.feverActive));

    const floorDef = STORE_FLOORS[state.floorId] || STORE_FLOORS.main_market;
    this._badgeEl.style.setProperty('--floor-accent', floorDef.accent);
    this._floorBadgeEl.textContent = state.floorBadge || floorDef.badgeLabel;
    this._combatTimeEl.textContent = formatShiftClock(
      state.combatTimeElapsed,
      this._timeLoopCount
    );
    this._combatTimeEl.classList.toggle('is-looped', this._timeLoopCount > 0);
    if (this._goalLabelEl) {
      this._goalLabelEl.textContent =
        this._timeLoopCount > 0
          ? `LOOP #${this._timeLoopCount + 1} · NO EXIT`
          : 'GOAL 06:00 AM';
      this._goalLabelEl.classList.toggle('is-looped', this._timeLoopCount > 0);
    }
    if (this._elapsedEl) {
      this._elapsedEl.textContent = formatTime(state.combatTimeElapsed);
    }

    const threatVal = Number(state.threatRating || 1);
    if (this._threatBadgeEl) {
      this._threatBadgeEl.textContent = `THREAT ${threatVal.toFixed(2)}×`;
      this._threatBadgeEl.classList.toggle('is-high', threatVal >= 1.5 && threatVal < 2.2);
      this._threatBadgeEl.classList.toggle('is-extreme', threatVal >= 2.2);
    }

    const hpDisplay = Math.max(0, Math.ceil(state.hp));
    const maxHp = Math.max(1, state.maxHp);
    const hpRatio = state.hp / maxHp;
    const hpPct = Math.max(0, Math.min(100, hpRatio * 100));

    this._hpText.textContent = `${hpDisplay} / ${state.maxHp}`;
    this._hpFill.style.width = `${hpPct}%`;
    this._hpFill.classList.toggle('is-low', hpPct <= 30);

    if (this._lowHpVignette) {
      if (state.phase === 'combat' && state.hp > 0 && hpRatio <= 0.4) {
        const severity = Math.max(0.25, Math.min(1, (0.4 - hpRatio) / 0.3));
        this._lowHpVignette.classList.add('is-active');
        this._lowHpVignette.classList.toggle('is-critical', hpRatio <= 0.22);
        this._lowHpVignette.style.setProperty('--low-hp-strength', severity.toFixed(3));
      } else {
        this._resetVignette();
      }
    }

    const xpToNext = Math.max(1, state.xpToNext || DRAFT_CONFIG.baseXpToLevel);
    const xpVal = Math.max(0, Math.floor(state.xp || 0));
    const xpPct = Math.max(0, Math.min(100, (xpVal / xpToNext) * 100));

    this._lvlEl.textContent = `LVL ${state.level || 1}`;
    this._xpFill.style.width = `${xpPct}%`;
    this._xpText.textContent = `${xpVal}/${xpToNext}`;

    this._creditsEl.textContent = `${state.credits} cr`;

    const canManualSpin =
      state.phase === 'combat' && state.credits >= DRAFT_CONFIG.manualSpinCost;
    this._spinBtn.disabled = !canManualSpin;
    this._spinBtn.classList.toggle('is-ready', canManualSpin);

    this._renderCenterAlerts(state);
    this._syncObjective(state);
    this._renderLoadout(state.weapons, state.damageMultiplier);
    this._renderBuffs(state.buffs);

    const isBgmMuted = Boolean(state.bgmMuted);
    if (this._lastBgmMuted !== isBgmMuted) {
      this._lastBgmMuted = isBgmMuted;
      this._bgmLabel.textContent = isBgmMuted ? 'OFF' : 'BGM';
      this._bgmBtn.classList.toggle('is-muted', isBgmMuted);
      this._bgmBtn.classList.toggle('is-active', !isBgmMuted);
      this._bgmBtn.setAttribute('aria-pressed', String(isBgmMuted));
      this._bgmBtn.title = isBgmMuted
        ? 'Unmute Background Music'
        : 'Mute Background Music';
    }

    const isSfxMuted = Boolean(state.sfxMuted);
    if (this._lastSfxMuted !== isSfxMuted) {
      this._lastSfxMuted = isSfxMuted;
      this._sfxIcon.src = isSfxMuted
        ? '/assets/sprites/icon_audio_off.png'
        : '/assets/sprites/icon_audio_on.png';
      this._sfxIcon.alt = isSfxMuted ? 'Audio Muted' : 'Audio On';
      this._sfxLabel.textContent = isSfxMuted ? 'OFF' : 'ON';
      this._sfxBtn.classList.toggle('is-muted', isSfxMuted);
      this._sfxBtn.setAttribute('aria-pressed', String(isSfxMuted));
    }
  }

  _syncDashPill() {
    if (!this._dashPill) return;
    const maxMs = Math.max(1, this._dashCooldownMaxMs || DASH_FLARE_CONFIG.cooldownMs);
    const cdMs = Math.max(0, this._dashCooldownMs || 0);
    const ready = cdMs <= 0;
    const pct = ready ? 100 : Math.max(0, Math.min(100, ((maxMs - cdMs) / maxMs) * 100));

    this._dashPill.classList.toggle('is-ready', ready);
    this._dashPill.disabled = !ready;
    this._dashPill.style.setProperty('--dash-pct', `${pct.toFixed(1)}%`);
    if (this._dashFillEl) {
      this._dashFillEl.style.width = `${pct.toFixed(1)}%`;
    }
    if (this._dashLabelEl) {
      this._dashLabelEl.textContent = ready
        ? 'DASH READY'
        : `DASH ${(cdMs / 1000).toFixed(1)}s`;
    }
  }

  /**
   * Resets low-HP screen vignette state cleanly.
   */
  _resetVignette() {
    if (!this._lowHpVignette) return;
    this._lowHpVignette.classList.remove('is-active', 'is-critical');
    this._lowHpVignette.style.removeProperty('--low-hp-strength');
  }

  _resetComboHud() {
    this.el.classList.remove('is-fever');
    this._feverAuraEl?.classList.remove('is-active');
    if (this._comboMeterEl) {
      this._comboMeterEl.hidden = true;
      this._comboMeterEl.classList.remove('is-fever', 'is-pop');
    }
  }

  _updateComboHud(payload = {}) {
    if (!this._comboMeterEl) return;
    const count = Math.max(0, Math.floor(Number(payload.comboCount) || 0));
    const feverActive = Boolean(payload.feverActive);

    this.el.classList.toggle('is-fever', feverActive);
    this._feverAuraEl?.classList.toggle('is-active', feverActive);

    if (count < 2 && !feverActive) {
      this._comboMeterEl.hidden = true;
      this._comboMeterEl.classList.remove('is-fever', 'is-pop');
      return;
    }

    const tierObj =
      (COMBO_CONFIG.tiers || []).find((t) => count >= t.min) ||
      { label: feverActive ? 'HYPER FEVER!' : 'STREAK', color: '#fde047' };
    const tierLabel = feverActive ? 'HYPER FEVER!' : tierObj.label;

    this._comboMeterEl.hidden = false;
    this._comboMeterEl.classList.toggle('is-fever', feverActive);
    this._comboMeterEl.style.setProperty('--combo-accent', tierObj.color);

    const prevText = this._comboCountEl?.textContent;
    const nextText = `×${count}`;
    if (this._comboCountEl && prevText !== nextText) {
      this._comboCountEl.textContent = nextText;
      this._comboMeterEl.classList.remove('is-pop');
      void this._comboMeterEl.offsetWidth;
      this._comboMeterEl.classList.add('is-pop');
    }
    if (this._comboTierEl) {
      this._comboTierEl.textContent = tierLabel;
    }

    const pct = feverActive
      ? Math.max(0, Math.min(100, ((payload.feverTimerMs || 0) / Math.max(1, payload.feverDurationMs || COMBO_CONFIG.feverDurationMs)) * 100))
      : Math.max(0, Math.min(100, ((payload.decayMs || 0) / Math.max(1, payload.maxDecayMs || COMBO_CONFIG.decayMs)) * 100));
    if (this._comboBarEl) {
      this._comboBarEl.style.width = `${pct.toFixed(1)}%`;
    }
  }

  _setEerieLevel(level = 0) {
    const clamped = Math.max(0, Math.min(4, Number(level) || 0));
    this._eerieLevel = clamped;
    this.el.dataset.eerieLevel = String(clamped);
  }

  _clearTimeAnomaly() {
    for (const id of this._anomalyTimerIds) {
      clearTimeout(id);
    }
    this._anomalyTimerIds.clear();
    if (this._anomalyEl) {
      this._anomalyEl.hidden = true;
      this._anomalyEl.classList.remove('is-slow', 'is-glitch', 'is-rewind', 'is-reset');
    }
  }

  /**
   * Plays the Slow-Mo -> Total Freeze -> Rewind -> Reality Disperse (12:00 AM) ink-spine overlay.
   */
  _triggerTimeDistortionOverlay(loopNumber = 2) {
    if (!this._anomalyEl) return;
    this._clearTimeAnomaly();

    const schedule = (ms, fn) => {
      const id = setTimeout(() => {
        this._anomalyTimerIds.delete(id);
        fn();
      }, ms);
      this._anomalyTimerIds.add(id);
    };

    this._anomalyEl.hidden = false;
    this._anomalyEl.classList.add('is-slow');
    if (this._anomalySpineEl) this._anomalySpineEl.textContent = '06:00 AM';
    this._anomalyKickerEl.textContent = 'OPENING BELL // TIME DILATING';
    this._anomalyClockEl.textContent = '06:00 AM';
    this._anomalySubEl.textContent = 'SHIFT SLOWING DOWN...';

    // Stage 2: Total Freeze + Corrupted Ink Tear (850ms)
    schedule(850, () => {
      this._anomalyEl.classList.remove('is-slow');
      this._anomalyEl.classList.add('is-glitch');
      if (this._anomalySpineEl) this._anomalySpineEl.textContent = 'FROZEN';
      this._anomalyKickerEl.textContent = 'ERR // CLOCK FROZEN';
      this._anomalyClockEl.textContent = '06:89 AM';
      this._anomalySubEl.textContent = 'OPENING BELL SIGNAL REJECTED';
    });
    schedule(1060, () => {
      this._anomalyClockEl.textContent = '99:?? PM';
    });
    schedule(1220, () => {
      this._anomalyClockEl.textContent = 'ER:0R AM';
    });

    // Stage 2b: Rapid Rewind while frozen (1340..1880ms)
    schedule(1340, () => {
      this._anomalyEl.classList.add('is-rewind');
      if (this._anomalySpineEl) this._anomalySpineEl.textContent = 'REWIND';
      this._anomalyKickerEl.textContent = '◀◀ REWINDING SHIFT';
      this._anomalyClockEl.textContent = '05:14 AM';
      this._anomalySubEl.textContent = 'DISPERSING STORE ELEMENTS...';
    });
    schedule(1500, () => {
      this._anomalyClockEl.textContent = '03:41 AM';
    });
    schedule(1660, () => {
      this._anomalyClockEl.textContent = '01:58 AM';
    });
    schedule(1800, () => {
      this._anomalyClockEl.textContent = '00:19 AM';
    });

    // Stage 3 & 4: Reality Dispersed + Snap Back to 12:00 AM (1900ms)
    schedule(1900, () => {
      this._anomalyEl.classList.remove('is-glitch', 'is-rewind');
      this._anomalyEl.classList.add('is-reset');
      if (this._anomalySpineEl) this._anomalySpineEl.textContent = `LOOP #${loopNumber}`;
      this._anomalyKickerEl.textContent = `TIME LOOP #${loopNumber} // REALITY DISPERSED`;
      this._anomalyClockEl.textContent = '12:00 AM';
      this._anomalySubEl.textContent = 'YOU NEVER LEFT AISLE 13.';
    });
    schedule(2900, () => {
      this._clearTimeAnomaly();
    });
  }

  _shouldDefaultCollapseRadar() {
    if (typeof window === 'undefined') return false;
    const mq = Boolean(
      window.matchMedia?.('(max-width: 760px), (max-height: 520px), (pointer: coarse)')?.matches
    );
    const w = Number(window.innerWidth) || 0;
    const h = Number(window.innerHeight) || 0;
    return mq || (w > 0 && w <= 760) || (h > 0 && h <= 520);
  }

  /**
   * Toggles compact/expanded state of the bottom-right store radar map.
   */
  _toggleRadar() {
    this._radarUserToggled = true;
    this._radarCollapsed = !this._radarCollapsed;
    this._radarBox?.classList.toggle('is-collapsed', this._radarCollapsed);
    this._radarToggleBtn?.setAttribute('aria-expanded', String(!this._radarCollapsed));
    if (!this._radarCollapsed && this._lastRadarData) {
      this._drawMinimap(this._lastRadarData);
    }
  }

  /**
   * Draws a compact tactical store radar centered on the employee's flashlight view.
   */
  _drawMinimap(data) {
    if (!data || this._radarCollapsed || !this._radarCanvas || !this._radarCtx) {
      return;
    }
    if (this._radarFloorEl && data.floorCode) {
      this._radarFloorEl.textContent = data.floorCode;
    }

    const ctx = this._radarCtx;
    const w = this._radarCanvas.width;
    const h = this._radarCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const scale = Math.min(w / 1120, h / 800);

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, w, h);

    // Subtle aisle coordinate grid locked to world space so movement feels grounded
    const gridWorld = 160;
    const offsetX = ((-data.playerX % gridWorld) + gridWorld) % gridWorld;
    const offsetY = ((-data.playerY % gridWorld) + gridWorld) % gridWorld;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = -560 + offsetX; gx <= 560; gx += gridWorld) {
      const mx = cx + gx * scale;
      ctx.moveTo(mx, 0);
      ctx.lineTo(mx, h);
    }
    for (let gy = -400 + offsetY; gy <= 400; gy += gridWorld) {
      const my = cy + gy * scale;
      ctx.moveTo(0, my);
      ctx.lineTo(w, my);
    }
    ctx.stroke();

    // Subtle flashlight FOV sector
    if (data.flashlightOn) {
      const aim = Number(data.aimAngle || 0);
      const coneR = 375 * scale;
      const halfCone = 0.49;
      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, coneR);
      grad.addColorStop(0, 'rgba(254, 240, 138, 0.24)');
      grad.addColorStop(1, 'rgba(254, 240, 138, 0.02)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, coneR, aim - halfCone, aim + halfCone);
      ctx.closePath();
      ctx.fill();
    }

    // Store shelves / display obstacles
    if (Array.isArray(data.obstacles)) {
      ctx.fillStyle = 'rgba(71, 85, 105, 0.85)';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
      ctx.lineWidth = 1;
      for (let i = 0; i < data.obstacles.length; i++) {
        const ob = data.obstacles[i];
        const rx = cx + (ob.x - ob.w * 0.5 - data.playerX) * scale;
        const ry = cy + (ob.y - ob.h * 0.5 - data.playerY) * scale;
        const rw = Math.max(2, ob.w * scale);
        const rh = Math.max(2, ob.h * scale);
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeRect(rx, ry, rw, rh);
      }
    }

    // Emergency beacons
    if (Array.isArray(data.beacons)) {
      for (let i = 0; i < data.beacons.length; i++) {
        const b = data.beacons[i];
        const bx = cx + (b.x - data.playerX) * scale;
        const by = cy + (b.y - data.playerY) * scale;
        ctx.fillStyle = `rgba(${b.rgb || '250, 204, 21'}, 0.34)`;
        ctx.beginPath();
        ctx.arc(bx, by, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgb(${b.rgb || '250, 204, 21'})`;
        ctx.beginPath();
        ctx.arc(bx, by, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Supply Chests (glowing golden diamonds)
    if (Array.isArray(data.chests)) {
      for (let i = 0; i < data.chests.length; i++) {
        const ch = data.chests[i];
        const chx = cx + (ch.x - data.playerX) * scale;
        const chy = cy + (ch.y - data.playerY) * scale;
        ctx.save();
        ctx.translate(chx, chy);
        ctx.fillStyle = ch.isJackpot
          ? 'rgba(250, 204, 21, 0.42)'
          : 'rgba(245, 158, 11, 0.3)';
        ctx.beginPath();
        ctx.arc(0, 0, ch.isJackpot ? 6.5 : 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.rotate(Math.PI * 0.25);
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#713f12';
        ctx.lineWidth = 1;
        const sz = ch.isJackpot ? 3.5 : 2.8;
        ctx.fillRect(-sz, -sz, sz * 2, sz * 2);
        ctx.strokeRect(-sz, -sz, sz * 2, sz * 2);
        ctx.restore();
      }
    }

    // Enemies
    if (Array.isArray(data.enemies)) {
      for (let i = 0; i < data.enemies.length; i++) {
        const en = data.enemies[i];
        const ex = cx + (en.x - data.playerX) * scale;
        const ey = cy + (en.y - data.playerY) * scale;
        let dotColor = '#a3e635';
        let dotR = 2.2;
        if (en.t === 'weeping_mannequin') {
          dotColor = '#f8fafc';
          dotR = 2.7;
        } else if (en.t === 'spill_spitter') {
          dotColor = '#bef264';
          dotR = 2.4;
        } else if (en.t === 'frost_crawler' || en.t === 'frozen_meal' || en.t === 'f') {
          dotColor = '#67e8f9';
        } else if (en.t === 'pallet_hauler') {
          dotColor = '#fbbf24';
          dotR = 2.8;
        } else if (en.t === 'grease_fiend') {
          dotColor = '#fb923c';
        } else if (en.t === 'wet_slinker') {
          dotColor = '#2dd4bf';
        } else if (en.t === 'receipt_wraith') {
          dotColor = '#fef9c3';
          dotR = 2.6;
        } else if (en.t === 'spoiled_soda' || en.t === 's') {
          dotColor = '#f87171';
        }
        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(ex, ey, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Escalator exit portal (edge-clamped if off-radar so player can navigate toward it)
    if (data.portal) {
      const px = cx + (data.portal.x - data.playerX) * scale;
      const py = cy + (data.portal.y - data.playerY) * scale;
      const clampedX = Math.max(8, Math.min(w - 8, px));
      const clampedY = Math.max(8, Math.min(h - 8, py));
      ctx.save();
      ctx.translate(clampedX, clampedY);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(Math.PI * 0.25);
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.2;
      ctx.fillRect(-3.5, -3.5, 7, 7);
      ctx.strokeRect(-3.5, -3.5, 7, 7);
      ctx.restore();
    }

    // Mini-boss marker (edge-clamped if off-radar)
    if (data.boss) {
      const bx = cx + (data.boss.x - data.playerX) * scale;
      const by = cy + (data.boss.y - data.playerY) * scale;
      const clampedX = Math.max(9, Math.min(w - 9, bx));
      const clampedY = Math.max(9, Math.min(h - 9, by));
      ctx.save();
      ctx.translate(clampedX, clampedY);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.34)';
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.rotate(Math.PI * 0.25);
      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 1.4;
      ctx.fillRect(-4, -4, 8, 8);
      ctx.strokeRect(-4, -4, 8, 8);
      ctx.restore();
    }

    // Player directional chevron at center
    const aim = Number(data.aimAngle || 0);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(aim);
    ctx.fillStyle = '#fef08a';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4.5, -4);
    ctx.lineTo(-2.2, 0);
    ctx.lineTo(-4.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Unbinds listeners, clears toast timeouts, and removes HUD DOM.
   */
  destroy() {
    this._clearToasts();
    this._clearTimeAnomaly();
    for (const unsub of this._unsubs) {
      unsub();
    }
    this._unsubs = [];
    this._sfxBtn.removeEventListener('click', this._onSfxClick);
    this._bgmBtn.removeEventListener('click', this._onBgmClick);
    this._spinBtn.removeEventListener('click', this._onSpinClick);
    this._dashPill?.removeEventListener('click', this._onDashClick);
    this._skipIntroBtn.removeEventListener('click', this._onSkipIntroClick);
    this._pauseBtn.removeEventListener('click', this._onPauseClick);
    this._radarToggleBtn?.removeEventListener('click', this._onRadarToggleClick);
    this.el.removeEventListener('click', this._onWorldAction);
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onMapKeyDown);
      window.removeEventListener('resize', this._onWindowResize);
    }
    this.el.remove();
  }
}
