import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { applyNames, cleanClipName, describeMaterial, isJunkName, listNames, nameHumanoidBones, readGlbJson, replaceGlbJson, ruleNames, textureName } from '../src/shared/glb/assetNames.js';
import { nameParts, safeName, writeListing } from '../worker/api/assetWriter.js';

const model = (n) => new Uint8Array(fs.readFileSync(new URL(`../public/vault/models/opt/${n}.glb`, import.meta.url)));

test('tells throwaway names from real ones, and leaves engine names alone', () => {
  for (const n of ['', undefined, 'Cube.001', 'Mesh_0', 'mesh_node', 'geometry_0', 'Material_0', 'Object_12', 'Material.001', 'char1', '0042', 'Sketchfab_model', 'default', 'Bone.014', 'joint12', 'tripo_node_1234', 'a81f09cc-1f2e', 'mixamo.com', 'Take 001']) assert.equal(isJunkName(n), true, String(n));
  for (const n of ['NeonBot', 'Sword', 'BoxingGlove', 'Plane_Wing', 'Partition', 'Cubeman', 'Character', 'UCX_Crate_01', 'Crate_LOD1', 'wall-colonly', 'Hips', 'Layered Cake', 'Matte Black', 'facade']) assert.equal(isJunkName(n), false, n);
  assert.equal(cleanClipName('Armature|Walk|Layer0'), 'Walk');
  assert.equal(cleanClipName('Armature|mixamo.com|Layer0'), '');
  assert.equal(cleanClipName('Idle'), 'Idle');
});

test('renaming changes only the JSON: geometry, textures and animation bytes stay identical', () => {
  const bytes = model('brass-knight'), g = readGlbJson(bytes), list = listNames(g);
  assert.equal(list.parts[0].junk, true);
  const { gltf, count } = applyNames(g, { 'part:0': 'Brass/Knight', 'material:0': 'Brass', 'texture:0': textureName(g, list.textures[0], { 'material:0': 'Brass' }) }, { tags: ['knight'], title: 'Brass Knight' });
  assert.equal(count, 3);
  const out = replaceGlbJson(bytes, gltf), back = readGlbJson(out);
  const bin = (b) => Buffer.from(b.subarray(20 + new DataView(b.buffer, b.byteOffset).getUint32(12, true)));
  assert.ok(bin(bytes).equals(bin(out)));
  assert.equal(new DataView(out.buffer).getUint32(8, true), out.length);
  assert.equal(back.nodes[list.parts[0].users[0]].name, 'Brass_Knight');
  assert.match(back.images[0].name, /^Brass_/);
  assert.deepEqual(back.asset.extras.tags, ['knight']);
  // names aside, nothing else moved
  const strip = (j) => JSON.stringify(j, (k, v) => (k === 'name' || k === 'extras' ? undefined : v));
  assert.equal(strip(back), strip(g));
});

test('repeated names are numbered, and colliders and their targets are never renamed', () => {
  const g = { asset: { version: '2.0' }, meshes: [0, 1, 2, 3].map(() => ({ primitives: [{}] })), nodes: [{ mesh: 0, name: 'Cube' }, { mesh: 1, name: 'Cube.001' }, { mesh: 1, name: 'Cube.002' }, { mesh: 2, name: 'Mesh_9' }, { mesh: 3, name: 'UCX_Mesh_9_01' }, { name: 'Wheel' }] };
  const list = listNames(g);
  assert.deepEqual(list.parts.map((p) => p.junk), [true, true, false, false]);
  const { gltf } = applyNames(g, { 'part:0': 'Wheel', 'part:1': 'Wheel', 'part:2': 'Crate' });
  assert.deepEqual(gltf.nodes.map((n) => n.name), ['Wheel_02', 'Wheel_03', 'Wheel_04', 'Mesh_9', 'UCX_Mesh_9_01', 'Wheel']);
});

test('names with no AI: from the file name and the material numbers', () => {
  const g = readGlbJson(model('ornate-handaxe'));
  assert.equal(ruleNames(g, listNames(g), 'ornate-handaxe.glb')['part:0'], 'OrnateHandaxe');
  assert.equal(describeMaterial({ pbrMetallicRoughness: { baseColorFactor: [0.02, 0.02, 0.02, 1], metallicFactor: 1 } }), 'DarkGreyMetal');
  assert.equal(describeMaterial({ pbrMetallicRoughness: { baseColorFactor: [0.8, 0.02, 0.02, 1], metallicFactor: 0 } }), 'Red');
});

test('finds a character’s bones by shape: checked against three rigs with their names taken away', () => {
  const same = { LeftUpperLeg: 'LeftUpLeg', LeftLowerLeg: 'LeftLeg', LeftToes: 'LeftToeBase', RightUpperLeg: 'RightUpLeg', RightLowerLeg: 'RightLeg', RightToes: 'RightToeBase', LeftUpperArm: 'LeftArm', LeftLowerArm: 'LeftForeArm', RightUpperArm: 'RightArm', RightLowerArm: 'RightForeArm', neck: 'Neck' };
  for (const n of ['benchbot', 'brass-knight', 'runestone-guardian']) {
    const g = readGlbJson(model(n)), truth = g.nodes.map((x) => x.name);
    g.nodes.forEach((x, i) => { x.name = `Bone.${i}`; });
    const got = nameHumanoidBones(g);
    assert.ok(got, n);
    for (const [i, name] of got) if (!name.startsWith('Spine')) assert.equal(name, same[truth[i]] ?? truth[i], `${n} bone ${i}`);
    for (const need of ['Hips', 'Head', 'LeftArm', 'RightHand', 'LeftFoot', 'RightUpLeg']) assert.ok([...got.values()].includes(need), `${n} ${need}`);
  }
  assert.equal(nameHumanoidBones({ nodes: [], skins: [] }), null);
});

const PNG = 'data:image/png;base64,AAAA';
const post = (body) => new Request('https://x/api', { method: 'POST', body: JSON.stringify(body) });
const ai = (response) => ({ AI: { run: async (m, input) => { ai.last = input; return { choices: [{ message: { content: response } }] }; } } });

test('the listing writer drops claims a picture cannot show', async () => {
  const env = ai('```json\n' + JSON.stringify({ title: 'Celtic Battle Axe', summary: 'A dark axe.', description: 'A dark metal head with knotwork. It has 2,000 polygons. It is game-ready for Unity.\n\nSuits a Viking game.', features: ['Knotwork blade', '4K PBR textures'], tags: ['Axe', '#viking', 'low poly', 'axe'], category: 'sword' }) + '\n```');
  const { listing } = await (await writeListing(post({ image: PNG, hint: 'x'.repeat(900) }), env)).json();
  assert.equal(listing.description, 'A dark metal head with knotwork.\n\nSuits a Viking game.');
  assert.deepEqual(listing.features, ['Knotwork blade']);
  assert.deepEqual(listing.tags, ['axe', 'viking']);
  assert.equal(listing.category, 'other');
});

test('the writers refuse what is not a small picture, and fail politely', async () => {
  assert.equal((await writeListing(post({ image: 'https://x/y.png' }), ai('{}'))).status, 400);
  assert.equal((await nameParts(post({ image: PNG + 'A'.repeat(1_500_000) }), ai('{}'))).status, 413);
  assert.equal((await writeListing(post({ image: PNG }), {})).status, 503);
  assert.equal((await writeListing(post({ image: PNG }), ai('sorry'))).status, 502);
});

test('part names come back safe, and only for the parts asked about', async () => {
  const env = ai(JSON.stringify({ subject: 'Oil lantern', tags: ['lantern'], parts: { 1: 'lamp glass', 2: '<b>', 9: 'Extra' }, materials: { 1: 'Brushed Steel!' } }));
  const j = await (await nameParts(post({ image: PNG, file: 'a.glb', parts: [{ n: 1, note: 'top' }, { n: 2 }], materials: [{ n: 1 }] }), env)).json();
  assert.deepEqual([j.parts, j.materials], [{ 1: 'LampGlass', 2: 'B' }, { 1: 'BrushedSteel' }]);
  assert.equal(safeName('123'), '');
});
