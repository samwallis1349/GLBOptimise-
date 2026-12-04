import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import * as THREE from 'three';

/**
 * Loads a GLB from an in-memory ArrayBuffer using Three.js's own GLTFLoader —
 * wired with Draco, Meshopt, and Basis/KTX2 transcoders from bundled local
 * public assets so both preview and post-export validation support every
 * pipeline output (including KTX2 environments) offline.
 */
let loaderPromise = null;

async function createLoader() {
  const loader = new GLTFLoader();
  const base = import.meta.env?.BASE_URL || '/';

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(`${base}draco/`);
  loader.setDRACOLoader(dracoLoader);

  try {
    const { MeshoptDecoder } = await import('meshoptimizer');
    await MeshoptDecoder.ready;
    loader.setMeshoptDecoder(MeshoptDecoder);
  } catch (err) {
    console.warn('[AssetBench] Meshopt decoder unavailable for preview/validation.', err);
  }

  try {
    const ktx2Loader = new KTX2Loader();
    ktx2Loader.setTranscoderPath(`${base}basis/`);
    if (typeof document !== 'undefined') {
      const probeCanvas = document.createElement('canvas');
      const probeRenderer = new THREE.WebGLRenderer({ canvas: probeCanvas });
      ktx2Loader.detectSupport(probeRenderer);
      probeRenderer.dispose();
    }
    loader.setKTX2Loader(ktx2Loader);
  } catch (err) {
    console.warn('[AssetBench] KTX2 transcoder unavailable for preview/validation.', err);
  }

  return loader;
}

function getLoader() {
  if (!loaderPromise) loaderPromise = createLoader();
  return loaderPromise;
}

/**
 * @param {ArrayBuffer} arrayBuffer
 * @returns {Promise<import('three').Group>}
 */
export async function loadGlbForPreview(arrayBuffer) {
  const loader = await getLoader();
  return new Promise((resolve, reject) => {
    const copy = arrayBuffer.slice(0);
    loader.parse(
      copy,
      '',
      (gltf) => resolve(gltf.scene),
      (error) => reject(error instanceof Error ? error : new Error('Failed to parse GLB for preview.'))
    );
  });
}
