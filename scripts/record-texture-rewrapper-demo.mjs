// Records BOTH:
//   1) public/media/clips/texture-rewrapper.mp4  — 6-second crisp silent looping preview clip for the tool card & ToolClip
//   2) texture-rewrapper-usage-demo.mp4          — ~14-second captioned usage demo video in workspace root
// Also captures verification screenshots of / (2nd place) and /texture-rewrapper to scratch/!
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const DIST = path.resolve('dist');
const TMP_DIR = path.resolve('scripts/.tmp-tr-video');
const OUT_CLIP = path.resolve('public/media/clips/texture-rewrapper.mp4');
const OUT_DEMO = path.resolve('texture-rewrapper-usage-demo.mp4');
const SHOT_DIR = path.resolve('C:/Users/samwa/.gemini/antigravity-cli/brain/71db6f9e-a9e9-4525-872a-4e96192f860f/scratch');
fs.mkdirSync(TMP_DIR, { recursive: true });
fs.mkdirSync(SHOT_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
};

const server = http.createServer((req, res) => {
  const u = (req.url || '/').split('?')[0];
  if (u.startsWith('/api/')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{}');
    return;
  }
  let fp = path.join(DIST, u === '/' ? 'index.html' : u);
  if (fs.existsSync(fp) && fs.statSync(fp).isDirectory()) fp = path.join(fp, 'index.html');
  if (!fs.existsSync(fp) && !path.extname(fp) && fs.existsSync(`${fp}.html`)) fp = `${fp}.html`;
  if (!fs.existsSync(fp)) fp = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const BASE = `http://127.0.0.1:${port}`;

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

const orbit = async (page, dx, dy, steps = 20) => {
  const box = await page.locator('#rw-canvas-wrap canvas').first().boundingBox();
  if (!box) return;
  const cx = box.x + box.width * 0.5;
  const cy = box.y + box.height * 0.48;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(cx + (dx * i) / steps, cy + (dy * i) / steps);
    await page.waitForTimeout(25);
  }
  await page.mouse.up();
};

const setSlider = async (page, selector, targetVal, steps = 12) => {
  const startVal = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    return el ? Number(el.value) : 0;
  }, selector);
  for (let i = 1; i <= steps; i++) {
    const val = Math.round(startVal + ((targetVal - startVal) * i) / steps);
    await page.evaluate(({ sel, v }) => {
      const el = document.querySelector(sel);
      if (!el) return;
      el.value = String(v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, { sel: selector, v: val });
    await page.waitForTimeout(30);
  }
};

let clipWebm = '';
let demoWebm = '';

try {
  // ── 1. Record 6-second crisp silent looping site preview clip (1280x720) ──
  {
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: { dir: TMP_DIR, size: { width: 1280, height: 720 } },
    });
    const page = await ctx.newPage();
    const video = page.video();

    await page.goto(`${BASE}/tools/texture-rewrapper/index.html`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);

    // Enable 360 spin so the helmet rotates smoothly throughout the clip!
    await page.locator('#rw-spin-btn').click();
    await page.waitForTimeout(450);

    // Cycle swiftly through seamless textures so every second pops visually
    for (let i = 0; i < 6; i++) {
      await page.locator('#rw-next-tex').click();
      await page.waitForTimeout(620);
    }
    // Scale pulse + Triplanar showcase
    await setSlider(page, '#rw-scale', 180, 10);
    await page.locator('[data-uv-proj="box"]').click();
    await page.waitForTimeout(650);
    // Pick Brushed Brass / Damascus & apply rich tint
    await page.locator('#rw-next-tex').click();
    await page.waitForTimeout(600);

    await ctx.close();
    clipWebm = await video.path();
  }

  // ── 2. Record ~14-second captioned usage demo video (1280x720) ──
  {
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: { dir: TMP_DIR, size: { width: 1280, height: 720 } },
    });
    const page = await ctx.newPage();
    const video = page.video();

    await page.goto(`${BASE}/tools/texture-rewrapper/index.html`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1100);

    await page.evaluate(() => {
      const bar = document.createElement('div');
      bar.id = 'ab-demo-caption';
      bar.style.cssText = [
        'position:fixed', 'left:24px', 'bottom:18px', 'z-index:999999',
        'display:flex', 'align-items:center', 'gap:12px',
        'padding:9px 16px', 'border-radius:10px',
        'background:rgba(7,9,15,0.92)', 'border:1px solid rgba(242,182,50,0.65)',
        'box-shadow:0 12px 32px rgba(0,0,0,0.6)', 'backdrop-filter:blur(8px)',
        'color:#f4f6fb', 'font:600 14px/1.35 "Plus Jakarta Sans",system-ui,sans-serif',
        'pointer-events:none',
      ].join(';');
      bar.innerHTML = '<span style="padding:3px 9px;border-radius:6px;background:rgba(242,182,50,0.18);color:#F2B632;font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;">AssetBench</span><span id="ab-demo-text">Texture Rewrapper — Seamless 3D Material Changer</span>';
      document.body.appendChild(bar);
    });

    const setCaption = async (txt) => {
      await page.evaluate((t) => {
        const el = document.getElementById('ab-demo-text');
        if (el) el.textContent = t;
      }, txt);
    };

    // Scene 1: 3D Viewport + Orbit
    await setCaption('1. Drop any GLB, glTF, OBJ or FBX model — or pick a studio preset');
    await orbit(page, 130, -14, 24);
    await page.waitForTimeout(350);

    // Scene 2: Optical Fisheye Lens cycling
    await setCaption('2. Flick seamless PBR textures in the Optical Fisheye Lens');
    await page.locator('#rw-spin-btn').click();
    for (let i = 0; i < 4; i++) {
      await page.locator('#rw-next-tex').click();
      await page.waitForTimeout(580);
    }

    // Scene 3: Texture Library Grid popup
    await setCaption('3. Browse the Texture Library Grid or drop your own PNG / JPG / WebP');
    await page.locator('#rw-mode-grid').click();
    await page.waitForTimeout(1050);
    await page.locator('[data-grid-pick="6"]').click(); // Noir Gold Marble
    await page.waitForTimeout(750);

    // Scene 4: Wrap Scale, Mirror & Triplanar projection
    await setCaption('4. Dial Wrap Scale, Mirror tiling & UV / Triplanar / Cylinder projection');
    await setSlider(page, '#rw-scale', 195, 14);
    await page.locator('#rw-mirror-btn').click();
    await page.waitForTimeout(450);
    await page.locator('[data-uv-proj="box"]').click();
    await page.waitForTimeout(700);

    // Scene 5: Per-part targeting + Tint + PBR sliders
    await setCaption('5. Target individual parts, tint colour, roughness, metallic & auto normal bump');
    await page.locator('#rw-guide-btn').click();
    await page.waitForTimeout(750);
    const partBtns = page.locator('[data-zone-pick]');
    if ((await partBtns.count()) > 2) {
      await partBtns.nth(2).click();
      await page.waitForTimeout(300);
    }
    await page.locator('[data-grid-pick], #rw-next-tex').last().click().catch(() => {});
    await page.locator('#rw-next-tex').click();
    await page.waitForTimeout(450);
    await page.locator('[data-tint-hex="#E09E32"]').click();
    await page.waitForTimeout(450);
    await setSlider(page, '#rw-metal', 92, 10);
    await setSlider(page, '#rw-rough', 22, 10);
    await page.waitForTimeout(500);

    // Scene 6: Studio scene + Export ready
    await setCaption('6. Export wrapped GLB or Texture Pack (.ZIP) — assetbench.co.uk/texture-rewrapper');
    await page.locator('#rw-scene-btn').click();
    await page.waitForTimeout(1400);

    await ctx.close();
    demoWebm = await video.path();
  }

  // ── 3. Capture verification screenshots of / and /texture-rewrapper ──
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    // Dismiss welcome popup via localStorage so screenshots show the clean site
    await page.addInitScript(() => {
      try {
        localStorage.setItem('ab_what_is_seen', '1');
        localStorage.setItem('ab_seasonal_promo_dismissed_v1', String(Date.now()));
        localStorage.setItem('ab-tour-texture-rewrapper-v1', 'done');
      } catch {}
    });

    await page.goto(`${BASE}/`, { waitUntil: 'load' });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: path.join(SHOT_DIR, 'verify-home.png'), fullPage: false });

    await page.goto(`${BASE}/texture-rewrapper`, { waitUntil: 'load' });
    await page.waitForTimeout(2600);
    await page.screenshot({ path: path.join(SHOT_DIR, 'verify-tool.png'), fullPage: false });

    // Check zero broken images on /
    await page.goto(`${BASE}/`, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    const check = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.bento-card')].slice(0, 5).map((c) => ({
        href: c.getAttribute('href'),
        name: c.querySelector('.bento-card__name')?.textContent?.trim(),
        sticker: c.querySelector('.bento-card__sticker')?.textContent?.trim() || null,
        img: c.querySelector('.bento-card__still')?.getAttribute('src'),
        imgOk: c.querySelector('.bento-card__still')?.naturalWidth > 0,
      }));
      return { topCards: cards };
    });
    console.log('HOMEPAGE TOP 5 CARDS:', JSON.stringify(check, null, 2));
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}

// Trim initial ~0.9s load settling and encode crisp 5.5s looping site clip (H.264, silent, faststart)
execFileSync('ffmpeg', [
  '-y',
  '-ss', '1.1',
  '-i', clipWebm,
  '-t', '5.5',
  '-an',
  '-c:v', 'libx264',
  '-preset', 'medium',
  '-crf', '22',
  '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart',
  '-r', '30',
  OUT_CLIP,
], { stdio: 'inherit' });

// Encode full captioned usage demo MP4
execFileSync('ffmpeg', [
  '-y',
  '-ss', '0.9',
  '-i', demoWebm,
  '-an',
  '-c:v', 'libx264',
  '-preset', 'medium',
  '-crf', '19',
  '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart',
  '-r', '30',
  OUT_DEMO,
], { stdio: 'inherit' });

fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log(`CLIP: ${OUT_CLIP} (${(fs.statSync(OUT_CLIP).size / 1048576).toFixed(2)} MB)`);
console.log(`DEMO: ${OUT_DEMO} (${(fs.statSync(OUT_DEMO).size / 1048576).toFixed(2)} MB)`);
