/**
 * Read-only inspection of a loaded model: counts, rig detection, textures and
 * a snapshot of every node's rest transform. Nothing here modifies the model.
 */
import * as THREE from 'three';

export const TEXTURE_SLOTS = [
  'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap',
  'bumpMap', 'displacementMap', 'lightMap', 'specularMap', 'envMap', 'clearcoatMap',
  'clearcoatNormalMap', 'clearcoatRoughnessMap', 'sheenColorMap', 'sheenRoughnessMap',
  'transmissionMap', 'thicknessMap', 'iridescenceMap', 'iridescenceThicknessMap',
  'specularIntensityMap', 'specularColorMap', 'anisotropyMap',
];

export function materialsOf(object) {
  return Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
}

export function texturesOf(material) {
  return TEXTURE_SLOTS.map((slot) => [slot, material[slot]]).filter(([, t]) => t && t.isTexture);
}

function triangleCount(geometry, mode) {
  const index = geometry.index;
  const pos = geometry.getAttribute('position');
  const count = index ? index.count : pos ? pos.count : 0;
  if (mode === 'strip' || mode === 'fan') return Math.max(0, count - 2);
  return Math.floor(count / 3);
}

/** Returns a plain statistics object for the UI, validation and round-trip checks. */
export function inspectModel(root, clips = []) {
  const meshes = [];
  const skinned = [];
  const bones = new Set();
  const skinBones = new Set();
  const materials = new Set();
  const textures = new Set();
  const textureNames = [];
  let triangles = 0;
  let vertices = 0;
  let morphTargets = 0;
  let nanVertices = 0;
  let emptyMeshes = 0;
  let unsupportedMaterials = 0;
  let nonPbrMaterials = 0;
  let hasPoints = false;

  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (obj.isBone) bones.add(obj);
    if (obj.isPoints || obj.isLine) hasPoints = true;
    if (!obj.isMesh) return;
    meshes.push(obj);
    const g = obj.geometry;
    const pos = g?.getAttribute('position');
    if (!pos || pos.count === 0) emptyMeshes++;
    else {
      vertices += pos.count;
      const tris = triangleCount(g, obj.drawMode) * (obj.isInstancedMesh ? obj.count : 1);
      triangles += tris;
      // Sample positions for NaN/Infinity (all of them for small meshes).
      const step = Math.max(1, Math.floor(pos.count / 5000));
      for (let i = 0; i < pos.count; i += step) {
        if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) { nanVertices++; break; }
      }
    }
    if (g?.morphAttributes?.position) morphTargets += g.morphAttributes.position.length;
    if (obj.isSkinnedMesh) {
      skinned.push(obj);
      obj.skeleton?.bones.forEach((b) => { if (b) { bones.add(b); skinBones.add(b); } });
    }
    for (const m of materialsOf(obj)) {
      if (materials.has(m)) continue;
      materials.add(m);
      if (m.isShaderMaterial || m.isRawShaderMaterial) unsupportedMaterials++;
      else if (!m.isMeshStandardMaterial && !m.isMeshBasicMaterial) nonPbrMaterials++;
      for (const [slot, t] of texturesOf(m)) {
        if (textures.has(t)) continue;
        textures.add(t);
        textureNames.push({ slot, name: t.name || t.image?.src?.split('/').pop()?.slice(0, 60) || slot, missingImage: !t.image });
      }
    }
  });

  const skinnedInfo = skinned.map((mesh) => {
    const g = mesh.geometry;
    return {
      name: mesh.name || '(unnamed)',
      hasSkeleton: !!mesh.skeleton && mesh.skeleton.bones.length > 0,
      boneCount: mesh.skeleton?.bones.length ?? 0,
      hasSkinAttributes: !!g?.getAttribute('skinIndex') && !!g?.getAttribute('skinWeight'),
      missingBones: mesh.skeleton ? mesh.skeleton.bones.filter((b) => !b).length : 0,
    };
  });

  const box = new THREE.Box3().setFromObject(root);
  const size = box.isEmpty() ? new THREE.Vector3() : box.getSize(new THREE.Vector3());

  return {
    meshCount: meshes.length,
    skinnedMeshCount: skinned.length,
    skinnedInfo,
    boneCount: bones.size,
    skinBoneCount: skinBones.size,
    boneNames: [...bones].map((b) => b.name),
    hasSkeleton: bones.size > 0,
    triangles,
    vertices,
    materialCount: materials.size,
    textureCount: textures.size,
    textureNames,
    morphTargets,
    nanVertices,
    emptyMeshes,
    unsupportedMaterials,
    nonPbrMaterials,
    hasPoints,
    clipCount: clips.length,
    clips: clips.map(clipSummary),
    size: { x: size.x, y: size.y, z: size.z },
  };
}

export function clipSummary(clip) {
  return { name: clip.name || '(unnamed clip)', duration: clip.duration, tracks: clip.tracks.length };
}

/**
 * Checks which tracks of a clip can bind to a node in `root`. Used to judge
 * whether an external animation pack fits the current character and to warn
 * before export about tracks that would be dropped.
 */
export function trackBinding(clip, root) {
  const names = new Set();
  root.traverse((o) => { if (o.name) names.add(o.name); });
  let bound = 0;
  const unbound = [];
  for (const track of clip.tracks) {
    let nodeName;
    try { nodeName = THREE.PropertyBinding.parseTrackName(track.name).nodeName; } catch { nodeName = null; }
    if (nodeName && (names.has(nodeName) || nodeName === root.name)) bound++;
    else unbound.push(track.name);
  }
  return { total: clip.tracks.length, bound, unbound };
}

/** Records every node's local transform in traversal order. */
export function snapshotRestPose(root) {
  const nodes = [];
  root.traverse((o) => nodes.push([o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
  return nodes;
}

/** Restores a snapshot onto `root` (or a structural clone of it). */
export function applyRestPose(root, snapshot) {
  let i = 0;
  root.traverse((o) => {
    const s = snapshot[i++];
    if (!s) return;
    o.position.copy(s[0]); o.quaternion.copy(s[1]); o.scale.copy(s[2]);
  });
  root.updateMatrixWorld(true);
}

/** Bounding box of the bind/rest pose in world space, ignoring skinning deformation. */
export function restBounds(object) {
  return new THREE.Box3().setFromObject(object, false);
}

function classifyArmBone(name) {
  const n = String(name || '');
  const isLeft = /left|(?<![a-z])l(?=[A-Z_.\-]|$)|[_.\-]l$/i.test(n);
  const isRight = /right|(?<![a-z])r(?=[A-Z_.\-]|$)|[_.\-]r$/i.test(n);
  if (!isLeft && !isRight) return null;
  const side = isLeft ? 'left' : 'right';
  if (/forearm|lower.?arm|elbow/i.test(n) && !/hand|wrist|finger|twist/i.test(n)) return { side, part: 'forearm' };
  if (/upper.?arm|(?<![a-z])arm(?![a-z])|leftarm|rightarm|bicep|humerus/i.test(n)
    && !/forearm|lower|hand|wrist|finger|thumb|clavicle|collar|shoulder|twist/i.test(n)) {
    return { side, part: 'upperArm' };
  }
  return null;
}

/**
 * Forces a rigged humanoid character into a horizontal T-pose in-place by
 * aligning upper-arm (and forearm) bones to ±X, baking the deformed mesh
 * vertices, and recalculating skeleton boneInverses. Returns { changed, bonesAligned }.
 */
export function forceTPose(root) {
  root.updateMatrixWorld(true);
  const candidates = [];
  root.traverse((o) => {
    if (!o.isBone) return;
    const info = classifyArmBone(o.name);
    if (info) candidates.push({ bone: o, ...info });
  });

  // Sort upperArm before forearm so parent rotations happen first.
  candidates.sort((a, b) => (a.part === b.part ? 0 : a.part === 'upperArm' ? -1 : 1));

  const pPos = new THREE.Vector3();
  const cPos = new THREE.Vector3();
  const curDir = new THREE.Vector3();
  const tgtDir = new THREE.Vector3();
  const deltaQ = new THREE.Quaternion();
  const parentQ = new THREE.Quaternion();
  const worldQ = new THREE.Quaternion();
  let bonesAligned = 0;

  for (const { bone, side, part } of candidates) {
    const childBone = bone.children.find((c) => c.isBone);
    if (!childBone) continue;
    root.updateMatrixWorld(true);
    bone.getWorldPosition(pPos);
    childBone.getWorldPosition(cPos);
    curDir.subVectors(cPos, pPos);
    if (curDir.lengthSq() < 1e-8) continue;
    curDir.normalize();

    const sign = Math.abs(curDir.x) > 0.05 ? Math.sign(curDir.x) : (side === 'left' ? 1 : -1);
    tgtDir.set(sign, 0, 0);
    if (curDir.dot(tgtDir) > 0.9998) continue;

    deltaQ.setFromUnitVectors(curDir, tgtDir);
    bone.getWorldQuaternion(worldQ);
    if (bone.parent) bone.parent.getWorldQuaternion(parentQ);
    else parentQ.identity();

    worldQ.premultiply(deltaQ);
    bone.quaternion.copy(parentQ.invert().multiply(worldQ)).normalize();
    bone.updateMatrixWorld(true);
    bonesAligned++;
  }

  if (bonesAligned === 0) return { changed: false, bonesAligned: 0 };

  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const nMat = new THREE.Matrix3();
  const seenSkel = new Set();

  root.traverse((o) => {
    if (!o.isSkinnedMesh || !o.skeleton) return;
    const geom = o.geometry;
    const pos = geom.getAttribute('position');
    const norm = geom.getAttribute('normal');
    const skinIdx = geom.getAttribute('skinIndex');
    const skinWt = geom.getAttribute('skinWeight');
    if (pos && skinIdx && skinWt) {
      o.skeleton.update();
      const bm = o.skeleton.boneMatrices;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        o.applyBoneTransform(i, v);
        pos.setXYZ(i, v.x, v.y, v.z);
        if (norm) {
          m.set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
          for (let j = 0; j < 4; j++) {
            const w = skinWt.getComponent(i, j);
            if (w === 0) continue;
            const bi = skinIdx.getComponent(i, j);
            for (let k = 0; k < 16; k++) m.elements[k] += bm[bi * 16 + k] * w;
          }
          nMat.getNormalMatrix(m);
          n.fromBufferAttribute(norm, i).applyMatrix3(nMat).normalize();
          norm.setXYZ(i, n.x, n.y, n.z);
        }
      }
      pos.needsUpdate = true;
      if (norm) norm.needsUpdate = true;
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
    }
    if (!seenSkel.has(o.skeleton)) {
      seenSkel.add(o.skeleton);
      o.skeleton.calculateInverses();
      o.skeleton.update();
    }
  });

  return { changed: true, bonesAligned };
}
