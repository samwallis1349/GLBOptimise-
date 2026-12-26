import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { handleAuth } from '../worker/auth.js';
import { handleAccount } from '../worker/account.js';
import { cleanUpExports, handleExports, monthOf, startExport } from '../worker/exports.js';
import { settings } from '../worker/auth.js';
import { sha256 } from '../worker/stripe.js';
import { testD1 } from './helpers/d1.mjs';

const ORIGIN = 'https://www.assetbench.co.uk';
const DAY = 86_400_000;
function site(over = {}) {
  const kv = new Map();
  const mails = [];
  const env = {
    DB: testD1(), AUTH_SECRET: 'x'.repeat(48), SITE_URL: ORIGIN, NEW_PLANS: 'on', STRIPE_SECRET_KEY: 'sk_test_x',
    PRICE_PASS_7DAY: 'a', PRICE_PRO_MONTHLY: 'b', PRICE_PRO_YEARLY: 'c', PRICE_FOUNDER_YEARLY: 'd',
    AUTH_TURNSTILE_SITE_KEY: 'sk', AUTH_TURNSTILE_SECRET_KEY: 'ts', AUTH_RESEND_API_KEY: 'rk', AUTH_MAIL_FROM: 'Asset Bench <login@mail.assetbench.co.uk>',
    TRIALS: { get: async (k, t) => { const v = kv.get(k) ?? null; return v && t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); } },
    fetch: async (url, init) => { if (String(url).includes('siteverify')) return Response.json({ success: true, hostname: 'www.assetbench.co.uk' }); mails.push(JSON.parse(init.body)); return Response.json({ id: '1' }); },
    ...over,
  };
  let n = 0;
  const call = (handler, path, { body, cookie, ip = '9.9.9.9', origin = ORIGIN, form } = {}) => handler(new Request(ORIGIN + path, {
    method: body || form ? 'POST' : 'GET', headers: { Origin: origin, 'CF-Connecting-IP': ip, ...(cookie ? { Cookie: cookie } : {}) }, body: form ? new URLSearchParams(form).toString() : body && JSON.stringify(body),
  }), env);
  const signIn = async (email) => {
    await call(handleAuth, '/api/auth/email', { ip: `8.8.8.${++n}`, body: { email, turnstile: 't', returnTo: '/' } });
    const res = await call(handleAuth, '/api/auth/email/confirm', { form: { token: mails.at(-1).text.match(/token=([\w-]+)/)[1] } });
    return res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  };
  const start = async (cookie, { id = randomUUID(), tool = 'glb-builder', ...o } = {}) => { const r = await call(handleExports, '/api/exports/start', { cookie, body: { id, tool }, ...o }); return { status: r.status, id, ...await r.json() }; };
  const finish = (cookie, id, ok) => call(handleExports, '/api/exports/finish', { cookie, body: { id, ok } }).then((r) => r.json());
  const left = async (cookie) => (await (await call(handleExports, '/api/exports', { cookie })).json()).left;
  const userId = (email) => env.DB.prepare('SELECT id FROM users WHERE email = ?1').bind(email).first('id');
  return { env, kv, call, signIn, start, finish, left, userId };
}

test('exports 1 to 10 work across tools, the 11th is refused, also from a new browser and address', async () => {
  const s = site();
  const cookie = await s.signIn('a@example.org');
  for (let i = 1; i <= 10; i++) { const r = await s.start(cookie, { tool: i % 2 ? 'glb-builder' : 'texture-resizer' }); assert.equal(r.status, 200); assert.equal(r.left, 10 - i); }
  assert.equal((await s.start(cookie)).status, 402);
  const fresh = await s.signIn('a@example.org');
  assert.equal((await s.start(fresh, { ip: '1.2.3.4' })).status, 402);
  assert.equal((await s.start(await s.signIn('b@example.org'))).left, 9);
});

test('many at the same moment never pass the limit', async () => {
  const s = site();
  const cookie = await s.signIn('a@example.org');
  const all = await Promise.all(Array.from({ length: 40 }, () => s.start(cookie)));
  assert.equal(all.filter((r) => r.ok).length, 10);
  assert.equal(await s.left(cookie), 0);
});

test('a double click or retry counts once, a failed export is given back', async () => {
  const s = site();
  const cookie = await s.signIn('a@example.org');
  const id = randomUUID();
  assert.ok((await Promise.all([1, 2, 3].map(() => s.start(cookie, { id })))).every((r) => r.ok));
  assert.equal(await s.left(cookie), 9);
  await s.finish(cookie, id, true);
  assert.equal((await s.finish(cookie, id, false)).left, 9, 'a saved export can’t be handed back');
  const b = await s.start(cookie);
  assert.equal((await s.finish(cookie, b.id, false)).left, 9);
  assert.equal((await s.start(cookie, { id: b.id })).left, 8, 'trying the failed one again counts it');
  while ((await s.start(cookie)).ok);
  assert.equal((await s.start(cookie, { id })).ok, true, 'the same export can still be saved at the limit');
  assert.equal((await s.start(cookie, { id, tool: 'texture-resizer' })).status, 409);
  await s.env.DB.prepare('UPDATE exports SET created_at = created_at - 7200000').run();
  assert.equal((await s.start(cookie, { id })).ok, false, 'but one ID isn’t a pass for ever');
});

test('giving exports back is limited', async () => {
  const s = site();
  const cookie = await s.signIn('a@example.org');
  for (let i = 0; i < 25; i++) { const r = await s.start(cookie); await s.finish(cookie, r.id, false); }
  assert.equal(await s.left(cookie), 5);
});

test('a new month starts again', async () => {
  const s = site();
  const cookie = await s.signIn('a@example.org');
  while ((await s.start(cookie)).ok);
  const cfg = settings(new Request(ORIGIN), s.env);
  const user = await s.env.DB.prepare('SELECT * FROM users').first();
  const go = (at) => startExport(s.env, cfg, user, { id: randomUUID(), tool: 'glb-builder' }, at);
  const d = new Date(); const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  assert.equal((await go(next - 1)).ok, false);
  assert.equal((await go(next)).ok, true);
  assert.equal(monthOf(Date.UTC(2026, 11, 31, 23, 59)), '2026-12');
});

test('pass, Pro and keys don’t use the allowance; when a pass ends the free ones are still there', async () => {
  const s = site();
  const cookie = await s.signIn('a@example.org');
  await s.start(cookie);
  const user = await s.userId('a@example.org');
  await s.env.DB.prepare("INSERT INTO passes (payment_intent, session_id, user_id, paid_at) VALUES ('pi', 'cs', ?1, ?2)").bind(user, Date.now()).run();
  for (let i = 0; i < 15; i++) assert.equal((await s.start(cookie)).left, 9);
  await s.env.DB.prepare('UPDATE passes SET paid_at = ?1').bind(Date.now() - 8 * DAY).run();
  assert.equal((await s.start(cookie)).left, 8);
  const hash = await sha256('K');
  s.kv.set(`lic:${hash}`, JSON.stringify({ plan: 'tool', tool: 'glb-builder', status: 'active' }));
  await s.env.DB.prepare("INSERT INTO licence_claims (key_hash, user_id, key_last4, claimed_at) VALUES (?1, ?2, 'KKKK', 1)").bind(hash, user).run();
  assert.equal((await s.start(cookie)).left, 8, 'a £4.99 key covers its own tool');
  assert.equal((await s.start(cookie, { tool: 'texture-resizer' })).left, 7, 'and only that one');
});

test('sign-in, our own site, a real tool and a proper ID are needed; free tools are never counted', async () => {
  const s = site();
  const cookie = await s.signIn('a@example.org');
  assert.equal((await s.start('')).status, 401);
  assert.equal((await s.start(cookie, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await s.start(cookie, { tool: 'nope' })).status, 400);
  assert.equal((await s.start(cookie, { id: 'x' })).status, 400);
  assert.equal((await s.start(cookie, { tool: 'thumbnail-maker' })).left, undefined);
  assert.equal(await s.left(cookie), 10);
  const cols = (await s.env.DB.prepare("SELECT name FROM pragma_table_info('exports')").all()).results.map((c) => c.name).sort();
  assert.deepEqual(cols, ['counted', 'created_at', 'id', 'month', 'state', 'tool', 'user_id'], 'no file names or addresses');
});

test('deleting the account and signing up again doesn’t refill the month', async () => {
  const s = site();
  let cookie = await s.signIn('sam.ple@gmail.com');
  for (let i = 0; i < 7; i++) await s.start(cookie);
  for (const [email, left] of [['sample+2@gmail.com', 3], ['s.ample@gmail.com', 1]]) {
    assert.equal((await s.call(handleAccount, '/api/account/delete', { cookie, body: { confirm: 'DELETE' } })).status, 200);
    assert.equal((await s.env.DB.prepare('SELECT COUNT(*) AS n FROM exports').first('n')), 0);
    cookie = await s.signIn(email);
    assert.equal(await s.left(cookie), left);
    await s.start(cookie); await s.start(cookie);
    if (left === 1) assert.equal(await s.left(cookie), 0);
  }
  const kept = await s.env.DB.prepare('SELECT * FROM export_carryover').first();
  assert.doesNotMatch(JSON.stringify(kept), /gmail|sample/);
  await cleanUpExports(s.env, Date.now() + 40 * DAY);
  assert.equal(await s.env.DB.prepare('SELECT COUNT(*) AS n FROM export_carryover').first('n'), 0);
});

test('with the new plans off nothing is counted, and the account page shows what’s left when on', async () => {
  const off = site({ NEW_PLANS: 'off' });
  assert.deepEqual(await (await off.call(handleExports, '/api/exports')).json(), { ok: true, on: false });
  assert.equal((await off.start('')).status, 404);
  const s = site();
  const cookie = await s.signIn('a@example.org');
  await s.start(cookie);
  const a = await (await s.call(handleAccount, '/api/account', { cookie })).json();
  assert.equal(a.exports.left, 9);
});
