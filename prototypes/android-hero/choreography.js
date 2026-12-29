/**
 * How the robot comes apart: where every part goes, in what order, and what the camera does about it.
 * Offsets are metres in robot space (+X, +Y up, +Z towards us), written for the +X side;
 * names ending _l get the mirror image. A finished production model only has to keep the node names.
 */

/** Whole assemblies: [x, y, z]. They ease out together, so limbs stay legible as limbs. */
export const ASSEMBLIES = {
  head: [0, 0.31, 0], neck: [0, 0.15, 0], chest: [0, 0, 0], frame: [0, 0, 0], calibre: [0, 0, 0],
  shoulder: [0.40, 0.11, 0], arm: [0.60, -0.01, 0], forearm: [0.80, -0.10, 0], hand: [0.99, -0.19, 0],
  abdomen: [0, -0.11, 0], pelvis: [0, -0.23, 0], hip: [0.14, -0.24, 0], thigh: [0.24, -0.29, 0], shin: [0.33, -0.40, 0], foot: [0.36, -0.50, 0],
};

/**
 * Single parts, matched by the start of the name. at: offset from its assembly; turn: degrees (XYZ); rank: 0 leaves
 * first and returns last (skin), 1 leaves last (skeleton); open: how far it has already gone by the end of stage 2.
 */
const PARTS = {
  // head: a stack from the face backwards, crown lifted straight up
  head_eyes: { at: [0, 0, 0.35], rank: 0 }, head_visor: { at: [0, 0, 0.29], rank: 0.05 }, head_brow: { at: [0, 0.035, 0.22], rank: 0.1 },
  head_mask: { at: [0, -0.035, 0.2], rank: 0.15 }, head_jaw: { at: [0, -0.1, 0.25], rank: 0.1 }, head_optics: { at: [0, 0, 0.12], rank: 0.5 },
  head_crown: { at: [0.095, 0.13, 0], turn: [0, 0, -14], rank: 0.1 }, head_crest: { at: [0, 0.25, 0], rank: 0 }, head_processor: { at: [0, 0.115, 0], rank: 0.6 },
  head_side: { at: [0.115, 0, 0], rank: 0.25 }, head_ear: { at: [0.205, 0, 0], turn: [180, 0, 0], rank: 0.1 }, head_back: { at: [0, 0, -0.2], rank: 0.2 }, head_skull: { at: [0, 0, 0], rank: 1 },
  neck_vertebra_1: { at: [0, -0.045, 0], rank: 0.8 }, neck_vertebra_2: { at: [0, -0.015, 0], rank: 0.8 }, neck_vertebra_3: { at: [0, 0.015, 0], rank: 0.8 }, neck_vertebra_4: { at: [0, 0.045, 0], rank: 0.8 },
  neck_core: { at: [0, 0, -0.11], rank: 0.9 }, neck_piston_front: { at: [0.075, 0, 0.035], rank: 0.4 }, neck_piston_back: { at: [0.075, 0, -0.045], rank: 0.45 },

  // chest: the doors swing on their outer edge, then everything slides out along one axis like a calibre
  chest_door: { at: [0.33, 0.02, 0.03], turn: [0, 72, 0], rank: 0, open: 0.45 },
  core_cube: { at: [0, 0, 0.74], turn: [0, 360, 0], rank: 0, open: 0.22 }, core_bezel: { at: [0, 0, 0.61], rank: 0.05, open: 0.16 },
  calibre_cock: { at: [0, 0, 0.47], rank: 0.2 }, calibre_balance: { at: [0, 0, 0.40], rank: 0.28 }, calibre_bridge: { at: [0, 0, 0.32], rank: 0.36 },
  calibre_wheel_1: { at: [0, 0, 0.235], rank: 0.45 }, calibre_wheel_2: { at: [0.024, 0.017, 0.235], rank: 0.48 }, calibre_wheel_3: { at: [-0.025, 0.014, 0.235], rank: 0.51 },
  calibre_wheel_4: { at: [-0.018, -0.024, 0.235], rank: 0.54 }, calibre_wheel_5: { at: [0.022, -0.019, 0.235], rank: 0.57 }, calibre_mainplate: { at: [0, 0, 0.15], rank: 0.7 },
  chest_rib_plate: { at: [0.2, -0.055, 0.12], turn: [0, 24, 0], rank: 0.15, open: 0.25 }, chest_flank: { at: [0.25, 0, 0], rank: 0.2 }, chest_clavicle: { at: [0.1, 0.085, 0.07], turn: [0, 0, -10], rank: 0.12, open: 0.3 }, chest_collar: { at: [0, 0.075, 0], rank: 0.1 },
  back_plate: { at: [0.12, 0, -0.4], turn: [0, -24, 0], rank: 0.1 }, back_spine_cover: { at: [0, 0, -0.5], rank: 0.05 },
  power_cell: { at: [0.1, 0, -0.14], rank: 0.65 }, frame_rail_front: { at: [0.045, 0, 0.045], rank: 0.85 }, frame_rail_back: { at: [0.03, 0, -0.05], rank: 0.85 },
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((i) => [`rib_${i}`, { at: [0.05, (i - 4) * 0.02, 0], rank: 0.78 + i * 0.015 }])),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => [`spine_${i}`, { at: [0, (i - 3.5) * 0.016, -0.24], rank: 0.72 + i * 0.02 }])),

  abdomen_plate_1: { at: [0, -0.02, 0.19], rank: 0.1 }, abdomen_plate_2: { at: [0, 0, 0.22], rank: 0.06 }, abdomen_plate_3: { at: [0, 0.02, 0.25], rank: 0.02 },
  abdomen_flex: { at: [0.13, 0, 0], rank: 0.25 }, abdomen_back: { at: [0.06, 0, -0.18], rank: 0.2 }, abdomen_piston: { at: [0.045, 0, 0.09], rank: 0.6 },
  ...Object.fromEntries([1, 2, 3, 4].map((i) => [`lumbar_${i}`, { at: [0, (i - 2.5) * 0.02, 0], rank: 0.85 }])), waist_bearing: { at: [0, -0.055, 0], rank: 0.5 },
  pelvis_front: { at: [0, 0, 0.2], rank: 0.1 }, pelvis_side: { at: [0.11, 0.02, 0], rank: 0.2 }, pelvis_back: { at: [0, 0, -0.2], rank: 0.15 }, pelvis_frame: { at: [0, 0, 0], rank: 1 },

  pauldron_cap: { at: [0.05, 0.15, 0], turn: [0, 0, -12], rank: 0, open: 0.35 }, pauldron_lame_1: { at: [0.1, 0.07, 0], turn: [0, 0, -8], rank: 0.08, open: 0.25 }, pauldron_lame_2: { at: [0.12, 0.012, 0], rank: 0.14, open: 0.2 }, pauldron_lame_3: { at: [0.1, -0.045, 0], turn: [0, 0, 8], rank: 0.2, open: 0.15 },
  shoulder_joint: { at: [0, 0, 0], rank: 0.8 }, shoulder_gear: { at: [-0.075, 0, 0], turn: [180, 0, 0], rank: 0.7 },
  arm_plate_outer: { at: [0.11, 0, 0], rank: 0.1 }, arm_plate_front: { at: [0, 0, 0.13], rank: 0.16 }, arm_plate_back: { at: [0, 0, -0.13], rank: 0.16 }, arm_piston: { at: [-0.07, 0, 0], rank: 0.5 }, arm_humerus: { at: [0, 0, 0], rank: 1 },
  elbow_cap_outer: { at: [0.085, 0.02, 0], turn: [180, 0, 0], rank: 0.12 }, elbow_cap_inner: { at: [-0.075, 0.02, 0], turn: [-180, 0, 0], rank: 0.12 }, elbow_hub: { at: [0, 0.02, 0], rank: 0.8 },
  forearm_plate_outer: { at: [0.12, 0, 0], rank: 0.08 }, forearm_plate_inner: { at: [-0.1, 0, 0], rank: 0.14 }, forearm_motor: { at: [0, 0, 0.11], turn: [0, 180, 0], rank: 0.55 }, forearm_radius: { at: [0, 0, 0], rank: 1 },
  wrist_ring: { at: [0, 0.035, 0], rank: 0.5 }, hand_palm: { at: [0, 0, 0], rank: 1 }, hand_back: { at: [0.075, 0, 0], rank: 0.2 },
  ...Object.fromEntries([['index', 0.05], ['middle', 0.018], ['ring', -0.018], ['little', -0.05]].flatMap(([n, z]) => [1, 2, 3].map((j) => [`finger_${n}_${j}`, { at: [0, -0.024 * j, z * (0.55 + j * 0.2)], rank: 0.7 - j * 0.18 }]))),
  finger_thumb_1: { at: [0, -0.01, 0.045], rank: 0.5 }, finger_thumb_2: { at: [0, -0.028, 0.075], rank: 0.3 },

  hip_joint: { at: [0.02, 0, 0], rank: 0.8 }, thigh_femur: { at: [0, 0, 0], rank: 1 },
  thigh_plate_front: { at: [0, 0, 0.19], rank: 0.06 }, thigh_plate_outer: { at: [0.13, 0, 0], rank: 0.1 }, thigh_plate_back: { at: [0, 0, -0.17], rank: 0.12 }, thigh_piston: { at: [-0.065, 0, 0], rank: 0.5 },
  knee_cap: { at: [0, 0.01, 0.17], rank: 0.04 }, knee_disc_outer: { at: [0.095, 0.01, 0], turn: [180, 0, 0], rank: 0.12 }, knee_disc_inner: { at: [-0.075, 0.01, 0], turn: [-180, 0, 0], rank: 0.12 }, knee_hub: { at: [0, 0.01, 0], rank: 0.8 },
  shin_plate: { at: [0, -0.015, 0.18], rank: 0.08 }, calf_plate: { at: [0, -0.015, -0.17], rank: 0.1 }, calf_piston: { at: [0, -0.015, -0.075], rank: 0.5 }, shin_spring: { at: [0.075, -0.015, 0], rank: 0.55 }, shin_tibia: { at: [0, -0.015, 0], rank: 1 },
  ankle_joint: { at: [0, 0.03, 0], rank: 0.7 }, foot_heel: { at: [0, 0, -0.11], rank: 0.2 }, foot_instep: { at: [0, 0.075, 0.03], rank: 0.15 }, foot_toe: { at: [0, 0.01, 0.12], rank: 0.1 }, foot_frame: { at: [0, 0, 0], rank: 1 }, foot_sole: { at: [0, -0.06, 0], rank: 0.25 },
};
const KEYS = Object.keys(PARTS).sort((a, b) => b.length - a.length);

/** The move for one part: { at, turn, rank, open } in scene units for its own side. */
export function moveFor(name, assembly) {
  const left = /_l$/.test(name);
  const key = KEYS.find((k) => name.startsWith(k));
  const move = PARTS[key] ?? { at: [0, 0, 0], rank: 1 };
  const side = left ? -1 : 1;
  const group = ASSEMBLIES[assembly.replace(/_[rl]$/, '')] ?? [0, 0, 0];
  const turn = move.turn ?? [0, 0, 0];
  return {
    group: [group[0] * side, group[1], group[2]],
    at: [move.at[0] * side, move.at[1], move.at[2]],
    turn: [turn[0], turn[1] * side, turn[2] * side],
    rank: move.rank,
    open: move.open ?? 0,
  };
}

/** Stage times on the scroll timeline (arbitrary units; the section's height sets how long each one feels). */
export const TIME = { approach: 0, separate: 1.5, explode: 3.1, explore: 5.1, reassemble: 9.1, reveal: 11.2, end: 12.2 };

/**
 * Stage 4: the parts the camera visits. view is [azimuth, elevation, distance] around the part; side says where its
 * label sits. Portrait screens stand further back.
 */
export const STOPS = [
  { label: 'Character Rigging', note: 'Joints, chains and clean pivots', part: 'neck_vertebra_3', glow: /^(neck_|spine_)/, view: [58, 10, 1.55], side: 1 },
  { label: 'Mesh Optimisation', note: 'Every surface, only the triangles it needs', part: 'pauldron_cap_r', glow: /^pauldron_.*_r$/, view: [30, 16, 1.45], side: -1 },
  { label: 'Materials', note: 'Metal, coat and finish', part: 'chest_door_r', glow: /^chest_door_r$/, view: [64, 8, 1.35], side: 1 },
  { label: 'Asset Building', note: 'Parts that fit together', part: 'calibre_bridge', glow: /^calibre_/, view: [-38, 8, 1.2], side: -1 },
  { label: 'Animation', note: 'Motion down to the last knuckle', part: 'finger_middle_1_l', glow: /^(finger_.*|hand_.*|wrist_ring)_l$/, view: [-40, 4, 1.3], side: 1 },
  { label: 'Export', note: 'One finished file, ready for your engine', part: 'core_cube', glow: /^core_/, view: [-14, 5, 0.95], side: 1 },
];
