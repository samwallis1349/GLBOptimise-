import type {
  BlendMode,
  EmissionPattern,
  LayerType,
  MaterialFinish,
  MaterialLayer,
  MaterialRecipe,
  ProceduralPattern,
} from '../types.ts';

const VALID_PATTERNS: Set<ProceduralPattern> = new Set([
  'none',
  'noise',
  'voronoi',
  'wave',
  'checker',
  'musgrave',
  'voronoi-distance',
]);

const VALID_FINISHES: Set<MaterialFinish> = new Set([
  'glossy',
  'matte',
  'satin',
  'brushed',
  'polished',
  'weathered',
]);

const VALID_EMISSION_PATTERNS: Set<EmissionPattern> = new Set([
  'uniform',
  'procedural',
  'edges',
  'circuit',
  'energy',
]);

const VALID_LAYER_TYPES: Set<LayerType> = new Set([
  'base-paint',
  'metallic-coating',
  'dirt',
  'rust',
  'scratches',
  'emission',
  'surface-noise',
  'pattern-overlay',
]);

const VALID_BLEND_MODES: Set<BlendMode> = new Set([
  'normal',
  'multiply',
  'screen',
  'overlay',
  'add',
]);

const HEX_REGEX = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;

export function clamp(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function sanitizeHexColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (!HEX_REGEX.test(trimmed)) return fallback;
  if (trimmed.length === 4) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return trimmed.toUpperCase();
}

export function sanitizeString(val: unknown, fallback: string, maxLen = 80): string {
  if (typeof val !== 'string') return fallback;
  // Strip control characters and angle brackets for safety
  const clean = val.replace(/[<>]/g, '').replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!clean) return fallback;
  return clean.slice(0, maxLen);
}

export function uid(prefix = 'mat'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function validateLayer(raw: unknown, index: number): MaterialLayer | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawType = typeof obj.type === 'string' ? obj.type.toLowerCase().trim() : '';
  const type: LayerType = VALID_LAYER_TYPES.has(rawType as LayerType)
    ? (rawType as LayerType)
    : 'surface-noise';
  const rawBlend = typeof obj.blendMode === 'string' ? obj.blendMode.toLowerCase().trim() : 'normal';
  const blendMode: BlendMode = VALID_BLEND_MODES.has(rawBlend as BlendMode)
    ? (rawBlend as BlendMode)
    : 'normal';

  return {
    id: sanitizeString(obj.id, uid(`layer${index}`), 40),
    type,
    name: sanitizeString(obj.name, formatLayerLabel(type), 48),
    enabled: obj.enabled !== false,
    opacity: clamp(obj.opacity, 0, 1, 0.45),
    color: sanitizeHexColor(obj.color, defaultLayerColor(type)),
    blendMode,
    scale: clamp(obj.scale, 0.5, 32, 6),
    intensity: clamp(obj.intensity, 0, 1, 0.6),
  };
}

function formatLayerLabel(type: LayerType): string {
  const map: Record<LayerType, string> = {
    'base-paint': 'Base Paint',
    'metallic-coating': 'Metallic Coating',
    dirt: 'Dirt & Grime',
    rust: 'Oxide Rust',
    scratches: 'Micro Scratches',
    emission: 'Emissive Detail',
    'surface-noise': 'Surface Grain',
    'pattern-overlay': 'Pattern Overlay',
  };
  return map[type] ?? 'Layer';
}

function defaultLayerColor(type: LayerType): string {
  const map: Record<LayerType, string> = {
    'base-paint': '#3B4252',
    'metallic-coating': '#C8CDD6',
    dirt: '#3D352B',
    rust: '#8B3E1F',
    scratches: '#D6D9DF',
    emission: '#00DFFF',
    'surface-noise': '#7A7A76',
    'pattern-overlay': '#E6A23A',
  };
  return map[type] ?? '#808080';
}

export function createBaseRecipe(overrides: Partial<MaterialRecipe> = {}): MaterialRecipe {
  return {
    id: uid('mat'),
    name: 'Untitled Material',
    description: 'Custom procedural PBR material',
    category: 'custom',
    baseColor: '#4E545F',
    secondaryColor: '#2B2F37',
    metallic: 0.72,
    roughness: 0.32,
    opacity: 1,
    transparent: false,
    alphaTest: 0,
    ior: 1.5,
    clearcoat: 0.15,
    clearcoatRoughness: 0.2,
    transmission: 0,
    thickness: 0.5,
    iridescence: 0,
    anisotropy: 0,
    flatShading: false,
    doubleSided: false,
    emissiveEnabled: false,
    emissiveColor: '#00DFFF',
    emissiveIntensity: 0,
    emissionPattern: 'uniform',
    neonGlow: false,
    finish: 'satin',
    textures: {
      pattern: 'noise',
      noise: true,
      voronoi: false,
      bump: 0.18,
      normalStrength: 0.65,
      displacement: 0,
      scale: 6,
      surfaceNoise: 0.25,
      detailFrequency: 4,
      seed: 1337,
      contrast: 0.5,
    },
    layers: [],
    source: 'custom',
    ...overrides,
  };
}

/**
 * Strictly validates and normalizes any untrusted AI, JSON, or imported material recipe.
 * Never executes arbitrary code or passes unsafe strings/values to Three.js.
 */
export function validateMaterialRecipe(
  raw: unknown,
  source: MaterialRecipe['source'] = 'custom'
): { valid: boolean; recipe: MaterialRecipe; warnings: string[] } {
  const warnings: string[] = [];
  if (!raw || typeof raw !== 'object') {
    return {
      valid: false,
      recipe: createBaseRecipe({ source }),
      warnings: ['Input was not a valid JSON object; restored safe defaults.'],
    };
  }

  const obj = raw as Record<string, unknown>;
  const rawTex = (obj.textures && typeof obj.textures === 'object'
    ? obj.textures
    : {}) as Record<string, unknown>;

  // Infer procedural pattern cleanly even when AI sends { noise: true, voronoi: false }
  let pattern: ProceduralPattern = 'none';
  if (typeof rawTex.pattern === 'string' && VALID_PATTERNS.has(rawTex.pattern.toLowerCase() as ProceduralPattern)) {
    pattern = rawTex.pattern.toLowerCase() as ProceduralPattern;
  } else if (rawTex.voronoi === true) {
    pattern = 'voronoi';
  } else if (rawTex.noise === true) {
    pattern = 'noise';
  }

  const rawFinish = typeof obj.finish === 'string' ? obj.finish.toLowerCase().trim() : 'satin';
  const finish: MaterialFinish = VALID_FINISHES.has(rawFinish as MaterialFinish)
    ? (rawFinish as MaterialFinish)
    : 'satin';

  const rawEmissivePat = typeof obj.emissionPattern === 'string'
    ? obj.emissionPattern.toLowerCase().trim()
    : 'uniform';
  const emissionPattern: EmissionPattern = VALID_EMISSION_PATTERNS.has(rawEmissivePat as EmissionPattern)
    ? (rawEmissivePat as EmissionPattern)
    : 'uniform';

  const emissiveIntensity = clamp(obj.emissiveIntensity, 0, 5, 0);
  const emissiveEnabled =
    typeof obj.emissiveEnabled === 'boolean'
      ? obj.emissiveEnabled
      : emissiveIntensity > 0.05;

  const opacity = clamp(obj.opacity, 0.05, 1, 1);
  const transmission = clamp(obj.transmission, 0, 1, 0);
  const transparent =
    typeof obj.transparent === 'boolean'
      ? obj.transparent
      : opacity < 0.99 || transmission > 0.05;

  const baseColor = sanitizeHexColor(obj.baseColor, '#5C6470');
  const secondaryColor = sanitizeHexColor(obj.secondaryColor, darkenHex(baseColor, 0.35));

  const layers: MaterialLayer[] = [];
  if (Array.isArray(obj.layers)) {
    for (let i = 0; i < Math.min(obj.layers.length, 8); i++) {
      const validated = validateLayer(obj.layers[i], i);
      if (validated) layers.push(validated);
    }
  }

  if (typeof obj.baseColor === 'string' && !HEX_REGEX.test(obj.baseColor.trim())) {
    warnings.push(`Normalized invalid baseColor "${String(obj.baseColor).slice(0, 20)}" to ${baseColor}.`);
  }

  const recipe: MaterialRecipe = {
    id: sanitizeString(obj.id, uid('mat'), 48),
    name: sanitizeString(obj.name, 'Generated Material', 64),
    description: sanitizeString(obj.description, 'Validated procedural PBR material recipe.', 220),
    category: source === 'ai' || source === 'local-demo' ? 'ai' : 'custom',
    baseColor,
    secondaryColor,
    metallic: clamp(obj.metallic, 0, 1, 0.5),
    roughness: clamp(obj.roughness, 0.02, 1, 0.35),
    opacity,
    transparent,
    alphaTest: clamp(obj.alphaTest, 0, 1, 0),
    ior: clamp(obj.ior, 1.0, 2.333, 1.5),
    clearcoat: clamp(obj.clearcoat, 0, 1, finish === 'polished' || finish === 'glossy' ? 0.6 : 0),
    clearcoatRoughness: clamp(obj.clearcoatRoughness, 0, 1, finish === 'polished' ? 0.08 : 0.2),
    transmission,
    thickness: clamp(obj.thickness, 0, 4, transmission > 0 ? 0.8 : 0.2),
    iridescence: clamp(obj.iridescence, 0, 1, 0),
    anisotropy: clamp(obj.anisotropy, 0, 1, finish === 'brushed' ? 0.85 : 0),
    flatShading: Boolean(obj.flatShading),
    doubleSided: Boolean(obj.doubleSided),
    emissiveEnabled,
    emissiveColor: sanitizeHexColor(obj.emissiveColor, '#00DFFF'),
    emissiveIntensity: emissiveEnabled ? Math.max(0.1, emissiveIntensity) : 0,
    emissionPattern,
    neonGlow: typeof obj.neonGlow === 'boolean' ? obj.neonGlow : emissiveEnabled && emissiveIntensity >= 1.4,
    finish,
    textures: {
      pattern,
      noise: pattern === 'noise' || pattern === 'musgrave' || Boolean(rawTex.noise),
      voronoi: pattern === 'voronoi' || pattern === 'voronoi-distance' || Boolean(rawTex.voronoi),
      bump: clamp(rawTex.bump, 0, 1, 0.2),
      normalStrength: clamp(rawTex.normalStrength, 0, 2, clamp(rawTex.bump, 0, 1, 0.2) * 2.4),
      displacement: clamp(rawTex.displacement, 0, 0.25, 0),
      scale: clamp(rawTex.scale, 0.5, 32, 6),
      surfaceNoise: clamp(rawTex.surfaceNoise, 0, 1, 0.25),
      detailFrequency: clamp(rawTex.detailFrequency, 1, 16, 4),
      seed: Math.floor(clamp(rawTex.seed, 1, 999999, Math.floor(Math.random() * 90000) + 1000)),
      contrast: clamp(rawTex.contrast, 0, 1, 0.55),
    },
    layers,
    source,
  };

  return { valid: true, recipe, warnings };
}

export function darkenHex(hex: string, amount = 0.3): string {
  const clean = sanitizeHexColor(hex, '#808080').slice(1);
  const r = Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * (1 - amount)));
  const g = Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * (1 - amount)));
  const b = Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * (1 - amount)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}

export function cloneRecipe(recipe: MaterialRecipe): MaterialRecipe {
  return {
    ...recipe,
    textures: { ...recipe.textures },
    layers: recipe.layers.map((l) => ({ ...l })),
  };
}
