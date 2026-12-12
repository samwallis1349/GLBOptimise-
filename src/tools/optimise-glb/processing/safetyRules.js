import { CLASSIFICATION_FLAGS } from '../glb/classify.js';

/**
 * Decides which requested operations are safe for one model's classification.
 * Every refusal is recorded with a clear reason rather than silently dropped.
 */
export function applySafetyRules(plan, classification) {
  const skipped = [];
  const allowed = {
    cleanup: plan.cleanup,
    deduplicate: plan.deduplicate,
    textures: { ...plan.textures },
    geometry: { ...plan.geometry },
    materials: { ...(plan.materials ?? { shareMaterials: true, atlas: false, mergeDrawCalls: false }) },
    animations: { ...plan.animations },
    compression: { ...plan.compression },
    colliders: { ...(plan.colliders ?? { enabled: false, shape: 'convex', scope: 'per-mesh', naming: 'unreal' }) },
  };

  // Morph-target deltas cannot safely survive topology simplification.
  if (plan.geometry.simplify && classification.hasMorphTargets) {
    allowed.geometry.simplify = false;
    skipped.push({
      operation: 'geometry.simplify',
      reason: 'Model has morph targets whose per-vertex deltas cannot survive topology changes. Geometry was left intact.',
    });
  }

  if (plan.geometry.generateLods && classification.hasMorphTargets) {
    allowed.geometry.generateLods = false;
    skipped.push({
      operation: 'geometry.generateLods',
      reason: 'Model has morph targets, so automated LOD decimation was skipped to protect facial/blendshape targets.',
    });
  }

  // Static draw-call joining must never merge across skinned or animated nodes.
  if (allowed.materials.mergeDrawCalls && (classification.isSkinned || classification.isAnimated)) {
    allowed.materials.mergeDrawCalls = false;
    skipped.push({
      operation: 'materials.mergeDrawCalls',
      reason: 'Model is rigged or animated; individual node hierarchy was preserved while shared materials still consolidated.',
    });
  }

  // Quantization reduces attribute precision — skip on morph targets to prevent delta drift.
  if (plan.geometry.quantize && classification.hasMorphTargets) {
    allowed.geometry.quantize = false;
    skipped.push({
      operation: 'geometry.quantize',
      reason: 'Model has morph targets where reduced vertex precision causes delta drift. Attributes were kept at full precision.',
    });
  }

  return { allowed, skipped, classification };
}

export function flagsInclude(classification, flag) {
  return classification.flags.includes(flag);
}

export { CLASSIFICATION_FLAGS };
