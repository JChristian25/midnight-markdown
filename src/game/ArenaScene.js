import Phaser from 'phaser';
import {
  CAMERA_CONFIG,
  COMBO_CONFIG,
  DASH_FLARE_CONFIG,
  FLOOR_POWERUPS,
  INTRO_CONFIG,
  MAX_WEAPONS,
  PLAYER_BASE_STATS,
  PORTAL_CONFIG,
  SKILLS,
  STORE_FLOORS,
  VIEWPORT_CONFIG,
  getNextMilestoneSec,
} from '../config/catalog.js';
import { EVENTS } from '../state/events.js';
import { createRunRandom } from '../state/runRandom.js';
import { BgmManager } from './bgm.js';
import { findNearestOpenPoint } from './infiniteWorld.js';
import { SfxManager } from './sfx.js';
import { ensureTextures } from './textures.js';
import {
  AUDIO_ASSETS,
  CHEST_FIRST_SPAWN_SEC,
  FOOTSTEP_INTERVAL_MS,
  INTRO_WALK_START,
  REAL_SPRITE_ASSETS,
  SHIFT_CYCLE_SEC,
  SPAWN_PLAZA_CENTER,
  applyFillFlash,
  clearSpriteTint,
} from './arena/constants.js';
import { CheckoutEncounter } from './arena/checkoutEncounter.js';
import { DepartmentSystem } from './arena/departmentSystem.js';
import { CutsceneDirector } from './arena/cutsceneDirector.js';
import { EnemySystem } from './arena/enemySystem.js';
import { LightingRenderer } from './arena/lightingRenderer.js';
import { PickupSystem } from './arena/pickupSystem.js';
import { VfxSystem } from './arena/vfxSystem.js';
import { WeaponSystem } from './arena/weaponSystem.js';
import { WorldStreamer } from './arena/worldStreamer.js';
import { WorkOrderSystem } from './arena/workOrderSystem.js';

/**
 * Main Phaser 4 Infinite Supermarket Arena scene for Midnight Markdown.
 * Coordinates modular subsystems (world streaming, raycast lighting, cutscenes,
 * weapons, enemies/bosses, and VFX) while exposing a clean facade for EventBus & tests.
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
    this._introDoorChimed = false;
    this._introClosingAnnounced = false;
    this._introOutageTriggered = false;
    this._introFlashlightTriggered = false;
    this._introEnemiesSpawned = false;
    this._introFootstepAccumMs = 0;
    this._introSpeechText = null;
    this._introBeatKey = '';
    this._introSparkIdx = 0;
    this._introRustleIdx = 0;
    this._introRevealSpotted = false;
    this._introClockStep = -1;
    this._introDarkZoomStarted = false;
    this._introEngageZoomStarted = false;
    this._postIntroSpaceGuardMs = 0;

    this.darknessAlpha = 0;
    this.flashlightOn = false;
    this.aimAngle = 0;
    this._aimMode = 'keyboard';
    this.lightFlashes = [];
    this.lightPhaseSec = 0;
    this._titleLightAccumMs = 48;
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
    this.radarEmitAccumMs = 0;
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
    this.seenMannequinAlert = false;
    this.seenSpitterAlert = false;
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
    this.activeAcidPuddles = [];
    this.supplyChests = [];
    this.activePickups = [];
    this.chestSpawnTimerSec = CHEST_FIRST_SPAWN_SEC;
    this.comboCount = 0;
    this.bestCombo = 0;
    this.comboDecayMs = 0;
    this.feverTimerMs = 0;
    this._nextFeverMilestone = COMBO_CONFIG.feverThreshold;
    this._multiKillCount = 0;
    this._multiKillWindowMs = 0;
    this._hitStopMs = 0;
    this._hitStopCooldownMs = 0;
    this._pickupPitchStep = 0;
    this._pickupPitchResetMs = 0;
    this._feverSparkAccumMs = 0;
    this.timeLoopCount = 0;
    this._sixAmWarnedCycle = -1;
    this.timeAnomalyActive = false;
    this._timeAnomalyMs = 0;
    this._timeAnomalyTimeScale = 1;
    this._timeAnomalyFrozen = false;
    this._timeAnomalyDispersed = false;
    this.eerieLevel = 0;
    this._eerieAmbienceTimerMs = 8500;
    this._ambientDustAccumMs = 0;
    this._flashlightFlickerMs = 0;
    this._flashlightFlickerDim = 1;
    this._titlePanSec = 0;
    this.activeArcCues = [];
    this.activeBeamCues = [];
    this.activeRingCues = [];
    this.fxParticles = [];
    this.floorDecals = [];
    this.floatingTexts = [];
    this._unsubscribers = [];
    this._domUnlockHandler = null;

    this.virtualInput = { moveX: 0, moveY: 0 };
    this._lastTouchInputAt = 0;
    this._onScaleResize = null;
    this.dashCooldownMs = 0;
    this.dashCooldownMaxMs = DASH_FLARE_CONFIG.cooldownMs;
    this.dashActiveMs = 0;
    this.dashDirX = 1;
    this.dashDirY = 0;
    this.flareFlashMs = 0;
    this.flareRadius = DASH_FLARE_CONFIG.flareRadius;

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

    // Modular Subsystems
    this.worldStreamer = new WorldStreamer(this);
    this.lightingRenderer = new LightingRenderer(this);
    this.cutsceneDirector = new CutsceneDirector(this);
    this.vfxSystem = new VfxSystem(this);
    this.weaponSystem = new WeaponSystem(this);
    this.enemySystem = new EnemySystem(this);
    this.checkoutEncounter = new CheckoutEncounter(this);
    this.departmentSystem = new DepartmentSystem(this);
    this.workOrderSystem = new WorkOrderSystem(this);
    this.runRandomStreams = new Map();
    this.cameraLead = { x: 0, y: 0 };
    const systemMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    const scene = this;
    this.reducedCameraMotion = { get matches() { return Boolean(systemMotion?.matches || scene.runState?.reduceMotion); } };
    this.pickupSystem = new PickupSystem(this);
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

    this.obstaclesGroup = this.physics.add.staticGroup();
    this.shelfGroup = this.obstaclesGroup;
    this.enemies = this.physics.add.group();
    this.bossGroup = this.physics.add.group();
    this.projectiles = this.physics.add.group();
    this.bossProjectiles = this.physics.add.group();
    this.enemyProjectiles = this.physics.add.group();

    this.shadowGraphics = this.add.graphics().setDepth(11);
    this.telegraphGraphics = this.add.graphics().setDepth(12);
    this.bumperGraphics = this.add.graphics().setDepth(14);
    this.cueGraphics = this.add.graphics().setDepth(18);
    this.portalGraphics = this.add.graphics().setDepth(22);

    this.lightingRenderer.initOverlays();

    this.cartSprite = this.add
      .image(SPAWN_PLAZA_CENTER.x, SPAWN_PLAZA_CENTER.y, 'weapon_shopping_cart')
      .setDepth(14)
      .setVisible(false);

    this.player = this.physics.add
      .sprite(SPAWN_PLAZA_CENTER.x, SPAWN_PLAZA_CENTER.y, 'clerk_cart')
      .setDepth(15);
    this._syncPlayerVisuals();

    this.physics.add.collider(this.player, this.obstaclesGroup);
    this.physics.add.collider(this.enemies, this.obstaclesGroup, this._onEnemyHitObstacle, null, this);
    this.physics.add.collider(this.bossGroup, this.obstaclesGroup, this._onBossHitObstacle, null, this);
    this.physics.add.collider(this.projectiles, this.obstaclesGroup, this._onProjectileHitObstacle, null, this);
    this.physics.add.collider(this.bossProjectiles, this.obstaclesGroup, this._onBossProjectileHitObstacle, null, this);
    this.physics.add.collider(this.enemyProjectiles, this.obstaclesGroup, this._onEnemyProjectileHitObstacle, null, this);
    this.physics.add.overlap(this.projectiles, this.enemies, this._onProjectileHitEnemy, null, this);
    this.physics.add.overlap(this.projectiles, this.bossGroup, this._onProjectileHitBoss, null, this);
    this.physics.add.overlap(this.player, this.enemies, this._onEnemyTouchPlayer, null, this);
    this.physics.add.overlap(this.player, this.bossGroup, this._onBossTouchPlayer, null, this);
    this.physics.add.overlap(this.player, this.bossProjectiles, this._onBossProjectileHitPlayer, null, this);
    this.physics.add.overlap(this.player, this.enemyProjectiles, this._onEnemyProjectileHitPlayer, null, this);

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
      }, false);
      this.input.keyboard.on?.('keydown', () => this.unlockAudio());
      this.input.keyboard.on?.('keydown-E', (event) => {
        if (!event?.repeat && !event?.target?.closest?.('input, textarea, select, [contenteditable]')) this.interactWithFixture();
      });
      this.input.keyboard.on?.('keydown-SPACE', (event) => {
        if (event?.target?.closest?.('button, a, input, select, textarea, [contenteditable]')) return;
        if (this.introActive && !this.isPaused) {
          this._completeIntro(true);
        } else if (this.combatActive && !this.isPaused && this._postIntroSpaceGuardMs <= 0) {
          this.triggerDashFlare?.();
        }
      });
      this.input.keyboard.on?.('keydown-SHIFT', () => {
        if (this.combatActive && !this.isPaused) {
          this.triggerDashFlare?.();
        }
      });
      this.input.keyboard.on?.('keydown-ENTER', (event) => {
        if (event?.target?.closest?.('button, a, input, select, textarea, [contenteditable]')) return;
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
    this._onScaleResize = (gameSize) => this._handleViewportResize(gameSize);
    this.scale?.on?.('resize', this._onScaleResize);
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this._onPostUpdate, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this._onSceneTeardown());
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this._onSceneTeardown());

    this._ensureSupplyChestTexture();

    this._rebuildWorldAtSpawn('main_market', 1, 2026);
    this._setPreviewCamera(true);
    this.combatActive = false;
    this.darknessAlpha = 0.72;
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

  get reduceFlash() { return Boolean(this.runState?.reduceFlash); }

  runRandom(purpose) {
    const key = `${this.floorNumber}:${purpose}`;
    if (!this.runRandomStreams.has(key)) {
      this.runRandomStreams.set(key, createRunRandom(this.runSeed, this.floorNumber, purpose));
    }
    return this.runRandomStreams.get(key)();
  }

  interactWithFixture() {
    if (this.runState && this.runState.phase !== 'combat') return false;
    return this.departmentSystem.interact() || this.workOrderSystem.interact() || this.checkoutEncounter.togglePower();
  }

  setGamepadAim(x, y) {
    if (Math.hypot(x, y) > 0.2) {
      this.gamepadAimAngle = Math.atan2(y, x);
      this._aimMode = 'gamepad';
    } else if (this._aimMode === 'gamepad') {
      this._aimMode = 'keyboard';
    }
  }

  setVirtualInput(input = {}) {
    const mx = Number(input?.moveX) || 0;
    const my = Number(input?.moveY) || 0;
    this.virtualInput.moveX = Math.max(-1, Math.min(1, mx));
    this.virtualInput.moveY = Math.max(-1, Math.min(1, my));
    if (this.virtualInput.moveX !== 0 || this.virtualInput.moveY !== 0) {
      this._lastTouchInputAt = Date.now();
      if (this._aimMode !== 'gamepad') this._aimMode = 'keyboard';
    }
  }

  _onPointerMove(pointer) {
    if (!pointer || this.introActive || !this.combatActive || !this.player) return;
    const isTouch = Boolean(pointer.wasTouch || pointer.event?.pointerType === 'touch');
    if (isTouch) {
      this._lastTouchInputAt = Date.now();
      // Only let touch aim when actively dragging on canvas (not lifted or simulated)
      if (!pointer.isDown) {
        return;
      }
    } else if (
      Date.now() - this._lastTouchInputAt < 750 ||
      this.virtualInput.moveX !== 0 ||
      this.virtualInput.moveY !== 0
    ) {
      return;
    }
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
    if (this._onScaleResize) {
      this.scale?.off?.('resize', this._onScaleResize);
      this._onScaleResize = null;
    }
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
    this.vfx?.clearPools?.();
    for (const spr of this.weaponMountSprites.values()) {
      spr?.destroy?.();
    }
    this.weaponMountSprites.clear();
    this.lightingRenderer.teardownOverlays();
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

  _getResponsiveZoom(baseZoom, widthOverride = 0, heightOverride = 0) {
    const cam = this.cameras?.main;
    const camW =
      widthOverride > 0
        ? widthOverride
        : cam?.width > 0
          ? cam.width
          : VIEWPORT_CONFIG.width;
    const camH =
      heightOverride > 0
        ? heightOverride
        : cam?.height > 0
          ? cam.height
          : VIEWPORT_CONFIG.height;
    const aspect = camW / Math.max(1, camH);
    if (aspect >= 1.05) {
      return baseZoom;
    }
    const mult = Math.min(1.85, Math.max(1.0, Math.sqrt(1.15 / Math.max(0.35, aspect))));
    return Number((baseZoom * mult).toFixed(3));
  }

  _handleViewportResize(gameSize) {
    const cam = this.cameras?.main;
    if (!cam) return;
    const width =
      Number(gameSize?.width) > 0
        ? Number(gameSize.width)
        : cam.width || VIEWPORT_CONFIG.width;
    const height =
      Number(gameSize?.height) > 0
        ? Number(gameSize.height)
        : cam.height || VIEWPORT_CONFIG.height;
    if (width > 0 && height > 0) {
      this.cameras?.resize?.(width, height);
    }
    if (!this.introActive) {
      const baseZoom = this.combatActive ? CAMERA_CONFIG.combatZoom : CAMERA_CONFIG.previewZoom;
      cam.setZoom?.(this._getResponsiveZoom(baseZoom, width, height));
    }
    this.lightingRenderer?.syncViewportSize?.();
    this._renderDarknessOverlay();
  }

  _setPreviewCamera(instant = false) {
    const cam = this.cameras?.main;
    if (!cam) return;
    this._syncCameraBackground();
    cam.stopFollow?.();
    cam.centerOn?.(this.player?.x ?? SPAWN_PLAZA_CENTER.x, this.player?.y ?? SPAWN_PLAZA_CENTER.y);
    const targetZoom = this._getResponsiveZoom(CAMERA_CONFIG.previewZoom);
    if (instant || !cam.zoomTo) {
      cam.setZoom?.(targetZoom);
    } else {
      cam.zoomTo(targetZoom, 240, 'Sine.easeOut', true);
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
    this.cameraLead.x = this.cameraLead.y = 0;
    cam.setFollowOffset?.(0, 0);
    const targetZoom = this._getResponsiveZoom(CAMERA_CONFIG.combatZoom);
    if (cam.zoomTo && !this.reducedCameraMotion?.matches) {
      cam.zoomTo(targetZoom, 260, 'Sine.easeOut', true);
    } else {
      cam.setZoom?.(targetZoom);
    }
  }

  _updateCombatFraming(deltaMs) {
    const cam = this.cameras?.main;
    const velocity = this.player?.body?.velocity;
    if (!cam || !velocity) return;
    const reduced = this.reducedCameraMotion?.matches;
    const length = Math.hypot(velocity.x, velocity.y);
    const reach = cam.height > cam.width ? 20 : 40;
    const lead = reduced || this.dashActiveMs > 0 || length < 10 ? 0 : reach / Math.max(192, length);
    const lerp = reduced ? 1 : 1 - Math.exp(-deltaMs / 220);
    this.cameraLead.x += (velocity.x * lead - this.cameraLead.x) * lerp;
    this.cameraLead.y += (velocity.y * lead - this.cameraLead.y) * lerp;
    cam.setFollowOffset?.(-this.cameraLead.x, -this.cameraLead.y);
    this.worldStreamer.updateCheckoutDepth(this.cameraLead.x, this.cameraLead.y);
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
    bind(EVENTS.ALERT_TOAST, (payload) => {
      if (payload?.silent) return;
      this.unlockAudio();
      this.sfx.playNotification(payload?.tone);
    });
    bind(EVENTS.UI_SFX, (payload) => {
      this.unlockAudio();
      this.sfx.playUi(payload?.kind, payload);
    });
    bind(EVENTS.DASH_FLARE_REQUESTED, () => this.triggerDashFlare());
    bind(EVENTS.FLOOR_ROUTE_CHOSEN, ({ floorId }) => this.departmentSystem.chooseRoute(floorId));
    bind(EVENTS.WORLD_INTERACTION_REQUESTED, () => this.interactWithFixture());
    bind(EVENTS.VIRTUAL_INPUT, (payload) => this.setVirtualInput(payload));
    bind(EVENTS.WEAPON_EVOLVED, (payload) => this._handleWeaponEvolved(payload));
  }

  _cleanupListeners() {
    for (const unsub of this._unsubscribers) {
      if (typeof unsub === 'function') unsub();
    }
    this._unsubscribers = [];
  }

  _clearCombatEntities() {
    this.checkoutEncounter.end();
    this.departmentSystem.clear();
    this.workOrderSystem.clear();
    for (const group of [
      this.enemies,
      this.bossGroup,
      this.projectiles,
      this.bossProjectiles,
      this.enemyProjectiles,
    ]) {
      if (!group) continue;
      for (const child of [...group.getChildren()]) {
        child.destroy();
      }
      group.clear(true, true);
    }
    this.activeBoss = null;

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
    for (const acid of this.activeAcidPuddles) {
      acid.sprite?.destroy?.();
    }
    this.activeAcidPuddles = [];
    for (const chest of this.supplyChests) {
      chest.sprite?.destroy?.();
      chest.ring?.destroy?.();
    }
    this.supplyChests = [];
    this.pickupSystem?.clearPickups?.();
    this.comboCount = 0;
    this.bestCombo = 0;
    this.comboDecayMs = 0;
    this.feverTimerMs = 0;
    this._nextFeverMilestone = COMBO_CONFIG.feverThreshold;
    this._multiKillCount = 0;
    this._multiKillWindowMs = 0;
    this._hitStopMs = 0;
    this._hitStopCooldownMs = 0;
    this._pickupPitchStep = 0;
    this._pickupPitchResetMs = 0;
    this._feverSparkAccumMs = 0;
    this.activeArcCues = [];
    this.activeBeamCues = [];
    this.activeRingCues = [];
    this.lightFlashes = [];
    this.cartThrustMs = 0;
    this.mopSpinMs = 0;
    this.footstepAccumMs = 180;
    this.shelfThudCooldownMs = 0;
    this.playerChillMs = 0;
    this.dashCooldownMs = 0;
    this.dashActiveMs = 0;
    this.flareFlashMs = 0;
    this.virtualInput = { moveX: 0, moveY: 0 };

    if (this.vfx?.releaseActiveCues) {
      this.vfx.releaseActiveCues();
    } else {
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
    }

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
    this.cutsceneDirector.resetAtmosphereState();

    this.runSeed =
      payload?.seed ??
      ((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0 || 1);
    this.runRandomStreams.clear();
    this.floorId = STORE_FLOORS[payload?.floorId] ? payload.floorId : 'main_market';
    this.floorNumber = 1;
    this.floorSeed = this.runSeed;

    this.combatTimeElapsed = 0;
    this.waveNumber = 1;
    this.waveTimeRemaining = 0;
    this.tickEmitAccumMs = 0;
    this.spawnTimerMs = 4000;
    this.invulnTimerMs = 0;
    this.playerHitFlashMs = 0;
    this.playerChillMs = 0;
    this.clearancePulseAccumMs = 0;
    this.bossesSpawned = 0;
    this.portalTimerSec = PORTAL_CONFIG.firstSpawnSec;
    this.seenSodaAlert = false;
    this.seenFrozenAlert = false;
    this.seenMannequinAlert = false;
    this.seenSpitterAlert = false;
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
    this.checkoutEncounter.startRun(this.loadedChunks.get('0,0')?.chunk.checkout);
    this.input?.keyboard?.resetKeys?.();

    this.introActive = true;
    this.introElapsedMs = 0;
    this._introDoorChimed = false;
    this._introClosingAnnounced = false;
    this._introOutageTriggered = false;
    this._introFlashlightTriggered = false;
    this._introEnemiesSpawned = false;
    this._introFootstepAccumMs = 0;
    this._introBeatKey = '';
    this._introSparkIdx = 0;
    this._introRustleIdx = 0;
    this._introRevealSpotted = false;
    this._introClockStep = -1;
    this._introDarkZoomStarted = false;
    this._introEngageZoomStarted = false;
    this.combatActive = false;
    this.darknessAlpha = 0;
    this.flashlightOn = false;

    if (this.player) {
      this._resetPlayerVisuals();
      this.facingAngle = 0;
      this.aimAngle = 0;
      this.player.setPosition(INTRO_WALK_START.x, INTRO_WALK_START.y);
      this.player.setVelocity(0, 0);
      this.player.setRotation(0);
      this.player.body?.reset?.(INTRO_WALK_START.x, INTRO_WALK_START.y);
      this._resolveShelfOverlaps(this.player, PLAYER_BASE_STATS.radius);
      this._updateWeaponMounts(0);
    }

    const cam = this.cameras?.main;
    if (cam) {
      this._syncCameraBackground();
      if (this.player) {
        cam.centerOn?.(this.player.x, this.player.y);
        cam.startFollow?.(
          this.player,
          false,
          CAMERA_CONFIG.followLerp * 0.72,
          CAMERA_CONFIG.followLerp * 0.72
        );
      }
      cam.setZoom?.(1.12);
      cam.fadeIn?.(560, 6, 8, 14);
    } else {
      this._setCombatCamera();
    }

    this.physics.world.resume();
    this.sfx.setAmbientActive(false);
    this.bgm.setMode('shopping');

    this._setIntroSpeech('');
    this.bus?.emit(EVENTS.INTRO_STARTED, {
      floorId: this.floorId,
      totalDurationMs: INTRO_CONFIG.totalDurationMs,
    });
    this._emitIntroBeat('arrival_1', {
      phase: 'arrival',
      camLabel: 'CAM-01 // PUREGOLD ENTRANCE',
      exteriorVisible: true,
      doorOpen: false,
      clockText: '11:58:42 PM',
      speaker: 'CLERK',
      line: 'Puregold Branch #13... still open just before midnight.',
      alert: false,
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

    if (this.introActive) {
      if (payload?.playerState) {
        this._syncPlayerStats(payload.playerState);
      }
      if (payload?.waveNumber) {
        this.waveNumber = Number(payload.waveNumber);
      }
      return;
    }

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
    this._resetPlayerVisuals();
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
    this._emitRadarUpdate();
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

  _freezeAllBodies() {
    this._freezeMovingBody(this.player);
    this.player?.setVelocity?.(0, 0);
    for (const enemy of this._getLivingEnemies()) {
      this._freezeMovingBody(enemy);
    }
    if (this.activeBoss?.active && !this.activeBoss.isDead) {
      this._freezeMovingBody(this.activeBoss);
    }
    for (const group of [this.projectiles, this.bossProjectiles, this.enemyProjectiles]) {
      for (const obj of group?.getChildren?.() || []) {
        if (obj.active) this._freezeMovingBody(obj);
      }
    }
  }

  _restoreAllBodies(includePlayer = false) {
    for (const enemy of this._getLivingEnemies()) {
      this._restoreMovingBody(enemy);
    }
    if (this.activeBoss?.active && !this.activeBoss.isDead) {
      this._restoreMovingBody(this.activeBoss);
    }
    for (const group of [this.projectiles, this.bossProjectiles, this.enemyProjectiles]) {
      for (const obj of group?.getChildren?.() || []) {
        if (obj.active) this._restoreMovingBody(obj);
      }
    }
    if (includePlayer) {
      this._restoreMovingBody(this.player);
    }
  }

  _handleDraftOpened() {
    this.combatActive = false;
    this.virtualInput = { moveX: 0, moveY: 0 };
    this.sfx.setAmbientActive(false);
    this.sfx.playSlotSpin();
    this.physics.world.pause();
    this.input?.keyboard?.resetKeys?.();
    this._freezeAllBodies();
    this._renderShadows();
  }

  _handleDraftResolved(payload = {}) {
    if (payload?.playerState || payload?.weapons || payload?.skills) {
      this._syncPlayerStats(payload);
    } else if (this.runState) {
      this._syncPlayerStats(null);
    }

    this._restoreAllBodies(false);
    this.input?.keyboard?.resetKeys?.();
    this.combatActive = true;
    this.physics.world.resume();
    this.sfx.setAmbientActive(true);
    this.bgm.setMode(this.activeBoss?.active && !this.activeBoss.isDead ? 'boss' : 'combat');

    // Protective level-up golden shockwave pushes nearby enemies safely out of contact range
    if (this.player) {
      const px = this.player.x;
      const py = this.player.y;
      const shockR = 155;
      this.invulnTimerMs = Math.max(this.invulnTimerMs || 0, 480);
      this.sfx.playLevelUpBurst?.();
      this._addLightFlash(px, py, 200, 340);
      this._spawnSparks(px, py, 0xfacc15, 10);
      this.activeRingCues.push({
        x: px,
        y: py,
        radius: 18,
        maxGrow: shockR - 18,
        color: 0xfacc15,
        lineWidth: 5,
        ttlMs: 320,
        maxTtlMs: 320,
      });
      for (const enemy of this._getLivingEnemies()) {
        const dx = enemy.x - px;
        const dy = enemy.y - py;
        const dist = Math.hypot(dx, dy);
        if (dist > shockR + (enemy.radius || 0)) continue;
        const len = dist || 1;
        const push = 310 * (enemy.knockbackResist ?? 1);
        enemy.knockbackVx = (dx / len) * push;
        enemy.knockbackVy = (dy / len) * push;
        enemy.knockbackTimerMs = 200;
        enemy.setVelocity?.(enemy.knockbackVx, enemy.knockbackVy);
      }
    }
  }

  _handlePauseState() {
    this.combatActive = false;
    this.virtualInput = { moveX: 0, moveY: 0 };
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
    this.virtualInput = { moveX: 0, moveY: 0 };
    this.pausedFromPhase = payload?.fromPhase || (this.introActive ? 'intro' : 'combat');
    this.combatActive = false;
    this.sfx.setAmbientActive(false);
    this.physics.world.pause();
    this.tweens?.pauseAll?.();
    this.input?.keyboard?.resetKeys?.();
    this.bgm.setDuck(true);
    this._freezeAllBodies();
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
      this._restoreAllBodies(true);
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

  _resetPlayerVisuals() {
    if (!this.player) return;
    this.tweens?.killTweensOf?.(this.player);
    this.player.clearTint?.();
    this.player.setAngle?.(0);
    this.player.setScale?.(1);
    this.player.setAlpha?.(1);
  }

  _handleRunEnded(payload = {}) {
    this.checkoutEncounter.end();
    this.departmentSystem.clear();
    this.workOrderSystem.clear();
    this.cutsceneDirector.resetAtmosphereState();
    this.introActive = false;
    this._destroyIntroSpeech();
    this._handlePauseState();
    this.darknessAlpha = payload?.outcome === 'gameover' ? 0.74 : 0;
    this.flashlightOn = false;
    const cam = this.cameras?.main;
    if (payload?.outcome === 'gameover') {
      if (!this.reduceFlash) cam?.flash?.(360, 185, 28, 28, true);
      if (!this.reducedCameraMotion.matches) cam?.shake?.(420, 0.015);
      const baseZoom = this._getResponsiveZoom(CAMERA_CONFIG.combatZoom);
      if (cam?.zoomTo) {
        cam.zoomTo(baseZoom * 1.18, 920, 'Cubic.easeOut', true);
      } else {
        cam?.setZoom?.(baseZoom * 1.18);
      }
      if (this.player) {
        this.player.setTint?.(0xdc2626);
        this.tweens?.add?.({
          targets: this.player,
          angle: -22,
          scaleX: 0.92,
          scaleY: 0.78,
          alpha: 0.72,
          duration: 460,
          ease: 'Cubic.easeOut',
        });
      }
      this.sfx.playGameOver();
    } else {
      this._setPreviewCamera(false);
    }
    this.bgm.setMode('gameover');
    this._renderDarknessOverlay();
    this._renderEnemyEyeGlows();
  }

  _handleResetToTitle() {
    this.cutsceneDirector.resetAtmosphereState();
    this.introActive = false;
    this.introElapsedMs = 0;
    this._destroyIntroSpeech();
    this._handlePauseState();
    this._clearCombatEntities();
    this._resetPlayerVisuals();
    this.combatTimeElapsed = 0;
    this.waveTimeRemaining = 0;
    this.bossesSpawned = 0;
    this.portalTimerSec = PORTAL_CONFIG.firstSpawnSec;
    this.seenSodaAlert = false;
    this.seenFrozenAlert = false;
    this.seenMannequinAlert = false;
    this.seenSpitterAlert = false;
    this.dominoHitsTotal = 0;
    this.burstVolleysTotal = 0;
    this.darknessAlpha = 0.72;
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
  }

  _handleSfxVolumeChanged(payload) {
    const vol = typeof payload === 'number' ? payload : payload?.volume;
    if (typeof vol === 'number') {
      this.sfx.setVolume(vol);
    }
  }

  _handleBgmVolumeChanged(payload) {
    const vol = typeof payload === 'number' ? payload : payload?.volume;
    if (typeof vol === 'number') {
      this.bgm.setVolume(vol);
    }
  }

  _handleWeaponEvolved(payload = {}) {
    this.unlockAudio();
    this.sfx.playEvolutionFanfare();
    const px = this.player?.x ?? SPAWN_PLAZA_CENTER.x;
    const py = this.player?.y ?? SPAWN_PLAZA_CENTER.y;
    const title = payload?.name ? String(payload.name).toUpperCase() : 'RELIC EVOLVED!';
    this._addLightFlash(px, py, 210, 420);
    this._spawnFlare(px, py, 0xfacc15, 92);
    this._spawnSparks(px, py, 0xdc2626, 14);
    this.activeRingCues.push({
      x: px,
      y: py,
      radius: 18,
      maxGrow: 120,
      color: 0xfacc15,
      lineWidth: 5,
      ttlMs: 380,
      maxTtlMs: 380,
    });
    this._spawnFloatingText(px, py - 32, `RELIC: ${title}!`, '#facc15');
    if (!this.reduceFlash) this.cameras?.main?.flash?.(160, 250, 204, 21, false);
    this.bus?.emit(EVENTS.ALERT_TOAST, {
      id: `evo_${payload?.weaponId || 'relic'}`,
      title: 'TIER 3 RELIC FORGED',
      message: `${title} unlocked (+35% DMG & Awakened Form)!`,
      tone: 'warning',
      silent: true,
    });
  }

  triggerDashFlare() {
    return this.weaponSystem.triggerDashFlare();
  }

  /**
   * Rolls Critical Hit bonus damage on player weapon impacts.
   */
  rollCritDamage(baseDmg) {
    const chance =
      COMBO_CONFIG.baseCritChance +
      (this.feverTimerMs > 0 ? COMBO_CONFIG.feverCritBonus : 0);
    if (this.runRandom('attacks') < chance) {
      return {
        damage: Math.max(1, Math.round(baseDmg * COMBO_CONFIG.critMultiplier)),
        isCrit: true,
      };
    }
    return {
      damage: Math.max(1, Math.round(baseDmg)),
      isCrit: false,
    };
  }

  /**
   * Triggers a brief throttled micro-freeze frame on crits & heavy/boss kills for visceral impact.
   */
  triggerHitStop(ms = 26) {
    if (!this.combatActive || this.timeAnomalyActive) return false;
    if ((this._hitStopCooldownMs || 0) > 0) return false;
    const clamped = Math.min(42, Math.max(12, Number(ms) || 26));
    this._hitStopMs = Math.max(this._hitStopMs || 0, clamped);
    this._hitStopCooldownMs = 140;
    return true;
  }

  _emitComboUpdate() {
    this.bus?.emit(EVENTS.COMBO_UPDATED, {
      comboCount: this.comboCount,
      bestCombo: this.bestCombo,
      decayMs: this.comboDecayMs,
      maxDecayMs: COMBO_CONFIG.decayMs,
      feverActive: this.feverTimerMs > 0,
      feverTimerMs: this.feverTimerMs,
      feverDurationMs: COMBO_CONFIG.feverDurationMs,
    });
  }

  /**
   * Registers an enemy or boss defeat toward Kill Streak Combo, multi-kill callouts, and Fever Overdrive.
   */
  registerCombatKill(x, y, isBoss = false) {
    this.comboCount += isBoss ? 5 : 1;
    this.bestCombo = Math.max(this.bestCombo, this.comboCount);
    this.comboDecayMs = COMBO_CONFIG.decayMs;

    this._multiKillWindowMs = 600;
    this._multiKillCount += 1;
    if (this._multiKillCount === 3) {
      this._spawnFloatingText(x, y - 30, 'TRIPLE!', '#38bdf8', {
        fontSize: 15,
        scalePop: 1.4,
        ttlMs: 650,
      });
    } else if (this._multiKillCount === 5) {
      this._spawnFloatingText(x, y - 34, 'CLEANUP SPREE!', '#f97316', {
        fontSize: 16,
        scalePop: 1.5,
        ttlMs: 750,
      });
    } else if (this._multiKillCount === 8) {
      this._spawnFloatingText(x, y - 36, 'MEGA MARKDOWN!', '#facc15', {
        fontSize: 18,
        scalePop: 1.6,
        ttlMs: 820,
      });
    }

    if (this.comboCount >= this._nextFeverMilestone) {
      while (this._nextFeverMilestone <= this.comboCount) {
        this._nextFeverMilestone += COMBO_CONFIG.feverStep;
      }
      this.triggerFeverOverdrive(COMBO_CONFIG.feverDurationMs);
    } else {
      this._emitComboUpdate();
    }
  }

  /**
   * Ignites 8s Hyper Markdown Fever overdrive: boosts speed, fire rate & crits and vacuums map pickups.
   */
  triggerFeverOverdrive(durationMs = COMBO_CONFIG.feverDurationMs) {
    this.feverTimerMs = Math.max(this.feverTimerMs || 0, durationMs);
    if (this.player) {
      const px = this.player.x;
      const py = this.player.y;
      this.activeRingCues.push({
        x: px,
        y: py,
        radius: 22,
        maxGrow: 185,
        color: 0xfacc15,
        lineWidth: 6,
        ttlMs: 380,
        maxTtlMs: 380,
      });
      this._addLightFlash(px, py, 240, 420);
      this._spawnFlare(px, py, 0xfacc15, 96);
      this._spawnSparks(px, py, 0xf97316, 16);
      this._spawnFloatingText(px, py - 38, 'HYPER MARKDOWN FEVER!', '#facc15', {
        fontSize: 19,
        scalePop: 1.55,
        ttlMs: 920,
      });
    }
    if (!this.reduceFlash) this.cameras?.main?.flash?.(150, 250, 204, 21, false);
    if (!this.reducedCameraMotion.matches) this.cameras?.main?.shake?.(140, 0.004);
    this.sfx.playFeverStart?.();
    this.pickupSystem?.triggerMagnetVacuum?.();
    this.bus?.emit(EVENTS.FEVER_TRIGGERED, {
      durationMs: this.feverTimerMs,
      comboCount: this.comboCount,
    });
    this._emitComboUpdate();
    return true;
  }

  debugTriggerFever() {
    if (!this.combatActive) return false;
    this.comboCount = Math.max(this.comboCount, COMBO_CONFIG.feverThreshold);
    this.bestCombo = Math.max(this.bestCombo, this.comboCount);
    this.comboDecayMs = COMBO_CONFIG.decayMs;
    this._nextFeverMilestone =
      Math.floor(this.comboCount / COMBO_CONFIG.feverStep + 1) * COMBO_CONFIG.feverStep;
    return this.triggerFeverOverdrive(COMBO_CONFIG.feverDurationMs);
  }

  debugSpawnPowerup(kind = 'magnet') {
    if (!this.combatActive || !this.player) return null;
    const valid = FLOOR_POWERUPS[kind] ? kind : 'magnet';
    const px = this.player.x + Math.cos(this.aimAngle) * 78;
    const py = this.player.y + Math.sin(this.aimAngle) * 78;
    return this.pickupSystem?.spawnPickup?.(
      valid,
      px,
      py,
      FLOOR_POWERUPS[valid]?.healAmount || 0
    );
  }

  // --- Main Update Loop ---

  update(_time, delta) {
    if (this.isPaused) return;

    // Skip idle canvas work while fullscreen Hub or Admin overlays cover the menu
    if (
      !this.combatActive &&
      !this.introActive &&
      typeof document !== 'undefined' &&
      (document.getElementById('hub-root')?.classList?.contains('is-open') ||
        document.getElementById('admin-root')?.classList?.contains('is-open'))
    ) {
      return;
    }

    const clampedDeltaMs = Math.min(Math.max(delta || 0, 0), 100);
    this.lightPhaseSec += clampedDeltaMs / 1000;

    if (this.introActive) {
      this._updateIntroSequence(clampedDeltaMs);
      this._updateLightFlashes(clampedDeltaMs);
      this._updateVisualCues(clampedDeltaMs);
      this._updateWeaponMounts(clampedDeltaMs);
      this._renderBumperIndicator();
      this._renderShadows();
      this._renderDarknessOverlay();
      this._renderEnemyEyeGlows();
      return;
    }

    if (!this.combatActive) {
      if (this.runState?.phase === 'title') {
        this._titlePanSec += clampedDeltaMs / 1000;
        const cam = this.cameras?.main;
        if (cam) {
          const cx = SPAWN_PLAZA_CENTER.x + Math.sin(this._titlePanSec * 0.24) * 110;
          const cy = SPAWN_PLAZA_CENTER.y + Math.cos(this._titlePanSec * 0.18) * 72;
          cam.centerOn?.(cx, cy);
        }
        this._titleLightAccumMs += clampedDeltaMs;
        if (this._titleLightAccumMs >= 48) {
          this._titleLightAccumMs = 0;
          this._renderShadows();
          this._renderDarknessOverlay();
          this._renderEnemyEyeGlows();
        }
        return;
      }

      // Gameover / draft idle: decay active sparks/flashes cleanly without running heavy raycasts
      if (
        this.lightFlashes.length > 0 ||
        this.fxParticles.length > 0 ||
        this.floatingTexts.length > 0 ||
        this.activeRingCues.length > 0
      ) {
        this._updateLightFlashes(clampedDeltaMs);
        this._updateVisualCues(clampedDeltaMs);
      }
      return;
    }

    this._updateWeaponMounts(clampedDeltaMs);
    this._renderBumperIndicator();
    this._renderShadows();

    const realDeltaMs = clampedDeltaMs;
    if (this._postIntroSpaceGuardMs > 0) {
      this._postIntroSpaceGuardMs = Math.max(0, this._postIntroSpaceGuardMs - realDeltaMs);
    }
    if (this._hitStopCooldownMs > 0) {
      this._hitStopCooldownMs = Math.max(0, this._hitStopCooldownMs - realDeltaMs);
    }
    if (this._hitStopMs > 0 && !this.timeAnomalyActive) {
      this._hitStopMs = Math.max(0, this._hitStopMs - realDeltaMs);
      this._updateLightFlashes(realDeltaMs * 0.25);
      this._updateVisualCues(realDeltaMs * 0.25);
      this._renderDarknessOverlay();
      this._renderEnemyEyeGlows();
      return;
    }
    if (this.timeAnomalyActive) {
      this._updateTimeAnomalySequence(realDeltaMs);
    }

    const scale = this.timeAnomalyActive ? this._timeAnomalyTimeScale : 1;
    if (this.timeAnomalyActive && scale <= 0.001) {
      this._updateLightFlashes(realDeltaMs * 0.25);
      this._updateVisualCues(realDeltaMs * 0.25);
      this._renderDarknessOverlay();
      this._renderEnemyEyeGlows();
      return;
    }

    const deltaMs = realDeltaMs * scale;
    const dtSec = deltaMs / 1000;

    if (!this.timeAnomalyActive) {
      this.combatTimeElapsed += dtSec;
    }
    if (this.shelfThudCooldownMs > 0) {
      this.shelfThudCooldownMs = Math.max(0, this.shelfThudCooldownMs - deltaMs);
    }
    if (this.dashCooldownMs > 0) {
      this.dashCooldownMs = Math.max(0, this.dashCooldownMs - deltaMs);
    }
    if (this.dashActiveMs > 0) {
      this.dashActiveMs = Math.max(0, this.dashActiveMs - deltaMs);
    }
    if (this.flareFlashMs > 0) {
      this.flareFlashMs = Math.max(0, this.flareFlashMs - deltaMs);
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
    this._updateCombatFraming(deltaMs);
    if (this.checkoutEncounter.updateCircuits(deltaMs)) return;
    this.checkoutEncounter.update(deltaMs);
    this.departmentSystem.update(deltaMs);
    if (!this.combatActive || this.isPaused) return;
    this.workOrderSystem.update(deltaMs);
    this._updateMilestoneBosses(deltaMs);
    this._updateSpawning(deltaMs);
    this._updatePortalLifecycle(dtSec, deltaMs);
    this._updateSupplyChests(dtSec, deltaMs);
    this._updateTimeLoopAndEerie(dtSec);
    this._updateBackroomsAmbience(deltaMs);
    this._updateWeapons(deltaMs);
    this._updateClearancePulse(deltaMs);
    this._updatePendingBursts(deltaMs);
    this._updatePendingClusterBombs(deltaMs);
    this._updateSoapyPuddles(deltaMs);
    this._updateAcidPuddles(deltaMs);
    this._updateProjectiles(deltaMs);
    this._updateBossProjectiles(deltaMs);
    this._updateEnemyProjectiles(deltaMs);
    this.checkoutEncounter.checkActive();
    this._updateEnemies(deltaMs);
    this._updateActiveBoss(deltaMs);
    this.checkoutEncounter.checkActive();
    this.pickupSystem?.updatePickups?.(deltaMs);

    if (this._pickupPitchResetMs > 0) {
      this._pickupPitchResetMs = Math.max(0, this._pickupPitchResetMs - deltaMs);
      if (this._pickupPitchResetMs === 0) {
        this._pickupPitchStep = 0;
      }
    }

    if (this._multiKillWindowMs > 0) {
      this._multiKillWindowMs = Math.max(0, this._multiKillWindowMs - deltaMs);
      if (this._multiKillWindowMs === 0) {
        this._multiKillCount = 0;
      }
    }

    if (this.feverTimerMs > 0) {
      this.feverTimerMs = Math.max(0, this.feverTimerMs - deltaMs);
      this._feverSparkAccumMs += deltaMs;
      if (this._feverSparkAccumMs >= 95 && this.player) {
        this._feverSparkAccumMs %= 95;
        this._spawnSparks(this.player.x, this.player.y, 0xfacc15, 2);
      }
      if (this.feverTimerMs === 0) {
        this._emitComboUpdate();
      }
    }

    if (this.comboCount > 0 && !this.shouldHoldCombo()) {
      this.comboDecayMs = Math.max(0, this.comboDecayMs - deltaMs);
      if (this.comboDecayMs === 0) {
        this.comboCount = 0;
        this._emitComboUpdate();
      }
    }

    if (this.timeAnomalyActive && scale < 0.98) {
      const scaleBodyVel = (obj) => {
        if (obj?.body?.velocity) {
          obj.setVelocity(obj.body.velocity.x * scale, obj.body.velocity.y * scale);
        }
      };
      scaleBodyVel(this.player);
      for (const enemy of this._getLivingEnemies()) scaleBodyVel(enemy);
      if (this.activeBoss?.active && !this.activeBoss.isDead) scaleBodyVel(this.activeBoss);
      for (const group of [this.projectiles, this.bossProjectiles, this.enemyProjectiles]) {
        for (const obj of group?.getChildren?.() || []) {
          if (obj.active) scaleBodyVel(obj);
        }
      }
    }

    this._updateLightFlashes(realDeltaMs);
    this._updateVisualCues(realDeltaMs);
    this._renderDarknessOverlay();
    this._renderEnemyEyeGlows();

    this.tickEmitAccumMs += deltaMs;
    if (this.tickEmitAccumMs >= 100) {
      this.tickEmitAccumMs %= 100;
      this._emitWaveTick();
    }

    this.radarEmitAccumMs += deltaMs;
    if (this.radarEmitAccumMs >= 65) {
      this.radarEmitAccumMs %= 65;
      this._emitRadarUpdate();
    }
  }

  shouldHoldCombo() {
    if (!this.enemySystem.getSpawnWindow().lull || this.activeBoss?.active) return false;
    const { x, y } = this.player;
    return !this._getLivingEnemies().some((enemy) => Math.hypot(enemy.x - x, enemy.y - y) <= 580);
  }

  _updateAimAngle(deltaMs) {
    if (!this.player) return;
    if (this._aimMode === 'gamepad') {
      this.aimAngle = this.gamepadAimAngle;
      return;
    }
    if (this._aimMode === 'mouse') {
      const pointer = this.input?.activePointer;
      if (pointer) {
        const isTouch = Boolean(pointer.wasTouch || pointer.event?.pointerType === 'touch');
        if (isTouch && !pointer.isDown) {
          this._aimMode = 'keyboard';
        } else {
          const targetAngle = this._computePointerAimAngle(pointer);
          if (Number.isFinite(targetAngle)) {
            this.aimAngle = Phaser.Math.Angle.RotateTo(
              this.aimAngle,
              targetAngle,
              Math.max(0.18, (deltaMs / 1000) * 18)
            );
          }
          return;
        }
      } else {
        return;
      }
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
      timeLoopCount: this.timeLoopCount,
      shiftCycleSec: SHIFT_CYCLE_SEC,
      eerieLevel: this.eerieLevel,
      nextMilestoneSec: getNextMilestoneSec(this.bossesSpawned),
      dashCooldownMs: this.dashCooldownMs,
      dashCooldownMaxMs: this.dashCooldownMaxMs,
      dashReady: this.dashCooldownMs <= 0,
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

  _emitRadarUpdate() {
    if (!this.bus || !this.player) return;
    const px = this.player.x;
    const py = this.player.y;
    const floorCfg = STORE_FLOORS[this.floorId] || STORE_FLOORS.main_market;
    const halfW = 560;
    const halfH = 400;

    const obstacles = [];
    for (const obs of this._activeObstacles) {
      if (
        obs.x + obs.width < px - halfW ||
        obs.x > px + halfW ||
        obs.y + obs.height < py - halfH ||
        obs.y > py + halfH
      ) {
        continue;
      }
      obstacles.push({ x: obs.x, y: obs.y, w: obs.width, h: obs.height });
    }

    const enemies = [];
    for (const enemy of this._getLivingEnemies()) {
      if (Math.abs(enemy.x - px) > halfW || Math.abs(enemy.y - py) > halfH) {
        continue;
      }
      enemies.push({ x: enemy.x, y: enemy.y, t: enemy.enemyType });
    }

    const beacons = [];
    for (const entry of this.loadedChunks.values()) {
      for (const em of entry.emergencyLights || []) {
        if (Math.abs(em.x - px) <= halfW && Math.abs(em.y - py) <= halfH) {
          beacons.push({ x: em.x, y: em.y, rgb: em.rgb });
        }
      }
    }

    const chests = [];
    for (const chest of this.supplyChests) {
      if (!chest.active) continue;
      if (Math.abs(chest.x - px) <= halfW && Math.abs(chest.y - py) <= halfH) {
        chests.push({ x: chest.x, y: chest.y, isJackpot: Boolean(chest.isJackpot) });
      }
    }

    this.bus.emit(EVENTS.RADAR_UPDATE, {
      playerX: px,
      playerY: py,
      aimAngle: this.aimAngle,
      flashlightOn: this.flashlightOn,
      floorId: this.floorId,
      floorCode: floorCfg.code,
      accent: floorCfg.accent,
      obstacles,
      enemies,
      beacons,
      chests,
      boss:
        this.activeBoss?.active && !this.activeBoss.isDead
          ? { x: this.activeBoss.x, y: this.activeBoss.y, name: this.activeBoss.bossName }
          : null,
      portal: this.activePortal
        ? { x: this.activePortal.x, y: this.activePortal.y, floorCode: this.activePortal.floorCode }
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

    if (vx === 0 && vy === 0 && (this.virtualInput.moveX !== 0 || this.virtualInput.moveY !== 0)) {
      vx = this.virtualInput.moveX;
      vy = this.virtualInput.moveY;
      if (this._aimMode !== 'gamepad') this._aimMode = 'keyboard';
    }

    const floorSpeedMult = (STORE_FLOORS[this.floorId]?.speedMult || 1) *
      this.departmentSystem.speedMultiplier(this.player);
    const chillMult = this.playerChillMs > 0 ? 0.68 : 1;
    const feverSpeedMult = this.feverTimerMs > 0 ? COMBO_CONFIG.feverMoveSpeedMult : 1;

    if (this.dashActiveMs > 0) {
      const dashSpeed = DASH_FLARE_CONFIG.dashSpeed * floorSpeedMult * feverSpeedMult;
      this.player.setVelocity(this.dashDirX * dashSpeed, this.dashDirY * dashSpeed);
      this.facingAngle = Math.atan2(this.dashDirY, this.dashDirX);
      this.player.setRotation(this.facingAngle);
      if (Math.random() < 0.6) {
        this._spawnSparks(this.player.x, this.player.y, 0xfef08a, 1);
      }
    } else if (vx !== 0 || vy !== 0) {
      const len = Math.hypot(vx, vy);
      const nx = vx / len;
      const ny = vy / len;
      const mag = Math.min(1, len);
      const speed = this.playerStats.moveSpeed * floorSpeedMult * chillMult * feverSpeedMult * mag;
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
      this.player.setAlpha(!this.reduceFlash && Math.floor(this.invulnTimerMs / 65) % 2 === 0 ? 0.52 : 1.0);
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

  _applyPlayerDamage(amount, sourceId, sourceLabel) {
    if (!this.combatActive || this.timeAnomalyActive) return;
    const damage = Math.max(0, Math.round(amount));
    this.playerStats.hp = Math.max(0, this.playerStats.hp - damage);
    this.invulnTimerMs = PLAYER_BASE_STATS.invulnMs;
    this.playerHitFlashMs = 150;

    if (!this.reducedCameraMotion.matches) this.cameras?.main?.shake?.(110, 0.0045);
    this.sfx.playPlayerHit();
    this._spawnFloatingText(this.player.x, this.player.y - 18, `-${damage}`, '#dc2626');

    this.bus?.emit(EVENTS.PLAYER_DAMAGED, {
      hp: this.playerStats.hp,
      maxHp: this.playerStats.maxHp,
      damage,
      sourceId,
      sourceLabel,
      combatTimeElapsed: this.combatTimeElapsed,
    });
  }

  // --- Subsystem Delegations (preserving internal & test contracts) ---

  _clearAllChunks() { return this.worldStreamer.clearAllChunks(); }
  _destroyChunkEntry(entry) { return this.worldStreamer.destroyChunkEntry(entry); }
  _createChunkVisuals(chunk) { return this.worldStreamer.createChunkVisuals(chunk); }
  _updateChunkStreaming(force = false) {
    const changed = this.worldStreamer.updateChunkStreaming(force);
    if (changed) this.departmentSystem.syncShutterObstacle();
    return changed;
  }
  _rebuildWorldAtSpawn(floorId, floorNumber, seed) { return this.worldStreamer.rebuildWorldAtSpawn(floorId, floorNumber, seed); }
  _getActiveObstacles() { return this._activeObstacles; }
  _hasLineOfSight(x1, y1, x2, y2) { return this.worldStreamer.hasLineOfSight(x1, y1, x2, y2); }
  _entityOverlapsAnyObstacle(entity, radius) { return this.worldStreamer.entityOverlapsAnyObstacle(entity, radius); }
  _isWalkableCircle(x, y, radius) { return this.worldStreamer.isWalkableCircle(x, y, radius); }
  _resolveShelfOverlaps(entity, radius) { return this.worldStreamer.resolveShelfOverlaps(entity, radius); }
  _countEnemyShelfOverlaps() { return this.worldStreamer.countEnemyShelfOverlaps(); }
  _getNextFloorId(explicitFloorId) { return this.worldStreamer.getNextFloorId(explicitFloorId); }
  _despawnPortal(emitClear = false) { return this.worldStreamer.despawnPortal(emitClear); }
  _spawnPortal(targetFloorId, nearPoint = null) { return this.worldStreamer.spawnPortal(targetFloorId, nearPoint); }
  _updatePortalLifecycle(dtSec, deltaMs) { return this.worldStreamer.updatePortalLifecycle(dtSec, deltaMs); }
  _enterPortal() { return this.worldStreamer.enterPortal(); }
  _ensureSupplyChestTexture() { return this.worldStreamer.ensureSupplyChestTexture(); }
  _spawnSupplyChest(worldX, worldY, isJackpot = false) { return this.worldStreamer.spawnSupplyChest(worldX, worldY, isJackpot); }
  _updateSupplyChests(dtSec, deltaMs) { return this.worldStreamer.updateSupplyChests(dtSec, deltaMs); }
  _collectSupplyChest(chest) { return this.worldStreamer.collectSupplyChest(chest); }

  _addLightFlash(x, y, radius = 90, ttlMs = 180) { return this.lightingRenderer.addLightFlash(x, y, radius, ttlMs); }
  _updateLightFlashes(deltaMs) { return this.lightingRenderer.updateLightFlashes(deltaMs); }
  _renderDarknessOverlay() { return this.lightingRenderer.renderDarknessOverlay(); }
  _renderEnemyEyeGlows() { return this.lightingRenderer.renderEnemyEyeGlows(); }
  _renderShadows() { return this.lightingRenderer.renderShadows(); }

  _emitIntroBeat(key, payload) { return this.cutsceneDirector.emitIntroBeat(key, payload); }
  _setIntroSpeech(message, isAlert = false) { return this.cutsceneDirector.setIntroSpeech(message, isAlert); }
  _destroyIntroSpeech() { return this.cutsceneDirector.destroyIntroSpeech(); }
  _spawnIntroElectricalSpark(ox, oy) { return this.cutsceneDirector.spawnIntroElectricalSpark(ox, oy); }
  _spawnIntroStarterEnemies() { return this.cutsceneDirector.spawnIntroStarterEnemies(); }
  _updateIntroSequence(deltaMs) { return this.cutsceneDirector.updateIntroSequence(deltaMs); }
  _completeIntro(skipped = false) { return this.cutsceneDirector.completeIntro(skipped); }
  _syncEerieLevel(announce = false) { return this.cutsceneDirector.syncEerieLevel(announce); }
  _updateTimeLoopAndEerie(dtSec) { return this.cutsceneDirector.updateTimeLoopAndEerie(dtSec); }
  _beginTimeLoopAnomaly() { return this.cutsceneDirector.beginTimeLoopAnomaly(); }
  _disperseWorldElementsRandomly() { return this.cutsceneDirector.disperseWorldElementsRandomly(); }
  _updateTimeAnomalySequence(realDeltaMs) { return this.cutsceneDirector.updateTimeAnomalySequence(realDeltaMs); }
  _updateBackroomsAmbience(deltaMs) { return this.cutsceneDirector.updateBackroomsAmbience(deltaMs); }

  _spawnSparks(x, y, colorHex, count) { return this.vfxSystem.spawnSparks(x, y, colorHex, count); }
  _spawnSmoke(x, y, colorHex, count) { return this.vfxSystem.spawnSmoke(x, y, colorHex, count); }
  _spawnFlare(x, y, colorHex, targetSize = 44) { return this.vfxSystem.spawnFlare(x, y, colorHex, targetSize); }
  _spawnFloorSplat(x, y, kind) { return this.vfxSystem.spawnFloorSplat(x, y, kind); }
  _spawnFloatingText(x, y, label, color, opts) { return this.vfxSystem.spawnFloatingText(x, y, label, color, opts); }
  _renderBumperIndicator() { return this.vfxSystem.renderBumperIndicator(); }
  _renderPortalVisuals() { return this.vfxSystem.renderPortalVisuals(); }
  _updateVisualCues(deltaMs) { return this.vfxSystem.updateVisualCues(deltaMs); }

  _updateWeaponMounts(deltaMs = 0) { return this.weaponSystem.updateWeaponMounts(deltaMs); }
  _updateCartVisual(deltaMs = 0) { return this.weaponSystem.updateCartVisual(deltaMs); }
  _updateWeapons(deltaMs) { return this.weaponSystem.updateWeapons(deltaMs); }
  _updateClearancePulse(deltaMs) { return this.weaponSystem.updateClearancePulse(deltaMs); }
  _tryFireCart(weapon) { return this.weaponSystem.tryFireCart(weapon); }
  _tryFirePricingGun(weapon) { return this.weaponSystem.tryFirePricingGun(weapon); }
  _updatePendingBursts(deltaMs) { return this.weaponSystem.updatePendingBursts(deltaMs); }
  _tryFireMop(weapon) { return this.weaponSystem.tryFireMop(weapon); }
  _updateSoapyPuddles(deltaMs) { return this.weaponSystem.updateSoapyPuddles(deltaMs); }
  _tryFireBarcodeLaser(weapon) { return this.weaponSystem.tryFireBarcodeLaser(weapon); }
  _tryFireCanLauncher(weapon) { return this.weaponSystem.tryFireCanLauncher(weapon); }
  _explodeCanBomb(...args) { return this.weaponSystem.explodeCanBomb(...args); }
  _updatePendingClusterBombs(deltaMs) { return this.weaponSystem.updatePendingClusterBombs(deltaMs); }
  _findNearestTarget(maxRange) { return this.weaponSystem.findNearestTarget(maxRange); }
  _firePriceTag(angle, damage, isTier2, isTier3 = false) { return this.weaponSystem.firePriceTag(angle, damage, isTier2, isTier3); }
  _updateProjectiles(deltaMs) { return this.weaponSystem.updateProjectiles(deltaMs); }
  _onProjectileHitObstacle(proj) { return this.weaponSystem.onProjectileHitObstacle(proj); }
  _onProjectileHitEnemy(proj, enemy) { return this.weaponSystem.onProjectileHitEnemy(proj, enemy); }
  _recordDominoImpact(target, damage) { return this.weaponSystem.recordDominoImpact(target, damage); }
  _checkDominoChain(flyingEnemy, allEnemies) { return this.weaponSystem.checkDominoChain(flyingEnemy, allEnemies); }

  _getLivingEnemies() { return this.enemySystem.getLivingEnemies(); }
  _getCombatTargets() { return this.enemySystem.getCombatTargets(); }
  _findFrontierSpawnPoint(r, minD, maxD) { return this.enemySystem.findFrontierSpawnPoint(r, minD, maxD); }
  _getDifficultyParams() { return this.enemySystem.getDifficultyParams(); }
  _updateSpawning(deltaMs) { return this.enemySystem.updateSpawning(deltaMs); }
  _spawnEnemy(type, x, y, scaleOrDiff = 1.0) { return this.enemySystem.spawnEnemy(type, x, y, scaleOrDiff); }
  _updateMilestoneBosses(deltaMs) { return this.enemySystem.updateMilestoneBosses(deltaMs); }
  _spawnBoss(bossId = 'boss_pallet_golem') { return this.enemySystem.spawnBoss(bossId); }
  _updateActiveBoss(deltaMs) { return this.enemySystem.updateActiveBoss(deltaMs); }
  _updateBossProjectiles(deltaMs) { return this.enemySystem.updateBossProjectiles(deltaMs); }
  _onBossProjectileHitObstacle(proj) { return this.enemySystem.onBossProjectileHitObstacle(proj); }
  _onBossProjectileHitPlayer(player, proj) { return this.enemySystem.onBossProjectileHitPlayer(player, proj); }
  _onBossHitObstacle(boss) { return this.enemySystem.onBossHitObstacle(boss); }
  _onBossTouchPlayer(player, boss) { return this.enemySystem.onBossTouchPlayer(player, boss); }
  _onProjectileHitBoss(proj, boss) { return this.enemySystem.onProjectileHitBoss(proj, boss); }
  _damageBoss(boss, amount) { return this.enemySystem.damageBoss(boss, amount); }
  _onEnemyHitObstacle(enemy) { return this.enemySystem.onEnemyHitObstacle(enemy); }
  _onEnemyTouchPlayer(player, enemy) { return this.enemySystem.onEnemyTouchPlayer(player, enemy); }
  _damageEnemy(enemy, amount, opts) { return this.enemySystem.damageEnemy(enemy, amount, opts); }
  _updateEnemies(deltaMs) { return this.enemySystem.updateEnemies(deltaMs); }
  _updateEnemyProjectiles(deltaMs) { return this.enemySystem.updateEnemyProjectiles(deltaMs); }
  _updateAcidPuddles(deltaMs) { return this.enemySystem.updateAcidPuddles(deltaMs); }
  _onEnemyProjectileHitObstacle(proj) { return this.enemySystem.onEnemyProjectileHitObstacle(proj); }
  _onEnemyProjectileHitPlayer(player, proj) { return this.enemySystem.onEnemyProjectileHitPlayer(player, proj); }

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
      activeAcidPuddlesCount: this.activeAcidPuddles.length,
      supplyChestsCount: this.supplyChests.filter((c) => c.active).length,
      activePickupsCount: this.activePickups.filter((p) => p.active).length,
      comboCount: this.comboCount,
      bestCombo: this.bestCombo,
      feverActive: this.feverTimerMs > 0,
      eerieLevel: this.eerieLevel,
      timeLoopCount: this.timeLoopCount,
      timeAnomalyActive: this.timeAnomalyActive,
      dashCooldownMs: this.dashCooldownMs,
      dashReady: this.dashCooldownMs <= 0,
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

  debugSpawnChest(isJackpot = false) {
    if (!this.combatActive || !this.player) return null;
    const ang = this.aimAngle;
    const tx = this.player.x + Math.cos(ang) * 95;
    const ty = this.player.y + Math.sin(ang) * 95;
    const chest = this._spawnSupplyChest(tx, ty, Boolean(isJackpot));
    this._emitRadarUpdate();
    return chest;
  }

  debugTriggerTimeDistortion() {
    this.unlockAudio();
    this.combatTimeElapsed = Math.max(
      this.combatTimeElapsed,
      (this.timeLoopCount + 1) * SHIFT_CYCLE_SEC + 0.1
    );
    const loopNum = this._beginTimeLoopAnomaly();
    this._emitWaveTick();
    return loopNum;
  }

  debugTriggerBallastSurge() {
    this.unlockAudio();
    this._spawnIntroElectricalSpark(-90, -55);
    this._spawnIntroElectricalSpark(95, 45);
    if (!this.reducedCameraMotion.matches) this.cameras?.main?.shake?.(260, 0.006);
    this._flashlightFlickerMs = 520;
  }

  debugTriggerFlashlightFlicker() {
    this.unlockAudio();
    this._flashlightFlickerMs = 760;
    this.sfx.playFluorescentPop(this.player?.x ?? SPAWN_PLAZA_CENTER.x, this.player?.x ?? SPAWN_PLAZA_CENTER.x);
  }

  debugSetEerieLevel(level = 0) {
    this.unlockAudio();
    const clamped = Math.max(0, Math.min(4, Number(level) || 0));
    this._debugEerieOverride = clamped;
    this.eerieLevel = clamped;
    this.bgm.setEerieLevel(clamped);
    this.sfx.setEerieLevel(clamped);
    this.bus?.emit(EVENTS.EERIE_UPDATED, {
      eerieLevel: clamped,
      floorNumber: this.floorNumber,
      loopCount: this.timeLoopCount,
    });
    this._renderDarknessOverlay();
    return clamped;
  }

  debugPlayEerieAmbience() {
    this.unlockAudio();
    const panOffset = (Math.random() < 0.5 ? -1 : 1) * 240;
    this.sfx.playEerieAmbience(
      Math.max(1, this.eerieLevel),
      (this.player?.x ?? SPAWN_PLAZA_CENTER.x) + panOffset,
      this.player?.x ?? SPAWN_PLAZA_CENTER.x
    );
  }

  debugSpawnBehindPlayer(type = 'expired_can') {
    if (!this.combatActive || !this.player) return null;
    const backAngle = this.aimAngle + Math.PI + (Math.random() - 0.5) * 0.7;
    const dist = 190 + Math.random() * 60;
    const openPt = findNearestOpenPoint(
      this.loadedChunks,
      this.player.x + Math.cos(backAngle) * dist,
      this.player.y + Math.sin(backAngle) * dist,
      20
    );
    return this.debugSpawnEnemy(type, openPt.x, openPt.y);
  }
}
