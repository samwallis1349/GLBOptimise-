import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { BVHLoader } from 'three/examples/jsm/loaders/BVHLoader.js';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { unzipSync } from 'three/examples/jsm/libs/fflate.module.js';
import { fbxMetresPerUnit } from '../../shared/fbx/fbxUnits.js';
import { parseTrackTargetName, restoreTransforms, snapshotTransforms } from './skeleton.js';
import { cleanClipName, sortClipsIdleFirst } from './retarget.js';

const SUPPORTED_MODEL_EXTS = new Set(['glb', 'gltf', 'fbx', 'vrm', 'vrma', 'bvh', 'dae']);

export const fileExt = (name = '') => (name.split('.').pop() || '').toLowerCase();

let dracoLoader = null;
function getDracoLoader() {
  if (!dracoLoader) {
    dracoLoader = new DRACOLoader();
    const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
    dracoLoader.setDecoderPath(`${base}draco/`);
  }
  return dracoLoader;
}

/**
 * Unpacks a .zip ArrayBuffer or Uint8Array into virtual File-like entries
 * `{ name, ext, bytes: Uint8Array }`.
 */
export function unpackZipEntries(zipBytes) {
  const u8 = zipBytes instanceof Uint8Array ? zipBytes : new Uint8Array(zipBytes);
  const entries = unzipSync(u8);
  const out = [];
  for (const [path, data] of Object.entries(entries)) {
    if (path.endsWith('/') || path.startsWith('__MACOSX') || !data || data.length === 0) continue;
    const base = path.split('/').pop();
    if (!base || base.startsWith('.')) continue;
    out.push({
      name: base,
      path,
      ext: fileExt(base),
      bytes: data,
    });
  }
  return out;
}

/**
 * Parses a BVH text string into `{ scene: THREE.Group, clips: THREE.AnimationClip[] }`,
 * normalizing `.bones[BoneName].property` track names to `BoneName.property`.
 */
export function parseBvhText(bvhText, fileName = 'motion.bvh') {
  const loader = new BVHLoader();
  const result = loader.parse(bvhText);
  const root = new THREE.Group();
  root.name = fileName.replace(/\.[^.]+$/, '') || 'BVH_Rig';

  if (result.skeleton?.bones?.length) {
    // Give BVH 'ENDSITE' bones unique names so they never collide in boneByName maps
    const boneSet = new Set(result.skeleton.bones);
    let endCount = 0;
    for (const b of result.skeleton.bones) {
      if (/^endsite$/i.test(b.name)) {
        const pName = b.parent?.name || `Bone${++endCount}`;
        if (/(foot|ankle)/i.test(pName)) {
          b.name = `${pName}_Toes`;
        } else {
          b.name = `${pName}_End`;
        }
      }
      if (!b.parent || !boneSet.has(b.parent)) {
        root.add(b);
      }
    }
  }
  root.updateMatrixWorld(true);

  const rawClip = result.clip;
  const cleanTracks = (rawClip?.tracks || []).map((t) => {
    const { nodeName, property } = parseTrackTargetName(t.name);
    const cloned = t.clone();
    cloned.name = `${nodeName}.${property}`;
    return cloned;
  });

  const clipName = cleanClipName(rawClip?.name || '', fileName, 0);
  const clip = new THREE.AnimationClip(clipName, rawClip?.duration ?? -1, cleanTracks);
  return { scene: root, clips: [clip], format: 'bvh' };
}

/**
 * Extracts VRM 0.x (`extensions.VRM`), VRM 1.0 (`extensions.VRMC_vrm`), or
 * VRMA (`extensions.VRMC_vrm_animation`) humanoid bone mappings from a parsed glTF
 * JSON + scene, attaching `scene.userData.vrmHumanoid = { humanBones, isVrm0 }`.
 */
export function attachVrmExtensionsFromGltfJson(scene, gltfJson) {
  if (!scene || !gltfJson?.extensions) return null;
  const ext = gltfJson.extensions;
  const nodes = gltfJson.nodes || [];

  // Map glTF node index -> bone name in scene
  const nodeNameAt = (idx) => {
    if (typeof idx !== 'number' || idx < 0 || idx >= nodes.length) return null;
    const rawName = nodes[idx]?.name;
    if (rawName && scene.getObjectByName(rawName)) return rawName;
    return rawName || null;
  };

  const humanBones = {};
  let isVrm0 = false;

  // VRM 1.0 (VRMC_vrm)
  const vrm1Bones = ext.VRMC_vrm?.humanoid?.humanBones;
  if (vrm1Bones && typeof vrm1Bones === 'object') {
    for (const [boneKey, def] of Object.entries(vrm1Bones)) {
      const bName = typeof def?.node === 'number' ? nodeNameAt(def.node) : def?.nodeName || def?.name;
      if (bName) humanBones[boneKey] = bName;
    }
  }

  // VRMA 1.0 (VRMC_vrm_animation)
  const vrmaBones = ext.VRMC_vrm_animation?.humanoid?.humanBones;
  if (vrmaBones && typeof vrmaBones === 'object') {
    for (const [boneKey, def] of Object.entries(vrmaBones)) {
      const bName = typeof def?.node === 'number' ? nodeNameAt(def.node) : def?.nodeName || def?.name;
      if (bName) humanBones[boneKey] = bName;
    }
  }

  // VRM 0.x (VRM.humanoid.humanBones = [{ bone: 'hips', node: 0 }])
  const vrm0Bones = ext.VRM?.humanoid?.humanBones;
  if (Array.isArray(vrm0Bones)) {
    isVrm0 = true;
    for (const entry of vrm0Bones) {
      if (!entry?.bone) continue;
      const bName = typeof entry.node === 'number' ? nodeNameAt(entry.node) : entry.name;
      if (bName) humanBones[entry.bone] = bName;
    }
  }

  if (Object.keys(humanBones).length > 0) {
    scene.userData = scene.userData || {};
    scene.userData.vrmHumanoid = { humanBones, isVrm0 };
    return scene.userData.vrmHumanoid;
  }
  return null;
}

/**
 * Loads a single 3D character or animation file (or an expanded set of files with sidecar textures)
 * into `{ scene, clips, fileName, format, notes }`.
 */
export async function loadRigOrAnimationFiles(fileList) {
  const rawFiles = [...fileList];
  const expanded = [];

  for (const f of rawFiles) {
    const e = fileExt(f.name);
    if (e === 'zip') {
      const buf = await f.arrayBuffer();
      const entries = unpackZipEntries(buf);
      for (const entry of entries) {
        expanded.push(new File([entry.bytes], entry.name));
      }
    } else {
      expanded.push(f);
    }
  }

  // Group into primary model/animation files and sidecar files (.bin, textures)
  const modelFiles = expanded.filter((f) => SUPPORTED_MODEL_EXTS.has(fileExt(f.name)));
  const sidecars = expanded.filter((f) => !SUPPORTED_MODEL_EXTS.has(fileExt(f.name)));

  if (modelFiles.length === 0) {
    throw new Error('No supported character or animation file found (.glb, .gltf, .fbx, .vrm, .vrma, .bvh, .dae, or .zip).');
  }

  const results = [];
  for (const mainFile of modelFiles) {
    const res = await loadSingleModelFile(mainFile, sidecars);
    results.push(res);
  }
  return results;
}

async function loadSingleModelFile(mainFile, sidecars = []) {
  const kind = fileExt(mainFile.name);
  const notes = [];

  if (kind === 'bvh') {
    const text = await mainFile.text();
    const parsed = parseBvhText(text, mainFile.name);
    return { ...parsed, fileName: mainFile.name, notes };
  }

  const urls = [];
  const byName = new Map();
  try {
    for (const f of [mainFile, ...sidecars]) {
      const u = URL.createObjectURL(f);
      urls.push(u);
      byName.set(f.name.toLowerCase(), u);
    }

    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => {
      if (url.startsWith('data:') || urls.includes(url)) return url;
      if (url.startsWith('blob:') && !/\.[a-z0-9]{2,5}$/i.test(url.split('?')[0])) return url;
      let name = url.split(/[\\/]/).pop().split('?')[0];
      try {
        name = decodeURIComponent(name);
      } catch {
        /* keep raw */
      }
      return byName.get(name.toLowerCase()) || url;
    });
    manager.addHandler(/\.tga$/i, new TGALoader(manager));

    const mainUrl = byName.get(mainFile.name.toLowerCase());

    if (kind === 'glb' || kind === 'gltf' || kind === 'vrm' || kind === 'vrma') {
      const loader = new GLTFLoader(manager);
      loader.setDRACOLoader(getDracoLoader());
      loader.setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.loadAsync(mainUrl);
      const scene = gltf.scene;
      attachVrmExtensionsFromGltfJson(scene, gltf.parser?.json);
      const clips = (gltf.animations || []).map((c, idx) => {
        const clone = c.clone();
        clone.name = cleanClipName(c.name, mainFile.name, idx);
        return clone;
      });
      scene.updateMatrixWorld(true);
      return { scene, clips, fileName: mainFile.name, format: kind, notes };
    }

    if (kind === 'fbx') {
      const scene = await new FBXLoader(manager).loadAsync(mainUrl);
      const metres = fbxMetresPerUnit(await mainFile.arrayBuffer());
      if (Math.abs(metres - 1) > 1e-6) {
        scene.scale.multiplyScalar(metres);
        notes.push(`Scaled from FBX units to metres (×${+metres.toPrecision(4)}).`);
      }
      scene.updateMatrixWorld(true);
      const clips = (scene.animations || []).map((c, idx) => {
        const clone = c.clone();
        clone.name = cleanClipName(c.name, mainFile.name, idx);
        return clone;
      });
      return { scene, clips, fileName: mainFile.name, format: 'fbx', notes };
    }

    if (kind === 'dae') {
      const collada = await new ColladaLoader(manager).loadAsync(mainUrl);
      const scene = collada.scene;
      scene.updateMatrixWorld(true);
      const rawAnims = collada.animations || scene.animations || [];
      const clips = rawAnims.map((c, idx) => {
        const clone = c.clone();
        clone.name = cleanClipName(c.name, mainFile.name, idx);
        return clone;
      });
      return { scene, clips, fileName: mainFile.name, format: 'dae', notes };
    }

    throw new Error(`Unsupported file format: .${kind}`);
  } finally {
    for (const u of urls) URL.revokeObjectURL(u);
  }
}

/**
 * Polyfills FileReader in Node environments for GLTFExporter.
 */
function ensureFileReader() {
  if (typeof globalThis.FileReader !== 'undefined') return;
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((r) => {
        this.result = r;
        this.onloadend?.();
        this.onload?.();
      });
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((r) => {
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(r).toString('base64')}`;
        this.onloadend?.();
        this.onload?.();
      });
    }
  };
}

/**
 * Exports `characterRoot` + `clips` (with Idle sorted first) to binary GLB bytes (`Uint8Array`),
 * preserving mesh, skin weights, bone names and rest pose without modification.
 */
export async function exportCombinedGlb(characterRoot, clips) {
  ensureFileReader();
  const saved = snapshotTransforms(characterRoot);
  try {
    const orderedClips = sortClipsIdleFirst(clips);
    const exporter = new GLTFExporter();
    const arrayBuffer = await exporter.parseAsync(characterRoot, {
      binary: true,
      animations: orderedClips,
      onlyVisible: false,
      embedImages: true,
    });
    return new Uint8Array(arrayBuffer);
  } finally {
    restoreTransforms(characterRoot, saved);
  }
}

/**
 * Exports `characterRoot` + `clips` (with Idle sorted first) to binary FBX 7.4 bytes (`Uint8Array`),
 * using Asset Bench's glbBytesToFbx pipeline.
 */
export async function exportCombinedFbx(characterRoot, clips) {
  const glbBytes = await exportCombinedGlb(characterRoot, clips);
  const { glbBytesToFbx } = await import('../../shared/fbx/glbBytesToFbx.js');
  const { bytes } = await glbBytesToFbx(glbBytes);
  return bytes;
}

/**
 * Builds a lightweight skeleton-only hierarchy from `characterRoot` (keeping exact bone names
 * and rest transforms, omitting meshes/textures) and exports a motion-only binary GLB (`Uint8Array`)
 * containing `clip`.
 */
export async function exportMotionOnlyGlb(characterRoot, clip) {
  ensureFileReader();
  const saved = snapshotTransforms(characterRoot);
  try {
    // Clone hierarchy without meshes
    const cloneWithoutMeshes = (node) => {
      if (node.isMesh || node.isSkinnedMesh || node.isLight || node.isCamera) return null;
      const copy = node.isBone ? new THREE.Bone() : new THREE.Object3D();
      copy.name = node.name;
      copy.position.copy(node.position);
      copy.quaternion.copy(node.quaternion);
      copy.scale.copy(node.scale);
      for (const child of node.children || []) {
        const cCopy = cloneWithoutMeshes(child);
        if (cCopy) copy.add(cCopy);
      }
      return copy;
    };

    const motionRoot = cloneWithoutMeshes(characterRoot) || new THREE.Group();
    motionRoot.updateMatrixWorld(true);

    // Strip any morphTargetInfluences tracks from motion-only skeleton export
    const boneTracks = (clip.tracks || []).filter((t) => !t.name.includes('morphTargetInfluences'));
    const motionClip = new THREE.AnimationClip(clip.name, clip.duration, boneTracks);

    const exporter = new GLTFExporter();
    const arrayBuffer = await exporter.parseAsync(motionRoot, {
      binary: true,
      animations: [motionClip],
      onlyVisible: false,
    });
    return new Uint8Array(arrayBuffer);
  } finally {
    restoreTransforms(characterRoot, saved);
  }
}

/**
 * Single download helper (`<a download>` click) used for every file download in Retarget Baker,
 * so Asset Bench's download counting / DownloadGate hooks in automatically.
 */
export function saveBytes(bytes, filename, mimeType = 'application/octet-stream') {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
