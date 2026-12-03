import { canHandleShortcut } from '../shared/uiNavigation.js';
import './admin.css';
import { DATA_STATES } from '../../data/contracts.js';
import { escapeHtml, openConfirmModal, pushToast } from '../shared/uiHelpers.js';
import { AuditLogsScreen } from './screens/AuditLogsScreen.js';
import { BalancingAnalyticsScreen } from './screens/BalancingAnalyticsScreen.js';
import { EconomyManagementScreen } from './screens/EconomyManagementScreen.js';
import { EnemyManagementScreen } from './screens/EnemyManagementScreen.js';
import { ItemManagementScreen } from './screens/ItemManagementScreen.js';
import { OperationsOverviewScreen } from './screens/OperationsOverviewScreen.js';
import { PlayerManagementScreen } from './screens/PlayerManagementScreen.js';
import { WeaponManagementScreen } from './screens/WeaponManagementScreen.js';

const ADMIN_MODULES = [
  { id: 'overview', code: '01', label: 'Operations Overview', shortcut: '1' },
  { id: 'weapons', code: '02', label: 'Weapon Management', shortcut: '2' },
  { id: 'enemies', code: '03', label: 'Enemy Management', shortcut: '3' },
  { id: 'items', code: '04', label: 'Item Management', shortcut: '4' },
  { id: 'players', code: '05', label: 'Player Management', shortcut: '5' },
  { id: 'economy', code: '06', label: 'Economy Management', shortcut: '6' },
  { id: 'balancing', code: '07', label: 'Game Balancing', shortcut: '7' },
  { id: 'audit', code: '08', label: 'Audit Logs', shortcut: '8' },
];

const SCREEN_CLASSES = {
  overview: OperationsOverviewScreen,
  weapons: WeaponManagementScreen,
  enemies: EnemyManagementScreen,
  items: ItemManagementScreen,
  players: PlayerManagementScreen,
  economy: EconomyManagementScreen,
  balancing: BalancingAnalyticsScreen,
  audit: AuditLogsScreen,
};

const SIM_MODES = [
  { mode: DATA_STATES.NORMAL, label: 'LIVE' },
  { mode: DATA_STATES.LOADING, label: 'LOADING' },
  { mode: DATA_STATES.EMPTY, label: 'EMPTY' },
  { mode: DATA_STATES.ERROR, label: 'ERROR' },
];

const STATUS_META = {
  [DATA_STATES.NORMAL]: { label: 'POS LINK ONLINE', tone: 'online' },
  [DATA_STATES.LOADING]: { label: 'POS LINK SYNCING', tone: 'loading' },
  [DATA_STATES.EMPTY]: { label: 'POS LINK EMPTY SIM', tone: 'empty' },
  [DATA_STATES.ERROR]: { label: 'POS LINK ERR 503', tone: 'error' },
};

/**
 * Full-viewport Store #13 Management Terminal workbench mounted separately from
 * the player Clerk Hub. Hosts all 8 Live-Ops, CRUD, Balance, and Audit modules.
 */
export class AdminTerminalShell {
  /**
   * @param {{ root: HTMLElement, dataService: import('../../data/dataService.js').GameDataService, bus: import('../../state/events.js').EventBus, runState: import('../../state/runState.js').RunState }} options
   */
  constructor({ root, dataService, bus, runState }) {
    this.root = root;
    this.dataService = dataService;
    this.bus = bus;
    this.runState = runState;

    this._isOpen = false;
    this._drawerOpen = false;
    this._activeModuleId = 'overview';
    this._activeParams = {};
    this._activeInstance = null;

    this.el = document.createElement('div');
    this.el.className = 'adm-shell';
    this.el.dataset.testid = 'admin-terminal';
    this.el.hidden = true;
    this._buildDom();

    if (this.root) {
      this.root.appendChild(this.el);
    }

    this._onClick = (event) => {
      const modBtn = event.target.closest('[data-adm-module]');
      if (modBtn) {
        const nextId = modBtn.dataset.admModule;
        if (SCREEN_CLASSES[nextId]) {
          this.open(nextId, {});
        }
        return;
      }

      const simBtn = event.target.closest('[data-adm-sim]');
      if (simBtn) {
        const nextMode = simBtn.dataset.admSim;
        this.dataService.setSimulatedState('global', nextMode);
        this._syncChrome();
        this._mountActiveScreen();
        return;
      }

      const actionBtn = event.target.closest('[data-adm-action]');
      if (!actionBtn) return;
      const action = actionBtn.dataset.admAction;

      if (action === 'close') {
        this.close();
        this.bus?.emit('ui:close_admin');
      } else if (action === 'open-hub') {
        this.bus?.emit('ui:close_admin');
        this.close();
        this.bus?.emit('ui:open_hub', { screen: 'profile' });
      } else if (action === 'toggle-drawer') {
        this._setDrawerOpen(!this._drawerOpen);
      } else if (action === 'close-drawer') {
        this._setDrawerOpen(false);
      } else if (action === 'reset-db') {
        this._handleResetDatabase();
      }
    };

    this._onKeyDown = (event) => {
      if (!this._isOpen || !canHandleShortcut(event, this.el)) return;

      if (this.el.querySelector('[data-testid="confirm-modal"]')) return;

      if (event.altKey && !event.ctrlKey && !event.metaKey) {
        const byShortcut = ADMIN_MODULES.find((m) => m.shortcut === event.key);
        if (byShortcut) {
          event.preventDefault();
          event.stopPropagation();
          this.open(byShortcut.id, {});
          return;
        }
      }

      if (event.key !== 'Escape') return;

      if (this._closeActiveScreenDrawer()) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      if (this._drawerOpen) {
        event.preventDefault();
        event.stopPropagation();
        this._setDrawerOpen(false);
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      this.close();
      this.bus?.emit('ui:close_admin');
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
      this.bus?.on?.('ui:open_admin', (payload) => {
        if (typeof payload === 'string') {
          this.open(payload, {});
        } else {
          this.open(payload?.module || payload?.screen || 'overview', payload?.params || {});
        }
      }),
      this.bus?.on?.('ui:close_admin', () => this.close()),
    ].filter(Boolean);
  }

  _buildDom() {
    const navHtml = ADMIN_MODULES.map(
      (mod) => `
        <button
          type="button"
          class="adm-nav-btn"
          data-adm-module="${mod.id}"
          data-testid="adm-nav-${mod.id}"
        >
          <span class="adm-nav-code">${mod.code}</span>
          <span class="adm-nav-label">${escapeHtml(mod.label)}</span>
          <span class="adm-nav-badge" data-adm-badge="${mod.id}">—</span>
        </button>
      `
    ).join('');

    const simHtml = SIM_MODES.map(
      (item) => `
        <button
          type="button"
          class="adm-sim-btn"
          data-adm-sim="${item.mode}"
          data-testid="adm-sim-${item.mode}"
        >${item.label}</button>
      `
    ).join('');

    this.el.innerHTML = `
      <div class="adm-ink-backdrop" aria-hidden="true">
        <div class="mm-ink-fog"></div>
        <div class="mm-ink-slash mm-ink-slash--1"></div>
        <div class="mm-ink-slash mm-ink-slash--3"></div>
        <div class="mm-ink-vignette"></div>
      </div>
      <div class="adm-rail-backdrop" data-adm-action="close-drawer" aria-hidden="true"></div>

      <aside class="adm-rail" aria-label="Store #13 Admin Navigation">
        <div class="adm-rail-head">
          <div class="adm-rail-brand">
            <span class="adm-rail-kicker">PUREGOLD LA TRINIDAD</span>
            <h2 class="adm-rail-title">STORE #13 // MANAGER OPS</h2>
            <span class="adm-rail-operator">OP: STORE_ADMIN_13 · CLEARANCE OMEGA</span>
          </div>
          <button
            type="button"
            class="adm-rail-close"
            data-adm-action="close-drawer"
            aria-label="Close Navigation Drawer"
            data-initial-focus
          >×</button>
        </div>

        <nav class="adm-rail-nav" aria-label="Admin Modules">
          ${navHtml}
        </nav>

        <div class="adm-rail-footer">
          <button
            type="button"
            class="adm-rail-action adm-rail-action--hub"
            data-adm-action="open-hub"
            data-testid="adm-open-hub-btn"
          >OPEN CLERK HUB</button>
          <button
            type="button"
            class="adm-rail-action adm-rail-action--exit"
            data-adm-action="close"
            data-testid="adm-return-game-btn"
          >RETURN TO GAME</button>
        </div>
      </aside>

      <div class="adm-main">
        <header class="adm-topbar">
          <div class="adm-topbar-left">
            <button
              type="button"
              class="adm-mobile-toggle"
              data-adm-action="toggle-drawer"
              data-testid="adm-drawer-toggle"
              aria-label="Toggle Navigation Drawer"
              aria-expanded="false"
            >☰ OPS</button>
            <div class="adm-topbar-heading">
              <div class="adm-breadcrumb" data-adm-breadcrumb>STORE #13 // MANAGER OPS / OPERATIONS OVERVIEW</div>
              <h1 class="adm-topbar-title" data-adm-title>Operations Overview</h1>
            </div>
          </div>

          <div class="adm-topbar-right">
            <div class="adm-pos-pill adm-status-pill is-online" data-adm-status data-testid="adm-pos-status">
              <span class="adm-status-dot" aria-hidden="true"></span>
              <span data-adm-status-text>POS LINK ONLINE</span>
            </div>

            <div class="adm-sim-group" role="group" aria-label="Data State Simulator">
              <span class="adm-sim-label">DATA SIM:</span>
              ${simHtml}
            </div>

            <button
              type="button"
              class="adm-top-btn adm-top-btn--danger"
              data-adm-action="reset-db"
              data-testid="adm-reset-db-btn"
            >RESET MOCK DB</button>

            <button
              type="button"
              class="adm-top-btn adm-top-btn--close"
              data-adm-action="close"
              data-testid="adm-exit-btn"
              data-initial-focus
            >× EXIT TERMINAL</button>
          </div>
        </header>

        <main class="adm-workspace" data-adm-workspace></main>
      </div>
    `;

    this._workspace = this.el.querySelector('[data-adm-workspace]');
    this._titleEl = this.el.querySelector('[data-adm-title]');
    this._breadcrumbEl = this.el.querySelector('[data-adm-breadcrumb]');
    this._statusEl = this.el.querySelector('[data-adm-status]');
    this._statusTextEl = this.el.querySelector('[data-adm-status-text]');
    this._drawerToggleBtn = this.el.querySelector('[data-adm-action="toggle-drawer"]');
  }

  _setDrawerOpen(nextOpen) {
    this._drawerOpen = Boolean(nextOpen);
    this.el.classList.toggle('is-drawer-open', this._drawerOpen);
    const rail = this.el.querySelector('.adm-rail');
    rail?.classList.toggle('is-drawer-open', this._drawerOpen);
    if (this._drawerOpen) {
      rail?.setAttribute('role', 'dialog');
      rail?.setAttribute('aria-modal', 'true');
    } else {
      rail?.removeAttribute('role');
      rail?.removeAttribute('aria-modal');
    }
    if (this._drawerToggleBtn) {
      this._drawerToggleBtn.setAttribute('aria-expanded', this._drawerOpen ? 'true' : 'false');
    }
  }

  _closeActiveScreenDrawer() {
    if (typeof this._activeInstance?.closeDrawer === 'function') {
      return Boolean(this._activeInstance.closeDrawer());
    }
    const openDrawer = this._workspace?.querySelector('.adm-drawer.is-open');
    if (openDrawer) {
      const closeBtn = openDrawer.querySelector('[data-drawer-close], [data-action="close-drawer"]');
      if (closeBtn) {
        closeBtn.click();
      } else {
        openDrawer.classList.remove('is-open');
      }
      return true;
    }
    return false;
  }

  async _handleResetDatabase() {
    const confirmed = await openConfirmModal({
      host: this.el,
      title: 'RESET MOCK DATABASE',
      message:
        'Restore all Branch #13 armory blueprints, hostiles, locker items, clerk accounts, economy settings, and audit logs to initial seed state?',
      confirmLabel: 'Reset Mock DB',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!confirmed) return;

    await this.dataService.resetMockDatabase();
    pushToast(this.el, {
      tag: 'DB RESET',
      message: 'Store #13 mock repository restored to factory seed.',
      tone: 'warning',
    });
    this._syncChrome();
    this._mountActiveScreen();
  }

  _syncChrome() {
    const activeMod = ADMIN_MODULES.find((m) => m.id === this._activeModuleId) || ADMIN_MODULES[0];
    if (this._titleEl) {
      this._titleEl.textContent = activeMod.label;
    }
    if (this._breadcrumbEl) {
      this._breadcrumbEl.textContent = `STORE #13 // MANAGER OPS / ${activeMod.label.toUpperCase()}`;
    }

    for (const btn of this.el.querySelectorAll('[data-adm-module]')) {
      btn.classList.toggle('is-active', btn.dataset.admModule === this._activeModuleId);
    }

    const activeMode = this.dataService.getSimulatedState('global');
    for (const btn of this.el.querySelectorAll('[data-adm-sim]')) {
      btn.classList.toggle('is-active', btn.dataset.admSim === activeMode);
    }

    const statusMeta = STATUS_META[activeMode] || STATUS_META[DATA_STATES.NORMAL];
    if (this._statusTextEl) {
      this._statusTextEl.textContent = statusMeta.label;
    }
    if (this._statusEl) {
      this._statusEl.className = `adm-pos-pill adm-status-pill is-${statusMeta.tone}`;
    }

    const db = this.dataService.db;
    if (!db) return;

    const flaggedCount = (db.players || []).filter(
      (p) => p.status === 'FLAGGED' || p.status === 'SUSPENDED'
    ).length;

    const badgeValues = {
      overview: db.liveOps?.doubleStampsActive ? '2×' : 'LIVE',
      weapons: String((db.weapons || []).length),
      enemies: String((db.enemies || []).length),
      items: String((db.items || []).length),
      players: flaggedCount > 0 ? `${flaggedCount}!` : String((db.players || []).length),
      economy: `${Number(db.economyConfig?.stampMultiplier || 1).toFixed(1)}×`,
      balancing: 'META',
      audit: String((db.auditLogs || []).length),
    };

    for (const [id, text] of Object.entries(badgeValues)) {
      const badgeEl = this.el.querySelector(`[data-adm-badge="${id}"]`);
      if (badgeEl) {
        badgeEl.textContent = text;
        badgeEl.classList.toggle('is-alert', id === 'players' && flaggedCount > 0);
      }
    }
  }

  _mountActiveScreen() {
    if (this._activeInstance?.unmount) {
      this._activeInstance.unmount();
    }
    this._activeInstance = null;
    if (!this._workspace) return;
    this._workspace.innerHTML = '';

    const ScreenCtor = SCREEN_CLASSES[this._activeModuleId] || OperationsOverviewScreen;
    this._activeInstance = new ScreenCtor({
      dataService: this.dataService,
      navigate: (mod, params = {}) => this.open(mod, params),
      openConfirm: (opts) => openConfirmModal({ host: this.el, ...opts }),
      notify: (opts) => pushToast(this.el, opts),
      bus: this.bus,
      runState: this.runState,
    });
    this._activeInstance.mount(this._workspace, this._activeParams);
  }

  open(moduleId = 'overview', params = {}) {
    this.bus?.emit('ui:close_hub');
    const resolved = SCREEN_CLASSES[moduleId] ? moduleId : 'overview';
    this._activeModuleId = resolved;
    this._activeParams = params || {};

    if (!this._isOpen) {
      this._isOpen = true;
      if (!this.el.parentNode && this.root) {
        this.root.appendChild(this.el);
      }
      this.el.hidden = false;
      this.el.classList.add('is-open');
      this.root?.classList?.add('is-open');
      this.bus?.emit('ui:fullscreen_shell_changed', { shell: 'admin', open: true });
    }

    this._setDrawerOpen(false);
    this._syncChrome();
    this._mountActiveScreen();
  }

  close() {
    if (!this._isOpen) return;
    this._isOpen = false;
    this.bus?.emit('ui:fullscreen_shell_changed', { shell: 'admin', open: false });
    this._setDrawerOpen(false);
    if (this._activeInstance?.unmount) {
      this._activeInstance.unmount();
    }
    this._activeInstance = null;
    this.el.querySelector('[data-testid="confirm-modal"]')?.remove();
    this.el.hidden = true;
    this.el.classList.remove('is-open');
    this.root?.classList?.remove('is-open');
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
