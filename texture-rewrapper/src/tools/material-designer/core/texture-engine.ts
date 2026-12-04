import type { GeneratedTextureSet, MaterialLayer, MaterialRecipe } from '../types.ts';
import { blendChannel } from '../materials/material-layers.ts';

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

// Fast deterministic integer hash for seamless tileable procedural noise
function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function tileableValueNoise(x: number, y: number, period: number, seed: number): number {
  const p = Math.max(1, Math.round(period));
  const fx = ((x % p) + p) % p;
  const fy = ((y % p) + p) % p;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = (x0 + 1) % p;
  const y1 = (y0 + 1) % p;
  const tx = fade(fx - x0);
  const ty = fade(fy - y0);

  const c00 = hash2(x0, y0, seed);
  const c10 = hash2(x1, y0, seed);
  const c01 = hash2(x0, y1, seed);
  const c11 = hash2(x1, y1, seed);

  const a = c00 + (c10 - c00) * tx;
  const b = c01 + (c11 - c01) * tx;
  return a + (b - a) * ty;
}

function fbm(u: number, v: number, baseScale: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = Math.max(1, Math.round(baseScale));
  for (let i = 0; i < octaves; i++) {
    sum += tileableValueNoise(u * freq, v * freq, freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / (norm || 1);
}

function voronoiSample(
  u: number,
  v: number,
  cells: number,
  seed: number
): { f1: number; f2: number; edge: number; cellId: number } {
  const p = Math.max(2, Math.round(cells));
  const x = u * p;
  const y = v * p;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let f1 = 99;
  let f2 = 99;
  let bestId = 0;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ((ix + dx) % p + p) % p;
      const cy = ((iy + dy) % p + p) % p;
      const rx = hash2(cx, cy, seed);
      const ry = hash2(cx, cy, seed + 419);
      const px = ix + dx + rx;
      const py = iy + dy + ry;
      const dist = Math.hypot(px - x, py - y);
      if (dist < f1) {
        f2 = f1;
        f1 = dist;
        bestId = hash2(cx, cy, seed + 887);
      } else if (dist < f2) {
        f2 = dist;
      }
    }
  }
  const edge = Math.max(0, Math.min(1, (f2 - f1) * 1.4));
  return { f1: Math.min(1, f1), f2: Math.min(1, f2), edge, cellId: bestId };
}

function evaluatePattern(
  u: number,
  v: number,
  recipe: MaterialRecipe
): { value: number; edge: number } {
  const { pattern, scale, detailFrequency, seed, contrast } = recipe.textures;
  const octaves = Math.max(2, Math.min(5, Math.round(detailFrequency / 3) + 2));
  let val = 0.5;
  let edge = 0;

  switch (pattern) {
    case 'none':
      val = 0.5;
      break;
    case 'noise':
      val = fbm(u, v, scale, Math.min(4, octaves), seed);
      break;
    case 'musgrave': {
      const warp = fbm(u + 0.17, v + 0.31, Math.max(2, scale * 0.5), 3, seed + 31);
      const ridge = 1 - Math.abs(fbm(u + warp * 0.2, v + warp * 0.2, scale, octaves, seed + 7) * 2 - 1);
      val = ridge * ridge;
      break;
    }
    case 'voronoi': {
      const vor = voronoiSample(u, v, scale, seed);
      val = vor.cellId * 0.65 + (1 - vor.f1) * 0.35;
      edge = 1 - vor.edge;
      break;
    }
    case 'voronoi-distance': {
      const vor = voronoiSample(u, v, scale, seed);
      val = vor.edge;
      edge = Math.pow(1 - vor.edge, 3);
      break;
    }
    case 'wave': {
      const freq = Math.max(2, Math.round(scale));
      if (recipe.finish === 'brushed' || recipe.anisotropy > 0.5) {
        // Directional brushed micro-grooves
        const streak = tileableValueNoise(u * 2, v * freq * 3, freq * 3, seed);
        const fine = tileableValueNoise(u * 4, v * freq * 6, freq * 6, seed + 53);
        val = streak * 0.65 + fine * 0.35;
      } else {
        const turb = fbm(u, v, Math.max(2, scale * 0.6), 3, seed + 19) * 1.4;
        val = 0.5 + 0.5 * Math.sin((u * freq + turb) * Math.PI * 2);
      }
      break;
    }
    case 'checker': {
      const freq = Math.max(2, Math.round(scale));
      const cx = Math.floor(u * freq) % 2;
      const cy = Math.floor(v * freq) % 2;
      val = (cx ^ cy) === 0 ? 0.85 : 0.15;
      break;
    }
  }

  // Apply contrast curve
  const c = 0.4 + contrast * 1.4;
  val = Math.max(0, Math.min(1, (val - 0.5) * c + 0.5));
  return { value: val, edge };
}

function evaluateLayerMask(u: number, v: number, layer: MaterialLayer, idx: number): number {
  const seed = 7001 + idx * 577;
  const s = Math.max(1, layer.scale);
  switch (layer.type) {
    case 'base-paint':
      return 0.65 + 0.35 * fbm(u, v, Math.max(2, s * 0.5), 3, seed);
    case 'metallic-coating': {
      const flake = tileableValueNoise(u * s * 3, v * s * 3, Math.round(s * 3), seed);
      return Math.max(0, Math.min(1, 0.4 + flake * 0.6));
    }
    case 'dirt': {
      const n = fbm(u, v, s, 4, seed);
      return Math.max(0, Math.min(1, (n - (0.52 - layer.intensity * 0.35)) * 2.4));
    }
    case 'rust': {
      const n1 = fbm(u, v, s, 4, seed);
      const n2 = fbm(u + 0.2, v - 0.1, s * 2, 3, seed + 13);
      const raw = n1 * 0.7 + n2 * 0.3;
      return Math.max(0, Math.min(1, (raw - (0.58 - layer.intensity * 0.32)) * 3.2));
    }
    case 'scratches': {
      // Anisotropic sharp diagonal scratch streaks
      const diag1 = tileableValueNoise((u + v * 0.35) * s * 0.5, (v - u * 0.35) * s * 5, Math.round(s * 5), seed);
      const diag2 = tileableValueNoise((u - v * 0.6) * s * 4, (v + u * 0.6) * s * 0.6, Math.round(s * 4), seed + 91);
      const s1 = diag1 > 0.86 - layer.intensity * 0.1 ? (diag1 - (0.86 - layer.intensity * 0.1)) * 7 : 0;
      const s2 = diag2 > 0.88 - layer.intensity * 0.08 ? (diag2 - (0.88 - layer.intensity * 0.08)) * 8 : 0;
      return Math.max(0, Math.min(1, Math.max(s1, s2)));
    }
    case 'emission': {
      const vor = voronoiSample(u, v, s, seed);
      return Math.pow(1 - vor.edge, 4) * layer.intensity;
    }
    case 'surface-noise':
      return fbm(u, v, s * 1.5, 3, seed);
    case 'pattern-overlay': {
      const vor = voronoiSample(u, v, s, seed);
      return vor.edge < 0.14 ? 1 : vor.cellId * 0.35;
    }
    default:
      return 0.5;
  }
}

function evaluateEmissionMask(u: number, v: number, recipe: MaterialRecipe, patternEdge: number, patternVal: number): number {
  switch (recipe.emissionPattern) {
    case 'uniform':
      return 1;
    case 'procedural':
      return Math.max(0, Math.min(1, Math.pow(patternVal, 1.5)));
    case 'edges':
      return Math.max(0, Math.min(1, patternEdge > 0.05 ? patternEdge : Math.pow(1 - patternVal, 3)));
    case 'circuit': {
      const grid = Math.max(4, Math.round(recipe.textures.scale));
      const gx = (u * grid) % 1;
      const gy = (v * grid) % 1;
      const line = gx < 0.06 || gy < 0.06 ? 1 : 0;
      const gate = tileableValueNoise(u * grid, v * grid, grid, recipe.textures.seed + 303) > 0.42 ? 1 : 0;
      return line * gate;
    }
    case 'energy': {
      const n = fbm(u, v, Math.max(3, recipe.textures.scale), 3, recipe.textures.seed + 505);
      const band = Math.exp(-Math.pow((n - 0.5) * 9, 2));
      return Math.max(0, Math.min(1, band));
    }
  }
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D, ImageData] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  return [c, ctx, img];
}

export interface TextureGenerationOptions {
  resolution: number;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}

/**
 * Asynchronously generates a complete, physically consistent PBR texture map suite:
 * - Albedo (sRGB)
 * - Roughness (Linear grayscale)
 * - Metallic (Linear grayscale)
 * - Tangent-Space Normal Map (Sobel height derivative, OpenGL convention)
 * - Ambient Occlusion (Local cavity occlusion from height buffer)
 * - Height / Displacement (Linear grayscale)
 * - Emissive (when emission is enabled or emission layer exists)
 */
export async function generateTextureSetAsync(
  recipe: MaterialRecipe,
  options: TextureGenerationOptions
): Promise<GeneratedTextureSet> {
  const size = options.resolution;
  const [albedoC, albedoCtx, albedoImg] = makeCanvas(size);
  const [roughC, roughCtx, roughImg] = makeCanvas(size);
  const [metalC, metalCtx, metalImg] = makeCanvas(size);
  const [normalC, normalCtx, normalImg] = makeCanvas(size);
  const [aoC, aoCtx, aoImg] = makeCanvas(size);
  const [heightC, heightCtx, heightImg] = makeCanvas(size);

  const hasEmissionLayer = recipe.layers.some((l) => l.enabled && l.type === 'emission');
  const needsEmissiveMap =
    (recipe.emissiveEnabled && recipe.emissionPattern !== 'uniform') || hasEmissionLayer;
  const emissiveBundle = needsEmissiveMap ? makeCanvas(size) : null;

  const heightBuf = new Float32Array(size * size);
  const baseRgb = hexToRgb01(recipe.baseColor);
  const secRgb = hexToRgb01(recipe.secondaryColor);
  const emRgb = hexToRgb01(recipe.emissiveColor);
  const activeLayers = recipe.layers.filter((l) => l.enabled);
  const layerColors = activeLayers.map((l) => hexToRgb01(l.color));

  // Chunk rows so 2K and 4K generation never freezes the browser UI
  const rowsPerChunk = size >= 2048 ? 16 : size >= 1024 ? 32 : 64;

  for (let yStart = 0; yStart < size; yStart += rowsPerChunk) {
    if (options.signal?.aborted) {
      throw new DOMException('Texture generation aborted', 'AbortError');
    }
    const yEnd = Math.min(size, yStart + rowsPerChunk);

    for (let y = yStart; y < yEnd; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const idx = y * size + x;
        const p4 = idx * 4;

        const { value: patVal, edge: patEdge } = evaluatePattern(u, v, recipe);
        const micro =
          recipe.textures.surfaceNoise > 0.01
            ? (tileableValueNoise(
                u * recipe.textures.detailFrequency * 4,
                v * recipe.textures.detailFrequency * 4,
                Math.max(4, Math.round(recipe.textures.detailFrequency * 4)),
                recipe.textures.seed + 911
              ) -
                0.5) *
              recipe.textures.surfaceNoise
            : 0;

        // Mix base and secondary colors from procedural pattern
        const mixT = recipe.textures.pattern === 'none' ? 0 : (1 - patVal) * 0.65;
        let r = baseRgb[0] * (1 - mixT) + secRgb[0] * mixT + micro * 0.18;
        let g = baseRgb[1] * (1 - mixT) + secRgb[1] * mixT + micro * 0.18;
        let b = baseRgb[2] * (1 - mixT) + secRgb[2] * mixT + micro * 0.18;

        let rough = recipe.roughness + (0.5 - patVal) * 0.22 * (0.3 + recipe.textures.surfaceNoise) + micro * 0.25;
        let metal = recipe.metallic;
        let hVal = patVal * 0.8 + 0.1 + micro * 0.4;

        let emR = 0;
        let emG = 0;
        let emB = 0;
        if (recipe.emissiveEnabled && needsEmissiveMap) {
          const eMask = evaluateEmissionMask(u, v, recipe, patEdge, patVal);
          emR = emRgb[0] * eMask;
          emG = emRgb[1] * eMask;
          emB = emRgb[2] * eMask;
        }

        // Composite material layer stack
        for (let li = 0; li < activeLayers.length; li++) {
          const layer = activeLayers[li];
          const mask = evaluateLayerMask(u, v, layer, li) * layer.opacity;
          if (mask <= 0.004) continue;
          const lc = layerColors[li];

          if (layer.type === 'emission') {
            emR = Math.min(1, emR + lc[0] * mask);
            emG = Math.min(1, emG + lc[1] * mask);
            emB = Math.min(1, emB + lc[2] * mask);
            continue;
          }

          r = blendChannel(r, lc[0], layer.blendMode, mask);
          g = blendChannel(g, lc[1], layer.blendMode, mask);
          b = blendChannel(b, lc[2], layer.blendMode, mask);

          if (layer.type === 'rust') {
            rough = Math.min(1, rough + mask * 0.55);
            metal = Math.max(0, metal * (1 - mask * 0.85));
            hVal += mask * 0.22;
          } else if (layer.type === 'dirt') {
            rough = Math.min(1, rough + mask * 0.5);
            metal = Math.max(0, metal * (1 - mask * 0.65));
            hVal -= mask * 0.1;
          } else if (layer.type === 'scratches') {
            rough = Math.max(0.05, rough - mask * 0.35);
            metal = Math.min(1, metal + mask * 0.55);
            hVal -= mask * 0.32;
          } else if (layer.type === 'metallic-coating') {
            metal = Math.min(1, metal + mask * 0.75);
            rough = Math.max(0.06, rough - mask * 0.25);
          } else if (layer.type === 'surface-noise') {
            hVal += (mask - 0.25) * 0.28;
            rough = Math.min(1, Math.max(0.04, rough + (mask - 0.25) * 0.2));
          } else if (layer.type === 'pattern-overlay') {
            hVal += mask * 0.18;
          }
        }

        const cR = Math.max(0, Math.min(255, Math.round(r * 255)));
        const cG = Math.max(0, Math.min(255, Math.round(g * 255)));
        const cB = Math.max(0, Math.min(255, Math.round(b * 255)));
        albedoImg.data[p4] = cR;
        albedoImg.data[p4 + 1] = cG;
        albedoImg.data[p4 + 2] = cB;
        albedoImg.data[p4 + 3] = 255;

        const rByte = Math.max(0, Math.min(255, Math.round(Math.max(0.02, Math.min(1, rough)) * 255)));
        roughImg.data[p4] = rByte;
        roughImg.data[p4 + 1] = rByte;
        roughImg.data[p4 + 2] = rByte;
        roughImg.data[p4 + 3] = 255;

        const mByte = Math.max(0, Math.min(255, Math.round(Math.max(0, Math.min(1, metal)) * 255)));
        metalImg.data[p4] = mByte;
        metalImg.data[p4 + 1] = mByte;
        metalImg.data[p4 + 2] = mByte;
        metalImg.data[p4 + 3] = 255;

        const hClamped = Math.max(0, Math.min(1, hVal));
        heightBuf[idx] = hClamped;
        const hByte = Math.round(hClamped * 255);
        heightImg.data[p4] = hByte;
        heightImg.data[p4 + 1] = hByte;
        heightImg.data[p4 + 2] = hByte;
        heightImg.data[p4 + 3] = 255;

        if (emissiveBundle) {
          emissiveBundle[2].data[p4] = Math.min(255, Math.round(emR * 255));
          emissiveBundle[2].data[p4 + 1] = Math.min(255, Math.round(emG * 255));
          emissiveBundle[2].data[p4 + 2] = Math.min(255, Math.round(emB * 255));
          emissiveBundle[2].data[p4 + 3] = 255;
        }
      }
    }

    if (options.onProgress) {
      options.onProgress(Math.round((yEnd / size) * 70));
    }
    if (size >= 1024 || yEnd < size) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  // Pass 2: True Tangent-Space Normal Map (Sobel filter) & Cavity Ambient Occlusion
  const strength = Math.max(0.05, (recipe.textures.bump * 3.5 + recipe.textures.normalStrength * 1.8) * (size / 512));
  const aoStep = Math.max(1, Math.round(size / 256));

  for (let yStart = 0; yStart < size; yStart += rowsPerChunk * 2) {
    if (options.signal?.aborted) {
      throw new DOMException('Texture generation aborted', 'AbortError');
    }
    const yEnd = Math.min(size, yStart + rowsPerChunk * 2);

    for (let y = yStart; y < yEnd; y++) {
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      const ym2 = (y - aoStep + size) % size;
      const yp2 = (y + aoStep) % size;

      for (let x = 0; x < size; x++) {
        const xm = (x - 1 + size) % size;
        const xp = (x + 1) % size;
        const xm2 = (x - aoStep + size) % size;
        const xp2 = (x + aoStep) % size;

        const tl = heightBuf[ym * size + xm];
        const t = heightBuf[ym * size + x];
        const tr = heightBuf[ym * size + xp];
        const l = heightBuf[y * size + xm];
        const c = heightBuf[y * size + x];
        const r = heightBuf[y * size + xp];
        const bl = heightBuf[yp * size + xm];
        const b = heightBuf[yp * size + x];
        const br = heightBuf[yp * size + xp];

        // Sobel horizontal & vertical height gradients
        const dX = tr + 2 * r + br - (tl + 2 * l + bl);
        const dY = bl + 2 * b + br - (tl + 2 * t + tr);

        let nx = -dX * strength;
        let ny = -dY * strength;
        let nz = 1.0;
        const invLen = 1 / Math.hypot(nx, ny, nz);
        nx *= invLen;
        ny *= invLen;
        nz *= invLen;

        const p4 = (y * size + x) * 4;
        normalImg.data[p4] = Math.round((nx * 0.5 + 0.5) * 255);
        normalImg.data[p4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        normalImg.data[p4 + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        normalImg.data[p4 + 3] = 255;

        // Ambient Occlusion: lower crevices surrounded by higher neighbors darken smoothly
        const avgNeighbor =
          (heightBuf[ym2 * size + x] +
            heightBuf[yp2 * size + x] +
            heightBuf[y * size + xm2] +
            heightBuf[y * size + xp2] +
            t +
            b +
            l +
            r) /
          8;
        const cavity = Math.max(0, avgNeighbor - c);
        const ao = Math.max(0.22, Math.min(1, 1 - cavity * (2.6 + recipe.textures.bump * 3)));
        const aoByte = Math.round(ao * 255);
        aoImg.data[p4] = aoByte;
        aoImg.data[p4 + 1] = aoByte;
        aoImg.data[p4 + 2] = aoByte;
        aoImg.data[p4 + 3] = 255;
      }
    }

    if (options.onProgress) {
      options.onProgress(70 + Math.round((yEnd / size) * 30));
    }
    if (size >= 1024) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  metalCtx.putImageData(metalImg, 0, 0);
  normalCtx.putImageData(normalImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);
  heightCtx.putImageData(heightImg, 0, 0);
  if (emissiveBundle) {
    emissiveBundle[1].putImageData(emissiveBundle[2], 0, 0);
  }

  return {
    resolution: size,
    albedo: albedoC,
    roughness: roughC,
    metallic: metalC,
    normal: normalC,
    ao: aoC,
    height: heightC,
    emissive: emissiveBundle ? emissiveBundle[0] : null,
  };
}

/**
 * Fast, studio-quality procedural 3D-lit material sphere thumbnail renderer (2D Canvas ray-shaded sphere).
 * Produces realistic previews for all 43 presets and 50+ variations in milliseconds without creating extra WebGL contexts.
 */
export function renderMaterialThumbnail(recipe: MaterialRecipe, size = 112): string {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Studio dark vignette backdrop
  const bg = ctx.createRadialGradient(size * 0.5, size * 0.45, size * 0.08, size * 0.5, size * 0.5, size * 0.65);
  bg.addColorStop(0, '#272621');
  bg.addColorStop(1, '#121210');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  const data = img.data;

  const baseRgb = hexToRgb01(recipe.baseColor);
  const secRgb = hexToRgb01(recipe.secondaryColor);
  const emRgb = hexToRgb01(recipe.emissiveColor);

  const radius = size * 0.41;
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Key, Fill, Rim light directions
  const keyDir = normalize3(-0.55, 0.62, 0.56);
  const rimDir = normalize3(0.7, 0.42, -0.58);
  const halfKey = normalize3(keyDir[0], keyDir[1], keyDir[2] + 1);
  const specPower = Math.max(4, Math.pow(1 - recipe.roughness * 0.92, 2.2) * 180);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - cx) / radius;
      const dy = -(y - cy) / radius;
      const r2 = dx * dx + dy * dy;
      if (r2 > 1.0) continue;

      const dz = Math.sqrt(Math.max(0, 1 - r2));
      const u = 0.5 + Math.atan2(dx, dz) / (Math.PI * 2);
      const v = 0.5 - Math.asin(Math.max(-1, Math.min(1, dy))) / Math.PI;

      const { value: patVal, edge: patEdge } = evaluatePattern(u, v, recipe);
      const mixT = recipe.textures.pattern === 'none' ? 0 : (1 - patVal) * 0.55;
      let ar = baseRgb[0] * (1 - mixT) + secRgb[0] * mixT;
      let ag = baseRgb[1] * (1 - mixT) + secRgb[1] * mixT;
      let ab = baseRgb[2] * (1 - mixT) + secRgb[2] * mixT;

      // Subtle layer tint preview for rust/dirt/scratches
      for (let li = 0; li < Math.min(2, recipe.layers.length); li++) {
        const lyr = recipe.layers[li];
        if (!lyr.enabled || lyr.type === 'emission') continue;
        const m = evaluateLayerMask(u, v, lyr, li) * lyr.opacity * 0.7;
        if (m > 0.02) {
          const lc = hexToRgb01(lyr.color);
          ar = ar * (1 - m) + lc[0] * m;
          ag = ag * (1 - m) + lc[1] * m;
          ab = ab * (1 - m) + lc[2] * m;
        }
      }

      // Bump perturbation on normal
      const bAmt = recipe.textures.bump * 0.25;
      let nx = dx + (patVal - 0.5) * bAmt;
      let ny = dy + (patVal - 0.5) * bAmt;
      let nz = dz;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;

      const ndotl = Math.max(0, nx * keyDir[0] + ny * keyDir[1] + nz * keyDir[2]);
      const ndoth = Math.max(0, nx * halfKey[0] + ny * halfKey[1] + nz * halfKey[2]);
      const ndotv = Math.max(0.001, nz);
      const fresnel = Math.pow(1 - ndotv, 3.5);
      const rim = Math.max(0, nx * rimDir[0] + ny * rimDir[1] + nz * rimDir[2]);

      // Studio environment reflection approximation
      const envBand = 0.22 + 0.55 * Math.pow(Math.max(0, ny * 0.5 + 0.5), 1.8) + 0.35 * Math.pow(Math.max(0, -nx * 0.6 + ny * 0.7 + nz * 0.3), 4);
      const metal = recipe.metallic;
      const diffFactor = (1 - metal) * (0.22 + 0.85 * ndotl);
      const spec = Math.pow(ndoth, specPower) * (0.4 + 0.9 * (1 - recipe.roughness));
      const clearSpec = recipe.clearcoat > 0 ? Math.pow(ndoth, 140) * recipe.clearcoat * 0.85 : 0;

      // Specular tint: white for dielectrics, albedo-tinted for metals
      const sR = 1 * (1 - metal) + ar * metal;
      const sG = 1 * (1 - metal) + ag * metal;
      const sB = 1 * (1 - metal) + ab * metal;

      let outR = ar * diffFactor + sR * (spec + envBand * metal * (1 - recipe.roughness * 0.65) * 0.85) + clearSpec;
      let outG = ag * diffFactor + sG * (spec + envBand * metal * (1 - recipe.roughness * 0.65) * 0.85) + clearSpec;
      let outB = ab * diffFactor + sB * (spec + envBand * metal * (1 - recipe.roughness * 0.65) * 0.85) + clearSpec;

      // Rim highlight
      outR += (0.28 * rim + fresnel * 0.22) * (0.6 + 0.4 * sR);
      outG += (0.28 * rim + fresnel * 0.22) * (0.6 + 0.4 * sG);
      outB += (0.3 * rim + fresnel * 0.24) * (0.6 + 0.4 * sB);

      // Iridescence rainbow shift
      if (recipe.iridescence > 0.05) {
        const phase = fresnel * 5.2 + patVal * 1.5;
        outR += Math.sin(phase) * 0.22 * recipe.iridescence;
        outG += Math.sin(phase + 2.1) * 0.22 * recipe.iridescence;
        outB += Math.sin(phase + 4.2) * 0.24 * recipe.iridescence;
      }

      // Glass / transmission center transparency cue
      if (recipe.transparent || recipe.transmission > 0.1) {
        const transMix = Math.min(0.75, (1 - recipe.opacity) * 0.55 + recipe.transmission * 0.45) * (1 - fresnel * 0.8);
        const checker = (((Math.floor(x / 8) + Math.floor(y / 8)) % 2) === 0 ? 0.22 : 0.12);
        outR = outR * (1 - transMix) + (checker + ar * 0.3) * transMix + fresnel * 0.45;
        outG = outG * (1 - transMix) + (checker + ag * 0.3) * transMix + fresnel * 0.45;
        outB = outB * (1 - transMix) + (checker + ab * 0.3) * transMix + fresnel * 0.45;
      }

      // Emissive contribution
      if (recipe.emissiveEnabled && recipe.emissiveIntensity > 0) {
        const eMask = evaluateEmissionMask(u, v, recipe, patEdge, patVal);
        const boost = Math.min(1.6, recipe.emissiveIntensity * 0.55) * eMask;
        outR += emRgb[0] * boost;
        outG += emRgb[1] * boost;
        outB += emRgb[2] * boost;
      }

      // Soft anti-aliased sphere edge
      const alphaEdge = r2 > 0.94 ? Math.max(0, (1 - r2) / 0.06) : 1;
      const p4 = (y * size + x) * 4;
      const rOut = Math.min(255, Math.max(0, Math.round(acesToneMap(outR) * 255)));
      const gOut = Math.min(255, Math.max(0, Math.round(acesToneMap(outG) * 255)));
      const bOut = Math.min(255, Math.max(0, Math.round(acesToneMap(outB) * 255)));

      data[p4] = Math.round(data[p4] * (1 - alphaEdge) + rOut * alphaEdge);
      data[p4 + 1] = Math.round(data[p4 + 1] * (1 - alphaEdge) + gOut * alphaEdge);
      data[p4 + 2] = Math.round(data[p4 + 2] * (1 - alphaEdge) + bOut * alphaEdge);
      data[p4 + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

function normalize3(x: number, y: number, z: number): [number, number, number] {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

function acesToneMap(x: number): number {
  const a = 2.51;
  const b = 0.03;
  const c = 2.43;
  const d = 0.59;
  const e = 0.14;
  return Math.max(0, Math.min(1, (x * (a * x + b)) / (x * (c * x + d) + e)));
}
