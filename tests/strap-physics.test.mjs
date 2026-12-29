import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { StrapSystem } from '../src/shared/physics/straps/StrapSystem.js';
import { StrapRecorder, playsOnce } from '../src/shared/physics/straps/recorder.js';
import { STRAP_PRESETS } from '../src/shared/physics/straps/presets.js';
import { buildCharacterBodyColliders } from '../src/tools/character-equipment-animator/collisions.js';
import { bringStrayHome } from '../src/tools/character-equipment-animator/loaders.js';
import { buildEquipmentRig } from '../src/tools/character-equipment-animator/rigger.js';
import { bakeEquipmentClips, exportCombinedAnimatedGlb, snapshotNodeTransforms, verifyExportedGlb } from '../src/tools/character-equipment-animator/exporter.js';
import { backpack, band, belt, character, harness } from './strap-models.mjs';

/** A figure wearing something, set up the way the Equipment Animator does it. */
function wear(equipment, boneName, at, rigOptions = { rigMode: 'rigid' }, scale = 1) {
  const { root, clips, bones } = character();
  root.scale.setScalar(scale);
  root.updateMatrixWorld(true);
  const rig = buildEquipmentRig(equipment, [], rigOptions);
  const socket = new THREE.Group();
  socket.name = 'AB_Equipment_Socket';
  socket.position.set(...at);
  socket.add(rig.container);
  bones[boneName].add(socket);
  root.updateMatrixWorld(true);
  const system = new StrapSystem();
  system.setOwner({ id: 'gear', container: rig.container, carrier: rig.bones[0], equipment: true });
  system.setBody(buildCharacterBodyColliders(root), root);
  const pick = (name, ...faces) => {
    let object;
    rig.container.traverse((o) => { if (o.isMesh && o.name === name) object = o; });
    assert.ok(object, `${name} is on the model`);
    const position = object.geometry.getAttribute('position');
    const vertex = (want) => {
      if (typeof want === 'number') return want;
      let best = 0;
      const p = new THREE.Vector3();
      const w = new THREE.Vector3(...want);
      let d = Infinity;
      for (let i = 0; i < position.count; i++) if (p.fromBufferAttribute(position, i).distanceTo(w) < d) { d = p.distanceTo(w); best = i; }
      return best;
    };
    return system.addFromPick((faces.length ? faces : [0]).map((f) => ({ object, face: { a: vertex(f) } })));
  };
  return { root, clips, bones, rig, system, pick };
}

const mesh = (root, name) => {
  let hit;
  root.traverse((o) => { if (o.isMesh && o.name === name) hit = o; });
  return hit;
};

/** Plays a clip for a while; calls back each frame after the straps have moved. */
function play({ root, clips, system }, name, seconds, onFrame, fps = 60) {
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clips.find((c) => c.name === name)).play();
  mixer.update(0);
  root.updateMatrixWorld(true);
  system.reset();
  for (let f = 0; f < seconds * fps; f++) {
    mixer.update(1 / fps);
    root.updateMatrixWorld(true);
    system.step(1 / fps);
    onFrame?.(f / fps);
  }
}

const world = (o) => o.getWorldPosition(new THREE.Vector3());
const tipOf = (s) => s.tip.clone().applyMatrix4(s.bones[s.bones.length - 1].matrixWorld);

/** Ends on their anchors, sane lengths, finite numbers. */
function assertSound(system, label, { stretch = 0.06 } = {}) {
  for (const s of system.active) {
    const { solver } = s;
    assert.ok(solver.x.every((p) => Number.isFinite(p.x + p.y + p.z)), `${label}: ${s.name} stays finite`);
    const root = solver.shape[0].clone().applyMatrix4(s.carrier.matrixWorld);
    assert.ok(world(s.bones[0]).distanceTo(root) < 1e-4 * system.unit, `${label}: ${s.name} root stays attached`);
    if (solver.end) {
      const end = solver.end.offset.clone().applyMatrix4(solver.end.node.matrixWorld);
      assert.ok(tipOf(s).distanceTo(end) < 0.002 * system.unit, `${label}: ${s.name} end stays attached (${tipOf(s).distanceTo(end).toFixed(4)})`);
    }
    assert.ok(solver.stretch < stretch, `${label}: ${s.name} stretches ${(solver.stretch * 100).toFixed(1)}%`);
  }
}

test('a click finds a whole strap, gives it bones and leaves the original mesh alone', () => {
  const { rig, system, pick } = wear(backpack(), 'Chest', [0, 0.02, -0.12]);
  const before = mesh(rig.container, 'ShoulderStrap_L');
  const array = before.geometry.attributes.position.array.slice();
  const { strap, reason } = pick('ShoulderStrap_L');
  assert.equal(reason, undefined);
  assert.equal(strap.type, 'fixed', 'both ends are sewn to the pack');
  assert.equal(strap.bones.length, 6);
  assert.equal(strap.carrier, rig.bones[0]);
  const after = mesh(rig.container, 'ShoulderStrap_L');
  assert.ok(after.isSkinnedMesh);
  assert.notEqual(after, before);
  const W = after.geometry.getAttribute('skinWeight');
  for (let i = 0; i < W.count; i++) assert.ok(Math.abs(W.getX(i) + W.getY(i) + W.getZ(i) + W.getW(i) - 1) < 1e-5);
  // Same shape at rest
  strap.solver.relax();
  rig.container.updateMatrixWorld(true);
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  for (let i = 0; i < W.count; i += 7) {
    after.getVertexPosition(i, p).applyMatrix4(after.matrixWorld);
    q.fromArray(array, i * 3).applyMatrix4(rig.bones[0].matrixWorld);
    assert.ok(p.distanceTo(q) < 1e-5, 'rigging must not move the strap');
  }
  assert.ok(mesh(rig.container, 'Buckle_L').isSkinnedMesh, 'the buckle rides on the strap');
  assert.ok(!mesh(rig.container, 'Pack').isSkinnedMesh, 'the pack is untouched');
  assert.match(pick('ShoulderStrap_L').reason, /already/);
  assert.match(pick('Pack').reason, /strap-shaped/);

  system.remove(strap.id);
  assert.equal(mesh(rig.container, 'ShoulderStrap_L'), before, 'removing it puts the original back');
  assert.deepEqual(before.geometry.attributes.position.array, array);
  assert.equal(system.straps.length, 0);
});

test('backpack with two shoulder straps: attached, not stretched, through every clip', () => {
  const kit = wear(backpack(), 'Chest', [0, 0.02, -0.12]);
  kit.pick('ShoulderStrap_L');
  kit.pick('ShoulderStrap_R');
  for (const { name } of kit.clips) {
    let moved = 0;
    const s = kit.system.straps[0];
    play(kit, name, 3, () => {
      assertSound(kit.system, name);
      const mid = s.solver.goalTo[3];
      moved = Math.max(moved, s.solver.x[3].distanceTo(mid));
    });
    if (name === 'Run') assert.ok(moved > 0.004, `straps move on the run (${moved})`);
    assert.ok(moved < 0.16, `${name}: a fixed strap stays near its shape (${moved.toFixed(3)})`);
  }
});

test('loose ends hang from the pack, fall with gravity and swing', () => {
  const kit = wear(backpack({ loose: true }), 'Chest', [0, 0.02, -0.12]);
  const { strap } = kit.pick('LooseEnd_L');
  assert.equal(strap.type, 'hanging');
  assert.ok(strap.solver.shape[0].y > strap.solver.shape[strap.solver.count - 1].y, 'hangs from its top end');
  kit.pick('LooseEnd_R');
  let low = Infinity;
  let high = -Infinity;
  play(kit, 'Run', 3, (t) => {
    assertSound(kit.system, 'Run', { stretch: 0.002 });
    if (t < 1) return;
    const swing = tipOf(strap).sub(world(strap.bones[0])).z;
    low = Math.min(low, swing);
    high = Math.max(high, swing);
  });
  assert.ok(high - low > 0.02, `tip swings ${(high - low).toFixed(3)} m`);

  // Tip the pack over: the strap must end up pointing down, whatever way it was modelled
  kit.bones.Chest.rotation.x = Math.PI / 2;
  kit.root.updateMatrixWorld(true);
  kit.system.body = [];
  kit.system.owners.get('gear').colliders = [];
  kit.system.reset();
  for (let i = 0; i < 360; i++) kit.system.step(1 / 60);
  const down = tipOf(strap).sub(world(strap.bones[0])).normalize();
  assert.ok(down.y < -0.9, `points down (${down.y.toFixed(2)})`);
  kit.system.setParams(strap.id, { gravity: 0, spring: 40 });
  for (let i = 0; i < 360; i++) kit.system.step(1 / 60);
  assert.ok(tipOf(strap).sub(world(strap.bones[0])).normalize().y > -0.5, 'without gravity it goes back towards its modelled shape');
});

test('belt with hanging sections: three independent straps that stay out of the legs', () => {
  const kit = wear(belt(), 'Hips', [0, 0.02, 0]);
  for (const n of ['Front', 'Left', 'Right']) assert.equal(kit.pick(`Hanging_${n}`).strap?.type, 'hanging', n);
  assert.equal(kit.system.straps.length, 3);
  let deepest = 0;
  play(kit, 'Run', 4, () => {
    assertSound(kit.system, 'Run', { stretch: 0.002 });
    for (const s of kit.system.active) {
      kit.system.collidersFor(s).forEach((c, k) => {
        const { a, b, radius } = c.read();
        s.solver.x.slice(1).forEach((p, i) => {
          const near = new THREE.Line3(a, b).closestPointToPoint(p, true, new THREE.Vector3());
          deepest = Math.max(deepest, radius - s.solver.allow[k].points[i + 1] - near.distanceTo(p));
        });
      });
    }
  });
  assert.ok(deepest < 0.03, `deepest a strap goes into a leg: ${(deepest * 1000).toFixed(0)} mm`);
});

test('collision keeps a hanging strap out of a leg that kicks through it', () => {
  const run = (collide) => {
    const kit = wear(belt(), 'Hips', [0, 0.02, 0]);
    const { strap } = kit.pick('Hanging_Front');
    if (!collide) kit.system.body = [];
    kit.system.reset();
    kit.bones.LeftUpperLeg.rotation.x = 0;
    let deepest = 0;
    const legs = buildCharacterBodyColliders(kit.root).capsules.filter((c) => /Thigh/.test(c.id));
    for (let f = 0; f < 90; f++) {
      const a = -Math.min(1, f / 40) * 1.1;
      kit.bones.LeftUpperLeg.rotation.set(a, 0, -0.18);
      kit.bones.RightUpperLeg.rotation.set(a, 0, 0.18);
      kit.root.updateMatrixWorld(true);
      kit.system.step(1 / 60);
      for (const cap of legs) {
        const line = new THREE.Line3(cap.boneA.getWorldPosition(new THREE.Vector3()), cap.boneB.getWorldPosition(new THREE.Vector3()));
        for (const p of strap.solver.x.slice(2)) deepest = Math.max(deepest, cap.radius - line.closestPointToPoint(p, true, new THREE.Vector3()).distanceTo(p));
      }
    }
    return deepest;
  };
  const free = run(false);
  const held = run(true);
  assert.ok(free > 0.04, `without collision the leg passes through (${free.toFixed(3)})`);
  assert.ok(held < 0.03 && held < free / 2, `with collision ${(held * 1000).toFixed(0)} mm, without ${(free * 1000).toFixed(0)} mm`);
});

test('flexible harness: ends on both plates, more bones, stays put', () => {
  const kit = wear(harness(), 'Chest', [0, -0.08, 0]);
  for (const n of ['Over_L', 'Over_R', 'Under_L', 'Under_R']) {
    const { strap } = kit.pick(n);
    assert.equal(strap?.type, 'fixed', n);
    kit.system.setType(strap.id, 'flexible');
    assert.equal(strap.bones.length, 10);
  }
  for (const clip of ['Walk', 'Jump', 'TurnAndStop']) play(kit, clip, 3, () => assertSound(kit.system, clip));
});

test('two clicks pick a strap out of a single welded mesh', () => {
  // One grid, pinched to a narrow band between two wide pads
  const g = new THREE.PlaneGeometry(1, 0.4, 60, 12);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i)) < 0.3) pos.setY(i, pos.getY(i) * 0.12);
  const gear = new THREE.Group();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial());
  m.name = 'OnePiece';
  gear.add(m);
  const kit = wear(gear, 'Chest', [0, 0, -0.2]);
  const { strap, reason } = kit.pick('OnePiece', [-0.28, 0, 0], [0.28, 0, 0]);
  assert.equal(reason, undefined);
  assert.equal(strap.type, 'fixed');
  const skinned = mesh(kit.rig.container, 'OnePiece');
  const J = skinned.geometry.getAttribute('skinIndex');
  const W = skinned.geometry.getAttribute('skinWeight');
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(pos.getX(i)) < 0.42) continue;
    assert.equal(J.getX(i), 0, 'the pads stay on their own bone');
    assert.ok(W.getX(i) > 0.999);
  }
  play(kit, 'Walk', 2, () => assertSound(kit.system, 'Walk'));
});

test('bones already in the file can be used, and are left as they were', () => {
  const { root, bones, clips } = character();
  let parent = bones.Hips;
  const run = [];
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Bone();
    b.name = `Strap_0${i + 1}`;
    b.position.set(i ? 0 : 0.2, i ? -0.1 : 0, 0);
    parent.add(b);
    run.push(b);
    parent = b;
  }
  root.updateMatrixWorld(true);
  const system = new StrapSystem();
  system.setOwner({ id: 'body', container: root, carrier: bones.Hips });
  system.setBody(buildCharacterBodyColliders(root));
  const found = system.chains((b) => !/^Strap/.test(b.name));
  assert.deepEqual(found.map((c) => c.map((b) => b.name)), [run.map((b) => b.name)]);
  const { strap } = system.addFromBones(run);
  assert.equal(strap.carrier, bones.Hips);
  play({ root, clips, system }, 'Run', 2, () => assertSound(system, 'Run', { stretch: 0.002 }));
  assert.ok(run[0].quaternion.angleTo(new THREE.Quaternion()) > 0.001);
  system.remove(strap.id);
  run.forEach((b, i) => {
    assert.ok(b.quaternion.angleTo(new THREE.Quaternion()) < 1e-6);
    assert.ok(b.position.distanceTo(new THREE.Vector3(i ? 0 : 0.2, i ? -0.1 : 0, 0)) < 1e-9);
  });
});

test('an end can be tied to another part of the body and follows it', () => {
  const kit = wear(backpack(), 'Chest', [0, 0.02, -0.12]);
  const { strap } = kit.pick('ShoulderStrap_L');
  kit.system.update(strap.id, { endNode: 'Hips' });
  assert.equal(strap.solver.end.node, kit.bones.Hips);
  play(kit, 'Run', 2, () => assertSound(kit.system, 'Run', { stretch: 0.25 }));
});

test('a new clip or a teleport does not whip the straps; reset is exact', () => {
  const kit = wear(backpack({ loose: true }), 'Chest', [0, 0.02, -0.12]);
  const { strap } = kit.pick('LooseEnd_L');
  play(kit, 'Run', 1.5);
  kit.root.position.x += 3;
  kit.root.updateMatrixWorld(true);
  kit.system.step(1 / 60);
  assert.ok(Math.max(...strap.solver.v.map((v) => v.length())) < 5);
  assertSound(kit.system, 'after a teleport', { stretch: 0.01 });
  kit.system.reset();
  strap.bones.forEach((b, i) => assert.ok(b.quaternion.angleTo(strap.rest[i].quaternion) < 1e-6));
});

test('quality settings and frame rates agree, and every preset is stable', () => {
  const settle = (quality, fps, preset = 'leather') => {
    const kit = wear(backpack({ loose: true }), 'Chest', [0, 0.02, -0.12]);
    const { strap } = kit.pick('LooseEnd_L');
    kit.system.setPreset(strap.id, preset);
    kit.system.setQuality(quality);
    kit.bones.Chest.rotation.x = 0.7;
    kit.root.updateMatrixWorld(true);
    kit.system.reset();
    for (let i = 0; i < 5 * fps; i++) kit.system.step(1 / fps);
    assertSound(kit.system, `${quality} ${fps} ${preset}`, { stretch: 0.01 });
    return tipOf(strap);
  };
  const best = settle('high', 60);
  for (const [q, fps] of [['draft', 60], ['standard', 60], ['standard', 30], ['standard', 144]]) {
    const d = settle(q, fps).distanceTo(best);
    assert.ok(d < 0.03, `${q} at ${fps} fps settles ${(d * 1000).toFixed(0)} mm from high`);
  }
  for (const id of Object.keys(STRAP_PRESETS)) settle('draft', 30, id);
});

test('a character in centimetres behaves the same as one in metres', () => {
  const swing = (scale) => {
    const kit = wear(backpack({ loose: true }), 'Chest', [0, 0.02, -0.12], undefined, scale);
    const { strap } = kit.pick('LooseEnd_L');
    let most = 0;
    play(kit, 'Run', 2, () => {
      assertSound(kit.system, `scale ${scale}`, { stretch: 0.002 });
      most = Math.max(most, strap.solver.x[6].distanceTo(strap.solver.goalTo[6]) / scale);
    });
    return { most, radius: strap.params.radius };
  };
  const a = swing(1);
  const b = swing(100);
  assert.ok(Math.abs(a.most - b.most) < a.most * 0.15, `${a.most.toFixed(3)} against ${b.most.toFixed(3)}`);
  assert.ok(Math.abs(a.radius - b.radius) < 1e-3);
});

test('recording gives compact tracks, a clean loop, and leaves the source clip alone', () => {
  const kit = wear(backpack({ loose: true }), 'Chest', [0, 0.02, -0.12]);
  kit.pick('LooseEnd_L');
  const run = kit.clips.find((c) => c.name === 'Run');
  const before = JSON.stringify(run.toJSON());
  const mixer = new THREE.AnimationMixer(kit.root);
  mixer.clipAction(run).play();
  const sim = kit.system.fork(new Map());
  for (const fps of [30, 60]) {
    const n = Math.round(run.duration * fps);
    const rec = new StrapRecorder(sim.solvers);
    const at = (t) => { mixer.setTime(t); kit.root.updateMatrixWorld(true); };
    at(0);
    sim.reset();
    for (let loop = 0; loop < 4; loop++) {
      for (let f = loop ? 1 : 0; f <= n; f++) {
        at(Math.min(run.duration - 1e-5, (f / n) * run.duration));
        if (loop || f) sim.step(run.duration / n);
        if (loop === 3) {
          if (f === 1) rec.capture(0);
          if (f > 1) rec.capture(((f - 1) / n) * run.duration);
        }
      }
    }
    const { tracks, before: raw, after } = rec.finish({ loop: !playsOnce(run.name) });
    assert.ok(tracks.length >= 6);
    assert.ok(after < raw, `${after} keys kept of ${raw}`);
    for (const t of tracks) {
      assert.ok(t.validate());
      const size = t.getValueSize();
      const first = [...t.values.slice(0, size)];
      const last = [...t.values.slice(-size)];
      if (size === 4) assert.ok(Math.abs(first.reduce((s, v, i) => s + v * last[i], 0)) > 0.99999, `${t.name} loops`);
    }
  }
  assert.equal(JSON.stringify(run.toJSON()), before);
});

test('the settings file describes the straps in plain units', () => {
  const kit = wear(backpack(), 'Chest', [0, 0.02, -0.12]);
  kit.pick('ShoulderStrap_L');
  const out = JSON.parse(JSON.stringify(kit.system.describe()));
  assert.equal(out.format, 'assetbench-secondary-motion');
  assert.equal(out.straps.length, 1);
  assert.equal(out.straps[0].bones.length, 6);
  assert.equal(out.straps[0].restLengths.length, 6);
  assert.ok(out.straps[0].end);
  assert.ok(out.colliders.length > 6);
  assert.ok(out.colliders.every((c) => c.a.node && c.b.node && c.radius > 0));
});

for (const [label, build, bone, at, want] of [
  ['shoulder straps', () => backpack(), 'Chest', [0, 0.02, -0.12], { fixed: 2, hanging: 0 }],
  ['loose ends', () => backpack({ loose: true }), 'Chest', [0, 0.02, -0.12], { fixed: 0, hanging: 2 }],
  ['belt', () => belt(), 'Hips', [0, 0.02, 0], { fixed: 0, hanging: 3 }],
  ['harness', () => harness(), 'Chest', [0, -0.08, 0], { fixed: 4, hanging: 0 }],
]) {
  test(`auto-rig: ${label}, as separate parts and joined into one mesh`, () => {
    const joined = () => {
      const parts = [];
      const group = build();
      group.updateMatrixWorld(true);
      group.traverse((o) => { if (o.isMesh) parts.push((o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld)); });
      const one = new THREE.Group();
      one.add(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial()));
      return one;
    };
    for (const make of [build, joined]) {
      const kit = wear(make(), bone, at);
      const originals = [];
      kit.rig.container.traverse((o) => { if (o.isMesh) originals.push(o); });
      const made = kit.system.autoRig();
      assert.equal(made.length, want.fixed + want.hanging, `${made.map((s) => s.name)}`);
      assert.equal(made.filter((s) => s.type === 'fixed').length, want.fixed);
      assert.equal(kit.system.autoRig().length, 0, 'pressing it again adds nothing');
      play(kit, 'Run', 1.5, () => assertSound(kit.system, label));
      kit.system.removeAll();
      const after = [];
      kit.rig.container.traverse((o) => { if (o.isMesh) after.push(o); });
      assert.deepEqual(after.map((o) => o.uuid), originals.map((o) => o.uuid), 'removing them all restores the equipment');
    }
  });
}

test('auto-rig: a buckle in the same mesh rides on the strap, and limbs are left alone', () => {
  const { root, bones } = character();
  const system = new StrapSystem();
  system.setOwner({ id: 'character', container: root, carrier: bones.Hips });
  assert.equal(system.autoRig().length, 0);
  const strap = band([[0, 0, 0], [0, -0.2, 0.01], [0, -0.4, 0]]).toNonIndexed?.() ?? band([[0, 0, 0], [0, -0.2, 0.01], [0, -0.4, 0]]);
  const buckle = new THREE.BoxGeometry(0.06, 0.03, 0.015).toNonIndexed().translate(0, -0.3, 0.02);
  const gear = new THREE.Group();
  gear.add(new THREE.Mesh(mergeGeometries([strap, buckle]), new THREE.MeshStandardMaterial()));
  const kit = wear(gear, 'Chest', [0, 0, -0.3]);
  const [made] = kit.system.autoRig();
  let skinned;
  kit.rig.container.traverse((o) => { if (o.isSkinnedMesh) skinned = o; });
  const last = skinned.geometry.getAttribute('skinIndex').count - 1;
  assert.ok(made.bones.includes(skinned.skeleton.bones[skinned.geometry.getAttribute('skinIndex').getX(last)]));
  assert.equal(skinned.geometry.getAttribute('skinWeight').getX(last), 1);
});

test('auto-rig: flat trim and buckle prongs stay put, and triangles of no size do no harm', () => {
  const material = new THREE.MeshStandardMaterial();
  const bag = new THREE.BoxGeometry(0.4, 0.5, 0.2, 4, 4, 2).toNonIndexed();
  const zero = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) zero.setAttribute(name, new THREE.BufferAttribute(new Float32Array(3 * (name === 'uv' ? 2 : 3)), name === 'uv' ? 2 : 3));
  zero.getAttribute('position').array.set([0.1, 0.2, 0.1, 0.1, 0.2, 0.1, 0.1, 0.2, 0.1]);
  const gear = new THREE.Group();
  const add = (geometry, name) => { const m = new THREE.Mesh(geometry, material); m.name = name; gear.add(m); };
  add(mergeGeometries([bag, zero]), 'Bag');
  add(band([[0.1, 0.23, 0.1], [0.1, 0.12, 0.2], [0.1, -0.12, 0.2], [0.1, -0.23, 0.1]]), 'Part_1');
  add(band([[-0.1, 0.22, -0.102], [-0.1, 0, -0.102], [-0.1, -0.22, -0.102]]), 'Trim');
  add(band([[0, 0, -0.15], [0, 0.03, -0.15], [0, 0.06, -0.15]], { width: 0.006 }), 'Prong');
  const kit = wear(gear, 'Chest', [0, 0, -0.3]);
  const made = kit.system.autoRig();
  assert.deepEqual(made.map((s) => [s.name, s.type]), [['Part 1', 'fixed']]);
});

test('equipment modelled far from its own origin is brought back; anything else is left where it was', () => {
  const at = (x) => { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.2)); m.position.set(x, 1.4, 0); g.scale.setScalar(2); g.add(m); return g; };
  const far = at(-20);
  assert.equal(bringStrayHome(far), true);
  assert.ok(new THREE.Box3().setFromObject(far).getCenter(new THREE.Vector3()).distanceTo(new THREE.Vector3(0, 2.8, 0)) < 1e-9);
  const near = at(0.3);
  assert.equal(bringStrayHome(near), false);
  assert.equal(near.children[0].position.x, 0.3);
});

test('removing straps leaves no bones behind, and auto-rig finds the same ones again', () => {
  const kit = wear(backpack(), 'Chest', [0, 0.02, -0.12]);
  const count = () => { let n = 0; kit.root.traverse((o) => { if (o.isBone) n += 1; }); return n; };
  const clean = count();
  const first = kit.system.autoRig().length;
  assert.ok(first > 0 && count() > clean);
  kit.system.remove(kit.system.straps[0].id);
  kit.system.removeAll();
  assert.equal(count(), clean);
  assert.equal(kit.system.autoRig().length, first);
});

// ---------------------------------------------------------------- hanging a bag from the body
function hung(from = 'shoulders') {
  const kit = wear(backpack(), 'Chest', [0, 0.02, -0.12]);
  const { bones } = kit;
  const parts = { chest: bones.Chest, spine: bones.Spine, hips: bones.Hips, head: bones.Head, leftShoulder: bones.LeftUpperArm ?? bones.LeftArm, rightShoulder: bones.RightUpperArm ?? bones.RightArm };
  assert.ok(parts.leftShoulder && parts.rightShoulder, Object.keys(bones).join());
  kit.system.setBody(buildCharacterBodyColliders(kit.root), kit.root, parts);
  kit.system.autoRig();
  if (from !== 'shoulders') kit.system.setHang('gear', { from });
  return { ...kit, hanger: kit.system.owners.get('gear').hanger };
}

test('hanging: auto-rig hangs a backpack from the shoulders, still when standing, swinging when running', () => {
  const kit = hung();
  assert.ok(kit.hanger, 'hangs');
  const root = kit.rig.bones[0];
  const rest = root.position.clone();
  for (let i = 0; i < 120; i++) kit.system.step(1 / 60);
  assert.ok(root.position.distanceTo(rest) < 1e-4, 'does not move by itself');
  let far = 0;
  let into = 0;
  play(kit, 'Run', 2, () => {
    const { hanger } = kit.system.owners.get('gear');
    const off = hanger.x.clone().sub(hanger.goalTo);
    far = Math.max(far, off.length());
    into = Math.min(into, off.dot(hanger.now.away));
    assertSound(kit.system, 'hung');
  });
  assert.ok(far > 0.01 && far < 0.25, `swings ${far}`);
  assert.ok(into > -0.03, `goes ${into} into the back`);
});

test('hanging: same at 30 and 144 frames a second, and gone again when switched off', () => {
  const reach = [30, 144].map((fps) => {
    const kit = hung();
    let far = 0;
    play(kit, 'Run', 2, () => { const { hanger } = kit.system.owners.get('gear'); far = Math.max(far, hanger.x.distanceTo(hanger.goalTo)); }, fps);
    return far;
  });
  assert.ok(Math.abs(reach[0] - reach[1]) < 0.35 * Math.max(...reach), reach.join(' '));
  const kit = hung();
  const rest = kit.rig.bones[0].position.clone();
  play(kit, 'Run', 0.5);
  kit.system.setHang('gear', { from: null });
  play(kit, 'Run', 0.5);
  assert.ok(kit.rig.bones[0].position.distanceTo(rest) < 1e-6);
});

test('hanging: the bag\'s own movement is baked, and a bag with no straps can hang too', async () => {
  const kit = hung();
  kit.system.straps = [];
  assert.ok(kit.system.moving);
  const { bakedClipsMap } = await bakeEquipmentClips({ characterRoot: kit.root, characterBindSnapshot: snapshotNodeTransforms(kit.root), clips: kit.clips.filter((c) => c.name === 'Run'), fps: 30, straps: kit.system });
  const name = kit.rig.bones[0].name;
  const { clip } = bakedClipsMap.get('Run') ?? [...bakedClipsMap.values()][0];
  const track = clip.tracks.find((t) => t.name === `${name}.quaternion`);
  assert.ok(track && track.times.length > 4, clip.tracks.map((t) => t.name).join());
  assert.equal(clip.tracks.filter((t) => t.name === `${name}.position`).length, 1);
  assert.ok(track.values.every(Number.isFinite));
});

// ---------------------------------------------------------------- baking and export, through the Equipment Animator's own exporter

globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((b) => {
      this.result = b;
      this.onloadend?.();
    });
  }
};

const cases = [
  ['two shoulder straps', () => backpack(), 'Chest', [0, 0.02, -0.12], ['ShoulderStrap_L', 'ShoulderStrap_R']],
  ['loose hanging ends', () => backpack({ loose: true }), 'Chest', [0, 0.02, -0.12], ['LooseEnd_L', 'LooseEnd_R']],
  ['belt with hanging sections', () => belt(), 'Hips', [0, 0.02, 0], ['Hanging_Front', 'Hanging_Left', 'Hanging_Right']],
  ['flexible harness', () => harness(), 'Chest', [0, -0.08, 0], ['Over_L', 'Over_R', 'Under_L', 'Under_R']],
];

for (const [label, build, bone, at, names] of cases) {
  test(`${label}: bakes, exports, reopens, and the straps stay attached in the file`, async () => {
    const kit = wear(build(), bone, at);
    for (const n of names) kit.pick(n);
    const snapshot = snapshotNodeTransforms(kit.root);
    const clips = kit.clips;
    const original = clips.map((c) => JSON.stringify(c.toJSON()));
    const args = {
      characterRoot: kit.root,
      characterBindSnapshot: snapshot,
      equipmentRig: kit.rig,
      motionParams: { preset: 'static' },
      straps: kit.system,
    };
    const { bakedClipsMap } = await bakeEquipmentClips({ ...args, clips, fps: 30 });
    assert.equal(bakedClipsMap.size, clips.length);
    clips.forEach((c, i) => {
      assert.equal(JSON.stringify(c.toJSON()), original[i], `${c.name} is untouched`);
      const baked = bakedClipsMap.get(c.name).clip;
      assert.equal(baked.name, c.name);
      for (const t of c.tracks) assert.deepEqual([...baked.tracks.find((b) => b.name === t.name).values], [...t.values], `${t.name} is carried over exactly`);
      assert.ok(baked.tracks.length > c.tracks.length);
    });

    const { arrayBuffer } = await exportCombinedAnimatedGlb({ ...args, selectedClips: clips, prebakedClips: bakedClipsMap });
    const file = await verifyExportedGlb(arrayBuffer);
    assert.equal(file.clipCount, clips.length);
    assert.ok(file.hasNonZeroEquipMotion);
    const count = (root) => { let n = 0; root.traverse((o) => { if (o.isMesh) n += 1; }); return n; };
    assert.equal(count(file.scene), count(kit.root), 'every mesh is there');
    for (const b of Object.keys(kit.bones)) assert.ok(file.scene.getObjectByName(b)?.isBone, `${b} kept`);

    // Play the reopened file: ends must still meet the equipment, with nothing but its own keys
    const mixer = new THREE.AnimationMixer(file.scene);
    let moved = 0;
    for (const clip of file.animations) {
      mixer.stopAllAction();
      mixer.clipAction(clip).play();
      for (let i = 0; i <= 40; i++) {
        mixer.setTime((i / 40) * clip.duration * 0.999);
        file.scene.updateMatrixWorld(true);
        for (const s of kit.system.straps) {
          const bones = s.bones.map((b) => file.scene.getObjectByName(b.name));
          assert.ok(bones.every((b) => b?.isBone));
          const carrier = bones[0].parent;
          const start = s.solver.shape[0].clone().applyMatrix4(carrier.matrixWorld);
          assert.ok(world(bones[0]).distanceTo(start) < 0.003, `${clip.name}: ${s.name} start`);
          if (s.solver.end) {
            const end = s.solver.shape.at(-1).clone().applyMatrix4(carrier.matrixWorld);
            const tip = s.tip.clone().applyMatrix4(bones.at(-1).matrixWorld);
            assert.ok(tip.distanceTo(end) < 0.012, `${clip.name}: ${s.name} end is ${(tip.distanceTo(end) * 1000).toFixed(1)} mm off`);
          }
          moved = Math.max(moved, bones[2].quaternion.angleTo(s.rest[2].quaternion));
        }
      }
    }
    assert.ok(moved > 0.02, `straps bend in the file (${moved.toFixed(3)} rad)`);
  });
}

test('export without straps set up is the same as before the feature', async () => {
  const kit = wear(backpack(), 'Chest', [0, 0.02, -0.12]);
  const args = { characterRoot: kit.root, characterBindSnapshot: snapshotNodeTransforms(kit.root), equipmentRig: kit.rig, motionParams: { preset: 'gravity', enabled: true, strength: 60, gravity: 65 }, clips: kit.clips, fps: 30 };
  const without = await bakeEquipmentClips(args);
  const withEmpty = await bakeEquipmentClips({ ...args, straps: kit.system });
  for (const [name, { clip }] of without.bakedClipsMap) {
    const other = withEmpty.bakedClipsMap.get(name).clip;
    assert.deepEqual(other.tracks.map((t) => [t.name, [...t.values]]), clip.tracks.map((t) => [t.name, [...t.values]]));
  }
});
