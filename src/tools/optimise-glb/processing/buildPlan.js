import { clonePresetPlan } from '../config/presets.js';
import { applySafetyRules } from './safetyRules.js';

/**
 * Turns a preset id (+ optional advanced overrides) into a concrete
 * OptimisationPlan, then narrows it against a model's classification via
 * safetyRules. Returns { plan, requested, skipped, classification }.
 */
export function buildOptimisationPlan(presetId, classification, advancedOverrides = null) {
  const basePlan = clonePresetPlan(presetId);

  if (advancedOverrides?.dirty) {
    mergeOverrides(basePlan, advancedOverrides);
  }
  // Colliders are opt-in and orthogonal to preset selection; keep them active if toggled on.
  if (advancedOverrides?.colliders) {
    basePlan.colliders = {
      enabled: Boolean(advancedOverrides.colliders.enabled),
      shape: advancedOverrides.colliders.shape || 'convex',
      scope: advancedOverrides.colliders.scope || 'per-mesh',
      naming: advancedOverrides.colliders.naming || 'unreal',
    };
  } else {
    basePlan.colliders = { enabled: false, shape: 'convex', scope: 'per-mesh', naming: 'unreal' };
  }

  const requested = describeRequestedOperations(basePlan);
  const { allowed, skipped } = applySafetyRules(basePlan, classification);

  return {
    preset: presetId,
    requested,
    plan: { ...basePlan, ...allowed },
    skipped,
    classification,
  };
}

function mergeOverrides(basePlan, overrides) {
  if (overrides.data) {
    basePlan.cleanup = overrides.data.removeUnused ?? basePlan.cleanup;
    basePlan.deduplicate = overrides.data.deduplicate ?? basePlan.deduplicate;
  }
  if (overrides.textures) {
    const maxRes = overrides.textures.maxResolution;
    if (maxRes !== undefined) {
      basePlan.textures.resize = maxRes !== 'original';
      basePlan.textures.maxSize = maxRes === 'original' ? null : Number(maxRes);
    }
    basePlan.textures.quality = overrides.textures.quality ?? basePlan.textures.quality;
    if (overrides.textures.format && overrides.textures.format !== 'preset') {
      basePlan.textures.format = overrides.textures.format;
      basePlan.textures.toKtx2 = overrides.textures.format === 'ktx2';
      basePlan.textures.toWebP = overrides.textures.format === 'webp';
    }
    if (overrides.textures.repack !== undefined) {
      basePlan.textures.repack = overrides.textures.repack;
    }
  }
  if (overrides.geometry) {
    basePlan.geometry.optimise = overrides.geometry.optimise ?? basePlan.geometry.optimise;
    basePlan.geometry.simplify = overrides.geometry.simplify ?? basePlan.geometry.simplify;
    basePlan.geometry.generateLods = overrides.geometry.generateLods ?? basePlan.geometry.generateLods;
    basePlan.geometry.targetRatio = overrides.geometry.targetPercent
      ? overrides.geometry.targetPercent / 100
      : basePlan.geometry.targetRatio;
  }
  if (overrides.materials) {
    basePlan.materials = {
      ...(basePlan.materials ?? {}),
      shareMaterials: overrides.materials.shareMaterials ?? basePlan.materials?.shareMaterials ?? true,
      atlas: overrides.materials.atlas ?? basePlan.materials?.atlas ?? false,
      mergeDrawCalls: overrides.materials.mergeDrawCalls ?? basePlan.materials?.mergeDrawCalls ?? false,
    };
  }
  if (overrides.compression) {
    basePlan.compression.method = overrides.compression.enabled
      ? overrides.compression.method || 'meshopt'
      : basePlan.compression.method;
  }
  if (overrides.preserve) {
    basePlan.preserve = { ...basePlan.preserve, ...overrides.preserve };
  }
}

function describeRequestedOperations(plan) {
  const ops = [];
  if (plan.cleanup) ops.push('remove unused resources');
  if (plan.deduplicate) ops.push('deduplicate resources');
  if (plan.animations?.resample) ops.push('resample animation keyframes');
  if (plan.geometry.optimise) ops.push('weld vertices');
  if (plan.geometry.simplify) ops.push(`decimate geometry (${Math.round((plan.geometry.targetRatio ?? 0.65) * 100)}%)`);
  if (plan.geometry.generateLods) ops.push('generate LOD1 & LOD2');
  if (plan.geometry.reorder) ops.push('reorder for vertex cache');
  if (plan.geometry.quantize) ops.push('quantize vertex attributes');
  if (plan.textures.resize) ops.push(`resize textures (max ${plan.textures.maxSize}px)`);
  if (plan.textures.repack) ops.push('repack textures');
  if (plan.textures.toKtx2 || plan.textures.format === 'ktx2') ops.push('encode textures to KTX2');
  else if (plan.textures.toWebP || plan.textures.format === 'webp') ops.push('convert colour textures to WebP');
  if (plan.materials?.shareMaterials) ops.push('consolidate shared materials');
  if (plan.materials?.atlas) ops.push('pack solid material atlas');
  if (plan.materials?.mergeDrawCalls) ops.push('merge static draw calls');
  if (plan.colliders?.enabled) ops.push(`generate ${plan.colliders.shape} colliders (${plan.colliders.naming})`);
  if (plan.compression?.method) ops.push(`${plan.compression.method} compression`);
  return ops;
}
