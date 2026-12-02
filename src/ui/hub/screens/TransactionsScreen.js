import { DATA_STATES } from '../../../data/contracts.js';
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

const SCOPE = 'transactions';
const TX_TYPES = [
  { id: 'all', label: 'ALL' },
  { id: 'RUN_PAYOUT', label: 'RUN_PAYOUT' },
  { id: 'META_UPGRADE', label: 'META_UPGRADE' },
  { id: 'ACHIEVEMENT_CLAIM', label: 'ACHIEVEMENT_CLAIM' },
  { id: 'CHALLENGE_CLAIM', label: 'CHALLENGE_CLAIM' },
  { id: 'ROULETTE_SPIN', label: 'ROULETTE_SPIN' },
  { id: 'SALVAGE', label: 'SALVAGE' },
  { id: 'ADMIN_GRANT', label: 'ADMIN_GRANT' },
];

const CURRENCIES = [
  { id: 'all', label: 'ALL' },
  { id: 'STAMPS', label: 'STAMPS' },
  { id: 'CREDITS', label: 'CREDITS' },
];

const SORT_OPTIONS = [
  { id: 'createdAt:desc', label: 'Newest', sortBy: 'createdAt', sortDir: 'desc' },
  { id: 'amount:desc', label: 'Amount (High)', sortBy: 'amount', sortDir: 'desc' },
  { id: 'amount:asc', label: 'Amount (Low)', sortBy: 'amount', sortDir: 'asc' },
  { id: 'createdAt:asc', label: 'Oldest', sortBy: 'createdAt', sortDir: 'asc' },
];

function csvCell(val) {
  const s = String(val ?? '');
  return `"${s.replaceAll('"', '""')}"`;
}

function renderTxTypeGlyph(type) {
  const icons = {
    RUN_PAYOUT:
      '<path d="M2 11h12v2H2zm2-7h8v5H4zm4 1.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z" fill="currentColor"/>',
    META_UPGRADE:
      '<path d="M8 2l5 5h-3v7H6V7H3l5-5z" fill="currentColor"/>',
    ACHIEVEMENT_CLAIM:
      '<path d="M8 1.5l2 4 4.3.6-3.1 3 .7 4.4L8 11.4l-3.9 2.1.7-4.4-3.1-3L6 5.5z" fill="currentColor"/>',
    CHALLENGE_CLAIM:
      '<path d="M9 1L4 8.5h4L7 15l5-7.5H8L9 1z" fill="currentColor"/>',
    ROULETTE_SPIN:
      '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="8" cy="8" r="2" fill="currentColor"/><path d="M8 2v2M8 12v2M2 8h2M12 8h2" stroke="currentColor" stroke-width="1.4"/>',
    SALVAGE:
      '<path d="M2 5l6-3 6 3v6l-6 3-6-3V5zm6-1.2L4.2 5.7 8 7.6l3.8-1.9L8 3.8z" fill="currentColor"/>',
    ADMIN_GRANT:
      '<path d="M8 1.5L13.5 4v4c0 3.3-2.3 5.8-5.5 6.8C4.8 13.8 2.5 11.3 2.5 8V4L8 1.5zm-.8 5.2v3.6h1.6V6.7H7.2z" fill="currentColor"/>',
  };
  const body = icons[type] || '<rect x="3" y="3" width="10" height="10" fill="currentColor"/>';
  return `<svg class="hub-tx-glyph" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">${body}</svg>`;
}

function renderPosBarcodeSvg(seedStr = 'TX-000') {
  const s = String(seedStr || 'TX-000');
  let x = 2;
  const rects = [];
  for (let i = 0; i < 28; i += 1) {
    const code = s.charCodeAt(i % s.length) + i * 17;
    const w = (code % 3) + 1;
    const gap = ((code >> 2) % 3) + 1.2;
    rects.push(`<rect x="${x.toFixed(1)}" y="2" width="${w}" height="24" fill="#18181b"/>`);
    x += w + gap;
    if (x > 210) break;
  }
  return `
    <div class="hub-receipt-barcode-wrap" aria-hidden="true">
      <svg class="hub-receipt-barcode-svg" viewBox="0 0 216 28" preserveAspectRatio="none">
        ${rects.join('')}
      </svg>
      <div class="hub-receipt-barcode-code">* ${escapeHtml(s)} *</div>
    </div>
  `;
}

/**
 * Thermal POS Register Ledger with split receipt detail drawer, pagination, and JSON/CSV export preview.
 */
export class TransactionsScreen {
  constructor({ dataService, navigate, openConfirm, notify, bus, runState } = {}) {
    this.dataService = dataService;
    this.navigate = navigate;
    this.openConfirm = openConfirm;
    this.notify = notify;
    this.bus = bus;
    this.runState = runState;

    this._container = null;
    this._unmounted = false;
    this._loadToken = 0;
    this._hasFrame = false;

    this._type = 'all';
    this._currency = 'all';
    this._search = '';
    this._sortId = 'createdAt:desc';
    this._page = 1;
    this._pageSize = 8;

    this._data = null;
    this._selectedTxId = null;
    this._exportOpen = false;
    this._exportFormat = 'csv';

    this._onClick = null;
    this._onChange = null;
    this._onInput = null;
    this._onKeyDown = null;
  }

  async mount(container, params = {}) {
    if (!container) return;
    this._container = container;
    this._unmounted = false;
    this._hasFrame = false;

    if (params?.type) this._type = params.type;
    if (params?.currency) this._currency = params.currency;

    this._bindEvents();
    await this._load({ showLoading: true });
  }

  _bindEvents() {
    if (!this._container) return;

    this._onClick = async (ev) => {
      const retryBtn = ev.target.closest('[data-action="retry-load"]');
      if (retryBtn) {
        if (this.dataService?.getSimulatedState?.(SCOPE) === DATA_STATES.ERROR) {
          this.dataService.setSimulatedState(SCOPE, DATA_STATES.NORMAL);
        }
        if (this.dataService?.getSimulatedState?.('global') === DATA_STATES.ERROR) {
          this.dataService.setSimulatedState('global', DATA_STATES.NORMAL);
        }
        this._hasFrame = false;
        this._load({ showLoading: true });
        return;
      }

      const resetBtn = ev.target.closest('[data-action="reset-filters"]');
      if (resetBtn) {
        this._type = 'all';
        this._currency = 'all';
        this._search = '';
        this._sortId = 'createdAt:desc';
        this._page = 1;
        if (this.dataService?.getSimulatedState?.(SCOPE) === DATA_STATES.EMPTY) {
          this.dataService.setSimulatedState(SCOPE, DATA_STATES.NORMAL);
        }
        if (this.dataService?.getSimulatedState?.('global') === DATA_STATES.EMPTY) {
          this.dataService.setSimulatedState('global', DATA_STATES.NORMAL);
        }
        this._hasFrame = false;
        this._load({ showLoading: true });
        return;
      }

      const rowEl = ev.target.closest('[data-tx-id]');
      if (rowEl) {
        this._selectedTxId = rowEl.dataset.txId;
        this._renderBody();
        return;
      }

      const pageBtn = ev.target.closest('[data-page]');
      if (pageBtn && !pageBtn.disabled) {
        const nextPage = Number(pageBtn.dataset.page);
        if (Number.isFinite(nextPage) && nextPage !== this._page) {
          this._page = nextPage;
          this._load({ showLoading: false });
        }
        return;
      }

      const jumpBtn = ev.target.closest('[data-jump-run]');
      if (jumpBtn) {
        const runId = jumpBtn.dataset.jumpRun;
        if (runId) {
          this.navigate?.('run-summary', { runId });
        }
        return;
      }

      const exportOpenBtn = ev.target.closest('[data-action="open-export"]');
      if (exportOpenBtn) {
        this._exportOpen = true;
        this._renderExportModal();
        return;
      }

      const exportCloseBtn = ev.target.closest('[data-action="close-export"]');
      if (exportCloseBtn || ev.target.dataset?.exportBackdrop === 'true') {
        this._exportOpen = false;
        this._renderExportModal();
        return;
      }

      const fmtBtn = ev.target.closest('[data-export-format]');
      if (fmtBtn) {
        this._exportFormat = fmtBtn.dataset.exportFormat;
        this._renderExportModal();
        return;
      }

      const copyBtn = ev.target.closest('[data-action="copy-export"]');
      if (copyBtn) {
        const text = this._buildExportText();
        try {
          await navigator.clipboard?.writeText?.(text);
          this.notify?.({
            tag: 'POS EXPORT',
            message: `Copied ${this._exportFormat.toUpperCase()} ledger to clipboard.`,
            tone: 'success',
          });
        } catch {
          this.notify?.({
            tag: 'POS EXPORT',
            message: 'Select and copy directly from the preview box.',
            tone: 'info',
          });
        }
        return;
      }

      const downloadBtn = ev.target.closest('[data-action="download-export"]');
      if (downloadBtn) {
        this._triggerDownload();
      }
    };

    this._onChange = (ev) => {
      const typeSel = ev.target.closest('[data-tx-type]');
      if (typeSel) {
        this._type = typeSel.value || 'all';
        this._page = 1;
        this._load({ showLoading: false });
        return;
      }

      const curSel = ev.target.closest('[data-tx-currency]');
      if (curSel) {
        this._currency = curSel.value || 'all';
        this._page = 1;
        this._load({ showLoading: false });
        return;
      }

      const sortSel = ev.target.closest('[data-tx-sort]');
      if (sortSel) {
        this._sortId = sortSel.value || 'createdAt:desc';
        this._page = 1;
        this._load({ showLoading: false });
      }
    };

    this._onInput = (ev) => {
      const searchEl = ev.target.closest('[data-tx-search]');
      if (!searchEl) return;
      this._search = searchEl.value || '';
      this._page = 1;
      this._load({ showLoading: false });
    };

    this._onKeyDown = (ev) => {
      if (this._exportOpen && ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        this._exportOpen = false;
        this._renderExportModal();
      }
    };

    this._container.addEventListener('click', this._onClick);
    this._container.addEventListener('change', this._onChange);
    this._container.addEventListener('input', this._onInput);
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown, true);
    }
  }

  async _load({ showLoading = false } = {}) {
    if (!this._container || this._unmounted) return;
    const token = ++this._loadToken;
    const isSimLoading =
      this.dataService?.getSimulatedState?.(SCOPE) === DATA_STATES.LOADING;

    if (shouldShowLoadingSpinner(this.dataService, SCOPE) && (showLoading || !this._hasFrame || isSimLoading)) {
      this._container.innerHTML = renderLoadingBlock(
        'PRINTING THERMAL POS LEDGER...'
      );
      this._hasFrame = false;
    }

    const sortCfg =
      SORT_OPTIONS.find((s) => s.id === this._sortId) || SORT_OPTIONS[0];

    try {
      const result = await this.dataService.getTransactions({
        playerId: this.dataService?.db?.currentPlayerId || 'clerk_local',
        type: this._type,
        currency: this._currency,
        search: this._search,
        sortBy: sortCfg.sortBy,
        sortDir: sortCfg.sortDir,
        page: this._page,
        pageSize: this._pageSize,
      });
      if (this._unmounted || token !== this._loadToken || !this._container) return;

      this._data = result;
      this._page = result.page || 1;
      const items = Array.isArray(result.items) ? result.items : [];
      if (!items.some((t) => t.id === this._selectedTxId)) {
        this._selectedTxId = items[0]?.id || null;
      }

      if (!this._hasFrame) {
        this._renderFrame();
      }
      this._renderBody();
    } catch (err) {
      if (this._unmounted || token !== this._loadToken || !this._container) return;
      this._hasFrame = false;
      this._container.innerHTML = renderErrorBlock({
        title: 'POS REGISTER TIMEOUT',
        message: err?.message || 'Unable to reach Puregold #13 Transaction Tape.',
      });
    }
  }

  _renderFrame() {
    if (!this._container) return;

    const typeOpts = TX_TYPES.map(
      (t) =>
        `<option value="${escapeHtml(t.id)}"${this._type === t.id ? ' selected' : ''}>TYPE: ${escapeHtml(t.label)}</option>`
    ).join('');

    const curOpts = CURRENCIES.map(
      (c) =>
        `<option value="${escapeHtml(c.id)}"${this._currency === c.id ? ' selected' : ''}>CUR: ${escapeHtml(c.label)}</option>`
    ).join('');

    const sortOpts = SORT_OPTIONS.map(
      (s) =>
        `<option value="${escapeHtml(s.id)}"${this._sortId === s.id ? ' selected' : ''}>SORT: ${escapeHtml(s.label)}</option>`
    ).join('');

    this._container.innerHTML = `
      <section class="hub-tx" data-testid="transactions-screen">
        <div class="hub-pos-strip" data-tx-strip></div>

        <div class="hub-tx-controls">
          <div class="hub-tx-filter-group">
            <select class="hub-tx-select" data-tx-type data-testid="tx-type-filter" aria-label="Filter by Transaction Type">
              ${typeOpts}
            </select>
            <select class="hub-tx-select" data-tx-currency data-testid="tx-currency-filter" aria-label="Filter by Currency">
              ${curOpts}
            </select>
            <select class="hub-tx-select" data-tx-sort data-testid="tx-sort-select" aria-label="Sort Transactions">
              ${sortOpts}
            </select>
            <input
              type="search"
              class="hub-tx-search"
              data-tx-search
              data-testid="tx-search-input"
              placeholder="TX ID / Description / Run ID..."
              value="${escapeHtml(this._search)}"
              aria-label="Search transactions"
            />
          </div>

          <button
            type="button"
            class="hub-tx-export-btn"
            data-action="open-export"
            data-testid="tx-export-btn"
          >EXPORT LEDGER PREVIEW</button>
        </div>

        <div data-tx-body></div>
        <div data-tx-modal-host></div>
      </section>
    `;
    this._hasFrame = true;
  }

  _renderBody() {
    if (!this._container) return;
    const stripEl = this._container.querySelector('[data-tx-strip]');
    const bodyEl = this._container.querySelector('[data-tx-body]');
    if (!stripEl || !bodyEl) return;

    const summary = this._data?.summary || {
      currentStamps: 0,
      totalIn: 0,
      totalOut: 0,
      netDelta: 0,
      count: 0,
    };

    const netSign = summary.netDelta >= 0 ? '+' : '';
    const totalVol = Math.max(1, (summary.totalIn || 0) + (summary.totalOut || 0));
    const inPct = Math.round(((summary.totalIn || 0) / totalVol) * 100);
    const outPct = 100 - inPct;

    stripEl.innerHTML = `
      <div class="hub-pos-register">
        <div class="hub-pos-reg-bezel">
          <span>PUREGOLD #13 // NCR-7199 VFD TOTALIZER</span>
          <span class="hub-pos-reg-status"><i class="hub-pos-reg-led"></i> POS BUS ACTIVE · ${formatNumber(summary.count || 0)} ENTRIES</span>
        </div>
        <div class="hub-pos-vfd-row">
          <div class="hub-pos-kpi hub-pos-kpi--gold" data-testid="tx-kpi-balance">
            <span class="hub-pos-kpi-label">CURRENT BANKED BALANCE</span>
            <strong class="hub-pos-kpi-val">${formatNumber(summary.currentStamps)} ★</strong>
          </div>
          <div class="hub-pos-kpi hub-pos-kpi--green" data-testid="tx-kpi-in">
            <span class="hub-pos-kpi-label">TOTAL CREDITED</span>
            <strong class="hub-pos-kpi-val">+${formatNumber(summary.totalIn)} ★</strong>
          </div>
          <div class="hub-pos-kpi hub-pos-kpi--red" data-testid="tx-kpi-out">
            <span class="hub-pos-kpi-label">TOTAL SPENT</span>
            <strong class="hub-pos-kpi-val">-${formatNumber(summary.totalOut)} ★</strong>
          </div>
          <div class="hub-pos-kpi" data-testid="tx-kpi-net">
            <span class="hub-pos-kpi-label">NET SHIFT CASHFLOW</span>
            <strong class="hub-pos-kpi-val">${netSign}${formatNumber(summary.netDelta)} ★</strong>
          </div>
        </div>
        <div class="hub-pos-flow-wrap">
          <div class="hub-pos-flow-track" role="img" aria-label="Inflow ${inPct}% vs Outflow ${outPct}%">
            <div class="hub-pos-flow-in" style="width:${inPct}%"></div>
            <div class="hub-pos-flow-out" style="width:${outPct}%"></div>
          </div>
          <div class="hub-pos-flow-legend">
            <span>▲ INFLOW SHARE ${inPct}%</span>
            <span>▼ OUTFLOW SHARE ${outPct}%</span>
          </div>
        </div>
      </div>
    `;

    const items = Array.isArray(this._data?.items) ? this._data.items : [];
    if (items.length === 0) {
      bodyEl.innerHTML = renderEmptyBlock({
        title: 'NO TRANSACTIONS RECORDED',
        subtitle: 'No POS register entries match the current filters.',
        actionLabel: 'Reset Filters',
        actionAttr: 'data-action="reset-filters"',
      });
      return;
    }

    const rowsHtml = items
      .map((tx) => {
        const isSelected = tx.id === this._selectedTxId;
        const unit = tx.currency === 'STAMPS' ? '★' : 'cr';
        const isPos = tx.amount >= 0;
        const deltaStr = `${isPos ? '+' : ''}${formatNumber(tx.amount)} ${unit}`;
        return `
          <tr
            class="hub-tx-row${isSelected ? ' is-selected' : ''}"
            data-tx-id="${escapeHtml(tx.id)}"
            data-testid="tx-row-${escapeHtml(tx.id)}"
          >
            <td><strong>${escapeHtml(tx.id)}</strong></td>
            <td><span class="hub-tx-type-badge">${renderTxTypeGlyph(tx.type)}<span>${escapeHtml(tx.type)}</span></span></td>
            <td>${escapeHtml(tx.label)}</td>
            <td>${escapeHtml(formatDate(tx.createdAt))}</td>
            <td class="hub-tx-amount ${isPos ? 'is-pos' : 'is-neg'}">${escapeHtml(deltaStr)}</td>
            <td>${formatNumber(tx.balanceAfter)} ${unit}</td>
          </tr>
        `;
      })
      .join('');

    const selectedTx = items.find((t) => t.id === this._selectedTxId) || items[0];
    const unit = selectedTx.currency === 'STAMPS' ? '★' : 'cr';
    const signedDelta = `${selectedTx.amount >= 0 ? '+' : ''}${formatNumber(selectedTx.amount)} ${unit}`;

    bodyEl.innerHTML = `
      <div class="hub-tx-split">
        <div class="hub-tx-ledger-panel">
          <div class="hub-tx-table-wrap">
            <table class="hub-tx-table" data-testid="tx-ledger-table">
              <thead>
                <tr>
                  <th>TX ID</th>
                  <th>TYPE</th>
                  <th>DESCRIPTION</th>
                  <th>TIMESTAMP</th>
                  <th>DELTA</th>
                  <th>BAL AFTER</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
          ${renderPagination({
            page: this._data?.page || 1,
            totalPages: this._data?.totalPages || 1,
            total: this._data?.total || items.length,
            pageSize: this._data?.pageSize || this._pageSize,
          })}
        </div>

        <aside class="hub-tx-receipt" data-testid="tx-receipt-drawer" aria-label="Thermal Receipt Detail">
          <header class="hub-receipt-head">
            <span class="hub-receipt-store">PUREGOLD BRANCH #13 // THERMAL POS SLIP</span>
            <h3 class="hub-receipt-id">${escapeHtml(selectedTx.id)}</h3>
          </header>

          <div class="hub-receipt-rows">
            <div class="hub-receipt-line"><span>TIMESTAMP</span><strong>${escapeHtml(formatDate(selectedTx.createdAt))}</strong></div>
            <div class="hub-receipt-line"><span>CLERK ID</span><strong>${escapeHtml(selectedTx.playerId)}</strong></div>
            <div class="hub-receipt-line"><span>TX CODE</span><strong>${escapeHtml(selectedTx.type)}</strong></div>
            <div class="hub-receipt-line"><span>CURRENCY</span><strong>${escapeHtml(selectedTx.currency)}</strong></div>
            ${
              selectedTx.refRunId
                ? `<div class="hub-receipt-line"><span>REF SHIFT</span><strong>${escapeHtml(selectedTx.refRunId)}</strong></div>`
                : ''
            }
          </div>

          <div class="hub-receipt-desc">${escapeHtml(selectedTx.label)}</div>

          <div class="hub-receipt-total">
            <span>AMOUNT</span>
            <strong>${escapeHtml(signedDelta)}</strong>
          </div>

          <div class="hub-receipt-rows">
            <div class="hub-receipt-line">
              <span>RUNNING BALANCE AFTER</span>
              <strong>${formatNumber(selectedTx.balanceAfter)} ${unit}</strong>
            </div>
          </div>

          ${
            selectedTx.refRunId
              ? `<button
                  type="button"
                  class="hub-receipt-run-btn"
                  data-jump-run="${escapeHtml(selectedTx.refRunId)}"
                  data-testid="tx-open-run-${escapeHtml(selectedTx.refRunId)}"
                >INSPECT SHIFT ${escapeHtml(selectedTx.refRunId)} →</button>`
              : ''
          }

          ${renderPosBarcodeSvg(selectedTx.id)}
        </aside>
      </div>
    `;

    this._renderExportModal();
  }

  _buildExportText() {
    const rows = Array.isArray(this._data?.allFiltered)
      ? this._data.allFiltered
      : Array.isArray(this._data?.items)
        ? this._data.items
        : [];
    if (this._exportFormat === 'json') {
      return JSON.stringify(rows, null, 2);
    }
    const header = [
      'id',
      'playerId',
      'type',
      'currency',
      'amount',
      'balanceAfter',
      'label',
      'refRunId',
      'createdAt',
    ].join(',');
    const lines = rows.map((r) =>
      [
        csvCell(r.id),
        csvCell(r.playerId),
        csvCell(r.type),
        csvCell(r.currency),
        csvCell(r.amount),
        csvCell(r.balanceAfter),
        csvCell(r.label),
        csvCell(r.refRunId || ''),
        csvCell(r.createdAt),
      ].join(',')
    );
    return [header, ...lines].join('\n');
  }

  _triggerDownload() {
    if (typeof document === 'undefined' || typeof Blob === 'undefined') return;
    const text = this._buildExportText();
    const ext = this._exportFormat === 'json' ? 'json' : 'csv';
    const mime =
      this._exportFormat === 'json' ? 'application/json' : 'text/csv;charset=utf-8';
    try {
      const blob = new Blob([text], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `puregold13-ledger.${ext}`;
      document.body?.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      this.notify?.({
        tag: 'POS EXPORT',
        message: `Downloaded puregold13-ledger.${ext}`,
        tone: 'success',
      });
    } catch {
      this.notify?.({
        tag: 'POS EXPORT',
        message: 'Download blocked in this browser environment.',
        tone: 'warning',
      });
    }
  }

  _renderExportModal() {
    if (!this._container) return;
    const host = this._container.querySelector('[data-tx-modal-host]');
    if (!host) return;
    if (!this._exportOpen) {
      host.innerHTML = '';
      return;
    }
    const text = this._buildExportText();
    host.innerHTML = `
      <div class="hub-tx-modal-backdrop" data-export-backdrop="true" data-testid="tx-export-modal">
        <div class="hub-tx-modal" role="dialog" aria-modal="true" aria-label="Export Ledger Preview">
          <header class="hub-tx-modal-head">
            <div>
              <span class="hub-pos-kpi-label">PUREGOLD #13 // LEDGER EXPORT</span>
              <h3 style="margin:2px 0 0;font-family:'Archivo Black',sans-serif;font-size:17px;">EXPORT LEDGER PREVIEW</h3>
            </div>
            <button type="button" class="hub-tx-pill" data-action="close-export" data-testid="tx-export-close">✕ CLOSE</button>
          </header>

          <div class="hub-tx-modal-pills">
            <button
              type="button"
              class="hub-tx-pill${this._exportFormat === 'csv' ? ' is-active' : ''}"
              data-export-format="csv"
              data-testid="tx-export-csv"
            >CSV FORMAT</button>
            <button
              type="button"
              class="hub-tx-pill${this._exportFormat === 'json' ? ' is-active' : ''}"
              data-export-format="json"
              data-testid="tx-export-json"
            >JSON FORMAT</button>
          </div>

          <pre class="hub-tx-modal-pre" data-testid="tx-export-preview">${escapeHtml(text)}</pre>

          <footer class="hub-tx-modal-actions">
            <span class="hub-pos-kpi-label">${(this._data?.allFiltered || []).length} FILTERED ENTRIES</span>
            <div class="hub-tx-modal-pills">
              <button type="button" class="hub-tx-pill" data-action="copy-export" data-testid="tx-export-copy">COPY TEXT</button>
              <button type="button" class="hub-tx-export-btn" data-action="download-export" data-testid="tx-export-download">DOWNLOAD .${this._exportFormat.toUpperCase()}</button>
            </div>
          </footer>
        </div>
      </div>
    `;
  }

  unmount() {
    this._unmounted = true;
    this._loadToken += 1;
    if (typeof window !== 'undefined' && this._onKeyDown) {
      window.removeEventListener('keydown', this._onKeyDown, true);
    }
    if (this._container) {
      if (this._onClick) this._container.removeEventListener('click', this._onClick);
      if (this._onChange) this._container.removeEventListener('change', this._onChange);
      if (this._onInput) this._container.removeEventListener('input', this._onInput);
      this._container.innerHTML = '';
    }
    this._onClick = null;
    this._onChange = null;
    this._onInput = null;
    this._onKeyDown = null;
    this._container = null;
  }
}
