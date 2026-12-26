import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import { PACK_LINK_ID } from '../worker/packs.js';

// 💷 £3 character packs (worker/packs.js): a fake Stripe (env.fetch), a fake R2 bucket and KV.
function fakeR2() {
  const objects = new Map();
  return {
    objects,
    async put(key, body, opts = {}) {
      const buf = body instanceof ReadableStream ? new Uint8Array(await new Response(body).arrayBuffer()) : new Uint8Array(await new Response(body).arrayBuffer());
      objects.set(key, { buf, ...opts });
      return { size: buf.byteLength };
    },
    async head(key) { return objects.has(key) ? { size: objects.get(key).buf.byteLength } : null; },
    async get(key) {
      const o = objects.get(key);
      return o ? { body: new Response(o.buf).body, size: o.buf.byteLength, customMetadata: o.customMetadata ?? {} } : null;
    },
    async list({ prefix }) { return { objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
function fakeKV() {
  const m = new Map();
  return { get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { m.set(k, v); }, getWithMetadata: async () => ({ value: null }), delete: async (k) => { m.delete(k); }, list: async () => ({ keys: [], list_complete: true }) };
}
const SESSIONS = {
  cs_test_paidbrassknightsession: { payment_status: 'paid', payment_link: PACK_LINK_ID, currency: 'gbp', amount_subtotal: 300, amount_total: 300, client_reference_id: 'brass-knight', livemode: false },
  cs_test_unpaidpendingsession1: { payment_status: 'unpaid', payment_link: PACK_LINK_ID, currency: 'gbp', amount_subtotal: 300, client_reference_id: 'brass-knight' },
  cs_test_otherlinksession00001: { payment_status: 'paid', payment_link: 'plink_somethingelse', currency: 'gbp', amount_subtotal: 300, client_reference_id: 'brass-knight' },
  cs_test_wrongamountsession001: { payment_status: 'paid', payment_link: PACK_LINK_ID, currency: 'gbp', amount_subtotal: 100, client_reference_id: 'brass-knight' },
  cs_test_noreferencesession001: { payment_status: 'paid', payment_link: PACK_LINK_ID, currency: 'gbp', amount_subtotal: 300, client_reference_id: null },
  cs_test_taxaddedsession000001: { payment_status: 'paid', payment_link: PACK_LINK_ID, currency: 'gbp', amount_subtotal: 300, amount_total: 360, client_reference_id: 'brass-knight' },
  cs_test_nopackstoredsession01: { payment_status: 'paid', payment_link: PACK_LINK_ID, currency: 'gbp', amount_subtotal: 300, client_reference_id: 'goggle-eyed-frog' },
  cs_test_imagepackexploit00001: { payment_status: 'paid', payment_link: PACK_LINK_ID, currency: 'gbp', amount_subtotal: 300, client_reference_id: 'ai-images-neon-retro' },
};
function makeEnv() {
  let stripeCalls = 0;
  const env = {
    TRIALS: fakeKV(),
    PACKS: fakeR2(),
    API_ADMIN_KEY: 'admin-test-key',
    STRIPE_SECRET_KEY: 'sk_test_x',
    LICENSE_SECRET: 'licence-secret-test',
    fetch: async (url) => {
      stripeCalls += 1;
      const id = decodeURIComponent(String(url).split('/checkout/sessions/')[1]?.split('?')[0] ?? '');
      const s = SESSIONS[id];
      return new Response(JSON.stringify(s ? { id, ...s } : { error: { message: 'No such checkout.session' } }), { status: s ? 200 : 404 });
    },
  };
  return { env, calls: () => stripeCalls };
}
const call = (env, path, init) => worker.fetch(new Request(`https://example.test${path}`, init), env);

test('packs: only the admin key can store a pack, and the listings then offer it', async () => {
  const { env } = makeEnv();
  const zip = new Uint8Array([80, 75, 3, 4, 1, 2, 3]);
  assert.equal((await call(env, '/api/vault/pack?id=brass-knight', { method: 'PUT', body: zip })).status, 401);
  const ok = await call(env, '/api/vault/pack?id=brass-knight&name=Brass Knight', { method: 'PUT', body: zip, headers: { Authorization: 'Bearer admin-test-key' } });
  assert.equal(ok.status, 200);
  const l = await (await call(env, '/api/vault/listings')).json();
  assert.deepEqual(l.packs, ['brass-knight']);
  assert.match(l.packLink, /^https:\/\/buy\.stripe\.com\//);
});

test('packs: a paid £3 session from this link gets a 24 h download that serves the ZIP', async () => {
  const { env, calls } = makeEnv();
  await call(env, '/api/vault/pack?id=brass-knight&name=Brass Knight', { method: 'PUT', body: new Uint8Array([80, 75, 3, 4, 9]), headers: { Authorization: 'Bearer admin-test-key' } });
  const r = await (await call(env, '/api/vault/purchase?session_id=cs_test_paidbrassknightsession')).json();
  assert.equal(r.ok, true);
  assert.equal(r.id, 'brass-knight');
  assert.ok(r.expires - Date.now() > 23.9 * 3600e3 && r.expires - Date.now() <= 24 * 3600e3);
  const dl = await call(env, r.url);
  assert.equal(dl.status, 200);
  assert.equal(dl.headers.get('Content-Type'), 'application/zip');
  assert.match(dl.headers.get('Content-Disposition'), /attachment; filename="Brass_Knight_GameReady\.zip"/);
  assert.deepEqual([...new Uint8Array(await dl.arrayBuffer())], [80, 75, 3, 4, 9]);
  // A second visit (refresh, "Download again") asks Stripe only whether it was refunded, and still works if Stripe is down.
  const before = calls();
  assert.equal((await (await call(env, '/api/vault/purchase?session_id=cs_test_paidbrassknightsession')).json()).ok, true);
  assert.equal(calls(), before + 1);
  env.fetch = async () => { throw new Error('Stripe is down'); };
  assert.equal((await (await call(env, '/api/vault/purchase?session_id=cs_test_paidbrassknightsession')).json()).ok, true);
});

test('packs: tax on top of £3 is fine (the check is on the price before tax)', async () => {
  const { env } = makeEnv();
  await call(env, '/api/vault/pack?id=brass-knight', { method: 'PUT', body: new Uint8Array([1]), headers: { Authorization: 'Bearer admin-test-key' } });
  assert.equal((await (await call(env, '/api/vault/purchase?session_id=cs_test_taxaddedsession000001')).json()).ok, true);
});

test('packs: unpaid, other links, wrong amounts, no model and fake sessions are refused', async () => {
  const { env } = makeEnv();
  await call(env, '/api/vault/pack?id=brass-knight', { method: 'PUT', body: new Uint8Array([1]), headers: { Authorization: 'Bearer admin-test-key' } });
  const ask = async (id) => { const res = await call(env, `/api/vault/purchase?session_id=${id}`); return [res.status, await res.json()]; };
  const [s1, r1] = await ask('cs_test_unpaidpendingsession1'); assert.equal(s1, 202); assert.equal(r1.pending, true);
  assert.equal((await ask('cs_test_otherlinksession00001'))[0], 403);
  assert.equal((await ask('cs_test_wrongamountsession001'))[0], 403);
  assert.equal((await ask('cs_test_noreferencesession001'))[0], 409);
  assert.equal((await ask('cs_test_nopackstoredsession01'))[0], 404);
  assert.equal((await ask('cs_test_doesnotexist00000001'))[0], 502);
  assert.equal((await ask('not-a-session'))[0], 400);
});

test('SEC-02: £3 character pack link refuses £5 AI image packs even if stored in R2', async () => {
  const { env } = makeEnv();
  await call(env, '/api/vault/pack?id=ai-images-neon-retro', { method: 'PUT', body: new Uint8Array([80, 75, 3, 4]), headers: { Authorization: 'Bearer admin-test-key' } });
  const res = await call(env, '/api/vault/purchase?session_id=cs_test_imagepackexploit00001');
  assert.equal(res.status, 403);
});

test('packs: a tampered or expired download link is refused', async () => {
  const { env } = makeEnv();
  await call(env, '/api/vault/pack?id=brass-knight', { method: 'PUT', body: new Uint8Array([1]), headers: { Authorization: 'Bearer admin-test-key' } });
  const r = await (await call(env, '/api/vault/purchase?session_id=cs_test_paidbrassknightsession')).json();
  const u = new URL(r.url, 'https://example.test');
  u.searchParams.set('id', 'goggle-eyed-frog'); // someone else's pack with this signature
  assert.equal((await call(env, u.pathname + u.search)).status, 403);
  const old = new URL(r.url, 'https://example.test');
  old.searchParams.set('exp', String(Date.now() - 1000));
  assert.equal((await call(env, old.pathname + old.search)).status, 410);
});
