import {
  AUDIO_DEFAULTS,
  DRAFT_CONFIG,
  ENEMIES,
  HEAL_ITEM,
  MAX_WEAPONS,
  META_STORAGE_KEY,
  META_UPGRADES,
  META_UPGRADE_IDS,
  MINI_BOSSES,
  PLAYER_BASE_STATS,
  PORTAL_CONFIG,
  RARITY_CONFIG,
  SKILLS,
  SKILL_IDS,
  SKILL_SPRITES,
  SHIFT_MODIFIERS,
  STARTER_SIDEGRADES,
  STARTING_CREDITS,
  STORE_FLOORS,
  STORE_FLOOR_ORDER,
  WEAPONS,
  WEAPON_EVOLUTIONS,
  WEAPON_IDS,
  WEAPON_SPRITES,
  computePermanentModifiers,
  computeRunPowerScore,
  computeRunRewardStamps,
  createEmptyMetaUpgrades,
  getMetaUpgradeCost,
  getNextMilestoneSec,
  getWeaponDamage,
  getWeaponDisplayName,
  getWeaponEvolution,
} from '../config/catalog.js';
import { getDifficultyParams } from '../game/layoutGenerator.js';
import { EVENTS } from './events.js';
import { createRunRandom, newRunSeed, normalizeRunSeed } from './runRandom.js';
import {
  createWorkOrder,
  getWorkOrderSummary,
  recordWorkOrderKill,
  tickWorkOrder,
} from './workOrders.js';

const TIER2_DELTA_LABELS = {
  cart: 'Domino chain smashes',
  pricing_gun: '3-shot burst volley',
  mop_spinner: 'Soapy floor puddles',
  barcode_laser: '3-beam piercing fan',
  can_launcher: '3 cluster mini-bombs',
};

function formatWeaponSlotNote(slotNumber) {
  if (slotNumber === 2) return '2nd Weapon Slot';
  if (slotNumber === 3) return '3rd Weapon Slot';
  return `${slotNumber}th Weapon Slot`;
}

const JACKPOT_SKILL_IDS = new Set([
  'barcode_overclock',
  'overtime_espresso',
  'clearance_shockwave',
]);

const FALLBACK_HEAL_ITEMS = [
  {
    id: 'heal_breakroom_coffee',
    title: HEAL_ITEM.name,
    badge: 'HEAL',
    healAmount: HEAL_ITEM.healAmount,
    description: HEAL_ITEM.description,
  },
  {
    id: 'heal_iced_espresso',
    title: 'Iced Shift Cold-Brew',
    badge: 'HEAL',
    healAmount: 25,
    description: 'Restore 25 HP immediately',
  },
  {
    id: 'heal_deli_sub',
    title: 'Midnight Deli Sub',
    badge: 'HEAL',
    healAmount: 45,
    description: 'Restore 45 HP immediately',
  },
];

/**
 * Recursively clones plain JSON-like values so snapshots cannot mutate internal state.
 */
function cloneValue(value) {
  if (Array.isArray(value)) {
    return value.map((item) => cloneValue(item));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      out[key] = cloneValue(entry);
    }
    return out;
  }
  return value;
}

/**
 * Returns a shuffled shallow copy of an array using Fisher-Yates.
 */
function shuffleCopy(list, random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Creates a fresh zero-initialized skill stack map for all SKILL_IDS.
 */
function createEmptyBuffs() {
  const buffs = {};
  for (const skillId of SKILL_IDS) {
    buffs[skillId] = 0;
  }
  return buffs;
}

function createDefaultLifetimeStats() {
  return {
    runsCompleted: 0,
    totalStampsEarned: 0,
    bestTimeSec: 0,
    bestKills: 0,
    bestCombo: 0,
    bestLoopCount: 0,
    bestBossKills: 0,
    bestLevel: 1,
    totalKills: 0,
    totalTimeSec: 0,
  };
}

function createDefaultBestiary() {
  return {
    enemies: {},
    bosses: {},
    evolutions: [],
    floors: ['main_market'],
  };
}

/**
 * Builds default Checkout Roulette header text for a given draft source and player level.
 */
function getDefaultDraftTitle(source, level) {
  if (source === 'checkout_reward') return 'CHECKOUT ROULETTE • BREAKER BONUS';
  if (source === 'boss_jackpot') {
    return 'CHECKOUT ROULETTE • BOSS JACKPOT';
  }
  if (source === 'manual_spin') {
    return 'CHECKOUT ROULETTE • MANUAL SPIN';
  }
  return `CHECKOUT ROULETTE • LVL ${level} UP`;
}

/**
 * Authoritative in-memory state machine for Midnight Markdown's continuous infinite
 * survival loop, floor escalations, mini-boss milestones, and Slot-Machine skill drafts.
 */
export class RunState {
  /**
   * @param {import('./events.js').EventBus} bus Shared in-memory event bus.
   */
  constructor(bus) {
    this.bus = bus;

    this.phase = 'title';
    this.pausedFromPhase = null;
    this.runNumber = 0;
    this.lastStarterWeaponId = 'cart';
    this.runSeed = null;
    this.runModifiers = [];
    this.starterSidegrade = null;
    this.hasSeenIntro = false;
    this.floorRoute = null;
    this.worldInteraction = null;
    this.workOrder = null;
    this.workOrdersCompleted = 0;
    this.lastWorkOrder = null;
    this.fatalDamageSource = null;
    this.checkoutRewardClaimed = false;
    this.returnsCacheOpened = false;
    this._draftRandom = null;
    this.floorId = 'main_market';
    this.floorNumber = 1;
    this.floorName = STORE_FLOORS.main_market.name;
    this.floorsVisited = [];
    this.credits = 0;
    this.totalCreditsEarned = 0;
    this.xp = 0;
    this.totalXpEarned = 0;
    this.level = 1;
    this.xpToNext = DRAFT_CONFIG.baseXpToLevel;
    this.hp = PLAYER_BASE_STATS.maxHp;
    this.weapons = [];
    this.buffs = createEmptyBuffs();
    this.combatTimeElapsed = 0;
    this.nextMilestoneSec = getNextMilestoneSec(0);
    this.kills = 0;
    this.bossKills = 0;
    this.comboCount = 0;
    this.bestCombo = 0;
    this.feverActive = false;
    this.activeBoss = null;
    this.activePortal = null;
    this.draft = null;
    this.pendingDrafts = [];
    this.currentLayoutMeta = null;
    this.lastLayoutSignature = null;
    this.lastLayoutArchetype = null;
    this.lastRunReward = null;
    this.lastRunNewRecords = [];
    this.timeLoopCount = 0;
    this.maxEerieLevel = 0;

    this.stamps = 0;
    this.metaUpgrades = createEmptyMetaUpgrades();
    this.lifetimeStats = createDefaultLifetimeStats();
    this.shiftHistory = [];
    this.bestiary = createDefaultBestiary();
    this.sfxMuted = false;
    this.bgmMuted = false;
    this.sfxVolume = AUDIO_DEFAULTS.sfxVolume;
    this.bgmVolume = AUDIO_DEFAULTS.bgmVolume;
    this.touchControlsMode = 'auto';
    this.reduceMotion = false;
    this.reduceFlash = false;

    this._loadMetaProfile();

    this._nextDraftId = 1;
    this._handlingReset = false;
    this._unsubs = [];
    this._bindEvents();
  }

  /**
   * Loads persisted permanent upgrades, Shift Stamps, and audio settings safely.
   */
  _loadMetaProfile() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const raw = window.localStorage.getItem(META_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;

      if (Number.isFinite(parsed.stamps) && parsed.stamps >= 0) {
        this.stamps = Math.floor(parsed.stamps);
      }

      const loadedUpgrades = createEmptyMetaUpgrades();
      if (parsed.metaUpgrades && typeof parsed.metaUpgrades === 'object') {
        for (const id of META_UPGRADE_IDS) {
          const def = META_UPGRADES[id];
          const val = Math.floor(Number(parsed.metaUpgrades[id]) || 0);
          loadedUpgrades[id] = Math.max(0, Math.min(def.maxRank, val));
        }
      }
      this.metaUpgrades = loadedUpgrades;

      if (parsed.lifetimeStats && typeof parsed.lifetimeStats === 'object') {
        this.lifetimeStats = {
          runsCompleted: Math.max(0, Math.floor(Number(parsed.lifetimeStats.runsCompleted) || 0)),
          totalStampsEarned: Math.max(0, Math.floor(Number(parsed.lifetimeStats.totalStampsEarned) || 0)),
          bestTimeSec: Math.max(0, Number(parsed.lifetimeStats.bestTimeSec) || 0),
          bestKills: Math.max(0, Math.floor(Number(parsed.lifetimeStats.bestKills) || 0)),
          bestCombo: Math.max(0, Math.floor(Number(parsed.lifetimeStats.bestCombo) || 0)),
          bestLoopCount: Math.max(0, Math.floor(Number(parsed.lifetimeStats.bestLoopCount) || 0)),
          bestBossKills: Math.max(0, Math.floor(Number(parsed.lifetimeStats.bestBossKills) || 0)),
          bestLevel: Math.max(1, Math.floor(Number(parsed.lifetimeStats.bestLevel) || 1)),
          totalKills: Math.max(0, Math.floor(Number(parsed.lifetimeStats.totalKills) || 0)),
          totalTimeSec: Math.max(0, Number(parsed.lifetimeStats.totalTimeSec) || 0),
        };
      }

      if (Array.isArray(parsed.shiftHistory)) {
        this.shiftHistory = parsed.shiftHistory
          .filter((entry) => entry && typeof entry === 'object')
          .slice(0, 10)
          .map((entry) => cloneValue(entry));
      }

      if (parsed.bestiary && typeof parsed.bestiary === 'object') {
        const b = createDefaultBestiary();
        if (parsed.bestiary.enemies && typeof parsed.bestiary.enemies === 'object') {
          for (const [k, v] of Object.entries(parsed.bestiary.enemies)) {
            if (v && typeof v === 'object') {
              b.enemies[k] = {
                seen: Boolean(v.seen),
                kills: Math.max(0, Math.floor(Number(v.kills) || 0)),
              };
            }
          }
        }
        if (parsed.bestiary.bosses && typeof parsed.bestiary.bosses === 'object') {
          for (const [k, v] of Object.entries(parsed.bestiary.bosses)) {
            if (v && typeof v === 'object') {
              b.bosses[k] = {
                seen: Boolean(v.seen),
                kills: Math.max(0, Math.floor(Number(v.kills) || 0)),
              };
            }
          }
        }
        if (Array.isArray(parsed.bestiary.evolutions)) {
          b.evolutions = [...new Set(parsed.bestiary.evolutions.filter((id) => typeof id === 'string'))];
        }
        if (Array.isArray(parsed.bestiary.floors)) {
          b.floors = [...new Set(['main_market', ...parsed.bestiary.floors.filter((id) => typeof id === 'string')])];
        }
        this.bestiary = b;
      }

      if (typeof parsed.sfxMuted === 'boolean') this.sfxMuted = parsed.sfxMuted;
      if (typeof parsed.bgmMuted === 'boolean') this.bgmMuted = parsed.bgmMuted;
      this.reduceMotion = parsed.reduceMotion === true;
      this.reduceFlash = parsed.reduceFlash === true;
      this.hasSeenIntro = parsed.hasSeenIntro === true;
      if (Number.isFinite(parsed.sfxVolume)) {
        this.sfxVolume = Math.max(0, Math.min(1, Number(parsed.sfxVolume)));
      }
      if (Number.isFinite(parsed.bgmVolume)) {
        this.bgmVolume = Math.max(0, Math.min(1, Number(parsed.bgmVolume)));
      }
      if (
        parsed.touchControlsMode === 'auto' ||
        parsed.touchControlsMode === 'on' ||
        parsed.touchControlsMode === 'off'
      ) {
        this.touchControlsMode = parsed.touchControlsMode;
      }
    } catch {
      // Fall back cleanly to in-memory meta state
    }
  }

  /**
   * Persists permanent upgrades, Shift Stamps, history, bestiary, and audio preferences to localStorage.
   */
  _saveMetaProfile() {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return;
      const payload = {
        stamps: this.stamps,
        metaUpgrades: { ...this.metaUpgrades },
        lifetimeStats: { ...this.lifetimeStats },
        shiftHistory: cloneValue(this.shiftHistory.slice(0, 10)),
        bestiary: cloneValue(this.bestiary),
        sfxMuted: this.sfxMuted,
        bgmMuted: this.bgmMuted,
        sfxVolume: this.sfxVolume,
        bgmVolume: this.bgmVolume,
        touchControlsMode: this.touchControlsMode,
        reduceMotion: this.reduceMotion,
        reduceFlash: this.reduceFlash,
        hasSeenIntro: this.hasSeenIntro,
      };
      window.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or private browsing errors
    }
  }

  /**
   * Computes derived player combat stats from permanent upgrades, in-run skills, and floor.
   */
  _getDerivedStats() {
    const perm = computePermanentModifiers(this.metaUpgrades);
    const sidegrade = STARTER_SIDEGRADES[this.starterSidegrade];
    const expressStacks = this.buffs.express_lane || 0;
    const apronStacks = this.buffs.thick_apron || 0;
    const espressoStacks = this.buffs.overtime_espresso || 0;
    const overclockStacks = this.buffs.barcode_overclock || 0;
    const bumperStacks = this.buffs.heavy_bumper || 0;

    const moveSpeed = (
      PLAYER_BASE_STATS.moveSpeed +
      perm.moveSpeedBonus +
      expressStacks * SKILLS.express_lane.moveSpeedBonus) * (sidegrade?.moveSpeedMult ?? 1);
    const maxHp =
      PLAYER_BASE_STATS.maxHp +
      perm.maxHpBonus +
      apronStacks * SKILLS.thick_apron.maxHpBonus -
      (this.runModifiers.includes('lean_shift') ? SHIFT_MODIFIERS.lean_shift.maxHpPenalty : 0);
    const damageMultiplier =
      perm.damageMult * (sidegrade?.damageMult ?? 1) *
      (1 + overclockStacks * SKILLS.barcode_overclock.damageMultPerStack);
    const cooldownMultiplier =
      perm.cooldownMult * (sidegrade?.cooldownMult ?? 1) *
      Math.pow(SKILLS.overtime_espresso.cooldownMultPerStack, espressoStacks);
    const knockbackMultiplier =
      perm.knockbackMult * (sidegrade?.knockbackMult ?? 1) *
      (1 + bumperStacks * SKILLS.heavy_bumper.knockbackMultPerStack);
    const floorBadge = STORE_FLOORS[this.floorId]?.badgeLabel || '1F • MAIN MARKET';

    const powerProfile = computeRunPowerScore({
      weapons: this.weapons,
      buffs: this.buffs,
      level: this.level,
      permMods: perm,
    });
    const difficulty = getDifficultyParams(this._threatTime(this.combatTimeElapsed), powerProfile);

    return {
      moveSpeed,
      maxHp,
      damageMultiplier,
      cooldownMultiplier,
      knockbackMultiplier,
      hpRegenPerSec: perm.hpRegenPerSec,
      creditGainMultiplier: perm.economyMult,
      xpGainMultiplier: perm.economyMult,
      startingCreditsBonus: perm.startingCreditsBonus,
      floorBadge,
      permMods: perm,
      powerProfile,
      threatRating: difficulty.threatRating,
      permFactor: difficulty.permFactor,
      runFactor: difficulty.runFactor,
    };
  }

  /**
   * Attaches EventBus listeners for continuous combat, bosses, portals, floors, and damage.
   */
  _bindEvents() {
    if (!this.bus) return;

    this._unsubs.push(
      this.bus.on(EVENTS.INTRO_COMPLETED, () => {
        if (this.phase !== 'intro') return;
        if (!this.hasSeenIntro) {
          this.hasSeenIntro = true;
          this._saveMetaProfile();
        }
        this.phase = 'combat';
        this.bus?.emit(EVENTS.START_WAVE, {
          wave: 1,
          waveNumber: 1,
          floorId: this.floorId,
          floorNumber: this.floorNumber,
          playerState: this.getPlayerCombatStats(),
        });
        this._emitStateChanged();
      }),

      this.bus.on(EVENTS.LAYOUT_GENERATED, (payload) => {
        if (!payload) return;
        this.currentLayoutMeta = cloneValue(payload);
        if (payload.signature !== undefined) {
          this.lastLayoutSignature = payload.signature;
        }
        if (payload.archetype !== undefined) {
          this.lastLayoutArchetype = payload.archetype;
        }
        this._emitStateChanged();
      }),

      this.bus.on(EVENTS.WAVE_TICK, (payload) => {
        if (this.phase !== 'combat' || !payload) return;
        if (typeof payload.combatTimeElapsed === 'number') {
          this.combatTimeElapsed = Math.max(0, payload.combatTimeElapsed);
        }
        if (typeof payload.timeLoopCount === 'number') {
          this.timeLoopCount = Math.max(this.timeLoopCount, Math.max(0, Math.floor(payload.timeLoopCount)));
        }
        if (typeof payload.eerieLevel === 'number') {
          this.maxEerieLevel = Math.max(this.maxEerieLevel, Math.max(0, Math.floor(payload.eerieLevel)));
        }
        if (typeof payload.nextMilestoneSec === 'number') {
          this.nextMilestoneSec = Math.max(0, payload.nextMilestoneSec);
        }
        if (payload.activePortal !== undefined) {
          this.activePortal = payload.activePortal
            ? cloneValue(payload.activePortal)
            : null;
        }
        this._emitStateChanged();
      }),

      this.bus.on(EVENTS.TIME_DISTORTION, (payload) => {
        if (this.phase !== 'combat' && this.phase !== 'draft' && this.phase !== 'paused') return;
        if (typeof payload?.loopNumber === 'number') {
          this.timeLoopCount = Math.max(this.timeLoopCount, Math.max(0, Math.floor(payload.loopNumber) - 1));
        }
        if (typeof payload?.eerieLevel === 'number') {
          this.maxEerieLevel = Math.max(this.maxEerieLevel, Math.max(0, Math.floor(payload.eerieLevel)));
        }
        this._emitStateChanged();
      }),

      this.bus.on(EVENTS.EERIE_UPDATED, (payload) => {
        if (typeof payload?.eerieLevel === 'number') {
          this.maxEerieLevel = Math.max(this.maxEerieLevel, Math.max(0, Math.floor(payload.eerieLevel)));
        }
        if (typeof payload?.loopCount === 'number') {
          this.timeLoopCount = Math.max(this.timeLoopCount, Math.max(0, Math.floor(payload.loopCount)));
        }
      }),

      this.bus.on(EVENTS.COMBO_UPDATED, (payload) => {
        if (this.phase !== 'combat' && this.phase !== 'draft' && this.phase !== 'paused') return;
        const count = Math.max(0, Math.floor(Number(payload?.comboCount) || 0));
        const reportedBest = Math.max(0, Math.floor(Number(payload?.bestCombo) || count));
        this.comboCount = count;
        this.bestCombo = Math.max(this.bestCombo || 0, count, reportedBest);
        this.feverActive = Boolean(payload?.feverActive);
      }),

      this.bus.on(EVENTS.ENEMY_DEFEATED, (payload) => {
        if (this.phase !== 'combat') return;

        const enemyKey = payload?.enemyId || payload?.type;
        if (enemyKey && ENEMIES[enemyKey]) {
          const cur = this.bestiary.enemies[enemyKey] || { seen: true, kills: 0 };
          this.bestiary.enemies[enemyKey] = { seen: true, kills: cur.kills + 1 };
        }
        const enemyDef = enemyKey ? ENEMIES[enemyKey] : null;
        const rawCredits =
          payload?.credits !== undefined
            ? Number(payload.credits)
            : (enemyDef?.credits ?? 0);
        const rawXp =
          payload?.xp !== undefined ? Number(payload.xp) : (enemyDef?.xp ?? 0);

        const floorDef = STORE_FLOORS[this.floorId];
        const perm = computePermanentModifiers(this.metaUpgrades);
        const gainedCredits = Math.max(
          0,
          Math.round(rawCredits * (floorDef?.creditMult || 1) * perm.economyMult)
        );
        const gainedXp = Math.max(
          0,
          Math.round(rawXp * (floorDef?.xpMult || 1) * perm.economyMult)
        );

        this.credits += gainedCredits;
        this.totalCreditsEarned += gainedCredits;
        this.kills += 1;
        this.totalXpEarned += gainedXp;

        recordWorkOrderKill(this.workOrder, payload);
        this._settleWorkOrder();
        const openedDraft = this._awardXpAndCheckLevelUps(gainedXp);
        if (!openedDraft) {
          this._emitStateChanged();
        }
      }),

      this.bus.on(EVENTS.BOSS_SPAWNED, (payload) => {
        if ((this.phase !== 'combat' && this.phase !== 'draft') || !payload) return;
        if (payload.id && MINI_BOSSES[payload.id]) {
          const prev = this.bestiary.bosses[payload.id] || { seen: true, kills: 0 };
          this.bestiary.bosses[payload.id] = { seen: true, kills: prev.kills };
        }
        this._updateActiveBoss(payload);
        this._emitStateChanged();
      }),

      this.bus.on(EVENTS.BOSS_UPDATED, (payload) => {
        if ((this.phase !== 'combat' && this.phase !== 'draft') || !payload) return;
        this._updateActiveBoss(payload);
        this._emitStateChanged();
      }),

      this.bus.on(EVENTS.BOSS_DEFEATED, (payload) => {
        if (this.phase !== 'combat') return;

        const bossId = payload?.id || payload?.bossId || this.activeBoss?.id;
        if (bossId && MINI_BOSSES[bossId]) {
          const prev = this.bestiary.bosses[bossId] || { seen: true, kills: 0 };
          this.bestiary.bosses[bossId] = { seen: true, kills: prev.kills + 1 };
        }
        const bossDef = bossId ? MINI_BOSSES[bossId] : null;
        const rawCredits =
          payload?.credits !== undefined
            ? Number(payload.credits)
            : (bossDef?.credits ?? 0);
        const rawXp =
          payload?.xp !== undefined ? Number(payload.xp) : (bossDef?.xp ?? 0);

        const floorDef = STORE_FLOORS[this.floorId];
        const perm = computePermanentModifiers(this.metaUpgrades);
        const gainedCredits = Math.max(
          0,
          Math.round(rawCredits * (floorDef?.creditMult || 1) * perm.economyMult)
        );
        const gainedXp = Math.max(
          0,
          Math.round(rawXp * (floorDef?.xpMult || 1) * perm.economyMult)
        );

        this.activeBoss = null;
        this.bossKills += 1;
        this.credits += gainedCredits;
        this.totalCreditsEarned += gainedCredits;
        this.totalXpEarned += gainedXp;

        const { maxHp } = this._getDerivedStats();
        this.hp = Math.min(maxHp, this.hp + 15);
        this.nextMilestoneSec = getNextMilestoneSec(this.bossKills);
        this._emitPlayerStatsUpdated();

        const openedLevelDraft = this._awardXpAndCheckLevelUps(gainedXp);
        const openedJackpot = this._enqueueOrOpenDraft({
          source: 'boss_jackpot',
          title: getDefaultDraftTitle('boss_jackpot', this.level),
        });

        if (!openedLevelDraft && !openedJackpot) {
          this._emitStateChanged();
        } else if (openedLevelDraft && !openedJackpot) {
          // Ensure pendingDraftsCount reflects the newly queued boss_jackpot
          this._emitStateChanged();
        }
      }),

      this.bus.on(EVENTS.PORTAL_SPAWNED, (payload) => {
        if (this.phase !== 'combat' && this.phase !== 'draft') return;
        this.activePortal = payload ? cloneValue(payload) : null;
        this._emitStateChanged();
      }),

      this.bus.on(EVENTS.FLOOR_CHANGED, (payload) => {
        if (this.phase !== 'combat' && this.phase !== 'draft') return;
        if (this.workOrder?.status === 'active') this._recordWorkOrderResult('left_behind');

        const fallbackIdx = this.floorNumber % STORE_FLOOR_ORDER.length;
        const nextFloorId = payload?.floorId || STORE_FLOOR_ORDER[fallbackIdx];
        const floorDef = STORE_FLOORS[nextFloorId];

        this.floorId = nextFloorId;
        this.floorName = payload?.floorName || floorDef?.name || this.floorName;
        this.floorNumber =
          typeof payload?.floorNumber === 'number'
            ? payload.floorNumber
            : this.floorNumber + 1;
        this._draftRandom = null;
        this.workOrder = createWorkOrder(this.runSeed, this.floorId, this.floorNumber);

        if (!this.floorsVisited.includes(this.floorId)) {
          this.floorsVisited.push(this.floorId);
        }
        if (!this.bestiary.floors.includes(this.floorId)) {
          this.bestiary.floors.push(this.floorId);
          this._saveMetaProfile();
        }

        const bonusCredits = Math.max(
          0,
          Number(payload?.bonusCredits ?? PORTAL_CONFIG.arrivalBonusCredits ?? 0)
        );
        const healAmount = Math.max(
          0,
          Number(payload?.healAmount ?? PORTAL_CONFIG.healAmount ?? 0)
        );

        this.credits += bonusCredits;
        this.totalCreditsEarned += bonusCredits;
        const { maxHp } = this._getDerivedStats();
        this.hp = Math.min(maxHp, this.hp + healAmount);
        this.activePortal = null;
        this.floorRoute = null;
        this.worldInteraction = null;
        this.returnsCacheOpened = false;

        this._emitPlayerStatsUpdated();
        this._emitStateChanged();
      }),

      this.bus.on(EVENTS.MANUAL_SPIN_REQUESTED, () => {
        this.spinManualSlot();
      }),

      this.bus.on(EVENTS.FLOOR_ROUTE_OFFERED, (payload) => {
        if (payload && this.phase !== 'combat') return;
        this.floorRoute = payload ? cloneValue(payload) : null;
        this._emitStateChanged();
      }),

      this.bus.on(EVENTS.WORLD_INTERACTION_CHANGED, (payload) => {
        this.worldInteraction = payload ? cloneValue(payload) : null;
        this._emitStateChanged();
      }),

      this.bus.on(EVENTS.PLAYER_DAMAGED, (payload) => {
        if (this.phase !== 'combat') return;

        const { maxHp } = this._getDerivedStats();
        const nextHp =
          typeof payload?.hp === 'number'
            ? payload.hp
            : this.hp - Math.max(0, Number(payload?.damage ?? 0));

        this.hp = Math.max(0, Math.min(maxHp, nextHp));
        if (typeof payload?.combatTimeElapsed === 'number') {
          this.combatTimeElapsed = Math.max(0, payload.combatTimeElapsed);
        }

        if (this.hp <= 0) {
          this.fatalDamageSource = payload?.sourceLabel || ENEMIES[payload?.sourceId]?.name ||
            MINI_BOSSES[payload?.sourceId]?.name || null;
          this.phase = 'gameover';
          this.pausedFromPhase = null;
          this.draft = null;
          this.pendingDrafts = [];
          this.activeBoss = null;
          this.activePortal = null;
          this.floorRoute = null;
          this.worldInteraction = null;
          if (this.workOrder?.status === 'active') {
            this.workOrder.status = 'failed';
            this._recordWorkOrderResult('left_behind');
          }
          const reward = this._bankRunRewards();
          this.bus.emit(EVENTS.RUN_ENDED, { outcome: 'gameover', reward });
        }
        this._emitStateChanged();
      }),

      this.bus.on(EVENTS.RESET_TO_TITLE, () => {
        if (this._handlingReset) return;
        this.phase = 'title';
        this.pausedFromPhase = null;
        this._resetRunStats();
        this._emitStateChanged();
      })
    );
  }

  /**
   * Computes and banks Shift Stamps, shift history & personal best records when a run ends or cashes out.
   */
  _bankRunRewards(outcome = 'gameover') {
    const reward = computeRunRewardStamps({
      combatTimeElapsed: this.combatTimeElapsed,
      kills: this.kills,
      bossKills: this.bossKills,
      floorsVisited: this.floorsVisited,
    });

    const prev = this.lifetimeStats;
    const newRecords = [];
    if (this.combatTimeElapsed > (prev.bestTimeSec || 0) && this.combatTimeElapsed >= 5) {
      newRecords.push('SURVIVAL TIME');
    }
    if (this.kills > (prev.bestKills || 0) && this.kills >= 3) {
      newRecords.push('KILLS');
    }
    if (this.bestCombo > (prev.bestCombo || 0) && this.bestCombo >= 10) {
      newRecords.push('KILL STREAK');
    }
    if (this.timeLoopCount > (prev.bestLoopCount || 0)) {
      newRecords.push('TIME LOOP');
    }
    if (this.bossKills > (prev.bestBossKills || 0)) {
      newRecords.push('MINI-BOSSES');
    }

    this.stamps += reward.total;
    this.lifetimeStats.runsCompleted += 1;
    this.lifetimeStats.totalStampsEarned += reward.total;
    this.lifetimeStats.bestTimeSec = Math.max(
      this.lifetimeStats.bestTimeSec || 0,
      this.combatTimeElapsed
    );
    this.lifetimeStats.bestKills = Math.max(this.lifetimeStats.bestKills || 0, this.kills);
    this.lifetimeStats.bestCombo = Math.max(this.lifetimeStats.bestCombo || 0, this.bestCombo);
    this.lifetimeStats.bestLoopCount = Math.max(
      this.lifetimeStats.bestLoopCount || 0,
      this.timeLoopCount
    );
    this.lifetimeStats.bestBossKills = Math.max(
      this.lifetimeStats.bestBossKills || 0,
      this.bossKills
    );
    this.lifetimeStats.bestLevel = Math.max(this.lifetimeStats.bestLevel || 1, this.level);
    this.lifetimeStats.totalKills = (this.lifetimeStats.totalKills || 0) + this.kills;
    this.lifetimeStats.totalTimeSec = Number(
      ((this.lifetimeStats.totalTimeSec || 0) + this.combatTimeElapsed).toFixed(1)
    );

    const floorCode = STORE_FLOORS[this.floorId]?.code || '1F';
    this.shiftHistory = [
      {
        id: this.runNumber || this.lifetimeStats.runsCompleted,
        timestamp: Date.now(),
        outcome,
        starterWeaponId: this.lastStarterWeaponId,
        runSeed: this.runSeed,
        fatalDamageSource: this.fatalDamageSource,
        starterSidegrade: this.starterSidegrade,
        modifiers: [...this.runModifiers],
        timeSec: Number(this.combatTimeElapsed.toFixed(1)),
        loopCount: this.timeLoopCount + 1,
        kills: this.kills,
        bestCombo: this.bestCombo,
        bossKills: this.bossKills,
        level: this.level,
        floorCode,
        stampsEarned: reward.total,
        weapons: this.weapons.map((w) => ({ ...w })),
      },
      ...this.shiftHistory,
    ].slice(0, 10);

    this.lastRunReward = reward;
    this.lastRunNewRecords = newRecords;
    this._saveMetaProfile();
    this.bus?.emit(EVENTS.META_UPDATED, {
      stamps: this.stamps,
      metaUpgrades: { ...this.metaUpgrades },
    });
    return reward;
  }

  /**
   * Previews the Shift Stamps earned so far in the active run without banking them.
   */
  previewCurrentReward() {
    return computeRunRewardStamps({
      combatTimeElapsed: this.combatTimeElapsed,
      kills: this.kills,
      bossKills: this.bossKills,
      floorsVisited: this.floorsVisited,
    });
  }

  /**
   * Updates the active mini-boss banner state from a spawned/updated payload.
   */
  _updateActiveBoss(payload) {
    const id = payload.id || this.activeBoss?.id || 'boss_pallet_golem';
    const def = MINI_BOSSES[id];
    const maxHp = Math.max(
      1,
      Number(payload.maxHp ?? this.activeBoss?.maxHp ?? def?.hp ?? 1)
    );
    const hp = Math.max(
      0,
      Math.min(maxHp, Number(payload.hp ?? this.activeBoss?.hp ?? maxHp))
    );

    this.activeBoss = {
      id,
      name: payload.name || def?.name || this.activeBoss?.name || 'Mini-Boss',
      tagline: payload.tagline || def?.tagline || this.activeBoss?.tagline || '',
      hp,
      maxHp,
    };
  }

  /**
   * Adds XP, performs any level-ups crossed, and opens/queues level_up drafts.
   * @returns {boolean} True if a draft was immediately opened from combat.
   */
  _awardXpAndCheckLevelUps(gainedXp) {
    if (gainedXp <= 0) return false;
    this.xp += gainedXp;
    let opened = false;

    while (this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level += 1;
      this.xpToNext =
        DRAFT_CONFIG.baseXpToLevel + (this.level - 1) * DRAFT_CONFIG.xpStepPerLevel;

      if (
        this._enqueueOrOpenDraft({
          source: 'level_up',
          title: getDefaultDraftTitle('level_up', this.level),
          starterPath: this.level === 2,
        })
      ) {
        opened = true;
      }
    }

    return opened;
  }

  /**
   * Opens a draft immediately when in combat, or appends it to pendingDrafts while already drafting.
   * @returns {boolean} True if opened immediately.
   */
  _enqueueOrOpenDraft({ source, title, starterPath = source === 'checkout_reward' }) {
    const offer = { source, title: title || getDefaultDraftTitle(source, this.level), starterPath };
    if (this.phase === 'combat') {
      this.openDraft(offer);
      return true;
    }
    if (this.phase === 'draft') {
      this.pendingDrafts.push(offer);
    }
    return false;
  }

  /**
   * Resets all per-run fields without touching persistent layout history or SFX mute.
   */
  _resetRunStats() {
    const perm = computePermanentModifiers(this.metaUpgrades);
    this.pausedFromPhase = null;
    this.floorId = 'main_market';
    this.floorNumber = 1;
    this.floorName = STORE_FLOORS.main_market.name;
    this.floorsVisited = [];
    this.credits = 0;
    this.totalCreditsEarned = 0;
    this.xp = 0;
    this.totalXpEarned = 0;
    this.level = 1;
    this.xpToNext = DRAFT_CONFIG.baseXpToLevel;
    this.hp = PLAYER_BASE_STATS.maxHp + perm.maxHpBonus;
    this.weapons = [];
    this.buffs = createEmptyBuffs();
    this.combatTimeElapsed = 0;
    this.nextMilestoneSec = getNextMilestoneSec(0);
    this.kills = 0;
    this.bossKills = 0;
    this.comboCount = 0;
    this.bestCombo = 0;
    this.feverActive = false;
    this.activeBoss = null;
    this.activePortal = null;
    this.draft = null;
    this.pendingDrafts = [];
    this.currentLayoutMeta = null;
    this.timeLoopCount = 0;
    this.maxEerieLevel = 0;
    this.runSeed = null;
    this.runModifiers = [];
    this.starterSidegrade = null;
    this.floorRoute = null;
    this.worldInteraction = null;
    this.workOrder = null;
    this.workOrdersCompleted = 0;
    this.lastWorkOrder = null;
    this.fatalDamageSource = null;
    this.checkoutRewardClaimed = false;
    this.returnsCacheOpened = false;
    this._draftRandom = null;
  }

  _emitStateChanged() {
    this.bus?.emit(EVENTS.STATE_CHANGED, this.getSnapshot());
  }

  _emitPlayerStatsUpdated() {
    this.bus?.emit(EVENTS.PLAYER_STATS_UPDATED, this.getPlayerCombatStats());
  }

  _emitUiSfx(kind) {
    this.bus?.emit(EVENTS.UI_SFX, { kind });
  }

  /**
   * Starts a fresh continuous supermarket run in the opening shopping/blackout intro sequence.
   * @param {string} starterWeaponId
   */
  startRun(starterWeaponId, { seed, skipIntro = false, sidegrade, modifiers = [] } = {}) {
    if (!WEAPON_IDS.includes(starterWeaponId) || !WEAPONS[starterWeaponId]) {
      throw new Error(`Invalid starter weapon: ${starterWeaponId}`);
    }

    const previousSignature = this.lastLayoutSignature;
    const previousArchetype = this.lastLayoutArchetype;
    const perm = computePermanentModifiers(this.metaUpgrades);

    this.runNumber += 1;
    this.lastStarterWeaponId = starterWeaponId;
    this.lastRunReward = null;
    this.lastRunNewRecords = [];
    this._resetRunStats();
    this.runSeed = normalizeRunSeed(seed);
    this.starterSidegrade = Object.hasOwn(STARTER_SIDEGRADES, sidegrade) ? sidegrade : null;
    this.runModifiers = Array.isArray(modifiers)
      ? [...new Set(modifiers.filter((id) => Object.hasOwn(SHIFT_MODIFIERS, id)))] : [];

    this.phase = 'intro';
    this.floorId = 'main_market';
    this.floorNumber = 1;
    this.floorName = STORE_FLOORS.main_market.name;
    this.floorsVisited = ['main_market'];
    this.credits = STARTING_CREDITS + perm.startingCreditsBonus;
    this.hp = this._getDerivedStats().maxHp;
    this.weapons = [{ id: starterWeaponId, tier: 1, rarity: 'common' }];
    this.nextMilestoneSec = getNextMilestoneSec(0);

    this.bus?.emit(EVENTS.START_NEW_RUN, {
      starterWeaponId,
      seed: this.runSeed,
      previousSignature,
      previousArchetype,
      playerState: this.getPlayerCombatStats(),
    });
    this.bus?.emit(EVENTS.INTRO_STARTED, {
      starterWeaponId,
      floorId: this.floorId,
      floorNumber: this.floorNumber,
    });
    this._emitStateChanged();
    this._emitUiSfx('confirm');
    if (skipIntro && this.hasSeenIntro) this.skipIntro();
  }

  /**
   * Requests skipping the opening supermarket intro cutscene when currently active.
   */
  skipIntro() {
    if (this.phase !== 'intro') return;
    this.bus?.emit(EVENTS.INTRO_SKIP_REQUESTED);
    this._emitUiSfx('click');
  }

  chooseFloorRoute(floorId) {
    if (this.phase !== 'combat' || !this.floorRoute?.choices.some((choice) => choice.floorId === floorId)) {
      return false;
    }
    this.bus?.emit(EVENTS.FLOOR_ROUTE_CHOSEN, { floorId });
    return true;
  }

  useWorldInteraction() {
    if (this.phase !== 'combat' || !this.worldInteraction?.ready) return false;
    this.bus?.emit(EVENTS.WORLD_INTERACTION_REQUESTED);
    return true;
  }

  startWorkOrder() {
    if (this.phase !== 'combat' || this.workOrder?.status !== 'available') return false;
    this.workOrder.status = 'active';
    this._emitStateChanged();
    return true;
  }

  advanceWorkOrder(deltaMs, player) {
    if (this.phase !== 'combat' || this.workOrder?.status !== 'active') return;
    const previousProgress = this.workOrder.progress;
    tickWorkOrder(this.workOrder, deltaMs, player);
    if (this._settleWorkOrder()) return;
    if (this.workOrder.status === 'failed') {
      this._recordWorkOrderResult('expired');
      this.bus?.emit(EVENTS.ALERT_TOAST, {
        id: 'work_order_failed',
        title: 'Work order expired',
        tone: 'warning',
      });
      this._emitStateChanged();
    } else if (this.workOrder.progress !== previousProgress) {
      this._emitStateChanged();
    }
  }

  _settleWorkOrder() {
    if (this.workOrder?.status !== 'complete') return false;
    // The record/tick methods only transition active orders. Book the reward
    // once before any EventBus notification can synchronously invoke a listener.
    if (this.workOrder.rewardGranted) return false;
    this.workOrder.rewardGranted = true;
    this.workOrdersCompleted += 1;
    this._recordWorkOrderResult('complete');
    const { rule } = this.workOrder;
    this.collectChest(rule.reward);
    this.bus?.emit(EVENTS.ALERT_TOAST, {
      id: 'work_order_complete',
      title: `${rule.title} complete`,
      message: rule.rewardLabel,
      tone: 'success',
    });
    return true;
  }

  _recordWorkOrderResult(outcome) {
    const { rule, progress } = this.workOrder;
    this.lastWorkOrder = { title: rule.title, outcome, progress, target: rule.target, rewardLabel: rule.rewardLabel };
  }

  claimCheckoutReward() {
    if (this.checkoutRewardClaimed || this.floorId !== 'main_market' || this.floorNumber !== 1 ||
        (this.phase !== 'combat' && this.phase !== 'draft')) return false;
    this.checkoutRewardClaimed = true;
    const opened = this._enqueueOrOpenDraft({ source: 'checkout_reward' });
    if (!opened) this._emitStateChanged();
    return true;
  }

  openReturnsCache() {
    const cost = DRAFT_CONFIG.returnsCacheCost;
    if (this.phase !== 'combat' || this.floorId !== 'checkout_concourse' ||
        this.returnsCacheOpened || this.credits < cost) return false;
    this.returnsCacheOpened = true;
    this.credits -= cost;
    this.openDraft({ source: 'boss_jackpot', title: 'RETURNS REGISTER JACKPOT' });
    return true;
  }

  setAccessibility({ reduceMotion = this.reduceMotion, reduceFlash = this.reduceFlash } = {}) {
    this.reduceMotion = Boolean(reduceMotion);
    this.reduceFlash = Boolean(reduceFlash);
    this._saveMetaProfile();
    this.bus?.emit(EVENTS.ACCESSIBILITY_CHANGED, { reduceMotion: this.reduceMotion, reduceFlash: this.reduceFlash });
    this._emitStateChanged();
  }

  /**
   * Builds the full list of currently eligible upgrade choices across evolutions, weapons, skills, and heals.
   */
  _buildCandidatePools() {
    const derived = this._getDerivedStats();
    const evolutionChoices = [];
    const weaponChoices = [];
    const powerSkillChoices = [];
    const standardSkillChoices = [];

    if (this.weapons.length < MAX_WEAPONS) {
      const ownedIds = new Set(this.weapons.map((w) => w.id));
      const slotNote = formatWeaponSlotNote(this.weapons.length + 1);
      for (const weaponId of WEAPON_IDS) {
        if (ownedIds.has(weaponId)) continue;
        const tier1 = WEAPONS[weaponId].tiers[1];
        const baseDmg = getWeaponDamage({ id: weaponId, tier: 1, rarity: 'common' });
        weaponChoices.push({
          id: `unlock_${weaponId}`,
          type: 'unlock_weapon',
          weaponId,
          badge: 'NEW WEAPON',
          category: 'WEAPON',
          title: tier1.name,
          subtitle: 'Tier 1 • Common 1.0×',
          description: tier1.summary,
          deltaText: `${baseDmg} DMG • Auto-fires`,
          preserveNote: slotNote,
          icon: WEAPON_SPRITES[weaponId] || WEAPON_SPRITES.cart,
          isJackpot: true,
        });
      }
    }

    for (const weapon of this.weapons) {
      const rarityLabel = RARITY_CONFIG[weapon.rarity]?.label || 'Common';
      const sprite = WEAPON_SPRITES[weapon.id] || WEAPON_SPRITES.cart;
      const evo = getWeaponEvolution(weapon.id);

      if (weapon.tier === 1) {
        const tier2 = WEAPONS[weapon.id].tiers[2];
        weaponChoices.push({
          id: `tier_${weapon.id}`,
          type: 'tier_upgrade',
          weaponId: weapon.id,
          badge: 'TIER 2',
          category: 'EVOLVE',
          title: tier2.name,
          subtitle: `${getWeaponDisplayName(weapon)} → Tier 2`,
          description: tier2.summary,
          deltaText: TIER2_DELTA_LABELS[weapon.id] || tier2.name,
          preserveNote: `keeps ${rarityLabel}`,
          synergyHint: evo
            ? `Pairs w/ ${SKILLS[evo.requiredSkillId]?.name || evo.requiredSkillId} for T3 Relic`
            : null,
          icon: sprite,
          isJackpot: true,
        });
      }

      if (weapon.tier === 2 && evo && (this.buffs[evo.requiredSkillId] || 0) >= 1) {
        const beforeDmg = getWeaponDamage(weapon);
        const afterDmg = getWeaponDamage({ ...weapon, tier: 3 });
        evolutionChoices.push({
          id: `evolve_${weapon.id}`,
          type: 'evolution',
          weaponId: weapon.id,
          requiredSkillId: evo.requiredSkillId,
          badge: evo.badge || 'RELIC T3',
          category: 'RELIC',
          title: evo.name,
          subtitle: `${getWeaponDisplayName(weapon)} + ${
            SKILLS[evo.requiredSkillId]?.name || evo.requiredSkillId
          } → T3 RELIC`,
          description: evo.summary,
          deltaText: `${beforeDmg} → ${afterDmg} DMG (+35%)`,
          preserveNote: `keeps ${rarityLabel}`,
          synergyHint: 'TIER 3 RELIC EVOLUTION',
          icon: sprite,
          isJackpot: true,
        });
      }

      if (weapon.rarity === 'common') {
        const beforeDmg = getWeaponDamage(weapon);
        const afterDmg = getWeaponDamage({ ...weapon, rarity: 'rare' });
        weaponChoices.push({
          id: `rarity_${weapon.id}`,
          type: 'rarity_upgrade',
          weaponId: weapon.id,
          badge: 'RARE 1.5×',
          category: 'RARITY',
          title: `${getWeaponDisplayName(weapon)} (Rare)`,
          subtitle: 'Common 1.0× → Rare 1.5×',
          description: 'Markdown foil polish boosts base weapon damage by 1.5×.',
          deltaText: `${beforeDmg} → ${afterDmg} DMG`,
          preserveNote: `keeps Tier ${weapon.tier}`,
          icon: sprite,
          isJackpot: true,
        });
      }
    }

    for (const skillId of SKILL_IDS) {
      const def = SKILLS[skillId];
      const stacks = this.buffs[skillId] || 0;
      if (stacks >= def.maxStacks) continue;

      const nextStacks = stacks + 1;
      const matched = Object.values(WEAPON_EVOLUTIONS).find(
        (e) =>
          e.requiredSkillId === skillId &&
          this.weapons.some((w) => w.id === e.weaponId && w.tier < 3)
      );
      const choice = {
        id: `skill_${skillId}`,
        type: 'skill',
        skillId,
        badge: def.badge,
        category: 'SKILL',
        title: def.name,
        subtitle: `Rank ${stacks} → ${nextStacks} / ${def.maxStacks}`,
        description: def.description,
        deltaText: this._formatSkillDelta(skillId, nextStacks, derived),
        preserveNote: `Stack ${nextStacks}/${def.maxStacks}`,
        synergyHint: matched
          ? `Relic pair: ${WEAPONS[matched.weaponId].tiers[2].name} → ${matched.name}`
          : null,
        icon: SKILL_SPRITES[skillId] || null,
        isJackpot: JACKPOT_SKILL_IDS.has(skillId),
      };

      if (JACKPOT_SKILL_IDS.has(skillId)) {
        powerSkillChoices.push(choice);
      } else {
        standardSkillChoices.push(choice);
      }
    }

    const healCandidate =
      this.hp < derived.maxHp
        ? {
            id: FALLBACK_HEAL_ITEMS[0].id,
            type: 'heal',
            healAmount: FALLBACK_HEAL_ITEMS[0].healAmount,
            badge: 'HEAL',
            category: 'COFFEE',
            title: FALLBACK_HEAL_ITEMS[0].title,
            subtitle: `HP ${Math.ceil(this.hp)} → ${Math.min(
              derived.maxHp,
              Math.ceil(this.hp) + FALLBACK_HEAL_ITEMS[0].healAmount
            )}`,
            description: FALLBACK_HEAL_ITEMS[0].description,
            deltaText: `+${FALLBACK_HEAL_ITEMS[0].healAmount} HP`,
            preserveNote: 'Breakroom Refill',
            icon: SKILL_SPRITES.heal,
            isJackpot: false,
          }
        : null;

    return {
      evolutionChoices,
      weaponChoices,
      powerSkillChoices,
      standardSkillChoices,
      healCandidate,
    };
  }

  /**
   * Formats a crisp stat-delta badge string for a skill reel card.
   */
  _formatSkillDelta(skillId, nextStacks, derived) {
    if (skillId === 'express_lane') {
      const next = derived.moveSpeed + SKILLS.express_lane.moveSpeedBonus;
      return `${derived.moveSpeed} → ${next} SPD`;
    }
    if (skillId === 'thick_apron') {
      const next = derived.maxHp + SKILLS.thick_apron.maxHpBonus;
      return `${derived.maxHp} → ${next} HP (+25 Heal)`;
    }
    if (skillId === 'overtime_espresso') {
      const curPct = Math.round(derived.cooldownMultiplier * 100);
      const basePermCd = derived.permMods?.cooldownMult ?? 1;
      const nextPct = Math.round(
        basePermCd * Math.pow(SKILLS.overtime_espresso.cooldownMultPerStack, nextStacks) * 100
      );
      return `${curPct}% → ${nextPct}% CD`;
    }
    if (skillId === 'barcode_overclock') {
      const curPct = Math.round(derived.damageMultiplier * 100);
      const basePermDmg = derived.permMods?.damageMult ?? 1;
      const nextPct = Math.round(
        basePermDmg * (1 + nextStacks * SKILLS.barcode_overclock.damageMultPerStack) * 100
      );
      return `${curPct}% → ${nextPct}% DMG`;
    }
    if (skillId === 'heavy_bumper') {
      const curPct = Math.round(derived.knockbackMultiplier * 100);
      const basePermKb = derived.permMods?.knockbackMult ?? 1;
      const nextPct = Math.round(
        basePermKb * (1 + nextStacks * SKILLS.heavy_bumper.knockbackMultPerStack) * 100
      );
      return `${curPct}% → ${nextPct}% KB`;
    }
    const pulseDmg = SKILLS.clearance_shockwave.pulseDamageBase * nextStacks;
    return `Pulse Lv.${nextStacks} (${pulseDmg} DMG)`;
  }

  /**
   * Generates 3 distinct reel choices tailored to the draft source, always padding
   * with distinct heal options if the player has maxed all weapons and skills.
   */
  _generateDraftChoices(source, { avoidSignature = null, starterPath = false } = {}) {
    const targetCount = DRAFT_CONFIG.choicesCount;
    const pools = this._buildCandidatePools();
    const random = this._draftRandom ??= createRunRandom(this.runSeed, this.floorNumber, 'draft');
    const recipe = WEAPON_EVOLUTIONS[this.lastStarterWeaponId];
    const starter = this.weapons.find((weapon) => weapon.id === this.lastStarterWeaponId);
    let starterChoiceId;
    if (starterPath && recipe && starter && starter.tier < 3) {
      if (!(this.buffs[recipe.requiredSkillId] > 0)) {
        starterChoiceId = `skill_${recipe.requiredSkillId}`;
      } else {
        starterChoiceId = starter.tier === 1 ? `tier_${starter.id}` : `evolve_${starter.id}`;
      }
    }

    const pickOnce = () => {
      const selected = [];
      const seenIds = new Set();
      const addChoice = (choice) => {
        if (!choice || seenIds.has(choice.id) || selected.length >= targetCount) {
          return false;
        }
        seenIds.add(choice.id);
        selected.push(choice);
        return true;
      };

      const evolutions = shuffleCopy(pools.evolutionChoices, random);
      const weapons = shuffleCopy(pools.weaponChoices, random);
      const powerSkills = shuffleCopy(pools.powerSkillChoices, random);
      const otherSkills = shuffleCopy(pools.standardSkillChoices, random);
      if (starterChoiceId) {
        addChoice([...evolutions, ...weapons, ...powerSkills, ...otherSkills]
          .find((choice) => choice.id === starterChoiceId));
        addChoice(pools.healCandidate || otherSkills.find((choice) => choice.skillId === 'thick_apron'));
        addChoice(weapons.find((choice) => choice.weaponId !== this.lastStarterWeaponId));
      }

      if (source === 'boss_jackpot') {
        for (const e of evolutions.slice(0, 2)) addChoice(e);
        for (const w of weapons.slice(0, 2)) addChoice(w);
        for (const s of powerSkills) addChoice(s);
        for (const e of evolutions.slice(2)) addChoice(e);
        for (const w of weapons.slice(2)) addChoice(w);
        for (const s of otherSkills) addChoice(s);
      } else {
        if (evolutions.length > 0) {
          addChoice(evolutions[0]);
        }
        const allSkills = shuffleCopy([
          ...powerSkills,
          ...otherSkills,
          ...(pools.healCandidate ? [pools.healCandidate] : []),
        ], random);
        const maxWeaponSlots = allSkills.length >= 1 ? 2 : targetCount;
        const mixed = shuffleCopy([
          ...weapons.slice(0, maxWeaponSlots),
          ...allSkills,
        ], random);
        for (const item of mixed) addChoice(item);
        for (const e of evolutions) addChoice(e);
        for (const w of weapons) addChoice(w);
      }

      if (pools.healCandidate) {
        addChoice(pools.healCandidate);
      }

      const derived = this._getDerivedStats();
      for (const fallback of FALLBACK_HEAL_ITEMS) {
        if (selected.length >= targetCount) break;
        addChoice({
          id: fallback.id,
          type: 'heal',
          healAmount: fallback.healAmount,
          badge: fallback.badge,
          category: 'COFFEE',
          title: fallback.title,
          subtitle: `HP ${Math.ceil(this.hp)} → ${Math.min(
            derived.maxHp,
            Math.ceil(this.hp) + fallback.healAmount
          )}`,
          description: fallback.description,
          deltaText: `+${fallback.healAmount} HP`,
          preserveNote: 'Breakroom Refill',
          icon: SKILL_SPRITES.heal,
          isJackpot: false,
        });
      }

      return selected;
    };

    let best = pickOnce();
    if (avoidSignature) {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const sig = best.map((c) => c.id).sort().join('|');
        if (sig !== avoidSignature) break;
        best = pickOnce();
      }
    }
    return best;
  }

  /**
   * Opens a Checkout Roulette draft modal with 3 distinct reel choices and pauses combat.
   * @param {{ source?: 'level_up' | 'boss_jackpot' | 'manual_spin' | 'checkout_reward', title?: string, starterPath?: boolean }} [options]
   */
  openDraft({ source = 'level_up', title, starterPath = source === 'checkout_reward' } = {}) {
    const choices = this._generateDraftChoices(source, { starterPath });
    this.phase = 'draft';
    this.draft = {
      id: this._nextDraftId,
      source,
      starterPath,
      title: title || getDefaultDraftTitle(source, this.level),
      rerollCost: DRAFT_CONFIG.rerollCost,
      rerollCount: 0,
      choices,
    };
    this._nextDraftId += 1;

    this.bus?.emit(EVENTS.DRAFT_OPENED, cloneValue(this.draft));
    this._emitStateChanged();
    return cloneValue(this.draft);
  }

  /**
   * Spends 40 cr during active combat to trigger an immediate manual Checkout Roulette spin.
   * @returns {{ ok: boolean, reason?: string }}
   */
  spinManualSlot() {
    if (this.phase !== 'combat') {
      this._emitUiSfx('error');
      return { ok: false, reason: 'not_in_combat' };
    }
    if (this.credits < DRAFT_CONFIG.manualSpinCost) {
      this._emitUiSfx('error');
      return { ok: false, reason: 'insufficient_credits' };
    }

    this.credits -= DRAFT_CONFIG.manualSpinCost;
    this.openDraft({
      source: 'manual_spin',
      title: getDefaultDraftTitle('manual_spin', this.level),
    });
    this._emitUiSfx('spin');
    return { ok: true };
  }

  /**
   * Spends 15 cr during an active draft to re-spin all 3 Checkout Roulette reels.
   * @returns {{ ok: boolean, reason?: string, draft?: object }}
   */
  rerollDraft() {
    if (this.phase !== 'draft' || !this.draft) {
      this._emitUiSfx('error');
      return { ok: false, reason: 'not_in_draft' };
    }
    if (this.credits < DRAFT_CONFIG.rerollCost) {
      this._emitUiSfx('error');
      return { ok: false, reason: 'insufficient_credits' };
    }

    const previousSig = this.draft.choices
      .map((c) => c.id)
      .sort()
      .join('|');

    this.credits -= DRAFT_CONFIG.rerollCost;
    this.draft.rerollCount += 1;
    this.draft.choices = this._generateDraftChoices(this.draft.source, {
      avoidSignature: previousSig,
      starterPath: this.draft.starterPath,
    });

    this.bus?.emit(EVENTS.DRAFT_OPENED, cloneValue(this.draft));
    this._emitStateChanged();
    this._emitUiSfx('spin');
    return { ok: true, draft: cloneValue(this.draft) };
  }

  /**
   * Applies one of the 3 active draft choices (0..2) and either opens the next
   * queued draft or returns directly to continuous combat.
   * @param {number} index
   * @returns {{ ok: boolean, reason?: string, choice?: object }}
   */
  pickDraftChoice(index) {
    if (this.phase !== 'draft' || !this.draft) {
      this._emitUiSfx('error');
      return { ok: false, reason: 'not_in_draft' };
    }
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= this.draft.choices.length
    ) {
      this._emitUiSfx('error');
      return { ok: false, reason: 'invalid_choice' };
    }

    const choice = cloneValue(this.draft.choices[index]);
    this._applyDraftChoice(choice);

    this._emitPlayerStatsUpdated();
    this._emitUiSfx('upgrade');

    if (this.pendingDrafts.length > 0) {
      const nextDraft = this.pendingDrafts.shift();
      this.openDraft(nextDraft);
    } else {
      this.phase = 'combat';
      this.draft = null;
      this.bus?.emit(EVENTS.DRAFT_RESOLVED, {
        choice: cloneValue(choice),
        playerState: this.getPlayerCombatStats(),
      });
      this._emitStateChanged();
    }

    return { ok: true, choice };
  }

  /**
   * Mutates weapons, buffs, or HP for the selected draft reel choice.
   */
  _applyDraftChoice(choice) {
    if (choice.type === 'unlock_weapon') {
      const alreadyOwned = this.weapons.some((w) => w.id === choice.weaponId);
      if (!alreadyOwned && this.weapons.length < MAX_WEAPONS && WEAPONS[choice.weaponId]) {
        this.weapons.push({ id: choice.weaponId, tier: 1, rarity: 'common' });
      }
      return;
    }

    if (choice.type === 'tier_upgrade') {
      const weapon = this.weapons.find((w) => w.id === choice.weaponId);
      if (weapon && weapon.tier === 1) {
        // Strictly preserve existing weapon.rarity
        weapon.tier = 2;
      }
      return;
    }

    if (choice.type === 'evolution') {
      const weapon = this.weapons.find((w) => w.id === choice.weaponId);
      if (weapon && weapon.tier === 2) {
        // Strictly preserve existing weapon.rarity
        weapon.tier = 3;
        if (!this.bestiary.evolutions.includes(weapon.id)) {
          this.bestiary.evolutions.push(weapon.id);
          this._saveMetaProfile();
        }
        this.bus?.emit(EVENTS.WEAPON_EVOLVED, {
          weaponId: weapon.id,
          name: getWeaponDisplayName(weapon),
          rarity: weapon.rarity,
          tier: 3,
        });
      }
      return;
    }

    if (choice.type === 'rarity_upgrade') {
      const weapon = this.weapons.find((w) => w.id === choice.weaponId);
      if (weapon && weapon.rarity === 'common') {
        // Strictly preserve existing weapon.tier
        weapon.rarity = 'rare';
      }
      return;
    }

    if (choice.type === 'skill') {
      const def = SKILLS[choice.skillId];
      if (!def) return;
      const curStacks = this.buffs[choice.skillId] || 0;
      if (curStacks < def.maxStacks) {
        this.buffs[choice.skillId] = curStacks + 1;
        if (choice.skillId === 'thick_apron') {
          const { maxHp } = this._getDerivedStats();
          this.hp = Math.min(maxHp, this.hp + def.healOnBuy);
        }
      }
      return;
    }

    if (choice.type === 'heal') {
      const { maxHp } = this._getDerivedStats();
      const amount = Math.max(0, Number(choice.healAmount ?? HEAL_ITEM.healAmount));
      this.hp = Math.min(maxHp, this.hp + amount);
    }
  }

  /**
   * Debug / automated-test helper to open a draft immediately during an active run.
   * @param {'level_up' | 'boss_jackpot' | 'manual_spin'} [source='level_up']
   */
  triggerDebugDraft(source = 'level_up') {
    if (this.phase === 'title' || this.phase === 'intro' || this.phase === 'gameover') {
      return { ok: false, reason: 'no_active_run' };
    }
    const draft = this.openDraft({ source });
    return { ok: true, draft };
  }

  /**
   * Pauses an active run (combat, intro, or draft) and opens the Pause Submenu.
   */
  pauseRun() {
    if (
      this.phase !== 'combat' &&
      this.phase !== 'intro' &&
      this.phase !== 'draft'
    ) {
      return false;
    }
    this.pausedFromPhase = this.phase;
    this.phase = 'paused';
    this.bus?.emit(EVENTS.RUN_PAUSED, { fromPhase: this.pausedFromPhase });
    this._emitStateChanged();
    this._emitUiSfx('click');
    return true;
  }

  /**
   * Resumes a paused run back to its exact prior phase ('combat', 'intro', or 'draft').
   */
  resumeRun() {
    if (this.phase !== 'paused') return false;
    const toPhase = this.pausedFromPhase || 'combat';
    this.pausedFromPhase = null;
    this.phase = toPhase;
    this.bus?.emit(EVENTS.RUN_RESUMED, { toPhase });
    this._emitStateChanged();
    this._emitUiSfx('click');
    return true;
  }

  /**
   * Toggles between active play and the ESC pause submenu.
   */
  togglePause() {
    if (this.phase === 'paused') {
      return this.resumeRun();
    }
    return this.pauseRun();
  }

  /**
   * Immediately restarts a fresh shift using the last selected starter weapon.
   */
  restartRun({ sameSeed = false } = {}) {
    const weaponId = this.lastStarterWeaponId || 'cart';
    let seed = sameSeed ? this.runSeed : newRunSeed();
    if (!sameSeed && seed === this.runSeed) seed = (seed + 1) >>> 0 || 1;
    this.startRun(weaponId, {
      seed,
      skipIntro: true,
      sidegrade: this.starterSidegrade,
      modifiers: this.runModifiers,
    });
  }

  /**
   * Clocks out from the Pause Submenu, banking any earned Shift Stamps and returning to Title.
   */
  abandonToTitle() {
    if (this.combatTimeElapsed >= 5 || this.kills >= 3) {
      this._bankRunRewards('clocked_out');
    } else {
      this.lastRunReward = null;
      this.lastRunNewRecords = [];
    }
    this.resetToTitle();
  }

  /**
   * Applies passive combat regeneration healing cleanly without spamming state updates.
   */
  healPlayer(amount) {
    if (this.phase !== 'combat') return false;
    const add = Math.max(0, Number(amount) || 0);
    if (add <= 0 || this.hp <= 0) return false;
    const { maxHp } = this._getDerivedStats();
    if (this.hp >= maxHp) return false;
    this.hp = Math.min(maxHp, this.hp + add);
    this._emitPlayerStatsUpdated();
    this._emitStateChanged();
    return true;
  }

  /**
   * Grants loot from a supermarket Supply Chest drop (credits, healing, XP, or a bonus free draft).
   */
  collectChest({ credits = 0, heal = 0, xp = 0, openDraft = false, title = 'SUPPLY CHEST JACKPOT' } = {}) {
    if (this.phase !== 'combat') return false;
    const addCredits = Math.max(0, Math.round(Number(credits) || 0));
    const addHeal = Math.max(0, Math.round(Number(heal) || 0));
    const addXp = Math.max(0, Math.round(Number(xp) || 0));

    if (addCredits > 0) {
      this.credits += addCredits;
      this.totalCreditsEarned += addCredits;
    }
    if (addHeal > 0 && this.hp > 0) {
      const { maxHp } = this._getDerivedStats();
      this.hp = Math.min(maxHp, this.hp + addHeal);
    }

    this._emitPlayerStatsUpdated();

    let draftOpened = false;
    if (openDraft) {
      draftOpened = this._enqueueOrOpenDraft({
        source: 'boss_jackpot',
        title,
      });
    }
    if (addXp > 0) {
      if (this._awardXpAndCheckLevelUps(addXp)) {
        draftOpened = true;
      }
    }

    if (!draftOpened) {
      this._emitStateChanged();
    }
    return true;
  }

  /**
   * Collects magnetic dropped gems, coins, or floor powerups without altering ENEMY_DEFEATED yields.
   */
  collectPickup({ credits = 0, xp = 0, heal = 0 } = {}) {
    if (this.phase !== 'combat') return false;
    const rawCredits = Math.max(0, Number(credits) || 0);
    const rawXp = Math.max(0, Number(xp) || 0);
    const rawHeal = Math.max(0, Math.round(Number(heal) || 0));

    const floorDef = STORE_FLOORS[this.floorId];
    const perm = computePermanentModifiers(this.metaUpgrades);

    let healed = false;
    if (rawCredits > 0) {
      const gainedCredits = Math.max(
        1,
        Math.round(rawCredits * (floorDef?.creditMult || 1) * perm.economyMult)
      );
      this.credits += gainedCredits;
      this.totalCreditsEarned += gainedCredits;
    }

    if (rawHeal > 0 && this.hp > 0) {
      const { maxHp } = this._getDerivedStats();
      const nextHp = Math.min(maxHp, this.hp + rawHeal);
      if (nextHp !== this.hp) {
        this.hp = nextHp;
        healed = true;
      }
    }

    let draftOpened = false;
    if (rawXp > 0) {
      const gainedXp = Math.max(
        1,
        Math.round(rawXp * (floorDef?.xpMult || 1) * perm.economyMult)
      );
      this.totalXpEarned += gainedXp;
      draftOpened = this._awardXpAndCheckLevelUps(gainedXp);
    }

    if (healed) {
      this._emitPlayerStatsUpdated();
    }
    if (!draftOpened) {
      this._emitStateChanged();
    }
    return true;
  }

  /**
   * Debug helper: sets player HP to a ratio of maxHp (e.g. 0.2 for low-HP vignette testing, 1.0 for full heal).
   */
  debugSetHpRatio(ratio = 1) {
    if (this.phase !== 'combat' && this.phase !== 'draft' && this.phase !== 'paused') {
      return false;
    }
    const { maxHp } = this._getDerivedStats();
    const clamped = Math.max(0.05, Math.min(1, Number(ratio) || 1));
    this.hp = Math.max(1, Math.round(maxHp * clamped));
    this._emitPlayerStatsUpdated();
    this._emitStateChanged();
    return true;
  }

  /**
   * Debug helper: adds credits immediately during an active run.
   */
  debugAddCredits(amount = 100) {
    const add = Math.max(0, Math.round(Number(amount) || 0));
    if (add <= 0) return false;
    this.credits += add;
    this.totalCreditsEarned += add;
    this._emitStateChanged();
    this._emitUiSfx('buy');
    return true;
  }

  /**
   * Debug helper: adds permanent Shift Stamps to the wallet.
   */
  debugAddStamps(amount = 50) {
    const add = Math.max(0, Math.round(Number(amount) || 0));
    if (add <= 0) return false;
    this.stamps += add;
    this._saveMetaProfile();
    this.bus?.emit(EVENTS.META_UPDATED, {
      stamps: this.stamps,
      metaUpgrades: { ...this.metaUpgrades },
    });
    this._emitStateChanged();
    this._emitUiSfx('upgrade');
    return true;
  }

  /**
   * Purchases the next rank of a permanent Night-Shift Upgrade using Shift Stamps.
   */
  buyMetaUpgrade(upgradeId) {
    const def = META_UPGRADES[upgradeId];
    if (!def) return { ok: false, reason: 'invalid_upgrade' };
    const currentRank = this.metaUpgrades[upgradeId] || 0;
    if (currentRank >= def.maxRank) {
      this._emitUiSfx('error');
      return { ok: false, reason: 'max_rank' };
    }
    const cost = getMetaUpgradeCost(upgradeId, currentRank);
    if (cost === null || this.stamps < cost) {
      this._emitUiSfx('error');
      return { ok: false, reason: 'insufficient_stamps' };
    }

    this.stamps -= cost;
    this.metaUpgrades[upgradeId] = currentRank + 1;
    this._saveMetaProfile();
    this.bus?.emit(EVENTS.META_UPDATED, {
      stamps: this.stamps,
      metaUpgrades: { ...this.metaUpgrades },
    });
    this._emitStateChanged();
    this._emitUiSfx('upgrade');
    return { ok: true, rank: this.metaUpgrades[upgradeId] };
  }

  /**
   * Refunds all invested Shift Stamps across permanent upgrades so players can respec freely.
   */
  refundMetaUpgrades() {
    let refunded = 0;
    for (const id of META_UPGRADE_IDS) {
      const rank = this.metaUpgrades[id] || 0;
      const def = META_UPGRADES[id];
      for (let r = 0; r < rank; r += 1) {
        refunded += def.costs[r] ?? 0;
      }
      this.metaUpgrades[id] = 0;
    }
    if (refunded <= 0) return { ok: false, refunded: 0 };

    this.stamps += refunded;
    this._saveMetaProfile();
    this.bus?.emit(EVENTS.META_UPDATED, {
      stamps: this.stamps,
      metaUpgrades: { ...this.metaUpgrades },
    });
    this._emitStateChanged();
    this._emitUiSfx('confirm');
    return { ok: true, refunded };
  }

  /**
   * Clears all persisted Shift Stamps, permanent upgrade ranks, and lifetime stats.
   */
  resetMetaProgress() {
    this.stamps = 0;
    this.metaUpgrades = createEmptyMetaUpgrades();
    this.lifetimeStats = createDefaultLifetimeStats();
    this.shiftHistory = [];
    this.bestiary = createDefaultBestiary();
    this.lastRunReward = null;
    this.lastRunNewRecords = [];
    this._saveMetaProfile();
    this.bus?.emit(EVENTS.META_UPDATED, {
      stamps: this.stamps,
      metaUpgrades: { ...this.metaUpgrades },
    });
    this._emitStateChanged();
    this._emitUiSfx('click');
  }

  /**
   * Returns to the title screen while preserving layout history and audio mute state.
   */
  resetToTitle() {
    this._handlingReset = true;
    try {
      this.phase = 'title';
      this.pausedFromPhase = null;
      this._resetRunStats();
      this.bus?.emit(EVENTS.RESET_TO_TITLE);
      this._emitStateChanged();
      this._emitUiSfx('click');
    } finally {
      this._handlingReset = false;
    }
  }

  /**
   * Unlocks and enables store music & SFX from the initial page-load audio gate prompt.
   */
  enableAudioFromPrompt() {
    this.bgmMuted = false;
    this.sfxMuted = false;
    if (this.bgmVolume <= 0) this.bgmVolume = AUDIO_DEFAULTS.bgmVolume;
    if (this.sfxVolume <= 0) this.sfxVolume = AUDIO_DEFAULTS.sfxVolume;
    this._saveMetaProfile();
    this.bus?.emit(EVENTS.BGM_VOLUME_CHANGED, { volume: this.bgmVolume });
    this.bus?.emit(EVENTS.SFX_VOLUME_CHANGED, { volume: this.sfxVolume });
    this.bus?.emit(EVENTS.BGM_TOGGLE, { muted: false });
    this.bus?.emit(EVENTS.SFX_TOGGLE, { muted: false });
    this._emitStateChanged();
    this._emitUiSfx('confirm');
  }

  /**
   * Continues with background music muted from the initial page-load audio gate prompt.
   */
  muteAudioFromPrompt() {
    this.bgmMuted = true;
    this._saveMetaProfile();
    this.bus?.emit(EVENTS.BGM_TOGGLE, { muted: true });
    this._emitStateChanged();
    this._emitUiSfx('click');
  }

  /**
   * Toggles SFX mute state and notifies audio subscribers.
   */
  toggleSfx() {
    this.sfxMuted = !this.sfxMuted;
    this._saveMetaProfile();
    this.bus?.emit(EVENTS.SFX_TOGGLE, { muted: this.sfxMuted });
    this._emitStateChanged();
    this._emitUiSfx('click');
  }

  /**
   * Toggles background music mute state and notifies audio subscribers.
   */
  toggleBgm() {
    this.bgmMuted = !this.bgmMuted;
    this._saveMetaProfile();
    this.bus?.emit(EVENTS.BGM_TOGGLE, { muted: this.bgmMuted });
    this._emitStateChanged();
    this._emitUiSfx('click');
  }

  /**
   * Updates and persists SFX master volume [0..1].
   */
  setSfxVolume(volume) {
    const next = Math.max(0, Math.min(1, Number(volume) || 0));
    this.sfxVolume = Number(next.toFixed(2));
    if (this.sfxVolume > 0 && this.sfxMuted) {
      this.sfxMuted = false;
      this.bus?.emit(EVENTS.SFX_TOGGLE, { muted: false });
    }
    this._saveMetaProfile();
    this.bus?.emit(EVENTS.SFX_VOLUME_CHANGED, { volume: this.sfxVolume });
    this._emitStateChanged();
  }

  /**
   * Updates and persists BGM master volume [0..1].
   */
  setBgmVolume(volume) {
    const next = Math.max(0, Math.min(1, Number(volume) || 0));
    this.bgmVolume = Number(next.toFixed(2));
    if (this.bgmVolume > 0 && this.bgmMuted) {
      this.bgmMuted = false;
      this.bus?.emit(EVENTS.BGM_TOGGLE, { muted: false });
    }
    this._saveMetaProfile();
    this.bus?.emit(EVENTS.BGM_VOLUME_CHANGED, { volume: this.bgmVolume });
    this._emitStateChanged();
  }

  /**
   * Sets persisted touch controls mode ('auto' | 'on' | 'off').
   */
  setTouchControlsMode(mode) {
    const normalized =
      mode === 'on' || mode === 'off' || mode === 'auto' ? mode : 'auto';
    if (this.touchControlsMode === normalized) return;
    this.touchControlsMode = normalized;
    this._saveMetaProfile();
    this._emitStateChanged();
  }

  /**
   * Cycles touch controls mode ('auto' -> 'on' -> 'off' -> 'auto').
   */
  cycleTouchControlsMode() {
    const order = ['auto', 'on', 'off'];
    const idx = order.indexOf(this.touchControlsMode);
    const next = order[(idx + 1) % order.length];
    this.setTouchControlsMode(next);
    this._emitUiSfx('click');
    return next;
  }

  /**
   * Returns current permanent + in-run power context for adaptive difficulty.
   */
  getPowerContext() {
    return this._getDerivedStats().powerProfile;
  }

  /**
   * Computes current adaptive difficulty parameters for the given combat time.
   */
  getDifficultyParams(combatTimeSec = this.combatTimeElapsed) {
    return getDifficultyParams(this._threatTime(combatTimeSec), this.getPowerContext());
  }

  _threatTime(combatTimeSec) {
    return combatTimeSec + (this.runModifiers.includes('graveyard_shift')
      ? SHIFT_MODIFIERS.graveyard_shift.threatLeadSec : 0);
  }

  /**
   * Returns a cloned snapshot of combat-relevant player stats, multipliers, and loadout.
   */
  getPlayerCombatStats() {
    const derived = this._getDerivedStats();
    return {
      hp: this.hp,
      maxHp: derived.maxHp,
      moveSpeed: derived.moveSpeed,
      damageMultiplier: derived.damageMultiplier,
      cooldownMultiplier: derived.cooldownMultiplier,
      knockbackMultiplier: derived.knockbackMultiplier,
      hpRegenPerSec: derived.hpRegenPerSec,
      clearancePulseStacks: this.buffs.clearance_shockwave || 0,
      weapons: this.weapons.map((weapon) => ({ ...weapon })),
      buffs: { ...this.buffs },
      floorId: this.floorId,
      floorNumber: this.floorNumber,
      threatRating: derived.threatRating,
    };
  }

  /**
   * Returns a deep-cloned plain object snapshot of the full run state.
   */
  getSnapshot() {
    const derived = this._getDerivedStats();
    return {
      phase: this.phase,
      pausedFromPhase: this.pausedFromPhase,
      runNumber: this.runNumber,
      lastStarterWeaponId: this.lastStarterWeaponId,
      runSeed: this.runSeed,
      fatalDamageSource: this.fatalDamageSource,
      runModifiers: [...this.runModifiers],
      starterSidegrade: this.starterSidegrade,
      checkoutRewardClaimed: this.checkoutRewardClaimed,
      floorRoute: this.floorRoute ? cloneValue(this.floorRoute) : null,
      worldInteraction: this.worldInteraction ? { ...this.worldInteraction } : null,
      workOrder: getWorkOrderSummary(this.workOrder),
      workOrdersCompleted: this.workOrdersCompleted,
      lastWorkOrder: this.lastWorkOrder ? { ...this.lastWorkOrder } : null,
      floorId: this.floorId,
      floorNumber: this.floorNumber,
      floorName: this.floorName,
      floorBadge: derived.floorBadge,
      floorsVisited: [...this.floorsVisited],
      credits: this.credits,
      totalCreditsEarned: this.totalCreditsEarned,
      xp: this.xp,
      totalXpEarned: this.totalXpEarned,
      level: this.level,
      xpToNext: this.xpToNext,
      hp: this.hp,
      maxHp: derived.maxHp,
      moveSpeed: derived.moveSpeed,
      damageMultiplier: derived.damageMultiplier,
      cooldownMultiplier: derived.cooldownMultiplier,
      knockbackMultiplier: derived.knockbackMultiplier,
      hpRegenPerSec: derived.hpRegenPerSec,
      creditGainMultiplier: derived.creditGainMultiplier,
      xpGainMultiplier: derived.xpGainMultiplier,
      threatRating: derived.threatRating,
      permFactor: derived.permFactor,
      runFactor: derived.runFactor,
      powerProfile: cloneValue(derived.powerProfile),
      weapons: this.weapons.map((weapon) => ({ ...weapon })),
      buffs: { ...this.buffs },
      combatTimeElapsed: this.combatTimeElapsed,
      nextMilestoneSec: this.nextMilestoneSec,
      timeLoopCount: this.timeLoopCount,
      maxEerieLevel: this.maxEerieLevel,
      kills: this.kills,
      enemiesDefeated: this.kills,
      comboCount: this.comboCount,
      bestCombo: this.bestCombo,
      feverActive: this.feverActive,
      bossKills: this.bossKills,
      activeBoss: this.activeBoss ? cloneValue(this.activeBoss) : null,
      activePortal: this.activePortal ? cloneValue(this.activePortal) : null,
      draft: this.draft ? cloneValue(this.draft) : null,
      pendingDraftsCount: this.pendingDrafts.length,
      pendingDrafts: cloneValue(this.pendingDrafts),
      currentLayoutMeta: this.currentLayoutMeta
        ? cloneValue(this.currentLayoutMeta)
        : null,
      lastLayoutSignature: this.lastLayoutSignature,
      lastLayoutArchetype: this.lastLayoutArchetype,
      stamps: this.stamps,
      metaUpgrades: { ...this.metaUpgrades },
      permMods: cloneValue(derived.permMods),
      lifetimeStats: { ...this.lifetimeStats },
      shiftHistory: cloneValue(this.shiftHistory),
      bestiary: cloneValue(this.bestiary),
      lastRunReward: this.lastRunReward ? cloneValue(this.lastRunReward) : null,
      lastRunNewRecords: [...this.lastRunNewRecords],
      pendingClockOutReward: this.previewCurrentReward(),
      sfxMuted: this.sfxMuted,
      bgmMuted: this.bgmMuted,
      sfxVolume: this.sfxVolume,
      bgmVolume: this.bgmVolume,
      touchControlsMode: this.touchControlsMode,
      reduceMotion: this.reduceMotion,
      reduceFlash: this.reduceFlash,
    };
  }

  /**
   * Unbinds all EventBus listeners registered by this state machine.
   */
  destroy() {
    for (const unsub of this._unsubs) {
      unsub();
    }
    this._unsubs = [];
  }
}
