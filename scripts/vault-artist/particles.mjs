// Bake a Vault particle preset into game/web media.
//
//   node scripts/vault-artist/particles.mjs --preset gold-dust            sprite sheet + still
//   node scripts/vault-artist/particles.mjs --preset vault-sparks --video  + 6 s WebM banner clip
//   node scripts/vault-artist/particles.mjs --preset blue-embers --video --art public/vault/drone-hangar.webp --title "Sci-Fi Drone Port"
//
// Writes to public/vault/fx/<preset>/ :
//   <preset>-sheet.png   16 frames, 4 × 4, 256 px each, transparent (drop into a game engine or CSS steps())
//   <preset>.webp        one 1400 px still on navy, for the Vault gallery
//   <preset>-sm.webp     560 px grid version
//   <preset>.webm        (with --video) 1280 × 720 clip on navy, ready for /api/banner/media
import { resolve } from 'node:path';
import { ROOT, BRAND, launch, save, args, dataUrl } from './lib/browser.mjs';

const a = args();
const preset = a.preset || 'gold-dust';
const seed = Number(a.seed || 7);
const out = resolve(ROOT, a.out || `public/vault/fx/${preset}`);
const spec = BRAND.specs;

const { browser, page } = await launch({ width: 1400, height: 1400 });
console.log(`Baking '${preset}' (seed ${seed})`);

// 1. Sprite sheet: step the sim at 30 fps and grab evenly spaced frames.
const sheet = await page.evaluate(({ preset, seed, f, n, cols }) => {
  const sim = createSim(preset, { width: f, height: f, seed, origin: { x: f / 2, y: f / 2 }, scale: f / 360 });
  const span = sim.preset.loop || 2; // seconds the sheet covers
  const rows = Math.ceil(n / cols);
  const big = Object.assign(document.createElement('canvas'), { width: f * cols, height: f * rows });
  const bctx = big.getContext('2d');
  const cell = Object.assign(document.createElement('canvas'), { width: f, height: f });
  const cctx = cell.getContext('2d');
  // Warm up looping field effects so frame 1 isn't empty.
  if (!sim.preset.loop) for (let i = 0; i < 90; i++) sim.step(1 / 30);
  for (let i = 0; i < n; i++) {
    sim.draw(cctx);
    bctx.drawImage(cell, (i % cols) * f, Math.floor(i / cols) * f);
    const steps = Math.round((span / n) * 30);
    for (let s = 0; s < steps; s++) sim.step(1 / 30);
  }
  return big.toDataURL('image/png');
}, { preset, seed, f: spec.particle_sheet.frame, n: spec.particle_sheet.frames, cols: spec.particle_sheet.columns });
await save(resolve(out, `${preset}-sheet.png`), sheet);

// 2. Gallery stills on navy, matching the Vault's preview sizes.
const stills = await page.evaluate(({ preset, seed, navy, royal, sizes }) => {
  const res = {};
  for (const w of sizes) {
    const c = Object.assign(document.createElement('canvas'), { width: w, height: w });
    const ctx = c.getContext('2d');
    const fx = Object.assign(document.createElement('canvas'), { width: w, height: w });
    const sim = createSim(preset, { width: w, height: w, seed, origin: { x: w / 2, y: w / 2 }, scale: w / 500 });
    for (let i = 0; i < (sim.preset.loop ? 9 : 120); i++) sim.step(1 / 30);
    sim.draw(fx.getContext('2d'));
    const g = ctx.createRadialGradient(w / 2, w * 0.55, 0, w / 2, w * 0.55, w * 0.75);
    g.addColorStop(0, royal); g.addColorStop(1, navy);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, w);
    ctx.drawImage(fx, 0, 0);
    res[w] = c.toDataURL('image/webp', 0.9);
  }
  return res;
}, { preset, seed, navy: BRAND.colours['navy-950'], royal: BRAND.colours['royal-700'], sizes: [spec.vault_preview.width, spec.vault_grid.width] });
await save(resolve(out, `${preset}.webp`), stills[spec.vault_preview.width]);
await save(resolve(out, `${preset}-sm.webp`), stills[spec.vault_grid.width]);

// 3. Optional banner video: navy backdrop, optional vault art and title, particles on top.
if (a.video) {
  const v = spec.banner_video;
  const art = a.art ? await dataUrl(resolve(ROOT, a.art)) : null;
  const webm = await page.evaluate(async ({ preset, seed, v, art, title, c }) => {
    const cv = Object.assign(document.createElement('canvas'), { width: v.width, height: v.height });
    const ctx = cv.getContext('2d');
    const fx = Object.assign(document.createElement('canvas'), { width: v.width, height: v.height });
    const fctx = fx.getContext('2d');
    const sim = createSim(preset, { width: v.width, height: v.height, seed, origin: { x: v.width * 0.74, y: v.height * 0.55 }, scale: v.height / 360 });
    for (let i = 0; i < 60; i++) sim.step(1 / 30);
    let img = null;
    if (art) { img = new Image(); img.src = art; await img.decode(); }
    const draw = () => {
      const g = ctx.createRadialGradient(v.width * 0.7, v.height * 0.6, 0, v.width * 0.7, v.height * 0.6, v.width * 0.7);
      g.addColorStop(0, c['royal-700']); g.addColorStop(1, c['navy-950']);
      ctx.fillStyle = g; ctx.fillRect(0, 0, v.width, v.height);
      if (img) { const h = Math.min(v.height * 0.78, (v.width * 0.46 * img.height) / img.width); const w = (img.width / img.height) * h; ctx.drawImage(img, v.width * 0.74 - w / 2, (v.height - h) / 2, w, h); }
      if (title) {
        ctx.font = `800 ${Math.round(v.height * 0.035)}px Inter, Segoe UI, sans-serif`;
        ctx.fillStyle = c['gold-300']; ctx.fillText('THE VAULT', v.width * 0.06, v.height * 0.4);
        ctx.font = `800 ${Math.round(v.height * 0.085)}px Inter, Segoe UI, sans-serif`;
        ctx.fillStyle = c.ink; ctx.fillText(title, v.width * 0.06, v.height * 0.52, v.width * 0.4);
      }
      sim.draw(fctx); ctx.drawImage(fx, 0, 0);
    };
    draw();
    const rec = new MediaRecorder(cv.captureStream(30), { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 6e6 });
    const chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    const done = new Promise((r) => (rec.onstop = r));
    rec.start();
    const t0 = performance.now();
    let last = t0;
    await new Promise((r) => {
      const tick = (now) => { sim.step((now - last) / 1000); last = now; draw(); if (now - t0 < v.seconds * 1000) requestAnimationFrame(tick); else r(); };
      requestAnimationFrame(tick);
    });
    rec.stop(); await done;
    const buf = new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return 'data:video/webm;base64,' + btoa(s);
  }, { preset, seed, v, art, title: a.title || '', c: BRAND.colours });
  await save(resolve(out, `${preset}.webm`), webm);
}

await browser.close();
console.log('Done.');
