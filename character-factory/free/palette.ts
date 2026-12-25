import { derivePaletteFromPrompt } from '../src/factory/generation/characterBuilder';
import type { CharacterPalette, CharacterStyle } from '../src/factory/types';

const COLOURS: Record<string, string> = {
  red: '#B3262B', crimson: '#8F1D2C', orange: '#D9691E', amber: '#E09A22', yellow: '#E0BC2E', gold: '#D9A441', golden: '#D9A441',
  green: '#2F7A48', emerald: '#1F8A5B', lime: '#7DB62F', teal: '#1E8583', turquoise: '#2BA8A0', cyan: '#27A9C9', blue: '#2C5AA8',
  navy: '#1F2F57', purple: '#5E3A94', violet: '#6B47A8', pink: '#D9629A', magenta: '#B5338A', brown: '#6B432A', tan: '#B08A5E',
  white: '#E6E6E2', silver: '#B9C0C9', grey: '#6F747C', gray: '#6F747C', black: '#24252A', blonde: '#D9A94E', ginger: '#A83F24',
};

// which part of the character the words after a colour are about
const PARTS: Array<[keyof CharacterPalette, RegExp]> = [
  ['hair', /^(hair|beard|ponytail|mohawk)/],
  ['boots', /^(boots?|shoes?|trainers|sneakers|feet)/],
  ['accent', /^(scarf|cape|cloak|trim|sash|bandana)/],
  ['metal', /^(metal|armou?r|plate|buckle)/],
  ['secondaryOutfit', /^(belt|leather|gloves?|straps?|trousers|pants|bag|pouch)/],
  ['primaryOutfit', /^(coat|jacket|tunic|shirt|outfit|clothes|clothing|robes?|uniform|suit|top|hoodie|dress)/],
];

/** The words set the colours: the tool's own themes (ranger, mage, sci-fi...), then any "blue coat", "red scarf" on top. */
export function paletteFromText(text: string, style: CharacterStyle): CharacterPalette {
  const palette = derivePaletteFromPrompt(text, style);
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const loose: string[] = [];
  words.forEach((word, i) => {
    const colour = COLOURS[word];
    if (!colour) return;
    const next = words.slice(i + 1, i + 3); // "red coat", "red leather coat"
    const part = [...next].reverse().map((w) => PARTS.find(([, re]) => re.test(w))?.[0]).find(Boolean);
    if (part) palette[part] = colour;
    else if (word === 'blonde' || word === 'ginger') palette.hair = colour;
    else loose.push(colour);
  });
  if (loose[0]) palette.primaryOutfit = loose[0];
  if (loose[1]) palette.accent = loose[1];
  return palette;
}

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`;

/** Reads a picture's colours: finds the figure against its background, then the commonest colour at each height of it. */
export async function paletteFromImage(file: Blob, style: CharacterStyle): Promise<CharacterPalette> {
  const bitmap = await createImageBitmap(file);
  const N = 96, scale = N / Math.max(bitmap.width, bitmap.height);
  const w = Math.max(1, Math.round(bitmap.width * scale)), h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const base = derivePaletteFromPrompt('', style);
  if (!ctx) return base;
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const d = ctx.getImageData(0, 0, w, h).data;
  const at = (x: number, y: number) => { const i = (y * w + x) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]]; };
  const corners = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)].filter((c) => c[3] > 40);
  const isFigure = (c: number[]) => c[3] > 40 && !corners.some((k) => Math.abs(k[0] - c[0]) + Math.abs(k[1] - c[1]) + Math.abs(k[2] - c[2]) < 60);
  let top = h, bottom = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (isFigure(at(x, y))) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
  if (bottom - top < h * 0.2) { top = 0; bottom = h - 1; }
  const band = (from: number, to: number, not: string[] = []): string | null => {
    const bins = new Map<string, { n: number; r: number; g: number; b: number }>();
    const y0 = Math.floor(top + (bottom - top) * from), y1 = Math.ceil(top + (bottom - top) * to);
    for (let y = y0; y <= y1 && y < h; y++) for (let x = 0; x < w; x++) {
      const c = at(x, y);
      if (!isFigure(c)) continue;
      const key = `${c[0] >> 5},${c[1] >> 5},${c[2] >> 5}`;
      const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      bin.n++; bin.r += c[0]; bin.g += c[1]; bin.b += c[2];
      bins.set(key, bin);
    }
    for (const bin of [...bins.values()].sort((a, b) => b.n - a.n)) { const c = hex(bin.r / bin.n, bin.g / bin.n, bin.b / bin.n); if (!not.includes(c)) return c; }
    return null;
  };
  const primaryOutfit = band(0.35, 0.55) ?? base.primaryOutfit;
  return {
    ...base,
    hair: band(0, 0.1) ?? base.hair,
    primaryOutfit,
    accent: band(0.22, 0.6, [primaryOutfit]) ?? base.accent,
    secondaryOutfit: band(0.6, 0.82) ?? base.secondaryOutfit,
    boots: band(0.92, 1) ?? base.boots,
  };
}
