/**
 * Accounts: sign-in with Google or an emailed link, no passwords (25 Dec 2026).
 *
 *   GET  /api/auth/config           which sign-in methods are on, and Turnstile's public site key
 *   GET  /api/auth/me               { user } or { user: null }
 *   GET  /api/auth/google/start     -> Google (state, nonce and PKCE kept in a signed, HttpOnly cookie)
 *   GET  /api/auth/google/callback  <- Google
 *   POST /api/auth/email            { email, turnstile, returnTo }: emails a link
 *   GET  /api/auth/email/open       the page the link opens. It only shows a button, so a mail scanner that fetches
 *                                   links can't use one up
 *   POST /api/auth/email/confirm    that button: uses the link and signs in
 *   POST /api/auth/signout
 *
 * A method whose keys are missing is off and says so; nothing is ever skipped. Local stand-ins (worker/dev.js) are
 * installed by calling useStandIns(), which only that file does and the production Worker never imports, so no
 * setting can turn them on.
 *
 * Settings: SITE_URL, GOOGLE_CLIENT_ID, AUTH_TURNSTILE_SITE_KEY, AUTH_MAIL_FROM (public); GOOGLE_CLIENT_SECRET,
 * AUTH_TURNSTILE_SECRET_KEY, AUTH_RESEND_API_KEY, AUTH_SECRET (secret); DB (D1).
 */
import { withSeller } from '../src/shared/config/seller.js';
import { planOf } from './accountPlans.js';
import { parseEmail } from './authEmail.js';

const SITE = 'https://www.assetbench.co.uk';
const GOOGLE = {
  authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  jwks: 'https://www.googleapis.com/oauth2/v3/certs',
  issuers: ['https://accounts.google.com', 'accounts.google.com'],
};
const MIN = 60_000;
const DAY = 86_400_000;
const LINK_MS = 15 * MIN;
const OAUTH_MS = 10 * MIN;
const SESSION_MS = 30 * DAY;

let standIns = null;
export const useStandIns = (value) => { standIns = value; };

// ── Helpers ──
const enc = new TextEncoder();
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const randomToken = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
const sha = async (text) => b64url(await crypto.subtle.digest('SHA-256', enc.encode(text)));
export async function mac(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export const reply = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function settings(request, env) {
  const origin = standIns ? new URL(request.url).origin : new URL(env.SITE_URL || SITE).origin;
  const secret = env.AUTH_SECRET || standIns?.secret || '';
  const ready = Boolean(env.DB && secret.length >= 32);
  const google = env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? { ...GOOGLE, clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
    : standIns?.google ?? null;
  const turnstile = env.AUTH_TURNSTILE_SITE_KEY && env.AUTH_TURNSTILE_SECRET_KEY
    ? { siteKey: env.AUTH_TURNSTILE_SITE_KEY, secret: env.AUTH_TURNSTILE_SECRET_KEY, host: standIns ? null : new URL(origin).hostname }
    : standIns?.turnstile ?? null;
  const send = env.AUTH_RESEND_API_KEY && env.AUTH_MAIL_FROM ? resend : standIns?.sendEmail ?? null;
  return {
    origin,
    secret,
    secure: origin.startsWith('https:'),
    google: ready ? google : null,
    turnstile,
    send: ready && turnstile ? send : null, // the emailed link is never offered without its Turnstile check
    fetch: standIns?.fetch ?? env.fetch ?? ((...a) => fetch(...a)),
    ready,
    sentNote: standIns?.sentNote ?? null, // where a stand-in keeps its emails; never set in production
  };
}

/** A path on this site to go back to; anything else (other sites, //host, /\host, the API) becomes the homepage. */
export function safeReturn(raw, origin) {
  const s = String(raw ?? '');
  if (!s.startsWith('/') || s.length > 1500 || /^\/[/\\]|[\\\u0000-\u001f]/.test(s)) return '/';
  try {
    const u = new URL(s, origin);
    if (u.origin !== origin || u.pathname.startsWith('//') || /^\/api(\/|$)/i.test(u.pathname)) return '/';
    return u.pathname + u.search + u.hash;
  } catch { return '/'; }
}

// ── Cookies: host-only, HttpOnly, SameSite=Lax. __Host- names need https, so plain http on this PC drops the prefix. ──
const cookieName = (cfg, name) => (cfg.secure ? `__Host-${name}` : name);
function setCookie(cfg, name, value, maxAgeS, { readable = false } = {}) {
  return `${readable ? name : cookieName(cfg, name)}=${value}; Path=/; Max-Age=${maxAgeS}; SameSite=Lax${readable ? '' : '; HttpOnly'}${cfg.secure ? '; Secure' : ''}`;
}
function readCookie(request, cfg, name) {
  const want = `${cookieName(cfg, name)}=`;
  return (request.headers.get('Cookie') || '').split(/;\s*/).find((c) => c.startsWith(want))?.slice(want.length) ?? null;
}

/** Changes are only accepted from our own pages. */
export const fromOurSite = (request, cfg) => request.headers.get('Origin') === cfg.origin;

// ── Rate limits (one atomic statement; keys are keyed hashes, so no address or IP is stored) ──
const ipOf = (request) => {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip; // IPv6 visitors share a /64
};
export async function allowed(env, cfg, name, who, max, windowMs, now = Date.now()) {
  const slot = Math.floor(now / windowMs);
  const key = await mac(cfg.secret, `rate:${name}:${who}:${slot}`);
  const row = await env.DB.prepare('INSERT INTO rate_limits (key, count, expires_at) VALUES (?1, 1, ?2) ON CONFLICT (key) DO UPDATE SET count = count + 1 RETURNING count')
    .bind(key, (slot + 1) * windowMs).first();
  return row.count <= max;
}
const TOO_MANY = 'Too many tries. Please wait a while and try again.';

// ── Users and sessions ──
/** The account for a verified email, made on first use. A Google subject is linked to it. */
async function userFor(env, { email, norm, name = null, google = null }, now = Date.now()) {
  if (google) {
    const linked = await env.DB.prepare('SELECT u.id FROM identities i JOIN users u ON u.id = i.user_id WHERE i.provider = ?1 AND i.subject = ?2').bind('google', google).first();
    if (linked) {
      await env.DB.prepare('UPDATE users SET last_login_at = ?2, name = COALESCE(name, ?3) WHERE id = ?1').bind(linked.id, now, name).run();
      return linked.id;
    }
  }
  const user = await env.DB.prepare(`
    INSERT INTO users (id, email, email_norm, name, created_at, last_login_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)
    ON CONFLICT (email_norm) DO UPDATE SET last_login_at = ?5, name = COALESCE(users.name, ?4) RETURNING id`)
    .bind(crypto.randomUUID(), email, norm, name, now).first();
  if (google) await env.DB.prepare('INSERT INTO identities (provider, subject, user_id, created_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT DO NOTHING').bind('google', google, user.id, now).run();
  return user.id;
}

/** Makes a session and returns the cookies that carry it. `ab_signed_in` only tells the page to ask /me. */
async function startSession(env, cfg, userId, now = Date.now()) {
  const token = randomToken();
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)').bind(await sha(token), userId, now, now + SESSION_MS).run();
  return sessionCookies(cfg, token);
}
const sessionCookies = (cfg, token) => [
  setCookie(cfg, 'ab_session', token, SESSION_MS / 1000),
  setCookie(cfg, 'ab_signed_in', '1', SESSION_MS / 1000, { readable: true }),
];
export const clearSessionCookies = (cfg) => [setCookie(cfg, 'ab_session', '', 0), setCookie(cfg, 'ab_signed_in', '', 0, { readable: true })];

/** { user, tokenHash, renew } for the visitor's session, or null. `renew` holds fresh cookies once it's half used. */
export async function currentSession(request, env, cfg = settings(request, env), now = Date.now()) {
  const token = cfg.ready ? readCookie(request, cfg, 'ab_session') : null;
  if (!token || token.length > 100) return null;
  const tokenHash = await sha(token);
  const row = await env.DB.prepare('SELECT u.id, u.email, u.email_norm, u.name, u.created_at, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1 AND s.expires_at > ?2').bind(tokenHash, now).first();
  if (!row) return null;
  const { expires_at: expires, ...user } = row;
  let renew = null;
  if (expires - now < SESSION_MS / 2) {
    await env.DB.prepare('UPDATE sessions SET expires_at = ?2 WHERE token_hash = ?1').bind(tokenHash, now + SESSION_MS).run();
    renew = sessionCookies(cfg, token);
    await env.DB.prepare('UPDATE users SET last_login_at = ?2 WHERE id = ?1').bind(user.id, Date.now()).run(); // still in use (retention.js)
  }
  return { user, tokenHash, renew };
}
export const withCookies = (response, cookies) => { for (const c of cookies ?? []) response.headers.append('Set-Cookie', c); return response; };

// ── Small pages of our own (the link's page, and the end of a sign-in) ──
function page(cfg, { title, body, script = '', status = 200, cookies = [] }) {
  const nonce = randomToken();
  return withCookies(new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} | Asset Bench</title>
<style nonce="${nonce}">body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0d0d10;color:#f2f2f4;font:16px/1.55 system-ui,"Segoe UI",sans-serif}main{width:min(420px,calc(100vw - 40px));box-sizing:border-box;padding:28px;background:#16161b;border:1px solid #33333d}h1{margin:0 0 10px;font-size:23px;line-height:1.25}p{margin:0 0 18px;color:#c3c3cc;overflow-wrap:anywhere}button,a.go{display:block;width:100%;box-sizing:border-box;min-height:48px;padding:12px 18px;border:0;background:#f5a83a;color:#17120a;font:700 16px/1.5 inherit;font-family:inherit;text-align:center;text-decoration:none;cursor:pointer}button:focus-visible,a:focus-visible{outline:3px solid #fff;outline-offset:2px}</style></head>
<body><main><h1>${esc(title)}</h1>${body}</main>${script ? `<script nonce="${nonce}">${script}</script>` : ''}</body></html>`, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'same-origin', // the link's token must not leave in a Referer, and our own form still sends its Origin
      'X-Frame-Options': 'DENY',
      'X-Robots-Tag': 'noindex',
      'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
    },
  }), cookies);
}

const OUTCOME = {
  ok: ['You’re signed in', 'Your tool is still open in its own tab, just as you left it. You can close this one.'],
  cancelled: ['Sign-in cancelled', 'Nothing has changed. You can close this tab and try again whenever you like.'],
  failed: ['That didn’t work', 'We couldn’t sign you in. Close this tab and try again.'],
  unverified: ['Email not verified', 'Google hasn’t verified that account’s email address. Verify it with Google, or use an emailed link.'],
  disposable: ['Please use another email', 'Temporary email addresses can’t be used for an account.'],
  busy: ['Please wait a little', TOO_MANY],
};
/**
 * The end of a sign-in. Tells the tab the visitor came from; if one answers, this window closes and their work is
 * untouched, otherwise it goes on to the page they started from.
 */
// one more sign-in for the owner's totals: the step's name only, and not if the visitor switched Analytics off
const COUNT_SIGN_IN = "try{var a=JSON.parse(localStorage.getItem('assetbench_consent_v1')||'null');if(!navigator.webdriver&&!(a&&a.analytics===false))fetch('/api/usage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'step',step:'signed_in'}),keepalive:true}).catch(function(){})}catch(e){}";
function finish(cfg, outcome, returnTo, cookies = []) {
  const [title, text] = OUTCOME[outcome];
  const go = JSON.stringify(returnTo).replace(/</g, '\\u003c');
  return page(cfg, {
    title,
    cookies,
    body: `<p>${esc(text)}</p><a class="go" href="${esc(returnTo)}">Continue to Asset Bench</a>`,
    script: `var heard=false;try{var c=new BroadcastChannel('ab-auth');c.onmessage=function(e){if(e.data&&e.data.type==='here'){heard=true;window.close()}};c.postMessage({type:'done',outcome:'${outcome}'})}catch(e){}${outcome === 'ok' ? `${COUNT_SIGN_IN}setTimeout(function(){if(!heard)location.replace(${go})},900)` : ''}`,
  });
}

// ── Google ──
async function googleStart(request, env, cfg) {
  const url = new URL(request.url);
  const returnTo = safeReturn(url.searchParams.get('returnTo'), cfg.origin);
  if (!cfg.google) return page(cfg, { title: 'Google sign-in is unavailable', status: 503, body: '<p>It isn’t switched on at the moment. Please try the emailed link, or come back later.</p>' });
  // Google only returns to the one address it knows, and the cookie must be set there
  if (url.origin !== cfg.origin) return Response.redirect(`${cfg.origin}${url.pathname}${url.search}`, 302);
  if (!await allowed(env, cfg, 'google-ip', ipOf(request), 60, 60 * MIN)) return finish(cfg, 'busy', returnTo);
  const [state, nonce, verifier] = [randomToken(), randomToken(), randomToken()];
  const payload = b64url(enc.encode(JSON.stringify({ state, nonce, verifier, returnTo, exp: Date.now() + OAUTH_MS })));
  const to = new URL(cfg.google.authorize);
  to.search = new URLSearchParams({
    client_id: cfg.google.clientId,
    redirect_uri: `${cfg.origin}/api/auth/google/callback`,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: await sha(verifier),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  return withCookies(new Response(null, { status: 302, headers: { Location: to.href, 'Cache-Control': 'no-store' } }),
    [setCookie(cfg, 'ab_oauth', `${payload}.${await mac(cfg.secret, `oauth:${payload}`)}`, OAUTH_MS / 1000)]);
}

const jwksCache = new Map();
async function googleKey(cfg, kid) {
  const cached = jwksCache.get(cfg.google.jwks);
  if (cached && Date.now() - cached.at < 60 * MIN && cached.keys.some((k) => k.kid === kid)) return cached.keys.find((k) => k.kid === kid);
  if (cached && Date.now() - cached.at < 10_000) return null; // an unknown key id can't make us ask again and again
  const res = await cfg.fetch(cfg.google.jwks);
  if (!res.ok) throw new Error(`Google keys answered ${res.status}`);
  const { keys = [] } = await res.json();
  jwksCache.set(cfg.google.jwks, { keys, at: Date.now() });
  return keys.find((k) => k.kid === kid) ?? null;
}

/** The claims of a Google ID token, or throws: signature, issuer, audience, time and nonce are all checked. */
export async function verifyIdToken(cfg, token, nonce, now = Date.now()) {
  const [h, p, s, extra] = String(token || '').split('.');
  if (!h || !p || !s || extra !== undefined) throw new Error('ID token is malformed');
  const header = JSON.parse(new TextDecoder().decode(unb64url(h)));
  if (header.alg !== 'RS256') throw new Error('ID token algorithm is not RS256');
  const jwk = await googleKey(cfg, header.kid);
  if (!jwk) throw new Error('ID token key is unknown');
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64url(s), enc.encode(`${h}.${p}`))) throw new Error('ID token signature is wrong');
  const c = JSON.parse(new TextDecoder().decode(unb64url(p)));
  const t = now / 1000;
  if (!cfg.google.issuers.includes(c.iss)) throw new Error('ID token issuer is wrong');
  if (c.aud !== cfg.google.clientId || (c.azp && c.azp !== cfg.google.clientId)) throw new Error('ID token is for another app');
  if (!(c.exp > t - 60) || !(c.iat < t + 300)) throw new Error('ID token is out of date');
  if (!same(c.nonce, nonce)) throw new Error('ID token nonce is wrong');
  if (!c.sub) throw new Error('ID token has no subject');
  return c;
}

async function googleCallback(request, env, cfg) {
  const url = new URL(request.url);
  const clear = [setCookie(cfg, 'ab_oauth', '', 0)];
  let flow = null;
  const [payload, sig] = (readCookie(request, cfg, 'ab_oauth') || '').split('.');
  if (cfg.google && payload && same(sig, await mac(cfg.secret, `oauth:${payload}`))) {
    flow = JSON.parse(new TextDecoder().decode(unb64url(payload)));
    if (flow.exp < Date.now() || !same(url.searchParams.get('state') ?? '', flow.state)) flow = null;
  }
  if (!flow) return finish(cfg, 'failed', '/', clear);
  const returnTo = safeReturn(flow.returnTo, cfg.origin);
  const error = url.searchParams.get('error');
  if (error) return finish(cfg, error === 'access_denied' ? 'cancelled' : 'failed', returnTo, clear);
  try {
    const res = await cfg.fetch(cfg.google.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code: url.searchParams.get('code') || '', redirect_uri: `${cfg.origin}/api/auth/google/callback`, client_id: cfg.google.clientId, client_secret: cfg.google.clientSecret, code_verifier: flow.verifier }).toString(),
    });
    const tokens = await res.json().catch(() => ({}));
    if (!res.ok || !tokens.id_token) throw new Error(`token exchange answered ${res.status} ${String(tokens.error || '').slice(0, 60)}`);
    const claims = await verifyIdToken(cfg, tokens.id_token, flow.nonce);
    const mail = parseEmail(claims.email);
    if (claims.email_verified !== true || !mail) return finish(cfg, 'unverified', returnTo, clear);
    if (mail.disposable) return finish(cfg, 'disposable', returnTo, clear);
    const userId = await userFor(env, { ...mail, name: String(claims.name || '').slice(0, 80) || null, google: String(claims.sub) });
    return finish(cfg, 'ok', returnTo, [...clear, ...await startSession(env, cfg, userId)]);
  } catch (e) {
    console.error('google sign-in failed:', e.message);
    return finish(cfg, 'failed', returnTo, clear);
  }
}

// ── Emailed link ──
async function turnstilePassed(request, cfg, token) {
  if (!token || typeof token !== 'string' || token.length > 2048) return false;
  try {
    const res = await cfg.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: cfg.turnstile.secret, response: token, remoteip: request.headers.get('CF-Connecting-IP') || undefined }),
    });
    const r = await res.json();
    return r.success === true && (!cfg.turnstile.host || r.hostname === cfg.turnstile.host);
  } catch (e) {
    console.error('turnstile check failed:', e.message);
    return false;
  }
}

async function resend(env, { to, subject, text, html }) {
  const res = await (env.fetch ?? fetch)('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.AUTH_RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.AUTH_MAIL_FROM, to: [to], subject, ...withSeller({ text, html }) }),
  });
  if (!res.ok) throw new Error(`Resend answered ${res.status}`);
}

async function emailStart(request, env, cfg) {
  if (!cfg.send) return reply({ ok: false, error: 'Email sign-in is unavailable at the moment.' }, 503);
  if (!fromOurSite(request, cfg)) return reply({ ok: false, error: 'Please use the sign-in form on Asset Bench.' }, 403);
  const body = await request.json().catch(() => ({}));
  const mail = parseEmail(body?.email);
  if (!mail) return reply({ ok: false, error: 'Enter a valid email address.' }, 400);
  if (mail.disposable) return reply({ ok: false, error: 'Temporary email addresses can’t be used. Please use your usual one.' }, 400);
  if (!await allowed(env, cfg, 'email-ip', ipOf(request), 30, 60 * MIN)) return reply({ ok: false, error: TOO_MANY }, 429);
  if (!await turnstilePassed(request, cfg, body?.turnstile)) return reply({ ok: false, error: 'The security check didn’t pass. Please try it again.' }, 403);
  if (!await allowed(env, cfg, 'email-to', mail.norm, 5, 60 * MIN)) return reply({ ok: false, error: TOO_MANY }, 429);
  const now = Date.now();
  const token = randomToken();
  await env.DB.prepare('INSERT INTO login_tokens (token_hash, email, email_norm, return_to, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(await sha(token), mail.email, mail.norm, safeReturn(body?.returnTo, cfg.origin), now, now + LINK_MS).run();
  const link = `${cfg.origin}/api/auth/email/open?token=${token}`;
  try {
    await cfg.send(env, {
      to: mail.email,
      subject: 'Your Asset Bench sign-in link',
      text: `Sign in to Asset Bench:\n\n${link}\n\nThis link works once and expires in 15 minutes. Open it on the device you're using Asset Bench on.\n\nDidn't ask for this? You can ignore this email.`,
      html: `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:480px;margin:auto;color:#17171c"><h2 style="margin:0 0 12px">Sign in to Asset Bench</h2><p>Open this link on the device you're using Asset Bench on.</p><p style="margin:22px 0"><a href="${link}" style="display:inline-block;padding:13px 24px;background:#f5a83a;color:#17120a;font-weight:700;text-decoration:none">Sign in</a></p><p style="color:#5d5d68;font-size:14px">The link works once and expires in 15 minutes. Didn't ask for this? You can ignore this email.</p></div>`,
    });
  } catch (e) {
    console.error('sign-in email failed:', e.message);
    return reply({ ok: false, error: 'We couldn’t send the email. Please try again in a few minutes.' }, 502);
  }
  // the same answer for new and existing accounts
  return reply({ ok: true, message: 'Check your inbox for a sign-in link. It works once and expires in 15 minutes.', ...(cfg.sentNote && { note: cfg.sentNote }) });
}

const badLink = (cfg) => page(cfg, { title: 'This link has expired', status: 410, body: '<p>Sign-in links work once and last 15 minutes. Go back to Asset Bench and ask for a new one.</p><a class="go" href="/">Go to Asset Bench</a>' });

async function emailOpen(request, env, cfg) {
  const token = new URL(request.url).searchParams.get('token') || '';
  if (!cfg.ready || !/^[\w-]{43}$/.test(token)) return badLink(cfg);
  const row = await env.DB.prepare('SELECT email FROM login_tokens WHERE token_hash = ?1 AND used_at IS NULL AND expires_at > ?2').bind(await sha(token), Date.now()).first();
  if (!row) return badLink(cfg);
  return page(cfg, { title: 'Sign in to Asset Bench', body: `<p>You’re signing in as <strong>${esc(row.email)}</strong>.</p><form method="post" action="/api/auth/email/confirm"><input type="hidden" name="token" value="${token}"><button type="submit">Sign in</button></form>` });
}

async function emailConfirm(request, env, cfg) {
  if (!cfg.ready) return badLink(cfg);
  if (!fromOurSite(request, cfg)) return finish(cfg, 'failed', '/');
  if (!await allowed(env, cfg, 'confirm-ip', ipOf(request), 60, 60 * MIN)) return finish(cfg, 'busy', '/');
  const token = new URLSearchParams(await request.text()).get('token') || '';
  const now = Date.now();
  // one atomic statement: two clicks can't both use it
  const row = await env.DB.prepare('UPDATE login_tokens SET used_at = ?2 WHERE token_hash = ?1 AND used_at IS NULL AND expires_at > ?2 RETURNING email, email_norm, return_to').bind(await sha(token), now).first();
  if (!row) return badLink(cfg);
  const userId = await userFor(env, { email: row.email, norm: row.email_norm }, now);
  await env.DB.prepare('DELETE FROM login_tokens WHERE email_norm = ?1 AND used_at IS NULL').bind(row.email_norm).run(); // older links stop working
  return finish(cfg, 'ok', safeReturn(row.return_to, cfg.origin), await startSession(env, cfg, userId, now));
}

// ── Routes ──
export async function handleAuth(request, env) {
  const { pathname } = new URL(request.url);
  const cfg = settings(request, env);
  const route = `${request.method} ${pathname.slice('/api/auth'.length)}`;
  switch (route) {
    case 'GET /config':
      return reply({ google: Boolean(cfg.google), email: Boolean(cfg.send), turnstileSiteKey: cfg.send ? cfg.turnstile.siteKey : null });
    case 'GET /me': {
      const session = await currentSession(request, env, cfg);
      return withCookies(reply({ user: session ? { email: session.user.email, name: session.user.name, plan: await planOf(env, session.user.id) } : null }), session ? session.renew : cfg.ready ? clearSessionCookies(cfg) : []);
    }
    case 'GET /google/start': return googleStart(request, env, cfg);
    case 'GET /google/callback': return googleCallback(request, env, cfg);
    case 'POST /email': return emailStart(request, env, cfg);
    case 'GET /email/open': return emailOpen(request, env, cfg);
    case 'POST /email/confirm': return emailConfirm(request, env, cfg);
    case 'POST /signout': {
      if (!fromOurSite(request, cfg)) return reply({ ok: false }, 403);
      const session = await currentSession(request, env, cfg);
      if (session) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(session.tokenHash).run();
      return withCookies(reply({ ok: true }), clearSessionCookies(cfg));
    }
    default: return reply({ error: 'Not found' }, 404);
  }
}

/** Nightly: drops expired sessions, links and rate-limit rows. */
export async function cleanUpAuth(env, now = Date.now()) {
  if (!env.DB) return;
  for (const table of ['sessions', 'login_tokens', 'rate_limits']) await env.DB.prepare(`DELETE FROM ${table} WHERE expires_at < ?1`).bind(now).run();
}
