import Phaser from 'phaser';
import { EVENTS } from '../../state/events.js';
import { getFixedWorkOrder } from '../../state/workOrders.js';
import { CHUNK_CONFIG } from '../infiniteWorld.js';
import { hasRaycastLineOfSight } from '../raycastLight.js';
import { clearSpriteTint } from './constants.js';

const TILE = CHUNK_CONFIG.tileSize;
const ESCALATOR_RADIUS = 23;
const SWITCH_RADIUS = 54;
const SWITCH_COOLDOWN_MS = 3000;
const BREAKER_PANEL_WIDTH = 148;
const WINDOW_MS = 8000;
const HESITATION_MS = 250;
const STALK_SPEED = 150;
const STAND_OFF = 2 * TILE;
const MANNEQUIN_TEXTURE = 'enemy_weeping_mannequin';
const POSES = ['enemy_checkout_stalker_stride', 'enemy_checkout_stalker_step'];

function overlaps(bounds, x, y, radius = 0) {
  const dx = Math.max(bounds.left - x, 0, x - bounds.right);
  const dy = Math.max(bounds.top - y, 0, y - bounds.bottom);
  return dx * dx + dy * dy <= radius * radius;
}

export class CheckoutEncounter {
  constructor(scene) {
    this.scene = scene;
    this.available = false;
    this.stalker = null;
    this.previousPosition = null;
  }

  startRun(layout) {
    this.end();
    this.layout = layout;
    this.enabled = this.available = Boolean(layout);
    this.checkoutPowered = false;
    this.switchCooldownMs = 0;
    this.previousPosition = null;
    this.ceilingCapture = false;
    this.promptKey = null;
  }

  end() {
    this.finishStaging();
    this.enabled = false;
    this.layout = null;
    this.checkoutPowered = false;
    this.breakerLabel?.destroy();
    for (const label of this.escalatorLabels || []) label.destroy();
    this.escalatorLabels = [];
    this.floorMarkers?.destroy();
    this.breakerIndicator?.destroy();
    this.breakerLabel = this.floorMarkers = null;
    this.breakerIndicator = null;
    this.circuitLabel = null;
    this.indicatorKey = null;
    this.markersPowered = this.markersNear = null;
  }

  finishStaging() {
    const enemy = this.stalker;
    if (enemy?.active && !enemy.isDead) {
      enemy.setTexture(MANNEQUIN_TEXTURE);
      if (enemy.hitFlashTimerMs <= 0 && enemy.slowTimerMs <= 0 && enemy.blindTimerMs <= 0) {
        clearSpriteTint(enemy);
      }
    }
    this.stalker = null;
    this.available = false;
  }

  isCeilingLit(x, y) {
    if (!this.checkoutPowered) return false;
    const { light } = this.layout;
    return Math.hypot(x - light.x, y - light.y) <= light.radius &&
      hasRaycastLineOfSight(light.x, light.y, x, y, this.scene._activeObstacles);
  }

  togglePower() {
    const s = this.scene;
    if (!this.enabled || !s.combatActive || s.isPaused || this.switchCooldownMs > 0 ||
        !this.isNearBreaker()) return false;
    this.checkoutPowered = !this.checkoutPowered;
    this.switchCooldownMs = SWITCH_COOLDOWN_MS;
    s.sfx.playFlashlightClick();
    this.renderCircuits();
    if (this.checkoutPowered && this.stalker && !s.runState?.checkoutRewardClaimed) {
      s.bus?.emit(EVENTS.ALERT_TOAST, {
        id: 'checkout_lure', title: 'CHECKOUT LIGHTS ON',
        message: 'Catch the mannequin in your beam, then let it step into the ceiling light.',
        tone: 'info',
      });
    }
    if (!this.checkoutPowered && this.ceilingCapture) {
      this.ceilingCapture = false;
      s.runState?.claimCheckoutReward?.();
    }
    return true;
  }

  isNearBreaker() {
    const { x, y } = this.scene.player;
    const breaker = this.layout?.breaker;
    return Boolean(breaker && Math.hypot(x - breaker.x, y - breaker.y) <= SWITCH_RADIUS);
  }

  updateCircuits(deltaMs) {
    if (!this.enabled) return false;
    const s = this.scene;
    const { breaker, escalators } = this.layout;
    if (!this.breakerLabel) {
      const style = {
        fontFamily: 'IBM Plex Mono, monospace', fontSize: '11px', fontStyle: 'bold',
        color: '#f5f4eb', backgroundColor: '#0b0c0a', align: 'center',
        padding: { x: 6, y: 5 },
      };
      this.breakerLabel = s.add.text(breaker.x, breaker.y - 16, '', {
        ...style, fixedWidth: BREAKER_PANEL_WIDTH, fixedHeight: 46,
      }).setOrigin(0.5, 1).setDepth(21);
      this.breakerLabel.setResolution?.(2);
      this.breakerLabel.setInteractive?.({ useHandCursor: true });
      this.breakerLabel.on?.('pointerdown', () => this.togglePower());
      this.escalatorLabels = escalators.map(({ x, y }) =>
        s.add.text(x, y - 20, '', style).setOrigin(0.5, 1).setDepth(36));
      this.floorMarkers = s.add.graphics().setDepth(5);
      this.breakerIndicator = s.add.graphics().setDepth(22);
    }
    this.switchCooldownMs = Math.max(0, this.switchCooldownMs - deltaMs);
    this.renderCircuits();
    const near = this.isNearBreaker();
    const key = near ? `${this.checkoutPowered}:${this.switchCooldownMs <= 0}` : null;
    if (key !== this.promptKey) {
      this.promptKey = key;
      s.bus?.emit(EVENTS.WORLD_INTERACTION_CHANGED, near ? {
        label: 'Store breaker',
        actionLabel: this.checkoutPowered ? 'Power escalators' : 'Power Checkout',
        ready: this.switchCooldownMs <= 0,
      } : null);
    }
    if (this.checkoutPowered) return false;
    const exit = escalators.find(({ x, y }) => Math.hypot(s.player.x - x, s.player.y - y) <= ESCALATOR_RADIUS);
    if (!exit) return false;
    s.worldStreamer.enterPortal(exit.floorId, { routeChoice: true });
    return true;
  }

  renderCircuits() {
    if (!this.breakerLabel) return;
    const { breaker, escalators, junction, light } = this.layout;
    const near = this.isNearBreaker();
    const target = this.checkoutPowered ? 'CHECKOUT' : 'ESCALATORS';
    const other = this.checkoutPowered ? 'ESCALATORS' : 'CHECKOUT';
    const action = !near ? 'APPROACH BREAKER'
      : this.switchCooldownMs > 0 ? `READY IN ${Math.ceil(this.switchCooldownMs / 1000)}s`
        : `E / TAP → ${other}`;
    const label = `POWER → ${target}\n${action}`;
    if (label !== this.circuitLabel) {
      this.circuitLabel = label;
      this.breakerLabel.setText?.(label);
      this.escalatorLabels.forEach((sign, index) => {
        const exit = escalators[index];
        const order = getFixedWorkOrder(exit.floorId);
        const details = this.checkoutPowered ? ['POWER OFF'] : [exit.reward, order?.exitLabel];
        sign.setText?.([exit.sign, ...details].filter(Boolean).join('\n'));
        sign.setColor?.(this.checkoutPowered ? '#adafa4' : `#${exit.color.toString(16)}`);
      });
      if (this.breakerLabel.input) this.breakerLabel.input.enabled = near && this.switchCooldownMs === 0;
    }

    const segments = Math.floor(12 * (1 - this.switchCooldownMs / SWITCH_COOLDOWN_MS));
    const accent = this.checkoutPowered ? 0xffb800 : 0x88e8d1;
    const indicatorKey = `${near}:${accent}:${segments}`;
    if (indicatorKey === this.indicatorKey) return;
    this.indicatorKey = indicatorKey;
    const indicator = this.breakerIndicator;
    const left = breaker.x - BREAKER_PANEL_WIDTH / 2;
    const bottom = breaker.y - 16;
    indicator.clear();
    indicator.lineStyle(1, near ? accent : 0x62665c, 0.9);
    indicator.strokeRect(left, bottom - 46, BREAKER_PANEL_WIDTH, 46);
    for (let i = 0; i < 12; i += 1) {
      indicator.fillStyle(i < segments ? accent : 0x373c35, near ? 1 : 0.6);
      indicator.fillRect(left + 9 + i * 11, bottom - 7, 9, 2);
    }

    if (this.markersPowered === this.checkoutPowered && this.markersNear === near) return;
    this.markersPowered = this.checkoutPowered;
    this.markersNear = near;
    const g = this.floorMarkers;
    g.clear();
    g.lineStyle(2, near ? accent : 0x9b9e90, 0.85);
    g.strokeRect(breaker.x - 8, breaker.y - 8, 16, 16);
    if (this.checkoutPowered) {
      g.lineBetween(breaker.x, breaker.y, light.x, light.y);
    } else {
      this.drawRoute(g, breaker, junction);
    }
    for (const exit of escalators) {
      const { x, y, color } = exit;
      g.lineStyle(2, this.checkoutPowered ? 0x6b604e : color, 0.85);
      g.strokeRect(x - 16, y - 11, 32, 22);
      for (const tread of [-6, 0, 6]) g.lineBetween(x - 12, y + tread, x + 12, y + tread);
      if (!this.checkoutPowered) this.drawRoute(g, junction, exit);
    }
  }

  drawRoute(graphics, start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    for (let step = 20; step < length - 12; step += 22) {
      const x = start.x + dx * step / length;
      const y = start.y + dy * step / length;
      graphics.lineBetween(x - dx * 8 / length, y - dy * 8 / length, x, y);
    }
  }

  blocksSpawn(x, y, radius) {
    return Boolean(this.stalker) && overlaps(this.layout.approaches, x, y, radius);
  }

  reservesOpeningSpawn(x, y, radius) {
    return this.available && overlaps(this.layout.approaches, x, y, radius);
  }

  isContested() {
    const s = this.scene;
    if (s.activeBoss?.active && !s.activeBoss.isDead) return true;
    if (s.enemySystem.getLivingEnemies().some((enemy) =>
      enemy !== this.stalker && overlaps(this.layout.approaches, enemy.x, enemy.y, enemy.radius)
    )) return true;

    for (const group of [s.enemyProjectiles, s.bossProjectiles]) {
      if (group?.getChildren().some((shot) =>
        shot.active && overlaps(this.layout.approaches, shot.x, shot.y, Math.hypot(
          shot.body?.halfWidth ?? 6, shot.body?.halfHeight ?? 6
        ))
      )) return true;
    }
    return s.activeAcidPuddles.some((puddle) =>
      puddle.ttlMs > 0 && overlaps(this.layout.approaches, puddle.x, puddle.y, puddle.radius)
    );
  }

  update(deltaMs) {
    const s = this.scene;
    const { x, y } = s.player;
    if (this.stalker) {
      this.remainingMs -= deltaMs;
      this.checkActive();
      return;
    }
    if (!this.available) return;

    const { lane, mannequin, entryAxis, entryDirection } = this.layout;
    const previous = this.previousPosition;
    this.previousPosition = { x, y };
    if (!overlaps(lane, x, y)) return;
    this.available = false;
    const vertical = entryAxis === 'y';
    const edge = vertical ? lane.top : entryDirection > 0 ? lane.left : lane.right;
    const current = vertical ? y : x;
    if (!previous || (previous[entryAxis] - edge) * entryDirection >= 0) return;
    const t = (edge - previous[entryAxis]) / (current - previous[entryAxis]);
    const cross = vertical ? previous.x + (x - previous.x) * t : previous.y + (y - previous.y) * t;
    if (cross < (vertical ? lane.left : lane.top) || cross > (vertical ? lane.right : lane.bottom) ||
        this.isContested()) return;

    this.stalker = s.enemySystem.spawnEnemy(
      'weeping_mannequin', mannequin.x, mannequin.y,
      s.enemySystem.getDifficultyParams(), { staged: true }
    );
    this.remainingMs = WINDOW_MS;
    this.lit = false;
    this.hasCaptured = false;
    this.burstAvailable = false;
    this.burstRemaining = 0;
    this.darkMs = 0;
    this.poseMs = 0;
    if (this.stalker) this.updatePose(0, 180);
  }

  checkActive() {
    if (!this.stalker) return;
    const { x, y } = this.scene.player;
    if (!this.stalker.active || this.stalker.isDead || this.remainingMs <= 0 ||
        !overlaps(this.layout.lane, x, y) || this.isContested()) {
      this.finishStaging();
    }
  }

  updateStalker(deltaMs, underKnockback) {
    const s = this.scene;
    const enemy = this.stalker;
    const ceilingLit = this.isCeilingLit(enemy.x, enemy.y);
    if (ceilingLit && !this.ceilingCapture && !s.runState?.checkoutRewardClaimed) {
      this.ceilingCapture = true;
      s.bus?.emit(EVENTS.ALERT_TOAST, {
        id: 'checkout_capture', title: 'MANNEQUIN HELD',
        message: 'Power the escalator to claim your Checkout draft.', tone: 'info',
      });
    }
    const lit = s.lightingRenderer.isPointInAimedBeam(enemy.x, enemy.y) || ceilingLit;
    const stunned = enemy.blindTimerMs > 0;

    const wasPetrified = enemy.isPetrified;
    enemy.isPetrified = lit || stunned;
    if (!underKnockback) enemy.setVelocity(0, 0);
    if (lit) {
      this.holdInBeam();
      return;
    }

    this.lit = false;
    if (wasPetrified && !stunned && enemy.hitFlashTimerMs <= 0 && enemy.slowTimerMs <= 0) {
      clearSpriteTint(enemy);
    }
    if (stunned || underKnockback) {
      this.darkMs = 0;
      this.burstRemaining = 0;
      return;
    }

    let movementMs = deltaMs;
    if (this.burstAvailable) {
      const hesitationLeft = HESITATION_MS - this.darkMs;
      this.darkMs += deltaMs;
      if (this.darkMs >= HESITATION_MS) {
        this.burstAvailable = false;
        this.burstRemaining = TILE;
        movementMs -= hesitationLeft;
      }
    }
    if (this.burstRemaining > 0) {
      this.advance(movementMs);
    } else if (!this.hasCaptured) {
      this.updatePose(deltaMs, 180);
    }
  }

  holdInBeam() {
    const s = this.scene;
    const enemy = this.stalker;
    if (!this.lit) {
      this.burstAvailable = true;
      s.sfx.playMannequinFreeze(enemy.x, s.player.x, { throttle: false });
    }
    this.lit = true;
    this.hasCaptured = true;
    enemy.isPetrified = true;
    this.darkMs = 0;
    this.burstRemaining = 0;
    if (enemy.hitFlashTimerMs <= 0) {
      enemy.setTint(0xdbeafe);
      enemy.setTintMode(Phaser.TintModes.MULTIPLY);
    }
  }

  advance(deltaMs) {
    const s = this.scene;
    const enemy = this.stalker;
    const dx = s.player.x - enemy.x;
    const dy = s.player.y - enemy.y;
    const distance = Math.hypot(dx, dy);
    let budget = Math.min(
      this.burstRemaining,
      STALK_SPEED * deltaMs / 1000 * enemy.slowFactor,
      distance - STAND_OFF
    );
    if (budget <= 0) {
      if (distance <= STAND_OFF) this.burstRemaining = 0;
      return;
    }

    // Check the path in short steps so a long frame cannot cross a shelf corner.
    while (budget > 0) {
      const step = Math.min(budget, 4);
      const x = enemy.x + dx / distance * step;
      const y = enemy.y + dy / distance * step;
      if (!s.worldStreamer.isWalkableCircle(x, y, enemy.radius)) {
        this.burstRemaining = 0;
        return;
      }
      if (this.burstRemaining === TILE) s.sfx.playMannequinScrape(enemy.x, s.player.x);
      enemy.body.reset(x, y);
      this.burstRemaining -= step;
      budget -= step;
      if (s.lightingRenderer.isPointInAimedBeam(x, y) || this.isCeilingLit(x, y)) {
        this.holdInBeam();
        return;
      }
    }
    this.updatePose(deltaMs, 75);
  }

  updatePose(deltaMs, frameMs) {
    const enemy = this.stalker;
    this.poseMs += deltaMs;
    const texture = POSES[Math.floor(this.poseMs / frameMs) % POSES.length];
    if (enemy.texture.key !== texture) enemy.setTexture(texture);
    enemy.setFlipX(this.scene.player.x > enemy.x);
  }
}
