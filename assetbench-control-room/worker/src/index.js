// AssetBench Control Room — Worker entry point.
// Static assets (the app shell) are served by Workers Static Assets.
// Every /api/* request runs through this Worker; all analytics endpoints
// require a valid server-side session.

import { getConfig, missingConfig } from './config.js';
import { login, logout, getSession, clearCookie } from './auth.js';
import { buildDashboard, PERIODS, SITES } from './analytics.js';

const FRESH_SEC = { '24h': 5 * 60, '7d': 15 * 60, '30d': 30 * 60, '90d': 60 * 60 };
const FORCE_MIN_SEC = 60;
const CACHE_KEEP_SEC = 14 * 86400;

const SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  });
}

const PAGE_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; " +
  "connect-src 'self'; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";

function secure(res, assetPath = null) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) r.headers.set(k, v);
  if (assetPath) {
    r.headers.set('Content-Security-Policy', PAGE_CSP);
    r.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    const ct = r.headers.get('Content-Type') || '';
    const p = assetPath;
    if (ct.includes('text/html') || p.endsWith('/sw.js') || p.endsWith('.webmanifest')) {
      r.headers.set('Cache-Control', 'no-cache');
    }
  }
  return r;
}

/** CSRF defence for state-changing requests (in addition to SameSite=Strict). */
function sameOrigin(req, url) {
  const origin = req.headers.get('Origin');
  if (origin) return origin === url.origin;
  const sfs = req.headers.get('Sec-Fetch-Site');
  return !sfs || sfs === 'same-origin';
}

async function readJson(req) {
  const len = Number(req.headers.get('Content-Length') || 0);
  if (len > 4096) return null;
  if (!(req.headers.get('Content-Type') || '').includes('application/json')) return null;
  try {
    return await req.json();
  } catch {
    return null;
  }
}

async function handleApi(req, env, url) {
  const cfg = getConfig(env);
  const path = url.pathname;

  if (!env.KV) return json({ error: 'KV namespace binding "KV" is not configured' }, 503);

  if (path === '/api/login' && req.method === 'POST') {
    if (!sameOrigin(req, url)) return json({ error: 'Bad origin' }, 403);
    const body = await readJson(req);
    const r = await login(env, req, cfg, body?.password, body?.remember === true);
    const headers = {};
    if (r.cookie) headers['Set-Cookie'] = r.cookie;
    if (r.retryAfter) headers['Retry-After'] = String(r.retryAfter);
    return json(r.body, r.status, headers);
  }

  if (path === '/api/logout' && req.method === 'POST') {
    if (!sameOrigin(req, url)) return json({ error: 'Bad origin' }, 403);
    await logout(env, req);
    return json({ ok: true }, 200, { 'Set-Cookie': clearCookie() });
  }

  // ---- everything below requires a session ----
  const session = await getSession(env, req, cfg);

  if (path === '/api/session' && req.method === 'GET') {
    if (!session) return json({ authenticated: false }, 401);
    return json({ authenticated: true, expiresAt: session.expiresAt });
  }

  if (!session) return json({ error: 'Not signed in' }, 401, { 'Set-Cookie': clearCookie() });

  if (path === '/api/dashboard' && req.method === 'GET') {
    const period = url.searchParams.get('period') || '7d';
    const site = url.searchParams.get('site') || 'all';
    const force = url.searchParams.get('force') === '1';
    if (!(period in PERIODS) || !SITES.includes(site)) return json({ error: 'Invalid period or site' }, 400);

    const missing = missingConfig(cfg);
    if (missing.length) {
      return json({ error: 'Cloudflare connection not configured', setup: true, missing }, 503);
    }

    const key = `dash:v1:${site}:${period}`;
    const cached = await env.KV.get(key, 'json').catch(() => null);
    const age = cached ? (Date.now() - Date.parse(cached.generatedAt)) / 1000 : Infinity;

    if (cached && (age < (force ? FORCE_MIN_SEC : FRESH_SEC[period]))) {
      return json({ ...cached, cache: { hit: true, ageSec: Math.round(age), throttled: force } });
    }

    let fresh;
    try {
      fresh = await buildDashboard(env, cfg, period, site);
    } catch (e) {
      if (cached) return json({ ...cached, cache: { hit: true, ageSec: Math.round(age) }, stale: true, refreshError: e.message });
      return json({ error: `Could not load analytics: ${e.message}` }, 502);
    }

    // Keep the last good version of any source that failed this time.
    const okCount = Object.values(fresh.sources).filter((s) => s.status === 'ok').length;
    if (cached) {
      for (const [k, s] of Object.entries(fresh.sources)) {
        const old = cached.sources?.[k];
        if (s.status === 'error' && old?.status === 'ok') {
          fresh.sources[k] = { ...old, stale: true, staleSince: old.staleSince || cached.generatedAt, refreshError: s.message };
        }
      }
    }
    if (okCount > 0) {
      await env.KV.put(key, JSON.stringify(fresh), { expirationTtl: CACHE_KEEP_SEC }).catch(() => {});
    } else if (cached) {
      return json({ ...cached, cache: { hit: true, ageSec: Math.round(age) }, stale: true, refreshError: firstError(fresh) });
    }
    return json({ ...fresh, cache: { hit: false, ageSec: 0 } });
  }

  return json({ error: 'Not found' }, 404);
}

function firstError(p) {
  return Object.values(p.sources).find((s) => s.status === 'error')?.message || 'All sources failed';
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol === 'http:' && !local) {
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }
    if (!url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return secure(new Response('Method not allowed', { status: 405 }));
      const res = await env.ASSETS.fetch(req);
      return secure(res, url.pathname);
    }
    try {
      return secure(await handleApi(req, env, url));
    } catch (e) {
      console.error('Unhandled', e && e.stack);
      return secure(json({ error: 'Internal error' }, 500));
    }
  },
};
