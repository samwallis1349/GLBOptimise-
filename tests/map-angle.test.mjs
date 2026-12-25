import test from 'node:test';
import assert from 'node:assert/strict';
import { formatMapAngle, lineAngleFromTilt, measureMapAngle, tiltFromLineAngle } from '../src/shared/image/mapAngle.js';

/** A ground plane of uneven coloured tiles seen from a known camera. */
function ground(tilt, turn, size = 480) {
  const t = tilt * Math.PI / 180, r = turn * Math.PI / 180, data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const depth = y / Math.sin(t);
    const gx = Math.floor((x * Math.cos(r) + depth * Math.sin(r)) / 46), gy = Math.floor((depth * Math.cos(r) - x * Math.sin(r)) / 46);
    const shade = 60 + Math.abs((gx * 73856093) ^ (gy * 19349663)) % 140;
    data.set([shade, shade, shade, 255], (y * size + x) * 4);
  }
  return { data, width: size, height: size };
}

test('finds the camera angle on hard-edged pixel art, however the grid is turned', () => {
  for (const tilt of [20, 25, 30, 35.3, 45]) for (const turn of [45, 38, 54]) {
    const m = measureMapAngle(ground(tilt, turn));
    assert.ok(Math.abs(m.degrees - tilt) <= 1.5, `${tilt}° turned ${turn}° read as ${m.degrees}°`);
    assert.equal(m.confidence, 'high');
  }
});

test('says it does not know instead of guessing', () => {
  const size = 200, flat = { data: new Uint8ClampedArray(size * size * 4).fill(255), width: size, height: size };
  assert.equal(measureMapAngle(flat).degrees, null);
  let seed = 7;
  const noise = { ...flat, data: flat.data.map((_, i) => (i % 4 === 3 ? 255 : (seed = seed * 16807 % 2147483647) % 256)) };
  assert.equal(measureMapAngle(noise).degrees, null);
});

test('a 2:1 grid is a 30° camera, and labels show when it is an estimate', () => {
  assert.ok(Math.abs(lineAngleFromTilt(30) - 26.565) < 0.01);
  assert.ok(Math.abs(tiltFromLineAngle(26.565) - 30) < 0.01);
  assert.equal(formatMapAngle({ degrees: 30.2, confidence: 'high' }), '30.2°');
  assert.equal(formatMapAngle({ degrees: 36.6, confidence: 'low' }), '~37°');
  assert.equal(formatMapAngle({ degrees: null, confidence: 'none' }), '');
});
