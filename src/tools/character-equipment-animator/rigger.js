import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

let nextPointSeq = 1;

export function makeRigPointId() {
  return `rp_${nextPointSeq++}`;
}

/**
 * Generates clean starter rig points inside an unrigged equipment's local bounding box.
 * - For bulky/wearable gear (backpacks, pouches, capes): 5-point rig (root + top + bottom + left + right)
 * - For elongated props (swords, axes, staffs): 3-point chain along the primary axis
 * - For compact props (shields, helmets): 1-point rigid root or 3-point subtle rig
 */
export function createAutoRigPoints(equipmentBox, presetCount = 5) {
  const box = equipmentBox && !equipmentBox.isEmpty()
    ? equipmentBox.clone()
    : new THREE.Box3(new THREE.Vector3(-0.18, -0.22, -0.20), new THREE.Vector3(0.18, 0.22, 0.02));

  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());

  const rootId = makeRigPointId();
  if (presetCount <= 1) {
    return [{
      id: rootId,
      name: 'AB_Equip_Root',
      position: center.clone(),
      parentId: null,
    }];
  }

  // Elongated prop (e.g. sword / staff) -> linear chain along dominant axis
  const dims = [size.x, size.y, size.z];
  const maxDim = Math.max(...dims);
  const minDim = Math.min(...dims);
  if (maxDim > minDim * 3.2 && presetCount !== 5) {
    const axis = size.y >= size.x && size.y >= size.z ? 'y' : (size.x >= size.z ? 'x' : 'z');
    const midId = makeRigPointId();
    const tipId = makeRigPointId();
    const p0 = center.clone(); p0[axis] = box.min[axis] + size[axis] * 0.2;
    const p1 = center.clone();
    const p2 = center.clone(); p2[axis] = box.max[axis] - size[axis] * 0.15;
    return [
      { id: rootId, name: 'AB_Equip_Root', position: p0, parentId: null },
      { id: midId, name: 'AB_Equip_Mid', position: p1, parentId: rootId },
      { id: tipId, name: 'AB_Equip_Tip', position: p2, parentId: midId },
    ];
  }

  // Standard 5-point wearable rig (e.g. backpack, cape, quiver, armour pack)
  const upperId = makeRigPointId();
  const lowerId = makeRigPointId();
  const leftId = makeRigPointId();
  const rightId = makeRigPointId();

  const rootPos = new THREE.Vector3(
    center.x,
    center.y + size.y * 0.03,
    box.max.z - size.z * 0.28,
  );
  const upperPos = new THREE.Vector3(
    center.x,
    box.max.y - size.y * 0.16,
    center.z - size.z * 0.06,
  );
  const lowerPos = new THREE.Vector3(
    center.x,
    box.min.y + size.y * 0.18,
    center.z - size.z * 0.12,
  );
  const leftPos = new THREE.Vector3(
    box.min.x + size.x * 0.16,
    center.y - size.y * 0.06,
    center.z - size.z * 0.08,
  );
  const rightPos = new THREE.Vector3(
    box.max.x - size.x * 0.16,
    center.y - size.y * 0.06,
    center.z - size.z * 0.08,
  );

  return [
    { id: rootId, name: 'AB_Equip_Root', position: rootPos, parentId: null },
    { id: upperId, name: 'AB_Equip_Upper', position: upperPos, parentId: rootId },
    { id: lowerId, name: 'AB_Equip_Lower', position: lowerPos, parentId: rootId },
    { id: leftId, name: 'AB_Equip_Left', position: leftPos, parentId: rootId },
    { id: rightId, name: 'AB_Equip_Right', position: rightPos, parentId: rootId },
  ];
}

/**
 * Extracts read-only rig points from an equipment GLB that already contains a skeleton.
 */
export function extractRigPointsFromSkeleton(equipmentScene) {
  equipmentScene.updateMatrixWorld(true);
  const rootInv = equipmentScene.matrixWorld.clone().invert();
  const bones = [];
  const boneToId = new Map();

  equipmentScene.traverse((o) => {
    if (o.isBone) {
      bones.push(o);
      boneToId.set(o, makeRigPointId());
    }
  });

  const pos = new THREE.Vector3();
  return bones.map((bone, i) => {
    bone.getWorldPosition(pos);
    pos.applyMatrix4(rootInv);
    const parentId = bone.parent && boneToId.has(bone.parent) ? boneToId.get(bone.parent) : null;
    return {
      id: boneToId.get(bone),
      name: bone.name || `Equip_Bone_${i}`,
      position: pos.clone(),
      parentId,
      fromExistingSkeleton: true,
    };
  });
}

/**
 * Closest distance squared from point P to segment AB.
 */
function distSqPointToSegment(px, py, pz, ax, ay, az, bx, by, bz) {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq < 1e-10) {
    const dx = px - ax;
    const dy = py - ay;
    const dz = pz - az;
    return dx * dx + dy * dy + dz * dz;
  }
  let t = ((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + t * abx;
  const cy = ay + t * aby;
  const cz = az + t * abz;
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Builds clean, normalized skinIndex & skinWeight attributes for a geometry
 * in equipment-local space given bone world/local rest positions & segments.
 */
function computeSmoothSkinWeights(geometry, boneSegments, falloffPower = 2.8, softness = 0.08) {
  const posAttr = geometry.getAttribute('position');
  const vCount = posAttr.count;
  const boneCount = boneSegments.length;

  const skinIndices = new Uint16Array(vCount * 4);
  const skinWeights = new Float32Array(vCount * 4);

  const eps = Math.max(1e-5, softness * softness);
  const scores = new Float32Array(boneCount);

  for (let i = 0; i < vCount; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);

    for (let b = 0; b < boneCount; b++) {
      const seg = boneSegments[b];
      const dSq = distSqPointToSegment(
        vx, vy, vz,
        seg.ax, seg.ay, seg.az,
        seg.bx, seg.by, seg.bz,
      );
      scores[b] = 1 / Math.pow(Math.sqrt(dSq + eps), falloffPower);
    }

    // Pick top 4 influencing bones
    const idx = [0, 0, 0, 0];
    const w = [0, 0, 0, 0];
    for (let b = 0; b < boneCount; b++) {
      const s = scores[b];
      if (s > w[3]) {
        w[3] = s;
        idx[3] = b;
        // Bubble up to keep descending
        for (let k = 3; k > 0 && w[k] > w[k - 1]; k--) {
          const tw = w[k - 1]; w[k - 1] = w[k]; w[k] = tw;
          const ti = idx[k - 1]; idx[k - 1] = idx[k]; idx[k] = ti;
        }
      }
    }

    // Normalize & prune negligible weights (< 1.5%)
    let sum = w[0] + w[1] + w[2] + w[3];
    if (sum <= 1e-8) {
      idx[0] = 0; w[0] = 1;
      idx[1] = 0; w[1] = 0;
      idx[2] = 0; w[2] = 0;
      idx[3] = 0; w[3] = 0;
    } else {
      let prunedSum = 0;
      for (let k = 0; k < 4; k++) {
        w[k] /= sum;
        if (k > 0 && w[k] < 0.015) {
          w[k] = 0;
          idx[k] = 0;
        }
        prunedSum += w[k];
      }
      if (prunedSum > 1e-8) {
        for (let k = 0; k < 4; k++) w[k] /= prunedSum;
      } else {
        w[0] = 1; w[1] = 0; w[2] = 0; w[3] = 0;
      }
    }

    const base = i * 4;
    skinIndices[base] = idx[0];
    skinIndices[base + 1] = idx[1];
    skinIndices[base + 2] = idx[2];
    skinIndices[base + 3] = idx[3];

    skinWeights[base] = w[0];
    skinWeights[base + 1] = w[1];
    skinWeights[base + 2] = w[2];
    skinWeights[base + 3] = w[3];
  }

  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
}

function cloneMaterialClean(material) {
  if (Array.isArray(material)) return material.map((m) => m.clone());
  return material ? material.clone() : new THREE.MeshStandardMaterial({ color: 0xcccccc });
}

function bakeGeometryToSpace(mesh, rootInvMatrix) {
  const geo = mesh.geometry.clone();
  // De-interleave if needed so GLTFExporter & skin attributes work cleanly
  const matrix = new THREE.Matrix4().multiplyMatrices(rootInvMatrix, mesh.matrixWorld);
  geo.applyMatrix4(matrix);
  if (!geo.attributes.normal) geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates a working Three.js equipment rig from the source equipment scene + placed rig points.
 *
 * Returns:
 * {
 *   container: THREE.Group,     // Attach directly to the character's equipment socket group
 *   rootBone: THREE.Bone,       // Root bone animated by the secondary-motion spring system
 *   bones: THREE.Bone[],        // Ordered list of equipment bones (index 0 = root)
 *   boneDepths: number[],       // Hierarchy depth per bone (0 = root, 1 = child, ...)
 *   restTransforms: Array<{ position: THREE.Vector3, quaternion: THREE.Quaternion, scale: THREE.Vector3 }>,
 *   mode: 'preserved' | 'rigid' | 'flexible',
 *   weightStatus: string,
 *   skinnedCount: number,
 *   meshCount: number,
 * }
 */
export function buildEquipmentRig(sourceEquipment, rigPoints = [], options = {}) {
  const {
    hasExistingSkeleton = false,
    rigMode = 'auto', // 'auto' | 'rigid' | 'flexible'
  } = options;

  const container = new THREE.Group();
  container.name = 'AB_Equipment_Rig';

  // Case 1: Equipment already has a skeleton -> preserve its skeleton & wrap under an animation root bone
  if (hasExistingSkeleton) {
    const clone = SkeletonUtils.clone(sourceEquipment);
    const rootBone = new THREE.Bone();
    rootBone.name = 'AB_Equip_Root';
    container.add(rootBone);
    rootBone.add(clone);

    const bones = [rootBone];
    const boneDepths = [0];
    let skinnedCount = 0;
    let meshCount = 0;

    clone.traverse((o) => {
      if (o.isMesh) meshCount += 1;
      if (o.isSkinnedMesh) skinnedCount += 1;
      if (o.isBone && o !== rootBone) {
        // Compute depth relative to rootBone
        let d = 1;
        let cur = o.parent;
        while (cur && cur !== rootBone) {
          if (cur.isBone) d += 1;
          cur = cur.parent;
        }
        bones.push(o);
        boneDepths.push(d);
      }
    });

    container.updateMatrixWorld(true);
    const restTransforms = bones.map((b) => ({
      position: b.position.clone(),
      quaternion: b.quaternion.clone(),
      scale: b.scale.clone(),
    }));

    return {
      container,
      rootBone,
      bones,
      boneDepths,
      restTransforms,
      mode: 'preserved',
      weightStatus: 'Preserved',
      skinnedCount,
      meshCount,
    };
  }

  sourceEquipment.updateMatrixWorld(true);
  const rootInv = sourceEquipment.matrixWorld.clone().invert();
  const sourceMeshes = [];
  sourceEquipment.traverse((o) => {
    if (o.isMesh && o.geometry?.attributes?.position) {
      sourceMeshes.push(o);
    }
  });

  // Determine effective mode: Rigid (1 point or explicit 'rigid') vs Flexible (2+ points)
  const effectiveRigid = rigMode === 'rigid' || (rigMode === 'auto' && rigPoints.length <= 1);

  if (effectiveRigid) {
    const rootPos = rigPoints[0]?.position ? rigPoints[0].position.clone() : new THREE.Vector3();
    const rootBone = new THREE.Bone();
    rootBone.name = 'AB_Equip_Root';
    rootBone.position.copy(rootPos);
    container.add(rootBone);

    const offsetGroup = new THREE.Group();
    offsetGroup.name = 'AB_Equip_RigidMeshes';
    offsetGroup.position.copy(rootPos).negate();
    rootBone.add(offsetGroup);

    sourceMeshes.forEach((mesh, idx) => {
      const geo = bakeGeometryToSpace(mesh, rootInv);
      const mat = cloneMaterialClean(mesh.material);
      const rigidMesh = new THREE.Mesh(geo, mat);
      rigidMesh.name = mesh.name || `AB_Equip_Mesh_${idx}`;
      rigidMesh.castShadow = true;
      rigidMesh.receiveShadow = true;
      offsetGroup.add(rigidMesh);
    });

    container.updateMatrixWorld(true);
    return {
      container,
      rootBone,
      bones: [rootBone],
      boneDepths: [0],
      restTransforms: [{
        position: rootBone.position.clone(),
        quaternion: rootBone.quaternion.clone(),
        scale: rootBone.scale.clone(),
      }],
      mode: 'rigid',
      weightStatus: 'Rigid OK',
      skinnedCount: 0,
      meshCount: sourceMeshes.length,
    };
  }

  // Case 3: Flexible multi-bone rig from user's rig points -> real THREE.Bone tree + SkinnedMeshes
  const points = rigPoints.length >= 2 ? rigPoints : createAutoRigPoints(new THREE.Box3().setFromObject(sourceEquipment), 5);
  const ptById = new Map(points.map((p) => [p.id, p]));

  // Ensure valid single root (point 0)
  const rootPoint = points.find((p) => !p.parentId || !ptById.has(p.parentId)) || points[0];
  const boneById = new Map();
  const bones = [];
  const boneDepths = [];
  const orderedPoints = [];

  // BFS topological order so parents are always added before children
  const visited = new Set();
  const queue = [{ pt: rootPoint, depth: 0 }];
  visited.add(rootPoint.id);

  while (queue.length) {
    const { pt, depth } = queue.shift();
    orderedPoints.push({ pt, depth });
    for (const candidate of points) {
      if (!visited.has(candidate.id) && candidate.parentId === pt.id) {
        visited.add(candidate.id);
        queue.push({ pt: candidate, depth: depth + 1 });
      }
    }
  }
  // Any disconnected points attach cleanly to root
  for (const pt of points) {
    if (!visited.has(pt.id)) {
      visited.add(pt.id);
      orderedPoints.push({ pt: { ...pt, parentId: rootPoint.id }, depth: 1 });
    }
  }

  const usedNames = new Set();
  orderedPoints.forEach(({ pt, depth }, idx) => {
    const bone = new THREE.Bone();
    let baseName = idx === 0 ? 'AB_Equip_Root' : (pt.name || `AB_Equip_Bone_${idx}`);
    baseName = baseName.replace(/[^A-Za-z0-9_]/g, '_');
    let finalName = baseName;
    let suffix = 2;
    while (usedNames.has(finalName)) {
      finalName = `${baseName}_${suffix++}`;
    }
    usedNames.add(finalName);
    bone.name = finalName;

    if (idx === 0) {
      bone.position.copy(pt.position);
      container.add(bone);
    } else {
      const parentPt = ptById.get(pt.parentId) || rootPoint;
      const parentBone = boneById.get(parentPt.id) || bones[0];
      bone.position.copy(pt.position).sub(parentPt.position);
      parentBone.add(bone);
    }
    boneById.set(pt.id, bone);
    bones.push(bone);
    boneDepths.push(depth);
  });

  // Compute bone segments in container-local space for smooth capsule weighting
  container.updateMatrixWorld(true);
  const childrenMap = new Map();
  for (const { pt } of orderedPoints) {
    if (pt.parentId && ptById.has(pt.parentId)) {
      if (!childrenMap.has(pt.parentId)) childrenMap.set(pt.parentId, []);
      childrenMap.get(pt.parentId).push(pt);
    }
  }

  const equipBox = new THREE.Box3();
  const bakedGeos = sourceMeshes.map((mesh) => {
    const geo = bakeGeometryToSpace(mesh, rootInv);
    if (geo.boundingBox) equipBox.union(geo.boundingBox);
    return { mesh, geo };
  });
  const diag = equipBox.isEmpty() ? 0.5 : equipBox.getSize(new THREE.Vector3()).length();
  const softness = Math.max(0.02, diag * 0.14);

  const boneSegments = orderedPoints.map(({ pt }) => {
    const kids = childrenMap.get(pt.id) || [];
    if (kids.length === 1) {
      return {
        ax: pt.position.x, ay: pt.position.y, az: pt.position.z,
        bx: kids[0].position.x, by: kids[0].position.y, bz: kids[0].position.z,
      };
    }
    if (pt.parentId && ptById.has(pt.parentId)) {
      const parent = ptById.get(pt.parentId);
      const mid = parent.position.clone().lerp(pt.position, 0.55);
      return {
        ax: mid.x, ay: mid.y, az: mid.z,
        bx: pt.position.x, by: pt.position.y, bz: pt.position.z,
      };
    }
    return {
      ax: pt.position.x, ay: pt.position.y, az: pt.position.z,
      bx: pt.position.x, by: pt.position.y, bz: pt.position.z,
    };
  });

  // Compute accurate inverse bind matrices in container-local space
  const containerInv = container.matrixWorld.clone().invert();
  const boneInverses = bones.map((b) => {
    const boneLocalToContainer = new THREE.Matrix4().multiplyMatrices(containerInv, b.matrixWorld);
    return boneLocalToContainer.invert();
  });

  const skeleton = new THREE.Skeleton(bones, boneInverses);

  // Convert every source mesh into a cleanly bound SkinnedMesh sibling of AB_Equip_Root
  let skinnedCount = 0;
  bakedGeos.forEach(({ mesh, geo }, idx) => {
    computeSmoothSkinWeights(geo, boneSegments, 2.8, softness);
    const mat = cloneMaterialClean(mesh.material);
    const skinned = new THREE.SkinnedMesh(geo, mat);
    skinned.name = mesh.name || `AB_Equip_Skinned_${idx}`;
    skinned.castShadow = true;
    skinned.receiveShadow = true;
    skinned.bindMode = THREE.AttachedBindMode;
    container.add(skinned);
    skinned.bind(skeleton, new THREE.Matrix4());
    skinnedCount += 1;
  });

  container.updateMatrixWorld(true);
  const restTransforms = bones.map((b) => ({
    position: b.position.clone(),
    quaternion: b.quaternion.clone(),
    scale: b.scale.clone(),
  }));

  return {
    container,
    rootBone: bones[0],
    bones,
    boneDepths,
    restTransforms,
    mode: 'flexible',
    weightStatus: 'OK',
    skinnedCount,
    meshCount: sourceMeshes.length,
  };
}

/**
 * Validates that every SkinnedMesh inside a rig has normalized, finite vertex weights summing to 1.0.
 */
export function validateRigWeights(rigContainer) {
  let vertices = 0;
  let invalid = 0;
  rigContainer.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const sw = o.geometry?.getAttribute('skinWeight');
    if (!sw) return;
    for (let i = 0; i < sw.count; i++) {
      vertices += 1;
      const sum = sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i);
      if (!Number.isFinite(sum) || Math.abs(sum - 1) > 0.01) invalid += 1;
    }
  });
  return { vertices, invalid, ok: invalid === 0 };
}
