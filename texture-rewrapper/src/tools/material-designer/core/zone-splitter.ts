import * as THREE from 'three';
import type { ModelZone, SplitStrategy } from '../types.ts';

interface OriginalGeoBackup {
  indexArray: Uint16Array | Uint32Array | null;
  groups: { start: number; count: number; materialIndex?: number }[];
}

const originalBackups = new WeakMap<THREE.Mesh, OriginalGeoBackup>();

export const ZONE_GUIDE_PALETTE = [
  '#E6A23A',
  '#4EA8DE',
  '#58B87C',
  '#E06C75',
  '#B67CE8',
  '#45C4B0',
  '#F2845C',
  '#D9C25F',
];

export const SPLIT_STRATEGIES: {
  id: SplitStrategy;
  label: string;
  shortDesc: string;
}[] = [
  {
    id: 'parts',
    label: 'Model Parts',
    shortDesc: 'Uses the existing separate pieces inside your 3D file.',
  },
  {
    id: 'geometry-analyzer',
    label: 'Geometry Analyzer',
    shortDesc: '90° angle detection + normal vector clustering into logical parts (blade, handle, guard).',
  },
  {
    id: 'ai-semantic',
    label: 'AI Smart Split (Viewport)',
    shortDesc: 'Looks at the 3D viewport to separate real parts — like handles from axe heads.',
  },
  {
    id: 'surfaces',
    label: 'Smart Surfaces',
    shortDesc: 'Detects sharp edges & angles to separate faces, panels, and trims.',
  },
  {
    id: 'uv-islands',
    label: 'UV Islands',
    shortDesc: 'Splits single-mesh assets cleanly along their texture unwrap seams.',
  },
  {
    id: 'height-bands',
    label: 'Height Bands',
    shortDesc: 'Divides any model into clean Top, Middle, and Base horizontal areas.',
  },
  {
    id: 'spatial-clusters',
    label: '3D Regions',
    shortDesc: 'Automatically clusters smooth shapes into balanced 3D patches.',
  },
];

export function backupMeshGeometry(mesh: THREE.Mesh): OriginalGeoBackup {
  let backup = originalBackups.get(mesh);
  if (!backup) {
    const geo = mesh.geometry;
    const idx = geo.index ? (geo.index.array.slice() as Uint16Array | Uint32Array) : null;
    const groups = geo.groups.map((g) => ({ ...g }));
    backup = { indexArray: idx, groups };
    originalBackups.set(mesh, backup);
  }
  return backup;
}

export function restoreOriginalGeometry(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const backup = originalBackups.get(mesh);
    if (!backup) return;
    const geo = mesh.geometry;
    if (backup.indexArray) {
      geo.setIndex(new THREE.BufferAttribute(backup.indexArray.slice(), 1));
    } else {
      geo.setIndex(null);
    }
    geo.clearGroups();
    for (const g of backup.groups) {
      geo.addGroup(g.start, g.count, g.materialIndex);
    }
    delete mesh.userData.__bandGroups;
    delete mesh.userData.__semanticGroups;
  });
}

export function ensureIndexed(geo: THREE.BufferGeometry): Uint32Array {
  if (geo.index) {
    const arr = geo.index.array;
    const out = new Uint32Array(arr.length);
    for (let i = 0; i < arr.length; i++) out[i] = arr[i];
    return out;
  }
  const count = geo.attributes.position.count;
  const out = new Uint32Array(count);
  for (let i = 0; i < count; i++) out[i] = i;
  return out;
}

export interface FaceData {
  a: number;
  b: number;
  c: number;
  nx: number;
  ny: number;
  nz: number;
  cx: number;
  cy: number;
  cz: number;
}

export function extractFaces(geo: THREE.BufferGeometry, indices: Uint32Array): FaceData[] {
  const pos = geo.attributes.position;
  const faceCount = Math.floor(indices.length / 3);
  const faces: FaceData[] = new Array(faceCount);

  for (let i = 0; i < faceCount; i++) {
    const a = indices[i * 3];
    const b = indices[i * 3 + 1];
    const c = indices[i * 3 + 2];

    const ax = pos.getX(a), ay = pos.getY(a), az = pos.getZ(a);
    const bx = pos.getX(b), by = pos.getY(b), bz = pos.getZ(b);
    const cx = pos.getX(c), cy = pos.getY(c), cz = pos.getZ(c);

    const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
    const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    faces[i] = {
      a,
      b,
      c,
      nx,
      ny,
      nz,
      cx: (ax + bx + cx) / 3,
      cy: (ay + by + cy) / 3,
      cz: (az + bz + cz) / 3,
    };
  }
  return faces;
}

/**
 * O(N) spatial-hashed edge adjacency builder.
 * Quantizes 3D positions so coincident vertices along UV seams still connect cleanly for surface clustering.
 */
function buildAdjacencyByPosition(geo: THREE.BufferGeometry, faces: FaceData[]): number[][] {
  const pos = geo.attributes.position;
  const keyForVert = (vi: number) => {
    const x = Math.round(pos.getX(vi) * 1000);
    const y = Math.round(pos.getY(vi) * 1000);
    const z = Math.round(pos.getZ(vi) * 1000);
    return `${x},${y},${z}`;
  };

  const edgeMap = new Map<string, number[]>();
  const addEdge = (k1: string, k2: string, faceIdx: number) => {
    const edgeKey = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
    let list = edgeMap.get(edgeKey);
    if (!list) {
      list = [];
      edgeMap.set(edgeKey, list);
    }
    list.push(faceIdx);
  };

  for (let i = 0; i < faces.length; i++) {
    const f = faces[i];
    const ka = keyForVert(f.a);
    const kb = keyForVert(f.b);
    const kc = keyForVert(f.c);
    addEdge(ka, kb, i);
    addEdge(kb, kc, i);
    addEdge(kc, ka, i);
  }

  const adj: number[][] = Array.from({ length: faces.length }, () => []);
  for (const list of edgeMap.values()) {
    if (list.length < 2 || list.length > 6) continue;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        adj[list[i]].push(list[j]);
        adj[list[j]].push(list[i]);
      }
    }
  }
  return adj;
}

/**
 * O(N) UV-edge adjacency builder: triangles connect ONLY across continuous UV coordinates (stops at UV seams).
 */
function buildAdjacencyByUV(geo: THREE.BufferGeometry, faces: FaceData[]): number[][] {
  const uv = geo.attributes.uv;
  if (!uv) return buildAdjacencyByPosition(geo, faces);

  const keyForUv = (vi: number) => {
    const u = Math.round(uv.getX(vi) * 2000);
    const v = Math.round(uv.getY(vi) * 2000);
    return `${u},${v}`;
  };

  const edgeMap = new Map<string, number[]>();
  const addEdge = (k1: string, k2: string, faceIdx: number) => {
    const edgeKey = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
    let list = edgeMap.get(edgeKey);
    if (!list) {
      list = [];
      edgeMap.set(edgeKey, list);
    }
    list.push(faceIdx);
  };

  for (let i = 0; i < faces.length; i++) {
    const f = faces[i];
    const ka = keyForUv(f.a);
    const kb = keyForUv(f.b);
    const kc = keyForUv(f.c);
    addEdge(ka, kb, i);
    addEdge(kb, kc, i);
    addEdge(kc, ka, i);
  }

  const adj: number[][] = Array.from({ length: faces.length }, () => []);
  for (const list of edgeMap.values()) {
    if (list.length < 2 || list.length > 4) continue;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        adj[list[i]].push(list[j]);
        adj[list[j]].push(list[i]);
      }
    }
  }
  return adj;
}

/**
 * Flood-fill clusters using adjacency + optional convex/concave dihedral thresholds.
 * When concaveCosThreshold is provided, outward convex facets (like curved low-poly blades)
 * stay fused up to cosThreshold (e.g. 75-90°), while inward concave seams (where a handle
 * meets a head or collar) cut cleanly at the stricter concaveCosThreshold!
 */
function floodFillClusters(
  faces: FaceData[],
  adj: number[][],
  cosThreshold: number | null,
  maxClusters: number,
  concaveCosThreshold: number | null = null
): number[][] {
  const n = faces.length;
  const visited = new Int32Array(n).fill(-1);
  const rawClusters: number[][] = [];
  const queue = new Int32Array(n);

  for (let i = 0; i < n; i++) {
    if (visited[i] !== -1) continue;
    const cid = rawClusters.length;
    const cluster: number[] = [];
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = cid;

    while (head < tail) {
      const curr = queue[head++];
      cluster.push(curr);
      const cf = faces[curr];
      const neighbors = adj[curr];
      for (let k = 0; k < neighbors.length; k++) {
        const nb = neighbors[k];
        if (visited[nb] !== -1) continue;
        if (cosThreshold !== null) {
          const nf = faces[nb];
          const dot = cf.nx * nf.nx + cf.ny * nf.ny + cf.nz * nf.nz;
          if (concaveCosThreshold !== null) {
            // Signed concavity test: positive means the neighbor folds INWARD toward cf's normal (concave valley)
            const dx = nf.cx - cf.cx;
            const dy = nf.cy - cf.cy;
            const dz = nf.cz - cf.cz;
            const isConcave = dx * cf.nx + dy * cf.ny + dz * cf.nz > 0.0004;
            const limit = isConcave ? concaveCosThreshold : cosThreshold;
            if (dot < limit) continue;
          } else if (dot < cosThreshold) {
            continue;
          }
        }
        visited[nb] = cid;
        queue[tail++] = nb;
      }
    }
    rawClusters.push(cluster);
  }

  if (rawClusters.length <= maxClusters) {
    return rawClusters.sort((a, b) => b.length - a.length);
  }

  // Keep the top (maxClusters - 1) largest clusters and assign smaller islands to their spatially closest major cluster
  rawClusters.sort((a, b) => b.length - a.length);
  const kept = rawClusters.slice(0, maxClusters);
  const centroids = kept.map((cl) => computeClusterCentroid(cl, faces));

  for (let c = maxClusters; c < rawClusters.length; c++) {
    const minor = rawClusters[c];
    const mc = computeClusterCentroid(minor, faces);
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let k = 0; k < centroids.length; k++) {
      const dx = mc[0] - centroids[k][0];
      const dy = mc[1] - centroids[k][1];
      const dz = mc[2] - centroids[k][2];
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = k;
      }
    }
    for (let m = 0; m < minor.length; m++) {
      kept[bestIdx].push(minor[m]);
    }
  }

  return kept;
}

function computeClusterCentroid(cluster: number[], faces: FaceData[]): [number, number, number] {
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < cluster.length; i++) {
    const f = faces[cluster[i]];
    sx += f.cx;
    sy += f.cy;
    sz += f.cz;
  }
  const inv = 1 / Math.max(1, cluster.length);
  return [sx * inv, sy * inv, sz * inv];
}

/**
 * Deterministic 3D spatial + normal K-means clustering so even completely smooth meshes split cleanly into K areas.
 */
function clusterKMeans(faces: FaceData[], k: number): number[][] {
  const n = faces.length;
  const targetK = Math.max(2, Math.min(k, Math.min(8, n)));

  // Normalize positions to [0, 1]
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const f = faces[i];
    if (f.cx < minX) minX = f.cx;
    if (f.cy < minY) minY = f.cy;
    if (f.cz < minZ) minZ = f.cz;
    if (f.cx > maxX) maxX = f.cx;
    if (f.cy > maxY) maxY = f.cy;
    if (f.cz > maxZ) maxZ = f.cz;
  }
  const rx = maxX - minX || 1;
  const ry = maxY - minY || 1;
  const rz = maxZ - minZ || 1;

  const feats = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const f = faces[i];
    feats[i * 6] = (f.cx - minX) / rx;
    feats[i * 6 + 1] = (f.cy - minY) / ry;
    feats[i * 6 + 2] = (f.cz - minZ) / rz;
    feats[i * 6 + 3] = f.nx * 0.35;
    feats[i * 6 + 4] = f.ny * 0.35;
    feats[i * 6 + 5] = f.nz * 0.35;
  }

  // Deterministic spread initialization (evenly spaced along sorted Y/X faces)
  const centers = new Float32Array(targetK * 6);
  for (let c = 0; c < targetK; c++) {
    const pick = Math.floor(((c + 0.5) / targetK) * n);
    for (let d = 0; d < 6; d++) centers[c * 6 + d] = feats[pick * 6 + d];
  }

  const assign = new Int32Array(n);
  const sums = new Float32Array(targetK * 6);
  const counts = new Int32Array(targetK);

  for (let iter = 0; iter < 10; iter++) {
    sums.fill(0);
    counts.fill(0);
    for (let i = 0; i < n; i++) {
      let best = 0;
      let bestDist = Infinity;
      const base = i * 6;
      for (let c = 0; c < targetK; c++) {
        const cb = c * 6;
        let d = 0;
        for (let dim = 0; dim < 6; dim++) {
          const diff = feats[base + dim] - centers[cb + dim];
          d += diff * diff;
        }
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      assign[i] = best;
      counts[best]++;
      const sb = best * 6;
      for (let dim = 0; dim < 6; dim++) sums[sb + dim] += feats[base + dim];
    }
    for (let c = 0; c < targetK; c++) {
      if (counts[c] > 0) {
        const inv = 1 / counts[c];
        for (let dim = 0; dim < 6; dim++) centers[c * 6 + dim] = sums[c * 6 + dim] * inv;
      }
    }
  }

  const clusters: number[][] = Array.from({ length: targetK }, () => []);
  for (let i = 0; i < n; i++) {
    clusters[assign[i]].push(i);
  }
  return clusters.filter((c) => c.length > 0);
}

function clusterHeightBands(
  mesh: THREE.Mesh,
  faces: FaceData[],
  bands: number,
  worldBox: THREE.Box3
): number[][] {
  const minY = worldBox.min.y;
  const spanY = Math.max(0.0001, worldBox.max.y - minY);
  const clusters: number[][] = Array.from({ length: bands }, () => []);
  const v = new THREE.Vector3();

  for (let i = 0; i < faces.length; i++) {
    v.set(faces[i].cx, faces[i].cy, faces[i].cz).applyMatrix4(mesh.matrixWorld);
    const t = Math.max(0, Math.min(0.9999, (v.y - minY) / spanY));
    // Invert index so Band 0 is Top and last band is Base
    const bandIdx = bands - 1 - Math.floor(t * bands);
    clusters[bandIdx].push(i);
  }
  return clusters;
}

function applyClustersToGeometry(
  geo: THREE.BufferGeometry,
  faces: FaceData[],
  clusters: number[][]
): { groupIndex: number; triangleCount: number }[] {
  const totalVerts = clusters.reduce((acc, cl) => acc + cl.length * 3, 0);
  const newIndices = new Uint32Array(totalVerts);
  geo.clearGroups();

  const summary: { groupIndex: number; triangleCount: number }[] = [];
  let offset = 0;

  clusters.forEach((cl, gi) => {
    if (cl.length === 0) return;
    const start = offset;
    for (let i = 0; i < cl.length; i++) {
      const f = faces[cl[i]];
      newIndices[offset++] = f.a;
      newIndices[offset++] = f.b;
      newIndices[offset++] = f.c;
    }
    const count = offset - start;
    geo.addGroup(start, count, summary.length);
    summary.push({ groupIndex: summary.length, triangleCount: cl.length });
  });

  geo.setIndex(new THREE.BufferAttribute(newIndices, 1));
  return summary;
}

function bandLabel(index: number, total: number): string {
  if (total === 2) return index === 0 ? 'Upper Half' : 'Lower Half';
  if (total === 3) return ['Top Section', 'Middle Body', 'Lower Base'][index] || `Band ${index + 1}`;
  if (total === 4) return ['Crown / Top', 'Upper Mid', 'Lower Mid', 'Base'][index] || `Band ${index + 1}`;
  if (index === 0) return 'Top Area';
  if (index === total - 1) return 'Base Area';
  return `Middle Band ${index}`;
}

export interface SplitModelOptions {
  strategy: SplitStrategy;
  targetZones: number;
  surfaceAngleDeg: number;
  defaultMaterialId: string;
  accentMaterialId?: string;
}

/**
 * Splits any single-mesh or multi-mesh 3D model into selectable, material-assignable ModelZones.
 * Always non-destructive — restores original geometry cleanly before applying the requested strategy.
 */
export function splitModelIntoZones(
  root: THREE.Object3D,
  options: SplitModelOptions
): ModelZone[] {
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      backupMeshGeometry(m);
      meshes.push(m);
    }
  });

  // Always start from clean original geometry
  restoreOriginalGeometry(root);

  const totalModelTris = meshes.reduce((sum, m) => {
    const g = m.geometry;
    return sum + (g.index ? Math.floor(g.index.count / 3) : Math.floor((g.attributes.position?.count || 0) / 3));
  }, 0);

  const zones: ModelZone[] = [];

  if (options.strategy === 'parts') {
    meshes.forEach((mesh, idx) => {
      const g = mesh.geometry;
      const tris = g.index
        ? Math.floor(g.index.count / 3)
        : Math.floor((g.attributes.position?.count || 0) / 3);
      const isAccent = mesh.userData.groupName === 'Accents';
      zones.push({
        id: `zone_${mesh.uuid}_0`,
        name: mesh.name || `Part ${idx + 1}`,
        meshUuid: mesh.uuid,
        meshName: mesh.name || `Part ${idx + 1}`,
        groupIndex: 0,
        triangleCount: tris,
        percentArea: totalModelTris > 0 ? Math.max(1, Math.round((tris / totalModelTris) * 100)) : 100,
        materialId: isAccent && options.accentMaterialId ? options.accentMaterialId : options.defaultMaterialId,
        locked: false,
        guideColor: ZONE_GUIDE_PALETTE[idx % ZONE_GUIDE_PALETTE.length],
      });
    });
    return zones;
  }

  const worldBox = new THREE.Box3().setFromObject(root);
  const targetK = Math.max(2, Math.min(8, options.targetZones));

  // For Height Bands: share the exact same global band slots across all meshes
  if (options.strategy === 'height-bands') {
    const bandTriangles = new Array(targetK).fill(0);
    const meshBandMap = new Map<string, { bandIdx: number; groupIndex: number }[]>();

    for (const mesh of meshes) {
      const indices = ensureIndexed(mesh.geometry);
      const faces = extractFaces(mesh.geometry, indices);
      const rawBands = clusterHeightBands(mesh, faces, targetK, worldBox);

      const nonEmpty: number[][] = [];
      const mapping: { bandIdx: number; groupIndex: number }[] = [];
      rawBands.forEach((cl, bIdx) => {
        if (cl.length > 0) {
          mapping.push({ bandIdx: bIdx, groupIndex: nonEmpty.length });
          nonEmpty.push(cl);
          bandTriangles[bIdx] += cl.length;
        }
      });
      applyClustersToGeometry(mesh.geometry, faces, nonEmpty);
      meshBandMap.set(mesh.uuid, mapping);
    }

    // Create 1 unified zone per height band (linked across meshes via groupIndex encoding)
    for (let b = 0; b < targetK; b++) {
      if (bandTriangles[b] === 0) continue;
      // Store band index in groupIndex; meshUuid = 'GLOBAL_BAND' so material assignment applies across all meshes in that height band
      zones.push({
        id: `zone_band_${b}`,
        name: bandLabel(b, targetK),
        meshUuid: 'GLOBAL_BAND',
        meshName: 'All Meshes',
        groupIndex: b,
        triangleCount: bandTriangles[b],
        percentArea: totalModelTris > 0 ? Math.max(1, Math.round((bandTriangles[b] / totalModelTris) * 100)) : 0,
        materialId: b === 0 && options.accentMaterialId ? options.accentMaterialId : options.defaultMaterialId,
        locked: false,
        guideColor: ZONE_GUIDE_PALETTE[b % ZONE_GUIDE_PALETTE.length],
      });
    }

    // Attach band mapping onto meshes for fast raycast & material assignment
    for (const mesh of meshes) {
      mesh.userData.__bandGroups = meshBandMap.get(mesh.uuid) || [];
    }
    return zones;
  }

  // Clear any prior band mapping
  for (const mesh of meshes) {
    delete mesh.userData.__bandGroups;
  }

  // Distribute target zone budget across meshes proportional to triangle count (so single-mesh models get all K zones!)
  const sortedMeshes = [...meshes].sort((a, b) => {
    const ta = a.geometry.index ? a.geometry.index.count : a.geometry.attributes.position.count;
    const tb = b.geometry.index ? b.geometry.index.count : b.geometry.attributes.position.count;
    return tb - ta;
  });

  // Only split the largest hero mesh(es) when a multi-mesh model already has several parts, so total zones stays clean & usable
  let colorCursor = 0;
  for (let mi = 0; mi < sortedMeshes.length; mi++) {
    const mesh = sortedMeshes[mi];
    const indices = ensureIndexed(mesh.geometry);
    const faces = extractFaces(mesh.geometry, indices);
    const meshShare = Math.max(1, Math.round((faces.length / Math.max(1, totalModelTris)) * targetK));
    const localK =
      sortedMeshes.length === 1
        ? targetK
        : mi === 0
          ? Math.max(2, Math.min(targetK, meshShare + 1))
          : meshShare;

    if (localK <= 1 || faces.length < 16) {
      zones.push({
        id: `zone_${mesh.uuid}_0`,
        name: mesh.name || `Area ${zones.length + 1}`,
        meshUuid: mesh.uuid,
        meshName: mesh.name || 'Mesh',
        groupIndex: 0,
        triangleCount: faces.length,
        percentArea: totalModelTris > 0 ? Math.max(1, Math.round((faces.length / totalModelTris) * 100)) : 100,
        materialId: options.defaultMaterialId,
        locked: false,
        guideColor: ZONE_GUIDE_PALETTE[colorCursor++ % ZONE_GUIDE_PALETTE.length],
      });
      continue;
    }

    let clusters: number[][];
    if (options.strategy === 'surfaces') {
      const adj = buildAdjacencyByPosition(mesh.geometry, faces);
      const cosThresh = Math.cos(THREE.MathUtils.degToRad(options.surfaceAngleDeg));
      // Stricter concave threshold cuts inward part junctions (e.g. handle-to-head) while keeping curved blades fused up to 90°
      const concaveDeg = Math.max(24, Math.min(options.surfaceAngleDeg, options.surfaceAngleDeg * 0.52));
      const concaveThresh = Math.cos(THREE.MathUtils.degToRad(concaveDeg));
      clusters = floodFillClusters(faces, adj, cosThresh, localK, concaveThresh);
      // If smooth sphere/torus produced only 1 surface cluster, fall back gracefully to spatial regions so the user still gets split areas!
      if (clusters.length < 2) {
        clusters = clusterKMeans(faces, localK);
      }
    } else if (options.strategy === 'uv-islands') {
      const adj = buildAdjacencyByUV(mesh.geometry, faces);
      clusters = floodFillClusters(faces, adj, null, localK);
      if (clusters.length < 2) {
        clusters = clusterKMeans(faces, localK);
      }
    } else {
      clusters = clusterKMeans(faces, localK);
    }

    const summary = applyClustersToGeometry(mesh.geometry, faces, clusters);
    const multiPartPrefix = sortedMeshes.length > 1 ? `${mesh.name} · ` : '';

    summary.forEach((s, idx) => {
      zones.push({
        id: `zone_${mesh.uuid}_${s.groupIndex}`,
        name: `${multiPartPrefix}Area ${idx + 1}`,
        meshUuid: mesh.uuid,
        meshName: mesh.name || 'Mesh',
        groupIndex: s.groupIndex,
        triangleCount: s.triangleCount,
        percentArea: totalModelTris > 0 ? Math.max(1, Math.round((s.triangleCount / totalModelTris) * 100)) : 100,
        materialId:
          idx === 1 && options.accentMaterialId
            ? options.accentMaterialId
            : options.defaultMaterialId,
        locked: false,
        guideColor: ZONE_GUIDE_PALETTE[colorCursor++ % ZONE_GUIDE_PALETTE.length],
      });
    });
  }

  return zones;
}

/**
 * Resolves a Three.js raycaster intersection (mesh + faceIndex) directly to the exact ModelZone id!
 */
export function resolveZoneFromHit(
  mesh: THREE.Mesh,
  faceIndex: number | undefined,
  zones: ModelZone[]
): ModelZone | null {
  const groups = mesh.geometry.groups;
  let hitGroupIndex = 0;

  if (typeof faceIndex === 'number' && groups.length > 0) {
    const triStart = faceIndex * 3;
    const found = groups.find((g) => triStart >= g.start && triStart < g.start + g.count);
    if (found && typeof found.materialIndex === 'number') {
      hitGroupIndex = found.materialIndex;
    }
  }

  const bandMapping = mesh.userData.__bandGroups as { bandIdx: number; groupIndex: number }[] | undefined;
  if (bandMapping && bandMapping.length > 0) {
    const entry = bandMapping.find((b) => b.groupIndex === hitGroupIndex);
    if (entry) {
      return zones.find((z) => z.meshUuid === 'GLOBAL_BAND' && z.groupIndex === entry.bandIdx) || null;
    }
  }

  const semanticMapping = mesh.userData.__semanticGroups as
    | { partIdx: number; groupIndex: number }[]
    | undefined;
  if (semanticMapping && semanticMapping.length > 0) {
    const entry = semanticMapping.find((s) => s.groupIndex === hitGroupIndex);
    if (entry) {
      return zones.find((z) => z.meshUuid === 'GLOBAL_SEMANTIC' && z.groupIndex === entry.partIdx) || null;
    }
  }

  return (
    zones.find((z) => z.meshUuid === mesh.uuid && z.groupIndex === hitGroupIndex) ||
    zones.find((z) => z.meshUuid === mesh.uuid) ||
    null
  );
}

const AI_PATCH_PALETTE: { hex: string; name: string }[] = [
  { hex: '#FF4B4B', name: 'red' },
  { hex: '#3B82F6', name: 'blue' },
  { hex: '#22C55E', name: 'green' },
  { hex: '#FACC15', name: 'yellow' },
  { hex: '#06B6D4', name: 'cyan' },
  { hex: '#D946EF', name: 'magenta' },
  { hex: '#F97316', name: 'orange' },
  { hex: '#A855F7', name: 'purple' },
  { hex: '#84CC16', name: 'lime' },
  { hex: '#EC4899', name: 'pink' },
  { hex: '#14B8A6', name: 'teal' },
  { hex: '#F43F5E', name: 'rose' },
  { hex: '#6366F1', name: 'indigo' },
  { hex: '#EAB308', name: 'gold' },
  { hex: '#38BDF8', name: 'sky' },
  { hex: '#FB7185', name: 'coral' },
  { hex: '#4ADE80', name: 'mint' },
  { hex: '#C084FC', name: 'lavender' },
  { hex: '#FBBF24', name: 'amber' },
  { hex: '#2DD4BF', name: 'aqua' },
];

export type SymmetryMode = 'auto' | 'z' | 'x' | 'both' | 'none';

export interface DetectedSymmetry {
  symX: boolean;
  symZ: boolean;
  center: THREE.Vector3;
  span: THREE.Vector3;
  label: string;
}

export interface PatchMarker {
  pos: THREE.Vector3;
  normal: THREE.Vector3;
}

export interface SuperPatch {
  id: number;
  mesh: THREE.Mesh;
  faces: FaceData[];
  faceIndices: number[];
  cx: number;
  cy: number;
  box: [number, number, number, number];
  worldCenter: THREE.Vector3;
  markers: PatchMarker[];
  xPct: number;
  yHeightPct: number;
  zPct: number;
  areaPct: number;
  debugColor: string;
  debugColorName: string;
}

export interface SuperPatchDescriptor {
  id: number;
  meshName: string;
  colorName: string;
  cx: number;
  cy: number;
  box: [number, number, number, number];
  xPct: number;
  yHeightPct: number;
  zPct: number;
  areaPct: number;
  mirrored?: boolean;
}

export interface AISemanticPartInput {
  name: string;
  patchIds: number[];
  suggestedMaterial?: string;
}

/**
 * Detects whether a 3D model is geometrically symmetrical across the X (Left↔Right)
 * and/or Z (Front↔Back) planes around its world bounding-box center.
 */
function detectModelSymmetry(
  meshFaces: { mesh: THREE.Mesh; faces: FaceData[] }[],
  worldBox: THREE.Box3,
  mode: SymmetryMode
): DetectedSymmetry {
  const center = worldBox.getCenter(new THREE.Vector3());
  const span = worldBox.getSize(new THREE.Vector3());
  const maxSpan = Math.max(0.0001, span.x, span.y, span.z);

  if (mode === 'none') {
    return { symX: false, symZ: false, center, span, label: 'Off' };
  }
  if (mode === 'x') {
    return { symX: true, symZ: false, center, span, label: 'Left↔Right' };
  }
  if (mode === 'z') {
    return { symX: false, symZ: true, center, span, label: 'Front↔Back' };
  }
  if (mode === 'both') {
    return { symX: true, symZ: true, center, span, label: 'Front↔Back + Left↔Right' };
  }

  // Auto-detect by sampling ~420 world-space face centroids and testing nearest-neighbor mirror error
  const totalFaces = meshFaces.reduce((s, m) => s + m.faces.length, 0);
  const targetSamples = 420;
  const stride = Math.max(1, Math.floor(totalFaces / targetSamples));
  const pts: number[] = [];
  const tmp = new THREE.Vector3();
  let seen = 0;

  for (const { mesh, faces } of meshFaces) {
    for (let i = 0; i < faces.length; i++) {
      if (seen++ % stride !== 0) continue;
      const f = faces[i];
      tmp.set(f.cx, f.cy, f.cz).applyMatrix4(mesh.matrixWorld);
      pts.push(tmp.x - center.x, tmp.y - center.y, tmp.z - center.z);
    }
  }

  const count = pts.length / 3;
  if (count < 16) {
    return { symX: false, symZ: false, center, span, label: 'Off' };
  }

  const checkAxis = (axis: 'x' | 'z'): boolean => {
    const errs = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const px = pts[i * 3];
      const py = pts[i * 3 + 1];
      const pz = pts[i * 3 + 2];
      const rx = axis === 'x' ? -px : px;
      const rz = axis === 'z' ? -pz : pz;
      let bestSq = Infinity;
      for (let j = 0; j < count; j++) {
        const dx = rx - pts[j * 3];
        const dy = py - pts[j * 3 + 1];
        const dz = rz - pts[j * 3 + 2];
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < bestSq) bestSq = dSq;
      }
      errs[i] = Math.sqrt(bestSq) / maxSpan;
    }
    errs.sort();
    const median = errs[Math.floor(count * 0.5)];
    const p75 = errs[Math.floor(count * 0.75)];
    return median < 0.072 && p75 < 0.125;
  };

  const symX = checkAxis('x');
  const symZ = checkAxis('z');
  const label =
    symX && symZ
      ? 'Front↔Back + Left↔Right'
      : symZ
        ? 'Front↔Back'
        : symX
          ? 'Left↔Right'
          : 'Off';

  return { symX, symZ, center, span, label };
}

/**
 * Isotropic mirror-folded 3D K-means clustering: folds world-space centroids & normals into the
 * positive half-space of active symmetry planes AND scales X/Y/Z uniformly by the cluster's
 * maximum spatial extent so thin blades or shafts never split falsely across their thin axis.
 */
function clusterKMeansSymmetric(
  mesh: THREE.Mesh,
  faces: FaceData[],
  k: number,
  sym: DetectedSymmetry,
  subsetIndices?: number[],
  normalWeight = 0.14
): number[][] {
  const indices = subsetIndices ?? Array.from({ length: faces.length }, (_, i) => i);
  const n = indices.length;
  if (n === 0) return [];
  const targetK = Math.max(2, Math.min(k, Math.min(18, n)));
  if (targetK <= 1 || n < 4) return [indices];

  const normalMat = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const tmpP = new THREE.Vector3();
  const tmpN = new THREE.Vector3();

  const rawPos = new Float32Array(n * 3);
  const rawNorm = new Float32Array(n * 3);

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (let i = 0; i < n; i++) {
    const f = faces[indices[i]];
    tmpP.set(f.cx, f.cy, f.cz).applyMatrix4(mesh.matrixWorld);
    tmpN.set(f.nx, f.ny, f.nz).applyMatrix3(normalMat).normalize();

    const relX = tmpP.x - sym.center.x;
    const relY = tmpP.y - sym.center.y;
    const relZ = tmpP.z - sym.center.z;

    const fx = sym.symX ? Math.abs(relX) : relX;
    const fy = relY;
    const fz = sym.symZ ? Math.abs(relZ) : relZ;

    const fnx = sym.symX ? (relX >= 0 ? tmpN.x : -tmpN.x) : tmpN.x;
    const fny = tmpN.y;
    const fnz = sym.symZ ? (relZ >= 0 ? tmpN.z : -tmpN.z) : tmpN.z;

    rawPos[i * 3] = fx;
    rawPos[i * 3 + 1] = fy;
    rawPos[i * 3 + 2] = fz;
    rawNorm[i * 3] = fnx;
    rawNorm[i * 3 + 1] = fny;
    rawNorm[i * 3 + 2] = fnz;

    if (fx < minX) minX = fx;
    if (fy < minY) minY = fy;
    if (fz < minZ) minZ = fz;
    if (fx > maxX) maxX = fx;
    if (fy > maxY) maxY = fy;
    if (fz > maxZ) maxZ = fz;
  }

  // Uniform isotropic divisor preserves true 3D proportions (so wide blades vs tall shafts split cleanly!)
  const uniformSpan = Math.max(0.0001, maxX - minX, maxY - minY, maxZ - minZ);
  const invSpan = 1 / uniformSpan;

  const feats = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    feats[i * 6] = (rawPos[i * 3] - minX) * invSpan;
    feats[i * 6 + 1] = (rawPos[i * 3 + 1] - minY) * invSpan;
    feats[i * 6 + 2] = (rawPos[i * 3 + 2] - minZ) * invSpan;
    feats[i * 6 + 3] = rawNorm[i * 3] * normalWeight;
    feats[i * 6 + 4] = rawNorm[i * 3 + 1] * normalWeight;
    feats[i * 6 + 5] = rawNorm[i * 3 + 2] * normalWeight;
  }

  // Deterministic farthest-point initialization on folded isotropic features
  const centers = new Float32Array(targetK * 6);
  let seedIdx = 0;
  let maxCoord = -Infinity;
  for (let i = 0; i < n; i++) {
    const score = feats[i * 6 + 1] - feats[i * 6]; // top-left corner seed (e.g. axe blade tip)
    if (score > maxCoord) {
      maxCoord = score;
      seedIdx = i;
    }
  }
  for (let d = 0; d < 6; d++) centers[d] = feats[seedIdx * 6 + d];
  const minDist = new Float32Array(n).fill(Infinity);
  const sampleStep = Math.max(1, Math.floor(n / 1400));

  for (let c = 1; c < targetK; c++) {
    const prevBase = (c - 1) * 6;
    let farIdx = Math.floor(((c + 0.5) / targetK) * n);
    let farDist = -1;
    for (let i = 0; i < n; i += sampleStep) {
      const ib = i * 6;
      let d = 0;
      for (let dim = 0; dim < 6; dim++) {
        const diff = feats[ib + dim] - centers[prevBase + dim];
        d += diff * diff;
      }
      if (d < minDist[i]) minDist[i] = d;
      if (minDist[i] > farDist) {
        farDist = minDist[i];
        farIdx = i;
      }
    }
    for (let d = 0; d < 6; d++) centers[c * 6 + d] = feats[farIdx * 6 + d];
  }

  const assign = new Int32Array(n);
  const sums = new Float32Array(targetK * 6);
  const counts = new Int32Array(targetK);

  for (let iter = 0; iter < 12; iter++) {
    sums.fill(0);
    counts.fill(0);
    for (let i = 0; i < n; i++) {
      let best = 0;
      let bestDist = Infinity;
      const base = i * 6;
      for (let c = 0; c < targetK; c++) {
        const cb = c * 6;
        let d = 0;
        for (let dim = 0; dim < 6; dim++) {
          const diff = feats[base + dim] - centers[cb + dim];
          d += diff * diff;
        }
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      assign[i] = best;
      counts[best]++;
      const sb = best * 6;
      for (let dim = 0; dim < 6; dim++) sums[sb + dim] += feats[base + dim];
    }
    for (let c = 0; c < targetK; c++) {
      if (counts[c] > 0) {
        const inv = 1 / counts[c];
        for (let dim = 0; dim < 6; dim++) centers[c * 6 + dim] = sums[c * 6 + dim] * inv;
      }
    }
  }

  const clusters: number[][] = Array.from({ length: targetK }, () => []);
  for (let i = 0; i < n; i++) {
    clusters[assign[i]].push(indices[i]);
  }
  return clusters.filter((c) => c.length > 0);
}

/**
 * Merges mirror-twin clusters produced by sharp-edge flood fill (e.g., front bevel and back bevel
 * of the same symmetric blade) into a single unified super-patch so AI labels both sides identically.
 */
function mergeSymmetricClusters(
  mesh: THREE.Mesh,
  faces: FaceData[],
  clusters: number[][],
  sym: DetectedSymmetry
): number[][] {
  if ((!sym.symX && !sym.symZ) || clusters.length <= 1) return clusters;

  const maxSpan = Math.max(0.0001, sym.span.x, sym.span.y, sym.span.z);
  const distThreshSq = Math.pow(maxSpan * 0.145, 2);
  const tmp = new THREE.Vector3();

  const centroids = clusters.map((cl) => {
    let sx = 0, sy = 0, sz = 0;
    const step = Math.max(1, Math.floor(cl.length / 80));
    let cnt = 0;
    for (let i = 0; i < cl.length; i += step) {
      const f = faces[cl[i]];
      tmp.set(f.cx, f.cy, f.cz).applyMatrix4(mesh.matrixWorld);
      sx += tmp.x - sym.center.x;
      sy += tmp.y - sym.center.y;
      sz += tmp.z - sym.center.z;
      cnt++;
    }
    const inv = 1 / Math.max(1, cnt);
    return [sx * inv, sy * inv, sz * inv] as [number, number, number];
  });

  const parent = clusters.map((_, i) => i);
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const mirrorTests: [number, number][] = [];
  if (sym.symZ) mirrorTests.push([1, -1]);
  if (sym.symX) mirrorTests.push([-1, 1]);
  if (sym.symX && sym.symZ) mirrorTests.push([-1, -1]);

  for (let i = 0; i < clusters.length; i++) {
    const ci = centroids[i];
    const lenI = clusters[i].length;
    for (let j = i + 1; j < clusters.length; j++) {
      const lenJ = clusters[j].length;
      const ratio = lenI / Math.max(1, lenJ);
      if (ratio < 0.25 || ratio > 4.0) continue;
      const cj = centroids[j];
      for (const [mx, mz] of mirrorTests) {
        const dx = ci[0] * mx - cj[0];
        const dy = ci[1] - cj[1];
        const dz = ci[2] * mz - cj[2];
        if (dx * dx + dy * dy + dz * dz <= distThreshSq) {
          union(i, j);
          break;
        }
      }
    }
  }

  const merged = new Map<number, number[]>();
  for (let i = 0; i < clusters.length; i++) {
    const r = find(i);
    let bucket = merged.get(r);
    if (!bucket) {
      bucket = [];
      merged.set(r, bucket);
    }
    const cl = clusters[i];
    for (let k = 0; k < cl.length; k++) bucket.push(cl[k]);
  }

  return Array.from(merged.values()).sort((a, b) => b.length - a.length);
}

/**
 * Over-segments a 3D model into ~12-20 crisp edge-aware 3D super-patches with mirror-symmetry
 * pairing, directional camera-facing markers, and distinct debug colors so a 4-view turnaround
 * sheet maps both Front & Back cleanly and symmetrically.
 */
export function prepareSuperPatchesForAI(
  root: THREE.Object3D,
  camera: THREE.Camera,
  symmetryMode: SymmetryMode = 'auto'
): { patches: SuperPatch[]; descriptors: SuperPatchDescriptor[]; symmetry: DetectedSymmetry } {
  root.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);

  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      backupMeshGeometry(m);
      meshes.push(m);
    }
  });

  restoreOriginalGeometry(root);

  const worldBox = new THREE.Box3().setFromObject(root);
  const minX = worldBox.min.x;
  const spanX = Math.max(0.0001, worldBox.max.x - minX);
  const minY = worldBox.min.y;
  const spanY = Math.max(0.0001, worldBox.max.y - minY);
  const minZ = worldBox.min.z;
  const spanZ = Math.max(0.0001, worldBox.max.z - minZ);

  const meshFaces = meshes.map((mesh) => {
    const indices = ensureIndexed(mesh.geometry);
    const faces = extractFaces(mesh.geometry, indices);
    return { mesh, faces };
  });

  const symmetry = detectModelSymmetry(meshFaces, worldBox, symmetryMode);
  const hasSymmetry = symmetry.symX || symmetry.symZ;

  const totalTris = meshFaces.reduce((s, item) => s + item.faces.length, 0) || 1;
  const maxWorldSpan = Math.max(0.0001, spanX, spanY, spanZ);

  const patches: SuperPatch[] = [];
  const tmpV = new THREE.Vector3();
  const tmpN = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  camera.getWorldDirection(camDir).negate(); // points from scene toward active camera

  // Keep up to 28 meshes ordered by triangle count so hero meshes are always processed first
  const orderedMeshFaces =
    meshFaces.length > 28
      ? [...meshFaces].sort((a, b) => b.faces.length - a.faces.length).slice(0, 28)
      : [...meshFaces].sort((a, b) => b.faces.length - a.faces.length);

  const measureClusterExtentRatio = (mesh: THREE.Mesh, faces: FaceData[], cl: number[]): number => {
    let bx0 = Infinity, by0 = Infinity, bz0 = Infinity;
    let bx1 = -Infinity, by1 = -Infinity, bz1 = -Infinity;
    const st = Math.max(1, Math.floor(cl.length / 80));
    for (let i = 0; i < cl.length; i += st) {
      const f = faces[cl[i]];
      tmpV.set(f.cx, f.cy, f.cz).applyMatrix4(mesh.matrixWorld);
      if (tmpV.x < bx0) bx0 = tmpV.x;
      if (tmpV.y < by0) by0 = tmpV.y;
      if (tmpV.z < bz0) bz0 = tmpV.z;
      if (tmpV.x > bx1) bx1 = tmpV.x;
      if (tmpV.y > by1) by1 = tmpV.y;
      if (tmpV.z > bz1) bz1 = tmpV.z;
    }
    return Math.max(bx1 - bx0, by1 - by0, bz1 - bz0) / maxWorldSpan;
  };

  /**
   * Detects a clear geometric "neck" / profile width jump along a mesh's longest axis
   * (e.g. a narrow wooden handle shaft flaring suddenly into a wide axe head at ~90°).
   * Returns 2 clean half-clusters if a strong transition (>1.7x width jump) exists, else null.
   */
  const splitByCrossSectionNeck = (
    mesh: THREE.Mesh,
    faces: FaceData[],
    cl: number[]
  ): [number[], number[]] | null => {
    if (cl.length < 48) return null;
    let bx0 = Infinity, by0 = Infinity, bz0 = Infinity;
    let bx1 = -Infinity, by1 = -Infinity, bz1 = -Infinity;
    const worldPts = new Float32Array(cl.length * 3);
    for (let i = 0; i < cl.length; i++) {
      const f = faces[cl[i]];
      tmpV.set(f.cx, f.cy, f.cz).applyMatrix4(mesh.matrixWorld);
      worldPts[i * 3] = tmpV.x;
      worldPts[i * 3 + 1] = tmpV.y;
      worldPts[i * 3 + 2] = tmpV.z;
      if (tmpV.x < bx0) bx0 = tmpV.x;
      if (tmpV.y < by0) by0 = tmpV.y;
      if (tmpV.z < bz0) bz0 = tmpV.z;
      if (tmpV.x > bx1) bx1 = tmpV.x;
      if (tmpV.y > by1) by1 = tmpV.y;
      if (tmpV.z > bz1) bz1 = tmpV.z;
    }
    const sx = bx1 - bx0;
    const sy = by1 - by0;
    const sz = bz1 - bz0;
    // Choose longest axis (axis 1 = Y for upright tools/axes, axis 0 = X for horizontal tools)
    const axis = sy >= sx && sy >= sz ? 1 : sx >= sz ? 0 : 2;
    const axisMin = axis === 0 ? bx0 : axis === 1 ? by0 : bz0;
    const axisSpan = axis === 0 ? sx : axis === 1 ? sy : sz;
    if (axisSpan < maxWorldSpan * 0.42) return null;

    const BINS = 28;
    const pMinA = new Float32Array(BINS).fill(Infinity);
    const pMaxA = new Float32Array(BINS).fill(-Infinity);
    const pMinB = new Float32Array(BINS).fill(Infinity);
    const pMaxB = new Float32Array(BINS).fill(-Infinity);
    const binCnt = new Int32Array(BINS);

    const a1 = axis === 0 ? 1 : 0;
    const a2 = axis === 2 ? 1 : 2;

    for (let i = 0; i < cl.length; i++) {
      const coord = worldPts[i * 3 + axis];
      const b = Math.max(0, Math.min(BINS - 1, Math.floor(((coord - axisMin) / axisSpan) * BINS)));
      const v1 = worldPts[i * 3 + a1];
      const v2 = worldPts[i * 3 + a2];
      if (v1 < pMinA[b]) pMinA[b] = v1;
      if (v1 > pMaxA[b]) pMaxA[b] = v1;
      if (v2 < pMinB[b]) pMinB[b] = v2;
      if (v2 > pMaxB[b]) pMaxB[b] = v2;
      binCnt[b]++;
    }

    const widths = new Float32Array(BINS);
    for (let b = 0; b < BINS; b++) {
      if (binCnt[b] > 0) {
        widths[b] = Math.hypot(pMaxA[b] - pMinA[b], pMaxB[b] - pMinB[b]);
      }
    }

    // Find the strongest sustained narrow->wide or wide->narrow jump in the middle 20%..82% band
    let bestBin = -1;
    let bestScore = 0;
    for (let b = 5; b <= BINS - 6; b++) {
      let lowSum = 0, lowN = 0;
      let highSum = 0, highN = 0;
      for (let k = Math.max(1, b - 4); k < b; k++) {
        if (binCnt[k] > 0) { lowSum += widths[k]; lowN++; }
      }
      for (let k = b; k < Math.min(BINS - 1, b + 5); k++) {
        if (binCnt[k] > 0) { highSum += widths[k]; highN++; }
      }
      if (lowN < 2 || highN < 2) continue;
      const wLow = lowSum / lowN;
      const wHigh = highSum / highN;
      const ratio = Math.max(wLow, wHigh) / Math.max(0.0001, Math.min(wLow, wHigh));
      if (ratio >= 1.72 && ratio > bestScore) {
        bestScore = ratio;
        bestBin = b;
      }
    }

    if (bestBin < 0) return null;

    const cutCoord = axisMin + (bestBin / BINS) * axisSpan;
    const partA: number[] = [];
    const partB: number[] = [];
    for (let i = 0; i < cl.length; i++) {
      if (worldPts[i * 3 + axis] >= cutCoord) partA.push(cl[i]);
      else partB.push(cl[i]);
    }
    if (partA.length < 16 || partB.length < 16) return null;
    return [partA, partB];
  };

  // Reserve a strict, readable total patch budget (<= 22 patches max) so AI NEVER hits the 64-patch error
  // and every single numbered badge on the 6-view turnaround sheet is crisp & accurately labelled!
  const MAX_TOTAL_PATCHES = 22;
  const minorMeshCount = orderedMeshFaces.filter((mf) => {
    const ext = measureClusterExtentRatio(
      mf.mesh,
      mf.faces,
      Array.from({ length: mf.faces.length }, (_, i) => i)
    );
    return !(mf.faces.length >= 60 && (ext >= 0.42 || mf.faces.length / totalTris >= 0.24));
  }).length;
  const heroBudgetTotal = Math.max(4, Math.min(12, MAX_TOTAL_PATCHES - Math.min(12, minorMeshCount)));

  interface RawMeshClusters {
    mesh: THREE.Mesh;
    faces: FaceData[];
    clusters: number[][];
  }
  const perMeshClusters: RawMeshClusters[] = [];

  for (const { mesh, faces } of orderedMeshFaces) {
    if (faces.length === 0) continue;

    const allFaceIdx = Array.from({ length: faces.length }, (_, i) => i);
    const meshExtentRatio = measureClusterExtentRatio(mesh, faces, allFaceIdx);
    const meshTriShare = faces.length / totalTris;
    const isHeroMergedMesh =
      faces.length >= 60 && (meshExtentRatio >= 0.42 || meshTriShare >= 0.24);

    let clusters: number[][];
    if (orderedMeshFaces.length >= 4 && !isHeroMergedMesh) {
      // Compact trim/detail mesh (collar, rivet, pommel, wrap strip) — keep cleanly as 1 patch
      clusters = [allFaceIdx];
    } else {
      // Hero / merged mesh (e.g. combined Axe Head + Wooden Handle Shaft):
      // 1) First check for a clean 90° cross-section neck jump (blade flare vs narrow shaft!)
      const neckSplit = splitByCrossSectionNeck(mesh, faces, allFaceIdx);
      const localK = Math.max(
        2,
        Math.min(isHeroMergedMesh ? Math.min(7, heroBudgetTotal) : 12, Math.round(Math.max(4, meshTriShare * 10)))
      );

      if (neckSplit) {
        // Neck cleanly separated Head from Handle! Subdivide each half gently so blade & socket stay clear without shattering facets
        const refined: number[][] = [];
        for (const half of neckSplit) {
          const halfExt = measureClusterExtentRatio(mesh, faces, half);
          const halfShare = half.length / totalTris;
          if (half.length >= 60 && (halfExt > 0.42 || halfShare > 0.28)) {
            const subK = Math.min(3, Math.max(2, Math.round(halfExt * 4.5)));
            refined.push(...clusterKMeansSymmetric(mesh, faces, subK, symmetry, half, 0.1));
          } else {
            refined.push(half);
          }
        }
        clusters = refined;
      } else {
        // 2) Concave-aware hard-edge flood fill: keeps curved low-poly blades fused up to 74° convex,
        //    while cutting cleanly at inward 34° concave junctions!
        const adj = buildAdjacencyByPosition(mesh.geometry, faces);
        const preLimit = hasSymmetry ? Math.min(16, localK * 2) : localK;
        let sharpClusters = floodFillClusters(
          faces,
          adj,
          Math.cos(THREE.MathUtils.degToRad(74)),
          preLimit,
          Math.cos(THREE.MathUtils.degToRad(34))
        );
        if (hasSymmetry) {
          sharpClusters = mergeSymmetricClusters(mesh, faces, sharpClusters, symmetry);
        }

        // Only split clusters that still span > 45% of the model (e.g. smooth uncreased head + handle)
        const refined: number[][] = [];
        for (const cl of sharpClusters) {
          const clExtent = measureClusterExtentRatio(mesh, faces, cl);
          const clShare = cl.length / totalTris;
          if (cl.length >= 60 && (clExtent > 0.45 || clShare > 0.34)) {
            const subK = Math.max(2, Math.min(4, Math.round(clExtent * 5.2)));
            refined.push(...clusterKMeansSymmetric(mesh, faces, subK, symmetry, cl, 0.1));
          } else {
            refined.push(cl);
          }
        }

        // Cap per-mesh clusters cleanly by folding tiny shards into nearest cluster on the same mesh
        if (refined.length > localK) {
          refined.sort((a, b) => b.length - a.length);
          const kept = refined.slice(0, localK);
          const keptCenters = kept.map((cl) => computeClusterCentroid(cl, faces));
          for (let i = localK; i < refined.length; i++) {
            const mc = computeClusterCentroid(refined[i], faces);
            let best = 0, bestD = Infinity;
            for (let k = 0; k < keptCenters.length; k++) {
              const d =
                (mc[0] - keptCenters[k][0]) ** 2 +
                (mc[1] - keptCenters[k][1]) ** 2 +
                (mc[2] - keptCenters[k][2]) ** 2;
              if (d < bestD) { bestD = d; best = k; }
            }
            kept[best].push(...refined[i]);
          }
          clusters = kept;
        } else {
          clusters =
            refined.length >= 2
              ? refined
              : clusterKMeansSymmetric(mesh, faces, localK, symmetry, undefined, 0.1);
        }
      }
    }

    perMeshClusters.push({ mesh, faces, clusters });
  }

  // Final guard: if total patches across all meshes still exceeds MAX_TOTAL_PATCHES, trim excess sub-clusters
  // inside multi-cluster meshes cleanly (never dropping triangles!)
  let totalPatchCount = perMeshClusters.reduce((s, r) => s + r.clusters.length, 0);
  while (totalPatchCount > MAX_TOTAL_PATCHES) {
    let widest: RawMeshClusters | null = null;
    for (const rec of perMeshClusters) {
      if (rec.clusters.length > 2 && (!widest || rec.clusters.length > widest.clusters.length)) {
        widest = rec;
      }
    }
    if (!widest) break;
    widest.clusters.sort((a, b) => b.length - a.length);
    const smallest = widest.clusters.pop()!;
    const sc = computeClusterCentroid(smallest, widest.faces);
    let best = 0, bestD = Infinity;
    for (let k = 0; k < widest.clusters.length; k++) {
      const kc = computeClusterCentroid(widest.clusters[k], widest.faces);
      const d = (sc[0] - kc[0]) ** 2 + (sc[1] - kc[1]) ** 2 + (sc[2] - kc[2]) ** 2;
      if (d < bestD) { bestD = d; best = k; }
    }
    widest.clusters[best].push(...smallest);
    totalPatchCount--;
  }

  for (const { mesh, faces, clusters } of perMeshClusters) {
    const normalMat = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);

    for (const cl of clusters) {
      if (cl.length === 0) continue;
      let minPx = 1000, maxPx = 0, minPy = 1000, maxPy = 0;
      let sumPx = 0, sumPy = 0, camFacingSamples = 0;
      let allSumPx = 0, allSumPy = 0;
      let sumWx = 0, sumWy = 0, sumWz = 0;
      let sumNx = 0, sumNy = 0, sumNz = 0;

      // Directional surface marker buckets: +Z (front), -Z (back), +X (right), -X (left), +Y (top), -Y (bottom)
      const dirBuckets = Array.from({ length: 6 }, () => ({
        px: 0,
        py: 0,
        pz: 0,
        nx: 0,
        ny: 0,
        nz: 0,
        cnt: 0,
      }));

      const step = Math.max(1, Math.floor(cl.length / 120));
      let samples = 0;

      for (let i = 0; i < cl.length; i += step) {
        const f = faces[cl[i]];
        tmpV.set(f.cx, f.cy, f.cz).applyMatrix4(mesh.matrixWorld);
        tmpN.set(f.nx, f.ny, f.nz).applyMatrix3(normalMat).normalize();

        const wx = tmpV.x;
        const wy = tmpV.y;
        const wz = tmpV.z;
        sumWx += wx;
        sumWy += wy;
        sumWz += wz;
        sumNx += tmpN.x;
        sumNy += tmpN.y;
        sumNz += tmpN.z;

        // Assign to dominant cardinal normal bucket for crisp surface-anchored markers per view
        const ax = Math.abs(tmpN.x);
        const ay = Math.abs(tmpN.y);
        const az = Math.abs(tmpN.z);
        let bIdx = 0;
        if (az >= ax && az >= ay) bIdx = tmpN.z >= 0 ? 0 : 1;
        else if (ax >= ay) bIdx = tmpN.x >= 0 ? 2 : 3;
        else bIdx = tmpN.y >= 0 ? 4 : 5;

        const b = dirBuckets[bIdx];
        b.px += wx;
        b.py += wy;
        b.pz += wz;
        b.nx += tmpN.x;
        b.ny += tmpN.y;
        b.nz += tmpN.z;
        b.cnt++;

        tmpV.project(camera);
        const px = Math.max(0, Math.min(1000, (tmpV.x * 0.5 + 0.5) * 1000));
        const py = Math.max(0, Math.min(1000, (-tmpV.y * 0.5 + 0.5) * 1000));
        allSumPx += px;
        allSumPy += py;

        if (tmpN.dot(camDir) > 0.05) {
          if (px < minPx) minPx = px;
          if (px > maxPx) maxPx = px;
          if (py < minPy) minPy = py;
          if (py > maxPy) maxPy = py;
          sumPx += px;
          sumPy += py;
          camFacingSamples++;
        }
        samples++;
      }

      const inv = 1 / Math.max(1, samples);
      const avgX = sumWx * inv;
      const avgY = sumWy * inv;
      const avgZ = sumWz * inv;
      const avgNormal = new THREE.Vector3(sumNx, sumNy, sumNz);
      if (avgNormal.lengthSq() < 1e-6) avgNormal.set(0, 1, 0);
      else avgNormal.normalize();

      const markers: PatchMarker[] = [];
      const minBucketCnt = Math.max(1, Math.floor(samples * 0.06));
      for (const b of dirBuckets) {
        if (b.cnt < minBucketCnt) continue;
        const binv = 1 / b.cnt;
        const nVec = new THREE.Vector3(b.nx, b.ny, b.nz);
        if (nVec.lengthSq() < 1e-6) continue;
        nVec.normalize();
        markers.push({
          pos: new THREE.Vector3(b.px * binv, b.py * binv, b.pz * binv),
          normal: nVec,
        });
      }
      if (markers.length === 0) {
        markers.push({
          pos: new THREE.Vector3(avgX, avgY, avgZ),
          normal: avgNormal,
        });
      }

      const finalCx = camFacingSamples > 0 ? sumPx / camFacingSamples : allSumPx * inv;
      const finalCy = camFacingSamples > 0 ? sumPy / camFacingSamples : allSumPy * inv;
      if (camFacingSamples === 0) {
        minPx = Math.max(0, finalCx - 30);
        maxPx = Math.min(1000, finalCx + 30);
        minPy = Math.max(0, finalCy - 30);
        maxPy = Math.min(1000, finalCy + 30);
      }

      const xPct = Math.max(0, Math.min(100, Math.round(((avgX - minX) / spanX) * 100)));
      const yHeightPct = Math.max(0, Math.min(100, Math.round(((avgY - minY) / spanY) * 100)));
      const zPct = Math.max(0, Math.min(100, Math.round(((avgZ - minZ) / spanZ) * 100)));
      const paletteEntry = AI_PATCH_PALETTE[patches.length % AI_PATCH_PALETTE.length];

      patches.push({
        id: patches.length,
        mesh,
        faces,
        faceIndices: cl,
        cx: Math.round(finalCx),
        cy: Math.round(finalCy),
        box: [Math.round(minPy), Math.round(minPx), Math.round(maxPy), Math.round(maxPx)],
        worldCenter: new THREE.Vector3(avgX, avgY, avgZ),
        markers,
        xPct,
        yHeightPct,
        zPct,
        areaPct: Math.max(1, Math.round((cl.length / totalTris) * 100)),
        debugColor: paletteEntry.hex,
        debugColorName: paletteEntry.name,
      });
    }
  }

  const descriptors: SuperPatchDescriptor[] = patches.map((p) => ({
    id: p.id,
    meshName: p.mesh.name || '',
    colorName: p.debugColorName,
    cx: p.cx,
    cy: p.cy,
    box: p.box,
    xPct: p.xPct,
    yHeightPct: p.yHeightPct,
    zPct: p.zPct,
    areaPct: p.areaPct,
    mirrored: hasSymmetry ? true : undefined,
  }));

  return { patches, descriptors, symmetry };
}

/**
 * Temporarily paints every 3D super-patch in its unique high-contrast debug color directly on
 * the 3D geometry so all 4 angles of the AI turnaround sheet show 3D-consistent part boundaries.
 * Returns a cleanup callback that restores previous materials immediately after snapshot capture.
 */
export function paintSuperPatchesTemporarily(patches: SuperPatch[]): () => void {
  const byMesh = new Map<THREE.Mesh, SuperPatch[]>();
  for (const p of patches) {
    let list = byMesh.get(p.mesh);
    if (!list) {
      list = [];
      byMesh.set(p.mesh, list);
    }
    list.push(p);
  }

  const savedMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const createdMaterials: THREE.Material[] = [];

  for (const [mesh, meshPatches] of byMesh.entries()) {
    savedMaterials.set(mesh, mesh.material);
    const clusters = meshPatches.map((p) => p.faceIndices);
    applyClustersToGeometry(mesh.geometry, meshPatches[0].faces, clusters);
    const matArray = meshPatches.map((p) => {
      const m = new THREE.MeshLambertMaterial({
        color: new THREE.Color(p.debugColor),
        emissive: new THREE.Color(p.debugColor),
        emissiveIntensity: 0.24,
      });
      createdMaterials.push(m);
      return m;
    });
    mesh.material = matArray.length === 1 ? matArray[0] : matArray;
  }

  return () => {
    for (const [mesh, origMat] of savedMaterials.entries()) {
      mesh.material = origMat;
    }
    createdMaterials.forEach((m) => m.dispose());
  };
}

/**
 * Applies AI semantic grouping (e.g., "Axe Head", "Wooden Handle", "Pommel") directly back onto
 * the 3D meshes' geometry.groups, guaranteeing 100% triangle coverage with zero gaps.
 */
export function applyAISegregationToModel(
  root: THREE.Object3D,
  patches: SuperPatch[],
  aiParts: AISemanticPartInput[],
  defaultMaterialId: string,
  accentMaterialId?: string,
  symmetry?: DetectedSymmetry
): ModelZone[] {
  const validParts = aiParts
    .filter((p) => p && typeof p.name === 'string' && Array.isArray(p.patchIds) && p.patchIds.length > 0)
    .slice(0, 8);

  if (validParts.length === 0) {
    throw new Error('AI returned no valid semantic parts.');
  }

  // Assign every patch to a semantic part index
  const patchToPart = new Map<number, number>();
  validParts.forEach((part, partIdx) => {
    for (const rawId of part.patchIds) {
      const pid = Number(rawId);
      if (Number.isInteger(pid) && pid >= 0 && pid < patches.length && !patchToPart.has(pid)) {
        patchToPart.set(pid, partIdx);
      }
    }
  });

  // Compute 3D world centroid of each assigned part to absorb any unassigned patch accurately in 3D
  const partCenters = validParts.map((_, partIdx) => {
    const acc = new THREE.Vector3();
    let cnt = 0;
    for (const p of patches) {
      if (patchToPart.get(p.id) === partIdx) {
        acc.add(p.worldCenter);
        cnt++;
      }
    }
    return cnt > 0 ? acc.multiplyScalar(1 / cnt) : new THREE.Vector3();
  });

  for (const p of patches) {
    if (patchToPart.has(p.id)) continue;
    let bestPart = 0;
    let bestD = Infinity;
    for (let i = 0; i < partCenters.length; i++) {
      const d = p.worldCenter.distanceToSquared(partCenters[i]);
      if (d < bestD) {
        bestD = d;
        bestPart = i;
      }
    }
    patchToPart.set(p.id, bestPart);
  }

  // Enforce mirror-twin consistency across separate meshes when symmetry is active
  // (e.g. if a multi-mesh model had separate Front/Back or Left/Right meshes)
  if (symmetry && (symmetry.symX || symmetry.symZ) && patches.length > 1) {
    const maxSpan = Math.max(0.0001, symmetry.span.x, symmetry.span.y, symmetry.span.z);
    const threshSq = Math.pow(maxSpan * 0.16, 2);
    const mirrorTests: [number, number][] = [];
    if (symmetry.symZ) mirrorTests.push([1, -1]);
    if (symmetry.symX) mirrorTests.push([-1, 1]);
    if (symmetry.symX && symmetry.symZ) mirrorTests.push([-1, -1]);

    for (let i = 0; i < patches.length; i++) {
      const pi = patches[i];
      const rix = pi.worldCenter.x - symmetry.center.x;
      const riy = pi.worldCenter.y - symmetry.center.y;
      const riz = pi.worldCenter.z - symmetry.center.z;

      for (let j = i + 1; j < patches.length; j++) {
        const pj = patches[j];
        const ratio = pi.faceIndices.length / Math.max(1, pj.faceIndices.length);
        if (ratio < 0.3 || ratio > 3.3) continue;

        const rjx = pj.worldCenter.x - symmetry.center.x;
        const rjy = pj.worldCenter.y - symmetry.center.y;
        const rjz = pj.worldCenter.z - symmetry.center.z;

        let isMirrorTwin = false;
        for (const [mx, mz] of mirrorTests) {
          const dx = rix * mx - rjx;
          const dy = riy - rjy;
          const dz = riz * mz - rjz;
          if (dx * dx + dy * dy + dz * dz <= threshSq) {
            isMirrorTwin = true;
            break;
          }
        }
        if (!isMirrorTwin) continue;

        const partI = patchToPart.get(pi.id);
        const partJ = patchToPart.get(pj.id);
        if (partI !== undefined && partJ !== undefined && partI !== partJ) {
          // Prefer the front (+Z) or right (+X) patch so the cleanly mapped front side commits to the back
          const scoreI = (symmetry.symZ ? riz : 0) * 1.2 + (symmetry.symX ? rix : 0);
          const scoreJ = (symmetry.symZ ? rjz : 0) * 1.2 + (symmetry.symX ? rjx : 0);
          if (scoreI >= scoreJ) {
            patchToPart.set(pj.id, partI);
          } else {
            patchToPart.set(pi.id, partJ);
          }
        }
      }
    }
  }

  // Group triangles per mesh per semantic partIdx
  const meshPartFaces = new Map<THREE.Mesh, { faces: FaceData[]; byPart: Map<number, number[]> }>();
  const partTriCounts = new Array<number>(validParts.length).fill(0);
  let totalTris = 0;

  for (const p of patches) {
    const partIdx = patchToPart.get(p.id) ?? 0;
    let rec = meshPartFaces.get(p.mesh);
    if (!rec) {
      rec = { faces: p.faces, byPart: new Map() };
      meshPartFaces.set(p.mesh, rec);
    }
    let list = rec.byPart.get(partIdx);
    if (!list) {
      list = [];
      rec.byPart.set(partIdx, list);
    }
    for (let i = 0; i < p.faceIndices.length; i++) {
      list.push(p.faceIndices[i]);
    }
    partTriCounts[partIdx] += p.faceIndices.length;
    totalTris += p.faceIndices.length;
  }

  for (const [mesh, rec] of meshPartFaces.entries()) {
    const clusters: number[][] = [];
    const mapping: { partIdx: number; groupIndex: number }[] = [];
    for (let partIdx = 0; partIdx < validParts.length; partIdx++) {
      const list = rec.byPart.get(partIdx);
      if (list && list.length > 0) {
        mapping.push({ partIdx, groupIndex: clusters.length });
        clusters.push(list);
      }
    }
    applyClustersToGeometry(mesh.geometry, rec.faces, clusters);
    delete mesh.userData.__bandGroups;
    mesh.userData.__semanticGroups = mapping;
  }

  const zones: ModelZone[] = [];
  validParts.forEach((part, partIdx) => {
    const tris = partTriCounts[partIdx];
    if (tris === 0) return;
    zones.push({
      id: `zone_ai_${partIdx}`,
      name: part.name.trim().slice(0, 32) || `Part ${partIdx + 1}`,
      meshUuid: 'GLOBAL_SEMANTIC',
      meshName: 'AI Semantic Part',
      groupIndex: partIdx,
      triangleCount: tris,
      percentArea: totalTris > 0 ? Math.max(1, Math.round((tris / totalTris) * 100)) : 0,
      materialId: partIdx === 1 && accentMaterialId ? accentMaterialId : defaultMaterialId,
      locked: false,
      guideColor: ZONE_GUIDE_PALETTE[partIdx % ZONE_GUIDE_PALETTE.length],
    });
  });

  // Keep root fresh
  root.updateMatrixWorld(true);

  // Per-triangle 3D spatial-hash symmetry commit: ensures opposite-side faces match 100%
  // even when front & back triangulation differs slightly
  if (symmetry && (symmetry.symZ || symmetry.symX) && zones.length >= 2) {
    let mirroredZones = zones;
    if (symmetry.symZ) {
      mirroredZones = mirrorZonesAcrossPlane(root, mirroredZones, 'front-to-back');
    }
    if (symmetry.symX) {
      mirroredZones = mirrorZonesAcrossPlane(root, mirroredZones, 'right-to-left');
    }
    return mirroredZones;
  }

  return zones;
}

export interface FluxTurnaroundView {
  qx: number;
  qy: number;
  dir: THREE.Vector3;
  viewProj: THREE.Matrix4;
}

/**
 * Samples a 2x2 multi-view FLUX Kontext color-mask sheet (FRONT, BACK, RIGHT, LEFT)
 * by projecting each 3D patch's camera-facing surface markers into every view where
 * that patch faces the camera, giving full 360° coverage from a SINGLE FLUX call.
 */
export async function groupPatchesFromMultiViewFluxMask(
  patches: SuperPatch[],
  maskImageDataUrl: string,
  views: FluxTurnaroundView[],
  invModelRot: THREE.Matrix4
): Promise<AISemanticPartInput[]> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode FLUX 4-view segmentation mask image.'));
    el.src = maskImageDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || 896;
  canvas.height = img.naturalHeight || 896;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable for FLUX mask sampling.');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);

  const palette: { name: string; rgb: [number, number, number] }[] = [
    { name: 'Primary Part', rgb: [240, 35, 35] },
    { name: 'Secondary Part', rgb: [35, 65, 240] },
    { name: 'Accent Part', rgb: [35, 220, 65] },
    { name: 'Highlight Part', rgb: [245, 230, 35] },
    { name: 'Detail Part', rgb: [35, 225, 235] },
    { name: 'Trim Part', rgb: [225, 45, 220] },
  ];

  const invNormMat = new THREE.Matrix3().getNormalMatrix(invModelRot);
  const tmpPos = new THREE.Vector3();
  const tmpNorm = new THREE.Vector3();
  const tmpClip = new THREE.Vector3();
  const buckets = new Map<number, number[]>();

  for (const p of patches) {
    const votes = new Float32Array(palette.length);
    const markers =
      p.markers && p.markers.length > 0
        ? p.markers
        : [{ pos: p.worldCenter, normal: new THREE.Vector3(0, 1, 0) }];

    for (const v of views) {
      for (const m of markers) {
        tmpNorm.copy(m.normal).applyMatrix3(invNormMat).normalize();
        const facing = tmpNorm.dot(v.dir);
        if (facing <= 0.1) continue;

        tmpPos.copy(m.pos).applyMatrix4(invModelRot);
        tmpClip.copy(tmpPos).applyMatrix4(v.viewProj);
        if (tmpClip.z < -1 || tmpClip.z > 1) continue;

        const uLocal = tmpClip.x * 0.5 + 0.5;
        const vLocal = -tmpClip.y * 0.5 + 0.5;
        if (uLocal < 0.02 || uLocal > 0.98 || vLocal < 0.02 || vLocal > 0.98) continue;

        const cxPx = Math.round((v.qx + uLocal * 0.5) * width);
        const cyPx = Math.round((v.qy + vLocal * 0.5) * height);

        // 5-tap micro-stencil around projected marker for noise immunity
        const offsets: [number, number][] = [
          [0, 0],
          [-3, 0],
          [3, 0],
          [0, -3],
          [0, 3],
        ];
        for (const [ox, oy] of offsets) {
          const px = Math.max(0, Math.min(width - 1, cxPx + ox));
          const py = Math.max(0, Math.min(height - 1, cyPx + oy));
          const idx = (py * width + px) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          if (r + g + b < 45) continue;

          let best = 0;
          let bestDist = Infinity;
          for (let k = 0; k < palette.length; k++) {
            const dr = r - palette[k].rgb[0];
            const dg = g - palette[k].rgb[1];
            const db = b - palette[k].rgb[2];
            const d = dr * dr + dg * dg + db * db;
            if (d < bestDist) {
              bestDist = d;
              best = k;
            }
          }
          votes[best] += facing;
        }
      }
    }

    let winBucket = 0;
    let maxVotes = -1;
    for (let k = 0; k < votes.length; k++) {
      if (votes[k] > maxVotes) {
        maxVotes = votes[k];
        winBucket = k;
      }
    }

    let list = buckets.get(winBucket);
    if (!list) {
      list = [];
      buckets.set(winBucket, list);
    }
    list.push(p.id);
  }

  return Array.from(buckets.entries())
    .sort((a, b) => b[1].length - a[1].length)
    .map(([bIdx, patchIds], idx) => ({
      name: palette[bIdx]?.name || `FLUX Part ${idx + 1}`,
      patchIds,
    }));
}

/**
 * Samples a FLUX Kontext color-mask image at every 3D super-patch's projected screen coordinates
 * and groups matching patches into clean 3D semantic parts.
 */
export async function groupPatchesFromFluxMask(
  patches: SuperPatch[],
  maskImageDataUrl: string
): Promise<AISemanticPartInput[]> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode FLUX segmentation mask image.'));
    el.src = maskImageDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || 512;
  canvas.height = img.naturalHeight || 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable for FLUX mask sampling.');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);

  // Reference palette buckets matching the FLUX mask prompt
  const palette: { name: string; rgb: [number, number, number] }[] = [
    { name: 'Primary Part', rgb: [240, 35, 35] },
    { name: 'Secondary Part', rgb: [35, 65, 240] },
    { name: 'Accent Part', rgb: [35, 220, 65] },
    { name: 'Highlight Part', rgb: [245, 230, 35] },
    { name: 'Detail Part', rgb: [35, 225, 235] },
    { name: 'Trim Part', rgb: [225, 45, 220] },
  ];

  const buckets = new Map<number, number[]>();

  for (const p of patches) {
    const [ymin, xmin, ymax, xmax] = p.box;
    const sampleCoords: [number, number][] = [
      [p.cx, p.cy],
      [(p.cx + xmin) * 0.5, (p.cy + ymin) * 0.5],
      [(p.cx + xmax) * 0.5, (p.cy + ymax) * 0.5],
      [(p.cx + xmin) * 0.5, (p.cy + ymax) * 0.5],
      [(p.cx + xmax) * 0.5, (p.cy + ymin) * 0.5],
    ];

    const votes = new Int32Array(palette.length);
    for (const [nx, ny] of sampleCoords) {
      const px = Math.max(0, Math.min(width - 1, Math.round((nx / 1000) * width)));
      const py = Math.max(0, Math.min(height - 1, Math.round((ny / 1000) * height)));
      const idx = (py * width + px) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      // Skip pure black background pixels
      if (r + g + b < 45) continue;

      let best = 0;
      let bestDist = Infinity;
      for (let k = 0; k < palette.length; k++) {
        const dr = r - palette[k].rgb[0];
        const dg = g - palette[k].rgb[1];
        const db = b - palette[k].rgb[2];
        const d = dr * dr + dg * dg + db * db;
        if (d < bestDist) {
          bestDist = d;
          best = k;
        }
      }
      votes[best]++;
    }

    let winBucket = 0;
    let maxVotes = -1;
    for (let k = 0; k < votes.length; k++) {
      if (votes[k] > maxVotes) {
        maxVotes = votes[k];
        winBucket = k;
      }
    }

    let list = buckets.get(winBucket);
    if (!list) {
      list = [];
      buckets.set(winBucket, list);
    }
    list.push(p.id);
  }

  return Array.from(buckets.entries())
    .sort((a, b) => b[1].length - a[1].length)
    .map(([bIdx, patchIds], idx) => ({
      name: palette[bIdx]?.name || `FLUX Part ${idx + 1}`,
      patchIds,
    }));
}

/**
 * Curated soft studio pastel palette used whenever Mesh/Face Select Mode is active,
 * giving clear visual separation across every part without harsh neon saturation.
 */
export const SELECT_PASTEL_PALETTE: string[] = [
  '#F7B2BD', // Blush Rose
  '#A8D8EA', // Powder Sky
  '#B8E0C8', // Mint Sage
  '#F9DEC9', // Peach Cream
  '#D4C1EC', // Soft Lavender
  '#F6E2A8', // Buttercream
  '#BCE3DF', // Seafoam Mist
  '#F4C2D7', // Petal Pink
  '#C5D5F5', // Periwinkle
  '#DCE8B8', // Pistachio
  '#F2C6B4', // Apricot
  '#D8D2F2', // Wisteria
];

export function getPastelColorForIndex(index: number): string {
  const safe = ((index % SELECT_PASTEL_PALETTE.length) + SELECT_PASTEL_PALETTE.length) % SELECT_PASTEL_PALETTE.length;
  return SELECT_PASTEL_PALETTE[safe];
}

interface MeshTopologyCache {
  indexCount: number;
  groupCount: number;
  faces: FaceData[];
  adj: number[][];
}

function getMeshTopology(mesh: THREE.Mesh): MeshTopologyCache {
  const geo = mesh.geometry;
  const idxAttr = geo.index;
  const posAttr = geo.attributes.position;
  const indexCount = idxAttr ? idxAttr.count : posAttr ? posAttr.count : 0;
  const groupCount = geo.groups.length;
  const cached = geo.userData.__topoCache as MeshTopologyCache | undefined;

  if (cached && cached.indexCount === indexCount && cached.groupCount === groupCount) {
    return cached;
  }

  const indices = ensureIndexed(geo);
  const faces = extractFaces(geo, indices);
  const adj = buildAdjacencyByPosition(geo, faces);
  const entry: MeshTopologyCache = {
    indexCount: geo.index ? geo.index.count : indices.length,
    groupCount: geo.groups.length,
    faces,
    adj,
  };
  geo.userData.__topoCache = entry;
  return entry;
}

/**
 * Flood-fills connected coplanar/smooth-neighbor faces starting from a clicked triangle so users
 * can select flat planes or clean bevel faces in a single click during Face Select mode.
 */
export function collectCoplanarFaces(
  mesh: THREE.Mesh,
  startFaceIndex: number,
  angleDeg = 20,
  maxFaces = 2400
): number[] {
  const { faces, adj } = getMeshTopology(mesh);
  if (startFaceIndex < 0 || startFaceIndex >= faces.length) return [];

  const cosThresh = Math.cos(THREE.MathUtils.degToRad(angleDeg));
  const seed = faces[startFaceIndex];
  const visited = new Uint8Array(faces.length);
  const result: number[] = [];
  const queue: number[] = [startFaceIndex];
  visited[startFaceIndex] = 1;

  while (queue.length > 0 && result.length < maxFaces) {
    const curr = queue.shift()!;
    result.push(curr);
    const cf = faces[curr];
    const neighbors = adj[curr];
    for (let k = 0; k < neighbors.length; k++) {
      const nb = neighbors[k];
      if (visited[nb]) continue;
      const nf = faces[nb];
      const dotLocal = cf.nx * nf.nx + cf.ny * nf.ny + cf.nz * nf.nz;
      const dotSeed = seed.nx * nf.nx + seed.ny * nf.ny + seed.nz * nf.nz;
      if (dotLocal >= cosThresh && dotSeed >= Math.cos(THREE.MathUtils.degToRad(angleDeg * 1.45))) {
        visited[nb] = 1;
        queue.push(nb);
      }
    }
  }
  return result;
}

/**
 * Expands the current face selection by 1 ring of edge-adjacent triangles across all meshes.
 */
export function growFaceSelection(
  root: THREE.Object3D,
  selectedFaces: Record<string, number[]>
): Record<string, number[]> {
  const next: Record<string, number[]> = {};
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const current = selectedFaces[mesh.uuid];
    if (!current || current.length === 0) return;
    const { adj } = getMeshTopology(mesh);
    const set = new Set<number>(current);
    for (const fi of current) {
      const neighbors = adj[fi];
      if (!neighbors) continue;
      for (let k = 0; k < neighbors.length; k++) {
        set.add(neighbors[k]);
      }
    }
    next[mesh.uuid] = Array.from(set).sort((a, b) => a - b);
  });
  return next;
}

/**
 * Resolves the current ModelZone index (0..zones.length-1) for every triangle of a mesh,
 * regardless of whether the model was previously split by parts, surfaces, height bands, or AI.
 */
function resolvePerFaceZoneIndices(
  mesh: THREE.Mesh,
  faceCount: number,
  zones: ModelZone[]
): Int32Array {
  const out = new Int32Array(faceCount).fill(0);
  const groups = mesh.geometry.groups;
  const bandGroups = mesh.userData.__bandGroups as
    | { bandIdx: number; groupIndex: number }[]
    | undefined;
  const semanticGroups = mesh.userData.__semanticGroups as
    | { partIdx: number; groupIndex: number }[]
    | undefined;

  const findZoneIndexForMatIdx = (matIdx: number): number => {
    let zi = -1;
    if (bandGroups && bandGroups.length > 0) {
      const entry = bandGroups.find((b) => b.groupIndex === matIdx);
      if (entry) {
        zi = zones.findIndex(
          (z) => z.meshUuid === 'GLOBAL_BAND' && z.groupIndex === entry.bandIdx
        );
      }
    } else if (semanticGroups && semanticGroups.length > 0) {
      const entry = semanticGroups.find((s) => s.groupIndex === matIdx);
      if (entry) {
        zi = zones.findIndex(
          (z) => z.meshUuid === 'GLOBAL_SEMANTIC' && z.groupIndex === entry.partIdx
        );
      }
    } else {
      zi = zones.findIndex((z) => z.meshUuid === mesh.uuid && z.groupIndex === matIdx);
    }
    if (zi < 0) {
      zi = zones.findIndex((z) => z.meshUuid === mesh.uuid);
    }
    return Math.max(0, zi);
  };

  if (groups.length > 0) {
    for (let gi = 0; gi < groups.length; gi++) {
      const g = groups[gi];
      const matIdx = g.materialIndex ?? gi;
      const zi = findZoneIndexForMatIdx(matIdx);
      const startFace = Math.floor(g.start / 3);
      const endFace = Math.min(faceCount, Math.floor((g.start + g.count) / 3));
      for (let f = startFace; f < endFace; f++) {
        out[f] = zi;
      }
    }
  } else {
    const zi = findZoneIndexForMatIdx(0);
    out.fill(zi);
  }
  return out;
}

/**
 * Rebuilds every mesh's geometry.groups into unified GLOBAL_SEMANTIC zone slots from a per-mesh
 * zone-index array, returning clean compacted ModelZone[] with updated triangle counts.
 */
export function commitPerMeshZoneMaps(
  root: THREE.Object3D,
  meshMaps: { mesh: THREE.Mesh; faces: FaceData[]; faceZone: Int32Array }[],
  workingZones: ModelZone[]
): ModelZone[] {
  const triCounts = new Array<number>(workingZones.length).fill(0);
  let totalTris = 0;

  for (const { faceZone } of meshMaps) {
    for (let i = 0; i < faceZone.length; i++) {
      const zi = faceZone[i];
      if (zi >= 0 && zi < triCounts.length) {
        triCounts[zi]++;
        totalTris++;
      }
    }
  }

  // Compact out empty zones
  const oldToNew = new Map<number, number>();
  const finalZones: ModelZone[] = [];
  for (let zi = 0; zi < workingZones.length; zi++) {
    if (triCounts[zi] <= 0) continue;
    const newIdx = finalZones.length;
    oldToNew.set(zi, newIdx);
    const z = workingZones[zi];
    finalZones.push({
      ...z,
      meshUuid: 'GLOBAL_SEMANTIC',
      groupIndex: newIdx,
      triangleCount: triCounts[zi],
      percentArea: totalTris > 0 ? Math.max(1, Math.round((triCounts[zi] / totalTris) * 100)) : 0,
      guideColor: z.guideColor || ZONE_GUIDE_PALETTE[newIdx % ZONE_GUIDE_PALETTE.length],
    });
  }

  for (const { mesh, faces, faceZone } of meshMaps) {
    const byNewIdx = new Map<number, number[]>();
    for (let fi = 0; fi < faceZone.length; fi++) {
      const ni = oldToNew.get(faceZone[fi]) ?? 0;
      let list = byNewIdx.get(ni);
      if (!list) {
        list = [];
        byNewIdx.set(ni, list);
      }
      list.push(fi);
    }

    const clusters: number[][] = [];
    const mapping: { partIdx: number; groupIndex: number }[] = [];
    for (let ni = 0; ni < finalZones.length; ni++) {
      const list = byNewIdx.get(ni);
      if (list && list.length > 0) {
        mapping.push({ partIdx: ni, groupIndex: clusters.length });
        clusters.push(list);
      }
    }

    applyClustersToGeometry(mesh.geometry, faces, clusters);
    delete mesh.geometry.userData.__topoCache;
    delete mesh.userData.__bandGroups;
    mesh.userData.__semanticGroups = mapping;
  }

  root.updateMatrixWorld(true);
  return finalZones;
}

/**
 * Turns user-selected faces across any mesh into a brand-new Area (targetZoneId === '__new__')
 * or reassigns those faces into an existing Area cleanly.
 */
export function applySelectedFacesToZone(
  root: THREE.Object3D,
  selectedFaces: Record<string, number[]>,
  currentZones: ModelZone[],
  targetZoneId: string,
  newAreaName: string,
  defaultMaterialId: string
): { zones: ModelZone[]; activeZoneId: string } {
  const workingZones = currentZones.map((z) => ({ ...z }));
  let targetIdx = workingZones.findIndex((z) => z.id === targetZoneId);
  let createdZoneId = targetZoneId;

  if (targetIdx < 0) {
    createdZoneId = `zone_faces_${Date.now().toString(36)}`;
    targetIdx = workingZones.length;
    workingZones.push({
      id: createdZoneId,
      name: newAreaName.trim() || `Custom Area ${workingZones.length + 1}`,
      meshUuid: 'GLOBAL_SEMANTIC',
      meshName: 'Selected Faces',
      groupIndex: targetIdx,
      triangleCount: 0,
      percentArea: 0,
      materialId: defaultMaterialId,
      locked: false,
      guideColor: SELECT_PASTEL_PALETTE[targetIdx % SELECT_PASTEL_PALETTE.length],
    });
  }

  const meshMaps: { mesh: THREE.Mesh; faces: FaceData[]; faceZone: Int32Array }[] = [];
  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    backupMeshGeometry(mesh);
    const indices = ensureIndexed(mesh.geometry);
    const faces = extractFaces(mesh.geometry, indices);
    const faceZone = resolvePerFaceZoneIndices(mesh, faces.length, workingZones);
    const selList = selectedFaces[mesh.uuid];
    if (selList && selList.length > 0) {
      for (const fi of selList) {
        if (fi >= 0 && fi < faceZone.length) {
          faceZone[fi] = targetIdx;
        }
      }
    }
    meshMaps.push({ mesh, faces, faceZone });
  });

  const finalZones = commitPerMeshZoneMaps(root, meshMaps, workingZones);
  const resolvedActive =
    finalZones.find((z) => z.id === createdZoneId)?.id || finalZones[0]?.id || 'all';
  return { zones: finalZones, activeZoneId: resolvedActive };
}

/**
 * Merges 2 or more multi-selected ModelZones into a single unified area cleanly.
 */
export function mergeSelectedZones(
  root: THREE.Object3D,
  currentZones: ModelZone[],
  selectedZoneIds: string[]
): { zones: ModelZone[]; mergedZoneId: string } {
  if (selectedZoneIds.length < 2) {
    return { zones: currentZones, mergedZoneId: selectedZoneIds[0] || currentZones[0]?.id || 'all' };
  }

  const selSet = new Set(selectedZoneIds);
  const primaryIdx = currentZones.findIndex((z) => selSet.has(z.id));
  if (primaryIdx < 0) {
    return { zones: currentZones, mergedZoneId: currentZones[0]?.id || 'all' };
  }

  const primaryZone = currentZones[primaryIdx];
  const mergeIdxSet = new Set<number>();
  currentZones.forEach((z, idx) => {
    if (selSet.has(z.id)) mergeIdxSet.add(idx);
  });

  const workingZones = currentZones.map((z) => ({ ...z }));
  const meshMaps: { mesh: THREE.Mesh; faces: FaceData[]; faceZone: Int32Array }[] = [];

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    backupMeshGeometry(mesh);
    const indices = ensureIndexed(mesh.geometry);
    const faces = extractFaces(mesh.geometry, indices);
    const faceZone = resolvePerFaceZoneIndices(mesh, faces.length, workingZones);
    for (let i = 0; i < faceZone.length; i++) {
      if (mergeIdxSet.has(faceZone[i])) {
        faceZone[i] = primaryIdx;
      }
    }
    meshMaps.push({ mesh, faces, faceZone });
  });

  const finalZones = commitPerMeshZoneMaps(root, meshMaps, workingZones);
  const resolvedId =
    finalZones.find((z) => z.id === primaryZone.id)?.id || finalZones[0]?.id || 'all';
  return { zones: finalZones, mergedZoneId: resolvedId };
}

export type MirrorSideMode =
  | 'camera-to-back'
  | 'front-to-back'
  | 'back-to-front'
  | 'right-to-left'
  | 'left-to-right';

/**
 * 100% Free Client-Side 3D Mirror Workaround (0 AI calls):
 * Copies part/zone labels per-triangle from the clean/visible half of a 3D model
 * across a reflection plane onto the hidden opposite half using a fast O(N) 3D spatial hash grid.
 */
export function mirrorZonesAcrossPlane(
  root: THREE.Object3D,
  currentZones: ModelZone[],
  mode: MirrorSideMode,
  camera?: THREE.Camera
): ModelZone[] {
  if (currentZones.length < 2) return currentZones;
  root.updateMatrixWorld(true);

  const worldBox = new THREE.Box3().setFromObject(root);
  if (worldBox.isEmpty()) return currentZones;

  const center = worldBox.getCenter(new THREE.Vector3());
  const span = worldBox.getSize(new THREE.Vector3());
  const maxSpan = Math.max(0.0001, span.x, span.y, span.z);

  // Unit normal N pointing toward the SOURCE (clean) side of the mirror plane through `center`
  const planeN = new THREE.Vector3(0, 0, 1);
  if (mode === 'front-to-back') {
    planeN.set(0, 0, 1);
  } else if (mode === 'back-to-front') {
    planeN.set(0, 0, -1);
  } else if (mode === 'right-to-left') {
    planeN.set(1, 0, 0);
  } else if (mode === 'left-to-right') {
    planeN.set(-1, 0, 0);
  } else if (mode === 'camera-to-back' && camera) {
    // Point from model center toward the user's current camera (flattened horizontally for clean front↔back reflection)
    planeN.subVectors(camera.position, center);
    planeN.y = 0;
    if (planeN.lengthSq() < 1e-5) {
      planeN.set(0, 0, 1);
    } else {
      planeN.normalize();
    }
  }

  const workingZones = currentZones.map((z) => ({ ...z }));
  const meshMaps: { mesh: THREE.Mesh; faces: FaceData[]; faceZone: Int32Array }[] = [];

  interface SourceSample {
    x: number;
    y: number;
    z: number;
    nx: number;
    ny: number;
    nz: number;
    zi: number;
  }

  const cellSize = Math.max(0.015, maxSpan / 18);
  const invCell = 1 / cellSize;
  const grid = new Map<string, SourceSample[]>();
  const coarseSamples: SourceSample[] = [];

  const cellKey = (cx: number, cy: number, cz: number) => `${cx},${cy},${cz}`;
  const tmpP = new THREE.Vector3();
  const tmpN = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();
  const seamMargin = -maxSpan * 0.015;

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    backupMeshGeometry(mesh);
    const indices = ensureIndexed(mesh.geometry);
    const faces = extractFaces(mesh.geometry, indices);
    const faceZone = resolvePerFaceZoneIndices(mesh, faces.length, workingZones);
    meshMaps.push({ mesh, faces, faceZone });

    normalMat.getNormalMatrix(mesh.matrixWorld);
    const coarseStride = Math.max(1, Math.floor(faces.length / 400));

    for (let i = 0; i < faces.length; i++) {
      const f = faces[i];
      tmpP.set(f.cx, f.cy, f.cz).applyMatrix4(mesh.matrixWorld);
      const rx = tmpP.x - center.x;
      const ry = tmpP.y - center.y;
      const rz = tmpP.z - center.z;
      const side = rx * planeN.x + ry * planeN.y + rz * planeN.z;
      if (side < seamMargin) continue;

      tmpN.set(f.nx, f.ny, f.nz).applyMatrix3(normalMat).normalize();
      const sample: SourceSample = {
        x: rx,
        y: ry,
        z: rz,
        nx: tmpN.x,
        ny: tmpN.y,
        nz: tmpN.z,
        zi: faceZone[i],
      };

      const gx = Math.floor(rx * invCell);
      const gy = Math.floor(ry * invCell);
      const gz = Math.floor(rz * invCell);
      const key = cellKey(gx, gy, gz);
      let bucket = grid.get(key);
      if (!bucket) {
        bucket = [];
        grid.set(key, bucket);
      }
      if (bucket.length < 48) {
        bucket.push(sample);
      }
      if (i % coarseStride === 0) {
        coarseSamples.push(sample);
      }
    }
  });

  if (coarseSamples.length === 0) return currentZones;

  // Reflect every triangle on the opposite half across the mirror plane and copy nearest source zone
  for (const { mesh, faces, faceZone } of meshMaps) {
    normalMat.getNormalMatrix(mesh.matrixWorld);

    for (let i = 0; i < faces.length; i++) {
      const f = faces[i];
      tmpP.set(f.cx, f.cy, f.cz).applyMatrix4(mesh.matrixWorld);
      const rx = tmpP.x - center.x;
      const ry = tmpP.y - center.y;
      const rz = tmpP.z - center.z;
      const side = rx * planeN.x + ry * planeN.y + rz * planeN.z;
      if (side >= 0) continue; // already on the source side

      // Mirror point R = P - 2*(P·N)*N
      const twoSide = 2 * side;
      const mx = rx - twoSide * planeN.x;
      const my = ry - twoSide * planeN.y;
      const mz = rz - twoSide * planeN.z;

      tmpN.set(f.nx, f.ny, f.nz).applyMatrix3(normalMat).normalize();
      const twoN = 2 * (tmpN.x * planeN.x + tmpN.y * planeN.y + tmpN.z * planeN.z);
      const mnx = tmpN.x - twoN * planeN.x;
      const mny = tmpN.y - twoN * planeN.y;
      const mnz = tmpN.z - twoN * planeN.z;

      const gx = Math.floor(mx * invCell);
      const gy = Math.floor(my * invCell);
      const gz = Math.floor(mz * invCell);

      let bestZi = faceZone[i];
      let bestScore = Infinity;

      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            const bucket = grid.get(cellKey(gx + dx, gy + dy, gz + dz));
            if (!bucket) continue;
            for (let k = 0; k < bucket.length; k++) {
              const s = bucket[k];
              const ddx = mx - s.x;
              const ddy = my - s.y;
              const ddz = mz - s.z;
              const distSq = ddx * ddx + ddy * ddy + ddz * ddz;
              const nDot = mnx * s.nx + mny * s.ny + mnz * s.nz;
              const score = distSq + (1 - nDot) * (cellSize * cellSize * 0.18);
              if (score < bestScore) {
                bestScore = score;
                bestZi = s.zi;
              }
            }
          }
        }
      }

      if (bestScore === Infinity) {
        for (let k = 0; k < coarseSamples.length; k++) {
          const s = coarseSamples[k];
          const ddx = mx - s.x;
          const ddy = my - s.y;
          const ddz = mz - s.z;
          const distSq = ddx * ddx + ddy * ddy + ddz * ddz;
          if (distSq < bestScore) {
            bestScore = distSq;
            bestZi = s.zi;
          }
        }
      }

      faceZone[i] = bestZi;
    }
  }

  return commitPerMeshZoneMaps(root, meshMaps, workingZones);
}

/**
 * 100% Free Local 1-Click Split of a single combined area (e.g. splitting an "Axe Body"
 * into "Axe Body A" + "Axe Body B" along its dominant 3D spatial extent, preserving symmetry).
 */
export function splitZoneBySpatialCut(
  root: THREE.Object3D,
  currentZones: ModelZone[],
  targetZoneId: string,
  defaultMaterialId: string
): { zones: ModelZone[]; newZoneId: string } {
  const targetIdx = currentZones.findIndex((z) => z.id === targetZoneId);
  if (targetIdx < 0) {
    return { zones: currentZones, newZoneId: targetZoneId };
  }

  root.updateMatrixWorld(true);
  const workingZones = currentZones.map((z) => ({ ...z }));
  const sourceZone = workingZones[targetIdx];
  const newZoneId = `zone_cut_${Date.now().toString(36)}`;
  const newZoneIdx = workingZones.length;

  workingZones.push({
    id: newZoneId,
    name: `${sourceZone.name.replace(/ [AB]$/, '')} B`,
    meshUuid: 'GLOBAL_SEMANTIC',
    meshName: 'Split Area',
    groupIndex: newZoneIdx,
    triangleCount: 0,
    percentArea: 0,
    materialId: defaultMaterialId,
    locked: false,
    guideColor: ZONE_GUIDE_PALETTE[newZoneIdx % ZONE_GUIDE_PALETTE.length],
  });

  const meshMaps: { mesh: THREE.Mesh; faces: FaceData[]; faceZone: Int32Array }[] = [];
  const targetFaceRefs: { mapIdx: number; faceIdx: number; wx: number; wy: number; wz: number }[] = [];
  const tmp = new THREE.Vector3();

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    backupMeshGeometry(mesh);
    const indices = ensureIndexed(mesh.geometry);
    const faces = extractFaces(mesh.geometry, indices);
    const faceZone = resolvePerFaceZoneIndices(mesh, faces.length, workingZones);
    const mapIdx = meshMaps.length;
    meshMaps.push({ mesh, faces, faceZone });

    for (let i = 0; i < faces.length; i++) {
      if (faceZone[i] !== targetIdx) continue;
      const f = faces[i];
      tmp.set(f.cx, f.cy, f.cz).applyMatrix4(mesh.matrixWorld);
      targetFaceRefs.push({ mapIdx, faceIdx: i, wx: tmp.x, wy: tmp.y, wz: tmp.z });
      if (tmp.x < minX) minX = tmp.x;
      if (tmp.y < minY) minY = tmp.y;
      if (tmp.z < minZ) minZ = tmp.z;
      if (tmp.x > maxX) maxX = tmp.x;
      if (tmp.y > maxY) maxY = tmp.y;
      if (tmp.z > maxZ) maxZ = tmp.z;
    }
  });

  if (targetFaceRefs.length < 4) {
    return { zones: currentZones, newZoneId: targetZoneId };
  }

  // Run 2-cluster isotropic 3D K-means directly on the target zone's triangles across all meshes
  // so an L-shaped Axe Head + Handle cleanly separates the head mass from the shaft mass!
  const sx = maxX - minX;
  const sy = maxY - minY;
  const sz = maxZ - minZ;

  // Initialize the 2 centroids at opposite extremes along the dominant axis
  let c0x = minX, c0y = maxY, c0z = (minZ + maxZ) * 0.5;
  let c1x = maxX, c1y = minY, c1z = (minZ + maxZ) * 0.5;
  if (sy >= sx && sy >= sz) {
    // Tall object (e.g. axe): top-left vs bottom-right separates blade/head from handle cleanly
    c0x = minX + sx * 0.25;
    c0y = maxY - sy * 0.18;
    c1x = maxX - sx * 0.25;
    c1y = minY + sy * 0.18;
  } else if (sx >= sy && sx >= sz) {
    c0x = minX + sx * 0.2;
    c0y = (minY + maxY) * 0.5;
    c1x = maxX - sx * 0.2;
    c1y = (minY + maxY) * 0.5;
  } else {
    c0x = (minX + maxX) * 0.5;
    c0y = (minY + maxY) * 0.5;
    c0z = minZ + sz * 0.2;
    c1x = (minX + maxX) * 0.5;
    c1y = (minY + maxY) * 0.5;
    c1z = maxZ - sz * 0.2;
  }

  const assign = new Uint8Array(targetFaceRefs.length);
  for (let iter = 0; iter < 10; iter++) {
    let s0x = 0, s0y = 0, s0z = 0, n0 = 0;
    let s1x = 0, s1y = 0, s1z = 0, n1 = 0;
    for (let i = 0; i < targetFaceRefs.length; i++) {
      const r = targetFaceRefs[i];
      const d0 = (r.wx - c0x) ** 2 + (r.wy - c0y) ** 2 + (r.wz - c0z) ** 2;
      const d1 = (r.wx - c1x) ** 2 + (r.wy - c1y) ** 2 + (r.wz - c1z) ** 2;
      if (d0 <= d1) {
        assign[i] = 0;
        s0x += r.wx; s0y += r.wy; s0z += r.wz; n0++;
      } else {
        assign[i] = 1;
        s1x += r.wx; s1y += r.wy; s1z += r.wz; n1++;
      }
    }
    if (n0 > 0) { c0x = s0x / n0; c0y = s0y / n0; c0z = s0z / n0; }
    if (n1 > 0) { c1x = s1x / n1; c1y = s1y / n1; c1z = s1z / n1; }
  }

  for (let i = 0; i < targetFaceRefs.length; i++) {
    if (assign[i] === 1) {
      const ref = targetFaceRefs[i];
      meshMaps[ref.mapIdx].faceZone[ref.faceIdx] = newZoneIdx;
    }
  }

  const finalZones = commitPerMeshZoneMaps(root, meshMaps, workingZones);
  const resolved = finalZones.find((z) => z.id === newZoneId)?.id || finalZones[0]?.id || 'all';
  return { zones: finalZones, newZoneId: resolved };
}

export type SliceAxis = 'x' | 'y' | 'z';

/**
 * Interactive 3D Plane Slicer (100% local, zero AI calls):
 * Slices either the active area (e.g. separating an Axe Head above a collar from its Handle below)
 * or the whole model cleanly along an exact world-space cutting plane!
 */
export function sliceZoneWithPlane(
  root: THREE.Object3D,
  currentZones: ModelZone[],
  options: {
    axis: SliceAxis;
    normalizedPos: number; // 0.05..0.95 across model bounding box
    scope: 'active' | 'all';
    activeZoneId: string;
    defaultMaterialId: string;
  }
): { zones: ModelZone[]; newZoneId: string } {
  root.updateMatrixWorld(true);
  const worldBox = new THREE.Box3().setFromObject(root);
  if (worldBox.isEmpty()) {
    return { zones: currentZones, newZoneId: options.activeZoneId };
  }

  const t = Math.max(0.02, Math.min(0.98, options.normalizedPos));
  const cutCoord =
    options.axis === 'x'
      ? THREE.MathUtils.lerp(worldBox.min.x, worldBox.max.x, t)
      : options.axis === 'y'
        ? THREE.MathUtils.lerp(worldBox.min.y, worldBox.max.y, t)
        : THREE.MathUtils.lerp(worldBox.min.z, worldBox.max.z, t);

  const workingZones = currentZones.map((z) => ({ ...z }));
  const targetIdx =
    options.scope === 'active' && options.activeZoneId !== 'all'
      ? workingZones.findIndex((z) => z.id === options.activeZoneId)
      : -1;

  const baseName =
    targetIdx >= 0
      ? workingZones[targetIdx].name.replace(/\s*\((Upper|Lower|Left|Right|Front|Back)\)$/i, '')
      : 'Model';

  const sideBLabel =
    options.axis === 'y' ? 'Lower' : options.axis === 'x' ? 'Left' : 'Back';

  const newZoneId = `zone_slice_${Date.now().toString(36)}`;
  const newZoneIdx = workingZones.length;

  workingZones.push({
    id: newZoneId,
    name: `${baseName} (${sideBLabel})`,
    meshUuid: 'GLOBAL_SEMANTIC',
    meshName: 'Plane Cut',
    groupIndex: newZoneIdx,
    triangleCount: 0,
    percentArea: 0,
    materialId: options.defaultMaterialId,
    locked: false,
    guideColor: ZONE_GUIDE_PALETTE[newZoneIdx % ZONE_GUIDE_PALETTE.length],
  });

  const meshMaps: { mesh: THREE.Mesh; faces: FaceData[]; faceZone: Int32Array }[] = [];
  const tmp = new THREE.Vector3();
  let movedCount = 0;

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    backupMeshGeometry(mesh);
    const indices = ensureIndexed(mesh.geometry);
    const faces = extractFaces(mesh.geometry, indices);
    const faceZone = resolvePerFaceZoneIndices(mesh, faces.length, workingZones);

    for (let i = 0; i < faces.length; i++) {
      if (targetIdx >= 0 && faceZone[i] !== targetIdx) continue;
      const f = faces[i];
      tmp.set(f.cx, f.cy, f.cz).applyMatrix4(mesh.matrixWorld);
      const val = options.axis === 'x' ? tmp.x : options.axis === 'y' ? tmp.y : tmp.z;
      if (val < cutCoord) {
        faceZone[i] = newZoneIdx;
        movedCount++;
      }
    }
    meshMaps.push({ mesh, faces, faceZone });
  });

  if (movedCount === 0) {
    return { zones: currentZones, newZoneId: options.activeZoneId };
  }

  const finalZones = commitPerMeshZoneMaps(root, meshMaps, workingZones);
  const resolved = finalZones.find((z) => z.id === newZoneId)?.id || finalZones[0]?.id || 'all';
  return { zones: finalZones, newZoneId: resolved };
}






