/** Packs a real run (factory-real-run.mjs) into the one small GLB the Character Factory opens with. */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, resample, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { statSync } from 'node:fs';

const dir = process.argv[2];
const out = 'character-factory/studio/sample.glb';
const CLIPS = { idle: 'idle', walk: 'walking', run: 'running', attack: 'attack', hit: 'hit', jump: 'jump', victory: 'victory', dodge: 'dodge' };
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const doc = await io.read(`${dir}/rigged.glb`);
const root = doc.getRoot();
for (const a of root.listAnimations()) a.dispose();
const buffer = root.listBuffers()[0];
const nodes = new Map(root.listNodes().map((n) => [n.getName(), n]));
const copy = (accessor) => doc.createAccessor().setType(accessor.getType()).setArray(accessor.getArray().slice()).setNormalized(accessor.getNormalized()).setBuffer(buffer);

for (const [name, file] of Object.entries(CLIPS)) {
  const from = (await io.read(`${dir}/${file}.glb`)).getRoot().listAnimations()[0];
  const clip = doc.createAnimation(name);
  let missing = 0;
  for (const channel of from.listChannels()) {
    const target = nodes.get(channel.getTargetNode()?.getName());
    if (!target) { missing++; continue; }
    const s = channel.getSampler();
    const sampler = doc.createAnimationSampler().setInput(copy(s.getInput())).setOutput(copy(s.getOutput())).setInterpolation(s.getInterpolation());
    clip.addSampler(sampler).addChannel(doc.createAnimationChannel().setSampler(sampler).setTargetNode(target).setTargetPath(channel.getTargetPath()));
  }
  console.log(name, clip.listChannels().length, 'channels', missing ? `${missing} unmatched` : '');
}
await doc.transform(resample(), dedup(), prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 85 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(out, doc);
console.log(out, (statSync(out).size / 1e6).toFixed(2), 'MB');
