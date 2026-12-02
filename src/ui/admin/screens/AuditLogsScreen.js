import {
  escapeHtml,
  formatDate,
  formatNumber,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  renderPagination,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

const ENTITY_TYPE_OPTIONS = ['PLAYER', 'WEAPON', 'ENEMY', 'ITEM', 'ECONOMY', 'SYSTEM'];
const SEVERITY_OPTIONS = ['INFO', 'WARN', 'CRITICAL'];
const SORT_OPTIONS = [
  { value: 'timestamp', label: 'Newest' },
  { value: 'severity', label: 'Severity' },
  { value: 'actor', label: 'Actor' },
];

function renderDiffJsonPanel(primary, counterpart, side) {
  if (primary === null || primary === undefined) {
    const emptyNote = side === 'before' ? '// NULL (NEWLY CREATED ENTITY)' : '// NULL (ENTITY REMOVED)';
    return `<pre class="adm-diff-pre adm-diff-pre--null">${escapeHtml(emptyNote)}</pre>`;
  }

  if (typeof primary !== 'object' || Array.isArray(primary)) {
    return `<pre class="adm-diff-pre">${escapeHtml(JSON.stringify(primary, null, 2))}</pre>`;
  }

  const other = counterpart && typeof counterpart === 'object' ? counterpart : {};
  const entries = Object.entries(primary);
  if (entries.length === 0) {
    return '<pre class="adm-diff-pre">{}</pre>';
  }

  const lines = entries.map(([key, val], idx) => {
    const hasOther = Object.prototype.hasOwnProperty.call(other, key);
    const same = hasOther && JSON.stringify(other[key]) === JSON.stringify(val);
    let cls = 'adm-diff-line';
    if (!hasOther) {
      cls += side === 'after' ? ' is-added' : ' is-removed';
    } else if (!same) {
      cls += side === 'after' ? ' is-changed-after' : ' is-changed-before';
    }
    const comma = idx < entries.length - 1 ? ',' : '';
    const lineText = `  ${JSON.stringify(key)}: ${JSON.stringify(val)}${comma}`;
    return `<span class="${cls}">${escapeHtml(lineText)}</span>`;
  });

  return `<pre class="adm-diff-pre">{\n${lines.join('\n')}\n}</pre>`;
}

/**
 * Admin Module 8: Chronological Security & Balance Audit Ledger
 * with multi-facet filters, pagination, and expandable Before/After JSON State Diffs.
 */
export class AuditLogsScreen {
  constructor({ dataService, navigate, openConfirm, notify, bus, runState } = {}) {
    this.dataService = dataService;
    this.navigate = navigate || (() => {});
    this.openConfirm = openConfirm;
    this.notify = notify;
    this.bus = bus;
    this.runState = runState;

    this._filters = {
      actor: 'all',
      entityType: 'all',
      severity: 'all',
      search: '',
      sortBy: 'timestamp',
      sortDir: 'desc',
      page: 1,
      pageSize: 8,
    };

    this._data = null;
    this._expandedIds = new Set();
    this._loadToken = 0;
    this._searchTimer = null;
    this._mounted = false;
    this.container = null;
  }

  mount(container) {
    this.container = container;
    this._mounted = true;
    this._renderFrame();
    this._bindEvents();
    this._load();
  }

  unmount() {
    this._mounted = false;
    clearTimeout(this._searchTimer);
    if (this.container) {
      this.container.removeEventListener('click', this._onClick);
      this.container.removeEventListener('change', this._onChange);
      this.container.removeEventListener('input', this._onInput);
      this.container.innerHTML = '';
    }
    this.container = null;
  }

  _renderFrame() {
    if (!this.container) return;
    const f = this._filters;

    this.container.innerHTML = `
      <section class="adm-module adm-audit" data-testid="admin-audit-screen">
        <header class="adm-module-head">
          <div>
            <span class="adm-module-kicker">MODULE 08 // SECURITY &amp; MUTATION LEDGER</span>
            <h2 class="adm-module-title">SYSTEM AUDIT LOGS</h2>
            <p class="adm-module-sub">Chronological ledger of all admin writes, Live Ops toggles, Stamp grants, and status suspensions with JSON state diffs.</p>
          </div>
          <div class="adm-head-meta" data-adm-audit-summary></div>
        </header>

        <div class="adm-toolbar" role="search" aria-label="Filter audit logs">
          <div class="adm-field adm-field--grow">
            <label class="adm-label" for="adm-audit-search">SEARCH LEDGER</label>
            <input
              id="adm-audit-search"
              class="adm-input"
              type="search"
              name="search"
              value="${escapeHtml(f.search)}"
              placeholder="Audit ID (AUD-4108), Actor, Entity ID, or Summary..."
              data-testid="audit-search-input"
            />
          </div>

          <div class="adm-field">
            <label class="adm-label" for="adm-audit-entity">ENTITY TYPE</label>
            <select id="adm-audit-entity" class="adm-select" name="entityType" data-testid="audit-entity-filter">
              <option value="all"${f.entityType === 'all' ? ' selected' : ''}>ALL ENTITIES</option>
              ${ENTITY_TYPE_OPTIONS.map(
                (et) => `<option value="${et}"${f.entityType === et ? ' selected' : ''}>${et}</option>`
              ).join('')}
            </select>
          </div>

          <div class="adm-field">
            <label class="adm-label" for="adm-audit-severity">SEVERITY</label>
            <select id="adm-audit-severity" class="adm-select" name="severity" data-testid="audit-severity-filter">
              <option value="all"${f.severity === 'all' ? ' selected' : ''}>ALL SEVERITIES</option>
              ${SEVERITY_OPTIONS.map(
                (sev) => `<option value="${sev}"${f.severity === sev ? ' selected' : ''}>${sev}</option>`
              ).join('')}
            </select>
          </div>

          <div class="adm-field">
            <label class="adm-label" for="adm-audit-actor">ACTOR</label>
            <select id="adm-audit-actor" class="adm-select" name="actor" data-testid="audit-actor-filter">
              <option value="all">ALL ACTORS</option>
            </select>
          </div>

          <div class="adm-field">
            <label class="adm-label" for="adm-audit-sort">SORT BY</label>
            <div class="adm-sort-pair">
              <select id="adm-audit-sort" class="adm-select" name="sortBy" data-testid="audit-sort-select">
                ${SORT_OPTIONS.map(
                  (opt) => `<option value="${opt.value}"${f.sortBy === opt.value ? ' selected' : ''}>${opt.label}</option>`
                ).join('')}
              </select>
              <button
                type="button"
                class="adm-btn adm-btn--ghost adm-sort-dir"
                data-action="toggle-sort-dir"
                title="Toggle sort direction"
                data-testid="audit-sort-dir"
              >${f.sortDir === 'desc' ? '↓ DESC' : '↑ ASC'}</button>
            </div>
          </div>
        </div>

        <div class="adm-audit-body" data-adm-audit-body></div>
      </section>
    `;
  }

  _bindEvents() {
    this._onClick = (ev) => {
      const target = ev.target;

      const pageBtn = target.closest('[data-page]');
      if (pageBtn && !pageBtn.disabled) {
        this._filters.page = Number(pageBtn.dataset.page) || 1;
        this._load();
        return;
      }

      const actionEl = target.closest('[data-action]');
      if (!actionEl) return;
      const action = actionEl.dataset.action;

      if (action === 'toggle-sort-dir') {
        this._filters.sortDir = this._filters.sortDir === 'desc' ? 'asc' : 'desc';
        this._filters.page = 1;
        actionEl.textContent = this._filters.sortDir === 'desc' ? '↓ DESC' : '↑ ASC';
        this._load();
        return;
      }

      if (action === 'reset-filters') {
        this._resetFilters();
        return;
      }

      if (action === 'retry-load') {
        this._load();
        return;
      }

      if (action === 'toggle-diff') {
        const id = actionEl.dataset.auditId;
        if (!id) return;
        if (this._expandedIds.has(id)) {
          this._expandedIds.delete(id);
        } else {
          this._expandedIds.add(id);
        }
        this._renderBody();
      }
    };

    this._onChange = (ev) => {
      const el = ev.target;
      if (!el?.name) return;
      if (el.name === 'entityType') {
        this._filters.entityType = el.value;
        this._filters.page = 1;
        this._load();
      } else if (el.name === 'severity') {
        this._filters.severity = el.value;
        this._filters.page = 1;
        this._load();
      } else if (el.name === 'actor') {
        this._filters.actor = el.value;
        this._filters.page = 1;
        this._load();
      } else if (el.name === 'sortBy') {
        this._filters.sortBy = el.value;
        this._filters.sortDir = el.value === 'actor' ? 'asc' : 'desc';
        const dirBtn = this.container?.querySelector('[data-action="toggle-sort-dir"]');
        if (dirBtn) dirBtn.textContent = this._filters.sortDir === 'desc' ? '↓ DESC' : '↑ ASC';
        this._filters.page = 1;
        this._load();
      }
    };

    this._onInput = (ev) => {
      const el = ev.target;
      if (el?.name === 'search') {
        this._filters.search = el.value;
        this._filters.page = 1;
        clearTimeout(this._searchTimer);
        this._searchTimer = setTimeout(() => this._load(), 120);
      }
    };

    this.container.addEventListener('click', this._onClick);
    this.container.addEventListener('change', this._onChange);
    this.container.addEventListener('input', this._onInput);
  }

  _resetFilters() {
    this._filters = {
      actor: 'all',
      entityType: 'all',
      severity: 'all',
      search: '',
      sortBy: 'timestamp',
      sortDir: 'desc',
      page: 1,
      pageSize: 8,
    };
    const searchEl = this.container?.querySelector('#adm-audit-search');
    const entityEl = this.container?.querySelector('#adm-audit-entity');
    const sevEl = this.container?.querySelector('#adm-audit-severity');
    const actorEl = this.container?.querySelector('#adm-audit-actor');
    const sortEl = this.container?.querySelector('#adm-audit-sort');
    const dirEl = this.container?.querySelector('[data-action="toggle-sort-dir"]');
    if (searchEl) searchEl.value = '';
    if (entityEl) entityEl.value = 'all';
    if (sevEl) sevEl.value = 'all';
    if (actorEl) actorEl.value = 'all';
    if (sortEl) sortEl.value = 'timestamp';
    if (dirEl) dirEl.textContent = '↓ DESC';
    this._load();
  }

  _syncActorFacet(actors = []) {
    const actorSelect = this.container?.querySelector('#adm-audit-actor');
    if (!actorSelect) return;
    const current = this._filters.actor;
    const unique = [...new Set(actors.filter(Boolean))];
    if (current !== 'all' && !unique.includes(current)) {
      unique.unshift(current);
    }
    actorSelect.innerHTML = [
      '<option value="all">ALL ACTORS</option>',
      ...unique.map(
        (act) => `<option value="${escapeHtml(act)}"${act === current ? ' selected' : ''}>${escapeHtml(act)}</option>`
      ),
    ].join('');
  }

  async _load() {
    const token = ++this._loadToken;
    const body = this.container?.querySelector('[data-adm-audit-body]');
    if (body && shouldShowLoadingSpinner(this.dataService, 'audit')) {
      body.innerHTML = renderLoadingBlock('QUERYING SECURITY AUDIT LEDGER...');
    }

    try {
      const res = await this.dataService.adminListAuditLogs({ ...this._filters });
      if (!this._mounted || token !== this._loadToken) return;
      this._data = res;
      this._syncActorFacet(res?.facets?.actors || []);

      const summaryEl = this.container?.querySelector('[data-adm-audit-summary]');
      if (summaryEl) {
        summaryEl.innerHTML = `
          <span class="adm-pill adm-pill--muted">${formatNumber(res.total)} EVENTS</span>
          <span class="adm-pill adm-pill--info">${(res.facets?.actors || []).length} ACTORS</span>
        `;
      }

      this._renderBody();
    } catch (err) {
      if (!this._mounted || token !== this._loadToken) return;
      if (body) {
        body.innerHTML = renderErrorBlock({
          title: 'AUDIT LEDGER QUERY FAILED',
          message: err?.message || 'Unable to retrieve Branch #13 security audit events.',
        });
      }
    }
  }

  _renderBody() {
    const body = this.container?.querySelector('[data-adm-audit-body]');
    if (!body || !this._data) return;

    const { items = [], total = 0, page = 1, pageSize = 8, totalPages = 1 } = this._data;
    if (items.length === 0) {
      body.innerHTML = renderEmptyBlock({
        title: 'NO AUDIT EVENTS MATCH FILTER',
        subtitle: 'No chronological audit records matched the selected entity, severity, actor, or search filter.',
        actionLabel: 'Reset Audit Filters',
      });
      return;
    }

    const rowsHtml = items
      .map((log) => {
        const isOpen = this._expandedIds.has(log.id);
        const sevSlug = String(log.severity || 'INFO').toLowerCase();
        const diffHtml = isOpen
          ? `
            <tr class="adm-diff-row" data-testid="audit-diff-row-${escapeHtml(log.id)}">
              <td colspan="7">
                <div class="adm-diff-wrap">
                  <div class="adm-diff-pane adm-diff-pane--before">
                    <div class="adm-diff-head">
                      <span>BEFORE STATE</span>
                      <span class="adm-code-tag">${escapeHtml(log.entityType)} :: ${escapeHtml(log.entityId || '—')}</span>
                    </div>
                    ${renderDiffJsonPanel(log.before, log.after, 'before')}
                  </div>
                  <div class="adm-diff-pane adm-diff-pane--after">
                    <div class="adm-diff-head">
                      <span>AFTER STATE</span>
                      <span class="adm-code-tag">${escapeHtml(log.action)}</span>
                    </div>
                    ${renderDiffJsonPanel(log.after, log.before, 'after')}
                  </div>
                </div>
              </td>
            </tr>
          `
          : '';

        return `
          <tr class="adm-row${isOpen ? ' is-expanded' : ''}" data-testid="audit-row-${escapeHtml(log.id)}">
            <td><span class="adm-code-tag">${escapeHtml(log.id)}</span></td>
            <td class="adm-mono adm-nowrap">${formatDate(log.timestamp)}</td>
            <td><strong class="adm-actor-tag">${escapeHtml(log.actor)}</strong></td>
            <td>
              <div class="adm-entity-cell">
                <span class="adm-pill adm-pill--muted">${escapeHtml(log.entityType)}</span>
                <span class="adm-mono">${escapeHtml(log.entityId || '—')}</span>
              </div>
              <div class="adm-cell-sub">${escapeHtml(log.action)}</div>
            </td>
            <td><span class="adm-sev-pill adm-sev-pill--${escapeHtml(sevSlug)}">${escapeHtml(log.severity)}</span></td>
            <td class="adm-audit-summary">${escapeHtml(log.summary)}</td>
            <td class="adm-actions-col">
              <button
                type="button"
                class="adm-btn adm-btn--sm${isOpen ? ' adm-btn--primary' : ''}"
                data-action="toggle-diff"
                data-audit-id="${escapeHtml(log.id)}"
                aria-expanded="${String(isOpen)}"
                data-testid="inspect-diff-${escapeHtml(log.id)}"
              >${isOpen ? 'HIDE DIFF' : 'INSPECT DIFF'}</button>
            </td>
          </tr>
          ${diffHtml}
        `;
      })
      .join('');

    body.innerHTML = `
      <div class="adm-table-wrap">
        <table class="adm-table" data-testid="audit-table">
          <thead>
            <tr>
              <th>AUDIT ID</th>
              <th>TIMESTAMP</th>
              <th>ACTOR</th>
              <th>ENTITY / ACTION</th>
              <th>SEVERITY</th>
              <th>SUMMARY</th>
              <th class="adm-actions-col">STATE DIFF</th>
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
}
