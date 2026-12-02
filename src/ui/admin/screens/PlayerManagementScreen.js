import { STORE_FLOORS } from '../../../config/catalog.js';
import {
  escapeHtml,
  formatDate,
  formatDuration,
  formatNumber,
  openConfirmModal,
  pushToast,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  renderPagination,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

const STATUS_OPTIONS = ['ACTIVE', 'VIP', 'FLAGGED', 'SUSPENDED'];
const REGION_OPTIONS = ['PH-CAR', 'PH-NCR', 'PH-III', 'PH-IV', 'PH-VII'];
const SORT_OPTIONS = [
  { value: 'bestTimeSec', label: 'Best Time' },
  { value: 'stamps', label: 'Stamps' },
  { value: 'totalKills', label: 'Kills' },
  { value: 'runsCompleted', label: 'Shifts' },
];

/**
 * Admin Module 5: Clerk / Player Directory, Account Status Controls,
 * Stamp Balance Adjustment Tool, and Linked Run & POS Transaction Inspector.
 */
export class PlayerManagementScreen {
  constructor({ dataService, navigate, openConfirm, notify, bus, runState } = {}) {
    this.dataService = dataService;
    this.navigate = navigate || (() => {});
    this.openConfirm = openConfirm;
    this.notify = notify;
    this.bus = bus;
    this.runState = runState;

    this._filters = {
      status: 'all',
      region: 'all',
      search: '',
      sortBy: 'bestTimeSec',
      sortDir: 'desc',
      page: 1,
      pageSize: 8,
    };

    this._selectedPlayerId = null;
    this._listData = null;
    this._detail = null;
    this._detailLoading = false;
    this._listToken = 0;
    this._detailToken = 0;
    this._searchTimer = null;
    this._mounted = false;
    this.container = null;
  }

  _confirm(opts) {
    if (typeof this.openConfirm === 'function') {
      return this.openConfirm(opts);
    }
    const host = this.container?.closest?.('.adm-shell') || this.container;
    return openConfirmModal({ host, ...opts });
  }

  _toast(opts) {
    if (typeof this.notify === 'function') {
      this.notify(opts);
      return;
    }
    const host = this.container?.closest?.('.adm-shell') || this.container;
    pushToast(host, opts);
  }

  mount(container, params = {}) {
    this.container = container;
    this._mounted = true;
    if (params?.status && STATUS_OPTIONS.includes(String(params.status).toUpperCase())) {
      this._filters.status = String(params.status).toUpperCase();
    }
    if (params?.region && REGION_OPTIONS.includes(String(params.region).toUpperCase())) {
      this._filters.region = String(params.region).toUpperCase();
    }
    if (params?.playerId) {
      this._selectedPlayerId = params.playerId;
    }

    this._renderFrame();
    this._bindEvents();
    this._loadList();
    if (this._selectedPlayerId) {
      this._loadDetail(this._selectedPlayerId);
    }
  }

  closeDrawer() {
    if (!this._selectedPlayerId) return false;
    this._selectedPlayerId = null;
    this._detail = null;
    this._renderListZone();
    this._syncDrawerEmpty();
    return true;
  }

  unmount() {
    this._mounted = false;
    clearTimeout(this._searchTimer);
    if (this.container) {
      this.container.removeEventListener('click', this._onClick);
      this.container.removeEventListener('change', this._onChange);
      this.container.removeEventListener('input', this._onInput);
      this.container.removeEventListener('submit', this._onSubmit);
      this.container.innerHTML = '';
    }
    this.container = null;
  }

  _renderFrame() {
    if (!this.container) return;
    const f = this._filters;

    this.container.innerHTML = `
      <section class="adm-module adm-players" data-testid="admin-players-screen">
        <header class="adm-module-head">
          <div>
            <span class="adm-module-kicker">MODULE 05 // ROSTER &amp; COMPLIANCE</span>
            <h2 class="adm-module-title">CLERK ACCOUNT MANAGEMENT</h2>
            <p class="adm-module-sub">Inspect night-shift rosters, enforce suspension locks, and issue audited Suki Stamp adjustments.</p>
          </div>
          <div class="adm-head-meta" data-adm-players-summary></div>
        </header>

        <div class="adm-toolbar" role="search" aria-label="Filter clerk accounts">
          <div class="adm-field adm-field--grow">
            <label class="adm-label" for="adm-player-search">SEARCH CLERK</label>
            <input
              id="adm-player-search"
              class="adm-input"
              type="search"
              name="search"
              value="${escapeHtml(f.search)}"
              placeholder="Badge (PG-013), Callsign, or Name..."
              data-testid="players-search-input"
            />
          </div>

          <div class="adm-field">
            <label class="adm-label" for="adm-player-status">STATUS</label>
            <select id="adm-player-status" class="adm-select" name="status" data-testid="players-status-filter">
              <option value="all"${f.status === 'all' ? ' selected' : ''}>ALL STATUSES</option>
              ${STATUS_OPTIONS.map(
                (st) => `<option value="${st}"${f.status === st ? ' selected' : ''}>${st}</option>`
              ).join('')}
            </select>
          </div>

          <div class="adm-field">
            <label class="adm-label" for="adm-player-region">REGION</label>
            <select id="adm-player-region" class="adm-select" name="region" data-testid="players-region-filter">
              <option value="all"${f.region === 'all' ? ' selected' : ''}>ALL REGIONS</option>
              ${REGION_OPTIONS.map(
                (rg) => `<option value="${rg}"${f.region === rg ? ' selected' : ''}>${rg}</option>`
              ).join('')}
            </select>
          </div>

          <div class="adm-field">
            <label class="adm-label" for="adm-player-sort">SORT BY</label>
            <div class="adm-sort-pair">
              <select id="adm-player-sort" class="adm-select" name="sortBy" data-testid="players-sort-select">
                ${SORT_OPTIONS.map(
                  (opt) => `<option value="${opt.value}"${f.sortBy === opt.value ? ' selected' : ''}>${opt.label}</option>`
                ).join('')}
              </select>
              <button
                type="button"
                class="adm-btn adm-btn--ghost adm-sort-dir"
                data-action="toggle-sort-dir"
                title="Toggle sort direction"
                data-testid="players-sort-dir"
              >${f.sortDir === 'desc' ? '↓ DESC' : '↑ ASC'}</button>
            </div>
          </div>
        </div>

        <div class="adm-split">
          <div class="adm-split-main" data-adm-players-list></div>
          <aside class="adm-drawer${this._selectedPlayerId ? ' is-open' : ''}" data-adm-player-drawer aria-label="Clerk Account Inspector"></aside>
        </div>
      </section>
    `;

    this._syncDrawerEmpty();
  }

  _bindEvents() {
    this._onClick = async (ev) => {
      const target = ev.target;

      const pageBtn = target.closest('[data-page]');
      if (pageBtn && !pageBtn.disabled) {
        this._filters.page = Number(pageBtn.dataset.page) || 1;
        this._loadList();
        return;
      }

      const actionEl = target.closest('[data-action]');
      if (actionEl) {
        const action = actionEl.dataset.action;

        if (action === 'toggle-sort-dir') {
          this._filters.sortDir = this._filters.sortDir === 'desc' ? 'asc' : 'desc';
          this._filters.page = 1;
          actionEl.textContent = this._filters.sortDir === 'desc' ? '↓ DESC' : '↑ ASC';
          this._loadList();
          return;
        }

        if (action === 'reset-filters') {
          this._resetFilters();
          return;
        }

        if (action === 'retry-load') {
          this._loadList();
          if (this._selectedPlayerId) this._loadDetail(this._selectedPlayerId);
          return;
        }

        if (action === 'select-player') {
          const pid = actionEl.dataset.playerId;
          if (pid) this._selectPlayer(pid);
          return;
        }

        if (action === 'close-drawer') {
          this._selectedPlayerId = null;
          this._detail = null;
          this._renderListZone();
          this._syncDrawerEmpty();
          return;
        }

        if (action === 'preset-stamps') {
          const val = Number(actionEl.dataset.delta) || 50;
          const drawer = this.container?.querySelector('[data-adm-player-drawer]');
          const deltaInput = drawer?.querySelector('input[name="stampDelta"]');
          if (deltaInput) deltaInput.value = String(val);
          return;
        }

        if (action === 'grant-stamps' || action === 'deduct-stamps') {
          await this._handleStampAdjustment(action === 'grant-stamps' ? 1 : -1);
          return;
        }
      }

      const row = target.closest('tr[data-player-id]');
      if (row) {
        this._selectPlayer(row.dataset.playerId);
      }
    };

    this._onChange = (ev) => {
      const el = ev.target;
      if (!el?.name) return;
      if (el.name === 'status' && el.closest('.adm-toolbar')) {
        this._filters.status = el.value;
        this._filters.page = 1;
        this._loadList();
      } else if (el.name === 'region' && el.closest('.adm-toolbar')) {
        this._filters.region = el.value;
        this._filters.page = 1;
        this._loadList();
      } else if (el.name === 'sortBy') {
        this._filters.sortBy = el.value;
        this._filters.page = 1;
        this._loadList();
      }
    };

    this._onInput = (ev) => {
      const el = ev.target;
      if (el?.name === 'search' && el.closest('.adm-toolbar')) {
        this._filters.search = el.value;
        this._filters.page = 1;
        clearTimeout(this._searchTimer);
        this._searchTimer = setTimeout(() => this._loadList(), 120);
      }
    };

    this._onSubmit = async (ev) => {
      const form = ev.target.closest('[data-adm-player-form]');
      if (!form) return;
      ev.preventDefault();
      await this._handleSavePlayer(form);
    };

    this.container.addEventListener('click', this._onClick);
    this.container.addEventListener('change', this._onChange);
    this.container.addEventListener('input', this._onInput);
    this.container.addEventListener('submit', this._onSubmit);
  }

  _resetFilters() {
    this._filters = {
      status: 'all',
      region: 'all',
      search: '',
      sortBy: 'bestTimeSec',
      sortDir: 'desc',
      page: 1,
      pageSize: 8,
    };
    const searchEl = this.container?.querySelector('#adm-player-search');
    const statusEl = this.container?.querySelector('#adm-player-status');
    const regionEl = this.container?.querySelector('#adm-player-region');
    const sortEl = this.container?.querySelector('#adm-player-sort');
    const dirEl = this.container?.querySelector('[data-action="toggle-sort-dir"]');
    if (searchEl) searchEl.value = '';
    if (statusEl) statusEl.value = 'all';
    if (regionEl) regionEl.value = 'all';
    if (sortEl) sortEl.value = 'bestTimeSec';
    if (dirEl) dirEl.textContent = '↓ DESC';
    this._loadList();
  }

  async _loadList() {
    const token = ++this._listToken;
    const zone = this.container?.querySelector('[data-adm-players-list]');
    if (zone && shouldShowLoadingSpinner(this.dataService, 'players')) {
      zone.innerHTML = renderLoadingBlock('SYNCING CLERK DIRECTORY...');
    }

    try {
      const res = await this.dataService.adminListPlayers({ ...this._filters });
      if (!this._mounted || token !== this._listToken) return;
      this._listData = res;

      const summaryEl = this.container?.querySelector('[data-adm-players-summary]');
      if (summaryEl) {
        summaryEl.innerHTML = `
          <span class="adm-pill adm-pill--muted">${formatNumber(res.total)} CLERKS</span>
          <span class="adm-pill adm-pill--info">PAGE ${res.page}/${res.totalPages}</span>
        `;
      }

      this._renderListZone();
    } catch (err) {
      if (!this._mounted || token !== this._listToken) return;
      if (zone) {
        zone.innerHTML = renderErrorBlock({
          title: 'ROSTER DIRECTORY LINK FAILED',
          message: err?.message || 'Unable to query Branch #13 clerk accounts.',
        });
      }
    }
  }

  _renderListZone() {
    const zone = this.container?.querySelector('[data-adm-players-list]');
    if (!zone || !this._listData) return;

    const { items = [], total = 0, page = 1, pageSize = 8, totalPages = 1 } = this._listData;
    if (items.length === 0) {
      zone.innerHTML = renderEmptyBlock({
        title: 'NO CLERKS MATCH FILTER',
        subtitle: 'No Puregold Branch #13 clerk records matched the current status, region, or search query.',
        actionLabel: 'Reset Roster Filters',
      });
      return;
    }

    const rowsHtml = items
      .map((p) => {
        const isSelected = p.id === this._selectedPlayerId;
        const statusSlug = String(p.status || 'ACTIVE').toLowerCase();
        return `
          <tr class="adm-row${isSelected ? ' is-selected' : ''}" data-player-id="${escapeHtml(p.id)}" data-testid="player-row-${escapeHtml(p.id)}">
            <td>
              <div class="adm-cell-ident">
                <img class="adm-avatar-sm" src="${escapeHtml(p.avatarUrl || '/assets/sprites/clerk_cart.png')}" alt="" aria-hidden="true" />
                <div>
                  <div class="adm-cell-primary">
                    <span class="adm-code-tag">${escapeHtml(p.badge)}</span>
                    <strong>${escapeHtml(p.callsign)}</strong>
                    ${p.id === 'clerk_local' ? '<span class="adm-local-tag">LOCAL</span>' : ''}
                  </div>
                  <div class="adm-cell-sub">${escapeHtml(p.name)} · ${escapeHtml(p.role)}</div>
                </div>
              </div>
            </td>
            <td><span class="adm-mono">${escapeHtml(p.region)}</span></td>
            <td><span class="adm-status-pill adm-status-pill--${escapeHtml(statusSlug)}">${escapeHtml(p.status)}</span></td>
            <td class="adm-num">${formatDuration(p.bestTimeSec)}</td>
            <td class="adm-num">${formatNumber(p.totalKills)}</td>
            <td class="adm-num">${formatNumber(p.runsCompleted)}</td>
            <td class="adm-num adm-stamps-val">${formatNumber(p.stamps)} ★</td>
            <td class="adm-actions-col">
              <button
                type="button"
                class="adm-btn adm-btn--sm"
                data-action="select-player"
                data-player-id="${escapeHtml(p.id)}"
                data-testid="inspect-player-${escapeHtml(p.id)}"
              >${isSelected ? 'ACTIVE' : 'INSPECT'}</button>
            </td>
          </tr>
        `;
      })
      .join('');

    zone.innerHTML = `
      <div class="adm-table-wrap">
        <table class="adm-table" data-testid="players-table">
          <thead>
            <tr>
              <th>BADGE / CLERK</th>
              <th>REGION</th>
              <th>STATUS</th>
              <th class="adm-num">BEST SHIFT</th>
              <th class="adm-num">KILLS</th>
              <th class="adm-num">SHIFTS</th>
              <th class="adm-num">STAMPS</th>
              <th class="adm-actions-col">INSPECTOR</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>
      ${renderPagination({ page, totalPages, total, pageSize })}
    `;
  }

  _selectPlayer(playerId) {
    this._selectedPlayerId = playerId;
    this._renderListZone();
    this._loadDetail(playerId);
  }

  async _loadDetail(playerId) {
    const token = ++this._detailToken;
    const drawer = this.container?.querySelector('[data-adm-player-drawer]');
    if (!drawer) return;
    drawer.classList.add('is-open');
    this._detailLoading = true;
    if (shouldShowLoadingSpinner(this.dataService, 'players')) {
      drawer.innerHTML = renderLoadingBlock(`LOADING CLERK ${playerId}...`);
    }

    try {
      const detail = await this.dataService.adminGetPlayerDetail(playerId);
      if (!this._mounted || token !== this._detailToken) return;
      this._detailLoading = false;
      this._detail = detail;
      if (!detail || !detail.player) {
        this._syncDrawerEmpty('Clerk record was not found or telemetry returned empty.');
        return;
      }
      this._renderDrawer();
    } catch (err) {
      if (!this._mounted || token !== this._detailToken) return;
      this._detailLoading = false;
      drawer.innerHTML = renderErrorBlock({
        title: 'INSPECTOR LINK INTERRUPTED',
        message: err?.message || 'Could not retrieve clerk detail.',
      });
    }
  }

  _syncDrawerEmpty(message = 'Select any clerk row in the directory to edit status, inspect linked runs, or adjust Suki Stamps.') {
    const drawer = this.container?.querySelector('[data-adm-player-drawer]');
    if (!drawer) return;
    drawer.classList.toggle('is-open', Boolean(this._selectedPlayerId));
    if (this._selectedPlayerId && this._detail?.player) {
      this._renderDrawer();
      return;
    }
    drawer.innerHTML = `
      <div class="adm-drawer-placeholder">
        <span class="adm-module-kicker">CLERK INSPECTOR DRAWER</span>
        <h3>NO ACCOUNT SELECTED</h3>
        <p>${escapeHtml(message)}</p>
      </div>
    `;
  }

  _renderDrawer() {
    const drawer = this.container?.querySelector('[data-adm-player-drawer]');
    if (!drawer || !this._detail?.player) return;

    const { player: p, runs = [], transactions = [] } = this._detail;
    const statusSlug = String(p.status || 'ACTIVE').toLowerCase();

    const runsHtml =
      runs.length === 0
        ? '<div class="adm-mini-empty">No recorded shift logs for this clerk.</div>'
        : runs
            .slice(0, 6)
            .map((r) => {
              const floorCode = STORE_FLOORS[r.finalFloorId]?.code || r.finalFloorId || '1F';
              return `
                <div class="adm-linked-item">
                  <div class="adm-linked-top">
                    <span class="adm-code-tag">${escapeHtml(r.id)}</span>
                    <span class="adm-grade-badge adm-grade-badge--${escapeHtml(String(r.grade || 'B').toLowerCase())}">${escapeHtml(r.grade || 'B')}</span>
                    <strong>${escapeHtml(floorCode)} · ${formatDuration(r.survivalSec)}</strong>
                    <span class="adm-stamps-val">+${formatNumber(r.stampsEarned)} ★</span>
                  </div>
                  <div class="adm-linked-sub">
                    ${formatNumber(r.kills)} kills · Loop #${(r.timeLoopCount || 0) + 1} · ${formatDate(r.createdAt)}
                  </div>
                </div>
              `;
            })
            .join('');

    const txHtml =
      transactions.length === 0
        ? '<div class="adm-mini-empty">No POS transactions recorded for this clerk.</div>'
        : transactions
            .slice(0, 6)
            .map((tx) => {
              const isPos = Number(tx.amount) >= 0;
              const unit = tx.currency === 'CREDITS' ? 'cr' : '★';
              return `
                <div class="adm-linked-item">
                  <div class="adm-linked-top">
                    <span class="adm-code-tag">${escapeHtml(tx.id)}</span>
                    <span class="adm-pill adm-pill--muted">${escapeHtml(tx.type)}</span>
                    <strong class="${isPos ? 'adm-val-pos' : 'adm-val-neg'}">${isPos ? '+' : ''}${formatNumber(tx.amount)} ${unit}</strong>
                  </div>
                  <div class="adm-linked-sub">
                    ${escapeHtml(tx.label)} · Bal: ${formatNumber(tx.balanceAfter)} · ${formatDate(tx.createdAt)}
                  </div>
                </div>
              `;
            })
            .join('');

    drawer.classList.add('is-open');
    drawer.innerHTML = `
      <div class="adm-drawer-inner" data-testid="player-inspector-drawer">
        <div class="adm-drawer-head">
          <div class="adm-drawer-ident">
            <img class="adm-avatar-lg" src="${escapeHtml(p.avatarUrl || '/assets/sprites/clerk_cart.png')}" alt="${escapeHtml(p.callsign)}" />
            <div>
              <div class="adm-drawer-badges">
                <span class="adm-code-tag">${escapeHtml(p.badge)}</span>
                <span class="adm-status-pill adm-status-pill--${escapeHtml(statusSlug)}" data-testid="drawer-player-status">${escapeHtml(p.status)}</span>
                ${p.id === 'clerk_local' ? '<span class="adm-local-tag">ACTIVE SESSION</span>' : ''}
              </div>
              <h3 class="adm-drawer-title">${escapeHtml(p.callsign)}</h3>
              <p class="adm-drawer-sub">${escapeHtml(p.name)} · ${escapeHtml(p.role)} · ${escapeHtml(p.region)}</p>
            </div>
          </div>
          <button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" data-action="close-drawer" aria-label="Close inspector">✕</button>
        </div>

        <p class="adm-drawer-bio">${escapeHtml(p.bio || 'No personnel notes on file.')}</p>

        <div class="adm-mini-metrics">
          <div class="adm-mini-stat">
            <span>STAMPS</span>
            <strong class="adm-stamps-val" data-testid="drawer-player-stamps">${formatNumber(p.stamps)} ★</strong>
          </div>
          <div class="adm-mini-stat">
            <span>BEST SHIFT</span>
            <strong>${formatDuration(p.bestTimeSec)}</strong>
          </div>
          <div class="adm-mini-stat">
            <span>KILLS / BOSSES</span>
            <strong>${formatNumber(p.totalKills)} / ${formatNumber(p.bossKills)}</strong>
          </div>
          <div class="adm-mini-stat">
            <span>SHIFTS / COMBO</span>
            <strong>${formatNumber(p.runsCompleted)} / ×${formatNumber(p.bestCombo)}</strong>
          </div>
        </div>

        <form class="adm-drawer-section" data-adm-player-form>
          <h4 class="adm-section-title">ACCOUNT ATTRIBUTES &amp; COMPLIANCE</h4>
          <div class="adm-form-grid">
            <label class="adm-field">
              <span class="adm-label">CALLSIGN</span>
              <input class="adm-input" type="text" name="callsign" maxlength="18" value="${escapeHtml(p.callsign)}" required />
            </label>
            <label class="adm-field">
              <span class="adm-label">ROLE</span>
              <input class="adm-input" type="text" name="role" maxlength="28" value="${escapeHtml(p.role)}" required />
            </label>
            <label class="adm-field">
              <span class="adm-label">REGION</span>
              <select class="adm-select" name="region">
                ${REGION_OPTIONS.map((rg) => `<option value="${rg}"${p.region === rg ? ' selected' : ''}>${rg}</option>`).join('')}
              </select>
            </label>
            <label class="adm-field">
              <span class="adm-label">ACCOUNT STATUS</span>
              <select class="adm-select" name="status" data-testid="drawer-status-select">
                ${STATUS_OPTIONS.map((st) => `<option value="${st}"${p.status === st ? ' selected' : ''}>${st}</option>`).join('')}
              </select>
            </label>
          </div>
          <div class="adm-form-actions">
            <span class="adm-hint-text">Last active: ${formatDate(p.lastActiveAt)}</span>
            <button type="submit" class="adm-btn adm-btn--primary" data-testid="save-player-btn">SAVE PROFILE</button>
          </div>
        </form>

        <div class="adm-drawer-section" data-testid="stamp-adjustment-panel">
          <div class="adm-section-head">
            <h4 class="adm-section-title">STAMP BALANCE ADJUSTMENT</h4>
            ${p.id === 'clerk_local' ? '<span class="adm-pill adm-pill--info">SYNCS LIVE RUNSTATE</span>' : ''}
          </div>
          <div class="adm-preset-row">
            <button type="button" class="adm-chip-btn" data-action="preset-stamps" data-delta="50">+50 ★</button>
            <button type="button" class="adm-chip-btn" data-action="preset-stamps" data-delta="100">+100 ★</button>
            <button type="button" class="adm-chip-btn adm-chip-btn--warn" data-action="preset-stamps" data-delta="-25">-25 ★</button>
            <button type="button" class="adm-chip-btn adm-chip-btn--warn" data-action="preset-stamps" data-delta="-50">-50 ★</button>
          </div>
          <div class="adm-form-grid">
            <label class="adm-field">
              <span class="adm-label">DELTA AMOUNT</span>
              <input class="adm-input" type="number" name="stampDelta" min="-5000" max="5000" step="1" value="50" data-testid="stamp-delta-input" />
            </label>
            <label class="adm-field">
              <span class="adm-label">AUDIT REASON</span>
              <input class="adm-input" type="text" name="stampReason" maxlength="80" placeholder="Event stipend or audit clawback" data-testid="stamp-reason-input" />
            </label>
          </div>
          <div class="adm-form-actions adm-form-actions--split">
            <button type="button" class="adm-btn adm-btn--success" data-action="grant-stamps" data-testid="grant-stamps-btn">GRANT STAMPS</button>
            <button type="button" class="adm-btn adm-btn--danger" data-action="deduct-stamps" data-testid="deduct-stamps-btn">DEDUCT STAMPS</button>
          </div>
        </div>

        <div class="adm-drawer-section">
          <h4 class="adm-section-title">RECENT SHIFTS (${runs.length})</h4>
          <div class="adm-linked-list">${runsHtml}</div>
        </div>

        <div class="adm-drawer-section">
          <h4 class="adm-section-title">POS TRANSACTIONS (${transactions.length})</h4>
          <div class="adm-linked-list">${txHtml}</div>
        </div>
      </div>
    `;
  }

  async _handleSavePlayer(form) {
    const p = this._detail?.player;
    if (!p) return;
    const fd = new FormData(form);
    const patch = {
      callsign: String(fd.get('callsign') || '').trim().toUpperCase(),
      role: String(fd.get('role') || '').trim(),
      region: String(fd.get('region') || p.region).toUpperCase(),
      status: String(fd.get('status') || p.status).toUpperCase(),
    };

    if (patch.status === 'SUSPENDED' && p.status !== 'SUSPENDED') {
      const ok = await this._confirm({
        title: `SUSPEND ${p.callsign}?`,
        message: `Suspending badge ${p.badge} (${p.name}) locks store shift payouts and logs a CRITICAL security audit event.`,
        confirmLabel: 'Suspend Clerk',
        cancelLabel: 'Cancel',
        tone: 'danger',
      });
      if (!ok) {
        const statusSel = form.querySelector('select[name="status"]');
        if (statusSel) statusSel.value = p.status;
        return;
      }
    }

    const res = await this.dataService.adminUpdatePlayer(p.id, patch);
    if (!res?.ok) {
      this._toast({ tag: 'PLAYERS', message: 'Failed to update clerk profile.', tone: 'danger' });
      return;
    }

    this._toast({
      tag: patch.status === 'SUSPENDED' ? 'SUSPENDED' : 'SAVED',
      message: `${res.player.callsign} (${res.player.badge}) updated to ${res.player.status}.`,
      tone: patch.status === 'SUSPENDED' ? 'warning' : 'success',
    });

    await Promise.all([this._loadList(), this._loadDetail(p.id)]);
  }

  async _handleStampAdjustment(sign) {
    const p = this._detail?.player;
    const drawer = this.container?.querySelector('[data-adm-player-drawer]');
    if (!p || !drawer) return;

    const rawDelta = Number(drawer.querySelector('input[name="stampDelta"]')?.value);
    const absAmount = Math.max(1, Math.round(Math.abs(rawDelta || 0)));
    if (!Number.isFinite(rawDelta) || rawDelta === 0) {
      this._toast({ tag: 'STAMPS', message: 'Enter a non-zero Stamp adjustment amount.', tone: 'warning' });
      return;
    }

    const delta = sign > 0 ? absAmount : -absAmount;
    const reasonInput = drawer.querySelector('input[name="stampReason"]')?.value?.trim();
    const reason = reasonInput || (delta > 0 ? 'Admin Terminal Morale Grant' : 'Admin Terminal Audit Clawback');

    const ok = await this._confirm({
      title: delta > 0 ? `GRANT +${absAmount} STAMPS?` : `DEDUCT -${absAmount} STAMPS?`,
      message: `Apply ${delta > 0 ? '+' : ''}${delta} ★ to ${p.callsign} (${p.badge}) for "${reason}". This posts a POS ledger entry and Audit Log.`,
      confirmLabel: delta > 0 ? `Grant +${absAmount} ★` : `Deduct -${absAmount} ★`,
      cancelLabel: 'Cancel',
      tone: delta > 0 ? 'info' : 'danger',
    });
    if (!ok) return;

    const res = await this.dataService.adminAdjustPlayerStamps(p.id, delta, reason);
    if (!res?.ok) {
      this._toast({ tag: 'STAMPS', message: 'Stamp adjustment failed.', tone: 'danger' });
      return;
    }

    this._toast({
      tag: 'POS LEDGER',
      message: `${res.player.callsign} balance is now ${formatNumber(res.player.stamps)} ★.`,
      tone: delta > 0 ? 'success' : 'warning',
    });

    await Promise.all([this._loadList(), this._loadDetail(p.id)]);
  }
}
