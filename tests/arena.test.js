import { RunState } from '../src/state/runState.js';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

const mockedPhaserState = vi.hoisted(() => {
  const GameConfigs = [];
  class MockGraphics {
    setDepth() { return this; }
    clear() { return this; }
    fillStyle() { return this; }
    lineStyle() { return this; }
    fillRect() { return this; }
    strokeRect() { return this; }
    fillRoundedRect() { return this; }
    strokeRoundedRect() { return this; }
    fillCircle() { return this; }
    strokeCircle() { return this; }
    fillEllipse() { return this; }
    fillTriangle() { return this; }
    beginPath() { return this; }
    moveTo() { return this; }
    lineTo() { return this; }
    lineBetween() { return this; }
    arc() { return this; }
    strokePath() { return this; }
    generateTexture() { return this; }
    destroy() {}
  }

  class MockGameObject {
    constructor(x = 0, y = 0, key = '') {
      this.x = x;
      this.y = y;
      this.texture = { key };
      this.width =
        key === 'clerk_gun' || key === 'clerk_rapid'
          ? 49
          : key === 'clerk_cart'
            ? 35
            : key.startsWith('boss_')
              ? 128
              : 96;
      this.height = key.startsWith('clerk_') ? 43 : key.startsWith('boss_') ? 128 : 96;
      this.scaleX = 1;
      this.scaleY = 1;
      this.originX = 0.5;
      this.originY = 0.5;
      this.displayOriginX = this.width * 0.5;
      this.displayOriginY = this.height * 0.5;
      this.rotation = 0;
      this.alpha = 1;
      this.visible = true;
      this.active = true;
      this.flipX = false;
      this.tintTopLeft = 0xffffff;
      this.tintMode = 0;
      this.body = {
        velocity: { x: 0, y: 0 },
        offset: { x: 0, y: 0 },
        position: { x, y, set(nx, ny) { this.x = nx; this.y = ny; }, copy(p) { this.x = p.x; this.y = p.y; } },
        prev: { x, y, copy(p) { this.x = p.x; this.y = p.y; } },
        prevFrame: { x, y, copy(p) { this.x = p.x; this.y = p.y; } },
        autoFrame: { x, y, copy(p) { this.x = p.x; this.y = p.y; } },
        blocked: { left: false, right: false, up: false, down: false },
        isCircle: false,
        radius: 0,
        width: this.width,
        height: this.height,
        halfWidth: this.width / 2,
        halfHeight: this.height / 2,
        setCircle: vi.fn((r, ox = 0, oy = 0) => {
          this.body.isCircle = true;
          this.body.radius = r;
          this.body.offset.x = ox;
          this.body.offset.y = oy;
          this.body.width = r * 2 * this.scaleX;
          this.body.height = r * 2 * this.scaleY;
          this.body.halfWidth = Math.floor(this.body.width / 2);
          this.body.halfHeight = Math.floor(this.body.height / 2);
        }),
        setSize: vi.fn(),
        updateFromGameObject: vi.fn(() => {
          this.body.width = (this.body.isCircle ? this.body.radius * 2 : this.width) * this.scaleX;
          this.body.height = (this.body.isCircle ? this.body.radius * 2 : this.height) * this.scaleY;
          this.body.halfWidth = Math.floor(this.body.width / 2);
          this.body.halfHeight = Math.floor(this.body.height / 2);
        }),
        reset: vi.fn((nx, ny) => {
          this.x = nx;
          this.y = ny;
          this.body.velocity.x = 0;
          this.body.velocity.y = 0;
        }),
        updateCenter: vi.fn(),
      };
    }

    setDepth() { return this; }
    setPosition(x, y) { this.x = x; this.y = y; return this; }
    setText(text) { this.text = text; return this; }
    setVelocity(vx = 0, vy = 0) {
      this.body.velocity.x = vx;
      this.body.velocity.y = vy;
      return this;
    }
    setScale(sx, sy = sx) { this.scaleX = sx; this.scaleY = sy; return this; }
    setDisplaySize(w, h) {
      this.scaleX = w / (this.width || 1);
      this.scaleY = h / (this.height || 1);
      return this;
    }
    setOrigin(ox, oy = ox) {
      this.originX = ox;
      this.originY = oy;
      this.displayOriginX = ox * this.width;
      this.displayOriginY = oy * this.height;
      return this;
    }
    setTexture(key) {
      this.texture = { key };
      this.width =
        key === 'clerk_gun' || key === 'clerk_rapid'
          ? 49
          : key === 'clerk_cart'
            ? 35
            : key.startsWith('boss_')
              ? 128
              : 96;
      this.height = key.startsWith('clerk_') ? 43 : key.startsWith('boss_') ? 128 : 96;
      this.displayOriginX = this.originX * this.width;
      this.displayOriginY = this.originY * this.height;
      return this;
    }
    setRotation(r) { this.rotation = r; return this; }
    setAlpha(a) { this.alpha = a; return this; }
    setVisible(v) { this.visible = v; return this; }
    setFlipX(f) { this.flipX = f; return this; }
    setTint(c) { this.tintTopLeft = c; return this; }
    setTintMode(m) { this.tintMode = m; return this; }
    clearTint() { this.tintTopLeft = 0xffffff; return this; }
    setBlendMode() { return this; }
    setScrollFactor() { return this; }
    setCollideWorldBounds() { return this; }
    destroy() { this.active = false; }
  }

  class MockGroup {
    constructor() {
      this.children = [];
      this.refresh = vi.fn();
    }
    add(child) {
      if (!this.children.includes(child)) this.children.push(child);
      return child;
    }
    remove(child, _removeFromScene, destroyChild) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) this.children.splice(idx, 1);
      if (destroyChild && child?.destroy) child.destroy();
    }
    getChildren() { return this.children; }
    getLength() { return this.children.length; }
    clear(_removeFromScene, destroyChildren) {
      if (destroyChildren) {
        for (const c of this.children) c?.destroy?.();
      }
      this.children = [];
    }
  }

  class MockScene {
    constructor(config) {
      this.sceneConfig = config;
      this._texMap = new Map();
      this._audioMap = new Map();
      this._loadedAudio = [];
      this._loadedImages = [];
      this.events = { once: vi.fn(), on: vi.fn(), off: vi.fn() };
      this.registry = {
        _map: new Map(),
        set(k, v) { this._map.set(k, v); },
        get(k) { return this._map.get(k); },
      };
      this.textures = {
        exists: (k) => this._texMap.has(k),
        get: (k) => this._texMap.get(k) || { source: [{ isCanvas: false }] },
      };
      this.cache = {
        audio: {
          exists: (k) => this._audioMap.has(k),
          getKeys: () => [...this._audioMap.keys()],
        },
      };
      this.load = {
        audio: (key, url) => {
          this._loadedAudio.push({ key, url });
          this._audioMap.set(key, true);
        },
        image: (key, url) => {
          this._loadedImages.push({ key, url });
          this._texMap.set(key, { source: [{ isCanvas: false }] });
        },
      };
      this.make = {
        graphics: () => {
          const g = new MockGraphics();
          g.generateTexture = (key) => {
            this._texMap.set(key, { source: [{ isCanvas: true }] });
          };
          return g;
        },
      };
      this.sound = {
        mute: false,
        locked: false,
        play: vi.fn(() => true),
        once: vi.fn(),
        off: vi.fn(),
      };
      this.add = {
        tileSprite: (x, y, _w, _h, key) => new MockGameObject(x, y, key),
        image: (x, y, key) => new MockGameObject(x, y, key),
        rectangle: (x, y) => new MockGameObject(x, y, 'rect'),
        text: (x, y) => new MockGameObject(x, y, 'text'),
        graphics: () => new MockGraphics(),
      };
      this.physics = {
        world: { setBounds: vi.fn(), pause: vi.fn(), resume: vi.fn() },
        add: {
          staticGroup: () => new MockGroup(),
          group: () => new MockGroup(),
          sprite: (x, y, key) => new MockGameObject(x, y, key),
          collider: vi.fn(),
          overlap: vi.fn(),
        },
      };
      this.input = {
        keyboard: {
          addKeys: (spec = {}) => {
            const keys = {};
            for (const name of Object.keys(spec)) {
              keys[name] = { isDown: false };
            }
            return keys;
          },
          resetKeys: vi.fn(),
        },
      };
      this.scale = { on: vi.fn(), off: vi.fn() };
      this.cameras = {
        resize: vi.fn((w, h) => {
          this.cameras.main.width = w;
          this.cameras.main.height = h;
        }),
        main: {
          width: 1120,
          height: 720,
          zoom: 1,
          scrollX: 0,
          scrollY: 0,
          shake: vi.fn(),
          flash: vi.fn(),
          setBackgroundColor: vi.fn(),
          setBounds: vi.fn(),
          centerOn: vi.fn((cx, cy) => {
            this.cameras.main.scrollX = cx - 560;
            this.cameras.main.scrollY = cy - 360;
          }),
          setZoom: vi.fn((z) => {
            this.cameras.main.zoom = z;
          }),
          zoomTo: vi.fn((z) => {
            this.cameras.main.zoom = z;
          }),
          startFollow: vi.fn(),
          stopFollow: vi.fn(),
        },
      };
    }
  }

  class MockGame {
    constructor(config) {
      GameConfigs.push(config);
      this.config = config;
      this.registry = {
        _map: new Map(),
        set(k, v) { this._map.set(k, v); },
        get(k) { return this._map.get(k); },
      };
      config.callbacks?.preBoot?.(this);
      this.scene = {
        getScene: () => config.scene?.[0] || null,
      };
    }
  }

  return { GameConfigs, MockScene, MockGame };
});

vi.mock('phaser', () => ({
  default: {
    VERSION: '4.2.1',
    AUTO: 0,
    Scale: { FIT: 3, EXPAND: 6, CENTER_BOTH: 1 },
    TintModes: { MULTIPLY: 0, FILL: 1 },
    BlendModes: { NORMAL: 0, ADD: 1 },
    Scenes: { Events: { SHUTDOWN: 'shutdown', DESTROY: 'destroy', POST_UPDATE: 'postupdate' } },
    Input: { Keyboard: { KeyCodes: { UP: 38, DOWN: 40, LEFT: 37, RIGHT: 39, W: 87, A: 65, S: 83, D: 68 } } },
    Math: {
      DegToRad: (d) => (d * Math.PI) / 180,
      Angle: { Wrap: (a) => a, RotateTo: (_cur, target) => target },
    },
    Scene: mockedPhaserState.MockScene,
    Game: mockedPhaserState.MockGame,
  },
}));

import {
  CAMERA_CONFIG,
  COMBO_CONFIG,
  DRAFT_CONFIG,
  ENEMIES,
  HUD_ICONS,
  INTRO_CONFIG,
  PORTAL_CONFIG,
  SKILL_SPRITES,
  STORE_FLOORS,
  STORE_FLOOR_ORDER,
} from '../src/config/catalog.js';
import { ArenaScene } from '../src/game/ArenaScene.js';
import { createGame } from '../src/game/createGame.js';
import {
  CHUNK_CONFIG,
  chunkKey,
  deriveFloorSeed,
  findNearestOpenPoint,
  generateChunk,
  validateChunk,
  worldToChunk,
} from '../src/game/infiniteWorld.js';
import {
  ARCHETYPES,
  createRng,
  generateSupermarketLayout,
  getDifficultyParams,
  validateLayout,
} from '../src/game/layoutGenerator.js';
import { SfxManager } from '../src/game/sfx.js';
import {
  hasRaycastLineOfSight,
  isPointIlluminatedByCone,
} from '../src/game/raycastLight.js';
import { ensureTextures } from '../src/game/textures.js';
import { EVENTS, EventBus } from '../src/state/events.js';
import { WORK_ORDER_BOARD, getWorkOrderMarker } from '../src/state/workOrders.js';

describe('infiniteWorld chunk streaming & validation', () => {
  it('maps positive and negative world coordinates to deterministic chunks and keys', () => {
    expect(CHUNK_CONFIG).toEqual({
      tileSize: 40,
      tilesPerChunk: 16,
      chunkPx: 640,
      activeRadius: 1,
    });
    expect(worldToChunk(320, 320)).toEqual({ cx: 0, cy: 0 });
    expect(worldToChunk(640, 0)).toEqual({ cx: 1, cy: 0 });
    expect(worldToChunk(-1, -1)).toEqual({ cx: -1, cy: -1 });
    expect(worldToChunk(-640, 639)).toEqual({ cx: -1, cy: 0 });
    expect(chunkKey(-2, 3)).toBe('-2,3');
  });

  it('generates deterministic, pinch-free 16x16 supermarket chunks across all 6 store floors with architectural zone blueprints', () => {
    const first = generateChunk(9999, 'main_market', 2, -1);
    const repeat = generateChunk(9999, 'main_market', 2, -1);
    expect(first).toEqual(repeat);
    expect(STORE_FLOOR_ORDER).toHaveLength(6);

    const seenFixtures = new Set();
    const seenZones = new Set();

    for (const floorId of STORE_FLOOR_ORDER) {
      for (let cy = -2; cy <= 2; cy += 1) {
        for (let cx = -2; cx <= 2; cx += 1) {
          const chunk = generateChunk(4242, floorId, cx, cy);
          const check = validateChunk(chunk);
          expect(
            check.valid,
            `Chunk (${cx},${cy}) on ${floorId} failed: ${check.errors.join('; ')}`
          ).toBe(true);
          expect(chunk.grid).toHaveLength(16);
          expect(chunk.zoneType).toBeTruthy();
          expect(chunk.zoneLabel).toBeTruthy();
          seenZones.add(chunk.zoneType);

          // Verify outer 2-tile borders + central 2-tile cross-aisles are always floor
          for (let i = 0; i < 16; i += 1) {
            expect(chunk.grid[0][i]).toBe('floor');
            expect(chunk.grid[1][i]).toBe('floor');
            expect(chunk.grid[14][i]).toBe('floor');
            expect(chunk.grid[15][i]).toBe('floor');
            expect(chunk.grid[7][i]).toBe('floor');
            expect(chunk.grid[8][i]).toBe('floor');
            expect(chunk.grid[i][0]).toBe('floor');
            expect(chunk.grid[i][1]).toBe('floor');
            expect(chunk.grid[i][14]).toBe('floor');
            expect(chunk.grid[i][15]).toBe('floor');
            expect(chunk.grid[i][7]).toBe('floor');
            expect(chunk.grid[i][8]).toBe('floor');
          }

          if (cx === 0 && cy === 0) {
            for (let ty = 6; ty <= 9; ty += 1) {
              for (let tx = 6; tx <= 9; tx += 1) {
                expect(chunk.grid[ty][tx]).toBe('floor');
              }
            }
          }

          for (const obs of chunk.obstacles) {
            seenFixtures.add(obs.textureKey);
          }
        }
      }
    }

    for (const expectedZone of [
      'grocery_aisles',
      'checkout_bank',
      'fresh_market_plaza',
      'deli_bakery_court',
      'freezer_corridor',
      'wholesale_bay',
      'promo_atrium',
    ]) {
      expect(seenZones.has(expectedZone), `Missing zone blueprint: ${expectedZone}`).toBe(true);
    }

    for (const expectedFixture of [
      'shelf_dry',
      'shelf_snacks',
      'shelf_beverages',
      'shelf_frozen',
      'shelf_clearance',
      'shelf_produce',
      'shelf_checkout',
      'shelf_pallet',
      'shelf_endcap',
      'shelf_deli_counter',
      'shelf_seafood_ice',
      'shelf_promo_bin',
      'shelf_register_booth',
    ]) {
      expect(seenFixtures.has(expectedFixture), `Missing fixture: ${expectedFixture}`).toBe(true);
    }
  });

  it('finds unobstructed points inside loaded chunks via findNearestOpenPoint', () => {
    const chunksMap = new Map();
    const c00 = generateChunk(1234, 'main_market', 0, 0);
    chunksMap.set(c00.key, c00);

    // Spawn plaza center (320, 320) is open
    expect(findNearestOpenPoint(chunksMap, 320, 320, 20)).toEqual({ x: 320, y: 320 });

    // Point centered inside an obstacle resolves outside that obstacle
    const obs = c00.obstacles[0];
    const resolved = findNearestOpenPoint(
      chunksMap,
      obs.x + obs.width / 2,
      obs.y + obs.height / 2,
      20
    );
    const cx = Math.max(obs.x, Math.min(resolved.x, obs.x + obs.width));
    const cy = Math.max(obs.y, Math.min(resolved.y, obs.y + obs.height));
    expect(Math.hypot(resolved.x - cx, resolved.y - cy)).toBeGreaterThanOrEqual(19.5);
  });

  it('validates floor geometry across a bounded seed sweep at chunk seams', () => {
    const seeds = [0, 1, 2, 17, 42, 256, 9999, 0x7fffffff, 'aisle-alpha', 'aisle-beta'];
    const coordinates = [[0, 0], [-1, -1], [-1, 0], [0, -1], [1, 1]];
    for (const seed of seeds) {
      for (const floorId of STORE_FLOOR_ORDER) {
        for (const [cx, cy] of coordinates) {
          const chunk = generateChunk(seed, floorId, cx, cy);
          expect(validateChunk(chunk).errors, `${seed} / ${floorId} / ${cx},${cy}`).toEqual([]);
        }
      }
    }
  });

  it('generates three Checkout layouts with clear fixtures and a bypass to both exits across 210 seeds', () => {
    const layouts = new Set();
    const { tileSize, tilesPerChunk } = CHUNK_CONFIG;
    for (const seed of [...Array.from({ length: 208 }, (_, i) => i), 'register-corner', 'night-shift']) {
      const chunk = generateChunk(seed);
      const checkout = chunk.checkout;
      layouts.add(checkout.id);
      expect(generateChunk(seed).checkout).toEqual(checkout);
      expect(validateChunk(chunk).errors, String(seed)).toEqual([]);
      const chunks = new Map([[chunk.key, chunk]]);
      for (const { x, y } of [checkout.breaker, checkout.light, checkout.mannequin, ...checkout.escalators]) {
        expect(findNearestOpenPoint(chunks, x, y, 14, { requireLoadedFloor: true })).toEqual({ x, y });
      }

      // Remove the entry edge that triggers staging. Both exits must still have a floor path.
      const { lane, entryAxis, entryDirection } = checkout;
      const vertical = entryAxis === 'y';
      const edge = vertical ? lane.top : entryDirection > 0 ? lane.left : lane.right;
      const queue = [[8, 8]];
      const visited = new Set(['8,8']);
      for (const [col, row] of queue) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = col + dx;
          const y = row + dy;
          if (x < 0 || y < 0 || x >= tilesPerChunk || y >= tilesPerChunk || chunk.grid[y][x] !== 'floor') continue;
          const before = ((vertical ? row : col) + 0.5) * tileSize;
          const after = ((vertical ? y : x) + 0.5) * tileSize;
          const cross = ((vertical ? col : row) + 0.5) * tileSize;
          if ((before - edge) * (after - edge) <= 0 && before !== after &&
              cross >= (vertical ? lane.left : lane.top) && cross <= (vertical ? lane.right : lane.bottom)) continue;
          const key = `${x},${y}`;
          if (!visited.has(key)) {
            visited.add(key);
            queue.push([x, y]);
          }
        }
      }
      for (const exit of checkout.escalators) {
        expect(visited.has(`${Math.floor(exit.x / tileSize)},${Math.floor(exit.y / tileSize)}`), String(seed)).toBe(true);
      }
    }
    expect(layouts.size).toBe(3);
    expect(generateChunk(42, 'main_market', 1, 0).checkout).toBeUndefined();
    expect(generateChunk(42, 'stockroom').checkout).toBeUndefined();
  });

  it('requires loaded walkable floor when placing constrained rewards', () => {
    const chunk = generateChunk(1, 'main_market', 0, 0);
    const chunks = new Map([[chunk.key, chunk]]);
    const accepted = findNearestOpenPoint(chunks, -4, 230, 20, {
      requireLoadedFloor: true,
      accept: (x) => x > 10,
    });
    expect(accepted.x).toBeGreaterThan(10);
    expect(chunk.grid[Math.floor(accepted.y / 40)][Math.floor(accepted.x / 40)]).toBe('floor');
    expect(findNearestOpenPoint(chunks, -900, 230, 20, { requireLoadedFloor: true })).toBeNull();
  });
});

describe('createRng & legacy layoutGenerator compatibility', () => {
  it('produces identical deterministic sequences for the same seed', () => {
    const a = createRng(424242);
    const b = createRng(424242);
    const seqA = Array.from({ length: 10 }, () => a());
    const seqB = Array.from({ length: 10 }, () => b());

    expect(seqA).toEqual(seqB);
  });

  it('validates legacy supermarket layouts and continuous difficulty ramp beyond 135s', () => {
    const layout = generateSupermarketLayout({ seed: 7777 });
    expect(ARCHETYPES).toContain(layout.archetype);
    expect(validateLayout(layout).valid).toBe(true);

    const t0 = getDifficultyParams(0);
    const t18 = getDifficultyParams(18);
    const t42 = getDifficultyParams(42);
    const t78 = getDifficultyParams(78);
    const t110 = getDifficultyParams(110);
    const t200 = getDifficultyParams(200);

    expect(t0.spawnIntervalMs).toBe(1750);
    expect(t18.weights.spoiled_soda).toBeGreaterThan(0);
    expect(t42.weights.frozen_meal).toBeGreaterThan(0);
    expect(t78.maxActive).toBe(32);
    expect(t110.hpScale).toBeGreaterThan(1.26);
    expect(t110.hpScale).toBeLessThanOrEqual(1.6);
    expect(t200.hpScale).toBeGreaterThan(t110.hpScale);
    expect(t200.maxActive).toBeGreaterThanOrEqual(32);
  });
});

describe('SfxManager', () => {
  it('safely handles all combat, boss, portal, and slot cues in headless environments', () => {
    const sfx = new SfxManager(false);
    expect(() => {
      sfx.playCartRam(false, 120);
      sfx.playCartRam(true, 900);
      sfx.playDominoHit(400);
      sfx.playPriceTag(false, 560);
      sfx.playPriceTag(true, 800);
      sfx.playEnemyHit('expired_can', 200);
      sfx.playEnemyDefeat('spoiled_soda', 500);
      sfx.playBossAlert();
      sfx.playPortalWarp();
      sfx.playSlotSpin();
      sfx.playClearancePulse();
      sfx.playGameOver();
      sfx.setMuted(true);
      sfx.detachScene();
    }).not.toThrow();
  });

  it('computes stereo pan, routes new boss/portal/slot cues, and enforces mute & cache guards', () => {
    const playCalls = [];
    const availableKeys = new Set([
      'ui_click',
      'ui_confirm',
      'ui_upgrade',
      'ui_error',
      'tin_hit_1',
      'tin_hit_2',
      'tin_hit_3',
      'soda_hit',
      'frozen_hit',
      'domino_smash',
      'wave_start',
      'opening_bell',
    ]);

    const sfx = new SfxManager(false);
    sfx.attachScene({
      sound: {
        mute: false,
        locked: false,
        play: (key, config) => {
          playCalls.push({ key, config });
          return true;
        },
        once: vi.fn(),
        off: vi.fn(),
      },
      cache: { audio: { exists: (key) => availableKeys.has(key) } },
    });

    expect(sfx.computePan(0)).toBe(-0.75);
    expect(sfx.computePan(960)).toBe(0);
    expect(sfx.computePan(1920)).toBe(0.75);

    sfx.playBossAlert();
    sfx.playPortalWarp();
    sfx.playSlotSpin();
    expect(playCalls.map((c) => c.key)).toEqual([
      'wave_start',
      'domino_smash',
      'opening_bell',
      'ui_upgrade',
      'ui_click',
    ]);

    playCalls.length = 0;
    sfx.setMuted(true);
    sfx.playPortalWarp();
    expect(playCalls).toEqual([]);
  });
});

describe('ensureTextures', () => {
  it('generates bright per-floor terrazzo floors, 8 supermarket fixtures, boss/portal fallbacks, and respects exists()', () => {
    const created = new Map();
    const floorFillColors = new Map();

    const mockScene = {
      textures: { exists: (key) => created.has(key) },
      make: {
        graphics: () => {
          const usedColors = [];
          const g = {
            fillStyle: (hex) => {
              usedColors.push(hex);
              return g;
            },
            lineStyle: () => g,
            fillRect: () => g,
            strokeRect: () => g,
            fillRoundedRect: () => g,
            strokeRoundedRect: () => g,
            fillCircle: () => g,
            strokeCircle: () => g,
            fillEllipse: () => g,
            fillTriangle: () => g,
            lineBetween: () => g,
            generateTexture: (key, w, h) => {
              created.set(key, { w, h });
              floorFillColors.set(key, usedColors);
            },
            destroy: () => {},
          };
          return g;
        },
      },
    };

    ensureTextures(mockScene);

    // Bright per-floor textures (80x80) + alias
    expect(created.get('floor_main_market')).toEqual({ w: 80, h: 80 });
    expect(created.get('floor_cold_storage')).toEqual({ w: 80, h: 80 });
    expect(created.get('floor_stockroom')).toEqual({ w: 80, h: 80 });
    expect(created.get('floor_deli_bakery')).toEqual({ w: 80, h: 80 });
    expect(created.get('floor_wet_produce')).toEqual({ w: 80, h: 80 });
    expect(created.get('floor_checkout_concourse')).toEqual({ w: 80, h: 80 });
    expect(created.get('floor_tile')).toEqual({ w: 40, h: 40 });

    // Confirm bright cream & icy palettes instead of dark dungeon slate
    expect(floorFillColors.get('floor_main_market')).toContain(0xf1ead8);
    expect(floorFillColors.get('floor_cold_storage')).toContain(0xe1f2f8);
    expect(floorFillColors.get('floor_stockroom')).toContain(0xeae2d3);
    expect(floorFillColors.get('floor_deli_bakery')).toContain(0xf6ebd7);
    expect(floorFillColors.get('floor_wet_produce')).toContain(0xe4f0ea);
    expect(floorFillColors.get('floor_checkout_concourse')).toContain(0xf3f1e4);

    // 13 crisp 40x40 supermarket furniture fixtures + 6 floor accents
    for (const key of [
      'shelf_dry',
      'shelf_snacks',
      'shelf_beverages',
      'shelf_clearance',
      'shelf_frozen',
      'shelf_produce',
      'shelf_checkout',
      'shelf_pallet',
      'shelf_endcap',
      'shelf_deli_counter',
      'shelf_seafood_ice',
      'shelf_promo_bin',
      'shelf_register_booth',
      'accent_aisle_stripe',
      'accent_caution_mat',
      'accent_checkout_lane',
      'accent_wet_tile',
      'accent_promo_mat',
      'accent_queue_chevron',
    ]) {
      expect(created.get(key)).toEqual({ w: 40, h: 40 });
    }
    expect(created.get('enemy_wet_slinker')).toEqual({ w: 34, h: 34 });
    expect(created.get('enemy_receipt_wraith')).toEqual({ w: 36, h: 36 });

    // New mini-bosses, portal, boss projectiles, and Phase 14 magnetic pickups
    expect(created.get('boss_pallet_golem')).toEqual({ w: 128, h: 128 });
    expect(created.get('boss_soda_baron')).toEqual({ w: 128, h: 128 });
    expect(created.get('boss_freezer_king')).toEqual({ w: 128, h: 128 });
    expect(created.get('portal_stairs')).toEqual({ w: 96, h: 96 });
    expect(created.get('boss_fizz_orb')).toEqual({ w: 16, h: 16 });
    expect(created.get('boss_frost_shard')).toEqual({ w: 18, h: 12 });
    expect(created.get('pickup_xp_gem')).toEqual({ w: 20, h: 20 });
    expect(created.get('pickup_coin')).toEqual({ w: 20, h: 20 });
    expect(created.get('pickup_magnet')).toEqual({ w: 28, h: 28 });
    expect(created.get('pickup_frenzy')).toEqual({ w: 28, h: 28 });
    expect(created.get('pickup_medkit')).toEqual({ w: 28, h: 28 });
    expect(created.get('pickup_battery')).toEqual({ w: 28, h: 28 });

    // Exists guard skips regeneration
    let makeCalls = 0;
    mockScene.make.graphics = () => {
      makeCalls += 1;
      return { destroy: () => {} };
    };
    ensureTextures(mockScene);
    expect(makeCalls).toBe(0);
  });
});

describe('Phaser 4 createGame & ArenaScene infinite arena, drafts, bosses, and portals', () => {
  function bootScene() {
    const bus = new EventBus();
    const scene = new ArenaScene({ bus, runState: { sfxMuted: false } });
    scene.init({ bus, runState: { sfxMuted: false } });
    scene.preload();
    scene.create();
    return { bus, scene };
  }

  it('configures bright Phaser 4 options without world bounds in createGame', () => {
    const bus = new EventBus();
    const runState = { sfxMuted: false };
    const handle = createGame({ parent: 'game-container', bus, runState });
    const cfg = mockedPhaserState.GameConfigs.at(-1);

    expect(cfg.type).toBe(0);
    expect(cfg.width).toBe(1120);
    expect(cfg.height).toBe(720);
    expect(cfg.backgroundColor).toBe('#f1ead8');
    expect(cfg.scale.mode).toBe(6);
    expect(cfg.input.activePointers).toBe(3);
    expect(cfg.physics).toEqual({ default: 'arcade', arcade: { debug: false, overlapBias: 24 } });
    expect(handle.getScene()).toBeInstanceOf(ArenaScene);
  });

  it('preloads 29 audio files & 23 sprites from disk and transitions from intro cutscene into infinite combat', () => {
    const { bus, scene } = bootScene();

    expect(scene._loadedAudio).toHaveLength(29);
    expect(scene._loadedImages).toHaveLength(23);

    const publicDir = path.join(process.cwd(), 'public');
    for (const item of [...scene._loadedAudio, ...scene._loadedImages]) {
      const diskPath = path.join(publicDir, item.url.replace(/^\//, ''));
      expect(fs.existsSync(diskPath), `Missing asset on disk: ${item.url}`).toBe(true);
    }

    // Title preview before START_NEW_RUN: no world bounds, 3x3 chunks, 0.92x zoom
    expect(scene.cameras.main.setBounds).not.toHaveBeenCalled();
    expect(scene.physics.world.setBounds).not.toHaveBeenCalled();
    const titleSnap = scene.getDebugSnapshot();
    expect(titleSnap.phaserVersion).toBe('4.2.1');
    expect(titleSnap.loadedChunkCount).toBe(9);
    expect(titleSnap.cameraZoom).toBe(0.92);
    expect(titleSnap.combatActive).toBe(false);

    // START_NEW_RUN enters opening blackout intro cutscene, then INTRO_SKIP_REQUESTED enters combat
    const layoutEvents = [];
    bus.on(EVENTS.LAYOUT_GENERATED, (p) => layoutEvents.push(p));

    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 10101 });
    expect(scene.getDebugSnapshot().introActive).toBe(true);
    expect(scene.getDebugSnapshot().combatActive).toBe(false);

    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);
    const snap = scene.getDebugSnapshot();
    expect(snap.combatActive).toBe(true);
    expect(snap.floorId).toBe('main_market');
    expect(snap.floorNumber).toBe(1);
    expect(snap.loadedChunkCount).toBe(9);
    expect(snap.playerChunk).toEqual({ cx: 0, cy: 0 });
    expect(snap.player.x).toBe(320);
    expect(snap.player.y).toBe(320);
    expect(snap.cameraZoom).toBe(1.38);
    expect(snap.audioCount).toBe(29);
    expect(snap.spriteKeys).toHaveLength(23);
    expect(layoutEvents).toHaveLength(1);
    expect(scene.sound.play).toHaveBeenCalledWith('wave_start', expect.any(Object));
    expect(scene.sfx.ambientWanted).toBe(true);

    // Safe START_WAVE double-fire guard: should not reset chunks or double-play wave_start
    const prevPlayCount = scene.sound.play.mock.calls.length;
    bus.emit(EVENTS.START_WAVE, {
      waveNumber: 1,
      playerState: {
        hp: 80,
        maxHp: 80,
        moveSpeed: 215,
        weapons: [
          { id: 'cart', tier: 2, rarity: 'rare' },
          { id: 'pricing_gun', tier: 2, rarity: 'common' },
        ],
      },
    });
    expect(scene.sound.play.mock.calls.length).toBe(prevPlayCount);
    expect(scene.player.texture.key).toBe('clerk_rapid');
  });

  it('streams 3x3 chunks seamlessly across 640px boundaries and recycles distant enemies (> 950px) with zero shelf overlaps', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 5050 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);

    const refreshBefore = scene.obstaclesGroup.refresh.mock.calls.length;

    // Cross into chunk (1, 0)
    scene.player.setPosition(680, 320);
    scene.update(0, 16);
    let snap = scene.getDebugSnapshot();
    expect(snap.playerChunk).toEqual({ cx: 1, cy: 0 });
    expect(snap.loadedChunkCount).toBe(9);
    expect(scene.loadedChunks.has('-1,0')).toBe(false);
    expect(scene.loadedChunks.has('2,0')).toBe(true);
    expect(scene.obstaclesGroup.refresh.mock.calls.length).toBeGreaterThan(refreshBefore);

    // Cross into negative chunk (-1, -1)
    scene.player.setPosition(-120, -40);
    scene.update(0, 16);
    snap = scene.getDebugSnapshot();
    expect(snap.playerChunk).toEqual({ cx: -1, cy: -1 });
    expect(snap.loadedChunkCount).toBe(9);
    expect(scene.loadedChunks.has('-2,-2')).toBe(true);

    // Spawn enemy inside a shelf area and verify zero overlap + Phaser 4 TintModes.FILL + recycling > 950px
    const can = scene.debugSpawnEnemy('expired_can', -100, -100);
    expect(can).toBeTruthy();
    expect(scene.getDebugSnapshot().enemyShelfOverlaps).toBe(0);

    scene._damageEnemy(can, 5);
    expect(can.tintTopLeft).toBe(0xffffff);
    expect(can.tintMode).toBe(1);

    // Sprint player > 950px away and verify enemy recycles cleanly near frontier
    scene.player.setPosition(1450, 320);
    scene.update(0, 16);
    const distAfterRecycle = Math.hypot(can.x - scene.player.x, can.y - scene.player.y);
    expect(distAfterRecycle).toBeLessThanOrEqual(620);
    expect(scene.getDebugSnapshot().enemyShelfOverlaps).toBe(0);
  });

  it('pauses cleanly in-place during DRAFT_OPENED and resumes on DRAFT_RESOLVED with skill multipliers & Clearance Pulse', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'pricing_gun', seed: 2026 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);

    const starterEnemiesCount = scene.getDebugSnapshot().enemiesCount;
    const can = scene.debugSpawnEnemy('expired_can', 420, 320);
    scene._firePriceTag(0, 12, false);
    const proj = scene.projectiles.getChildren()[0];
    expect(proj.body.velocity.x).toBeGreaterThan(0);

    scene.update(0, 500);
    const elapsedBeforeDraft = scene.combatTimeElapsed;

    // DRAFT_OPENED freezes velocities & timer while keeping zoom/chunks/enemies in place
    bus.emit(EVENTS.DRAFT_OPENED, { source: 'level_up' });
    expect(scene.combatActive).toBe(false);
    expect(scene.physics.world.pause).toHaveBeenCalled();
    expect(proj.body.velocity.x).toBe(0);
    expect(scene.getDebugSnapshot().cameraZoom).toBe(1.38);
    expect(scene.getDebugSnapshot().enemiesCount).toBe(starterEnemiesCount + 1);

    scene.update(0, 100);
    expect(scene.combatTimeElapsed).toBe(elapsedBeforeDraft);

    // DRAFT_RESOLVED resumes velocities & applies Clearance Pulse + stat multipliers
    bus.emit(EVENTS.DRAFT_RESOLVED, {
      playerState: {
        hp: 100,
        maxHp: 100,
        moveSpeed: 247,
        weapons: [{ id: 'pricing_gun', tier: 1, rarity: 'common' }],
        skills: {
          clearance_shockwave: 1,
          barcode_overclock: 1,
          overtime_espresso: 1,
          heavy_bumper: 1,
        },
      },
    });
    expect(scene.combatActive).toBe(true);
    expect(scene.physics.world.resume).toHaveBeenCalled();
    expect(proj.body.velocity.x).toBeGreaterThan(0);
    expect(scene.combatTimeElapsed).toBe(elapsedBeforeDraft);

    // Clearance Pulse triggers at 4.6s and damages nearby enemy
    const hpBeforePulse = can.hp;
    can.setPosition(scene.player.x + 60, scene.player.y);
    scene._updateClearancePulse(4600);
    expect(can.hp).toBeLessThan(hpBeforePulse);
  });

  it('spawns milestone Mini-Bosses, executes boss attacks, emits BOSS_UPDATED/BOSS_DEFEATED, and spawns portals', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 3030 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);

    const spawned = [];
    const updated = [];
    const defeated = [];
    const portals = [];
    bus.on(EVENTS.BOSS_SPAWNED, (e) => spawned.push(e));
    bus.on(EVENTS.BOSS_UPDATED, (e) => updated.push(e));
    bus.on(EVENTS.BOSS_DEFEATED, (e) => defeated.push(e));
    bus.on(EVENTS.PORTAL_SPAWNED, (e) => portals.push(e));

    // Advance to 35s milestone -> Pallet Golem spawns
    scene.debugAdvanceCombatTime(35);
    expect(spawned).toHaveLength(1);
    expect(spawned[0].id).toBe('boss_pallet_golem');
    expect(scene.getDebugSnapshot().activeBoss?.id).toBe('boss_pallet_golem');

    const boss = scene.activeBoss;
    scene._damageBoss(boss, 50);
    expect(updated.at(-1).hp).toBe(boss.maxHp - 50);

    // Defeating boss emits BOSS_DEFEATED and spawns nearby Store Floor Portal
    scene._damageBoss(boss, boss.hp + 100);
    expect(defeated).toHaveLength(1);
    expect(defeated[0].bossId).toBe('boss_pallet_golem');
    expect(defeated[0].credits).toBe(45);
    expect(scene.getDebugSnapshot().activeBoss).toBeNull();
    expect(portals).toHaveLength(1);
    expect(scene.getDebugSnapshot().activePortal).toBeTruthy();

    // Test Soda Baron fizz_nova 8-way projectiles and Freezer King frost_ring
    const baron = scene.debugSpawnBoss('boss_soda_baron');
    baron.setPosition(scene.player.x + 200, scene.player.y);
    baron.attackCooldownMs = 0;
    scene._updateActiveBoss(16);
    scene._updateActiveBoss(500);
    expect(scene.bossProjectiles.getLength()).toBe(8);

    const king = scene.debugSpawnBoss('boss_freezer_king');
    king.setPosition(scene.player.x + 200, scene.player.y);
    king.attackCooldownMs = 0;
    scene._updateActiveBoss(16);
    scene._updateActiveBoss(500);
    expect(scene.bossProjectiles.getLength()).toBe(18);
  });

  it('spawns Store Floor Portals at 42s and warps cleanly across floors emitting FLOOR_CHANGED', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 8888 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);

    const portalEvents = [];
    const floorEvents = [];
    bus.on(EVENTS.PORTAL_SPAWNED, (e) => portalEvents.push(e));
    bus.on(EVENTS.FLOOR_CHANGED, (e) => floorEvents.push(e));

    // Damage player first so portal arrival heal is observable (80 - 30 = 50)
    scene.debugDamagePlayer(30);
    expect(scene.getDebugSnapshot().player.hp).toBe(50);

    // Advance 42s -> Portal spawns targeting cold_storage
    scene.debugAdvanceCombatTime(42);
    expect(portalEvents).toHaveLength(1);
    expect(portalEvents[0].floorId).toBe('cold_storage');

    const portal = scene.activePortal;
    expect(portal).toBeTruthy();

    // Walk within interactRadius (48px) -> warps to Floor 2 (Cold Storage Basement)
    scene.player.setPosition(portal.x + 10, portal.y);
    scene.update(0, 16);

    expect(floorEvents).toHaveLength(1);
    expect(floorEvents[0]).toEqual({
      floorId: 'cold_storage',
      floorName: STORE_FLOORS.cold_storage.name,
      floorNumber: 2,
      bonusCredits: PORTAL_CONFIG.arrivalBonusCredits,
      healAmount: PORTAL_CONFIG.healAmount,
    });

    const snap = scene.getDebugSnapshot();
    expect(snap.floorId).toBe('cold_storage');
    expect(snap.floorNumber).toBe(2);
    expect(snap.player.x).toBe(320);
    expect(snap.player.y).toBe(320);
    expect(snap.player.hp).toBe(70);
    expect(snap.loadedChunkCount).toBe(9);
    expect(scene.sound.play).toHaveBeenCalledWith('opening_bell', expect.any(Object));

    // debugEnterPortal jumps cleanly to Floor 3 (stockroom)
    expect(scene.debugEnterPortal()).toBe(true);
    expect(scene.getDebugSnapshot().floorId).toBe('stockroom');
    expect(scene.getDebugSnapshot().floorNumber).toBe(3);
  });

  it('keeps the boss jackpot collectible while its automatic portal is open', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 1 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);
    scene.player.setPosition(320, 320);
    const boss = scene.debugSpawnBoss();
    boss.setPosition(30, 400);
    scene._damageBoss(boss, boss.hp + 1);

    const portal = scene.activePortal;
    const chest = scene.supplyChests.find((entry) => entry.isJackpot);
    expect(portal).toBeTruthy();
    expect(chest).toBeTruthy();
    expect(Math.hypot(portal.x - chest.x, portal.y - chest.y))
      .toBeGreaterThan(PORTAL_CONFIG.interactRadius + 34);

    scene.player.setPosition(chest.x, chest.y);
    scene.worldStreamer.updatePortalLifecycle(0.016);
    scene.worldStreamer.updateSupplyChests(0.016, 16);
    expect(scene.floorNumber).toBe(1);
    expect(scene.activePortal).toBe(portal);
    expect(chest.active).toBe(false);
  });

  it('keeps named run seeds distinct across actual floor transitions', () => {
    const enterFloors = (seed) => {
      const { bus, scene } = bootScene();
      bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed });
      bus.emit(EVENTS.INTRO_SKIP_REQUESTED);
      expect(scene.floorSeed).toBe(seed);
      return ['cold_storage', 'stockroom'].map((id) => {
        scene.worldStreamer.enterPortal(id);
        return scene.floorSeed;
      });
    };
    const alpha = enterFloors('aisle-alpha');
    const beta = enterFloors('aisle-beta');
    expect(alpha).toEqual(enterFloors('aisle-alpha'));
    expect(alpha[0]).not.toBe(beta[0]);
    expect(alpha[1]).not.toBe(beta[1]);
    expect(enterFloors(8888)).toEqual([139959, 271030]);
    expect(deriveFloorSeed(0, 1)).toBe(0);
  });

  it('evaluates raycast line-of-sight & flashlight cone illumination across shelf AABBs', () => {
    const shelves = [{ x: 140, y: 80, width: 40, height: 80 }];

    expect(hasRaycastLineOfSight(60, 120, 120, 120, shelves)).toBe(true);
    expect(hasRaycastLineOfSight(60, 120, 220, 120, shelves)).toBe(false);

    // Point unobstructed inside cone -> true
    expect(isPointIlluminatedByCone(60, 120, 0, 0.5, 360, 125, 120, shelves)).toBe(true);
    // Point occluded behind shelf -> false
    expect(isPointIlluminatedByCone(60, 120, 0, 0.5, 360, 220, 120, shelves)).toBe(false);
    // Point behind origin / outside cone angle -> false
    expect(isPointIlluminatedByCone(60, 120, 0, 0.5, 360, 10, 120, shelves)).toBe(false);
    // Point beyond maxDist -> false
    expect(isPointIlluminatedByCone(60, 120, 0, 0.5, 100, 260, 120, [])).toBe(false);
  });

  it('freezes Weeping Mannequin inside unobstructed flashlight beam and lets it sprint in shadow or behind shelves', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 4242 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);

    scene.aimAngle = 0;
    scene.weaponCooldowns.cart = 5000;
    const px = scene.player.x;
    const py = scene.player.y;

    // 1. Directly in front (unobstructed inside cone) -> petrifies solid
    const litMannequin = scene.debugSpawnEnemy('weeping_mannequin', px + 175, py);
    scene.update(0, 16);
    expect(litMannequin.isPetrified).toBe(true);
    expect(litMannequin.body.velocity.x).toBe(0);
    expect(litMannequin.body.velocity.y).toBe(0);

    // 2. Behind player (in darkness) -> active & chasing
    const darkMannequin = scene.debugSpawnEnemy('weeping_mannequin', px - 140, py);
    scene.update(0, 16);
    expect(darkMannequin.isPetrified).toBe(false);
    expect(Math.hypot(darkMannequin.body.velocity.x, darkMannequin.body.velocity.y)).toBeGreaterThan(0);

    // 3. Occluded behind a shelf obstacle in front -> not lit, moves!
    scene._activeObstacles.push({ x: px + 60, y: py - 30, width: 32, height: 60 });
    litMannequin.setPosition(px + 200, py);
    scene.update(0, 16);
    expect(litMannequin.isPetrified).toBe(false);
  });

  it('stages the checkout stalker on the spawn-side approach and honors beam occlusion', () => {
    const seed = 4242;
    const { mannequin } = generateChunk(seed).checkout;
    const { bus, scene } = bootScene();
    const alerts = vi.fn();
    bus.on(EVENTS.ALERT_TOAST, alerts);
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);
    scene.weaponCooldowns.cart = 10000;
    scene.spawnTimerMs = 10000;
    scene.update(0, 16);
    scene.player.setPosition(390, 315);
    scene.update(16, 16);

    const stalker = scene.checkoutEncounter.stalker;
    expect(stalker).toBeTruthy();
    expect(stalker.isPetrified).toBe(true);
    expect(stalker.texture.key).toBe('enemy_checkout_stalker_stride');
    expect(alerts.mock.calls.some(([alert]) => alert.id === 'mannequin_intro')).toBe(false);
    expect(scene.seenMannequinAlert).toBe(false);
    expect(hasRaycastLineOfSight(415, 410, mannequin.x, mannequin.y, scene._activeObstacles)).toBe(false);

    const scrape = vi.spyOn(scene.sfx, 'playMannequinScrape');
    scene.player.setPosition(415, 410);
    scene.aimAngle = scene.facingAngle = Math.atan2(mannequin.y - 410, mannequin.x - 415);
    scene.update(116, 100);
    scene.update(216, 100);
    expect(stalker.x).toBe(mannequin.x);
    for (let i = 3; i <= 10; i += 1) scene.update(i * 100 + 16, 100);
    expect(Math.hypot(stalker.x - mannequin.x, stalker.y - mannequin.y)).toBeCloseTo(CHUNK_CONFIG.tileSize);
    expect(scrape).toHaveBeenCalledTimes(1);

    scene.player.setPosition(555, 418);
    scene.aimAngle = scene.facingAngle = Math.atan2(stalker.y - 418, stalker.x - 555);
    scene.update(1032, 16);
    expect(stalker.isPetrified).toBe(true);
  });

  it.each([1, 4242, 98765])('stages and powers Checkout at the generated coordinates for seed %s', (seed) => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);
    scene.weaponCooldowns.cart = 10000;
    scene.spawnTimerMs = 10000;
    scene.update(0, 16);

    const encounter = scene.checkoutEncounter;
    const { breaker, mannequin, light, escalators } = generateChunk(seed).checkout;
    expect(encounter.layout).toBe(scene.loadedChunks.get('0,0').chunk.checkout);
    scene.player.setPosition(breaker.x, breaker.y);
    scene.update(16, 16);
    expect(encounter.stalker.x).toBe(mannequin.x);
    expect(encounter.stalker.y).toBe(mannequin.y);
    expect(encounter.togglePower()).toBe(true);
    expect(encounter.isCeilingLit(light.x, light.y)).toBe(true);
    scene.player.setPosition(escalators[0].x, escalators[0].y);
    scene.update(32, 16);
    expect(scene.floorId).toBe('main_market');
    scene.player.setPosition(breaker.x, breaker.y);
    encounter.switchCooldownMs = 0;
    expect(encounter.togglePower()).toBe(true);
    scene.player.setPosition(escalators[1].x, escalators[1].y);
    scene.update(48, 16);
    expect(scene.floorId).toBe('stockroom');
  });

  it('routes checkout power between a mannequin-freezing light and the local escalator', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 4242 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);
    scene.weaponCooldowns.cart = 10000;
    scene.update(0, 16);
    scene.player.setPosition(418, 313);
    scene.aimAngle = scene.facingAngle = Math.PI;
    scene.update(16, 16);
    const encounter = scene.checkoutEncounter;
    const stalker = encounter.stalker;
    stalker.body.reset(510, 310);
    expect(stalker.isPetrified).toBe(false);

    encounter.togglePower();
    scene.update(32, 16);
    expect(stalker.isPetrified).toBe(true);
    encounter.togglePower();
    expect(encounter.checkoutPowered).toBe(true);
    expect(encounter.isCeilingLit(480, 368)).toBe(false);
    scene.player.setPosition(580, 405);
    scene.update(48, 16);
    expect(scene.floorId).toBe('main_market');

    scene.player.setPosition(418, 313);
    for (let frame = 1; frame <= 30; frame += 1) scene.update(48 + frame * 100, 100);
    encounter.togglePower();
    expect(encounter.checkoutPowered).toBe(false);
    scene.player.setPosition(580, 405);
    scene.update(3064, 16);
    expect(scene.floorNumber).toBe(2);
    expect(scene.floorId).toBe('cold_storage');
    expect(encounter.breakerLabel).toBeNull();
  });

  it('claims the Checkout reward, then takes the Receiving escalator and activates its shutter', () => {
    const bus = new EventBus();
    const runState = new RunState(bus);
    const scene = new ArenaScene({ bus, runState });
    scene.init({ bus, runState });
    scene.create();
    runState.startRun('cart', { seed: 4242 });
    runState.skipIntro();

    scene.weaponCooldowns.cart = 10000;
    scene.update(0, 16);
    scene.player.setPosition(418, 313);
    scene.aimAngle = scene.facingAngle = Math.PI;
    scene.update(16, 16);
    const encounter = scene.checkoutEncounter;
    encounter.stalker.body.reset(510, 310);
    expect(encounter.togglePower()).toBe(true);
    scene.update(32, 16);
    expect(encounter.stalker.isPetrified).toBe(true);
    encounter.switchCooldownMs = 0;
    expect(encounter.togglePower()).toBe(true);
    expect(runState.getSnapshot().draft.source).toBe('checkout_reward');
    runState.pickDraftChoice(0);
    expect(runState.claimCheckoutReward()).toBe(false);

    scene.player.setPosition(580, 220);
    scene.update(48, 16);
    expect(runState.getSnapshot().floorRoute).toBeNull();
    expect(scene.floorId).toBe('stockroom');
    expect(scene.supplyChests).toHaveLength(1);
    scene.player.setPosition(320, 240);
    expect(scene.departmentSystem.interact()).toBe(true);
    expect(scene.departmentSystem.shutter.active).toBe(true);
    expect(scene._activeObstacles.some((obstacle) => obstacle.width === 84 && obstacle.height === 18)).toBe(true);
    expect(scene._isWalkableCircle(240, 187, 12)).toBe(true);
    expect(scene.departmentSystem.interact()).toBe(false);
  });

  it('holds combo decay during clear reinforcement lulls and resumes when threats return', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 4242 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);
    scene.enemies.clear(true, true);
    scene.combatTimeElapsed = 26;
    scene.comboCount = 8;
    scene.comboDecayMs = 2000;
    scene.update(16, 16);
    expect(scene.comboDecayMs).toBe(2000);
    scene.debugSpawnEnemy('expired_can', 320, 400);
    scene.update(32, 16);
    expect(scene.comboDecayMs).toBe(1984);
  });

  it('accepts a Receiving work order through the world interaction and pays once for clearing its aisle', () => {
    const bus = new EventBus();
    const runState = new RunState(bus);
    const scene = new ArenaScene({ bus, runState });
    scene.init({ bus, runState });
    scene.create();
    runState.startRun('cart', { seed: 4242 });
    runState.skipIntro();
    scene.worldStreamer.enterPortal('stockroom', { routeChoice: true });
    const credits = runState.getSnapshot().credits;

    expect(runState.getSnapshot().workOrder).toMatchObject({
      title: 'Clearance Rush',
      status: 'available',
    });

    scene.player.setPosition(WORK_ORDER_BOARD.x, WORK_ORDER_BOARD.y);
    bus.emit(EVENTS.WORLD_INTERACTION_REQUESTED);
    expect(runState.getSnapshot().workOrder.status).toBe('active');

    const marker = getWorkOrderMarker(runState.workOrder);
    const defeat = (x, y) => bus.emit(EVENTS.ENEMY_DEFEATED, {
      type: 'expired_can', x, y, xp: 0, credits: 0,
    });
    defeat(marker.x + marker.radius + 1, marker.y);
    expect(runState.getSnapshot().workOrder.progress).toBe(0);
    for (let i = 0; i < 5; i += 1) defeat(marker.x, marker.y);

    const completed = runState.getSnapshot();
    expect(completed.workOrder).toMatchObject({ status: 'complete', progress: 4 });
    expect(completed.workOrdersCompleted).toBe(1);
    expect(completed.lastWorkOrder).toMatchObject({ title: 'Clearance Rush', outcome: 'complete' });
    expect(completed.credits).toBe(credits + DRAFT_CONFIG.manualSpinCost);

    runState.restartRun({ sameSeed: true });
    expect(runState.getSnapshot()).toMatchObject({
      workOrder: null,
      workOrdersCompleted: 0,
      lastWorkOrder: null,
    });
  });

  it('keeps streamed collision ready and builds decoration in bounded batches', () => {
    const { scene } = bootScene();
    scene.player.setPosition(1285, 1285);
    expect(scene._updateChunkStreaming()).toBe(true);
    const entry = scene.loadedChunks.get('2,2');
    expect(entry.obstacleSprites).toHaveLength(entry.chunk.obstacles.length);
    expect(entry.pendingLabels.length).toBeGreaterThan(0);
    const pending = () => [...scene.loadedChunks.values()]
      .reduce((count, chunk) => count + chunk.pendingLabels.length, 0);
    const before = pending();
    expect(scene._updateChunkStreaming()).toBe(false);
    expect(before - pending()).toBe(4);
    while (pending()) scene._updateChunkStreaming();
    expect(entry.decorLabels.length).toBeGreaterThan(0);
  });

  it('paces the opening and holds reinforcements during lulls and a boss entrance', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 4242 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);
    expect(scene._getLivingEnemies()).toHaveLength(1);
    const spawn = vi.spyOn(scene.enemySystem, 'spawnEnemy');
    scene._updateSpawning(3999);
    expect(spawn).not.toHaveBeenCalled();
    scene._updateSpawning(1);
    expect(spawn).toHaveBeenCalledTimes(1);

    scene.spawnTimerMs = 0;
    scene.combatTimeElapsed = 26;
    scene._updateSpawning(100);
    expect(spawn).toHaveBeenCalledTimes(1);
    scene.combatTimeElapsed = 35;
    scene._updateMilestoneBosses(0);
    scene._updateSpawning(100);
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(scene.activeBoss.active).toBe(true);
  });

  it('leads the camera with player motion and removes the offset in reduced motion', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 4242 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);
    const camera = scene.cameras.main;
    camera.setFollowOffset = vi.fn();
    scene.player.setVelocity(192, 0);
    scene.aimAngle = Math.PI;
    scene._updateCombatFraming(220);
    expect(scene.cameraLead.x).toBeGreaterThan(20);
    expect(scene.cameraLead.x).toBeLessThan(40);
    expect(camera.setFollowOffset.mock.lastCall[0]).toBeLessThan(0);

    scene.reducedCameraMotion = { matches: true };
    scene._updateCombatFraming(16);
    expect(scene.cameraLead.x).toBe(0);
    const shelf = scene.loadedChunks.get(chunkKey(0, 0)).raisedShelf;
    expect(shelf.top.x).toBe(shelf.cx);
  });

  it('treats the dash flare as a stun and honors a beam capture during that stun', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 4242 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);
    scene.weaponCooldowns.cart = 10000;
    scene.spawnTimerMs = 10000;
    scene.update(0, 16);
    scene.player.setPosition(390, 310);
    scene.aimAngle = scene.facingAngle = Math.PI;
    scene.update(16, 16);

    const encounter = scene.checkoutEncounter;
    const stalker = encounter.stalker;
    expect(stalker.isPetrified).toBe(false);
    scene.flareFlashMs = 400;
    stalker.blindTimerMs = 400;
    scene.update(116, 100);
    expect(stalker.isPetrified).toBe(true);
    expect(encounter.burstAvailable).toBe(false);

    scene.aimAngle = scene.facingAngle = 0;
    scene.update(216, 100);
    expect(encounter.burstAvailable).toBe(true);
    scene.aimAngle = scene.facingAngle = Math.PI;
    scene.update(316, 100);
    expect(stalker.x).toBe(encounter.layout.mannequin.x);
    scene.update(416, 100);
    scene.update(516, 100);
    expect(stalker.x).toBe(encounter.layout.mannequin.x);
    scene.update(616, 100);
    expect(stalker.x).toBe(encounter.layout.mannequin.x);
    scene.update(716, 100);
    expect(stalker.x).toBeLessThan(encounter.layout.mannequin.x);
  });

  it('bypasses a contested checkout and ends staging when a hazard reaches the approach', () => {
    const { bus, scene } = bootScene();
    const start = () => {
      bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 4242 });
      bus.emit(EVENTS.INTRO_SKIP_REQUESTED);
      scene.weaponCooldowns.cart = 10000;
      scene.update(0, 16);
    };
    start();
    scene.enemySystem.spawnAcidPuddle(390, 315);
    scene.player.setPosition(390, 315);
    scene.update(16, 16);
    expect(scene.checkoutEncounter.stalker).toBeNull();
    expect(scene.checkoutEncounter.available).toBe(false);

    start();
    scene.player.setPosition(390, 315);
    scene.update(16, 16);
    const stalker = scene.checkoutEncounter.stalker;
    expect(stalker).toBeTruthy();
    scene.enemySystem.spawnAcidPuddle(330, 315, 20);
    scene.update(32, 16);
    expect(scene.checkoutEncounter.stalker).toBeNull();
    expect(stalker.active).toBe(true);
    expect(stalker.texture.key).toBe('enemy_weeping_mannequin');
    expect(scene.checkoutEncounter.blocksSpawn(390, 315, 13)).toBe(false);
  });

  it('skips reverse entry and restores ordinary combat when the checkout window expires', () => {
    const { bus, scene } = bootScene();
    const start = () => {
      bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 4242 });
      bus.emit(EVENTS.INTRO_SKIP_REQUESTED);
      scene.weaponCooldowns.cart = 10000;
      scene.spawnTimerMs = 10000;
    };
    start();
    scene.player.setPosition(620, 315);
    scene.update(0, 16);
    scene.player.setPosition(590, 315);
    scene.update(16, 16);
    expect(scene.checkoutEncounter.available).toBe(false);
    expect(scene.checkoutEncounter.stalker).toBeNull();

    start();
    scene.update(0, 16);
    scene.player.setPosition(390, 315);
    scene.update(16, 16);
    const stalker = scene.checkoutEncounter.stalker;
    expect(stalker.isPetrified).toBe(true);
    for (let i = 1; i <= 79; i += 1) scene.update(16 + i * 100, 100);
    expect(scene.checkoutEncounter.stalker).toBe(stalker);
    scene.update(8016, 100);
    expect(scene.checkoutEncounter.stalker).toBeNull();
    expect(stalker.active).toBe(true);
    expect(stalker.texture.key).toBe('enemy_weeping_mannequin');
  });

  it('spawns Spill Spitter ranged globs & acid puddles plus floor-exclusive enemies', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 5151 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);

    const px = scene.player.x;
    const py = scene.player.y;
    const spitter = scene.debugSpawnEnemy('spill_spitter', px + 210, py);
    spitter.attackCooldownMs = 0;

    // Enter windup then finish 620ms windup to fire acid glob
    scene.update(0, 16);
    expect(spitter.aiState).toBe('windup');
    for (let i = 0; i < 8; i += 1) {
      scene.update(0, 100);
    }
    expect(scene.enemyProjectiles.getLength()).toBeGreaterThan(0);

    // Advance 1600ms so glob TTL expires and drops acid puddle
    for (let i = 0; i < 16; i += 1) {
      scene.update(0, 100);
    }
    expect(scene.activeAcidPuddles.length).toBeGreaterThan(0);

    // Verify floor-exclusive enemy spawning & defeat blast (Deli Fryer Imp, Wet-Market Slinker, Receipt Wraith)
    const crawler = scene.debugSpawnEnemy('frost_crawler', px + 90, py + 40);
    const hauler = scene.debugSpawnEnemy('pallet_hauler', px - 90, py - 40);
    const imp = scene.debugSpawnEnemy('grease_fiend', px + 80, py - 60);
    const slinker = scene.debugSpawnEnemy('wet_slinker', px - 100, py + 60);
    const wraith = scene.debugSpawnEnemy('receipt_wraith', px + 115, py + 70);
    expect(crawler.enemyType).toBe('frost_crawler');
    expect(hauler.enemyType).toBe('pallet_hauler');
    expect(imp.enemyType).toBe('grease_fiend');
    expect(slinker.enemyType).toBe('wet_slinker');
    expect(wraith.enemyType).toBe('receipt_wraith');
    expect(scene.getDebugSnapshot().enemyTypesPresent).toEqual(
      expect.arrayContaining([
        'frost_crawler',
        'pallet_hauler',
        'grease_fiend',
        'wet_slinker',
        'receipt_wraith',
      ])
    );
    expect(() => scene._damageEnemy(imp, imp.hp + 50)).not.toThrow();
    expect(() => scene._damageEnemy(wraith, wraith.hp + 50)).not.toThrow();
  });

  it('fires a Spitter glob on its locked zero-radian warning after a late dodge', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 5151 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);
    scene.player.setPosition(320, 320);
    const spitter = scene.debugSpawnEnemy('spill_spitter', 120, 320);
    spitter.attackCooldownMs = 0;

    scene.enemySystem.updateSpillSpitterAI(spitter, 16, 320, 320);
    expect(spitter.aiState).toBe('windup');
    scene.enemySystem.updateSpillSpitterAI(spitter, 260, 320, 320);
    expect(spitter.chargeAngle).toBe(0);
    scene.player.setPosition(320, 420);
    scene.enemySystem.updateSpillSpitterAI(spitter, ENEMIES.spill_spitter.windupMs, 320, 420);

    const glob = scene.enemyProjectiles.getChildren().at(-1);
    expect(glob.body.velocity.x).toBe(ENEMIES.spill_spitter.projectileSpeed);
    expect(glob.body.velocity.y).toBe(0);
  });

  it('applies a single slow factor as a ranged Spitter chases', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 5151 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);
    scene.flashlightOn = false;
    const spitter = scene.debugSpawnEnemy('spill_spitter', 120, 320);
    spitter.baseSpeed = 78;
    spitter.slowTimerMs = 400;
    spitter.slowFactor = 0.5;
    scene.enemySystem.updateSpillSpitterAI(spitter, 16, 520, 320);
    expect(spitter.body.velocity).toEqual({ x: 39, y: 0 });
  });

  it.each(['windup', 'recover'])('recycles Soda attack visuals from %s without dropping status', (state) => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 5151 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);
    const soda = scene.debugSpawnEnemy('spoiled_soda', 320, 320);
    soda.setPosition(1500, 320);
    soda.aiState = state;
    soda.aiTimerMs = 900;
    soda.foamAccumMs = 30;
    soda.blindTimerMs = 200;
    soda.slowTimerMs = 400;
    soda.attackCooldownMs = 750;
    soda.setAlpha(0.82).setScale(1.5).setRotation(0.3);

    scene.enemySystem.updateEnemies(16);
    expect(soda.aiState).toBe('approach');
    expect(soda.aiTimerMs).toBe(0);
    expect(soda.alpha).toBe(1);
    expect(soda.rotation).toBe(0);
    expect(soda.scaleX).toBe(soda.baseScaleX);
    expect(soda.scaleY).toBe(soda.baseScaleY);
    expect(soda.foamAccumMs).toBe(0);
    expect(soda.blindTimerMs).toBe(184);
    expect(soda.slowTimerMs).toBe(384);
    expect(soda.attackCooldownMs).toBe(750);
  });

  it('triggers Emergency Flash Dash + Strobe Flare, blinds nearby foes, petrifies Mannequins, and enforces cooldown', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 6161 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);

    const flareEvents = [];
    bus.on(EVENTS.DASH_FLARE_TRIGGERED, (e) => flareEvents.push(e));

    const px = scene.player.x;
    const py = scene.player.y;
    scene.aimAngle = 0;
    const mannequin = scene.debugSpawnEnemy('weeping_mannequin', px - 90, py);
    const can = scene.debugSpawnEnemy('expired_can', px + 95, py + 15);

    expect(scene.triggerDashFlare()).toBe(true);
    expect(flareEvents).toHaveLength(1);
    expect(scene.dashCooldownMs).toBeGreaterThan(0);
    expect(scene.invulnTimerMs).toBeGreaterThanOrEqual(280);
    expect(mannequin.isPetrified).toBe(true);
    expect(mannequin.blindTimerMs).toBeGreaterThan(0);
    expect(can.blindTimerMs).toBeGreaterThan(0);

    // Rejects re-trigger while on cooldown
    expect(scene.triggerDashFlare()).toBe(false);
  });

  it('executes Time Loop Anomaly slow->freeze->disperse->recover, grants invulnerability, and resets boss states', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 7272 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);

    const distortions = [];
    bus.on(EVENTS.TIME_DISTORTION, (e) => distortions.push(e));

    const baron = scene.debugSpawnBoss('boss_soda_baron');
    baron.aiState = 'windup';

    const hpBefore = scene.playerStats.hp;
    scene.debugTriggerTimeDistortion();
    expect(scene.timeAnomalyActive).toBe(true);
    expect(scene.timeLoopCount).toBe(1);
    expect(distortions).toHaveLength(1);

    // Player is protected from damage during anomaly
    scene.debugDamagePlayer(40);
    expect(scene.playerStats.hp).toBe(hpBefore);

    // Step through full 2850ms anomaly timeline (32 * 100ms)
    for (let i = 0; i < 32; i += 1) {
      scene.update(0, 100);
    }
    expect(scene.timeAnomalyActive).toBe(false);
    expect(scene.physics.world.resume).toHaveBeenCalled();
    expect(baron.aiState).toBe('approach');
  });

  it('drives player movement via virtual touch input, resets on draft/pause, and fires all 5 Tier 3 Relic weapons', () => {
    const { bus, scene } = bootScene();
    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 8383 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);

    // Virtual joystick vector moves player smoothly
    scene.setVirtualInput({ moveX: 0.85, moveY: -0.25 });
    scene.update(0, 16);
    expect(scene.player.body.velocity.x).toBeGreaterThan(0);
    expect(scene.player.body.velocity.y).toBeLessThan(0);

    // Draft clears virtual input cleanly
    bus.emit(EVENTS.DRAFT_OPENED, { source: 'level_up' });
    expect(scene.virtualInput).toEqual({ moveX: 0, moveY: 0 });

    // Resume with all 5 weapons at Tier 3 Rare Relic and fire across update ticks without errors
    bus.emit(EVENTS.DRAFT_RESOLVED, {
      playerState: {
        hp: 100,
        maxHp: 100,
        moveSpeed: 240,
        damageMultiplier: 1.5,
        cooldownMultiplier: 0.7,
        knockbackMultiplier: 1.4,
        weapons: [
          { id: 'cart', tier: 3, rarity: 'rare' },
          { id: 'pricing_gun', tier: 3, rarity: 'rare' },
          { id: 'mop_spinner', tier: 3, rarity: 'rare' },
          { id: 'barcode_laser', tier: 3, rarity: 'rare' },
          { id: 'can_launcher', tier: 3, rarity: 'rare' },
        ],
      },
    });

    const px = scene.player.x;
    const py = scene.player.y;
    scene.debugSpawnEnemy('expired_can', px + 75, py);
    scene.debugSpawnEnemy('frozen_meal', px + 140, py + 25);
    scene.debugSpawnEnemy('frozen_meal', px - 85, py);
    scene.weaponCooldowns = {
      cart: 0,
      pricing_gun: 0,
      mop_spinner: 0,
      barcode_laser: 0,
      can_launcher: 0,
    };

    expect(() => {
      for (let i = 0; i < 12; i += 1) {
        scene.update(0, 50);
      }
    }).not.toThrow();
    expect(scene.activePuddles.length).toBeGreaterThan(0);
    expect(scene.projectiles.getLength()).toBeGreaterThan(0);
  });

  it('stores all 12 Phase 13 Puregold cutscene, powerup skill, and HUD PNG assets on disk', () => {
    const publicDir = path.join(process.cwd(), 'public');
    const urls = [...Object.values(SKILL_SPRITES), ...Object.values(HUD_ICONS)];
    expect(new Set(urls).size).toBe(12);
    for (const url of urls) {
      const diskPath = path.join(publicDir, url.replace(/^\//, ''));
      expect(fs.existsSync(diskPath), `Missing Phase 13 PNG asset: ${url}`).toBe(true);
    }
  });

  it('plays Puregold Branch #13 exterior arrival pre-cutscene before indoor blackout sequence and skips cleanly', () => {
    const { bus, scene } = bootScene();
    const beats = [];
    bus.on(EVENTS.INTRO_BEAT, (payload) => beats.push(payload));

    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 1313 });
    expect(scene.introActive).toBe(true);
    expect(beats[0].phase).toBe('arrival');
    expect(beats[0].exteriorVisible).toBe(true);
    expect(beats[0].doorOpen).toBe(false);

    // Step across exterior arrival phase (0 -> 4200ms)
    for (let i = 0; i < 40; i += 1) {
      scene.update(0, 100);
    }
    const doorBeat = beats.find((b) => b.phase === 'arrival' && b.doorOpen);
    expect(doorBeat).toBeTruthy();
    expect(doorBeat.exteriorVisible).toBe(true);
    expect(doorBeat.line).toContain('TULOY PO KAYO');
    expect(scene.introElapsedMs).toBeLessThan(INTRO_CONFIG.arrivalDurationMs);

    // Step past arrivalDurationMs (4200ms) -> transitions seamlessly to indoor Puregold shopping cutscene
    scene.update(0, 100);
    scene.update(0, 100);
    scene.update(0, 100);
    const indoorClosing = beats.find((b) => b.phase === 'closing');
    expect(indoorClosing).toBeTruthy();
    expect(indoorClosing.exteriorVisible).toBe(false);

    // Verify skipping directly during exterior arrival still enters active combat immediately
    const fresh = bootScene();
    const freshBeats = [];
    fresh.bus.on(EVENTS.INTRO_BEAT, (payload) => freshBeats.push(payload));
    fresh.bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 1414 });
    fresh.scene.update(0, 100);
    expect(freshBeats.at(-1).phase).toBe('arrival');
    fresh.bus.emit(EVENTS.INTRO_SKIP_REQUESTED);
    const snap = fresh.scene.getDebugSnapshot();
    expect(snap.introActive).toBe(false);
    expect(snap.combatActive).toBe(true);
    expect(snap.flashlightOn).toBe(true);
  });

  it('triggers Hyper Markdown Fever at 35 kills, vacuums magnetic pickups, supports powerups, hit-stop, and level-up shockwave', () => {
    const collectPickup = vi.fn();
    const bus = new EventBus();
    const runState = { sfxMuted: false, collectPickup };
    const scene = new ArenaScene({ bus, runState });
    scene.init({ bus, runState });
    scene.preload();
    scene.create();

    const comboEvents = [];
    const feverEvents = [];
    const collectedEvents = [];
    bus.on(EVENTS.COMBO_UPDATED, (e) => comboEvents.push(e));
    bus.on(EVENTS.FEVER_TRIGGERED, (e) => feverEvents.push(e));
    bus.on(EVENTS.PICKUP_COLLECTED, (e) => collectedEvents.push(e));

    bus.emit(EVENTS.START_NEW_RUN, { starterWeaponId: 'cart', seed: 1515 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);

    // 1. Kill 35 enemies -> hits Hyper Markdown Fever overdrive
    for (let i = 0; i < COMBO_CONFIG.feverThreshold; i += 1) {
      scene.registerCombatKill(scene.player.x + 60, scene.player.y);
    }
    expect(feverEvents).toHaveLength(1);
    expect(scene.getDebugSnapshot().feverActive).toBe(true);
    expect(scene.getDebugSnapshot().comboCount).toBe(COMBO_CONFIG.feverThreshold);

    // Fever boosts player movement speed during update
    scene.keys.right.isDown = true;
    scene.update(0, 16);
    expect(scene.player.body.velocity.x).toBeCloseTo(
      scene.playerStats.moveSpeed * COMBO_CONFIG.feverMoveSpeedMult,
      0
    );
    scene.keys.right.isDown = false;

    // 2. Defeating an enemy spawns magnetic drops and magnet vacuum pulls them to the player
    const coinBefore = scene.activePickups.length;
    const can = scene.debugSpawnEnemy('expired_can', scene.player.x + 210, scene.player.y);
    scene._damageEnemy(can, can.hp + 10);
    expect(scene.activePickups.length).toBeGreaterThan(coinBefore);

    scene.pickupSystem.spawnPickup('xp_gem', scene.player.x + 260, scene.player.y, 12);
    scene.pickupSystem.spawnPickup('coin', scene.player.x + 240, scene.player.y, 8);
    scene.pickupSystem.spawnPickup('battery', scene.player.x + 12, scene.player.y, 0);
    scene.dashCooldownMs = 3000;
    scene.pickupSystem.triggerMagnetVacuum();

    for (let i = 0; i < 20; i += 1) {
      scene.update(0, 50);
    }
    expect(collectPickup).toHaveBeenCalled();
    expect(scene.dashCooldownMs).toBe(0);
    expect(collectedEvents.some((e) => e.kind === 'battery')).toBe(true);

    // 3. Critical hits & throttled hit-stop decay cleanly
    const critSpy = vi.spyOn(scene, 'runRandom').mockReturnValue(0.01);
    try {
      const roll = scene.rollCritDamage(20);
      expect(roll.isCrit).toBe(true);
      expect(roll.damage).toBe(Math.round(20 * COMBO_CONFIG.critMultiplier));
    } finally {
      critSpy.mockRestore();
    }

    expect(scene.triggerHitStop(28)).toBe(true);
    expect(scene._hitStopMs).toBe(28);
    scene.update(0, 40);
    expect(scene._hitStopMs).toBe(0);

    // 4. DRAFT_RESOLVED protective shockwave pushes nearby enemy away and grants grace i-frames
    const nearMob = scene.debugSpawnEnemy('expired_can', scene.player.x + 55, scene.player.y);
    bus.emit(EVENTS.DRAFT_OPENED, { source: 'level_up' });
    scene.invulnTimerMs = 0;
    bus.emit(EVENTS.DRAFT_RESOLVED, {
      playerState: {
        hp: 80,
        maxHp: 80,
        moveSpeed: 192,
        weapons: [{ id: 'cart', tier: 1, rarity: 'common' }],
      },
    });
    expect(scene.invulnTimerMs).toBeGreaterThanOrEqual(480);
    expect(nearMob.knockbackTimerMs).toBeGreaterThan(0);

    // 5. Combo decays smoothly back to 0 when decayMs elapses without new kills
    scene.feverTimerMs = 0;
    scene.comboCount = 12;
    scene.comboDecayMs = 150;
    scene.update(0, 100);
    scene.update(0, 100);
    expect(comboEvents.at(-1).comboCount).toBe(0);
  });

  it('protects virtual/touch aim from synthetic mousemove and adapts camera zoom & lighting mask on portrait resize', () => {
    const { bus, scene } = bootScene();

    // Provide a minimal CanvasTexture mock so LightingRenderer can resize masks dynamically
    scene.textures.createCanvas = (key, w, h) => {
      const ctx = {
        globalCompositeOperation: 'source-over',
        fillStyle: '#000',
        clearRect: vi.fn(),
        fillRect: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        closePath: vi.fn(),
        clip: vi.fn(),
        arc: vi.fn(),
        fill: vi.fn(),
        createRadialGradient: () => ({ addColorStop: vi.fn() }),
      };
      const tex = {
        key,
        width: w,
        height: h,
        getContext: () => ctx,
        refresh: vi.fn(),
      };
      scene._texMap.set(key, tex);
      return tex;
    };
    scene.textures.remove = (key) => {
      scene._texMap.delete(key);
    };
    scene.lightingRenderer.initOverlays();

    bus.emit(EVENTS.START_NEW_RUN, { weaponId: 'cart', floorId: 'main_market', seed: 777 });
    bus.emit(EVENTS.INTRO_SKIP_REQUESTED);

    // 1. Touch aim protection: virtual stick input locks out immediate synthetic mousemove
    scene.setVirtualInput({ moveX: 1, moveY: 0 });
    expect(scene._aimMode).toBe('keyboard');
    scene._onPointerMove({
      wasTouch: false,
      isDown: false,
      x: 50,
      y: 50,
    });
    expect(scene._aimMode).toBe('keyboard');

    // Intentional canvas touch drag (wasTouch && isDown) updates aim
    scene._onPointerMove({
      wasTouch: true,
      isDown: true,
      x: 900,
      y: 120,
      worldX: scene.player.x,
      worldY: scene.player.y - 200,
    });
    expect(scene._aimMode).toBe('mouse');

    // Released touch pointer smoothly returns aim to movement facing on next update
    scene.input.activePointer = { wasTouch: true, isDown: false };
    scene._updateAimAngle(16);
    expect(scene._aimMode).toBe('keyboard');

    // 2. Portrait viewport resize increases zoom to keep chunk view bounded and updates aspect-matched masks
    expect(scene.lightingRenderer._maskW).toBe(384);
    expect(scene.lightingRenderer._maskH).toBeLessThan(384);

    scene._handleViewportResize({ width: 1120, height: 2424 });
    expect(scene.cameras.main.width).toBe(1120);
    expect(scene.cameras.main.height).toBe(2424);
    expect(scene.cameras.main.zoom).toBeGreaterThan(CAMERA_CONFIG.combatZoom);
    // Vertical visible span should comfortably fit inside the 3x3 chunk radius (3 * 1024)
    expect(2424 / scene.cameras.main.zoom).toBeLessThan(1600);

    expect(scene.lightingRenderer._maskH).toBe(384);
    expect(scene.lightingRenderer._maskW).toBeLessThan(scene.lightingRenderer._maskH);
    expect(scene.darknessOverlay.x).toBe(560);
    expect(scene.darknessOverlay.y).toBe(1212);
  });
});
