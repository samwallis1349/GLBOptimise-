// 🎨 The Robot Lair's colouring page product (user, 5 Dec 2026: "user uploads model, we make action scene of character
// 8 colours - pass through our tool colouring studio. present it for download").
//   1. modelToImage: a 3D model upload (GLB / glTF binary / FBX) is rendered front-on to a picture in the browser
//   2. (the Worker: Astra plans a full-colour Christmas action scene, GPT Image 2.6 Sunburst draws it in 8 flat colours)
//   3. lockTo8Colours: the drawing snapped to exactly 8 colours (+ black outlines and white paper) - the Master Copy
//   4. colouringStudio: that copy through ColouringStudio's own engine (public/tools/line-studio/colouring-worker.js,
//      its SVG-first mode: flat colour regions -> clean black outlines) - the colouring page, as SVG
//   5. svgToPng: the page as a print PNG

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

/**
 * Snap a picture to exactly `k` colours (k-means), keeping its black outlines black and its white paper white.
 * Returns the canvas and the palette (hex).
 */
export async function lockTo8Colours(blob, k = 8) {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  const px = img.data;
  const n = px.length / 4;
  const luma = (i) => 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
  const isInk = (i) => luma(i) < 48;
  const isPaper = (i) => { const mx = Math.max(px[i], px[i + 1], px[i + 2]); const mn = Math.min(px[i], px[i + 1], px[i + 2]); return mn > 236 && mx - mn < 14; };
  // sample the coloured pixels
  const step = Math.max(1, Math.floor(n / 60000));
  const sample = [];
  for (let p = 0; p < n; p += step) { const i = p * 4; if (!isInk(i) && !isPaper(i)) sample.push(px[i], px[i + 1], px[i + 2]); }
  const S = sample.length / 3;
  if (S < k) throw new Error('The picture came back without colours');
  // start from the picture's real colours, spread as far apart as possible (farthest-first over the common colours),
  // so a small but distinct colour - the green of a snowflake - keeps its own slot instead of a third shade of gold
  const bins = new Map();
  for (let s = 0; s < S; s++) {
    const key = ((sample[s * 3] >> 3) << 10) | ((sample[s * 3 + 1] >> 3) << 5) | (sample[s * 3 + 2] >> 3);
    const b = bins.get(key) || [0, 0, 0, 0];
    b[0] += sample[s * 3]; b[1] += sample[s * 3 + 1]; b[2] += sample[s * 3 + 2]; b[3]++;
    bins.set(key, b);
  }
  const common = [...bins.values()].filter((b) => b[3] >= S * 0.002).sort((a, b) => b[3] - a[3]).map((b) => [b[0] / b[3], b[1] / b[3], b[2] / b[3]]);
  const pool = common.length >= k ? common : [...bins.values()].map((b) => [b[0] / b[3], b[1] / b[3], b[2] / b[3]]);
  const cent = [pool[0]];
  const dist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  while (cent.length < k && cent.length < pool.length) {
    let far = pool[0], fd = -1;
    for (const c of pool) { const d = Math.min(...cent.map((ct) => dist(c, ct))); if (d > fd) { fd = d; far = c; } }
    cent.push(far);
  }
  while (cent.length < k) cent.push(cent[cent.length - 1].map((v) => Math.min(255, v + 8)));
  const near = (r, gg, b) => {
    let bi = 0, bd = Infinity;
    for (let j = 0; j < k; j++) { const ct = cent[j]; const dr = r - ct[0], dg = gg - ct[1], db = b - ct[2]; const d = dr * dr + dg * dg + db * db; if (d < bd) { bd = d; bi = j; } }
    return bi;
  };
  for (let it = 0; it < 12; it++) {
    const acc = Array.from({ length: k }, () => [0, 0, 0, 0]);
    for (let s = 0; s < S; s++) { const j = near(sample[s * 3], sample[s * 3 + 1], sample[s * 3 + 2]); const a = acc[j]; a[0] += sample[s * 3]; a[1] += sample[s * 3 + 1]; a[2] += sample[s * 3 + 2]; a[3]++; }
    for (let j = 0; j < k; j++) if (acc[j][3]) cent[j] = [acc[j][0] / acc[j][3], acc[j][1] / acc[j][3], acc[j][2] / acc[j][3]];
  }
  const pal = cent.map((ct) => ct.map((v) => Math.round(v)));
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    if (isInk(i)) { px[i] = px[i + 1] = px[i + 2] = 0; } else if (isPaper(i)) { px[i] = px[i + 1] = px[i + 2] = 255; } else {
      const ct = pal[near(px[i], px[i + 1], px[i + 2])];
      px[i] = ct[0]; px[i + 1] = ct[1]; px[i + 2] = ct[2];
    }
    px[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const hex = (ct) => `#${ct.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  return { canvas: c, palette: pal.map(hex) };
}

/** ColouringStudio's own engine on a flat-colour canvas: back comes the colouring page as SVG (black lines on white). */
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
    const timer = setTimeout(() => done(reject, new Error('ColouringStudio took too long')), 120000);
    worker.onmessage = (ev) => {
      const m = ev.data || {};
      if (m.type === 'progress') { onProgress?.(m); return; }
      clearTimeout(timer);
      if (m.type === 'done' && m.svg) done(resolve, m.svg);
      else done(reject, new Error(m.message || 'ColouringStudio could not trace it'));
    };
    worker.onerror = (e) => { clearTimeout(timer); done(reject, new Error(e.message || 'ColouringStudio could not start')); };
    // edgeAccuracy 50 -> the engine's 10 colour bands: the 8 colours, the black outlines and the white paper
    worker.postMessage({
      jobId: 1, rgba: rgba.buffer, workWidth: ww, workHeight: wh, outputWidth: outW, outputHeight: outH, title,
      settings: { edgeAccuracy: 50, lineWeight: 1.1, backgroundMode: 'keep', exportBgColor: '#ffffff' },
    }, [rgba.buffer]);
  });
}

/**
 * 3x3 majority filter on a flat-colour image, `passes` times: every pixel takes the colour most of its neighbours have,
 * so one-pixel slivers and specks between the 8 colours go before ColouringStudio traces (fewer stray lines).
 */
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
