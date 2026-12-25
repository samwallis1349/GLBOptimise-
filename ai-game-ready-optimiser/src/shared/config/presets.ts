import type { CustomLimits, PresetId, TargetPreset } from '../../types/optimiser';

export const TOOL_REGISTRY = [
  {
    id: 'ai-optimiser',
    route: '/ai-optimiser',
    name: 'AI Game-Ready Optimiser',
    category: '3D',
    title: 'AI Game-Ready Optimiser — AssetBench',
    description:
      'Drop a 3D model, pick a target, and automatically optimise geometry, textures, animations, and LODs in your browser.',
    featured: true,
  },
  {
    id: 'optimise-glb',
    route: '/optimise-glb',
    name: 'GLB Optimiser',
    category: '3D',
    title: 'GLB Optimiser — AssetBench',
    description: 'Lossless prune, dedupe, and Meshopt/Draco geometry compression.',
    featured: false,
  },
  {
    id: 'reduce-polys',
    route: '/reduce-polys',
    name: 'Polygon Reducer',
    category: '3D',
    title: 'Polygon Reducer — AssetBench',
    description: 'UV-safe mesh decimation with silhouette protection.',
    featured: false,
  },
  {
    id: 'compress-textures',
    route: '/compress-textures',
    name: 'Texture Compressor',
    category: '3D',
    title: 'Texture Compressor — AssetBench',
    description: 'Resize and encode PBR maps to KTX2 (ETC1S/UASTC) or WebP.',
    featured: false,
  },
  {
    id: 'generate-lods',
    route: '/generate-lods',
    name: 'LOD Generator',
    category: '3D',
    title: 'LOD Generator — AssetBench',
    description: 'Generate LOD0–LOD2 distance meshes packaged as a ZIP.',
    featured: false,
  },
  {
    id: 'asset-compare',
    route: '/asset-compare',
    name: 'Before / After Compare',
    category: '3D',
    title: 'Asset Compare — AssetBench',
    description: 'Synced side-by-side 3D inspection with wireframe and metric diff.',
    featured: false,
  },
] as const;

export const TARGET_PRESETS: Record<PresetId, TargetPreset> = {
  web: {
    id: 'web',
    name: 'Web',
    shortLabel: '≤10 MB · ≤100k tris · 2K',
    ctaLabel: 'Generate for Web',
    subtitle: 'WebGL, Three.js & product viewers',
    plainDescription:
      'Trims file size under 10 MB, caps triangles at 100k, scales textures to 2K WebP/KTX2, and applies Meshopt compression.',
    maxFileSizeMB: 10,
    maxTriangles: 100_000,
    maxTextureSize: 2048,
    maxDrawCalls: 24,
    preferredTextureFormat: 'ktx2-webp',
    geometryCompression: 'meshopt',
    defaultGenerateLods: true,
    minTriangleFloor: 4_000,
    minQualityScore: 92,
  },
  mobile: {
    id: 'mobile',
    name: 'Mobile game',
    shortLabel: '≤5 MB · ≤50k · 1K',
    ctaLabel: 'Generate for Mobile',
    subtitle: 'iOS & Android real-time engines',
    plainDescription:
      'Targets under 5 MB and 50k triangles with 1K textures and merged materials (aiming for ≤2 draw-call groups where possible).',
    maxFileSizeMB: 5,
    maxTriangles: 50_000,
    maxTextureSize: 1024,
    maxMaterials: 2,
    maxDrawCalls: 12,
    preferredTextureFormat: 'webp',
    geometryCompression: 'meshopt',
    defaultGenerateLods: true,
    minTriangleFloor: 2_500,
    minQualityScore: 90,
  },
  vr: {
    id: 'vr',
    name: 'VR / Quest',
    shortLabel: '≤8 MB · ≤75k · LODs',
    ctaLabel: 'Generate for VR / Quest',
    subtitle: 'Standalone 90 fps headsets',
    plainDescription:
      'Keeps models under 8 MB and 75k triangles, caps textures at 1K KTX2, and builds LOD0–LOD2 distance meshes automatically.',
    maxFileSizeMB: 8,
    maxTriangles: 75_000,
    maxTextureSize: 1024,
    maxDrawCalls: 16,
    preferredTextureFormat: 'ktx2',
    geometryCompression: 'meshopt',
    defaultGenerateLods: true,
    minTriangleFloor: 3_500,
    minQualityScore: 92,
  },
  desktop: {
    id: 'desktop',
    name: 'Desktop / Steam',
    shortLabel: '≤50 MB · ≤300k · 4K',
    ctaLabel: 'Generate for Desktop',
    subtitle: 'High-fidelity PC & console builds',
    plainDescription:
      'Preserves crisp 4K textures and up to 300k triangles while removing duplicate data, unused nodes, and redundant keyframes.',
    maxFileSizeMB: 50,
    maxTriangles: 300_000,
    maxTextureSize: 4096,
    maxDrawCalls: 48,
    preferredTextureFormat: 'ktx2-webp',
    geometryCompression: 'meshopt',
    defaultGenerateLods: false,
    minTriangleFloor: 12_000,
    minQualityScore: 94,
  },
  ar: {
    id: 'ar',
    name: 'AR',
    shortLabel: '≤8 MB · ≤100k',
    ctaLabel: 'Generate for AR',
    subtitle: 'Android Scene Viewer & iOS Quick Look',
    plainDescription:
      'Optimises GLB under 8 MB and 100k triangles for instant AR loading, with iOS USDZ conversion guidance included.',
    maxFileSizeMB: 8,
    maxTriangles: 100_000,
    maxTextureSize: 2048,
    maxDrawCalls: 18,
    preferredTextureFormat: 'webp',
    geometryCompression: 'draco',
    defaultGenerateLods: false,
    minTriangleFloor: 4_000,
    minQualityScore: 92,
    arUsdzNote: true,
  },
  custom: {
    id: 'custom',
    name: 'Custom',
    shortLabel: 'Set your own limits',
    ctaLabel: 'Optimise to Custom',
    subtitle: 'Fine-tune every budget threshold',
    plainDescription:
      'Runs the goal-seeking pipeline using your exact file size, triangle budget, texture cap, and quality floor.',
    maxFileSizeMB: 12,
    maxTriangles: 80_000,
    maxTextureSize: 2048,
    maxDrawCalls: 24,
    preferredTextureFormat: 'ktx2-webp',
    geometryCompression: 'meshopt',
    defaultGenerateLods: true,
    minTriangleFloor: 2_000,
    minQualityScore: 92,
  },
};

export const PRESET_ORDER: PresetId[] = ['web', 'mobile', 'vr', 'desktop', 'ar', 'custom'];

export const DEFAULT_CUSTOM_LIMITS: CustomLimits = {
  maxFileSizeMB: 10,
  maxTriangles: 80_000,
  maxTextureSize: 2048,
  keepAnimations: true,
  keepRig: true,
  minQualityScore: 92,
};

const STORAGE_PRESET_KEY = 'assetbench_ai_optimiser_last_preset';
const STORAGE_CUSTOM_KEY = 'assetbench_ai_optimiser_custom_limits';

export function loadSavedPreset(): PresetId {
  try {
    const val = window.localStorage.getItem(STORAGE_PRESET_KEY) as PresetId | null;
    if (val && val in TARGET_PRESETS) return val;
  } catch {
    // ignore storage errors
  }
  return 'web';
}

export function savePreset(presetId: PresetId): void {
  try {
    window.localStorage.setItem(STORAGE_PRESET_KEY, presetId);
  } catch {
    // ignore storage errors
  }
}

export function loadSavedCustomLimits(): CustomLimits {
  try {
    const raw = window.localStorage.getItem(STORAGE_CUSTOM_KEY);
    if (!raw) return { ...DEFAULT_CUSTOM_LIMITS };
    const parsed = JSON.parse(raw) as Partial<CustomLimits>;
    return {
      maxFileSizeMB: Math.max(1, Math.min(200, Number(parsed.maxFileSizeMB) || 10)),
      maxTriangles: Math.max(1000, Math.min(1_000_000, Number(parsed.maxTriangles) || 80_000)),
      maxTextureSize: [512, 1024, 2048, 4096].includes(Number(parsed.maxTextureSize))
        ? Number(parsed.maxTextureSize)
        : 2048,
      keepAnimations: parsed.keepAnimations ?? true,
      keepRig: parsed.keepRig ?? true,
      minQualityScore: Math.max(75, Math.min(99, Number(parsed.minQualityScore) || 92)),
    };
  } catch {
    return { ...DEFAULT_CUSTOM_LIMITS };
  }
}

export function saveCustomLimits(limits: CustomLimits): void {
  try {
    window.localStorage.setItem(STORAGE_CUSTOM_KEY, JSON.stringify(limits));
  } catch {
    // ignore storage errors
  }
}

export function resolveEffectivePreset(presetId: PresetId, custom: CustomLimits): TargetPreset {
  const base = TARGET_PRESETS[presetId];
  if (presetId !== 'custom') return base;
  return {
    ...base,
    maxFileSizeMB: custom.maxFileSizeMB,
    maxTriangles: custom.maxTriangles,
    maxTextureSize: custom.maxTextureSize,
    minQualityScore: custom.minQualityScore,
    plainDescription: `Targets ≤ ${custom.maxFileSizeMB} MB, ≤ ${formatCompactNumber(custom.maxTriangles)} tris, textures ≤ ${custom.maxTextureSize}px, quality ≥ ${custom.minQualityScore}/100.`,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function formatCompactNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${Math.round(n / 1_000)}k`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}
