/**
 * 1024x1024 Icon Render Engine:
 * - Apple continuous superellipse squircle (n = 4.6, 22.5% auto-sharpen spec)
 * - Rounded square with variable corner radius, Circle, Shield, Square
 * - Fisheye Lens optical distortion library (radial spherical remap + Crystal Orb Fresnel)
 * - Effects: Glow, Border, Shadow, Bevel, Gradient/Background, Apple Gloss, Badge
 */

export const FISHEYE_PRESETS = [
  { id: 'none', label: 'None (Flat)', strength: 0, fresnel: 0, vignette: 0, chroma: 0 },
  { id: 'subtle', label: 'Subtle Bulge (0.28)', strength: 0.28, fresnel: 0.08, vignette: 0.04, chroma: 0 },
  { id: 'classic', label: 'Classic Fisheye (0.55)', strength: 0.55, fresnel: 0.14, vignette: 0.1, chroma: 0.004 },
  { id: 'wide', label: 'Wide Dome (0.82)', strength: 0.82, fresnel: 0.2, vignette: 0.16, chroma: 0.007 },
  { id: 'crystal', label: 'Crystal Orb (0.68 + Fresnel)', strength: 0.68, fresnel: 0.34, vignette: 0.18, chroma: 0.011 },
  { id: 'crt', label: 'Retro CRT Curvature (0.42)', strength: 0.42, fresnel: 0.06, vignette: 0.26, chroma: 0.006 },
];

export const SHAPE_OPTIONS = [
  { id: 'squircle', label: 'Squircle' },
  { id: 'roundrect', label: 'Rounded' },
  { id: 'circle', label: 'Circle' },
  { id: 'shield', label: 'Shield' },
  { id: 'square', label: 'Square' },
];

export const GRADIENT_PRESETS = [
  { id: 'midnight', label: 'Midnight', bg1: '#152238', bg2: '#060a13' },
  { id: 'crimson', label: 'Crimson', bg1: '#7f1d1d', bg2: '#0c060c' },
  { id: 'obsidian', label: 'Obsidian', bg1: '#1e293b', bg2: '#050811' },
  { id: 'steel', label: 'Carbon', bg1: '#334155', bg2: '#0f172a' },
  { id: 'transparent', label: 'Transparent', bg1: 'transparent', bg2: 'transparent' },
];

export const DEFAULT_ICON_CONFIG = {
  shape: 'squircle',
  cornerRadius: 22.5,
  appleAutoSharpen: true,
  fisheye: 'none',
  scale: 1,
  panX: 0,
  panY: 0,
  inset: 0,
  gradientEnabled: true,
  gradientPreset: 'midnight',
  bg1: '#152238',
  bg2: '#060a13',
  glow: false,
  glowIntensity: 45,
  glowColor: '#ef4444',
  border: false,
  borderWidth: 22,
  borderColor: '#ef4444',
  shadow: true,
  bevel: true,
  gloss: false,
  badge: false,
  badgeText: '1',
};

/**
 * Computes continuous Apple squircle polygon points for a given size and superellipse exponent.
 * Apple HIG spec uses ~22.5% optical radius with smooth curvature continuity (n ~= 4.6).
 */
export function computeSquirclePoints(size, radiusPct = 22.5, steps = 128) {
  const half = size / 2;
  const clamped = Math.max(4, Math.min(50, Number(radiusPct) || 22.5));
  // Map 22.5% -> n = 4.6; 50% -> n = 2 (circle); 4% -> n = 12 (sharp square)
  const t = (clamped - 4) / 46;
  const n = Math.max(2, Math.min(12, 2 + Math.pow(1 - t, 1.55) * 10));
  const exp = 2 / n;
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    const theta = (i / steps) * Math.PI * 2;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const x = half + Math.sign(cos) * Math.pow(Math.abs(cos), exp) * half;
    const y = half + Math.sign(sin) * Math.pow(Math.abs(sin), exp) * half;
    pts.push([x, y]);
  }
  return pts;
}

export function traceIconPath(ctx, size, { shape = 'squircle', cornerRadius = 22.5, appleAutoSharpen = true } = {}) {
  ctx.beginPath();
  if (shape === 'square') {
    ctx.rect(0, 0, size, size);
    return;
  }
  if (shape === 'circle') {
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    return;
  }
  if (shape === 'shield') {
    const pad = size * 0.04;
    ctx.moveTo(size / 2, pad);
    ctx.lineTo(size - pad, size * 0.18);
    ctx.quadraticCurveTo(size - pad, size * 0.66, size / 2, size - pad);
    ctx.quadraticCurveTo(pad, size * 0.66, pad, size * 0.18);
    ctx.closePath();
    return;
  }
  if (shape === 'squircle' || (shape === 'roundrect' && appleAutoSharpen)) {
    const effectiveRadius = appleAutoSharpen ? 22.5 : cornerRadius;
    const pts = computeSquirclePoints(size, effectiveRadius, 128);
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    return;
  }
  // Standard rounded rectangle
  const r = Math.max(0, Math.min(size / 2, (cornerRadius / 100) * size));
  ctx.roundRect(0, 0, size, size, r);
}

/**
 * Pure optical coordinate warp matching FisheyeLensOrb's spherical barrel projection.
 */
export function warpFisheyeCoord(nx, ny, strength) {
  if (!strength || strength <= 0) return [nx, ny];
  const r = Math.hypot(nx, ny);
  if (r <= 0.0001) return [nx, ny];
  const clampedR = Math.min(r, 1.35);
  const denom = Math.max(clampedR * Math.tan(strength), 0.0001);
  const k = Math.tan(clampedR * strength * 0.86) / denom;
  return [nx * k, ny * k];
}

/**
 * Applies the selected Fisheye Lens optical preset onto a canvas and returns a new canvas.
 */
export function applyFisheyeLens(sourceCanvas, presetId) {
  const preset = FISHEYE_PRESETS.find((p) => p.id === presetId);
  if (!preset || preset.id === 'none' || !sourceCanvas) return sourceCanvas;

  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const outCtx = out.getContext('2d');
  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!outCtx || !srcCtx) return sourceCanvas;

  const srcImg = srcCtx.getImageData(0, 0, w, h);
  const dstImg = outCtx.createImageData(w, h);
  const src = srcImg.data;
  const dst = dstImg.data;

  const cx = w / 2;
  const cy = h / 2;
  const invRx = 1 / cx;
  const invRy = 1 / cy;
  const maxX = w - 1;
  const maxY = h - 1;

  const sampleChannel = (sx, sy, ch) => {
    const x0 = Math.max(0, Math.min(maxX, Math.floor(sx)));
    const y0 = Math.max(0, Math.min(maxY, Math.floor(sy)));
    const x1 = Math.min(maxX, x0 + 1);
    const y1 = Math.min(maxY, y0 + 1);
    const fx = sx - x0;
    const fy = sy - y0;
    const i00 = (y0 * w + x0) * 4 + ch;
    const i10 = (y0 * w + x1) * 4 + ch;
    const i01 = (y1 * w + x0) * 4 + ch;
    const i11 = (y1 * w + x1) * 4 + ch;
    const top = src[i00] + (src[i10] - src[i00]) * fx;
    const bot = src[i01] + (src[i11] - src[i01]) * fx;
    return top + (bot - top) * fy;
  };

  for (let y = 0; y < h; y += 1) {
    const ny = (y - cy) * invRy;
    for (let x = 0; x < w; x += 1) {
      const nx = (x - cx) * invRx;
      const r = Math.hypot(nx, ny);
      const [wx, wy] = warpFisheyeCoord(nx, ny, preset.strength);

      const sx = (wx + 1) * cx;
      const sy = (wy + 1) * cy;

      const idx = (y * w + x) * 4;
      let rr;
      let gg;
      let bb;
      const aa = sampleChannel(sx, sy, 3);

      if (preset.chroma > 0 && r > 0.32) {
        const edge = Math.min(1, (r - 0.32) / 0.72) * preset.chroma * cx;
        rr = sampleChannel(sx + nx * edge, sy + ny * edge, 0);
        gg = sampleChannel(sx, sy, 1);
        bb = sampleChannel(sx - nx * edge, sy - ny * edge, 2);
      } else {
        rr = sampleChannel(sx, sy, 0);
        gg = sampleChannel(sx, sy, 1);
        bb = sampleChannel(sx, sy, 2);
      }

      // Subtle rim vignette & optical glass Fresnel sheen
      if (r > 0.55) {
        const rim = Math.min(1, (r - 0.55) / 0.55);
        const shade = 1 - rim * rim * preset.vignette;
        rr *= shade;
        gg *= shade;
        bb *= shade;
        if (preset.fresnel > 0) {
          const sheen = Math.pow(rim, 2.6) * preset.fresnel * 255;
          rr = Math.min(255, rr + sheen * 0.72);
          gg = Math.min(255, gg + sheen * 0.78);
          bb = Math.min(255, bb + sheen * 0.94);
        }
      }

      dst[idx] = Math.max(0, Math.min(255, rr));
      dst[idx + 1] = Math.max(0, Math.min(255, gg));
      dst[idx + 2] = Math.max(0, Math.min(255, bb));
      dst[idx + 3] = Math.max(0, Math.min(255, aa));
    }
  }

  outCtx.putImageData(dstImg, 0, 0);

  // Subtle curved lens highlight for Crystal Orb / Classic Fisheye
  if (preset.fresnel >= 0.14) {
    const spec = outCtx.createRadialGradient(w * 0.32, h * 0.24, w * 0.02, w * 0.36, h * 0.28, w * 0.42);
    spec.addColorStop(0, `rgba(255,255,255,${(preset.fresnel * 0.75).toFixed(2)})`);
    spec.addColorStop(0.5, `rgba(255,255,255,${(preset.fresnel * 0.16).toFixed(2)})`);
    spec.addColorStop(1, 'rgba(255,255,255,0)');
    outCtx.fillStyle = spec;
    outCtx.fillRect(0, 0, w, h);
  }

  return out;
}

function hexToRgbTuple(hex = '#ef4444') {
  const clean = String(hex || '').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return [239, 68, 68];
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

/**
 * Renders the complete styled icon onto targetCanvas (e.g. 512px live preview or 1024px export).
 */
export function renderStyledIcon(targetCanvas, sourceCanvas, config, { includeMarginShadow = false } = {}) {
  const size = targetCanvas.width;
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, size, size);

  const pad = includeMarginShadow && config.shadow ? Math.round(size * 0.06) : 0;
  const iconSize = size - pad * 2;
  const [gr, gg, gb] = hexToRgbTuple(config.glowColor || '#ef4444');

  // Build unclipped square artwork buffer first so fisheye operates on the full composition
  const work = document.createElement('canvas');
  work.width = iconSize;
  work.height = iconSize;
  const wctx = work.getContext('2d');
  if (!wctx) return;

  // 1. Background / Gradient
  const isTransparent = !config.gradientEnabled || config.gradientPreset === 'transparent';
  if (!isTransparent) {
    const g = wctx.createLinearGradient(0, 0, iconSize, iconSize);
    g.addColorStop(0, config.bg1 || '#152238');
    g.addColorStop(1, config.bg2 || '#060a13');
    wctx.fillStyle = g;
    wctx.fillRect(0, 0, iconSize, iconSize);
  }

  // 2. Ambient Glow behind artwork (uses user's chosen glowColor)
  if (config.glow) {
    const alpha = Math.max(0.12, Math.min(0.85, (config.glowIntensity || 45) / 100));
    const glowGrad = wctx.createRadialGradient(
      iconSize / 2,
      iconSize / 2,
      iconSize * 0.05,
      iconSize / 2,
      iconSize / 2,
      iconSize * 0.56
    );
    glowGrad.addColorStop(0, `rgba(${gr}, ${gg}, ${gb}, ${(alpha * 0.72).toFixed(2)})`);
    glowGrad.addColorStop(0.55, `rgba(${gr}, ${gg}, ${gb}, ${(alpha * 0.28).toFixed(2)})`);
    glowGrad.addColorStop(1, `rgba(${gr}, ${gg}, ${gb}, 0)`);
    wctx.fillStyle = glowGrad;
    wctx.fillRect(0, 0, iconSize, iconSize);
  }

  // 3. Draw source artwork with interactive scale, pan, and inset
  if (sourceCanvas) {
    const insetPx = ((config.inset || 0) / 100) * iconSize * 0.45;
    const avail = Math.max(8, iconSize - insetPx * 2);
    const sw = sourceCanvas.width || iconSize;
    const sh = sourceCanvas.height || iconSize;
    const zoom = Math.max(0.4, Math.min(2.2, Number(config.scale) || 1));
    const baseScale = Math.max(avail / sw, avail / sh);
    const scale = baseScale * zoom;
    const dw = sw * scale;
    const dh = sh * scale;
    const panOffsetX = ((Number(config.panX) || 0) / 100) * iconSize;
    const panOffsetY = ((Number(config.panY) || 0) / 100) * iconSize;
    const dx = (iconSize - dw) / 2 + panOffsetX;
    const dy = (iconSize - dh) / 2 + panOffsetY;
    wctx.save();
    wctx.imageSmoothingEnabled = true;
    wctx.imageSmoothingQuality = 'high';
    if (config.shadow && !includeMarginShadow) {
      wctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
      wctx.shadowBlur = iconSize * 0.05;
      wctx.shadowOffsetY = iconSize * 0.025;
    }
    wctx.drawImage(sourceCanvas, dx, dy, dw, dh);
    wctx.restore();
  }

  // 4. Fisheye Lens optical effect
  const opticalCanvas = config.fisheye && config.fisheye !== 'none'
    ? applyFisheyeLens(work, config.fisheye)
    : work;

  // 5. Composite into target with optional drop shadow + shape mask
  ctx.save();
  ctx.translate(pad, pad);

  if (includeMarginShadow && config.shadow && !isTransparent) {
    ctx.save();
    ctx.shadowColor = config.glow ? `rgba(${gr}, ${gg}, ${gb}, 0.48)` : 'rgba(0, 0, 0, 0.65)';
    ctx.shadowBlur = size * 0.055;
    ctx.shadowOffsetY = size * 0.025;
    traceIconPath(ctx, iconSize, config);
    ctx.fillStyle = '#060a13';
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  traceIconPath(ctx, iconSize, config);
  ctx.clip();

  if (includeMarginShadow && config.shadow && isTransparent) {
    ctx.save();
    ctx.shadowColor = config.glow ? `rgba(${gr}, ${gg}, ${gb}, 0.52)` : 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = size * 0.045;
    ctx.shadowOffsetY = size * 0.02;
    ctx.drawImage(opticalCanvas, 0, 0, iconSize, iconSize);
    ctx.restore();
  } else {
    ctx.drawImage(opticalCanvas, 0, 0, iconSize, iconSize);
  }

  // 6. Optional 3D Bevel rim (skipped on transparent cutouts so removed background stays pure alpha)
  if (config.bevel && !isTransparent) {
    const bevelTop = ctx.createLinearGradient(0, 0, 0, iconSize * 0.42);
    bevelTop.addColorStop(0, 'rgba(255,255,255,0.22)');
    bevelTop.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = bevelTop;
    ctx.fillRect(0, 0, iconSize, iconSize * 0.42);

    const bevelBot = ctx.createLinearGradient(0, iconSize * 0.68, 0, iconSize);
    bevelBot.addColorStop(0, 'rgba(0,0,0,0)');
    bevelBot.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = bevelBot;
    ctx.fillRect(0, iconSize * 0.68, iconSize, iconSize * 0.32);

    traceIconPath(ctx, iconSize, config);
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = Math.max(2, iconSize * 0.012);
    ctx.stroke();
  }

  // 7. Optional Apple Specular Gloss
  if (config.gloss) {
    const gloss = ctx.createLinearGradient(0, 0, 0, iconSize * 0.56);
    gloss.addColorStop(0, 'rgba(255,255,255,0.42)');
    gloss.addColorStop(0.55, 'rgba(255,255,255,0.12)');
    gloss.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gloss;
    ctx.beginPath();
    ctx.ellipse(iconSize / 2, iconSize * 0.04, iconSize * 0.84, iconSize * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 8. Optional Inner/Outer Rim Glow (uses user's chosen glowColor)
  if (config.glow) {
    traceIconPath(ctx, iconSize, config);
    ctx.strokeStyle = `rgba(${gr}, ${gg}, ${gb}, 0.78)`;
    ctx.lineWidth = Math.max(3, iconSize * 0.024);
    ctx.shadowColor = config.glowColor || '#ef4444';
    ctx.shadowBlur = iconSize * 0.06;
    ctx.stroke();
  }

  // 9. Optional Border / Frame Stroke
  if (config.border) {
    traceIconPath(ctx, iconSize, config);
    ctx.strokeStyle = config.borderColor || '#ef4444';
    ctx.lineWidth = ((config.borderWidth || 20) / 1024) * iconSize * 2;
    ctx.stroke();
  }

  ctx.restore(); // end clip

  // 10. Optional Notification Badge
  if (config.badge && String(config.badgeText || '').trim()) {
    const label = String(config.badgeText).trim().slice(0, 4);
    const br = iconSize * 0.135;
    const bx = iconSize - br * 1.05;
    const by = br * 1.05;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = iconSize * 0.03;
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(2, iconSize * 0.014);
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(br * 1.08)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx, by + iconSize * 0.006);
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Renders an artwork source inside the circular optical Fisheye Lens Orb
 * (matching /merch-studio's FisheyeLensOrb spherical glass look + mouse-tilt parallax).
 */
export function renderFisheyeOrb(targetCanvas, sourceCanvas, tiltX = 0, tiltY = 0) {
  const size = targetCanvas.width;
  const ctx = targetCanvas.getContext('2d');
  if (!ctx || !sourceCanvas) return;

  const prep = document.createElement('canvas');
  prep.width = size;
  prep.height = size;
  const pctx = prep.getContext('2d');
  if (!pctx) return;

  pctx.fillStyle = '#060a13';
  pctx.fillRect(0, 0, size, size);
  const pad = size * 0.08;
  const avail = size - pad * 2;
  const ox = tiltX * size * 0.05;
  const oy = tiltY * size * 0.05;
  pctx.drawImage(sourceCanvas, pad + ox, pad + oy, avail, avail);

  const warped = applyFisheyeLens(prep, 'crystal');

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(warped, 0, 0, size, size);
  ctx.restore();
}

/**
 * Renders the raw unstyled source image onto targetCanvas (used when Space toggles preview off).
 */
export function renderRawSource(targetCanvas, sourceCanvas) {
  const size = targetCanvas.width;
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, size, size);
  if (!sourceCanvas) return;
  const pad = Math.round(size * 0.06);
  const box = size - pad * 2;
  const scale = Math.min(box / sourceCanvas.width, box / sourceCanvas.height);
  const dw = sourceCanvas.width * scale;
  const dh = sourceCanvas.height * scale;
  ctx.drawImage(sourceCanvas, (size - dw) / 2, (size - dh) / 2, dw, dh);
}
