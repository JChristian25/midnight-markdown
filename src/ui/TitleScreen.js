import {
  BESTIARY_ENTRIES,
  ENEMIES,
  HUD_ICONS,
  MAX_WEAPONS,
  META_UPGRADES,
  META_UPGRADE_IDS,
  PLAYER_BASE_STATS,
  RARITY_CONFIG,
  SKILLS,
  STARTING_CREDITS,
  WEAPONS,
  WEAPON_EVOLUTIONS,
  WEAPON_IDS,
  WEAPON_SPRITES,
  computePermanentModifiers,
  formatTime,
  getMetaUpgradeCost,
  getWeaponDamage,
} from '../config/catalog.js';
import { EVENTS } from '../state/events.js';

const MENU_ITEMS = [
  'start',
  'loadout_cycle',
  'upgrades',
  'locker',
  'handbook',
  'manual',
  'audio',
];

const BESTIARY_SPRITES = {
  expired_can: '/assets/sprites/enemy_expired_can.png',
  spoiled_soda: '/assets/sprites/enemy_spoiled_soda.png',
  frozen_meal: '/assets/sprites/enemy_frozen_meal.png',
  boss_pallet_golem: '/assets/sprites/boss_pallet_golem.png',
  boss_soda_baron: '/assets/sprites/boss_soda_baron.png',
  boss_freezer_king: '/assets/sprites/boss_freezer_king.png',
};

const BESTIARY_SIGILS = {
  weeping_mannequin: { code: 'WM', accent: '#e2e8f0', bg: '#1e293b' },
  spill_spitter: { code: 'SP', accent: '#bef264', bg: '#1a2e05' },
  frost_crawler: { code: 'FC', accent: '#67e8f9', bg: '#083344' },
  pallet_hauler: { code: 'PH', accent: '#fbbf24', bg: '#451a03' },
  grease_fiend: { code: 'GF', accent: '#fb923c', bg: '#431407' },
  wet_slinker: { code: 'WS', accent: '#2dd4bf', bg: '#042f2e' },
  receipt_wraith: { code: 'RW', accent: '#fef08a', bg: '#14532d' },
};

function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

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
 * Renders the Midnight Markdown gritty ink-spine & torn-strip Main Menu
 * floating over the desaturated live supermarket canvas, plus Field Manual,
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
    this._handbookTab = 'records';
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

      const tabBtn = event.target.closest('[data-handbook-tab]');
      if (tabBtn) {
        const nextTab = tabBtn.dataset.handbookTab;
        if (nextTab === 'records' || nextTab === 'bestiary' || nextTab === 'relics') {
          this._handbookTab = nextTab;
          this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
          this.render(this.runState.getSnapshot());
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

      if (action === 'cycle-loadout' || action === 'next-weapon') {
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

      if (action === 'goto-handbook') {
        this.view = 'handbook';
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

      if (action === 'cycle-touch-controls') {
        this.runState.cycleTouchControlsMode?.();
        return;
      }

      if (action === 'open-hub') {
        const screen = actionEl.dataset.hubTarget || 'profile';
        this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
        this.bus?.emit('ui:open_hub', { screen });
        return;
      }

      if (action === 'open-admin') {
        this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
        this.bus?.emit('ui:open_admin', { module: 'overview' });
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
      if (typeof document !== 'undefined') {
        const tag = event.target?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) {
          return;
        }
        if (
          document.getElementById('hub-root')?.classList?.contains('is-open') ||
          document.getElementById('admin-root')?.classList?.contains('is-open')
        ) {
          return;
        }
      }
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
        } else if (selectedKey === 'loadout_cycle') {
          this._cycleSelectedWeapon(1);
        } else if (selectedKey === 'upgrades') {
          this.view = 'upgrades';
          this._mixerOpen = false;
          this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
          this.render(snap);
        } else if (selectedKey === 'locker') {
          this.view = 'loadout';
          this._mixerOpen = false;
          this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
          this.render(snap);
        } else if (selectedKey === 'handbook') {
          this.view = 'handbook';
          this._mixerOpen = false;
          this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
          this.render(snap);
        } else if (selectedKey === 'manual') {
          this.view = 'manual';
          this._mixerOpen = false;
          this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
          this.render(snap);
        } else if (selectedKey === 'audio') {
          this._mixerOpen = !this._mixerOpen;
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
          viewName === 'handbook' ||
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
      btn.textContent = this._isFullscreen ? 'EXIT FULL [F]' : 'FULLSCREEN [F]';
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
          <span class="mm-curtain-time">11:58:42 PM · PUREGOLD #13</span>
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
   * Renders the painterly ink-slash Main Menu layout:
   * Left haunting supermarket emblem + central angled vertical black ink spine +
   * stacked torn charcoal strips fanning right with inverted bone-ivory active highlight.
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
    const spriteSrc = WEAPON_SPRITES[weaponDef.id] || WEAPON_SPRITES.cart;

    const weaponPips = WEAPON_IDS.map((id) => {
      const def = WEAPONS[id];
      const active = id === weaponDef.id;
      return `
        <button
          type="button"
          class="mm-ink-pip${active ? ' is-active' : ''}"
          data-select-weapon="${id}"
          title="${def.tiers[1].name}"
          aria-label="Equip ${def.tiers[1].name}"
        ></button>
      `;
    }).join('');

    const bestiarySeen = BESTIARY_ENTRIES.filter((entry) =>
      entry.category === 'boss'
        ? Boolean(state.bestiary?.bosses?.[entry.id]?.seen)
        : Boolean(state.bestiary?.enemies?.[entry.id]?.seen)
    ).length;

    const stampIconHtml = `<img class="ui-stamp-icon" src="${HUD_ICONS.stamps}" alt="" aria-hidden="true" />`;
    const recordText =
      lifetime.runsCompleted > 0
        ? `BEST ${formatTime(lifetime.bestTimeSec)} · ${lifetime.runsCompleted} SHIFTS · ${stampIconHtml} ${stamps}`
        : `PUREGOLD BRANCH #13 · NIGHT SHIFT 12:00 AM → 06:00 AM · ${stampIconHtml} ${stamps}`;

    const touchMode = state.touchControlsMode || 'auto';
    const touchClass = touchMode === 'off' ? ' is-off' : ' is-on';
    const audioDrawer = this._mixerOpen
      ? `
        <div class="mm-ink-audio-drawer" data-testid="menu-audio-mixer">
          <div class="mm-ink-drawer-toggles">
            <button
              type="button"
              class="mm-ink-mini-btn${bgmOn ? ' is-on' : ' is-off'}"
              data-action="toggle-bgm"
              data-testid="menu-bgm-toggle"
              aria-pressed="${String(!bgmOn)}"
            >♫ MUSIC: ${bgmOn ? 'ON' : 'OFF'}</button>
            <button
              type="button"
              class="mm-ink-mini-btn${sfxOn ? ' is-on' : ' is-off'}"
              data-action="toggle-sfx"
              data-testid="menu-sfx-toggle"
              aria-pressed="${String(!sfxOn)}"
            >SFX: ${sfxOn ? 'ON' : 'OFF'}</button>
            <button
              type="button"
              class="mm-ink-mini-btn mm-ink-mini-btn--full${touchClass}"
              data-action="cycle-touch-controls"
              data-testid="menu-touch-toggle"
              aria-pressed="${String(touchMode === 'on')}"
            >📱 TOUCH UI: ${touchMode.toUpperCase()}</button>
          </div>
          <div class="mm-mixer-row">
            <span class="mm-mixer-label">MUSIC</span>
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
            <span class="mm-mixer-label">SFX</span>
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
      <!-- Painterly gritty charcoal/fog atmospheric layer over live supermarket -->
      <div class="mm-ink-backdrop" aria-hidden="true">
        <div class="mm-ink-fog"></div>
        <div class="mm-ink-slash mm-ink-slash--1"></div>
        <div class="mm-ink-slash mm-ink-slash--2"></div>
        <div class="mm-ink-slash mm-ink-slash--3"></div>
        <div class="mm-ink-slash mm-ink-slash--4"></div>
        <div class="mm-ink-vignette"></div>
        <div class="mm-live-scanlines"></div>
      </div>

      <section class="mm-ink-stage" aria-label="Midnight Markdown Main Menu">
        <!-- Left Focal Emblem: Haunting Supermarket Weapon Relic & Stalker Eyes -->
        <div class="mm-ink-left" data-testid="menu-loadout-preview">
          <div class="mm-relic-frame">
            <div class="mm-relic-halo" aria-hidden="true"></div>
            <div class="mm-relic-eyes" aria-hidden="true">
              <span class="mm-relic-eye mm-relic-eye--left"></span>
              <span class="mm-relic-eye mm-relic-eye--right"></span>
            </div>
            <div class="mm-relic-barcode" aria-hidden="true"></div>
            <img class="mm-relic-sprite" src="${spriteSrc}" alt="${tier1.name}" />
          </div>

          <div class="mm-relic-plate">
            <div class="mm-relic-head">
              <span class="mm-relic-kicker">EQUIPPED STARTER // $0.00</span>
              <div class="mm-relic-pips" role="group" aria-label="Starter weapon selector">
                ${weaponPips}
              </div>
            </div>
            <h2 class="mm-relic-name">${tier1.name.toUpperCase()}</h2>
            <div class="mm-relic-stats">
              ${common.label.toUpperCase()} ${common.multiplier.toFixed(1)}× · <strong>${boostedDamage} DMG</strong> · ${cooldownSec}s
            </div>
            <p class="mm-relic-desc">${tier1.summary}</p>
            <div class="mm-relic-evolve">T2 → ${tier2.name}</div>
          </div>
        </div>

        <!-- Center-Left Angled Black Ink Spine + Right-Fanning Stacked Torn Strips -->
        <div class="mm-ink-cluster">
          <div class="mm-ink-spine" aria-label="Midnight Markdown">
            <div class="mm-spine-inner">
              <span class="mm-spine-sub">PUREGOLD #13 · 12:00 AM</span>
              <h1 class="mm-spine-title">MIDNIGHT MARKDOWN</h1>
            </div>
          </div>

          <nav class="mm-ink-strips" aria-label="Primary Menu">
            <button
              type="button"
              class="mm-strip mm-strip--1${this._focusedMenuIdx === 0 ? ' is-focused' : ''}"
              data-menu-idx="0"
              data-action="start-shift"
              data-testid="menu-play-btn"
            >
              <span class="mm-strip-label">START SHIFT</span>
              <span class="mm-strip-meta">CLOCK IN</span>
            </button>

            <button
              type="button"
              class="mm-strip mm-strip--2${this._focusedMenuIdx === 1 ? ' is-focused' : ''}"
              data-menu-idx="1"
              data-action="cycle-loadout"
              data-testid="menu-cycle-loadout"
              title="Click or press Left/Right arrows to swap starter weapon"
            >
              <span class="mm-strip-label">LOADOUT: ${tier1.name.toUpperCase()}</span>
              <span class="mm-strip-meta">‹ SWAP ›</span>
            </button>

            <button
              type="button"
              class="mm-strip mm-strip--3${this._focusedMenuIdx === 2 ? ' is-focused' : ''}"
              data-menu-idx="2"
              data-action="goto-upgrades"
              data-testid="menu-upgrades-btn"
            >
              <span class="mm-strip-label">PERMANENT PERKS</span>
              <span class="mm-strip-meta">${stampIconHtml} ${stamps}</span>
            </button>

            <button
              type="button"
              class="mm-strip mm-strip--4${this._focusedMenuIdx === 3 ? ' is-focused' : ''}"
              data-menu-idx="3"
              data-action="goto-loadout"
              data-testid="menu-open-locker"
            >
              <span class="mm-strip-label">STARTER LOCKER</span>
              <span class="mm-strip-meta">ALL 5</span>
            </button>

            <button
              type="button"
              class="mm-strip mm-strip--5${this._focusedMenuIdx === 4 ? ' is-focused' : ''}"
              data-menu-idx="4"
              data-action="goto-handbook"
              data-testid="menu-handbook-btn"
            >
              <span class="mm-strip-label">SHIFT LOG &amp; BESTIARY</span>
              <span class="mm-strip-meta">${bestiarySeen}/${BESTIARY_ENTRIES.length}</span>
            </button>

            <button
              type="button"
              class="mm-strip mm-strip--6${this._focusedMenuIdx === 5 ? ' is-focused' : ''}"
              data-menu-idx="5"
              data-action="goto-manual"
              data-testid="menu-manual-btn"
            >
              <span class="mm-strip-label">FIELD MANUAL</span>
              <span class="mm-strip-meta">INTEL</span>
            </button>

            <button
              type="button"
              class="mm-strip mm-strip--7${this._focusedMenuIdx === 6 ? ' is-focused' : ''}"
              data-menu-idx="6"
              data-action="toggle-mixer"
              data-testid="menu-mixer-toggle"
            >
              <span class="mm-strip-label">AUDIO &amp; OPTIONS</span>
              <span class="mm-strip-meta">♫ ${bgmOn ? 'ON' : 'OFF'} · SFX ${sfxOn ? 'ON' : 'OFF'}</span>
            </button>

            ${audioDrawer}
          </nav>
        </div>

        <!-- Subtle Bottom Corner Bar for 1-Click Audio/Fullscreen + Shift Record -->
        <footer class="mm-ink-corner-bar">
          <span class="mm-ink-record">${recordText}</span>
          <div class="mm-ink-quick-utils">
            ${
              this._mixerOpen
                ? ''
                : `
              <button
                type="button"
                class="mm-ink-util${bgmOn ? ' is-on' : ' is-off'}"
                data-action="toggle-bgm"
                data-testid="menu-bgm-toggle"
                aria-pressed="${String(!bgmOn)}"
              >♫ ${bgmOn ? 'ON' : 'OFF'}</button>
              <button
                type="button"
                class="mm-ink-util${sfxOn ? ' is-on' : ' is-off'}"
                data-action="toggle-sfx"
                data-testid="menu-sfx-toggle"
                aria-pressed="${String(!sfxOn)}"
              >SFX ${sfxOn ? 'ON' : 'OFF'}</button>
            `
            }
            <button
              type="button"
              class="mm-ink-util mm-ink-util--hub"
              data-action="open-hub"
              data-hub-target="profile"
              data-testid="menu-open-hub-btn"
            >CLERK HUB</button>
            <button
              type="button"
              class="mm-ink-util"
              data-action="open-hub"
              data-hub-target="inventory"
              data-testid="menu-open-inventory-btn"
            >CASE</button>
            <button
              type="button"
              class="mm-ink-util"
              data-action="open-hub"
              data-hub-target="leaderboards"
              data-testid="menu-open-lb-btn"
            >RANKS</button>
            <button
              type="button"
              class="mm-ink-util"
              data-action="open-hub"
              data-hub-target="daily-challenges"
              data-testid="menu-open-daily-btn"
            >DAILIES</button>
            <button
              type="button"
              class="mm-ink-util mm-ink-util--admin"
              data-action="open-admin"
              data-testid="menu-open-admin-btn"
            >STORE OPS</button>
            <button
              type="button"
              class="mm-ink-util"
              data-action="toggle-fullscreen"
              data-testid="menu-fullscreen-toggle"
            >${this._isFullscreen ? 'EXIT FULL [F]' : 'FULLSCREEN [F]'}</button>
          </div>
        </footer>
      </section>
    `;
  }

  /**
   * Renders the dark-terminal Night-Shift Field Manual overlay.
   */
  _renderManualView() {
    return `
      <div class="mm-ink-backdrop mm-ink-backdrop--deep" aria-hidden="true">
        <div class="mm-ink-vignette"></div>
        <div class="mm-live-scanlines"></div>
      </div>
      <section class="mm-manual-panel" aria-label="Night-Shift Field Manual">
        <header class="mm-manual-head">
          <button
            type="button"
            class="mm-ink-util"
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
              <li><strong>Shadow Flanking AI:</strong> Expired stock avoids your direct raycasted beam and circles behind you in darkness.</li>
              <li><strong>Flash Dash [SPACE / SHIFT]:</strong> Burst forward with brief invulnerability and unleash a blinding strobe flare that stuns pursuers and petrifies Mannequins.</li>
              <li><strong>Controls:</strong> <strong>WASD / Arrows</strong> move (or virtual stick on touch), <strong>[M]</strong> toggles Radar, <strong>[ESC]</strong> pauses, <strong>[1][2][3] / [R]</strong> picks drafts.</li>
            </ul>
          </article>

          <article class="mm-manual-card">
            <h2 class="mm-manual-card-title">02 // RELIC EVOLUTIONS &amp; FLOORS</h2>
            <ul class="mm-manual-list">
              <li><strong>Tier 3 Relics:</strong> Max a weapon to <strong>Tier 2</strong> and draft its paired passive skill to unlock its <strong>Awakened Relic Form (+35% DMG)</strong> in Checkout Roulette.</li>
              <li><strong>Supply Chests:</strong> Follow glowing amber crates (gold diamonds on Radar) for free heals, credits, or bonus upgrade rolls.</li>
              <li><strong>Deeper Floors:</strong> Escalators warp between Main Market, Cold Storage, Stockroom, and Deli — each with exclusive horrors and higher Time Loop distortion.</li>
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
              <div class="mm-intel-chip">
                <span class="mm-intel-sigil" style="--sigil-accent:#e2e8f0;--sigil-bg:#1e293b">WM</span>
                <div>
                  <strong>${ENEMIES.weeping_mannequin.name}</strong>
                  <span>Petrifies in your direct flashlight cone; sprints in darkness · ${ENEMIES.weeping_mannequin.hp} HP</span>
                </div>
              </div>
              <div class="mm-intel-chip">
                <span class="mm-intel-sigil" style="--sigil-accent:#bef264;--sigil-bg:#1a2e05">SP</span>
                <div>
                  <strong>${ENEMIES.spill_spitter.name}</strong>
                  <span>Keeps mid-range and lobs acid globs leaving toxic puddles · ${ENEMIES.spill_spitter.hp} HP</span>
                </div>
              </div>
            </div>
          </article>
        </div>

        <footer class="mm-manual-foot">
          <button
            type="button"
            class="tk-btn tk-btn--yellow"
            data-action="start-shift"
          >
            CLOCK IN WITH ${WEAPONS[this._selectedWeaponId].tiers[1].name.toUpperCase()} →
          </button>
        </footer>
      </section>
    `;
  }

  /**
   * Renders the dark-terminal Employee Handbook: Shift History, Personal Bests, Bestiary & Relic Recipes.
   */
  _renderHandbookView(state) {
    const lifetime = state.lifetimeStats || {};
    const history = Array.isArray(state.shiftHistory) ? state.shiftHistory : [];
    const bestiary = state.bestiary || {};
    const unlockedEvos = new Set(bestiary.evolutions || []);
    const activeTab = this._handbookTab || 'records';

    const bestLoopLabel =
      lifetime.runsCompleted > 0 ? `#${(lifetime.bestLoopCount || 0) + 1}` : '—';

    let bodyHtml = '';
    if (activeTab === 'records') {
      const shiftRowsHtml =
        history.length > 0
          ? history
              .map((entry) => {
                const starterName =
                  WEAPONS[entry.starterWeaponId]?.tiers?.[1]?.name ||
                  entry.starterWeaponId ||
                  'Cart';
                const outcomeLabel =
                  entry.outcome === 'clocked_out' ? 'CLOCKED OUT' : 'OVERRUN';
                const weaponTags = (entry.weapons || [])
                  .map((w) => {
                    const name = WEAPONS[w.id]?.tiers?.[w.tier]?.name || w.id;
                    const cls = (w.tier || 1) >= 3 ? 'ink-badge--relic' : 'ink-badge--newsprint';
                    return `<span class="ink-badge ${cls}">${escapeHtml(name)} T${w.tier || 1}</span>`;
                  })
                  .join('');

                return `
                  <article class="mm-shift-row">
                    <div class="mm-shift-main">
                      <div class="mm-shift-head">
                        <span class="ink-badge ${
                          entry.outcome === 'clocked_out' ? 'ink-badge--yellow' : 'ink-badge--red'
                        }">${outcomeLabel}</span>
                        <strong>SHIFT #${String(entry.id || 1).padStart(3, '0')}</strong>
                        <span class="mm-shift-starter">${escapeHtml(starterName)} · ${escapeHtml(
                          entry.floorCode || '1F'
                        )}</span>
                      </div>
                      <div class="mm-shift-weapons">${weaponTags}</div>
                    </div>
                    <div class="mm-shift-metrics">
                      <span>TIME <strong>${formatTime(entry.timeSec || 0)}</strong></span>
                      <span>LOOP <strong>#${entry.loopCount || 1}</strong></span>
                      <span>KILLS <strong>${entry.kills || 0}</strong></span>
                      <span class="mm-shift-stamps">+${entry.stampsEarned || 0} ★</span>
                    </div>
                  </article>
                `;
              })
              .join('')
          : '<div class="mm-handbook-empty">No shifts logged yet. Clock in and survive to print your first shift receipt!</div>';

      bodyHtml = `
        <div class="mm-handbook-kpis" data-testid="handbook-kpis">
          <div class="mm-kpi-box">
            <span class="mm-kpi-kicker">BEST SURVIVAL</span>
            <strong class="mm-kpi-val">${formatTime(lifetime.bestTimeSec || 0)}</strong>
          </div>
          <div class="mm-kpi-box">
            <span class="mm-kpi-kicker">MOST KILLS</span>
            <strong class="mm-kpi-val">${lifetime.bestKills || 0}</strong>
          </div>
          <div class="mm-kpi-box">
            <span class="mm-kpi-kicker">DEEPEST LOOP</span>
            <strong class="mm-kpi-val">${bestLoopLabel}</strong>
          </div>
          <div class="mm-kpi-box">
            <span class="mm-kpi-kicker">BEST BOSSES</span>
            <strong class="mm-kpi-val">${lifetime.bestBossKills || 0}</strong>
          </div>
          <div class="mm-kpi-box">
            <span class="mm-kpi-kicker">SHIFTS LOGGED</span>
            <strong class="mm-kpi-val">${lifetime.runsCompleted || 0}</strong>
          </div>
          <div class="mm-kpi-box">
            <span class="mm-kpi-kicker">LIFETIME KILLS</span>
            <strong class="mm-kpi-val">${lifetime.totalKills || 0}</strong>
          </div>
        </div>
        <div class="mm-shift-list" data-testid="handbook-shift-list">
          ${shiftRowsHtml}
        </div>
      `;
    } else if (activeTab === 'bestiary') {
      const cardsHtml = BESTIARY_ENTRIES.map((entry) => {
        const record =
          entry.category === 'boss'
            ? bestiary.bosses?.[entry.id]
            : bestiary.enemies?.[entry.id];
        const discovered = Boolean(record?.seen);
        const kills = record?.kills || 0;
        const sprite = BESTIARY_SPRITES[entry.id];
        const sigil = BESTIARY_SIGILS[entry.id] || {
          code: '??',
          accent: '#facc15',
          bg: '#18181b',
        };
        const thumbHtml = sprite
          ? `<img class="mm-bestiary-sprite" src="${sprite}" alt="${
              discovered ? escapeHtml(entry.name) : 'Undiscovered threat'
            }" />`
          : `<span class="mm-intel-sigil" style="--sigil-accent:${sigil.accent};--sigil-bg:${sigil.bg}">${sigil.code}</span>`;

        return `
          <article class="mm-bestiary-card${discovered ? '' : ' is-locked'}" data-testid="bestiary-card-${entry.id}">
            <div class="mm-bestiary-thumb">${thumbHtml}</div>
            <div class="mm-bestiary-copy">
              <div class="mm-bestiary-top">
                <span class="ink-badge ${
                  entry.category === 'boss' ? 'ink-badge--red' : 'ink-badge--ink'
                }">${escapeHtml(entry.threat)}</span>
                <span class="mm-bestiary-floor">${escapeHtml(entry.floorTag)}</span>
              </div>
              <h3 class="mm-bestiary-name">${
                discovered ? escapeHtml(entry.name) : 'REDACTED // UNDISCOVERED'
              }</h3>
              <p class="mm-bestiary-tip">${
                discovered
                  ? escapeHtml(entry.tip)
                  : `Encounter this anomaly on ${escapeHtml(entry.floorTag)} to unlock file.`
              }</p>
              <span class="mm-bestiary-kills">${
                discovered ? `Cleared: ${kills}` : 'STATUS: UNSEEN'
              }</span>
            </div>
          </article>
        `;
      }).join('');

      bodyHtml = `<div class="mm-bestiary-grid" data-testid="handbook-bestiary-grid">${cardsHtml}</div>`;
    } else {
      const recipesHtml = WEAPON_IDS.map((weaponId) => {
        const evo = WEAPON_EVOLUTIONS[weaponId];
        if (!evo) return '';
        const weaponDef = WEAPONS[weaponId];
        const skillDef = SKILLS[evo.requiredSkillId];
        const unlocked = unlockedEvos.has(weaponId);
        const sprite = WEAPON_SPRITES[weaponId] || WEAPON_SPRITES.cart;

        return `
          <article class="mm-relic-card${unlocked ? ' is-unlocked' : ''}" data-testid="relic-recipe-${weaponId}">
            <div class="mm-relic-card-top">
              <span class="ink-badge ${unlocked ? 'ink-badge--relic' : 'ink-badge--newsprint'}">${
                unlocked ? '★ AWAKENED' : 'UNFORGED'
              }</span>
              <span class="mm-relic-req">T2 + ${escapeHtml(skillDef?.name || evo.requiredSkillId)}</span>
            </div>
            <div class="mm-relic-card-body">
              <img class="mm-relic-card-sprite" src="${sprite}" alt="${escapeHtml(evo.name)}" />
              <div>
                <h3 class="mm-relic-card-title">${escapeHtml(evo.name)}</h3>
                <span class="mm-relic-card-sub">${escapeHtml(
                  weaponDef?.tiers?.[2]?.name || weaponId
                )} → Tier 3 Relic (+35% DMG)</span>
                <p class="mm-relic-card-desc">${escapeHtml(evo.summary)}</p>
              </div>
            </div>
          </article>
        `;
      }).join('');

      bodyHtml = `<div class="mm-relic-grid" data-testid="handbook-relic-grid">${recipesHtml}</div>`;
    }

    return `
      <div class="mm-ink-backdrop mm-ink-backdrop--deep" aria-hidden="true">
        <div class="mm-ink-vignette"></div>
        <div class="mm-live-scanlines"></div>
      </div>
      <section class="mm-manual-panel mm-handbook-panel" aria-label="Employee Shift Log and Bestiary">
        <header class="mm-manual-head">
          <button
            type="button"
            class="mm-ink-util"
            data-action="back-menu"
            data-testid="handbook-back-btn"
          >
            ← MAIN MENU [ESC]
          </button>
          <div class="mm-manual-title-wrap">
            <span class="mm-manual-kicker">PUREGOLD #13 // ARCHIVES &amp; THREAT LOG</span>
            <h1 class="mm-manual-title">SHIFT LOG &amp; BESTIARY</h1>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <button
              type="button"
              class="mm-ink-util mm-ink-util--hub"
              data-action="open-hub"
              data-hub-target="bestiary"
              data-testid="handbook-open-full-archive-btn"
            >FULL ARCHIVE &amp; ANALYTICS →</button>
            <span class="mm-stamp-counter"><img class="ui-stamp-icon" src="${HUD_ICONS.stamps}" alt="" aria-hidden="true" /> ${state.stamps ?? 0} STAMPS</span>
          </div>
        </header>

        <nav class="mm-handbook-tabs" role="tablist" aria-label="Handbook Sections">
          <button
            type="button"
            role="tab"
            class="mm-handbook-tab${activeTab === 'records' ? ' is-active' : ''}"
            aria-selected="${String(activeTab === 'records')}"
            data-handbook-tab="records"
            data-testid="handbook-tab-records"
          >
            RECORDS &amp; SHIFTS (${history.length})
          </button>
          <button
            type="button"
            role="tab"
            class="mm-handbook-tab${activeTab === 'bestiary' ? ' is-active' : ''}"
            aria-selected="${String(activeTab === 'bestiary')}"
            data-handbook-tab="bestiary"
            data-testid="handbook-tab-bestiary"
          >
            BESTIARY (${BESTIARY_ENTRIES.length})
          </button>
          <button
            type="button"
            role="tab"
            class="mm-handbook-tab${activeTab === 'relics' ? ' is-active' : ''}"
            aria-selected="${String(activeTab === 'relics')}"
            data-handbook-tab="relics"
            data-testid="handbook-tab-relics"
          >
            RELIC RECIPES (${unlockedEvos.size}/${WEAPON_IDS.length})
          </button>
        </nav>

        <div class="mm-handbook-body">
          ${bodyHtml}
        </div>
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
      <div class="mm-ink-backdrop mm-ink-backdrop--deep" aria-hidden="true">
        <div class="mm-ink-vignette"></div>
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
            <span class="upgrades-wallet-led" data-testid="upgrades-stamps-wallet"><img class="ui-stamp-icon" src="${HUD_ICONS.stamps}" alt="" aria-hidden="true" /> ${stamps} STAMPS</span>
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
      <div class="mm-ink-backdrop mm-ink-backdrop--deep" aria-hidden="true">
        <div class="mm-ink-vignette"></div>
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
            <span class="ink-badge ink-badge--red">PUREGOLD #13 RADIO</span>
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
      this._handbookTab,
      this._audioPromptResolved,
      this._selectedWeaponId,
      this._mixerOpen,
      this._isFullscreen,
      Boolean(state.bgmMuted),
      Boolean(state.sfxMuted),
      state.touchControlsMode || 'auto',
      state.stamps,
      upgradesKey,
      state.lifetimeStats?.runsCompleted || 0,
      state.shiftHistory?.length || 0,
      Object.keys(state.bestiary?.enemies || {}).length,
      Object.keys(state.bestiary?.bosses || {}).length,
      state.bestiary?.evolutions?.length || 0,
    ].join('|');

    if (sig !== this._lastRenderSignature || !this.el.parentNode) {
      this._lastRenderSignature = sig;
      if (this.view === 'loadout') {
        this.el.innerHTML = this._renderLoadoutView(state);
      } else if (this.view === 'upgrades') {
        this.el.innerHTML = this._renderUpgradesView(state);
      } else if (this.view === 'handbook') {
        this.el.innerHTML = this._renderHandbookView(state);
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
