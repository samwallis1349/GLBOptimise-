/**
 * Image Loader & Built-In Sample Generator.
 *
 * Handles:
 * - File validation (PNG, JPG, JPEG, WebP)
 * - Full RGBA transparency decoding via Canvas
 * - Large image working-resolution cap (preserves original dimensions in SVG viewBox)
 * - Built-in rich procedural test samples (Shaded Fantasy Knight, Cartoon Mascot, Brand Logo)
 *   so users can try VectorForge immediately even before dropping their own artwork.
 */

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']);
const ALLOWED_EXT_RE = /\.(png|jpe?g|webp|svg)$/i;
const MAX_FILE_BYTES = 40 * 1024 * 1024; // 40 MB
const MAX_WORK_DIM = 960; // fast crisp vectorization cap while preserving full output dimensions

export function validateImageFile(file) {
  if (!file) return 'No file provided.';
  if (file.size > MAX_FILE_BYTES) {
    return `File is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Max size is 40 MB.`;
  }
  const typeOk = file.type && ALLOWED_TYPES.has(file.type.toLowerCase());
  const extOk = file.name && ALLOWED_EXT_RE.test(file.name);
  if (!typeOk && !extOk) {
    return 'Unsupported format. Please upload a PNG, JPG, JPEG, WebP, or SVG image.';
  }
  return null;
}

/**
 * Decode an HTMLImageElement / ImageBitmap into working RGBA buffer + preview data URL.
 */
function rasterizeSourceToImagePayload(source, origW, origH, name, fileSize = 0) {
  const scale = Math.min(1, MAX_WORK_DIM / Math.max(origW, origH));
  const workWidth = Math.max(1, Math.round(origW * scale));
  const workHeight = Math.max(1, Math.round(origH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = workWidth;
  workCanvas.height = workHeight;
  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, workWidth, workHeight);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, workWidth, workHeight);

  const imgData = ctx.getImageData(0, 0, workWidth, workHeight);
  const previewUrl = workCanvas.toDataURL('image/png');

  return {
    name,
    fileSize,
    outputWidth: origW,
    outputHeight: origH,
    workWidth,
    workHeight,
    rgba: new Uint8ClampedArray(imgData.data),
    previewUrl,
  };
}

/**
 * Load a File (PNG, JPG, JPEG, WebP) into a VectorForge image payload.
 */
export async function loadImageFile(file) {
  const err = validateImageFile(file);
  if (err) throw new Error(err);

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file. It may be corrupted.'));
      el.src = objectUrl;
    });

    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;
    if (!origW || !origH) {
      throw new Error('Image has invalid zero dimensions.');
    }

    return rasterizeSourceToImagePayload(img, origW, origH, file.name, file.size);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Load an image from a URL (e.g. built-in Vault fantasy character PNG/WebP or sample).
 */
export async function loadImageUrl(url, name = 'sample-artwork.png') {
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Failed to load sample image: ${url}`));
    el.src = url;
  });
  return rasterizeSourceToImagePayload(
    img,
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
    name,
    0,
  );
}

/**
 * Generate rich procedural sample artwork on an offscreen canvas (100% local, zero network needed).
 * Types: 'fantasy-knight' | 'cartoon-fox' | 'brand-logo'
 */
export function createBuiltInSample(kind = 'fantasy-knight') {
  const w = 640;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, w, h);

  if (kind === 'brand-logo') {
    // Crisp geometric crest logo on transparent background
    ctx.save();
    // Outer hexagon
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      const x = 320 + Math.cos(a) * 230;
      const y = 320 + Math.sin(a) * 230;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = '#1C222B';
    ctx.fill();
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#F59E0B';
    ctx.stroke();

    // Inner anvil / V-bolt mark
    ctx.beginPath();
    ctx.moveTo(195, 220);
    ctx.lineTo(270, 220);
    ctx.lineTo(320, 355);
    ctx.lineTo(370, 220);
    ctx.lineTo(445, 220);
    ctx.lineTo(348, 455);
    ctx.lineTo(292, 455);
    ctx.closePath();
    ctx.fillStyle = '#F59E0B';
    ctx.fill();

    // Accent diamond cut
    ctx.beginPath();
    ctx.moveTo(320, 150);
    ctx.lineTo(352, 195);
    ctx.lineTo(320, 240);
    ctx.lineTo(288, 195);
    ctx.closePath();
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();
    ctx.restore();
    return rasterizeSourceToImagePayload(canvas, w, h, 'vectorforge-crest-logo.png', 0);
  }

  if (kind === 'cartoon-fox') {
    // Bold cel-shaded cartoon character with transparency & ink outlines
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Ears
    const drawEar = (flip) => {
      ctx.save();
      ctx.translate(320, 250);
      ctx.scale(flip, 1);
      ctx.beginPath();
      ctx.moveTo(48, -60);
      ctx.quadraticCurveTo(135, -185, 165, -175);
      ctx.quadraticCurveTo(178, -80, 118, 12);
      ctx.closePath();
      ctx.fillStyle = '#E86A24';
      ctx.fill();
      ctx.lineWidth = 14;
      ctx.strokeStyle = '#181412';
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(78, -60);
      ctx.quadraticCurveTo(128, -135, 140, -132);
      ctx.quadraticCurveTo(142, -72, 108, -16);
      ctx.closePath();
      ctx.fillStyle = '#FCE7C8';
      ctx.fill();
      ctx.restore();
    };
    drawEar(1);
    drawEar(-1);

    // Head base
    ctx.beginPath();
    ctx.moveTo(150, 270);
    ctx.quadraticCurveTo(155, 140, 320, 145);
    ctx.quadraticCurveTo(485, 140, 490, 270);
    ctx.quadraticCurveTo(510, 390, 320, 465);
    ctx.quadraticCurveTo(130, 390, 150, 270);
    ctx.closePath();
    ctx.fillStyle = '#E86A24';
    ctx.fill();

    // Cheeks / muzzle cream fur
    ctx.beginPath();
    ctx.moveTo(152, 295);
    ctx.quadraticCurveTo(240, 315, 320, 355);
    ctx.quadraticCurveTo(400, 315, 488, 295);
    ctx.quadraticCurveTo(492, 395, 320, 465);
    ctx.quadraticCurveTo(148, 395, 152, 295);
    ctx.closePath();
    ctx.fillStyle = '#FFF3DF';
    ctx.fill();

    // Head outline
    ctx.beginPath();
    ctx.moveTo(150, 270);
    ctx.quadraticCurveTo(155, 140, 320, 145);
    ctx.quadraticCurveTo(485, 140, 490, 270);
    ctx.quadraticCurveTo(510, 390, 320, 465);
    ctx.quadraticCurveTo(130, 390, 150, 270);
    ctx.closePath();
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#181412';
    ctx.stroke();

    // Eyes
    for (const ex of [248, 392]) {
      ctx.beginPath();
      ctx.ellipse(ex, 285, 24, 30, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#181412';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex - 7, 274, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
    }

    // Nose
    ctx.beginPath();
    ctx.ellipse(320, 372, 30, 20, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#181412';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(312, 366, 9, 5, -0.2, 0, Math.PI * 2);
    ctx.fillStyle = '#94A3B8';
    ctx.fill();

    // Scarf
    ctx.beginPath();
    ctx.roundRect(200, 448, 240, 68, 26);
    ctx.fillStyle = '#2563EB';
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#181412';
    ctx.stroke();

    ctx.restore();
    return rasterizeSourceToImagePayload(canvas, w, h, 'cartoon-fox-mascot.png', 0);
  }

  // Default: Shaded Fantasy Knight character with gradients, metallic highlights, cape & outlines
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Flowing crimson cape with shading gradient
  const capeGrad = ctx.createLinearGradient(140, 260, 490, 580);
  capeGrad.addColorStop(0, '#991B1B');
  capeGrad.addColorStop(0.5, '#DC2626');
  capeGrad.addColorStop(1, '#450A0A');
  ctx.beginPath();
  ctx.moveTo(210, 265);
  ctx.quadraticCurveTo(115, 390, 125, 575);
  ctx.quadraticCurveTo(320, 610, 515, 575);
  ctx.quadraticCurveTo(525, 390, 430, 265);
  ctx.closePath();
  ctx.fillStyle = capeGrad;
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#141216';
  ctx.stroke();

  // Armored shoulders (pauldrons) with steel gradient
  const drawPauldron = (cx, dir) => {
    const g = ctx.createRadialGradient(cx - dir * 18, 278, 12, cx, 310, 95);
    g.addColorStop(0, '#E2E8F0');
    g.addColorStop(0.45, '#64748B');
    g.addColorStop(1, '#1E293B');
    ctx.beginPath();
    ctx.ellipse(cx, 315, 86, 62, dir * 0.25, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#141216';
    ctx.stroke();

    // Gold trim band
    ctx.beginPath();
    ctx.arc(cx, 315, 56, dir > 0 ? -0.4 : Math.PI - 1.2, dir > 0 ? 1.2 : Math.PI + 0.4);
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#F59E0B';
    ctx.stroke();
  };
  drawPauldron(195, -1);
  drawPauldron(445, 1);

  // Breastplate torso
  const chestGrad = ctx.createLinearGradient(210, 270, 430, 520);
  chestGrad.addColorStop(0, '#CBD5E1');
  chestGrad.addColorStop(0.42, '#64748B');
  chestGrad.addColorStop(1, '#1E293B');
  ctx.beginPath();
  ctx.moveTo(215, 290);
  ctx.lineTo(425, 290);
  ctx.lineTo(395, 535);
  ctx.lineTo(320, 575);
  ctx.lineTo(245, 535);
  ctx.closePath();
  ctx.fillStyle = chestGrad;
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#141216';
  ctx.stroke();

  // Golden chest emblem
  ctx.beginPath();
  ctx.moveTo(320, 330);
  ctx.lineTo(366, 395);
  ctx.lineTo(320, 468);
  ctx.lineTo(274, 395);
  ctx.closePath();
  const goldGrad = ctx.createLinearGradient(274, 330, 366, 468);
  goldGrad.addColorStop(0, '#FEF08A');
  goldGrad.addColorStop(0.5, '#F59E0B');
  goldGrad.addColorStop(1, '#92400E');
  ctx.fillStyle = goldGrad;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#141216';
  ctx.stroke();

  // Helmet plume (crimson)
  ctx.beginPath();
  ctx.moveTo(320, 120);
  ctx.quadraticCurveTo(385, 42, 465, 92);
  ctx.quadraticCurveTo(420, 148, 355, 152);
  ctx.closePath();
  ctx.fillStyle = '#DC2626';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#141216';
  ctx.stroke();

  // Shaded knight helmet
  const helmGrad = ctx.createRadialGradient(288, 170, 18, 320, 210, 130);
  helmGrad.addColorStop(0, '#F8FAFC');
  helmGrad.addColorStop(0.45, '#94A3B8');
  helmGrad.addColorStop(0.85, '#334155');
  helmGrad.addColorStop(1, '#1E293B');
  ctx.beginPath();
  ctx.moveTo(222, 220);
  ctx.quadraticCurveTo(222, 102, 320, 102);
  ctx.quadraticCurveTo(418, 102, 418, 220);
  ctx.lineTo(394, 305);
  ctx.lineTo(320, 335);
  ctx.lineTo(246, 305);
  ctx.closePath();
  ctx.fillStyle = helmGrad;
  ctx.fill();
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#141216';
  ctx.stroke();

  // Dark visor slit + glowing amber eyes
  ctx.beginPath();
  ctx.moveTo(248, 215);
  ctx.lineTo(392, 215);
  ctx.lineTo(378, 250);
  ctx.lineTo(262, 250);
  ctx.closePath();
  ctx.fillStyle = '#0F172A';
  ctx.fill();

  for (const ex of [288, 352]) {
    ctx.beginPath();
    ctx.ellipse(ex, 232, 16, 7, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#FBBF24';
    ctx.fill();
  }

  // Helmet gold crest ridge
  ctx.beginPath();
  ctx.moveTo(312, 104);
  ctx.lineTo(328, 104);
  ctx.lineTo(326, 214);
  ctx.lineTo(314, 214);
  ctx.closePath();
  ctx.fillStyle = '#F59E0B';
  ctx.fill();

  ctx.restore();
  return rasterizeSourceToImagePayload(canvas, w, h, 'fantasy-knight-character.png', 0);
}

