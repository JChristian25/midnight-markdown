import {
  HUD_ICONS,
  SKILLS,
  STORE_FLOORS,
  SKILL_SPRITES,
  WEAPONS,
  WEAPON_SPRITES,
  getWeaponDisplayName,
} from '../../../config/catalog.js';
import {
  attachChartTooltips,
  renderHorizontalBarChart,
} from '../../shared/svgCharts.js';
import {
  escapeHtml,
  formatDate,
  formatDuration,
  formatNumber,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  renderSpecimenArtwork,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

export class RunSummaryScreen {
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
    this._runId = null;
    this._viewMode = 'recap';
    this._run = null;
    this._recentRuns = [];
    this._cleanups = [];
    this._tooltipCleanup = null;
  }

  async mount(container, params = {}) {
    this.unmount();
    this.container = container;
    this.params = params || {};
    this._mounted = true;
    this._runId = this.params.runId || null;
    this._viewMode = this.params.viewMode === 'ledger' ? 'ledger' : 'recap';

    const onClick = (ev) => this._handleClick(ev);
    const onChange = (ev) => this._handleChange(ev);
    container.addEventListener('click', onClick);
    container.addEventListener('change', onChange);
    this._cleanups.push(
      () => container.removeEventListener('click', onClick),
      () => container.removeEventListener('change', onChange)
    );

    await this._load();
  }

  unmount() {
    this._mounted = false;
    this._reqId += 1;
    this._tooltipCleanup?.();
    this._tooltipCleanup = null;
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
    if (shouldShowLoadingSpinner(this.dataService, 'run-summary')) {
      this.container.innerHTML = `<div class="hub-screen hub-rs-screen">${renderLoadingBlock('COMPILING POST-SHIFT DOSSIER...')}</div>`;
    }

    try {
      const [run, hist] = await Promise.all([
        this.dataService.getRunById(this._runId),
        this.dataService
          .getRunHistory({ playerId: 'all', page: 1, pageSize: 12, sortBy: 'createdAt', sortDir: 'desc' })
          .catch(() => ({ items: [] })),
      ]);
      if (!this._mounted || reqId !== this._reqId) return;

      if (!run) {
        this._run = null;
        this.container.innerHTML = `
          <div class="hub-screen hub-rs-screen">
            ${renderEmptyBlock({
              title: 'NO SHIFT SUMMARY RECORDED',
              subtitle: 'Complete a Puregold night shift or restore the local telemetry ledger.',
              actionLabel: 'Restore Shift Feed',
              actionAttr: 'data-action="retry-load"',
            })}
          </div>
        `;
        return;
      }

      this._run = run;
      this._runId = run.id;
      const recent = Array.isArray(hist?.items) ? hist.items : [];
      const seen = new Set(recent.map((r) => r.id));
      this._recentRuns = seen.has(run.id) ? recent : [run, ...recent];
      this._render();
    } catch (err) {
      if (!this._mounted || reqId !== this._reqId) return;
      this.container.innerHTML = `
        <div class="hub-screen hub-rs-screen">
          ${renderErrorBlock({
            title: 'RECEIPT PRINTER OFFLINE',
            message: err?.message || 'Simulated 503 POS timeout reading shift summary.',
            retryLabel: 'Retry Connection',
            retryAttr: 'data-action="retry-load"',
          })}
        </div>
      `;
    }
  }

  _handleClick(ev) {
    const actionEl = ev.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;

    if (action === 'retry-load' || action === 'reset-filters') {
      this.dataService?.setSimulatedState?.('global', 'normal');
      this.dataService?.setSimulatedState?.('run-summary', 'normal');
      this._load();
      return;
    }

    if (action === 'set-view') {
      const mode = actionEl.dataset.view;
      if (mode === 'recap' || mode === 'ledger') {
        this._viewMode = mode;
        this._render();
      }
      return;
    }

    if (action === 'pick-run') {
      const nextId = actionEl.dataset.runId;
      if (nextId && nextId !== this._runId) {
        this._runId = nextId;
        this._load();
      }
      return;
    }

    if (action === 'goto-run-history') {
      this.navigate?.('run-history');
      return;
    }

    if (action === 'goto-profile') {
      this.navigate?.('profile');
    }
  }

  _handleChange(ev) {
    const selectEl = ev.target.closest('[data-action="select-run"]');
    if (!selectEl) return;
    const nextId = selectEl.value;
    if (nextId && nextId !== this._runId) {
      this._runId = nextId;
      this._load();
    }
  }

  _renderStarburst(grade = 'B') {
    const fillMap = {
      S: '#facc15',
      A: '#dc2626',
      B: '#eae4d2',
      C: '#94a3b8',
      D: '#64748b',
    };
    const fill = fillMap[grade] || '#eae4d2';
    const textFill = grade === 'A' ? '#eae4d2' : '#09090b';
    return `
      <div class="hub-p5-starburst" data-testid="run-grade-seal">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <polygon
            points="60,4 73,26 98,14 93,40 116,48 97,66 112,90 86,89 82,115 60,99 38,115 34,89 8,90 23,66 4,48 27,40 22,14 47,26"
            fill="${fill}"
            stroke="#09090b"
            stroke-width="4"
          />
        </svg>
        <span class="hub-p5-starburst-grade" style="color:${textFill}">${escapeHtml(grade)}</span>
      </div>
    `;
  }

  _renderDramaRecap(run) {
    const floorMeta = run.floorMeta || STORE_FLOORS[run.finalFloorId] || STORE_FLOORS.main_market;
    const starterName = WEAPONS[run.starterWeaponId]?.tiers?.[1]?.name || run.starterWeaponId;
    const starterSprite = WEAPON_SPRITES[run.starterWeaponId] || WEAPON_SPRITES.cart;
    const clerkSprite = run.player?.avatarUrl || '/assets/sprites/clerk_cart.png';
    const secSafe = Math.max(15, run.survivalSec || 15);

    const weapons = Array.isArray(run.weapons) ? run.weapons : [];
    const ribbonsHtml = weapons
      .map((w) => {
        const wName = getWeaponDisplayName(w);
        const dps = Math.round((w.totalDamage || 0) / secSafe);
        const share = Math.max(0, Math.min(100, w.damageSharePct || 0));
        return `
          <div class="hub-p5-ribbon">
            <img src="${escapeHtml(WEAPON_SPRITES[w.id] || WEAPON_SPRITES.cart)}" alt="${escapeHtml(wName)}" />
            <div>
              <div style="display:flex;justify-content:space-between;gap:8px;font-size:11.5px;">
                <strong>${escapeHtml(wName)} <span style="color:#facc15;font-size:10px;">${w.tier >= 3 ? 'RELIC T3' : `T${w.tier}`}</span></strong>
                <span style="font-family:var(--font-mono);color:#eae4d2;">${dps} DPS · ${share}%</span>
              </div>
              <div class="hub-p5-ribbon-bar-bg">
                <div class="hub-p5-ribbon-bar-fill" style="width:${share}%"></div>
              </div>
            </div>
            <span style="font-family:var(--font-mono);font-size:10px;color:#9e9889;">${formatNumber(w.totalDamage)}</span>
          </div>
        `;
      })
      .join('');

    const chartData = weapons.map((w, idx) => ({
      label: getWeaponDisplayName(w),
      value: w.damageSharePct || 0,
      color: idx === 0 ? '#facc15' : idx === 1 ? '#dc2626' : '#38bdf8',
    }));

    const milestonesHtml = (run.milestones || [])
      .map(
        (m) => `
          <div class="hub-p5-ms-row">
            <span class="hub-p5-ms-time">${formatDuration(m.timeSec)}</span>
            <span>${escapeHtml(m.event)}</span>
          </div>
        `
      )
      .join('');

    return `
      <section class="hub-p5-stage" aria-label="Persona 5 Dramatic Shift Recap" data-testid="p5-stage">
        <div class="hub-p5-spine">
          <span class="hub-p5-spine-id">${escapeHtml(run.id)}</span>
          <span class="hub-p5-spine-text">SHIFT OVER // TERMINATED</span>
        </div>

        <div class="hub-p5-main">
          <div class="hub-p5-slash" aria-hidden="true"></div>

          <div class="hub-p5-hero">
            <div class="hub-p5-plate">
              <div class="hub-p5-plate-top">
                <span class="hub-p5-floor-badge">${escapeHtml(floorMeta.badgeLabel || floorMeta.name)}</span>
                <span class="hub-p5-date-tag">${formatDate(run.createdAt)}</span>
              </div>

              <div class="hub-p5-sprites-stage">
                <div class="hub-p5-clerk-duo">
                  <img class="hub-p5-clerk-img" src="${escapeHtml(clerkSprite)}" alt="${escapeHtml(run.playerCallsign)}" />
                  <img class="hub-p5-weapon-img" src="${escapeHtml(starterSprite)}" alt="${escapeHtml(starterName)}" />
                  <div class="hub-p5-clerk-info">
                    <strong>${escapeHtml(run.playerCallsign)}</strong>
                    <span>${escapeHtml(starterName)} · SHIFT #${run.runNumber}</span>
                  </div>
                </div>
              </div>

              <div class="hub-p5-nemesis-box">
                ${renderSpecimenArtwork(run.nemesis, 'hub-p5-nemesis-art')}
                <div>
                  <span class="hub-p5-nemesis-label">TERMINATED BY // NEMESIS</span>
                  <strong class="hub-p5-nemesis-name">${escapeHtml(run.nemesis?.name || 'Midnight Anomaly')}</strong>
                </div>
              </div>
            </div>

            <div class="hub-p5-callouts">
              <div class="hub-p5-seal-row">
                ${this._renderStarburst(run.grade)}
                <div class="hub-p5-stamps-callout">
                  <div>
                    <span class="hub-p5-stamps-kicker">+STAMPS EARNED</span>
                    <strong class="hub-p5-stamps-val">
                      <img src="${escapeHtml(HUD_ICONS.stamps)}" alt="" aria-hidden="true" />
                      +${formatNumber(run.stampsEarned)}
                    </strong>
                  </div>
                </div>
              </div>

              <div class="hub-p5-stat-slants">
                <div class="hub-p5-slant-card">
                  <div class="hub-p5-slant-inner">
                    <span>SURVIVAL TIME</span>
                    <strong>${formatDuration(run.survivalSec)}</strong>
                  </div>
                </div>
                <div class="hub-p5-slant-card hub-p5-slant-card--dark">
                  <div class="hub-p5-slant-inner">
                    <span>TOTAL KILLS</span>
                    <strong>${formatNumber(run.kills)}</strong>
                  </div>
                </div>
                <div class="hub-p5-slant-card">
                  <div class="hub-p5-slant-inner">
                    <span>LEVEL</span>
                    <strong>LV.${run.levelReached}</strong>
                  </div>
                </div>
              </div>

              <div class="hub-p5-stat-slants">
                <div class="hub-p5-slant-card hub-p5-slant-card--dark">
                  <div class="hub-p5-slant-inner">
                    <span>BEST COMBO</span>
                    <strong>×${formatNumber(run.bestCombo)}</strong>
                  </div>
                </div>
                <div class="hub-p5-slant-card hub-p5-slant-card--dark">
                  <div class="hub-p5-slant-inner">
                    <span>PEAK DPS</span>
                    <strong>${formatNumber(run.peakDps)}</strong>
                  </div>
                </div>
                <div class="hub-p5-slant-card hub-p5-slant-card--dark">
                  <div class="hub-p5-slant-inner">
                    <span>BOSSES</span>
                    <strong>${formatNumber(run.bossKills)}</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="hub-p5-bottom">
            <div class="hub-p5-section-box">
              <h3 class="hub-p5-section-title">ARSENAL DAMAGE SHARE &amp; DPS</h3>
              <div class="hub-p5-ribbons">${ribbonsHtml}</div>
              ${renderHorizontalBarChart({
                data: chartData,
                labelKey: 'label',
                valueKey: 'value',
                valueSuffix: '%',
                width: 440,
              })}
            </div>

            <div class="hub-p5-section-box">
              <h3 class="hub-p5-section-title">SHIFT MILESTONE TIMELINE</h3>
              <div class="hub-p5-milestones">
                ${milestonesHtml || '<span class="hub-p5-date-tag">No milestones logged.</span>'}
              </div>
              <div style="margin-top:auto;padding-top:8px;border-top:1px dashed rgba(234,228,210,0.16);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="hub-p5-date-tag">ROUTE: ${(run.floorsVisited || []).map((id) => STORE_FLOORS[id]?.code || id).join(' → ')}</span>
                <button type="button" class="hub-rs-btn" data-action="goto-run-history">VIEW ALL RUNS →</button>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  _renderThermalLedger(run) {
    const floorMeta = run.floorMeta || STORE_FLOORS[run.finalFloorId] || STORE_FLOORS.main_market;
    const secSafe = Math.max(15, run.survivalSec || 15);
    const weaponsRows = (run.weapons || [])
      .map((w) => {
        const dps = Math.round((w.totalDamage || 0) / secSafe);
        return `
          <tr>
            <td><strong>${escapeHtml(getWeaponDisplayName(w))}</strong></td>
            <td>${w.tier >= 3 ? 'RELIC T3' : `TIER ${w.tier}`}</td>
            <td>${escapeHtml(String(w.rarity || 'common').toUpperCase())}</td>
            <td>${formatNumber(w.totalDamage)}</td>
            <td>${formatNumber(dps)}/s</td>
            <td>${w.damageSharePct || 0}%</td>
          </tr>
        `;
      })
      .join('');

    const skillChips = Object.entries(run.skills || {})
      .filter(([, count]) => count > 0)
      .map(([skillId, count]) => {
        const def = SKILLS[skillId];
        const icon = SKILL_SPRITES[skillId];
        return `
          <span class="hub-rs-skill-chip">
            ${icon ? `<img src="${escapeHtml(icon)}" alt="" aria-hidden="true" />` : ''}
            <strong>${escapeHtml(def?.name || skillId)}</strong>
            <span style="color:#facc15;">×${count}</span>
          </span>
        `;
      })
      .join('');

    const timelineRows = (run.milestones || [])
      .map(
        (m) => `
          <tr>
            <td style="color:#facc15;width:90px;">${formatDuration(m.timeSec)}</td>
            <td>${escapeHtml(m.event)}</td>
          </tr>
        `
      )
      .join('');

    return `
      <section class="hub-rs-ledger" aria-label="Thermal Shift Ledger" data-testid="thermal-ledger">
        <header class="hub-rs-ledger-head">
          <div>
            <span class="hub-rs-label">PUREGOLD #13 // THERMAL REGISTER RECEIPT</span>
            <h2 class="hub-rs-ledger-title">${escapeHtml(run.id)} · ${escapeHtml(run.playerCallsign)} (${escapeHtml(run.grade)}-RANK)</h2>
          </div>
          <div style="font-family:var(--font-mono);font-size:11px;color:#9e9889;text-align:right;">
            <div>CLOCK-OUT: ${formatDate(run.createdAt)}</div>
            <div>FINAL WING: ${escapeHtml(floorMeta.name)} · LOOP #${(run.timeLoopCount || 0) + 1}</div>
          </div>
        </header>

        <div>
          <h3 class="hub-p5-section-title" style="margin-bottom:6px;">WEAPON DAMAGE LEDGER (TOTAL ${formatNumber(run.totalDamage)} DMG)</h3>
          <table class="hub-rs-table">
            <thead>
              <tr>
                <th>HARDWARE</th>
                <th>TIER</th>
                <th>RARITY</th>
                <th>TOTAL DMG</th>
                <th>AVG DPS</th>
                <th>SHARE</th>
              </tr>
            </thead>
            <tbody>
              ${weaponsRows || '<tr><td colspan="6">No weapons logged</td></tr>'}
            </tbody>
          </table>
        </div>

        <div>
          <h3 class="hub-p5-section-title" style="margin-bottom:6px;">SKILL STACKS &amp; DEPARTMENT BUFFS</h3>
          <div class="hub-rs-skill-chips">
            ${skillChips || '<span class="hub-p5-date-tag">No shift skills drafted.</span>'}
          </div>
        </div>

        <div>
          <h3 class="hub-p5-section-title" style="margin-bottom:6px;">FLOOR TRAVERSAL &amp; MILESTONE LOG</h3>
          <table class="hub-rs-table">
            <tbody>
              ${timelineRows || '<tr><td>00:00</td><td>Shift Started</td></tr>'}
            </tbody>
          </table>
        </div>

        <footer class="hub-rs-ledger-foot">
          <span class="hub-p5-date-tag">CREDITS: ${formatNumber(run.creditsEarned)} cr · STAMPS: +${formatNumber(run.stampsEarned)} ★ · NEMESIS: ${escapeHtml(run.nemesis?.name || 'None')}</span>
          <div class="hub-rs-actions">
            <button type="button" class="hub-rs-btn" data-action="goto-profile">CLERK PROFILE</button>
            <button type="button" class="hub-rs-btn is-active" data-action="goto-run-history" data-testid="rs-view-all-btn">VIEW ALL RUNS →</button>
          </div>
        </footer>
      </section>
    `;
  }

  _render() {
    if (!this._mounted || !this.container || !this._run) return;
    this._tooltipCleanup?.();
    this._tooltipCleanup = null;

    const run = this._run;
    const selectOptions = this._recentRuns
      .map((r) => {
        const fl = STORE_FLOORS[r.finalFloorId]?.code || r.finalFloorId;
        const selected = r.id === run.id ? 'selected' : '';
        return `<option value="${escapeHtml(r.id)}" ${selected}>${escapeHtml(r.id)} · ${escapeHtml(r.playerCallsign)} · ${escapeHtml(r.grade)} (${escapeHtml(fl)} · ${formatDuration(r.survivalSec)})</option>`;
      })
      .join('');

    const quickPills = this._recentRuns
      .slice(0, 4)
      .map(
        (r) => `
          <button
            type="button"
            class="hub-rs-pill${r.id === run.id ? ' is-active' : ''}"
            data-action="pick-run"
            data-run-id="${escapeHtml(r.id)}"
          >${escapeHtml(r.id)} [${escapeHtml(r.grade)}]</button>
        `
      )
      .join('');

    const bodyHtml =
      this._viewMode === 'ledger' ? this._renderThermalLedger(run) : this._renderDramaRecap(run);

    this.container.innerHTML = `
      <div class="hub-screen hub-rs-screen" data-testid="run-summary-screen">
        <header class="hub-rs-topbar">
          <div class="hub-rs-selector-group">
            <span class="hub-rs-label">SHIFT DOSSIER:</span>
            <select class="hub-rs-select" data-action="select-run" aria-label="Select Shift Run">
              ${selectOptions}
            </select>
            <div class="hub-rs-quick-pills">${quickPills}</div>
          </div>

          <div class="hub-rs-actions">
            <button
              type="button"
              class="hub-rs-btn${this._viewMode === 'recap' ? ' is-active' : ''}"
              data-action="set-view"
              data-view="recap"
              data-testid="rs-mode-recap"
            >DRAMA RECAP</button>
            <button
              type="button"
              class="hub-rs-btn${this._viewMode === 'ledger' ? ' is-active' : ''}"
              data-action="set-view"
              data-view="ledger"
              data-testid="rs-mode-ledger"
            >THERMAL LEDGER</button>
            <button type="button" class="hub-rs-btn" data-action="goto-run-history">VIEW ALL RUNS</button>
          </div>
        </header>

        ${bodyHtml}
      </div>
    `;

    this._tooltipCleanup = attachChartTooltips(this.container);
  }
}
