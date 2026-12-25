// Makes a static scene GLB game-ready with Asset Bench's own stack (glTF-Transform + meshoptimizer, no Blender):
// per-mesh triangle reduction, one draw call per material, textures to WebP, meshopt compression. The source is untouched.
//   node scripts/game-ready-scene.mjs <in.glb> <out.glb> [--ratio 0.3] [--error 0.002] [--texture 1024] [--keep grass]
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, meshopt, prune, simplifyPrimitive, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const [input, output] = process.argv.slice(2);
const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const keep = (process.argv[process.argv.indexOf('--keep') + 1] ?? '').split(','); // materials to leave at full detail, e.g. grass
const ratio = opt('ratio', 0.3), error = opt('error', 0.002), tex = opt('texture', 1024);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(input);
const stats = () => {
  let tris = 0, prims = 0;
  doc.getRoot().listNodes().forEach((n) => n.getMesh()?.listPrimitives().forEach((p) => { prims++; tris += (p.getIndices() ?? p.getAttribute('POSITION')).getCount() / 3; }));
  return { triangles: Math.round(tris), drawCalls: prims, textures: doc.getRoot().listTextures().length };
};
const before = { ...stats(), mb: +(fs.statSync(input).size / 1e6).toFixed(2) };
await doc.transform(dedup(), weld());
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  if (process.argv.includes('--keep') && keep.includes(prim.getMaterial()?.getName())) continue;
  if ((prim.getIndices()?.getCount() ?? 0) / 3 < 60) continue; // boxes and shadow cards have nothing to give
  simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio, error, lockBorder: false });
}
await doc.transform(
  flatten(), join({ keepNamed: false }), prune(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [tex, tex], quality: 82 }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);
fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
await io.write(output, doc);
console.log(JSON.stringify({ before, after: { ...stats(), mb: +(fs.statSync(output).size / 1e6).toFixed(2) } }));
