import { COMBO_CONFIG, FLOOR_POWERUPS } from '../../config/catalog.js';
import { EVENTS } from '../../state/events.js';

const MAX_ACTIVE_PICKUPS = 60;
const MAGNET_PULL_RADIUS = 125;
const COLLECT_RADIUS = 24;
const PICKUP_TTL_MS = 22000;

const TEXTURE_MAP = {
  xp_gem: 'pickup_xp_gem',
  coin: 'pickup_coin',
  magnet: FLOOR_POWERUPS.magnet.textureKey,
  frenzy: FLOOR_POWERUPS.frenzy.textureKey,
  medkit: FLOOR_POWERUPS.medkit.textureKey,
  battery: FLOOR_POWERUPS.battery.textureKey,
};

/**
 * Manages magnetic XP gems, gold coins, floor powerups (Magnet, Fever Core, First Aid Kit, Turbo Cell),
 * scatter pops, global vacuum sweeps, and escalating pentatonic pickup chimes.
 */
export class PickupSystem {
  /**
   * @param {import('../ArenaScene.js').ArenaScene} scene
   */
  constructor(scene) {
    this.scene = scene;
  }

  /**
   * Destroys all active pickup sprites and clears the pickup list cleanly.
   */
  clearPickups() {
    const s = this.scene;
    for (const p of s.activePickups || []) {
      p.sprite?.destroy?.();
    }
    s.activePickups = [];
  }

  /**
   * Spawns a magnetic pickup or floor powerup orb at (x, y), capping active pickups at MAX_ACTIVE_PICKUPS.
   */
  spawnPickup(kind, x, y, value = 0) {
    const s = this.scene;
    if (!s.activePickups) s.activePickups = [];

    if ((kind === 'xp_gem' || kind === 'coin') && s.activePickups.length >= MAX_ACTIVE_PICKUPS) {
      let nearest = null;
      let nearestDist = Infinity;
      for (const existing of s.activePickups) {
        if (!existing.active || existing.kind !== kind) continue;
        const d = Math.hypot(existing.x - x, existing.y - y);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = existing;
        }
      }
      if (nearest) {
        nearest.value += Math.max(1, value);
        nearest.ttlMs = PICKUP_TTL_MS;
        return nearest;
      }
    }

    if (s.activePickups.length >= MAX_ACTIVE_PICKUPS + 8) {
      const oldest = s.activePickups.shift();
      oldest?.sprite?.destroy?.();
    }

    const texKey = TEXTURE_MAP[kind] || 'pickup_xp_gem';
    const resolvedKey = s.textures?.exists?.(texKey) ? texKey : 'fx_circle';
    const isOrb = kind !== 'xp_gem' && kind !== 'coin';
    const sprite = s.add?.image?.(x, y, resolvedKey)?.setDepth?.(12) || null;
    if (sprite) {
      const displaySize = isOrb ? 26 : 18;
      sprite.setScale?.(displaySize / (sprite.width || displaySize));
    }

    const random = () => s.runRandom?.('pickup_motion') ?? Math.random();
    const angle = random() * Math.PI * 2;
    const popSpeed = isOrb ? 85 + random() * 45 : 70 + random() * 75;

    const pickup = {
      kind,
      x,
      y,
      baseY: y,
      vx: Math.cos(angle) * popSpeed,
      vy: Math.sin(angle) * popSpeed,
      popMs: 260,
      bobPhase: Math.random() * Math.PI * 2,
      ttlMs: PICKUP_TTL_MS,
      value,
      magnetized: Boolean(s.feverTimerMs > 0),
      active: true,
      sprite,
    };
    s.activePickups.push(pickup);
    return pickup;
  }

  /**
   * Spawns magnetic drops on regular or boss defeat without modifying baseline ENEMY_DEFEATED payouts.
   */
  spawnEnemyDrops(x, y, _enemyType, isBoss = false) {
    const random = () => this.scene.runRandom?.('loot') ?? Math.random();
    if (isBoss) {
      for (let i = 0; i < 6; i += 1) {
        const ang = (i / 6) * Math.PI * 2;
        this.spawnPickup('coin', x + Math.cos(ang) * 14, y + Math.sin(ang) * 14, 5);
      }
      for (let i = 0; i < 4; i += 1) {
        const ang = (i / 4) * Math.PI * 2 + 0.4;
        this.spawnPickup('xp_gem', x + Math.cos(ang) * 18, y + Math.sin(ang) * 18, 8);
      }
      this.spawnPickup(random() < 0.55 ? 'magnet' : 'frenzy', x, y, 0);
      return;
    }

    this.spawnPickup('xp_gem', x, y, 3);
    if (random() < 0.45) {
      this.spawnPickup('coin', x + 6, y - 4, 2);
    }

    const roll = random();
    if (roll < 0.07) {
      const pRoll = random();
      const powerKind =
        pRoll < 0.34
          ? 'magnet'
          : pRoll < 0.62
            ? 'frenzy'
            : pRoll < 0.84
              ? 'medkit'
              : 'battery';
      this.spawnPickup(powerKind, x, y, FLOOR_POWERUPS[powerKind]?.healAmount || 0);
    }
  }

  /**
   * Magnetizes every active pickup on the arena map toward the player.
   */
  triggerMagnetVacuum() {
    const s = this.scene;
    for (const p of s.activePickups || []) {
      if (p.active) {
        p.magnetized = true;
      }
    }
    const px = s.player?.x ?? 0;
    const py = s.player?.y ?? 0;
    s.activeRingCues?.push?.({
      x: px,
      y: py,
      radius: 20,
      maxGrow: 180,
      color: FLOOR_POWERUPS.magnet.hex,
      lineWidth: 4,
      ttlMs: 360,
      maxTtlMs: 360,
    });
    s.sfx?.playMagnetPulse?.();
    s._spawnFloatingText?.(px, py - 28, 'SUKI MAGNET!', FLOOR_POWERUPS.magnet.color, {
      fontSize: 16,
      scalePop: 1.45,
      ttlMs: 750,
    });
  }

  _applyCollectedPickup(p) {
    const s = this.scene;
    const px = s.player?.x ?? p.x;
    const py = s.player?.y ?? p.y;

    s._pickupPitchResetMs = 650;
    s.sfx?.playPickupChime?.(s._pickupPitchStep || 0);
    s._pickupPitchStep = Math.min(11, (s._pickupPitchStep || 0) + 1);

    if (p.kind === 'xp_gem') {
      const xpVal = Math.max(1, p.value || 3);
      s.runState?.collectPickup?.({ xp: xpVal });
      s._spawnSparks?.(p.x, p.y, 0x22d3ee, 4);
    } else if (p.kind === 'coin') {
      const crVal = Math.max(1, p.value || 2);
      s.runState?.collectPickup?.({ credits: crVal });
      s._spawnSparks?.(p.x, p.y, 0xfacc15, 4);
    } else if (p.kind === 'magnet') {
      this.triggerMagnetVacuum();
    } else if (p.kind === 'frenzy') {
      s.triggerFeverOverdrive?.(COMBO_CONFIG.feverDurationMs);
    } else if (p.kind === 'medkit') {
      const healAmt = p.value || FLOOR_POWERUPS.medkit.healAmount || 30;
      if (s.runState?.collectPickup) {
        s.runState.collectPickup({ heal: healAmt });
      } else if (s.playerStats) {
        s.playerStats.hp = Math.min(s.playerStats.maxHp, s.playerStats.hp + healAmt);
      }
      s.activeRingCues?.push?.({
        x: px,
        y: py,
        radius: 14,
        maxGrow: 75,
        color: FLOOR_POWERUPS.medkit.hex,
        lineWidth: 4,
        ttlMs: 280,
        maxTtlMs: 280,
      });
      s._spawnFlare?.(px, py, FLOOR_POWERUPS.medkit.hex, 58);
      s._spawnFloatingText?.(px, py - 24, `+${healAmt} HP!`, FLOOR_POWERUPS.medkit.color, {
        fontSize: 15,
        scalePop: 1.4,
      });
    } else if (p.kind === 'battery') {
      s.dashCooldownMs = 0;
      s._addLightFlash?.(px, py, 160, 220);
      s._spawnSparks?.(px, py, FLOOR_POWERUPS.battery.hex, 8);
      s._spawnFloatingText?.(px, py - 24, 'FLASH RECHARGED!', FLOOR_POWERUPS.battery.color, {
        fontSize: 15,
        scalePop: 1.4,
      });
      s._emitWaveTick?.();
    }

    s.bus?.emit?.(EVENTS.PICKUP_COLLECTED, {
      kind: p.kind,
      value: p.value,
      x: p.x,
      y: p.y,
    });
  }

  /**
   * Advances scatter pop, idle bobbing, TTL decay, magnetic homing pull, and player collection.
   */
  updatePickups(deltaMs) {
    const s = this.scene;
    if (!s.player || !Array.isArray(s.activePickups) || s.activePickups.length === 0) {
      return;
    }

    const px = s.player.x;
    const py = s.player.y;
    const dtSec = deltaMs / 1000;
    const feverPullAll = (s.feverTimerMs || 0) > 0;
    const remaining = [];

    for (const p of s.activePickups) {
      if (!p.active) {
        p.sprite?.destroy?.();
        continue;
      }

      p.ttlMs -= deltaMs;
      if (p.ttlMs <= 0) {
        p.active = false;
        p.sprite?.destroy?.();
        continue;
      }

      if (p.popMs > 0) {
        p.popMs = Math.max(0, p.popMs - deltaMs);
        p.x += p.vx * dtSec;
        p.y += p.vy * dtSec;
        p.baseY = p.y;
        p.vx *= Math.pow(0.08, dtSec);
        p.vy *= Math.pow(0.08, dtSec);
      }

      const dx = px - p.x;
      const dy = py - p.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= MAGNET_PULL_RADIUS || feverPullAll) {
        p.magnetized = true;
      }

      if (p.magnetized && dist > 0.1) {
        const pullSpeed = Math.min(680, 440 + Math.max(0, 200 - dist) * 1.1);
        p.x += (dx / dist) * pullSpeed * dtSec;
        p.y += (dy / dist) * pullSpeed * dtSec;
        p.baseY = p.y;
      } else {
        p.bobPhase += dtSec * 4.5;
      }

      const newDist = Math.hypot(px - p.x, py - p.y);
      if (newDist <= COLLECT_RADIUS) {
        p.active = false;
        p.sprite?.destroy?.();
        this._applyCollectedPickup(p);
        continue;
      }

      if (p.sprite) {
        const bobOffset = p.magnetized ? 0 : Math.sin(p.bobPhase) * 2.5;
        p.sprite.setPosition?.(p.x, p.y + bobOffset);
        if (p.ttlMs < 2400) {
          p.sprite.setAlpha?.(Math.floor(p.ttlMs / 120) % 2 === 0 ? 0.35 : 0.95);
        }
      }

      remaining.push(p);
    }

    s.activePickups = remaining;
  }
}
