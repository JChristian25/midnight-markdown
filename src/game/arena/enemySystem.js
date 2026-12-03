import Phaser from 'phaser';
import {
  ENEMIES,
  MINI_BOSSES,
  MINI_BOSS_ORDER,
  getNextMilestoneSec,
} from '../../config/catalog.js';
import { EVENTS } from '../../state/events.js';
import { findNearestOpenPoint } from '../infiniteWorld.js';
import { getDifficultyParams as fallbackDifficultyParams } from '../layoutGenerator.js';
import {
  ENEMY_DISPLAY_SIZE,
  ENEMY_MASS,
  ENEMY_RECYCLE_DISTANCE_PX,
  ENEMY_TEXTURES,
  MAX_ACID_PUDDLES,
  MAX_ACTIVE_CHESTS,
  PROJECTILE_MAX_DISTANCE_PX,
  SPAWN_PLAZA_CENTER,
  applyFillFlash,
  clearSpriteTint,
} from './constants.js';

/**
 * Manages regular enemies, inverse-flashlight flanking AI, milestone Mini-Bosses,
 * boss projectile patterns, enemy recycling, and soft separation.
 */
export class EnemySystem {
  /**
   * @param {import('../ArenaScene.js').ArenaScene} scene
   */
  constructor(scene) {
    this.scene = scene;
  }

  getLivingEnemies() {
    const s = this.scene;
    if (!s.enemies) return [];
    return s.enemies.getChildren().filter((e) => e.active && !e.isDead);
  }

  getCombatTargets() {
    const s = this.scene;
    const targets = [...this.getLivingEnemies()];
    if (s.activeBoss?.active && !s.activeBoss.isDead) {
      targets.push(s.activeBoss);
    }
    return targets;
  }

  findFrontierSpawnPoint(clearanceRadius = 20, minDist = 330, maxDist = 520) {
    const s = this.scene;
    const px = s.player?.x ?? SPAWN_PLAZA_CENTER.x;
    const py = s.player?.y ?? SPAWN_PLAZA_CENTER.y;
    const random = () => s.runRandom?.('enemies') ?? Math.random();

    let baseAngle;
    if (s.flashlightOn && random() < 0.72) {
      const backAngle = s.aimAngle + Math.PI;
      baseAngle = backAngle + (random() - 0.5) * 2.15;
    } else {
      baseAngle = random() * Math.PI * 2;
    }

    const dist = minDist + random() * (maxDist - minDist);
    const candX = px + Math.cos(baseAngle) * dist;
    const candY = py + Math.sin(baseAngle) * dist;

    const pt = findNearestOpenPoint(s.loadedChunks, candX, candY, clearanceRadius);
    if (Math.hypot(pt.x - px, pt.y - py) >= 220) {
      return pt;
    }

    const altX = px - Math.cos(baseAngle) * dist;
    const altY = py - Math.sin(baseAngle) * dist;
    return findNearestOpenPoint(s.loadedChunks, altX, altY, clearanceRadius);
  }

  getDifficultyParams() {
    const s = this.scene;
    if (s.runState?.getDifficultyParams) {
      return s.runState.getDifficultyParams(s.combatTimeElapsed);
    }
    return fallbackDifficultyParams(s.combatTimeElapsed);
  }

  getSpawnWindow() {
    const t = this.scene.combatTimeElapsed;
    if (t < 15) return { cap: 3, interval: 4000, batch: 1, lull: false };
    if (t < 45) return { cap: 5, interval: 2300, batch: 1, lull: (t - 15) % 15 >= 10 };
    return { cap: 8, interval: 1900, batch: 2, lull: (t - 45) % 18 >= 13 };
  }

  updateSpawning(deltaMs) {
    const s = this.scene;
    const window = this.getSpawnWindow();
    if (window.lull || (s.activeBoss?.active && !s.activeBoss.isDead &&
        s.combatTimeElapsed < s.activeBoss.reinforcementsAfter)) return;

    s.spawnTimerMs -= deltaMs;
    if (s.spawnTimerMs > 0) return;
    const diff = this.getDifficultyParams();
    s.spawnTimerMs = Math.max(window.interval, diff.spawnIntervalMs);

    const living = this.getLivingEnemies();
    const nearby = living.filter((enemy) => Math.hypot(enemy.x - s.player.x, enemy.y - s.player.y) <= 580);
    const count = Math.min(window.batch, window.cap - nearby.length, diff.maxActive - living.length);
    let hasSpecial = nearby.some((enemy) => enemy.enemyType === 'spoiled_soda' || enemy.enemyType === 'spill_spitter');

    for (let i = 0; i < count; i += 1) {
      let type = this.pickWeightedEnemyType(diff.weights);
      const special = type === 'spoiled_soda' || type === 'spill_spitter';
      if (s.combatTimeElapsed < 15 || (s.combatTimeElapsed < 45 && hasSpecial && special)) type = 'expired_can';
      const radius = ENEMIES[type]?.radius ?? 14;
      const sp = this.findFrontierSpawnPoint(radius + 6, 340, 540);
      if (s.checkoutEncounter.blocksSpawn(sp.x, sp.y, radius)) continue;
      this.spawnEnemy(type, sp.x, sp.y, diff);
      hasSpecial ||= type === 'spoiled_soda' || type === 'spill_spitter';
    }
  }

  pickWeightedEnemyType(weights, combatTimeSec = this.scene.combatTimeElapsed, floorId = this.scene.floorId, eerieLevel = this.scene.eerieLevel) {
    const random = () => this.scene.runRandom?.('enemies') ?? Math.random();
    // Floor-exclusive creatures emerge after 12s on specialized floors
    if (combatTimeSec >= 12) {
      const floorRoll = random();
      if (floorId === 'cold_storage' && floorRoll < 0.25) return 'frost_crawler';
      if (floorId === 'stockroom' && floorRoll < 0.24) return 'pallet_hauler';
      if (floorId === 'deli_bakery' && floorRoll < 0.25) return 'grease_fiend';
      if (floorId === 'wet_produce' && floorRoll < 0.28) return 'wet_slinker';
      if (floorId === 'checkout_concourse' && floorRoll < 0.28) return 'receipt_wraith';
    }

    const entries = [
      ['expired_can', weights?.expired_can || 0.5],
      ['spoiled_soda', weights?.spoiled_soda || 0],
      ['frozen_meal', weights?.frozen_meal || 0],
    ];

    if (combatTimeSec >= 20) {
      entries.push(['weeping_mannequin', 0.11 + (eerieLevel || 0) * 0.025]);
    }
    if (combatTimeSec >= 28) {
      entries.push(['spill_spitter', 0.11]);
    }

    const totalWeight = entries.reduce((sum, [, w]) => sum + Math.max(0, w), 0);
    if (totalWeight <= 0) return 'expired_can';

    let roll = random() * totalWeight;
    for (const [type, w] of entries) {
      const safeW = Math.max(0, w);
      if (roll < safeW) return type;
      roll -= safeW;
    }
    return 'expired_can';
  }

  spawnEnemy(type, x, y, scaleOrDiff = 1.0, { staged = false } = {}) {
    const s = this.scene;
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
    const sprite = s.physics.add.sprite(x, y, texKey).setDepth(13);
    s.enemies.add(sprite);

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
    sprite.damageScale = damageScale;
    sprite.credits = def.credits;
    sprite.xp = def.xp ?? 8;
    sprite.knockbackResist = def.knockbackResist;
    sprite.massWeight = ENEMY_MASS[type] || 1.0;
    sprite.isDead = false;
    sprite.isBoss = false;

    s._resolveShelfOverlaps(sprite, def.radius);
    if (s._entityOverlapsAnyObstacle(sprite, def.radius - 1)) {
      const openPt = findNearestOpenPoint(s.loadedChunks, sprite.x, sprite.y, def.radius + 4);
      sprite.setPosition(openPt.x, openPt.y);
      sprite.body?.reset?.(openPt.x, openPt.y);
      s._resolveShelfOverlaps(sprite, def.radius);
    }

    sprite.knockbackTimerMs = 0;
    sprite.knockbackVx = 0;
    sprite.knockbackVy = 0;
    sprite.slowTimerMs = 0;
    sprite.slowFactor = 1;
    sprite.blindTimerMs = 0;
    sprite.isPetrified = false;
    sprite.domino = null;
    sprite.hitFlashTimerMs = 0;

    sprite.slideDir = (s.runRandom?.('enemies') ?? Math.random()) < 0.5 ? -1 : 1;
    sprite.flankSign = (s.runRandom?.('enemies') ?? Math.random()) < 0.5 ? -1 : 1;
    sprite.stuckCheckMs = 0;
    sprite.lastCheckX = sprite.x;
    sprite.lastCheckY = sprite.y;

    sprite.aiState = 'approach';
    sprite.aiTimerMs = 0;
    sprite.attackCooldownMs = def.fireCooldownMs
      ? 800 + (s.runRandom?.('attacks') ?? Math.random()) * 900
      : 0;
    sprite.chargeAngle = 0;
    sprite.foamAccumMs = 0;
    sprite.wobblePhase = Math.random() * Math.PI * 2;

    if (type === 'spoiled_soda' && !s.seenSodaAlert) {
      s.seenSodaAlert = true;
      s.bus?.emit(EVENTS.ALERT_TOAST, {
        id: 'spoiled_soda_intro',
        title: 'SPOILED SODA!',
        message: 'Fizzing bottles telegraph red lines before charging!',
        tone: 'warning',
      });
    } else if (type === 'frozen_meal' && !s.seenFrozenAlert) {
      s.seenFrozenAlert = true;
      s.bus?.emit(EVENTS.ALERT_TOAST, {
        id: 'frozen_meal_intro',
        title: 'SWOLLEN FROZEN MEAL!',
        message: 'Bulky frost-trays clog narrow aisles — flank around!',
        tone: 'info',
      });
    } else if (type === 'weeping_mannequin' && !staged && !s.seenMannequinAlert) {
      s.seenMannequinAlert = true;
      s.bus?.emit(EVENTS.ALERT_TOAST, {
        id: 'mannequin_intro',
        title: 'WEEPING MANNEQUIN!',
        message: 'DO NOT LOOK AWAY — HOLD YOUR FLASHLIGHT BEAM TO FREEZE IT!',
        tone: 'danger',
      });
    } else if (type === 'spill_spitter' && !s.seenSpitterAlert) {
      s.seenSpitterAlert = true;
      s.bus?.emit(EVENTS.ALERT_TOAST, {
        id: 'spitter_intro',
        title: 'SPILL SPITTER!',
        message: 'Ranged mop-horror lobs toxic puddles from down the aisle!',
        tone: 'warning',
      });
    }

    return sprite;
  }

  // --- Milestone Mini-Bosses ---

  updateMilestoneBosses(_deltaMs) {
    const s = this.scene;
    if (s.activeBoss?.active && !s.activeBoss.isDead) return;
    const nextSec = getNextMilestoneSec(s.bossesSpawned);
    if (s.combatTimeElapsed >= nextSec) {
      const bossId = MINI_BOSS_ORDER[s.bossesSpawned % MINI_BOSS_ORDER.length];
      s.bossesSpawned += 1;
      this.spawnBoss(bossId);
    }
  }

  spawnBoss(bossId = 'boss_pallet_golem') {
    const s = this.scene;
    const def = MINI_BOSSES[bossId] || MINI_BOSSES.boss_pallet_golem;
    if (!def) return null;

    if (s.activeBoss) {
      s.activeBoss.destroy?.();
      s.activeBoss = null;
    }

    const spawnPt = this.findFrontierSpawnPoint(def.radius + 10, 260, 360);
    const texKey = s.textures?.exists?.(def.textureKey) ? def.textureKey : 'boss_pallet_golem';
    const boss = s.physics.add.sprite(spawnPt.x, spawnPt.y, texKey).setDepth(14);
    s.bossGroup.add(boss);

    const displaySize = 92;
    boss.setDisplaySize(displaySize, displaySize);
    const texW = boss.width || 128;
    const texH = boss.height || 128;
    const scaleX = boss.scaleX || 1;
    const unscaledR = (def.radius + 0.001) / scaleX;
    boss.body.setCircle(unscaledR, texW / 2 - unscaledR, texH / 2 - unscaledR);
    boss.body.updateFromGameObject?.();

    const diff = this.getDifficultyParams();
    const cycleScale = 1 + Math.floor(Math.max(0, s.bossesSpawned - 1) / MINI_BOSS_ORDER.length) * 0.35;
    const maxHp = Math.round(def.hp * cycleScale * (diff.bossHpScale || 1));

    boss.isBoss = true;
    boss.isDead = false;
    boss.bossId = def.id;
    boss.bossName = def.name;
    boss.tagline = def.tagline;
    boss.attackStyle = def.attackStyle;
    boss.reinforcementsAfter = s.combatTimeElapsed + 6;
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

    s._resolveShelfOverlaps(boss, boss.radius);
    s.activeBoss = boss;
    s.bgm.setMode('boss');

    s.sfx.playBossAlert();
    if (!s.reducedCameraMotion?.matches) s.cameras?.main?.shake?.(160, 0.005);
    s.activeRingCues.push({
      x: boss.x,
      y: boss.y,
      radius: def.radius,
      maxGrow: 64,
      color: 0xdc2626,
      lineWidth: 4,
      ttlMs: 420,
      maxTtlMs: 420,
    });
    s._spawnFloatingText(boss.x, boss.y - 46, `${def.name.toUpperCase()}!`, '#facc15');

    s.bus?.emit(EVENTS.ALERT_TOAST, {
      id: `boss_${def.id}_${s.bossesSpawned}`,
      title: `MINI-BOSS: ${def.name.toUpperCase()}`,
      message: def.tagline,
      tone: 'danger',
    });

    s.bus?.emit(EVENTS.BOSS_SPAWNED, {
      id: def.id,
      name: def.name,
      tagline: def.tagline,
      hp: boss.hp,
      maxHp: boss.maxHp,
    });

    return boss;
  }

  updateActiveBoss(deltaMs) {
    const s = this.scene;
    const boss = s.activeBoss;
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
      s._resolveShelfOverlaps(boss, boss.radius);
      return;
    }

    const px = s.player?.x ?? SPAWN_PLAZA_CENTER.x;
    const py = s.player?.y ?? SPAWN_PLAZA_CENTER.y;
    const dist = Math.hypot(px - boss.x, py - boss.y);

    if (dist > 1050) {
      const openPt = this.findFrontierSpawnPoint(boss.radius + 8, 340, 440);
      boss.setPosition(openPt.x, openPt.y);
      boss.body?.reset?.(openPt.x, openPt.y);
      s._resolveShelfOverlaps(boss, boss.radius);
    }

    const def = MINI_BOSSES[boss.bossId];
    if (!def) return;

    if (boss.attackStyle === 'slam_dash') {
      this.updatePalletGolemAI(boss, def, deltaMs, px, py, dist);
    } else if (boss.attackStyle === 'fizz_nova') {
      this.updateSodaBaronAI(boss, def, deltaMs, px, py, dist);
    } else {
      this.updateFreezerKingAI(boss, def, deltaMs, px, py, dist);
    }

    s._resolveShelfOverlaps(boss, boss.radius);
  }

  updatePalletGolemAI(boss, def, deltaMs, px, py, dist) {
    const s = this.scene;
    if (boss.aiState === 'approach') {
      boss.attackCooldownMs = Math.max(0, boss.attackCooldownMs - deltaMs);
      if (boss.attackCooldownMs <= 0 && dist <= def.triggerRange && s._hasLineOfSight(boss.x, boss.y, px, py)) {
        boss.aiState = 'windup';
        boss.aiTimerMs = def.windupMs;
        boss.chargeAngle = Math.atan2(py - boss.y, px - boss.x);
        boss.setVelocity(0, 0);
        s.sfx.playSodaCharge(boss.x, px);
        return;
      }
      const base = boss.baseSpeed || def.speed;
      const chaseSpeed = dist > 460 ? base * 1.4 : base;
      this.steerTowardPlayer(boss, deltaMs, px, py, chaseSpeed);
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
        s._spawnSmoke(boss.x, boss.y, 0xd6b384, 1);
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

  updateSodaBaronAI(boss, def, deltaMs, px, py, dist) {
    const s = this.scene;
    if (boss.aiState === 'approach') {
      boss.attackCooldownMs -= deltaMs;
      if (boss.attackCooldownMs <= 0 && dist <= 460) {
        boss.aiState = 'windup';
        boss.aiTimerMs = 440;
        boss.chargeAngle = Math.atan2(py - boss.y, px - boss.x);
        boss.setVelocity(0, 0);
        s.sfx.playSodaCharge(boss.x, px);
        return;
      }
      const base = boss.baseSpeed || def.speed;
      const chaseSpeed = dist > 460 ? base * 1.4 : base;
      this.steerTowardPlayer(boss, deltaMs, px, py, chaseSpeed);
      boss.setFlipX(px < boss.x);
      return;
    }

    if (boss.aiState === 'windup') {
      boss.aiTimerMs -= deltaMs;
      boss.setVelocity(0, 0);
      applyFillFlash(boss, Math.floor(boss.aiTimerMs / 75) % 2 === 0 ? 0xf472b6 : 0xffffff);
      if (boss.aiTimerMs <= 0) {
        clearSpriteTint(boss);
        this.fireBossNova(boss, def, 'boss_fizz_orb', false);
        boss.aiState = 'approach';
        boss.attackCooldownMs = def.attackIntervalMs;
      }
    }
  }

  updateFreezerKingAI(boss, def, deltaMs, px, py, dist) {
    const s = this.scene;
    if (boss.aiState === 'approach') {
      boss.attackCooldownMs -= deltaMs;
      if (boss.attackCooldownMs <= 0 && dist <= 460) {
        boss.aiState = 'windup';
        boss.aiTimerMs = 480;
        boss.chargeAngle = Math.atan2(py - boss.y, px - boss.x);
        boss.setVelocity(0, 0);
        s.sfx.playEnemyHit('frozen_meal', boss.x, px);
        return;
      }
      const base = boss.baseSpeed || def.speed;
      const chaseSpeed = dist > 460 ? base * 1.4 : base;
      this.steerTowardPlayer(boss, deltaMs, px, py, chaseSpeed);
      boss.setFlipX(px < boss.x);
      return;
    }

    if (boss.aiState === 'windup') {
      boss.aiTimerMs -= deltaMs;
      boss.setVelocity(0, 0);
      applyFillFlash(boss, Math.floor(boss.aiTimerMs / 80) % 2 === 0 ? 0x38bdf8 : 0xe0f2fe);
      if (boss.aiTimerMs <= 0) {
        clearSpriteTint(boss);
        s.activeRingCues.push({
          x: boss.x,
          y: boss.y,
          radius: boss.radius,
          maxGrow: 165,
          color: 0x38bdf8,
          lineWidth: 5,
          ttlMs: 420,
          maxTtlMs: 420,
        });
        this.fireBossNova(boss, def, 'boss_frost_shard', true);
        if (dist <= 165 && s.invulnTimerMs <= 0) {
          s.playerChillMs = 1200;
          s._applyPlayerDamage(Math.round(def.projectileDamage * (boss.damageScale || 1)), boss.bossId);
        }
        boss.aiState = 'approach';
        boss.attackCooldownMs = def.attackIntervalMs;
      }
    }
  }

  fireBossNova(boss, def, textureKey, appliesChill) {
    const s = this.scene;
    const count = def.novaCount || 8;
    const speed = def.projectileSpeed || 250;
    const damage = Math.round((def.projectileDamage || 14) * (boss.damageScale || 1));
    const baseAngle = boss.chargeAngle || 0;

    for (let i = 0; i < count; i += 1) {
      const angle = baseAngle + (i / count) * Math.PI * 2;
      const sx = boss.x + Math.cos(angle) * (boss.radius + 10);
      const sy = boss.y + Math.sin(angle) * (boss.radius + 10);
      const proj = s.physics.add.sprite(sx, sy, textureKey).setDepth(16);
      s.bossProjectiles.add(proj);
      proj.body.setSize(12, 12, true);
      proj.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
      proj.setRotation(angle);
      proj.damage = damage;
      proj.sourceId = boss.bossId;
      proj.appliesChill = appliesChill;
      proj.ttlMs = 2600;
    }

    s.sfx.playSodaCharge(boss.x, s.player?.x);
    s._spawnFlare(boss.x, boss.y, appliesChill ? 0x38bdf8 : 0xf472b6, 68);
  }

  updateBossProjectiles(deltaMs) {
    const s = this.scene;
    if (!s.bossProjectiles) return;
    const px = s.player?.x ?? 0;
    const py = s.player?.y ?? 0;
    for (const bp of [...s.bossProjectiles.getChildren()]) {
      if (!bp.active) continue;
      bp.ttlMs -= deltaMs;
      if (bp.ttlMs <= 0 || Math.hypot(bp.x - px, bp.y - py) > PROJECTILE_MAX_DISTANCE_PX) {
        bp.destroy();
      }
    }
  }

  onBossProjectileHitObstacle(proj) {
    const s = this.scene;
    if (!proj?.active) return;
    s._spawnSparks(proj.x, proj.y, proj.appliesChill ? 0x38bdf8 : 0xf472b6, 3);
    proj.destroy();
  }

  onBossProjectileHitPlayer(_player, proj) {
    const s = this.scene;
    if (!s.combatActive || !proj?.active) return;
    const dmg = proj.damage || 14;
    const sourceId = proj.sourceId;
    if (proj.appliesChill) {
      s.playerChillMs = 1200;
    }
    proj.destroy();
    if (s.invulnTimerMs <= 0) {
      s._applyPlayerDamage(dmg, sourceId);
    }
  }

  onBossHitObstacle(boss) {
    const s = this.scene;
    if (!boss?.active || boss.isDead) return;
    if (boss.attackStyle === 'slam_dash' && boss.aiState === 'charge') {
      boss.aiState = 'recover';
      boss.aiTimerMs = MINI_BOSSES[boss.bossId]?.recoverMs || 1400;
      boss.attackCooldownMs = 1700;
      boss.setVelocity(0, 0);
      boss.setRotation(0);
      s.sfx.playShelfThud(boss.x, s.player?.x);
      if (!s.reducedCameraMotion?.matches) s.cameras?.main?.shake?.(120, 0.004);
      s._spawnSmoke(boss.x, boss.y, 0xd6b384, 4);
      s._spawnSparks(boss.x, boss.y, 0xfacc15, 6);
    }
  }

  onBossTouchPlayer(_player, boss) {
    const s = this.scene;
    if (!s.combatActive || s.invulnTimerMs > 0) return;
    if (!boss?.active || boss.isDead) return;
    s._applyPlayerDamage(boss.damage, boss.bossId);
  }

  onProjectileHitBoss(proj, boss) {
    const s = this.scene;
    if (!proj?.active || !boss?.active || boss.isDead) return;
    if (proj.isBomb) {
      s._explodeCanBomb(proj);
      return;
    }
    if (proj.hitTargets?.has(boss)) return;
    proj.hitTargets?.add(boss);

    const rawDmg = proj.damage || 12;
    const hitRoll = s.rollCritDamage ? s.rollCritDamage(rawDmg) : { damage: rawDmg, isCrit: false };
    s._spawnSparks(proj.x, proj.y, hitRoll.isCrit ? 0xfacc15 : 0xfef08a, hitRoll.isCrit ? 7 : 4);
    this.damageBoss(boss, hitRoll.damage, { isCrit: hitRoll.isCrit });
    if ((proj.pierceRemaining || 0) > 0) {
      proj.pierceRemaining -= 1;
      return;
    }
    proj.destroy();
  }

  damageBoss(boss, amount, { isCrit = false } = {}) {
    const s = this.scene;
    if (!boss?.active || boss.isDead) return false;
    const dmg = Math.max(1, Math.round(amount));
    boss.hp = Math.max(0, boss.hp - dmg);
    boss.hitFlashTimerMs = 85;
    applyFillFlash(boss, isCrit ? 0xfacc15 : 0xffffff);

    if (isCrit) {
      s.sfx.playCritHit?.(boss.x, s.player?.x);
      s._spawnSparks(boss.x, boss.y, 0xfacc15, 7);
      s._spawnFloatingText(boss.x, boss.y - 26, `${dmg}!`, '#facc15', {
        fontSize: 18,
        scalePop: 1.5,
        ttlMs: 640,
      });
      s.triggerHitStop?.(26);
    } else if ((s.floatingTexts?.length || 0) < 28 && boss.hp > 0) {
      s._spawnFloatingText(boss.x, boss.y - 22, `${dmg}`, '#f8fafc', {
        fontSize: 12,
        scalePop: 1.15,
        ttlMs: 360,
      });
    }

    if (boss.hp > 0) {
      s.sfx.playEnemyHit('frozen_meal', boss.x, s.player?.x);
      s.bus?.emit(EVENTS.BOSS_UPDATED, {
        id: boss.bossId,
        hp: boss.hp,
        maxHp: boss.maxHp,
      });
      return false;
    }

    boss.isDead = true;
    const { bossId, bossName, credits, xp, x, y } = boss;

    s._spawnFloorSplat(x, y, 'boss');
    s._spawnSmoke(x, y, 0xfacc15, 6);
    s._spawnSparks(x, y, 0xfacc15, 14);
    s._spawnFlare(x, y, 0xfacc15, 86);
    s._addLightFlash(x, y, 140, 260);
    s._spawnFloatingText(x, y - 24, `BOSS DOWN! +$${credits}`, '#facc15', {
      fontSize: 16,
      scalePop: 1.45,
      ttlMs: 780,
    });
    s.sfx.playWaveClear();
    if (!s.reducedCameraMotion?.matches) s.cameras?.main?.shake?.(180, 0.0055);
    s.registerCombatKill?.(x, y, true);
    s.pickupSystem?.spawnEnemyDrops?.(x, y, bossId, true);
    s.triggerHitStop?.(38);

    boss.destroy();
    s.activeBoss = null;
    s.bgm.setMode('combat');

    s.bus?.emit(EVENTS.BOSS_UPDATED, { id: bossId, hp: 0, maxHp: boss.maxHp });
    s.bus?.emit(EVENTS.BOSS_DEFEATED, {
      bossId,
      bossName,
      credits,
      xp,
      x,
      y,
    });

    const nextFloorId = s._getNextFloorId();
    s._spawnPortal(nextFloorId, { x, y });
    s._spawnSupplyChest(x + 28, y - 16, true);
    s.portalTimerSec = 60;

    return true;
  }

  // --- Regular Enemies & Flanking AI ---

  onEnemyHitObstacle(enemy) {
    const s = this.scene;
    if (!enemy?.active || enemy.isDead) return;
    if (enemy.enemyType === 'spoiled_soda' && enemy.aiState === 'charge') {
      enemy.aiState = 'recover';
      enemy.aiTimerMs = ENEMIES.spoiled_soda.recoverMs;
      enemy.setVelocity(0, 0);
      enemy.setRotation(0);
      enemy.setScale(enemy.baseScaleX, enemy.baseScaleY);
      clearSpriteTint(enemy);
      s.sfx.playShelfThud(enemy.x, s.player?.x);
      s._spawnSmoke(enemy.x, enemy.y, 0xfda4af, 3);
      s._spawnSparks(enemy.x, enemy.y, 0xfb7185, 5);
    }
  }

  onEnemyTouchPlayer(_player, enemy) {
    const s = this.scene;
    if (!s.combatActive || s.invulnTimerMs > 0) return;
    if (!enemy?.active || enemy.isDead) return;
    if (enemy.enemyType === 'frost_crawler' || enemy.enemyType === 'wet_slinker') {
      s.playerChillMs = Math.max(
        s.playerChillMs || 0,
        ENEMIES[enemy.enemyType]?.chillMs || 900
      );
    }
    s._applyPlayerDamage(enemy.damage, enemy.enemyType);
  }

  damageEnemy(enemy, amount, { skipHitSfx = false, isCrit = false } = {}) {
    const s = this.scene;
    if (!enemy?.active || enemy.isDead) return false;
    const dmg = Math.max(1, Math.round(amount));
    enemy.hp -= dmg;
    enemy.hitFlashTimerMs = 85;
    applyFillFlash(enemy, isCrit ? 0xfacc15 : 0xffffff);

    if (isCrit) {
      s.sfx.playCritHit?.(enemy.x, s.player?.x);
      s._spawnSparks(enemy.x, enemy.y, 0xfacc15, 6);
      s._spawnFloatingText(enemy.x, enemy.y - 18, `${dmg}!`, '#facc15', {
        fontSize: 18,
        scalePop: 1.5,
        ttlMs: 620,
      });
      s.triggerHitStop?.(26);
    } else if (enemy.hp > 0 && (s.floatingTexts?.length || 0) < 28) {
      s._spawnFloatingText(enemy.x, enemy.y - 14, `${dmg}`, '#f8fafc', {
        fontSize: 12,
        scalePop: 1.15,
        ttlMs: 360,
      });
    }

    if (enemy.hp > 0) {
      if (!skipHitSfx) {
        s.sfx.playEnemyHit(enemy.enemyType, enemy.x, s.player?.x);
      }
      return false;
    }

    enemy.isDead = true;
    const { enemyType, credits, xp, x, y, damageScale } = enemy;
    const popColor =
      enemyType === 'frozen_meal' || enemyType === 'frost_crawler'
        ? 0x0ea5e9
        : enemyType === 'spoiled_soda'
          ? 0xf43f5e
          : enemyType === 'weeping_mannequin'
            ? 0xeae4d2
            : enemyType === 'grease_fiend'
              ? 0xf97316
              : enemyType === 'pallet_hauler'
                ? 0xd97706
                : enemyType === 'wet_slinker'
                  ? 0x2dd4bf
                  : enemyType === 'receipt_wraith'
                    ? 0xfef08a
                    : 0x65a30d;

    s._spawnFloorSplat(x, y, enemyType);
    s._spawnSmoke(x, y, popColor, enemyType === 'frozen_meal' || enemyType === 'pallet_hauler' ? 4 : 2);
    s._spawnSparks(x, y, popColor, 7);
    s._spawnFlare(x, y, popColor, enemyType === 'frozen_meal' || enemyType === 'pallet_hauler' ? 54 : 38);
    s._spawnFloatingText(x, y - 12, `+$${credits}`, '#facc15', {
      fontSize: 13,
      scalePop: 1.25,
      ttlMs: 520,
    });
    s.sfx.playEnemyDefeat(enemyType, x, s.player?.x);
    if (isCrit || enemyType === 'frozen_meal' || enemyType === 'pallet_hauler') {
      s.triggerHitStop?.(22);
    }
    s.registerCombatKill?.(x, y, false);
    s.pickupSystem?.spawnEnemyDrops?.(x, y, enemyType, false);

    // Deli Fryer Imp explodes into an amber grease ring on defeat
    if (enemyType === 'grease_fiend') {
      const def = ENEMIES.grease_fiend;
      const blastR = def.deathBlastRadius || 68;
      s.activeRingCues.push({
        x,
        y,
        radius: 10,
        maxGrow: blastR - 10,
        color: 0xf97316,
        lineWidth: 4,
        ttlMs: 260,
        maxTtlMs: 260,
      });
      s._addLightFlash(x, y, blastR * 1.4, 200);
      if (s.player && s.invulnTimerMs <= 0 && !s.timeAnomalyActive) {
        const dist = Math.hypot(s.player.x - x, s.player.y - y);
        if (dist <= blastR) {
          s._applyPlayerDamage(Math.round((def.deathBlastDamage || 12) * (damageScale || 1)), enemyType);
        }
      }
    }

    enemy.destroy();

    const chestChance =
      enemyType === 'pallet_hauler'
        ? 0.18
        : enemyType === 'frozen_meal'
          ? 0.16
          : enemyType === 'spoiled_soda'
            ? 0.07
            : 0;
    if (chestChance > 0 && s.supplyChests.length < MAX_ACTIVE_CHESTS &&
        (s.runRandom?.('loot') ?? Math.random()) < chestChance) {
      s._spawnSupplyChest(x, y, (s.runRandom?.('loot') ?? Math.random()) < 0.25);
    }

    s.bus?.emit(EVENTS.ENEMY_DEFEATED, {
      type: enemyType,
      credits,
      xp,
      x,
      y,
    });
    return true;
  }

  updateEnemies(deltaMs) {
    const s = this.scene;
    const living = this.getLivingEnemies();
    if (living.length === 0) return;
    const stalker = s.checkoutEncounter.stalker;
    const window = this.getSpawnWindow();
    let nearbyCount = living.filter((enemy) =>
      Math.hypot(enemy.x - s.player.x, enemy.y - s.player.y) <= 580).length;
    const stalkerStunMs = stalker?.blindTimerMs ?? 0;

    const px = s.player.x;
    const py = s.player.y;

    for (const enemy of living) {
      if (!enemy.active || enemy.isDead) continue;
      if (Math.hypot(enemy.x - px, enemy.y - py) > ENEMY_RECYCLE_DISTANCE_PX) {
        if (window.lull || nearbyCount >= window.cap ||
            (s.activeBoss?.active && !s.activeBoss.isDead &&
             s.combatTimeElapsed < s.activeBoss.reinforcementsAfter)) continue;
        const pt = this.findFrontierSpawnPoint(enemy.radius + 6, 360, 520);
        if (s.checkoutEncounter.blocksSpawn(pt.x, pt.y, enemy.radius)) continue;
        nearbyCount += 1;
        enemy.setPosition(pt.x, pt.y);
        enemy.body?.reset?.(pt.x, pt.y);
        enemy.knockbackTimerMs = 0;
        enemy.domino = null;
        if (enemy.enemyType === 'spoiled_soda' || enemy.enemyType === 'spill_spitter') {
          enemy.aiState = 'approach';
          enemy.aiTimerMs = 0;
          if (enemy.enemyType === 'spoiled_soda') {
            enemy.setRotation(0);
            enemy.setScale(enemy.baseScaleX, enemy.baseScaleY);
            enemy.setAlpha(1);
            enemy.foamAccumMs = 0;
          }
        }
        s._resolveShelfOverlaps(enemy, enemy.radius);
      }
    }

    for (const enemy of this.getLivingEnemies()) {
      if (!enemy.active || enemy.isDead) continue;
      if (enemy.slowTimerMs > 0) {
        enemy.slowTimerMs = Math.max(0, enemy.slowTimerMs - deltaMs);
        if (enemy.slowTimerMs === 0) {
          enemy.slowFactor = 1;
        }
      }
      if (enemy.blindTimerMs > 0) {
        enemy.blindTimerMs = Math.max(0, enemy.blindTimerMs - deltaMs);
      }

      if (enemy.hitFlashTimerMs > 0) {
        enemy.hitFlashTimerMs = Math.max(0, enemy.hitFlashTimerMs - deltaMs);
        if (enemy.hitFlashTimerMs === 0 && enemy.aiState !== 'windup') {
          if (enemy.blindTimerMs > 0) {
            enemy.setTint?.(0xfef9c3);
            enemy.setTintMode?.(Phaser.TintModes.MULTIPLY);
          } else if (enemy.slowTimerMs > 0) {
            enemy.setTint?.(0x7dd3fc);
            enemy.setTintMode?.(Phaser.TintModes.MULTIPLY);
          } else if (!enemy.isPetrified) {
            clearSpriteTint(enemy);
          }
        }
      } else if (enemy.blindTimerMs > 0 && enemy.aiState !== 'windup') {
        enemy.setTint?.(0xfef9c3);
        enemy.setTintMode?.(Phaser.TintModes.MULTIPLY);
      } else if (enemy.slowTimerMs > 0 && enemy.aiState !== 'windup') {
        enemy.setTint?.(0x7dd3fc);
        enemy.setTintMode?.(Phaser.TintModes.MULTIPLY);
      } else if (enemy.aiState !== 'windup' && !enemy.isPetrified && enemy.tintTopLeft !== 0xffffff) {
        clearSpriteTint(enemy);
      }

      if (enemy.knockbackTimerMs > 0) {
        enemy.knockbackTimerMs = Math.max(0, enemy.knockbackTimerMs - deltaMs);
        enemy.setVelocity(enemy.knockbackVx, enemy.knockbackVy);

        if (enemy.domino?.active) {
          s.weaponSystem.checkDominoChain(enemy, living);
        }

        if (enemy.knockbackTimerMs === 0) {
          enemy.domino = null;
        }
      }
    }

    for (const enemy of this.getLivingEnemies()) {
      if (enemy === stalker) {
        s.checkoutEncounter.updateStalker(Math.max(0, deltaMs - stalkerStunMs), enemy.knockbackTimerMs > 0);
        continue;
      }
      if (enemy.knockbackTimerMs > 0) continue;

      if (enemy.blindTimerMs > 0) {
        enemy.setVelocity(0, 0);
        if (enemy.enemyType === 'weeping_mannequin') {
          enemy.isPetrified = true;
        }
        continue;
      }

      if (enemy.enemyType === 'weeping_mannequin') {
        this.updateWeepingMannequinAI(enemy, deltaMs, px, py);
      } else if (enemy.enemyType === 'spill_spitter') {
        this.updateSpillSpitterAI(enemy, deltaMs, px, py);
      } else if (enemy.enemyType === 'spoiled_soda') {
        this.updateSpoiledSodaAI(enemy, deltaMs, px, py);
      } else {
        const isErratic = enemy.enemyType === 'grease_fiend';
        const speedMult = isErratic ? 1.05 : 1;
        this.steerTowardPlayer(enemy, deltaMs, px, py, enemy.baseSpeed * speedMult, isErratic);
        const wobble = Math.sin(s.combatTimeElapsed * (isErratic ? 12 : 7.5) + enemy.wobblePhase) * (isErratic ? 0.16 : 0.08);
        enemy.setRotation(wobble);
        if (Math.abs(px - enemy.x) > 10) {
          enemy.setFlipX(px < enemy.x);
        }
      }
    }

    this.applySoftEnemySeparation();
    for (const enemy of this.getLivingEnemies()) {
      s._resolveShelfOverlaps(enemy, enemy.radius);
    }
  }

  updateWeepingMannequinAI(enemy, deltaMs, px, py) {
    const s = this.scene;
    const isLit = s.lightingRenderer?.isPointInFlashlight(enemy.x, enemy.y) ||
      s.checkoutEncounter.isCeilingLit(enemy.x, enemy.y);

    if (isLit) {
      if (!enemy.isPetrified) {
        s.sfx.playMannequinFreeze(enemy.x, px);
      }
      enemy.isPetrified = true;
      enemy.setVelocity(0, 0);
      enemy.setRotation(0);
      if (enemy.hitFlashTimerMs <= 0) {
        enemy.setTint?.(0xdbeafe);
        enemy.setTintMode?.(Phaser.TintModes.MULTIPLY);
      }
      return;
    }

    if (enemy.isPetrified && enemy.hitFlashTimerMs <= 0 && enemy.slowTimerMs <= 0) {
      clearSpriteTint(enemy);
    }
    enemy.isPetrified = false;
    this.steerTowardPlayer(enemy, deltaMs, px, py, enemy.baseSpeed, true);
    enemy.setRotation(Math.sin(s.combatTimeElapsed * 13 + enemy.wobblePhase) * 0.09);
    if (Math.abs(px - enemy.x) > 8) {
      enemy.setFlipX(px < enemy.x);
    }
  }

  updateSpillSpitterAI(enemy, deltaMs, px, py) {
    const s = this.scene;
    const def = ENEMIES.spill_spitter;
    const dist = Math.hypot(px - enemy.x, py - enemy.y);

    if (enemy.aiState === 'approach') {
      enemy.attackCooldownMs = Math.max(0, (enemy.attackCooldownMs || 0) - deltaMs);
      if (
        enemy.attackCooldownMs <= 0 &&
        dist <= 340 &&
        s._hasLineOfSight(enemy.x, enemy.y, px, py)
      ) {
        enemy.aiState = 'windup';
        enemy.aiTimerMs = def.windupMs;
        enemy.chargeAngle = Math.atan2(py - enemy.y, px - enemy.x);
        enemy.setVelocity(0, 0);
        return;
      }

      const slowMult = enemy.slowTimerMs > 0 ? enemy.slowFactor || 0.62 : 1;
      const baseSpeed = enemy.baseSpeed || def.speed;
      const moveSpeed = baseSpeed * slowMult;
      if (dist < def.preferredMinRange) {
        const ang = Math.atan2(enemy.y - py, enemy.x - px);
        enemy.setVelocity(Math.cos(ang) * moveSpeed * 0.78, Math.sin(ang) * moveSpeed * 0.78);
      } else if (dist > def.preferredMaxRange) {
        this.steerTowardPlayer(enemy, deltaMs, px, py, baseSpeed);
      } else {
        const strafeAng = Math.atan2(py - enemy.y, px - enemy.x) + (enemy.flankSign || 1) * (Math.PI * 0.5);
        enemy.setVelocity(Math.cos(strafeAng) * moveSpeed * 0.7, Math.sin(strafeAng) * moveSpeed * 0.7);
      }
      if (Math.abs(px - enemy.x) > 10) {
        enemy.setFlipX(px < enemy.x);
      }
      return;
    }

    if (enemy.aiState === 'windup') {
      enemy.aiTimerMs -= deltaMs;
      enemy.setVelocity(0, 0);
      if (enemy.aiTimerMs > def.windupMs - 240) {
        enemy.chargeAngle = Math.atan2(py - enemy.y, px - enemy.x);
      }
      applyFillFlash(enemy, Math.floor(enemy.aiTimerMs / 80) % 2 === 0 ? 0xa3e635 : 0xd9f99d);

      if (enemy.aiTimerMs <= 0) {
        clearSpriteTint(enemy);
        this.fireSpitterGlob(enemy, def);
        enemy.aiState = 'approach';
        enemy.attackCooldownMs = def.fireCooldownMs;
      }
      return;
    }

    enemy.aiTimerMs -= deltaMs;
    enemy.setVelocity(0, 0);
    if (enemy.aiTimerMs <= 0) {
      enemy.aiState = 'approach';
    }
  }

  fireSpitterGlob(enemy, def) {
    const s = this.scene;
    if (!s.enemyProjectiles) return;
    const angle = enemy.chargeAngle;
    const sx = enemy.x + Math.cos(angle) * (enemy.radius + 8);
    const sy = enemy.y + Math.sin(angle) * (enemy.radius + 8);
    const texKey = s.textures?.exists?.('acid_glob') ? 'acid_glob' : 'boss_fizz_orb';
    const proj = s.physics.add.sprite(sx, sy, texKey).setDepth(16);
    s.enemyProjectiles.add(proj);
    proj.body.setSize(12, 12, true);
    const speed = def.projectileSpeed || 295;
    proj.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
    proj.damage = Math.max(1, Math.round((def.projectileDamage || 14) * (enemy.damageScale || 1)));
    proj.puddleDamage = def.puddleDamage || 8;
    proj.puddleRadius = def.puddleRadius || 44;
    proj.puddleDurationMs = def.puddleDurationMs || 3400;
    proj.ttlMs = 1500;

    s.sfx.playAcidSpit(enemy.x, s.player?.x);
    s._spawnFlare(sx, sy, 0xa3e635, 32);
  }

  updateEnemyProjectiles(deltaMs) {
    const s = this.scene;
    if (!s.enemyProjectiles) return;
    const px = s.player?.x ?? 0;
    const py = s.player?.y ?? 0;
    for (const ep of [...s.enemyProjectiles.getChildren()]) {
      if (!ep.active) continue;
      ep.ttlMs -= deltaMs;
      if (ep.ttlMs <= 0 || Math.hypot(ep.x - px, ep.y - py) > PROJECTILE_MAX_DISTANCE_PX) {
        this.spawnAcidPuddle(ep.x, ep.y, ep.puddleRadius, ep.puddleDurationMs, ep.puddleDamage);
        ep.destroy();
      }
    }
  }

  onEnemyProjectileHitObstacle(proj) {
    const s = this.scene;
    if (!proj?.active) return;
    s._spawnSparks(proj.x, proj.y, 0xa3e635, 3);
    this.spawnAcidPuddle(proj.x, proj.y, proj.puddleRadius, proj.puddleDurationMs, proj.puddleDamage);
    proj.destroy();
  }

  onEnemyProjectileHitPlayer(_player, proj) {
    const s = this.scene;
    if (!s.combatActive || !proj?.active) return;
    const dmg = proj.damage || 14;
    this.spawnAcidPuddle(proj.x, proj.y, proj.puddleRadius, proj.puddleDurationMs, proj.puddleDamage);
    proj.destroy();
    if (s.invulnTimerMs <= 0) {
      s._applyPlayerDamage(dmg, 'spill_spitter');
    }
  }

  spawnAcidPuddle(x, y, radius = 44, durationMs = 3400, tickDamage = 8) {
    const s = this.scene;
    while (s.activeAcidPuddles.length >= MAX_ACID_PUDDLES) {
      const oldest = s.activeAcidPuddles.shift();
      oldest?.sprite?.destroy?.();
    }
    const texKey = s.textures?.exists?.('acid_puddle') ? 'acid_puddle' : 'soapy_puddle';
    const sprite = s.add.image(x, y, texKey).setDepth(4).setAlpha(0.84);
    sprite.setDisplaySize(radius * 2, radius * 2);

    s.activeAcidPuddles.push({
      x,
      y,
      radius,
      sprite,
      ttlMs: durationMs,
      maxTtlMs: durationMs,
      tickAccumMs: 420,
      tickMs: 650,
      tickDamage,
    });
  }

  updateAcidPuddles(deltaMs) {
    const s = this.scene;
    if (!s.activeAcidPuddles || s.activeAcidPuddles.length === 0) return;

    const remaining = [];
    const px = s.player?.x ?? 0;
    const py = s.player?.y ?? 0;

    for (const puddle of s.activeAcidPuddles) {
      puddle.ttlMs -= deltaMs;
      if (puddle.ttlMs <= 0) {
        puddle.sprite?.destroy?.();
        continue;
      }

      if (puddle.ttlMs < 650) {
        puddle.sprite?.setAlpha(Math.max(0, (puddle.ttlMs / 650) * 0.84));
      }

      puddle.tickAccumMs += deltaMs;
      const shouldTick = puddle.tickAccumMs >= puddle.tickMs;
      if (shouldTick) {
        puddle.tickAccumMs %= puddle.tickMs;
      }

      if (s.player && Math.hypot(px - puddle.x, py - puddle.y) <= puddle.radius + 8) {
        s.playerChillMs = Math.max(s.playerChillMs || 0, 260);
        if (shouldTick && s.invulnTimerMs <= 0 && !s.timeAnomalyActive) {
          s._applyPlayerDamage(puddle.tickDamage, 'spill_spitter');
        }
      }

      remaining.push(puddle);
    }

    s.activeAcidPuddles = remaining;
  }

  steerTowardPlayer(enemy, deltaMs, px, py, speed, disableFlanking = false) {
    const s = this.scene;
    const slowMult = enemy.slowTimerMs > 0 ? enemy.slowFactor || 0.62 : 1;
    let effectiveSpeed = speed * slowMult * (s.departmentSystem?.speedMultiplier(enemy, true) ?? 1);
    const dxToPlayer = px - enemy.x;
    const dyToPlayer = py - enemy.y;
    const dist = Math.hypot(dxToPlayer, dyToPlayer) || 1;

    let targetX = px;
    let targetY = py;
    if (!disableFlanking && s.flashlightOn) {
      const angFromPlayer = Math.atan2(enemy.y - py, enemy.x - px);
      const beamDelta = Math.abs(Phaser.Math.Angle.Wrap(angFromPlayer - s.aimAngle));
      const inLightCone = beamDelta < 0.62 && dist < 405;
      const inRearBlindSpot = beamDelta > 1.72;
      const flankSign = enemy.flankSign || 1;

      if (enemy.enemyType !== 'frozen_meal' && enemy.enemyType !== 'pallet_hauler') {
        if (inLightCone && dist > 86) {
          const flankAngle = s.aimAngle + flankSign * (Math.PI * 0.8);
          const orbitR = Math.max(82, Math.min(185, dist * 0.78));
          targetX = px + Math.cos(flankAngle) * orbitR;
          targetY = py + Math.sin(flankAngle) * orbitR;
          if (beamDelta < 0.3) {
            effectiveSpeed *= 0.9;
          }
        } else if (!inRearBlindSpot && dist > 102) {
          const backAngle = s.aimAngle + Math.PI;
          const leadDist = Math.min(82, dist * 0.42);
          targetX = px + Math.cos(backAngle) * leadDist;
          targetY = py + Math.sin(backAngle) * leadDist;
        } else if (inRearBlindSpot) {
          effectiveSpeed *= 1.16 + s.eerieLevel * 0.025;
        }
      } else if (inRearBlindSpot) {
        effectiveSpeed *= 1.08;
      }
    }

    const lure = s.departmentSystem?.lureTarget(enemy);
    if (lure) ({ x: targetX, y: targetY } = lure);
    const dx = targetX - enemy.x;
    const dy = targetY - enemy.y;
    const tDist = Math.hypot(dx, dy) || 1;
    let vx = (dx / tDist) * effectiveSpeed;
    let vy = (dy / tDist) * effectiveSpeed;

    const body = enemy.body;
    if (body) {
      const blockedX = (body.blocked.left && vx < 0) || (body.blocked.right && vx > 0);
      const blockedY = (body.blocked.up && vy < 0) || (body.blocked.down && vy > 0);

      if (blockedX) {
        const tangentY = Math.abs(dy) > 12 ? Math.sign(dy) : enemy.slideDir;
        vy = tangentY * effectiveSpeed;
        vx = (dx / tDist) * effectiveSpeed * 0.2;
      } else if (blockedY) {
        const tangentX = Math.abs(dx) > 12 ? Math.sign(dx) : enemy.slideDir;
        vx = tangentX * effectiveSpeed;
        vy = (dy / tDist) * effectiveSpeed * 0.2;
      }

      enemy.stuckCheckMs += deltaMs;
      if (enemy.stuckCheckMs >= 260) {
        const moved = Math.hypot(enemy.x - enemy.lastCheckX, enemy.y - enemy.lastCheckY);
        if (moved < 4) {
          enemy.slideDir *= -1;
          enemy.flankSign = -(enemy.flankSign || 1);
        }
        enemy.lastCheckX = enemy.x;
        enemy.lastCheckY = enemy.y;
        enemy.stuckCheckMs = 0;
      }
    }

    enemy.setVelocity(vx, vy);
  }

  updateSpoiledSodaAI(enemy, deltaMs, px, py) {
    const s = this.scene;
    const def = ENEMIES.spoiled_soda;
    const dist = Math.hypot(px - enemy.x, py - enemy.y);

    if (enemy.aiState === 'approach') {
      const angFromPlayer = Math.atan2(enemy.y - py, enemy.x - px);
      const beamDelta = Math.abs(Phaser.Math.Angle.Wrap(angFromPlayer - s.aimAngle));
      const preferFlankFirst = s.flashlightOn && beamDelta < 0.44 && dist > 145;
      if (
        !preferFlankFirst &&
        dist <= def.triggerRange &&
        s._hasLineOfSight(enemy.x, enemy.y, px, py)
      ) {
        enemy.aiState = 'windup';
        enemy.aiTimerMs = def.windupMs;
        enemy.chargeAngle = Math.atan2(py - enemy.y, px - enemy.x);
        enemy.setVelocity(0, 0);
        s.sfx.playSodaCharge(enemy.x, s.player?.x);
        return;
      }
      this.steerTowardPlayer(enemy, deltaMs, px, py, enemy.baseSpeed || def.speed);
      enemy.setRotation(Math.sin(s.combatTimeElapsed * 8.5 + enemy.wobblePhase) * 0.08);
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
      const chargeSpeed = (enemy.chargeSpeed || def.chargeSpeed) *
        (s.departmentSystem?.speedMultiplier(enemy, true) ?? 1);
      enemy.setVelocity(
        Math.cos(enemy.chargeAngle) * chargeSpeed,
        Math.sin(enemy.chargeAngle) * chargeSpeed
      );
      enemy.setRotation(Math.cos(enemy.chargeAngle) * 0.14);

      enemy.foamAccumMs += deltaMs;
      if (enemy.foamAccumMs >= 55) {
        enemy.foamAccumMs = 0;
        s._spawnSmoke(enemy.x, enemy.y, 0xfda4af, 2);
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

  applySoftEnemySeparation() {
    const s = this.scene;
    const living = this.getLivingEnemies();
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
        if (s._isWalkableCircle(nax, nay, a.radius - 1)) {
          a.setPosition(nax, nay);
        }

        const nbx = b.x + nx * pushB;
        const nby = b.y + ny * pushB;
        if (s._isWalkableCircle(nbx, nby, b.radius - 1)) {
          b.setPosition(nbx, nby);
        }
      }
    }
  }
}
