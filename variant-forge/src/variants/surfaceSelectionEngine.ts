import * as THREE from 'three';
import { getNearestColorName, hexToRgb } from './modelAnalyzer';
import type { AiDetectedPartSpec, CapturedView, CardinalViewName } from './aiMultiViewSegmenter';
import type {
  DetectedPart,
  ImportedTexture,
  ModelVariation,
  SurfaceSelectionParams,
} from './types';
import type { BaselineMaterialInfo } from './variationEngine';

export interface MeshTopology {
  triCount: number;
  /** Local-space centroids (length = triCount * 3) */
  triCentroids: Float32Array;
  /** Local-space unit face normals (length = triCount * 3) */
  triNormals: Float32Array;
  /** Sampled pristine RGB 0..255 per triangle (length = triCount * 3) */
  triColors: Uint8Array;
  /** Material group slot per triangle (length = triCount) */
  triMaterialIdx: Uint16Array;
  /** Edge-adjacent neighbour triangle indices (welded across UV seams!) */
  neighbors: Int32Array[];
  /** Bounding sphere radius in local space for scale-aware thresholds */
  localRadius: number;
  /** Whether the mesh had valid texture pixel colour sampling */
  hasTextureSampling: boolean;
}

interface BaseTextureCacheEntry {
  width: number;
  height: number;
  flipY: boolean;
  wrapS: THREE.Wrapping;
  wrapT: THREE.Wrapping;
  repeatX: number;
  repeatY: number;
  offsetX: number;
  offsetY: number;
  /** Pristine sRGB pixel buffer of the original GLB map (or solid baseline fill) */
  basePixels: Uint8ClampedArray;
  /** Reusable composite canvas + GPU CanvasTexture for zero-split recolouring */
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  maskCanvas: HTMLCanvasElement;
  maskCtx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
}

interface FabricPixelCacheEntry {
  width: number;
  height: number;
  luma: Uint8Array;
}

const topologyCache = new WeakMap<THREE.BufferGeometry, MeshTopology>();
const compositeTextureCache = new Map<string, BaseTextureCacheEntry>();
const fabricPixelCache = new Map<string, FabricPixelCacheEntry>();

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/** Perceptual weighted RGB distance (redmean approximation, 0..~765) */
function perceptualColorDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db
  );
}

function readTexturePixelsForTopology(
  map: THREE.Texture | null
): { pixels: Uint8ClampedArray; w: number; h: number; flipY: boolean } | null {
  if (!map || !map.image) return null;
  try {
    const w = 512;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(map.image as CanvasImageSource, 0, 0, w, h);
    return {
      pixels: ctx.getImageData(0, 0, w, h).data,
      w,
      h,
      flipY: map.flipY,
    };
  } catch {
    return null;
  }
}

/**
 * Lazily builds & caches a spatially-welded triangle adjacency graph, per-triangle
 * normals, centroids, material indices, and pristine texture colours for fast
 * Click -> Grow -> Boundary Check -> Brush Refine operations.
 */
export function getOrBuildMeshTopology(
  mesh: THREE.Mesh,
  baselineMap: THREE.Texture | null
): MeshTopology {
  const geom = mesh.geometry;
  const cached = topologyCache.get(geom);
  if (cached) return cached;

  const pos = geom.attributes.position;
  const indexAttr = geom.index;
  const uvAttr = geom.attributes.uv;
  const colorAttr = geom.attributes.color;

  const triCount = pos
    ? Math.floor(indexAttr ? indexAttr.count / 3 : pos.count / 3)
    : 0;

  const triCentroids = new Float32Array(triCount * 3);
  const triNormals = new Float32Array(triCount * 3);
  const triColors = new Uint8Array(triCount * 3);
  const triMaterialIdx = new Uint16Array(triCount);

  if (!geom.boundingSphere) geom.computeBoundingSphere();
  const localRadius = Math.max(0.1, geom.boundingSphere?.radius ?? 1);

  // Assign material group indices per triangle
  if (geom.groups && geom.groups.length > 0) {
    for (const grp of geom.groups) {
      const startTri = Math.floor(grp.start / 3);
      const endTri = Math.min(triCount, Math.ceil((grp.start + grp.count) / 3));
      const mIdx = grp.materialIndex ?? 0;
      for (let t = startTri; t < endTri; t += 1) {
        triMaterialIdx[t] = mIdx;
      }
    }
  }

  // Fallback material colour
  const baseMat = (
    Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
  ) as THREE.MeshStandardMaterial | undefined;
  const fallbackColor = baseMat?.color ?? new THREE.Color('#CCCCCC');
  const fbR = Math.round(fallbackColor.r * 255);
  const fbG = Math.round(fallbackColor.g * 255);
  const fbB = Math.round(fallbackColor.b * 255);

  const texData = readTexturePixelsForTopology(baselineMap ?? baseMat?.map ?? null);

  // Ensure skeleton & world matrices are current if mesh is a SkinnedMesh
  if (mesh instanceof THREE.SkinnedMesh && mesh.skeleton) {
    mesh.updateWorldMatrix(true, false);
    mesh.skeleton.update();
  }

  // Spatial position welding so UV seams & non-indexed meshes stay topologically connected!
  const weldScale = 4000 / localRadius;
  const posKeyToWeldId = new Map<string, number>();
  const vertWeldId = new Int32Array(pos ? pos.count : 0);
  const tmpVert = new THREE.Vector3();
  let nextWeldId = 0;

  if (pos) {
    for (let i = 0; i < pos.count; i += 1) {
      mesh.getVertexPosition(i, tmpVert);
      const kx = Math.round(tmpVert.x * weldScale);
      const ky = Math.round(tmpVert.y * weldScale);
      const kz = Math.round(tmpVert.z * weldScale);
      const key = `${kx},${ky},${kz}`;
      let wid = posKeyToWeldId.get(key);
      if (wid === undefined) {
        wid = nextWeldId++;
        posKeyToWeldId.set(key, wid);
      }
      vertWeldId[i] = wid;
    }
  }

  // Map undirected welded edges -> list of incident triangles
  const edgeToTris = new Map<number, number[]>();
  const edgeToTrisBig = new Map<string, number[]>();
  const useFastNumericKey = nextWeldId < 45000;

  const addEdge = (a: number, b: number, triIdx: number) => {
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    if (useFastNumericKey) {
      const key = lo * 50000 + hi;
      let list = edgeToTris.get(key);
      if (!list) {
        list = [triIdx];
        edgeToTris.set(key, list);
      } else if (list.length < 4) {
        list.push(triIdx);
      }
    } else {
      const key = `${lo}_${hi}`;
      let list = edgeToTrisBig.get(key);
      if (!list) {
        list = [triIdx];
        edgeToTrisBig.set(key, list);
      } else if (list.length < 4) {
        list.push(triIdx);
      }
    }
  };

  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let t = 0; t < triCount; t += 1) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    mesh.getVertexPosition(i0, p0);
    mesh.getVertexPosition(i1, p1);
    mesh.getVertexPosition(i2, p2);

    const c3 = t * 3;
    triCentroids[c3] = (p0.x + p1.x + p2.x) / 3;
    triCentroids[c3 + 1] = (p0.y + p1.y + p2.y) / 3;
    triCentroids[c3 + 2] = (p0.z + p1.z + p2.z) / 3;

    e1.subVectors(p1, p0);
    e2.subVectors(p2, p0);
    n.crossVectors(e1, e2);
    const len = n.length();
    if (len > 1e-10) {
      n.divideScalar(len);
    } else {
      n.set(0, 1, 0);
    }
    triNormals[c3] = n.x;
    triNormals[c3 + 1] = n.y;
    triNormals[c3 + 2] = n.z;

    // Sample pristine triangle colour
    if (texData && uvAttr) {
      const u = (uvAttr.getX(i0) + uvAttr.getX(i1) + uvAttr.getX(i2)) / 3;
      const v = (uvAttr.getY(i0) + uvAttr.getY(i1) + uvAttr.getY(i2)) / 3;
      const uNorm = ((u % 1) + 1) % 1;
      const vNorm = ((v % 1) + 1) % 1;
      const px = Math.min(texData.w - 1, Math.max(0, Math.floor(uNorm * (texData.w - 1))));
      const py = Math.min(
        texData.h - 1,
        Math.max(0, Math.floor((texData.flipY ? 1 - vNorm : vNorm) * (texData.h - 1)))
      );
      const off = (py * texData.w + px) * 4;
      triColors[c3] = texData.pixels[off];
      triColors[c3 + 1] = texData.pixels[off + 1];
      triColors[c3 + 2] = texData.pixels[off + 2];
    } else if (colorAttr) {
      triColors[c3] = Math.round(((colorAttr.getX(i0) + colorAttr.getX(i1) + colorAttr.getX(i2)) / 3) * 255);
      triColors[c3 + 1] = Math.round(((colorAttr.getY(i0) + colorAttr.getY(i1) + colorAttr.getY(i2)) / 3) * 255);
      triColors[c3 + 2] = Math.round(((colorAttr.getZ(i0) + colorAttr.getZ(i1) + colorAttr.getZ(i2)) / 3) * 255);
    } else {
      triColors[c3] = fbR;
      triColors[c3 + 1] = fbG;
      triColors[c3 + 2] = fbB;
    }

    const w0 = vertWeldId[i0];
    const w1 = vertWeldId[i1];
    const w2 = vertWeldId[i2];
    addEdge(w0, w1, t);
    addEdge(w1, w2, t);
    addEdge(w2, w0, t);
  }

  // Build adjacency lists per triangle
  const tempAdj: number[][] = Array.from({ length: triCount }, () => []);
  const registerPairs = (list: number[]) => {
    const len = list.length;
    if (len < 2) return;
    for (let i = 0; i < len; i += 1) {
      const a = list[i];
      for (let j = i + 1; j < len; j += 1) {
        const b = list[j];
        if (!tempAdj[a].includes(b)) tempAdj[a].push(b);
        if (!tempAdj[b].includes(a)) tempAdj[b].push(a);
      }
    }
  };

  if (useFastNumericKey) {
    edgeToTris.forEach(registerPairs);
  } else {
    edgeToTrisBig.forEach(registerPairs);
  }

  const neighbors = tempAdj.map((arr) => Int32Array.from(arr));

  const topo: MeshTopology = {
    triCount,
    triCentroids,
    triNormals,
    triColors,
    triMaterialIdx,
    neighbors,
    localRadius,
    hasTextureSampling: Boolean(texData && uvAttr),
  };

  topologyCache.set(geom, topo);
  return topo;
}

export interface GrowSelectionResult {
  triangles: Set<number>;
  seedHex: string;
  avgHex: string;
  ambiguityScore: number;
  ambiguityReason: string | null;
}

/**
 * STEPS 1 -> 2 -> 3 of the Selection Pipeline:
 * 1. Click surface -> seed triangle
 * 2. Grow selection -> traverse welded neighbouring triangles
 * 3. Check boundaries -> analyse curvature (concave creases), face normals,
 *    colour jumps (local + vs seed), and material slot changes.
 * Also calculates boundary ambiguity to signal when Step 4 (AI Correction) helps!
 */
export function growSurfaceSelection(
  mesh: THREE.Mesh,
  seedTriIndex: number,
  baselineMap: THREE.Texture | null,
  params: SurfaceSelectionParams
): GrowSelectionResult {
  const topo = getOrBuildMeshTopology(mesh, baselineMap);
  const selected = new Set<number>();

  if (seedTriIndex < 0 || seedTriIndex >= topo.triCount) {
    return {
      triangles: selected,
      seedHex: '#CCCCCC',
      avgHex: '#CCCCCC',
      ambiguityScore: 0,
      ambiguityReason: null,
    };
  }

  const visited = new Uint8Array(topo.triCount);
  const queue = new Int32Array(topo.triCount);
  let head = 0;
  let tail = 0;

  visited[seedTriIndex] = 1;
  queue[tail++] = seedTriIndex;
  selected.add(seedTriIndex);

  const seedMat = topo.triMaterialIdx[seedTriIndex];
  const s3 = seedTriIndex * 3;
  const seedR = topo.triColors[s3];
  const seedG = topo.triColors[s3 + 1];
  const seedB = topo.triColors[s3 + 2];

  // Thresholds from user parameters
  const maxColorFromSeed = Math.max(12, params.colorTolerance * 3.15);
  const maxLocalColorJump = Math.max(10, params.colorTolerance * 1.65);
  const convexDotMin = Math.cos((params.normalAngleDeg * Math.PI) / 180);
  // Concave valleys (where a hat meets a head, collar meets coat, etc.) stop sooner!
  const concaveDotMin = Math.cos((params.normalAngleDeg * 0.62 * Math.PI) / 180);

  let sharpBoundaryHits = 0;
  let softBoundaryHits = 0;
  let sumR = seedR;
  let sumG = seedG;
  let sumB = seedB;

  while (head < tail) {
    const cur = queue[head++];
    const c3 = cur * 3;
    const cNx = topo.triNormals[c3];
    const cNy = topo.triNormals[c3 + 1];
    const cNz = topo.triNormals[c3 + 2];
    const cCx = topo.triCentroids[c3];
    const cCy = topo.triCentroids[c3 + 1];
    const cCz = topo.triCentroids[c3 + 2];
    const cR = topo.triColors[c3];
    const cG = topo.triColors[c3 + 1];
    const cB = topo.triColors[c3 + 2];

    const adj = topo.neighbors[cur];
    for (let i = 0; i < adj.length; i += 1) {
      const nb = adj[i];
      if (visited[nb]) continue;

      // 3a. Material boundary check
      if (params.respectMaterial && topo.triMaterialIdx[nb] !== seedMat) {
        sharpBoundaryHits += 1;
        continue;
      }

      const n3 = nb * 3;
      const nNx = topo.triNormals[n3];
      const nNy = topo.triNormals[n3 + 1];
      const nNz = topo.triNormals[n3 + 2];

      // 3b. Curvature & normal crease check (distinguish convex roundness vs concave valley!)
      const normalDot = cNx * nNx + cNy * nNy + cNz * nNz;
      const dx = topo.triCentroids[n3] - cCx;
      const dy = topo.triCentroids[n3 + 1] - cCy;
      const dz = topo.triCentroids[n3 + 2] - cCz;
      // Positive dot(cN, deltaC) means neighbour rises toward our normal => concave valley crease!
      const isConcaveCrease = cNx * dx + cNy * dy + cNz * dz > 0.0005 * topo.localRadius;
      const requiredDot = isConcaveCrease ? concaveDotMin : convexDotMin;

      if (normalDot < requiredDot) {
        if (normalDot < requiredDot - 0.14) {
          sharpBoundaryHits += 1;
        } else {
          softBoundaryHits += 1;
        }
        continue;
      }

      // 3c. Colour boundary check (both local edge contrast AND distance from clicked seed)
      if (topo.hasTextureSampling || params.colorTolerance < 80) {
        const nR = topo.triColors[n3];
        const nG = topo.triColors[n3 + 1];
        const nB = topo.triColors[n3 + 2];

        const edgeColorDelta = perceptualColorDist(cR, cG, cB, nR, nG, nB);
        const seedColorDelta = perceptualColorDist(seedR, seedG, seedB, nR, nG, nB);

        if (edgeColorDelta > maxLocalColorJump || seedColorDelta > maxColorFromSeed) {
          if (edgeColorDelta > maxLocalColorJump * 1.35) {
            sharpBoundaryHits += 1;
          } else {
            softBoundaryHits += 1;
          }
          continue;
        }
      }

      visited[nb] = 1;
      selected.add(nb);
      queue[tail++] = nb;
      sumR += topo.triColors[n3];
      sumG += topo.triColors[n3 + 1];
      sumB += topo.triColors[n3 + 2];
    }
  }

  const coverageRatio = selected.size / Math.max(1, topo.triCount);
  const totalBoundaryHits = sharpBoundaryHits + softBoundaryHits;
  const softRatio = totalBoundaryHits > 0 ? softBoundaryHits / totalBoundaryHits : 0;

  let ambiguityScore = 0;
  let ambiguityReason: string | null = null;

  if (coverageRatio > 0.55) {
    ambiguityScore = Math.min(1, 0.55 + (coverageRatio - 0.55) * 1.1);
    ambiguityReason =
      'Selection spilled across >55% of mesh (similar colour/smooth seam) — use AI Fix or Brush Erase.';
  } else if (selected.size < Math.max(8, topo.triCount * 0.004)) {
    ambiguityScore = 0.62;
    ambiguityReason =
      'Tight crease/colour stopped growth early — raise tolerances, Brush Add, or click AI Fix.';
  } else if (softRatio > 0.52) {
    ambiguityScore = Math.min(0.9, softRatio * 0.95);
    ambiguityReason =
      'Soft gradient boundary detected — click AI Fix to snap region cleanly to the part.';
  } else {
    ambiguityScore = Math.min(0.4, softRatio * 0.6);
  }

  const count = Math.max(1, selected.size);
  return {
    triangles: selected,
    seedHex: rgbToHex(seedR, seedG, seedB),
    avgHex: rgbToHex(sumR / count, sumG / count, sumB / count),
    ambiguityScore,
    ambiguityReason,
  };
}

/**
 * STEP 4: AI Correction — uses 4-view orthographic Gemini region hints
 * to constrain or snap the surface selection cleanly to the target semantic part
 * (e.g. keeping Santa's red Hat separated from his red Coat without splitting the GLB!).
 */
export function applyAiRegionHintToSelection(
  mesh: THREE.Mesh,
  views: CapturedView[],
  aiParts: AiDetectedPartSpec[],
  seedTriIndex: number | null,
  baselineMap: THREE.Texture | null
): GrowSelectionResult {
  const topo = getOrBuildMeshTopology(mesh, baselineMap);
  mesh.updateWorldMatrix(true, false);

  const viewMatrices = views.map((v) => ({
    view: v.view,
    mat: new THREE.Matrix4().fromArray(v.viewProjMatrix),
  }));

  const targetPart = aiParts[0];
  if (!targetPart || topo.triCount === 0) {
    return {
      triangles: new Set<number>(),
      seedHex: '#CCCCCC',
      avgHex: '#CCCCCC',
      ambiguityScore: 0,
      ambiguityReason: null,
    };
  }

  const cleanHex = /^#[0-9A-Fa-f]{6}$/.test(targetPart.dominantHex || '')
    ? targetPart.dominantHex.toUpperCase()
    : '#CCCCCC';
  const [tr, tg, tb] = hexToRgb(cleanHex);

  const worldPos = new THREE.Vector3();
  const proj = new THREE.Vector3();
  const worldMat = mesh.matrixWorld;

  // Score every triangle against the 4-view AI bounding box visual hull
  const inHull = new Uint8Array(topo.triCount);
  const scores = new Float32Array(topo.triCount);

  for (let t = 0; t < topo.triCount; t += 1) {
    const c3 = t * 3;
    worldPos
      .set(topo.triCentroids[c3], topo.triCentroids[c3 + 1], topo.triCentroids[c3 + 2])
      .applyMatrix4(worldMat);

    let visibleCount = 0;
    let insideCount = 0;
    let outsidePenalty = 0;

    for (const vm of viewMatrices) {
      const box = targetPart.views[vm.view as CardinalViewName];
      if (!box || !box.visible) continue;
      visibleCount += 1;

      proj.copy(worldPos).applyMatrix4(vm.mat);
      const x = (proj.x * 0.5 + 0.5) * 1000;
      const y = (1 - (proj.y * 0.5 + 0.5)) * 1000;

      const pad = 12;
      if (
        x >= box.xmin - pad &&
        x <= box.xmax + pad &&
        y >= box.ymin - pad &&
        y <= box.ymax + pad
      ) {
        insideCount += 1;
      } else {
        const dx = x < box.xmin ? box.xmin - x : x > box.xmax ? x - box.xmax : 0;
        const dy = y < box.ymin ? box.ymin - y : y > box.ymax ? y - box.ymax : 0;
        outsidePenalty += Math.hypot(dx, dy) / 140;
      }
    }

    if (visibleCount === 0) continue;
    const hullOk =
      (visibleCount >= 3 && insideCount >= visibleCount - 1 && outsidePenalty <= 0.45) ||
      (visibleCount === 2 && insideCount === 2 && outsidePenalty <= 0.35) ||
      (visibleCount === 1 && insideCount === 1);

    if (hullOk) {
      inHull[t] = 1;
      let colorBonus = 0;
      if (topo.hasTextureSampling) {
        const d = perceptualColorDist(
          topo.triColors[c3],
          topo.triColors[c3 + 1],
          topo.triColors[c3 + 2],
          tr,
          tg,
          tb
        );
        colorBonus = Math.max(0, 1 - d / 550) * 0.35;
      }
      scores[t] = insideCount / visibleCount + colorBonus - outsidePenalty * 0.4;
    }
  }

  // Keep connected component containing the clicked seed (or largest connected hull component)
  let bestComponent: number[] = [];
  const visited = new Uint8Array(topo.triCount);
  const queue = new Int32Array(topo.triCount);

  const bfsFrom = (start: number): number[] => {
    const comp: number[] = [];
    let head = 0;
    let tail = 0;
    visited[start] = 1;
    queue[tail++] = start;
    while (head < tail) {
      const cur = queue[head++];
      comp.push(cur);
      const adj = topo.neighbors[cur];
      for (let i = 0; i < adj.length; i += 1) {
        const nb = adj[i];
        if (!visited[nb] && inHull[nb]) {
          visited[nb] = 1;
          queue[tail++] = nb;
        }
      }
    }
    return comp;
  };

  if (seedTriIndex !== null && seedTriIndex >= 0 && seedTriIndex < topo.triCount && inHull[seedTriIndex]) {
    bestComponent = bfsFrom(seedTriIndex);
  } else {
    for (let t = 0; t < topo.triCount; t += 1) {
      if (inHull[t] && !visited[t]) {
        const comp = bfsFrom(t);
        if (comp.length > bestComponent.length) {
          bestComponent = comp;
        }
      }
    }
  }

  const selected = new Set<number>(bestComponent);
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (const t of bestComponent) {
    sumR += topo.triColors[t * 3];
    sumG += topo.triColors[t * 3 + 1];
    sumB += topo.triColors[t * 3 + 2];
  }
  const cnt = Math.max(1, bestComponent.length);
  const avgHex = bestComponent.length > 0 ? rgbToHex(sumR / cnt, sumG / cnt, sumB / cnt) : cleanHex;

  return {
    triangles: selected,
    seedHex:
      seedTriIndex !== null && seedTriIndex >= 0 && seedTriIndex < topo.triCount
        ? rgbToHex(
            topo.triColors[seedTriIndex * 3],
            topo.triColors[seedTriIndex * 3 + 1],
            topo.triColors[seedTriIndex * 3 + 2]
          )
        : avgHex,
    avgHex,
    ambiguityScore: 0,
    ambiguityReason: null,
  };
}

/**
 * STEP 5: Refine — 3D surface brush to add or erase triangles directly on the mesh.
 * Respects surface normal orientation so front-side strokes never punch through the back!
 */
export function applyBrushToSelection(
  mesh: THREE.Mesh,
  worldPoint: THREE.Vector3,
  worldNormal: THREE.Vector3,
  worldRadius: number,
  mode: 'add' | 'erase',
  currentTriangles: Set<number>,
  baselineMap: THREE.Texture | null
): { triangles: Set<number>; changed: boolean; avgHex: string } {
  const topo = getOrBuildMeshTopology(mesh, baselineMap);
  mesh.updateWorldMatrix(true, false);

  const invWorld = new THREE.Matrix4().copy(mesh.matrixWorld).invert();
  const localPoint = worldPoint.clone().applyMatrix4(invWorld);

  // Convert world radius to local radius using max axis scale
  const scale = new THREE.Vector3();
  mesh.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), scale);
  const avgScale = Math.max(0.0001, (Math.abs(scale.x) + Math.abs(scale.y) + Math.abs(scale.z)) / 3);
  const localRadiusSq = (worldRadius / avgScale) ** 2;

  const normalMat = new THREE.Matrix3().getNormalMatrix(invWorld);
  const localNormal = worldNormal.clone().applyMatrix3(normalMat).normalize();

  const next = new Set<number>(currentTriangles);
  let changed = false;

  for (let t = 0; t < topo.triCount; t += 1) {
    const c3 = t * 3;
    const dx = topo.triCentroids[c3] - localPoint.x;
    const dy = topo.triCentroids[c3 + 1] - localPoint.y;
    const dz = topo.triCentroids[c3 + 2] - localPoint.z;
    const dSq = dx * dx + dy * dy + dz * dz;
    if (dSq > localRadiusSq) continue;

    // Avoid punching through back-facing walls of thin geometry
    const nDot =
      topo.triNormals[c3] * localNormal.x +
      topo.triNormals[c3 + 1] * localNormal.y +
      topo.triNormals[c3 + 2] * localNormal.z;
    if (nDot < -0.15) continue;

    if (mode === 'add') {
      if (!next.has(t)) {
        next.add(t);
        changed = true;
      }
    } else {
      if (next.has(t)) {
        next.delete(t);
        changed = true;
      }
    }
  }

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  next.forEach((t) => {
    sumR += topo.triColors[t * 3];
    sumG += topo.triColors[t * 3 + 1];
    sumB += topo.triColors[t * 3 + 2];
  });
  const cnt = Math.max(1, next.size);

  return {
    triangles: next,
    changed,
    avgHex: next.size > 0 ? rgbToHex(sumR / cnt, sumG / cnt, sumB / cnt) : '#CCCCCC',
  };
}

/**
 * STEP 5 Helper: 1-ring topological Grow (+) or Shrink (-) along mesh adjacency.
 */
export function morphologicalSelectionStep(
  mesh: THREE.Mesh,
  currentTriangles: Set<number>,
  mode: 'grow' | 'shrink',
  baselineMap: THREE.Texture | null
): { triangles: Set<number>; avgHex: string } {
  const topo = getOrBuildMeshTopology(mesh, baselineMap);
  const next = new Set<number>(currentTriangles);

  if (mode === 'grow') {
    const toAdd: number[] = [];
    currentTriangles.forEach((t) => {
      const adj = topo.neighbors[t];
      for (let i = 0; i < adj.length; i += 1) {
        if (!currentTriangles.has(adj[i])) {
          toAdd.push(adj[i]);
        }
      }
    });
    for (const t of toAdd) next.add(t);
  } else {
    const toRemove: number[] = [];
    currentTriangles.forEach((t) => {
      const adj = topo.neighbors[t];
      for (let i = 0; i < adj.length; i += 1) {
        if (!currentTriangles.has(adj[i])) {
          toRemove.push(t);
          break;
        }
      }
    });
    for (const t of toRemove) next.delete(t);
  }

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  next.forEach((t) => {
    sumR += topo.triColors[t * 3];
    sumG += topo.triColors[t * 3 + 1];
    sumB += topo.triColors[t * 3 + 2];
  });
  const cnt = Math.max(1, next.size);

  return {
    triangles: next,
    avgHex: next.size > 0 ? rgbToHex(sumR / cnt, sumG / cnt, sumB / cnt) : '#CCCCCC',
  };
}

/**
 * Builds a lightweight BufferGeometry of ONLY the selected triangles so the 3D
 * viewport can render a crisp glowing golden selection overlay with zero Z-fighting.
 */
export function buildSelectionOverlayGeometry(
  mesh: THREE.Mesh,
  triangles: Set<number>
): THREE.BufferGeometry | null {
  if (triangles.size === 0) return null;
  const geom = mesh.geometry;
  const pos = geom?.attributes.position;
  if (!pos) return null;
  const indexAttr = geom.index;

  if (mesh instanceof THREE.SkinnedMesh && mesh.skeleton) {
    mesh.skeleton.update();
  }

  const tmp = new THREE.Vector3();
  const positions = new Float32Array(triangles.size * 9);
  let out = 0;
  triangles.forEach((t) => {
    for (let v = 0; v < 3; v += 1) {
      const srcIdx = indexAttr ? indexAttr.getX(t * 3 + v) : t * 3 + v;
      mesh.getVertexPosition(srcIdx, tmp);
      positions[out++] = tmp.x;
      positions[out++] = tmp.y;
      positions[out++] = tmp.z;
    }
  });

  const overlayGeom = new THREE.BufferGeometry();
  overlayGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  overlayGeom.computeBoundingSphere();
  return overlayGeom;
}

function getOrCreateFabricLuma(tex: ImportedTexture): FabricPixelCacheEntry | null {
  const existing = fabricPixelCache.get(tex.id);
  if (existing) return existing;
  const img = tex.texture.image as CanvasImageSource | undefined;
  if (!img) return null;

  try {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;

    let sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    const mean = Math.max(20, sum / (size * size));

    const luma = new Uint8Array(size * size);
    for (let i = 0; i < size * size; i += 1) {
      const off = i * 4;
      const lum = 0.299 * data[off] + 0.587 * data[off + 1] + 0.114 * data[off + 2];
      luma[i] = Math.max(115, Math.min(255, Math.round(234 + (lum - mean) * 0.9)));
    }

    const entry: FabricPixelCacheEntry = { width: size, height: size, luma };
    fabricPixelCache.set(tex.id, entry);
    return entry;
  } catch {
    return null;
  }
}

function getOrCreateCompositeEntry(
  meshUuid: string,
  baseline: BaselineMaterialInfo | undefined,
  maxAnisotropy: number
): BaseTextureCacheEntry | null {
  const existing = compositeTextureCache.get(meshUuid);
  if (existing) return existing;

  const baseMap = baseline?.map ?? null;
  let width = 1024;
  let height = 1024;
  let flipY = true;
  let wrapS: THREE.Wrapping = THREE.RepeatWrapping;
  let wrapT: THREE.Wrapping = THREE.RepeatWrapping;
  let repeatX = 1;
  let repeatY = 1;
  let offsetX = 0;
  let offsetY = 0;

  if (baseMap && baseMap.image) {
    const img = baseMap.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap;
    const rawW = 'naturalWidth' in img ? img.naturalWidth || img.width : img.width;
    const rawH = 'naturalHeight' in img ? img.naturalHeight || img.height : img.height;
    width = Math.min(1024, Math.max(256, rawW || 1024));
    height = Math.min(1024, Math.max(256, rawH || 1024));
    flipY = baseMap.flipY;
    wrapS = baseMap.wrapS;
    wrapT = baseMap.wrapT;
    repeatX = baseMap.repeat.x;
    repeatY = baseMap.repeat.y;
    offsetX = baseMap.offset.x;
    offsetY = baseMap.offset.y;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  if (baseMap && baseMap.image) {
    ctx.drawImage(baseMap.image as CanvasImageSource, 0, 0, width, height);
  } else {
    const baseHex = baseline?.color
      ? `#${baseline.color.getHexString()}`
      : '#D8DCE6';
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, width, height);
  }

  const basePixels = new Uint8ClampedArray(ctx.getImageData(0, 0, width, height).data);

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = width;
  maskCanvas.height = height;
  const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
  if (!maskCtx) return null;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = flipY;
  texture.wrapS = wrapS;
  texture.wrapT = wrapT;
  texture.repeat.set(repeatX, repeatY);
  texture.offset.set(offsetX, offsetY);
  texture.anisotropy = Math.min(4, maxAnisotropy);
  texture.needsUpdate = true;

  const entry: BaseTextureCacheEntry = {
    width,
    height,
    flipY,
    wrapS,
    wrapT,
    repeatX,
    repeatY,
    offsetX,
    offsetY,
    basePixels,
    canvas,
    ctx,
    maskCanvas,
    maskCtx,
    texture,
  };

  compositeTextureCache.set(meshUuid, entry);
  return entry;
}

/**
 * STEP 6: Apply Colour WITHOUT Splitting the GLB!
 *
 * Keeps the THREE.Mesh 100% intact (exact same geometry, vertex buffers, single mesh node)
 * and composites every saved surface region's colour (or imported fabric texture) onto
 * ONLY its masked triangles:
 * - For UV-mapped meshes (99% of GLBs including photogrammetry / character models):
 *   rasterizes each region's UV triangles onto a cached high-res CanvasTexture with
 *   2.5px seam-dilation bleed + luminance-preserving tinting so baked folds/fur stay vivid!
 * - For UV-less sculpts: paints crisp per-triangle vertex colours on the single intact mesh!
 */
export function applySurfaceRegionsToMesh(
  mesh: THREE.Mesh,
  basePart: DetectedPart | undefined,
  regionParts: DetectedPart[],
  variation: ModelVariation | null,
  baselineMaterials: Map<string, BaselineMaterialInfo>,
  textureLookup: Map<string, ImportedTexture>,
  options: { selectedPartId?: string | null; selectedPartIds?: string[]; maxAnisotropy?: number } = {}
): void {
  const { selectedPartId = null, selectedPartIds = [], maxAnisotropy = 4 } = options;
  const selectedSet = new Set<string>(selectedPartIds);
  if (selectedPartId) selectedSet.add(selectedPartId);
  const mat = (
    Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
  ) as THREE.MeshStandardMaterial | undefined;
  if (!mat || !(mat instanceof THREE.MeshStandardMaterial)) return;

  const geom = mesh.geometry;
  const uvAttr = geom.attributes.uv;
  const indexAttr = geom.index;
  const baseline = basePart ? baselineMaterials.get(basePart.id) : undefined;

  // Detect whether mesh uses a non-tiled [0..1] UV atlas (photogrammetry / character GLBs)
  // vs tiled/repeating UVs (e.g. ExtrudeGeometry, CAD walls, repeat > 1) where UV painting would tile!
  let useUvAtlasPath = false;
  if (uvAttr) {
    const baseMap = baseline?.map;
    const isTiledMap =
      Boolean(baseMap) &&
      (Math.abs(baseMap!.repeat.x - 1) > 0.02 || Math.abs(baseMap!.repeat.y - 1) > 0.02);

    if (!isTiledMap) {
      let outsideUnit = 0;
      const sampleCount = Math.min(uvAttr.count, 300);
      const step = Math.max(1, Math.floor(uvAttr.count / sampleCount));
      for (let i = 0; i < uvAttr.count; i += step) {
        const u = uvAttr.getX(i);
        const v = uvAttr.getY(i);
        if (u < -0.02 || u > 1.02 || v < -0.02 || v > 1.02) {
          outsideUnit += 1;
        }
      }
      useUvAtlasPath = outsideUnit <= sampleCount * 0.02;
    }
  }

  // PATH A: Non-tiled [0..1] UV-atlas mesh -> Non-destructive UV-masked CanvasTexture compositing!
  if (uvAttr && useUvAtlasPath) {
    const entry = getOrCreateCompositeEntry(mesh.uuid, baseline, maxAnisotropy);
    if (!entry) return;

    const { width, height, flipY, basePixels, ctx, maskCtx, texture } = entry;
    const outImg = ctx.createImageData(width, height);
    const out = outImg.data;

    // 1. Start from pristine original base pixels (optionally tinted if basePart itself is unlocked & varied!)
    const baseAssignment = basePart ? variation?.assignments[basePart.id] : undefined;
    const baseTargetHex = (baseAssignment?.hex || basePart?.initialHex || '#FFFFFF').toUpperCase();
    const baseIsOriginal =
      !basePart ||
      basePart.locked ||
      !baseAssignment ||
      perceptualColorDist(...hexToRgb(baseTargetHex), ...hexToRgb(basePart.initialHex)) < 18;

    if (baseIsOriginal) {
      out.set(basePixels);
    } else {
      const [br, bg, bb] = hexToRgb(baseTargetHex);
      let sumLum = 0;
      const totalPx = width * height;
      for (let i = 0; i < basePixels.length; i += 4) {
        sumLum += 0.299 * basePixels[i] + 0.587 * basePixels[i + 1] + 0.114 * basePixels[i + 2];
      }
      const meanLum = Math.max(20, sumLum / Math.max(1, totalPx));
      for (let i = 0; i < basePixels.length; i += 4) {
        const lum = 0.299 * basePixels[i] + 0.587 * basePixels[i + 1] + 0.114 * basePixels[i + 2];
        const shade = Math.max(0.42, Math.min(1.18, (232 + (lum - meanLum) * 0.85) / 255));
        out[i] = Math.min(255, Math.round(br * shade));
        out[i + 1] = Math.min(255, Math.round(bg * shade));
        out[i + 2] = Math.min(255, Math.round(bb * shade));
        out[i + 3] = basePixels[i + 3];
      }
    }

    // 2. Paint each saved non-destructive surface region onto ONLY its UV triangles!
    for (const region of regionParts) {
      const tris = region.triangleIndices;
      if (!tris || tris.length === 0) continue;

      const assignment = variation?.assignments[region.id];
      const targetHex = (assignment?.hex || region.customHex || region.initialHex).toUpperCase();
      const assignedTex = assignment?.textureId
        ? textureLookup.get(assignment.textureId) ?? null
        : null;
      const fabricLuma = assignedTex ? getOrCreateFabricLuma(assignedTex) : null;

      const isSelectedRegion = selectedSet.has(region.id);
      const [tr, tg, tb] = hexToRgb(targetHex);

      // Rasterize region's UV triangles onto maskCanvas with 2.5px dilation bleed for seamless edges
      maskCtx.clearRect(0, 0, width, height);
      maskCtx.fillStyle = '#FFFFFF';
      maskCtx.strokeStyle = '#FFFFFF';
      maskCtx.lineWidth = 2.5;
      maskCtx.lineJoin = 'round';

      maskCtx.beginPath();
      for (let k = 0; k < tris.length; k += 1) {
        const t = tris[k];
        const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
        const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

        // Clamp [0..1] directly so u=1.0 or v=1.0 NEVER wraps around to 0.0!
        const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
        const u0 = clamp01(uvAttr.getX(i0)) * width;
        const v0 = (flipY ? 1 - clamp01(uvAttr.getY(i0)) : clamp01(uvAttr.getY(i0))) * height;
        const u1 = clamp01(uvAttr.getX(i1)) * width;
        const v1 = (flipY ? 1 - clamp01(uvAttr.getY(i1)) : clamp01(uvAttr.getY(i1))) * height;
        const u2 = clamp01(uvAttr.getX(i2)) * width;
        const v2 = (flipY ? 1 - clamp01(uvAttr.getY(i2)) : clamp01(uvAttr.getY(i2))) * height;

        maskCtx.moveTo(u0, v0);
        maskCtx.lineTo(u1, v1);
        maskCtx.lineTo(u2, v2);
        maskCtx.closePath();
      }
      maskCtx.fill();
      maskCtx.stroke();

      const maskData = maskCtx.getImageData(0, 0, width, height).data;

      // Measure mean original luminance inside THIS region so shadows/folds stay crisp and bright!
      let sumLum = 0;
      let maskCount = 0;
      for (let p = 0; p < width * height; p += 1) {
        const off = p * 4;
        if (maskData[off + 3] > 28) {
          sumLum += 0.299 * basePixels[off] + 0.587 * basePixels[off + 1] + 0.114 * basePixels[off + 2];
          maskCount += 1;
        }
      }
      const meanLum = Math.max(22, sumLum / Math.max(1, maskCount));

      // Blend recoloured pixels inside the UV mask
      for (let py = 0; py < height; py += 1) {
        const rowOff = py * width;
        for (let px = 0; px < width; px += 1) {
          const off = (rowOff + px) * 4;
          const alpha = maskData[off + 3];
          if (alpha < 12) continue;

          const baseLum =
            0.299 * basePixels[off] + 0.587 * basePixels[off + 1] + 0.114 * basePixels[off + 2];
          let shade = Math.max(0.38, Math.min(1.18, (232 + (baseLum - meanLum) * 0.9) / 255));

          if (fabricLuma) {
            const fx = (px * 2) % fabricLuma.width;
            const fy = (py * 2) % fabricLuma.height;
            const fabFactor = fabricLuma.luma[fy * fabricLuma.width + fx] / 235;
            shade = Math.max(0.35, Math.min(1.22, shade * fabFactor));
          }

          let nr = Math.min(255, Math.round(tr * shade));
          let ng = Math.min(255, Math.round(tg * shade));
          let nb = Math.min(255, Math.round(tb * shade));

          // Subtle golden highlight rim when this saved region is selected in the UI
          if (isSelectedRegion) {
            nr = Math.min(255, Math.round(nr * 0.84 + 245 * 0.16));
            ng = Math.min(255, Math.round(ng * 0.84 + 158 * 0.16));
            nb = Math.min(255, Math.round(nb * 0.84 + 11 * 0.16));
          }

          if (alpha >= 245) {
            out[off] = nr;
            out[off + 1] = ng;
            out[off + 2] = nb;
          } else {
            const w = alpha / 255;
            const inv = 1 - w;
            out[off] = Math.round(out[off] * inv + nr * w);
            out[off + 1] = Math.round(out[off + 1] * inv + ng * w);
            out[off + 2] = Math.round(out[off + 2] * inv + nb * w);
          }
        }
      }
    }

    ctx.putImageData(outImg, 0, 0);
    texture.needsUpdate = true;

    mat.map = texture;
    mat.vertexColors = false;
    mat.color.set('#FFFFFF');
    if (baseline) {
      mat.roughness = baseline.roughness;
      mat.metalness = baseline.metalness;
    }
    mat.emissive.set('#000000');
    mat.emissiveIntensity = 0;
    mat.needsUpdate = true;
    return;
  }

  // PATH B: Tiled-UV or UV-less mesh -> Crisp non-destructive per-triangle vertex colours on the SINGLE unsplit mesh!
  const posAttr = geom.attributes.position;
  if (!posAttr) return;

  // Ensure non-indexed vertices on this single mesh once so triangle edges stay razor-sharp
  if (geom.index) {
    const nonIndexed = geom.toNonIndexed();
    mesh.geometry.dispose();
    mesh.geometry = nonIndexed;
  }

  const finalGeom = mesh.geometry;
  const finalPos = finalGeom.attributes.position;
  const triCount = Math.floor(finalPos.count / 3);
  let colorAttr = finalGeom.attributes.color as THREE.BufferAttribute | undefined;
  if (!colorAttr || colorAttr.count !== finalPos.count) {
    colorAttr = new THREE.BufferAttribute(new Float32Array(finalPos.count * 3), 3);
    finalGeom.setAttribute('color', colorAttr);
  }

  const baseAssignment = basePart ? variation?.assignments[basePart.id] : undefined;
  const baseHex =
    basePart && !basePart.locked && baseAssignment?.hex
      ? baseAssignment.hex
      : basePart?.initialHex || (baseline?.color ? `#${baseline.color.getHexString()}` : '#CCCCCC');
  const baseCol = new THREE.Color(baseHex);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < finalPos.count; i += 1) {
    colorAttr.setXYZ(i, baseCol.r, baseCol.g, baseCol.b);
  }

  let appliedRegionTex: ImportedTexture | null = null;
  for (const region of regionParts) {
    const tris = region.triangleIndices;
    if (!tris) continue;
    const assignment = variation?.assignments[region.id];
    const targetHex = (assignment?.hex || region.customHex || region.initialHex).toUpperCase();
    if (!appliedRegionTex && assignment?.textureId) {
      appliedRegionTex = textureLookup.get(assignment.textureId) ?? null;
    }
    tmpCol.set(targetHex);
    for (let k = 0; k < tris.length; k += 1) {
      const t = tris[k];
      if (t < 0 || t >= triCount) continue;
      const baseV = t * 3;
      colorAttr.setXYZ(baseV, tmpCol.r, tmpCol.g, tmpCol.b);
      colorAttr.setXYZ(baseV + 1, tmpCol.r, tmpCol.g, tmpCol.b);
      colorAttr.setXYZ(baseV + 2, tmpCol.r, tmpCol.g, tmpCol.b);
    }
  }

  colorAttr.needsUpdate = true;
  mat.map = appliedRegionTex ? appliedRegionTex.texture : null;
  mat.vertexColors = true;
  mat.color.set('#FFFFFF');
  mat.emissive.set('#000000');
  mat.emissiveIntensity = 0;
  mat.needsUpdate = true;
}

export function disposeSurfaceRegionCache(): void {
  compositeTextureCache.forEach((entry) => {
    entry.texture.dispose();
  });
  compositeTextureCache.clear();
  fabricPixelCache.clear();
}

export function suggestRegionName(
  aiHintLabel: string | null,
  avgHex: string,
  existingParts: DetectedPart[]
): string {
  const base =
    aiHintLabel && aiHintLabel.trim()
      ? aiHintLabel
          .trim()
          .split(/\s+/)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(' ')
      : `${getNearestColorName(avgHex)} Region`;

  const existingNames = new Set(existingParts.map((p) => p.name.toLowerCase()));
  if (!existingNames.has(base.toLowerCase())) return base;

  let n = 2;
  while (existingNames.has(`${base} ${n}`.toLowerCase())) n += 1;
  return `${base} ${n}`;
}
