import {
  HUD_ICONS,
  RARITY_CONFIG,
  SKILLS,
  SKILL_IDS,
  STORE_FLOORS,
  WEAPON_SPRITES,
  formatTime,
  getWeaponDamage,
  getWeaponDisplayName,
} from '../config/catalog.js';
import { EVENTS } from '../state/events.js';
import { canHandleShortcut } from './shared/uiNavigation.js';
import { escapeHtml } from './shared/uiHelpers.js';

/**
 * Derives a shift performance rank & verdict from end-of-run combat telemetry.
 */
function computeShiftGrade(state = {}) {
  const timeSec = Math.max(0, Number(state.combatTimeElapsed) || 0);
  const kills = Math.max(0, Number(state.kills) || 0);
  const bosses = Math.max(0, Number(state.bossKills) || 0);
  const loops = Math.max(1, (Number(state.timeLoopCount) || 0) + 1);
  const score = timeSec + kills * 0.45 + bosses * 85 + (loops - 1) * 90;

  if (score >= 420) {
    return {
      grade: 'S',
      kicker: 'LEGENDARY CLOSER // TOP CLEARANCE',
      title: 'NIGHT SHIFT IMMORTAL',
    };
  }
  if (score >= 280) {
    return {
      grade: 'A',
      kicker: 'SENIOR STOCKER // HIGH OUTPUT',
      title: 'AISLE ENFORCER',
    };
  }
  if (score >= 170) {
    return {
      grade: 'B',
      kicker: 'SOLID SHIFT // ABOVE QUOTA',
      title: 'CERTIFIED CLERK',
    };
  }
  if (score >= 80) {
    return {
      grade: 'C',
      kicker: 'SURVIVED INITIAL BLACKOUT',
      title: 'PROBATIONARY SHIFT',
    };
  }
  return {
    grade: 'D',
    kicker: 'EARLY FLOOR OVERRUN',
    title: 'CLOCKED OUT EARLY',
  };
}

/**
 * Renders the end-of-shift Game Over stage harmonized with the Main Menu's
 * painterly ink-spine, diagonal slashes, distressed torn-strip menu, and
 * thermal supermarket shift receipt with choreographed entrance animations.
 */
export class EndScreen {
  /**
   * @param {{ root: HTMLElement, runState: import('../state/runState.js').RunState, bus: import('../state/events.js').EventBus }} options
   */
  constructor({ root, runState, bus }) {
    this.root = root;
    this.runState = runState;
    this.bus = bus;

    this.el = document.createElement('div');
    this.el.className = 'overlay-screen overlay-screen--end';
    this.el.dataset.screen = 'end';

    this._rafId = null;
    this._animatedRunKey = null;
    this._lastPhase = null;

    this._onClick = (event) => {
      const btn = event.target.closest('[data-testid="play-again-btn"]');
      if (btn) {
        this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
        this.runState.restartRun();
        return;
      }
      if (event.target.closest('[data-action="retry-seed"]')) {
        this.runState.restartRun({ sameSeed: true });
        return;
      }
      if (event.target.closest('[data-action="copy-seed"]')) {
        const seed = this.runState.getSnapshot().runSeed;
        if (seed != null && navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(String(seed)).then(() => {
            const status = this.el.querySelector('[data-copy-status]');
            if (status) status.textContent = 'Seed copied';
          }).catch(() => {
            const field = this.el.querySelector('[data-shift-seed]');
            field?.focus();
            field?.select();
          });
        }
        return;
      }
      if (event.target.closest('[data-action="return-title"]')) {
        this.runState.resetToTitle();
        return;
      }
      const upgradesBtn = event.target.closest('[data-action="goto-upgrades"]');
      if (upgradesBtn) {
        this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
        this.bus?.emit('ui:title_view', 'upgrades');
        this.runState.resetToTitle();
        return;
      }
      const handbookBtn = event.target.closest('[data-action="goto-handbook"]');
      if (handbookBtn) {
        this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
        this.bus?.emit('ui:title_view', 'handbook');
        this.runState.resetToTitle();
        return;
      }
      const dossierBtn = event.target.closest('[data-action="open-run-summary"]');
      if (dossierBtn) {
        this.bus?.emit(EVENTS.UI_SFX, { kind: 'click' });
        this.bus?.emit('ui:open_hub', { screen: 'run-summary' });
      }
    };
    this.el.addEventListener('click', this._onClick);

    this._onKeyDown = (event) => {
      if (this._lastPhase !== 'gameover' || !canHandleShortcut(event, this.el)
        || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key?.toLowerCase() === 'r') {
        event.preventDefault();
        this.el.querySelector('[data-testid="play-again-btn"]')?.click();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        this.el.querySelector('[data-action="return-title"]')?.click();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown);
    }

    this._unsub = this.bus.on(EVENTS.STATE_CHANGED, (state) => {
      this.render(state);
    });

    this.render(this.runState.getSnapshot());
  }

  _cancelCounterAnimation() {
    if (this._rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this._rafId);
    }
    this._rafId = null;
  }

  /**
   * Formats visited store floors into a compact thermal-receipt string.
   */
  _formatFloorsVisited(floorsVisited, floorNumber) {
    const list =
      Array.isArray(floorsVisited) && floorsVisited.length > 0
        ? floorsVisited
        : ['main_market'];
    const codes = list.map((id) => STORE_FLOORS[id]?.code || id);
    const deptWord = list.length === 1 ? 'floor' : 'floors';
    const reachedNote = floorNumber > list.length ? ` · Floor ${floorNumber}` : '';
    return `${codes.join(' → ')} (${list.length} ${deptWord}${reachedNote})`;
  }

  /**
   * Renders the final weapon loadout rows with real sprite thumbnails and stamps.
   */
  _renderWeaponsList(weapons, damageMultiplier = 1) {
    if (!weapons || weapons.length === 0) {
      return '<div class="end-weapon-row"><span>No weapons equipped</span></div>';
    }

    return weapons
      .map((weapon) => {
        const rarityCfg = RARITY_CONFIG[weapon.rarity] || RARITY_CONFIG.common;
        const isRare = weapon.rarity === 'rare';
        const isRelic = (weapon.tier || 1) >= 3;
        const dmg = Math.round(getWeaponDamage(weapon) * (damageMultiplier || 1));
        const name = getWeaponDisplayName(weapon);
        const spriteSrc = WEAPON_SPRITES[weapon.id] || WEAPON_SPRITES.cart;

        return `
          <div class="end-weapon-row${isRare ? ' is-rare' : ''}${isRelic ? ' is-relic' : ''}">
            <div class="end-weapon-ident">
              <img class="end-weapon-sprite" src="${spriteSrc}" alt="${name}" />
              <div>
                <strong class="end-weapon-name">${name}</strong>
                <div class="receipt-weapon-tags">
                  <span class="ink-badge ${isRelic ? 'ink-badge--relic' : 'ink-badge--green'}">${
                    isRelic ? 'RELIC T3 ★' : `TIER ${weapon.tier}`
                  }</span>
                  <span class="ink-badge ${isRare ? 'ink-badge--foil' : 'ink-badge--newsprint'}">
                    ${rarityCfg.label.toUpperCase()} ${rarityCfg.multiplier.toFixed(1)}×
                  </span>
                </div>
              </div>
            </div>
            <span class="receipt-dmg-tag">${dmg} DMG</span>
          </div>
        `;
      })
      .join('');
  }

  /**
   * Renders all acquired Checkout Roulette skill stack badges for the final receipt.
   */
  _renderSkillsRow(buffs) {
    const badges = [];
    for (const skillId of SKILL_IDS) {
      const stacks = buffs?.[skillId] ?? 0;
      if (stacks <= 0) continue;
      const def = SKILLS[skillId];
      badges.push(
        `<span class="ink-badge ink-badge--green">${def.name} ×${stacks}</span>`
      );
    }

    if (badges.length === 0) {
      return '<span class="ink-badge ink-badge--newsprint">No shift skills drafted</span>';
    }
    return badges.join('');
  }

  /**
   * Smoothly rolls up primary receipt & reward numbers on gameover reveal.
   */
  _animateCounters(state, reward) {
    this._cancelCounterAnimation();
    if (typeof requestAnimationFrame !== 'function') return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      return;
    }

    const timeEl = this.el.querySelector('[data-testid="end-survival-time"]');
    const killsEl = this.el.querySelector('[data-testid="end-enemies-defeated"]');
    const creditsEl = this.el.querySelector('[data-testid="end-credits-earned"]');
    const stampsEl = this.el.querySelector('[data-end-count="stamps"]');

    const targetTime = Math.max(0, Number(state.combatTimeElapsed) || 0);
    const targetKills = Math.max(0, Math.round(Number(state.kills) || 0));
    const targetCredits = Math.max(0, Math.round(Number(state.totalCreditsEarned) || 0));
    const targetStamps = Math.max(0, Math.round(Number(reward?.total) || 0));

    const durationMs = 680;
    const startAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const step = (now) => {
      if (this._lastPhase !== 'gameover') {
        this._cancelCounterAnimation();
        return;
      }
      const elapsed = Math.max(0, (now || Date.now()) - startAt);
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);

      if (timeEl) timeEl.textContent = formatTime(targetTime * eased);
      if (killsEl) killsEl.textContent = String(Math.round(targetKills * eased));
      if (creditsEl) creditsEl.textContent = `${Math.round(targetCredits * eased)} cr`;
      if (stampsEl) stampsEl.textContent = `+${Math.round(targetStamps * eased)} STAMPS`;

      if (t < 1) {
        this._rafId = requestAnimationFrame(step);
      } else {
        this._rafId = null;
      }
    };

    this._rafId = requestAnimationFrame(step);
  }

  /**
   * Renders the end summary when phase is 'gameover'; detaches otherwise.
   */
  render(state = this.runState.getSnapshot()) {
    this._lastPhase = state.phase;
    if (state.phase !== 'gameover') {
      this._cancelCounterAnimation();
      this._animatedRunKey = null;
      if (this.el.parentNode) {
        this.el.remove();
      }
      return;
    }

    const runKey = `${state.runNumber || 1}:${Math.round(state.combatTimeElapsed || 0)}:${state.kills || 0}`;
    const shouldAnimate = this._animatedRunKey !== runKey;
    if (!shouldAnimate && this.el.parentNode) {
      return;
    }
    this._animatedRunKey = runKey;

    const floorsLabel = this._formatFloorsVisited(state.floorsVisited, state.floorNumber);
    const killsCount = state.kills ?? 0;
    const bossKillsCount = state.bossKills ?? 0;
    const levelReached = state.level ?? 1;
    const loopReached = (state.timeLoopCount || 0) + 1;
    const newRecords = new Set(state.lastRunNewRecords || []);
    const recBadge = (key) =>
      newRecords.has(key) ? '<span class="end-record-badge">★ NEW RECORD</span>' : '';
    const reward = state.lastRunReward || { total: 0, breakdown: {} };
    const b = reward.breakdown || {};
    const walletStamps = state.stamps ?? 0;
    const rank = computeShiftGrade(state);
    const relic = state.weapons?.find((weapon) => weapon.tier >= 3);
    const highlight = relic
      ? `Forged ${getWeaponDisplayName(relic)}`
      : (state.bestCombo >= 5 ? `Best streak ×${state.bestCombo}` : `Reached ${state.floorName || 'Main Market'}`);
    const lastWorkOrder = state.lastWorkOrder;
    const workOrderResult = lastWorkOrder && ({
      complete: `Complete · ${lastWorkOrder.rewardLabel}`,
      expired: `Time ran out · ${lastWorkOrder.progress}/${lastWorkOrder.target}`,
      left_behind: `Unfinished · ${lastWorkOrder.progress}/${lastWorkOrder.target}`,
    })[lastWorkOrder.outcome];
    const seed = state.runSeed == null ? '' : String(state.runSeed);

    const rewardParts = [];
    if (b.timeStamps) rewardParts.push(`Time +${b.timeStamps}`);
    if (b.killStamps) rewardParts.push(`Kills +${b.killStamps}`);
    if (b.bossStamps) rewardParts.push(`Bosses +${b.bossStamps}`);
    if (b.floorStamps) rewardParts.push(`Floors +${b.floorStamps}`);
    if (b.shiftBonus) rewardParts.push(`Shift +${b.shiftBonus}`);
    const breakdownText =
      rewardParts.length > 0
        ? rewardParts.join(' · ')
        : 'Survive 10s+ or clear 5 enemies to earn Stamps';

    const allowMotion = !state.reduceMotion && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.el.classList.toggle('is-entering', shouldAnimate && allowMotion);
    this.el.innerHTML = `
      <div class="end-death-flash" aria-hidden="true"></div>
      <div class="mm-ink-backdrop end-ink-backdrop" aria-hidden="true">
        <div class="mm-ink-fog"></div>
        <div class="end-ink-slash end-ink-slash--1"></div>
        <div class="end-ink-slash end-ink-slash--2"></div>
        <div class="end-ink-slash end-ink-slash--3"></div>
        <div class="mm-ink-vignette"></div>
        <div class="mm-live-scanlines"></div>
      </div>

      <div class="end-stage">
        <aside class="end-ink-spine" aria-hidden="true">
          <div class="mm-spine-inner end-spine-inner">
            <span class="mm-spine-sub">PUREGOLD #13 · SHIFT TERMINATED</span>
            <span class="mm-spine-title end-spine-title">CLOCKED OUT</span>
          </div>
        </aside>

        <div class="end-stage-grid">
          <div class="end-hero-col">
            <header class="end-hero-head">
              <span class="end-kicker">ENDLESS SHIFT TERMINATED · BRANCH #13</span>
              <div class="end-stamp-slam-wrap">
                <h1
                  class="end-stamp end-stamp--gameover"
                  data-testid="end-screen-title"
                >
                  MARKED DOWN — OVERRUN
                </h1>
              </div>
              <p class="end-subtitle">
                ${state.fatalDamageSource ? `Downed by ${escapeHtml(state.fatalDamageSource)}` : 'Shift ended'}
                · ${escapeHtml(state.floorName || 'Main Market')}
              </p>
            </header>

            <div class="end-grade-payout-row">
              <div class="end-grade-seal end-grade-seal--${rank.grade}" aria-label="Shift Rank ${rank.grade}">
                <div class="end-grade-ring">
                  <span class="end-grade-kicker">RANK</span>
                  <strong class="end-grade-letter">${rank.grade}</strong>
                </div>
                <div class="end-grade-meta">
                  <span class="end-grade-verdict-kicker">${rank.kicker}</span>
                  <strong class="end-grade-verdict">${rank.title}</strong>
                </div>
              </div>

              <section class="end-stamps-box end-stamps-payout" data-testid="end-stamps-reward">
                <div class="end-stamps-top">
                  <span class="end-stamps-kicker">SHIFT REWARD EARNED</span>
                  <strong class="end-stamps-earned">
                    <img class="ui-stamp-icon" src="${HUD_ICONS.stamps}" alt="" aria-hidden="true" />
                    <span data-end-count="stamps">+${reward.total} STAMPS</span>
                  </strong>
                </div>
                <div class="end-stamps-breakdown">
                  <span>${breakdownText}</span>
                  <span class="end-stamps-wallet">Banked: <img class="ui-stamp-icon" src="${HUD_ICONS.stamps}" alt="" aria-hidden="true" /> ${walletStamps}</span>
                </div>
              </section>
            </div>

            <p class="end-run-highlight">${escapeHtml(highlight)}</p>
            <nav class="end-strip-menu" aria-label="Post-Run Actions">
              <button
                type="button"
                class="mm-strip end-strip end-strip--primary"
                style="--strip-idx: 0"
                data-testid="play-again-btn"
                data-initial-focus
              >
                <span class="mm-strip-label">Start new shift</span>
                <kbd class="mm-strip-meta keyboard-hint">R</kbd>
              </button>

              ${seed ? `<button class="mm-strip end-strip" type="button" data-action="retry-seed">
                <span class="mm-strip-label">Replay same seed</span>
              </button>` : ''}

              <button
                type="button"
                class="mm-strip end-strip"
                style="--strip-idx: 1"
                data-action="goto-upgrades"
                data-testid="end-upgrades-btn"
              >
                <span class="mm-strip-label">PERMANENT PERKS</span>
                <span class="mm-strip-meta">★ ${walletStamps} STAMPS</span>
              </button>

              <button
                type="button"
                class="mm-strip end-strip"
                style="--strip-idx: 2"
                data-action="open-run-summary"
                data-testid="end-summary-dossier-btn"
              >
                <span class="mm-strip-label">SHIFT SUMMARY</span>
              </button>

              <button
                type="button"
                class="mm-strip end-strip"
                style="--strip-idx: 3"
                data-action="goto-handbook"
                data-testid="end-handbook-btn"
              >
                <span class="mm-strip-label">SHIFT LOG &amp; BESTIARY</span>
              </button>
              <button class="mm-strip end-strip" type="button" data-action="return-title">
                <span class="mm-strip-label">Main Menu</span>
              </button>
            </nav>
          </div>

          <section
            class="end-receipt-col end-receipt-paper end-receipt--gameover end-receipt--dramatic"
            aria-label="Run Summary"
          >
            <header class="end-receipt-header">
              <div class="end-store-mark">
                <img class="end-store-icon" src="/assets/sprites/icon_cart.png" alt="" aria-hidden="true" />
                <span>PUREGOLD BRANCH #13 · THERMAL MANIFEST</span>
              </div>
              <span class="end-status-line">REGISTER RECEIPT // SHIFT #${String(state.runNumber || 1).padStart(4, '0')}</span>
            </header>

            <div class="end-ledger">
              <div class="end-ledger-row" style="--row-idx: 0">
                <span class="end-ledger-label">SURVIVAL TIME ${recBadge('SURVIVAL TIME')}</span>
                <span class="end-ledger-dots" aria-hidden="true"></span>
                <strong class="end-ledger-val" data-testid="end-survival-time">${formatTime(state.combatTimeElapsed)}</strong>
              </div>
              <div class="end-ledger-row" style="--row-idx: 1">
                <span class="end-ledger-label">TIME LOOP REACHED ${recBadge('TIME LOOP')}</span>
                <span class="end-ledger-dots" aria-hidden="true"></span>
                <strong class="end-ledger-val" data-testid="end-loop-reached">Loop #${loopReached}</strong>
              </div>
              <div class="end-ledger-row" style="--row-idx: 2">
                <span class="end-ledger-label">LEVEL REACHED</span>
                <span class="end-ledger-dots" aria-hidden="true"></span>
                <strong class="end-ledger-val" data-testid="end-level-reached">Level ${levelReached}</strong>
              </div>
              <div class="end-ledger-row" style="--row-idx: 3">
                <span class="end-ledger-label">FLOORS VISITED</span>
                <span class="end-ledger-dots" aria-hidden="true"></span>
                <strong class="end-ledger-val" data-testid="end-floors-visited">${floorsLabel}</strong>
              </div>
              <div class="end-ledger-row" style="--row-idx: 4">
                <span class="end-ledger-label">MINI-BOSSES CLEARED ${recBadge('MINI-BOSSES')}</span>
                <span class="end-ledger-dots" aria-hidden="true"></span>
                <strong class="end-ledger-val" data-testid="end-boss-kills">${bossKillsCount}</strong>
              </div>
              <div class="end-ledger-row" style="--row-idx: 5">
                <span class="end-ledger-label">ENEMIES CLEARED ${recBadge('KILLS')}</span>
                <span class="end-ledger-dots" aria-hidden="true"></span>
                <strong class="end-ledger-val" data-testid="end-enemies-defeated">${killsCount}</strong>
              </div>
              <div class="end-ledger-row" style="--row-idx: 6">
                <span class="end-ledger-label">BEST KILL STREAK ${recBadge('KILL STREAK')}</span>
                <span class="end-ledger-dots" aria-hidden="true"></span>
                <strong class="end-ledger-val" data-testid="end-best-combo">×${state.bestCombo ?? 0}</strong>
              </div>
              <div class="end-ledger-row" style="--row-idx: 7">
                <span class="end-ledger-label">CREDITS EARNED</span>
                <span class="end-ledger-dots" aria-hidden="true"></span>
                <strong class="end-ledger-val" data-testid="end-credits-earned">${state.totalCreditsEarned} cr</strong>
              </div>
              ${typeof state.workOrdersCompleted === 'number' && state.floorNumber > 1
                ? `<div class="end-ledger-row" style="--row-idx: 8">
                    <span class="end-ledger-label">WORK ORDERS COMPLETED</span>
                    <span class="end-ledger-dots" aria-hidden="true"></span>
                    <strong class="end-ledger-val">${state.workOrdersCompleted}</strong>
                  </div>`
                : ''}
            </div>

            ${workOrderResult ? `<section class="end-work-order" aria-label="Last work order">
              <h2 class="end-section-title">${escapeHtml(lastWorkOrder.title)}</h2>
              <p>${escapeHtml(workOrderResult)}</p>
            </section>` : ''}

            <section class="end-loadout-box" data-testid="end-loadout">
              <h2 class="end-section-title">FINAL SHIFT LOADOUT &amp; SKILLS (${(state.weapons || []).length}/4 WEAPONS)</h2>
              <div class="end-loadout-list${(state.weapons || []).length > 2 ? ' is-quad' : ''}">
                ${this._renderWeaponsList(state.weapons, state.damageMultiplier)}
              </div>
              <div class="end-buffs-row">
                <span class="end-buffs-label">SKILLS:</span>
                ${this._renderSkillsRow(state.buffs)}
              </div>
            </section>

            ${seed ? `<div class="end-seed">
              <label>Shift seed <input data-shift-seed value="${escapeHtml(seed)}" readonly></label>
              <button type="button" data-action="copy-seed">Copy seed</button>
              <span role="status" data-copy-status></span>
            </div>` : ''}
            <footer class="end-receipt-footer">
              <div class="receipt-barcode-wrap" aria-hidden="true">
                <div class="receipt-barcode"></div>
                <span class="receipt-barcode-code">SHIFT #${String(state.runNumber || 1).padStart(4, '0')} · THANK YOU FOR WORKING LATE</span>
              </div>
            </footer>
          </section>
        </div>
      </div>
    `;

    if (!this.el.parentNode) {
      this.root.appendChild(this.el);
    }

    if (shouldAnimate && allowMotion) {
      this._animateCounters(state, reward);
    }
  }

  /**
   * Unbinds listeners, cancels pending animations, and removes modal DOM.
   */
  destroy() {
    this._cancelCounterAnimation();
    this._unsub?.();
    this.el.removeEventListener('click', this._onClick);
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown);
    }
    this.el.remove();
  }
}
