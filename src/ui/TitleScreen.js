import {
  DRAFT_CONFIG,
  MAX_WEAPONS,
  RARITY_CONFIG,
  STARTING_CREDITS,
  WEAPONS,
  WEAPON_IDS,
  WEAPON_SPRITES,
  getWeaponDamage,
} from '../config/catalog.js';
import { EVENTS } from '../state/events.js';

/**
 * Formats a concise range/attack-pattern badge for each starter weapon card.
 * @param {object} weaponDef
 */
function formatRangeLabel(weaponDef) {
  if (weaponDef.splashRadius) {
    return `${weaponDef.range}px · ${weaponDef.splashRadius}px AoE`;
  }
  if (weaponDef.beamWidth) {
    return `${weaponDef.range}px pierce`;
  }
  if (weaponDef.arcDeg) {
    return `${weaponDef.range}px ${weaponDef.arcDeg}° arc`;
  }
  return `${weaponDef.range}px auto-aim`;
}

/**
 * Renders the Midnight Markdown dedicated Main Menu (with BGM/SFX hardware deck)
 * and the 5-Weapon Starter Locker hangtag picker.
 */
export class TitleScreen {
  /**
   * @param {{ root: HTMLElement, runState: import('../state/runState.js').RunState, bus: import('../state/events.js').EventBus }} options
   */
  constructor({ root, runState, bus }) {
    this.root = root;
    this.runState = runState;
    this.bus = bus;

    this.view = 'menu';
    this._lastPhase = null;
    this._lastRenderSignature = '';

    this.el = document.createElement('div');
    this.el.className = 'overlay-screen';
    this.el.dataset.screen = 'title';

    this._onClick = (event) => {
      const starterBtn = event.target.closest('[data-starter-id]');
      if (starterBtn) {
        const weaponId = starterBtn.dataset.starterId;
        if (weaponId) {
          this.runState.startRun(weaponId);
        }
        return;
      }

      const actionEl = event.target.closest('[data-action]');
      if (!actionEl) return;

      const action = actionEl.dataset.action;
      if (action === 'goto-loadout') {
        this.view = 'loadout';
        this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
        this.render(this.runState.getSnapshot());
        return;
      }

      if (action === 'back-menu') {
        this.view = 'menu';
        this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
        this.render(this.runState.getSnapshot());
        return;
      }

      if (action === 'toggle-bgm') {
        this.runState.toggleBgm();
        return;
      }

      if (action === 'toggle-sfx') {
        this.runState.toggleSfx();
      }
    };
    this.el.addEventListener('click', this._onClick);

    this._unsub = this.bus.on(EVENTS.STATE_CHANGED, (state) => {
      this.render(state);
    });

    this.render(this.runState.getSnapshot());
  }

  /**
   * Builds a hangtag starter weapon card with sprite artwork, $0.00 FREE stamp,
   * Tier 1 baseline stats, and Tier 2 evolve preview.
   * @param {string} weaponId
   */
  _renderStarterCard(weaponId) {
    const weaponDef = WEAPONS[weaponId];
    const tier1 = weaponDef.tiers[1];
    const tier2 = weaponDef.tiers[2];
    const common = RARITY_CONFIG.common;
    const baseDamage = getWeaponDamage({ id: weaponId, tier: 1, rarity: 'common' });
    const cooldownSec = (weaponDef.cooldownMs / 1000).toFixed(2);
    const rangeLabel = formatRangeLabel(weaponDef);
    const spriteSrc = WEAPON_SPRITES[weaponId] || WEAPON_SPRITES.cart;

    return `
      <article class="hangtag-card hangtag-card--compact" data-testid="starter-card-${weaponId}">
        <div class="hangtag-top">
          <span class="hangtag-hole" aria-hidden="true"></span>
          <span class="price-stamp price-stamp--free">$0.00 FREE</span>
          <span class="ink-badge ink-badge--newsprint">${common.label.toUpperCase()} ${common.multiplier.toFixed(1)}×</span>
        </div>

        <div class="hangtag-body">
          <div class="hangtag-sprite-box">
            <img class="hangtag-sprite" src="${spriteSrc}" alt="${tier1.name}" />
          </div>
          <div class="hangtag-info">
            <h2 class="hangtag-title">${tier1.name}</h2>
            <p class="hangtag-desc">${tier1.summary}</p>
            <div class="hangtag-stats-row">
              <span class="ink-badge ink-badge--yellow">${baseDamage} DMG</span>
              <span class="ink-badge ink-badge--ink">${cooldownSec}s · ${rangeLabel}</span>
            </div>
          </div>
        </div>

        <div class="hangtag-tier2">
          <span class="hangtag-tier2-kicker">TIER 2 · ${tier2.name.toUpperCase()}</span>
          <span class="hangtag-tier2-copy">${tier2.summary}</span>
        </div>

        <button
          type="button"
          class="tk-btn tk-btn--yellow hangtag-pick-btn"
          data-starter-id="${weaponId}"
          data-testid="pick-starter-${weaponId}"
        >
          Pick ${tier1.name}
        </button>
      </article>
    `;
  }

  /**
   * Renders the dedicated Main Menu view with marquee, audio deck, Play CTA, and feature chips.
   */
  _renderMenuView(state) {
    const bgmOn = !state.bgmMuted;
    const sfxOn = !state.sfxMuted;
    const sfxIcon = sfxOn
      ? '/assets/sprites/icon_audio_on.png'
      : '/assets/sprites/icon_audio_off.png';

    return `
      <section class="flyer-panel flyer-panel--menu" aria-label="Midnight Markdown Main Menu">
        <header class="flyer-masthead menu-masthead">
          <div class="flyer-clearance-strip">
            <span class="sticker-badge sticker-badge--slant">NIGHT SHIFT OPEN</span>
            <span class="flyer-strip-text">MIDNIGHT MARKDOWN • 24H MARKET SURVIVAL</span>
            <span class="ink-badge ink-badge--red">DOORBUSTER</span>
          </div>

          <div class="flyer-title-row menu-title-row">
            <img class="flyer-cart-icon menu-cart-icon" src="/assets/sprites/icon_cart.png" alt="" aria-hidden="true" />
            <h1 class="flyer-title menu-title">MIDNIGHT MARKDOWN</h1>
          </div>

          <p class="menu-tagline">
            Shop the bright aisles before midnight… survive when the power cuts out.
          </p>

          <div class="menu-features-strip" aria-label="Game Highlights">
            <span class="menu-feature-chip">Infinite Procedural Store</span>
            <span class="menu-feature-chip">Lights-Out &amp; Flashlight</span>
            <span class="menu-feature-chip">5 Supermarket Weapons</span>
            <span class="menu-feature-chip">Escalator Floors &amp; Bosses</span>
          </div>
        </header>

        <div class="menu-command-deck">
          <div class="menu-cta-block">
            <button
              type="button"
              class="tk-btn tk-btn--yellow menu-play-btn"
              data-action="goto-loadout"
              data-testid="menu-play-btn"
            >
              START SHIFT • PLAY
            </button>
            <span class="menu-cta-sub">Clock in &amp; choose from 5 supermarket weapons in the Starter Locker</span>
          </div>

          <div class="menu-audio-deck" aria-label="Store Audio Console">
            <div class="menu-audio-deck-head">
              <span class="menu-audio-deck-kicker">PA &amp; AUDIO CONSOLE</span>
              <span class="menu-audio-deck-status">${bgmOn ? 'BROADCASTING' : 'PA STANDBY'}</span>
            </div>
            <div class="menu-audio-buttons">
              <button
                type="button"
                class="menu-audio-btn menu-audio-btn--bgm${bgmOn ? ' is-active' : ' is-muted'}"
                data-action="toggle-bgm"
                data-testid="menu-bgm-toggle"
                aria-pressed="${String(!bgmOn)}"
              >
                <span class="menu-audio-btn-top">
                  <span class="menu-audio-main">♫ BGM: ${bgmOn ? 'ON' : 'OFF'}</span>
                  <span class="menu-muzak-tag${bgmOn ? ' is-pulsing' : ''}">AISLE 9 MUZAK</span>
                </span>
                <span class="menu-audio-hint">${bgmOn ? 'Late-night store radio live' : 'Background music muted'}</span>
              </button>

              <button
                type="button"
                class="menu-audio-btn menu-audio-btn--sfx${sfxOn ? ' is-active' : ' is-muted'}"
                data-action="toggle-sfx"
                data-testid="menu-sfx-toggle"
                aria-pressed="${String(!sfxOn)}"
              >
                <span class="menu-audio-btn-top">
                  <img class="menu-sfx-icon" src="${sfxIcon}" alt="" aria-hidden="true" />
                  <span class="menu-audio-main">SFX: ${sfxOn ? 'ON' : 'OFF'}</span>
                </span>
                <span class="menu-audio-hint">${sfxOn ? 'Register & combat SFX active' : 'Sound effects muted'}</span>
              </button>
            </div>
          </div>
        </div>

        <footer class="flyer-controls-strip">
          <div class="flyer-keycaps">
            <span class="keycap-cluster" aria-label="WASD keys">
              <img class="keycap-img" src="/assets/sprites/key_w.png" alt="W" />
              <img class="keycap-img" src="/assets/sprites/key_a.png" alt="A" />
              <img class="keycap-img" src="/assets/sprites/key_s.png" alt="S" />
              <img class="keycap-img" src="/assets/sprites/key_d.png" alt="D" />
            </span>
            <span class="keycap-or">OR</span>
            <img class="keycap-arrows-img" src="/assets/sprites/key_arrows.png" alt="Arrow Keys" />
            <span class="controls-text"><strong>MOVE</strong> · Auto-fire weapons · Beam follows aim</span>
          </div>

          <div class="flyer-meta-pills">
            <span class="controls-chip">INTRO SKIP: <strong>[SPACE]</strong></span>
            <span class="controls-chip">SLOT DRAFT: <strong>[1][2][3] · [R]</strong></span>
            <span class="controls-chip">SPIN: <strong>${DRAFT_CONFIG.manualSpinCost} cr</strong></span>
            <span class="controls-chip controls-chip--yellow">START: <strong>${STARTING_CREDITS} cr</strong></span>
          </div>
        </footer>
      </section>
    `;
  }

  /**
   * Renders the 5-Weapon Starter Locker view with compact audio controls and back button.
   */
  _renderLoadoutView(state) {
    const bgmOn = !state.bgmMuted;
    const sfxOn = !state.sfxMuted;
    const cardsHtml = WEAPON_IDS.map((id) => this._renderStarterCard(id)).join('');

    return `
      <section class="flyer-panel flyer-panel--loadout" aria-label="5-Weapon Starter Locker">
        <header class="loadout-topbar">
          <button
            type="button"
            class="tk-btn tk-btn--paper loadout-back-btn"
            data-action="back-menu"
            data-testid="loadout-back-btn"
          >
            ← Main Menu
          </button>

          <div class="loadout-title-group">
            <span class="ink-badge ink-badge--red">STARTER LOCKER</span>
            <h1 class="loadout-heading">PICK STARTER WEAPON ($0.00 FREE)</h1>
          </div>

          <div class="loadout-audio-group">
            <button
              type="button"
              class="loadout-audio-pill${bgmOn ? ' is-active' : ' is-muted'}"
              data-action="toggle-bgm"
              data-testid="loadout-bgm-toggle"
              aria-pressed="${String(!bgmOn)}"
              title="Toggle Background Music"
            >
              ♫ BGM: ${bgmOn ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              class="loadout-audio-pill${sfxOn ? ' is-active' : ' is-muted'}"
              data-action="toggle-sfx"
              data-testid="loadout-sfx-toggle"
              aria-pressed="${String(!sfxOn)}"
              title="Toggle Sound Effects"
            >
              SFX: ${sfxOn ? 'ON' : 'OFF'}
            </button>
          </div>
        </header>

        <div class="starter-grid starter-grid--five">
          ${cardsHtml}
        </div>

        <footer class="flyer-controls-strip flyer-controls-strip--compact">
          <div class="flyer-keycaps">
            <span class="keycap-cluster" aria-label="WASD keys">
              <img class="keycap-img" src="/assets/sprites/key_w.png" alt="W" />
              <img class="keycap-img" src="/assets/sprites/key_a.png" alt="A" />
              <img class="keycap-img" src="/assets/sprites/key_s.png" alt="S" />
              <img class="keycap-img" src="/assets/sprites/key_d.png" alt="D" />
            </span>
            <span class="controls-text"><strong>1-CLICK DEPLOY</strong> · Unlock up to <strong>${MAX_WEAPONS} weapons</strong> via Checkout Roulette</span>
          </div>

          <div class="flyer-meta-pills">
            <span class="controls-chip">SPIN: <strong>${DRAFT_CONFIG.manualSpinCost} cr</strong></span>
            <span class="controls-chip controls-chip--yellow">START: <strong>${STARTING_CREDITS} cr</strong></span>
          </div>
        </footer>
      </section>
    `;
  }

  /**
   * Renders or detaches the title overlay based on current run phase and selected view.
   */
  render(state = this.runState.getSnapshot()) {
    if (state.phase !== 'title') {
      this._lastPhase = state.phase;
      this._lastRenderSignature = '';
      if (this.el.parentNode) {
        this.el.remove();
      }
      return;
    }

    if (this._lastPhase !== 'title') {
      this.view = 'menu';
      this._lastPhase = 'title';
      this._lastRenderSignature = '';
    }

    const sig = `${this.view}|${Boolean(state.bgmMuted)}|${Boolean(state.sfxMuted)}`;
    if (sig !== this._lastRenderSignature || !this.el.parentNode) {
      this._lastRenderSignature = sig;
      this.el.innerHTML =
        this.view === 'loadout'
          ? this._renderLoadoutView(state)
          : this._renderMenuView(state);
    }

    if (!this.el.parentNode) {
      this.root.appendChild(this.el);
    }
  }

  /**
   * Detaches event listeners and removes DOM elements.
   */
  destroy() {
    this._unsub?.();
    this.el.removeEventListener('click', this._onClick);
    this.el.remove();
  }
}
