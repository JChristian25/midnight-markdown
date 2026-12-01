import Phaser from 'phaser';

export const AUDIO_ASSETS = [
  { key: 'cart_ram_1', url: '/assets/audio/cart_ram_1.ogg' },
  { key: 'cart_ram_2', url: '/assets/audio/cart_ram_2.ogg' },
  { key: 'domino_smash', url: '/assets/audio/domino_smash.ogg' },
  { key: 'tin_hit_1', url: '/assets/audio/tin_hit_1.ogg' },
  { key: 'tin_hit_2', url: '/assets/audio/tin_hit_2.ogg' },
  { key: 'tin_hit_3', url: '/assets/audio/tin_hit_3.ogg' },
  { key: 'soda_hit', url: '/assets/audio/soda_hit.ogg' },
  { key: 'soda_pop', url: '/assets/audio/soda_pop.ogg' },
  { key: 'soda_fizz', url: '/assets/audio/soda_fizz.wav' },
  { key: 'frozen_hit', url: '/assets/audio/frozen_hit.ogg' },
  { key: 'shelf_thud', url: '/assets/audio/shelf_thud.ogg' },
  { key: 'player_hurt', url: '/assets/audio/player_hurt.ogg' },
  { key: 'tag_click', url: '/assets/audio/tag_click.ogg' },
  { key: 'tag_burst', url: '/assets/audio/tag_burst.ogg' },
  { key: 'coins_1', url: '/assets/audio/coins_1.ogg' },
  { key: 'coins_2', url: '/assets/audio/coins_2.ogg' },
  { key: 'step_1', url: '/assets/audio/step_1.ogg' },
  { key: 'step_2', url: '/assets/audio/step_2.ogg' },
  { key: 'step_3', url: '/assets/audio/step_3.ogg' },
  { key: 'wave_start', url: '/assets/audio/wave_start.ogg' },
  { key: 'opening_bell', url: '/assets/audio/opening_bell.ogg' },
  { key: 'gameover_bong', url: '/assets/audio/gameover_bong.wav' },
  { key: 'ui_click', url: '/assets/audio/ui_click.wav' },
  { key: 'ui_confirm', url: '/assets/audio/ui_confirm.wav' },
  { key: 'ui_upgrade', url: '/assets/audio/ui_upgrade.wav' },
  { key: 'ui_error', url: '/assets/audio/ui_error.wav' },
  { key: 'bgm_menu', url: '/assets/audio/bgm_menu.mp3' },
  { key: 'bgm_combat', url: '/assets/audio/bgm_combat.mp3' },
  { key: 'bgm_boss', url: '/assets/audio/bgm_boss.mp3' },
];

export const REAL_SPRITE_ASSETS = [
  { key: 'clerk_cart', url: '/assets/sprites/clerk_cart.png' },
  { key: 'clerk_gun', url: '/assets/sprites/clerk_gun.png' },
  { key: 'clerk_rapid', url: '/assets/sprites/clerk_rapid.png' },
  { key: 'weapon_shopping_cart', url: '/assets/sprites/weapon_shopping_cart.png' },
  { key: 'weapon_pricing_gun', url: '/assets/sprites/weapon_pricing_gun.png' },
  { key: 'weapon_mop', url: '/assets/sprites/weapon_mop.png' },
  { key: 'weapon_barcode_laser', url: '/assets/sprites/weapon_barcode_laser.png' },
  { key: 'weapon_can_launcher', url: '/assets/sprites/weapon_can_launcher.png' },
  { key: 'enemy_expired_can', url: '/assets/sprites/enemy_expired_can.png' },
  { key: 'enemy_spoiled_soda', url: '/assets/sprites/enemy_spoiled_soda.png' },
  { key: 'enemy_frozen_meal', url: '/assets/sprites/enemy_frozen_meal.png' },
  { key: 'boss_pallet_golem', url: '/assets/sprites/boss_pallet_golem.png' },
  { key: 'boss_soda_baron', url: '/assets/sprites/boss_soda_baron.png' },
  { key: 'boss_freezer_king', url: '/assets/sprites/boss_freezer_king.png' },
  { key: 'portal_stairs', url: '/assets/sprites/portal_stairs.png' },
  { key: 'fx_spark', url: '/assets/sprites/fx_spark.png' },
  { key: 'fx_smoke', url: '/assets/sprites/fx_smoke.png' },
  { key: 'fx_circle', url: '/assets/sprites/fx_circle.png' },
  { key: 'fx_flare', url: '/assets/sprites/fx_flare.png' },
  { key: 'fx_light', url: '/assets/sprites/fx_light.png' },
  { key: 'splat_0', url: '/assets/sprites/splat_0.png' },
  { key: 'splat_1', url: '/assets/sprites/splat_1.png' },
  { key: 'splat_2', url: '/assets/sprites/splat_2.png' },
];

export const ENEMY_TEXTURES = {
  expired_can: 'enemy_expired_can',
  spoiled_soda: 'enemy_spoiled_soda',
  frozen_meal: 'enemy_frozen_meal',
  weeping_mannequin: 'enemy_weeping_mannequin',
  spill_spitter: 'enemy_spill_spitter',
  frost_crawler: 'enemy_frost_crawler',
  pallet_hauler: 'enemy_pallet_hauler',
  grease_fiend: 'enemy_grease_fiend',
  wet_slinker: 'enemy_wet_slinker',
  receipt_wraith: 'enemy_receipt_wraith',
};

export const ENEMY_DISPLAY_SIZE = {
  expired_can: 32,
  spoiled_soda: 38,
  frozen_meal: 56,
  weeping_mannequin: 38,
  spill_spitter: 36,
  frost_crawler: 34,
  pallet_hauler: 54,
  grease_fiend: 32,
  wet_slinker: 34,
  receipt_wraith: 36,
};

export const ENEMY_MASS = {
  expired_can: 1.0,
  spoiled_soda: 1.4,
  frozen_meal: 4.2,
  weeping_mannequin: 2.2,
  spill_spitter: 1.3,
  frost_crawler: 1.1,
  pallet_hauler: 4.6,
  grease_fiend: 0.9,
  wet_slinker: 1.15,
  receipt_wraith: 1.5,
};

export const SPLAT_KEYS = ['splat_0', 'splat_1', 'splat_2'];
export const SPLAT_COLORS = {
  expired_can: 0x84cc16,
  spoiled_soda: 0xf43f5e,
  frozen_meal: 0x38bdf8,
  weeping_mannequin: 0xeae4d2,
  spill_spitter: 0x84cc16,
  frost_crawler: 0x67e8f9,
  pallet_hauler: 0xd97706,
  grease_fiend: 0xf97316,
  wet_slinker: 0x2dd4bf,
  receipt_wraith: 0xfef08a,
  boss: 0xfacc15,
};

export const SPAWN_PLAZA_CENTER = { x: 320, y: 320 };
export const INTRO_WALK_START = { x: 170, y: 320 };
export const FLASHLIGHT_MASK_W = 640;
export const FLASHLIGHT_MASK_H = 412;
export const SHIFT_CYCLE_SEC = 108; // 18s per in-game hour: 12:00 AM -> 06:00 AM twist
export const CHEST_FIRST_SPAWN_SEC = 18;
export const CHEST_REPEAT_SPAWN_SEC = 26;
export const MAX_ACTIVE_CHESTS = 3;
export const EERIE_PA_MESSAGES = [
  'FLUORESCENT BALLASTS HUMMING — AISLE GEOMETRY DRIFTING',
  'ATTENTION: CHECKOUT #13 DOES NOT EXIST. DO NOT TURN AROUND.',
  'SUB-LEVEL HUM DETECTED — EXPIRED STOCK STALKING REAR BLIND SPOT',
  'FLOOR ∞ // OPENING BELL REMOVED — WELCOME TO THE BACKROOMS',
];
export const MAX_SOAPY_PUDDLES = 4;
export const MAX_ACID_PUDDLES = 6;
export const MAX_FLOOR_DECALS = 26;
export const FLOOR_DECAL_TTL_MS = 6000;
export const FOOTSTEP_INTERVAL_MS = 280;
export const ENEMY_RECYCLE_DISTANCE_PX = 950;
export const PROJECTILE_MAX_DISTANCE_PX = 920;

export function hexToInt(hex, fallback = 0xdc2626) {
  if (typeof hex === 'number' && Number.isFinite(hex)) return hex;
  if (typeof hex !== 'string') return fallback;
  const parsed = Number.parseInt(hex.replace('#', ''), 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 0.0001) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq));
  return Math.hypot(px - (x1 + vx * t), py - (y1 + vy * t));
}

export function applyFillFlash(sprite, colorHex) {
  if (!sprite) return;
  sprite.setTint?.(colorHex);
  sprite.setTintMode?.(Phaser.TintModes.FILL);
}

export function clearSpriteTint(sprite) {
  if (!sprite) return;
  sprite.clearTint?.();
  sprite.setTintMode?.(Phaser.TintModes.MULTIPLY);
}

export function nyOrZero(val) {
  return Number.isFinite(val) ? val : 0;
}
