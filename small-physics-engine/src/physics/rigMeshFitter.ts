import * as THREE from 'three';
import { BoneFitEntry, RigMeshFitSummary } from '../types/workbench';
import { VANGUARD_BONE_COLLIDERS } from './simulationSolvers';

export type BoneFitMethod = 'skin-weights' | 'bone-children' | 'spatial-zone' | 'estimated';

export interface FittedBoneVolume {
  slotId: string;
  bone: THREE.Object3D | null;
  boneName: string;
  localCenter: THREE.Vector3;
  localHalfExtents: THREE.Vector3;
  boneWorldScale: THREE.Vector3;
  localAxisQuat: THREE.Quaternion;
  capsuleRadius: number;
  capsuleLength: number;
  worldCenter: THREE.Vector3;
  worldHalfExtents: THREE.Vector3;
  localPoints: Float32Array;
  vertexCount: number;
  autoFitted: boolean;
  fitMethod: BoneFitMethod;
}

export interface CharacterElementAnchors {
  capeWorldPos: THREE.Vector3;
  plumeWorldPos: THREE.Vector3;
  tasselWorldPos: THREE.Vector3;
  rightHandWorldPos: THREE.Vector3;
  leftHandWorldPos: THREE.Vector3;
  backSurfaceWorldPos: THREE.Vector3;
  chestSurfaceWorldPos: THREE.Vector3;
  headTopWorldPos: THREE.Vector3;
  pelvisSideWorldPos: THREE.Vector3;
}

export interface RigMeshFitResult {
  volumes: Map<string, FittedBoneVolume>;
  summary: RigMeshFitSummary;
  boneWorldBounds: Map<string, { center: THREE.Vector3; halfExtents: THREE.Vector3 }>;
  discoveredBones: Record<string, THREE.Object3D>;
  elementAnchors: CharacterElementAnchors;
  characterWorldBox: THREE.Box3;
}

const _v = new THREE.Vector3();
const _vLocal = new THREE.Vector3();
const _invBoneMat = new THREE.Matrix4();
const _upY = new THREE.Vector3(0, 1, 0);
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);
const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();

/**
 * Expected normalized anatomical anchor targets.
 * `side`: +1 means character's LEFT side, -1 means character's RIGHT side, 0 means centerline.
 * Actual world X sign is multiplied by detected `leftSign` (+1 for glTF/Mixamo facing +Z,
 * -1 for procedural rigs with left at -X).
 */
const ANATOMICAL_SLOT_TARGETS: Record<
  string,
  { lateralOffset: number; ny: number; side: -1 | 0 | 1 }
> = {
  head: { lateralOffset: 0, ny: 0.89, side: 0 },
  chest: { lateralOffset: 0, ny: 0.72, side: 0 },
  spine: { lateralOffset: 0, ny: 0.59, side: 0 },
  pelvis: { lateralOffset: 0, ny: 0.49, side: 0 },
  l_upper_arm: { lateralOffset: 0.29, ny: 0.72, side: 1 },
  l_forearm: { lateralOffset: 0.41, ny: 0.54, side: 1 },
  r_upper_arm: { lateralOffset: 0.29, ny: 0.72, side: -1 },
  r_forearm: { lateralOffset: 0.41, ny: 0.54, side: -1 },
  l_thigh: { lateralOffset: 0.14, ny: 0.36, side: 1 },
  l_shin: { lateralOffset: 0.14, ny: 0.14, side: 1 },
  r_thigh: { lateralOffset: 0.14, ny: 0.36, side: -1 },
  r_shin: { lateralOffset: 0.14, ny: 0.14, side: -1 },
};

/**
 * Walks up the bone ancestor chain to find which mapped humanoid slot owns a given bone.
 * Ensures vertices weighted to fingers, visor, ears, jaw, or toes contribute cleanly
 * to their parent limb/head collider volume.
 */
function resolveSlotForBone(
  bone: THREE.Object3D | null,
  boneToSlot: Map<THREE.Object3D, string>
): string | null {
  let cur: THREE.Object3D | null = bone;
  let guard = 0;
  while (cur && guard < 28) {
    const slot = boneToSlot.get(cur);
    if (slot) return slot;
    cur = cur.parent;
    guard++;
  }
  return null;
}

/**
 * Detects whether the character's anatomical LEFT side lies on +X (standard glTF/Mixamo/Blender
 * facing +Z) or -X (procedural rigs).
 */
function detectCharacterLeftSign(
  mappedBones: Record<string, THREE.Object3D>,
  charCenterX: number
): 1 | -1 {
  const leftKeys = ['l_upper_arm', 'l_forearm', 'l_hand', 'l_thigh', 'l_shin'];
  const rightKeys = ['r_upper_arm', 'r_forearm', 'r_hand', 'r_thigh', 'r_shin'];
  let votes = 0;
  for (const k of leftKeys) {
    const b = mappedBones[k];
    if (b) {
      b.getWorldPosition(_tmpPos);
      if (Math.abs(_tmpPos.x - charCenterX) > 0.03) {
        votes += _tmpPos.x > charCenterX ? 1 : -1;
      }
    }
  }
  for (const k of rightKeys) {
    const b = mappedBones[k];
    if (b) {
      b.getWorldPosition(_tmpPos);
      if (Math.abs(_tmpPos.x - charCenterX) > 0.03) {
        votes += _tmpPos.x < charCenterX ? 1 : -1;
      }
    }
  }
  return votes < 0 ? -1 : 1;
}

/**
 * Classifies a world-space vertex into an anatomical humanoid slot using normalized coordinates
 * inside the character's actual visible 3D bounding box.
 */
function classifyVertexByAnatomicalZone(
  v: THREE.Vector3,
  charBox: THREE.Box3,
  leftSign: 1 | -1
): string {
  const size = charBox.getSize(_tmpScale);
  const h = Math.max(size.y, 0.01);
  const w = Math.max(size.x, 0.01);
  const cx = (charBox.min.x + charBox.max.x) * 0.5;
  const ny = (v.y - charBox.min.y) / h;
  const nx = (v.x - cx) / w; // roughly [-0.5, 0.5]

  if (ny >= 0.80) return 'head';

  const isLeft = nx * leftSign >= 0;
  const side = isLeft ? 'l' : 'r';

  // Arms occupy the lateral flanks above the hip line
  const torsoHalfNorm = 0.215;
  if (ny >= 0.44 && Math.abs(nx) > torsoHalfNorm) {
    const isDistal = ny < 0.62 || Math.abs(nx) > 0.34;
    return isDistal ? `${side}_forearm` : `${side}_upper_arm`;
  }

  if (ny >= 0.63) return 'chest';
  if (ny >= 0.53) return 'spine';
  if (ny >= 0.43) return 'pelvis';

  return ny >= 0.23 ? `${side}_thigh` : `${side}_shin`;
}

/**
 * Computes an exact enclosing bounding box (or gentle IQR/percentile trim only if explicitly requested).
 */
function computeEnclosingBox(points: THREE.Vector3[], trimFrac = 0): THREE.Box3 {
  const box = new THREE.Box3();
  if (points.length === 0) return box;

  if (trimFrac <= 0 || points.length < 32) {
    for (const p of points) box.expandByPoint(p);
    return box;
  }

  const xs = new Float32Array(points.length);
  const ys = new Float32Array(points.length);
  const zs = new Float32Array(points.length);
  for (let i = 0; i < points.length; i++) {
    xs[i] = points[i].x;
    ys[i] = points[i].y;
    zs[i] = points[i].z;
  }
  xs.sort();
  ys.sort();
  zs.sort();

  const lo = Math.min(Math.floor(points.length * trimFrac), points.length - 1);
  const hi = Math.max(lo, Math.min(points.length - 1, Math.ceil(points.length * (1 - trimFrac)) - 1));
  box.min.set(xs[lo], ys[lo], zs[lo]);
  box.max.set(xs[hi], ys[hi], zs[hi]);
  return box;
}

/**
 * Recursively collects ONLY true character geometry meshes, strictly skipping helpers,
 * attached equipment/weapons/shields, and hidden child subtrees (while allowing root itself
 * to be temporarily hidden when called from another workbench tab).
 */
function collectCharacterMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  const visit = (node: THREE.Object3D, isRoot: boolean) => {
    if (!isRoot) {
      if (node.userData.isHelper || node.userData.isEquipment || !node.visible) return;
    }
    if (node instanceof THREE.Mesh) {
      meshes.push(node);
    }
    for (let i = 0; i < node.children.length; i++) {
      visit(node.children[i], false);
    }
  };
  visit(root, true);
  return meshes;
}

/**
 * Maps a character's ACTUAL rendered 3D mesh vertices onto its skeleton rig using Three.js's
 * exact CPU skinning (`SkinnedMesh.getVertexPosition`), directional Left/Right auto-detection,
 * spatial bone discovery for non-standard rigs, and anatomical zone slicing for unrigged meshes.
 */
export function fitCharacterMeshToRig(
  characterRoot: THREE.Object3D,
  mappedBones: Record<string, THREE.Object3D>,
  allBones: THREE.Bone[],
  allowSpatialBoneDiscovery = true
): RigMeshFitResult {
  characterRoot.updateMatrixWorld(true);

  const charMeshes = collectCharacterMeshes(characterRoot);

  // Ensure every SkinnedMesh has up-to-date boneMatrices & bindMatrixInverse BEFORE skinning!
  for (const obj of charMeshes) {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const sm = obj as THREE.SkinnedMesh;
      sm.updateMatrixWorld(true);
      sm.skeleton?.update();
    }
  }

  // Pass 1: Extract exact visible world-space vertices + dominant bone & weight
  interface SampledVertex {
    worldPos: THREE.Vector3;
    dominantBone: THREE.Bone | null;
    dominantWeight: number;
    parentObj: THREE.Object3D;
    isSkinned: boolean;
  }

  const sampledVertices: SampledVertex[] = [];
  const characterWorldBox = new THREE.Box3();

  for (const obj of charMeshes) {
    const geom = obj.geometry as THREE.BufferGeometry | undefined;
    if (!geom) continue;
    const posAttr = geom.attributes.position as THREE.BufferAttribute | undefined;
    if (!posAttr || posAttr.count === 0) continue;

    const isSkinned = (obj as THREE.SkinnedMesh).isSkinnedMesh === true;
    const skinnedMesh = isSkinned ? (obj as THREE.SkinnedMesh) : null;
    const skinIdxAttr = geom.attributes.skinIndex as THREE.BufferAttribute | undefined;
    const skinWgtAttr = geom.attributes.skinWeight as THREE.BufferAttribute | undefined;
    const skelBones = skinnedMesh?.skeleton?.bones;
    const hasSkinning = Boolean(
      isSkinned && skinnedMesh && skinIdxAttr && skinWgtAttr && skelBones && skelBones.length > 0
    );

    const stride = posAttr.count > 12000 ? Math.ceil(posAttr.count / 12000) : 1;

    for (let i = 0; i < posAttr.count; i += stride) {
      if (hasSkinning && skinnedMesh) {
        // Exact Three.js vertex position (includes morph targets + full 4-bone weighted skinning!)
        skinnedMesh.getVertexPosition(i, _v);
      } else {
        _v.fromBufferAttribute(posAttr, i);
      }
      _v.applyMatrix4(obj.matrixWorld);

      if (!Number.isFinite(_v.x) || !Number.isFinite(_v.y) || !Number.isFinite(_v.z)) continue;

      const worldPos = _v.clone();
      characterWorldBox.expandByPoint(worldPos);

      let dominantBone: THREE.Bone | null = null;
      let dominantWeight = 0;
      if (hasSkinning && skinIdxAttr && skinWgtAttr && skelBones) {
        let bestIdx = -1;
        for (let k = 0; k < 4; k++) {
          const w = skinWgtAttr.getComponent(i, k);
          if (w > dominantWeight) {
            dominantWeight = w;
            bestIdx = Math.round(skinIdxAttr.getComponent(i, k));
          }
        }
        if (bestIdx >= 0 && bestIdx < skelBones.length && dominantWeight >= 0.15) {
          dominantBone = skelBones[bestIdx];
        }
      }

      sampledVertices.push({
        worldPos,
        dominantBone,
        dominantWeight,
        parentObj: obj,
        isSkinned: hasSkinning,
      });
    }
  }

  if (characterWorldBox.isEmpty()) {
    characterWorldBox.set(new THREE.Vector3(-0.4, 0, -0.25), new THREE.Vector3(0.4, 1.82, 0.25));
  }

  const charSize = characterWorldBox.getSize(new THREE.Vector3());
  const charCenter = characterWorldBox.getCenter(new THREE.Vector3());
  const leftSign = detectCharacterLeftSign(mappedBones, charCenter.x);

  // Pass 2: Spatial bone discovery for any humanoid slot missing from regex matching
  const discoveredBones: Record<string, THREE.Object3D> = { ...mappedBones };
  const physicsSlotIds = VANGUARD_BONE_COLLIDERS.map((c) => c.id);

  if (allowSpatialBoneDiscovery && allBones.length > 0) {
    const h = Math.max(charSize.y, 0.01);
    const w = Math.max(charSize.x, 0.01);
    const usedBones = new Set<THREE.Object3D>(Object.values(discoveredBones));

    // Only consider bones that actually own vertices or are non-leaf structural bones
    const boneVertexCounts = new Map<THREE.Object3D, number>();
    for (const sv of sampledVertices) {
      if (sv.dominantBone) {
        boneVertexCounts.set(sv.dominantBone, (boneVertexCounts.get(sv.dominantBone) ?? 0) + 1);
      }
    }

    const boneCoords = allBones.map((b) => {
      const wp = b.getWorldPosition(new THREE.Vector3());
      return {
        bone: b,
        nx: (wp.x - charCenter.x) / w,
        ny: (wp.y - characterWorldBox.min.y) / h,
        nameLower: b.name.toLowerCase(),
        vCount: boneVertexCounts.get(b) ?? 0,
      };
    });

    for (const slotId of physicsSlotIds) {
      if (discoveredBones[slotId]) continue;
      const target = ANATOMICAL_SLOT_TARGETS[slotId];
      if (!target) continue;

      const targetNx = target.side === 0 ? 0 : target.side * leftSign * target.lateralOffset;
      let bestBone: THREE.Bone | null = null;
      let bestScore = Infinity;

      for (const bc of boneCoords) {
        if (usedBones.has(bc.bone)) continue;
        if (
          /finger|thumb|index|middle|ring|pinky|toe|eye|jaw|hair|cloth|ik|pole|target|end|nub|roll|twist|clavicle|collar/i.test(
            bc.nameLower
          )
        ) {
          continue;
        }
        // Respect anatomical Left/Right side using detected leftSign!
        if (target.side !== 0) {
          const expectedSign = target.side * leftSign;
          if (bc.nx * expectedSign < 0.02) continue;
        } else if (Math.abs(bc.nx) > 0.16) {
          continue;
        }

        const dx = bc.nx - targetNx;
        const dy = (bc.ny - target.ny) * 1.45;
        // Prefer bones that actually have skinned vertices weighted to them
        const weightBonus = bc.vCount >= 8 ? 0 : 0.04;
        const distSq = dx * dx + dy * dy + weightBonus;
        if (distSq < bestScore && distSq < 0.11) {
          bestScore = distSq;
          bestBone = bc.bone;
        }
      }

      if (bestBone) {
        discoveredBones[slotId] = bestBone;
        usedBones.add(bestBone);
      }
    }
  }

  // Build reverse lookup: Bone -> physics slot ID
  const boneToSlot = new Map<THREE.Object3D, string>();
  for (const slotId of physicsSlotIds) {
    const bone = discoveredBones[slotId];
    if (bone) boneToSlot.set(bone, slotId);
  }

  // Pass 3: Assign every sampled vertex to its exact bone slot
  const slotStrongPoints = new Map<string, THREE.Vector3[]>();
  const slotAllPoints = new Map<string, THREE.Vector3[]>();
  const slotMethodCounts = new Map<string, { skin: number; child: number; zone: number }>();
  physicsSlotIds.forEach((id) => {
    slotStrongPoints.set(id, []);
    slotAllPoints.set(id, []);
    slotMethodCounts.set(id, { skin: 0, child: 0, zone: 0 });
  });

  const rawBonePoints = new Map<string, THREE.Vector3[]>();
  let boundVertices = 0;

  for (const sv of sampledVertices) {
    let chosenSlot: string | null = null;
    let method: 'skin' | 'child' | 'zone' = 'zone';

    if (sv.isSkinned && sv.dominantBone) {
      let list = rawBonePoints.get(sv.dominantBone.name);
      if (!list) {
        list = [];
        rawBonePoints.set(sv.dominantBone.name, list);
      }
      list.push(sv.worldPos);

      chosenSlot = resolveSlotForBone(sv.dominantBone, boneToSlot);
      if (chosenSlot) method = 'skin';
    } else if (!sv.isSkinned) {
      chosenSlot = resolveSlotForBone(sv.parentObj, boneToSlot);
      if (chosenSlot) method = 'child';
    }

    if (!chosenSlot) {
      chosenSlot = classifyVertexByAnatomicalZone(sv.worldPos, characterWorldBox, leftSign);
      method = 'zone';
    }

    if (chosenSlot) {
      slotAllPoints.get(chosenSlot)?.push(sv.worldPos);
      // For skinned meshes, keep high-confidence dominant vertices (>= 0.40) separate so seam bleed
      // from adjacent bones doesn't stretch boxes, while preserving 100% of true limb/head vertices!
      if (method !== 'skin' || sv.dominantWeight >= 0.4) {
        slotStrongPoints.get(chosenSlot)?.push(sv.worldPos);
      }
      const counts = slotMethodCounts.get(chosenSlot);
      if (counts) counts[method]++;
      boundVertices++;
    }
  }

  // Compute world bounds for every raw bone name (used for Equipment Auto-Fit to Mesh Surface)
  const boneWorldBounds = new Map<string, { center: THREE.Vector3; halfExtents: THREE.Vector3 }>();
  rawBonePoints.forEach((pts, name) => {
    if (pts.length < 3) return;
    const box = computeEnclosingBox(pts, 0);
    boneWorldBounds.set(name, {
      center: box.getCenter(new THREE.Vector3()),
      halfExtents: box.getSize(new THREE.Vector3()).multiplyScalar(0.5),
    });
  });

  // Pass 4: Build tight bone-local boxes & capsules for all 12 humanoid slots
  const volumes = new Map<string, FittedBoneVolume>();
  const fitEntries: BoneFitEntry[] = [];
  let mappedSlotCount = 0;

  for (const spec of VANGUARD_BONE_COLLIDERS) {
    const bone = discoveredBones[spec.id] ?? null;
    const strongPts = slotStrongPoints.get(spec.id) ?? [];
    const allPts = slotAllPoints.get(spec.id) ?? [];
    // Use strong-weight vertices when plentiful; fall back to all slot vertices if sparse
    const pts = strongPts.length >= 6 ? strongPts : allPts;
    const counts = slotMethodCounts.get(spec.id) ?? { skin: 0, child: 0, zone: 0 };

    let autoFitted = false;
    let fitMethod: BoneFitMethod = 'estimated';

    const worldCenter = new THREE.Vector3();
    const worldHalfExtents = new THREE.Vector3(
      spec.radius,
      spec.length * 0.5 + spec.radius,
      spec.radius
    );
    const localCenter = new THREE.Vector3();
    const localHalfExtents = new THREE.Vector3(
      spec.radius,
      spec.length * 0.5 + spec.radius,
      spec.radius
    );
    const boneWorldScale = new THREE.Vector3(1, 1, 1);
    const localAxisQuat = new THREE.Quaternion();
    let capsuleRadius = spec.radius;
    let capsuleLength = spec.length;
    let localPoints = new Float32Array(0);

    if (bone) {
      bone.matrixWorld.decompose(_tmpPos, _tmpQuat, boneWorldScale);
      boneWorldScale.set(
        Math.max(Math.abs(boneWorldScale.x), 0.0001),
        Math.max(Math.abs(boneWorldScale.y), 0.0001),
        Math.max(Math.abs(boneWorldScale.z), 0.0001)
      );
    }

    const avgScale = (boneWorldScale.x + boneWorldScale.y + boneWorldScale.z) / 3;

    if (pts.length >= 4) {
      autoFitted = true;
      mappedSlotCount++;
      if (counts.skin >= counts.child && counts.skin >= counts.zone && counts.skin > 0) {
        fitMethod = 'skin-weights';
      } else if (counts.child >= counts.zone && counts.child > 0) {
        fitMethod = 'bone-children';
      } else {
        fitMethod = 'spatial-zone';
      }

      // 1. Exact enclosing World AABB (0% trim so visor/helmet/nose/boots NEVER poke out of the box!)
      const worldBox = computeEnclosingBox(pts, 0);
      worldBox.getCenter(worldCenter);
      worldBox.getSize(worldHalfExtents).multiplyScalar(0.5);

      worldHalfExtents.set(
        THREE.MathUtils.clamp(worldHalfExtents.x, 0.04, 0.45),
        THREE.MathUtils.clamp(worldHalfExtents.y, 0.04, 0.48),
        THREE.MathUtils.clamp(worldHalfExtents.z, 0.04, 0.45)
      );

      let localPtsForHull: THREE.Vector3[] = pts;
      if (bone) {
        // 2. Transform exact visible world points into bone-local space!
        _invBoneMat.copy(bone.matrixWorld).invert();
        const localPts: THREE.Vector3[] = new Array(pts.length);
        for (let i = 0; i < pts.length; i++) {
          localPts[i] = _vLocal.copy(pts[i]).applyMatrix4(_invBoneMat).clone();
        }
        const localBox = computeEnclosingBox(localPts, 0);
        localBox.getCenter(localCenter);
        localBox.getSize(localHalfExtents).multiplyScalar(0.5);

        localHalfExtents.set(
          THREE.MathUtils.clamp(localHalfExtents.x, 0.032 / boneWorldScale.x, 0.48 / boneWorldScale.x),
          THREE.MathUtils.clamp(localHalfExtents.y, 0.032 / boneWorldScale.y, 0.52 / boneWorldScale.y),
          THREE.MathUtils.clamp(localHalfExtents.z, 0.032 / boneWorldScale.z, 0.48 / boneWorldScale.z)
        );
        localPtsForHull = localPts;
      } else {
        localCenter.copy(worldCenter);
        localHalfExtents.copy(worldHalfExtents);
      }

      // Store up to 240 bone-local points centered at localCenter for fast per-bone Convex Hull generation
      const hullStride = localPtsForHull.length > 240 ? Math.ceil(localPtsForHull.length / 240) : 1;
      const sampleCount = Math.ceil(localPtsForHull.length / hullStride);
      localPoints = new Float32Array(sampleCount * 3);
      let outIdx = 0;
      for (let i = 0; i < localPtsForHull.length && outIdx < sampleCount; i += hullStride) {
        const p = localPtsForHull[i];
        localPoints[outIdx * 3] = p.x - localCenter.x;
        localPoints[outIdx * 3 + 1] = p.y - localCenter.y;
        localPoints[outIdx * 3 + 2] = p.z - localCenter.z;
        outIdx++;
      }

      // 3. Fit capsule axis & radius tightly inside the fitted box
      const sx = localHalfExtents.x * 2;
      const sy = localHalfExtents.y * 2;
      const sz = localHalfExtents.z * 2;

      let major = sy;
      let minorA = sx;
      let minorB = sz;
      if (sx >= sy && sx >= sz) {
        major = sx;
        minorA = sy;
        minorB = sz;
        localAxisQuat.setFromUnitVectors(_upY, _axisX);
      } else if (sz >= sx && sz >= sy) {
        major = sz;
        minorA = sx;
        minorB = sy;
        localAxisQuat.setFromUnitVectors(_upY, _axisZ);
      } else {
        localAxisQuat.identity();
      }

      const rawRadiusLocal = Math.max((minorA + minorB) * 0.24, Math.min(minorA, minorB) * 0.45);
      capsuleRadius = THREE.MathUtils.clamp(rawRadiusLocal, 0.035 / avgScale, 0.34 / avgScale);
      capsuleLength = Math.max(0.01 / avgScale, major - capsuleRadius * 1.85);

      if (bone) {
        boneWorldBounds.set(bone.name, {
          center: worldCenter.clone(),
          halfExtents: worldHalfExtents.clone(),
        });
      }
      boneWorldBounds.set(spec.id, {
        center: worldCenter.clone(),
        halfExtents: worldHalfExtents.clone(),
      });
    } else if (bone) {
      mappedSlotCount++;
      bone.getWorldPosition(worldCenter);
      localCenter.set(0, 0, 0);
      localHalfExtents.set(
        spec.radius / boneWorldScale.x,
        (spec.length * 0.5 + spec.radius) / boneWorldScale.y,
        spec.radius / boneWorldScale.z
      );
      capsuleRadius = spec.radius / avgScale;
      capsuleLength = spec.length / avgScale;
    } else {
      const target = ANATOMICAL_SLOT_TARGETS[spec.id] ?? { lateralOffset: 0, ny: 0.5, side: 0 };
      const nx = target.side === 0 ? 0 : target.side * leftSign * target.lateralOffset;
      worldCenter.set(
        charCenter.x + nx * charSize.x,
        characterWorldBox.min.y + target.ny * charSize.y,
        charCenter.z
      );
      localCenter.copy(worldCenter);
    }

    const boxSizeWorldM: [number, number, number] = [
      Math.round(localHalfExtents.x * boneWorldScale.x * 2000),
      Math.round(localHalfExtents.y * boneWorldScale.y * 2000),
      Math.round(localHalfExtents.z * boneWorldScale.z * 2000),
    ];

    volumes.set(spec.id, {
      slotId: spec.id,
      bone,
      boneName: bone?.name ?? (fitMethod === 'spatial-zone' ? 'Mesh Zone' : 'Unmapped'),
      localCenter,
      localHalfExtents,
      boneWorldScale,
      localAxisQuat,
      capsuleRadius,
      capsuleLength,
      worldCenter,
      worldHalfExtents,
      localPoints,
      vertexCount: pts.length,
      autoFitted,
      fitMethod,
    });

    fitEntries.push({
      slotId: spec.id,
      slotLabel: spec.name,
      boneName: bone?.name ?? null,
      vertexCount: pts.length,
      radiusM: Math.round(capsuleRadius * avgScale * 1000) / 1000,
      lengthM: Math.round(capsuleLength * avgScale * 1000) / 1000,
      boxSizeMm: boxSizeWorldM,
      fitMethod,
      autoFitted,
    });
  }

  // Pass 5: Compute exact surface anchors for Equipment & Secondary Motion elements
  const chestVol = volumes.get('chest');
  const headVol = volumes.get('head');
  const pelvisVol = volumes.get('pelvis');
  const rForeVol = volumes.get('r_forearm');
  const lForeVol = volumes.get('l_forearm');

  const chestC = chestVol?.worldCenter ?? new THREE.Vector3(0, 1.32, 0);
  const chestH = chestVol?.worldHalfExtents ?? new THREE.Vector3(0.2, 0.16, 0.14);
  const headC = headVol?.worldCenter ?? new THREE.Vector3(0, 1.66, 0);
  const headH = headVol?.worldHalfExtents ?? new THREE.Vector3(0.14, 0.14, 0.14);
  const pelvisC = pelvisVol?.worldCenter ?? new THREE.Vector3(0, 0.94, 0);
  const pelvisH = pelvisVol?.worldHalfExtents ?? new THREE.Vector3(0.16, 0.11, 0.12);

  const rHandPos = discoveredBones.r_hand
    ? discoveredBones.r_hand.getWorldPosition(new THREE.Vector3())
    : rForeVol
      ? rForeVol.worldCenter.clone().add(new THREE.Vector3(0, -rForeVol.worldHalfExtents.y * 0.85, 0.03))
      : new THREE.Vector3(-0.36 * leftSign, 0.94, 0.06);

  const lHandPos = discoveredBones.l_hand
    ? discoveredBones.l_hand.getWorldPosition(new THREE.Vector3())
    : lForeVol
      ? lForeVol.worldCenter.clone().add(new THREE.Vector3(0, -lForeVol.worldHalfExtents.y * 0.85, 0.03))
      : new THREE.Vector3(0.36 * leftSign, 0.94, 0.06);

  const elementAnchors: CharacterElementAnchors = {
    capeWorldPos: new THREE.Vector3(chestC.x, chestC.y + chestH.y * 0.55, chestC.z - chestH.z - 0.015),
    plumeWorldPos: new THREE.Vector3(headC.x, headC.y + headH.y + 0.01, headC.z - headH.z * 0.25),
    tasselWorldPos: new THREE.Vector3(pelvisC.x - pelvisH.x - 0.015, pelvisC.y - pelvisH.y * 0.2, pelvisC.z + 0.02),
    rightHandWorldPos: rHandPos,
    leftHandWorldPos: lHandPos,
    backSurfaceWorldPos: new THREE.Vector3(chestC.x, chestC.y + chestH.y * 0.1, chestC.z - chestH.z - 0.03),
    chestSurfaceWorldPos: new THREE.Vector3(chestC.x, chestC.y, chestC.z + chestH.z + 0.03),
    headTopWorldPos: new THREE.Vector3(headC.x, headC.y + headH.y + 0.02, headC.z),
    pelvisSideWorldPos: new THREE.Vector3(pelvisC.x + pelvisH.x + 0.03, pelvisC.y, pelvisC.z),
  };

  const totalVertices = sampledVertices.length;
  const coveragePct =
    totalVertices > 0 ? Math.min(100, Math.round((boundVertices / totalVertices) * 1000) / 10) : 0;

  return {
    volumes,
    boneWorldBounds,
    discoveredBones,
    elementAnchors,
    characterWorldBox,
    summary: {
      mappedSlots: mappedSlotCount,
      totalSlots: VANGUARD_BONE_COLLIDERS.length,
      totalBones: allBones.length,
      meshCoveragePct: coveragePct,
      boundVertices,
      totalVertices,
      entries: fitEntries,
      allBoneNames: allBones.map((b) => b.name).filter(Boolean),
    },
  };
}
