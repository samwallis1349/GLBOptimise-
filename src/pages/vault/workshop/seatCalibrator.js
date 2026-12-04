import * as THREE from 'three';

const DOWN = new THREE.Vector3(0, -1, 0);

/**
 * Strip XZ drift from a Sit clip's Hips position track (locking X & Z to keyframe 0 while preserving Y),
 * so the seated character stays anchored on the cushion across infinite loops.
 */
export function lockSitClipXZ(sitClip) {
  if (!sitClip?.tracks?.length) return sitClip;
  for (const track of sitClip.tracks) {
    if (!/hips.*\.position$/i.test(track.name)) continue;
    const vals = track.values;
    if (!vals || vals.length < 3) continue;
    const x0 = vals[0];
    const z0 = vals[2];
    for (let i = 0; i < vals.length; i += 3) {
      vals[i] = x0;
      vals[i + 2] = z0;
    }
  }
  return sitClip;
}

/**
 * Measure a GLB chair's true seat cushion height, open-front facing yaw, and seat centre.
 *  1) If the chair GLB contains a `SeatAnchor` / `SitAnchor` Empty node, uses its exact world pose.
 *  2) Otherwise raycasts downward across 4 directional quadrants to auto-detect the backrest (highest hit)
 *     and face directly out the open front, then raycasts the centre/front cushion strip to get exact cushionY.
 */
export function measureChairSeat(chairObj, floorY = 0, seatOpts = {}) {
  chairObj.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(chairObj);
  const bc = b.getCenter(new THREE.Vector3());
  const bs = b.getSize(new THREE.Vector3());

  // 1. Explicit authored SeatAnchor inside the GLB takes priority
  let anchor = null;
  chairObj.traverse((o) => {
    if (!anchor && /^(seat|sit)[_-]?anchor$/i.test(o.name || '')) anchor = o;
  });
  if (anchor) {
    const pos = anchor.getWorldPosition(new THREE.Vector3());
    const q = anchor.getWorldQuaternion(new THREE.Quaternion());
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const yaw = Math.atan2(fwd.x, fwd.z);
    return {
      seatX: pos.x,
      seatZ: pos.z,
      cushionY: pos.y,
      seatYaw: yaw,
      width: bs.x,
      depth: bs.z,
      height: bs.y,
      box: b,
      method: 'anchor',
    };
  }

  const ray = new THREE.Raycaster();
  const topOriginY = b.max.y + Math.max(0.5, bs.y);
  const hitYAt = (x, z) => {
    ray.set(new THREE.Vector3(x, topOriginY, z), DOWN);
    const hits = ray.intersectObject(chairObj, true);
    return hits.length ? hits[0].point.y : null;
  };

  // 2. Determine facing yaw: use explicit seatOpts.frontYawOffset if provided, else measure backrest vertex centroid
  const rotY = chairObj.rotation.y;
  let seatYaw;
  let backrestY = b.max.y;

  if (Number.isFinite(seatOpts.frontYawOffset)) {
    seatYaw = rotY + seatOpts.frontYawOffset;
  } else {
    // Measure backrest direction once in chair local space: centroid of top >72% vertices -> chair centre
    if (!chairObj.userData._seatFaceLocal) {
      const inv = chairObj.matrixWorld.clone().invert();
      const pts = [];
      const v = new THREE.Vector3();
      chairObj.traverse((o) => {
        const pos = o.isMesh && o.geometry?.attributes?.position;
        if (!pos) return;
        const step = Math.max(1, Math.floor(pos.count / 4000));
        for (let i = 0; i < pos.count; i += step) {
          pts.push(v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv).clone());
        }
      });
      if (pts.length) {
        let minY = Infinity, maxY = -Infinity;
        for (const p of pts) { minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
        const allC = new THREE.Box3().setFromPoints(pts).getCenter(new THREE.Vector3());
        const hi = new THREE.Vector3();
        let n = 0;
        for (const p of pts) if (p.y > minY + (maxY - minY) * 0.72) { hi.add(p); n++; }
        if (n > 0) hi.divideScalar(n);
        const dirLocal = new THREE.Vector3(allC.x - hi.x, 0, allC.z - hi.z);
        chairObj.userData._seatFaceLocal = dirLocal.lengthSq() > 1e-10 ? dirLocal.normalize() : new THREE.Vector3(0, 0, -1);
      } else {
        chairObj.userData._seatFaceLocal = new THREE.Vector3(0, 0, -1);
      }
    }
    const worldQ = chairObj.getWorldQuaternion(new THREE.Quaternion());
    const faceWorld = chairObj.userData._seatFaceLocal.clone().applyQuaternion(worldQ);
    faceWorld.y = 0;
    if (faceWorld.lengthSq() > 1e-10) faceWorld.normalize();
    else faceWorld.set(Math.sin(rotY + Math.PI), 0, Math.cos(rotY + Math.PI));
    seatYaw = Math.atan2(faceWorld.x, faceWorld.z);
  }

  // Normalize seatYaw to [-PI, PI]
  seatYaw = Math.atan2(Math.sin(seatYaw), Math.cos(seatYaw));
  const fx = Math.sin(seatYaw);
  const fz = Math.cos(seatYaw);
  const seatDepth = Math.min(bs.x, bs.z);

  // 3. Measure true seat cushion surface Y by raycasting along slightly-back-to-front cushion centre (avoids backrest & arms)
  const cushionMin = b.min.y + bs.y * 0.16;
  const cushionMax = b.min.y + bs.y * 0.70;
  const probeFracs = [-0.10, -0.02, 0.06, 0.14];
  const samples = [];
  for (const frac of probeFracs) {
    const px = bc.x + fx * seatDepth * frac;
    const pz = bc.z + fz * seatDepth * frac;
    const hy = hitYAt(px, pz);
    if (hy !== null && hy >= cushionMin && hy <= cushionMax) samples.push(hy);
  }
  samples.sort((a, bVal) => a - bVal);
  // Pick lower-median hit so stray armrest/backrest glancing rays never elevate cushionY
  const cushionY = samples.length
    ? samples[Math.floor((samples.length - 1) * 0.4)]
    : b.min.y + bs.y * 0.44;

  // Position seated pelvis forward enough so knees clear the front lip of the cushion and feet plant on the floor in front
  const forwardBias = Number.isFinite(seatOpts.forwardBias) ? seatOpts.forwardBias : 0.16;
  const seatX = bc.x + fx * seatDepth * forwardBias;
  const seatZ = bc.z + fz * seatDepth * forwardBias;

  return {
    seatX,
    seatZ,
    cushionY,
    seatYaw,
    width: bs.x,
    depth: bs.z,
    height: bs.y,
    seatDepth,
    backrestY,
    box: b,
    method: 'raycast',
  };
}

/**
 * Evaluate the character's Sit clip once to calibrate exact world-space offsets of the
 * seated pelvis/thigh contact plane and lowest foot sole relative to `characterObj.position`.
 */
export function calibrateSeatedRig(characterObj, sitClip) {
  characterObj.updateMatrixWorld(true);
  const fullBox = new THREE.Box3().setFromObject(characterObj);
  const charHeight = Math.max(0.05, fullBox.max.y - fullBox.min.y);

  // Measure bones in the actual Sit pose (t = 0) via an isolated temporary mixer
  const tempMixer = new THREE.AnimationMixer(characterObj);
  const act = tempMixer.clipAction(sitClip);
  act.reset().play();
  tempMixer.update(0.05);
  characterObj.updateMatrixWorld(true);

  const findBone = (re) => {
    let hit = null;
    characterObj.traverse((o) => { if (!hit && re.test(o.name || '')) hit = o; });
    return hit;
  };
  const hips = findBone(/^hips$/i) || findBone(/pelvis|hips/i);
  const lThigh = findBone(/left.*(upper.?leg|thigh|upleg)/i);
  const rThigh = findBone(/right.*(upper.?leg|thigh|upleg)/i);
  const lFoot = findBone(/left.*(toes|foot)/i);
  const rFoot = findBone(/right.*(toes|foot)/i);

  const rootPos = characterObj.position.clone();
  const invRootQuat = characterObj.quaternion.clone().invert();
  const relPos = (node) => {
    if (!node) return null;
    return node.getWorldPosition(new THREE.Vector3()).sub(rootPos).applyQuaternion(invRootQuat);
  };

  const hipsRel = relPos(hips);
  const lThighRel = relPos(lThigh);
  const rThighRel = relPos(rThigh);
  const lFootRel = relPos(lFoot);
  const rFootRel = relPos(rFoot);

  const hipsDeltaY = hipsRel ? hipsRel.y : charHeight * 0.34;
  const thighYs = [lThighRel?.y, rThighRel?.y].filter((v) => Number.isFinite(v));
  const thighDeltaY = thighYs.length ? thighYs.reduce((a, b) => a + b, 0) / thighYs.length : hipsDeltaY;

  const footYs = [lFootRel?.y, rFootRel?.y].filter((v) => Number.isFinite(v));
  // Subtract ~3% of character height for shoe sole thickness below ankle/foot bone
  const lowestFootDeltaY = footYs.length ? Math.min(...footYs) - charHeight * 0.032 : 0;

  // Seated thigh/pelvis flesh thickness below hip/upper-leg joint (~5.2% of standing height)
  const thighThickness = charHeight * 0.052;
  const seatContactOffset = Math.min(hipsDeltaY, thighDeltaY) - thighThickness;

  // Horizontal hips offset in character local space during Sit so pelvis aligns cleanly over seat centre
  const hipsLocalX = hipsRel ? hipsRel.x : 0;
  const hipsLocalZ = hipsRel ? hipsRel.z : 0;

  // Clean up temporary mixer so it doesn't interfere with the live room mixer
  tempMixer.stopAllAction();
  tempMixer.uncacheRoot(characterObj);

  return {
    charHeight,
    hipsDeltaY,
    thighDeltaY,
    thighThickness,
    seatContactOffset,
    lowestFootDeltaY,
    hipsLocalX,
    hipsLocalZ,
  };
}

/**
 * Compute the exact world root transform `(x, y, z, yaw)` so the character's seated
 * thighs/pelvis sit flush on `chairSeat.cushionY` while feet stay above `floorY`.
 */
export function computeSeatedRootTransform(chairSeat, rigMetrics, roomFloorY, seatOpts = {}) {
  const extraLift = Number.isFinite(seatOpts.liftY) ? seatOpts.liftY : 0;
  let rootY = chairSeat.cushionY - rigMetrics.seatContactOffset + extraLift;

  // Ensure shoe soles never sink underneath the room floor (roomFloorY is the actual oak floor surface!)
  const minRootYForFloor = roomFloorY - rigMetrics.lowestFootDeltaY + 0.002;
  if (rootY < minRootYForFloor) {
    const maxAllowedLift = rigMetrics.charHeight * 0.06;
    rootY = Math.min(minRootYForFloor, rootY + maxAllowedLift);
  }

  // Compensate for any local X/Z offset of the Hips bone in the Sit clip
  const cos = Math.cos(chairSeat.seatYaw);
  const sin = Math.sin(chairSeat.seatYaw);
  const worldHipsOffX = rigMetrics.hipsLocalX * cos + rigMetrics.hipsLocalZ * sin;
  const worldHipsOffZ = -rigMetrics.hipsLocalX * sin + rigMetrics.hipsLocalZ * cos;

  return {
    x: chairSeat.seatX - worldHipsOffX,
    y: rootY,
    z: chairSeat.seatZ - worldHipsOffZ,
    yaw: chairSeat.seatYaw,
  };
}

/**
 * Pick the best clear standing spot to approach/exit a chair, strongly preferring
 * the open front of the chair so the character walks in front, turns, and sits naturally.
 */
export function pickChairApproachSpot(chairSeat, colRadius, roomWidth, walkBounds, obstacles, roomCenter, isSpotClearFn) {
  const fx = Math.sin(chairSeat.seatYaw);
  const fz = Math.cos(chairSeat.seatYaw);
  const rx = fz;
  const rz = -fx;
  const halfSpan = Math.max(chairSeat.width, chairSeat.depth) * 0.5;
  const dist = halfSpan + colRadius + roomWidth * 0.042;
  const bc = chairSeat.box.getCenter(new THREE.Vector3());

  // Ordered by naturalness: straight in front -> front diagonals -> sides -> slightly further front
  const cands = [
    [bc.x + fx * dist, bc.z + fz * dist],
    [bc.x + (fx * 0.82 + rx * 0.57) * dist, bc.z + (fz * 0.82 + rz * 0.57) * dist],
    [bc.x + (fx * 0.82 - rx * 0.57) * dist, bc.z + (fz * 0.82 - rz * 0.57) * dist],
    [bc.x + rx * dist, bc.z + rz * dist],
    [bc.x - rx * dist, bc.z - rz * dist],
    [bc.x + fx * (dist + roomWidth * 0.04), bc.z + fz * (dist + roomWidth * 0.04)],
  ];

  if (!walkBounds || !isSpotClearFn) {
    return { x: cands[0][0], z: cands[0][1], hasClearApproach: true };
  }

  for (const [ax, az] of cands) {
    if (isSpotClearFn(ax, az, colRadius, walkBounds, obstacles)) {
      return { x: ax, z: az, hasClearApproach: true };
    }
  }
  return { x: cands[0][0], z: cands[0][1], hasClearApproach: false };
}
