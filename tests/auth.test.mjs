import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanUpAuth, handleAuth, safeReturn, useStandIns } from '../worker/auth.js';
import { handleAccount } from '../worker/account.js';
import { parseEmail } from '../worker/authEmail.js';
import { sha256 } from '../worker/stripe.js';
import { testD1 } from './helpers/d1.mjs';

const ORIGIN = 'https://www.assetbench.co.uk';
const b64 = (v) => Buffer.from(v).toString('base64url');
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'k1' };
const other = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
async function idToken(claims, key = pair.privateKey, alg = 'RS256') {
  const body = `${b64(JSON.stringify({ alg, kid: 'k1' }))}.${b64(JSON.stringify(claims))}`;
  return `${body}.${b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(body))))}`;
}

/** Production settings with every outside service faked at the network edge. */
function site(over = {}) {
  const kv = new Map();
  const world = { mails: [], turnstile: { success: true, hostname: 'www.assetbench.co.uk' }, claims: {}, tokenCalls: [], key: pair.privateKey, alg: 'RS256' };
  const env = {
    DB: testD1(), AUTH_SECRET: 'x'.repeat(48), SITE_URL: ORIGIN,
    GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'csecret',
    AUTH_TURNSTILE_SITE_KEY: 'sk', AUTH_TURNSTILE_SECRET_KEY: 'ts', AUTH_RESEND_API_KEY: 'rk', AUTH_MAIL_FROM: 'Asset Bench <login@mail.assetbench.co.uk>',
    TRIALS: { get: async (k, t) => { const v = kv.get(k) ?? null; return v && t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); } },
    fetch: async (url, init) => {
      const u = String(url);
      if (u.includes('siteverify')) return Response.json(world.turnstile);
      if (u.includes('api.resend.com')) { if (world.mailFails) return new Response('no', { status: 500 }); world.mails.push(JSON.parse(init.body)); return Response.json({ id: '1' }); }
      if (u.includes('oauth2/v3/certs')) return Response.json({ keys: [jwk] });
      if (u.includes('oauth2.googleapis.com/token')) {
        world.tokenCalls.push(new URLSearchParams(init.body));
        const now = Math.floor(Date.now() / 1000);
        return Response.json({ id_token: await idToken({ iss: 'https://accounts.google.com', aud: 'cid', sub: 'g1', email: 'sam.ple@gmail.com', email_verified: true, name: 'Sample', nonce: world.nonce, iat: now, exp: now + 3600, ...world.claims }, world.key, world.alg) });
      }
      throw new Error(`unexpected request to ${u}`);
    },
    ...over,
  };
  return { env, kv, world };
}
const cookiesOf = (res) => res.headers.getSetCookie();
const jar = (res) => cookiesOf(res).map((c) => c.split(';')[0]).filter((c) => !c.endsWith('=')).join('; ');
const req = (path, { method = 'GET', body, form, cookie, origin = ORIGIN, ip = '9.9.9.9' } = {}) => new Request(ORIGIN + path, {
  method,
  headers: { ...(method === 'POST' && origin ? { Origin: origin } : {}), ...(cookie ? { Cookie: cookie } : {}), 'CF-Connecting-IP': ip },
  body: form ? new URLSearchParams(form).toString() : body ? JSON.stringify(body) : undefined,
});
const go = (env, path, opts) => handleAuth(req(path, opts), env);
const ask = (env, email, extra = {}, opts = {}) => go(env, '/api/auth/email', { method: 'POST', body: { email, turnstile: 't', returnTo: '/glb-builder?x=1#m', ...extra }, ...opts });
const linkToken = (mail) => mail.text.match(/token=([\w-]+)/)[1];
const confirm = (env, token, opts = {}) => go(env, '/api/auth/email/confirm', { method: 'POST', form: { token }, ...opts });
const me = async (env, cookie) => (await (await go(env, '/api/auth/me', { cookie })).json()).user;
async function google(s, { query, cookie, returnTo = '/tools' } = {}) {
  const start = await go(s.env, `/api/auth/google/start?returnTo=${encodeURIComponent(returnTo)}`);
  const to = new URL(start.headers.get('Location'));
  s.world.nonce ??= to.searchParams.get('nonce');
  const res = await go(s.env, `/api/auth/google/callback?${query ?? `code=c&state=${to.searchParams.get('state')}`}`, { cookie: cookie ?? jar(start) });
  s.world.nonce = undefined;
  return { start, to, res, html: await res.text() };
}
const count = async (env, table) => (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first()).n;
afterEach(() => useStandIns(null));

test('emails: one mailbox is one account, throwaway domains are refused', () => {
  assert.equal(parseEmail(' Sam.P.Le+x@GoogleMail.com ').norm, 'sample@gmail.com');
  assert.equal(parseEmail('a.b+c@outlook.com').norm, 'a.b@outlook.com');
  assert.equal(parseEmail('a+b@example.org').norm, 'a+b@example.org');
  assert.ok(parseEmail('a@mailinator.com').disposable && parseEmail('a@x.mailinator.com').disposable && !parseEmail('a@gmail.com').disposable);
  for (const bad of ['', 'a', 'a@b', 'a@b.c d', 'a@b..com', '+x@gmail.com', 'a\n@b.com', 'x'.repeat(65) + '@a.com']) assert.equal(parseEmail(bad), null, bad);
});

test('after sign-in only our own pages can be returned to', () => {
  assert.equal(safeReturn('/glb-builder?a=1#b', ORIGIN), '/glb-builder?a=1#b');
  for (const bad of ['https://evil.com', '//evil.com', '/\\evil.com', '/\t/evil.com', '/x/..//evil.com', 'javascript:alert(1)', '/api/auth/signout', null, '/' + 'a'.repeat(2000)]) assert.equal(safeReturn(bad, ORIGIN), '/', String(bad));
});

test('email link: new user, then the same user again', async () => {
  const s = site();
  const first = await ask(s.env, 'Sam.Ple@gmail.com');
  assert.equal(first.status, 200);
  assert.equal(s.world.mails[0].from, 'Asset Bench <login@mail.assetbench.co.uk>');
  const token = linkToken(s.world.mails[0]);
  const stored = await s.env.DB.prepare('SELECT * FROM login_tokens').first();
  assert.ok(!JSON.stringify(stored).includes(token), 'only a hash is stored');
  const open = await go(s.env, `/api/auth/email/open?token=${token}`);
  assert.equal(cookiesOf(open).length, 0, 'opening the page signs nobody in');
  const done = await confirm(s.env, token);
  assert.match(await done.text(), /\/glb-builder\?x=1#m/);
  const session = cookiesOf(done).find((c) => c.startsWith('__Host-ab_session='));
  assert.match(session, /HttpOnly/); assert.match(session, /Secure/); assert.match(session, /SameSite=Lax/); assert.doesNotMatch(session, /Domain/i);
  assert.equal((await me(s.env, jar(done))).email, 'sam.ple@gmail.com');
  const again = await ask(s.env, 'sample+tag@gmail.com');
  assert.deepEqual(await again.json(), await first.json(), 'same message whether or not the account exists');
  await confirm(s.env, linkToken(s.world.mails[1]));
  assert.equal(await count(s.env, 'users'), 1);
});

test('email link: used once even when clicked twice at once, and expires after 15 minutes', async () => {
  const s = site();
  await ask(s.env, 'a@example.org');
  const token = linkToken(s.world.mails[0]);
  const both = await Promise.all([confirm(s.env, token), confirm(s.env, token)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 410]);
  assert.equal((await go(s.env, `/api/auth/email/open?token=${token}`)).status, 410);
  await ask(s.env, 'a@example.org');
  const late = linkToken(s.world.mails[1]);
  const row = await s.env.DB.prepare('SELECT expires_at - created_at AS life FROM login_tokens WHERE used_at IS NULL').first();
  assert.equal(row.life, 15 * 60_000);
  await s.env.DB.prepare('UPDATE login_tokens SET expires_at = ?1').bind(Date.now() - 1).run();
  const r = await confirm(s.env, late);
  assert.equal(r.status, 410); assert.equal(cookiesOf(r).length, 0);
});

test('email form: Turnstile must pass, for our own hostname', async () => {
  const s = site();
  for (const answer of [{ success: false }, { success: true, hostname: 'evil.com' }, {}]) { s.world.turnstile = answer; assert.equal((await ask(s.env, 'a@example.org')).status, 403); }
  s.world.turnstile = { success: true, hostname: 'www.assetbench.co.uk' };
  assert.equal((await ask(s.env, 'a@example.org', { turnstile: '' })).status, 403);
  assert.equal(s.world.mails.length, 0);
  assert.equal((await ask(s.env, 'a@mailinator.com')).status, 400);
  assert.equal((await ask(s.env, 'a@example.org', {}, { origin: 'https://evil.com' })).status, 403);
  s.world.mailFails = true;
  assert.equal((await ask(s.env, 'a@example.org')).status, 502);
});

test('email form: limited per address and per IP', async () => {
  const s = site();
  const perMailbox = [];
  for (let i = 0; i < 6; i++) perMailbox.push((await ask(s.env, `sam+${i}@gmail.com`, {}, { ip: `1.1.1.${i}` })).status);
  assert.deepEqual(perMailbox, [200, 200, 200, 200, 200, 429]);
  let last;
  for (let i = 0; i < 31; i++) last = (await ask(s.env, `p${i}@example.org`, {}, { ip: '2.2.2.2' })).status;
  assert.equal(last, 429);
  const rows = await s.env.DB.prepare('SELECT key FROM rate_limits').all();
  assert.ok(!JSON.stringify(rows.results).match(/2\.2\.2\.2|example\.org/), 'no address or IP is stored');
});

test('a missing key turns that method off, never the check', async () => {
  const config = async (over) => (await go(site(over).env, '/api/auth/config')).json();
  assert.deepEqual(await config({}), { google: true, email: true, turnstileSiteKey: 'sk' });
  assert.equal((await config({ GOOGLE_CLIENT_SECRET: '' })).google, false);
  for (const k of ['AUTH_TURNSTILE_SECRET_KEY', 'AUTH_TURNSTILE_SITE_KEY', 'AUTH_RESEND_API_KEY', 'AUTH_MAIL_FROM']) {
    assert.deepEqual(await config({ [k]: undefined }), { google: true, email: false, turnstileSiteKey: null }, k);
    assert.equal((await ask(site({ [k]: undefined }).env, 'a@example.org')).status, 503);
  }
  for (const over of [{ AUTH_SECRET: '' }, { AUTH_SECRET: 'short' }, { DB: undefined }]) {
    assert.deepEqual(await config(over), { google: false, email: false, turnstileSiteKey: null });
    const { env } = site(over);
    assert.equal((await go(env, '/api/auth/google/start')).status, 503);
    assert.equal(await me(env, '__Host-ab_session=abc'), null);
    assert.equal((await handleAccount(req('/api/account'), env)).status, 401);
  }
});

test('stand-ins are only reachable from the local-only Worker', () => {
  const live = readFileSync('wrangler.jsonc', 'utf8');
  assert.match(live, /"main": "worker\/index\.js"/);
  assert.doesNotMatch(live, /dev\.js/);
  const seen = new Set();
  const walk = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, to] of readFileSync(new URL(file), 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+\.js)['"]/g)) walk(new URL(to, file).href);
  };
  walk(new URL('../worker/index.js', import.meta.url).href);
  assert.ok(seen.size > 10);
  for (const f of seen) {
    assert.ok(!f.endsWith('/dev.js'), 'production imports the stand-ins');
    assert.doesNotMatch(readFileSync(new URL(f), 'utf8'), /Test mode: open your email/, f);
    if (!f.endsWith('/auth.js')) assert.doesNotMatch(readFileSync(new URL(f), 'utf8'), /useStandIns/, f);
  }
});

test('Google: asks for the least, uses PKCE, signs in, and joins the email account', async () => {
  const s = site();
  await ask(s.env, 'sample@gmail.com');
  await confirm(s.env, linkToken(s.world.mails[0]));
  const { start, to, res, html } = await google(s, { returnTo: '/glb-builder' });
  assert.equal(to.searchParams.get('scope'), 'openid email profile');
  assert.equal(to.searchParams.get('redirect_uri'), `${ORIGIN}/api/auth/google/callback`);
  assert.equal(to.searchParams.get('code_challenge_method'), 'S256');
  assert.match(cookiesOf(start)[0], /^__Host-ab_oauth=.*HttpOnly.*Secure/);
  const verifier = s.world.tokenCalls[0].get('code_verifier');
  assert.equal(b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))), to.searchParams.get('code_challenge'));
  assert.match(html, /signed in/); assert.match(html, /\/glb-builder/);
  assert.ok(await me(s.env, jar(res)));
  assert.equal(await count(s.env, 'users'), 1);
  s.world.claims = { email: 'new.address@example.org' }; // same Google account, changed email
  await google(s);
  assert.equal(await count(s.env, 'users'), 1);
});

test('Google: cancelled, forged and unverified sign-ins get no session', async () => {
  const bad = async (setup, opts) => {
    const s = site(); setup?.(s.world);
    const { res, html } = await google(s, opts);
    assert.ok(!jar(res).includes('ab_session'), html.slice(0, 300));
    assert.equal(await count(s.env, 'users'), 0);
    return html;
  };
  const s = site();
  const start = await go(s.env, '/api/auth/google/start');
  const state = new URL(start.headers.get('Location')).searchParams.get('state');
  const cancel = await go(s.env, `/api/auth/google/callback?error=access_denied&state=${state}`, { cookie: jar(start) });
  assert.match(await cancel.text(), /cancelled/); assert.ok(!jar(cancel).includes('ab_session'));
  await bad(null, { query: 'code=c&state=wrong' });
  await bad(null, { cookie: 'none=1' });
  await bad(null, { cookie: '__Host-ab_oauth=e30.forged' });
  await bad((w) => { w.nonce = 'someone-elses'; });
  await bad((w) => { w.key = other.privateKey; });
  await bad((w) => { w.alg = 'none'; });
  await bad((w) => { w.claims = { aud: 'another-app' }; });
  await bad((w) => { w.claims = { iss: 'https://evil.com' }; });
  await bad((w) => { w.claims = { exp: 1000 }; });
  assert.match(await bad((w) => { w.claims = { email_verified: false }; }), /not verified/);
  assert.match(await bad((w) => { w.claims = { email: 'a@mailinator.com' }; }), /another email/);
});

async function signedIn(s, email) {
  await ask(s.env, email, {}, { ip: email });
  return jar(await confirm(s.env, linkToken(s.world.mails.at(-1)), { ip: email }));
}

test('sign out ends the session on the server; expired ones are refused and cleaned up', async () => {
  const s = site();
  const cookie = await signedIn(s, 'a@example.org');
  assert.equal((await go(s.env, '/api/auth/signout', { method: 'POST', cookie, origin: 'https://evil.com' })).status, 403);
  assert.ok(await me(s.env, cookie));
  await go(s.env, '/api/auth/signout', { method: 'POST', cookie });
  assert.equal(await me(s.env, cookie), null);
  const next = await signedIn(s, 'a@example.org');
  await s.env.DB.prepare('UPDATE sessions SET expires_at = 5').run();
  assert.equal(await me(s.env, next), null);
  await cleanUpAuth(s.env);
  assert.equal(await count(s.env, 'sessions'), 0);
});

test('account: a key belongs to one account, orders match the email, deleting leaves the key valid', async () => {
  const s = site();
  const KEY = '0123ABCD-0123-4567-89AB-0123456789AB';
  const hash = await sha256(KEY);
  s.kv.set(`lic:${hash}`, JSON.stringify({ plan: 'lifetime', status: 'active' }));
  s.kv.set('shop_orders_index', JSON.stringify(['AB-1', 'AB-2', 'AB-3']));
  const order = { nonce: 'n', productName: 'Robot', status: 'delivered', customerEmail: 'A@example.org' };
  s.kv.set('shop_order:AB-1', JSON.stringify({ ...order, orderId: 'AB-1' }));
  s.kv.set('shop_order:AB-2', JSON.stringify({ ...order, orderId: 'AB-2', customerEmail: 'b@example.org' }));
  s.kv.set('shop_order:AB-3', JSON.stringify({ ...order, orderId: 'AB-3', status: 'awaiting_payment' }));
  const mine = await signedIn(s, 'a@example.org');
  const theirs = await signedIn(s, 'b@example.org');
  const act = (cookie, path, body, origin) => handleAccount(req(path, { method: body ? 'POST' : 'GET', body, cookie, origin }), s.env);
  const both = await Promise.all([act(mine, '/api/account/claim', { key: ` ${KEY.toLowerCase()} ` }), act(theirs, '/api/account/claim', { key: KEY })]);
  assert.deepEqual(both.map((r) => r.status), [200, 409]);
  assert.equal((await act(mine, '/api/account/claim', { key: KEY })).status, 200, 'again by its owner is fine');
  assert.equal((await act(mine, '/api/account/claim', { key: KEY.replace('A', 'B') })).status, 404);
  assert.equal((await act(mine, '/api/account/delete', { confirm: 'DELETE' }, 'https://evil.com')).status, 403);
  assert.equal((await act(theirs, '/api/account/billing', { licence: hash })).status, 404);
  const a = await (await act(mine, '/api/account/licences')).json();
  const bought = (await (await act(mine, '/api/account/purchases')).json()).purchases;
  assert.equal(bought.length, 1); assert.match(bought[0].url, /order=AB-1&/);
  assert.equal(a.licences[0].last4, KEY.slice(-4)); assert.ok(!JSON.stringify(a).includes(KEY));
  assert.equal((await act(mine, '/api/account/delete', { confirm: 'yes' })).status, 400);
  assert.equal((await act(mine, '/api/account/delete', { confirm: 'DELETE' })).status, 200);
  assert.equal(await me(s.env, mine), null);
  assert.equal(await count(s.env, 'users'), 1);
  assert.equal(JSON.parse(s.kv.get(`lic:${hash}`)).status, 'active');
  assert.equal((await act(theirs, '/api/account/claim', { key: KEY })).status, 200);
});
