import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { prepareExportRoot, exportModel, TEX_KEYS, materialsOf } from '../../tools/convert-files/processing/exportModel.js';

/**
 * Converts a GLB ArrayBuffer into a zipped OBJ + MTL + PNG textures archive
 * using Convert Files' exporter. Loaded on demand when the user clicks
 * "Download .obj (.zip)" in the format bridge.
 */
export async function glbBytesToObj(arrayBuffer, baseName = 'model') {
  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath(`${import.meta.env?.BASE_URL || '/'}draco/`);
  loader.setDRACOLoader(draco);
  try {
    const { MeshoptDecoder } = await import('meshoptimizer');
    await MeshoptDecoder.ready;
    loader.setMeshoptDecoder(MeshoptDecoder);
  } catch {
    /* Meshopt optional if GLB isn't meshopt-compressed */
  }

  let gltf;
  try {
    gltf = await new Promise((resolve, reject) => {
      loader.parse(arrayBuffer, '', resolve, (err) => reject(err instanceof Error ? err : new Error('Could not parse GLB for OBJ export.')));
    });
  } finally {
    draco.dispose();
  }

  const root = prepareExportRoot(gltf.scene, baseName);
  let meshes = 0;
  let triangles = 0;
  const seenTex = new Set();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    meshes += 1;
    const g = o.geometry;
    triangles += Math.round((g.index ? g.index.count : g.attributes.position.count) / 3);
    for (const m of materialsOf(o)) {
      for (const k of TEX_KEYS) if (m[k]) seenTex.add(m[k]);
    }
  });

  const clips = gltf.animations || [];
  const { blob, filename, lost } = await exportModel(root, {
    format: 'obj',
    base: baseName,
    clips,
    textureCount: seenTex.size,
  });

  const notes = [];
  if (lost.length) notes.push(`OBJ is a static mesh format (${lost.join(', ')} omitted).`);
  return {
    blob,
    filename,
    stats: { meshes, triangles, textures: seenTex.size },
    notes,
  };
}
