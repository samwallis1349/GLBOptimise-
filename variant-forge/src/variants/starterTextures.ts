import * as THREE from 'three';
import type { ColorSwatch, ImportedTexture } from './types';

function createProceduralCanvasTexture(
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
  repeat = 2
): { dataUrl: string; texture: THREE.CanvasTexture } {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, size);
  }
  const dataUrl = canvas.toDataURL('image/png');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.needsUpdate = true;
  return { dataUrl, texture };
}

/**
 * Six crisp, neutral-luminance built-in PBR surface textures so users immediately
 * have tactile studio materials before uploading their own custom texture maps.
 */
export function createBuiltInStarterTextures(): ImportedTexture[] {
  // 1. Woven Linen
  const linen = createProceduralCanvasTexture((ctx, s) => {
    ctx.fillStyle = '#E6E2DA';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? 'rgba(0,0,0,0.09)' : 'rgba(255,255,255,0.12)';
      ctx.fillRect(0, y, s, 2);
    }
    for (let x = 0; x < s; x += 4) {
      ctx.fillStyle = x % 8 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.1)';
      ctx.fillRect(x, 0, 2, s);
    }
  }, 3);

  // 2. Quilted Velvet (Diamond Cushion Tufting)
  const quilted = createProceduralCanvasTexture((ctx, s) => {
    ctx.fillStyle = '#DCD9D4';
    ctx.fillRect(0, 0, s, s);
    const step = 32;
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 2;
    for (let i = -s; i < s * 2; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + s, s);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(i + s, 0);
      ctx.lineTo(i, s);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (let y = 0; y <= s; y += step) {
      for (let x = 0; x <= s; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, 2);

  // 3. Ribbed Corduroy
  const corduroy = createProceduralCanvasTexture((ctx, s) => {
    ctx.fillStyle = '#E2DFD9';
    ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 8) {
      const grad = ctx.createLinearGradient(x, 0, x + 8, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0.2)');
      grad.addColorStop(0.45, 'rgba(255,255,255,0.2)');
      grad.addColorStop(1, 'rgba(0,0,0,0.18)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, 8, s);
    }
  }, 3);

  // 4. Warm Oak Wood Grain
  const oak = createProceduralCanvasTexture((ctx, s) => {
    ctx.fillStyle = '#D8C3A8';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 3) {
      const wave = Math.sin(y * 0.08) * 10;
      ctx.strokeStyle =
        y % 9 === 0 ? 'rgba(65, 38, 18, 0.22)' : 'rgba(95, 58, 28, 0.09)';
      ctx.lineWidth = y % 12 === 0 ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(s * 0.33, y + wave, s * 0.66, y - wave, s, y);
      ctx.stroke();
    }
  }, 2);

  // 5. Herringbone Twill
  const herringbone = createProceduralCanvasTexture((ctx, s) => {
    ctx.fillStyle = '#E0DDD7';
    ctx.fillRect(0, 0, s, s);
    const colW = 16;
    ctx.lineWidth = 2;
    for (let x = 0; x < s; x += colW) {
      const dir = (x / colW) % 2 === 0 ? 1 : -1;
      for (let y = -16; y < s + 16; y += 8) {
        ctx.strokeStyle = y % 16 === 0 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.16)';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + colW, y + dir * colW * 0.5);
        ctx.stroke();
      }
    }
  }, 3);

  // 6. Speckled Boucle / Terrazzo
  const boucle = createProceduralCanvasTexture((ctx, s) => {
    ctx.fillStyle = '#E5E3DE';
    ctx.fillRect(0, 0, s, s);
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < 650; i += 1) {
      const x = rand() * s;
      const y = rand() * s;
      const r = 1 + rand() * 3.2;
      ctx.fillStyle =
        rand() > 0.45 ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.32)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 2);

  return [
    {
      id: 'builtin-linen',
      name: 'Woven Linen',
      dataUrl: linen.dataUrl,
      texture: linen.texture,
      extractedHexes: ['#E6E2DA'],
      enabled: true,
    },
    {
      id: 'builtin-quilted',
      name: 'Quilted Velvet',
      dataUrl: quilted.dataUrl,
      texture: quilted.texture,
      extractedHexes: ['#DCD9D4'],
      enabled: true,
    },
    {
      id: 'builtin-corduroy',
      name: 'Ribbed Corduroy',
      dataUrl: corduroy.dataUrl,
      texture: corduroy.texture,
      extractedHexes: ['#E2DFD9'],
      enabled: false,
    },
    {
      id: 'builtin-oak',
      name: 'Warm Oak Grain',
      dataUrl: oak.dataUrl,
      texture: oak.texture,
      extractedHexes: ['#B5835A'],
      enabled: false,
    },
    {
      id: 'builtin-herringbone',
      name: 'Herringbone Twill',
      dataUrl: herringbone.dataUrl,
      texture: herringbone.texture,
      extractedHexes: ['#E0DDD7'],
      enabled: false,
    },
    {
      id: 'builtin-boucle',
      name: 'Speckled Boucle',
      dataUrl: boucle.dataUrl,
      texture: boucle.texture,
      extractedHexes: ['#E5E3DE'],
      enabled: false,
    },
  ];
}

/**
 * Curated 10-colour studio palette so generating 10 variations (e.g. 10 beds
 * with 10 different coloured pillows) guarantees 10 distinct vivid shades right away.
 */
export const STARTER_STUDIO_SWATCHES: ColorSwatch[] = [
  {
    id: 'studio-forest-green',
    hex: '#2F855A',
    name: 'Forest Green',
    source: 'initial',
    sourceLabel: 'Studio Pack',
    enabled: true,
  },
  {
    id: 'studio-crimson-red',
    hex: '#C83E3B',
    name: 'Crimson Red',
    source: 'initial',
    sourceLabel: 'Studio Pack',
    enabled: true,
  },
  {
    id: 'studio-cobalt-blue',
    hex: '#2563EB',
    name: 'Cobalt Blue',
    source: 'initial',
    sourceLabel: 'Studio Pack',
    enabled: true,
  },
  {
    id: 'studio-warm-ochre',
    hex: '#E5A93B',
    name: 'Warm Ochre',
    source: 'initial',
    sourceLabel: 'Studio Pack',
    enabled: true,
  },
  {
    id: 'studio-teal',
    hex: '#0D9488',
    name: 'Teal',
    source: 'initial',
    sourceLabel: 'Studio Pack',
    enabled: true,
  },
  {
    id: 'studio-plum-purple',
    hex: '#7C3AED',
    name: 'Plum Purple',
    source: 'initial',
    sourceLabel: 'Studio Pack',
    enabled: true,
  },
  {
    id: 'studio-terracotta',
    hex: '#D97742',
    name: 'Terracotta',
    source: 'initial',
    sourceLabel: 'Studio Pack',
    enabled: true,
  },
  {
    id: 'studio-rose-pink',
    hex: '#DB2777',
    name: 'Rose Pink',
    source: 'initial',
    sourceLabel: 'Studio Pack',
    enabled: true,
  },
  {
    id: 'studio-emerald',
    hex: '#10B981',
    name: 'Emerald',
    source: 'initial',
    sourceLabel: 'Studio Pack',
    enabled: true,
  },
  {
    id: 'studio-midnight-navy',
    hex: '#1E3A5F',
    name: 'Midnight Navy',
    source: 'initial',
    sourceLabel: 'Studio Pack',
    enabled: true,
  },
];
