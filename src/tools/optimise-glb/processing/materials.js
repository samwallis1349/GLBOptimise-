import { join } from '@gltf-transform/functions';

const round4 = (n) => Math.round((Number(n) || 0) * 10000) / 10000;

function textureKey(tex) {
  if (!tex) return 'none';
  const img = tex.getImage();
  const len = img ? img.byteLength : 0;
  let hash = len;
  if (img && len > 0) {
    const step = Math.max(1, Math.floor(len / 64));
    for (let i = 0; i < len; i += step) {
      hash = ((hash << 5) - hash + img[i]) | 0;
    }
  }
  return `${tex.getMimeType()}:${len}:${hash}`;
}

function materialSignature(mat) {
  const bcf = mat.getBaseColorFactor().map(round4).join(',');
  const ef = mat.getEmissiveFactor().map(round4).join(',');
  return [
    `bc:${bcf}`,
    `m:${round4(mat.getMetallicFactor())}`,
    `r:${round4(mat.getRoughnessFactor())}`,
    `e:${ef}`,
    `am:${mat.getAlphaMode()}`,
    `ac:${round4(mat.getAlphaCutoff())}`,
    `ds:${mat.getDoubleSided() ? 1 : 0}`,
    `bt:${textureKey(mat.getBaseColorTexture())}`,
    `nt:${textureKey(mat.getNormalTexture())}`,
    `mr:${textureKey(mat.getMetallicRoughnessTexture())}`,
    `ot:${textureKey(mat.getOcclusionTexture())}`,
    `et:${textureKey(mat.getEmissiveTexture())}`,
  ].join('|');
}

function countSceneDrawCalls(document) {
  const scene = document.getRoot().getDefaultScene() ?? document.getRoot().listScenes()[0];
  let calls = 0;
  if (scene) {
    scene.traverse((n) => {
      const m = n.getMesh();
      if (m) calls += m.listPrimitives().length;
    });
  } else {
    for (const m of document.getRoot().listMeshes()) calls += m.listPrimitives().length;
  }
  return calls;
}

/**
 * Checks whether a material is a flat solid PBR material (no textures, opaque,
 * standard metallic-roughness) eligible for shared colour-swatch atlas packing.
 */
function isSolidAtlasCandidate(mat) {
  if (mat.getAlphaMode() !== 'OPAQUE') return false;
  if (mat.getDoubleSided()) return false;
  if (
    mat.getBaseColorTexture() ||
    mat.getNormalTexture() ||
    mat.getMetallicRoughnessTexture() ||
    mat.getOcclusionTexture() ||
    mat.getEmissiveTexture()
  ) {
    return false;
  }
  const ef = mat.getEmissiveFactor();
  if (ef[0] > 0.01 || ef[1] > 0.01 || ef[2] > 0.01) return false;
  return true;
}

/**
 * Packs multiple flat solid-colour PBR materials into a single shared
 * BaseColour + MetallicRoughness texture atlas and remaps UVs on their
 * primitives so all solid surfaces render in one shared material / draw call.
 */
async function packSolidMaterialsToAtlas(document) {
  if (typeof document === 'undefined' || typeof window === 'undefined' || typeof window.document === 'undefined') {
    return 0;
  }
  const root = document.getRoot();
  const candidates = root.listMaterials().filter(isSolidAtlasCandidate);
  if (candidates.length < 2) return 0;

  // Verify every primitive using a candidate material is safe to assign atlas UVs
  const primsByMat = new Map(candidates.map((m) => [m, []]));
  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const m = prim.getMaterial();
      if (m && primsByMat.has(m)) {
        primsByMat.get(m).push(prim);
      }
    }
  }
  const activeMats = candidates.filter((m) => (primsByMat.get(m)?.length ?? 0) > 0);
  if (activeMats.length < 2) return 0;

  const cols = Math.ceil(Math.sqrt(activeMats.length));
  const rows = Math.ceil(activeMats.length / cols);
  const tile = 32;
  const width = Math.max(64, 2 ** Math.ceil(Math.log2(cols * tile)));
  const height = Math.max(64, 2 ** Math.ceil(Math.log2(rows * tile)));

  const bcCanvas = window.document.createElement('canvas');
  bcCanvas.width = width;
  bcCanvas.height = height;
  const bcCtx = bcCanvas.getContext('2d');

  const mrCanvas = window.document.createElement('canvas');
  mrCanvas.width = width;
  mrCanvas.height = height;
  const mrCtx = mrCanvas.getContext('2d');

  const uvCenterByMat = new Map();
  activeMats.forEach((mat, idx) => {
    const c = idx % cols;
    const r = Math.floor(idx / cols);
    const x = c * tile;
    const y = r * tile;
    const bcf = mat.getBaseColorFactor();
    const R = Math.round(Math.min(1, Math.max(0, bcf[0])) * 255);
    const G = Math.round(Math.min(1, Math.max(0, bcf[1])) * 255);
    const B = Math.round(Math.min(1, Math.max(0, bcf[2])) * 255);
    bcCtx.fillStyle = `rgb(${R},${G},${B})`;
    bcCtx.fillRect(x, y, tile, tile);

    // glTF metallicRoughnessTexture: G = roughness, B = metallic
    const rough = Math.round(Math.min(1, Math.max(0, mat.getRoughnessFactor())) * 255);
    const metal = Math.round(Math.min(1, Math.max(0, mat.getMetallicFactor())) * 255);
    mrCtx.fillStyle = `rgb(255,${rough},${metal})`;
    mrCtx.fillRect(x, y, tile, tile);

    uvCenterByMat.set(mat, [(x + tile * 0.5) / width, (y + tile * 0.5) / height]);
  });

  const canvasToPng = (canvas) =>
    new Promise((resolve, reject) => {
      canvas.toBlob(async (blob) => {
        if (!blob) return reject(new Error('Atlas canvas export failed'));
        resolve(new Uint8Array(await blob.arrayBuffer()));
      }, 'image/png');
    });

  const [bcPng, mrPng] = await Promise.all([canvasToPng(bcCanvas), canvasToPng(mrCanvas)]);
  const bcTex = document.createTexture('SharedAtlas_BaseColor').setImage(bcPng).setMimeType('image/png');
  const mrTex = document.createTexture('SharedAtlas_MetallicRoughness').setImage(mrPng).setMimeType('image/png');

  const sharedMat = document
    .createMaterial('SharedEnvironmentAtlas')
    .setBaseColorFactor([1, 1, 1, 1])
    .setMetallicFactor(1)
    .setRoughnessFactor(1)
    .setBaseColorTexture(bcTex)
    .setMetallicRoughnessTexture(mrTex);

  const buffer = root.listBuffers()[0] ?? document.createBuffer();

  for (const mat of activeMats) {
    const [u, v] = uvCenterByMat.get(mat);
    for (const prim of primsByMat.get(mat)) {
      const pos = prim.getAttribute('POSITION');
      if (!pos) continue;
      const count = pos.getCount();
      const uvArr = new Float32Array(count * 2);
      for (let i = 0; i < count; i += 1) {
        uvArr[i * 2] = u;
        uvArr[i * 2 + 1] = v;
      }
      const uvAcc = document.createAccessor().setType('VEC2').setArray(uvArr).setBuffer(buffer);
      prim.setAttribute('TEXCOORD_0', uvAcc);
      prim.setMaterial(sharedMat);
    }
    mat.dispose();
  }

  return activeMats.length;
}

/**
 * Material optimiser stage:
 *  1. Shared material consolidation (merges duplicate/identical materials).
 *  2. Solid-material swatch atlas packing (collapses multiple flat PBR materials
 *     into a single shared BaseColour + MetallicRoughness atlas).
 *  3. Static mesh draw-call merging via glTF-Transform `join()` when safe
 *     (non-skinned, non-animated meshes).
 */
export async function runMaterials(document, plan, classification, executed, warnings) {
  const matPlan = plan.materials ?? {};
  const root = document.getRoot();
  const materialsBefore = root.listMaterials().length;
  const drawCallsBefore = countSceneDrawCalls(document);
  let mergedMaterials = 0;
  let atlasedCount = 0;

  // 1. Merge structurally identical materials onto shared instances
  if (matPlan.shareMaterials !== false && materialsBefore > 1) {
    const bySig = new Map();
    const remap = new Map();
    for (const mat of root.listMaterials()) {
      const sig = materialSignature(mat);
      if (bySig.has(sig)) {
        remap.set(mat, bySig.get(sig));
      } else {
        bySig.set(sig, mat);
      }
    }
    if (remap.size > 0) {
      for (const mesh of root.listMeshes()) {
        for (const prim of mesh.listPrimitives()) {
          const m = prim.getMaterial();
          if (m && remap.has(m)) prim.setMaterial(remap.get(m));
        }
      }
      for (const dup of remap.keys()) dup.dispose();
      mergedMaterials = remap.size;
      executed.push(`merge ${mergedMaterials} duplicate material${mergedMaterials === 1 ? '' : 's'} into shared materials`);
    }
  }

  // 2. Pack multiple flat solid-colour materials into one shared PBR atlas
  if (matPlan.atlas) {
    try {
      atlasedCount = await packSolidMaterialsToAtlas(document);
      if (atlasedCount >= 2) {
        executed.push(`pack ${atlasedCount} solid materials into 1 shared PBR atlas`);
      }
    } catch (err) {
      warnings.push(`Material atlas packing skipped (${err?.message || 'unsupported in this environment'}).`);
    }
  }

  // 3. Join static primitives sharing the same material to cut draw calls
  if (matPlan.mergeDrawCalls && !classification.isSkinned && !classification.isAnimated && !classification.hasMorphTargets) {
    try {
      const beforeCalls = countSceneDrawCalls(document);
      if (beforeCalls > 1) {
        await document.transform(join({ keepNamed: false }));
        const afterCalls = countSceneDrawCalls(document);
        if (afterCalls < beforeCalls) {
          executed.push(`merge static meshes (${beforeCalls} → ${afterCalls} draw calls)`);
        }
      }
    } catch (err) {
      warnings.push(`Draw-call merging skipped (${err?.message || 'incompatible attributes'}).`);
    }
  }

  const materialsAfter = root.listMaterials().length;
  const drawCallsAfter = countSceneDrawCalls(document);
  return {
    materialsBefore,
    materialsAfter,
    drawCallsBefore,
    drawCallsAfter,
    mergedMaterials,
    atlasedCount,
  };
}
