import { CHUNK_CONFIG, STORE_FLOORS } from '../config/catalog.js';

export { CHUNK_CONFIG };

export const OBSTACLE_FIXTURES = {
  shelf_dry: { id: 'shelf_dry', department: 'DRY GOODS', color: '#d97706' },
  shelf_snacks: { id: 'shelf_snacks', department: 'SNACKS', color: '#ef4444' },
  shelf_beverages: { id: 'shelf_beverages', department: 'BEVERAGES', color: '#0ea5e9' },
  shelf_frozen: { id: 'shelf_frozen', department: 'FROZEN', color: '#06b6d4' },
  shelf_clearance: { id: 'shelf_clearance', department: 'CLEARANCE', color: '#eab308' },
  shelf_produce: { id: 'shelf_produce', department: 'PRODUCE', color: '#16a34a' },
  shelf_checkout: { id: 'shelf_checkout', department: 'CHECKOUT', color: '#334155' },
  shelf_pallet: { id: 'shelf_pallet', department: 'BULK PALLET', color: '#b45309' },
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
    ],
    accentTypes: ['aisle_stripe', 'checkout_lane'],
  },
  cold_storage: {
    fixtures: [
      'shelf_frozen',
      'shelf_frozen',
      'shelf_beverages',
      'shelf_clearance',
      'shelf_pallet',
    ],
    accentTypes: ['aisle_stripe', 'caution_mat'],
  },
  stockroom: {
    fixtures: [
      'shelf_pallet',
      'shelf_pallet',
      'shelf_dry',
      'shelf_clearance',
      'shelf_beverages',
    ],
    accentTypes: ['caution_mat', 'aisle_stripe'],
  },
  deli_bakery: {
    fixtures: [
      'shelf_produce',
      'shelf_snacks',
      'shelf_checkout',
      'shelf_beverages',
      'shelf_dry',
    ],
    accentTypes: ['checkout_lane', 'aisle_stripe'],
  },
};

const QUADRANT_ORIGINS = [
  { id: 'NW', ox: 2, oy: 2 },
  { id: 'NE', ox: 9, oy: 2 },
  { id: 'SW', ox: 2, oy: 9 },
  { id: 'SE', ox: 9, oy: 9 },
];

// Curated 5x5 quadrant block templates; every multi-block template guarantees >= 2 tiles separation.
const QUADRANT_PATTERNS = [
  // Twin vertical supermarket gondolas separated by a 2-tile (80px) aisle
  [
    { col: 0, row: 0, wCols: 1, hRows: 4 },
    { col: 3, row: 0, wCols: 2, hRows: 4 },
  ],
  [
    { col: 0, row: 1, wCols: 2, hRows: 4 },
    { col: 4, row: 1, wCols: 1, hRows: 4 },
  ],
  [
    { col: 0, row: 0, wCols: 1, hRows: 5 },
    { col: 3, row: 1, wCols: 1, hRows: 3 },
  ],
  // Twin horizontal aisles separated by a 2-tile cross-lane
  [
    { col: 0, row: 0, wCols: 4, hRows: 1 },
    { col: 0, row: 3, wCols: 4, hRows: 2 },
  ],
  [
    { col: 1, row: 0, wCols: 4, hRows: 2 },
    { col: 1, row: 4, wCols: 4, hRows: 1 },
  ],
  // Department islands (produce tables, freezer blocks, pallet stacks, checkout counters)
  [{ col: 1, row: 1, wCols: 3, hRows: 2 }],
  [{ col: 1, row: 1, wCols: 2, hRows: 3 }],
  [{ col: 1, row: 1, wCols: 3, hRows: 3 }],
  [{ col: 0, row: 1, wCols: 2, hRows: 3 }],
  [{ col: 1, row: 2, wCols: 3, hRows: 2 }],
  [{ col: 1, row: 0, wCols: 3, hRows: 2 }],
];

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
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

function buildFloorAccents(grid, obstacles, floorId, rng) {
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

  // Subtle boulevard & cross-aisle floor stripe runners
  for (const ty of [1, 7, 8, 14]) {
    for (const tx of [3, 4, 11, 12]) {
      if (rng() < 0.45) {
        addAccent(tx, ty, 'aisle_stripe', 'horizontal');
      }
    }
  }
  for (const tx of [1, 7, 8, 14]) {
    for (const ty of [3, 4, 11, 12]) {
      if (rng() < 0.45) {
        addAccent(tx, ty, 'aisle_stripe', 'vertical');
      }
    }
  }

  // Contextual accents beside checkout lanes & warehouse pallets
  for (const obs of obstacles) {
    if (obs.textureKey === 'shelf_checkout') {
      addAccent(obs.col, obs.row + obs.hRows, 'checkout_lane', 'horizontal');
    } else if (obs.textureKey === 'shelf_pallet' || (floorId === 'stockroom' && rng() < 0.4)) {
      addAccent(obs.col, obs.row - 1, 'caution_mat', 'horizontal');
    }
  }

  return accents;
}

/**
 * Generates a deterministic 16x16 supermarket chunk at `(cx, cy)` for the given seed and floor.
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

  const obstacles = [];
  let obsIdx = 0;

  for (const quad of QUADRANT_ORIGINS) {
    // Occasionally leave a quadrant open as a promo/intersection court (~12%)
    if (!isOriginChunk && rng() < 0.12) continue;

    // Pick pattern; on chunk (0,0) keep selecting or shifting away from central 4x4 plaza (6..9, 6..9)
    const startIdx = Math.floor(rng() * QUADRANT_PATTERNS.length);
    let chosenBlocks = [];

    for (let attempt = 0; attempt < QUADRANT_PATTERNS.length; attempt += 1) {
      const pattern = QUADRANT_PATTERNS[(startIdx + attempt) % QUADRANT_PATTERNS.length];
      const worldBlocks = pattern.map((b) => ({
        col: quad.ox + b.col,
        row: quad.oy + b.row,
        wCols: b.wCols,
        hRows: b.hRows,
      }));

      if (!isOriginChunk || worldBlocks.every((b) => !overlapsCentralPlaza(b.col, b.row, b.wCols, b.hRows))) {
        chosenBlocks = worldBlocks;
        break;
      }
    }

    // Fallback compact block in outer corner of quadrant if origin chunk clipped
    if (chosenBlocks.length === 0 && isOriginChunk) {
      const safeCol = quad.ox === 2 ? 2 : 10;
      const safeRow = quad.oy === 2 ? 2 : 10;
      chosenBlocks = [{ col: safeCol, row: safeRow, wCols: 3, hRows: 2 }];
    }

    for (const block of chosenBlocks) {
      const fixtureId = profile.fixtures[Math.floor(rng() * profile.fixtures.length)];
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

  const floorAccents = buildFloorAccents(grid, obstacles, safeFloorId, rng).map((a) => ({
    ...a,
    worldX: cx * chunkPx + a.x,
    worldY: cy * chunkPx + a.y,
  }));

  return {
    seed,
    floorId: safeFloorId,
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
  if (chunk.grid.length !== expectedSize || chunk.grid.some((r) => !Array.isArray(r) || r.length !== expectedSize)) {
    return { valid: false, errors: [`Chunk grid must be ${expectedSize}x${expectedSize}`] };
  }

  const { grid, cx, cy, obstacles } = chunk;
  const isSolid = (tx, ty) => grid[ty]?.[tx] !== 'floor';

  // 1. Outer 2-tile edges and central 2-tile cross-aisles must always be walkable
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

  // 2. No 1-tile pinch corridors or diagonal corner pinches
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

  // 3. 100% BFS floor connectivity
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

  // 4. Obstacle separation check within chunk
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
  const entry = chunksMap[key];
  return entry?.chunk || entry || null;
}

function hasAnyLoadedChunks(chunksMap) {
  if (!chunksMap) return false;
  if (typeof chunksMap.size === 'number') return chunksMap.size > 0;
  return Object.keys(chunksMap).length > 0;
}

/**
 * Checks whether a circular footprint centered at `(x, y)` is clear of obstacles inside loaded chunks.
 *
 * @param {Map|object} chunksMap
 * @param {number} x
 * @param {number} y
 * @param {number} [clearanceRadius=16]
 * @returns {boolean}
 */
export function isPointOpenInChunks(chunksMap, x, y, clearanceRadius = 16) {
  if (!hasAnyLoadedChunks(chunksMap)) return true;

  const r = Math.max(1, clearanceRadius);
  const minChunk = worldToChunk(x - r, y - r);
  const maxChunk = worldToChunk(x + r, y + r);

  for (let cy = minChunk.cy; cy <= maxChunk.cy; cy += 1) {
    for (let cx = minChunk.cx; cx <= maxChunk.cx; cx += 1) {
      const chunk = getChunkFromMap(chunksMap, cx, cy);
      if (!chunk) return false;

      for (const obs of chunk.obstacles || []) {
        const closestX = Math.max(obs.x, Math.min(x, obs.x + obs.width));
        const closestY = Math.max(obs.y, Math.min(y, obs.y + obs.height));
        const dx = x - closestX;
        const dy = y - closestY;
        if (dx * dx + dy * dy < r * r) {
          return false;
        }
      }
    }
  }

  return true;
}

/**
 * Searches outward from `(x, y)` to find the nearest unobstructed world point inside loaded chunks.
 *
 * @param {Map|object} chunksMap
 * @param {number} x
 * @param {number} y
 * @param {number} [clearanceRadius=20]
 * @returns {{ x: number, y: number }}
 */
export function findNearestOpenPoint(chunksMap, x, y, clearanceRadius = 20) {
  if (!hasAnyLoadedChunks(chunksMap)) return { x, y };
  if (isPointOpenInChunks(chunksMap, x, y, clearanceRadius)) {
    return { x, y };
  }

  for (let dist = 20; dist <= 560; dist += 24) {
    const steps = dist <= 80 ? 12 : 20;
    for (let i = 0; i < steps; i += 1) {
      const angle = (i / steps) * Math.PI * 2;
      const cx = x + Math.cos(angle) * dist;
      const cy = y + Math.sin(angle) * dist;
      if (isPointOpenInChunks(chunksMap, cx, cy, clearanceRadius)) {
        return { x: cx, y: cy };
      }
    }
  }

  // Fallback: pick nearest open boulevard center across loaded chunks
  let best = { x, y };
  let bestDist = Infinity;
  const values = typeof chunksMap.values === 'function' ? chunksMap.values() : Object.values(chunksMap);
  for (const entry of values) {
    const chunk = entry?.chunk || entry;
    if (!chunk) continue;
    const centerX = chunk.worldX + CHUNK_CONFIG.chunkPx / 2;
    const centerY = chunk.worldY + CHUNK_CONFIG.chunkPx / 2;
    if (isPointOpenInChunks(chunksMap, centerX, centerY, clearanceRadius)) {
      const d = Math.hypot(centerX - x, centerY - y);
      if (d < bestDist) {
        bestDist = d;
        best = { x: centerX, y: centerY };
      }
    }
  }
  return best;
}
