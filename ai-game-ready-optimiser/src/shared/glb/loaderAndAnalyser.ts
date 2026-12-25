import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import JSZip from 'jszip';
import type { LoadedAsset, ModelStats, TextureInfo } from '../../types/optimiser';

let sharedDracoLoader: DRACOLoader | null = null;
function getDracoLoader(): DRACOLoader {
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath('/draco/');
  }
  return sharedDracoLoader;
}

export function disposeObject3D(root: THREE.Object3D | null | undefined): void {
  if (!root) return;
  const disposedGeometries = new Set<THREE.BufferGeometry>();
  const disposedMaterials = new Set<THREE.Material>();
  const disposedTextures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !disposedGeometries.has(mesh.geometry)) {
      disposedGeometries.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const mat of mats) {
      if (!mat || disposedMaterials.has(mat)) continue;
      disposedMaterials.add(mat);
      const record = mat as unknown as Record<string, unknown>;
      for (const value of Object.values(record)) {
        if (value instanceof THREE.Texture && !disposedTextures.has(value)) {
          disposedTextures.add(value);
          value.dispose();
        }
      }
      mat.dispose();
    }
  });
}

export function cloneSceneDeep(source: THREE.Group): THREE.Group {
  const cloned = SkeletonUtils.clone(source) as THREE.Group;
  const materialMap = new Map<THREE.Material, THREE.Material>();

  cloned.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) {
      mesh.geometry = mesh.geometry.clone();
    }
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => {
        if (!materialMap.has(m)) materialMap.set(m, m.clone());
        return materialMap.get(m)!;
      });
    } else if (mesh.material) {
      if (!materialMap.has(mesh.material)) {
        materialMap.set(mesh.material, mesh.material.clone());
      }
      mesh.material = materialMap.get(mesh.material)!;
    }
  });

  return cloned;
}

export function normalizeModelScaleAndGround(group: THREE.Group): void {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  if (box.isEmpty()) return;

  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  if (maxDim > 40 || maxDim < 0.05) {
    const targetDim = 2.4;
    const scale = targetDim / Math.max(maxDim, 0.0001);
    group.scale.multiplyScalar(scale);
    group.updateMatrixWorld(true);
  }

  const nextBox = new THREE.Box3().setFromObject(group);
  const center = nextBox.getCenter(new THREE.Vector3());
  group.position.x -= center.x;
  group.position.z -= center.z;
  group.position.y -= nextBox.min.y;
  group.updateMatrixWorld(true);
}

export async function exportSceneToGLB(
  scene: THREE.Object3D,
  animations: THREE.AnimationClip[] = [],
): Promise<Uint8Array> {
  const exporter = new GLTFExporter();
  return new Promise<Uint8Array>((resolve, reject) => {
    exporter.parse(
      scene,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(new Uint8Array(result));
        } else {
          const encoded = new TextEncoder().encode(JSON.stringify(result));
          resolve(encoded);
        }
      },
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
      {
        binary: true,
        animations,
        onlyVisible: true,
      },
    );
  });
}

function getTextureDimensions(tex: THREE.Texture): { width: number; height: number } {
  const img = tex.image as
    | { width?: number; height?: number; videoWidth?: number; videoHeight?: number }
    | undefined;
  const width = img?.width || img?.videoWidth || 512;
  const height = img?.height || img?.videoHeight || 512;
  return { width, height };
}

function makeTextureThumbnail(tex: THREE.Texture, maxSize = 256): string | undefined {
  const img = tex.image as CanvasImageSource | undefined;
  if (!img) return undefined;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = maxSize;
    canvas.height = maxSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(img, 0, 0, maxSize, maxSize);
    return canvas.toDataURL('image/webp', 0.65);
  } catch {
    return undefined;
  }
}

export function analyseScene(
  scene: THREE.Group,
  animations: THREE.AnimationClip[],
  fileName: string,
  sourceFormat: string,
  glbByteLength: number,
  options?: { includeThumbnails?: boolean },
): ModelStats {
  let triangles = 0;
  let vertices = 0;
  let meshes = 0;
  let bones = 0;
  let drawCalls = 0;
  let hasValidUVs = true;
  let hasValidSkinWeights = true;
  let geometryRawBytes = 0;

  const materialSet = new Set<THREE.Material>();
  const textureMap = new Map<string, TextureInfo>();
  const seenTextures = new Set<THREE.Texture>();

  const registerTexture = (
    tex: THREE.Texture | null | undefined,
    slot: TextureInfo['slot'],
    matName: string,
  ) => {
    if (!tex || seenTextures.has(tex)) return;
    seenTextures.add(tex);
    const { width, height } = getTextureDimensions(tex);
    // Uncompressed GPU memory with mipmaps (~1.33x RGBA8)
    const uncompressedBytes = Math.round(width * height * 4 * 1.33);
    const qualityFactor = (tex.userData?.compressedRatio as number | undefined) ?? 0.34;
    const estimatedBytes = Math.round(width * height * qualityFactor);
    const id = tex.uuid.slice(0, 8);
    textureMap.set(id, {
      id,
      name: tex.name || `${matName || 'Material'}_${slot}`,
      width,
      height,
      slot,
      estimatedBytes,
      uncompressedBytes,
      aiLabel: tex.userData?.aiLabel as string | undefined,
      thumbnailDataUrl: options?.includeThumbnails ? makeTextureThumbnail(tex, 256) : undefined,
    });
  };

  scene.updateMatrixWorld(true);
  scene.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      bones += 1;
    }

    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;

    meshes += 1;
    const geo = mesh.geometry;
    const pos = geo.getAttribute('position');
    if (pos) {
      vertices += pos.count;
      const index = geo.getIndex();
      triangles += index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3);
    }

    for (const attr of Object.values(geo.attributes)) {
      if (attr && 'array' in attr && attr.array) {
        geometryRawBytes += (attr.array as ArrayBufferView).byteLength;
      }
    }
    if (geo.index?.array) {
      geometryRawBytes += geo.index.array.byteLength;
    }

    const uv = geo.getAttribute('uv');
    if (uv) {
      for (let i = 0; i < Math.min(uv.count, 500); i++) {
        const u = uv.getX(i);
        const v = uv.getY(i);
        if (!Number.isFinite(u) || !Number.isFinite(v) || Math.abs(u) > 64 || Math.abs(v) > 64) {
          hasValidUVs = false;
          break;
        }
      }
    }

    const skinWeight = geo.getAttribute('skinWeight');
    if (skinWeight) {
      for (let i = 0; i < Math.min(skinWeight.count, 300); i++) {
        const sum =
          skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i);
        if (!Number.isFinite(sum) || sum < 0.01) {
          hasValidSkinWeights = false;
          break;
        }
      }
    }

    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    drawCalls += Math.max(1, geo.groups.length || mats.length);

    for (const mat of mats) {
      if (!mat) continue;
      materialSet.add(mat);
      const std = mat as THREE.MeshStandardMaterial;
      registerTexture(std.map, 'color', mat.name);
      registerTexture(std.normalMap, 'normal', mat.name);
      registerTexture(std.roughnessMap, 'roughness', mat.name);
      registerTexture(std.metalnessMap, 'metalness', mat.name);
      registerTexture(std.aoMap, 'ao', mat.name);
      registerTexture(std.emissiveMap, 'emissive', mat.name);
    }
  });

  const textures = Array.from(textureMap.values());
  const textureMemoryBytes = textures.reduce((acc, t) => acc + t.uncompressedBytes, 0);
  const largestTextureDim = textures.reduce((acc, t) => Math.max(acc, t.width, t.height), 0);

  let animationKeyframes = 0;
  let animationRawBytes = 0;
  for (const clip of animations) {
    for (const track of clip.tracks) {
      animationKeyframes += track.times.length;
      animationRawBytes += track.times.byteLength + track.values.byteLength;
    }
  }

  const box = new THREE.Box3().setFromObject(scene);
  const size = box.isEmpty() ? new THREE.Vector3(1, 1, 1) : box.getSize(new THREE.Vector3());

  // Normalize breakdown proportionally to actual GLB byte length
  const estTexBytes = textures.reduce((acc, t) => acc + t.estimatedBytes, 0);
  const estTotal = Math.max(1, estTexBytes + geometryRawBytes + animationRawBytes);
  const totalBytes = Math.max(glbByteLength, 1024);

  const otherBytes = Math.max(Math.round(totalBytes * 0.02), 512);
  const distributable = Math.max(0, totalBytes - otherBytes);
  const texturesBytes = Math.round((estTexBytes / estTotal) * distributable);
  const animationBytes = Math.round((animationRawBytes / estTotal) * distributable);
  const geometryBytes = Math.max(0, distributable - texturesBytes - animationBytes);

  return {
    fileName,
    sourceFormat,
    fileSizeBytes: totalBytes,
    triangles,
    vertices,
    meshes,
    materials: materialSet.size,
    textureCount: textures.length,
    textureMemoryBytes,
    largestTextureDim,
    textures,
    animations: animations.length,
    animationKeyframes,
    bones,
    isRigged: bones > 0 || animations.length > 0,
    drawCalls,
    boundingBoxSize: [
      Number(size.x.toFixed(3)),
      Number(size.y.toFixed(3)),
      Number(size.z.toFixed(3)),
    ],
    hasValidUVs,
    hasValidSkinWeights,
    breakdown: {
      texturesBytes,
      geometryBytes,
      animationBytes,
      otherBytes,
    },
  };
}

export async function buildLoadedAssetFromScene(
  scene: THREE.Group,
  animations: THREE.AnimationClip[],
  fileName: string,
  sourceFormat: string,
): Promise<LoadedAsset> {
  const glbBytes = await exportSceneToGLB(scene, animations);
  const stats = analyseScene(scene, animations, fileName, sourceFormat, glbBytes.byteLength);
  return {
    id: `${fileName}-${Date.now()}`,
    fileName,
    sourceFormat,
    scene,
    animations,
    glbBytes,
    stats,
  };
}

export async function loadModelFromFiles(files: File[]): Promise<LoadedAsset> {
  if (!files.length) {
    throw new Error('No 3D model file provided.');
  }

  const primary = files[0];
  const ext = primary.name.split('.').pop()?.toLowerCase() ?? '';

  if (ext === 'zip') {
    return loadFromZipArchive(primary);
  }

  if (ext === 'glb' || ext === 'gltf') {
    const buffer = await primary.arrayBuffer();
    const gltf = await parseGLTFBuffer(buffer);
    const group = new THREE.Group();
    group.name = primary.name.replace(/\.[^/.]+$/, '');
    group.add(gltf.scene);
    normalizeModelScaleAndGround(group);
    const glbBytes =
      ext === 'glb'
        ? new Uint8Array(buffer)
        : await exportSceneToGLB(group, gltf.animations);
    const stats = analyseScene(group, gltf.animations, primary.name, ext.toUpperCase(), glbBytes.byteLength);
    return {
      id: `${primary.name}-${Date.now()}`,
      fileName: primary.name,
      sourceFormat: ext.toUpperCase(),
      scene: group,
      animations: gltf.animations,
      glbBytes,
      stats,
    };
  }

  if (ext === 'obj') {
    const text = await primary.text();
    const loader = new OBJLoader();
    const mtlFile = files.find((f) => f.name.toLowerCase().endsWith('.mtl'));
    if (mtlFile) {
      const mtlLoader = new MTLLoader();
      const materials = mtlLoader.parse(await mtlFile.text(), '');
      materials.preload();
      loader.setMaterials(materials);
    }
    const obj = loader.parse(text);
    const group = new THREE.Group();
    group.name = primary.name.replace(/\.[^/.]+$/, '');
    obj.traverse((child) => {
      const m = child as THREE.Mesh;
      if (m.isMesh && !m.material) {
        m.material = new THREE.MeshStandardMaterial({
          color: 0xd9d2c7,
          roughness: 0.55,
          metalness: 0.1,
        });
      }
    });
    group.add(obj);
    normalizeModelScaleAndGround(group);
    return buildLoadedAssetFromScene(group, [], primary.name, 'OBJ');
  }

  if (ext === 'stl') {
    const buffer = await primary.arrayBuffer();
    const loader = new STLLoader();
    const geometry = loader.parse(buffer);
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({
      name: 'STL_Surface',
      color: new THREE.Color('#D8CFC2'),
      roughness: 0.48,
      metalness: 0.16,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = primary.name.replace(/\.[^/.]+$/, '');
    const group = new THREE.Group();
    group.name = mesh.name;
    group.add(mesh);
    normalizeModelScaleAndGround(group);
    return buildLoadedAssetFromScene(group, [], primary.name, 'STL');
  }

  if (ext === 'fbx') {
    const buffer = await primary.arrayBuffer();
    const loader = new FBXLoader();
    const fbx = loader.parse(buffer, '');
    const group = new THREE.Group();
    group.name = primary.name.replace(/\.[^/.]+$/, '');
    group.add(fbx);
    normalizeModelScaleAndGround(group);
    const animations = fbx.animations ?? [];
    return buildLoadedAssetFromScene(group, animations, primary.name, 'FBX');
  }

  throw new Error(
    `Unsupported format ".${ext}". Drop a GLB, glTF (+ZIP), FBX, OBJ, or STL file.`,
  );
}

async function parseGLTFBuffer(
  buffer: ArrayBuffer,
  manager?: THREE.LoadingManager,
): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }> {
  const loader = new GLTFLoader(manager);
  loader.setDRACOLoader(getDracoLoader());
  loader.setMeshoptDecoder(MeshoptDecoder);
  return new Promise((resolve, reject) => {
    loader.parse(
      buffer,
      '',
      (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations ?? [] }),
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
    );
  });
}

export async function loadModelFromUrl(url: string, fileName: string): Promise<LoadedAsset> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ${fileName} (HTTP ${response.status})`);
  }
  const blob = await response.blob();
  const file = new File([blob], fileName, { type: 'model/gltf-binary' });
  return loadModelFromFiles([file]);
}

async function loadFromZipArchive(zipFile: File): Promise<LoadedAsset> {
  const zip = await JSZip.loadAsync(await zipFile.arrayBuffer());
  const entries = Object.values(zip.files).filter((f) => !f.dir);
  const modelEntry = entries.find((f) => /\.(glb|gltf|fbx|obj|stl)$/i.test(f.name));

  if (!modelEntry) {
    throw new Error('No GLB, glTF, FBX, OBJ, or STL file found inside the ZIP archive.');
  }

  const blobUrls = new Map<string, string>();
  try {
    for (const entry of entries) {
      const blob = await entry.async('blob');
      const url = URL.createObjectURL(blob);
      blobUrls.set(entry.name.toLowerCase(), url);
      const base = entry.name.split('/').pop()?.toLowerCase();
      if (base) blobUrls.set(base, url);
    }

    const ext = modelEntry.name.split('.').pop()?.toLowerCase() ?? '';
    if (ext === 'glb' || ext === 'gltf') {
      const manager = new THREE.LoadingManager();
      manager.setURLModifier((url) => {
        const clean = decodeURIComponent(url).replace(/^\.\//, '').toLowerCase();
        const base = clean.split('/').pop() ?? clean;
        return blobUrls.get(clean) ?? blobUrls.get(base) ?? url;
      });
      const buf = await modelEntry.async('arraybuffer');
      const gltf = await parseGLTFBuffer(buf, manager);
      const group = new THREE.Group();
      group.name = modelEntry.name.replace(/\.[^/.]+$/, '');
      group.add(gltf.scene);
      normalizeModelScaleAndGround(group);
      return buildLoadedAssetFromScene(group, gltf.animations, zipFile.name, 'ZIP/GLTF');
    }

    const modelBlob = await modelEntry.async('blob');
    const virtualFile = new File([modelBlob], modelEntry.name.split('/').pop() ?? modelEntry.name);
    return loadModelFromFiles([virtualFile]);
  } finally {
    blobUrls.forEach((u) => URL.revokeObjectURL(u));
  }
}

export function extractTextureThumbnails(
  scene: THREE.Group,
  maxTextures = 6,
): Array<{ id: string; name: string; slot: string; dataUrl: string }> {
  const results: Array<{ id: string; name: string; slot: string; dataUrl: string }> = [];
  const seen = new Set<THREE.Texture>();

  scene.traverse((obj) => {
    if (results.length >= maxTextures) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      const slots: Array<[THREE.Texture | null | undefined, string]> = [
        [std.map, 'color'],
        [std.normalMap, 'normal'],
        [std.roughnessMap, 'roughness'],
        [std.aoMap, 'ao'],
        [std.emissiveMap, 'emissive'],
      ];
      for (const [tex, slot] of slots) {
        if (!tex || seen.has(tex) || results.length >= maxTextures) continue;
        seen.add(tex);
        const dataUrl = makeTextureThumbnail(tex, 256);
        if (dataUrl) {
          results.push({
            id: tex.uuid.slice(0, 8),
            name: tex.name || `${mat.name || 'Mat'}_${slot}`,
            slot,
            dataUrl,
          });
        }
      }
    }
  });

  return results;
}
