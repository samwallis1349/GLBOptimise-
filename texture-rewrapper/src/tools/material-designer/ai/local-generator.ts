import type {
  AIStyle,
  EmissionPattern,
  MaterialFinish,
  MaterialLayer,
  MaterialRecipe,
  ProceduralPattern,
} from '../types.ts';
import { createLayer } from '../materials/material-layers.ts';
import { darkenHex, validateMaterialRecipe } from './recipe-validator.ts';

export const AI_STYLES: { id: AIStyle; label: string }[] = [
  { id: 'realistic', label: 'Realistic' },
  { id: 'sci-fi', label: 'Sci-Fi' },
  { id: 'cyberpunk', label: 'Cyberpunk' },
  { id: 'industrial', label: 'Industrial' },
  { id: 'fantasy', label: 'Fantasy' },
  { id: 'luxury', label: 'Luxury' },
  { id: 'organic', label: 'Organic' },
  { id: 'cartoon', label: 'Cartoon' },
  { id: 'minimalist', label: 'Minimalist' },
  { id: 'abstract', label: 'Abstract' },
];

export const EXAMPLE_PROMPTS: { label: string; style: AIStyle; prompt: string }[] = [
  {
    label: 'Cyber Black Chrome',
    style: 'cyberpunk',
    prompt:
      'Futuristic black chrome with glowing cyan circuit edges, subtle micro-scratches, and a polished metallic finish.',
  },
  {
    label: 'Weathered Mech Armor',
    style: 'industrial',
    prompt:
      'Worn olive military steel plate with heavy iron rust patches, dirt grime in crevices, and scratched paint.',
  },
  {
    label: 'Volcanic Obsidian Magma',
    style: 'fantasy',
    prompt:
      'Cracked dark obsidian rock with glowing orange molten magma veins, rough fractured stone surface, and volcanic heat.',
  },
  {
    label: 'Champagne Brushed Gold',
    style: 'luxury',
    prompt:
      'Luxury satin brushed champagne gold with fine directional anisotropic grain and subtle mirror clearcoat highlights.',
  },
  {
    label: 'Emerald Frosted Crystal',
    style: 'sci-fi',
    prompt:
      'Translucent emerald frosted glass crystal with subtle iridescence, high refraction, and smooth polished edges.',
  },
  {
    label: 'Sculpted Terracotta Wood',
    style: 'organic',
    prompt:
      'Warm carved walnut wood grain with matte organic patina, natural subtle dust, and tactile surface relief.',
  },
];

const RANDOM_PROMPTS: { style: AIStyle; prompt: string }[] = [
  {
    style: 'sci-fi',
    prompt: 'Anodised midnight titanium hull with glowing ice-blue energy conduits and satin machined grooves.',
  },
  {
    style: 'cyberpunk',
    prompt: 'Iridescent holographic chrome shell with neon magenta plasma lines and glossy protective lacquer.',
  },
  {
    style: 'industrial',
    prompt: 'Chipped safety yellow painted steel with exposed brushed iron scratches and oil-stained weathered dirt.',
  },
  {
    style: 'luxury',
    prompt: 'Polished white Carrara marble inlaid with warm rose gold specular sheen and mirror glaze.',
  },
  {
    style: 'fantasy',
    prompt: 'Ancient gilded cobalt bronze artifact with glowing amber arcane runes and pitted stone weathering.',
  },
  {
    style: 'organic',
    prompt: 'Deeply furrowed dark cedar bark covered with damp forest moss and rough matte relief.',
  },
  {
    style: 'minimalist',
    prompt: 'Soft-touch architectural concrete ceramic in warm alabaster grey with subtle micro-noise.',
  },
  {
    style: 'abstract',
    prompt: 'Translucent smoked amber epoxy resin suspended with geometric Voronoi refraction cells.',
  },
];

const COLOR_MAP: Record<string, string> = {
  black: '#1A1C22',
  obsidian: '#14161B',
  charcoal: '#2A2D33',
  gunmetal: '#353A42',
  white: '#EDEBE6',
  alabaster: '#E4E0D8',
  ivory: '#EDE7D9',
  silver: '#CFD5DD',
  chrome: '#E4E9F0',
  grey: '#7C8086',
  gray: '#7C8086',
  red: '#B8332A',
  crimson: '#9E1F28',
  scarlet: '#D13B2E',
  orange: '#D96B27',
  amber: '#E09A34',
  gold: '#E5B449',
  champagne: '#DFC086',
  brass: '#B89448',
  bronze: '#8F6A42',
  copper: '#CF7651',
  yellow: '#D9A82E',
  green: '#3C7A57',
  olive: '#566248',
  emerald: '#1C8568',
  moss: '#4D6644',
  teal: '#1F7A7A',
  cyan: '#1CC8E8',
  blue: '#2B5B9E',
  cobalt: '#234C8E',
  navy: '#1B2D4F',
  ice: '#8AD4EE',
  purple: '#6B3FA0',
  violet: '#7D4CC2',
  magenta: '#C72C82',
  pink: '#D95B96',
  brown: '#6E472B',
  walnut: '#754A29',
  wood: '#7C4F2C',
  terracotta: '#B56343',
  rust: '#8E3E1E',
  sand: '#C9B38C',
};

const EMISSIVE_COLOR_MAP: Record<string, string> = {
  cyan: '#00E5FF',
  blue: '#2E9BFF',
  ice: '#70E4FF',
  purple: '#B84CFF',
  violet: '#9D4EDD',
  pink: '#FF2D95',
  magenta: '#FF2B8A',
  orange: '#FF6B1A',
  amber: '#FF9E2C',
  lava: '#FF4500',
  magma: '#FF5412',
  red: '#FF2E3B',
  green: '#2EF29B',
  emerald: '#20E38C',
  gold: '#FFD166',
  white: '#E8F7FF',
};

function hashPrompt(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h % 90000) + 1000;
}

export function pickRandomPrompt(): { style: AIStyle; prompt: string } {
  return RANDOM_PROMPTS[Math.floor(Math.random() * RANDOM_PROMPTS.length)];
}

export function improvePromptLocally(prompt: string, style: AIStyle): string {
  const trimmed = prompt.trim();
  if (!trimmed) {
    return pickRandomPrompt().prompt;
  }
  const styleAdditions: Record<AIStyle, string> = {
    realistic: 'with physically calibrated micro-roughness variation, subtle edge wear, and fine surface grain',
    'sci-fi': 'featuring machined precision panel seams, anisotropic metallic sheen, and subtle emissive edge conduits',
    cyberpunk: 'accented with glowing neon circuit lines, dark glossy clearcoat reflections, and micro-scratches',
    industrial: 'with heavy structural wear, subtle surface grime in crevices, brushed steel abrasion, and matte oxide patina',
    fantasy: 'with arcane metallic filigree, luminous runic veins, and richly weathered relief detail',
    luxury: 'finished with refined mirror clearcoat, warm specular reflections, and delicate satin grain',
    organic: 'featuring layered natural grain, matte tactile bump relief, and subtle earthy tonal variation',
    cartoon: 'with crisp graphic color contrast, clean bold surface planes, and playful satin finish',
    minimalist: 'crafted with ultra-clean architectural matte balance, subtle fine noise, and quiet tonal harmony',
    abstract: 'combining geometric Voronoi cellular depth, prismatic iridescence, and sculpted glossy relief',
  };
  const suffix = styleAdditions[style] ?? styleAdditions.realistic;
  const cleaned = trimmed.replace(/\.+$/, '');
  return `${cleaned}, ${suffix}.`;
}

export function generateLocalMaterialRecipe(prompt: string, style: AIStyle): MaterialRecipe {
  const lower = prompt.toLowerCase();
  const seed = hashPrompt(`${prompt}|${style}|${Date.now() % 1000}`);

  // Determine base color from keywords
  let baseColor = '#4F5763';
  for (const [kw, hex] of Object.entries(COLOR_MAP)) {
    if (new RegExp(`\\b${kw}\\b`).test(lower)) {
      baseColor = hex;
      break;
    }
  }

  // Material class cues
  const isMetal = /\b(chrome|metal|metallic|steel|iron|gold|copper|bronze|brass|titanium|aluminium|aluminum|alloy|anodised|anodized|mech|armor)\b/.test(lower);
  const isGlass = /\b(glass|crystal|transparent|translucent|resin|ice|acrylic|frosted|gem)\b/.test(lower);
  const isOrganic = /\b(wood|bark|stone|rock|concrete|marble|clay|ceramic|terracotta|moss|leather|fabric|obsidian)\b/.test(lower);
  const isPlastic = /\b(plastic|rubber|polymer|vinyl|toy|acrylic|abs)\b/.test(lower);
  const isGlowing = /\b(glow|glowing|neon|emissive|plasma|energy|laser|lava|magma|rune|runic|circuit|hologram|holographic|luminous)\b/.test(lower);

  // Finish cues
  let finish: MaterialFinish = 'satin';
  if (/\b(polished|mirror|chrome)\b/.test(lower)) finish = 'polished';
  else if (/\b(glossy|shiny|lacquer|glaze|wet|vinyl)\b/.test(lower)) finish = 'glossy';
  else if (/\b(brushed|machined|anisotropic|spun)\b/.test(lower)) finish = 'brushed';
  else if (/\b(weathered|worn|rust|rusted|scratched|chipped|cracked|aged|dirty|battle)\b/.test(lower)) finish = 'weathered';
  else if (/\b(matte|rough|dusty|chalk|clay|concrete|stone|bark|rubber)\b/.test(lower)) finish = 'matte';

  // Physical base parameters
  let metallic = isMetal ? 0.92 : isGlass || isOrganic || isPlastic ? 0.04 : 0.35;
  let roughness =
    finish === 'polished'
      ? 0.09
      : finish === 'glossy'
        ? 0.16
        : finish === 'brushed'
          ? 0.28
          : finish === 'satin'
            ? 0.36
            : finish === 'weathered'
              ? 0.65
              : 0.82;

  let clearcoat = finish === 'polished' ? 0.95 : finish === 'glossy' ? 0.8 : 0.15;
  let transmission = 0;
  let opacity = 1;
  let transparent = false;
  let ior = 1.5;
  let iridescence = /\b(holographic|iridescent|prismatic|oil|pearl|opal|crystal)\b/.test(lower) ? 0.85 : 0;
  let anisotropy = finish === 'brushed' ? 0.85 : 0;
  let flatShading = /\b(low-poly|low poly|faceted|crystal|geometric)\b/.test(lower);

  if (isGlass) {
    metallic = 0;
    transparent = true;
    transmission = lower.includes('frosted') ? 0.76 : lower.includes('resin') ? 0.62 : 0.9;
    opacity = lower.includes('frosted') ? 0.58 : lower.includes('resin') ? 0.72 : 0.42;
    roughness = lower.includes('frosted') ? 0.38 : 0.06;
    ior = lower.includes('crystal') ? 2.1 : 1.52;
    clearcoat = 0.95;
  }

  // Style modifiers
  if (style === 'cyberpunk') {
    if (baseColor === '#4F5763') baseColor = '#171B24';
    metallic = Math.max(metallic, 0.72);
    clearcoat = Math.max(clearcoat, 0.65);
  } else if (style === 'luxury') {
    if (baseColor === '#4F5763') baseColor = '#DFC086';
    metallic = isOrganic ? 0.05 : Math.max(metallic, 0.88);
    roughness = Math.min(roughness, 0.24);
    clearcoat = Math.max(clearcoat, 0.55);
  } else if (style === 'industrial') {
    metallic = Math.max(metallic, 0.6);
    roughness = Math.max(roughness, 0.48);
  } else if (style === 'cartoon') {
    metallic = Math.min(metallic, 0.1);
    roughness = 0.64;
    clearcoat = 0.2;
  } else if (style === 'minimalist') {
    if (baseColor === '#4F5763') baseColor = '#D6D4CE';
    roughness = Math.max(0.55, roughness);
    clearcoat = 0.08;
  } else if (style === 'sci-fi') {
    if (baseColor === '#4F5763') baseColor = '#2A3342';
    metallic = Math.max(metallic, 0.75);
  } else if (style === 'fantasy') {
    iridescence = Math.max(iridescence, 0.35);
  }

  // Emission parsing
  let emissiveEnabled = isGlowing || style === 'cyberpunk';
  let emissiveColor = '#00E5FF';
  for (const [kw, hex] of Object.entries(EMISSIVE_COLOR_MAP)) {
    if (lower.includes(kw)) {
      emissiveColor = hex;
      if (isGlowing) break;
    }
  }
  if (lower.includes('purple') && isGlowing) emissiveColor = '#B84CFF';
  if (lower.includes('cyan') && isGlowing) emissiveColor = '#00E5FF';

  let emissionPattern: EmissionPattern = 'uniform';
  if (/\b(circuit|grid|tech|panel)\b/.test(lower)) emissionPattern = 'circuit';
  else if (/\b(edge|edges|crack|cracked|vein|veins|lava|magma|rune|runic)\b/.test(lower)) emissionPattern = 'edges';
  else if (/\b(energy|plasma|pulse|hologram)\b/.test(lower)) emissionPattern = 'energy';
  else if (isGlowing) emissionPattern = 'procedural';

  const emissiveIntensity = emissiveEnabled ? (isGlowing ? 2.2 : 1.1) : 0;

  // Procedural pattern choice
  let pattern: ProceduralPattern = 'noise';
  if (/\b(crack|cracked|vein|magma|lava|circuit|fissure)\b/.test(lower)) pattern = 'voronoi-distance';
  else if (/\b(voronoi|cell|stone|crystal|chipped|scale|scales)\b/.test(lower)) pattern = 'voronoi';
  else if (/\b(wood|marble|wave|brushed|machined|ripple|stripe|grain)\b/.test(lower)) pattern = 'wave';
  else if (/\b(checker|checkered|grid|tile|carbon)\b/.test(lower)) pattern = 'checker';
  else if (/\b(rust|bark|concrete|rock|dirt|moss|weathered|hand-painted|cloud)\b/.test(lower)) pattern = 'musgrave';
  else if (/\b(smooth|mirror|clean|pure|clear)\b/.test(lower) && !isOrganic) pattern = 'none';

  const scale =
    finish === 'brushed' ? 16 : pattern === 'checker' ? 8 : isOrganic ? 7 : 8;
  const bump =
    finish === 'weathered' || pattern === 'voronoi-distance' || lower.includes('bark')
      ? 0.55
      : finish === 'polished'
        ? 0.08
        : 0.24;

  // Procedural layers triggered by prompt descriptors
  const layers: MaterialLayer[] = [];
  if (/\b(scratch|scratches|scratched|abrasion|worn)\b/.test(lower)) {
    layers.push(createLayer('scratches', { opacity: 0.62, color: '#D8DEE8', scale: 12 }));
  }
  if (/\b(rust|rusted|corroded|oxide)\b/.test(lower)) {
    layers.push(createLayer('rust', { opacity: 0.72, color: '#8F3D1B', scale: 7 }));
  }
  if (/\b(dirt|grime|dust|mud|oil|aged)\b/.test(lower)) {
    layers.push(createLayer('dirt', { opacity: 0.52, color: '#382F25', scale: 7 }));
  }
  if (/\b(purple emissive|cyan edges|emissive detail|glowing edge)\b/.test(lower)) {
    layers.push(createLayer('emission', { opacity: 0.7, color: emissiveColor, scale: 9 }));
  }

  // Synthesize readable name from prompt keywords
  const words = prompt
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !['with', 'and', 'the', 'for', 'that', 'from', 'finish', 'surface', 'material'].includes(w.toLowerCase()))
    .slice(0, 3);
  const title =
    words.length > 0
      ? words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ')
      : `${style[0].toUpperCase() + style.slice(1)} Material`;

  const validated = validateMaterialRecipe(
    {
      name: title,
      description: `Local procedural recipe (${style}): ${prompt.trim().slice(0, 140)}`,
      baseColor,
      secondaryColor: darkenHex(baseColor, 0.36),
      metallic,
      roughness,
      opacity,
      transparent,
      ior,
      clearcoat,
      transmission,
      iridescence,
      anisotropy,
      flatShading,
      emissiveEnabled,
      emissiveColor,
      emissiveIntensity,
      emissionPattern,
      neonGlow: emissiveEnabled && emissiveIntensity >= 1.5,
      finish,
      textures: {
        pattern,
        noise: pattern === 'noise' || pattern === 'musgrave',
        voronoi: pattern === 'voronoi' || pattern === 'voronoi-distance',
        bump,
        normalStrength: Math.min(1.6, bump * 2.4),
        displacement: pattern === 'voronoi-distance' && bump > 0.45 ? 0.025 : 0,
        scale,
        surfaceNoise: finish === 'weathered' ? 0.5 : finish === 'matte' ? 0.36 : 0.18,
        detailFrequency: 5,
        seed,
        contrast: 0.58,
      },
      layers,
    },
    'local-demo'
  );

  return validated.recipe;
}
