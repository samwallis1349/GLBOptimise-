import * as THREE from 'three';
import JSZip from 'jszip';

export type PBRMaterialGroup = 'metals' | 'woods' | 'fabrics' | 'stone' | 'tech' | 'custom';

export interface PBRMapSet {
  normal?: HTMLCanvasElement;
  roughness?: HTMLCanvasElement;
  metallic?: HTMLCanvasElement;
  ao?: HTMLCanvasElement;
  height?: HTMLCanvasElement;
  emissive?: HTMLCanvasElement;
  channels: string[];
}

export const PBR_MATERIAL_CATEGORIES: { id: 'all' | PBRMaterialGroup; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'metals', label: 'Metals' },
  { id: 'woods', label: 'Woods' },
  { id: 'fabrics', label: 'Fabrics' },
  { id: 'stone', label: 'Stone' },
  { id: 'tech', label: 'Tech' },
  { id: 'custom', label: 'Custom' },
];

export interface RewrapTextureItem {
  id: string;
  name: string;
  category: string;
  group: PBRMaterialGroup;
  width: number;
  height: number;
  source: 'built-in' | 'uploaded';
  previewDataUrl: string;
  canvas: HTMLCanvasElement;
  defaultRoughness: number;
  defaultMetallic: number;
  defaultBump: number;
  pbrMaps?: PBRMapSet;
}

/**
 * Generates a tileable height-to-normal tangent-space normal map canvas from any albedo canvas
 * so even uploaded 2D artwork/photos wrap with realistic 3D surface relief on the model.
 */
export function buildNormalCanvasFromAlbedo(
  albedoCanvas: HTMLCanvasElement,
  strength = 1.6
): HTMLCanvasElement {
  const size = Math.min(512, albedoCanvas.width || 512);
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = size;
  sampleCanvas.height = size;
  const sCtx = sampleCanvas.getContext('2d')!;
  sCtx.drawImage(albedoCanvas, 0, 0, size, size);

  const src = sCtx.getImageData(0, 0, size, size).data;
  const height = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const r = src[i * 4];
    const g = src[i * 4 + 1];
    const b = src[i * 4 + 2];
    height[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = size;
  outCanvas.height = size;
  const oCtx = outCanvas.getContext('2d')!;
  const outImg = oCtx.createImageData(size, size);
  const dst = outImg.data;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const tl = height[ym * size + xm];
      const t = height[ym * size + x];
      const tr = height[ym * size + xp];
      const l = height[y * size + xm];
      const r = height[y * size + xp];
      const bl = height[yp * size + xm];
      const b = height[yp * size + x];
      const br = height[yp * size + xp];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz) || 1;

      const idx = (y * size + x) * 4;
      dst[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  oCtx.putImageData(outImg, 0, 0);
  return outCanvas;
}

function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function tileableValueNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const x0 = ((xi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((yi % period) + period) % period;
  const y1 = (y0 + 1) % period;

  const a = hash2D(x0, y0, seed);
  const b = hash2D(x1, y0, seed);
  const c = hash2D(x0, y1, seed);
  const d = hash2D(x1, y1, seed);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbmTileable(u: number, v: number, baseFreq: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += tileableValueNoise(u * freq, v * freq, freq, seed + i * 19) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function makeCanvas(size = 512): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function createCarbonWeaveCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const cell = size / 16;
  ctx.fillStyle = '#11141B';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const phase = (x + y) % 4;
      const px = x * cell;
      const py = y * cell;
      const horiz = phase < 2;
      const grad = horiz
        ? ctx.createLinearGradient(px, py, px + cell, py)
        : ctx.createLinearGradient(px, py, px, py + cell);
      grad.addColorStop(0, '#141822');
      grad.addColorStop(0.5, horiz ? '#313847' : '#262C39');
      grad.addColorStop(1, '#10131B');
      ctx.fillStyle = grad;
      ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2);
    }
  }
  return c;
}

function createDamascusSteelCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = fbmTileable(u, v, 4, 11, 4);
      const wave = Math.sin((u * 6 + v * 2 + warp * 4.2) * Math.PI * 2);
      const band = Math.pow(wave * 0.5 + 0.5, 1.35);
      const lum = Math.round(58 + band * 150);
      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, lum);
      data[idx + 1] = Math.min(255, Math.round(lum * 1.02));
      data[idx + 2] = Math.min(255, Math.round(lum * 1.09));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createBrushedBrassCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const streak = fbmTileable(0.15, v, 24, 33, 3);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const micro = fbmTileable(u, v, 12, 71, 2);
      const val = 0.72 + streak * 0.24 + (micro - 0.5) * 0.1;
      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, Math.round(218 * val));
      data[idx + 1] = Math.min(255, Math.round(166 * val));
      data[idx + 2] = Math.min(255, Math.round(74 * val));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createCyberHexCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#121622';
  ctx.fillRect(0, 0, size, size);

  const cols = 8;
  const r = size / (cols * 1.5);
  const h = Math.sqrt(3) * r;
  const rows = Math.ceil(size / h) + 2;

  for (let row = -1; row < rows; row++) {
    for (let col = -1; col < cols + 2; col++) {
      const cx = col * r * 1.5;
      const cy = row * h + (col % 2 === 0 ? 0 : h / 2);
      const shade = 22 + Math.round(hash2D(col + 10, row + 10, 5) * 20);

      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI / 3) * i;
        const px = cx + (r - 2.4) * Math.cos(ang);
        const py = cy + (r - 2.4) * Math.sin(ang);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      g.addColorStop(0, `rgb(${shade + 12}, ${shade + 16}, ${shade + 26})`);
      g.addColorStop(1, `rgb(${shade - 4}, ${shade - 2}, ${shade + 6})`);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(242, 182, 50, 0.42)';
      ctx.stroke();
    }
  }
  return c;
}

function createHammeredCopperCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const cells = 10;
  const pts: [number, number][] = [];
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      pts.push([
        cx + 0.15 + hash2D(cx, cy, 41) * 0.7,
        cy + 0.15 + hash2D(cx, cy, 97) * 0.7,
      ]);
    }
  }

  for (let y = 0; y < size; y++) {
    const gy = (y / size) * cells;
    const cy0 = Math.floor(gy);
    for (let x = 0; x < size; x++) {
      const gx = (x / size) * cells;
      const cx0 = Math.floor(gx);
      let d1 = 99;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const ncx = ((cx0 + ox) % cells + cells) % cells;
          const ncy = ((cy0 + oy) % cells + cells) % cells;
          const p = pts[ncy * cells + ncx];
          const dx = p[0] + (cx0 + ox - ncx) - gx;
          const dy = p[1] + (cy0 + oy - ncy) - gy;
          const d = Math.hypot(dx, dy);
          if (d < d1) d1 = d;
        }
      }
      const dimple = Math.max(0, Math.min(1, 1 - d1 * 1.15));
      const patina = fbmTileable(x / size, y / size, 6, 17, 3);
      const tone = 0.65 + dimple * 0.38 + (patina - 0.5) * 0.14;
      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, Math.round(205 * tone));
      data[idx + 1] = Math.min(255, Math.round(118 * tone));
      data[idx + 2] = Math.min(255, Math.round(76 * tone));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createWalnutWoodCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = fbmTileable(u, v, 4, 29, 4);
      const rings = Math.sin((u * 10 + n * 2.8) * Math.PI * 2) * 0.5 + 0.5;
      const fine = fbmTileable(u * 2, v * 0.5, 16, 61, 2);
      const grain = rings * 0.68 + fine * 0.32;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(62 + grain * 66);
      data[idx + 1] = Math.round(38 + grain * 42);
      data[idx + 2] = Math.round(24 + grain * 24);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createMarbleNoirCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = fbmTileable(u, v, 4, 83, 4);
      const veinRaw = Math.abs(Math.sin((u * 2 + v * 2 + warp * 3.1) * Math.PI * 2));
      const goldVein = Math.pow(Math.max(0, 1 - veinRaw * 4.5), 2.4);
      const cloud = fbmTileable(u, v, 6, 12, 3);
      const base = 18 + cloud * 24;
      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, Math.round(base + goldVein * 218));
      data[idx + 1] = Math.min(255, Math.round(base + goldVein * 165));
      data[idx + 2] = Math.min(255, Math.round(base + 4 + goldVein * 68));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createTacticalKnurlCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const freq = 18;
  for (let y = 0; y < size; y++) {
    const v = (y / size) * freq;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * freq;
      const d1 = Math.abs(((u + v) % 1 + 1) % 1 - 0.5) * 2;
      const d2 = Math.abs(((u - v) % 1 + 1) % 1 - 0.5) * 2;
      const pyramid = Math.min(d1, d2);
      const lum = Math.round(28 + pyramid * 72);
      const idx = (y * size + x) * 4;
      data[idx] = lum;
      data[idx + 1] = lum + 3;
      data[idx + 2] = lum + 8;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createStitchedLeatherCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const pebble = fbmTileable(u, v, 24, 105, 3);
      const grain = fbmTileable(u, v, 8, 211, 2);
      const tone = 0.68 + pebble * 0.32 + (grain - 0.5) * 0.14;
      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, Math.round(92 * tone));
      data[idx + 1] = Math.min(255, Math.round(54 * tone));
      data[idx + 2] = Math.min(255, Math.round(34 * tone));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle diamond quilt seam grooves + warm gold-tan saddle stitching
  const step = size / 4;
  ctx.save();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(22, 10, 6, 0.58)';
  for (let i = -size; i <= size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i - size, size);
    ctx.stroke();
  }

  ctx.setLineDash([7, 7]);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(224, 174, 108, 0.72)';
  for (let i = -size; i <= size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i - size, size);
    ctx.stroke();
  }
  ctx.restore();
  return c;
}

function createBrushedTitaniumCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const streak = fbmTileable(0.25, v, 32, 131, 3);
    const fineBand = Math.sin(v * Math.PI * 24) * 0.03;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const micro = fbmTileable(u, v, 10, 47, 2);
      const val = 0.62 + streak * 0.34 + (micro - 0.5) * 0.08 + fineBand;
      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, Math.round(142 * val));
      data[idx + 1] = Math.min(255, Math.round(154 * val));
      data[idx + 2] = Math.min(255, Math.round(172 * val));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createRustedCortenCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const patch = fbmTileable(u, v, 5, 193, 3);
      const pit = fbmTileable(u, v, 18, 73, 3);
      const t = Math.max(0, Math.min(1, patch * 0.72 + pit * 0.28));
      const idx = (y * size + x) * 4;
      // Blend from dark oxidized iron through deep rust to burnt ochre
      data[idx] = Math.min(255, Math.round(52 + t * 144));
      data[idx + 1] = Math.min(255, Math.round(28 + Math.pow(t, 1.35) * 74));
      data[idx + 2] = Math.min(255, Math.round(22 + Math.pow(t, 1.9) * 30));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createVerdigrisBronzeCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const patinaNoise = fbmTileable(u, v, 6, 151, 3);
      const grain = fbmTileable(u, v, 20, 89, 2);
      const patina = Math.max(0, Math.min(1, (patinaNoise - 0.42) * 3.1));
      const bronzeR = 136 + grain * 44;
      const bronzeG = 98 + grain * 34;
      const bronzeB = 56 + grain * 20;
      const oxideR = 66 + grain * 28;
      const oxideG = 166 + grain * 36;
      const oxideB = 148 + grain * 32;
      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, Math.round(bronzeR * (1 - patina) + oxideR * patina));
      data[idx + 1] = Math.min(255, Math.round(bronzeG * (1 - patina) + oxideG * patina));
      data[idx + 2] = Math.min(255, Math.round(bronzeB * (1 - patina) + oxideB * patina));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createArcticCamoCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#D9E1EB';
  ctx.fillRect(0, 0, size, size);

  const palette = ['#8E9DB2', '#47556B', '#1F2633', '#B8C5D6'];
  // Tileable geometric splinter shards wrapped across edges
  for (let i = 0; i < 38; i++) {
    const cx = hash2D(i, 1, 201) * size;
    const cy = hash2D(i, 2, 201) * size;
    const w = 68 + hash2D(i, 3, 201) * 125;
    const h = 34 + hash2D(i, 4, 201) * 76;
    const ang = hash2D(i, 5, 201) * Math.PI;
    const col = palette[i % palette.length];

    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        ctx.save();
        ctx.translate(cx + ox * size, cy + oy * size);
        ctx.rotate(ang);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(-w * 0.5, -h * 0.25);
        ctx.lineTo(w * 0.22, -h * 0.5);
        ctx.lineTo(w * 0.5, h * 0.18);
        ctx.lineTo(-w * 0.14, h * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }
  return c;
}

function createEmeraldMalachiteCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = fbmTileable(u, v, 4, 307, 3);
      const n2 = fbmTileable(u + n1 * 0.35, v + n1 * 0.35, 6, 409, 3);
      const bands = Math.sin((n1 * 4.5 + n2 * 3.8) * Math.PI * 2) * 0.5 + 0.5;
      const sharp = Math.pow(bands, 1.25);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(10 + sharp * 44);
      data[idx + 1] = Math.round(48 + sharp * 142);
      data[idx + 2] = Math.round(36 + sharp * 84);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createCrimsonCarbonCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const cell = size / 16;
  ctx.fillStyle = '#120A0E';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const phase = (x + y) % 4;
      const px = x * cell;
      const py = y * cell;
      const horiz = phase < 2;
      const grad = horiz
        ? ctx.createLinearGradient(px, py, px + cell, py)
        : ctx.createLinearGradient(px, py, px, py + cell);
      if (horiz) {
        grad.addColorStop(0, '#1B0B10');
        grad.addColorStop(0.5, '#A8262F');
        grad.addColorStop(1, '#1A0A0E');
      } else {
        grad.addColorStop(0, '#12141C');
        grad.addColorStop(0.5, '#303444');
        grad.addColorStop(1, '#0F1118');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(px + 1, py + 1, cell - 2, cell - 2);
    }
  }
  return c;
}

function createDenimTwillCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const twill = ((x + y) % 8) < 5 ? 1 : 0;
      const slub = fbmTileable(u, v * 0.25, 16, 521, 2);
      const weave = 0.78 + twill * 0.22 + (slub - 0.5) * 0.18;
      const idx = (y * size + x) * 4;
      if (twill) {
        data[idx] = Math.min(255, Math.round(44 * weave));
        data[idx + 1] = Math.min(255, Math.round(74 * weave));
        data[idx + 2] = Math.min(255, Math.round(126 * weave));
      } else {
        data[idx] = Math.min(255, Math.round(154 * weave));
        data[idx + 1] = Math.min(255, Math.round(168 * weave));
        data[idx + 2] = Math.min(255, Math.round(192 * weave));
      }
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createCircuitGoldCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0D131C';
  ctx.fillRect(0, 0, size, size);

  // Subtle substrate grid
  const step = 32;
  ctx.strokeStyle = 'rgba(42, 62, 88, 0.28)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Precision gold PCB traces & vias (tileable on grid)
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 8; gx++) {
      const h = hash2D(gx, gy, 613);
      const x0 = gx * 64 + 16;
      const y0 = gy * 64 + 16;
      const x1 = x0 + (h > 0.5 ? 48 : 32);
      const y1 = y0 + (h > 0.35 ? 32 : 48);

      ctx.strokeStyle = h > 0.72 ? '#F2B632' : '#B98828';
      ctx.lineWidth = h > 0.72 ? 3.2 : 2.1;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + 16, y0);
      ctx.lineTo(x1 - 16, y1);
      ctx.lineTo(x1, y1);
      ctx.stroke();

      // Gold via pad
      ctx.fillStyle = '#F2C14E';
      ctx.beginPath();
      ctx.arc(x0, y0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0D131C';
      ctx.beginPath();
      ctx.arc(x0, y0, 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return c;
}

function createSandstoneTravertineCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const strata = fbmTileable(u * 0.5, v * 2.5, 6, 701, 3);
      const wave = Math.sin((v * 9 + strata * 1.9) * Math.PI * 2) * 0.5 + 0.5;
      const pores = fbmTileable(u * 2, v * 2, 16, 743, 2);
      const pit = pores < 0.24 ? -0.18 : 0;
      const tone = Math.max(0.42, Math.min(1.08, 0.72 + wave * 0.24 + pit));
      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, Math.round(216 * tone));
      data[idx + 1] = Math.min(255, Math.round(188 * tone));
      data[idx + 2] = Math.min(255, Math.round(146 * tone));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createNordicOakCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = fbmTileable(u, v * 0.5, 4, 811, 3);
      const rings = Math.sin((u * 14 + warp * 2.1) * Math.PI * 2) * 0.5 + 0.5;
      const pore = fbmTileable(u * 4, v * 0.5, 24, 853, 2);
      const tone = 0.68 + rings * 0.24 + (pore - 0.5) * 0.14;
      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, Math.round(198 * tone));
      data[idx + 1] = Math.min(255, Math.round(154 * tone));
      data[idx + 2] = Math.min(255, Math.round(104 * tone));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createCharredCedarCanvas(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = fbmTileable(u, v * 0.4, 5, 907, 3);
      const grain = Math.sin((u * 18 + warp * 3.2) * Math.PI * 2) * 0.5 + 0.5;
      const charCrack = fbmTileable(u * 2, v * 2, 14, 941, 2);
      const lum = Math.round(18 + grain * 36 + (charCrack > 0.62 ? 14 : 0));
      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, lum + 5);
      data[idx + 1] = Math.min(255, lum + 2);
      data[idx + 2] = Math.min(255, lum);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function createWovenCanvasTexture(size = 512): HTMLCanvasElement {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const wy = Math.floor(y / 4);
    for (let x = 0; x < size; x++) {
      const wx = Math.floor(x / 4);
      const over = (wx + wy) % 2 === 0;
      const threadPos = over ? (x % 4) / 4 : (y % 4) / 4;
      const arch = Math.sin(threadPos * Math.PI);
      const slub = fbmTileable(x / size, y / size, 12, 977, 2);
      const val = 0.66 + arch * 0.24 + (over ? 0.06 : -0.05) + (slub - 0.5) * 0.12;
      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, Math.round(158 * val));
      data[idx + 1] = Math.min(255, Math.round(152 * val));
      data[idx + 2] = Math.min(255, Math.round(140 * val));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function createBuiltInTextureLibrary(): RewrapTextureItem[] {
  const defs: {
    id: string;
    name: string;
    category: string;
    group: PBRMaterialGroup;
    builder: () => HTMLCanvasElement;
    roughness: number;
    metallic: number;
    bump: number;
  }[] = [
    {
      id: 'tex_carbon',
      name: 'Carbon Weave',
      category: 'Composite',
      group: 'tech',
      builder: () => createCarbonWeaveCanvas(512),
      roughness: 0.34,
      metallic: 0.28,
      bump: 0.72,
    },
    {
      id: 'tex_damascus',
      name: 'Damascus Steel',
      category: 'Forged Metal',
      group: 'metals',
      builder: () => createDamascusSteelCanvas(512),
      roughness: 0.24,
      metallic: 0.92,
      bump: 0.45,
    },
    {
      id: 'tex_brass',
      name: 'Brushed Brass',
      category: 'Precious Metal',
      group: 'metals',
      builder: () => createBrushedBrassCanvas(512),
      roughness: 0.28,
      metallic: 0.94,
      bump: 0.35,
    },
    {
      id: 'tex_cyberhex',
      name: 'Obsidian Hex',
      category: 'Tech Armor',
      group: 'tech',
      builder: () => createCyberHexCanvas(512),
      roughness: 0.38,
      metallic: 0.65,
      bump: 0.85,
    },
    {
      id: 'tex_copper',
      name: 'Hammered Copper',
      category: 'Crafted Metal',
      group: 'metals',
      builder: () => createHammeredCopperCanvas(512),
      roughness: 0.32,
      metallic: 0.9,
      bump: 0.78,
    },
    {
      id: 'tex_titanium',
      name: 'Brushed Titanium',
      category: 'Aerospace Metal',
      group: 'metals',
      builder: () => createBrushedTitaniumCanvas(512),
      roughness: 0.26,
      metallic: 0.92,
      bump: 0.32,
    },
    {
      id: 'tex_verdigris',
      name: 'Verdigris Bronze',
      category: 'Patina Metal',
      group: 'metals',
      builder: () => createVerdigrisBronzeCanvas(512),
      roughness: 0.48,
      metallic: 0.68,
      bump: 0.66,
    },
    {
      id: 'tex_corten',
      name: 'Rusted Corten',
      category: 'Weathered Metal',
      group: 'metals',
      builder: () => createRustedCortenCanvas(512),
      roughness: 0.84,
      metallic: 0.28,
      bump: 0.86,
    },
    {
      id: 'tex_walnut',
      name: 'Dark Walnut',
      category: 'Hardwood',
      group: 'woods',
      builder: () => createWalnutWoodCanvas(512),
      roughness: 0.62,
      metallic: 0.04,
      bump: 0.55,
    },
    {
      id: 'tex_oak',
      name: 'Nordic Oak',
      category: 'Natural Timber',
      group: 'woods',
      builder: () => createNordicOakCanvas(512),
      roughness: 0.58,
      metallic: 0.03,
      bump: 0.52,
    },
    {
      id: 'tex_cedar',
      name: 'Charred Cedar',
      category: 'Shou Sugi Ban',
      group: 'woods',
      builder: () => createCharredCedarCanvas(512),
      roughness: 0.76,
      metallic: 0.05,
      bump: 0.78,
    },
    {
      id: 'tex_leather',
      name: 'Stitched Leather',
      category: 'Quilted Hide',
      group: 'fabrics',
      builder: () => createStitchedLeatherCanvas(512),
      roughness: 0.56,
      metallic: 0.05,
      bump: 0.82,
    },
    {
      id: 'tex_denim',
      name: 'Denim Twill',
      category: 'Woven Indigo',
      group: 'fabrics',
      builder: () => createDenimTwillCanvas(512),
      roughness: 0.82,
      metallic: 0.02,
      bump: 0.68,
    },
    {
      id: 'tex_canvas',
      name: 'Woven Canvas',
      category: 'Heavy Textile',
      group: 'fabrics',
      builder: () => createWovenCanvasTexture(512),
      roughness: 0.88,
      metallic: 0.01,
      bump: 0.72,
    },
    {
      id: 'tex_arctic_camo',
      name: 'Arctic Camo',
      category: 'Tactical Ripstop',
      group: 'fabrics',
      builder: () => createArcticCamoCanvas(512),
      roughness: 0.68,
      metallic: 0.06,
      bump: 0.24,
    },
    {
      id: 'tex_marble',
      name: 'Noir Gold Marble',
      category: 'Luxury Stone',
      group: 'stone',
      builder: () => createMarbleNoirCanvas(512),
      roughness: 0.16,
      metallic: 0.12,
      bump: 0.22,
    },
    {
      id: 'tex_malachite',
      name: 'Emerald Malachite',
      category: 'Gemstone',
      group: 'stone',
      builder: () => createEmeraldMalachiteCanvas(512),
      roughness: 0.14,
      metallic: 0.08,
      bump: 0.25,
    },
    {
      id: 'tex_travertine',
      name: 'Sandstone Strata',
      category: 'Architectural',
      group: 'stone',
      builder: () => createSandstoneTravertineCanvas(512),
      roughness: 0.78,
      metallic: 0.03,
      bump: 0.74,
    },
    {
      id: 'tex_crimson_carbon',
      name: 'Crimson Carbon',
      category: 'Composite',
      group: 'tech',
      builder: () => createCrimsonCarbonCanvas(512),
      roughness: 0.3,
      metallic: 0.44,
      bump: 0.75,
    },
    {
      id: 'tex_knurl',
      name: 'Tactical Grip',
      category: 'Polymer',
      group: 'tech',
      builder: () => createTacticalKnurlCanvas(512),
      roughness: 0.72,
      metallic: 0.1,
      bump: 0.92,
    },
    {
      id: 'tex_circuit',
      name: 'Circuit Gold',
      category: 'Sci-Fi PCB',
      group: 'tech',
      builder: () => createCircuitGoldCanvas(512),
      roughness: 0.34,
      metallic: 0.74,
      bump: 0.7,
    },
  ];

  return defs.map((d) => {
    const canvas = d.builder();
    return {
      id: d.id,
      name: d.name,
      category: d.category,
      group: d.group,
      width: canvas.width,
      height: canvas.height,
      source: 'built-in',
      previewDataUrl: canvas.toDataURL('image/jpeg', 0.86),
      canvas,
      defaultRoughness: d.roughness,
      defaultMetallic: d.metallic,
      defaultBump: d.bump,
    };
  });
}

const CUSTOM_TEXTURES_STORAGE_KEY = 'assetbench_pbr_custom_materials_v1';

interface StoredCustomTexture {
  id: string;
  name: string;
  width: number;
  height: number;
  previewDataUrl: string;
  defaultRoughness: number;
  defaultMetallic: number;
  defaultBump: number;
}

export function persistCustomTextures(textures: RewrapTextureItem[]): void {
  try {
    const uploaded = textures
      .filter((t) => t.source === 'uploaded')
      .slice(-10)
      .map((t): StoredCustomTexture => ({
        id: t.id,
        name: t.name,
        width: t.width,
        height: t.height,
        previewDataUrl: t.canvas.toDataURL('image/jpeg', 0.76),
        defaultRoughness: t.defaultRoughness,
        defaultMetallic: t.defaultMetallic,
        defaultBump: t.defaultBump,
      }));
    window.localStorage.setItem(CUSTOM_TEXTURES_STORAGE_KEY, JSON.stringify(uploaded));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export async function restorePersistedCustomTextures(): Promise<RewrapTextureItem[]> {
  try {
    const raw = window.localStorage.getItem(CUSTOM_TEXTURES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredCustomTexture[];
    if (!Array.isArray(parsed)) return [];
    const results: RewrapTextureItem[] = [];
    for (const item of parsed) {
      if (!item?.id || !item?.previewDataUrl) continue;
      const loaded = await new Promise<RewrapTextureItem | null>((resolve) => {
        const img = new Image();
        img.onerror = () => resolve(null);
        img.onload = () => {
          const w = Math.min(512, Math.max(64, img.naturalWidth || 512));
          const h = Math.min(512, Math.max(64, img.naturalHeight || 512));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(null);
          ctx.drawImage(img, 0, 0, w, h);
          resolve({
            id: item.id,
            name: item.name || 'Custom Texture',
            category: 'Custom Upload',
            group: 'custom',
            width: item.width || w,
            height: item.height || h,
            source: 'uploaded',
            previewDataUrl: item.previewDataUrl,
            canvas,
            defaultRoughness: item.defaultRoughness ?? 0.42,
            defaultMetallic: item.defaultMetallic ?? 0.14,
            defaultBump: item.defaultBump ?? 0.45,
          });
        };
        img.src = item.previewDataUrl;
      });
      if (loaded) results.push(loaded);
    }
    return results;
  } catch {
    return [];
  }
}

type PbrRole = 'albedo' | 'normal' | 'roughness' | 'metallic' | 'ao' | 'orm' | 'height' | 'emissive' | 'preview' | 'unknown';

interface ClassifiedMap {
  role: PbrRole;
  isDirectX?: boolean;
  isGloss?: boolean;
  ormLayout?: 'orm' | 'rma' | 'mra';
  baseName: string;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|svg)$/i;

function classifyPbrFilename(filename: string): ClassifiedMap {
  const leaf = filename.split(/[\\/]/).pop() || filename;
  const stem = leaf.replace(/\.[^.]+$/, '');
  const lower = stem.toLowerCase();
  const tokens = lower.split(/[^a-z0-9]+/).filter(Boolean);
  const last = tokens[tokens.length - 1] || '';
  const has = (list: string[]) => tokens.some((t) => list.includes(t));

  const suffixStripRe =
    /(?:^|[_\-\s.])(albedo|basecolor|base[_\-\s]?color|diffuse|diff|color|col|alb|bc|normalgl|normaldx|normal[_\-\s]?gl|normal[_\-\s]?dx|nor[_\-\s]?gl|nor[_\-\s]?dx|normal|norm|nrm|nor|roughness|rough|rgh|glossiness|gloss|metallicroughness|roughnessmetallic|occlusionroughnessmetallic|metallic|metalness|metal|met|mtl|ambientocclusion|ambient[_\-\s]?occlusion|occlusion|occ|ao|orm|arm|mra|rma|maskmap|displacement|disp|height|hgt|bump|bmp|emissive|emission|emit|glow|preview|thumb|thumbnail|1k|2k|4k|8k|512|1024|2048|4096)(?=$|[_\-\s.])/gi;
  const baseName = stem
    .replace(suffixStripRe, ' ')
    .replace(/[_\-.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (has(['preview', 'thumb', 'thumbnail', 'swatch', 'render', 'screenshot'])) return { role: 'preview', baseName };
  if (has(['orm', 'arm', 'mra', 'rma', 'maskmap', 'metallicroughness', 'roughnessmetallic', 'occlusionroughnessmetallic'])) {
    const ormLayout: 'orm' | 'rma' | 'mra' = has(['rma']) ? 'rma' : has(['mra']) ? 'mra' : 'orm';
    return { role: 'orm', ormLayout, baseName };
  }
  if (has(['normaldx', 'nordx']) || (has(['normal', 'norm', 'nrm', 'nor']) && has(['dx', 'directx']))) {
    return { role: 'normal', isDirectX: true, baseName };
  }
  if (has(['normalgl', 'norgl', 'normal', 'norm', 'nrm', 'nor']) || last === 'n') {
    return { role: 'normal', isDirectX: false, baseName };
  }
  if (has(['glossiness', 'gloss'])) return { role: 'roughness', isGloss: true, baseName };
  if (has(['roughness', 'rough', 'rgh']) || last === 'r') return { role: 'roughness', isGloss: false, baseName };
  if (has(['metallic', 'metalness', 'metal', 'met', 'mtl']) || last === 'm') return { role: 'metallic', baseName };
  if (has(['ambientocclusion', 'occlusion', 'occ', 'ao']) || (has(['ambient']) && has(['occlusion']))) {
    return { role: 'ao', baseName };
  }
  if (has(['displacement', 'disp', 'height', 'hgt', 'bump', 'bmp'])) return { role: 'height', baseName };
  if (has(['emissive', 'emission', 'emit', 'glow'])) return { role: 'emissive', baseName };
  if (has(['albedo', 'basecolor', 'diffuse', 'diff', 'color', 'col', 'alb', 'bc']) || (has(['base']) && has(['color'])) || last === 'd') {
    return { role: 'albedo', baseName };
  }
  return { role: 'unknown', baseName };
}

function decodeBlobToCanvas(
  blob: Blob,
  label: string,
  maxSide = 1024
): Promise<{ canvas: HTMLCanvasElement; naturalWidth: number; naturalHeight: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Unsupported image format in "${label}".`));
    };
    img.onload = () => {
      URL.revokeObjectURL(url);
      const nw = img.naturalWidth || 512;
      const nh = img.naturalHeight || 512;
      const scale = Math.min(1, maxSide / Math.max(nw, nh));
      const w = Math.max(32, Math.round(nw * scale));
      const h = Math.max(32, Math.round(nh * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, w, h);
      resolve({ canvas, naturalWidth: nw, naturalHeight: nh });
    };
    img.src = url;
  });
}

function flipNormalGreenChannel(srcCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = srcCanvas.width;
  c.height = srcCanvas.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(srcCanvas, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) d[i + 1] = 255 - d[i + 1];
  ctx.putImageData(img, 0, 0);
  return c;
}

function invertGrayscaleCanvas(srcCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = srcCanvas.width;
  c.height = srcCanvas.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(srcCanvas, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const inv = 255 - Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    d[i] = inv;
    d[i + 1] = inv;
    d[i + 2] = inv;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function unpackChannelPackedCanvas(
  srcCanvas: HTMLCanvasElement,
  layout: 'orm' | 'rma' | 'mra'
): { ao: HTMLCanvasElement; roughness: HTMLCanvasElement; metallic: HTMLCanvasElement } {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const src = srcCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const makeCh = (offset: number): HTMLCanvasElement => {
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const oCtx = out.getContext('2d')!;
    const oImg = oCtx.createImageData(w, h);
    const dst = oImg.data;
    for (let i = 0; i < src.length; i += 4) {
      const v = src[i + offset];
      dst[i] = v;
      dst[i + 1] = v;
      dst[i + 2] = v;
      dst[i + 3] = 255;
    }
    oCtx.putImageData(oImg, 0, 0);
    return out;
  };
  if (layout === 'rma') return { roughness: makeCh(0), metallic: makeCh(1), ao: makeCh(2) };
  if (layout === 'mra') return { metallic: makeCh(0), roughness: makeCh(1), ao: makeCh(2) };
  return { ao: makeCh(0), roughness: makeCh(1), metallic: makeCh(2) };
}

function createSolidCanvas(hex = '#D4D8E0', size = 256): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, size, size);
  return c;
}

function titleCaseName(raw: string, fallback = 'PBR Material'): string {
  const clean = raw
    .replace(/\.[^.]+$/, '')
    .replace(/[_\-]+/g, ' ')
    .replace(/\b(partial|material|textures?|pbr|pack|set)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = clean || raw.replace(/\.[^.]+$/, '').replace(/[_\-]+/g, ' ').trim() || fallback;
  return base
    .split(' ')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ')
    .slice(0, 26);
}

interface RawImageEntry {
  name: string;
  blob: Blob;
  info: ClassifiedMap;
}

async function buildPbrTextureItemFromEntries(
  entries: RawImageEntry[],
  fallbackName: string
): Promise<RewrapTextureItem> {
  let albedoCanvas: HTMLCanvasElement | null = null;
  let naturalWidth = 512;
  let naturalHeight = 512;
  let normalCanvas: HTMLCanvasElement | undefined;
  let normalIsOpenGL = false;
  let roughnessCanvas: HTMLCanvasElement | undefined;
  let metallicCanvas: HTMLCanvasElement | undefined;
  let aoCanvas: HTMLCanvasElement | undefined;
  let heightCanvas: HTMLCanvasElement | undefined;
  let emissiveCanvas: HTMLCanvasElement | undefined;
  let fallbackColorCanvas: HTMLCanvasElement | null = null;
  let inferredName = '';

  for (const entry of entries) {
    if (entry.info.role === 'preview') continue;
    if (!inferredName && entry.info.baseName) inferredName = entry.info.baseName;

    const decoded = await decodeBlobToCanvas(entry.blob, entry.name, 1024);
    if (entry.info.role === 'albedo') {
      albedoCanvas = decoded.canvas;
      naturalWidth = decoded.naturalWidth;
      naturalHeight = decoded.naturalHeight;
    } else if (entry.info.role === 'normal') {
      if (!normalCanvas || (!entry.info.isDirectX && !normalIsOpenGL)) {
        normalCanvas = entry.info.isDirectX ? flipNormalGreenChannel(decoded.canvas) : decoded.canvas;
        normalIsOpenGL = !entry.info.isDirectX;
      }
    } else if (entry.info.role === 'roughness') {
      roughnessCanvas = entry.info.isGloss ? invertGrayscaleCanvas(decoded.canvas) : decoded.canvas;
    } else if (entry.info.role === 'metallic') {
      metallicCanvas = decoded.canvas;
    } else if (entry.info.role === 'ao') {
      aoCanvas = decoded.canvas;
    } else if (entry.info.role === 'orm') {
      const unpacked = unpackChannelPackedCanvas(decoded.canvas, entry.info.ormLayout || 'orm');
      aoCanvas = aoCanvas || unpacked.ao;
      roughnessCanvas = roughnessCanvas || unpacked.roughness;
      metallicCanvas = metallicCanvas || unpacked.metallic;
    } else if (entry.info.role === 'height') {
      heightCanvas = decoded.canvas;
    } else if (entry.info.role === 'emissive') {
      emissiveCanvas = decoded.canvas;
    } else if (!fallbackColorCanvas) {
      fallbackColorCanvas = decoded.canvas;
      if (!albedoCanvas) {
        naturalWidth = decoded.naturalWidth;
        naturalHeight = decoded.naturalHeight;
      }
    }
  }

  const finalAlbedo = albedoCanvas || fallbackColorCanvas || heightCanvas || createSolidCanvas();
  const channels: string[] = [];
  if (albedoCanvas || fallbackColorCanvas) channels.push('ALB');
  if (normalCanvas) channels.push('NRM');
  if (roughnessCanvas) channels.push('RGH');
  if (metallicCanvas) channels.push('MET');
  if (aoCanvas) channels.push('AO');
  if (heightCanvas) channels.push('HGT');
  if (emissiveCanvas) channels.push('EMI');

  const hasExtraPbr = Boolean(normalCanvas || roughnessCanvas || metallicCanvas || aoCanvas || heightCanvas || emissiveCanvas);
  const displayName = titleCaseName(fallbackName || inferredName, 'PBR Material');

  return {
    id: `tex_pbr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: displayName,
    category: hasExtraPbr ? `PBR · ${channels.join(' · ')}` : 'Custom Upload',
    group: 'custom',
    width: naturalWidth,
    height: naturalHeight,
    source: 'uploaded',
    previewDataUrl: finalAlbedo.toDataURL('image/jpeg', 0.88),
    canvas: finalAlbedo,
    defaultRoughness: roughnessCanvas ? 1.0 : 0.45,
    defaultMetallic: metallicCanvas ? 1.0 : 0.08,
    defaultBump: normalCanvas || heightCanvas ? 1.0 : 0.45,
    pbrMaps: hasExtraPbr
      ? { normal: normalCanvas, roughness: roughnessCanvas, metallic: metallicCanvas, ao: aoCanvas, height: heightCanvas, emissive: emissiveCanvas, channels }
      : undefined,
  };
}

export async function loadUploadedZipTexturePack(zipFile: File): Promise<RewrapTextureItem[]> {
  const zip = await JSZip.loadAsync(zipFile);
  const imageEntries: { folder: string; fullPath: string; entry: JSZip.JSZipObject }[] = [];

  zip.forEach((relativePath, entry) => {
    if (entry.dir) return;
    if (/(^|\/)(__MACOSX|\.)/i.test(relativePath)) return;
    const leaf = relativePath.split('/').pop() || '';
    if (leaf.startsWith('._') || !IMAGE_EXT_RE.test(leaf)) return;
    const parts = relativePath.split('/');
    const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
    imageEntries.push({ folder, fullPath: relativePath, entry });
  });

  if (imageEntries.length === 0) {
    throw new Error(`No PNG, JPG, WEBP, or SVG textures found inside "${zipFile.name}".`);
  }

  const byFolder = new Map<string, typeof imageEntries>();
  for (const item of imageEntries) {
    const list = byFolder.get(item.folder) || [];
    list.push(item);
    byFolder.set(item.folder, list);
  }

  const results: RewrapTextureItem[] = [];
  const zipBaseName = zipFile.name.replace(/\.zip$/i, '');

  for (const [folder, group] of byFolder.entries()) {
    const rawEntries: RawImageEntry[] = [];
    for (const g of group) {
      const blob = await g.entry.async('blob');
      rawEntries.push({ name: g.fullPath, blob, info: classifyPbrFilename(g.fullPath) });
    }

    const nonPreview = rawEntries.filter((e) => e.info.role !== 'preview');
    const hasPbrAux = nonPreview.some((e) =>
      ['normal', 'roughness', 'metallic', 'ao', 'orm', 'height', 'emissive'].includes(e.info.role)
    );

    if (hasPbrAux) {
      const folderLabel = folder ? folder.split('/').pop() || zipBaseName : zipBaseName;
      results.push(await buildPbrTextureItemFromEntries(rawEntries, folderLabel));
    } else {
      for (const e of nonPreview) {
        const decoded = await decodeBlobToCanvas(e.blob, e.name, 1024);
        results.push({
          id: `tex_zip_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          name: titleCaseName(e.name.split('/').pop() || zipBaseName, 'Custom Texture'),
          category: 'ZIP Texture',
          group: 'custom',
          width: decoded.naturalWidth,
          height: decoded.naturalHeight,
          source: 'uploaded',
          previewDataUrl: decoded.canvas.toDataURL('image/jpeg', 0.88),
          canvas: decoded.canvas,
          defaultRoughness: 0.42,
          defaultMetallic: 0.14,
          defaultBump: 0.45,
        });
      }
    }
  }

  return results;
}

export async function loadUploadedTextureFile(file: File): Promise<RewrapTextureItem> {
  const decoded = await decodeBlobToCanvas(file, file.name, 1024);
  const info = classifyPbrFilename(file.name);
  if (info.role === 'orm') {
    return buildPbrTextureItemFromEntries([{ name: file.name, blob: file, info }], info.baseName || file.name);
  }
  const cleanName =
    file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim()
      .slice(0, 26) || 'Custom Texture';

  return {
    id: `tex_user_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    category: 'Custom Upload',
    group: 'custom',
    width: decoded.naturalWidth,
    height: decoded.naturalHeight,
    source: 'uploaded',
    previewDataUrl: decoded.canvas.toDataURL('image/png'),
    canvas: decoded.canvas,
    defaultRoughness: 0.42,
    defaultMetallic: 0.14,
    defaultBump: 0.45,
  };
}

export async function loadUploadedTextureInputs(fileList: FileList | File[]): Promise<RewrapTextureItem[]> {
  const all = Array.from(fileList);
  const zipFiles = all.filter(
    (f) => /\.zip$/i.test(f.name) || f.type === 'application/zip' || f.type === 'application/x-zip-compressed'
  );
  const imageFiles = all.filter((f) => IMAGE_EXT_RE.test(f.name) || f.type.startsWith('image/'));

  const results: RewrapTextureItem[] = [];
  for (const zf of zipFiles) {
    results.push(...(await loadUploadedZipTexturePack(zf)));
  }

  if (imageFiles.length >= 2) {
    const classified: RawImageEntry[] = imageFiles.map((f) => ({
      name: f.name,
      blob: f,
      info: classifyPbrFilename(f.name),
    }));
    const hasPbrAux = classified.some((e) =>
      ['normal', 'roughness', 'metallic', 'ao', 'orm', 'height', 'emissive'].includes(e.info.role)
    );
    if (hasPbrAux) {
      const commonName = classified.find((e) => e.info.baseName)?.info.baseName || imageFiles[0].name;
      results.push(await buildPbrTextureItemFromEntries(classified, commonName));
      return results;
    }
  }

  for (const imgFile of imageFiles) {
    results.push(await loadUploadedTextureFile(imgFile));
  }
  return results;
}

export function createThreeTextureFromCanvas(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeat: number,
  rotationDeg: number,
  mirroredRepeat: boolean
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = mirroredRepeat ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
  tex.wrapT = mirroredRepeat ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.center.set(0.5, 0.5);
  tex.rotation = THREE.MathUtils.degToRad(rotationDeg);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}
