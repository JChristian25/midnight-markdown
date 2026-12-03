import Phaser from 'phaser';
import {
  COMBO_CONFIG,
  DASH_FLARE_CONFIG,
  SKILLS,
  WEAPONS,
  getWeaponDamage,
} from '../../config/catalog.js';
import { EVENTS } from '../../state/events.js';
import { findNearestOpenPoint } from '../infiniteWorld.js';
import { hasRaycastLineOfSight } from '../raycastLight.js';
import {
  MAX_SOAPY_PUDDLES,
  PROJECTILE_MAX_DISTANCE_PX,
  clearSpriteTint,
  nyOrZero,
  pointToSegmentDist,
} from './constants.js';

/**
 * Manages player weapon mounts, all 5 auto-firing weapons, Clearance Pulse,
 * domino chains, soapy puddles, cluster bombs, and projectile collisions.
 */
export class WeaponSystem {
  /**
   * @param {import('../ArenaScene.js').ArenaScene} scene
   */
  constructor(scene) {
    this.scene = scene;
  }

  /**
   * Triggers Emergency Flash Dash: rapid directional dash with brief i-frames + 360° blinding flare.
   * @returns {boolean} True if triggered.
   */
  triggerDashFlare() {
    const s = this.scene;
    if (!s.combatActive || s.isPaused || s.timeAnomalyActive || !s.player) return false;
    if ((s.dashCooldownMs || 0) > 0) return false;

    let dx = 0;
    let dy = 0;
    if (s.keys) {
      const left = s.keys.left?.isDown || s.keys.a?.isDown;
      const right = s.keys.right?.isDown || s.keys.d?.isDown;
      const up = s.keys.up?.isDown || s.keys.w?.isDown;
      const down = s.keys.down?.isDown || s.keys.s?.isDown;
      dx = (right ? 1 : 0) - (left ? 1 : 0);
      dy = (down ? 1 : 0) - (up ? 1 : 0);
    }
    if (dx === 0 && dy === 0 && s.virtualInput) {
      dx = s.virtualInput.moveX || 0;
      dy = s.virtualInput.moveY || 0;
    }

    const len = Math.hypot(dx, dy);
    if (len > 0.05) {
      dx /= len;
      dy /= len;
    } else {
      dx = Math.cos(s.aimAngle || 0);
      dy = Math.sin(s.aimAngle || 0);
    }

    const cd = Math.max(
      DASH_FLARE_CONFIG.minCooldownMs,
      Math.round(DASH_FLARE_CONFIG.cooldownMs * (s.playerStats.cooldownMultiplier || 1))
    );
    s.dashCooldownMaxMs = cd;
    s.dashCooldownMs = cd;
    s.dashActiveMs = DASH_FLARE_CONFIG.dashDurationMs;
    s.dashDirX = dx;
    s.dashDirY = dy;
    s.invulnTimerMs = Math.max(s.invulnTimerMs || 0, DASH_FLARE_CONFIG.invulnMs);
    s.flareFlashMs = DASH_FLARE_CONFIG.flareLightMs;
    s.flareRadius = DASH_FLARE_CONFIG.flareRadius;

    const px = s.player.x;
    const py = s.player.y;
    const flareR = DASH_FLARE_CONFIG.flareRadius;

    s._addLightFlash(px, py, flareR * 1.15, DASH_FLARE_CONFIG.flareLightMs);
    s._spawnFlare(px, py, 0xfef3c7, 94);
    s._spawnSparks(px, py, 0xfacc15, 12);
    s.activeRingCues.push({
      x: px,
      y: py,
      radius: 18,
      maxGrow: flareR - 18,
      color: 0xfef08a,
      lineWidth: 5,
      ttlMs: 320,
      maxTtlMs: 320,
    });
    s.sfx.playFlareDash(px, px);
    if (!s.reducedCameraMotion?.matches) s.cameras?.main?.shake?.(85, 0.003);

    for (const enemy of s._getLivingEnemies()) {
      const ex = enemy.x - px;
      const ey = enemy.y - py;
      const dist = Math.hypot(ex, ey);
      if (dist > flareR + (enemy.radius || 0)) continue;
      if (!hasRaycastLineOfSight(px, py, enemy.x, enemy.y, s._activeObstacles)) continue;

      if (enemy.enemyType === 'weeping_mannequin') {
        enemy.isPetrified = true;
        enemy.blindTimerMs = Math.max(
          enemy.blindTimerMs || 0,
          DASH_FLARE_CONFIG.mannequinFreezeMs
        );
      } else {
        enemy.blindTimerMs = Math.max(
          enemy.blindTimerMs || 0,
          DASH_FLARE_CONFIG.flareBlindMs
        );
      }

      if (
        (enemy.enemyType === 'spoiled_soda' || enemy.enemyType === 'spill_spitter') &&
        enemy.aiState !== 'approach'
      ) {
        enemy.aiState = 'recover';
        enemy.aiTimerMs = 600;
        enemy.setRotation?.(0);
        enemy.setScale?.(enemy.baseScaleX, enemy.baseScaleY);
        clearSpriteTint(enemy);
      }

      if (dist < 105 && dist > 0.1) {
        const push = 240 * (enemy.knockbackResist ?? 1);
        enemy.knockbackVx = (ex / dist) * push;
        enemy.knockbackVy = (ey / dist) * push;
        enemy.knockbackTimerMs = 150;
        enemy.setVelocity?.(enemy.knockbackVx, enemy.knockbackVy);
      }
      s._spawnSparks(enemy.x, enemy.y, 0xfef08a, 3);
    }

    s.bus?.emit(EVENTS.DASH_FLARE_TRIGGERED, { cooldownMs: cd, x: px, y: py });
    return true;
  }

  updateWeaponMounts(deltaMs = 0) {
    const s = this.scene;
    this.updateCartVisual(deltaMs);
    if (!s.player) return;

    if (deltaMs > 0 && s.mopSpinMs > 0) {
      s.mopSpinMs = Math.max(0, s.mopSpinMs - deltaMs);
    }

    const mountConfigs = {
      mop_spinner: { tex: 'weapon_mop', sideOffset: -Math.PI * 0.68, dist: 19, size: 28 },
      barcode_laser: { tex: 'weapon_barcode_laser', sideOffset: Math.PI * 0.42, dist: 17, size: 22 },
      can_launcher: { tex: 'weapon_can_launcher', sideOffset: -Math.PI * 0.42, dist: 19, size: 25 },
    };

    const equippedMap = new Map();
    for (const w of s.playerStats.weapons) {
      if (mountConfigs[w.id]) equippedMap.set(w.id, w);
    }

    for (const [id, spr] of s.weaponMountSprites.entries()) {
      if (!equippedMap.has(id)) {
        spr.setVisible(false);
      }
    }

    for (const [id, weapon] of equippedMap.entries()) {
      const cfg = mountConfigs[id];
      let spr = s.weaponMountSprites.get(id);
      if (!spr) {
        const texKey = s.textures?.exists?.(cfg.tex) ? cfg.tex : 'weapon_pricing_gun';
        spr = s.add.image(s.player.x, s.player.y, texKey).setDepth(16);
        s.weaponMountSprites.set(id, spr);
      }
      spr.setVisible(true);

      const scale = (cfg.size * (weapon.tier >= 3 ? 1.16 : 1)) / (spr.width || 96);
      spr.setScale(scale);

      if (id === 'mop_spinner' && s.mopSpinMs > 0) {
        const spinProg = 1 - s.mopSpinMs / 240;
        const ang = s.mopSpinBaseAngle + spinProg * Math.PI * 2;
        spr.setPosition(s.player.x + Math.cos(ang) * 28, s.player.y + Math.sin(ang) * 28);
        spr.setRotation(ang + Math.PI * 0.25);
      } else {
        const baseAngle = id === 'barcode_laser' ? s.aimAngle : s.facingAngle;
        const mountAngle = baseAngle + cfg.sideOffset;
        spr.setPosition(
          s.player.x + Math.cos(mountAngle) * cfg.dist,
          s.player.y + Math.sin(mountAngle) * cfg.dist
        );
        spr.setRotation(id === 'mop_spinner' ? mountAngle : baseAngle);
      }

      if (weapon.tier >= 3) {
        spr.setTint(0xfca5a5);
        spr.setTintMode?.(Phaser.TintModes.MULTIPLY);
      } else if (weapon.tier >= 2) {
        spr.setTint(0xfde68a);
        spr.setTintMode?.(Phaser.TintModes.MULTIPLY);
      } else {
        clearSpriteTint(spr);
      }
    }
  }

  updateCartVisual(deltaMs = 0) {
    const s = this.scene;
    if (!s.cartSprite || !s.player) return;

    const cartWeapon = s.playerStats.weapons.find((w) => w.id === 'cart');
    if (!cartWeapon) {
      s.cartSprite.setVisible(false);
      return;
    }

    s.cartSprite.setVisible(true);
    const isTier3 = cartWeapon.tier >= 3;
    const isTier2 = cartWeapon.tier >= 2;

    if (deltaMs > 0 && s.cartThrustMs > 0) {
      s.cartThrustMs = Math.max(0, s.cartThrustMs - deltaMs);
    }
    const thrustRatio = Math.max(0, Math.min(1, s.cartThrustMs / 180));
    const dist = 22 + thrustRatio * 12;

    s.cartSprite.setPosition(
      s.player.x + Math.cos(s.facingAngle) * dist,
      s.player.y + Math.sin(s.facingAngle) * dist
    );
    s.cartSprite.setRotation(s.facingAngle);

    const targetSize = isTier3 ? 47 : isTier2 ? 43 : 40;
    const baseScale = targetSize / (s.cartSprite.width || 96);
    s.cartSprite.setScale(baseScale * (1 + thrustRatio * 0.14));

    if (isTier3) {
      s.cartSprite.setTint(0xf87171);
      s.cartSprite.setTintMode?.(Phaser.TintModes.MULTIPLY);
    } else if (isTier2) {
      s.cartSprite.setTint(0xfbbf24);
      s.cartSprite.setTintMode?.(Phaser.TintModes.MULTIPLY);
    } else {
      clearSpriteTint(s.cartSprite);
    }
  }

  updateWeapons(deltaMs) {
    const s = this.scene;
    const cdStep = s.feverTimerMs > 0 ? deltaMs / COMBO_CONFIG.feverFireRateMult : deltaMs;
    for (const weapon of s.playerStats.weapons) {
      const id = weapon.id;
      if (!(id in s.weaponCooldowns)) {
        s.weaponCooldowns[id] = 0;
      }
      s.weaponCooldowns[id] = Math.max(0, (s.weaponCooldowns[id] || 0) - cdStep);
      if (s.weaponCooldowns[id] > 0) continue;

      if (id === 'cart') {
        this.tryFireCart(weapon);
      } else if (id === 'pricing_gun') {
        this.tryFirePricingGun(weapon);
      } else if (id === 'mop_spinner') {
        this.tryFireMop(weapon);
      } else if (id === 'barcode_laser') {
        this.tryFireBarcodeLaser(weapon);
      } else if (id === 'can_launcher') {
        this.tryFireCanLauncher(weapon);
      }
    }
  }

  updateClearancePulse(deltaMs) {
    const s = this.scene;
    const stacks = s.playerStats.clearanceShockwaveStacks || 0;
    if (stacks <= 0 || !s.player) return;

    s.clearancePulseAccumMs += deltaMs;
    if (s.clearancePulseAccumMs < SKILLS.clearance_shockwave.pulseIntervalMs) return;

    s.clearancePulseAccumMs %= SKILLS.clearance_shockwave.pulseIntervalMs;
    const px = s.player.x;
    const py = s.player.y;
    const radius = SKILLS.clearance_shockwave.pulseRadius;
    const pulseDmg = Math.round(
      SKILLS.clearance_shockwave.pulseDamageBase * stacks * s.playerStats.damageMultiplier
    );
    const kbForce = 350 * s.playerStats.knockbackMultiplier;

    s.activeRingCues.push({
      x: px,
      y: py,
      radius: 18,
      maxGrow: radius - 18,
      color: 0xdc2626,
      lineWidth: 5,
      ttlMs: 320,
      maxTtlMs: 320,
    });
    s._addLightFlash(px, py, radius * 1.15, 220);
    s._spawnSparks(px, py, 0xfacc15, 8);
    s.sfx.playClearancePulse();

    for (const target of s._getCombatTargets()) {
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

      const hitRoll = s.rollCritDamage ? s.rollCritDamage(pulseDmg) : { damage: pulseDmg, isCrit: false };
      if (target.isBoss) {
        s._damageBoss(target, hitRoll.damage, { isCrit: hitRoll.isCrit });
      } else {
        s._damageEnemy(target, hitRoll.damage, { skipHitSfx: true, isCrit: hitRoll.isCrit });
      }
    }
  }

  tryFireCart(weapon) {
    const s = this.scene;
    const def = WEAPONS.cart;
    const targets = s._getCombatTargets();
    if (targets.length === 0) return;

    const px = s.player.x;
    const py = s.player.y;
    const isTier3 = weapon.tier >= 3;
    const isTier2 = weapon.tier >= 2;
    const effectiveRange = isTier3 ? Math.round(def.range * 1.25) : def.range;
    const effectiveArcDeg = isTier3 ? 200 : def.arcDeg;

    let ramAngle = s.facingAngle;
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

    const halfArc = Phaser.Math.DegToRad(effectiveArcDeg / 2);
    const hitTargets = [];
    for (const target of targets) {
      const dx = target.x - px;
      const dy = target.y - py;
      const dist = Math.hypot(dx, dy) - (target.isBoss ? target.radius : 0);
      if (dist > effectiveRange) continue;

      const angleToTarget = Math.atan2(dy, dx);
      const diff = Math.abs(Phaser.Math.Angle.Wrap(angleToTarget - ramAngle));
      if (diff <= halfArc || dist <= 52) {
        hitTargets.push(target);
      }
    }

    if (hitTargets.length === 0) return;

    s.weaponCooldowns.cart = Math.max(140, Math.round(def.cooldownMs * s.playerStats.cooldownMultiplier));
    s.cartThrustMs = 180;
    const dmg = Math.round(getWeaponDamage(weapon) * s.playerStats.damageMultiplier);
    const dominoDmg = Math.round(dmg * def.dominoDamageRatio);

    s.activeArcCues.push({
      x: px,
      y: py,
      angle: ramAngle,
      range: effectiveRange,
      halfArc,
      isTier2,
      isTier3,
      ttlMs: 180,
      maxTtlMs: 180,
    });
    if (isTier3) {
      s.activeRingCues.push({
        x: px + Math.cos(ramAngle) * 26,
        y: py + Math.sin(ramAngle) * 26,
        radius: 22,
        maxGrow: effectiveRange * 0.72,
        color: 0xdc2626,
        lineWidth: 4,
        ttlMs: 240,
        maxTtlMs: 240,
      });
    }
    s.sfx.playCartRam(isTier2, px, px);
    s._spawnFlare(
      px + Math.cos(ramAngle) * 34,
      py + Math.sin(ramAngle) * 34,
      isTier3 ? 0xdc2626 : isTier2 ? 0xfacc15 : 0x38bdf8,
      isTier3 ? 78 : isTier2 ? 64 : 48
    );

    const maxDominoDepth = isTier3 ? 3 : 2;
    const baseKbSpeed = isTier3 ? def.knockbackSpeed * 1.22 : def.knockbackSpeed;

    for (const target of hitTargets) {
      if (!target.active || target.isDead) continue;
      const dx = target.x - px;
      const dy = target.y - py;
      const dist = Math.hypot(dx, dy) || 1;
      const dirX = dist > 1 ? dx / dist : Math.cos(ramAngle);
      const dirY = dist > 1 ? dy / dist : Math.sin(ramAngle);

      const kbSpeed = baseKbSpeed * s.playerStats.knockbackMultiplier * (target.knockbackResist ?? 1);
      target.knockbackVx = dirX * kbSpeed;
      target.knockbackVy = dirY * kbSpeed;
      target.knockbackTimerMs = def.knockbackMs;
      target.setVelocity(target.knockbackVx, target.knockbackVy);

      if (!target.isBoss && (target.enemyType === 'spoiled_soda' || target.enemyType === 'spill_spitter') && target.aiState !== 'approach') {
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
          maxDepth: maxDominoDepth,
        };
      }

      s._spawnSparks(target.x, target.y, isTier3 ? 0xf87171 : isTier2 ? 0xfacc15 : 0x38bdf8, 5);
      const hitRoll = s.rollCritDamage ? s.rollCritDamage(dmg) : { damage: dmg, isCrit: false };
      if (target.isBoss) {
        s._damageBoss(target, hitRoll.damage, { isCrit: hitRoll.isCrit });
      } else {
        const killed = s._damageEnemy(target, hitRoll.damage, { isCrit: hitRoll.isCrit });
        if (killed && isTier2) {
          this.triggerInstantLethalDomino(target, dominoDmg, dirX, dirY, maxDominoDepth);
        }
      }
    }
  }

  triggerInstantLethalDomino(sourceEnemy, dominoDmg, dirX, dirY, maxDepth = 2) {
    const s = this.scene;
    const def = WEAPONS.cart;
    let bestTarget = null;
    let bestDist = 72;
    for (const other of s._getLivingEnemies()) {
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
      s.playerStats.knockbackMultiplier *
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
      maxDepth,
    };
    this.recordDominoImpact(bestTarget, dominoDmg);
  }

  tryFirePricingGun(weapon) {
    const s = this.scene;
    const def = WEAPONS.pricing_gun;
    const target = this.findNearestTarget(def.range);
    if (!target) return;

    s.weaponCooldowns.pricing_gun = Math.max(
      110,
      Math.round(def.cooldownMs * s.playerStats.cooldownMultiplier)
    );
    const dmg = Math.round(getWeaponDamage(weapon) * s.playerStats.damageMultiplier);
    const isTier3 = weapon.tier >= 3;
    const isTier2 = weapon.tier >= 2;

    if (!isTier2) {
      const angle = Math.atan2(target.y - s.player.y, target.x - s.player.x);
      this.firePriceTag(angle, dmg, false, false);
      return;
    }

    s.burstVolleysTotal += 1;
    const burstCount = isTier3 ? 5 : def.burstCountTier2;
    const spreadAnglesDeg = isTier3 ? [-8, -4, 0, 4, 8] : [-3, 0, 3];
    const intervalMs = isTier3 ? Math.round(def.burstIntervalMs * 0.72) : def.burstIntervalMs;
    for (let i = 0; i < burstCount; i += 1) {
      s.pendingBursts.push({
        delayMs: i * intervalMs,
        damage: dmg,
        spreadRad: Phaser.Math.DegToRad(spreadAnglesDeg[i % spreadAnglesDeg.length]),
        isTier3,
      });
    }
    this.updatePendingBursts(0);
  }

  updatePendingBursts(deltaMs) {
    const s = this.scene;
    if (s.pendingBursts.length === 0) return;

    const remaining = [];
    for (const shot of s.pendingBursts) {
      shot.delayMs -= deltaMs;
      if (shot.delayMs <= 0) {
        const target = this.findNearestTarget(WEAPONS.pricing_gun.range * 1.15);
        const baseAngle = target
          ? Math.atan2(target.y - s.player.y, target.x - s.player.x)
          : s.facingAngle;
        this.firePriceTag(baseAngle + shot.spreadRad, shot.damage, true, Boolean(shot.isTier3));
      } else {
        remaining.push(shot);
      }
    }
    s.pendingBursts = remaining;
  }

  tryFireMop(weapon) {
    const s = this.scene;
    const def = WEAPONS.mop_spinner;
    const px = s.player.x;
    const py = s.player.y;
    const targets = s._getCombatTargets();
    const isTier3 = weapon.tier >= 3;
    const isTier2 = weapon.tier >= 2;
    const effectiveRange = isTier3
      ? Math.round(def.range * 1.38)
      : isTier2
        ? Math.round(def.range * 1.14)
        : def.range;

    let hasNearby = false;
    for (const target of targets) {
      const dist = Math.hypot(target.x - px, target.y - py) - (target.isBoss ? target.radius : 0);
      if (dist <= effectiveRange * 1.15) {
        hasNearby = true;
        break;
      }
    }
    if (!hasNearby) return;

    s.weaponCooldowns.mop_spinner = Math.max(
      160,
      Math.round(def.cooldownMs * s.playerStats.cooldownMultiplier)
    );
    const dmg = Math.round(getWeaponDamage(weapon) * s.playerStats.damageMultiplier);
    s.mopSpinMs = 240;
    s.mopSpinBaseAngle = s.facingAngle;

    s.sfx.playMopSplash(px, px);
    s.activeArcCues.push({
      x: px,
      y: py,
      angle: s.facingAngle,
      range: effectiveRange,
      halfArc: Math.PI,
      isTier2,
      isTier3,
      style: 'mop',
      ttlMs: 240,
      maxTtlMs: 240,
    });
    s.activeRingCues.push({
      x: px,
      y: py,
      radius: 22,
      maxGrow: effectiveRange - 22,
      color: isTier3 ? 0xfacc15 : isTier2 ? 0x22d3ee : 0x38bdf8,
      lineWidth: isTier3 ? 5 : 4,
      ttlMs: 220,
      maxTtlMs: 220,
    });
    s._spawnSparks(px, py, isTier3 ? 0xfacc15 : 0x7dd3fc, 8);

    for (const target of targets) {
      if (!target.active || target.isDead) continue;
      const dx = target.x - px;
      const dy = target.y - py;
      const dist = Math.hypot(dx, dy);
      if (dist > effectiveRange + (target.radius || 0)) continue;

      const len = dist || 1;
      const kb = (isTier3 ? 175 : 225) * s.playerStats.knockbackMultiplier * (target.knockbackResist ?? 1);
      // Tier 3 Wax Vortex lightly pulls distant outer enemies inward if outside 70px, or shoves back inside
      const dirSign = isTier3 && dist > 86 ? -0.65 : 1;
      target.knockbackVx = (dx / len) * kb * dirSign;
      target.knockbackVy = (dy / len) * kb * dirSign;
      target.knockbackTimerMs = 170;
      target.setVelocity?.(target.knockbackVx, target.knockbackVy);

      target.slowTimerMs = Math.max(target.slowTimerMs || 0, def.slowDurationMs);
      target.slowFactor = Math.min(target.slowFactor || 1, isTier3 ? 0.5 : def.slowFactor);

      s._spawnSparks(target.x, target.y, 0x7dd3fc, 4);
      const hitRoll = s.rollCritDamage ? s.rollCritDamage(dmg) : { damage: dmg, isCrit: false };
      if (target.isBoss) {
        s._damageBoss(target, hitRoll.damage, { isCrit: hitRoll.isCrit });
      } else {
        s._damageEnemy(target, hitRoll.damage, { isCrit: hitRoll.isCrit });
      }
    }

    if (isTier2) {
      this.spawnSoapyPuddle(px, py, weapon);
    }
  }

  spawnSoapyPuddle(x, y, weapon) {
    const s = this.scene;
    const def = WEAPONS.mop_spinner;
    while (s.activePuddles.length >= MAX_SOAPY_PUDDLES) {
      const oldest = s.activePuddles.shift();
      oldest?.sprite?.destroy?.();
    }

    const isTier3 = weapon.tier >= 3;
    const radius = Math.round((def.puddleRadius || 72) * (isTier3 ? 1.28 : 1));
    const texKey = s.textures?.exists?.('soapy_puddle') ? 'soapy_puddle' : 'fx_circle';
    const sprite = s.add.image(x, y, texKey).setDepth(4).setAlpha(0.86);
    sprite.setDisplaySize(radius * 2, radius * 2);
    if (isTier3) {
      sprite.setTint(0xfef08a);
      sprite.setTintMode?.(Phaser.TintModes.MULTIPLY);
    }

    const rarityMult = weapon.rarity === 'rare' ? 1.5 : 1.0;
    const tierMult = isTier3 ? 1.35 : 1.0;
    const tickDamage = Math.max(
      1,
      Math.round(def.puddleTickDamage * rarityMult * tierMult * s.playerStats.damageMultiplier)
    );
    const tickMs = isTier3 ? 320 : def.puddleTickMs;

    s.activePuddles.push({
      x,
      y,
      radius,
      sprite,
      ttlMs: def.puddleDurationMs * (isTier3 ? 1.2 : 1),
      maxTtlMs: def.puddleDurationMs * (isTier3 ? 1.2 : 1),
      tickAccumMs: tickMs * 0.5,
      tickMs,
      tickDamage,
      slowFactor: isTier3 ? 0.52 : def.slowFactor,
      slowDurationMs: def.slowDurationMs,
    });
  }

  updateSoapyPuddles(deltaMs) {
    const s = this.scene;
    if (s.activePuddles.length === 0) return;

    const remaining = [];
    const targets = s._getCombatTargets();

    for (const puddle of s.activePuddles) {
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
          s._spawnSparks(target.x, target.y, 0x7dd3fc, 2);
          if (target.isBoss) {
            s._damageBoss(target, puddle.tickDamage);
          } else {
            s._damageEnemy(target, puddle.tickDamage, { skipHitSfx: true });
          }
        }
      }

      remaining.push(puddle);
    }

    s.activePuddles = remaining;
  }

  tryFireBarcodeLaser(weapon) {
    const s = this.scene;
    const def = WEAPONS.barcode_laser;
    const target = this.findNearestTarget(def.range);
    if (!target) return;

    const px = s.player.x;
    const py = s.player.y;
    s.weaponCooldowns.barcode_laser = Math.max(
      140,
      Math.round(def.cooldownMs * s.playerStats.cooldownMultiplier)
    );
    const dmg = Math.round(getWeaponDamage(weapon) * s.playerStats.damageMultiplier);
    const isTier3 = weapon.tier >= 3;
    const isTier2 = weapon.tier >= 2;
    const baseAngle = Math.atan2(target.y - py, target.x - px);
    const anglesDeg = isTier3 ? [-28, -14, 0, 14, 28] : isTier2 ? def.splitAnglesDeg : [0];
    const hitOnce = new Set();
    const targets = s._getCombatTargets();
    const beamW = isTier3 ? Math.max(24, def.beamWidth * 1.5) : def.beamWidth;

    s.sfx.playLaserZap(px, px);
    s._addLightFlash(px + Math.cos(baseAngle) * 28, py + Math.sin(baseAngle) * 28, isTier3 ? 120 : 85, 165);

    for (const offsetDeg of anglesDeg) {
      const angle = baseAngle + Phaser.Math.DegToRad(offsetDeg);
      const rayLen = this.raycastShelfDist(px, py, angle, def.range);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const x1 = px + cos * 14;
      const y1 = py + sin * 14;
      const x2 = px + cos * rayLen;
      const y2 = py + sin * rayLen;

      s.activeBeamCues.push({
        x1,
        y1,
        x2,
        y2,
        isTier2,
        isTier3,
        ttlMs: isTier3 ? 210 : 170,
        maxTtlMs: isTier3 ? 210 : 170,
      });
      s._addLightFlash(x2, y2, isTier3 ? 95 : 72, 160);
      s._spawnSparks(x2, y2, isTier3 ? 0xfacc15 : 0xef4444, 3);

      for (const candidate of targets) {
        if (!candidate.active || candidate.isDead || hitOnce.has(candidate)) continue;
        const hitRadius = beamW * 0.5 + (candidate.radius || 10);
        if (pointToSegmentDist(candidate.x, candidate.y, px, py, x2, y2) <= hitRadius) {
          hitOnce.add(candidate);
          s._spawnSparks(candidate.x, candidate.y, isTier3 ? 0xfacc15 : 0xf87171, 4);
          const hitRoll = s.rollCritDamage ? s.rollCritDamage(dmg) : { damage: dmg, isCrit: false };
          if (candidate.isBoss) {
            s._damageBoss(candidate, hitRoll.damage, { isCrit: hitRoll.isCrit });
          } else {
            s._damageEnemy(candidate, hitRoll.damage, { isCrit: hitRoll.isCrit });
          }
        }
      }
    }
  }

  raycastShelfDist(x, y, angle, maxLen) {
    const obstacles = this.scene._activeObstacles;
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

  tryFireCanLauncher(weapon) {
    const s = this.scene;
    const def = WEAPONS.can_launcher;
    const target = this.findNearestTarget(def.range);
    if (!target) return;

    const px = s.player.x;
    const py = s.player.y;
    s.weaponCooldowns.can_launcher = Math.max(
      180,
      Math.round(def.cooldownMs * s.playerStats.cooldownMultiplier)
    );
    const dmg = Math.round(getWeaponDamage(weapon) * s.playerStats.damageMultiplier);
    const isTier3 = weapon.tier >= 3;
    const isTier2 = weapon.tier >= 2;
    const angle = Math.atan2(target.y - py, target.x - px);
    const targetDist = Math.min(def.range, Math.max(52, Math.hypot(target.x - px, target.y - py)));

    const sx = px + Math.cos(angle) * 18;
    const sy = py + Math.sin(angle) * 18;
    const texKey = s.textures?.exists?.('soup_can_bomb') ? 'soup_can_bomb' : 'price_tag';
    const proj = s.physics.add.sprite(sx, sy, texKey).setDepth(16);
    s.projectiles.add(proj);
    proj.body.setSize(16, 16, true);

    const speed = def.projectileSpeed;
    proj.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
    proj.setRotation(angle);
    proj.isBomb = true;
    proj.exploded = false;
    proj.spinRate = 9.5;
    proj.damage = dmg;
    proj.splashRadius = Math.round(def.splashRadius * (isTier3 ? 1.35 : 1));
    proj.isTier2 = isTier2;
    proj.isTier3 = isTier3;
    proj.ttlMs = Math.max(140, (targetDist / speed) * 1000);

    s._spawnFlare(sx, sy, isTier3 ? 0xfacc15 : 0xf97316, 30);
    s.sfx.playPriceTag(false, sx, px);
  }

  explodeCanBomb(projOrX, maybeY, maybeDmg, maybeSplash, maybeTier2, isCluster = false, isTier3Arg = false) {
    const s = this.scene;
    let x;
    let y;
    let dmg;
    let splashRadius;
    let isTier2;
    let isTier3 = Boolean(isTier3Arg);

    if (projOrX && typeof projOrX === 'object') {
      if (projOrX.exploded) return;
      projOrX.exploded = true;
      x = projOrX.x;
      y = projOrX.y;
      dmg = projOrX.damage || 24;
      splashRadius = projOrX.splashRadius || WEAPONS.can_launcher.splashRadius;
      isTier2 = Boolean(projOrX.isTier2);
      isTier3 = Boolean(projOrX.isTier3);
      projOrX.destroy();
    } else {
      x = projOrX;
      y = maybeY;
      dmg = maybeDmg;
      splashRadius = maybeSplash;
      isTier2 = Boolean(maybeTier2);
    }

    s.sfx.playCanExplosion(x, s.player?.x);
    if (!s.reducedCameraMotion?.matches) {
      s.cameras?.main?.shake?.(isCluster ? 55 : isTier3 ? 140 : 100, isCluster ? 0.0022 : isTier3 ? 0.005 : 0.0038);
    }
    s.activeRingCues.push({
      x,
      y,
      radius: 14,
      maxGrow: splashRadius - 14,
      color: isTier3 ? 0xdc2626 : isCluster ? 0xfbbf24 : 0xf97316,
      lineWidth: isCluster ? 3 : isTier3 ? 6 : 5,
      ttlMs: 260,
      maxTtlMs: 260,
    });
    s._addLightFlash(x, y, splashRadius * 1.5, 240);
    s._spawnFlare(x, y, isTier3 ? 0xfacc15 : 0xf97316, isCluster ? 42 : isTier3 ? 88 : 68);
    s._spawnSparks(x, y, 0xfacc15, isCluster ? 6 : 10);
    s._spawnSmoke(x, y, 0x64748b, isCluster ? 2 : 4);

    for (const target of s._getCombatTargets()) {
      if (!target.active || target.isDead) continue;
      const dx = target.x - x;
      const dy = target.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist > splashRadius + (target.radius || 0)) continue;

      const len = dist || 1;
      const kb =
        (isCluster ? 160 : isTier3 ? 340 : 250) *
        s.playerStats.knockbackMultiplier *
        (target.knockbackResist ?? 1);
      target.knockbackVx = (dx / len) * kb;
      target.knockbackVy = (dy / len) * kb;
      target.knockbackTimerMs = 175;
      target.setVelocity?.(target.knockbackVx, target.knockbackVy);

      const hitRoll = s.rollCritDamage ? s.rollCritDamage(dmg) : { damage: dmg, isCrit: false };
      if (target.isBoss) {
        s._damageBoss(target, hitRoll.damage, { isCrit: hitRoll.isCrit });
      } else {
        s._damageEnemy(target, hitRoll.damage, { isCrit: hitRoll.isCrit });
      }
    }

    if (isTier2 && !isCluster) {
      const def = WEAPONS.can_launcher;
      const count = isTier3 ? 5 : def.clusterCount || 3;
      const clusterDmg = Math.max(1, Math.round(dmg * (def.clusterDamageRatio || 0.55)));
      const clusterRadius = Math.round((def.clusterSplashRadius || 58) * (isTier3 ? 1.2 : 1));
      const baseAngle = (s.runRandom?.('attacks') ?? Math.random()) * Math.PI * 2;
      const texKey = s.textures?.exists?.('soup_can_bomb') ? 'soup_can_bomb' : 'price_tag';

      for (let i = 0; i < count; i += 1) {
        const ang = baseAngle + (i / count) * Math.PI * 2;
        const candX = x + Math.cos(ang) * (isTier3 ? 74 : 60);
        const candY = y + Math.sin(ang) * (isTier3 ? 74 : 60);
        const landPt = s._isWalkableCircle(candX, candY, 10)
          ? { x: candX, y: candY }
          : findNearestOpenPoint(s.loadedChunks, candX, candY, 12);
        const sprite = s.add.image(x, y, texKey).setDepth(17).setScale(0.76);
        s.pendingClusterBombs.push({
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

  updatePendingClusterBombs(deltaMs) {
    const s = this.scene;
    if (s.pendingClusterBombs.length === 0) return;

    const remaining = [];
    for (const cb of s.pendingClusterBombs) {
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
        this.explodeCanBomb(cb.x, cb.y, cb.damage, cb.splashRadius, false, true);
      } else {
        remaining.push(cb);
      }
    }
    s.pendingClusterBombs = remaining;
  }

  findNearestTarget(maxRange) {
    const s = this.scene;
    const px = s.player.x;
    const py = s.player.y;
    let best = null;
    let bestDist = maxRange;

    for (const target of s._getCombatTargets()) {
      const d = Math.hypot(target.x - px, target.y - py) - (target.isBoss ? target.radius * 0.5 : 0);
      if (d <= bestDist) {
        bestDist = d;
        best = target;
      }
    }
    return best;
  }

  firePriceTag(angle, damage, isTier2, isTier3 = false) {
    const s = this.scene;
    const spawnDist = 18;
    const sx = s.player.x + Math.cos(angle) * spawnDist;
    const sy = s.player.y + Math.sin(angle) * spawnDist;

    const proj = s.physics.add.sprite(sx, sy, 'price_tag').setDepth(16);
    s.projectiles.add(proj);
    proj.body.setSize(16, 10, true);

    const speed = WEAPONS.pricing_gun.projectileSpeed * (isTier3 ? 1.18 : 1);
    proj.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
    proj.setRotation(angle);
    proj.damage = damage;
    proj.ttlMs = 1400;
    proj.pierceRemaining = isTier3 ? 2 : 0;
    proj.ricochetRemaining = isTier3 ? 1 : 0;
    proj.hitTargets = isTier3 ? new Set() : null;
    if (isTier3) {
      proj.setTint(0xfacc15);
      proj.setTintMode?.(Phaser.TintModes.MULTIPLY);
    }

    s._spawnFlare(sx, sy, isTier3 ? 0xfacc15 : 0xfde047, 26);
    s.sfx.playPriceTag(isTier2, sx, s.player?.x);
  }

  updateProjectiles(deltaMs) {
    const s = this.scene;
    if (!s.projectiles) return;
    const px = s.player?.x ?? 0;
    const py = s.player?.y ?? 0;
    const dtSec = deltaMs / 1000;

    for (const proj of [...s.projectiles.getChildren()]) {
      if (!proj.active) continue;
      proj.ttlMs -= deltaMs;
      if (proj.isBomb && proj.spinRate) {
        proj.rotation += proj.spinRate * dtSec;
      }
      if (proj.ttlMs <= 0 || Math.hypot(proj.x - px, proj.y - py) > PROJECTILE_MAX_DISTANCE_PX) {
        if (proj.isBomb) {
          this.explodeCanBomb(proj);
        } else {
          proj.destroy();
        }
      }
    }
  }

  onProjectileHitObstacle(proj) {
    const s = this.scene;
    if (!proj?.active) return;
    if (proj.isBomb) {
      this.explodeCanBomb(proj);
      return;
    }
    if (s.shelfThudCooldownMs <= 0) {
      s.sfx.playShelfThud(proj.x, s.player?.x);
      s.shelfThudCooldownMs = 65;
    }
    s._spawnSparks(proj.x, proj.y, 0xfacc15, 3);
    proj.destroy();
  }

  onProjectileHitEnemy(proj, enemy) {
    const s = this.scene;
    if (!proj?.active || !enemy?.active || enemy.isDead) return;
    if (proj.isBomb) {
      this.explodeCanBomb(proj);
      return;
    }
    if (proj.hitTargets?.has(enemy)) return;
    proj.hitTargets?.add(enemy);

    const rawDmg = proj.damage || 12;
    const hitRoll = s.rollCritDamage ? s.rollCritDamage(rawDmg) : { damage: rawDmg, isCrit: false };
    s._spawnSparks(proj.x, proj.y, hitRoll.isCrit ? 0xfacc15 : 0xfef08a, hitRoll.isCrit ? 7 : 4);
    s._damageEnemy(enemy, hitRoll.damage, { isCrit: hitRoll.isCrit });

    if ((proj.pierceRemaining || 0) > 0) {
      proj.pierceRemaining -= 1;
      return;
    }

    if ((proj.ricochetRemaining || 0) > 0) {
      proj.ricochetRemaining -= 1;
      let nextTarget = null;
      let bestDist = 220;
      for (const candidate of s._getLivingEnemies()) {
        if (candidate === enemy || proj.hitTargets?.has(candidate)) continue;
        const d = Math.hypot(candidate.x - proj.x, candidate.y - proj.y);
        if (d < bestDist) {
          bestDist = d;
          nextTarget = candidate;
        }
      }
      if (nextTarget) {
        const ang = Math.atan2(nextTarget.y - proj.y, nextTarget.x - proj.x);
        const speed = WEAPONS.pricing_gun.projectileSpeed * 1.18;
        proj.setVelocity(Math.cos(ang) * speed, Math.sin(ang) * speed);
        proj.setRotation(ang);
        return;
      }
    }

    proj.destroy();
  }

  recordDominoImpact(target, damage) {
    const s = this.scene;
    s.dominoHitsTotal += 1;
    s.sfx.playDominoHit(target.x, s.player?.x);
    s._spawnFloatingText(target.x, target.y - 16, 'DOMINO!', '#f59e0b');
    s._spawnSparks(target.x, target.y, 0xfb923c, 6);
    s._spawnFlare(target.x, target.y, 0xfacc15, 52);
    s.activeRingCues.push({
      x: target.x,
      y: target.y,
      radius: target.radius + 8,
      maxGrow: 22,
      color: 0xfacc15,
      lineWidth: 3,
      ttlMs: 220,
      maxTtlMs: 220,
    });
    const hitRoll = s.rollCritDamage ? s.rollCritDamage(damage) : { damage, isCrit: false };
    s._damageEnemy(target, hitRoll.damage, { skipHitSfx: true, isCrit: hitRoll.isCrit });
  }

  checkDominoChain(flyingEnemy, allEnemies) {
    const s = this.scene;
    const domino = flyingEnemy.domino;
    if (!domino?.active) return;

    const cartDef = WEAPONS.cart;
    const maxDepth = domino.maxDepth || 2;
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
        s.playerStats.knockbackMultiplier *
        other.knockbackResist;
      other.knockbackVx = nx * dKb;
      other.knockbackVy = ny * dKb;
      other.knockbackTimerMs = cartDef.dominoKnockbackMs;
      other.setVelocity(other.knockbackVx, other.knockbackVy);

      if (domino.depth < maxDepth) {
        other.domino = {
          active: true,
          damage: domino.damage,
          dirX: nx,
          dirY: ny,
          hitSet: domino.hitSet,
          depth: domino.depth + 1,
          maxDepth,
        };
      }

      this.recordDominoImpact(other, domino.damage);
      break;
    }
  }
}
