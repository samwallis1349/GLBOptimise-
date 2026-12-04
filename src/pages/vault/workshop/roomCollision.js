/**
 * 2D floor collision & obstacle-avoidance solver for 3D LiveRoom interiors.
 * Operates in room world-space XZ coordinates (all config fractions are scaled by roomWidth at setup).
 */

export const DEFAULT_COLLISION = {
  enabled: true,
  agentRadius: 0.045,     // character collision radius (fraction of room width)
  wallMargin: 0.042,      // extra keep-out from inside walls & open floor edges (fraction of room width)
  furniturePad: 0.018,    // extra clearance around every floor obstacle AABB (fraction of room width)
  floorBand: 0.06,        // obstacles with bottom <= floorY + roomWidth * floorBand block walking
  avoidStrength: 1.45,    // tangential look-ahead steering weight around nearby obstacles
  avoidRange: 0.08,       // look-ahead distance (fraction of room width)
  debug: false,           // draw subtle floor outlines for walk bounds & colliders when true
};

/**
 * Clamp a point `(x, z)` strictly inside `bounds` inset by `radius`.
 */
export function clampToBounds(x, z, bounds, radius = 0) {
  if (!bounds) return { x, z, hit: false };
  const minX = bounds.minX + radius;
  const maxX = bounds.maxX - radius;
  const minZ = bounds.minZ + radius;
  const maxZ = bounds.maxZ - radius;
  const cx = minX <= maxX ? Math.min(maxX, Math.max(minX, x)) : (bounds.minX + bounds.maxX) / 2;
  const cz = minZ <= maxZ ? Math.min(maxZ, Math.max(minZ, z)) : (bounds.minZ + bounds.maxZ) / 2;
  return { x: cx, z: cz, hit: cx !== x || cz !== z };
}

/**
 * Signed clearance between circle `(x, z, r)` and an expanded AABB obstacle.
 * Returns `< 0` when penetrating, `0` when touching, `> 0` when clear.
 */
export function clearanceToBox(x, z, radius, box) {
  const pad = box.pad ?? 0;
  const minX = box.minX - pad;
  const maxX = box.maxX + pad;
  const minZ = box.minZ - pad;
  const maxZ = box.maxZ + pad;
  const qx = Math.min(maxX, Math.max(minX, x));
  const qz = Math.min(maxZ, Math.max(minZ, z));
  const dx = x - qx;
  const dz = z - qz;
  const d = Math.hypot(dx, dz);
  if (d > 1e-8) return d - radius;
  // Center is inside the box: distance to nearest face is negative
  const pen = Math.min(x - minX, maxX - x, z - minZ, maxZ - z);
  return -pen - radius;
}

/**
 * Check if circle `(x, z, radius)` is completely free of all obstacles and inside `bounds`.
 */
export function isSpotClear(x, z, radius, bounds, obstacles = []) {
  if (bounds) {
    if (x < bounds.minX + radius || x > bounds.maxX - radius || z < bounds.minZ + radius || z > bounds.maxZ - radius) {
      return false;
    }
  }
  for (const box of obstacles) {
    if (clearanceToBox(x, z, radius, box) < 0) return false;
  }
  return true;
}

/**
 * Check if the straight path from `(ax, az)` to `(bx, bz)` stays clear of all obstacles & bounds.
 */
export function isSegmentClear(ax, az, bx, bz, radius, bounds, obstacles = [], stepSize = Math.max(radius * 0.5, 0.02)) {
  const dist = Math.hypot(bx - ax, bz - az);
  const steps = Math.max(1, Math.ceil(dist / stepSize));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (!isSpotClear(ax + (bx - ax) * t, az + (bz - az) * t, radius, bounds, obstacles)) return false;
  }
  return true;
}

/**
 * Hard circle-vs-AABB + room-bounds resolution. Pushes `(x, z)` cleanly outside any penetrating
 * obstacles and clamps inside `bounds`. Runs up to 4 solver iterations for corners.
 */
export function resolveCollision(x, z, radius, bounds, obstacles = [], peers = []) {
  let px = x;
  let pz = z;
  let collided = false;

  for (let iter = 0; iter < 4; iter++) {
    let moved = false;

    for (const box of obstacles) {
      const pad = box.pad ?? 0;
      const minX = box.minX - pad;
      const maxX = box.maxX + pad;
      const minZ = box.minZ - pad;
      const maxZ = box.maxZ + pad;

      const qx = Math.min(maxX, Math.max(minX, px));
      const qz = Math.min(maxZ, Math.max(minZ, pz));
      const dx = px - qx;
      const dz = pz - qz;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        collided = true;
        moved = true;
        if (distSq > 1e-10) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist + 1e-4;
          px += (dx / dist) * push;
          pz += (dz / dist) * push;
        } else {
          // Center fell inside the box: push out through the nearest face
          const dLeft = px - minX;
          const dRight = maxX - px;
          const dTop = pz - minZ;
          const dBot = maxZ - pz;
          const m = Math.min(dLeft, dRight, dTop, dBot);
          if (m === dLeft) px = minX - radius - 1e-4;
          else if (m === dRight) px = maxX + radius + 1e-4;
          else if (m === dTop) pz = minZ - radius - 1e-4;
          else pz = maxZ + radius + 1e-4;
        }
      }
    }

    // Peer-to-peer character separation
    for (const peer of peers) {
      const minDist = radius + (peer.radius ?? radius);
      const dx = px - peer.x;
      const dz = pz - peer.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1e-6 && dist < minDist) {
        collided = true;
        moved = true;
        const push = (minDist - dist) * 0.5 + 1e-4;
        px += (dx / dist) * push;
        pz += (dz / dist) * push;
      }
    }

    const clamped = clampToBounds(px, pz, bounds, radius);
    if (clamped.hit) {
      px = clamped.x;
      pz = clamped.z;
      collided = true;
      moved = true;
    }

    if (!moved) break;
  }

  return { x: px, z: pz, collided };
}

/**
 * Compute a smooth desired heading (radians, matching Three.js `sin(yaw), cos(yaw)` forward)
 * towards `(tx, tz)` while softly steering around obstacles within `avoidRange`.
 */
export function computeAvoidanceHeading(x, z, tx, tz, radius, bounds, obstacles = [], { avoidRange = 0, avoidStrength = 1.4, turnBias = 1 } = {}) {
  const gdx = tx - x;
  const gdz = tz - z;
  const gLen = Math.hypot(gdx, gdz) || 1;
  let vx = gdx / gLen;
  let vz = gdz / gLen;

  if (avoidRange > 0 && avoidStrength > 0) {
    const reach = radius + avoidRange;
    for (const box of obstacles) {
      const pad = box.pad ?? 0;
      const minX = box.minX - pad;
      const maxX = box.maxX + pad;
      const minZ = box.minZ - pad;
      const maxZ = box.maxZ + pad;
      const qx = Math.min(maxX, Math.max(minX, x));
      const qz = Math.min(maxZ, Math.max(minZ, z));
      const dx = x - qx;
      const dz = z - qz;
      const dist = Math.hypot(dx, dz);
      if (dist > 1e-6 && dist < reach) {
        const w = ((reach - dist) / avoidRange) * avoidStrength;
        const nx = dx / dist;
        const nz = dz / dist;
        // Outward repulsion + stable tangential slide (deadzone uses turnBias to prevent left/right flip jitter)
        const t1x = -nz, t1z = nx;
        const t2x = nz, t2z = -nx;
        const d1 = t1x * vx + t1z * vz;
        const d2 = t2x * vx + t2z * vz;
        const useT1 = Math.abs(d1 - d2) < 0.15 ? turnBias >= 0 : d1 >= d2;
        const sx = useT1 ? t1x : t2x;
        const sz = useT1 ? t1z : t2z;
        vx += (nx * 0.7 + sx * 0.85) * w;
        vz += (nz * 0.7 + sz * 0.85) * w;
      }
    }
    if (bounds) {
      const wallReach = radius + avoidRange * 0.65;
      const dMinX = x - bounds.minX;
      const dMaxX = bounds.maxX - x;
      const dMinZ = z - bounds.minZ;
      const dMaxZ = bounds.maxZ - z;
      if (dMinX < wallReach) vx += ((wallReach - dMinX) / wallReach) * avoidStrength;
      if (dMaxX < wallReach) vx -= ((wallReach - dMaxX) / wallReach) * avoidStrength;
      if (dMinZ < wallReach) vz += ((wallReach - dMinZ) / wallReach) * avoidStrength;
      if (dMaxZ < wallReach) vz -= ((wallReach - dMaxZ) / wallReach) * avoidStrength;
    }
  }

  return Math.atan2(vx, vz);
}

/**
 * Fast 24x24 A* grid pathfinder over `bounds` around `obstacles`, with line-of-sight string pulling.
 * Returns an array of clear `[x, z]` waypoints ending at `[goalX, goalZ]` (or `null` if unreachable).
 */
export function findGridPath(startX, startZ, goalX, goalZ, radius, bounds, obstacles = [], cols = 24, rows = 24) {
  if (!bounds) return [[goalX, goalZ]];
  if (isSegmentClear(startX, startZ, goalX, goalZ, radius, bounds, obstacles)) {
    return [[goalX, goalZ]];
  }
  const minX = bounds.minX + radius;
  const maxX = bounds.maxX - radius;
  const minZ = bounds.minZ + radius;
  const maxZ = bounds.maxZ - radius;
  if (minX >= maxX || minZ >= maxZ) return null;

  const cellW = (maxX - minX) / (cols - 1);
  const cellH = (maxZ - minZ) / (rows - 1);
  const toWorld = (c, r) => [minX + c * cellW, minZ + r * cellH];
  const toCell = (x, z) => [
    Math.min(cols - 1, Math.max(0, Math.round((x - minX) / cellW))),
    Math.min(rows - 1, Math.max(0, Math.round((z - minZ) / cellH))),
  ];

  const total = cols * rows;
  const walkable = new Uint8Array(total);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const [wx, wz] = toWorld(c, r);
      walkable[r * cols + c] = isSpotClear(wx, wz, radius, bounds, obstacles) ? 1 : 0;
    }
  }

  const nearestWalkable = (c0, r0) => {
    if (walkable[r0 * cols + c0]) return [c0, r0];
    let best = null, bestD = Infinity;
    for (let rad = 1; rad <= 4 && !best; rad++) {
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          const nc = c0 + dc, nr = r0 + dr;
          if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
          if (!walkable[nr * cols + nc]) continue;
          const d = dc * dc + dr * dr;
          if (d < bestD) { bestD = d; best = [nc, nr]; }
        }
      }
    }
    return best;
  };

  const s0 = toCell(startX, startZ);
  const g0 = toCell(goalX, goalZ);
  const startCell = nearestWalkable(s0[0], s0[1]);
  const goalCell = nearestWalkable(g0[0], g0[1]);
  if (!startCell || !goalCell) return null;

  const startIdx = startCell[1] * cols + startCell[0];
  const goalIdx = goalCell[1] * cols + goalCell[0];
  const gScore = new Float32Array(total).fill(Infinity);
  const fScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const open = [startIdx];

  const h = (idx) => {
    const c = idx % cols, r = (idx - c) / cols;
    return Math.hypot((goalCell[0] - c) * cellW, (goalCell[1] - r) * cellH);
  };
  gScore[startIdx] = 0;
  fScore[startIdx] = h(startIdx);

  const dirs = [
    [1, 0, cellW], [-1, 0, cellW], [0, 1, cellH], [0, -1, cellH],
    [1, 1, Math.hypot(cellW, cellH)], [-1, 1, Math.hypot(cellW, cellH)],
    [1, -1, Math.hypot(cellW, cellH)], [-1, -1, Math.hypot(cellW, cellH)],
  ];

  let found = false;
  while (open.length) {
    let bestI = 0;
    for (let i = 1; i < open.length; i++) if (fScore[open[i]] < fScore[open[bestI]]) bestI = i;
    const cur = open.splice(bestI, 1)[0];
    if (cur === goalIdx) { found = true; break; }
    closed[cur] = 1;
    const cc = cur % cols, cr = (cur - cc) / cols;
    for (const [dc, dr, stepCost] of dirs) {
      const nc = cc + dc, nr = cr + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const nIdx = nr * cols + nc;
      if (closed[nIdx] || !walkable[nIdx]) continue;
      // Prevent diagonal corner cutting through blocked orthogonal neighbors
      if (dc !== 0 && dr !== 0 && (!walkable[cr * cols + nc] || !walkable[nr * cols + cc])) continue;
      const tentG = gScore[cur] + stepCost;
      if (tentG < gScore[nIdx]) {
        cameFrom[nIdx] = cur;
        gScore[nIdx] = tentG;
        fScore[nIdx] = tentG + h(nIdx);
        if (!open.includes(nIdx)) open.push(nIdx);
      }
    }
  }
  if (!found) return null;

  // Reconstruct raw grid waypoints
  const raw = [];
  let cur = goalIdx;
  while (cur !== -1 && cur !== startIdx) {
    const c = cur % cols, r = (cur - c) / cols;
    raw.push(toWorld(c, r));
    cur = cameFrom[cur];
  }
  raw.reverse();
  if (isSpotClear(goalX, goalZ, radius, bounds, obstacles)) raw.push([goalX, goalZ]);
  if (!raw.length) return [[goalX, goalZ]];

  // String-pulling simplification: keep fewest straight clear legs
  const smooth = [];
  let ax = startX, az = startZ, i = 0;
  while (i < raw.length) {
    let farthest = i;
    for (let j = raw.length - 1; j > i; j--) {
      if (isSegmentClear(ax, az, raw[j][0], raw[j][1], radius, bounds, obstacles)) {
        farthest = j;
        break;
      }
    }
    smooth.push(raw[farthest]);
    ax = raw[farthest][0];
    az = raw[farthest][1];
    i = farthest + 1;
  }
  return smooth;
}
