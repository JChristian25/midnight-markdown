import {
  DRAFT_CONFIG,
  MAX_WEAPONS,
  META_UPGRADES,
  META_UPGRADE_IDS,
  PLAYER_BASE_STATS,
  RARITY_CONFIG,
  STARTING_CREDITS,
  WEAPONS,
  WEAPON_IDS,
  WEAPON_SPRITES,
  computePermanentModifiers,
  formatTime,
  getMetaUpgradeCost,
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

function formatUpgradeStatPreview(id, rank) {
  const def = META_UPGRADES[id];
  const nextRank = Math.min(def.maxRank, rank + 1);
  if (id === 'iron_apron') {
    return `+${rank * def.maxHpPerRank} → +${nextRank * def.maxHpPerRank} Max HP`;
  }
  if (id === 'non_slip_treads') {
    return `+${rank * def.moveSpeedPerRank} → +${nextRank * def.moveSpeedPerRank} SPD`;
  }
  if (id === 'scanner_calibration') {
    return `+${Math.round(rank * def.damageMultPerRank * 100)}% → +${Math.round(nextRank * def.damageMultPerRank * 100)}% DMG`;
  }
  if (id === 'caffeine_iv') {
    const cur = Math.round((1 - Math.pow(def.cooldownMultPerRank, rank)) * 100);
    const nxt = Math.round((1 - Math.pow(def.cooldownMultPerRank, nextRank)) * 100);
    return `-${cur}% → -${nxt}% CD`;
  }
  if (id === 'employee_discount') {
    return `+${rank * def.startCreditsPerRank}cr / +${rank * 10}% → +${nextRank * def.startCreditsPerRank}cr / +${nextRank * 10}%`;
  }
  const curRegen = (rank * def.regenPerRank).toFixed(1);
  const nxtRegen = (nextRank * def.regenPerRank).toFixed(1);
  return `${curRegen} → ${nxtRegen} HP/s`;
}

function formatUpgradeMaxPreview(id, rank) {
  const def = META_UPGRADES[id];
  if (id === 'iron_apron') return `+${rank * def.maxHpPerRank} Max HP`;
  if (id === 'non_slip_treads') return `+${rank * def.moveSpeedPerRank} Move Speed`;
  if (id === 'scanner_calibration') return `+${Math.round(rank * def.damageMultPerRank * 100)}% Base DMG`;
  if (id === 'caffeine_iv') {
    return `-${Math.round((1 - Math.pow(def.cooldownMultPerRank, rank)) * 100)}% Cooldowns`;
  }
  if (id === 'employee_discount') {
    return `+${rank * def.startCreditsPerRank} Start cr · +${rank * 10}% CR/XP`;
  }
  return `+${(rank * def.regenPerRank).toFixed(1)} HP/s · +${rank * 8}% KB`;
}

/**
 * Renders the Midnight Markdown dedicated Main Menu (with BGM/SFX hardware deck &
 * Shift Stamps wallet), the 6-Perk Night-Shift Permanent Upgrades screen, and the
 * 5-Weapon Starter Locker hangtag picker.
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
    this._preferredView = null;
    this._audioPromptResolved = false;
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

      const upgradeBtn = event.target.closest('[data-upgrade-id]');
      if (upgradeBtn && !upgradeBtn.disabled) {
        const upgradeId = upgradeBtn.dataset.upgradeId;
        if (upgradeId) {
          this.runState.buyMetaUpgrade(upgradeId);
        }
        return;
      }

      const actionEl = event.target.closest('[data-action]');
      if (!actionEl || actionEl.disabled) return;

      const action = actionEl.dataset.action;
      if (action === 'prompt-enable-audio') {
        this._audioPromptResolved = true;
        this.runState.enableAudioFromPrompt();
        this.render(this.runState.getSnapshot());
        return;
      }

      if (action === 'prompt-mute-audio') {
        this._audioPromptResolved = true;
        this.runState.muteAudioFromPrompt();
        this.render(this.runState.getSnapshot());
        return;
      }

      if (action === 'goto-loadout') {
        this.view = 'loadout';
        this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
        this.render(this.runState.getSnapshot());
        return;
      }

      if (action === 'goto-upgrades') {
        this.view = 'upgrades';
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

      if (action === 'refund-upgrades') {
        this.runState.refundMetaUpgrades();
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

    this._onInput = (event) => {
      const slider = event.target.closest('[data-menu-volume]');
      if (!slider) return;
      const target = slider.dataset.menuVolume;
      const pct = Math.max(0, Math.min(100, Number(slider.value) || 0));
      if (target === 'bgm') {
        this.runState.setBgmVolume(pct / 100);
      } else if (target === 'sfx') {
        this.runState.setSfxVolume(pct / 100);
      }
    };

    this._onKeyDown = (event) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      const snap = this.runState.getSnapshot();
      if (snap.phase !== 'title') return;

      if (!this._audioPromptResolved) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          this._audioPromptResolved = true;
          this.runState.enableAudioFromPrompt();
          this.render(this.runState.getSnapshot());
        } else if (event.key === 'Escape') {
          event.preventDefault();
          this._audioPromptResolved = true;
          this.runState.muteAudioFromPrompt();
          this.render(this.runState.getSnapshot());
        }
        return;
      }

      if (event.key !== 'Escape') return;
      if (this.view !== 'menu') {
        event.preventDefault();
        this.view = 'menu';
        this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
        this.render(snap);
      }
    };

    this.el.addEventListener('click', this._onClick);
    this.el.addEventListener('input', this._onInput);
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown);
    }

    this._unsubs = [
      this.bus.on(EVENTS.STATE_CHANGED, (state) => {
        this.render(state);
      }),
      this.bus.on('ui:title_view', (viewName) => {
        if (viewName === 'upgrades' || viewName === 'loadout' || viewName === 'menu') {
          this._preferredView = viewName;
        }
      }),
    ];

    this.render(this.runState.getSnapshot());
  }

  /**
   * Builds a hangtag starter weapon card with sprite artwork, $0.00 FREE stamp,
   * Tier 1 stats (reflecting permanent damage/cooldown bonuses), and Tier 2 evolve preview.
   * @param {string} weaponId
   * @param {object} permMods
   */
  _renderStarterCard(weaponId, permMods) {
    const weaponDef = WEAPONS[weaponId];
    const tier1 = weaponDef.tiers[1];
    const tier2 = weaponDef.tiers[2];
    const common = RARITY_CONFIG.common;
    const rawDamage = getWeaponDamage({ id: weaponId, tier: 1, rarity: 'common' });
    const boostedDamage = Math.round(rawDamage * (permMods?.damageMult || 1));
    const cooldownSec = (
      (weaponDef.cooldownMs * (permMods?.cooldownMult || 1)) /
      1000
    ).toFixed(2);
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
              <span class="ink-badge ink-badge--yellow">${boostedDamage} DMG</span>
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
   * Renders the dedicated Main Menu view with marquee, Permanent Upgrades entry,
   * Shift Stamps ledger, audio deck + volume sliders, Play CTA, and feature chips.
   */
  _renderMenuView(state) {
    const bgmOn = !state.bgmMuted;
    const sfxOn = !state.sfxMuted;
    const bgmPct = Math.round((state.bgmVolume ?? 0.72) * 100);
    const sfxPct = Math.round((state.sfxVolume ?? 0.85) * 100);
    const stamps = state.stamps ?? 0;
    const permMods = state.permMods || computePermanentModifiers(state.metaUpgrades);
    const lifetime = state.lifetimeStats || {};
    const sfxIcon = sfxOn
      ? '/assets/sprites/icon_audio_on.png'
      : '/assets/sprites/icon_audio_off.png';

    const bestText =
      lifetime.runsCompleted > 0
        ? `BEST ${formatTime(lifetime.bestTimeSec)} · ${lifetime.runsCompleted} SHIFTS · PERKS ${permMods.totalRanks}/${permMods.maxTotalRanks}`
        : 'FIRST SHIFT WARNING: STOCKROOM HORDE IS UNFORGIVING — EARN ★ STAMPS TO UPGRADE!';

    return `
      <section class="flyer-panel flyer-panel--menu" aria-label="Midnight Markdown Main Menu">
        <header class="flyer-masthead menu-masthead">
          <div class="flyer-clearance-strip">
            <span class="sticker-badge sticker-badge--slant">NIGHT SHIFT OPEN</span>
            <span class="flyer-strip-text">MIDNIGHT MARKDOWN • ADAPTIVE SURVIVAL</span>
            <span class="ink-badge ink-badge--red">★ ${stamps} STAMPS</span>
          </div>

          <div class="flyer-title-row menu-title-row">
            <img class="flyer-cart-icon menu-cart-icon" src="/assets/sprites/icon_cart.png" alt="" aria-hidden="true" />
            <h1 class="flyer-title menu-title">MIDNIGHT MARKDOWN</h1>
          </div>

          <p class="menu-tagline">
            Survive the midnight blackout, earn Shift Stamps every run, and brace as the aisle horde adapts to your strength.
          </p>

          <div class="menu-stamps-bar">
            <span class="menu-stamps-pill">★ WALLET: <strong>${stamps} SHIFT STAMPS</strong></span>
            <span class="menu-record-text">${bestText}</span>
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
            <button
              type="button"
              class="tk-btn tk-btn--green menu-upgrades-btn"
              data-action="goto-upgrades"
              data-testid="menu-upgrades-btn"
            >
              PERMANENT UPGRADES (★ ${stamps} STAMPS)
            </button>
            <span class="menu-cta-sub">Choose from 5 starter weapons or invest Shift Stamps in permanent perks</span>
          </div>

          <div class="menu-audio-deck" aria-label="Store Audio Console">
            <div class="menu-audio-deck-head">
              <span class="menu-audio-deck-kicker">PA &amp; AUDIO CONSOLE</span>
              <span class="menu-audio-deck-status">${bgmOn ? 'BROADCASTING' : 'PA STANDBY'}</span>
            </div>
            <div class="menu-audio-buttons">
              <div class="menu-audio-card${bgmOn ? ' is-active' : ' is-muted'}">
                <button
                  type="button"
                  class="menu-audio-btn menu-audio-btn--bgm${bgmOn ? ' is-active' : ' is-muted'}"
                  data-action="toggle-bgm"
                  data-testid="menu-bgm-toggle"
                  aria-pressed="${String(!bgmOn)}"
                >
                  <span class="menu-audio-btn-top">
                    <span class="menu-audio-main">♫ BGM: ${bgmOn ? 'ON' : 'OFF'}</span>
                    <span class="menu-muzak-tag${bgmOn ? ' is-pulsing' : ''}">8BIT BOSSA</span>
                  </span>
                  <span class="menu-audio-hint">${bgmOn ? 'Store & combat soundtrack' : 'Music muted'}</span>
                </button>
                <div class="menu-vol-row">
                  <input
                    type="range"
                    class="menu-vol-slider"
                    min="0"
                    max="100"
                    value="${bgmPct}"
                    data-menu-volume="bgm"
                    data-testid="menu-bgm-volume"
                    aria-label="BGM Volume"
                  />
                  <span class="menu-vol-pct" data-menu-bgm-pct>${bgmPct}%</span>
                </div>
              </div>

              <div class="menu-audio-card${sfxOn ? ' is-active' : ' is-muted'}">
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
                  <span class="menu-audio-hint">${sfxOn ? 'Register & combat SFX' : 'Effects muted'}</span>
                </button>
                <div class="menu-vol-row">
                  <input
                    type="range"
                    class="menu-vol-slider"
                    min="0"
                    max="100"
                    value="${sfxPct}"
                    data-menu-volume="sfx"
                    data-testid="menu-sfx-volume"
                    aria-label="SFX Volume"
                  />
                  <span class="menu-vol-pct" data-menu-sfx-pct>${sfxPct}%</span>
                </div>
              </div>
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
            <span class="controls-chip">PAUSE: <strong>[ESC]</strong></span>
            <span class="controls-chip">DRAFT: <strong>[1][2][3] · [R]</strong></span>
            <span class="controls-chip">SPIN: <strong>${DRAFT_CONFIG.manualSpinCost} cr</strong></span>
            <span class="controls-chip controls-chip--yellow">START: <strong>${STARTING_CREDITS + permMods.startingCreditsBonus} cr</strong></span>
          </div>
        </footer>
      </section>
    `;
  }

  /**
   * Renders the Permanent Night-Shift Upgrades locker view.
   */
  _renderUpgradesView(state) {
    const stamps = state.stamps ?? 0;
    const metaUpgrades = state.metaUpgrades || {};
    const permMods = state.permMods || computePermanentModifiers(metaUpgrades);
    const hasInvested = permMods.totalRanks > 0;

    const cardsHtml = META_UPGRADE_IDS.map((id) => {
      const def = META_UPGRADES[id];
      const rank = metaUpgrades[id] || 0;
      const isMax = rank >= def.maxRank;
      const cost = getMetaUpgradeCost(id, rank);
      const canAfford = !isMax && cost !== null && stamps >= cost;

      const pips = Array.from({ length: def.maxRank }, (_, i) =>
        `<span class="upgrade-pip${i < rank ? ' is-filled' : ''}"></span>`
      ).join('');

      const statPreview = isMax
        ? formatUpgradeMaxPreview(id, rank)
        : formatUpgradeStatPreview(id, rank);

      const btnLabel = isMax
        ? 'MAX RANK'
        : canAfford
          ? `Upgrade (★ ${cost})`
          : `Need ★ ${cost}`;

      return `
        <article class="upgrade-card${isMax ? ' is-maxed' : ''}" data-testid="upgrade-card-${id}">
          <div class="upgrade-card-top">
            <span class="ink-badge ink-badge--ink">${def.badge}</span>
            <div class="upgrade-pips" aria-label="Rank ${rank} of ${def.maxRank}">
              ${pips}
              <span class="upgrade-rank-num">${rank}/${def.maxRank}</span>
            </div>
          </div>
          <div class="upgrade-card-body">
            <h2 class="upgrade-title">${def.name}</h2>
            <p class="upgrade-desc">${def.description}</p>
            <div class="upgrade-stat-pill">${statPreview}</div>
          </div>
          <button
            type="button"
            class="tk-btn ${isMax ? 'tk-btn--paper' : canAfford ? 'tk-btn--yellow' : 'tk-btn--paper'} upgrade-buy-btn"
            data-upgrade-id="${id}"
            data-testid="buy-upgrade-${id}"
            ${canAfford ? '' : 'disabled'}
          >
            ${btnLabel}
          </button>
        </article>
      `;
    }).join('');

    const baseHp = PLAYER_BASE_STATS.maxHp + permMods.maxHpBonus;
    const baseSpd = PLAYER_BASE_STATS.moveSpeed + permMods.moveSpeedBonus;
    const baseDmgPct = Math.round(permMods.damageMult * 100);
    const startCreds = STARTING_CREDITS + permMods.startingCreditsBonus;

    return `
      <section class="flyer-panel flyer-panel--upgrades" aria-label="Permanent Upgrades Locker">
        <header class="loadout-topbar">
          <button
            type="button"
            class="tk-btn tk-btn--paper loadout-back-btn"
            data-action="back-menu"
            data-testid="upgrades-back-btn"
          >
            ← Main Menu [ESC]
          </button>

          <div class="loadout-title-group">
            <span class="ink-badge ink-badge--green">NIGHT-SHIFT BENEFITS</span>
            <h1 class="loadout-heading">PERMANENT UPGRADES</h1>
          </div>

          <div class="upgrades-wallet-group">
            <span class="upgrades-wallet-led" data-testid="upgrades-stamps-wallet">★ ${stamps} STAMPS</span>
            <button
              type="button"
              class="tk-btn tk-btn--paper upgrades-refund-btn"
              data-action="refund-upgrades"
              data-testid="refund-upgrades-btn"
              ${hasInvested ? '' : 'disabled'}
              title="Refund all spent Shift Stamps to try another build"
            >
              Refund All
            </button>
          </div>
        </header>

        <div class="upgrades-grid">
          ${cardsHtml}
        </div>

        <footer class="flyer-controls-strip flyer-controls-strip--compact">
          <div class="flyer-meta-pills">
            <span class="controls-chip">START HP: <strong>${baseHp}</strong></span>
            <span class="controls-chip">SPEED: <strong>${baseSpd}</strong></span>
            <span class="controls-chip">DMG: <strong>${baseDmgPct}%</strong></span>
            <span class="controls-chip">REGEN: <strong>${permMods.hpRegenPerSec.toFixed(1)}/s</strong></span>
            <span class="controls-chip controls-chip--yellow">START: <strong>${startCreds} cr</strong></span>
          </div>
          <span class="upgrades-adapt-note">
            Higher rank slightly raises starting Threat, while keeping you much stronger!
          </span>
        </footer>
      </section>
    `;
  }

  /**
   * Renders the 5-Weapon Starter Locker view with boosted starter stats and audio pills.
   */
  _renderLoadoutView(state) {
    const bgmOn = !state.bgmMuted;
    const sfxOn = !state.sfxMuted;
    const permMods = state.permMods || computePermanentModifiers(state.metaUpgrades);
    const cardsHtml = WEAPON_IDS.map((id) => this._renderStarterCard(id, permMods)).join('');
    const startHp = PLAYER_BASE_STATS.maxHp + permMods.maxHpBonus;
    const startSpeed = PLAYER_BASE_STATS.moveSpeed + permMods.moveSpeedBonus;
    const startCredits = STARTING_CREDITS + permMods.startingCreditsBonus;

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
            <span class="controls-text"><strong>1-CLICK DEPLOY</strong> · Unlock up to <strong>${MAX_WEAPONS} weapons</strong> · <strong>[ESC]</strong> Pause</span>
          </div>

          <div class="flyer-meta-pills">
            <span class="controls-chip">SHIFT HP: <strong>${startHp}</strong></span>
            <span class="controls-chip">SPD: <strong>${startSpeed}</strong></span>
            <span class="controls-chip controls-chip--yellow">START: <strong>${startCredits} cr</strong></span>
          </div>
        </footer>
      </section>
    `;
  }

  _syncMenuVolumeLabels(state) {
    const bgmPct = Math.round((state.bgmVolume ?? 0.72) * 100);
    const sfxPct = Math.round((state.sfxVolume ?? 0.85) * 100);
    const bgmPctEl = this.el.querySelector('[data-menu-bgm-pct]');
    const sfxPctEl = this.el.querySelector('[data-menu-sfx-pct]');
    if (bgmPctEl) bgmPctEl.textContent = `${bgmPct}%`;
    if (sfxPctEl) sfxPctEl.textContent = `${sfxPct}%`;

    const bgmSlider = this.el.querySelector('[data-menu-volume="bgm"]');
    if (bgmSlider && document.activeElement !== bgmSlider) {
      bgmSlider.value = String(bgmPct);
    }
    const sfxSlider = this.el.querySelector('[data-menu-volume="sfx"]');
    if (sfxSlider && document.activeElement !== sfxSlider) {
      sfxSlider.value = String(sfxPct);
    }
  }

  _renderAudioGateModal() {
    return `
      <div class="audio-gate-backdrop" data-testid="audio-prompt-modal" role="dialog" aria-modal="true" aria-label="Enable Store Audio">
        <div class="audio-gate-card">
          <div class="audio-gate-top">
            <span class="register-tag">PA SYSTEM READY</span>
            <span class="ink-badge ink-badge--red">24H RADIO</span>
          </div>
          <div class="audio-gate-icon-row">
            <span class="audio-gate-note" aria-hidden="true">♫</span>
            <h2 class="audio-gate-title">ENABLE STORE MUSIC &amp; SFX?</h2>
          </div>
          <p class="audio-gate-copy">
            Click below to activate the late-night supermarket BGM soundtrack and spatial combat audio.
          </p>
          <div class="audio-gate-actions">
            <button
              type="button"
              class="tk-btn tk-btn--yellow audio-gate-enable-btn"
              data-action="prompt-enable-audio"
              data-testid="prompt-enable-audio"
            >
              ♫ Enable Music &amp; Audio [ENTER]
            </button>
            <button
              type="button"
              class="tk-btn tk-btn--paper audio-gate-mute-btn"
              data-action="prompt-mute-audio"
              data-testid="prompt-mute-audio"
            >
              Play Muted [ESC]
            </button>
          </div>
        </div>
      </div>
    `;
  }

  /**
   * Renders or detaches the title overlay based on current run phase and selected view.
   */
  render(state = this.runState.getSnapshot()) {
    if (state.phase !== 'title') {
      this._audioPromptResolved = true;
      this._lastPhase = state.phase;
      this._lastRenderSignature = '';
      if (this.el.parentNode) {
        this.el.remove();
      }
      return;
    }

    if (this._lastPhase !== 'title') {
      this.view = this._preferredView || 'menu';
      this._preferredView = null;
      this._lastPhase = 'title';
      this._lastRenderSignature = '';
    }

    const upgradesKey = META_UPGRADE_IDS.map(
      (id) => `${id}:${state.metaUpgrades?.[id] || 0}`
    ).join(',');

    const sig = `${this.view}|${this._audioPromptResolved}|${Boolean(state.bgmMuted)}|${Boolean(state.sfxMuted)}|${state.stamps}|${upgradesKey}|${state.lifetimeStats?.runsCompleted || 0}`;
    if (sig !== this._lastRenderSignature || !this.el.parentNode) {
      this._lastRenderSignature = sig;
      if (this.view === 'loadout') {
        this.el.innerHTML = this._renderLoadoutView(state);
      } else if (this.view === 'upgrades') {
        this.el.innerHTML = this._renderUpgradesView(state);
      } else {
        this.el.innerHTML =
          this._renderMenuView(state) +
          (this._audioPromptResolved ? '' : this._renderAudioGateModal());
      }
    } else if (this.view === 'menu') {
      this._syncMenuVolumeLabels(state);
    }

    if (!this.el.parentNode) {
      this.root.appendChild(this.el);
    }
  }

  /**
   * Detaches event listeners and removes DOM elements.
   */
  destroy() {
    for (const unsub of this._unsubs) {
      unsub();
    }
    this._unsubs = [];
    this.el.removeEventListener('click', this._onClick);
    this.el.removeEventListener('input', this._onInput);
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown);
    }
    this.el.remove();
  }
}
