import { DATA_STATES } from '../../../data/contracts.js';
import {
  escapeHtml,
  formatCountdown,
  formatNumber,
  renderEmptyBlock,
  renderErrorBlock,
  renderLoadingBlock,
  shouldShowLoadingSpinner,
} from '../../shared/uiHelpers.js';

const SCOPE = 'daily-challenges';
function renderTierBadgeSvg(tier) {
  if (tier === 'NIGHTMARE') {
    return `
      <svg viewBox="0 0 24 24" class="hub-dc-tier-svg" aria-hidden="true">
        <polygon points="12,2 21,8 18,21 6,21 3,8" fill="#450a0a" stroke="#dc2626" stroke-width="1.8"/>
        <circle cx="9" cy="11" r="1.6" fill="#facc15"/>
        <circle cx="15" cy="11" r="1.6" fill="#facc15"/>
        <path d="M8 16 L12 14 L16 16" fill="none" stroke="#fca5a5" stroke-width="1.6"/>
      </svg>
    `;
  }
  if (tier === 'HAZARD') {
    return `
      <svg viewBox="0 0 24 24" class="hub-dc-tier-svg" aria-hidden="true">
        <polygon points="12,3 22,20 2,20" fill="#2e2307" stroke="#facc15" stroke-width="1.8"/>
        <line x1="12" y1="9" x2="12" y2="14.5" stroke="#facc15" stroke-width="2" stroke-linecap="round"/>
        <circle cx="12" cy="17.5" r="1.2" fill="#facc15"/>
      </svg>
    `;
  }
  return `
    <svg viewBox="0 0 24 24" class="hub-dc-tier-svg" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="2" fill="#181c24" stroke="#eae4d2" stroke-width="1.8"/>
      <path d="M8 12 L11 15 L16 9" fill="none" stroke="#eae4d2" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `;
}

/**
 * Hades Mirror-of-Night inspired Midnight Shift Notice Board with 7-day streak milestones
 * and single-column typographic directive rows.
 */
export class DailyChallengesScreen {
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
    this._data = null;
    this._timerId = null;
    this._busy = false;
    this._onClick = null;
  }

  async mount(container) {
    if (!container) return;
    this._container = container;
    this._unmounted = false;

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
        this._load({ showLoading: true });
        return;
      }

      const resetBtn = ev.target.closest('[data-action="reset-filters"]');
      if (resetBtn) {
        if (this.dataService?.getSimulatedState?.(SCOPE) === DATA_STATES.EMPTY) {
          this.dataService.setSimulatedState(SCOPE, DATA_STATES.NORMAL);
        }
        if (this.dataService?.getSimulatedState?.('global') === DATA_STATES.EMPTY) {
          this.dataService.setSimulatedState('global', DATA_STATES.NORMAL);
        }
        this._load({ showLoading: true });
        return;
      }

      if (this._busy) return;

      const streakBtn = ev.target.closest('[data-claim-streak]');
      if (streakBtn && !streakBtn.disabled) {
        const day = Number(streakBtn.dataset.claimStreak);
        if (!Number.isFinite(day)) return;
        this._busy = true;
        try {
          const res = await this.dataService.claimStreakMilestone(day);
          if (this._unmounted) return;
          if (res?.ok) {
            this._data = res.dailyChallenges || this._data;
            this.notify?.({
              tag: 'SHIFT STREAK',
              message: `Day ${day} Streak Milestone claimed (+${res.payout} ★)`,
              tone: 'success',
            });
            this._render();
          }
        } catch (err) {
          if (!this._unmounted) {
            this.notify?.({
              tag: 'ERROR',
              message: err?.message || 'Unable to claim streak milestone.',
              tone: 'danger',
            });
          }
        } finally {
          this._busy = false;
        }
        return;
      }

      const claimBtn = ev.target.closest('[data-dc-claim]');
      if (claimBtn && !claimBtn.disabled) {
        const id = claimBtn.dataset.dcClaim;
        this._busy = true;
        try {
          const res = await this.dataService.claimDailyChallenge(id);
          if (this._unmounted) return;
          if (res?.ok) {
            this._data = res.dailyChallenges || this._data;
            this.notify?.({
              tag: 'DIRECTIVE COMPLETE',
              message: `Directive payout credited (+${res.payout} ★)`,
              tone: 'success',
            });
            this._render();
          }
        } catch (err) {
          if (!this._unmounted) {
            this.notify?.({
              tag: 'ERROR',
              message: err?.message || 'Failed to claim directive.',
              tone: 'danger',
            });
          }
        } finally {
          this._busy = false;
        }
        return;
      }

      const simBtn = ev.target.closest('[data-dc-advance]');
      if (simBtn && !simBtn.disabled) {
        const id = simBtn.dataset.dcAdvance;
        this._busy = true;
        try {
          const res = await this.dataService.advanceDailyChallenge(id, 1);
          if (this._unmounted) return;
          if (res?.ok) {
            this._data = res.dailyChallenges || this._data;
            if (res.directive && res.directive.progress >= res.directive.target) {
              this.notify?.({
                tag: 'MIRROR SIGNAL',
                message: `"${res.directive.title}" ready to claim!`,
                tone: 'success',
              });
            }
            this._render();
          }
        } finally {
          this._busy = false;
        }
        return;
      }

      const rerollBtn = ev.target.closest('[data-dc-reroll]');
      if (rerollBtn && !rerollBtn.disabled) {
        const id = rerollBtn.dataset.dcReroll;
        this._busy = true;
        try {
          const res = await this.dataService.rerollDailyChallenge(id);
          if (this._unmounted) return;
          if (res?.ok) {
            this._data = res.dailyChallenges || this._data;
            this.notify?.({
              tag: 'MIRROR REROLL',
              message: 'Issued replacement night directive.',
              tone: 'info',
            });
            this._render();
          }
        } finally {
          this._busy = false;
        }
      }
    };

    this._container.addEventListener('click', this._onClick);
  }

  _clearTimer() {
    if (this._timerId !== null) {
      clearInterval(this._timerId);
      this._timerId = null;
    }
  }

  _startCountdownTimer() {
    this._clearTimer();
    const updateClock = () => {
      if (this._unmounted || !this._container) return;
      const el = this._container.querySelector('[data-dc-countdown]');
      if (el && this._data?.resetAtIso) {
        el.textContent = formatCountdown(this._data.resetAtIso);
      }
    };
    updateClock();
    this._timerId = setInterval(updateClock, 1000);
  }

  async _load({ showLoading = false } = {}) {
    if (!this._container || this._unmounted) return;
    const token = ++this._loadToken;
    if (
      shouldShowLoadingSpinner(this.dataService, SCOPE) &&
      (showLoading || this.dataService?.getSimulatedState?.(SCOPE) === DATA_STATES.LOADING)
    ) {
      this._clearTimer();
      this._container.innerHTML = renderLoadingBlock(
        'SYNCING NIGHT SHIFT NOTICE BOARD...'
      );
    }

    try {
      const result = await this.dataService.getDailyChallenges();
      if (this._unmounted || token !== this._loadToken || !this._container) return;
      this._data = result;
      this._render();
    } catch (err) {
      if (this._unmounted || token !== this._loadToken || !this._container) return;
      this._clearTimer();
      this._container.innerHTML = renderErrorBlock({
        title: 'NOTICE BOARD LINK LOST',
        message: err?.message || 'Unable to synchronize Puregold Branch #13 directives.',
      });
    }
  }

  _render() {
    if (!this._container || this._unmounted) return;
    const data = this._data || {};
    const directives = Array.isArray(data.directives) ? data.directives : [];
    const streakTargets = Array.isArray(data.streakTargets) ? data.streakTargets : [];
    const streakDays = Number(data.streakDays) || 0;

    if (directives.length === 0 && streakTargets.length === 0) {
      this._clearTimer();
      this._container.innerHTML = renderEmptyBlock({
        title: 'NO NIGHT DIRECTIVES ISSUED',
        subtitle: 'Mirror of Night directive board is empty for this shift cycle.',
        actionLabel: 'Reload Board',
        actionAttr: 'data-action="reset-filters"',
      });
      return;
    }

    const streakNodesHtml = streakTargets
      .map((s) => {
        const isClaimed = Boolean(s.claimed);
        const isClaimable = !isClaimed && streakDays >= s.day;
        const cls = isClaimed
          ? 'is-claimed'
          : isClaimable
            ? 'is-claimable'
            : '';
        const statusTag = isClaimed
          ? '✓ CLAIMED'
          : isClaimable
            ? 'CLAIM NOW'
            : 'LOCKED';

        if (isClaimable) {
          return `
            <button
              type="button"
              class="hub-streak-node ${cls}"
              data-claim-streak="${s.day}"
              data-testid="streak-node-day-${s.day}"
            >
              <span class="hub-streak-day">DAY ${s.day}</span>
              <strong class="hub-streak-reward">+${s.rewardStamps} ★</strong>
              <span class="hub-streak-tag">${statusTag}</span>
            </button>
          `;
        }
        return `
          <div
            class="hub-streak-node ${cls}"
            data-testid="streak-node-day-${s.day}"
          >
            <span class="hub-streak-day">DAY ${s.day}</span>
            <strong class="hub-streak-reward">+${s.rewardStamps} ★</strong>
            <span class="hub-streak-tag">${statusTag}</span>
          </div>
        `;
      })
      .join('');

    const rowsHtml = directives
      .map((dc) => {
        const target = Math.max(1, Number(dc.target) || 1);
        const progress = Math.min(target, Math.max(0, Number(dc.progress) || 0));
        const pct = Math.round((progress / target) * 100);
        const isReady = !dc.claimed && progress >= target;
        const rowCls = dc.claimed
          ? 'is-claimed'
          : isReady
            ? 'is-ready'
            : '';

        let actionHtml = '';
        if (dc.claimed) {
          actionHtml = '<span class="hub-dc-claimed-seal">✓ STAMPED</span>';
        } else if (isReady) {
          actionHtml = `
            <button
              type="button"
              class="hub-dc-btn hub-dc-btn--claim"
              data-dc-claim="${escapeHtml(dc.id)}"
              data-testid="dc-claim-${escapeHtml(dc.id)}"
            >CLAIM +${dc.rewardStamps} ★</button>
          `;
        } else {
          actionHtml = `
            <button
              type="button"
              class="hub-dc-btn"
              data-dc-advance="${escapeHtml(dc.id)}"
              data-testid="dc-advance-${escapeHtml(dc.id)}"
              title="Simulate +1 directive progress"
            >SIMULATE +1</button>
            <button
              type="button"
              class="hub-dc-btn hub-dc-btn--reroll"
              data-dc-reroll="${escapeHtml(dc.id)}"
              data-testid="dc-reroll-${escapeHtml(dc.id)}"
            >REROLL</button>
          `;
        }

        return `
          <article
            class="hub-dc-row ${rowCls}"
            data-tier="${escapeHtml(dc.tier)}"
            data-testid="dc-row-${escapeHtml(dc.id)}"
          >
            <div class="hub-dc-tier">
              ${renderTierBadgeSvg(dc.tier)}
              <span class="hub-dc-tier-label">${escapeHtml(dc.tier)}</span>
            </div>

            <div class="hub-dc-info">
              <h3 class="hub-dc-title">${escapeHtml(dc.title)}</h3>
              <p class="hub-dc-desc">${escapeHtml(dc.desc)}</p>
            </div>

            <div class="hub-dc-progress-col">
              <div class="hub-dc-progress-nums">
                <span>QUOTA</span>
                <span>${formatNumber(progress)} / ${formatNumber(target)}</span>
              </div>
              <div class="hub-dc-bar-track">
                <div class="hub-dc-bar-fill" style="width:${pct}%"></div>
              </div>
            </div>

            <span class="hub-dc-reward-pill">+${dc.rewardStamps} ★</span>

            <div class="hub-dc-actions">${actionHtml}</div>
          </article>
        `;
      })
      .join('');

    this._container.innerHTML = `
      <section class="hub-dc" data-testid="daily-challenges-screen">
        <div class="hub-mirror-frame">
          <span class="hub-mirror-corner hub-mirror-corner--tl" aria-hidden="true"></span>
          <span class="hub-mirror-corner hub-mirror-corner--tr" aria-hidden="true"></span>
          <span class="hub-mirror-corner hub-mirror-corner--bl" aria-hidden="true"></span>
          <span class="hub-mirror-corner hub-mirror-corner--br" aria-hidden="true"></span>

          <header class="hub-mirror-header">
            <div class="hub-mirror-seal-wrap">
              <div class="hub-mirror-rivets" aria-hidden="true">
                <span class="hub-mirror-rivet hub-mirror-rivet--brass"></span>
                <span class="hub-mirror-rivet hub-mirror-rivet--crimson"></span>
              </div>
              <div class="hub-mirror-seal" aria-hidden="true">
                <svg width="26" height="26" viewBox="0 0 28 28">
                  <polygon points="14,2 25,14 14,26 3,14" fill="none" stroke="#facc15" stroke-width="1.8"/>
                  <circle cx="14" cy="14" r="4.5" fill="#dc2626" stroke="#eae4d2" stroke-width="1.4"/>
                </svg>
              </div>
              <div>
                <span class="hub-mirror-kicker">PUREGOLD BRANCH #13 // MIRROR OF NIGHT</span>
                <h2 class="hub-mirror-title">NIGHT SHIFT DIRECTIVE BOARD</h2>
              </div>
            </div>

            <div class="hub-mirror-timer-box">
              <span class="hub-mirror-timer-label">RESET IN</span>
              <strong class="hub-mirror-timer-val" data-dc-countdown data-testid="dc-countdown">${escapeHtml(formatCountdown(data.resetAtIso))}</strong>
              <div class="hub-mirror-rivets" aria-hidden="true">
                <span class="hub-mirror-rivet hub-mirror-rivet--crimson"></span>
                <span class="hub-mirror-rivet hub-mirror-rivet--brass"></span>
              </div>
            </div>
          </header>

          <section class="hub-streak-bar" aria-label="7-Day Shift Streak Milestones">
            <div class="hub-streak-head">
              <span>7-DAY SHIFT STREAK TRACKER</span>
              <strong>CURRENT STREAK: ${streakDays} / 7 NIGHTS</strong>
            </div>
            <div class="hub-streak-nodes" data-testid="dc-streak-nodes">
              ${streakNodesHtml}
            </div>
          </section>

          <section class="hub-dc-ledger" aria-label="Active Directives" data-testid="dc-directives-list">
            ${rowsHtml}
          </section>
        </div>
      </section>
    `;

    this._startCountdownTimer();
  }

  unmount() {
    this._unmounted = true;
    this._loadToken += 1;
    this._clearTimer();
    if (this._container) {
      if (this._onClick) this._container.removeEventListener('click', this._onClick);
      this._container.innerHTML = '';
    }
    this._onClick = null;
    this._container = null;
  }
}
