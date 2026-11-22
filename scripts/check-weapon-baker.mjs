// Headless check: Weapon Baker with Brass Knight (public/vault/models/brass-knight.glb).
// Loads /tools/weapon-baker from dist, waits for the knight to load, equips weapons into
// each socket, uploads a custom weapon file, then bakes + exports the armed GLB and
// verifies the exported file (bones, weapon mesh, animations).
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { PNG } from 'pngjs';

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.gif': 'image/gif', '.glb': 'model/gltf-binary', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.wasm': 'application/wasm' };
const ORIGIN = 'http://assetbench.local';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.route(`${ORIGIN}/**`, async (route) => {
  try {
    const p = decodeURIComponent(new URL(route.request().url()).pathname);
    let f = join('dist', p);
    let data = await readFile(f).catch(() => null);
    if (!data) { f = `${f}.html`; data = await readFile(f).catch(() => null); }
    if (!data) { f = 'dist/index.html'; data = await readFile(f); }
    await route.fulfill({ status: 200, contentType: f.endsWith('.html') ? 'text/html' : MIME[extname(f)] || 'application/octet-stream', body: data });
  } catch {
    await route.fulfill({ status: 404, body: '' });
  }
});
page.on('pageerror', (e) => console.error('pageerror:', e.message));

const path = '/weapon-baker';
await page.goto(`${ORIGIN}${path}`, { waitUntil: 'load' });
await page.waitForSelector('.wb-shell', { timeout: 15000 });

// Character loaded (default: brass-knight from /vault/models/)
await page.waitForFunction(() => {
  const b = document.querySelector('#wbCharBadge');
  return b && !/loading/i.test(b.textContent);
}, null, { timeout: 20000 }).catch(() => { });
console.log('char badge:', (await page.textContent('#wbCharBadge').catch(() => 'none')).trim());

// Weapon grid populated from the manifest
const weapons = await page.evaluate(() => [...document.querySelectorAll('.wb-weapon-btn')].map((b) => `${b.dataset.weaponId}:${b.textContent.trim()}`));
console.log('weapons listed:', weapons.length ? weapons.join(' | ') : 'NONE');

// Status line (auto-equipped first weapon = Ornate Curved Saber, right hand)
await page.waitForTimeout(500);
console.log('status after boot:', (await page.textContent('#wbStatus')).trim());

// Canvas is actually drawing (sample twice, expect change while animation plays)
const shot = () => page.locator('#wbViewport canvas').screenshot();
const diff = (a, b) => { const A = PNG.sync.read(a), B = PNG.sync.read(b); let n = 0; for (let i = 0; i < A.data.length; i += 16) if (Math.abs(A.data[i] - B.data[i]) > 8) n++; return n / (A.width * A.height / 16); };
const s1 = await shot(); await page.waitForTimeout(1000); const s2 = await shot();
console.log('canvas animating:', diff(s1, s2) > 0.02);

// Clip select has the knight's clips
const clips = await page.evaluate(() => [...document.querySelectorAll('#wbClipSelect option')].map((o) => o.textContent.trim()));
console.log('clips:', clips.join(', '));

// Switch slot tabs + equip a different weapon on left hand
await page.click('.wb-slot-tab[data-slot="left"]');
await page.click('.wb-weapon-btn[data-weapon-id="round-shield"]');
await page.waitForTimeout(800);
console.log('status left+shield:', (await page.textContent('#wbStatus')).trim());

// Back socket: quarterstaff on the back
await page.click('.wb-slot-tab[data-slot="back"]');
await page.click('.wb-weapon-btn[data-weapon-id="quarterstaff"]');
await page.waitForTimeout(800);
console.log('status back+staff:', (await page.textContent('#wbStatus')).trim());

// Back to right hand, upload a custom weapon file (a GLB from downloads, via the input)
await page.click('.wb-slot-tab[data-slot="right"]');
const custom = 'Claude outputs/robot-test.glb';
const setInput = async (sel, file) => { const i = await page.$(sel); await i.setInputFiles(file); };
const hasCustom = (await import('node:fs')).existsSync(custom);
if (hasCustom) {
  await setInput('#wbWeaponInput', custom);
  await page.waitForTimeout(1000);
  console.log('status custom weapon:', (await page.textContent('#wbStatus')).trim());
} else {
  console.log('custom weapon file missing, skipped upload test');
}

// Skeleton toggle + frame button still respond
await page.click('#wbSkelBtn'); await page.click('#wbSkelBtn');
await page.click('#wbFrameBtn');
console.log('buttons ok');

// Bake & export: capture the download, then inspect the GLB with three's GLTFLoader
const [download] = await Promise.all([
  page.waitForEvent('download', { timeout: 60000 }),
  page.click('#wbExportBtn'),
]);
const out = join('tmp-processing', 'weapon-baker-out.glb');
await download.saveAs(out);
const size = (await readFile(out)).length;
console.log('export:', download.suggestedFilename(), (size / 1024 / 1024).toFixed(2), 'MB');

// Parse the exported GLB in the page to count bones, meshes and animations
const glbBase64 = (await readFile(out)).toString('base64');
const report = await page.evaluate(async (b64) => {
  const THREE = await import('/assets/three.module-BT6x1jn2.js');
  const GLTFLoaderMod = await import('/assets/GLTFLoader-BLJKwdgh.js');
  const GLTFLoader = GLTFLoaderMod.t ?? GLTFLoaderMod.GLTFLoader;
  const buf = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
  const loader = new GLTFLoader();
  const gltf = await new Promise((res, rej) => loader.parse(buf, '', res, rej));
  let bones = 0, meshes = 0, verts = 0;
  gltf.scene.traverse((o) => { if (o.isBone) bones++; if (o.isMesh) { meshes++; verts += o.geometry?.attributes?.position?.count ?? 0; } });
  const names = [];
  gltf.scene.traverse((o) => { if (/WeaponSocket|sword|axe|shield|staff|saber|hammer|dagger/i.test(o.name)) names.push(o.name); });
  return { bones, meshes, verts, clips: gltf.animations?.map((a) => a.name) ?? [], weaponNodes: names, scene: gltf.scene };
}, glbBase64);
console.log('exported bones:', report.bones, '| meshes:', report.meshes, '| verts:', report.verts);
console.log('exported clips:', report.clips.join(', ') || 'NONE');
console.log('weapon nodes found:', report.weaponNodes.join(', ') || 'NONE');

// Screenshot for the user
await page.screenshot({ path: 'tmp-processing/weapon-baker-check.png' });
await browser.close();
console.log('DONE');
