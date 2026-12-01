const TWO_PI = Math.PI * 2;
const CORNER_EPS_RAD = 0.0008;

export const FLASHLIGHT_CONFIG = {
  coneWorldReach: 375,
  halfConeRad: 0.49,
  lampOffsetPx: 6,
  personalAuraRadius: 72,
};

/**
 * Wraps an angle in radians into [-PI, PI].
 */
function wrapAngle(angle) {
  let a = (angle + Math.PI) % TWO_PI;
  if (a < 0) a += TWO_PI;
  return a - Math.PI;
}

/**
 * Filters axis-aligned obstacles to those intersecting `[ox - maxDist, ox + maxDist] × [oy - maxDist, oy + maxDist]`
 * and precomputes `right`/`bottom` bounds, excluding any box containing the origin.
 */
function collectNearbyBoxes(ox, oy, maxDist, obstacles) {
  if (!Array.isArray(obstacles) || obstacles.length === 0) return [];
  const minX = ox - maxDist;
  const maxX = ox + maxDist;
  const minY = oy - maxDist;
  const maxY = oy + maxDist;
  const boxes = [];

  for (let i = 0; i < obstacles.length; i += 1) {
    const obs = obstacles[i];
    if (!obs) continue;
    const x = obs.x;
    const y = obs.y;
    const right = x + obs.width;
    const bottom = y + obs.height;
    if (right < minX || x > maxX || bottom < minY || y > maxY) continue;
    // Skip any box that already contains the light origin so rays never dead-end at 0px
    if (ox >= x - 0.5 && ox <= right + 0.5 && oy >= y - 0.5 && oy <= bottom + 0.5) continue;
    boxes.push({ x, y, right, bottom });
  }
  return boxes;
}

/**
 * Casts a single ray from `(ox, oy)` along `(dx, dy)` up to `maxDist` against pre-filtered AABBs.
 * Extends hit distance up to `revealDepthPx` into the front face of the hit shelf (clamped so it
 * never exits the far side of the obstacle), lighting shelf fronts without leaking through walls.
 */
function castRayAgainstBoxes(ox, oy, dx, dy, maxDist, boxes, revealDepthPx) {
  let bestDist = maxDist;
  let bestTmax = maxDist;
  let hit = false;

  for (let i = 0; i < boxes.length; i += 1) {
    const b = boxes[i];
    let tmin = -Infinity;
    let tmax = bestDist;

    if (Math.abs(dx) < 1e-8) {
      if (ox < b.x || ox > b.right) continue;
    } else {
      const invX = 1 / dx;
      let t1 = (b.x - ox) * invX;
      let t2 = (b.right - ox) * invX;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmax <= 0 || tmin > tmax) continue;
    }

    if (Math.abs(dy) < 1e-8) {
      if (oy < b.y || oy > b.bottom) continue;
    } else {
      const invY = 1 / dy;
      let t1 = (b.y - oy) * invY;
      let t2 = (b.bottom - oy) * invY;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmax <= 0 || tmin > tmax) continue;
    }

    if (tmin > 0 && tmin < bestDist) {
      bestDist = tmin;
      bestTmax = tmax;
      hit = true;
    }
  }

  if (!hit) {
    return {
      x: ox + dx * maxDist,
      y: oy + dy * maxDist,
      dist: maxDist,
      hit: false,
    };
  }

  const safeReveal =
    revealDepthPx > 0
      ? Math.min(revealDepthPx, Math.max(0, bestTmax - bestDist - 2))
      : 0;
  const finalDist = Math.min(maxDist, bestDist + safeReveal);
  return {
    x: ox + dx * finalDist,
    y: oy + dy * finalDist,
    dist: finalDist,
    hit: true,
  };
}

/**
 * Computes a raycasted visibility cone polygon centered at `(ox, oy)` facing `aimAngle`.
 * Uses uniform arc samples + corner-grazing rays (`±CORNER_EPS_RAD`) for crisp wall shadows.
 *
 * @param {number} ox
 * @param {number} oy
 * @param {number} aimAngle
 * @param {number} halfConeRad
 * @param {number} maxDist
 * @param {Array<{x:number,y:number,width:number,height:number}>} obstacles
 * @param {{ revealDepthPx?: number, arcSteps?: number }} [opts]
 * @returns {{ origin: {x:number,y:number}, points: Array<{x:number,y:number,dist:number,hit:boolean}> }}
 */
export function computeRaycastCone(
  ox,
  oy,
  aimAngle,
  halfConeRad,
  maxDist,
  obstacles,
  opts = {}
) {
  const revealDepthPx = opts.revealDepthPx ?? 9;
  const arcSteps = opts.arcSteps ?? 24;
  const boxes = collectNearbyBoxes(ox, oy, maxDist, obstacles);

  const relAngles = [];
  for (let i = 0; i <= arcSteps; i += 1) {
    relAngles.push(-halfConeRad + (2 * halfConeRad * i) / arcSteps);
  }

  const maxCornerDistSq = (maxDist * 1.12) ** 2;
  for (let i = 0; i < boxes.length; i += 1) {
    const b = boxes[i];
    const corners = [
      [b.x, b.y],
      [b.right, b.y],
      [b.x, b.bottom],
      [b.right, b.bottom],
    ];
    for (let c = 0; c < 4; c += 1) {
      const cx = corners[c][0];
      const cy = corners[c][1];
      const dx = cx - ox;
      const dy = cy - oy;
      if (dx * dx + dy * dy > maxCornerDistSq) continue;
      const rel = wrapAngle(Math.atan2(dy, dx) - aimAngle);
      if (rel >= -halfConeRad - 0.015 && rel <= halfConeRad + 0.015) {
        for (const offset of [-CORNER_EPS_RAD, 0, CORNER_EPS_RAD]) {
          const clamped = Math.max(-halfConeRad, Math.min(halfConeRad, rel + offset));
          relAngles.push(clamped);
        }
      }
    }
  }

  relAngles.sort((a, b) => a - b);

  const points = [];
  let prevAngle = -Infinity;
  for (let i = 0; i < relAngles.length; i += 1) {
    const rel = relAngles[i];
    if (rel - prevAngle < 0.00015) continue;
    prevAngle = rel;
    const worldAngle = aimAngle + rel;
    const pt = castRayAgainstBoxes(
      ox,
      oy,
      Math.cos(worldAngle),
      Math.sin(worldAngle),
      maxDist,
      boxes,
      revealDepthPx
    );
    points.push(pt);
  }

  return {
    origin: { x: ox, y: oy },
    points,
  };
}

/**
 * Computes a full 360° raycasted visibility polygon around `(ox, oy)` up to `maxDist`.
 *
 * @param {number} ox
 * @param {number} oy
 * @param {number} maxDist
 * @param {Array<{x:number,y:number,width:number,height:number}>} obstacles
 * @param {{ revealDepthPx?: number, arcSteps?: number }} [opts]
 * @returns {{ origin: {x:number,y:number}, points: Array<{x:number,y:number,dist:number,hit:boolean}> }}
 */
export function computeRaycastCircle(
  ox,
  oy,
  maxDist,
  obstacles,
  opts = {}
) {
  const revealDepthPx = opts.revealDepthPx ?? 8;
  const arcSteps = opts.arcSteps ?? 32;
  const boxes = collectNearbyBoxes(ox, oy, maxDist, obstacles);

  const angles = [];
  for (let i = 0; i < arcSteps; i += 1) {
    angles.push(-Math.PI + (TWO_PI * i) / arcSteps);
  }

  const maxCornerDistSq = (maxDist * 1.12) ** 2;
  for (let i = 0; i < boxes.length; i += 1) {
    const b = boxes[i];
    const corners = [
      [b.x, b.y],
      [b.right, b.y],
      [b.x, b.bottom],
      [b.right, b.bottom],
    ];
    for (let c = 0; c < 4; c += 1) {
      const cx = corners[c][0];
      const cy = corners[c][1];
      const dx = cx - ox;
      const dy = cy - oy;
      if (dx * dx + dy * dy > maxCornerDistSq) continue;
      const ang = Math.atan2(dy, dx);
      for (const offset of [-CORNER_EPS_RAD, 0, CORNER_EPS_RAD]) {
        angles.push(wrapAngle(ang + offset));
      }
    }
  }

  angles.sort((a, b) => a - b);

  const points = [];
  let prevAngle = -Infinity;
  for (let i = 0; i < angles.length; i += 1) {
    const ang = angles[i];
    if (ang - prevAngle < 0.0002) continue;
    prevAngle = ang;
    const pt = castRayAgainstBoxes(
      ox,
      oy,
      Math.cos(ang),
      Math.sin(ang),
      maxDist,
      boxes,
      revealDepthPx
    );
    points.push(pt);
  }

  return {
    origin: { x: ox, y: oy },
    points,
  };
}

/**
 * Performs an exact AABB slab line-of-sight test between `(ox, oy)` and `(tx, ty)`.
 * Returns `true` when no obstacle blocks the segment before `dist - 2`.
 *
 * @param {number} ox
 * @param {number} oy
 * @param {number} tx
 * @param {number} ty
 * @param {Array<{x:number,y:number,width:number,height:number}>} obstacles
 * @returns {boolean}
 */
export function hasRaycastLineOfSight(ox, oy, tx, ty, obstacles) {
  const dx = tx - ox;
  const dy = ty - oy;
  const dist = Math.hypot(dx, dy);
  if (dist <= 1e-4) return true;

  const boxes = collectNearbyBoxes(ox, oy, dist, obstacles);
  if (boxes.length === 0) return true;

  const ray = castRayAgainstBoxes(ox, oy, dx / dist, dy / dist, dist, boxes, 0);
  return !ray.hit || ray.dist >= dist - 2;
}

/**
 * Checks whether `(tx, ty)` lies within the unobstructed flashlight cone from `(ox, oy)`.
 *
 * @param {number} ox
 * @param {number} oy
 * @param {number} aimAngle
 * @param {number} halfConeRad
 * @param {number} maxDist
 * @param {number} tx
 * @param {number} ty
 * @param {Array<{x:number,y:number,width:number,height:number}>} obstacles
 * @returns {boolean}
 */
export function isPointIlluminatedByCone(
  ox,
  oy,
  aimAngle,
  halfConeRad,
  maxDist,
  tx,
  ty,
  obstacles
) {
  const dx = tx - ox;
  const dy = ty - oy;
  const dist = Math.hypot(dx, dy);
  if (dist > maxDist) return false;
  if (dist <= 1e-4) return true;

  const delta = Math.abs(wrapAngle(Math.atan2(dy, dx) - aimAngle));
  if (delta > halfConeRad) return false;

  return hasRaycastLineOfSight(ox, oy, tx, ty, obstacles);
}
