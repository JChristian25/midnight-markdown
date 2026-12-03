import { CHUNK_CONFIG, DRAFT_CONFIG } from '../config/catalog.js';
import { createRunRandom } from './runRandom.js';

const tile = CHUNK_CONFIG.tileSize;
const center = CHUNK_CONFIG.chunkPx / 2;
const SCAN_MS = 1200;
const AISLES = [
  { name: 'north', x: center, y: center - 5 * tile },
  { name: 'east', x: center + 5 * tile, y: center },
  { name: 'south', x: center, y: center + 5 * tile },
  { name: 'west', x: center - 5 * tile, y: center },
];

const STOCKTAKE = {
  id: 'stocktake',
  title: 'Stocktake',
  description: 'Hold three aisle scans before the timer runs out.',
  durationSec: 24,
  target: 3,
  radius: 27,
  reward: { credits: 24, heal: 18 },
  rewardLabel: '24 cr + 18 HP',
  exitLabel: 'STOCKTAKE · CR + HP',
};

const CLEARANCE = {
  id: 'clearance',
  title: 'Clearance Rush',
  description: 'Bait four enemies into the marked aisle and defeat them inside it.',
  durationSec: 32,
  target: 4,
  radius: 112,
  reward: { credits: DRAFT_CONFIG.manualSpinCost },
  rewardLabel: `${DRAFT_CONFIG.manualSpinCost} cr · enough for one spin`,
  exitLabel: `CLEARANCE · ${DRAFT_CONFIG.manualSpinCost} CR`,
};

export const WORK_ORDER_BOARD = { x: center - 2 * tile, y: center, radius: 42 };

export function getFixedWorkOrder(floorId) {
  if (floorId === 'cold_storage') return STOCKTAKE;
  if (floorId === 'stockroom') return CLEARANCE;
  return null;
}

export function createWorkOrder(seed, floorId, floorNumber) {
  if (floorNumber < 2 || floorId === 'main_market') return null;
  const random = createRunRandom(seed, floorNumber, `work-order:${floorId}`);
  const fixedOrder = getFixedWorkOrder(floorId);
  const rule = fixedOrder ?? (random() < 0.5 ? STOCKTAKE : CLEARANCE);
  // The origin cross-aisles stay open across seeds. The receiving shutter and
  // defroster sit on the north arm, so leave that arm free on those floors.
  const aisles = fixedOrder ? AISLES.slice(1) : AISLES;
  const offset = Math.floor(random() * aisles.length);
  const markers = [...aisles.slice(offset), ...aisles.slice(0, offset)];
  return {
    rule,
    markers: markers.slice(0, rule === STOCKTAKE ? rule.target : 1),
    status: 'available',
    progress: 0,
    scanMs: 0,
    remainingMs: rule.durationSec * 1000,
  };
}

export function getWorkOrderMarker(order) {
  if (order?.status !== 'active') return null;
  const { rule, markers, progress, scanMs } = order;
  return {
    ...markers[rule.id === 'stocktake' ? progress : 0],
    radius: rule.radius,
    label: rule.id === 'stocktake' ? `SCAN ${progress + 1} / ${rule.target}` : 'CLEARANCE ZONE',
    fill: rule.id === 'stocktake' ? scanMs / SCAN_MS : progress / rule.target,
  };
}

export function isInWorkOrderZone(marker, point) {
  return Math.hypot(point?.x - marker.x, point?.y - marker.y) <= marker.radius;
}

export function tickWorkOrder(order, deltaMs, player) {
  if (order?.status !== 'active') return;
  const elapsedMs = Math.min(deltaMs, order.remainingMs);
  order.remainingMs -= elapsedMs;
  if (order.rule.id === 'stocktake') {
    const marker = getWorkOrderMarker(order);
    order.scanMs = isInWorkOrderZone(marker, player) ? order.scanMs + elapsedMs : 0;
    if (order.scanMs >= SCAN_MS) {
      order.progress += 1;
      order.scanMs = 0;
    }
  }
  if (order.progress >= order.rule.target) order.status = 'complete';
  else if (order.remainingMs <= 0) order.status = 'failed';
}

export function recordWorkOrderKill(order, enemy) {
  if (order?.status !== 'active' || order.rule.id !== 'clearance' ||
      !isInWorkOrderZone(getWorkOrderMarker(order), enemy)) return;
  order.progress += 1;
  if (order.progress >= order.rule.target) order.status = 'complete';
}

export function getWorkOrderSummary(order) {
  if (!order) return null;
  const { rule, status, progress } = order;
  const marker = getWorkOrderMarker(order);
  const description = !marker ? rule.description
    : rule.id === 'stocktake' ? `Hold the scan ring in the ${marker.name} aisle until it fills.`
      : `Defeat enemies inside the marked ${marker.name} aisle.`;
  return {
    title: rule.title,
    description,
    status,
    progress,
    target: rule.target,
    remainingSec: Math.ceil(order.remainingMs / 1000),
    rewardLabel: rule.rewardLabel,
  };
}
