import * as THREE from 'three';
import type { CharacterPresetId, ItemPresetId } from '../types/baker';

interface SkinnedPartSpec {
  geometry: THREE.BufferGeometry;
  boneIndex: number;
  materialIndex: number;
}

function buildMergedSkinnedGeometry(parts: SkinnedPartSpec[]): THREE.BufferGeometry {
  const nonIndexedParts = parts.map((part) => {
    const geo = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    if (!geo.attributes.normal) {
      geo.computeVertexNormals();
    }
    const count = geo.attributes.position.count;
    if (!geo.attributes.uv) {
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    return {
      geo,
      count,
      boneIndex: part.boneIndex,
      materialIndex: part.materialIndex,
    };
  });

  // Sort by materialIndex so material groups are contiguous
  nonIndexedParts.sort((a, b) => a.materialIndex - b.materialIndex);

  let totalVertices = 0;
  for (const p of nonIndexedParts) totalVertices += p.count;

  const positions = new Float32Array(totalVertices * 3);
  const normals = new Float32Array(totalVertices * 3);
  const uvs = new Float32Array(totalVertices * 2);
  const skinIndices = new Uint16Array(totalVertices * 4);
  const skinWeights = new Float32Array(totalVertices * 4);

  const merged = new THREE.BufferGeometry();
  let offset = 0;
  let currentMat = nonIndexedParts[0]?.materialIndex ?? 0;
  let groupStart = 0;
  let groupCount = 0;

  for (const part of nonIndexedParts) {
    if (part.materialIndex !== currentMat) {
      if (groupCount > 0) {
        merged.addGroup(groupStart, groupCount, currentMat);
      }
      currentMat = part.materialIndex;
      groupStart = offset;
      groupCount = 0;
    }

    const posArr = part.geo.attributes.position.array as Float32Array;
    const normArr = part.geo.attributes.normal.array as Float32Array;
    const uvArr = part.geo.attributes.uv.array as Float32Array;

    positions.set(posArr, offset * 3);
    normals.set(normArr, offset * 3);
    uvs.set(uvArr, offset * 2);

    for (let i = 0; i < part.count; i++) {
      const idx4 = (offset + i) * 4;
      skinIndices[idx4] = part.boneIndex;
      skinWeights[idx4] = 1;
    }

    offset += part.count;
    groupCount += part.count;
    part.geo.dispose();
  }

  if (groupCount > 0) {
    merged.addGroup(groupStart, groupCount, currentMat);
  }

  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  merged.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();

  return merged;
}

function makeQuatTrack(
  boneName: string,
  times: number[],
  eulersDeg: [number, number, number][],
): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const [rx, ry, rz] of eulersDeg) {
    e.set(
      THREE.MathUtils.degToRad(rx),
      THREE.MathUtils.degToRad(ry),
      THREE.MathUtils.degToRad(rz),
      'XYZ',
    );
    q.setFromEuler(e);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, values);
}

function createCharacterAnimations(): THREE.AnimationClip[] {
  // 1. Idle Ready (subtle breathing + sword-ready right arm posture)
  const idleTracks: THREE.KeyframeTrack[] = [
    makeQuatTrack('Spine', [0, 1.5, 3], [[2, 0, 0], [4.5, 0, 0], [2, 0, 0]]),
    makeQuatTrack('Chest', [0, 1.5, 3], [[0, -4, 0], [2, -2, 0], [0, -4, 0]]),
    makeQuatTrack('Head', [0, 1.5, 3], [[0, 4, 0], [-2, 2, 0], [0, 4, 0]]),
    makeQuatTrack('RightUpperArm', [0, 1.5, 3], [[-18, 0, -14], [-21, 0, -16], [-18, 0, -14]]),
    makeQuatTrack('RightForeArm', [0, 1.5, 3], [[-36, 0, 0], [-40, 0, 0], [-36, 0, 0]]),
    makeQuatTrack('RightHand', [0, 1.5, 3], [[0, -10, 6], [4, -10, 6], [0, -10, 6]]),
    makeQuatTrack('LeftUpperArm', [0, 1.5, 3], [[6, 0, 12], [8, 0, 14], [6, 0, 12]]),
    makeQuatTrack('LeftForeArm', [0, 1.5, 3], [[-22, 0, 0], [-25, 0, 0], [-22, 0, 0]]),
  ];
  const idleClip = new THREE.AnimationClip('Idle_Ready', 3, idleTracks);

  // 2. Walk Cycle
  const walkTimes = [0, 0.35, 0.7, 1.05, 1.4];
  const walkTracks: THREE.KeyframeTrack[] = [
    makeQuatTrack('Hips', walkTimes, [[3, -4, 0], [4, 0, -2], [3, 4, 0], [4, 0, 2], [3, -4, 0]]),
    makeQuatTrack('Chest', walkTimes, [[2, 5, 0], [2, 0, 2], [2, -5, 0], [2, 0, -2], [2, 5, 0]]),
    makeQuatTrack('RightUpperArm', walkTimes, [[-24, 0, -12], [-14, 0, -12], [12, 0, -12], [-10, 0, -12], [-24, 0, -12]]),
    makeQuatTrack('RightForeArm', walkTimes, [[-38, 0, 0], [-32, 0, 0], [-24, 0, 0], [-34, 0, 0], [-38, 0, 0]]),
    makeQuatTrack('LeftUpperArm', walkTimes, [[22, 0, 12], [0, 0, 12], [-22, 0, 12], [0, 0, 12], [22, 0, 12]]),
    makeQuatTrack('LeftForeArm', walkTimes, [[-18, 0, 0], [-28, 0, 0], [-36, 0, 0], [-24, 0, 0], [-18, 0, 0]]),
    makeQuatTrack('LeftUpLeg', walkTimes, [[-26, 0, 0], [0, 0, 0], [24, 0, 0], [4, 0, 0], [-26, 0, 0]]),
    makeQuatTrack('LeftLeg', walkTimes, [[8, 0, 0], [22, 0, 0], [10, 0, 0], [48, 0, 0], [8, 0, 0]]),
    makeQuatTrack('RightUpLeg', walkTimes, [[24, 0, 0], [4, 0, 0], [-26, 0, 0], [0, 0, 0], [24, 0, 0]]),
    makeQuatTrack('RightLeg', walkTimes, [[10, 0, 0], [48, 0, 0], [8, 0, 0], [22, 0, 0], [10, 0, 0]]),
  ];
  const walkClip = new THREE.AnimationClip('Walk_Cycle', 1.4, walkTracks);

  // 3. Combat Swing (Tests socket alignment across dramatic right-arm arc!)
  const swingTimes = [0, 0.35, 0.7, 1.15, 1.6];
  const swingTracks: THREE.KeyframeTrack[] = [
    makeQuatTrack('Chest', swingTimes, [[0, -18, 0], [4, -32, 0], [8, 26, 0], [4, 10, 0], [0, -18, 0]]),
    makeQuatTrack('RightShoulder', swingTimes, [[0, 0, 5], [0, 10, 12], [0, -14, -6], [0, 0, 0], [0, 0, 5]]),
    makeQuatTrack('RightUpperArm', swingTimes, [[-25, 0, -18], [-115, -20, -35], [-20, 45, -15], [-35, 10, -18], [-25, 0, -18]]),
    makeQuatTrack('RightForeArm', swingTimes, [[-45, 0, 0], [-65, 0, 0], [-14, 0, 0], [-42, 0, 0], [-45, 0, 0]]),
    makeQuatTrack('RightHand', swingTimes, [[0, -10, 0], [-15, 0, 10], [20, 15, -8], [5, 0, 0], [0, -10, 0]]),
    makeQuatTrack('LeftUpperArm', swingTimes, [[12, 0, 16], [28, 0, 22], [-18, 0, 18], [8, 0, 16], [12, 0, 16]]),
  ];
  const swingClip = new THREE.AnimationClip('Right_Arm_Swing', 1.6, swingTracks);

  // 4. Inspect Right Palm (Raises right palm right in front of chest for alignment checks)
  const inspectTimes = [0, 1.2, 2.4];
  const inspectTracks: THREE.KeyframeTrack[] = [
    makeQuatTrack('Head', inspectTimes, [[10, -14, 0], [14, -18, 0], [10, -14, 0]]),
    makeQuatTrack('RightUpperArm', inspectTimes, [[-48, 22, -16], [-52, 26, -14], [-48, 22, -16]]),
    makeQuatTrack('RightForeArm', inspectTimes, [[-76, -24, 0], [-82, -20, 0], [-76, -24, 0]]),
    makeQuatTrack('RightHand', inspectTimes, [[8, 12, 18], [14, 18, 10], [8, 12, 18]]),
  ];
  const inspectClip = new THREE.AnimationClip('Inspect_RightPalm', 2.4, inspectTracks);

  return [idleClip, walkClip, swingClip, inspectClip];
}

export function createRiggedCharacter(preset: CharacterPresetId): {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
} {
  const isSentinel = preset === 'sentinel';
  const rootGroup = new THREE.Group();
  rootGroup.name = isSentinel ? 'Sentinel_Knight_Rig' : 'Vanguard_Scout_Rig';

  // Build Bone Hierarchy
  const hips = new THREE.Bone();
  hips.name = 'Hips';
  hips.position.set(0, 0.94, 0);

  const spine = new THREE.Bone();
  spine.name = 'Spine';
  spine.position.set(0, 0.16, 0);
  hips.add(spine);

  const chest = new THREE.Bone();
  chest.name = 'Chest';
  chest.position.set(0, 0.22, 0);
  spine.add(chest);

  const neck = new THREE.Bone();
  neck.name = 'Neck';
  neck.position.set(0, 0.22, 0);
  chest.add(neck);

  const head = new THREE.Bone();
  head.name = 'Head';
  head.position.set(0, 0.11, 0);
  neck.add(head);

  // Left Arm (+X side of character)
  const leftShoulder = new THREE.Bone();
  leftShoulder.name = 'LeftShoulder';
  leftShoulder.position.set(0.09, 0.17, 0);
  chest.add(leftShoulder);

  const leftUpperArm = new THREE.Bone();
  leftUpperArm.name = 'LeftUpperArm';
  leftUpperArm.position.set(0.12, 0, 0);
  leftShoulder.add(leftUpperArm);

  const leftForeArm = new THREE.Bone();
  leftForeArm.name = 'LeftForeArm';
  leftForeArm.position.set(0, -0.27, 0);
  leftUpperArm.add(leftForeArm);

  const leftHand = new THREE.Bone();
  leftHand.name = 'LeftHand';
  leftHand.position.set(0, -0.25, 0);
  leftForeArm.add(leftHand);

  const leftPalm = new THREE.Bone();
  leftPalm.name = 'LeftPalm';
  leftPalm.position.set(0, -0.055, 0.015);
  leftHand.add(leftPalm);

  // Right Arm (-X side of character)
  const rightShoulder = new THREE.Bone();
  rightShoulder.name = 'RightShoulder';
  rightShoulder.position.set(-0.09, 0.17, 0);
  chest.add(rightShoulder);

  const rightUpperArm = new THREE.Bone();
  rightUpperArm.name = 'RightUpperArm';
  rightUpperArm.position.set(-0.12, 0, 0);
  rightShoulder.add(rightUpperArm);

  const rightForeArm = new THREE.Bone();
  rightForeArm.name = 'RightForeArm';
  rightForeArm.position.set(0, -0.27, 0);
  rightUpperArm.add(rightForeArm);

  const rightHand = new THREE.Bone();
  rightHand.name = 'RightHand';
  rightHand.position.set(0, -0.25, 0);
  rightForeArm.add(rightHand);

  const rightPalm = new THREE.Bone();
  rightPalm.name = 'RightPalm';
  rightPalm.position.set(0, -0.055, 0.018);
  rightHand.add(rightPalm);

  // Legs
  const leftUpLeg = new THREE.Bone();
  leftUpLeg.name = 'LeftUpLeg';
  leftUpLeg.position.set(0.105, -0.04, 0);
  hips.add(leftUpLeg);

  const leftLeg = new THREE.Bone();
  leftLeg.name = 'LeftLeg';
  leftLeg.position.set(0, -0.42, 0);
  leftUpLeg.add(leftLeg);

  const leftFoot = new THREE.Bone();
  leftFoot.name = 'LeftFoot';
  leftFoot.position.set(0, -0.41, 0.03);
  leftLeg.add(leftFoot);

  const rightUpLeg = new THREE.Bone();
  rightUpLeg.name = 'RightUpLeg';
  rightUpLeg.position.set(-0.105, -0.04, 0);
  hips.add(rightUpLeg);

  const rightLeg = new THREE.Bone();
  rightLeg.name = 'RightLeg';
  rightLeg.position.set(0, -0.42, 0);
  rightUpLeg.add(rightLeg);

  const rightFoot = new THREE.Bone();
  rightFoot.name = 'RightFoot';
  rightFoot.position.set(0, -0.41, 0.03);
  rightLeg.add(rightFoot);

  const bones: THREE.Bone[] = [
    hips,          // 0
    spine,         // 1
    chest,         // 2
    neck,          // 3
    head,          // 4
    leftShoulder,  // 5
    leftUpperArm,  // 6
    leftForeArm,   // 7
    leftHand,      // 8
    leftPalm,      // 9
    rightShoulder, // 10
    rightUpperArm, // 11
    rightForeArm,  // 12
    rightHand,     // 13
    rightPalm,     // 14
    leftUpLeg,     // 15
    leftLeg,       // 16
    leftFoot,      // 17
    rightUpLeg,    // 18
    rightLeg,      // 19
    rightFoot,     // 20
  ];

  rootGroup.add(hips);
  rootGroup.updateMatrixWorld(true);

  const worldPos = (boneIdx: number) => {
    const v = new THREE.Vector3();
    bones[boneIdx].getWorldPosition(v);
    return v;
  };

  const parts: SkinnedPartSpec[] = [];
  const addPart = (
    geometry: THREE.BufferGeometry,
    boneIndex: number,
    materialIndex: number,
    localOffset: [number, number, number] = [0, 0, 0],
    rotEuler: [number, number, number] = [0, 0, 0],
  ) => {
    const g = geometry.clone();
    if (rotEuler[0] || rotEuler[1] || rotEuler[2]) {
      g.rotateX(rotEuler[0]);
      g.rotateY(rotEuler[1]);
      g.rotateZ(rotEuler[2]);
    }
    const wp = worldPos(boneIndex);
    g.translate(wp.x + localOffset[0], wp.y + localOffset[1], wp.z + localOffset[2]);
    parts.push({ geometry: g, boneIndex, materialIndex });
  };

  // Material indices:
  // 0: Primary Armor (matte/satin composite)
  // 1: Brushed Metal Trim (high metalness, low roughness)
  // 2: Dark Undersuit (matte fabric)
  // 3: Visor / Core Accent (emissive)

  const chestWidth = isSentinel ? 0.34 : 0.29;
  const pauldronScale = isSentinel ? 1.0 : 0.72;

  // Pelvis / Hips belt
  addPart(new THREE.BoxGeometry(0.27, 0.13, 0.18), 0, 2, [0, 0.02, 0]);
  addPart(new THREE.BoxGeometry(0.29, 0.05, 0.195), 0, 1, [0, 0.05, 0]);
  addPart(new THREE.BoxGeometry(0.08, 0.06, 0.04), 0, 3, [0, 0.05, 0.095]);

  // Spine / Abdomen
  addPart(new THREE.CylinderGeometry(0.115, 0.105, 0.22, 12), 1, 2, [0, 0.10, 0]);
  addPart(new THREE.BoxGeometry(0.18, 0.08, 0.15), 1, 0, [0, 0.11, 0.01]);

  // Chest Plate (Extruded beveled front breastplate + core)
  addPart(new THREE.BoxGeometry(chestWidth, 0.26, 0.21), 2, 0, [0, 0.10, 0]);
  addPart(new THREE.BoxGeometry(chestWidth * 0.76, 0.15, 0.23), 2, 1, [0, 0.12, 0.01]);
  addPart(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 16), 2, 3, [0, 0.13, 0.125], [Math.PI / 2, 0, 0]);

  // Neck
  addPart(new THREE.CylinderGeometry(0.055, 0.065, 0.12, 12), 3, 2, [0, 0.05, 0]);

  // Head & Visor
  addPart(new THREE.BoxGeometry(0.17, 0.20, 0.19), 4, 0, [0, 0.10, 0.005]);
  addPart(new THREE.BoxGeometry(0.18, 0.04, 0.20), 4, 1, [0, 0.18, 0.005]);
  addPart(new THREE.BoxGeometry(0.145, 0.048, 0.04), 4, 3, [0, 0.115, 0.095]);
  if (isSentinel) {
    addPart(new THREE.BoxGeometry(0.035, 0.09, 0.18), 4, 1, [0, 0.22, -0.01]);
  }

  // Shoulders / Pauldrons
  addPart(new THREE.SphereGeometry(0.085 * pauldronScale, 14, 10), 6, 0, [0.02, 0.02, 0]);
  addPart(new THREE.BoxGeometry(0.11 * pauldronScale, 0.04, 0.14 * pauldronScale), 6, 1, [0.03, 0.06, 0], [0, 0, -0.25]);

  addPart(new THREE.SphereGeometry(0.085 * pauldronScale, 14, 10), 11, 0, [-0.02, 0.02, 0]);
  addPart(new THREE.BoxGeometry(0.11 * pauldronScale, 0.04, 0.14 * pauldronScale), 11, 1, [-0.03, 0.06, 0], [0, 0, 0.25]);

  // Upper Arms & Forearms
  addPart(new THREE.CapsuleGeometry(0.048, 0.18, 6, 12), 6, 2, [0, -0.135, 0]);
  addPart(new THREE.CapsuleGeometry(0.045, 0.17, 6, 12), 7, 0, [0, -0.125, 0]);
  addPart(new THREE.BoxGeometry(0.08, 0.12, 0.085), 7, 1, [0.01, -0.14, 0]);

  addPart(new THREE.CapsuleGeometry(0.048, 0.18, 6, 12), 11, 2, [0, -0.135, 0]);
  addPart(new THREE.CapsuleGeometry(0.045, 0.17, 6, 12), 12, 0, [0, -0.125, 0]);
  addPart(new THREE.BoxGeometry(0.08, 0.12, 0.085), 12, 1, [-0.01, -0.14, 0]);

  // Left Hand & Palm
  addPart(new THREE.BoxGeometry(0.055, 0.075, 0.075), 8, 1, [0, -0.035, 0]);
  addPart(new THREE.BoxGeometry(0.045, 0.045, 0.055), 9, 0, [0, -0.01, 0.01]);

  // Right Hand & Sculpted Right Palm (Socket Anchor!)
  addPart(new THREE.BoxGeometry(0.058, 0.078, 0.08), 13, 1, [0, -0.035, 0]);
  // Sculpted palm block + thumb + curled fingers on RightPalm (bone 14)
  addPart(new THREE.BoxGeometry(0.052, 0.05, 0.062), 14, 0, [0, 0.005, 0]);
  addPart(new THREE.BoxGeometry(0.022, 0.042, 0.025), 14, 1, [0.03, 0.01, 0.025], [0.4, 0, -0.4]);
  addPart(new THREE.BoxGeometry(0.046, 0.038, 0.022), 14, 2, [0, -0.03, 0.024], [0.45, 0, 0]);

  // Thighs, Shins, Boots
  for (const [upIdx, legIdx, footIdx] of [
    [15, 16, 17],
    [18, 19, 20],
  ] as const) {
    addPart(new THREE.CapsuleGeometry(0.068, 0.28, 6, 12), upIdx, 2, [0, -0.20, 0]);
    addPart(new THREE.BoxGeometry(0.12, 0.20, 0.13), upIdx, 0, [0, -0.18, 0.005]);

    addPart(new THREE.CapsuleGeometry(0.055, 0.27, 6, 12), legIdx, 0, [0, -0.20, 0]);
    addPart(new THREE.BoxGeometry(0.105, 0.09, 0.115), legIdx, 1, [0, -0.03, 0.02]);

    addPart(new THREE.BoxGeometry(0.105, 0.07, 0.20), footIdx, 1, [0, -0.035, 0.045]);
    addPart(new THREE.BoxGeometry(0.11, 0.03, 0.21), footIdx, 2, [0, -0.06, 0.045]);
  }

  const mergedGeo = buildMergedSkinnedGeometry(parts);

  const materials = [
    new THREE.MeshStandardMaterial({
      name: isSentinel ? 'Sentinel_Armor' : 'Vanguard_Composite',
      color: isSentinel ? 0x3b485b : 0x2f3c37,
      roughness: 0.45,
      metalness: 0.35,
    }),
    new THREE.MeshStandardMaterial({
      name: 'Brushed_Titanium',
      color: isSentinel ? 0xc2cbd6 : 0x9aa4b2,
      roughness: 0.22,
      metalness: 0.88,
    }),
    new THREE.MeshStandardMaterial({
      name: 'Tactical_Undersuit',
      color: 0x181d25,
      roughness: 0.82,
      metalness: 0.08,
    }),
    new THREE.MeshStandardMaterial({
      name: 'Visor_Optic',
      color: isSentinel ? 0xf59e0b : 0x38bdf8,
      emissive: isSentinel ? 0xd97706 : 0x0284c7,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.1,
    }),
  ];

  const skinnedMesh = new THREE.SkinnedMesh(mergedGeo, materials);
  skinnedMesh.name = isSentinel ? 'Sentinel_Mesh' : 'Vanguard_Mesh';
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;

  const skeleton = new THREE.Skeleton(bones);
  skinnedMesh.bind(skeleton);

  rootGroup.add(skinnedMesh);
  rootGroup.updateMatrixWorld(true);

  return {
    scene: rootGroup,
    animations: createCharacterAnimations(),
  };
}

export function createProceduralItem(preset: ItemPresetId): THREE.Group {
  const group = new THREE.Group();

  const steelMat = new THREE.MeshStandardMaterial({
    name: 'Forged_Steel',
    color: 0xd4dbe4,
    roughness: 0.18,
    metalness: 0.92,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    name: 'Aged_Brass',
    color: 0xd49b3b,
    roughness: 0.28,
    metalness: 0.86,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    name: 'Wrapped_Leather',
    color: 0x3b261b,
    roughness: 0.82,
    metalness: 0.04,
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    name: 'Cast_Iron',
    color: 0x262b33,
    roughness: 0.55,
    metalness: 0.72,
  });
  const emberMat = new THREE.MeshStandardMaterial({
    name: 'Amber_Core',
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.8,
    roughness: 0.2,
    metalness: 0.1,
  });

  if (preset === 'longsword') {
    group.name = 'Item_Longsword';

    // Grip centered at (0,0,0) along Y
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.18, 12), leatherMat);
    grip.name = 'Grip';
    group.add(grip);

    // Pommel
    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 1), brassMat);
    pommel.name = 'Pommel';
    pommel.position.set(0, -0.11, 0);
    group.add(pommel);

    // Crossguard
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.026, 0.042), brassMat);
    guard.name = 'Crossguard';
    guard.position.set(0, 0.095, 0);
    group.add(guard);

    // Guard finials
    for (const side of [-1, 1]) {
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 10), brassMat);
      tip.position.set(side * 0.115, 0.095, 0);
      group.add(tip);
    }

    // Beveled Extrude Blade
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.026, 0);
    bladeShape.lineTo(0.026, 0);
    bladeShape.lineTo(0.018, 0.62);
    bladeShape.lineTo(0, 0.74);
    bladeShape.lineTo(-0.018, 0.62);
    bladeShape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.008,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    });
    bladeGeo.translate(0, 0.105, -0.004);
    const blade = new THREE.Mesh(bladeGeo, steelMat);
    blade.name = 'Blade';
    group.add(blade);

    // Fuller groove accent
    const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.48, 0.019), darkIronMat);
    fuller.name = 'Fuller';
    fuller.position.set(0, 0.36, 0);
    group.add(fuller);
  } else if (preset === 'staff') {
    group.name = 'Item_ArcaneStaff';

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, 1.35, 14), leatherMat);
    shaft.name = 'Shaft';
    shaft.position.set(0, 0.18, 0);
    group.add(shaft);

    const lowerCap = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.09, 12), brassMat);
    lowerCap.rotation.x = Math.PI;
    lowerCap.position.set(0, -0.53, 0);
    group.add(lowerCap);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.024, 0.09, 14), brassMat);
    collar.position.set(0, 0.87, 0);
    group.add(collar);

    const cradle = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.012, 10, 24), brassMat);
    cradle.position.set(0, 0.98, 0);
    group.add(cradle);

    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.045, 0), emberMat);
    crystal.scale.set(0.85, 1.35, 0.85);
    crystal.position.set(0, 0.98, 0);
    group.add(crystal);

    for (const s of [-1, 1]) {
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.12, 8), darkIronMat);
      prong.position.set(s * 0.068, 1.01, 0);
      prong.rotation.z = s * 0.25;
      group.add(prong);
    }
  } else if (preset === 'torch') {
    group.name = 'Item_PlasmaTorch';

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.24, 14), darkIronMat);
    handle.position.set(0, 0.02, 0);
    group.add(handle);

    const knurl = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.12, 14), leatherMat);
    knurl.position.set(0, -0.01, 0);
    group.add(knurl);

    const guardRing = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.028, 0.04, 16), brassMat);
    guardRing.position.set(0, 0.16, 0);
    group.add(guardRing);

    const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.11, 16), steelMat);
    emitter.position.set(0, 0.23, 0);
    group.add(emitter);

    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.09, 14), emberMat);
    core.position.set(0, 0.30, 0);
    group.add(core);
  } else if (preset === 'lantern') {
    group.name = 'Item_IronLantern';

    // Handle held in palm at (0,0,0)
    const bail = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 8, 20, Math.PI), steelMat);
    bail.position.set(0, -0.02, 0);
    group.add(bail);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.07, 6), darkIronMat);
    roof.position.set(0, -0.075, 0);
    group.add(roof);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.035, 6), darkIronMat);
    base.position.set(0, -0.26, 0);
    group.add(base);

    const flameCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 1), emberMat);
    flameCore.position.set(0, -0.17, 0);
    group.add(flameCore);

    const glassMat = new THREE.MeshStandardMaterial({
      name: 'Lantern_Glass',
      color: 0xfef3c7,
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.45,
    });
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.064, 0.14, 6), glassMat);
    glass.position.set(0, -0.17, 0);
    group.add(glass);

    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 6), brassMat);
      strut.position.set(Math.cos(ang) * 0.072, -0.17, Math.sin(ang) * 0.072);
      group.add(strut);
    }
  } else {
    // Buckler Shield
    group.name = 'Item_AegisBuckler';

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.14, 10), leatherMat);
    grip.position.set(0, 0, 0);
    group.add(grip);

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.022, 24), darkIronMat);
    body.rotation.z = Math.PI / 2;
    body.position.set(-0.04, 0, 0);
    group.add(body);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.016, 10, 28), brassMat);
    rim.rotation.y = Math.PI / 2;
    rim.position.set(-0.04, 0, 0);
    group.add(rim);

    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), steelMat);
    boss.rotation.z = Math.PI / 2;
    boss.position.set(-0.05, 0, 0);
    group.add(boss);

    const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.025, 0), emberMat);
    crest.position.set(-0.11, 0, 0);
    group.add(crest);
  }

  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
    }
  });

  return group;
}
