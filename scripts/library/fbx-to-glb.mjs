// Asset library: FBX + texture folder (Poly Haven layout) -> GLB, no Blender (30 Dec 2026).
//   node scripts/library/fbx-to-glb.mjs --jobs <jobs.json> [--part 0/4]
// jobs.json: [{ id, dir (a .fbx or .obj plus textures/), web, pack, ground?, scale? }]. Two files per model:
//   web:  WebP textures + Meshopt, for the site's viewer and the free download
//   pack: plain geometry + JPEG textures, opens in any program without plug-ins, for the ZIP
// Prints one JSON line per model: triangles, size in metres, bytes, and which texture set each material was given.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, prune, dedup, textureCompress, meshopt, getBounds, cloneDocument } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
const [part, parts] = (arg('part') ?? '0/1').split('/').map(Number);
const jobs = JSON.parse(fs.readFileSync(arg('jobs'), 'utf8')).filter((_, i) => i % parts === part);
sharp.concurrency(2);
// FBXLoader only asks the page for <img> elements; the textures are read from disk below.
globalThis.document ??= { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) };
globalThis.self ??= globalThis;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

const KIND = { diff: 'diff', nor: 'nor', nor_gl: 'nor', rough: 'rough', roughness: 'rough', metal: 'metal', metallic: 'metal', opacity: 'opacity', alpha: 'opacity', emissive: 'emissive' };
/** { setName: { diff, nor, rough, metal, opacity, emissive } } from names like boombox_speakers_diff_1k.png */
function textureSets(dir) {
  const sets = {}, unused = [];
  for (const f of fs.readdirSync(dir)) {
    const m = /^(.*?)_(diff|nor_gl|rough|roughness|metal|metallic|opacity|alpha|emissive)_\dk\.(jpg|png|exr)$/i.exec(f);
    if (!m) { unused.push(f); continue; }
    (sets[m[1].toLowerCase()] ??= {})[KIND[m[2].toLowerCase()]] = path.join(dir, f);
  }
  return { sets, unused };
}
/** 8-bit pixels. EXR values are stored as-is (data maps, not colour) and bottom row first. */
async function pixels(file, channels) {
  if (!/\.exr$/i.test(file)) {
    const { data, info } = await sharp(file).toColourspace(channels === 1 ? 'b-w' : 'srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
    if (info.channels === channels) return { data, w: info.width, h: info.height };
    const out = Buffer.alloc(info.width * info.height * channels);
    for (let i = 0; i < info.width * info.height; i++) for (let c = 0; c < channels; c++) out[i * channels + c] = data[i * info.channels + Math.min(c, info.channels - 1)];
    return { data: out, w: info.width, h: info.height };
  }
  const buf = fs.readFileSync(file);
  const x = new EXRLoader().setDataType(THREE.FloatType).parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const n = x.data.length / (x.width * x.height);
  const out = Buffer.alloc(x.width * x.height * channels);
  for (let y = 0; y < x.height; y++) for (let i = 0; i < x.width; i++) for (let c = 0; c < channels; c++) {
    const v = x.data[((x.height - 1 - y) * x.width + i) * n + Math.min(c, n - 1)];
    out[(y * x.width + i) * channels + c] = Math.max(0, Math.min(255, Math.round(v * 255)));
  }
  return { data: out, w: x.width, h: x.height };
}
const png = ({ data, w, h }, channels) => sharp(data, { raw: { width: w, height: h, channels } }).png({ compressionLevel: 3 }).toBuffer();

async function convert(job) {
  const texDir = path.join(job.dir, 'textures');
  const fbxFile = fs.readdirSync(job.dir).find((f) => /\.(fbx|obj)$/i.test(f));
  const raw = fs.readFileSync(path.join(job.dir, fbxFile));
  const root = /\.obj$/i.test(fbxFile) ? new OBJLoader().parse(raw.toString('utf8')) : new FBXLoader().parse(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), '');
  root.updateMatrixWorld(true);
  const unit = ((root.userData.unitScaleFactor ?? 1) / 100) * (job.scale ?? 1); // centimetres per FBX unit -> metres
  const { sets, unused } = textureSets(texDir);
  const names = Object.keys(sets);

  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene(job.id);
  const mats = new Map(), used = {}, matNames = [];
  root.traverse((o) => { if (o.isMesh) for (const m of [o.material].flat()) matNames.push(m.name); });

  function setFor(m) {
    if (names.length === 1) return names[0];
    const hay = `${m.name} ${m.map?.name ?? ''}`.toLowerCase();
    const hit = names.filter((n) => hay.includes(n)).sort((a, b) => b.length - a.length)[0];
    if (hit) return hit;
    const loose = names.filter((n) => hay.includes(n.replace(/_(\d+)$/, 's_$1'))); // brass_goblet_01 / brass_goblets_01
    if (loose.length === 1) return loose[0];
    if (m.map) throw new Error(`no texture set for material "${m.name}" (${m.map.name}); sets: ${names}`);
    return null; // a plain-colour material in the original
  }
  async function material(m) {
    const set = setFor(m);
    used[m.name] = set ?? 'plain colour';
    if (!set) {
      if (!mats.has(m.name)) {
        const glass = /glass/i.test(m.name);
        const c = m.color ?? new THREE.Color(0.8, 0.8, 0.8);
        used[m.name] = `plain ${glass ? 'glass' : 'colour'} ${c.toArray().map((v) => v.toFixed(2))} opacity ${m.opacity}`;
        const plain = doc.createMaterial(m.name).setMetallicFactor(0).setRoughnessFactor(glass ? 0.05 : 0.5).setBaseColorFactor([c.r, c.g, c.b, glass ? 0.2 : 1]);
        mats.set(m.name, glass ? plain.setAlphaMode('BLEND') : plain);
      }
      return mats.get(m.name);
    }
    // Glass, flames and fringes often share the body's pictures: only they are see-through, not the whole model.
    const thin = /glass|flame|fringe/i.test(m.name) && !/glass|flame|fringe/i.test(set);
    const key = thin ? `${set}|${m.name}` : set;
    if (mats.has(key)) return mats.get(key);
    const s = { ...sets[set] };
    const shared = matNames.some((n) => /glass|flame|fringe/i.test(n));
    if (shared && !thin && !/glass|flame|fringe/i.test(set)) delete s.opacity;
    const out = doc.createMaterial(m.name || set).setMetallicFactor(0).setRoughnessFactor(1);
    mats.set(key, out);
    if (thin && !s.opacity && /glass/i.test(m.name)) return out.setBaseColorFactor([1, 1, 1, 0.12]).setRoughnessFactor(0.05).setAlphaMode('BLEND');
    const tex = (n, image) => doc.createTexture(`${set}_${n}`).setMimeType('image/png').setImage(image);
    if (s.opacity) {
      const c = await pixels(s.diff, 3), o = await pixels(s.opacity, 1);
      if (c.w !== o.w || c.h !== o.h) throw new Error('opacity size differs');
      const rgba = Buffer.alloc(c.w * c.h * 4);
      let part = 0;
      for (let i = 0; i < c.w * c.h; i++) { c.data.copy(rgba, i * 4, i * 3, i * 3 + 3); rgba[i * 4 + 3] = o.data[i]; if (o.data[i] > 20 && o.data[i] < 235) part++; }
      const glass = /glass/i.test(m.name) || part / (c.w * c.h) > 0.2;
      out.setBaseColorTexture(tex('colour', await png({ ...c, data: rgba }, 4))).setDoubleSided(true).setAlphaMode(glass ? 'BLEND' : 'MASK').setAlphaCutoff(0.5);
    } else out.setBaseColorTexture(tex('colour', await png(await pixels(s.diff, 3), 3)));
    if (s.nor) out.setNormalTexture(tex('normal', await png(await pixels(s.nor, 3), 3)));
    if (s.rough || s.metal) {
      const r = s.rough ? await pixels(s.rough, 1) : null, k = s.metal ? await pixels(s.metal, 1) : null;
      const { w, h } = r ?? k;
      if (r && k && (r.w !== k.w || r.h !== k.h)) throw new Error('roughness and metal sizes differ');
      const orm = Buffer.alloc(w * h * 3, 255);
      let metal = 0;
      for (let i = 0; i < w * h; i++) { orm[i * 3 + 1] = r ? r.data[i] : 255; orm[i * 3 + 2] = k ? k.data[i] : 0; metal = Math.max(metal, orm[i * 3 + 2]); }
      out.setMetallicRoughnessTexture(tex('rough_metal', await png({ data: orm, w, h }, 3))).setMetallicFactor(metal ? 1 : 0);
    }
    if (s.emissive) out.setEmissiveTexture(tex('emissive', await png(await pixels(s.emissive, 3), 3))).setEmissiveFactor([1, 1, 1]);
    return out;
  }

  let tris = 0;
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const o of meshes) {
    // Rotation and scale go into the points; the part keeps its own pivot.
    const m = o.matrixWorld.clone().premultiply(new THREE.Matrix4().makeScale(unit, unit, unit));
    const at = new THREE.Vector3().setFromMatrixPosition(m);
    m.setPosition(0, 0, 0);
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry).clone();
    g.applyMatrix4(m);
    const flip = m.determinant() < 0;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const groups = g.groups.length ? g.groups : [{ start: 0, count: g.attributes.position.count, materialIndex: 0 }];
    const mesh = doc.createMesh(o.name);
    const merged = new Map();
    for (const { start, count, materialIndex } of groups) {
      if (!count) continue;
      const mat = await material(list[materialIndex] ?? list[0]);
      merged.set(mat, [...(merged.get(mat) ?? []), [start, count]]);
    }
    for (const [mat, ranges] of merged) {
      const total = ranges.reduce((n, [, c]) => n + c, 0);
      const P = new Float32Array(total * 3), N = new Float32Array(total * 3), T = new Float32Array(total * 2);
      let w = 0;
      for (const [start, count] of ranges) for (let i = 0; i < count; i++, w++) {
        const v = start + (flip ? i - (i % 3) + [0, 2, 1][i % 3] : i);
        for (let c = 0; c < 3; c++) { P[w * 3 + c] = g.attributes.position.array[v * 3 + c]; N[w * 3 + c] = g.attributes.normal.array[v * 3 + c]; }
        if (g.attributes.uv) { T[w * 2] = g.attributes.uv.array[v * 2]; T[w * 2 + 1] = 1 - g.attributes.uv.array[v * 2 + 1]; }
      }
      tris += total / 3;
      const acc = (a, t) => doc.createAccessor().setType(t).setArray(a).setBuffer(buffer);
      mesh.addPrimitive(doc.createPrimitive().setMaterial(mat).setAttribute('POSITION', acc(P, 'VEC3')).setAttribute('NORMAL', acc(N, 'VEC3')).setAttribute('TEXCOORD_0', acc(T, 'VEC2')));
    }
    scene.addChild(doc.createNode(o.name).setMesh(mesh).setTranslation(at.toArray()));
  }
  await doc.transform(weld(), dedup(), prune({ keepAttributes: true }));
  let b = getBounds(scene);
  if (job.ground && Math.abs(b.min[1]) > 0.02) { // stand it on the floor
    for (const n of scene.listChildren()) { const t = n.getTranslation(); n.setTranslation([t[0], t[1] - b.min[1], t[2]]); }
    b = getBounds(scene);
  }
  const size = b.max.map((v, i) => +(v - b.min[i]).toFixed(3));
  const result = { id: job.id, tris: Math.round(tris), meshes: meshes.length, size, minY: +b.min[1].toFixed(3), used, unused, unit };

  const pack = cloneDocument(doc);
  await pack.transform(textureCompress({ encoder: sharp, targetFormat: 'jpeg', quality: 92, slots: /^(?!baseColor)/ }));
  // A see-through colour map has to stay PNG
  for (const t of pack.getRoot().listTextures()) if (t.getMimeType() === 'image/png') {
    const meta = await sharp(t.getImage()).metadata();
    if (meta.channels === 3) t.setImage(await sharp(t.getImage()).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer()).setMimeType('image/jpeg');
  }
  fs.mkdirSync(path.dirname(job.pack), { recursive: true });
  await io.write(job.pack, pack);
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 86 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  fs.mkdirSync(path.dirname(job.web), { recursive: true });
  await io.write(job.web, doc);
  result.webKB = Math.round(fs.statSync(job.web).size / 1024);
  result.packKB = Math.round(fs.statSync(job.pack).size / 1024);
  return result;
}

for (const job of jobs) {
  try { console.log(JSON.stringify(await convert(job))); } catch (e) { console.log(JSON.stringify({ id: job.id, error: e.message, at: e.stack?.split('\n')[1] })); process.exitCode = 1; }
}
