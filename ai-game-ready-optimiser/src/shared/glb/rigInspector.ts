import * as THREE from 'three';

export interface RigInspectionReport {
  isRigged: boolean;
  standard: string;
  standardId:
    | 'static'
    | 'mixamo'
    | 'unreal'
    | 'cc-accurig'
    | 'vrm'
    | 'rigify'
    | 'unity-humanoid'
    | 'humanoid-generic'
    | 'custom';
  confidence: 'high' | 'medium' | 'low';
  boneCount: number;
  skinnedMeshCount: number;
  rootBoneName: string | null;
  animationCount: number;
  animationNames: string[];
  regions: {
    hips: boolean;
    spine: boolean;
    head: boolean;
    arms: boolean;
    legs: boolean;
    hands: boolean;
    fingers: boolean;
  };
  sampleBones: string[];
  recommendedPhysicsMode: 'character' | 'prop';
  summary: string;
}

export function inspectModelRig(
  scene: THREE.Group,
  animations: THREE.AnimationClip[],
): RigInspectionReport {
  const bones: THREE.Bone[] = [];
  const boneNames: string[] = [];
  const seenBones = new Set<THREE.Bone>();
  let skinnedMeshCount = 0;

  scene.traverse((obj) => {
    const sk = obj as THREE.SkinnedMesh;
    if (sk.isSkinnedMesh) {
      skinnedMeshCount += 1;
      if (sk.skeleton?.bones) {
        for (const b of sk.skeleton.bones) {
          if (!seenBones.has(b)) {
            seenBones.add(b);
            bones.push(b);
            boneNames.push(b.name || 'UnnamedBone');
          }
        }
      }
    }
    const b = obj as THREE.Bone;
    if (b.isBone && !seenBones.has(b)) {
      seenBones.add(b);
      bones.push(b);
      boneNames.push(b.name || 'UnnamedBone');
    }
  });

  const animationNames = animations.map((a, idx) => a.name || `Clip ${idx + 1}`);
  const boneCount = bones.length;
  const isRigged = boneCount > 0 || skinnedMeshCount > 0;

  if (!isRigged) {
    return {
      isRigged: false,
      standard: 'Static Mesh (No Rig)',
      standardId: 'static',
      confidence: 'high',
      boneCount: 0,
      skinnedMeshCount: 0,
      rootBoneName: null,
      animationCount: animationNames.length,
      animationNames,
      regions: {
        hips: false,
        spine: false,
        head: false,
        arms: false,
        legs: false,
        hands: false,
        fingers: false,
      },
      sampleBones: [],
      recommendedPhysicsMode: 'prop',
      summary: 'Unrigged static asset — best suited for convex hull / compound collider export.',
    };
  }

  const lower = boneNames.map((n) => n.toLowerCase());
  const hasAny = (re: RegExp) => lower.some((n) => re.test(n));

  const regions = {
    hips: hasAny(/(hips|pelvis|hip\b|root_jnt|bip01_pelvis)/),
    spine: hasAny(/(spine|chest|torso|upperbody)/),
    head: hasAny(/(head|neck|skull)/),
    arms: hasAny(/(arm|shoulder|clavicle|elbow|forearm)/),
    legs: hasAny(/(leg|thigh|calf|shin|knee|foot|ankle|upleg)/),
    hands: hasAny(/(hand|wrist|palm)/),
    fingers: hasAny(/(finger|thumb|index|middle|ring|pinky)/),
  };

  const rootBone =
    bones.find((b) => /(hips|pelvis|hip\b)/i.test(b.name)) ||
    bones.find((b) => !(b.parent as THREE.Bone | null)?.isBone) ||
    bones[0];

  let standard = 'Custom / Non-Humanoid Rig';
  let standardId: RigInspectionReport['standardId'] = 'custom';
  let confidence: RigInspectionReport['confidence'] = 'medium';

  const mixamoHits = lower.filter((n) => n.includes('mixamorig')).length;
  const ccHits = lower.filter((n) => n.startsWith('cc_base_') || n.includes('rl_boneroot')).length;
  const vrmHits = lower.filter((n) => n.startsWith('j_bip_')).length;
  const rigifyHits = lower.filter((n) => /^(def|org|mch)[-_.]/.test(n)).length;
  const ueHits = lower.filter((n) =>
    /^(pelvis|spine_0[1-5]|thigh_[lr]|calf_[lr]|upperarm_[lr]|lowerarm_[lr]|clavicle_[lr]|hand_[lr]|foot_[lr])$/.test(
      n,
    ),
  ).length;
  const unityHits = lower.filter((n) =>
    /(leftupperarm|rightupperarm|leftupperleg|rightupperleg|leftlowerarm|rightlowerarm)/.test(
      n.replace(/[^a-z]/g, ''),
    ),
  ).length;

  const coreHumanoidCount = [
    regions.hips,
    regions.spine,
    regions.head,
    regions.arms,
    regions.legs,
  ].filter(Boolean).length;

  if (mixamoHits >= 3) {
    standard = 'Mixamo Humanoid';
    standardId = 'mixamo';
    confidence = 'high';
  } else if (ccHits >= 3) {
    standard = 'Character Creator / AccuRig';
    standardId = 'cc-accurig';
    confidence = 'high';
  } else if (vrmHits >= 3) {
    standard = 'VRM Humanoid';
    standardId = 'vrm';
    confidence = 'high';
  } else if (ueHits >= 4) {
    standard = 'Unreal Mannequin (UE4/UE5)';
    standardId = 'unreal';
    confidence = 'high';
  } else if (rigifyHits >= 4) {
    standard = 'Blender Rigify';
    standardId = 'rigify';
    confidence = 'high';
  } else if (unityHits >= 3) {
    standard = 'Unity Humanoid';
    standardId = 'unity-humanoid';
    confidence = 'high';
  } else if (coreHumanoidCount >= 4) {
    standard = 'Humanoid Rig (Standard)';
    standardId = 'humanoid-generic';
    confidence = coreHumanoidCount === 5 ? 'high' : 'medium';
  } else {
    confidence = 'low';
  }

  const summary =
    coreHumanoidCount >= 4
      ? `${standard} detected (${boneCount} bones${animationNames.length ? `, ${animationNames.length} clips` : ''}) — ready for 1-click ragdoll & bone colliders in Simple Physics.`
      : `${standard} (${boneCount} bones) — compatible with custom collider & rig inspection workflows.`;

  return {
    isRigged: true,
    standard,
    standardId,
    confidence,
    boneCount,
    skinnedMeshCount,
    rootBoneName: rootBone?.name || null,
    animationCount: animationNames.length,
    animationNames,
    regions,
    sampleBones: boneNames.slice(0, 8),
    recommendedPhysicsMode: coreHumanoidCount >= 3 ? 'character' : 'prop',
    summary,
  };
}
