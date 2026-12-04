import * as THREE from 'three';
import type { FingerCurls, FingerId, HandFingerInfo } from '../types/baker';

/**
 * 2 Dec: finger posing for the hand that holds a prop ("change the finger bones on baked objects").
 *
 * Each finger joint gets a hinge axis worked out from the rig's bind pose:
 *   palm normal  N = fingers-direction x across-the-knuckles, flipped so it points to the thumb / palm side
 *   joint axis   k = (joint -> next joint) x N, so a positive turn about k swings the finger towards the palm
 * The axis is stored in the bone's own frame, and the curl is a rotation post-multiplied onto whatever the bone
 * already has (bind pose or the animation frame), so it rides on top of every clip and is baked the same way into
 * the exported rest pose and every rotation keyframe.
 */

export const FINGER_IDS: FingerId[] = ['thumb', 'index', 'middle', 'ring', 'pinky'];

export const FINGER_LABELS: Record<FingerId, string> = {
  thumb: 'Thumb',
  index: 'Index',
  middle: 'Middle',
  ring: 'Ring',
  pinky: 'Pinky',
};

export const OPEN_CURLS: FingerCurls = { thumb: 0, index: 0, middle: 0, ring: 0, pinky: 0 };

export const FINGER_PRESETS: { id: string; label: string; curls: FingerCurls }[] = [
  { id: 'open', label: 'Open', curls: OPEN_CURLS },
  { id: 'relaxed', label: 'Relaxed', curls: { thumb: 0.15, index: 0.2, middle: 0.25, ring: 0.3, pinky: 0.35 } },
  { id: 'grip', label: 'Grip', curls: { thumb: 0.6, index: 0.7, middle: 0.75, ring: 0.8, pinky: 0.85 } },
  { id: 'fist', label: 'Fist', curls: { thumb: 0.85, index: 1, middle: 1, ring: 1, pinky: 1 } },
];

/** Full-curl angle (degrees) per joint, knuckle first. */
const JOINT_ANGLES: Record<FingerId, number[]> = {
  thumb: [20, 35, 45],
  index: [75, 95, 65],
  middle: [75, 95, 65],
  ring: [75, 95, 65],
  pinky: [75, 95, 65],
};

export interface FingerJoint {
  boneName: string;
  finger: FingerId;
  joint: number;
  /** Hinge axis in the bone's own local frame (unit). */
  axis: THREE.Vector3;
}

export interface HandFingerRig {
  handUuid: string;
  handName: string;
  joints: FingerJoint[];
  counts: Record<FingerId, number>;
}

/** Which finger a bone name belongs to, or null. Handles Mixamo, Unity/VRM, Unreal, Rigify, Biped and Meshy names. */
export function classifyFingerBone(rawName: string): FingerId | null {
  const n = rawName.toLowerCase();
  if (/(_end$|\.end$|end$|nub|_tip|tip$|ik|ctrl|target|pole|weapon|socket|palmprop)/.test(n)) return null;
  // 3ds Max Biped: "Bip01 R Finger0" = thumb, Finger1 = index ... Finger01 = thumb joint 2
  const biped = n.match(/finger[\s_.]?(\d)/);
  if (biped && !/(thumb|index|middle|ring|pinky|little)/.test(n)) {
    return (['thumb', 'index', 'middle', 'ring', 'pinky'] as const)[Number(biped[1])] ?? null;
  }
  if (/thumb|daumen|pollex/.test(n)) return 'thumb';
  if (/metacarpal|palm/.test(n)) return null;
  if (/index|pointer|forefinger/.test(n)) return 'index';
  if (/middle/.test(n) || /(^|[^a-z])mid([^a-z]|$)/.test(n)) return 'middle';
  if (/pinky|pinkie|little|small|(^|[^a-z])lil/.test(n)) return 'pinky';
  if (/ring/.test(n)) return 'ring';
  return null;
}

function collectFingerChains(hand: THREE.Object3D): Record<FingerId, THREE.Object3D[]> {
  const chains: Record<FingerId, THREE.Object3D[]> = { thumb: [], index: [], middle: [], ring: [], pinky: [] };
  const depthSeen: Record<FingerId, Set<number>> = {
    thumb: new Set(), index: new Set(), middle: new Set(), ring: new Set(), pinky: new Set(),
  };
  const anyBones = (() => {
    let found = false;
    hand.traverse((o) => { if (o !== hand && (o as THREE.Bone).isBone) found = true; });
    return found;
  })();
  const walk = (node: THREE.Object3D, depth: number) => {
    for (const child of node.children) {
      if (child.name.startsWith('PalmProp_') || child.name.startsWith('Socket_')) continue;
      if ((child as THREE.Mesh).isMesh) continue;
      if (anyBones && !(child as THREE.Bone).isBone) continue;
      const finger = classifyFingerBone(child.name);
      if (finger && !depthSeen[finger].has(depth) && chains[finger].length < 3) {
        depthSeen[finger].add(depth);
        chains[finger].push(child);
      }
      walk(child, depth + 1);
    }
  };
  walk(hand, 0);
  return chains;
}

/** Temporarily puts every skeleton under `root` in its bind pose, runs fn, then restores the exact live pose. */
function withBindPose<T>(root: THREE.Object3D, fn: () => T): T {
  const snaps: Array<[THREE.Object3D, THREE.Vector3, THREE.Quaternion, THREE.Vector3]> = [];
  const skeletons = new Set<THREE.Skeleton>();
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) snaps.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]);
    if ((o as THREE.SkinnedMesh).isSkinnedMesh && (o as THREE.SkinnedMesh).skeleton) {
      skeletons.add((o as THREE.SkinnedMesh).skeleton);
    }
  });
  try {
    skeletons.forEach((s) => s.pose());
    root.updateMatrixWorld(true);
    return fn();
  } finally {
    for (const [o, p, q, s] of snaps) {
      o.position.copy(p);
      o.quaternion.copy(q);
      o.scale.copy(s);
    }
    root.updateMatrixWorld(true);
  }
}

const _wp = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());

function chainTip(chain: THREE.Object3D[]): THREE.Vector3 {
  const last = chain[chain.length - 1];
  const kid = last.children.find((c) => (c as THREE.Bone).isBone) ?? last.children[0];
  return kid ? _wp(kid) : _wp(last);
}

/**
 * Finds the finger chains under `hand` (or under its parent when the socket sits on a palm / prop bone beside the
 * fingers) and works out each joint's curl axis. Returns null when the hand has no recognisable finger bones.
 */
export function detectHandFingerRig(root: THREE.Object3D, hand: THREE.Object3D): HandFingerRig | null {
  let host: THREE.Object3D | null = hand;
  let chains = collectFingerChains(hand);
  const total = (c: Record<FingerId, THREE.Object3D[]>) => FINGER_IDS.reduce((n, f) => n + c[f].length, 0);
  // The socket can sit on a palm / metacarpal / prop bone beside the other fingers: look one or two levels up
  // (never past the arm, so the other hand's fingers are not picked up) and keep the level that finds the most.
  let probe: THREE.Object3D | null = hand;
  for (let up = 0; up < 2; up++) {
    const parent: THREE.Object3D | null = probe?.parent ?? null;
    if (!parent || parent === root || /spine|chest|neck|clavicle|shoulder|hips|pelvis|armature|root/i.test(parent.name)) break;
    probe = parent;
    const c = collectFingerChains(parent);
    if (total(c) > total(chains)) {
      host = parent;
      chains = c;
    }
  }
  if (!host || total(chains) === 0) return null;
  const handBone = host;

  return withBindPose(root, () => {
    const h = _wp(handBone);
    const longFingers = (['index', 'middle', 'ring', 'pinky'] as const).filter((f) => chains[f].length > 0);
    const bases = longFingers.map((f) => _wp(chains[f][0]));

    // Fingers direction F (wrist -> knuckles)
    const F = new THREE.Vector3();
    if (bases.length) {
      bases.forEach((b) => F.add(b));
      F.multiplyScalar(1 / bases.length).sub(h);
    } else if (chains.thumb.length) {
      F.copy(chainTip(chains.thumb)).sub(h);
    }
    if (F.lengthSq() < 1e-12) F.set(0, 1, 0);
    F.normalize();

    // Across the knuckles A (pinky side -> index side), or thumb side when there is only one long finger
    const A = new THREE.Vector3();
    const first = longFingers[0];
    const last = longFingers[longFingers.length - 1];
    if (first && last && first !== last) {
      A.copy(_wp(chains[first][0])).sub(_wp(chains[last][0]));
    } else if (chains.thumb.length) {
      A.copy(_wp(chains.thumb[0])).sub(h);
    }
    A.addScaledVector(F, -A.dot(F));
    if (A.lengthSq() < 1e-12) A.set(1, 0, 0).addScaledVector(F, -F.x);
    A.normalize();

    // Palm normal: perpendicular to both; point it to the side the thumb and any resting finger bend sit on
    const N = new THREE.Vector3().crossVectors(F, A).normalize();
    let side = 0;
    if (chains.thumb.length) {
      const thumbBase = _wp(chains.thumb[0]);
      const tip = chainTip(chains.thumb);
      side += tip.clone().sub(h).normalize().dot(N);
      side += tip.clone().sub(thumbBase).normalize().dot(N);
    }
    for (const f of longFingers) {
      const base = _wp(chains[f][0]);
      const tip = chainTip(chains[f]);
      side += 0.5 * tip.sub(base).normalize().dot(N);
    }
    if (side < 0) N.negate();

    // The thumb closes across the palm towards the little finger as well as towards the palm
    const thumbTarget = N.clone().multiplyScalar(0.75).addScaledVector(A, -0.66).normalize();

    const joints: FingerJoint[] = [];
    const counts: Record<FingerId, number> = { thumb: 0, index: 0, middle: 0, ring: 0, pinky: 0 };
    const q = new THREE.Quaternion();
    for (const f of FINGER_IDS) {
      const chain = chains[f];
      counts[f] = chain.length;
      chain.forEach((bone, j) => {
        const p0 = _wp(bone);
        const next = chain[j + 1] ? _wp(chain[j + 1]) : chainTip(chain);
        let d = next.sub(p0);
        if (d.lengthSq() < 1e-12 && j > 0) d = p0.clone().sub(_wp(chain[j - 1]));
        if (d.lengthSq() < 1e-12) d = F.clone();
        d.normalize();
        const target = f === 'thumb' ? thumbTarget : N;
        const k = new THREE.Vector3().crossVectors(d, target);
        if (k.lengthSq() < 1e-8) k.copy(A);
        k.normalize();
        bone.getWorldQuaternion(q);
        k.applyQuaternion(q.invert()).normalize();
        joints.push({ boneName: bone.name, finger: f, joint: j, axis: k });
      });
    }
    return { handUuid: hand.uuid, handName: handBone.name, joints, counts };
  });
}

export function jointOffset(joint: FingerJoint, curls: FingerCurls | undefined, out: THREE.Quaternion): THREE.Quaternion {
  const c = curls ? curls[joint.finger] ?? 0 : 0;
  const deg = (JOINT_ANGLES[joint.finger][joint.joint] ?? JOINT_ANGLES[joint.finger][2]) * c;
  return out.setFromAxisAngle(joint.axis, THREE.MathUtils.degToRad(deg));
}

export function toHandInfo(rig: HandFingerRig, side: HandFingerInfo['side']): HandFingerInfo {
  return { handUuid: rig.handUuid, handName: rig.handName, side, counts: { ...rig.counts } };
}

interface BoneState {
  base: THREE.Quaternion;
  applied: THREE.Quaternion;
}

/**
 * Keeps the curl offsets on the bones of whichever root is in the viewport. Bones are looked up by name, so the same
 * rigs drive both the live-edit character and the temp-baked GLB (which already carries the curls it was baked with,
 * so only the difference is applied there).
 */
export class FingerPoser {
  rigs = new Map<string, HandFingerRig>();
  curls = new Map<string, FingerCurls>();
  /** Curls that are already inside the temp-baked GLB currently on screen. */
  bakedCurls = new Map<string, FingerCurls>();
  private state = new WeakMap<THREE.Object3D, BoneState>();
  private names = new WeakMap<THREE.Object3D, Map<string, THREE.Object3D>>();
  private _q = new THREE.Quaternion();
  private _q2 = new THREE.Quaternion();

  get active(): boolean {
    return this.rigs.size > 0;
  }

  private boneByName(root: THREE.Object3D, name: string): THREE.Object3D | undefined {
    let map = this.names.get(root);
    if (!map) {
      map = new Map();
      const m = map;
      root.traverse((o) => {
        if (o.name && !m.has(o.name)) m.set(o.name, o);
      });
      this.names.set(root, map);
    }
    return map.get(name);
  }

  private forEachJoint(root: THREE.Object3D, fn: (bone: THREE.Object3D, joint: FingerJoint, handUuid: string) => void) {
    for (const [handUuid, rig] of this.rigs) {
      for (const joint of rig.joints) {
        const bone = this.boneByName(root, joint.boneName);
        if (bone) fn(bone, joint, handUuid);
      }
    }
  }

  /** Takes the curl back off (bones return to what the animation / bind pose gave them). */
  unapply(root: THREE.Object3D): void {
    this.forEachJoint(root, (bone) => {
      const st = this.state.get(bone);
      if (st && bone.quaternion.equals(st.applied)) bone.quaternion.copy(st.base);
    });
  }

  /** Puts the curl on top of the bones' current rotation. `baked` = root already contains `bakedCurls`. */
  apply(root: THREE.Object3D, baked: boolean): void {
    this.forEachJoint(root, (bone, joint, handUuid) => {
      let st = this.state.get(bone);
      if (!st) {
        st = { base: bone.quaternion.clone(), applied: new THREE.Quaternion() };
        this.state.set(bone, st);
      } else if (!bone.quaternion.equals(st.applied)) {
        st.base.copy(bone.quaternion);
      }
      const offset = jointOffset(joint, this.curls.get(handUuid), this._q);
      if (baked) {
        const already = jointOffset(joint, this.bakedCurls.get(handUuid), this._q2).invert();
        offset.premultiply(already);
      }
      bone.quaternion.copy(st.base).multiply(offset);
      st.applied.copy(bone.quaternion);
    });
  }

  /** Offsets to bake into an export of `root` (after `unapply`). */
  exportOffsets(root: THREE.Object3D): Array<{ bone: THREE.Object3D; offset: THREE.Quaternion }> {
    const out: Array<{ bone: THREE.Object3D; offset: THREE.Quaternion }> = [];
    this.forEachJoint(root, (bone, joint, handUuid) => {
      const offset = jointOffset(joint, this.curls.get(handUuid), new THREE.Quaternion());
      if (Math.abs(offset.w) < 0.999999) out.push({ bone, offset });
    });
    return out;
  }

  snapshotCurls(): Map<string, FingerCurls> {
    const m = new Map<string, FingerCurls>();
    this.curls.forEach((c, k) => m.set(k, { ...c }));
    return m;
  }

  reset(): void {
    this.rigs.clear();
    this.curls.clear();
    this.bakedCurls.clear();
  }
}
