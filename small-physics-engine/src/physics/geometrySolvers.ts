import * as THREE from 'three';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  DiagnosticCheckItem,
  MaterialDensityPreset,
  PhysicsDiagnosticsReport,
} from '../types/workbench';

export const MATERIAL_DENSITIES: Record<MaterialDensityPreset, { label: string; kgPerM3: number }> = {
  steel: { label: 'Forged Steel', kgPerM3: 7850 },
  oak: { label: 'Seasoned Oak', kgPerM3: 680 },
  limestone: { label: 'Limestone', kgPerM3: 2400 },
  polymer: { label: 'Polymer / Resin', kgPerM3: 1150 },
};

export interface ExtractedMeshData {
  positions: Float32Array; // flat non-indexed triangle soup [x,y,z, ...] in root local space
  triangleCount: number;
  vertexCount: number;
  meshCount: number;
  hasNegativeScale: boolean;
  hasNonUniformScale: boolean;
}

/**
 * Extracts world-aligned (relative to root) triangle soup from any Three.js Object3D hierarchy.
 */
export function extractMeshData(root: THREE.Object3D): ExtractedMeshData {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();
  const v = new THREE.Vector3();

  const chunks: number[] = [];
  let totalVertices = 0;
  let meshCount = 0;
  let hasNegativeScale = false;
  let hasNonUniformScale = false;

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry || obj.userData.isHelper) return;
    const geom = obj.geometry as THREE.BufferGeometry;
    const pos = geom.attributes.position;
    if (!pos) return;

    meshCount++;
    totalVertices += pos.count;

    const sx = obj.scale.x;
    const sy = obj.scale.y;
    const sz = obj.scale.z;
    if (sx < 0 || sy < 0 || sz < 0) hasNegativeScale = true;
    if (Math.abs(sx - sy) > 0.02 || Math.abs(sy - sz) > 0.02) hasNonUniformScale = true;

    relMatrix.multiplyMatrices(rootInv, obj.matrixWorld);
    const index = geom.index;
    // A skinned mesh is drawn where its bones put it, which can be far from (and scaled against) its raw vertices
    const skinned = (obj as THREE.SkinnedMesh).isSkinnedMesh ? (obj as THREE.SkinnedMesh) : null;
    skinned?.skeleton.update();
    const local = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      if (skinned) skinned.getVertexPosition(i, v);
      else v.fromBufferAttribute(pos, i);
      v.applyMatrix4(relMatrix).toArray(local, i * 3);
    }

    if (index) {
      for (let i = 0; i < index.count; i += 3) {
        for (let k = 0; k < 3; k++) {
          const idx = index.getX(i + k);
          chunks.push(local[idx * 3], local[idx * 3 + 1], local[idx * 3 + 2]);
        }
      }
    } else {
      for (let i = 0; i < pos.count; i += 3) {
        if (i + 2 >= pos.count) break;
        for (let k = 0; k < 3; k++) {
          const idx = i + k;
          chunks.push(local[idx * 3], local[idx * 3 + 1], local[idx * 3 + 2]);
        }
      }
    }
  });

  const positions = new Float32Array(chunks);
  return {
    positions,
    triangleCount: Math.floor(positions.length / 9),
    vertexCount: totalVertices,
    meshCount,
    hasNegativeScale,
    hasNonUniformScale,
  };
}

interface HullFace {
  v: [number, number, number];
  normal: THREE.Vector3;
  d: number;
}

/**
 * Quickhull that stops at a vertex budget: it always adds the point sticking out furthest, so the budget goes where it
 * matters. Returns null for flat input.
 */
function buildHull(pts: THREE.Vector3[], maxVertices: number, scale: number): HullFace[] | null {
  const mean = new THREE.Vector3();
  pts.forEach((p) => mean.add(p));
  mean.multiplyScalar(1 / pts.length);
  const best = (score: (p: THREE.Vector3) => number) => {
    let top = -1;
    let idx = 0;
    pts.forEach((p, i) => {
      const v = score(p);
      if (v > top) {
        top = v;
        idx = i;
      }
    });
    return { idx, top };
  };
  const a = pts[best((p) => p.distanceToSquared(mean)).idx];
  const b = pts[best((p) => p.distanceToSquared(a)).idx];
  const ab = new THREE.Vector3().subVectors(b, a);
  const t = new THREE.Vector3();
  const c = pts[best((p) => t.subVectors(p, a).cross(ab).lengthSq()).idx];
  const n0 = new THREE.Vector3().crossVectors(ab, new THREE.Vector3().subVectors(c, a)).normalize();
  const far = best((p) => Math.abs(t.subVectors(p, a).dot(n0)));
  if (far.top < scale * 1e-3) return null;
  const start = [a, b, c, pts[far.idx]].map((p) => pts.indexOf(p));
  const inside = new THREE.Vector3();
  start.forEach((i) => inside.add(pts[i]));
  inside.multiplyScalar(0.25);

  const face = (i: number, j: number, k: number): HullFace => {
    const normal = new THREE.Vector3()
      .crossVectors(
        new THREE.Vector3().subVectors(pts[j], pts[i]),
        new THREE.Vector3().subVectors(pts[k], pts[i])
      )
      .normalize();
    if (normal.dot(t.subVectors(inside, pts[i])) > 0) {
      normal.negate();
      return { v: [i, k, j], normal, d: normal.dot(pts[i]) };
    }
    return { v: [i, j, k], normal, d: normal.dot(pts[i]) };
  };
  const [p0, p1, p2, p3] = start;
  let faces = [face(p0, p1, p2), face(p0, p1, p3), face(p1, p2, p3), face(p2, p0, p3)];

  const eps = scale * 1e-5;
  for (let count = 4; count < maxVertices; count++) {
    let out = scale * 1e-3;
    let next = -1;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      let d = -Infinity;
      for (const f of faces) d = Math.max(d, f.normal.dot(p) - f.d);
      if (d > out) {
        out = d;
        next = i;
      }
    }
    if (next < 0) break;
    const edges = new Map<string, [number, number]>();
    const kept: HullFace[] = [];
    for (const f of faces) {
      if (f.normal.dot(pts[next]) - f.d <= eps) {
        kept.push(f);
        continue;
      }
      for (let e = 0; e < 3; e++) {
        const u = f.v[e];
        const w = f.v[(e + 1) % 3];
        if (!edges.delete(`${w}_${u}`)) edges.set(`${u}_${w}`, [u, w]);
      }
    }
    edges.forEach(([u, w]) => {
      const f = face(u, w, next);
      if (f.normal.lengthSq() > 0.5) kept.push(f);
    });
    faces = kept;
  }
  return faces;
}

/**
 * Convex hull within a vertex budget that contains every vertex of the model: a collider the mesh pokes through lets
 * objects sink into it.
 */
export function computeConvexHullGeometry(
  positions: Float32Array,
  maxVertices: number
): { geometry: THREE.BufferGeometry; volume: number; triangleCount: number } {
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  for (let i = 0; i < positions.length; i += 3) box.expandByPoint(p.fromArray(positions, i));
  const boxHull = () => {
    const size = box.isEmpty() ? new THREE.Vector3(0.6, 0.6, 0.6) : box.getSize(new THREE.Vector3());
    const thin = Math.max(size.x, size.y, size.z, 1e-4) * 0.02;
    size.max(new THREE.Vector3(thin, thin, thin));
    const geometry = new THREE.BoxGeometry(size.x, size.y, size.z).toNonIndexed();
    if (!box.isEmpty()) geometry.translate(...box.getCenter(new THREE.Vector3()).toArray());
    return { geometry, volume: size.x * size.y * size.z, triangleCount: 12 };
  };
  if (positions.length < 12) return boxHull();

  const size = box.getSize(new THREE.Vector3());
  const scale = Math.max(size.x, size.y, size.z, 1e-6);
  const unique = new Map<string, THREE.Vector3>();
  const cell = scale / 400;
  const step = Math.max(1, Math.floor(positions.length / 3 / 40000)) * 3;
  for (let i = 0; i < positions.length; i += step) {
    const key = `${Math.round(positions[i] / cell)}_${Math.round(positions[i + 1] / cell)}_${Math.round(positions[i + 2] / cell)}`;
    if (!unique.has(key)) unique.set(key, new THREE.Vector3().fromArray(positions, i));
  }
  // Only points that are furthest in some direction can be hull corners
  let pts = [...unique.values()];
  if (pts.length > 700) {
    const corners = new Set<THREE.Vector3>();
    const dir = new THREE.Vector3();
    for (let i = 0; i < 420; i++) {
      const y = 1 - (2 * (i + 0.5)) / 420;
      const r = Math.sqrt(1 - y * y);
      const a = i * 2.399963;
      dir.set(Math.cos(a) * r, y, Math.sin(a) * r);
      let top = -Infinity;
      let hit = pts[0];
      for (const q of pts) {
        const d = q.dot(dir);
        if (d > top) {
          top = d;
          hit = q;
        }
      }
      corners.add(hit);
    }
    pts = [...corners];
  }
  if (pts.length < 4) return boxHull();

  let faces = buildHull(pts, Math.max(4, maxVertices), scale);
  if (!faces) return boxHull();

  // Move the corners out until nothing pokes through the faces the budget could not afford
  for (let pass = 0; pass < 6; pass++) {
    const gap = new Float32Array(faces.length);
    for (let i = 0; i < positions.length; i += 3) {
      p.fromArray(positions, i);
      for (let f = 0; f < faces.length; f++) {
        const d = faces[f].normal.dot(p) - faces[f].d;
        if (d > gap[f]) gap[f] = d;
      }
    }
    if (Math.max(...gap) < scale * 1e-4) break;
    const push = new Map<number, { dir: THREE.Vector3; planes: [THREE.Vector3, number][] }>();
    faces.forEach((f, i) => {
      for (const v of f.v) {
        const e = push.get(v) ?? { dir: new THREE.Vector3(), planes: [] };
        e.dir.add(f.normal);
        e.planes.push([f.normal, gap[i]]);
        push.set(v, e);
      }
    });
    const moved: THREE.Vector3[] = [];
    push.forEach(({ dir, planes }, v) => {
      dir.normalize();
      let far = 0;
      for (const [n, g] of planes) far = Math.max(far, g / Math.max(n.dot(dir), 0.35));
      moved.push(pts[v].clone().addScaledVector(dir, far * 1.02));
    });
    const next = buildHull(moved, moved.length, scale);
    if (!next) break;
    pts = moved;
    faces = next;
  }

  const out = new Float32Array(faces.length * 9);
  let volume = 0;
  const cross = new THREE.Vector3();
  faces.forEach((f, i) => {
    f.v.forEach((v, k) => pts[v].toArray(out, i * 9 + k * 3));
    volume += pts[f.v[0]].dot(cross.crossVectors(pts[f.v[1]], pts[f.v[2]])) / 6;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(out, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return { geometry, volume: Math.abs(volume), triangleCount: faces.length };
}

export interface BoxColliderDesc {
  center: THREE.Vector3;
  size: THREE.Vector3;
}

/**
 * Spatial longest-axis BSP/V-HACD-style compound box decomposition.
 */
export function computeCompoundBoxes(
  positions: Float32Array,
  targetCount: number
): { boxes: BoxColliderDesc[]; totalVolume: number } {
  const points: THREE.Vector3[] = [];
  const step = Math.max(1, Math.floor(positions.length / 3 / 60000));
  for (let i = 0; i < positions.length; i += 3 * step) {
    points.push(new THREE.Vector3(positions[i], positions[i + 1], positions[i + 2]));
  }
  if (points.length === 0) {
    return {
      boxes: [{ center: new THREE.Vector3(0, 0.5, 0), size: new THREE.Vector3(0.5, 0.5, 0.5) }],
      totalVolume: 0.125,
    };
  }

  interface Cluster {
    pts: THREE.Vector3[];
    box: THREE.Box3;
    vol: number;
  }

  const makeCluster = (pts: THREE.Vector3[]): Cluster => {
    const b = new THREE.Box3();
    for (let i = 0; i < pts.length; i++) b.expandByPoint(pts[i]);
    const s = b.getSize(new THREE.Vector3());
    return { pts, box: b, vol: Math.max(s.x, 0.02) * Math.max(s.y, 0.02) * Math.max(s.z, 0.02) };
  };

  const clusters: Cluster[] = [makeCluster(points)];
  const clampedTarget = Math.max(1, Math.min(16, targetCount));

  while (clusters.length < clampedTarget) {
    // Pick largest-volume cluster that has enough points to split
    clusters.sort((a, b) => b.vol - a.vol);
    const idx = clusters.findIndex((c) => c.pts.length >= 6);
    if (idx === -1) break;
    const c = clusters.splice(idx, 1)[0];

    const size = c.box.getSize(new THREE.Vector3());
    const center = c.box.getCenter(new THREE.Vector3());
    const axis: 'x' | 'y' | 'z' =
      size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';

    const left: THREE.Vector3[] = [];
    const right: THREE.Vector3[] = [];
    for (let i = 0; i < c.pts.length; i++) {
      if (c.pts[i][axis] <= center[axis]) left.push(c.pts[i]);
      else right.push(c.pts[i]);
    }

    if (left.length === 0 || right.length === 0) {
      clusters.push(c);
      break;
    }
    clusters.push(makeCluster(left), makeCluster(right));
  }

  let totalVolume = 0;
  const boxes = clusters.map((c) => {
    const center = c.box.getCenter(new THREE.Vector3());
    const size = c.box.getSize(new THREE.Vector3());
    size.set(Math.max(size.x, 0.01), Math.max(size.y, 0.01), Math.max(size.z, 0.01));
    totalVolume += size.x * size.y * size.z;
    return { center, size };
  });

  return { boxes, totalVolume };
}

/**
 * Generates a collision mesh within a triangle budget, pushed out along its normals by the skin offset, or a convex hull.
 */
export function generateRetopoCollisionMesh(
  positions: Float32Array,
  targetTriangles: number,
  skinOffset: number,
  enforceConvex: boolean
): { geometry: THREE.BufferGeometry; triangleCount: number; vertexCount: number } {
  if (enforceConvex) {
    const vertBudget = Math.max(12, Math.min(84, Math.round(targetTriangles / 2.2)));
    const hull = computeConvexHullGeometry(positions, vertBudget);
    if (skinOffset > 0.0005) {
      const posAttr = hull.geometry.attributes.position;
      const box = new THREE.Box3().setFromBufferAttribute(posAttr as THREE.BufferAttribute);
      const center = box.getCenter(new THREE.Vector3());
      const v = new THREE.Vector3();
      const dir = new THREE.Vector3();
      for (let i = 0; i < posAttr.count; i++) {
        v.fromBufferAttribute(posAttr, i);
        dir.subVectors(v, center).normalize();
        v.addScaledVector(dir, skinOffset);
        posAttr.setXYZ(i, v.x, v.y, v.z);
      }
      posAttr.needsUpdate = true;
      hull.geometry.computeVertexNormals();
    }
    return {
      geometry: hull.geometry,
      triangleCount: hull.triangleCount,
      vertexCount: Math.round(hull.triangleCount / 2) + 2,
    };
  }

  // Weld by position, then collapse edges down to the triangle budget (meshoptimizer; main.tsx waits for it to load)
  const soup = new THREE.BufferGeometry();
  soup.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  soup.computeBoundingBox();
  const size = soup.boundingBox!.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 1e-6);
  const welded = mergeVertices(soup, maxDim * 1e-4);
  const pos = welded.attributes.position.array as Float32Array;
  let index = Uint32Array.from(welded.index!.array);
  const budget = Math.max(12, targetTriangles) * 3;
  if (index.length > budget) {
    let result = MeshoptSimplifier.simplify(index, pos, 3, budget, 1, ['Prune'])[0];
    if (result.length > budget * 1.1 || result.length < 12) {
      const sloppy = MeshoptSimplifier.simplifySloppy(index, pos, 3, null, budget, 1)[0];
      if (sloppy.length >= 12) result = sloppy;
    }
    index = Uint32Array.from(result);
  }
  if (index.length < 12) {
    const hull = computeConvexHullGeometry(positions, 16);
    return {
      geometry: hull.geometry,
      triangleCount: hull.triangleCount,
      vertexCount: Math.round(hull.triangleCount / 2) + 2,
    };
  }

  const remap = new Map<number, number>();
  const verts: number[] = [];
  const tris = Array.from(index, (v) => {
    let to = remap.get(v);
    if (to === undefined) {
      to = remap.size;
      remap.set(v, to);
      verts.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
    }
    return to;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geometry.setIndex(tris);
  geometry.computeVertexNormals();
  if (skinOffset > 0.0005) {
    const p = geometry.attributes.position;
    const n = geometry.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      p.setXYZ(i, p.getX(i) + n.getX(i) * skinOffset, p.getY(i) + n.getY(i) * skinOffset, p.getZ(i) + n.getZ(i) * skinOffset);
    }
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return { geometry, triangleCount: tris.length / 3, vertexCount: remap.size };
}

/**
 * Performs comprehensive physics readiness diagnostics on any Three.js Object3D,
 * including signed tetrahedral volume, Center of Mass, Inertia Tensor,
 * manifold/open-edge analysis, degenerate triangles, and pivot grounding.
 */
export function runPhysicsDiagnostics(
  root: THREE.Object3D,
  assetName: string,
  densityPreset: MaterialDensityPreset,
  toFileSpace: THREE.Matrix4 = new THREE.Matrix4()
): { report: PhysicsDiagnosticsReport; openEdgeSegments: Float32Array } {
  const data = extractMeshData(root);
  // Custom models are resized for the stage; mass, size and pivot must describe the file, not the preview
  const pos = data.positions.slice();
  for (let i = 0; i < pos.length; i += 3) {
    new THREE.Vector3().fromArray(pos, i).applyMatrix4(toFileSpace).toArray(pos, i);
  }
  const unit = toFileSpace.getMaxScaleOnAxis();
  const weldGrid = 20000 / unit;

  const box = new THREE.Box3();
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const cross = new THREE.Vector3();

  let signedVolume = 0;
  const comAccum = new THREE.Vector3();
  let degenerateTriCount = 0;

  // Spatial weld vertices for topological edge check
  const vertKeyMap = new Map<string, number>();
  const weldedVerts: THREE.Vector3[] = [];
  const getWeldIdx = (v: THREE.Vector3): number => {
    const k = `${Math.round(v.x * weldGrid)}_${Math.round(v.y * weldGrid)}_${Math.round(v.z * weldGrid)}`;
    let idx = vertKeyMap.get(k);
    if (idx === undefined) {
      idx = weldedVerts.length;
      vertKeyMap.set(k, idx);
      weldedVerts.push(v.clone());
    }
    return idx;
  };

  const edgeCounts = new Map<string, { a: number; b: number; count: number }>();

  for (let i = 0; i < pos.length; i += 9) {
    v0.set(pos[i], pos[i + 1], pos[i + 2]);
    v1.set(pos[i + 3], pos[i + 4], pos[i + 5]);
    v2.set(pos[i + 6], pos[i + 7], pos[i + 8]);

    box.expandByPoint(v0);
    box.expandByPoint(v1);
    box.expandByPoint(v2);

    e1.subVectors(v1, v0);
    e2.subVectors(v2, v0);
    cross.crossVectors(e1, e2);
    const area = 0.5 * cross.length();
    if (area < 1e-10 * unit * unit) {
      degenerateTriCount++;
    }

    // Signed tetrahedron volume relative to origin
    const tetVol = v0.dot(cross.crossVectors(v1, v2)) / 6.0;
    signedVolume += tetVol;
    comAccum.x += tetVol * (v0.x + v1.x + v2.x) * 0.25;
    comAccum.y += tetVol * (v0.y + v1.y + v2.y) * 0.25;
    comAccum.z += tetVol * (v0.z + v1.z + v2.z) * 0.25;

    const i0 = getWeldIdx(v0);
    const i1 = getWeldIdx(v1);
    const i2 = getWeldIdx(v2);

    const edges: [number, number][] = [
      [i0, i1],
      [i1, i2],
      [i2, i0],
    ];
    for (const [a, b] of edges) {
      if (a === b) continue;
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const key = `${lo}_${hi}`;
      const existing = edgeCounts.get(key);
      if (existing) existing.count++;
      else edgeCounts.set(key, { a: lo, b: hi, count: 1 });
    }
  }

  let openEdgeCount = 0;
  let nonManifoldEdgeCount = 0;
  const openSegs: number[] = [];

  edgeCounts.forEach((edge) => {
    if (edge.count === 1) {
      openEdgeCount++;
      if (openSegs.length < 18000) {
        const pa = weldedVerts[edge.a];
        const pb = weldedVerts[edge.b];
        openSegs.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z);
      }
    } else if (edge.count > 2) {
      nonManifoldEdgeCount++;
    }
  });

  const boundsSize = box.isEmpty() ? new THREE.Vector3(1, 1, 1) : box.getSize(new THREE.Vector3());
  const boxCenter = box.isEmpty() ? new THREE.Vector3(0, 0.5, 0) : box.getCenter(new THREE.Vector3());
  const pivotGroundOffsetM = box.isEmpty() ? 0 : box.min.y;

  const absVol = Math.abs(signedVolume);
  const fallbackVol = boundsSize.x * boundsSize.y * boundsSize.z * 0.42;
  const volumeM3 = absVol > 1e-5 * unit ** 3 ? absVol : fallbackVol;
  const com =
    absVol > 1e-5 * unit ** 3
      ? comAccum.divideScalar(signedVolume)
      : boxCenter.clone();

  const density = MATERIAL_DENSITIES[densityPreset].kgPerM3;
  const massKg = Math.max(0.001, volumeM3 * density);

  // Diagonal inertia tensor approximation scaled by mass & bounding extents
  const ixx = (massKg / 12) * (boundsSize.y * boundsSize.y + boundsSize.z * boundsSize.z);
  const iyy = (massKg / 12) * (boundsSize.x * boundsSize.x + boundsSize.z * boundsSize.z);
  const izz = (massKg / 12) * (boundsSize.x * boundsSize.x + boundsSize.y * boundsSize.y);

  const checks: DiagnosticCheckItem[] = [
    {
      id: 'watertight',
      label: 'Watertight Manifold',
      status: openEdgeCount === 0 && nonManifoldEdgeCount === 0 ? 'pass' : openEdgeCount < 24 ? 'warn' : 'fail',
      detail:
        openEdgeCount === 0 && nonManifoldEdgeCount === 0
          ? 'Closed solid volume suitable for convex/tetrahedral solvers'
          : `${openEdgeCount} open boundary edges, ${nonManifoldEdgeCount} non-manifold edges`,
    },
    {
      id: 'triangles',
      label: 'Collider Tri Budget',
      status: data.triangleCount <= 1500 ? 'pass' : data.triangleCount <= 6000 ? 'warn' : 'fail',
      detail:
        data.triangleCount <= 1500
          ? `${data.triangleCount.toLocaleString()} tris (runtime friendly)`
          : `${data.triangleCount.toLocaleString()} tris — simplify via GLB Optimiser or Retopology`,
    },
    {
      id: 'degenerate',
      label: 'Degenerate Faces',
      status: degenerateTriCount === 0 ? 'pass' : degenerateTriCount < 8 ? 'warn' : 'fail',
      detail:
        degenerateTriCount === 0
          ? 'Zero sliver or zero-area triangles detected'
          : `${degenerateTriCount} zero-area triangles may cause NaN normals`,
    },
    {
      id: 'pivot',
      label: 'Ground Pivot Alignment',
      status: Math.abs(pivotGroundOffsetM) <= 0.03 ? 'pass' : 'warn',
      detail:
        Math.abs(pivotGroundOffsetM) <= 0.03
          ? `Base flush with ground (${pivotGroundOffsetM.toFixed(3)} m)`
          : `Base offset by ${pivotGroundOffsetM.toFixed(3)} m from Y = 0 plane`,
    },
    {
      id: 'scale',
      label: 'Transform & Scale Parity',
      status: data.hasNegativeScale ? 'fail' : data.hasNonUniformScale ? 'warn' : 'pass',
      detail: data.hasNegativeScale
        ? 'Negative scale detected — inverted normals will break collision'
        : data.hasNonUniformScale
          ? 'Non-uniform child scale detected — bake transforms before export'
          : 'Uniform positive transforms across all mesh nodes',
    },
  ];

  return {
    report: {
      assetName,
      meshCount: data.meshCount,
      vertexCount: data.vertexCount,
      triangleCount: data.triangleCount,
      openEdgeCount,
      nonManifoldEdgeCount,
      degenerateTriCount,
      pivotGroundOffsetM,
      volumeM3,
      massKg,
      centerOfMass: [com.x, com.y, com.z],
      inertiaDiagonal: [ixx, iyy, izz],
      boundsSize: [boundsSize.x, boundsSize.y, boundsSize.z],
      checks,
    },
    openEdgeSegments: new Float32Array(openSegs),
  };
}
