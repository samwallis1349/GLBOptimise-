import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { worldBox } from './bounds.js';

export const DEFAULT_WALK = {
  mode: 'off',       // 'off' | 'waypoints' | 'straight' | 'patrol' | 'square'
  distance: 6,       // metres per leg for straight / patrol / square
  forward: '+z',     // '+z' | '-z' | '+x' | '-x'
  strideScale: 1,    // fine-tune multiplier over auto-detected stride (1.0 = exact foot-contact match)
  waypoints: [],     // [{ x, z }, ...] world-space floor points clicked by the user
  closeLoop: false,  // connect final waypoint back to start position
  stripDrift: true,  // neutralize horizontal XZ root-motion drift so tiled loops don't snap back
  blendSeam: true,   // gently smooth final frame toward first frame for non-looping uploads
};

export function cloneWalkConfig(walk) {
  const base = { ...DEFAULT_WALK, ...(walk || {}) };
  const scale = Number(base.strideScale);
  base.strideScale = Number.isFinite(scale) ? THREE.MathUtils.clamp(scale, 0.25, 3) : 1;
  base.waypoints = Array.isArray(walk?.waypoints) ? walk.waypoints.map((p) => ({ x: Number(p.x) || 0, z: Number(p.z) || 0 })) : [];
  return base;
}

export function forwardLocalVector(axis = '+z') {
  switch (axis) {
    case '-z': return new THREE.Vector3(0, 0, -1);
    case '+x': return new THREE.Vector3(1, 0, 0);
    case '-x': return new THREE.Vector3(-1, 0, 0);
    case '+z':
    default:   return new THREE.Vector3(0, 0, 1);
  }
}

/**
 * Resolves the world-space polyline points (starting from anchorPos) for any walk mode.
 */
export function computeWalkPreviewPoints(anchorPos, anchorQuat, walk) {
  const cfg = cloneWalkConfig(walk);
  if (cfg.mode === 'off') return [];
  const y = Math.max(0.02, anchorPos.y + 0.025);
  const p0 = new THREE.Vector3(anchorPos.x, y, anchorPos.z);

  if (cfg.mode === 'waypoints') {
    if (!cfg.waypoints.length) return [p0];
    const pts = [p0, ...cfg.waypoints.map((wp) => new THREE.Vector3(wp.x, y, wp.z))];
    if (cfg.closeLoop && pts.length >= 2) pts.push(p0.clone());
    return pts;
  }

  const d = Math.max(0.5, Number(cfg.distance) || 6);
  const fwd = forwardLocalVector(cfg.forward).applyQuaternion(anchorQuat).setY(0);
  if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, 1);
  fwd.normalize();
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);

  if (cfg.mode === 'straight') {
    return [p0, p0.clone().addScaledVector(fwd, d)];
  }
  if (cfg.mode === 'patrol') {
    const p1 = p0.clone().addScaledVector(fwd, d);
    return [p0, p1, p0.clone()];
  }
  // square
  const p1 = p0.clone().addScaledVector(fwd, d);
  const p2 = p1.clone().addScaledVector(right, d);
  const p3 = p2.clone().addScaledVector(fwd, -d);
  return [p0, p1, p2, p3, p0.clone()];
}

/**
 * Detects whether a clip has horizontal XZ root motion on any position track.
 */
export function detectRootMotionStride(clip) {
  if (!clip?.tracks?.length) return { trackName: null, strideMetres: 0 };
  let best = { trackName: null, strideMetres: 0 };
  for (const track of clip.tracks) {
    if (!track.name.endsWith('.position') || track.getValueSize() !== 3) continue;
    const vals = track.values;
    const count = track.times.length;
    if (count < 2) continue;
    const dx = vals[(count - 1) * 3] - vals[0];
    const dz = vals[(count - 1) * 3 + 2] - vals[2];
    const dist = Math.hypot(dx, dz);
    if (dist > best.strideMetres) {
      best = { trackName: track.name, strideMetres: dist };
    }
  }
  return best.strideMetres > 0.08 ? best : { trackName: null, strideMetres: 0 };
}

/**
 * Measures the natural stride length (metres per animation cycle) directly from the uploaded
 * animation + model geometry so travel speed locks to the character's feet with minimal sliding:
 *
 * 1. If the clip carries root-motion XZ displacement, measures that node's true WORLD-SPACE
 *    displacement across the clip (so nested Armature 0.01/100 scales never blow up the speed).
 * 2. Otherwise (in-place walk / jog / sprint / shuffle), samples foot/ankle bones across 36 frames,
 *    identifies whichever foot is planted on the ground during each interval, projects its backward
 *    ground-contact velocity onto the dominant travel direction, and takes a trimmed mean speed.
 *    This works accurately across slow shuffles, heavy stomps, normal walks, fast sprints (with
 *    airborne phases), and multi-cycle clips — with no artificial height clamps.
 */
export function measureAnimationStride(rootObject, clip) {
  const clipDur = Math.max(0.05, clip?.duration || 1);
  const box = rootObject ? worldBox(rootObject, false) : new THREE.Box3();
  const height = !box.isEmpty() ? Math.max(0.2, box.max.y - box.min.y) : 1.75;
  const rm = detectRootMotionStride(clip);

  if (rootObject && clip?.tracks?.length) {
    try {
      const sampleRoot = cloneSkinned(rootObject);
      sampleRoot.position.set(0, 0, 0);
      sampleRoot.quaternion.identity();
      sampleRoot.updateMatrixWorld(true);
      const sBox = worldBox(sampleRoot, false);
      const minY = sBox.isEmpty() ? 0 : sBox.min.y;
      const sH = sBox.isEmpty() ? height : Math.max(0.2, sBox.max.y - sBox.min.y);

      const mixer = new THREE.AnimationMixer(sampleRoot);
      const action = mixer.clipAction(clip);
      action.play();

      // 1. Root-motion clip: measure exact world-space XZ travel of the drifting node
      if (rm.trackName) {
        const parsed = THREE.PropertyBinding.parseTrackName(rm.trackName);
        let rmNode = null;
        sampleRoot.traverse((n) => {
          if (!rmNode && (n.name === parsed.nodeName || n.uuid === parsed.nodeName)) rmNode = n;
        });
        if (rmNode) {
          const p0 = new THREE.Vector3();
          const p1 = new THREE.Vector3();
          mixer.setTime(0);
          sampleRoot.updateMatrixWorld(true);
          rmNode.getWorldPosition(p0);
          mixer.setTime(clipDur * 0.999);
          sampleRoot.updateMatrixWorld(true);
          rmNode.getWorldPosition(p1);
          const worldDisp = Math.hypot(p1.x - p0.x, p1.z - p0.z);
          if (worldDisp > Math.max(0.05, sH * 0.04)) {
            mixer.stopAllAction();
            mixer.uncacheRoot(sampleRoot);
            return { stride: worldDisp, speed: worldDisp / clipDur, source: 'root motion', rootMotion: rm };
          }
        }
      }

      // 2. Pick foot/ankle bones (prefer named foot/ankle bones, else lowest rig bones)
      const namedFeet = [];
      const namedToes = [];
      const lowBones = [];
      const tmp = new THREE.Vector3();
      const lowCutY = minY + sH * 0.28;
      mixer.setTime(0);
      sampleRoot.updateMatrixWorld(true);
      sampleRoot.traverse((n) => {
        if (!n.isBone) return;
        const nm = n.name || '';
        n.getWorldPosition(tmp);
        if (/foot|ankle|heel/i.test(nm) && !/hand|finger|arm|weapon/i.test(nm)) namedFeet.push(n);
        else if (/toe|ball/i.test(nm) && !/hand|finger|arm|weapon/i.test(nm)) namedToes.push(n);
        if (tmp.y <= lowCutY) lowBones.push(n);
      });
      const footBones = namedFeet.length >= 2 ? namedFeet : (namedFeet.length + namedToes.length >= 2 ? [...namedFeet, ...namedToes] : lowBones);

      if (footBones.length) {
        const steps = 36;
        const dt = clipDur / steps;
        const samples = footBones.map(() => new Array(steps + 1));
        let globalMinY = Infinity;

        for (let i = 0; i <= steps; i += 1) {
          const t = i === steps ? clipDur * 0.999 : i * dt;
          mixer.setTime(t);
          sampleRoot.updateMatrixWorld(true);
          for (let b = 0; b < footBones.length; b += 1) {
            footBones[b].getWorldPosition(tmp);
            samples[b][i] = { x: tmp.x, y: tmp.y, z: tmp.z };
            if (tmp.y < globalMinY) globalMinY = tmp.y;
          }
        }

        mixer.stopAllAction();
        mixer.uncacheRoot(sampleRoot);

        // Contact band above lowest sampled foot height (handles heel/toe roll cleanly)
        const contactY = globalMinY + Math.max(0.035, sH * 0.08);
        const groundedSteps = [];
        let dirX = 0;
        let dirZ = 0;

        for (let i = 0; i < steps; i += 1) {
          // Find the lowest bone across interval [i, i+1]
          let bestB = -1;
          let bestY = Infinity;
          for (let b = 0; b < footBones.length; b += 1) {
            const avgY = (samples[b][i].y + samples[b][i + 1].y) * 0.5;
            if (avgY < bestY) { bestY = avgY; bestB = b; }
          }
          if (bestB < 0 || bestY > contactY) continue;
          const a = samples[bestB][i];
          const c = samples[bestB][i + 1];
          // Grounded foot slides BACKWARD in an in-place walk -> character moves in (-dx, -dz)
          const fx = -(c.x - a.x);
          const fz = -(c.z - a.z);
          if (Math.hypot(fx, fz) < 1e-5) continue;
          groundedSteps.push({ fx, fz });
          dirX += fx;
          dirZ += fz;
        }

        const dirLen = Math.hypot(dirX, dirZ);
        if (groundedSteps.length >= 4 && dirLen > 1e-4) {
          const ux = dirX / dirLen;
          const uz = dirZ / dirLen;
          // Project each grounded foot displacement onto dominant walk direction to reject lateral sway
          const speeds = groundedSteps
            .map(({ fx, fz }) => (fx * ux + fz * uz) / dt)
            .filter((v) => v > 0.02)
            .sort((a, b) => a - b);

          if (speeds.length >= 3) {
            // Trimmed mean (drop outer 15% heel-strike/toe-off transitions) for clean stance velocity
            const trim = Math.floor(speeds.length * 0.15);
            const core = speeds.slice(trim, Math.max(trim + 1, speeds.length - trim));
            const stanceSpeed = core.reduce((acc, v) => acc + v, 0) / core.length;
            const stride = stanceSpeed * clipDur;
            if (stride > sH * 0.08) {
              return { stride, speed: stanceSpeed, source: 'foot contact', rootMotion: rm };
            }
          }
        }

        // Fallback: peak-to-peak foot swing if contact detection had too few frames (e.g. stylized float)
        let maxSwing = 0;
        for (let b = 0; b < footBones.length; b += 1) {
          let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
          for (const p of samples[b]) {
            if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
            if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
          }
          maxSwing = Math.max(maxSwing, Math.hypot(maxX - minX, maxZ - minZ));
        }
        if (maxSwing > sH * 0.05) {
          const stride = maxSwing * 2.0;
          return { stride, speed: stride / clipDur, source: 'foot swing', rootMotion: rm };
        }
      } else {
        mixer.stopAllAction();
        mixer.uncacheRoot(sampleRoot);
      }
    } catch {
      // Fall back cleanly to height-based stride
    }
  }

  const fallbackStride = Math.max(0.25, height * 0.85);
  return { stride: fallbackStride, speed: fallbackStride / clipDur, source: 'model scale', rootMotion: rm };
}

function stripTrackHorizontalDrift(track, duration) {
  const times = track.times;
  const vals = new Float32Array(track.values);
  const count = times.length;
  if (count < 2 || duration <= 1e-5) return vals;
  const t0 = times[0];
  const tSpan = Math.max(1e-5, times[count - 1] - t0);
  const dx = vals[(count - 1) * 3] - vals[0];
  const dz = vals[(count - 1) * 3 + 2] - vals[2];
  for (let i = 0; i < count; i += 1) {
    const u = (times[i] - t0) / tSpan;
    vals[i * 3] -= dx * u;
    vals[i * 3 + 2] -= dz * u;
  }
  return vals;
}

function applyLoopSeamBlend(track, vals, duration) {
  const times = track.times;
  const count = times.length;
  const size = track.getValueSize();
  if (count < 4 || duration <= 1e-5) return vals;
  const out = new Float32Array(vals);
  const blendWindow = duration * 0.08;
  const tEnd = times[count - 1];
  const qA = new THREE.Quaternion();
  const qB = new THREE.Quaternion();
  const isQuat = track instanceof THREE.QuaternionKeyframeTrack || size === 4;

  for (let i = count - 1; i >= 1; i -= 1) {
    const dt = tEnd - times[i];
    if (dt > blendWindow) break;
    const alpha = 1 - dt / Math.max(1e-5, blendWindow);
    const smooth = alpha * alpha * (3 - 2 * alpha);
    const o = i * size;
    if (isQuat && size === 4) {
      qA.set(out[o], out[o + 1], out[o + 2], out[o + 3]).normalize();
      qB.set(out[0], out[1], out[2], out[3]).normalize();
      qA.slerp(qB, smooth);
      out[o] = qA.x; out[o + 1] = qA.y; out[o + 2] = qA.z; out[o + 3] = qA.w;
    } else {
      for (let k = 0; k < size; k += 1) out[o + k] = out[o + k] * (1 - smooth) + out[k] * smooth;
    }
  }
  return out;
}

function tileTrack(track, clipDuration, cycles, { stripDrift, blendSeam, driftTrackName, targetDuration = null }) {
  const size = track.getValueSize();
  const srcTimes = track.times;
  const count = srcTimes.length;
  if (count === 0) return track.clone();

  let baseVals = new Float32Array(track.values);
  if (stripDrift && driftTrackName && track.name === driftTrackName) {
    baseVals = stripTrackHorizontalDrift(track, clipDuration);
  }
  if (blendSeam && cycles > 1) {
    baseVals = applyLoopSeamBlend(track, baseVals, clipDuration);
  }

  const endsAtDuration = count > 1 && Math.abs(srcTimes[count - 1] - clipDuration) < 1e-4;
  const timesOut = [];
  const valsOut = [];

  for (let c = 0; c < cycles; c += 1) {
    const offset = c * clipDuration;
    const startIdx = c > 0 && endsAtDuration ? 1 : 0;
    for (let i = startIdx; i < count; i += 1) {
      timesOut.push(offset + srcTimes[i]);
      const o = i * size;
      for (let k = 0; k < size; k += 1) valsOut.push(baseVals[o + k]);
    }
  }

  const TrackCtor = track.constructor;
  const fullTrack = new TrackCtor(track.name, timesOut, valsOut);

  // Trim cleanly to exact fractional duration so travel speed is never stretched/squashed to an integer cycle count
  if (targetDuration != null && targetDuration > 0 && timesOut.length && timesOut[timesOut.length - 1] > targetDuration + 1e-4) {
    const trimmedTimes = [];
    const trimmedVals = [];
    for (let i = 0; i < timesOut.length; i += 1) {
      if (timesOut[i] > targetDuration - 1e-4) break;
      trimmedTimes.push(timesOut[i]);
      const o = i * size;
      for (let k = 0; k < size; k += 1) trimmedVals.push(valsOut[o + k]);
    }
    const endSample = fullTrack.createInterpolant().evaluate(targetDuration);
    trimmedTimes.push(targetDuration);
    for (let k = 0; k < size; k += 1) trimmedVals.push(endSample[k]);
    return new TrackCtor(track.name, trimmedTimes, trimmedVals);
  }

  return fullTrack;
}

/**
 * Computes the world-space rotation quaternion that rotates the model's local forward axis
 * onto a target horizontal direction `dir`, preserving the model's upright tilt/roll.
 */
function facingQuaternion(anchorQuat, forwardAxis, dir) {
  const baseFwd = forwardLocalVector(forwardAxis).applyQuaternion(anchorQuat).setY(0);
  if (baseFwd.lengthSq() < 1e-6) baseFwd.set(0, 0, 1);
  baseFwd.normalize();
  const targetDir = dir.clone().setY(0);
  if (targetDir.lengthSq() < 1e-6) return anchorQuat.clone();
  targetDir.normalize();
  const angle = Math.atan2(
    baseFwd.z * targetDir.x - baseFwd.x * targetDir.z,
    baseFwd.x * targetDir.x + baseFwd.z * targetDir.z
  );
  return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle).multiply(anchorQuat);
}

function countCorners(points, closeLoop) {
  let segCount = 0;
  for (let i = 0; i < points.length - 1; i += 1) {
    if (points[i].distanceTo(points[i + 1]) >= 1e-3) segCount += 1;
  }
  if (segCount <= 1) return 0;
  return closeLoop ? segCount : segCount - 1;
}

/**
 * Builds smooth position + quaternion travel tracks along ANY polyline of 2+ world points.
 * Each straight leg runs at exact foot-matched speed (`walkTime` proportional to length), while
 * corners use dedicated turn time so adding waypoints never accelerates straight walking.
 */
function buildPolylineTravelTracks(wrapperTargetName, points, anchorPos, anchorQuat, forwardAxis, walkTime, turnBudget, closeLoop) {
  const pts = points.map((p) => new THREE.Vector3(p.x, anchorPos.y, p.z));
  const segs = [];
  let totalLen = 0;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const dir = pts[i + 1].clone().sub(pts[i]);
    const len = dir.length();
    if (len < 1e-3) continue;
    segs.push({ a: pts[i], b: pts[i + 1], len, dir: dir.clone().normalize(), quat: facingQuaternion(anchorQuat, forwardAxis, dir) });
    totalLen += len;
  }
  if (!segs.length) return [];

  // Single straight leg aligned with anchorQuat: position track only (or rotate to face target waypoint first)
  if (segs.length === 1) {
    const s = segs[0];
    const tracks = [
      new THREE.VectorKeyframeTrack(`${wrapperTargetName}.position`, [0, walkTime], [s.a.x, s.a.y, s.a.z, s.b.x, s.b.y, s.b.z]),
    ];
    if (s.quat.angleTo(anchorQuat) > 0.02) {
      tracks.push(
        new THREE.QuaternionKeyframeTrack(
          `${wrapperTargetName}.quaternion`,
          [0, walkTime],
          [s.quat.x, s.quat.y, s.quat.z, s.quat.w, s.quat.x, s.quat.y, s.quat.z, s.quat.w]
        )
      );
    }
    return tracks;
  }

  const posTimes = [];
  const posVals = [];
  const rotTimes = [];
  const rotVals = [];
  const pushPos = (t, v) => {
    if (posTimes.length && Math.abs(posTimes[posTimes.length - 1] - t) < 1e-4) return;
    posTimes.push(t); posVals.push(v.x, v.y, v.z);
  };
  const pushRot = (t, q) => {
    if (rotTimes.length && Math.abs(rotTimes[rotTimes.length - 1] - t) < 1e-4) return;
    // Keep quaternion hemisphere continuous for shortest-arc slerp
    if (rotVals.length >= 4) {
      const o = rotVals.length - 4;
      const dot = rotVals[o] * q.x + rotVals[o + 1] * q.y + rotVals[o + 2] * q.z + rotVals[o + 3] * q.w;
      if (dot < 0) q = new THREE.Quaternion(-q.x, -q.y, -q.z, -q.w);
    }
    rotTimes.push(t); rotVals.push(q.x, q.y, q.z, q.w);
  };

  let t = 0;
  pushPos(0, segs[0].a);
  pushRot(0, segs[0].quat);

  for (let i = 0; i < segs.length; i += 1) {
    const seg = segs[i];
    const legT = walkTime * (seg.len / totalLen);
    t += legT;
    pushPos(t, seg.b);
    pushRot(t, seg.quat);

    const hasNextTurn = i < segs.length - 1 || closeLoop;
    if (hasNextTurn && turnBudget > 1e-4) {
      const nextQuat = segs[(i + 1) % segs.length].quat;
      const angle = seg.quat.angleTo(nextQuat);
      const tEndTurn = t + turnBudget;
      if (angle > Math.PI * 0.85) {
        // 180-degree turnaround: insert 90° midpoint so slerp always pivots smoothly
        const mid = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI * 0.5).multiply(seg.quat);
        pushRot((t + tEndTurn) * 0.5, mid);
      }
      t = tEndTurn;
      pushPos(t, seg.b);
      pushRot(t, nextQuat);
    }
  }

  return [
    new THREE.VectorKeyframeTrack(`${wrapperTargetName}.position`, posTimes, posVals),
    new THREE.QuaternionKeyframeTrack(`${wrapperTargetName}.quaternion`, rotTimes, rotVals),
  ];
}

function polylineLength(pts) {
  let sum = 0;
  for (let i = 0; i < pts.length - 1; i += 1) sum += pts[i].distanceTo(pts[i + 1]);
  return sum;
}

/**
 * Computes exact animation-matched cycle count, duration, stride and speed for the active walk path.
 * Uses exact fractional duration (`distance / footSpeed`) so the character never skates or moonwalks
 * on short or uneven distances, plus dedicated corner turn time.
 */
export function summarizeWalk(clip, walk, anchorPos, anchorQuat, strideInfo = null) {
  const cfg = cloneWalkConfig(walk);
  const clipDur = Math.max(0.05, clip?.duration || 1);
  const pts = anchorPos && anchorQuat ? computeWalkPreviewPoints(anchorPos, anchorQuat, cfg) : [];
  let totalDistance = pts.length >= 2 ? polylineLength(pts) : 0;
  if (!totalDistance && cfg.mode !== 'off' && cfg.mode !== 'waypoints') {
    const mult = cfg.mode === 'patrol' ? 2 : cfg.mode === 'square' ? 4 : 1;
    totalDistance = Math.max(0.5, Number(cfg.distance) || 6) * mult;
  }
  const sInfo = strideInfo || { stride: 1.4, speed: 1.4 / clipDur, source: 'model scale', rootMotion: detectRootMotionStride(clip) };
  const baseStride = Math.max(0.1, sInfo.stride);
  const stride = Math.max(0.08, baseStride * cfg.strideScale);
  const footSpeed = stride / clipDur;
  const closeLoop = cfg.mode === 'patrol' || cfg.mode === 'square' || (cfg.mode === 'waypoints' && cfg.closeLoop);
  const numCorners = countCorners(pts, closeLoop);
  const turnBudget = numCorners > 0 ? Math.min(0.24, clipDur * 0.25) : 0;
  const exactWalkTime = totalDistance > 0 ? Math.max(0.05, totalDistance / footSpeed) : clipDur;
  const totalDuration = exactWalkTime + turnBudget * numCorners;
  const cycles = Math.max(1, Math.ceil(totalDuration / clipDur));
  return {
    cycles,
    exactCycles: totalDuration / clipDur,
    walkTime: exactWalkTime,
    turnBudget,
    totalDuration,
    totalDistance,
    stride,
    baseStride,
    speed: footSpeed,
    strideSource: sInfo.source,
    rootMotion: sInfo.rootMotion || detectRootMotionStride(clip),
    points: pts,
    closeLoop,
  };
}

/**
 * Builds an extended AnimationClip tiling all tracks from `baseClip` to cover the exact foot-matched
 * walk duration and driving `wrapperTargetName` smoothly along the chosen waypoint / preset path.
 */
export function buildWalkTravelClip(baseClip, wrapperTargetName, anchorPos, anchorQuat, walk, nameOverride = null, strideInfo = null) {
  const cfg = cloneWalkConfig(walk);
  const info = summarizeWalk(baseClip, cfg, anchorPos, anchorQuat, strideInfo);
  if (!baseClip || cfg.mode === 'off' || info.points.length < 2) {
    return { clip: baseClip, ...info };
  }

  const clipDur = Math.max(0.05, baseClip.duration || 1);
  const tiledTracks = baseClip.tracks.map((track) =>
    tileTrack(track, clipDur, info.cycles, {
      stripDrift: cfg.stripDrift,
      blendSeam: cfg.blendSeam,
      driftTrackName: info.rootMotion.trackName,
      targetDuration: info.totalDuration,
    })
  );
  const travelTracks = buildPolylineTravelTracks(
    wrapperTargetName,
    info.points,
    anchorPos,
    anchorQuat,
    cfg.forward,
    info.walkTime,
    info.turnBudget,
    info.closeLoop
  );
  const outName = nameOverride || `${baseClip.name || 'Walk'} (${info.totalDistance.toFixed(1)}m)`;
  const clip = new THREE.AnimationClip(outName, info.totalDuration, [...tiledTracks, ...travelTracks]);
  return { clip, ...info };
}
