import { Primitive } from '@gltf-transform/core';
import { cloneDocument, getGLPrimitiveCount, meshopt, prune, simplify, weld } from '@gltf-transform/functions';
import { writeGlb } from '../glb/createIO.js';

function countDocTriangles(doc) {
  let tris = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() === Primitive.Mode.TRIANGLES) {
        tris += getGLPrimitiveCount(prim);
      }
    }
  }
  return Math.round(tris);
}

function normalizeSkinWeights(doc) {
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const W = prim.getAttribute('WEIGHTS_0');
      if (!W) continue;
      const n = W.getCount();
      const w = [0, 0, 0, 0];
      for (let i = 0; i < n; i += 1) {
        W.getElement(i, w);
        let sum = 0;
        for (let k = 0; k < 4; k += 1) {
          if (!Number.isFinite(w[k]) || w[k] < 0) w[k] = 0;
          sum += w[k];
        }
        if (sum <= 1e-6) {
          W.setElement(i, [1, 0, 0, 0]);
        } else if (Math.abs(sum - 1) > 1e-4) {
          W.setElement(i, [w[0] / sum, w[1] / sum, w[2] / sum, w[3] / sum]);
        }
      }
    }
  }
}

/**
 * Generates real LOD1 (50%) and LOD2 (25%) GLB buffers from the already-optimised
 * LOD0 document (pre-compression), preserving UVs, materials, textures, and rig weights.
 */
export async function generateLodChain(baseDocument, filename, plan, executed, warnings) {
  if (!plan.geometry?.generateLods) return [];

  const baseTris = countDocTriangles(baseDocument);
  if (baseTris < 600) {
    warnings.push('LOD generation skipped (model already under 600 triangles).');
    return [];
  }

  let MeshoptSimplifier;
  let MeshoptEncoder;
  try {
    const mod = await import('meshoptimizer');
    MeshoptSimplifier = mod.MeshoptSimplifier;
    MeshoptEncoder = mod.MeshoptEncoder;
    await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
  } catch (err) {
    warnings.push(`LOD generation unavailable (${err?.message || 'meshoptimizer failed to load'}).`);
    return [];
  }

  const levels = [
    { level: 'LOD1', ratio: 0.5, error: 0.015 },
    { level: 'LOD2', ratio: 0.25, error: 0.04 },
  ];
  const baseName = filename.replace(/\.glb$/i, '');
  const results = [];

  for (const cfg of levels) {
    try {
      const lodDoc = cloneDocument(baseDocument);
      await lodDoc.transform(
        weld(),
        simplify({
          simplifier: MeshoptSimplifier,
          ratio: cfg.ratio,
          error: cfg.error,
          lockBorder: false,
        }),
        prune({ keepLeaves: true, keepExtras: true }),
      );
      normalizeSkinWeights(lodDoc);
      if (plan.compression?.method === 'meshopt') {
        await lodDoc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
      }
      const buffer = await writeGlb(lodDoc);
      const tris = countDocTriangles(lodDoc);
      results.push({
        level: cfg.level,
        ratio: cfg.ratio,
        triangles: tris,
        bytes: buffer.byteLength,
        filename: `${baseName}_${cfg.level.toLowerCase()}.glb`,
        buffer,
      });
    } catch (err) {
      warnings.push(`${cfg.level} generation failed (${err?.message || 'unknown error'}).`);
    }
  }

  if (results.length) {
    executed.push(
      `generate LOD chain (${results.map((r) => `${r.level}: ${r.triangles.toLocaleString()} tris`).join(', ')})`
    );
  }
  return results;
}
