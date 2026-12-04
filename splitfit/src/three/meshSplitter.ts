import * as THREE from 'three';
import type {
  CutIsland,
  CutterConfig,
  FittingStyle,
  PushFitFitting,
  ToleranceMode,
  Vec2,
} from '../types/splitter';

export interface PlaneFrame {
  p0: THREE.Vector3;
  normal: THREE.Vector3;
  uAxis: THREE.Vector3;
  vAxis: THREE.Vector3;
}

export function buildPlaneFrame(
  planePoint: THREE.Vector3,
  planeNormal: THREE.Vector3,
): PlaneFrame {
  const normal = planeNormal.clone().normalize();
  const helper =
    Math.abs(normal.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const uAxis = new THREE.Vector3().crossVectors(helper, normal).normalize();
  const vAxis = new THREE.Vector3().crossVectors(normal, uAxis).normalize();
  return { p0: planePoint.clone(), normal, uAxis, vAxis };
}

function projectTo2D(p: THREE.Vector3, frame: PlaneFrame): Vec2 {
  const rx = p.x - frame.p0.x;
  const ry = p.y - frame.p0.y;
  const rz = p.z - frame.p0.z;
  return {
    x: rx * frame.uAxis.x + ry * frame.uAxis.y + rz * frame.uAxis.z,
    y: rx * frame.vAxis.x + ry * frame.vAxis.y + rz * frame.vAxis.z,
  };
}

function unprojectTo3D(u: number, v: number, z: number, frame: PlaneFrame): THREE.Vector3 {
  return new THREE.Vector3(
    frame.p0.x + frame.uAxis.x * u + frame.vAxis.x * v + frame.normal.x * z,
    frame.p0.y + frame.uAxis.y * u + frame.vAxis.y * v + frame.normal.y * z,
    frame.p0.z + frame.uAxis.z * u + frame.vAxis.z * v + frame.normal.z * z,
  );
}

function signedPolygonArea(pts: Vec2[]): number {
  let area = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

export function pointInPolygon(pt: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegmentSq(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-12) {
    return (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const px = a.x + t * dx;
  const py = a.y + t * dy;
  return (p.x - px) ** 2 + (p.y - py) ** 2;
}

export function minDistanceToLoops(pt: Vec2, outer: Vec2[], holes: Vec2[][]): number {
  let minSq = Infinity;
  const checkLoop = (loop: Vec2[]) => {
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i];
      const b = loop[(i + 1) % loop.length];
      const dSq = distToSegmentSq(pt, a, b);
      if (dSq < minSq) minSq = dSq;
    }
  };
  checkLoop(outer);
  for (const h of holes) checkLoop(h);
  return Math.sqrt(minSq);
}

function isPointInsideIsland(pt: Vec2, outer: Vec2[], holes: Vec2[][]): boolean {
  if (!pointInPolygon(pt, outer)) return false;
  for (const h of holes) {
    if (pointInPolygon(pt, h)) return false;
  }
  return true;
}

function findPoleOfInaccessibility(
  outer: Vec2[],
  holes: Vec2[][],
): { center: Vec2; radius: number; principalAngle: number; spanLength: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  let sumX = 0;
  let sumY = 0;
  for (const p of outer) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    sumX += p.x;
    sumY += p.y;
  }

  const meanX = sumX / Math.max(1, outer.length);
  const meanY = sumY / Math.max(1, outer.length);

  // Covariance for principal axis
  let cxx = 0;
  let cyy = 0;
  let cxy = 0;
  for (const p of outer) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    cxx += dx * dx;
    cyy += dy * dy;
    cxy += dx * dy;
  }
  const principalAngle = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  const cosA = Math.cos(principalAngle);
  const sinA = Math.sin(principalAngle);
  let minProj = Infinity;
  let maxProj = -Infinity;
  for (const p of outer) {
    const proj = (p.x - meanX) * cosA + (p.y - meanY) * sinA;
    if (proj < minProj) minProj = proj;
    if (proj > maxProj) maxProj = proj;
  }
  const spanLength = Math.max(0, maxProj - minProj);

  let bestPt: Vec2 = { x: meanX, y: meanY };
  let bestRadius = isPointInsideIsland(bestPt, outer, holes)
    ? minDistanceToLoops(bestPt, outer, holes)
    : -1;

  const gridSteps = 14;
  const w = Math.max(maxX - minX, 1e-3);
  const h = Math.max(maxY - minY, 1e-3);

  for (let ix = 0; ix <= gridSteps; ix++) {
    for (let iy = 0; iy <= gridSteps; iy++) {
      const candidate: Vec2 = {
        x: minX + (ix / gridSteps) * w,
        y: minY + (iy / gridSteps) * h,
      };
      if (!isPointInsideIsland(candidate, outer, holes)) continue;
      const dist = minDistanceToLoops(candidate, outer, holes);
      if (dist > bestRadius) {
        bestRadius = dist;
        bestPt = candidate;
      }
    }
  }

  // Local refinement around bestPt
  let step = Math.max(w, h) / (gridSteps * 2);
  for (let iter = 0; iter < 4; iter++) {
    let improved = false;
    for (const [ox, oy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const cand = { x: bestPt.x + ox * step, y: bestPt.y + oy * step };
      if (!isPointInsideIsland(cand, outer, holes)) continue;
      const dist = minDistanceToLoops(cand, outer, holes);
      if (dist > bestRadius) {
        bestRadius = dist;
        bestPt = cand;
        improved = true;
      }
    }
    if (!improved) step *= 0.5;
  }

  return {
    center: bestPt,
    radius: Math.max(bestRadius, 0),
    principalAngle,
    spanLength,
  };
}

interface Seg2D {
  a: Vec2;
  b: Vec2;
  used: boolean;
}

function buildIslandsFromSegments(segments: Seg2D[]): CutIsland[] {
  if (segments.length < 3) return [];

  const quantizeKey = (p: Vec2) => `${Math.round(p.x * 500)},${Math.round(p.y * 500)}`;
  const startBuckets = new Map<string, number[]>();
  segments.forEach((seg, idx) => {
    const k = quantizeKey(seg.a);
    const list = startBuckets.get(k);
    if (list) list.push(idx);
    else startBuckets.set(k, [idx]);
  });

  const rawLoops: Vec2[][] = [];

  for (let i = 0; i < segments.length; i++) {
    if (segments[i].used) continue;

    const loop: Vec2[] = [];
    let currentIdx = i;
    const loopStart = segments[i].a;

    while (currentIdx !== -1 && loop.length < segments.length + 2) {
      const seg = segments[currentIdx];
      seg.used = true;
      loop.push(seg.a);

      // Closed back to start?
      const dStartSq = (seg.b.x - loopStart.x) ** 2 + (seg.b.y - loopStart.y) ** 2;
      if (loop.length >= 3 && dStartSq < 0.04) {
        break;
      }

      // Exact bucket match first
      let nextIdx = -1;
      const bucket = startBuckets.get(quantizeKey(seg.b));
      if (bucket) {
        for (const cand of bucket) {
          if (!segments[cand].used) {
            nextIdx = cand;
            break;
          }
        }
      }

      // Nearest-neighbor fallback within 1.5 mm (seals small GLB seam gaps)
      if (nextIdx === -1) {
        let bestDistSq = 1.5 * 1.5;
        for (let j = 0; j < segments.length; j++) {
          if (segments[j].used) continue;
          const dSq = (segments[j].a.x - seg.b.x) ** 2 + (segments[j].a.y - seg.b.y) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            nextIdx = j;
          }
        }
      }

      currentIdx = nextIdx;
    }

    // Simplify consecutive duplicate points
    const cleaned: Vec2[] = [];
    for (const p of loop) {
      const prev = cleaned[cleaned.length - 1];
      if (!prev || (p.x - prev.x) ** 2 + (p.y - prev.y) ** 2 > 1e-6) {
        cleaned.push(p);
      }
    }
    if (cleaned.length >= 3) {
      const area = signedPolygonArea(cleaned);
      if (Math.abs(area) > 0.5) {
        rawLoops.push(cleaned);
      }
    }
  }

  const outers: { pts: Vec2[]; area: number }[] = [];
  const holes: { pts: Vec2[]; area: number }[] = [];

  for (const pts of rawLoops) {
    const area = signedPolygonArea(pts);
    if (area > 0) {
      outers.push({ pts, area });
    } else {
      holes.push({ pts, area });
    }
  }

  // Sort outers largest first
  outers.sort((a, b) => b.area - a.area);

  const holeAssignments: Vec2[][][] = outers.map(() => []);
  for (const h of holes) {
    const testPt = h.pts[0];
    let bestOuterIdx = -1;
    let smallestArea = Infinity;
    for (let oi = 0; oi < outers.length; oi++) {
      if (pointInPolygon(testPt, outers[oi].pts) && outers[oi].area < smallestArea) {
        smallestArea = outers[oi].area;
        bestOuterIdx = oi;
      }
    }
    if (bestOuterIdx >= 0) {
      holeAssignments[bestOuterIdx].push(h.pts);
    }
  }

  return outers.map((o, idx) => {
    const holeList = holeAssignments[idx];
    const pole = findPoleOfInaccessibility(o.pts, holeList);
    return {
      id: `island-${idx}`,
      outer: o.pts,
      holes: holeList,
      center: pole.center,
      maxInscribedRadius: pole.radius,
      principalAngle: pole.principalAngle,
      spanLength: pole.spanLength,
      area: o.area,
    };
  });
}

export interface SlicePreviewResult {
  frame: PlaneFrame;
  islands: CutIsland[];
  posTris: Float32Array;
  negTris: Float32Array;
}

function isInsideCutterShape(pt: Vec2, cutter?: CutterConfig): boolean {
  if (!cutter || !cutter.bounded) return true;
  const r = Math.max(10, cutter.sizeMm * 0.5);
  const ax = Math.abs(pt.x);
  const ay = Math.abs(pt.y);
  switch (cutter.shape) {
    case 'circle':
      return pt.x * pt.x + pt.y * pt.y <= r * r;
    case 'oval': {
      const rx = r;
      const ry = r * 0.62;
      return (pt.x * pt.x) / (rx * rx) + (pt.y * pt.y) / (ry * ry) <= 1;
    }
    case 'blade':
      return ax <= r && ay <= r * 0.52;
    case 'hex': {
      // Point-in-regular-hexagon (flat-top circumradius r)
      const qx = ax / r;
      const qy = ay / r;
      return qy <= 0.8660254 && qx * 0.8660254 + qy * 0.5 <= 0.8660254;
    }
    case 'plane':
    default:
      return ax <= r && ay <= r;
  }
}

export function sliceGeometryByPlane(
  geometry: THREE.BufferGeometry,
  planePoint: THREE.Vector3,
  planeNormal: THREE.Vector3,
  cutter?: CutterConfig,
): SlicePreviewResult {
  const frame = buildPlaneFrame(planePoint, planeNormal);
  const nonIdx = geometry.index ? geometry.toNonIndexed() : geometry;
  const posAttr = nonIdx.attributes.position;
  const arr = posAttr.array as Float32Array;
  const triCount = Math.floor(posAttr.count / 3);

  const posOut: number[] = [];
  const negOut: number[] = [];
  const segments: Seg2D[] = [];

  const eps = 1e-4;
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const d = [0, 0, 0];

  const pushTri = (target: number[], a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    target.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  for (let t = 0; t < triCount; t++) {
    const base = t * 9;
    p[0].set(arr[base], arr[base + 1], arr[base + 2]);
    p[1].set(arr[base + 3], arr[base + 4], arr[base + 5]);
    p[2].set(arr[base + 6], arr[base + 7], arr[base + 8]);

    for (let k = 0; k < 3; k++) {
      d[k] =
        (p[k].x - frame.p0.x) * frame.normal.x +
        (p[k].y - frame.p0.y) * frame.normal.y +
        (p[k].z - frame.p0.z) * frame.normal.z;
    }

    const posFlags = [d[0] >= -eps, d[1] >= -eps, d[2] >= -eps];
    const negFlags = [d[0] <= eps, d[1] <= eps, d[2] <= eps];

    if (posFlags[0] && posFlags[1] && posFlags[2]) {
      pushTri(posOut, p[0], p[1], p[2]);
      continue;
    }
    if (negFlags[0] && negFlags[1] && negFlags[2]) {
      pushTri(negOut, p[0], p[1], p[2]);
      continue;
    }

    // Rotate so index 0 is the lone vertex on its side
    const strictlyPos = [d[0] > eps, d[1] > eps, d[2] > eps];
    const numPos = (strictlyPos[0] ? 1 : 0) + (strictlyPos[1] ? 1 : 0) + (strictlyPos[2] ? 1 : 0);

    let loneIdx = 0;
    let loneIsPos = true;

    if (numPos === 1) {
      loneIsPos = true;
      loneIdx = strictlyPos[0] ? 0 : strictlyPos[1] ? 1 : 2;
    } else {
      loneIsPos = false;
      const strictlyNeg = [d[0] < -eps, d[1] < -eps, d[2] < -eps];
      loneIdx = strictlyNeg[0] ? 0 : strictlyNeg[1] ? 1 : 2;
    }

    const i0 = loneIdx;
    const i1 = (loneIdx + 1) % 3;
    const i2 = (loneIdx + 2) % 3;

    const v0 = p[i0];
    const v1 = p[i1];
    const v2 = p[i2];
    const d0 = d[i0];
    const d1 = d[i1];
    const d2 = d[i2];

    const t1 = d0 / (d0 - d1);
    const t2 = d0 / (d0 - d2);

    const int1 = new THREE.Vector3().lerpVectors(v0, v1, t1);
    const int2 = new THREE.Vector3().lerpVectors(v0, v2, t2);

    // If cutter is bounded to its shape/size, triangles crossing outside the cutter footprint stay intact
    if (cutter?.bounded) {
      const p1 = projectTo2D(int1, frame);
      const p2 = projectTo2D(int2, frame);
      const mid = { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 };
      if (!isInsideCutterShape(mid, cutter)) {
        const centroidDist = (d[0] + d[1] + d[2]) / 3;
        if (centroidDist >= 0) pushTri(posOut, p[0], p[1], p[2]);
        else pushTri(negOut, p[0], p[1], p[2]);
        continue;
      }
    }

    if (loneIsPos) {
      pushTri(posOut, v0, int1, int2);
      pushTri(negOut, int1, v1, v2);
      pushTri(negOut, int1, v2, int2);
      segments.push({
        a: projectTo2D(int1, frame),
        b: projectTo2D(int2, frame),
        used: false,
      });
    } else {
      pushTri(negOut, v0, int1, int2);
      pushTri(posOut, int1, v1, v2);
      pushTri(posOut, int1, v2, int2);
      segments.push({
        a: projectTo2D(int2, frame),
        b: projectTo2D(int1, frame),
        used: false,
      });
    }
  }

  const islands = buildIslandsFromSegments(segments);

  return {
    frame,
    islands,
    posTris: new Float32Array(posOut),
    negTris: new Float32Array(negOut),
  };
}

export function autoPlaceFittingsForIslands(
  islands: CutIsland[],
  opts: {
    countPerIsland: number;
    diameterMm: number;
    depthMm: number;
    shrinkageMm: number;
    style: FittingStyle;
    toleranceMode: ToleranceMode;
    cutId: string;
  },
): PushFitFitting[] {
  const fittings: PushFitFitting[] = [];

  islands.forEach((island, idx) => {
    const maxAllowedDia = Math.max(2.0, island.maxInscribedRadius * 1.45);
    const safeDia = Number(Math.min(opts.diameterMm, maxAllowedDia).toFixed(2));
    const safeRadius = safeDia * 0.5 + opts.shrinkageMm + 0.6;

    const candidates: Vec2[] = [];

    if (opts.countPerIsland <= 1 || island.spanLength < safeRadius * 4.5) {
      candidates.push(island.center);
    } else {
      const cosA = Math.cos(island.principalAngle);
      const sinA = Math.sin(island.principalAngle);
      const count = Math.min(opts.countPerIsland, 3);
      const stepOffset = island.spanLength * 0.24;

      const offsets =
        count === 2 ? [-stepOffset, stepOffset] : [-stepOffset * 1.25, 0, stepOffset * 1.25];

      for (const off of offsets) {
        const pt: Vec2 = {
          x: island.center.x + cosA * off,
          y: island.center.y + sinA * off,
        };
        if (
          isPointInsideIsland(pt, island.outer, island.holes) &&
          minDistanceToLoops(pt, island.outer, island.holes) >= safeRadius
        ) {
          candidates.push(pt);
        }
      }

      if (candidates.length === 0) {
        candidates.push(island.center);
      }
    }

    candidates.forEach((pt, cIdx) => {
      fittings.push({
        id: `${opts.cutId}-fit-${idx}-${cIdx}-${Math.random().toString(36).slice(2, 5)}`,
        islandId: island.id,
        u: Number(pt.x.toFixed(2)),
        v: Number(pt.y.toFixed(2)),
        diameterMm: safeDia,
        depthMm: opts.depthMm,
        shrinkageMm: opts.shrinkageMm,
        style: opts.style,
        toleranceMode: opts.toleranceMode,
        maleOnPosSide: true,
      });
    });
  });

  return fittings;
}

export function getFittingRadii(fitting: PushFitFitting): {
  pegRadius: number;
  socketRadius: number;
} {
  const nomR = Math.max(0.5, fitting.diameterMm * 0.5);
  const tol = Math.max(0, fitting.shrinkageMm);

  if (fitting.toleranceMode === 'shrink-peg') {
    return {
      pegRadius: Math.max(0.4, nomR - tol),
      socketRadius: nomR,
    };
  }
  if (fitting.toleranceMode === 'split-both') {
    return {
      pegRadius: Math.max(0.4, nomR - tol * 0.5),
      socketRadius: nomR + tol * 0.5,
    };
  }
  // Default: expand-socket
  return {
    pegRadius: nomR,
    socketRadius: nomR + tol,
  };
}

function build2DProfile(style: FittingStyle, radius: number): Vec2[] {
  const pts: Vec2[] = [];
  if (style === 'hex') {
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI * 2) / 6;
      pts.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
    }
    return pts;
  }

  if (style === 'square') {
    const h = radius * 0.86;
    return [
      { x: -h, y: -h },
      { x: h, y: -h },
      { x: h, y: h },
      { x: -h, y: h },
    ];
  }

  if (style === 'dovetail') {
    const narrow = radius * 0.52;
    const wide = radius * 0.98;
    const h = radius * 0.85;
    return [
      { x: -narrow, y: -h },
      { x: narrow, y: -h },
      { x: wide, y: h },
      { x: -wide, y: h },
    ];
  }

  if (style === 'cross') {
    const a = radius * 0.36;
    const b = radius;
    return [
      { x: -a, y: -b },
      { x: a, y: -b },
      { x: a, y: -a },
      { x: b, y: -a },
      { x: b, y: a },
      { x: a, y: a },
      { x: a, y: b },
      { x: -a, y: b },
      { x: -a, y: a },
      { x: -b, y: a },
      { x: -b, y: -a },
      { x: -a, y: -a },
    ];
  }

  if (style === 'd-pin') {
    const segs = 20;
    for (let i = 0; i < segs; i++) {
      const a = (i * Math.PI * 2) / segs;
      const x = Math.min(Math.cos(a) * radius, radius * 0.68);
      const y = Math.sin(a) * radius;
      pts.push({ x, y });
    }
    return pts;
  }

  const segs = 24;
  for (let i = 0; i < segs; i++) {
    const a = (i * Math.PI * 2) / segs;
    pts.push({ x: Math.cos(a) * radius, y: Math.sin(a) * radius });
  }
  return pts;
}

function appendTriangle(
  out: number[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
) {
  out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
}

function appendLoftedRings(
  out: number[],
  rings: THREE.Vector3[][],
  flipWinding: boolean,
) {
  for (let r = 0; r < rings.length - 1; r++) {
    const ringA = rings[r];
    const ringB = rings[r + 1];
    const count = ringA.length;
    for (let j = 0; j < count; j++) {
      const jNext = (j + 1) % count;
      const a0 = ringA[j];
      const a1 = ringA[jNext];
      const b0 = ringB[j];
      const b1 = ringB[jNext];

      if (flipWinding) {
        appendTriangle(out, a0, b0, b1);
        appendTriangle(out, a0, b1, a1);
      } else {
        appendTriangle(out, a0, a1, b1);
        appendTriangle(out, a0, b1, b0);
      }
    }
  }
}

function appendDiscCap(
  out: number[],
  center: THREE.Vector3,
  ring: THREE.Vector3[],
  reverseWinding: boolean,
) {
  const count = ring.length;
  for (let j = 0; j < count; j++) {
    const jNext = (j + 1) % count;
    if (reverseWinding) {
      appendTriangle(out, center, ring[jNext], ring[j]);
    } else {
      appendTriangle(out, center, ring[j], ring[jNext]);
    }
  }
}

export function buildWatertightCappedPart(
  baseTris: Float32Array,
  islands: CutIsland[],
  frame: PlaneFrame,
  side: 'pos' | 'neg',
  fittings: PushFitFitting[],
): THREE.BufferGeometry {
  const out: number[] = [];
  for (let i = 0; i < baseTris.length; i++) {
    out.push(baseTris[i]);
  }

  for (const island of islands) {
    const islandFittings = fittings.filter((f) => {
      if (f.islandId === island.id) return true;
      return isPointInsideIsland({ x: f.u, y: f.v }, island.outer, island.holes);
    });

    const contour2D = island.outer.map((p) => new THREE.Vector2(p.x, p.y));
    const holes2D: THREE.Vector2[][] = island.holes.map((h) =>
      h.map((p) => new THREE.Vector2(p.x, p.y)),
    );

    const fittingProfiles: {
      fitting: PushFitFitting;
      isMale: boolean;
      baseLoop2D: Vec2[];
      baseRadius: number;
    }[] = [];

    for (const f of islandFittings) {
      // Magnet recess creates a female pocket on BOTH halves so a disc magnet press-fits into each side
      const isMale = f.style === 'magnet' ? false : side === 'pos' ? f.maleOnPosSide : !f.maleOnPosSide;
      const { pegRadius, socketRadius } = getFittingRadii(f);
      const chamferRim = isMale ? 0 : Math.min(0.45, socketRadius * 0.15);
      const capHoleRadius = (isMale ? pegRadius : socketRadius) + chamferRim;

      // Validate that the fitting fits cleanly inside this island without crossing boundary
      const clearance = minDistanceToLoops({ x: f.u, y: f.v }, island.outer, island.holes);
      if (!isPointInsideIsland({ x: f.u, y: f.v }, island.outer, island.holes) || clearance < capHoleRadius + 0.35) {
        continue;
      }

      const unitProfile = build2DProfile(f.style, capHoleRadius);
      const world2DLoop = unitProfile.map((pt) => ({ x: f.u + pt.x, y: f.v + pt.y }));

      // ShapeUtils expects holes in CW orientation (reverse of our CCW loop)
      const cwHole = [...world2DLoop].reverse().map((pt) => new THREE.Vector2(pt.x, pt.y));
      holes2D.push(cwHole);

      fittingProfiles.push({
        fitting: f,
        isMale,
        baseLoop2D: world2DLoop,
        baseRadius: capHoleRadius,
      });
    }

    // Triangulate planar cap with all existing holes + fitting holes
    const capFaces = THREE.ShapeUtils.triangulateShape(contour2D, holes2D);
    const allPts: THREE.Vector2[] = [...contour2D];
    for (const h of holes2D) allPts.push(...h);

    const allPts3D = allPts.map((pt) => unprojectTo3D(pt.x, pt.y, 0, frame));
    for (const face of capFaces) {
      const a = allPts3D[face[0]];
      const b = allPts3D[face[1]];
      const c = allPts3D[face[2]];
      if (side === 'pos') {
        // Pos half cap faces -normal
        appendTriangle(out, a, c, b);
      } else {
        // Neg half cap faces +normal
        appendTriangle(out, a, b, c);
      }
    }

    // Extrude Male Pegs & Recessed Female Sockets stitched directly to each cap hole
    const dirSign = side === 'pos' ? -1 : 1; // +1 = into +normal, -1 = into -normal

    for (const fp of fittingProfiles) {
      const f = fp.fitting;
      const { pegRadius, socketRadius } = getFittingRadii(f);
      const depth = Math.max(2, f.depthMm);

      const makeRingAt = (rScale: number, zDist: number) => {
        const unit = build2DProfile(f.style, rScale);
        return unit.map((pt) => unprojectTo3D(f.u + pt.x, f.v + pt.y, zDist, frame));
      };

      if (fp.isMale) {
        // Male Peg extends outward from the cap face (dirSign * depth)
        const chamfer = Math.min(0.65, pegRadius * 0.25, depth * 0.25);
        const rings: THREE.Vector3[][] = [];

        rings.push(makeRingAt(pegRadius, 0));

        if (f.style === 'ribbed' && depth > 4) {
          // Subtle interference crush ribs for snug 3D-printed push-fit
          const ribBump = Math.min(0.14, pegRadius * 0.05);
          rings.push(makeRingAt(pegRadius, dirSign * (depth * 0.28)));
          rings.push(makeRingAt(pegRadius + ribBump, dirSign * (depth * 0.36)));
          rings.push(makeRingAt(pegRadius, dirSign * (depth * 0.44)));
          rings.push(makeRingAt(pegRadius, dirSign * (depth * 0.66)));
          rings.push(makeRingAt(pegRadius + ribBump, dirSign * (depth * 0.74)));
          rings.push(makeRingAt(pegRadius, dirSign * (depth * 0.82)));
        } else if (f.style === 'snap-tab' && depth > 4) {
          // Flared retention barb near tip for tool-less click-lock snap fit
          const neckR = Math.max(0.4, pegRadius * 0.92);
          const barbR = pegRadius + Math.min(0.28, pegRadius * 0.09);
          rings.push(makeRingAt(neckR, dirSign * (depth * 0.18)));
          rings.push(makeRingAt(neckR, dirSign * (depth * 0.62)));
          rings.push(makeRingAt(barbR, dirSign * (depth * 0.72)));
          rings.push(makeRingAt(barbR, dirSign * (depth * 0.80)));
          rings.push(makeRingAt(pegRadius * 0.86, dirSign * (depth * 0.92)));
        }

        rings.push(makeRingAt(pegRadius, dirSign * (depth - chamfer)));
        rings.push(makeRingAt(Math.max(0.3, pegRadius - chamfer), dirSign * depth));

        // Flip winding when dirSign < 0 so normals point radially outward
        appendLoftedRings(out, rings, dirSign < 0);

        const tipRing = rings[rings.length - 1];
        const tipCenter = unprojectTo3D(f.u, f.v, dirSign * depth, frame);
        appendDiscCap(out, tipCenter, tipRing, dirSign < 0);
      } else {
        // Female Socket recesses INSIDE this half-part (-dirSign * (depth + bottomClearance))
        const inSign = -dirSign;
        const chamferRim = Math.min(0.45, socketRadius * 0.15);
        const bottomClearance = 0.5;
        const totalDepth = depth + bottomClearance;

        const rings: THREE.Vector3[][] = [
          makeRingAt(socketRadius + chamferRim, 0),
          makeRingAt(socketRadius, inSign * chamferRim),
          makeRingAt(socketRadius, inSign * totalDepth),
        ];

        // Socket walls point INWARD toward central axis: opposite of outward peg winding!
        appendLoftedRings(out, rings, inSign > 0);

        const floorRing = rings[rings.length - 1];
        const floorCenter = unprojectTo3D(f.u, f.v, inSign * totalDepth, frame);
        // Floor normal faces OUT of the pocket (towards dirSign)
        appendDiscCap(out, floorCenter, floorRing, dirSign < 0);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function measureGeometryDimensions(geo: THREE.BufferGeometry): [number, number, number] {
  geo.computeBoundingBox();
  if (!geo.boundingBox) return [0, 0, 0];
  const s = geo.boundingBox.getSize(new THREE.Vector3());
  return [
    Number(s.x.toFixed(1)),
    Number(s.y.toFixed(1)),
    Number(s.z.toFixed(1)),
  ];
}

/**
 * Make a hollow/open GLB/OBJ/STL mesh watertight & solid while changing AS LITTLE AS POSSIBLE:
 * Keeps 100% of original triangles untouched, detects every open boundary edge, chains them
 * into loops, and caps each hole with exact planar/fan triangulation matching outward winding.
 */
export function makeSolidFillMesh(geometry: THREE.BufferGeometry): {
  geometry: THREE.BufferGeometry;
  holesFilled: number;
  addedTriangles: number;
} {
  const nonIdx = geometry.index ? geometry.toNonIndexed() : geometry;
  const posAttr = nonIdx.attributes.position;
  const arr = posAttr.array as Float32Array;
  const triCount = Math.floor(posAttr.count / 3);

  // Quantize vertices at 0.02 mm to weld coincident seam vertices without altering coordinates
  const Q = 50; // 1 / 0.02 mm
  const keyOf = (x: number, y: number, z: number) =>
    `${Math.round(x * Q)},${Math.round(y * Q)},${Math.round(z * Q)}`;

  const keyToPos = new Map<string, THREE.Vector3>();
  const dirEdges = new Map<string, number>();
  const edgeMeta = new Map<string, { a: string; b: string }>();

  const addDirEdge = (aKey: string, bKey: string) => {
    if (aKey === bKey) return;
    const ek = `${aKey}|${bKey}`;
    dirEdges.set(ek, (dirEdges.get(ek) ?? 0) + 1);
    if (!edgeMeta.has(ek)) edgeMeta.set(ek, { a: aKey, b: bKey });
  };

  for (let t = 0; t < triCount; t++) {
    const base = t * 9;
    const k0 = keyOf(arr[base], arr[base + 1], arr[base + 2]);
    const k1 = keyOf(arr[base + 3], arr[base + 4], arr[base + 5]);
    const k2 = keyOf(arr[base + 6], arr[base + 7], arr[base + 8]);
    if (!keyToPos.has(k0)) keyToPos.set(k0, new THREE.Vector3(arr[base], arr[base + 1], arr[base + 2]));
    if (!keyToPos.has(k1)) keyToPos.set(k1, new THREE.Vector3(arr[base + 3], arr[base + 4], arr[base + 5]));
    if (!keyToPos.has(k2)) keyToPos.set(k2, new THREE.Vector3(arr[base + 6], arr[base + 7], arr[base + 8]));
    addDirEdge(k0, k1);
    addDirEdge(k1, k2);
    addDirEdge(k2, k0);
  }

  // Open boundary half-edges: directed (a -> b) with no opposite (b -> a).
  // To seal the hole with consistent outward winding, the cap triangle uses the REVERSED edge (b -> a).
  const nextMap = new Map<string, string[]>();
  interface CapEdge {
    from: string;
    to: string;
    used: boolean;
  }
  const openEdges: CapEdge[] = [];

  for (const [ek, count] of dirEdges.entries()) {
    const meta = edgeMeta.get(ek)!;
    const oppCount = dirEdges.get(`${meta.b}|${meta.a}`) ?? 0;
    const deficit = count - oppCount;
    for (let d = 0; d < deficit; d++) {
      // Cap edge runs opposite to existing boundary edge: meta.b -> meta.a
      openEdges.push({ from: meta.b, to: meta.a, used: false });
      const list = nextMap.get(meta.b);
      if (list) list.push(String(openEdges.length - 1));
      else nextMap.set(meta.b, [String(openEdges.length - 1)]);
    }
  }

  if (openEdges.length < 3) {
    return {
      geometry: geometry.clone(),
      holesFilled: 0,
      addedTriangles: 0,
    };
  }

  // Chain open edges into closed loops
  const out: number[] = [];
  for (let i = 0; i < arr.length; i++) out.push(arr[i]);

  let holesFilled = 0;
  let addedTriangles = 0;

  for (let i = 0; i < openEdges.length; i++) {
    if (openEdges[i].used) continue;

    const loopKeys: string[] = [];
    let cur = i;
    const startKey = openEdges[i].from;

    while (cur !== -1 && loopKeys.length < openEdges.length + 2) {
      const e = openEdges[cur];
      e.used = true;
      loopKeys.push(e.from);

      if (loopKeys.length >= 3 && e.to === startKey) break;

      let nextIdx = -1;
      const cands = nextMap.get(e.to);
      if (cands) {
        for (const cStr of cands) {
          const ci = Number(cStr);
          if (!openEdges[ci].used) {
            nextIdx = ci;
            break;
          }
        }
      }
      cur = nextIdx;
    }

    if (loopKeys.length < 3) continue;
    const pts = loopKeys.map((k) => keyToPos.get(k)!).filter(Boolean);
    if (pts.length < 3) continue;

    // Compute Newell best-fit normal & centroid for the hole loop
    const centroid = new THREE.Vector3();
    for (const pt of pts) centroid.add(pt);
    centroid.divideScalar(pts.length);

    const normal = new THREE.Vector3();
    for (let j = 0; j < pts.length; j++) {
      const a = pts[j];
      const b = pts[(j + 1) % pts.length];
      normal.x += (a.y - b.y) * (a.z + b.z);
      normal.y += (a.z - b.z) * (a.x + b.x);
      normal.z += (a.x - b.x) * (a.y + b.y);
    }

    let capped = false;
    if (normal.lengthSq() > 1e-8 && pts.length >= 4) {
      const frame = buildPlaneFrame(centroid, normal);
      const pts2D = pts.map((pt) => {
        const p2 = projectTo2D(pt, frame);
        return new THREE.Vector2(p2.x, p2.y);
      });
      try {
        const faces = THREE.ShapeUtils.triangulateShape(pts2D, []);
        if (faces.length > 0) {
          // Verify orientation of first face matches Newell normal
          const area2D = signedPolygonArea(pts2D.map((v) => ({ x: v.x, y: v.y })));
          const flip = area2D < 0;
          for (const f of faces) {
            const a = pts[f[0]];
            const b = pts[f[1]];
            const c = pts[f[2]];
            if (flip) appendTriangle(out, a, c, b);
            else appendTriangle(out, a, b, c);
            addedTriangles++;
          }
          capped = true;
        }
      } catch {
        capped = false;
      }
    }

    if (!capped) {
      // Fallback: fan-triangulate cleanly to the hole centroid
      for (let j = 0; j < pts.length; j++) {
        const a = pts[j];
        const b = pts[(j + 1) % pts.length];
        appendTriangle(out, centroid, a, b);
        addedTriangles++;
      }
    }
    holesFilled++;
  }

  const filled = new THREE.BufferGeometry();
  filled.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  filled.computeVertexNormals();
  filled.computeBoundingBox();
  filled.computeBoundingSphere();

  return {
    geometry: filled,
    holesFilled,
    addedTriangles,
  };
}
