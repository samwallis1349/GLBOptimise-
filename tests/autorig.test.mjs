import test from 'node:test';
import assert from 'node:assert/strict';
import { autorigFile, autorigInfo, autorigStart, autorigStatus, onPipelinePassPaid, pipelineCheckout, pipelinePass, refundPass } from '../worker/api/autorig.js';

const KEY = 'msy_secret';
function kv() {
  const m = new Map();
  return { m, async get(k, t) { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); }, async delete(k) { m.delete(k); } };
}
/** A pretend Stripe and Meshy. `meshy(method, path)` may return a Response to override the happy answer. */
function setup(meshy = () => null) {
  const calls = [], sessions = {};
  const env = { TRIALS: kv(), MESHY_API_KEY: KEY, STRIPE_SECRET_KEY: 'sk_test_x', ADMIN_UNLOCK_KEY: 'owner-key' };
  const refunds = [];
  let refundOk = () => true;
  env.fetch = async (url, init = {}) => {
    const method = init.method || 'GET';
    if (url.startsWith('https://api.stripe.com/v1/checkout/sessions')) {
      if (method === 'POST') {
        const p = new URLSearchParams(init.body), id = `cs_${Object.keys(sessions).length + 1}`;
        sessions[id] = { id, url: 'https://checkout.stripe.com/x', payment_status: 'unpaid', amount_total: Number(p.get('line_items[0][price_data][unit_amount]')), metadata: { kind: 'pipeline_pass', pass: p.get('metadata[pass]') } };
        return Response.json(sessions[id]);
      }
      return Response.json(sessions[url.split('/').pop()]);
    }
    if (url === 'https://api.stripe.com/v1/refunds') { refunds.push(init.headers['Idempotency-Key']); return refundOk() ? Response.json({ id: 're_1' }) : Response.json({ error: { message: 'no' } }, { status: 500 }); }
    if (url.startsWith('https://files.example/')) return new Response('GLB');
    const path = url.replace('https://api.meshy.ai/openapi', '');
    calls.push(`${method} ${path}`);
    const special = await meshy(method, path);
    if (special) return special;
    if (path === '/v1/balance') return Response.json({ balance: 1000 });
    if (path === '/v1/animations/library') return Response.json([{ action_id: 1, name: 'Idle' }]);
    if (method === 'POST') return Response.json({ result: `task${path.replaceAll('/', '-')}` });
    if (path.startsWith('/v1/rigging/')) return Response.json({ status: 'SUCCEEDED', result: { rigged_character_glb_url: 'https://files.example/r.glb', basic_animations: {} } });
    if (path.startsWith('/v1/animations/')) return Response.json({ status: 'SUCCEEDED', result: { animation_glb_url: 'https://files.example/a.glb' } });
    return Response.json({ status: 'SUCCEEDED' });
  };
  const req = (path, token, init = {}) => new Request(`https://www.assetbench.co.uk/api/ai/autorig${path}`, { ...init, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const read = async (r) => ({ http: r.status, ...(await r.json()) });
  const api = {
    env, calls, sessions, req, read, refunds, failRefunds: (yes) => { refundOk = () => !yes; },
    refund: async (p) => read(await refundPass(req(''), env, p)),
    start: async (token, qs = '?anims=idle') => read(await autorigStart(req(qs, token, { method: 'POST', body: new TextEncoder().encode('glTF-model') }), env)),
    status: async (token, id) => read(await autorigStatus(req(`/${id}`, token), env, id)),
    pass: async (p) => read(await pipelinePass(req(''), env, p)),
    buy: async () => {
      const { pass } = await read(await pipelineCheckout(req('/checkout', null, { method: 'POST', body: '{"consent":true}' }), env));
      const session = Object.values(sessions).at(-1);
      session.payment_status = 'paid';
      return { pass, session };
    },
    rigsStarted: () => calls.filter((c) => c === 'POST /v1/rigging').length,
  };
  return api;
}

test('nothing runs without payment, and an unpaid pass is refused', async () => {
  const t = setup();
  assert.equal((await t.start(null)).http, 402);
  assert.equal((await t.start(`pp_${'0'.repeat(32)}`)).http, 402);
  const { pass } = await t.read(await pipelineCheckout(t.req('/checkout', null, { method: 'POST', body: '{"consent":true}' }), t.env));
  assert.equal(Object.values(t.sessions)[0].amount_total, 200);
  assert.equal((await t.pass(pass)).status, 'pending');
  assert.equal((await t.start(pass)).error, 'not_paid');
  assert.equal(t.rigsStarted(), 0);
});

test('a paid run goes from rig to files, only for its owner, without showing the Meshy key', async () => {
  const t = setup(), { pass } = await t.buy();
  const run = await t.start(pass);
  assert.equal(run.http, 200);
  let s;
  for (let i = 0; i < 4 && s?.status !== 'done'; i++) s = await t.status(pass, run.id);
  assert.equal(s.status, 'done');
  assert.deepEqual(s.files.map((f) => f.name).sort(), ['idle', 'rigged', 'running', 'walking']);
  assert.equal(await (await autorigFile(t.req('', pass), t.env, run.id, 'rigged')).text(), 'GLB');
  assert.equal((await t.status(`pp_${'1'.repeat(32)}`, run.id)).http, 404);
  assert.ok(!JSON.stringify([run, s, await (await autorigInfo(t.req(''), t.env)).json()]).includes(KEY));
});

test('one payment is one run: double clicks and a late webhook cannot start another', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const t = setup((m, p) => (m === 'POST' && p === '/v1/rigging' ? gate.then(() => null) : null));
  const { pass, session } = await t.buy();
  await t.pass(pass);
  const first = t.start(pass);
  await new Promise((r) => setTimeout(r, 20)); // the first is still waiting on Meshy
  assert.equal((await t.start(pass)).error, 'pass_used');
  release();
  const run = await first;
  // a webhook whose copy of the record was read before it was marked paid
  const rec = JSON.parse(t.env.TRIALS.m.get(`autorig:pass:${pass}`));
  t.env.TRIALS.m.set(`autorig:pass:${pass}`, JSON.stringify({ ...rec, status: 'pending' }));
  await onPipelinePassPaid(t.env, session);
  assert.equal((await t.start(pass)).error, 'pass_used');
  assert.equal(t.rigsStarted(), 1);
  assert.deepEqual(await t.pass(pass), { http: 200, ok: true, status: 'used', job: run.id }); // enough to pick it up after a reload
});

test('a refused or failed rig gives the payment back', async () => {
  const no = setup((m, p) => (m === 'POST' && p === '/v1/rigging' ? Response.json({ message: 'no' }, { status: 400 }) : null));
  const a = await no.buy();
  assert.equal((await no.start(a.pass)).http, 400);
  assert.equal((await no.pass(a.pass)).status, 'paid');
  const bad = setup((m, p) => (m === 'GET' && p.startsWith('/v1/rigging/') ? Response.json({ status: 'FAILED' }) : null));
  const b = await bad.buy(), run = await bad.start(b.pass), s = await bad.status(b.pass, run.id);
  assert.equal(s.status, 'failed');
  assert.equal(s.passReturned, true);
  assert.equal((await bad.pass(b.pass)).status, 'paid');
});

test('after a failed run the buyer chooses: use it again, or have the £2 back once', async () => {
  let ok = false;
  const t = setup((m, p) => (!ok && m === 'POST' && p === '/v1/rigging' ? Response.json({ message: 'no' }, { status: 400 }) : null));
  const { pass } = await t.buy();
  assert.equal((await t.refund(pass)).error, 'not_failed', 'an unused run that hasn’t failed isn’t refunded by itself');
  await t.start(pass);
  assert.equal((await t.pass(pass)).refundable, true);
  t.failRefunds(true);
  assert.equal((await t.refund(pass)).http, 502);
  assert.equal((await t.start(pass)).ok, false, 'not run again while it is being refunded');
  t.failRefunds(false);
  assert.equal((await t.refund(pass)).http, 200);
  assert.equal((await t.refund(pass)).http, 200);
  assert.equal((await t.pass(pass)).status, 'refunded');
  assert.equal((await t.start(pass)).error, 'pass_used');
  assert.deepEqual(new Set(t.refunds).size, 1, 'always the same refund');
  const again = await t.buy();
  await t.start(again.pass); ok = true;
  assert.equal((await t.start(again.pass)).ok, true, 'or it runs again');
  assert.equal((await t.refund(again.pass)).error, 'pass_used');
});

test('a £2 run is not sold without the tick', async () => {
  const t = setup();
  assert.equal((await t.read(await pipelineCheckout(t.req('/checkout', null, { method: 'POST' }), t.env))).http, 400);
  assert.equal(Object.keys(t.sessions).length, 0);
});

test('a dropped connection or a busy Meshy does not end the run', async () => {
  let n = 0;
  const t = setup((m, p) => {
    if (m !== 'GET' || !p.startsWith('/v1/rigging/')) return null;
    n += 1;
    if (n === 1) throw new TypeError('network');
    return n === 2 ? Response.json({}, { status: 429 }) : null;
  });
  const { pass } = await t.buy(), run = await t.start(pass, '');
  assert.equal((await t.status(pass, run.id)).retrying, true);
  assert.equal((await t.status(pass, run.id)).retrying, true);
  assert.equal((await t.status(pass, run.id)).status, 'done');
});

test('a lost animation keeps the finished rig', async () => {
  const t = setup((m, p) => (m === 'GET' && /^\/v1\/animations\/task/.test(p) ? Response.json({ message: 'gone' }, { status: 404 }) : null));
  const { pass } = await t.buy(), run = await t.start(pass);
  await t.status(pass, run.id);
  const s = await t.status(pass, run.id);
  assert.equal(s.status, 'done');
  assert.ok(!s.files.some((f) => f.name === 'idle'));
});

test('licence runs are counted, given back when refused, and the owner runs free', async () => {
  let refuse = true;
  const t = setup((m, p) => (refuse && m === 'POST' && p === '/v1/rigging' ? Response.json({ message: 'no' }, { status: 400 }) : null));
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('LIC-1')))].map((b) => b.toString(16).padStart(2, '0')).join('');
  t.env.TRIALS.m.set(`lic:${hash}`, JSON.stringify({ status: 'active', plan: 'allaccess' }));
  const left = async () => (await (await autorigInfo(t.req('', 'LIC-1'), t.env)).json()).included.left;
  assert.equal(await left(), 2);
  await t.start('LIC-1');
  assert.equal(await left(), 2);
  refuse = false;
  await t.start('LIC-1'); await t.start('LIC-1');
  assert.equal((await t.start('LIC-1')).error, 'included_used');
  assert.equal((await t.start('owner-key')).http, 200);
});
