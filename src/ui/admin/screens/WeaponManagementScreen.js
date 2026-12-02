import {
  escapeHtml,
  formatNumber,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  renderPagination,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

const WEAPON_CATEGORIES = ['MELEE', 'RANGED', 'AURA', 'PIERCE', 'ORDNANCE'];

const SORT_OPTIONS = [
  { value: 'pickRatePct', label: 'Pick Rate %' },
  { value: 'winRatePct', label: 'Win Rate %' },
  { value: 'baseDamage', label: 'Base Damage' },
  { value: 'avgDps', label: 'Avg DPS' },
];

function computeDpsPreview(baseDamage, cooldownMs) {
  const dmg = Math.max(1, Number(baseDamage) || 0);
  const cd = Math.max(120, Number(cooldownMs) || 120);
  const singleTarget = (dmg * 1000) / cd;
  const projectedAvgDps = Math.round(singleTarget * 4.4);
  return {
    singleTarget: singleTarget.toFixed(1),
    projectedAvgDps,
  };
}

function createEmptyDraft() {
  return {
    name: '',
    tier2Name: '',
    tier3Name: '',
    category: 'MELEE',
    baseDamage: 18,
    cooldownMs: 950,
    range: 160,
    summary: '',
    enabled: true,
  };
}

/**
 * Admin Module 2: Weapon Management CRUD workbench for Store #13 Armory hardware.
 */
export class WeaponManagementScreen {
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
      status: 'all',
      search: '',
      sortBy: 'pickRatePct',
      sortDir: 'desc',
    };
    this._page = 1;
    this._pageSize = 8;
    this._items = [];
    this._pendingEditId = null;

    this._drawer = {
      open: false,
      mode: 'create',
      weaponId: null,
      draft: createEmptyDraft(),
      error: '',
      saving: false,
    };

    this._onClick = (event) => {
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
        if (action === 'new-weapon') {
          this._openCreateDrawer();
          return;
        }
        if (action === 'toggle-sort-dir') {
          this._filters.sortDir = this._filters.sortDir === 'desc' ? 'asc' : 'desc';
          this._syncToolbar();
          this.load();
          return;
        }
        if (action === 'edit-weapon') {
          const id = actionEl.dataset.id;
          const weapon = this._items.find((w) => w.id === id);
          if (weapon) this._openEditDrawer(weapon);
          return;
        }
        if (action === 'toggle-weapon') {
          const id = actionEl.dataset.id;
          const weapon = this._items.find((w) => w.id === id);
          if (weapon) this._handleToggleStatus(weapon);
          return;
        }
        if (action === 'delete-weapon') {
          const id = actionEl.dataset.id;
          const weapon = this._items.find((w) => w.id === id);
          if (weapon) this._handleDelete(weapon);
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
        this._updateDpsPreviewDom();
      }
    };

    this._onChange = (event) => {
      const target = event.target;
      if (target.matches('[data-filter="category"]')) {
        this._filters.category = target.value;
        this._page = 1;
        this.load();
      } else if (target.matches('[data-filter="status"]')) {
        this._filters.status = target.value;
        this._page = 1;
        this.load();
      } else if (target.matches('[data-filter="sortBy"]')) {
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
    const catOpts = WEAPON_CATEGORIES.map(
      (cat) => `<option value="${cat}">${cat}</option>`
    ).join('');
    const sortOpts = SORT_OPTIONS.map(
      (opt) => `<option value="${opt.value}">${escapeHtml(opt.label)}</option>`
    ).join('');

    this.container.innerHTML = `
      <section class="adm-module adm-screen adm-weapons" data-screen="adm-weapons" data-testid="admin-weapons-screen">
        <header class="adm-module-head adm-screen-head">
          <div>
            <span class="adm-module-kicker adm-screen-kicker">MODULE 02 // ARMORY HARDWARE REGISTRY</span>
            <h2 class="adm-module-title adm-screen-title">WEAPON MANAGEMENT</h2>
          </div>
          <div class="adm-head-meta adm-head-actions">
            <button
              type="button"
              class="adm-btn adm-btn--primary"
              data-action="new-weapon"
              data-testid="adm-new-weapon-btn"
            >+ NEW WEAPON</button>
          </div>
        </div>

        <div class="adm-toolbar" role="search" aria-label="Weapon Filters">
          <div class="adm-search">
            <input
              type="search"
              class="adm-input"
              placeholder="Search ID, weapon, or Relic T3..."
              value="${escapeHtml(this._filters.search)}"
              data-filter="search"
              data-testid="adm-weapon-search"
            />
          </div>

          <div class="adm-filter-group">
            <label class="adm-filter-label">
              <span>CATEGORY</span>
              <select class="adm-select" data-filter="category" data-testid="adm-weapon-category">
                <option value="all">ALL</option>
                ${catOpts}
              </select>
            </label>

            <label class="adm-filter-label">
              <span>STATUS</span>
              <select class="adm-select" data-filter="status" data-testid="adm-weapon-status">
                <option value="all">ALL</option>
                <option value="enabled">ENABLED</option>
                <option value="disabled">DISABLED</option>
              </select>
            </label>

            <label class="adm-filter-label">
              <span>SORT</span>
              <select class="adm-select" data-filter="sortBy" data-testid="adm-weapon-sort">
                ${sortOpts}
              </select>
            </label>

            <button
              type="button"
              class="adm-btn adm-btn--ghost adm-btn--sm"
              data-action="toggle-sort-dir"
              data-testid="adm-weapon-sort-dir"
            >${this._filters.sortDir === 'desc' ? '↓ DESC' : '↑ ASC'}</button>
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
    const searchEl = this.container.querySelector('[data-filter="search"]');
    const catEl = this.container.querySelector('[data-filter="category"]');
    const statusEl = this.container.querySelector('[data-filter="status"]');
    const sortEl = this.container.querySelector('[data-filter="sortBy"]');
    const dirBtn = this.container.querySelector('[data-action="toggle-sort-dir"]');
    if (searchEl && searchEl.value !== this._filters.search) searchEl.value = this._filters.search;
    if (catEl) catEl.value = this._filters.category;
    if (statusEl) statusEl.value = this._filters.status;
    if (sortEl) sortEl.value = this._filters.sortBy;
    if (dirBtn) dirBtn.textContent = this._filters.sortDir === 'desc' ? '↓ DESC' : '↑ ASC';
  }

  _resetFilters() {
    this._filters = {
      category: 'all',
      status: 'all',
      search: '',
      sortBy: 'pickRatePct',
      sortDir: 'desc',
    };
    this._page = 1;
    this._syncToolbar();
    this.load();
  }

  async load() {
    if (!this._tableRegion) return;
    const reqId = ++this._requestSeq;
    if (shouldShowLoadingSpinner(this.dataService, 'weapons')) {
      this._tableRegion.innerHTML = renderLoadingBlock('QUERYING STORE #13 ARMORY CATALOG...');
    }

    try {
      const res = await this.dataService.adminListWeapons({
        category: this._filters.category,
        status: this._filters.status,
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
        const hasFilters =
          this._filters.category !== 'all' ||
          this._filters.status !== 'all' ||
          this._filters.search.trim() !== '';

        this._tableRegion.innerHTML = renderEmptyBlock({
          title: 'NO WEAPON BLUEPRINTS FOUND',
          subtitle: hasFilters
            ? 'No armory entries match the active category, status, or search filter.'
            : 'Armory registry returned zero weapon records.',
          actionLabel: hasFilters ? 'Reset Filters' : 'Reload Armory',
          actionAttr: hasFilters ? 'data-action="reset-filters"' : 'data-action="retry-load"',
        });
        return;
      }

      this._renderTable(res);
    } catch (err) {
      if (!this._mounted || reqId !== this._requestSeq || !this._tableRegion) return;
      this._tableRegion.innerHTML = renderErrorBlock({
        title: 'ARMORY QUERY FAILED',
        message: err?.message || 'Unable to read weapon catalog from Branch #13 POS bus.',
        retryLabel: 'Retry Query',
        retryAttr: 'data-action="retry-load"',
      });
    }
  }

  async _resolveDeepLinkEdit(editId, reqId) {
    let target = this._items.find((w) => w.id === editId);
    if (!target) {
      try {
        const allRes = await this.dataService.adminListWeapons({ page: 1, pageSize: 100 });
        if (!this._mounted || reqId !== this._requestSeq) return;
        target = (allRes.items || []).find((w) => w.id === editId);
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
      .map((w) => {
        const sprite = w.spriteUrl || '/assets/sprites/weapon_pricing_gun.png';
        return `
          <tr data-testid="adm-weapon-row-${escapeHtml(w.id)}">
            <td>
              <div class="adm-entity-cell">
                <img class="adm-thumb" src="${escapeHtml(sprite)}" alt="${escapeHtml(w.name)}" />
                <div>
                  <strong class="adm-entity-name">${escapeHtml(w.name)}</strong>
                  <span class="adm-entity-sub">T2: ${escapeHtml(w.tier2Name)} · T3: ${escapeHtml(w.tier3Name)}</span>
                </div>
              </div>
            </td>
            <td><span class="adm-pill adm-pill--muted adm-badge adm-badge--muted">${escapeHtml(w.category)}</span></td>
            <td class="adm-num">${formatNumber(w.baseDamage)}</td>
            <td class="adm-num">${formatNumber(w.cooldownMs)} ms</td>
            <td class="adm-num">${formatNumber(w.range)} px</td>
            <td class="adm-num"><strong>${formatNumber(w.avgDps)}</strong></td>
            <td class="adm-num">${Number(w.pickRatePct || 0).toFixed(1)}%</td>
            <td class="adm-num">${Number(w.winRatePct || 0).toFixed(1)}%</td>
            <td>
              <span class="adm-pill ${w.enabled ? 'adm-pill--ok adm-badge adm-badge--success' : 'adm-pill--danger adm-badge adm-badge--danger'}">
                ${w.enabled ? 'ENABLED' : 'DISABLED'}
              </span>
            </td>
            <td>
              <div class="adm-row-actions">
                <button
                  type="button"
                  class="adm-btn adm-btn--amber adm-btn--sm"
                  data-action="edit-weapon"
                  data-id="${escapeHtml(w.id)}"
                  data-testid="adm-weapon-tune-${escapeHtml(w.id)}"
                >TUNE</button>
                <button
                  type="button"
                  class="adm-btn adm-btn--ghost adm-btn--sm"
                  data-action="toggle-weapon"
                  data-id="${escapeHtml(w.id)}"
                  data-testid="adm-weapon-toggle-${escapeHtml(w.id)}"
                >${w.enabled ? 'DISABLE' : 'ENABLE'}</button>
                <button
                  type="button"
                  class="adm-btn adm-btn--danger adm-btn--sm"
                  data-action="delete-weapon"
                  data-id="${escapeHtml(w.id)}"
                  data-testid="adm-weapon-delete-${escapeHtml(w.id)}"
                >DELETE</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    this._tableRegion.innerHTML = `
      <div class="adm-table-wrap">
        <table class="adm-table" data-testid="adm-weapons-table">
          <thead>
            <tr>
              <th>WEAPON / EVOLUTIONS</th>
              <th>CAT</th>
              <th class="adm-num">BASE DMG</th>
              <th class="adm-num">COOLDOWN</th>
              <th class="adm-num">RANGE</th>
              <th class="adm-num">AVG DPS</th>
              <th class="adm-num">PICK %</th>
              <th class="adm-num">WIN %</th>
              <th>STATUS</th>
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
      weaponId: null,
      draft: createEmptyDraft(),
      error: '',
      saving: false,
    };
    this._renderDrawer();
  }

  _openEditDrawer(weapon) {
    this._drawer = {
      open: true,
      mode: 'edit',
      weaponId: weapon.id,
      draft: {
        name: weapon.name || '',
        tier2Name: weapon.tier2Name || '',
        tier3Name: weapon.tier3Name || '',
        category: weapon.category || 'MELEE',
        baseDamage: weapon.baseDamage ?? 18,
        cooldownMs: weapon.cooldownMs ?? 950,
        range: weapon.range ?? 160,
        summary: weapon.summary || '',
        enabled: weapon.enabled !== false,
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
      tier2Name: form.elements.tier2Name.value,
      tier3Name: form.elements.tier3Name.value,
      category: form.elements.category.value,
      baseDamage: Number(form.elements.baseDamage.value),
      cooldownMs: Number(form.elements.cooldownMs.value),
      range: Number(form.elements.range.value),
      summary: form.elements.summary.value,
      enabled: form.elements.enabled.checked,
    };
  }

  _updateDpsPreviewDom() {
    const { singleTarget, projectedAvgDps } = computeDpsPreview(
      this._drawer.draft.baseDamage,
      this._drawer.draft.cooldownMs
    );
    const singleEl = this._drawerHost?.querySelector('[data-dps-single]');
    const avgEl = this._drawerHost?.querySelector('[data-dps-avg]');
    if (singleEl) singleEl.textContent = `${singleTarget} /s`;
    if (avgEl) avgEl.textContent = `${formatNumber(projectedAvgDps)} DPS`;
  }

  async _handleSaveDrawer() {
    this._syncDraftFromForm();
    const d = this._drawer.draft;
    const name = String(d.name || '').trim();
    if (!name) {
      this._drawer.error = 'Weapon Tier 1 name is required.';
      this._renderDrawer();
      return;
    }
    if (!Number.isFinite(d.baseDamage) || d.baseDamage < 1) {
      this._drawer.error = 'Base Damage must be at least 1.';
      this._renderDrawer();
      return;
    }
    if (!Number.isFinite(d.cooldownMs) || d.cooldownMs < 120) {
      this._drawer.error = 'Cooldown must be at least 120 ms.';
      this._renderDrawer();
      return;
    }
    if (!Number.isFinite(d.range) || d.range < 30) {
      this._drawer.error = 'Range must be at least 30 px.';
      this._renderDrawer();
      return;
    }

    const payload = {
      name,
      tier2Name: String(d.tier2Name || '').trim() || `${name} Mk.II`,
      tier3Name: String(d.tier3Name || '').trim() || `${name} Relic`,
      category: d.category,
      baseDamage: Math.round(d.baseDamage),
      cooldownMs: Math.round(d.cooldownMs),
      range: Math.round(d.range),
      summary: String(d.summary || '').trim(),
      enabled: Boolean(d.enabled),
    };

    this._drawer.saving = true;
    this._drawer.error = '';
    this._renderDrawer();

    const isCreate = this._drawer.mode === 'create';
    const res = isCreate
      ? await this.dataService.adminCreateWeapon(payload)
      : await this.dataService.adminUpdateWeapon(this._drawer.weaponId, payload);

    if (!this._mounted) return;
    this._drawer.saving = false;

    if (!res?.ok) {
      this._drawer.error = res?.reason === 'duplicate_id'
        ? 'A weapon with this identifier already exists.'
        : 'Unable to save weapon record.';
      this._renderDrawer();
      return;
    }

    this._drawer.open = false;
    this._renderDrawer();
    this.notify({
      tag: isCreate ? 'WEAPON REGISTERED' : 'BALANCE TUNED',
      message: `${res.weapon.name} saved (DMG ${res.weapon.baseDamage}, CD ${res.weapon.cooldownMs}ms). Audit diff logged.`,
      tone: 'success',
    });
    if (isCreate) {
      await this._focusCreatedRecord(res.weapon);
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
    if (
      (this._filters.status === 'enabled' && !created.enabled) ||
      (this._filters.status === 'disabled' && created.enabled)
    ) {
      this._filters.status = 'all';
      filtersChanged = true;
    }
    if (filtersChanged) this._syncToolbar();

    try {
      const allRes = await this.dataService.adminListWeapons({
        category: this._filters.category,
        status: this._filters.status,
        search: this._filters.search,
        sortBy: this._filters.sortBy,
        sortDir: this._filters.sortDir,
        page: 1,
        pageSize: 200,
      });
      if (!this._mounted) return;
      const idx = (allRes.items || []).findIndex((w) => w.id === created.id);
      if (idx >= 0) {
        this._page = Math.floor(idx / this._pageSize) + 1;
      }
    } catch {
      // Keep current page if lookup fails
    }
  }

  async _handleToggleStatus(weapon) {
    const nextEnabled = !weapon.enabled;
    const res = await this.dataService.adminUpdateWeapon(weapon.id, { enabled: nextEnabled });
    if (!this._mounted) return;

    if (res?.ok) {
      this.notify({
        tag: nextEnabled ? 'ARMORY ENABLED' : 'ARMORY DISABLED',
        message: `${weapon.name} is now ${nextEnabled ? 'enabled' : 'disabled'} in Branch #13 drops.`,
        tone: nextEnabled ? 'success' : 'warning',
      });
      this.load();
    }
  }

  async _handleDelete(weapon) {
    const confirmed = await this.openConfirm({
      title: 'DECOMMISSION WEAPON',
      message: `Permanently remove ${weapon.name} (${weapon.id}) from the Branch #13 Armory? This action logs a CRITICAL audit entry.`,
      confirmLabel: 'Delete Weapon',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!confirmed || !this._mounted) return;

    const res = await this.dataService.adminDeleteWeapon(weapon.id);
    if (!this._mounted) return;

    if (res?.ok) {
      if (this._drawer.open && this._drawer.weaponId === weapon.id) {
        this._drawer.open = false;
        this._renderDrawer();
      }
      this.notify({
        tag: 'WEAPON DELETED',
        message: `Decommissioned ${weapon.name} from Store #13 Armory.`,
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
    const dps = computeDpsPreview(d.baseDamage, d.cooldownMs);
    const catOpts = WEAPON_CATEGORIES.map(
      (cat) => `<option value="${cat}" ${d.category === cat ? 'selected' : ''}>${cat}</option>`
    ).join('');

    this._drawerHost.innerHTML = `
      <div class="adm-drawer-backdrop" data-action="close-drawer" aria-hidden="true"></div>
      <aside
        class="adm-drawer adm-drawer--slide is-open"
        role="dialog"
        aria-modal="true"
        aria-label="${isEdit ? 'Tune Weapon Blueprint' : 'New Weapon Blueprint'}"
        data-testid="adm-weapon-drawer"
      >
        <header class="adm-drawer-head">
          <div>
            <span class="adm-drawer-kicker">${isEdit ? `EDIT // ${escapeHtml(this._drawer.weaponId)}` : 'CREATE // ARMORY ENTRY'}</span>
            <h3 class="adm-drawer-title">${isEdit ? 'TUNE WEAPON BLUEPRINT' : 'REGISTER NEW WEAPON'}</h3>
          </div>
          <button
            type="button"
            class="adm-drawer-close"
            data-action="close-drawer"
            data-drawer-close
            aria-label="Close Weapon Editor"
          >×</button>
        </header>

        <form class="adm-form" data-adm-drawer-form novalidate>
          <div class="adm-drawer-body">
            ${this._drawer.error ? `<div class="adm-form-error" role="alert">${escapeHtml(this._drawer.error)}</div>` : ''}

            <div class="adm-dps-preview" data-testid="adm-weapon-dps-preview">
              <div>
                <span class="adm-dps-kicker">SINGLE-TARGET OUTPUT</span>
                <strong class="adm-dps-val" data-dps-single>${dps.singleTarget} /s</strong>
              </div>
              <div>
                <span class="adm-dps-kicker">PROJECTED ARMORY AVG DPS</span>
                <strong class="adm-dps-val adm-dps-val--amber" data-dps-avg>${formatNumber(dps.projectedAvgDps)} DPS</strong>
              </div>
            </div>

            <div class="adm-form-grid">
              <label class="adm-field adm-field--full">
                <span class="adm-label">TIER 1 NAME *</span>
                <input type="text" class="adm-input" name="name" value="${escapeHtml(d.name)}" required />
              </label>

              <label class="adm-field">
                <span class="adm-label">TIER 2 NAME</span>
                <input type="text" class="adm-input" name="tier2Name" value="${escapeHtml(d.tier2Name)}" />
              </label>

              <label class="adm-field">
                <span class="adm-label">TIER 3 RELIC NAME</span>
                <input type="text" class="adm-input" name="tier3Name" value="${escapeHtml(d.tier3Name)}" />
              </label>

              <label class="adm-field">
                <span class="adm-label">CATEGORY</span>
                <select class="adm-select" name="category">${catOpts}</select>
              </label>

              <label class="adm-field">
                <span class="adm-label">BASE DAMAGE</span>
                <input type="number" class="adm-input" name="baseDamage" min="1" step="1" value="${escapeHtml(d.baseDamage)}" required />
              </label>

              <label class="adm-field">
                <span class="adm-label">COOLDOWN (MS)</span>
                <input type="number" class="adm-input" name="cooldownMs" min="120" step="10" value="${escapeHtml(d.cooldownMs)}" required />
              </label>

              <label class="adm-field">
                <span class="adm-label">RANGE (PX)</span>
                <input type="number" class="adm-input" name="range" min="30" step="5" value="${escapeHtml(d.range)}" required />
              </label>

              <label class="adm-field adm-field--full">
                <span class="adm-label">ARMORY SUMMARY</span>
                <textarea class="adm-textarea" name="summary" rows="3">${escapeHtml(d.summary)}</textarea>
              </label>

              <label class="adm-check-row adm-field--full">
                <input type="checkbox" name="enabled" ${d.enabled ? 'checked' : ''} />
                <span>ENABLED IN BRANCH #13 ROULETTE &amp; STARTER LOCKER</span>
              </label>
            </div>
          </div>

          <footer class="adm-drawer-footer">
            <button type="button" class="adm-btn adm-btn--ghost" data-action="close-drawer">CANCEL</button>
            <button
              type="submit"
              class="adm-btn adm-btn--primary"
              data-testid="adm-weapon-save-btn"
              ${this._drawer.saving ? 'disabled' : ''}
            >${this._drawer.saving ? 'SAVING...' : isEdit ? 'SAVE CHANGES' : 'CREATE WEAPON'}</button>
          </footer>
        </form>
      </aside>
    `;
  }
}
