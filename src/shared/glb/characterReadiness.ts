import * as THREE from 'three';

// Shared copy for the main site (Asset Arranger). The AI Game-Ready Optimiser has its own copy at
// ai-game-ready-optimiser/src/shared/glb/characterReadiness.ts (a separate app with its own three.js): keep them in step.

/**
 * Character readiness (user, 23 Dec 2026: "it isn't game ready if it isn't in a T-pose or rigged for animation").
 *
 * assessCharacterReadiness() answers, for the loaded model:
 *   - is it a character (humanoid) or a prop?
 *   - is it rigged, and is the rig a humanoid we can read (arms, legs)?
 *   - what pose is it bound in: T-pose, A-pose, arms down, or something else?
 *   - does it face forward (+Z, the glTF convention), stand on the ground, and have a real-world height?
 *
 * repose() is the free fix for a rigged character in the wrong pose: it turns the arms (and, if asked, the legs) to a
 * T-pose or A-pose, bakes the mesh in that shape and re-binds the skin there, so the new pose is the rest pose that
 * retargeting tools and engines read. The clips the model already has keep working.
 *
 * Unrigged models are read from the mesh alone (two legs at the bottom, how far and at what angle the arms stick out),
 * which is what an auto-rigger needs to know: arms away from the body rig well, arms down or folded don't.
 */

export type PoseKind = 'T' | 'A' | 'arms-down' | 'other' | 'unknown';
export type ModelKind = 'character' | 'prop';
export type CheckState = 'ok' | 'warn' | 'bad';

export interface ReadinessCheck {
  id: 'kind' | 'rig' | 'pose' | 'facing' | 'ground' | 'height';
  label: string;
  value: string;
  state: CheckState;
  hint?: string;
}

export interface ArmReading {
  side: 'left' | 'right';
  /** degrees above (+) or below (-) horizontal, shoulder to wrist */
  elevation: number;
  /** degrees the elbow is bent (0 = straight) */
  elbowBend: number;
  /** false when the arm points forwards or across the body rather than out to the side */
  outward: boolean;
}

export interface CharacterReadiness {
  kind: ModelKind;
  /** how the kind was decided, so the UI can offer "it's a character" when we guessed prop */
  kindSource: 'rig' | 'shape' | 'override';
  rigged: boolean;
  humanoidRig: boolean;
  pose: PoseKind;
  arms: ArmReading[];
  /** for unrigged meshes: arm-span / height, how far the arms reach out */
  spanRatio: number | null;
  /** for unrigged meshes: the arms' angle read from the outline (degrees, - is below horizontal) */
  shapeArmAngle: number | null;
  legsApart: boolean | null;
  facing: '+Z' | '-Z' | '+X' | '-X' | 'unknown';
  heightM: number;
  groundOffsetM: number;
  centredOffsetM: number;
  /** what to do next */
  route: 'ready' | 'repose' | 'auto-rig' | 'auto-rig-risky' | 'regenerate' | 'prop';
  verdict: string;
  checks: ReadinessCheck[];
  gameReady: boolean;
}

// ───────────────────────────── bone finding ─────────────────────────────

type Role =
  | 'hips'
  | 'head'
  | 'upperArm'
  | 'lowerArm'
  | 'hand'
  | 'upperLeg'
  | 'lowerLeg'
  | 'foot';

const ROLE_CORES: Record<Role, string[]> = {
  hips: ['hips', 'hip', 'pelvis', 'root'],
  head: ['head'],
  upperArm: ['upperarm', 'arm', 'uparm', 'armupper'],
  lowerArm: ['forearm', 'lowerarm', 'loarm', 'elbow', 'armlower'],
  hand: ['hand', 'wrist'],
  upperLeg: ['upleg', 'upperleg', 'thigh', 'legupper'],
  lowerLeg: ['leg', 'lowerleg', 'calf', 'shin', 'knee', 'leglower'],
  foot: ['foot', 'ankle'],
};
const SIDED: Role[] = ['upperArm', 'lowerArm', 'hand', 'upperLeg', 'lowerLeg', 'foot'];
const HELPER = /twist|roll|ik|ctrl|control|pole|target|mch|helper|nub|end$|_end|share|correct|adjust|bend/i;
const PREFIXES = ['mixamorig', 'ccbase', 'jbip', 'bip', 'def', 'org', 'jnt', 'bone', 'b'];

function sideOf(name: string): 'L' | 'R' | null {
  if (/left/i.test(name)) return 'L';
  if (/right/i.test(name)) return 'R';
  if (/(^|[^a-z])l([^a-z]|$)/i.test(name)) return 'L';
  if (/(^|[^a-z])r([^a-z]|$)/i.test(name)) return 'R';
  return null;
}

function coreOf(name: string): string {
  let n = name.toLowerCase().replace(/^.*[:|]/, '');
  n = n.replace(/left|right/g, ' ').replace(/(^|[^a-z])[lr](?=[^a-z]|$)/g, '$1 ');
  let letters = n.replace(/[^a-z]/g, '');
  for (const p of PREFIXES) {
    if (letters.startsWith(p) && letters.length > p.length + 2) {
      letters = letters.slice(p.length);
      break;
    }
  }
  return letters;
}

export interface HumanoidBones {
  hips?: THREE.Bone;
  head?: THREE.Bone;
  left: Partial<Record<Role, THREE.Bone>>;
  right: Partial<Record<Role, THREE.Bone>>;
}

export function findHumanoidBones(bones: THREE.Bone[]): HumanoidBones {
  const found: HumanoidBones = { left: {}, right: {} };
  for (const bone of bones) {
    const raw = bone.name || '';
    if (!raw || HELPER.test(raw)) continue;
    const core = coreOf(raw);
    const side = sideOf(raw);
    for (const role of Object.keys(ROLE_CORES) as Role[]) {
      if (!ROLE_CORES[role].includes(core)) continue;
      if (SIDED.includes(role)) {
        if (!side) continue;
        const slot = side === 'L' ? found.left : found.right;
        if (!slot[role]) slot[role] = bone; // first in parent-first order wins (skips .001 twist copies)
      } else if (role === 'hips' && !found.hips) found.hips = bone;
      else if (role === 'head' && !found.head) found.head = bone;
    }
  }
  return found;
}

// ───────────────────────────── scene helpers ─────────────────────────────

function skinnedMeshes(root: THREE.Object3D): THREE.SkinnedMesh[] {
  const out: THREE.SkinnedMesh[] = [];
  root.traverse((o) => {
    const s = o as THREE.SkinnedMesh;
    if (s.isSkinnedMesh && s.skeleton) out.push(s);
  });
  return out;
}

function allBones(root: THREE.Object3D): THREE.Bone[] {
  const out: THREE.Bone[] = [];
  const seen = new Set<THREE.Bone>();
  root.traverse((o) => {
    const b = o as THREE.Bone;
    if (b.isBone && !seen.has(b)) {
      seen.add(b);
      out.push(b);
    }
  });
  for (const m of skinnedMeshes(root)) {
    for (const b of m.skeleton.bones) {
      if (b && !seen.has(b)) {
        seen.add(b);
        out.push(b);
      }
    }
  }
  return out;
}

/**
 * The world matrix each bone had when the skin was bound (from the inverse bind matrices), mapped into the scene's
 * current world. This is the shape the mesh is actually in, whatever pose the bones were left in.
 */
function bindWorldMatrices(root: THREE.Object3D): Map<THREE.Bone, THREE.Matrix4> {
  root.updateMatrixWorld(true);
  const out = new Map<THREE.Bone, THREE.Matrix4>();
  for (const mesh of skinnedMeshes(root)) {
    // Three skins as boneWorld · boneInverse · bindMatrix · v, so the bind pose is inverse(boneInverse) in the frame
    // the skin was bound in. Anything above the skeleton may have moved since (the loader grounds and scales the
    // model), so map that frame into today's world through the skeleton's root bone, which keeps its place.
    const set = new Set(mesh.skeleton.bones);
    const depthOf = (o: THREE.Object3D) => {
      let d = 0;
      for (let p = o.parent; p; p = p.parent) d += 1;
      return d;
    };
    let rootIdx = -1;
    mesh.skeleton.bones.forEach((b, i) => {
      if (!b || set.has(b.parent as THREE.Bone)) return;
      if (rootIdx < 0 || depthOf(b) < depthOf(mesh.skeleton.bones[rootIdx])) rootIdx = i;
    });
    if (rootIdx < 0) continue;
    const toWorld = mesh.skeleton.bones[rootIdx].matrixWorld.clone().multiply(mesh.skeleton.boneInverses[rootIdx]);
    mesh.skeleton.bones.forEach((bone, i) => {
      if (!bone || out.has(bone)) return;
      const inv = mesh.skeleton.boneInverses[i];
      if (!inv) return;
      out.set(bone, toWorld.clone().multiply(inv.clone().invert()));
    });
  }
  return out;
}

function posOf(m: THREE.Matrix4 | undefined, bone: THREE.Bone | undefined): THREE.Vector3 | null {
  if (m) return new THREE.Vector3().setFromMatrixPosition(m);
  if (bone) return bone.getWorldPosition(new THREE.Vector3());
  return null;
}

const UP = new THREE.Vector3(0, 1, 0);
const deg = (r: number) => (r * 180) / Math.PI;

function horizontal(v: THREE.Vector3): THREE.Vector3 {
  return new THREE.Vector3(v.x, 0, v.z);
}

function classifyArm(elevation: number, outward: boolean): PoseKind {
  if (!outward) return elevation <= -62 ? 'arms-down' : 'other';
  if (elevation > 20) return 'other';
  if (elevation >= -15) return 'T';
  if (elevation > -62) return 'A';
  return 'arms-down';
}

function combinePose(a: PoseKind, b: PoseKind): PoseKind {
  if (a === b) return a;
  if (a === 'unknown') return b;
  if (b === 'unknown') return a;
  return 'other';
}

function facingFrom(forward: THREE.Vector3): CharacterReadiness['facing'] {
  const f = horizontal(forward);
  if (f.lengthSq() < 1e-8) return 'unknown';
  f.normalize();
  if (Math.abs(f.z) >= Math.abs(f.x)) return f.z > 0 ? '+Z' : '-Z';
  return f.x > 0 ? '+X' : '-X';
}

// ───────────────────────────── mesh-only reading (unrigged) ─────────────────────────────

interface ShapeReading {
  humanoid: boolean;
  legsApart: boolean;
  spanRatio: number;
  pose: PoseKind;
  armAngle: number | null;
}

function sampleWorldVertices(root: THREE.Object3D, maxPoints = 60000): THREE.Vector3[] {
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  let total = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry?.attributes?.position && m.visible !== false) {
      meshes.push(m);
      total += m.geometry.attributes.position.count;
    }
  });
  if (!total) return [];
  // world positions of every vertex, then points spread over the triangles by area: vertices alone bunch up
  // on detailed parts and leave false gaps on big flat ones
  const tris: { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; area: number }[] = [];
  let totalArea = 0;
  const v = new THREE.Vector3();
  for (const m of meshes) {
    const pos = m.geometry.attributes.position as THREE.BufferAttribute;
    const skinned = (m as THREE.SkinnedMesh).isSkinnedMesh ? (m as THREE.SkinnedMesh) : null;
    const world: THREE.Vector3[] = new Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (skinned) skinned.applyBoneTransform(i, v);
      world[i] = v.clone().applyMatrix4(m.matrixWorld);
    }
    const index = m.geometry.index;
    const n = index ? index.count : pos.count;
    for (let t = 0; t + 2 < n; t += 3) {
      const ia = index ? index.getX(t) : t;
      const ib = index ? index.getX(t + 1) : t + 1;
      const ic = index ? index.getX(t + 2) : t + 2;
      const a = world[ia];
      const b = world[ib];
      const c = world[ic];
      if (!a || !b || !c) continue;
      const area = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).length() / 2;
      if (area > 0) {
        tris.push({ a, b, c, area });
        totalArea += area;
      }
    }
  }
  if (!tris.length || totalArea <= 0) return [];
  let seed = 1234567;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const pts: THREE.Vector3[] = [];
  let carry = 0;
  for (const t of tris) {
    carry += (t.area / totalArea) * maxPoints;
    while (carry >= 1) {
      carry -= 1;
      let r1 = rand();
      let r2 = rand();
      if (r1 + r2 > 1) {
        r1 = 1 - r1;
        r2 = 1 - r2;
      }
      pts.push(
        t.a
          .clone()
          .addScaledVector(new THREE.Vector3().subVectors(t.b, t.a), r1)
          .addScaledVector(new THREE.Vector3().subVectors(t.c, t.a), r2),
      );
    }
  }
  return pts;
}

function readShape(root: THREE.Object3D): ShapeReading {
  const pts = sampleWorldVertices(root, 40000);
  const none: ShapeReading = { humanoid: false, legsApart: false, spanRatio: 0, pose: 'unknown', armAngle: null };
  if (pts.length < 50) return none;
  const box = new THREE.Box3().setFromPoints(pts);
  const size = box.getSize(new THREE.Vector3());
  const H = size.y;
  if (H <= 0) return none;
  const y0 = box.min.y;
  const centre = box.getCenter(new THREE.Vector3());

  // side to side is the wider horizontal axis over the upper body
  const ext = (k: 'x' | 'z', test: (p: THREE.Vector3) => boolean) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of pts) {
      if (!test(p)) continue;
      lo = Math.min(lo, p[k]);
      hi = Math.max(hi, p[k]);
    }
    return hi > lo ? hi - lo : 0;
  };
  const upperTest = (p: THREE.Vector3) => p.y > y0 + 0.3 * H;
  const lat: 'x' | 'z' = ext('x', upperTest) >= ext('z', upperTest) ? 'x' : 'z';
  const dep: 'x' | 'z' = lat === 'x' ? 'z' : 'x';

  // two legs: slicing across the bottom fifth leaves a clear gap in the middle
  const low = pts.filter((p) => p.y > y0 + 0.04 * H && p.y < y0 + 0.2 * H);
  let legsApart = false;
  if (low.length > 40) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of low) {
      lo = Math.min(lo, p[lat]);
      hi = Math.max(hi, p[lat]);
    }
    const NB = 40;
    const bins = new Array(NB).fill(0);
    for (const p of low) bins[Math.min(NB - 1, Math.floor(((p[lat] - lo) / Math.max(hi - lo, 1e-6)) * NB))] += 1;
    const peak = Math.max(...bins);
    for (let i = Math.floor(NB * 0.3); i <= Math.ceil(NB * 0.7); i++) {
      if (bins[i] <= peak * 0.03) {
        const leftSide = bins.slice(0, i).some((b) => b > peak * 0.25);
        const rightSide = bins.slice(i + 1).some((b) => b > peak * 0.25);
        if (leftSide && rightSide) {
          legsApart = true;
          break;
        }
      }
    }
  }
  const upright = H >= size[dep] * 1.4;
  const humanoid = legsApart && upright;

  // the outline seen from the front: how far each side reaches, slice by slice up the body
  const S = 50;
  const dy = H / S;
  const reachL = new Array(S).fill(0);
  const reachR = new Array(S).fill(0);
  const c = centre[lat];
  for (const p of pts) {
    const k = Math.min(S - 1, Math.floor((p.y - y0) / dy));
    const d = p[lat] - c;
    if (d > reachL[k]) reachL[k] = d;
    if (-d > reachR[k]) reachR[k] = -d;
  }
  const yOf = (k: number) => y0 + (k + 0.5) * dy;
  const ks = (a: number, b: number) => {
    const out: number[] = [];
    for (let k = Math.floor(a * S); k < Math.min(S, Math.ceil(b * S)); k++) out.push(k);
    return out;
  };
  const median = (arr: number[]) => {
    const s2 = [...arr].sort((a, b) => a - b);
    return s2.length ? s2[Math.floor(s2.length / 2)] : 0;
  };
  // the hips' half-width stands in for the body's: arms out reach well past it
  const hipK = ks(0.08, 0.3);
  const body = median(hipK.map((k) => (reachL[k] + reachR[k]) / 2));

  const armK = ks(0.2, 0.9);
  const readSide = (reach: number[]) => {
    let kh = armK[0];
    for (const k of armK) if (reach[k] > reach[kh]) kh = k;
    const wh = reach[kh];
    if (wh < body * 1.35 + 0.04 * H) return { out: false, angle: -90, reach: wh };
    // follow the arm up and in from the hand until the outline pulls back in: that is where it meets the shoulder
    const limit = Math.min(S - 1, kh + Math.ceil(0.5 * S));
    const cut = body + 0.35 * (wh - body);
    let ks2 = -1;
    for (let k = kh + 1; k <= limit; k++) {
      if (reach[k] <= cut) {
        ks2 = k;
        break;
      }
    }
    if (ks2 < 0) return { out: true, angle: -75, reach: wh };
    const dx = Math.max(wh - reach[ks2], 1e-6);
    // the last slice still on the arm, not the first one past it: arm thickness otherwise tips T-poses downwards
    const angle = deg(Math.atan2(yOf(kh) - yOf(Math.max(kh, ks2 - 1)), dx));
    return { out: true, angle, reach: wh };
  };
  const L = readSide(reachL);
  const R = readSide(reachR);
  const spanRatio = (L.reach + R.reach) / H;
  let pose: PoseKind;
  let armAngle: number | null = null;
  if (!L.out && !R.out) {
    pose = humanoid ? 'arms-down' : 'unknown';
  } else {
    armAngle = (L.angle + R.angle) / 2;
    pose = combinePose(classifyArm(L.angle, L.out), classifyArm(R.angle, R.out));
    if (!L.out || !R.out) pose = 'other';
  }
  return { humanoid, legsApart, spanRatio, pose, armAngle };
}

// ───────────────────────────── the assessment ─────────────────────────────

export function assessCharacterReadiness(
  scene: THREE.Group,
  options: { forceCharacter?: boolean; isRigged?: boolean } = {},
): CharacterReadiness {
  scene.updateMatrixWorld(true);
  const meshes = skinnedMeshes(scene);
  const bones = allBones(scene);
  const rigged = meshes.length > 0 && bones.length > 0;
  const hb = findHumanoidBones(bones);
  const humanoidRig = Boolean(
    hb.left.upperArm && hb.left.hand && hb.right.upperArm && hb.right.hand && (hb.left.upperLeg || hb.right.upperLeg),
  );

  const box = new THREE.Box3().setFromObject(scene, true);
  const size = box.isEmpty() ? new THREE.Vector3() : box.getSize(new THREE.Vector3());
  const centre = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
  const heightM = size.y;
  const groundOffsetM = box.isEmpty() ? 0 : box.min.y;
  const centredOffsetM = Math.hypot(centre.x, centre.z);

  let kind: ModelKind = 'prop';
  let kindSource: CharacterReadiness['kindSource'] = 'shape';
  let pose: PoseKind = 'unknown';
  const arms: ArmReading[] = [];
  let facing: CharacterReadiness['facing'] = 'unknown';
  let spanRatio: number | null = null;
  let legsApart: boolean | null = null;
  let shapeArmAngle: number | null = null;

  if (rigged && humanoidRig) {
    kind = 'character';
    kindSource = 'rig';
    const bind = bindWorldMatrices(scene);
    const p = (b?: THREE.Bone) => (b ? posOf(bind.get(b), b) : null);
    const lS = p(hb.left.upperArm);
    const rS = p(hb.right.upperArm);
    const across = lS && rS ? lS.clone().sub(rS) : null; // character's right -> left
    for (const side of ['left', 'right'] as const) {
      const set = side === 'left' ? hb.left : hb.right;
      const S = p(set.upperArm);
      const E = p(set.lowerArm);
      const W = p(set.hand);
      if (!S || !W) continue;
      const dir = W.clone().sub(S);
      if (dir.lengthSq() < 1e-10) continue;
      dir.normalize();
      const elevation = deg(Math.asin(THREE.MathUtils.clamp(dir.dot(UP), -1, 1)));
      let outward = true;
      if (across) {
        const out = horizontal(across).normalize().multiplyScalar(side === 'left' ? 1 : -1);
        const h = horizontal(dir);
        // arms hanging straight down have almost no horizontal part; only judge direction when there is one
        if (h.length() > 0.35) outward = h.normalize().dot(out) > 0.5;
      }
      let elbowBend = 0;
      if (E) {
        const a = E.clone().sub(S).normalize();
        const b = W.clone().sub(E).normalize();
        elbowBend = deg(Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1)));
      }
      arms.push({ side, elevation: Math.round(elevation), elbowBend: Math.round(elbowBend), outward });
      pose = combinePose(pose, classifyArm(elevation, outward));
    }
    if (across) facing = facingFrom(across.clone().cross(UP));
  } else {
    const shape = readShape(scene);
    spanRatio = Number(shape.spanRatio.toFixed(2));
    legsApart = shape.legsApart;
    shapeArmAngle = shape.armAngle;
    if (shape.humanoid) kind = 'character';
    pose = shape.pose;
  }
  if (options.forceCharacter && kind !== 'character') {
    kind = 'character';
    kindSource = 'override';
  }

  // ── what to do next ──
  let route: CharacterReadiness['route'];
  let verdict: string;
  if (kind === 'prop') {
    route = 'prop';
    verdict = rigged
      ? 'Rigged, but not a humanoid we can read: treated as a prop. Pose checks are for characters.'
      : 'Looks like a prop (no rig, no legs): no pose or rig needed.';
  } else if (rigged && humanoidRig) {
    if (pose === 'T') {
      route = 'ready';
      verdict = 'Rigged and bound in a T-pose: ready to retarget and animate.';
    } else if (pose === 'A') {
      route = 'ready';
      verdict = 'Rigged and bound in an A-pose. Most engines take it; turn it to a T-pose if your retargeter expects one.';
    } else {
      route = 'repose';
      verdict =
        pose === 'arms-down'
          ? 'Rigged, but bound with the arms down: retargeted animations will pull the shoulders. Fix it to a T-pose (free, in your browser).'
          : 'Rigged, but not bound in a T- or A-pose. Fix it to a T-pose (free, in your browser).';
    }
  } else if (rigged) {
    route = 'auto-rig-risky';
    verdict = 'It has bones, but not a humanoid skeleton we can read. Re-rig it as a humanoid to use standard animations.';
  } else if (pose === 'T' || pose === 'A') {
    route = 'auto-rig';
    verdict = `Not rigged. Arms are out (${pose}-pose), so it can be auto-rigged.`;
  } else if (pose === 'arms-down') {
    route = 'regenerate';
    verdict =
      'Not rigged, and the arms are down by the sides. Auto-riggers fuse arms to the body in this pose: regenerate it in a T-pose for a clean rig.';
  } else {
    route = 'auto-rig-risky';
    verdict = 'Not rigged, and the pose is hard to read. Auto-rigging may work; a T-pose gives the best result.';
  }

  // ── the table ──
  const checks: ReadinessCheck[] = [];
  checks.push({
    id: 'kind',
    label: 'Type',
    value: kind === 'character' ? (kindSource === 'override' ? 'Character (you said)' : 'Character') : 'Prop',
    state: 'ok',
  });
  if (kind === 'character') {
    checks.push({
      id: 'rig',
      label: 'Rig',
      value: rigged ? (humanoidRig ? 'Humanoid rig' : 'Bones, not humanoid') : 'Not rigged',
      state: rigged && humanoidRig ? 'ok' : 'bad',
      hint: rigged && humanoidRig ? undefined : 'Needs a humanoid rig to play animations',
    });
    const poseLabel: Record<PoseKind, string> = {
      T: 'T-pose',
      A: 'A-pose',
      'arms-down': 'Arms down',
      other: 'Other pose',
      unknown: 'Unknown',
    };
    const armText = arms.length
      ? ` (arms ${arms.map((a) => `${a.elevation > 0 ? '+' : ''}${a.elevation}°`).join(' / ')})`
      : shapeArmAngle != null
        ? ` (arms about ${Math.round(shapeArmAngle)}°)`
        : '';
    checks.push({
      id: 'pose',
      label: 'Pose',
      value: poseLabel[pose] + armText,
      state: pose === 'T' ? 'ok' : pose === 'A' ? 'warn' : 'bad',
      hint: pose === 'T' ? undefined : pose === 'A' ? 'Fine for most engines; T-pose for Mixamo-style retargeting' : 'Retargeting expects a T- or A-pose',
    });
    if (rigged && humanoidRig) {
      checks.push({
        id: 'facing',
        label: 'Facing',
        value: facing === 'unknown' ? 'Unknown' : `Faces ${facing}`,
        state: facing === '+Z' ? 'ok' : facing === 'unknown' ? 'warn' : 'bad',
        hint: facing === '+Z' ? undefined : 'glTF characters face +Z; engines flip it for you on import',
      });
    }
    const realistic = heightM >= 0.3 && heightM <= 3.2;
    checks.push({
      id: 'height',
      label: 'Height',
      value: `${heightM.toFixed(2)} m`,
      state: realistic ? 'ok' : 'bad',
      hint: realistic ? undefined : 'Not a real-world height: check the units (1 unit = 1 metre)',
    });
  }
  const grounded = Math.abs(groundOffsetM) <= Math.max(0.01, heightM * 0.01) && centredOffsetM <= Math.max(0.02, heightM * 0.05);
  checks.push({
    id: 'ground',
    label: 'Origin',
    value: grounded ? 'At the feet, centred' : `Off by ${Math.max(Math.abs(groundOffsetM), centredOffsetM).toFixed(2)} m`,
    state: grounded ? 'ok' : 'warn',
    hint: grounded ? undefined : 'The model should stand on 0 with its origin between the feet',
  });

  const gameReady = route === 'prop' || (route === 'ready' && checks.every((c) => c.state !== 'bad'));

  return {
    kind,
    kindSource,
    rigged,
    humanoidRig,
    pose,
    arms,
    spanRatio,
    shapeArmAngle,
    legsApart,
    facing,
    heightM,
    groundOffsetM,
    centredOffsetM,
    route,
    verdict,
    checks,
    gameReady,
  };
}

// ───────────────────────────── the fixes ─────────────────────────────

/** Puts every bone back where it was when the skin was bound (three's Skeleton.pose() ignores non-bone parents). */
function poseToBind(root: THREE.Object3D): void {
  const bind = bindWorldMatrices(root);
  const depth = (o: THREE.Object3D) => {
    let d = 0;
    for (let p = o.parent; p; p = p.parent) d += 1;
    return d;
  };
  const ordered = [...bind.keys()].sort((a, b) => depth(a) - depth(b));
  for (const bone of ordered) {
    const target = bind.get(bone)!;
    bone.parent?.updateWorldMatrix(true, false);
    const local = bone.parent ? bone.parent.matrixWorld.clone().invert().multiply(target) : target.clone();
    local.decompose(bone.position, bone.quaternion, bone.scale);
    bone.updateMatrixWorld(true);
  }
}

/** Turns a bone in world space so the direction from its head to `tipOf` points along `target`. */
function aimBone(bone: THREE.Bone, tip: THREE.Object3D, target: THREE.Vector3): void {
  bone.updateWorldMatrix(true, true);
  const from = bone.getWorldPosition(new THREE.Vector3());
  const to = tip.getWorldPosition(new THREE.Vector3());
  const cur = to.sub(from);
  if (cur.lengthSq() < 1e-12) return;
  cur.normalize();
  const delta = new THREE.Quaternion().setFromUnitVectors(cur, target.clone().normalize());
  const world = bone.getWorldQuaternion(new THREE.Quaternion());
  const parentWorld = bone.parent ? bone.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
  bone.quaternion.copy(parentWorld.invert().multiply(delta.multiply(world)));
  bone.updateMatrixWorld(true);
}

/** Bakes each skinned mesh into the bones' current pose, then makes that pose the new bind (rest) pose. */
function bakeAndRebind(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const meshes = skinnedMeshes(root);
  const m4 = new THREE.Matrix4();
  const blended = new THREE.Matrix4();
  const n3 = new THREE.Matrix3();
  const v = new THREE.Vector3();
  const si = new THREE.Vector4();
  const sw = new THREE.Vector4();

  for (const mesh of meshes) {
    const g = mesh.geometry;
    const pos = g.attributes.position as THREE.BufferAttribute;
    const nor = g.attributes.normal as THREE.BufferAttribute | undefined;
    const skinIndex = g.attributes.skinIndex as THREE.BufferAttribute;
    const skinWeight = g.attributes.skinWeight as THREE.BufferAttribute;
    if (!pos || !skinIndex || !skinWeight) continue;
    const morphs = (g.morphAttributes.position ?? []) as THREE.BufferAttribute[];
    const morphNormals = (g.morphAttributes.normal ?? []) as THREE.BufferAttribute[];
    const newPos = new Float32Array(pos.count * 3);
    const newNor = nor ? new Float32Array(nor.count * 3) : null;
    const newMorph = morphs.map((m) => new Float32Array(m.count * 3));
    const newMorphN = morphNormals.map((m) => new Float32Array(m.count * 3));
    const bones = mesh.skeleton.bones;
    const inverses = mesh.skeleton.boneInverses;
    // skinned (mesh-local) = inverse(W) * Σ w·(boneWorld·boneInverse) * bindMatrix * v
    const pre = mesh.bindMatrix;
    const post = mesh.matrixWorld.clone().invert();

    for (let i = 0; i < pos.count; i++) {
      si.fromBufferAttribute(skinIndex, i);
      sw.fromBufferAttribute(skinWeight, i);
      const wsum = sw.x + sw.y + sw.z + sw.w || 1;
      const e = blended.elements;
      e.fill(0);
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(k) / wsum;
        if (!w) continue;
        const bi = si.getComponent(k);
        const bone = bones[bi];
        if (!bone) continue;
        m4.multiplyMatrices(bone.matrixWorld, inverses[bi]);
        for (let j = 0; j < 16; j++) e[j] += m4.elements[j] * w;
      }
      const full = m4.multiplyMatrices(post, blended).multiply(pre);
      v.fromBufferAttribute(pos, i).applyMatrix4(full);
      newPos.set([v.x, v.y, v.z], i * 3);
      n3.setFromMatrix4(full); // rotation (and uniform scale) part, for normals and morph deltas
      if (nor && newNor) {
        v.fromBufferAttribute(nor, i).applyMatrix3(n3).normalize();
        newNor.set([v.x, v.y, v.z], i * 3);
      }
      morphs.forEach((m, k) => {
        v.fromBufferAttribute(m, i);
        if (!g.morphTargetsRelative) v.applyMatrix4(full);
        else v.applyMatrix3(n3);
        newMorph[k].set([v.x, v.y, v.z], i * 3);
      });
      morphNormals.forEach((m, k) => {
        v.fromBufferAttribute(m, i).applyMatrix3(n3);
        if (!g.morphTargetsRelative) v.normalize();
        newMorphN[k].set([v.x, v.y, v.z], i * 3);
      });
    }
    g.setAttribute('position', new THREE.BufferAttribute(newPos, 3));
    if (newNor) g.setAttribute('normal', new THREE.BufferAttribute(newNor, 3));
    if (morphs.length) g.morphAttributes.position = newMorph.map((a) => new THREE.BufferAttribute(a, 3));
    if (morphNormals.length) g.morphAttributes.normal = newMorphN.map((a) => new THREE.BufferAttribute(a, 3));
    if (g.attributes.tangent && g.index && g.attributes.uv) {
      try {
        g.computeTangents();
      } catch {
        g.deleteAttribute('tangent');
      }
    } else if (g.attributes.tangent) {
      g.deleteAttribute('tangent');
    }
    g.computeBoundingBox();
    g.computeBoundingSphere();
  }
  // every mesh baked against the old binding first, then all re-bound to the pose they were baked in.
  // Skeleton.clone() (and so SkeletonUtils.clone) shares the boneInverses array with the original, and
  // calculateInverses() refills it in place: give each skeleton its own array so the original model stays intact.
  const fresh = new Set<THREE.Skeleton>();
  for (const mesh of meshes) {
    if (!fresh.has(mesh.skeleton)) {
      mesh.skeleton.boneInverses = mesh.skeleton.boneInverses.map((m) => m.clone());
      fresh.add(mesh.skeleton);
    }
  }
  for (const mesh of meshes) {
    mesh.skeleton.calculateInverses();
    mesh.bind(mesh.skeleton, mesh.matrixWorld.clone());
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
  }
}

export interface ReposeOptions {
  target: 'T' | 'A';
  straightenLegs: boolean;
}

export interface ReposeResult {
  changed: string[];
}

/**
 * Turns the character (a clone you pass in: it is changed in place) to a T- or A-pose and re-binds it there.
 * Arms go straight out to the sides (T) or 45° down (A); with straightenLegs, legs go straight down, slightly apart.
 */
export function reposeCharacter(scene: THREE.Group, opts: ReposeOptions): ReposeResult {
  const bones = allBones(scene);
  const hb = findHumanoidBones(bones);
  if (!hb.left.upperArm || !hb.right.upperArm || !hb.left.hand || !hb.right.hand) {
    throw new Error('No humanoid arms found in this rig');
  }
  poseToBind(scene);
  scene.updateMatrixWorld(true);

  const lS = hb.left.upperArm.getWorldPosition(new THREE.Vector3());
  const rS = hb.right.upperArm.getWorldPosition(new THREE.Vector3());
  const acrossH = horizontal(lS.clone().sub(rS));
  if (acrossH.lengthSq() < 1e-10) throw new Error('Could not tell left from right in this rig');
  acrossH.normalize();
  const changed: string[] = [];

  const down = new THREE.Vector3(0, -1, 0);
  for (const side of ['left', 'right'] as const) {
    const set = side === 'left' ? hb.left : hb.right;
    const out = acrossH.clone().multiplyScalar(side === 'left' ? 1 : -1);
    const aim = opts.target === 'T' ? out : out.clone().multiplyScalar(Math.SQRT1_2).add(down.clone().multiplyScalar(Math.SQRT1_2));
    const upper = set.upperArm!;
    const lower = set.lowerArm;
    const hand = set.hand!;
    if (lower) {
      aimBone(upper, lower, aim);
      aimBone(lower, hand, aim);
    } else {
      aimBone(upper, hand, aim);
    }
    changed.push(`${side} arm`);

    if (opts.straightenLegs && set.upperLeg && set.foot) {
      const legAim = down.clone().add(out.clone().multiplyScalar(Math.tan(THREE.MathUtils.degToRad(4)))).normalize();
      if (set.lowerLeg) {
        aimBone(set.upperLeg, set.lowerLeg, legAim);
        aimBone(set.lowerLeg, set.foot, legAim);
      } else {
        aimBone(set.upperLeg, set.foot, legAim);
      }
      changed.push(`${side} leg`);
    }
  }

  bakeAndRebind(scene);
  groundOnly(scene);
  return { changed };
}

/** Stands the model on y = 0 with its origin between the feet (no scaling). */
export function groundOnly(group: THREE.Object3D): void {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group, true);
  if (box.isEmpty()) return;
  const c = box.getCenter(new THREE.Vector3());
  group.position.x -= c.x;
  group.position.z -= c.z;
  group.position.y -= box.min.y;
  group.updateMatrixWorld(true);
}

/** Scales the whole model to a real-world height in metres, then re-grounds it. */
export function setHeight(group: THREE.Group, metres: number): void {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group, true);
  const h = box.getSize(new THREE.Vector3()).y;
  if (!(h > 0) || !(metres > 0)) return;
  group.scale.multiplyScalar(metres / h);
  groundOnly(group);
}

/** Turns the whole model about Y so the face points +Z. */
export function faceForward(group: THREE.Group, facing: CharacterReadiness['facing']): void {
  const turn: Record<string, number> = { '+Z': 0, '-Z': Math.PI, '+X': -Math.PI / 2, '-X': Math.PI / 2 };
  const a = turn[facing];
  if (!a) return;
  group.rotateOnWorldAxis(UP, a);
  groundOnly(group);
}

