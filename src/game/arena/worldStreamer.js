import Phaser from 'phaser';
import {
  CHUNK_CONFIG,
  PORTAL_CONFIG,
  STORE_FLOORS,
  STORE_FLOOR_ORDER,
} from '../../config/catalog.js';
import { EVENTS } from '../../state/events.js';
import {
  chunkKey,
  deriveFloorSeed,
  findNearestOpenPoint,
  generateChunk,
  worldToChunk,
} from '../infiniteWorld.js';
import { hasRaycastLineOfSight } from '../raycastLight.js';
import {
  MAX_ACTIVE_CHESTS,
  SPAWN_PLAZA_CENTER,
  hexToInt,
} from './constants.js';

const CHEST_PICKUP_RADIUS = 34;
const PORTAL_CHEST_SEPARATION = PORTAL_CONFIG.interactRadius + CHEST_PICKUP_RADIUS + 4;

/**
 * Manages infinite 3x3 chunk streaming, shelf collision resolution, Store Floor Portals,
 * and Supply Chest spawning & collection for ArenaScene.
 */
export class WorldStreamer {
  /**
   * @param {import('../ArenaScene.js').ArenaScene} scene
   */
  constructor(scene) {
    this.scene = scene;
  }

  clearAllChunks() {
    const s = this.scene;
    for (const entry of s.loadedChunks.values()) {
      this.destroyChunkEntry(entry);
    }
    s.loadedChunks.clear();
    s._activeObstacles = [];
    s.obstaclesGroup?.refresh?.();
  }

  updateCheckoutDepth(leadX, leadY) {
    const s = this.scene;
    const shelf = s.loadedChunks.get(chunkKey(0, 0))?.raisedShelf;
    if (!shelf) return;
    const { cx, cy, face, top, width, height } = shelf;
    top.setPosition(cx - leadX * 0.12, cy - 4 - leadY * 0.12);
    const player = s.player;
    const nearFace = Math.abs(player.x - cx) < width / 2 + 20 &&
      Math.abs(player.y - (cy + height / 2)) < 24;
    face.setAlpha(nearFace ? 0.22 : s.checkoutEncounter.checkoutPowered ? 0.85 : 1);
  }

  destroyChunkEntry(entry) {
    if (!entry) return;
    const s = this.scene;
    entry.floorSprite?.destroy?.();
    for (const spr of entry.accentSprites || []) spr.destroy?.();
    for (const spr of entry.lightSprites || []) spr.destroy?.();
    for (const spr of entry.shadowRects || []) spr.destroy?.();
    entry.raisedShelf?.face.destroy();
    entry.raisedShelf?.top.destroy();
    for (const spr of entry.decorLabels || []) spr.destroy?.();
    for (const spr of entry.rackStripSprites || []) spr.destroy?.();
    for (const obs of entry.obstacleSprites || []) {
      if (typeof s.obstaclesGroup?.remove === 'function') {
        s.obstaclesGroup.remove(obs, true, true);
      } else {
        obs.destroy?.();
      }
    }
  }

  createChunkVisuals(chunk, deferLabels = false) {
    const s = this.scene;
    const floorCfg = STORE_FLOORS[s.floorId] || STORE_FLOORS.main_market;
    const floorTexKey = s.textures?.exists?.(`floor_${s.floorId}`)
      ? `floor_${s.floorId}`
      : 'floor_tile';

    const centerX = chunk.worldX + chunk.chunkPx / 2;
    const centerY = chunk.worldY + chunk.chunkPx / 2;
    const floorSprite = s.add
      .tileSprite(centerX, centerY, chunk.chunkPx, chunk.chunkPx, floorTexKey)
      .setDepth(0);

    const accentSprites = [];
    const stripeTint = hexToInt(floorCfg.aisleStripe, 0xdc2626);
    for (const accent of chunk.floorAccents || []) {
      const texKey =
        accent.type === 'caution_mat'
          ? 'accent_caution_mat'
          : accent.type === 'checkout_lane'
            ? 'accent_checkout_lane'
            : accent.type === 'wet_tile'
              ? 'accent_wet_tile'
              : accent.type === 'promo_mat'
                ? 'accent_promo_mat'
                : accent.type === 'queue_chevron'
                  ? 'accent_queue_chevron'
                  : 'accent_aisle_stripe';
      const dec = s.add.image(accent.worldX, accent.worldY, texKey).setDepth(1);
      if (accent.type === 'aisle_stripe') {
        dec.setTint(stripeTint);
        dec.setAlpha(0.55);
        if (accent.orientation === 'vertical') {
          dec.setRotation(Math.PI / 2);
        }
      } else if (accent.type === 'queue_chevron' && accent.orientation === 'horizontal') {
        dec.setRotation(Math.PI / 2);
        dec.setAlpha(0.75);
      } else {
        dec.setAlpha(0.78);
      }
      accentSprites.push(dec);
    }

    const lightSprites = [];
    for (const [lx, ly] of [
      [chunk.worldX + 160, chunk.worldY + 160],
      [chunk.worldX + 480, chunk.worldY + 160],
      [chunk.worldX + 160, chunk.worldY + 480],
      [chunk.worldX + 480, chunk.worldY + 480],
    ]) {
      const pool = s.add.image(lx, ly, 'fx_light').setDepth(2).setAlpha(0.05);
      const scale = 300 / (pool.width || 512);
      pool.setScale(scale);
      pool.setBlendMode?.(Phaser.BlendModes.ADD);
      lightSprites.push(pool);
    }

    const shadowRects = [];
    const obstacleSprites = [];
    const decorLabels = [];
    const pendingLabels = [];
    const rackLights = [];
    const rackStripSprites = [];

    let raisedShelf = null;
    let obsIdx = 0;
    for (const obs of chunk.obstacles) {
      const cx = obs.x + obs.width / 2;
      const cy = obs.y + obs.height / 2;

      if (typeof s.add.rectangle === 'function') {
        const shadow = s.add
          .rectangle(cx + 4, cy + 5, obs.width + 2, obs.height + 2, 0x0f172a, 0.16)
          .setDepth(5);
        shadowRects.push(shadow);
      }

      const rack = s.add
        .tileSprite(cx, cy, obs.width, obs.height, obs.textureKey || 'shelf_dry')
        .setDepth(6);
      s.obstaclesGroup.add(rack);
      rack.body?.updateFromGameObject?.();
      obstacleSprites.push(rack);
      const shelf = chunk.checkout?.shelf;
      if (shelf &&
          obs.col === shelf.col && obs.row === shelf.row && typeof s.add.rectangle === 'function') {
        const face = s.add.rectangle(cx, cy + obs.height / 2 - 3, obs.width, 12, 0x222c27).setDepth(7);
        const top = s.add.tileSprite(cx, cy - 4, obs.width - 2, obs.height - 9, obs.textureKey).setDepth(8);
        raisedShelf = { face, top, cx, cy, width: obs.width, height: obs.height };
      }


      const rackHash = Math.abs((chunk.cx * 31 + chunk.cy * 17 + obsIdx * 13) % 10);
      if (rackHash < 3) {
        const isCooler =
          s.floorId === 'cold_storage' ||
          obs.textureKey === 'shelf_frozen' ||
          obs.textureKey === 'shelf_seafood_ice' ||
          rackHash === 1;
        const isClearance =
          rackHash === 2 || obs.textureKey === 'shelf_endcap' || obs.textureKey === 'shelf_promo_bin';
        const rgb = isCooler
          ? [56, 189, 248]
          : isClearance
            ? [248, 113, 113]
            : [250, 204, 21];
        const hexColor = isCooler ? 0x38bdf8 : isClearance ? 0xf87171 : 0xfde047;
        const horizontal = obs.width >= obs.height;
        const stripW = horizontal ? Math.max(22, obs.width - 12) : 4;
        const stripH = horizontal ? 4 : Math.max(22, obs.height - 12);
        const stripX = horizontal ? cx : obs.x + (obsIdx % 2 === 0 ? 3 : obs.width - 3);
        const stripY = horizontal ? obs.y + (obsIdx % 2 === 0 ? 3 : obs.height - 3) : cy;

        if (typeof s.add.rectangle === 'function') {
          const strip = s.add
            .rectangle(stripX, stripY, stripW, stripH, hexColor, 0.58)
            .setDepth(7);
          rackStripSprites.push(strip);
        }

        rackLights.push({
          x: stripX,
          y: stripY,
          rgb,
          radius: 72 + (obsIdx % 3) * 10,
          phase: (chunk.cx * 2.1 + chunk.cy * 1.4 + obsIdx * 1.9) % (Math.PI * 2),
          erratic: rackHash === 0 || isClearance,
        });
      }
      obsIdx += 1;

      if (obs.wCols >= 2 && obs.hRows >= 2) {
        pendingLabels.push({ x: cx, y: cy, text: obs.department, shelf: true });
      }
    }

    if (chunk.zoneLabel) {
      pendingLabels.push({ x: centerX, y: centerY, text: chunk.zoneLabel, shelf: false });
    }
    if (!deferLabels) this.createDecorLabels({ decorLabels, pendingLabels }, pendingLabels.length);

    const accentRgb =
      s.floorId === 'cold_storage'
        ? [56, 189, 248]
        : s.floorId === 'stockroom'
          ? [245, 158, 11]
          : s.floorId === 'deli_bakery'
            ? [251, 113, 133]
            : s.floorId === 'wet_produce'
              ? [20, 184, 166]
              : s.floorId === 'checkout_concourse'
                ? [234, 179, 8]
                : [239, 68, 68];

    const useAccent = ((chunk.cx + chunk.cy) & 1) !== 0;
    const emergencyLights = [
      {
        x: chunk.worldX + (useAccent ? 38 : 320),
        y: chunk.worldY + (useAccent ? 320 : 38),
        rgb: useAccent ? accentRgb : [239, 68, 68],
        radius: 132,
        phase: (chunk.cx * 1.7 + chunk.cy * 2.3) % (Math.PI * 2),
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
      pendingLabels,
      rackStripSprites,
      raisedShelf,
      rackLights,
      emergencyLights,
    };
  }

  createDecorLabels(entry, limit) {
    const add = this.scene.add;
    let created = 0;
    while (entry.pendingLabels.length && created < limit) {
      const { x, y, text, shelf } = entry.pendingLabels.shift();
      const label = add.text?.(x, y, text, {
        fontFamily: 'system-ui, -apple-system, sans-serif',
        fontSize: shelf ? '9px' : '12px',
        fontStyle: 'bold',
        color: shelf ? '#f8fafc' : '#1e293b',
        ...(shelf ? { backgroundColor: 'rgba(15, 23, 42, 0.78)', padding: { x: 4, y: 2 } } : {}),
      });
      if (label) entry.decorLabels.push(label.setOrigin(0.5).setDepth(shelf ? 7 : 1.5).setAlpha(shelf ? 0.9 : 0.22));
      created += 1;
    }
    return created;
  }

  flushDecorLabels() {
    let remaining = 4;
    for (const entry of this.scene.loadedChunks.values()) {
      if (!entry.pendingLabels?.length) continue;
      remaining -= this.createDecorLabels(entry, remaining);
      if (remaining === 0) break;
    }
  }

  updateChunkStreaming(force = false) {
    const s = this.scene;
    const px = s.player?.x ?? SPAWN_PLAZA_CENTER.x;
    const py = s.player?.y ?? SPAWN_PLAZA_CENTER.y;
    const { cx: pcx, cy: pcy } = worldToChunk(px, py);

    if (!force && s.playerChunk.cx === pcx && s.playerChunk.cy === pcy && s.loadedChunks.size > 0) {
      this.flushDecorLabels();
      return false;
    }

    s.playerChunk = { cx: pcx, cy: pcy };
    const radius = CHUNK_CONFIG.activeRadius;
    let changed = false;

    for (const [key, entry] of [...s.loadedChunks.entries()]) {
      if (Math.abs(entry.cx - pcx) > radius || Math.abs(entry.cy - pcy) > radius) {
        this.destroyChunkEntry(entry);
        s.loadedChunks.delete(key);
        changed = true;
      }
    }

    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const cx = pcx + dx;
        const cy = pcy + dy;
        const key = chunkKey(cx, cy);
        if (s.loadedChunks.has(key)) continue;

        const chunk = generateChunk(s.floorSeed, s.floorId, cx, cy);
        const entry = this.createChunkVisuals(chunk, !force);
        s.loadedChunks.set(key, entry);
        changed = true;
      }
    }

    if (changed) {
      s._activeObstacles = [];
      for (const entry of s.loadedChunks.values()) {
        for (const obs of entry.chunk.obstacles) {
          s._activeObstacles.push(obs);
        }
      }
      s.obstaclesGroup?.refresh?.();
    }

    return changed;
  }

  rebuildWorldAtSpawn(floorId, floorNumber, seed) {
    const s = this.scene;
    this.clearAllChunks();
    s.floorId = STORE_FLOORS[floorId] ? floorId : 'main_market';
    s.floorNumber = Math.max(1, Number(floorNumber) || 1);
    s.floorSeed = seed ?? deriveFloorSeed(s.runSeed, s.floorNumber);
    s._resetPlayerToSpawn();
    this.updateChunkStreaming(true);
    s._syncCameraBackground();
  }

  hasLineOfSight(x1, y1, x2, y2) {
    return hasRaycastLineOfSight(x1, y1, x2, y2, this.scene._activeObstacles);
  }

  entityOverlapsAnyObstacle(entity, radius) {
    for (const obs of this.scene._activeObstacles) {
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

  isWalkableCircle(x, y, radius) {
    for (const obs of this.scene._activeObstacles) {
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

  resolveShelfOverlaps(entity, radius) {
    if (!entity?.active) return false;
    const s = this.scene;
    const obstacles = s._activeObstacles;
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
        s._onEnemyHitObstacle(entity);
      } else if (entity.isBoss && entity.attackStyle === 'slam_dash' && entity.aiState === 'charge') {
        s._onBossHitObstacle(entity);
      }
    }
    return adjusted;
  }

  countEnemyShelfOverlaps() {
    const s = this.scene;
    const obstacles = s._activeObstacles;
    if (obstacles.length === 0) return 0;

    let overlaps = 0;
    for (const enemy of s._getCombatTargets()) {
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

  // --- Store Floor Portals ---

  getNextFloorId(explicitFloorId) {
    if (explicitFloorId && STORE_FLOORS[explicitFloorId]) return explicitFloorId;
    const idx = STORE_FLOOR_ORDER.indexOf(this.scene.floorId);
    const nextIdx = idx >= 0 ? (idx + 1) % STORE_FLOOR_ORDER.length : 0;
    return STORE_FLOOR_ORDER[nextIdx];
  }

  despawnPortal(emitClear = false) {
    const s = this.scene;
    const hadPortal = Boolean(s.activePortal);
    if (s.activePortal) {
      s.activePortal.sprite?.destroy?.();
      s.activePortal.label?.destroy?.();
      s.activePortal = null;
    }
    s.portalGraphics?.clear?.();
    if (emitClear && hadPortal) {
      s.bus?.emit(EVENTS.PORTAL_SPAWNED, null);
    }
  }

  spawnPortal(targetFloorId, nearPoint = null) {
    const s = this.scene;
    this.despawnPortal();

    const nextFloorId = this.getNextFloorId(targetFloorId);
    const floorDef = STORE_FLOORS[nextFloorId] || STORE_FLOORS.main_market;
    const px = s.player?.x ?? SPAWN_PLAZA_CENTER.x;
    const py = s.player?.y ?? SPAWN_PLAZA_CENTER.y;

    let candX;
    let candY;
    if (nearPoint) {
      const angle = Math.atan2(nearPoint.y - py, nearPoint.x - px);
      const dist = Math.min(280, Math.max(190, Math.hypot(nearPoint.x - px, nearPoint.y - py)));
      candX = px + Math.cos(angle) * dist;
      candY = py + Math.sin(angle) * dist;
    } else {
      const angle = s.facingAngle + ((s.runRandom?.('placements') ?? Math.random()) - 0.5) * 1.4;
      const dist = 230 + (s.runRandom?.('placements') ?? Math.random()) * 65;
      candX = px + Math.cos(angle) * dist;
      candY = py + Math.sin(angle) * dist;
    }

    const options = {
      requireLoadedFloor: true,
      accept: (x, y) => Math.hypot(x - px, y - py) > PORTAL_CONFIG.interactRadius &&
        !s.supplyChests.some((chest) => chest.active &&
          Math.hypot(x - chest.x, y - chest.y) < PORTAL_CHEST_SEPARATION),
    };
    const openPt = findNearestOpenPoint(s.loadedChunks, candX, candY, 34, options) ??
      findNearestOpenPoint(s.loadedChunks, px, py, 34, options);
    if (!openPt) return null;
    const texKey = s.textures?.exists?.('portal_stairs') ? 'portal_stairs' : 'fx_circle';
    const sprite = s.add.image(openPt.x, openPt.y, texKey).setDepth(9);
    const scale = 60 / (sprite.width || 96);
    sprite.setScale(scale);

    const label = s.add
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

    s.activePortal = {
      floorId: floorDef.id,
      floorName: floorDef.name,
      floorCode: floorDef.code,
      x: openPt.x,
      y: openPt.y,
      sprite,
      label,
      remainingSec: PORTAL_CONFIG.lifetimeSec,
    };

    s.bus?.emit(EVENTS.PORTAL_SPAWNED, {
      floorId: floorDef.id,
      floorName: floorDef.name,
      x: openPt.x,
      y: openPt.y,
      remainingSec: PORTAL_CONFIG.lifetimeSec,
    });

    s.bus?.emit(EVENTS.ALERT_TOAST, {
      id: `portal_${floorDef.id}_${Math.floor(s.combatTimeElapsed)}`,
      title: `ESCALATOR OPEN: ${floorDef.code}`,
      message: `Enter portal for ${floorDef.name} (+$${PORTAL_CONFIG.arrivalBonusCredits}, +${PORTAL_CONFIG.healAmount} HP)`,
      tone: 'info',
    });

    return s.activePortal;
  }

  updatePortalLifecycle(dtSec, _deltaMs) {
    const s = this.scene;
    if (!s.activePortal) {
      s.portalTimerSec -= dtSec;
      if (s.portalTimerSec <= 0) {
        s.portalTimerSec = PORTAL_CONFIG.repeatSpawnSec;
        this.spawnPortal(this.getNextFloorId());
      }
      return;
    }

    s.activePortal.remainingSec -= dtSec;
    if (s.activePortal.remainingSec <= 0) {
      this.despawnPortal(true);
      return;
    }
    const dist = Math.hypot(
      (s.player?.x ?? 0) - s.activePortal.x,
      (s.player?.y ?? 0) - s.activePortal.y
    );

    if (dist <= PORTAL_CONFIG.interactRadius) {
      if (!s.departmentSystem?.offerRoutes(s.activePortal, PORTAL_CONFIG.interactRadius)) {
        this.enterPortal();
      }
    }
  }

  enterPortal(targetFloorId = this.scene.activePortal?.floorId, { routeChoice = false } = {}) {
    const s = this.scene;
    if (!targetFloorId) return;
    const floorDef = STORE_FLOORS[targetFloorId] || STORE_FLOORS.main_market;
    const nextFloorNumber = s.floorNumber + 1;
    const healAmount = routeChoice && floorDef.id === 'stockroom' ? 0 : PORTAL_CONFIG.healAmount;

    s._clearCombatEntities();

    s.floorId = floorDef.id;
    s.floorNumber = nextFloorNumber;
    s.floorSeed = deriveFloorSeed(s.runSeed, s.floorNumber);
    s.portalTimerSec = PORTAL_CONFIG.repeatSpawnSec;

    this.rebuildWorldAtSpawn(s.floorId, s.floorNumber, s.floorSeed);
    s.departmentSystem?.enter(s.floorId, { routeChoice });
    s._setCombatCamera();
    s.bgm.setMode('combat');

    s.playerStats.hp = Math.min(
      s.playerStats.maxHp,
      s.playerStats.hp + healAmount
    );

    s.sfx.playPortalWarp();
    if (!s.reducedCameraMotion?.matches) s.cameras?.main?.fadeIn?.(260, 12, 19, 23);
    s._spawnFloatingText(
      SPAWN_PLAZA_CENTER.x,
      SPAWN_PLAZA_CENTER.y - 28,
      `${floorDef.code} +$${PORTAL_CONFIG.arrivalBonusCredits}${healAmount ? ` +${healAmount}HP` : ''}`,
      '#38bdf8'
    );

    s.bus?.emit(EVENTS.FLOOR_CHANGED, {
      floorId: floorDef.id,
      floorName: floorDef.name,
      floorNumber: s.floorNumber,
      bonusCredits: PORTAL_CONFIG.arrivalBonusCredits,
      healAmount,
    });
    s.workOrderSystem?.enter();

    s.bus?.emit(EVENTS.LAYOUT_GENERATED, {
      seed: s.floorSeed,
      floorId: floorDef.id,
      floorName: floorDef.name,
      floorNumber: s.floorNumber,
      archetype: floorDef.id,
      signature: `${s.floorSeed}:${floorDef.id}:${s.floorNumber}`,
      loadedChunkCount: s.loadedChunks.size,
      obstacleCount: s._activeObstacles.length,
    });

    s._syncEerieLevel(true);
  }

  // --- Supply Chests ---

  ensureSupplyChestTexture() {
    const s = this.scene;
    if (s.textures?.exists?.('supply_chest')) return;
    if (typeof document === 'undefined' || !s.textures?.createCanvas) return;
    try {
      const tex = s.textures.createCanvas('supply_chest', 32, 26);
      const c = tex.getContext();
      c.fillStyle = '#18181b';
      c.fillRect(1, 2, 30, 22);
      c.fillStyle = '#d97706';
      c.fillRect(3, 4, 26, 18);
      c.fillStyle = '#facc15';
      c.fillRect(4, 5, 24, 7);
      c.fillStyle = '#18181b';
      c.fillRect(3, 12, 26, 2);
      c.fillStyle = '#ef4444';
      c.fillRect(12, 9, 8, 8);
      c.fillStyle = '#fef08a';
      c.fillRect(14, 11, 4, 4);
      c.fillStyle = '#fef3c7';
      c.fillRect(5, 6, 2, 2);
      c.fillRect(25, 6, 2, 2);
      c.fillRect(5, 18, 2, 2);
      c.fillRect(25, 18, 2, 2);
      tex.refresh();
    } catch {
      // Headless/mock safe
    }
  }

  findSupplyChestPoint(worldX, worldY) {
    const s = this.scene;
    const portal = s.activePortal;
    const options = {
      requireLoadedFloor: true,
      accept: (x, y) => !portal || Math.hypot(x - portal.x, y - portal.y) >= PORTAL_CHEST_SEPARATION,
    };
    return findNearestOpenPoint(s.loadedChunks, worldX, worldY, 20, options) ??
      findNearestOpenPoint(s.loadedChunks, s.player?.x, s.player?.y, 20, options);
  }

  spawnSupplyChest(worldX, worldY, isJackpot = false) {
    const s = this.scene;
    if (!isJackpot && s.supplyChests.length >= MAX_ACTIVE_CHESTS) return null;
    const openPt = this.findSupplyChestPoint(worldX, worldY);
    if (!openPt) return null;
    this.ensureSupplyChestTexture();
    const key = s.textures?.exists?.('supply_chest') ? 'supply_chest' : 'fx_circle';
    const ringColor = isJackpot ? 0xfacc15 : 0xf59e0b;
    let ring = null;
    if (typeof s.add.circle === 'function') {
      ring = s.add
        .circle(openPt.x, openPt.y, isJackpot ? 20 : 16, ringColor, 0.2)
        .setStrokeStyle(2, ringColor, 0.85)
        .setDepth(9);
    }

    const sprite = s.add.image(openPt.x, openPt.y, key).setDepth(11);
    sprite.setScale(isJackpot ? 1.15 : 0.96);

    const chest = {
      x: openPt.x,
      y: openPt.y,
      baseY: openPt.y,
      isJackpot: Boolean(isJackpot),
      active: true,
      phase: Math.random() * Math.PI * 2,
      ttlSec: isJackpot ? 95 : 65,
      sprite,
      ring,
    };
    s.supplyChests.push(chest);
    s._spawnSparks(openPt.x, openPt.y, 0xfacc15, 8);
    s._addLightFlash(openPt.x, openPt.y, 110, 200);
    return chest;
  }

  updateSupplyChests(dtSec, deltaMs) {
    const s = this.scene;
    s.chestSpawnTimerSec -= dtSec;
    if (s.chestSpawnTimerSec <= 0) {
      s.chestSpawnTimerSec = 26;
      if (s.supplyChests.length < MAX_ACTIVE_CHESTS && s.player) {
        const angle = (s.runRandom?.('placements') ?? Math.random()) * Math.PI * 2;
        const dist = 220 + (s.runRandom?.('placements') ?? Math.random()) * 190;
        const cx = s.player.x + Math.cos(angle) * dist;
        const cy = s.player.y + Math.sin(angle) * dist;
        const isJackpot = (s.runRandom?.('loot') ?? Math.random()) < 0.35;
        const chest = this.spawnSupplyChest(cx, cy, isJackpot);
        if (chest) s.bus?.emit(EVENTS.ALERT_TOAST, {
          title: 'SUPPLY DROP',
          message: isJackpot
            ? 'JACKPOT SUPPLY CHEST spotted nearby — check your Aisle Radar!'
            : 'Clearance Supply Chest dropped in a dark aisle!',
          tone: 'info',
        });
      }
    }

    if (!s.player || s.supplyChests.length === 0) return;
    const px = s.player.x;
    const py = s.player.y;

    for (let i = s.supplyChests.length - 1; i >= 0; i -= 1) {
      const chest = s.supplyChests[i];
      if (!chest.active) {
        s.supplyChests.splice(i, 1);
        continue;
      }

      chest.ttlSec -= dtSec;
      chest.phase += deltaMs * 0.0045;

      const bob = Math.sin(chest.phase) * 2.5;
      chest.sprite?.setPosition?.(chest.x, chest.baseY + bob);
      if (chest.ring) {
        const pulse = 0.92 + Math.sin(chest.phase * 1.4) * 0.14;
        chest.ring.setScale(pulse);
      }

      if (chest.ttlSec <= 0) {
        chest.active = false;
        chest.sprite?.destroy?.();
        chest.ring?.destroy?.();
        s.supplyChests.splice(i, 1);
        continue;
      }

      if (Math.hypot(px - chest.x, py - chest.y) <= CHEST_PICKUP_RADIUS) {
        this.collectSupplyChest(chest);
        s.supplyChests.splice(i, 1);
      }
    }
  }

  collectSupplyChest(chest) {
    const s = this.scene;
    chest.active = false;
    const { x, y, isJackpot } = chest;
    chest.sprite?.destroy?.();
    chest.ring?.destroy?.();

    s.sfx.playChestOpen(isJackpot);
    s._spawnSparks(x, y, 0xfacc15, isJackpot ? 16 : 11);
    s._spawnFlare(x, y, 0xfde047, isJackpot ? 78 : 56);
    s._addLightFlash(x, y, 150, 260);
    s.activeRingCues.push({
      x,
      y,
      radius: 18,
      maxGrow: 44,
      color: 0xfacc15,
      lineWidth: 3,
      ttlMs: 320,
      maxTtlMs: 320,
    });

    if (isJackpot) {
      s._spawnFloatingText(x, y - 20, 'JACKPOT CHEST! +$25 · +25HP', '#fde047');
      s.runState?.collectChest?.({
        credits: 25,
        heal: 25,
        openDraft: true,
        title: 'SUPPLY CHEST JACKPOT!',
      });
    } else {
      s._spawnFloatingText(x, y - 20, '+$32 · +22HP · +18XP', '#a3e635');
      s.runState?.collectChest?.({
        credits: 32,
        heal: 22,
        xp: 18,
        openDraft: false,
      });
      s.bus?.emit(EVENTS.ALERT_TOAST, {
        title: 'SUPPLY CHEST',
        message: 'Recovered +32 cr, +22 HP & +18 XP from clearance crate!',
        tone: 'info',
      });
    }
    s.bus?.emit(EVENTS.CHEST_OPENED, { x, y, isJackpot });
  }
}
