import * as THREE from 'three';
import { getNearestColorName, hexToRgb } from './modelAnalyzer';

export type CardinalViewName = 'front' | 'right' | 'back' | 'left';

export interface CapturedView {
  view: CardinalViewName;
  dataUrl: string;
  /** Column-major 4x4 (projectionMatrix * matrixWorldInverse) for exact 3D -> 2D projection */
  viewProjMatrix: number[];
  /** Unit vector pointing FROM the model TOWARD the camera for visibility weighting */
  cameraDir: [number, number, number];
}

export interface AiViewBox {
  visible: boolean;
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
}

export interface AiDetectedPartSpec {
  name: string;
  dominantHex: string;
  priority: number;
  views: Record<CardinalViewName, AiViewBox>;
}

export interface AiSegmentationResponse {
  objectSummary: string;
  parts: AiDetectedPartSpec[];
}

/**
 * Calls the server-side /api/ai-segment endpoint (free-tier Gemini Flash vision)
 * with 4 orthographic studio views to detect either ALL semantic parts or a specific
 * named part (e.g. "hat", "boots", "coat", "beard") on a single-mesh 3D model.
 */
export async function requestAiMultiViewSegmentation(
  views: CapturedView[],
  modelName: string,
  targetQuery?: string
): Promise<AiSegmentationResponse> {
  const res = await fetch('/api/ai-segment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      modelName,
      targetQuery: targetQuery?.trim() || '',
      views: views.map((v) => ({ view: v.view, dataUrl: v.dataUrl })),
    }),
  });

  const json = (await res.json()) as AiSegmentationResponse & { error?: string };
  if (!res.ok) {
    throw new Error(json.error || `AI segmentation failed (HTTP ${res.status})`);
  }
  if (!Array.isArray(json.parts) || json.parts.length === 0) {
    throw new Error(
      targetQuery
        ? `AI could not locate "${targetQuery}" in the 4 viewport angles. Try a broader term.`
        : 'AI did not return any distinct parts for this model.'
    );
  }
  return json;
}

function readTexturePixels(
  map: THREE.Texture | null
): { pixels: Uint8ClampedArray; w: number; h: number; flipY: boolean } | null {
  if (!map || !map.image) return null;
  try {
    const w = 256;
    const h = 256;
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

function buildSubMeshFromTriangles(
  mesh: THREE.Mesh,
  tris: number[],
  name: string,
  dominantHex?: string
): THREE.Mesh | null {
  if (tris.length === 0) return null;
  const geom = mesh.geometry;
  const pos = geom.attributes.position;
  const indexAttr = geom.index;
  const normAttr = geom.attributes.normal;
  const uvAttr = geom.attributes.uv;
  const colorAttr = geom.attributes.color;
  const baseMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;

  const subGeom = new THREE.BufferGeometry();
  const positions = new Float32Array(tris.length * 9);
  const normals = normAttr ? new Float32Array(tris.length * 9) : null;
  const uvs = uvAttr ? new Float32Array(tris.length * 6) : null;
  const colors = colorAttr ? new Float32Array(tris.length * 9) : null;

  for (let k = 0; k < tris.length; k += 1) {
    const t = tris[k];
    for (let v = 0; v < 3; v += 1) {
      const srcIdx = indexAttr ? indexAttr.getX(t * 3 + v) : t * 3 + v;
      const pOut = (k * 3 + v) * 3;
      positions[pOut] = pos.getX(srcIdx);
      positions[pOut + 1] = pos.getY(srcIdx);
      positions[pOut + 2] = pos.getZ(srcIdx);

      if (normals && normAttr) {
        normals[pOut] = normAttr.getX(srcIdx);
        normals[pOut + 1] = normAttr.getY(srcIdx);
        normals[pOut + 2] = normAttr.getZ(srcIdx);
      }
      if (uvs && uvAttr) {
        const uOut = (k * 3 + v) * 2;
        uvs[uOut] = uvAttr.getX(srcIdx);
        uvs[uOut + 1] = uvAttr.getY(srcIdx);
      }
      if (colors && colorAttr) {
        colors[pOut] = colorAttr.getX(srcIdx);
        colors[pOut + 1] = colorAttr.getY(srcIdx);
        colors[pOut + 2] = colorAttr.getZ(srcIdx);
      }
    }
  }

  subGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  if (normals) {
    subGeom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  } else {
    subGeom.computeVertexNormals();
  }
  if (uvs) {
    subGeom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  if (colors) {
    subGeom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  subGeom.computeBoundingBox();
  subGeom.computeBoundingSphere();

  const clonedMat = baseMat.clone();
  if (dominantHex) {
    clonedMat.userData = {
      ...(clonedMat.userData || {}),
      detectedZoneHex: dominantHex,
    };
  }

  const subMesh = new THREE.Mesh(subGeom, clonedMat);
  subMesh.name = name;
  subMesh.position.copy(mesh.position);
  subMesh.rotation.copy(mesh.rotation);
  subMesh.scale.copy(mesh.scale);
  subMesh.castShadow = true;
  subMesh.receiveShadow = true;
  return subMesh;
}

/**
 * Projects every 3D triangle of the model into the 4 orthographic AI views,
 * scores each triangle against the AI's semantic bounding boxes + dominant colour,
 * and splits the mesh(es) into real independently selectable/recolourable 3D parts!
 *
 * - In `singlePartMode` (e.g. "Hat"): extracts the requested part cleanly out of
 *   the current mesh(es) while leaving the rest of the model intact so users can
 *   either vary ONLY the Hat or chain-extract Hat -> Coat -> Boots!
 * - In `fullPartsMode`: segments the entire mesh into every AI-identified part.
 */
export function applyAiMultiViewSegmentationToRoot(
  root: THREE.Group,
  views: CapturedView[],
  aiParts: AiDetectedPartSpec[],
  singlePartMode: boolean
): { extractedNames: string[]; totalSplitMeshes: number } {
  root.updateMatrixWorld(true);

  const viewMatrices = views.map((v) => ({
    view: v.view,
    mat: new THREE.Matrix4().fromArray(v.viewProjMatrix),
    dir: new THREE.Vector3(...v.cameraDir),
  }));

  const targetMeshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      targetMeshes.push(obj);
    }
  });

  const parsedParts = aiParts.map((p) => {
    const cleanHex = /^#[0-9A-Fa-f]{6}$/.test(p.dominantHex || '')
      ? p.dominantHex.toUpperCase()
      : '#CCCCCC';
    return {
      ...p,
      cleanHex,
      rgb: hexToRgb(cleanHex),
      priorityWeight: Math.max(1, Math.min(10, p.priority || 5)),
    };
  });

  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const centroid = new THREE.Vector3();
  const proj = new THREE.Vector3();

  const extractedNamesSet = new Set<string>();
  let totalSplitMeshes = 0;

  for (const mesh of targetMeshes) {
    const geom = mesh.geometry;
    const pos = geom?.attributes.position;
    if (!geom || !pos) continue;

    const indexAttr = geom.index;
    const uvAttr = geom.attributes.uv;
    const triCount = Math.floor(indexAttr ? indexAttr.count / 3 : pos.count / 3);
    if (triCount < 4) continue;

    const baseMat = (
      Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    ) as THREE.MeshStandardMaterial & { map?: THREE.Texture | null };
    const texData = readTexturePixels(baseMat?.map ?? null);

    // Buckets: 0..parsedParts.length-1 for AI parts, last bucket = remainder ("Rest")
    const restIndex = parsedParts.length;
    const buckets: number[][] = Array.from({ length: parsedParts.length + 1 }, () => []);
    const bucketR = new Float64Array(parsedParts.length + 1);
    const bucketG = new Float64Array(parsedParts.length + 1);
    const bucketB = new Float64Array(parsedParts.length + 1);

    const worldMatrix = mesh.matrixWorld;

    for (let t = 0; t < triCount; t += 1) {
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

      v0.fromBufferAttribute(pos, i0).applyMatrix4(worldMatrix);
      v1.fromBufferAttribute(pos, i1).applyMatrix4(worldMatrix);
      v2.fromBufferAttribute(pos, i2).applyMatrix4(worldMatrix);
      centroid.copy(v0).add(v1).add(v2).multiplyScalar(1 / 3);

      // Sample baked UV pixel colour if available
      let hasTexColor = false;
      let tr = 200;
      let tg = 200;
      let tb = 200;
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
        tr = texData.pixels[off];
        tg = texData.pixels[off + 1];
        tb = texData.pixels[off + 2];
        hasTexColor = true;
      }

      // Project triangle centroid into all 4 orthographic views (0..1000 space)
      const projectedCoords: Record<CardinalViewName, { x: number; y: number }> = {
        front: { x: 500, y: 500 },
        right: { x: 500, y: 500 },
        back: { x: 500, y: 500 },
        left: { x: 500, y: 500 },
      };

      for (const vm of viewMatrices) {
        proj.copy(centroid).applyMatrix4(vm.mat);
        projectedCoords[vm.view] = {
          x: (proj.x * 0.5 + 0.5) * 1000,
          y: (1 - (proj.y * 0.5 + 0.5)) * 1000,
        };
      }

      let bestPartIdx = restIndex;
      let bestScore = singlePartMode ? 0.58 : 0.35;

      for (let pIdx = 0; pIdx < parsedParts.length; pIdx += 1) {
        const spec = parsedParts[pIdx];
        let visibleCount = 0;
        let insideCount = 0;
        let centerScoreSum = 0;
        let outsidePenalty = 0;

        for (const vm of viewMatrices) {
          const box = spec.views[vm.view];
          if (!box || !box.visible) continue;
          visibleCount += 1;

          const { x, y } = projectedCoords[vm.view];
          const pad = singlePartMode ? 8 : 14;
          const bw = Math.max(20, box.xmax - box.xmin);
          const bh = Math.max(20, box.ymax - box.ymin);

          if (
            x >= box.xmin - pad &&
            x <= box.xmax + pad &&
            y >= box.ymin - pad &&
            y <= box.ymax + pad
          ) {
            insideCount += 1;
            const cx = (box.xmin + box.xmax) * 0.5;
            const cy = (box.ymin + box.ymax) * 0.5;
            const nx = Math.abs(x - cx) / (bw * 0.5 + pad);
            const ny = Math.abs(y - cy) / (bh * 0.5 + pad);
            centerScoreSum += Math.max(0.15, 1 - 0.38 * Math.hypot(nx, ny));
          } else {
            // Distance outside box — strict visual-hull rejection!
            const dx = x < box.xmin ? box.xmin - x : x > box.xmax ? x - box.xmax : 0;
            const dy = y < box.ymin ? box.ymin - y : y > box.ymax ? y - box.ymax : 0;
            outsidePenalty += Math.hypot(dx, dy) / 140;
          }
        }

        if (visibleCount === 0) continue;
        const hullRatio = insideCount / visibleCount;

        // Require triangle to fall inside the 3D visual hull across views!
        if (singlePartMode) {
          // Strict 3D visual-hull intersection: must be inside nearly all visible views (e.g. 4/4 or 3/4)
          if (visibleCount >= 3 && insideCount < visibleCount - 1) continue;
          if (visibleCount === 2 && insideCount < 2) continue;
          if (outsidePenalty > 0.45) continue;
        } else {
          if (hullRatio < 0.65 || outsidePenalty > 0.85) continue;
        }

        // Small-area specificity bonus: tighter boxes (like Hat, Belt, Face) beat huge boxes (Coat)
        let avgBoxArea = 0;
        for (const vm of viewMatrices) {
          const box = spec.views[vm.view];
          if (box && box.visible) {
            avgBoxArea +=
              (Math.max(10, box.xmax - box.xmin) * Math.max(10, box.ymax - box.ymin)) /
              1_000_000;
          }
        }
        avgBoxArea /= visibleCount;
        const specificityBonus = Math.min(0.42, 0.08 / Math.max(0.04, avgBoxArea));

        // Optional colour affinity when model has baked texture
        let colorScore = 0;
        if (hasTexColor) {
          const [pr, pg, pb] = spec.rgb;
          const dist = Math.hypot(tr - pr, tg - pg, tb - pb) / 441.67; // 0..1
          colorScore = (1 - dist) * (singlePartMode ? 0.25 : 0.42);
        }

        const totalScore =
          hullRatio * 0.72 +
          (centerScoreSum / visibleCount) * 0.25 +
          specificityBonus +
          spec.priorityWeight * 0.03 +
          colorScore -
          outsidePenalty * 0.6;

        if (totalScore > bestScore) {
          bestScore = totalScore;
          bestPartIdx = pIdx;
        }
      }

      buckets[bestPartIdx].push(t);
      bucketR[bestPartIdx] += tr;
      bucketG[bestPartIdx] += tg;
      bucketB[bestPartIdx] += tb;
    }

    // Count how many non-empty buckets we produced for this mesh
    const nonEmptyCount = buckets.filter((b) => b.length > 0).length;
    if (nonEmptyCount <= 1) continue;

    // Build replacement sub-meshes
    const newChildren: THREE.Mesh[] = [];
    for (let bIdx = 0; bIdx < buckets.length; bIdx += 1) {
      const tris = buckets[bIdx];
      if (tris.length === 0) continue;

      const avgHex =
        texData && tris.length > 0
          ? `#${[
              Math.round(bucketR[bIdx] / tris.length),
              Math.round(bucketG[bIdx] / tris.length),
              Math.round(bucketB[bIdx] / tris.length),
            ]
              .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
              .join('')
              .toUpperCase()}`
          : bIdx < parsedParts.length
            ? parsedParts[bIdx].cleanHex
            : undefined;

      const label =
        bIdx < parsedParts.length
          ? parsedParts[bIdx].name
          : singlePartMode
            ? mesh.name || 'Remaining Body'
            : `${getNearestColorName(avgHex || '#CCCCCC')} Body`;

      const child = buildSubMeshFromTriangles(mesh, tris, label, avgHex);
      if (child) {
        newChildren.push(child);
        if (bIdx < parsedParts.length) {
          extractedNamesSet.add(parsedParts[bIdx].name);
        }
      }
    }

    if (newChildren.length > 1 && mesh.parent) {
      const parent = mesh.parent;
      parent.remove(mesh);
      newChildren.forEach((c) => parent.add(c));
      mesh.geometry.dispose();
      totalSplitMeshes += newChildren.length;
    }
  }

  return {
    extractedNames: Array.from(extractedNamesSet),
    totalSplitMeshes,
  };
}
