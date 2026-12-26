import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import worker, { UsageCounter } from '../worker/index.js';
import { ADSENSE_ENABLED, ADSENSE_SLOTS, adSlotFor } from '../src/shared/config/ads.js';

const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/140', 'CF-Connecting-IP': '198.51.100.7' };
const DAY = 86_400_000;

function memoryEnv(extra = {}) {
  const kv = new Map();
  const files = new Map();
  const store = new Map();
  const storage = {
    async get(key) { return store.get(key); },
    async put(key, value) { if (typeof key === 'object') for (const [k, v] of Object.entries(key)) store.set(k, v); else store.set(key, value); },
    async list({ prefix = '', end = '\uffff' } = {}) { return new Map([...store].filter(([k]) => k.startsWith(prefix) && k < end).sort()); },
    async delete(keys) { for (const k of [].concat(keys)) store.delete(k); },
  };
  const env = {
    TRIALS: {
      get: async (key, type) => { const v = kv.get(key)?.value ?? null; return type === 'json' && v ? JSON.parse(v) : v; },
      getWithMetadata: async (key) => ({ value: kv.get(key)?.value ?? null, metadata: kv.get(key)?.metadata ?? null }),
      put: async (key, value, opts) => { kv.set(key, { value, metadata: opts?.metadata ?? null }); },
      delete: async (key) => { kv.delete(key); },
      list: async ({ prefix }) => ({ keys: [...kv].filter(([k]) => k.startsWith(prefix)).map(([name, r]) => ({ name, metadata: r.metadata })), list_complete: true }),
    },
    PACKS: {
      get: async (key) => files.get(key) ?? null,
      put: async (key, body) => { files.set(key, { body }); },
      delete: async (key) => { files.delete(key); },
    },
    ...extra,
  };
  const counter = new UsageCounter({ storage }, env);
  env.USAGE = { idFromName: (n) => n, get: () => ({ fetch: (url, init) => counter.fetch(new Request(url, init)) }) };
  return { env, kv, files, store };
}
const call = (env, path, init = {}) => worker.fetch(new Request(`https://x.test${path}`, { ...init, headers: { ...UA, ...init.headers } }), env);

test('Robot Lair pictures are refused and nothing is stored', async () => {
  const { env, kv, files } = memoryEnv();
  const body = new FormData();
  body.append('meta', JSON.stringify({ name: 'Holiday', sourceName: 'holiday.jpg' }));
  body.append('colouring', new Blob([new Uint8Array(20)], { type: 'image/png' }), 'a.png');
  assert.equal((await call(env, '/api/lair-inbox/submit', { method: 'POST', body })).status, 410);
  assert.equal(kv.size, 0);
  assert.equal(files.size, 0);
});

test('no page sends finished pictures to the inbox any more', () => {
  for (const file of ['src/pages/vault/workshop/RobotLair.js', 'src/shared/components/ActionColouringWidget.js']) {
    assert.doesNotMatch(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), /lair-inbox|ToShopAgent/, file);
  }
});

test('the owner can still list and delete a picture saved before', async () => {
  const { env, kv, files } = memoryEnv({ API_ADMIN_KEY: 'owner-key-for-tests' });
  const auth = { headers: { Authorization: 'Bearer owner-key-for-tests' } };
  const id = 'lair-old-one-abc123';
  kv.set('lair_inbox_items', { value: JSON.stringify([{ id, name: 'Old one', hasMaster: true, hasZip: true }]) });
  for (const role of ['colouring', 'master', 'zip']) files.set(`lair-inbox/${id}/${role}`, { body: 'x' });
  assert.equal((await call(env, '/api/lair-inbox/items')).status, 401);
  assert.equal((await call(env, `/api/lair-inbox/item?id=${id}`, { method: 'DELETE' })).status, 401);
  assert.equal(files.size, 3, 'a stranger can delete nothing');
  assert.equal((await (await call(env, '/api/lair-inbox/items', auth)).json()).items.length, 1);
  assert.equal((await call(env, `/api/lair-inbox/item?id=${id}`, { method: 'DELETE', ...auth })).status, 200);
  assert.equal(files.size, 0);
  assert.equal((await (await call(env, '/api/lair-inbox/items', auth)).json()).items.length, 0);
});

test('a new visitor only adds one to the day, with no cookie and nothing about them', async () => {
  const { env, kv, store } = memoryEnv();
  const res = await call(env, '/api/visit', { method: 'POST' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Set-Cookie'), null);
  await call(env, '/api/visit', { method: 'POST' });
  await call(env, '/api/visit', { method: 'POST', headers: { 'User-Agent': 'Googlebot/2.1' } });
  assert.equal((await call(env, '/api/visit')).status, 405);
  const today = new Date().toISOString().slice(0, 10);
  assert.deepEqual([...store].filter(([k]) => k !== 'since'), [[`visit:${today}`, 2]]);
  assert.equal(kv.size, 0, 'no record per visitor');
});

test('daily totals are dropped after 400 days', async () => {
  const { env, store } = memoryEnv();
  const day = (n) => `visit:${new Date(Date.now() - n * DAY).toISOString().slice(0, 10)}`;
  store.set(day(401), 5);
  store.set(day(399), 7);
  await call(env, '/api/visit', { method: 'POST' });
  assert.equal(store.has(day(401)), false);
  assert.equal(store.get(day(399)), 7);
});

test('an old open tab gets its answer, stores nothing and loses the 10-year cookie', async () => {
  const { env, kv } = memoryEnv();
  const start = Date.now() - 5 * DAY;
  const res = await call(env, '/api/trial', { method: 'POST', body: JSON.stringify({ startedAt: start }) });
  assert.equal((await res.json()).startedAt, start);
  assert.match(res.headers.get('Set-Cookie'), /^__ab_trial=; .*Max-Age=0/);
  assert.equal(kv.size, 0);
});

test('the free-download cookie now lasts a year, and still counts', async () => {
  const { env } = memoryEnv();
  const res = await call(env, '/api/uses', { method: 'POST', body: JSON.stringify({ tool: 'reduce-polys' }) });
  assert.match(res.headers.get('Set-Cookie'), /^__ab_uses=.*Max-Age=31536000;/);
  assert.equal((await res.json()).counts['reduce-polys'], 1);
});

test('owner stats add the new daily totals to the older records', async () => {
  const { env, kv, store } = memoryEnv({ STATS_KEY: 'secret' });
  const now = Date.now();
  kv.set('trial:a', { value: String(now - 10 * DAY), metadata: { startedAt: now - 10 * DAY } });
  store.set(`visit:${new Date(now).toISOString().slice(0, 10)}`, 4);
  const body = await (await call(env, '/api/stats', { headers: { Authorization: 'Bearer secret' } })).json();
  assert.deepEqual([body.total, body.today, body.last7, body.last30], [5, 4, 4, 5]);
  assert.equal(body.days.at(-1).trials, 4);
});

test('the browser counts once, only with Analytics on, and clears the old copies', async () => {
  const box = new Map();
  const saved = {};
  for (const k of ['localStorage', 'indexedDB', 'document', 'fetch']) saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
  const set = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  let sent = 0;
  let dropped = 0;
  const doc = { cookie: '' };
  set('localStorage', { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) });
  set('indexedDB', { deleteDatabase: () => { dropped++; } });
  set('document', doc);
  set('fetch', async (url) => { assert.equal(url, '/api/visit'); sent++; return new Response('{}'); });
  try {
    const { setConsent } = await import('../src/services/ConsentService.js');
    const { countNewVisitor } = await import('../src/services/VisitService.js');
    countNewVisitor();
    countNewVisitor();
    assert.equal(sent, 1, 'once per browser');

    setConsent({ analytics: false });
    assert.equal(box.has('assetbench_visited_v1'), false, 'switching Analytics off forgets it');
    countNewVisitor();
    assert.equal(sent, 1, 'nothing is sent while Analytics is off');
    assert.equal(box.has('assetbench_visited_v1'), false);

    setConsent({ analytics: true });
    box.set('assetbench_trial_v2', '1760000000000');
    doc.cookie = '__ab_trial=1760000000000';
    countNewVisitor();
    assert.equal(sent, 1, 'someone counted under the old system is not counted again');
    assert.equal(box.has('assetbench_trial_v2'), false);
    assert.match(doc.cookie, /^__ab_trial=; .*Max-Age=0/);
    assert.ok(dropped > 0);
  } finally {
    for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; }
  }
});

test('ads are off everywhere, and the privacy page matches', async () => {
  assert.equal(ADSENSE_ENABLED, false);
  for (const placement of Object.keys(ADSENSE_SLOTS)) assert.equal(adSlotFor(placement), null);
  const { document } = parseHTML('<html><body><main></main></body></html>');
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { value: document, configurable: true, writable: true });
  try {
    const { render } = await import('../src/pages/privacy/PrivacyPage.js');
    const main = document.querySelector('main');
    render(main);
    const text = main.textContent.replace(/\s+/g, ' ');
    for (const wrong of ['does not set cookies', 'explicitly submit', 'time of your first visit', 'We use Google AdSense', '10 years', 'undefined']) assert.ok(!text.includes(wrong), wrong);
    for (const right of ['doesn’t show ads at the moment', 'ab_session', 'daily totals, for about 400 days']) assert.ok(text.includes(right), right);
  } finally {
    if (saved) Object.defineProperty(globalThis, 'document', saved); else delete globalThis.document;
  }
});
