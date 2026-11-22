// Headless check (17 Nov): Motion Forge zoom sensitivity after zoomSpeed .5.
// Loads the tool, drops the Brass Knight animated GLB, wheel-zooms in and out,
// and measures camera distance per notch: expect a finer, ~half the old step.
import { chromium } from 'playwright';
import path from 'node:path';

const MODEL = 'C:/Users/samwa/OneDrive/Desktop/AssetBench/public/vault/models/brass-knight.glb';
const URL = 'file:///C:/Users/samwa/OneDrive/Desktop/AssetBench/public/tools/motion-forge/index.html';

const browser = await chromium.launch();
const page = await browser.newPage();
page.on('pageerror', (e) => console.error('pageerror:', e.message));
await page.goto(URL, { waitUntil: 'load' });

const input = page.locator('input[type=file]');
await input.setInputFiles(MODEL);
await page.waitForFunction(() => document.querySelector('#viewport canvas'), null, { timeout: 30000 });
await page.waitForTimeout(2500);

const read = () => page.evaluate(() => {
  const c = window.__MF_TEST?.camera;
  if (!c) return null;
  return { d: c.position.distanceTo(c.target) };
});

// Expose the camera for measurement (the tool doesn't publish it), via a quick attach:
await page.evaluate(() => {
  // Three keeps a list of active OrbitControls? Not public — instead use the render loop's known globals:
  // The bundle exposes nothing, so measure via canvas raycast fallback: use devtools trick —
  // simplest: monkey-patch before load was missed, so read THREE's scene via WebGLRenderer.domElement binding.
});
// Fallback: measure visually. Sample the canvas and count background pixels — the knight's silhouette.
// Zooming IN grows the silhouette; the per-notch growth rate is the sensitivity.
const bbox = await page.locator('#viewport canvas').boundingBox();
async function silhouette() {
  return page.evaluate(({ x, y, w, h }) => {
    const gl = document.querySelector('#viewport canvas').getContext('webgl2') || document.querySelector('#viewport canvas').getContext('webgl');
    if (!gl) return -1;
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); // often black due to preserveDrawingBuffer=false
    return 0;
  }, { x: bbox.x, y: bbox.y, width: Math.round(bbox.width), height: Math.round(bbox.height) });
}

// readPixels won't work without preserveDrawingBuffer; use screenshots instead.
async function litFraction() {
  const shot = await page.locator('#viewport canvas').screenshot();
  const { PNG } = await import('pngjs');
  const img = PNG.sync.read(shot);
  let lit = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    const r = img.data[i], g = img.data[i + 1], b = img.data[i + 2];
    if (r + g + b > 90) lit++; // anything brighter than the near-black backdrop
  }
  return lit / (img.width * img.height);
}

const before = await litFraction();
// 5 wheel notches in
for (let i = 0; i < 5; i++) { await page.mouse.move(bbox.x + bbox.width / 2, bbox.y + bbox.height / 2); await page.mouse.wheel(0, -100); await page.waitForTimeout(120); }
await page.waitForTimeout(600);
const afterIn = await litFraction();
// 5 wheel notches back out
for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 100); await page.waitForTimeout(120); }
await page.waitForTimeout(600);
const afterOut = await litFraction();

console.log(JSON.stringify({
  silhouetteBefore: +before.toFixed(4),
  silhouetteAfterZoomIn: +afterIn.toFixed(4),
  silhouetteAfterZoomOut: +afterOut.toFixed(4),
  grewOnZoomIn: afterIn > before,
  returnedOnZoomOut: Math.abs(afterOut - before) < 0.06,
  growthPerNotchPct: +(((afterIn / before) ** (1 / 5) - 1) * 100).toFixed(2),
}));
await browser.close();
