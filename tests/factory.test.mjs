import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAuth, settings } from '../worker/auth.js';
import { handleAccountDeletion } from '../worker/account.js';
import { handleFactory, onFactoryPaid, advanceFactoryJobs, stepsFor } from '../worker/api/factory.js';
import { testD1 } from './helpers/d1.mjs';

const ORIGIN = 'https://www.assetbench.co.uk';

function site() {
  const kv = new Map(), r2 = new Map(), mails = [], calls = [], sessions = new Map(), refunds = [];
  const fail = new Set();
  let n = 0;
  const fake = async (url, init = {}) => {
    const u = String(url);
    if (u.includes('siteverify')) return Response.json({ success: true, hostname: 'www.assetbench.co.uk' });
    if (u.startsWith('https://api.stripe.com')) {
      if (u.endsWith('/checkout/sessions')) {
        const p = new URLSearchParams(init.body);
        const id = `cs_test_${++n}`;
        sessions.set(id, { id, url: `https://pay/${id}`, payment_status: 'unpaid', amount_subtotal: Number(p.get('line_items[0][price_data][unit_amount]')), payment_intent: `pi_${n}`, metadata: { factory: p.get('metadata[factory]'), kind: 'factory' } });
        return Response.json(sessions.get(id));
      }
      if (u.endsWith('/refunds')) { refunds.push(new URLSearchParams(init.body).get('payment_intent')); return Response.json({ id: 're_1' }); }
      return Response.json(sessions.get(u.split('/').pop()));
    }
    if (u.startsWith('https://files/')) return new Response('file-bytes');
    if (u.startsWith('https://api.meshy.ai')) {
      const path = u.replace('https://api.meshy.ai/openapi', '');
      if (path === '/v1/balance') return Response.json({ balance: 1000 });
      if (path.includes('librar')) return Response.json(['Idle', 'Attack', 'Hit Reaction', 'Jump', 'Victory Cheer', 'Dodge Roll'].map((name, id) => ({ action_id: id, name })));
      if (init.method === 'POST') { calls.push(path); return Response.json({ result: `${path.split('/')[2]}-${++n}` }); }
      const kind = path.split('/')[2];
      if (fail.has(kind)) return Response.json({ status: 'FAILED', task_error: { message: 'nope' } });
      return Response.json({ status: 'SUCCEEDED', thumbnail_url: 'https://files/t', model_urls: { glb: 'https://files/m' }, result: {
        rigged_character_glb_url: 'https://files/r', rigged_character_fbx_url: 'https://files/rf', basic_animations: { walking_glb_url: 'https://files/w', running_glb_url: 'https://files/u' },
        animation_glb_url: 'https://files/a', animation_fbx_url: 'https://files/af' } });
    }
    mails.push(JSON.parse(init.body));
    return Response.json({ id: '1' });
  };
  globalThis.fetch = fake;
  const env = {
    DB: testD1(), AUTH_SECRET: 'x'.repeat(48), SITE_URL: ORIGIN, STRIPE_SECRET_KEY: 'sk_test_x', MESHY_API_KEY: 'mk',
    AUTH_TURNSTILE_SITE_KEY: 'sk', AUTH_TURNSTILE_SECRET_KEY: 'ts', AUTH_RESEND_API_KEY: 'rk', AUTH_MAIL_FROM: 'Asset Bench <login@mail.assetbench.co.uk>',
    TRIALS: { get: async (k, t) => { const v = kv.get(k) ?? null; return v && t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); }, list: async () => ({ keys: [], list_complete: true }) },
    PACKS: {
      put: async (k, v) => { r2.set(k, v); }, get: async (k) => (r2.has(k) ? { body: r2.get(k), text: async () => String(r2.get(k)) } : null),
      list: async ({ prefix }) => ({ objects: [...r2.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key })) }), delete: async (keys) => { for (const k of keys) r2.delete(k); },
    },
    fetch: fake,
  };
  const request = (path, { method = 'GET', body, cookie, origin = ORIGIN, form } = {}) => new Request(ORIGIN + path, {
    method: body || form ? 'POST' : method, headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}) }, body: form ? new URLSearchParams(form).toString() : body && JSON.stringify(body),
  });
  const signIn = async (email) => {
    await handleAuth(request('/api/auth/email', { body: { email, turnstile: 't', returnTo: '/' } }), env);
    const res = await handleAuth(request('/api/auth/email/confirm', { form: { token: mails.at(-1).text.match(/token=([\w-]+)/)[1] } }), env);
    return res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  };
  const api = async (path, opts) => { const res = await handleFactory(request(`/api/factory${path}`, opts), env); return { status: res.status, body: res.headers.get('Content-Type')?.includes('json') ? await res.json() : null }; };
  const pay = (i) => { const s = [...sessions.values()][i]; s.payment_status = 'paid'; return s; };
  const run = async (id, cookie, times = 14) => { let last; for (let i = 0; i < times; i++) last = (await api(`/${id}`, { cookie })).body.job; return last; };
  return { env, r2, calls, refunds, fail, sessions, signIn, api, pay, run };
}
const order = { kind: 'character', tier: 'starter', prompt: 'a forest ranger', consent: true };

test('nothing reaches Meshy until Stripe says the job is paid', async () => {
  const s = site();
  assert.equal((await s.api('/checkout', { body: order })).status, 401);
  const me = await s.signIn('a@example.com');
  assert.equal((await s.api('/checkout', { body: { ...order, consent: false }, cookie: me })).status, 400);
  assert.equal((await s.api('/checkout', { body: order, cookie: me, origin: 'https://evil.example' })).status, 403);
  const { body } = await s.api('/checkout', { body: order, cookie: me });
  assert.equal([...s.sessions.values()][0].amount_subtotal, 200);
  const job = await s.run(body.id, me, 3);
  assert.equal(job.tier, 'none');
  assert.deepEqual(s.calls, []);
});

test('starter is made once, then an upgrade adds the other five clips and FBX', async () => {
  const s = site();
  const me = await s.signIn('a@example.com');
  const { body } = await s.api('/checkout', { body: order, cookie: me });
  s.pay(0);
  let job = await s.run(body.id, me);
  assert.equal(job.tier, 'starter');
  assert.ok(job.steps.every((x) => x.status === 'done'));
  assert.deepEqual(s.calls, ['/v2/text-to-3d', '/v2/text-to-3d', '/v1/rigging', '/v1/animations']);
  assert.ok(job.files.includes('rigged.glb') && job.files.includes('idle.glb') && job.files.includes('walking.glb'));
  assert.equal((await s.api(`/${body.id}/file/rigged.fbx`, { cookie: me })).status, 404); // FBX is Game Ready
  assert.equal((await handleStatus(s, `/${body.id}/file/rigged.glb`, me)), 200);
  assert.equal((await s.api(`/${body.id}/upgrade`, { body: { consent: true }, cookie: me })).status, 200);
  assert.equal([...s.sessions.values()][1].amount_subtotal, 100);
  s.pay(1);
  job = await s.run(body.id, me);
  assert.equal(job.tier, 'game_ready');
  assert.equal(s.calls.filter((c) => c === '/v1/animations').length, 6);
  assert.equal(s.calls.filter((c) => c === '/v1/rigging').length, 1);
  assert.equal(await handleStatus(s, `/${body.id}/file/rigged.fbx`, me), 200);
});

const handleStatus = async (s, path, cookie) => (await handleFactory(new Request(`${ORIGIN}/api/factory${path}`, { headers: { Cookie: cookie } }), s.env)).status;

test('buying Game Ready outright includes the character', () => {
  assert.equal(stepsFor({ kind: 'character', steps: [] }, 'game_ready').length, 9);
  assert.equal(stepsFor({ kind: 'model', steps: [] }, 'starter').length, 2);
});

test('the webhook marks a job paid, the timer finishes it, and only its owner can see it', async () => {
  const s = site();
  const me = await s.signIn('a@example.com');
  const other = await s.signIn('b@example.com');
  const { body } = await s.api('/checkout', { body: order, cookie: me });
  const session = s.pay(0);
  await onFactoryPaid(s.env, session);
  await onFactoryPaid(s.env, session); // Stripe can send it twice
  for (let i = 0; i < 14; i++) await advanceFactoryJobs(s.env);
  const [job] = (await s.api('', { cookie: me })).body.jobs;
  assert.equal(job.steps.length, 4);
  assert.ok(job.steps.every((x) => x.status === 'done'));
  assert.equal((await s.api(`/${body.id}`, { cookie: other })).status, 404);
  assert.equal(await handleStatus(s, `/${body.id}/file/rigged.glb`, other), 404);
});

test('a failed run can be refunded once, and deleting the account removes the files', async () => {
  const s = site();
  const me = await s.signIn('a@example.com');
  const { body } = await s.api('/checkout', { body: order, cookie: me });
  s.pay(0);
  s.fail.add('rigging');
  const job = await s.run(body.id, me);
  assert.equal(job.failed, true);
  assert.equal((await s.api(`/${body.id}/refund`, { body: {}, cookie: me })).status, 200);
  assert.equal((await s.api(`/${body.id}/refund`, { body: {}, cookie: me })).status, 409);
  assert.deepEqual(s.refunds, ['pi_1']);
  const user = await s.env.DB.prepare('SELECT id, email, email_norm FROM users').first();
  await handleAccountDeletion(s.env, settings(new Request(ORIGIN), s.env), user);
  assert.equal(s.r2.size, 0);
  assert.equal(await s.env.DB.prepare('SELECT COUNT(*) AS n FROM factory_jobs').first('n'), 0);
});
