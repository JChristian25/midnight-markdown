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
    this._fxPool = [];
    this._decalPool = [];
    this._textPool = [];
    this._maxActiveFx = 96;
    this._maxFxPool = 128;
    this._maxDecalPool = MAX_FLOOR_DECALS + 8;
    this._maxActiveTexts = 28;
    this._maxTextPool = 36;
  }

  _acquireFxSprite(x, y, key, depth, tint, blendMode = Phaser.BlendModes.NORMAL) {
    const s = this.scene;
    let sprite = null;
    while (this._fxPool.length > 0) {
      const cand = this._fxPool.pop();
      if (cand && (!('scene' in cand) || cand.scene)) {
        sprite = cand;
        break;
      }
    }
    if (sprite) {
      sprite.setTexture?.(key);
      sprite.setPosition?.(x, y);
      sprite.setDepth?.(depth);
      sprite.setTint?.(tint);
      sprite.setAlpha?.(1);
      sprite.setRotation?.(0);
      sprite.setBlendMode?.(blendMode);
      sprite.setVisible?.(true);
      sprite.setActive?.(true);
      return sprite;
    }
    sprite = s.add.image(x, y, key).setDepth(depth).setTint(tint);
    sprite.setBlendMode?.(blendMode);
    return sprite;
  }

  _releaseSprite(pool, maxPool, sprite) {
    if (!sprite) return;
    if (
      typeof sprite.setVisible === 'function' &&
      typeof sprite.setTexture === 'function' &&
      pool.length < maxPool
    ) {
      sprite.setVisible(false);
      sprite.setActive?.(false);
      pool.push(sprite);
      return;
    }
    sprite.destroy?.();
  }

  _acquireDecalSprite(x, y, key, tint, rotation) {
    const s = this.scene;
    let sprite = null;
    while (this._decalPool.length > 0) {
      const cand = this._decalPool.pop();
      if (cand && (!('scene' in cand) || cand.scene)) {
        sprite = cand;
        break;
      }
    }
    if (sprite) {
      sprite.setTexture?.(key);
      sprite.setPosition?.(x, y);
      sprite.setDepth?.(3);
      sprite.setTint?.(tint);
      sprite.setAlpha?.(0.45);
      sprite.setRotation?.(rotation);
      sprite.setVisible?.(true);
      sprite.setActive?.(true);
      return sprite;
    }
    return s.add
      .image(x, y, key)
      .setDepth(3)
      .setTint(tint)
      .setAlpha(0.45)
      .setRotation(rotation);
  }

  _acquireFloatingText(x, y, label, color, fontSize, scalePop) {
    const s = this.scene;
    let text = null;
    while (this._textPool.length > 0) {
      const cand = this._textPool.pop();
      if (cand && (!('scene' in cand) || cand.scene)) {
        text = cand;
        break;
      }
    }
    if (text) {
      text.setPosition?.(x, y);
      text.setText?.(label);
      text.setColor?.(color);
      text.setFontSize?.(`${fontSize}px`);
      text.setStroke?.('#0f172a', fontSize >= 16 ? 4 : 3);
      text.setOrigin?.(0.5);
      text.setDepth?.(21);
      text.setAlpha?.(1);
      text.setScale?.(scalePop);
      text.setVisible?.(true);
      text.setActive?.(true);
      return text;
    }
    text = s.add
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
    return text;
  }

  _releaseText(text) {
    if (!text) return;
    if (
      typeof text.setVisible === 'function' &&
      typeof text.setText === 'function' &&
      this._textPool.length < this._maxTextPool
    ) {
      text.setVisible(false);
      text.setActive?.(false);
      this._textPool.push(text);
      return;
    }
    text.destroy?.();
  }

  releaseActiveCues() {
    const s = this.scene;
    for (let i = 0; i < s.fxParticles.length; i += 1) {
      this._releaseSprite(this._fxPool, this._maxFxPool, s.fxParticles[i]?.sprite);
    }
    s.fxParticles.length = 0;

    for (let i = 0; i < s.floorDecals.length; i += 1) {
      this._releaseSprite(this._decalPool, this._maxDecalPool, s.floorDecals[i]?.sprite);
    }
    s.floorDecals.length = 0;

    for (let i = 0; i < s.floatingTexts.length; i += 1) {
      this._releaseText(s.floatingTexts[i]?.text);
    }
    s.floatingTexts.length = 0;
  }

  clearPools() {
    this.releaseActiveCues();
    while (this._fxPool.length > 0) this._fxPool.pop()?.destroy?.();
    while (this._decalPool.length > 0) this._decalPool.pop()?.destroy?.();
    while (this._textPool.length > 0) this._textPool.pop()?.destroy?.();
  }

  spawnSparks(x, y, colorHex, count) {
    const s = this.scene;
    for (let i = 0; i < count; i += 1) {
      while (s.fxParticles.length >= this._maxActiveFx) {
        const oldest = s.fxParticles.shift();
        this._releaseSprite(this._fxPool, this._maxFxPool, oldest?.sprite);
      }
      const angle = Math.random() * Math.PI * 2;
      const speed = 55 + Math.random() * 135;
      const key = i % 2 === 0 ? 'fx_spark' : 'fx_circle';
      const sprite = this._acquireFxSprite(x, y, key, 19, colorHex, Phaser.BlendModes.ADD);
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
      while (s.fxParticles.length >= this._maxActiveFx) {
        const oldest = s.fxParticles.shift();
        this._releaseSprite(this._fxPool, this._maxFxPool, oldest?.sprite);
      }
      const angle = Math.random() * Math.PI * 2;
      const speed = 22 + Math.random() * 48;
      const sprite = this._acquireFxSprite(x, y, 'fx_smoke', 18, colorHex, Phaser.BlendModes.NORMAL);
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
    while (s.fxParticles.length >= this._maxActiveFx) {
      const oldest = s.fxParticles.shift();
      this._releaseSprite(this._fxPool, this._maxFxPool, oldest?.sprite);
    }
    const sprite = this._acquireFxSprite(x, y, 'fx_flare', 20, colorHex, Phaser.BlendModes.ADD);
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
      this._releaseSprite(this._decalPool, this._maxDecalPool, oldest?.sprite);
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
    const sprite = this._acquireDecalSprite(x, y, key, color, Math.random() * Math.PI * 2);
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
    while (s.floatingTexts.length >= this._maxActiveTexts) {
      const oldest = s.floatingTexts.shift();
      this._releaseText(oldest?.text);
    }

    const fontSize = Number(opts?.fontSize || 13);
    const scalePop = Number(opts?.scalePop || 1.25);
    const ttlMs = Number(opts?.ttlMs || 560);
    const vy = Number(opts?.vy ?? -38);

    const text = this._acquireFloatingText(x, y, label, color, fontSize, scalePop);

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
    const cam = s.cameras?.main;
    const camW = cam?.width > 0 ? cam.width : VIEWPORT_CONFIG.width;
    const camH = cam?.height > 0 ? cam.height : VIEWPORT_CONFIG.height;
    const camZoom = cam?.zoom > 0 ? cam.zoom : CAMERA_CONFIG.combatZoom;
    const halfViewW = Math.max(48, camW / (camZoom * 2) - 42);
    const halfViewH = Math.max(48, camH / (camZoom * 2) - 42);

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

    const particles = s.fxParticles;
    let writeParticles = 0;
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      p.ttlMs -= deltaMs;
      if (p.ttlMs <= 0) {
        this._releaseSprite(this._fxPool, this._maxFxPool, p.sprite);
        continue;
      }
      p.sprite.x += p.vx * dtSec;
      p.sprite.y += p.vy * dtSec;
      if (p.growRate) {
        p.sprite.setScale(p.sprite.scaleX + p.growRate * dtSec);
      }
      const ratio = Math.max(0, p.ttlMs / p.maxTtlMs);
      p.sprite.setAlpha(ratio * (p.startAlpha ?? 1));
      particles[writeParticles++] = p;
    }
    particles.length = writeParticles;

    const decals = s.floorDecals;
    let writeDecals = 0;
    for (let i = 0; i < decals.length; i += 1) {
      const decal = decals[i];
      decal.ttlMs -= deltaMs;
      if (decal.ttlMs <= 0) {
        this._releaseSprite(this._decalPool, this._maxDecalPool, decal.sprite);
        continue;
      }
      const ratio = Math.max(0, decal.ttlMs / decal.maxTtlMs);
      decal.sprite.setAlpha(ratio * decal.startAlpha);
      decals[writeDecals++] = decal;
    }
    decals.length = writeDecals;

    const texts = s.floatingTexts;
    let writeTexts = 0;
    for (let i = 0; i < texts.length; i += 1) {
      const ft = texts[i];
      ft.ttlMs -= deltaMs;
      if (ft.ttlMs <= 0) {
        this._releaseText(ft.text);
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
      texts[writeTexts++] = ft;
    }
    texts.length = writeTexts;

    const livingEnemies = s._getLivingEnemies();

    s.telegraphGraphics.clear();
    for (let i = 0; i < livingEnemies.length; i += 1) {
      const enemy = livingEnemies[i];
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
    for (let i = 0; i < livingEnemies.length; i += 1) {
      const enemy = livingEnemies[i];
      if (enemy.enemyType === 'frozen_meal') {
        const pulse = 0.45 + 0.2 * Math.sin(s.combatTimeElapsed * 5 + enemy.x * 0.05);
        s.cueGraphics.lineStyle(2, 0x0ea5e9, pulse);
        s.cueGraphics.strokeCircle(enemy.x, enemy.y, enemy.radius + 5);
      } else if (enemy.enemyType === 'weeping_mannequin' && enemy.isPetrified) {
        s.cueGraphics.lineStyle(2, 0xdbeafe, 0.72);
        s.cueGraphics.strokeCircle(enemy.x, enemy.y, enemy.radius + 4);
      }
    }

    const arcs = s.activeArcCues;
    let writeArcs = 0;
    for (let i = 0; i < arcs.length; i += 1) {
      const arc = arcs[i];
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

      arcs[writeArcs++] = arc;
    }
    arcs.length = writeArcs;

    const beams = s.activeBeamCues;
    let writeBeams = 0;
    for (let i = 0; i < beams.length; i += 1) {
      const beam = beams[i];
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
      beams[writeBeams++] = beam;
    }
    beams.length = writeBeams;

    const rings = s.activeRingCues;
    let writeRings = 0;
    for (let i = 0; i < rings.length; i += 1) {
      const ring = rings[i];
      ring.ttlMs -= deltaMs;
      if (ring.ttlMs <= 0) continue;
      const progress = 1 - ring.ttlMs / ring.maxTtlMs;
      const grow = ring.maxGrow ?? 20;
      s.cueGraphics.lineStyle(ring.lineWidth ?? 3, ring.color, 1 - progress);
      s.cueGraphics.strokeCircle(ring.x, ring.y, ring.radius + progress * grow);
      rings[writeRings++] = ring;
    }
    rings.length = writeRings;

    this.renderPortalVisuals();
  }
}
