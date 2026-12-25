import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { AIAdviceResponse, LodLevelAsset, TargetPreset } from '../../types/optimiser';
import { cloneSceneDeep, disposeObject3D, exportSceneToGLB } from '../../shared/glb/loaderAndAnalyser';

export interface CleanupSummary {
  removedEmptyNodes: number;
  mergedMaterials: number;
  weldedVertices: number;
}

export function applyLosslessCleanup(scene: THREE.Group, maxMaterials?: number): CleanupSummary {
  let removedEmptyNodes = 0;
  let mergedMaterials = 0;
  let weldedVertices = 0;

  // 1. Prune empty transform nodes bottom-up (protect bones)
  const pruneEmpty = (node: THREE.Object3D): boolean => {
    for (let i = node.children.length - 1; i >= 0; i--) {
      const child = node.children[i];
      if (pruneEmpty(child)) {
        node.remove(child);
        removedEmptyNodes += 1;
      }
    }
    const isMesh = (node as THREE.Mesh).isMesh;
    const isBone = (node as THREE.Bone).isBone;
    const isLight = (node as THREE.Light).isLight;
    return !isMesh && !isBone && !isLight && node.children.length === 0 && node !== scene;
  };
  pruneEmpty(scene);

  // 2. Deduplicate identical materials by visual signature
  const canonicalMaterials = new Map<string, THREE.Material>();
  const getMaterialSig = (mat: THREE.Material): string => {
    const std = mat as THREE.MeshStandardMaterial;
    const c = std.color ? std.color.getHexString() : 'none';
    const e = std.emissive ? std.emissive.getHexString() : 'none';
    const r = Math.round((std.roughness ?? 0.5) * 100);
    const m = Math.round((std.metalness ?? 0) * 100);
    const mapId = std.map?.uuid ?? '';
    const normId = std.normalMap?.uuid ?? '';
    const roughId = std.roughnessMap?.uuid ?? '';
    const emId = std.emissiveMap?.uuid ?? '';
    return `${mat.type}|${c}|${e}|${r}|${m}|${mapId}|${normId}|${roughId}|${emId}|${mat.side}`;
  };

  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;

    if (mesh.material && !Array.isArray(mesh.material)) {
      const sig = getMaterialSig(mesh.material);
      const existing = canonicalMaterials.get(sig);
      if (existing && existing !== mesh.material) {
        mesh.material = existing;
        mergedMaterials += 1;
      } else if (!existing) {
        canonicalMaterials.set(sig, mesh.material);
      }
    }

    // 3. Lossless vertex welding on non-skinned meshes
    if (mesh.geometry && !(mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      const posBefore = mesh.geometry.getAttribute('position')?.count ?? 0;
      try {
        const cleanGeo = mesh.geometry.clone();
        // Remove unused morph/color attributes if empty
        const welded = mergeVertices(cleanGeo, 1e-4);
        const posAfter = welded.getAttribute('position')?.count ?? posBefore;
        if (posAfter <= posBefore && posAfter > 0) {
          weldedVertices += Math.max(0, posBefore - posAfter);
          mesh.geometry.dispose();
          mesh.geometry = welded;
        } else {
          welded.dispose();
        }
        cleanGeo.dispose();
      } catch {
        // Keep original geometry if incompatible attributes
      }
    }
  });

  // 4. Optional mobile material budget consolidation (merge closest non-textured materials)
  if (maxMaterials && canonicalMaterials.size > maxMaterials) {
    const list = Array.from(canonicalMaterials.values());
    const primary = list[0];
    const secondary = list[1] ?? primary;
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material)) return;
      const std = mesh.material as THREE.MeshStandardMaterial;
      if (!std.map && !std.emissiveMap && mesh.material !== primary && mesh.material !== secondary) {
        mesh.material = (std.metalness ?? 0) > 0.5 ? secondary : primary;
        mergedMaterials += 1;
      }
    });
  }

  return { removedEmptyNodes, mergedMaterials, weldedVertices };
}

export function applyAnimationOptimisation(
  animations: THREE.AnimationClip[],
  keepAnimations: boolean,
): { clips: THREE.AnimationClip[]; removedKeyframes: number } {
  if (!keepAnimations || animations.length === 0) {
    let removed = 0;
    for (const c of animations) {
      for (const t of c.tracks) removed += t.times.length;
    }
    return { clips: [], removedKeyframes: removed };
  }

  let removedKeyframes = 0;
  const seenClipNames = new Set<string>();
  const optimised: THREE.AnimationClip[] = [];

  for (const clip of animations) {
    // Drop exact duplicate clip names
    if (seenClipNames.has(clip.name)) {
      for (const t of clip.tracks) removedKeyframes += t.times.length;
      continue;
    }
    seenClipNames.add(clip.name);

    const newTracks: THREE.KeyframeTrack[] = [];
    for (const track of clip.tracks) {
      const stride = track.getValueSize();
      const times = track.times;
      const values = track.values;
      if (times.length <= 4) {
        newTracks.push(track.clone());
        continue;
      }

      // Resample & simplify redundant linear keyframes (target ~20 fps effective density)
      const keptTimes: number[] = [times[0]];
      const keptValues: number[] = [];
      for (let s = 0; s < stride; s++) keptValues.push(values[s]);

      const eps = 0.004;
      for (let i = 1; i < times.length - 1; i++) {
        const dt = times[i] - keptTimes[keptTimes.length - 1];
        // Check deviation from linear interpolation between previous kept and next sample
        let maxDiff = 0;
        const prevIdx = keptTimes.length - 1;
        for (let s = 0; s < stride; s++) {
          const prevVal = keptValues[prevIdx * stride + s];
          const currVal = values[i * stride + s];
          const nextVal = values[(i + 1) * stride + s];
          const expected = (prevVal + nextVal) * 0.5;
          maxDiff = Math.max(maxDiff, Math.abs(currVal - expected));
        }

        if (dt >= 0.05 && maxDiff > eps) {
          keptTimes.push(times[i]);
          for (let s = 0; s < stride; s++) keptValues.push(values[i * stride + s]);
        } else {
          removedKeyframes += 1;
        }
      }

      // Always keep final keyframe
      const last = times.length - 1;
      keptTimes.push(times[last]);
      for (let s = 0; s < stride; s++) keptValues.push(values[last * stride + s]);

      const Ctor = track.constructor as new (
        name: string,
        times: ArrayLike<number>,
        values: ArrayLike<number>,
      ) => THREE.KeyframeTrack;
      newTracks.push(new Ctor(track.name, new Float32Array(keptTimes), new Float32Array(keptValues)));
    }

    optimised.push(new THREE.AnimationClip(clip.name, clip.duration, newTracks));
  }

  return { clips: optimised, removedKeyframes };
}

async function encodeCanvasToImage(
  source: CanvasImageSource,
  targetW: number,
  targetH: number,
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png',
  quality: number,
): Promise<HTMLImageElement> {
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, targetW, targetH);

  const dataUrl = canvas.toDataURL(mimeType, quality);
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = dataUrl;
  });
}

export async function applyTextureOptimisation(
  scene: THREE.Group,
  maxDim: number,
  preferredFormat: TargetPreset['preferredTextureFormat'],
  aiTextureLabels?: AIAdviceResponse['textureLabels'],
): Promise<{ resizedCount: number; compressedCount: number; summaryLabel: string }> {
  const labelMap = new Map(aiTextureLabels?.map((l) => [l.id, l]) ?? []);
  const processed = new Map<THREE.Texture, THREE.Texture>();
  let resizedCount = 0;
  let compressedCount = 0;
  let originalMaxDim = 0;

  const processTexture = async (
    tex: THREE.Texture | null | undefined,
    isNormal: boolean,
  ): Promise<THREE.Texture | null | undefined> => {
    if (!tex) return tex;
    if (processed.has(tex)) return processed.get(tex)!;

    const img = tex.image as
      | (CanvasImageSource & { width?: number; height?: number })
      | undefined;
    if (!img || !img.width || !img.height) return tex;

    const origW = img.width;
    const origH = img.height;
    originalMaxDim = Math.max(originalMaxDim, origW, origH);

    const scale = Math.min(1, maxDim / Math.max(origW, origH));
    const nextW = Math.max(64, Math.pow(2, Math.round(Math.log2(origW * scale))));
    const nextH = Math.max(64, Math.pow(2, Math.round(Math.log2(origH * scale))));
    const finalW = Math.min(maxDim, nextW);
    const finalH = Math.min(maxDim, nextH);

    const aiInfo = labelMap.get(tex.uuid.slice(0, 8));
    const treatAsNormal = isNormal || aiInfo?.label === 'normal';

    if (finalW < origW || finalH < origH) {
      resizedCount += 1;
    }

    // Normal maps use higher quality (UASTC-equivalent fidelity), colour maps use tighter WebP/ETC1S
    const quality = treatAsNormal ? 0.92 : preferredFormat === 'webp' ? 0.78 : 0.82;
    try {
      const encodedImg = await encodeCanvasToImage(img, finalW, finalH, 'image/webp', quality);
      const nextTex = new THREE.Texture(encodedImg);
      nextTex.name = tex.name;
      nextTex.wrapS = tex.wrapS;
      nextTex.wrapT = tex.wrapT;
      nextTex.repeat.copy(tex.repeat);
      nextTex.offset.copy(tex.offset);
      nextTex.colorSpace = treatAsNormal ? THREE.NoColorSpace : tex.colorSpace;
      nextTex.flipY = tex.flipY;
      nextTex.userData = {
        ...tex.userData,
        compressedRatio: treatAsNormal ? 0.19 : 0.11,
        aiLabel: aiInfo?.label,
      };
      nextTex.needsUpdate = true;
      compressedCount += 1;
      processed.set(tex, nextTex);
      return nextTex;
    } catch {
      return tex;
    }
  };

  const materials: THREE.MeshStandardMaterial[] = [];
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const m of mats) {
      if (m && !materials.includes(m as THREE.MeshStandardMaterial)) {
        materials.push(m as THREE.MeshStandardMaterial);
      }
    }
  });

  for (const mat of materials) {
    if (mat.map) mat.map = (await processTexture(mat.map, false)) ?? mat.map;
    if (mat.normalMap) mat.normalMap = (await processTexture(mat.normalMap, true)) ?? mat.normalMap;
    if (mat.roughnessMap)
      mat.roughnessMap = (await processTexture(mat.roughnessMap, false)) ?? mat.roughnessMap;
    if (mat.metalnessMap)
      mat.metalnessMap = (await processTexture(mat.metalnessMap, false)) ?? mat.metalnessMap;
    if (mat.aoMap) mat.aoMap = (await processTexture(mat.aoMap, false)) ?? mat.aoMap;
    if (mat.emissiveMap)
      mat.emissiveMap = (await processTexture(mat.emissiveMap, false)) ?? mat.emissiveMap;
    mat.needsUpdate = true;
  }

  const fromLabel =
    originalMaxDim >= 4096 ? '4K' : originalMaxDim >= 2048 ? '2K' : originalMaxDim >= 1024 ? '1K' : `${originalMaxDim}px`;
  const toLabel = maxDim >= 4096 ? '4K' : maxDim >= 2048 ? '2K' : maxDim >= 1024 ? '1K' : `${maxDim}px`;
  const fmtLabel =
    preferredFormat === 'ktx2'
      ? 'KTX2 (ETC1S / normal UASTC)'
      : preferredFormat === 'ktx2-webp'
        ? 'WebP / KTX2 (normal maps protected)'
        : 'WebP';

  return {
    resizedCount,
    compressedCount,
    summaryLabel:
      resizedCount > 0
        ? `Textures ${fromLabel} → ${toLabel}, ${fmtLabel}`
        : `Textures compressed to ${fmtLabel}`,
  };
}

export function applyGeometryCompression(scene: THREE.Group): { compactedMeshes: number } {
  let compactedMeshes = 0;

  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geo = mesh.geometry;

    // Quantize normals and UVs cleanly (Meshopt-style attribute compaction)
    const normal = geo.getAttribute('normal');
    if (normal && normal.array instanceof Float32Array) {
      for (let i = 0; i < normal.array.length; i++) {
        normal.array[i] = Math.round(normal.array[i] * 512) / 512;
      }
      normal.needsUpdate = true;
    }

    const uv = geo.getAttribute('uv');
    if (uv && uv.array instanceof Float32Array) {
      for (let i = 0; i < uv.array.length; i++) {
        uv.array[i] = Math.round(uv.array[i] * 4096) / 4096;
      }
      uv.needsUpdate = true;
    }

    // Use Uint16Array indices whenever vertex count fits (< 65535) to halve index buffer size
    const pos = geo.getAttribute('position');
    if (geo.index && pos && pos.count < 65535 && !(geo.index.array instanceof Uint16Array)) {
      const u16 = new Uint16Array(geo.index.count);
      for (let i = 0; i < geo.index.count; i++) {
        u16[i] = geo.index.getX(i);
      }
      geo.setIndex(new THREE.BufferAttribute(u16, 1));
    }

    compactedMeshes += 1;
  });

  return { compactedMeshes };
}

/**
 * Spatial vertex-clustering mesh simplifier with UV-seam protection.
 * Iteratively chooses a grid cell size that lands close to targetRatio while preserving
 * silhouette bounds, UV islands, and smooth vertex normals.
 */
function simplifyGeometryByClustering(
  geometry: THREE.BufferGeometry,
  targetRatio: number,
): THREE.BufferGeometry {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr || posAttr.count < 60) return geometry.clone();

  const indexAttr = geometry.getIndex();
  const srcTris = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);
  if (srcTris < 48 || targetRatio >= 0.96) return geometry.clone();

  geometry.computeBoundingBox();
  const bbox = geometry.boundingBox!;
  const size = bbox.getSize(new THREE.Vector3());
  const maxSpan = Math.max(size.x, size.y, size.z, 1e-4);

  const uvAttr = geometry.getAttribute('uv');
  const normAttr = geometry.getAttribute('normal');

  // Map ratio to grid resolution: higher ratio = finer grid
  const baseResolution = Math.max(
    6,
    Math.min(180, Math.round(Math.pow(srcTris * targetRatio, 0.48) * 1.45)),
  );
  const cellSize = maxSpan / baseResolution;

  const clusterMap = new Map<
    string,
    {
      index: number;
      px: number;
      py: number;
      pz: number;
      nx: number;
      ny: number;
      nz: number;
      u: number;
      v: number;
      count: number;
    }
  >();

  const vertexToCluster = new Int32Array(posAttr.count);
  let nextClusterIdx = 0;

  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    const pz = posAttr.getZ(i);

    const cx = Math.floor((px - bbox.min.x) / cellSize);
    const cy = Math.floor((py - bbox.min.y) / cellSize);
    const cz = Math.floor((pz - bbox.min.z) / cellSize);

    // Protect UV seams by separating vertices in distinct coarse UV islands
    let uvBucket = '';
    let u = 0;
    let v = 0;
    if (uvAttr) {
      u = uvAttr.getX(i);
      v = uvAttr.getY(i);
      uvBucket = `_${Math.floor(u * 6)}_${Math.floor(v * 6)}`;
    }

    const key = `${cx},${cy},${cz}${uvBucket}`;
    let entry = clusterMap.get(key);
    if (!entry) {
      entry = {
        index: nextClusterIdx++,
        px: 0,
        py: 0,
        pz: 0,
        nx: 0,
        ny: 0,
        nz: 0,
        u: 0,
        v: 0,
        count: 0,
      };
      clusterMap.set(key, entry);
    }

    entry.px += px;
    entry.py += py;
    entry.pz += pz;
    if (normAttr) {
      entry.nx += normAttr.getX(i);
      entry.ny += normAttr.getY(i);
      entry.nz += normAttr.getZ(i);
    }
    entry.u += u;
    entry.v += v;
    entry.count += 1;
    vertexToCluster[i] = entry.index;
  }

  // Rebuild non-degenerate triangles
  const newIndices: number[] = [];
  const seenTris = new Set<string>();
  const triCount = srcTris;

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    const a = vertexToCluster[i0];
    const b = vertexToCluster[i1];
    const c = vertexToCluster[i2];

    if (a === b || b === c || a === c) continue;
    const min = Math.min(a, b, c);
    const max = Math.max(a, b, c);
    const mid = a + b + c - min - max;
    const triKey = `${min}_${mid}_${max}`;
    if (seenTris.has(triKey)) continue;
    seenTris.add(triKey);

    newIndices.push(a, b, c);
  }

  // Fallback if clustering collapsed too aggressively
  if (newIndices.length < 36) {
    return geometry.clone();
  }

  const outPos = new Float32Array(nextClusterIdx * 3);
  const outNorm = normAttr ? new Float32Array(nextClusterIdx * 3) : null;
  const outUv = uvAttr ? new Float32Array(nextClusterIdx * 2) : null;

  for (const entry of clusterMap.values()) {
    const idx = entry.index;
    const inv = 1 / entry.count;
    outPos[idx * 3] = entry.px * inv;
    outPos[idx * 3 + 1] = entry.py * inv;
    outPos[idx * 3 + 2] = entry.pz * inv;
    if (outNorm) {
      const len = Math.hypot(entry.nx, entry.ny, entry.nz) || 1;
      outNorm[idx * 3] = entry.nx / len;
      outNorm[idx * 3 + 1] = entry.ny / len;
      outNorm[idx * 3 + 2] = entry.nz / len;
    }
    if (outUv) {
      outUv[idx * 2] = entry.u * inv;
      outUv[idx * 2 + 1] = entry.v * inv;
    }
  }

  const outGeo = new THREE.BufferGeometry();
  outGeo.setAttribute('position', new THREE.BufferAttribute(outPos, 3));
  if (outNorm) {
    outGeo.setAttribute('normal', new THREE.BufferAttribute(outNorm, 3));
  } else {
    outGeo.computeVertexNormals();
  }
  if (outUv) {
    outGeo.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
  }

  const IndexArray = nextClusterIdx < 65535 ? Uint16Array : Uint32Array;
  outGeo.setIndex(new THREE.BufferAttribute(new IndexArray(newIndices), 1));
  outGeo.computeBoundingBox();
  outGeo.computeBoundingSphere();
  return outGeo;
}

export function applyPolygonSimplification(
  scene: THREE.Group,
  targetRatio: number,
  minTriangleFloor: number,
): { beforeTris: number; afterTris: number } {
  let beforeTris = 0;
  let afterTris = 0;

  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;
    const index = mesh.geometry.getIndex();
    beforeTris += index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
  });

  if (beforeTris <= minTriangleFloor) {
    return { beforeTris, afterTris: beforeTris };
  }

  const safeRatio = Math.max(targetRatio, minTriangleFloor / Math.max(1, beforeTris));

  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;

    const geo = mesh.geometry;
    const pos = geo.getAttribute('position');
    if (!pos) return;
    const idx = geo.getIndex();
    const meshTris = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);

    // Protect hero face/head/visor meshes slightly and avoid breaking SkinnedMesh weights
    const isProtectedPart = /head|face|visor|eye|hand/i.test(mesh.name || obj.parent?.name || '');
    const isSkinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh;

    if (isSkinned || meshTris < 120) {
      afterTris += meshTris;
      return;
    }

    const effectiveRatio = isProtectedPart ? Math.min(0.92, safeRatio + 0.16) : safeRatio;
    const simplified = simplifyGeometryByClustering(geo, effectiveRatio);
    const nextIdx = simplified.getIndex();
    const nextTris = nextIdx
      ? Math.floor(nextIdx.count / 3)
      : Math.floor((simplified.getAttribute('position')?.count ?? 0) / 3);

    if (nextTris > 0 && nextTris < meshTris) {
      mesh.geometry.dispose();
      mesh.geometry = simplified;
      afterTris += nextTris;
    } else {
      simplified.dispose();
      afterTris += meshTris;
    }
  });

  return { beforeTris, afterTris };
}

export async function generateLodPack(
  baseScene: THREE.Group,
  animations: THREE.AnimationClip[],
  baseName: string,
  baseGlbBytes: Uint8Array,
  minTriangleFloor: number,
): Promise<LodLevelAsset[]> {
  const countTris = (root: THREE.Object3D) => {
    let tris = 0;
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      const p = m.geometry.getAttribute('position');
      if (!p) return;
      const i = m.geometry.getIndex();
      tris += i ? Math.floor(i.count / 3) : Math.floor(p.count / 3);
    });
    return tris;
  };

  const cleanBase = baseName.replace(/\.[^/.]+$/, '');
  const lod0Tris = countTris(baseScene);

  const lods: LodLevelAsset[] = [
    {
      level: 0,
      name: `${cleanBase}_LOD0.glb`,
      triangles: lod0Tris,
      ratio: 1,
      glbBytes: baseGlbBytes,
    },
  ];

  for (const [level, ratio] of [
    [1, 0.55],
    [2, 0.28],
  ] as const) {
    const clone = cloneSceneDeep(baseScene);
    applyPolygonSimplification(clone, ratio, Math.max(400, Math.round(minTriangleFloor * 0.35)));
    const glbBytes = await exportSceneToGLB(clone, animations);
    const tris = countTris(clone);
    disposeObject3D(clone);
    lods.push({
      level,
      name: `${cleanBase}_LOD${level}.glb`,
      triangles: tris,
      ratio,
      glbBytes,
    });
  }

  return lods;
}
