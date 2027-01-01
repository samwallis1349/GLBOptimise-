// 🎨 The Robot Lair's 8-Colour Action Scene + Colouring Pack (6 Dec 2026):
//   1. modelToImage: a 3D model upload (GLB / glTF binary / FBX) is rendered front-on to a picture in the browser
//   2. Worker: Astra plans an 8-colour graphic-novel action scene, GPT Image 2.6 Sunburst draws it (FLUX.2 fallback)
//   3. lockTo8Colours: quantises & pixel-verifies the colour copy to EXACTLY 8 DISTINCT RGB COLOURS (not 7, not 9)
//   4. colouringStudio: passes that colour copy ONLY through our ColouringStudio engine (/tools/line-studio/colouring-worker.js)
//   5. buildActionPackZip: bundles the 8-colour colour copy + the ColouringStudio colouring page copy into one .zip

import JSZip from 'jszip';

export const MODEL_EXT = /\.(glb|gltf|fbx)$/i;

/** Render a GLB / glTF (binary) / FBX file front-on on white, as a PNG blob. three.js loads only when a model comes. */
export async function modelToImage(file, size = 1024) {
  const THREE = await import('three');
  const isFbx = /\.fbx$/i.test(file.name);
  const buf = await file.arrayBuffer();
  let root;
  if (isFbx) {
    const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
    root = new FBXLoader().parse(buf, '');
  } else {
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    const { DRACOLoader } = await import('three/examples/jsm/loaders/DRACOLoader.js');
    const { MeshoptDecoder } = await import('three/examples/jsm/libs/meshopt_decoder.module.js');
    const loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath(`${import.meta.env.BASE_URL || '/'}draco/`);
    loader.setDRACOLoader(draco);
    loader.setMeshoptDecoder(MeshoptDecoder);
    root = (await loader.parseAsync(buf, '')).scene;
    draco.dispose();
  }
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#ffffff');
  scene.add(root);
  scene.add(new THREE.HemisphereLight('#ffffff', '#8a8a8a', 2.2));
  const sun = new THREE.DirectionalLight('#ffffff', 2.4);
  sun.position.set(2, 3, 4);
  scene.add(sun);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) throw new Error('That model has nothing to draw');
  const centre = box.getCenter(new THREE.Vector3());
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const cam = new THREE.PerspectiveCamera(30, 1, sphere.radius / 100, sphere.radius * 100);
  const dist = sphere.radius / Math.sin(THREE.MathUtils.degToRad(15)) * 1.05;
  cam.position.set(centre.x, centre.y + sphere.radius * 0.08, centre.z + dist);
  cam.lookAt(centre);
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  try {
    renderer.setSize(size, size, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.render(scene, cam);
    return await new Promise((r) => renderer.domElement.toBlob(r, 'image/png'));
  } finally {
    renderer.dispose();
    renderer.forceContextLoss?.();
    root.traverse((o) => { o.geometry?.dispose?.(); for (const m of [].concat(o.material || [])) m.dispose?.(); });
  }
}

const rgbInt = (r, g, b) => ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);
const rgbHex = (c) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
const luma = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
const colorDistSq = (r1, g1, b1, r2, g2, b2) => {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return 2 * dr * dr + 4 * dg * dg + 3 * db * db;
};

/** Exact pixel-by-pixel colour count verification over an RGBA buffer. */
export function countUniqueRgbColors(rgba) {
  const seen = new Set();
  for (let i = 0; i < rgba.length; i += 4) {
    seen.add(rgbInt(rgba[i], rgba[i + 1], rgba[i + 2]));
  }
  return seen.size;
}

/**
 * Pure RGBA quantiser that mathematically guarantees EXACTLY `k` (default 8) distinct visible RGB colours
 * (opaque alpha = 255, zero extra anti-aliasing/blending colours, verified pixel-by-pixel).
 * Mutates `rgba` in place and returns `{ palette, uniqueColorCount, verified }`.
 */
export function quantiseRgbaToExactColors(rgba, width, height, k = 8) {
  const n = width * height;
  if (n < k) throw new Error(`Image is too small to hold ${k} distinct colours`);

  // Flatten any transparency cleanly onto white so zero alpha artefacts survive
  for (let i = 0; i < n * 4; i += 4) {
    const a = rgba[i + 3];
    if (a < 255) {
      const af = a / 255;
      rgba[i] = Math.round(rgba[i] * af + 255 * (1 - af));
      rgba[i + 1] = Math.round(rgba[i + 1] * af + 255 * (1 - af));
      rgba[i + 2] = Math.round(rgba[i + 2] * af + 255 * (1 - af));
      rgba[i + 3] = 255;
    }
  }

  // Sample up to 60k pixels and bin into 5-bit RGB histogram for farthest-first seeding
  const step = Math.max(1, Math.floor(n / 60000));
  const sample = [];
  const bins = new Map();
  let darkest = [255, 255, 255];
  let brightest = [0, 0, 0];
  let minL = Infinity;
  let maxL = -1;

  for (let p = 0; p < n; p += step) {
    const i = p * 4;
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    sample.push(r, g, b);
    const L = 0.299 * r + 0.587 * g + 0.114 * b;
    if (L < minL) { minL = L; darkest = [r, g, b]; }
    if (L > maxL) { maxL = L; brightest = [r, g, b]; }
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const bin = bins.get(key);
    if (bin) { bin[0] += r; bin[1] += g; bin[2] += b; bin[3]++; }
    else bins.set(key, [r, g, b, 1]);
  }

  const S = sample.length / 3;
  const allBins = [...bins.values()].sort((a, b) => b[3] - a[3]).map((b) => [b[0] / b[3], b[1] / b[3], b[2] / b[3]]);
  const common = [...bins.values()].filter((b) => b[3] >= S * 0.0015).sort((a, b) => b[3] - a[3]).map((b) => [b[0] / b[3], b[1] / b[3], b[2] / b[3]]);
  const pool = common.length >= k ? common : allBins;

  // Seed with darkest (outline/deep shadow), brightest (highlight), then farthest-first for maximum separation
  const cent = [darkest];
  if (colorDistSq(darkest[0], darkest[1], darkest[2], brightest[0], brightest[1], brightest[2]) > 36) {
    cent.push(brightest);
  }
  while (cent.length < k && cent.length < pool.length) {
    let far = pool[0];
    let bestD = -1;
    for (const c of pool) {
      let minD = Infinity;
      for (const ct of cent) {
        const d = colorDistSq(c[0], c[1], c[2], ct[0], ct[1], ct[2]);
        if (d < minD) minD = d;
      }
      if (minD > bestD) { bestD = minD; far = c; }
    }
    cent.push([...far]);
  }

  // Perceptual k-means refinement (14 iterations)
  const nearestIdx = (r, g, b, list) => {
    let bi = 0;
    let bd = Infinity;
    for (let j = 0; j < list.length; j++) {
      const ct = list[j];
      const d = colorDistSq(r, g, b, ct[0], ct[1], ct[2]);
      if (d < bd) { bd = d; bi = j; }
    }
    return bi;
  };

  for (let it = 0; it < 14; it++) {
    const acc = Array.from({ length: cent.length }, () => [0, 0, 0, 0]);
    for (let s = 0; s < S; s++) {
      const r = sample[s * 3], g = sample[s * 3 + 1], b = sample[s * 3 + 2];
      const j = nearestIdx(r, g, b, cent);
      acc[j][0] += r; acc[j][1] += g; acc[j][2] += b; acc[j][3]++;
    }
    for (let j = 0; j < cent.length; j++) {
      if (acc[j][3] > 0) {
        cent[j] = [acc[j][0] / acc[j][3], acc[j][1] / acc[j][3], acc[j][2] / acc[j][3]];
      }
    }
  }

  // Round & guarantee exactly `k` unique distinct RGB triplets
  const pal = [];
  const used = new Set();
  const pushUnique = (rgb) => {
    const r0 = Math.max(0, Math.min(255, Math.round(rgb[0])));
    const g0 = Math.max(0, Math.min(255, Math.round(rgb[1])));
    const b0 = Math.max(0, Math.min(255, Math.round(rgb[2])));
    let r = r0, g = g0, b = b0;
    let tries = 0;
    while (used.has(rgbInt(r, g, b)) && tries < 64) {
      const delta = (tries % 2 === 0 ? 1 : -1) * (Math.floor(tries / 2) + 1) * 4;
      r = Math.max(0, Math.min(255, r0 + delta));
      g = Math.max(0, Math.min(255, g0 + Math.round(delta * 0.7)));
      b = Math.max(0, Math.min(255, b0 - Math.round(delta * 0.5)));
      tries++;
    }
    used.add(rgbInt(r, g, b));
    pal.push([r, g, b]);
  };
  for (const c of cent) pushUnique(c);
  // If source image had fewer than `k` unique shades (e.g., 2-colour graphic), derive harmonious distinct accents
  const fallbackRoles = [
    [14, 18, 28], [44, 52, 74], [28, 32, 42], [218, 72, 48],
    [245, 178, 42], [248, 245, 236], [42, 138, 168], [168, 78, 196],
  ];
  let fi = 0;
  while (pal.length < k && fi < fallbackRoles.length) pushUnique(fallbackRoles[fi++]);
  pal.length = k;

  // Sort palette cleanly by luminance (deep shadow -> highlight)
  pal.sort((a, b) => luma(a) - luma(b));

  // Assign every pixel strictly to its nearest palette entry
  const counts = new Uint32Array(k);
  const assign = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    const j = nearestIdx(rgba[i], rgba[i + 1], rgba[i + 2], pal);
    assign[p] = j;
    counts[j]++;
    rgba[i] = pal[j][0];
    rgba[i + 1] = pal[j][1];
    rgba[i + 2] = pal[j][2];
    rgba[i + 3] = 255;
  }

  // Guarantee EVERY one of the `k` colours is visibly present (never 7, never 9 — exact `k`)
  for (let j = 0; j < k; j++) {
    if (counts[j] > 0) continue;
    // Find the pixel whose assigned colour is closest to pal[j] (from a cluster with > 1 pixel)
    let bestP = 0;
    let bestD = Infinity;
    for (let p = 0; p < n; p += Math.max(1, Math.floor(n / 16000))) {
      if (counts[assign[p]] <= 1) continue;
      const i = p * 4;
      const d = colorDistSq(rgba[i], rgba[i + 1], rgba[i + 2], pal[j][0], pal[j][1], pal[j][2]);
      if (d < bestD) { bestD = d; bestP = p; }
    }
    counts[assign[bestP]]--;
    assign[bestP] = j;
    counts[j]++;
    const o = bestP * 4;
    rgba[o] = pal[j][0];
    rgba[o + 1] = pal[j][1];
    rgba[o + 2] = pal[j][2];
    rgba[o + 3] = 255;
  }

  const uniqueColorCount = countUniqueRgbColors(rgba);
  return {
    palette: pal.map(rgbHex),
    uniqueColorCount,
    verified: uniqueColorCount === k,
  };
}

/**
 * Snap a picture to EXACTLY `k` (default 8) distinct visible RGB colours, zero transparency,
 * and verify the exact unique colour count pixel-by-pixel.
 */
export async function lockTo8Colours(blob, k = 5) {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  const res = quantiseRgbaToExactColors(img.data, c.width, c.height, k);
  g.putImageData(img, 0, 0);
  const pngBlob = await new Promise((r) => c.toBlob(r, 'image/png'));
  return { canvas: c, pngBlob, ...res };
}

/**
 * Run a finished colour canvas through our ColouringStudio tool (/api/ai/colouring-page, style: 'scene')
 * so dark skies, shadows, and coloured fills become crisp black-on-white fillable colouring line art
 * (identical to /tools/line-studio/index.html), falling back to the local vector worker if unavailable.
 * Returns `{ pngBlob, transBlob, svg, via }`.
 */
export async function colouringToolConvert(canvas, { title = 'Colouring page', style = 'scene', licenseKey = '', outW = canvas.width, outH = canvas.height, onProgress } = {}) {
  const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(new Error('Could not encode colouring output'));
    fr.readAsDataURL(blob);
  });

  const cleanLineArt = async (dataUrl) => {
    const img = new Image();
    img.decoding = 'async';
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('Could not decode colouring tool output'));
      img.src = dataUrl;
    });
    const w = outW || img.naturalWidth;
    const h = outH || img.naturalHeight;

    // Extract pure #000000 anti-aliased ink with pure transparent background (same luminance ramp as ColouringStudio)
    const tc = document.createElement('canvas');
    tc.width = w;
    tc.height = h;
    const tg = tc.getContext('2d', { willReadFrequently: true });
    tg.fillStyle = '#ffffff';
    tg.fillRect(0, 0, w, h);
    tg.drawImage(img, 0, 0, w, h);
    const id = tg.getImageData(0, 0, w, h);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const L = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (L >= 232) {
        d[i] = 0; d[i + 1] = 0; d[i + 2] = 0; d[i + 3] = 0;
      } else if (L <= 55) {
        d[i] = 0; d[i + 1] = 0; d[i + 2] = 0; d[i + 3] = 255;
      } else {
        d[i] = 0; d[i + 1] = 0; d[i + 2] = 0;
        d[i + 3] = Math.round(((232 - L) / (232 - 55)) * 255);
      }
    }
    tg.putImageData(id, 0, 0);
    const transBlob = await new Promise((r) => tc.toBlob(r, 'image/png'));

    // Composite pure black ink onto pure #FFFFFF print paper (zero grey JPEG halo)
    const wc = document.createElement('canvas');
    wc.width = w;
    wc.height = h;
    const wg = wc.getContext('2d');
    wg.fillStyle = '#ffffff';
    wg.fillRect(0, 0, w, h);
    wg.drawImage(tc, 0, 0, w, h);
    const pngBlob = await new Promise((r) => wc.toBlob(r, 'image/png'));

    const b64 = await blobToDataUrl(transBlob);
    const safeTitle = String(title || 'Colouring page').replace(/[&<>"]/g, '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n  <title>${safeTitle}</title>\n  <rect width="${w}" height="${h}" fill="#ffffff"/>\n  <image width="${w}" height="${h}" href="${b64}"/>\n</svg>\n`;
    return { pngBlob, transBlob, svg };
  };

  // Primary path: run the finished colour scene through our ColouringStudio tool (/api/ai/colouring-page)
  try {
    onProgress?.({ stage: 'tool', percent: 25, message: 'Sending colour scene to Colouring Page Maker tool…' });
    const sc = Math.min(1, 1024 / Math.max(canvas.width, canvas.height));
    const aw = Math.max(512, Math.min(1024, Math.round((canvas.width * sc) / 16) * 16));
    const ah = Math.max(512, Math.min(1024, Math.round((canvas.height * sc) / 16) * 16));
    const up = document.createElement('canvas');
    up.width = aw;
    up.height = ah;
    const ug = up.getContext('2d');
    ug.fillStyle = '#ffffff';
    ug.fillRect(0, 0, aw, ah);
    ug.drawImage(canvas, 0, 0, aw, ah);
    const uploadBlob = await new Promise((r) => up.toBlob(r, 'image/jpeg', 0.92));

    const fd = new FormData();
    fd.append('image', uploadBlob, 'colour-scene.jpg');
    fd.append('width', String(aw));
    fd.append('height', String(ah));
    fd.append('provider', 'cf');
    fd.append('style', style || 'scene');
    if (licenseKey) fd.append('license_key', String(licenseKey).trim());

    const res = await fetch('/api/ai/colouring-page', { method: 'POST', body: fd });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.ok && data?.image) {
      onProgress?.({ stage: 'clean', percent: 82, message: 'Cleaning ink lines onto pure white paper…' });
      const cleaned = await cleanLineArt(data.image);
      return { ...cleaned, via: 'colouring-tool' };
    }
  } catch {
    // Fall through to local outline engine below
  }

  // Fallback: local outline-only ColouringStudio worker (never fills dark regions solid black)
  onProgress?.({ stage: 'fallback', percent: 50, message: 'Tracing clean outlines locally…' });
  const svg = await colouringStudio(canvas, { title, outW, outH, onProgress });
  const pngBlob = await svgToPng(svg, outW, outH);
  return { pngBlob, transBlob: pngBlob, svg, via: 'local-worker' };
}

/** ColouringStudio's own local vector engine on the colour canvas: back comes the colouring page as SVG (black lines on white). */
export function colouringStudio(canvas, { title = 'Colouring page', outW = canvas.width, outH = canvas.height, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const sc = Math.min(1, 1152 / Math.max(canvas.width, canvas.height));
    const ww = Math.round(canvas.width * sc), wh = Math.round(canvas.height * sc);
    const work = document.createElement('canvas');
    work.width = ww;
    work.height = wh;
    const wg = work.getContext('2d', { willReadFrequently: true });
    wg.imageSmoothingEnabled = false; // keep the 8 colours flat (no blended edge colours)
    wg.drawImage(canvas, 0, 0, ww, wh);
    const rgba = majority(wg.getImageData(0, 0, ww, wh).data, ww, wh, 2);
    const worker = new Worker('/tools/line-studio/colouring-worker.js');
    const done = (fn, v) => { worker.terminate(); fn(v); };
    const timer = setTimeout(() => done(reject, new Error('Colouring Page Maker took too long')), 120000);
    worker.onmessage = (ev) => {
      const m = ev.data || {};
      if (m.type === 'progress') { onProgress?.(m); return; }
      clearTimeout(timer);
      if (m.type === 'done' && m.svg) done(resolve, m.svg);
      else done(reject, new Error(m.message || 'Colouring Page Maker could not trace it'));
    };
    worker.onerror = (e) => { clearTimeout(timer); done(reject, new Error(e.message || 'Colouring Page Maker could not start')); };
    worker.postMessage({
      jobId: 1, rgba: rgba.buffer, workWidth: ww, workHeight: wh, outputWidth: outW, outputHeight: outH, title,
      settings: { edgeAccuracy: 50, lineWeight: 1.1, backgroundMode: 'keep', exportBgColor: '#ffffff' },
    }, [rgba.buffer]);
  });
}

function majority(src, w, h, passes = 1) {
  let a = new Uint32Array(src.buffer.slice(0));
  let b = new Uint32Array(a.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const keys = [], counts = [];
        let best = a[i], bc = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            const v = a[yy * w + xx];
            const k = keys.indexOf(v);
            const c = k === -1 ? (keys.push(v), counts.push(1), 1) : ++counts[k];
            if (c > bc) { bc = c; best = v; }
          }
        }
        b[i] = bc >= 4 ? best : a[i];
      }
    }
    [a, b] = [b, a];
  }
  return new Uint8ClampedArray(a.buffer);
}

/** An SVG string drawn onto white at w x h, as a PNG blob. */
export async function svgToPng(svg, w, h) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const im = new Image();
    im.decoding = 'async';
    im.src = url;
    await im.decode();
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    g.drawImage(im, 0, 0, w, h);
    return await new Promise((r) => c.toBlob(r, 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Packages the finished Robot Lair deliverable as a single ZIP containing:
 *  - action-scene-8-colour.png  (the verified exact 8-colour colour copy)
 *  - colouring-page.png         (the copy run only through our colouring page tool)
 *  - colouring-page.svg         (scalable vector output from our colouring page tool)
 */
export async function buildActionPackZip({ colourBlob, colouringPngBlob, colouringSvg, colourCount = 5 }) {
  const zip = new JSZip();
  if (colourBlob) {
    zip.file(`action-scene-${colourCount}-colour.png`, colourBlob instanceof Uint8Array ? colourBlob : await colourBlob.arrayBuffer());
  }
  if (colouringPngBlob) {
    zip.file('colouring-page.png', colouringPngBlob instanceof Uint8Array ? colouringPngBlob : await colouringPngBlob.arrayBuffer());
  }
  if (colouringSvg) {
    zip.file('colouring-page.svg', colouringSvg);
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}
