// 🧬 The Vault Artist's Character Factory (17 Nov 2026, user brief "VAULT ARTIST — CHARACTER FACTORY"): an idea or a
// picture in, a commercial game-ready character package out. A tab of the Vault Artist (src/map/vaultArtistPanel.js),
// not a new agent. Every step is saved to data/character-factory.json with its Meshy task ids, so a restart picks up
// where it left off (tick() from vaultArtist.tick, once a minute).
//
//   concept  the character drawn front, side and back on white (the image chain; side + back get the front as their
//            reference, so it's the same character) - or your own pictures as they are. Waits for your approval.
//   model    Meshy image-to-3D (multi-image with all three views): textured, PBR, A-pose where Meshy offers it.
//   rig      Meshy auto-rigging: skeleton + skin weights, rigged GLB and FBX, plus its basic walk/run clips.
//   anim     Meshy animation library: 5-10 clips that suit the character (idle, walk, run, attack, jump, hit, death...).
//   qc       AssetBench scripts/vault-artist/char-qc.mjs: geometry, textures, UVs, skeleton, every clip, every export.
//   art      previews of the finished model (front, side, back, three-quarter; char-render.mjs), a splash drawn from
//            the three-quarter render, and the product title, description and tags.
//   pack     char-pack.mjs: only files that exist and passed QC, specs, licence, one ZIP.
// Nothing is skipped quietly: a step Meshy can't do is written into the stage's `notes` and the QC report.
//
// ⬆ Your own model (17 Nov, user brief "EXISTING MODEL TO PREMIUM CHARACTER PACK" - "add this as a feature" of the
// same maker): upload a GLB / GLTF / FBX / OBJ (or a ZIP with its textures), rigged or not. The original is kept
// untouched in original/. All on AssetBench's own tools (user: "no blender") - scripts/vault-artist/char-model.mjs:
//   inspect  read into GLB (FBX / OBJ through three.js), then geometry, materials, UVs, skeleton, clips, size, integrity
//   process  only what's broken is repaired; upright, centred, feet on the ground; static + rigged exports (FBX by
//            AssetBench's own writer), each of its clips on its own, and all of them on one rig
//   rig      your rig kept if it has one (checked, not re-rigged) - else Meshy auto-rig; "Rig with Meshy" re-rigs a copy
//   anim     your clips, or Meshy's library on a Meshy rig; then all of them on one rig (character-animated.glb/.fbx)
//   qc / art / video / pack as above (the pack in Models/ Animations/ Textures/ Artwork/ Documentation/).
// A model over Meshy's rigging limit is remeshed by Meshy first (17 Nov: an 889,826-triangle model was refused).
//
//   GET  /api/artist/chars                         -> { chars }
//   GET  /api/artist/char/<id>/file/<name>         -> a file of his (images, GLB, the ZIP)
//   POST /api/artist/char                          <- { name, description, style, via, images: [dataURL...] }
//   POST /api/artist/char/<id>                     <- { action: approve | regenerate | retry | delete, stage? }
//   POST /api/artist/char-setup                    <- { meshyKey }  (kept in data/secrets.json, never sent back)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import * as images from './imageChain.js';
import * as promoter from './promoter.js';
import { ROOT } from './vaultAgent.js';

const FILE = path.resolve('data/character-factory.json');
const DIR = path.resolve('data/character-factory');
const SCRIPTS = () => path.join(ROOT, 'scripts/vault-artist');
const MESHY = 'https://api.meshy.ai/openapi';
export const STAGES = ['concept', 'model', 'rig', 'anim', 'qc', 'art', 'video', 'pack'];
export const UPLOAD_STAGES = ['inspect', 'process', 'rig', 'anim', 'qc', 'art', 'video', 'pack'];
const stagesOf = (c) => (c.source === 'upload' ? UPLOAD_STAGES : STAGES);
export const STAGE_NAMES = { inspect: 'Inspect', process: 'Clean-up', concept: 'Concept art', model: '3D model', rig: 'Rigging', anim: 'Animations', qc: 'Quality check', art: 'Product art', video: 'Action video', pack: 'Package' };
export const STYLES = {
  stylised: 'stylised 3D game character, appealing proportions, clean readable shapes, hand-painted PBR look',
  realistic: 'realistic 3D game character, believable proportions and materials, detailed PBR surfaces',
  cartoon: 'cartoon 3D game character, chunky proportions, bold simple shapes and colours',
  'low-poly': 'low-poly 3D game character, flat-shaded facets, simple clear silhouette',
  anime: 'anime-style 3D game character, cel-shaded look, expressive features',
  'sci-fi': 'sci-fi 3D game character, armour panels, tech details, glowing accents',
  fantasy: 'fantasy 3D game character, crafted armour and cloth, ornate details',
};
// Which clips suit which character - matched against the Meshy library's action names (first hit per slot wins).
// 17 Nov (user's pack spec): the same ten every time, in this order - Idle, Walk, Run, Attack, Jump, Death, Hit
// reaction, Special ability, Victory, Talking. Each is matched against the Meshy library's action names.
export const ACTION_SLOTS = [
  ['idle', /^idle\b|idle_?0?1|standing idle|breathing idle|\bidle\b/i],
  ['walk', /^walk(ing)?\b|walk_?forward|\bwalk(ing)?\b/i],
  ['run', /^run(ning)?\b|run_?forward|jog|\brun(ning)?\b/i],
  ['attack', /attack|punch|slash|sword|strike|combo/i],
  ['jump', /jump/i],
  ['death', /death|dying|die\b|fall(ing)? dead|dead/i],
  ['hit', /hit|react|impact|damage|hurt/i],
  ['special', /spell|cast|magic|power|special|skill|spin|flip|kick|charge/i],
  ['victory', /victory|cheer|celebrat|win\b|triumph|fist pump/i],
  ['talking', /talk|speak|conversation|explain|chat|gestur/i],
];
export const SLOT_NAMES = { idle: 'Idle', walk: 'Walk', run: 'Run', attack: 'Attack', jump: 'Jump', death: 'Death', hit: 'Hit reaction', special: 'Special ability', victory: 'Victory', talking: 'Talking', walking: 'Walk', running: 'Run' };
const MAX_ANIMS = 10;
const RIG_TRI_LIMIT = 300000; // Meshy rigs up to 380,000 and asks for 300,000 or less after a remesh
const REMESH_QUADS = 50000; // Meshy's topology remesh, quad (17 Nov, user: "use topology for the reduction in triangles") - clean edge loops deform well once rigged
const REMESH_TO = REMESH_QUADS * 2; // ≈ triangles in the game files (a quad is two)
const MIN_ANIMS = 5;

const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
let store = null;
const load = () => (store ??= { chars: [], ...readJson(FILE, {}) });
const save = () => { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(load(), null, 2)); };
const str = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'character';
const dirOf = (c) => path.join(DIR, c.id);
const now = () => Date.now();
const meshyKey = (ctx) => ctx.readSecrets().meshy?.apiKey || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function note(c, stage, text, ok = true) {
  c.log = [{ at: now(), stage, text, ok }, ...(c.log ?? [])].slice(0, 80);
}
const stageOf = (c, s) => (c.stages[s] ??= { status: 'waiting' });

// ── Meshy (server-side only; the key never reaches the browser) ──
async function meshy(ctx, method, route, body) {
  const key = meshyKey(ctx);
  if (!key) throw new Error('No Meshy key - add it in 🧬 Characters → ⚙');
  const r = await fetch(`${MESHY}${route}`, { method, headers: { Authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(`Meshy ${route.split('/').slice(0, 3).join('/')}: ${j.message ?? j.error ?? `HTTP ${r.status}`}`); e.status = r.status; throw e; }
  return j;
}
/** Polls a Meshy task until it's done (every 8 s, up to 30 min). */
async function waitTask(ctx, route, id, c, stage) {
  const st = stageOf(c, stage);
  for (let i = 0; i < 225; i++) {
    const t = await meshy(ctx, 'GET', `${route}/${id}`);
    st.progress = t.progress ?? st.progress;
    if (t.status === 'SUCCEEDED') return t;
    if (t.status === 'FAILED' || t.status === 'CANCELED' || t.status === 'EXPIRED') throw new Error(`Meshy ${stage}: ${t.task_error?.message || t.status.toLowerCase()}`);
    save();
    await sleep(8000);
  }
  throw new Error(`Meshy ${stage}: still not finished after 30 minutes (task ${id}) - press Retry to keep waiting`);
}
async function download(url, to) {
  const r = await fetch(url, { signal: AbortSignal.timeout(300000) });
  if (!r.ok) throw new Error(`Download failed (${r.status})`);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, Buffer.from(await r.arrayBuffer()));
  return path.basename(to);
}
const dataUrl = (file) => `data:image/${file.endsWith('.png') ? 'png' : 'jpeg'};base64,${fs.readFileSync(file).toString('base64')}`;

/** Runs one of AssetBench's vault-artist scripts with node; resolves with its stdout. */
function script(name, args) {
  return new Promise((ok, fail) => {
    const p = spawn(process.execPath, [path.join(SCRIPTS(), name), ...args], { cwd: ROOT, windowsHide: true });
    let out = '', err = '';
    p.stdout.on('data', (b) => { out += b; });
    p.stderr.on('data', (b) => { err += b; });
    p.on('error', fail);
    p.on('close', (code) => (code === 0 ? ok(out) : fail(new Error(`${name}: ${(err || out).trim().split('\n').slice(-3).join(' ') || `exit ${code}`}`))));
  });
}

// ── AssetBench's model tools (scripts/vault-artist/char-model.mjs): import, inspect, process, combine, maps ──
async function tool(mode, args) {
  const out = await script('char-model.mjs', [mode, ...args]);
  const j = JSON.parse(out.trim().split('\n').pop());
  if (!j.ok) throw new Error(j.error || `${mode} failed`);
  return j;
}
const glbData = (file) => `data:model/gltf-binary;base64,${fs.readFileSync(file).toString('base64')}`;
const worst = (a, b) => (a === 'bad' || b === 'bad' ? 'bad' : a === 'warn' || b === 'warn' ? 'warn' : 'ok');

// ── The stages ──
const VIEW_WORDS = {
  front: 'full-body front view, facing the camera, standing in a relaxed A-pose with arms slightly away from the body, the whole figure visible from head to feet',
  side: 'full-body side view (profile, facing left), same A-pose, the whole figure visible from head to feet',
  back: 'full-body back view, seen from behind, same A-pose, the whole figure visible from head to feet',
};
const SHEET = 'character reference for 3D modelling: orthographic, even neutral studio lighting, plain flat pure white background, no shadows, no props on the ground, no text, no logos, no watermark';

async function concept(ctx, c) {
  const st = stageOf(c, 'concept');
  const dir = dirOf(c);
  const ups = (c.uploads ?? []).map((f) => path.join(dir, f));
  st.files = {};
  if (c.via === 'mine') {
    // Your own pictures, as they are: front first, then side and back if given.
    if (!ups.length) throw new Error('Upload at least one picture, or pick an image maker');
    ['front', 'side', 'back'].forEach((v, i) => { if (ups[i]) st.files[v] = path.basename(ups[i]); });
    st.notes = [`Your ${ups.length} picture${ups.length === 1 ? '' : 's'} used as they are`];
    return;
  }
  const style = STYLES[c.style] ?? STYLES.stylised;
  const draw = async (view, ref) => {
    const prompt = `${c.description || c.name}. ${style}. ${VIEW_WORDS[view]}. ${SHEET}.`;
    const guide = ref ? fs.readFileSync(ref) : undefined;
    const guideWords = ref ? `REFERENCE: the attached image shows the character${view === 'front' ? ' to base this on - keep its identity, outfit, colours and proportions, redrawn as an original design' : ' from the front - draw the SAME character, identical outfit, colours and proportions'}. ` : '';
    const r = await images.generate(ctx, { prompt, w: 1024, h: 1536, via: c.via || 'auto', review: false, guide, guideWords });
    const f = promoter.file(r.imageId);
    if (!f) throw new Error('The picture went missing');
    const name = `concept-${view}.${f.path.split('.').pop()}`;
    fs.copyFileSync(f.path, path.join(dir, name));
    promoter.remove(r.imageId);
    st.files[view] = name;
    st.by = r.by;
    save();
    return path.join(dir, name);
  };
  const front = await draw('front', ups[0]);
  await draw('side', front);
  await draw('back', front);
  if (!/openai|gemini/i.test(st.by ?? '')) st.notes = [`${st.by} can't look at a reference picture, so the side and back may not match the front exactly - Regenerate with OpenAI or Gemini for a consistent set`];
}

async function inspect(ctx, c) {
  const st = stageOf(c, 'inspect');
  const dir = dirOf(c);
  // Into GLB first (FBX / OBJ / GLTF / ZIP), so everything after works on one format; this is also the 3D preview.
  const imp = await tool('import', ['--in', path.join(dir, 'original', c.original), '--out', path.join(dir, 'upload.glb')]);
  const r = await tool('inspect', ['--in', path.join(dir, 'upload.glb')]);
  st.report = r;
  st.preview = 'upload.glb';
  const n = [...(imp.notes ?? [])];
  if (imp.from && imp.from !== 'GLB') n.unshift(`Read from ${imp.from}${imp.clips ? ` with ${imp.clips} clip${imp.clips === 1 ? '' : 's'}` : ''}`);
  const i = r.integrity ?? {};
  if (r.no_uv?.length) n.push(`${r.no_uv.length} part${r.no_uv.length === 1 ? '' : 's'} without UVs (${r.no_uv.slice(0, 4).join(', ')}${r.no_uv.length > 4 ? '…' : ''}) - textures can't be baked onto them`);
  if (!Object.values(r.materials ?? {}).some((m) => m.BaseColour)) n.push('No texture maps - it uses flat material colours');
  const bigTex = Object.values(r.materials ?? {}).flatMap((m) => Object.values(m)).filter((t) => t.size?.[0] > 4096);
  if (bigTex.length) n.push(`${bigTex.length} texture${bigTex.length === 1 ? '' : 's'} over 4096 px - heavy for most games (Texture Resizer)`);
  if (i.flipped) n.push(`${i.flipped} edges with mixed face directions - will be made consistent`);
  if (i.loose_verts || i.loose_edges) n.push(`${i.loose_verts + i.loose_edges} loose vertices/edges - will be removed`);
  if (!r.upright) n.push('Not standing upright - will be turned upright');
  if (!r.centred) n.push('Off-centre or not on the ground - will be centred, feet on the ground');
  if (r.triangles > RIG_TRI_LIMIT && !r.skeleton) n.push(`${r.triangles.toLocaleString('en-GB')} triangles - over Meshy's rigging limit, so Meshy remeshes it first (quad topology, ${REMESH_QUADS.toLocaleString('en-GB')} quads)`);
  n.push(r.skeleton ? `Rigged: ${r.skeleton.bones} bones${r.skeleton.humanoid ? ', humanoid' : ''}${r.skeleton.rest ? `, ${r.skeleton.rest.pose}` : ''}, ${r.clips.length} animation${r.clips.length === 1 ? '' : 's'}${c.rigMode === 'meshy' ? ' - you chose to re-rig it with Meshy' : ' - the rig will be kept'}` : 'No skeleton - it will be rigged with Meshy');
  st.notes = n;
}

async function processModel(ctx, c) {
  const st = stageOf(c, 'process');
  const dir = dirOf(c);
  // A clean slate: a re-run (e.g. after "Rig with Meshy") must not mix in the last run's files. original/ is never touched.
  for (const f of ['animations', 'textures', 'previews']) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
  for (const f of fs.readdirSync(dir)) if (/^(model-|character-|splash\.|action-video|pack\.json|.*\.zip$)/.test(f)) fs.rmSync(path.join(dir, f), { force: true });
  const slots = path.join(dir, '.slots.json');
  fs.writeFileSync(slots, JSON.stringify(ACTION_SLOTS.map(([k, re]) => [k, re.source])));
  const r = await tool('process', ['--in', path.join(dir, 'upload.glb'), '--dir', dir, '--slots', slots, ...(c.rigMode === 'meshy' ? ['--strip-rig', '1'] : [])]);
  st.report = r;
  st.notes = [...(r.notes ?? [])];
  c.ownRig = !!r.rigged && c.rigMode !== 'meshy';
  if (!r.rigged) st.notes.push('Static model ready - Meshy rigs it next (skeleton + skin weights)');
}

async function model(ctx, c) {
  const st = stageOf(c, 'model');
  const dir = dirOf(c);
  const views = ['front', 'side', 'back'].map((v) => c.stages.concept?.files?.[v]).filter(Boolean).map((f) => path.join(dir, f));
  if (!views.length) throw new Error('No concept art to build from');
  const base = { ai_model: 'latest', should_texture: true, enable_pbr: true, topology: 'triangle', target_polycount: 30000, should_remesh: true, symmetry_mode: 'auto' }; // should_remesh: without it the polycount is ignored (17 Nov: 889k triangles came back)
  st.notes = [];
  if (!st.taskId) {
    const multi = views.length > 1;
    const route = multi ? '/v1/multi-image-to-3d' : '/v1/image-to-3d';
    const input = multi ? { image_urls: views.map(dataUrl) } : { image_url: dataUrl(views[0]) };
    let r;
    try { r = await meshy(ctx, 'POST', route, { ...input, ...base, pose_mode: 'a-pose' }); }
    catch (e) {
      if (e.status !== 400) throw e;
      st.notes.push(`Meshy wouldn't take the A-pose setting here (${e.message}) - made without it; the pose follows the concept art`);
      r = await meshy(ctx, 'POST', route, { ...input, ...base });
    }
    Object.assign(st, { taskId: r.result, route });
    save();
  }
  const t = await waitTask(ctx, st.route, st.taskId, c, 'model');
  st.files = {};
  if (t.model_urls?.glb) st.files.glb = await download(t.model_urls.glb, path.join(dir, 'model-textured.glb'));
  else throw new Error('Meshy finished but sent no GLB');
  if (t.model_urls?.fbx) st.files.fbx = await download(t.model_urls.fbx, path.join(dir, 'model-textured.fbx'));
  const tex = t.texture_urls?.[0] ?? {};
  for (const [k, u] of Object.entries(tex)) if (u) st.files[`tex_${k}`] = await download(u, path.join(dir, 'textures', `${k}.png`));
  if (!tex.normal || !tex.metallic || !tex.roughness) st.notes.push(`Meshy sent ${Object.keys(tex).filter((k) => tex[k]).join(', ') || 'no'} texture maps - a full PBR set is base colour, metallic, roughness and normal`);
  if (t.thumbnail_url) st.files.thumb = await download(t.thumbnail_url, path.join(dir, 'model-thumb.png'));
}

/** Meshy Remesh: the model down to REMESH_TO triangles (textures kept), saved as the static model; the dense one is kept. */
async function remesh(ctx, c, st, tris) {
  const dir = dirOf(c);
  if (!st.remeshTask) {
    const src = c.source === 'upload' ? { model_url: glbData(path.join(dir, 'model-textured.glb')) } : { input_task_id: c.stages.model.taskId };
    const r = await meshy(ctx, 'POST', '/v1/remesh', { ...src, target_formats: ['glb', 'fbx'], topology: 'quad', target_polycount: REMESH_QUADS });
    Object.assign(st, { remeshTask: r.result, remeshFrom: tris ?? null });
    save();
  }
  const t = await waitTask(ctx, '/v1/remesh', st.remeshTask, c, 'rig');
  if (!t.model_urls?.glb) throw new Error('Meshy remeshed it but sent no GLB');
  for (const ext of ['glb', 'fbx']) {
    const cur = path.join(dir, `model-textured.${ext}`);
    if (fs.existsSync(cur) && !fs.existsSync(path.join(dir, `model-dense.${ext}`))) fs.renameSync(cur, path.join(dir, `model-dense.${ext}`));
    if (t.model_urls[ext]) await download(t.model_urls[ext], cur);
  }
  st.remeshUrl = t.model_urls.glb;
  save();
}

async function rig(ctx, c) {
  const st = stageOf(c, 'rig');
  const dir = dirOf(c);
  st.notes = [];
  if (c.source === 'upload' && c.ownRig) {
    // Your rig, kept: the clean-up has already checked it and exported it with each clip (process stage).
    const sk = c.stages.process?.report?.skeleton ?? {};
    st.own = true;
    st.files = { glb: 'character-rigged.glb', ...(fs.existsSync(path.join(dir, 'character-rigged.fbx')) ? { fbx: 'character-rigged.fbx' } : {}) };
    if (!fs.existsSync(path.join(dir, st.files.glb))) throw new Error('The rigged export is missing - Retry the clean-up');
    st.notes.push(`Your rig kept as it is (not re-rigged): ${sk.bones} bones${sk.humanoid ? ', humanoid' : ', not a standard humanoid'}${sk.rest ? `, ${sk.rest.pose}` : ''}${sk.unweighted ? `, ${sk.unweighted} unweighted vertices` : ', every vertex weighted'}`);
    return;
  }
  const known = c.stages.process?.report?.triangles;
  if (!st.taskId) {
    if (!st.remeshUrl && known > RIG_TRI_LIMIT) await remesh(ctx, c, st, known);
    const body = (src) => ({ ...src, height_meters: c.height ?? 1.8 });
    const first = st.remeshTask ? { input_task_id: st.remeshTask } : c.source === 'upload' ? { model_url: glbData(path.join(dir, 'model-textured.glb')) } : { input_task_id: c.stages.model.taskId };
    let r;
    try { r = await meshy(ctx, 'POST', '/v1/rigging', body(first)); }
    catch (e) {
      if (st.remeshTask && e.status === 400 && !/triangle/i.test(e.message)) r = await meshy(ctx, 'POST', '/v1/rigging', body({ model_url: st.remeshUrl })); // a remesh task id not taken: its file instead
      else if (!st.remeshTask && /triangle/i.test(e.message)) {
        const m = /([\d,]+)\s*triangles/i.exec(e.message);
        await remesh(ctx, c, st, m ? Number(m[1].replace(/,/g, '')) : null);
        try { r = await meshy(ctx, 'POST', '/v1/rigging', body({ input_task_id: st.remeshTask })); }
        catch (e2) { if (e2.status !== 400) throw e2; r = await meshy(ctx, 'POST', '/v1/rigging', body({ model_url: st.remeshUrl })); }
      } else throw e;
    }
    st.taskId = r.result;
    save();
  }
  if (st.remeshTask) st.notes.push(`Remeshed by Meshy (quad topology, ${REMESH_QUADS.toLocaleString('en-GB')} quads ≈ ${REMESH_TO.toLocaleString('en-GB')} triangles) before rigging${st.remeshFrom ? ` (it had ${st.remeshFrom.toLocaleString('en-GB')}; Meshy rigs up to ${RIG_TRI_LIMIT.toLocaleString('en-GB')})` : ''} - the full-detail model is kept as model-dense.glb, not in the pack`);
  const t = await waitTask(ctx, '/v1/rigging', st.taskId, c, 'rig');
  const res = t.result ?? t;
  st.files = {};
  if (res.rigged_character_glb_url) st.files.glb = await download(res.rigged_character_glb_url, path.join(dir, 'character-rigged.glb'));
  if (res.rigged_character_fbx_url) st.files.fbx = await download(res.rigged_character_fbx_url, path.join(dir, 'character-rigged.fbx'));
  if (!st.files.glb) throw new Error('Meshy rigged it but sent no GLB');
  st.basic = {};
  for (const [k, u] of Object.entries(res.basic_animations ?? {})) {
    const m = k.match(/^(\w+?)_(glb|fbx)_url$/);
    if (m && u && !/armature/.test(k)) st.basic[`${m[1]}.${m[2]}`] = await download(u, path.join(dir, 'animations', `${m[1]}.${m[2]}`));
  }
}

/** The Meshy animation library, if it can be read (the docs have changed shape before); else null. */
async function library(ctx) {
  for (const route of ['/v1/animations/library', '/v1/animation-library', '/v1/animations/actions']) {
    try {
      const j = await meshy(ctx, 'GET', route);
      const list = Array.isArray(j) ? j : j.result ?? j.actions ?? j.data ?? [];
      const acts = list.map((a) => ({ id: a.action_id ?? a.id, name: String(a.name ?? a.action_name ?? a.title ?? '') })).filter((a) => a.id != null && a.name);
      if (acts.length) return acts;
    } catch { /* try the next */ }
  }
  return null;
}

/** Every clip on the one rig: character-animated.glb / .fbx. */
async function combineClips(ctx, c, st) {
  const dir = dirOf(c);
  const rigged = c.stages.rig?.files?.glb;
  if (!rigged || !st.clips.length) return;
  if (c.ownRig && fs.existsSync(path.join(dir, 'character-animated.glb'))) st.animated = 'character-animated.glb'; // made with the clean-up
  else try {
    const r = await tool('combine', ['--in', path.join(dir, rigged), '--dir', dir]);
    st.animated = 'character-animated.glb';
    st.notes.push(...(r.notes ?? []));
  } catch (e) {
    st.animated = null;
    st.notes.push(`Combined animated character not made: ${e.message}`);
  }
  // The drop-in finished character (17 Nov): every clip, Idle first, game weight, plain glTF - Character_Ready.glb.
  if (st.animated) try {
    const r = await tool('ready', ['--in', path.join(dir, st.animated), '--out', path.join(dir, 'character-ready.glb')]);
    st.ready = 'character-ready.glb';
    st.notes.push(`Ready-to-use character: ${r.triangles.toLocaleString('en-GB')} triangles, ${r.clips.length} clips, ${(r.bytes / 1048576).toFixed(1)} MB`);
  } catch (e) { st.ready = null; st.notes.push(`Ready-to-use character not made: ${e.message}`); }
}

async function anim(ctx, c) {
  const st = stageOf(c, 'anim');
  const dir = dirOf(c);
  st.notes = [];
  if (c.source === 'upload' && c.ownRig) {
    // Your own clips (exported one per file by the clean-up). Meshy's library only fits a skeleton Meshy made.
    st.clips = (c.stages.process?.report?.clips ?? []).map((x) => ({ slot: x.slot, name: x.name, glb: x.glb, fbx: x.fbx, seconds: x.seconds, own: true }));
    const n = st.clips.length;
    const have = new Set(st.clips.map((x) => x.slot));
    const missing = ACTION_SLOTS.map(([k]) => k).filter((k) => !have.has(k)).map((k) => SLOT_NAMES[k]);
    if (n < MIN_ANIMS) st.notes.push(`Your file has ${n} animation${n === 1 ? '' : 's'} - the standard is ${MIN_ANIMS}-${MAX_ANIMS}. Meshy's animation library only works on a skeleton Meshy made: “Rig with Meshy” re-rigs a copy and adds them (uses Meshy credits)`);
    if (n > MAX_ANIMS) st.notes.push(`${n} clips in your file - all kept`);
    if (missing.length && n) st.notes.push(`Not in your file: ${missing.join(', ')}`);
    await combineClips(ctx, c, st);
    return;
  }
  st.clips ??= [];
  // Picked once: what the library offers, matched to the slots that suit him; saved so a retry asks for the same.
  if (!st.picked) {
    const lib = await library(ctx);
    const own = ctx.readSecrets().meshy?.actions; // optional { name: action_id } if the library can't be read
    const offer = lib ?? (own ? Object.entries(own).map(([name, id]) => ({ id, name })) : null);
    if (!offer) st.notes.push('Meshy\'s animation library could not be read and no action ids are saved (secrets.meshy.actions) - only the rig\'s own clips are included');
    st.picked = [];
    for (const [k, re] of ACTION_SLOTS) { // all ten, every character (the pack spec)
      const hit = offer?.find((a) => re.test(a.name) && !st.picked.some((p) => p.id === a.id));
      if (hit) st.picked.push({ slot: k, id: hit.id, name: hit.name });
      if (st.picked.length >= MAX_ANIMS) break;
    }
    save();
  }
  for (const p of st.picked) {
    let clip = st.clips.find((x) => x.slot === p.slot);
    if (clip?.glb) continue;
    try {
      if (!clip?.taskId) {
        const r = await meshy(ctx, 'POST', '/v1/animations', { rig_task_id: c.stages.rig.taskId, action_id: p.id });
        clip = { slot: p.slot, name: p.name, actionId: p.id, taskId: r.result };
        st.clips = [...st.clips.filter((x) => x.slot !== p.slot), clip];
        save();
      }
      const t = await waitTask(ctx, '/v1/animations', clip.taskId, c, 'anim');
      const res = t.result ?? t;
      if (res.animation_glb_url) clip.glb = await download(res.animation_glb_url, path.join(dir, 'animations', `${p.slot}.glb`));
      if (res.animation_fbx_url) clip.fbx = await download(res.animation_fbx_url, path.join(dir, 'animations', `${p.slot}.fbx`));
      if (!clip.glb) throw new Error('no GLB came back');
    } catch (e) {
      st.notes.push(`${p.slot} (${p.name}): ${e.message}`);
      st.clips = st.clips.filter((x) => x.slot !== p.slot);
    }
    save();
  }
  // The rig's own walk/run fill gaps.
  for (const [file] of Object.entries(c.stages.rig?.basic ?? {})) {
    const [slot, ext] = file.split('.');
    if (ext !== 'glb' || st.clips.some((x) => x.slot === slot || (slot === 'walking' && x.slot === 'walk') || (slot === 'running' && x.slot === 'run'))) continue;
    st.clips.push({ slot, name: `${slot} (from the rig)`, glb: `${slot}.glb`, fbx: c.stages.rig.basic[`${slot}.fbx`] ? `${slot}.fbx` : null, basic: true });
  }
  // Meshy's basic walking/running are dropped once the library's Walk/Run exist (17 Nov: duplicates in the all-clips file).
  const adir = path.join(dir, 'animations');
  for (const f of fs.existsSync(adir) ? fs.readdirSync(adir) : []) if (!st.clips.some((x) => [x.glb, x.fbx].includes(f))) fs.rmSync(path.join(adir, f), { force: true });
  const have = new Set(st.clips.map((x) => SLOT_NAMES[x.slot] ?? x.slot));
  const missing = ACTION_SLOTS.map(([k]) => SLOT_NAMES[k]).filter((n) => !have.has(n));
  if (missing.length) st.notes.push(`Not made (nothing suitable came back from Meshy): ${missing.join(', ')}`);
  if (st.clips.length < MIN_ANIMS) st.notes.push(`${st.clips.length} animation${st.clips.length === 1 ? '' : 's'} - the standard is ${MIN_ANIMS}-${MAX_ANIMS}`);
  if (!st.clips.length) throw new Error('No animations could be made');
  await combineClips(ctx, c, st);
}

async function qc(ctx, c) {
  const st = stageOf(c, 'qc');
  const dir = dirOf(c);
  const extra = [];
  // The PBR maps as separate files (and AO baked from the geometry when the model has none).
  try {
    const m = await tool('maps', ['--in', path.join(dir, 'model-textured.glb'), '--dir', dir]);
    st.maps = m.made;
    extra.push(...(m.notes ?? []).map((t) => ({ area: 'textures', level: 'warn', title: t, detail: '' })));
  } catch (e) { extra.push({ area: 'textures', level: 'warn', title: 'Texture maps not extracted', detail: e.message }); }
  const out = await script('char-qc.mjs', ['--dir', dir]);
  st.report = JSON.parse(out.trim().split('\n').pop());
  st.report.checks.unshift(...(c.stages.process?.report?.checks ?? []), ...extra);
  // Each clip played on the real mesh (does it move, does it hold together) is checked by the render step (art).
  const bad = st.report.checks.filter((x) => x.level === 'bad');
  st.notes = bad.map((x) => `${x.title}${x.detail ? ` - ${x.detail}` : ''}`);
  st.pass = !bad.length;
}

async function art(ctx, c) {
  const st = stageOf(c, 'art');
  const dir = dirOf(c);
  const glb = path.join(dir, c.stages.rig?.files?.glb ?? 'model-textured.glb');
  const rendered = JSON.parse((await script('char-render.mjs', ['--glb', glb, '--out', path.join(dir, 'previews'), '--anims', path.join(dir, 'animations')])).trim().split('\n').pop());
  st.animPreviews = rendered.anims ?? []; // a six-frame strip per clip (previews/anim-<clip>.png)
  // What the renders showed (blank or black renders, clips that don't move) goes into the quality check.
  const rep = c.stages.qc?.report;
  if (rep) {
    rep.checks = rep.checks.filter((x) => x.area !== 'render');
    for (const x of rendered.checks ?? []) { rep.checks.push({ ...x, area: 'render' }); if (x.file) rep.files[x.file] = worst(rep.files[x.file], x.level); }
  }
  st.previews = ['front', 'side', 'back', 'three-quarter'].filter((v) => fs.existsSync(path.join(dir, 'previews', `${v}.png`)));
  st.notes = [];
  // Your own main image, if you uploaded one, instead of a drawn splash (no image credits spent).
  if (c.ownSplash && fs.existsSync(path.join(dir, c.ownSplash))) { st.splash = c.ownSplash; st.notes.push('Your own artwork is the main promotional image'); }
  // The splash: drawn FROM the finished model's three-quarter render, so it's this character and no other.
  else try {
    const ref = fs.readFileSync(path.join(dir, 'previews', 'three-quarter.png'));
    const r = await images.generate(ctx, {
      prompt: `Professional commercial splash art for a game asset store listing: ${c.name}, ${c.description}. Dynamic heroic pose, cinematic lighting, rich atmospheric background that suits the character, high-end key art. No text, no logos, no watermark.`,
      w: 1536, h: 1024, via: ['openai', 'gemini'].includes(c.via) ? c.via : 'openai', review: false, guide: ref,
      guideWords: 'REFERENCE: the attached image is the finished 3D character - the splash must show exactly this character (same outfit, colours, proportions and details). ',
    });
    const f = promoter.file(r.imageId);
    fs.copyFileSync(f.path, path.join(dir, `splash.${f.path.split('.').pop()}`));
    promoter.remove(r.imageId);
    st.splash = `splash.${f.path.split('.').pop()}`;
  } catch (e) {
    st.notes.push(`Splash: ${e.message}`);
  }
  // Title, description and tags (OpenAI, small model).
  try {
    const key = ctx.readSecrets().openai?.apiKey;
    if (!key) throw new Error('no OpenAI key');
    const clips = (c.stages.anim?.clips ?? []).map((x) => x.slot).join(', ');
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(60000),
      body: JSON.stringify({ model: 'gpt-4o-mini', response_format: { type: 'json_object' }, messages: [
        { role: 'system', content: 'You write game-asset store listings. Reply with JSON only: {"title": under 60 chars, "description": 2 short paragraphs for game developers - what the character is, what is included, where it fits, "tags": 10-15 lowercase tags}. Plain, accurate, no hype words, nothing that is not in the facts.' },
        { role: 'user', content: JSON.stringify({ name: c.name, idea: c.description, style: c.style, includes: ['textured GLB', 'rigged GLB', c.stages.rig?.files?.fbx ? 'rigged FBX' : null, `animations: ${clips}`, 'PBR textures', 'splash and preview images'].filter(Boolean), triangles: c.stages.qc?.report?.figures?.triangles }) },
      ] }),
    });
    const j = await r.json();
    st.copy = JSON.parse(j.choices?.[0]?.message?.content ?? '{}');
  } catch (e) {
    st.notes.push(`Listing text: ${e.message}`);
  }
}

async function pack(ctx, c) {
  const st = stageOf(c, 'pack');
  // 17 Nov (user's pack spec): <Character_Name>_GameReady.zip, folders 01-05 (scripts/vault-artist/char-pack.mjs).
  const base = String(c.name).replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join('_') || 'Character';
  const upload = c.source === 'upload';
  const name = upload ? base : `${base}_GameReady`; // uploads: Character_Name/ Models/ Animations/ ... (the brief); made here: 01-05
  const notes = Object.fromEntries(STAGES.map((k) => [STAGE_NAMES[k], c.stages[k]?.notes ?? []]).filter(([, n]) => n.length));
  fs.writeFileSync(path.join(dirOf(c), 'pack.json'), JSON.stringify({ name: c.name, slug: name, style: c.style, description: c.description, copy: c.stages.art?.copy ?? null, splash: c.stages.art?.splash ?? null, previews: c.stages.art?.previews ?? [], animPreviews: c.stages.art?.animPreviews ?? [], video: c.stages.video?.file ?? null, clips: c.stages.anim?.clips ?? [], slotNames: SLOT_NAMES, slots: ACTION_SLOTS.map(([k]) => k), qc: c.stages.qc?.report ?? null, model: c.stages.model?.files ?? {}, rig: c.stages.rig?.files ?? {}, notes, made: new Date().toISOString(),
    layout: upload ? 'premium' : 'gameready', source: upload ? 'upload' : 'made', original: c.original ?? null, inspect: c.stages.inspect?.report ?? null, process: c.stages.process?.report ?? null,
    artwork: (c.artwork ?? []).filter((a) => a.file !== c.ownSplash).map((a) => ({ file: a.file, label: a.label })),
    rigBy: upload && c.ownRig ? 'original' : 'meshy', remeshed: !!c.stages.rig?.remeshTask, animated: c.stages.anim?.animated ?? null }, null, 2));
  const out = await script('char-pack.mjs', ['--dir', dirOf(c), '--name', name]);
  st.result = JSON.parse(out.trim().split('\n').pop());
  if (!st.result.verified) throw new Error(`The ZIP didn't check out: ${(st.result.problems ?? []).join('; ') || 'unknown'} - nothing to download yet`);
  st.zip = st.result.zip;
  st.notes = st.result.left?.length ? [`Left out: ${st.result.left.join(', ')}`] : [];
}

// ── 🎬 Kling: a short action video of the finished character (17 Nov, user: "add a kling AI api to make a short action
// video about each one"). Image-to-video from the splash (drawn from the real model), 5 s. Kling signs each call with
// a JWT made from your access key + secret key (secrets.kling); without them the step reports it and the pack goes on.
const KLING_BASES = ['https://api-singapore.klingai.com', 'https://api.klingai.com'];
const b64url = (b) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
function klingToken({ accessKey, secretKey }) {
  const t = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iss: accessKey, exp: t + 1800, nbf: t - 5 }));
  return `${head}.${body}.${b64url(crypto.createHmac('sha256', secretKey).update(`${head}.${body}`).digest())}`;
}
async function kling(ctx, method, route, body) {
  const keys = ctx.readSecrets().kling;
  if (!keys?.accessKey || !keys?.secretKey) { const e = new Error('No Kling keys saved'); e.nokey = true; throw e; }
  let last;
  for (const base of keys.base ? [keys.base] : KLING_BASES) {
    try {
      const r = await fetch(`${base}${route}`, { method, headers: { Authorization: `Bearer ${klingToken(keys)}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 404 && !keys.base) { last = new Error(`Kling: ${base} doesn't know ${route}`); continue; }
      if (!r.ok || (j.code != null && j.code !== 0)) throw new Error(`Kling: ${j.message ?? `HTTP ${r.status}`}`);
      return j.data ?? j;
    } catch (e) { last = e; if (!/fetch failed|ENOTFOUND|ECONN|timeout/i.test(e.message)) throw e; }
  }
  throw last;
}
async function video(ctx, c) {
  const st = stageOf(c, 'video');
  const dir = dirOf(c);
  st.notes = [];
  if (!ctx.readSecrets().kling?.accessKey) { st.notes.push('No action video: Kling keys aren\'t saved (🧬 Characters → ⚙)'); return; }
  const src = c.stages.art?.splash ? path.join(dir, c.stages.art.splash) : path.join(dir, 'previews', 'three-quarter.png');
  if (!fs.existsSync(src)) throw new Error('No splash or render to animate');
  if (!st.taskId) {
    const { default: sharp } = await import('sharp');
    const img = (await sharp(src).flatten({ background: '#10141c' }).resize(1280, 1280, { fit: 'inside' }).jpeg({ quality: 90 }).toBuffer()).toString('base64');
    const moves = (c.stages.anim?.clips ?? []).map((x) => x.slot);
    const action = moves.includes('special') ? 'unleashes their special ability' : moves.includes('attack') ? 'charges forward and attacks' : 'strides forward heroically';
    const body = { image: img, prompt: c.videoPrompt || `${c.name}${c.description ? `, ${c.description}` : ''}. A short dynamic action shot: the character ${action}, then strikes a confident pose. Cinematic camera move, game trailer quality, consistent character design.`, negative_prompt: 'text, watermark, logo, extra limbs, deformed body, changing outfit, blurry', duration: '5', mode: 'std', cfg_scale: 0.5 };
    let r;
    try { r = await kling(ctx, 'POST', '/v1/videos/image2video', { model_name: 'kling-v2-1', ...body }); }
    catch (e) { if (e.nokey) throw e; st.notes.push(`kling-v2-1 refused (${e.message}) - used kling-v1-6`); r = await kling(ctx, 'POST', '/v1/videos/image2video', { model_name: 'kling-v1-6', ...body }); }
    st.taskId = r.task_id;
    save();
  }
  for (let i = 0; i < 150; i++) { // every 8 s, up to 20 min
    const t = await kling(ctx, 'GET', `/v1/videos/image2video/${st.taskId}`);
    if (t.task_status === 'succeed') {
      const url = t.task_result?.videos?.[0]?.url;
      if (!url) throw new Error('Kling finished but sent no video');
      st.file = await download(url, path.join(dir, 'action-video.mp4'));
      return;
    }
    if (t.task_status === 'failed') throw new Error(`Kling: ${t.task_status_msg || 'the video failed'}`);
    save();
    await sleep(8000);
  }
  throw new Error(`Kling: still not finished after 20 minutes (task ${st.taskId}) - press Retry to keep waiting`);
}

const RUN = { inspect, process: processModel, concept, model, rig, anim, qc, art, video, pack };
const PAUSE_AFTER = new Set(['concept']); // your approval before any Meshy credits are spent
const busy = new Set();

/** Works through a character's stages from the first one not done; stops for approval, on an error, or at the end. */
async function advance(ctx, id) {
  if (busy.has(id)) return;
  busy.add(id);
  try {
    for (;;) {
      const c = load().chars.find((x) => x.id === id);
      if (!c || c.status === 'deleted') return;
      const next = stagesOf(c).find((s) => !['done', 'approved'].includes(stageOf(c, s).status));
      if (!next) { c.status = 'done'; note(c, 'pack', '✓ Package ready'); save(); return; }
      const st = stageOf(c, next);
      if (st.status === 'review' || st.status === 'failed') { c.status = st.status === 'review' ? 'review' : 'failed'; save(); return; }
      Object.assign(st, { status: 'running', startedAt: now(), error: null, progress: 0 });
      c.status = 'running';
      c.stage = next;
      note(c, next, `${STAGE_NAMES[next]}: started`);
      save();
      try {
        await RUN[next](ctx, c);
        st.status = PAUSE_AFTER.has(next) ? 'review' : 'done';
        st.doneAt = now();
        note(c, next, `${STAGE_NAMES[next]}: ${st.status === 'review' ? 'ready for your approval' : 'done'}${st.notes?.length ? ` (${st.notes.length} note${st.notes.length === 1 ? '' : 's'})` : ''}`);
      } catch (e) {
        Object.assign(st, { status: 'failed', error: e.message });
        note(c, next, `${STAGE_NAMES[next]} failed: ${e.message}`, false);
      }
      save();
    }
  } finally {
    busy.delete(id);
  }
}

// ── Actions ──
function saveUpload(dir, dataURL, i) {
  const m = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataURL ?? ''));
  if (!m) throw new Error('Pictures must be PNG, JPG or WebP');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 12 * 1024 * 1024) throw new Error('A picture is over 12 MB');
  const name = `upload-${i + 1}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
  fs.writeFileSync(path.join(dir, name), buf);
  return name;
}

const MODEL_EXT = /\.(glb|gltf|fbx|obj|zip)$/i;
const SIDE_EXT = /\.(bin|mtl|png|jpe?g|webp|tga|bmp|tif?f)$/i;
const safeName = (n) => path.basename(String(n ?? '')).replace(/[^\w.\- ]/g, '_').slice(0, 120);
function saveFile(dir, { name, data } = {}, test) {
  const n = safeName(name);
  if (!test.test(n)) throw new Error(`${n || 'That file'}: not a supported file`);
  const b64 = String(data ?? '').replace(/^data:[^,]*,/, '');
  const buf = Buffer.from(b64, 'base64');
  if (!buf.length) throw new Error(`${n} is empty`);
  fs.writeFileSync(path.join(dir, n), buf);
  return { n, size: buf.length };
}

/** ⬆ Your own model: { name, description?, style?, rigMode: auto | meshy, model: { name, data }, extras: [{ name, data }] }. */
function createUpload(ctx, b) {
  const name = str(b.name, 60) || str(path.parse(safeName(b.model?.name)).name, 60);
  if (!name) throw new Error('Give the character a name');
  const id = `${slug(name)}-${crypto.randomBytes(3).toString('hex')}`;
  const c = { id, name, description: str(b.description, 2000), style: STYLES[b.style] ? b.style : 'stylised', via: 'openai', source: 'upload', rigMode: b.rigMode === 'meshy' ? 'meshy' : 'auto', createdAt: now(), status: 'running', stages: {}, log: [] };
  const orig = path.join(dirOf(c), 'original');
  fs.mkdirSync(orig, { recursive: true });
  try {
    let total = 0;
    const m = saveFile(orig, b.model, MODEL_EXT);
    c.original = m.n;
    total += m.size;
    c.extras = (b.extras ?? []).slice(0, 40).map((x) => { const r = saveFile(orig, x, SIDE_EXT); total += r.size; return r.n; });
    if (total > 400 * 1024 * 1024) throw new Error('Over 400 MB altogether');
  } catch (e) { fs.rmSync(dirOf(c), { recursive: true, force: true }); throw e; }
  load().chars.unshift(c);
  note(c, 'inspect', `Uploaded “${c.original}”${c.extras.length ? ` + ${c.extras.length} file${c.extras.length === 1 ? '' : 's'}` : ''}`);
  save();
  advance(ctx, id);
  return view(c);
}

export function create(ctx, b = {}) {
  if (b.model) return createUpload(ctx, b);
  const name = str(b.name, 60);
  const description = str(b.description, 2000);
  if (!name) throw new Error('Give the character a name');
  if (!description && !(b.images ?? []).length) throw new Error('Describe the character or upload a picture');
  const id = `${slug(name)}-${crypto.randomBytes(3).toString('hex')}`;
  const c = { id, name, description, style: STYLES[b.style] ? b.style : 'stylised', via: ['mine', ...images.VIAS].includes(b.via) ? b.via : 'openai', createdAt: now(), status: 'running', stages: {}, log: [] };
  fs.mkdirSync(dirOf(c), { recursive: true });
  c.uploads = (b.images ?? []).slice(0, 4).map((d, i) => saveUpload(dirOf(c), d, i));
  load().chars.unshift(c);
  note(c, 'concept', `Started “${name}”`);
  save();
  advance(ctx, id);
  return view(c);
}

export function act(ctx, id, body = {}) {
  const { action, stage } = body;
  const s = load();
  const c = s.chars.find((x) => x.id === id);
  if (!c) throw new Error('No such character');
  if (action === 'delete') {
    if (busy.has(id)) throw new Error('It\'s working - wait for this step to finish');
    s.chars = s.chars.filter((x) => x !== c);
    fs.rmSync(dirOf(c), { recursive: true, force: true });
    save();
    return null;
  }
  if (busy.has(id)) throw new Error('It\'s working on a step right now');
  const st = stage ? stageOf(c, stage) : stageOf(c, c.stage ?? 'concept');
  if (action === 'approve') {
    if (st.status !== 'review') throw new Error('Nothing waiting for approval there');
    st.status = 'approved';
    note(c, stage, `${STAGE_NAMES[stage]}: approved`);
  } else if (action === 'retry' || action === 'regenerate') {
    // Retry keeps a Meshy task that's still running (it waits on it again); Regenerate starts that stage afresh.
    // Either way every later stage is made again from it.
    const list = stagesOf(c);
    const from = list.indexOf(stage ?? c.stage);
    if (from < 0) throw new Error('Which stage?');
    for (const s2 of list.slice(from)) {
      const x = stageOf(c, s2);
      const keep = action === 'retry' && s2 === list[from] && x.status === 'failed' && x.taskId ? { taskId: x.taskId, route: x.route } : {};
      // A finished Meshy remesh is reused unless the model it came from is being made again (no credits spent twice).
      if (s2 === 'rig' && x.remeshTask && x.remeshUrl && c.source !== 'upload' && list[from] !== 'model') Object.assign(keep, { remeshTask: x.remeshTask, remeshUrl: x.remeshUrl, remeshFrom: x.remeshFrom });
      c.stages[s2] = { status: 'waiting', ...keep };
    }
    note(c, list[from], `${STAGE_NAMES[list[from]]}: ${action === 'retry' ? 'trying again' : 'making it again'}`);
  } else if (action === 'rerig' || action === 'keeprig') {
    // Uploads: re-rig a copy with Meshy (adds its animation library), or go back to your own rig. From the clean-up on.
    if (c.source !== 'upload') throw new Error('Only for an uploaded model');
    c.rigMode = action === 'rerig' ? 'meshy' : 'auto';
    for (const s2 of UPLOAD_STAGES.slice(UPLOAD_STAGES.indexOf('process'))) c.stages[s2] = { status: 'waiting' };
    note(c, 'process', action === 'rerig' ? 'Rigging a copy with Meshy (your original file is untouched)' : 'Back to your own rig');
  } else if (action === 'artwork' || action === 'unartwork' || action === 'splash') {
    // 🖼 Your own artwork (17 Nov, user: "add a upload artwork"): pictures that go in the pack's artwork folder; one
    // can be the main promotional image instead of the drawn splash. Only the package is made again - nothing re-billed.
    const dir = path.join(dirOf(c), 'artwork');
    fs.mkdirSync(dir, { recursive: true });
    c.artwork ??= [];
    if (action === 'artwork') {
      const imgs = (body.images ?? []).slice(0, 12);
      if (!imgs.length) throw new Error('No pictures sent');
      for (const im of imgs) {
        const m = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(im.data ?? ''));
        if (!m) throw new Error(`${im.name ?? 'A picture'}: PNG, JPG or WebP only`);
        const buf = Buffer.from(m[2], 'base64');
        if (buf.length > 25 * 1024 * 1024) throw new Error(`${im.name}: over 25 MB`);
        const base = (path.parse(safeName(im.name)).name || 'artwork').slice(0, 60);
        let file = `artwork/${base}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
        for (let i = 2; c.artwork.some((a) => a.file === file); i++) file = `artwork/${base}-${i}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
        fs.writeFileSync(path.join(dirOf(c), file), buf);
        c.artwork.push({ file, label: str(im.label, 60) || base });
      }
      if (body.asSplash) c.ownSplash = c.artwork[c.artwork.length - imgs.length].file;
    } else if (action === 'unartwork') {
      const a = c.artwork.find((x) => x.file === body.file);
      if (!a) throw new Error('No such picture');
      fs.rmSync(path.join(dirOf(c), a.file), { force: true });
      c.artwork = c.artwork.filter((x) => x !== a);
      if (c.ownSplash === a.file) c.ownSplash = null;
    } else {
      const f = body.file || null;
      if (f && !c.artwork.some((x) => x.file === f)) throw new Error('No such picture');
      c.ownSplash = f;
    }
    note(c, 'art', action === 'artwork' ? 'Your artwork added' : action === 'unartwork' ? 'Artwork removed' : c.ownSplash ? 'Your artwork is now the main image' : 'Back to the drawn splash');
    if (!artworkChanged(ctx, c)) { save(); return view(c); }
  } else if (action === 'videoprompt') {
    c.videoPrompt = str(body.prompt, 2500) || null;
    note(c, 'video', c.videoPrompt ? 'Your prompt will be used for the action video' : 'Back to the standard action-video prompt');
    save();
    return view(c);
  } else if (action === 'fantasy') {
    // 📖 The fantasy write-up (19 Nov): free AI writes it now, nothing goes in the pipeline.
    return fantasyDesc(ctx, id, { source: body.source ?? 'model', image: body.image });
  } else throw new Error('Approve, regenerate, retry, rerig, artwork or delete?');
  c.status = 'running';
  save();
  advance(ctx, id);
  return view(c);
}

/** After the artwork changes: the main image follows when product art is made; the package is made again. Returns
 *  true when the pipeline should be set going (the character was finished), false when nothing more is needed now. */
function artworkChanged(ctx, c) {
  const art = c.stages.art;
  if (art?.status === 'done') {
    if (c.ownSplash) art.splash = c.ownSplash;
    else if (art.splash?.startsWith('artwork/')) art.splash = null;
  }
  if (busy.has(c.id)) return false; // mid-step: the package step picks the artwork up when it gets there
  if (['done', 'failed'].includes(c.stages.pack?.status)) c.stages.pack = { status: 'waiting' };
  return c.status === 'done' && c.stages.pack?.status === 'waiting';
}

// ── ✍ Prompt writer and 🎨 artwork maker (17 Nov, user: "generate the artwork in the production art card" and "write
// prompt from model or image ... for an image or video, use free AI if have to"). The free allowances first: Gemini,
// then Cloudflare Workers AI (both already saved in Habitat's secrets); OpenAI only if both can't. ──
async function smallJpeg(src) {
  const { default: sharp } = await import('sharp');
  const buf = Buffer.isBuffer(src) ? src : fs.readFileSync(src);
  return `data:image/jpeg;base64,${(await sharp(buf).flatten({ background: '#ffffff' }).resize(768, 768, { fit: 'inside' }).jpeg({ quality: 86 }).toBuffer()).toString('base64')}`;
}
async function seeAndWrite(ctx, image, instruction) {
  const sec = ctx.readSecrets();
  const [, mime, b64] = /^data:(.+?);base64,(.*)$/.exec(image);
  const tries = [];
  const gem = sec.contentFrog?.geminiKey || sec.gemini?.apiKey;
  if (gem) tries.push(['Gemini (free allowance)', async () => {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': gem }, signal: AbortSignal.timeout(90000),
      body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: mime, data: b64 } }, { text: instruction }] }] }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error?.message ?? `HTTP ${r.status}`);
    return j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('');
  }]);
  const wa = sec.workersAi;
  if (wa?.accountId && wa?.token) tries.push(['Cloudflare Workers AI (free allowance)', async () => {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${wa.accountId}/ai/run/@cf/meta/llama-4-scout-17b-16e-instruct`, { method: 'POST', headers: { Authorization: `Bearer ${wa.token}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(90000),
      body: JSON.stringify({ messages: [{ role: 'user', content: [{ type: 'text', text: instruction }, { type: 'image_url', image_url: { url: image } }] }], max_tokens: 600 }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.success === false) throw new Error(j.errors?.[0]?.message ?? `HTTP ${r.status}`);
    return j.result?.response;
  }]);
  if (sec.openai?.apiKey) tries.push(['OpenAI gpt-4o-mini', async () => {
    const r = await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { Authorization: `Bearer ${sec.openai.apiKey}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(90000),
      body: JSON.stringify({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: [{ type: 'text', text: instruction }, { type: 'image_url', image_url: { url: image } }] }], max_tokens: 600 }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error?.message ?? `HTTP ${r.status}`);
    return j.choices?.[0]?.message?.content;
  }]);
  if (!tries.length) throw new Error('No AI that can look at pictures is set up (Gemini, Workers AI or OpenAI)');
  const errs = [];
  for (const [by, run] of tries) {
    try {
      const text = String((await run()) ?? '').trim().replace(/^["'`]+|["'`]+$/g, '').replace(/^(here(’|')?s|prompt:)[^\n]*:\s*/i, '');
      if (text.length > 20) return { text, by };
      errs.push(`${by}: empty answer`);
    } catch (e) { errs.push(`${by}: ${e.message}`); }
  }
  throw new Error(errs.join(' · '));
}
/** The picture to work from: the finished model's render (made now if there isn't one), the main image, the concept. */
async function pictureOf(c, source) {
  const dir = dirOf(c);
  const ex = (f) => f && fs.existsSync(path.join(dir, f)) ? path.join(dir, f) : null;
  if (source === 'splash') return ex(c.stages.art?.splash) ?? ex(c.ownSplash) ?? pictureOf(c, 'model');
  if (source === 'front') return ex(c.stages.concept?.files?.front) ?? pictureOf(c, 'model');
  const have = ex('previews/three-quarter.png');
  if (have) return have;
  const glb = ['character-rigged.glb', 'model-textured.glb', 'upload.glb'].map(ex).find(Boolean);
  if (glb) { await script('char-render.mjs', ['--glb', glb, '--out', path.join(dir, 'previews')]); if (ex('previews/three-quarter.png')) return ex('previews/three-quarter.png'); }
  return ex(c.stages.concept?.files?.front) ?? ex('model-thumb.png');
}
export async function writePrompt(ctx, id, { source = 'model', purpose = 'image', image } = {}) {
  const c = load().chars.find((x) => x.id === id);
  if (!c) throw new Error('No such character');
  let pic;
  if (source === 'image') {
    if (!/^data:image\/(png|jpe?g|webp);base64,/.test(String(image ?? ''))) throw new Error('Pick a PNG, JPG or WebP picture');
    pic = await smallJpeg(Buffer.from(String(image).split(',')[1], 'base64'));
  } else {
    const p = await pictureOf(c, source);
    if (!p) throw new Error('No picture of this character yet - wait for the model or upload one');
    pic = await smallJpeg(p);
  }
  const who = `For context only, the character is known as "${c.name}"${c.description ? ` (${c.description})` : ''} - never put that name, or any words to be written, in the prompt: image and video makers print names as text.`;
  const ask = purpose === 'video'
    ? `${who} Look at the picture and write ONE prompt for an AI video generator (Kling, Runway, Pika) for a 5-second action shot of exactly this character. Start with a precise description of the character as seen (build, outfit, materials, colours, distinctive details) so it stays the same, then the action and motion, the camera move, setting, lighting and mood. 70-110 words, present tense, one paragraph. Reply with the prompt only.`
    : `${who} Look at the picture and write ONE prompt for an AI image generator (Midjourney, FLUX, DALL-E, Gemini) that recreates exactly this character as promotional key art. Describe the character precisely as seen (build, proportions, outfit, materials, colours, distinctive details), then pose, setting, lighting, camera and style. 80-130 words, one paragraph, no text or logos in the image. Reply with the prompt only.`;
  const r = await seeAndWrite(ctx, pic, ask);
  note(c, 'art', `✍ ${purpose === 'video' ? 'Video' : 'Image'} prompt written by ${r.by}`);
  save();
  return { prompt: r.text, by: r.by };
}

/** 📖 The fantasy write-up (19 Nov, user: "create a small fantasy description of the model along with a small amount of
 *  data information"): free AI looks at the model's picture and writes a short in-world description; the character's
 *  key figures ride along as the data information. Saved on the character and shown on its card. */
export async function fantasyDesc(ctx, id, { source = 'model', image } = {}) {
  const c = load().chars.find((x) => x.id === id);
  if (!c) throw new Error('No such character');
  let pic;
  if (source === 'image') {
    if (!/^data:image\/(png|jpe?g|webp);base64,/.test(String(image ?? ''))) throw new Error('Pick a PNG, JPG or WebP picture');
    pic = await smallJpeg(Buffer.from(String(image).split(',')[1], 'base64'));
  } else {
    const p = await pictureOf(c, source);
    if (!p) throw new Error('No picture of this character yet - wait for the model or artwork, or upload one');
    pic = await smallJpeg(p);
  }
  const ask = `Look at this 3D game character and write a SHORT fantasy description of it for a game asset store listing. Two parts, plain text, no headings, no markdown:\n1. A fantasy description of 60-90 words, one paragraph, present tense, in-world and evocative (who or what they are, their role, their gear and colours as seen) - but do NOT invent or state any proper name for the character.\n2. A line starting exactly with "Data:" followed by 4-6 short comma-separated facts a buyer cares about (e.g. triangles, bones, animations, textures, file formats), keeping any real numbers you can see or estimate honestly.\nReply with the description, then the Data: line, and nothing else.`;
  const r = await seeAndWrite(ctx, pic, ask);
  const text = String(r.text ?? '').trim();
  c.fantasy = { text, by: r.by, at: Date.now() };
  note(c, 'art', `📖 Fantasy description written by ${r.by}`);
  save();
  return { fantasy: c.fantasy };
}
const SHAPES = { wide: [1536, 1024], square: [1024, 1024], tall: [1024, 1536] };
export async function makeArtwork(ctx, id, { prompt, via = 'flux', shape = 'wide', ref = true, main = false } = {}) {
  const c = load().chars.find((x) => x.id === id);
  if (!c) throw new Error('No such character');
  const words = str(prompt, 4000);
  if (words.length < 10) throw new Error('Write (or ✍ write for you) a prompt first');
  const [w, h] = SHAPES[shape] ?? SHAPES.wide;
  const refPic = ref ? await pictureOf(c, 'model') : null;
  const canSee = ['openai', 'gemini'].includes(via);
  const r = await images.generate(ctx, {
    prompt: `${words} No text, no logos, no watermark.`, w, h, via: images.VIAS.includes(via) ? via : 'auto', review: false,
    ...(refPic && canSee ? { guide: fs.readFileSync(refPic), guideWords: 'REFERENCE: the attached image is the finished 3D character - show exactly this character (same outfit, colours, proportions and details). ' } : {}),
  });
  const f = promoter.file(r.imageId);
  if (!f) throw new Error('The picture went missing');
  c.artwork ??= [];
  fs.mkdirSync(path.join(dirOf(c), 'artwork'), { recursive: true });
  let n = c.artwork.filter((a) => a.file.startsWith('artwork/generated-')).length + 1;
  const ext = f.path.split('.').pop();
  while (c.artwork.some((a) => a.file === `artwork/generated-${n}.${ext}`)) n++;
  const file = `artwork/generated-${n}.${ext}`;
  fs.copyFileSync(f.path, path.join(dirOf(c), file));
  promoter.remove(r.imageId);
  c.artwork.push({ file, label: `Generated ${n}`, by: r.by, prompt: words });
  if (main) c.ownSplash = file;
  note(c, 'art', `🎨 Artwork drawn by ${r.by}${main ? ' - now the main image' : ''}`);
  if (artworkChanged(ctx, c)) { c.status = 'running'; save(); advance(ctx, id); } else save();
  return { char: view(c), by: r.by, note: refPic && !canSee ? `${r.by} can't look at a reference picture, so it worked from the words only - pick OpenAI or Gemini to match the model exactly` : null };
}

export function setup(ctx, { meshyKey, klingAccessKey, klingSecretKey, clear } = {}) {
  // Meshy and/or Kling - only what's sent is changed; clear: 'meshy' | 'kling' removes one.
  if (clear === 'meshy') ctx.writeSecrets({ meshy: null });
  if (clear === 'kling') ctx.writeSecrets({ kling: null });
  if (meshyKey) ctx.writeSecrets({ meshy: { ...(ctx.readSecrets().meshy ?? {}), apiKey: str(meshyKey, 200) } });
  if (klingAccessKey || klingSecretKey) {
    if (!klingAccessKey || !klingSecretKey) throw new Error('Kling needs both the access key and the secret key');
    ctx.writeSecrets({ kling: { ...(ctx.readSecrets().kling ?? {}), accessKey: str(klingAccessKey, 200), secretKey: str(klingSecretKey, 200) } });
  }
  const s = ctx.readSecrets();
  return { meshy: !!s.meshy?.apiKey, kling: !!s.kling?.accessKey };
}

/** Once a minute: anything left mid-stage by a restart carries on (Meshy tasks are picked up by their saved ids). */
export function tick(ctx) {
  for (const c of load().chars) if (c.status === 'running' && !busy.has(c.id)) {
    const st = c.stage ? c.stages[c.stage] : null;
    if (st?.status === 'running') st.status = 'waiting'; // cut off: run it again (a saved Meshy task id is kept)
    advance(ctx, c.id);
  }
}

const fileUrl = (c, f) => {
  if (!f) return '';
  let v = '';
  try { v = `?v=${Math.round(fs.statSync(path.join(dirOf(c), f)).mtimeMs).toString(36)}`; } catch { /* not there yet */ }
  return `/api/artist/char/${encodeURIComponent(c.id)}/file/${f.split('/').map(encodeURIComponent).join('/')}${v}`;
};
function view(c) {
  const u = (f) => fileUrl(c, f);
  const s = c.stages;
  return {
    id: c.id, name: c.name, description: c.description, style: c.style, via: c.via, status: c.status, stage: c.stage, createdAt: c.createdAt, log: (c.log ?? []).slice(0, 20),
    source: c.source ?? 'made', rigMode: c.rigMode ?? null, ownRig: !!c.ownRig, original: c.original ?? null,
    stageList: stagesOf(c).map((k) => [k, STAGE_NAMES[k]]),
    stages: Object.fromEntries(stagesOf(c).map((k) => [k, { status: s[k]?.status ?? 'waiting', error: s[k]?.error ?? null, notes: s[k]?.notes ?? [], progress: s[k]?.progress ?? null }])),
    inspect: s.inspect?.report ? (({ file, format, bytes, meshes, triangles, vertices, materials, no_uv, skeleton, clips, size, height, upright, centred, integrity }) => ({ file, format, bytes, meshes, triangles, vertices, materials, no_uv, skeleton, clips, size, height, upright, centred, integrity }))(s.inspect.report) : null,
    preview: s.inspect?.preview ? u(s.inspect.preview) : '',
    animated: s.anim?.animated ? u(s.anim.animated) : '',
    ready: s.anim?.ready ? u(s.anim.ready) : '',
    concept: Object.fromEntries(Object.entries(s.concept?.files ?? {}).map(([k, f]) => [k, u(f)])),
    model: s.model?.files?.glb ? u(s.model.files.glb) : s.process?.status === 'done' ? u('model-textured.glb') : '',
    rigged: s.rig?.files?.glb ? u(s.rig.files.glb) : '',
    clips: (s.anim?.clips ?? []).map((x) => ({ slot: x.slot, name: x.name, glb: u(`animations/${x.glb}`), basic: !!x.basic })),
    qc: s.qc?.report ?? null,
    previews: (s.art?.previews ?? []).map((v) => ({ view: v, src: u(`previews/${v}.png`) })),
    splash: s.art?.splash ? u(s.art.splash) : '',
    copy: s.art?.copy ?? null,
    video: s.video?.file ? u(s.video.file) : '',
    animPreviews: (s.art?.animPreviews ?? []).map((k) => ({ clip: k, src: u(`previews/anim-${k}.png`) })),
    zip: s.pack?.zip ? u(s.pack.zip) : '',
    packed: s.pack?.result?.files ?? [],
    zipBytes: s.pack?.result?.bytes ?? 0,
    counts: s.pack?.result?.counts ?? null,
    artwork: (c.artwork ?? []).map((a) => ({ file: a.file, label: a.label, src: u(a.file), main: a.file === c.ownSplash, by: a.by ?? null })),
    videoPrompt: c.videoPrompt ?? '',
    fantasy: c.fantasy ? { text: c.fantasy.text, by: c.fantasy.by, at: c.fantasy.at } : null,
  };
}
export const list = () => load().chars.map(view);
export const keyed = (ctx) => !!meshyKey(ctx);
export const klingKeyed = (ctx) => !!ctx.readSecrets().kling?.accessKey;

/** Serves a character's file (inside his folder only). */
export function filePath(id, rel) {
  const c = load().chars.find((x) => x.id === id);
  if (!c) return null;
  const base = path.resolve(dirOf(c));
  const p = path.resolve(base, rel);
  return p.startsWith(base + path.sep) && fs.existsSync(p) ? p : null;
}
