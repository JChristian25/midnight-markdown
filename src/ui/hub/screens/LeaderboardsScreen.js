import {
  HUD_ICONS,
  WEAPONS,
  WEAPON_IDS,
  WEAPON_SPRITES,
} from '../../../config/catalog.js';
import {
  escapeHtml,
  formatDuration,
  formatNumber,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  renderPagination,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

const METRICS = [
  { id: 'bestTimeSec', label: 'SURVIVAL TIME' },
  { id: 'totalKills', label: 'TOTAL KILLS' },
  { id: 'bestCombo', label: 'BEST COMBO' },
  { id: 'bossKills', label: 'BOSSES' },
  { id: 'stamps', label: 'STAMPS' },
];

const SCOPES = [
  { id: 'global', label: 'GLOBAL' },
  { id: 'regional', label: 'REGIONAL PH' },
  { id: 'crew', label: 'BRANCH CREW' },
];

export class LeaderboardsScreen {
  constructor({ dataService, navigate, openConfirm, notify, bus, runState } = {}) {
    this.dataService = dataService;
    this.navigate = navigate;
    this.openConfirm = openConfirm;
    this.notify = notify;
    this.bus = bus;
    this.runState = runState;

    this.container = null;
    this.params = {};
    this._mounted = false;
    this._reqId = 0;
    this._debounceTimer = null;
    this._data = null;
    this._query = {
      scope: 'global',
      metric: 'bestTimeSec',
      weaponId: 'all',
      search: '',
      sortBy: '',
      sortDir: 'desc',
      page: 1,
      pageSize: 8,
    };
    this._cleanups = [];
  }

  async mount(container, params = {}) {
    this.unmount();
    this.container = container;
    this.params = params || {};
    this._mounted = true;
    this._query = {
      scope: this.params.scope || 'global',
      metric: this.params.metric || 'bestTimeSec',
      weaponId: this.params.weaponId || 'all',
      search: this.params.search || '',
      sortBy: '',
      sortDir: 'desc',
      page: 1,
      pageSize: 8,
    };
    this._renderShell();

    const onClick = (ev) => this._handleClick(ev);
    const onChange = (ev) => this._handleChange(ev);
    const onInput = (ev) => this._handleInput(ev);
    container.addEventListener('click', onClick);
    container.addEventListener('change', onChange);
    container.addEventListener('input', onInput);

    this._cleanups.push(
      () => container.removeEventListener('click', onClick),
      () => container.removeEventListener('change', onChange),
      () => container.removeEventListener('input', onInput)
    );

    await this._load();
  }

  unmount() {
    this._mounted = false;
    this._reqId += 1;
    if (this._debounceTimer) {
      clearTimeout(this._debounceTimer);
      this._debounceTimer = null;
    }
    for (const off of this._cleanups) {
      try {
        off();
      } catch {
        // Ignore teardown errors
      }
    }
    this._cleanups = [];
    if (this.container) {
      this.container.innerHTML = '';
    }
    this.container = null;
  }

  _hasActiveFilters() {
    return (
      this._query.weaponId !== 'all' ||
      Boolean(this._query.search.trim()) ||
      this._query.scope !== 'global'
    );
  }

  _syncControlsDom() {
    if (!this.container) return;
    const searchEl = this.container.querySelector('[data-lb-filter="search"]');
    if (searchEl) searchEl.value = this._query.search;
    const weaponEl = this.container.querySelector('[data-lb-filter="weaponId"]');
    if (weaponEl) weaponEl.value = this._query.weaponId;

    for (const btn of this.container.querySelectorAll('[data-action="set-scope"]')) {
      btn.classList.toggle('is-active', btn.dataset.scope === this._query.scope);
    }
    for (const btn of this.container.querySelectorAll('[data-action="set-metric"]')) {
      btn.classList.toggle('is-active', btn.dataset.metric === this._query.metric);
    }
  }

  _renderShell() {
    if (!this.container) return;

    const scopeHtml = SCOPES.map(
      (s) => `
        <button
          type="button"
          class="hub-lb-pill hub-lb-pill--red${this._query.scope === s.id ? ' is-active' : ''}"
          data-action="set-scope"
          data-scope="${s.id}"
          data-testid="lb-scope-${s.id}"
        >${s.label}</button>
      `
    ).join('');

    const metricHtml = METRICS.map(
      (m) => `
        <button
          type="button"
          class="hub-lb-pill${this._query.metric === m.id ? ' is-active' : ''}"
          data-action="set-metric"
          data-metric="${m.id}"
          data-testid="lb-metric-${m.id}"
        >${m.label}</button>
      `
    ).join('');

    const weaponOpts = WEAPON_IDS.map((id) => {
      const name = WEAPONS[id]?.tiers?.[1]?.name || id;
      const sel = this._query.weaponId === id ? 'selected' : '';
      return `<option value="${escapeHtml(id)}" ${sel}>${escapeHtml(name)}</option>`;
    }).join('');

    this.container.innerHTML = `
      <div class="hub-screen hub-lb-screen" data-testid="leaderboards-screen">
        <section class="hub-lb-controls" aria-label="Leaderboard Controls">
          <div class="hub-lb-row">
            <div class="hub-lb-pills" role="group" aria-label="Leaderboard Scope">
              ${scopeHtml}
            </div>
            <div class="hub-lb-inputs">
              <select class="hub-lb-select" data-lb-filter="weaponId" aria-label="Filter by Starter Weapon">
                <option value="all">ALL WEAPONS</option>
                ${weaponOpts}
              </select>
              <input
                type="search"
                class="hub-lb-search"
                data-lb-filter="search"
                data-testid="lb-search"
                placeholder="Search Callsign, Name, Badge..."
                value="${escapeHtml(this._query.search)}"
                aria-label="Search clerks"
              />
            </div>
          </div>
          <div class="hub-lb-row">
            <div class="hub-lb-pills" role="group" aria-label="Ranking Metric">
              ${metricHtml}
            </div>
          </div>
        </section>

        <div data-lb-results></div>
      </div>
    `;
  }

  async _load() {
    if (!this._mounted || !this.container) return;
    const reqId = ++this._reqId;
    const resultsEl = this.container.querySelector('[data-lb-results]');
    const targetEl = resultsEl || this.container;
    if (shouldShowLoadingSpinner(this.dataService, 'leaderboards')) {
      targetEl.innerHTML = renderLoadingBlock('SYNCING PUREGOLD #13 STANDINGS...');
    }

    try {
      const res = await this.dataService.getLeaderboard({ ...this._query });
      if (!this._mounted || reqId !== this._reqId) return;

      this._data = res;
      if (!resultsEl) this._renderShell();
      const activeResultsEl = this.container.querySelector('[data-lb-results]') || this.container;
      const items = res?.items || [];
      const podium = res?.podium || [];

      if (items.length === 0 && podium.length === 0) {
        activeResultsEl.innerHTML = renderEmptyBlock({
          title: 'NO LEADERBOARD STANDINGS',
          subtitle: 'No clerks matched the active leaderboard scope or weapon filter.',
          actionLabel: 'Reset Filters',
          actionAttr: 'data-action="reset-filters"',
        });
        return;
      }

      this._renderResults();
    } catch (err) {
      if (!this._mounted || reqId !== this._reqId) return;
      const activeResultsEl = this.container.querySelector('[data-lb-results]') || this.container;
      activeResultsEl.innerHTML = renderErrorBlock({
        title: 'LEADERBOARD SYNC INTERRUPTED',
        message: err?.message || 'Simulated 503 standings relay timeout.',
        retryLabel: 'Retry Connection',
        retryAttr: 'data-action="retry-load"',
      });
    }
  }

  _handleClick(ev) {
    const actionEl = ev.target.closest('[data-action]');
    if (actionEl) {
      const action = actionEl.dataset.action;

      if (action === 'retry-load') {
        this.dataService?.setSimulatedState?.('global', 'normal');
        this.dataService?.setSimulatedState?.('leaderboards', 'normal');
        this._load();
        return;
      }

      if (action === 'reset-filters') {
        const hadFilters = this._hasActiveFilters();
        this._query.scope = 'global';
        this._query.weaponId = 'all';
        this._query.search = '';
        this._query.page = 1;
        this._syncControlsDom();
        if (!hadFilters) {
          this.dataService?.setSimulatedState?.('global', 'normal');
          this.dataService?.setSimulatedState?.('leaderboards', 'normal');
        }
        this._load();
        return;
      }

      if (action === 'set-scope') {
        const nextScope = actionEl.dataset.scope || 'global';
        if (nextScope !== this._query.scope) {
          this._query.scope = nextScope;
          this._query.page = 1;
          this._syncControlsDom();
          this._load();
        }
        return;
      }

      if (action === 'set-metric') {
        const nextMetric = actionEl.dataset.metric || 'bestTimeSec';
        if (nextMetric !== this._query.metric || this._query.sortBy) {
          this._query.metric = nextMetric;
          this._query.sortBy = '';
          this._query.sortDir = 'desc';
          this._query.page = 1;
          this._syncControlsDom();
          this._load();
        }
        return;
      }

      if (action === 'sort-col') {
        const col = actionEl.dataset.sortKey;
        if (!col) return;
        const currentSort = this._query.sortBy || this._query.metric;
        if (currentSort === col) {
          this._query.sortDir = this._query.sortDir === 'desc' ? 'asc' : 'desc';
        } else {
          this._query.sortBy = col;
          this._query.sortDir = col === 'callsign' ? 'asc' : 'desc';
        }
        this._query.page = 1;
        this._load();
        return;
      }

      if (action === 'inspect-run') {
        const runId = actionEl.dataset.runId;
        if (runId) {
          this.navigate?.('run-summary', { runId });
        }
        return;
      }

      if (action === 'jump-my-page') {
        const targetPage = Number(actionEl.dataset.targetPage);
        if (Number.isInteger(targetPage) && targetPage >= 1) {
          this._query.search = '';
          this._query.page = targetPage;
          this._syncControlsDom();
          this._load();
        }
        return;
      }
    }

    const pageBtn = ev.target.closest('[data-page]');
    if (pageBtn && !pageBtn.disabled) {
      const nextPage = Number(pageBtn.dataset.page);
      if (Number.isInteger(nextPage) && nextPage !== this._query.page) {
        this._query.page = nextPage;
        this._load();
      }
    }
  }

  _handleChange(ev) {
    const filterEl = ev.target.closest('[data-lb-filter]');
    if (!filterEl) return;
    const key = filterEl.dataset.lbFilter;
    if (key === 'weaponId') {
      this._query.weaponId = filterEl.value;
      this._query.page = 1;
      this._load();
    } else if (key === 'search') {
      this._query.search = filterEl.value;
      this._query.page = 1;
      if (this._debounceTimer) {
        clearTimeout(this._debounceTimer);
        this._debounceTimer = null;
      }
      this._load();
    }
  }

  _handleInput(ev) {
    const searchEl = ev.target.closest('[data-lb-filter="search"]');
    if (!searchEl) return;
    this._query.search = searchEl.value;
    this._query.page = 1;
    if (this._debounceTimer) clearTimeout(this._debounceTimer);
    this._debounceTimer = setTimeout(() => {
      this._debounceTimer = null;
      this._load();
    }, 120);
  }

  _formatMetric(row, metricKey) {
    if (!row) return '—';
    if (metricKey === 'bestTimeSec') return formatDuration(row.bestTimeSec);
    if (metricKey === 'bestCombo') return `×${formatNumber(row.bestCombo)}`;
    return formatNumber(row[metricKey] ?? 0);
  }

  _renderPodium(podium, metric) {
    if (!podium || podium.length === 0) return '';
    const ordered =
      podium.length >= 3
        ? [
            { row: podium[1], place: 2, label: '#2 SILVER' },
            { row: podium[0], place: 1, label: '#1 GOLD CHAMPION' },
            { row: podium[2], place: 3, label: '#3 BRONZE' },
          ]
        : podium.length === 2
          ? [
              { row: podium[1], place: 2, label: '#2 SILVER' },
              { row: podium[0], place: 1, label: '#1 GOLD CHAMPION' },
            ]
          : [{ row: podium[0], place: 1, label: '#1 GOLD CHAMPION' }];

    const slabsHtml = ordered
      .map(({ row, place, label }) => {
        const wSprite = WEAPON_SPRITES[row.preferredWeaponId] || WEAPON_SPRITES.cart;
        return `
          <article class="hub-lb-slab hub-lb-slab--${place}" data-testid="lb-podium-${place}">
            <span class="hub-lb-slab-rank">${label}</span>
            <div class="hub-lb-slab-hero">
              <img class="hub-lb-slab-avatar" src="${escapeHtml(row.avatarUrl || '/assets/sprites/clerk_cart.png')}" alt="${escapeHtml(row.callsign)}" />
              <div>
                <h3 class="hub-lb-slab-callsign">${escapeHtml(row.callsign)}</h3>
                <span class="hub-lb-slab-sub">${escapeHtml(row.badge)} · ${escapeHtml(row.region)}</span>
              </div>
            </div>
            <div class="hub-lb-slab-weapon">
              <img src="${escapeHtml(wSprite)}" alt="" />
              <span>${escapeHtml(row.preferredWeaponName)}</span>
            </div>
            <div class="hub-lb-slab-foot">
              <strong class="hub-lb-slab-stat">${this._formatMetric(row, metric)}</strong>
              <button
                type="button"
                class="hub-lb-inspect-btn"
                data-action="inspect-run"
                data-run-id="${escapeHtml(row.bestRunId || '')}"
                ${row.bestRunId ? '' : 'disabled'}
              >INSPECT RUN</button>
            </div>
          </article>
        `;
      })
      .join('');

    return `<section class="hub-lb-podium" aria-label="Top 3 Podium">${slabsHtml}</section>`;
  }

  _renderMyRankBanner(myRow, metric, pageSize) {
    if (!myRow) return '';
    const myPage = Math.max(1, Math.ceil(myRow.rank / Math.max(1, pageSize)));
    const onDifferentPage = myPage !== (this._data?.page || 1) || Boolean(this._query.search.trim());
    return `
      <div class="hub-lb-myrank" data-testid="lb-my-rank">
        <div class="hub-lb-myrank-left">
          <span class="hub-lb-myrank-tag">MY RANK</span>
          <strong class="hub-lb-myrank-pos">#${myRow.rank}</strong>
          <div>
            <strong style="display:block;font-size:13px;">${escapeHtml(myRow.callsign)} (${escapeHtml(myRow.badge)})</strong>
            <span style="font-family:var(--font-mono);font-size:10px;color:#d6ceb8;">${escapeHtml(myRow.preferredWeaponName)} · ${escapeHtml(myRow.region)}</span>
          </div>
        </div>
        <div class="hub-lb-myrank-stats">
          <span>BEST: <strong>${this._formatMetric(myRow, metric)}</strong></span>
          <span>KILLS: <strong>${formatNumber(myRow.totalKills)}</strong></span>
          <span>STAMPS: <strong style="color:#facc15;">${formatNumber(myRow.stamps)} ★</strong></span>
          ${
            onDifferentPage
              ? `<button type="button" class="hub-lb-pill" data-action="jump-my-page" data-target-page="${myPage}">JUMP TO P.${myPage}</button>`
              : ''
          }
          <button
            type="button"
            class="hub-lb-inspect-btn"
            data-action="inspect-run"
            data-run-id="${escapeHtml(myRow.bestRunId || '')}"
            ${myRow.bestRunId ? '' : 'disabled'}
          >INSPECT RUN</button>
        </div>
      </div>
    `;
  }

  _renderResults() {
    if (!this._mounted || !this.container || !this._data) return;
    const resultsEl = this.container.querySelector('[data-lb-results]') || this.container;

    const { items = [], podium = [], myRow = null, total = 0, page = 1, pageSize = 8, totalPages = 1 } = this._data;
    const metric = this._query.metric;
    const activeSort = this._query.sortBy || metric;
    const arrow = (key) => (activeSort === key ? (this._query.sortDir === 'asc' ? '▲' : '▼') : '');

    const tableSectionHtml =
      items.length > 0
        ? `
          <div class="hub-lb-table-card">
            <div class="hub-lb-table-wrap">
              <table class="hub-lb-table" aria-label="Branch Standings">
                <thead>
                  <tr>
                    <th>RANK</th>
                    <th><button type="button" class="hub-lb-sort-btn" data-action="sort-col" data-sort-key="callsign">CLERK ${arrow('callsign')}</button></th>
                    <th>SECTOR</th>
                    <th>STARTER</th>
                    <th><button type="button" class="hub-lb-sort-btn" data-action="sort-col" data-sort-key="bestTimeSec">TIME ${arrow('bestTimeSec')}</button></th>
                    <th><button type="button" class="hub-lb-sort-btn" data-action="sort-col" data-sort-key="totalKills">KILLS ${arrow('totalKills')}</button></th>
                    <th><button type="button" class="hub-lb-sort-btn" data-action="sort-col" data-sort-key="bestCombo">COMBO ${arrow('bestCombo')}</button></th>
                    <th><button type="button" class="hub-lb-sort-btn" data-action="sort-col" data-sort-key="bossKills">BOSSES ${arrow('bossKills')}</button></th>
                    <th><button type="button" class="hub-lb-sort-btn" data-action="sort-col" data-sort-key="stamps">STAMPS ${arrow('stamps')}</button></th>
                    <th>ACTION</th>
                  </tr>
                </thead>
                <tbody>
                  ${items
                    .map((row) => {
                      const wSprite = WEAPON_SPRITES[row.preferredWeaponId] || WEAPON_SPRITES.cart;
                      return `
                        <tr class="hub-lb-tr${row.isCurrentPlayer ? ' is-me' : ''}">
                          <td><strong>#${row.rank}</strong></td>
                          <td>
                            <span class="hub-lb-clerk-cell">
                              <img src="${escapeHtml(row.avatarUrl || '/assets/sprites/clerk_cart.png')}" alt="" />
                              <span>
                                <strong>${escapeHtml(row.callsign)}</strong>
                                <span style="display:block;font-size:9.5px;color:#9e9889;">${escapeHtml(row.badge)} · ${escapeHtml(row.name)}</span>
                              </span>
                            </span>
                          </td>
                          <td>${escapeHtml(row.region)}</td>
                          <td>
                            <span class="hub-lb-clerk-cell">
                              <img src="${escapeHtml(wSprite)}" alt="" style="width:18px;height:18px;" />
                              <span>${escapeHtml(row.preferredWeaponName)}</span>
                            </span>
                          </td>
                          <td class="${metric === 'bestTimeSec' ? 'hub-lb-spotlight' : ''}">${formatDuration(row.bestTimeSec)}</td>
                          <td class="${metric === 'totalKills' ? 'hub-lb-spotlight' : ''}">${formatNumber(row.totalKills)}</td>
                          <td class="${metric === 'bestCombo' ? 'hub-lb-spotlight' : ''}">×${formatNumber(row.bestCombo)}</td>
                          <td class="${metric === 'bossKills' ? 'hub-lb-spotlight' : ''}">${formatNumber(row.bossKills)}</td>
                          <td class="${metric === 'stamps' ? 'hub-lb-spotlight' : ''}">
                            ${formatNumber(row.stamps)} <img src="${escapeHtml(HUD_ICONS.stamps)}" alt="" style="width:12px;height:12px;vertical-align:-2px;" />
                          </td>
                          <td>
                            <button
                              type="button"
                              class="hub-lb-inspect-btn"
                              data-action="inspect-run"
                              data-run-id="${escapeHtml(row.bestRunId || '')}"
                              ${row.bestRunId ? '' : 'disabled'}
                            >INSPECT RUN</button>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
            ${renderPagination({ page, totalPages, total, pageSize })}
          </div>
        `
        : renderEmptyBlock({
            title: 'NO MATCHING CLERKS IN TABLE',
            subtitle: 'Try clearing your callsign or badge search filter.',
            actionLabel: 'Reset Filters',
            actionAttr: 'data-action="reset-filters"',
          });

    resultsEl.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:12px;">
        ${this._renderPodium(podium, metric)}
        ${this._renderMyRankBanner(myRow, metric, pageSize)}
        ${tableSectionHtml}
      </div>
    `;
  }
}
