/**
 * Auto-unlock on purchase (23 Nov 2026, user: "auto unlock on purchase? needed").
 *
 * A content script that runs only on assetbench.co.uk's /thanks page, where Stripe Checkout returns the buyer and
 * the page shows their new licence key (src/pages/thanks/ThanksPage.js, <code data-el="key">). It reads that key,
 * checks it with the same licence API the panel uses, and if the key is for this extension (a £3 key bought for
 * one of its tools, or All Access) saves it, so the panel opens unlocked with no copying and pasting. A key for a
 * different extension is left alone; that extension's own copy of this script picks it up instead.
 *
 * Built as its own classic-script bundle (build.mjs): content scripts can't be ES modules.
 */
import { activateKey, isUnlocked } from './licensing.js';

const EDITION = __EDITION__;
const LICENSES = 'licenses';
const FREE = new Set(EDITION.free);
const BIND_TOOL = EDITION.tools.find((t) => !FREE.has(t)) || EDITION.firstTool;
const KEY_RE = /^[A-Za-z0-9][A-Za-z0-9-]{10,80}$/;

/** The key once the page shows it (the payment may take a few seconds to clear, so keep looking for 2 minutes). */
function waitForKey(timeoutMs = 120000) {
  return new Promise((resolve) => {
    const read = () => {
      const text = document.querySelector('[data-el="key"]')?.textContent?.trim() ?? '';
      return KEY_RE.test(text) ? text : null;
    };
    const found = read();
    if (found) return resolve(found);
    const obs = new MutationObserver(() => {
      const key = read();
      if (key) { obs.disconnect(); clearTimeout(timer); resolve(key); }
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    const timer = setTimeout(() => { obs.disconnect(); resolve(null); }, timeoutMs);
  });
}

function notice(text) {
  const anchor = document.querySelector('.thanks-key') || document.querySelector('[data-el="key"]');
  if (!anchor) return;
  const p = document.createElement('p');
  p.setAttribute('role', 'status');
  p.style.cssText = 'margin:10px 0;padding:10px 14px;border-radius:10px;background:rgba(62,196,109,.12);border:1px solid rgba(62,196,109,.45);color:#c8f5d8;font-weight:600';
  p.textContent = text;
  anchor.after(p);
}

async function claim() {
  const key = await waitForKey();
  if (!key) return;
  const stored = await chrome.storage.local.get(LICENSES);
  const licenses = stored[LICENSES] || [];
  if (licenses.some((l) => l.key === key)) { notice(`✓ Already unlocked in your ${EDITION.shortName} extension: unlimited use.`); return; }
  const result = await activateKey(key, BIND_TOOL, { products: EDITION.products || {} }).catch(() => null);
  if (!result?.ok) return; // not a key for any AssetBench tool, or the licence API is unreachable: the buyer can still paste it
  // Only keep keys this extension can use: All Access, or a £3 key for one of its tools.
  if (!isUnlocked(BIND_TOOL, [result.license], new Set(), EDITION.tools)) return;
  await chrome.storage.local.set({ [LICENSES]: [...licenses.filter((l) => l.key !== result.license.key), result.license] });
  notice(result.license.scope === 'all'
    ? `✓ All Access is active in your ${EDITION.shortName} extension too.`
    : `✓ Unlocked in your ${EDITION.shortName} extension: unlimited use. Open it from your browser toolbar.`);
}

claim();
