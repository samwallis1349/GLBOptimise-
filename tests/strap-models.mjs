/** Test characters and equipment for Secondary Motion, built from code. Used by strap-physics.test.mjs and the browser check. */
import * as THREE from 'three';

const mat = (color) => new THREE.MeshStandardMaterial({ color });

/** A flat band following `points`. */
export function band(points, width = 0.05, thick = 0.008, steps = 40) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const shape = new THREE.Shape([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new THREE.Vector2((x * thick) / 2, (y * width) / 2)));
  return new THREE.ExtrudeGeometry(shape, { steps, extrudePath: curve, bevelEnabled: false });
}

const part = (group, name, geometry, color, at) => {
  const m = new THREE.Mesh(geometry, mat(color));
  m.name = name;
  if (at) m.position.set(...at);
  group.add(m);
  return m;
};

export function backpack({ loose = false } = {}) {
  const g = new THREE.Group();
  g.name = 'Backpack';
  part(g, 'Pack', new THREE.BoxGeometry(0.32, 0.42, 0.16, 6, 8, 3), 0x3b3f47, [0, 0, -0.08]);
  for (const [side, x] of [['L', -0.11], ['R', 0.11]]) {
    if (loose) {
      part(g, `LooseEnd_${side}`, band([[x, -0.2, -0.005], [x, -0.28, 0.02], [x, -0.36, 0.022], [x, -0.46, 0.022]], 0.03, 0.005), 0xd6a040);
    } else {
      part(g, `ShoulderStrap_${side}`, band([[x, 0.19, -0.002], [x, 0.25, 0.09], [x, 0.16, 0.2], [x, -0.02, 0.21], [x, -0.17, 0.1], [x, -0.19, -0.002]]), 0xd6a040);
      part(g, `Buckle_${side}`, new THREE.BoxGeometry(0.06, 0.03, 0.015), 0x888888, [x, 0.07, 0.217]);
    }
  }
  return g;
}

export function belt() {
  const g = new THREE.Group();
  g.name = 'Belt';
  part(g, 'BeltRing', new THREE.CylinderGeometry(0.19, 0.19, 0.05, 32, 1, true), 0x5a3a22);
  for (const [name, a] of [['Front', 0], ['Left', 1.9], ['Right', -1.9]]) {
    const [x, z] = [Math.sin(a) * 0.194, Math.cos(a) * 0.194];
    part(g, `Hanging_${name}`, band([[x, -0.01, z], [x * 1.03, -0.12, z * 1.03], [x * 1.04, -0.3, z * 1.04]], 0.04, 0.006, 24), 0x7a5230);
  }
  return g;
}

/** Everything in one mesh, so straps have to be picked by their two ends. */
export function harness() {
  const g = new THREE.Group();
  g.name = 'Harness';
  part(g, 'ChestPlate', new THREE.BoxGeometry(0.16, 0.12, 0.02, 6, 5, 1), 0x444444, [0, 0.1, 0.17]);
  part(g, 'BackPlate', new THREE.BoxGeometry(0.16, 0.2, 0.02, 6, 6, 1), 0x444444, [0, 0.08, -0.17]);
  for (const [side, s] of [['L', -1], ['R', 1]]) {
    part(g, `Over_${side}`, band([[0.06 * s, 0.15, 0.17], [0.09 * s, 0.25, 0.1], [0.1 * s, 0.27, 0], [0.09 * s, 0.25, -0.1], [0.06 * s, 0.17, -0.17]], 0.04, 0.007, 48), 0xc8963c);
    part(g, `Under_${side}`, band([[0.075 * s, 0.07, 0.17], [0.18 * s, 0.03, 0.09], [0.2 * s, 0.02, 0], [0.18 * s, 0.03, -0.09], [0.075 * s, 0.05, -0.17]], 0.035, 0.007, 48), 0xc8963c);
  }
  return g;
}

/** A plain rigged figure, 1.8 m, facing +Z, with Idle, Walk, Run, Jump and Turn clips. */
export function character() {
  const root = new THREE.Group();
  root.name = 'Figure';
  const bones = {};
  const bone = (name, parent, at) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(...at);
    (parent ? bones[parent] : root).add(b);
    bones[name] = b;
  };
  bone('Hips', null, [0, 0.96, 0]);
  bone('Spine', 'Hips', [0, 0.14, 0]);
  bone('Chest', 'Spine', [0, 0.2, 0]);
  bone('Neck', 'Chest', [0, 0.2, 0]);
  bone('Head', 'Neck', [0, 0.08, 0]);
  for (const [side, s] of [['Left', 1], ['Right', -1]]) {
    bone(`${side}UpperArm`, 'Chest', [0.21 * s, 0.13, 0]);
    bone(`${side}LowerArm`, `${side}UpperArm`, [0.04 * s, -0.28, 0]);
    bone(`${side}Hand`, `${side}LowerArm`, [0.02 * s, -0.25, 0]);
    bone(`${side}UpperLeg`, 'Hips', [0.1 * s, -0.04, 0]);
    bone(`${side}LowerLeg`, `${side}UpperLeg`, [0, -0.44, 0]);
    bone(`${side}Foot`, `${side}LowerLeg`, [0, -0.42, 0]);
  }
  root.updateMatrixWorld(true);
  const list = Object.values(bones);
  const pieces = [
    ['Hips', [0.3, 0.2, 0.2], [0, 0.03, 0]], ['Chest', [0.36, 0.36, 0.22], [0, 0.02, 0]], ['Head', [0.2, 0.26, 0.22], [0, 0.13, 0]],
    ...['Left', 'Right'].flatMap((s) => [[`${s}UpperArm`, [0.09, 0.28, 0.09], [0, -0.14, 0]], [`${s}LowerArm`, [0.08, 0.25, 0.08], [0, -0.12, 0]], [`${s}UpperLeg`, [0.13, 0.44, 0.13], [0, -0.22, 0]], [`${s}LowerLeg`, [0.11, 0.42, 0.11], [0, -0.21, 0]], [`${s}Foot`, [0.1, 0.08, 0.24], [0, -0.03, 0.05]]]),
  ];
  const P = []; const N = []; const J = []; const W = []; const I = [];
  for (const [name, size, at] of pieces) {
    const box = new THREE.BoxGeometry(...size).toNonIndexed().translate(...at).applyMatrix4(bones[name].matrixWorld);
    const base = P.length / 3;
    P.push(...box.attributes.position.array);
    N.push(...box.attributes.normal.array);
    for (let i = 0; i < box.attributes.position.count; i++) {
      I.push(base + i);
      J.push(list.indexOf(bones[name]), 0, 0, 0);
      W.push(1, 0, 0, 0);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(J, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(W, 4));
  geometry.setIndex(I);
  const body = new THREE.SkinnedMesh(geometry, mat(0xb9bec8));
  body.name = 'Body';
  root.add(body);
  body.bind(new THREE.Skeleton(list));

  const clip = (name, duration, pose) => {
    const n = Math.round(duration * 30);
    const times = Array.from({ length: n + 1 }, (_, i) => (i / n) * duration);
    const tracks = {};
    times.forEach((t) => {
      for (const [key, value] of Object.entries(pose((t / duration) * Math.PI * 2, t))) {
        const [name2, kind] = key.split('.');
        (tracks[key] ??= []).push(...(kind === 'position' ? value : new THREE.Quaternion().setFromEuler(new THREE.Euler(...value)).toArray()));
        void name2;
      }
    });
    return new THREE.AnimationClip(name, duration, Object.entries(tracks).map(([key, v]) => (key.endsWith('position') ? new THREE.VectorKeyframeTrack(key, times, v) : new THREE.QuaternionKeyframeTrack(key, times, v))));
  };
  const stride = (size, bob) => (a) => ({
    'Hips.position': [0, 0.96 + Math.abs(Math.sin(a)) * bob, 0],
    'Hips.quaternion': [0.08 * size, Math.sin(a) * 0.14 * size, 0],
    'Chest.quaternion': [0.06 * size, -Math.sin(a) * 0.24 * size, Math.cos(a) * 0.05],
    'LeftUpperLeg.quaternion': [Math.sin(a) * 0.7 * size, 0, 0],
    'RightUpperLeg.quaternion': [-Math.sin(a) * 0.7 * size, 0, 0],
    'LeftUpperArm.quaternion': [-Math.sin(a) * 0.6 * size, 0, 0],
    'RightUpperArm.quaternion': [Math.sin(a) * 0.6 * size, 0, 0],
  });
  const clips = [
    clip('Idle', 2, (a) => ({ 'Hips.position': [0, 0.96 + Math.sin(a) * 0.006, 0], 'Chest.quaternion': [Math.sin(a) * 0.02, 0, 0] })),
    clip('Walk', 1, stride(0.6, 0.03)),
    clip('Run', 0.7, stride(1.1, 0.08)),
    clip('Jump', 1.2, (_, t) => {
      const air = THREE.MathUtils.clamp((t - 0.25) / 0.6, 0, 1);
      const dip = t < 0.25 ? Math.sin((t / 0.25) * Math.PI) * 0.12 : t > 0.85 ? Math.sin(((t - 0.85) / 0.35) * Math.PI) * 0.14 : 0;
      return { 'Hips.position': [0, 0.96 + Math.sin(air * Math.PI) * 0.45 - dip, 0], 'Chest.quaternion': [dip * 2, 0, 0] };
    }),
    clip('TurnAndStop', 1.6, (_, t) => ({ 'Hips.quaternion': [0, THREE.MathUtils.smoothstep(t, 0.2, 0.6) * 2.4, 0] })),
  ];
  return { root, clips, bones };
}
