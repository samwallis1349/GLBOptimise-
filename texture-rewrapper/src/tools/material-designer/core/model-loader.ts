import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import type { ModelInfo, ModelMeshInfo } from '../types.ts';

export interface SegregationSummary {
  originalMeshCount: number;
  finalMeshCount: number;
  method: 'native-parts' | 'material-groups' | 'loose-shells' | 'single-shell';
}

export interface LoadedModelResult {
  object: THREE.Group;
  info: ModelInfo;
  originalMaterials: Map<string, THREE.Material | THREE.Material[]>;
  rawBinary?: ArrayBuffer;
  format: string;
  segregation: SegregationSummary;
}

const SUPPORTED_EXTS = new Set(['glb', 'gltf', 'obj', 'fbx']);

export function getExtension(filename: string): string {
  const parts = filename.toLowerCase().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

export async function loadModelFromFile(file: File): Promise<LoadedModelResult> {
  const ext = getExtension(file.name);
  if (!SUPPORTED_EXTS.has(ext)) {
    throw new Error(
      `Unsupported file format ".${ext || 'unknown'}". Supported formats: GLB, GLTF, OBJ, FBX.`
    );
  }

  const buffer = await file.arrayBuffer();
  return loadModelFromBuffer(buffer, file.name, ext);
}

export async function loadModelFromBuffer(
  buffer: ArrayBuffer,
  filename: string,
  ext: string
): Promise<LoadedModelResult> {
  let loadedObject: THREE.Object3D;

  if (ext === 'glb' || ext === 'gltf') {
    const loader = new GLTFLoader();
    loadedObject = await new Promise<THREE.Group>((resolve, reject) => {
      loader.parse(
        buffer,
        '',
        (gltf) => resolve(gltf.scene),
        (err) => reject(err instanceof Error ? err : new Error(String(err)))
      );
    });
  } else if (ext === 'obj') {
    const text = new TextDecoder().decode(buffer);
    const loader = new OBJLoader();
    loadedObject = loader.parse(text);
  } else if (ext === 'fbx') {
    const loader = new FBXLoader();
    loadedObject = loader.parse(buffer, '');
  } else {
    throw new Error(`Unsupported model extension: .${ext}`);
  }

  const root = new THREE.Group();
  root.name = filename;
  root.add(loadedObject);

  // Normalize scale/grounding first so spatial tolerance is consistent for segregation
  normalizeAndPrepareModel(root);

  // Automatically segregate dropped models into individual selectable meshes (multi-material groups + loose shells)
  const segregation = segregateModelIntoMeshes(root);

  // Ensure every newly segregated mesh has shadows, clean names, normals, and UVs
  normalizeAndPrepareModel(root, false);

  const originalMaterials = new Map<string, THREE.Material | THREE.Material[]>();
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      if (mesh.material) {
        originalMaterials.set(
          mesh.uuid,
          Array.isArray(mesh.material)
            ? mesh.material.map((m) => m.clone())
            : mesh.material.clone()
        );
      }
    }
  });

  const info = analyzeModel(root, filename, false);

  return {
    object: root,
    info,
    originalMaterials,
    rawBinary: buffer,
    format: ext,
    segregation,
  };
}

/**
 * Extracts a compact standalone THREE.Mesh containing only the requested triangles from a source mesh,
 * preserving local transforms, normals, UVs, and vertex colors without leaving unused vertices behind.
 */
function extractSubMesh(
  sourceMesh: THREE.Mesh,
  triVertexIndices: number[],
  name: string,
  material: THREE.Material
): THREE.Mesh {
  const srcGeo = sourceMesh.geometry;
  const newGeo = new THREE.BufferGeometry();

  // Map old vertex index -> compact new vertex index
  const remap = new Map<number, number>();
  const usedOldVerts: number[] = [];
  const compactIndices = new Uint32Array(triVertexIndices.length);

  for (let i = 0; i < triVertexIndices.length; i++) {
    const oldIdx = triVertexIndices[i];
    let nextIdx = remap.get(oldIdx);
    if (nextIdx === undefined) {
      nextIdx = usedOldVerts.length;
      remap.set(oldIdx, nextIdx);
      usedOldVerts.push(oldIdx);
    }
    compactIndices[i] = nextIdx;
  }

  const attrNames = ['position', 'normal', 'uv', 'uv2', 'color', 'tangent'] as const;
  for (const attrName of attrNames) {
    const srcAttr = srcGeo.attributes[attrName];
    if (!srcAttr) continue;
    const itemSize = srcAttr.itemSize;
    const out = new Float32Array(usedOldVerts.length * itemSize);
    for (let i = 0; i < usedOldVerts.length; i++) {
      const oldV = usedOldVerts[i];
      const base = i * itemSize;
      out[base] = srcAttr.getX(oldV);
      if (itemSize > 1) out[base + 1] = srcAttr.getY(oldV);
      if (itemSize > 2) out[base + 2] = srcAttr.getZ(oldV);
      if (itemSize > 3) out[base + 3] = srcAttr.getW(oldV);
    }
    newGeo.setAttribute(attrName, new THREE.BufferAttribute(out, itemSize));
  }

  newGeo.setIndex(new THREE.BufferAttribute(compactIndices, 1));
  newGeo.computeBoundingBox();
  newGeo.computeBoundingSphere();

  const subMesh = new THREE.Mesh(newGeo, material);
  subMesh.name = name;
  subMesh.position.copy(sourceMesh.position);
  subMesh.quaternion.copy(sourceMesh.quaternion);
  subMesh.scale.copy(sourceMesh.scale);
  subMesh.castShadow = true;
  subMesh.receiveShadow = true;
  subMesh.userData.groupName = sourceMesh.name || 'Segregated Parts';
  return subMesh;
}

/**
 * Finds physically disconnected 3D shells (connected components) inside a single BufferGeometry
 * using O(N) spatial-hashed vertex-position edge adjacency so UV seams don't falsely split shells.
 */
function findDisconnectedShells(geo: THREE.BufferGeometry, maxShells = 16): number[][] {
  const pos = geo.attributes.position;
  if (!pos) return [];

  const idxAttr = geo.index;
  const totalIndices = idxAttr ? idxAttr.count : pos.count;
  const faceCount = Math.floor(totalIndices / 3);
  if (faceCount < 4 || faceCount > 120000) return [];

  const getVertIdx = (k: number) => (idxAttr ? idxAttr.getX(k) : k);

  // Spatial hash key per vertex position (normalized models are ~2.25 units, so * 500 = ~0.002 tolerance)
  const vertKey = new Array<string>(pos.count);
  for (let v = 0; v < pos.count; v++) {
    vertKey[v] = `${Math.round(pos.getX(v) * 500)},${Math.round(pos.getY(v) * 500)},${Math.round(pos.getZ(v) * 500)}`;
  }

  // Group triangles sharing any spatial vertex position (fast O(N) union-find!)
  const parent = new Int32Array(faceCount);
  for (let i = 0; i < faceCount; i++) parent[i] = i;

  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    let c = x;
    while (parent[c] !== r) {
      const nxt = parent[c];
      parent[c] = r;
      c = nxt;
    }
    return r;
  };
  const union = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const firstFaceByPos = new Map<string, number>();
  for (let f = 0; f < faceCount; f++) {
    const a = getVertIdx(f * 3);
    const b = getVertIdx(f * 3 + 1);
    const c = getVertIdx(f * 3 + 2);
    for (const vi of [a, b, c]) {
      const k = vertKey[vi];
      const prevFace = firstFaceByPos.get(k);
      if (prevFace === undefined) {
        firstFaceByPos.set(k, f);
      } else {
        union(prevFace, f);
      }
    }
  }

  const buckets = new Map<number, number[]>();
  for (let f = 0; f < faceCount; f++) {
    const r = find(f);
    let list = buckets.get(r);
    if (!list) {
      list = [];
      buckets.set(r, list);
    }
    list.push(f);
  }

  const rawShells = Array.from(buckets.values()).sort((a, b) => b.length - a.length);
  if (rawShells.length <= 1) return [];

  // Consolidate tiny stray debris (< 0.6% of triangles) or shells past maxShells into nearest major shell
  const minTris = Math.max(8, Math.floor(faceCount * 0.006));
  const majorShells: number[][] = [];
  const minorShells: number[][] = [];

  for (const sh of rawShells) {
    if (majorShells.length < maxShells && (majorShells.length < 2 || sh.length >= minTris)) {
      majorShells.push(sh);
    } else {
      minorShells.push(sh);
    }
  }

  if (majorShells.length <= 1) return [];

  const shellCenter = (faces: number[]): [number, number, number] => {
    let sx = 0, sy = 0, sz = 0;
    const step = Math.max(1, Math.floor(faces.length / 40));
    let count = 0;
    for (let i = 0; i < faces.length; i += step) {
      const v = getVertIdx(faces[i] * 3);
      sx += pos.getX(v);
      sy += pos.getY(v);
      sz += pos.getZ(v);
      count++;
    }
    const inv = 1 / Math.max(1, count);
    return [sx * inv, sy * inv, sz * inv];
  };

  if (minorShells.length > 0) {
    const majorCenters = majorShells.map(shellCenter);
    for (const ms of minorShells) {
      const mc = shellCenter(ms);
      let best = 0;
      let bestD = Infinity;
      for (let i = 0; i < majorCenters.length; i++) {
        const dx = mc[0] - majorCenters[i][0];
        const dy = mc[1] - majorCenters[i][1];
        const dz = mc[2] - majorCenters[i][2];
        const d = dx * dx + dy * dy + dz * dz;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      for (let k = 0; k < ms.length; k++) {
        majorShells[best].push(ms[k]);
      }
    }
  }

  // Convert face index lists into flat vertex-index triples
  return majorShells.map((faces) => {
    const verts: number[] = new Array(faces.length * 3);
    for (let i = 0; i < faces.length; i++) {
      const f = faces[i];
      verts[i * 3] = getVertIdx(f * 3);
      verts[i * 3 + 1] = getVertIdx(f * 3 + 1);
      verts[i * 3 + 2] = getVertIdx(f * 3 + 2);
    }
    return verts;
  });
}

/**
 * Automatically segregates any dropped/imported 3D model into standalone selectable THREE.Mesh parts:
 * 1) Splits multi-material geometry.groups into separate meshes.
 * 2) Splits physically disconnected loose 3D shells inside merged meshes via O(N) union-find.
 */
export function segregateModelIntoMeshes(root: THREE.Group): SegregationSummary {
  const initialMeshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      initialMeshes.push(obj as THREE.Mesh);
    }
  });

  const originalMeshCount = initialMeshes.length;
  let usedMaterialGroups = false;
  let usedLooseShells = false;

  // Stage 1: Segregate multi-material geometry groups into individual meshes
  const afterStage1: THREE.Mesh[] = [];
  for (const mesh of initialMeshes) {
    const isSkinned = Boolean((mesh as THREE.SkinnedMesh).isSkinnedMesh);
    const hasMorphs = Boolean(mesh.morphTargetInfluences && mesh.morphTargetInfluences.length > 0);
    const geo = mesh.geometry;
    const groups = geo?.groups || [];

    if (!isSkinned && !hasMorphs && geo && groups.length > 1 && mesh.parent) {
      const idxAttr = geo.index;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const replacementGroup = new THREE.Group();
      replacementGroup.name = mesh.name || 'Segregated Group';

      groups.forEach((g, gi) => {
        if (g.count < 3) return;
        const triVerts: number[] = [];
        const end = g.start + g.count;
        for (let i = g.start; i < end; i++) {
          triVerts.push(idxAttr ? idxAttr.getX(i) : i);
        }
        const matSlot = mats[g.materialIndex ?? gi] || mats[0] || new THREE.MeshStandardMaterial();
        const partLabel = matSlot.name?.trim()
          ? `${mesh.name} · ${matSlot.name.trim()}`
          : `${mesh.name} · Part ${gi + 1}`;
        const extracted = extractSubMesh(mesh, triVerts, partLabel, matSlot.clone());
        replacementGroup.add(extracted);
        afterStage1.push(extracted);
      });

      if (replacementGroup.children.length > 0) {
        mesh.parent.add(replacementGroup);
        mesh.parent.remove(mesh);
        geo.dispose();
        usedMaterialGroups = true;
        continue;
      }
    }

    afterStage1.push(mesh);
  }

  // Stage 2: Segregate physically disconnected 3D shells inside merged meshes (up to 16 total parts)
  if (afterStage1.length <= 4) {
    const budget = Math.max(2, 16 - afterStage1.length + 1);
    for (const mesh of afterStage1) {
      const isSkinned = Boolean((mesh as THREE.SkinnedMesh).isSkinnedMesh);
      const hasMorphs = Boolean(mesh.morphTargetInfluences && mesh.morphTargetInfluences.length > 0);
      if (isSkinned || hasMorphs || !mesh.geometry || !mesh.parent) continue;

      const shells = findDisconnectedShells(mesh.geometry, budget);
      if (shells.length > 1) {
        const baseMat = Array.isArray(mesh.material)
          ? mesh.material[0]
          : mesh.material || new THREE.MeshStandardMaterial();
        const container = new THREE.Group();
        container.name = mesh.name || 'Segregated Parts';

        shells.forEach((shellVerts, si) => {
          const partName =
            afterStage1.length === 1 ? `Part ${si + 1}` : `${mesh.name} · Part ${si + 1}`;
          const sub = extractSubMesh(mesh, shellVerts, partName, baseMat.clone());
          container.add(sub);
        });

        mesh.parent.add(container);
        mesh.parent.remove(mesh);
        mesh.geometry.dispose();
        usedLooseShells = true;
      }
    }
  }

  let finalMeshCount = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) finalMeshCount++;
  });

  const method: SegregationSummary['method'] = usedLooseShells
    ? 'loose-shells'
    : usedMaterialGroups
      ? 'material-groups'
      : finalMeshCount > 1
        ? 'native-parts'
        : 'single-shell';

  return { originalMeshCount, finalMeshCount, method };
}

export function normalizeAndPrepareModel(root: THREE.Object3D, rescale = true): void {
  if (rescale) {
    root.updateMatrixWorld(true);
    const initialBox = new THREE.Box3().setFromObject(root);
    const size = initialBox.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);

    if (maxDim > 0 && Number.isFinite(maxDim)) {
      const targetScale = 2.25 / maxDim;
      root.scale.multiplyScalar(targetScale);
      root.updateMatrixWorld(true);
    }

    const scaledBox = new THREE.Box3().setFromObject(root);
    const center = scaledBox.getCenter(new THREE.Vector3());
    root.position.x -= center.x;
    root.position.z -= center.z;
    root.position.y -= scaledBox.min.y;
    root.updateMatrixWorld(true);
  }

  let unnamedIndex = 1;
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (!mesh.name || !mesh.name.trim()) {
        mesh.name = `Mesh ${unnamedIndex++}`;
      }
      const geo = mesh.geometry;
      if (geo) {
        if (!geo.attributes.normal) {
          geo.computeVertexNormals();
        }
        if (!geo.attributes.uv && geo.attributes.position) {
          generateFallbackUVs(geo);
        }
        if (geo.attributes.uv && !geo.attributes.uv2) {
          geo.setAttribute('uv2', geo.attributes.uv);
        }
      }
    }
  });
}

function generateFallbackUVs(geometry: THREE.BufferGeometry): void {
  const pos = geometry.attributes.position;
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox;
  const min = bb ? bb.min : new THREE.Vector3(-1, -1, -1);
  const size = bb ? bb.getSize(new THREE.Vector3()) : new THREE.Vector3(2, 2, 2);
  const sx = size.x || 1;
  const sy = size.y || 1;
  const sz = size.z || 1;

  const uvs = new Float32Array(pos.count * 2);
  const norm = geometry.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const px = (pos.getX(i) - min.x) / sx;
    const py = (pos.getY(i) - min.y) / sy;
    const pz = (pos.getZ(i) - min.z) / sz;
    if (norm) {
      const ax = Math.abs(norm.getX(i));
      const ay = Math.abs(norm.getY(i));
      const az = Math.abs(norm.getZ(i));
      if (ax >= ay && ax >= az) {
        uvs[i * 2] = pz;
        uvs[i * 2 + 1] = py;
      } else if (ay >= ax && ay >= az) {
        uvs[i * 2] = px;
        uvs[i * 2 + 1] = pz;
      } else {
        uvs[i * 2] = px;
        uvs[i * 2 + 1] = py;
      }
    } else {
      uvs[i * 2] = px;
      uvs[i * 2 + 1] = py;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

export function analyzeModel(
  root: THREE.Object3D,
  filename: string,
  isDefault: boolean,
  meshAssignments: Record<string, string> = {},
  defaultMatId = ''
): ModelInfo {
  const meshes: ModelMeshInfo[] = [];
  const matSet = new Set<THREE.Material>();
  const texSet = new Set<THREE.Texture>();
  let totalTriangles = 0;

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());

  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      const geo = mesh.geometry;
      let tris = 0;
      if (geo) {
        if (geo.index) {
          tris = Math.floor(geo.index.count / 3);
        } else if (geo.attributes.position) {
          tris = Math.floor(geo.attributes.position.count / 3);
        }
      }
      totalTriangles += tris;

      const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      mats.forEach((m) => {
        matSet.add(m);
        const rec = m as unknown as Record<string, unknown>;
        for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'bumpMap', 'displacementMap']) {
          const tex = rec[key];
          if (tex && (tex as THREE.Texture).isTexture) {
            texSet.add(tex as THREE.Texture);
          }
        }
      });

      const parentName =
        typeof mesh.userData.groupName === 'string'
          ? mesh.userData.groupName
          : mesh.parent && mesh.parent !== root && mesh.parent.name
            ? mesh.parent.name
            : 'Default Group';

      meshes.push({
        uuid: mesh.uuid,
        name: mesh.name || `Mesh ${meshes.length + 1}`,
        groupName: parentName,
        triangles: tris,
        materialSlotId: meshAssignments[mesh.uuid] || defaultMatId,
      });
    }
  });

  return {
    filename,
    isDefault,
    meshCount: meshes.length,
    triangleCount: totalTriangles,
    materialCount: Math.max(1, matSet.size),
    textureCount: texSet.size,
    dimensions: {
      x: Number(size.x.toFixed(2)),
      y: Number(size.y.toFixed(2)),
      z: Number(size.z.toFixed(2)),
    },
    meshes,
  };
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
    }
  });
}
