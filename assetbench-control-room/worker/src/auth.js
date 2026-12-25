// Owner-only authentication: one password (stored only as a PBKDF2 hash secret),
// opaque random session tokens stored server-side in KV (hashed), HttpOnly
// cookies, idle + absolute expiry, and KV-backed login rate limiting.

import { verifyPassword, sha256Hex, randomToken } from './crypto.js';

export const COOKIE = '__Host-acr_session';

const IP_MAX_FAILS = 5; // per IP per 15 minutes
const IP_WINDOW = 15 * 60;
const GLOBAL_MAX_FAILS = 25; // across all IPs per hour (protects against distributed guessing)
const GLOBAL_WINDOW = 60 * 60;
const TOUCH_EVERY_MS = 10 * 60e3;

function clientIp(req) {
  return req.headers.get('CF-Connecting-IP') || 'local';
}

function readCookie(req, name) {
  const raw = req.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

export function sessionCookie(token, maxAgeSec) {
  const age = maxAgeSec == null ? '' : `; Max-Age=${maxAgeSec}`; // no Max-Age = ends with the browser
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict${age}`;
}
export function clearCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

export async function loginLockStatus(env, req) {
  const ip = await sha256Hex(clientIp(req));
  const [ipFails, globalFails] = await Promise.all([
    env.KV.get(`rl:ip:${ip}`).then((v) => Number(v) || 0),
    env.KV.get('rl:global').then((v) => Number(v) || 0),
  ]);
  if (ipFails >= IP_MAX_FAILS) return { locked: true, retryAfter: IP_WINDOW };
  if (globalFails >= GLOBAL_MAX_FAILS) return { locked: true, retryAfter: GLOBAL_WINDOW };
  return { locked: false, ipKey: `rl:ip:${ip}`, ipFails, globalFails };
}

async function recordFailure(env, lock) {
  await Promise.all([
    env.KV.put(lock.ipKey, String(lock.ipFails + 1), { expirationTtl: IP_WINDOW }),
    env.KV.put('rl:global', String(lock.globalFails + 1), { expirationTtl: GLOBAL_WINDOW }),
  ]);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Returns { ok, status, body, cookie } */
export async function login(env, req, cfg, password, remember = false) {
  const lock = await loginLockStatus(env, req);
  if (lock.locked) {
    return {
      ok: false,
      status: 429,
      body: { error: 'Too many failed attempts. Try again later.', retryAfter: lock.retryAfter },
      retryAfter: lock.retryAfter,
    };
  }
  if (typeof password !== 'string' || password.length < 1 || password.length > 256) {
    await recordFailure(env, lock);
    return { ok: false, status: 401, body: { error: 'Incorrect password' } };
  }
  let valid = false;
  try {
    valid = await verifyPassword(password, env.PASSWORD_HASH);
  } catch (e) {
    return { ok: false, status: 503, body: { error: 'Login is not configured on the server (PASSWORD_HASH).' } };
  }
  if (!valid) {
    await recordFailure(env, lock);
    await sleep(300 + Math.floor(Math.random() * 400));
    const left = Math.max(0, IP_MAX_FAILS - lock.ipFails - 1);
    return { ok: false, status: 401, body: { error: 'Incorrect password', attemptsLeft: left } };
  }
  await env.KV.delete(lock.ipKey);

  const token = randomToken(32);
  const now = Date.now();
  const rec = {
    created: now,
    lastSeen: now,
    ua: (req.headers.get('User-Agent') || '').slice(0, 160),
    country: req.cf?.country || null,
    // "Stay signed in": long rolling session kept while the app is used.
    // Otherwise a short session whose cookie ends when the browser closes.
    maxHours: remember ? cfg.rememberMaxHours : cfg.shortMaxHours,
    idleHours: remember ? cfg.rememberIdleHours : Math.min(cfg.sessionIdleHours, cfg.shortMaxHours),
  };
  const maxSec = Math.round(rec.maxHours * 3600);
  await env.KV.put(`sess:${await sha256Hex(token)}`, JSON.stringify(rec), { expirationTtl: maxSec });
  return { ok: true, status: 200, body: { ok: true }, cookie: sessionCookie(token, remember ? maxSec : null) };
}

export async function getSession(env, req, cfg) {
  const token = readCookie(req, COOKIE);
  if (!token || token.length < 32 || token.length > 64) return null;
  const key = `sess:${await sha256Hex(token)}`;
  const rec = await env.KV.get(key, 'json');
  if (!rec) return null;
  const now = Date.now();
  const maxMs = (rec.maxHours || cfg.sessionMaxHours) * 3600e3;
  const idleMs = (rec.idleHours || cfg.sessionIdleHours) * 3600e3;
  if (now - rec.created > maxMs || now - rec.lastSeen > idleMs) {
    await env.KV.delete(key);
    return null;
  }
  if (now - rec.lastSeen > TOUCH_EVERY_MS) {
    rec.lastSeen = now;
    const remaining = Math.max(60, Math.floor((rec.created + maxMs - now) / 1000));
    await env.KV.put(key, JSON.stringify(rec), { expirationTtl: remaining });
  }
  return {
    key,
    created: rec.created,
    expiresAt: Math.min(rec.created + maxMs, rec.lastSeen + idleMs),
  };
}

export async function logout(env, req) {
  const token = readCookie(req, COOKIE);
  if (token) await env.KV.delete(`sess:${await sha256Hex(token)}`);
}
