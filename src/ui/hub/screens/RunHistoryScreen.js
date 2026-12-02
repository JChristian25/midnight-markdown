import {
  HUD_ICONS,
  SKILLS,
  SKILL_SPRITES,
  STORE_FLOORS,
  STORE_FLOOR_ORDER,
  WEAPONS,
  WEAPON_IDS,
  WEAPON_SPRITES,
  getWeaponDisplayName,
} from '../../../config/catalog.js';
import {
  escapeHtml,
  formatDate,
  formatDuration,
  formatNumber,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  renderPagination,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

export class RunHistoryScreen {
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
    this._selectedRunId = null;
    this._filters = {
      playerId: 'clerk_local',
      floorId: 'all',
      weaponId: 'all',
      grade: 'all',
      search: '',
      sortBy: 'createdAt',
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
    this._filters = {
      playerId: this.params.playerId || 'clerk_local',
      floorId: this.params.floorId || 'all',
      weaponId: this.params.weaponId || 'all',
      grade: this.params.grade || 'all',
      search: this.params.search || '',
      sortBy: this.params.sortBy || 'createdAt',
      sortDir: this.params.sortDir || 'desc',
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
      this._filters.floorId !== 'all' ||
      this._filters.weaponId !== 'all' ||
      this._filters.grade !== 'all' ||
      Boolean(this._filters.search.trim())
    );
  }

  _resetFilters() {
    this._filters.floorId = 'all';
    this._filters.weaponId = 'all';
    this._filters.grade = 'all';
    this._filters.search = '';
    this._filters.sortBy = 'createdAt';
    this._filters.sortDir = 'desc';
    this._filters.page = 1;
    this._syncControlsDom();
  }

  _syncControlsDom() {
    if (!this.container) return;
    const searchEl = this.container.querySelector('[data-rh-filter="search"]');
    if (searchEl) searchEl.value = this._filters.search;
    const floorEl = this.container.querySelector('[data-rh-filter="floorId"]');
    if (floorEl) floorEl.value = this._filters.floorId;
    const weaponEl = this.container.querySelector('[data-rh-filter="weaponId"]');
    if (weaponEl) weaponEl.value = this._filters.weaponId;
    const sortEl = this.container.querySelector('[data-rh-filter="sortBy"]');
    if (sortEl) sortEl.value = this._filters.sortBy;

    const dirBtn = this.container.querySelector('[data-action="toggle-sort-dir"]');
    if (dirBtn) dirBtn.textContent = this._filters.sortDir === 'desc' ? 'DESC ↓' : 'ASC ↑';

    for (const btn of this.container.querySelectorAll('[data-action="set-scope"]')) {
      btn.classList.toggle('is-active', btn.dataset.playerId === this._filters.playerId);
    }
    for (const btn of this.container.querySelectorAll('[data-action="set-grade"]')) {
      btn.classList.toggle('is-active', btn.dataset.grade === this._filters.grade);
    }
  }

  _renderShell() {
    if (!this.container) return;
    const floorOpts = STORE_FLOOR_ORDER.map((id) => {
      const fl = STORE_FLOORS[id];
      const sel = this._filters.floorId === id ? 'selected' : '';
      return `<option value="${escapeHtml(id)}" ${sel}>${escapeHtml(`${fl.code} · ${fl.name}`)}</option>`;
    }).join('');

    const weaponOpts = WEAPON_IDS.map((id) => {
      const name = WEAPONS[id]?.tiers?.[1]?.name || id;
      const sel = this._filters.weaponId === id ? 'selected' : '';
      return `<option value="${escapeHtml(id)}" ${sel}>${escapeHtml(name)}</option>`;
    }).join('');

    const grades = ['all', 'S', 'A', 'B', 'C', 'D']
      .map(
        (g) => `
          <button
            type="button"
            class="hub-rh-grade-pill${this._filters.grade === g ? ' is-active' : ''}"
            data-action="set-grade"
            data-grade="${g}"
          >${g === 'all' ? 'ALL' : g}</button>
        `
      )
      .join('');

    this.container.innerHTML = `
      <div class="hub-screen hub-rh-screen" data-testid="run-history-screen">
        <div class="hub-rh-summary" data-rh-summary></div>

        <section class="hub-rh-filterbar" aria-label="Shift History Filters">
          <div class="hub-rh-filter-row">
            <div class="hub-rh-scope-group" role="group" aria-label="Player Scope">
              <button
                type="button"
                class="hub-rh-scope-btn${this._filters.playerId === 'clerk_local' ? ' is-active' : ''}"
                data-action="set-scope"
                data-player-id="clerk_local"
                data-testid="rh-scope-mine"
              >MY SHIFTS</button>
              <button
                type="button"
                class="hub-rh-scope-btn${this._filters.playerId === 'all' ? ' is-active' : ''}"
                data-action="set-scope"
                data-player-id="all"
                data-testid="rh-scope-all"
              >ALL BRANCH #13</button>
            </div>

            <input
              type="search"
              class="hub-rh-search"
              data-rh-filter="search"
              data-testid="rh-search"
              placeholder="Search Run ID, weapon, wing, callsign..."
              value="${escapeHtml(this._filters.search)}"
              aria-label="Search shift history"
            />

            <select class="hub-rh-select" data-rh-filter="floorId" aria-label="Filter by store floor">
              <option value="all">ALL FLOORS</option>
              ${floorOpts}
            </select>

            <select class="hub-rh-select" data-rh-filter="weaponId" aria-label="Filter by weapon">
              <option value="all">ALL WEAPONS</option>
              ${weaponOpts}
            </select>
          </div>

          <div class="hub-rh-filter-row" style="justify-content:space-between;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-family:var(--font-mono);font-size:10px;color:#9e9889;">GRADE:</span>
              <div class="hub-rh-grades">${grades}</div>
            </div>

            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span style="font-family:var(--font-mono);font-size:10px;color:#9e9889;">SORT:</span>
              <select class="hub-rh-select" data-rh-filter="sortBy" aria-label="Sort shifts by">
                <option value="createdAt" ${this._filters.sortBy === 'createdAt' ? 'selected' : ''}>Date</option>
                <option value="survivalSec" ${this._filters.sortBy === 'survivalSec' ? 'selected' : ''}>Duration</option>
                <option value="kills" ${this._filters.sortBy === 'kills' ? 'selected' : ''}>Kills</option>
                <option value="stampsEarned" ${this._filters.sortBy === 'stampsEarned' ? 'selected' : ''}>Stamps</option>
              </select>
              <button type="button" class="hub-rh-btn" data-action="toggle-sort-dir">
                ${this._filters.sortDir === 'desc' ? 'DESC ↓' : 'ASC ↑'}
              </button>
              <button type="button" class="hub-rh-btn" data-action="reset-filters">RESET</button>
            </div>
          </div>
        </section>

        <div data-rh-results></div>
      </div>
    `;
  }

  async _load() {
    if (!this._mounted || !this.container) return;
    const reqId = ++this._reqId;
    const resultsEl = this.container.querySelector('[data-rh-results]');
    const targetEl = resultsEl || this.container;
    if (shouldShowLoadingSpinner(this.dataService, 'run-history')) {
      targetEl.innerHTML = renderLoadingBlock('SCANNING THERMAL SHIFT TAPES...');
    }

    try {
      const res = await this.dataService.getRunHistory({ ...this._filters });
      if (!this._mounted || reqId !== this._reqId) return;

      this._data = res;
      if (!resultsEl) this._renderShell();
      this._renderSummary(res?.summary);

      const activeResultsEl = this.container.querySelector('[data-rh-results]') || this.container;
      const items = res?.items || [];
      if (items.length === 0) {
        this._selectedRunId = null;
        activeResultsEl.innerHTML = renderEmptyBlock({
          title: 'NO SHIFT TAPES MATCH',
          subtitle: 'No midnight runs matched your active wing, weapon, grade, or search filters.',
          actionLabel: 'Reset Filters',
          actionAttr: 'data-action="reset-filters"',
        });
        return;
      }

      if (!this._selectedRunId || !items.some((r) => r.id === this._selectedRunId)) {
        this._selectedRunId = items[0].id;
      }
      this._renderResults();
    } catch (err) {
      if (!this._mounted || reqId !== this._reqId) return;
      this._renderSummary(null);
      const activeResultsEl = this.container.querySelector('[data-rh-results]') || this.container;
      activeResultsEl.innerHTML = renderErrorBlock({
        title: 'SHIFT LOG STORAGE UNREACHABLE',
        message: err?.message || 'Simulated 503 POS ledger timeout.',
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
        this.dataService?.setSimulatedState?.('run-history', 'normal');
        this._load();
        return;
      }

      if (action === 'reset-filters') {
        const hadFilters = this._hasActiveFilters();
        this._resetFilters();
        if (!hadFilters) {
          this.dataService?.setSimulatedState?.('global', 'normal');
          this.dataService?.setSimulatedState?.('run-history', 'normal');
        }
        this._load();
        return;
      }

      if (action === 'set-scope') {
        const pid = actionEl.dataset.playerId || 'clerk_local';
        if (pid !== this._filters.playerId) {
          this._filters.playerId = pid;
          this._filters.page = 1;
          this._syncControlsDom();
          this._load();
        }
        return;
      }

      if (action === 'set-grade') {
        const grade = actionEl.dataset.grade || 'all';
        if (grade !== this._filters.grade) {
          this._filters.grade = grade;
          this._filters.page = 1;
          this._syncControlsDom();
          this._load();
        }
        return;
      }

      if (action === 'toggle-sort-dir') {
        this._filters.sortDir = this._filters.sortDir === 'desc' ? 'asc' : 'desc';
        this._filters.page = 1;
        this._syncControlsDom();
        this._load();
        return;
      }

      if (action === 'open-dossier') {
        ev.stopPropagation();
        const runId = actionEl.dataset.runId;
        if (runId) {
          this.navigate?.('run-summary', { runId });
        }
        return;
      }
    }

    const pageBtn = ev.target.closest('[data-page]');
    if (pageBtn && !pageBtn.disabled) {
      const nextPage = Number(pageBtn.dataset.page);
      if (Number.isInteger(nextPage) && nextPage !== this._filters.page) {
        this._filters.page = nextPage;
        this._load();
      }
      return;
    }

    const rowEl = ev.target.closest('[data-run-row]');
    if (rowEl) {
      const runId = rowEl.dataset.runRow;
      if (runId && runId !== this._selectedRunId) {
        this._selectedRunId = runId;
        this._renderResults();
      }
    }
  }

  _handleChange(ev) {
    const filterEl = ev.target.closest('[data-rh-filter]');
    if (!filterEl) return;
    const key = filterEl.dataset.rhFilter;
    if (key === 'floorId' || key === 'weaponId' || key === 'sortBy') {
      this._filters[key] = filterEl.value;
      this._filters.page = 1;
      this._load();
    } else if (key === 'search') {
      this._filters.search = filterEl.value;
      this._filters.page = 1;
      if (this._debounceTimer) {
        clearTimeout(this._debounceTimer);
        this._debounceTimer = null;
      }
      this._load();
    }
  }

  _handleInput(ev) {
    const searchEl = ev.target.closest('[data-rh-filter="search"]');
    if (!searchEl) return;
    this._filters.search = searchEl.value;
    this._filters.page = 1;
    if (this._debounceTimer) clearTimeout(this._debounceTimer);
    this._debounceTimer = setTimeout(() => {
      this._debounceTimer = null;
      this._load();
    }, 120);
  }

  _renderSummary(summary) {
    const summaryEl = this.container?.querySelector('[data-rh-summary]');
    if (!summaryEl) return;
    const s = summary || {
      totalShifts: 0,
      avgSurvivalSec: 0,
      bestSurvivalSec: 0,
      totalStamps: 0,
      sRankCount: 0,
    };

    const items = Array.isArray(this._data?.items) ? this._data.items : [];
    const grades = ['S', 'A', 'B', 'C', 'D'];
    const gradeCounts = { S: 0, A: 0, B: 0, C: 0, D: 0 };
    for (const run of items) {
      if (gradeCounts[run.grade] !== undefined) gradeCounts[run.grade] += 1;
    }
    const sampleCount = Math.max(1, items.length);
    const gradeSegments = grades
      .filter((g) => gradeCounts[g] > 0)
      .map((g) => {
        const pct = ((gradeCounts[g] / sampleCount) * 100).toFixed(1);
        return `<button type="button" class="hub-rh-dist-seg hub-rh-dist-seg--${g}" style="width:${pct}%" data-action="set-grade" data-grade="${g}" title="Filter Grade ${g}: ${gradeCounts[g]} shifts"></button>`;
      })
      .join('');
    const gradeLegend = grades
      .map(
        (g) =>
          `<button type="button" class="hub-rh-dist-chip hub-rh-dist-chip--${g}${this._filters.grade === g ? ' is-active' : ''}" data-action="set-grade" data-grade="${g}">${g}:${gradeCounts[g]}</button>`
      )
      .join('');

    summaryEl.innerHTML = `
      <div class="hub-rh-timecard">
        <div class="hub-rh-tc-head">
          <div class="hub-rh-tc-brand">
            <svg class="hub-rh-cassette-svg" viewBox="0 0 44 22" width="38" height="19" aria-hidden="true">
              <rect x="1" y="1" width="42" height="20" rx="2" fill="#090b0f" stroke="rgba(234,228,210,0.35)" stroke-width="1.2"/>
              <circle cx="13" cy="11" r="5" fill="#181c24" stroke="#d4b46a" stroke-width="1.4"/>
              <circle cx="13" cy="11" r="1.5" fill="#d4b46a"/>
              <circle cx="31" cy="11" r="5" fill="#181c24" stroke="#d4b46a" stroke-width="1.4"/>
              <circle cx="31" cy="11" r="1.5" fill="#d4b46a"/>
              <rect x="18.5" y="8.5" width="7" height="5" fill="#272c37"/>
            </svg>
            <span>PUREGOLD #13 // PUNCHED TIMECARD MANIFEST</span>
          </div>
          <div class="hub-rh-tc-punches" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
        </div>

        <div class="hub-rh-tc-rail">
          <div class="hub-rh-kpi">
            <span>MATCHED SHIFTS</span>
            <strong>${formatNumber(s.totalShifts)}</strong>
          </div>
          <div class="hub-rh-kpi">
            <span>AVG SURVIVAL</span>
            <strong>${formatDuration(s.avgSurvivalSec)}</strong>
          </div>
          <div class="hub-rh-kpi">
            <span>BEST SHIFT</span>
            <strong>${formatDuration(s.bestSurvivalSec)}</strong>
          </div>
          <div class="hub-rh-kpi hub-rh-kpi--gold">
            <span>STAMPS EARNED</span>
            <strong>+${formatNumber(s.totalStamps)} ★</strong>
          </div>
          <div class="hub-rh-kpi">
            <span>S-RANK CLEARS</span>
            <strong>${formatNumber(s.sRankCount)}</strong>
          </div>
        </div>

        <div class="hub-rh-dist-bar-wrap">
          <div class="hub-rh-dist-track" aria-label="Page Shift Grade Mix">
            ${gradeSegments || '<span class="hub-rh-dist-empty"></span>'}
          </div>
          <div class="hub-rh-dist-legend">
            <span class="hub-rh-dist-caption">PAGE GRADE MIX:</span>
            ${gradeLegend}
          </div>
        </div>
      </div>
    `;
  }

  _renderPreviewDrawer(run) {
    if (!run) {
      return `
        <aside class="hub-rh-drawer" aria-label="Selected Shift Preview">
          <div class="hub-rh-drawer-kicker">SHIFT TAPE PREVIEW</div>
          <p style="font-size:12px;color:#9e9889;margin:0;">Select a row in the manifest table to inspect weapon loadouts, skill stacks, and milestone timeline.</p>
        </aside>
      `;
    }

    const floorMeta = STORE_FLOORS[run.finalFloorId] || {};
    const weaponsHtml = (run.weapons || [])
      .map(
        (w) => `
          <div class="hub-rh-loadout-item">
            <div class="hub-rh-loadout-left">
              <img src="${escapeHtml(WEAPON_SPRITES[w.id] || WEAPON_SPRITES.cart)}" alt="" />
              <div>
                <strong>${escapeHtml(getWeaponDisplayName(w))}</strong>
                <div style="font-family:var(--font-mono);font-size:9.5px;color:#9e9889;">
                  ${w.tier >= 3 ? 'RELIC T3' : `TIER ${w.tier}`} · ${escapeHtml(String(w.rarity || 'common').toUpperCase())}
                </div>
              </div>
            </div>
            <span style="font-family:var(--font-mono);color:#facc15;font-weight:700;">${w.damageSharePct || 0}%</span>
          </div>
        `
      )
      .join('');

    const skillsHtml = Object.entries(run.skills || {})
      .filter(([, count]) => count > 0)
      .map(([skillId, count]) => {
        const def = SKILLS[skillId];
        const sprite = SKILL_SPRITES[skillId];
        return `
          <span class="hub-rh-skill-tag">
            ${sprite ? `<img src="${escapeHtml(sprite)}" alt="" />` : ''}
            <span>${escapeHtml(def?.name || skillId)}</span>
            <strong style="color:#facc15;">×${count}</strong>
          </span>
        `;
      })
      .join('');

    const milestonesHtml = (run.milestones || [])
      .map(
        (m) => `
          <div class="hub-rh-ms-line">
            <span>${formatDuration(m.timeSec)}</span>
            <span>${escapeHtml(m.event)}</span>
          </div>
        `
      )
      .join('');

    return `
      <aside class="hub-rh-drawer" aria-label="Selected Shift Preview" data-testid="rh-preview-drawer">
        <div class="hub-rh-drawer-head">
          <div>
            <span class="hub-rh-drawer-kicker">SHIFT TAPE // ${escapeHtml(run.id)}</span>
            <h3 class="hub-rh-drawer-title">${escapeHtml(run.playerCallsign)} · ${escapeHtml(floorMeta.code || run.finalFloorId)}</h3>
            <span style="font-family:var(--font-mono);font-size:10px;color:#9e9889;">${formatDate(run.createdAt)}</span>
          </div>
          <span class="hub-rh-grade-badge hub-rh-grade-badge--${escapeHtml(run.grade)}">${escapeHtml(run.grade)}</span>
        </div>

        <div class="hub-rh-drawer-stats">
          <div class="hub-rh-drawer-stat">
            <span>SURVIVAL / LOOP</span>
            <strong>${formatDuration(run.survivalSec)} · L#${(run.timeLoopCount || 0) + 1}</strong>
          </div>
          <div class="hub-rh-drawer-stat">
            <span>KILLS / COMBO</span>
            <strong>${formatNumber(run.kills)} · ×${run.bestCombo}</strong>
          </div>
          <div class="hub-rh-drawer-stat">
            <span>PEAK DPS</span>
            <strong>${formatNumber(run.peakDps)} /s</strong>
          </div>
          <div class="hub-rh-drawer-stat">
            <span>STAMPS PAYOUT</span>
            <strong style="color:#facc15;">+${formatNumber(run.stampsEarned)} ★</strong>
          </div>
        </div>

        <div>
          <h4 class="hub-rh-subhead">WEAPON LOADOUTS</h4>
          <div class="hub-rh-loadout-list">${weaponsHtml}</div>
        </div>

        <div>
          <h4 class="hub-rh-subhead">SKILL STACKS</h4>
          <div class="hub-rh-skill-row">
            ${skillsHtml || '<span style="font-size:11px;color:#9e9889;">None logged</span>'}
          </div>
        </div>

        <div>
          <h4 class="hub-rh-subhead">MILESTONE TAPE</h4>
          <div class="hub-rh-ms-list">${milestonesHtml}</div>
        </div>

        <button
          type="button"
          class="hub-rh-open-btn"
          data-action="open-dossier"
          data-run-id="${escapeHtml(run.id)}"
          data-testid="rh-open-recap-btn"
        >OPEN FULL RECAP →</button>
      </aside>
    `;
  }

  _renderResults() {
    if (!this._mounted || !this.container || !this._data) return;
    const resultsEl = this.container.querySelector('[data-rh-results]') || this.container;

    const { items = [], total = 0, page = 1, pageSize = 8, totalPages = 1 } = this._data;
    const selectedRun = items.find((r) => r.id === this._selectedRunId) || items[0] || null;

    const rowsHtml = items
      .map((r) => {
        const wName = WEAPONS[r.starterWeaponId]?.tiers?.[1]?.name || r.starterWeaponId;
        const wSprite = WEAPON_SPRITES[r.starterWeaponId] || WEAPON_SPRITES.cart;
        const floorCode = STORE_FLOORS[r.finalFloorId]?.code || r.finalFloorId;
        const isSel = selectedRun && r.id === selectedRun.id;
        return `
          <tr class="hub-rh-row${isSel ? ' is-selected' : ''}" data-run-row="${escapeHtml(r.id)}">
            <td><strong>${escapeHtml(r.id)}</strong></td>
            <td>${escapeHtml(r.playerCallsign)}</td>
            <td>
              <span class="hub-rh-starter-cell">
                <img src="${escapeHtml(wSprite)}" alt="" />
                <span>${escapeHtml(wName)}</span>
              </span>
            </td>
            <td>${escapeHtml(floorCode)}</td>
            <td>${formatDuration(r.survivalSec)}</td>
            <td>${formatNumber(r.kills)}</td>
            <td>×${formatNumber(r.bestCombo)}</td>
            <td style="color:#facc15;">+${formatNumber(r.stampsEarned)} <img src="${escapeHtml(HUD_ICONS.stamps)}" alt="" style="width:12px;height:12px;vertical-align:-2px;" /></td>
            <td><span class="hub-rh-grade-badge hub-rh-grade-badge--${escapeHtml(r.grade)}">${escapeHtml(r.grade)}</span></td>
            <td>
              <button
                type="button"
                class="hub-rh-dossier-btn"
                data-action="open-dossier"
                data-run-id="${escapeHtml(r.id)}"
              >DOSSIER</button>
            </td>
          </tr>
        `;
      })
      .join('');

    resultsEl.innerHTML = `
      <div class="hub-rh-split">
        <div class="hub-rh-table-card">
          <div class="hub-rh-table-wrap">
            <table class="hub-rh-table" aria-label="Thermal Shift Manifest">
              <thead>
                <tr>
                  <th>RUN ID</th>
                  <th>CLERK</th>
                  <th>STARTER</th>
                  <th>WING</th>
                  <th>TIME</th>
                  <th>KILLS</th>
                  <th>COMBO</th>
                  <th>STAMPS</th>
                  <th>GRADE</th>
                  <th>ACTION</th>
                </tr>
              </thead>
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </div>
          ${renderPagination({ page, totalPages, total, pageSize })}
        </div>

        ${this._renderPreviewDrawer(selectedRun)}
      </div>
    `;
  }
}
