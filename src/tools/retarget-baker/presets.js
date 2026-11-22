import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { zipSync, strToU8 } from 'three/examples/jsm/libs/fflate.module.js';

/**
 * Generates synthetic rigged humanoid characters and animation files (GLB, BVH, ZIP)
 * in the browser for quick sample testing and automated E2E verification.
 */
export function createDemoHumanoidScene({
  style = 'mixamo', // 'mixamo' | 'cc' | 'generic' | 'meshy'
  pose = 't-pose', // 't-pose' | 'a-pose'
  scale = 1.0,
  armatureScale = 1,
} = {}) {
  const root = new THREE.Group();
  root.name = `${style.toUpperCase()}_Character`;

  const armature = new THREE.Group();
  armature.name = 'Armature';
  root.add(armature);

  if (armatureScale !== 1) {
    armature.rotation.x = -Math.PI / 2;
    armature.scale.setScalar(armatureScale);
    armature.updateMatrixWorld(true);
  }

  let genericIdx = 1;
  const nameFor = (slot) => {
    if (style === 'generic') return `Bone.${String(genericIdx++).padStart(3, '0')}`;
    const map = {
      mixamo: {
        hips: 'mixamorigHips',
        spine: 'mixamorigSpine',
        chest: 'mixamorigSpine1',
        upperChest: 'mixamorigSpine2',
        neck: 'mixamorigNeck',
        head: 'mixamorigHead',
        leftShoulder: 'mixamorigLeftShoulder',
        leftUpperArm: 'mixamorigLeftArm',
        leftLowerArm: 'mixamorigLeftForeArm',
        leftHand: 'mixamorigLeftHand',
        rightShoulder: 'mixamorigRightShoulder',
        rightUpperArm: 'mixamorigRightArm',
        rightLowerArm: 'mixamorigRightForeArm',
        rightHand: 'mixamorigRightHand',
        leftUpperLeg: 'mixamorigLeftUpLeg',
        leftLowerLeg: 'mixamorigLeftLeg',
        leftFoot: 'mixamorigLeftFoot',
        leftToes: 'mixamorigLeftToeBase',
        rightUpperLeg: 'mixamorigRightUpLeg',
        rightLowerLeg: 'mixamorigRightLeg',
        rightFoot: 'mixamorigRightFoot',
        rightToes: 'mixamorigRightToeBase',
      },
      cc: {
        hips: 'CC_Base_Hip',
        pelvis: 'CC_Base_Pelvis',
        spine: 'CC_Base_Waist',
        chest: 'CC_Base_Spine01',
        upperChest: 'CC_Base_Spine02',
        neck: 'CC_Base_NeckTwist01',
        head: 'CC_Base_Head',
        leftShoulder: 'CC_Base_L_Clavicle',
        leftUpperArm: 'CC_Base_L_Upperarm',
        leftLowerArm: 'CC_Base_L_Forearm',
        leftHand: 'CC_Base_L_Hand',
        rightShoulder: 'CC_Base_R_Clavicle',
        rightUpperArm: 'CC_Base_R_Upperarm',
        rightLowerArm: 'CC_Base_R_Forearm',
        rightHand: 'CC_Base_R_Hand',
        leftUpperLeg: 'CC_Base_L_Thigh',
        leftLowerLeg: 'CC_Base_L_Calf',
        leftFoot: 'CC_Base_L_Foot',
        leftToes: 'CC_Base_L_ToeBase',
        rightUpperLeg: 'CC_Base_R_Thigh',
        rightLowerLeg: 'CC_Base_R_Calf',
        rightFoot: 'CC_Base_R_Foot',
        rightToes: 'CC_Base_R_ToeBase',
      },
      meshy: {
        hips: 'Hips',
        spine: 'Spine',
        chest: 'Spine01',
        upperChest: 'Spine02',
        neck: 'Neck',
        head: 'Head',
        leftShoulder: 'LeftShoulder',
        leftUpperArm: 'LeftUpperArm',
        leftLowerArm: 'LeftLowerArm',
        leftHand: 'LeftHand',
        rightShoulder: 'RightShoulder',
        rightUpperArm: 'RightUpperArm',
        rightLowerArm: 'RightLowerArm',
        rightHand: 'RightHand',
        leftUpperLeg: 'LeftUpperLeg',
        leftLowerLeg: 'LeftLowerLeg',
        leftFoot: 'LeftFoot',
        leftToes: 'LeftToes',
        rightUpperLeg: 'RightUpperLeg',
        rightLowerLeg: 'RightLowerLeg',
        rightFoot: 'RightFoot',
        rightToes: 'RightToes',
      },
    };
    return (map[style] || map.mixamo)[slot] || slot;
  };

  const bones = [];
  const slotBones = {};
  const makeBone = (slot, parent, wx, wy, wz) => {
    const b = new THREE.Bone();
    b.name = nameFor(slot);
    parent.add(b);
    parent.updateMatrixWorld(true);
    const w = new THREE.Vector3(wx * scale, wy * scale, wz * scale);
    b.position.copy(w.applyMatrix4(parent.matrixWorld.clone().invert()));
    b.updateMatrixWorld(true);
    bones.push(b);
    slotBones[slot] = b;
    return b;
  };

  const hips = makeBone('hips', armature, 0, 1.0, 0);
  const legParent = style === 'cc' ? makeBone('pelvis', hips, 0, 0.98, 0) : hips;

  const s1 = makeBone('spine', hips, 0, 1.15, 0);
  const s2 = makeBone('chest', s1, 0, 1.3, 0);
  const s3 = makeBone('upperChest', s2, 0, 1.44, 0);
  const neck = makeBone('neck', s3, 0, 1.56, 0);
  makeBone('head', neck, 0, 1.72, 0);

  const armDrop = pose === 'a-pose' ? 0.18 : 0;
  const armOut = pose === 'a-pose' ? 0.18 : 0.25;

  const lSh = makeBone('leftShoulder', s3, 0.08, 1.44, 0);
  const lUA = makeBone('leftUpperArm', lSh, 0.18, 1.44, 0);
  const lLA = makeBone('leftLowerArm', lUA, 0.18 + armOut, 1.44 - armDrop, 0);
  makeBone('leftHand', lLA, 0.18 + armOut * 2, 1.44 - armDrop * 2, 0);

  const rSh = makeBone('rightShoulder', s3, -0.08, 1.44, 0);
  const rUA = makeBone('rightUpperArm', rSh, -0.18, 1.44, 0);
  const rLA = makeBone('rightLowerArm', rUA, -(0.18 + armOut), 1.44 - armDrop, 0);
  makeBone('rightHand', rLA, -(0.18 + armOut * 2), 1.44 - armDrop * 2, 0);

  const lUL = makeBone('leftUpperLeg', legParent, 0.1, 0.95, 0);
  const lLL = makeBone('leftLowerLeg', lUL, 0.1, 0.5, 0.02);
  const lFt = makeBone('leftFoot', lLL, 0.1, 0.08, 0);
  makeBone('leftToes', lFt, 0.1, 0.01, 0.14);

  const rUL = makeBone('rightUpperLeg', legParent, -0.1, 0.95, 0);
  const rLL = makeBone('rightLowerLeg', rUL, -0.1, 0.5, 0.02);
  const rFt = makeBone('rightFoot', rLL, -0.1, 0.08, 0);
  makeBone('rightToes', rFt, -0.1, 0.01, 0.14);

  // Build a clean segmented mannequin SkinnedMesh bound to the nearest bone
  const geom = new THREE.BoxGeometry(0.36 * scale, 1.72 * scale, 0.22 * scale, 4, 12, 2);
  geom.translate(0, 0.86 * scale, 0);
  const posAttr = geom.getAttribute('position');
  const skinIndex = new Uint16Array(posAttr.count * 4);
  const skinWeight = new Float32Array(posAttr.count * 4);

  const boneWorldPositions = bones.map((b) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld));
  const v = new THREE.Vector3();
  for (let i = 0; i < posAttr.count; i++) {
    v.fromBufferAttribute(posAttr, i);
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let j = 0; j < boneWorldPositions.length; j++) {
      const d = v.distanceToSquared(boneWorldPositions[j]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = j;
      }
    }
    skinIndex[i * 4] = bestIdx;
    skinWeight[i * 4] = 1;
  }
  geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));

  const mat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.45,
    metalness: 0.15,
  });
  const mesh = new THREE.SkinnedMesh(geom, mat);
  mesh.name = 'MannequinBody';
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  root.updateMatrixWorld(true);

  return { root, bones, slotBones };
}

/**
 * Creates a synthetic walk cycle clip on a demo humanoid scene.
 */
export function createDemoWalkClip(demoScene, clipName = 'Walk') {
  const { slotBones } = demoScene;
  const times = [0, 0.25, 0.5, 0.75, 1.0];
  const qAxis = (ax, ay, az, deg) =>
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(ax, ay, az).normalize(), THREE.MathUtils.degToRad(deg));

  const lLegQ0 = slotBones.leftUpperLeg.quaternion.clone();
  const rLegQ0 = slotBones.rightUpperLeg.quaternion.clone();
  const lArmQ0 = slotBones.leftUpperArm.quaternion.clone();
  const rArmQ0 = slotBones.rightUpperArm.quaternion.clone();
  const hipsP0 = slotBones.hips.position.clone();

  const swing = (q0, degs, axis = [1, 0, 0]) => {
    const out = [];
    for (const d of degs) {
      out.push(...qAxis(axis[0], axis[1], axis[2], d).multiply(q0.clone()).toArray());
    }
    return out;
  };

  const hipsPositions = [
    ...hipsP0.clone().add(new THREE.Vector3(0, 0, 0)).toArray(),
    ...hipsP0.clone().add(new THREE.Vector3(0, 0.04, 0.2)).toArray(),
    ...hipsP0.clone().add(new THREE.Vector3(0, 0, 0.4)).toArray(),
    ...hipsP0.clone().add(new THREE.Vector3(0, 0.04, 0.6)).toArray(),
    ...hipsP0.clone().add(new THREE.Vector3(0, 0, 0.8)).toArray(),
  ];

  return new THREE.AnimationClip(clipName, 1.0, [
    new THREE.VectorKeyframeTrack(`${slotBones.hips.name}.position`, times, hipsPositions),
    new THREE.QuaternionKeyframeTrack(`${slotBones.leftUpperLeg.name}.quaternion`, times, swing(lLegQ0, [0, -32, 0, 32, 0])),
    new THREE.QuaternionKeyframeTrack(`${slotBones.rightUpperLeg.name}.quaternion`, times, swing(rLegQ0, [0, 32, 0, -32, 0])),
    new THREE.QuaternionKeyframeTrack(`${slotBones.leftUpperArm.name}.quaternion`, times, swing(lArmQ0, [0, 22, 0, -22, 0], [0, 1, 0])),
    new THREE.QuaternionKeyframeTrack(`${slotBones.rightUpperArm.name}.quaternion`, times, swing(rArmQ0, [0, -22, 0, 22, 0], [0, 1, 0])),
  ]);
}

/**
 * Builds a sample BVH text string with a walk cycle.
 */
export function createDemoBvhText() {
  const f0 = `0.0 90.0 0.0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 25 0 0 0 0 0 0 0 0 -25 0 0 0 0 0 0 0`;
  const f1 = `0.0 93.0 20.0 0 0 0 0 0 0 0 0 0 0 -20 0 0 0 0 0 0 0 0 20 0 0 0 0 0 0 0 0 -25 0 0 0 0 0 0 0 0 25 0 0 0 0 0 0 0`;
  const f2 = `0.0 90.0 40.0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 25 0 0 0 0 0 0 0 0 -25 0 0 0 0 0 0 0`;
  return `HIERARCHY
ROOT Hips
{
  OFFSET 0.0 0.0 0.0
  CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation
  JOINT Spine
  {
    OFFSET 0.0 30.0 0.0
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT Head
    {
      OFFSET 0.0 40.0 0.0
      CHANNELS 3 Zrotation Xrotation Yrotation
      End Site
      {
        OFFSET 0.0 15.0 0.0
      }
    }
    JOINT LeftArm
    {
      OFFSET 15.0 25.0 0.0
      CHANNELS 3 Zrotation Xrotation Yrotation
      JOINT LeftForeArm
      {
        OFFSET 25.0 0.0 0.0
        CHANNELS 3 Zrotation Xrotation Yrotation
        JOINT LeftHand
        {
          OFFSET 22.0 0.0 0.0
          CHANNELS 3 Zrotation Xrotation Yrotation
          End Site
          {
            OFFSET 10.0 0.0 0.0
          }
        }
      }
    }
    JOINT RightArm
    {
      OFFSET -15.0 25.0 0.0
      CHANNELS 3 Zrotation Xrotation Yrotation
      JOINT RightForeArm
      {
        OFFSET -25.0 0.0 0.0
        CHANNELS 3 Zrotation Xrotation Yrotation
        JOINT RightHand
        {
          OFFSET -22.0 0.0 0.0
          CHANNELS 3 Zrotation Xrotation Yrotation
          End Site
          {
            OFFSET -10.0 0.0 0.0
          }
        }
      }
    }
  }
  JOINT LeftUpLeg
  {
    OFFSET 10.0 0.0 0.0
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT LeftLeg
    {
      OFFSET 0.0 -45.0 0.0
      CHANNELS 3 Zrotation Xrotation Yrotation
      JOINT LeftFoot
      {
        OFFSET 0.0 -45.0 0.0
        CHANNELS 3 Zrotation Xrotation Yrotation
        End Site
        {
          OFFSET 0.0 0.0 12.0
        }
      }
    }
  }
  JOINT RightUpLeg
  {
    OFFSET -10.0 0.0 0.0
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT RightLeg
    {
      OFFSET 0.0 -45.0 0.0
      CHANNELS 3 Zrotation Xrotation Yrotation
      JOINT RightFoot
      {
        OFFSET 0.0 -45.0 0.0
        CHANNELS 3 Zrotation Xrotation Yrotation
        End Site
        {
          OFFSET 0.0 0.0 12.0
        }
      }
    }
  }
}
MOTION
Frames: 3
Frame Time: 0.25
${f0}
${f1}
${f2}
`;
}

/**
 * Exports a demo humanoid scene + clips into a browser `File` (.glb), or a `.zip` pack `File`.
 */
export async function buildDemoPresetFiles(presetId) {
  const exporter = new GLTFExporter();
  const toGlbFile = async (root, clips, name) => {
    const ab = await exporter.parseAsync(root, { binary: true, animations: clips });
    return new File([ab], name, { type: 'model/gltf-binary' });
  };

  if (presetId === 'cc-mixamo') {
    const ccChar = createDemoHumanoidScene({ style: 'cc', pose: 'a-pose', scale: 1.0 });
    const mixSrc = createDemoHumanoidScene({ style: 'mixamo', pose: 't-pose', scale: 1.0 });
    const walkClip = createDemoWalkClip(mixSrc, 'Armature|mixamo.com|Layer0');
    return {
      characterFile: await toGlbFile(ccChar.root, [], 'cc_character.glb'),
      animationFiles: [await toGlbFile(mixSrc.root, [walkClip], 'mixamo_walk.glb')],
    };
  }

  if (presetId === 'generic-bvh') {
    const genChar = createDemoHumanoidScene({ style: 'generic', pose: 't-pose', scale: 1.0 });
    const bvhText = createDemoBvhText();
    return {
      characterFile: await toGlbFile(genChar.root, [], 'generic_bones.glb'),
      animationFiles: [new File([bvhText], 'mocap_stride.bvh', { type: 'text/plain' })],
    };
  }

  if (presetId === 'meshy-zip') {
    const meshyChar = createDemoHumanoidScene({ style: 'meshy', pose: 'a-pose', armatureScale: 0.01, scale: 1.0 });
    const mixSrc = createDemoHumanoidScene({ style: 'mixamo', pose: 't-pose', scale: 1.0 });
    const walkAb = await exporter.parseAsync(mixSrc.root, {
      binary: true,
      animations: [createDemoWalkClip(mixSrc, 'Walk')],
    });
    const idleAb = await exporter.parseAsync(mixSrc.root, {
      binary: true,
      animations: [createDemoWalkClip(mixSrc, 'Idle_Breathing')],
    });
    const zipped = zipSync({
      'Walk.glb': new Uint8Array(walkAb),
      'Idle_Breathing.glb': new Uint8Array(idleAb),
      'Stride.bvh': strToU8(createDemoBvhText()),
    });
    return {
      characterFile: await toGlbFile(meshyChar.root, [], 'meshy_apose.glb'),
      animationFiles: [new File([zipped], 'locomotion_pack.zip', { type: 'application/zip' })],
    };
  }

  // 'mixamo-fast'
  const mixChar = createDemoHumanoidScene({ style: 'mixamo', pose: 't-pose', scale: 1.0 });
  const mixAnim = createDemoHumanoidScene({ style: 'mixamo', pose: 't-pose', scale: 1.0 });
  const walkClip = createDemoWalkClip(mixAnim, 'Walk_FastPath');
  return {
    characterFile: await toGlbFile(mixChar.root, [], 'mixamo_hero.glb'),
    animationFiles: [await toGlbFile(mixAnim.root, [walkClip], 'mixamo_walk.glb')],
  };
}
