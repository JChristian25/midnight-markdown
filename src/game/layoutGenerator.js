import { ARENA_CONFIG } from '../config/catalog.js';

export const ARCHETYPES = [
  'vertical-aisles',
  'horizontal-aisles',
  'mixed-sections',
  'courtyard-islands',
];

export const SHELF_DEPARTMENTS = [
  { department: 'DRY GOODS', color: '#d97706', textureKey: 'shelf_dry' },
  { department: 'SNACKS', color: '#ef4444', textureKey: 'shelf_snacks' },
  { department: 'BEVERAGES', color: '#0ea5e9', textureKey: 'shelf_beverages' },
  { department: 'FROZEN', color: '#22d3ee', textureKey: 'shelf_frozen' },
  { department: 'CLEARANCE', color: '#eab308', textureKey: 'shelf_clearance' },
];

const PLAYER_SPAWN_CLEARING = {
  minCol: 21,
  maxCol: 26,
  minRow: 13,
  maxRow: 18,
};

const INTERIOR_BOUNDS = {
  minCol: 3,
  maxCol: 44,
  minRow: 3,
  maxRow: 28,
};

const MIN_ENEMY_SPAWN_DISTANCE = 320;
const MIN_ENEMY_SPAWNS = 16;

/**
 * Hashes an arbitrary string into a 32-bit unsigned integer seed.
 */
function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Normalizes a numeric or string seed into a non-zero 32-bit unsigned integer.
 */
function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (Math.floor(seed) >>> 0) || 1;
  }
  if (typeof seed === 'string' && seed.length > 0) {
    return hashString(seed) || 1;
  }
  return ((Math.floor(Math.random() * 0x7fffffff) + 1) >>> 0) || 1;
}

/**
 * Creates a deterministic Mulberry32 PRNG returning floats in [0, 1).
 * @param {number|string} [seed=1]
 * @returns {() => number}
 */
export function createRng(seed = 1) {
  let state = normalizeSeed(seed);
  return function rng() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

function pickOne(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

function shuffleWithRng(rng, list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Checks whether a candidate shelf block fits in the interior without touching
 * the central spawn clearing or violating the >= 2-tile aisle gap rule.
 */
function canPlaceShelf(candidate, existing) {
  const { col, row, wCols, hRows } = candidate;
  if (wCols < 1 || hRows < 1) return false;
  if (
    col < INTERIOR_BOUNDS.minCol ||
    col + wCols - 1 > INTERIOR_BOUNDS.maxCol ||
    row < INTERIOR_BOUNDS.minRow ||
    row + hRows - 1 > INTERIOR_BOUNDS.maxRow
  ) {
    return false;
  }

  // Never intrude into the central player spawn clearing.
  const overlapsClearing =
    col <= PLAYER_SPAWN_CLEARING.maxCol &&
    col + wCols - 1 >= PLAYER_SPAWN_CLEARING.minCol &&
    row <= PLAYER_SPAWN_CLEARING.maxRow &&
    row + hRows - 1 >= PLAYER_SPAWN_CLEARING.minRow;
  if (overlapsClearing) return false;

  // Enforce >= 2 tiles separation along at least one axis between every pair of blocks
  // so no 1-tile pinch corridors or corner pinches can ever occur.
  for (const other of existing) {
    const gapX = Math.max(col - (other.col + other.wCols), other.col - (col + wCols));
    const gapY = Math.max(row - (other.row + other.hRows), other.row - (row + hRows));
    if (gapX < 2 && gapY < 2) {
      return false;
    }
  }
  return true;
}

function tryAddBlock(blocks, candidate) {
  if (canPlaceShelf(candidate, blocks)) {
    blocks.push(candidate);
    return true;
  }
  return false;
}

function buildVerticalAisles(rng) {
  const blocks = [];
  const laneCols = [3, 7, 11, 15, 19, 23, 27, 31, 35, 39, 43];
  const splitVariants = [
    [9, 13, 20, 23],
    [10, 14, 21, 24],
    [8, 12, 19, 23],
  ];

  for (const laneCol of laneCols) {
    const isCenterLane = laneCol >= 19 && laneCol <= 27;
    if (isCenterLane) {
      // Frame the central spawn lobby cleanly from north and south.
      if (rng() > 0.16) {
        tryAddBlock(blocks, { col: laneCol, row: 3, wCols: 2, hRows: randInt(rng, 4, 6) });
      }
      if (rng() > 0.16) {
        const botH = randInt(rng, 4, 6);
        tryAddBlock(blocks, { col: laneCol, row: 29 - botH, wCols: 2, hRows: botH });
      }
      continue;
    }

    const [topEnd, midStart, midEnd, botStart] = pickOne(rng, splitVariants);
    const topStart = rng() < 0.2 ? 4 : 3;
    const botEnd = rng() < 0.2 ? 27 : 28;

    if (rng() > 0.14) {
      tryAddBlock(blocks, {
        col: laneCol,
        row: topStart,
        wCols: 2,
        hRows: topEnd - topStart + 1,
      });
    }
    if (rng() > 0.22) {
      tryAddBlock(blocks, {
        col: laneCol,
        row: midStart,
        wCols: 2,
        hRows: midEnd - midStart + 1,
      });
    }
    if (rng() > 0.14) {
      tryAddBlock(blocks, {
        col: laneCol,
        row: botStart,
        wCols: 2,
        hRows: botEnd - botStart + 1,
      });
    }
  }

  return blocks;
}

function buildHorizontalAisles(rng) {
  const blocks = [];
  // 2-row shelf bands with guaranteed >= 2-row cross-aisles between every band
  const bandRows = [3, 7, 11, 15, 19, 23, 27];
  const fiveBayX = [
    [3, 6],
    [11, 6],
    [19, 6],
    [27, 6],
    [35, 6],
  ];
  const sixBayX = [
    [3, 5],
    [10, 5],
    [17, 5],
    [24, 5],
    [31, 5],
    [38, 6],
  ];

  for (const row of bandRows) {
    const bays = rng() < 0.5 ? fiveBayX : sixBayX;
    for (const [col, wCols] of bays) {
      if (rng() < 0.14) continue;
      const trimmedW = wCols >= 5 && rng() < 0.3 ? wCols - 1 : wCols;
      tryAddBlock(blocks, { col, row, wCols: trimmedW, hRows: 2 });
    }
  }

  return blocks;
}

function buildMixedSections(rng) {
  const blocks = [];
  const verticalOnLeft = rng() < 0.5;
  const vertCols = verticalOnLeft ? [3, 7, 11, 15] : [31, 35, 39, 43];
  const horizStartCol = verticalOnLeft ? 29 : 3;

  // Vertical grocery department wing
  for (const col of vertCols) {
    const topEnd = pickOne(rng, [8, 9, 10]);
    const midStart = topEnd + 3;
    const midEnd = midStart + pickOne(rng, [5, 6]);
    const botStart = midEnd + 3;

    if (rng() > 0.12) {
      tryAddBlock(blocks, { col, row: 3, wCols: 2, hRows: topEnd - 2 });
    }
    if (rng() > 0.15) {
      tryAddBlock(blocks, { col, row: midStart, wCols: 2, hRows: midEnd - midStart + 1 });
    }
    if (botStart <= 27 && rng() > 0.12) {
      tryAddBlock(blocks, { col, row: botStart, wCols: 2, hRows: 29 - botStart });
    }
  }

  // Central promo tables north and south of the spawn lobby
  for (const col of [19, 23, 27]) {
    if (rng() > 0.18) tryAddBlock(blocks, { col, row: 3, wCols: 2, hRows: 3 });
    if (rng() > 0.18) tryAddBlock(blocks, { col, row: 8, wCols: 2, hRows: 2 });
    if (rng() > 0.18) tryAddBlock(blocks, { col, row: 21, wCols: 2, hRows: 2 });
    if (rng() > 0.18) tryAddBlock(blocks, { col, row: 25, wCols: 2, hRows: 4 });
  }

  // Horizontal freezer & beverage bays on opposite wing
  const bayRows = [3, 8, 13, 18, 23, 27];
  for (const row of bayRows) {
    const bayW1 = pickOne(rng, [5, 6]);
    const bayW2 = pickOne(rng, [5, 6]);
    tryAddBlock(blocks, { col: horizStartCol, row, wCols: bayW1, hRows: 2 });
    tryAddBlock(blocks, { col: horizStartCol + bayW1 + 2, row, wCols: bayW2, hRows: 2 });
  }

  return blocks;
}

function buildCourtyardIslands(rng) {
  const blocks = [];
  const cornerW = pickOne(rng, [4, 5]);
  const cornerH = pickOne(rng, [3, 4]);

  const candidates = [
    // Four department corner bunkers
    { col: 3, row: 3, wCols: cornerW, hRows: cornerH },
    { col: 45 - cornerW, row: 3, wCols: cornerW, hRows: cornerH },
    { col: 3, row: 29 - cornerH, wCols: cornerW, hRows: cornerH },
    { col: 45 - cornerW, row: 29 - cornerH, wCols: cornerW, hRows: cornerH },
    // Outer ring promo islands
    { col: 11, row: 3, wCols: randInt(rng, 4, 5), hRows: 2 },
    { col: 19, row: 3, wCols: randInt(rng, 4, 5), hRows: 2 },
    { col: 27, row: 3, wCols: randInt(rng, 4, 5), hRows: 2 },
    { col: 35, row: 3, wCols: randInt(rng, 3, 4), hRows: 2 },
    { col: 11, row: 27, wCols: randInt(rng, 4, 5), hRows: 2 },
    { col: 19, row: 27, wCols: randInt(rng, 4, 5), hRows: 2 },
    { col: 27, row: 27, wCols: randInt(rng, 4, 5), hRows: 2 },
    { col: 35, row: 27, wCols: randInt(rng, 3, 4), hRows: 2 },
    // Inner courtyard islands framing the lobby
    { col: 11, row: 9, wCols: 4, hRows: 3 },
    { col: 17, row: 8, wCols: 3, hRows: 3 },
    { col: 28, row: 8, wCols: 3, hRows: 3 },
    { col: 33, row: 9, wCols: 4, hRows: 3 },
    { col: 11, row: 20, wCols: 4, hRows: 3 },
    { col: 17, row: 21, wCols: 3, hRows: 3 },
    { col: 28, row: 21, wCols: 3, hRows: 3 },
    { col: 33, row: 20, wCols: 4, hRows: 3 },
    // East & west flank islands
    { col: 3, row: 11, wCols: 4, hRows: 3 },
    { col: 3, row: 18, wCols: 4, hRows: 3 },
    { col: 41, row: 11, wCols: 4, hRows: 3 },
    { col: 41, row: 18, wCols: 4, hRows: 3 },
  ];

  // Randomly omit a few non-corner islands for layout variety across seeds
  const skipSet = new Set();
  for (let idx = 4; idx < candidates.length; idx += 1) {
    if (rng() < 0.2) {
      skipSet.add(idx);
    }
  }
  candidates.forEach((cand, idx) => {
    if (!skipSet.has(idx)) {
      tryAddBlock(blocks, cand);
    }
  });

  return blocks;
}

function createEmptyGrid(cols, rows) {
  const grid = [];
  for (let r = 0; r < rows; r += 1) {
    const rowArr = [];
    for (let c = 0; c < cols; c += 1) {
      const isOuterWall = c === 0 || c === cols - 1 || r === 0 || r === rows - 1;
      rowArr.push(isOuterWall ? 'wall' : 'floor');
    }
    grid.push(rowArr);
  }
  return grid;
}

function stampShelvesOntoGrid(grid, blocks) {
  for (const b of blocks) {
    for (let r = b.row; r < b.row + b.hRows; r += 1) {
      for (let c = b.col; c < b.col + b.wCols; c += 1) {
        grid[r][c] = 'shelf';
      }
    }
  }
}

/**
 * Runs 4-directional BFS flood-fill from start tile over 'floor' cells.
 */
function bfsFloorFrom(grid, startCol, startRow) {
  const rows = grid.length;
  const cols = grid[0].length;
  const visited = new Set();
  let totalFloor = 0;

  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (grid[r][c] === 'floor') totalFloor += 1;
    }
  }

  if (grid[startRow]?.[startCol] !== 'floor') {
    return { visited, totalFloor };
  }

  const queue = [[startCol, startRow]];
  visited.add(`${startCol},${startRow}`);
  let head = 0;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (head < queue.length) {
    const [c, r] = queue[head];
    head += 1;
    for (const [dc, dr] of dirs) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      if (grid[nr][nc] !== 'floor') continue;
      const key = `${nc},${nr}`;
      if (!visited.has(key)) {
        visited.add(key);
        queue.push([nc, nr]);
      }
    }
  }

  return { visited, totalFloor };
}

/**
 * Safety net: if any floor tile is unreachable from player spawn, remove the
 * offending shelf block(s) so 100% of floor tiles remain connected without pinch gaps.
 */
function ensureFullConnectivity(grid, blocks, playerSpawn) {
  for (let guard = 0; guard < 20; guard += 1) {
    const { visited, totalFloor } = bfsFloorFrom(grid, playerSpawn.col, playerSpawn.row);
    if (visited.size === totalFloor) return;

    let target = null;
    for (let r = 1; r < grid.length - 1 && !target; r += 1) {
      for (let c = 1; c < grid[0].length - 1 && !target; c += 1) {
        if (grid[r][c] === 'floor' && !visited.has(`${c},${r}`)) {
          target = { c, r };
        }
      }
    }
    if (!target || blocks.length === 0) break;

    let bestIdx = 0;
    let bestDist = Infinity;
    blocks.forEach((b, idx) => {
      const cx = b.col + b.wCols / 2;
      const cy = b.row + b.hRows / 2;
      const d = Math.hypot(cx - target.c, cy - target.r);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });

    const [removed] = blocks.splice(bestIdx, 1);
    for (let r = removed.row; r < removed.row + removed.hRows; r += 1) {
      for (let c = removed.col; c < removed.col + removed.wCols; c += 1) {
        grid[r][c] = 'floor';
      }
    }
  }
}

/**
 * Checks whether a 2x2 tile block starting at (col, row) is entirely walkable 'floor'.
 */
function is2x2FloorClear(grid, col, row) {
  const rows = grid.length;
  const cols = grid[0].length;
  if (col < 1 || row < 1 || col + 1 >= cols - 1 || row + 1 >= rows - 1) {
    return false;
  }
  return (
    grid[row][col] === 'floor' &&
    grid[row][col + 1] === 'floor' &&
    grid[row + 1][col] === 'floor' &&
    grid[row + 1][col + 1] === 'floor'
  );
}

/**
 * Places >= 16 clear enemy spawn points distributed around perimeter aisles,
 * corners, and open cross-aisle intersections across the 48x32 supermarket.
 */
function buildEnemySpawns(grid, tileSize, playerSpawn, rng) {
  const cols = grid[0].length;
  const rows = grid.length;
  const rightPerimeterCol = cols - 3; // 45
  const bottomPerimeterRow = rows - 3; // 29

  const priority = [
    // 4 Corner perimeter approaches
    { col: 1, row: 1, zone: 'nw-corner' },
    { col: rightPerimeterCol, row: 1, zone: 'ne-corner' },
    { col: 1, row: bottomPerimeterRow, zone: 'sw-corner' },
    { col: rightPerimeterCol, row: bottomPerimeterRow, zone: 'se-corner' },
    // North perimeter aisle
    { col: 9, row: 1, zone: 'north-1' },
    { col: 16, row: 1, zone: 'north-2' },
    { col: 23, row: 1, zone: 'north-center' },
    { col: 30, row: 1, zone: 'north-4' },
    { col: 38, row: 1, zone: 'north-5' },
    // South perimeter aisle
    { col: 9, row: bottomPerimeterRow, zone: 'south-1' },
    { col: 16, row: bottomPerimeterRow, zone: 'south-2' },
    { col: 23, row: bottomPerimeterRow, zone: 'south-center' },
    { col: 30, row: bottomPerimeterRow, zone: 'south-4' },
    { col: 38, row: bottomPerimeterRow, zone: 'south-5' },
    // West & East perimeter aisles
    { col: 1, row: 6, zone: 'west-1' },
    { col: 1, row: 11, zone: 'west-2' },
    { col: 1, row: 16, zone: 'west-center' },
    { col: 1, row: 22, zone: 'west-4' },
    { col: rightPerimeterCol, row: 6, zone: 'east-1' },
    { col: rightPerimeterCol, row: 11, zone: 'east-2' },
    { col: rightPerimeterCol, row: 16, zone: 'east-center' },
    { col: rightPerimeterCol, row: 22, zone: 'east-4' },
  ];

  // Interior cross-aisle intersections so enemies also emerge mid-store on the larger map
  const interior = [];
  for (let r = 5; r <= rows - 6; r += 4) {
    for (let c = 5; c <= cols - 7; c += 6) {
      interior.push({ col: c, row: r, zone: `interior-${c}-${r}` });
    }
  }

  const spawns = [];
  const seenCoords = new Set();

  for (const cand of [...priority, ...shuffleWithRng(rng, interior)]) {
    if (!is2x2FloorClear(grid, cand.col, cand.row)) continue;
    const x = (cand.col + 1) * tileSize;
    const y = (cand.row + 1) * tileSize;
    const dist = Math.hypot(x - playerSpawn.x, y - playerSpawn.y);
    if (dist < MIN_ENEMY_SPAWN_DISTANCE) continue;

    const key = `${cand.col},${cand.row}`;
    if (seenCoords.has(key)) continue;
    const tooClose = spawns.some((s) => Math.hypot(s.x - x, s.y - y) < 120);
    if (tooClose) continue;

    seenCoords.add(key);
    spawns.push({
      col: cand.col,
      row: cand.row,
      x,
      y,
      zone: cand.zone,
    });

    if (spawns.length >= 28) break;
  }

  return spawns;
}

function assignShelfMetadata(blocks, tileSize, rng) {
  const startOffset = Math.floor(rng() * SHELF_DEPARTMENTS.length);
  return blocks.map((b, idx) => {
    const dept = SHELF_DEPARTMENTS[(startOffset + idx) % SHELF_DEPARTMENTS.length];
    return {
      id: `shelf_${idx + 1}`,
      col: b.col,
      row: b.row,
      wCols: b.wCols,
      hRows: b.hRows,
      x: b.col * tileSize,
      y: b.row * tileSize,
      width: b.wCols * tileSize,
      height: b.hRows * tileSize,
      department: dept.department,
      color: dept.color,
      textureKey: dept.textureKey,
    };
  });
}

function computeLayoutSignature(archetype, shelves) {
  const parts = shelves
    .map((s) => `${s.col},${s.row},${s.wCols}x${s.hRows}`)
    .sort()
    .join('|');
  return `${archetype}:${parts}`;
}

function generateLayoutForSeed(seed, archetype) {
  const rng = createRng(seed);
  const { cols, rows, tileSize } = ARENA_CONFIG;
  const grid = createEmptyGrid(cols, rows);
  const playerSpawn = { x: 960, y: 640, col: 24, row: 16 };

  let blocks;
  if (archetype === 'vertical-aisles') {
    blocks = buildVerticalAisles(rng);
  } else if (archetype === 'horizontal-aisles') {
    blocks = buildHorizontalAisles(rng);
  } else if (archetype === 'mixed-sections') {
    blocks = buildMixedSections(rng);
  } else {
    blocks = buildCourtyardIslands(rng);
  }

  stampShelvesOntoGrid(grid, blocks);
  ensureFullConnectivity(grid, blocks, playerSpawn);

  const shelves = assignShelfMetadata(blocks, tileSize, rng);
  const signature = computeLayoutSignature(archetype, shelves);
  const enemySpawns = buildEnemySpawns(grid, tileSize, playerSpawn, rng);

  return {
    seed,
    archetype,
    signature,
    cols,
    rows,
    tileSize,
    grid,
    shelves,
    playerSpawn,
    enemySpawns,
  };
}

/**
 * Generates a validated supermarket arena layout with 2-tile minimum aisle gaps,
 * clear perimeter walkways, central player spawn clearing, and >= 16 enemy spawns.
 *
 * @param {object} [options]
 * @param {number|string} [options.seed]
 * @param {string} [options.previousSignature]
 * @param {string} [options.previousArchetype]
 */
export function generateSupermarketLayout({ seed, previousSignature, previousArchetype } = {}) {
  const hasExplicitSeed = seed !== undefined && seed !== null;
  let currentSeed = normalizeSeed(hasExplicitSeed ? seed : undefined);

  const candidateArchetypes = previousArchetype && !hasExplicitSeed
    ? ARCHETYPES.filter((a) => a !== previousArchetype)
    : ARCHETYPES;

  const initialRng = createRng(currentSeed);
  let chosenArchetype = candidateArchetypes[Math.floor(initialRng() * candidateArchetypes.length)];

  if (hasExplicitSeed) {
    return generateLayoutForSeed(currentSeed, chosenArchetype);
  }

  for (let attempt = 0; attempt < 32; attempt += 1) {
    const layout = generateLayoutForSeed(currentSeed, chosenArchetype);
    const matchesPrevSig = previousSignature && layout.signature === previousSignature;
    const matchesPrevArch = previousArchetype && layout.archetype === previousArchetype;

    if (!matchesPrevSig && !matchesPrevArch) {
      return layout;
    }

    currentSeed = (currentSeed + 1) >>> 0 || 1;
    chosenArchetype = candidateArchetypes[(attempt + 1) % candidateArchetypes.length];
  }

  return generateLayoutForSeed(currentSeed, chosenArchetype);
}

/**
 * Validates all structural invariants of a generated supermarket layout.
 * @param {object} layout
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateLayout(layout) {
  const errors = [];
  if (!layout || !Array.isArray(layout.grid)) {
    return { valid: false, errors: ['Missing layout grid'] };
  }

  const { cols, rows, tileSize, grid, playerSpawn, enemySpawns, shelves } = layout;
  if (cols !== ARENA_CONFIG.cols || rows !== ARENA_CONFIG.rows || tileSize !== ARENA_CONFIG.tileSize) {
    errors.push(`Unexpected dimensions: ${cols}x${rows} @ ${tileSize}px`);
  }
  if (grid.length !== rows || grid.some((r) => !Array.isArray(r) || r.length !== cols)) {
    errors.push('Grid dimensions do not match cols/rows');
    return { valid: false, errors };
  }

  const isSolid = (c, r) => {
    const cell = grid[r]?.[c];
    return cell === 'wall' || cell === 'shelf';
  };

  // 1. Outer perimeter walls
  for (let c = 0; c < cols; c += 1) {
    if (grid[0][c] !== 'wall' || grid[rows - 1][c] !== 'wall') {
      errors.push(`Outer horizontal wall missing at col ${c}`);
      break;
    }
  }
  for (let r = 0; r < rows; r += 1) {
    if (grid[r][0] !== 'wall' || grid[r][cols - 1] !== 'wall') {
      errors.push(`Outer vertical wall missing at row ${r}`);
      break;
    }
  }

  // 2. Guaranteed 2-tile perimeter walkway
  for (let r = 1; r <= rows - 2; r += 1) {
    for (let c = 1; c <= cols - 2; c += 1) {
      const inPerimeter = c <= 2 || c >= cols - 3 || r <= 2 || r >= rows - 3;
      if (inPerimeter && grid[r][c] !== 'floor') {
        errors.push(`Perimeter aisle obstructed at (${c}, ${r})`);
      }
    }
  }

  // 3. Central player spawn clearing
  for (let r = PLAYER_SPAWN_CLEARING.minRow; r <= PLAYER_SPAWN_CLEARING.maxRow; r += 1) {
    for (let c = PLAYER_SPAWN_CLEARING.minCol; c <= PLAYER_SPAWN_CLEARING.maxCol; c += 1) {
      if (grid[r][c] !== 'floor') {
        errors.push(`Player spawn clearing obstructed at (${c}, ${r})`);
      }
    }
  }

  if (
    !playerSpawn ||
    grid[playerSpawn.row]?.[playerSpawn.col] !== 'floor' ||
    playerSpawn.col < PLAYER_SPAWN_CLEARING.minCol ||
    playerSpawn.col > PLAYER_SPAWN_CLEARING.maxCol ||
    playerSpawn.row < PLAYER_SPAWN_CLEARING.minRow ||
    playerSpawn.row > PLAYER_SPAWN_CLEARING.maxRow
  ) {
    errors.push('Invalid playerSpawn outside clearing');
  }

  // 4. No 1-tile horizontal, vertical, or diagonal corner pinch gaps
  for (let r = 1; r < rows - 1; r += 1) {
    for (let c = 1; c < cols - 1; c += 1) {
      if (grid[r][c] === 'floor') {
        if (isSolid(c - 1, r) && isSolid(c + 1, r)) {
          errors.push(`1-tile horizontal pinch gap at (${c}, ${r})`);
        }
        if (isSolid(c, r - 1) && isSolid(c, r + 1)) {
          errors.push(`1-tile vertical pinch gap at (${c}, ${r})`);
        }
      }
    }
  }

  for (let r = 0; r < rows - 1; r += 1) {
    for (let c = 0; c < cols - 1; c += 1) {
      const tl = isSolid(c, r);
      const tr = isSolid(c + 1, r);
      const bl = isSolid(c, r + 1);
      const br = isSolid(c + 1, r + 1);
      if ((tl && br && !tr && !bl) || (tr && bl && !tl && !br)) {
        errors.push(`Diagonal 1-tile corner pinch at (${c}, ${r})`);
      }
    }
  }

  if (Array.isArray(shelves)) {
    for (let i = 0; i < shelves.length; i += 1) {
      for (let j = i + 1; j < shelves.length; j += 1) {
        const a = shelves[i];
        const b = shelves[j];
        const gapX = Math.max(a.col - (b.col + b.wCols), b.col - (a.col + a.wCols));
        const gapY = Math.max(a.row - (b.row + b.hRows), b.row - (a.row + a.hRows));
        if (gapX < 2 && gapY < 2) {
          errors.push(`Shelves ${a.id} and ${b.id} violate >= 2-tile separation`);
        }
      }
    }
  }

  // 5. 100% BFS walkable connectivity from player spawn
  if (playerSpawn) {
    const { visited, totalFloor } = bfsFloorFrom(grid, playerSpawn.col, playerSpawn.row);
    if (visited.size !== totalFloor) {
      errors.push(`Floor disconnected: ${visited.size}/${totalFloor} tiles reachable`);
    }
  }

  // 6. Enemy spawn validation (>= 16 spawns, 2x2 clear neighborhood, >= 320px from player)
  if (!Array.isArray(enemySpawns) || enemySpawns.length < MIN_ENEMY_SPAWNS) {
    errors.push(`Expected >= ${MIN_ENEMY_SPAWNS} enemy spawns, got ${enemySpawns?.length ?? 0}`);
  } else if (playerSpawn) {
    enemySpawns.forEach((sp, idx) => {
      const dist = Math.hypot(sp.x - playerSpawn.x, sp.y - playerSpawn.y);
      if (dist < MIN_ENEMY_SPAWN_DISTANCE) {
        errors.push(`Enemy spawn #${idx} too close to player (${dist.toFixed(1)}px)`);
      }

      const clear2x2 = is2x2FloorClear(grid, sp.col, sp.row);
      const minTileC = Math.floor((sp.x - 22) / tileSize);
      const maxTileC = Math.floor((sp.x + 22) / tileSize);
      const minTileR = Math.floor((sp.y - 22) / tileSize);
      const maxTileR = Math.floor((sp.y + 22) / tileSize);
      let footprintClear = true;
      for (let r = minTileR; r <= maxTileR; r += 1) {
        for (let c = minTileC; c <= maxTileC; c += 1) {
          if (grid[r]?.[c] !== 'floor') {
            footprintClear = false;
          }
        }
      }

      if (!clear2x2 || !footprintClear) {
        errors.push(`Enemy spawn #${idx} lacks clear 2x2 neighborhood at (${sp.col}, ${sp.row})`);
      }
    });
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Returns adaptive wave pacing, enemy composition weights, HP/speed/damage scaling,
 * boss HP scaling, and spawn cap driven by cumulative combat time PLUS both
 * permanent upgrade strength and live in-run build strength.
 *
 * @param {number} combatTimeSec
 * @param {{ permPowerIndex?: number, runPowerScore?: number, level?: number } | null} [powerContext]
 */
export function getDifficultyParams(combatTimeSec, powerContext = null) {
  const tSec = Math.max(0, Number(combatTimeSec) || 0);
  const permFactor = Math.max(0, Number(powerContext?.permPowerIndex) || 0);
  const runPower = Math.max(1, Number(powerContext?.runPowerScore) || 1);
  const runFactor = Math.max(0, Math.pow(runPower, 0.58) - 1);

  // Permanent upgrades raise challenge moderately so players still feel stronger;
  // in-run power spikes scale enemies up steadily to prevent runaway snowballs.
  const adaptiveIntensity = permFactor * 0.42 + runFactor * 0.3;
  const effectiveMixSec = tSec + adaptiveIntensity * 16;

  let baseIntervalMs;
  let baseBatchSize;
  let baseHpScale;
  let baseMaxActive;
  let weights;

  if (effectiveMixSec < 15) {
    const progress = effectiveMixSec / 15;
    baseIntervalMs = 1750 + (1420 - 1750) * progress;
    baseBatchSize = 2;
    baseHpScale = 1.0;
    baseMaxActive = 18;
    weights =
      effectiveMixSec >= 9
        ? { expired_can: 0.84, spoiled_soda: 0.16, frozen_meal: 0 }
        : { expired_can: 1, spoiled_soda: 0, frozen_meal: 0 };
  } else if (effectiveMixSec < 38) {
    const progress = (effectiveMixSec - 15) / (38 - 15);
    baseIntervalMs = 1420 + (1120 - 1420) * progress;
    baseBatchSize = effectiveMixSec >= 24 ? 3 : 2;
    baseHpScale = 1.0 + progress * 0.08;
    baseMaxActive = 22;
    weights =
      effectiveMixSec >= 24
        ? { expired_can: 0.64, spoiled_soda: 0.26, frozen_meal: 0.1 }
        : { expired_can: 0.72, spoiled_soda: 0.28, frozen_meal: 0 };
  } else if (effectiveMixSec < 75) {
    const progress = (effectiveMixSec - 38) / (75 - 38);
    baseIntervalMs = 1120 + (880 - 1120) * progress;
    baseBatchSize = 3;
    baseHpScale = 1.08 + progress * 0.18;
    baseMaxActive = 26;
    weights = { expired_can: 0.5, spoiled_soda: 0.28, frozen_meal: 0.22 };
  } else if (effectiveMixSec <= 135) {
    const progress = Math.min(1, (effectiveMixSec - 75) / 60);
    baseIntervalMs = 880 + (680 - 880) * progress;
    baseBatchSize = effectiveMixSec >= 100 ? 4 : 3;
    baseHpScale = 1.26 + progress * 0.28;
    baseMaxActive = 32;
    weights = { expired_can: 0.42, spoiled_soda: 0.31, frozen_meal: 0.27 };
  } else {
    const extraSec = effectiveMixSec - 135;
    baseIntervalMs = Math.max(480, 680 - extraSec * 1.35);
    baseBatchSize = extraSec >= 80 ? 5 : 4;
    baseHpScale = 1.54 + extraSec * 0.0055;
    baseMaxActive = Math.min(42, 32 + Math.floor(extraSec / 30));
    weights = { expired_can: 0.36, spoiled_soda: 0.34, frozen_meal: 0.3 };
  }

  const spawnIntervalMs = Math.max(
    400,
    Math.round(baseIntervalMs / (1 + adaptiveIntensity * 0.24))
  );
  const batchSize = Math.min(6, baseBatchSize + (adaptiveIntensity >= 0.85 ? 1 : 0));
  const maxActive = Math.min(50, baseMaxActive + Math.round(adaptiveIntensity * 6));
  const hpScale = Number(
    (baseHpScale * (1 + permFactor * 0.45 + runFactor * 0.52)).toFixed(4)
  );
  const bossHpScale = Number(
    ((1 + Math.min(0.65, tSec * 0.0032)) * (1 + permFactor * 0.5 + runFactor * 0.58)).toFixed(4)
  );
  const speedScale = Number(
    Math.min(
      1.36,
      1 + Math.min(0.18, tSec * 0.001) + Math.min(0.18, adaptiveIntensity * 0.1)
    ).toFixed(4)
  );
  const damageScale = Number(
    Math.min(
      1.5,
      1 + Math.min(0.24, tSec * 0.0013) + Math.min(0.26, permFactor * 0.14 + runFactor * 0.09)
    ).toFixed(4)
  );
  const threatRating = Number(
    (1 + tSec / 120 + adaptiveIntensity * 0.55).toFixed(2)
  );

  return {
    spawnIntervalMs,
    batchSize,
    weights,
    hpScale,
    bossHpScale,
    speedScale,
    damageScale,
    maxActive,
    threatRating,
    permFactor: Number(permFactor.toFixed(2)),
    runFactor: Number(runFactor.toFixed(2)),
  };
}
