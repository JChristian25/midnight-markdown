import {
  attachChartTooltips,
  renderHorizontalBarChart,
  renderScatterChart,
} from '../../shared/svgCharts.js';
import {
  escapeHtml,
  formatNumber,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

function classifyWeaponPoint(point) {
  if (!point.enabled) return { label: 'DISABLED', tone: 'muted' };
  if (point.y >= 67 && point.x >= 20) return { label: 'META DOMINANT', tone: 'danger' };
  if (point.y >= 67) return { label: 'NICHE OVERPERFORMER', tone: 'warn' };
  if (point.y <= 58) return { label: 'UNDERPERFORMING', tone: 'info' };
  return { label: 'IN CORRIDOR', tone: 'ok' };
}

/**
 * Admin Module 7: Weapon Power Quadrant Scatter Plot, Store Wing Mortality Funnel,
 * and Enemy Lethality Watchlist with one-click deep-linking into Weapon/Enemy CRUD drawers.
 */
export class BalancingAnalyticsScreen {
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
      this.container.removeEventListener('keydown', this._onKeyDown);
      this.container.innerHTML = '';
    }
    this.container = null;
  }

  _bindEvents() {
    this._onClick = (ev) => {
      const target = ev.target;

      const retry = target.closest('[data-action="retry-load"], [data-action="reset-filters"]');
      if (retry) {
        this._load();
        return;
      }

      const weaponNode = target.closest('[data-action="inspect-balance-weapon"], [data-action="tune-weapon"]');
      if (weaponNode?.dataset?.weaponId) {
        this.navigate('weapons', { editId: weaponNode.dataset.weaponId });
        return;
      }

      const enemyNode = target.closest('[data-action="tune-enemy"]');
      if (enemyNode?.dataset?.enemyId) {
        this.navigate('enemies', { editId: enemyNode.dataset.enemyId });
      }
    };

    this._onKeyDown = (ev) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      const weaponDot = ev.target?.closest?.('[data-action="inspect-balance-weapon"]');
      if (weaponDot?.dataset?.weaponId) {
        ev.preventDefault();
        this.navigate('weapons', { editId: weaponDot.dataset.weaponId });
      }
    };

    this.container.addEventListener('click', this._onClick);
    this.container.addEventListener('keydown', this._onKeyDown);
  }

  async _load() {
    const token = ++this._loadToken;
    this._detachTooltips?.();
    this._detachTooltips = null;
    if (this.container && shouldShowLoadingSpinner(this.dataService, 'balancing')) {
      this.container.innerHTML = renderLoadingBlock('COMPUTING COMBAT BALANCE TELEMETRY...');
    }

    try {
      const data = await this.dataService.adminGetBalancingAnalytics();
      if (!this._mounted || token !== this._loadToken) return;
      this._data = data;
      this._render();
    } catch (err) {
      if (!this._mounted || token !== this._loadToken) return;
      if (this.container) {
        this.container.innerHTML = renderErrorBlock({
          title: 'BALANCE TELEMETRY OFFLINE',
          message: err?.message || 'Unable to compute weapon and enemy combat analytics.',
        });
      }
    }
  }

  _render() {
    if (!this.container || !this._data) return;
    const { weaponPoints = [], floorMortality = [], enemyLethality = [] } = this._data;

    if (weaponPoints.length === 0 && floorMortality.length === 0 && enemyLethality.length === 0) {
      this.container.innerHTML = renderEmptyBlock({
        title: 'NO BALANCING DATAPOINTS',
        subtitle: 'Combat balance diagnostics returned zero weapon, wing, or enemy telemetry records.',
        actionLabel: 'Retry Balance Scan',
      });
      return;
    }

    const sortedWeapons = [...weaponPoints].sort((a, b) => b.y - a.y);
    const overperformingCount = weaponPoints.filter((w) => w.enabled && w.y >= 67).length;
    const underperformingCount = weaponPoints.filter((w) => w.enabled && w.y <= 58).length;
    const deadliestFloor = [...floorMortality].sort((a, b) => b.wipeRatePct - a.wipeRatePct)[0];
    const deadliestEnemy = enemyLethality[0];

    const coloredMortality = floorMortality.map((f) => ({
      ...f,
      color: f.wipeRatePct >= 45 ? '#dc2626' : f.wipeRatePct >= 30 ? '#f59e0b' : '#38bdf8',
    }));

    const weaponRowsHtml = sortedWeapons
      .map((w) => {
        const verdict = classifyWeaponPoint(w);
        return `
          <tr data-testid="balance-weapon-row-${escapeHtml(w.id)}">
            <td>
              <strong>${escapeHtml(w.label)}</strong>
              <div class="adm-cell-sub">${escapeHtml(w.id)}</div>
            </td>
            <td class="adm-num">${Number(w.x).toFixed(1)}%</td>
            <td class="adm-num">${Number(w.y).toFixed(1)}%</td>
            <td class="adm-num">${formatNumber(w.dps)}</td>
            <td><span class="adm-pill adm-pill--${escapeHtml(verdict.tone)}">${escapeHtml(verdict.label)}</span></td>
            <td class="adm-actions-col">
              <button
                type="button"
                class="adm-btn adm-btn--sm"
                data-action="tune-weapon"
                data-weapon-id="${escapeHtml(w.id)}"
                data-testid="tune-weapon-${escapeHtml(w.id)}"
              >TUNE</button>
            </td>
          </tr>
        `;
      })
      .join('');

    const enemyRowsHtml = enemyLethality
      .map((e) => {
        const sevTone = e.lethalityPct >= 30 ? 'danger' : e.lethalityPct >= 20 ? 'warn' : 'info';
        const barW = Math.min(100, Math.max(8, Math.round((e.lethalityPct / 50) * 100)));
        return `
          <tr data-testid="balance-enemy-row-${escapeHtml(e.id)}">
            <td>
              <strong>${escapeHtml(e.name)}</strong>
              <div class="adm-cell-sub">${escapeHtml(e.id)}</div>
            </td>
            <td><span class="adm-pill adm-pill--muted">${escapeHtml(String(e.category || 'common').toUpperCase())}</span></td>
            <td>
              <div class="adm-lethality-cell">
                <span class="adm-lethality-pct adm-val-${sevTone}">${Number(e.lethalityPct).toFixed(1)}%</span>
                <div class="adm-micro-bar"><i style="width:${barW}%"></i></div>
              </div>
            </td>
            <td class="adm-num">${formatNumber(e.hp)}</td>
            <td class="adm-num">${formatNumber(e.speed)}</td>
            <td class="adm-num">${formatNumber(e.spawnWeight)}</td>
            <td class="adm-actions-col">
              <button
                type="button"
                class="adm-btn adm-btn--sm"
                data-action="tune-enemy"
                data-enemy-id="${escapeHtml(e.id)}"
                data-testid="tune-enemy-${escapeHtml(e.id)}"
              >TUNE</button>
            </td>
          </tr>
        `;
      })
      .join('');

    const floorBadgesHtml = floorMortality
      .map(
        (f) => `
          <div class="adm-wing-chip">
            <span class="adm-code-tag">${escapeHtml(f.code)}</span>
            <span class="adm-wing-name">${escapeHtml(f.fullName)}</span>
            <strong>${f.wipeRatePct}% wipe</strong>
            <small>${formatNumber(f.runsReached)} shifts</small>
          </div>
        `
      )
      .join('');

    this.container.innerHTML = `
      <section class="adm-module adm-balancing" data-testid="admin-balancing-screen">
        <header class="adm-module-head">
          <div>
            <span class="adm-module-kicker">MODULE 07 // COMBAT TELEMETRY &amp; META WATCH</span>
            <h2 class="adm-module-title">GAME BALANCING ANALYTICS</h2>
            <p class="adm-module-sub">Click any weapon node or [TUNE] control to jump directly to its Armaments or Hostiles editor drawer.</p>
          </div>
          <div class="adm-head-meta">
            <span class="adm-pill adm-pill--warn">${overperformingCount} NERF WATCH</span>
            <span class="adm-pill adm-pill--info">${underperformingCount} BUFF WATCH</span>
          </div>
        </header>

        <div class="adm-kpi-band">
          <div class="adm-kpi">
            <span class="adm-kpi-label">TRACKED WEAPONS</span>
            <strong class="adm-kpi-val">${weaponPoints.length}</strong>
            <span class="adm-kpi-foot">Active blueprints in Roulette</span>
          </div>
          <div class="adm-kpi">
            <span class="adm-kpi-label">OVERPERFORMERS (≥67% WIN)</span>
            <strong class="adm-kpi-val adm-val-neg">${overperformingCount}</strong>
            <span class="adm-kpi-foot">Monitor burst &amp; cooldown scale</span>
          </div>
          <div class="adm-kpi">
            <span class="adm-kpi-label">UNDERPERFORMERS (≤58% WIN)</span>
            <strong class="adm-kpi-val adm-val-info">${underperformingCount}</strong>
            <span class="adm-kpi-foot">Candidates for base DMG buff</span>
          </div>
          <div class="adm-kpi">
            <span class="adm-kpi-label">DEADLIEST STORE WING</span>
            <strong class="adm-kpi-val adm-val-warn">${deadliestFloor ? `${escapeHtml(deadliestFloor.code)} (${deadliestFloor.wipeRatePct}%)` : '—'}</strong>
            <span class="adm-kpi-foot">${deadliestFloor ? escapeHtml(deadliestFloor.fullName) : ''}</span>
          </div>
          <div class="adm-kpi">
            <span class="adm-kpi-label">TOP LETHALITY HOSTILE</span>
            <strong class="adm-kpi-val adm-val-neg">${deadliestEnemy ? escapeHtml(deadliestEnemy.name) : '—'}</strong>
            <span class="adm-kpi-foot">${deadliestEnemy ? `${deadliestEnemy.lethalityPct}% shift-ending share` : ''}</span>
          </div>
        </div>

        <div class="adm-charts-grid">
          <article class="adm-panel" data-testid="weapon-quadrant-panel">
            <header class="adm-panel-head">
              <div>
                <span class="adm-panel-kicker">PICK RATE % VS WIN RATE %</span>
                <h3 class="adm-panel-title">WEAPON POWER QUADRANT</h3>
              </div>
              <div class="adm-quad-legend">
                <span class="adm-leg-dot adm-leg-dot--ok">In Corridor</span>
                <span class="adm-leg-dot adm-leg-dot--danger">Nerf Watch</span>
                <span class="adm-leg-dot adm-leg-dot--info">Buff Watch</span>
              </div>
            </header>
            ${renderScatterChart({
              points: weaponPoints,
              xLabel: 'PICK RATE %',
              yLabel: 'WIN RATE %',
              width: 520,
              height: 248,
            })}
            <p class="adm-panel-footnote">Interactive: Click or press Enter on any weapon dot to open its Weapons Management editor.</p>
          </article>

          <article class="adm-panel" data-testid="floor-mortality-panel">
            <header class="adm-panel-head">
              <div>
                <span class="adm-panel-kicker">TERMINATION FUNNEL BY DEPARTMENT</span>
                <h3 class="adm-panel-title">STORE WING MORTALITY FUNNEL</h3>
              </div>
              <span class="adm-pill adm-pill--muted">${floorMortality.length} WINGS</span>
            </header>
            ${renderHorizontalBarChart({
              data: coloredMortality,
              labelKey: 'label',
              valueKey: 'wipeRatePct',
              valueSuffix: '% wipe',
              color: '#dc2626',
              width: 480,
            })}
            <div class="adm-wing-strip">${floorBadgesHtml}</div>
          </article>
        </div>

        <div class="adm-balance-tables">
          <article class="adm-panel" data-testid="weapon-diagnostics-panel">
            <header class="adm-panel-head">
              <div>
                <span class="adm-panel-kicker">ARSENAL DIAGNOSTICS</span>
                <h3 class="adm-panel-title">WEAPON PICK / WIN / DPS MATRIX</h3>
              </div>
              <span class="adm-pill adm-pill--muted">${sortedWeapons.length} UNITS</span>
            </header>
            <div class="adm-table-wrap">
              <table class="adm-table adm-table--compact">
                <thead>
                  <tr>
                    <th>WEAPON</th>
                    <th class="adm-num">PICK %</th>
                    <th class="adm-num">WIN %</th>
                    <th class="adm-num">AVG DPS</th>
                    <th>QUADRANT</th>
                    <th class="adm-actions-col">ACTION</th>
                  </tr>
                </thead>
                <tbody>
                  ${weaponRowsHtml}
                </tbody>
              </table>
            </div>
          </article>

          <article class="adm-panel" data-testid="enemy-lethality-panel">
            <header class="adm-panel-head">
              <div>
                <span class="adm-panel-kicker">SHIFT TERMINATION THREATS</span>
                <h3 class="adm-panel-title">ENEMY LETHALITY WATCHLIST</h3>
              </div>
              <span class="adm-pill adm-pill--danger">TOP ${enemyLethality.length} THREATS</span>
            </header>
            <div class="adm-table-wrap">
              <table class="adm-table adm-table--compact" data-testid="enemy-lethality-table">
                <thead>
                  <tr>
                    <th>HOSTILE UNIT</th>
                    <th>CLASS</th>
                    <th>LETHALITY</th>
                    <th class="adm-num">HP</th>
                    <th class="adm-num">SPD</th>
                    <th class="adm-num">WEIGHT</th>
                    <th class="adm-actions-col">ACTION</th>
                  </tr>
                </thead>
                <tbody>
                  ${enemyRowsHtml}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      </section>
    `;

    this._detachTooltips = attachChartTooltips(this.container);
  }
}
