/** Limbs: which bones belong to each, and where it goes when he comes apart (metres; _l is mirrored). */
export const LIMBS = [
  { bones: /^(Neck|Head)$/, away: [0, 0.34, 0.06] }, { bones: /^(Chest|UpperChest)$/, away: [0, 0.1, 0] }, { bones: /^Spine$/, away: [0, -0.08, 0.1] }, { bones: /^Hips$/, away: [0, -0.17, 0] },
  ...['Left', 'Right'].flatMap((s) => [
    { s, bones: new RegExp(`^${s}(Shoulder|UpperArm)$`), away: [0.25, 0.12, 0] }, { s, bones: new RegExp(`^${s}LowerArm$`), away: [0.44, 0.02, 0.05] }, { s, bones: new RegExp(`^${s}(Hand|Index|Middle|Ring|Thumb)`), away: [0.6, -0.12, 0.1] },
    { s, bones: new RegExp(`^${s}UpperLeg$`), away: [0.16, -0.24, 0] }, { s, bones: new RegExp(`^${s}LowerLeg$`), away: [0.24, -0.33, 0.04] }, { s, bones: new RegExp(`^${s}(Foot|Toes)$`), away: [0.3, -0.43, 0.12] },
  ]),
];
