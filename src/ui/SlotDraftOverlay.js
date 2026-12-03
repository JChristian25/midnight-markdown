import { DRAFT_CONFIG } from '../config/catalog.js';
import { EVENTS } from '../state/events.js';
import { canHandleShortcut } from './shared/uiNavigation.js';

const BADGE_SIGILS = {
  SPEED: '⚡',
  ARMOR: '🦺',
  HASTE: '☕',
  POWER: '🏷',
  SHOCK: '💥',
  FORCE: '🛒',
  HEAL: '☕',
  'RELIC T3': '★',
};

function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getSourceMeta(source) {
  if (source === 'boss_jackpot') {
    return {
      kicker: 'JACKPOT',
      pillClass: 'slot-source-pill--jackpot',
      terminalClass: 'is-jackpot',
    };
  }
  if (source === 'checkout_reward') {
    return {
      kicker: 'CHECKOUT REWARD',
      pillClass: 'slot-source-pill--manual',
      terminalClass: 'is-manual',
    };
  }
  if (source === 'manual_spin') {
    return {
      kicker: 'MANUAL SPIN',
      pillClass: 'slot-source-pill--manual',
      terminalClass: 'is-manual',
    };
  }
  return {
    kicker: 'LVL UP',
    pillClass: 'slot-source-pill--level',
    terminalClass: 'is-level',
  };
}

function getChoiceVariantClass(choice) {
  if (choice.type === 'evolution') return 'is-evolution';
  if (choice.type === 'rarity_upgrade') return 'is-rarity';
  if (choice.type === 'tier_upgrade' || choice.type === 'unlock_weapon') return 'is-weapon';
  if (choice.type === 'heal') return 'is-heal';
  return 'is-skill';
}

function getChoiceBadgeClass(choice) {
  if (choice.type === 'evolution') return 'ink-badge--relic';
  if (choice.type === 'rarity_upgrade') return 'ink-badge--foil';
  if (choice.type === 'tier_upgrade') return 'ink-badge--green';
  if (choice.type === 'unlock_weapon') return 'ink-badge--red';
  if (choice.type === 'heal') return 'ink-badge--yellow';
  return 'ink-badge--ink';
}

/**
 * Compact non-fullscreen Checkout Roulette Slot-Machine Draft overlay docked at
 * the bottom center of #overlay-root so the live arena remains clearly visible above.
 */
export class SlotDraftOverlay {
  /**
   * @param {{ root: HTMLElement, runState: import('../state/runState.js').RunState, bus: import('../state/events.js').EventBus }} options
   */
  constructor({ root, runState, bus }) {
    this.root = root;
    this.runState = runState;
    this.bus = bus;

    this.el = document.createElement('div');
    this.el.className = 'slot-draft-dock';
    this.el.dataset.screen = 'draft';
    this.el.dataset.testid = 'slot-draft-overlay';

    this._lastRenderSignature = '';
    this._keyListenerAttached = false;
    this._reelTimers = new Set();

    this._onClick = (event) => {
      const choiceBtn = event.target.closest('[data-choice-index]');
      if (choiceBtn) {
        const index = Number(choiceBtn.dataset.choiceIndex);
        this.runState.pickDraftChoice(index);
        return;
      }

      const rerollBtn = event.target.closest('[data-action="reroll"]');
      if (rerollBtn && !rerollBtn.disabled) {
        this.runState.rerollDraft();
      }
    };
    this.el.addEventListener('click', this._onClick);

    this._onKeyDown = (event) => {
      if (!canHandleShortcut(event, this.el) || event.metaKey || event.ctrlKey || event.altKey) return;
      const snapshot = this.runState.getSnapshot();
      if (snapshot.phase !== 'draft' || !snapshot.draft) return;

      if (event.key === '1' || event.key === '2' || event.key === '3') {
        event.preventDefault();
        this.runState.pickDraftChoice(Number(event.key) - 1);
      } else if (event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        this.runState.rerollDraft();
      }
    };

    this._unsub = this.bus.on(EVENTS.STATE_CHANGED, (state) => {
      this.render(state);
    });

    this.render(this.runState.getSnapshot());
  }

  _attachKeys() {
    if (this._keyListenerAttached || typeof window === 'undefined') return;
    window.addEventListener('keydown', this._onKeyDown);
    this._keyListenerAttached = true;
  }

  _detachKeys() {
    if (!this._keyListenerAttached || typeof window === 'undefined') return;
    window.removeEventListener('keydown', this._onKeyDown);
    this._keyListenerAttached = false;
  }

  _renderReelVisual(choice) {
    if (choice.icon) {
      return `
        <div class="slot-reel-thumb">
          <img src="${escapeHtml(choice.icon)}" alt="" />
        </div>
      `;
    }
    const sigil = BADGE_SIGILS[choice.badge] || '★';
    return `
      <div class="slot-reel-thumb slot-reel-thumb--sigil" aria-hidden="true">
        <span class="slot-reel-sigil">${sigil}</span>
      </div>
    `;
  }

  _renderReelCard(choice, idx) {
    const hotkey = idx + 1;
    const delayMs = idx * 80;
    const variantClass = getChoiceVariantClass(choice);
    const badgeClass = getChoiceBadgeClass(choice);
    const jackpotClass = choice.isJackpot ? ' is-jackpot' : '';

    return `
      <button
        type="button"
        class="slot-reel-card ${variantClass}${jackpotClass}"
        style="--reel-delay: ${delayMs}ms"
        data-choice-index="${idx}"
        ${idx === 0 ? 'data-initial-focus' : ''}
        data-choice-id="${escapeHtml(choice.id)}"
        data-testid="draft-choice-${idx}"
      >
        <div class="slot-reel-top">
          <span class="slot-key-chip keyboard-hint" aria-hidden="true">${hotkey}</span>
          <span class="ink-badge ${badgeClass}">${escapeHtml(choice.badge)}</span>
        </div>

        <div class="slot-reel-main">
          ${this._renderReelVisual(choice)}
          <div class="slot-reel-copy">
            <h3 class="slot-reel-title">${escapeHtml(choice.title)}</h3>
            <span class="slot-reel-sub">${escapeHtml(choice.subtitle)}</span>
          </div>
        </div>

        <span class="slot-delta-pill">${escapeHtml(choice.deltaText || choice.description)}</span>
        ${choice.synergyHint ? `<div class="slot-synergy-hint">${escapeHtml(choice.synergyHint)}</div>` : ''}
      </button>
    `;
  }

  _clearReelTimers() {
    for (const id of this._reelTimers) {
      clearTimeout(id);
    }
    this._reelTimers.clear();
  }

  _scheduleReelLocks(count = 3) {
    this._clearReelTimers();
    for (let i = 0; i < count; i += 1) {
      const id = setTimeout(() => {
        this._reelTimers.delete(id);
        this.bus?.emit(EVENTS.UI_SFX, { kind: 'reel_lock', idx: i });
      }, i * 85);
      this._reelTimers.add(id);
    }
  }

  /**
   * Renders the compact bottom-docked slot terminal while phase === 'draft'; detaches otherwise.
   */
  render(state = this.runState.getSnapshot()) {
    if (state.phase !== 'draft' || !state.draft) {
      this._clearReelTimers();
      this._detachKeys();
      this._lastRenderSignature = '';
      if (this.el.parentNode) {
        if (
          typeof document !== 'undefined' &&
          document.activeElement &&
          this.el.contains(document.activeElement)
        ) {
          document.activeElement.blur?.();
        }
        this.el.remove();
      }
      return;
    }

    this._attachKeys();

    const { draft } = state;
    const rerollCost = draft.rerollCost ?? DRAFT_CONFIG.rerollCost;
    const canReroll = state.credits >= rerollCost;
    const sourceMeta = getSourceMeta(draft.source);
    const queued = Math.max(0, Number(state.pendingDraftsCount) || 0);
    const rerollText = canReroll ? `Reroll · ${rerollCost} cr` : `Reroll needs ${rerollCost} cr`;

    const reelSignature = `${draft.id}:${draft.rerollCount}:${draft.source}`;
    if (reelSignature === this._lastRenderSignature && this.el.parentNode) {
      // Update dynamic credits and reroll state without restarting the 280ms reel animation.
      const creditsNode = this.el.querySelector('[data-testid="draft-credits"]');
      const queueNode = this.el.querySelector('.slot-queued-pill');
      if (queueNode) {
        queueNode.hidden = !queued;
        queueNode.textContent = queued ? `${queued} queued` : '';
      }
      const rerollBtn = this.el.querySelector('[data-testid="draft-reroll-btn"]');
      if (creditsNode) creditsNode.textContent = `Credits: ${state.credits} cr`;
      if (rerollBtn) {
        rerollBtn.disabled = !canReroll;
        rerollBtn.textContent = rerollText;
        if (!canReroll && document.activeElement === rerollBtn) {
          this.el.querySelector('[data-initial-focus]')?.focus();
        }
      }
      return;
    }
    const activeControl = this.el.contains(document.activeElement) ? document.activeElement : null;
    const sameDraft = this._activeDraftId === draft.id;
    this._activeDraftId = draft.id;
    this._lastRenderSignature = reelSignature;

    const reelsHtml = draft.choices
      .map((choice, idx) => this._renderReelCard(choice, idx))
      .join('');

    this.el.innerHTML = `
      <section
        class="slot-terminal ${sourceMeta.terminalClass}"
        role="dialog"
        aria-modal="true"
        aria-label="Checkout Roulette"
        data-testid="slot-terminal"
      >
        <header class="slot-header">
          <div class="slot-header-left">
            <span class="slot-brand-tag">CHECKOUT ROULETTE</span>
            <span class="slot-source-pill ${sourceMeta.pillClass}" data-testid="draft-source-badge">
              ${sourceMeta.kicker}
            </span>
            <span class="slot-queued-pill" role="status" ${queued ? '' : 'hidden'}>${queued ? `${queued} queued` : ''}</span>
          </div>

          <div class="slot-header-right">
            <span class="slot-credits-led" data-testid="draft-credits">Credits: ${state.credits} cr</span>
          </div>
        </header>

        <div class="slot-reels-body">
          <div class="slot-reels-grid">
            ${reelsHtml}
          </div>

        </div>
        <footer class="slot-footer">
            <span class="slot-hotkey-hint keyboard-hint">1–3 to claim · R to reroll</span>
            <button
              type="button"
              class="tk-btn tk-btn--yellow slot-reroll-btn"
              data-action="reroll"
              data-testid="draft-reroll-btn"
              ${canReroll ? '' : 'disabled'}
            >
              ${rerollText}
            </button>
        </footer>
      </section>
    `;

    if (!this.el.parentNode) {
      this.root.appendChild(this.el);
    }
    if (activeControl) {
      const matchingControl = sameDraft && this.el.querySelector(
        `[data-testid="${activeControl.dataset.testid || ''}"]:not(:disabled)`
      );
      (matchingControl || this.el.querySelector('[data-initial-focus]'))?.focus({ preventScroll: true });
    }
    this._scheduleReelLocks(draft.choices.length);
  }

  /**
   * Detaches EventBus, keyboard, and click listeners and removes DOM cleanly.
   */
  destroy() {
    this._clearReelTimers();
    this._detachKeys();
    this._unsub?.();
    this.el.removeEventListener('click', this._onClick);
    this.el.remove();
  }
}
