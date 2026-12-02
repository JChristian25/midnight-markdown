import {
  escapeHtml,
  formatNumber,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  renderPagination,
  renderSpecimenArtwork,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

const CATEGORY_TABS = [
  { id: 'all', label: 'ALL' },
  { id: 'common', label: 'COMMON' },
  { id: 'anomaly', label: 'ANOMALY' },
  { id: 'floor', label: 'FLOOR' },
  { id: 'boss', label: 'BOSS' },
];

const SORT_OPTIONS = [
  { value: 'lethalityPct', label: 'Lethality %' },
  { value: 'hp', label: 'HP' },
  { value: 'speed', label: 'Speed' },
  { value: 'damage', label: 'Damage' },
  { value: 'spawnWeight', label: 'Spawn Weight' },
];

const CATEGORY_BADGE_MAP = {
  common: 'adm-pill adm-pill--muted adm-badge adm-badge--muted',
  anomaly: 'adm-pill adm-pill--warn adm-badge adm-badge--amber',
  floor: 'adm-pill adm-pill--info adm-badge adm-badge--info',
  boss: 'adm-pill adm-pill--danger adm-badge adm-badge--danger',
};

function createEmptyEnemyDraft() {
  return {
    name: '',
    category: 'anomaly',
    threat: 'STALKER',
    hp: 65,
    speed: 140,
    damage: 15,
    spawnWeight: 15,
    tip: '',
    enabled: true,
  };
}

/**
 * Admin Module 3: Enemy Management CRUD workbench for Store #13 Bestiary & wave tables.
 */
export class EnemyManagementScreen {
  /**
   * @param {{ dataService: import('../../../data/dataService.js').GameDataService, openConfirm: (opts: object) => Promise<boolean>, notify: (opts: object) => void }} options
   */
  constructor({ dataService, openConfirm, notify }) {
    this.dataService = dataService;
    this.openConfirm = openConfirm;
    this.notify = notify;

    this.container = null;
    this._mounted = false;
    this._requestSeq = 0;

    this._filters = {
      category: 'all',
      search: '',
      sortBy: 'lethalityPct',
      sortDir: 'desc',
    };
    this._page = 1;
    this._pageSize = 8;
    this._items = [];
    this._pendingEditId = null;

    this._drawer = {
      open: false,
      mode: 'create',
      enemyId: null,
      enemyRef: null,
      draft: createEmptyEnemyDraft(),
      error: '',
      saving: false,
    };

    this._onClick = (event) => {
      const catBtn = event.target.closest('[data-category-tab]');
      if (catBtn) {
        const nextCat = catBtn.dataset.categoryTab;
        if (nextCat && nextCat !== this._filters.category) {
          this._filters.category = nextCat;
          this._page = 1;
          this._syncToolbar();
          this.load();
        }
        return;
      }

      const actionEl = event.target.closest('[data-action]');
      if (actionEl) {
        const action = actionEl.dataset.action;
        if (action === 'retry-load') {
          this.load();
          return;
        }
        if (action === 'reset-filters') {
          this._resetFilters();
          return;
        }
        if (action === 'new-enemy') {
          this._openCreateDrawer();
          return;
        }
        if (action === 'toggle-sort-dir') {
          this._filters.sortDir = this._filters.sortDir === 'desc' ? 'asc' : 'desc';
          this._syncToolbar();
          this.load();
          return;
        }
        if (action === 'edit-enemy') {
          const enemy = this._items.find((e) => e.id === actionEl.dataset.id);
          if (enemy) this._openEditDrawer(enemy);
          return;
        }
        if (action === 'toggle-enemy') {
          const enemy = this._items.find((e) => e.id === actionEl.dataset.id);
          if (enemy) this._handleToggleActive(enemy);
          return;
        }
        if (action === 'delete-enemy') {
          const enemy = this._items.find((e) => e.id === actionEl.dataset.id);
          if (enemy) this._handleDelete(enemy);
          return;
        }
        if (action === 'close-drawer') {
          this.closeDrawer();
          return;
        }
      }

      const pageBtn = event.target.closest('[data-page]');
      if (pageBtn && !pageBtn.disabled) {
        const nextPage = Number(pageBtn.dataset.page);
        if (Number.isFinite(nextPage) && nextPage !== this._page) {
          this._page = nextPage;
          this.load();
        }
      }
    };

    this._onInput = (event) => {
      const target = event.target;
      if (target.matches('[data-filter="search"]')) {
        this._filters.search = target.value;
        this._page = 1;
        this.load();
        return;
      }

      if (target.closest('[data-adm-drawer-form]')) {
        this._syncDraftFromForm();
      }
    };

    this._onChange = (event) => {
      const target = event.target;
      if (target.matches('[data-filter="sortBy"]')) {
        this._filters.sortBy = target.value;
        this._page = 1;
        this.load();
      }
    };

    this._onSubmit = (event) => {
      const form = event.target.closest('[data-adm-drawer-form]');
      if (!form) return;
      event.preventDefault();
      this._handleSaveDrawer();
    };
  }

  mount(container, params = {}) {
    this.container = container;
    this._mounted = true;
    this._pendingEditId = params?.editId || null;
    this._buildShellDom();

    this.container.addEventListener('click', this._onClick);
    this.container.addEventListener('input', this._onInput);
    this.container.addEventListener('change', this._onChange);
    this.container.addEventListener('submit', this._onSubmit);

    this.load();
  }

  unmount() {
    this._mounted = false;
    this._requestSeq += 1;
    this.container?.removeEventListener('click', this._onClick);
    this.container?.removeEventListener('input', this._onInput);
    this.container?.removeEventListener('change', this._onChange);
    this.container?.removeEventListener('submit', this._onSubmit);
    this.container = null;
  }

  closeDrawer() {
    if (!this._drawer.open) return false;
    this._drawer.open = false;
    this._drawer.error = '';
    this._renderDrawer();
    return true;
  }

  _buildShellDom() {
    if (!this.container) return;
    const tabsHtml = CATEGORY_TABS.map(
      (tab) => `
        <button
          type="button"
          class="adm-tab"
          data-category-tab="${tab.id}"
          data-testid="adm-enemy-tab-${tab.id}"
        >${tab.label}</button>
      `
    ).join('');

    const sortOpts = SORT_OPTIONS.map(
      (opt) => `<option value="${opt.value}">${escapeHtml(opt.label)}</option>`
    ).join('');

    this.container.innerHTML = `
      <section class="adm-module adm-screen adm-enemies" data-screen="adm-enemies" data-testid="admin-enemies-screen">
        <header class="adm-module-head adm-screen-head">
          <div>
            <span class="adm-module-kicker adm-screen-kicker">MODULE 03 // ANOMALY &amp; WAVE TABLES</span>
            <h2 class="adm-module-title adm-screen-title">ENEMY MANAGEMENT</h2>
          </div>
          <div class="adm-head-meta adm-head-actions">
            <button
              type="button"
              class="adm-btn adm-btn--primary"
              data-action="new-enemy"
              data-testid="adm-new-enemy-btn"
            >+ NEW HOSTILE</button>
          </div>
        </div>

        <div class="adm-toolbar adm-toolbar--stacked" role="search" aria-label="Enemy Filters">
          <div class="adm-tabs" role="tablist" aria-label="Enemy Category Tabs">
            ${tabsHtml}
          </div>

          <div class="adm-toolbar-row">
            <div class="adm-search">
              <input
                type="search"
                class="adm-input"
                placeholder="Search entity, sector code, threat, or floor..."
                value="${escapeHtml(this._filters.search)}"
                data-filter="search"
                data-testid="adm-enemy-search"
              />
            </div>

            <div class="adm-filter-group">
              <label class="adm-filter-label">
                <span>SORT</span>
                <select class="adm-select" data-filter="sortBy" data-testid="adm-enemy-sort">
                  ${sortOpts}
                </select>
              </label>

              <button
                type="button"
                class="adm-btn adm-btn--ghost adm-btn--sm"
                data-action="toggle-sort-dir"
                data-testid="adm-enemy-sort-dir"
              >${this._filters.sortDir === 'desc' ? '↓ DESC' : '↑ ASC'}</button>
            </div>
          </div>
        </div>

        <div class="adm-table-region" data-adm-table-region></div>
        <div class="adm-drawer-host" data-adm-drawer-host></div>
      </section>
    `;

    this._tableRegion = this.container.querySelector('[data-adm-table-region]');
    this._drawerHost = this.container.querySelector('[data-adm-drawer-host]');
    this._syncToolbar();
    this._renderDrawer();
  }

  _syncToolbar() {
    if (!this.container) return;
    for (const tabBtn of this.container.querySelectorAll('[data-category-tab]')) {
      tabBtn.classList.toggle('is-active', tabBtn.dataset.categoryTab === this._filters.category);
    }
    const searchEl = this.container.querySelector('[data-filter="search"]');
    const sortEl = this.container.querySelector('[data-filter="sortBy"]');
    const dirBtn = this.container.querySelector('[data-action="toggle-sort-dir"]');
    if (searchEl && searchEl.value !== this._filters.search) searchEl.value = this._filters.search;
    if (sortEl) sortEl.value = this._filters.sortBy;
    if (dirBtn) dirBtn.textContent = this._filters.sortDir === 'desc' ? '↓ DESC' : '↑ ASC';
  }

  _resetFilters() {
    this._filters = {
      category: 'all',
      search: '',
      sortBy: 'lethalityPct',
      sortDir: 'desc',
    };
    this._page = 1;
    this._syncToolbar();
    this.load();
  }

  async load() {
    if (!this._tableRegion) return;
    const reqId = ++this._requestSeq;
    if (shouldShowLoadingSpinner(this.dataService, 'enemies')) {
      this._tableRegion.innerHTML = renderLoadingBlock('SCANNING BRANCH #13 HOSTILE MANIFEST...');
    }

    try {
      const res = await this.dataService.adminListEnemies({
        category: this._filters.category,
        search: this._filters.search,
        sortBy: this._filters.sortBy,
        sortDir: this._filters.sortDir,
        page: this._page,
        pageSize: this._pageSize,
      });

      if (!this._mounted || reqId !== this._requestSeq || !this._tableRegion) return;

      this._items = res.items || [];
      this._page = res.page || 1;

      if (this._pendingEditId) {
        const editId = this._pendingEditId;
        this._pendingEditId = null;
        await this._resolveDeepLinkEdit(editId, reqId);
        if (!this._mounted || reqId !== this._requestSeq) return;
      }

      if (this._items.length === 0) {
        const hasFilters = this._filters.category !== 'all' || this._filters.search.trim() !== '';
        this._tableRegion.innerHTML = renderEmptyBlock({
          title: 'NO HOSTILE SPECIMENS FOUND',
          subtitle: hasFilters
            ? 'No enemy definitions match the active category tab or search query.'
            : 'Wave manifest returned zero hostile entities.',
          actionLabel: hasFilters ? 'Reset Filters' : 'Reload Manifest',
          actionAttr: hasFilters ? 'data-action="reset-filters"' : 'data-action="retry-load"',
        });
        return;
      }

      this._renderTable(res);
    } catch (err) {
      if (!this._mounted || reqId !== this._requestSeq || !this._tableRegion) return;
      this._tableRegion.innerHTML = renderErrorBlock({
        title: 'HOSTILE MANIFEST ERROR',
        message: err?.message || 'Unable to query Store #13 enemy definitions.',
        retryLabel: 'Retry Query',
        retryAttr: 'data-action="retry-load"',
      });
    }
  }

  async _resolveDeepLinkEdit(editId, reqId) {
    let target = this._items.find((e) => e.id === editId);
    if (!target) {
      try {
        const allRes = await this.dataService.adminListEnemies({ page: 1, pageSize: 100 });
        if (!this._mounted || reqId !== this._requestSeq) return;
        target = (allRes.items || []).find((e) => e.id === editId);
      } catch {
        target = null;
      }
    }
    if (target) {
      this._openEditDrawer(target);
    }
  }

  _renderTable(res) {
    const rowsHtml = res.items
      .map((enemy) => {
        const catBadge = CATEGORY_BADGE_MAP[enemy.category] || 'adm-badge adm-badge--muted';
        const lethality = Number(enemy.lethalityPct || 0).toFixed(1);
        return `
          <tr data-testid="adm-enemy-row-${escapeHtml(enemy.id)}">
            <td>
              <div class="adm-entity-cell">
                <div class="adm-specimen-frame">
                  ${renderSpecimenArtwork(enemy, 'is-thumb')}
                </div>
                <div>
                  <strong class="adm-entity-name">${escapeHtml(enemy.name)}</strong>
                  <span class="adm-entity-sub">${escapeHtml(enemy.threat)} · ${escapeHtml(enemy.floorTag || 'ALL FLOORS')}</span>
                </div>
              </div>
            </td>
            <td><span class="adm-code-pill">${escapeHtml(enemy.sectorCode || 'SEC-XX')}</span></td>
            <td><span class="${catBadge}">${escapeHtml(String(enemy.category || 'common').toUpperCase())}</span></td>
            <td class="adm-num">${formatNumber(enemy.hp)}</td>
            <td class="adm-num">${formatNumber(enemy.speed)}</td>
            <td class="adm-num">${formatNumber(enemy.damage)}</td>
            <td class="adm-num">${formatNumber(enemy.spawnWeight)}</td>
            <td class="adm-num"><strong>${lethality}%</strong></td>
            <td>
              <button
                type="button"
                class="adm-switch-pill ${enemy.enabled ? 'is-on' : 'is-off'}"
                data-action="toggle-enemy"
                data-id="${escapeHtml(enemy.id)}"
                data-testid="adm-enemy-toggle-${escapeHtml(enemy.id)}"
                aria-pressed="${enemy.enabled ? 'true' : 'false'}"
              >${enemy.enabled ? 'ACTIVE' : 'DISABLED'}</button>
            </td>
            <td>
              <div class="adm-row-actions">
                <button
                  type="button"
                  class="adm-btn adm-btn--amber adm-btn--sm"
                  data-action="edit-enemy"
                  data-id="${escapeHtml(enemy.id)}"
                  data-testid="adm-enemy-edit-${escapeHtml(enemy.id)}"
                >EDIT</button>
                <button
                  type="button"
                  class="adm-btn adm-btn--danger adm-btn--sm"
                  data-action="delete-enemy"
                  data-id="${escapeHtml(enemy.id)}"
                  data-testid="adm-enemy-delete-${escapeHtml(enemy.id)}"
                >DELETE</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    this._tableRegion.innerHTML = `
      <div class="adm-table-wrap">
        <table class="adm-table" data-testid="adm-enemies-table">
          <thead>
            <tr>
              <th>SPECIMEN</th>
              <th>SECTOR</th>
              <th>CATEGORY</th>
              <th class="adm-num">HP</th>
              <th class="adm-num">SPEED</th>
              <th class="adm-num">DMG</th>
              <th class="adm-num">WEIGHT</th>
              <th class="adm-num">LETHALITY</th>
              <th>ACTIVE</th>
              <th>ACTIONS</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      ${renderPagination(res)}
    `;
  }

  _openCreateDrawer() {
    this._drawer = {
      open: true,
      mode: 'create',
      enemyId: null,
      enemyRef: { id: 'custom_mob', name: 'Prototype Hostile', spriteUrl: null },
      draft: createEmptyEnemyDraft(),
      error: '',
      saving: false,
    };
    this._renderDrawer();
  }

  _openEditDrawer(enemy) {
    this._drawer = {
      open: true,
      mode: 'edit',
      enemyId: enemy.id,
      enemyRef: enemy,
      draft: {
        name: enemy.name || '',
        category: enemy.category || 'common',
        threat: enemy.threat || 'SWARMER',
        hp: enemy.hp ?? 50,
        speed: enemy.speed ?? 120,
        damage: enemy.damage ?? 14,
        spawnWeight: enemy.spawnWeight ?? 15,
        tip: enemy.tip || '',
        enabled: enemy.enabled !== false,
      },
      error: '',
      saving: false,
    };
    this._renderDrawer();
  }

  _syncDraftFromForm() {
    const form = this._drawerHost?.querySelector('[data-adm-drawer-form]');
    if (!form) return;
    this._drawer.draft = {
      name: form.elements.name.value,
      category: form.elements.category.value,
      threat: form.elements.threat.value,
      hp: Number(form.elements.hp.value),
      speed: Number(form.elements.speed.value),
      damage: Number(form.elements.damage.value),
      spawnWeight: Number(form.elements.spawnWeight.value),
      tip: form.elements.tip.value,
      enabled: form.elements.enabled.checked,
    };
  }

  async _handleSaveDrawer() {
    this._syncDraftFromForm();
    const d = this._drawer.draft;
    const name = String(d.name || '').trim();
    if (!name) {
      this._drawer.error = 'Hostile entity name is required.';
      this._renderDrawer();
      return;
    }
    if (!Number.isFinite(d.hp) || d.hp < 5) {
      this._drawer.error = 'HP must be at least 5.';
      this._renderDrawer();
      return;
    }
    if (!Number.isFinite(d.speed) || d.speed < 10) {
      this._drawer.error = 'Speed must be at least 10.';
      this._renderDrawer();
      return;
    }
    if (!Number.isFinite(d.damage) || d.damage < 1) {
      this._drawer.error = 'Damage must be at least 1.';
      this._renderDrawer();
      return;
    }
    if (!Number.isFinite(d.spawnWeight) || d.spawnWeight < 0) {
      this._drawer.error = 'Spawn Weight must be 0 or greater.';
      this._renderDrawer();
      return;
    }

    const payload = {
      name,
      category: d.category,
      threat: String(d.threat || 'STALKER').trim().toUpperCase(),
      hp: Math.round(d.hp),
      speed: Math.round(d.speed),
      damage: Math.round(d.damage),
      spawnWeight: Math.round(d.spawnWeight),
      tip: String(d.tip || '').trim(),
      enabled: Boolean(d.enabled),
    };

    this._drawer.saving = true;
    this._drawer.error = '';
    this._renderDrawer();

    const isCreate = this._drawer.mode === 'create';
    const res = isCreate
      ? await this.dataService.adminCreateEnemy(payload)
      : await this.dataService.adminUpdateEnemy(this._drawer.enemyId, payload);

    if (!this._mounted) return;
    this._drawer.saving = false;

    if (!res?.ok) {
      this._drawer.error = res?.reason === 'duplicate_id'
        ? 'An enemy definition with this ID already exists.'
        : 'Failed to save hostile definition.';
      this._renderDrawer();
      return;
    }

    this._drawer.open = false;
    this._renderDrawer();
    this.notify({
      tag: isCreate ? 'HOSTILE REGISTERED' : 'HOSTILE TUNED',
      message: `${res.enemy.name} updated (HP ${res.enemy.hp}, SPD ${res.enemy.speed}, DMG ${res.enemy.damage}).`,
      tone: 'success',
    });
    if (isCreate) {
      await this._focusCreatedRecord(res.enemy);
    }
    this.load();
  }

  async _focusCreatedRecord(created) {
    if (!created || !this._mounted) return;
    let filtersChanged = false;
    if (this._filters.search.trim()) {
      this._filters.search = '';
      filtersChanged = true;
    }
    if (this._filters.category !== 'all' && this._filters.category !== created.category) {
      this._filters.category = 'all';
      filtersChanged = true;
    }
    if (filtersChanged) this._syncToolbar();

    try {
      const allRes = await this.dataService.adminListEnemies({
        category: this._filters.category,
        search: this._filters.search,
        sortBy: this._filters.sortBy,
        sortDir: this._filters.sortDir,
        page: 1,
        pageSize: 200,
      });
      if (!this._mounted) return;
      const idx = (allRes.items || []).findIndex((e) => e.id === created.id);
      if (idx >= 0) {
        this._page = Math.floor(idx / this._pageSize) + 1;
      }
    } catch {
      // Keep current page if lookup fails
    }
  }

  async _handleToggleActive(enemy) {
    const nextEnabled = !enemy.enabled;
    const res = await this.dataService.adminUpdateEnemy(enemy.id, { enabled: nextEnabled });
    if (!this._mounted) return;

    if (res?.ok) {
      this.notify({
        tag: nextEnabled ? 'SPAWN ENABLED' : 'SPAWN SUPPRESSED',
        message: `${enemy.name} is now ${nextEnabled ? 'active' : 'disabled'} in wave spawn tables.`,
        tone: nextEnabled ? 'success' : 'warning',
      });
      this.load();
    }
  }

  async _handleDelete(enemy) {
    const confirmed = await this.openConfirm({
      title: 'PURGE HOSTILE DEFINITION',
      message: `Purge ${enemy.name} (${enemy.sectorCode || enemy.id}) from wave tables? This records a CRITICAL audit entry.`,
      confirmLabel: 'Purge Hostile',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!confirmed || !this._mounted) return;

    const res = await this.dataService.adminDeleteEnemy(enemy.id);
    if (!this._mounted) return;

    if (res?.ok) {
      if (this._drawer.open && this._drawer.enemyId === enemy.id) {
        this._drawer.open = false;
        this._renderDrawer();
      }
      this.notify({
        tag: 'HOSTILE PURGED',
        message: `Removed ${enemy.name} from Branch #13 wave tables.`,
        tone: 'warning',
      });
      this.load();
    }
  }

  _renderDrawer() {
    if (!this._drawerHost) return;
    if (!this._drawer.open) {
      this._drawerHost.innerHTML = '';
      return;
    }

    const d = this._drawer.draft;
    const isEdit = this._drawer.mode === 'edit';
    const catOpts = CATEGORY_TABS.filter((c) => c.id !== 'all')
      .map(
        (cat) =>
          `<option value="${cat.id}" ${d.category === cat.id ? 'selected' : ''}>${cat.label}</option>`
      )
      .join('');

    this._drawerHost.innerHTML = `
      <div class="adm-drawer-backdrop" data-action="close-drawer" aria-hidden="true"></div>
      <aside
        class="adm-drawer adm-drawer--slide is-open"
        role="dialog"
        aria-modal="true"
        aria-label="${isEdit ? 'Edit Hostile Entity' : 'Register New Hostile'}"
        data-testid="adm-enemy-drawer"
      >
        <header class="adm-drawer-head">
          <div>
            <span class="adm-drawer-kicker">${isEdit ? `EDIT // ${escapeHtml(this._drawer.enemyId)}` : 'CREATE // WAVE ENTITY'}</span>
            <h3 class="adm-drawer-title">${isEdit ? 'TUNE HOSTILE ENTITY' : 'REGISTER NEW HOSTILE'}</h3>
          </div>
          <button
            type="button"
            class="adm-drawer-close"
            data-action="close-drawer"
            data-drawer-close
            aria-label="Close Hostile Editor"
          >×</button>
        </header>

        <form class="adm-form" data-adm-drawer-form novalidate>
          <div class="adm-drawer-body">
            ${this._drawer.error ? `<div class="adm-form-error" role="alert">${escapeHtml(this._drawer.error)}</div>` : ''}

            <div class="adm-specimen-banner">
              <div class="adm-specimen-frame adm-specimen-frame--lg">
                ${renderSpecimenArtwork(this._drawer.enemyRef, 'is-lg')}
              </div>
              <div>
                <span class="adm-drawer-kicker">${escapeHtml(this._drawer.enemyRef?.sectorCode || 'NEW SECTOR')}</span>
                <strong class="adm-entity-name">${escapeHtml(d.name || 'New Hostile Entity')}</strong>
                <span class="adm-entity-sub">${escapeHtml(d.threat || 'STALKER')}</span>
              </div>
            </div>

            <div class="adm-form-grid">
              <label class="adm-field adm-field--full">
                <span class="adm-label">ENTITY NAME *</span>
                <input type="text" class="adm-input" name="name" value="${escapeHtml(d.name)}" required />
              </label>

              <label class="adm-field">
                <span class="adm-label">CATEGORY</span>
                <select class="adm-select" name="category">${catOpts}</select>
              </label>

              <label class="adm-field">
                <span class="adm-label">THREAT DESIGNATION</span>
                <input type="text" class="adm-input" name="threat" value="${escapeHtml(d.threat)}" />
              </label>

              <label class="adm-field">
                <span class="adm-label">HP</span>
                <input type="number" class="adm-input" name="hp" min="5" step="1" value="${escapeHtml(d.hp)}" required />
              </label>

              <label class="adm-field">
                <span class="adm-label">SPEED</span>
                <input type="number" class="adm-input" name="speed" min="10" step="2" value="${escapeHtml(d.speed)}" required />
              </label>

              <label class="adm-field">
                <span class="adm-label">DAMAGE</span>
                <input type="number" class="adm-input" name="damage" min="1" step="1" value="${escapeHtml(d.damage)}" required />
              </label>

              <label class="adm-field">
                <span class="adm-label">SPAWN WEIGHT</span>
                <input type="number" class="adm-input" name="spawnWeight" min="0" step="1" value="${escapeHtml(d.spawnWeight)}" required />
              </label>

              <label class="adm-field adm-field--full">
                <span class="adm-label">FIELD TIP / COUNTERMEASURE</span>
                <textarea class="adm-textarea" name="tip" rows="3">${escapeHtml(d.tip)}</textarea>
              </label>

              <label class="adm-check-row adm-field--full">
                <input type="checkbox" name="enabled" ${d.enabled ? 'checked' : ''} />
                <span>ACTIVE IN STORE #13 SPAWN TABLES</span>
              </label>
            </div>
          </div>

          <footer class="adm-drawer-footer">
            <button type="button" class="adm-btn adm-btn--ghost" data-action="close-drawer">CANCEL</button>
            <button
              type="submit"
              class="adm-btn adm-btn--primary"
              data-testid="adm-enemy-save-btn"
              ${this._drawer.saving ? 'disabled' : ''}
            >${this._drawer.saving ? 'SAVING...' : isEdit ? 'SAVE HOSTILE' : 'CREATE HOSTILE'}</button>
          </footer>
        </form>
      </aside>
    `;
  }
}
