import { STORE_FLOORS, STORE_FLOOR_ORDER } from '../../../config/catalog.js';
import { DATA_STATES } from '../../../data/contracts.js';
import {
  attachChartTooltips,
  renderDonutChart,
  renderHorizontalBarChart,
  renderLineAreaChart,
} from '../../shared/svgCharts.js';
import {
  escapeHtml,
  formatDuration,
  formatNumber,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

const SCOPE = 'analytics';
const RANGES = [
  { id: 'all', label: 'ALL SHIFTS' },
  { id: 'last10', label: 'LAST 10' },
  { id: 'last5', label: 'LAST 5' },
];

const WEAPON_COLORS = ['#facc15', '#dc2626', '#38bdf8', '#a3e635', '#eae4d2'];

/**
 * Editorial asymmetric telemetry studio presenting shift survival, peak DPS trends,
 * weapon output comparisons, disposal mix, and store wing penetration.
 */
export class AnalyticsScreen {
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

    this._range = 'all';
    this._floorId = 'all';
    this._data = null;

    this._tooltipCleanup = null;
    this._onClick = null;
    this._onChange = null;
  }

  async mount(container, params = {}) {
    if (!container) return;
    this._container = container;
    this._unmounted = false;
    this._hasFrame = false;

    if (params?.range) this._range = params.range;
    if (params?.floorId) this._floorId = params.floorId;

    this._bindEvents();
    await this._load({ showLoading: true });
  }

  _bindEvents() {
    if (!this._container) return;

    this._onClick = (ev) => {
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
        this._range = 'all';
        this._floorId = 'all';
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

      const rangeBtn = ev.target.closest('[data-analytics-range]');
      if (rangeBtn) {
        const nextRange = rangeBtn.dataset.analyticsRange;
        if (nextRange && nextRange !== this._range) {
          this._range = nextRange;
          this._syncControls();
          this._load({ showLoading: false });
        }
      }
    };

    this._onChange = (ev) => {
      const floorSel = ev.target.closest('[data-analytics-floor]');
      if (!floorSel) return;
      this._floorId = floorSel.value || 'all';
      this._load({ showLoading: false });
    };

    this._container.addEventListener('click', this._onClick);
    this._container.addEventListener('change', this._onChange);
  }

  _syncControls() {
    if (!this._container) return;
    for (const btn of this._container.querySelectorAll('[data-analytics-range]')) {
      btn.classList.toggle('is-active', btn.dataset.analyticsRange === this._range);
    }
    const sel = this._container.querySelector('[data-analytics-floor]');
    if (sel && sel.value !== this._floorId) {
      sel.value = this._floorId;
    }
  }

  async _load({ showLoading = false } = {}) {
    if (!this._container || this._unmounted) return;
    const token = ++this._loadToken;
    const isSimLoading =
      this.dataService?.getSimulatedState?.(SCOPE) === DATA_STATES.LOADING;

    if (shouldShowLoadingSpinner(this.dataService, SCOPE) && (showLoading || !this._hasFrame || isSimLoading)) {
      this._tooltipCleanup?.();
      this._tooltipCleanup = null;
      this._container.innerHTML = renderLoadingBlock(
        'COMPILING SHIFT TELEMETRY STUDIO...'
      );
      this._hasFrame = false;
    }

    try {
      const result = await this.dataService.getPlayerAnalytics({
        range: this._range,
        floorId: this._floorId,
      });
      if (this._unmounted || token !== this._loadToken || !this._container) return;

      this._data = result;
      if (!this._hasFrame) {
        this._renderFrame();
      }
      this._renderStudio();
    } catch (err) {
      if (this._unmounted || token !== this._loadToken || !this._container) return;
      this._tooltipCleanup?.();
      this._tooltipCleanup = null;
      this._hasFrame = false;
      this._container.innerHTML = renderErrorBlock({
        title: 'TELEMETRY STUDIO OFFLINE',
        message: err?.message || 'Unable to compute clerk shift telemetry.',
      });
    }
  }

  _renderFrame() {
    if (!this._container) return;

    const rangeBtns = RANGES.map(
      (r) => `
        <button
          type="button"
          class="hub-analytics-pill${this._range === r.id ? ' is-active' : ''}"
          data-analytics-range="${r.id}"
          data-testid="analytics-range-${r.id}"
        >${escapeHtml(r.label)}</button>
      `
    ).join('');

    const floorOpts = [
      `<option value="all"${this._floorId === 'all' ? ' selected' : ''}>FLOOR WING: ALL FLOORS</option>`,
      ...STORE_FLOOR_ORDER.map((fid) => {
        const f = STORE_FLOORS[fid];
        return `<option value="${escapeHtml(fid)}"${this._floorId === fid ? ' selected' : ''}>${escapeHtml(f.code)} · ${escapeHtml(f.name)}</option>`;
      }),
    ].join('');

    this._container.innerHTML = `
      <section class="hub-analytics" data-testid="analytics-screen">
        <header class="hub-analytics-bar">
          <div class="hub-analytics-title-group">
            <span class="hub-analytics-kicker">PUREGOLD #13 // PERSONAL TELEMETRY STUDIO</span>
            <h2 class="hub-analytics-heading">SHIFT PERFORMANCE ANALYTICS</h2>
          </div>

          <div class="hub-analytics-controls">
            <div class="hub-analytics-pills" role="group" aria-label="Window Range">
              ${rangeBtns}
            </div>
            <select
              class="hub-analytics-select"
              data-analytics-floor
              data-testid="analytics-floor-filter"
              aria-label="Filter by Puregold Floor Wing"
            >
              ${floorOpts}
            </select>
          </div>
        </header>

        <div data-analytics-body></div>
      </section>
    `;
    this._hasFrame = true;
  }

  _renderStudio() {
    if (!this._container) return;
    const bodyEl = this._container.querySelector('[data-analytics-body]');
    if (!bodyEl) return;

    const data = this._data || {};
    const kpis = data.kpis || {
      totalRuns: 0,
      avgSurvivalSec: 0,
      avgDps: 0,
      totalKills: 0,
      relicRatePct: 0,
    };
    const survivalSeries = Array.isArray(data.survivalSeries) ? data.survivalSeries : [];
    const weaponPerf = Array.isArray(data.weaponPerformance) ? data.weaponPerformance : [];
    const killDist = Array.isArray(data.killDistribution) ? data.killDistribution : [];
    const floorStats = Array.isArray(data.floorStats) ? data.floorStats : [];

    if (kpis.totalRuns === 0 && survivalSeries.length === 0) {
      this._tooltipCleanup?.();
      this._tooltipCleanup = null;
      bodyEl.innerHTML = renderEmptyBlock({
        title: 'NO TELEMETRY IN WINDOW',
        subtitle:
          'Adjust window or floor wing filters, or complete a midnight shift to record telemetry.',
        actionLabel: 'Reset Filters',
        actionAttr: 'data-action="reset-filters"',
      });
      return;
    }

    const weaponChartData = weaponPerf.map((w, idx) => ({
      ...w,
      color: WEAPON_COLORS[idx % WEAPON_COLORS.length],
    }));

    const maxVisits = Math.max(1, ...floorStats.map((f) => Number(f.visits) || 0));
    const floorRowsHtml =
      floorStats.length > 0
        ? floorStats
            .map((f) => {
              const pct = Math.round(((Number(f.visits) || 0) / maxVisits) * 100);
              const tip = `${f.code} ${f.name}: ${f.visits} shifts · Avg ${formatDuration(f.avgSec)}`;
              return `
                <div class="hub-floor-pen-row mm-chart-point" tabindex="0" data-tooltip="${escapeHtml(tip)}">
                  <div class="hub-floor-pen-top">
                    <span class="hub-floor-pen-name">
                      <span class="hub-floor-code-badge">${escapeHtml(f.code)}</span>
                      <span>${escapeHtml(f.name)}</span>
                    </span>
                    <span class="hub-floor-pen-metrics">${f.visits} visits · ${formatDuration(f.avgSec)}</span>
                  </div>
                  <div class="hub-floor-pen-track">
                    <div class="hub-floor-pen-fill" style="width:${pct}%"></div>
                  </div>
                </div>
              `;
            })
            .join('')
        : '<div class="mm-chart-empty">No floor wing visits recorded.</div>';

    bodyEl.innerHTML = `
      <div class="hub-telemetry-strip" data-testid="analytics-kpi-strip">
        <div class="hub-telemetry-stat">
          <span class="hub-telemetry-label">SHIFTS</span>
          <strong class="hub-telemetry-val">${formatNumber(kpis.totalRuns)}</strong>
        </div>
        <div class="hub-telemetry-stat hub-telemetry-stat--accent">
          <span class="hub-telemetry-label">AVG SURVIVAL</span>
          <strong class="hub-telemetry-val">${formatDuration(kpis.avgSurvivalSec)}</strong>
        </div>
        <div class="hub-telemetry-stat">
          <span class="hub-telemetry-label">PEAK AVG DPS</span>
          <strong class="hub-telemetry-val">${formatNumber(kpis.avgDps)}/s</strong>
        </div>
        <div class="hub-telemetry-stat">
          <span class="hub-telemetry-label">TOTAL CLEARED</span>
          <strong class="hub-telemetry-val">${formatNumber(kpis.totalKills)}</strong>
        </div>
        <div class="hub-telemetry-stat hub-telemetry-stat--accent">
          <span class="hub-telemetry-label">RELIC AWAKENING %</span>
          <strong class="hub-telemetry-val">${kpis.relicRatePct}%</strong>
        </div>
      </div>

      <article class="hub-analytics-panel hub-analytics-panel--primary" data-testid="analytics-trend-panel" style="margin-top:14px;">
        <header class="hub-analytics-panel-head">
          <h3 class="hub-analytics-panel-title">SURVIVAL TIME &amp; PEAK DPS PROGRESSION</h3>
          <span class="hub-analytics-panel-sub">CHRONOLOGICAL SHIFT TELEMETRY</span>
        </header>
        ${renderLineAreaChart({
          data: survivalSeries,
          labelKey: 'label',
          series: [
            { key: 'survivalSec', name: 'Survival (s)', color: '#facc15' },
            { key: 'peakDps', name: 'Peak DPS', color: '#dc2626' },
          ],
          height: 220,
          width: 680,
        })}
      </article>

      <div class="hub-analytics-bottom-grid" style="margin-top:14px;">
        <article class="hub-analytics-panel" data-testid="analytics-weapons-panel">
          <header class="hub-analytics-panel-head">
            <h3 class="hub-analytics-panel-title">WEAPON DAMAGE OUTPUT COMPARISON</h3>
            <span class="hub-analytics-panel-sub">AVG DMG / SHIFT</span>
          </header>
          ${renderHorizontalBarChart({
            data: weaponChartData,
            labelKey: 'label',
            valueKey: 'avgDamage',
            color: '#facc15',
            valueSuffix: ' dmg',
            width: 480,
          })}
        </article>

        <article class="hub-analytics-panel" data-testid="analytics-kills-panel">
          <header class="hub-analytics-panel-head">
            <h3 class="hub-analytics-panel-title">TARGET DISPOSAL MIX</h3>
            <span class="hub-analytics-panel-sub">CLASS BREAKDOWN</span>
          </header>
          ${renderDonutChart({
            data: killDist,
            centerLabel: 'KILLS',
            size: 184,
          })}
        </article>

        <article class="hub-analytics-panel" data-testid="analytics-floors-panel">
          <header class="hub-analytics-panel-head">
            <h3 class="hub-analytics-panel-title">STORE WING PENETRATION</h3>
            <span class="hub-analytics-panel-sub">VISITS &amp; AVG STAY</span>
          </header>
          <div class="hub-floor-pen-list">${floorRowsHtml}</div>
        </article>
      </div>
    `;

    this._tooltipCleanup?.();
    this._tooltipCleanup = attachChartTooltips(this._container);
  }

  unmount() {
    this._unmounted = true;
    this._loadToken += 1;
    this._tooltipCleanup?.();
    this._tooltipCleanup = null;

    if (this._container) {
      if (this._onClick) this._container.removeEventListener('click', this._onClick);
      if (this._onChange) this._container.removeEventListener('change', this._onChange);
      this._container.innerHTML = '';
    }
    this._onClick = null;
    this._onChange = null;
    this._container = null;
  }
}
