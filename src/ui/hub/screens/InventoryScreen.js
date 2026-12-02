import { WEAPONS, WEAPON_SPRITES } from '../../../config/catalog.js';
import {
  escapeHtml,
  openConfirmModal,
  pushToast,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

export class InventoryScreen {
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
    this._inventory = null;
    this._selectedId = null;
    this._filterType = 'all';
    this._dragPlacementId = null;
    this._grabOffsetCol = 0;
    this._grabOffsetRow = 0;
    this._hoverCells = [];
    this._hoverValid = true;
    this._collisionTimer = null;
    this._cleanups = [];
  }

  _toast(payload) {
    if (typeof this.notify === 'function') {
      this.notify(payload);
    } else if (this.container) {
      pushToast(this.container, payload);
    }
  }

  async _confirm(options) {
    if (typeof this.openConfirm === 'function') {
      return this.openConfirm(options);
    }
    const host =
      this.container?.closest?.('.hub-modal, #overlay-root') ||
      (typeof document !== 'undefined' ? document.body : null);
    return openConfirmModal({ host, ...options });
  }

  async mount(container, params = {}) {
    this.unmount();
    this.container = container;
    this.params = params || {};
    this._mounted = true;
    this._filterType = this.params.filter || 'all';

    const onClick = (ev) => this._handleClick(ev);
    const onDblClick = (ev) => this._handleDblClick(ev);
    const onDragStart = (ev) => this._handleDragStart(ev);
    const onDragOver = (ev) => this._handleDragOver(ev);
    const onDragLeave = (ev) => this._handleDragLeave(ev);
    const onDrop = (ev) => this._handleDrop(ev);
    const onDragEnd = () => this._clearDragState();
    const onKeyDown = (ev) => this._handleKeyDown(ev);

    container.addEventListener('click', onClick);
    container.addEventListener('dblclick', onDblClick);
    container.addEventListener('dragstart', onDragStart);
    container.addEventListener('dragover', onDragOver);
    container.addEventListener('dragleave', onDragLeave);
    container.addEventListener('drop', onDrop);
    container.addEventListener('dragend', onDragEnd);
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', onKeyDown);
    }

    this._cleanups.push(
      () => container.removeEventListener('click', onClick),
      () => container.removeEventListener('dblclick', onDblClick),
      () => container.removeEventListener('dragstart', onDragStart),
      () => container.removeEventListener('dragover', onDragOver),
      () => container.removeEventListener('dragleave', onDragLeave),
      () => container.removeEventListener('drop', onDrop),
      () => container.removeEventListener('dragend', onDragEnd),
      () => {
        if (typeof window !== 'undefined') {
          window.removeEventListener('keydown', onKeyDown);
        }
      }
    );

    await this._load();
  }

  unmount() {
    this._mounted = false;
    this._reqId += 1;
    if (this._collisionTimer) {
      clearTimeout(this._collisionTimer);
      this._collisionTimer = null;
    }
    this._clearDragState();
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

  async _load() {
    if (!this._mounted || !this.container) return;
    const reqId = ++this._reqId;
    if (shouldShowLoadingSpinner(this.dataService, 'inventory')) {
      this.container.innerHTML = `<div class="hub-screen hub-inv-screen">${renderLoadingBlock('UNLOCKING ATTACHE LOCKER #13...')}</div>`;
    }

    try {
      const inv = await this.dataService.getInventory();
      if (!this._mounted || reqId !== this._reqId) return;

      if (!inv || !Array.isArray(inv.placements) || inv.placements.length === 0) {
        this._inventory = inv || null;
        this._selectedId = null;
        this.container.innerHTML = `
          <div class="hub-screen hub-inv-screen">
            ${renderEmptyBlock({
              title: 'ATTACHE CASE EMPTY',
              subtitle: 'No hardware, relics, or shift supplies are stored in your locker.',
              actionLabel: 'Restore Locker Stock',
              actionAttr: 'data-action="retry-load"',
            })}
          </div>
        `;
        return;
      }

      this._inventory = inv;
      this._ensureValidSelection();
      this._render();
    } catch (err) {
      if (!this._mounted || reqId !== this._reqId) return;
      this.container.innerHTML = `
        <div class="hub-screen hub-inv-screen">
          ${renderErrorBlock({
            title: 'ATTACHE LOCKER JAMMED',
            message: err?.message || 'Simulated 503 locker sync interruption.',
            retryLabel: 'Retry Connection',
            retryAttr: 'data-action="retry-load"',
          })}
        </div>
      `;
    }
  }

  _ensureValidSelection() {
    const placements = this._inventory?.placements || [];
    if (placements.length === 0) {
      this._selectedId = null;
      return;
    }
    if (this._selectedId && placements.some((p) => p.id === this._selectedId)) {
      return;
    }
    const equipped = placements.find((p) => p.isEquipped);
    this._selectedId = (equipped || placements[0]).id;
  }

  _getSelectedPlacement() {
    if (!this._inventory?.placements) return null;
    return this._inventory.placements.find((p) => p.id === this._selectedId) || null;
  }

  _handleKeyDown(ev) {
    if (!this._mounted || ev.repeat || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const tag = ev.target?.tagName?.toLowerCase?.();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (ev.key === 'r' || ev.key === 'R') {
      if (!this._selectedId) return;
      ev.preventDefault();
      this._rotateSelected();
    }
  }

  async _handleClick(ev) {
    const actionEl = ev.target.closest('[data-action]');
    if (actionEl) {
      const action = actionEl.dataset.action;
      if (action === 'retry-load' || action === 'reset-filters') {
        this.dataService?.setSimulatedState?.('global', 'normal');
        this.dataService?.setSimulatedState?.('inventory', 'normal');
        this._filterType = 'all';
        await this._load();
        return;
      }
      if (action === 'filter-type') {
        this._filterType = actionEl.dataset.type || 'all';
        this._render();
        return;
      }
      if (action === 'auto-pack') {
        await this._autoPack();
        return;
      }
      if (action === 'rotate-item') {
        await this._rotateSelected();
        return;
      }
      if (action === 'equip-weapon') {
        await this._equipSelected();
        return;
      }
      if (action === 'consume-item') {
        await this._consumeSelected();
        return;
      }
      if (action === 'salvage-item') {
        await this._salvageSelected();
        return;
      }
      if (action === 'goto-profile') {
        this.navigate?.('profile');
        return;
      }
    }

    const itemEl = ev.target.closest('[data-placement-id]');
    if (itemEl) {
      this._selectedId = itemEl.dataset.placementId;
      this._render();
      return;
    }

    const cellEl = ev.target.closest('[data-grid-cell]');
    if (cellEl && this._selectedId) {
      const col = Number(cellEl.dataset.col);
      const row = Number(cellEl.dataset.row);
      if (Number.isInteger(col) && Number.isInteger(row)) {
        await this._movePlacement(this._selectedId, col, row);
      }
    }
  }

  async _handleDblClick(ev) {
    const itemEl = ev.target.closest('[data-placement-id]');
    if (!itemEl) return;
    const plId = itemEl.dataset.placementId;
    const pl = this._inventory?.placements?.find((p) => p.id === plId);
    if (!pl || pl.item?.type !== 'weapon') return;
    this._selectedId = pl.id;
    await this._equipSelected();
  }

  _handleDragStart(ev) {
    const itemEl = ev.target.closest('[data-placement-id]');
    if (!itemEl) return;
    const plId = itemEl.dataset.placementId;
    const pl = this._inventory?.placements?.find((p) => p.id === plId);
    if (!pl) return;

    this._dragPlacementId = pl.id;
    this._selectedId = pl.id;

    const rect = itemEl.getBoundingClientRect?.();
    if (rect && rect.width > 0 && rect.height > 0 && (ev.clientX !== 0 || ev.clientY !== 0)) {
      this._grabOffsetCol = Math.max(
        0,
        Math.min(pl.w - 1, Math.floor(((ev.clientX - rect.left) / rect.width) * pl.w))
      );
      this._grabOffsetRow = Math.max(
        0,
        Math.min(pl.h - 1, Math.floor(((ev.clientY - rect.top) / rect.height) * pl.h))
      );
    } else {
      this._grabOffsetCol = 0;
      this._grabOffsetRow = 0;
    }

    try {
      ev.dataTransfer?.setData('text/plain', pl.id);
      if (ev.dataTransfer) {
        ev.dataTransfer.effectAllowed = 'move';
      }
    } catch {
      // Ignore synthetic DragEvent limitations
    }
    itemEl.classList.add('is-dragging');
  }

  _resolveDropCoords(ev) {
    const cols = this._inventory?.cols || 10;
    const rows = this._inventory?.rows || 6;
    const grid = this.container?.querySelector('.hub-re4-grid');
    const gridRect = grid?.getBoundingClientRect?.();

    let cellCol = null;
    let cellRow = null;

    if (gridRect && gridRect.width > 0 && gridRect.height > 0 && (ev.clientX !== 0 || ev.clientY !== 0)) {
      cellCol = Math.floor(((ev.clientX - gridRect.left) / gridRect.width) * cols);
      cellRow = Math.floor(((ev.clientY - gridRect.top) / gridRect.height) * rows);
    } else {
      const cellEl = ev.target?.closest?.('[data-grid-cell]');
      if (cellEl) {
        cellCol = Number(cellEl.dataset.col);
        cellRow = Number(cellEl.dataset.row);
      }
    }

    if (!Number.isInteger(cellCol) || !Number.isInteger(cellRow)) return null;
    return {
      col: cellCol - this._grabOffsetCol,
      row: cellRow - this._grabOffsetRow,
    };
  }

  _handleDragOver(ev) {
    const grid = ev.target?.closest?.('.hub-re4-grid');
    if (!grid) return;
    ev.preventDefault();
    if (ev.dataTransfer) {
      ev.dataTransfer.dropEffect = 'move';
    }
    const dragId = this._dragPlacementId;
    const pl = this._inventory?.placements?.find((p) => p.id === dragId);
    const coords = this._resolveDropCoords(ev);
    if (!pl || !coords) return;

    const valid = this.dataService.canPlaceItem(pl.id, coords.col, coords.row, pl.w, pl.h);
    this._paintDropPreview(coords.col, coords.row, pl.w, pl.h, valid);
  }

  _handleDragLeave(ev) {
    const grid = this.container?.querySelector('.hub-re4-grid');
    if (!grid) return;
    if (!ev.relatedTarget || !grid.contains(ev.relatedTarget)) {
      this._clearDropPreview();
    }
  }

  async _handleDrop(ev) {
    const grid = ev.target?.closest?.('.hub-re4-grid');
    if (!grid) return;
    ev.preventDefault();

    let dragId = this._dragPlacementId;
    if (!dragId) {
      try {
        dragId = ev.dataTransfer?.getData('text/plain') || null;
      } catch {
        dragId = null;
      }
    }
    const coords = this._resolveDropCoords(ev);
    this._clearDragState();

    if (dragId && coords) {
      await this._movePlacement(dragId, coords.col, coords.row);
    }
  }

  _paintDropPreview(col, row, w, h, valid) {
    const cells = this.container?.querySelectorAll('[data-grid-cell]');
    if (!cells) return;
    for (const cell of cells) {
      const c = Number(cell.dataset.col);
      const r = Number(cell.dataset.row);
      const inside = c >= col && c < col + w && r >= row && r < row + h;
      cell.classList.toggle('is-drop-valid', inside && valid);
      cell.classList.toggle('is-drop-invalid', inside && !valid);
    }
  }

  _clearDropPreview() {
    const cells = this.container?.querySelectorAll('[data-grid-cell]');
    if (!cells) return;
    for (const cell of cells) {
      cell.classList.remove('is-drop-valid', 'is-drop-invalid');
    }
  }

  _clearDragState() {
    this._dragPlacementId = null;
    this._grabOffsetCol = 0;
    this._grabOffsetRow = 0;
    this._clearDropPreview();
    const dragging = this.container?.querySelectorAll('.hub-re4-item.is-dragging');
    if (dragging) {
      for (const el of dragging) el.classList.remove('is-dragging');
    }
  }

  _flashCollision(col, row) {
    const cell = this.container?.querySelector(`[data-grid-cell][data-col="${col}"][data-row="${row}"]`);
    if (!cell) return;
    cell.classList.add('is-collision-flash');
    if (this._collisionTimer) clearTimeout(this._collisionTimer);
    this._collisionTimer = setTimeout(() => {
      cell.classList.remove('is-collision-flash');
      this._collisionTimer = null;
    }, 360);
  }

  async _movePlacement(placementId, targetCol, targetRow) {
    const cols = this._inventory?.cols || 10;
    const rows = this._inventory?.rows || 6;
    if (targetCol < 0 || targetRow < 0 || targetCol >= cols || targetRow >= rows) {
      this._toast({
        tag: 'CASE BOUNDS',
        message: 'Target slot falls outside the 10×6 Attache Case.',
        tone: 'warn',
      });
      return;
    }

    const res = await this.dataService.moveInventoryItem(placementId, targetCol, targetRow);
    if (!this._mounted) return;
    if (!res?.ok) {
      this._flashCollision(targetCol, targetRow);
      this._toast({
        tag: 'SLOT BLOCKED',
        message: 'Cannot place hardware there — cell collision or insufficient footprint.',
        tone: 'warn',
      });
      return;
    }
    this._inventory = res.inventory;
    this._selectedId = placementId;
    this._ensureValidSelection();
    this._render();
  }

  async _rotateSelected() {
    if (!this._selectedId) return;
    const pl = this._getSelectedPlacement();
    if (!pl) return;

    if (pl.w === pl.h) {
      this._toast({
        tag: 'SYMMETRIC SLOT',
        message: `${pl.item?.name || 'Item'} has a square ${pl.w}×${pl.h} footprint.`,
        tone: 'info',
      });
      return;
    }

    const res = await this.dataService.rotateInventoryItem(this._selectedId);
    if (!this._mounted) return;
    if (!res?.ok) {
      this._toast({
        tag: 'ROTATION BLOCKED',
        message: 'No clear adjacent cells for 90° rotation — slide nearby items first.',
        tone: 'warn',
      });
      return;
    }
    this._inventory = res.inventory;
    const nextPl = this._getSelectedPlacement();
    this._toast({
      tag: 'ROTATED 90°',
      message: `${pl.item?.name || 'Hardware'} rotated to ${nextPl?.w}×${nextPl?.h}.`,
      tone: 'info',
    });
    this._render();
  }

  async _autoPack() {
    const res = await this.dataService.autoPackInventory();
    if (!this._mounted) return;
    if (!res?.ok) {
      this._toast({
        tag: 'AUTO-SORT FAILED',
        message: 'Could not find a compact arrangement for current locker items.',
        tone: 'error',
      });
      return;
    }
    this._inventory = res.inventory;
    this._ensureValidSelection();
    this._toast({
      tag: 'CASE AUTO-SORTED',
      message: 'Hardware packed efficiently from top-left to bottom-right.',
      tone: 'success',
    });
    this._render();
  }

  async _equipSelected() {
    const pl = this._getSelectedPlacement();
    if (!pl || pl.item?.type !== 'weapon') return;
    const res = await this.dataService.equipInventoryWeapon(pl.id);
    if (!this._mounted) return;
    if (!res?.ok) {
      this._toast({
        tag: 'EQUIP FAILED',
        message: 'Selected slot cannot be assigned as a starter weapon.',
        tone: 'error',
      });
      return;
    }
    this._inventory = res.inventory;
    this._toast({
      tag: 'STARTER EQUIPPED',
      message: `${pl.item.name} set as Branch #13 Clock-In Starter.`,
      tone: 'success',
    });
    this._render();
  }

  async _consumeSelected() {
    const pl = this._getSelectedPlacement();
    if (!pl || pl.item?.type !== 'consumable') return;
    const res = await this.dataService.consumeInventoryItem(pl.id);
    if (!this._mounted) return;
    if (!res?.ok) {
      this._toast({
        tag: 'USE FAILED',
        message: 'Item could not be consumed.',
        tone: 'error',
      });
      return;
    }
    this._inventory = res.inventory;
    this._ensureValidSelection();
    this._toast({
      tag: 'SUPPLIES CONSUMED',
      message: `Consumed ${pl.item.name} for +${res.bonusStamps} ★ Morale Stamps.`,
      tone: 'success',
    });
    if (!this._inventory.placements?.length) {
      await this._load();
      return;
    }
    this._render();
  }

  async _salvageSelected() {
    const pl = this._getSelectedPlacement();
    if (!pl || !pl.item) return;

    if (pl.isEquipped) {
      this._toast({
        tag: 'EQUIPPED LOCKED',
        message: 'Equip another starter weapon before salvaging this item.',
        tone: 'warn',
      });
      return;
    }

    const ok = await this._confirm({
      title: 'SALVAGE LOCKER HARDWARE?',
      message: `Disassemble ${pl.item.name} (${pl.quantity > 1 ? '1 unit from stack' : `${pl.w}×${pl.h}`}) for +${pl.item.valueStamps || 10} ★ Shift Stamps?`,
      confirmLabel: `Salvage (+${pl.item.valueStamps || 10} ★)`,
      cancelLabel: 'Keep Item',
      tone: 'warning',
    });
    if (!ok || !this._mounted) return;

    const res = await this.dataService.salvageInventoryItem(pl.id);
    if (!this._mounted) return;
    if (!res?.ok) {
      this._toast({
        tag: 'SALVAGE BLOCKED',
        message: res?.reason === 'cannot_salvage_equipped'
          ? 'Equipped starter weapon cannot be salvaged.'
          : 'Could not salvage selected item.',
        tone: 'error',
      });
      return;
    }
    this._inventory = res.inventory;
    this._ensureValidSelection();
    this._toast({
      tag: 'HARDWARE SALVAGED',
      message: `Recovered +${res.stampsEarned} ★ Shift Stamps from ${pl.item.name}.`,
      tone: 'success',
    });
    if (!this._inventory.placements?.length) {
      await this._load();
      return;
    }
    this._render();
  }

  _renderInspector(pl) {
    if (!pl || !pl.item) {
      return `
        <aside class="hub-inv-inspector" aria-label="Hardware Inspector">
          <div class="hub-inv-insp-head">
            <span class="hub-inv-insp-kicker">HARDWARE INSPECTOR</span>
          </div>
          <p class="hub-inv-insp-desc">Select any item inside the 10×6 Attache Case to inspect specifications, rotate footprint, or assign starter gear.</p>
        </aside>
      `;
    }

    const it = pl.item;
    const rarity = it.rarity || 'common';
    const moraleBonus = Math.max(4, Math.round((it.valueStamps || 6) * 0.8));

    let actionsHtml = '';
    if (it.type === 'weapon') {
      actionsHtml = `
        <button
          type="button"
          class="hub-inv-btn hub-inv-btn--gold"
          data-action="equip-weapon"
          data-testid="inv-equip-btn"
          ${pl.isEquipped ? 'disabled' : ''}
        >${pl.isEquipped ? 'EQUIPPED STARTER ✓' : 'SET AS STARTER'}</button>
        <button type="button" class="hub-inv-btn" data-action="rotate-item" data-testid="inv-rotate-btn">
          ROTATE 90° [R]
        </button>
        <button
          type="button"
          class="hub-inv-btn hub-inv-btn--red"
          data-action="salvage-item"
          data-testid="inv-salvage-btn"
          ${pl.isEquipped ? 'disabled title="Equip a different starter weapon before salvaging"' : ''}
        >SALVAGE (+${it.valueStamps || 10} ★)</button>
      `;
    } else if (it.type === 'consumable') {
      actionsHtml = `
        <button
          type="button"
          class="hub-inv-btn hub-inv-btn--green"
          data-action="consume-item"
          data-testid="inv-consume-btn"
        >CONSUME (+${moraleBonus} ★ MORALE)</button>
        <button
          type="button"
          class="hub-inv-btn hub-inv-btn--red"
          data-action="salvage-item"
          data-testid="inv-salvage-btn"
        >SALVAGE (+${it.valueStamps || 6} ★)</button>
      `;
    } else {
      actionsHtml = `
        <button type="button" class="hub-inv-btn" data-action="rotate-item" data-testid="inv-rotate-btn">
          ROTATE 90° [R]
        </button>
        <button
          type="button"
          class="hub-inv-btn hub-inv-btn--red"
          data-action="salvage-item"
          data-testid="inv-salvage-btn"
        >SALVAGE (+${it.valueStamps || 10} ★)</button>
      `;
    }

    return `
      <aside class="hub-inv-inspector" aria-label="Hardware Inspector" data-testid="inv-inspector">
        <div class="hub-inv-insp-head">
          <span class="hub-inv-insp-kicker">INSPECTOR // ${escapeHtml(it.type.toUpperCase())}</span>
          <span class="hub-inv-stamp hub-inv-stamp--size">${pl.w}×${pl.h} CELLS${pl.rotated ? ' · ROTATED' : ''}</span>
        </div>

        <div class="hub-inv-insp-stage">
          <img
            class="hub-inv-insp-sprite${pl.rotated ? ' is-rotated' : ''}"
            src="${escapeHtml(it.spriteUrl || '/assets/sprites/icon_cart.png')}"
            alt="${escapeHtml(it.name)}"
          />
        </div>

        <div class="hub-inv-insp-badges">
          <span class="hub-inv-stamp hub-inv-stamp--${escapeHtml(rarity)}">${escapeHtml(rarity)}</span>
          ${pl.isEquipped ? '<span class="hub-inv-stamp hub-inv-stamp--eq">ACTIVE STARTER</span>' : ''}
          <span class="hub-inv-stamp hub-inv-stamp--size">QTY ×${pl.quantity || 1}${it.stackable ? ` / ${it.maxStack || 5}` : ''}</span>
        </div>

        <h3 class="hub-inv-insp-title" data-testid="inv-insp-name">${escapeHtml(it.name)}</h3>
        <div class="hub-inv-insp-stats">${escapeHtml(it.statsLabel || 'BRANCH HARDWARE')}</div>
        <p class="hub-inv-insp-desc">${escapeHtml(it.description || '')}</p>

        <div class="hub-inv-insp-meta">
          <div class="hub-inv-meta-cell">
            <span>GRID SLOT</span>
            <strong>COL ${pl.col + 1}, ROW ${pl.row + 1}</strong>
          </div>
          <div class="hub-inv-meta-cell">
            <span>SALVAGE VALUE</span>
            <strong>+${it.valueStamps || 10} ★ STAMPS</strong>
          </div>
        </div>

        <div class="hub-inv-insp-actions">
          ${actionsHtml}
        </div>
      </aside>
    `;
  }

  _render() {
    if (!this._mounted || !this.container || !this._inventory) return;
    const inv = this._inventory;
    const cols = inv.cols || 10;
    const rows = inv.rows || 6;
    const capPct = inv.totalCells ? Math.min(100, Math.round((inv.usedCells / inv.totalCells) * 100)) : 0;
    const equippedName = WEAPONS[inv.equippedWeaponId]?.tiers?.[1]?.name || inv.equippedWeaponId;
    const equippedSprite = WEAPON_SPRITES[inv.equippedWeaponId] || WEAPON_SPRITES.cart;
    const selectedPl = this._getSelectedPlacement();

    const filterTabs = [
      { id: 'all', label: 'ALL' },
      { id: 'weapon', label: 'WEAPON' },
      { id: 'relic', label: 'RELIC' },
      { id: 'module', label: 'MODULE' },
      { id: 'consumable', label: 'CONSUMABLE' },
    ]
      .map(
        (t) => `
          <button
            type="button"
            class="hub-inv-tab${this._filterType === t.id ? ' is-active' : ''}"
            data-action="filter-type"
            data-type="${t.id}"
          >${t.label}</button>
        `
      )
      .join('');

    const bgCells = [];
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        bgCells.push(
          `<div class="hub-re4-cell" data-grid-cell="true" data-col="${c}" data-row="${r}" style="grid-column:${c + 1};grid-row:${r + 1};"></div>`
        );
      }
    }

    const itemsHtml = inv.placements
      .map((pl) => {
        const it = pl.item || {};
        const matchesFilter = this._filterType === 'all' || it.type === this._filterType;
        const isSelected = pl.id === this._selectedId;
        const rarityClass = it.rarity === 'relic' ? ' hub-re4-item--relic' : it.rarity === 'rare' ? ' hub-re4-item--rare' : '';
        return `
          <div
            class="hub-re4-item${rarityClass}${pl.isEquipped ? ' is-equipped' : ''}${isSelected ? ' is-selected' : ''}${!matchesFilter ? ' is-filter-dimmed' : ''}"
            data-placement-id="${escapeHtml(pl.id)}"
            data-item-type="${escapeHtml(it.type || 'misc')}"
            draggable="true"
            tabindex="0"
            title="${escapeHtml(`${it.name || 'Item'} (${pl.w}×${pl.h})`)}"
            style="grid-column:${pl.col + 1} / span ${pl.w};grid-row:${pl.row + 1} / span ${pl.h};"
          >
            <span class="hub-re4-item-tag">${pl.w}×${pl.h}</span>
            ${pl.isEquipped ? '<span class="hub-re4-item-eq">EQ</span>' : ''}
            ${pl.quantity > 1 ? `<span class="hub-re4-item-qty">×${pl.quantity}</span>` : ''}
            <img
              class="hub-re4-item-sprite${pl.rotated ? ' is-rotated' : ''}"
              src="${escapeHtml(it.spriteUrl || '/assets/sprites/icon_cart.png')}"
              alt="${escapeHtml(it.name || 'Item')}"
              draggable="false"
            />
          </div>
        `;
      })
      .join('');

    this.container.innerHTML = `
      <div class="hub-screen hub-inv-screen" data-testid="inventory-screen">
        <header class="hub-inv-topbar">
          <div class="hub-inv-metrics">
            <div class="hub-inv-cap-box">
              <span class="hub-inv-cap-text" data-testid="inv-capacity">${inv.usedCells} / ${inv.totalCells} CELLS (${capPct}%)</span>
              <div class="hub-inv-cap-bar">
                <div class="hub-inv-cap-fill" style="width:${capPct}%"></div>
              </div>
            </div>
            <div class="hub-inv-equipped-pill" data-testid="inv-equipped-badge">
              <img src="${escapeHtml(equippedSprite)}" alt="${escapeHtml(equippedName)}" />
              <div>
                <div style="font-size:9px;color:#9e9889;">STARTER LOADOUT</div>
                <strong>${escapeHtml(equippedName)}</strong>
              </div>
            </div>
          </div>

          <div class="hub-inv-controls">
            <div class="hub-inv-filters" role="tablist" aria-label="Filter Attache Case">
              ${filterTabs}
            </div>
            <button type="button" class="hub-inv-btn hub-inv-btn--gold" data-action="auto-pack" data-testid="inv-autopack-btn">
              AUTO-SORT CASE
            </button>
          </div>
        </header>

        <div class="hub-inv-workspace">
          <section class="hub-re4-case" aria-label="10 by 6 Attache Case Grid">
            <div class="hub-re4-case-head">
              <span class="hub-re4-case-title">PUREGOLD #13 // SPATIAL ATTACHE LOCKER (10×6)</span>
              <span>${selectedPl ? `SELECTED: ${escapeHtml(selectedPl.item?.name || '')}` : 'SELECT AN ITEM TO MOVE OR ROTATE'}</span>
            </div>

            <div class="hub-re4-grid" data-testid="re4-grid">
              ${bgCells.join('')}
              ${itemsHtml}
            </div>

            <div class="hub-re4-hints">
              <span><strong>CLICK + CLICK SLOT</strong> or <strong>DRAG &amp; DROP</strong> to reposition</span>
              <span><kbd>R</kbd> Rotate 90°</span>
              <span><strong>DOUBLE-CLICK WEAPON</strong> Equip Starter</span>
            </div>
          </section>

          ${this._renderInspector(selectedPl)}
        </div>
      </div>
    `;
  }
}
