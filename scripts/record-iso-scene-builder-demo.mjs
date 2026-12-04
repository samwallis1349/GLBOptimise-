// Records the Iso Scene Builder preview clip:
//   public/media/clips/iso-scene-builder.mp4  (1920 × 1080, 5 s, silent, H.264)
//   public/media/clips/iso-scene-builder.webp (poster: the finished scene)
//
// Drives the real tool at /iso-scene-builder: uploads a small set of
// isometric sprites (drawn here on a canvas: grass / sand / water blocks, a
// cottage, trees, a boulder) through the "Add PNGs" input, lays out an island
// off camera, then records the user dragging objects from the bank onto the
// grid, Alt-drag copying a tree and downloading the scene PNG.
//
// Frames come from a CDP screencast (high-quality JPEG with timestamps), not
// Playwright's VP8 recorder, so the result stays sharp.
//
//   node scripts/record-iso-scene-builder-demo.mjs [baseUrl]
//   (default base http://localhost:5190; needs the dev server running)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const BASE = process.argv[2] || 'http://localhost:5190';
const OUT_MP4 = path.resolve('public/media/clips/iso-scene-builder.mp4');
const OUT_WEBP = path.resolve('public/media/clips/iso-scene-builder.webp');
const TMP_DIR = path.resolve('scripts/.tmp-isb-video');
const CLIP_SECONDS = 5;
const VIEW = { width: 1440, height: 810, scale: 4 / 3 }; // → 1920 × 1080 device pixels
const TILE = 128;

fs.rmSync(TMP_DIR, { recursive: true, force: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

// ---------------------------------------------------------------- sprites
/** Runs in the page: draws each isometric sprite and returns PNG data URLs. */
function drawSprites(tile) {
  const out = {};
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const make = (w, h, draw) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    draw(g);
    return c.toDataURL('image/png');
  };
  const poly = (g, pts, fill) => {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts.slice(1)) g.lineTo(p[0], p[1]);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
  };
  const W = tile, H2 = tile / 2, D = 22;

  // Ground blocks: top diamond W × W/2 plus a D px deep side.
  const block = (top1, top2, left, right, lip, dots) => make(W, H2 + D, (g) => {
    const topPts = [[W / 2, 0], [W, H2 / 2], [W / 2, H2], [0, H2 / 2]];
    poly(g, [[0, H2 / 2], [W / 2, H2], [W / 2, H2 + D], [0, H2 / 2 + D]], left);
    poly(g, [[W / 2, H2], [W, H2 / 2], [W, H2 / 2 + D], [W / 2, H2 + D]], right);
    if (lip) {
      poly(g, [[0, H2 / 2], [W / 2, H2], [W / 2, H2 + 6], [0, H2 / 2 + 6]], lip[0]);
      poly(g, [[W / 2, H2], [W, H2 / 2], [W, H2 / 2 + 6], [W / 2, H2 + 6]], lip[1]);
    }
    const grad = g.createLinearGradient(0, 0, W, H2);
    grad.addColorStop(0, top1); grad.addColorStop(1, top2);
    poly(g, topPts, grad);
    g.save();
    g.beginPath();
    g.moveTo(...topPts[0]); topPts.slice(1).forEach((p) => g.lineTo(...p)); g.closePath();
    g.clip();
    for (let i = 0; i < 26; i++) {
      const x = rand() * W, y = rand() * H2;
      g.fillStyle = dots[i % dots.length];
      g.beginPath(); g.ellipse(x, y, 2 + rand() * 3, 1 + rand() * 1.5, 0, 0, Math.PI * 2); g.fill();
    }
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,0.16)';
    g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, H2 / 2); g.lineTo(W / 2, 0); g.lineTo(W, H2 / 2); g.stroke();
  });
  out['grass-block'] = block('#8fd16a', '#5fae48', '#6b4a30', '#523722', ['#4f9a3c', '#3f8531'], ['#a6e07e', '#4f9a3c', '#c3ec8f']);
  out['sand-block'] = block('#f0d79a', '#d9b56e', '#a37a45', '#86612f', ['#c9a35d', '#b08a4a'], ['#fbe7b5', '#c9a35d']);
  out['water-block'] = block('#5cc4ec', '#2f8fd0', '#22609a', '#184b7c', null, ['#9be3ff', '#bdf0ff', '#3aa3df']);

  // Pine tree, ground point at the trunk base.
  out['pine-tree'] = make(84, 156, (g) => {
    g.fillStyle = '#6e4526'; g.fillRect(37, 118, 10, 34);
    g.fillStyle = '#56351c'; g.fillRect(42, 118, 5, 34);
    const tiers = [[124, 40, 44], [96, 34, 40], [70, 27, 36]];
    for (const [base, half, height] of tiers) {
      poly(g, [[42, base - height], [42 - half, base], [42, base + 6]], '#3f9b4c');
      poly(g, [[42, base - height], [42 + half, base], [42, base + 6]], '#2b7438');
    }
    poly(g, [[42, 26], [35, 38], [42, 36]], '#58b863');
  });

  // Round oak.
  out['oak-tree'] = make(112, 148, (g) => {
    g.fillStyle = '#74492a'; g.fillRect(50, 92, 12, 54);
    g.fillStyle = '#5a3820'; g.fillRect(56, 92, 6, 54);
    const blob = (x, y, r, c1, c2) => {
      const gr = g.createRadialGradient(x - r * 0.4, y - r * 0.5, r * 0.2, x, y, r);
      gr.addColorStop(0, c1); gr.addColorStop(1, c2);
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    };
    blob(34, 78, 26, '#7ccf5b', '#2f7a35');
    blob(78, 76, 27, '#6fc552', '#2a6f30');
    blob(56, 48, 34, '#8fdc68', '#33833a');
    blob(56, 86, 24, '#69bd4e', '#2c7232');
  });

  // Cottage: walls on a 100 × 50 footprint, hip roof, door and windows.
  out.cottage = make(128, 156, (g) => {
    const F = [64, 150], R = [114, 125], L = [14, 125], h = 52;
    const up = (p, d = h) => [p[0], p[1] - d];
    const B = [64, 100];
    poly(g, [L, F, up(F), up(L)], '#f1e2c4');
    poly(g, [F, R, up(R), up(F)], '#cdb48d');
    // windows on the left wall, door on the right wall
    const onLeft = (t, v) => [L[0] + (F[0] - L[0]) * t, L[1] + (F[1] - L[1]) * t - v];
    poly(g, [onLeft(0.2, 20), onLeft(0.42, 20), onLeft(0.42, 38), onLeft(0.2, 38)], '#3c6f9e');
    poly(g, [onLeft(0.58, 20), onLeft(0.8, 20), onLeft(0.8, 38), onLeft(0.58, 38)], '#3c6f9e');
    const onRight = (t, v) => [F[0] + (R[0] - F[0]) * t, F[1] + (R[1] - F[1]) * t - v];
    poly(g, [onRight(0.38, 0), onRight(0.62, 0), onRight(0.62, 32), onRight(0.38, 32)], '#7a4a2a');
    const o = 7; // eave overhang
    const tF = [64, F[1] - h + o], tL = [L[0] - o * 1.6, L[1] - h], tR = [R[0] + o * 1.6, R[1] - h];
    const apex = [64, 30];
    poly(g, [tL, tF, apex], '#d0583e');
    poly(g, [tF, tR, apex], '#a33d2b');
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(...tF); g.lineTo(...apex); g.stroke();
    g.fillStyle = '#8a8178'; g.fillRect(80, 40, 10, 20);
    g.fillStyle = '#6b635b'; g.fillRect(86, 40, 4, 20);
    void B;
  });

  // Boulder.
  out.boulder = make(76, 58, (g) => {
    poly(g, [[8, 44], [16, 20], [36, 8], [56, 14], [70, 34], [62, 50], [36, 56], [14, 52]], '#8f98a6');
    poly(g, [[36, 8], [56, 14], [70, 34], [62, 50], [44, 40]], '#6b7482');
    poly(g, [[8, 44], [16, 20], [36, 8], [30, 30]], '#aab3c0');
  });

  // Flower patch.
  out.flowers = make(72, 44, (g) => {
    g.fillStyle = '#3f8a35';
    g.beginPath(); g.ellipse(36, 30, 30, 12, 0, 0, Math.PI * 2); g.fill();
    const cols = ['#ff6b8b', '#ffd34e', '#ffffff', '#c58bff'];
    for (let i = 0; i < 14; i++) {
      const a = rand() * Math.PI * 2, r = rand();
      const x = 36 + Math.cos(a) * 24 * r, y = 28 + Math.sin(a) * 9 * r;
      g.fillStyle = cols[i % cols.length];
      g.beginPath(); g.arc(x, y, 3.2, 0, Math.PI * 2); g.fill();
    }
  });
  return out;
}

// ---------------------------------------------------------------- browser
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: VIEW.width, height: VIEW.height },
  deviceScaleFactor: VIEW.scale,
  acceptDownloads: true,
});
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('ab_what_is_seen', '1');
    localStorage.setItem('ab_ext_launch_seen', '1');
    localStorage.setItem('ab_extension_promo_seen', '1');
    localStorage.setItem('assetbench_ext_launch_v1', String(Date.now()));
    localStorage.setItem('ab_seasonal_promo_dismissed_v1', String(Date.now()));
    localStorage.setItem('ab_all_tools_popup_dismissed_at', String(Date.now()));
    localStorage.setItem('ab-tour-iso-scene-builder-v1', 'done');
  } catch {}
});
// No sample coin: the demo uses its own isometric sprites.
await ctx.route('**/vault/garden-coin.webp', (route) => route.fulfill({ status: 404, body: '' }));

const page = await ctx.newPage();

// Sprites
await page.goto('about:blank');
const sprites = await page.evaluate(drawSprites, TILE);

await page.goto(`${BASE}/iso-scene-builder`, { waitUntil: 'load' });
await page.waitForSelector('.isb-page [data-canvas]');
await page.waitForFunction(() => /bank/i.test(document.querySelector('.isb-status')?.textContent || '') && !/Loading/.test(document.querySelector('.isb-status').textContent));

// Strip site chrome so only the tool shows, and frame it to the viewport.
await page.addStyleTag({
  content: `
    body > *:not(#app):not(script):not(style):not(#isb-demo-cursor) { display: none !important; }
    #app > *:not(main), main:not(.isb-page) > *:not(.isb-page) { display: none !important; }
    html, body { background: #0a0f1a !important; overflow: hidden !important; }
    main, #app { margin: 0 !important; padding: 0 !important; }
    .isb-page { max-width: 1400px !important; margin: 0 auto !important; padding: 18px 20px 0 !important; }
    .isb-heading { margin-bottom: 6px !important; }
    .isb-heading h1 { font-size: 40px !important; margin: 4px 0 4px !important; }
    .isb-heading p:not(.isb-eyebrow) { margin: 0 !important; font-size: 15px !important; }
    .isb-status { margin: 4px 0 12px !important; }
    .isb-workspace { grid-template-columns: 250px minmax(0,1fr) 290px !important; }
    .isb-stage { height: 548px !important; }
    .isb-keys { display: none !important; }
    .isb-bank-list { max-height: 340px !important; }
    .isb-side { max-height: 602px; overflow-y: auto; scrollbar-width: none; }
    .isb-stage:focus-visible, .isb-stage:focus { box-shadow: none !important; outline: none !important; }
    ::selection { background: transparent; }
  `,
});
await page.evaluate(() => {
  for (const el of document.querySelectorAll('body > *')) {
    if (el.id === 'app' || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') continue;
    el.remove();
  }
  window.scrollTo(0, 0);
});

// Upload sprites one by one (newest shows first in the bank, so go in reverse).
const bankOrder = ['cottage', 'pine-tree', 'oak-tree', 'boulder', 'flowers', 'grass-block', 'sand-block', 'water-block'];
for (const name of [...bankOrder].reverse()) {
  const buffer = Buffer.from(sprites[name].split(',')[1], 'base64');
  await page.locator('.isb-page [data-file]').setInputFiles({ name: `${name}.png`, mimeType: 'image/png', buffer });
  await page.waitForFunction((n) => [...document.querySelectorAll('.isb-obj span')].some((s) => s.textContent === n), name);
  await page.waitForTimeout(15);
}

// Grid settings: 128 px tiles, solid background.
await page.selectOption('.isb-page [data-tile]', String(TILE));
await page.selectOption('.isb-page [data-bg]', 'colour');
await page.locator('.isb-page [data-bg-colour]').evaluate((el) => { el.value = '#141c2b'; el.dispatchEvent(new Event('input', { bubbles: true })); });
// Fit on an empty scene resets the view to zoom 1, pan (w/2, h/3).
await page.click('.isb-page [data-fit]');
await page.waitForTimeout(100);

const stageBox = await page.locator('.isb-page [data-stage]').boundingBox();
const view = { zoom: 1, panX: stageBox.width / 2, panY: stageBox.height / 3 };
// Shift the view down a little with the zoom buttons' deterministic maths? Keep zoom 1, pan by dragging empty space.
const screenOf = (gx, gy) => {
  const wx = (gx - gy) * TILE / 2;
  const wy = (gx + gy + 1) * TILE / 4;
  return { x: stageBox.x + view.panX + wx * view.zoom, y: stageBox.y + view.panY + wy * view.zoom };
};

// Pan the view down so the island sits in the middle of the stage.
{
  const from = { x: stageBox.x + 30, y: stageBox.y + stageBox.height - 30 };
  const dy = 70;
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + dy, { steps: 4 });
  await page.mouse.up();
  view.panY += dy;
  // Pan release on empty space with movement keeps selection state unchanged.
}

const bankTile = (name) => page.locator(`.isb-obj:has(span:text-is("${name}"))`);

/** HTML5 drag from the bank onto grid cell (gx, gy). */
async function dropFromBank(name, gx, gy, { steps = 1 } = {}) {
  const target = screenOf(gx, gy);
  await bankTile(name).scrollIntoViewIfNeeded();
  const src = await bankTile(name).boundingBox();
  await page.mouse.move(src.x + src.width / 2, src.y + src.width / 2);
  await page.mouse.down();
  await page.mouse.move(src.x + src.width / 2 + 12, src.y + src.width / 2 + 4, { steps: 2 });
  await page.mouse.move(target.x, target.y, { steps });
  await page.mouse.up();
}

/** Sets the selected object's ground point (applies to every copy of it). */
async function setAnchor(ax, ay) {
  await page.evaluate(([x, y]) => {
    const page = document.querySelector('.isb-page');
    page.querySelector('.isb-anchor').open = true;
    for (const [sel, v] of [['[data-ax]', x], ['[data-ay]', y]]) {
      const el = page.querySelector(sel);
      el.value = String(v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    page.querySelector('.isb-anchor').open = false;
  }, [ax, ay]);
}

// ---- Build the island off camera (all through the tool's own UI) ----
// Ground blocks: ground point on the centre of the top face, layer −1 so props always draw on top.
const groundAnchorY = Math.round(((TILE / 4) / (TILE / 2 + 22)) * 1000) / 10; // top-face centre / height
const map = [
  // gy −2 … 2 (rows), gx −2 … 2 (cols)
  ['grass', 'grass', 'sand', 'water', 'water'],
  ['grass', 'grass', 'sand', 'grass', 'water'],
  ['grass', 'grass', 'sand', 'grass', 'grass'],
  ['grass', 'grass', 'sand', 'grass', 'grass'],
  ['grass', 'grass', 'sand', 'grass', 'grass'],
];
const anchored = new Set();
for (let gy = -2; gy <= 2; gy++) {
  for (let gx = -2; gx <= 2; gx++) {
    const kind = map[gy + 2][gx + 2];
    await dropFromBank(`${kind}-block`, gx, gy);
    if (!anchored.has(kind)) { await setAnchor(50, groundAnchorY); anchored.add(kind); }
    await page.locator('.isb-page [data-layer-down]').click();
  }
}
// Cottage: ground point on the middle of its footprint, not its front corner.
await dropFromBank('cottage', 1, -1);
await setAnchor(50, Math.round((125 / 156) * 1000) / 10);
await page.keyboard.press('Delete'); // re-placed during the recording
// Starting props
await dropFromBank('boulder', -2, 2);
await dropFromBank('flowers', 2, 2);
await dropFromBank('pine-tree', -2, -2);
await dropFromBank('pine-tree', -1, -2);
await page.keyboard.press('Escape');
await page.evaluate(() => { document.querySelector('.isb-bank-list').scrollTop = 0; document.querySelector('.isb-side').scrollTop = 0; document.activeElement?.blur(); window.getSelection()?.removeAllRanges(); });
await page.waitForTimeout(500);

// ---- Fake cursor so the viewer can follow the hand ----
await page.evaluate(() => {
  const c = document.createElement('div');
  c.id = 'isb-demo-cursor';
  c.innerHTML = '<svg width="26" height="30" viewBox="0 0 26 30"><path d="M2 2 L2 24 L8 18.5 L12.5 28 L16.5 26 L12 16.8 L20 16.8 Z" fill="#fff" stroke="#111" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  c.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px);filter:drop-shadow(0 2px 3px rgba(0,0,0,.5))';
  document.body.appendChild(c);
  const move = (e) => { c.style.transform = `translate(${e.clientX - 2}px, ${e.clientY - 2}px)`; };
  for (const t of ['pointermove', 'mousemove', 'dragover', 'drag', 'dragenter']) document.addEventListener(t, move, true);
});

// ---------------------------------------------------------------- record
const cdp = await ctx.newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  frames.push({ t: metadata.timestamp, data });
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});

const smooth = async (to, ms) => {
  const steps = Math.max(2, Math.round(ms / 16));
  await page.mouse.move(to.x, to.y, { steps });
};
const bankCentre = async (name) => {
  const b = await bankTile(name).boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.width / 2 };
};
/** Visible drag from bank to cell. */
async function demoDrop(name, gx, gy) {
  const src = await bankCentre(name);
  await smooth(src, 260);
  await page.mouse.down();
  await page.mouse.move(src.x + 10, src.y + 4, { steps: 2 });
  await smooth(screenOf(gx, gy), 520);
  await page.waitForTimeout(60);
  await page.mouse.up();
  await page.waitForTimeout(140);
}

const start = screenOf(0, 3);
await page.mouse.move(start.x + 60, start.y + 40);
await page.waitForTimeout(300);
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 });
await page.waitForTimeout(250);
const tStart = Date.now();

await demoDrop('cottage', 1, -1);
await demoDrop('oak-tree', -1, 0);
await demoDrop('pine-tree', 1, 1);

// Alt-drag a copy of that pine across the grid.
{
  const p = screenOf(1, 1);
  const grab = { x: p.x, y: p.y - 50 };
  await smooth(grab, 220);
  await page.keyboard.down('Alt');
  await page.mouse.down();
  const to = screenOf(2, 1);
  await smooth({ x: to.x, y: to.y - 50 }, 380);
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await page.waitForTimeout(120);
}

// Deselect and export the scene PNG.
await page.keyboard.press('Escape');
await page.waitForTimeout(120);
await page.evaluate(() => { const s = document.querySelector('.isb-side'); s.scrollTo({ top: s.scrollHeight, behavior: 'smooth' }); });
await page.waitForTimeout(450);
const exportBtn = page.locator('.isb-page [data-export-png]');
const eb = await exportBtn.boundingBox();
await smooth({ x: eb.x + eb.width / 2, y: eb.y + eb.height / 2 }, 420);
const download = page.waitForEvent('download');
await page.mouse.down();
await page.waitForTimeout(70);
await page.mouse.up();
const dl = await download;
await dl.saveAs(path.join(TMP_DIR, 'iso-scene.png'));
await page.waitForTimeout(900);
const elapsed = (Date.now() - tStart) / 1000;
await cdp.send('Page.stopScreencast');
await page.waitForTimeout(100);
const status = await page.locator('.isb-status').textContent();
await browser.close();

console.log(`demo actions took ${elapsed.toFixed(2)} s; ${frames.length} frames; status: ${status}`);

// ---------------------------------------------------------------- encode
// Write frames + a concat list with real durations, then resample to 30 fps.
frames.sort((a, b) => a.t - b.t);
const list = [];
frames.forEach((f, i) => {
  const file = path.join(TMP_DIR, `f${String(i).padStart(5, '0')}.jpg`);
  fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
  const tail = 1.0; // the final hold (no new frames arrive while nothing changes)
  const next = frames[i + 1]?.t ?? f.t + (tail > 0 && tail < 10 ? tail : 0.8);
  list.push(`file '${file.replace(/\\/g, '/')}'`, `duration ${(next - f.t).toFixed(4)}`);
});
list.push(`file '${path.join(TMP_DIR, `f${String(frames.length - 1).padStart(5, '0')}.jpg`).replace(/\\/g, '/')}'`);
const listFile = path.join(TMP_DIR, 'frames.txt');
fs.writeFileSync(listFile, list.join('\n'));
const fullMp4 = path.join(TMP_DIR, 'full.mp4');
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', listFile,
  '-vf', 'fps=30,scale=1920:1080:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', fullMp4]);
const fullDur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', fullMp4]).toString());
// Squeeze or keep to exactly CLIP_SECONDS.
const speed = Math.max(1, fullDur / CLIP_SECONDS);
execFileSync('ffmpeg', ['-y', '-v', 'error', '-i', fullMp4,
  '-vf', `setpts=PTS/${speed.toFixed(4)},fps=30,format=yuv420p`, '-t', String(CLIP_SECONDS), '-an',
  '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-profile:v', 'high', '-movflags', '+faststart', OUT_MP4]);
// Poster: the finished scene, just before the end.
execFileSync('ffmpeg', ['-y', '-v', 'error', '-sseof', '-0.2', '-i', OUT_MP4, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '86', OUT_WEBP]);

fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log(`full ${fullDur.toFixed(2)} s → ${CLIP_SECONDS} s at ${speed.toFixed(2)}×`);
console.log(`MP4: ${OUT_MP4} (${(fs.statSync(OUT_MP4).size / 1024).toFixed(0)} KB)`);
console.log(`WEBP: ${OUT_WEBP} (${(fs.statSync(OUT_WEBP).size / 1024).toFixed(0)} KB)`);
