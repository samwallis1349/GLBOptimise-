import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSpritePose, patrolAxis } from '../isometric-world-animator/src/engine/gifSpriteDecoder.ts';

const frames = Array.from({ length: 8 }, (_, i) => ({ delayMs: 110, cumulativeEndMs: (i + 1) * 110 }));
const walker = { u: 0.5, v: 0.5, motionMode: 'path', motionSpeed: 1.3, frameRateScale: 1, pathLoop: 'ping-pong', pathPoints: [{ u: 0.3, v: 0.6 }, { u: 0.6, v: 0.5 }] };
const pose = (o, phase, extra = 0) => evaluateSpritePose(o, phase * 6 + extra, phase, 6, true, 26.57, 1.5, frames, 880);

test('a looping walker ends where it started, on the next walk frame', () => {
  const start = pose(walker, 0), end = pose(walker, 0.9999);
  assert.ok(Math.hypot(start.u - end.u, start.v - end.v) < 0.001);
  assert.equal(start.frameIndex, 0);
  assert.equal(end.frameIndex, 7);
});

test('both halves of the loop crossfade draw the walker in one place', () => {
  for (const p of [0.7, 0.8, 0.95]) assert.deepEqual(pose(walker, p), pose(walker, p, 6));
});

test('patrol follows the map lines on any map shape, the same way as its guide line', () => {
  for (const aspect of [1, 16 / 9, 0.7]) {
    const o = { u: 0.5, v: 0.5, motionMode: 'patrol', motionRadius: 0.1, motionSpeed: 1 };
    const at = (p) => evaluateSpritePose(o, p * 6, p, 6, true, 26.57, aspect);
    const a = at(0), b = at(0.5);
    const drawn = (Math.atan2((b.v - a.v) / aspect, b.u - a.u) * 180) / Math.PI;
    assert.ok(Math.abs(drawn - 26.57) < 0.1, `${aspect}: ${drawn}`);
    const axis = patrolAxis(26.57, aspect);
    assert.ok(Math.abs((b.v - a.v) / (b.u - a.u) - axis.dv / axis.du) < 1e-6);
  }
});

test('walkers turn to face the way they go', () => {
  assert.equal(pose(walker, 0.1).flipX, false);
  assert.equal(pose(walker, 0.6).flipX, true);
  assert.equal(pose({ ...walker, facingLeftByDefault: true }, 0.1).flipX, true);
});
