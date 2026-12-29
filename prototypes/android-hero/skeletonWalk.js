/** The android's skeleton, walk cycle and low-poly mesh for the pipeline film. */
import * as THREE from 'three';
import { createSkeleton, createExportBox, retopoMaterials } from '../../src/pages/home/cinematic-hero/pipeline.js';

const RAD = Math.PI / 180;
const HIP = [0.102, 0.935, 0]; const KNEE = [0.117, 0.508, 0.011]; const ANKLE = [0.125, 0.09, -0.003];
const SHOULDER = [0.223, 1.427, -0.006]; const ELBOW = [0.281, 1.142, -0.016]; const WRIST = [0.325, 0.892, 0.033];
const flip = ([x, y, z]) => [-x, y, z];

/** Joints with their parent, in the order a rigger lays them down. */
const JOINTS = [
  { name: 'root', at: [0, 0.969, 0] },
  { name: 'torso', at: [0, 1.05, -0.01], from: 'root' },
  { name: 'chest', at: [0, 1.3, -0.02], from: 'torso', moves: 'torso' },
  { name: 'head', at: [0, 1.54, -0.004], from: 'chest', on: 'torso' },
  { name: 'crown', at: [0, 1.86, 0], from: 'head', moves: 'head' },
  ...['r', 'l'].flatMap((s) => {
    const m = s === 'r' ? (p) => p : flip;
    return [
      { name: `arm_${s}`, at: m(SHOULDER), from: 'chest', on: 'torso' }, { name: `forearm_${s}`, at: m(ELBOW), from: `arm_${s}` }, { name: `hand_${s}`, at: m(WRIST), from: `forearm_${s}` }, { name: `tip_${s}`, at: m([0.314, 0.712, 0.089]), from: `hand_${s}`, moves: `hand_${s}` },
      { name: `thigh_${s}`, at: m(HIP), from: 'root' }, { name: `shin_${s}`, at: m(KNEE), from: `thigh_${s}` }, { name: `foot_${s}`, at: m(ANKLE), from: `shin_${s}` }, { name: `toe_${s}`, at: m([0.142, 0.03, 0.16]), from: `foot_${s}`, moves: `foot_${s}` },
    ];
  }),
];
/** Which joint carries each assembly. */
const CARRIER = { head: 'head', neck: 'head', chest: 'torso', frame: 'torso', calibre: 'torso', abdomen: 'torso', pelvis: 'root', hip_r: 'root', hip_l: 'root', shoulder_r: 'cap_r', shoulder_l: 'cap_l' };

export function createPipeline({ scene, low, shared, packed, gold }) {
  const { skin, quads } = retopoMaterials(shared, gold);
  let triangles = 0;
  low.traverse((o) => {
    if (o.isLineSegments) o.material = quads;
    else if (o.isMesh) { o.material = skin; triangles += o.geometry.index.count / 3; }
    o.frustumCulled = false;
  });
  scene.add(low);

  /* ---------- Skeleton ---------- */
  const joints = new Map(JOINTS.map((j, i) => [j.name, { ...j, order: i, rest: new THREE.Vector3(...j.at), angle: new THREE.Euler(), matrix: new THREE.Matrix4(), turn: new THREE.Quaternion(), slide: new THREE.Vector3() }]));
  for (const s of ['r', 'l']) joints.set(`cap_${s}`, { name: `cap_${s}`, from: 'chest', on: 'torso', rest: joints.get(`arm_${s}`).rest, angle: new THREE.Euler(), matrix: new THREE.Matrix4(), turn: new THREE.Quaternion(), slide: new THREE.Vector3() });
  const place = (j) => (out) => out.copy(j.rest).applyMatrix4(j.matrix);
  const skeleton = createSkeleton(scene, packed, JOINTS.map(({ name, from }) => ({ name, from, where: place(joints.get(name)) })));

  const box = createExportBox(scene, packed);

  /* ---------- Walk ---------- */
  const set = (name, x = 0, y = 0, z = 0) => joints.get(name).angle.set(x * RAD, y * RAD, z * RAD);
  const thighLength = HIP[1] - KNEE[1]; const shinLength = KNEE[1] - ANKLE[1];
  function walk(time, k) {
    const p = time * 5.2;
    let lift = Infinity;
    for (const [s, phase] of [['r', p], ['l', p + Math.PI]]) {
      const side = s === 'r' ? 1 : -1;
      const swing = Math.sin(phase);
      const thigh = (-25 * swing - 4) * k;
      const shin = (7 + 48 * Math.max(0, Math.cos(phase)) ** 1.6) * k;
      set(`thigh_${s}`, thigh); set(`shin_${s}`, shin); set(`foot_${s}`, -(thigh + shin) * 0.75);
      // the arm swings against the leg on its own side
      set(`arm_${s}`, (24 * swing) * k, 0, 3 * side * k); set(`cap_${s}`, 9 * swing * k);
      set(`forearm_${s}`, (-20 + 9 * swing) * k); set(`hand_${s}`, -6 * k);
      lift = Math.min(lift, HIP[1] - thighLength * Math.cos(thigh * RAD) - shinLength * Math.cos((thigh + shin) * RAD));
    }
    const twist = Math.sin(p) * k;
    set('root', 0, 5 * twist, 1.6 * Math.cos(p) * k); set('torso', 3 * k, -11 * twist, -2 * Math.cos(p) * k); set('head', -2 * k, 6 * twist);
    joints.get('root').slide.set(0, ANKLE[1] - lift, 0); // whichever foot is lower stands on the floor
  }
  const m = new THREE.Matrix4(); const v = new THREE.Vector3(); const one = new THREE.Vector3(1, 1, 1);
  const solve = () => {
    for (const j of joints.values()) {
      if (j.moves) { j.matrix = joints.get(j.moves).matrix; continue; }
      const above = j.on ?? j.from;
      j.turn.setFromEuler(j.angle);
      v.copy(j.rest).applyQuaternion(j.turn).negate().add(j.rest).add(j.slide);
      j.matrix.compose(v, j.turn, one);
      if (above) j.matrix.premultiply(joints.get(above).matrix);
      j.spin = (j.spin ?? new THREE.Quaternion()).setFromRotationMatrix(j.matrix);
    }
  };

  function update(state, time) {
    shared.uFinish.value = state.finish; shared.uRaw.value = state.raw; shared.uSeam.value = state.seam;
    low.visible = state.raw - state.finish > 0.001;
    walk(time, state.move); solve();
    box.update(state); skeleton.update(state);
  }
  /** Moves a posed part with the joint that carries it. */
  function carry(part) {
    const j = joints.get(CARRIER[part.assembly] ?? part.assembly) ?? joints.get('root');
    part.node.position.applyMatrix4(j.matrix);
    part.node.quaternion.premultiply(j.spin);
  }
  return { update, carry, triangles };
}
