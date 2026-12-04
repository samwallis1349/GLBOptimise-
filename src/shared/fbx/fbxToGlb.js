/**
 * Native FBX & OBJ in, GLB out: turns dropped .fbx and .obj (+ .mtl + textures,
 * or zipped) into binary .glb Files in the browser using Convert Files' loaders
 * (three.js FBXLoader, OBJLoader, MTLLoader) and GLTFExporter.
 *
 * Heavy loaders are imported lazily on first use, so tools pay nothing until an
 * FBX or OBJ shows up.
 */
export const isFbx = (file) => /\.fbx$/i.test(file?.name || '');
export const isObj = (file) => /\.obj$/i.test(file?.name || '');
export const isMtl = (file) => /\.mtl$/i.test(file?.name || '');
export const isZip = (file) => /\.zip$/i.test(file?.name || '');

const MODEL = /\.(glb|gltf|fbx|obj|dae|3ds|3mf|ply|stl)$/i;

export function matchesBridgeFormat(file, { fbx = true, obj = false } = {}) {
  return (fbx && isFbx(file)) || (obj && isObj(file));
}

/** True if these files need converting: a matching .fbx / .obj, or a .zip with one inside. */
export async function needsConversion(files, { fbx = true, obj = false } = {}) {
  if (files.some((f) => matchesBridgeFormat(f, { fbx, obj }))) return true;
  const zipFilter = (name) => (fbx && /\.fbx$/i.test(name)) || (obj && /\.obj$/i.test(name));
  for (const zip of files.filter(isZip)) {
    const { unzipSync } = await import('three/examples/jsm/libs/fflate.module.js');
    try {
      const names = Object.keys(unzipSync(new Uint8Array(await zip.arrayBuffer()), { filter: (f) => zipFilter(f.name) }));
      if (names.length) return true;
    } catch {
      /* not a readable zip: leave it for the tool */
    }
  }
  return false;
}

/**
 * Converts every matching FBX / OBJ (loose with sibling .mtl/textures, or one
 * per zip) to a binary GLB File. Other models in the list pass through untouched;
 * sidecars (.mtl, textures) that belonged to a converted model are folded into
 * its GLB and dropped from the output file list.
 *
 * Resolves { files, converted, notes }.
 */
export async function convertFbxFiles(files, { fbx = true, obj = false } = {}) {
  const [{ loadModelFiles, revokeUrls }, { prepareExportRoot }, { GLTFExporter }] = await Promise.all([
    import('../../tools/convert-files/processing/loadModel.js'),
    import('../../tools/convert-files/processing/exportModel.js'),
    import('three/examples/jsm/exporters/GLTFExporter.js'),
  ]);
  const isTarget = (f) => matchesBridgeFormat(f, { fbx, obj });
  const targetZips = [];
  for (const zip of files.filter(isZip)) {
    if (await needsConversion([zip], { fbx, obj })) targetZips.push(zip);
  }
  const loose = files.filter(isTarget);
  const sidecars = files.filter((f) => !MODEL.test(f.name) && !isZip(f));
  const keep = files.filter((f) => MODEL.test(f.name) && !isTarget(f));

  const out = [];
  const notes = [];
  const converted = [];
  for (const group of [...loose.map((f) => [f, ...sidecars]), ...targetZips.map((z) => [z])]) {
    const source = group[0];
    const loaded = await loadModelFiles(group);
    try {
      const root = prepareExportRoot(loaded.model, loaded.base);
      const glb = await new GLTFExporter().parseAsync(root, {
        binary: true,
        animations: loaded.clips,
        onlyVisible: true,
        embedImages: true,
      });
      out.push(new File([glb], `${loaded.base}.glb`, { type: 'model/gltf-binary' }));
      converted.push({ from: source.name, to: `${loaded.base}.glb`, clips: loaded.clips.length });
      notes.push(...loaded.notes.map((n) => n.text));
    } finally {
      revokeUrls(loaded.urls);
    }
  }
  // Sidecars (.mtl, images) travel into converted models; keep them only if nothing was converted or a .gltf needs them.
  const hasGltf = keep.some((f) => /\.gltf$/i.test(f.name));
  const rest = (loose.length || targetZips.length) && !hasGltf ? keep : [...keep, ...sidecars];
  const otherZips = files.filter((f) => isZip(f) && !targetZips.includes(f));
  return { files: [...out, ...rest, ...otherZips], converted, notes };
}

export const convertModelFiles = convertFbxFiles;
