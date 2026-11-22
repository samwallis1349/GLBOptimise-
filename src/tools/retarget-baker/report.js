import * as THREE from 'three';

/**
 * Losslessly removes interior keyframes that can be linearly/slerp-interpolated
 * from their neighbors within `eps`. Always preserves the first and last keyframe.
 */
export function pruneRedundantKeys(track, eps = 1e-4) {
  const times = track.times;
  const values = track.values;
  const itemSize = track.getValueSize();
  const n = times.length;
  if (n <= 2) return { track, removed: 0 };

  const isQuat = track instanceof THREE.QuaternionKeyframeTrack || track.name.endsWith('.quaternion');
  const keepIndices = [0];

  const qA = new THREE.Quaternion();
  const qB = new THREE.Quaternion();
  const qMid = new THREE.Quaternion();
  const qActual = new THREE.Quaternion();

  for (let i = 1; i < n - 1; i++) {
    const prevIdx = keepIndices[keepIndices.length - 1];
    const nextIdx = i + 1;
    const t0 = times[prevIdx];
    const t1 = times[nextIdx];
    const dt = t1 - t0;
    const alpha = dt > 1e-8 ? (times[i] - t0) / dt : 0;

    let redundant = true;
    if (isQuat && itemSize === 4) {
      qA.fromArray(values, prevIdx * 4);
      qB.fromArray(values, nextIdx * 4);
      if (qA.dot(qB) < 0) qB.set(-qB.x, -qB.y, -qB.z, -qB.w);
      qMid.copy(qA).slerp(qB, alpha);
      qActual.fromArray(values, i * 4);
      const dot = Math.min(1, Math.abs(qMid.dot(qActual)));
      const angleErr = 2 * Math.acos(dot);
      if (angleErr > eps) redundant = false;
    } else {
      for (let c = 0; c < itemSize; c++) {
        const v0 = values[prevIdx * itemSize + c];
        const v1 = values[nextIdx * itemSize + c];
        const vMid = v0 + (v1 - v0) * alpha;
        const vActual = values[i * itemSize + c];
        if (Math.abs(vMid - vActual) > eps) {
          redundant = false;
          break;
        }
      }
    }

    if (!redundant) {
      keepIndices.push(i);
    }
  }
  keepIndices.push(n - 1);

  const removed = n - keepIndices.length;
  if (removed === 0) return { track, removed: 0 };

  const newTimes = new Float32Array(keepIndices.length);
  const newValues = new Float32Array(keepIndices.length * itemSize);
  for (let k = 0; k < keepIndices.length; k++) {
    const srcIdx = keepIndices[k];
    newTimes[k] = times[srcIdx];
    for (let c = 0; c < itemSize; c++) {
      newValues[k * itemSize + c] = values[srcIdx * itemSize + c];
    }
  }

  const TrackCtor = track.constructor;
  return {
    track: new TrackCtor(track.name, newTimes, newValues),
    removed,
  };
}

/**
 * Checks a baked clip for loop pop between its first and last frame.
 */
export function checkLoopPop(clip, targetHipHeight = 1) {
  let maxAngleDeg = 0;
  let maxAngleBone = null;
  let hipDelta = 0;

  const qStart = new THREE.Quaternion();
  const qEnd = new THREE.Quaternion();

  for (const track of clip.tracks || []) {
    const n = track.times.length;
    if (n < 2) continue;
    const itemSize = track.getValueSize();

    if (track.name.endsWith('.quaternion') && itemSize === 4) {
      qStart.fromArray(track.values, 0).normalize();
      qEnd.fromArray(track.values, (n - 1) * 4).normalize();
      const dot = Math.min(1, Math.abs(qStart.dot(qEnd)));
      const deg = THREE.MathUtils.radToDeg(2 * Math.acos(dot));
      if (deg > maxAngleDeg) {
        maxAngleDeg = deg;
        maxAngleBone = track.name.replace(/\.quaternion$/, '');
      }
    } else if (track.name.endsWith('.position') && itemSize === 3) {
      const dx = track.values[(n - 1) * 3] - track.values[0];
      const dy = track.values[(n - 1) * 3 + 1] - track.values[1];
      const dz = track.values[(n - 1) * 3 + 2] - track.values[2];
      hipDelta = Math.max(hipDelta, Math.hypot(dx, dy, dz));
    }
  }

  const detected = maxAngleDeg > 18 || hipDelta > targetHipHeight * 0.12;
  return {
    detected,
    maxAngleDeg: +maxAngleDeg.toFixed(1),
    maxAngleBone,
    hipDelta: +hipDelta.toFixed(3),
    message: detected
      ? `Start and end poses differ by ${maxAngleDeg.toFixed(1)}°${maxAngleBone ? ` on ${maxAngleBone}` : ''} (loop pop if played as a loop).`
      : 'Start and end poses line up cleanly.',
  };
}

/**
 * Checks quaternion tracks for one-frame rotation spikes (a sudden jump > 45° that
 * snaps back on the immediately following keyframe).
 */
export function checkRotationSpikes(clip, spikeThresholdDeg = 45, returnThresholdDeg = 22) {
  const spikes = [];
  const qPrev = new THREE.Quaternion();
  const qCur = new THREE.Quaternion();
  const qNext = new THREE.Quaternion();

  const angleDeg = (a, b) => {
    const dot = Math.min(1, Math.abs(a.dot(b)));
    return THREE.MathUtils.radToDeg(2 * Math.acos(dot));
  };

  for (const track of clip.tracks || []) {
    if (!track.name.endsWith('.quaternion') || track.getValueSize() !== 4) continue;
    const n = track.times.length;
    if (n < 3) continue;
    const boneName = track.name.replace(/\.quaternion$/, '');

    for (let i = 1; i < n - 1; i++) {
      qPrev.fromArray(track.values, (i - 1) * 4).normalize();
      qCur.fromArray(track.values, i * 4).normalize();
      qNext.fromArray(track.values, (i + 1) * 4).normalize();

      const stepIn = angleDeg(qPrev, qCur);
      const stepOut = angleDeg(qCur, qNext);
      const span = angleDeg(qPrev, qNext);

      if (stepIn >= spikeThresholdDeg && stepOut >= spikeThresholdDeg && span <= returnThresholdDeg) {
        spikes.push({
          bone: boneName,
          frameIndex: i,
          time: +track.times[i].toFixed(3),
          angleDeg: +Math.max(stepIn, stepOut).toFixed(1),
        });
      }
    }
  }

  return {
    detected: spikes.length > 0,
    count: spikes.length,
    spikes,
    message:
      spikes.length > 0
        ? `${spikes.length} one-frame rotation spike${spikes.length === 1 ? '' : 's'} detected (${spikes[0].bone} at ${spikes[0].time}s, ${spikes[0].angleDeg}°).`
        : 'No one-frame rotation spikes.',
  };
}

/**
 * Checks whether the target feet slide horizontally during planted stance windows.
 */
export function checkFootSliding(leftFootWorldPositions, rightFootWorldPositions, leftPlanted, rightPlanted, targetHipHeight = 1) {
  const measureMaxSlide = (positions, plantedInfo) => {
    if (!positions?.length || !plantedInfo?.windows?.length) return 0;
    let maxDrift = 0;
    for (const win of plantedInfo.windows) {
      if (win.end <= win.start) continue;
      const p0 = positions[win.start];
      for (let i = win.start + 1; i <= win.end; i++) {
        const d = Math.hypot(positions[i].x - p0.x, positions[i].z - p0.z);
        if (d > maxDrift) maxDrift = d;
      }
    }
    return maxDrift;
  };

  const leftDrift = measureMaxSlide(leftFootWorldPositions, leftPlanted);
  const rightDrift = measureMaxSlide(rightFootWorldPositions, rightPlanted);
  const maxDrift = Math.max(leftDrift, rightDrift);
  const ratio = maxDrift / Math.max(0.05, targetHipHeight);
  const detected = ratio > 0.035;

  return {
    detected,
    maxDriftMeters: +maxDrift.toFixed(4),
    ratio: +ratio.toFixed(3),
    message: detected
      ? `Foot sliding detected (${(ratio * 100).toFixed(1)}% of leg length while planted).`
      : 'Feet stay planted during stance frames.',
  };
}
