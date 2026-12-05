// Runs a model through AssetBench's own Model to Iso Sprites tool (public/tools/model-to-iso-sprites) in a headless
// browser and saves its frames ZIP - the same export a visitor gets (5 Dec 2026, user: "run it through iso to sprite
// tool"). Needs the Vite dev server (npx vite --port 5190).
//   node scripts/vault-models/iso-tool-export.mjs <model.glb> <out.zip> [--clips "Paint,Idle"] [--dirs 4|8|1]
//        [--frames 12] [--res 256] [--base http://[::1]:5190]
// Pack the ZIP for the Robot Lair with scripts/vault-models/lair-iso-strips.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const [model, out] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !all[i - 1]?.startsWith('--'));
if (!model || !out) throw new Error('usage: iso-tool-export.mjs <model.glb> <out.zip> [--clips a,b] [--dirs 4] [--frames 12]');
const clips = arg('clips', '') ? arg('clips').split(',').map((s) => s.trim()) : null;
const dirs = arg('dirs', '4');
const frames = arg('frames', '');
const res = arg('res', '');
const tile = arg("tile", "");
const base = arg('base', 'http://[::1]:5190');

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const p = await b.newPage({ viewport: { width: 1500, height: 1100 }, acceptDownloads: true });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(`${base}/tools/model-to-iso-sprites/index.html`, { waitUntil: 'load' });
  await p.waitForTimeout(3000);
  const name = path.basename(model);
  await p.setInputFiles('#fileInput', path.resolve(model));
  await p.waitForFunction((n) => document.getElementById('chipModel')?.textContent.includes(n.replace(/\.[^.]+$/, '')), name, { timeout: 120000 });
  await p.waitForTimeout(1500);
  // --tile hd: 256 x 128 tiles, the same scale at twice the pixels (the most detail the tool's presets give). Set once
  // the model is in (set before, the tool's own sample finished loading over it)
  if (tile) await p.evaluate((t) => { const s = document.getElementById('tilePreset'); s.value = t; s.dispatchEvent(new Event('change', { bubbles: true })); }, tile);
  if (clips) {
    // the tool re-draws the clip list on every tick, so find the next wrong box afresh each time
    await p.evaluate((want) => {
      for (let guard = 0; guard < 100; guard++) {
        const wrong = [...document.querySelectorAll('#clipList label.clip')].find((l) => l.querySelector('input').checked !== want.includes(l.querySelector('.name').textContent.trim()));
        if (!wrong) return;
        wrong.querySelector('input').click();
      }
    }, clips);
    const got = await p.evaluate(() => [...document.querySelectorAll('#clipList label.clip')].filter((l) => l.querySelector('input').checked).map((l) => l.querySelector('.name').textContent.trim()));
    if (got.sort().join() !== [...clips].sort().join()) throw new Error(`clips picked: ${got} (wanted ${clips})`);
  }
  await p.evaluate((d) => document.querySelector(`#dirCount [data-v="${d}"]`).click(), dirs);
  if (frames) await p.evaluate((n) => { const r = document.getElementById('frameCount'); r.value = n; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); }, frames);
  if (res) {
    await p.evaluate((n) => {
      const btn = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === `${n}` || x.dataset.v === `${n}`);
      if (btn) btn.click();
    }, res);
  }
  await p.waitForTimeout(800);
  const summary = await p.evaluate(() => ({
    clips: [...document.querySelectorAll('#clipList label.clip')].filter((l) => l.querySelector('input').checked).map((l) => l.querySelector('.name').textContent),
    model: document.getElementById('chipModel')?.textContent, frames: document.getElementById('sumFrames')?.textContent, angle: document.getElementById('angleStat')?.textContent, cell: document.getElementById('cellOut')?.textContent,
  }));
  console.log('export', summary);
  const chip = await p.textContent('#chipModel');
  if (!chip.includes(name.replace(/\.[^.]+$/, ''))) throw new Error(`the tool has ${chip} loaded, not ${name}`);
  await p.evaluate(() => document.getElementById("makeBtn").click());
  await p.waitForFunction(() => { const a = document.getElementById('dlZip'); return a && !a.hidden && a.href.startsWith('blob:'); }, null, { timeout: 600000 });
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#dlZip')]);
  await dl.saveAs(path.resolve(out));
  console.log(out, fs.statSync(out).size, errs);
} finally { await b.close(); }
