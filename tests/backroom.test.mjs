import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { emitSitePulse, getRecentPulses, onSitePulse, PULSE_TYPES } from '../src/services/SitePulseBus.js';

test('Backroom route /backroom is registered in routes.js and linked in Footer', () => {
  const routesSrc = fs.readFileSync(new URL('../src/app/routes.js', import.meta.url), 'utf8');
  assert.ok(routesSrc.includes("path: '/backroom'"), 'Expected /backroom route in src/app/routes.js');
  assert.ok(routesSrc.includes('BackroomPage.js'), 'Expected lazy import of BackroomPage.js');

  const footerSrc = fs.readFileSync(new URL('../src/shared/components/Footer.js', import.meta.url), 'utf8');
  assert.ok(footerSrc.includes('href="/backroom"'), 'Expected Backroom door link in Footer.js');
});

test('SitePulseBus emits, notifies listeners, and records recent events', () => {
  const received = [];
  const off = onSitePulse((ev) => received.push(ev));

  const ev = emitSitePulse({
    type: 'tool_run',
    toolId: 'image-to-vector',
    label: 'Converted splash.png',
    intensity: 0.9,
  });

  off();

  assert.equal(received.length, 1);
  assert.equal(received[0].id, ev.id);
  assert.equal(received[0].type, 'tool_run');
  assert.equal(received[0].toolId, 'image-to-vector');
  assert.equal(received[0].color, PULSE_TYPES.tool_run.color);

  const recent = getRecentPulses();
  assert.ok(recent.some((x) => x.id === ev.id), 'Expected emitted pulse in getRecentPulses()');
});
