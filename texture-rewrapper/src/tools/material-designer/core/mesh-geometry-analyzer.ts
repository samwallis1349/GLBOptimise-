import * as THREE from 'three';
import type {
  AnalyzedComponentSummary,
  GeometryAnalysisSummary,
  GeometryComponentRole,
  ModelZone,
  NormalDistributionKind,
} from '../types.ts';
import {
  backupMeshGeometry,
  commitPerMeshZoneMaps,
  ensureIndexed,
  extractFaces,
  restoreOriginalGeometry,
  ZONE_GUIDE_PALETTE,
  type FaceData,
} from './zone-splitter.ts';

export interface MeshGeometryAnalyzerInput {
  angleThresholdDeg?: number;
  normalWeight?: number;
  detectConcaveSeams?: boolean;
  targetComponents?: number; // 0 = Auto (2..6), or explicit 2..8
  defaultMaterialId: string;
  accentMaterialId?: string;
}

export interface MeshGeometryAnalysisResult {
  zones: ModelZone[];
  summary: GeometryAnalysisSummary;
  sharpCreasePositions: Float32Array;
  concaveSeamPositions: Float32Array;
}

interface WorldFace {
  localIdx: number;
  wnx: number;
  wny: number;
  wnz: number;
  wcx: number;
  wcy: number;
  wcz: number;
  area: number;
}

interface EdgeRecord {
  fA: number;
  fB: number;
  angleDeg: number;
  isConcave: boolean;
  isSharp: boolean;
  isConcaveSeam: boolean;
  edgeLen: number;
}

interface MeshTopo {
  meshIdx: number;
  mesh: THREE.Mesh;
  faces: FaceData[];
  worldFaces: WorldFace[];
  edges: EdgeRecord[];
  adj: number[][];
  nonCreaseAdj: number[][];
}

interface AnalyzedRegion {
  id: number;
  meshIndices: Set<number>;
  meshNames: string[];
  faceRefs: { meshIdx: number; faceIdx: number }[];
  area: number;
  triCount: number;
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  cx: number;
  cy: number;
  cz: number;
  meanNx: number;
  meanNy: number;
  meanNz: number;
  normalCoherence: number; // |sum(area * n)| / sum(area)
  axisEnergy: [number, number, number]; // energy along [major, mid, thin]
  normalKind: NormalDistributionKind;
  borderEdges: Map<number, { sharedLen: number; sharpLen: number; concaveLen: number }>;
}

const SEMANTIC_MESH_HINTS: { pattern: RegExp; role: GeometryComponentRole; label: string }[] = [
  { pattern: /\b(blade|axe_?head|axehead|edge_?blade|sword_?blade|knife)\b/i, role: 'blade', label: 'Blade' },
  { pattern: /\b(cutting_?edge|bevel|sharp_?edge|rim)\b/i, role: 'edge', label: 'Cutting Edge' },
  { pattern: /\b(guard|cross_?guard|hilt_?guard|collar|ferrule|bolster|quillon)\b/i, role: 'guard', label: 'Guard / Collar' },
  { pattern: /\b(handle|grip|hilt|shaft|haft|stock)\b/i, role: 'handle', label: 'Handle' },
  { pattern: /\b(pommel|butt|end_?cap|base_?cap)\b/i, role: 'pommel', label: 'Pommel' },
  { pattern: /\b(finial|crest|spike|crown|tip)\b/i, role: 'finial', label: 'Finial' },
  { pattern: /\b(wrap|strap|leather|band|binding|cord)\b/i, role: 'wrap', label: 'Grip Wrap' },
  { pattern: /\b(visor|lens|glass|shield|panel|plate)\b/i, role: 'panel', label: 'Panel' },
  { pattern: /\b(trim|accent|ring|rivet|bolt|gem|ornament)\b/i, role: 'trim', label: 'Accent Trim' },
];

const MAX_CREASE_SEGMENTS = 14000;

function getAxisCoord(x: number, y: number, z: number, axis: 0 | 1 | 2): number {
  return axis === 0 ? x : axis === 1 ? y : z;
}

/**
 * Extracts world-space triangle normals, areas, centroids, and interior dihedral edge topology
 * for a single mesh while collecting 90-degree sharp crease & concave seam segments for visualization.
 */
function buildMeshTopology(
  mesh: THREE.Mesh,
  meshIdx: number,
  angleThresholdDeg: number,
  detectConcaveSeams: boolean,
  sharpSegsOut: number[],
  concaveSegsOut: number[],
  counters: { totalEdges: number; sharpCreases: number; concaveSeams: number }
): MeshTopo {
  const geo = mesh.geometry;
  const indices = ensureIndexed(geo);
  const faces = extractFaces(geo, indices);
  const pos = geo.attributes.position;

  const worldMat = mesh.matrixWorld;
  const normalMat = new THREE.Matrix3().getNormalMatrix(worldMat);

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const wn = new THREE.Vector3();

  // Precompute world vertex positions & spatial hash keys so UV seams bridge cleanly
  const vertCount = pos.count;
  const worldPos = new Float32Array(vertCount * 3);
  const vertKeys = new Array<string>(vertCount);
  for (let i = 0; i < vertCount; i++) {
    vA.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(worldMat);
    worldPos[i * 3] = vA.x;
    worldPos[i * 3 + 1] = vA.y;
    worldPos[i * 3 + 2] = vA.z;
    vertKeys[i] = `${Math.round(vA.x * 500)},${Math.round(vA.y * 500)},${Math.round(vA.z * 500)}`;
  }

  const worldFaces: WorldFace[] = new Array(faces.length);
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i];
    const ax = worldPos[f.a * 3], ay = worldPos[f.a * 3 + 1], az = worldPos[f.a * 3 + 2];
    const bx = worldPos[f.b * 3], by = worldPos[f.b * 3 + 1], bz = worldPos[f.b * 3 + 2];
    const cx = worldPos[f.c * 3], cy = worldPos[f.c * 3 + 1], cz = worldPos[f.c * 3 + 2];

    e1.set(bx - ax, by - ay, bz - az);
    e2.set(cx - ax, cy - ay, cz - az);
    wn.crossVectors(e1, e2);
    const crossLen = wn.length();
    const area = Math.max(1e-7, crossLen * 0.5);
    if (crossLen > 1e-8) {
      wn.multiplyScalar(1 / crossLen);
    } else {
      wn.set(f.nx, f.ny, f.nz).applyMatrix3(normalMat).normalize();
    }

    worldFaces[i] = {
      localIdx: i,
      wnx: wn.x,
      wny: wn.y,
      wnz: wn.z,
      wcx: (ax + bx + cx) / 3,
      wcy: (ay + by + cy) / 3,
      wcz: (az + bz + cz) / 3,
      area,
    };
  }

  // Build spatial edge map (key -> list of { faceIdx, v0, v1 })
  interface EdgeEntry {
    faceIdx: number;
    v0: number;
    v1: number;
  }
  const edgeMap = new Map<string, EdgeEntry[]>();
  const addEdge = (v0: number, v1: number, faceIdx: number) => {
    const k0 = vertKeys[v0];
    const k1 = vertKeys[v1];
    const key = k0 < k1 ? `${k0}|${k1}` : `${k1}|${k0}`;
    let list = edgeMap.get(key);
    if (!list) {
      list = [];
      edgeMap.set(key, list);
    }
    list.push({ faceIdx, v0, v1 });
  };

  for (let i = 0; i < faces.length; i++) {
    const f = faces[i];
    addEdge(f.a, f.b, i);
    addEdge(f.b, f.c, i);
    addEdge(f.c, f.a, i);
  }

  // Softened band around target 90-degree angle catches chamfered/low-poly ~84-90° edges cleanly
  const sharpCutDeg = Math.max(24, angleThresholdDeg - 6);
  const concaveCutDeg = Math.max(24, Math.min(46, angleThresholdDeg * 0.44));

  const adj: number[][] = Array.from({ length: faces.length }, () => []);
  const nonCreaseAdj: number[][] = Array.from({ length: faces.length }, () => []);
  const edges: EdgeRecord[] = [];

  for (const list of edgeMap.values()) {
    if (list.length < 2 || list.length > 4) continue;
    const eA = list[0];
    const eB = list[1];
    if (eA.faceIdx === eB.faceIdx) continue;

    counters.totalEdges++;
    const wfA = worldFaces[eA.faceIdx];
    const wfB = worldFaces[eB.faceIdx];

    const dot = Math.max(-1, Math.min(1, wfA.wnx * wfB.wnx + wfA.wny * wfB.wny + wfA.wnz * wfB.wnz));
    const angleDeg = (Math.acos(dot) * 180) / Math.PI;

    // Signed concavity test: positive projection of (cB - cA) onto nA indicates an inward concave valley
    const dx = wfB.wcx - wfA.wcx;
    const dy = wfB.wcy - wfA.wcy;
    const dz = wfB.wcz - wfA.wcz;
    const isConcave = dx * wfA.wnx + dy * wfA.wny + dz * wfA.wnz > 0.00035;

    const isSharp = angleDeg >= sharpCutDeg;
    const isConcaveSeam = detectConcaveSeams && !isSharp && isConcave && angleDeg >= concaveCutDeg;

    const p0x = worldPos[eA.v0 * 3], p0y = worldPos[eA.v0 * 3 + 1], p0z = worldPos[eA.v0 * 3 + 2];
    const p1x = worldPos[eA.v1 * 3], p1y = worldPos[eA.v1 * 3 + 1], p1z = worldPos[eA.v1 * 3 + 2];
    const edgeLen = Math.hypot(p1x - p0x, p1y - p0y, p1z - p0z);

    if (isSharp) {
      counters.sharpCreases++;
      if (sharpSegsOut.length < MAX_CREASE_SEGMENTS * 6) {
        sharpSegsOut.push(p0x, p0y, p0z, p1x, p1y, p1z);
      }
    } else if (isConcaveSeam) {
      counters.concaveSeams++;
      if (concaveSegsOut.length < MAX_CREASE_SEGMENTS * 6) {
        concaveSegsOut.push(p0x, p0y, p0z, p1x, p1y, p1z);
      }
    }

    edges.push({
      fA: eA.faceIdx,
      fB: eB.faceIdx,
      angleDeg,
      isConcave,
      isSharp,
      isConcaveSeam,
      edgeLen,
    });

    adj[eA.faceIdx].push(eB.faceIdx);
    adj[eB.faceIdx].push(eA.faceIdx);

    if (!isSharp && !isConcaveSeam) {
      nonCreaseAdj[eA.faceIdx].push(eB.faceIdx);
      nonCreaseAdj[eB.faceIdx].push(eA.faceIdx);
    }
  }

  return { meshIdx, mesh, faces, worldFaces, edges, adj, nonCreaseAdj };
}

/**
 * Splits a single large smooth region along strong cross-section width transitions (e.g. a narrow
 * cylindrical handle flaring smoothly into a wide axe head or guard with zero hard creases).
 */
function splitByCrossSectionNeck(
  topo: MeshTopo,
  faceIndices: number[],
  majorAxis: 0 | 1 | 2,
  midAxis: 0 | 1 | 2,
  thinAxis: 0 | 1 | 2
): number[][] {
  if (faceIndices.length < 40) return [faceIndices];

  let minL = Infinity;
  let maxL = -Infinity;
  for (let i = 0; i < faceIndices.length; i++) {
    const wf = topo.worldFaces[faceIndices[i]];
    const l = getAxisCoord(wf.wcx, wf.wcy, wf.wcz, majorAxis);
    if (l < minL) minL = l;
    if (l > maxL) maxL = l;
  }
  const spanL = maxL - minL;
  if (spanL < 0.05) return [faceIndices];

  const BINS = 26;
  const binMinM = new Float32Array(BINS).fill(Infinity);
  const binMaxM = new Float32Array(BINS).fill(-Infinity);
  const binMinT = new Float32Array(BINS).fill(Infinity);
  const binMaxT = new Float32Array(BINS).fill(-Infinity);
  const binCounts = new Int32Array(BINS);

  for (let i = 0; i < faceIndices.length; i++) {
    const wf = topo.worldFaces[faceIndices[i]];
    const l = getAxisCoord(wf.wcx, wf.wcy, wf.wcz, majorAxis);
    const m = getAxisCoord(wf.wcx, wf.wcy, wf.wcz, midAxis);
    const t = getAxisCoord(wf.wcx, wf.wcy, wf.wcz, thinAxis);
    const b = Math.min(BINS - 1, Math.max(0, Math.floor(((l - minL) / spanL) * BINS)));
    if (m < binMinM[b]) binMinM[b] = m;
    if (m > binMaxM[b]) binMaxM[b] = m;
    if (t < binMinT[b]) binMinT[b] = t;
    if (t > binMaxT[b]) binMaxT[b] = t;
    binCounts[b]++;
  }

  const widths = new Float32Array(BINS);
  for (let b = 0; b < BINS; b++) {
    if (binCounts[b] > 0) {
      widths[b] = Math.hypot(binMaxM[b] - binMinM[b], binMaxT[b] - binMinT[b]);
    }
  }
  // Smooth sparse bins
  for (let b = 1; b < BINS - 1; b++) {
    if (binCounts[b] === 0 && binCounts[b - 1] > 0 && binCounts[b + 1] > 0) {
      widths[b] = (widths[b - 1] + widths[b + 1]) * 0.5;
    }
  }

  // Find strongest sudden narrow-to-wide cross-section jump (e.g., handle -> head/guard)
  let bestCutBin = -1;
  let bestRatio = 1.62;
  for (let b = 4; b < BINS - 4; b++) {
    const prevAvg = (widths[b - 3] + widths[b - 2] + widths[b - 1]) / 3;
    const nextAvg = (widths[b] + widths[b + 1] + widths[b + 2]) / 3;
    if (prevAvg < 0.015 || nextAvg < 0.015) continue;
    const ratio = Math.max(nextAvg / prevAvg, prevAvg / nextAvg);
    if (ratio > bestRatio) {
      bestRatio = ratio;
      bestCutBin = b;
    }
  }

  if (bestCutBin < 0) return [faceIndices];

  const cutCoord = minL + (bestCutBin / BINS) * spanL;
  const partA: number[] = [];
  const partB: number[] = [];
  for (let i = 0; i < faceIndices.length; i++) {
    const fi = faceIndices[i];
    const wf = topo.worldFaces[fi];
    const l = getAxisCoord(wf.wcx, wf.wcy, wf.wcz, majorAxis);
    if (l < cutCoord) partA.push(fi);
    else partB.push(fi);
  }

  if (partA.length < Math.max(8, faceIndices.length * 0.06) || partB.length < Math.max(8, faceIndices.length * 0.06)) {
    return [faceIndices];
  }
  return [partA, partB];
}

/**
 * Weighted Spherical Normal-Vector + Spatial K-Means clustering for smooth or under-segmented meshes.
 * Normal vectors are weighted by `normalWeight` so faces pointing in coherent directions cluster cleanly.
 */
function clusterFacesByNormalAndPosition(
  topo: MeshTopo,
  faceIndices: number[],
  k: number,
  normalWeight: number
): number[][] {
  const n = faceIndices.length;
  const targetK = Math.max(2, Math.min(k, Math.floor(n / 12)));
  if (targetK < 2) return [faceIndices];

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const wf = topo.worldFaces[faceIndices[i]];
    if (wf.wcx < minX) minX = wf.wcx;
    if (wf.wcy < minY) minY = wf.wcy;
    if (wf.wcz < minZ) minZ = wf.wcz;
    if (wf.wcx > maxX) maxX = wf.wcx;
    if (wf.wcy > maxY) maxY = wf.wcy;
    if (wf.wcz > maxZ) maxZ = wf.wcz;
  }
  const maxSpan = Math.max(0.001, maxX - minX, maxY - minY, maxZ - minZ);
  const nw = Math.max(0.15, Math.min(1.0, normalWeight)) * 1.15;
  const pw = Math.max(0.25, 1.15 - normalWeight * 0.7);

  // Build 6D feature vectors [px, py, pz, nx, ny, nz]
  const feats = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const wf = topo.worldFaces[faceIndices[i]];
    feats[i * 6] = ((wf.wcx - minX) / maxSpan) * pw;
    feats[i * 6 + 1] = ((wf.wcy - minY) / maxSpan) * pw;
    feats[i * 6 + 2] = ((wf.wcz - minZ) / maxSpan) * pw;
    feats[i * 6 + 3] = wf.wnx * nw;
    feats[i * 6 + 4] = wf.wny * nw;
    feats[i * 6 + 5] = wf.wnz * nw;
  }

  // Deterministic farthest-point seeding (K-Means++)
  const centers = new Float32Array(targetK * 6);
  for (let d = 0; d < 6; d++) centers[d] = feats[d];

  const minDist = new Float32Array(n).fill(Infinity);
  for (let c = 1; c < targetK; c++) {
    let bestIdx = 0;
    let bestD = -1;
    const prevOff = (c - 1) * 6;
    for (let i = 0; i < n; i++) {
      const off = i * 6;
      let d = 0;
      for (let dim = 0; dim < 6; dim++) {
        const diff = feats[off + dim] - centers[prevOff + dim];
        d += diff * diff;
      }
      if (d < minDist[i]) minDist[i] = d;
      if (minDist[i] > bestD) {
        bestD = minDist[i];
        bestIdx = i;
      }
    }
    for (let dim = 0; dim < 6; dim++) {
      centers[c * 6 + dim] = feats[bestIdx * 6 + dim];
    }
  }

  const assign = new Int32Array(n);
  const sums = new Float32Array(targetK * 6);
  const weights = new Float32Array(targetK);

  for (let iter = 0; iter < 12; iter++) {
    sums.fill(0);
    weights.fill(0);
    for (let i = 0; i < n; i++) {
      const off = i * 6;
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < targetK; c++) {
        const cOff = c * 6;
        let d = 0;
        for (let dim = 0; dim < 6; dim++) {
          const diff = feats[off + dim] - centers[cOff + dim];
          d += diff * diff;
        }
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      assign[i] = bestC;
      const areaW = topo.worldFaces[faceIndices[i]].area;
      weights[bestC] += areaW;
      const cOff = bestC * 6;
      for (let dim = 0; dim < 6; dim++) {
        sums[cOff + dim] += feats[off + dim] * areaW;
      }
    }

    for (let c = 0; c < targetK; c++) {
      if (weights[c] > 0) {
        const inv = 1 / weights[c];
        const cOff = c * 6;
        for (let dim = 0; dim < 6; dim++) {
          centers[cOff + dim] = sums[cOff + dim] * inv;
        }
      }
    }
  }

  const out: number[][] = Array.from({ length: targetK }, () => []);
  for (let i = 0; i < n; i++) {
    out[assign[i]].push(faceIndices[i]);
  }
  return out.filter((cl) => cl.length > 0);
}

/**
 * Recomputes bounding box, centroid, area-weighted normal vector, and normal distribution tensor
 * along the model's (major, mid, thin) principal axes for a region.
 */
function computeRegionMetrics(
  reg: AnalyzedRegion,
  topos: MeshTopo[],
  majorAxis: 0 | 1 | 2,
  midAxis: 0 | 1 | 2,
  thinAxis: 0 | 1 | 2
): void {
  let area = 0;
  let sx = 0, sy = 0, sz = 0;
  let snx = 0, sny = 0, snz = 0;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let eMajor = 0, eMid = 0, eThin = 0;

  for (let i = 0; i < reg.faceRefs.length; i++) {
    const ref = reg.faceRefs[i];
    const wf = topos[ref.meshIdx].worldFaces[ref.faceIdx];
    const a = wf.area;
    area += a;
    sx += wf.wcx * a;
    sy += wf.wcy * a;
    sz += wf.wcz * a;
    snx += wf.wnx * a;
    sny += wf.wny * a;
    snz += wf.wnz * a;

    if (wf.wcx < minX) minX = wf.wcx;
    if (wf.wcy < minY) minY = wf.wcy;
    if (wf.wcz < minZ) minZ = wf.wcz;
    if (wf.wcx > maxX) maxX = wf.wcx;
    if (wf.wcy > maxY) maxY = wf.wcy;
    if (wf.wcz > maxZ) maxZ = wf.wcz;

    const nMaj = getAxisCoord(wf.wnx, wf.wny, wf.wnz, majorAxis);
    const nMid = getAxisCoord(wf.wnx, wf.wny, wf.wnz, midAxis);
    const nThn = getAxisCoord(wf.wnx, wf.wny, wf.wnz, thinAxis);
    eMajor += a * nMaj * nMaj;
    eMid += a * nMid * nMid;
    eThin += a * nThn * nThn;
  }

  const invA = 1 / Math.max(1e-7, area);
  reg.area = area;
  reg.triCount = reg.faceRefs.length;
  reg.minX = minX; reg.minY = minY; reg.minZ = minZ;
  reg.maxX = maxX; reg.maxY = maxY; reg.maxZ = maxZ;
  reg.cx = sx * invA;
  reg.cy = sy * invA;
  reg.cz = sz * invA;

  const nLen = Math.hypot(snx, sny, snz);
  reg.normalCoherence = nLen * invA;
  if (nLen > 1e-7) {
    reg.meanNx = snx / nLen;
    reg.meanNy = sny / nLen;
    reg.meanNz = snz / nLen;
  } else {
    reg.meanNx = 0;
    reg.meanNy = 1;
    reg.meanNz = 0;
  }

  const pMaj = eMajor * invA;
  const pMid = eMid * invA;
  const pThin = eThin * invA;
  reg.axisEnergy = [pMaj, pMid, pThin];

  // Classify normal vector distribution pattern
  const spanMaj = getAxisCoord(maxX - minX, maxY - minY, maxZ - minZ, majorAxis);
  const spanMid = getAxisCoord(maxX - minX, maxY - minY, maxZ - minZ, midAxis);
  const spanThin = getAxisCoord(maxX - minX, maxY - minY, maxZ - minZ, thinAxis);
  const flatness = Math.max(spanMaj, spanMid) / Math.max(0.004, spanThin);

  if (pThin >= 0.56 || (flatness >= 2.6 && pThin >= 0.42)) {
    reg.normalKind = 'planar-bilateral';
  } else if (pMaj >= 0.46) {
    reg.normalKind = 'axial-cap';
  } else if (pMaj <= 0.24 && pMid >= 0.25 && pThin >= 0.25 && spanMaj >= Math.max(spanMid, spanThin) * 1.15) {
    reg.normalKind = 'cylindrical';
  } else if (pMid >= 0.62 && spanThin < spanMaj * 0.22) {
    reg.normalKind = 'sharp-edge';
  } else {
    reg.normalKind = 'curved-shell';
  }
}

/**
 * Merges `src` region into `dst` region and updates the shared adjacency map cleanly.
 */
function mergeRegionsInto(
  dst: AnalyzedRegion,
  src: AnalyzedRegion,
  activeMap: Map<number, AnalyzedRegion>,
  topos: MeshTopo[],
  majorAxis: 0 | 1 | 2,
  midAxis: 0 | 1 | 2,
  thinAxis: 0 | 1 | 2
): void {
  for (let i = 0; i < src.faceRefs.length; i++) {
    dst.faceRefs.push(src.faceRefs[i]);
  }
  src.meshIndices.forEach((mi) => dst.meshIndices.add(mi));
  for (const name of src.meshNames) {
    if (!dst.meshNames.includes(name)) dst.meshNames.push(name);
  }

  // Rewire neighbor edges
  dst.borderEdges.delete(src.id);
  for (const [nbId, edgeStats] of src.borderEdges.entries()) {
    if (nbId === dst.id) continue;
    const nb = activeMap.get(nbId);
    if (!nb) continue;

    const existing = dst.borderEdges.get(nbId);
    if (existing) {
      existing.sharedLen += edgeStats.sharedLen;
      existing.sharpLen += edgeStats.sharpLen;
      existing.concaveLen += edgeStats.concaveLen;
    } else {
      dst.borderEdges.set(nbId, { ...edgeStats });
    }

    nb.borderEdges.delete(src.id);
    const nbBack = nb.borderEdges.get(dst.id);
    if (nbBack) {
      nbBack.sharedLen += edgeStats.sharedLen;
      nbBack.sharpLen += edgeStats.sharpLen;
      nbBack.concaveLen += edgeStats.concaveLen;
    } else {
      nb.borderEdges.set(dst.id, { ...edgeStats });
    }
  }

  activeMap.delete(src.id);
  computeRegionMetrics(dst, topos, majorAxis, midAxis, thinAxis);
}

/**
 * Classifies each finalized component into a semantic role & clean human-readable name
 * (e.g., Blade, Cutting Edge, Guard / Collar, Handle, Pommel, Main Body, Side Panel) using pure 3D geometry.
 */
function classifyAndNameComponents(
  regions: AnalyzedRegion[],
  totalArea: number,
  worldBox: THREE.Box3,
  majorAxis: 0 | 1 | 2,
  midAxis: 0 | 1 | 2,
  thinAxis: 0 | 1 | 2,
  silhouetteKind: 'elongated-tool' | 'compact-object'
): { role: GeometryComponentRole; name: string }[] {
  const minMaj = getAxisCoord(worldBox.min.x, worldBox.min.y, worldBox.min.z, majorAxis);
  const maxMaj = getAxisCoord(worldBox.max.x, worldBox.max.y, worldBox.max.z, majorAxis);
  const spanMaj = Math.max(0.001, maxMaj - minMaj);
  const spanMid = Math.max(
    0.001,
    getAxisCoord(worldBox.max.x - worldBox.min.x, worldBox.max.y - worldBox.min.y, worldBox.max.z - worldBox.min.z, midAxis)
  );
  const spanThin = Math.max(
    0.001,
    getAxisCoord(worldBox.max.x - worldBox.min.x, worldBox.max.y - worldBox.min.y, worldBox.max.z - worldBox.min.z, thinAxis)
  );

  // Determine which end of majorAxis is the "Head / Blade" end (wider cross-section) vs "Handle / Pommel" end
  let upperWidthSum = 0;
  let upperCount = 0;
  let lowerWidthSum = 0;
  let lowerCount = 0;
  for (const r of regions) {
    const t = (getAxisCoord(r.cx, r.cy, r.cz, majorAxis) - minMaj) / spanMaj;
    const rMid = getAxisCoord(r.maxX - r.minX, r.maxY - r.minY, r.maxZ - r.minZ, midAxis);
    if (t >= 0.5) {
      upperWidthSum += rMid * r.area;
      upperCount += r.area;
    } else {
      lowerWidthSum += rMid * r.area;
      lowerCount += r.area;
    }
  }
  const headAtHighEnd = (upperWidthSum / Math.max(1e-6, upperCount)) >= (lowerWidthSum / Math.max(1e-6, lowerCount));

  const results: { role: GeometryComponentRole; name: string }[] = new Array(regions.length);

  // First pass: evaluate raw geometry features per component
  interface Meta {
    tHead: number; // 0 = base/pommel end, 1 = blade/head end
    relMaj: number;
    relMid: number;
    relThin: number;
    areaShare: number;
    flatness: number;
    hint: { role: GeometryComponentRole; label: string } | null;
  }

  const metas: Meta[] = regions.map((r) => {
    const rawT = (getAxisCoord(r.cx, r.cy, r.cz, majorAxis) - minMaj) / spanMaj;
    const tHead = headAtHighEnd ? rawT : 1 - rawT;
    const rMaj = getAxisCoord(r.maxX - r.minX, r.maxY - r.minY, r.maxZ - r.minZ, majorAxis);
    const rMid = getAxisCoord(r.maxX - r.minX, r.maxY - r.minY, r.maxZ - r.minZ, midAxis);
    const rThin = getAxisCoord(r.maxX - r.minX, r.maxY - r.minY, r.maxZ - r.minZ, thinAxis);

    let hint: { role: GeometryComponentRole; label: string } | null = null;
    if (r.meshNames.length === 1) {
      const mName = r.meshNames[0];
      for (const h of SEMANTIC_MESH_HINTS) {
        if (h.pattern.test(mName)) {
          hint = { role: h.role, label: h.label };
          break;
        }
      }
    }

    return {
      tHead,
      relMaj: rMaj / spanMaj,
      relMid: rMid / spanMid,
      relThin: rThin / spanThin,
      areaShare: r.area / Math.max(1e-6, totalArea),
      flatness: Math.max(rMaj, rMid) / Math.max(0.005, rThin),
      hint,
    };
  });

  if (silhouetteKind === 'elongated-tool') {
    // Pick strongest primary Blade & Handle candidates when hints aren't already explicit
    let primaryBladeIdx = -1;
    let bestBladeScore = -1;
    let primaryHandleIdx = -1;
    let bestHandleScore = -1;

    for (let i = 0; i < regions.length; i++) {
      const r = regions[i];
      const m = metas[i];
      if (m.hint?.role === 'blade') {
        primaryBladeIdx = i;
        bestBladeScore = 999;
      } else {
        const bladeScore =
          m.tHead * 1.4 +
          m.relMid * 1.3 +
          (r.normalKind === 'planar-bilateral' ? 0.9 : 0) +
          Math.min(1.0, m.areaShare * 2.2) -
          (r.normalKind === 'cylindrical' ? 0.6 : 0);
        if (m.areaShare >= 0.1 && m.tHead >= 0.42 && bladeScore > bestBladeScore) {
          bestBladeScore = bladeScore;
          primaryBladeIdx = i;
        }
      }
    }

    for (let i = 0; i < regions.length; i++) {
      if (i === primaryBladeIdx) continue;
      const r = regions[i];
      const m = metas[i];
      if (m.hint?.role === 'handle') {
        primaryHandleIdx = i;
        bestHandleScore = 999;
      } else {
        const handleScore =
          (1 - m.tHead) * 1.3 +
          m.relMaj * 1.2 +
          (1 - m.relMid) * 0.9 +
          (r.normalKind === 'cylindrical' ? 1.0 : 0) +
          Math.min(0.8, m.areaShare * 2.0);
        if (m.areaShare >= 0.08 && handleScore > bestHandleScore) {
          bestHandleScore = handleScore;
          primaryHandleIdx = i;
        }
      }
    }

    const bladeT = primaryBladeIdx >= 0 ? metas[primaryBladeIdx].tHead : 0.78;
    const handleT = primaryHandleIdx >= 0 ? metas[primaryHandleIdx].tHead : 0.3;

    for (let i = 0; i < regions.length; i++) {
      const r = regions[i];
      const m = metas[i];

      if (m.hint) {
        results[i] = { role: m.hint.role, name: m.hint.label };
        continue;
      }

      if (i === primaryBladeIdx) {
        results[i] = { role: 'blade', name: 'Blade' };
      } else if (i === primaryHandleIdx) {
        results[i] = { role: 'handle', name: 'Handle' };
      } else if (m.tHead <= 0.16 && m.areaShare < 0.18) {
        results[i] = { role: 'pommel', name: 'Pommel' };
      } else if (m.tHead >= 0.87 && m.areaShare < 0.14) {
        results[i] = { role: 'finial', name: 'Finial / Crest' };
      } else if (
        r.normalKind === 'sharp-edge' ||
        (m.tHead >= 0.5 && m.relMid >= 0.45 && m.areaShare < 0.22 && r.normalKind !== 'axial-cap')
      ) {
        results[i] = { role: 'edge', name: 'Cutting Edge' };
      } else if (
        (m.tHead >= Math.min(handleT, bladeT) - 0.05 && m.tHead <= Math.max(handleT, bladeT) + 0.08 && m.relMaj < 0.28) ||
        r.normalKind === 'axial-cap'
      ) {
        results[i] = { role: 'guard', name: 'Guard / Collar' };
      } else if (m.tHead < 0.62 && m.areaShare < 0.2) {
        results[i] = { role: 'wrap', name: 'Grip Wrap' };
      } else if (m.tHead >= 0.55) {
        results[i] = { role: 'blade', name: 'Head Accent' };
      } else {
        results[i] = { role: 'trim', name: 'Trim Detail' };
      }
    }
  } else {
    // Compact / architectural / armor / prop classification by normal orientation & size
    const areaRanked = regions.map((_, idx) => idx).sort((a, b) => regions[b].area - regions[a].area);
    const primaryIdx = areaRanked[0] ?? 0;

    for (let i = 0; i < regions.length; i++) {
      const r = regions[i];
      const m = metas[i];

      if (m.hint) {
        results[i] = { role: m.hint.role, name: m.hint.label };
        continue;
      }

      if (i === primaryIdx) {
        results[i] = {
          role: 'body',
          name: r.normalKind === 'planar-bilateral' ? 'Main Plate' : 'Main Body',
        };
        continue;
      }

      const absNy = Math.abs(r.meanNy);
      const absNx = Math.abs(r.meanNx);
      const absNz = Math.abs(r.meanNz);

      if (r.normalCoherence > 0.52 && absNy >= absNx && absNy >= absNz) {
        if (r.meanNy > 0) {
          results[i] = { role: 'panel', name: 'Top Surface' };
        } else {
          results[i] = { role: 'base', name: 'Base Plate' };
        }
      } else if (r.normalKind === 'cylindrical') {
        results[i] = { role: 'handle', name: 'Shaft / Ring' };
      } else if (r.normalKind === 'axial-cap') {
        results[i] = { role: 'guard', name: 'Collar / Cap' };
      } else if (m.areaShare < 0.14) {
        results[i] = { role: 'trim', name: 'Bevel Trim' };
      } else if (r.normalCoherence > 0.45 && absNz >= absNx) {
        results[i] = { role: 'panel', name: r.meanNz >= 0 ? 'Front Panel' : 'Back Panel' };
      } else if (r.normalCoherence > 0.45) {
        results[i] = { role: 'panel', name: 'Side Panel' };
      } else {
        results[i] = { role: 'body', name: 'Secondary Shell' };
      }
    }
  }

  // Deduplicate identical names cleanly (e.g. "Trim Detail 1", "Trim Detail 2")
  const nameCounts = new Map<string, number>();
  for (const res of results) {
    nameCounts.set(res.name, (nameCounts.get(res.name) || 0) + 1);
  }
  const seen = new Map<string, number>();
  for (const res of results) {
    if ((nameCounts.get(res.name) || 0) > 1) {
      const next = (seen.get(res.name) || 0) + 1;
      seen.set(res.name, next);
      res.name = `${res.name} ${next}`;
    }
  }

  return results;
}

/**
 * Mesh Geometry Analyzer:
 * Combines 90-degree dihedral angle detection, inward concave part-seam detection, cross-section neck
 * analysis, and weighted normal-vector clustering to automatically segment any imported GLB model into
 * distinct, logically named components (Blade, Handle, Guard / Collar, Pommel, etc.) ready for
 * independent material assignment. Runs 100% locally in milliseconds with zero AI calls.
 */
export function analyzeAndSegmentMeshGeometry(
  root: THREE.Object3D,
  options: MeshGeometryAnalyzerInput
): MeshGeometryAnalysisResult {
  const angleThresholdDeg = Math.max(35, Math.min(110, options.angleThresholdDeg ?? 88));
  const normalWeight = Math.max(0, Math.min(1, options.normalWeight ?? 0.65));
  const detectConcaveSeams = options.detectConcaveSeams ?? true;
  const targetComponents = options.targetComponents ?? 0;

  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      backupMeshGeometry(mesh);
      meshes.push(mesh);
    }
  });

  // Start non-destructively from clean original geometry
  restoreOriginalGeometry(root);
  root.updateMatrixWorld(true);

  if (meshes.length === 0) {
    return {
      zones: [],
      summary: {
        totalEdges: 0,
        sharpCreaseCount: 0,
        concaveSeamCount: 0,
        normalClustersCount: 0,
        angleThresholdDeg,
        silhouetteKind: 'compact-object',
        components: [],
      },
      sharpCreasePositions: new Float32Array(0),
      concaveSeamPositions: new Float32Array(0),
    };
  }

  const worldBox = new THREE.Box3().setFromObject(root);
  const size = worldBox.getSize(new THREE.Vector3());
  const axesSorted = (
    [
      { axis: 0 as const, span: size.x },
      { axis: 1 as const, span: size.y },
      { axis: 2 as const, span: size.z },
    ]
  ).sort((a, b) => b.span - a.span);

  const majorAxis = axesSorted[0].axis;
  const midAxis = axesSorted[1].axis;
  const thinAxis = axesSorted[2].axis;
  const silhouetteKind: 'elongated-tool' | 'compact-object' =
    axesSorted[0].span / Math.max(0.001, axesSorted[1].span) >= 1.36
      ? 'elongated-tool'
      : 'compact-object';

  const sharpSegs: number[] = [];
  const concaveSegs: number[] = [];
  const counters = { totalEdges: 0, sharpCreases: 0, concaveSeams: 0 };

  const topos: MeshTopo[] = meshes.map((m, idx) =>
    buildMeshTopology(
      m,
      idx,
      angleThresholdDeg,
      detectConcaveSeams,
      sharpSegs,
      concaveSegs,
      counters
    )
  );

  let totalArea = 0;
  for (const t of topos) {
    for (let i = 0; i < t.worldFaces.length; i++) {
      totalArea += t.worldFaces[i].area;
    }
  }
  totalArea = Math.max(1e-6, totalArea);

  // Stage 1: Extract crease-bounded islands per mesh + neck-jump / normal-vector split for oversized smooth islands
  const activeRegions = new Map<number, AnalyzedRegion>();
  const faceToRegionByMesh: Int32Array[] = topos.map((t) => new Int32Array(t.faces.length).fill(-1));
  let nextRegionId = 0;

  for (let mi = 0; mi < topos.length; mi++) {
    const topo = topos[mi];
    const n = topo.faces.length;
    if (n === 0) continue;

    const meshArea = topo.worldFaces.reduce((acc, wf) => acc + wf.area, 0);
    const meshShare = meshArea / totalArea;
    const visited = new Uint8Array(n);
    const rawIslands: number[][] = [];

    // Keep small standalone meshes (e.g. rivets, collars, pommel caps, leather wraps) intact as single logical units
    if (meshes.length > 1 && meshShare < 0.14) {
      const all = new Array<number>(n);
      for (let i = 0; i < n; i++) all[i] = i;
      rawIslands.push(all);
    } else {
      // Flood-fill along non-crease edges (stopping cleanly at 90-degree hard creases & concave part seams)
      const queue = new Int32Array(n);
      for (let i = 0; i < n; i++) {
        if (visited[i]) continue;
        let head = 0;
        let tail = 0;
        visited[i] = 1;
        queue[tail++] = i;
        const island: number[] = [];
        while (head < tail) {
          const cur = queue[head++];
          island.push(cur);
          const nbs = topo.nonCreaseAdj[cur];
          for (let k = 0; k < nbs.length; k++) {
            const nb = nbs[k];
            if (!visited[nb]) {
              visited[nb] = 1;
              queue[tail++] = nb;
            }
          }
        }
        rawIslands.push(island);
      }
    }

    // Refine oversized smooth islands that have welded parts (e.g. smooth-bevelled axe head + handle)
    const refinedIslands: number[][] = [];
    for (const isl of rawIslands) {
      let islArea = 0;
      for (let i = 0; i < isl.length; i++) islArea += topo.worldFaces[isl[i]].area;
      const islShare = islArea / totalArea;

      if (islShare > 0.36 && isl.length >= 48) {
        const neckSplit = splitByCrossSectionNeck(topo, isl, majorAxis, midAxis, thinAxis);
        if (neckSplit.length > 1) {
          for (const sub of neckSplit) refinedIslands.push(sub);
          continue;
        }
        // If single smooth shell with almost no sharp creases, apply normal-vector K-Means clustering directly
        if (rawIslands.length <= 2 && islShare > 0.62) {
          const desiredSub = targetComponents > 0 ? Math.min(6, targetComponents) : 3;
          const normalSplit = clusterFacesByNormalAndPosition(topo, isl, desiredSub, normalWeight);
          for (const sub of normalSplit) refinedIslands.push(sub);
          continue;
        }
      }
      refinedIslands.push(isl);
    }

    for (const isl of refinedIslands) {
      const regId = nextRegionId++;
      const faceRefs = isl.map((fi) => ({ meshIdx: mi, faceIdx: fi }));
      for (let i = 0; i < isl.length; i++) {
        faceToRegionByMesh[mi][isl[i]] = regId;
      }
      const reg: AnalyzedRegion = {
        id: regId,
        meshIndices: new Set([mi]),
        meshNames: topo.mesh.name ? [topo.mesh.name] : [],
        faceRefs,
        area: 0,
        triCount: isl.length,
        minX: 0, minY: 0, minZ: 0,
        maxX: 0, maxY: 0, maxZ: 0,
        cx: 0, cy: 0, cz: 0,
        meanNx: 0, meanNy: 1, meanNz: 0,
        normalCoherence: 0,
        axisEnergy: [0, 0, 0],
        normalKind: 'curved-shell',
        borderEdges: new Map(),
      };
      computeRegionMetrics(reg, topos, majorAxis, midAxis, thinAxis);
      activeRegions.set(regId, reg);
    }
  }

  // Build inter-region border adjacency graph from mesh edges
  for (let mi = 0; mi < topos.length; mi++) {
    const topo = topos[mi];
    const map = faceToRegionByMesh[mi];
    for (let i = 0; i < topo.edges.length; i++) {
      const e = topo.edges[i];
      const rA = map[e.fA];
      const rB = map[e.fB];
      if (rA < 0 || rB < 0 || rA === rB) continue;

      const regA = activeRegions.get(rA)!;
      const regB = activeRegions.get(rB)!;

      let statAB = regA.borderEdges.get(rB);
      if (!statAB) {
        statAB = { sharedLen: 0, sharpLen: 0, concaveLen: 0 };
        regA.borderEdges.set(rB, statAB);
      }
      statAB.sharedLen += e.edgeLen;
      if (e.isSharp) statAB.sharpLen += e.edgeLen;
      if (e.isConcaveSeam) statAB.concaveLen += e.edgeLen;

      let statBA = regB.borderEdges.get(rA);
      if (!statBA) {
        statBA = { sharedLen: 0, sharpLen: 0, concaveLen: 0 };
        regB.borderEdges.set(rA, statBA);
      }
      statBA.sharedLen += e.edgeLen;
      if (e.isSharp) statBA.sharpLen += e.edgeLen;
      if (e.isConcaveSeam) statBA.concaveLen += e.edgeLen;
    }
  }

  // Stage 2A: Fuse tiny noise islands (< 1.1% area) into their most compatible adjacent region
  const minRegionArea = totalArea * 0.011;
  let mergedNoise = true;
  while (mergedNoise && activeRegions.size > 2) {
    mergedNoise = false;
    const sortedSmall = Array.from(activeRegions.values())
      .filter((r) => r.area < minRegionArea && r.borderEdges.size > 0)
      .sort((a, b) => a.area - b.area);

    if (sortedSmall.length === 0) break;
    const tiny = sortedSmall[0];

    let bestNbId = -1;
    let bestScore = -Infinity;
    for (const [nbId, stats] of tiny.borderEdges.entries()) {
      const nb = activeRegions.get(nbId);
      if (!nb) continue;
      const normSim = Math.abs(
        tiny.meanNx * nb.meanNx + tiny.meanNy * nb.meanNy + tiny.meanNz * nb.meanNz
      );
      const sharpPenalty = stats.sharpLen / Math.max(1e-5, stats.sharedLen);
      const score = stats.sharedLen * (1.2 + normSim * normalWeight) * (1 - sharpPenalty * 0.55);
      if (score > bestScore) {
        bestScore = score;
        bestNbId = nbId;
      }
    }

    if (bestNbId >= 0) {
      const dst = activeRegions.get(bestNbId)!;
      mergeRegionsInto(dst, tiny, activeRegions, topos, majorAxis, midAxis, thinAxis);
      mergedNoise = true;
    }
  }

  // Stage 2B: Bilateral Antipodal Normal Fusion (merges Front + Back faces of thin flat blades into 1 Blade)
  if (normalWeight >= 0.25 && activeRegions.size > 2) {
    let fusedBilateral = true;
    while (fusedBilateral && activeRegions.size > 2) {
      fusedBilateral = false;
      const list = Array.from(activeRegions.values());
      for (let i = 0; i < list.length && !fusedBilateral; i++) {
        const a = list[i];
        if (a.normalKind !== 'planar-bilateral' || a.normalCoherence < 0.55) continue;
        for (let j = i + 1; j < list.length; j++) {
          const b = list[j];
          if (b.normalKind !== 'planar-bilateral' || b.normalCoherence < 0.55) continue;
          // Must belong to same mesh or directly share a border
          const shareBorder = a.borderEdges.has(b.id);
          const sameMesh = a.meshIndices.size === 1 && b.meshIndices.size === 1 && [...a.meshIndices][0] === [...b.meshIndices][0];
          if (!shareBorder && !sameMesh) continue;

          const dot = a.meanNx * b.meanNx + a.meanNy * b.meanNy + a.meanNz * b.meanNz;
          if (dot > -0.62) continue; // not opposing antipodal sides

          // Verify strong overlap along major & mid axes (front and back of same flat blade)
          const aMajMin = getAxisCoord(a.minX, a.minY, a.minZ, majorAxis);
          const aMajMax = getAxisCoord(a.maxX, a.maxY, a.maxZ, majorAxis);
          const bMajMin = getAxisCoord(b.minX, b.minY, b.minZ, majorAxis);
          const bMajMax = getAxisCoord(b.maxX, b.maxY, b.maxZ, majorAxis);
          const majOverlap = Math.max(0, Math.min(aMajMax, bMajMax) - Math.max(aMajMin, bMajMin));
          const majUnion = Math.max(1e-5, Math.max(aMajMax, bMajMax) - Math.min(aMajMin, bMajMin));

          const aMidMin = getAxisCoord(a.minX, a.minY, a.minZ, midAxis);
          const aMidMax = getAxisCoord(a.maxX, a.maxY, a.maxZ, midAxis);
          const bMidMin = getAxisCoord(b.minX, b.minY, b.minZ, midAxis);
          const bMidMax = getAxisCoord(b.maxX, b.maxY, b.maxZ, midAxis);
          const midOverlap = Math.max(0, Math.min(aMidMax, bMidMax) - Math.max(aMidMin, bMidMin));
          const midUnion = Math.max(1e-5, Math.max(aMidMax, bMidMax) - Math.min(aMidMin, bMidMin));

          if (majOverlap / majUnion >= 0.55 && midOverlap / midUnion >= 0.55) {
            const dst = a.area >= b.area ? a : b;
            const src = a.area >= b.area ? b : a;
            mergeRegionsInto(dst, src, activeRegions, topos, majorAxis, midAxis, thinAxis);
            fusedBilateral = true;
            break;
          }
        }
      }
    }
  }

  // Stage 2C: Normal-Vector Agglomerative Consolidation to a crisp logical component count
  const maxDesired = targetComponents > 0 ? Math.max(2, Math.min(8, targetComponents)) : 6;
  const maxSpan = Math.max(0.001, axesSorted[0].span);

  const pairMergeCost = (a: AnalyzedRegion, b: AnalyzedRegion): number => {
    const border = a.borderEdges.get(b.id);
    // Normal profile distance (L1 distance between normal energy tensors along [major, mid, thin])
    const tensorDist =
      Math.abs(a.axisEnergy[0] - b.axisEnergy[0]) +
      Math.abs(a.axisEnergy[1] - b.axisEnergy[1]) +
      Math.abs(a.axisEnergy[2] - b.axisEnergy[2]);
    // Directional normal dissimilarity (treating opposing normals of planar parts as compatible)
    const rawDot = a.meanNx * b.meanNx + a.meanNy * b.meanNy + a.meanNz * b.meanNz;
    const normalDiff = 1 - Math.abs(rawDot);
    const kindPenalty = a.normalKind === b.normalKind ? 0 : 0.65;

    const spatialDist = Math.hypot(a.cx - b.cx, a.cy - b.cy, a.cz - b.cz) / maxSpan;
    const sizeBias = Math.min(a.area, b.area) / totalArea;

    // Penalize crossing a strong 90° sharp crease or concave part junction!
    let seamPenalty = 0.85; // non-adjacent regions have a strong baseline penalty
    if (border) {
      const sharpFrac = border.sharpLen / Math.max(1e-5, border.sharedLen);
      const concaveFrac = border.concaveLen / Math.max(1e-5, border.sharedLen);
      seamPenalty = sharpFrac * 0.6 + concaveFrac * 0.75;
    }

    return (
      (tensorDist * 0.9 + normalDiff * 0.8 + kindPenalty) * (0.4 + normalWeight * 0.9) +
      spatialDist * (1.2 - normalWeight * 0.45) +
      seamPenalty +
      sizeBias * 0.55
    );
  };

  // Merge excess regions down to `maxDesired` (or merge clearly redundant adjacent sub-facets even below maxDesired)
  while (activeRegions.size > 2) {
    const list = Array.from(activeRegions.values());
    let bestA: AnalyzedRegion | null = null;
    let bestB: AnalyzedRegion | null = null;
    let bestCost = Infinity;

    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        // Only consider non-adjacent merges when strictly above maxDesired
        if (!a.borderEdges.has(b.id) && activeRegions.size <= maxDesired) continue;
        const cost = pairMergeCost(a, b);
        if (cost < bestCost) {
          bestCost = cost;
          bestA = a;
          bestB = b;
        }
      }
    }

    if (!bestA || !bestB) break;

    const mustShrink = activeRegions.size > maxDesired;
    const redundantSameKind =
      targetComponents === 0 &&
      activeRegions.size > 3 &&
      bestA.normalKind === bestB.normalKind &&
      bestCost < 0.72;

    if (!mustShrink && !redundantSameKind) break;

    const dst = bestA.area >= bestB.area ? bestA : bestB;
    const src = bestA.area >= bestB.area ? bestB : bestA;
    mergeRegionsInto(dst, src, activeRegions, topos, majorAxis, midAxis, thinAxis);
  }

  // If explicit targetComponents was requested and we still have fewer than target, subdivide largest component by normal clustering
  if (targetComponents > 0 && activeRegions.size < targetComponents) {
    let guard = 0;
    while (activeRegions.size < targetComponents && guard++ < 6) {
      const largest = Array.from(activeRegions.values()).sort((a, b) => b.area - a.area)[0];
      if (!largest || largest.meshIndices.size !== 1 || largest.triCount < 36) break;
      const mi = [...largest.meshIndices][0];
      const topo = topos[mi];
      const localFaces = largest.faceRefs.map((r) => r.faceIdx);
      const split = clusterFacesByNormalAndPosition(topo, localFaces, 2, normalWeight);
      if (split.length < 2) break;

      activeRegions.delete(largest.id);
      for (const part of split) {
        const regId = nextRegionId++;
        const reg: AnalyzedRegion = {
          id: regId,
          meshIndices: new Set([mi]),
          meshNames: [...largest.meshNames],
          faceRefs: part.map((fi) => ({ meshIdx: mi, faceIdx: fi })),
          area: 0,
          triCount: part.length,
          minX: 0, minY: 0, minZ: 0,
          maxX: 0, maxY: 0, maxZ: 0,
          cx: 0, cy: 0, cz: 0,
          meanNx: 0, meanNy: 1, meanNz: 0,
          normalCoherence: 0,
          axisEnergy: [0, 0, 0],
          normalKind: 'curved-shell',
          borderEdges: new Map(),
        };
        computeRegionMetrics(reg, topos, majorAxis, midAxis, thinAxis);
        activeRegions.set(regId, reg);
      }
    }
  }

  // Order finalized components cleanly (largest / upper-to-lower)
  const finalRegions = Array.from(activeRegions.values()).sort((a, b) => {
    const aMaj = getAxisCoord(a.cx, a.cy, a.cz, majorAxis);
    const bMaj = getAxisCoord(b.cx, b.cy, b.cz, majorAxis);
    if (Math.abs(bMaj - aMaj) > maxSpan * 0.08) return bMaj - aMaj;
    return b.area - a.area;
  });

  // Stage 3: Classify & assign logical component names
  const classifications = classifyAndNameComponents(
    finalRegions,
    totalArea,
    worldBox,
    majorAxis,
    midAxis,
    thinAxis,
    silhouetteKind
  );

  // Build working ModelZones & per-mesh faceZone arrays
  const workingZones: ModelZone[] = finalRegions.map((reg, idx) => {
    const cls = classifications[idx];
    const isAccentRole =
      cls.role === 'guard' ||
      cls.role === 'pommel' ||
      cls.role === 'finial' ||
      cls.role === 'wrap' ||
      cls.role === 'trim' ||
      cls.role === 'edge';
    return {
      id: `zone_geom_${idx}_${Date.now().toString(36)}`,
      name: cls.name,
      meshUuid: 'GLOBAL_SEMANTIC',
      meshName: 'Geometry Analyzer',
      groupIndex: idx,
      triangleCount: reg.triCount,
      percentArea: Math.max(1, Math.round((reg.area / totalArea) * 100)),
      materialId:
        isAccentRole && options.accentMaterialId
          ? options.accentMaterialId
          : options.defaultMaterialId,
      locked: false,
      guideColor: ZONE_GUIDE_PALETTE[idx % ZONE_GUIDE_PALETTE.length],
    };
  });

  const meshMaps = topos.map((t) => ({
    mesh: t.mesh,
    faces: t.faces,
    faceZone: new Int32Array(t.faces.length).fill(0),
  }));

  finalRegions.forEach((reg, zIdx) => {
    for (let i = 0; i < reg.faceRefs.length; i++) {
      const ref = reg.faceRefs[i];
      meshMaps[ref.meshIdx].faceZone[ref.faceIdx] = zIdx;
    }
  });

  const zones = commitPerMeshZoneMaps(root, meshMaps, workingZones);

  // Count distinct normal distribution clusters discovered across components
  const distinctNormalClusters = new Set<string>();
  finalRegions.forEach((r) => {
    const qx = Math.round(r.meanNx * 2);
    const qy = Math.round(r.meanNy * 2);
    const qz = Math.round(r.meanNz * 2);
    distinctNormalClusters.add(`${r.normalKind}:${qx},${qy},${qz}`);
  });

  const components: AnalyzedComponentSummary[] = zones.map((z, idx) => {
    const reg = finalRegions[z.groupIndex] || finalRegions[idx];
    const cls = classifications[z.groupIndex] || classifications[idx];
    return {
      zoneId: z.id,
      name: z.name,
      role: cls?.role || 'body',
      normalProfile: reg?.normalKind || 'curved-shell',
      areaPct: z.percentArea,
      triangleCount: z.triangleCount,
    };
  });

  return {
    zones,
    summary: {
      totalEdges: counters.totalEdges,
      sharpCreaseCount: counters.sharpCreases,
      concaveSeamCount: counters.concaveSeams,
      normalClustersCount: Math.max(zones.length, distinctNormalClusters.size),
      angleThresholdDeg,
      silhouetteKind,
      components,
    },
    sharpCreasePositions: new Float32Array(sharpSegs),
    concaveSeamPositions: new Float32Array(concaveSegs),
  };
}
