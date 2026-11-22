// 🎨 The Vault Artist (12 Nov, user: "make character in office", picked "Office desk + worker" and "Studio panel that
// runs him"). He sits at a desk in the Website Office next to the Vault Keeper (src/config/interiors.js) and makes
// blue-and-gold media for the Vault. 12 Nov (user: "add the functionality of adding AI generated content from the artist
// agent, from sprite sheets to character creation, model creation ... isometric maps ... use prompt wrapper 30 degrees,
// black doorways, blank signs ... greatly improve the mock up images for t-shirts and add more merchandise ... a
// templates tab with all products"):
//   ✨ Effects    particles.mjs  -> public/vault/fx/<preset>/
//   🤖 AI Studio  the house prompt wrapper (WRAP) -> Habitat's image makers (imageChain.js: FLUX, Gemini, OpenAI) ->
//                 ai-post.mjs (cut out of its white background, trimmed; sprite sheets sliced into even frames)
//                 -> data/vault-artist/ai/<id>/. 3D models: Tripo (secrets.tripo.apiKey), from words or from a picture.
//   🛍 Merch      merch.mjs (8 products, lib/products.mjs) -> vault-prints/<id>-print.png + public/vault/merch/<id>.webp
// He never publishes. Send to Keeper copies the file into AssetBench/vault-inbox with a <name>.vault.json note beside
// it (category, type, angle, art…), so the Keeper's fields come pre-filled; Sam still checks and approves each one.
//   GET  /api/artist/state | status | file/<fx|merch|art|ai>/<path>
//   POST /api/artist/make/particles  <- { preset, seed?, video?, art?, title? }
//   POST /api/artist/make/ai         <- { kind, prompt, angle?, style?, via?, cols?, rows? }
//   POST /api/artist/make/model      <- { prompt? , from? (an AI item id) }
//   POST /api/artist/make/merch      <- { product | all, art, title, sub?, layout?, colour? }
//   POST /api/artist/send            <- { kind: fx|merch|ai, id }
//   POST /api/artist/ai/<id>         <- { action: delete }
//   POST /api/artist/setup           <- { tripoKey }   ('' removes it)
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { authorised } from './showrunner.js'; // same rule: this PC, or Sam signed in through Cloudflare Access
import { ROOT, catalog } from './vaultAgent.js';
import * as images from './imageChain.js';
import * as promoter from './promoter.js';
import * as factory from './characterFactory.js'; // 🧬 Character Factory (17 Nov)
import { angleGuide, GUIDE_WORDS } from './angleGuide.js';

const FILE = path.resolve('data/vault-artist.json');
const AI_DIR = path.resolve('data/vault-artist/ai');
const FX = () => path.join(ROOT, 'public/vault/fx');
const MERCH = () => path.join(ROOT, 'public/vault/merch');
const PRINTS = () => path.join(ROOT, 'vault-prints');
const INBOX = () => path.join(ROOT, 'vault-inbox');
const SCRIPTS = () => path.join(ROOT, 'scripts/vault-artist');
const KEEP_ACTIVITY = 200;
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', webm: 'video/webm', glb: 'model/gltf-binary', fbx: 'application/octet-stream', json: 'application/json', zip: 'application/zip', mp4: 'video/mp4' };

const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
let store = null;
function load() {
  if (!store) {
    store = { activity: [], sent: {}, ai: [], ...readJson(FILE, {}) };
    for (const i of store.ai ?? []) if (i.status === 'making') i.status = 'failed'; // cut off by a restart
  }
  store.ai ??= [];
  return store;
}
function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(store, null, 2));
}
function log(kind, text, ok = true) {
  const s = load();
  s.activity.unshift({ at: Date.now(), kind, text, ok });
  s.activity.length = Math.min(s.activity.length, KEEP_ACTIVITY);
}
const str = (v, n) => String(v ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, n);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item';
const stat = (f) => { try { return fs.statSync(f); } catch { return null; } };
const fileUrl = (kind, rel, at) => `/api/artist/file/${kind}/${rel.split('/').map(encodeURIComponent).join('/')}${at ? `?v=${Math.round(at)}` : ''}`;

// ── The house prompt wrapper (12 Nov, user: "use prompt wrapper 30 degrees, black doorways, blank signs") ──
export const ANGLES = { 30: '30° isometric', 26.6: '26.6° · 2:1 pixel iso', 25: '25° isometric', 0: 'Front 0°', 90: 'Top-down 90°' };
// 15 Nov (user: "the camera angle dropdown isnt reliable"): the numbers are the slope of ground lines on screen, so a
// 30° slope is a 35° camera (it used to say "camera elevation 30 degrees", which is 2:1). Said as what you see, since
// models ignore degrees; OpenAI and Gemini also get a guide picture drawn at the exact angle (angleGuide.js).
const ANGLE_WORDS = {
  30: 'true isometric projection: seen from above at a 45-degree corner, orthographic with no perspective, every ground edge runs at 30 degrees to the horizontal, a square floor tile looks like a diamond about 1.7 times as wide as it is tall, vertical edges stay perfectly vertical, parallel lines stay parallel',
  26.6: '2:1 pixel-art isometric projection: seen from above at a 45-degree corner, orthographic with no perspective, every ground edge climbs 1 pixel for every 2 across, a square floor tile looks like a diamond exactly twice as wide as it is tall, vertical edges stay perfectly vertical, parallel lines stay parallel',
  25: 'shallow isometric projection: seen from above at a 45-degree corner, orthographic with no perspective, every ground edge runs at 25 degrees to the horizontal, a square floor tile looks like a flat diamond a little more than twice as wide as it is tall, vertical edges stay perfectly vertical',
  0: 'flat front elevation: the camera level with the subject and facing it straight on, orthographic with no perspective, no top surfaces visible, the base on a straight horizontal line',
  90: 'top-down plan view: the camera directly overhead looking straight down, orthographic, only the tops of things visible and no sides at all',
};
export const STYLES = {
  painted: 'hand-painted game art, soft painterly shading, rich saturated colour',
  comic: 'bold Marvel comic book art, dynamic ink linework, dramatic cel shading, ultra-vivid saturated primary colours, high-contrast highlights',
  vivid: 'hyper-vivid saturated game art, electric punchy colours, luminous rim lighting, deep rich contrast',
  arcade: '90s arcade key art, bold inked contours, vibrant neon and primary palette, glossy comic highlights',
  pixel: 'clean pixel art, crisp hard pixels, limited palette',
  'low-poly': 'stylised low-poly 3D render, flat-shaded facets, soft ambient occlusion',
  cartoon: 'bold cartoon game art, clean dark outlines, cel shading',
};
const VIVID_BOOST = 'ultra-vivid saturated colour palette, bold punchy comic contrast, vibrant glowing highlights';
const HOUSE = 'consistent soft key light from the top left, crisp clean edges, high detail, game-ready asset, no text, no letters, no numbers, no logos, no watermark, no signature, no UI, no border, no frame';
const ARCH = 'every doorway, door opening and window is solid flat black with no interior visible, every sign, banner and billboard is blank with no writing on it';
const ISOLATE = 'one single subject, centred, isolated on a plain flat pure white background, no floor, no ground plane, no cast shadow, no scenery, nothing touching the edges, generous empty margin all round';

/** What he can draw. cat/sub = the Keeper's category and type; mode = how ai-post.mjs finishes it. */
export const AI_KINDS = {
  character: { label: 'Character', icon: '🧍', cat: 'graphics', sub: 'Characters & creatures', mode: 'cutout', size: [1024, 1024], angle: 30, say: (p) => `full-body game character: ${p}, standing in a neutral pose, the whole figure visible from head to feet` },
  creature: { label: 'Creature / pet', icon: '🐉', cat: 'graphics', sub: 'Characters & creatures', mode: 'cutout', size: [1024, 1024], angle: 30, say: (p) => `game creature: ${p}, the whole body visible` },
  building: { label: 'Building', icon: '🏠', cat: 'graphics', sub: 'Buildings', mode: 'cutout', size: [1024, 1024], angle: 30, arch: true, say: (p) => `game building: ${p}, the whole building visible including its base` },
  prop: { label: 'Prop', icon: '📦', cat: 'graphics', sub: 'Props', mode: 'cutout', size: [1024, 1024], angle: 30, arch: true, say: (p) => `game prop: ${p}` },
  vehicle: { label: 'Vehicle', icon: '🚀', cat: 'graphics', sub: 'Vehicles', mode: 'cutout', size: [1024, 1024], angle: 30, arch: true, say: (p) => `game vehicle: ${p}, the whole vehicle visible` },
  nature: { label: 'Nature', icon: '🌳', cat: 'graphics', sub: 'Nature', mode: 'cutout', size: [1024, 1024], angle: 30, say: (p) => `game nature asset: ${p}` },
  scene: { label: 'Scene vignette', icon: '🏝', cat: 'graphics', sub: 'Scenes', mode: 'cutout', size: [1024, 1024], angle: 30, arch: true, say: (p) => `isometric diorama vignette: ${p}, standing on a small floating square block of ground with its surroundings, the block's soil sides visible` },
  icon: { label: 'Icon', icon: '🪙', cat: 'ui', sub: 'Icons', mode: 'cutout', size: [1024, 1024], angle: 0, say: (p) => `game UI icon: ${p}, a bold readable shape, glossy, slight bevel` },
  sheet: { label: 'Sprite sheet', icon: '🎞', cat: 'ui', sub: 'Sprite sheets', mode: 'sheet', size: [1024, 1024], angle: 30, grid: true, say: (p, c, r) => `sprite sheet: ${c * r} animation frames of ${p}, the exact same character in every frame, identical design, colours, size and camera angle, arranged in a neat grid of ${c} columns and ${r} rows, each frame in its own evenly spaced cell with empty space between cells, frames in order left to right then top to bottom` },
  map: { label: 'Isometric map', icon: '🗺', cat: 'maps', sub: 'Maps', mode: 'none', size: [1920, 1080], angle: 30, arch: true, scene: true, say: (p) => `isometric game map: ${p}, a whole playable area seen from above, clear readable paths and roads, distinct zones and landmarks, the land filling the frame edge to edge` },
  tileset: { label: 'Tileset', icon: '🧱', cat: 'maps', sub: 'Tilesets', mode: 'cutout', size: [1024, 1024], angle: 30, say: (p) => `isometric ground tile set: ${p}, twelve matching diamond-shaped 2:1 floor tiles arranged in a neat grid with gaps between them, seamless edges, the same lighting on every tile` },
  plot: { label: 'Build plot', icon: '📐', cat: 'maps', sub: 'Build plots & layouts', mode: 'cutout', size: [1024, 1024], angle: 30, say: (p) => `empty isometric build plot: ${p}, a flat cleared square of land ready to build on, faint grid markings, no buildings on it` },
};

/**
 * How much of the house wrapper goes round the prompt (15 Nov, user: "an option for no prompt wrappers, put them in
 * dropdown box"). The cut-out finish needs a plain white background, so only 'full' and 'white' keep that promise.
 */
export const WRAPPERS = {
  full: 'Full wrapper (recommended)',
  camera: 'Camera & style only',
  white: 'Just a white background',
  none: 'None: my prompt exactly',
};

/** The full prompt a maker gets: the subject in house words, the camera, the style, the rules. */
export function wrap({ kind, prompt, angle, style, cols = 4, rows = 2, wrapper = 'full', vivid = false }) {
  const k = AI_KINDS[kind];
  const a = ANGLE_WORDS[angle] ? angle : k.angle;
  const p = str(prompt, Infinity);
  const boost = vivid ? VIVID_BOOST : '';
  const parts = {
    none: [p, boost],
    white: [p, boost, k.scene ? '' : ISOLATE],
    camera: [k.say(p, cols, rows), ANGLE_WORDS[a], STYLES[style] ?? STYLES.painted, boost],
  }[wrapper] ?? [k.say(p, cols, rows), ANGLE_WORDS[a], STYLES[style] ?? STYLES.painted, boost, k.arch ? ARCH : '', HOUSE, k.scene ? '' : ISOLATE];
  return parts.filter(Boolean).join(', ');
}

// ── What he has made ──
export function presets() {
  let src = '';
  try { src = fs.readFileSync(path.join(ROOT, 'src/shared/effects/VaultParticles.js'), 'utf8'); } catch { return []; }
  const block = src.match(/export const PRESETS = \{([\s\S]*?)\n\};/)?.[1] ?? '';
  return [...block.matchAll(/\/\*\*\s*([\s\S]*?)\s*\*\/\s*\n\s*'([a-z0-9-]+)':\s*\{/g)].map(([, blurb, id]) => ({ id, blurb: blurb.replace(/\s*\n\s*\*?\s*/g, ' ').trim() }));
}
let productsCache = null;
async function products() {
  if (productsCache) return productsCache;
  try { productsCache = await import(pathToFileURL(path.join(SCRIPTS(), 'lib/products.mjs')).href); } catch { productsCache = { PRODUCTS: {}, LAYOUT_NAMES: {} }; }
  return productsCache;
}
function artIds() { return [...catalog().ids].filter((id) => fs.existsSync(path.join(ROOT, 'public/vault', `${id}.webp`))); }

function effects() {
  return presets().map((p) => {
    const dir = path.join(FX(), p.id);
    const f = (n) => stat(path.join(dir, n));
    const still = f(`${p.id}.webp`), sheet = f(`${p.id}-sheet.png`), video = f(`${p.id}.webm`);
    return { ...p, made: !!still, at: still?.mtimeMs ?? 0, still: still ? fileUrl('fx', `${p.id}/${p.id}.webp`, still.mtimeMs) : '', sheet: sheet ? fileUrl('fx', `${p.id}/${p.id}-sheet.png`, sheet.mtimeMs) : '', video: video ? fileUrl('fx', `${p.id}/${p.id}.webm`, video.mtimeMs) : '', sent: sentOf(`fx:${p.id}`, `fx-${p.id}`) };
  });
}

/** When it was sent to the Keeper, but only while it's still in his inbox (its note is there) or in the Vault -
 *  a file taken out of the inbox counts as not sent, so it can go again. */
function sentOf(key, name) {
  const t = load().sent[key];
  if (!t) return null;
  return fs.existsSync(path.join(INBOX(), `${name}.vault.json`)) || catalog().ids.has(name) ? t : null;
}

function merch(P) {
  let names = [];
  try { names = fs.readdirSync(MERCH()); } catch { /* none yet */ }
  const ids = catalog().ids;
  return names.filter((n) => /\.webp$/.test(n) && !/-sm\.webp$/.test(n)).map((n) => {
    const id = n.replace(/\.webp$/, '');
    const product = Object.keys(P).find((k) => id.startsWith(`${k}-`)) ?? '';
    const st = stat(path.join(MERCH(), n));
    return { id, product, art: product ? id.slice(product.length + 1) : '', at: st?.mtimeMs ?? 0, mockup: fileUrl('merch', n, st?.mtimeMs), print: !!stat(path.join(PRINTS(), `${id}-print.png`)), sent: sentOf(`merch:${id}`, id) ?? sentOf(`tee:${id}`, id), inVault: ids.has(id) };
  }).sort((a, b) => b.at - a.at);
}

function aiItems() {
  const s = load();
  return s.ai.map((i) => {
    const dir = path.join(AI_DIR, i.id);
    const png = stat(path.join(dir, `${i.id}.png`)), glb = stat(path.join(dir, `${i.id}.glb`));
    return { ...i, src: png ? fileUrl('ai', `${i.id}/${i.id}.png`, png.mtimeMs) : '', small: stat(path.join(dir, `${i.id}-sm.webp`)) ? fileUrl('ai', `${i.id}/${i.id}-sm.webp`, png?.mtimeMs) : '', glb: glb ? fileUrl('ai', `${i.id}/${i.id}.glb`, glb.mtimeMs) : '', meta: readJson(path.join(dir, `${i.id}.json`), null), sent: sentOf(`ai:${i.id}`, i.id) };
  });
}

// ── Jobs: one at a time; a job is a list of steps (scripts, image makers, Tripo), output kept for the panel ──
let job = null;
const say = (t) => { if (job) job.out = (job.out + t).slice(-6000); };
function step(script, args) {
  return new Promise((ok, fail) => {
    if (!fs.existsSync(path.join(SCRIPTS(), script))) return fail(new Error(`No ${script} in ${SCRIPTS()}`));
    // node itself, with an argument list - no shell, so nothing typed in the panel is ever run as a command.
    const p = spawn(process.execPath, [path.join(SCRIPTS(), script), ...args], { cwd: ROOT, windowsHide: true });
    p.stdout.on('data', (b) => say(b.toString()));
    p.stderr.on('data', (b) => say(b.toString()));
    p.on('error', fail);
    p.on('close', (code) => (code === 0 ? ok() : fail(new Error(/Playwright is missing/.test(job?.out ?? '') ? 'Playwright is missing in AssetBench: run  npm i -D playwright  there' : `${script} stopped (exit ${code})`))));
  });
}
function start(kind, label, work, after = () => {}) {
  if (job) throw new Error(`I'm still busy: ${job.label}`);
  job = { kind, label, at: Date.now(), out: '' };
  log(kind, `Started: ${label}`);
  save();
  (async () => {
    let ok = true, err = '';
    try { await work(); } catch (e) { ok = false; err = e.message; say(`\n✕ ${e.message}\n`); }
    const s = load();
    try { after(ok); } catch { /* bookkeeping only */ }
    s.lastJob = { kind, label, at: Date.now(), ok, out: job.out.slice(-2000) };
    log(kind, ok ? `Done: ${label}` : `Failed: ${label} - ${err}`, ok);
    job = null;
    save();
  })();
  return { started: true };
}

export function makeParticles(b = {}) {
  const preset = presets().find((p) => p.id === b.preset)?.id;
  if (!preset) throw new Error('Pick one of the presets');
  const seed = Math.max(1, Math.min(9999, Math.round(Number(b.seed) || 7)));
  const args = ['--preset', preset, '--seed', String(seed)];
  if (b.video) {
    args.push('--video');
    if (b.art) {
      if (!artIds().includes(b.art)) throw new Error('The backdrop art must be one of the Vault graphics');
      args.push('--art', `public/vault/${b.art}.webp`);
    }
    const title = str(b.title, 40);
    if (title) args.push('--title', title);
  }
  return start('particles', `${preset} effect${b.video ? ' + banner clip' : ''} (seed ${seed})`, () => step('particles.mjs', args));
}

export async function makeMerch(b = {}) {
  const { PRODUCTS } = await products();
  if (!artIds().includes(b.art)) throw new Error('Pick a Vault graphic to print');
  const title = str(b.title, 24);
  if (!title) throw new Error('Give it a title (1-3 words)');
  const all = !!b.all;
  const P = PRODUCTS[b.product];
  if (!all && !P) throw new Error('Pick a product');
  const args = ['--art', b.art, '--title', title, ...(all ? ['--all'] : ['--product', b.product])];
  if (!all && P.layouts.includes(b.layout)) args.push('--layout', b.layout);
  if (!all && Object.hasOwn(P.colours, b.colour)) args.push('--colour', b.colour);
  const sub = str(b.sub, 40);
  if (sub) args.push('--sub', sub);
  return start('merch', all ? `the full set of ${Object.keys(PRODUCTS).length} products from ${b.art}` : `"${title}" ${P.name.toLowerCase()} from ${b.art}`, () => step('merch.mjs', args));
}

export function makeAi(ctx, b = {}) {
  const k = AI_KINDS[b.kind];
  if (!k) throw new Error('Pick what to make');
  const prompt = str(b.prompt, Infinity); // no length limit (15 Nov, user: "allow an unlimited amount of characters")
  if (prompt.length < 3) throw new Error('Write a prompt - a few words is plenty');
  const angle = ANGLE_WORDS[Number(b.angle)] ? Number(b.angle) : k.angle;
  const style = STYLES[b.style] ? b.style : 'painted';
  const cols = Math.max(2, Math.min(6, Number(b.cols) || 4)), rows = Math.max(1, Math.min(4, Number(b.rows) || 2));
  const via = images.VIAS.includes(b.via) ? b.via : 'auto';
  const wrapper = Object.hasOwn(WRAPPERS, b.wrapper) ? b.wrapper : 'full';
  const vivid = b.vivid === true || b.vivid === '1';
  const wrapped = wrap({ kind: b.kind, prompt, angle, style, cols, rows, wrapper, vivid });
  const s = load();
  let id = `${b.kind}-${slug(prompt.split(/\s+/).slice(0, 4).join(' '))}`;
  for (let n = 2; s.ai.some((x) => x.id === id); n++) id = `${b.kind}-${slug(prompt.split(/\s+/).slice(0, 4).join(' '))}-${n}`;
  const item = { id, kind: b.kind, prompt, wrapped, wrapper, angle, style, via, cols: k.grid ? cols : undefined, rows: k.grid ? rows : undefined, at: Date.now(), status: 'making' };
  s.ai.unshift(item);
  return start('ai', `${k.label.toLowerCase()}: ${prompt.slice(0, 40)}`, async () => {
    say(`Prompt: ${wrapped}\n\nAsking the image makers (${via})…\n`);
    const [w, h] = k.size;
    // the camera guide picture goes with the wrapper's camera words (not with 'white' or 'none')
    const guide = ['full', 'camera'].includes(wrapper) ? angleGuide(angle) : undefined;
    const r = await images.generate(ctx, { prompt: wrapped, w, h, via, review: false, guide, guideWords: GUIDE_WORDS });
    const f = promoter.file(r.imageId);
    if (!f) throw new Error('The picture went missing from the library');
    item.by = r.by;
    say(`${r.by} drew it${r.note ? ` (${r.note})` : ''}. Finishing…\n`);
    const dir = path.join(AI_DIR, id);
    await step('ai-post.mjs', ['--in', f.path, '--dir', dir, '--id', id, '--mode', k.mode, ...(k.grid ? ['--cols', String(cols), '--rows', String(rows)] : [])]);
    fs.copyFileSync(f.path, path.join(dir, `${id}-raw.${f.path.split('.').pop()}`)); // the untouched original, kept
  }, (ok) => { item.status = ok ? 'made' : 'failed'; });
}

// ── 3D models through Tripo (the Asset Bench affiliate partner). Needs secrets.tripo.apiKey (panel ⚙). ──
const TRIPO = 'https://api.tripo3d.ai/v2/openapi';
const tripoKey = (ctx) => ctx.readSecrets().tripo?.apiKey || '';
async function tripo(ctx, route, init = {}) {
  const r = await fetch(`${TRIPO}/${route}`, { ...init, headers: { Authorization: `Bearer ${tripoKey(ctx)}`, ...(init.headers ?? {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.code !== 0) throw new Error(`Tripo ${route.split('/')[0]}: ${j.message || j.suggestion || r.status}`);
  return j.data;
}
async function download(url, to) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Download failed (${r.status})`);
  fs.writeFileSync(to, Buffer.from(await r.arrayBuffer()));
}
export function makeModel(ctx, b = {}) {
  if (!tripoKey(ctx)) throw new Error('Add your Tripo API key first (⚙ in the AI Studio)');
  const s = load();
  const from = b.from ? s.ai.find((x) => x.id === b.from && x.status === 'made') : null;
  if (b.from && !from) throw new Error('Pick a finished picture to model');
  const words = str(b.prompt, 500) || from?.prompt || '';
  if (!from && words.length < 3) throw new Error('Describe the model, or pick a picture to model');
  const low = b.lowPoly !== false;
  const prompt = `${words}, game-ready ${low ? 'low-poly ' : ''}3D model, clean topology, PBR textures, single object${/character|hero|npc|creature|knight|robot/i.test(words) ? ', neutral A-pose' : ''}`;
  let id = `model-${slug((from?.prompt ?? words).split(/\s+/).slice(0, 4).join(' '))}`;
  for (let n = 2; s.ai.some((x) => x.id === id); n++) id = `model-${slug((from?.prompt ?? words).split(/\s+/).slice(0, 4).join(' '))}-${n}`;
  const item = { id, kind: 'model', prompt: words, wrapped: from ? `from picture ${from.id}` : prompt, from: from?.id, at: Date.now(), status: 'making', by: 'Tripo' };
  s.ai.unshift(item);
  return start('model', `3D model: ${words.slice(0, 40)}`, async () => {
    let body;
    if (from) {
      say(`Uploading ${from.id} to Tripo…\n`);
      const fd = new FormData();
      fd.append('file', new Blob([fs.readFileSync(path.join(AI_DIR, from.id, `${from.id}.png`))], { type: 'image/png' }), `${from.id}.png`);
      const up = await tripo(ctx, 'upload', { method: 'POST', body: fd });
      body = { type: 'image_to_model', file: { type: 'png', file_token: up.image_token } };
    } else body = { type: 'text_to_model', prompt };
    const t = await tripo(ctx, 'task', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    say(`Tripo task ${t.task_id} started. Modelling (usually 1-3 minutes)…\n`);
    let d;
    for (let i = 0; i < 120; i++) { // up to 8 minutes
      await new Promise((r) => setTimeout(r, 4000));
      d = await tripo(ctx, `task/${t.task_id}`);
      if (i % 5 === 0) say(`  ${d.status} ${d.progress ?? ''}%\n`);
      if (['success', 'failed', 'cancelled', 'banned', 'expired'].includes(d.status)) break;
    }
    if (d?.status !== 'success') throw new Error(`Tripo said ${d?.status ?? 'nothing'}`);
    const o = d.output ?? {};
    const model = o.pbr_model || o.model || o.base_model;
    if (!model) throw new Error('Tripo finished but sent no model');
    const dir = path.join(AI_DIR, id);
    fs.mkdirSync(dir, { recursive: true });
    await download(typeof model === 'string' ? model : model.url, path.join(dir, `${id}.glb`));
    say('Model saved. Making its preview…\n');
    const shot = o.rendered_image ? (typeof o.rendered_image === 'string' ? o.rendered_image : o.rendered_image.url) : from ? null : null;
    const preview = path.join(dir, `${id}-render.${shot ? 'webp' : 'png'}`);
    if (shot) await download(shot, preview);
    else fs.copyFileSync(path.join(AI_DIR, from.id, `${from.id}.png`), preview);
    await step('ai-post.mjs', ['--in', preview, '--dir', dir, '--id', id, '--mode', shot ? 'cutout' : 'none']);
  }, (ok) => { item.status = ok ? 'made' : 'failed'; });
}

export function editAi({ id, action } = {}) {
  const s = load();
  const i = s.ai.find((x) => x.id === id);
  if (!i) throw new Error('No such item');
  if (i.status === 'making') throw new Error('It is still being made');
  if (action === 'delete') {
    s.ai = s.ai.filter((x) => x !== i);
    fs.rmSync(path.join(AI_DIR, i.id), { recursive: true, force: true });
    log('ai', `Deleted ${i.id}`);
  }
  save();
  return {};
}

// ── Hand it to the Vault Keeper: the file into vault-inbox, with a note of what it is ──
export async function send({ kind, id } = {}) {
  const s = load();
  const { PRODUCTS } = await products();
  const files = []; // [from, name]
  let note;
  if (kind === 'fx') {
    const p = presets().find((x) => x.id === id);
    if (!p) throw new Error('No such effect');
    files.push([path.join(FX(), p.id, `${p.id}.webp`), `fx-${p.id}.webp`]);
    note = { category: 'ui', sub: 'VFX & particles', angle: 0, name: `${p.id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')} FX`, note: 'Made by the Vault Artist (particle effect).' };
  } else if (kind === 'merch' || kind === 'tee') {
    if (!/^[a-z]+-[a-z0-9-]+$/.test(String(id))) throw new Error('No such product');
    const product = Object.keys(PRODUCTS).find((k) => id.startsWith(`${k}-`));
    files.push([path.join(MERCH(), `${id}.webp`), `${id}.webp`]);
    const P = PRODUCTS[product];
    note = { category: 'merch', sub: P?.sub ?? 'T-shirts', art: product ? id.slice(product.length + 1) : '', note: `Made by the Vault Artist (${P?.name ?? 'merch'} mockup; print file in vault-prints/${id}-print.png).` };
  } else if (kind === 'ai') {
    const i = s.ai.find((x) => x.id === id && x.status === 'made');
    if (!i) throw new Error('Make it first');
    const dir = path.join(AI_DIR, i.id);
    if (i.kind === 'model') {
      files.push([path.join(dir, `${i.id}.glb`), `${i.id}.glb`], [path.join(dir, `${i.id}.png`), `${i.id}.png`]);
      note = { category: 'models', sub: 'Game-ready models', name: str(i.prompt, 60), note: 'Made by the Vault Artist with Tripo. The preview goes on the site; the model stays private.' };
    } else {
      const k = AI_KINDS[i.kind];
      files.push([path.join(dir, `${i.id}.png`), `${i.id}.png`]);
      note = { category: k.cat, sub: k.sub, angle: i.angle, style: i.style === 'low-poly' ? 'low-poly' : ['pixel', 'painted', 'cartoon'].includes(i.style) ? i.style : '', name: str(i.prompt, 60), note: `Made by the Vault Artist with AI (${i.by ?? 'image maker'}), drawn at ${ANGLES[i.angle] ?? i.angle} - check the angle before approving.` };
    }
  } else throw new Error('Send an effect, a product or an AI piece');
  for (const [from] of files) if (!fs.existsSync(from)) throw new Error('Make it first');
  const slugOf = files[0][1].replace(/\.[^.]+$/, '');
  if (catalog().ids.has(slugOf)) throw new Error(`'${slugOf}' is already in the Vault`);
  if (fs.existsSync(path.join(INBOX(), files[0][1]))) throw new Error('It is already waiting in the Keeper\'s inbox');
  fs.mkdirSync(INBOX(), { recursive: true });
  for (const [from, name] of files) fs.copyFileSync(from, path.join(INBOX(), name));
  fs.writeFileSync(path.join(INBOX(), `${slugOf}.vault.json`), JSON.stringify({ ...note, from: 'vault-artist' }, null, 2));
  s.sent[`${kind === 'tee' ? 'merch' : kind}:${id}`] = Date.now();
  log('send', `Sent ${files.map(([, n]) => n).join(' + ')} to the Vault Keeper's inbox`);
  save();
  return { sent: files.map(([, n]) => n).join(' + ') };
}

// ── ⏱ Automation (16 Nov, user: "put automation tab on the vault artist and keeper" -> "make art from a prompt list"):
// a list of prompts he works down on his own. Every `everyHours` the next one is made exactly as AI Studio would (its
// kind, style, camera and wrapper), then sent to the Keeper's inbox as a draft - nothing reaches the Vault without the
// Keeper's approval. One at a time, never while another job runs; when the list is empty he stops and says so.
const AUTO_DEFAULT = { on: false, everyHours: 6, via: 'auto', send: true, at: 0, current: null };
const autoOf = (s) => {
  const a = (s.auto ??= {});
  for (const [k, v] of Object.entries(AUTO_DEFAULT)) if (a[k] === undefined) a[k] = v;
  a.queue ??= [];
  a.history ??= [];
  return a;
};
const cleanEntry = (b = {}) => {
  if (!AI_KINDS[b.kind]) throw new Error('Pick what to make');
  const prompt = str(b.prompt, Infinity);
  if (prompt.length < 3) throw new Error('Write a prompt - a few words is plenty');
  const k = AI_KINDS[b.kind];
  return {
    id: crypto.randomBytes(4).toString('hex'), kind: b.kind, prompt,
    angle: ANGLE_WORDS[Number(b.angle)] ? Number(b.angle) : k.angle,
    style: STYLES[b.style] ? b.style : 'painted',
    wrapper: Object.hasOwn(WRAPPERS, b.wrapper) ? b.wrapper : 'full',
    ...(k.grid ? { cols: Math.max(2, Math.min(6, Number(b.cols) || 4)), rows: Math.max(1, Math.min(4, Number(b.rows) || 2)) } : {}),
  };
};

export function setAuto(ctx, { on, everyHours, via, send: sendIt } = {}) {
  const s = load();
  const a = autoOf(s);
  if (everyHours !== undefined) a.everyHours = Math.max(1, Math.min(168, Math.round(Number(everyHours)) || 6));
  if (via !== undefined) a.via = images.VIAS.includes(via) ? via : 'auto';
  if (sendIt !== undefined) a.send = !!sendIt;
  if (on !== undefined) {
    if (on && !a.queue.length) throw new Error('Add at least one prompt to the list first.');
    if (on && !a.on) a.at = 0; // the first one starts now
    a.on = !!on;
    log('auto', on ? `⏱ Automation on: the next prompt every ${a.everyHours} h (${a.queue.length} in the list)` : '⏱ Automation off');
  }
  save();
  return a;
}

/** The list: add | remove | up | down | clear. */
export function editQueue({ action, entry, id } = {}) {
  const s = load();
  const a = autoOf(s);
  const at = a.queue.findIndex((x) => x.id === id);
  if (action === 'add') { if (a.queue.length >= 200) throw new Error('The list holds 200 prompts'); a.queue.push(cleanEntry(entry)); }
  else if (action === 'remove' && at >= 0) a.queue.splice(at, 1);
  else if ((action === 'up' || action === 'down') && at >= 0) {
    const to = action === 'up' ? at - 1 : at + 1;
    if (to >= 0 && to < a.queue.length) [a.queue[at], a.queue[to]] = [a.queue[to], a.queue[at]];
  } else if (action === 'clear') a.queue = [];
  save();
  return a.queue;
}

/** Once a minute (vite.config.js): finish off the one being made, then start the next when it's due. */
export async function tick(ctx, now = Date.now()) {
  try { factory.tick(ctx); } catch (e) { log('factory', `🧬 ${e.message}`, false); } // 🧬 carries on after a restart
  const s = load();
  const a = autoOf(s);
  if (a.current) {
    const i = s.ai.find((x) => x.id === a.current.aiId);
    if (i?.status === 'making') return;
    const h = { at: now, prompt: a.current.prompt, kind: a.current.kind, id: i?.id ?? null, ok: i?.status === 'made' };
    if (h.ok && a.send) {
      try { await send({ kind: 'ai', id: i.id }); h.sent = true; } catch (e) { h.error = `made, but not sent: ${e.message}`; }
    } else if (!h.ok) h.error = s.lastJob?.ok === false ? s.lastJob.label : 'it was not made';
    a.history.unshift(h);
    a.history.length = Math.min(a.history.length, 40);
    log('auto', h.ok ? `⏱ Made “${str(h.prompt, 50)}”${h.sent ? ' and sent it to the Keeper' : ''}` : `⏱ Couldn't make “${str(h.prompt, 50)}”: ${h.error}`, h.ok);
    a.current = null;
    save();
  }
  if (!a.on || job) return;
  if (!a.queue.length) { a.on = false; log('auto', '⏱ The prompt list is empty - automation stopped', false); save(); return; }
  if (now - a.at < a.everyHours * 3600e3) return;
  const next = a.queue[0];
  a.at = now;
  try {
    makeAi(ctx, { ...next, via: a.via });
    a.current = { aiId: s.ai[0].id, prompt: next.prompt, kind: next.kind, at: now };
    a.queue.shift();
  } catch (e) {
    log('auto', `⏱ Couldn't start “${str(next.prompt, 50)}”: ${e.message}`, false);
  }
  save();
}

function autoView(s) {
  const a = autoOf(s);
  return { on: a.on, everyHours: a.everyHours, via: a.via, send: a.send, queue: a.queue, history: a.history.slice(0, 15), current: a.current, next: a.on && a.queue.length ? Math.max(a.at + a.everyHours * 3600e3, Date.now()) : null };
}

export function setup(ctx, { tripoKey: k } = {}) {
  const key = str(k, 200);
  ctx.writeSecrets({ tripo: key ? { apiKey: key } : null });
  log('setup', key ? 'Tripo key saved' : 'Tripo key removed');
  save();
  return { tripo: !!key };
}

export async function state(ctx) {
  const s = load();
  const { PRODUCTS, LAYOUT_NAMES } = await products();
  let makers = [];
  try { makers = images.chain(ctx).map(({ id, name, note, ready }) => ({ id, name, note, ready })); } catch { /* none */ }
  return {
    ok: true,
    root: ROOT,
    ready: fs.existsSync(SCRIPTS()),
    effects: effects(),
    merch: merch(PRODUCTS),
    ai: aiItems(),
    products: PRODUCTS,
    layouts: LAYOUT_NAMES,
    kinds: Object.fromEntries(Object.entries(AI_KINDS).map(([k, v]) => [k, { label: v.label, icon: v.icon, cat: v.cat, sub: v.sub, angle: v.angle, grid: !!v.grid, mode: v.mode }])),
    angles: ANGLES,
    styles: Object.keys(STYLES),
    wrappers: WRAPPERS,
    makers,
    tripo: !!tripoKey(ctx),
    art: artIds(),
    job: job ? { kind: job.kind, label: job.label, at: job.at, out: job.out.slice(-1200) } : null,
    lastJob: s.lastJob ?? null,
    auto: autoView(s), // ⏱ automation
    chars: factory.list(), // 🧬 Character Factory
    meshy: factory.keyed(ctx),
    kling: factory.klingKeyed(ctx), // 🎬 action videos (17 Nov)
    charStyles: Object.keys(factory.STYLES),
    charStages: factory.STAGES.map((k) => [k, factory.STAGE_NAMES[k]]),
    activity: s.activity.slice(0, 40),
  };
}

/** His hologram board (logoGecko.js polls it). */
export async function status() {
  const s = load();
  const { PRODUCTS } = await products();
  const fx = effects(), m = merch(PRODUCTS), ai = s.ai.filter((i) => i.status === 'made');
  const unsent = fx.filter((e) => e.made && !e.sent).length + m.filter((x) => !x.sent && !x.inVault).length + ai.filter((i) => !sentOf(`ai:${i.id}`, i.id)).length;
  const failed = s.lastJob && !s.lastJob.ok;
  const message = job ? `Making ${job.label}…` : failed ? 'Last job failed - open me' : unsent ? `${unsent} made, not sent to the Keeper` : 'Ready to make art, effects and merch';
  return {
    agent: 'artist',
    link: { connected: fs.existsSync(SCRIPTS()), label: 'THE VAULT · BLUE & GOLD' },
    visual: { state: failed ? 'error' : job ? 'delivering' : unsent ? 'waiting' : 'idle', message },
    attention: failed ? 1 : 0,
    tiles: [
      { label: 'AI art', value: ai.length },
      { label: 'Merch', value: m.length },
      { label: 'To send', value: unsent },
      { label: 'Job', value: job ? 'on' : 'idle' },
    ],
    stages: [
      { id: 'make', name: 'Make', state: job ? 'running' : failed ? 'failed' : 'idle' },
      { id: 'send', name: 'Send', state: unsent ? 'waiting_approval' : 'idle' },
      { id: 'keeper', name: 'Keeper', state: 'idle' },
    ],
    job: null,
  };
}

export async function handle(req, res, url, send_, readBody, ctx) {
  if (!url.startsWith('/api/artist/')) return false;
  const route = url.split('?')[0].slice('/api/artist/'.length);
  try {
    if (req.method === 'GET' && route === 'state') return send_(200, await state(ctx)), true;
    if (req.method === 'GET' && route === 'status') return send_(200, await status()), true;
    if (req.method === 'GET' && route === 'wrap') { // the full prompt, live in the panel as you type
      const q = new URL(url, 'http://x').searchParams;
      const kind = AI_KINDS[q.get('kind')] ? q.get('kind') : 'building';
      return send_(200, { ok: true, prompt: wrap({ kind, prompt: q.get('prompt') || '…', angle: Number(q.get('angle')), style: q.get('style'), cols: Number(q.get('cols')) || 4, rows: Number(q.get('rows')) || 2, wrapper: q.get('wrapper') || 'full', vivid: q.get('vivid') === '1' }) }), true;
    }
    // 🧬 a character's files (artwork, models, clips, the ZIP)
    const cf = req.method === 'GET' && route.match(/^char\/([\w-]+)\/file\/(.+)$/);
    if (cf) {
      const p = factory.filePath(decodeURIComponent(cf[1]), cf[2].split('/').map(decodeURIComponent).join('/'));
      if (!p) return send_(404, { ok: false, error: 'No such file' }), true;
      res.setHeader('content-type', MIME[p.split('.').pop().toLowerCase()] ?? 'application/octet-stream');
      if (p.endsWith('.zip')) res.setHeader('content-disposition', `attachment; filename="${path.basename(p)}"`);
      res.setHeader('cache-control', 'private, max-age=60');
      fs.createReadStream(p).pipe(res);
      return true;
    }
    if (req.method === 'GET' && route.startsWith('file/')) {
      const [kind, ...rest] = route.slice(5).split('/').map(decodeURIComponent);
      if (kind === 'art' && !/^[a-z0-9-]+(-sm)?\.webp$/.test(rest.join('/'))) return send_(404, { ok: false, error: 'No such file' }), true;
      const base = { fx: FX(), merch: MERCH(), art: path.join(ROOT, 'public/vault'), ai: AI_DIR }[kind];
      const p = base && path.resolve(base, ...rest);
      if (!p || !p.startsWith(base + path.sep) || !fs.existsSync(p)) return send_(404, { ok: false, error: 'No such file' }), true;
      res.setHeader('content-type', MIME[p.split('.').pop().toLowerCase()] ?? 'application/octet-stream');
      res.setHeader('cache-control', 'private, max-age=300');
      fs.createReadStream(p).pipe(res);
      return true;
    }
    if (req.method !== 'POST') return send_(405, { ok: false, error: 'Use POST' }), true;
    if (!authorised(req, ctx)) return send_(403, { ok: false, error: 'Not authorised: sign in through Cloudflare Access as the owner.' }), true;
    const body = await readBody(req);
    let out;
    if (route === 'make/particles') out = makeParticles(body);
    else if (route === 'make/merch' || route === 'make/tee') out = await makeMerch(route === 'make/tee' ? { ...body, product: 'tee' } : body);
    else if (route === 'make/ai') out = makeAi(ctx, body);
    else if (route === 'make/model') out = makeModel(ctx, body);
    else if (route === 'send') out = await send(body);
    else if (route.startsWith('ai/')) out = editAi({ id: decodeURIComponent(route.slice(3)), ...body });
    else if (route === 'setup') out = setup(ctx, body);
    else if (route === 'auto') out = { auto: setAuto(ctx, body) }; // ⏱ automation on/off and settings
    else if (route === 'auto/queue') out = { queue: editQueue(body) }; // ⏱ the prompt list
    else if (route === 'char') out = { char: factory.create(ctx, body) }; // 🧬 a new character
    else if (route === 'char-setup') out = factory.setup(ctx, body);
    else if (/^char\/[\w-]+\/prompt$/.test(route)) out = await factory.writePrompt(ctx, route.split('/')[1], body); // ✍ prompt from the model / a picture
    else if (/^char\/[\w-]+\/artwork$/.test(route)) out = await factory.makeArtwork(ctx, route.split('/')[1], body); // 🎨 draw artwork
    else if (route.startsWith('char/')) out = { char: factory.act(ctx, decodeURIComponent(route.slice(5)), body) };
    else return send_(404, { ok: false, error: 'Unknown Vault Artist route' }), true;
    return send_(200, { ok: true, ...out }), true;
  } catch (e) {
    return send_(400, { ok: false, error: e.message }), true;
  }
}
