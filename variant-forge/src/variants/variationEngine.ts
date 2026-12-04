import * as THREE from 'three';
import {
  extractColorsFromImageSource,
  getNearestColorName,
  hexToRgb,
} from './modelAnalyzer';
import {
  applySurfaceRegionsToMesh,
  disposeSurfaceRegionCache,
} from './surfaceSelectionEngine';
import type {
  ColorSwatch,
  DetectedPart,
  ImportedTexture,
  ModelVariation,
  PartAssignment,
  VariationStrategy,
} from './types';

export interface BaselineMaterialInfo {
  color: THREE.Color;
  map: THREE.Texture | null;
  roughness: number;
  metalness: number;
}

const luminanceTextureCache = new Map<string, THREE.CanvasTexture>();
const scaledTextureCache = new Map<string, THREE.Texture>();

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
}

/** Deterministic PRNG (Mulberry32) so seed + settings yield reproducible sets */
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Converts a coloured albedo texture into a neutral high-key luminance texture
 * so multiplying by `material.color` tints it vividly and accurately without
 * muddying hues (e.g. a green pillow texture recoloured to crimson stays clean red).
 */
function getOrCreateLuminanceTexture(
  sourceTex: THREE.Texture,
  maxAnisotropy = 4
): THREE.Texture {
  const cached = luminanceTextureCache.get(sourceTex.uuid);
  if (cached) return cached;

  const img = sourceTex.image as
    | HTMLImageElement
    | HTMLCanvasElement
    | ImageBitmap
    | undefined;
  if (!img) return sourceTex;

  try {
    const rawW = 'naturalWidth' in img ? img.naturalWidth || img.width : img.width;
    const rawH = 'naturalHeight' in img ? img.naturalHeight || img.height : img.height;
    const width = Math.min(512, Math.max(64, rawW || 256));
    const height = Math.min(512, Math.max(64, rawH || 256));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return sourceTex;

    ctx.drawImage(img as CanvasImageSource, 0, 0, width, height);
    const imgData = ctx.getImageData(0, 0, width, height);
    const d = imgData.data;

    let sumLuma = 0;
    const pixelCount = width * height;
    for (let i = 0; i < d.length; i += 4) {
      sumLuma += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    }
    const meanLuma = Math.max(20, sumLuma / Math.max(1, pixelCount));

    // Normalize contrast around bright neutral (~232) so surface grain remains crisp
    for (let i = 0; i < d.length; i += 4) {
      const luma = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const delta = (luma - meanLuma) * 0.85;
      const out = Math.max(125, Math.min(255, Math.round(234 + delta)));
      d[i] = out;
      d[i + 1] = out;
      d[i + 2] = out;
    }

    ctx.putImageData(imgData, 0, 0);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = sourceTex.flipY;
    tex.wrapS = sourceTex.wrapS;
    tex.wrapT = sourceTex.wrapT;
    tex.repeat.copy(sourceTex.repeat);
    tex.offset.copy(sourceTex.offset);
    tex.anisotropy = Math.min(4, maxAnisotropy);
    tex.needsUpdate = true;

    luminanceTextureCache.set(sourceTex.uuid, tex);
    return tex;
  } catch {
    return sourceTex;
  }
}

function getWithTextureScale(tex: THREE.Texture, scale?: number): THREE.Texture {
  if (!scale || Math.abs(scale - tex.repeat.x) < 0.05) return tex;
  const key = `${tex.uuid}@${scale.toFixed(2)}`;
  const cached = scaledTextureCache.get(key);
  if (cached) return cached;
  const cloned = tex.clone();
  cloned.wrapS = THREE.RepeatWrapping;
  cloned.wrapT = THREE.RepeatWrapping;
  cloned.repeat.set(scale, scale);
  cloned.needsUpdate = true;
  scaledTextureCache.set(key, cloned);
  return cloned;
}

export function disposeLuminanceCache(): void {
  luminanceTextureCache.forEach((tex) => tex.dispose());
  luminanceTextureCache.clear();
  scaledTextureCache.forEach((tex) => tex.dispose());
  scaledTextureCache.clear();
  disposeSurfaceRegionCache();
}

export async function loadImportedTextureFile(file: File): Promise<ImportedTexture> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(`Failed to read texture "${file.name}"`));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Invalid image file "${file.name}"`));
    image.src = dataUrl;
  });

  const texture = new THREE.Texture(img);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.needsUpdate = true;

  const extractedHexes = extractColorsFromImageSource(img, 5);
  const cleanName = file.name.replace(/\.[^.]+$/, '');

  return {
    id: `tex-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    dataUrl,
    texture,
    extractedHexes,
    enabled: true,
  };
}

function isAccentPartName(name: string): boolean {
  return /pillow|cushion|throw|runner|duvet|blanket|trim|accent|fabric|seat|back|pad|handle|button|stripe|logo/i.test(
    name
  );
}

function isStructuralPartName(name: string): boolean {
  return /frame|leg|base|headboard|wood|metal|stand|body|shell|chassis/i.test(name);
}

function hexDistance(a: string, b: string): number {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return Math.hypot(ar - br, ag - bg, ab - bb);
}

export interface GenerateVariationsOptions {
  modelName: string;
  parts: DetectedPart[];
  swatches: ColorSwatch[];
  importedTextures: ImportedTexture[];
  count: number;
  strategy: VariationStrategy;
  seed: number;
  applyImportedTextures: boolean;
}

export function generateVariations({
  modelName,
  parts,
  swatches,
  importedTextures,
  count,
  strategy,
  seed,
  applyImportedTextures,
}: GenerateVariationsOptions): ModelVariation[] {
  const safeCount = Math.max(1, Math.min(50, Math.round(count)));
  const activeSwatches = swatches.filter((s) => s.enabled);
  const fallbackSwatches: ColorSwatch[] =
    activeSwatches.length > 0
      ? activeSwatches
      : parts.map((p, idx) => ({
          id: `fallback-${idx}`,
          hex: p.initialHex,
          name: p.initialColorName,
          source: 'initial',
          sourceLabel: p.name,
          enabled: true,
        }));

  const enabledTextures = applyImportedTextures
    ? importedTextures.filter((t) => t.enabled)
    : [];

  const modelSlug = slugify(modelName || 'model') || 'model';
  const rng = createRng(seed * 7919 + safeCount * 31 + parts.length * 13);
  const seenSignatures = new Set<string>();
  const variations: ModelVariation[] = [];

  // Create a seed-shuffled copy of the swatch pool for deterministic, non-repeating cycling
  const cycledPool = [...fallbackSwatches];
  if (seed > 1) {
    for (let k = cycledPool.length - 1; k > 0; k -= 1) {
      const j = Math.floor(rng() * (k + 1));
      [cycledPool[k], cycledPool[j]] = [cycledPool[j], cycledPool[k]];
    }
  }

  // Prioritize unlocked surface regions & accent parts for variation summaries & filenames
  const unlockedParts = parts.filter((p) => !p.locked);
  const unlockedSurfaceRegions = unlockedParts.filter((p) => p.isSurfaceRegion);
  const unlockedAccents = unlockedParts.filter((p) => isAccentPartName(p.name));
  const summaryCandidates =
    unlockedSurfaceRegions.length > 0
      ? unlockedSurfaceRegions
      : unlockedAccents.length > 0
        ? unlockedAccents
        : unlockedParts.length > 0
          ? unlockedParts
          : parts;

  for (let i = 0; i < safeCount; i += 1) {
    let bestAssignments: Record<string, PartAssignment> | null = null;
    let bestSignature = '';
    const maxAttempts = i === 0 ? 1 : 16;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const assignments: Record<string, PartAssignment> = {};
      const usedAccentHexes = new Set<string>();
      let unlockedCounter = 0;

      for (let pIdx = 0; pIdx < parts.length; pIdx += 1) {
        const part = parts[pIdx];
        const isPinnedOriginal = part.pinnedTextureId === '__original__';
        const pinnedTex =
          part.pinnedTextureId && !isPinnedOriginal
            ? importedTextures.find((t) => t.id === part.pinnedTextureId) ?? null
            : null;

        if (part.locked) {
          const lockedHex = (part.customHex || part.initialHex).toUpperCase();
          assignments[part.id] = {
            partId: part.id,
            partName: part.name,
            hex: lockedHex,
            colorName: getNearestColorName(lockedHex),
            textureId: pinnedTex?.id ?? null,
            textureName: pinnedTex?.name ?? null,
            locked: true,
          };
          continue;
        }

        const isAccent = isAccentPartName(part.name);
        const isStructural = isStructuralPartName(part.name);
        const localIdx = unlockedCounter;
        unlockedCounter += 1;

        // Variation 1 honours a freshly applied surface region colour OR preserves initial colours on full model
        if (i === 0 && part.isSurfaceRegion && part.customHex) {
          const pickedHex = part.customHex.toUpperCase();
          assignments[part.id] = {
            partId: part.id,
            partName: part.name,
            hex: pickedHex,
            colorName: getNearestColorName(pickedHex),
            textureId: pinnedTex?.id ?? null,
            textureName: pinnedTex?.name ?? null,
            locked: false,
          };
          continue;
        }

        if (i === 0 && seed === 1 && unlockedParts.length === parts.length) {
          const initialHex = (part.customHex || part.initialHex).toUpperCase();
          assignments[part.id] = {
            partId: part.id,
            partName: part.name,
            hex: initialHex,
            colorName: getNearestColorName(initialHex),
            textureId: pinnedTex?.id ?? null,
            textureName: pinnedTex?.name ?? null,
            locked: false,
          };
          continue;
        }

        let chosenSwatch: ColorSwatch;
        const poolLen = cycledPool.length;

        if (strategy === 'accent-focus' && isStructural && !isAccent && unlockedParts.length > 2) {
          // Keep structural frame steady while rotating pillows/cushions through every colour
          chosenSwatch = {
            id: `keep-${part.id}`,
            hex: part.initialHex,
            name: part.initialColorName,
            source: 'initial',
            sourceLabel: part.name,
            enabled: true,
          };
        } else if (strategy === 'balanced') {
          // Systematic distinct round-robin across cycledPool so 10 variants => 10 distinct colours
          const stride = localIdx === 0 ? 0 : Math.max(1, Math.floor(poolLen / 2)) + localIdx - 1;
          let candidate = cycledPool[(i + stride + attempt) % poolLen];

          if (isAccent && poolLen > 2) {
            const contrasting = cycledPool.find(
              (s) =>
                !usedAccentHexes.has(s.hex) &&
                Array.from(usedAccentHexes).every((uh) => hexDistance(s.hex, uh) > 45)
            );
            if (usedAccentHexes.has(candidate.hex) && contrasting) {
              candidate = contrasting;
            }
          }

          if (
            isStructural &&
            unlockedParts.length > 3 &&
            i % 2 === 0 &&
            attempt === 0
          ) {
            chosenSwatch = {
              id: `orig-${part.id}`,
              hex: part.initialHex,
              name: part.initialColorName,
              source: 'initial',
              sourceLabel: part.name,
              enabled: true,
            };
          } else {
            chosenSwatch = candidate;
          }
        } else {
          // full-shuffle: deterministic spread across entire pool
          const idx = (i * 3 + localIdx * 2 + attempt + Math.floor(rng() * poolLen)) % poolLen;
          chosenSwatch = cycledPool[idx];
        }

        if (isAccent || unlockedParts.length <= 3) {
          usedAccentHexes.add(chosenSwatch.hex);
        }

        // Cycle active built-in & user-uploaded textures onto unlocked parts (or honour pinnedTextureId)
        let assignedTex: ImportedTexture | null = pinnedTex;
        if (!assignedTex && !isPinnedOriginal && enabledTextures.length > 0) {
          const shouldMapTex =
            strategy === 'full-shuffle'
              ? true
              : isAccent || part.isSurfaceRegion || unlockedParts.length <= 3 || (i + localIdx) % 2 === 0;
          if (shouldMapTex) {
            assignedTex =
              enabledTextures[(i + localIdx + attempt) % enabledTextures.length];
          }
        }

        assignments[part.id] = {
          partId: part.id,
          partName: part.name,
          hex: chosenSwatch.hex.toUpperCase(),
          colorName: chosenSwatch.name || getNearestColorName(chosenSwatch.hex),
          textureId: assignedTex?.id ?? null,
          textureName: assignedTex?.name ?? null,
          locked: false,
        };
      }

      const sig = parts
        .map((p) => {
          const a = assignments[p.id];
          return `${a.hex}:${a.textureId ?? ''}`;
        })
        .join('|');

      bestAssignments = assignments;
      bestSignature = sig;
      if (!seenSignatures.has(sig)) break;
    }

    seenSignatures.add(bestSignature);
    const finalAssignments = bestAssignments!;

    const highlights = summaryCandidates
      .slice(0, 2)
      .map((p) => finalAssignments[p.id])
      .filter(Boolean);

    const summary = highlights
      .map((a) => `${a.colorName} ${a.partName}`)
      .join(' · ');

    const slugParts = highlights.map(
      (a) => `${slugify(a.colorName)}-${slugify(a.partName)}`
    );

    const num = String(i + 1).padStart(2, '0');
    const slug = `${modelSlug}_v${num}${slugParts.length ? `_${slugParts.join('_')}` : ''}`;

    variations.push({
      id: `var-${seed}-${num}`,
      index: i + 1,
      label: `Variation ${num}`,
      slug,
      summary: summary || `Variation ${num}`,
      assignments: finalAssignments,
    });
  }

  return variations;
}

export interface ApplyVariationOptions {
  selectedPartId?: string | null;
  selectedPartIds?: string[];
  maxAnisotropy?: number;
}

/**
 * Applies a ModelVariation's colours and imported textures directly onto the live
 * Three.js scene graph for real-time viewport preview OR right before exporting.
 */
export function applyVariationToModel(
  root: THREE.Object3D,
  parts: DetectedPart[],
  variation: ModelVariation | null,
  baselineMaterials: Map<string, BaselineMaterialInfo>,
  importedTextures: ImportedTexture[],
  options: ApplyVariationOptions = {}
): void {
  const { selectedPartId = null, selectedPartIds = [], maxAnisotropy = 4 } = options;
  const selectedSet = new Set<string>(selectedPartIds);
  if (selectedPartId) selectedSet.add(selectedPartId);

  const textureLookup = new Map<string, ImportedTexture>();
  importedTextures.forEach((t) => textureLookup.set(t.id, t));

  const meshLookup = new Map<string, THREE.Mesh>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      meshLookup.set(obj.uuid, obj);
    }
  });

  // Group non-destructive surface regions by meshUuid so those meshes stay 100% UNSPLIT!
  const regionsByMesh = new Map<string, DetectedPart[]>();
  const basePartByMesh = new Map<string, DetectedPart>();
  for (const part of parts) {
    if (part.isSurfaceRegion && part.triangleIndices && part.triangleIndices.length > 0) {
      const list = regionsByMesh.get(part.meshUuid) ?? [];
      list.push(part);
      regionsByMesh.set(part.meshUuid, list);
    } else if (!basePartByMesh.has(part.meshUuid)) {
      basePartByMesh.set(part.meshUuid, part);
    }
  }

  const handledRegionMeshes = new Set<string>();
  regionsByMesh.forEach((regionParts, meshUuid) => {
    const mesh = meshLookup.get(meshUuid);
    if (!mesh) return;
    handledRegionMeshes.add(meshUuid);
    applySurfaceRegionsToMesh(
      mesh,
      basePartByMesh.get(meshUuid),
      regionParts,
      variation,
      baselineMaterials,
      textureLookup,
      { selectedPartId, selectedPartIds, maxAnisotropy }
    );
  });

  for (const part of parts) {
    if (part.isSurfaceRegion) continue;
    if (handledRegionMeshes.has(part.meshUuid)) continue;

    const mesh = meshLookup.get(part.meshUuid);
    if (!mesh) continue;

    const mat =
      part.materialIndex !== null && Array.isArray(mesh.material)
        ? (mesh.material[part.materialIndex] as THREE.MeshStandardMaterial | undefined)
        : (mesh.material as THREE.MeshStandardMaterial | undefined);

    if (!mat || !(mat instanceof THREE.MeshStandardMaterial)) continue;

    const baseline = baselineMaterials.get(part.id);
    const assignment = variation?.assignments[part.id];

    const targetHex = (assignment?.hex || part.initialHex).toUpperCase();
    const assignedTexture = assignment?.textureId
      ? textureLookup.get(assignment.textureId) ?? null
      : null;

    if (assignedTexture) {
      // Use luminance-normalized version of the imported texture tinted by targetHex
      const lumTex = getOrCreateLuminanceTexture(assignedTexture.texture, maxAnisotropy);
      mat.map = getWithTextureScale(lumTex, part.textureScale);
      mat.color.set(targetHex);
    } else if (baseline?.map) {
      const sameAsInitial = hexDistance(targetHex, part.initialHex) < 8;
      if (sameAsInitial) {
        mat.map = getWithTextureScale(baseline.map, part.textureScale);
        mat.color.copy(baseline.color);
      } else {
        const lumTex = getOrCreateLuminanceTexture(baseline.map, maxAnisotropy);
        mat.map = getWithTextureScale(lumTex, part.textureScale);
        mat.color.set(targetHex);
      }
    } else {
      mat.map = null;
      mat.color.set(targetHex);
    }

    if (mat.vertexColors) {
      mat.vertexColors = false;
    }

    if (baseline) {
      mat.roughness =
        typeof part.customRoughness === 'number' ? part.customRoughness : baseline.roughness;
      mat.metalness = baseline.metalness;
    } else if (typeof part.customRoughness === 'number') {
      mat.roughness = part.customRoughness;
    }

    // Subtle selection highlight for interactive editing (supports 1 or multiple selected parts)
    if (selectedSet.has(part.id)) {
      mat.emissive.set('#F59E0B');
      mat.emissiveIntensity = 0.22;
    } else {
      mat.emissive.set('#000000');
      mat.emissiveIntensity = 0;
    }

    mat.needsUpdate = true;
  }
}
