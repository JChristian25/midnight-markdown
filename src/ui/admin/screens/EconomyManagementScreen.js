import {
  attachChartTooltips,
  renderDonutChart,
  renderLineAreaChart,
} from '../../shared/svgCharts.js';
import {
  escapeHtml,
  formatDate,
  formatNumber,
  openConfirmModal,
  pushToast,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

/**
 * Admin Module 6: Suki Stamp & Credit Economy Telemetry,
 * Live POS Tuning Console, and Global Transaction Monitor.
 */
export class EconomyManagementScreen {
  constructor({ dataService, navigate, openConfirm, notify, bus, runState } = {}) {
    this.dataService = dataService;
    this.navigate = navigate || (() => {});
    this.openConfirm = openConfirm;
    this.notify = notify;
    this.bus = bus;
    this.runState = runState;

    this._data = null;
    this._loadToken = 0;
    this._detachTooltips = null;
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

  mount(container) {
    this.container = container;
    this._mounted = true;
    this._bindEvents();
    this._load();
  }

  unmount() {
    this._mounted = false;
    this._detachTooltips?.();
    this._detachTooltips = null;
    if (this.container) {
      this.container.removeEventListener('click', this._onClick);
      this.container.removeEventListener('submit', this._onSubmit);
      this.container.removeEventListener('input', this._onInput);
      this.container.innerHTML = '';
    }
    this.container = null;
  }

  _bindEvents() {
    this._onClick = async (ev) => {
      const actionEl = ev.target.closest('[data-action]');
      if (!actionEl) return;
      const action = actionEl.dataset.action;

      if (action === 'retry-load' || action === 'reset-filters') {
        this._load();
        return;
      }

      if (action === 'reset-economy') {
        await this._handleResetConfig();
      }
    };

    this._onSubmit = async (ev) => {
      const form = ev.target.closest('[data-adm-economy-form]');
      if (!form) return;
      ev.preventDefault();
      await this._handleSaveConfig(form);
    };

    this._onInput = (ev) => {
      const el = ev.target;
      if (!el?.dataset?.multOut) return;
      const out = this.container?.querySelector(`[data-mult-display="${el.dataset.multOut}"]`);
      if (out) {
        const val = Number(el.value);
        out.textContent = Number.isFinite(val) ? `${val.toFixed(2)}×` : '1.00×';
      }
    };

    this.container.addEventListener('click', this._onClick);
    this.container.addEventListener('submit', this._onSubmit);
    this.container.addEventListener('input', this._onInput);
  }

  async _load() {
    const token = ++this._loadToken;
    this._detachTooltips?.();
    this._detachTooltips = null;
    if (this.container && shouldShowLoadingSpinner(this.dataService, 'economy')) {
      this.container.innerHTML = renderLoadingBlock('SYNCING POS ECONOMY TELEMETRY...');
    }

    try {
      const data = await this.dataService.adminGetEconomy();
      if (!this._mounted || token !== this._loadToken) return;
      this._data = data;
      this._render();
    } catch (err) {
      if (!this._mounted || token !== this._loadToken) return;
      if (this.container) {
        this.container.innerHTML = renderErrorBlock({
          title: 'ECONOMY TELEMETRY UNREACHABLE',
          message: err?.message || 'Unable to load Branch #13 Stamp mint/burn ledger.',
        });
      }
    }
  }

  _render() {
    if (!this.container || !this._data) return;
    const {
      config = {},
      dailySeries = [],
      metrics = {},
      sourcesSinks = [],
      recentTransactions = [],
    } = this._data;

    if (
      dailySeries.length === 0 &&
      sourcesSinks.length === 0 &&
      recentTransactions.length === 0
    ) {
      this.container.innerHTML = renderEmptyBlock({
        title: 'NO ECONOMY TELEMETRY AVAILABLE',
        subtitle: 'Mint/burn flows and transaction tape returned empty for the active window.',
        actionLabel: 'Reload Economy Snapshot',
      });
      return;
    }

    const netFlow = Number(metrics.netInflation14d || 0);
    const sinkRatio = Number(metrics.sinkRatioPct || 0);
    const netSign = netFlow >= 0 ? '+' : '';
    const sinkTone = sinkRatio >= 70 && sinkRatio <= 95 ? 'ok' : 'warn';

    const txRowsHtml =
      recentTransactions.length === 0
        ? '<tr><td colspan="6" class="adm-mini-empty">No recent POS transactions.</td></tr>'
        : recentTransactions
            .map((tx) => {
              const isPos = Number(tx.amount) >= 0;
              const unit = tx.currency === 'CREDITS' ? 'cr' : '★';
              return `
                <tr data-testid="econ-tx-${escapeHtml(tx.id)}">
                  <td><span class="adm-code-tag">${escapeHtml(tx.id)}</span></td>
                  <td><span class="adm-mono">${escapeHtml(tx.playerId)}</span></td>
                  <td><span class="adm-pill adm-pill--muted">${escapeHtml(tx.type)}</span></td>
                  <td class="adm-num ${isPos ? 'adm-val-pos' : 'adm-val-neg'}">${isPos ? '+' : ''}${formatNumber(tx.amount)} ${unit}</td>
                  <td class="adm-num">${formatNumber(tx.balanceAfter)}</td>
                  <td>
                    <div class="adm-tx-label">${escapeHtml(tx.label)}</div>
                    <div class="adm-cell-sub">${formatDate(tx.createdAt)}</div>
                  </td>
                </tr>
              `;
            })
            .join('');

    this.container.innerHTML = `
      <section class="adm-module adm-economy" data-testid="admin-economy-screen">
        <header class="adm-module-head">
          <div>
            <span class="adm-module-kicker">MODULE 06 // TREASURY &amp; LIVE RATES</span>
            <h2 class="adm-module-title">ECONOMY &amp; STAMP FLOW CONTROL</h2>
            <p class="adm-module-sub">Monitor 14-day Suki Stamp mint/burn velocity and tune live Roulette &amp; chest drop multipliers.</p>
          </div>
          <div class="adm-head-meta">
            ${
              config.doubleStampsEvent
                ? '<span class="adm-pill adm-pill--warn">2× STAMP EVENT LIVE</span>'
                : '<span class="adm-pill adm-pill--muted">STANDARD RATE</span>'
            }
            ${
              config.maintenanceBanner
                ? `<span class="adm-pill adm-pill--danger">BANNER ACTIVE</span>`
                : ''
            }
          </div>
        </header>

        <div class="adm-kpi-band" data-testid="economy-kpi-band">
          <div class="adm-kpi">
            <span class="adm-kpi-label">14D MINTED ★</span>
            <strong class="adm-kpi-val adm-val-pos">${formatNumber(metrics.totalMinted14d)} ★</strong>
            <span class="adm-kpi-foot">Shift payouts, bosses &amp; claims</span>
          </div>
          <div class="adm-kpi">
            <span class="adm-kpi-label">14D BURNED ★</span>
            <strong class="adm-kpi-val adm-val-neg">${formatNumber(metrics.totalBurned14d)} ★</strong>
            <span class="adm-kpi-foot">Permanent upgrades &amp; clawbacks</span>
          </div>
          <div class="adm-kpi">
            <span class="adm-kpi-label">NET FLOW (14D)</span>
            <strong class="adm-kpi-val ${netFlow >= 0 ? 'adm-val-warn' : 'adm-val-pos'}">${netSign}${formatNumber(netFlow)} ★</strong>
            <span class="adm-kpi-foot">Minted minus burned supply</span>
          </div>
          <div class="adm-kpi">
            <span class="adm-kpi-label">SINK RATIO</span>
            <strong class="adm-kpi-val adm-val-${sinkTone}">${sinkRatio}%</strong>
            <span class="adm-kpi-foot">Target corridor: 70% – 90%</span>
          </div>
          <div class="adm-kpi">
            <span class="adm-kpi-label">CIRCULATING SUPPLY</span>
            <strong class="adm-kpi-val">${formatNumber(metrics.circulatingSupply)} ★</strong>
            <span class="adm-kpi-foot">Held across active clerk wallets</span>
          </div>
        </div>

        <div class="adm-charts-grid">
          <article class="adm-panel" data-testid="economy-flow-chart">
            <header class="adm-panel-head">
              <div>
                <span class="adm-panel-kicker">14-DAY LEDGER VELOCITY</span>
                <h3 class="adm-panel-title">STAMPS MINTED VS BURNED (14D)</h3>
              </div>
              <span class="adm-pill adm-pill--muted">${dailySeries.length} DAYS</span>
            </header>
            ${renderLineAreaChart({
              data: dailySeries,
              labelKey: 'day',
              series: [
                { key: 'minted', name: 'Minted ★', color: '#a3e635' },
                { key: 'burned', name: 'Burned ★', color: '#dc2626' },
              ],
              height: 220,
              width: 560,
              valueSuffix: ' ★',
            })}
          </article>

          <article class="adm-panel" data-testid="economy-donut-chart">
            <header class="adm-panel-head">
              <div>
                <span class="adm-panel-kicker">SUPPLY COMPOSITION</span>
                <h3 class="adm-panel-title">SOURCES VS SINKS BREAKDOWN</h3>
              </div>
              <span class="adm-pill adm-pill--muted">ALL CHANNELS</span>
            </header>
            ${renderDonutChart({
              data: sourcesSinks,
              centerLabel: 'STAMPS',
              size: 184,
            })}
          </article>
        </div>

        <article class="adm-panel adm-tuning-panel" data-testid="economy-tuning-console">
          <header class="adm-panel-head">
            <div>
              <span class="adm-panel-kicker">LIVE POS CONFIGURATION</span>
              <h3 class="adm-panel-title">LIVE ECONOMY TUNING CONSOLE</h3>
            </div>
            <span class="adm-hint-text">Writes directly to Branch #13 config &amp; posts FINANCE_LIM audit entry</span>
          </header>

          <form class="adm-tuning-form" data-adm-economy-form>
            <div class="adm-tuning-grid">
              <label class="adm-field">
                <span class="adm-label">MANUAL SPIN COST (CR)</span>
                <input
                  class="adm-input"
                  type="number"
                  name="manualSpinCost"
                  min="10"
                  max="120"
                  step="1"
                  value="${escapeHtml(config.manualSpinCost ?? 40)}"
                  data-testid="econ-spin-cost"
                />
                <small class="adm-field-help">Bounds: 10 – 120 Suki cr (Default 40)</small>
              </label>

              <label class="adm-field">
                <span class="adm-label">ROULETTE REROLL COST (CR)</span>
                <input
                  class="adm-input"
                  type="number"
                  name="rerollCost"
                  min="5"
                  max="80"
                  step="1"
                  value="${escapeHtml(config.rerollCost ?? 15)}"
                  data-testid="econ-reroll-cost"
                />
                <small class="adm-field-help">Bounds: 5 – 80 Suki cr (Default 15)</small>
              </label>

              <label class="adm-field">
                <span class="adm-label">
                  STAMP MULTIPLIER
                  <strong class="adm-mult-readout" data-mult-display="stamp">${Number(config.stampMultiplier ?? 1).toFixed(2)}×</strong>
                </span>
                <input
                  class="adm-input"
                  type="number"
                  name="stampMultiplier"
                  min="0.5"
                  max="3.0"
                  step="0.05"
                  value="${escapeHtml(config.stampMultiplier ?? 1)}"
                  data-mult-out="stamp"
                  data-testid="econ-stamp-mult"
                />
                <small class="adm-field-help">Range: 0.5× – 3.0× shift &amp; medal payouts</small>
              </label>

              <label class="adm-field">
                <span class="adm-label">
                  DAILY BONUS MULTIPLIER
                  <strong class="adm-mult-readout" data-mult-display="daily">${Number(config.dailyBonusMultiplier ?? 1).toFixed(2)}×</strong>
                </span>
                <input
                  class="adm-input"
                  type="number"
                  name="dailyBonusMultiplier"
                  min="0.5"
                  max="3.0"
                  step="0.05"
                  value="${escapeHtml(config.dailyBonusMultiplier ?? 1)}"
                  data-mult-out="daily"
                  data-testid="econ-daily-mult"
                />
                <small class="adm-field-help">Range: 0.5× – 3.0× Mirror directive rewards</small>
              </label>

              <label class="adm-field">
                <span class="adm-label">
                  CHEST DROP MULTIPLIER
                  <strong class="adm-mult-readout" data-mult-display="chest">${Number(config.chestDropMultiplier ?? 1).toFixed(2)}×</strong>
                </span>
                <input
                  class="adm-input"
                  type="number"
                  name="chestDropMultiplier"
                  min="0.5"
                  max="3.0"
                  step="0.05"
                  value="${escapeHtml(config.chestDropMultiplier ?? 1)}"
                  data-mult-out="chest"
                  data-testid="econ-chest-mult"
                />
                <small class="adm-field-help">Range: 0.5× – 3.0× Supply &amp; Jackpot frequency</small>
              </label>

              <label class="adm-field adm-field--span2">
                <span class="adm-label">MAINTENANCE / STORE PA BANNER</span>
                <input
                  class="adm-input"
                  type="text"
                  name="maintenanceBanner"
                  maxlength="120"
                  value="${escapeHtml(config.maintenanceBanner || '')}"
                  placeholder="Optional storewide notice (e.g. DOUBLE STAMPS UNTIL 06:00 AM)"
                  data-testid="econ-banner-input"
                />
                <small class="adm-field-help">Max 120 characters; leave blank to clear broadcast</small>
              </label>
            </div>

            <div class="adm-tuning-actions">
              <button type="button" class="adm-btn adm-btn--ghost" data-action="reset-economy" data-testid="econ-reset-btn">RESET DEFAULTS</button>
              <button type="submit" class="adm-btn adm-btn--primary" data-testid="econ-save-btn">SAVE TUNING</button>
            </div>
          </form>
        </article>

        <article class="adm-panel" data-testid="economy-tx-monitor">
          <header class="adm-panel-head">
            <div>
              <span class="adm-panel-kicker">LIVE THERMAL REGISTER FEED</span>
              <h3 class="adm-panel-title">GLOBAL POS TRANSACTION MONITOR</h3>
            </div>
            <span class="adm-pill adm-pill--muted">LATEST ${recentTransactions.length}</span>
          </header>
          <div class="adm-table-wrap">
            <table class="adm-table adm-table--compact">
              <thead>
                <tr>
                  <th>TX ID</th>
                  <th>CLERK ID</th>
                  <th>TYPE</th>
                  <th class="adm-num">DELTA</th>
                  <th class="adm-num">BAL AFTER</th>
                  <th>MEMO &amp; TIMESTAMP</th>
                </tr>
              </thead>
              <tbody>
                ${txRowsHtml}
              </tbody>
            </table>
          </div>
        </article>
      </section>
    `;

    this._detachTooltips = attachChartTooltips(this.container);
  }

  async _handleSaveConfig(form) {
    const fd = new FormData(form);
    const patch = {
      manualSpinCost: Number(fd.get('manualSpinCost')),
      rerollCost: Number(fd.get('rerollCost')),
      stampMultiplier: Number(fd.get('stampMultiplier')),
      dailyBonusMultiplier: Number(fd.get('dailyBonusMultiplier')),
      chestDropMultiplier: Number(fd.get('chestDropMultiplier')),
      maintenanceBanner: String(fd.get('maintenanceBanner') || ''),
    };

    const ok = await this._confirm({
      title: 'APPLY LIVE ECONOMY TUNING?',
      message: `Commit Spin=${patch.manualSpinCost} cr, Reroll=${patch.rerollCost} cr, StampMult=${patch.stampMultiplier.toFixed(2)}×, DailyMult=${patch.dailyBonusMultiplier.toFixed(2)}×, ChestMult=${patch.chestDropMultiplier.toFixed(2)}× to Store #13 POS config?`,
      confirmLabel: 'Save Tuning',
      cancelLabel: 'Cancel',
      tone: 'warning',
    });
    if (!ok) return;

    const res = await this.dataService.adminUpdateEconomyConfig(patch);
    if (!res?.ok) {
      this._toast({ tag: 'ECONOMY', message: 'Failed to save economy tuning.', tone: 'danger' });
      return;
    }

    this._toast({
      tag: 'ECONOMY LIVE',
      message: `Saved tuning: Spin ${res.config.manualSpinCost} cr · Stamp ${res.config.stampMultiplier}×`,
      tone: 'success',
    });
    await this._load();
  }

  async _handleResetConfig() {
    const ok = await this._confirm({
      title: 'RESET ECONOMY DEFAULTS?',
      message: 'Restore Spin (40 cr), Reroll (15 cr), multipliers (1.0×), and clear the maintenance banner?',
      confirmLabel: 'Reset Defaults',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!ok) return;

    const res = await this.dataService.adminResetEconomyConfig();
    if (!res?.ok) {
      this._toast({ tag: 'ECONOMY', message: 'Failed to reset defaults.', tone: 'danger' });
      return;
    }

    this._toast({
      tag: 'DEFAULTS RESTORED',
      message: 'Puregold Branch #13 economy rates returned to baseline.',
      tone: 'info',
    });
    await this._load();
  }
}
