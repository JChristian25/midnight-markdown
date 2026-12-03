import { describe, expect, it } from 'vitest';
import {
  DRAFT_CONFIG,
  ENEMIES,
  HEAL_ITEM,
  MAX_WEAPONS,
  MINI_BOSSES,
  PLAYER_BASE_STATS,
  PORTAL_CONFIG,
  SKILLS,
  SKILL_IDS,
  STARTING_CREDITS,
  STORE_FLOORS,
  WEAPON_EVOLUTIONS,
  WEAPON_IDS,
  getNextMilestoneSec,
  getWeaponDamage,
} from '../src/config/catalog.js';
import { EVENTS, EventBus } from '../src/state/events.js';
import { RunState } from '../src/state/runState.js';
import { createRunRandom, normalizeRunSeed } from '../src/state/runRandom.js';

/**
 * Helper to create a RunState paired with an EventBus and recorded event log.
 */
function createHarness() {
  const bus = new EventBus();
  const state = new RunState(bus);
  const emitted = [];
  for (const eventName of Object.values(EVENTS)) {
    bus.on(eventName, (payload) => {
      emitted.push({ event: eventName, payload });
    });
  }
  return { bus, state, emitted };
}

/**
 * Helper to start a run and immediately finish the opening intro cutscene into active combat.
 */
function startCombatRun(bus, state, weaponId = 'cart') {
  state.startRun(weaponId);
  bus.emit(EVENTS.INTRO_COMPLETED);
}

/**
 * Helper to simulate enemy defeats during active combat.
 */
function simulateEnemyKills(bus, counts) {
  for (const [enemyId, count] of Object.entries(counts)) {
    const enemy = ENEMIES[enemyId];
    for (let i = 0; i < count; i += 1) {
      bus.emit(EVENTS.ENEMY_DEFEATED, {
        enemyId,
        credits: enemy.credits,
        xp: enemy.xp,
      });
    }
  }
}

/**
 * Helper that opens/rerolls a draft until a choice matching `predicate` appears,
 * then picks it cleanly through the public `pickDraftChoice` API.
 */
function pickSpecificChoice(state, predicate, source = 'level_up') {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    state.openDraft({ source });
    const draft = state.getSnapshot().draft;
    const idx = draft.choices.findIndex(predicate);
    if (idx !== -1) {
      return state.pickDraftChoice(idx);
    }
  }
  throw new Error('Failed to roll requested draft choice within 120 attempts');
}

describe('RunState continuous survival & Slot Draft state machine', () => {
  it.each(WEAPON_IDS)('offers a guaranteed next Relic step for the %s starter', (weaponId) => {
    const { bus, state } = createHarness();
    startCombatRun(bus, state, weaponId);
    const recipe = WEAPON_EVOLUTIONS[weaponId];

    expect(state.claimCheckoutReward()).toBe(true);
    let draft = state.getSnapshot().draft;
    expect(draft.source).toBe('checkout_reward');
    expect(draft.choices).toHaveLength(DRAFT_CONFIG.choicesCount);
    expect(draft.choices[0]).toMatchObject({ type: 'skill', skillId: recipe.requiredSkillId });
    expect(draft.choices[1]).toMatchObject({ type: 'skill', skillId: 'thick_apron' });
    expect(draft.choices[2]).toMatchObject({ type: 'unlock_weapon' });
    expect(state.rerollDraft().draft.choices[0].skillId).toBe(recipe.requiredSkillId);
    state.pickDraftChoice(0);

    state.collectPickup({ xp: DRAFT_CONFIG.baseXpToLevel });
    draft = state.getSnapshot().draft;
    expect(draft.choices[0]).toMatchObject({ type: 'tier_upgrade', weaponId });
    state.pickDraftChoice(0);

    draft = state.openDraft({ source: 'boss_jackpot' });
    expect(draft.choices[0]).toMatchObject({ type: 'evolution', weaponId });
    state.pickDraftChoice(0);
    expect(state.getSnapshot().weapons[0].tier).toBe(3);
    expect(state.claimCheckoutReward()).toBe(false);
  });

  it('claims the Checkout reward once and queues it behind an active level-up', () => {
    const { bus, state } = createHarness();
    startCombatRun(bus, state);
    state.collectPickup({ xp: DRAFT_CONFIG.baseXpToLevel * 2 + DRAFT_CONFIG.xpStepPerLevel });
    const levelDraft = state.getSnapshot().draft;

    expect(state.claimCheckoutReward()).toBe(true);
    expect(state.claimCheckoutReward()).toBe(false);
    expect(state.getSnapshot()).toMatchObject({ level: 3, draft: { id: levelDraft.id }, pendingDraftsCount: 2 });
    expect(state.rerollDraft().draft.choices[0].skillId).toBe('heavy_bumper');
    state.pickDraftChoice(0);
    expect(state.getSnapshot()).toMatchObject({ draft: { source: 'level_up' }, pendingDraftsCount: 1 });
    state.pickDraftChoice(0);
    expect(state.getSnapshot()).toMatchObject({ draft: { source: 'checkout_reward' }, pendingDraftsCount: 0 });
    state.pickDraftChoice(0);
    expect(state.getSnapshot().phase).toBe('combat');
  });

  it('replays the same seed and modifiers while keeping the loss record and resetting combat state', () => {
    const { bus, state, emitted } = createHarness();
    bus.on(EVENTS.INTRO_SKIP_REQUESTED, () => bus.emit(EVENTS.INTRO_COMPLETED));
    state.startRun('cart', { seed: 'blue-moon', sidegrade: 'quick_scan', modifiers: ['lean_shift', 'lean_shift', 'unknown'] });
    expect(state.getSnapshot()).toMatchObject({ hp: 65, damageMultiplier: 0.88, cooldownMultiplier: 0.88, runModifiers: ['lean_shift'] });
    bus.emit(EVENTS.INTRO_COMPLETED);
    const firstChoices = state.openDraft({ source: 'manual_spin' }).choices;
    state.pickDraftChoice(0);
    bus.emit(EVENTS.PLAYER_DAMAGED, { hp: 0, sourceId: 'spill_spitter' });
    expect(state.getSnapshot()).toMatchObject({ phase: 'gameover', fatalDamageSource: 'Spill Spitter', runSeed: 'blue-moon' });

    state.restartRun({ sameSeed: true });
    expect(state.getSnapshot()).toMatchObject({
      phase: 'combat', runSeed: 'blue-moon', hp: 65, fatalDamageSource: null,
      shiftHistory: [{ runSeed: 'blue-moon', fatalDamageSource: 'Spill Spitter' }],
    });
    expect(state.openDraft({ source: 'manual_spin' }).choices).toEqual(firstChoices);
    state.restartRun();
    expect(state.getSnapshot().runSeed).not.toBe('blue-moon');
    expect(emitted.filter(({ event }) => event === EVENTS.INTRO_SKIP_REQUESTED)).toHaveLength(2);
  });

  it('keeps random streams stable across purposes and floors', () => {
    const first = createRunRandom('aisle-13', 1, 'enemies');
    const later = createRunRandom('aisle-13', 2, 'enemies');
    const loot = createRunRandom('aisle-13', 2, 'loot');
    const samples = (random) => Array.from({ length: 8 }, random);
    const expectedLater = samples(later);
    samples(first);
    samples(first);
    expect(samples(createRunRandom('aisle-13', 2, 'enemies'))).toEqual(expectedLater);
    expect(samples(loot)).not.toEqual(expectedLater);
    expect(expectedLater).not.toEqual(samples(createRunRandom('aisle-14', 2, 'enemies')));
    expect(normalizeRunSeed(' 2147483648 ')).toBe(2147483648);
    expect(normalizeRunSeed('  aisles-13  ')).toBe('aisles-13');
    expect(normalizeRunSeed('0001')).toBe('0001');
  });

  it('accepts only offered route choices and charges once for the Returns Register', () => {
    const { bus, state, emitted } = createHarness();
    startCombatRun(bus, state);
    bus.emit(EVENTS.FLOOR_ROUTE_OFFERED, { choices: [{ floorId: 'cold_storage' }, { floorId: 'stockroom' }] });
    expect(state.chooseFloorRoute('wet_produce')).toBe(false);
    expect(state.chooseFloorRoute('stockroom')).toBe(true);
    expect(emitted).toContainEqual({ event: EVENTS.FLOOR_ROUTE_CHOSEN, payload: { floorId: 'stockroom' } });
    expect(state.openReturnsCache()).toBe(false);

    bus.emit(EVENTS.FLOOR_CHANGED, { floorId: 'checkout_concourse', bonusCredits: 0 });
    expect(state.getSnapshot().floorRoute).toBeNull();
    expect(state.openReturnsCache()).toBe(true);
    expect(state.getSnapshot()).toMatchObject({ credits: STARTING_CREDITS - DRAFT_CONFIG.returnsCacheCost, draft: { source: 'boss_jackpot' } });
    state.pickDraftChoice(0);
    expect(state.openReturnsCache()).toBe(false);
  });

  it('enters intro cutscene on startRun and starts continuous combat on 1F Main Market with baseline stats and all 6 skills at 0', () => {
    const { bus, state, emitted } = createHarness();

    state.startRun('cart');
    let snap = state.getSnapshot();

    expect(snap.phase).toBe('intro');
    expect(snap.runNumber).toBe(1);
    expect(emitted.map((e) => e.event)).toEqual([
      EVENTS.START_NEW_RUN,
      EVENTS.INTRO_STARTED,
      EVENTS.STATE_CHANGED,
      EVENTS.UI_SFX,
    ]);
    expect(emitted[0].payload).toMatchObject({
      starterWeaponId: 'cart',
      previousSignature: null,
      previousArchetype: null,
    });
    expect(emitted[0].payload.playerState).toBeTruthy();
    expect(emitted[1].payload).toMatchObject({
      starterWeaponId: 'cart',
    });
    expect(emitted[3].payload).toEqual({ kind: 'confirm' });

    emitted.length = 0;
    bus.emit(EVENTS.INTRO_COMPLETED);
    snap = state.getSnapshot();

    expect(snap.phase).toBe('combat');
    expect(snap.floorId).toBe('main_market');
    expect(snap.floorNumber).toBe(1);
    expect(snap.floorName).toBe(STORE_FLOORS.main_market.name);
    expect(snap.floorBadge).toBe('1F • MAIN MARKET');
    expect(snap.floorsVisited).toEqual(['main_market']);
    expect(snap.credits).toBe(STARTING_CREDITS);
    expect(snap.credits).toBe(30);
    expect(snap.xp).toBe(0);
    expect(snap.level).toBe(1);
    expect(snap.xpToNext).toBe(DRAFT_CONFIG.baseXpToLevel);
    expect(snap.combatTimeElapsed).toBe(0);
    expect(snap.kills).toBe(0);
    expect(snap.bossKills).toBe(0);
    expect(snap.activeBoss).toBeNull();
    expect(snap.activePortal).toBeNull();
    expect(snap.draft).toBeNull();
    expect(snap.pendingDraftsCount).toBe(0);
    expect(snap.nextMilestoneSec).toBe(getNextMilestoneSec(0));
    expect(snap.hp).toBe(PLAYER_BASE_STATS.maxHp);
    expect(snap.maxHp).toBe(PLAYER_BASE_STATS.maxHp);
    expect(snap.moveSpeed).toBe(PLAYER_BASE_STATS.moveSpeed);
    expect(snap.damageMultiplier).toBe(1);
    expect(snap.cooldownMultiplier).toBe(1);
    expect(snap.knockbackMultiplier).toBe(1);
    expect(snap.weapons).toEqual([{ id: 'cart', tier: 1, rarity: 'common' }]);

    for (const skillId of SKILL_IDS) {
      expect(snap.buffs[skillId]).toBe(0);
    }

    expect(emitted.map((e) => e.event)).toEqual([
      EVENTS.START_WAVE,
      EVENTS.STATE_CHANGED,
      EVENTS.INTRO_COMPLETED,
    ]);
    expect(emitted[0].payload).toMatchObject({
      wave: 1,
      floorId: 'main_market',
      floorNumber: 1,
    });
  });

  it('rejects invalid starter weapon IDs and supports pricing_gun starter', () => {
    const { state } = createHarness();
    expect(() => state.startRun('banana_peel')).toThrow();

    state.startRun('pricing_gun');
    expect(state.getSnapshot().weapons).toEqual([
      { id: 'pricing_gun', tier: 1, rarity: 'common' },
    ]);
  });

  it('awards XP on kills, auto-triggers level_up draft at xpToNext, pauses combat, and resolves cleanly', () => {
    const { bus, state, emitted } = createHarness();
    startCombatRun(bus, state, 'cart');
    emitted.length = 0;

    bus.emit(EVENTS.WAVE_TICK, { combatTimeElapsed: 12.5 });
    expect(state.getSnapshot().combatTimeElapsed).toBe(12.5);

    // 5 Expired Cans = 15 cr, 40 XP (< 45 xpToNext)
    simulateEnemyKills(bus, { expired_can: 5 });
    let snap = state.getSnapshot();
    expect(snap.phase).toBe('combat');
    expect(snap.kills).toBe(5);
    expect(snap.credits).toBe(45);
    expect(snap.xp).toBe(40);
    expect(snap.level).toBe(1);

    // 1 more Expired Can (+8 XP -> 48 >= 45) crosses Level 2 -> remainder 3 XP, xpToNext = 71
    simulateEnemyKills(bus, { expired_can: 1 });
    snap = state.getSnapshot();
    expect(snap.phase).toBe('draft');
    expect(snap.level).toBe(2);
    expect(snap.xp).toBe(3);
    expect(snap.xpToNext).toBe(DRAFT_CONFIG.baseXpToLevel + DRAFT_CONFIG.xpStepPerLevel);
    expect(snap.draft).toBeTruthy();
    expect(snap.draft.source).toBe('level_up');
    expect(snap.draft.choices).toHaveLength(3);
    expect(new Set(snap.draft.choices.map((c) => c.id)).size).toBe(3);

    const draftOpened = emitted.find((e) => e.event === EVENTS.DRAFT_OPENED);
    expect(draftOpened).toBeTruthy();

    // Events emitted while paused in draft are ignored
    bus.emit(EVENTS.ENEMY_DEFEATED, { enemyId: 'frozen_meal', credits: 99, xp: 99 });
    bus.emit(EVENTS.WAVE_TICK, { combatTimeElapsed: 999 });
    expect(state.getSnapshot().kills).toBe(6);
    expect(state.getSnapshot().combatTimeElapsed).toBe(12.5);

    // Pick choice 0 -> returns directly to combat and emits DRAFT_RESOLVED
    emitted.length = 0;
    const pickRes = state.pickDraftChoice(0);
    expect(pickRes.ok).toBe(true);
    expect(state.getSnapshot().phase).toBe('combat');
    expect(state.getSnapshot().draft).toBeNull();
    expect(emitted.some((e) => e.event === EVENTS.DRAFT_RESOLVED)).toBe(true);
    expect(emitted.some((e) => e.event === EVENTS.PLAYER_STATS_UPDATED)).toBe(true);
    expect(emitted.some((e) => e.event === EVENTS.UI_SFX && e.payload.kind === 'upgrade')).toBe(true);
  });

  it('tracks activeBoss, heals +15 HP on BOSS_DEFEATED, updates milestone, and queues level_up + boss_jackpot drafts', () => {
    const { bus, state, emitted } = createHarness();
    startCombatRun(bus, state, 'cart');

    bus.emit(EVENTS.PLAYER_DAMAGED, { hp: 55 });
    bus.emit(EVENTS.BOSS_SPAWNED, {
      id: 'boss_pallet_golem',
      name: MINI_BOSSES.boss_pallet_golem.name,
      tagline: MINI_BOSSES.boss_pallet_golem.tagline,
      hp: 540,
      maxHp: 540,
    });
    expect(state.getSnapshot().activeBoss).toEqual({
      id: 'boss_pallet_golem',
      name: 'Pallet Golem',
      tagline: 'BULK WAREHOUSE BRUTE',
      hp: 540,
      maxHp: 540,
    });

    bus.emit(EVENTS.BOSS_UPDATED, { id: 'boss_pallet_golem', hp: 180, maxHp: 540 });
    expect(state.getSnapshot().activeBoss.hp).toBe(180);

    // Boss defeat grants 45 cr & 55 XP -> crosses lvl 2 (45) AND triggers boss_jackpot!
    emitted.length = 0;
    bus.emit(EVENTS.BOSS_DEFEATED, {
      id: 'boss_pallet_golem',
      credits: 45,
      xp: 55,
    });

    let snap = state.getSnapshot();
    expect(snap.activeBoss).toBeNull();
    expect(snap.bossKills).toBe(1);
    expect(snap.hp).toBe(70); // 55 + 15 healed (maxHp 80)
    expect(snap.credits).toBe(75); // 30 + 45
    expect(snap.level).toBe(2);
    expect(snap.xp).toBe(10); // 55 - 45
    expect(snap.nextMilestoneSec).toBe(getNextMilestoneSec(1));
    expect(snap.phase).toBe('draft');
    expect(snap.draft.source).toBe('level_up');
    expect(snap.pendingDraftsCount).toBe(1);
    expect(snap.pendingDrafts[0].source).toBe('boss_jackpot');

    // Resolving first draft immediately opens queued boss_jackpot without leaving 'draft'
    emitted.length = 0;
    state.pickDraftChoice(0);
    snap = state.getSnapshot();
    expect(snap.phase).toBe('draft');
    expect(snap.draft.source).toBe('boss_jackpot');
    expect(snap.pendingDraftsCount).toBe(0);
    expect(emitted.some((e) => e.event === EVENTS.DRAFT_RESOLVED)).toBe(false);

    // Boss jackpot prioritizes weapon unlock / tier / rarity / power skills
    const hasHighImpactChoice = snap.draft.choices.some(
      (c) =>
        c.type === 'unlock_weapon' ||
        c.type === 'tier_upgrade' ||
        c.type === 'rarity_upgrade' ||
        c.isJackpot
    );
    expect(hasHighImpactChoice).toBe(true);

    // Picking second draft returns to combat and emits DRAFT_RESOLVED
    state.pickDraftChoice(0);
    snap = state.getSnapshot();
    expect(snap.phase).toBe('combat');
    expect(snap.draft).toBeNull();
    expect(emitted.some((e) => e.event === EVENTS.DRAFT_RESOLVED)).toBe(true);
  });

  it('supports manual spin (40 cr), MANUAL_SPIN_REQUESTED, rerollDraft (15 cr), and triggerDebugDraft', () => {
    const { bus, state, emitted } = createHarness();
    startCombatRun(bus, state, 'cart');

    // Starting credits = 30 < 40 -> manual spin fails with error SFX
    emitted.length = 0;
    expect(state.spinManualSlot()).toEqual({
      ok: false,
      reason: 'insufficient_credits',
    });
    expect(emitted.some((e) => e.event === EVENTS.UI_SFX && e.payload.kind === 'error')).toBe(true);

    // Earn credits to reach 60 cr
    simulateEnemyKills(bus, { frozen_meal: 3 }); // +30 cr -> 60 cr (also crosses lvl 2, so resolve lvl 2 first)
    if (state.getSnapshot().phase === 'draft') {
      state.pickDraftChoice(0);
    }
    expect(state.getSnapshot().phase).toBe('combat');
    expect(state.getSnapshot().credits).toBe(60);

    // Manual spin via EventBus deducts 40 cr (60 -> 20 cr)
    emitted.length = 0;
    bus.emit(EVENTS.MANUAL_SPIN_REQUESTED);
    let snap = state.getSnapshot();
    expect(snap.phase).toBe('draft');
    expect(snap.draft.source).toBe('manual_spin');
    expect(snap.credits).toBe(20);
    expect(snap.draft.rerollCount).toBe(0);

    // Reroll deducts 15 cr (20 -> 5 cr), increments rerollCount, emits DRAFT_OPENED + STATE_CHANGED + spin SFX
    emitted.length = 0;
    const rerollRes = state.rerollDraft();
    expect(rerollRes.ok).toBe(true);
    snap = state.getSnapshot();
    expect(snap.credits).toBe(5);
    expect(snap.draft.rerollCount).toBe(1);
    expect(snap.draft.choices).toHaveLength(3);
    expect(new Set(snap.draft.choices.map((c) => c.id)).size).toBe(3);
    expect(emitted.map((e) => e.event)).toEqual([
      EVENTS.DRAFT_OPENED,
      EVENTS.STATE_CHANGED,
      EVENTS.UI_SFX,
    ]);
    expect(emitted[2].payload).toEqual({ kind: 'spin' });

    // Second reroll with 5 cr fails cleanly
    expect(state.rerollDraft()).toEqual({
      ok: false,
      reason: 'insufficient_credits',
    });

    // Debug draft helper works during active run and rejects on title
    const dbg = state.triggerDebugDraft('boss_jackpot');
    expect(dbg.ok).toBe(true);
    expect(state.getSnapshot().draft.source).toBe('boss_jackpot');

    state.resetToTitle();
    expect(state.triggerDebugDraft('level_up')).toEqual({
      ok: false,
      reason: 'no_active_run',
    });
  });

  it('upgrades Tier (1 -> 2) while preserving rarity AND upgrades Rarity (common -> rare) while preserving tier', () => {
    const { state } = createHarness();
    state.startRun('cart');

    // Unlock pricing_gun -> cart (T1 Common) + pricing_gun (T1 Common)
    pickSpecificChoice(
      state,
      (c) => c.type === 'unlock_weapon' && c.weaponId === 'pricing_gun'
    );
    expect(state.getSnapshot().weapons).toEqual([
      { id: 'cart', tier: 1, rarity: 'common' },
      { id: 'pricing_gun', tier: 1, rarity: 'common' },
    ]);

    // Case A: cart Tier 1 Common -> Tier 2 Common (strictly preserves Common)
    pickSpecificChoice(
      state,
      (c) => c.type === 'tier_upgrade' && c.weaponId === 'cart'
    );
    let cart = state.getSnapshot().weapons.find((w) => w.id === 'cart');
    expect(cart).toEqual({ id: 'cart', tier: 2, rarity: 'common' });
    expect(getWeaponDamage(cart)).toBe(18);

    // Then cart Tier 2 Common -> Tier 2 Rare (strictly preserves Tier 2)
    pickSpecificChoice(
      state,
      (c) => c.type === 'rarity_upgrade' && c.weaponId === 'cart'
    );
    cart = state.getSnapshot().weapons.find((w) => w.id === 'cart');
    expect(cart).toEqual({ id: 'cart', tier: 2, rarity: 'rare' });
    expect(getWeaponDamage(cart)).toBe(27);

    // Case B: pricing_gun Rarity first: Tier 1 Common -> Tier 1 Rare (strictly preserves Tier 1)
    pickSpecificChoice(
      state,
      (c) => c.type === 'rarity_upgrade' && c.weaponId === 'pricing_gun'
    );
    let gun = state.getSnapshot().weapons.find((w) => w.id === 'pricing_gun');
    expect(gun).toEqual({ id: 'pricing_gun', tier: 1, rarity: 'rare' });
    expect(getWeaponDamage(gun)).toBe(18);

    // Then pricing_gun Tier 1 Rare -> Tier 2 Rare (strictly preserves Rare)
    pickSpecificChoice(
      state,
      (c) => c.type === 'tier_upgrade' && c.weaponId === 'pricing_gun'
    );
    gun = state.getSnapshot().weapons.find((w) => w.id === 'pricing_gun');
    expect(gun).toEqual({ id: 'pricing_gun', tier: 2, rarity: 'rare' });
    expect(getWeaponDamage(gun)).toBe(18);
  });

  it('applies all 6 SKILLS modifiers, Breakroom Coffee heal, and generates 3 fallback choices even when maxed', () => {
    const { bus, state } = createHarness();
    startCombatRun(bus, state, 'cart');

    // Fill all MAX_WEAPONS slots and upgrade every owned weapon to Tier 2 Rare so skills populate cleanly
    while (state.getSnapshot().weapons.length < MAX_WEAPONS) {
      pickSpecificChoice(state, (c) => c.type === 'unlock_weapon');
    }
    for (const w of state.getSnapshot().weapons) {
      pickSpecificChoice(state, (c) => c.type === 'tier_upgrade' && c.weaponId === w.id);
      pickSpecificChoice(state, (c) => c.type === 'rarity_upgrade' && c.weaponId === w.id);
    }

    // Damage player first to test thick_apron healOnBuy and Breakroom Coffee
    bus.emit(EVENTS.PLAYER_DAMAGED, { hp: 40 });

    // 1. Express Lane (+32 moveSpeed per stack)
    pickSpecificChoice(state, (c) => c.type === 'skill' && c.skillId === 'express_lane');
    expect(state.getSnapshot().moveSpeed).toBe(
      PLAYER_BASE_STATS.moveSpeed + SKILLS.express_lane.moveSpeedBonus
    );

    // 2. Thick Apron (+25 maxHp & +25 heal)
    pickSpecificChoice(state, (c) => c.type === 'skill' && c.skillId === 'thick_apron');
    const expectedMaxHp = PLAYER_BASE_STATS.maxHp + SKILLS.thick_apron.maxHpBonus;
    expect(state.getSnapshot().maxHp).toBe(expectedMaxHp);
    expect(state.getSnapshot().hp).toBe(65); // 40 + 25

    // 3. Overtime Espresso (0.86^stacks cooldownMultiplier)
    pickSpecificChoice(state, (c) => c.type === 'skill' && c.skillId === 'overtime_espresso');
    pickSpecificChoice(state, (c) => c.type === 'skill' && c.skillId === 'overtime_espresso');
    expect(state.getSnapshot().cooldownMultiplier).toBeCloseTo(
      Math.pow(SKILLS.overtime_espresso.cooldownMultPerStack, 2),
      6
    );

    // 4. Barcode Overclock (1 + stacks * 0.22 damageMultiplier)
    pickSpecificChoice(state, (c) => c.type === 'skill' && c.skillId === 'barcode_overclock');
    expect(state.getSnapshot().damageMultiplier).toBeCloseTo(
      1 + SKILLS.barcode_overclock.damageMultPerStack,
      6
    );

    // 5. Heavy Bumper (1 + stacks * 0.25 knockbackMultiplier)
    pickSpecificChoice(state, (c) => c.type === 'skill' && c.skillId === 'heavy_bumper');
    expect(state.getSnapshot().knockbackMultiplier).toBeCloseTo(
      1 + SKILLS.heavy_bumper.knockbackMultPerStack,
      6
    );

    // 6. Clearance Pulse (clearance_shockwave stack & combat stats)
    pickSpecificChoice(state, (c) => c.type === 'skill' && c.skillId === 'clearance_shockwave');
    expect(state.getSnapshot().buffs.clearance_shockwave).toBe(1);
    expect(state.getPlayerCombatStats().clearancePulseStacks).toBe(1);

    // Breakroom Coffee heal (+35 HP clamped to maxHp = 105)
    pickSpecificChoice(state, (c) => c.type === 'heal' && c.id === 'heal_breakroom_coffee');
    expect(state.getSnapshot().hp).toBe(100); // 65 + 35
    pickSpecificChoice(state, (c) => c.type === 'heal' && c.id === 'heal_breakroom_coffee');
    expect(state.getSnapshot().hp).toBe(expectedMaxHp); // clamped to 105

    // Max every single skill stack and evolve all 4 Tier 2 weapons to Tier 3 Relic,
    // then confirm 3 distinct heal fallback choices are still produced
    for (const skillId of SKILL_IDS) {
      while (state.getSnapshot().buffs[skillId] < SKILLS[skillId].maxStacks) {
        pickSpecificChoice(state, (c) => c.type === 'skill' && c.skillId === skillId);
      }
    }
    for (const w of state.getSnapshot().weapons) {
      pickSpecificChoice(state, (c) => c.type === 'evolution' && c.weaponId === w.id);
    }

    const maxedDraft = state.openDraft({ source: 'level_up' });
    expect(maxedDraft.choices).toHaveLength(3);
    expect(new Set(maxedDraft.choices.map((c) => c.id)).size).toBe(3);
    expect(maxedDraft.choices.every((c) => c.type === 'heal')).toBe(true);
  });

  it('handles PORTAL_SPAWNED and FLOOR_CHANGED bonuses, healing, and floor credit/xp multipliers', () => {
    const { bus, state, emitted } = createHarness();
    startCombatRun(bus, state, 'pricing_gun');
    bus.emit(EVENTS.PLAYER_DAMAGED, { hp: 68 });

    bus.emit(EVENTS.PORTAL_SPAWNED, {
      floorId: 'stockroom',
      floorName: STORE_FLOORS.stockroom.name,
      x: 400,
      y: 300,
      remainingSec: PORTAL_CONFIG.lifetimeSec,
    });
    expect(state.getSnapshot().activePortal).toMatchObject({
      floorId: 'stockroom',
      remainingSec: PORTAL_CONFIG.lifetimeSec,
    });

    emitted.length = 0;
    bus.emit(EVENTS.FLOOR_CHANGED, {
      floorId: 'stockroom',
      floorName: STORE_FLOORS.stockroom.name,
      floorNumber: 2,
      bonusCredits: PORTAL_CONFIG.arrivalBonusCredits,
      healAmount: PORTAL_CONFIG.healAmount,
    });

    const snap = state.getSnapshot();
    expect(snap.floorId).toBe('stockroom');
    expect(snap.floorNumber).toBe(2);
    expect(snap.floorName).toBe(STORE_FLOORS.stockroom.name);
    expect(snap.floorBadge).toBe('2F • BULK STOCKROOM');
    expect(snap.floorsVisited).toEqual(['main_market', 'stockroom']);
    expect(snap.credits).toBe(30 + PORTAL_CONFIG.arrivalBonusCredits);
    expect(snap.hp).toBe(PLAYER_BASE_STATS.maxHp); // 68 + 20 clamped to 80
    expect(snap.activePortal).toBeNull();
    expect(emitted.some((e) => e.event === EVENTS.PLAYER_STATS_UPDATED)).toBe(true);
    expect(emitted.some((e) => e.event === EVENTS.STATE_CHANGED)).toBe(true);

    // Stockroom creditMult is 1.2 -> Frozen Meal (10 cr) gives 12 cr
    const creditsBeforeKill = snap.credits;
    simulateEnemyKills(bus, { frozen_meal: 1 });
    expect(state.getSnapshot().credits).toBe(creditsBeforeKill + 12);

    // Deli & Bakery xpMult is 1.2 -> Frozen Meal (22 xp) gives 26 xp
    bus.emit(EVENTS.FLOOR_CHANGED, {
      floorId: 'deli_bakery',
      floorNumber: 3,
      bonusCredits: 0,
      healAmount: 0,
    });
    const xpBeforeKill = state.getSnapshot().xp; // 22 from stockroom kill
    simulateEnemyKills(bus, { frozen_meal: 1 }); // 22 + 26 = 48 >= 45 -> levels to 2 with 3 xp left
    expect(state.getSnapshot().level).toBe(2);
    expect(state.getSnapshot().xp).toBe(xpBeforeKill + 26 - DRAFT_CONFIG.baseXpToLevel);
  });

  it('transitions to gameover on hp <= 0, clears transient state, and preserves layout/mute across resetToTitle', () => {
    const { bus, state, emitted } = createHarness();
    state.toggleSfx();
    expect(state.getSnapshot().sfxMuted).toBe(true);

    startCombatRun(bus, state, 'cart');
    bus.emit(EVENTS.LAYOUT_GENERATED, {
      signature: 'aisle-sig-01',
      archetype: 'vertical-aisles',
    });
    bus.emit(EVENTS.WAVE_TICK, { combatTimeElapsed: 47.5 });
    simulateEnemyKills(bus, { expired_can: 4 });

    bus.emit(EVENTS.PLAYER_DAMAGED, { hp: 20 });
    expect(state.getSnapshot().phase).toBe('combat');
    expect(state.getSnapshot().hp).toBe(20);

    emitted.length = 0;
    bus.emit(EVENTS.PLAYER_DAMAGED, { hp: 0 });
    const overSnap = state.getSnapshot();
    expect(overSnap.phase).toBe('gameover');
    expect(overSnap.hp).toBe(0);
    expect(overSnap.combatTimeElapsed).toBe(47.5);
    expect(overSnap.kills).toBe(4);
    expect(emitted.some((e) => e.event === EVENTS.RUN_ENDED && e.payload.outcome === 'gameover')).toBe(true);

    // Combat events outside combat are ignored
    bus.emit(EVENTS.ENEMY_DEFEATED, { enemyId: 'expired_can', credits: 99, xp: 99 });
    expect(state.getSnapshot().kills).toBe(4);

    // Reset via method retains layout history & sfxMuted
    emitted.length = 0;
    state.resetToTitle();
    const titleSnap = state.getSnapshot();
    expect(titleSnap.phase).toBe('title');
    expect(titleSnap.credits).toBe(0);
    expect(titleSnap.kills).toBe(0);
    expect(titleSnap.bossKills).toBe(0);
    expect(titleSnap.level).toBe(1);
    expect(titleSnap.floorsVisited).toEqual([]);
    expect(titleSnap.lastLayoutSignature).toBe('aisle-sig-01');
    expect(titleSnap.lastLayoutArchetype).toBe('vertical-aisles');
    expect(titleSnap.sfxMuted).toBe(true);

    // External RESET_TO_TITLE event also safely sets phase = 'title' without recursion
    state.startRun('pricing_gun');
    bus.emit(EVENTS.RESET_TO_TITLE);
    expect(state.getSnapshot().phase).toBe('title');
  });

  it('returns deep-cloned snapshots and combat stats so external mutations cannot corrupt state', () => {
    const { bus, state } = createHarness();
    startCombatRun(bus, state, 'cart');
    bus.emit(EVENTS.LAYOUT_GENERATED, {
      signature: 'sig-99',
      archetype: 'courtyard-islands',
      shelves: [{ x: 10, y: 20 }],
    });
    bus.emit(EVENTS.BOSS_SPAWNED, { id: 'boss_pallet_golem', hp: 500, maxHp: 540 });
    state.openDraft({ source: 'level_up' });

    const snap = state.getSnapshot();
    snap.weapons[0].tier = 99;
    snap.buffs.express_lane = 99;
    snap.floorsVisited.push('hacked');
    snap.activeBoss.hp = 1;
    snap.draft.choices[0].title = 'hacked';
    snap.currentLayoutMeta.shelves[0].x = 999;

    const combatStats = state.getPlayerCombatStats();
    combatStats.weapons[0].rarity = 'mythic';
    combatStats.buffs.thick_apron = 99;

    const clean = state.getSnapshot();
    expect(clean.weapons[0]).toEqual({ id: 'cart', tier: 1, rarity: 'common' });
    expect(clean.buffs.express_lane).toBe(0);
    expect(clean.buffs.thick_apron).toBe(0);
    expect(clean.floorsVisited).toEqual(['main_market']);
    expect(clean.activeBoss.hp).toBe(500);
    expect(clean.draft.choices[0].title).not.toBe('hacked');
    expect(clean.currentLayoutMeta.shelves[0].x).toBe(10);
  });

  it('unlocks Tier 3 Relic Evolutions when weapon is Tier 2 + paired skill, preserves rarity, and emits WEAPON_EVOLVED', () => {
    const { bus, state, emitted } = createHarness();
    startCombatRun(bus, state, 'cart');

    // Upgrade cart to Tier 2 Rare + acquire Heavy Bumper
    pickSpecificChoice(state, (c) => c.type === 'tier_upgrade' && c.weaponId === 'cart');
    pickSpecificChoice(state, (c) => c.type === 'rarity_upgrade' && c.weaponId === 'cart');
    pickSpecificChoice(state, (c) => c.type === 'skill' && c.skillId === 'heavy_bumper');

    emitted.length = 0;
    const res = pickSpecificChoice(
      state,
      (c) => c.type === 'evolution' && c.weaponId === 'cart'
    );
    expect(res.ok).toBe(true);
    expect(res.choice.title).toBe('Forklift Juggernaut');

    const snap = state.getSnapshot();
    const cart = snap.weapons.find((w) => w.id === 'cart');
    expect(cart).toEqual({ id: 'cart', tier: 3, rarity: 'rare' });
    expect(getWeaponDamage(cart)).toBe(Math.round(18 * 1.5 * 1.35));
    expect(snap.bestiary.evolutions).toContain('cart');

    const evoEvt = emitted.find((e) => e.event === EVENTS.WEAPON_EVOLVED);
    expect(evoEvt).toBeTruthy();
    expect(evoEvt.payload).toMatchObject({
      weaponId: 'cart',
      name: 'Forklift Juggernaut',
      rarity: 'rare',
      tier: 3,
    });
  });

  it('records Shift History (capped at 10), Personal Best records, Bestiary tracking, and persists via localStorage', () => {
    const store = new Map();
    const prevWindow = globalThis.window;
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
      },
    };

    try {
      const { bus, state } = createHarness();
      startCombatRun(bus, state, 'cart');

      bus.emit(EVENTS.WAVE_TICK, { combatTimeElapsed: 112, timeLoopCount: 1, eerieLevel: 3 });
      simulateEnemyKills(bus, {
        weeping_mannequin: 2,
        spill_spitter: 1,
      });
      while (state.getSnapshot().phase === 'draft') {
        state.pickDraftChoice(0);
      }
      bus.emit(EVENTS.BOSS_SPAWNED, {
        id: 'boss_soda_baron',
        hp: MINI_BOSSES.boss_soda_baron.hp,
        maxHp: MINI_BOSSES.boss_soda_baron.hp,
      });
      bus.emit(EVENTS.BOSS_DEFEATED, { id: 'boss_soda_baron', credits: 55, xp: 10 });
      while (state.getSnapshot().phase === 'draft') {
        state.pickDraftChoice(0);
      }
      bus.emit(EVENTS.FLOOR_CHANGED, {
        floorId: 'cold_storage',
        floorName: STORE_FLOORS.cold_storage.name,
        floorNumber: 2,
      });
      simulateEnemyKills(bus, { frost_crawler: 1 });
      while (state.getSnapshot().phase === 'draft') {
        state.pickDraftChoice(0);
      }
      bus.emit(EVENTS.PLAYER_DAMAGED, { hp: 0 });

      const overSnap = state.getSnapshot();
      expect(overSnap.phase).toBe('gameover');
      expect(overSnap.lastRunNewRecords).toEqual(
        expect.arrayContaining(['SURVIVAL TIME', 'KILLS', 'TIME LOOP', 'MINI-BOSSES'])
      );
      expect(overSnap.shiftHistory).toHaveLength(1);
      expect(overSnap.shiftHistory[0]).toMatchObject({
        outcome: 'gameover',
        starterWeaponId: 'cart',
        timeSec: 112,
        loopCount: 2,
        kills: 4,
        bossKills: 1,
        floorCode: 'B1',
      });
      expect(overSnap.bestiary.enemies.weeping_mannequin).toEqual({ seen: true, kills: 2 });
      expect(overSnap.bestiary.enemies.spill_spitter).toEqual({ seen: true, kills: 1 });
      expect(overSnap.bestiary.enemies.frost_crawler).toEqual({ seen: true, kills: 1 });
      expect(overSnap.bestiary.bosses.boss_soda_baron).toEqual({ seen: true, kills: 1 });
      expect(overSnap.bestiary.floors).toEqual(['main_market', 'cold_storage']);

      // Log 11 more runs to confirm shiftHistory caps at 10
      for (let i = 0; i < 11; i += 1) {
        startCombatRun(bus, state, 'pricing_gun');
        bus.emit(EVENTS.WAVE_TICK, { combatTimeElapsed: 8 + i });
        bus.emit(EVENTS.PLAYER_DAMAGED, { hp: 0 });
      }
      expect(state.getSnapshot().shiftHistory).toHaveLength(10);
      expect(state.getSnapshot().lastRunNewRecords).toEqual([]);

      // Reload into a fresh RunState instance from localStorage
      const reloaded = new RunState(new EventBus());
      const reloadSnap = reloaded.getSnapshot();
      expect(reloadSnap.lifetimeStats.runsCompleted).toBe(12);
      expect(reloadSnap.shiftHistory).toHaveLength(10);
      expect(reloadSnap.bestiary.enemies.weeping_mannequin.kills).toBe(2);

      // Full wipe via resetMetaProgress
      reloaded.resetMetaProgress();
      const wiped = reloaded.getSnapshot();
      expect(wiped.shiftHistory).toEqual([]);
      expect(wiped.bestiary.evolutions).toEqual([]);
      expect(wiped.lifetimeStats.runsCompleted).toBe(0);
      expect(wiped.lifetimeStats.bestLoopCount).toBe(0);
    } finally {
      if (prevWindow === undefined) {
        delete globalThis.window;
      } else {
        globalThis.window = prevWindow;
      }
    }
  });

  it('tracks Kill Streak combo/Fever state via COMBO_UPDATED and applies collectPickup rewards safely', () => {
    const store = new Map();
    const prevWindow = globalThis.window;
    globalThis.window = {
      localStorage: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => store.set(k, String(v)),
      },
    };

    try {
      const { bus, state } = createHarness();
      startCombatRun(bus, state, 'cart');

      // Baseline ENEMY_DEFEATED stays untouched while collectPickup adds scaled pickups
      bus.emit(EVENTS.PLAYER_DAMAGED, { damage: 40 });
      expect(state.getSnapshot().hp).toBe(PLAYER_BASE_STATS.maxHp - 40);

      expect(state.collectPickup({ credits: 10, xp: 15, heal: 25 })).toBe(true);
      let snap = state.getSnapshot();
      expect(snap.credits).toBe(STARTING_CREDITS + 10);
      expect(snap.xp).toBe(15);
      expect(snap.hp).toBe(PLAYER_BASE_STATS.maxHp - 15);

      // COMBO_UPDATED updates live comboCount, bestCombo, and feverActive without ending run
      bus.emit(EVENTS.COMBO_UPDATED, { comboCount: 18, bestCombo: 18, feverActive: false });
      bus.emit(EVENTS.COMBO_UPDATED, { comboCount: 36, bestCombo: 36, feverActive: true });
      bus.emit(EVENTS.COMBO_UPDATED, { comboCount: 0, bestCombo: 36, feverActive: false });
      snap = state.getSnapshot();
      expect(snap.comboCount).toBe(0);
      expect(snap.bestCombo).toBe(36);
      expect(snap.feverActive).toBe(false);

      // Ending run records KILL STREAK new record and persists bestCombo across reload
      bus.emit(EVENTS.PLAYER_DAMAGED, { hp: 0 });
      const overSnap = state.getSnapshot();
      expect(overSnap.lastRunNewRecords).toContain('KILL STREAK');
      expect(overSnap.lifetimeStats.bestCombo).toBe(36);
      expect(overSnap.shiftHistory[0].bestCombo).toBe(36);

      const reloaded = new RunState(new EventBus());
      expect(reloaded.getSnapshot().lifetimeStats.bestCombo).toBe(36);
    } finally {
      if (prevWindow === undefined) {
        delete globalThis.window;
      } else {
        globalThis.window = prevWindow;
      }
    }
  });
});
