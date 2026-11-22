/**
 * Vector Path Optimizer.
 *
 * Implements:
 * - Closed-polygon Ramer–Douglas–Peucker (RDP) simplification
 * - Corner-preserving smoothing (keeps sharp corners crisp, smooths organic curves)
 * - Cubic Bézier curve fitting (Catmull-Rom tangent-continuous cubic splines with corner breaks)
 * - Duplicate path removal
 * - Hole-preserving compound path grouping (pairs interior holes with their enclosing outer loop)
 */

function pointToSegmentDistSq(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const ex = p.x - a.x;
    const ey = p.y - a.y;
    return ex * ex + ey * ey;
  }
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const px = a.x + t * dx;
  const py = a.y + t * dy;
  const ex = p.x - px;
  const ey = p.y - py;
  return ex * ex + ey * ey;
}

function rdpOpen(pts, start, end, epsSq, out) {
  let maxDistSq = 0;
  let maxIdx = start;
  const a = pts[start];
  const b = pts[end];
  for (let i = start + 1; i < end; i++) {
    const d = pointToSegmentDistSq(pts[i], a, b);
    if (d > maxDistSq) {
      maxDistSq = d;
      maxIdx = i;
    }
  }
  if (maxDistSq > epsSq && maxIdx !== start && maxIdx !== end) {
    rdpOpen(pts, start, maxIdx, epsSq, out);
    out.push(pts[maxIdx]);
    rdpOpen(pts, maxIdx, end, epsSq, out);
  }
}

/**
 * Closed-loop RDP simplification.
 */
export function simplifyClosedPolygon(pts, epsilon) {
  const n = pts.length;
  if (n <= 4 || epsilon <= 0.01) return pts;

  // Find two farthest vertices to split the closed loop cleanly
  let iA = 0;
  let iB = Math.floor(n / 2);
  let maxD = -1;
  for (let i = 1; i < n; i++) {
    const dx = pts[i].x - pts[0].x;
    const dy = pts[i].y - pts[0].y;
    const d = dx * dx + dy * dy;
    if (d > maxD) {
      maxD = d;
      iB = i;
    }
  }
  maxD = -1;
  for (let i = 0; i < n; i++) {
    const dx = pts[i].x - pts[iB].x;
    const dy = pts[i].y - pts[iB].y;
    const d = dx * dx + dy * dy;
    if (d > maxD) {
      maxD = d;
      iA = i;
    }
  }

  if (iA === iB) return pts;
  if (iA > iB) {
    const tmp = iA;
    iA = iB;
    iB = tmp;
  }

  const epsSq = epsilon * epsilon;

  // Chain 1: iA -> iB
  const chain1 = pts.slice(iA, iB + 1);
  // Chain 2: iB -> end -> 0 -> iA
  const chain2 = pts.slice(iB).concat(pts.slice(0, iA + 1));

  const res = [chain1[0]];
  rdpOpen(chain1, 0, chain1.length - 1, epsSq, res);
  res.push(chain1[chain1.length - 1]);
  rdpOpen(chain2, 0, chain2.length - 1, epsSq, res);

  return res.length >= 3 ? res : pts;
}

/**
 * Detect sharp corners by cosine of turn angle.
 */
function computeCornerFlags(pts, cornerCosThreshold) {
  const n = pts.length;
  const corners = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-6 || l2 < 1e-6) {
      corners[i] = 1;
      continue;
    }
    const cosAngle = (v1x * v2x + v1y * v2y) / (l1 * l2);
    // Small/negative cosAngle means a sharp turn
    if (cosAngle < cornerCosThreshold) {
      corners[i] = 1;
    }
  }
  return corners;
}

/**
 * Corner-preserving Laplacian smoothing for closed polygons.
 */
export function smoothClosedPolygon(pts, smoothingStrength, edgeAccuracy) {
  const n = pts.length;
  if (n <= 4 || smoothingStrength <= 4) return pts;

  const iterations = smoothingStrength > 72 ? 3 : smoothingStrength > 35 ? 2 : 1;
  const alpha = 0.18 + (smoothingStrength / 100) * 0.28; // 0.18..0.46
  // Higher edgeAccuracy preserves sharper corners
  const cornerAngleDeg = 42 + (edgeAccuracy / 100) * 32; // 42..74 deg turn threshold
  const cornerCos = Math.cos((cornerAngleDeg * Math.PI) / 180);

  let cur = pts.map((p) => ({ x: p.x, y: p.y }));
  const corners = computeCornerFlags(cur, cornerCos);

  for (let it = 0; it < iterations; it++) {
    const nextPts = new Array(n);
    for (let i = 0; i < n; i++) {
      if (corners[i]) {
        nextPts[i] = cur[i];
        continue;
      }
      const prev = cur[(i - 1 + n) % n];
      const curr = cur[i];
      const next = cur[(i + 1) % n];
      const avgX = (prev.x + next.x) * 0.5;
      const avgY = (prev.y + next.y) * 0.5;
      nextPts[i] = {
        x: curr.x + (avgX - curr.x) * alpha,
        y: curr.y + (avgY - curr.y) * alpha,
      };
    }
    cur = nextPts;
  }

  return cur;
}

function fmt(n) {
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

/**
 * Convert a closed polygon into an SVG path subpath (`M ... C ... Z` or `L` on sharp segments)
 * using Catmull-Rom to Cubic Bézier conversion with automatic corner preservation.
 */
export function polygonToSvgSubpath(pts, scaleX, scaleY, curveTension, edgeAccuracy) {
  const n = pts.length;
  if (n < 3) return '';

  const scaled = pts.map((p) => ({ x: p.x * scaleX, y: p.y * scaleY }));

  if (curveTension <= 0.04) {
    let d = `M${fmt(scaled[0].x)} ${fmt(scaled[0].y)}`;
    for (let i = 1; i < n; i++) {
      d += ` L${fmt(scaled[i].x)} ${fmt(scaled[i].y)}`;
    }
    return `${d}Z`;
  }

  const cornerAngleDeg = 46 + (edgeAccuracy / 100) * 28;
  const cornerCos = Math.cos((cornerAngleDeg * Math.PI) / 180);
  const corners = computeCornerFlags(scaled, cornerCos);
  const tFactor = curveTension / 6; // Catmull-Rom tangent scale

  let d = `M${fmt(scaled[0].x)} ${fmt(scaled[0].y)}`;

  for (let i = 0; i < n; i++) {
    const p0 = scaled[(i - 1 + n) % n];
    const p1 = scaled[i];
    const p2 = scaled[(i + 1) % n];
    const p3 = scaled[(i + 2) % n];

    const segLen = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    if (segLen < 0.05) continue;

    // Straight line if both endpoints are sharp corners
    if (corners[i] && corners[(i + 1) % n]) {
      d += ` L${fmt(p2.x)} ${fmt(p2.y)}`;
      continue;
    }

    // Clamp handle lengths to 45% of segment length to guarantee zero overshoot loops
    const maxHandle = segLen * 0.45;

    let c1x;
    let c1y;
    if (corners[i]) {
      c1x = p1.x + (p2.x - p1.x) * 0.25;
      c1y = p1.y + (p2.y - p1.y) * 0.25;
    } else {
      let tx = (p2.x - p0.x) * tFactor;
      let ty = (p2.y - p0.y) * tFactor;
      const tl = Math.hypot(tx, ty);
      if (tl > maxHandle) {
        tx = (tx / tl) * maxHandle;
        ty = (ty / tl) * maxHandle;
      }
      c1x = p1.x + tx;
      c1y = p1.y + ty;
    }

    let c2x;
    let c2y;
    if (corners[(i + 1) % n]) {
      c2x = p2.x - (p2.x - p1.x) * 0.25;
      c2y = p2.y - (p2.y - p1.y) * 0.25;
    } else {
      let tx = (p3.x - p1.x) * tFactor;
      let ty = (p3.y - p1.y) * tFactor;
      const tl = Math.hypot(tx, ty);
      if (tl > maxHandle) {
        tx = (tx / tl) * maxHandle;
        ty = (ty / tl) * maxHandle;
      }
      c2x = p2.x - tx;
      c2y = p2.y - ty;
    }

    d += ` C${fmt(c1x)} ${fmt(c1y)},${fmt(c2x)} ${fmt(c2y)},${fmt(p2.x)} ${fmt(p2.y)}`;
  }

  return `${d}Z`;
}

/**
 * Ray-casting point-in-polygon test to pair holes with their smallest enclosing outer contour.
 */
function pointInPolygon(pt, poly) {
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function bboxContains(outer, inner) {
  return (
    outer.minX <= inner.minX &&
    outer.minY <= inner.minY &&
    outer.maxX >= inner.maxX &&
    outer.maxY >= inner.maxY
  );
}

/**
 * Optimize all contours for a single colour layer, pairing holes with their enclosing
 * outer contours so every resulting SVG `<path>` is a valid, self-contained editable shape.
 */
export function optimizeLayerContours(loops, scaleX, scaleY, settings) {
  const simplification = settings.pathSimplification ?? 32;
  const smoothing = settings.pathSmoothing ?? 45;
  const edgeAccuracy = settings.edgeAccuracy ?? 70;
  const minArea = Math.max(1, (settings.minShapeSize ?? 18) * 0.25);

  // RDP epsilon in working pixels: 0.35 (ultra crisp) to 2.8 (simplified)
  const epsilon =
    0.35 + (simplification / 100) * 2.1 * (1.25 - (edgeAccuracy / 100) * 0.55);
  // Cubic Bézier tension: 0 (polygonal) to 1.0 (smooth curves)
  const curveTension = smoothing / 100;

  const outers = [];
  const holes = [];

  for (let i = 0; i < loops.length; i++) {
    const loop = loops[i];
    if (loop.absArea < minArea) continue;

    // 1. Pre-smooth stair-step pixel edges before RDP
    const smoothed = smoothClosedPolygon(loop.points, smoothing, edgeAccuracy);
    // 2. RDP simplify
    const simplified = simplifyClosedPolygon(smoothed, epsilon);
    if (simplified.length < 3) continue;

    const subpath = polygonToSvgSubpath(simplified, scaleX, scaleY, curveTension, edgeAccuracy);
    if (!subpath) continue;

    const entry = {
      subpath,
      points: simplified,
      absArea: loop.absArea,
      bbox: loop.bbox,
      nodeCount: simplified.length,
      holes: [],
    };

    if (loop.isHole) {
      holes.push(entry);
    } else {
      outers.push(entry);
    }
  }

  // Sort outers smallest-first so each hole attaches to its tightest enclosing parent
  outers.sort((a, b) => a.absArea - b.absArea);

  for (let h = 0; h < holes.length; h++) {
    const hole = holes[h];
    const samplePt = hole.points[0];
    let attached = false;
    for (let o = 0; o < outers.length; o++) {
      const outer = outers[o];
      if (!bboxContains(outer.bbox, hole.bbox)) continue;
      if (pointInPolygon(samplePt, outer.points)) {
        outer.holes.push(hole);
        attached = true;
        break;
      }
    }
    // If an orphan hole has no enclosing outer (edge case), ignore rather than creating inverted shape
    if (!attached) continue;
  }

  // Build deduplicated compound paths (largest shapes first within the layer)
  outers.sort((a, b) => b.absArea - a.absArea);
  const seenD = new Set();
  const shapes = [];

  for (let o = 0; o < outers.length; o++) {
    const outer = outers[o];
    let d = outer.subpath;
    let nodeCount = outer.nodeCount;
    for (let h = 0; h < outer.holes.length; h++) {
      d += ` ${outer.holes[h].subpath}`;
      nodeCount += outer.holes[h].nodeCount;
    }
    if (seenD.has(d)) continue;
    seenD.add(d);

    shapes.push({
      d,
      area: outer.absArea * scaleX * scaleY,
      nodeCount,
      holeCount: outer.holes.length,
      bbox: {
        minX: outer.bbox.minX * scaleX,
        minY: outer.bbox.minY * scaleY,
        maxX: outer.bbox.maxX * scaleX,
        maxY: outer.bbox.maxY * scaleY,
      },
    });
  }

  return shapes;
}

