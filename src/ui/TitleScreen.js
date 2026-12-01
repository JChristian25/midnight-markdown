import {
  DRAFT_CONFIG,
  ENEMIES,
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

const MENU_ITEMS = ['start', 'upgrades', 'manual', 'loadout'];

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
 * Renders the Midnight Markdown original full-screen CCTV Night-Shift Main Menu
 * floating directly over the live dimly-lit supermarket floor, plus the Field Manual,
 * 6-Perk Permanent Upgrades locker, and 5-Weapon Starter Locker.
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
    this._selectedWeaponId = runState?.lastStarterWeaponId || WEAPON_IDS[0];
    if (!WEAPON_IDS.includes(this._selectedWeaponId)) {
      this._selectedWeaponId = WEAPON_IDS[0];
    }
    this._focusedMenuIdx = 0;
    this._mixerOpen = false;
    this._isLaunching = false;
    this._launchTimerId = null;
    this._isFullscreen =
      typeof document !== 'undefined' && Boolean(document.fullscreenElement);

    this.el = document.createElement('div');
    this.el.className = 'overlay-screen overlay-screen--title';
    this.el.dataset.screen = 'title';

    this._onFullscreenChange = () => {
      this._isFullscreen =
        typeof document !== 'undefined' && Boolean(document.fullscreenElement);
      const snap = this.runState.getSnapshot();
      if (snap.phase === 'title' && this.view === 'menu') {
        this._syncFullscreenLabel();
      }
    };

    this._onClick = (event) => {
      if (this._isLaunching) return;

      const starterBtn = event.target.closest('[data-starter-id]');
      if (starterBtn) {
        const weaponId = starterBtn.dataset.starterId;
        if (weaponId && WEAPON_IDS.includes(weaponId)) {
          this._selectedWeaponId = weaponId;
          this._launchShiftWithTransition(weaponId);
        }
        return;
      }

      const selectWeaponBtn = event.target.closest('[data-select-weapon]');
      if (selectWeaponBtn) {
        const weaponId = selectWeaponBtn.dataset.selectWeapon;
        if (weaponId && WEAPON_IDS.includes(weaponId) && weaponId !== this._selectedWeaponId) {
          this._selectedWeaponId = weaponId;
          this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
          this.render(this.runState.getSnapshot());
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

      if (action === 'start-shift') {
        this._launchShiftWithTransition(this._selectedWeaponId);
        return;
      }

      if (action === 'next-weapon') {
        this._cycleSelectedWeapon(1);
        return;
      }

      if (action === 'prev-weapon') {
        this._cycleSelectedWeapon(-1);
        return;
      }

      if (action === 'goto-loadout') {
        this.view = 'loadout';
        this._mixerOpen = false;
        this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
        this.render(this.runState.getSnapshot());
        return;
      }

      if (action === 'goto-upgrades') {
        this.view = 'upgrades';
        this._mixerOpen = false;
        this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
        this.render(this.runState.getSnapshot());
        return;
      }

      if (action === 'goto-manual') {
        this.view = 'manual';
        this._mixerOpen = false;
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
        return;
      }

      if (action === 'toggle-mixer') {
        this._mixerOpen = !this._mixerOpen;
        this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
        this.render(this.runState.getSnapshot());
        return;
      }

      if (action === 'toggle-fullscreen') {
        this._toggleFullscreen();
      }
    };

    this._onMouseOver = (event) => {
      if (this.view !== 'menu' || this._isLaunching || !this._audioPromptResolved) return;
      const itemEl = event.target.closest('[data-menu-idx]');
      if (!itemEl) return;
      const idx = Number(itemEl.dataset.menuIdx);
      if (Number.isInteger(idx) && idx !== this._focusedMenuIdx) {
        this._focusedMenuIdx = idx;
        this._syncMenuFocus();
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
      if (snap.phase !== 'title' || this._isLaunching) return;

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

      if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        this._toggleFullscreen();
        return;
      }

      if (this.view !== 'menu') {
        if (event.key === 'Escape') {
          event.preventDefault();
          this.view = 'menu';
          this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
          this.render(snap);
        }
        return;
      }

      if (event.key === 'ArrowDown' || event.key === 's' || event.key === 'S') {
        event.preventDefault();
        this._focusedMenuIdx = (this._focusedMenuIdx + 1) % MENU_ITEMS.length;
        this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
        this._syncMenuFocus();
        return;
      }

      if (event.key === 'ArrowUp' || event.key === 'w' || event.key === 'W') {
        event.preventDefault();
        this._focusedMenuIdx =
          (this._focusedMenuIdx - 1 + MENU_ITEMS.length) % MENU_ITEMS.length;
        this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
        this._syncMenuFocus();
        return;
      }

      if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') {
        event.preventDefault();
        this._cycleSelectedWeapon(1);
        return;
      }

      if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') {
        event.preventDefault();
        this._cycleSelectedWeapon(-1);
        return;
      }

      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        const selectedKey = MENU_ITEMS[this._focusedMenuIdx] || 'start';
        if (selectedKey === 'start') {
          this._launchShiftWithTransition(this._selectedWeaponId);
        } else if (selectedKey === 'upgrades') {
          this.view = 'upgrades';
          this._mixerOpen = false;
          this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
          this.render(snap);
        } else if (selectedKey === 'manual') {
          this.view = 'manual';
          this._mixerOpen = false;
          this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
          this.render(snap);
        } else if (selectedKey === 'loadout') {
          this.view = 'loadout';
          this._mixerOpen = false;
          this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
          this.render(snap);
        }
        return;
      }

      if (event.key === 'Escape' && this._mixerOpen) {
        event.preventDefault();
        this._mixerOpen = false;
        this.render(snap);
      }
    };

    this.el.addEventListener('click', this._onClick);
    this.el.addEventListener('mouseover', this._onMouseOver);
    this.el.addEventListener('input', this._onInput);
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('fullscreenchange', this._onFullscreenChange);
    }

    this._unsubs = [
      this.bus.on(EVENTS.STATE_CHANGED, (state) => {
        this.render(state);
      }),
      this.bus.on('ui:title_view', (viewName) => {
        if (
          viewName === 'upgrades' ||
          viewName === 'loadout' ||
          viewName === 'manual' ||
          viewName === 'menu'
        ) {
          this._preferredView = viewName;
        }
      }),
    ];

    this.render(this.runState.getSnapshot());
  }

  _cycleSelectedWeapon(delta) {
    const idx = WEAPON_IDS.indexOf(this._selectedWeaponId);
    const nextIdx = (idx + delta + WEAPON_IDS.length) % WEAPON_IDS.length;
    this._selectedWeaponId = WEAPON_IDS[nextIdx];
    this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
    this.render(this.runState.getSnapshot());
  }

  _toggleFullscreen() {
    if (typeof document === 'undefined') return;
    this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
    const target = document.getElementById('game-shell') || document.documentElement;
    try {
      if (!document.fullscreenElement) {
        target.requestFullscreen?.().catch?.(() => {});
      } else {
        document.exitFullscreen?.().catch?.(() => {});
      }
    } catch {
      // Ignore browser restrictions
    }
  }

  _syncFullscreenLabel() {
    const btn = this.el.querySelector('[data-testid="menu-fullscreen-toggle"]');
    if (btn) {
      btn.textContent = this._isFullscreen ? 'EXIT [F]' : 'FULL [F]';
    }
  }

  _syncMenuFocus() {
    const buttons = this.el.querySelectorAll('[data-menu-idx]');
    for (const btn of buttons) {
      const isFocused = Number(btn.dataset.menuIdx) === this._focusedMenuIdx;
      btn.classList.toggle('is-focused', isFocused);
    }
  }

  /**
   * Plays a crisp shutter transition with clock-in SFX,
   * then launches the run seamlessly into Phaser's opening blackout cutscene.
   */
  _launchShiftWithTransition(weaponId) {
    if (this._isLaunching) return;
    this._isLaunching = true;
    this._mixerOpen = false;
    this.bus?.emit(EVENTS.UI_SFX, { kind: 'clock_in' });

    this.el.classList.add('is-launching');
    let curtain = this.el.querySelector('.mm-transition-curtain');
    if (!curtain) {
      curtain = document.createElement('div');
      curtain.className = 'mm-transition-curtain';
      curtain.innerHTML = `
        <div class="mm-curtain-stamp">
          <span class="mm-curtain-led">● CLOCKING IN</span>
          <span class="mm-curtain-time">11:59:56 PM · STORE #13</span>
        </div>
      `;
      this.el.appendChild(curtain);
    }
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => curtain.classList.add('is-active'));
    } else {
      curtain.classList.add('is-active');
    }

    this._launchTimerId = setTimeout(() => {
      this._launchTimerId = null;
      this._isLaunching = false;
      this.el.classList.remove('is-launching');
      this.runState.startRun(weaponId);
    }, 440);
  }

  /**
   * Builds a hangtag starter weapon card for the full 5-weapon Starter Locker grid.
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
    const isSelected = weaponId === this._selectedWeaponId;

    return `
      <article class="hangtag-card hangtag-card--compact${isSelected ? ' is-picked' : ''}" data-testid="starter-card-${weaponId}">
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
          Deploy ${tier1.name}
        </button>
      </article>
    `;
  }

  /**
   * Renders the original full-screen CCTV Night-Shift Main Menu over the live Phaser store floor:
   * Top Security Bezel + Asymmetric Left Command Rail + Right Bottom Equipment Locker.
   */
  _renderMenuView(state) {
    const bgmOn = !state.bgmMuted;
    const sfxOn = !state.sfxMuted;
    const bgmPct = Math.round((state.bgmVolume ?? 0.72) * 100);
    const sfxPct = Math.round((state.sfxVolume ?? 0.85) * 100);
    const stamps = state.stamps ?? 0;
    const permMods = state.permMods || computePermanentModifiers(state.metaUpgrades);
    const lifetime = state.lifetimeStats || {};

    const weaponDef = WEAPONS[this._selectedWeaponId] || WEAPONS.cart;
    const tier1 = weaponDef.tiers[1];
    const tier2 = weaponDef.tiers[2];
    const common = RARITY_CONFIG.common;
    const rawDamage = getWeaponDamage({ id: weaponDef.id, tier: 1, rarity: 'common' });
    const boostedDamage = Math.round(rawDamage * (permMods?.damageMult || 1));
    const cooldownSec = (
      (weaponDef.cooldownMs * (permMods?.cooldownMult || 1)) /
      1000
    ).toFixed(2);
    const rangeLabel = formatRangeLabel(weaponDef);
    const spriteSrc = WEAPON_SPRITES[weaponDef.id] || WEAPON_SPRITES.cart;

    const lockerSlotsHtml = WEAPON_IDS.map((id) => {
      const def = WEAPONS[id];
      const active = id === weaponDef.id;
      return `
        <button
          type="button"
          class="mm-locker-slot${active ? ' is-selected' : ''}"
          data-select-weapon="${id}"
          title="${def.tiers[1].name}"
          aria-label="Equip ${def.tiers[1].name}"
        >
          <img src="${WEAPON_SPRITES[id] || WEAPON_SPRITES.cart}" alt="${def.tiers[1].name}" />
        </button>
      `;
    }).join('');

    const recordText =
      lifetime.runsCompleted > 0
        ? `BEST SHIFT ${formatTime(lifetime.bestTimeSec)} · ${lifetime.runsCompleted} RUNS · PERKS ${permMods.totalRanks}/${permMods.maxTotalRanks}`
        : `OPENING FLOAT ${STARTING_CREDITS + permMods.startingCreditsBonus} CR · SURVIVE UNTIL 06:00 AM`;

    const mixerPopover = this._mixerOpen
      ? `
        <div class="mm-bezel-mixer" data-testid="menu-audio-mixer">
          <div class="mm-mixer-row">
            <span class="mm-mixer-label">♫ MUSIC</span>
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
            <span class="mm-mixer-pct" data-menu-bgm-pct>${bgmPct}%</span>
          </div>
          <div class="mm-mixer-row">
            <span class="mm-mixer-label">◈ SFX</span>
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
            <span class="mm-mixer-pct" data-menu-sfx-pct>${sfxPct}%</span>
          </div>
        </div>
      `
      : '';

    return `
      <div class="mm-live-veil" aria-hidden="true">
        <div class="mm-live-vignette"></div>
        <div class="mm-live-scanlines"></div>
        <div class="mm-live-haze"></div>
      </div>

      <section class="mm-cctv-shell" aria-label="Midnight Markdown Main Menu">
        <!-- Top Full-Width Security Monitor Bezel -->
        <header class="mm-top-bezel">
          <div class="mm-bezel-left">
            <span class="mm-rec-chip"><i aria-hidden="true"></i>LIVE</span>
            <span class="mm-bezel-cam">CAM-01 // FLOOR 1F · STORE #13</span>
            <span class="mm-bezel-sep" aria-hidden="true">|</span>
            <span class="mm-bezel-status">SHUTTERS LOCKED · 11:59 PM</span>
          </div>

          <div class="mm-bezel-right">
            <span class="mm-stamp-counter">★ ${stamps} STAMPS</span>
            <button
              type="button"
              class="mm-bezel-btn${bgmOn ? ' is-on' : ' is-off'}"
              data-action="toggle-bgm"
              data-testid="menu-bgm-toggle"
              aria-pressed="${String(!bgmOn)}"
            >
              ♫ ${bgmOn ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              class="mm-bezel-btn${sfxOn ? ' is-on' : ' is-off'}"
              data-action="toggle-sfx"
              data-testid="menu-sfx-toggle"
              aria-pressed="${String(!sfxOn)}"
            >
              SFX ${sfxOn ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              class="mm-bezel-btn${this._mixerOpen ? ' is-active' : ''}"
              data-action="toggle-mixer"
              data-testid="menu-mixer-toggle"
              title="Audio Volume Mixer"
            >
              VOL
            </button>
            <button
              type="button"
              class="mm-bezel-btn"
              data-action="toggle-fullscreen"
              data-testid="menu-fullscreen-toggle"
            >
              ${this._isFullscreen ? 'EXIT [F]' : 'FULL [F]'}
            </button>
            ${mixerPopover}
          </div>
        </header>

        <!-- Asymmetric Full-Screen Command Split -->
        <div class="mm-split-stage">
          <!-- Left Editorial Night-Shift Command Rail -->
          <div class="mm-left-rail">
            <div class="mm-brand-block">
              <div class="mm-brand-kicker">
                <span class="mm-kicker-tag">NIGHT SHIFT ROSTER</span>
                <span class="mm-kicker-hours">12:00 AM → 06:00 AM</span>
              </div>
              <h1 class="mm-brand-title">
                <span>MIDNIGHT</span>
                <span class="mm-brand-title-sub">MARKD<em class="mm-flicker-char">O</em>WN</span>
              </h1>
              <p class="mm-brand-copy">
                The overhead ballasts are failing and expired stock stalks your blind spot. Keep your beam sweeping—and survive until 6:00 AM.
              </p>
            </div>

            <nav class="mm-cmd-list" aria-label="Main Navigation">
              <button
                type="button"
                class="mm-cmd-btn mm-cmd-btn--primary${this._focusedMenuIdx === 0 ? ' is-focused' : ''}"
                data-menu-idx="0"
                data-action="start-shift"
                data-testid="menu-play-btn"
              >
                <span class="mm-cmd-num">01</span>
                <span class="mm-cmd-text">
                  <strong>CLOCK IN · START SHIFT</strong>
                  <small>Deploy with ${tier1.name}</small>
                </span>
                <span class="mm-cmd-arrow" aria-hidden="true">→</span>
              </button>

              <button
                type="button"
                class="mm-cmd-btn${this._focusedMenuIdx === 1 ? ' is-focused' : ''}"
                data-menu-idx="1"
                data-action="goto-upgrades"
                data-testid="menu-upgrades-btn"
              >
                <span class="mm-cmd-num">02</span>
                <span class="mm-cmd-text">
                  <strong>PERMANENT PERKS</strong>
                  <small>Invest Shift Stamps (${permMods.totalRanks}/${permMods.maxTotalRanks} unlocked)</small>
                </span>
                <span class="mm-cmd-badge">★ ${stamps}</span>
              </button>

              <button
                type="button"
                class="mm-cmd-btn${this._focusedMenuIdx === 2 ? ' is-focused' : ''}"
                data-menu-idx="2"
                data-action="goto-manual"
                data-testid="menu-manual-btn"
              >
                <span class="mm-cmd-num">03</span>
                <span class="mm-cmd-text">
                  <strong>EMPLOYEE FIELD MANUAL</strong>
                  <small>Blind-spot flanking, chests &amp; floor anomalies</small>
                </span>
                <span class="mm-cmd-arrow" aria-hidden="true">→</span>
              </button>

              <button
                type="button"
                class="mm-cmd-btn${this._focusedMenuIdx === 3 ? ' is-focused' : ''}"
                data-menu-idx="3"
                data-action="goto-loadout"
                data-testid="menu-open-locker"
              >
                <span class="mm-cmd-num">04</span>
                <span class="mm-cmd-text">
                  <strong>STARTER LOCKER GRID</strong>
                  <small>Compare all 5 free starter weapons side-by-side</small>
                </span>
                <span class="mm-cmd-arrow" aria-hidden="true">↗</span>
              </button>
            </nav>
          </div>

          <!-- Right Open Viewport + Bottom-Anchored Equipment Bay -->
          <div class="mm-right-column">
            <div class="mm-cctv-reticle" aria-hidden="true">
              <span class="mm-reticle-corner">⌜</span>
              <span class="mm-reticle-label">MOTION DETECTED · AISLE 04</span>
              <span class="mm-reticle-corner">⌟</span>
            </div>

            <aside class="mm-locker-bay" data-testid="menu-loadout-preview" aria-label="Starter Equipment Bay">
              <div class="mm-locker-head">
                <span class="mm-locker-kicker">EQUIPMENT BAY // $0.00 FREE</span>
                <div class="mm-locker-arrows">
                  <button type="button" class="mm-mini-arrow" data-action="prev-weapon" aria-label="Previous weapon">‹</button>
                  <button type="button" class="mm-mini-arrow" data-action="next-weapon" aria-label="Next weapon">›</button>
                </div>
              </div>

              <div class="mm-locker-strip" role="group" aria-label="Choose starter weapon">
                ${lockerSlotsHtml}
              </div>

              <div class="mm-locker-detail">
                <div class="mm-locker-thumb">
                  <img src="${spriteSrc}" alt="${tier1.name}" />
                </div>
                <div class="mm-locker-info">
                  <div class="mm-locker-name-row">
                    <h2 class="mm-locker-name">${tier1.name}</h2>
                    <span class="mm-locker-rarity">${common.label.toUpperCase()} ${common.multiplier.toFixed(1)}×</span>
                  </div>
                  <div class="mm-locker-stats">
                    <span><strong>${boostedDamage}</strong> DMG</span>
                    <span><strong>${cooldownSec}s</strong> CD</span>
                    <span>${rangeLabel}</span>
                  </div>
                  <p class="mm-locker-desc">${tier1.summary}</p>
                </div>
              </div>

              <div class="mm-locker-evolve">
                <span class="mm-evolve-tag">T2 EVOLVE</span>
                <span class="mm-evolve-name">${tier2.name}:</span>
                <span class="mm-evolve-copy">${tier2.summary}</span>
              </div>
            </aside>
          </div>
        </div>

        <!-- Bottom Edge Status Strip -->
        <footer class="mm-bottom-ticker">
          <span class="mm-ticker-keys">
            <strong>WASD / ARROWS</strong> MOVE · <strong>MOUSE</strong> AIM BEAM · <strong>←/→</strong> SWAP GEAR · <strong>[M]</strong> RADAR
          </span>
          <span class="mm-ticker-record">${recordText}</span>
        </footer>
      </section>
    `;
  }

  /**
   * Renders the dark-terminal Night-Shift Field Manual overlay.
   */
  _renderManualView() {
    return `
      <div class="mm-live-veil mm-live-veil--deep" aria-hidden="true">
        <div class="mm-live-vignette"></div>
        <div class="mm-live-scanlines"></div>
      </div>
      <section class="mm-manual-panel" aria-label="Night-Shift Field Manual">
        <header class="mm-manual-head">
          <button
            type="button"
            class="mm-bezel-btn"
            data-action="back-menu"
            data-testid="manual-back-btn"
          >
            ← MAIN MENU [ESC]
          </button>
          <div class="mm-manual-title-wrap">
            <span class="mm-manual-kicker">STORE #13 // SURVIVAL DIRECTIVE</span>
            <h1 class="mm-manual-title">EMPLOYEE FIELD MANUAL</h1>
          </div>
          <span class="mm-stamp-counter">AUTO-FIRE ACTIVE</span>
        </header>

        <div class="mm-manual-grid">
          <article class="mm-manual-card">
            <h2 class="mm-manual-card-title">01 // WATCH YOUR BLIND SPOT</h2>
            <ul class="mm-manual-list">
              <li><strong>Shadow Flanking AI:</strong> Expired stock avoids your direct beam and circles around to ambush you from <strong>behind your flashlight</strong>.</li>
              <li><strong>Keep Sweeping:</strong> Rotate your mouse beam behind you often—enemies approaching in darkness move faster.</li>
              <li><strong>Controls:</strong> <strong>WASD / Arrows</strong> move, <strong>[M]</strong> toggles Aisle Radar, <strong>[ESC]</strong> pauses, <strong>[1][2][3] / [R]</strong> picks drafts.</li>
            </ul>
          </article>

          <article class="mm-manual-card">
            <h2 class="mm-manual-card-title">02 // SUPPLY CHESTS &amp; FLOORS</h2>
            <ul class="mm-manual-list">
              <li><strong>Supply Chests:</strong> Look for glowing amber crates down dark aisles (gold diamonds on Radar) for free heals, credits, or bonus upgrade rolls.</li>
              <li><strong>Tiers vs. Rarity:</strong> Tier 2 transforms weapon behavior; Rare (1.5×) boosts damage only. Both persist independently.</li>
              <li><strong>Deeper Floors:</strong> Riding Escalators raises rewards—and deepens the store's liminal distortion.</li>
            </ul>
          </article>

          <article class="mm-manual-card mm-manual-card--wide">
            <h2 class="mm-manual-card-title">03 // EXPIRED STOCK THREAT INTEL</h2>
            <div class="mm-enemy-intel-row">
              <div class="mm-intel-chip">
                <img src="/assets/sprites/enemy_expired_can.png" alt="Expired Can" />
                <div>
                  <strong>${ENEMIES.expired_can.name}</strong>
                  <span>Flanks out of your beam to strike your back · ${ENEMIES.expired_can.hp} HP</span>
                </div>
              </div>
              <div class="mm-intel-chip">
                <img src="/assets/sprites/enemy_spoiled_soda.png" alt="Spoiled Soda" />
                <div>
                  <strong>${ENEMIES.spoiled_soda.name}</strong>
                  <span>Circles into blind spots, shakes, then charges · ${ENEMIES.spoiled_soda.hp} HP</span>
                </div>
              </div>
              <div class="mm-intel-chip">
                <img src="/assets/sprites/enemy_frozen_meal.png" alt="Swollen Frozen Meal" />
                <div>
                  <strong>${ENEMIES.frozen_meal.name}</strong>
                  <span>Bulky aisle blocker · ${ENEMIES.frozen_meal.hp} HP · high knockback resist</span>
                </div>
              </div>
            </div>
          </article>
        </div>

        <footer class="mm-manual-foot">
          <button
            type="button"
            class="mm-cmd-btn mm-cmd-btn--primary is-focused mm-manual-deploy"
            data-action="start-shift"
          >
            <span class="mm-cmd-num">01</span>
            <span class="mm-cmd-text">
              <strong>CLOCK IN WITH ${WEAPONS[this._selectedWeaponId].tiers[1].name.toUpperCase()}</strong>
            </span>
            <span class="mm-cmd-arrow" aria-hidden="true">→</span>
          </button>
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
      <div class="mm-live-veil mm-live-veil--deep" aria-hidden="true">
        <div class="mm-live-vignette"></div>
        <div class="mm-live-scanlines"></div>
      </div>
      <section class="flyer-panel flyer-panel--upgrades mm-subview-card" aria-label="Permanent Upgrades Locker">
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
   * Renders the full 5-Weapon Starter Locker grid view.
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
      <div class="mm-live-veil mm-live-veil--deep" aria-hidden="true">
        <div class="mm-live-vignette"></div>
        <div class="mm-live-scanlines"></div>
      </div>
      <section class="flyer-panel flyer-panel--loadout mm-subview-card" aria-label="5-Weapon Starter Locker">
        <header class="loadout-topbar">
          <button
            type="button"
            class="tk-btn tk-btn--paper loadout-back-btn"
            data-action="back-menu"
            data-testid="loadout-back-btn"
          >
            ← Main Menu [ESC]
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
        <div class="audio-gate-card audio-gate-card--night">
          <div class="audio-gate-top">
            <span class="register-tag">PA SYSTEM READY</span>
            <span class="ink-badge ink-badge--red">STORE #13 RADIO</span>
          </div>
          <div class="audio-gate-icon-row">
            <span class="audio-gate-note" aria-hidden="true">♫</span>
            <h2 class="audio-gate-title">ENABLE STORE AUDIO &amp; SFX?</h2>
          </div>
          <p class="audio-gate-copy">
            Activate the late-night supermarket intercom, blackout sound effects, and liminal soundtrack.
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
      if (this._launchTimerId) {
        clearTimeout(this._launchTimerId);
        this._launchTimerId = null;
      }
      this._isLaunching = false;
      this.el.classList.remove('is-launching');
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
      this._mixerOpen = false;
      if (state.lastStarterWeaponId && WEAPON_IDS.includes(state.lastStarterWeaponId)) {
        this._selectedWeaponId = state.lastStarterWeaponId;
      }
    }

    const upgradesKey = META_UPGRADE_IDS.map(
      (id) => `${id}:${state.metaUpgrades?.[id] || 0}`
    ).join(',');

    const sig = [
      this.view,
      this._audioPromptResolved,
      this._selectedWeaponId,
      this._mixerOpen,
      this._isFullscreen,
      Boolean(state.bgmMuted),
      Boolean(state.sfxMuted),
      state.stamps,
      upgradesKey,
      state.lifetimeStats?.runsCompleted || 0,
    ].join('|');

    if (sig !== this._lastRenderSignature || !this.el.parentNode) {
      this._lastRenderSignature = sig;
      if (this.view === 'loadout') {
        this.el.innerHTML = this._renderLoadoutView(state);
      } else if (this.view === 'upgrades') {
        this.el.innerHTML = this._renderUpgradesView(state);
      } else if (this.view === 'manual') {
        this.el.innerHTML = this._renderManualView();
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
    if (this._launchTimerId) {
      clearTimeout(this._launchTimerId);
      this._launchTimerId = null;
    }
    for (const unsub of this._unsubs) {
      unsub();
    }
    this._unsubs = [];
    this.el.removeEventListener('click', this._onClick);
    this.el.removeEventListener('mouseover', this._onMouseOver);
    this.el.removeEventListener('input', this._onInput);
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('fullscreenchange', this._onFullscreenChange);
    }
    this.el.remove();
  }
}
