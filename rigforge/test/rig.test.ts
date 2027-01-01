import { describe, expect, it } from 'vitest';
import { autoMarkers, densify, detectPose } from '../src/landmarks';
import { buildSkeleton, PRESETS, type PresetId } from '../src/presets';
import { mergedArrays, orient, sampleModel } from '../src/model';
import { computeSkin } from '../src/skinning';
import { canonicalName, curlAxes, restDirection, testClips } from '../src/anim';
import { buildRig, toTPose } from '../src/rig';
import { BEND, fingerLimits, limitFingers } from '../src/hands';

const prepare = (pose: 'T' | 'A') => {
  const model = sampleModel(pose);
  orient(model, 'y', 0, 1.8);
  const { positions, index } = mergedArrays(model);
  const samples = densify(positions, index, 0.015);
  return { model, positions, index, samples, markers: autoMarkers(samples, null) };
};

describe.each(['T', 'A'] as const)('%s-pose mannequin', (pose) => {
  const s = prepare(pose);
  it('is detected', () => expect(detectPose(s.samples).pose).toBe(pose));
  it('puts markers inside the limbs', () => {
    const m = s.markers;
    expect(m['elbow.L'][0]).toBeGreaterThan(0.25);
    expect(m['knee.L'][0]).toBeCloseTo(0.1, 1);
    expect(m['elbow.R'][0]).toBeCloseTo(-m['elbow.L'][0], 2);
  });
  const joints = buildSkeleton(s.markers, 'ue5', 5);
  const skin = computeSkin({ positions: s.positions, index: s.index, joints, maxInfluences: 4 });
  it('normalises weights', () => {
    for (let v = 0; v < s.positions.length / 3; v++) {
      const sum = skin.weights.slice(v * 4, v * 4 + 4).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 4);
    }
  });
  it('does not bleed between legs or from arm to hips', () => {
    let bleed = 0;
    for (let v = 0; v < s.positions.length / 3; v++) {
      const x = s.positions[v * 3], y = s.positions[v * 3 + 1];
      for (let k = 0; k < 4; k++) {
        const w = skin.weights[v * 4 + k];
        if (w < 0.05) continue;
        const id = joints[skin.indices[v * 4 + k]].id;
        if (y < 0.8 && x > 0.03 && x < 0.2 && /\.R$/.test(id)) bleed++;
        if (Math.abs(x) > 0.35 && /^(hips|thigh|shin|spine1)/.test(id)) bleed++;
      }
    }
    expect(bleed).toBe(0);
  });
  it('puts a bone joint on every knuckle point', () => {
    for (const [i, point] of [[1, 'Base'], [2, 'Mid'], [3, 'End']] as const) {
      expect(joints.find((j) => j.id === `index${i}.L`)!.pos).toEqual(s.markers[`index${point}.L`]);
    }
    expect(joints.find((j) => j.id === 'index3.L')!.tail).toEqual(s.markers['indexTip.L']);
  });
  it('never weights a vertex to two different fingers', () => {
    for (let v = 0; v < s.positions.length / 3; v++) {
      const used = new Set<string>();
      for (let k = 0; k < 4; k++) {
        const m = skin.weights[v * 4 + k] > 0 && joints[skin.indices[v * 4 + k]].id.match(/^(thumb|index|middle|ring|pinky)\d\.[LR]$/);
        if (m) used.add(m[1] + m[0].slice(-1));
      }
      expect(used.size).toBeLessThan(2);
    }
  });
  it('curls every finger toward its palm without twisting', () => {
    const axes = curlAxes(joints);
    expect(axes.size).toBe(10);
    for (const [key, { axis, palm }] of axes) {
      const [finger, side] = key.split('.');
      const d = restDirection(joints.find((j) => j.id === `${finger}2.${side}`)!);
      expect(Math.abs(axis.dot(d))).toBeLessThan(0.3);
      if (finger !== 'thumb') {
        expect(d.clone().applyAxisAngle(axis, 0.5).sub(d).dot(palm)).toBeGreaterThan(0.3);
        expect(palm.y).toBeLessThan(-0.5); // the mannequin's palms face down
      }
    }
  });
  it('limits finger bend, more when the palm is in the way', () => {
    const free = fingerLimits(joints, s.positions, skin, 1.8, false);
    const stopped = fingerLimits(joints, s.positions, skin, 1.8, true);
    expect(free.get('index2.L')).toBeCloseTo(BEND.finger[1], 5);
    for (const [id, max] of stopped) expect(max).toBeLessThanOrEqual(free.get(id)! + 1e-9);
    const fist = testClips(joints).find((c) => c.name === 'fist_clench')!;
    const out = limitFingers(fist, joints, stopped, 0.5);
    const name = `${joints.find((j) => j.id === 'index2.L')!.name}.quaternion`;
    const values = out.tracks.find((t) => t.name === name)!.values;
    for (let i = 3; i < values.length; i += 4) expect(2 * Math.acos(Math.min(1, Math.abs(values[i])))).toBeLessThanOrEqual(stopped.get('index2.L')! * 0.5 + 1e-3);
  });
  it('animates and converts to T-pose', () => {
    expect(testClips(joints).map((c) => c.name)).toContain('walk');
    const out = toTPose(s.model, buildRig(s.model, joints, skin));
    const at = (id: string) => out.joints.find((j) => j.id === id)!.pos;
    expect(at('hand.L')[1]).toBeCloseTo(at('upperarm.L')[1], 3);
  });
});

describe('presets', () => {
  const m = prepare('T').markers;
  const expected: Record<PresetId, string[]> = {
    ue5: ['root', 'pelvis', 'spine_05', 'neck_02', 'clavicle_l', 'lowerarm_r', 'index_metacarpal_l', 'thumb_01_r', 'ball_l', 'upperarm_twist_01_l', 'calf_twist_01_r'],
    unity: ['Hips', 'UpperChest', 'LeftShoulder', 'RightLowerArm', 'LeftLittleDistal', 'RightToes'],
    mixamo: ['mixamorig:Hips', 'mixamorig:Spine2', 'mixamorig:LeftForeArm', 'mixamorig:RightHandPinky3', 'mixamorig:LeftToeBase'],
    mobile: ['root', 'Hips', 'LeftUpperArm', 'RightFoot'],
  };
  it.each(Object.keys(PRESETS) as PresetId[])('%s has its bone names and a valid hierarchy', (id) => {
    const joints = buildSkeleton(m, id, 5);
    const names = joints.map((j) => j.name);
    expect(names).toEqual(expect.arrayContaining(expected[id]));
    expect(new Set(names).size).toBe(names.length);
    expect(names.join()).not.toContain('undefined');
    joints.forEach((j, i) => expect(j.parent).toBeLessThan(i));
    expect(joints.filter((j) => j.parent < 0)).toHaveLength(1);
  });
  it('mobile is small', () => expect(buildSkeleton(m, 'mobile', 5).length).toBeLessThanOrEqual(26));
  it.each([['mixamorig:LeftForeArm', 'forearm.L'], ['calf_r', 'shin.R'], ['LeftUpperLeg', 'thigh.L'], ['pelvis', 'hips'], ['spine_02', 'spine2'], ['Spine1', 'spine2'], ['lShldr', 'upperarm.L'], ['LeftThumbMetacarpal', 'thumb1.L'], ['RightLittleIntermediate', 'pinky2.R'], ['mixamorig:LeftHandIndex3', 'index3.L'], ['middle_02_r', 'middle2.R']])(
    'recognises %s', (a, b) => expect(canonicalName(a)).toBe(b));
});
