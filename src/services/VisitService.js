/**
 * Counts new visitors, and nothing else about them. While Analytics is on, the first page a browser opens adds one to
 * the day's total (POST /api/visit); this browser then remembers it has been counted, so it's only counted once.
 *
 * It replaced the first-visit record (TrialService.js, /api/trial) on 26 Dec 2026, which kept a time against a hashed
 * IP address and in a 10-year cookie. clearOldVisitRecord() removes what that left in the browser.
 */
import { hasConsent, onConsentChange } from './ConsentService.js';

const COUNTED_KEY = 'assetbench_visited_v1';
const OLD_KEY = 'assetbench_trial_v2';

/** Removes the old first-visit copies. True if there was one, meaning this browser has been counted before. */
function clearOldVisitRecord() {
  let known = false;
  try {
    known = localStorage.getItem(OLD_KEY) !== null;
    localStorage.removeItem(OLD_KEY);
  } catch { /* storage blocked */ }
  try {
    if (/(?:^|;\s*)__ab_trial=/.test(document.cookie)) {
      known = true;
      document.cookie = '__ab_trial=; Path=/; Max-Age=0; SameSite=Lax; Secure';
    }
  } catch { /* cookies blocked */ }
  try { indexedDB.deleteDatabase('assetbench_meta'); } catch { /* not available */ }
  return known;
}

/** Runs once when the site starts. Never throws, and does nothing while Analytics is off. */
export function countNewVisitor() {
  const known = clearOldVisitRecord();
  onConsentChange((consent) => {
    if (consent.analytics) return;
    try { localStorage.removeItem(COUNTED_KEY); } catch { /* storage blocked */ }
  });
  if (!hasConsent('analytics')) return;
  try {
    if (localStorage.getItem(COUNTED_KEY)) return;
    localStorage.setItem(COUNTED_KEY, '1');
  } catch {
    return; // can't remember it, so don't count it: every page would count again
  }
  if (!known) fetch('/api/visit', { method: 'POST', keepalive: true }).catch(() => {});
}
