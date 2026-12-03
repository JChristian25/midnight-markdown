import { canHandleShortcut } from '../shared/uiNavigation.js';
import './hub.css';
import { HUD_ICONS, WEAPONS } from '../../config/catalog.js';
import { DATA_STATES } from '../../data/contracts.js';
import { escapeHtml, openConfirmModal, pushToast } from '../shared/uiHelpers.js';
import { AchievementsScreen } from './screens/AchievementsScreen.js';
import { AnalyticsScreen } from './screens/AnalyticsScreen.js';
import { BestiaryScreen } from './screens/BestiaryScreen.js';
import { DailyChallengesScreen } from './screens/DailyChallengesScreen.js';
import { InventoryScreen } from './screens/InventoryScreen.js';
import { LeaderboardsScreen } from './screens/LeaderboardsScreen.js';
import { ProfileScreen } from './screens/ProfileScreen.js';
import { RunHistoryScreen } from './screens/RunHistoryScreen.js';
import { RunSummaryScreen } from './screens/RunSummaryScreen.js';
import { TransactionsScreen } from './screens/TransactionsScreen.js';

const HUB_TABS = [
  { id: 'profile', label: 'Profile', kicker: 'ID-13' },
  { id: 'inventory', label: 'Inventory', kicker: 'CASE' },
  { id: 'daily-challenges', label: 'Daily Challenges', kicker: 'MIRROR' },
  { id: 'leaderboards', label: 'Leaderboards', kicker: 'TOP' },
  { id: 'run-history', label: 'Run History', kicker: 'TAPE' },
  { id: 'run-summary', label: 'Run Summary', kicker: 'RECAP' },
  { id: 'achievements', label: 'Achievements', kicker: 'MEDALS' },
  { id: 'bestiary', label: 'Bestiary', kicker: 'FBC-13' },
  { id: 'transactions', label: 'Transactions', kicker: 'POS' },
  { id: 'analytics', label: 'Analytics', kicker: 'TELEM' },
];

const SCREEN_CLASSES = {
  profile: ProfileScreen,
  inventory: InventoryScreen,
  'daily-challenges': DailyChallengesScreen,
  leaderboards: LeaderboardsScreen,
  'run-history': RunHistoryScreen,
  'run-summary': RunSummaryScreen,
  achievements: AchievementsScreen,
  bestiary: BestiaryScreen,
  transactions: TransactionsScreen,
  analytics: AnalyticsScreen,
};

/**
 * Unified Midnight Markdown Player Hub Shell mounted in #hub-root.
 * Hosts all 10 distinct player progression, archive, ledger, and inventory screens
 * without interfering with Phaser gameplay or #game-shell touch controls when closed.
 */
export class PlayerHubShell {
  /**
   * @param {{ root: HTMLElement, dataService: import('../../data/dataService.js').GameDataService, bus: import('../../state/events.js').EventBus, runState: import('../../state/runState.js').RunState }} options
   */
  constructor({ root, dataService, bus, runState }) {
    this.root = root;
    this.dataService = dataService;
    this.bus = bus;
    this.runState = runState;

    this._isOpen = false;
    this._activeScreenId = 'profile';
    this._activeParams = {};
    this._activeInstance = null;

    this.el = document.createElement('div');
    this.el.className = 'hub-shell';
    this.el.dataset.testid = 'player-hub';
    this.el.hidden = true;
    this._buildDom();

    this._onClick = (event) => {
      const tabBtn = event.target.closest('[data-hub-tab]');
      if (tabBtn) {
        const nextId = tabBtn.dataset.hubTab;
        if (SCREEN_CLASSES[nextId]) {
          this.open(nextId, {});
        }
        return;
      }

      const simBtn = event.target.closest('[data-hub-sim]');
      if (simBtn) {
        const nextMode = simBtn.dataset.hubSim;
        this.dataService.setSimulatedState('global', nextMode);
        this._syncChrome();
        this._mountActiveScreen();
        return;
      }

      const actionBtn = event.target.closest('[data-hub-action]');
      if (!actionBtn) return;
      const action = actionBtn.dataset.hubAction;
      if (action === 'close') {
        this.close();
      } else if (action === 'open-admin') {
        this.close();
        this.bus?.emit('ui:open_admin', { module: 'overview' });
      }
    };

    this._onKeyDown = (event) => {
      if (!this._isOpen || !canHandleShortcut(event, this.el)) return;
      if (event.key === 'Escape') {
        if (this.el.querySelector('[data-testid="confirm-modal"]')) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        this.close();
      }
    };

    this.el.addEventListener('click', this._onClick);
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown, true);
    }

    this._unsubDb = this.dataService.subscribe(() => {
      if (this._isOpen) {
        this._syncChrome();
      }
    });

    this._unsubs = [
      this.bus?.on?.('ui:open_hub', (payload) => {
        if (typeof payload === 'string') {
          this.open(payload, {});
        } else {
          this.open(payload?.screen || 'profile', payload?.params || {});
        }
      }),
      this.bus?.on?.('ui:close_hub', () => this.close()),
    ].filter(Boolean);
  }

  _buildDom() {
    const tabsHtml = HUB_TABS.map(
      (tab) => `
        <button
          type="button"
          class="hub-nav-tab"
          data-hub-tab="${tab.id}"
          data-testid="hub-tab-${tab.id}"
        >
          <span class="hub-nav-kicker">${tab.kicker}</span>
          <span class="hub-nav-label">${tab.label}</span>
        </button>
      `
    ).join('');

    this.el.innerHTML = `
      <div class="hub-ink-backdrop" aria-hidden="true">
        <div class="mm-ink-fog"></div>
        <div class="mm-ink-slash mm-ink-slash--1"></div>
        <div class="mm-ink-slash mm-ink-slash--2"></div>
        <div class="mm-ink-slash mm-ink-slash--3"></div>
        <div class="mm-ink-vignette"></div>
      </div>
      <header class="hub-topbar">
        <div class="hub-brand">
          <div class="hub-brand-spine">PUREGOLD #13</div>
          <div class="hub-brand-meta">
            <span class="hub-brand-kicker">NIGHT CREW TERMINAL</span>
            <h1 class="hub-brand-title">CLERK HUB &amp; ARCHIVES</h1>
          </div>
        </div>

        <div class="hub-topbar-right">
          <div class="hub-sim-group" role="group" aria-label="Telemetry State Simulator">
            <span class="hub-sim-label">POS LINK:</span>
            <button type="button" class="hub-sim-btn is-active" data-hub-sim="${DATA_STATES.NORMAL}" data-testid="hub-sim-normal">LIVE</button>
            <button type="button" class="hub-sim-btn" data-hub-sim="${DATA_STATES.LOADING}" data-testid="hub-sim-loading">LOAD</button>
            <button type="button" class="hub-sim-btn" data-hub-sim="${DATA_STATES.EMPTY}" data-testid="hub-sim-empty">EMPTY</button>
            <button type="button" class="hub-sim-btn" data-hub-sim="${DATA_STATES.ERROR}" data-testid="hub-sim-error">ERR</button>
          </div>

          <div class="hub-wallet-pill" data-testid="hub-wallet-pill">
            <img class="hub-wallet-icon" src="${HUD_ICONS.stamps}" alt="" aria-hidden="true" />
            <span data-hub-stamps>0</span>
            <small data-hub-starter>CART</small>
          </div>

          <button
            type="button"
            class="hub-top-btn hub-top-btn--admin"
            data-hub-action="open-admin"
            data-testid="hub-open-admin-btn"
          >STORE OPS</button>

          <button
            type="button"
            class="hub-top-btn hub-top-btn--close"
            data-hub-action="close"
            data-initial-focus
            data-testid="hub-close-btn"
          >← MAIN MENU [ESC]</button>
        </div>
      </header>

      <nav class="hub-navbar" aria-label="Player Hub Navigation">
        ${tabsHtml}
      </nav>

      <main class="hub-viewport" data-hub-viewport></main>
    `;

    this._viewport = this.el.querySelector('[data-hub-viewport]');
    this._stampsEl = this.el.querySelector('[data-hub-stamps]');
    this._starterEl = this.el.querySelector('[data-hub-starter]');
  }

  _syncChrome() {
    const tabs = this.el.querySelectorAll('[data-hub-tab]');
    for (const btn of tabs) {
      btn.classList.toggle('is-active', btn.dataset.hubTab === this._activeScreenId);
    }

    const activeMode = this.dataService.getSimulatedState('global');
    const simBtns = this.el.querySelectorAll('[data-hub-sim]');
    for (const btn of simBtns) {
      btn.classList.toggle('is-active', btn.dataset.hubSim === activeMode);
    }

    const player = this.dataService.db?.players?.find(
      (p) => p.id === this.dataService.db.currentPlayerId
    );
    const stamps = player?.stamps ?? this.runState?.stamps ?? 0;
    const starterId = player?.preferredWeaponId || this.runState?.lastStarterWeaponId || 'cart';
    const starterName = WEAPONS[starterId]?.tiers[1]?.name || starterId;
    if (this._stampsEl) {
      this._stampsEl.textContent = `${stamps} ★`;
    }
    if (this._starterEl) {
      this._starterEl.textContent = `${player?.callsign || 'MARCO_13'} · ${starterName.toUpperCase()}`;
    }

    // Highlight claimable count badges on Achievements / Daily Challenges tabs
    const claimableAch = (this.dataService.db?.achievements || []).filter(
      (a) => a.unlocked && !a.claimed
    ).length;
    const claimableDaily = (this.dataService.db?.dailyChallenges?.directives || []).filter(
      (d) => !d.claimed && d.progress >= d.target
    ).length;

    const achBtn = this.el.querySelector('[data-hub-tab="achievements"] .hub-nav-kicker');
    if (achBtn) achBtn.textContent = claimableAch > 0 ? `${claimableAch} NEW` : 'MEDALS';
    const dcBtn = this.el.querySelector('[data-hub-tab="daily-challenges"] .hub-nav-kicker');
    if (dcBtn) dcBtn.textContent = claimableDaily > 0 ? `${claimableDaily} READY` : 'MIRROR';
  }

  _mountActiveScreen() {
    if (this._activeInstance?.unmount) {
      this._activeInstance.unmount();
    }
    this._activeInstance = null;
    if (!this._viewport) return;
    this._viewport.innerHTML = '';

    const ScreenCtor = SCREEN_CLASSES[this._activeScreenId] || ProfileScreen;
    this._activeInstance = new ScreenCtor({
      dataService: this.dataService,
      navigate: (screenId, params = {}) => this.open(screenId, params),
      openConfirm: (opts) => openConfirmModal({ host: this.el, ...opts }),
      notify: (opts) => pushToast(this.el, opts),
      bus: this.bus,
      runState: this.runState,
    });
    this._activeInstance.mount(this._viewport, this._activeParams);
  }

  open(screenId = 'profile', params = {}) {
    this.bus?.emit('ui:close_admin');
    const resolved = SCREEN_CLASSES[screenId] ? screenId : 'profile';
    this._activeScreenId = resolved;
    this._activeParams = params || {};

    if (!this._isOpen) {
      this._isOpen = true;
      if (!this.el.parentNode && this.root) {
        this.root.appendChild(this.el);
      }
      this.el.hidden = false;
      this.el.classList.add('is-open');
      this.root?.classList?.add('is-open');
      this.bus?.emit('ui:fullscreen_shell_changed', { shell: 'hub', open: true });
    }

    this._syncChrome();
    this._mountActiveScreen();
  }

  close() {
    if (!this._isOpen) return;
    this._isOpen = false;
    this.bus?.emit('ui:fullscreen_shell_changed', { shell: 'hub', open: false });
    if (this._activeInstance?.unmount) {
      this._activeInstance.unmount();
    }
    this._activeInstance = null;
    this.el.hidden = true;
    this.el.classList.remove('is-open');
    this.root?.classList?.remove('is-open');
    if (this.el.parentNode) {
      this.el.remove();
    }
  }

  destroy() {
    this.close();
    this._unsubDb?.();
    for (const unsub of this._unsubs) unsub?.();
    this._unsubs = [];
    this.el.removeEventListener('click', this._onClick);
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown, true);
    }
    this.el.remove();
  }
}
