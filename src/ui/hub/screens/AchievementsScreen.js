import { DATA_STATES } from '../../../data/contracts.js';
import { renderMasteryRing } from '../../shared/svgCharts.js';
import {
  escapeHtml,
  formatNumber,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

const SCOPE = 'achievements';
const CATEGORIES = [
  { id: 'all', label: 'ALL' },
  { id: 'survival', label: 'SURVIVAL' },
  { id: 'combat', label: 'COMBAT' },
  { id: 'relics', label: 'RELICS' },
  { id: 'exploration', label: 'EXPLORATION' },
  { id: 'secret', label: 'SECRET' },
];

const STATUSES = [
  { id: 'all', label: 'ALL' },
  { id: 'claimable', label: 'CLAIMABLE' },
  { id: 'unlocked', label: 'UNLOCKED' },
  { id: 'locked', label: 'LOCKED' },
];

const CATEGORY_COLORS = {
  survival: '#16a34a',
  combat: '#dc2626',
  relics: '#facc15',
  exploration: '#38bdf8',
  secret: '#f87171',
};

function renderMedalEmblem(category, railColor, isUnlocked, isSecretLocked) {
  const stroke = isSecretLocked ? '#71717a' : isUnlocked ? railColor : 'rgba(234,228,210,0.42)';
  const coreFill = isSecretLocked
    ? 'rgba(24,24,27,0.85)'
    : isUnlocked
      ? railColor
      : 'rgba(234,228,210,0.12)';
  let motif = '';

  if (isSecretLocked) {
    motif = `
      <rect x="13" y="18" width="14" height="12" rx="1.5" fill="#18181b" stroke="${stroke}" stroke-width="1.6"/>
      <path d="M16 18 V14 A4 4 0 0 1 24 14 V18" fill="none" stroke="${stroke}" stroke-width="1.8"/>
      <circle cx="20" cy="23.5" r="1.6" fill="#dc2626"/>
    `;
  } else if (category === 'combat') {
    motif = `
      <polygon points="20,7 23.5,15.5 32.5,16 25.5,22 28,31 20,26 12,31 14.5,22 7.5,16 16.5,15.5"
        fill="${coreFill}" fill-opacity="0.24" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round"/>
      <line x1="12" y1="28" x2="28" y2="12" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>
      <line x1="12" y1="12" x2="28" y2="28" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>
    `;
  } else if (category === 'survival') {
    motif = `
      <path d="M20 7 L31 11.5 V20.5 C31 26.8 26.2 31.2 20 33.5 C13.8 31.2 9 26.8 9 20.5 V11.5 Z"
        fill="${coreFill}" fill-opacity="0.22" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M20 14 V26 M14 20 H26" stroke="${stroke}" stroke-width="2.4" stroke-linecap="square"/>
    `;
  } else if (category === 'relics') {
    motif = `
      <polygon points="20,6 24,13 32,12 28,19 33,26 25,27 20,34 15,27 7,26 12,19 8,12 16,13"
        fill="${coreFill}" fill-opacity="0.24" stroke="${stroke}" stroke-width="1.5" stroke-linejoin="round"/>
      <polygon points="20,13 25,20 20,27 15,20" fill="${isUnlocked ? railColor : 'none'}" stroke="${stroke}" stroke-width="1.5"/>
    `;
  } else if (category === 'exploration') {
    motif = `
      <circle cx="20" cy="20" r="11.5" fill="${coreFill}" fill-opacity="0.16" stroke="${stroke}" stroke-width="1.5" stroke-dasharray="3 2"/>
      <polygon points="20,8 23,17 32,20 23,23 20,32 17,23 8,20 17,17"
        fill="${coreFill}" fill-opacity="0.3" stroke="${stroke}" stroke-width="1.4" stroke-linejoin="round"/>
      <circle cx="20" cy="20" r="2.2" fill="${stroke}"/>
    `;
  } else {
    motif = `
      <circle cx="20" cy="20" r="11" fill="${coreFill}" fill-opacity="0.2" stroke="${stroke}" stroke-width="1.6"/>
      <path d="M11 20 Q20 12 29 20 Q20 28 11 20 Z" fill="none" stroke="${stroke}" stroke-width="1.6"/>
      <circle cx="20" cy="20" r="3" fill="${stroke}"/>
    `;
  }

  return `
    <div class="hub-ach-hanger" aria-hidden="true">
      <div class="hub-ach-cloth-ribbon"></div>
      <div class="hub-ach-eyelet"></div>
      <svg class="hub-ach-medal-svg" viewBox="0 0 40 40" width="38" height="38">
        <circle cx="20" cy="20" r="18" fill="#090b0f" stroke="${stroke}" stroke-width="1.4" stroke-opacity="0.65"/>
        ${motif}
      </svg>
    </div>
  `;
}

/**
 * Commendation Ribbons & Stamp Claim Ledger for Puregold Branch #13 achievements.
 */
export class AchievementsScreen {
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

    this._category = 'all';
    this._status = 'all';
    this._search = '';
    this._claimingId = null;

    this._data = null;
    this._onClick = null;
    this._onInput = null;
  }

  async mount(container, params = {}) {
    if (!container) return;
    this._container = container;
    this._unmounted = false;
    this._hasFrame = false;

    if (params?.category) this._category = params.category;
    if (params?.status) this._status = params.status;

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
        this._category = 'all';
        this._status = 'all';
        this._search = '';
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

      const catBtn = ev.target.closest('[data-ach-category]');
      if (catBtn) {
        const nextCat = catBtn.dataset.achCategory;
        if (nextCat && nextCat !== this._category) {
          this._category = nextCat;
          this._syncFilterButtons();
          this._load({ showLoading: false });
        }
        return;
      }

      const statusBtn = ev.target.closest('[data-ach-status]');
      if (statusBtn) {
        const nextStatus = statusBtn.dataset.achStatus;
        if (nextStatus && nextStatus !== this._status) {
          this._status = nextStatus;
          this._syncFilterButtons();
          this._load({ showLoading: false });
        }
        return;
      }

      const claimBtn = ev.target.closest('[data-claim-ach]');
      if (claimBtn && !claimBtn.disabled) {
        const achId = claimBtn.dataset.claimAch;
        if (!achId || this._claimingId) return;
        this._claimingId = achId;
        claimBtn.disabled = true;
        try {
          const res = await this.dataService.claimAchievement(achId);
          if (this._unmounted) return;
          if (res?.ok) {
            this.notify?.({
              tag: 'COMMENDATION',
              message: `Claimed "${res.achievement?.title || achId}" (+${res.payout} ★)`,
              tone: 'success',
            });
            await this._load({ showLoading: false });
          } else {
            this.notify?.({
              tag: 'COMMENDATION',
              message: 'Unable to claim commendation right now.',
              tone: 'warning',
            });
            claimBtn.disabled = false;
          }
        } catch (err) {
          if (!this._unmounted) {
            this.notify?.({
              tag: 'ERROR',
              message: err?.message || 'Claim failed.',
              tone: 'danger',
            });
            claimBtn.disabled = false;
          }
        } finally {
          this._claimingId = null;
        }
      }
    };

    this._onInput = (ev) => {
      const searchEl = ev.target.closest('[data-ach-search]');
      if (!searchEl) return;
      this._search = searchEl.value || '';
      this._load({ showLoading: false });
    };

    this._container.addEventListener('click', this._onClick);
    this._container.addEventListener('input', this._onInput);
  }

  _syncFilterButtons() {
    if (!this._container) return;
    for (const btn of this._container.querySelectorAll('[data-ach-category]')) {
      btn.classList.toggle('is-active', btn.dataset.achCategory === this._category);
    }
    for (const btn of this._container.querySelectorAll('[data-ach-status]')) {
      btn.classList.toggle('is-active', btn.dataset.achStatus === this._status);
    }
  }

  async _load({ showLoading = false } = {}) {
    if (!this._container || this._unmounted) return;
    const token = ++this._loadToken;
    const isSimLoading =
      this.dataService?.getSimulatedState?.(SCOPE) === DATA_STATES.LOADING;

    if (shouldShowLoadingSpinner(this.dataService, SCOPE) && (showLoading || !this._hasFrame || isSimLoading)) {
      this._container.innerHTML = renderLoadingBlock(
        'AUDITING COMMENDATION RIBBONS...'
      );
      this._hasFrame = false;
    }

    try {
      const result = await this.dataService.getAchievements({
        category: this._category,
        status: this._status,
        search: this._search,
      });
      if (this._unmounted || token !== this._loadToken || !this._container) return;

      this._data = result;
      if (!this._hasFrame) {
        this._renderFrame();
      }
      this._renderContent();
    } catch (err) {
      if (this._unmounted || token !== this._loadToken || !this._container) return;
      this._hasFrame = false;
      this._container.innerHTML = renderErrorBlock({
        title: 'COMMENDATION LEDGER OFFLINE',
        message: err?.message || 'Could not retrieve Puregold Branch #13 medals.',
      });
    }
  }

  _renderFrame() {
    if (!this._container) return;

    const catHtml = CATEGORIES.map(
      (c) => `
        <button
          type="button"
          class="hub-ach-pill${this._category === c.id ? ' is-active' : ''}"
          data-ach-category="${c.id}"
          data-testid="ach-cat-${c.id}"
        >${escapeHtml(c.label)}</button>
      `
    ).join('');

    const statusHtml = STATUSES.map(
      (s) => `
        <button
          type="button"
          class="hub-ach-pill${this._status === s.id ? ' is-active' : ''}"
          data-ach-status="${s.id}"
          data-testid="ach-status-${s.id}"
        >${escapeHtml(s.label)}</button>
      `
    ).join('');

    this._container.innerHTML = `
      <section class="hub-ach" data-testid="achievements-screen">
        <header class="hub-ach-banner" data-ach-banner></header>

        <div class="hub-ach-controls">
          <div class="hub-ach-pills" role="tablist" aria-label="Achievement Categories">
            ${catHtml}
          </div>
          <div class="hub-ach-right-controls">
            <div class="hub-ach-pills" role="group" aria-label="Achievement Status Filter">
              ${statusHtml}
            </div>
            <input
              type="search"
              class="hub-ach-search"
              data-ach-search
              data-testid="ach-search-input"
              placeholder="Search badge, medal, directive..."
              value="${escapeHtml(this._search)}"
              aria-label="Search achievements"
            />
          </div>
        </div>

        <div data-ach-body></div>
      </section>
    `;
    this._hasFrame = true;
  }

  _renderContent() {
    if (!this._container) return;
    const bannerEl = this._container.querySelector('[data-ach-banner]');
    const bodyEl = this._container.querySelector('[data-ach-body]');
    if (!bannerEl || !bodyEl) return;

    const stats = this._data?.stats || {
      total: 0,
      unlocked: 0,
      claimable: 0,
      completionPct: 0,
      unclaimedStamps: 0,
    };
    const items = Array.isArray(this._data?.items) ? this._data.items : [];

    bannerEl.innerHTML = `
      <div class="hub-ach-banner-left">
        ${renderMasteryRing(stats.completionPct, `${stats.completionPct}%`, 74)}
        <div>
          <span class="hub-ach-kicker">PUREGOLD #13 // SERVICE COMMENDATIONS</span>
          <h2 class="hub-ach-title">NIGHT-SHIFT MEDALS &amp; RIBBONS</h2>
          <div class="hub-ach-unlocked-stat" data-testid="ach-unlocked-count">
            <strong>${stats.unlocked} / ${stats.total}</strong> UNLOCKED (${stats.completionPct}%)
          </div>
        </div>
      </div>

      <div class="hub-ach-alert${stats.unclaimedStamps > 0 ? '' : ' is-clear'}" data-testid="ach-claimable-alert">
        ${
          stats.unclaimedStamps > 0
            ? `<span>★ Claimable: +${formatNumber(stats.unclaimedStamps)} ★ (${stats.claimable} READY)</span>`
            : '<span>✓ ALL UNLOCKED STAMPS CLAIMED</span>'
        }
      </div>
    `;

    if (items.length === 0) {
      bodyEl.innerHTML = renderEmptyBlock({
        title: 'NO COMMENDATIONS FOUND',
        subtitle:
          stats.total === 0
            ? 'Achievement archive returned an empty dataset.'
            : 'No medals match your selected category, status, or search filter.',
        actionLabel: 'Reset Filters',
        actionAttr: 'data-action="reset-filters"',
      });
      return;
    }

    const ribbonsHtml = items
      .map((ach) => {
        const railColor = CATEGORY_COLORS[ach.category] || '#eae4d2';
        const isClaimable = Boolean(ach.unlocked && !ach.claimed);
        const isSecretLocked = Boolean(ach.secret && !ach.unlocked);
        const target = Math.max(1, Number(ach.target) || 1);
        const progress = Math.min(target, Math.max(0, Number(ach.progress) || 0));
        const pct = isSecretLocked ? 0 : Math.round((progress / target) * 100);

        const titleText = isSecretLocked ? 'CLASSIFIED DIRECTIVE' : ach.title;
        const descText = isSecretLocked
          ? 'CLASSIFIED DIRECTIVE — COMPLETE FIELD ANOMALY TO DECRYPT'
          : ach.desc;
        const progressLabel = isSecretLocked
          ? 'ENCRYPTED'
          : `${formatNumber(progress)} / ${formatNumber(target)}`;

        let actionHtml = '';
        if (isClaimable) {
          actionHtml = `
            <button
              type="button"
              class="hub-ach-claim-btn"
              data-claim-ach="${escapeHtml(ach.id)}"
              data-testid="claim-ach-${escapeHtml(ach.id)}"
            >CLAIM +${ach.rewardStamps} ★</button>
          `;
        } else if (ach.claimed) {
          actionHtml = '<span class="hub-ach-status-seal is-claimed">✓ CLAIMED</span>';
        } else {
          actionHtml = '<span class="hub-ach-status-seal">LOCKED</span>';
        }

        const stateCls = isClaimable
          ? ' is-claimable'
          : ach.unlocked
            ? ' is-unlocked'
            : ' is-locked';

        return `
          <article
            class="hub-ach-ribbon${stateCls}${isSecretLocked ? ' is-secret-locked' : ''}"
            style="--ach-rail:${railColor}"
            data-testid="ach-card-${escapeHtml(ach.id)}"
          >
            <div class="hub-ach-plaque-row">
              ${renderMedalEmblem(ach.category, railColor, Boolean(ach.unlocked), isSecretLocked)}
              <div class="hub-ach-copy">
                <div class="hub-ach-ribbon-top">
                  <div class="hub-ach-code-wrap">
                    <span class="hub-ach-code">${escapeHtml(ach.badgeCode)}</span>
                    <span class="hub-ach-cat-tag">${escapeHtml(ach.category)}</span>
                  </div>
                  <span class="hub-ach-reward">+${ach.rewardStamps} ★</span>
                </div>
                <h3 class="hub-ach-name">${escapeHtml(titleText)}</h3>
                <p class="hub-ach-desc">${escapeHtml(descText)}</p>
              </div>
            </div>

            <footer class="hub-ach-footer">
              <div class="hub-ach-progress-wrap">
                <div class="hub-ach-progress-meta">
                  <span>${isSecretLocked ? 'CLEARANCE SEALED' : 'PROGRESS'}</span>
                  <span>${escapeHtml(progressLabel)}</span>
                </div>
                <div class="hub-ach-bar-track">
                  <div class="hub-ach-bar-fill" style="width:${pct}%"></div>
                  <div class="hub-ach-bar-ticks" aria-hidden="true"></div>
                </div>
              </div>
              ${actionHtml}
            </footer>
          </article>
        `;
      })
      .join('');

    bodyEl.innerHTML = `<div class="hub-ach-grid" data-testid="ach-ribbon-list">${ribbonsHtml}</div>`;
  }

  unmount() {
    this._unmounted = true;
    this._loadToken += 1;
    if (this._container) {
      if (this._onClick) this._container.removeEventListener('click', this._onClick);
      if (this._onInput) this._container.removeEventListener('input', this._onInput);
      this._container.innerHTML = '';
    }
    this._onClick = null;
    this._onInput = null;
    this._container = null;
  }
}
