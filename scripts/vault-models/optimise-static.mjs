// Game-ready web copies of static (un-rigged) models for the Vault (21 Nov 2026, user: "put those in unrigged models").
// Meshy exports are 0.1-1.2 M triangles with up to 8192 px textures - too heavy for the page's 3D viewer and for most
// games. Each GLB: duplicates merged, welded, simplified to at most --tris triangles (shape and UV seams kept),
// textures resized to at most 2048 px as WebP, geometry Meshopt-compressed (the site's viewers decode it).
//   node scripts/vault-models/optimise-static.mjs --in <model.glb> --out <file.glb> [--tris 50000] [--tex 2048] [--quality 88]
// Prints one JSON line: { in: { tris, bytes }, out: { tris, bytes }, size: [x, y, z] }.
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, weld, simplify, prune, textureCompress, meshopt, getBounds } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const input = arg('in'), output = arg('out');
const target = Number(arg('tris', 50000));
const texMax = Number(arg('tex', 2048)); // 30 Nov: --tex 4096 for "super crisp" rooms (Habitat live 3D)
const texQuality = Number(arg('quality', 88));
if (!input || !output) { console.error('--in and --out needed'); process.exit(1); }

await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(input);
const tris = () => {
  let t = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const i = p.getIndices(); t += (i ? i.getCount() : p.getAttribute('POSITION').getCount()) / 3; }
  return Math.round(t);
};
const before = tris();
await doc.transform(dedup(), weld());
if (tris() > target) {
  // Halve the error budget until the target is met (a coarse first pass keeps it quick on million-triangle meshes).
  let ratio = target / tris();
  for (let pass = 0; pass < 3 && tris() > target * 1.05; pass++) {
    await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, ratio), error: 0.01 * (pass + 1), lockBorder: false }));
    ratio = target / tris();
  }
}
await doc.transform(
  prune(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [texMax, texMax], quality: texQuality }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);
await io.write(output, doc);
const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
const b = getBounds(scene);
const size = b.max.map((v, i) => +(v - b.min[i]).toFixed(3));
console.log(JSON.stringify({ in: { tris: before, bytes: fs.statSync(input).size }, out: { tris: tris(), bytes: fs.statSync(output).size }, size }));
