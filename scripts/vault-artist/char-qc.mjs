// 🧬 Character Factory quality check (17 Nov 2026; Habitat server/characterFactory.js runs it):
//   node scripts/vault-artist/char-qc.mjs --dir <character folder>
// Reads every GLB and FBX the factory made and checks geometry, textures, UVs, skeleton and every animation clip.
// Prints one JSON line: { figures, files: { name: 'ok' | 'warn' | 'bad' }, checks: [{ area, level, title, detail }] }.
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/functions';

const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
const dir = arg('dir');
if (!dir || !fs.existsSync(dir)) { console.error('--dir missing'); process.exit(1); }
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
// Compressed files (meshopt, Draco) open too.
try { const { MeshoptDecoder } = await import('meshoptimizer'); await MeshoptDecoder.ready; io.registerDependencies({ 'meshopt.decoder': MeshoptDecoder }); } catch { /* not installed */ }
try { const draco = (await import('draco3dgltf')).default; io.registerDependencies({ 'draco3d.decoder': await draco.createDecoderModule() }); } catch { /* not installed */ }
const checks = [];
const files = {};
const add = (area, level, title, detail = '', file = null) => {
  checks.push({ area, level, title, detail, file });
  if (file) files[file] = level === 'bad' || files[file] === 'bad' ? 'bad' : level === 'warn' || files[file] === 'warn' ? 'warn' : 'ok';
};
const figures = {};
const HUMANOID = [/hips|pelvis/i, /spine/i, /head/i, /(left|l_|_l\b|\.l\b).*(arm|shoulder)|(arm|shoulder).*(left|_l\b|\.l\b)/i, /(right|r_|_r\b|\.r\b).*(arm|shoulder)|(arm|shoulder).*(right|_r\b|\.r\b)/i, /(up)?leg|thigh/i, /foot|ankle/i, /hand|wrist/i];

async function glb(rel, { needSkin = false, needAnim = false, main = false } = {}) {
  const file = path.join(dir, rel);
  if (!fs.existsSync(file)) return null;
  let doc;
  try { doc = await io.read(file); } catch (e) { add('export', 'bad', `${rel} doesn't open`, e.message, rel); return null; }
  add('export', 'ok', `${rel} opens as valid glTF`, `${(fs.statSync(file).size / 1048576).toFixed(1)} MB`, rel);
  const root = doc.getRoot();
  // Geometry
  let tris = 0, noUv = 0, flatNoUv = 0, badUv = 0, prims = 0;
  const textured = (p) => { const m = p.getMaterial(); return !!(m && (m.getBaseColorTexture() || m.getNormalTexture() || m.getMetallicRoughnessTexture())); };
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) {
    prims++;
    const pos = p.getAttribute('POSITION');
    tris += (p.getIndices()?.getCount() ?? pos?.getCount() ?? 0) / 3;
    const uv = p.getAttribute('TEXCOORD_0');
    if (!uv) { if (textured(p)) noUv++; else flatNoUv++; continue; } // a flat-colour part needs no UVs
    const a = uv.getArray();
    if (uv.getNormalized() || !(a instanceof Float32Array)) continue; // quantised UVs (meshopt) are 0-1 by definition
    for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i]) || a[i] < -4 || a[i] > 5) { badUv++; break; }
  }
  tris = Math.round(tris);
  if (main || !figures.triangles) figures.triangles = tris;
  if (!prims) add('geometry', 'bad', `${rel}: no meshes`, '', rel);
  else add('geometry', tris > 300000 ? 'warn' : 'ok', `${rel}: ${tris.toLocaleString('en-GB')} triangles in ${prims} part${prims === 1 ? '' : 's'}`, tris > 300000 ? 'Heavy for a game character - consider Reduce Polys' : '', rel);
  const b = getBounds(root.listScenes()[0]);
  const size = b.max.map((v, i) => v - b.min[i]);
  if (main) figures.height = +size[1].toFixed(2);
  if (size.some((v) => !Number.isFinite(v)) || Math.max(...size) <= 0) add('geometry', 'bad', `${rel}: empty or broken bounds`, '', rel);
  // UVs
  if (prims) add('uv', noUv ? 'bad' : badUv || flatNoUv ? 'warn' : 'ok', noUv ? `${rel}: ${noUv} textured part${noUv === 1 ? '' : 's'} without UVs` : badUv ? `${rel}: UVs far outside 0-1 on ${badUv} part${badUv === 1 ? '' : 's'}` : flatNoUv ? `${rel}: ${flatNoUv} flat-colour part${flatNoUv === 1 ? '' : 's'} without UVs` : `${rel}: UVs present on every part`, flatNoUv && !noUv ? 'fine as they are; a texture needs UVs first' : '', rel);
  // Textures / PBR
  const mats = root.listMaterials();
  const has = (fn) => mats.some((m) => m[fn]?.());
  const maps = { 'base colour': has('getBaseColorTexture'), normal: has('getNormalTexture'), 'metallic-roughness': has('getMetallicRoughnessTexture') };
  if (main) { figures.materials = mats.length; figures.textures = root.listTextures().length; }
  if (main || (!needAnim && root.listTextures().length)) {
    const missing = Object.entries(maps).filter(([, v]) => !v).map(([k]) => k);
    add('textures', !maps['base colour'] ? 'warn' : missing.length ? 'warn' : 'ok', !maps['base colour'] ? `${rel}: no textures - flat material colours` : missing.length ? `${rel}: PBR set incomplete (no ${missing.join(', ')})` : `${rel}: full PBR set (base colour, normal, metallic-roughness)`, `${root.listTextures().length} texture${root.listTextures().length === 1 ? '' : 's'} · ${mats.length} material${mats.length === 1 ? '' : 's'}`, rel);
  }
  // Skeleton
  const skins = root.listSkins();
  if (needSkin) {
    const joints = skins[0]?.listJoints() ?? [];
    if (!skins.length || !joints.length) add('skeleton', 'bad', `${rel}: no skeleton`, '', rel);
    else {
      const names = joints.map((j) => j.getName());
      const human = HUMANOID.filter((re) => names.some((n) => re.test(n))).length;
      figures.joints = joints.length;
      add('skeleton', joints.length < 10 ? 'bad' : 'ok', `${rel}: ${joints.length} bones, skinned`, `${skins.length} skin${skins.length === 1 ? '' : 's'}`, rel);
      add('skeleton', human >= 6 ? 'ok' : 'warn', human >= 6 ? 'Humanoid skeleton (hips, spine, head, arms, legs, hands, feet)' : `Not a standard humanoid skeleton (${human}/8 humanoid parts found)`, human >= 6 ? 'Retargets to Mixamo / Unity Humanoid / Unreal mannequin-style rigs' : 'Fine for creatures; humanoid retargeting may need a bone map', rel);
      // Every skinned vertex needs weights
      // Skinned parts need weights; parts parented straight to a bone (rigid, like armour plates) move with it.
      let unweighted = 0, rigid = 0, loose = 0;
      const jointSet = new Set(joints);
      const onBone = (n) => { for (let p = n.getParentNode(); p; p = p.getParentNode()) if (jointSet.has(p)) return true; return false; };
      for (const n of root.listNodes()) {
        if (!n.getMesh()) continue;
        if (n.getSkin()) { for (const p of n.getMesh().listPrimitives()) if (!p.getAttribute('WEIGHTS_0') || !p.getAttribute('JOINTS_0')) unweighted++; }
        else if (onBone(n)) rigid++; else loose++;
      }
      add('skeleton', unweighted ? 'bad' : loose ? 'warn' : 'ok', unweighted ? `${rel}: ${unweighted} skinned part${unweighted === 1 ? '' : 's'} with no weights` : loose ? `${rel}: ${loose} part${loose === 1 ? '' : 's'} not attached to the skeleton` : `${rel}: every part follows the skeleton`, rigid ? `${rigid} rigid part${rigid === 1 ? '' : 's'} on bones` : 'skin weights on every part', rel);
    }
  }
  // Animations
  const anims = root.listAnimations();
  if (needAnim) {
    if (!anims.length) add('animation', 'bad', `${rel}: no animation in the file`, '', rel);
    for (const a of anims) {
      let dur = 0, bad = 0;
      const chans = a.listChannels();
      for (const s of a.listSamplers()) {
        const t = s.getInput()?.getArray() ?? [];
        for (let i = 1; i < t.length; i++) if (!(t[i] >= t[i - 1])) { bad++; break; }
        dur = Math.max(dur, t[t.length - 1] ?? 0);
        const o = s.getOutput()?.getArray() ?? [];
        for (let i = 0; i < o.length; i += Math.max(1, Math.floor(o.length / 200))) if (!Number.isFinite(o[i])) { bad++; break; }
      }
      const orphan = chans.filter((c) => !c.getTargetNode()).length;
      const ok = dur > 0.1 && chans.length && !bad && !orphan;
      add('animation', ok ? 'ok' : 'bad', `${rel}: “${a.getName() || 'clip'}” ${dur.toFixed(2)} s, ${chans.length} channels`, ok ? 'plays: keyframes in order, every channel drives a bone' : [dur <= 0.1 && 'no length', !chans.length && 'no channels', bad && 'broken keyframes', orphan && `${orphan} channels drive nothing`].filter(Boolean).join(', '), rel);
    }
  }
  return { tris, anims: anims.length };
}

function fbx(rel) {
  const file = path.join(dir, rel);
  if (!fs.existsSync(file)) return;
  const head = fs.readFileSync(file).subarray(0, 23).toString('latin1');
  const size = fs.statSync(file).size;
  const ok = head.startsWith('Kaydara FBX Binary') || /^; FBX/.test(head);
  add('export', ok && size > 10240 ? 'ok' : 'bad', ok ? `${rel}: valid FBX (${(size / 1048576).toFixed(1)} MB)` : `${rel}: not an FBX file`, '', rel);
}

await glb('model-textured.glb', { main: true });
fbx('model-textured.fbx');
await glb('character-rigged.glb', { needSkin: true });
fbx('character-rigged.fbx');
await glb('character-animated.glb', { needSkin: true, needAnim: true }); // every clip on one rig
fbx('character-animated.fbx');
await glb('character-ready.glb', { needSkin: true, needAnim: true }); // the drop-in finished character
const animDir = path.join(dir, 'animations');
const clips = fs.existsSync(animDir) ? fs.readdirSync(animDir) : [];
let good = 0;
for (const f of clips.filter((x) => x.endsWith('.glb'))) { const r = await glb(`animations/${f}`, { needSkin: true, needAnim: true }); if (r?.anims && files[`animations/${f}`] !== 'bad') good += r.anims; }
for (const f of clips.filter((x) => x.endsWith('.fbx'))) fbx(`animations/${f}`);
figures.clips = good;
// 2 Dec 2026 (user: vault artist must accept models with any number of animations): any count passes (was 'bad' at 0, 'warn' under 5).
add('animation', 'ok', good ? `${good} working animation${good === 1 ? '' : 's'}` : 'No animation clips', good ? 'any number of clips is accepted' : 'rigged without clips - accepted');
for (const t of fs.existsSync(path.join(dir, 'textures')) ? fs.readdirSync(path.join(dir, 'textures')) : []) {
  const size = fs.statSync(path.join(dir, 'textures', t)).size;
  add('textures', size > 1024 ? 'ok' : 'bad', `textures/${t}: ${(size / 1024).toFixed(0)} KB`, '', `textures/${t}`);
}
console.log(JSON.stringify({ figures, files, checks }));
