// 🎨 Produces a black-and-white colouring page using AssetBench's own Line Studio / ColouringStudio tool
// (public/tools/line-studio/).
//
// Primary: calls AssetBench's live /api/ai/colouring-page (the exact backend public/tools/line-studio/index.html uses —
// free Cloudflare Workers AI FLUX.2 Klein 4B) and produces BOTH Line Studio PNG outputs:
//   - Print PNG (--out): pure black ink on solid white paper (#ffffff)
//   - Transparent PNG (--transparent, optional): Line Studio's exact luminance-to-alpha anti-aliased ink extraction
//
// Fallback (or --mode local): runs public/tools/line-studio/colouring-worker.js directly in Node via vm to produce a
// clean Line Studio vector SVG (--svg) and renders the Print + Transparent PNGs with sharp.
//
//   node scripts/vault-artist/line-studio-colouring.mjs --in <image> --out <print.png>
//     [--transparent <trans.png>] [--svg <out.svg>] [--style clean|kids|detailed|manga]
//     [--site https://www.assetbench.co.uk] [--mode auto|ai|local]
//
// Prints one JSON line: { ok, by, width, height, bytes, out, transparent?, svg? }.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const WORKER_PATH = path.join(ROOT, 'public/tools/line-studio/colouring-worker.js');

const arg = (k, d = null) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 && i + 1 < process.argv.length ? process.argv[i + 1] : d;
};

const srcPath = arg('in');
const outPath = arg('out');
const transPath = arg('transparent');
const svgPath = arg('svg');
const style = ['clean', 'kids', 'detailed', 'manga'].includes(arg('style', 'clean')) ? arg('style', 'clean') : 'clean';
const siteUrl = String(arg('site', 'https://www.assetbench.co.uk')).replace(/\/+$/, '');
const mode = ['auto', 'ai', 'local'].includes(arg('mode', 'auto')) ? arg('mode', 'auto') : 'auto';

if (!srcPath || !outPath) {
  console.log(JSON.stringify({ ok: false, error: 'Pass --in <image> --out <print.png>' }));
  process.exit(1);
}

/** Exact replica of buildTransparentPng() from public/tools/line-studio/index.html. */
async function buildTransparentInkPng(whitePngBuf) {
  const { data, info } = await sharp(whitePngBuf)
    .flatten({ background: '#ffffff' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  for (let i = 0; i < data.length; i += 4) {
    const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    if (luma >= 232) {
      data[i] = 0; data[i + 1] = 0; data[i + 2] = 0; data[i + 3] = 0;
    } else if (luma <= 55) {
      data[i] = 0; data[i + 1] = 0; data[i + 2] = 0; data[i + 3] = 255;
    } else {
      const a = Math.round(((232 - luma) / (232 - 55)) * 255);
      data[i] = 0; data[i + 1] = 0; data[i + 2] = 0; data[i + 3] = a;
    }
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/** Primary: call AssetBench's live /api/ai/colouring-page (same request Line Studio's index.html makes). */
async function runLineStudioAi(inputAbs) {
  const meta = await sharp(inputAbs, { limitInputPixels: false }).rotate().metadata();
  const W = meta.width || 1024;
  const H = meta.height || 1024;
  const sc = Math.min(1, 768 / Math.max(W, H));
  const upW = Math.max(64, Math.round(W * sc));
  const upH = Math.max(64, Math.round(H * sc));
  const aw = Math.max(512, Math.min(1024, Math.round((W * sc) / 16) * 16));
  const ah = Math.max(512, Math.min(1024, Math.round((H * sc) / 16) * 16));

  const uploadJpg = await sharp(inputAbs, { limitInputPixels: false })
    .rotate()
    .flatten({ background: '#ffffff' })
    .resize(upW, upH, { fit: 'fill' })
    .jpeg({ quality: 92 })
    .toBuffer();

  const fd = new FormData();
  fd.append('image', new Blob([uploadJpg], { type: 'image/jpeg' }), 'artwork.jpg');
  fd.append('width', String(aw));
  fd.append('height', String(ah));
  fd.append('provider', 'cf');
  fd.append('style', style);

  const res = await fetch(`${siteUrl}/api/ai/colouring-page`, {
    method: 'POST',
    body: fd,
    signal: AbortSignal.timeout(120000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok || !data?.image) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  const b64 = String(data.image).replace(/^data:[^,]+,/, '');
  const whitePng = await sharp(Buffer.from(b64, 'base64'))
    .flatten({ background: '#ffffff' })
    .png({ compressionLevel: 9 })
    .toBuffer();
  const transPng = await buildTransparentInkPng(whitePng);
  return { whitePng, transPng, svg: null, by: `Line Studio AI (${data.model || 'FLUX.2'})` };
}

/** Local engine: run AssetBench's own public/tools/line-studio/colouring-worker.js directly in Node. */
async function runLineStudioWorker(inputAbs) {
  const code = fs.readFileSync(WORKER_PATH, 'utf8');
  const stylePresets = {
    clean:    { lineWeight: 1.5, edgeAccuracy: 78, pathSmoothing: 66 },
    kids:     { lineWeight: 2.6, edgeAccuracy: 64, pathSmoothing: 78 },
    detailed: { lineWeight: 1.0, edgeAccuracy: 88, pathSmoothing: 54 },
    manga:    { lineWeight: 1.85, edgeAccuracy: 82, pathSmoothing: 62 },
  };
  const preset = stylePresets[style] || stylePresets.clean;

  const { data: rgba, info } = await sharp(inputAbs, { limitInputPixels: false })
    .rotate()
    .resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const outScale = Math.max(1, Math.min(3, Math.round(1200 / Math.max(info.width, info.height))));
  const outW = info.width * outScale;
  const outH = info.height * outScale;

  const workerResult = await new Promise((resolve, reject) => {
    const selfObj = {
      onmessage: null,
      postMessage(msg) {
        if (msg?.type === 'done') resolve(msg);
        else if (msg?.type === 'error') reject(new Error(msg.message || 'Line Studio worker failed'));
      },
    };
    const sandbox = {
      self: selfObj,
      performance,
      TextEncoder,
      Uint8Array,
      Uint8ClampedArray,
      Int16Array,
      Int32Array,
      Uint32Array,
      Float32Array,
      Float64Array,
      Math,
      Number,
      String,
      Array,
      Object,
      Map,
      Set,
      Error,
      console,
    };
    vm.runInNewContext(code, sandbox, { filename: 'colouring-worker.js' });
    if (typeof selfObj.onmessage !== 'function') {
      return reject(new Error('colouring-worker.js did not register onmessage'));
    }
    selfObj.onmessage({
      data: {
        jobId: 1,
        rgba: new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength),
        workWidth: info.width,
        workHeight: info.height,
        outputWidth: outW,
        outputHeight: outH,
        title: path.basename(inputAbs, path.extname(inputAbs)),
        settings: {
          ...preset,
          backgroundMode: 'remove-white',
          removeBackgroundThreshold: 28,
        },
      },
    });
  });

  const svgStr = workerResult.svg;
  const svgBuf = Buffer.from(svgStr, 'utf8');
  const transPng = await sharp(svgBuf, { density: 144 })
    .png({ compressionLevel: 9 })
    .toBuffer();
  const whitePng = await sharp(transPng)
    .flatten({ background: '#ffffff' })
    .png({ compressionLevel: 9 })
    .toBuffer();

  return { whitePng, transPng, svg: svgStr, by: 'Line Studio (local vector engine)' };
}

try {
  const inputAbs = path.resolve(srcPath);
  if (!fs.existsSync(inputAbs)) throw new Error(`Input file not found: ${inputAbs}`);

  let result = null;
  let aiErr = null;
  if (mode !== 'local') {
    try {
      result = await runLineStudioAi(inputAbs);
    } catch (e) {
      aiErr = e;
      if (mode === 'ai') throw e;
    }
  }
  if (!result) {
    result = await runLineStudioWorker(inputAbs);
    if (aiErr) result.note = `AI unavailable (${aiErr.message}) — used local Line Studio engine`;
  }

  const outAbs = path.resolve(outPath);
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });
  fs.writeFileSync(outAbs, result.whitePng);

  let savedTrans = null;
  if (transPath && result.transPng) {
    const tAbs = path.resolve(transPath);
    fs.mkdirSync(path.dirname(tAbs), { recursive: true });
    fs.writeFileSync(tAbs, result.transPng);
    savedTrans = tAbs;
  }

  let savedSvg = null;
  if (svgPath && result.svg) {
    const sAbs = path.resolve(svgPath);
    fs.mkdirSync(path.dirname(sAbs), { recursive: true });
    fs.writeFileSync(sAbs, result.svg, 'utf8');
    savedSvg = sAbs;
  }

  const meta = await sharp(result.whitePng).metadata();
  console.log(JSON.stringify({
    ok: true,
    by: result.by,
    note: result.note ?? null,
    width: meta.width,
    height: meta.height,
    bytes: result.whitePng.length,
    out: outAbs,
    transparent: savedTrans,
    svg: savedSvg,
  }));
} catch (e) {
  console.log(JSON.stringify({ ok: false, error: e.message }));
  process.exitCode = 1;
}
