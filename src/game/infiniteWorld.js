import { CHUNK_CONFIG, STORE_FLOORS } from '../config/catalog.js';

export { CHUNK_CONFIG };

// Each plan owns its register geometry and the space reserved for its approach.
const CHECKOUT_PLANS = [
  { id: 'front_register', turns: 0, register: [11, 9, 2, 2], breakerX: 418, lightX: 465, stalkerX: 550, exits: [405, 220] },
  { id: 'returns_corner', turns: 1, register: [10, 10, 2, 2], breakerX: 438, lightX: 483, stalkerX: 567, exits: [452, 248] },
  { id: 'express_bank', turns: 2, register: [12, 9, 2, 3], breakerX: 398, lightX: 452, stalkerX: 541, exits: [475, 180] },
];

const CHECKOUT_DESTINATIONS = [
  { floorId: 'cold_storage', sign: 'B1 COLD STORAGE', reward: '+20 HP ON ARRIVAL', color: 0x7dd3fc },
  { floorId: 'stockroom', sign: '2F RECEIVING', reward: 'GUARDED SUPPLY CHEST', color: 0xfbbf24 },
];

function buildCheckout(seed) {
  const plan = CHECKOUT_PLANS[hashString(`checkout:${seed ?? 1}`) % CHECKOUT_PLANS.length];
  const { chunkPx, tileSize } = CHUNK_CONFIG;
  const point = (x, y) => {
    for (let i = 0; i < plan.turns; i += 1) [x, y] = [chunkPx - y, x];
    return { x, y };
  };
  const bounds = (left, top, right, bottom) => {
    const a = point(left, top);
    const b = point(right, bottom);
    return {
      left: Math.min(a.x, b.x), top: Math.min(a.y, b.y),
      right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y),
    };
  };
  const [col, row, width, height] = plan.register;
  const rack = bounds(col * tileSize, row * tileSize, (col + width) * tileSize, (row + height) * tileSize);
  return {
    id: plan.id,
    lane: bounds(380, 280, 600, 488),
    approaches: bounds(340, 280, 640, 488),
    // Crossing this one edge from the plaza starts the optional encounter.
    entryAxis: plan.turns === 1 ? 'y' : 'x',
    entryDirection: plan.turns === 2 ? -1 : 1,
    mannequin: point(plan.stalkerX, 310),
    breaker: point(plan.breakerX, 313),
    light: { ...point(plan.lightX, 317), radius: 65 },
    junction: point(580, 313),
    escalators: CHECKOUT_DESTINATIONS.map((destination, i) => ({
      ...destination, ...point(580, plan.exits[i]),
    })),
    shelf: {
      col: rack.left / tileSize, row: rack.top / tileSize,
      wCols: (rack.right - rack.left) / tileSize, hRows: (rack.bottom - rack.top) / tileSize,
      fixture: 'shelf_register_booth',
    },
  };
}

export const OBSTACLE_FIXTURES = {
  shelf_dry: { id: 'shelf_dry', department: 'DRY GOODS', color: '#d97706' },
  shelf_snacks: { id: 'shelf_snacks', department: 'SNACKS', color: '#ef4444' },
  shelf_beverages: { id: 'shelf_beverages', department: 'BEVERAGES', color: '#0ea5e9' },
  shelf_frozen: { id: 'shelf_frozen', department: 'FROZEN', color: '#06b6d4' },
  shelf_clearance: { id: 'shelf_clearance', department: 'CLEARANCE', color: '#eab308' },
  shelf_produce: { id: 'shelf_produce', department: 'PRODUCE', color: '#16a34a' },
  shelf_checkout: { id: 'shelf_checkout', department: 'CHECKOUT', color: '#334155' },
  shelf_pallet: { id: 'shelf_pallet', department: 'BULK PALLET', color: '#b45309' },
  shelf_endcap: { id: 'shelf_endcap', department: 'PROMO ENDCAP', color: '#15803d' },
  shelf_deli_counter: { id: 'shelf_deli_counter', department: 'HOT DELI', color: '#ea580c' },
  shelf_seafood_ice: { id: 'shelf_seafood_ice', department: 'WET ICE BED', color: '#0891b2' },
  shelf_promo_bin: { id: 'shelf_promo_bin', department: 'SUKI PROMO BIN', color: '#eab308' },
  shelf_register_booth: { id: 'shelf_register_booth', department: 'SUKI REGISTER', color: '#16a34a' },
};

export const FLOOR_DEPARTMENT_PROFILES = {
  main_market: {
    fixtures: [
      'shelf_dry',
      'shelf_snacks',
      'shelf_beverages',
      'shelf_clearance',
      'shelf_produce',
      'shelf_checkout',
      'shelf_endcap',
      'shelf_promo_bin',
      'shelf_register_booth',
    ],
    zones: [
      'grocery_aisles',
      'grocery_aisles',
      'checkout_bank',
      'fresh_market_plaza',
      'freezer_corridor',
      'promo_atrium',
    ],
    accentTypes: ['aisle_stripe', 'checkout_lane', 'promo_mat', 'queue_chevron'],
  },
  cold_storage: {
    fixtures: [
      'shelf_frozen',
      'shelf_frozen',
      'shelf_beverages',
      'shelf_clearance',
      'shelf_pallet',
      'shelf_seafood_ice',
    ],
    zones: ['freezer_corridor', 'freezer_corridor', 'wholesale_bay', 'fresh_market_plaza'],
    accentTypes: ['aisle_stripe', 'caution_mat', 'wet_tile'],
  },
  stockroom: {
    fixtures: [
      'shelf_pallet',
      'shelf_pallet',
      'shelf_dry',
      'shelf_clearance',
      'shelf_beverages',
      'shelf_endcap',
    ],
    zones: ['wholesale_bay', 'wholesale_bay', 'grocery_aisles', 'promo_atrium'],
    accentTypes: ['caution_mat', 'aisle_stripe', 'promo_mat'],
  },
  deli_bakery: {
    fixtures: [
      'shelf_deli_counter',
      'shelf_produce',
      'shelf_snacks',
      'shelf_checkout',
      'shelf_beverages',
      'shelf_dry',
      'shelf_promo_bin',
    ],
    zones: ['deli_bakery_court', 'deli_bakery_court', 'fresh_market_plaza', 'checkout_bank'],
    accentTypes: ['checkout_lane', 'aisle_stripe', 'promo_mat'],
  },
  wet_produce: {
    fixtures: [
      'shelf_seafood_ice',
      'shelf_produce',
      'shelf_deli_counter',
      'shelf_promo_bin',
      'shelf_frozen',
    ],
    zones: ['fresh_market_plaza', 'fresh_market_plaza', 'deli_bakery_court', 'promo_atrium'],
    accentTypes: ['wet_tile', 'aisle_stripe', 'promo_mat'],
  },
  checkout_concourse: {
    fixtures: [
      'shelf_register_booth',
      'shelf_checkout',
      'shelf_promo_bin',
      'shelf_endcap',
      'shelf_pallet',
      'shelf_clearance',
    ],
    zones: ['checkout_bank', 'checkout_bank', 'promo_atrium', 'wholesale_bay'],
    accentTypes: ['checkout_lane', 'queue_chevron', 'promo_mat', 'caution_mat'],
  },
};

const QUADRANT_ORIGINS = [
  { id: 'NW', ox: 2, oy: 2 },
  { id: 'NE', ox: 9, oy: 2 },
  { id: 'SW', ox: 2, oy: 9 },
  { id: 'SE', ox: 9, oy: 9 },
];

export const ZONE_BLUEPRINTS = {
  grocery_aisles: {
    label: 'GROCERY AISLE',
    buildQuadrants(rng, profile) {
      const vertical = rng() < 0.55;
      const racks = profile.fixtures.filter((f) =>
        ['shelf_dry', 'shelf_snacks', 'shelf_beverages', 'shelf_clearance'].includes(f)
      );
      const rackPool = racks.length > 0 ? racks : ['shelf_dry', 'shelf_snacks', 'shelf_beverages'];
      const endcaps = ['shelf_endcap', 'shelf_promo_bin'];
      const map = {};

      for (const quad of QUADRANT_ORIGINS) {
        const f1 = rackPool[Math.floor(rng() * rackPool.length)];
        const f2 = rackPool[Math.floor(rng() * rackPool.length)];
        const endcap = endcaps[Math.floor(rng() * endcaps.length)];
        const useEndcap = rng() < 0.52;

        if (vertical) {
          if (useEndcap && (quad.id === 'NW' || quad.id === 'NE')) {
            map[quad.id] = [
              { col: 0, row: 0, wCols: 1, hRows: 2, fixture: f1 },
              { col: 3, row: 0, wCols: 2, hRows: 2, fixture: f2 },
              { col: 0, row: 4, wCols: 2, hRows: 1, fixture: endcap },
              { col: 4, row: 4, wCols: 1, hRows: 1, fixture: 'shelf_promo_bin' },
            ];
          } else if (useEndcap && (quad.id === 'SW' || quad.id === 'SE')) {
            map[quad.id] = [
              { col: 0, row: 0, wCols: 2, hRows: 1, fixture: endcap },
              { col: 4, row: 0, wCols: 1, hRows: 1, fixture: 'shelf_promo_bin' },
              { col: 0, row: 3, wCols: 1, hRows: 2, fixture: f1 },
              { col: 3, row: 3, wCols: 2, hRows: 2, fixture: f2 },
            ];
          } else {
            map[quad.id] = [
              { col: 0, row: 0, wCols: 1, hRows: 4, fixture: f1 },
              { col: 3, row: 0, wCols: 2, hRows: 4, fixture: f2 },
            ];
          }
        } else if (useEndcap && (quad.id === 'NW' || quad.id === 'SW')) {
          map[quad.id] = [
            { col: 0, row: 0, wCols: 2, hRows: 1, fixture: f1 },
            { col: 0, row: 3, wCols: 2, hRows: 2, fixture: f2 },
            { col: 4, row: 0, wCols: 1, hRows: 2, fixture: endcap },
            { col: 4, row: 4, wCols: 1, hRows: 1, fixture: 'shelf_promo_bin' },
          ];
        } else if (useEndcap) {
          map[quad.id] = [
            { col: 0, row: 0, wCols: 1, hRows: 2, fixture: endcap },
            { col: 0, row: 4, wCols: 1, hRows: 1, fixture: 'shelf_promo_bin' },
            { col: 3, row: 0, wCols: 2, hRows: 1, fixture: f1 },
            { col: 3, row: 3, wCols: 2, hRows: 2, fixture: f2 },
          ];
        } else {
          map[quad.id] = [
            { col: 0, row: 0, wCols: 4, hRows: 1, fixture: f1 },
            { col: 0, row: 3, wCols: 4, hRows: 2, fixture: f2 },
          ];
        }
      }
      return map;
    },
  },
  checkout_bank: {
    label: 'CHECKOUT LANES',
    buildQuadrants(rng) {
      const vertical = rng() < 0.65;
      const map = {};
      for (const quad of QUADRANT_ORIGINS) {
        if (vertical) {
          map[quad.id] = [
            { col: 0, row: 0, wCols: 1, hRows: 2, fixture: 'shelf_register_booth' },
            { col: 3, row: 0, wCols: 1, hRows: 2, fixture: 'shelf_checkout' },
            { col: 0, row: 4, wCols: 2, hRows: 1, fixture: 'shelf_promo_bin' },
            { col: 4, row: 4, wCols: 1, hRows: 1, fixture: 'shelf_endcap' },
          ];
        } else {
          map[quad.id] = [
            { col: 0, row: 0, wCols: 4, hRows: 1, fixture: 'shelf_register_booth' },
            { col: 0, row: 3, wCols: 4, hRows: 1, fixture: 'shelf_checkout' },
          ];
        }
      }
      return map;
    },
  },
  fresh_market_plaza: {
    label: 'FRESH PRODUCE & WET BAR',
    buildQuadrants() {
      return {
        NW: [
          { col: 0, row: 0, wCols: 4, hRows: 1, fixture: 'shelf_seafood_ice' },
          { col: 1, row: 3, wCols: 3, hRows: 2, fixture: 'shelf_produce' },
        ],
        NE: [
          { col: 1, row: 0, wCols: 4, hRows: 1, fixture: 'shelf_seafood_ice' },
          { col: 1, row: 3, wCols: 3, hRows: 2, fixture: 'shelf_produce' },
        ],
        SW: [
          { col: 1, row: 0, wCols: 3, hRows: 2, fixture: 'shelf_produce' },
          { col: 0, row: 4, wCols: 4, hRows: 1, fixture: 'shelf_seafood_ice' },
        ],
        SE: [
          { col: 1, row: 0, wCols: 3, hRows: 2, fixture: 'shelf_produce' },
          { col: 1, row: 4, wCols: 4, hRows: 1, fixture: 'shelf_seafood_ice' },
        ],
      };
    },
  },
  deli_bakery_court: {
    label: 'DELI & BAKERY COURT',
    buildQuadrants(rng) {
      const pastryFix = rng() < 0.5 ? 'shelf_snacks' : 'shelf_beverages';
      return {
        NW: [
          { col: 0, row: 0, wCols: 1, hRows: 4, fixture: 'shelf_deli_counter' },
          { col: 3, row: 1, wCols: 2, hRows: 3, fixture: pastryFix },
        ],
        NE: [
          { col: 0, row: 1, wCols: 2, hRows: 3, fixture: 'shelf_promo_bin' },
          { col: 4, row: 0, wCols: 1, hRows: 4, fixture: 'shelf_deli_counter' },
        ],
        SW: [
          { col: 0, row: 0, wCols: 1, hRows: 4, fixture: 'shelf_deli_counter' },
          { col: 3, row: 1, wCols: 2, hRows: 3, fixture: 'shelf_snacks' },
        ],
        SE: [
          { col: 0, row: 1, wCols: 2, hRows: 3, fixture: 'shelf_beverages' },
          { col: 4, row: 0, wCols: 1, hRows: 4, fixture: 'shelf_deli_counter' },
        ],
      };
    },
  },
  freezer_corridor: {
    label: 'COLD BUNKER AISLE',
    buildQuadrants(rng) {
      const horizontal = rng() < 0.45;
      const map = {};
      for (const quad of QUADRANT_ORIGINS) {
        if (horizontal) {
          map[quad.id] = [
            { col: 0, row: 0, wCols: 4, hRows: 2, fixture: 'shelf_frozen' },
            { col: 0, row: 4, wCols: 4, hRows: 1, fixture: 'shelf_beverages' },
          ];
        } else {
          map[quad.id] = [
            { col: 0, row: 0, wCols: 2, hRows: 4, fixture: 'shelf_frozen' },
            { col: 4, row: 0, wCols: 1, hRows: 4, fixture: 'shelf_frozen' },
          ];
        }
      }
      return map;
    },
  },
  wholesale_bay: {
    label: 'SUKI WHOLESALE BAY',
    buildQuadrants(rng) {
      const wideMode = rng() < 0.5;
      const map = {};
      for (const quad of QUADRANT_ORIGINS) {
        if (wideMode) {
          map[quad.id] = [
            { col: 0, row: 0, wCols: 4, hRows: 2, fixture: 'shelf_pallet' },
            { col: 0, row: 4, wCols: 3, hRows: 1, fixture: 'shelf_clearance' },
          ];
        } else {
          map[quad.id] = [
            { col: 0, row: 0, wCols: 2, hRows: 3, fixture: 'shelf_pallet' },
            { col: 4, row: 0, wCols: 1, hRows: 4, fixture: 'shelf_dry' },
          ];
        }
      }
      return map;
    },
  },
  promo_atrium: {
    label: 'PUREGOLD PROMO FOYER',
    buildQuadrants() {
      return {
        NW: [{ col: 0, row: 0, wCols: 2, hRows: 2, fixture: 'shelf_promo_bin' }],
        NE: [{ col: 3, row: 0, wCols: 2, hRows: 2, fixture: 'shelf_endcap' }],
        SW: [{ col: 0, row: 3, wCols: 2, hRows: 2, fixture: 'shelf_checkout' }],
        SE: [{ col: 3, row: 3, wCols: 2, hRows: 2, fixture: 'shelf_register_booth' }],
      };
    },
  },
};

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Preserves first-floor and numeric-seed layouts while mixing named seeds for later floors. */
export function deriveFloorSeed(runSeed, floorNumber) {
  if (floorNumber <= 1) return runSeed ?? 1;
  const base = typeof runSeed === 'string' ? hashString(runSeed) : (runSeed ?? 1);
  return (base + (floorNumber - 1) * 131071) >>> 0 || 1;
}

function createChunkRng(seed, floorId, cx, cy) {
  let state = hashString(`${seed ?? 1}:${floorId || 'main_market'}:${cx}:${cy}`) || 1;
  return function rng() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Converts world pixel coordinates to integer chunk coordinates.
 * @param {number} worldX
 * @param {number} worldY
 * @returns {{ cx: number, cy: number }}
 */
export function worldToChunk(worldX, worldY) {
  const chunkPx = CHUNK_CONFIG.chunkPx;
  return {
    cx: Math.floor((Number(worldX) || 0) / chunkPx),
    cy: Math.floor((Number(worldY) || 0) / chunkPx),
  };
}

/**
 * Formats deterministic string map key for chunk `(cx, cy)`.
 * @param {number} cx
 * @param {number} cy
 * @returns {string}
 */
export function chunkKey(cx, cy) {
  return `${cx},${cy}`;
}

function overlapsCentralPlaza(col, row, wCols, hRows) {
  // Chunk (0, 0) protects central 4x4 tiles (tx 6..9, ty 6..9) around (320, 320).
  return col <= 9 && col + wCols - 1 >= 6 && row <= 9 && row + hRows - 1 >= 6;
}

function createEmptyChunkGrid(size) {
  const grid = [];
  for (let ty = 0; ty < size; ty += 1) {
    grid.push(new Array(size).fill('floor'));
  }
  return grid;
}

function selectZoneType(floorId, cx, cy, rng, profile) {
  if (cx === 0 && cy === 0 && (floorId === 'main_market' || floorId === 'checkout_concourse')) {
    return 'promo_atrium';
  }
  const zones = profile.zones || ['grocery_aisles'];
  return zones[Math.floor(rng() * zones.length)];
}

function buildFloorAccents(grid, obstacles, floorId, zoneType, rng) {
  const size = CHUNK_CONFIG.tilesPerChunk;
  const tileSize = CHUNK_CONFIG.tileSize;
  const floorCfg = STORE_FLOORS[floorId] || STORE_FLOORS.main_market;
  const accents = [];
  const used = new Set();

  const addAccent = (tx, ty, type, orientation = 'horizontal') => {
    if (tx < 0 || tx >= size || ty < 0 || ty >= size) return;
    if (grid[ty]?.[tx] !== 'floor') return;
    const key = `${tx},${ty}`;
    if (used.has(key)) return;
    used.add(key);
    accents.push({
      tx,
      ty,
      x: tx * tileSize + tileSize / 2,
      y: ty * tileSize + tileSize / 2,
      type,
      orientation,
      color: floorCfg.aisleStripe,
    });
  };

  if (zoneType === 'promo_atrium') {
    for (const [tx, ty] of [
      [7, 6],
      [8, 6],
      [7, 9],
      [8, 9],
    ]) {
      addAccent(tx, ty, 'promo_mat', 'horizontal');
    }
    addAccent(6, 7, 'queue_chevron', 'horizontal');
    addAccent(9, 8, 'queue_chevron', 'horizontal');
  }

  for (const ty of [1, 7, 8, 14]) {
    for (const tx of [3, 4, 11, 12]) {
      if (rng() < 0.42) {
        addAccent(tx, ty, 'aisle_stripe', 'horizontal');
      }
    }
  }
  for (const tx of [1, 7, 8, 14]) {
    for (const ty of [3, 4, 11, 12]) {
      if (rng() < 0.42) {
        addAccent(tx, ty, 'aisle_stripe', 'vertical');
      }
    }
  }

  for (const obs of obstacles) {
    if (obs.textureKey === 'shelf_checkout' || obs.textureKey === 'shelf_register_booth') {
      addAccent(obs.col, obs.row + obs.hRows, 'checkout_lane', 'horizontal');
      addAccent(obs.col, obs.row - 1, 'queue_chevron', 'vertical');
    } else if (obs.textureKey === 'shelf_seafood_ice' || obs.textureKey === 'shelf_produce') {
      addAccent(obs.col, obs.row - 1, 'wet_tile', 'horizontal');
      addAccent(obs.col, obs.row + obs.hRows, 'wet_tile', 'horizontal');
    } else if (
      obs.textureKey === 'shelf_endcap' ||
      obs.textureKey === 'shelf_promo_bin' ||
      obs.textureKey === 'shelf_deli_counter'
    ) {
      addAccent(obs.col, obs.row + obs.hRows, 'promo_mat', 'horizontal');
    } else if (obs.textureKey === 'shelf_pallet' || (floorId === 'stockroom' && rng() < 0.4)) {
      addAccent(obs.col, obs.row - 1, 'caution_mat', 'horizontal');
    }
  }

  return accents;
}

/**
 * Generates a deterministic 16x16 architecturally zoned supermarket chunk at `(cx, cy)`.
 * Guarantees 2-tile walkable edges on all 4 sides (forming 4-tile cross-chunk boulevards),
 * 2-tile central cross-aisles, zero dead-end cages, and a clear 4x4 central plaza at `(0, 0)`.
 *
 * @param {number|string} seed
 * @param {string} [floorId='main_market']
 * @param {number} [cx=0]
 * @param {number} [cy=0]
 * @returns {object}
 */
export function generateChunk(seed, floorId = 'main_market', cx = 0, cy = 0) {
  const safeFloorId = STORE_FLOORS[floorId] ? floorId : 'main_market';
  const rng = createChunkRng(seed, safeFloorId, cx, cy);
  const { tilesPerChunk, tileSize, chunkPx } = CHUNK_CONFIG;
  const grid = createEmptyChunkGrid(tilesPerChunk);
  const profile = FLOOR_DEPARTMENT_PROFILES[safeFloorId] || FLOOR_DEPARTMENT_PROFILES.main_market;
  const isOriginChunk = cx === 0 && cy === 0;
  const checkout = isOriginChunk && safeFloorId === 'main_market' ? buildCheckout(seed) : null;

  const zoneType = selectZoneType(safeFloorId, cx, cy, rng, profile);
  const blueprint = ZONE_BLUEPRINTS[zoneType] || ZONE_BLUEPRINTS.grocery_aisles;
  const quadrantSpec = blueprint.buildQuadrants(rng, profile);
  const aisleNumber = (Math.abs(cx * 7 + cy * 11) % 18) + 1;
  const zoneLabel =
    zoneType === 'grocery_aisles'
      ? `AISLE ${String(aisleNumber).padStart(2, '0')} · ${STORE_FLOORS[safeFloorId].code}`
      : `${blueprint.label} · ${STORE_FLOORS[safeFloorId].code}`;

  const obstacles = [];
  let obsIdx = 0;

  for (const quad of QUADRANT_ORIGINS) {
    // Occasionally leave one non-origin quadrant open as a promotional court (~8%)
    if (!isOriginChunk && rng() < 0.08) continue;

    const rawBlocks = quadrantSpec[quad.id] || [];
    let worldBlocks = rawBlocks.map((b) => ({
      col: quad.ox + b.col,
      row: quad.oy + b.row,
      wCols: b.wCols,
      hRows: b.hRows,
      fixture: b.fixture,
    }));
    const shelf = checkout?.shelf;
    if (shelf && (shelf.col >= 9) === (quad.ox >= 9) && (shelf.row >= 9) === (quad.oy >= 9)) {
      worldBlocks = [shelf];
    }

    if (
      isOriginChunk &&
      worldBlocks.some((b) => overlapsCentralPlaza(b.col, b.row, b.wCols, b.hRows))
    ) {
      const safeCol = quad.ox === 2 ? 2 : 12;
      const safeRow = quad.oy === 2 ? 2 : 12;
      const fallbackFixture =
        worldBlocks[0]?.fixture || profile.fixtures[Math.floor(rng() * profile.fixtures.length)];
      worldBlocks = [
        { col: safeCol, row: safeRow, wCols: 2, hRows: 2, fixture: fallbackFixture },
      ];
    }

    for (const block of worldBlocks) {
      const fixtureId =
        block.fixture && OBSTACLE_FIXTURES[block.fixture]
          ? block.fixture
          : profile.fixtures[Math.floor(rng() * profile.fixtures.length)];
      const meta = OBSTACLE_FIXTURES[fixtureId] || OBSTACLE_FIXTURES.shelf_dry;

      for (let ty = block.row; ty < block.row + block.hRows; ty += 1) {
        for (let tx = block.col; tx < block.col + block.wCols; tx += 1) {
          grid[ty][tx] = 'shelf';
        }
      }

      obsIdx += 1;
      const worldX = cx * chunkPx + block.col * tileSize;
      const worldY = cy * chunkPx + block.row * tileSize;

      obstacles.push({
        id: `chunk_${cx}_${cy}_obs_${obsIdx}`,
        col: block.col,
        row: block.row,
        wCols: block.wCols,
        hRows: block.hRows,
        x: worldX,
        y: worldY,
        width: block.wCols * tileSize,
        height: block.hRows * tileSize,
        fixtureId: meta.id,
        textureKey: meta.id,
        department: meta.department,
        color: meta.color,
      });
    }
  }

  const floorAccents = buildFloorAccents(grid, obstacles, safeFloorId, zoneType, rng).map((a) => ({
    ...a,
    worldX: cx * chunkPx + a.x,
    worldY: cy * chunkPx + a.y,
  }));

  return {
    seed,
    floorId: safeFloorId,
    zoneType,
    zoneLabel,
    aisleNumber,
    cx,
    cy,
    key: chunkKey(cx, cy),
    worldX: cx * chunkPx,
    worldY: cy * chunkPx,
    tilesPerChunk,
    tileSize,
    chunkPx,
    grid,
    obstacles,
    floorAccents,
    ...(checkout ? { checkout } : {}),
  };
}

/**
 * Validates chunk layout guarantees: 16x16 grid, clear 2-tile outer boulevards,
 * clear 2-tile central cross-aisles, open 4x4 spawn plaza at (0,0), zero pinch gaps,
 * and 100% BFS floor connectivity.
 *
 * @param {object} chunk
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateChunk(chunk) {
  const errors = [];
  const expectedSize = CHUNK_CONFIG.tilesPerChunk;

  if (!chunk || !Array.isArray(chunk.grid)) {
    return { valid: false, errors: ['Missing chunk grid'] };
  }
  if (
    chunk.grid.length !== expectedSize ||
    chunk.grid.some((r) => !Array.isArray(r) || r.length !== expectedSize)
  ) {
    return { valid: false, errors: [`Chunk grid must be ${expectedSize}x${expectedSize}`] };
  }

  const { grid, cx, cy, obstacles } = chunk;
  const isSolid = (tx, ty) => grid[ty]?.[tx] !== 'floor';

  for (let ty = 0; ty < expectedSize; ty += 1) {
    for (let tx = 0; tx < expectedSize; tx += 1) {
      const mustBeAisle =
        tx <= 1 ||
        tx >= expectedSize - 2 ||
        ty <= 1 ||
        ty >= expectedSize - 2 ||
        tx === 7 ||
        tx === 8 ||
        ty === 7 ||
        ty === 8;

      if (mustBeAisle && grid[ty][tx] !== 'floor') {
        errors.push(`Required boulevard/cross-aisle tile blocked at (${tx}, ${ty})`);
      }

      if (cx === 0 && cy === 0 && tx >= 6 && tx <= 9 && ty >= 6 && ty <= 9 && grid[ty][tx] !== 'floor') {
        errors.push(`Spawn plaza (0,0) obstructed at (${tx}, ${ty})`);
      }
    }
  }

  for (let ty = 1; ty < expectedSize - 1; ty += 1) {
    for (let tx = 1; tx < expectedSize - 1; tx += 1) {
      if (grid[ty][tx] === 'floor') {
        if (isSolid(tx - 1, ty) && isSolid(tx + 1, ty)) {
          errors.push(`1-tile horizontal pinch at (${tx}, ${ty})`);
        }
        if (isSolid(tx, ty - 1) && isSolid(tx, ty + 1)) {
          errors.push(`1-tile vertical pinch at (${tx}, ${ty})`);
        }
      }
    }
  }

  for (let ty = 0; ty < expectedSize - 1; ty += 1) {
    for (let tx = 0; tx < expectedSize - 1; tx += 1) {
      const tl = isSolid(tx, ty);
      const tr = isSolid(tx + 1, ty);
      const bl = isSolid(tx, ty + 1);
      const br = isSolid(tx + 1, ty + 1);
      if ((tl && br && !tr && !bl) || (tr && bl && !tl && !br)) {
        errors.push(`Diagonal 1-tile corner pinch at (${tx}, ${ty})`);
      }
    }
  }

  let totalFloor = 0;
  for (let ty = 0; ty < expectedSize; ty += 1) {
    for (let tx = 0; tx < expectedSize; tx += 1) {
      if (grid[ty][tx] === 'floor') totalFloor += 1;
    }
  }

  const visited = new Set();
  if (grid[0][0] === 'floor') {
    const queue = [[0, 0]];
    visited.add('0,0');
    let head = 0;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    while (head < queue.length) {
      const [x, y] = queue[head];
      head += 1;
      for (const [dx, dy] of dirs) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= expectedSize || ny < 0 || ny >= expectedSize) continue;
        if (grid[ny][nx] !== 'floor') continue;
        const key = `${nx},${ny}`;
        if (!visited.has(key)) {
          visited.add(key);
          queue.push([nx, ny]);
        }
      }
    }
  }
  if (visited.size !== totalFloor) {
    errors.push(`Floor disconnected: ${visited.size}/${totalFloor} reachable`);
  }

  if (Array.isArray(obstacles)) {
    for (let i = 0; i < obstacles.length; i += 1) {
      for (let j = i + 1; j < obstacles.length; j += 1) {
        const a = obstacles[i];
        const b = obstacles[j];
        const gapX = Math.max(a.col - (b.col + b.wCols), b.col - (a.col + a.wCols));
        const gapY = Math.max(a.row - (b.row + b.hRows), b.row - (a.row + a.hRows));
        if (gapX < 2 && gapY < 2) {
          errors.push(`Obstacles ${a.id} and ${b.id} violate >= 2-tile separation`);
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

function getChunkFromMap(chunksMap, cx, cy) {
  if (!chunksMap) return null;
  const key = chunkKey(cx, cy);
  if (typeof chunksMap.get === 'function') {
    const entry = chunksMap.get(key);
    return entry?.chunk || entry || null;
  }
  return chunksMap[key]?.chunk || chunksMap[key] || null;
}

/**
 * Finds a nearby unobstructed world coordinate `(x, y)` cleared from any obstacle in loaded chunks.
 *
 * @param {Map|Record<string, object>} chunksMap
 * @param {number} targetX
 * @param {number} targetY
 * @param {number} [clearanceRadius=22]
 * @param {{requireLoadedFloor?: boolean, accept?: (x: number, y: number) => boolean}} [options]
 * @returns {{ x: number, y: number } | null} Null when no point meets the supplied constraints.
 */
export function findNearestOpenPoint(chunksMap, targetX, targetY, clearanceRadius = 22, options) {
  const tx = Number(targetX) || 0;
  const ty = Number(targetY) || 0;
  const obstacles = [];
  const { cx: baseCx, cy: baseCy } = worldToChunk(tx, ty);

  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const chunk = getChunkFromMap(chunksMap, baseCx + dx, baseCy + dy);
      if (chunk?.obstacles) {
        obstacles.push(...chunk.obstacles);
      }
    }
  }

  const isFree = (px, py) => {
    if (options?.requireLoadedFloor) {
      const { cx, cy } = worldToChunk(px, py);
      const chunk = getChunkFromMap(chunksMap, cx, cy);
      const col = Math.floor((px - cx * CHUNK_CONFIG.chunkPx) / CHUNK_CONFIG.tileSize);
      const row = Math.floor((py - cy * CHUNK_CONFIG.chunkPx) / CHUNK_CONFIG.tileSize);
      // Chunk generation connects every floor tile through open boundary boulevards.
      if (chunk?.grid?.[row]?.[col] !== 'floor') return false;
    }
    if (options?.accept && !options.accept(px, py)) return false;
    for (const obs of obstacles) {
      const cx = Math.max(obs.x, Math.min(px, obs.x + obs.width));
      const cy = Math.max(obs.y, Math.min(py, obs.y + obs.height));
      const dx = px - cx;
      const dy = py - cy;
      if (dx * dx + dy * dy < clearanceRadius * clearanceRadius) {
        return false;
      }
    }
    return true;
  };

  if (isFree(tx, ty)) {
    return { x: tx, y: ty };
  }

  for (let ring = 1; ring <= 14; ring += 1) {
    const stepRadius = ring * 24;
    const samples = 12 + ring * 4;
    for (let i = 0; i < samples; i += 1) {
      const ang = (Math.PI * 2 * i) / samples;
      const candX = tx + Math.cos(ang) * stepRadius;
      const candY = ty + Math.sin(ang) * stepRadius;
      if (isFree(candX, candY)) {
        return { x: candX, y: candY };
      }
    }
  }

  if (options) return null;
  const fallbackChunk = getChunkFromMap(chunksMap, baseCx, baseCy);
  if (fallbackChunk) {
    return {
      x: fallbackChunk.worldX + CHUNK_CONFIG.chunkPx / 2,
      y: fallbackChunk.worldY + CHUNK_CONFIG.chunkPx / 2,
    };
  }
  return { x: tx, y: ty };
}
