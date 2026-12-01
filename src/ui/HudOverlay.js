import {
  DRAFT_CONFIG,
  RARITY_CONFIG,
  SKILLS,
  SKILL_IDS,
  STORE_FLOORS,
  WEAPON_SPRITES,
  formatTime,
  getWeaponDamage,
  getWeaponDisplayName,
} from '../config/catalog.js';
import { EVENTS } from '../state/events.js';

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
    this._toastTimers = new Set();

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
    this._onSkipIntroClick = () => {
      this.runState.skipIntro();
    };
    this._onPauseClick = () => {
      this.runState.togglePause();
    };

    this._sfxBtn.addEventListener('click', this._onSfxClick);
    this._bgmBtn.addEventListener('click', this._onBgmClick);
    this._spinBtn.addEventListener('click', this._onSpinClick);
    this._skipIntroBtn.addEventListener('click', this._onSkipIntroClick);
    this._pauseBtn.addEventListener('click', this._onPauseClick);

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
    ];

    this.render(this.runState.getSnapshot());
  }

  /**
   * Builds persistent HUD DOM nodes once so 60fps combat ticks only mutate text/styles in place.
   */
  _buildShell() {
    this.el.innerHTML = `
      <div class="hud-topbar" data-hud-topbar>
        <div class="hud-group hud-group--left">
          <div class="hud-namebadge" data-hud-badge>
            <div class="hud-namebadge-top" data-hud-floor-header>
              <span class="hud-floor-badge" data-testid="hud-floor-badge">1F • MAIN MARKET</span>
              <span class="hud-threat-badge" data-testid="hud-threat" title="Adaptive Difficulty Multiplier (Time + In-Run Build + Permanent Perks)">THREAT 1.00×</span>
              <span class="hud-shift-clock" data-testid="hud-combat-time">00:00</span>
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
        </div>

        <div class="hud-group hud-group--right">
          <div class="hud-right-top">
            <div class="hud-led-box">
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
                <span class="hud-sfx-label">ESC</span>
              </button>
            </div>
          </div>

          <div class="hud-buffs-row" data-hud-buffs></div>
        </div>
      </div>

      <div class="hud-toast-stack" data-hud-toasts aria-live="polite"></div>

      <button
        type="button"
        class="tk-btn tk-btn--paper hud-intro-skip"
        data-action="skip-intro"
        data-testid="skip-intro-btn"
        hidden
      >
        Skip Intro [SPACE]
      </button>
    `;

    this._topbarEl = this.el.querySelector('[data-hud-topbar]');
    this._badgeEl = this.el.querySelector('[data-hud-badge]');
    this._floorBadgeEl = this.el.querySelector('[data-testid="hud-floor-badge"]');
    this._threatBadgeEl = this.el.querySelector('[data-testid="hud-threat"]');
    this._combatTimeEl = this.el.querySelector('[data-testid="hud-combat-time"]');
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
    this._skipIntroBtn = this.el.querySelector('[data-testid="skip-intro-btn"]');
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
        const dmg = Math.round(getWeaponDamage(weapon) * (damageMultiplier || 1));
        const name = getWeaponDisplayName(weapon);
        const spriteSrc = WEAPON_SPRITES[weapon.id] || WEAPON_SPRITES.cart;
        const multLabel = `${rarityCfg.multiplier.toFixed(1)}×`;

        return `
          <div
            class="hud-gear-slot${isRare ? ' is-rare' : ''}"
            data-testid="hud-weapon-${weapon.id}"
            title="${name} · Tier ${weapon.tier} · ${rarityCfg.label} ${multLabel} · ${dmg} DMG"
          >
            <img class="hud-gear-sprite" src="${spriteSrc}" alt="${name}" />
            <span class="hud-gear-tier">T${weapon.tier}</span>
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
      chips.push(
        `<span class="hud-buff-chip" data-testid="hud-skill-${skillId}" title="${def.name}: ${def.description}">${code} ×${stacks}</span>`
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

  /**
   * Syncs HUD visibility, audio toggles, intro skip button, and metrics to RunState.
   */
  render(state = this.runState.getSnapshot()) {
    const isIntro =
      state.phase === 'intro' ||
      (state.phase === 'paused' && state.pausedFromPhase === 'intro');
    const isActiveOverlay =
      state.phase === 'combat' ||
      state.phase === 'draft' ||
      state.phase === 'paused';
    if (!isIntro && !isActiveOverlay) {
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
    this._skipIntroBtn.hidden = !isIntro;

    if (isIntro) {
      return;
    }

    const floorDef = STORE_FLOORS[state.floorId] || STORE_FLOORS.main_market;
    this._badgeEl.style.setProperty('--floor-accent', floorDef.accent);
    this._floorBadgeEl.textContent = state.floorBadge || floorDef.badgeLabel;
    this._combatTimeEl.textContent = formatTime(state.combatTimeElapsed);

    const threatVal = Number(state.threatRating || 1);
    if (this._threatBadgeEl) {
      this._threatBadgeEl.textContent = `THREAT ${threatVal.toFixed(2)}×`;
      this._threatBadgeEl.classList.toggle('is-high', threatVal >= 1.5 && threatVal < 2.2);
      this._threatBadgeEl.classList.toggle('is-extreme', threatVal >= 2.2);
    }

    const hpDisplay = Math.max(0, Math.ceil(state.hp));
    const maxHp = Math.max(1, state.maxHp);
    const hpPct = Math.max(0, Math.min(100, (state.hp / maxHp) * 100));

    this._hpText.textContent = `${hpDisplay} / ${state.maxHp}`;
    this._hpFill.style.width = `${hpPct}%`;
    this._hpFill.classList.toggle('is-low', hpPct <= 30);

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

  /**
   * Unbinds listeners, clears toast timeouts, and removes HUD DOM.
   */
  destroy() {
    this._clearToasts();
    for (const unsub of this._unsubs) {
      unsub();
    }
    this._unsubs = [];
    this._sfxBtn.removeEventListener('click', this._onSfxClick);
    this._bgmBtn.removeEventListener('click', this._onBgmClick);
    this._spinBtn.removeEventListener('click', this._onSpinClick);
    this._skipIntroBtn.removeEventListener('click', this._onSkipIntroClick);
    this._pauseBtn.removeEventListener('click', this._onPauseClick);
    this.el.remove();
  }
}
