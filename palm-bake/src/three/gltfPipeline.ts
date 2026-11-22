import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { strToU8, zipSync } from 'three/addons/libs/fflate.module.js';
import { countGeometryStats } from './boneUtils';
import type { SocketTransform, VerificationReport } from '../types/baker';

let sharedLoader: GLTFLoader | null = null;

export function getGLTFLoader(): GLTFLoader {
  if (sharedLoader) return sharedLoader;

  const loader = new GLTFLoader();

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
  loader.setDRACOLoader(dracoLoader);
  loader.setMeshoptDecoder(MeshoptDecoder);

  sharedLoader = loader;
  return loader;
}

export async function parseGLBFile(file: File): Promise<GLTF> {
  const buffer = await file.arrayBuffer();
  return parseGLBBuffer(buffer);
}

export function parseGLBBuffer(buffer: ArrayBuffer): Promise<GLTF> {
  const loader = getGLTFLoader();
  return new Promise((resolve, reject) => {
    loader.parse(buffer, '', resolve, (err) => {
      reject(err instanceof Error ? err : new Error(String(err)));
    });
  });
}

export interface BakeExportOptions {
  characterRoot: THREE.Object3D;
  animations: THREE.AnimationClip[];
  includeAnimations: boolean;
  resetToBindPose: boolean;
  socketName: string;
  attachedItemCount: number;
}

export async function bakeAndExportGLB(options: BakeExportOptions): Promise<{
  buffer: ArrayBuffer;
  report: VerificationReport;
}> {
  const {
    characterRoot,
    animations,
    includeAnimations,
    resetToBindPose,
    socketName,
    attachedItemCount,
  } = options;

  // Snapshot current bone transforms so export never visually pops or alters editor state
  const boneSnapshots: Array<{
    obj: THREE.Object3D;
    pos: THREE.Vector3;
    quat: THREE.Quaternion;
    scale: THREE.Vector3;
  }> = [];

  if (resetToBindPose) {
    characterRoot.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        boneSnapshots.push({
          obj,
          pos: obj.position.clone(),
          quat: obj.quaternion.clone(),
          scale: obj.scale.clone(),
        });
      }
    });

    characterRoot.traverse((obj) => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        const sm = obj as THREE.SkinnedMesh;
        sm.skeleton?.pose();
      }
    });
  }

  characterRoot.updateMatrixWorld(true);

  const exporter = new GLTFExporter();
  let buffer: ArrayBuffer;

  try {
    const result = await exporter.parseAsync(characterRoot, {
      binary: true,
      trs: true,
      onlyVisible: true,
      embedImages: true,
      animations: includeAnimations && animations.length > 0 ? animations : undefined,
    });

    if (!(result instanceof ArrayBuffer)) {
      throw new Error('GLTFExporter did not return a binary GLB buffer.');
    }
    buffer = result;
  } finally {
    // Restore exact live pose regardless of success/failure
    for (const snap of boneSnapshots) {
      snap.obj.position.copy(snap.pos);
      snap.obj.quaternion.copy(snap.quat);
      snap.obj.scale.copy(snap.scale);
      snap.obj.updateMatrix();
    }
    characterRoot.updateMatrixWorld(true);
  }

  const report = await verifyBakedGLBBuffer(buffer, socketName, attachedItemCount);
  return { buffer, report };
}

export async function verifyBakedGLBBuffer(
  buffer: ArrayBuffer,
  expectedSocketName: string,
  attachedItemCount: number,
): Promise<VerificationReport> {
  try {
    const gltf = await parseGLBBuffer(buffer);
    const stats = countGeometryStats(gltf.scene);

    let socketFound = false;
    gltf.scene.traverse((obj) => {
      if (obj.name === expectedSocketName) {
        socketFound = true;
      }
    });

    return {
      valid: stats.meshCount > 0,
      byteSize: buffer.byteLength,
      meshCount: stats.meshCount,
      skinnedMeshCount: stats.skinnedMeshCount,
      boneCount: stats.boneCount,
      animationCount: gltf.animations.length,
      socketFound,
      socketName: expectedSocketName,
      attachedItemCount,
      timestamp: Date.now(),
    };
  } catch (err) {
    return {
      valid: false,
      byteSize: buffer.byteLength,
      meshCount: 0,
      skinnedMeshCount: 0,
      boneCount: 0,
      animationCount: 0,
      socketFound: false,
      socketName: expectedSocketName,
      attachedItemCount,
      timestamp: Date.now(),
      error: err instanceof Error ? err.message : 'Failed to parse exported GLB buffer.',
    };
  }
}

export function downloadArrayBufferAsGLB(buffer: ArrayBuffer, filename: string): void {
  const safeName = filename.trim().toLowerCase().endsWith('.glb')
    ? filename.trim()
    : `${filename.trim() || 'character_baked'}.glb`;

  const blob = new Blob([buffer], { type: 'model/gltf-binary' });
  triggerBlobDownload(blob, safeName);
}

export interface BakedZipManifest {
  characterName: string;
  targetBoneName: string;
  socketName: string;
  exportedGlbFile: string;
  items: Array<{
    name: string;
    source: 'preset' | 'upload';
    visible: boolean;
    transform: SocketTransform;
  }>;
  verification: VerificationReport;
}

export function downloadBakedZipBundle(
  buffer: ArrayBuffer,
  filename: string,
  manifest: BakedZipManifest,
): string {
  const baseName = (filename.trim() || 'character_baked').replace(/\.(glb|gltf|zip)$/i, '');
  const glbFilename = `${baseName}.glb`;
  const zipFilename = `${baseName}.zip`;

  const archiveData = zipSync({
    [glbFilename]: new Uint8Array(buffer),
    'bake_manifest.json': strToU8(JSON.stringify({ ...manifest, exportedGlbFile: glbFilename }, null, 2)),
  });

  const arrayCopy = new Uint8Array(archiveData).buffer;
  const blob = new Blob([arrayCopy], { type: 'application/zip' });
  triggerBlobDownload(blob, zipFilename);
  return zipFilename;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
