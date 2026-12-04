import type { ProcessingMode, RetopoSettings } from './types';

export const TARGET_QUAD_PRESETS = [500, 1000, 2500, 5000, 10000] as const;

export interface GameBudgetPreset {
  id: string;
  label: string;
  platform: string;
  quads: number;
  vertices: number;
}

export const POPULAR_GAME_BUDGETS: readonly GameBudgetPreset[] = [
  { id: 'mobile-prop', label: 'Mobile Prop', platform: 'LOD2 / Mobile', quads: 500, vertices: 600 },
  { id: 'roblox-vr', label: 'Roblox / VR', platform: 'UGC / Quest', quads: 1500, vertices: 1600 },
  { id: 'unity-prop', label: 'Unity Prop', platform: 'Indie Hero', quads: 2500, vertices: 2600 },
  { id: 'game-char', label: 'Game Char', platform: 'Stylised PC', quads: 5000, vertices: 5200 },
  { id: 'ue5-hero', label: 'UE5 / Hero', platform: 'Console / PC', quads: 10000, vertices: 10500 },
  { id: 'aaa-asset', label: 'AAA Asset', platform: 'FPS / Close-Up', quads: 20000, vertices: 21000 },
] as const;

export const MIN_TARGET_QUADS = 200;
export const MAX_TARGET_QUADS = 25000;

export const MODE_PRESETS: Record<
  ProcessingMode,
  {
    label: string;
    subtitle: string;
    description: string;
    settings: Partial<RetopoSettings>;
  }
> = {
  organic: {
    label: 'Organic',
    subtitle: 'Characters & sculpts',
    description:
      'Smooth quad flow and balanced polygon distribution for curved organic forms.',
    settings: {
      mode: 'organic',
      preserveSharpFeatures: false,
      sharpEdgeThreshold: 90,
      adaptiveDistribution: true,
      adaptivity: 0.6,
      preserveSurfaceDetail: true,
    },
  },
  hardSurface: {
    label: 'Hard Surface',
    subtitle: 'Props & mechanical',
    description:
      'Crease-aware quad alignment preserving bevels, planar faces, and part boundaries.',
    settings: {
      mode: 'hardSurface',
      preserveSharpFeatures: true,
      sharpEdgeThreshold: 55,
      adaptiveDistribution: true,
      adaptivity: 0.8,
      preserveSurfaceDetail: true,
    },
  },
};

export function createDefaultSettings(mode: ProcessingMode = 'organic'): RetopoSettings {
  const preset = MODE_PRESETS[mode].settings;
  return {
    mode,
    targetUnit: 'quads',
    targetQuads: 2500,
    preserveSharpFeatures: preset.preserveSharpFeatures ?? false,
    sharpEdgeThreshold: preset.sharpEdgeThreshold ?? 90,
    preserveSurfaceDetail: preset.preserveSurfaceDetail ?? true,
    adaptiveDistribution: preset.adaptiveDistribution ?? true,
    adaptivity: preset.adaptivity ?? 0.6,
    preserveMaterialBoundaries: true,
    preserveUVs: true,
    allowOpenBoundaries: false,
    maxInputTriangles: 10000,
    deviationTolerancePercent: 1.0,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('en-GB');
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0.0s';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  return `${mins}m ${rem.toFixed(0)}s`;
}
