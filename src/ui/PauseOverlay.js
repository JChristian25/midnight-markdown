import {
  META_UPGRADES,
  META_UPGRADE_IDS,
  RARITY_CONFIG,
  SKILLS,
  SKILL_IDS,
  WEAPONS,
  formatTime,
  getWeaponDisplayName,
  getWeaponEvolution,
} from '../config/catalog.js';
import { EVENTS } from '../state/events.js';

function escapeHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getPausedFromLabel(fromPhase) {
  if (fromPhase === 'intro') return 'BLACKOUT INTRO';
  if (fromPhase === 'draft') return 'CHECKOUT ROULETTE';
  return 'ACTIVE SHIFT';
}

function getThreatToneClass(threat) {
  if (threat >= 2.2) return 'is-extreme';
  if (threat >= 1.5) return 'is-high';
  return 'is-normal';
}

/**
 * Renders the ESC-triggered Pause Submenu overlay with live build/threat stats,
 * BGM & SFX toggle + volume sliders, Resume, Restart Shift, and Clock Out to Main Menu.
 */
export class PauseOverlay {
  /**
   * @param {{ root: HTMLElement, runState: import('../state/runState.js').RunState, bus: import('../state/events.js').EventBus }} options
   */
  constructor({ root, runState, bus }) {
    this.root = root;
    this.runState = runState;
    this.bus = bus;

    this.el = document.createElement('div');
    this.el.className = 'overlay-screen pause-overlay-backdrop';
    this.el.dataset.screen = 'pause';
    this.el.dataset.testid = 'pause-overlay';

    this._lastStaticSignature = '';

    this._onClick = (event) => {
      const actionEl = event.target.closest('[data-action]');
      if (!actionEl) return;

      const action = actionEl.dataset.action;
      if (action === 'resume') {
        this.runState.resumeRun();
      } else if (action === 'restart') {
        this.runState.restartRun();
      } else if (action === 'quit') {
        this.runState.abandonToTitle();
      } else if (action === 'toggle-bgm') {
        this.runState.toggleBgm();
      } else if (action === 'toggle-sfx') {
        this.runState.toggleSfx();
      }
    };

    this._onInput = (event) => {
      const slider = event.target.closest('[data-volume-target]');
      if (!slider) return;
      const target = slider.dataset.volumeTarget;
      const pct = Math.max(0, Math.min(100, Number(slider.value) || 0));
      const norm = pct / 100;
      if (target === 'bgm') {
        this.runState.setBgmVolume(norm);
      } else if (target === 'sfx') {
        this.runState.setSfxVolume(norm);
      }
    };

    this._onKeyDown = (event) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key !== 'Escape') return;

      const snapshot = this.runState.getSnapshot();
      if (
        snapshot.phase === 'combat' ||
        snapshot.phase === 'intro' ||
        snapshot.phase === 'draft'
      ) {
        event.preventDefault();
        this.runState.pauseRun();
      } else if (snapshot.phase === 'paused') {
        event.preventDefault();
        this.runState.resumeRun();
      }
    };

    this.el.addEventListener('click', this._onClick);
    this.el.addEventListener('input', this._onInput);
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown);
    }

    this._unsub = this.bus.on(EVENTS.STATE_CHANGED, (state) => {
      this.render(state);
    });

    this.render(this.runState.getSnapshot());
  }

  _renderWeaponsBadges(weapons) {
    if (!weapons || weapons.length === 0) {
      return '<span class="ink-badge ink-badge--newsprint">None</span>';
    }
    return weapons
      .map((w) => {
        const rarity = RARITY_CONFIG[w.rarity] || RARITY_CONFIG.common;
        const isRelic = (w.tier || 1) >= 3;
        const badgeCls = isRelic
          ? 'ink-badge--relic'
          : w.rarity === 'rare'
            ? 'ink-badge--foil'
            : 'ink-badge--yellow';
        const label = isRelic
          ? `★ ${getWeaponDisplayName(w)} T3 RELIC · ${rarity.label}`
          : `${getWeaponDisplayName(w)} T${w.tier} · ${rarity.label}`;
        return `<span class="ink-badge ${badgeCls}">${escapeHtml(label)}</span>`;
      })
      .join('');
  }

  _renderEvolutionStatus(weapons, buffs) {
    if (!weapons || weapons.length === 0) {
      return '<span class="ink-badge ink-badge--newsprint">No weapons equipped</span>';
    }
    const chips = [];
    for (const w of weapons) {
      const evo = getWeaponEvolution(w.id);
      if (!evo) continue;
      if ((w.tier || 1) >= 3) {
        chips.push(
          `<span class="ink-badge ink-badge--relic">★ ${escapeHtml(evo.name)} AWAKENED</span>`
        );
      } else if (w.tier === 2 && (buffs?.[evo.requiredSkillId] || 0) >= 1) {
        chips.push(
          `<span class="ink-badge ink-badge--yellow">⚡ ${escapeHtml(evo.name)} READY IN ROULETTE!</span>`
        );
      } else {
        const t2Name = WEAPONS[w.id]?.tiers?.[2]?.name || w.id;
        const skillName = SKILLS[evo.requiredSkillId]?.name || evo.requiredSkillId;
        chips.push(
          `<span class="ink-badge ink-badge--newsprint">${escapeHtml(t2Name)} + ${escapeHtml(
            skillName
          )} → ${escapeHtml(evo.name)}</span>`
        );
      }
    }
    if (chips.length === 0) {
      return '<span class="ink-badge ink-badge--newsprint">No Relic Recipes</span>';
    }
    return chips.join('');
  }

  _renderSkillsBadges(buffs) {
    const chips = [];
    for (const id of SKILL_IDS) {
      const stacks = buffs?.[id] || 0;
      if (stacks <= 0) continue;
      chips.push(
        `<span class="ink-badge ink-badge--green">${escapeHtml(SKILLS[id].name)} ×${stacks}</span>`
      );
    }
    if (chips.length === 0) {
      return '<span class="ink-badge ink-badge--newsprint">No in-run skills yet</span>';
    }
    return chips.join('');
  }

  _renderPermanentBadges(metaUpgrades) {
    const chips = [];
    for (const id of META_UPGRADE_IDS) {
      const rank = metaUpgrades?.[id] || 0;
      if (rank <= 0) continue;
      chips.push(
        `<span class="ink-badge ink-badge--ink">${escapeHtml(META_UPGRADES[id].name)} Lv.${rank}</span>`
      );
    }
    if (chips.length === 0) {
      return '<span class="ink-badge ink-badge--newsprint">First-Shift Baseline (0 Perks)</span>';
    }
    return chips.join('');
  }

  _syncDynamicFields(state) {
    const bgmOn = !state.bgmMuted;
    const sfxOn = !state.sfxMuted;
    const bgmPct = Math.round((state.bgmVolume ?? 0.72) * 100);
    const sfxPct = Math.round((state.sfxVolume ?? 0.85) * 100);

    const bgmBtn = this.el.querySelector('[data-action="toggle-bgm"]');
    if (bgmBtn) {
      bgmBtn.classList.toggle('is-active', bgmOn);
      bgmBtn.classList.toggle('is-muted', !bgmOn);
      bgmBtn.setAttribute('aria-pressed', String(!bgmOn));
      bgmBtn.textContent = `♫ BGM: ${bgmOn ? 'ON' : 'OFF'}`;
    }

    const sfxBtn = this.el.querySelector('[data-action="toggle-sfx"]');
    if (sfxBtn) {
      sfxBtn.classList.toggle('is-active', sfxOn);
      sfxBtn.classList.toggle('is-muted', !sfxOn);
      sfxBtn.setAttribute('aria-pressed', String(!sfxOn));
      sfxBtn.textContent = `SFX: ${sfxOn ? 'ON' : 'OFF'}`;
    }

    const bgmPctEl = this.el.querySelector('[data-pause-bgm-pct]');
    if (bgmPctEl) bgmPctEl.textContent = `${bgmPct}%`;
    const sfxPctEl = this.el.querySelector('[data-pause-sfx-pct]');
    if (sfxPctEl) sfxPctEl.textContent = `${sfxPct}%`;

    const bgmSlider = this.el.querySelector('[data-volume-target="bgm"]');
    if (bgmSlider && document.activeElement !== bgmSlider) {
      bgmSlider.value = String(bgmPct);
    }
    const sfxSlider = this.el.querySelector('[data-volume-target="sfx"]');
    if (sfxSlider && document.activeElement !== sfxSlider) {
      sfxSlider.value = String(sfxPct);
    }
  }

  /**
   * Renders the Pause Submenu while phase === 'paused'; detaches otherwise.
   */
  render(state = this.runState.getSnapshot()) {
    if (state.phase !== 'paused') {
      this._lastStaticSignature = '';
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

    const threat = Number(state.threatRating || 1);
    const clockOutStamps = state.pendingClockOutReward?.total || 0;
    const weaponsSig = (state.weapons || [])
      .map((w) => `${w.id}:${w.tier}:${w.rarity}`)
      .join(',');
    const staticSig = [
      state.runNumber,
      state.pausedFromPhase,
      Math.floor(state.combatTimeElapsed || 0),
      Math.ceil(state.hp || 0),
      state.maxHp,
      state.level,
      state.kills,
      state.credits,
      state.timeLoopCount || 0,
      weaponsSig,
      threat.toFixed(2),
      clockOutStamps,
    ].join('|');

    if (staticSig === this._lastStaticSignature && this.el.parentNode) {
      this._syncDynamicFields(state);
      return;
    }
    this._lastStaticSignature = staticSig;

    const bgmOn = !state.bgmMuted;
    const sfxOn = !state.sfxMuted;
    const bgmPct = Math.round((state.bgmVolume ?? 0.72) * 100);
    const sfxPct = Math.round((state.sfxVolume ?? 0.85) * 100);
    const threatClass = getThreatToneClass(threat);
    const quitLabel =
      clockOutStamps > 0
        ? `Clock Out (+${clockOutStamps} ★)`
        : 'Quit to Main Menu';

    this.el.innerHTML = `
      <section class="pause-panel" aria-label="Pause Menu">
        <header class="pause-header">
          <div class="pause-title-group">
            <span class="register-tag">MANAGER TERMINAL</span>
            <h2 class="pause-title">SHIFT PAUSED</h2>
          </div>
          <div class="pause-meta-badges">
            <span class="ink-badge ink-badge--newsprint">${escapeHtml(
              getPausedFromLabel(state.pausedFromPhase)
            )}</span>
            <span class="ink-badge ink-badge--yellow">${escapeHtml(
              state.floorBadge || '1F • MAIN MARKET'
            )}</span>
            ${
              (state.timeLoopCount || 0) > 0
                ? `<span class="ink-badge ink-badge--red">TIME LOOP #${state.timeLoopCount + 1}</span>`
                : ''
            }
          </div>
        </header>

        <div class="pause-stats-strip">
          <div class="pause-stat-box">
            <span class="pause-stat-kicker">TIME</span>
            <strong class="pause-stat-val">${formatTime(state.combatTimeElapsed)}</strong>
          </div>
          <div class="pause-stat-box">
            <span class="pause-stat-kicker">HP</span>
            <strong class="pause-stat-val">${Math.ceil(state.hp)} / ${state.maxHp}</strong>
          </div>
          <div class="pause-stat-box">
            <span class="pause-stat-kicker">LVL / KILLS</span>
            <strong class="pause-stat-val">L${state.level} · ${state.kills}</strong>
          </div>
          <div class="pause-stat-box">
            <span class="pause-stat-kicker">CREDITS</span>
            <strong class="pause-stat-val">${state.credits} cr</strong>
          </div>
          <div class="pause-stat-box pause-stat-box--threat ${threatClass}">
            <span class="pause-stat-kicker">ADAPTIVE THREAT</span>
            <strong class="pause-stat-val">${threat.toFixed(2)}×</strong>
          </div>
        </div>

        <div class="pause-threat-explain">
          <span>Difficulty adapts live to:</span>
          <span class="ink-badge ink-badge--ink">Time ${formatTime(state.combatTimeElapsed)}</span>
          <span class="ink-badge ink-badge--ink">Build +${Math.round((state.runFactor || 0) * 100)}%</span>
          <span class="ink-badge ink-badge--ink">Perks +${Math.round((state.permFactor || 0) * 100)}%</span>
        </div>

        <section class="pause-audio-box" aria-label="Audio Settings">
          <div class="pause-audio-row">
            <button
              type="button"
              class="pause-audio-toggle ${bgmOn ? 'is-active' : 'is-muted'}"
              data-action="toggle-bgm"
              data-testid="pause-bgm-toggle"
              aria-pressed="${String(!bgmOn)}"
            >
              ♫ BGM: ${bgmOn ? 'ON' : 'OFF'}
            </button>
            <input
              type="range"
              class="pause-volume-slider"
              min="0"
              max="100"
              value="${bgmPct}"
              data-volume-target="bgm"
              data-testid="pause-bgm-volume"
              aria-label="BGM Volume"
            />
            <span class="pause-volume-pct" data-pause-bgm-pct>${bgmPct}%</span>
          </div>

          <div class="pause-audio-row">
            <button
              type="button"
              class="pause-audio-toggle ${sfxOn ? 'is-active' : 'is-muted'}"
              data-action="toggle-sfx"
              data-testid="pause-sfx-toggle"
              aria-pressed="${String(!sfxOn)}"
            >
              SFX: ${sfxOn ? 'ON' : 'OFF'}
            </button>
            <input
              type="range"
              class="pause-volume-slider"
              min="0"
              max="100"
              value="${sfxPct}"
              data-volume-target="sfx"
              data-testid="pause-sfx-volume"
              aria-label="SFX Volume"
            />
            <span class="pause-volume-pct" data-pause-sfx-pct>${sfxPct}%</span>
          </div>
        </section>

        <section class="pause-loadout-summary">
          <div class="pause-summary-row">
            <span class="pause-summary-label">WEAPONS:</span>
            <div class="pause-badge-list">${this._renderWeaponsBadges(state.weapons)}</div>
          </div>
          <div class="pause-summary-row">
            <span class="pause-summary-label">RELICS:</span>
            <div class="pause-badge-list">${this._renderEvolutionStatus(state.weapons, state.buffs)}</div>
          </div>
          <div class="pause-summary-row">
            <span class="pause-summary-label">SKILLS:</span>
            <div class="pause-badge-list">${this._renderSkillsBadges(state.buffs)}</div>
          </div>
          <div class="pause-summary-row">
            <span class="pause-summary-label">PERKS:</span>
            <div class="pause-badge-list">${this._renderPermanentBadges(state.metaUpgrades)}</div>
          </div>
        </section>

        <footer class="pause-actions">
          <button
            type="button"
            class="tk-btn tk-btn--yellow pause-btn-primary"
            data-action="resume"
            data-testid="pause-resume-btn"
          >
            Resume Shift [ESC]
          </button>
          <button
            type="button"
            class="tk-btn tk-btn--paper"
            data-action="restart"
            data-testid="pause-restart-btn"
          >
            Restart Shift
          </button>
          <button
            type="button"
            class="tk-btn tk-btn--green"
            data-action="quit"
            data-testid="pause-quit-btn"
          >
            ${quitLabel}
          </button>
        </footer>
      </section>
    `;

    if (!this.el.parentNode) {
      this.root.appendChild(this.el);
    }
  }

  /**
   * Unbinds listeners and removes DOM cleanly.
   */
  destroy() {
    this._unsub?.();
    this.el.removeEventListener('click', this._onClick);
    this.el.removeEventListener('input', this._onInput);
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown);
    }
    this.el.remove();
  }
}
