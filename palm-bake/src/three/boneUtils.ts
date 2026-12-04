import * as THREE from 'three';
import type { BoneInfo, GripPresetId, SocketTransform } from '../types/baker';

const FINGER_OR_PROXIMAL_PENALTY = /(thumb|index|middle|ring|pinky|little|finger|toe|tip|end|nub|shoulder|clavicle|upperarm|forearm|elbow)/i;

export function scoreRightPalmBone(rawName: string): number {
  const name = rawName.trim();
  if (!name) return -100;

  const lower = name.toLowerCase();
  const normalized = lower.replace(/[-.\s:]+/g, '_');
  const compact = normalized.replace(/_/g, '');

  let score = 0;

  // Exact or high-confidence Right Palm tokens
  if (
    compact === 'rightpalm' ||
    compact === 'palmright' ||
    compact === 'rpalm' ||
    compact === 'palmr' ||
    normalized === 'palm_r' ||
    normalized === 'r_palm' ||
    normalized === 'right_palm' ||
    normalized === 'hand_palm_r' ||
    normalized === 'right_hand_palm' ||
    normalized === 'mixamorigrighthand_palm'
  ) {
    score = 100;
  } else if (
    compact === 'righthand' ||
    compact === 'handright' ||
    compact === 'rhand' ||
    compact === 'handr' ||
    normalized === 'hand_r' ||
    normalized === 'r_hand' ||
    normalized === 'right_hand' ||
    normalized === 'mixamorigrighthand' ||
    normalized === 'mixamorig_righthand' ||
    normalized === 'bip01_r_hand' ||
    normalized === 'valvebiped_bip01_r_hand' ||
    normalized === 'right_hand_socket' ||
    normalized === 'r_hand_socket' ||
    normalized === 'weapon_r' ||
    normalized === 'r_weapon'
  ) {
    score = 90;
  } else if (
    compact === 'rightwrist' ||
    normalized === 'wrist_r' ||
    normalized === 'r_wrist' ||
    normalized === 'right_wrist'
  ) {
    score = 80;
  } else {
    const hasRight =
      /(?:^|_)r(?:_|$)/.test(normalized) ||
      normalized.includes('right') ||
      /_r$/.test(normalized) ||
      /^r_/.test(normalized) ||
      /rhand|rpalm/.test(compact);

    const hasPalm = normalized.includes('palm');
    const hasHand = normalized.includes('hand') || normalized.includes('wrist') || normalized.includes('grip');

    if (hasRight && hasPalm) score = 92;
    else if (hasRight && hasHand) score = 76;
    else if (hasPalm) score = 45;
    else if (hasHand) score = 30;
  }

  if (FINGER_OR_PROXIMAL_PENALTY.test(lower) && !lower.includes('palm')) {
    score -= 45;
  }

  return score;
}

export function scoreLeftPalmBone(rawName: string): number {
  const name = rawName.trim();
  if (!name) return -100;

  const lower = name.toLowerCase();
  const normalized = lower.replace(/[-.\s:]+/g, '_');
  const compact = normalized.replace(/_/g, '');

  let score = 0;

  if (
    compact === 'leftpalm' ||
    compact === 'palmleft' ||
    compact === 'lpalm' ||
    compact === 'palml' ||
    normalized === 'palm_l' ||
    normalized === 'l_palm' ||
    normalized === 'left_palm' ||
    normalized === 'hand_palm_l' ||
    normalized === 'left_hand_palm' ||
    normalized === 'mixamoriglefthand_palm'
  ) {
    score = 100;
  } else if (
    compact === 'lefthand' ||
    compact === 'handleft' ||
    compact === 'lhand' ||
    compact === 'handl' ||
    normalized === 'hand_l' ||
    normalized === 'l_hand' ||
    normalized === 'left_hand' ||
    normalized === 'mixamoriglefthand' ||
    normalized === 'mixamorig_lefthand' ||
    normalized === 'bip01_l_hand' ||
    normalized === 'valvebiped_bip01_l_hand' ||
    normalized === 'left_hand_socket' ||
    normalized === 'l_hand_socket' ||
    normalized === 'weapon_l' ||
    normalized === 'l_weapon'
  ) {
    score = 90;
  } else if (
    compact === 'leftwrist' ||
    normalized === 'wrist_l' ||
    normalized === 'l_wrist' ||
    normalized === 'left_wrist'
  ) {
    score = 80;
  } else {
    const hasLeft =
      /(?:^|_)l(?:_|$)/.test(normalized) ||
      normalized.includes('left') ||
      /_l$/.test(normalized) ||
      /^l_/.test(normalized) ||
      /lhand|lpalm/.test(compact);

    const hasPalm = normalized.includes('palm');
    const hasHand = normalized.includes('hand') || normalized.includes('wrist') || normalized.includes('grip');

    if (hasLeft && hasPalm) score = 92;
    else if (hasLeft && hasHand) score = 76;
    else if (hasPalm) score = 35;
    else if (hasHand) score = 20;
  }

  if (FINGER_OR_PROXIMAL_PENALTY.test(lower) && !lower.includes('palm')) {
    score -= 45;
  }

  return score;
}

export function analyzeRigHierarchy(root: THREE.Object3D): {
  bones: BoneInfo[];
  bestBone: THREE.Object3D | null;
  bestLeftBone: THREE.Object3D | null;
} {
  const bonesList: BoneInfo[] = [];
  const allBoneObjects: THREE.Bone[] = [];

  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      allBoneObjects.push(obj as THREE.Bone);
    }
  });

  const useFallbackNodes = allBoneObjects.length === 0;
  const candidateObjects: THREE.Object3D[] = [];

  const walk = (node: THREE.Object3D, depth: number) => {
    const isBone = Boolean((node as THREE.Bone).isBone);
    if (isBone || (useFallbackNodes && node !== root)) {
      const score = scoreRightPalmBone(node.name);
      const leftScore = scoreLeftPalmBone(node.name);
      bonesList.push({
        uuid: node.uuid,
        name: node.name || (isBone ? 'Unnamed_Bone' : 'Unnamed_Node'),
        depth,
        isBone,
        matchScore: score,
        leftMatchScore: leftScore,
        isRightPalmCandidate: score >= 60,
        isLeftPalmCandidate: leftScore >= 60,
      });
      candidateObjects.push(node);
    }
    for (const child of node.children) {
      walk(child, isBone || useFallbackNodes ? depth + 1 : depth);
    }
  };

  walk(root, 0);

  let bestBone: THREE.Object3D | null = null;
  let bestScore = -Infinity;
  let bestLeftBone: THREE.Object3D | null = null;
  let bestLeftScore = -Infinity;

  bonesList.forEach((info, idx) => {
    if (info.matchScore > bestScore) {
      bestScore = info.matchScore;
      bestBone = candidateObjects[idx];
    }
    if (info.leftMatchScore > bestLeftScore) {
      bestLeftScore = info.leftMatchScore;
      bestLeftBone = candidateObjects[idx];
    }
  });

  if (!bestBone && candidateObjects.length > 0) {
    bestBone = candidateObjects[0];
  }
  if (bestLeftBone === bestBone && candidateObjects.length > 1) {
    bestLeftBone = candidateObjects.find((o) => o !== bestBone) ?? null;
  }

  return { bones: bonesList, bestBone, bestLeftBone };
}

export function countGeometryStats(root: THREE.Object3D): {
  meshCount: number;
  skinnedMeshCount: number;
  boneCount: number;
  triangleCount: number;
} {
  let meshCount = 0;
  let skinnedMeshCount = 0;
  let boneCount = 0;
  let triangleCount = 0;

  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      boneCount++;
    }
    if ((obj as THREE.Mesh).isMesh) {
      meshCount++;
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
        skinnedMeshCount++;
      }
      const mesh = obj as THREE.Mesh;
      const geo = mesh.geometry;
      if (geo) {
        if (geo.index) {
          triangleCount += Math.floor(geo.index.count / 3);
        } else if (geo.attributes.position) {
          triangleCount += Math.floor(geo.attributes.position.count / 3);
        }
      }
    }
  });

  return { meshCount, skinnedMeshCount, boneCount, triangleCount };
}

export function prepareLoadedCharacter(
  root: THREE.Object3D,
  maxAnisotropy = 4,
): {
  height: number;
  center: THREE.Vector3;
  box: THREE.Box3;
} {
  root.updateMatrixWorld(true);

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Critical for SkinnedMesh: prevents limbs from vanishing during animations
      mesh.frustumCulled = false;

      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of materials) {
        if (!mat) continue;
        const stdMat = mat as THREE.MeshStandardMaterial;
        if (stdMat.map) stdMat.map.anisotropy = maxAnisotropy;
        if (stdMat.normalMap) stdMat.normalMap.anisotropy = maxAnisotropy;
        if (stdMat.roughnessMap) stdMat.roughnessMap.anisotropy = maxAnisotropy;
        if (stdMat.metalnessMap) stdMat.metalnessMap.anisotropy = maxAnisotropy;
        stdMat.needsUpdate = true;
      }
    }
  });

  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) {
    box.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1.8, 0.5));
  }

  // Ground character cleanly at Y = 0 if its feet are offset
  if (Math.abs(box.min.y) > 0.001) {
    root.position.y -= box.min.y;
    root.updateMatrixWorld(true);
    box.setFromObject(root);
  }

  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const height = Math.max(size.y, 0.1);

  return { height, center, box };
}

let propNamespaceCounter = 0;

export function prepareItemForSocket(
  itemRoot: THREE.Object3D,
  maxAnisotropy = 4,
): {
  size: THREE.Vector3;
  maxDim: number;
  meshCount: number;
  triangleCount: number;
} {
  const nsPrefix = `PalmProp_${++propNamespaceCounter}_`;
  itemRoot.updateMatrixWorld(true);

  itemRoot.traverse((obj) => {
    // Namespace prop node names so the character's AnimationMixer never accidentally
    // binds bone tracks to a prop node that happens to share a name (e.g. "Root", "Armature", "Mesh").
    if (obj !== itemRoot && obj.name && !obj.name.startsWith('PalmProp_')) {
      obj.name = `${nsPrefix}${obj.name}`;
    }

    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;

      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of materials) {
        if (!mat) continue;
        const stdMat = mat as THREE.MeshStandardMaterial;
        if (stdMat.map) stdMat.map.anisotropy = maxAnisotropy;
        stdMat.needsUpdate = true;
      }
    }
  });

  const box = new THREE.Box3().setFromObject(itemRoot);
  const size = box.isEmpty() ? new THREE.Vector3(0.2, 0.2, 0.2) : box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const stats = countGeometryStats(itemRoot);

  return {
    size,
    maxDim,
    meshCount: stats.meshCount,
    triangleCount: stats.triangleCount,
  };
}

export function computeAutoFitScale(
  itemMaxDim: number,
  characterHeight: number,
  bone: THREE.Object3D | null,
): number {
  let boneWorldScale = 1;
  if (bone) {
    const worldScaleVec = new THREE.Vector3();
    bone.updateWorldMatrix(true, false);
    bone.getWorldScale(worldScaleVec);
    boneWorldScale = Math.max((worldScaleVec.x + worldScaleVec.y + worldScaleVec.z) / 3, 0.0001);
  }

  // Target ~38% of character height in world space for typical hand props
  const targetWorldDim = characterHeight * 0.38;
  const rawScale = targetWorldDim / (Math.max(itemMaxDim, 0.0001) * boneWorldScale);

  // If item is already close to target size (within 25%), keep clean 1.0
  if (rawScale > 0.78 && rawScale < 1.28) {
    return 1;
  }

  return Number(THREE.MathUtils.clamp(rawScale, 0.001, 500).toFixed(4));
}

export function getGripPresetTransform(
  preset: GripPresetId,
  baseScale: number,
): SocketTransform {
  const s: [number, number, number] = [baseScale, baseScale, baseScale];
  switch (preset) {
    case 'sword-grip':
      return {
        position: [0, 0, 0.02],
        rotationDeg: [90, 0, 0],
        scale: s,
        uniformScale: true,
      };
    case 'staff-grip':
      return {
        position: [0, -0.04, 0.01],
        rotationDeg: [80, 0, 0],
        scale: s,
        uniformScale: true,
      };
    case 'tool-grip':
      return {
        position: [0, 0.02, 0.03],
        rotationDeg: [45, 0, 0],
        scale: s,
        uniformScale: true,
      };
    case 'shield-mount':
      return {
        position: [0.05, 0, 0],
        rotationDeg: [0, 90, 0],
        scale: s,
        uniformScale: true,
      };
    case 'palm-center':
    default:
      return {
        position: [0, 0, 0],
        rotationDeg: [0, 0, 0],
        scale: s,
        uniformScale: true,
      };
  }
}

export function applySocketTransform(
  obj: THREE.Object3D,
  transform: SocketTransform,
): void {
  obj.position.set(transform.position[0], transform.position[1], transform.position[2]);
  obj.rotation.set(
    THREE.MathUtils.degToRad(transform.rotationDeg[0]),
    THREE.MathUtils.degToRad(transform.rotationDeg[1]),
    THREE.MathUtils.degToRad(transform.rotationDeg[2]),
  );
  obj.scale.set(transform.scale[0], transform.scale[1], transform.scale[2]);
  obj.updateMatrix();
}

export function readSocketTransform(obj: THREE.Object3D, prevUniform: boolean): SocketTransform {
  const r2 = (n: number) => Math.round(n * 1000) / 1000;
  const d1 = (rad: number) => Math.round(THREE.MathUtils.radToDeg(rad) * 10) / 10;
  return {
    position: [r2(obj.position.x), r2(obj.position.y), r2(obj.position.z)],
    rotationDeg: [d1(obj.rotation.x), d1(obj.rotation.y), d1(obj.rotation.z)],
    scale: [r2(obj.scale.x), r2(obj.scale.y), r2(obj.scale.z)],
    uniformScale: prevUniform,
  };
}

/**
 * 20 Nov: a grip worked out from the rig itself, so a sword sits in the closed fist on any humanoid (Mixamo, Meshy,
 * Unity-style), not only the built-in rigs the fixed presets were tuned on. In the hand bone's own space:
 *   fingers  hand -> middle-finger base
 *   blade    the thumb side of the fist, square to the fingers (a fist holds the grip across the palm and the
 *            blade comes out by the thumb)
 * The prop's +Y (blade) goes along `blade`, its +X (crossguard, blade edges) along the fingers, and the grip sits
 * in the palm, about halfway to the knuckles. Returns null when the hand has no finger and thumb bones.
 */
export function computeRigGripTransform(hand: THREE.Object3D | null, scale = 1): SocketTransform | null {
  if (!hand) return null;
  const kids = hand.children;
  const middle = kids.find((c) => /middle/i.test(c.name)) ?? kids.find((c) => /index|ring/i.test(c.name));
  const thumb = kids.find((c) => /thumb/i.test(c.name));
  if (!middle || !thumb) return null;
  const toKnuckles = middle.position.clone();
  if (toKnuckles.lengthSq() < 1e-10) return null;
  const fingers = toKnuckles.clone().normalize();
  const t = thumb.position.clone();
  if (t.lengthSq() < 1e-10) return null;
  t.normalize();
  const blade = t.sub(fingers.clone().multiplyScalar(t.dot(fingers)));
  if (blade.lengthSq() < 1e-6) return null;
  blade.normalize();
  const x = fingers.clone();
  const z = new THREE.Vector3().crossVectors(x, blade).normalize();
  x.crossVectors(blade, z).normalize();
  const euler = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, blade, z), 'XYZ');
  const grip = toKnuckles.multiplyScalar(0.5);
  const deg = (r: number) => Number(THREE.MathUtils.radToDeg(r).toFixed(1));
  const r4 = (v: number) => Number(v.toFixed(4));
  return {
    position: [r4(grip.x), r4(grip.y), r4(grip.z)],
    rotationDeg: [deg(euler.x), deg(euler.y), deg(euler.z)],
    scale: [scale, scale, scale],
    uniformScale: true,
  };
}
