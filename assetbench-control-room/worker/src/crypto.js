// Password hashing shared by the Worker and the local hash-password script.
// Format: pbkdf2-sha256$<iterations>$<salt b64>$<hash b64>
// 100,000 iterations is the maximum PBKDF2 work factor Cloudflare Workers allow.

export const ITERATIONS = 100000;
const enc = new TextEncoder();

export function b64(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
export function unb64(str) {
  return Uint8Array.from(atob(str), (c) => c.charCodeAt(0));
}
export function b64url(bytes) {
  return b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return new Uint8Array(bits);
}

export async function hashPassword(password, iterations = ITERATIONS) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, iterations);
  return `pbkdf2-sha256$${iterations}$${b64(salt)}$${b64(hash)}`;
}

export function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').trim().split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2-sha256') {
    throw new Error('PASSWORD_HASH secret is missing or malformed');
  }
  const iterations = Number(parts[1]);
  if (!Number.isInteger(iterations) || iterations < 10000 || iterations > ITERATIONS) {
    throw new Error('PASSWORD_HASH has an unsupported iteration count');
  }
  const got = await pbkdf2(password, unb64(parts[2]), iterations);
  return timingSafeEqual(got, unb64(parts[3]));
}

export async function sha256Hex(str) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(str)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomToken(bytes = 32) {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}
