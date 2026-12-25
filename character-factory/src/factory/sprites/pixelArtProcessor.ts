import { GIFEncoder, quantize, applyPalette } from 'gifenc';

export interface RenderedAnimationFrames {
  animation: string;
  direction: string;
  frameWidth: number;
  frameHeight: number;
  frames: string[]; // PNG data URLs with transparency
  spriteSheetDataUrl: string;
  gifBlob: Blob;
  gifDataUrl: string;
  transparentVerified: boolean;
}

/**
 * Quantizes an RGBA pixel buffer to a fixed colour palette with alpha crispness
 * and subtle 1px silhouette dark outline (AssetBench GLB Pixelate engine).
 */
export function pixelateImageData(
  sourceCanvas: HTMLCanvasElement,
  targetSize: number,
  maxColors = 24,
): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = targetSize;
  out.height = targetSize;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return out;

  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, targetSize, targetSize);
  ctx.drawImage(sourceCanvas, 0, 0, targetSize, targetSize);

  const imgData = ctx.getImageData(0, 0, targetSize, targetSize);
  const data = imgData.data;

  // Step 1: Crisp alpha threshold so pixel sprites never have muddy semi-transparent fringes
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 110) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = 0;
    } else {
      data[i + 3] = 255;
    }
  }

  // Step 2: Fixed palette quantization across opaque pixels
  const palette = quantize(data, maxColors, { format: 'rgba4444' });
  const indexed = applyPalette(data, palette, 'rgba4444');

  for (let p = 0; p < indexed.length; p++) {
    const off = p * 4;
    if (data[off + 3] === 0) continue;
    const col = palette[indexed[p]];
    if (col) {
      data[off] = col[0];
      data[off + 1] = col[1];
      data[off + 2] = col[2];
      data[off + 3] = 255;
    }
  }

  // Step 3: Clean 1px dark outline around silhouette edges for authentic pixel-art readability
  const copyAlpha = new Uint8Array(targetSize * targetSize);
  for (let p = 0; p < copyAlpha.length; p++) {
    copyAlpha[p] = data[p * 4 + 3];
  }
  const w = targetSize;
  const h = targetSize;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      if (copyAlpha[idx] === 0) {
        const hasNeighbor =
          copyAlpha[idx - 1] > 0 ||
          copyAlpha[idx + 1] > 0 ||
          copyAlpha[idx - w] > 0 ||
          copyAlpha[idx + w] > 0;
        if (hasNeighbor) {
          const off = idx * 4;
          data[off] = 22;
          data[off + 1] = 19;
          data[off + 2] = 18;
          data[off + 3] = 255;
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return out;
}

export function assembleSpriteSheet(frames: HTMLCanvasElement[]): string {
  if (frames.length === 0) return '';
  const w = frames[0].width;
  const h = frames[0].height;
  const sheet = document.createElement('canvas');
  sheet.width = w * frames.length;
  sheet.height = h;
  const ctx = sheet.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, sheet.width, sheet.height);
    frames.forEach((f, idx) => {
      ctx.drawImage(f, idx * w, 0);
    });
  }
  return sheet.toDataURL('image/png');
}

export function encodeCanvasesToGif(frames: HTMLCanvasElement[], delayMs = 110): { blob: Blob; dataUrl: string } {
  const gif = GIFEncoder();
  const w = frames[0]?.width || 64;
  const h = frames[0]?.height || 64;

  for (const frameCanvas of frames) {
    const ctx = frameCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) continue;
    const rgba = ctx.getImageData(0, 0, w, h).data;

    // Reserve index 0 as transparent key by compositing a clean palette
    const palette = quantize(rgba, 64, { format: 'rgba4444', oneBitAlpha: true });
    let transparentIndex = palette.findIndex((c) => (c[3] ?? 255) < 128);
    if (transparentIndex === -1) {
      palette.push([0, 0, 0, 0]);
      transparentIndex = palette.length - 1;
    }

    const index = applyPalette(rgba, palette, 'rgba4444');
    // Force truly transparent pixels to transparentIndex
    for (let i = 0; i < index.length; i++) {
      if (rgba[i * 4 + 3] < 80) {
        index[i] = transparentIndex;
      }
    }

    gif.writeFrame(index, w, h, {
      palette,
      delay: delayMs,
      transparent: true,
      transparentIndex,
      dispose: 2,
    });
  }

  gif.finish();
  const bytes = gif.bytes();
  const safeBytes = new Uint8Array(bytes.byteLength);
  safeBytes.set(bytes);
  const blob = new Blob([safeBytes.buffer], { type: 'image/gif' });
  const dataUrl = URL.createObjectURL(blob);
  return { blob, dataUrl };
}

export function verifyCanvasTransparency(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  const corner = ctx.getImageData(0, 0, 1, 1).data;
  return corner[3] === 0;
}
