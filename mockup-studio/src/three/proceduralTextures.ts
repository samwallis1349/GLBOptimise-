import * as THREE from 'three';

export interface CottonJerseyPBRMaps {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Generates matched 512x512 tangent-space NormalMap + RoughnessMap for
 * authentic 240gsm combed cotton single-jersey V-knit fabric.
 * Uses Sobel central-difference derivatives of an interlocking knit heightfield.
 */
export function createCottonJerseyPBRMaps(maxAnisotropy = 4): CottonJerseyPBRMaps {
  const size = 512;
  const height = new Float32Array(size * size);

  const twoPi = Math.PI * 2;
  // Seamless integer frequencies across the 512px tile
  const waleFreq = 48;   // vertical knit columns (wales)
  const courseFreq = 64; // horizontal knit rows (courses)

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const coursePhase = v * courseFreq * twoPi;
    // Subtle yarn thickness slub along horizontal weft
    const slub =
      0.08 * Math.sin(v * 7 * twoPi + 0.4) +
      0.05 * Math.sin(v * 19 * twoPi + 1.9);

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const walePhase = u * waleFreq * twoPi;

      // Single-jersey V-loop stitch geometry: each wale splits into left/right legs forming tiny chevrons
      const saw = (u * waleFreq) % 1;
      const chevronOffset = Math.abs(saw - 0.5) * 2.1; // V-shape slant
      const loopRidge = Math.cos(coursePhase + chevronOffset * Math.PI);
      const waleRidge = Math.cos(walePhase);

      // Combine interlocking knit loops + fine cotton fiber fuzz noise
      const h1 = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const noise = (h1 - Math.floor(h1)) - 0.5;

      // Secondary macro cotton slub ripple (tileable)
      const macro =
        0.12 * Math.sin(u * 4 * twoPi + Math.sin(v * 3 * twoPi)) +
        0.09 * Math.cos(v * 5 * twoPi - u * 2 * twoPi);

      height[y * size + x] =
        0.42 * waleRidge +
        0.34 * loopRidge * (0.65 + 0.35 * waleRidge) +
        slub +
        macro +
        noise * 0.24;
    }
  }

  // 1) Tangent-space RGB Normal Map via Sobel / central-difference gradients
  const normCanvas = document.createElement('canvas');
  normCanvas.width = size;
  normCanvas.height = size;
  const normCtx = normCanvas.getContext('2d')!;
  const normImg = normCtx.createImageData(size, size);
  const nd = normImg.data;

  // 2) Matte Cotton Roughness Map (0.82 .. 0.96 range)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(size, size);
  const rd = roughImg.data;

  const normalStrength = 1.65;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = height[y * size + xm];
      const hR = height[y * size + xp];
      const hU = height[ym * size + x];
      const hD = height[yp * size + x];
      const hC = height[y * size + x];

      const dx = (hR - hL) * normalStrength;
      const dy = (hD - hU) * normalStrength;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);

      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = invLen;

      const idx = (y * size + x) * 4;
      nd[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nd[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nd[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nd[idx + 3] = 255;

      // Stitch valleys are slightly rougher (trapping light); yarn crests slightly smoother
      const rVal = Math.max(206, Math.min(248, Math.round(230 - hC * 16)));
      rd[idx] = rVal;
      rd[idx + 1] = rVal;
      rd[idx + 2] = rVal;
      rd[idx + 3] = 255;
    }
  }

  normCtx.putImageData(normImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(normCanvas);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(9, 9);
  normalMap.anisotropy = maxAnisotropy;
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(9, 9);
  roughnessMap.anisotropy = maxAnisotropy;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}

/** Procedural 1x1 ribbed knit normal map for authentic crew-neck collar bands */
export function createRibKnitNormalTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const size = 256;
  const height = new Float32Array(size * size);
  const twoPi = Math.PI * 2;
  const ribCount = 36;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const fineStitch = Math.cos(v * 48 * twoPi) * 0.18;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Distinct ribbed ridges running across the collar tube
      const rib = Math.cos(u * ribCount * twoPi);
      const sharpRib = Math.sign(rib) * Math.pow(Math.abs(rib), 0.72);
      const h1 = Math.sin(x * 19.13 + y * 57.71) * 28411.53;
      const fuzz = ((h1 - Math.floor(h1)) - 0.5) * 0.16;
      height[y * size + x] = sharpRib * 0.75 + fineStitch + fuzz;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * 2.2;
      const dy = (height[yp * size + x] - height[ym * size + x]) * 1.4;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = maxAnisotropy;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural subtle woven AssetBench inside-collar brand size label */
export function createNeckLabelTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 112;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0d131d';
  ctx.fillRect(0, 0, w, h);

  // Subtle woven satin border in AssetBench molten amber-gold
  ctx.strokeStyle = 'rgba(255, 176, 32, 0.5)';
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, w - 16, h - 16);

  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#eef3fa';
  ctx.fillText('ASSET', w / 2 - 2, 42);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ee3e38';
  ctx.fillText('BENCH', w / 2 + 2, 42);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb020';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillText('240GSM · UK STUDIO', w / 2, 74);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural fine woven cotton / fleece bump texture (linear data space) */
export function createFabricBumpTexture(grainScale = 1): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  const imgData = ctx.getImageData(0, 0, size, size);
  const d = imgData.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const weaveX = Math.sin(x * 1.45 * grainScale) * 14;
      const weaveY = Math.cos(y * 1.45 * grainScale) * 14;
      const cross = ((x + y) % 4 === 0 ? 8 : -5) * grainScale;
      const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const noise = ((hash - Math.floor(hash)) - 0.5) * 16;
      const val = Math.max(0, Math.min(255, Math.round(128 + weaveX + weaveY + cross + noise)));
      d[idx] = val;
      d[idx + 1] = val;
      d[idx + 2] = val;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural fine matte micro-grain texture for polycarbonate phone case */
export function createMatteMicroGrainTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const imgData = ctx.createImageData(size, size);
  const d = imgData.data;

  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = (i - x) / size;
    const hash = Math.sin(x * 91.7 + y * 241.3) * 19583.17;
    const n = hash - Math.floor(hash);
    const val = Math.round(114 + n * 28);
    const o = i * 4;
    d[o] = val;
    d[o + 1] = val;
    d[o + 2] = val;
    d[o + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 8);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Soft radial studio contact shadow disc */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.06,
    size / 2,
    size / 2,
    size * 0.5
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
  grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.42)');
  grad.addColorStop(0.75, 'rgba(0, 0, 0, 0.12)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Procedural AssetBench dark studio blueprint floor grid texture */
export function createStudioFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#060a13';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255, 176, 32, 0.08)';
  ctx.lineWidth = 1;
  const step = 32;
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

  ctx.strokeStyle = 'rgba(238, 62, 56, 0.09)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= size; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(7, 7);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}
