export const VIEWPORT_CONFIG = {
  width: 1120,
  height: 720,
};

export const ARENA_CONFIG = {
  width: 1920,
  height: 1280,
  tileSize: 40,
  cols: 48,
  rows: 32,
};

export const CHUNK_CONFIG = {
  tileSize: 40,
  tilesPerChunk: 16,
  chunkPx: 640,
  activeRadius: 1,
};

export const CAMERA_CONFIG = {
  combatZoom: 1.38,
  previewZoom: 0.92,
  followLerp: 0.14,
};

export const STORE_FLOORS = {
  main_market: {
    id: 'main_market',
    code: '1F',
    name: 'Main Supermarket',
    badgeLabel: '1F • MAIN MARKET',
    floorBase: '#f1ead8',
    floorAlt: '#e7dec7',
    grout: '#d2c6ab',
    aisleStripe: '#dc2626',
    accent: '#dc2626',
    hazard: '#facc15',
    creditMult: 1.0,
    xpMult: 1.0,
    speedMult: 1.0,
  },
  cold_storage: {
    id: 'cold_storage',
    code: 'B1',
    name: 'Cold Storage Basement',
    badgeLabel: 'B1 • COLD STORAGE',
    floorBase: '#e1f2f8',
    floorAlt: '#d3ebf4',
    grout: '#b4d6e4',
    aisleStripe: '#0284c7',
    accent: '#0284c7',
    hazard: '#38bdf8',
    creditMult: 1.05,
    xpMult: 1.05,
    speedMult: 1.08,
  },
  stockroom: {
    id: 'stockroom',
    code: '2F',
    name: 'Bulk Stockroom Mezzanine',
    badgeLabel: '2F • BULK STOCKROOM',
    floorBase: '#eae2d3',
    floorAlt: '#dfd4c1',
    grout: '#c2b49d',
    aisleStripe: '#d97706',
    accent: '#d97706',
    hazard: '#f59e0b',
    creditMult: 1.2,
    xpMult: 1.0,
    speedMult: 1.0,
  },
  deli_bakery: {
    id: 'deli_bakery',
    code: '3F',
    name: '24H Deli & Bakery Wing',
    badgeLabel: '3F • DELI & BAKERY',
    floorBase: '#f6ebd7',
    floorAlt: '#eddcbf',
    grout: '#d7be99',
    aisleStripe: '#15803d',
    accent: '#15803d',
    hazard: '#eab308',
    creditMult: 1.05,
    xpMult: 1.2,
    speedMult: 1.0,
  },
  wet_produce: {
    id: 'wet_produce',
    code: 'GF',
    name: 'Fresh Market & Wet Produce',
    badgeLabel: 'GF • FRESH & WET MARKET',
    floorBase: '#e4f0ea',
    floorAlt: '#d6e7de',
    grout: '#aecab9',
    aisleStripe: '#0d9488',
    accent: '#0d9488',
    hazard: '#facc15',
    creditMult: 1.1,
    xpMult: 1.15,
    speedMult: 1.04,
  },
  checkout_concourse: {
    id: 'checkout_concourse',
    code: '4F',
    name: 'Suki Wholesale & Checkout Concourse',
    badgeLabel: '4F • SUKI WHOLESALE BAY',
    floorBase: '#f3f1e4',
    floorAlt: '#e8e5d0',
    grout: '#c8c3a3',
    aisleStripe: '#15803d',
    accent: '#eab308',
    hazard: '#16a34a',
    creditMult: 1.3,
    xpMult: 1.15,
    speedMult: 1.02,
  },
};

export const STORE_FLOOR_ORDER = [
  'main_market',
  'cold_storage',
  'stockroom',
  'deli_bakery',
  'wet_produce',
  'checkout_concourse',
];

export const WAVE_DURATIONS = [30, 45, 60];

export const MILESTONE_TIMES = [35, 80, 130];
export const MILESTONE_REPEAT_SEC = 55;

export const PORTAL_CONFIG = {
  firstSpawnSec: 42,
  repeatSpawnSec: 60,
  lifetimeSec: 40,
  interactRadius: 48,
  arrivalBonusCredits: 25,
  healAmount: 20,
};

export const DRAFT_CONFIG = {
  manualSpinCost: 40,
  rerollCost: 15,
  returnsCacheCost: 15,
  baseXpToLevel: 45,
  xpStepPerLevel: 26,
  choicesCount: 3,
};

export const STARTING_CREDITS = 30;

export const STARTER_SIDEGRADES = {
  reinforced_grip: {
    name: 'Reinforced Grip',
    description: '+20% knockback, −10% movement speed',
    knockbackMult: 1.2,
    moveSpeedMult: 0.9,
  },
  quick_scan: {
    name: 'Quick Scan',
    description: '12% shorter attack cooldown, −12% damage',
    cooldownMult: 0.88,
    damageMult: 0.88,
  },
};

export const SHIFT_MODIFIERS = {
  lean_shift: { name: 'Lean Shift', description: 'Start with 15 less maximum HP', maxHpPenalty: 15 },
  graveyard_shift: { name: 'Graveyard Shift', description: 'Stronger threats arrive earlier', threatLeadSec: 12 },
};

export const AUDIO_DEFAULTS = {
  bgmVolume: 0.72,
  sfxVolume: 0.85,
};

export const PLAYER_BASE_STATS = {
  maxHp: 80,
  moveSpeed: 192,
  radius: 12,
  invulnMs: 520,
};

export const DASH_FLARE_CONFIG = {
  cooldownMs: 4200,
  minCooldownMs: 1800,
  dashDurationMs: 180,
  dashSpeed: 580,
  invulnMs: 280,
  flareRadius: 230,
  flareBlindMs: 1800,
  mannequinFreezeMs: 2400,
  flareLightMs: 520,
};

export const RARITY_CONFIG = {
  common: {
    id: 'common',
    label: 'Common',
    multiplier: 1.0,
    badgeColor: '#94a3b8',
  },
  rare: {
    id: 'rare',
    label: 'Rare',
    multiplier: 1.5,
    badgeColor: '#38bdf8',
  },
};

export const SHOP_PRICES = {
  secondWeapon: 25,
  tierUpgrade: 45,
  rarityUpgrade: 35,
  heal: 15,
};

export const MAX_WEAPONS = 4;

export const COMBO_CONFIG = {
  decayMs: 4200,
  feverThreshold: 35,
  feverStep: 35,
  feverDurationMs: 8000,
  feverFireRateMult: 0.72,
  feverMoveSpeedMult: 1.2,
  feverCritBonus: 0.4,
  baseCritChance: 0.12,
  critMultiplier: 1.75,
  tiers: [
    { min: 35, label: 'HYPER FEVER!', color: '#facc15' },
    { min: 25, label: 'MARKDOWN MANIA', color: '#f87171' },
    { min: 15, label: 'SUPER SAVER', color: '#fb923c' },
    { min: 5, label: 'HOT STREAK', color: '#fde047' },
  ],
};

export const FLOOR_POWERUPS = {
  magnet: {
    id: 'magnet',
    label: 'SUKI MAGNET',
    color: '#38bdf8',
    hex: 0x38bdf8,
    textureKey: 'pickup_magnet',
  },
  frenzy: {
    id: 'frenzy',
    label: 'FEVER CORE',
    color: '#f97316',
    hex: 0xf97316,
    textureKey: 'pickup_frenzy',
  },
  medkit: {
    id: 'medkit',
    label: 'FIRST AID KIT',
    healAmount: 30,
    color: '#4ade80',
    hex: 0x4ade80,
    textureKey: 'pickup_medkit',
  },
  battery: {
    id: 'battery',
    label: 'TURBO CELL',
    color: '#facc15',
    hex: 0xfacc15,
    textureKey: 'pickup_battery',
  },
};

export const INTRO_CONFIG = {
  arrivalDurationMs: 4200,
  shoppingDurationMs: 2500,
  flickerDurationMs: 1600,
  darkPauseDurationMs: 1400,
  flashlightSweepMs: 1500,
  flashlightClickMs: 800,
  totalDurationMs: 12000,
  darknessCombatAlpha: 0.93,
};

export const SKILL_SPRITES = {
  express_lane: '/assets/sprites/skill_express_lane.png',
  thick_apron: '/assets/sprites/skill_thick_apron.png',
  overtime_espresso: '/assets/sprites/skill_overtime_espresso.png',
  barcode_overclock: '/assets/sprites/skill_barcode_overclock.png',
  clearance_shockwave: '/assets/sprites/skill_clearance_shockwave.png',
  heavy_bumper: '/assets/sprites/skill_heavy_bumper.png',
  heal: '/assets/sprites/skill_breakroom_coffee.png',
};

export const HUD_ICONS = {
  flashDash: '/assets/sprites/hud_flash_dash.png',
  stamps: '/assets/sprites/hud_stamps_suki.png',
  credits: '/assets/sprites/hud_credits_coin.png',
  combo: '/assets/sprites/hud_combo_flame.png',
  exteriorCutscene: '/assets/sprites/cutscene_puregold_exterior.png',
};

export const WEAPON_SPRITES = {
  cart: '/assets/sprites/weapon_shopping_cart.png',
  pricing_gun: '/assets/sprites/weapon_pricing_gun.png',
  mop_spinner: '/assets/sprites/weapon_mop.png',
  barcode_laser: '/assets/sprites/weapon_barcode_laser.png',
  can_launcher: '/assets/sprites/weapon_can_launcher.png',
};

export const WEAPONS = {
  cart: {
    id: 'cart',
    baseDamage: 18,
    cooldownMs: 1150,
    range: 132,
    arcDeg: 150,
    knockbackSpeed: 390,
    knockbackMs: 280,
    dominoDamageRatio: 0.75,
    dominoKnockbackSpeed: 310,
    dominoKnockbackMs: 240,
    tiers: {
      1: {
        name: 'Shopping Cart',
        summary: 'Knocks back nearby enemies in front of you.',
      },
      2: {
        name: 'Reinforced Cart',
        summary: 'Knocked-back enemies smash into enemies behind them.',
      },
      3: {
        name: 'Forklift Juggernaut',
        summary: '200° reinforced sweep with extended reach, triple domino chain, and shockwave push.',
      },
    },
  },
  pricing_gun: {
    id: 'pricing_gun',
    baseDamage: 12,
    cooldownMs: 680,
    range: 420,
    projectileSpeed: 560,
    burstCountTier2: 3,
    burstIntervalMs: 75,
    tiers: {
      1: {
        name: 'Pricing Gun',
        summary: 'Auto-fires a markdown price tag at the nearest enemy.',
      },
      2: {
        name: 'Rapid Tagger',
        summary: 'Auto-fires a 3-shot burst of price tags at the nearest enemy.',
      },
      3: {
        name: 'Hyper-Markdown Gatling',
        summary: '5-round high-velocity burst that pierces 2 foes and ricochets to the next target.',
      },
    },
  },
  mop_spinner: {
    id: 'mop_spinner',
    baseDamage: 15,
    cooldownMs: 1250,
    range: 118,
    arcDeg: 360,
    slowFactor: 0.62,
    slowDurationMs: 1600,
    puddleRadius: 72,
    puddleDurationMs: 4200,
    puddleTickMs: 450,
    puddleTickDamage: 7,
    tiers: {
      1: {
        name: 'Industrial Mop',
        summary: '360° soapy sweep that damages & slows nearby enemies.',
      },
      2: {
        name: 'Turbo Floor Buffer',
        summary: 'Wide spin that leaves damaging, slippery soapy puddles.',
      },
      3: {
        name: 'Industrial Wax Vortex',
        summary: '38% wider spin pulls outer foes inward and leaves electrified high-voltage puddles.',
      },
    },
  },
  barcode_laser: {
    id: 'barcode_laser',
    baseDamage: 16,
    cooldownMs: 1050,
    range: 460,
    beamWidth: 16,
    splitAnglesDeg: [-16, 0, 16],
    tiers: {
      1: {
        name: 'Barcode Scanner',
        summary: 'Fires a piercing crimson laser through a line of enemies.',
      },
      2: {
        name: 'Overclocked Prism',
        summary: 'Fires a 3-beam piercing fan slicing across entire aisles.',
      },
      3: {
        name: 'Checkout Deathray',
        summary: '5-beam wide crimson-gold laser fan slicing across entire aisles.',
      },
    },
  },
  can_launcher: {
    id: 'can_launcher',
    baseDamage: 24,
    cooldownMs: 1450,
    range: 400,
    projectileSpeed: 390,
    splashRadius: 96,
    clusterCount: 3,
    clusterSplashRadius: 58,
    clusterDamageRatio: 0.55,
    tiers: {
      1: {
        name: 'Soup-Can Cannon',
        summary: 'Launches an explosive clearance soup can with AoE blast.',
      },
      2: {
        name: 'Mega Case Mortar',
        summary: 'Huge blast that scatters 3 explosive mini-can bomblets.',
      },
      3: {
        name: 'Pallet Nuke Barrage',
        summary: 'Massive clearance blast that scatters 5 explosive mini-can bomblets.',
      },
    },
  },
};

export const WEAPON_EVOLUTIONS = {
  cart: {
    weaponId: 'cart',
    requiredSkillId: 'heavy_bumper',
    name: 'Forklift Juggernaut',
    summary: '200° wide sweep, 3-deep domino chain & shockwave push.',
    badge: 'RELIC T3',
  },
  pricing_gun: {
    weaponId: 'pricing_gun',
    requiredSkillId: 'overtime_espresso',
    name: 'Hyper-Markdown Gatling',
    summary: '5-shot piercing burst with automatic target ricochet.',
    badge: 'RELIC T3',
  },
  mop_spinner: {
    weaponId: 'mop_spinner',
    requiredSkillId: 'express_lane',
    name: 'Industrial Wax Vortex',
    summary: 'Wide vortex spin & electrified oversized soap puddles.',
    badge: 'RELIC T3',
  },
  barcode_laser: {
    weaponId: 'barcode_laser',
    requiredSkillId: 'barcode_overclock',
    name: 'Checkout Deathray',
    summary: '5-beam overclocked prism fan with amplified width & flash.',
    badge: 'RELIC T3',
  },
  can_launcher: {
    weaponId: 'can_launcher',
    requiredSkillId: 'clearance_shockwave',
    name: 'Pallet Nuke Barrage',
    summary: 'Giant splash radius scattering 5 cluster bomblets.',
    badge: 'RELIC T3',
  },
};

/**
 * Returns the Tier 3 Relic Evolution recipe for a weapon ID, if any.
 */
export function getWeaponEvolution(weaponId) {
  return WEAPON_EVOLUTIONS[weaponId] || null;
}

export const WEAPON_IDS = [
  'cart',
  'pricing_gun',
  'mop_spinner',
  'barcode_laser',
  'can_launcher',
];

export const SKILLS = {
  express_lane: {
    id: 'express_lane',
    name: 'Express Lane',
    badge: 'SPEED',
    maxStacks: 5,
    moveSpeedBonus: 32,
    description: '+32 Move Speed per stack',
  },
  thick_apron: {
    id: 'thick_apron',
    name: 'Thick Apron',
    badge: 'ARMOR',
    maxStacks: 5,
    maxHpBonus: 25,
    healOnBuy: 25,
    description: '+25 Max HP & heal 25 HP',
  },
  overtime_espresso: {
    id: 'overtime_espresso',
    name: 'Overtime Espresso',
    badge: 'HASTE',
    maxStacks: 4,
    cooldownMultPerStack: 0.86,
    description: '-14% weapon cooldowns (faster fire & swings)',
  },
  barcode_overclock: {
    id: 'barcode_overclock',
    name: 'Barcode Overclock',
    badge: 'POWER',
    maxStacks: 4,
    damageMultPerStack: 0.22,
    description: '+22% all weapon damage per stack',
  },
  clearance_shockwave: {
    id: 'clearance_shockwave',
    name: 'Clearance Pulse',
    badge: 'SHOCK',
    maxStacks: 3,
    pulseDamageBase: 22,
    pulseRadius: 150,
    pulseIntervalMs: 4600,
    description: 'Emits a knocking markdown ring every 4.6s',
  },
  heavy_bumper: {
    id: 'heavy_bumper',
    name: 'Heavy Bumper',
    badge: 'FORCE',
    maxStacks: 3,
    knockbackMultPerStack: 0.25,
    description: '+25% knockback impulse on all hits',
  },
};

export const SKILL_IDS = Object.keys(SKILLS);

export const BUFFS = {
  express_lane: {
    id: 'express_lane',
    name: 'Express Lane',
    baseCost: 20,
    costStep: 5,
    maxStacks: 5,
    moveSpeedBonus: 32,
    description: '+32 Move Speed per stack',
  },
  thick_apron: {
    id: 'thick_apron',
    name: 'Thick Apron',
    baseCost: 20,
    costStep: 5,
    maxStacks: 5,
    maxHpBonus: 25,
    healOnBuy: 25,
    description: '+25 Max HP & heal 25 HP',
  },
};

export const HEAL_ITEM = {
  id: 'breakroom_coffee',
  name: 'Breakroom Coffee',
  cost: 15,
  healAmount: 35,
  description: 'Restore 35 HP immediately',
};

export const ENEMIES = {
  expired_can: {
    id: 'expired_can',
    name: 'Expired Can',
    hp: 26,
    speed: 118,
    radius: 11,
    damage: 11,
    credits: 3,
    xp: 8,
    knockbackResist: 1.0,
  },
  spoiled_soda: {
    id: 'spoiled_soda',
    name: 'Spoiled Soda',
    hp: 48,
    speed: 92,
    chargeSpeed: 375,
    windupMs: 560,
    chargeMs: 560,
    recoverMs: 740,
    triggerRange: 255,
    radius: 13,
    damage: 17,
    credits: 6,
    xp: 14,
    knockbackResist: 0.85,
  },
  frozen_meal: {
    id: 'frozen_meal',
    name: 'Swollen Frozen Meal',
    hp: 120,
    speed: 56,
    radius: 23,
    damage: 22,
    credits: 10,
    xp: 22,
    knockbackResist: 0.55,
  },
  weeping_mannequin: {
    id: 'weeping_mannequin',
    name: 'Weeping Mannequin',
    hp: 62,
    speed: 225,
    radius: 13,
    damage: 20,
    credits: 9,
    xp: 18,
    knockbackResist: 0.45,
    lightReactive: true,
    floors: 'all',
  },
  spill_spitter: {
    id: 'spill_spitter',
    name: 'Spill Spitter',
    hp: 54,
    speed: 78,
    radius: 13,
    damage: 13,
    projectileDamage: 14,
    projectileSpeed: 295,
    puddleDamage: 8,
    puddleDurationMs: 3400,
    puddleRadius: 44,
    preferredMinRange: 165,
    preferredMaxRange: 275,
    windupMs: 620,
    fireCooldownMs: 2600,
    credits: 8,
    xp: 16,
    knockbackResist: 0.9,
    floors: 'all',
  },
  frost_crawler: {
    id: 'frost_crawler',
    name: 'Sub-Zero Crawler',
    hp: 44,
    speed: 144,
    radius: 12,
    damage: 14,
    chillMs: 1400,
    credits: 7,
    xp: 15,
    knockbackResist: 0.95,
    exclusiveFloor: 'cold_storage',
  },
  pallet_hauler: {
    id: 'pallet_hauler',
    name: 'Crated Hauler',
    hp: 155,
    speed: 62,
    radius: 22,
    damage: 24,
    credits: 14,
    xp: 24,
    chestDropChance: 0.18,
    knockbackResist: 0.4,
    exclusiveFloor: 'stockroom',
  },
  grease_fiend: {
    id: 'grease_fiend',
    name: 'Deli Fryer Imp',
    hp: 38,
    speed: 162,
    radius: 11,
    damage: 16,
    deathBlastRadius: 68,
    deathBlastDamage: 12,
    credits: 8,
    xp: 26,
    knockbackResist: 1.0,
    exclusiveFloor: 'deli_bakery',
  },
  wet_slinker: {
    id: 'wet_slinker',
    name: 'Wet-Market Slinker',
    hp: 52,
    speed: 168,
    radius: 13,
    damage: 15,
    chillMs: 900,
    credits: 9,
    xp: 19,
    knockbackResist: 0.9,
    exclusiveFloor: 'wet_produce',
  },
  receipt_wraith: {
    id: 'receipt_wraith',
    name: 'Overdue Receipt Wraith',
    hp: 76,
    speed: 132,
    radius: 14,
    damage: 18,
    credits: 16,
    xp: 24,
    knockbackResist: 0.75,
    exclusiveFloor: 'checkout_concourse',
  },
};

export const BESTIARY_ENTRIES = [
  {
    id: 'expired_can',
    category: 'enemy',
    name: 'Expired Can',
    floorTag: 'ALL FLOORS',
    threat: 'SWARMER',
    tip: 'Relentless rusted tin horde. Weaves around your flashlight beam to flank from behind.',
  },
  {
    id: 'spoiled_soda',
    category: 'enemy',
    name: 'Spoiled Soda',
    floorTag: 'ALL FLOORS',
    threat: 'CHARGER',
    tip: 'Telegraphs a red pressurized fizz line before rocketing forward; shove with Cart or Flash Dash to interrupt.',
  },
  {
    id: 'frozen_meal',
    category: 'enemy',
    name: 'Swollen Frozen Meal',
    floorTag: 'ALL FLOORS',
    threat: 'JUGGERNAUT',
    tip: 'Heavy armored tray that resists knockback and can drop Supply Chests on defeat.',
  },
  {
    id: 'weeping_mannequin',
    category: 'enemy',
    name: 'Weeping Mannequin',
    floorTag: 'ALL FLOORS · LIGHT-REACTIVE',
    threat: 'STALKER',
    tip: 'Hold your flashlight beam or Flash Dash flare on it to petrify it solid; break line of sight and it sprints.',
  },
  {
    id: 'spill_spitter',
    category: 'enemy',
    name: 'Spill Spitter',
    floorTag: 'ALL FLOORS · RANGED',
    threat: 'ARTILLERY',
    tip: 'Keeps mid-range distance and lobs toxic lime globs that leave corrosive floor puddles.',
  },
  {
    id: 'frost_crawler',
    category: 'enemy',
    name: 'Sub-Zero Crawler',
    floorTag: 'B1 · COLD STORAGE',
    threat: 'CRYO FLANKER',
    tip: 'Fast basement freezer horror whose bite applies a slowing frost chill.',
  },
  {
    id: 'pallet_hauler',
    category: 'enemy',
    name: 'Crated Hauler',
    floorTag: '2F · BULK STOCKROOM',
    threat: 'ARMORED CARRIER',
    tip: 'Reinforced warehouse brute carrying stolen clearance stock — high chance to drop a Supply Chest.',
  },
  {
    id: 'grease_fiend',
    category: 'enemy',
    name: 'Deli Fryer Imp',
    floorTag: '3F · DELI & BAKERY',
    threat: 'VOLATILE',
    tip: 'Erratic burning fryer demon that erupts in an amber grease blast upon defeat — keep clear!',
  },
  {
    id: 'wet_slinker',
    category: 'enemy',
    name: 'Wet-Market Slinker',
    floorTag: 'GF · FRESH & WET MARKET',
    threat: 'ICE FLANKER',
    tip: 'Slick seafood-counter prowler that lunges across wet terrazzo and chills employees on contact.',
  },
  {
    id: 'receipt_wraith',
    category: 'enemy',
    name: 'Overdue Receipt Wraith',
    floorTag: '4F · SUKI WHOLESALE BAY',
    threat: 'REGISTER PHANTOM',
    tip: 'Armored wholesale register specter — drops rich Suki credit hauls when broken.',
  },
  {
    id: 'boss_pallet_golem',
    category: 'boss',
    name: 'Pallet Golem',
    floorTag: 'MILESTONE BOSS',
    threat: 'BULK WAREHOUSE BRUTE',
    tip: 'Crushes aisles with high-speed slam dashes; bait charges into steel shelves to stun.',
  },
  {
    id: 'boss_soda_baron',
    category: 'boss',
    name: 'Soda Baron',
    floorTag: 'MILESTONE BOSS',
    threat: 'CARBONATED TYRANT',
    tip: 'Emits 8-way fizz orb novas. Use Flash Dash invulnerability or shelves to weave through.',
  },
  {
    id: 'boss_freezer_king',
    category: 'boss',
    name: 'Freezer King',
    floorTag: 'MILESTONE BOSS',
    threat: 'SUB-ZERO OVERLORD',
    tip: 'Detonates a 165px chilling frost ring alongside 10-way ice shards. Stay outside the blue ring telegraph!',
  },
];

export const MINI_BOSSES = {
  boss_pallet_golem: {
    id: 'boss_pallet_golem',
    name: 'Pallet Golem',
    tagline: 'BULK WAREHOUSE BRUTE',
    textureKey: 'boss_pallet_golem',
    hp: 560,
    speed: 72,
    chargeSpeed: 305,
    windupMs: 700,
    chargeMs: 650,
    recoverMs: 1350,
    triggerRange: 300,
    radius: 34,
    damage: 24,
    credits: 45,
    xp: 55,
    knockbackResist: 0.22,
    attackStyle: 'slam_dash',
  },
  boss_soda_baron: {
    id: 'boss_soda_baron',
    name: 'Soda Baron',
    tagline: 'CARBONATED TYRANT',
    textureKey: 'boss_soda_baron',
    hp: 720,
    speed: 65,
    radius: 34,
    damage: 22,
    projectileDamage: 16,
    projectileSpeed: 270,
    novaCount: 8,
    attackIntervalMs: 2500,
    credits: 55,
    xp: 65,
    knockbackResist: 0.28,
    attackStyle: 'fizz_nova',
  },
  boss_freezer_king: {
    id: 'boss_freezer_king',
    name: 'Freezer King',
    tagline: 'SUB-ZERO OVERLORD',
    textureKey: 'boss_freezer_king',
    hp: 900,
    speed: 60,
    radius: 36,
    damage: 26,
    projectileDamage: 18,
    projectileSpeed: 240,
    novaCount: 10,
    attackIntervalMs: 2300,
    credits: 70,
    xp: 80,
    knockbackResist: 0.18,
    attackStyle: 'frost_ring',
  },
};

export const MINI_BOSS_ORDER = [
  'boss_pallet_golem',
  'boss_soda_baron',
  'boss_freezer_king',
];

export const META_STORAGE_KEY = 'midnight_markdown_meta_v1';

export const META_UPGRADES = {
  iron_apron: {
    id: 'iron_apron',
    name: 'Kevlar Work Apron',
    badge: 'VITALITY',
    maxRank: 5,
    costs: [6, 12, 20, 30, 44],
    maxHpPerRank: 14,
    effectLabel: '+14 Max HP per rank',
    description: 'Reinforced department apron raises starting and maximum health.',
  },
  non_slip_treads: {
    id: 'non_slip_treads',
    name: 'Non-Slip Treads',
    badge: 'AGILITY',
    maxRank: 5,
    costs: [6, 12, 20, 30, 44],
    moveSpeedPerRank: 10,
    effectLabel: '+10 Move Speed per rank',
    description: 'Fresh rubber soles boost baseline sprinting speed across slick tiles.',
  },
  scanner_calibration: {
    id: 'scanner_calibration',
    name: 'Scanner Overclock',
    badge: 'DAMAGE',
    maxRank: 5,
    costs: [8, 15, 24, 36, 50],
    damageMultPerRank: 0.1,
    effectLabel: '+10% Base Damage per rank',
    description: 'Tuned pricing hardware amplifies every weapon hit permanently.',
  },
  caffeine_iv: {
    id: 'caffeine_iv',
    name: 'Breakroom Thermos',
    badge: 'HASTE',
    maxRank: 5,
    costs: [8, 15, 24, 36, 50],
    cooldownMultPerRank: 0.94,
    effectLabel: '-6% Cooldowns per rank',
    description: 'High-octane night brew cycles all weapons and abilities faster.',
  },
  employee_discount: {
    id: 'employee_discount',
    name: 'Employee Discount',
    badge: 'ECONOMY',
    maxRank: 4,
    costs: [8, 16, 26, 40],
    startCreditsPerRank: 15,
    economyMultPerRank: 0.1,
    effectLabel: '+15 Start cr & +10% CR/XP per rank',
    description: 'Store discount gives extra opening credits and fatter drop yields.',
  },
  hazard_pay: {
    id: 'hazard_pay',
    name: 'Pocket Medkit',
    badge: 'RECOVERY',
    maxRank: 4,
    costs: [10, 18, 28, 42],
    regenPerRank: 0.4,
    knockbackMultPerRank: 0.08,
    effectLabel: '+0.4 HP/s Regen & +8% KB per rank',
    description: 'First-aid kit slowly patches bruises during combat and stiffens shoves.',
  },
};

export const META_UPGRADE_IDS = Object.keys(META_UPGRADES);

/**
 * Creates a fresh zeroed permanent upgrade rank map.
 */
export function createEmptyMetaUpgrades() {
  const map = {};
  for (const id of META_UPGRADE_IDS) {
    map[id] = 0;
  }
  return map;
}

/**
 * Returns the Shift Stamp cost for the next rank of a permanent upgrade, or null if maxed.
 */
export function getMetaUpgradeCost(upgradeId, currentRank = 0) {
  const def = META_UPGRADES[upgradeId];
  if (!def) return null;
  const rank = Math.max(0, Math.floor(Number(currentRank) || 0));
  if (rank >= def.maxRank) return null;
  return def.costs[rank] ?? def.costs[def.costs.length - 1];
}

/**
 * Computes combined permanent player modifiers and a normalized permanent power index.
 */
export function computePermanentModifiers(metaUpgrades = {}) {
  const ranks = {};
  let totalRanks = 0;
  let maxTotalRanks = 0;
  for (const id of META_UPGRADE_IDS) {
    const def = META_UPGRADES[id];
    const r = Math.max(0, Math.min(def.maxRank, Math.floor(Number(metaUpgrades?.[id]) || 0)));
    ranks[id] = r;
    totalRanks += r;
    maxTotalRanks += def.maxRank;
  }

  const maxHpBonus = ranks.iron_apron * META_UPGRADES.iron_apron.maxHpPerRank;
  const moveSpeedBonus = ranks.non_slip_treads * META_UPGRADES.non_slip_treads.moveSpeedPerRank;
  const damageMult = 1 + ranks.scanner_calibration * META_UPGRADES.scanner_calibration.damageMultPerRank;
  const cooldownMult = Math.pow(
    META_UPGRADES.caffeine_iv.cooldownMultPerRank,
    ranks.caffeine_iv
  );
  const startingCreditsBonus =
    ranks.employee_discount * META_UPGRADES.employee_discount.startCreditsPerRank;
  const economyMult =
    1 + ranks.employee_discount * META_UPGRADES.employee_discount.economyMultPerRank;
  const hpRegenPerSec = Number(
    (ranks.hazard_pay * META_UPGRADES.hazard_pay.regenPerRank).toFixed(2)
  );
  const knockbackMult =
    1 + ranks.hazard_pay * META_UPGRADES.hazard_pay.knockbackMultPerRank;

  const offenseMult = damageMult / Math.max(0.4, cooldownMult);
  const defenseMult =
    ((PLAYER_BASE_STATS.maxHp + maxHpBonus) / PLAYER_BASE_STATS.maxHp) *
    (1 + hpRegenPerSec * 0.18) *
    (1 + (moveSpeedBonus / PLAYER_BASE_STATS.moveSpeed) * 0.4);
  const permPowerIndex = Number(
    Math.max(0, (offenseMult - 1) * 0.6 + (defenseMult - 1) * 0.4 + ranks.employee_discount * 0.04).toFixed(3)
  );

  return {
    ranks,
    totalRanks,
    maxTotalRanks,
    maxHpBonus,
    moveSpeedBonus,
    damageMult,
    cooldownMult,
    startingCreditsBonus,
    economyMult,
    hpRegenPerSec,
    knockbackMult,
    permPowerIndex,
  };
}

/**
 * Computes a run's live build power score from equipped weapons, tiers, rarities,
 * skills, and permanent modifiers for adaptive difficulty scaling.
 */
export function computeRunPowerScore({
  weapons = [],
  buffs = {},
  level = 1,
  permMods = null,
} = {}) {
  let weaponScore = 0;
  for (const w of weapons) {
    let wVal = 1.0;
    if ((w?.tier || 1) >= 3) wVal *= 1.85;
    else if ((w?.tier || 1) >= 2) wVal *= 1.42;
    if (w?.rarity === 'rare') wVal *= 1.35;
    weaponScore += wVal;
  }
  if (weaponScore <= 0) weaponScore = 1.0;

  const overclockStacks = Math.max(0, Number(buffs?.barcode_overclock) || 0);
  const espressoStacks = Math.max(0, Number(buffs?.overtime_espresso) || 0);
  const pulseStacks = Math.max(0, Number(buffs?.clearance_shockwave) || 0);
  const apronStacks = Math.max(0, Number(buffs?.thick_apron) || 0);
  const expressStacks = Math.max(0, Number(buffs?.express_lane) || 0);
  const bumperStacks = Math.max(0, Number(buffs?.heavy_bumper) || 0);

  const runOffenseMult =
    (1 + overclockStacks * SKILLS.barcode_overclock.damageMultPerStack) /
    Math.pow(SKILLS.overtime_espresso.cooldownMultPerStack, espressoStacks);
  const utilityBonus =
    pulseStacks * 0.35 +
    apronStacks * 0.14 +
    expressStacks * 0.12 +
    bumperStacks * 0.1 +
    Math.max(0, (Number(level) || 1) - 1) * 0.06;

  const runPowerScore = Number(Math.max(1, weaponScore * runOffenseMult + utilityBonus).toFixed(3));
  const permPowerIndex = Math.max(0, Number(permMods?.permPowerIndex) || 0);

  return {
    permPowerIndex,
    runPowerScore,
    level: Math.max(1, Number(level) || 1),
  };
}

/**
 * Computes Shift Stamps earned from a completed or cashed-out shift.
 */
export function computeRunRewardStamps({
  combatTimeElapsed = 0,
  kills = 0,
  bossKills = 0,
  floorsVisited = [],
} = {}) {
  const tSec = Math.max(0, Number(combatTimeElapsed) || 0);
  const killCount = Math.max(0, Math.floor(Number(kills) || 0));
  const bossCount = Math.max(0, Math.floor(Number(bossKills) || 0));
  const uniqueFloors = Array.isArray(floorsVisited) ? Math.max(1, floorsVisited.length) : 1;

  const timeStamps = Math.floor(tSec / 5);
  const killStamps = Math.floor(killCount / 8);
  const bossStamps = bossCount * 8;
  const floorStamps = Math.max(0, uniqueFloors - 1) * 4;
  const shiftBonus = tSec >= 10 || killCount >= 5 ? 2 : 0;

  const total = timeStamps + killStamps + bossStamps + floorStamps + shiftBonus;

  return {
    total,
    breakdown: {
      timeStamps,
      killStamps,
      bossStamps,
      floorStamps,
      shiftBonus,
    },
  };
}

/**
 * Computes the next milestone timestamp (seconds) given how many bosses have spawned.
 */
export function getNextMilestoneSec(milestoneIndex) {
  if (milestoneIndex < MILESTONE_TIMES.length) {
    return MILESTONE_TIMES[milestoneIndex];
  }
  const extra = milestoneIndex - MILESTONE_TIMES.length + 1;
  return MILESTONE_TIMES[MILESTONE_TIMES.length - 1] + extra * MILESTONE_REPEAT_SEC;
}

/**
 * Computes effective weapon damage rounded to the nearest integer.
 * Tier 1-2 affect behavior; Tier 3 Relic Evolution adds +35% damage on top of rarity.
 */
export function getWeaponDamage(weapon) {
  const def = WEAPONS[weapon.id];
  const rarity = RARITY_CONFIG[weapon.rarity] || RARITY_CONFIG.common;
  const tierMult = (weapon.tier || 1) >= 3 ? 1.35 : 1.0;
  return Math.round(def.baseDamage * rarity.multiplier * tierMult);
}

/**
 * Returns the display name for the given weapon and tier.
 */
export function getWeaponDisplayName(weapon) {
  const def = WEAPONS[weapon.id];
  return def.tiers[weapon.tier]?.name || def.tiers[1].name;
}

/**
 * Returns the summary description for the given weapon and tier.
 */
export function getWeaponDescription(weapon) {
  const def = WEAPONS[weapon.id];
  return def.tiers[weapon.tier]?.summary || def.tiers[1].summary;
}

/**
 * Computes the credit cost for the next stack of a buff.
 */
export function getBuffCost(buffId, currentStacks) {
  const def = BUFFS[buffId];
  return def.baseCost + currentStacks * def.costStep;
}

/**
 * Formats seconds as an MM:SS string (clamped >= 0).
 */
export function formatTime(seconds) {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
