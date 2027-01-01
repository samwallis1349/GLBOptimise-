import * as THREE from 'three';
import { BVHLoader } from 'three/examples/jsm/loaders/BVHLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import type { Joint } from './presets';

const FPS = 30;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const rot = (axis: THREE.Vector3, a: number) => new THREE.Quaternion().setFromAxisAngle(axis, a);

export function restDirection(j: Joint) {
  return new THREE.Vector3(...j.tail).sub(new THREE.Vector3(...j.pos)).normalize();
}

/** A pose is a world-space rotation per canonical joint id; missing joints follow their parent. */
type Frame = { rot: Map<string, THREE.Quaternion>; offset: THREE.Vector3 };

/** Turn per-joint world rotations into a clip. Rest rotations of the rig are all identity. */
function bake(name: string, joints: Joint[], frames: Frame[]): THREE.AnimationClip {
  const times = frames.map((_, i) => i / FPS);
  const values: number[][] = joints.map(() => []);
  const hip = joints.findIndex((j) => j.id === 'hips');
  const hipLocal: number[] = [];
  const parentPos = joints[hip].parent < 0 ? [0, 0, 0] : joints[joints[hip].parent].pos;
  for (const f of frames) {
    const world: THREE.Quaternion[] = [];
    joints.forEach((j, i) => {
      const parent = j.parent < 0 ? new THREE.Quaternion() : world[j.parent];
      world[i] = f.rot.get(j.id) ?? parent;
      parent.clone().invert().multiply(world[i]).toArray(values[i], values[i].length);
    });
    const p = joints[hip].pos;
    hipLocal.push(p[0] - parentPos[0] + f.offset.x, p[1] - parentPos[1] + f.offset.y, p[2] - parentPos[2] + f.offset.z);
  }
  const tracks: THREE.KeyframeTrack[] = joints.map((j, i) => new THREE.QuaternionKeyframeTrack(`${nodeName(j.name)}.quaternion`, times, values[i]));
  tracks.push(new THREE.VectorKeyframeTrack(`${nodeName(joints[hip].name)}.position`, times, hipLocal));
  return new THREE.AnimationClip(name, -1, tracks);
}

/** three.js track paths cannot contain ':' and similar characters. */
export const nodeName = (n: string) => THREE.PropertyBinding.sanitizeNodeName(n);

/** Natural bend at each knuckle for a closed hand, in radians (base, middle, end). */
export const BEND = { finger: [1.0, 1.2, 0.75] };

/**
 * Which way each finger bends, worked out from where the knuckles are, so it holds for any hand angle.
 * The axis is at right angles to the finger, so curling never twists it.
 */
export function curlAxes(joints: Joint[]) {
  const out = new Map<string, { axis: THREE.Vector3; palm: THREE.Vector3; bend: number[] }>();
  const at = (id: string) => {
    const j = joints.find((x) => x.id === id);
    return j && new THREE.Vector3(...j.pos);
  };
  for (const side of ['L', 'R']) {
    const wrist = at(`hand.${side}`), index = at(`index1.${side}`);
    const outer = at(`pinky1.${side}`) ?? at(`ring1.${side}`) ?? at(`middle1.${side}`);
    if (!wrist || !index || !outer) continue;
    // normal of the plane through the wrist and two knuckles, flipped to point out of the palm
    const palm = index.clone().sub(wrist).cross(outer.clone().sub(wrist)).normalize().multiplyScalar(side === 'L' ? -1 : 1);
    for (const finger of ['thumb', 'index', 'middle', 'ring', 'pinky']) {
      const first = joints.find((x) => x.id === `${finger}1.${side}`);
      const last = joints.find((x) => x.id === `${finger}3.${side}`);
      if (!first || !last) continue;
      const along = new THREE.Vector3(...last.tail).sub(new THREE.Vector3(...first.pos)).normalize();
      if (finger !== 'thumb') {
        out.set(`${finger}.${side}`, { axis: along.clone().cross(palm).normalize(), palm, bend: BEND.finger });
        continue;
      }
      // the thumb folds across the front of the index and middle fingers: aim it just off their middle knuckles
      const second = at(`index2.${side}`)!.clone().lerp(at(`middle2.${side}`) ?? at(`index2.${side}`)!, 0.5);
      const target = second.addScaledVector(palm, index.distanceTo(wrist) * 0.35).sub(new THREE.Vector3(...first.pos)).normalize();
      // only as far as it takes to get there, shared over the three joints
      const swing = Math.min(1.4, along.angleTo(target));
      out.set(`${finger}.${side}`, { axis: along.clone().cross(target).normalize(), palm, bend: [0.4, 0.3, 0.3].map((f) => f * swing) });
    }
  }
  return out;
}

interface Targets {
  aim?: Partial<Record<string, THREE.Vector3>>; // limb direction in world space (left side values)
  turn?: Partial<Record<string, THREE.Quaternion>>;
  offset?: THREE.Vector3;
}

function frameFrom(joints: Joint[], t: Targets): Frame {
  const map = new Map<string, THREE.Quaternion>();
  const world: THREE.Quaternion[] = [];
  joints.forEach((j, i) => {
    const parent = j.parent < 0 ? new THREE.Quaternion() : world[j.parent];
    const aim = t.aim?.[j.id];
    const turn = t.turn?.[j.id];
    if (aim) world[i] = new THREE.Quaternion().setFromUnitVectors(restDirection(j), aim);
    else if (turn) world[i] = turn.clone().multiply(parent);
    else world[i] = parent;
    if (aim || turn) map.set(j.id, world[i]);
  });
  return { rot: map, offset: t.offset ?? new THREE.Vector3() };
}

export function testClips(joints: Joint[]): THREE.AnimationClip[] {
  const hipY = joints.find((j) => j.id === 'hips')!.pos[1];
  const make = (name: string, seconds: number, fn: (p: number) => Targets) =>
    bake(name, joints, Array.from({ length: Math.round(seconds * FPS) + 1 }, (_, i) => frameFrom(joints, fn(i / Math.round(seconds * FPS)))));

  const arms = (aim: Record<string, THREE.Vector3>, side: 'L' | 'R', down: number, swing: number, bend: number) => {
    const s = side === 'L' ? 1 : -1;
    const upper = V(s * Math.cos(down), -Math.sin(down), 0).applyQuaternion(rot(X, -swing));
    aim[`upperarm.${side}`] = upper;
    aim[`forearm.${side}`] = upper.clone().applyQuaternion(rot(X, -bend));
  };
  const leg = (aim: Record<string, THREE.Vector3>, side: 'L' | 'R', swing: number, knee: number) => {
    aim[`thigh.${side}`] = V(0, -1, 0).applyQuaternion(rot(X, -swing));
    aim[`shin.${side}`] = V(0, -1, 0).applyQuaternion(rot(X, -swing + knee));
  };
  const flatFeet = { 'foot.L': new THREE.Quaternion(), 'foot.R': new THREE.Quaternion() };

  const cycle = (name: string, seconds: number, stride: number, kneeMax: number, armSwing: number, elbow: number, lean: number, bob: number) =>
    make(name, seconds, (p) => {
      const a = p * Math.PI * 2;
      const aim: Record<string, THREE.Vector3> = {};
      for (const [side, phase] of [['L', 0], ['R', Math.PI]] as const) {
        const q = a + phase;
        leg(aim, side, Math.sin(q) * stride, 0.1 + Math.max(0, Math.cos(q)) * kneeMax);
        arms(aim, side, 1.35, -Math.sin(q) * armSwing, elbow);
      }
      return { aim, turn: { spine1: rot(X, lean), spine2: rot(Y, Math.sin(a) * 0.06) }, offset: new THREE.Vector3(0, -hipY * 0.02 + Math.abs(Math.cos(a)) * bob, 0) };
    });

  const smooth = (p: number) => (1 - Math.cos(p * Math.PI * 2)) / 2; // 0 -> 1 -> 0

  return [
    make('idle', 3, (p) => {
      const aim: Record<string, THREE.Vector3> = {};
      const b = Math.sin(p * Math.PI * 2);
      for (const s of ['L', 'R'] as const) arms(aim, s, 1.35 + b * 0.02, 0, 0.15);
      return { aim, turn: { spine2: rot(X, b * 0.025), neck1: rot(X, -b * 0.02) } };
    }),
    cycle('walk', 1.1, 0.5, 0.8, 0.45, 0.3, 0.04, hipY * 0.025),
    cycle('run', 0.7, 0.85, 1.7, 0.9, 1.4, 0.22, hipY * 0.06),
    make('jump', 1.4, (p) => {
      const crouch = p < 0.3 ? Math.sin((p / 0.3) * Math.PI) : p > 0.75 ? Math.sin(((p - 0.75) / 0.25) * Math.PI) : 0;
      const air = p > 0.25 && p < 0.8 ? Math.sin(((p - 0.25) / 0.55) * Math.PI) : 0;
      const aim: Record<string, THREE.Vector3> = {};
      for (const s of ['L', 'R'] as const) {
        leg(aim, s, crouch * 0.7, crouch * 1.4 + air * 0.6);
        arms(aim, s, 1.35 - air * 2.4, -crouch * 0.6, 0.3);
      }
      return { aim, turn: { ...flatFeet, spine1: rot(X, crouch * 0.3) }, offset: new THREE.Vector3(0, -crouch * hipY * 0.2 + air * hipY * 0.35, 0) };
    }),
    make('arms_raised', 2.4, (p) => {
      const aim: Record<string, THREE.Vector3> = {};
      for (const s of ['L', 'R'] as const) arms(aim, s, 1.3 - smooth(p) * 2.7, 0, 0.1);
      return { aim };
    }),
    make('deep_squat', 2.8, (p) => {
      const k = smooth(p);
      const aim: Record<string, THREE.Vector3> = {};
      for (const s of ['L', 'R'] as const) {
        leg(aim, s, k * 1.6, k * 2.3);
        arms(aim, s, 1.35 * (1 - k), k * 1.5, 0.1);
      }
      return { aim, turn: { ...flatFeet, spine1: rot(X, k * 0.35) }, offset: new THREE.Vector3(0, -k * hipY * 0.5, -k * hipY * 0.12) };
    }),
    make('fist_clench', 2, (p) => {
      const k = smooth(p);
      const turn: Record<string, THREE.Quaternion> = {};
      const axes = curlAxes(joints);
      for (const j of joints) {
        const m = j.id.match(/^(thumb|index|middle|ring|pinky)([1-3])\.([LR])$/);
        const curl = m && axes.get(`${m[1]}.${m[3]}`);
        if (!m || !curl) continue;
        // bend per knuckle in radians, added on top of the knuckle before it
        turn[j.id] = rot(curl.axis, k * curl.bend[+m[2] - 1]);
      }
      return { turn };
    }),
  ];
}

// ---------------------------------------------------------------- retargeting

const ALIASES: [string, RegExp][] = [
  ['hips', /^(hips|pelvis|hip)$/],
  ['neck1', /^neck(_?0?1)?$/],
  ['head', /^head$/],
  ['clavicle', /^(shoulder|clavicle|collar)$/],
  ['upperarm', /^(arm|upperarm|shldr)$/],
  ['forearm', /^(forearm|lowerarm)$/],
  ['hand', /^hand$/],
  ['thigh', /^(upleg|upperleg|thigh)$/],
  ['shin', /^(leg|lowerleg|calf|shin)$/],
  ['foot', /^foot$/],
  ['toe', /^(toebase|toes?|ball)$/],
];

/** Map a source bone name (Mixamo, Unreal, Unity, common BVH) to our canonical id. */
export function canonicalName(raw: string): string | null {
  let n = raw.replace(/^.*:/, '').replace(/^mixamorig\d*/i, '').toLowerCase().replace(/[\s.]/g, '');
  let side = '';
  const pre = n.match(/^(left|right|l_|r_|l(?=[^a-z]|up|fore|hand|shin|thigh|foot|toe|collar|shldr)|r(?=up|fore|hand|shin|thigh|foot|toe|collar|shldr))_?/);
  const suf = n.match(/_(l|r)$/);
  if (suf) { side = suf[1].toUpperCase(); n = n.slice(0, -2); }
  else if (pre) { side = pre[1][0].toUpperCase(); n = n.slice(pre[0].length); }
  const spine = n.match(/^(spine|chest|upperchest|abdomen)_?0?(\d)?$/);
  if (spine) {
    if (spine[1] === 'chest') return 'spine2';
    if (spine[1] === 'upperchest') return 'spine3';
    // Mixamo counts Spine, Spine1, Spine2; Unreal counts spine_01...
    const zeroBased = !/_0/.test(raw);
    return `spine${spine[2] ? +spine[2] + (zeroBased ? 1 : 0) : 1}`;
  }
  const f = n.match(/^(?:hand)?(thumb|index|middle|ring|pinky|little)_?0?(metacarpal|proximal|intermediate|distal|[123])?$/);
  if (f && f[2] && side) {
    const finger = f[1] === 'little' ? 'pinky' : f[1];
    // Unity calls the three thumb bones metacarpal, proximal, distal
    const unityThumb = finger === 'thumb' && /Metacarpal|Proximal|Distal/.test(raw);
    const n3 = unityThumb ? { metacarpal: 1, proximal: 2, distal: 3 }[f[2] as 'distal'] : ({ metacarpal: 0, proximal: 1, intermediate: 2, distal: 3 } as Record<string, number>)[f[2]] ?? +f[2];
    return `${finger}${n3}.${side}`;
  }
  for (const [id, re] of ALIASES) if (re.test(n)) return side ? `${id}.${side}` : id;
  return null;
}

const CHILD: Record<string, string> = { clavicle: 'upperarm', upperarm: 'forearm', forearm: 'hand', thigh: 'shin', shin: 'foot' };

export function retarget(joints: Joint[], source: THREE.Object3D, clip: THREE.AnimationClip, name: string) {
  const bones = new Map<string, THREE.Object3D>();
  source.traverse((o) => {
    const id = canonicalName(o.name);
    if (id && !bones.has(id)) bones.set(id, o);
  });
  const srcHips = bones.get('hips');
  if (!srcHips || !bones.get('thigh.L') || !bones.get('upperarm.L')) {
    throw new Error('Could not recognise the bone names in that animation (hips, legs and arms are required).');
  }
  source.updateMatrixWorld(true);
  const restQ = new Map<string, THREE.Quaternion>();
  const align = new Map<string, THREE.Quaternion>();
  const pos = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
  for (const [id, bone] of bones) {
    restQ.set(id, bone.getWorldQuaternion(new THREE.Quaternion()));
    // limbs: first rotate our rest direction onto the source rest direction (A vs T pose)
    const m = id.match(/^(\w+)\.([LR])$/);
    const child = m && CHILD[m[1]] ? bones.get(`${CHILD[m[1]]}.${m[2]}`) : undefined;
    const joint = joints.find((j) => j.id === id);
    if (child && joint) align.set(id, new THREE.Quaternion().setFromUnitVectors(restDirection(joint), pos(child).sub(pos(bone)).normalize()));
  }
  // BVH files often have no rest pose offset for the hips, so measure leg length for scale
  const legLength = (s: string) => {
    const a = bones.get(`thigh.${s}`), b = bones.get(`shin.${s}`), c = bones.get(`foot.${s}`);
    return a && b && c ? pos(a).distanceTo(pos(b)) + pos(b).distanceTo(pos(c)) : 0;
  };
  const jp = (id: string) => new THREE.Vector3(...joints.find((j) => j.id === id)!.pos);
  const scale = legLength('L') ? (jp('thigh.L').distanceTo(jp('shin.L')) + jp('shin.L').distanceTo(jp('foot.L'))) / legLength('L') : 1;

  const mixer = new THREE.AnimationMixer(source);
  mixer.clipAction(clip).play();
  const count = Math.min(Math.round(clip.duration * FPS), FPS * 120);
  const frames: Frame[] = [];
  let first: THREE.Vector3 | null = null;
  for (let i = 0; i <= count; i++) {
    mixer.setTime(Math.min(i / FPS, clip.duration - 1e-4));
    source.updateMatrixWorld(true);
    const map = new Map<string, THREE.Quaternion>();
    for (const [id, bone] of bones) {
      const q = bone.getWorldQuaternion(new THREE.Quaternion()).multiply(restQ.get(id)!.clone().invert());
      map.set(id, q.multiply(align.get(id) ?? new THREE.Quaternion()));
    }
    const p = pos(srcHips).multiplyScalar(scale);
    first ??= p.clone();
    const offset = p.sub(first);
    offset.y += first.y - jp('hips').y;
    frames.push({ rot: map, offset });
  }
  return bake(name, joints, frames);
}

export async function loadAnimation(file: File): Promise<{ source: THREE.Object3D; clip: THREE.AnimationClip }> {
  if (/\.bvh$/i.test(file.name)) {
    const bvh = new BVHLoader().parse(await file.text());
    const root = new THREE.Group();
    root.add(bvh.skeleton.bones[0]);
    return { source: root, clip: bvh.clip };
  }
  if (/\.fbx$/i.test(file.name)) {
    const root = new FBXLoader().parse(await file.arrayBuffer(), '');
    const clip = [...root.animations].sort((a, b) => b.duration - a.duration)[0];
    if (!clip) throw new Error('That FBX file has no animation.');
    return { source: root, clip };
  }
  throw new Error('Choose a BVH or FBX animation file.');
}
