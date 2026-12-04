import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
// AssetBench: GLBs from the site (and Optimise GLB's output) are meshopt-compressed
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { analyseLoadedModel } from '../engine/mesh-analysis';
import type { LoadedModelAsset } from '../engine/types';

const MAX_RECOMMENDED_BYTES = 80 * 1024 * 1024; // 80 MB browser safety threshold

function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx + 1).toLowerCase() : '';
}

function stripExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(0, idx) : fileName;
}

/**
 * Grounds and centres an imported model group so its bounding-box bottom-centre
 * sits at (0, 0, 0) while keeping relative child transforms 100% intact.
 */
export function normaliseRootPlacement(root: THREE.Group): void {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return;

  const center = box.getCenter(new THREE.Vector3());
  root.position.set(-center.x, -box.min.y, -center.z);
  root.updateMatrixWorld(true);
}

/**
 * Ensures every loaded mesh has valid normals and casts/receives shadows cleanly
 * without mutating original positions or discarding textures.
 */
function prepareLoadedSceneMaterials(root: THREE.Group): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    if (obj.geometry && !obj.geometry.getAttribute('normal')) {
      obj.geometry.computeVertexNormals();
    }

    if (!obj.material) {
      obj.material = new THREE.MeshStandardMaterial({
        color: 0xc8c8ce,
        roughness: 0.55,
        metalness: 0.08,
      });
    }
  });
}

export async function loadModelFromFile(file: File): Promise<LoadedModelAsset> {
  const ext = getExtension(file.name);
  if (ext !== 'glb' && ext !== 'gltf' && ext !== 'obj') {
    throw new Error(
      `Unsupported file format ".${ext || 'unknown'}". RetopoLab supports GLB, glTF (embedded), and OBJ models.`
    );
  }

  if (file.size === 0) {
    throw new Error(`File "${file.name}" is empty.`);
  }

  if (file.size > MAX_RECOMMENDED_BYTES) {
    throw new Error(
      `File "${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB, which exceeds the 80 MB browser processing safety limit. Decimate or split the asset first.`
    );
  }

  const baseName = stripExtension(file.name).replace(/[^a-zA-Z0-9_-]+/g, '_');

  if (ext === 'obj') {
    const text = await file.text();
    let parsedGroup: THREE.Group;
    try {
      const loader = new OBJLoader();
      parsedGroup = loader.parse(text);
    } catch (err) {
      throw new Error(
        `Could not parse OBJ file "${file.name}": ${err instanceof Error ? err.message : 'malformed Wavefront OBJ syntax'}`
      );
    }

    const wrapper = new THREE.Group();
    wrapper.name = baseName;
    wrapper.add(parsedGroup);
    prepareLoadedSceneMaterials(wrapper);
    normaliseRootPlacement(wrapper);

    const { analysis, meshes } = analyseLoadedModel({
      fileName: file.name,
      fileFormat: 'obj',
      fileSizeBytes: file.size,
      root: wrapper,
    });

    if (meshes.length === 0 || analysis.totalTriangles === 0) {
      throw new Error(`No triangle geometry was found inside "${file.name}".`);
    }

    return {
      id: `asset-${Date.now()}`,
      fileName: file.name,
      baseName,
      fileFormat: 'obj',
      fileSizeBytes: file.size,
      originalRoot: wrapper,
      originalMeshes: meshes,
      analysis,
    };
  }

  // GLB or glTF
  const buffer = await file.arrayBuffer();
  const gltfLoader = new GLTFLoader();
  gltfLoader.setMeshoptDecoder(MeshoptDecoder);

  const gltf = await new Promise<{
    scene: THREE.Group;
    animations: THREE.AnimationClip[];
  }>((resolve, reject) => {
    gltfLoader.parse(
      buffer,
      '',
      (result) => resolve(result),
      (err) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (ext === 'gltf' && /fetch|uri|bin|buffer/i.test(msg)) {
          reject(
            new Error(
              `Could not load "${file.name}": external .bin or texture URIs cannot be read from a single .gltf file. Export as a self-contained .glb file instead.`
            )
          );
          return;
        }
        reject(new Error(`Could not parse ${ext.toUpperCase()} file "${file.name}": ${msg}`));
      }
    );
  });

  const wrapper = new THREE.Group();
  wrapper.name = baseName;
  wrapper.add(gltf.scene);
  prepareLoadedSceneMaterials(wrapper);
  normaliseRootPlacement(wrapper);

  const { analysis, meshes } = analyseLoadedModel({
    fileName: file.name,
    fileFormat: ext,
    fileSizeBytes: file.size,
    root: wrapper,
    animations: gltf.animations ?? [],
  });

  if (meshes.length === 0 || analysis.totalTriangles === 0) {
    throw new Error(`No renderable triangle meshes were found in "${file.name}".`);
  }

  return {
    id: `asset-${Date.now()}`,
    fileName: file.name,
    baseName,
    fileFormat: ext,
    fileSizeBytes: file.size,
    originalRoot: wrapper,
    originalMeshes: meshes,
    analysis,
  };
}
