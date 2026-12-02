import {
  escapeHtml,
  formatNumber,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  renderPagination,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

const ITEM_TYPES = [
  { value: 'weapon', label: 'WEAPON' },
  { value: 'relic', label: 'RELIC' },
  { value: 'module', label: 'MODULE' },
  { value: 'consumable', label: 'CONSUMABLE' },
];

const ITEM_RARITIES = [
  { value: 'common', label: 'COMMON' },
  { value: 'rare', label: 'RARE' },
  { value: 'relic', label: 'RELIC' },
];

const SORT_OPTIONS = [
  { value: 'dropWeight', label: 'Drop Weight' },
  { value: 'valueStamps', label: 'Stamp Value' },
  { value: 'area', label: 'Footprint Area' },
];

const RARITY_BADGE_MAP = {
  common: 'adm-pill adm-pill--muted adm-badge adm-badge--muted',
  rare: 'adm-pill adm-pill--info adm-badge adm-badge--foil',
  relic: 'adm-pill adm-pill--warn adm-badge adm-badge--relic',
};

function clampDim(val, min, max, fallback) {
  const num = Math.floor(Number(val));
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function renderFootprintMini(w, h, rarity = 'common') {
  const safeW = clampDim(w, 1, 4, 1);
  const safeH = clampDim(h, 1, 3, 1);
  const cells = Array.from({ length: safeW * safeH }, () => '<span class="adm-footprint-cell"></span>').join('');
  return `
    <div class="adm-footprint-mini" title="${safeW} cols × ${safeH} rows (${safeW * safeH} attache cells)">
      <div
        class="adm-footprint-grid is-${escapeHtml(rarity)}"
        style="grid-template-columns: repeat(${safeW}, 10px);"
        aria-hidden="true"
      >${cells}</div>
      <span class="adm-footprint-meta">${safeW}×${safeH}</span>
    </div>
  `;
}

function renderFootprintBoardCells(w, h, rarity = 'common') {
  const safeW = clampDim(w, 1, 4, 1);
  const safeH = clampDim(h, 1, 3, 1);
  const cells = [];
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      const filled = c < safeW && r < safeH;
      cells.push(
        `<span class="adm-footprint-board-cell ${filled ? `is-filled is-${escapeHtml(rarity)}` : ''}"></span>`
      );
    }
  }
  return cells.join('');
}

function createEmptyItemDraft() {
  return {
    name: '',
    type: 'consumable',
    rarity: 'common',
    w: 1,
    h: 1,
    valueStamps: 10,
    dropWeight: 18,
    statsLabel: 'SUPPLY ITEM',
    description: '',
    enabled: true,
  };
}

/**
 * Admin Module 4: Item Management CRUD workbench for Attache Case locker loot & drops.
 */
export class ItemManagementScreen {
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
      type: 'all',
      rarity: 'all',
      search: '',
      sortBy: 'dropWeight',
      sortDir: 'desc',
    };
    this._page = 1;
    this._pageSize = 8;
    this._items = [];
    this._pendingEditId = null;

    this._drawer = {
      open: false,
      mode: 'create',
      itemId: null,
      draft: createEmptyItemDraft(),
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
        if (action === 'new-item') {
          this._openCreateDrawer();
          return;
        }
        if (action === 'toggle-sort-dir') {
          this._filters.sortDir = this._filters.sortDir === 'desc' ? 'asc' : 'desc';
          this._syncToolbar();
          this.load();
          return;
        }
        if (action === 'edit-item') {
          const item = this._items.find((it) => it.id === actionEl.dataset.id);
          if (item) this._openEditDrawer(item);
          return;
        }
        if (action === 'toggle-item') {
          const item = this._items.find((it) => it.id === actionEl.dataset.id);
          if (item) this._handleToggleEnabled(item);
          return;
        }
        if (action === 'delete-item') {
          const item = this._items.find((it) => it.id === actionEl.dataset.id);
          if (item) this._handleDelete(item);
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
        this._updateFootprintPreviewDom();
      }
    };

    this._onChange = (event) => {
      const target = event.target;
      if (target.matches('[data-filter="type"]')) {
        this._filters.type = target.value;
        this._page = 1;
        this.load();
        return;
      }
      if (target.matches('[data-filter="rarity"]')) {
        this._filters.rarity = target.value;
        this._page = 1;
        this.load();
        return;
      }
      if (target.matches('[data-filter="sortBy"]')) {
        this._filters.sortBy = target.value;
        this._page = 1;
        this.load();
        return;
      }

      if (target.closest('[data-adm-drawer-form]')) {
        this._syncDraftFromForm();
        this._updateFootprintPreviewDom();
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
    const typeOpts = ITEM_TYPES.map(
      (t) => `<option value="${t.value}">${t.label}</option>`
    ).join('');
    const rarityOpts = ITEM_RARITIES.map(
      (r) => `<option value="${r.value}">${r.label}</option>`
    ).join('');
    const sortOpts = SORT_OPTIONS.map(
      (s) => `<option value="${s.value}">${escapeHtml(s.label)}</option>`
    ).join('');

    this.container.innerHTML = `
      <section class="adm-module adm-screen adm-items" data-screen="adm-items" data-testid="admin-items-screen">
        <header class="adm-module-head adm-screen-head">
          <div>
            <span class="adm-module-kicker adm-screen-kicker">MODULE 04 // ATTACHE LOCKER &amp; DROP POOL</span>
            <h2 class="adm-module-title adm-screen-title">ITEM MANAGEMENT</h2>
          </div>
          <div class="adm-head-meta adm-head-actions">
            <button
              type="button"
              class="adm-btn adm-btn--primary"
              data-action="new-item"
              data-testid="adm-new-item-btn"
            >+ NEW ITEM</button>
          </div>
        </div>

        <div class="adm-toolbar" role="search" aria-label="Item Filters">
          <div class="adm-search">
            <input
              type="search"
              class="adm-input"
              placeholder="Search item name, type, rarity, or stats..."
              value="${escapeHtml(this._filters.search)}"
              data-filter="search"
              data-testid="adm-item-search"
            />
          </div>

          <div class="adm-filter-group">
            <label class="adm-filter-label">
              <span>TYPE</span>
              <select class="adm-select" data-filter="type" data-testid="adm-item-type">
                <option value="all">ALL</option>
                ${typeOpts}
              </select>
            </label>

            <label class="adm-filter-label">
              <span>RARITY</span>
              <select class="adm-select" data-filter="rarity" data-testid="adm-item-rarity">
                <option value="all">ALL</option>
                ${rarityOpts}
              </select>
            </label>

            <label class="adm-filter-label">
              <span>SORT</span>
              <select class="adm-select" data-filter="sortBy" data-testid="adm-item-sort">
                ${sortOpts}
              </select>
            </label>

            <button
              type="button"
              class="adm-btn adm-btn--ghost adm-btn--sm"
              data-action="toggle-sort-dir"
              data-testid="adm-item-sort-dir"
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
    const typeEl = this.container.querySelector('[data-filter="type"]');
    const rarityEl = this.container.querySelector('[data-filter="rarity"]');
    const sortEl = this.container.querySelector('[data-filter="sortBy"]');
    const dirBtn = this.container.querySelector('[data-action="toggle-sort-dir"]');
    if (searchEl && searchEl.value !== this._filters.search) searchEl.value = this._filters.search;
    if (typeEl) typeEl.value = this._filters.type;
    if (rarityEl) rarityEl.value = this._filters.rarity;
    if (sortEl) sortEl.value = this._filters.sortBy;
    if (dirBtn) dirBtn.textContent = this._filters.sortDir === 'desc' ? '↓ DESC' : '↑ ASC';
  }

  _resetFilters() {
    this._filters = {
      type: 'all',
      rarity: 'all',
      search: '',
      sortBy: 'dropWeight',
      sortDir: 'desc',
    };
    this._page = 1;
    this._syncToolbar();
    this.load();
  }

  async load() {
    if (!this._tableRegion) return;
    const reqId = ++this._requestSeq;
    if (shouldShowLoadingSpinner(this.dataService, 'items')) {
      this._tableRegion.innerHTML = renderLoadingBlock('INDEXING ATTACHE LOCKER CATALOG...');
    }

    const sortParam =
      this._filters.sortBy === 'area'
        ? (it) => (it.w || 1) * (it.h || 1)
        : this._filters.sortBy;

    try {
      const res = await this.dataService.adminListItems({
        type: this._filters.type,
        rarity: this._filters.rarity,
        search: this._filters.search,
        sortBy: sortParam,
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
          this._filters.type !== 'all' ||
          this._filters.rarity !== 'all' ||
          this._filters.search.trim() !== '';
        this._tableRegion.innerHTML = renderEmptyBlock({
          title: 'NO STORE ITEMS FOUND',
          subtitle: hasFilters
            ? 'No locker items match the selected type, rarity, or search query.'
            : 'Attache locker supply catalog returned zero items.',
          actionLabel: hasFilters ? 'Reset Filters' : 'Reload Items',
          actionAttr: hasFilters ? 'data-action="reset-filters"' : 'data-action="retry-load"',
        });
        return;
      }

      this._renderTable(res);
    } catch (err) {
      if (!this._mounted || reqId !== this._requestSeq || !this._tableRegion) return;
      this._tableRegion.innerHTML = renderErrorBlock({
        title: 'ITEM CATALOG ERROR',
        message: err?.message || 'Unable to query Store #13 item supply table.',
        retryLabel: 'Retry Query',
        retryAttr: 'data-action="retry-load"',
      });
    }
  }

  async _resolveDeepLinkEdit(editId, reqId) {
    let target = this._items.find((it) => it.id === editId);
    if (!target) {
      try {
        const allRes = await this.dataService.adminListItems({ page: 1, pageSize: 100 });
        if (!this._mounted || reqId !== this._requestSeq) return;
        target = (allRes.items || []).find((it) => it.id === editId);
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
      .map((item) => {
        const sprite = item.spriteUrl || '/assets/sprites/hud_stamps_suki.png';
        const rarityKey = String(item.rarity || 'common').toLowerCase();
        const rarityBadge = RARITY_BADGE_MAP[rarityKey] || 'adm-badge adm-badge--muted';
        return `
          <tr data-testid="adm-item-row-${escapeHtml(item.id)}">
            <td>
              <div class="adm-entity-cell">
                <img class="adm-thumb" src="${escapeHtml(sprite)}" alt="${escapeHtml(item.name)}" />
                <div>
                  <strong class="adm-entity-name">${escapeHtml(item.name)}</strong>
                  <span class="adm-entity-sub">${escapeHtml(item.statsLabel || item.id)}</span>
                </div>
              </div>
            </td>
            <td><span class="adm-pill adm-pill--muted adm-badge adm-badge--muted">${escapeHtml(String(item.type || 'consumable').toUpperCase())}</span></td>
            <td>${renderFootprintMini(item.w, item.h, rarityKey)}</td>
            <td><span class="${rarityBadge}">${escapeHtml(rarityKey.toUpperCase())}</span></td>
            <td class="adm-num"><strong>${formatNumber(item.valueStamps)} ★</strong></td>
            <td class="adm-num">${formatNumber(item.dropWeight)}</td>
            <td>
              <button
                type="button"
                class="adm-switch-pill ${item.enabled ? 'is-on' : 'is-off'}"
                data-action="toggle-item"
                data-id="${escapeHtml(item.id)}"
                data-testid="adm-item-toggle-${escapeHtml(item.id)}"
                aria-pressed="${item.enabled ? 'true' : 'false'}"
              >${item.enabled ? 'ENABLED' : 'DISABLED'}</button>
            </td>
            <td>
              <div class="adm-row-actions">
                <button
                  type="button"
                  class="adm-btn adm-btn--amber adm-btn--sm"
                  data-action="edit-item"
                  data-id="${escapeHtml(item.id)}"
                  data-testid="adm-item-edit-${escapeHtml(item.id)}"
                >EDIT</button>
                <button
                  type="button"
                  class="adm-btn adm-btn--danger adm-btn--sm"
                  data-action="delete-item"
                  data-id="${escapeHtml(item.id)}"
                  data-testid="adm-item-delete-${escapeHtml(item.id)}"
                >DELETE</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    this._tableRegion.innerHTML = `
      <div class="adm-table-wrap">
        <table class="adm-table" data-testid="adm-items-table">
          <thead>
            <tr>
              <th>ITEM</th>
              <th>TYPE</th>
              <th>GRID W×H</th>
              <th>RARITY</th>
              <th class="adm-num">STAMP VAL</th>
              <th class="adm-num">DROP WEIGHT</th>
              <th>ENABLED</th>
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
      itemId: null,
      draft: createEmptyItemDraft(),
      error: '',
      saving: false,
    };
    this._renderDrawer();
  }

  _openEditDrawer(item) {
    this._drawer = {
      open: true,
      mode: 'edit',
      itemId: item.id,
      draft: {
        name: item.name || '',
        type: item.type || 'consumable',
        rarity: item.rarity || 'common',
        w: clampDim(item.w, 1, 4, 1),
        h: clampDim(item.h, 1, 3, 1),
        valueStamps: item.valueStamps ?? 10,
        dropWeight: item.dropWeight ?? 18,
        statsLabel: item.statsLabel || '',
        description: item.description || '',
        enabled: item.enabled !== false,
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
      type: form.elements.type.value,
      rarity: form.elements.rarity.value,
      w: clampDim(form.elements.w.value, 1, 4, 1),
      h: clampDim(form.elements.h.value, 1, 3, 1),
      valueStamps: Number(form.elements.valueStamps.value),
      dropWeight: Number(form.elements.dropWeight.value),
      statsLabel: form.elements.statsLabel.value,
      description: form.elements.description.value,
      enabled: form.elements.enabled.checked,
    };
  }

  _updateFootprintPreviewDom() {
    const d = this._drawer.draft;
    const safeW = clampDim(d.w, 1, 4, 1);
    const safeH = clampDim(d.h, 1, 3, 1);
    const boardEl = this._drawerHost?.querySelector('[data-footprint-board]');
    const captionEl = this._drawerHost?.querySelector('[data-footprint-caption]');
    if (boardEl) {
      boardEl.innerHTML = renderFootprintBoardCells(safeW, safeH, d.rarity);
    }
    if (captionEl) {
      captionEl.textContent = `${safeW} × ${safeH} (${safeW * safeH} CELLS) · ${String(d.rarity || 'common').toUpperCase()}`;
    }
  }

  async _handleSaveDrawer() {
    this._syncDraftFromForm();
    const d = this._drawer.draft;
    const name = String(d.name || '').trim();
    if (!name) {
      this._drawer.error = 'Item name is required.';
      this._renderDrawer();
      return;
    }
    if (!Number.isFinite(d.valueStamps) || d.valueStamps < 1) {
      this._drawer.error = 'Stamp Value must be at least 1.';
      this._renderDrawer();
      return;
    }
    if (!Number.isFinite(d.dropWeight) || d.dropWeight < 0) {
      this._drawer.error = 'Drop Weight must be 0 or greater.';
      this._renderDrawer();
      return;
    }

    const payload = {
      name,
      type: d.type,
      rarity: d.rarity,
      w: clampDim(d.w, 1, 4, 1),
      h: clampDim(d.h, 1, 3, 1),
      valueStamps: Math.round(d.valueStamps),
      dropWeight: Math.round(d.dropWeight),
      statsLabel: String(d.statsLabel || '').trim() || 'SUPPLY ITEM',
      description: String(d.description || '').trim(),
      enabled: Boolean(d.enabled),
    };

    this._drawer.saving = true;
    this._drawer.error = '';
    this._renderDrawer();

    const isCreate = this._drawer.mode === 'create';
    const res = isCreate
      ? await this.dataService.adminCreateItem(payload)
      : await this.dataService.adminUpdateItem(this._drawer.itemId, payload);

    if (!this._mounted) return;
    this._drawer.saving = false;

    if (!res?.ok) {
      this._drawer.error = res?.reason === 'duplicate_id'
        ? 'An item with this identifier already exists.'
        : 'Unable to save item record.';
      this._renderDrawer();
      return;
    }

    this._drawer.open = false;
    this._renderDrawer();
    this.notify({
      tag: isCreate ? 'ITEM CREATED' : 'ITEM UPDATED',
      message: `${res.item.name} (${res.item.w}×${res.item.h}) saved — ${res.item.valueStamps} ★, weight ${res.item.dropWeight}.`,
      tone: 'success',
    });
    if (isCreate) {
      await this._focusCreatedRecord(res.item);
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
    if (this._filters.type !== 'all' && this._filters.type !== created.type) {
      this._filters.type = 'all';
      filtersChanged = true;
    }
    if (this._filters.rarity !== 'all' && this._filters.rarity !== created.rarity) {
      this._filters.rarity = 'all';
      filtersChanged = true;
    }
    if (filtersChanged) this._syncToolbar();

    const sortParam =
      this._filters.sortBy === 'area'
        ? (it) => (it.w || 1) * (it.h || 1)
        : this._filters.sortBy;

    try {
      const allRes = await this.dataService.adminListItems({
        type: this._filters.type,
        rarity: this._filters.rarity,
        search: this._filters.search,
        sortBy: sortParam,
        sortDir: this._filters.sortDir,
        page: 1,
        pageSize: 200,
      });
      if (!this._mounted) return;
      const idx = (allRes.items || []).findIndex((it) => it.id === created.id);
      if (idx >= 0) {
        this._page = Math.floor(idx / this._pageSize) + 1;
      }
    } catch {
      // Keep current page if lookup fails
    }
  }

  async _handleToggleEnabled(item) {
    const nextEnabled = !item.enabled;
    const res = await this.dataService.adminUpdateItem(item.id, { enabled: nextEnabled });
    if (!this._mounted) return;

    if (res?.ok) {
      this.notify({
        tag: nextEnabled ? 'ITEM ENABLED' : 'ITEM DISABLED',
        message: `${item.name} is now ${nextEnabled ? 'enabled' : 'disabled'} in Branch #13 loot pool.`,
        tone: nextEnabled ? 'success' : 'warning',
      });
      this.load();
    }
  }

  async _handleDelete(item) {
    const confirmed = await this.openConfirm({
      title: 'REMOVE CATALOG ITEM',
      message: `Delete ${item.name} (${item.w}×${item.h}) from Store #13 catalog and any active attache locker slots?`,
      confirmLabel: 'Delete Item',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!confirmed || !this._mounted) return;

    const res = await this.dataService.adminDeleteItem(item.id);
    if (!this._mounted) return;

    if (res?.ok) {
      if (this._drawer.open && this._drawer.itemId === item.id) {
        this._drawer.open = false;
        this._renderDrawer();
      }
      this.notify({
        tag: 'ITEM REMOVED',
        message: `Removed ${item.name} from Store #13 supply catalog.`,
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
    const safeW = clampDim(d.w, 1, 4, 1);
    const safeH = clampDim(d.h, 1, 3, 1);

    const typeOpts = ITEM_TYPES.map(
      (t) => `<option value="${t.value}" ${d.type === t.value ? 'selected' : ''}>${t.label}</option>`
    ).join('');
    const rarityOpts = ITEM_RARITIES.map(
      (r) => `<option value="${r.value}" ${d.rarity === r.value ? 'selected' : ''}>${r.label}</option>`
    ).join('');
    const widthOpts = [1, 2, 3, 4]
      .map((n) => `<option value="${n}" ${safeW === n ? 'selected' : ''}>${n} COLS</option>`)
      .join('');
    const heightOpts = [1, 2, 3]
      .map((n) => `<option value="${n}" ${safeH === n ? 'selected' : ''}>${n} ROWS</option>`)
      .join('');

    this._drawerHost.innerHTML = `
      <div class="adm-drawer-backdrop" data-action="close-drawer" aria-hidden="true"></div>
      <aside
        class="adm-drawer adm-drawer--slide is-open"
        role="dialog"
        aria-modal="true"
        aria-label="${isEdit ? 'Edit Store Item' : 'Create Store Item'}"
        data-testid="adm-item-drawer"
      >
        <header class="adm-drawer-head">
          <div>
            <span class="adm-drawer-kicker">${isEdit ? `EDIT // ${escapeHtml(this._drawer.itemId)}` : 'CREATE // LOCKER SUPPLY'}</span>
            <h3 class="adm-drawer-title">${isEdit ? 'EDIT LOCKER ITEM' : 'CREATE NEW ITEM'}</h3>
          </div>
          <button
            type="button"
            class="adm-drawer-close"
            data-action="close-drawer"
            data-drawer-close
            aria-label="Close Item Editor"
          >×</button>
        </header>

        <form class="adm-form" data-adm-drawer-form novalidate>
          <div class="adm-drawer-body">
            ${this._drawer.error ? `<div class="adm-form-error" role="alert">${escapeHtml(this._drawer.error)}</div>` : ''}

            <div class="adm-footprint-preview-box" data-testid="adm-item-footprint-preview">
              <div class="adm-footprint-preview-copy">
                <span class="adm-drawer-kicker">ATTACHE GRID FOOTPRINT (4×3 SLOT SAMPLE)</span>
                <strong class="adm-footprint-caption" data-footprint-caption>
                  ${safeW} × ${safeH} (${safeW * safeH} CELLS) · ${escapeHtml(String(d.rarity || 'common').toUpperCase())}
                </strong>
              </div>
              <div class="adm-footprint-board" data-footprint-board aria-hidden="true">
                ${renderFootprintBoardCells(safeW, safeH, d.rarity)}
              </div>
            </div>

            <div class="adm-form-grid">
              <label class="adm-field adm-field--full">
                <span class="adm-label">ITEM NAME *</span>
                <input type="text" class="adm-input" name="name" value="${escapeHtml(d.name)}" required />
              </label>

              <label class="adm-field">
                <span class="adm-label">TYPE</span>
                <select class="adm-select" name="type">${typeOpts}</select>
              </label>

              <label class="adm-field">
                <span class="adm-label">RARITY</span>
                <select class="adm-select" name="rarity">${rarityOpts}</select>
              </label>

              <label class="adm-field">
                <span class="adm-label">WIDTH (1..4)</span>
                <select class="adm-select" name="w">${widthOpts}</select>
              </label>

              <label class="adm-field">
                <span class="adm-label">HEIGHT (1..3)</span>
                <select class="adm-select" name="h">${heightOpts}</select>
              </label>

              <label class="adm-field">
                <span class="adm-label">STAMP VALUE (★)</span>
                <input type="number" class="adm-input" name="valueStamps" min="1" step="1" value="${escapeHtml(d.valueStamps)}" required />
              </label>

              <label class="adm-field">
                <span class="adm-label">DROP WEIGHT</span>
                <input type="number" class="adm-input" name="dropWeight" min="0" step="1" value="${escapeHtml(d.dropWeight)}" required />
              </label>

              <label class="adm-field adm-field--full">
                <span class="adm-label">STATS LABEL</span>
                <input type="text" class="adm-input" name="statsLabel" value="${escapeHtml(d.statsLabel)}" />
              </label>

              <label class="adm-field adm-field--full">
                <span class="adm-label">DESCRIPTION</span>
                <textarea class="adm-textarea" name="description" rows="3">${escapeHtml(d.description)}</textarea>
              </label>

              <label class="adm-check-row adm-field--full">
                <input type="checkbox" name="enabled" ${d.enabled ? 'checked' : ''} />
                <span>ENABLED IN ATTACHE LOCKER &amp; DROP POOL</span>
              </label>
            </div>
          </div>

          <footer class="adm-drawer-footer">
            <button type="button" class="adm-btn adm-btn--ghost" data-action="close-drawer">CANCEL</button>
            <button
              type="submit"
              class="adm-btn adm-btn--primary"
              data-testid="adm-item-save-btn"
              ${this._drawer.saving ? 'disabled' : ''}
            >${this._drawer.saving ? 'SAVING...' : isEdit ? 'SAVE ITEM' : 'CREATE ITEM'}</button>
          </footer>
        </form>
      </aside>
    `;
  }
}
