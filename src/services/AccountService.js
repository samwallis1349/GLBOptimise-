/**
 * The visitor's account in this tab (server: worker/auth.js, worker/account.js). Signing in never leaves the page:
 * Google opens in its own small window and emailed links in another tab, and this tab hears about it, so a loaded
 * model stays exactly as it was.
 */
const CHANGED = 'ab:account';
let user = null;
let loading = null;
let waitingUntil = 0; // a sign-in was started in this tab, so it answers the window that finishes it
const outcomeListeners = new Set();

const hinted = () => /(?:^|; )ab_signed_in=1/.test(document.cookie);

async function call(path, body) {
  const res = await fetch(path, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: res.status });
  return data;
}

function setUser(next) {
  const changed = next?.email !== user?.email;
  user = next;
  if (changed) window.dispatchEvent(new CustomEvent(CHANGED));
}

export const currentUser = () => user;
export function onAccountChange(fn) {
  window.addEventListener(CHANGED, fn);
  return () => window.removeEventListener(CHANGED, fn);
}

/** Asks the server who is signed in. Without the hint cookie nobody is, so visitors cost no request. */
export function loadUser({ force = false } = {}) {
  if (!force && !hinted()) { setUser(null); return Promise.resolve(null); }
  loading ??= call('/api/auth/me').then((r) => { setUser(r.user); return user; }, () => user).finally(() => { loading = null; });
  return loading;
}

export const signInOptions = () => call('/api/auth/config');
export const googleUrl = () => `/api/auth/google/start?returnTo=${encodeURIComponent(location.pathname + location.search + location.hash)}`;
export async function emailLink(email, turnstile) {
  const r = await call('/api/auth/email', { email, turnstile, returnTo: location.pathname + location.search + location.hash });
  expectSignIn();
  return r.message;
}
export function expectSignIn() { waitingUntil = Date.now() + 16 * 60_000; }
export function onSignInOutcome(fn) { outcomeListeners.add(fn); return () => outcomeListeners.delete(fn); }

export async function signOut() {
  await call('/api/auth/signout', {});
  setUser(null);
  channel?.postMessage({ type: 'signed-out' });
}

export const getAccount = () => call('/api/account');
export const claimKey = (key) => call('/api/account/claim', { key });
export const billingLink = (licence) => call('/api/account/billing', { licence });
export async function deleteAccount() {
  await call('/api/account/delete', { confirm: 'DELETE' });
  setUser(null);
  channel?.postMessage({ type: 'signed-out' });
}

let channel = null;
export function startAccount() {
  if (typeof BroadcastChannel !== 'undefined' && !channel) {
    channel = new BroadcastChannel('ab-auth');
    channel.onmessage = async ({ data }) => {
      if (data?.type === 'signed-out') { setUser(null); return; }
      if (data?.type !== 'done') return;
      if (Date.now() < waitingUntil) channel.postMessage({ type: 'here' });
      if (data.outcome === 'ok') { waitingUntil = 0; await loadUser({ force: true }); }
      outcomeListeners.forEach((fn) => fn(data.outcome));
    };
    // browsers that miss the message (a phone freezing this tab) catch up when it's looked at again
    document.addEventListener('visibilitychange', () => { if (!document.hidden && hinted() !== Boolean(user)) loadUser(); });
  }
  loadUser();
}
