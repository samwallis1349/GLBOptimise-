// Records BOTH:
//   1) optimise-glb-usage-demo.mp4 — crisp ~15s high-motion captioned usage walkthrough video (1280x720)
//   2) optimise-glb-ad.mp4 & public/media/clips/optimise-glb.mp4 (+ .webp poster) — crisp ~7s looping promo clip
// Records separate active clips (zero frozen WASM wait frames) + continuous smooth scroll & 3D model orbit!
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const requireAB = createRequire(path.resolve('package.json'));
let chromium;
try {
  ({ chromium } = requireAB('playwright'));
} catch {
  const requireHab = createRequire('C:/Users/samwa/OneDrive/Desktop/FSN/unix-habitat/package.json');
  ({ chromium } = requireHab('playwright'));
}

const DIST = path.resolve('dist');
const TMP_DIR = path.resolve('scripts/.tmp-opt-video');
const OUT_DEMO = path.resolve('optimise-glb-usage-demo.mp4');
const OUT_AD = path.resolve('optimise-glb-ad.mp4');
const OUT_CLIP = path.resolve('public/media/clips/optimise-glb.mp4');
const OUT_POSTER = path.resolve('public/media/clips/optimise-glb.webp');
const SHOT_DIR = 'C:/Users/samwa/.gemini/antigravity-cli/brain/271990a5-bf55-4b71-bf5e-f59a6f27f52e/scratch/opt-video-frames';
const SAMPLE_GLB = path.resolve('public/hero/downloads/rusted-colossus.glb');

fs.rmSync(TMP_DIR, { recursive: true, force: true });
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
  if (u === '/vault/models/runestone-guardian.glb') {
    res.writeHead(404);
    res.end();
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

const initCleanPage = () => {
  try {
    localStorage.setItem('ab_what_is_seen', '1');
    localStorage.setItem('ab_ext_launch_seen', '1');
    localStorage.setItem('ab_extension_promo_seen', '1');
    localStorage.setItem('ab_seasonal_promo_dismissed_v1', String(Date.now()));
    localStorage.setItem('ab_all_tools_popup_dismissed_at', String(Date.now()));
    localStorage.setItem('ab-tour-optimise-glb-v1', 'done');
    localStorage.setItem('ab-cookie-consent', 'accepted');
    localStorage.setItem('ab_privacy_dismissed', '1');
  } catch {}
};

const injectCleanStageStyles = async (page) => {
  await page.addStyleTag({
    content: `
      .ab-float-rail, .ab-floating-widget, .ab-rail, .site-cookie-banner, .cookie-banner,
      .ab-privacy-bar, .ab-tour, .ab-studio-tour, .promo-ribbon, .site-banner,
      [class*="promo-bar"], [class*="cookie"], [class*="floating-rail"], [class*="tool-rail"],
      .ab-side-card, #ab-side-widget, .tool-prelude,
      [role="dialog"], [aria-modal="true"], .modal, .modal-overlay, .modal-backdrop,
      .ext-promo-modal, [id*="modal"], [class*="ext-popup"], [class*="promo-modal"] { display: none !important; }
      #ab-demo-cap {
        position: fixed; left: 50%; bottom: 18px; transform: translateX(-50%);
        z-index: 999999; max-width: 92%;
        padding: 11px 22px; border-radius: 12px;
        background: rgba(8, 12, 22, 0.94);
        border: 1.5px solid rgba(239, 68, 68, 0.8);
        box-shadow: 0 10px 32px rgba(0, 0, 0, 0.68);
        color: #f8fafc; font: 700 17px/1.35 system-ui, -apple-system, sans-serif;
        letter-spacing: -0.01em; text-align: center;
      }
      #ab-demo-cap em { color: #f87171; font-style: normal; }
    `,
  });
};

const hideFloatingChrome = async (page) => {
  await page.evaluate(() => {
    const clean = () => {
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        if (cs.position === 'fixed' && el.id !== 'ab-demo-cap') {
          const txt = (el.textContent || '').toLowerCase();
          if (/featured tool|cookieless|try every tool|5 free downloads|chrome extension|inspect any glb/.test(txt) || el.getBoundingClientRect().width < 320 || cs.inset === '0px') {
            el.style.setProperty('display', 'none', 'important');
          }
        }
      }
    };
    clean();
    if (!window.__abDemoCleaner) {
      window.__abDemoCleaner = new MutationObserver(clean);
      window.__abDemoCleaner.observe(document.body, { childList: true, subtree: true });
    }
  });
};

const setCaption = async (page, text) => {
  await page.evaluate((t) => {
    let el = document.getElementById('ab-demo-cap');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ab-demo-cap';
      document.body.appendChild(el);
    }
    el.innerHTML = t;
  }, text);
};

const smoothScrollTo = async (page, targetY, durationMs = 1400) => {
  await page.evaluate(({ y, dur }) => new Promise((resolve) => {
    const start = window.scrollY;
    const t0 = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      window.scrollTo(0, start + (y - start) * ease);
      if (p < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  }), { y: targetY, dur: durationMs });
};

const orbitCanvas = async (page, locator, dx = 180, dy = -12, steps = 36) => {
  const box = await locator.boundingBox();
  if (!box || box.width < 40) return;
  const cx = box.x + box.width * 0.5;
  const cy = box.y + box.height * 0.5;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(cx + (dx * i) / steps, cy + (dy * i) / steps);
    await page.waitForTimeout(28);
  }
  await page.mouse.up();
};

let rawWebm = '';
let tClip1Start = 0;
let tClip1End = 0;
let tClip2Start = 0;
let tClip2End = 0;

try {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: TMP_DIR, size: { width: 1280, height: 720 } },
  });
  const page = await ctx.newPage();
  await page.addInitScript(initCleanPage);
  const video = page.video();
  const t0 = Date.now();

  await page.goto(`${BASE}/optimise-glb`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#optimise-btn', { timeout: 20000 });
  await injectCleanStageStyles(page);
  await page.waitForTimeout(600);
  await hideFloatingChrome(page);
  await page.evaluate(() => window.scrollTo(0, 0));

  // === ACTIVE SEGMENT 1: Intro + Preset Switch + Drop 327,946-tri model + Start Pipeline ===
  tClip1Start = (Date.now() - t0) / 1000;
  await setCaption(page, '<em>1.</em> Asset Bench Optimise GLB — Environment Pipeline in your browser');

  // Gently pan down slightly while clicking through presets for live motion
  await smoothScrollTo(page, 120, 900);
  const presets = page.locator('.preset-card, [data-preset]');
  const presetCount = await presets.count();
  if (presetCount >= 3) {
    await presets.nth(1).click().catch(() => {});
    await page.waitForTimeout(350);
    await presets.nth(2).click().catch(() => {});
    await page.waitForTimeout(350);
    await presets.nth(0).click().catch(() => {});
  }
  await setCaption(page, '<em>2.</em> Drop high-poly GLB — Rusted Colossus (327,946 tris · 7.4 MB)');
  await page.locator('input[type="file"]').first().setInputFiles(SAMPLE_GLB);

  await page.waitForFunction(() => {
    const txt = document.body.innerText || '';
    return /327,946|rusted-colossus/i.test(txt) && !document.getElementById('optimise-btn')?.disabled;
  }, undefined, { timeout: 30000 });

  await smoothScrollTo(page, 460, 1100);
  await setCaption(page, '<em>3.</em> Running Environment Pipeline: decimate, KTX2 Basis, LODs & merge');
  await page.click('#optimise-btn');
  await smoothScrollTo(page, 620, 1400);
  tClip1End = (Date.now() - t0) / 1000;

  // === WAIT FOR WASM PIPELINE (cut out completely from final video!) ===
  await page.waitForTimeout(1000);
  await page.waitForFunction(() => {
    const running = /Running Pipeline/i.test(document.getElementById('optimise-btn')?.textContent || '');
    const doneBadges = [...document.querySelectorAll('.pipeline-stage__badge, .stage-badge, span')].filter((el) => el.textContent?.trim() === 'Done').length;
    return !running && doneBadges >= 3;
  }, undefined, { timeout: 120000 });
  await page.waitForTimeout(800);

  // === ACTIVE SEGMENT 2: Completed Environment Pipeline + Continuous 3D Before/After Orbit + Download ===
  const pipeY = await page.evaluate(() => {
    const el = document.getElementById('pipeline-panel') || document.querySelector('.pipeline-view');
    return el ? Math.max(0, el.getBoundingClientRect().top + window.scrollY - 76) : 580;
  });
  await page.evaluate((y) => window.scrollTo(0, y), pipeY);
  await page.waitForTimeout(200);

  tClip2Start = (Date.now() - t0) / 1000;
  await setCaption(page, '<em>4.</em> Decimated + KTX2 Basis + LOD1/LOD2 — Three.js, Desktop & Mobile ready');
  await smoothScrollTo(page, pipeY + 340, 2400);

  // Scroll cleanly onto the Before / After 3D canvases and orbit BOTH!
  const resY = await page.evaluate((py) => {
    const el = document.getElementById('results-panel') || document.querySelector('.results-panel, .comparison-grid');
    return el ? Math.max(0, el.getBoundingClientRect().top + window.scrollY - 78) : py + 520;
  }, pipeY);
  await smoothScrollTo(page, resY, 1300);

  await setCaption(page, '<em>5.</em> Inspect live 3D Before vs After — download GLB or full LOD Pack ZIP');
  const canvases = page.locator('#results-panel canvas, .results-panel canvas, canvas');
  const cCount = await canvases.count();
  if (cCount >= 2) {
    await orbitCanvas(page, canvases.nth(1), 210, -14, 38);
    await orbitCanvas(page, canvases.nth(0), -180, 10, 32);
  } else if (cCount === 1) {
    await orbitCanvas(page, canvases.nth(0), 220, -14, 42);
  }
  await smoothScrollTo(page, resY - 80, 1100);
  await setCaption(page, '<em>Try the live 328k-tri demo free</em> — <em>assetbench.co.uk/optimise-glb</em>');
  if (cCount >= 2) {
    await orbitCanvas(page, canvases.nth(1), -170, 8, 30);
  } else {
    await smoothScrollTo(page, pipeY + 120, 1200);
  }
  tClip2End = (Date.now() - t0) / 1000;

  await ctx.close();
  rawWebm = await video.path();
} finally {
  await browser.close();
  server.close();
}

console.log(`ACTIVE SEGMENTS: seg1=${tClip1Start.toFixed(2)}..${tClip1End.toFixed(2)}s, seg2=${tClip2Start.toFixed(2)}..${tClip2End.toFixed(2)}s`);

// Splice active segment 1 + active segment 2 seamlessly (ZERO frozen wait frames!)
const filter = `[0:v]trim=${tClip1Start.toFixed(2)}:${tClip1End.toFixed(2)},setpts=PTS-STARTPTS[v0];`
  + `[0:v]trim=${tClip2Start.toFixed(2)}:${tClip2End.toFixed(2)},setpts=PTS-STARTPTS[v1];`
  + `[v0][v1]concat=n=2:v=1:a=0,fps=30[vout]`;

execFileSync('ffmpeg', [
  '-y', '-i', rawWebm,
  '-filter_complex', filter, '-map', '[vout]',
  '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
  OUT_DEMO,
], { stdio: 'inherit' });

// 7s looping ad/site clip from the lively 3D before/after segment
const adStart = Math.max(tClip2Start, tClip2End - 7.4);
execFileSync('ffmpeg', [
  '-y', '-ss', adStart.toFixed(2), '-i', rawWebm, '-t', '7.0',
  '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '21',
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-r', '30',
  OUT_AD,
], { stdio: 'inherit' });

fs.copyFileSync(OUT_AD, OUT_CLIP);
execFileSync('ffmpeg', [
  '-y', '-ss', '2.5', '-i', OUT_CLIP, '-vframes', '1', '-c:v', 'libwebp', '-quality', '88', OUT_POSTER,
], { stdio: 'ignore' });

const probeDur = (file) => Number(execFileSync('ffprobe', [
  '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', file,
]).toString().trim()) || 0;

const finalDur = probeDur(OUT_DEMO);
for (const [label, frac] of [['frame1', 0.12], ['frame2', 0.42], ['frame3', 0.68], ['frame4', 0.90]]) {
  const ts = Math.max(0.3, finalDur * frac).toFixed(2);
  execFileSync('ffmpeg', ['-y', '-ss', ts, '-i', OUT_DEMO, '-vframes', '1', path.join(SHOT_DIR, `${label}.png`)], { stdio: 'ignore' });
}

fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log(`USAGE_DEMO: ${OUT_DEMO} (${(fs.statSync(OUT_DEMO).size / 1048576).toFixed(2)} MB, ${finalDur.toFixed(1)}s)`);
console.log(`AD_VIDEO:   ${OUT_AD} (${(fs.statSync(OUT_AD).size / 1048576).toFixed(2)} MB)`);
