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

/**
 * Renders the end-of-shift summary as an authentic printed thermal supermarket
 * receipt with serrated tear edges, shift ledger metrics, final weapons & skills,
 * and a Play Again button.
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
    this.el.className = 'overlay-screen';
    this.el.dataset.screen = 'end';

    this._onClick = (event) => {
      const btn = event.target.closest('[data-testid="play-again-btn"]');
      if (btn) {
        this.runState.resetToTitle();
        return;
      }
      const upgradesBtn = event.target.closest('[data-action="goto-upgrades"]');
      if (upgradesBtn) {
        this.bus?.emit('ui:title_view', 'upgrades');
        this.runState.resetToTitle();
        return;
      }
      const handbookBtn = event.target.closest('[data-action="goto-handbook"]');
      if (handbookBtn) {
        this.bus?.emit('ui:title_view', 'handbook');
        this.runState.resetToTitle();
      }
    };
    this.el.addEventListener('click', this._onClick);

    this._unsub = this.bus.on(EVENTS.STATE_CHANGED, (state) => {
      this.render(state);
    });

    this.render(this.runState.getSnapshot());
  }

  /**
   * Formats visited store floors into a compact thermal-receipt string.
   */
  _formatFloorsVisited(floorsVisited, floorNumber) {
    const list = Array.isArray(floorsVisited) && floorsVisited.length > 0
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
   * Renders the end summary when phase is 'gameover'; detaches otherwise.
   */
  render(state = this.runState.getSnapshot()) {
    if (state.phase !== 'gameover') {
      if (this.el.parentNode) {
        this.el.remove();
      }
      return;
    }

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

    const rewardParts = [];
    if (b.timeStamps) rewardParts.push(`Time +${b.timeStamps}`);
    if (b.killStamps) rewardParts.push(`Kills +${b.killStamps}`);
    if (b.bossStamps) rewardParts.push(`Bosses +${b.bossStamps}`);
    if (b.floorStamps) rewardParts.push(`Floors +${b.floorStamps}`);
    if (b.shiftBonus) rewardParts.push(`Shift +${b.shiftBonus}`);
    const breakdownText =
      rewardParts.length > 0 ? rewardParts.join(' · ') : 'Survive 10s+ or clear 5 enemies to earn Stamps';

    this.el.innerHTML = `
      <section
        class="end-receipt-paper end-receipt--gameover"
        aria-label="Run Summary"
      >
        <header class="end-receipt-header">
          <div class="end-store-mark">
            <img class="end-store-icon" src="/assets/sprites/icon_cart.png" alt="" aria-hidden="true" />
            <span>PUREGOLD BRANCH #13 · MIDNIGHT MARKDOWN</span>
          </div>
          <span class="end-status-line">ENDLESS SHIFT TERMINATED · CLOCKED OUT</span>
          <h1
            class="end-stamp end-stamp--gameover"
            data-testid="end-screen-title"
          >
            MARKED DOWN — OVERRUN
          </h1>
          <p class="end-subtitle">
            The expired midnight horde overwhelmed the floor. Your thermal shift log has been printed below.
          </p>
        </header>

        <div class="end-ledger">
          <div class="end-ledger-row">
            <span class="end-ledger-label">SURVIVAL TIME ${recBadge('SURVIVAL TIME')}</span>
            <span class="end-ledger-dots" aria-hidden="true"></span>
            <strong class="end-ledger-val" data-testid="end-survival-time">${formatTime(state.combatTimeElapsed)}</strong>
          </div>
          <div class="end-ledger-row">
            <span class="end-ledger-label">TIME LOOP REACHED ${recBadge('TIME LOOP')}</span>
            <span class="end-ledger-dots" aria-hidden="true"></span>
            <strong class="end-ledger-val" data-testid="end-loop-reached">Loop #${loopReached}</strong>
          </div>
          <div class="end-ledger-row">
            <span class="end-ledger-label">LEVEL REACHED</span>
            <span class="end-ledger-dots" aria-hidden="true"></span>
            <strong class="end-ledger-val" data-testid="end-level-reached">Level ${levelReached}</strong>
          </div>
          <div class="end-ledger-row">
            <span class="end-ledger-label">FLOORS VISITED</span>
            <span class="end-ledger-dots" aria-hidden="true"></span>
            <strong class="end-ledger-val" data-testid="end-floors-visited">${floorsLabel}</strong>
          </div>
          <div class="end-ledger-row">
            <span class="end-ledger-label">MINI-BOSSES CLEARED ${recBadge('MINI-BOSSES')}</span>
            <span class="end-ledger-dots" aria-hidden="true"></span>
            <strong class="end-ledger-val" data-testid="end-boss-kills">${bossKillsCount}</strong>
          </div>
          <div class="end-ledger-row">
            <span class="end-ledger-label">ENEMIES CLEARED ${recBadge('KILLS')}</span>
            <span class="end-ledger-dots" aria-hidden="true"></span>
            <strong class="end-ledger-val" data-testid="end-enemies-defeated">${killsCount}</strong>
          </div>
          <div class="end-ledger-row">
            <span class="end-ledger-label">BEST KILL STREAK ${recBadge('KILL STREAK')}</span>
            <span class="end-ledger-dots" aria-hidden="true"></span>
            <strong class="end-ledger-val" data-testid="end-best-combo">×${state.bestCombo ?? 0}</strong>
          </div>
          <div class="end-ledger-row">
            <span class="end-ledger-label">CREDITS EARNED</span>
            <span class="end-ledger-dots" aria-hidden="true"></span>
            <strong class="end-ledger-val" data-testid="end-credits-earned">${state.totalCreditsEarned} cr</strong>
          </div>
        </div>

        <section class="end-stamps-box" data-testid="end-stamps-reward">
          <div class="end-stamps-top">
            <span class="end-stamps-kicker">SHIFT REWARD EARNED</span>
            <strong class="end-stamps-earned"><img class="ui-stamp-icon" src="${HUD_ICONS.stamps}" alt="" aria-hidden="true" /> +${reward.total} STAMPS</strong>
          </div>
          <div class="end-stamps-breakdown">
            <span>${breakdownText}</span>
            <span class="end-stamps-wallet">Banked: <img class="ui-stamp-icon" src="${HUD_ICONS.stamps}" alt="" aria-hidden="true" /> ${walletStamps}</span>
          </div>
        </section>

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

        <footer class="end-receipt-footer">
          <div class="receipt-barcode-wrap" aria-hidden="true">
            <div class="receipt-barcode"></div>
            <span class="receipt-barcode-code">SHIFT #${String(state.runNumber || 1).padStart(4, '0')} · THANK YOU FOR WORKING LATE</span>
          </div>
          <div class="end-footer-actions">
            <button
              type="button"
              class="tk-btn tk-btn--paper end-handbook-btn"
              data-action="goto-handbook"
              data-testid="end-handbook-btn"
            >
              Shift Log
            </button>
            <button
              type="button"
              class="tk-btn tk-btn--yellow end-upgrades-btn"
              data-action="goto-upgrades"
              data-testid="end-upgrades-btn"
            >
              Upgrades (★ ${walletStamps})
            </button>
            <button
              type="button"
              class="tk-btn tk-btn--green end-play-again-btn"
              data-testid="play-again-btn"
            >
              Play Again
            </button>
          </div>
        </footer>
      </section>
    `;

    if (!this.el.parentNode) {
      this.root.appendChild(this.el);
    }
  }

  /**
   * Unbinds listeners and removes modal DOM.
   */
  destroy() {
    this._unsub?.();
    this.el.removeEventListener('click', this._onClick);
    this.el.remove();
  }
}
