import {
  BESTIARY_ENTRIES,
  DRAFT_CONFIG,
  ENEMIES,
  FLOOR_POWERUPS,
  HUD_ICONS,
  MINI_BOSSES,
  SKILL_SPRITES,
  STORE_FLOORS,
  STORE_FLOOR_ORDER,
  WEAPONS,
  WEAPON_EVOLUTIONS,
  WEAPON_IDS,
  WEAPON_SPRITES,
} from '../config/catalog.js';

const BASE_TIME_MS = Date.UTC(2026, 11, 2, 5, 45, 0);
const isoHoursAgo = (hours) => new Date(BASE_TIME_MS - hours * 3600 * 1000).toISOString();
const dayLabel = (daysAgo) => {
  const d = new Date(BASE_TIME_MS - daysAgo * 86400 * 1000);
  return `${d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })} ${String(d.getUTCDate()).padStart(2, '0')}`;
};

const SPRITE_BY_ENEMY_ID = {
  expired_can: '/assets/sprites/enemy_expired_can.png',
  spoiled_soda: '/assets/sprites/enemy_spoiled_soda.png',
  frozen_meal: '/assets/sprites/enemy_frozen_meal.png',
  boss_pallet_golem: '/assets/sprites/boss_pallet_golem.png',
  boss_soda_baron: '/assets/sprites/boss_soda_baron.png',
  boss_freezer_king: '/assets/sprites/boss_freezer_king.png',
};

function computeGrade(survivalSec, kills, loopCount) {
  const score = survivalSec + kills * 0.4 + loopCount * 75;
  if (score >= 340) return 'S';
  if (score >= 220) return 'A';
  if (score >= 130) return 'B';
  if (score >= 65) return 'C';
  return 'D';
}

function createMasteryMap(profileSeed) {
  const mastery = {};
  STORE_FLOOR_ORDER.forEach((floorId, idx) => {
    const base = Math.max(12, Math.min(100, profileSeed.basePct - idx * profileSeed.step + ((idx % 2) * 7)));
    const masteryLevel = Math.max(1, Math.min(20, Math.round(base / 5)));
    mastery[floorId] = {
      floorId,
      floorCode: STORE_FLOORS[floorId].code,
      floorName: STORE_FLOORS[floorId].name,
      masteryLevel,
      totalPct: base,
      categories: {
        combat: { done: Math.round((base / 100) * 26), total: 26 },
        discovery: { done: Math.round((base / 100) * 34), total: 34 },
        feats: { done: Math.round((base / 100) * 27), total: 27 },
        relics: { done: Math.min(5, Math.max(1, Math.round((base / 100) * 5))), total: 5 },
      },
      bestSurvivalSec: Math.round(65 + base * 2.4 - idx * 8),
      runsOnFloor: Math.max(1, Math.round(base / 11)),
    };
  });
  return mastery;
}

/**
 * Generates a fresh, normalized relational mock dataset for all 10 Player Hub screens
 * and all 8 Store #13 Management Terminal modules.
 */
export function createInitialMockDatabase() {
  // 1. Weapons (seeded from live WEAPONS catalog + telemetry metrics)
  const weaponAnalyticsMeta = {
    cart: { avgDps: 84, pickRatePct: 28.4, winRatePct: 61.2, category: 'MELEE' },
    pricing_gun: { avgDps: 98, pickRatePct: 24.7, winRatePct: 64.8, category: 'RANGED' },
    mop_spinner: { avgDps: 76, pickRatePct: 16.5, winRatePct: 58.9, category: 'AURA' },
    barcode_laser: { avgDps: 112, pickRatePct: 17.8, winRatePct: 68.4, category: 'PIERCE' },
    can_launcher: { avgDps: 105, pickRatePct: 12.6, winRatePct: 66.1, category: 'ORDNANCE' },
  };

  const weapons = WEAPON_IDS.map((id) => {
    const def = WEAPONS[id];
    const meta = weaponAnalyticsMeta[id] || { avgDps: 75, pickRatePct: 15, winRatePct: 55, category: 'GEAR' };
    const evo = WEAPON_EVOLUTIONS[id];
    return {
      id,
      name: def.tiers[1].name,
      tier2Name: def.tiers[2].name,
      tier3Name: def.tiers[3]?.name || evo?.name || def.tiers[2].name,
      category: meta.category,
      baseDamage: def.baseDamage,
      cooldownMs: def.cooldownMs,
      range: def.range,
      evoSkillId: evo?.requiredSkillId || null,
      summary: def.tiers[1].summary,
      tier2Summary: def.tiers[2].summary,
      tier3Summary: def.tiers[3]?.summary || '',
      spriteUrl: WEAPON_SPRITES[id],
      avgDps: meta.avgDps,
      pickRatePct: meta.pickRatePct,
      winRatePct: meta.winRatePct,
      enabled: true,
      updatedAt: isoHoursAgo(4),
    };
  });

  // 2. Enemies + Mini-Bosses (with archival lore, redacted lines, drop tables & telemetry)
  const enemyTelemetry = {
    expired_can: { spawnWeight: 42, lethalityPct: 9.4, totalKillsGlobal: 41820, sectorCode: 'SEC-01A' },
    spoiled_soda: { spawnWeight: 22, lethalityPct: 18.6, totalKillsGlobal: 19240, sectorCode: 'SEC-02C' },
    frozen_meal: { spawnWeight: 12, lethalityPct: 14.2, totalKillsGlobal: 9410, sectorCode: 'SEC-03F' },
    weeping_mannequin: { spawnWeight: 14, lethalityPct: 26.8, totalKillsGlobal: 6840, sectorCode: 'SEC-04L' },
    spill_spitter: { spawnWeight: 16, lethalityPct: 17.5, totalKillsGlobal: 11220, sectorCode: 'SEC-05P' },
    frost_crawler: { spawnWeight: 18, lethalityPct: 15.1, totalKillsGlobal: 7490, sectorCode: 'SEC-B1K' },
    pallet_hauler: { spawnWeight: 11, lethalityPct: 19.7, totalKillsGlobal: 5320, sectorCode: 'SEC-2FM' },
    grease_fiend: { spawnWeight: 15, lethalityPct: 21.3, totalKillsGlobal: 6180, sectorCode: 'SEC-3FD' },
    wet_slinker: { spawnWeight: 17, lethalityPct: 16.4, totalKillsGlobal: 5940, sectorCode: 'SEC-GFW' },
    receipt_wraith: { spawnWeight: 14, lethalityPct: 22.9, totalKillsGlobal: 4820, sectorCode: 'SEC-4FR' },
    boss_pallet_golem: { spawnWeight: 4, lethalityPct: 31.4, totalKillsGlobal: 1820, sectorCode: 'OMEGA-01' },
    boss_soda_baron: { spawnWeight: 3, lethalityPct: 35.8, totalKillsGlobal: 1290, sectorCode: 'OMEGA-02' },
    boss_freezer_king: { spawnWeight: 2, lethalityPct: 41.2, totalKillsGlobal: 840, sectorCode: 'OMEGA-03' },
  };

  const dossierReports = {
    expired_can: {
      clearance: 'LEVEL 1 // INVENTORY ANOMALY',
      lightBehavior: 'Flanks outside active flashlight cone; scatters momentarily on Flash Dash bursts.',
      dossierSummary:
        'Standard Del Monte and Puregold private-label tins whose best-before stamp rolled past 11:59 PM. Autonomous locomotion triggers immediately after main ballast blackout.',
      redactedSegment: 'BATCH #13-904 PRODUCED SOUND SIMILAR TO CASH REGISTER BELL PRIOR TO BREACH',
      dropTable: ['2x XP Gem (65%)', '3x Register Credits (45%)'],
    },
    spoiled_soda: {
      clearance: 'LEVEL 2 // PRESSURIZED HAZARD',
      lightBehavior: 'Crimson warning laser visible through fog; beam illumination reveals windup earlier.',
      dossierSummary:
        'Fermented two-liter cola vessels operating under extreme CO2 internal shear. Compress contents for 0.56s before launching down center aisles.',
      redactedSegment: 'DO NOT SHAKE OR STORE NEAR BREAKROOM HEATERS PER INCIDENT MEMO 09',
      dropTable: ['14 XP Gem (70%)', '6x Register Credits (55%)', 'Turbo Cell (4%)'],
    },
    frozen_meal: {
      clearance: 'LEVEL 2 // COLD-CHAIN HEAVY',
      lightBehavior: 'Frosted plastic seal glints amber under high-output scanner beams.',
      dossierSummary:
        'Swollen microwaveable dinner trays fused inside industrial frost. Extremely high knockback inertia; confirmed to shelter Brass Supply Chests inside ribbed foil cartons.',
      redactedSegment: 'TRAYS CONTAIN NO FOODSTUFFS AFTER THAW — ONLY CONGEALED BARCODES',
      dropTable: ['22 XP Gem (80%)', '10x Credits (65%)', 'Supply Chest (18%)'],
    },
    weeping_mannequin: {
      clearance: 'LEVEL 4 // PHOTOREACTIVE STALKER',
      lightBehavior: 'PETRIFIES SOLID inside flashlight beam or Flash Dash strobe for 2.4s. Sprints blindly in darkness.',
      dossierSummary:
        'Department store fiberglass display forms recovered after Puregold acquired the adjacent annex in 2019. Vocal chords absent; joints lock audibly under halogen spectra.',
      redactedSegment: 'NIGHT MANAGER REYES FOUND FACING AISLE 7 WITH 14 MANNEQUINS BEHIND HIM AT 03:12 AM',
      dropTable: ['18 XP Gem (85%)', '9x Credits (60%)', 'Fever Core (6%)'],
    },
    spill_spitter: {
      clearance: 'LEVEL 3 // BIO-SOLVENT VECTOR',
      lightBehavior: 'Maintains perimeter distance at edge of employee flashlight falloff.',
      dossierSummary:
        'Mutated industrial bleach and floor-wax jugs that expectorate corrosive green surfactant puddles across checkout lanes.',
      redactedSegment: 'CHEMICAL ANALYSIS MATCHES NEON SLUDGE LEAKING BEHIND FREEZER B1 DOOR',
      dropTable: ['16 XP Gem (75%)', '8x Credits (55%)'],
    },
    frost_crawler: {
      clearance: 'LEVEL 2 // B1 EXCLUSIVES',
      lightBehavior: 'Ice carapace refracts blue light; chill debuff stacks inside unlit alcoves.',
      dossierSummary:
        'Rapid multi-limbed freezer coil parasites thriving beneath -12°C blower vents in Cold Storage Basement B1.',
      redactedSegment: 'COMPRESSOR UNIT #4 PULSES AT 19HZ WHENEVER DOOR SEAL IS BROKEN',
      dropTable: ['15 XP Gem (72%)', '7x Credits (50%)'],
    },
    pallet_hauler: {
      clearance: 'LEVEL 3 // 2F WAREHOUSE UNIT',
      lightBehavior: 'Heavy steel pallet forks deflect light grazing hits.',
      dossierSummary:
        'Shrink-wrapped bulk beverage stack animated as an armored juggernaut on Stockroom Mezzanine 2F. High probability of dropping Supply Chests.',
      redactedSegment: 'MANIFEST LABELS ALL LIST DESTINATION AS FLOOR INFINITY',
      dropTable: ['24 XP Gem (85%)', '14x Credits (70%)', 'Supply Chest (18%)'],
    },
    grease_fiend: {
      clearance: 'LEVEL 3 // 3F THERMAL THREAT',
      lightBehavior: 'Embers glow vividly even at maximum darkness.',
      dossierSummary:
        'Hyper-volatile rotisserie drippings coalesced around 3F Deli baskets. Detonates on structural rupture — maintain safe cart spacing.',
      redactedSegment: 'FRYER OIL HAS NOT BEEN DRAINED SINCE OPENING NIGHT LOOP #1',
      dropTable: ['26 XP Gem (80%)', '8x Credits (60%)', 'First Aid Kit (5%)'],
    },
    wet_slinker: {
      clearance: 'LEVEL 2 // GF TERRAZZO HUNTER',
      lightBehavior: 'Translucent brine sheen camouflages on wet tiles until lit.',
      dossierSummary:
        'Tidal ice-bed ambushers slinking out of Fresh Market stainless drains on Ground Floor.',
      redactedSegment: 'SALT WATER TRACE MATCHES MANILA BAY DESPITE BRANCH ALTITUDE IN LA TRINIDAD',
      dropTable: ['19 XP Gem (78%)', '9x Credits (58%)'],
    },
    receipt_wraith: {
      clearance: 'LEVEL 3 // 4F REGISTER SPECTER',
      lightBehavior: 'Thermal ribbon flickers crimson under Barcode Laser.',
      dossierSummary:
        'Miles of unprinted voided receipt tape twisted into hovering ledger phantoms in Suki Wholesale Bay 4F.',
      redactedSegment: 'EVERY RIBBON PRINTS IDENTICAL TIMESTAMP 05:59:59 AM // MANAGER OVERRIDE REQUIRED',
      dropTable: ['24 XP Gem (80%)', '16x Credits (85%)'],
    },
    boss_pallet_golem: {
      clearance: 'OMEGA-01 // MILESTONE WARDEN',
      lightBehavior: 'Eyes blaze crimson through complete blackout fog.',
      dossierSummary:
        'Colossal composite of forklift forks, cinder blocks, and 400kg rice sacks. Charges down main arteries; bait into heavy shelving racks to break momentum.',
      redactedSegment: 'IDENTIFICATION BADGE #000-ORIGIN WELDED INSIDE CHEST CAVITY',
      dropTable: ['Boss Jackpot Chest (100%)', '45x Credits', '+8 Shift Stamps'],
    },
    boss_soda_baron: {
      clearance: 'OMEGA-02 // CARBONATED TYRANT',
      lightBehavior: 'Neon magenta froth pulses prior to 8-way fizz novas.',
      dossierSummary:
        'Sovereign fountain-syrup amalgamation emitting radial pressurized projectiles every 2.5 seconds.',
      redactedSegment: 'CARBONATION PRESSURE EXCEEDS STANDARD BOTTLING LIMITS BY 1400%',
      dropTable: ['Boss Jackpot Chest (100%)', '55x Credits', '+8 Shift Stamps'],
    },
    boss_freezer_king: {
      clearance: 'OMEGA-03 // SUB-ZERO OVERLORD',
      lightBehavior: 'Projects 165px arctic warning halo before cryo detonation.',
      dossierSummary:
        'Manifestation of Meat Locker #2 walk-in vault. Alternates widening frost novae with 10-shard ice barrages.',
      redactedSegment: 'INTERIOR LOCK ENGAGED FROM OUTSIDE // TEMPERATURE READS -40°C AND FALLING',
      dropTable: ['Boss Jackpot Chest (100%)', '70x Credits', '+8 Shift Stamps'],
    },
  };

  const enemies = BESTIARY_ENTRIES.map((entry) => {
    const isBoss = entry.category === 'boss';
    const raw = isBoss ? MINI_BOSSES[entry.id] : ENEMIES[entry.id];
    const tel = enemyTelemetry[entry.id] || { spawnWeight: 10, lethalityPct: 12, totalKillsGlobal: 2500, sectorCode: 'SEC-XX' };
    const report = dossierReports[entry.id] || {
      clearance: 'LEVEL 2',
      lightBehavior: 'No anomalous optical response.',
      dossierSummary: entry.tip,
      redactedSegment: 'DATA EXPUNGED',
      dropTable: ['Standard Drops'],
    };
    return {
      id: entry.id,
      name: entry.name,
      category: isBoss ? 'boss' : raw?.lightReactive ? 'anomaly' : raw?.exclusiveFloor ? 'floor' : 'common',
      isBoss,
      floorId: raw?.exclusiveFloor || (isBoss ? 'all' : 'all'),
      floorTag: entry.floorTag,
      threat: entry.threat,
      tip: entry.tip,
      hp: raw?.hp ?? 50,
      speed: raw?.speed ?? 100,
      damage: raw?.damage ?? 14,
      credits: raw?.credits ?? 5,
      xp: raw?.xp ?? 12,
      radius: raw?.radius ?? 14,
      knockbackResist: raw?.knockbackResist ?? 1.0,
      spawnWeight: tel.spawnWeight,
      lethalityPct: tel.lethalityPct,
      totalKillsGlobal: tel.totalKillsGlobal,
      sectorCode: tel.sectorCode,
      clearance: report.clearance,
      lightBehavior: report.lightBehavior,
      dossierSummary: report.dossierSummary,
      redactedSegment: report.redactedSegment,
      dropTable: report.dropTable,
      spriteUrl: SPRITE_BY_ENEMY_ID[entry.id] || null,
      enabled: true,
      discoveredByDefault: entry.id !== 'wet_slinker' && entry.id !== 'receipt_wraith' && entry.id !== 'boss_freezer_king',
    };
  });

  // 3. Control-style Incident Reports for Bestiary Archive
  const incidentReports = [
    {
      id: 'rpt_night_shift_01',
      title: 'Branch #13 Blackout Memo',
      classification: 'REPORTS // INTERNAL LOG #13-A',
      compiledBy: 'D. Santos, Loss Prevention Lead',
      orderedBy: 'Store Operations Directorate',
      date: '2026-11-28',
      redactedWords: ['05:59:59 AM', 'Sub-Basement B1', 'Pallet Golem'],
      paragraphs: [
        'At 11:58:42 PM on November 28, backup generators failed to isolate Puregold La Trinidad Branch #13 during scheduled inventory count.',
        'All electronic sliding doors locked automatically as register clocks froze on [REDACTED]. Aisles 1 through 9 subsequently expanded beyond surveyed floor blueprints into [REDACTED].',
        'Clerks issued emergency Flash Dash strobes and reinforced shopping carts held off hostile stock waves including [REDACTED] until manual override.',
      ],
    },
    {
      id: 'rpt_time_loop_anomaly',
      title: '06:00 AM Rewind Observation',
      classification: 'REPORTS // TEMPORAL ANOMALY',
      compiledBy: 'M. Reyes, Night Auditor',
      orderedBy: 'Branch Compliance Division',
      date: '2026-11-30',
      redactedWords: ['108 seconds', 'Loop #2', 'amber haze'],
      paragraphs: [
        'Closing time does not end the shift. Every [REDACTED], store PA chimes distort downward in pitch while register LCD displays snap from 06:00 AM back to 12:00 AM.',
        'Following [REDACTED], fluorescent ballasts begin emitting an unshielded [REDACTED], increasing expired stock velocity across all 6 departments.',
      ],
    },
    {
      id: 'rpt_suki_economy',
      title: 'Suki Stamp & Roulette Terminal',
      classification: 'REPORTS // POS HARDWARE',
      compiledBy: 'E. Velasco, Systems Tech',
      orderedBy: 'Finance & Loyalty Ops',
      date: '2026-12-01',
      redactedWords: ['40 Suki cr', 'Tier 3 Relic', 'Forklift Juggernaut'],
      paragraphs: [
        'Checkout Terminals automatically convert felled hostiles into spendable Suki Credits. Manual pulls priced at [REDACTED] reliably yield combat hardware modifications.',
        'Combining Tier 2 arsenal hardware with matching department skills unlocks [REDACTED] awakenings — most notably the heavy [REDACTED] chassis.',
      ],
    },
    {
      id: 'rpt_weeping_display',
      title: 'Incident 04: Display Stalkers',
      classification: 'REPORTS // OPTICAL CONTAINMENT',
      compiledBy: 'Night Clerk #013',
      orderedBy: 'Safety & Security',
      date: '2026-12-01',
      redactedWords: ['2,400 ms', 'Flash Dash', 'zero velocity'],
      paragraphs: [
        'Display mannequin units recovered from Annex B demonstrate immediate kinetic arrest ([REDACTED]) whenever direct headlamp luminance strikes the torso.',
        'Triggering an emergency [REDACTED] strobe pulse freezes nearby stalkers for [REDACTED], giving clerks breathing room to clear congested cold-storage chokepoints.',
      ],
    },
  ];

  // 4. Items Catalog for RE4 10x6 Spatial Attache Case + Admin Item CRUD
  const items = [
    {
      id: 'item_cart',
      name: 'Shopping Cart',
      type: 'weapon',
      weaponId: 'cart',
      rarity: 'common',
      w: 3,
      h: 2,
      stackable: false,
      maxStack: 1,
      quantity: 1,
      valueStamps: 18,
      dropWeight: 20,
      spriteUrl: WEAPON_SPRITES.cart,
      description: 'Reinforced steel pusher with 150° sweep & knockback bumper. Double-click or hit Equip to set starter.',
      statsLabel: '18 DMG · 1.15s · KNOCKBACK',
      enabled: true,
    },
    {
      id: 'item_pricing_gun',
      name: 'Pricing Gun',
      type: 'weapon',
      weaponId: 'pricing_gun',
      rarity: 'rare',
      w: 2,
      h: 2,
      stackable: false,
      maxStack: 1,
      quantity: 1,
      valueStamps: 24,
      dropWeight: 18,
      spriteUrl: WEAPON_SPRITES.pricing_gun,
      description: 'Modified Avery labeler firing high-velocity markdown tags with burst potential.',
      statsLabel: '12 DMG · 0.68s · 420 PX',
      enabled: true,
    },
    {
      id: 'item_mop_spinner',
      name: 'Industrial Mop',
      type: 'weapon',
      weaponId: 'mop_spinner',
      rarity: 'common',
      w: 4,
      h: 1,
      stackable: false,
      maxStack: 1,
      quantity: 1,
      valueStamps: 20,
      dropWeight: 16,
      spriteUrl: WEAPON_SPRITES.mop_spinner,
      description: '360° soapy spin sweep that slows pursuing stock across wet terrazzo.',
      statsLabel: '15 DMG · 1.25s · SLOW 38%',
      enabled: true,
    },
    {
      id: 'item_barcode_laser',
      name: 'Barcode Scanner',
      type: 'weapon',
      weaponId: 'barcode_laser',
      rarity: 'rare',
      w: 2,
      h: 1,
      stackable: false,
      maxStack: 1,
      quantity: 1,
      valueStamps: 28,
      dropWeight: 14,
      spriteUrl: WEAPON_SPRITES.barcode_laser,
      description: 'Overclocked crimson optical beam slicing clean through packed aisle columns.',
      statsLabel: '16 DMG · 1.05s · PIERCE',
      enabled: true,
    },
    {
      id: 'item_can_launcher',
      name: 'Soup-Can Cannon',
      type: 'weapon',
      weaponId: 'can_launcher',
      rarity: 'rare',
      w: 3,
      h: 1,
      stackable: false,
      maxStack: 1,
      quantity: 1,
      valueStamps: 30,
      dropWeight: 12,
      spriteUrl: WEAPON_SPRITES.can_launcher,
      description: 'Pneumatic bulk-aisle mortar launching clearance tins with 96px splash detonation.',
      statsLabel: '24 DMG · 1.45s · SPLASH',
      enabled: true,
    },
    {
      id: 'item_relic_juggernaut',
      name: 'Forklift Core',
      type: 'relic',
      rarity: 'relic',
      w: 2,
      h: 2,
      stackable: false,
      maxStack: 1,
      quantity: 1,
      valueStamps: 45,
      dropWeight: 5,
      spriteUrl: HUD_ICONS.flashDash,
      description: 'Awakened Tier-3 blueprint key. Combines Reinforced Cart + Heavy Bumper during live shifts.',
      statsLabel: 'T3 RELIC · 200° SWEEP',
      enabled: true,
    },
    {
      id: 'item_mod_overclock',
      name: 'Barcode Overclock',
      type: 'module',
      rarity: 'rare',
      w: 1,
      h: 2,
      stackable: true,
      maxStack: 5,
      quantity: 2,
      valueStamps: 14,
      dropWeight: 22,
      spriteUrl: SKILL_SPRITES.barcode_overclock,
      description: 'Hardware firmware chip boosting all weapon damage by +22% per stack.',
      statsLabel: '+22% DMG / STACK',
      enabled: true,
    },
    {
      id: 'item_mod_espresso',
      name: 'Overtime Espresso',
      type: 'module',
      rarity: 'common',
      w: 1,
      h: 2,
      stackable: true,
      maxStack: 5,
      quantity: 3,
      valueStamps: 12,
      dropWeight: 24,
      spriteUrl: SKILL_SPRITES.overtime_espresso,
      description: 'Puregold night-crew cold brew trimming weapon fire intervals by 14%.',
      statsLabel: '-14% COOLDOWN',
      enabled: true,
    },
    {
      id: 'item_mod_apron',
      name: 'Kevlar Apron Plate',
      type: 'module',
      rarity: 'common',
      w: 2,
      h: 1,
      stackable: true,
      maxStack: 4,
      quantity: 2,
      valueStamps: 11,
      dropWeight: 25,
      spriteUrl: SKILL_SPRITES.thick_apron,
      description: 'Stitched deli-butcher kevlar insert adding +25 Max HP.',
      statsLabel: '+25 MAX HP',
      enabled: true,
    },
    {
      id: 'item_mod_shockwave',
      name: 'Clearance Capacitor',
      type: 'module',
      rarity: 'rare',
      w: 1,
      h: 2,
      stackable: true,
      maxStack: 3,
      quantity: 1,
      valueStamps: 16,
      dropWeight: 18,
      spriteUrl: SKILL_SPRITES.clearance_shockwave,
      description: 'Discharges a 150px knockback ring every 4.6 seconds.',
      statsLabel: 'AOE PULSE RING',
      enabled: true,
    },
    {
      id: 'item_cons_coffee',
      name: 'Breakroom Coffee',
      type: 'consumable',
      rarity: 'common',
      w: 1,
      h: 1,
      stackable: true,
      maxStack: 10,
      quantity: 5,
      valueStamps: 6,
      dropWeight: 34,
      spriteUrl: SKILL_SPRITES.heal,
      description: 'Use between shifts for an instant +5 Shift Stamps morale perk or salvage for supplies.',
      statsLabel: '+35 HP / +5 ★ PERK',
      enabled: true,
    },
    {
      id: 'item_cons_magnet',
      name: 'Suki Magnet',
      type: 'consumable',
      rarity: 'rare',
      w: 1,
      h: 1,
      stackable: true,
      maxStack: 6,
      quantity: 2,
      valueStamps: 9,
      dropWeight: 19,
      spriteUrl:
        "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cpath d='M18 35 V21 a14 14 0 0 1 28 0 V35' fill='none' stroke='%237f1d1d' stroke-width='13' stroke-linecap='butt'/%3E%3Cpath d='M18 35 V21 a14 14 0 0 1 28 0 V35' fill='none' stroke='%23dc2626' stroke-width='9' stroke-linecap='butt'/%3E%3Cpath d='M16.5 33 V21 a15.5 15.5 0 0 1 14 -14.5' fill='none' stroke='%23f87171' stroke-width='2' stroke-linecap='round'/%3E%3Crect x='12.5' y='34' width='11' height='10' rx='1.5' fill='%23e5e7eb' stroke='%2309090b' stroke-width='1.5'/%3E%3Crect x='40.5' y='34' width='11' height='10' rx='1.5' fill='%23e5e7eb' stroke='%2309090b' stroke-width='1.5'/%3E%3Cpath d='M13 49 q19 9 38 0' fill='none' stroke='%23facc15' stroke-width='2.6' stroke-linecap='round'/%3E%3Cpath d='M20 55 q12 6 24 0' fill='none' stroke='%23facc15' stroke-width='2' stroke-linecap='round' opacity='0.85'/%3E%3C/svg%3E",
      description: 'Super-neodymium belt magnet that pulls every dropped XP gem & credit coin.',
      statsLabel: 'FULL-FLOOR VACUUM',
      enabled: true,
    },
    {
      id: 'item_cons_frenzy',
      name: 'Fever Core',
      type: 'consumable',
      rarity: 'rare',
      w: 1,
      h: 1,
      stackable: true,
      maxStack: 5,
      quantity: 2,
      valueStamps: 11,
      dropWeight: 15,
      spriteUrl: HUD_ICONS.combo,
      description: 'Ignites Hyper Markdown Fever (+40% Crit, +20% Speed) during combat runs.',
      statsLabel: 'FEVER OVERDRIVE',
      enabled: true,
    },
    {
      id: 'item_cons_battery',
      name: 'Turbo Cell',
      type: 'consumable',
      rarity: 'common',
      w: 1,
      h: 1,
      stackable: true,
      maxStack: 8,
      quantity: 4,
      valueStamps: 7,
      dropWeight: 28,
      spriteUrl: HUD_ICONS.credits,
      description: 'Instant Flash Dash capacitor recharge + Suki Register coin stipend.',
      statsLabel: 'INSTANT FLASH CHARGE',
      enabled: true,
    },
  ];

  // Ensure FLOOR_POWERUPS referenced cleanly in catalog
  void FLOOR_POWERUPS;

  // 5. RE4 10x6 Attache Case Grid Placements (strictly non-overlapping inside 10 cols x 6 rows!)
  const inventoryGrid = {
    cols: 10,
    rows: 6,
    equippedWeaponId: 'cart',
    placements: [
      { id: 'pl_cart', itemId: 'item_cart', col: 0, row: 0, w: 3, h: 2, rotated: false, quantity: 1 },
      { id: 'pl_gun', itemId: 'item_pricing_gun', col: 3, row: 0, w: 2, h: 2, rotated: false, quantity: 1 },
      { id: 'pl_mop', itemId: 'item_mop_spinner', col: 5, row: 0, w: 4, h: 1, rotated: false, quantity: 1 },
      { id: 'pl_coffee', itemId: 'item_cons_coffee', col: 9, row: 0, w: 1, h: 1, rotated: false, quantity: 5 },
      { id: 'pl_laser', itemId: 'item_barcode_laser', col: 5, row: 1, w: 2, h: 1, rotated: false, quantity: 1 },
      { id: 'pl_apron', itemId: 'item_mod_apron', col: 7, row: 1, w: 2, h: 1, rotated: false, quantity: 2 },
      { id: 'pl_battery', itemId: 'item_cons_battery', col: 9, row: 1, w: 1, h: 1, rotated: false, quantity: 4 },
      { id: 'pl_cannon', itemId: 'item_can_launcher', col: 0, row: 2, w: 3, h: 1, rotated: false, quantity: 1 },
      { id: 'pl_relic', itemId: 'item_relic_juggernaut', col: 3, row: 2, w: 2, h: 2, rotated: false, quantity: 1 },
      { id: 'pl_overclock', itemId: 'item_mod_overclock', col: 5, row: 2, w: 1, h: 2, rotated: false, quantity: 2 },
      { id: 'pl_espresso', itemId: 'item_mod_espresso', col: 6, row: 2, w: 1, h: 2, rotated: false, quantity: 3 },
      { id: 'pl_shock', itemId: 'item_mod_shockwave', col: 7, row: 2, w: 1, h: 2, rotated: false, quantity: 1 },
      { id: 'pl_magnet', itemId: 'item_cons_magnet', col: 8, row: 2, w: 1, h: 1, rotated: false, quantity: 2 },
      { id: 'pl_frenzy', itemId: 'item_cons_frenzy', col: 9, row: 2, w: 1, h: 1, rotated: false, quantity: 2 },
    ],
  };

  // 6. Clerks / Players Roster (18 Clerks including 'clerk_local')
  const rosterSeeds = [
    { id: 'clerk_local', badge: 'PG-013', callsign: 'MARCO_13', name: 'Marco De Guzman', role: 'Senior Night Clerk', region: 'PH-CAR', status: 'ACTIVE', stamps: 148, bestSec: 342, kills: 2140, bossKills: 9, bestCombo: 64, runsCompleted: 14, totalTimeSec: 3120, starter: 'cart', bio: 'La Trinidad midnight veteran. Holds branch record for 3F Deli survival without Flashlight flicker failure.', basePct: 92, step: 11 },
    { id: 'clerk_02', badge: 'PG-001', callsign: 'ALYSSA_BLADE', name: 'Alyssa Pangilinan', role: 'Shift Supervisor', region: 'PH-NCR', status: 'VIP', stamps: 640, bestSec: 518, kills: 8940, bossKills: 42, bestCombo: 112, runsCompleted: 47, totalTimeSec: 12410, starter: 'barcode_laser', bio: 'Zero-miss Checkout Deathray specialist. Never clocks out before Loop #4.', basePct: 100, step: 5 },
    { id: 'clerk_03', badge: 'PG-007', callsign: 'KENJI_CART', name: 'Kenji Mercado', role: 'Bay Lead', region: 'PH-NCR', status: 'VIP', stamps: 492, bestSec: 466, kills: 7110, bossKills: 31, bestCombo: 98, runsCompleted: 36, totalTimeSec: 9840, starter: 'cart', bio: 'Forklift Juggernaut purist who clears Pallet Golem charges head-on.', basePct: 96, step: 6 },
    { id: 'clerk_04', badge: 'PG-019', callsign: 'TRIXIE_V8', name: 'Beatriz Villanueva', role: 'Pricing Auditor', region: 'PH-III', status: 'ACTIVE', stamps: 318, bestSec: 421, kills: 5830, bossKills: 26, bestCombo: 89, runsCompleted: 29, totalTimeSec: 7620, starter: 'pricing_gun', bio: 'Hyper-Markdown Gatling speedrunner averaging 12+ Roulette pulls per run.', basePct: 90, step: 7 },
    { id: 'clerk_05', badge: 'PG-024', callsign: 'CARLO_NUKE', name: 'Carlo Navarro', role: 'Bulk Stockman', region: 'PH-IV', status: 'ACTIVE', stamps: 274, bestSec: 394, kills: 5104, bossKills: 21, bestCombo: 76, runsCompleted: 24, totalTimeSec: 6450, starter: 'can_launcher', bio: 'Cleared B1 Cold Storage on Time Loop #3 with dual Clearance Capacitors.', basePct: 86, step: 9 },
    { id: 'clerk_06', badge: 'PG-031', callsign: 'RHEA_MOP', name: 'Rhea Bautista', role: 'Sanitation Ace', region: 'PH-CAR', status: 'ACTIVE', stamps: 210, bestSec: 376, kills: 4690, bossKills: 19, bestCombo: 71, runsCompleted: 22, totalTimeSec: 5910, starter: 'mop_spinner', bio: 'Weaponizes electrified soap puddles across 4F Wholesale Bay lanes.', basePct: 84, step: 9 },
    { id: 'clerk_07', badge: 'PG-044', callsign: 'MIGUEL_PRISM', name: 'Miguel Soriano', role: 'Night Auditor', region: 'PH-VII', status: 'ACTIVE', stamps: 195, bestSec: 358, kills: 4120, bossKills: 16, bestCombo: 68, runsCompleted: 19, totalTimeSec: 5180, starter: 'barcode_laser', bio: 'Laser prism tactician charting Backrooms hallway drift anomalies.', basePct: 80, step: 10 },
    { id: 'clerk_08', badge: 'PG-052', callsign: 'DANI_FLARE', name: 'Danica Tolentino', role: 'Security Liaison', region: 'PH-NCR', status: 'FLAGGED', stamps: 890, bestSec: 592, kills: 12400, bossKills: 58, bestCombo: 145, runsCompleted: 51, totalTimeSec: 14120, starter: 'pricing_gun', bio: 'Flagged by telemetry audit for abnormally low damage taken during Loop #5.', basePct: 98, step: 4 },
    { id: 'clerk_09', badge: 'PG-058', callsign: 'PAOLO_SUKI', name: 'Paolo Ramos', role: 'Wholesale Packer', region: 'PH-III', status: 'ACTIVE', stamps: 162, bestSec: 315, kills: 3320, bossKills: 12, bestCombo: 59, runsCompleted: 17, totalTimeSec: 4410, starter: 'can_launcher', bio: 'Suki coin farmer optimizing Employee Discount economy loops.', basePct: 76, step: 10 },
    { id: 'clerk_10', badge: 'PG-061', callsign: 'HANNAH_ICE', name: 'Hannah Castillo', role: 'Cold Chain Tech', region: 'PH-CAR', status: 'ACTIVE', stamps: 138, bestSec: 289, kills: 2980, bossKills: 11, bestCombo: 54, runsCompleted: 15, totalTimeSec: 3890, starter: 'mop_spinner', bio: 'Walk-in Freezer specialist tracking Sub-Zero Crawler packs.', basePct: 72, step: 11 },
    { id: 'clerk_11', badge: 'PG-073', callsign: 'JOSH_ZERO', name: 'Joshua Pascual', role: 'Cashier Trainee', region: 'PH-IV', status: 'ACTIVE', stamps: 94, bestSec: 244, kills: 1840, bossKills: 7, bestCombo: 48, runsCompleted: 11, totalTimeSec: 2510, starter: 'cart', bio: 'Newly certified for Closing Crew rotations on 1F Main Market.', basePct: 64, step: 11 },
    { id: 'clerk_12', badge: 'PG-088', callsign: 'NICO_GLITCH', name: 'Nico Mendoza', role: 'POS Repair', region: 'PH-NCR', status: 'SUSPENDED', stamps: 42, bestSec: 410, kills: 6190, bossKills: 24, bestCombo: 101, runsCompleted: 18, totalTimeSec: 4920, starter: 'barcode_laser', bio: 'Suspended pending POS Checkout Roulette seed inspection.', basePct: 78, step: 10 },
    { id: 'clerk_13', badge: 'PG-092', callsign: 'CHI_BAKERY', name: 'Chiarra Aquino', role: 'Deli Closer', region: 'PH-VII', status: 'ACTIVE', stamps: 126, bestSec: 262, kills: 2450, bossKills: 9, bestCombo: 51, runsCompleted: 13, totalTimeSec: 3180, starter: 'pricing_gun', bio: 'Master of kite-dodging Deli Fryer Imp death blasts.', basePct: 68, step: 11 },
    { id: 'clerk_14', badge: 'PG-104', callsign: 'DEVON_SHIFT', name: 'Devon Garcia', role: 'Stock Runner', region: 'PH-CAR', status: 'ACTIVE', stamps: 76, bestSec: 198, kills: 1490, bossKills: 5, bestCombo: 41, runsCompleted: 9, totalTimeSec: 1960, starter: 'cart', bio: 'Focused on unlocking Tier 3 evolutions for all five starting kits.', basePct: 58, step: 10 },
    { id: 'clerk_15', badge: 'PG-117', callsign: 'VERA_NIGHT', name: 'Vera Sarmiento', role: 'Inventory Clerk', region: 'PH-NCR', status: 'ACTIVE', stamps: 112, bestSec: 274, kills: 2680, bossKills: 10, bestCombo: 56, runsCompleted: 14, totalTimeSec: 3420, starter: 'can_launcher', bio: 'Cataloged every Supply Chest spawn alcove on 2F Mezzanine.', basePct: 70, step: 10 },
  ];

  const players = rosterSeeds.map((seed) => ({
    id: seed.id,
    badge: seed.badge,
    callsign: seed.callsign,
    name: seed.name,
    role: seed.role,
    region: seed.region,
    status: seed.status,
    branch: 'Puregold Branch #13',
    stamps: seed.stamps,
    creditsLifetime: seed.kills * 4,
    bestTimeSec: seed.bestSec,
    totalKills: seed.kills,
    bossKills: seed.bossKills,
    bestCombo: seed.bestCombo,
    runsCompleted: seed.runsCompleted,
    totalTimeSec: seed.totalTimeSec,
    preferredWeaponId: seed.starter,
    bio: seed.bio,
    avatarUrl:
      seed.starter === 'pricing_gun'
        ? '/assets/sprites/clerk_gun.png'
        : seed.starter === 'barcode_laser'
          ? '/assets/sprites/clerk_rapid.png'
          : '/assets/sprites/clerk_cart.png',
    pinnedAchievements: ['ach_survivor_180', 'ach_relic_juggernaut', 'ach_fever_king'],
    floorMastery: createMasteryMap(seed),
    joinedAt: '2026-10-14T16:00:00.000Z',
    lastActiveAt: isoHoursAgo(seed.id === 'clerk_local' ? 0.2 : (rosterSeeds.indexOf(seed) + 1) * 1.4),
  }));

  // 7. 32 Relational Run History Records across players, floors & weapons
  const runs = [];
  const sampleDeaths = ['boss_freezer_king', 'weeping_mannequin', 'boss_soda_baron', 'grease_fiend', 'spoiled_soda', 'pallet_hauler', 'receipt_wraith', 'boss_pallet_golem'];

  // First 12 detailed runs for clerk_local so Analytics, Run History, Run Summary & Transactions feel deeply alive!
  const localRunTemplates = [
    { hoursAgo: 0.4, sec: 342, loop: 3, kills: 318, bosses: 3, combo: 64, lvl: 13, cr: 512, weapon: 'cart', floor: 'checkout_concourse', floors: ['main_market', 'stockroom', 'checkout_concourse'], relic: true, death: 'boss_freezer_king' },
    { hoursAgo: 2.1, sec: 286, loop: 2, kills: 264, bosses: 2, combo: 52, lvl: 11, cr: 418, weapon: 'pricing_gun', floor: 'deli_bakery', floors: ['main_market', 'deli_bakery'], relic: true, death: 'grease_fiend' },
    { hoursAgo: 5.5, sec: 248, loop: 2, kills: 221, bosses: 2, combo: 44, lvl: 10, cr: 344, weapon: 'barcode_laser', floor: 'cold_storage', floors: ['main_market', 'cold_storage'], relic: false, death: 'boss_soda_baron' },
    { hoursAgo: 9.0, sec: 196, loop: 1, kills: 179, bosses: 1, combo: 39, lvl: 9, cr: 270, weapon: 'can_launcher', floor: 'stockroom', floors: ['main_market', 'stockroom'], relic: false, death: 'pallet_hauler' },
    { hoursAgo: 15.2, sec: 312, loop: 2, kills: 292, bosses: 3, combo: 58, lvl: 12, cr: 465, weapon: 'cart', floor: 'wet_produce', floors: ['main_market', 'wet_produce'], relic: true, death: 'weeping_mannequin' },
    { hoursAgo: 22.0, sec: 145, loop: 1, kills: 132, bosses: 1, combo: 31, lvl: 7, cr: 196, weapon: 'mop_spinner', floor: 'main_market', floors: ['main_market'], relic: false, death: 'spoiled_soda' },
    { hoursAgo: 31.4, sec: 228, loop: 2, kills: 206, bosses: 2, combo: 42, lvl: 10, cr: 328, weapon: 'pricing_gun', floor: 'checkout_concourse', floors: ['main_market', 'checkout_concourse'], relic: false, death: 'receipt_wraith' },
    { hoursAgo: 44.0, sec: 174, loop: 1, kills: 158, bosses: 1, combo: 36, lvl: 8, cr: 240, weapon: 'barcode_laser', floor: 'main_market', floors: ['main_market'], relic: false, death: 'boss_pallet_golem' },
    { hoursAgo: 56.5, sec: 118, loop: 1, kills: 104, bosses: 0, combo: 24, lvl: 6, cr: 152, weapon: 'can_launcher', floor: 'deli_bakery', floors: ['main_market', 'deli_bakery'], relic: false, death: 'grease_fiend' },
    { hoursAgo: 68.0, sec: 265, loop: 2, kills: 244, bosses: 2, combo: 49, lvl: 11, cr: 382, weapon: 'cart', floor: 'cold_storage', floors: ['main_market', 'cold_storage'], relic: true, death: 'boss_freezer_king' },
    { hoursAgo: 84.0, sec: 92, loop: 0, kills: 78, bosses: 0, combo: 19, lvl: 5, cr: 118, weapon: 'mop_spinner', floor: 'main_market', floors: ['main_market'], relic: false, death: 'weeping_mannequin' },
    { hoursAgo: 102.0, sec: 156, loop: 1, kills: 141, bosses: 1, combo: 29, lvl: 7, cr: 214, weapon: 'pricing_gun', floor: 'stockroom', floors: ['main_market', 'stockroom'], relic: false, death: 'spoiled_soda' },
  ];

  localRunTemplates.forEach((tpl, i) => {
    const runNum = 14 - i;
    const secondary = WEAPON_IDS[(WEAPON_IDS.indexOf(tpl.weapon) + 1) % WEAPON_IDS.length];
    const third = WEAPON_IDS[(WEAPON_IDS.indexOf(tpl.weapon) + 2) % WEAPON_IDS.length];
    const stampsEarned = Math.floor(tpl.sec / 5) + Math.floor(tpl.kills / 8) + tpl.bosses * 8 + (tpl.floors.length - 1) * 4 + 2;
    const totalDmg = tpl.kills * 72 + tpl.bosses * 780;
    runs.push({
      id: `RUN-13${String(40 - i).padStart(2, '0')}`,
      runNumber: runNum,
      playerId: 'clerk_local',
      playerCallsign: 'MARCO_13',
      playerName: 'Marco De Guzman',
      starterWeaponId: tpl.weapon,
      finalFloorId: tpl.floor,
      floorsVisited: tpl.floors,
      survivalSec: tpl.sec,
      timeLoopCount: tpl.loop,
      kills: tpl.kills,
      bossKills: tpl.bosses,
      bestCombo: tpl.combo,
      levelReached: tpl.lvl,
      creditsEarned: tpl.cr,
      stampsEarned,
      grade: computeGrade(tpl.sec, tpl.kills, tpl.loop),
      totalDamage: totalDmg,
      peakDps: Math.round(totalDmg / Math.max(30, tpl.sec) * 1.9),
      causeOfDeathEnemyId: tpl.death,
      weapons: [
        { id: tpl.weapon, tier: tpl.relic ? 3 : 2, rarity: 'rare', damageSharePct: 54, totalDamage: Math.round(totalDmg * 0.54) },
        { id: secondary, tier: 2, rarity: 'common', damageSharePct: 29, totalDamage: Math.round(totalDmg * 0.29) },
        { id: third, tier: 1, rarity: 'common', damageSharePct: 17, totalDamage: Math.round(totalDmg * 0.17) },
      ],
      skills: {
        heavy_bumper: tpl.weapon === 'cart' ? 2 : 1,
        overtime_espresso: 2,
        barcode_overclock: 1,
        express_lane: 2,
        thick_apron: 1,
      },
      milestones: [
        { timeSec: 0, event: 'Clocked in at Puregold Branch #13 Main Market' },
        { timeSec: 35, event: 'Cleared Milestone Warden Pallet Golem' },
        ...(tpl.floors.length > 1 ? [{ timeSec: 72, event: `Entered ${STORE_FLOORS[tpl.floors[1]]?.name || tpl.floors[1]}` }] : []),
        ...(tpl.relic ? [{ timeSec: 128, event: `Awakened Tier 3 Relic (${WEAPONS[tpl.weapon].tiers[3].name})` }] : []),
        { timeSec: tpl.sec, event: 'Shift Terminated — Thermal Receipt Printed' },
      ],
      createdAt: isoHoursAgo(tpl.hoursAgo),
    });
  });

  // Top community/leaderboard runs across the remaining 14 clerks (20 additional runs)
  players.slice(1).forEach((p, idx) => {
    const floorList = [STORE_FLOOR_ORDER[idx % STORE_FLOOR_ORDER.length]];
    if (p.bestTimeSec > 250) {
      floorList.push(STORE_FLOOR_ORDER[(idx + 2) % STORE_FLOOR_ORDER.length]);
    }
    const sec = p.bestTimeSec;
    const loop = Math.floor(sec / 108);
    const kills = Math.round(sec * 0.94 + idx * 11);
    const bosses = Math.max(1, Math.floor(sec / 88));
    const combo = p.bestCombo;
    const wId = p.preferredWeaponId;
    const totalDmg = kills * 74 + bosses * 800;
    const stampsEarned = Math.floor(sec / 5) + Math.floor(kills / 8) + bosses * 8 + (floorList.length - 1) * 4 + 2;

    runs.push({
      id: `RUN-LB${String(idx + 1).padStart(2, '0')}`,
      runNumber: p.runsCompleted,
      playerId: p.id,
      playerCallsign: p.callsign,
      playerName: p.name,
      starterWeaponId: wId,
      finalFloorId: floorList[floorList.length - 1],
      floorsVisited: floorList,
      survivalSec: sec,
      timeLoopCount: loop,
      kills,
      bossKills: bosses,
      bestCombo: combo,
      levelReached: Math.max(6, Math.round(sec / 26)),
      creditsEarned: Math.round(sec * 1.65),
      stampsEarned,
      grade: computeGrade(sec, kills, loop),
      totalDamage: totalDmg,
      peakDps: Math.round(totalDmg / Math.max(30, sec) * 1.95),
      causeOfDeathEnemyId: sampleDeaths[idx % sampleDeaths.length],
      weapons: [
        { id: wId, tier: 3, rarity: 'rare', damageSharePct: 58, totalDamage: Math.round(totalDmg * 0.58) },
        { id: WEAPON_IDS[(WEAPON_IDS.indexOf(wId) + 2) % WEAPON_IDS.length], tier: 2, rarity: 'rare', damageSharePct: 42, totalDamage: Math.round(totalDmg * 0.42) },
      ],
      skills: {
        barcode_overclock: 3,
        overtime_espresso: 2,
        heavy_bumper: 1,
        clearance_shockwave: 1,
      },
      milestones: [
        { timeSec: 0, event: `Clocked in with ${WEAPONS[wId].tiers[1].name}` },
        { timeSec: 42, event: 'Escalator Anomaly Traversed' },
        { timeSec: sec, event: `Reached Loop #${loop + 1}` },
      ],
      createdAt: isoHoursAgo((idx + 1) * 3.1),
    });
  });

  // Sort runs newest first by default
  runs.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  // 8. Achievements (16 across 5 categories, mix of claimed, claimable, in-progress & secret)
  const achievements = [
    { id: 'ach_first_shift', title: 'Graveyard Induction', category: 'survival', desc: 'Complete your first Puregold midnight shift lasting 60+ seconds.', progress: 342, target: 60, rewardStamps: 10, unlocked: true, claimed: true, secret: false, badgeCode: 'SURV-01' },
    { id: 'ach_survivor_180', title: 'Past 06:00 AM', category: 'survival', desc: 'Trigger the 06:00 AM Temporal Rewind and enter Time Loop #2.', progress: 3, target: 2, rewardStamps: 25, unlocked: true, claimed: true, secret: false, badgeCode: 'LOOP-02' },
    { id: 'ach_survivor_300', title: 'Overtime Prisoner', category: 'survival', desc: 'Survive at least 05:00 minutes inside a single continuous shift.', progress: 342, target: 300, rewardStamps: 35, unlocked: true, claimed: false, secret: false, badgeCode: 'SURV-05' },
    { id: 'ach_loop_4', title: 'Eerie Convergence', category: 'survival', desc: 'Reach Time Loop #4 before collapsing from horde exhaustion.', progress: 3, target: 4, rewardStamps: 50, unlocked: false, claimed: false, secret: false, badgeCode: 'LOOP-04' },
    { id: 'ach_kills_1000', title: 'Expired Clearance', category: 'combat', desc: 'Dispose of 1,000 hostile inventory units across all shifts.', progress: 2140, target: 1000, rewardStamps: 20, unlocked: true, claimed: true, secret: false, badgeCode: 'COMB-1K' },
    { id: 'ach_kills_3000', title: 'Aisle Sweeper', category: 'combat', desc: 'Reach 3,000 lifetime hostile stock eliminations.', progress: 2140, target: 3000, rewardStamps: 40, unlocked: false, claimed: false, secret: false, badgeCode: 'COMB-3K' },
    { id: 'ach_fever_king', title: 'Hyper Markdown', category: 'combat', desc: 'Ignite a ×50 or higher Kill Streak Combo inside a single shift.', progress: 64, target: 50, rewardStamps: 30, unlocked: true, claimed: false, secret: false, badgeCode: 'FEV-50' },
    { id: 'ach_boss_5', title: 'Warden Demotion', category: 'combat', desc: 'Defeat 5 Milestone Bosses (Pallet Golem, Soda Baron, or Freezer King).', progress: 9, target: 5, rewardStamps: 25, unlocked: true, claimed: true, secret: false, badgeCode: 'BOSS-05' },
    { id: 'ach_relic_juggernaut', title: 'Forklift Certified', category: 'relics', desc: 'Awaken Tier 3 Relic: Forklift Juggernaut via Checkout Roulette.', progress: 1, target: 1, rewardStamps: 25, unlocked: true, claimed: true, secret: false, badgeCode: 'REL-01' },
    { id: 'ach_relic_gatling', title: 'Flash Sale Spray', category: 'relics', desc: 'Awaken Tier 3 Relic: Hyper-Markdown Gatling.', progress: 1, target: 1, rewardStamps: 25, unlocked: true, claimed: false, secret: false, badgeCode: 'REL-02' },
    { id: 'ach_relic_all5', title: 'Master Armorer', category: 'relics', desc: 'Awaken all 5 Tier-3 Weapon Relics in shift history.', progress: 3, target: 5, rewardStamps: 65, unlocked: false, claimed: false, secret: false, badgeCode: 'REL-ALL' },
    { id: 'ach_all_floors', title: 'Store Blueprint', category: 'exploration', desc: 'Descend or ascend portals through all 6 Puregold store wings.', progress: 5, target: 6, rewardStamps: 45, unlocked: false, claimed: false, secret: false, badgeCode: 'EXP-06' },
    { id: 'ach_wholesale_clear', title: 'Suki Concourse', category: 'exploration', desc: 'Reach 4F Suki Wholesale Bay via store escalators.', progress: 1, target: 1, rewardStamps: 20, unlocked: true, claimed: true, secret: false, badgeCode: 'EXP-4F' },
    { id: 'ach_mannequin_stare', title: 'Don’t Blink', category: 'secret', desc: 'Strobe-petrify 25 Weeping Mannequins using Flash Dash flares.', progress: 19, target: 25, rewardStamps: 40, unlocked: false, claimed: false, secret: true, badgeCode: 'SEC-EYE' },
    { id: 'ach_jackpot_hoarder', title: 'Jackpot Register', category: 'secret', desc: 'Open 3 Golden Jackpot Chests in midnight blackouts.', progress: 3, target: 3, rewardStamps: 30, unlocked: true, claimed: false, secret: true, badgeCode: 'SEC-CHK' },
    { id: 'ach_barebones', title: 'Single Cart Protocol', category: 'secret', desc: 'Survive 3 minutes without equipping a 2nd weapon slot.', progress: 0, target: 1, rewardStamps: 55, unlocked: false, claimed: false, secret: true, badgeCode: 'SEC-SOLO' },
  ];

  // 9. Daily Challenges (Hades Mirror-of-Night Notice Board)
  const dailyChallenges = {
    resetAtIso: new Date(BASE_TIME_MS + (8 * 3600 + 14 * 60) * 1000).toISOString(),
    streakDays: 4,
    streakTargets: [
      { day: 1, rewardStamps: 10, claimed: true },
      { day: 2, rewardStamps: 15, claimed: true },
      { day: 3, rewardStamps: 20, claimed: true },
      { day: 4, rewardStamps: 25, claimed: false },
      { day: 5, rewardStamps: 30, claimed: false },
      { day: 6, rewardStamps: 40, claimed: false },
      { day: 7, rewardStamps: 75, claimed: false },
    ],
    directives: [
      { id: 'dc_01', title: 'Checkout Sweep Protocol', tier: 'STANDARD', desc: 'Eliminate 150 Expired Cans or Spoiled Sodas in any store wing.', progress: 150, target: 150, rewardStamps: 18, claimed: false, rerollCount: 0, metricKey: 'kills' },
      { id: 'dc_02', title: 'Optical Containment Drill', tier: 'HAZARD', desc: 'Blind or petrify hostiles using Emergency Flash Dash [SPACE].', progress: 9, target: 12, rewardStamps: 24, claimed: false, rerollCount: 0, metricKey: 'flash' },
      { id: 'dc_03', title: 'Escalator Reconnaissance', tier: 'STANDARD', desc: 'Traverse at least 2 Store Floor Portals during a single shift.', progress: 2, target: 2, rewardStamps: 20, claimed: true, rerollCount: 0, metricKey: 'portals' },
      { id: 'dc_04', title: 'Midnight Fever Quota', tier: 'HAZARD', desc: 'Achieve a Kill Streak of ×40 or higher under blackout conditions.', progress: 34, target: 40, rewardStamps: 28, claimed: false, rerollCount: 0, metricKey: 'combo' },
      { id: 'dc_05', title: 'Apex Stock Liquidation', tier: 'NIGHTMARE', desc: 'Defeat 2 Milestone Mini-Bosses on Time Loop #2 or higher.', progress: 1, target: 2, rewardStamps: 45, claimed: false, rerollCount: 0, metricKey: 'boss' },
    ],
  };

  // 10. POS Transactions History (relational links to playerId & refRunId)
  const transactions = [
    { id: 'PG13-9084', playerId: 'clerk_local', type: 'RUN_PAYOUT', currency: 'STAMPS', amount: 112, balanceAfter: 148, label: 'Shift Payout #14 — Checkout Concourse (S-Rank)', refRunId: runs[0].id, createdAt: runs[0].createdAt },
    { id: 'PG13-9079', playerId: 'clerk_local', type: 'META_UPGRADE', currency: 'STAMPS', amount: -36, balanceAfter: 36, label: 'Kevlar Work Apron Lv.4 Unlocked', refRunId: null, createdAt: isoHoursAgo(1.2) },
    { id: 'PG13-9072', playerId: 'clerk_local', type: 'CHALLENGE_CLAIM', currency: 'STAMPS', amount: 20, balanceAfter: 72, label: 'Daily Directive Claimed: Escalator Reconnaissance', refRunId: null, createdAt: isoHoursAgo(1.8) },
    { id: 'PG13-9065', playerId: 'clerk_local', type: 'RUN_PAYOUT', currency: 'STAMPS', amount: 91, balanceAfter: 52, label: 'Shift Payout #13 — Deli & Bakery (A-Rank)', refRunId: runs[1].id, createdAt: runs[1].createdAt },
    { id: 'PG13-9058', playerId: 'clerk_local', type: 'ROULETTE_SPIN', currency: 'CREDITS', amount: -40, balanceAfter: 378, label: 'Manual Checkout Roulette Pull (T3 Forklift Core)', refRunId: runs[1].id, createdAt: isoHoursAgo(2.2) },
    { id: 'PG13-9044', playerId: 'clerk_local', type: 'ACHIEVEMENT_CLAIM', currency: 'STAMPS', amount: 25, balanceAfter: 66, label: 'Achievement Claimed: Past 06:00 AM', refRunId: null, createdAt: isoHoursAgo(4.9) },
    { id: 'PG13-9039', playerId: 'clerk_local', type: 'SALVAGE', currency: 'STAMPS', amount: 14, balanceAfter: 41, label: 'Salvaged Spare Thermal Tape Coil from Locker', refRunId: null, createdAt: isoHoursAgo(5.2) },
    { id: 'PG13-9028', playerId: 'clerk_local', type: 'RUN_PAYOUT', currency: 'STAMPS', amount: 81, balanceAfter: 27, label: 'Shift Payout #12 — Cold Storage B1 (A-Rank)', refRunId: runs[2].id, createdAt: runs[2].createdAt },
    { id: 'PG13-9019', playerId: 'clerk_local', type: 'META_UPGRADE', currency: 'STAMPS', amount: -50, balanceAfter: 18, label: 'Scanner Overclock Lv.4 Unlocked', refRunId: null, createdAt: isoHoursAgo(8.4) },
    { id: 'PG13-9004', playerId: 'clerk_local', type: 'RUN_PAYOUT', currency: 'STAMPS', amount: 68, balanceAfter: 68, label: 'Shift Payout #11 — Bulk Stockroom (B-Rank)', refRunId: runs[3].id, createdAt: runs[3].createdAt },
    { id: 'PG13-8991', playerId: 'clerk_local', type: 'ROULETTE_REROLL', currency: 'CREDITS', amount: -15, balanceAfter: 255, label: 'Checkout Roulette Reel Reroll', refRunId: runs[3].id, createdAt: isoHoursAgo(9.1) },
    { id: 'PG13-8977', playerId: 'clerk_local', type: 'RUN_PAYOUT', currency: 'STAMPS', amount: 109, balanceAfter: 109, label: 'Shift Payout #10 — Fresh Wet Market (S-Rank)', refRunId: runs[4].id, createdAt: runs[4].createdAt },
    { id: 'PG13-8960', playerId: 'clerk_02', type: 'RUN_PAYOUT', currency: 'STAMPS', amount: 174, balanceAfter: 640, label: 'Shift Payout — Alyssa_Blade Loop #5 Record', refRunId: runs[12].id, createdAt: runs[12].createdAt },
    { id: 'PG13-8955', playerId: 'clerk_08', type: 'ADMIN_GRANT', currency: 'STAMPS', amount: -100, balanceAfter: 890, label: 'Admin Audit Clawback — Loop #5 Anomaly Check', refRunId: null, createdAt: isoHoursAgo(11.5) },
    { id: 'PG13-8942', playerId: 'clerk_03', type: 'META_UPGRADE', currency: 'STAMPS', amount: -44, balanceAfter: 492, label: 'Kevlar Work Apron Lv.5 Maxed', refRunId: null, createdAt: isoHoursAgo(14.0) },
    { id: 'PG13-8930', playerId: 'clerk_04', type: 'RUN_PAYOUT', currency: 'STAMPS', amount: 132, balanceAfter: 318, label: 'Shift Payout — Trixie_V8 Speedshift', refRunId: runs[14].id, createdAt: isoHoursAgo(16.4) },
  ];

  // 11. Economy Configuration & 14-day Daily Telemetry Series
  const economyConfig = {
    manualSpinCost: DRAFT_CONFIG.manualSpinCost,
    rerollCost: DRAFT_CONFIG.rerollCost,
    stampMultiplier: 1.0,
    dailyBonusMultiplier: 1.0,
    chestDropMultiplier: 1.0,
    doubleStampsEvent: false,
    autoApproveFlags: false,
    maintenanceBanner: '',
  };

  const economyDailySeries = [
    { day: dayLabel(13), minted: 1840, burned: 1210, shifts: 162, deaths: 139, avgSurvivalSec: 178 },
    { day: dayLabel(12), minted: 2050, burned: 1480, shifts: 184, deaths: 152, avgSurvivalSec: 186 },
    { day: dayLabel(11), minted: 2290, burned: 1690, shifts: 201, deaths: 166, avgSurvivalSec: 191 },
    { day: dayLabel(10), minted: 2140, burned: 1540, shifts: 193, deaths: 158, avgSurvivalSec: 189 },
    { day: dayLabel(9), minted: 2480, burned: 1890, shifts: 218, deaths: 174, avgSurvivalSec: 203 },
    { day: dayLabel(8), minted: 2790, burned: 2120, shifts: 244, deaths: 191, avgSurvivalSec: 212 },
    { day: dayLabel(7), minted: 3120, burned: 2340, shifts: 271, deaths: 210, avgSurvivalSec: 218 },
    { day: dayLabel(6), minted: 2680, burned: 1980, shifts: 232, deaths: 184, avgSurvivalSec: 207 },
    { day: dayLabel(5), minted: 2940, burned: 2210, shifts: 258, deaths: 199, avgSurvivalSec: 215 },
    { day: dayLabel(4), minted: 3250, burned: 2490, shifts: 289, deaths: 221, avgSurvivalSec: 224 },
    { day: dayLabel(3), minted: 3480, burned: 2710, shifts: 312, deaths: 235, avgSurvivalSec: 231 },
    { day: dayLabel(2), minted: 3710, burned: 2880, shifts: 334, deaths: 249, avgSurvivalSec: 238 },
    { day: dayLabel(1), minted: 3920, burned: 3040, shifts: 348, deaths: 254, avgSurvivalSec: 244 },
    { day: dayLabel(0), minted: 4180, burned: 3190, shifts: 374, deaths: 268, avgSurvivalSec: 251 },
  ];

  // 12. Security & Balance Audit Logs
  const auditLogs = [
    {
      id: 'AUD-4108',
      timestamp: isoHoursAgo(0.8),
      actor: 'SUPV_ALVAREZ',
      action: 'FLAG_REVIEW',
      entityType: 'PLAYER',
      entityId: 'clerk_08',
      severity: 'WARN',
      summary: 'Flagged clerk Dani_Flare for Loop #5 low-damage anomaly; deducted 100 Stamps pending verification.',
      before: { status: 'ACTIVE', stamps: 990 },
      after: { status: 'FLAGGED', stamps: 890 },
    },
    {
      id: 'AUD-4107',
      timestamp: isoHoursAgo(2.6),
      actor: 'OPS_REYES',
      action: 'BALANCE_TUNE',
      entityType: 'WEAPON',
      entityId: 'barcode_laser',
      severity: 'INFO',
      summary: 'Adjusted Barcode Scanner base damage from 15 to 16 to align mid-game clear speed.',
      before: { baseDamage: 15, cooldownMs: 1050 },
      after: { baseDamage: 16, cooldownMs: 1050 },
    },
    {
      id: 'AUD-4106',
      timestamp: isoHoursAgo(4.1),
      actor: 'SYS_DAEMON',
      action: 'ACCOUNT_SUSPEND',
      entityType: 'PLAYER',
      entityId: 'clerk_12',
      severity: 'CRITICAL',
      summary: 'Suspended clerk Nico_Glitch following deterministic RNG check mismatch on Roulette reel #3.',
      before: { status: 'FLAGGED', role: 'POS Repair' },
      after: { status: 'SUSPENDED', role: 'POS Repair' },
    },
    {
      id: 'AUD-4105',
      timestamp: isoHoursAgo(7.5),
      actor: 'OPS_REYES',
      action: 'ENEMY_TUNE',
      entityType: 'ENEMY',
      entityId: 'weeping_mannequin',
      severity: 'INFO',
      summary: 'Reduced Weeping Mannequin speed slightly from 235 to 225 and increased petrify duration.',
      before: { speed: 235, spawnWeight: 16 },
      after: { speed: 225, spawnWeight: 14 },
    },
    {
      id: 'AUD-4104',
      timestamp: isoHoursAgo(12.2),
      actor: 'FINANCE_LIM',
      action: 'ECONOMY_UPDATE',
      entityType: 'ECONOMY',
      entityId: 'economyConfig',
      severity: 'INFO',
      summary: 'Verified manual spin pricing at 40 cr and reroll cost at 15 cr for Weekend Night Shift.',
      before: { manualSpinCost: 45, rerollCost: 15 },
      after: { manualSpinCost: 40, rerollCost: 15 },
    },
    {
      id: 'AUD-4103',
      timestamp: isoHoursAgo(18.0),
      actor: 'SUPV_ALVAREZ',
      action: 'ITEM_CREATE',
      entityType: 'ITEM',
      entityId: 'item_relic_juggernaut',
      severity: 'INFO',
      summary: 'Registered Forklift Core 2x2 relic blueprint in Branch #13 Attache Locker pool.',
      before: null,
      after: { id: 'item_relic_juggernaut', w: 2, h: 2, rarity: 'relic' },
    },
  ];

  return {
    currentPlayerId: 'clerk_local',
    players,
    weapons,
    enemies,
    incidentReports,
    items,
    inventoryGrid,
    runs,
    achievements,
    dailyChallenges,
    transactions,
    economyConfig,
    economyDailySeries,
    auditLogs,
    liveOps: {
      doubleStampsActive: false,
      blackoutSurgeActive: true,
      telemetryStreamActive: true,
    },
  };
}
