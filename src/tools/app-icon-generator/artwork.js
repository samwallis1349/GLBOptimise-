/**
 * Procedural icon examples, uploaded-image analysis, and AI prompt crafter
 * for the iOS App Icon Generator.
 */

export const EXAMPLES = [
  {
    id: 'sword',
    name: 'Fire Sword',
    category: 'Swords',
    subject: 'flaming medieval ruby broadsword with ornate golden crossguard',
    style: 'rpg',
  },
  {
    id: 'cat',
    name: 'Cyber Cat',
    category: 'Animal Faces',
    subject: 'futuristic cybernetic cat mascot face with glowing neon visor',
    style: 'neon',
  },
  {
    id: 'shield',
    name: 'Iron Shield',
    category: 'Shields',
    subject: 'forged steel heater shield with crimson crest and metallic rivets',
    style: 'rpg',
  },
  {
    id: 'core',
    name: 'Crystal Core',
    category: 'Crystals',
    subject: 'faceted glowing arcane diamond crystal floating inside an energy halo',
    style: '3d',
  },
  {
    id: 'hammer',
    name: 'Forge Hammer',
    category: 'Tools',
    subject: 'precision forged craft anvil hammer with glowing ember bevels',
    style: '3d',
  },
  {
    id: 'knight',
    name: 'Mecha Hero',
    category: 'Characters',
    subject: 'stylized armored mecha knight helmet character with crimson optical visor',
    style: '3d',
  },
  {
    id: 'coin',
    name: 'Crest Coin',
    category: 'Symbols',
    subject: 'embossed golden fantasy crest emblem coin with star medallion',
    style: 'flat',
  },
  {
    id: 'potion',
    name: 'Mana Potion',
    category: 'Potions',
    subject: 'glowing crystal alchemist potion flask with luminous liquid and cork',
    style: '3d',
  },
];

export const AI_ENGINES = [
  { id: 'midjourney', label: 'Midjourney v6' },
  { id: 'dalle', label: 'DALL-E 3' },
  { id: 'flux', label: 'Flux.1 / SDXL' },
];

export const AI_STYLES = [
  {
    id: '3d',
    label: '3D Glossy',
    desc: 'glossy 3D rendered mobile app icon, Apple Design Award aesthetic, smooth clay-like bevels, Pixar and Blender Cycles lighting, subsurface scattering, clean specular highlights',
  },
  {
    id: 'flat',
    label: 'Flat Vector',
    desc: 'modern ultra-clean flat vector UI icon, bold crisp geometric silhouettes, smooth vibrant color gradients, iOS Human Interface Guidelines aesthetic, Adobe Illustrator masterpiece',
  },
  {
    id: 'rpg',
    label: 'Dark RPG',
    desc: 'hand-painted fantasy RPG game inventory icon, Blizzard and Diablo style, metallic ornate rim lighting, rich dramatic textures, polished painterly finish',
  },
  {
    id: 'pixel',
    label: 'Pixel Art',
    desc: 'crisp 32-bit retro indie game pixel art icon, sharp nearest-neighbor pixels, clean dark outline, rich limited color palette, Aseprite style, zero blur',
  },
  {
    id: 'neon',
    label: 'Neon Synth',
    desc: 'futuristic cyberpunk synthwave app icon, glowing neon light tubes on deep obsidian glass, crisp rim glow, sleek sci-fi UI badge',
  },
  {
    id: 'minimal',
    label: 'Minimal',
    desc: 'minimalist luxury monochrome app icon, precision Swiss grid geometry, subtle matte gradient, high contrast negative space, timeless iOS design',
  },
];

const VARIATION_MODIFIERS = [
  'studio rim lighting, crisp readable silhouette at 32px',
  'dramatic key light from upper-left, tactile depth, ultra-clean edges',
  'heroic low-angle framing, rich material contrast, iconic silhouette',
  'balanced symmetrical emblem framing, satin metallic sheen, zero visual clutter',
];

const COLOR_BUCKETS = [
  { name: 'crimson red', r: 230, g: 55, b: 60 },
  { name: 'ember orange', r: 245, g: 130, b: 40 },
  { name: 'warm gold', r: 245, g: 195, b: 55 },
  { name: 'emerald green', r: 45, g: 195, b: 120 },
  { name: 'electric cyan', r: 45, g: 205, b: 235 },
  { name: 'cobalt blue', r: 55, g: 115, b: 240 },
  { name: 'royal violet', r: 145, g: 85, b: 240 },
  { name: 'neon magenta', r: 235, g: 75, b: 175 },
  { name: 'ivory white', r: 238, g: 242, b: 248 },
  { name: 'slate silver', r: 145, g: 160, b: 180 },
  { name: 'deep obsidian', r: 20, g: 28, b: 46 },
];

function nearestColorName(r, g, b) {
  let best = 'slate silver';
  let bestDist = Infinity;
  for (const c of COLOR_BUCKETS) {
    const dr = r - c.r;
    const dg = g - c.g;
    const db = b - c.b;
    const d = dr * dr + dg * dg + db * db;
    if (d < bestDist) {
      bestDist = d;
      best = c.name;
    }
  }
  return best;
}

export function cleanFilenameToSubject(filename = '') {
  const base = String(filename)
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b(\d+x\d+|\d+px|icon|app|final|v\d+|copy)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return base || 'custom game emblem icon';
}

/**
 * Inspects an HTMLCanvasElement / HTMLImageElement on a 48x48 sample grid to derive
 * palette, transparency, luminance mood, and aspect metadata for auto-prompt generation.
 */
export function analyzeImageSource(source, meta = {}) {
  const width = meta.width || source?.naturalWidth || source?.width || 1024;
  const height = meta.height || source?.naturalHeight || source?.height || 1024;
  const ratio = width / Math.max(1, height);
  const aspectLabel = ratio > 1.15 ? 'landscape' : ratio < 0.85 ? 'portrait' : 'square';

  const result = {
    width,
    height,
    aspectLabel,
    format: meta.format || 'PNG',
    byteSize: meta.byteSize || 0,
    hasTransparency: false,
    dominantColors: ['crimson red', 'deep obsidian'],
    mood: 'high-contrast dark',
    subjectHint: meta.subject || cleanFilenameToSubject(meta.name || ''),
  };

  if (typeof document === 'undefined' || !source) return result;

  try {
    const sampleSize = 48;
    const canvas = document.createElement('canvas');
    canvas.width = sampleSize;
    canvas.height = sampleSize;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return result;
    ctx.clearRect(0, 0, sampleSize, sampleSize);
    ctx.drawImage(source, 0, 0, sampleSize, sampleSize);
    const { data } = ctx.getImageData(0, 0, sampleSize, sampleSize);

    const counts = new Map();
    let transparent = 0;
    let totalLum = 0;
    let opaqueCount = 0;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 200) {
        transparent += 1;
        continue;
      }
      opaqueCount += 1;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      totalLum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const bucket = nearestColorName(r, g, b);
      counts.set(bucket, (counts.get(bucket) || 0) + 1);
    }

    const totalPixels = sampleSize * sampleSize;
    result.hasTransparency = transparent / totalPixels > 0.06;

    const sorted = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);

    const vibrant = sorted.filter((n) => n !== 'deep obsidian' && n !== 'ivory white');
    const chosen = [...vibrant.slice(0, 2), ...sorted.filter((n) => !vibrant.includes(n))].slice(0, 2);
    if (chosen.length) result.dominantColors = chosen;

    const avgLum = opaqueCount ? totalLum / opaqueCount : 60;
    result.mood =
      avgLum > 175
        ? 'clean bright studio'
        : avgLum < 85
          ? 'high-contrast dark'
          : 'vibrant luminous';
  } catch {
    // Canvas tainted or headless environment fallback
  }

  return result;
}

/**
 * Generates an optimized AI prompt for Midjourney v6, DALL-E 3, or Flux.1,
 * incorporating optional auto-analysis from uploaded artwork.
 */
export function generateIconPrompt({
  subject = 'stylized game app icon',
  engine = 'midjourney',
  style = '3d',
  analysis = null,
  variant = 0,
} = {}) {
  const cleanSubject = String(subject || '').trim() || 'stylized glowing emblem';
  const styleObj = AI_STYLES.find((s) => s.id === style) || AI_STYLES[0];
  const mod = VARIATION_MODIFIERS[Math.abs(variant) % VARIATION_MODIFIERS.length];

  const paletteClause = analysis?.dominantColors?.length
    ? `color palette featuring ${analysis.dominantColors.join(' and ')}`
    : 'rich harmonious color contrast';
  const moodClause = analysis?.mood ? `${analysis.mood} lighting` : 'dramatic rim lighting';
  const bgClause = analysis?.hasTransparency
    ? 'clean isolated central hero subject on a deep uncluttered backdrop'
    : 'full-bleed square composition framed cleanly inside an iOS app icon safe area';

  const core =
    `iOS app icon of ${cleanSubject}, ${styleObj.desc}, ${paletteClause}, ${moodClause}, ` +
    `${bgClause}, ${mod}, centered focal point, no text, no letters, no watermarks, no mockup borders`;

  if (engine === 'midjourney') {
    return `${core} --ar 1:1 --v 6.1 --stylize 250 --no text, typography, mockup, watermark, blurry`;
  }
  if (engine === 'dalle') {
    return (
      `Create a square 1024x1024 app store icon design. Subject: ${cleanSubject}. ` +
      `Style: ${styleObj.desc}. Use a ${paletteClause} with ${moodClause} and ${mod}. ` +
      `Keep the subject bold, centered, and instantly readable even at 32px. Fill the square cleanly with zero text, no letters, and no phone frames.`
    );
  }
  return `masterpiece, best quality, app icon design, ${core}, ultra sharp focus, 8k octane render, clean vector-grade edges`;
}

// ==================== PROCEDURAL VECTOR EXAMPLES (1024x1024) ====================

export function drawExampleArtwork(ctx, id, size = 1024) {
  ctx.save();
  ctx.clearRect(0, 0, size, size);
  const s = size / 1024;
  ctx.scale(s, s);

  if (id === 'sword') {
    const bg = ctx.createRadialGradient(512, 512, 60, 512, 512, 620);
    bg.addColorStop(0, '#4a0d16');
    bg.addColorStop(0.55, '#1a0712');
    bg.addColorStop(1, '#07040b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 1024);

    const aura = ctx.createRadialGradient(540, 440, 30, 540, 440, 380);
    aura.addColorStop(0, 'rgba(255,115,35,0.65)');
    aura.addColorStop(0.5, 'rgba(239,68,68,0.28)');
    aura.addColorStop(1, 'rgba(239,68,68,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, 1024, 1024);

    ctx.save();
    ctx.translate(512, 512);
    ctx.rotate(-Math.PI / 4);

    // Blade
    const blade = ctx.createLinearGradient(-56, -400, 56, -400);
    blade.addColorStop(0, '#cbd5e1');
    blade.addColorStop(0.5, '#ffffff');
    blade.addColorStop(0.51, '#94a3b8');
    blade.addColorStop(1, '#475569');
    ctx.fillStyle = blade;
    ctx.beginPath();
    ctx.moveTo(0, -408);
    ctx.lineTo(54, -278);
    ctx.lineTo(44, 138);
    ctx.lineTo(-44, 138);
    ctx.lineTo(-54, -278);
    ctx.closePath();
    ctx.fill();

    // Glowing fuller
    const fuller = ctx.createLinearGradient(0, -330, 0, 110);
    fuller.addColorStop(0, '#fde047');
    fuller.addColorStop(0.5, '#ef4444');
    fuller.addColorStop(1, '#7f1d1d');
    ctx.fillStyle = fuller;
    ctx.beginPath();
    ctx.moveTo(0, -320);
    ctx.lineTo(13, -255);
    ctx.lineTo(11, 108);
    ctx.lineTo(-11, 108);
    ctx.lineTo(-13, -255);
    ctx.closePath();
    ctx.fill();

    // Crossguard
    const gold = ctx.createLinearGradient(-155, 118, 155, 195);
    gold.addColorStop(0, '#fef08a');
    gold.addColorStop(0.45, '#f59e0b');
    gold.addColorStop(1, '#92400e');
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.moveTo(-162, 128);
    ctx.quadraticCurveTo(0, 96, 162, 128);
    ctx.lineTo(136, 184);
    ctx.quadraticCurveTo(0, 158, -136, 184);
    ctx.closePath();
    ctx.fill();

    // Ruby gem
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(0, 148, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.arc(-9, 138, 9, 0, Math.PI * 2);
    ctx.fill();

    // Handle with sculpted leather wrap & subtle metallic edge highlight (stays crisp on BG cutout)
    const grip = ctx.createLinearGradient(-28, 174, 28, 174);
    grip.addColorStop(0, '#7c3f24');
    grip.addColorStop(0.45, '#592917');
    grip.addColorStop(1, '#3b1b11');
    ctx.fillStyle = grip;
    ctx.beginPath();
    ctx.roundRect(-28, 174, 56, 148, 10);
    ctx.fill();
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 5;
    ctx.stroke();

    // Diagonal leather grip wraps
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.32)';
    ctx.lineWidth = 6;
    for (let y = 196; y <= 300; y += 26) {
      ctx.beginPath();
      ctx.moveTo(-24, y);
      ctx.lineTo(24, y + 12);
      ctx.stroke();
    }

    // Pommel
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.arc(0, 344, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (id === 'cat') {
    const bg = ctx.createLinearGradient(0, 0, 1024, 1024);
    bg.addColorStop(0, '#130b24');
    bg.addColorStop(0.5, '#09152a');
    bg.addColorStop(1, '#060a13');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 1024);

    // Ears
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(232, 435);
    ctx.lineTo(255, 165);
    ctx.lineTo(432, 295);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(792, 435);
    ctx.lineTo(769, 165);
    ctx.lineTo(592, 295);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner ear glow
    ctx.fillStyle = 'rgba(239,68,68,0.35)';
    ctx.beginPath();
    ctx.moveTo(270, 392);
    ctx.lineTo(282, 224);
    ctx.lineTo(396, 304);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(754, 392);
    ctx.lineTo(742, 224);
    ctx.lineTo(628, 304);
    ctx.closePath();
    ctx.fill();

    // Head
    const headGrad = ctx.createLinearGradient(512, 260, 512, 835);
    headGrad.addColorStop(0, '#334155');
    headGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.ellipse(512, 548, 308, 274, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 12;
    ctx.stroke();

    // Cyber visor
    const visor = ctx.createLinearGradient(255, 450, 769, 570);
    visor.addColorStop(0, '#ef4444');
    visor.addColorStop(0.5, '#f97316');
    visor.addColorStop(1, '#ef4444');
    ctx.fillStyle = visor;
    ctx.beginPath();
    ctx.roundRect(248, 438, 528, 134, 62);
    ctx.fill();

    // Visor shine
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.roundRect(284, 456, 260, 26, 13);
    ctx.fill();

    // Nose & mouth
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(476, 624);
    ctx.lineTo(548, 624);
    ctx.lineTo(512, 668);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(512, 668);
    ctx.quadraticCurveTo(474, 718, 432, 692);
    ctx.moveTo(512, 668);
    ctx.quadraticCurveTo(550, 718, 592, 692);
    ctx.stroke();
  } else if (id === 'shield') {
    const bg = ctx.createRadialGradient(512, 460, 80, 512, 512, 620);
    bg.addColorStop(0, '#222d44');
    bg.addColorStop(1, '#070b14');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 1024);

    // Outer steel rim
    const rim = ctx.createLinearGradient(200, 140, 824, 880);
    rim.addColorStop(0, '#f1f5f9');
    rim.addColorStop(0.5, '#94a3b8');
    rim.addColorStop(1, '#334155');
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.moveTo(512, 130);
    ctx.lineTo(830, 240);
    ctx.quadraticCurveTo(824, 645, 512, 896);
    ctx.quadraticCurveTo(200, 645, 194, 240);
    ctx.closePath();
    ctx.fill();

    // Inner crimson face
    const face = ctx.createLinearGradient(512, 190, 512, 820);
    face.addColorStop(0, '#ef4444');
    face.addColorStop(0.6, '#b91c1c');
    face.addColorStop(1, '#450a0a');
    ctx.fillStyle = face;
    ctx.beginPath();
    ctx.moveTo(512, 196);
    ctx.lineTo(766, 286);
    ctx.quadraticCurveTo(758, 608, 512, 824);
    ctx.quadraticCurveTo(266, 608, 258, 286);
    ctx.closePath();
    ctx.fill();

    // Center ridge split
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.moveTo(512, 196);
    ctx.lineTo(766, 286);
    ctx.quadraticCurveTo(758, 608, 512, 824);
    ctx.closePath();
    ctx.fill();

    // Silver cross emblem
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(482, 290, 60, 390);
    ctx.fillRect(352, 412, 320, 60);
  } else if (id === 'core') {
    const bg = ctx.createRadialGradient(512, 512, 50, 512, 512, 620);
    bg.addColorStop(0, '#2e1038');
    bg.addColorStop(0.6, '#0d1026');
    bg.addColorStop(1, '#050812');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 1024);

    // Orbital ring
    ctx.save();
    ctx.translate(512, 512);
    ctx.rotate(-0.35);
    ctx.strokeStyle = 'rgba(239,68,68,0.55)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.ellipse(0, 0, 360, 128, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Crystal facets
    const facets = [
      { pts: [[512, 130], [728, 430], [512, 495]], color: '#fda4af' },
      { pts: [[512, 130], [512, 495], [296, 430]], color: '#ffffff' },
      { pts: [[728, 430], [512, 890], [512, 495]], color: '#dc2626' },
      { pts: [[296, 430], [512, 495], [512, 890]], color: '#ef4444' },
      { pts: [[512, 285], [608, 456], [512, 680], [416, 456]], color: 'rgba(255,255,255,0.28)' },
    ];
    for (const f of facets) {
      ctx.fillStyle = f.color;
      ctx.beginPath();
      f.pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.fill();
    }
  } else if (id === 'hammer') {
    const bg = ctx.createRadialGradient(512, 480, 70, 512, 512, 620);
    bg.addColorStop(0, '#2a1815');
    bg.addColorStop(1, '#070a12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 1024);

    ctx.save();
    ctx.translate(512, 520);
    ctx.rotate(-Math.PI / 5);

    // Handle
    const wood = ctx.createLinearGradient(-34, -80, 34, 340);
    wood.addColorStop(0, '#b45309');
    wood.addColorStop(1, '#451a03');
    ctx.fillStyle = wood;
    ctx.beginPath();
    ctx.roundRect(-34, -90, 68, 430, 26);
    ctx.fill();

    // Grip bands
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-36, 175, 72, 28);
    ctx.fillRect(-36, 232, 72, 28);

    // Forged steel head
    const head = ctx.createLinearGradient(-230, -270, 230, -40);
    head.addColorStop(0, '#f8fafc');
    head.addColorStop(0.5, '#94a3b8');
    head.addColorStop(1, '#1e293b');
    ctx.fillStyle = head;
    ctx.beginPath();
    ctx.roundRect(-230, -255, 460, 210, 34);
    ctx.fill();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 10;
    ctx.stroke();

    // Glowing rune core
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(0, -210);
    ctx.lineTo(52, -150);
    ctx.lineTo(0, -90);
    ctx.lineTo(-52, -150);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else if (id === 'knight') {
    const bg = ctx.createLinearGradient(0, 0, 1024, 1024);
    bg.addColorStop(0, '#1e293b');
    bg.addColorStop(1, '#060a13');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 1024);

    // Crest plume
    const plume = ctx.createLinearGradient(512, 95, 512, 310);
    plume.addColorStop(0, '#ef4444');
    plume.addColorStop(1, '#991b1b');
    ctx.fillStyle = plume;
    ctx.beginPath();
    ctx.moveTo(468, 290);
    ctx.quadraticCurveTo(512, 78, 556, 290);
    ctx.closePath();
    ctx.fill();

    // Helmet dome
    const armor = ctx.createLinearGradient(230, 220, 790, 860);
    armor.addColorStop(0, '#e2e8f0');
    armor.addColorStop(0.5, '#64748b');
    armor.addColorStop(1, '#1e293b');
    ctx.fillStyle = armor;
    ctx.beginPath();
    ctx.moveTo(240, 520);
    ctx.quadraticCurveTo(240, 210, 512, 210);
    ctx.quadraticCurveTo(784, 210, 784, 520);
    ctx.lineTo(722, 815);
    ctx.lineTo(512, 888);
    ctx.lineTo(302, 815);
    ctx.closePath();
    ctx.fill();

    // Dark faceplate slit
    ctx.fillStyle = '#060a13';
    ctx.beginPath();
    ctx.moveTo(300, 480);
    ctx.lineTo(724, 480);
    ctx.lineTo(690, 574);
    ctx.lineTo(334, 574);
    ctx.closePath();
    ctx.fill();

    // Glowing crimson optical visor
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.roundRect(334, 506, 356, 42, 20);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.roundRect(360, 515, 160, 12, 6);
    ctx.fill();

    // Jaw vents
    ctx.fillStyle = '#0f172a';
    for (let i = 0; i < 3; i += 1) {
      ctx.fillRect(422, 646 + i * 44, 180, 18);
    }
  } else if (id === 'coin') {
    const bg = ctx.createRadialGradient(512, 512, 40, 512, 512, 600);
    bg.addColorStop(0, '#36230a');
    bg.addColorStop(1, '#080b14');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 1024);

    // Outer ring
    const outer = ctx.createLinearGradient(160, 160, 864, 864);
    outer.addColorStop(0, '#fef08a');
    outer.addColorStop(0.5, '#f59e0b');
    outer.addColorStop(1, '#92400e');
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.arc(512, 512, 366, 0, Math.PI * 2);
    ctx.fill();

    // Inner recessed disc
    const inner = ctx.createLinearGradient(800, 800, 224, 224);
    inner.addColorStop(0, '#fde047');
    inner.addColorStop(0.5, '#d97706');
    inner.addColorStop(1, '#78350f');
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.arc(512, 512, 294, 0, Math.PI * 2);
    ctx.fill();

    // 5-point star emblem
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 === 0 ? 196 : 86;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const x = 512 + Math.cos(a) * r;
      const y = 512 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  } else {
    // Mana Potion (original preset preserved)
    const bg = ctx.createRadialGradient(512, 540, 60, 512, 512, 620);
    bg.addColorStop(0, '#0f2e4a');
    bg.addColorStop(1, '#060a13');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 1024);

    // Cork
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.roundRect(432, 148, 160, 112, 22);
    ctx.fill();

    // Glass neck
    ctx.fillStyle = 'rgba(226,232,240,0.28)';
    ctx.beginPath();
    ctx.roundRect(408, 224, 208, 130, 24);
    ctx.fill();

    // Glass bulb
    ctx.fillStyle = 'rgba(226,232,240,0.18)';
    ctx.strokeStyle = 'rgba(248,250,252,0.75)';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(512, 616, 266, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Glowing liquid
    ctx.save();
    ctx.beginPath();
    ctx.arc(512, 616, 244, 0, Math.PI * 2);
    ctx.clip();
    const liq = ctx.createLinearGradient(512, 460, 512, 860);
    liq.addColorStop(0, '#38bdf8');
    liq.addColorStop(0.5, '#0284c7');
    liq.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = liq;
    ctx.fillRect(240, 512, 544, 370);
    ctx.fillStyle = 'rgba(255,255,255,0.38)';
    ctx.beginPath();
    ctx.arc(440, 640, 26, 0, Math.PI * 2);
    ctx.arc(575, 710, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Specular highlight
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(512, 616, 210, Math.PI * 1.12, Math.PI * 1.44);
    ctx.stroke();
  }

  ctx.restore();
}

export function createExampleCanvas(id, size = 1024) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) drawExampleArtwork(ctx, id, size);
  return canvas;
}
