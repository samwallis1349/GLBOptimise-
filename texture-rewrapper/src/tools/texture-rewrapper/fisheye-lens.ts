/**
 * Renders any texture canvas inside a true optical spherical fisheye lens glass orb
 * (matching the signature AssetBench circular lens aesthetic with barrel curvature,
 * subtle chromatic glass rim, specular arc highlight, and smooth vignette).
 */
export function renderFisheyeLensCanvas(
  targetCanvas: HTMLCanvasElement,
  sourceCanvas: HTMLCanvasElement,
  options: {
    scale?: number;
    rotationDeg?: number;
    tintHex?: string;
  } = {}
): void {
  const size = targetCanvas.width;
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  const r = size * 0.5;
  const scale = Math.max(0.35, Math.min(4, options.scale ?? 1));
  const rotRad = ((options.rotationDeg ?? 0) * Math.PI) / 180;
  const cosR = Math.cos(rotRad);
  const sinR = Math.sin(rotRad);

  // Sample source texture into a crisp square buffer for fast per-pixel fisheye projection
  const sampleSize = 256;
  const sampleBuf = document.createElement('canvas');
  sampleBuf.width = sampleSize;
  sampleBuf.height = sampleSize;
  const sCtx = sampleBuf.getContext('2d')!;
  sCtx.drawImage(sourceCanvas, 0, 0, sampleSize, sampleSize);
  const srcData = sCtx.getImageData(0, 0, sampleSize, sampleSize).data;

  // Parse optional tint multiplier
  let tr = 1, tg = 1, tb = 1;
  if (options.tintHex && /^#[0-9a-f]{6}$/i.test(options.tintHex)) {
    tr = parseInt(options.tintHex.slice(1, 3), 16) / 255;
    tg = parseInt(options.tintHex.slice(3, 5), 16) / 255;
    tb = parseInt(options.tintHex.slice(5, 7), 16) / 255;
    // Blend softly so white = 100% pure texture, dark tint subtly deepens without hiding detail
    tr = 0.25 + tr * 0.75;
    tg = 0.25 + tg * 0.75;
    tb = 0.25 + tb * 0.75;
  }

  ctx.clearRect(0, 0, size, size);
  const outImg = ctx.createImageData(size, size);
  const dst = outImg.data;

  const invR = 1 / r;
  for (let py = 0; py < size; py++) {
    const ny = (py - r + 0.5) * invR;
    for (let px = 0; px < size; px++) {
      const nx = (px - r + 0.5) * invR;
      const distSq = nx * nx + ny * ny;
      if (distSq > 1.0) continue;

      const dist = Math.sqrt(distSq);
      // Spherical fisheye magnification curve (stretches center outward, curves smoothly near rim)
      const fisheyeFactor = dist > 0.0001 ? Math.asin(Math.min(1, dist * 0.94)) / (dist * 1.18) : 0.8;
      const fx = nx * fisheyeFactor;
      const fy = ny * fisheyeFactor;

      // Apply rotation + scale wrapping seamlessly
      const rx = (fx * cosR - fy * sinR) * 0.5 * scale + 0.5;
      const ry = (fx * sinR + fy * cosR) * 0.5 * scale + 0.5;

      const u = ((rx % 1) + 1) % 1;
      const v = ((ry % 1) + 1) % 1;
      const sx = Math.min(sampleSize - 1, Math.floor(u * sampleSize));
      const sy = Math.min(sampleSize - 1, Math.floor(v * sampleSize));
      const sIdx = (sy * sampleSize + sx) * 4;

      // Spherical shading (subtle 3D dome light + edge vignette)
      const nz = Math.sqrt(Math.max(0, 1 - distSq));
      const light = Math.min(1.18, 0.58 + nz * 0.52 + Math.max(0, -nx * 0.22 - ny * 0.28) * 0.25);
      const edgeFade = dist > 0.95 ? Math.max(0, (1 - dist) / 0.05) : 1;

      const dIdx = (py * size + px) * 4;
      dst[dIdx] = Math.min(255, Math.round(srcData[sIdx] * tr * light));
      dst[dIdx + 1] = Math.min(255, Math.round(srcData[sIdx + 1] * tg * light));
      dst[dIdx + 2] = Math.min(255, Math.round(srcData[sIdx + 2] * tb * light));
      dst[dIdx + 3] = Math.round(edgeFade * 255);
    }
  }

  ctx.putImageData(outImg, 0, 0);

  // Subtle curved glass dome reflection & precision optical rim
  ctx.save();
  ctx.beginPath();
  ctx.arc(r, r, r - 1.5, 0, Math.PI * 2);
  ctx.clip();

  // Top-left glass crescent highlight
  const spec = ctx.createRadialGradient(r * 0.72, r * 0.56, r * 0.06, r * 0.85, r * 0.75, r * 0.9);
  spec.addColorStop(0, 'rgba(255, 255, 255, 0.26)');
  spec.addColorStop(0.32, 'rgba(255, 255, 255, 0.06)');
  spec.addColorStop(0.75, 'rgba(0, 0, 0, 0)');
  spec.addColorStop(1, 'rgba(5, 8, 16, 0.52)');
  ctx.fillStyle = spec;
  ctx.fillRect(0, 0, size, size);

  // Inner subtle blue-slate optical rim glow matching the reference lens
  const rim = ctx.createRadialGradient(r, r, r * 0.84, r, r, r);
  rim.addColorStop(0, 'rgba(130, 165, 215, 0)');
  rim.addColorStop(0.78, 'rgba(165, 195, 235, 0.16)');
  rim.addColorStop(1, 'rgba(220, 235, 255, 0.34)');
  ctx.fillStyle = rim;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();
}
