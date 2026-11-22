import { ColorSwatch, DesignAsset, PlacementConfig, ProductSpec } from '../types';

const RENDER_SIZE = 720;

interface CachedBaseProduct {
  width: number;
  height: number;
  /** Original RGBA pixels */
  rgba: Uint8ClampedArray;
  /** Foreground silhouette alpha 0..255 (0 = background removed, 255 = product) */
  alphaMask: Uint8ClampedArray;
  /** Precomputed neutral luminance 0..255 */
  luminance: Uint8ClampedArray;
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();
const baseProductCache = new Map<string, Promise<CachedBaseProduct>>();
const tintedBaseCache = new Map<string, HTMLCanvasElement>();
const artworkCanvasCache = new Map<string, Promise<HTMLCanvasElement>>();

function loadImage(src: string): Promise<HTMLImageElement> {
  const existing = imageCache.get(src);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });

  imageCache.set(src, promise);
  return promise;
}

function isInsideRoundedRect(
  nx: number,
  ny: number,
  rect: { x: number; y: number; w: number; h: number; r: number }
): boolean {
  if (nx < rect.x || nx > rect.x + rect.w || ny < rect.y || ny > rect.y + rect.h) {
    return false;
  }
  const rx = Math.min(rect.r, rect.w / 2);
  const ry = Math.min(rect.r, rect.h / 2);

  const innerLeft = rect.x + rx;
  const innerRight = rect.x + rect.w - rx;
  const innerTop = rect.y + ry;
  const innerBottom = rect.y + rect.h - ry;

  if (nx >= innerLeft && nx <= innerRight) return true;
  if (ny >= innerTop && ny <= innerBottom) return true;

  const cx = nx < innerLeft ? innerLeft : innerRight;
  const cy = ny < innerTop ? innerTop : innerBottom;
  const dx = (nx - cx) / rx;
  const dy = (ny - cy) / ry;
  return dx * dx + dy * dy <= 1;
}

async function getBaseProductData(product: ProductSpec): Promise<CachedBaseProduct> {
  const cached = baseProductCache.get(product.id);
  if (cached) return cached;

  const promise = (async () => {
    const img = await loadImage(product.baseImage);
    const canvas = document.createElement('canvas');
    canvas.width = RENDER_SIZE;
    canvas.height = RENDER_SIZE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, RENDER_SIZE, RENDER_SIZE);
    const { data } = ctx.getImageData(0, 0, RENDER_SIZE, RENDER_SIZE);

    const total = RENDER_SIZE * RENDER_SIZE;
    const luminance = new Uint8ClampedArray(total);
    for (let i = 0; i < total; i++) {
      const o = i * 4;
      luminance[i] = Math.round(0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2]);
    }

    // Flood-fill BFS from perimeter to separate studio backdrop cleanly
    const visited = new Uint8Array(total);
    const isBg = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const isWhiteBg = product.sourceBg === 'white';
    const hardThresh = isWhiteBg ? 236 : product.id === 'mug' ? 38 : 22;

    const matchesBg = (idx: number): boolean => {
      const lum = luminance[idx];
      return isWhiteBg ? lum >= hardThresh : lum <= hardThresh;
    };

    const enqueue = (idx: number) => {
      if (!visited[idx] && matchesBg(idx)) {
        visited[idx] = 1;
        isBg[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < RENDER_SIZE; x++) {
      enqueue(x);
      enqueue((RENDER_SIZE - 1) * RENDER_SIZE + x);
    }
    for (let y = 0; y < RENDER_SIZE; y++) {
      enqueue(y * RENDER_SIZE);
      enqueue(y * RENDER_SIZE + (RENDER_SIZE - 1));
    }

    while (head < tail) {
      const curr = queue[head++];
      const x = curr % RENDER_SIZE;
      const y = (curr - x) / RENDER_SIZE;

      if (x > 0) enqueue(curr - 1);
      if (x < RENDER_SIZE - 1) enqueue(curr + 1);
      if (y > 0) enqueue(curr - RENDER_SIZE);
      if (y < RENDER_SIZE - 1) enqueue(curr + RENDER_SIZE);
    }

    // Compute smooth feathered alpha mask around foreground boundaries
    const alphaMask = new Uint8ClampedArray(total);
    for (let i = 0; i < total; i++) {
      alphaMask[i] = isBg[i] ? 0 : 255;
    }

    // Two subtle softening passes on boundary pixels to eliminate jagged halos
    const smoothed = new Uint8ClampedArray(alphaMask);
    for (let y = 1; y < RENDER_SIZE - 1; y++) {
      const row = y * RENDER_SIZE;
      for (let x = 1; x < RENDER_SIZE - 1; x++) {
        const idx = row + x;
        if (alphaMask[idx] === 255) {
          let bgNeighbors = 0;
          if (isBg[idx - 1]) bgNeighbors++;
          if (isBg[idx + 1]) bgNeighbors++;
          if (isBg[idx - RENDER_SIZE]) bgNeighbors++;
          if (isBg[idx + RENDER_SIZE]) bgNeighbors++;
          if (bgNeighbors > 0) {
            const lum = luminance[idx];
            if (isWhiteBg) {
              // Suppress bright fringe pixels on white-bg hoodie
              const edgeFactor = Math.max(0, Math.min(1, (245 - lum) / 55));
              smoothed[idx] = Math.round(edgeFactor * (255 - bgNeighbors * 32));
            } else {
              smoothed[idx] = Math.max(40, 255 - bgNeighbors * 42);
            }
          }
        }
      }
    }

    return {
      width: RENDER_SIZE,
      height: RENDER_SIZE,
      rgba: data,
      alphaMask: smoothed,
      luminance,
    };
  })();

  baseProductCache.set(product.id, promise);
  return promise;
}

function getTintedBaseCanvas(
  product: ProductSpec,
  base: CachedBaseProduct,
  swatch: ColorSwatch
): HTMLCanvasElement {
  const key = `${product.id}_${swatch.id}`;
  const existing = tintedBaseCache.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = base.width;
  canvas.height = base.height;
  const ctx = canvas.getContext('2d')!;
  const out = ctx.createImageData(base.width, base.height);
  const dst = out.data;

  const [tr, tg, tb] = swatch.tintRgb;
  const boost = swatch.luminanceBoost;
  const contrast = swatch.contrast;
  const cam = product.cameraMask;

  // Neutral grey reference midpoint of the generated light-grey studio blanks (~182)
  const refMid = product.id === 'mug' ? 168 : product.id === 'hoodie' ? 175 : 184;

  for (let y = 0; y < base.height; y++) {
    const ny = y / base.height;
    const row = y * base.width;
    for (let x = 0; x < base.width; x++) {
      const idx = row + x;
      const o = idx * 4;
      const alpha = base.alphaMask[idx];

      if (alpha === 0) {
        dst[o + 3] = 0;
        continue;
      }

      // Preserve phone camera lens array untinted
      if (cam && isInsideRoundedRect(x / base.width, ny, cam)) {
        dst[o] = base.rgba[o];
        dst[o + 1] = base.rgba[o + 1];
        dst[o + 2] = base.rgba[o + 2];
        dst[o + 3] = alpha;
        continue;
      }

      const rawLum = base.luminance[idx];
      let norm = rawLum / refMid;
      // Apply gentle S-curve contrast around midtones so folds & weave pop realistically
      norm = 0.5 + (norm - 0.5) * contrast;
      norm = Math.max(0.06, Math.min(1.38, norm * boost));

      // Subtle specular highlight preservation on bright rim pixels
      const spec = rawLum > 205 ? ((rawLum - 205) / 50) * 28 : 0;

      dst[o] = Math.min(255, Math.round(tr * norm + spec));
      dst[o + 1] = Math.min(255, Math.round(tg * norm + spec));
      dst[o + 2] = Math.min(255, Math.round(tb * norm + spec));
      dst[o + 3] = alpha;
    }
  }

  ctx.putImageData(out, 0, 0);
  tintedBaseCache.set(key, canvas);
  return canvas;
}

function padToCenteredSquare(source: HTMLCanvasElement): HTMLCanvasElement {
  if (source.width === source.height) return source;
  const side = Math.max(source.width, source.height);
  const square = document.createElement('canvas');
  square.width = side;
  square.height = side;
  const sctx = square.getContext('2d')!;
  const offsetX = Math.round((side - source.width) / 2);
  const offsetY = Math.round((side - source.height) / 2);
  sctx.drawImage(source, offsetX, offsetY);
  return square;
}

async function getProcessedArtwork(
  design: DesignAsset,
  cutout: boolean
): Promise<HTMLCanvasElement> {
  const key = `${design.id}_${cutout ? 'cutout' : 'framed'}`;
  const existing = artworkCanvasCache.get(key);
  if (existing) return existing;

  const promise = (async () => {
    const img = await loadImage(design.src);
    const maxDim = 540;
    const ratio = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const w = Math.max(1, Math.round((img.width || maxDim) * ratio));
    const h = Math.max(1, Math.round((img.height || maxDim) * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, w, h);

    if (!cutout) return padToCenteredSquare(canvas);

    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;

    // Sample the 4 corners — if already transparent PNG, preserve native alpha!
    const corners = [
      0,
      (w - 1) * 4,
      (h - 1) * w * 4,
      ((h - 1) * w + (w - 1)) * 4,
    ];
    let transparentCorners = 0;
    let avgR = 0;
    let avgG = 0;
    let avgB = 0;

    for (const c of corners) {
      if (data[c + 3] < 200) {
        transparentCorners++;
      } else {
        avgR += data[c];
        avgG += data[c + 1];
        avgB += data[c + 2];
      }
    }

    if (transparentCorners >= 2) {
      return padToCenteredSquare(canvas);
    }

    const solidCount = 4 - transparentCorners;
    avgR /= solidCount;
    avgG /= solidCount;
    avgB /= solidCount;

    const total = w * h;
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const colorDist = (idx: number): number => {
      const o = idx * 4;
      const dr = data[o] - avgR;
      const dg = data[o + 1] - avgG;
      const db = data[o + 2] - avgB;
      return Math.sqrt(dr * dr + dg * dg + db * db);
    };

    const seed = (idx: number) => {
      if (!visited[idx] && colorDist(idx) < 42) {
        visited[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < w; x++) {
      seed(x);
      seed((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      seed(y * w);
      seed(y * w + (w - 1));
    }

    while (head < tail) {
      const curr = queue[head++];
      const x = curr % w;
      const y = (curr - x) / w;

      if (x > 0) seed(curr - 1);
      if (x < w - 1) seed(curr + 1);
      if (y > 0) seed(curr - w);
      if (y < h - 1) seed(curr + w);
    }

    // Knock out edge-connected background + softly feather 1px perimeter
    for (let i = 0; i < total; i++) {
      if (visited[i]) {
        const d = colorDist(i);
        if (d < 28) {
          data[i * 4 + 3] = 0;
        } else {
          const factor = (d - 28) / 14;
          data[i * 4 + 3] = Math.round(data[i * 4 + 3] * factor * 0.45);
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return padToCenteredSquare(canvas);
  })();

  artworkCanvasCache.set(key, promise);
  return promise;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export async function renderMockupToCanvas(
  targetCanvas: HTMLCanvasElement,
  product: ProductSpec,
  design: DesignAsset,
  swatch: ColorSwatch,
  placement: PlacementConfig
): Promise<void> {
  const [baseData, artCanvas] = await Promise.all([
    getBaseProductData(product),
    getProcessedArtwork(design, placement.cutout),
  ]);

  const tintedBase = getTintedBaseCanvas(product, baseData, swatch);

  if (targetCanvas.width !== RENDER_SIZE || targetCanvas.height !== RENDER_SIZE) {
    targetCanvas.width = RENDER_SIZE;
    targetCanvas.height = RENDER_SIZE;
  }

  const ctx = targetCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, RENDER_SIZE, RENDER_SIZE);

  // 1. Volumetric dual-tone cinematic backlight halo directly behind the product
  ctx.save();
  const warmHalo = ctx.createRadialGradient(
    RENDER_SIZE * 0.34,
    RENDER_SIZE * 0.36,
    RENDER_SIZE * 0.04,
    RENDER_SIZE * 0.38,
    RENDER_SIZE * 0.42,
    RENDER_SIZE * 0.48
  );
  warmHalo.addColorStop(0, 'rgba(255, 118, 42, 0.42)');
  warmHalo.addColorStop(0.45, 'rgba(220, 68, 22, 0.16)');
  warmHalo.addColorStop(1, 'rgba(220, 68, 22, 0)');
  ctx.fillStyle = warmHalo;
  ctx.fillRect(0, 0, RENDER_SIZE, RENDER_SIZE);

  const coolHalo = ctx.createRadialGradient(
    RENDER_SIZE * 0.72,
    RENDER_SIZE * 0.66,
    RENDER_SIZE * 0.04,
    RENDER_SIZE * 0.7,
    RENDER_SIZE * 0.64,
    RENDER_SIZE * 0.44
  );
  coolHalo.addColorStop(0, 'rgba(34, 211, 238, 0.28)');
  coolHalo.addColorStop(0.5, 'rgba(20, 184, 166, 0.1)');
  coolHalo.addColorStop(1, 'rgba(20, 184, 166, 0)');
  ctx.fillStyle = coolHalo;
  ctx.fillRect(0, 0, RENDER_SIZE, RENDER_SIZE);
  ctx.restore();

  // 2. Soft studio drop shadow + directional warm/cool rim silhouette glows beneath product
  ctx.save();
  ctx.shadowColor = 'rgba(255, 114, 38, 0.34)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetX = -6;
  ctx.shadowOffsetY = -6;
  ctx.drawImage(tintedBase, 0, 0, RENDER_SIZE, RENDER_SIZE);
  ctx.restore();

  ctx.save();
  ctx.shadowColor = 'rgba(34, 211, 238, 0.24)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetX = 6;
  ctx.shadowOffsetY = 4;
  ctx.drawImage(tintedBase, 0, 0, RENDER_SIZE, RENDER_SIZE);
  ctx.restore();

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 18;
  ctx.drawImage(tintedBase, 0, 0, RENDER_SIZE, RENDER_SIZE);
  ctx.restore();

  // 3. Directional Cinematic Rim Light Pass clipped cleanly inside the product silhouette
  const rimLayer = document.createElement('canvas');
  rimLayer.width = RENDER_SIZE;
  rimLayer.height = RENDER_SIZE;
  const rctx = rimLayer.getContext('2d')!;
  rctx.drawImage(tintedBase, 0, 0, RENDER_SIZE, RENDER_SIZE);
  rctx.globalCompositeOperation = 'source-atop';

  // Molten amber-orange left/top shoulder key light fade
  const leftRim = rctx.createLinearGradient(
    RENDER_SIZE * 0.14,
    RENDER_SIZE * 0.14,
    RENDER_SIZE * 0.56,
    RENDER_SIZE * 0.52
  );
  leftRim.addColorStop(0, 'rgba(255, 162, 82, 0.44)');
  leftRim.addColorStop(0.28, 'rgba(255, 102, 34, 0.16)');
  leftRim.addColorStop(0.65, 'rgba(255, 102, 34, 0)');
  rctx.fillStyle = leftRim;
  rctx.fillRect(0, 0, RENDER_SIZE, RENDER_SIZE);

  // Electric cyan-teal right sleeve/edge rim fade
  const rightRim = rctx.createLinearGradient(
    RENDER_SIZE * 0.88,
    RENDER_SIZE * 0.45,
    RENDER_SIZE * 0.52,
    RENDER_SIZE * 0.55
  );
  rightRim.addColorStop(0, 'rgba(84, 240, 236, 0.34)');
  rightRim.addColorStop(0.32, 'rgba(34, 211, 238, 0.11)');
  rightRim.addColorStop(0.68, 'rgba(34, 211, 238, 0)');
  rctx.fillStyle = rightRim;
  rctx.fillRect(0, 0, RENDER_SIZE, RENDER_SIZE);

  // Blend subtle directional rim sheen onto the product
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.52;
  ctx.drawImage(rimLayer, 0, 0);
  ctx.restore();

  // 4. Compute print zone bounds and artwork aspect ratio
  const zone = product.printZone;
  const maxZoneW = zone.width * RENDER_SIZE;
  const maxZoneH = zone.height * RENDER_SIZE;
  const centerX = (zone.cx + placement.offsetX * zone.width) * RENDER_SIZE;
  const centerY = (zone.cy + placement.offsetY * zone.height) * RENDER_SIZE;

  const artAspect = artCanvas.width / artCanvas.height;
  let drawW = maxZoneW * placement.scale;
  let drawH = drawW / artAspect;
  if (drawH > maxZoneH * placement.scale) {
    drawH = maxZoneH * placement.scale;
    drawW = drawH * artAspect;
  }

  const drawX = centerX - drawW / 2;
  const drawY = centerY - drawH / 2;

  // Clip artwork to the product silhouette so it never bleeds off edges
  const artLayer = document.createElement('canvas');
  artLayer.width = RENDER_SIZE;
  artLayer.height = RENDER_SIZE;
  const actx = artLayer.getContext('2d')!;

  actx.save();
  if (!placement.cutout && zone.borderRadiusRatio) {
    drawRoundedRectPath(
      actx,
      drawX,
      drawY,
      drawW,
      drawH,
      Math.min(drawW, drawH) * zone.borderRadiusRatio
    );
    actx.clip();
  }

  if (zone.cylindrical) {
    // Cylindrical wrap projection for Ceramic Mug
    const slices = Math.max(36, Math.round(drawW / 2));
    const srcStep = artCanvas.width / slices;
    for (let i = 0; i < slices; i++) {
      const t = (i + 0.5) / slices;
      const angle = (t - 0.5) * Math.PI * 0.68;
      const projectedX = centerX + (Math.sin(angle) / Math.sin(Math.PI * 0.34)) * (drawW / 2);
      const nextT = (i + 1.5) / slices;
      const nextAngle = Math.min(Math.PI * 0.34, (nextT - 0.5) * Math.PI * 0.68);
      const nextX = centerX + (Math.sin(nextAngle) / Math.sin(Math.PI * 0.34)) * (drawW / 2);
      const sliceW = Math.max(1.25, nextX - projectedX + 0.6);
      const yCurve = Math.cos(angle) * -4 + 4;

      actx.drawImage(
        artCanvas,
        i * srcStep,
        0,
        srcStep + 0.5,
        artCanvas.height,
        projectedX,
        drawY + yCurve,
        sliceW,
        drawH
      );
    }

    // Add cylindrical ceramic shading & studio specular reflection
    actx.globalCompositeOperation = 'source-atop';
    const cylGrad = actx.createLinearGradient(drawX, 0, drawX + drawW, 0);
    cylGrad.addColorStop(0, 'rgba(0, 0, 0, 0.24)');
    cylGrad.addColorStop(0.18, 'rgba(255, 255, 255, 0.14)');
    cylGrad.addColorStop(0.32, 'rgba(255, 255, 255, 0.02)');
    cylGrad.addColorStop(0.75, 'rgba(0, 0, 0, 0.05)');
    cylGrad.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
    actx.fillStyle = cylGrad;
    actx.fillRect(drawX - 10, drawY - 10, drawW + 20, drawH + 20);
  } else {
    actx.drawImage(artCanvas, drawX, drawY, drawW, drawH);
  }
  actx.restore();

  // Mask artwork strictly to product foreground silhouette
  actx.globalCompositeOperation = 'destination-in';
  actx.drawImage(tintedBase, 0, 0, RENDER_SIZE, RENDER_SIZE);

  // Subtle fabric fold / matte surface integration + subtle vivid artwork pop
  ctx.save();
  ctx.globalAlpha = product.id === 'phonecase' ? 0.98 : 0.96;
  ctx.drawImage(artLayer, 0, 0);

  // Soft multiply pass from neutral product shading so cotton/fleece/twill/canvas folds show through ink
  if (
    product.id === 'tshirt' ||
    product.id === 'hoodie' ||
    product.id === 'cap' ||
    product.id === 'tote'
  ) {
    const shadeLayer = document.createElement('canvas');
    shadeLayer.width = RENDER_SIZE;
    shadeLayer.height = RENDER_SIZE;
    const sctx = shadeLayer.getContext('2d')!;
    sctx.drawImage(artLayer, 0, 0);
    sctx.globalCompositeOperation = 'source-in';
    sctx.filter = 'grayscale(1) contrast(1.22) brightness(1.14)';
    sctx.drawImage(tintedBase, 0, 0, RENDER_SIZE, RENDER_SIZE);

    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.2;
    ctx.drawImage(shadeLayer, 0, 0);
  }
  ctx.restore();
}

const THUMB_SWATCH: ColorSwatch = {
  id: 'thumb-neutral',
  name: 'Studio Neutral',
  hex: '#C6CED8',
  tintRgb: [204, 212, 222],
  luminanceBoost: 1.12,
  contrast: 1.08,
};

export async function renderBlankProductThumb(
  targetCanvas: HTMLCanvasElement,
  product: ProductSpec
): Promise<void> {
  const baseData = await getBaseProductData(product);
  const tintedBase = getTintedBaseCanvas(product, baseData, THUMB_SWATCH);

  const thumbSize = 240;
  if (targetCanvas.width !== thumbSize || targetCanvas.height !== thumbSize) {
    targetCanvas.width = thumbSize;
    targetCanvas.height = thumbSize;
  }

  const ctx = targetCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, thumbSize, thumbSize);
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 6;
  ctx.drawImage(tintedBase, 8, 8, thumbSize - 16, thumbSize - 16);
  ctx.restore();
}

export async function exportArtworkForPod(
  design: DesignAsset,
  cutout: boolean
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  const artCanvas = await getProcessedArtwork(design, cutout);
  const dataUrl = artCanvas.toDataURL('image/png');
  const base64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');
  return {
    dataUrl,
    base64,
    mimeType: 'image/png',
  };
}


