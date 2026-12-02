import { attachChartTooltips, renderLineAreaChart } from '../../shared/svgCharts.js';
import {
  escapeHtml,
  formatDate,
  formatDuration,
  formatNumber,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

const OPS_SWITCH_DEFINITIONS = [
  {
    key: 'doubleStampsActive',
    title: '2× Stamp Surge',
    code: 'PROMO-2X',
    desc: 'Doubles post-shift & daily directive Suki Stamp payouts branch-wide.',
    tone: 'warning',
    confirmEnable: 'Activate 2× Suki Stamp Surge? All post-shift and directive payouts will double immediately.',
    confirmDisable: 'Deactivate 2× Suki Stamp Surge and restore 1.0× baseline payout rate?',
  },
  {
    key: 'blackoutSurgeActive',
    title: 'Blackout Spawn Surge',
    code: 'HAZARD-B13',
    desc: 'Amplifies midnight wave spawn pressure and Weeping Mannequin anomaly rates.',
    tone: 'danger',
    confirmEnable: 'Enable Blackout Spawn Surge? Enemy spawn density and anomaly intensity will escalate across all floors.',
    confirmDisable: 'Stand down Blackout Spawn Surge and normalize aisle spawn cadence?',
  },
  {
    key: 'telemetryStreamActive',
    title: 'Telemetry Stream',
    code: 'POS-BUS',
    desc: 'Streams live shift receipts, weapon DPS samples, and anti-cheat anomaly triggers.',
    tone: 'warning',
    confirmEnable: 'Restore live POS Telemetry Stream for Branch #13?',
    confirmDisable: 'Pause Telemetry Stream? New shifts will not transmit live anti-cheat or KPI telemetry.',
  },
];

const SEVERITY_BADGE_CLASS = {
  CRITICAL: 'adm-pill adm-pill--danger adm-badge adm-badge--danger',
  WARN: 'adm-pill adm-pill--warn adm-badge adm-badge--amber',
  INFO: 'adm-pill adm-pill--info adm-badge adm-badge--info',
};

/**
 * Store #13 Operations Overview screen: KPI strip, 14-day Shift vs Termination
 * telemetry chart, Live Ops incident switches, and recent security audit feed.
 */
export class OperationsOverviewScreen {
  /**
   * @param {{ dataService: import('../../../data/dataService.js').GameDataService, navigate: (mod: string, params?: object) => void, openConfirm: (opts: object) => Promise<boolean>, notify: (opts: object) => void }} options
   */
  constructor({ dataService, navigate, openConfirm, notify }) {
    this.dataService = dataService;
    this.navigate = navigate;
    this.openConfirm = openConfirm;
    this.notify = notify;

    this.container = null;
    this._mounted = false;
    this._requestSeq = 0;
    this._cleanupTooltips = null;

    this._onClick = (event) => {
      const retryBtn = event.target.closest('[data-action="retry-load"], [data-action="reset-filters"]');
      if (retryBtn) {
        this.load();
        return;
      }

      const navBtn = event.target.closest('[data-nav-target]');
      if (navBtn) {
        const mod = navBtn.dataset.navTarget;
        const status = navBtn.dataset.navStatus;
        this.navigate?.(mod, status ? { status } : {});
        return;
      }

      const opsBtn = event.target.closest('[data-ops-key]');
      if (opsBtn && !opsBtn.disabled) {
        const key = opsBtn.dataset.opsKey;
        const nextVal = opsBtn.dataset.opsNext === 'true';
        this._handleToggleOps(key, nextVal);
      }
    };
  }

  mount(container) {
    this.container = container;
    this._mounted = true;
    this.container.addEventListener('click', this._onClick);
    this.load();
  }

  unmount() {
    this._mounted = false;
    this._requestSeq += 1;
    this._cleanupTooltips?.();
    this._cleanupTooltips = null;
    this.container?.removeEventListener('click', this._onClick);
    this.container = null;
  }

  async load() {
    if (!this.container) return;
    const reqId = ++this._requestSeq;
    this._cleanupTooltips?.();
    this._cleanupTooltips = null;
    if (shouldShowLoadingSpinner(this.dataService, 'overview')) {
      this.container.innerHTML = renderLoadingBlock('POLLING STORE #13 LIVE TELEMETRY...');
    }

    try {
      const data = await this.dataService.getAdminOverview();
      if (!this._mounted || reqId !== this._requestSeq || !this.container) return;

      const hasSeries = Array.isArray(data?.dailySeries) && data.dailySeries.length > 0;
      const hasAudit = Array.isArray(data?.recentAudit) && data.recentAudit.length > 0;
      const hasKpis = (data?.kpis?.shiftsToday || 0) > 0 || (data?.kpis?.activeClerks || 0) > 0;

      if (!hasSeries && !hasAudit && !hasKpis) {
        this.container.innerHTML = renderEmptyBlock({
          title: 'NO OPERATIONS TELEMETRY',
          subtitle: 'Branch #13 POS bus returned zero shift metrics or audit logs in the selected window.',
          actionLabel: 'Retry Telemetry',
          actionAttr: 'data-action="retry-load"',
        });
        return;
      }

      this._render(data);
    } catch (err) {
      if (!this._mounted || reqId !== this._requestSeq || !this.container) return;
      this.container.innerHTML = renderErrorBlock({
        title: 'OPS TELEMETRY INTERRUPTED',
        message: err?.message || 'Failed to read Puregold Branch #13 live telemetry.',
        retryLabel: 'Retry Connection',
        retryAttr: 'data-action="retry-load"',
      });
    }
  }

  async _handleToggleOps(key, nextVal) {
    const def = OPS_SWITCH_DEFINITIONS.find((item) => item.key === key);
    if (!def) return;

    const accepted = await this.openConfirm({
      title: `${nextVal ? 'ARM' : 'DISARM'} // ${def.title.toUpperCase()}`,
      message: nextVal ? def.confirmEnable : def.confirmDisable,
      confirmLabel: nextVal ? 'Activate Switch' : 'Deactivate Switch',
      cancelLabel: 'Cancel',
      tone: def.tone,
    });
    if (!accepted || !this._mounted) return;

    const res = await this.dataService.toggleOpsSetting(key, nextVal);
    if (!this._mounted) return;

    if (res?.ok) {
      this.notify({
        tag: 'LIVE OPS',
        message: `${def.title} ${nextVal ? 'ACTIVATED' : 'DISARMED'}.`,
        tone: nextVal && key === 'blackoutSurgeActive' ? 'warning' : 'success',
      });
      this.load();
    } else {
      this.notify({
        tag: 'LIVE OPS ERROR',
        message: `Unable to update ${def.title}.`,
        tone: 'danger',
      });
    }
  }

  _renderKpiStrip(kpis, dailySeries = []) {
    const delta = Number(kpis.shiftsDeltaPct) || 0;
    const deltaPrefix = delta >= 0 ? '+' : '';
    const flagged = Number(kpis.flaggedAccounts) || 0;
    const activeWep = Number(kpis.activeWeapons) || 0;
    const totalWep = Math.max(1, Number(kpis.totalWeapons) || 1);
    const armoryPct = Math.round((activeWep / totalWep) * 100);

    // Inline 14-day mini sparkline for Active Shifts Today bay
    const pts = (dailySeries || []).slice(-14).map((d) => Number(d.shifts) || 0);
    let sparkHtml = '';
    if (pts.length >= 2) {
      const minV = Math.min(...pts);
      const maxV = Math.max(minV + 1, ...pts);
      const coords = pts
        .map((v, i) => {
          const x = ((i / (pts.length - 1)) * 108 + 2).toFixed(1);
          const y = (22 - ((v - minV) / (maxV - minV)) * 18).toFixed(1);
          return `${x},${y}`;
        })
        .join(' ');
      sparkHtml = `
        <svg class="adm-mini-spark" viewBox="0 0 112 24" aria-hidden="true">
          <polyline fill="none" stroke="#a3e635" stroke-width="1.8" points="${coords}"/>
        </svg>
      `;
    }

    return `
      <section class="adm-telemetry-rack" aria-label="Live Operations KPIs" data-testid="adm-overview-kpis">
        <div class="adm-rack-header">
          <span class="adm-rack-title">BRANCH #13 TELEMETRY BUS // 6-BAY LIVE RACK</span>
          <div class="adm-rack-leds" aria-hidden="true">
            <span class="adm-led-pill"><i class="adm-led is-ok"></i>POS-BUS</span>
            <span class="adm-led-pill"><i class="adm-led ${flagged > 0 ? 'is-alert' : 'is-ok'}"></i>SEC-MON</span>
            <span class="adm-led-pill"><i class="adm-led is-ok"></i>CCTV-4</span>
          </div>
        </div>

        <div class="adm-kpi-grid adm-telemetry-bays">
          <article class="adm-kpi-card adm-kpi-card--accent">
            <span class="adm-kpi-label">ACTIVE SHIFTS TODAY</span>
            <div class="adm-kpi-row">
              <strong class="adm-kpi-value" data-testid="kpi-shifts-today">${formatNumber(kpis.shiftsToday)}</strong>
              ${sparkHtml}
            </div>
            <span class="adm-kpi-delta ${delta >= 0 ? 'is-up' : 'is-down'}">${deltaPrefix}${delta}% VS PREV DAY</span>
          </article>

          <article class="adm-kpi-card">
            <span class="adm-kpi-label">ACTIVE CLERKS</span>
            <strong class="adm-kpi-value" data-testid="kpi-active-clerks">${formatNumber(kpis.activeClerks)}</strong>
            <span class="adm-kpi-foot">CLEARED ROSTER</span>
          </article>

          <article class="adm-kpi-card ${flagged > 0 ? 'adm-kpi-card--danger' : ''}">
            <span class="adm-kpi-label">FLAGGED / SUSPENDED</span>
            <div class="adm-kpi-row">
              <strong class="adm-kpi-value" data-testid="kpi-flagged-alerts">${formatNumber(flagged)}</strong>
              <i class="adm-led ${flagged > 0 ? 'is-alert' : 'is-ok'}" aria-hidden="true"></i>
            </div>
            <button type="button" class="adm-link-btn" data-nav-target="players" data-nav-status="FLAGGED">
              INSPECT ALERTS →
            </button>
          </article>

          <article class="adm-kpi-card">
            <span class="adm-kpi-label">AVG SURVIVAL TIME</span>
            <strong class="adm-kpi-value" data-testid="kpi-avg-survival">${formatDuration(kpis.avgSurvivalSec)}</strong>
            <span class="adm-kpi-foot">BRANCH MEAN SHIFT</span>
          </article>

          <article class="adm-kpi-card adm-kpi-card--warn">
            <span class="adm-kpi-label">CIRCULATING STAMPS</span>
            <strong class="adm-kpi-value" data-testid="kpi-circulating-stamps">${formatNumber(kpis.stampsCirculating)} ★</strong>
            <button type="button" class="adm-link-btn" data-nav-target="economy">
              ECONOMY OPS →
            </button>
          </article>

          <article class="adm-kpi-card">
            <span class="adm-kpi-label">ACTIVE ARMORY</span>
            <strong class="adm-kpi-value" data-testid="kpi-active-armory">${formatNumber(kpis.activeWeapons)} / ${formatNumber(kpis.totalWeapons)}</strong>
            <div class="adm-bay-bar" aria-hidden="true"><i style="width:${armoryPct}%"></i></div>
            <button type="button" class="adm-link-btn" data-nav-target="weapons">
              MANAGE ARMORY →
            </button>
          </article>
        </div>
      </section>
    `;
  }

  _renderLiveOpsSwitches(liveOps = {}, economyConfig = {}) {
    const rows = OPS_SWITCH_DEFINITIONS.map((def) => {
      const isOn = Boolean(liveOps[def.key]);
      return `
        <div class="adm-switch-row ${isOn ? 'is-on' : ''}${def.key === 'blackoutSurgeActive' ? ' is-hazard' : ''}">
          <div class="adm-switch-copy">
            <div class="adm-switch-head">
              <span class="adm-badge adm-badge--muted">${def.code}</span>
              <strong class="adm-switch-title">${escapeHtml(def.title)}</strong>
              <span class="adm-badge ${isOn ? (def.key === 'blackoutSurgeActive' ? 'adm-badge--danger' : 'adm-badge--success') : 'adm-badge--muted'}">
                ${isOn ? 'ACTIVE' : 'OFFLINE'}
              </span>
            </div>
            <p class="adm-switch-desc">${escapeHtml(def.desc)}</p>
          </div>
          <button
            type="button"
            class="adm-switch-btn adm-rocker-switch ${isOn ? 'is-on' : ''}"
            data-ops-key="${def.key}"
            data-ops-next="${isOn ? 'false' : 'true'}"
            data-testid="adm-ops-toggle-${def.key}"
            aria-pressed="${isOn ? 'true' : 'false'}"
          >
            <span class="adm-rocker-track" aria-hidden="true">
              <span class="adm-rocker-pip">ON</span>
              <span class="adm-rocker-pip">OFF</span>
              <span class="adm-rocker-thumb"></span>
            </span>
            <span class="adm-switch-state">${isOn ? 'DISABLE' : 'ENABLE'}</span>
          </button>
        </div>
      `;
    }).join('');

    return `
      <section class="adm-panel" aria-label="Live Ops Incident and Security Switches">
        <header class="adm-panel-head">
          <div>
            <span class="adm-panel-kicker">BRANCH #13 DIRECTIVES</span>
            <h2 class="adm-panel-title">LIVE OPS &amp; INCIDENT SWITCHES</h2>
          </div>
          <span class="adm-badge adm-badge--amber">RATE ${Number(economyConfig.stampMultiplier || 1).toFixed(1)}×</span>
        </header>
        <div class="adm-panel-body">
          <div class="adm-switch-list">
            ${rows}
          </div>
        </div>
      </section>
    `;
  }

  _renderAuditFeed(recentAudit = []) {
    const rowsHtml =
      recentAudit.length === 0
        ? '<p class="adm-empty-inline">No recent security audit entries recorded.</p>'
        : recentAudit
            .map((entry) => {
              const sevClass = SEVERITY_BADGE_CLASS[entry.severity] || 'adm-badge adm-badge--info';
              return `
                <article class="adm-feed-item" data-testid="adm-overview-audit-row">
                  <div class="adm-feed-meta">
                    <span class="${sevClass}">${escapeHtml(entry.severity || 'INFO')}</span>
                    <span class="adm-feed-code">${escapeHtml(entry.id)}</span>
                    <span class="adm-feed-action">${escapeHtml(entry.action)}</span>
                    <span class="adm-feed-actor">${escapeHtml(entry.actor)}</span>
                    <span class="adm-feed-time">${formatDate(entry.timestamp)}</span>
                  </div>
                  <p class="adm-feed-summary">${escapeHtml(entry.summary)}</p>
                </article>
              `;
            })
            .join('');

    return `
      <section class="adm-panel" aria-label="Recent Security Audit Feed">
        <header class="adm-panel-head">
          <div>
            <span class="adm-panel-kicker">COMPLIANCE &amp; DIFF LEDGER</span>
            <h2 class="adm-panel-title">RECENT SECURITY AUDIT FEED</h2>
          </div>
          <button
            type="button"
            class="adm-btn adm-btn--ghost adm-btn--sm"
            data-nav-target="audit"
            data-testid="adm-full-audit-link"
          >FULL AUDIT LOG →</button>
        </header>
        <div class="adm-panel-body">
          <div class="adm-feed-list">
            ${rowsHtml}
          </div>
        </div>
      </section>
    `;
  }

  _render(data) {
    if (!this.container) return;
    const kpis = data.kpis || {};
    const dailySeries = data.dailySeries || [];
    const total14dShifts = dailySeries.reduce((sum, d) => sum + (Number(d.shifts) || 0), 0);
    const total14dDeaths = dailySeries.reduce((sum, d) => sum + (Number(d.deaths) || 0), 0);

    const chartHtml = renderLineAreaChart({
      data: dailySeries,
      labelKey: 'day',
      series: [
        { key: 'shifts', name: 'Shifts', color: '#facc15' },
        { key: 'deaths', name: 'Terminations', color: '#dc2626' },
      ],
      height: 220,
      width: 580,
    });

    this.container.innerHTML = `
      <section class="adm-module adm-screen adm-overview" data-screen="adm-overview" data-testid="admin-overview-screen">
        <header class="adm-module-head adm-screen-head">
          <div>
            <span class="adm-module-kicker adm-screen-kicker">MODULE 01 // REAL-TIME COMMAND</span>
            <h2 class="adm-module-title adm-screen-title">OPERATIONS OVERVIEW</h2>
          </div>
          <div class="adm-head-meta adm-head-actions">
            <button type="button" class="adm-btn adm-btn--ghost adm-btn--sm" data-action="retry-load">
              ↻ REFRESH TELEMETRY
            </button>
          </div>
        </header>

        ${this._renderKpiStrip(kpis, dailySeries)}

        <div class="adm-grid-2">
          <section class="adm-panel" aria-label="Shifts vs Terminations Trend">
            <header class="adm-panel-head">
              <div>
                <span class="adm-panel-kicker">14-DAY WINDOW</span>
                <h2 class="adm-panel-title">SHIFTS VS TERMINATIONS</h2>
              </div>
              <div class="adm-panel-stats">
                <span class="adm-badge adm-badge--amber">${formatNumber(total14dShifts)} SHIFTS</span>
                <span class="adm-badge adm-badge--danger">${formatNumber(total14dDeaths)} TERM</span>
              </div>
            </header>
            <div class="adm-panel-body">
              ${chartHtml}
            </div>
          </section>

          ${this._renderLiveOpsSwitches(data.liveOps, data.economyConfig)}
        </div>

        ${this._renderAuditFeed(data.recentAudit)}
      </section>
    `;

    this._cleanupTooltips?.();
    this._cleanupTooltips = attachChartTooltips(this.container);
  }
}
