import * as THREE from 'three';

/**
 * Analytical two-bone IK solver for a 3-joint limb chain (upper -> lower -> end).
 * Adjusts `upperBone` and `lowerBone` world orientations (and their local quaternions)
 * so that `endBone` reaches `targetWorldPos` while bending in the `poleWorldDir` direction
 * and preserving `endBone`'s world orientation.
 */
export function solveTwoBoneIK(upperBone, lowerBone, endBone, targetWorldPos, poleWorldDir = null) {
  if (!upperBone || !lowerBone || !endBone) return;

  upperBone.updateMatrixWorld(true);
  lowerBone.updateMatrixWorld(true);
  endBone.updateMatrixWorld(true);

  const pA = new THREE.Vector3().setFromMatrixPosition(upperBone.matrixWorld);
  const pB = new THREE.Vector3().setFromMatrixPosition(lowerBone.matrixWorld);
  const pC = new THREE.Vector3().setFromMatrixPosition(endBone.matrixWorld);

  // Preserve endBone's world orientation so the foot/hand doesn't twist unexpectedly
  const endWorldQuat = new THREE.Quaternion();
  endBone.matrixWorld.decompose(new THREE.Vector3(), endWorldQuat, new THREE.Vector3());

  const ab = pB.clone().sub(pA);
  const bc = pC.clone().sub(pB);
  const ac = pC.clone().sub(pA);
  const at = targetWorldPos.clone().sub(pA);

  const L1 = ab.length();
  const L2 = bc.length();
  if (L1 < 1e-6 || L2 < 1e-6) return;

  const minReach = Math.abs(L1 - L2) + 1e-4;
  const maxReach = (L1 + L2) * 0.9995;
  const curDist = THREE.MathUtils.clamp(ac.length(), minReach, maxReach);
  const targetDist = THREE.MathUtils.clamp(at.length(), minReach, maxReach);

  // Interior angle at joint B via Law of Cosines
  const cosCur = THREE.MathUtils.clamp((L1 * L1 + L2 * L2 - curDist * curDist) / (2 * L1 * L2), -1, 1);
  const cosTgt = THREE.MathUtils.clamp((L1 * L1 + L2 * L2 - targetDist * targetDist) / (2 * L1 * L2), -1, 1);
  const angleCur = Math.acos(cosCur);
  const angleTgt = Math.acos(cosTgt);

  // Determine bend axis perpendicular to limb plane
  let bendAxis = new THREE.Vector3().crossVectors(ab, bc);
  if (bendAxis.lengthSq() < 1e-8) {
    const pole = poleWorldDir && poleWorldDir.lengthSq() > 1e-8 ? poleWorldDir : new THREE.Vector3(0, 0, 1);
    bendAxis.crossVectors(ac.lengthSq() > 1e-8 ? ac : ab, pole);
  }
  if (bendAxis.lengthSq() < 1e-8) bendAxis.set(1, 0, 0);
  bendAxis.normalize();

  // Rotate lowerBone in world space by (angleCur - angleTgt) around bendAxis
  const deltaBend = angleCur - angleTgt;
  if (Math.abs(deltaBend) > 1e-6) {
    const bendQuat = new THREE.Quaternion().setFromAxisAngle(bendAxis, deltaBend);
    setBoneWorldQuaternion(lowerBone, bendQuat.multiply(getBoneWorldQuaternion(lowerBone)));
    endBone.updateMatrixWorld(true);
  }

  // Now swing upperBone so the new A->C' vector aligns with A->T
  const pCNew = new THREE.Vector3().setFromMatrixPosition(endBone.matrixWorld);
  const dirCur = pCNew.sub(pA);
  const dirTgt = at.clone();
  if (dirCur.lengthSq() > 1e-10 && dirTgt.lengthSq() > 1e-10) {
    dirCur.normalize();
    dirTgt.normalize();
    const swingQuat = new THREE.Quaternion().setFromUnitVectors(dirCur, dirTgt);
    setBoneWorldQuaternion(upperBone, swingQuat.multiply(getBoneWorldQuaternion(upperBone)));
    lowerBone.updateMatrixWorld(true);
    endBone.updateMatrixWorld(true);
  }

  // Restore endBone's world orientation
  setBoneWorldQuaternion(endBone, endWorldQuat);
}

function getBoneWorldQuaternion(bone) {
  const q = new THREE.Quaternion();
  bone.matrixWorld.decompose(new THREE.Vector3(), q, new THREE.Vector3());
  return q.normalize();
}

function setBoneWorldQuaternion(bone, worldQuat) {
  const parentQuat = new THREE.Quaternion();
  if (bone.parent) {
    bone.parent.updateMatrixWorld(false);
    bone.parent.matrixWorld.decompose(new THREE.Vector3(), parentQuat, new THREE.Vector3());
    parentQuat.normalize();
  }
  bone.quaternion.copy(parentQuat.invert().multiply(worldQuat)).normalize();
  bone.updateMatrixWorld(true);
}

/**
 * Analyses source foot trajectories across all sampled frames to detect when
 * the left and right feet are planted on the ground.
 *
 * @param {THREE.Vector3[]} sourceFootPositions - per-frame world positions of source foot
 * @param {number[]} sampleTimes - frame timestamps in seconds
 * @param {number} animFloorY - world Y where the source animation's feet touch down
 * @param {number} sourceHipHeight - standing hip height of source in metres/units
 * @returns {{ planted: boolean[], windows: Array<{start: number, end: number}> }}
 */
export function detectPlantedFootFrames(sourceFootPositions, sampleTimes, animFloorY, sourceHipHeight) {
  const n = sourceFootPositions.length;
  if (n === 0) return { planted: [], windows: [] };

  const heightThresh = sourceHipHeight * 0.11;
  const speedThresh = sourceHipHeight * 0.85; // units per second

  // Relative heights above minimum foot Y in this track
  const minFootY = Math.min(...sourceFootPositions.map((p) => p.y));
  const refFloor = Math.max(animFloorY, minFootY);

  const rawPlanted = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    const h = sourceFootPositions[i].y - refFloor;
    let speed = 0;
    if (n > 1) {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(n - 1, i + 1);
      const dt = Math.max(1e-4, sampleTimes[i1] - sampleTimes[i0]);
      const dx = sourceFootPositions[i1].x - sourceFootPositions[i0].x;
      const dz = sourceFootPositions[i1].z - sourceFootPositions[i0].z;
      speed = Math.hypot(dx, dz) / dt;
    }
    rawPlanted[i] = h <= heightThresh && speed <= speedThresh;
  }

  // Group contiguous planted frames into windows
  const windows = [];
  let start = -1;
  for (let i = 0; i < n; i++) {
    if (rawPlanted[i] && start === -1) start = i;
    else if (!rawPlanted[i] && start !== -1) {
      windows.push({ start, end: i - 1 });
      start = -1;
    }
  }
  if (start !== -1) windows.push({ start, end: n - 1 });

  return { planted: rawPlanted, windows };
}

/**
 * Computes locked target foot world positions for every frame during planted windows,
 * holding the target foot steady at its stance anchor position and clamping above the floor.
 */
export function computeLockedFootTargets(targetFootPositions, plantedInfo, targetRestFootY) {
  const n = targetFootPositions.length;
  const locked = targetFootPositions.map((p) => p.clone());

  for (const win of plantedInfo.windows) {
    // Anchor = average XZ position across the planted stance window, Y held at targetRestFootY
    let sumX = 0;
    let sumZ = 0;
    const count = win.end - win.start + 1;
    for (let i = win.start; i <= win.end; i++) {
      sumX += targetFootPositions[i].x;
      sumZ += targetFootPositions[i].z;
    }
    const anchor = new THREE.Vector3(sumX / count, targetRestFootY, sumZ / count);
    for (let i = win.start; i <= win.end; i++) {
      locked[i].copy(anchor);
    }
  }

  // Clamp any non-planted frame from sinking below targetRestFootY
  for (let i = 0; i < n; i++) {
    if (locked[i].y < targetRestFootY) locked[i].y = targetRestFootY;
  }

  return locked;
}
