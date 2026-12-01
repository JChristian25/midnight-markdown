import Phaser from 'phaser';
import {
  CAMERA_CONFIG,
  CHUNK_CONFIG,
  ENEMIES,
  INTRO_CONFIG,
  MAX_WEAPONS,
  MINI_BOSSES,
  MINI_BOSS_ORDER,
  PLAYER_BASE_STATS,
  PORTAL_CONFIG,
  SKILLS,
  STORE_FLOORS,
  STORE_FLOOR_ORDER,
  VIEWPORT_CONFIG,
  WEAPONS,
  getNextMilestoneSec,
  getWeaponDamage,
} from '../config/catalog.js';
import { EVENTS } from '../state/events.js';
import { BgmManager } from './bgm.js';
import {
  chunkKey,
  findNearestOpenPoint,
  generateChunk,
  worldToChunk,
} from './infiniteWorld.js';
import { getDifficultyParams } from './layoutGenerator.js';
import { computeRaycastCircle, computeRaycastCone } from './raycastLight.js';
import { SfxManager } from './sfx.js';
import { ensureTextures } from './textures.js';

const AUDIO_ASSETS = [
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

const REAL_SPRITE_ASSETS = [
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

const ENEMY_TEXTURES = {
  expired_can: 'enemy_expired_can',
  spoiled_soda: 'enemy_spoiled_soda',
  frozen_meal: 'enemy_frozen_meal',
};

const ENEMY_DISPLAY_SIZE = {
  expired_can: 32,
  spoiled_soda: 38,
  frozen_meal: 56,
};

const ENEMY_MASS = {
  expired_can: 1.0,
  spoiled_soda: 1.4,
  frozen_meal: 4.2,
};

const SPLAT_KEYS = ['splat_0', 'splat_1', 'splat_2'];
const SPLAT_COLORS = {
  expired_can: 0x84cc16,
  spoiled_soda: 0xf43f5e,
  frozen_meal: 0x38bdf8,
  boss: 0xfacc15,
};

const SPAWN_PLAZA_CENTER = { x: 320, y: 320 };
const INTRO_WALK_START = { x: 170, y: 320 };
const FLASHLIGHT_MASK_W = 640;
const FLASHLIGHT_MASK_H = 412;
const MAX_SOAPY_PUDDLES = 4;
const MAX_FLOOR_DECALS = 26;
const FLOOR_DECAL_TTL_MS = 6000;
const FOOTSTEP_INTERVAL_MS = 280;
const ENEMY_RECYCLE_DISTANCE_PX = 950;
const PROJECTILE_MAX_DISTANCE_PX = 920;

function hexToInt(hex, fallback = 0xdc2626) {
  if (typeof hex === 'number' && Number.isFinite(hex)) return hex;
  if (typeof hex !== 'string') return fallback;
  const parsed = Number.parseInt(hex.replace('#', ''), 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function pointToSegmentDist(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 0.0001) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq));
  return Math.hypot(px - (x1 + vx * t), py - (y1 + vy * t));
}

function applyFillFlash(sprite, colorHex) {
  if (!sprite) return;
  sprite.setTint?.(colorHex);
  sprite.setTintMode?.(Phaser.TintModes.FILL);
}

function clearSpriteTint(sprite) {
  if (!sprite) return;
  sprite.clearTint?.();
  sprite.setTintMode?.(Phaser.TintModes.MULTIPLY);
}

/**
 * Main Phaser 4 Infinite Supermarket Arena scene for Midnight Markdown.
 * Streams 3x3 deterministic 640px supermarket chunks seamlessly without world bounds,
 * drives continuous combat, intro blackout choreography, flashlight lighting,
 * pause-in-place slot drafts, milestone mini-bosses, and floor portals.
 */
export class ArenaScene extends Phaser.Scene {
  constructor(opts = {}) {
    super({ key: 'ArenaScene' });
    this._initialBus = opts?.bus || null;
    this._initialRunState = opts?.runState || null;

    this.bus = null;
    this.runState = null;
    this.sfx = new SfxManager(false);
    this.bgm = new BgmManager(false);
    this.sfxMuted = false;
    this.bgmMuted = false;

    this.combatActive = false;
    this.isPaused = false;
    this.pausedFromPhase = null;
    this.introActive = false;
    this.introElapsedMs = 0;
    this._introOutageTriggered = false;
    this._introFlashlightTriggered = false;
    this._introEnemiesSpawned = false;
    this._introFootstepAccumMs = 0;
    this._introSpeechText = null;

    this.darknessAlpha = 0;
    this.flashlightOn = false;
    this.aimAngle = 0;
    this._aimMode = 'keyboard';
    this.lightFlashes = [];
    this.lightPhaseSec = 0;
    this.darknessCanvasTex = null;
    this.darknessOverlay = null;
    this.lightTintCanvasTex = null;
    this.lightTintOverlay = null;
    this.eyeGlowGraphics = null;

    this.floorId = 'main_market';
    this.floorNumber = 1;
    this.runSeed = 2026;
    this.floorSeed = 2026;
    this.combatTimeElapsed = 0;
    this.waveNumber = 1;
    this.waveTimeRemaining = 0;

    this.tickEmitAccumMs = 0;
    this.spawnTimerMs = 450;
    this.invulnTimerMs = 0;
    this.playerHitFlashMs = 0;
    this.playerChillMs = 0;
    this.footstepAccumMs = 180;
    this.cartThrustMs = 0;
    this.mopSpinMs = 0;
    this.mopSpinBaseAngle = 0;
    this.shelfThudCooldownMs = 0;
    this.clearancePulseAccumMs = 0;
    this._regenAccum = 0;

    this.bossesSpawned = 0;
    this.activeBoss = null;
    this.portalTimerSec = PORTAL_CONFIG.firstSpawnSec;
    this.activePortal = null;

    this.facingAngle = 0;
    this.seenSodaAlert = false;
    this.seenFrozenAlert = false;
    this.dominoHitsTotal = 0;
    this.burstVolleysTotal = 0;

    this.playerChunk = { cx: 0, cy: 0 };
    this.loadedChunks = new Map();
    this._activeObstacles = [];

    this.weaponCooldowns = {
      cart: 0,
      pricing_gun: 0,
      mop_spinner: 0,
      barcode_laser: 0,
      can_launcher: 0,
    };
    this.weaponMountSprites = new Map();
    this.pendingBursts = [];
    this.pendingClusterBombs = [];
    this.activePuddles = [];
    this.activeArcCues = [];
    this.activeBeamCues = [];
    this.activeRingCues = [];
    this.fxParticles = [];
    this.floorDecals = [];
    this.floatingTexts = [];
    this._unsubscribers = [];
    this._domUnlockHandler = null;

    this.playerStats = {
      hp: PLAYER_BASE_STATS.maxHp,
      maxHp: PLAYER_BASE_STATS.maxHp,
      moveSpeed: PLAYER_BASE_STATS.moveSpeed,
      damageMultiplier: 1,
      cooldownMultiplier: 1,
      knockbackMultiplier: 1,
      hpRegenPerSec: 0,
      clearanceShockwaveStacks: 0,
      weapons: [{ id: 'cart', tier: 1, rarity: 'common' }],
    };
  }

  init(data = {}) {
    this.bus =
      data?.bus ||
      this._initialBus ||
      this.sys?.settings?.data?.bus ||
      this.registry?.get('bus') ||
      null;
    this.runState =
      data?.runState ||
      this._initialRunState ||
      this.sys?.settings?.data?.runState ||
      this.registry?.get('runState') ||
      null;
  }

  preload() {
    if (!this.load) return;

    for (const asset of AUDIO_ASSETS) {
      if (!this.cache?.audio?.exists?.(asset.key)) {
        this.load.audio(asset.key, asset.url);
      }
    }

    for (const asset of REAL_SPRITE_ASSETS) {
      if (!this.textures?.exists?.(asset.key)) {
        this.load.image(asset.key, asset.url);
      }
    }
  }

  create() {
    if (!this.bus) this.bus = this.registry?.get('bus') || null;
    if (!this.runState) this.runState = this.registry?.get('runState') || null;
    if (this.runState && typeof this.runState.sfxMuted === 'boolean') {
      this.sfxMuted = this.runState.sfxMuted;
      this.sfx.setMuted(this.sfxMuted);
    }
    if (this.runState && typeof this.runState.sfxVolume === 'number') {
      this.sfx.setVolume(this.runState.sfxVolume);
    }
    if (this.runState && typeof this.runState.bgmMuted === 'boolean') {
      this.bgmMuted = this.runState.bgmMuted;
      this.bgm.setMuted(this.bgmMuted);
    }
    if (this.runState && typeof this.runState.bgmVolume === 'number') {
      this.bgm.setVolume(this.runState.bgmVolume);
    }

    ensureTextures(this);
    this.sfx.attachScene(this);
    this.bgm.attachScene(this);
    if (this.sound?.context) {
      this.bgm.setContext(this.sound.context);
    }
    this.bgm.setMode('menu');

    // Static obstacle group (streamed per active 3x3 chunk window) and dynamic combat groups
    this.obstaclesGroup = this.physics.add.staticGroup();
    this.shelfGroup = this.obstaclesGroup;
    this.enemies = this.physics.add.group();
    this.bossGroup = this.physics.add.group();
    this.projectiles = this.physics.add.group();
    this.bossProjectiles = this.physics.add.group();

    // Graphics overlays (all delta-driven, no setTimeout)
    this.shadowGraphics = this.add.graphics().setDepth(11);
    this.telegraphGraphics = this.add.graphics().setDepth(12);
    this.bumperGraphics = this.add.graphics().setDepth(14);
    this.cueGraphics = this.add.graphics().setDepth(18);
    this.portalGraphics = this.add.graphics().setDepth(22);

    // Dynamic Darkness + Raycasted Flashlight + Volumetric Colored Light CanvasTextures
    if (this.textures?.exists?.('flashlight_mask')) {
      this.textures.remove('flashlight_mask');
    }
    if (this.textures?.exists?.('flashlight_tint')) {
      this.textures.remove('flashlight_tint');
    }
    this.darknessCanvasTex =
      typeof this.textures?.createCanvas === 'function'
        ? this.textures.createCanvas('flashlight_mask', FLASHLIGHT_MASK_W, FLASHLIGHT_MASK_H)
        : null;
    if (this.darknessCanvasTex) {
      this.darknessOverlay = this.add
        .image(VIEWPORT_CONFIG.width / 2, VIEWPORT_CONFIG.height / 2, 'flashlight_mask')
        .setDisplaySize(VIEWPORT_CONFIG.width, VIEWPORT_CONFIG.height)
        .setScrollFactor(0)
        .setDepth(35)
        .setVisible(false);
    } else {
      this.darknessOverlay = null;
    }

    this.lightTintCanvasTex =
      typeof this.textures?.createCanvas === 'function'
        ? this.textures.createCanvas('flashlight_tint', FLASHLIGHT_MASK_W, FLASHLIGHT_MASK_H)
        : null;
    if (this.lightTintCanvasTex) {
      this.lightTintOverlay = this.add
        .image(VIEWPORT_CONFIG.width / 2, VIEWPORT_CONFIG.height / 2, 'flashlight_tint')
        .setDisplaySize(VIEWPORT_CONFIG.width, VIEWPORT_CONFIG.height)
        .setScrollFactor(0)
        .setDepth(35.5)
        .setVisible(false);
      this.lightTintOverlay.setBlendMode?.(Phaser.BlendModes.ADD);
    } else {
      this.lightTintOverlay = null;
    }

    this.eyeGlowGraphics = this.add.graphics().setDepth(36);

    // Mounted Shopping Cart sprite + Player clerk sprite centered at chunk (0, 0) open plaza (320, 320)
    this.cartSprite = this.add
      .image(SPAWN_PLAZA_CENTER.x, SPAWN_PLAZA_CENTER.y, 'weapon_shopping_cart')
      .setDepth(14)
      .setVisible(false);

    this.player = this.physics.add
      .sprite(SPAWN_PLAZA_CENTER.x, SPAWN_PLAZA_CENTER.y, 'clerk_cart')
      .setDepth(15);
    this._syncPlayerVisuals();

    // Infinite-world collisions & overlaps (no world bounds!)
    this.physics.add.collider(this.player, this.obstaclesGroup);
    this.physics.add.collider(this.enemies, this.obstaclesGroup, this._onEnemyHitObstacle, null, this);
    this.physics.add.collider(this.bossGroup, this.obstaclesGroup, this._onBossHitObstacle, null, this);
    this.physics.add.collider(this.projectiles, this.obstaclesGroup, this._onProjectileHitObstacle, null, this);
    this.physics.add.collider(this.bossProjectiles, this.obstaclesGroup, this._onBossProjectileHitObstacle, null, this);
    this.physics.add.overlap(this.projectiles, this.enemies, this._onProjectileHitEnemy, null, this);
    this.physics.add.overlap(this.projectiles, this.bossGroup, this._onProjectileHitBoss, null, this);
    this.physics.add.overlap(this.player, this.enemies, this._onEnemyTouchPlayer, null, this);
    this.physics.add.overlap(this.player, this.bossGroup, this._onBossTouchPlayer, null, this);
    this.physics.add.overlap(this.player, this.bossProjectiles, this._onBossProjectileHitPlayer, null, this);

    // Keyboard controls (WASD + Arrows) & Intro Skip (SPACE/ENTER)
    if (this.input?.keyboard) {
      const KeyCodes = Phaser.Input.Keyboard.KeyCodes;
      this.keys = this.input.keyboard.addKeys({
        up: KeyCodes.UP,
        down: KeyCodes.DOWN,
        left: KeyCodes.LEFT,
        right: KeyCodes.RIGHT,
        w: KeyCodes.W,
        a: KeyCodes.A,
        s: KeyCodes.S,
        d: KeyCodes.D,
      });
      this.input.keyboard.on?.('keydown', () => this.unlockAudio());
      this.input.keyboard.on?.('keydown-SPACE', () => {
        if (this.introActive && !this.isPaused) this._completeIntro(true);
      });
      this.input.keyboard.on?.('keydown-ENTER', () => {
        if (this.introActive && !this.isPaused) this._completeIntro(true);
      });
    } else {
      this.keys = null;
    }

    if (this.input) {
      this.input.on?.('pointerdown', () => this.unlockAudio());
      this.input.on?.('pointermove', (pointer) => this._onPointerMove(pointer));
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      this._domUnlockHandler = () => {
        this.unlockAudio();
      };
      window.addEventListener('pointerdown', this._domUnlockHandler, { passive: true });
      window.addEventListener('keydown', this._domUnlockHandler, { passive: true });
    }

    this._subscribeBus();
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this._onPostUpdate, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this._onSceneTeardown());
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this._onSceneTeardown());

    // Stream live bright supermarket chunks behind Title Screen immediately
    this._rebuildWorldAtSpawn('main_market', 1, 2026);
    this._setPreviewCamera(true);
    this.combatActive = false;
    this.darknessAlpha = 0;
    this.flashlightOn = false;
    this._renderDarknessOverlay();
    this._renderEnemyEyeGlows();
    this.physics.world.pause();
  }

  /**
   * Safely unlocks Phaser SoundManager + Web Audio BGM on user interaction.
   */
  unlockAudio() {
    try {
      if (this.sound?.locked && typeof this.sound.unlock === 'function') {
        this.sound.unlock();
      }
      const ctx = this.sound?.context;
      if (ctx) {
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          ctx.resume().catch(() => {});
        }
        this.bgm.setContext(ctx);
      }
      this.bgm.unlock();
    } catch {
      // Ignore under headless / mocked environments
    }
  }

  _onPointerMove(pointer) {
    if (!pointer || this.introActive || !this.combatActive || !this.player) return;
    this._aimMode = 'mouse';
    const targetAngle = this._computePointerAimAngle(pointer);
    if (Number.isFinite(targetAngle)) {
      this.aimAngle = targetAngle;
    }
  }

  _computePointerAimAngle(pointer) {
    if (!pointer || !this.player) return this.aimAngle;
    const cam = this.cameras?.main;
    if (cam && typeof cam.getWorldPoint === 'function') {
      const worldPt = cam.getWorldPoint(pointer.x, pointer.y);
      if (worldPt && Number.isFinite(worldPt.x) && Number.isFinite(worldPt.y)) {
        return Math.atan2(worldPt.y - this.player.y, worldPt.x - this.player.x);
      }
    }
    if (Number.isFinite(pointer.worldX) && Number.isFinite(pointer.worldY)) {
      return Math.atan2(pointer.worldY - this.player.y, pointer.worldX - this.player.x);
    }
    return this.aimAngle;
  }

  _onSceneTeardown() {
    this.events.off(Phaser.Scenes.Events.POST_UPDATE, this._onPostUpdate, this);
    if (this._domUnlockHandler && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('pointerdown', this._domUnlockHandler);
      window.removeEventListener('keydown', this._domUnlockHandler);
      this._domUnlockHandler = null;
    }
    this.sfx.setAmbientActive(false);
    this.sfx.detachScene();
    this.bgm.destroy();
    this._destroyIntroSpeech();
    this._clearCombatEntities();
    for (const spr of this.weaponMountSprites.values()) {
      spr?.destroy?.();
    }
    this.weaponMountSprites.clear();
    if (this.textures?.exists?.('flashlight_mask')) {
      this.textures.remove('flashlight_mask');
    }
    if (this.textures?.exists?.('flashlight_tint')) {
      this.textures.remove('flashlight_tint');
    }
    this._cleanupListeners();
    this._clearAllChunks();
  }

  _onPostUpdate() {
    if (!this.combatActive && !this.introActive) return;
    if (this.player) {
      this._resolveShelfOverlaps(this.player, PLAYER_BASE_STATS.radius);
    }
    for (const enemy of this._getLivingEnemies()) {
      this._resolveShelfOverlaps(enemy, enemy.radius);
    }
    if (this.activeBoss?.active && !this.activeBoss.isDead) {
      this._resolveShelfOverlaps(this.activeBoss, this.activeBoss.radius);
    }
    this._renderShadows();
    this._updateWeaponMounts(0);
    this._renderBumperIndicator();
  }

  _syncCameraBackground() {
    const floorCfg = STORE_FLOORS[this.floorId] || STORE_FLOORS.main_market;
    this.cameras?.main?.setBackgroundColor?.(floorCfg.floorBase);
  }

  _setPreviewCamera(instant = false) {
    const cam = this.cameras?.main;
    if (!cam) return;
    this._syncCameraBackground();
    cam.stopFollow?.();
    cam.centerOn?.(this.player?.x ?? SPAWN_PLAZA_CENTER.x, this.player?.y ?? SPAWN_PLAZA_CENTER.y);
    if (instant || !cam.zoomTo) {
      cam.setZoom?.(CAMERA_CONFIG.previewZoom);
    } else {
      cam.zoomTo(CAMERA_CONFIG.previewZoom, 240, 'Sine.easeOut', true);
    }
  }

  _setCombatCamera() {
    const cam = this.cameras?.main;
    if (!cam) return;
    this._syncCameraBackground();
    if (this.player) {
      cam.centerOn?.(this.player.x, this.player.y);
      cam.startFollow?.(
        this.player,
        false,
        CAMERA_CONFIG.followLerp,
        CAMERA_CONFIG.followLerp
      );
    }
    if (cam.zoomTo) {
      cam.zoomTo(CAMERA_CONFIG.combatZoom, 260, 'Sine.easeOut', true);
    } else {
      cam.setZoom?.(CAMERA_CONFIG.combatZoom);
    }
  }

  // --- Infinite 3x3 Chunk Streaming ---

  _clearAllChunks() {
    for (const entry of this.loadedChunks.values()) {
      this._destroyChunkEntry(entry);
    }
    this.loadedChunks.clear();
    this._activeObstacles = [];
    this.obstaclesGroup?.refresh?.();
  }

  _destroyChunkEntry(entry) {
    if (!entry) return;
    entry.floorSprite?.destroy?.();
    for (const spr of entry.accentSprites || []) spr.destroy?.();
    for (const spr of entry.lightSprites || []) spr.destroy?.();
    for (const spr of entry.shadowRects || []) spr.destroy?.();
    for (const spr of entry.decorLabels || []) spr.destroy?.();
    for (const obs of entry.obstacleSprites || []) {
      if (typeof this.obstaclesGroup?.remove === 'function') {
        this.obstaclesGroup.remove(obs, true, true);
      } else {
        obs.destroy?.();
      }
    }
  }

  _createChunkVisuals(chunk) {
    const floorCfg = STORE_FLOORS[this.floorId] || STORE_FLOORS.main_market;
    const floorTexKey = this.textures?.exists?.(`floor_${this.floorId}`)
      ? `floor_${this.floorId}`
      : 'floor_tile';

    const centerX = chunk.worldX + chunk.chunkPx / 2;
    const centerY = chunk.worldY + chunk.chunkPx / 2;
    const floorSprite = this.add
      .tileSprite(centerX, centerY, chunk.chunkPx, chunk.chunkPx, floorTexKey)
      .setDepth(0);

    // Subtle walkable floor accents
    const accentSprites = [];
    const stripeTint = hexToInt(floorCfg.aisleStripe, 0xdc2626);
    for (const accent of chunk.floorAccents || []) {
      const texKey =
        accent.type === 'caution_mat'
          ? 'accent_caution_mat'
          : accent.type === 'checkout_lane'
            ? 'accent_checkout_lane'
            : 'accent_aisle_stripe';
      const dec = this.add.image(accent.worldX, accent.worldY, texKey).setDepth(1);
      if (accent.type === 'aisle_stripe') {
        dec.setTint(stripeTint);
        dec.setAlpha(0.55);
        if (accent.orientation === 'vertical') {
          dec.setRotation(Math.PI / 2);
        }
      } else {
        dec.setAlpha(0.75);
      }
      accentSprites.push(dec);
    }

    // Soft bright overhead fluorescent pools per chunk
    const lightSprites = [];
    for (const [lx, ly] of [
      [chunk.worldX + 160, chunk.worldY + 160],
      [chunk.worldX + 480, chunk.worldY + 160],
      [chunk.worldX + 160, chunk.worldY + 480],
      [chunk.worldX + 480, chunk.worldY + 480],
    ]) {
      const pool = this.add.image(lx, ly, 'fx_light').setDepth(2).setAlpha(0.05);
      const scale = 300 / (pool.width || 512);
      pool.setScale(scale);
      pool.setBlendMode?.(Phaser.BlendModes.ADD);
      lightSprites.push(pool);
    }

    // Obstacle fixtures + subtle drop shadows + department tags
    const shadowRects = [];
    const obstacleSprites = [];
    const decorLabels = [];

    for (const obs of chunk.obstacles) {
      const cx = obs.x + obs.width / 2;
      const cy = obs.y + obs.height / 2;

      if (typeof this.add.rectangle === 'function') {
        const shadow = this.add
          .rectangle(cx + 4, cy + 5, obs.width + 2, obs.height + 2, 0x0f172a, 0.16)
          .setDepth(5);
        shadowRects.push(shadow);
      }

      const rack = this.add
        .tileSprite(cx, cy, obs.width, obs.height, obs.textureKey || 'shelf_dry')
        .setDepth(6);
      this.obstaclesGroup.add(rack);
      rack.body?.updateFromGameObject?.();
      obstacleSprites.push(rack);

      if (obs.wCols >= 2 && obs.hRows >= 2) {
        const label = this.add
          .text(cx, cy, obs.department, {
            fontFamily: 'system-ui, -apple-system, sans-serif',
            fontSize: '9px',
            fontStyle: 'bold',
            color: '#f8fafc',
            backgroundColor: 'rgba(15, 23, 42, 0.78)',
            padding: { x: 4, y: 2 },
          })
          .setOrigin(0.5)
          .setDepth(7)
          .setAlpha(0.9);
        decorLabels.push(label);
      }
    }

    // Atmospheric emergency exit & aisle ceiling lights per chunk (raycasted during blackout)
    const accentRgb =
      this.floorId === 'cold_storage'
        ? [56, 189, 248]
        : this.floorId === 'stockroom'
          ? [245, 158, 11]
          : this.floorId === 'deli_bakery'
            ? [251, 113, 133]
            : [239, 68, 68];

    const emergencyLights = [
      {
        x: chunk.worldX + 320,
        y: chunk.worldY + 38,
        rgb: [239, 68, 68],
        radius: 175,
        phase: (chunk.cx * 1.7 + chunk.cy * 2.3) % (Math.PI * 2),
      },
      {
        x: chunk.worldX + 38,
        y: chunk.worldY + 320,
        rgb: accentRgb,
        radius: 165,
        phase: (chunk.cx * 2.9 + chunk.cy * 1.1) % (Math.PI * 2),
      },
    ];

    return {
      cx: chunk.cx,
      cy: chunk.cy,
      key: chunk.key,
      chunk,
      floorSprite,
      accentSprites,
      lightSprites,
      shadowRects,
      obstacleSprites,
      decorLabels,
      emergencyLights,
    };
  }

  _updateChunkStreaming(force = false) {
    const px = this.player?.x ?? SPAWN_PLAZA_CENTER.x;
    const py = this.player?.y ?? SPAWN_PLAZA_CENTER.y;
    const { cx: pcx, cy: pcy } = worldToChunk(px, py);

    if (!force && this.playerChunk.cx === pcx && this.playerChunk.cy === pcy && this.loadedChunks.size > 0) {
      return false;
    }

    this.playerChunk = { cx: pcx, cy: pcy };
    const radius = CHUNK_CONFIG.activeRadius;
    let changed = false;

    // 1. Unload out-of-range chunks
    for (const [key, entry] of [...this.loadedChunks.entries()]) {
      if (Math.abs(entry.cx - pcx) > radius || Math.abs(entry.cy - pcy) > radius) {
        this._destroyChunkEntry(entry);
        this.loadedChunks.delete(key);
        changed = true;
      }
    }

    // 2. Load missing chunks inside 3x3 window
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const cx = pcx + dx;
        const cy = pcy + dy;
        const key = chunkKey(cx, cy);
        if (this.loadedChunks.has(key)) continue;

        const chunk = generateChunk(this.floorSeed, this.floorId, cx, cy);
        const entry = this._createChunkVisuals(chunk);
        this.loadedChunks.set(key, entry);
        changed = true;
      }
    }

    if (changed) {
      this._activeObstacles = [];
      for (const entry of this.loadedChunks.values()) {
        for (const obs of entry.chunk.obstacles) {
          this._activeObstacles.push(obs);
        }
      }
      this.obstaclesGroup?.refresh?.();
    }

    return changed;
  }

  _rebuildWorldAtSpawn(floorId, floorNumber, seed) {
    this._clearAllChunks();
    this.floorId = STORE_FLOORS[floorId] ? floorId : 'main_market';
    this.floorNumber = Math.max(1, Number(floorNumber) || 1);
    this.floorSeed = seed ?? ((this.runSeed + (this.floorNumber - 1) * 131071) >>> 0 || 1);
    this._resetPlayerToSpawn();
    this._updateChunkStreaming(true);
    this._syncCameraBackground();
  }

  _getActiveObstacles() {
    return this._activeObstacles;
  }

  // --- EventBus Lifecycle ---

  _subscribeBus() {
    this._cleanupListeners();
    if (!this.bus) return;

    const bind = (event, handler) => {
      const unsub = this.bus.on(event, handler);
      this._unsubscribers.push(unsub);
    };

    bind(EVENTS.START_NEW_RUN, (payload) => this._handleStartNewRun(payload));
    bind(EVENTS.INTRO_SKIP_REQUESTED, () => {
      if (this.introActive) this._completeIntro(true);
    });
    bind(EVENTS.START_WAVE, (payload) => this._handleStartWave(payload));
    bind(EVENTS.DRAFT_OPENED, () => this._handleDraftOpened());
    bind(EVENTS.DRAFT_RESOLVED, (payload) => this._handleDraftResolved(payload));
    bind(EVENTS.SHOP_OPENED, () => this._handlePauseState());
    bind(EVENTS.RUN_PAUSED, (payload) => this._handleRunPaused(payload));
    bind(EVENTS.RUN_RESUMED, (payload) => this._handleRunResumed(payload));
    bind(EVENTS.RUN_ENDED, (payload) => this._handleRunEnded(payload));
    bind(EVENTS.RESET_TO_TITLE, () => this._handleResetToTitle());
    bind(EVENTS.PLAYER_STATS_UPDATED, (payload) => this._handlePlayerStatsUpdated(payload));
    bind(EVENTS.SFX_TOGGLE, (payload) => this._handleSfxToggle(payload));
    bind(EVENTS.BGM_TOGGLE, (payload) => this._handleBgmToggle(payload));
    bind(EVENTS.SFX_VOLUME_CHANGED, (payload) => this._handleSfxVolumeChanged(payload));
    bind(EVENTS.BGM_VOLUME_CHANGED, (payload) => this._handleBgmVolumeChanged(payload));
    bind(EVENTS.UI_SFX, (payload) => {
      this.unlockAudio();
      this.sfx.playUi(payload?.kind);
    });
  }

  _cleanupListeners() {
    for (const unsub of this._unsubscribers) {
      if (typeof unsub === 'function') unsub();
    }
    this._unsubscribers = [];
  }

  _clearCombatEntities() {
    if (this.enemies) {
      for (const e of [...this.enemies.getChildren()]) {
        e.destroy();
      }
      this.enemies.clear(true, true);
    }
    if (this.bossGroup) {
      for (const b of [...this.bossGroup.getChildren()]) {
        b.destroy();
      }
      this.bossGroup.clear(true, true);
    }
    this.activeBoss = null;

    if (this.projectiles) {
      for (const p of [...this.projectiles.getChildren()]) {
        p.destroy();
      }
      this.projectiles.clear(true, true);
    }
    if (this.bossProjectiles) {
      for (const bp of [...this.bossProjectiles.getChildren()]) {
        bp.destroy();
      }
      this.bossProjectiles.clear(true, true);
    }

    this._despawnPortal();

    this.pendingBursts = [];
    for (const cb of this.pendingClusterBombs) {
      cb.sprite?.destroy?.();
    }
    this.pendingClusterBombs = [];
    for (const puddle of this.activePuddles) {
      puddle.sprite?.destroy?.();
    }
    this.activePuddles = [];
    this.activeArcCues = [];
    this.activeBeamCues = [];
    this.activeRingCues = [];
    this.lightFlashes = [];
    this.cartThrustMs = 0;
    this.mopSpinMs = 0;
    this.footstepAccumMs = 180;
    this.shelfThudCooldownMs = 0;
    this.playerChillMs = 0;

    for (const pt of this.fxParticles) {
      pt.sprite?.destroy?.();
    }
    this.fxParticles = [];

    for (const decal of this.floorDecals) {
      decal.sprite?.destroy?.();
    }
    this.floorDecals = [];

    for (const ft of this.floatingTexts) {
      ft.text?.destroy?.();
    }
    this.floatingTexts = [];

    this.telegraphGraphics?.clear();
    this.cueGraphics?.clear();
    this.portalGraphics?.clear();
    this.eyeGlowGraphics?.clear();
  }

  _resolveClerkTextureKey() {
    const weapons = this.playerStats?.weapons || [];
    const gunWeapon = weapons.find((w) => w.id === 'pricing_gun');
    if (gunWeapon) {
      return gunWeapon.tier >= 2 ? 'clerk_rapid' : 'clerk_gun';
    }
    return 'clerk_cart';
  }

  _syncPlayerVisuals() {
    if (!this.player) return;

    const desiredKey = this._resolveClerkTextureKey();
    if (this.player.texture?.key !== desiredKey && this.textures?.exists?.(desiredKey)) {
      this.player.setTexture(desiredKey);
    }

    const texW = this.player.width || 35;
    const texH = this.player.height || 43;
    const scale = 32 / texH;
    this.player.setScale(scale);

    // Keep rotation pivot centered on the clerk's torso even when gun barrel extends right
    const originX = texW > 40 ? 17.5 / texW : 0.5;
    this.player.setOrigin(originX, 0.5);
    this.player.setFlipX(false);
    this.player.setRotation(this.facingAngle);

    if (this.player.body) {
      const unscaledR = (PLAYER_BASE_STATS.radius + 0.001) / scale;
      this.player.body.setCircle(
        unscaledR,
        this.player.displayOriginX - unscaledR,
        this.player.displayOriginY - unscaledR
      );
      this.player.body.updateFromGameObject?.();
    }

    this._updateWeaponMounts(0);
  }

  _updateWeaponMounts(deltaMs = 0) {
    this._updateCartVisual(deltaMs);
    if (!this.player) return;

    if (deltaMs > 0 && this.mopSpinMs > 0) {
      this.mopSpinMs = Math.max(0, this.mopSpinMs - deltaMs);
    }

    const mountConfigs = {
      mop_spinner: { tex: 'weapon_mop', sideOffset: -Math.PI * 0.68, dist: 19, size: 28 },
      barcode_laser: { tex: 'weapon_barcode_laser', sideOffset: Math.PI * 0.42, dist: 17, size: 22 },
      can_launcher: { tex: 'weapon_can_launcher', sideOffset: -Math.PI * 0.42, dist: 19, size: 25 },
    };

    const equippedMap = new Map();
    for (const w of this.playerStats.weapons) {
      if (mountConfigs[w.id]) equippedMap.set(w.id, w);
    }

    // Hide mounts that are no longer equipped
    for (const [id, spr] of this.weaponMountSprites.entries()) {
      if (!equippedMap.has(id)) {
        spr.setVisible(false);
      }
    }

    for (const [id, weapon] of equippedMap.entries()) {
      const cfg = mountConfigs[id];
      let spr = this.weaponMountSprites.get(id);
      if (!spr) {
        const texKey = this.textures?.exists?.(cfg.tex) ? cfg.tex : 'weapon_pricing_gun';
        spr = this.add.image(this.player.x, this.player.y, texKey).setDepth(16);
        this.weaponMountSprites.set(id, spr);
      }
      spr.setVisible(true);

      const scale = cfg.size / (spr.width || 96);
      spr.setScale(scale);

      if (id === 'mop_spinner' && this.mopSpinMs > 0) {
        const spinProg = 1 - this.mopSpinMs / 240;
        const ang = this.mopSpinBaseAngle + spinProg * Math.PI * 2;
        spr.setPosition(this.player.x + Math.cos(ang) * 28, this.player.y + Math.sin(ang) * 28);
        spr.setRotation(ang + Math.PI * 0.25);
      } else {
        const baseAngle = id === 'barcode_laser' ? this.aimAngle : this.facingAngle;
        const mountAngle = baseAngle + cfg.sideOffset;
        spr.setPosition(
          this.player.x + Math.cos(mountAngle) * cfg.dist,
          this.player.y + Math.sin(mountAngle) * cfg.dist
        );
        spr.setRotation(id === 'mop_spinner' ? mountAngle : baseAngle);
      }

      if (weapon.tier >= 2) {
        spr.setTint(0xfde68a);
        spr.setTintMode?.(Phaser.TintModes.MULTIPLY);
      } else {
        clearSpriteTint(spr);
      }
    }
  }

  _updateCartVisual(deltaMs = 0) {
    if (!this.cartSprite || !this.player) return;

    const cartWeapon = this.playerStats.weapons.find((w) => w.id === 'cart');
    if (!cartWeapon) {
      this.cartSprite.setVisible(false);
      return;
    }

    this.cartSprite.setVisible(true);
    const isTier2 = cartWeapon.tier >= 2;

    if (deltaMs > 0 && this.cartThrustMs > 0) {
      this.cartThrustMs = Math.max(0, this.cartThrustMs - deltaMs);
    }
    const thrustRatio = Math.max(0, Math.min(1, this.cartThrustMs / 180));
    const dist = 22 + thrustRatio * 12;

    this.cartSprite.setPosition(
      this.player.x + Math.cos(this.facingAngle) * dist,
      this.player.y + Math.sin(this.facingAngle) * dist
    );
    this.cartSprite.setRotation(this.facingAngle);

    const targetSize = isTier2 ? 43 : 40;
    const baseScale = targetSize / (this.cartSprite.width || 96);
    this.cartSprite.setScale(baseScale * (1 + thrustRatio * 0.14));

    if (isTier2) {
      this.cartSprite.setTint(0xfbbf24);
      this.cartSprite.setTintMode?.(Phaser.TintModes.MULTIPLY);
    } else {
      clearSpriteTint(this.cartSprite);
    }
  }

  _resetPlayerToSpawn() {
    if (!this.player) return;
    const { x, y } = SPAWN_PLAZA_CENTER;
    this.facingAngle = 0;
    this.aimAngle = 0;
    this.player.setPosition(x, y);
    this.player.setVelocity(0, 0);
    this._syncPlayerVisuals();
    if (this.player.body) {
      this.player.body.reset(x, y);
      this.player.body.updateFromGameObject?.();
      this.player.body.prev?.copy?.(this.player.body.position);
      this.player.body.prevFrame?.copy?.(this.player.body.position);
      this.player.body.autoFrame?.copy?.(this.player.body.position);
    }
    this.player.setAlpha(1);
    clearSpriteTint(this.player);
    this._updateWeaponMounts(0);
    this._renderShadows();
  }

  _extractPlayerStats(source) {
    const fallbackStats =
      this.runState?.getPlayerCombatStats?.() ||
      this.runState?.getSnapshot?.() ||
      this.runState?.state ||
      null;

    const candidate = source?.playerState || source || fallbackStats || {};
    const skills = candidate.skills || candidate.buffs || {};

    const maxHp = Number(candidate.maxHp ?? this.playerStats.maxHp ?? PLAYER_BASE_STATS.maxHp);
    const hp = Number(candidate.hp ?? this.playerStats.hp ?? maxHp);
    const moveSpeed = Number(candidate.moveSpeed ?? this.playerStats.moveSpeed ?? PLAYER_BASE_STATS.moveSpeed);
    const weapons = Array.isArray(candidate.weapons) && candidate.weapons.length > 0
      ? candidate.weapons.slice(0, MAX_WEAPONS).map((w) => ({
          id: w.id,
          tier: Number(w.tier || 1),
          rarity: w.rarity || 'common',
        }))
      : this.playerStats.weapons;

    const damageMultiplier = Number(
      candidate.damageMultiplier ??
        (1 + (Number(skills.barcode_overclock) || 0) * SKILLS.barcode_overclock.damageMultPerStack)
    );
    const cooldownMultiplier = Number(
      candidate.cooldownMultiplier ??
        Math.pow(SKILLS.overtime_espresso.cooldownMultPerStack, Number(skills.overtime_espresso) || 0)
    );
    const knockbackMultiplier = Number(
      candidate.knockbackMultiplier ??
        (1 + (Number(skills.heavy_bumper) || 0) * SKILLS.heavy_bumper.knockbackMultPerStack)
    );
    const clearanceShockwaveStacks = Number(
      candidate.clearanceShockwaveStacks ??
        candidate.clearancePulseStacks ??
        skills.clearance_shockwave ??
        this.playerStats.clearanceShockwaveStacks ??
        0
    );

    const hpRegenPerSec = Number(
      candidate.hpRegenPerSec ?? this.playerStats.hpRegenPerSec ?? 0
    );

    return {
      hp: Math.min(maxHp, Math.max(0, hp)),
      maxHp,
      moveSpeed,
      damageMultiplier: Number.isFinite(damageMultiplier) && damageMultiplier > 0 ? damageMultiplier : 1,
      cooldownMultiplier: Number.isFinite(cooldownMultiplier) && cooldownMultiplier > 0 ? cooldownMultiplier : 1,
      knockbackMultiplier: Number.isFinite(knockbackMultiplier) && knockbackMultiplier > 0 ? knockbackMultiplier : 1,
      hpRegenPerSec: Number.isFinite(hpRegenPerSec) && hpRegenPerSec > 0 ? hpRegenPerSec : 0,
      clearanceShockwaveStacks: Math.max(0, clearanceShockwaveStacks),
      weapons,
    };
  }

  _syncPlayerStats(source) {
    this.playerStats = this._extractPlayerStats(source);
    this._syncPlayerVisuals();
  }

  _handleStartNewRun(payload = {}) {
    this.unlockAudio();
    this._clearCombatEntities();
    this._destroyIntroSpeech();
    this.isPaused = false;
    this.pausedFromPhase = null;
    this._regenAccum = 0;
    this.tweens?.resumeAll?.();
    this.bgm.setDuck(false);

    this.runSeed =
      payload?.seed ??
      ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0 || 1);
    this.floorId = STORE_FLOORS[payload?.floorId] ? payload.floorId : 'main_market';
    this.floorNumber = 1;
    this.floorSeed = this.runSeed;

    this.combatTimeElapsed = 0;
    this.waveNumber = 1;
    this.waveTimeRemaining = 0;
    this.tickEmitAccumMs = 0;
    this.spawnTimerMs = 400;
    this.invulnTimerMs = 0;
    this.playerHitFlashMs = 0;
    this.playerChillMs = 0;
    this.clearancePulseAccumMs = 0;
    this.bossesSpawned = 0;
    this.portalTimerSec = PORTAL_CONFIG.firstSpawnSec;
    this.seenSodaAlert = false;
    this.seenFrozenAlert = false;
    this.dominoHitsTotal = 0;
    this.burstVolleysTotal = 0;
    this._aimMode = 'keyboard';
    this.aimAngle = 0;
    this.weaponCooldowns = {
      cart: 0,
      pricing_gun: 0,
      mop_spinner: 0,
      barcode_laser: 0,
      can_launcher: 0,
    };

    if (payload?.playerState) {
      this._syncPlayerStats(payload.playerState);
    } else if (payload?.starterWeaponId) {
      this._syncPlayerStats({
        ...(this.runState?.getPlayerCombatStats?.() || {}),
        weapons: [{ id: payload.starterWeaponId, tier: 1, rarity: 'common' }],
      });
    } else {
      this._syncPlayerStats(null);
    }

    this._rebuildWorldAtSpawn(this.floorId, 1, this.runSeed);
    this.input?.keyboard?.resetKeys?.();

    // Begin choreographed 5.4s opening blackout intro sequence
    this.introActive = true;
    this.introElapsedMs = 0;
    this._introOutageTriggered = false;
    this._introFlashlightTriggered = false;
    this._introEnemiesSpawned = false;
    this._introFootstepAccumMs = 0;
    this.combatActive = false;
    this.darknessAlpha = 0;
    this.flashlightOn = false;

    if (this.player) {
      this.facingAngle = 0;
      this.aimAngle = 0;
      this.player.setPosition(INTRO_WALK_START.x, INTRO_WALK_START.y);
      this.player.setVelocity(0, 0);
      this.player.setRotation(0);
      this.player.body?.reset?.(INTRO_WALK_START.x, INTRO_WALK_START.y);
      this._resolveShelfOverlaps(this.player, PLAYER_BASE_STATS.radius);
      this._updateWeaponMounts(0);
    }

    this._setCombatCamera();
    this.physics.world.resume();
    this.sfx.setAmbientActive(false);
    this.bgm.setMode('shopping');

    this._setIntroSpeech('Grabbing late-night snacks...');
    this.bus?.emit(EVENTS.INTRO_STARTED, {
      floorId: this.floorId,
      totalDurationMs: INTRO_CONFIG.totalDurationMs,
    });
    this.bus?.emit(EVENTS.ALERT_TOAST, {
      id: 'intro_store_closing',
      title: 'PA ANNOUNCEMENT',
      message: 'Store closing soon — please proceed to Checkout #13',
      tone: 'info',
    });

    const floorCfg = STORE_FLOORS[this.floorId] || STORE_FLOORS.main_market;
    this.bus?.emit(EVENTS.LAYOUT_GENERATED, {
      seed: this.runSeed,
      floorId: this.floorId,
      floorName: floorCfg.name,
      floorNumber: this.floorNumber,
      archetype: this.floorId,
      signature: `${this.runSeed}:${this.floorId}:${this.floorNumber}`,
      loadedChunkCount: this.loadedChunks.size,
      obstacleCount: this._activeObstacles.length,
    });

    this._renderDarknessOverlay();
    this._renderEnemyEyeGlows();
  }

  _handleStartWave(payload = {}) {
    this.unlockAudio();

    // Do not cut off the opening blackout intro when RunState emits START_WAVE right after START_NEW_RUN
    if (this.introActive) {
      if (payload?.playerState) {
        this._syncPlayerStats(payload.playerState);
      }
      if (payload?.waveNumber) {
        this.waveNumber = Number(payload.waveNumber);
      }
      return;
    }

    // Guard against double-reset if intro just completed right now
    if (this.combatActive && this.combatTimeElapsed < 0.05 && this.loadedChunks.size > 0) {
      if (payload?.playerState) {
        this._syncPlayerStats(payload.playerState);
      }
      if (payload?.waveNumber) {
        this.waveNumber = Number(payload.waveNumber);
      }
      this.bgm.setMode(this.activeBoss?.active && !this.activeBoss.isDead ? 'boss' : 'combat');
      return;
    }

    this._syncPlayerStats(payload?.playerState || null);
    if (!this.loadedChunks.size) {
      this._rebuildWorldAtSpawn(this.floorId, this.floorNumber, this.floorSeed);
    }
    this.input?.keyboard?.resetKeys?.();

    this.waveNumber = Number(payload?.waveNumber ?? this.floorNumber);
    this.waveTimeRemaining = Number(payload?.durationSec ?? 0);
    this.combatActive = true;
    this.flashlightOn = true;
    this.darknessAlpha = INTRO_CONFIG.darknessCombatAlpha;

    this._setCombatCamera();
    this.physics.world.resume();
    this.sfx.playWaveStart();
    this.sfx.setAmbientActive(true);
    this.bgm.setMode(this.activeBoss?.active && !this.activeBoss.isDead ? 'boss' : 'combat');
  }

  _freezeMovingBody(obj) {
    if (!obj?.body) return;
    obj._pausedVel = {
      vx: obj.body.velocity?.x ?? 0,
      vy: obj.body.velocity?.y ?? 0,
    };
    obj.setVelocity?.(0, 0);
  }

  _restoreMovingBody(obj) {
    if (!obj?.active) return;
    if (obj._pausedVel) {
      obj.setVelocity?.(obj._pausedVel.vx, obj._pausedVel.vy);
      delete obj._pausedVel;
    }
  }

  _handleDraftOpened() {
    this.combatActive = false;
    this.sfx.setAmbientActive(false);
    this.sfx.playSlotSpin();
    this.physics.world.pause();
    this.input?.keyboard?.resetKeys?.();

    this._freezeMovingBody(this.player);
    this.player?.setVelocity?.(0, 0);

    for (const enemy of this._getLivingEnemies()) {
      this._freezeMovingBody(enemy);
    }
    if (this.activeBoss?.active && !this.activeBoss.isDead) {
      this._freezeMovingBody(this.activeBoss);
    }
    for (const proj of this.projectiles?.getChildren?.() || []) {
      if (proj.active) this._freezeMovingBody(proj);
    }
    for (const bp of this.bossProjectiles?.getChildren?.() || []) {
      if (bp.active) this._freezeMovingBody(bp);
    }
    this._renderShadows();
  }

  _handleDraftResolved(payload = {}) {
    if (payload?.playerState || payload?.weapons || payload?.skills) {
      this._syncPlayerStats(payload);
    } else if (this.runState) {
      this._syncPlayerStats(null);
    }

    for (const enemy of this._getLivingEnemies()) {
      this._restoreMovingBody(enemy);
    }
    if (this.activeBoss?.active && !this.activeBoss.isDead) {
      this._restoreMovingBody(this.activeBoss);
    }
    for (const proj of this.projectiles?.getChildren?.() || []) {
      if (proj.active) this._restoreMovingBody(proj);
    }
    for (const bp of this.bossProjectiles?.getChildren?.() || []) {
      if (bp.active) this._restoreMovingBody(bp);
    }

    this.input?.keyboard?.resetKeys?.();
    this.combatActive = true;
    this.physics.world.resume();
    this.sfx.setAmbientActive(true);
    this.bgm.setMode(this.activeBoss?.active && !this.activeBoss.isDead ? 'boss' : 'combat');
  }

  _handlePauseState() {
    this.combatActive = false;
    this.sfx.setAmbientActive(false);
    this.physics.world.pause();
    this.player?.setVelocity?.(0, 0);
    for (const enemy of this._getLivingEnemies()) {
      enemy.setVelocity?.(0, 0);
    }
    if (this.activeBoss?.active) {
      this.activeBoss.setVelocity?.(0, 0);
    }
    this.input?.keyboard?.resetKeys?.();
    this._renderShadows();
  }

  _handleRunPaused(payload = {}) {
    if (this.isPaused) return;
    this.isPaused = true;
    this.pausedFromPhase = payload?.fromPhase || (this.introActive ? 'intro' : 'combat');
    this.combatActive = false;
    this.sfx.setAmbientActive(false);
    this.physics.world.pause();
    this.tweens?.pauseAll?.();
    this.input?.keyboard?.resetKeys?.();
    this.bgm.setDuck(true);

    this._freezeMovingBody(this.player);
    this.player?.setVelocity?.(0, 0);
    for (const enemy of this._getLivingEnemies()) {
      this._freezeMovingBody(enemy);
    }
    if (this.activeBoss?.active && !this.activeBoss.isDead) {
      this._freezeMovingBody(this.activeBoss);
    }
    for (const proj of this.projectiles?.getChildren?.() || []) {
      if (proj.active) this._freezeMovingBody(proj);
    }
    for (const bp of this.bossProjectiles?.getChildren?.() || []) {
      if (bp.active) this._freezeMovingBody(bp);
    }
    this._renderShadows();
  }

  _handleRunResumed(payload = {}) {
    if (!this.isPaused) return;
    this.isPaused = false;
    const toPhase = payload?.toPhase || this.pausedFromPhase || 'combat';
    this.pausedFromPhase = null;
    this.tweens?.resumeAll?.();
    this.bgm.setDuck(false);
    this.input?.keyboard?.resetKeys?.();

    if (toPhase === 'combat') {
      for (const enemy of this._getLivingEnemies()) {
        this._restoreMovingBody(enemy);
      }
      if (this.activeBoss?.active && !this.activeBoss.isDead) {
        this._restoreMovingBody(this.activeBoss);
      }
      for (const proj of this.projectiles?.getChildren?.() || []) {
        if (proj.active) this._restoreMovingBody(proj);
      }
      for (const bp of this.bossProjectiles?.getChildren?.() || []) {
        if (bp.active) this._restoreMovingBody(bp);
      }
      this._restoreMovingBody(this.player);
      this.combatActive = true;
      this.physics.world.resume();
      this.sfx.setAmbientActive(true);
      this.bgm.setMode(this.activeBoss?.active && !this.activeBoss.isDead ? 'boss' : 'combat');
    } else if (toPhase === 'intro') {
      this.combatActive = false;
      this.physics.world.resume();
    } else {
      this.combatActive = false;
    }
  }

  _handleRunEnded(payload = {}) {
    this.isPaused = false;
    this.pausedFromPhase = null;
    this._regenAccum = 0;
    this.tweens?.resumeAll?.();
    this.bgm.setDuck(false);
    this.introActive = false;
    this._destroyIntroSpeech();
    this._handlePauseState();
    this.darknessAlpha = 0;
    this.flashlightOn = false;
    this._setPreviewCamera(false);
    this.bgm.setMode('gameover');
    if (payload?.outcome === 'gameover') {
      this.sfx.playGameOver();
    }
    this._renderDarknessOverlay();
    this._renderEnemyEyeGlows();
  }

  _handleResetToTitle() {
    this.isPaused = false;
    this.pausedFromPhase = null;
    this._regenAccum = 0;
    this.tweens?.resumeAll?.();
    this.bgm.setDuck(false);
    this.introActive = false;
    this.introElapsedMs = 0;
    this._destroyIntroSpeech();
    this._handlePauseState();
    this._clearCombatEntities();
    this.combatTimeElapsed = 0;
    this.waveTimeRemaining = 0;
    this.bossesSpawned = 0;
    this.portalTimerSec = PORTAL_CONFIG.firstSpawnSec;
    this.seenSodaAlert = false;
    this.seenFrozenAlert = false;
    this.dominoHitsTotal = 0;
    this.burstVolleysTotal = 0;
    this.darknessAlpha = 0;
    this.flashlightOn = false;
    this.aimAngle = 0;
    this._aimMode = 'keyboard';
    this.weaponCooldowns = {
      cart: 0,
      pricing_gun: 0,
      mop_spinner: 0,
      barcode_laser: 0,
      can_launcher: 0,
    };

    this._rebuildWorldAtSpawn('main_market', 1, 2026);
    this._setPreviewCamera(true);
    this.bgm.setMode('menu');
    this._renderDarknessOverlay();
    this._renderEnemyEyeGlows();
  }

  _handlePlayerStatsUpdated(payload) {
    this._syncPlayerStats(payload);
  }

  _handleSfxToggle(payload) {
    if (payload && typeof payload === 'object') {
      if ('muted' in payload) {
        this.sfxMuted = Boolean(payload.muted);
      } else if ('sfxMuted' in payload) {
        this.sfxMuted = Boolean(payload.sfxMuted);
      } else if ('enabled' in payload) {
        this.sfxMuted = !payload.enabled;
      } else {
        this.sfxMuted = !this.sfxMuted;
      }
    } else if (typeof payload === 'boolean') {
      this.sfxMuted = payload;
    } else {
      this.sfxMuted = !this.sfxMuted;
    }
    this.sfx.setMuted(this.sfxMuted);
  }

  _handleBgmToggle(payload) {
    if (payload && typeof payload === 'object') {
      if ('muted' in payload) {
        this.bgmMuted = Boolean(payload.muted);
      } else if ('bgmMuted' in payload) {
        this.bgmMuted = Boolean(payload.bgmMuted);
      } else if ('enabled' in payload) {
        this.bgmMuted = !payload.enabled;
      } else {
        this.bgmMuted = !this.bgmMuted;
      }
    } else if (typeof payload === 'boolean') {
      this.bgmMuted = payload;
    } else {
      this.bgmMuted = !this.bgmMuted;
    }
    this.bgm.setMuted(this.bgmMuted);
    if (!this.bgmMuted) {
      this.unlockAudio();
    }
  }

  _handleSfxVolumeChanged(payload) {
    if (typeof payload?.volume === 'number') {
      this.sfx.setVolume(payload.volume);
    }
  }

  _handleBgmVolumeChanged(payload) {
    if (typeof payload?.volume === 'number') {
      this.bgm.setVolume(payload.volume);
    }
  }

  // --- Intro Sequence Choreography ---

  _setIntroSpeech(message) {
    if (!this.player) return;
    if (!message) {
      if (this._introSpeechText) {
        this._introSpeechText.setVisible(false);
      }
      return;
    }
    if (!this._introSpeechText) {
      this._introSpeechText = this.add
        .text(this.player.x, this.player.y - 34, message, {
          fontFamily: 'system-ui, -apple-system, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#0f172a',
          backgroundColor: '#fef9c3',
          stroke: '#1e293b',
          strokeThickness: 1,
          padding: { x: 8, y: 4 },
        })
        .setOrigin(0.5, 1)
        .setDepth(38);
    }
    this._introSpeechText.setText(message);
    this._introSpeechText.setPosition(this.player.x, this.player.y - 30);
    this._introSpeechText.setVisible(true);
  }

  _destroyIntroSpeech() {
    if (this._introSpeechText) {
      this._introSpeechText.destroy?.();
      this._introSpeechText = null;
    }
  }

  _spawnIntroStarterEnemies() {
    const px = SPAWN_PLAZA_CENTER.x;
    const py = SPAWN_PLAZA_CENTER.y;
    const diff = this._getDifficultyParams();
    const angles = [0.35, 1.65, 2.95, 4.2, 5.45];
    for (let i = 0; i < angles.length; i += 1) {
      const ang = angles[i];
      const dist = 245 + (i % 2) * 45;
      const candX = px + Math.cos(ang) * dist;
      const candY = py + Math.sin(ang) * dist;
      const openPt = findNearestOpenPoint(this.loadedChunks, candX, candY, 18);
      this._spawnEnemy('expired_can', openPt.x, openPt.y, diff);
    }
  }

  _updateIntroSequence(deltaMs) {
    if (!this.introActive || !this.player) return;
    this.introElapsedMs += deltaMs;
    const t = this.introElapsedMs;

    const shoppingEnd = INTRO_CONFIG.shoppingDurationMs; // 2200
    const flickerEnd = shoppingEnd + INTRO_CONFIG.flickerDurationMs; // 3600
    const darkEnd = flickerEnd + INTRO_CONFIG.darkPauseDurationMs; // 4800
    const totalMs = INTRO_CONFIG.totalDurationMs; // 5400

    if (t < shoppingEnd) {
      this.darknessAlpha = 0;
      this.flashlightOn = false;
      const walkMs = 1650;
      if (t < walkMs) {
        const p = Math.min(1, t / walkMs);
        const nx = INTRO_WALK_START.x + (SPAWN_PLAZA_CENTER.x - INTRO_WALK_START.x) * p;
        const ny = INTRO_WALK_START.y;
        this.player.setPosition(nx, ny);
        this.player.body?.reset?.(nx, ny);
        this.facingAngle = 0;
        this.aimAngle = 0;
        this._introFootstepAccumMs += deltaMs;
        if (this._introFootstepAccumMs >= 330) {
          this._introFootstepAccumMs %= 330;
          this.sfx.playFootstep(nx, nx);
        }
      } else {
        this.player.setPosition(SPAWN_PLAZA_CENTER.x, SPAWN_PLAZA_CENTER.y);
        this.player.body?.reset?.(SPAWN_PLAZA_CENTER.x, SPAWN_PLAZA_CENTER.y);
        const turnP = Math.min(1, (t - walkMs) / 360);
        this.facingAngle = -Math.PI * 0.5 * turnP;
        this.aimAngle = this.facingAngle;
      }
      this._setIntroSpeech(t < 1150 ? 'Grabbing late-night snacks...' : 'Ooh, 50% off noodles!');
    } else if (t < flickerEnd) {
      this.player.setPosition(SPAWN_PLAZA_CENTER.x, SPAWN_PLAZA_CENTER.y);
      this.player.body?.reset?.(SPAWN_PLAZA_CENTER.x, SPAWN_PLAZA_CENTER.y);

      if (!this._introOutageTriggered) {
        this._introOutageTriggered = true;
        this.bgm.triggerPowerOutage();
        this.sfx.playPowerOutage();
        this.cameras?.main?.shake?.(260, 0.006);
        this.bus?.emit(EVENTS.ALERT_TOAST, {
          id: 'intro_power_failure',
          title: 'POWER FAILURE',
          message: 'POWER FAILURE — EMERGENCY LOCKDOWN',
          tone: 'danger',
        });
      }

      const ft = t - shoppingEnd;
      if (ft < 160) this.darknessAlpha = 0.65;
      else if (ft < 290) this.darknessAlpha = 0.1;
      else if (ft < 480) this.darknessAlpha = 0.85;
      else if (ft < 610) this.darknessAlpha = 0.15;
      else if (ft < 830) this.darknessAlpha = 0.78;
      else if (ft < 940) this.darknessAlpha = 0.25;
      else this.darknessAlpha = 0.9;

      this.facingAngle = -Math.PI * 0.5 + Math.sin(ft * 0.012) * 0.55;
      this.aimAngle = this.facingAngle;
      this._setIntroSpeech("Wait... why'd the lights go out?!");
    } else if (t < darkEnd) {
      const dtDark = t - flickerEnd;
      const clickAt = 450; // 3600 + 450 = 4050ms
      if (dtDark < clickAt) {
        this.darknessAlpha = 0.88;
        this.flashlightOn = false;
        this._setIntroSpeech('Good thing I carry this...');
      } else {
        if (!this._introFlashlightTriggered) {
          this._introFlashlightTriggered = true;
          this.sfx.playFlashlightClick();
          this.flashlightOn = true;
        }
        const panP = Math.min(1, (dtDark - clickAt) / (darkEnd - flickerEnd - clickAt));
        const sweep = -1.1 + panP * 2.05;
        this.aimAngle = sweep;
        this.facingAngle = sweep;
        this.darknessAlpha = 0.88 + (INTRO_CONFIG.darknessCombatAlpha - 0.88) * panP;
        this._setIntroSpeech('Good thing I carry this...');
      }
    } else if (t < totalMs) {
      if (!this._introEnemiesSpawned) {
        this._introEnemiesSpawned = true;
        this._spawnIntroStarterEnemies();
        this.bgm.setMode('combat');
        this._setIntroSpeech('');
      }
      this.darknessAlpha = INTRO_CONFIG.darknessCombatAlpha;
      this.flashlightOn = true;
      const settleP = Math.min(1, (t - darkEnd) / Math.max(1, totalMs - darkEnd));
      this.aimAngle = 0.95 * (1 - settleP);
      this.facingAngle = this.aimAngle;
    } else {
      this._completeIntro(false);
      return;
    }

    this.player.setRotation(this.facingAngle);
    this._updateChunkStreaming(false);
  }

  _completeIntro(skipped = false) {
    if (!this.introActive) return;
    this.introActive = false;
    this._destroyIntroSpeech();

    if (this.player) {
      if (skipped) {
        this.player.setPosition(SPAWN_PLAZA_CENTER.x, SPAWN_PLAZA_CENTER.y);
        this.player.body?.reset?.(SPAWN_PLAZA_CENTER.x, SPAWN_PLAZA_CENTER.y);
      }
      this.player.setVelocity(0, 0);
      this.facingAngle = 0;
      this.aimAngle = 0;
      this.player.setRotation(0);
      this._resolveShelfOverlaps(this.player, PLAYER_BASE_STATS.radius);
      this._updateWeaponMounts(0);
    }

    this.flashlightOn = true;
    this.darknessAlpha = INTRO_CONFIG.darknessCombatAlpha;

    if (!this._introEnemiesSpawned) {
      this._introEnemiesSpawned = true;
      this._spawnIntroStarterEnemies();
    }

    this.bgm.setMode('combat');
    this.sfx.playWaveStart();
    this.sfx.setAmbientActive(true);
    this.combatActive = true;
    this.physics.world.resume();
    this.input?.keyboard?.resetKeys?.();

    this.bus?.emit(EVENTS.INTRO_COMPLETED, { skipped: Boolean(skipped) });
    this._renderDarknessOverlay();
    this._renderEnemyEyeGlows();
  }

  // --- Main Update Loop ---

  update(_time, delta) {
    if (this.isPaused) return;

    const clampedDeltaMs = Math.min(Math.max(delta || 0, 0), 100);
    this.lightPhaseSec += clampedDeltaMs / 1000;

    if (this.introActive) {
      this._updateIntroSequence(clampedDeltaMs);
    }

    this._updateWeaponMounts(clampedDeltaMs);
    this._renderBumperIndicator();
    this._renderShadows();

    if (!this.combatActive) {
      this._renderDarknessOverlay();
      this._renderEnemyEyeGlows();
      return;
    }

    const deltaMs = clampedDeltaMs;
    const dtSec = deltaMs / 1000;

    this.combatTimeElapsed += dtSec;
    if (this.shelfThudCooldownMs > 0) {
      this.shelfThudCooldownMs = Math.max(0, this.shelfThudCooldownMs - deltaMs);
    }

    if (
      this.playerStats.hpRegenPerSec > 0 &&
      this.playerStats.hp > 0 &&
      this.playerStats.hp < this.playerStats.maxHp
    ) {
      this._regenAccum += this.playerStats.hpRegenPerSec * dtSec;
      if (this._regenAccum >= 1) {
        const healAmt = Math.floor(this._regenAccum);
        this._regenAccum -= healAmt;
        if (this.runState?.healPlayer) {
          this.runState.healPlayer(healAmt);
        } else {
          this.playerStats.hp = Math.min(this.playerStats.maxHp, this.playerStats.hp + healAmt);
        }
        if (this.player) {
          this._spawnFloatingText(this.player.x, this.player.y - 22, `+${healAmt}`, '#22c55e');
        }
      }
    } else {
      this._regenAccum = 0;
    }

    this._updatePlayerMovement(deltaMs);
    this._updateAimAngle(deltaMs);
    this._updateChunkStreaming(false);
    this._updateSpawning(deltaMs);
    this._updateMilestoneBosses(deltaMs);
    this._updatePortalLifecycle(dtSec, deltaMs);
    this._updateWeapons(deltaMs);
    this._updateClearancePulse(deltaMs);
    this._updatePendingBursts(deltaMs);
    this._updatePendingClusterBombs(deltaMs);
    this._updateSoapyPuddles(deltaMs);
    this._updateProjectiles(deltaMs);
    this._updateBossProjectiles(deltaMs);
    this._updateEnemies(deltaMs);
    this._updateActiveBoss(deltaMs);
    this._updateLightFlashes(deltaMs);
    this._updateVisualCues(deltaMs);
    this._renderDarknessOverlay();
    this._renderEnemyEyeGlows();

    this.tickEmitAccumMs += deltaMs;
    if (this.tickEmitAccumMs >= 100) {
      this.tickEmitAccumMs %= 100;
      this._emitWaveTick();
    }
  }

  _updateAimAngle(deltaMs) {
    if (!this.player) return;
    if (this._aimMode === 'mouse') {
      const pointer = this.input?.activePointer;
      if (pointer) {
        const targetAngle = this._computePointerAimAngle(pointer);
        if (Number.isFinite(targetAngle)) {
          this.aimAngle = Phaser.Math.Angle.RotateTo(
            this.aimAngle,
            targetAngle,
            Math.max(0.18, (deltaMs / 1000) * 18)
          );
        }
      }
      return;
    }

    this.aimAngle = Phaser.Math.Angle.RotateTo(
      this.aimAngle,
      this.facingAngle,
      Math.max(0.08, (deltaMs / 1000) * 11)
    );
  }

  _emitWaveTick() {
    this.bus?.emit(EVENTS.WAVE_TICK, {
      waveNumber: this.floorNumber,
      floorId: this.floorId,
      floorNumber: this.floorNumber,
      waveTimeRemaining: this.waveTimeRemaining,
      combatTimeElapsed: this.combatTimeElapsed,
      nextMilestoneSec: getNextMilestoneSec(this.bossesSpawned),
      portalRemainingSec: this.activePortal ? Math.max(0, this.activePortal.remainingSec) : 0,
      nextPortalSec: this.activePortal ? 0 : Math.max(0, this.portalTimerSec),
      activePortal: this.activePortal
        ? {
            floorId: this.activePortal.floorId,
            floorName: this.activePortal.floorName,
            floorCode: this.activePortal.floorCode,
            x: this.activePortal.x,
            y: this.activePortal.y,
            remainingSec: Math.max(0, this.activePortal.remainingSec),
          }
        : null,
    });
  }

  _updatePlayerMovement(deltaMs) {
    if (!this.player) return;

    if (this.playerChillMs > 0) {
      this.playerChillMs = Math.max(0, this.playerChillMs - deltaMs);
    }

    let vx = 0;
    let vy = 0;
    if (this.keys) {
      const left = this.keys.left?.isDown || this.keys.a?.isDown;
      const right = this.keys.right?.isDown || this.keys.d?.isDown;
      const up = this.keys.up?.isDown || this.keys.w?.isDown;
      const down = this.keys.down?.isDown || this.keys.s?.isDown;
      vx = (right ? 1 : 0) - (left ? 1 : 0);
      vy = (down ? 1 : 0) - (up ? 1 : 0);
    }

    const floorSpeedMult = STORE_FLOORS[this.floorId]?.speedMult || 1;
    const chillMult = this.playerChillMs > 0 ? 0.68 : 1;

    if (vx !== 0 || vy !== 0) {
      const len = Math.hypot(vx, vy);
      const nx = vx / len;
      const ny = vy / len;
      const speed = this.playerStats.moveSpeed * floorSpeedMult * chillMult;
      this.player.setVelocity(nx * speed, ny * speed);
      this.facingAngle = Math.atan2(ny, nx);
      this.player.setRotation(this.facingAngle);

      this.footstepAccumMs += deltaMs;
      if (this.footstepAccumMs >= FOOTSTEP_INTERVAL_MS) {
        this.footstepAccumMs %= FOOTSTEP_INTERVAL_MS;
        this.sfx.playFootstep(this.player.x, this.player.x);
      }
    } else {
      this.player.setVelocity(0, 0);
      this.footstepAccumMs = 180;
    }

    this._resolveShelfOverlaps(this.player, PLAYER_BASE_STATS.radius);

    if (this.invulnTimerMs > 0) {
      this.invulnTimerMs = Math.max(0, this.invulnTimerMs - deltaMs);
      this.player.setAlpha(Math.floor(this.invulnTimerMs / 65) % 2 === 0 ? 0.52 : 1.0);
    } else if (this.player.alpha !== 1) {
      this.player.setAlpha(1);
    }

    if (this.playerHitFlashMs > 0) {
      this.playerHitFlashMs = Math.max(0, this.playerHitFlashMs - deltaMs);
      if (this.playerHitFlashMs > 0) {
        applyFillFlash(this.player, 0xfca5a5);
      } else {
        clearSpriteTint(this.player);
      }
    } else if (this.playerChillMs > 0) {
      this.player.setTint?.(0x7dd3fc);
      this.player.setTintMode?.(Phaser.TintModes.MULTIPLY);
    } else if (this.player.tintTopLeft !== 0xffffff) {
      clearSpriteTint(this.player);
    }
  }

  _renderBumperIndicator() {
    if (!this.bumperGraphics || !this.player) return;
    this.bumperGraphics.clear();

    const cartWeapon = this.playerStats.weapons.find((w) => w.id === 'cart');
    if (!cartWeapon) return;

    const isTier2 = cartWeapon.tier >= 2;
    const cx = this.player.x + Math.cos(this.facingAngle) * 12;
    const cy = this.player.y + Math.sin(this.facingAngle) * 12;
    const radius = 26;
    const halfArc = Phaser.Math.DegToRad(58);
    const startAngle = this.facingAngle - halfArc;
    const endAngle = this.facingAngle + halfArc;

    this.bumperGraphics.lineStyle(isTier2 ? 3.5 : 2.5, isTier2 ? 0xd97706 : 0x0284c7, isTier2 ? 0.72 : 0.52);
    this.bumperGraphics.beginPath();
    this.bumperGraphics.arc(cx, cy, radius, startAngle, endAngle, false);
    this.bumperGraphics.strokePath();

    if (isTier2) {
      this.bumperGraphics.lineStyle(2, 0xea580c, 0.55);
      this.bumperGraphics.beginPath();
      this.bumperGraphics.arc(cx, cy, radius + 4, startAngle + 0.14, endAngle - 0.14, false);
      this.bumperGraphics.strokePath();
    }
  }

  _renderShadows() {
    if (!this.shadowGraphics) return;
    this.shadowGraphics.clear();

    if (this.player && this.player.visible) {
      this.shadowGraphics.fillStyle(0x0f172a, 0.24);
      this.shadowGraphics.fillEllipse(this.player.x, this.player.y + 10, 28, 13);
    }

    if (this.cartSprite && this.cartSprite.visible) {
      this.shadowGraphics.fillStyle(0x0f172a, 0.2);
      this.shadowGraphics.fillEllipse(this.cartSprite.x, this.cartSprite.y + 8, 28, 14);
    }

    for (const enemy of this._getLivingEnemies()) {
      const w = enemy.enemyType === 'frozen_meal' ? 46 : enemy.enemyType === 'spoiled_soda' ? 28 : 24;
      const h = enemy.enemyType === 'frozen_meal' ? 18 : enemy.enemyType === 'spoiled_soda' ? 12 : 10;
      const yOff = enemy.enemyType === 'frozen_meal' ? 16 : enemy.enemyType === 'spoiled_soda' ? 13 : 11;
      this.shadowGraphics.fillStyle(0x0f172a, 0.24);
      this.shadowGraphics.fillEllipse(enemy.x, enemy.y + yOff, w, h);
    }

    if (this.activeBoss?.active && !this.activeBoss.isDead) {
      this.shadowGraphics.fillStyle(0x0f172a, 0.3);
      this.shadowGraphics.fillEllipse(this.activeBoss.x, this.activeBoss.y + 34, 72, 26);
    }
  }

  _getLivingEnemies() {
    if (!this.enemies) return [];
    return this.enemies.getChildren().filter((e) => e.active && !e.isDead);
  }

  _getCombatTargets() {
    const targets = [...this._getLivingEnemies()];
    if (this.activeBoss?.active && !this.activeBoss.isDead) {
      targets.push(this.activeBoss);
    }
    return targets;
  }

  // --- Frontier Spawning & Recycling ---

  _findFrontierSpawnPoint(clearanceRadius = 20, minDist = 330, maxDist = 520) {
    const px = this.player?.x ?? SPAWN_PLAZA_CENTER.x;
    const py = this.player?.y ?? SPAWN_PLAZA_CENTER.y;
    const baseAngle = Math.random() * Math.PI * 2;
    const dist = minDist + Math.random() * (maxDist - minDist);
    const candX = px + Math.cos(baseAngle) * dist;
    const candY = py + Math.sin(baseAngle) * dist;

    const pt = findNearestOpenPoint(this.loadedChunks, candX, candY, clearanceRadius);
    if (Math.hypot(pt.x - px, pt.y - py) >= 220) {
      return pt;
    }

    // Try opposite direction if first sector landed too near player
    const altX = px - Math.cos(baseAngle) * dist;
    const altY = py - Math.sin(baseAngle) * dist;
    return findNearestOpenPoint(this.loadedChunks, altX, altY, clearanceRadius);
  }

  _getDifficultyParams() {
    if (this.runState?.getDifficultyParams) {
      return this.runState.getDifficultyParams(this.combatTimeElapsed);
    }
    return getDifficultyParams(this.combatTimeElapsed);
  }

  _updateSpawning(deltaMs) {
    this.spawnTimerMs -= deltaMs;
    if (this.spawnTimerMs > 0) return;

    const diff = this._getDifficultyParams();
    this.spawnTimerMs = diff.spawnIntervalMs;

    const living = this._getLivingEnemies();
    if (living.length >= diff.maxActive) return;

    const count = Math.min(diff.batchSize, diff.maxActive - living.length);
    for (let i = 0; i < count; i += 1) {
      const type = this._pickWeightedEnemyType(diff.weights);
      const def = ENEMIES[type];
      const sp = this._findFrontierSpawnPoint((def?.radius || 14) + 6, 340, 540);
      this._spawnEnemy(type, sp.x, sp.y, diff);
    }
  }

  _pickWeightedEnemyType(weights) {
    const roll = Math.random();
    const canW = weights.expired_can || 0;
    const sodaW = weights.spoiled_soda || 0;
    if (roll < canW) return 'expired_can';
    if (roll < canW + sodaW) return 'spoiled_soda';
    return 'frozen_meal';
  }

  _spawnEnemy(type, x, y, scaleOrDiff = 1.0) {
    const def = ENEMIES[type];
    if (!def) return null;

    const hpScale =
      typeof scaleOrDiff === 'object' && scaleOrDiff !== null
        ? Number(scaleOrDiff.hpScale ?? 1.0)
        : Number(scaleOrDiff || 1.0);
    const speedScale =
      typeof scaleOrDiff === 'object' && scaleOrDiff !== null
        ? Number(scaleOrDiff.speedScale ?? 1.0)
        : 1.0;
    const damageScale =
      typeof scaleOrDiff === 'object' && scaleOrDiff !== null
        ? Number(scaleOrDiff.damageScale ?? 1.0)
        : 1.0;

    const texKey = ENEMY_TEXTURES[type] || 'enemy_expired_can';
    const targetSize = ENEMY_DISPLAY_SIZE[type] || def.radius * 2;
    const sprite = this.physics.add.sprite(x, y, texKey).setDepth(13);
    this.enemies.add(sprite);

    sprite.setDisplaySize(targetSize, targetSize);
    const texW = sprite.width || targetSize;
    const texH = sprite.height || targetSize;
    const scaleX = sprite.scaleX || 1;
    const unscaledR = (def.radius + 0.001) / scaleX;
    sprite.body.setCircle(unscaledR, texW / 2 - unscaledR, texH / 2 - unscaledR);
    sprite.body.updateFromGameObject?.();

    sprite.baseScaleX = sprite.scaleX;
    sprite.baseScaleY = sprite.scaleY;

    const scaledHp = Math.max(1, Math.round(def.hp * hpScale));
    sprite.enemyType = type;
    sprite.hp = scaledHp;
    sprite.maxHp = scaledHp;
    sprite.baseSpeed = Math.round(def.speed * speedScale);
    if (def.chargeSpeed) {
      sprite.chargeSpeed = Math.round(
        def.chargeSpeed * Math.min(1.22, 1 + (speedScale - 1) * 0.6)
      );
    }
    sprite.radius = def.radius;
    sprite.damage = Math.max(1, Math.round(def.damage * damageScale));
    sprite.credits = def.credits;
    sprite.xp = def.xp ?? 8;
    sprite.knockbackResist = def.knockbackResist;
    sprite.massWeight = ENEMY_MASS[type] || 1.0;
    sprite.isDead = false;
    sprite.isBoss = false;

    // Ensure spawn point has zero shelf overlap
    this._resolveShelfOverlaps(sprite, def.radius);
    if (this._entityOverlapsAnyObstacle(sprite, def.radius - 1)) {
      const openPt = findNearestOpenPoint(this.loadedChunks, sprite.x, sprite.y, def.radius + 4);
      sprite.setPosition(openPt.x, openPt.y);
      sprite.body?.reset?.(openPt.x, openPt.y);
      this._resolveShelfOverlaps(sprite, def.radius);
    }

    sprite.knockbackTimerMs = 0;
    sprite.knockbackVx = 0;
    sprite.knockbackVy = 0;
    sprite.slowTimerMs = 0;
    sprite.slowFactor = 1;
    sprite.domino = null;
    sprite.hitFlashTimerMs = 0;

    sprite.slideDir = Math.random() < 0.5 ? -1 : 1;
    sprite.stuckCheckMs = 0;
    sprite.lastCheckX = sprite.x;
    sprite.lastCheckY = sprite.y;

    sprite.aiState = 'approach';
    sprite.aiTimerMs = 0;
    sprite.chargeAngle = 0;
    sprite.foamAccumMs = 0;
    sprite.wobblePhase = Math.random() * Math.PI * 2;

    if (type === 'spoiled_soda' && !this.seenSodaAlert) {
      this.seenSodaAlert = true;
      this.bus?.emit(EVENTS.ALERT_TOAST, {
        id: 'spoiled_soda_intro',
        title: 'SPOILED SODA!',
        message: 'Fizzing bottles telegraph red lines before charging!',
        tone: 'warning',
      });
    } else if (type === 'frozen_meal' && !this.seenFrozenAlert) {
      this.seenFrozenAlert = true;
      this.bus?.emit(EVENTS.ALERT_TOAST, {
        id: 'frozen_meal_intro',
        title: 'SWOLLEN FROZEN MEAL!',
        message: 'Bulky frost-trays clog narrow aisles — flank around!',
        tone: 'info',
      });
    }

    return sprite;
  }

  // --- Milestone Mini-Bosses ---

  _updateMilestoneBosses(_deltaMs) {
    if (this.activeBoss?.active && !this.activeBoss.isDead) return;
    const nextSec = getNextMilestoneSec(this.bossesSpawned);
    if (this.combatTimeElapsed >= nextSec) {
      const bossId = MINI_BOSS_ORDER[this.bossesSpawned % MINI_BOSS_ORDER.length];
      this.bossesSpawned += 1;
      this._spawnBoss(bossId);
    }
  }

  _spawnBoss(bossId = 'boss_pallet_golem') {
    const def = MINI_BOSSES[bossId] || MINI_BOSSES.boss_pallet_golem;
    if (!def) return null;

    if (this.activeBoss) {
      this.activeBoss.destroy?.();
      this.activeBoss = null;
    }

    const spawnPt = this._findFrontierSpawnPoint(def.radius + 10, 260, 360);
    const texKey = this.textures?.exists?.(def.textureKey) ? def.textureKey : 'boss_pallet_golem';
    const boss = this.physics.add.sprite(spawnPt.x, spawnPt.y, texKey).setDepth(14);
    this.bossGroup.add(boss);

    const displaySize = 92;
    boss.setDisplaySize(displaySize, displaySize);
    const texW = boss.width || 128;
    const texH = boss.height || 128;
    const scaleX = boss.scaleX || 1;
    const unscaledR = (def.radius + 0.001) / scaleX;
    boss.body.setCircle(unscaledR, texW / 2 - unscaledR, texH / 2 - unscaledR);
    boss.body.updateFromGameObject?.();

    const diff = this._getDifficultyParams();
    const cycleScale = 1 + Math.floor(Math.max(0, this.bossesSpawned - 1) / MINI_BOSS_ORDER.length) * 0.35;
    const maxHp = Math.round(def.hp * cycleScale * (diff.bossHpScale || 1));

    boss.isBoss = true;
    boss.isDead = false;
    boss.bossId = def.id;
    boss.bossName = def.name;
    boss.tagline = def.tagline;
    boss.attackStyle = def.attackStyle;
    boss.hp = maxHp;
    boss.maxHp = maxHp;
    boss.baseSpeed = Math.round(
      def.speed * Math.min(1.25, 1 + ((diff.speedScale || 1) - 1) * 0.65)
    );
    boss.radius = def.radius;
    boss.damage = Math.max(1, Math.round(def.damage * Math.min(1.38, diff.damageScale || 1)));
    boss.damageScale = Math.min(1.38, diff.damageScale || 1);
    boss.credits = def.credits;
    boss.xp = def.xp;
    boss.knockbackResist = def.knockbackResist;
    boss.massWeight = 12;
    boss.baseScaleX = boss.scaleX;
    boss.baseScaleY = boss.scaleY;

    boss.aiState = 'approach';
    boss.aiTimerMs = 0;
    boss.attackCooldownMs = def.attackIntervalMs || 1800;
    boss.chargeAngle = 0;
    boss.hitFlashTimerMs = 0;
    boss.knockbackTimerMs = 0;
    boss.knockbackVx = 0;
    boss.knockbackVy = 0;
    boss.slowTimerMs = 0;
    boss.slowFactor = 1;
    boss.slideDir = 1;
    boss.stuckCheckMs = 0;
    boss.lastCheckX = boss.x;
    boss.lastCheckY = boss.y;

    this._resolveShelfOverlaps(boss, boss.radius);
    this.activeBoss = boss;
    this.bgm.setMode('boss');

    this.sfx.playBossAlert();
    this.cameras?.main?.shake?.(160, 0.005);
    this.activeRingCues.push({
      x: boss.x,
      y: boss.y,
      radius: def.radius,
      maxGrow: 64,
      color: 0xdc2626,
      lineWidth: 4,
      ttlMs: 420,
      maxTtlMs: 420,
    });
    this._spawnFloatingText(boss.x, boss.y - 46, `${def.name.toUpperCase()}!`, '#facc15');

    this.bus?.emit(EVENTS.ALERT_TOAST, {
      id: `boss_${def.id}_${this.bossesSpawned}`,
      title: `MINI-BOSS: ${def.name.toUpperCase()}`,
      message: def.tagline,
      tone: 'danger',
    });

    this.bus?.emit(EVENTS.BOSS_SPAWNED, {
      id: def.id,
      name: def.name,
      tagline: def.tagline,
      hp: boss.hp,
      maxHp: boss.maxHp,
    });

    return boss;
  }

  _updateActiveBoss(deltaMs) {
    const boss = this.activeBoss;
    if (!boss?.active || boss.isDead) return;

    if (boss.slowTimerMs > 0) {
      boss.slowTimerMs = Math.max(0, boss.slowTimerMs - deltaMs);
      if (boss.slowTimerMs === 0) {
        boss.slowFactor = 1;
      }
    }

    if (boss.hitFlashTimerMs > 0) {
      boss.hitFlashTimerMs = Math.max(0, boss.hitFlashTimerMs - deltaMs);
      if (boss.hitFlashTimerMs === 0 && boss.aiState !== 'windup') {
        if (boss.slowTimerMs > 0) {
          boss.setTint?.(0x7dd3fc);
          boss.setTintMode?.(Phaser.TintModes.MULTIPLY);
        } else {
          clearSpriteTint(boss);
        }
      }
    } else if (boss.slowTimerMs > 0 && boss.aiState !== 'windup') {
      boss.setTint?.(0x7dd3fc);
      boss.setTintMode?.(Phaser.TintModes.MULTIPLY);
    }

    if (boss.knockbackTimerMs > 0) {
      boss.knockbackTimerMs = Math.max(0, boss.knockbackTimerMs - deltaMs);
      boss.setVelocity(boss.knockbackVx, boss.knockbackVy);
      this._resolveShelfOverlaps(boss, boss.radius);
      return;
    }

    const px = this.player?.x ?? SPAWN_PLAZA_CENTER.x;
    const py = this.player?.y ?? SPAWN_PLAZA_CENTER.y;
    const dist = Math.hypot(px - boss.x, py - boss.y);

    // Rubber-band closer if player sprints >1050px away from active mini-boss
    if (dist > 1050) {
      const openPt = this._findFrontierSpawnPoint(boss.radius + 8, 340, 440);
      boss.setPosition(openPt.x, openPt.y);
      boss.body?.reset?.(openPt.x, openPt.y);
      this._resolveShelfOverlaps(boss, boss.radius);
    }

    const def = MINI_BOSSES[boss.bossId];
    if (!def) return;

    if (boss.attackStyle === 'slam_dash') {
      this._updatePalletGolemAI(boss, def, deltaMs, px, py, dist);
    } else if (boss.attackStyle === 'fizz_nova') {
      this._updateSodaBaronAI(boss, def, deltaMs, px, py, dist);
    } else {
      this._updateFreezerKingAI(boss, def, deltaMs, px, py, dist);
    }

    this._resolveShelfOverlaps(boss, boss.radius);
  }

  _updatePalletGolemAI(boss, def, deltaMs, px, py, dist) {
    if (boss.aiState === 'approach') {
      boss.attackCooldownMs = Math.max(0, boss.attackCooldownMs - deltaMs);
      if (boss.attackCooldownMs <= 0 && dist <= def.triggerRange && this._hasLineOfSight(boss.x, boss.y, px, py)) {
        boss.aiState = 'windup';
        boss.aiTimerMs = def.windupMs;
        boss.chargeAngle = Math.atan2(py - boss.y, px - boss.x);
        boss.setVelocity(0, 0);
        this.sfx.playSodaCharge(boss.x, px);
        return;
      }
      const base = boss.baseSpeed || def.speed;
      const chaseSpeed = dist > 460 ? base * 1.4 : base;
      this._steerTowardPlayer(boss, deltaMs, px, py, chaseSpeed);
      boss.setFlipX(px < boss.x);
      return;
    }

    if (boss.aiState === 'windup') {
      boss.aiTimerMs -= deltaMs;
      boss.setVelocity(0, 0);
      if (boss.aiTimerMs > def.windupMs - 240) {
        boss.chargeAngle = Math.atan2(py - boss.y, px - boss.x);
      }
      const shake = Math.sin(boss.aiTimerMs * 0.09) * 0.16;
      boss.setRotation(shake);
      applyFillFlash(boss, Math.floor(boss.aiTimerMs / 80) % 2 === 0 ? 0xf97316 : 0xfacc15);

      if (boss.aiTimerMs <= 0) {
        boss.setRotation(0);
        clearSpriteTint(boss);
        boss.aiState = 'charge';
        boss.aiTimerMs = def.chargeMs;
      }
      return;
    }

    if (boss.aiState === 'charge') {
      boss.aiTimerMs -= deltaMs;
      boss.setVelocity(
        Math.cos(boss.chargeAngle) * def.chargeSpeed,
        Math.sin(boss.chargeAngle) * def.chargeSpeed
      );
      if (Math.random() < 0.45) {
        this._spawnSmoke(boss.x, boss.y, 0xd6b384, 1);
      }
      if (boss.aiTimerMs <= 0) {
        boss.aiState = 'recover';
        boss.aiTimerMs = def.recoverMs;
        boss.attackCooldownMs = 1700;
        boss.setVelocity(0, 0);
      }
      return;
    }

    boss.aiTimerMs -= deltaMs;
    boss.setVelocity(0, 0);
    if (boss.aiTimerMs <= 0) {
      boss.aiState = 'approach';
    }
  }

  _updateSodaBaronAI(boss, def, deltaMs, px, py, dist) {
    if (boss.aiState === 'approach') {
      boss.attackCooldownMs -= deltaMs;
      if (boss.attackCooldownMs <= 0 && dist <= 460) {
        boss.aiState = 'windup';
        boss.aiTimerMs = 440;
        boss.chargeAngle = Math.atan2(py - boss.y, px - boss.x);
        boss.setVelocity(0, 0);
        this.sfx.playSodaCharge(boss.x, px);
        return;
      }
      const base = boss.baseSpeed || def.speed;
      const chaseSpeed = dist > 460 ? base * 1.4 : base;
      this._steerTowardPlayer(boss, deltaMs, px, py, chaseSpeed);
      boss.setFlipX(px < boss.x);
      return;
    }

    if (boss.aiState === 'windup') {
      boss.aiTimerMs -= deltaMs;
      boss.setVelocity(0, 0);
      applyFillFlash(boss, Math.floor(boss.aiTimerMs / 75) % 2 === 0 ? 0xf472b6 : 0xffffff);
      if (boss.aiTimerMs <= 0) {
        clearSpriteTint(boss);
        this._fireBossNova(boss, def, 'boss_fizz_orb', false);
        boss.aiState = 'approach';
        boss.attackCooldownMs = def.attackIntervalMs;
      }
    }
  }

  _updateFreezerKingAI(boss, def, deltaMs, px, py, dist) {
    if (boss.aiState === 'approach') {
      boss.attackCooldownMs -= deltaMs;
      if (boss.attackCooldownMs <= 0 && dist <= 460) {
        boss.aiState = 'windup';
        boss.aiTimerMs = 480;
        boss.chargeAngle = Math.atan2(py - boss.y, px - boss.x);
        boss.setVelocity(0, 0);
        this.sfx.playEnemyHit('frozen_meal', boss.x, px);
        return;
      }
      const base = boss.baseSpeed || def.speed;
      const chaseSpeed = dist > 460 ? base * 1.4 : base;
      this._steerTowardPlayer(boss, deltaMs, px, py, chaseSpeed);
      boss.setFlipX(px < boss.x);
      return;
    }

    if (boss.aiState === 'windup') {
      boss.aiTimerMs -= deltaMs;
      boss.setVelocity(0, 0);
      applyFillFlash(boss, Math.floor(boss.aiTimerMs / 80) % 2 === 0 ? 0x38bdf8 : 0xe0f2fe);
      if (boss.aiTimerMs <= 0) {
        clearSpriteTint(boss);
        // Expanding frost wave ring
        this.activeRingCues.push({
          x: boss.x,
          y: boss.y,
          radius: boss.radius,
          maxGrow: 165,
          color: 0x38bdf8,
          lineWidth: 5,
          ttlMs: 420,
          maxTtlMs: 420,
        });
        this._fireBossNova(boss, def, 'boss_frost_shard', true);
        if (dist <= 165 && this.invulnTimerMs <= 0) {
          this.playerChillMs = 1200;
          this._applyPlayerDamage(Math.round(def.projectileDamage * (boss.damageScale || 1)));
        }
        boss.aiState = 'approach';
        boss.attackCooldownMs = def.attackIntervalMs;
      }
    }
  }

  _fireBossNova(boss, def, textureKey, appliesChill) {
    const count = def.novaCount || 8;
    const speed = def.projectileSpeed || 250;
    const damage = Math.round((def.projectileDamage || 14) * (boss.damageScale || 1));
    const baseAngle = boss.chargeAngle || 0;

    for (let i = 0; i < count; i += 1) {
      const angle = baseAngle + (i / count) * Math.PI * 2;
      const sx = boss.x + Math.cos(angle) * (boss.radius + 10);
      const sy = boss.y + Math.sin(angle) * (boss.radius + 10);
      const proj = this.physics.add.sprite(sx, sy, textureKey).setDepth(16);
      this.bossProjectiles.add(proj);
      proj.body.setSize(12, 12, true);
      proj.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
      proj.setRotation(angle);
      proj.damage = damage;
      proj.appliesChill = appliesChill;
      proj.ttlMs = 2600;
    }

    this.sfx.playSodaCharge(boss.x, this.player?.x);
    this._spawnFlare(boss.x, boss.y, appliesChill ? 0x38bdf8 : 0xf472b6, 68);
  }

  _updateBossProjectiles(deltaMs) {
    if (!this.bossProjectiles) return;
    const px = this.player?.x ?? 0;
    const py = this.player?.y ?? 0;
    for (const bp of [...this.bossProjectiles.getChildren()]) {
      if (!bp.active) continue;
      bp.ttlMs -= deltaMs;
      if (bp.ttlMs <= 0 || Math.hypot(bp.x - px, bp.y - py) > PROJECTILE_MAX_DISTANCE_PX) {
        bp.destroy();
      }
    }
  }

  _onBossProjectileHitObstacle(proj) {
    if (!proj?.active) return;
    this._spawnSparks(proj.x, proj.y, proj.appliesChill ? 0x38bdf8 : 0xf472b6, 3);
    proj.destroy();
  }

  _onBossProjectileHitPlayer(_player, proj) {
    if (!this.combatActive || !proj?.active) return;
    const dmg = proj.damage || 14;
    if (proj.appliesChill) {
      this.playerChillMs = 1200;
    }
    proj.destroy();
    if (this.invulnTimerMs <= 0) {
      this._applyPlayerDamage(dmg);
    }
  }

  _onBossHitObstacle(boss) {
    if (!boss?.active || boss.isDead) return;
    if (boss.attackStyle === 'slam_dash' && boss.aiState === 'charge') {
      boss.aiState = 'recover';
      boss.aiTimerMs = MINI_BOSSES[boss.bossId]?.recoverMs || 1400;
      boss.attackCooldownMs = 1700;
      boss.setVelocity(0, 0);
      boss.setRotation(0);
      this.sfx.playShelfThud(boss.x, this.player?.x);
      this.cameras?.main?.shake?.(120, 0.004);
      this._spawnSmoke(boss.x, boss.y, 0xd6b384, 4);
      this._spawnSparks(boss.x, boss.y, 0xfacc15, 6);
    }
  }

  _onBossTouchPlayer(_player, boss) {
    if (!this.combatActive || this.invulnTimerMs > 0) return;
    if (!boss?.active || boss.isDead) return;
    this._applyPlayerDamage(boss.damage);
  }

  _onProjectileHitBoss(proj, boss) {
    if (!proj?.active || !boss?.active || boss.isDead) return;
    if (proj.isBomb) {
      this._explodeCanBomb(proj);
      return;
    }
    const dmg = proj.damage || 12;
    this._spawnSparks(proj.x, proj.y, 0xfef08a, 4);
    proj.destroy();
    this._damageBoss(boss, dmg);
  }

  _damageBoss(boss, amount) {
    if (!boss?.active || boss.isDead) return false;
    const dmg = Math.max(1, Math.round(amount));
    boss.hp = Math.max(0, boss.hp - dmg);
    boss.hitFlashTimerMs = 85;
    applyFillFlash(boss, 0xffffff);

    if (boss.hp > 0) {
      this.sfx.playEnemyHit('frozen_meal', boss.x, this.player?.x);
      this.bus?.emit(EVENTS.BOSS_UPDATED, {
        id: boss.bossId,
        hp: boss.hp,
        maxHp: boss.maxHp,
      });
      return false;
    }

    boss.isDead = true;
    const { bossId, bossName, credits, xp, x, y } = boss;

    this._spawnFloorSplat(x, y, 'boss');
    this._spawnSmoke(x, y, 0xfacc15, 6);
    this._spawnSparks(x, y, 0xfacc15, 14);
    this._spawnFlare(x, y, 0xfacc15, 86);
    this._addLightFlash(x, y, 140, 260);
    this._spawnFloatingText(x, y - 24, `BOSS DOWN! +$${credits}`, '#facc15');
    this.sfx.playWaveClear();
    this.cameras?.main?.shake?.(180, 0.0055);

    boss.destroy();
    this.activeBoss = null;
    this.bgm.setMode('combat');

    this.bus?.emit(EVENTS.BOSS_UPDATED, { id: bossId, hp: 0, maxHp: boss.maxHp });
    this.bus?.emit(EVENTS.BOSS_DEFEATED, {
      bossId,
      bossName,
      credits,
      xp,
      x,
      y,
    });

    // Spawn a nearby Store Floor Portal immediately upon defeating a Mini-Boss
    const nextFloorId = this._getNextFloorId();
    this._spawnPortal(nextFloorId, { x, y });
    this.portalTimerSec = PORTAL_CONFIG.repeatSpawnSec;

    return true;
  }

  // --- Store Floor Portals ---

  _getNextFloorId(explicitFloorId) {
    if (explicitFloorId && STORE_FLOORS[explicitFloorId]) return explicitFloorId;
    const idx = STORE_FLOOR_ORDER.indexOf(this.floorId);
    const nextIdx = idx >= 0 ? (idx + 1) % STORE_FLOOR_ORDER.length : 0;
    return STORE_FLOOR_ORDER[nextIdx];
  }

  _despawnPortal(emitClear = false) {
    const hadPortal = Boolean(this.activePortal);
    if (this.activePortal) {
      this.activePortal.sprite?.destroy?.();
      this.activePortal.label?.destroy?.();
      this.activePortal = null;
    }
    this.portalGraphics?.clear?.();
    if (emitClear && hadPortal) {
      this.bus?.emit(EVENTS.PORTAL_SPAWNED, null);
    }
  }

  _spawnPortal(targetFloorId, nearPoint = null) {
    this._despawnPortal();

    const nextFloorId = this._getNextFloorId(targetFloorId);
    const floorDef = STORE_FLOORS[nextFloorId] || STORE_FLOORS.main_market;
    const px = this.player?.x ?? SPAWN_PLAZA_CENTER.x;
    const py = this.player?.y ?? SPAWN_PLAZA_CENTER.y;

    let candX;
    let candY;
    if (nearPoint) {
      const angle = Math.atan2(nearPoint.y - py, nearPoint.x - px);
      const dist = Math.min(280, Math.max(190, Math.hypot(nearPoint.x - px, nearPoint.y - py)));
      candX = px + Math.cos(angle) * dist;
      candY = py + Math.sin(angle) * dist;
    } else {
      const angle = this.facingAngle + (Math.random() - 0.5) * 1.4;
      const dist = 230 + Math.random() * 65;
      candX = px + Math.cos(angle) * dist;
      candY = py + Math.sin(angle) * dist;
    }

    const openPt = findNearestOpenPoint(this.loadedChunks, candX, candY, 34);
    const texKey = this.textures?.exists?.('portal_stairs') ? 'portal_stairs' : 'fx_circle';
    const sprite = this.add.image(openPt.x, openPt.y, texKey).setDepth(9);
    const scale = 60 / (sprite.width || 96);
    sprite.setScale(scale);

    const label = this.add
      .text(openPt.x, openPt.y - 42, `NEXT FLOOR: ${floorDef.code} ${floorDef.name.toUpperCase()}`, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ecfeff',
        backgroundColor: 'rgba(15, 23, 42, 0.88)',
        padding: { x: 6, y: 3 },
      })
      .setOrigin(0.5)
      .setDepth(21);

    this.activePortal = {
      floorId: floorDef.id,
      floorName: floorDef.name,
      floorCode: floorDef.code,
      x: openPt.x,
      y: openPt.y,
      sprite,
      label,
      remainingSec: PORTAL_CONFIG.lifetimeSec,
    };

    this.bus?.emit(EVENTS.PORTAL_SPAWNED, {
      floorId: floorDef.id,
      floorName: floorDef.name,
      x: openPt.x,
      y: openPt.y,
      remainingSec: PORTAL_CONFIG.lifetimeSec,
    });

    this.bus?.emit(EVENTS.ALERT_TOAST, {
      id: `portal_${floorDef.id}_${Math.floor(this.combatTimeElapsed)}`,
      title: `ESCALATOR OPEN: ${floorDef.code}`,
      message: `Enter portal for ${floorDef.name} (+$${PORTAL_CONFIG.arrivalBonusCredits}, +${PORTAL_CONFIG.healAmount} HP)`,
      tone: 'info',
    });

    return this.activePortal;
  }

  _updatePortalLifecycle(dtSec, _deltaMs) {
    if (!this.activePortal) {
      this.portalTimerSec -= dtSec;
      if (this.portalTimerSec <= 0) {
        this.portalTimerSec = PORTAL_CONFIG.repeatSpawnSec;
        this._spawnPortal(this._getNextFloorId());
      }
      return;
    }

    this.activePortal.remainingSec -= dtSec;
    const dist = Math.hypot(
      (this.player?.x ?? 0) - this.activePortal.x,
      (this.player?.y ?? 0) - this.activePortal.y
    );

    if (dist <= PORTAL_CONFIG.interactRadius) {
      this._enterPortal();
      return;
    }

    if (this.activePortal.remainingSec <= 0) {
      this._despawnPortal(true);
    }
  }

  _enterPortal() {
    if (!this.activePortal) return;

    const targetFloorId = this.activePortal.floorId;
    const floorDef = STORE_FLOORS[targetFloorId] || STORE_FLOORS.main_market;
    const nextFloorNumber = this.floorNumber + 1;

    // Clear active combat clutter safely before rebuilding new floor chunks
    this._clearCombatEntities();

    this.floorId = floorDef.id;
    this.floorNumber = nextFloorNumber;
    this.floorSeed = (this.runSeed + (this.floorNumber - 1) * 131071) >>> 0 || 1;
    this.portalTimerSec = PORTAL_CONFIG.repeatSpawnSec;

    this._rebuildWorldAtSpawn(this.floorId, this.floorNumber, this.floorSeed);
    this._setCombatCamera();
    this.bgm.setMode('combat');

    // Heal player locally (RunState also authoritative via PLAYER_STATS_UPDATED if bound)
    this.playerStats.hp = Math.min(
      this.playerStats.maxHp,
      this.playerStats.hp + PORTAL_CONFIG.healAmount
    );

    this.sfx.playPortalWarp();
    this.cameras?.main?.flash?.(260, 125, 235, 255);
    this._spawnFloatingText(
      SPAWN_PLAZA_CENTER.x,
      SPAWN_PLAZA_CENTER.y - 28,
      `${floorDef.code} +$${PORTAL_CONFIG.arrivalBonusCredits} +${PORTAL_CONFIG.healAmount}HP`,
      '#38bdf8'
    );

    this.bus?.emit(EVENTS.FLOOR_CHANGED, {
      floorId: floorDef.id,
      floorName: floorDef.name,
      floorNumber: this.floorNumber,
      bonusCredits: PORTAL_CONFIG.arrivalBonusCredits,
      healAmount: PORTAL_CONFIG.healAmount,
    });

    this.bus?.emit(EVENTS.LAYOUT_GENERATED, {
      seed: this.floorSeed,
      floorId: floorDef.id,
      floorName: floorDef.name,
      floorNumber: this.floorNumber,
      archetype: floorDef.id,
      signature: `${this.floorSeed}:${floorDef.id}:${this.floorNumber}`,
      loadedChunkCount: this.loadedChunks.size,
      obstacleCount: this._activeObstacles.length,
    });
  }

  // --- Weapons & Clearance Pulse ---

  _updateWeapons(deltaMs) {
    for (const weapon of this.playerStats.weapons) {
      const id = weapon.id;
      if (!(id in this.weaponCooldowns)) {
        this.weaponCooldowns[id] = 0;
      }
      this.weaponCooldowns[id] = Math.max(0, (this.weaponCooldowns[id] || 0) - deltaMs);
      if (this.weaponCooldowns[id] > 0) continue;

      if (id === 'cart') {
        this._tryFireCart(weapon);
      } else if (id === 'pricing_gun') {
        this._tryFirePricingGun(weapon);
      } else if (id === 'mop_spinner') {
        this._tryFireMop(weapon);
      } else if (id === 'barcode_laser') {
        this._tryFireBarcodeLaser(weapon);
      } else if (id === 'can_launcher') {
        this._tryFireCanLauncher(weapon);
      }
    }
  }

  _updateClearancePulse(deltaMs) {
    const stacks = this.playerStats.clearanceShockwaveStacks || 0;
    if (stacks <= 0 || !this.player) return;

    this.clearancePulseAccumMs += deltaMs;
    if (this.clearancePulseAccumMs < SKILLS.clearance_shockwave.pulseIntervalMs) return;

    this.clearancePulseAccumMs %= SKILLS.clearance_shockwave.pulseIntervalMs;
    const px = this.player.x;
    const py = this.player.y;
    const radius = SKILLS.clearance_shockwave.pulseRadius;
    const pulseDmg = Math.round(
      SKILLS.clearance_shockwave.pulseDamageBase * stacks * this.playerStats.damageMultiplier
    );
    const kbForce = 350 * this.playerStats.knockbackMultiplier;

    this.activeRingCues.push({
      x: px,
      y: py,
      radius: 18,
      maxGrow: radius - 18,
      color: 0xdc2626,
      lineWidth: 5,
      ttlMs: 320,
      maxTtlMs: 320,
    });
    this._addLightFlash(px, py, radius * 1.15, 220);
    this._spawnSparks(px, py, 0xfacc15, 8);
    this.sfx.playClearancePulse();

    for (const target of this._getCombatTargets()) {
      const dx = target.x - px;
      const dy = target.y - py;
      const dist = Math.hypot(dx, dy);
      if (dist > radius + (target.radius || 0)) continue;

      const len = dist || 1;
      const dirX = dx / len;
      const dirY = dy / len;
      const kb = kbForce * (target.knockbackResist ?? 1);
      target.knockbackVx = dirX * kb;
      target.knockbackVy = dirY * kb;
      target.knockbackTimerMs = 220;
      target.setVelocity?.(target.knockbackVx, target.knockbackVy);

      if (target.isBoss) {
        this._damageBoss(target, pulseDmg);
      } else {
        this._damageEnemy(target, pulseDmg, { skipHitSfx: true });
      }
    }
  }

  _tryFireCart(weapon) {
    const def = WEAPONS.cart;
    const targets = this._getCombatTargets();
    if (targets.length === 0) return;

    const px = this.player.x;
    const py = this.player.y;

    let ramAngle = this.facingAngle;
    let closestClose = null;
    let closestCloseDist = 52;
    for (const target of targets) {
      const dist = Math.hypot(target.x - px, target.y - py) - (target.isBoss ? target.radius * 0.5 : 0);
      if (dist <= closestCloseDist) {
        closestCloseDist = dist;
        closestClose = target;
      }
    }
    if (closestClose) {
      ramAngle = Math.atan2(closestClose.y - py, closestClose.x - px);
    }

    const halfArc = Phaser.Math.DegToRad(def.arcDeg / 2);
    const hitTargets = [];
    for (const target of targets) {
      const dx = target.x - px;
      const dy = target.y - py;
      const dist = Math.hypot(dx, dy) - (target.isBoss ? target.radius : 0);
      if (dist > def.range) continue;

      const angleToTarget = Math.atan2(dy, dx);
      const diff = Math.abs(Phaser.Math.Angle.Wrap(angleToTarget - ramAngle));
      if (diff <= halfArc || dist <= 52) {
        hitTargets.push(target);
      }
    }

    if (hitTargets.length === 0) return;

    this.weaponCooldowns.cart = Math.max(140, Math.round(def.cooldownMs * this.playerStats.cooldownMultiplier));
    this.cartThrustMs = 180;
    const dmg = Math.round(getWeaponDamage(weapon) * this.playerStats.damageMultiplier);
    const isTier2 = weapon.tier >= 2;
    const dominoDmg = Math.round(dmg * def.dominoDamageRatio);

    this.activeArcCues.push({
      x: px,
      y: py,
      angle: ramAngle,
      range: def.range,
      halfArc,
      isTier2,
      ttlMs: 180,
      maxTtlMs: 180,
    });
    this.sfx.playCartRam(isTier2, px, px);
    this._spawnFlare(
      px + Math.cos(ramAngle) * 34,
      py + Math.sin(ramAngle) * 34,
      isTier2 ? 0xfacc15 : 0x38bdf8,
      isTier2 ? 64 : 48
    );

    for (const target of hitTargets) {
      if (!target.active || target.isDead) continue;
      const dx = target.x - px;
      const dy = target.y - py;
      const dist = Math.hypot(dx, dy) || 1;
      const dirX = dist > 1 ? dx / dist : Math.cos(ramAngle);
      const dirY = dist > 1 ? dy / dist : Math.sin(ramAngle);

      const kbSpeed = def.knockbackSpeed * this.playerStats.knockbackMultiplier * (target.knockbackResist ?? 1);
      target.knockbackVx = dirX * kbSpeed;
      target.knockbackVy = dirY * kbSpeed;
      target.knockbackTimerMs = def.knockbackMs;
      target.setVelocity(target.knockbackVx, target.knockbackVy);

      if (!target.isBoss && target.enemyType === 'spoiled_soda' && target.aiState !== 'approach') {
        target.aiState = 'recover';
        target.aiTimerMs = 350;
        target.setRotation(0);
        target.setScale(target.baseScaleX, target.baseScaleY);
        clearSpriteTint(target);
      }

      if (isTier2 && !target.isBoss) {
        target.domino = {
          active: true,
          damage: dominoDmg,
          dirX,
          dirY,
          hitSet: new Set([target]),
          depth: 1,
        };
      }

      this._spawnSparks(target.x, target.y, isTier2 ? 0xfacc15 : 0x38bdf8, 5);
      if (target.isBoss) {
        this._damageBoss(target, dmg);
      } else {
        const killed = this._damageEnemy(target, dmg);
        if (killed && isTier2) {
          this._triggerInstantLethalDomino(target, dominoDmg, dirX, dirY);
        }
      }
    }
  }

  _triggerInstantLethalDomino(sourceEnemy, dominoDmg, dirX, dirY) {
    const def = WEAPONS.cart;
    let bestTarget = null;
    let bestDist = 72;
    for (const other of this._getLivingEnemies()) {
      const dx = other.x - sourceEnemy.x;
      const dy = other.y - sourceEnemy.y;
      const dist = Math.hypot(dx, dy);
      if (dist > bestDist) continue;
      const dot = (dx / (dist || 1)) * dirX + (dy / (dist || 1)) * dirY;
      if (dot > 0.25) {
        bestDist = dist;
        bestTarget = other;
      }
    }

    if (!bestTarget) return;

    const kbSpeed =
      def.dominoKnockbackSpeed *
      this.playerStats.knockbackMultiplier *
      bestTarget.knockbackResist;
    bestTarget.knockbackVx = dirX * kbSpeed;
    bestTarget.knockbackVy = nyOrZero(dirY) * kbSpeed;
    bestTarget.knockbackTimerMs = def.dominoKnockbackMs;
    bestTarget.setVelocity(bestTarget.knockbackVx, bestTarget.knockbackVy);
    bestTarget.domino = {
      active: true,
      damage: dominoDmg,
      dirX,
      dirY,
      hitSet: new Set([sourceEnemy, bestTarget]),
      depth: 2,
    };
    this._recordDominoImpact(bestTarget, dominoDmg);
  }

  _tryFirePricingGun(weapon) {
    const def = WEAPONS.pricing_gun;
    const target = this._findNearestTarget(def.range);
    if (!target) return;

    this.weaponCooldowns.pricing_gun = Math.max(
      110,
      Math.round(def.cooldownMs * this.playerStats.cooldownMultiplier)
    );
    const dmg = Math.round(getWeaponDamage(weapon) * this.playerStats.damageMultiplier);
    const isTier2 = weapon.tier >= 2;

    if (!isTier2) {
      const angle = Math.atan2(target.y - this.player.y, target.x - this.player.x);
      this._firePriceTag(angle, dmg, false);
      return;
    }

    this.burstVolleysTotal += 1;
    const spreadAnglesDeg = [-3, 0, 3];
    for (let i = 0; i < def.burstCountTier2; i += 1) {
      this.pendingBursts.push({
        delayMs: i * def.burstIntervalMs,
        damage: dmg,
        spreadRad: Phaser.Math.DegToRad(spreadAnglesDeg[i % spreadAnglesDeg.length]),
      });
    }
    this._updatePendingBursts(0);
  }

  _updatePendingBursts(deltaMs) {
    if (this.pendingBursts.length === 0) return;

    const remaining = [];
    for (const shot of this.pendingBursts) {
      shot.delayMs -= deltaMs;
      if (shot.delayMs <= 0) {
        const target = this._findNearestTarget(WEAPONS.pricing_gun.range * 1.15);
        const baseAngle = target
          ? Math.atan2(target.y - this.player.y, target.x - this.player.x)
          : this.facingAngle;
        this._firePriceTag(baseAngle + shot.spreadRad, shot.damage, true);
      } else {
        remaining.push(shot);
      }
    }
    this.pendingBursts = remaining;
  }

  _tryFireMop(weapon) {
    const def = WEAPONS.mop_spinner;
    const px = this.player.x;
    const py = this.player.y;
    const targets = this._getCombatTargets();
    const isTier2 = weapon.tier >= 2;
    const effectiveRange = isTier2 ? Math.round(def.range * 1.14) : def.range;

    let hasNearby = false;
    for (const target of targets) {
      const dist = Math.hypot(target.x - px, target.y - py) - (target.isBoss ? target.radius : 0);
      if (dist <= effectiveRange * 1.15) {
        hasNearby = true;
        break;
      }
    }
    if (!hasNearby) return;

    this.weaponCooldowns.mop_spinner = Math.max(
      160,
      Math.round(def.cooldownMs * this.playerStats.cooldownMultiplier)
    );
    const dmg = Math.round(getWeaponDamage(weapon) * this.playerStats.damageMultiplier);
    this.mopSpinMs = 240;
    this.mopSpinBaseAngle = this.facingAngle;

    this.sfx.playMopSplash(px, px);
    this.activeArcCues.push({
      x: px,
      y: py,
      angle: this.facingAngle,
      range: effectiveRange,
      halfArc: Math.PI,
      isTier2,
      style: 'mop',
      ttlMs: 240,
      maxTtlMs: 240,
    });
    this.activeRingCues.push({
      x: px,
      y: py,
      radius: 22,
      maxGrow: effectiveRange - 22,
      color: isTier2 ? 0x22d3ee : 0x38bdf8,
      lineWidth: 4,
      ttlMs: 220,
      maxTtlMs: 220,
    });
    this._spawnSparks(px, py, 0x7dd3fc, 8);

    for (const target of targets) {
      if (!target.active || target.isDead) continue;
      const dx = target.x - px;
      const dy = target.y - py;
      const dist = Math.hypot(dx, dy);
      if (dist > effectiveRange + (target.radius || 0)) continue;

      const len = dist || 1;
      const kb = 225 * this.playerStats.knockbackMultiplier * (target.knockbackResist ?? 1);
      target.knockbackVx = (dx / len) * kb;
      target.knockbackVy = (dy / len) * kb;
      target.knockbackTimerMs = 170;
      target.setVelocity?.(target.knockbackVx, target.knockbackVy);

      target.slowTimerMs = Math.max(target.slowTimerMs || 0, def.slowDurationMs);
      target.slowFactor = Math.min(target.slowFactor || 1, def.slowFactor);

      this._spawnSparks(target.x, target.y, 0x7dd3fc, 4);
      if (target.isBoss) {
        this._damageBoss(target, dmg);
      } else {
        this._damageEnemy(target, dmg);
      }
    }

    if (isTier2) {
      this._spawnSoapyPuddle(px, py, weapon);
    }
  }

  _spawnSoapyPuddle(x, y, weapon) {
    const def = WEAPONS.mop_spinner;
    while (this.activePuddles.length >= MAX_SOAPY_PUDDLES) {
      const oldest = this.activePuddles.shift();
      oldest?.sprite?.destroy?.();
    }

    const radius = def.puddleRadius || 72;
    const texKey = this.textures?.exists?.('soapy_puddle') ? 'soapy_puddle' : 'fx_circle';
    const sprite = this.add.image(x, y, texKey).setDepth(4).setAlpha(0.86);
    sprite.setDisplaySize(radius * 2, radius * 2);

    const rarityMult = weapon.rarity === 'rare' ? 1.5 : 1.0;
    const tickDamage = Math.max(
      1,
      Math.round(def.puddleTickDamage * rarityMult * this.playerStats.damageMultiplier)
    );

    this.activePuddles.push({
      x,
      y,
      radius,
      sprite,
      ttlMs: def.puddleDurationMs,
      maxTtlMs: def.puddleDurationMs,
      tickAccumMs: def.puddleTickMs * 0.5,
      tickMs: def.puddleTickMs,
      tickDamage,
      slowFactor: def.slowFactor,
      slowDurationMs: def.slowDurationMs,
    });
  }

  _updateSoapyPuddles(deltaMs) {
    if (this.activePuddles.length === 0) return;

    const remaining = [];
    const targets = this._getCombatTargets();

    for (const puddle of this.activePuddles) {
      puddle.ttlMs -= deltaMs;
      if (puddle.ttlMs <= 0) {
        puddle.sprite?.destroy?.();
        continue;
      }

      if (puddle.ttlMs < 750) {
        puddle.sprite?.setAlpha(Math.max(0, (puddle.ttlMs / 750) * 0.86));
      }

      puddle.tickAccumMs += deltaMs;
      const shouldTick = puddle.tickAccumMs >= puddle.tickMs;
      if (shouldTick) {
        puddle.tickAccumMs %= puddle.tickMs;
      }

      for (const target of targets) {
        if (!target.active || target.isDead) continue;
        const dist = Math.hypot(target.x - puddle.x, target.y - puddle.y);
        if (dist > puddle.radius + (target.radius || 0)) continue;

        target.slowTimerMs = Math.max(target.slowTimerMs || 0, 350);
        target.slowFactor = Math.min(target.slowFactor || 1, puddle.slowFactor);

        if (shouldTick) {
          this._spawnSparks(target.x, target.y, 0x7dd3fc, 2);
          if (target.isBoss) {
            this._damageBoss(target, puddle.tickDamage);
          } else {
            this._damageEnemy(target, puddle.tickDamage, { skipHitSfx: true });
          }
        }
      }

      remaining.push(puddle);
    }

    this.activePuddles = remaining;
  }

  _tryFireBarcodeLaser(weapon) {
    const def = WEAPONS.barcode_laser;
    const target = this._findNearestTarget(def.range);
    if (!target) return;

    const px = this.player.x;
    const py = this.player.y;
    this.weaponCooldowns.barcode_laser = Math.max(
      140,
      Math.round(def.cooldownMs * this.playerStats.cooldownMultiplier)
    );
    const dmg = Math.round(getWeaponDamage(weapon) * this.playerStats.damageMultiplier);
    const isTier2 = weapon.tier >= 2;
    const baseAngle = Math.atan2(target.y - py, target.x - px);
    const anglesDeg = isTier2 ? def.splitAnglesDeg : [0];
    const hitOnce = new Set();
    const targets = this._getCombatTargets();

    this.sfx.playLaserZap(px, px);
    this._addLightFlash(px + Math.cos(baseAngle) * 28, py + Math.sin(baseAngle) * 28, 85, 165);

    for (const offsetDeg of anglesDeg) {
      const angle = baseAngle + Phaser.Math.DegToRad(offsetDeg);
      const rayLen = this._raycastShelfDist(px, py, angle, def.range);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const x1 = px + cos * 14;
      const y1 = py + sin * 14;
      const x2 = px + cos * rayLen;
      const y2 = py + sin * rayLen;

      this.activeBeamCues.push({
        x1,
        y1,
        x2,
        y2,
        isTier2,
        ttlMs: 170,
        maxTtlMs: 170,
      });
      this._addLightFlash(x2, y2, 72, 160);
      this._spawnSparks(x2, y2, 0xef4444, 3);

      for (const candidate of targets) {
        if (!candidate.active || candidate.isDead || hitOnce.has(candidate)) continue;
        const hitRadius = def.beamWidth * 0.5 + (candidate.radius || 10);
        if (pointToSegmentDist(candidate.x, candidate.y, px, py, x2, y2) <= hitRadius) {
          hitOnce.add(candidate);
          this._spawnSparks(candidate.x, candidate.y, 0xf87171, 4);
          if (candidate.isBoss) {
            this._damageBoss(candidate, dmg);
          } else {
            this._damageEnemy(candidate, dmg);
          }
        }
      }
    }
  }

  _raycastShelfDist(x, y, angle, maxLen) {
    const obstacles = this._getActiveObstacles();
    if (obstacles.length === 0) return maxLen;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (let d = 16; d <= maxLen; d += 10) {
      const tx = x + cos * d;
      const ty = y + sin * d;
      for (const obs of obstacles) {
        if (tx >= obs.x && tx <= obs.x + obs.width && ty >= obs.y && ty <= obs.y + obs.height) {
          return d;
        }
      }
    }
    return maxLen;
  }

  _tryFireCanLauncher(weapon) {
    const def = WEAPONS.can_launcher;
    const target = this._findNearestTarget(def.range);
    if (!target) return;

    const px = this.player.x;
    const py = this.player.y;
    this.weaponCooldowns.can_launcher = Math.max(
      180,
      Math.round(def.cooldownMs * this.playerStats.cooldownMultiplier)
    );
    const dmg = Math.round(getWeaponDamage(weapon) * this.playerStats.damageMultiplier);
    const isTier2 = weapon.tier >= 2;
    const angle = Math.atan2(target.y - py, target.x - px);
    const targetDist = Math.min(def.range, Math.max(52, Math.hypot(target.x - px, target.y - py)));

    const sx = px + Math.cos(angle) * 18;
    const sy = py + Math.sin(angle) * 18;
    const texKey = this.textures?.exists?.('soup_can_bomb') ? 'soup_can_bomb' : 'price_tag';
    const proj = this.physics.add.sprite(sx, sy, texKey).setDepth(16);
    this.projectiles.add(proj);
    proj.body.setSize(16, 16, true);

    const speed = def.projectileSpeed;
    proj.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
    proj.setRotation(angle);
    proj.isBomb = true;
    proj.exploded = false;
    proj.spinRate = 9.5;
    proj.damage = dmg;
    proj.splashRadius = def.splashRadius;
    proj.isTier2 = isTier2;
    proj.ttlMs = Math.max(140, (targetDist / speed) * 1000);

    this._spawnFlare(sx, sy, 0xf97316, 30);
    this.sfx.playPriceTag(false, sx, px);
  }

  _explodeCanBomb(projOrX, maybeY, maybeDmg, maybeSplash, maybeTier2, isCluster = false) {
    let x;
    let y;
    let dmg;
    let splashRadius;
    let isTier2;

    if (projOrX && typeof projOrX === 'object') {
      if (projOrX.exploded) return;
      projOrX.exploded = true;
      x = projOrX.x;
      y = projOrX.y;
      dmg = projOrX.damage || 24;
      splashRadius = projOrX.splashRadius || WEAPONS.can_launcher.splashRadius;
      isTier2 = Boolean(projOrX.isTier2);
      projOrX.destroy();
    } else {
      x = projOrX;
      y = maybeY;
      dmg = maybeDmg;
      splashRadius = maybeSplash;
      isTier2 = Boolean(maybeTier2);
    }

    this.sfx.playCanExplosion(x, this.player?.x);
    this.cameras?.main?.shake?.(isCluster ? 55 : 100, isCluster ? 0.0022 : 0.0038);
    this.activeRingCues.push({
      x,
      y,
      radius: 14,
      maxGrow: splashRadius - 14,
      color: isCluster ? 0xfbbf24 : 0xf97316,
      lineWidth: isCluster ? 3 : 5,
      ttlMs: 260,
      maxTtlMs: 260,
    });
    this._addLightFlash(x, y, splashRadius * 1.5, 240);
    this._spawnFlare(x, y, 0xf97316, isCluster ? 42 : 68);
    this._spawnSparks(x, y, 0xfacc15, isCluster ? 6 : 10);
    this._spawnSmoke(x, y, 0x64748b, isCluster ? 2 : 4);

    for (const target of this._getCombatTargets()) {
      if (!target.active || target.isDead) continue;
      const dx = target.x - x;
      const dy = target.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist > splashRadius + (target.radius || 0)) continue;

      const len = dist || 1;
      const kb = (isCluster ? 160 : 250) * this.playerStats.knockbackMultiplier * (target.knockbackResist ?? 1);
      target.knockbackVx = (dx / len) * kb;
      target.knockbackVy = (dy / len) * kb;
      target.knockbackTimerMs = 175;
      target.setVelocity?.(target.knockbackVx, target.knockbackVy);

      if (target.isBoss) {
        this._damageBoss(target, dmg);
      } else {
        this._damageEnemy(target, dmg);
      }
    }

    if (isTier2 && !isCluster) {
      const def = WEAPONS.can_launcher;
      const count = def.clusterCount || 3;
      const clusterDmg = Math.max(1, Math.round(dmg * (def.clusterDamageRatio || 0.55)));
      const clusterRadius = def.clusterSplashRadius || 58;
      const baseAngle = Math.random() * Math.PI * 2;
      const texKey = this.textures?.exists?.('soup_can_bomb') ? 'soup_can_bomb' : 'price_tag';

      for (let i = 0; i < count; i += 1) {
        const ang = baseAngle + (i / count) * Math.PI * 2;
        const candX = x + Math.cos(ang) * 60;
        const candY = y + Math.sin(ang) * 60;
        const landPt = this._isWalkableCircle(candX, candY, 10)
          ? { x: candX, y: candY }
          : findNearestOpenPoint(this.loadedChunks, candX, candY, 12);
        const sprite = this.add.image(x, y, texKey).setDepth(17).setScale(0.76);
        this.pendingClusterBombs.push({
          delayMs: 240,
          totalDelayMs: 240,
          startX: x,
          startY: y,
          x: landPt.x,
          y: landPt.y,
          damage: clusterDmg,
          splashRadius: clusterRadius,
          sprite,
        });
      }
    }
  }

  _updatePendingClusterBombs(deltaMs) {
    if (this.pendingClusterBombs.length === 0) return;

    const remaining = [];
    for (const cb of this.pendingClusterBombs) {
      cb.delayMs -= deltaMs;
      const progress = Math.max(0, Math.min(1, 1 - cb.delayMs / cb.totalDelayMs));
      if (cb.sprite) {
        const arcLift = Math.sin(progress * Math.PI) * 18;
        cb.sprite.setPosition(
          cb.startX + (cb.x - cb.startX) * progress,
          cb.startY + (cb.y - cb.startY) * progress - arcLift
        );
        cb.sprite.setRotation(progress * Math.PI * 3);
      }

      if (cb.delayMs <= 0) {
        cb.sprite?.destroy?.();
        this._explodeCanBomb(cb.x, cb.y, cb.damage, cb.splashRadius, false, true);
      } else {
        remaining.push(cb);
      }
    }
    this.pendingClusterBombs = remaining;
  }

  _addLightFlash(x, y, radius = 90, ttlMs = 180) {
    if (this.lightFlashes.length >= 24) {
      this.lightFlashes.shift();
    }
    this.lightFlashes.push({
      x,
      y,
      radius,
      ttlMs,
      maxTtlMs: ttlMs,
    });
  }

  _updateLightFlashes(deltaMs) {
    if (this.lightFlashes.length === 0) return;
    const next = [];
    for (const flash of this.lightFlashes) {
      flash.ttlMs -= deltaMs;
      if (flash.ttlMs > 0) next.push(flash);
    }
    this.lightFlashes = next;
  }

  _findNearestTarget(maxRange) {
    const px = this.player.x;
    const py = this.player.y;
    let best = null;
    let bestDist = maxRange;

    for (const target of this._getCombatTargets()) {
      const d = Math.hypot(target.x - px, target.y - py) - (target.isBoss ? target.radius * 0.5 : 0);
      if (d <= bestDist) {
        bestDist = d;
        best = target;
      }
    }
    return best;
  }

  _firePriceTag(angle, damage, isTier2) {
    const spawnDist = 18;
    const sx = this.player.x + Math.cos(angle) * spawnDist;
    const sy = this.player.y + Math.sin(angle) * spawnDist;

    const proj = this.physics.add.sprite(sx, sy, 'price_tag').setDepth(16);
    this.projectiles.add(proj);
    proj.body.setSize(16, 10, true);

    const speed = WEAPONS.pricing_gun.projectileSpeed;
    proj.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
    proj.setRotation(angle);
    proj.damage = damage;
    proj.ttlMs = 1400;

    this._spawnFlare(sx, sy, 0xfde047, 26);
    this.sfx.playPriceTag(isTier2, sx, this.player?.x);
  }

  _updateProjectiles(deltaMs) {
    if (!this.projectiles) return;
    const px = this.player?.x ?? 0;
    const py = this.player?.y ?? 0;
    const dtSec = deltaMs / 1000;

    for (const proj of [...this.projectiles.getChildren()]) {
      if (!proj.active) continue;
      proj.ttlMs -= deltaMs;
      if (proj.isBomb && proj.spinRate) {
        proj.rotation += proj.spinRate * dtSec;
      }
      if (proj.ttlMs <= 0 || Math.hypot(proj.x - px, proj.y - py) > PROJECTILE_MAX_DISTANCE_PX) {
        if (proj.isBomb) {
          this._explodeCanBomb(proj);
        } else {
          proj.destroy();
        }
      }
    }
  }

  _onProjectileHitObstacle(proj) {
    if (!proj?.active) return;
    if (proj.isBomb) {
      this._explodeCanBomb(proj);
      return;
    }
    if (this.shelfThudCooldownMs <= 0) {
      this.sfx.playShelfThud(proj.x, this.player?.x);
      this.shelfThudCooldownMs = 65;
    }
    this._spawnSparks(proj.x, proj.y, 0xfacc15, 3);
    proj.destroy();
  }

  _onProjectileHitEnemy(proj, enemy) {
    if (!proj?.active || !enemy?.active || enemy.isDead) return;
    if (proj.isBomb) {
      this._explodeCanBomb(proj);
      return;
    }
    const dmg = proj.damage || 12;
    this._spawnSparks(proj.x, proj.y, 0xfef08a, 4);
    proj.destroy();
    this._damageEnemy(enemy, dmg);
  }

  _onEnemyHitObstacle(enemy) {
    if (!enemy?.active || enemy.isDead) return;
    if (enemy.enemyType === 'spoiled_soda' && enemy.aiState === 'charge') {
      enemy.aiState = 'recover';
      enemy.aiTimerMs = ENEMIES.spoiled_soda.recoverMs;
      enemy.setVelocity(0, 0);
      enemy.setRotation(0);
      enemy.setScale(enemy.baseScaleX, enemy.baseScaleY);
      clearSpriteTint(enemy);
      this.sfx.playShelfThud(enemy.x, this.player?.x);
      this._spawnSmoke(enemy.x, enemy.y, 0xfda4af, 3);
      this._spawnSparks(enemy.x, enemy.y, 0xfb7185, 5);
    }
  }

  _onEnemyTouchPlayer(_player, enemy) {
    if (!this.combatActive || this.invulnTimerMs > 0) return;
    if (!enemy?.active || enemy.isDead) return;
    this._applyPlayerDamage(enemy.damage);
  }

  _applyPlayerDamage(amount) {
    if (!this.combatActive) return;
    const damage = Math.max(0, Math.round(amount));
    this.playerStats.hp = Math.max(0, this.playerStats.hp - damage);
    this.invulnTimerMs = PLAYER_BASE_STATS.invulnMs;
    this.playerHitFlashMs = 150;

    this.cameras?.main?.shake?.(110, 0.0045);
    this.sfx.playPlayerHit();
    this._spawnFloatingText(this.player.x, this.player.y - 18, `-${damage}`, '#dc2626');

    this.bus?.emit(EVENTS.PLAYER_DAMAGED, {
      hp: this.playerStats.hp,
      maxHp: this.playerStats.maxHp,
      damage,
      combatTimeElapsed: this.combatTimeElapsed,
    });
  }

  _damageEnemy(enemy, amount, { skipHitSfx = false } = {}) {
    if (!enemy?.active || enemy.isDead) return false;
    const dmg = Math.max(1, Math.round(amount));
    enemy.hp -= dmg;
    enemy.hitFlashTimerMs = 85;
    applyFillFlash(enemy, 0xffffff);

    if (enemy.hp > 0) {
      if (!skipHitSfx) {
        this.sfx.playEnemyHit(enemy.enemyType, enemy.x, this.player?.x);
      }
      return false;
    }

    enemy.isDead = true;
    const { enemyType, credits, xp, x, y } = enemy;
    const popColor =
      enemyType === 'frozen_meal'
        ? 0x0ea5e9
        : enemyType === 'spoiled_soda'
          ? 0xf43f5e
          : 0x65a30d;

    this._spawnFloorSplat(x, y, enemyType);
    this._spawnSmoke(x, y, popColor, enemyType === 'frozen_meal' ? 4 : 2);
    this._spawnSparks(x, y, popColor, 7);
    this._spawnFlare(x, y, popColor, enemyType === 'frozen_meal' ? 54 : 38);
    this._spawnFloatingText(x, y - 12, `+$${credits}`, '#facc15');
    this.sfx.playEnemyDefeat(enemyType, x, this.player?.x);

    enemy.destroy();

    this.bus?.emit(EVENTS.ENEMY_DEFEATED, {
      type: enemyType,
      credits,
      xp,
      x,
      y,
    });
    return true;
  }

  _recordDominoImpact(target, damage) {
    this.dominoHitsTotal += 1;
    this.sfx.playDominoHit(target.x, this.player?.x);
    this._spawnFloatingText(target.x, target.y - 16, 'DOMINO!', '#f59e0b');
    this._spawnSparks(target.x, target.y, 0xfb923c, 6);
    this._spawnFlare(target.x, target.y, 0xfacc15, 52);
    this.activeRingCues.push({
      x: target.x,
      y: target.y,
      radius: target.radius + 8,
      maxGrow: 22,
      color: 0xfacc15,
      lineWidth: 3,
      ttlMs: 220,
      maxTtlMs: 220,
    });
    this._damageEnemy(target, damage, { skipHitSfx: true });
  }

  // --- Enemy Update & Recycling ---

  _updateEnemies(deltaMs) {
    const living = this._getLivingEnemies();
    if (living.length === 0) return;

    const px = this.player.x;
    const py = this.player.y;

    // 1. Recycle enemies that fell > 950px behind the player back onto the active frontier
    for (const enemy of living) {
      if (!enemy.active || enemy.isDead) continue;
      if (Math.hypot(enemy.x - px, enemy.y - py) > ENEMY_RECYCLE_DISTANCE_PX) {
        const pt = this._findFrontierSpawnPoint(enemy.radius + 6, 360, 520);
        enemy.setPosition(pt.x, pt.y);
        enemy.body?.reset?.(pt.x, pt.y);
        enemy.knockbackTimerMs = 0;
        enemy.domino = null;
        if (enemy.enemyType === 'spoiled_soda') {
          enemy.aiState = 'approach';
          enemy.aiTimerMs = 0;
        }
        this._resolveShelfOverlaps(enemy, enemy.radius);
      }
    }

    // 2. Slow timers, knockback + Tier-2 Cart Domino propagation
    for (const enemy of this._getLivingEnemies()) {
      if (!enemy.active || enemy.isDead) continue;
      if (enemy.slowTimerMs > 0) {
        enemy.slowTimerMs = Math.max(0, enemy.slowTimerMs - deltaMs);
        if (enemy.slowTimerMs === 0) {
          enemy.slowFactor = 1;
        }
      }

      if (enemy.hitFlashTimerMs > 0) {
        enemy.hitFlashTimerMs = Math.max(0, enemy.hitFlashTimerMs - deltaMs);
        if (enemy.hitFlashTimerMs === 0 && enemy.aiState !== 'windup') {
          if (enemy.slowTimerMs > 0) {
            enemy.setTint?.(0x7dd3fc);
            enemy.setTintMode?.(Phaser.TintModes.MULTIPLY);
          } else {
            clearSpriteTint(enemy);
          }
        }
      } else if (enemy.slowTimerMs > 0 && enemy.aiState !== 'windup') {
        enemy.setTint?.(0x7dd3fc);
        enemy.setTintMode?.(Phaser.TintModes.MULTIPLY);
      } else if (enemy.aiState !== 'windup' && enemy.tintTopLeft !== 0xffffff) {
        clearSpriteTint(enemy);
      }

      if (enemy.knockbackTimerMs > 0) {
        enemy.knockbackTimerMs = Math.max(0, enemy.knockbackTimerMs - deltaMs);
        enemy.setVelocity(enemy.knockbackVx, enemy.knockbackVy);

        if (enemy.domino?.active) {
          this._checkDominoChain(enemy, living);
        }

        if (enemy.knockbackTimerMs === 0) {
          enemy.domino = null;
        }
      }
    }

    // 3. Normal / AI steering
    for (const enemy of this._getLivingEnemies()) {
      if (enemy.knockbackTimerMs > 0) continue;

      if (enemy.enemyType === 'spoiled_soda') {
        this._updateSpoiledSodaAI(enemy, deltaMs, px, py);
      } else {
        this._steerTowardPlayer(enemy, deltaMs, px, py, enemy.baseSpeed);
        const wobble = Math.sin(this.combatTimeElapsed * 7.5 + enemy.wobblePhase) * 0.08;
        enemy.setRotation(wobble);
        if (Math.abs(px - enemy.x) > 10) {
          enemy.setFlipX(px < enemy.x);
        }
      }
    }

    // 4. Soft separation & exact circle-vs-AABB shelf overlap cleanup
    this._applySoftEnemySeparation();
    for (const enemy of this._getLivingEnemies()) {
      this._resolveShelfOverlaps(enemy, enemy.radius);
    }
  }

  _checkDominoChain(flyingEnemy, allEnemies) {
    const domino = flyingEnemy.domino;
    if (!domino?.active) return;

    const cartDef = WEAPONS.cart;
    for (const other of allEnemies) {
      if (!other.active || other.isDead || domino.hitSet.has(other)) continue;
      const dist = Math.hypot(other.x - flyingEnemy.x, other.y - flyingEnemy.y);
      if (dist > flyingEnemy.radius + other.radius + 8) continue;

      domino.hitSet.add(other);
      domino.active = false;

      const dx = other.x - flyingEnemy.x;
      const dy = other.y - flyingEnemy.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = len > 0.5 ? dx / len : domino.dirX;
      const ny = len > 0.5 ? dy / len : domino.dirY;

      const dKb =
        cartDef.dominoKnockbackSpeed *
        this.playerStats.knockbackMultiplier *
        other.knockbackResist;
      other.knockbackVx = nx * dKb;
      other.knockbackVy = ny * dKb;
      other.knockbackTimerMs = cartDef.dominoKnockbackMs;
      other.setVelocity(other.knockbackVx, other.knockbackVy);

      if (domino.depth < 2) {
        other.domino = {
          active: true,
          damage: domino.damage,
          dirX: nx,
          dirY: ny,
          hitSet: domino.hitSet,
          depth: domino.depth + 1,
        };
      }

      this._recordDominoImpact(other, domino.damage);
      break;
    }
  }

  _steerTowardPlayer(enemy, deltaMs, px, py, speed) {
    const slowMult = enemy.slowTimerMs > 0 ? (enemy.slowFactor || 0.62) : 1;
    const effectiveSpeed = speed * slowMult;
    const dx = px - enemy.x;
    const dy = py - enemy.y;
    const dist = Math.hypot(dx, dy) || 1;
    let vx = (dx / dist) * effectiveSpeed;
    let vy = (dy / dist) * effectiveSpeed;

    const body = enemy.body;
    if (body) {
      const blockedX = (body.blocked.left && vx < 0) || (body.blocked.right && vx > 0);
      const blockedY = (body.blocked.up && vy < 0) || (body.blocked.down && vy > 0);

      if (blockedX) {
        const tangentY = Math.abs(dy) > 12 ? Math.sign(dy) : enemy.slideDir;
        vy = tangentY * effectiveSpeed;
        vx = (dx / dist) * effectiveSpeed * 0.2;
      } else if (blockedY) {
        const tangentX = Math.abs(dx) > 12 ? Math.sign(dx) : enemy.slideDir;
        vx = tangentX * effectiveSpeed;
        vy = (dy / dist) * effectiveSpeed * 0.2;
      }

      enemy.stuckCheckMs += deltaMs;
      if (enemy.stuckCheckMs >= 260) {
        const moved = Math.hypot(enemy.x - enemy.lastCheckX, enemy.y - enemy.lastCheckY);
        if (moved < 4) {
          enemy.slideDir *= -1;
        }
        enemy.lastCheckX = enemy.x;
        enemy.lastCheckY = enemy.y;
        enemy.stuckCheckMs = 0;
      }
    }

    enemy.setVelocity(vx, vy);
  }

  _updateSpoiledSodaAI(enemy, deltaMs, px, py) {
    const def = ENEMIES.spoiled_soda;
    const dist = Math.hypot(px - enemy.x, py - enemy.y);

    if (enemy.aiState === 'approach') {
      if (dist <= def.triggerRange && this._hasLineOfSight(enemy.x, enemy.y, px, py)) {
        enemy.aiState = 'windup';
        enemy.aiTimerMs = def.windupMs;
        enemy.chargeAngle = Math.atan2(py - enemy.y, px - enemy.x);
        enemy.setVelocity(0, 0);
        this.sfx.playSodaCharge(enemy.x, this.player?.x);
        return;
      }
      this._steerTowardPlayer(enemy, deltaMs, px, py, enemy.baseSpeed || def.speed);
      enemy.setRotation(Math.sin(this.combatTimeElapsed * 8.5 + enemy.wobblePhase) * 0.08);
      if (Math.abs(px - enemy.x) > 10) {
        enemy.setFlipX(px < enemy.x);
      }
      return;
    }

    if (enemy.aiState === 'windup') {
      enemy.aiTimerMs -= deltaMs;
      enemy.setVelocity(0, 0);

      if (enemy.aiTimerMs > def.windupMs - 220) {
        enemy.chargeAngle = Math.atan2(py - enemy.y, px - enemy.x);
      }

      const shakeAngle = Math.sin(enemy.aiTimerMs * 0.095) * 0.22;
      const bulge = 1.06 + Math.sin(enemy.aiTimerMs * 0.12) * 0.08;
      enemy.setRotation(shakeAngle);
      enemy.setScale(enemy.baseScaleX * bulge, enemy.baseScaleY * bulge);
      applyFillFlash(enemy, Math.floor(enemy.aiTimerMs / 75) % 2 === 0 ? 0xfb7185 : 0xffffff);

      if (enemy.aiTimerMs <= 0) {
        enemy.setRotation(0);
        enemy.setScale(enemy.baseScaleX, enemy.baseScaleY);
        clearSpriteTint(enemy);
        enemy.aiState = 'charge';
        enemy.aiTimerMs = def.chargeMs;
        enemy.foamAccumMs = 0;
      }
      return;
    }

    if (enemy.aiState === 'charge') {
      enemy.aiTimerMs -= deltaMs;
      const chargeSpeed = enemy.chargeSpeed || def.chargeSpeed;
      enemy.setVelocity(
        Math.cos(enemy.chargeAngle) * chargeSpeed,
        Math.sin(enemy.chargeAngle) * chargeSpeed
      );
      enemy.setRotation(Math.cos(enemy.chargeAngle) * 0.14);

      enemy.foamAccumMs += deltaMs;
      if (enemy.foamAccumMs >= 55) {
        enemy.foamAccumMs = 0;
        this._spawnSmoke(enemy.x, enemy.y, 0xfda4af, 2);
      }

      if (enemy.aiTimerMs <= 0) {
        enemy.setRotation(0);
        enemy.aiState = 'recover';
        enemy.aiTimerMs = def.recoverMs;
        enemy.setVelocity(0, 0);
      }
      return;
    }

    enemy.aiTimerMs -= deltaMs;
    enemy.setVelocity(0, 0);
    enemy.setRotation(0);
    enemy.setScale(enemy.baseScaleX, enemy.baseScaleY);
    enemy.setAlpha(0.82);
    if (enemy.aiTimerMs <= 0) {
      enemy.setAlpha(1);
      enemy.aiState = 'approach';
    }
  }

  _hasLineOfSight(x1, y1, x2, y2) {
    const obstacles = this._getActiveObstacles();
    if (obstacles.length === 0) return true;
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(1, Math.ceil(dist / 18));

    for (let i = 1; i < steps; i += 1) {
      const t = i / steps;
      const x = x1 + (x2 - x1) * t;
      const y = y1 + (y2 - y1) * t;
      for (const obs of obstacles) {
        if (x >= obs.x && x <= obs.x + obs.width && y >= obs.y && y <= obs.y + obs.height) {
          return false;
        }
      }
    }
    return true;
  }

  _entityOverlapsAnyObstacle(entity, radius) {
    for (const obs of this._getActiveObstacles()) {
      const cx = Math.max(obs.x, Math.min(entity.x, obs.x + obs.width));
      const cy = Math.max(obs.y, Math.min(entity.y, obs.y + obs.height));
      const dx = entity.x - cx;
      const dy = entity.y - cy;
      if (dx * dx + dy * dy < radius * radius) {
        return true;
      }
    }
    return false;
  }

  _isWalkableCircle(x, y, radius) {
    for (const obs of this._getActiveObstacles()) {
      const cx = Math.max(obs.x, Math.min(x, obs.x + obs.width));
      const cy = Math.max(obs.y, Math.min(y, obs.y + obs.height));
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy < radius * radius) {
        return false;
      }
    }
    return true;
  }

  _applySoftEnemySeparation() {
    const living = this._getLivingEnemies();
    for (let i = 0; i < living.length; i += 1) {
      const a = living[i];
      if (a.knockbackTimerMs > 0) continue;

      for (let j = i + 1; j < living.length; j += 1) {
        const b = living[j];
        if (b.knockbackTimerMs > 0) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius - 1;
        if (dist >= minDist) continue;

        const overlap = minDist - dist;
        const nx = dist > 0.01 ? dx / dist : Math.cos(i + j);
        const ny = dist > 0.01 ? dy / dist : Math.sin(i + j);

        const totalMass = a.massWeight + b.massWeight;
        const pushA = (overlap * 0.45 * b.massWeight) / totalMass;
        const pushB = (overlap * 0.45 * a.massWeight) / totalMass;

        const nax = a.x - nx * pushA;
        const nay = a.y - ny * pushA;
        if (this._isWalkableCircle(nax, nay, a.radius - 1)) {
          a.setPosition(nax, nay);
        }

        const nbx = b.x + nx * pushB;
        const nby = b.y + ny * pushB;
        if (this._isWalkableCircle(nbx, nby, b.radius - 1)) {
          b.setPosition(nbx, nby);
        }
      }
    }
  }

  _resolveShelfOverlaps(entity, radius) {
    if (!entity?.active) return false;

    const obstacles = this._getActiveObstacles();
    if (obstacles.length === 0) return false;

    let x = entity.x;
    let y = entity.y;
    let adjusted = false;

    for (const obs of obstacles) {
      const left = obs.x;
      const right = obs.x + obs.width;
      const top = obs.y;
      const bottom = obs.y + obs.height;

      const closestX = Math.max(left, Math.min(x, right));
      const closestY = Math.max(top, Math.min(y, bottom));
      const dx = x - closestX;
      const dy = y - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq >= radius * radius) continue;

      adjusted = true;
      if (distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist + 0.5;
        x += (dx / dist) * push;
        y += (dy / dist) * push;
      } else {
        const dLeft = Math.abs(x - left);
        const dRight = Math.abs(right - x);
        const dTop = Math.abs(y - top);
        const dBottom = Math.abs(bottom - y);
        const minPen = Math.min(dLeft, dRight, dTop, dBottom);
        if (minPen === dLeft) x = left - radius - 0.5;
        else if (minPen === dRight) x = right + radius + 0.5;
        else if (minPen === dTop) y = top - radius - 0.5;
        else y = bottom + radius + 0.5;
      }
    }

    if (adjusted) {
      entity.setPosition(x, y);
      entity.body?.updateFromGameObject?.();
      if (!entity.isBoss && entity.enemyType === 'spoiled_soda' && entity.aiState === 'charge') {
        this._onEnemyHitObstacle(entity);
      } else if (entity.isBoss && entity.attackStyle === 'slam_dash' && entity.aiState === 'charge') {
        this._onBossHitObstacle(entity);
      }
    }
    return adjusted;
  }

  _countEnemyShelfOverlaps() {
    const obstacles = this._getActiveObstacles();
    if (obstacles.length === 0) return 0;

    let overlaps = 0;
    for (const enemy of this._getCombatTargets()) {
      const r = Math.max(1, (enemy.radius || 10) - 1);
      for (const obs of obstacles) {
        const cx = Math.max(obs.x, Math.min(enemy.x, obs.x + obs.width));
        const cy = Math.max(obs.y, Math.min(enemy.y, obs.y + obs.height));
        const dx = enemy.x - cx;
        const dy = enemy.y - cy;
        if (dx * dx + dy * dy < r * r) {
          overlaps += 1;
          break;
        }
      }
    }
    return overlaps;
  }

  // --- Visual Effects & Telegraphs ---

  _spawnSparks(x, y, colorHex, count) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 55 + Math.random() * 135;
      const key = i % 2 === 0 ? 'fx_spark' : 'fx_circle';
      const sprite = this.add.image(x, y, key).setDepth(19).setTint(colorHex);
      sprite.setBlendMode?.(Phaser.BlendModes.ADD);
      const targetSize = 18 + Math.random() * 14;
      const scale = targetSize / (sprite.width || 512);
      sprite.setScale(scale);
      sprite.setRotation(angle);

      const ttlMs = 200 + Math.random() * 130;
      this.fxParticles.push({
        sprite,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        ttlMs,
        maxTtlMs: ttlMs,
        startAlpha: 0.9,
        growRate: 0,
      });
    }
  }

  _spawnSmoke(x, y, colorHex, count) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 22 + Math.random() * 48;
      const sprite = this.add.image(x, y, 'fx_smoke').setDepth(18).setTint(colorHex);
      const targetSize = 20 + Math.random() * 14;
      const scale = targetSize / (sprite.width || 512);
      sprite.setScale(scale);
      sprite.setRotation(Math.random() * Math.PI * 2);

      const ttlMs = 280 + Math.random() * 140;
      this.fxParticles.push({
        sprite,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        ttlMs,
        maxTtlMs: ttlMs,
        startAlpha: 0.52,
        growRate: scale * 0.9,
      });
    }
  }

  _spawnFlare(x, y, colorHex, targetSize = 44) {
    const sprite = this.add.image(x, y, 'fx_flare').setDepth(20).setTint(colorHex);
    sprite.setBlendMode?.(Phaser.BlendModes.ADD);
    const scale = targetSize / (sprite.width || 512);
    sprite.setScale(scale);
    this.fxParticles.push({
      sprite,
      vx: 0,
      vy: 0,
      ttlMs: 140,
      maxTtlMs: 140,
      startAlpha: 0.85,
      growRate: scale * 1.4,
    });
  }

  _spawnFloorSplat(x, y, kind) {
    while (this.floorDecals.length >= MAX_FLOOR_DECALS) {
      const oldest = this.floorDecals.shift();
      oldest?.sprite?.destroy?.();
    }

    const key = SPLAT_KEYS[Math.floor(Math.random() * SPLAT_KEYS.length)];
    const color = SPLAT_COLORS[kind] || 0x84cc16;
    const targetSize = kind === 'boss' ? 74 : kind === 'frozen_meal' ? 56 : kind === 'spoiled_soda' ? 44 : 38;
    const sprite = this.add
      .image(x, y, key)
      .setDepth(3)
      .setTint(color)
      .setAlpha(0.45)
      .setRotation(Math.random() * Math.PI * 2);
    sprite.setScale(targetSize / (sprite.width || 256));

    this.floorDecals.push({
      sprite,
      ttlMs: FLOOR_DECAL_TTL_MS,
      maxTtlMs: FLOOR_DECAL_TTL_MS,
      startAlpha: 0.45,
    });
  }

  _spawnFloatingText(x, y, label, color) {
    const text = this.add
      .text(x, y, label, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color,
        stroke: '#0f172a',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(21);

    this.floatingTexts.push({
      text,
      vy: -36,
      ttlMs: 560,
      maxTtlMs: 560,
    });
  }

  _updateVisualCues(deltaMs) {
    const dtSec = deltaMs / 1000;

    // Update particles
    const nextParticles = [];
    for (const p of this.fxParticles) {
      p.ttlMs -= deltaMs;
      if (p.ttlMs <= 0) {
        p.sprite.destroy();
        continue;
      }
      p.sprite.x += p.vx * dtSec;
      p.sprite.y += p.vy * dtSec;
      if (p.growRate) {
        p.sprite.setScale(p.sprite.scaleX + p.growRate * dtSec);
      }
      const ratio = Math.max(0, p.ttlMs / p.maxTtlMs);
      p.sprite.setAlpha(ratio * (p.startAlpha ?? 1));
      nextParticles.push(p);
    }
    this.fxParticles = nextParticles;

    // Fade floor splat decals
    const nextDecals = [];
    for (const decal of this.floorDecals) {
      decal.ttlMs -= deltaMs;
      if (decal.ttlMs <= 0) {
        decal.sprite.destroy();
        continue;
      }
      const ratio = Math.max(0, decal.ttlMs / decal.maxTtlMs);
      decal.sprite.setAlpha(ratio * decal.startAlpha);
      nextDecals.push(decal);
    }
    this.floorDecals = nextDecals;

    // Update floating texts
    const nextTexts = [];
    for (const ft of this.floatingTexts) {
      ft.ttlMs -= deltaMs;
      if (ft.ttlMs <= 0) {
        ft.text.destroy();
        continue;
      }
      ft.text.y += ft.vy * dtSec;
      ft.text.setAlpha(Math.max(0, ft.ttlMs / ft.maxTtlMs));
      nextTexts.push(ft);
    }
    this.floatingTexts = nextTexts;

    // Draw windup telegraphs (Spoiled Soda & Pallet Golem / Soda Baron)
    this.telegraphGraphics.clear();
    for (const enemy of this._getLivingEnemies()) {
      if (enemy.enemyType === 'spoiled_soda' && enemy.aiState === 'windup') {
        this._drawDashTelegraph(enemy.x, enemy.y, enemy.chargeAngle, 240, 0xef4444);
      }
    }
    if (this.activeBoss?.active && !this.activeBoss.isDead && this.activeBoss.aiState === 'windup') {
      if (this.activeBoss.attackStyle === 'slam_dash') {
        this._drawDashTelegraph(this.activeBoss.x, this.activeBoss.y, this.activeBoss.chargeAngle, 300, 0xf97316);
      } else if (this.activeBoss.attackStyle === 'fizz_nova') {
        const count = MINI_BOSSES[this.activeBoss.bossId]?.novaCount || 8;
        for (let i = 0; i < count; i += 1) {
          const angle = this.activeBoss.chargeAngle + (i / count) * Math.PI * 2;
          this._drawDashTelegraph(this.activeBoss.x, this.activeBoss.y, angle, 180, 0xe11d48);
        }
      } else {
        this.telegraphGraphics.lineStyle(3, 0x0284c7, 0.8);
        this.telegraphGraphics.strokeCircle(this.activeBoss.x, this.activeBoss.y, 165);
      }
    }

    // Draw Frozen Meal frost aura, Cart swing arcs, and shockwave rings
    this.cueGraphics.clear();
    for (const enemy of this._getLivingEnemies()) {
      if (enemy.enemyType === 'frozen_meal') {
        const pulse = 0.45 + 0.2 * Math.sin(this.combatTimeElapsed * 5 + enemy.x * 0.05);
        this.cueGraphics.lineStyle(2, 0x0ea5e9, pulse);
        this.cueGraphics.strokeCircle(enemy.x, enemy.y, enemy.radius + 5);
      }
    }

    const nextArcs = [];
    for (const arc of this.activeArcCues) {
      arc.ttlMs -= deltaMs;
      if (arc.ttlMs <= 0) continue;
      const alpha = arc.ttlMs / arc.maxTtlMs;
      const isMop = arc.style === 'mop';
      const outerColor = isMop
        ? (arc.isTier2 ? 0x06b6d4 : 0x0ea5e9)
        : (arc.isTier2 ? 0xd97706 : 0x0284c7);
      const innerColor = isMop
        ? (arc.isTier2 ? 0xbae6fd : 0x7dd3fc)
        : (arc.isTier2 ? 0xfacc15 : 0x38bdf8);

      this.cueGraphics.lineStyle(isMop ? 14 : 12, outerColor, alpha * 0.56);
      this.cueGraphics.beginPath();
      this.cueGraphics.arc(arc.x, arc.y, arc.range * 0.72, arc.angle - arc.halfArc, arc.angle + arc.halfArc, false);
      this.cueGraphics.strokePath();

      this.cueGraphics.lineStyle(4, innerColor, alpha * 0.88);
      this.cueGraphics.beginPath();
      this.cueGraphics.arc(arc.x, arc.y, arc.range * 0.86, arc.angle - arc.halfArc * 0.9, arc.angle + arc.halfArc * 0.9, false);
      this.cueGraphics.strokePath();

      nextArcs.push(arc);
    }
    this.activeArcCues = nextArcs;

    const nextBeams = [];
    for (const beam of this.activeBeamCues) {
      beam.ttlMs -= deltaMs;
      if (beam.ttlMs <= 0) continue;
      const alpha = beam.ttlMs / beam.maxTtlMs;
      this.cueGraphics.lineStyle(beam.isTier2 ? 11 : 9, 0xdc2626, alpha * 0.55);
      this.cueGraphics.lineBetween(beam.x1, beam.y1, beam.x2, beam.y2);
      this.cueGraphics.lineStyle(5, 0xf87171, alpha * 0.85);
      this.cueGraphics.lineBetween(beam.x1, beam.y1, beam.x2, beam.y2);
      this.cueGraphics.lineStyle(2.2, 0xffffff, alpha);
      this.cueGraphics.lineBetween(beam.x1, beam.y1, beam.x2, beam.y2);
      this.cueGraphics.fillStyle(0xffffff, alpha * 0.95);
      this.cueGraphics.fillCircle(beam.x1, beam.y1, 4.5);
      this.cueGraphics.fillStyle(0xf87171, alpha * 0.9);
      this.cueGraphics.fillCircle(beam.x2, beam.y2, 5.5);
      nextBeams.push(beam);
    }
    this.activeBeamCues = nextBeams;

    const nextRings = [];
    for (const ring of this.activeRingCues) {
      ring.ttlMs -= deltaMs;
      if (ring.ttlMs <= 0) continue;
      const progress = 1 - ring.ttlMs / ring.maxTtlMs;
      const grow = ring.maxGrow ?? 20;
      this.cueGraphics.lineStyle(ring.lineWidth ?? 3, ring.color, 1 - progress);
      this.cueGraphics.strokeCircle(ring.x, ring.y, ring.radius + progress * grow);
      nextRings.push(ring);
    }
    this.activeRingCues = nextRings;

    // Render pulsing cyan portal halo + offscreen direction arrow
    this._renderPortalVisuals();
  }

  _traceRaycastPoly(ctx, poly, toSX, toSY, includeOrigin = true) {
    if (!poly || !poly.points || poly.points.length < 2) return false;
    ctx.beginPath();
    if (includeOrigin) {
      ctx.moveTo(toSX(poly.origin.x), toSY(poly.origin.y));
      for (let i = 0; i < poly.points.length; i += 1) {
        const pt = poly.points[i];
        ctx.lineTo(toSX(pt.x), toSY(pt.y));
      }
    } else {
      const first = poly.points[0];
      ctx.moveTo(toSX(first.x), toSY(first.y));
      for (let i = 1; i < poly.points.length; i += 1) {
        const pt = poly.points[i];
        ctx.lineTo(toSX(pt.x), toSY(pt.y));
      }
    }
    ctx.closePath();
    return true;
  }

  _renderDarknessOverlay() {
    if (!this.darknessOverlay || !this.darknessCanvasTex) return;
    if (this.darknessAlpha <= 0.01) {
      this.darknessOverlay.setVisible(false);
      this.lightTintOverlay?.setVisible(false);
      return;
    }

    this.darknessOverlay.setVisible(true);
    this.lightTintOverlay?.setVisible(true);

    const ctx = this.darknessCanvasTex.getContext?.();
    if (!ctx) return;
    const tintCtx = this.lightTintCanvasTex?.getContext?.() || null;

    const cam = this.cameras?.main;
    const zoom = cam?.zoom || 1;
    // Compensate for Phaser's camera zoom transform on scrollFactor(0) overlays
    const dispW = VIEWPORT_CONFIG.width / zoom;
    const dispH = VIEWPORT_CONFIG.height / zoom;
    this.darknessOverlay.setDisplaySize(dispW, dispH);
    this.lightTintOverlay?.setDisplaySize(dispW, dispH);

    const viewW = dispW;
    const viewH = dispH;
    const useWorldView =
      cam?.worldView &&
      cam.worldView.width > 0 &&
      Math.abs(cam.worldView.width - viewW) < 2 &&
      !this.introActive;
    const viewX = useWorldView
      ? cam.worldView.x
      : (cam?.scrollX ?? 0) + VIEWPORT_CONFIG.width * 0.5 - viewW * 0.5;
    const viewY = useWorldView
      ? cam.worldView.y
      : (cam?.scrollY ?? 0) + VIEWPORT_CONFIG.height * 0.5 - viewH * 0.5;
    const viewCenterX = viewX + viewW * 0.5;
    const viewCenterY = viewY + viewH * 0.5;

    const W = FLASHLIGHT_MASK_W;
    const H = FLASHLIGHT_MASK_H;
    const toSX = (wx) => ((wx - viewX) / viewW) * W;
    const toSY = (wy) => ((wy - viewY) / viewH) * H;
    const scaleFactor = W / viewW;
    const tintStrength = Math.min(1, this.darknessAlpha / 0.85);

    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = `rgba(4, 6, 16, ${Math.max(0, Math.min(1, this.darknessAlpha))})`;
    ctx.fillRect(0, 0, W, H);

    if (tintCtx) {
      tintCtx.globalCompositeOperation = 'source-over';
      tintCtx.clearRect(0, 0, W, H);
    }

    ctx.globalCompositeOperation = 'destination-out';

    const px = this.player?.x ?? SPAWN_PLAZA_CENTER.x;
    const py = this.player?.y ?? SPAWN_PLAZA_CENTER.y;
    const psx = toSX(px);
    const psy = toSY(py);
    const obstacles = this._activeObstacles;

    // 1. Raycasted 360° personal visibility aura around player (stops cleanly at shelf walls)
    const auraWorldR = 112;
    const auraScreenR = auraWorldR * scaleFactor;
    const auraPoly = computeRaycastCircle(px, py, auraWorldR, obstacles, {
      revealDepthPx: 8,
      arcSteps: 28,
    });

    ctx.save();
    if (this._traceRaycastPoly(ctx, auraPoly, toSX, toSY, false)) {
      ctx.clip();
      const auraGrad = ctx.createRadialGradient(
        psx,
        psy,
        auraScreenR * 0.2,
        psx,
        psy,
        auraScreenR
      );
      auraGrad.addColorStop(0, 'rgba(0, 0, 0, 1)');
      auraGrad.addColorStop(0.5, 'rgba(0, 0, 0, 0.82)');
      auraGrad.addColorStop(0.82, 'rgba(0, 0, 0, 0.28)');
      auraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = auraGrad;
      ctx.beginPath();
      ctx.arc(psx, psy, auraScreenR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    if (tintCtx) {
      tintCtx.save();
      if (this._traceRaycastPoly(tintCtx, auraPoly, toSX, toSY, false)) {
        tintCtx.clip();
        const auraTint = tintCtx.createRadialGradient(psx, psy, 6, psx, psy, auraScreenR);
        auraTint.addColorStop(0, `rgba(255, 234, 195, ${0.15 * tintStrength})`);
        auraTint.addColorStop(0.6, `rgba(255, 212, 155, ${0.06 * tintStrength})`);
        auraTint.addColorStop(1, 'rgba(255, 212, 155, 0)');
        tintCtx.fillStyle = auraTint;
        tintCtx.beginPath();
        tintCtx.arc(psx, psy, auraScreenR, 0, Math.PI * 2);
        tintCtx.fill();
      }
      tintCtx.restore();
    }

    // 2. Raycasted Directional Flashlight Cone (crisp wall shadows + warm volumetric beam)
    if (this.flashlightOn) {
      const coneWorldReach = 435;
      const coneScreenReach = coneWorldReach * scaleFactor;
      const aim = this.aimAngle;
      const halfCone = 0.56;
      const conePoly = computeRaycastCone(px, py, aim, halfCone, coneWorldReach, obstacles, {
        revealDepthPx: 10,
        arcSteps: 28,
      });

      const lampOx = toSX(px + Math.cos(aim) * 6);
      const lampOy = toSY(py + Math.sin(aim) * 6);

      ctx.save();
      if (this._traceRaycastPoly(ctx, conePoly, toSX, toSY, true)) {
        ctx.clip();
        for (const [halfRad, maxAlpha, reachMult] of [
          [halfCone, 0.72, 1.0],
          [0.41, 0.96, 0.98],
          [0.26, 1.0, 0.94],
        ]) {
          const r = coneScreenReach * reachMult;
          const grad = ctx.createRadialGradient(lampOx, lampOy, 8, lampOx, lampOy, r);
          grad.addColorStop(0, `rgba(0, 0, 0, ${maxAlpha})`);
          grad.addColorStop(0.5, `rgba(0, 0, 0, ${maxAlpha * 0.9})`);
          grad.addColorStop(0.82, `rgba(0, 0, 0, ${maxAlpha * 0.38})`);
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(lampOx, lampOy);
          ctx.arc(lampOx, lampOy, r, aim - halfRad, aim + halfRad);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();

      if (tintCtx) {
        tintCtx.save();
        if (this._traceRaycastPoly(tintCtx, conePoly, toSX, toSY, true)) {
          tintCtx.clip();
          const beamTint = tintCtx.createRadialGradient(
            lampOx,
            lampOy,
            6,
            lampOx,
            lampOy,
            coneScreenReach
          );
          beamTint.addColorStop(0, `rgba(255, 236, 194, ${0.28 * tintStrength})`);
          beamTint.addColorStop(0.42, `rgba(255, 214, 148, ${0.14 * tintStrength})`);
          beamTint.addColorStop(0.8, `rgba(251, 191, 36, ${0.05 * tintStrength})`);
          beamTint.addColorStop(1, 'rgba(251, 191, 36, 0)');
          tintCtx.fillStyle = beamTint;
          tintCtx.beginPath();
          tintCtx.moveTo(lampOx, lampOy);
          tintCtx.arc(lampOx, lampOy, coneScreenReach, aim - halfCone, aim + halfCone);
          tintCtx.closePath();
          tintCtx.fill();
        }
        tintCtx.restore();
      }
    }

    // 3. Raycasted Emergency Exit & Aisle Accent Lights (deep crimson/cyan shadow pools)
    const maxEmDist = Math.hypot(viewW, viewH) * 0.65;
    for (const entry of this.loadedChunks.values()) {
      for (const em of entry.emergencyLights || []) {
        if (
          Math.abs(em.x - viewCenterX) > maxEmDist ||
          Math.abs(em.y - viewCenterY) > maxEmDist
        ) {
          continue;
        }
        const pulse = 0.82 + 0.18 * Math.sin(this.lightPhaseSec * 2.6 + em.phase);
        const emPoly = computeRaycastCircle(em.x, em.y, em.radius, obstacles, {
          revealDepthPx: 8,
          arcSteps: 22,
        });
        const esx = toSX(em.x);
        const esy = toSY(em.y);
        const esr = em.radius * scaleFactor;

        ctx.save();
        if (this._traceRaycastPoly(ctx, emPoly, toSX, toSY, false)) {
          ctx.clip();
          const emGrad = ctx.createRadialGradient(esx, esy, 4, esx, esy, esr);
          emGrad.addColorStop(0, `rgba(0, 0, 0, ${0.58 * pulse})`);
          emGrad.addColorStop(0.52, `rgba(0, 0, 0, ${0.26 * pulse})`);
          emGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = emGrad;
          ctx.beginPath();
          ctx.arc(esx, esy, esr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        if (tintCtx) {
          const [r, g, b] = em.rgb;
          tintCtx.save();
          if (this._traceRaycastPoly(tintCtx, emPoly, toSX, toSY, false)) {
            tintCtx.clip();
            const cGrad = tintCtx.createRadialGradient(esx, esy, 2, esx, esy, esr);
            cGrad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.38 * pulse * tintStrength})`);
            cGrad.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, ${0.16 * pulse * tintStrength})`);
            cGrad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
            tintCtx.fillStyle = cGrad;
            tintCtx.beginPath();
            tintCtx.arc(esx, esy, esr, 0, Math.PI * 2);
            tintCtx.fill();
          }
          tintCtx.restore();
        }
      }
    }

    // 4. Raycasted Escalator Portal cyan beacon cutout
    if (this.activePortal) {
      const portalWorldR = 130;
      const prx = toSX(this.activePortal.x);
      const pry = toSY(this.activePortal.y);
      const prr = portalWorldR * scaleFactor;
      const portalPoly = computeRaycastCircle(
        this.activePortal.x,
        this.activePortal.y,
        portalWorldR,
        obstacles,
        { revealDepthPx: 8, arcSteps: 22 }
      );

      ctx.save();
      if (this._traceRaycastPoly(ctx, portalPoly, toSX, toSY, false)) {
        ctx.clip();
        const portalGrad = ctx.createRadialGradient(prx, pry, 10, prx, pry, prr);
        portalGrad.addColorStop(0, 'rgba(0, 0, 0, 0.94)');
        portalGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.45)');
        portalGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = portalGrad;
        ctx.beginPath();
        ctx.arc(prx, pry, prr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (tintCtx) {
        tintCtx.save();
        if (this._traceRaycastPoly(tintCtx, portalPoly, toSX, toSY, false)) {
          tintCtx.clip();
          const pTint = tintCtx.createRadialGradient(prx, pry, 6, prx, pry, prr);
          pTint.addColorStop(0, `rgba(56, 189, 248, ${0.34 * tintStrength})`);
          pTint.addColorStop(1, 'rgba(56, 189, 248, 0)');
          tintCtx.fillStyle = pTint;
          tintCtx.beginPath();
          tintCtx.arc(prx, pry, prr, 0, Math.PI * 2);
          tintCtx.fill();
        }
        tintCtx.restore();
      }
    }

    // 5. Raycasted Mini-Boss eerie aura cutout
    if (this.activeBoss?.active && !this.activeBoss.isDead) {
      const bossWorldR = 96;
      const brx = toSX(this.activeBoss.x);
      const bry = toSY(this.activeBoss.y);
      const brr = bossWorldR * scaleFactor;
      const bossPoly = computeRaycastCircle(
        this.activeBoss.x,
        this.activeBoss.y,
        bossWorldR,
        obstacles,
        { revealDepthPx: 8, arcSteps: 20 }
      );

      ctx.save();
      if (this._traceRaycastPoly(ctx, bossPoly, toSX, toSY, false)) {
        ctx.clip();
        const bossGrad = ctx.createRadialGradient(brx, bry, 8, brx, bry, brr);
        bossGrad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
        bossGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
        bossGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = bossGrad;
        ctx.beginPath();
        ctx.arc(brx, bry, brr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. Raycasted dynamic weapon/explosion light flashes
    for (const flash of this.lightFlashes) {
      const fx = toSX(flash.x);
      const fy = toSY(flash.y);
      const fr = Math.max(14, flash.radius * scaleFactor);
      const ratio = Math.max(0, flash.ttlMs / flash.maxTtlMs);
      const flashPoly = computeRaycastCircle(flash.x, flash.y, flash.radius, obstacles, {
        revealDepthPx: 8,
        arcSteps: 18,
      });

      ctx.save();
      if (this._traceRaycastPoly(ctx, flashPoly, toSX, toSY, false)) {
        ctx.clip();
        const fGrad = ctx.createRadialGradient(fx, fy, 4, fx, fy, fr);
        fGrad.addColorStop(0, `rgba(0, 0, 0, ${0.9 * ratio})`);
        fGrad.addColorStop(0.55, `rgba(0, 0, 0, ${0.42 * ratio})`);
        fGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.arc(fx, fy, fr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (tintCtx) {
        tintCtx.save();
        if (this._traceRaycastPoly(tintCtx, flashPoly, toSX, toSY, false)) {
          tintCtx.clip();
          const ftGrad = tintCtx.createRadialGradient(fx, fy, 4, fx, fy, fr);
          ftGrad.addColorStop(0, `rgba(253, 224, 71, ${0.32 * ratio * tintStrength})`);
          ftGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
          tintCtx.fillStyle = ftGrad;
          tintCtx.beginPath();
          tintCtx.arc(fx, fy, fr, 0, Math.PI * 2);
          tintCtx.fill();
        }
        tintCtx.restore();
      }
    }

    ctx.globalCompositeOperation = 'source-over';
    this.darknessCanvasTex.refresh?.();
    this.lightTintCanvasTex?.refresh?.();
  }

  _renderEnemyEyeGlows() {
    if (!this.eyeGlowGraphics) return;
    this.eyeGlowGraphics.clear();
    if (this.darknessAlpha < 0.4) return;

    const px = this.player?.x ?? SPAWN_PLAZA_CENTER.x;
    const py = this.player?.y ?? SPAWN_PLAZA_CENTER.y;
    const intensity = Math.min(1, (this.darknessAlpha - 0.35) / 0.45);

    for (const enemy of this._getLivingEnemies()) {
      if (Math.hypot(enemy.x - px, enemy.y - py) > 720) continue;
      const color =
        enemy.enemyType === 'frozen_meal'
          ? 0x38bdf8
          : enemy.enemyType === 'spoiled_soda'
            ? 0xef4444
            : 0xa3e635;
      const ang = Math.atan2(py - enemy.y, px - enemy.x);
      const fwd = enemy.enemyType === 'frozen_meal' ? 6 : 3.5;
      const spread = enemy.enemyType === 'frozen_meal' ? 6.5 : 3.8;
      const perpX = -Math.sin(ang) * spread;
      const perpY = Math.cos(ang) * spread;
      const cx = enemy.x + Math.cos(ang) * fwd;
      const cy = enemy.y + Math.sin(ang) * fwd - 2;

      this.eyeGlowGraphics.fillStyle(color, 0.36 * intensity);
      this.eyeGlowGraphics.fillCircle(cx + perpX, cy + perpY, 3.8);
      this.eyeGlowGraphics.fillCircle(cx - perpX, cy - perpY, 3.8);
      this.eyeGlowGraphics.fillStyle(color, 0.95 * intensity);
      this.eyeGlowGraphics.fillCircle(cx + perpX, cy + perpY, 1.7);
      this.eyeGlowGraphics.fillCircle(cx - perpX, cy - perpY, 1.7);
    }

    if (this.activeBoss?.active && !this.activeBoss.isDead) {
      const boss = this.activeBoss;
      const color =
        boss.bossId === 'boss_freezer_king'
          ? 0x38bdf8
          : boss.bossId === 'boss_soda_baron'
            ? 0xf472b6
            : 0xef4444;
      const ang = Math.atan2(py - boss.y, px - boss.x);
      const cx = boss.x + Math.cos(ang) * 10;
      const cy = boss.y + Math.sin(ang) * 10 - 6;
      const perpX = -Math.sin(ang) * 10;
      const perpY = Math.cos(ang) * 10;

      this.eyeGlowGraphics.fillStyle(color, 0.42 * intensity);
      this.eyeGlowGraphics.fillCircle(cx + perpX, cy + perpY, 6.2);
      this.eyeGlowGraphics.fillCircle(cx - perpX, cy - perpY, 6.2);
      this.eyeGlowGraphics.fillStyle(0xffffff, 0.95 * intensity);
      this.eyeGlowGraphics.fillCircle(cx + perpX, cy + perpY, 2.5);
      this.eyeGlowGraphics.fillCircle(cx - perpX, cy - perpY, 2.5);
    }
  }

  _renderPortalVisuals() {
    if (!this.portalGraphics) return;
    this.portalGraphics.clear();
    if (!this.activePortal) return;

    const pulse = 0.65 + 0.35 * Math.sin(this.combatTimeElapsed * 6);
    const haloRadius = 36 + Math.sin(this.combatTimeElapsed * 5) * 4;
    this.portalGraphics.lineStyle(3.5, 0x06b6d4, pulse);
    this.portalGraphics.strokeCircle(this.activePortal.x, this.activePortal.y, haloRadius);
    this.portalGraphics.lineStyle(2, 0xfacc15, pulse * 0.8);
    this.portalGraphics.strokeCircle(this.activePortal.x, this.activePortal.y, haloRadius + 6);

    const px = this.player?.x ?? 0;
    const py = this.player?.y ?? 0;
    const dx = this.activePortal.x - px;
    const dy = this.activePortal.y - py;
    const halfViewW = 1120 / (CAMERA_CONFIG.combatZoom * 2) - 42;
    const halfViewH = 720 / (CAMERA_CONFIG.combatZoom * 2) - 42;

    if (Math.abs(dx) > halfViewW || Math.abs(dy) > halfViewH) {
      const angle = Math.atan2(dy, dx);
      const scaleX = Math.abs(Math.cos(angle)) > 0.001 ? halfViewW / Math.abs(Math.cos(angle)) : Infinity;
      const scaleY = Math.abs(Math.sin(angle)) > 0.001 ? halfViewH / Math.abs(Math.sin(angle)) : Infinity;
      const edgeDist = Math.min(scaleX, scaleY);
      const ax = px + Math.cos(angle) * edgeDist;
      const ay = py + Math.sin(angle) * edgeDist;

      this.portalGraphics.fillStyle(0x06b6d4, 0.95);
      this.portalGraphics.fillTriangle(
        ax + Math.cos(angle) * 14,
        ay + Math.sin(angle) * 14,
        ax + Math.cos(angle + 2.4) * 12,
        ay + Math.sin(angle + 2.4) * 12,
        ax + Math.cos(angle - 2.4) * 12,
        ay + Math.sin(angle - 2.4) * 12
      );
    }
  }

  _drawDashTelegraph(x, y, angle, maxLen, colorHex) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const obstacles = this._getActiveObstacles();

    let endDist = maxLen;
    if (obstacles.length > 0) {
      for (let d = 16; d <= maxLen; d += 12) {
        const tx = x + cos * d;
        const ty = y + sin * d;
        let blocked = false;
        for (const obs of obstacles) {
          if (tx >= obs.x && tx <= obs.x + obs.width && ty >= obs.y && ty <= obs.y + obs.height) {
            blocked = true;
            break;
          }
        }
        if (blocked) {
          endDist = d;
          break;
        }
      }
    }

    this.telegraphGraphics.lineStyle(3, colorHex, 0.85);
    for (let d = 14; d < endDist; d += 22) {
      const segEnd = Math.min(d + 12, endDist);
      this.telegraphGraphics.beginPath();
      this.telegraphGraphics.moveTo(x + cos * d, y + sin * d);
      this.telegraphGraphics.lineTo(x + cos * segEnd, y + sin * segEnd);
      this.telegraphGraphics.strokePath();
    }

    this.telegraphGraphics.fillStyle(colorHex, 0.92);
    this.telegraphGraphics.fillCircle(x + cos * endDist, y + sin * endDist, 4.5);
  }

  _getLoadedAudioKeyCount() {
    if (!this.cache?.audio) return 0;
    let count = 0;
    for (const asset of AUDIO_ASSETS) {
      if (this.cache.audio.exists?.(asset.key)) {
        count += 1;
      }
    }
    return count;
  }

  _getLoadedRealSpriteKeys() {
    if (!this.textures) return [];
    const keys = [];
    for (const asset of REAL_SPRITE_ASSETS) {
      if (!this.textures.exists?.(asset.key)) continue;
      const tex = this.textures.get?.(asset.key);
      const src = tex?.source?.[0];
      if (!src || !src.isCanvas) {
        keys.push(asset.key);
      }
    }
    return keys;
  }

  // --- Debug & Automated Verification Helpers ---

  getDebugSnapshot() {
    const living = this._getLivingEnemies();
    const cam = this.cameras?.main;
    const spriteKeys = this._getLoadedRealSpriteKeys();
    const audioCount = this._getLoadedAudioKeyCount();
    const cameraZoom = Number((cam?.zoom ?? 1).toFixed(3));

    return {
      phaserVersion: Phaser.VERSION,
      audioCount,
      audioKeysLoaded: audioCount,
      spriteKeys,
      realSpritesLoaded: spriteKeys.length,
      combatActive: this.combatActive,
      isPaused: this.isPaused,
      introActive: this.introActive,
      introElapsedMs: this.introElapsedMs,
      flashlightOn: this.flashlightOn,
      darknessAlpha: Number(this.darknessAlpha.toFixed(2)),
      aimAngle: this.aimAngle,
      bgmMuted: this.bgm.isMuted(),
      bgmVolume: this.bgm.getVolume(),
      combatTimeElapsed: this.combatTimeElapsed,
      floorId: this.floorId,
      floorNumber: this.floorNumber,
      loadedChunkCount: this.loadedChunks.size,
      playerChunk: { ...this.playerChunk },
      obstacleCount: this._activeObstacles.length,
      cameraZoom,
      camera: cam
        ? {
            zoom: cameraZoom,
            scrollX: Number((cam.scrollX ?? 0).toFixed(2)),
            scrollY: Number((cam.scrollY ?? 0).toFixed(2)),
          }
        : null,
      player: {
        x: this.player?.x ?? 0,
        y: this.player?.y ?? 0,
        hp: this.playerStats.hp,
        maxHp: this.playerStats.maxHp,
        moveSpeed: this.playerStats.moveSpeed,
        facingAngle: this.facingAngle,
        aimAngle: this.aimAngle,
        textureKey: this.player?.texture?.key ?? null,
      },
      weapons: this.playerStats.weapons.slice(0, MAX_WEAPONS).map((w) => ({ ...w })),
      activePuddlesCount: this.activePuddles.length,
      enemiesCount: living.length,
      enemyCount: living.length,
      enemyShelfOverlaps: this._countEnemyShelfOverlaps(),
      enemyTypesPresent: [...new Set(living.map((e) => e.enemyType))],
      activeBoss:
        this.activeBoss?.active && !this.activeBoss.isDead
          ? {
              id: this.activeBoss.bossId,
              name: this.activeBoss.bossName,
              hp: this.activeBoss.hp,
              maxHp: this.activeBoss.maxHp,
              x: this.activeBoss.x,
              y: this.activeBoss.y,
            }
          : null,
      activePortal: this.activePortal
        ? {
            floorId: this.activePortal.floorId,
            floorName: this.activePortal.floorName,
            x: this.activePortal.x,
            y: this.activePortal.y,
            remainingSec: this.activePortal.remainingSec,
          }
        : null,
      projectileCount: this.projectiles ? this.projectiles.getLength() : 0,
      dominoHitsTotal: this.dominoHitsTotal,
      burstVolleysTotal: this.burstVolleysTotal,
    };
  }

  debugAdvanceCombatTime(seconds) {
    const dt = Math.max(0, Number(seconds) || 0);
    this.combatTimeElapsed += dt;

    if (this.combatActive) {
      if (this.activePortal) {
        this.activePortal.remainingSec = Math.max(0, this.activePortal.remainingSec - dt);
        if (this.activePortal.remainingSec <= 0) {
          this._despawnPortal(true);
        }
      } else {
        this.portalTimerSec -= dt;
        if (this.portalTimerSec <= 0) {
          this.portalTimerSec = PORTAL_CONFIG.repeatSpawnSec;
          this._spawnPortal(this._getNextFloorId());
        }
      }
      this._updateMilestoneBosses(dt * 1000);
    }

    this._emitWaveTick();
  }

  debugAdvanceWaveTime(seconds) {
    this.debugAdvanceCombatTime(seconds);
  }

  debugSpawnEnemy(type, x, y) {
    if (!this.combatActive) return null;
    const diff = this._getDifficultyParams();
    return this._spawnEnemy(type, x, y, diff);
  }

  debugSpawnBoss(bossId = 'boss_pallet_golem') {
    if (!this.combatActive) return null;
    this.bossesSpawned = Math.max(this.bossesSpawned, 1);
    return this._spawnBoss(bossId);
  }

  debugSpawnPortal(targetFloorId) {
    if (!this.combatActive) return null;
    return this._spawnPortal(targetFloorId);
  }

  debugEnterPortal() {
    if (!this.combatActive) return false;
    if (!this.activePortal) {
      this._spawnPortal(this._getNextFloorId());
    }
    this._enterPortal();
    return true;
  }

  debugDamageBoss(amount) {
    if (!this.combatActive || !this.activeBoss || this.activeBoss.isDead) return false;
    return this._damageBoss(this.activeBoss, amount);
  }

  debugDamagePlayer(amount) {
    if (!this.combatActive) return;
    this._applyPlayerDamage(amount);
  }
}

function nyOrZero(val) {
  return Number.isFinite(val) ? val : 0;
}
