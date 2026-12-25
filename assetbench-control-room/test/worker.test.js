import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from '../worker/src/crypto.js';
import { planWindow, mergeRows, lit } from '../worker/src/gql.js';
import { classifyAgent, classifyReferrer, normalisePath } from '../worker/src/classify.js';
import { buildDashboard, detectSpikes, windowFor } from '../worker/src/analytics.js';
import { getConfig } from '../worker/src/config.js';
import { makeMockFetch, memoryKV } from './mock-cf.js';

test('password hash round-trip', async () => {
  const h = await hashPassword('correct horse battery staple');
  assert.ok(h.startsWith('pbkdf2-sha256$100000$'));
  assert.equal(await verifyPassword('correct horse battery staple', h), true);
  assert.equal(await verifyPassword('wrong', h), false);
  await assert.rejects(() => verifyPassword('x', ''));
});

test('graphql literal escaping', () => {
  assert.equal(lit({ a: 'x"y', b: [1, 'z'], c: undefined }), '{a:"x\\"y",b:[1,"z"]}');
});

test('planWindow respects plan limits', () => {
  const now = Date.UTC(2026, 11, 16, 12);
  const end = Date.UTC(2026, 11, 16);
  const start = end - 90 * 86400e3;
  const p = planWindow({ enabled: true, maxDuration: 86400, notOlderThan: 8 * 86400 }, start, end, 4, now);
  assert.equal(p.chunks.length, 4);
  assert.ok(p.chunks.every(([a, b]) => b - a <= 86400e3));
  assert.ok(p.note.includes('8 days'));
  assert.equal(planWindow({ enabled: false }, start, end, 4, now).disabled, true);
  const wide = planWindow(null, start, end, 4, now);
  assert.equal(wide.chunks.length, 1);
  assert.equal(wide.note, null);
});

test('mergeRows sums counts and weights averages', () => {
  const rows = mergeRows(
    [
      [{ count: 10, dimensions: { p: '/a' }, avg: { t: 100 } }],
      [{ count: 30, dimensions: { p: '/a' }, avg: { t: 200 } }, { count: 5, dimensions: { p: '/b' } }],
    ],
    ['p']
  );
  const a = rows.find((r) => r.p === '/a');
  assert.equal(a.count, 40);
  assert.equal(a['avg.t'], 175);
});

test('classification', () => {
  assert.equal(classifyAgent('Mozilla/5.0 (compatible; Googlebot/2.1)').name, 'Googlebot');
  assert.equal(classifyAgent('python-requests/2.31').bot, true);
  assert.equal(classifyAgent('Mozilla/5.0 (iPhone) Safari').bot, false);
  const own = ['assetbench.co.uk'];
  assert.equal(classifyReferrer('www.google.co.uk', own).kind, 'Search');
  assert.equal(classifyReferrer('gemini.google.com', own).kind, 'AI assistant');
  assert.equal(classifyReferrer('', own).kind, 'Direct');
  assert.equal(classifyReferrer('assetbench.co.uk', own).kind, 'Internal');
  assert.equal(normalisePath('/tools/x/index.html'), '/tools/x');
});

test('spike detection', () => {
  const s = Array.from({ length: 14 }, (_, i) => ({ t: i, requests: i === 10 ? 900 : 100 + (i % 3) * 10 }));
  const sp = detectSpikes(s, 'requests');
  assert.equal(sp.length, 1);
  assert.equal(sp[0].t, 10);
});

test('24h window uses complete hours; day windows use complete days', () => {
  const w = windowFor('24h', Date.UTC(2026, 11, 16, 12, 34));
  assert.equal(new Date(w.end).toISOString(), '2026-12-16T12:00:00.000Z');
  const d = windowFor('7d', Date.UTC(2026, 11, 16, 12, 34));
  assert.equal(new Date(d.start).toISOString(), '2026-12-09T00:00:00.000Z');
});

const env = () => ({
  KV: memoryKV(),
  CF_API_TOKEN: 'test',
  CF_ZONE_ID: 'zone123',
  CF_ACCOUNT_ID: 'acct123',
  RUM_SITE_TAG_MAIN: 'tagMain',
  RUM_SITE_TAG_HABITAT: 'tagHab',
});

for (const period of ['24h', '7d', '30d', '90d']) {
  for (const site of ['all', 'main', 'habitat']) {
    test(`pipeline builds valid queries and payload: ${period}/${site}`, async () => {
      const mock = makeMockFetch();
      globalThis.fetch = mock;
      const e = env();
      const p = await buildDashboard(e, getConfig(e), period, site);
      for (const [k, s] of Object.entries(p.sources)) assert.equal(s.status, 'ok', `${k}: ${s.message}`);
      assert.ok(mock.calls.length <= 40, `too many API calls: ${mock.calls.length}`);
      assert.ok(p.insights);
    });
  }
}

test('a failing dataset is isolated and reported', async () => {
  globalThis.fetch = makeMockFetch({ fail: ['firewallEventsAdaptiveGroups', 'rumPageloadEventsAdaptiveGroups'] });
  const e = env();
  const p = await buildDashboard(e, getConfig(e), '7d', 'all');
  assert.equal(p.sources.security.status, 'error');
  assert.equal(p.sources.rum.status, 'error');
  assert.equal(p.sources.zone.status, 'ok');
  assert.equal(p.sources.edge.status, 'ok');
});

test('missing site tag → Web Analytics unavailable (no invented data)', async () => {
  globalThis.fetch = makeMockFetch();
  const e = { ...env(), RUM_SITE_TAG_HABITAT: '' };
  const p = await buildDashboard(e, getConfig(e), '7d', 'habitat');
  assert.equal(p.sources.rum.status, 'unavailable');
});
