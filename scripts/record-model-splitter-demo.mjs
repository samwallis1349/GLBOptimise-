// Records a polished usage demo video of AssetBench's Model Splitter tool:
//   node scripts/record-model-splitter-demo.mjs
// Output: model-splitter-usage-demo.mp4 (H.264, 1280x720, yuv420p) in the workspace root.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const DIST = path.resolve('dist');
const TMP_DIR = path.resolve('scripts/.tmp-video');
const OUT_MP4 = path.resolve('model-splitter-usage-demo.mp4');
fs.mkdirSync(TMP_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
};

const server = http.createServer((req, res) => {
  const u = (req.url || '/').split('?')[0];
  let fp = path.join(DIST, u === '/' ? 'index.html' : u);
  if (fs.existsSync(fp) && fs.statSync(fp).isDirectory()) fp = path.join(fp, 'index.html');
  if (!fs.existsSync(fp)) fp = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

let webmPath = '';
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: TMP_DIR, size: { width: 1280, height: 720 } },
  });
  const page = await context.newPage();
  const video = page.video();

  await page.goto(`http://127.0.0.1:${port}/tools/model-splitter/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1800);

  // Inject a sleek branded step-caption overlay + subtle cursor halo for the demo video
  await page.evaluate(() => {
    const bar = document.createElement('div');
    bar.id = 'ab-demo-caption';
    bar.style.cssText = [
      'position:fixed', 'left:24px', 'bottom:22px', 'z-index:999999',
      'display:flex', 'align-items:center', 'gap:12px',
      'padding:10px 18px', 'border-radius:10px',
      'background:rgba(8,12,22,0.88)', 'border:1px solid rgba(251,191,36,0.55)',
      'box-shadow:0 12px 32px rgba(0,0,0,0.55)', 'backdrop-filter:blur(8px)',
      'color:#f8fafc', 'font:600 15px/1.35 Inter,system-ui,sans-serif',
      'pointer-events:none', 'transition:opacity 0.25s ease',
    ].join(';');
    bar.innerHTML = `<span style="padding:3px 9px;border-radius:6px;background:rgba(251,191,36,0.18);color:#fbbf24;font-size:12px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;">AssetBench</span><span id="ab-demo-text">Model Splitter — 3D Model Splitter &amp; Push-Fit</span>`;
    document.body.appendChild(bar);
  });

  const setCaption = async (txt) => {
    await page.evaluate((t) => {
      const el = document.getElementById('ab-demo-text');
      if (el) el.textContent = t;
    }, txt);
  };

  // Helper: smooth orbit drag on the 3D canvas
  const orbit = async (dx, dy, steps = 28) => {
    const box = await page.locator('canvas').first().boundingBox();
    if (!box) return;
    const cx = box.x + box.width * 0.52;
    const cy = box.y + box.height * 0.5;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(cx + (dx * i) / steps, cy + (dy * i) / steps);
      await page.waitForTimeout(28);
    }
    await page.mouse.up();
  };

  // Helper: smoothly animate a range slider by label match
  const slideRange = async (labelMatch, targetVal, steps = 18) => {
    const startVal = await page.evaluate((m) => {
      const inputs = [...document.querySelectorAll('input[type="range"]')];
      const inp = inputs.find((el) => (el.closest('label')?.textContent || '').includes(m)) || inputs[0];
      return inp ? Number(inp.value) : 0;
    }, labelMatch);

    for (let i = 1; i <= steps; i++) {
      const val = startVal + ((targetVal - startVal) * i) / steps;
      await page.evaluate(({ m, v }) => {
        const inputs = [...document.querySelectorAll('input[type="range"]')];
        const inp = inputs.find((el) => (el.closest('label')?.textContent || '').includes(m));
        if (!inp) return;
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(inp, String(Math.round(v * 10) / 10));
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      }, { m: labelMatch, v: val });
      await page.waitForTimeout(45);
    }
  };

  // Helper: click a button by exact or partial text
  const clickBtn = async (text) => {
    const btn = page.locator('button', { hasText: text }).first();
    if (await btn.count()) {
      await btn.click();
      await page.waitForTimeout(450);
    }
  };

  // Scene 1: Intro + smooth 3D orbit
  await setCaption('1. Inspect any 3D model in the browser (GLB / STL / OBJ)');
  await page.waitForTimeout(700);
  await orbit(160, -18, 32);
  await page.waitForTimeout(400);

  // Scene 2: Position the Cut Plane
  await setCaption('2. Position the cut plane & choose a cutter shape');
  await slideRange('Y Height', 95, 16);
  await page.waitForTimeout(250);
  await slideRange('Y Height', 52, 18);
  await page.waitForTimeout(300);
  await clickBtn('Hex');
  await page.waitForTimeout(450);
  await clickBtn('Plane');
  await page.waitForTimeout(400);

  // Scene 3: Split the Model
  await setCaption('3. Click "Split Model" to slice into clean 3D-printable parts');
  await clickBtn('Split Model');
  await page.waitForTimeout(2600);

  // Scene 4: Exploded View Separation + 3D Orbit
  await setCaption('4. Separate & inspect split parts with Exploded View');
  await slideRange('Exploded View', 55, 22);
  await page.waitForTimeout(500);
  await orbit(-190, 22, 36);
  await page.waitForTimeout(600);

  // Scene 5: Push-Fits Connectors Tab
  await setCaption('5. Add push-fit pegs & alignment connectors');
  await clickBtn('Push-Fits');
  await page.waitForTimeout(1800);

  // Scene 6: Inspect Tab
  await setCaption('6. Check part dimensions, fit & printability');
  await clickBtn('Inspect');
  await page.waitForTimeout(1500);

  // Scene 7: Export Tab
  await setCaption('7. Export ready-to-print parts (.ZIP / STL / GLB) — assetbench.co.uk/model-splitter');
  await clickBtn('Export');
  await page.waitForTimeout(2000);

  await context.close();
  webmPath = await video.path();
} finally {
  await browser.close();
  server.close();
}

// Encode crisp H.264 MP4 (universally playable in Windows, Discord, X, YouTube, browsers)
execFileSync('ffmpeg', [
  '-y',
  '-i', webmPath,
  '-c:v', 'libx264',
  '-preset', 'medium',
  '-crf', '18',
  '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart',
  '-r', '30',
  OUT_MP4,
], { stdio: 'inherit' });

fs.rmSync(TMP_DIR, { recursive: true, force: true });
const mb = (fs.statSync(OUT_MP4).size / 1048576).toFixed(2);
console.log(`DONE: ${OUT_MP4} (${mb} MB)`);
