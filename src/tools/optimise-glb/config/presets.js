// Centralised optimisation presets. UI code reads from here; it never
// hardcodes preset values inline. See processing/buildPlan.js for how a
// preset becomes a concrete plan once safety rules have been applied.

export const PRESET_IDS = {
  ENVIRONMENT: 'environment',
  SAFE: 'safe',
  GAME_READY: 'gameReady',
  TINY: 'tiny',
};

export const PRESETS = {
  // Full AssetBench Environment Pipeline:
  // Geometry (decimation, cleanup, LOD0/LOD1/LOD2) + Texture (repack, resize, KTX2)
  // + Material (shared materials, solid-colour atlas, draw-call merge) + Performance check.
  [PRESET_IDS.ENVIRONMENT]: {
    id: PRESET_IDS.ENVIRONMENT,
    label: 'Environment Pipeline',
    description: 'LODs · KTX2 · Atlases',
    cleanup: true,
    deduplicate: true,
    textures: { resize: true, maxSize: 1024, quality: 0.82, compress: true, format: 'ktx2', toWebP: false, toKtx2: true, repack: true, powerOfTwo: true },
    geometry: { optimise: true, simplify: true, targetRatio: 0.65, reorder: true, quantize: false, generateLods: true },
    materials: { shareMaterials: true, atlas: true, mergeDrawCalls: true },
    animations: { resample: true },
    compression: { method: 'meshopt' },
    preserve: {
      animations: true,
      skins: true,
      morphTargets: true,
      materials: true,
      uvs: true,
      vertexColours: true,
    },
  },

  // Preservation first. Only removes what is provably unused and only
  // reorganises data in ways that cannot change how the model renders.
  [PRESET_IDS.SAFE]: {
    id: PRESET_IDS.SAFE,
    label: 'Safe',
    description: 'High quality',
    cleanup: true,
    deduplicate: true,
    textures: { resize: false, maxSize: null, quality: 0.92, compress: false, format: 'keep', toWebP: false, toKtx2: false, repack: false, powerOfTwo: false },
    geometry: { optimise: true, simplify: false, targetRatio: 1, reorder: false, quantize: false, generateLods: false },
    materials: { shareMaterials: true, atlas: false, mergeDrawCalls: false },
    animations: { resample: true },
    compression: { method: null },
    preserve: {
      animations: true,
      skins: true,
      morphTargets: true,
      materials: true,
      uvs: true,
      vertexColours: true,
    },
  },

  // Balanced realtime target: sensible texture budget, shared materials,
  // cache-friendly vertex order, WebP + Meshopt compression.
  [PRESET_IDS.GAME_READY]: {
    id: PRESET_IDS.GAME_READY,
    label: 'Game Ready',
    description: 'Balanced WebP',
    cleanup: true,
    deduplicate: true,
    textures: { resize: true, maxSize: 2048, quality: 0.82, compress: true, format: 'webp', toWebP: true, toKtx2: false, repack: true, powerOfTwo: false },
    geometry: { optimise: true, simplify: false, targetRatio: 0.8, reorder: true, quantize: false, generateLods: false },
    materials: { shareMaterials: true, atlas: true, mergeDrawCalls: true },
    animations: { resample: true },
    compression: { method: 'meshopt' },
    preserve: {
      animations: true,
      skins: true,
      morphTargets: true,
      materials: true,
      uvs: true,
      vertexColours: true,
    },
  },

  // Smallest practical output. Adds aggressive geometry decimation, 1024px WebP,
  // shared materials + atlas, and Meshopt compression.
  [PRESET_IDS.TINY]: {
    id: PRESET_IDS.TINY,
    label: 'Tiny',
    description: 'Smallest size',
    cleanup: true,
    deduplicate: true,
    textures: { resize: true, maxSize: 1024, quality: 0.68, compress: true, format: 'webp', toWebP: true, toKtx2: false, repack: true, powerOfTwo: false },
    geometry: { optimise: true, simplify: true, targetRatio: 0.5, reorder: true, quantize: true, generateLods: false },
    materials: { shareMaterials: true, atlas: true, mergeDrawCalls: true },
    animations: { resample: true },
    compression: { method: 'meshopt' },
    preserve: {
      animations: true,
      skins: true,
      morphTargets: true,
      materials: true,
      uvs: true,
      vertexColours: true,
    },
  },
};

export function getPreset(id) {
  return PRESETS[id] ?? PRESETS[PRESET_IDS.ENVIRONMENT];
}

export function clonePresetPlan(id) {
  return structuredClone(getPreset(id));
}

export const DEFAULT_PRESET_ID = PRESET_IDS.ENVIRONMENT;

export const ADVANCED_DEFAULTS = {
  onlyWhenSmaller: false,
  includeReport: false,
};
