/**
 * Exact Topological Contour & Hole Extractor (Crack-Edge Tracing).
 *
 * For each colour layer c:
 * - Emits directed unit boundary edges along the pixel grid cracks separating
 *   pixels of colour c (inside, on the right in screen Y-down coords) from non-c pixels.
 * - Chains edges into closed loops, cleanly handling saddle vertices (2-in / 2-out)
 *   so outer boundaries and interior holes NEVER self-intersect and holes are preserved
 *   for SVG `fill-rule="evenodd"`.
 * - Collapses collinear grid steps into minimal exact corner polylines.
 */

/**
 * Signed shoelace area of a closed polygon in screen coords (Y-down).
 * Positive = clockwise in screen coords (outer boundary with our edge orientation),
 * Negative = counter-clockwise (hole).
 */
export function signedPolygonArea(pts) {
  let sum = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

/**
 * Compute bounding box of a point list.
 */
export function computeBBox(pts) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const { x, y } = pts[i];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Collapse strictly collinear consecutive vertices on a closed loop.
 */
function collapseCollinear(pts) {
  const n = pts.length;
  if (n <= 3) return pts;
  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    // Cross product == 0 means strictly collinear
    if (dx1 * dy2 - dy1 * dx2 !== 0) {
      out.push(curr);
    }
  }
  return out.length >= 3 ? out : pts;
}

/**
 * Extract all closed contours (outer boundaries + interior holes) for a single colour ID.
 *
 * Edge convention (screen coords, Y increases downward):
 * Each pixel (x, y) covers [x, x+1] x [y, y+1].
 * Keeping the interior pixel to the RIGHT of the directed edge:
 *   Top edge (outside above):    (x, y) -> (x+1, y)     dir = 0 (Right)
 *   Right edge (outside right):  (x+1, y) -> (x+1, y+1) dir = 1 (Down)
 *   Bottom edge (outside below): (x+1, y+1) -> (x, y+1) dir = 2 (Left)
 *   Left edge (outside left):    (x, y+1) -> (x, y)     dir = 3 (Up)
 */
export function extractLayerContours(labels, width, height, colorId) {
  const stride = width + 1;
  // Map start vertex key -> array of outgoing edges { toKey, tx, ty, dir, used }
  const adj = new Map();
  let edgeCount = 0;

  const addEdge = (sx, sy, tx, ty, dir) => {
    const sk = sy * stride + sx;
    const tk = ty * stride + tx;
    let list = adj.get(sk);
    if (!list) {
      list = [];
      adj.set(sk, list);
    }
    list.push({ toKey: tk, tx, ty, dir, used: false });
    edgeCount++;
  };

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      if (labels[row + x] !== colorId) continue;

      // Top
      if (y === 0 || labels[row - width + x] !== colorId) {
        addEdge(x, y, x + 1, y, 0);
      }
      // Right
      if (x === width - 1 || labels[row + x + 1] !== colorId) {
        addEdge(x + 1, y, x + 1, y + 1, 1);
      }
      // Bottom
      if (y === height - 1 || labels[row + width + x] !== colorId) {
        addEdge(x + 1, y + 1, x, y + 1, 2);
      }
      // Left
      if (x === 0 || labels[row + x - 1] !== colorId) {
        addEdge(x, y + 1, x, y, 3);
      }
    }
  }

  if (edgeCount === 0) return [];

  const loops = [];

  for (const [startKey, startEdges] of adj.entries()) {
    for (let ei = 0; ei < startEdges.length; ei++) {
      const firstEdge = startEdges[ei];
      if (firstEdge.used) continue;

      const pts = [];
      const sy = Math.floor(startKey / stride);
      const sx = startKey - sy * stride;
      pts.push({ x: sx, y: sy });

      let curEdge = firstEdge;
      let guard = 0;
      const maxSteps = edgeCount + 4;

      while (curEdge && !curEdge.used && guard++ < maxSteps) {
        curEdge.used = true;
        const nextKey = curEdge.toKey;
        const prevDir = curEdge.dir;

        if (nextKey === startKey) {
          break;
        }

        pts.push({ x: curEdge.tx, y: curEdge.ty });

        const candidates = adj.get(nextKey);
        if (!candidates || candidates.length === 0) break;

        if (candidates.length === 1) {
          curEdge = candidates[0].used ? null : candidates[0];
        } else {
          // Saddle vertex (2 diagonal pixels meet): prefer turning right (keeps loops disjoint & non-crossing)
          const preferredDir = (prevDir + 1) & 3;
          let chosen = null;
          for (let k = 0; k < candidates.length; k++) {
            if (!candidates[k].used && candidates[k].dir === preferredDir) {
              chosen = candidates[k];
              break;
            }
          }
          if (!chosen) {
            for (let k = 0; k < candidates.length; k++) {
              if (!candidates[k].used) {
                chosen = candidates[k];
                break;
              }
            }
          }
          curEdge = chosen;
        }
      }

      if (pts.length >= 4) {
        const clean = collapseCollinear(pts);
        const area = signedPolygonArea(clean);
        loops.push({
          points: clean,
          signedArea: area,
          absArea: Math.abs(area),
          isHole: area < 0,
          bbox: computeBBox(clean),
        });
      }
    }
  }

  return loops;
}

/**
 * Extract contours for all palette colours.
 * @param {Int16Array} labels
 * @param {Array<object>} palette
 * @param {number} width
 * @param {number} height
 */
export function extractAllContours(labels, palette, width, height) {
  const results = [];
  for (let i = 0; i < palette.length; i++) {
    const pal = palette[i];
    if (!pal || pal.count === 0) continue;
    const loops = extractLayerContours(labels, width, height, pal.id);
    if (loops.length > 0) {
      results.push({
        colorId: pal.id,
        paletteEntry: pal,
        loops,
      });
    }
  }
  return results;
}

