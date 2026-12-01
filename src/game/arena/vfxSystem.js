import Phaser from 'phaser';
import { CAMERA_CONFIG, MINI_BOSSES, VIEWPORT_CONFIG } from '../../config/catalog.js';
import {
  FLOOR_DECAL_TTL_MS,
  MAX_FLOOR_DECALS,
  SPLAT_COLORS,
  SPLAT_KEYS,
} from './constants.js';

/**
 * Manages transient particle sparks/smoke/flares, floor splats, floating damage texts,
 * weapon swing arcs, laser beams, shockwave rings, portal halos, and enemy windup telegraphs.
 */
export class VfxSystem {
  /**
   * @param {import('../ArenaScene.js').ArenaScene} scene
   */
  constructor(scene) {
    this.scene = scene;
  }

  spawnSparks(x, y, colorHex, count) {
    const s = this.scene;
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 55 + Math.random() * 135;
      const key = i % 2 === 0 ? 'fx_spark' : 'fx_circle';
      const sprite = s.add.image(x, y, key).setDepth(19).setTint(colorHex);
      sprite.setBlendMode?.(Phaser.BlendModes.ADD);
      const targetSize = 18 + Math.random() * 14;
      const scale = targetSize / (sprite.width || 512);
      sprite.setScale(scale);
      sprite.setRotation(angle);

      const ttlMs = 200 + Math.random() * 130;
      s.fxParticles.push({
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

  spawnSmoke(x, y, colorHex, count) {
    const s = this.scene;
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 22 + Math.random() * 48;
      const sprite = s.add.image(x, y, 'fx_smoke').setDepth(18).setTint(colorHex);
      const targetSize = 20 + Math.random() * 14;
      const scale = targetSize / (sprite.width || 512);
      sprite.setScale(scale);
      sprite.setRotation(Math.random() * Math.PI * 2);

      const ttlMs = 280 + Math.random() * 140;
      s.fxParticles.push({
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

  spawnFlare(x, y, colorHex, targetSize = 44) {
    const s = this.scene;
    const sprite = s.add.image(x, y, 'fx_flare').setDepth(20).setTint(colorHex);
    sprite.setBlendMode?.(Phaser.BlendModes.ADD);
    const scale = targetSize / (sprite.width || 512);
    sprite.setScale(scale);
    s.fxParticles.push({
      sprite,
      vx: 0,
      vy: 0,
      ttlMs: 140,
      maxTtlMs: 140,
      startAlpha: 0.85,
      growRate: scale * 1.4,
    });
  }

  spawnFloorSplat(x, y, kind) {
    const s = this.scene;
    while (s.floorDecals.length >= MAX_FLOOR_DECALS) {
      const oldest = s.floorDecals.shift();
      oldest?.sprite?.destroy?.();
    }

    const key = SPLAT_KEYS[Math.floor(Math.random() * SPLAT_KEYS.length)];
    const color = SPLAT_COLORS[kind] || 0x84cc16;
    const targetSize =
      kind === 'boss'
        ? 74
        : kind === 'frozen_meal' || kind === 'pallet_hauler'
          ? 56
          : kind === 'spoiled_soda' || kind === 'weeping_mannequin'
            ? 44
            : 38;
    const sprite = s.add
      .image(x, y, key)
      .setDepth(3)
      .setTint(color)
      .setAlpha(0.45)
      .setRotation(Math.random() * Math.PI * 2);
    sprite.setScale(targetSize / (sprite.width || 256));

    s.floorDecals.push({
      sprite,
      ttlMs: FLOOR_DECAL_TTL_MS,
      maxTtlMs: FLOOR_DECAL_TTL_MS,
      startAlpha: 0.45,
    });
  }

  spawnFloatingText(x, y, label, color, opts = {}) {
    const s = this.scene;
    while (s.floatingTexts.length >= 34) {
      const oldest = s.floatingTexts.shift();
      oldest?.text?.destroy?.();
    }

    const fontSize = Number(opts?.fontSize || 13);
    const scalePop = Number(opts?.scalePop || 1.25);
    const ttlMs = Number(opts?.ttlMs || 560);
    const vy = Number(opts?.vy ?? -38);

    const text = s.add
      .text(x, y, label, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: `${fontSize}px`,
        fontStyle: 'bold',
        color,
        stroke: '#0f172a',
        strokeThickness: fontSize >= 16 ? 4 : 3,
      })
      .setOrigin(0.5)
      .setDepth(21);

    text.setScale?.(scalePop);

    s.floatingTexts.push({
      text,
      vy,
      ttlMs,
      maxTtlMs: ttlMs,
      scalePop,
    });
  }

  renderBumperIndicator() {
    const s = this.scene;
    if (!s.bumperGraphics || !s.player) return;
    s.bumperGraphics.clear();

    const cartWeapon = s.playerStats.weapons.find((w) => w.id === 'cart');
    if (!cartWeapon) return;

    const isTier3 = cartWeapon.tier >= 3;
    const isTier2 = cartWeapon.tier >= 2;
    const cx = s.player.x + Math.cos(s.facingAngle) * 12;
    const cy = s.player.y + Math.sin(s.facingAngle) * 12;
    const radius = isTier3 ? 30 : 26;
    const halfArc = Phaser.Math.DegToRad(isTier3 ? 72 : 58);
    const startAngle = s.facingAngle - halfArc;
    const endAngle = s.facingAngle + halfArc;

    s.bumperGraphics.lineStyle(
      isTier3 ? 4 : isTier2 ? 3.5 : 2.5,
      isTier3 ? 0xdc2626 : isTier2 ? 0xd97706 : 0x0284c7,
      isTier3 ? 0.86 : isTier2 ? 0.72 : 0.52
    );
    s.bumperGraphics.beginPath();
    s.bumperGraphics.arc(cx, cy, radius, startAngle, endAngle, false);
    s.bumperGraphics.strokePath();

    if (isTier2) {
      s.bumperGraphics.lineStyle(2, isTier3 ? 0xfacc15 : 0xea580c, isTier3 ? 0.8 : 0.55);
      s.bumperGraphics.beginPath();
      s.bumperGraphics.arc(cx, cy, radius + 4, startAngle + 0.14, endAngle - 0.14, false);
      s.bumperGraphics.strokePath();
    }
  }

  renderPortalVisuals() {
    const s = this.scene;
    if (!s.portalGraphics) return;
    s.portalGraphics.clear();
    if (!s.activePortal) return;

    const pulse = 0.65 + 0.35 * Math.sin(s.combatTimeElapsed * 6);
    const haloRadius = 36 + Math.sin(s.combatTimeElapsed * 5) * 4;
    s.portalGraphics.lineStyle(3.5, 0x06b6d4, pulse);
    s.portalGraphics.strokeCircle(s.activePortal.x, s.activePortal.y, haloRadius);
    s.portalGraphics.lineStyle(2, 0xfacc15, pulse * 0.8);
    s.portalGraphics.strokeCircle(s.activePortal.x, s.activePortal.y, haloRadius + 6);

    const px = s.player?.x ?? 0;
    const py = s.player?.y ?? 0;
    const dx = s.activePortal.x - px;
    const dy = s.activePortal.y - py;
    const halfViewW = VIEWPORT_CONFIG.width / (CAMERA_CONFIG.combatZoom * 2) - 42;
    const halfViewH = VIEWPORT_CONFIG.height / (CAMERA_CONFIG.combatZoom * 2) - 42;

    if (Math.abs(dx) > halfViewW || Math.abs(dy) > halfViewH) {
      const angle = Math.atan2(dy, dx);
      const scaleX = Math.abs(Math.cos(angle)) > 0.001 ? halfViewW / Math.abs(Math.cos(angle)) : Infinity;
      const scaleY = Math.abs(Math.sin(angle)) > 0.001 ? halfViewH / Math.abs(Math.sin(angle)) : Infinity;
      const edgeDist = Math.min(scaleX, scaleY);
      const ax = px + Math.cos(angle) * edgeDist;
      const ay = py + Math.sin(angle) * edgeDist;

      s.portalGraphics.fillStyle(0x06b6d4, 0.95);
      s.portalGraphics.fillTriangle(
        ax + Math.cos(angle) * 14,
        ay + Math.sin(angle) * 14,
        ax + Math.cos(angle + 2.4) * 12,
        ay + Math.sin(angle + 2.4) * 12,
        ax + Math.cos(angle - 2.4) * 12,
        ay + Math.sin(angle - 2.4) * 12
      );
    }
  }

  drawDashTelegraph(x, y, angle, maxLen, colorHex) {
    const s = this.scene;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const obstacles = s._activeObstacles;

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

    s.telegraphGraphics.lineStyle(3, colorHex, 0.85);
    for (let d = 14; d < endDist; d += 22) {
      const segEnd = Math.min(d + 12, endDist);
      s.telegraphGraphics.beginPath();
      s.telegraphGraphics.moveTo(x + cos * d, y + sin * d);
      s.telegraphGraphics.lineTo(x + cos * segEnd, y + sin * segEnd);
      s.telegraphGraphics.strokePath();
    }

    s.telegraphGraphics.fillStyle(colorHex, 0.92);
    s.telegraphGraphics.fillCircle(x + cos * endDist, y + sin * endDist, 4.5);
  }

  updateVisualCues(deltaMs) {
    const s = this.scene;
    const dtSec = deltaMs / 1000;

    const nextParticles = [];
    for (const p of s.fxParticles) {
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
    s.fxParticles = nextParticles;

    const nextDecals = [];
    for (const decal of s.floorDecals) {
      decal.ttlMs -= deltaMs;
      if (decal.ttlMs <= 0) {
        decal.sprite.destroy();
        continue;
      }
      const ratio = Math.max(0, decal.ttlMs / decal.maxTtlMs);
      decal.sprite.setAlpha(ratio * decal.startAlpha);
      nextDecals.push(decal);
    }
    s.floorDecals = nextDecals;

    const nextTexts = [];
    for (const ft of s.floatingTexts) {
      ft.ttlMs -= deltaMs;
      if (ft.ttlMs <= 0) {
        ft.text.destroy();
        continue;
      }
      const elapsedRatio = 1 - ft.ttlMs / ft.maxTtlMs;
      if (elapsedRatio < 0.28) {
        const popT = elapsedRatio / 0.28;
        const curScale = (ft.scalePop || 1.25) + (1 - (ft.scalePop || 1.25)) * popT;
        ft.text.setScale?.(curScale);
      } else {
        ft.text.setScale?.(1);
      }
      ft.text.y += ft.vy * dtSec;
      ft.text.setAlpha(Math.max(0, ft.ttlMs / ft.maxTtlMs));
      nextTexts.push(ft);
    }
    s.floatingTexts = nextTexts;

    s.telegraphGraphics.clear();
    for (const enemy of s._getLivingEnemies()) {
      if (enemy.enemyType === 'spoiled_soda' && enemy.aiState === 'windup') {
        this.drawDashTelegraph(enemy.x, enemy.y, enemy.chargeAngle, 240, 0xef4444);
      } else if (enemy.enemyType === 'spill_spitter' && enemy.aiState === 'windup') {
        this.drawDashTelegraph(enemy.x, enemy.y, enemy.chargeAngle, 260, 0x84cc16);
      }
    }
    if (s.activeBoss?.active && !s.activeBoss.isDead && s.activeBoss.aiState === 'windup') {
      if (s.activeBoss.attackStyle === 'slam_dash') {
        this.drawDashTelegraph(s.activeBoss.x, s.activeBoss.y, s.activeBoss.chargeAngle, 300, 0xf97316);
      } else if (s.activeBoss.attackStyle === 'fizz_nova') {
        const count = MINI_BOSSES[s.activeBoss.bossId]?.novaCount || 8;
        for (let i = 0; i < count; i += 1) {
          const angle = s.activeBoss.chargeAngle + (i / count) * Math.PI * 2;
          this.drawDashTelegraph(s.activeBoss.x, s.activeBoss.y, angle, 180, 0xe11d48);
        }
      } else {
        s.telegraphGraphics.lineStyle(3, 0x0284c7, 0.8);
        s.telegraphGraphics.strokeCircle(s.activeBoss.x, s.activeBoss.y, 165);
      }
    }

    s.cueGraphics.clear();
    for (const enemy of s._getLivingEnemies()) {
      if (enemy.enemyType === 'frozen_meal') {
        const pulse = 0.45 + 0.2 * Math.sin(s.combatTimeElapsed * 5 + enemy.x * 0.05);
        s.cueGraphics.lineStyle(2, 0x0ea5e9, pulse);
        s.cueGraphics.strokeCircle(enemy.x, enemy.y, enemy.radius + 5);
      } else if (enemy.enemyType === 'weeping_mannequin' && enemy.isPetrified) {
        s.cueGraphics.lineStyle(2, 0xdbeafe, 0.72);
        s.cueGraphics.strokeCircle(enemy.x, enemy.y, enemy.radius + 4);
      }
    }

    const nextArcs = [];
    for (const arc of s.activeArcCues) {
      arc.ttlMs -= deltaMs;
      if (arc.ttlMs <= 0) continue;
      const alpha = arc.ttlMs / arc.maxTtlMs;
      const isMop = arc.style === 'mop';
      const isT3 = Boolean(arc.isTier3);
      const outerColor = isMop
        ? (isT3 ? 0xfacc15 : arc.isTier2 ? 0x06b6d4 : 0x0ea5e9)
        : (isT3 ? 0xdc2626 : arc.isTier2 ? 0xd97706 : 0x0284c7);
      const innerColor = isMop
        ? (isT3 ? 0xe0f2fe : arc.isTier2 ? 0xbae6fd : 0x7dd3fc)
        : (isT3 ? 0xfef08a : arc.isTier2 ? 0xfacc15 : 0x38bdf8);

      s.cueGraphics.lineStyle(isMop ? (isT3 ? 18 : 14) : (isT3 ? 16 : 12), outerColor, alpha * 0.56);
      s.cueGraphics.beginPath();
      s.cueGraphics.arc(arc.x, arc.y, arc.range * 0.72, arc.angle - arc.halfArc, arc.angle + arc.halfArc, false);
      s.cueGraphics.strokePath();

      s.cueGraphics.lineStyle(4, innerColor, alpha * 0.88);
      s.cueGraphics.beginPath();
      s.cueGraphics.arc(arc.x, arc.y, arc.range * 0.86, arc.angle - arc.halfArc * 0.9, arc.angle + arc.halfArc * 0.9, false);
      s.cueGraphics.strokePath();

      nextArcs.push(arc);
    }
    s.activeArcCues = nextArcs;

    const nextBeams = [];
    for (const beam of s.activeBeamCues) {
      beam.ttlMs -= deltaMs;
      if (beam.ttlMs <= 0) continue;
      const alpha = beam.ttlMs / beam.maxTtlMs;
      const outerW = beam.isTier3 ? 15 : beam.isTier2 ? 11 : 9;
      s.cueGraphics.lineStyle(outerW, beam.isTier3 ? 0xd97706 : 0xdc2626, alpha * 0.55);
      s.cueGraphics.lineBetween(beam.x1, beam.y1, beam.x2, beam.y2);
      s.cueGraphics.lineStyle(beam.isTier3 ? 7 : 5, beam.isTier3 ? 0xfacc15 : 0xf87171, alpha * 0.85);
      s.cueGraphics.lineBetween(beam.x1, beam.y1, beam.x2, beam.y2);
      s.cueGraphics.lineStyle(2.2, 0xffffff, alpha);
      s.cueGraphics.lineBetween(beam.x1, beam.y1, beam.x2, beam.y2);
      s.cueGraphics.fillStyle(0xffffff, alpha * 0.95);
      s.cueGraphics.fillCircle(beam.x1, beam.y1, 4.5);
      s.cueGraphics.fillStyle(0xf87171, alpha * 0.9);
      s.cueGraphics.fillCircle(beam.x2, beam.y2, 5.5);
      nextBeams.push(beam);
    }
    s.activeBeamCues = nextBeams;

    const nextRings = [];
    for (const ring of s.activeRingCues) {
      ring.ttlMs -= deltaMs;
      if (ring.ttlMs <= 0) continue;
      const progress = 1 - ring.ttlMs / ring.maxTtlMs;
      const grow = ring.maxGrow ?? 20;
      s.cueGraphics.lineStyle(ring.lineWidth ?? 3, ring.color, 1 - progress);
      s.cueGraphics.strokeCircle(ring.x, ring.y, ring.radius + progress * grow);
      nextRings.push(ring);
    }
    s.activeRingCues = nextRings;

    this.renderPortalVisuals();
  }
}
