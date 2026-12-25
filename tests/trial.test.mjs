import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_TOOLS_FREE, FREE_USES, FREE_USES_PER_TOOL, LICENSE_PRODUCT_ID, LICENSE_STORE_ID, hasAccess, isUnlocked } from '../src/shared/config/billing.js';
import { SINGLE_TOOL_PRODUCT_ID, TOOL_DOWNLOADS_LIMIT } from '../src/shared/config/toolProducts.js';
import { activateLicense } from '../src/services/LicenseService.js';
import { freeUsesLeftTotal, spendUse, usesLeft } from '../src/services/UsesService.js';
import worker from '../worker/index.js';

// 3 free downloads per tool (no site-wide cap; tools always open; clicking download after 3 free shows pricing popup).
test('visitors get 3 free downloads on every tool, then downloads gate without a key', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, json: async () => ({}) }); // no Worker: this browser's counts stand
  try {
    assert.equal(FREE_USES, 3);
    assert.equal(FREE_USES_PER_TOOL, 3);
    assert.equal(usesLeft('reduce-polys'), 3);
    assert.equal(usesLeft('optimise-glb'), 3);
    assert.equal(freeUsesLeftTotal(), 3);
    assert.equal(hasAccess('reduce-polys'), true);

    // 3 downloads on reduce-polys spend its 3 per-tool downloads; every other tool still has 3 free downloads.
    spendUse('reduce-polys');
    assert.equal(usesLeft('reduce-polys'), 2);
    spendUse('reduce-polys');
    assert.equal(usesLeft('reduce-polys'), 1);
    spendUse('reduce-polys');
    assert.equal(usesLeft('reduce-polys'), 0);
    assert.equal(hasAccess('reduce-polys'), ALL_TOOLS_FREE);
    assert.equal(usesLeft('optimise-glb'), 3, 'another tool still has its 3 free downloads');
    assert.equal(hasAccess('optimise-glb'), true);

    // Every other tool still gets its own 3 free downloads with no site-wide cap.
    spendUse('optimise-glb');
    spendUse('optimise-glb');
    spendUse('optimise-glb');
    assert.equal(usesLeft('optimise-glb'), 0);
    assert.equal(usesLeft('generate-lods'), 3);
    spendUse('generate-lods');
    spendUse('generate-lods');
    spendUse('generate-lods');
    assert.equal(usesLeft('generate-lods'), 0);
    assert.equal(usesLeft('texture-rewrapper'), 3, 'a 4th tool still has its own 3 free downloads');
    assert.equal(hasAccess('texture-rewrapper'), true);
    assert.equal(hasAccess(), ALL_TOOLS_FREE, 'without a tool, only a key counts');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('a £3 single-tool key unlocks that tool unlimited, while All Access unlocks every tool', async () => {
  const originalFetch = globalThis.fetch;
  const originalStorage = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  globalThis.navigator ??= { userAgent: 'Chrome/1 Windows' };
  globalThis.fetch = async (url, init) => {
    const action = String(url).split('/').pop();
    if (action === 'activate') {
      const key = Object.fromEntries(init.body).license_key;
      const productId = key === 'ALL-ACCESS' ? LICENSE_PRODUCT_ID : SINGLE_TOOL_PRODUCT_ID;
      return {
        ok: true,
        json: async () => ({
          activated: true,
          instance: { id: 'i1' },
          license_key: {},
          meta: { store_id: LICENSE_STORE_ID, product_id: productId, tool_id: productId === SINGLE_TOOL_PRODUCT_ID ? 'reduce-polys' : null },
        }),
      };
    }
    return { ok: false, json: async () => ({}) };
  };
  try {
    // reduce-polys already spent its 3 free downloads in the test above; activating a £3 key unlocks it unlimited.
    assert.equal(TOOL_DOWNLOADS_LIMIT, null);
    assert.equal(usesLeft('reduce-polys'), 0);
    assert.equal(hasAccess('reduce-polys'), ALL_TOOLS_FREE);
    assert.deepEqual(await activateLicense('SINGLE-UNLIMITED', 'reduce-polys'), { ok: true, toolId: 'reduce-polys' });
    assert.equal(isUnlocked('reduce-polys'), true);
    assert.equal(hasAccess('reduce-polys'), true);
    assert.equal(isUnlocked('optimise-glb'), false, 'single-tool key only unlocks its own tool');

    // Lifetime (internal id 'allaccess') unlocks everything permanently.
    assert.deepEqual(await activateLicense('ALL-ACCESS'), { ok: true, plan: LICENSE_PRODUCT_ID });
    assert.equal(isUnlocked('reduce-polys'), true);
    assert.equal(isUnlocked('optimise-glb'), true);
    assert.equal(hasAccess('optimise-glb'), true);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.localStorage = originalStorage;
  }
});

test('worker keeps free-download counts per network, only ever going up', async () => {
  const records = new Map();
  const env = {
    TRIALS: { get: async (key) => records.get(key) ?? null, put: async (key, value) => records.set(key, value) },
    ASSETS: { fetch: () => { throw Error('Unexpected asset request'); } },
  };
  const call = (body, ip = '198.51.100.7') => worker.fetch(new Request('https://example.test/api/uses', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': ip, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }), env).then((r) => r.json());
  assert.deepEqual((await call({ counts: {}, tool: 'reduce-polys' })).counts, { 'reduce-polys': 1 });
  assert.deepEqual((await call({ counts: { 'reduce-polys': 1 }, tool: 'reduce-polys' })).counts, { 'reduce-polys': 2 });
  // A cleared browser sends nothing, and still gets the network's count back.
  assert.deepEqual((await call({ counts: {} })).counts, { 'reduce-polys': 2 });
  // A browser can't lower a count, and unknown tools are ignored.
  assert.deepEqual((await call({ counts: { 'reduce-polys': 0, 'not-a-tool': 5 } })).counts, { 'reduce-polys': 2 });
  // The API page's sandbox mode shares the same per-IP 10-download counter.
  assert.deepEqual((await call({ counts: {}, tool: 'api-sandbox' })).counts, { 'reduce-polys': 2, 'api-sandbox': 1 });
  // Another network has its own counts.
  assert.deepEqual((await call({ counts: {} }, '203.0.113.9')).counts, {});
  // SEC-07: An attacker cannot poison a shared IP by sending an inflated client total.
  const poisoned = await call({ counts: { 'optimise-glb': 1000000 } }, '203.0.113.9');
  assert.equal(poisoned.counts['optimise-glb'], 1, 'at most +1 per call');
});

test('worker preserves the earliest trial start for an IP', async () => {
  const originalNow = Date.now;
  const start = Date.UTC(2026, 8, 30, 12);
  let now = start;
  Date.now = () => now;
  const records = new Map();
  const env = {
    TRIALS: {
      get: async (key) => records.get(key) ?? null,
      put: async (key, value) => records.set(key, value),
    },
    ASSETS: { fetch: () => { throw Error('Unexpected asset request'); } },
  };
  const request = (startedAt) => new Request('https://example.test/api/trial', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': '198.51.100.7', 'Content-Type': 'application/json' },
    body: JSON.stringify({ startedAt }),
  });
  try {
    const first = await worker.fetch(request(null), env);
    assert.equal((await first.json()).startedAt, start);
    now += 4 * 86_400_000;
    const second = await worker.fetch(request(now), env);
    assert.equal((await second.json()).startedAt, start);
    const poisoned = await worker.fetch(request(1), env);
    assert.equal((await poisoned.json()).startedAt, start, 'client-supplied ancient timestamp cannot poison IP trial');
    assert.equal(records.size, 1);
  } finally {
    Date.now = originalNow;
  }
});

test('a new visitor whose device looks like an earlier one still gets a fresh trial', async () => {
  const originalNow = Date.now;
  const start = Date.UTC(2026, 8, 30, 12);
  let now = start;
  Date.now = () => now;
  const records = new Map();
  const env = {
    TRIALS: {
      get: async (key) => records.get(key) ?? null,
      put: async (key, value) => records.set(key, value),
    },
    ASSETS: { fetch: () => { throw Error('Unexpected asset request'); } },
  };
  const deviceId = 'a1b2c3d4e5f67890a1b2c3d4e5f67890a1b2c3d4e5f67890a1b2c3d4e5f67890';
  const req = (ip, startedAt, devId) => new Request('https://example.test/api/trial', {
    method: 'POST',
    headers: { 'CF-Connecting-IP': ip, 'Content-Type': 'application/json' },
    body: JSON.stringify({ startedAt, deviceId: devId }),
  });
  try {
    // First visitor starts a trial.
    const first = await worker.fetch(req('198.51.100.7', null, deviceId), env);
    assert.equal((await first.json()).startedAt, start);

    // 4 days later a different person on another network, with the same phone
    // model (an old client still sending the same fingerprint), arrives fresh.
    now += 4 * 86_400_000;
    const stranger = await worker.fetch(req('203.0.113.99', null, deviceId), env);
    assert.equal((await stranger.json()).startedAt, now);
    assert.ok(![...records.keys()].some((key) => key.startsWith('device:')));
  } finally {
    Date.now = originalNow;
  }
});

test('owner stats count trials per day without exposing visitors', async () => {
  const day = 86_400_000;
  const now = Date.UTC(2026, 9, 2, 12);
  const originalNow = Date.now;
  Date.now = () => now;
  const records = new Map([
    ['trial:a', { value: String(now - 1000), metadata: { startedAt: now - 1000 } }],
    ['trial:b', { value: String(now - 2 * day), metadata: null }], // older record: backfilled
    ['trial:c', { value: String(now - 20 * day), metadata: { startedAt: now - 20 * day } }],
    ['usage:inspect-glb', { value: '', metadata: { count: 5 } }],
  ]);
  const env = {
    STATS_KEY: 'secret',
    TRIALS: {
      get: async (key) => records.get(key)?.value ?? null,
      put: async (key, value, opts) => records.set(key, { value, metadata: opts?.metadata ?? null }),
      list: async ({ prefix }) => ({ keys: [...records].filter(([k]) => k.startsWith(prefix)).map(([name, r]) => ({ name, metadata: r.metadata })), list_complete: true }),
    },
  };
  const ask = (auth) => worker.fetch(new Request('https://example.test/api/stats', { headers: auth ? { Authorization: auth } : {} }), env);
  try {
    assert.equal((await ask()).status, 401);
    assert.equal((await ask('Bearer wrong')).status, 401);
    const body = await (await ask('Bearer secret')).json();
    assert.deepEqual([body.total, body.today, body.active, body.last7, body.last30], [3, 1, 2, 2, 3]);
    assert.equal(body.days.length, 30);
    assert.equal(records.get('trial:b').metadata.startedAt, now - 2 * day);
    assert.ok(!JSON.stringify(body).includes('trial:'));
    assert.equal((await worker.fetch(new Request('https://example.test/api/stats'), { TRIALS: env.TRIALS })).status, 404);
  } finally {
    Date.now = originalNow;
  }
});
