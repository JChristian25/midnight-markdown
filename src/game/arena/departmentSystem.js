import { DRAFT_CONFIG, PLAYER_BASE_STATS, PORTAL_CONFIG } from '../../config/catalog.js';
import { EVENTS } from '../../state/events.js';
import { getFixedWorkOrder } from '../../state/workOrders.js';

const stocktake = getFixedWorkOrder('cold_storage');
const clearance = getFixedWorkOrder('stockroom');
const ROUTES = [
  { floorId: 'cold_storage', title: 'Cold Storage', description: `Heal ${PORTAL_CONFIG.healAmount} HP on arrival. ${stocktake.title} · ${stocktake.rewardLabel}.` },
  { floorId: 'stockroom', title: 'Bulk Stockroom', description: `Guarded supply chest on arrival. ${clearance.title} · ${clearance.rewardLabel}.` },
];

// The origin cross-aisles are clear on every seed. Each fixture can be bypassed via the outer boulevard.
const FIXTURE = { x: 320, y: 240 };
const ZONE = { x: 320, y: 155, radius: 52 };
const SHUTTER = { x: 278, y: 178, width: 84, height: 18, textureKey: 'shelf_pallet' };
const FIXTURE_RADIUS = 50;

const DEPARTMENTS = {
  cold_storage: { label: 'Frosted aisle', actionLabel: 'Defrost', after: 'Defroster online', color: 0x7dd3fc },
  stockroom: { label: 'Receiving shutter', actionLabel: 'Close shutter', after: 'Receiving shutter closed', color: 0xfbbf24 },
  deli_bakery: { label: 'Hot deli steam', actionLabel: 'Vent steam', after: 'Steam vented · +15 cr', color: 0xfb923c },
  wet_produce: { label: 'Slippery wet aisle', actionLabel: 'Open drain', after: 'Drain open · aisle clear', color: 0x5eead4 },
  checkout_concourse: { label: 'Returns register', actionLabel: `Unlock jackpot · ${DRAFT_CONFIG.returnsCacheCost} cr`, after: 'Returns cache released', color: 0xfde047 },
};

export class DepartmentSystem {
  constructor(scene) {
    this.scene = scene;
    this.config = null;
    this.route = null;
  }

  clear() {
    this.clearRoute();
    this.label?.destroy();
    this.zone?.destroy();
    this.removeShutter();
    this.config = this.label = this.zone = null;
    this.used = this.near = false;
    this.steamTickMs = this.lureRemainingMs = 0;
  }

  offerRoutes(portal, radius) {
    const s = this.scene;
    if (s.floorNumber !== 1 || s.floorId !== 'main_market' ||
        s.runState?.phase !== 'combat' || portal.floorId !== 'cold_storage') return false;
    if (!this.route) {
      this.route = { radius, portal };
      s.bus?.emit(EVENTS.FLOOR_ROUTE_OFFERED, { choices: ROUTES });
    }
    return true;
  }

  clearRoute() {
    if (!this.route) return;
    this.route = null;
    this.scene.bus?.emit(EVENTS.FLOOR_ROUTE_OFFERED, null);
  }

  isRouteReachable() {
    const s = this.scene;
    const route = this.route;
    return route && s.floorNumber === 1 && s.floorId === 'main_market' &&
      route.portal === s.activePortal && route.portal.remainingSec > 0 &&
      Math.hypot(s.player.x - route.portal.x, s.player.y - route.portal.y) <= route.radius;
  }

  chooseRoute(floorId) {
    const s = this.scene;
    if (s.runState?.phase !== 'combat' || !this.isRouteReachable() || !ROUTES.some((route) => route.floorId === floorId)) return false;
    this.clearRoute();
    s.worldStreamer.enterPortal(floorId, { routeChoice: true });
    return true;
  }

  enter(floorId, { routeChoice = false } = {}) {
    this.config = DEPARTMENTS[floorId] || null;
    if (!this.config) return;
    const s = this.scene;
    const { color, label } = this.config;
    this.label = s.add.text(FIXTURE.x, FIXTURE.y, label.toUpperCase(), {
      fontFamily: 'IBM Plex Mono, monospace', fontSize: '13px', color: '#f5f4eb',
      backgroundColor: '#0b0c0a', padding: { x: 7, y: 4 },
    }).setOrigin(0.5).setDepth(21);
    this.label.setInteractive?.({ useHandCursor: true });
    this.label.on?.('pointerdown', () => this.interact());
    this.zone = s.add.circle?.(ZONE.x, ZONE.y, ZONE.radius, color, 0.17)?.setDepth(4);
    this.zone?.setStrokeStyle?.(2, color, 0.65);
    if (floorId === 'stockroom' && routeChoice) {
      s._spawnSupplyChest(320, 125);
      s.enemySystem.spawnEnemy('pallet_hauler', 320, 98, s.enemySystem.getDifficultyParams());
    }
  }

  clearFixturePrompt() {
    if (!this.near) return;
    this.near = false;
    this.scene.bus?.emit(EVENTS.WORLD_INTERACTION_CHANGED, null);
  }

  update(deltaMs) {
    if (this.route && !this.isRouteReachable()) this.clearRoute();
    if (!this.config) return;
    const s = this.scene;
    if (!this.used) {
      const near = Math.hypot(s.player.x - FIXTURE.x, s.player.y - FIXTURE.y) <= FIXTURE_RADIUS;
      const ready = s.floorId !== 'checkout_concourse' || s.runState?.credits >= DRAFT_CONFIG.returnsCacheCost;
      if (near && (!this.near || ready !== this.ready)) {
        s.bus?.emit(EVENTS.WORLD_INTERACTION_CHANGED, { label: this.config.label, actionLabel: this.config.actionLabel, ready });
      } else if (!near) {
        this.clearFixturePrompt();
      }
      this.near = near;
      this.ready = ready;
    }
    this.lureRemainingMs = Math.max(0, this.lureRemainingMs - deltaMs);
    if (!this.used && s.floorId === 'deli_bakery' && this.inZone(s.player)) {
      this.steamTickMs -= deltaMs;
      if (this.steamTickMs <= 0 && s.invulnTimerMs <= 0) {
        this.steamTickMs = 1000;
        s._applyPlayerDamage(4, 'department_steam', 'Hot Deli steam');
      }
    } else {
      this.steamTickMs = 350;
    }
  }

  inZone(entity) {
    return Math.hypot(entity.x - ZONE.x, entity.y - ZONE.y) <= ZONE.radius;
  }

  speedMultiplier(entity, enemy = false) {
    if (!this.config || this.used || !this.inZone(entity)) return 1;
    if (this.scene.floorId === 'wet_produce') return enemy ? 0.52 : 0.75;
    if (this.scene.floorId === 'cold_storage' && !enemy) return 0.55;
    return 1;
  }

  lureTarget(enemy) {
    return this.lureRemainingMs > 0 && Math.hypot(enemy.x - ZONE.x, enemy.y - ZONE.y) <= 440 ? ZONE : null;
  }

  interact() {
    const s = this.scene;
    if (!this.config || this.used || !s.combatActive || s.isPaused || s.runState?.phase !== 'combat' ||
        Math.hypot(s.player.x - FIXTURE.x, s.player.y - FIXTURE.y) > FIXTURE_RADIUS) return false;
    if (s.floorId === 'checkout_concourse' && !s.runState.openReturnsCache()) return false;
    this.used = true;
    this.clearFixturePrompt();
    this.label?.setText?.(this.config.after.toUpperCase());
    this.zone?.setVisible?.(false);
    s.sfx.playFlashlightClick();
    if (s.floorId === 'cold_storage') this.lureRemainingMs = 3400;
    if (s.floorId === 'stockroom') this.closeShutter();
    if (s.floorId === 'deli_bakery') s.runState.collectChest({ credits: 15 });
    s.bus?.emit(EVENTS.ALERT_TOAST, {
      id: `department_${s.floorId}`, title: this.config.after,
      message: s.floorId === 'cold_storage' ? 'The compressor draws nearby stock toward the cleared aisle.' : '',
      tone: 'info',
    });
    return true;
  }

  closeShutter() {
    const s = this.scene;
    const { x, y, width, height, textureKey } = SHUTTER;
    this.shutter = s.add.tileSprite(x + width / 2, y + height / 2, width, height, textureKey).setDepth(7);
    s.obstaclesGroup.add(this.shutter);
    this.shutter.body?.updateFromGameObject?.();
    this.syncShutterObstacle();
    s._resolveShelfOverlaps(s.player, PLAYER_BASE_STATS.radius);
    for (const enemy of s._getLivingEnemies()) s._resolveShelfOverlaps(enemy, enemy.radius);
  }

  syncShutterObstacle() {
    const s = this.scene;
    if (this.shutter && !s._activeObstacles.includes(SHUTTER)) {
      s._activeObstacles = [...s._activeObstacles, SHUTTER];
    }
  }

  removeShutter() {
    if (!this.shutter) return;
    const s = this.scene;
    s.obstaclesGroup?.remove?.(this.shutter);
    this.shutter.destroy();
    this.shutter = null;
    s._activeObstacles = s._activeObstacles.filter((obstacle) => obstacle !== SHUTTER);
  }
}
