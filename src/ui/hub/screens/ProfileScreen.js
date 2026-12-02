import {
  HUD_ICONS,
  STORE_FLOORS,
  WEAPON_IDS,
  WEAPON_SPRITES,
  WEAPONS,
} from '../../../config/catalog.js';
import {
  attachChartTooltips,
  renderFloorSilhouette,
  renderMasteryRing,
} from '../../shared/svgCharts.js';
import {
  escapeHtml,
  formatDuration,
  formatNumber,
  formatShortDate,
  pushToast,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

export class ProfileScreen {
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
    this._data = null;
    this._editing = false;
    this._saving = false;
    this._floorFilter = 'all';
    this._sortMode = 'order';
    this._cleanups = [];
    this._tooltipCleanup = null;
  }

  _toast(payload) {
    if (typeof this.notify === 'function') {
      this.notify(payload);
    } else if (this.container) {
      pushToast(this.container, payload);
    }
  }

  async mount(container, params = {}) {
    this.unmount();
    this.container = container;
    this.params = params || {};
    this._mounted = true;
    this._floorFilter = this.params.floorFilter || 'all';

    const onClick = (ev) => this._handleClick(ev);
    const onSubmit = (ev) => this._handleSubmit(ev);
    container.addEventListener('click', onClick);
    container.addEventListener('submit', onSubmit);
    this._cleanups.push(
      () => container.removeEventListener('click', onClick),
      () => container.removeEventListener('submit', onSubmit)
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
    if (shouldShowLoadingSpinner(this.dataService, 'profile')) {
      this.container.innerHTML = `<div class="hub-screen hub-profile-screen">${renderLoadingBlock('PULLING EMPLOYEE CREDENTIAL & WING MASTERY...')}</div>`;
    }

    try {
      const profile = await this.dataService.getCurrentProfile();
      if (!this._mounted || reqId !== this._reqId) return;

      if (!profile || !profile.player) {
        this._data = null;
        this.container.innerHTML = `
          <div class="hub-screen hub-profile-screen">
            ${renderEmptyBlock({
              title: 'NO CLERK RECORD AVAILABLE',
              subtitle: 'Clerk credentials could not be found in Branch #13 memory.',
              actionLabel: 'Restore Store Feed',
              actionAttr: 'data-action="retry-load"',
            })}
          </div>
        `;
        return;
      }

      this._data = profile;
      this._render();
    } catch (err) {
      if (!this._mounted || reqId !== this._reqId) return;
      this.container.innerHTML = `
        <div class="hub-screen hub-profile-screen">
          ${renderErrorBlock({
            title: 'CLERK TELEMETRY LINK LOST',
            message: err?.message || 'Simulated 503 POS connection failure.',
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
      this.dataService?.setSimulatedState?.('profile', 'normal');
      this._floorFilter = 'all';
      this._load();
      return;
    }

    if (action === 'toggle-edit') {
      this._editing = !this._editing;
      this._render();
      return;
    }

    if (action === 'cancel-edit') {
      this._editing = false;
      this._render();
      return;
    }

    if (action === 'filter-floor') {
      this._floorFilter = actionEl.dataset.floor || 'all';
      this._render();
      return;
    }

    if (action === 'toggle-sort') {
      this._sortMode = this._sortMode === 'order' ? 'pct' : 'order';
      this._render();
      return;
    }

    if (action === 'goto-inventory') {
      this.navigate?.('inventory');
      return;
    }

    if (action === 'goto-run-history') {
      const floorId = actionEl.dataset.floorId || 'all';
      this.navigate?.('run-history', floorId !== 'all' ? { floorId } : {});
      return;
    }

    if (action === 'goto-run-summary') {
      const runId = actionEl.dataset.runId;
      if (runId) {
        this.navigate?.('run-summary', { runId });
      }
      return;
    }

    if (action === 'goto-achievements') {
      this.navigate?.('achievements');
    }
  }

  async _handleSubmit(ev) {
    const form = ev.target.closest('[data-form="edit-profile"]');
    if (!form || this._saving) return;
    ev.preventDefault();

    const fd = new FormData(form);
    const patch = {
      callsign: String(fd.get('callsign') || '').trim(),
      name: String(fd.get('name') || '').trim(),
      role: String(fd.get('role') || '').trim(),
      preferredWeaponId: String(fd.get('preferredWeaponId') || '').trim(),
      bio: String(fd.get('bio') || '').trim(),
    };

    this._saving = true;
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'SAVING...';
    }

    try {
      const updated = await this.dataService.updateProfile(patch);
      if (!this._mounted) return;
      this._editing = false;
      this._toast({
        tag: 'CLERK BADGE SAVED',
        message: `Updated credentials for ${updated.callsign} (${updated.badge}).`,
        tone: 'success',
      });
      await this._load();
    } catch (err) {
      if (!this._mounted) return;
      this._toast({
        tag: 'SAVE FAILED',
        message: err?.message || 'Could not update clerk badge.',
        tone: 'error',
      });
    } finally {
      this._saving = false;
    }
  }

  _getFilteredFloors(list) {
    let rows = [...(list || [])];
    if (this._floorFilter === 'incomplete') {
      rows = rows.filter((f) => (f.totalPct || 0) < 80);
    } else if (this._floorFilter !== 'all') {
      rows = rows.filter((f) => f.floorId === this._floorFilter);
    }

    if (this._sortMode === 'pct') {
      rows.sort((a, b) => (b.totalPct || 0) - (a.totalPct || 0));
    }
    return rows;
  }

  _renderWingCard(floor) {
    const meta = STORE_FLOORS[floor.floorId] || {};
    const accent = meta.accent || '#dc2626';
    const cats = floor.categories || {};
    const rows = [
      { key: 'combat', label: 'COMBAT', data: cats.combat, brass: false },
      { key: 'discovery', label: 'DISCOVERY', data: cats.discovery, brass: true },
      { key: 'feats', label: 'FEATS', data: cats.feats, brass: false },
      { key: 'relics', label: 'RELICS', data: cats.relics, brass: true },
    ];

    const barsHtml = rows
      .map((row) => {
        const done = row.data?.done || 0;
        const total = Math.max(1, row.data?.total || 1);
        const pct = Math.min(100, Math.round((done / total) * 100));
        return `
          <div class="hub-profile-bar-row">
            <div class="hub-profile-bar-meta">
              <span>${row.label}</span>
              <span>${done}/${total}</span>
            </div>
            <div class="hub-profile-bar-track">
              <div class="hub-profile-bar-fill${row.brass ? ' hub-profile-bar-fill--brass' : ''}" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      })
      .join('');

    const tooltip = `${floor.floorName}: ${floor.totalPct}% Wing Mastery · Level ${floor.masteryLevel}`;

    return `
      <article class="hub-profile-wing" style="--wing-accent:${escapeHtml(accent)}" data-floor-card="${escapeHtml(floor.floorId)}">
        <header class="hub-profile-wing-head">
          <div>
            <span class="hub-profile-wing-code">${escapeHtml(floor.floorCode)} WING</span>
            <h3 class="hub-profile-wing-name">${escapeHtml(floor.floorName)}</h3>
          </div>
          <div class="hub-profile-wing-score">
            <span class="hub-profile-wing-pct">${floor.totalPct}%</span>
            <span class="mm-chart-point" tabindex="0" data-tooltip="${escapeHtml(tooltip)}">
              ${renderMasteryRing(floor.totalPct, floor.masteryLevel, 58)}
            </span>
          </div>
        </header>

        <div class="hub-profile-wing-stage">
          ${renderFloorSilhouette(floor.floorId)}
        </div>

        <div class="hub-profile-wing-bars">
          ${barsHtml}
        </div>

        <footer class="hub-profile-wing-foot">
          <span>BEST ${formatDuration(floor.bestSurvivalSec)} · ${floor.runsOnFloor} SHIFTS</span>
          <button type="button" class="hub-profile-link-btn" data-action="goto-run-history" data-floor-id="${escapeHtml(floor.floorId)}">
            WING SHIFTS →
          </button>
        </footer>
      </article>
    `;
  }

  _render() {
    if (!this._mounted || !this.container || !this._data) return;
    this._tooltipCleanup?.();
    this._tooltipCleanup = null;

    const {
      player,
      globalRank,
      totalPlayers,
      pinnedAchievements = [],
      achievementsUnlocked = 0,
      achievementsTotal = 0,
      recentRuns = [],
      floorMasteryList = [],
    } = this._data;

    const weaponName = WEAPONS[player.preferredWeaponId]?.tiers?.[1]?.name || player.preferredWeaponId;
    const weaponSprite = WEAPON_SPRITES[player.preferredWeaponId] || WEAPON_SPRITES.cart;
    const filteredFloors = this._getFilteredFloors(floorMasteryList);

    const weaponOptions = WEAPON_IDS.map((id) => {
      const name = WEAPONS[id]?.tiers?.[1]?.name || id;
      const selected = id === player.preferredWeaponId ? 'selected' : '';
      return `<option value="${escapeHtml(id)}" ${selected}>${escapeHtml(name)}</option>`;
    }).join('');

    const commHtml =
      pinnedAchievements.length > 0
        ? pinnedAchievements
            .map(
              (a) => `
                <div class="hub-profile-comm-ribbon" title="${escapeHtml(a.desc)}">
                  <span class="hub-profile-comm-code">${escapeHtml(a.badgeCode)}</span>
                  <strong>${escapeHtml(a.title)}</strong>
                </div>
              `
            )
            .join('')
        : '<span class="hub-profile-subline">No pinned commendations</span>';

    const floorFiltersHtml = [
      { id: 'all', label: `ALL WINGS (${floorMasteryList.length})` },
      ...floorMasteryList.map((f) => ({ id: f.floorId, label: `${f.floorCode}` })),
      { id: 'incomplete', label: 'UNDER 80%' },
    ]
      .map(
        (pill) => `
          <button
            type="button"
            class="hub-profile-pill${this._floorFilter === pill.id ? ' is-active' : ''}"
            data-action="filter-floor"
            data-floor="${escapeHtml(pill.id)}"
          >${escapeHtml(pill.label)}</button>
        `
      )
      .join('');

    const wingsHtml =
      filteredFloors.length > 0
        ? filteredFloors.map((f) => this._renderWingCard(f)).join('')
        : renderEmptyBlock({
            title: 'NO STORE WINGS MATCH FILTER',
            subtitle: 'All branch sectors exceed the active mastery filter threshold.',
            actionLabel: 'Show All 6 Wings',
            actionAttr: 'data-action="filter-floor" data-floor="all"',
          });

    const recentHtml =
      recentRuns.length > 0
        ? recentRuns
            .map((run) => {
              const fl = STORE_FLOORS[run.finalFloorId];
              return `
                <div class="hub-profile-shift-item">
                  <div class="hub-profile-shift-left">
                    <span class="hub-profile-grade hub-profile-grade--${escapeHtml(run.grade)}">${escapeHtml(run.grade)}</span>
                    <div class="hub-profile-shift-meta">
                      <strong>${escapeHtml(run.id)} · ${escapeHtml(fl?.code || run.finalFloorId)}</strong>
                      <span>${formatDuration(run.survivalSec)} · ${formatNumber(run.kills)} KILLS · +${run.stampsEarned}★ · ${formatShortDate(run.createdAt)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    class="hub-profile-link-btn"
                    data-action="goto-run-summary"
                    data-run-id="${escapeHtml(run.id)}"
                  >RECAP →</button>
                </div>
              `;
            })
            .join('')
        : '<div class="hub-profile-subline">No completed shifts recorded yet.</div>';

    this.container.innerHTML = `
      <div class="hub-screen hub-profile-screen" data-testid="profile-screen">
        <section class="hub-profile-masthead" aria-label="Clerk ID Badge">
          <div class="hub-profile-mast-bar">
            <div class="hub-profile-mast-kicker">
              <span>PUREGOLD BRANCH #13 // EMPLOYEE DOSSIER</span>
              <span class="hub-profile-status-pill">${escapeHtml(player.status || 'ACTIVE')}</span>
              <span class="hub-profile-rank-pill">RANK #${globalRank} / ${totalPlayers}</span>
            </div>
            <div class="hub-profile-mast-actions">
              <button type="button" class="hub-profile-btn" data-action="goto-inventory" data-testid="profile-inventory-btn">
                ATTACHE CASE →
              </button>
              <button type="button" class="hub-profile-btn hub-profile-btn--gold" data-action="toggle-edit" data-testid="profile-edit-toggle">
                ${this._editing ? 'CLOSE EDITOR' : 'EDIT CLERK BADGE'}
              </button>
            </div>
          </div>

          <div class="hub-profile-mast-grid">
            <div class="hub-profile-avatar-col">
              <div class="hub-profile-avatar-frame">
                <img class="hub-profile-avatar-img" src="${escapeHtml(player.avatarUrl || '/assets/sprites/clerk_cart.png')}" alt="${escapeHtml(player.callsign)}" />
                <span class="hub-profile-badge-code">${escapeHtml(player.badge)}</span>
              </div>
              <div class="hub-profile-starter-chip" title="Preferred Starter Weapon">
                <img src="${escapeHtml(weaponSprite)}" alt="${escapeHtml(weaponName)}" />
                <span>${escapeHtml(weaponName)}</span>
              </div>
            </div>

            <div class="hub-profile-identity">
              <span class="hub-profile-subline">${escapeHtml(player.branch || 'Puregold Branch #13')} · SECTOR ${escapeHtml(player.region || 'PH-CAR')}</span>
              <h2 class="hub-profile-callsign" data-testid="profile-callsign">${escapeHtml(player.callsign)}</h2>
              <div class="hub-profile-realname">
                ${escapeHtml(player.name)} <span>// ${escapeHtml(player.role)}</span>
              </div>
              <p class="hub-profile-bio">${escapeHtml(player.bio || 'Night shift compliance & anomaly containment specialist.')}</p>
            </div>

            <div class="hub-profile-ticker-grid">
              <div class="hub-profile-ticker">
                <span class="hub-profile-ticker-label">SHIFT STAMPS</span>
                <strong class="hub-profile-ticker-val hub-profile-ticker-val--gold">
                  <img src="${escapeHtml(HUD_ICONS.stamps)}" alt="" aria-hidden="true" />
                  ${formatNumber(player.stamps)}
                </strong>
              </div>
              <div class="hub-profile-ticker">
                <span class="hub-profile-ticker-label">LIFETIME KILLS</span>
                <strong class="hub-profile-ticker-val">${formatNumber(player.totalKills)}</strong>
              </div>
              <div class="hub-profile-ticker">
                <span class="hub-profile-ticker-label">BEST SURVIVAL</span>
                <strong class="hub-profile-ticker-val">${formatDuration(player.bestTimeSec)}</strong>
              </div>
              <div class="hub-profile-ticker">
                <span class="hub-profile-ticker-label">BOSSES / COMBO</span>
                <strong class="hub-profile-ticker-val">${formatNumber(player.bossKills)} · ×${formatNumber(player.bestCombo)}</strong>
              </div>
            </div>
          </div>

          <div class="hub-profile-commendations">
            <span class="hub-profile-comm-label">PINNED COMMENDATIONS (${achievementsUnlocked}/${achievementsTotal}):</span>
            ${commHtml}
            <button type="button" class="hub-profile-link-btn" data-action="goto-achievements">ALL MERITS →</button>
          </div>

          <form class="hub-profile-edit-form" data-form="edit-profile" ${this._editing ? '' : 'hidden'}>
            <div class="hub-profile-field">
              <label for="prof-callsign">CALLSIGN</label>
              <input id="prof-callsign" name="callsign" type="text" maxlength="18" required value="${escapeHtml(player.callsign)}" />
            </div>
            <div class="hub-profile-field">
              <label for="prof-name">EMPLOYEE NAME</label>
              <input id="prof-name" name="name" type="text" maxlength="36" required value="${escapeHtml(player.name)}" />
            </div>
            <div class="hub-profile-field">
              <label for="prof-role">BRANCH ROLE</label>
              <input id="prof-role" name="role" type="text" maxlength="28" required value="${escapeHtml(player.role)}" />
            </div>
            <div class="hub-profile-field">
              <label for="prof-weapon">PREFERRED STARTER</label>
              <select id="prof-weapon" name="preferredWeaponId">
                ${weaponOptions}
              </select>
            </div>
            <div class="hub-profile-field hub-profile-field--full">
              <label for="prof-bio">FIELD NOTES / BIO</label>
              <textarea id="prof-bio" name="bio" rows="2" maxlength="180">${escapeHtml(player.bio || '')}</textarea>
            </div>
            <div class="hub-profile-edit-actions">
              <button type="button" class="hub-profile-btn" data-action="cancel-edit">CANCEL</button>
              <button type="submit" class="hub-profile-btn hub-profile-btn--red" data-testid="profile-save-btn">SAVE CREDENTIALS</button>
            </div>
          </form>
        </section>

        <section class="hub-profile-filterbar" aria-label="Floor Mastery Filter">
          <div class="hub-profile-filter-pills">
            ${floorFiltersHtml}
          </div>
          <button type="button" class="hub-profile-btn" data-action="toggle-sort">
            SORT: ${this._sortMode === 'order' ? 'FLOOR ORDER' : 'MASTERY %'}
          </button>
        </section>

        <section class="hub-profile-wings-grid" aria-label="Store Wing Mastery">
          ${wingsHtml}
        </section>

        <section class="hub-profile-recent" aria-label="Recent Shifts">
          <div class="hub-profile-recent-head">
            <h3 class="hub-profile-recent-title">RECENT CLOCK-OUT DOSSIERS</h3>
            <div class="hub-profile-mast-actions">
              <button type="button" class="hub-profile-link-btn" data-action="goto-run-history" data-floor-id="all">
                FULL SHIFT LOG →
              </button>
              <button type="button" class="hub-profile-link-btn" data-action="goto-inventory">
                ATTACHE LOCKER →
              </button>
            </div>
          </div>
          <div class="hub-profile-recent-list">
            ${recentHtml}
          </div>
        </section>
      </div>
    `;

    this._tooltipCleanup = attachChartTooltips(this.container);
  }
}
