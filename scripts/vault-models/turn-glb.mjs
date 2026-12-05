// Turns a GLB about Y (node scripts/vault-models/turn-glb.mjs <in> <out> <deg>): wraps every scene root in one turned node.
// Used for the Robot Lair arm: pre-turned -90 deg, the iso tool's one-view "se" render is the original's "sw" view.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const [i, o, deg] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS); const doc = await io.read(i);
const a = (Number(deg) * Math.PI) / 360;
for (const scene of doc.getRoot().listScenes()) {
  const wrap = doc.createNode('Turn').setRotation([0, Math.sin(a), 0, Math.cos(a)]);
  for (const c of scene.listChildren()) { scene.removeChild(c); wrap.addChild(c); }
  scene.addChild(wrap);
}
await io.write(o, doc); console.log('ok', o);
