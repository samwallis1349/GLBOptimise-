import type { Vec3, Markers } from './landmarks';

export type PresetId = 'ue5' | 'unity' | 'mixamo' | 'mobile';
export type FingerMode = 0 | 3 | 4 | 5;

export interface Joint {
  /** canonical id, stable across presets (used by animation and retargeting) */
  id: string;
  name: string;
  parent: number;
  pos: Vec3;
  /** canonical id of the joint that ends this bone's segment, or an explicit tip */
  tail: Vec3;
  /** false = no skin weights (root) */
  deform: boolean;
  /** twist bones take part of their parent's weight */
  twistOf?: string;
}

interface Preset {
  label: string;
  spine: string[];
  neck: number;
  root?: string;
  twist: boolean;
  metacarpals: boolean;
  maxFingers: FingerMode;
  name: (id: string) => string;
}

const side = (id: string) => (id.endsWith('.L') ? 'L' : id.endsWith('.R') ? 'R' : '');
const base = (id: string) => id.replace(/\.[LR]$/, '');
const FINGER = /^(thumb|index|middle|ring|pinky)([0-3])$/;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function ueName(id: string): string {
  const b = base(id), s = side(id).toLowerCase(), suf = s ? '_' + s : '';
  const f = b.match(FINGER);
  if (f) return f[2] === '0' ? `${f[1]}_metacarpal${suf}` : `${f[1]}_0${f[2]}${suf}`;
  if (b.startsWith('spine')) return `spine_0${b.slice(5)}`;
  if (b.startsWith('neck')) return `neck_0${b.slice(4)}`;
  if (b.startsWith('twist_')) return `${ueName(b.slice(6) + (s ? '.' + side(id) : '')).replace(suf, '')}_twist_01${suf}`;
  const map: Record<string, string> = {
    root: 'root', hips: 'pelvis', head: 'head', clavicle: 'clavicle', upperarm: 'upperarm', forearm: 'lowerarm',
    hand: 'hand', thigh: 'thigh', shin: 'calf', foot: 'foot', toe: 'ball',
  };
  return map[b] + suf;
}

const limbNames: Record<string, string> = {
  clavicle: 'Shoulder', upperarm: 'UpperArm', forearm: 'LowerArm', hand: 'Hand',
  thigh: 'UpperLeg', shin: 'LowerLeg', foot: 'Foot', toe: 'Toes',
};

function unityName(id: string): string {
  const b = base(id), s = side(id);
  const pre = s === 'L' ? 'Left' : s === 'R' ? 'Right' : '';
  const f = b.match(FINGER);
  if (f) {
    const finger = f[1] === 'pinky' ? 'Little' : cap(f[1]);
    return pre + finger + ['', 'Proximal', 'Intermediate', 'Distal'][+f[2]];
  }
  const map: Record<string, string> = { root: 'root', hips: 'Hips', spine1: 'Spine', spine2: 'Chest', spine3: 'UpperChest', neck1: 'Neck', head: 'Head' };
  return map[b] ?? pre + limbNames[b];
}

function mixamoName(id: string): string {
  const b = base(id), s = side(id);
  const pre = s === 'L' ? 'Left' : s === 'R' ? 'Right' : '';
  const f = b.match(FINGER);
  let n: string;
  if (f) n = `${pre}Hand${cap(f[1])}${f[2]}`;
  else {
    const map: Record<string, string> = {
      hips: 'Hips', spine1: 'Spine', spine2: 'Spine1', spine3: 'Spine2', neck1: 'Neck', head: 'Head',
      clavicle: 'Shoulder', upperarm: 'Arm', forearm: 'ForeArm', hand: 'Hand', thigh: 'UpLeg', shin: 'Leg', foot: 'Foot', toe: 'ToeBase',
    };
    n = map[b] ?? b;
    if (s) n = pre + n;
  }
  return 'mixamorig:' + n;
}

export const PRESETS: Record<PresetId, Preset> = {
  ue5: {
    label: 'Unreal Engine 5 naming', root: 'root', spine: ['spine1', 'spine2', 'spine3', 'spine4', 'spine5'],
    neck: 2, twist: true, metacarpals: true, maxFingers: 5, name: ueName,
  },
  unity: { label: 'Unity Humanoid', spine: ['spine1', 'spine2', 'spine3'], neck: 1, twist: false, metacarpals: false, maxFingers: 5, name: unityName },
  mixamo: { label: 'Mixamo compatible', spine: ['spine1', 'spine2', 'spine3'], neck: 1, twist: false, metacarpals: false, maxFingers: 5, name: mixamoName },
  mobile: {
    label: 'Mobile / low-poly', root: 'root', spine: ['spine1', 'spine2'], neck: 1, twist: false, metacarpals: false,
    maxFingers: 0, name: unityName,
  },
};

export const FINGER_NAMES = ['thumb', 'index', 'middle', 'ring', 'pinky'];
/** One marker per knuckle, from the base of the finger to its tip. Bone n runs from point n to n + 1. */
export const KNUCKLES = ['Base', 'Mid', 'End', 'Tip'];
export const fingersFor = (mode: FingerMode) => FINGER_NAMES.slice(0, mode);

const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function buildSkeleton(m: Markers, presetId: PresetId, fingers: FingerMode, overrides: Record<string, string> = {}): Joint[] {
  const p = PRESETS[presetId];
  const joints: Joint[] = [];
  const index = new Map<string, number>();
  const add = (id: string, parent: string | null, pos: Vec3, tail: Vec3, extra: Partial<Joint> = {}) => {
    index.set(id, joints.length);
    joints.push({ id, name: overrides[id] || p.name(id), parent: parent ? index.get(parent)! : -1, pos, tail, deform: true, ...extra });
  };

  if (p.root) add('root', null, [0, 0, 0], [0, 0, 0], { deform: false });
  const hips = m.pelvis, chest = m.neck;
  const spinePos = p.spine.map((id, i) => m[id] ?? lerp(hips, chest, 0.12 + (0.76 * i) / p.spine.length));
  add('hips', p.root ? 'root' : null, hips, spinePos[0]);
  p.spine.forEach((id, i) => add(id, i ? p.spine[i - 1] : 'hips', spinePos[i], spinePos[i + 1] ?? chest));
  const top = p.spine[p.spine.length - 1];
  const headBase = m.chin;
  for (let i = 0; i < p.neck; i++) {
    add(`neck${i + 1}`, i ? `neck${i}` : top, lerp(chest, headBase, i / p.neck), lerp(chest, headBase, (i + 1) / p.neck));
  }
  add('head', `neck${p.neck}`, headBase, m.headTop);

  for (const s of ['L', 'R'] as const) {
    const k = (n: string) => m[`${n}.${s}`];
    const guess = lerp(chest, k('shoulder'), 0.25);
    guess[1] = chest[1] - (chest[1] - k('shoulder')[1]) * 0.4;
    const clav = k('clavicle') ?? guess;
    add(`clavicle.${s}`, top, clav, k('shoulder'));
    add(`upperarm.${s}`, `clavicle.${s}`, k('shoulder'), k('elbow'));
    add(`forearm.${s}`, `upperarm.${s}`, k('elbow'), k('wrist'));

    const list = fingersFor(Math.min(fingers, p.maxFingers) as FingerMode);
    const handTail = list.length ? k('middleBase') : lerp(k('elbow'), k('wrist'), 1.35);
    add(`hand.${s}`, `forearm.${s}`, k('wrist'), handTail);
    for (const f of list) {
      const points = KNUCKLES.map((n) => k(f + n));
      const a = points[0];
      let parent = `hand.${s}`;
      if (p.metacarpals && f !== 'thumb') {
        add(`${f}0.${s}`, parent, lerp(k('wrist'), a, 0.35), a);
        parent = `${f}0.${s}`;
      }
      for (let i = 1; i <= 3; i++) {
        add(`${f}${i}.${s}`, parent, points[i - 1], points[i]);
        parent = `${f}${i}.${s}`;
      }
    }

    add(`thigh.${s}`, 'hips', k('hip'), k('knee'));
    add(`shin.${s}`, `thigh.${s}`, k('knee'), k('ankle'));
    add(`foot.${s}`, `shin.${s}`, k('ankle'), k('toe'));
    const toe = k('toe');
    add(`toe.${s}`, `foot.${s}`, toe, [toe[0], toe[1], toe[2] + (toe[2] - k('ankle')[2]) * 0.45]);

    if (p.twist) {
      for (const [limb, end] of [['upperarm', 'elbow'], ['forearm', 'wrist'], ['thigh', 'knee'], ['shin', 'ankle']]) {
        const parent = joints[index.get(`${limb}.${s}`)!];
        const t = limb === 'upperarm' || limb === 'thigh' ? 0.33 : 0.66;
        add(`twist_${limb}.${s}`, `${limb}.${s}`, lerp(parent.pos, k(end), t), k(end), { deform: false, twistOf: parent.id });
      }
    }
  }
  return joints;
}
