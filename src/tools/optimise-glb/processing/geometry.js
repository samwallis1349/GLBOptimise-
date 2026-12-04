import { weld, simplify, reorder, quantize } from '@gltf-transform/functions';

function normalizeSkinWeights(document) {
  for (const mesh of document.getRoot().listMeshes()) {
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
 * Geometry stage:
 *  1. Weld coincident vertices (preserves UV/normal seams).
 *  2. Progressive MeshoptSimplifier decimation (with skin-weight re-normalization).
 *  3. Vertex-cache reorder for GPU locality.
 *  4. Optional attribute quantization (gated by safetyRules).
 */
export async function runGeometry(document, plan, executed, warnings) {
  if (plan.geometry.optimise) {
    await document.transform(weld());
    executed.push('weld vertices');
  }

  if (plan.geometry.simplify) {
    try {
      const { MeshoptSimplifier } = await import('meshoptimizer');
      await MeshoptSimplifier.ready;
      const targetRatio = Math.max(0.05, Math.min(1, plan.geometry.targetRatio ?? 0.65));
      await document.transform(
        simplify({
          simplifier: MeshoptSimplifier,
          ratio: targetRatio,
          error: targetRatio < 0.4 ? 0.025 : 0.01,
          lockBorder: false,
        })
      );
      normalizeSkinWeights(document);
      executed.push(`decimate geometry (target ${Math.round(targetRatio * 100)}%)`);
    } catch (err) {
      warnings.push(`Geometry decimation failed (${err?.message || 'unknown error'}); geometry was left unchanged.`);
    }
  }

  if (plan.geometry.reorder) {
    try {
      const { MeshoptEncoder } = await import('meshoptimizer');
      await MeshoptEncoder.ready;
      await document.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }));
      executed.push('reorder for vertex cache');
    } catch (err) {
      warnings.push(`Vertex reorder failed (${err?.message || 'unknown error'}).`);
    }
  }

  if (plan.geometry.quantize) {
    try {
      await document.transform(quantize());
      executed.push('quantize vertex attributes');
    } catch (err) {
      warnings.push(`Quantization failed (${err?.message || 'unknown error'}).`);
    }
  }
}
