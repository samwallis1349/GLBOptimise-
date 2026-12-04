import type { BlendMode, LayerType, MaterialLayer } from '../types.ts';
import { uid } from '../ai/recipe-validator.ts';

export interface LayerTemplate {
  type: LayerType;
  label: string;
  description: string;
  defaultColor: string;
  defaultOpacity: number;
  defaultBlendMode: BlendMode;
  defaultScale: number;
  defaultIntensity: number;
}

export const LAYER_TEMPLATES: LayerTemplate[] = [
  {
    type: 'base-paint',
    label: 'Base Paint',
    description: 'Uniform pigmented coat with subtle brush variation',
    defaultColor: '#3D5A80',
    defaultOpacity: 0.65,
    defaultBlendMode: 'normal',
    defaultScale: 4,
    defaultIntensity: 0.5,
  },
  {
    type: 'metallic-coating',
    label: 'Metallic Coating',
    description: 'Raises metalness and adds reflective flake sheen',
    defaultColor: '#D8DEE9',
    defaultOpacity: 0.6,
    defaultBlendMode: 'screen',
    defaultScale: 10,
    defaultIntensity: 0.75,
  },
  {
    type: 'dirt',
    label: 'Dirt',
    description: 'Organic grime accumulation that increases roughness',
    defaultColor: '#3B3228',
    defaultOpacity: 0.55,
    defaultBlendMode: 'multiply',
    defaultScale: 6,
    defaultIntensity: 0.65,
  },
  {
    type: 'rust',
    label: 'Rust',
    description: 'Corroded iron oxide patches with rough pitted relief',
    defaultColor: '#8E3B1B',
    defaultOpacity: 0.72,
    defaultBlendMode: 'normal',
    defaultScale: 7,
    defaultIntensity: 0.75,
  },
  {
    type: 'scratches',
    label: 'Scratches',
    description: 'Fine directional micro-scratches exposing bare substrate',
    defaultColor: '#DCE1EA',
    defaultOpacity: 0.5,
    defaultBlendMode: 'screen',
    defaultScale: 12,
    defaultIntensity: 0.7,
  },
  {
    type: 'emission',
    label: 'Emission',
    description: 'Self-illuminated emissive veins and energy accents',
    defaultColor: '#00E5FF',
    defaultOpacity: 0.85,
    defaultBlendMode: 'add',
    defaultScale: 8,
    defaultIntensity: 0.85,
  },
  {
    type: 'surface-noise',
    label: 'Surface Noise',
    description: 'High-frequency micro-grain for tactile realism',
    defaultColor: '#8A8982',
    defaultOpacity: 0.35,
    defaultBlendMode: 'overlay',
    defaultScale: 14,
    defaultIntensity: 0.55,
  },
  {
    type: 'pattern-overlay',
    label: 'Pattern Overlay',
    description: 'Geometric tech or decorative Voronoi/grid motif',
    defaultColor: '#E6A23A',
    defaultOpacity: 0.45,
    defaultBlendMode: 'overlay',
    defaultScale: 8,
    defaultIntensity: 0.6,
  },
];

export function createLayer(type: LayerType, overrides: Partial<MaterialLayer> = {}): MaterialLayer {
  const tpl = LAYER_TEMPLATES.find((t) => t.type === type) ?? LAYER_TEMPLATES[0];
  return {
    id: uid('lyr'),
    type: tpl.type,
    name: tpl.label,
    enabled: true,
    opacity: tpl.defaultOpacity,
    color: tpl.defaultColor,
    blendMode: tpl.defaultBlendMode,
    scale: tpl.defaultScale,
    intensity: tpl.defaultIntensity,
    ...overrides,
  };
}

export function blendChannel(base: number, top: number, mode: BlendMode, alpha: number): number {
  let blended = top;
  switch (mode) {
    case 'multiply':
      blended = base * top;
      break;
    case 'screen':
      blended = 1 - (1 - base) * (1 - top);
      break;
    case 'overlay':
      blended = base < 0.5 ? 2 * base * top : 1 - 2 * (1 - base) * (1 - top);
      break;
    case 'add':
      blended = Math.min(1, base + top);
      break;
    case 'normal':
    default:
      blended = top;
      break;
  }
  return Math.max(0, Math.min(1, base * (1 - alpha) + blended * alpha));
}
