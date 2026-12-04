import * as THREE from 'three';
import { buildWalkTravelClip, cloneWalkConfig, measureAnimationStride } from './walkTravel.js';

/**
 * Default per-instance scene timeline settings:
 *   startDelay: seconds to hold initial pose before Step 1 begins
 *   endMode:    'hold' | 'loop' | 'reset'
 *   steps:      optional extra chained actions [{ clipIndex, wait }] after the primary clip
 */
export const DEFAULT_SCENE_ANIM = {
  startDelay: 0,
  endMode: 'hold', // 'hold' | 'loop' | 'reset' — hold keeps fallen/finished poses in place!
  steps: [],       // extra chained clips after primary clip: [{ clipIndex: number, wait: number }]
};

export function cloneSceneAnim(cfg) {
  return {
    startDelay: Math.max(0, Number(cfg?.startDelay) || 0),
    endMode: ['hold', 'loop', 'reset'].includes(cfg?.endMode) ? cfg.endMode : 'hold',
    steps: Array.isArray(cfg?.steps)
      ? cfg.steps.map((st) => ({ clipIndex: Number(st.clipIndex) || 0, wait: Math.max(0, Number(st.wait) || 0) }))
      : [],
  };
}

function sampleTrackAt(track, time) {
  const interp = track.createInterpolant();
  return Array.from(interp.evaluate(time));
}

function appendKey(times, vals, t, v, size, isQuat) {
  if (times.length && Math.abs(times[times.length - 1] - t) < 1e-4) {
    // Overwrite exact-timestamp sample smoothly
    const o = vals.length - size;
    for (let k = 0; k < size; k += 1) vals[o + k] = v[k];
    return;
  }
  if (isQuat && size === 4 && vals.length >= 4) {
    const o = vals.length - 4;
    const dot = vals[o] * v[0] + vals[o + 1] * v[1] + vals[o + 2] * v[2] + vals[o + 3] * v[3];
    if (dot < 0) v = [-v[0], -v[1], -v[2], -v[3]];
  }
  times.push(t);
  for (let k = 0; k < size; k += 1) vals.push(v[k]);
}

/**
 * Stitches an ordered list of timed clip segments [{ clip, startTime, duration }] into one
 * continuous AnimationClip:
 *  - Holds frame 0 of the first segment during any initial startDelay (0 -> firstStart).
 *  - Crossfades smoothly across consecutive clips (0.18s blend) while keeping the wrapper's
 *    walked position/rotation locked at where the previous walk segment ended!
 *  - Pads a final hold keyframe out to `padToDuration` when `endMode === 'hold'`.
 */
export function stitchSegmentsToClip(segments, { name = 'SceneClip', endMode = 'hold', padToDuration = 0, wrapperTargetName = null } = {}) {
  if (!segments.length) return null;

  // Discover every unique track target across all segments
  const trackMeta = new Map(); // trackName -> { Ctor, size, isQuat, firstVal }
  for (const seg of segments) {
    for (const tr of seg.clip.tracks) {
      if (trackMeta.has(tr.name)) continue;
      const size = tr.getValueSize();
      const isQuat = tr instanceof THREE.QuaternionKeyframeTrack || (tr.name.endsWith('.quaternion') && size === 4);
      trackMeta.set(tr.name, {
        Ctor: tr.constructor,
        size,
        isQuat,
        firstVal: Array.from(tr.values.slice(0, size)),
      });
    }
  }

  const lastSeg = segments[segments.length - 1];
  const naturalEnd = lastSeg.startTime + lastSeg.duration;
  const finalDuration = Math.max(naturalEnd, padToDuration || 0, 0.05);
  const outTracks = [];

  for (const [trackName, meta] of trackMeta.entries()) {
    const { Ctor, size, isQuat, firstVal } = meta;
    const times = [];
    const vals = [];
    let lastKnown = firstVal.slice();

    // Hold initial pose from 0 -> first segment start if there is a Start Delay
    const firstStart = segments[0].startTime;
    if (firstStart > 1e-4) {
      appendKey(times, vals, 0, lastKnown, size, isQuat);
      appendKey(times, vals, Math.max(0, firstStart - 0.01), lastKnown, size, isQuat);
    }

    for (let sIdx = 0; sIdx < segments.length; sIdx += 1) {
      const seg = segments[sIdx];
      const tr = seg.clip.tracks.find((t) => t.name === trackName);
      if (!tr || !tr.times.length) {
        // Track absent in this segment (e.g. wrapper position during Step 2 "Die" after Step 1 "Walk"):
        // hold its last known value so the character stays at its walked destination!
        appendKey(times, vals, seg.startTime, lastKnown, size, isQuat);
        appendKey(times, vals, seg.startTime + seg.duration, lastKnown, size, isQuat);
        continue;
      }

      const blendIn = sIdx > 0 && !trackName.startsWith(`${wrapperTargetName}.`) ? Math.min(0.18, seg.duration * 0.25) : 0;
      const prevEndVal = lastKnown.slice();

      for (let i = 0; i < tr.times.length; i += 1) {
        const localT = tr.times[i];
        const globalT = seg.startTime + localT;
        const o = i * size;
        let v = Array.from(tr.values.slice(o, o + size));

        if (blendIn > 1e-4 && localT < blendIn) {
          const u = localT / blendIn;
          const sm = u * u * (3 - 2 * u);
          if (isQuat && size === 4) {
            const qA = new THREE.Quaternion(...prevEndVal).normalize();
            const qB = new THREE.Quaternion(...v).normalize();
            qA.slerp(qB, sm);
            v = [qA.x, qA.y, qA.z, qA.w];
          } else {
            v = v.map((val, k) => prevEndVal[k] * (1 - sm) + val * sm);
          }
        }
        appendKey(times, vals, globalT, v, size, isQuat);
        lastKnown = v;
      }

      // If segment waits before next segment, hold pose across the gap
      const nextSeg = segments[sIdx + 1];
      if (nextSeg && nextSeg.startTime > seg.startTime + seg.duration + 1e-4) {
        appendKey(times, vals, nextSeg.startTime - 0.01, lastKnown, size, isQuat);
      }
    }

    // Pad final pose to scene end when holding last frame
    if (endMode === 'hold' && finalDuration > naturalEnd + 1e-4) {
      appendKey(times, vals, finalDuration, lastKnown, size, isQuat);
    } else if (endMode === 'reset' && finalDuration > naturalEnd + 0.05) {
      appendKey(times, vals, naturalEnd + 0.05, firstVal, size, isQuat);
      appendKey(times, vals, finalDuration, firstVal, size, isQuat);
    }

    if (times.length) outTracks.push(new Ctor(trackName, times, vals));
  }

  return new THREE.AnimationClip(name, finalDuration, outTracks);
}

/**
 * Builds the complete synced AnimationClip for one scene instance (Start Delay + Step 1 + Walk Path +
 * chained Steps 2..N + Hold/Reset ending). Works identically for live viewport playback AND GLB/FBX export!
 */
export function buildCharacterSceneClip({
  clips,
  primaryClipIndex = 0,
  walk,
  sceneAnim,
  wrapperTargetName,
  anchorPos,
  anchorQuat,
  strideInfo,
  rootObjectForStride = null,
  padToDuration = 0,
  clipName = null,
}) {
  if (!clips?.length) return null;
  const sCfg = cloneSceneAnim(sceneAnim);
  const wCfg = cloneWalkConfig(walk);
  const pIdx = Math.min(Math.max(0, primaryClipIndex), clips.length - 1);
  const firstBase = clips[pIdx];
  if (!firstBase) return null;

  const segments = [];
  let cursor = sCfg.startDelay;

  // Step 1: primary clip (with optional Walk Path extension!)
  const hasWalk = wCfg.mode !== 'off' && (wCfg.mode !== 'waypoints' || wCfg.waypoints.length > 0);
  let step1Clip = firstBase;
  if (hasWalk) {
    const sInfo = strideInfo || measureAnimationStride(rootObjectForStride, firstBase);
    const built = buildWalkTravelClip(firstBase, wrapperTargetName, anchorPos, anchorQuat, wCfg, firstBase.name, sInfo);
    step1Clip = built.clip;
  }
  const step1Dur = Math.max(0.05, step1Clip.duration || 1);
  segments.push({ clip: step1Clip, startTime: cursor, duration: step1Dur });
  cursor += step1Dur;

  // Chained Steps 2..N (e.g. Walk -> Attack, or Idle -> Die!)
  for (const st of sCfg.steps) {
    const c = clips[Math.min(Math.max(0, st.clipIndex), clips.length - 1)];
    if (!c) continue;
    cursor += Math.max(0, Number(st.wait) || 0);
    const dur = Math.max(0.05, c.duration || 1);
    segments.push({ clip: c, startTime: cursor, duration: dur });
    cursor += dur;
  }

  // If this is a plain single clip with no delay, no walk, no extra steps, and no pad needed, return cleanly
  const isSimple = segments.length === 1 && sCfg.startDelay === 0 && !hasWalk && padToDuration <= step1Dur + 1e-4 && sCfg.endMode !== 'reset';
  if (isSimple) {
    return {
      clip: clipName ? new THREE.AnimationClip(clipName, step1Clip.duration, step1Clip.tracks.map((t) => t.clone())) : step1Clip,
      naturalEnd: cursor,
      duration: step1Clip.duration,
      segments,
    };
  }

  const stitched = stitchSegmentsToClip(segments, {
    name: clipName || `${firstBase.name || 'Action'} Scene`,
    endMode: sCfg.endMode,
    padToDuration,
    wrapperTargetName,
  });
  return {
    clip: stitched,
    naturalEnd: cursor,
    duration: stitched.duration,
    segments,
  };
}

/**
 * Computes a clean point `stopGap` metres in front of `targetPos` along the line from `moverPos` -> `targetPos`.
 */
export function computeWalkToTargetPoint(moverPos, targetPos, stopGap = 1.2) {
  const dx = targetPos.x - moverPos.x;
  const dz = targetPos.z - moverPos.z;
  const dist = Math.hypot(dx, dz);
  if (dist <= stopGap + 0.1) return null;
  const travel = dist - stopGap;
  return {
    x: Number((moverPos.x + (dx / dist) * travel).toFixed(2)),
    z: Number((moverPos.z + (dz / dist) * travel).toFixed(2)),
  };
}

/**
 * Computes a rotation Y angle (radians) that turns `moverObj` so its local `forwardAxis` faces `targetPos`.
 */
export function computeFaceYaw(moverPos, targetPos, forwardAxis = '+z') {
  const dx = targetPos.x - moverPos.x;
  const dz = targetPos.z - moverPos.z;
  if (Math.hypot(dx, dz) < 1e-4) return null;
  const worldAngle = Math.atan2(dx, dz); // angle from +Z toward +X
  const axisOffset = forwardAxis === '-z' ? Math.PI : forwardAxis === '+x' ? -Math.PI / 2 : forwardAxis === '-x' ? Math.PI / 2 : 0;
  return worldAngle + axisOffset;
}
