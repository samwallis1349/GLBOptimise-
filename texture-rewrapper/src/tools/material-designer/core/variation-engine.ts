import type {
  MaterialFinish,
  MaterialRecipe,
  ModelZone,
  ProceduralPattern,
  VariationItem,
  VariationOptions,
  VariationPaletteMode,
} from '../types.ts';
import { cloneRecipe, darkenHex, uid } from '../ai/recipe-validator.ts';
import { FINISH_PROFILES } from '../materials/preset-library.ts';
import { renderMaterialThumbnail } from './texture-engine.ts';

const PATTERNS: ProceduralPattern[] = [
  'none',
  'noise',
  'voronoi',
  'wave',
  'checker',
  'musgrave',
  'voronoi-distance',
];

const FINISHES: MaterialFinish[] = [
  'glossy',
  'matte',
  'satin',
  'brushed',
  'polished',
  'weathered',
];

function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToHsl(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
        break;
      case g:
        h = ((b - r) / d + 2) / 6;
        break;
      case b:
        h = ((r - g) / d + 4) / 6;
        break;
    }
  }
  return [h, s, l];
}

function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 1) + 1) % 1;
  const ss = Math.max(0, Math.min(1, s));
  const ll = Math.max(0.06, Math.min(0.94, l));
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  let r = ll;
  let g = ll;
  let b = ll;
  if (ss !== 0) {
    const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss;
    const p = 2 * ll - q;
    r = hue2rgb(p, q, hh + 1 / 3);
    g = hue2rgb(p, q, hh);
    b = hue2rgb(p, q, hh - 1 / 3);
  }
  const toHex = (v: number) => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function pickColorForPalette(
  baseHex: string,
  paletteMode: VariationPaletteMode,
  rng: () => number,
  targetHue?: number,
  isSecondaryArea = false
): string {
  const [baseH] = hexToHsl(baseHex);
  const hue = typeof targetHue === 'number' ? targetHue : (baseH + rng()) % 1;

  if (paletteMode === 'vibrant') {
    const sat = 0.62 + rng() * 0.3;
    const lit = isSecondaryArea ? 0.34 + rng() * 0.32 : 0.4 + rng() * 0.22;
    return hslToHex(hue, sat, lit);
  }

  if (paletteMode === 'studio') {
    // Refined industrial & architectural finishes: deep slates, warm coppers, matte olives, stone ivories
    const isNeutral = rng() < 0.34;
    const sat = isNeutral ? 0.04 + rng() * 0.14 : 0.18 + rng() * 0.3;
    const lit = isNeutral ? 0.16 + rng() * 0.66 : 0.24 + rng() * 0.44;
    return hslToHex(hue, sat, lit);
  }

  if (paletteMode === 'random') {
    const sat = 0.12 + rng() * 0.84;
    const lit = 0.16 + rng() * 0.68;
    return hslToHex(rng(), sat, lit);
  }

  // 'harmonious' (default): distinct, visually cohesive multi-part colourways
  const sat = isSecondaryArea ? 0.22 + rng() * 0.52 : 0.32 + rng() * 0.46;
  const lit = isSecondaryArea ? 0.2 + rng() * 0.56 : 0.26 + rng() * 0.44;
  return hslToHex(hue, sat, lit);
}

export function createVariationRecipe(
  base: MaterialRecipe,
  options: VariationOptions,
  label: string,
  seed: number,
  targetHue?: number,
  isSecondaryArea = false
): MaterialRecipe {
  const rng = createRng(seed);
  const next = cloneRecipe(base);
  next.id = uid('var');
  next.source = 'variation';
  next.name = label;
  next.textures.seed = Math.floor(rng() * 90000) + 1000;

  if (options.randomizeColor && !options.locks.color) {
    next.baseColor = pickColorForPalette(
      base.baseColor,
      options.paletteMode || 'harmonious',
      rng,
      targetHue,
      isSecondaryArea
    );
    next.secondaryColor = darkenHex(next.baseColor, 0.22 + rng() * 0.26);
  }

  if (options.randomizeFinish && !options.locks.finish) {
    const chosenFinish = FINISHES[Math.floor(rng() * FINISHES.length)];
    const patch = FINISH_PROFILES[chosenFinish].apply(next);
    Object.assign(next, patch);
    if (patch.textures) {
      next.textures = { ...next.textures, ...patch.textures };
    }
  }

  if (options.randomizeMetallic && !options.locks.metallic) {
    next.metallic = Number(
      Math.max(0, Math.min(1, rng() < 0.35 ? rng() * 0.2 : 0.45 + rng() * 0.55)).toFixed(2)
    );
  }

  if (options.randomizeRoughness && !options.locks.roughness) {
    next.roughness = Number((0.05 + rng() * 0.88).toFixed(2));
  }

  if (options.randomizeEmission && !options.locks.emission) {
    const shouldEmit = base.emissiveEnabled ? rng() > 0.2 : rng() > 0.58;
    next.emissiveEnabled = shouldEmit;
    if (shouldEmit) {
      next.emissiveColor = hslToHex(rng(), 0.85, 0.55);
      next.emissiveIntensity = Number((0.8 + rng() * 2.1).toFixed(2));
      next.neonGlow = next.emissiveIntensity > 1.5;
    } else {
      next.emissiveIntensity = 0;
      next.neonGlow = false;
    }
  }

  if (options.randomizePattern && !options.locks.pattern) {
    const p = PATTERNS[Math.floor(rng() * PATTERNS.length)];
    next.textures.pattern = p;
    next.textures.noise = p === 'noise' || p === 'musgrave';
    next.textures.voronoi = p === 'voronoi' || p === 'voronoi-distance';
    next.textures.bump = Number((0.08 + rng() * 0.5).toFixed(2));
    next.textures.normalStrength = Number((0.25 + rng() * 1.1).toFixed(2));
  }

  if (options.randomizeScale && !options.locks.scale) {
    next.textures.scale = Number((2 + rng() * 18).toFixed(1));
  }

  return next;
}

export interface GenerateVariationsContext {
  baseMaterial: MaterialRecipe;
  zones: ModelZone[];
  materials: MaterialRecipe[];
  activeZoneId: string | 'all';
}

const HARMONY_OFFSETS: number[][] = [
  [0, 0.5, 0.08, 0.58, 0.25, 0.75],        // Complementary + subtle accent
  [0, 0.33, 0.66, 0.16, 0.5, 0.83],        // Triadic
  [0, 0.42, 0.58, 0.08, 0.92, 0.25],       // Split-complementary
  [0, 0.09, 0.18, 0.52, 0.27, 0.61],       // Analogous + pop accent
];

/**
 * Generates a single instant multi-area colourway variation for one-click "Randomise Area Colours".
 */
export function createQuickAreaColorway(
  ctx: GenerateVariationsContext,
  options: VariationOptions,
  seed: number
): VariationItem {
  const unlockedZones = ctx.zones.filter((z) => !z.locked);
  const rng = createRng(seed);
  const rootHue = rng();
  const offsets = HARMONY_OFFSETS[Math.abs(seed) % HARMONY_OFFSETS.length];

  if (unlockedZones.length > 1) {
    const zoneRecipes: Record<string, MaterialRecipe> = {};
    const swatchColors: string[] = [];
    let primaryRecipe: MaterialRecipe | null = null;

    unlockedZones.forEach((zone, zIdx) => {
      const origMat = ctx.materials.find((m) => m.id === zone.materialId) || ctx.baseMaterial;
      const hue =
        options.paletteMode === 'random'
          ? rng()
          : (rootHue + offsets[zIdx % offsets.length] + (rng() - 0.5) * 0.06 + 1) % 1;
      const varied = createVariationRecipe(
        origMat,
        { ...options, randomizeColor: true, locks: { ...options.locks, color: false } },
        `${zone.name} · Colourway`,
        seed + zIdx * 1013,
        hue,
        zIdx > 0
      );
      zoneRecipes[zone.id] = varied;
      swatchColors.push(varied.baseColor);
      if (!primaryRecipe) primaryRecipe = varied;
    });

    const hero = primaryRecipe || cloneRecipe(ctx.baseMaterial);
    hero.name = 'Quick Colourway';
    return {
      id: uid('var'),
      seed,
      scope: 'unlocked-zones',
      recipe: hero,
      zoneRecipes,
      swatchColors: swatchColors.slice(0, 6),
      thumbnail: renderMaterialThumbnail(hero, 96),
      favorite: false,
      selectedForCompare: false,
    };
  }

  const recipe = createVariationRecipe(
    ctx.baseMaterial,
    { ...options, randomizeColor: true, locks: { ...options.locks, color: false } },
    `${ctx.baseMaterial.name} · Colourway`,
    seed,
    rootHue
  );
  return {
    id: recipe.id,
    seed,
    scope: ctx.activeZoneId !== 'all' ? 'selected-zone' : 'whole-model',
    targetZoneId: ctx.activeZoneId !== 'all' ? ctx.activeZoneId : undefined,
    recipe,
    swatchColors: [recipe.baseColor],
    thumbnail: renderMaterialThumbnail(recipe, 96),
    favorite: false,
    selectedForCompare: false,
  };
}

/**
 * Generates N user-defined variations (1..100) for:
 * - 'unlocked-zones': randomises colours (and any toggled properties) across every unlocked segregated area
 * - 'selected-zone': varies ONLY the currently selected area of the model
 * - 'whole-model': varies the single material across the full model
 */
export async function generateVariationsAsync(
  ctx: GenerateVariationsContext,
  options: VariationOptions,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal
): Promise<VariationItem[]> {
  const results: VariationItem[] = [];
  const total = Math.max(1, Math.min(100, Math.round(options.count || 6)));
  const chunkSize = 4;

  const unlockedZones = ctx.zones.filter((z) => !z.locked);
  const effectiveScope =
    options.scope === 'selected-zone' && ctx.activeZoneId === 'all'
      ? 'whole-model'
      : options.scope === 'unlocked-zones' && unlockedZones.length <= 1
        ? ctx.activeZoneId !== 'all'
          ? 'selected-zone'
          : 'whole-model'
        : options.scope;

  const targetZone = ctx.zones.find((z) => z.id === ctx.activeZoneId);

  for (let i = 0; i < total; i += chunkSize) {
    if (signal?.aborted) {
      throw new DOMException('Variation generation cancelled', 'AbortError');
    }
    const end = Math.min(total, i + chunkSize);
    for (let j = i; j < end; j++) {
      const itemSeed = options.seed + j * 7919 + 17;

      if (effectiveScope === 'unlocked-zones') {
        const rng = createRng(itemSeed);
        // Evenly distribute base hues across the batch via golden ratio conjugate so N variations never cluster!
        const goldenHue = ((options.seed * 0.0013 + j * 0.61803398875 + rng() * 0.08) % 1 + 1) % 1;
        const offsets = HARMONY_OFFSETS[j % HARMONY_OFFSETS.length];
        const zoneRecipes: Record<string, MaterialRecipe> = {};
        const swatchColors: string[] = [];
        let primaryRecipe: MaterialRecipe | null = null;

        unlockedZones.forEach((zone, zIdx) => {
          const origMat =
            ctx.materials.find((m) => m.id === zone.materialId) || ctx.baseMaterial;
          const zHue =
            options.paletteMode === 'random'
              ? rng()
              : (goldenHue + offsets[zIdx % offsets.length] + (rng() - 0.5) * 0.06 + 1) % 1;
          const varied = createVariationRecipe(
            origMat,
            options,
            `${zone.name} · V${j + 1}`,
            itemSeed + zIdx * 1013,
            zHue,
            zIdx > 0
          );
          zoneRecipes[zone.id] = varied;
          swatchColors.push(varied.baseColor);
          if (!primaryRecipe) primaryRecipe = varied;
        });

        const hero =
          primaryRecipe ||
          createVariationRecipe(ctx.baseMaterial, options, `Colourway ${j + 1}`, itemSeed, goldenHue);
        hero.name = `Colourway #${String(j + 1).padStart(2, '0')}`;
        const thumbnail = renderMaterialThumbnail(hero, 96);

        results.push({
          id: uid('var'),
          seed: itemSeed,
          scope: 'unlocked-zones',
          recipe: hero,
          zoneRecipes,
          swatchColors: swatchColors.slice(0, 6),
          thumbnail,
          favorite: false,
          selectedForCompare: false,
        });
      } else {
        const rng = createRng(itemSeed);
        const goldenHue = ((options.seed * 0.0013 + j * 0.61803398875 + rng() * 0.08) % 1 + 1) % 1;
        const label =
          effectiveScope === 'selected-zone' && targetZone
            ? `${targetZone.name} · #${String(j + 1).padStart(2, '0')}`
            : `${ctx.baseMaterial.name} · #${String(j + 1).padStart(2, '0')}`;
        const recipe = createVariationRecipe(
          ctx.baseMaterial,
          options,
          label,
          itemSeed,
          options.paletteMode === 'random' ? undefined : goldenHue
        );
        const thumbnail = renderMaterialThumbnail(recipe, 96);

        results.push({
          id: recipe.id,
          seed: itemSeed,
          scope: effectiveScope,
          targetZoneId: effectiveScope === 'selected-zone' ? targetZone?.id : undefined,
          recipe,
          swatchColors: [recipe.baseColor],
          thumbnail,
          favorite: false,
          selectedForCompare: false,
        });
      }
    }
    onProgress?.(end, total);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  return results;
}

export function deduplicateVariations(items: VariationItem[]): {
  kept: VariationItem[];
  removedCount: number;
} {
  const seen = new Set<string>();
  const kept: VariationItem[] = [];

  for (const item of items) {
    const r = item.recipe;
    const [h, s, l] = hexToHsl(r.baseColor);
    const sig = [
      item.scope,
      ...(item.swatchColors || [r.baseColor]).slice(0, 3).map((hex) => {
        const [zh, zs, zl] = hexToHsl(hex);
        return `${Math.round(zh * 12)}:${Math.round(zs * 3)}:${Math.round(zl * 3)}`;
      }),
      Math.round(h * 12),
      Math.round(s * 4),
      Math.round(l * 4),
      Math.round(r.metallic * 4),
      Math.round(r.roughness * 4),
      r.emissiveEnabled ? 1 : 0,
      r.textures.pattern,
      r.finish,
    ].join('|');

    if (!seen.has(sig) || item.favorite) {
      seen.add(sig);
      kept.push(item);
    }
  }

  return { kept, removedCount: items.length - kept.length };
}
