/**
 * Shared Rapier (WASM) helpers. Moved out of glb-builder/arranger/physicsSim.js
 * so every tool's physics uses the same engine loader and the same collider
 * shapes as Asset Arranger and GLB Optimiser.
 *
 * Rapier is dynamically imported on first use, so a page that never presses a
 * physics button pays 0 KB for it.
 */

import * as THREE from 'three';

let rapierPromise = null;

export async function loadRapier() {
  if (!rapierPromise) {
    rapierPromise = import('@dimforge/rapier3d-compat').then(async (mod) => {
      const RAPIER = mod.default || mod;
      if (typeof RAPIER.init === 'function') await RAPIER.init();
      return RAPIER;
    });
  }
  return rapierPromise;
}

/**
 * Turns a descriptor from colliders.js (computeColliderFromObject3D) into a
 * Rapier ColliderDesc. Falls back to a box if a hull can't be built.
 */
export function buildRapierColliderDesc(RAPIER, desc) {
  const [cx, cy, cz] = desc.center;
  const [hx, hy, hz] = desc.halfExtents;

  if (desc.shape === 'sphere' && desc.radius) {
    return RAPIER.ColliderDesc.ball(desc.radius).setTranslation(cx, cy, cz);
  }
  if (desc.shape === 'capsule' && desc.radius && desc.halfHeight) {
    const col = RAPIER.ColliderDesc.capsule(desc.halfHeight, desc.radius).setTranslation(cx, cy, cz);
    if (desc.axis === 'x') {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);
      col.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    } else if (desc.axis === 'z') {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
      col.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    }
    return col;
  }
  if (desc.shape === 'convex' && desc.hullPoints && desc.hullPoints.length >= 12) {
    const hull = RAPIER.ColliderDesc.convexHull(desc.hullPoints);
    if (hull) return hull;
  }
  return RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz);
}
