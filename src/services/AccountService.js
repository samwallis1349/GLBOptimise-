/**
 * The visitor's account in this tab (server: worker/auth.js, worker/account.js). Signing in never leaves the page:
 * Google opens in its own small window and emailed links in another tab, and this tab hears about it, so a loaded
 * model stays exactly as it was.
 */
import { recordStep } from './UsageService.js';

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
  const unlocks = JSON.stringify(next?.plan ?? null) !== JSON.stringify(user?.plan ?? null);
  user = next;
  if (changed) window.dispatchEvent(new CustomEvent(CHANGED));
  if (unlocks) window.dispatchEvent(new CustomEvent('assetbench:uses')); // tools, frames and banners look again
}

export const currentUser = () => user;
/** True while the signed-in account's plan, or a key claimed by it, covers this tool (or every tool, with no id). */
export function accountUnlocks(toolId = null) {
  const plan = user?.plan;
  if (!plan) return false;
  if (plan.unlimited) return !plan.until || plan.renews || plan.until > Date.now();
  return toolId != null && plan.tools.includes(toolId);
}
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
  return r;
}
export function expectSignIn() { waitingUntil = Date.now() + 16 * 60_000; }
export function onSignInOutcome(fn) { outcomeListeners.add(fn); return () => outcomeListeners.delete(fn); }

export async function signOut() {
  await call('/api/auth/signout', {});
  setUser(null);
  channel?.postMessage({ type: 'signed-out' });
}

export const getAccount = () => call('/api/account');
/** One section of the account page: 'licences', 'purchases', 'activity', 'marketing' or 'data'. */
export const getAccountPart = (part) => call(`/api/account/${part}`);
export const revealKey = (licence) => call('/api/account/reveal', { licence });
export const setMarketing = (on) => call('/api/account/marketing', { on });
export async function signOutEverywhere() {
  await call('/api/account/signout-everywhere', {});
  setUser(null);
  channel?.postMessage({ type: 'signed-out' });
}
export const plansOnSale = () => call('/api/account/plans');
/** expectFounder: the button said the founder price, so never send them to the full one without saying so. */
export async function buyPlan(plan, { expectFounder = false, consent = false } = {}) {
  const r = await call('/api/account/checkout', { plan, consent });
  if (expectFounder && !r.founder) throw Object.assign(new Error('The last founder place has just gone. Pro is now £79 a year. Check the new price and press the button again if you’d like it.'), { founderGone: true });
  recordStep('checkout_started');
  return r;
}
export async function confirmPlan(session) {
  const r = await call('/api/account/confirm', { session });
  if (r.paid) channel?.postMessage({ type: 'plan' }); // the tab with the tool open is waiting for it
  return r;
}
/** Ends Pro now and refunds what the account page offered. */
export const refundPro = () => call('/api/account/refund', { confirm: 'REFUND' });
export const claimKey = (key) => call('/api/account/claim', { key });
/** Stripe's billing page. `to`: 'cancel' or 'card' opens it at that step. */
export const billingLink = (licence, to) => call('/api/account/billing', { ...(licence ? { licence } : {}), ...(to ? { to } : {}) });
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
      if (data?.type === 'plan') { loadUser({ force: true }); return; }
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
